"""What the endpoints do, apart from HTTP: bound the request, call IDTrack through the adapter, return its data.

The API checks only what HTTP itself must bound (lengths, control characters, the request's time); which releases,
databases and identifiers a graph accepts, and what an empty string or a spelling of a missing value is, is IDTrack's to
decide (:py:mod:`idtrack_web_api.adapter`), and its refusals
are answered with their own codes. Every function here that searches runs on one of the worker's search threads
(:py:mod:`idtrack_web_api.lanes`), and counts its budget in that thread's own time. IDTrack counts a budget on the
clock, which runs on while other searches have the interpreter: it is given the budget times the searches that may share
it (:py:data:`idtrack_web_api.lanes.SEARCH_THREADS`), so that what a search finds never depends on what runs beside it.
Results are IDTrack's ``to_dict()``, unchanged (a batch item's error
with the API's code of its kind added).
"""

from __future__ import annotations

import re
import time
import unicodedata
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING, Any

from idtrack_web_api import around
from idtrack_web_api.adapter import (
    INFER,
    SEARCH_BUDGET_ERROR_TYPE,
    SYMBOL_DATABASES,
    Batch,
    ConversionArguments,
    Dating,
    InputRefusedError,
    SearchBudgetError,
    batch_groups,
    from_release_argument,
    item_error_code,
    list_releases_argument,
    release_dates,
    stable_id_of,
)
from idtrack_web_api.errors import ApiError
from idtrack_web_api.lanes import SEARCH_THREADS, SearchStoppedError
from idtrack_web_api.schemas import AS_DATED, DATABASE_MAX_LENGTH
from idtrack_web_api.species import other_organism, other_organism_words

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

    from idtrack_web_api.config import Settings
    from idtrack_web_api.graphs import LoadedGraph
    from idtrack_web_api.schemas import GenesRequest


def _control_characters(text: str) -> list[int]:
    """Return the positions of control, surrogate, private-use and unassigned characters."""
    return [i for i, ch in enumerate(text) if unicodedata.category(ch) in {"Cc", "Cs", "Co", "Cn"}]


def check_text(value: str, name: str, settings: Settings, location: list[str | int] | None = None) -> str | None:
    """Return what is wrong with an identifier or name for HTTP, or ``None`` when it may be passed to IDTrack.

    Only the server's bounds: its length, and characters a table or a log cannot hold inside the identifier. White space
    at either end (spaces, tabs, line breaks: what a list cut from a table often keeps) is no part of an identifier:
    IDTrack reads the identifier without it (``str.strip``) and records nothing for it, and the result's ``query_id``
    keeps the string as it was sent; so only the characters between the ends are checked. An empty string is IDTrack's
    to answer (a refusal, ``missing_value``; in a batch, that item's error; for a name, no match), as it answers it.

    Args:
        value: The text.
        name: The argument's name.
        settings: The bounds.
        location: Where the value is (for a batch item).

    Returns:
        str | None: The problem in words.
    """
    where = name if location is None else ".".join(str(p) for p in location)
    if len(value) > settings.identifier_max_length:
        return f"`{where}` has {len(value)} characters; at most {settings.identifier_max_length} are accepted"
    inner = value.strip()
    lead = len(value) - len(value.lstrip())
    bad = [lead + i for i in _control_characters(inner)]
    if bad:
        shown = ", ".join(str(i) for i in bad[:10]) + (f" and {len(bad) - 10} more" if len(bad) > 10 else "")
        one = len(bad) == 1
        what = "a control or unassigned character" if one else "control or unassigned characters"
        row = "; a tab parts the columns of a table: send one column alone" if "\t" in inner else ""
        return (
            f"`{where}` holds {what} inside it, at {'character' if one else 'characters'} {shown} (counted from 0){row}"
        )
    return None


def require_text(value: str, name: str, settings: Settings) -> str:
    """Return *value* if :py:func:`check_text` finds nothing wrong, else raise.

    Args:
        value: The text.
        name: The argument's name.
        settings: The bounds.

    Returns:
        str: The value, unchanged.

    Raises:
        ApiError: ``invalid_identifier``.
    """
    problem = check_text(value, name, settings)
    if problem is not None:
        msg = "invalid_identifier"
        raise ApiError(msg, problem + ".", argument=name)
    return value


def require_present(value: str, name: str, example: str) -> str:
    """Return *value* stripped, or refuse an empty one with ``missing_value`` before it is looked up.

    One rule for every required identifier or name of a query: an empty value (or white space alone) is a missing value
    at every endpoint, never an unknown identifier.

    Args:
        value: The text.
        name: The argument's name.
        example: What to send, as the message names it (such as "a gene id, such as `ENSG00000141510`").

    Returns:
        str: The value without white space at its ends.

    Raises:
        ApiError: ``missing_value``.
    """
    stripped = value.strip()
    if not stripped:
        msg = "missing_value"
        raise ApiError(msg, f"`{name}` is empty; send {example}.", argument=name)
    return stripped


def check_database_text(value: str | None, name: str) -> None:
    """Refuse a database name that is empty or longer than any database name.

    Args:
        value: The name.
        name: The argument's name.

    Raises:
        ApiError: ``invalid_argument``.
    """
    if value is not None and (not value.strip() or len(value) > DATABASE_MAX_LENGTH):
        msg = "invalid_argument"
        raise ApiError(
            msg,
            f"`{name}` must be a database name of 1 to {DATABASE_MAX_LENGTH} characters.",
            argument=name,
        )


def conversion_arguments(
    from_release: int | str | None,
    to_release: int | None,
    to_database: str | None,
    from_database: str | None,
    *,
    explain: bool,
    inference: bool,
    evidence: bool = True,
    list_releases: int | str | None = None,
) -> ConversionArguments:
    """Return a conversion's arguments after the API's own bounds, ``from_release`` read as IDTrack reads it.

    Args:
        from_release: See the endpoint (a release, a range's text or ``infer``:
            :py:func:`idtrack_web_api.adapter.from_release_argument`).
        to_release: See the endpoint.
        to_database: See the endpoint.
        from_database: See the endpoint.
        explain: See the endpoint.
        inference: See the endpoint.
        evidence: See the endpoint.
        list_releases: See the endpoint (a release or a range's text).

    Returns:
        ConversionArguments: The arguments.

    Raises:
        ApiError: For a database name the API does not pass on, or a ``from_release`` or ``list_releases`` that IDTrack
            reads as no release and no range.
    """
    check_database_text(to_database, "to_database")
    check_database_text(from_database, "from_database")
    try:
        read = from_release_argument(from_release)
        fits = list_releases_argument(list_releases)
    except InputRefusedError as problem:
        raise answered(problem) from None
    return ConversionArguments(
        from_release=read,
        to_release=to_release,
        to_database=to_database,
        from_database=from_database,
        explain=explain,
        inference=inference,
        evidence=evidence,
        list_releases=fits,
    )


def year_words(value: int, argument: str | None = "from_release") -> str | None:
    """Return what a release argument that is a year means, by IDTrack's table of release dates (``None``: no year).

    A year names the releases Ensembl published in it (the table's, never typed). What to send instead depends on the
    argument's role: the release a list was written at (``from_release``) is what a list's dating answers; a release
    to convert to or to read at (``to_release``, ``release``) is chosen among the year's releases.

    Args:
        value: The value sent as a release.
        argument: The argument it was sent as.

    Returns:
        str | None: The sentence, or ``None`` where the table dates no release in that year.
    """
    published = [int(d["release"]) for d in release_dates() if d.get("year") == value]
    if not published:
        return None
    named = ", ".join(map(str, published[:-1])) + (f" and {published[-1]}" if len(published) > 1 else str(published[0]))
    kind = "release" if len(published) == 1 else "releases"
    found = f"{value} is a year: Ensembl published {kind} {named} in {value} "
    if argument == "from_release":
        return (
            f"{found}(`GET /api/v1/releases`). Send the one your identifier was written at. A list tells its own, "
            f"which can be an earlier one: ask `POST .../dating` and send {AS_DATED}; or send `from_release` "
            "`infer`."
        )
    if argument == "to_release":
        return (
            f"{found}(`GET /api/v1/releases`). Choose the release to convert to among them, or leave `to_release` out "
            "for the graph's last release."
        )
    return (
        f"{found}(`GET /api/v1/releases`). Choose the release to read at among them, or leave `{argument}` out to "
        "read every release."
    )


#: Words people write for a database, and the database meant, where no database's own name holds the word.
_DATABASE_WORDS: dict[str, str] = {
    "ensembl": "ensembl_gene",
    "ensemblgeneid": "ensembl_gene",
    "ensg": "ensembl_gene",
    "geneid": "EntrezGene",
    "ncbi": "EntrezGene",
    "ncbigene": "EntrezGene",
    "ncbigeneid": "EntrezGene",
    "uniprot": "Uniprot/SWISSPROT",
    "refseq": "RefSeq_mRNA",
}
#: Words for a gene's official symbol: the organism's own symbol database (IDTrack's ``SYMBOL_DATABASES``).
_SYMBOL_WORDS = frozenset({"symbol", "symbols", "genesymbol", "genename", "name", "officialsymbol"})


def _letters(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def likely_database(asked: str, allowed: Sequence[str], organism: str) -> str | None:
    """Return the database a refused name most likely means: ``HGNC Symbol`` for ``hgnc`` or ``symbol``.

    A word for the official symbol means the organism's symbol database; a word of :py:data:`_DATABASE_WORDS`, its
    database; any other, the accepted name whose letters begin with those asked, else one that holds them (the
    shortest first). A name not among *allowed* is never given.

    Args:
        asked: The name refused.
        allowed: The names accepted.
        organism: The graph's organism.

    Returns:
        str | None: The database; ``None`` where nothing fits.
    """
    word = _letters(asked)
    if not word:
        return None
    symbols = SYMBOL_DATABASES.get(organism, ())
    named = symbols if word in _SYMBOL_WORDS else tuple(filter(None, [_DATABASE_WORDS.get(word)]))
    close = sorted(
        (n for n in allowed if word in _letters(n)), key=lambda n: (not _letters(n).startswith(word), len(n))
    )
    return next((name for name in (*named, *close) if name in allowed), None)


def answered(
    problem: InputRefusedError,
    asked: Mapping[str, object] | None = None,
    where: str = "query",
    organism: str | None = None,
) -> ApiError:
    """Return the API error of IDTrack's refusal of an input.

    A release refused (``unknown_release``) that is a year of IDTrack's table of dates says so (:py:func:`year_words`),
    in the message and in ``details``; a database refused (``unknown_database``) names the one most likely meant
    (:py:func:`likely_database`), or of a target database where nothing fits, that an answer is a gene.

    Args:
        problem: The refusal.
        asked: The request's arguments by name (to read the value a refused one had).
        where: Where they were sent: ``query`` or ``body``.
        organism: The graph's organism (for a refused database).

    Returns:
        ApiError: The error, with IDTrack's message, argument and accepted values.
    """
    value = (asked or {}).get(problem.argument or "")
    more = None
    if problem.code == "unknown_release" and isinstance(value, int):
        more = year_words(value, problem.argument)
    elif problem.code == "unknown_database" and isinstance(value, str) and organism is not None:
        likely = likely_database(value, [str(name) for name in problem.allowed or ()], organism)
        if likely is not None:
            more = f"Did you mean `{likely}`?"
        elif problem.argument == "to_database":
            more = "An answer is always a gene, so a transcript or a protein is no target."
    if more is None:
        return ApiError(problem.code, problem.message, argument=problem.argument, allowed=problem.allowed)
    return ApiError(
        problem.code,
        f"{problem.message} {more}",
        argument=problem.argument,
        allowed=problem.allowed,
        details=[{"location": [where, str(problem.argument)], "message": more}],
    )


def target_of(graph: LoadedGraph, to_release: int | None) -> int:
    """Return the target release of a conversion: the one given, or the graph's last.

    Args:
        graph: The graph.
        to_release: The release given (``None``: none).

    Returns:
        int: The release.
    """
    return graph.graph.identity().snapshot_release if to_release is None else to_release


@dataclass(frozen=True)
class Read:
    """Where a list is read: what the request gave, or for ``infer`` what the list's dating says.

    Attributes:
        arguments: The conversion's arguments, ``infer`` replaced by the range or by ``None``.
        read_at: The release or the range as text (``93``, ``92-93``); ``None``: the default reading.
        dating: The list's dating (``None``: not asked with ``infer``).
        words: Where the list is read and why (``None`` likewise).
    """

    arguments: ConversionArguments
    read_at: str | None
    dating: Dating | None = None
    words: str | None = None

    def options(self) -> dict[str, Any]:
        """Return the options of a table's provenance that say how a list asked with ``infer`` was read.

        Returns:
            dict[str, Any]: ``from_release``, ``read_at`` and ``dating`` as ``API.convert_many`` names them, and
            ``reading``, the reason; nothing where ``infer`` was not asked.
        """
        if self.dating is None:
            return {}
        return {
            "from_release": INFER,
            "read_at": self.read_at,
            "dating": self.dating.sentence,
            "reading": self.words,
        }


def read_list(graph: LoadedGraph, identifiers: list[str], arguments: ConversionArguments, where: str = "query") -> Read:
    """Say where a list is read: the one place that resolves ``from_release`` ``infer``.

    The date tells how sure the answers are, too: the range the list fits stands for ``list_releases`` where none is
    given. One identifier alone has no date but its own releases, which its answer weighs already.

    Args:
        graph: The graph.
        identifiers: The whole list (one identifier for a single conversion).
        arguments: The conversion's arguments.
        where: Where they were sent: ``query`` or ``body``.

    Returns:
        Read: The arguments to convert with, and what the answer says of the reading.

    Raises:
        ApiError: For an input IDTrack refuses.
    """
    given, fits = arguments.from_release, arguments.list_releases
    if fits is not None:
        for release in (fits.first, fits.last):
            check_release(graph, release, "list_releases", where)
    if given != INFER:
        return Read(arguments, None if given is None else str(given))
    check_release(graph, arguments.to_release, "to_release", where)
    try:
        dating = graph.graph.date_list(identifiers)
    except InputRefusedError as problem:
        raise answered(problem, _asked(arguments), where, graph.organism) from None
    reading = dating.reading(target_of(graph, arguments.to_release))
    if fits is None and len(set(identifiers)) > 1:
        fits = dating.range
    read = replace(arguments, from_release=reading.from_release, list_releases=fits)
    return Read(read, reading.read_at, dating, reading.words)


def _remaining(deadline: float) -> float:
    """Return the seconds of its own time a search has left (a deadline is one of its thread's processor time)."""
    return deadline - time.thread_time()


def waited_out(settings: Settings, waited: float) -> ApiError:
    """Return the refusal of a search that waited longer for a search thread than one may (it is not searched).

    Args:
        settings: The bounds (``queue_seconds``).
        waited: The seconds it waited.

    Returns:
        ApiError: ``server_busy``: the server's load, not the request, is the cause.
    """
    return ApiError(
        "server_busy",
        f"The server is busy: the search waited {waited:.1f} s for its turn, more than the "
        f"{settings.queue_seconds:g} s one may (`queue_seconds`), and was not searched; retry in 5 s.",
        headers={"Retry-After": "5"},
    )


def _check_time(deadline: float) -> None:
    """Stop a search whose time is over, as it is stopped from outside a moment later (``idtrack_web_api.lanes``)."""
    if _remaining(deadline) <= 0:
        raise SearchStoppedError


def stopped(settings: Settings) -> ApiError:
    """Return the refusal of a search stopped at the request's time budget.

    Args:
        settings: The bounds (``request_seconds``).

    Returns:
        ApiError: ``request_budget_exceeded``.
    """
    return ApiError(
        "request_budget_exceeded",
        f"The search needed more than the {settings.request_seconds:g} s of search one request may take, and was "
        "stopped. A name that very many genes carry can need more; ask with an Ensembl ID, or run IDTrack itself.",
        headers={"Retry-After": "5"},
    )


def out_of_time(settings: Settings, converted: int, total: int) -> ApiError:
    """Return the refusal of a batch whose time budget ran out after *converted* of its *total* identifiers.

    IDTrack builds the path of every candidate for its notes whether or not ``explain`` asks for it, so asking without
    ``explain`` makes a batch's answer smaller but its searches no shorter: the one change that helps is fewer
    identifiers per request, named as the refusal's ``argument``.

    Args:
        settings: The server's settings (its request budget).
        converted: The distinct identifiers converted in time.
        total: The batch's distinct identifiers.

    Returns:
        ApiError: The ``request_budget_exceeded`` refusal, with ``Retry-After`` and ``argument`` ``identifiers``.
    """
    return ApiError(
        "request_budget_exceeded",
        f"{converted} of the {total} distinct identifiers were converted within the request's time budget "
        f"({settings.request_seconds:g} s of search, counted from when its search began); send fewer identifiers per "
        "request.",
        argument="identifiers",
        headers={"Retry-After": "5"},
        progress={"answered": converted, "of": total, "items": "identifiers"},
    )


def _asked(arguments: ConversionArguments) -> dict[str, object]:
    """Return the arguments whose refused values :py:func:`answered` reads."""
    return {
        "from_release": arguments.from_release,
        "to_release": arguments.to_release,
        "from_database": arguments.from_database,
        "to_database": arguments.to_database,
    }


def convert_one(
    graph: LoadedGraph, identifier: str, arguments: ConversionArguments, settings: Settings, deadline: float
) -> dict[str, Any]:
    """Convert one identifier: IDTrack's ``API.convert(...).to_dict()``, each candidate with its symbol.

    With ``from_release`` ``infer`` the identifier is dated alone and read where :py:func:`read_list` says.

    Args:
        graph: The graph.
        identifier: The identifier (checked by :py:func:`require_text`).
        arguments: The arguments.
        settings: The budgets.
        deadline: The request's deadline (``time.thread_time()``: the search's own time).

    Returns:
        dict[str, Any]: The result.

    Raises:
        ApiError: For an input IDTrack refuses, a search over its budget, or a request out of time.
    """
    read = read_list(graph, [identifier], arguments).arguments
    result = _searched(
        lambda budget: graph.graph.convert(identifier, read, budget), read, settings, deadline, graph.organism
    )
    result["other_organism"] = other_organism_of(result, graph)
    return result


def other_organism_of(result: dict[str, Any], graph: LoadedGraph) -> str | None:
    """Return the organism whose Ensembl ID a result's identifier is, where the graph does not hold the identifier.

    Args:
        result: The result.
        graph: The graph.

    Returns:
        str | None: The production name (:py:func:`idtrack_web_api.species.other_organism`), else ``None``.
    """
    return other_organism(result["query_id"], graph.organism) if result["status"] == "not_found" else None


def verify_one(
    graph: LoadedGraph, identifier: str, arguments: ConversionArguments, settings: Settings, deadline: float
) -> dict[str, Any]:
    """Convert one identifier as :py:func:`convert_one` does and check its evidence again: ``API.verify_evidence``.

    Args:
        graph: The graph.
        identifier: The identifier (checked by :py:func:`require_text`).
        arguments: The arguments.
        settings: The budgets.
        deadline: The request's deadline (``time.thread_time()``: the search's own time).

    Returns:
        dict[str, Any]: ``rows``, the rows of evidence of the result, and ``problems``, IDTrack's sentence for each row
        or field not found again.

    Raises:
        ApiError: As :py:func:`convert_one`.
    """
    read = read_list(graph, [identifier], arguments).arguments
    rows, problems = _searched(
        lambda budget: graph.graph.verify_evidence(identifier, read, budget), read, settings, deadline, graph.organism
    )
    return {"rows": rows, "problems": list(problems)}


def _searched[T](
    search: Callable[[float], T],
    arguments: ConversionArguments,
    settings: Settings,
    deadline: float,
    organism: str,
) -> T:
    """Run one search of IDTrack within its budget, the request's time left, answering its refusals as the API's.

    Raises:
        ApiError: For an input IDTrack refuses, a search over its budget, or a request out of time.
    """
    budget = min(settings.search_seconds, max(0.0, _remaining(deadline)))
    try:
        result = search(SEARCH_THREADS * budget)
    except InputRefusedError as problem:
        raise answered(problem, _asked(arguments), organism=organism) from None
    except SearchBudgetError as error:
        if budget < settings.search_seconds and not error.states_exhausted:
            msg = "request_budget_exceeded"
            raise ApiError(
                msg,
                f"The request's time budget ({settings.request_seconds:g} s of search) ran out during this search, "
                "after the searches before it in the same request; ask for fewer at once.",
                headers={"Retry-After": "5"},
            ) from None
        msg = "search_budget_exceeded"
        raise ApiError(
            msg,
            f"{error.message} The server's budget of one search is {settings.search_states} states and "
            f"{settings.search_seconds} s; ask with `inference=false`, or with the release the identifier is read at.",
        ) from None
    return result


def convert_batch(
    graph: LoadedGraph,
    identifiers: list[str],
    arguments: ConversionArguments,
    settings: Settings,
    deadline: float,
    *,
    read_copies: bool = True,
    abandoned: Callable[[], bool] = lambda: False,
) -> Converted:
    """Convert a batch: what IDTrack's ``API.convert_many(identifiers, ...)`` returns, each ``to_dict()``, in order.

    The distinct identifiers are converted in the groups that IDTrack answers together
    (:py:func:`idtrack_web_api.adapter.batch_groups`: an item and the items that extend it by a numbered suffix, which
    IDTrack may answer as its copies; every other item alone), one ``convert_many`` call per group, so that every
    item gets the answer of one call over the whole batch and the request's time budget is checked between groups;
    an error of one identifier is that item's ``error``, as IDTrack records it, with the API's ``code`` of its kind
    added (:py:func:`idtrack_web_api.adapter.item_error_code`). Without *read_copies* every distinct item is a group
    of its own, so that each is answered as ``convert`` answers it alone. With ``from_release`` ``infer`` the whole
    batch is dated first and every group read where :py:func:`read_list` says.

    Args:
        graph: The graph.
        identifiers: The identifiers (each checked by :py:func:`check_text`).
        arguments: The arguments.
        settings: The budgets.
        deadline: The request's deadline.
        read_copies: Read an item that extends another by a numbered suffix as its copy (IDTrack's reading).
        abandoned: Whether the client has gone (checked between groups: the rest is not searched).

    Returns:
        Converted: One result per identifier, and the calls that made them (for the batch's table).

    Raises:
        ApiError: For an input IDTrack refuses, or a request out of time (``request_budget_exceeded``; also when a
            search of an identifier stopped while the request had less time left than a search's budget: its error,
            or a reading beside its answer that IDTrack lists as not followed, so that no item is served as a
            shorter search left it because of where it stands in the batch).
    """
    groups = batch_groups(identifiers) if read_copies else [[item] for item in dict.fromkeys(identifiers)]
    read = read_list(graph, identifiers, arguments, "body")
    arguments = read.arguments
    total = sum(len(group) for group in groups)
    done: dict[str, dict[str, Any]] = {}
    batches: list[Batch] = []
    for group in groups:
        if abandoned():
            msg = "request_timeout"
            raise ApiError(msg, "The client closed its connection during the batch; the rest was not searched.")
        remaining = _remaining(deadline)
        if remaining <= 0:
            raise out_of_time(settings, len(done), total)
        budget = min(settings.search_seconds, remaining)
        try:
            batch = graph.graph.convert_many(group, arguments, SEARCH_THREADS * budget)
        except InputRefusedError as problem:
            raise answered(problem, _asked(arguments), "body", graph.organism) from None
        except SearchStoppedError:
            raise out_of_time(settings, len(done), total) from None
        for result in batch.results:
            if budget < settings.search_seconds and _stopped(result):
                raise out_of_time(settings, len(done), total)
            error = result.get("error")
            if error is not None:
                error["code"] = item_error_code(str(error.get("type")))
            result["other_organism"] = other_organism_of(result, graph)
        done.update(zip(group, batch.results, strict=True))
        batches.append(batch)
    return Converted(results=[done[identifier] for identifier in identifiers], batches=batches, read=read)


def _stopped(result: dict[str, Any]) -> bool:
    """Return whether a search of one item's result stopped on its budget.

    That is the item's error of IDTrack's budget, a reading beside its answer listed as not followed
    (``other_readings``, reason ``not_followed``), or another meaning whose genes were not found (``other_meanings``,
    which an answer without its evidence has too).
    """
    error = result.get("error")
    if error is not None:
        return bool(error.get("type") == SEARCH_BUDGET_ERROR_TYPE)
    return any(reading["reason"] == "not_followed" for reading in result["other_readings"]) or any(
        meaning["genes"] is None for meaning in result["other_meanings"]
    )


def final_databases(graph: LoadedGraph, to_release: int | None) -> list[str]:
    """Return IDTrack's ``API.final_databases(to_release)``.

    Args:
        graph: The graph.
        to_release: The target release (``None``: the snapshot release).

    Returns:
        list[str]: The databases.

    Raises:
        ApiError: For a release IDTrack refuses.
    """
    try:
        return graph.graph.final_databases(to_release)
    except InputRefusedError as problem:
        raise answered(problem, {"to_release": to_release}) from None


def check_release(graph: LoadedGraph, release: int | None, name: str, where: str = "query") -> None:
    """Refuse a release the graph does not cover (as IDTrack refuses one: ``unknown_release``, the releases allowed).

    Args:
        graph: The graph.
        release: The release (``None``: nothing to check).
        name: The argument's name.
        where: Where it was sent: ``query`` or ``body``.

    Raises:
        ApiError: ``unknown_release``.
    """
    releases = graph.graph.releases()
    if release is not None and release not in releases:
        problem = InputRefusedError(
            "unknown_release",
            f"`{name}`={release} is not a release of this graph, which covers the Ensembl releases {releases[0]} to "
            f"{releases[-1]}.",
            name,
            tuple(releases),
        )
        raise answered(problem, {name: release}, where)


def genes_named(
    graph: LoadedGraph, name: str, settings: Settings, deadline: float, *, fold_case: bool, release: int | None = None
) -> dict[str, Any]:
    """Return the genes a name names (``Graph.genes_named``), and what each is called at the last release.

    The look-up answers for every release, each match listing its ``releases``; with *release*, the API keeps the
    matches whose ``releases`` hold it, unchanged and in IDTrack's order (the meaning of the name at that release).

    Each gene of the matches kept is converted once, its ID without version, to the graph's last release
    (:py:meth:`idtrack_web_api.adapter.Graph.gene_today`): on the human graph the name most genes share (1,431 of
    them) takes a second so.

    Args:
        graph: The graph.
        name: The name (checked by :py:func:`require_text`).
        settings: The budgets.
        deadline: The request's deadline (checked before each gene).
        fold_case: Match without letter case.
        release: Only the matches that hold at this release (``None``: every match).

    Returns:
        dict[str, Any]: ``matches``, ``last_release``, ``genes``, ``had_by`` and ``lives``.

    Raises:
        ApiError: For an input IDTrack refuses, a release the graph does not cover, or a request out of time.
    """
    check_release(graph, release, "release")
    try:
        matches = graph.graph.genes_named(name, fold_case=fold_case)
    except InputRefusedError as problem:
        raise answered(problem) from None
    if release is not None:
        matches = [m for m in matches if release in m.get("releases", ())]
    databases: dict[str, set[str]] = {}
    for match in matches:
        databases.setdefault(stable_id_of(match["gene"]), set()).add(match["database"])
    genes: list[dict[str, Any]] = []
    for gene, named_by in databases.items():
        remaining = _remaining(deadline)
        if remaining <= 0:
            msg = "request_budget_exceeded"
            raise ApiError(
                msg,
                f"The name names {len(databases)} genes; {len(genes)} were followed to the last release within the "
                f"request's time budget ({settings.request_seconds:g} s). Ask for one release with `release`.",
                headers={"Retry-After": "5"},
                progress={"answered": len(genes), "of": len(databases), "items": "genes"},
            )
        genes.append(graph.graph.gene_today(gene, named_by, min(settings.search_seconds, remaining)))
    return {
        "matches": matches,
        "last_release": target_of(graph, None),
        "genes": genes,
        "had_by": graph.graph.had_by(matches, {today["gene"]: today for today in genes}),
        "lives": graph.graph.lives_of_name(matches),
    }


#: The characters of gene symbols, and those that separate their parts: one of them is put in, taken out or exchanged.
_SYMBOL_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-."
_SEPARATORS = "-."
#: The texts whose neighbours are looked up: nearly every text of one or two characters is near a symbol, and none has
#: as many characters as a sentence.
_NEAR_LENGTHS = range(3, 25)
#: The most names given.
_NEAR_MOST = 6


def _one_letter_away(text: str) -> dict[str, int]:
    """Return every text that differs from *text* by one letter, with how likely that slip is.

    Args:
        text: The text, in capitals.

    Returns:
        dict[str, int]: The texts; 0 where a separator is missing or added or two letters stand exchanged, 1 where a
        letter is missing or added, 2 where one stands for another.
    """
    found: dict[str, int] = {}
    for at in range(len(text) + 1):
        before, after = text[:at], text[at:]
        for character in _SYMBOL_CHARACTERS:
            found.setdefault(before + character + after, 0 if character in _SEPARATORS else 1)
            if after and character != after[0]:
                found.setdefault(before + character + after[1:], 2)
        if after:
            found.setdefault(before + after[1:], 0 if after[0] in _SEPARATORS else 1)
        if len(after) > 1:
            found[before + after[1] + after[0] + after[2:]] = 0
    found.pop(text, None)
    return found


def names_near(graph: LoadedGraph, name: str) -> list[dict[str, Any]]:
    """Return the symbols of the graph that differ from a text by one letter (``Graph.genes_named`` of each).

    Every text one letter away is looked up, whatever its letter case (at most 2,000 texts for one of 24 characters; on
    the human graph 10 ms). A synonym, or a name of another kind, is none: only what a database of symbols gives.

    Args:
        graph: The graph.
        name: The text (checked by :py:func:`require_text`).

    Returns:
        list[dict[str, Any]]: At most 6, each ``name`` and ``last_release``: the last at which it is a gene's symbol.
    """
    text = name.strip().upper()
    if len(text) not in _NEAR_LENGTHS:
        return []
    symbols = frozenset(graph.graph.databases()["symbol_databases"])
    last: dict[str, int] = {}
    slip: dict[str, int] = {}
    for variant, likely in _one_letter_away(text).items():
        for match in graph.graph.genes_named(variant, fold_case=True):
            if match["synonym"] or match["database"] not in symbols or not match["releases"]:
                continue
            last[match["name"]] = max(last.get(match["name"], 0), *match["releases"])
            slip[match["name"]] = likely
    order = sorted(last, key=lambda found: (-last[found], slip[found], found))
    return [{"name": found, "last_release": last[found]} for found in order[:_NEAR_MOST]]


def _no_gene(gene: str, graph: LoadedGraph, problem: InputRefusedError) -> str:
    """Return in words why a string names no gene of the graph, and what gives the gene meant.

    Args:
        gene: The string.
        graph: The graph.
        problem: IDTrack's refusal of it (its accepted values: the versions of the gene, where only the version is
            unknown).

    Returns:
        str: The sentence.
    """
    foreign = other_organism_words(gene, graph.organism)
    if foreign is not None:
        return foreign
    if problem.allowed:
        return (
            f"This graph holds no version `{gene}`; `allowed` lists the {len(problem.allowed)} it holds of the gene. "
            "Give one of them, or the ID without version."
        )
    return (
        f"`{gene}` is not an Ensembl gene ID of this graph, with or without version. A name's genes: "
        "`GET .../genes-named?name=`; the gene of any other identifier: `GET .../convert?identifier=`."
    )


def names_of(graph: LoadedGraph, gene: str, release: int | None) -> list[dict[str, Any]]:
    """Return the names of a gene (``Graph.names_of``).

    Args:
        graph: The graph.
        gene: An Ensembl gene id, with or without its version (checked by :py:func:`require_text`).
        release: Only names that hold at this release.

    Returns:
        list[dict[str, Any]]: The names.

    Raises:
        ApiError: For an input IDTrack refuses (an unknown gene, version or release).
    """
    try:
        return graph.graph.names_of(gene, release)
    except InputRefusedError as problem:
        if problem.code == "unknown_release":
            raise answered(problem, {"release": release}) from None
        # Every other refusal is of the one id the endpoint takes, which it names `gene`.
        raise ApiError(problem.code, _no_gene(gene, graph, problem), argument="gene", allowed=problem.allowed) from None


def gene_page(graph: LoadedGraph, gene: str) -> dict[str, Any]:
    """Return IDTrack's ``API.gene_page(gene).to_dict()``.

    Args:
        graph: The graph.
        gene: An Ensembl gene id, with or without its version (checked by :py:func:`require_text`).

    Returns:
        dict[str, Any]: The gene id's life.

    Raises:
        ApiError: ``unknown_gene`` for a path that names no gene of the graph: a name, a transcript id, an ID of another
            organism, a version the gene never had (``allowed`` lists those it had).
    """
    try:
        return graph.graph.gene_page(gene)
    except InputRefusedError as problem:
        msg = "unknown_gene"
        raise ApiError(msg, _no_gene(gene, graph, problem), argument="gene", allowed=problem.allowed) from None


def genes_around(
    graph: LoadedGraph, genes: str, name: str | None, identifier: str | None, settings: Settings
) -> dict[str, Any]:
    """Return what lies around several genes (:py:func:`idtrack_web_api.around.around`).

    Args:
        graph: The graph.
        genes: Ensembl gene ids, with or without version, separated by commas.
        name: A name whose releases on each gene are wanted too (checked by :py:func:`require_text`); ``None``: none.
        identifier: The identifier of an answer, whose releases on each gene are wanted (checked too); ``None``: none.
        settings: The bounds.

    Returns:
        dict[str, Any]: ``genes`` and ``names``.

    Raises:
        ApiError: ``missing_value`` where there is none, ``invalid_argument`` for more than
            :py:data:`idtrack_web_api.around.GENES_MOST`, ``invalid_identifier`` for a text no identifier can be, and
            ``unknown_gene`` for one that names no gene of the graph.
    """
    asked = [gene for gene in (part.strip() for part in genes.split(",")) if gene]
    require_present("".join(asked), "genes", "one or more Ensembl gene IDs, such as `ENSG00000185990`")
    if len(asked) > around.GENES_MOST:
        msg = "invalid_argument"
        raise ApiError(
            msg,
            f"`genes` names {len(asked)} genes; at most {around.GENES_MOST} are answered at once.",
            argument="genes",
        )
    bases = []
    for gene in asked:
        require_text(gene, "genes", settings)
        try:
            bases.append(graph.graph.gene_id(gene))
        except InputRefusedError as problem:
            msg = "unknown_gene"
            raise ApiError(msg, _no_gene(gene, graph, problem), argument="genes", allowed=problem.allowed) from None
    return graph.graph.genes_around(bases, name, identifier)


def date_list(
    graph: LoadedGraph,
    identifiers: list[str],
    to_release: int | None,
    written: int | str | None = None,
    *,
    each: bool = False,
) -> dict[str, Any]:
    """Date a list (IDTrack's ``API.date_list``) and say where it is read when it is converted to a release.

    Args:
        graph: The graph.
        identifiers: The identifiers (each checked by :py:func:`check_text`).
        to_release: The target release of the conversion to come (``None``: the graph's last).
        written: When the list was written, a year or a month; ``None``: no time is given.
        each: Also give the releases at which each identifier was found.

    Returns:
        dict[str, Any]: ``dating`` (``ListDate.to_dict()``); ``read_at`` and ``reading``, the rule's answer
        (:py:meth:`idtrack_web_api.adapter.Dating.reading`); and ``each_identifier``
        (:py:meth:`idtrack_web_api.adapter.Graph.date_list`, ``None``: not asked).

    Raises:
        ApiError: For an input IDTrack refuses, or a release the graph does not cover.
    """
    check_release(graph, to_release, "to_release", "body")
    try:
        dating = graph.graph.date_list(identifiers, written, each=each)
    except InputRefusedError as problem:
        raise answered(problem, where="body") from None
    reading = dating.reading(target_of(graph, to_release))
    return {
        "dating": dating.body,
        "read_at": reading.read_at,
        "reading": reading.words,
        "each_identifier": dating.each,
    }


def convert_each_database(
    graph: LoadedGraph, identifier: str, arguments: ConversionArguments, settings: Settings, deadline: float
) -> tuple[int, list[dict[str, Any]]]:
    """Convert one identifier into every database a conversion to the target release can end in.

    One IDTrack ``API.convert`` per database of ``API.final_databases(to_release)``, in that order, each exactly as
    :py:func:`convert_one` with that ``to_database`` (the request's time budget checked before each).

    Args:
        graph: The graph.
        identifier: The identifier (checked by :py:func:`require_text`).
        arguments: The arguments (``to_database`` is set per database; ``explain`` is not taken).
        settings: The budgets.
        deadline: The request's deadline.

    Returns:
        tuple[int, list[dict[str, Any]]]: The target release, and ``{"database", "result"}`` per database.

    Raises:
        ApiError: As :py:func:`convert_one`; ``request_budget_exceeded`` when the databases do not all fit in the
            request's time budget.
    """
    to_release = target_of(graph, arguments.to_release)
    databases = final_databases(graph, to_release)
    arguments = read_list(graph, [identifier], arguments).arguments
    found: list[dict[str, Any]] = []
    try:
        for database in databases:
            _check_time(deadline)
            each = replace(arguments, to_release=to_release, to_database=database, explain=False)
            found.append({"database": database, "result": convert_one(graph, identifier, each, settings, deadline)})
    except SearchStoppedError:
        msg = "request_budget_exceeded"
        raise ApiError(
            msg,
            f"{len(found)} of the {len(databases)} databases were answered within the request's time budget "
            f"({settings.request_seconds:g} s); ask `GET .../convert` for the databases you need.",
            headers={"Retry-After": "5"},
            progress={"answered": len(found), "of": len(databases), "items": "databases"},
        ) from None
    return to_release, found


def convert_genes(
    graph: LoadedGraph, body: GenesRequest, settings: Settings, deadline: float
) -> tuple[int, list[dict[str, Any]]]:
    """Return the IDs that each gene of a list has in several databases at a release.

    It is the last step of a conversion alone (IDTrack's ``API.gene_to_database``), so the genes of a list that was
    converted once are given their IDs in more databases without being searched again.

    Args:
        graph: The graph.
        body: The genes, the databases and the release.
        settings: The budgets.
        deadline: The request's deadline.

    Returns:
        tuple[int, list[dict[str, Any]]]: The release, and per gene ``{"gene", "read_as", "ids"}``, in the order given.

    Raises:
        ApiError: ``unknown_release``, ``unknown_database``, or ``request_budget_exceeded``.
    """
    release = target_of(graph, body.to_release)
    done: dict[str, dict[str, Any]] = {}
    try:
        held = {name.casefold(): name for name in final_databases(graph, release)}
        databases = []
        for database in body.to_databases:
            name = held.get(database.casefold())
            if name is None:
                said = f"The graph has no database {database!r} at release {release}."
                problem = InputRefusedError("unknown_database", said, "to_databases", tuple(held.values()))
                raise answered(problem, {"to_databases": database}, "body", graph.organism)
            databases.append(name)
        for gene in dict.fromkeys(body.genes):
            _check_time(deadline)
            read_as = graph.graph.gene_at(gene.strip(), release)
            ids = (
                None if read_as is None else {name: graph.graph.gene_ids(read_as, name, release) for name in databases}
            )
            done[gene] = {"gene": gene, "read_as": read_as, "ids": ids}
    except SearchStoppedError:
        raise out_of_time(settings, len(done), len(set(body.genes))) from None
    return release, [done[gene] for gene in body.genes]


@dataclass(frozen=True)
class Converted:
    """A batch converted: one result per identifier, the calls that made them, and where the batch was read.

    Attributes:
        results: One ``to_dict()`` per identifier, in input order.
        batches: The ``API.convert_many`` calls, in the order made (:py:func:`idtrack_web_api.adapter.write_table`).
        read: Where the batch was read (:py:func:`read_list`).
    """

    results: list[dict[str, Any]]
    batches: list[Batch]
    read: Read
