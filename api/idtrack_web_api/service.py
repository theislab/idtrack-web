"""What the endpoints do, apart from HTTP: bound the request, call IDTrack through the adapter, return its data.

The API checks only what HTTP itself must bound (lengths, control characters, the request's time); which releases,
databases and identifiers a graph accepts, and what an empty string or a spelling of a missing value is, is IDTrack's to
decide (:py:mod:`idtrack_web_api.adapter`), and its refusals
are answered with their own codes. Every function here that searches runs on the worker's search thread
(:py:class:`idtrack_web_api.limits.SearchSlot`). Results are IDTrack's ``to_dict()``, unchanged (a batch item's error
with the API's code of its kind added).
"""

from __future__ import annotations

import time
import unicodedata
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING, Any

from idtrack_web_api.adapter import (
    INFER,
    SEARCH_BUDGET_ERROR_TYPE,
    Batch,
    ConversionArguments,
    InputRefusedError,
    SearchBudgetError,
    batch_groups,
    from_release_argument,
    item_error_code,
    release_dates,
)
from idtrack_web_api.errors import ApiError
from idtrack_web_api.schemas import DATABASE_MAX_LENGTH

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

    from idtrack_web_api.config import Settings
    from idtrack_web_api.graphs import LoadedGraph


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
        return f"`{where}` holds {what} inside it, at {'character' if one else 'characters'} {shown} (counted from 0)"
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

    Returns:
        ConversionArguments: The arguments.

    Raises:
        ApiError: For a database name the API does not pass on, or a ``from_release`` that IDTrack reads as no release
            and no range.
    """
    check_database_text(to_database, "to_database")
    check_database_text(from_database, "from_database")
    try:
        read = from_release_argument(from_release)
    except InputRefusedError as problem:
        raise answered(problem) from None
    return ConversionArguments(
        from_release=read,
        to_release=to_release,
        to_database=to_database,
        from_database=from_database,
        explain=explain,
        inference=inference,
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
            f"{found}(`GET /api/v1/releases`). A year names candidates, not the release a list was written at: ask "
            "`POST .../dating` and send its range as `from_release`, or send `from_release` `infer`."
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


def answered(
    problem: InputRefusedError, releases: Mapping[str, object] | None = None, where: str = "query"
) -> ApiError:
    """Return the API error of IDTrack's refusal of an input.

    A release refused (``unknown_release``) that is a year of IDTrack's table of dates says so (:py:func:`year_words`),
    in the message and in ``details``.

    Args:
        problem: The refusal.
        releases: The request's release arguments by name (to read the value a refused release had).
        where: Where they were sent: ``query`` or ``body``.

    Returns:
        ApiError: The error, with IDTrack's message, argument and accepted values.
    """
    value = (releases or {}).get(problem.argument or "")
    year = year_words(value, problem.argument) if problem.code == "unknown_release" and isinstance(value, int) else None
    if year is None:
        return ApiError(problem.code, problem.message, argument=problem.argument, allowed=problem.allowed)
    return ApiError(
        problem.code,
        f"{problem.message} {year}",
        argument=problem.argument,
        allowed=problem.allowed,
        details=[{"location": [where, str(problem.argument)], "message": year}],
    )


def _remaining(deadline: float) -> float:
    return deadline - time.monotonic()


def waited_out(settings: Settings, waited: float) -> ApiError:
    """Return the refusal of a search that waited longer for a worker than a search may (it is not searched).

    Args:
        settings: The bounds (``queue_seconds``).
        waited: The seconds it waited.

    Returns:
        ApiError: ``server_busy``: the server's load, not the request, is the cause.
    """
    return ApiError(
        "server_busy",
        f"The search waited {waited:.1f} s for a worker, more than the {settings.queue_seconds:g} s a search may wait "
        "(`queue_seconds`), and was not searched: the server is busy; retry in a few seconds.",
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


def _releases(arguments: ConversionArguments) -> dict[str, object]:
    """Return a conversion's release arguments by name (to say what a refused one was)."""
    return {"from_release": arguments.from_release, "to_release": arguments.to_release}


def convert_one(
    graph: LoadedGraph, identifier: str, arguments: ConversionArguments, settings: Settings, deadline: float
) -> dict[str, Any]:
    """Convert one identifier: IDTrack's ``API.convert(...).to_dict()``.

    Args:
        graph: The graph.
        identifier: The identifier (checked by :py:func:`require_text`).
        arguments: The arguments.
        settings: The budgets.
        deadline: The request's deadline (``time.monotonic()``).

    Returns:
        dict[str, Any]: The result.

    Raises:
        ApiError: For an input IDTrack refuses, a search over its budget, or a request out of time.
    """
    return _searched(lambda budget: graph.graph.convert(identifier, arguments, budget), arguments, settings, deadline)


def verify_one(
    graph: LoadedGraph, identifier: str, arguments: ConversionArguments, settings: Settings, deadline: float
) -> dict[str, Any]:
    """Convert one identifier as :py:func:`convert_one` does and check its evidence again: ``API.verify_evidence``.

    Args:
        graph: The graph.
        identifier: The identifier (checked by :py:func:`require_text`).
        arguments: The arguments.
        settings: The budgets.
        deadline: The request's deadline (``time.monotonic()``).

    Returns:
        dict[str, Any]: ``rows``, the rows of evidence of the result, and ``problems``, IDTrack's sentence for each row
        or field not found again.

    Raises:
        ApiError: As :py:func:`convert_one`.
    """
    rows, problems = _searched(
        lambda budget: graph.graph.verify_evidence(identifier, arguments, budget), arguments, settings, deadline
    )
    return {"rows": rows, "problems": list(problems)}


def _searched[T](
    search: Callable[[float], T], arguments: ConversionArguments, settings: Settings, deadline: float
) -> T:
    """Run one search of IDTrack within its budget, the request's time left, answering its refusals as the API's.

    Raises:
        ApiError: For an input IDTrack refuses, a search over its budget, or a request out of time.
    """
    budget = min(settings.search_seconds, max(0.0, _remaining(deadline)))
    try:
        result = search(budget)
    except InputRefusedError as problem:
        raise answered(problem, _releases(arguments)) from None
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
    batch is dated first, as ``convert_many`` dates it, and every group read at its range
    (:py:meth:`idtrack_web_api.adapter.Dating.reading`).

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
    options: dict[str, Any] = {}
    if arguments.from_release == INFER:
        try:
            read, options = graph.graph.date_list(identifiers).reading()
        except InputRefusedError as problem:
            raise answered(problem, _releases(arguments), "body") from None
        arguments = replace(arguments, from_release=read)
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
            batch = graph.graph.convert_many(group, arguments, budget)
        except InputRefusedError as problem:
            raise answered(problem, _releases(arguments), "body") from None
        for result in batch.results:
            if budget < settings.search_seconds and _stopped(result):
                raise out_of_time(settings, len(done), total)
            error = result.get("error")
            if error is not None:
                error["code"] = item_error_code(str(error.get("type")))
        done.update(zip(group, batch.results, strict=True))
        batches.append(batch)
    return Converted(results=[done[identifier] for identifier in identifiers], batches=batches, options=options)


def _stopped(result: dict[str, Any]) -> bool:
    """Return whether a search of one item's result stopped on its budget.

    That is the item's error of IDTrack's budget, or a reading beside its answer listed as not followed
    (``other_readings``, reason ``not_followed``).
    """
    error = result.get("error")
    if error is not None:
        return bool(error.get("type") == SEARCH_BUDGET_ERROR_TYPE)
    return any(reading.get("reason") == "not_followed" for reading in result.get("other_readings") or ())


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


def check_release(graph: LoadedGraph, release: int | None, name: str) -> None:
    """Refuse a release the graph does not cover (as IDTrack refuses one: ``unknown_release``, the releases allowed).

    Args:
        graph: The graph.
        release: The release (``None``: nothing to check).
        name: The argument's name.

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
        raise answered(problem, {name: release})


def genes_named(graph: LoadedGraph, name: str, *, fold_case: bool, release: int | None = None) -> list[dict[str, Any]]:
    """Return IDTrack's ``API.genes_named(name, fold_case)``, each ``to_dict()``, those that hold at *release* only.

    IDTrack's call answers for every release, each match listing its ``releases``; with *release*, the API keeps the
    matches whose ``releases`` hold it, unchanged and in IDTrack's order (the meaning of the name at that release).

    Args:
        graph: The graph.
        name: The name (checked by :py:func:`require_text`).
        fold_case: Match without letter case.
        release: Only the matches that hold at this release (``None``: every match).

    Returns:
        list[dict[str, Any]]: The matches.

    Raises:
        ApiError: For an input IDTrack refuses, or a release the graph does not cover.
    """
    check_release(graph, release, "release")
    try:
        matches = graph.graph.genes_named(name, fold_case=fold_case)
    except InputRefusedError as problem:
        raise answered(problem) from None
    return matches if release is None else [m for m in matches if release in m.get("releases", ())]


def names_of(graph: LoadedGraph, gene: str, release: int | None) -> list[dict[str, Any]]:
    """Return IDTrack's ``API.names_of(gene, release)``, each ``to_dict()``.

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
        raise ApiError(problem.code, problem.message, argument="gene", allowed=problem.allowed) from None


def gene_page(graph: LoadedGraph, gene: str) -> dict[str, Any]:
    """Return IDTrack's ``API.gene_page(gene).to_dict()``.

    Args:
        graph: The graph.
        gene: An Ensembl gene id, with or without its version (checked by :py:func:`require_text`).

    Returns:
        dict[str, Any]: The gene id's life.

    Raises:
        ApiError: For an input IDTrack refuses: no gene id of the graph (a name, a transcript id), a version the graph
            does not hold, or one of the graph's internal names; each a refusal of the one id the endpoint takes,
            which it names `gene`.
    """
    try:
        return graph.graph.gene_page(gene)
    except InputRefusedError as problem:
        raise ApiError(problem.code, problem.message, argument="gene", allowed=problem.allowed) from None


def date_list(graph: LoadedGraph, identifiers: list[str], written: int | str | None = None) -> dict[str, Any]:
    """Return IDTrack's ``API.date_list(identifiers, written=written).to_dict()``.

    Args:
        graph: The graph.
        identifiers: The identifiers (each checked by :py:func:`check_text`).
        written: When the list was written, a year or a month; ``None``: no time is given.

    Returns:
        dict[str, Any]: The dating.

    Raises:
        ApiError: For an input IDTrack refuses.
    """
    try:
        return graph.graph.date_list(identifiers, written).body
    except InputRefusedError as problem:
        raise answered(problem, where="body") from None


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
    to_release = graph.graph.identity().snapshot_release if arguments.to_release is None else arguments.to_release
    databases = final_databases(graph, to_release)
    found: list[dict[str, Any]] = []
    for database in databases:
        if _remaining(deadline) <= 0:
            msg = "request_budget_exceeded"
            raise ApiError(
                msg,
                f"{len(found)} of the {len(databases)} databases were answered within the request's time budget "
                f"({settings.request_seconds:g} s); ask `GET .../convert` for the databases you need.",
                headers={"Retry-After": "5"},
                progress={"answered": len(found), "of": len(databases), "items": "databases"},
            )
        each = replace(arguments, to_release=to_release, to_database=database, explain=False)
        found.append({"database": database, "result": convert_one(graph, identifier, each, settings, deadline)})
    return to_release, found


@dataclass(frozen=True)
class Converted:
    """A batch converted: one result per identifier, the calls that made them, and the options of its reading.

    Attributes:
        results: One ``to_dict()`` per identifier, in input order.
        batches: The ``API.convert_many`` calls, in the order made (:py:func:`idtrack_web_api.adapter.write_table`).
        options: What the batch's reading adds to IDTrack's options of each call (``infer``: the list's dating).
    """

    results: list[dict[str, Any]]
    batches: list[Batch]
    options: dict[str, Any]
