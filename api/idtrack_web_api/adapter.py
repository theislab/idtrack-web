"""The one place where the web API calls IDTrack.

Every name of IDTrack the API uses is here: loading a graph, describing it, converting, dating a list, joining two
lists, looking up names, the months Ensembl published its releases, its errors, its result classes (whose fields are
the response schemas), its tables of codes and their titles, a batch's table as IDTrack writes it, its version. A
renamed argument or class of IDTrack is a change of this module alone (and of its tests, ``tests/test_adapter.py``). The
rest of the API speaks only to this module and sees IDTrack's results only as their ``to_dict()``, passed through
unchanged but for the lives of an answer's genes, which :py:mod:`idtrack_web_api.lives` reads from the graph and adds,
and every gene that had the text of an answer, which :py:mod:`idtrack_web_api.had_by` reads from it.

The web API applies none of IDTrack's rules itself: which releases, databases and identifiers a graph accepts is
decided by IDTrack, whose input errors are translated here into :py:class:`InputRefusedError` (a stable code, IDTrack's
message, the argument and the accepted values), and a search over its budget into :py:class:`SearchBudgetError`.
"""

from __future__ import annotations

import ast
import dataclasses
import functools
import json
import logging
import math
import re
import time
import traceback
from dataclasses import dataclass
from importlib import metadata
from pathlib import Path
from types import FunctionType
from typing import IO, TYPE_CHECKING, Any, NamedTuple, cast

import idtrack
from idtrack import catalogue as _catalogue
from idtrack import dating as _dating
from idtrack import errors as _errors
from idtrack import ids as _ids
from idtrack import join as _join
from idtrack import output as _output
from idtrack import reading as _reading
from idtrack import releases as _releases
from idtrack import report as _report
from idtrack import results as _results
from idtrack.api import API
from idtrack.graph import GRAPH_FORMAT_VERSION
from idtrack.lists import is_ensembl_id
from idtrack.organisms import ALIASES, NCBI_GENE_DATABASE, SYMBOL_DATABASES, resolve_organism
from idtrack.settings import NON_BRIDGING_DATABASES, GraphSettings, SearchSettings

from idtrack_web_api import around, certainty, citation, forms, had_by, lives, names, tenure

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Mapping

    from idtrack_web_api.had_by import HadBy, OtherMeaning

log = logging.getLogger("idtrack_web_api")

#: The graph file format this IDTrack reads.
FORMAT_VERSION: int = GRAPH_FORMAT_VERSION

#: IDTrack's result classes whose ``to_dict()`` the API returns, by the name the API's schemas give them.
RESULT_CLASSES: dict[str, type] = {
    "ConversionResult": _results.ConversionResult,
    "Candidate": _results.Candidate,
    "OtherReading": _results.OtherReading,
    "ErrorInfo": _results.ErrorInfo,
    "ExplainedPath": _results.ExplainedPath,
    "PathNode": _results.PathNode,
    "GenePlace": _results.GenePlace,
    "PathStep": _results.PathStep,
    "SharedIdentifierCheck": _results.SharedIdentifierCheck,
    "Note": _results.Note,
    "EvidenceRow": _results.EvidenceRow,
    "GraphDescription": _results.GraphDescription,
    "AssemblyDescription": _results.AssemblyDescription,
    "NameMatch": _results.NameMatch,
    "GeneLife": _results.GeneLife,
    "GeneVersion": _results.GeneVersion,
    "ListDate": _results.ListDate,
    "SourceInference": _results.SourceInference,
    "ReleaseRange": _releases.ReleaseRange,
    "ReleaseDate": _results.ReleaseDate,
    "Provenance": _results.Provenance,
}

#: The names IDTrack's result classes write in their annotations that live outside :py:mod:`idtrack.results` (it
#: imports the release range only for its type checker): the names to read those annotations with.
ANNOTATION_NAMES: dict[str, type] = {"ReleaseRange": _releases.ReleaseRange}

#: The names whose display links are kept (:py:func:`_keep_display_links`): those of the answers under way.
_DISPLAY_NAMES_KEPT = 64

#: IDTrack's two Ensembl gene namespaces a conversion can end in, and whether each writes the id's version.
ENSEMBL_NAMESPACES: dict[str, bool] = {"ensembl_gene": True, "base_ensembl_gene": False}

# IDTrack's input errors, the most specific first: the first class of an error's method resolution order found here
# names its code. A version of a gene id the graph does not hold, which ``API.names_of`` and ``API.gene_page`` refuse
# (``API.convert`` answers it as a result), is an argument the endpoint names and is refused as one
# (``invalid_argument``, IDTrack's message listing the versions there are). IDTrack's refusals that the API's own checks
# make unreachable through its endpoints (an argument of the wrong type, which the API's typed parameters refuse first;
# an inactive release or an unknown assembly, which ``API.convert`` answers as results or falls back from, and which no
# endpoint takes as an argument) have no code of their own: should one arrive, its root class answers it
# (``invalid_input``, with IDTrack's message).
_INPUT_CODES: dict[type[BaseException], str] = {
    _errors.UnknownOrganismError: "unknown_organism",
    _errors.UnknownReleaseError: "unknown_release",
    _errors.UnknownDatabaseError: "unknown_database",
    _errors.UnknownIdentifierError: "unknown_identifier",
    _errors.UnknownVersionError: "invalid_argument",
    _errors.MissingValueError: "missing_value",
    _errors.InvalidArgumentError: "invalid_argument",
    _errors.InputError: "invalid_input",
}

#: IDTrack's own tables of the codes its results carry, each code to its meaning: what came back
#: (``ConversionResult.status``), what an answer rests on (``route``), what became of the identifier (``change``), what
#: decided the answer (``decided_by``) and how many independent origins agree (``agreement``, ``origins_for``), how the
#: two releases' assemblies relate (``assembly_relation``), the kinds of statement and of evidence
#: (``EvidenceRow.kind``, ``Candidate.links``) and the nearness of two places (``EvidenceRow.place``), the steps of a
#: path (``PathStep.kind``, ``reason``), how an identifier matched (``match``: a step after its prefixes), why another
#: reading is reported (``OtherReading.reason``), where two genes lie relative to each other
#: (``SharedIdentifierCheck.places``, ``PathStep.places``), the rules that take or refuse a link through a shared
#: identifier (``SharedIdentifierCheck.through``), the standard columns of a table, the classes of IDTrack's reports,
#: the methods a join compares and the kinds of file a list is read from.
STATUSES: dict[str, str] = dict(_results.STATUSES)
ROUTES: dict[str, str] = dict(_results.ROUTES)
CHANGES: dict[str, str] = dict(_results.CHANGES)
DECIDED_BY: dict[str, str] = dict(_results.DECIDED_BY)
AGREEMENTS: dict[str, str] = dict(_results.AGREEMENTS)
ORIGINS: dict[str, str] = dict(_results.ORIGINS)
ASSEMBLY_RELATIONS: dict[str, str] = dict(_results.ASSEMBLY_RELATIONS)
STATEMENTS: dict[str, str] = dict(_results.STATEMENTS)
PLACE_CLASSES: dict[str, str] = dict(_results.PLACE_CLASSES)
STEP_KINDS: dict[str, str] = dict(_results.STEP_KINDS)
STEP_REASONS: dict[str, str] = dict(_results.STEP_REASONS)
MATCH_STEPS: dict[str, str] = dict(_results.MATCH_STEPS)
MATCH_PREFIXES: dict[str, str] = dict(_results.MATCH_PREFIXES)
READING_REASONS: dict[str, str] = dict(_results.READING_REASONS)
PLACE_RELATIONS: dict[str, str] = dict(_results.PLACE_RELATIONS)
SHARED_IDENTIFIER_RULES: dict[str, str] = dict(_results.SHARED_IDENTIFIER_RULES)
SHARED_IDENTIFIER_RULES_TAKEN: frozenset[str] = frozenset(_results.SHARED_IDENTIFIER_RULES_TAKEN)
STANDARD_COLUMNS: dict[str, str] = dict(_results.STANDARD_COLUMNS)
REPORT_CLASSES: dict[str, dict[str, str]] = {report: dict(c) for report, c in _results.REPORT_CLASSES.items()}
JOIN_METHODS: dict[str, str] = dict(_results.JOIN_METHODS)
#: What a method of a join does with a feature (the columns of :py:data:`JOIN_METHODS` in a join's table).
METHOD_OUTCOMES: dict[str, str] = dict(_report.METHOD_OUTCOMES)
LIST_KINDS: dict[str, str] = dict(_results.LIST_KINDS)

#: What a note weighs (``Note.tone``): tone to meaning.
NOTE_TONES: dict[str, str] = dict(_results.NOTE_TONES)
#: What a reader should weigh about one answer (``Note.code``): code to its tone and meaning, in IDTrack's order.
NOTE_CODES: dict[str, tuple[str, str]] = {code: (n.tone, n.meaning) for code, n in _results.NOTE_CODES.items()}
#: The note codes that say why a result has no target or answers another question than the one asked.
STATUS_NOTE_CODES: tuple[str, ...] = tuple(_results.STATUS_NOTE_CODES)
#: The kinds of evidence (``EvidenceRow.kind``), the strongest first: each with the statement its rows belong to, the
#: origin behind it, the route of an answer that rests on it first, the kind of step that shows it (``None``: none) and
#: what a row of it says.
EVIDENCE_KINDS: dict[str, dict[str, str | None]] = {
    code: {"statement": k.statement, "origin": k.origin, "route": k.route, "step": k.step, "meaning": k.meaning}
    for code, k in _results.EVIDENCE_KINDS.items()
}


def title_of(code: str) -> str:
    """Return the title of a code whose table gives none: the code with ``_`` as spaces (``no_target``: "no target").

    The codes of IDTrack's tables of statuses, routes, changes, kinds of decision and the others read as their title
    once spaced; only notes and step reasons have titles of their own (:py:func:`note_title`, :py:func:`step_title`).

    Args:
        code: The code.

    Returns:
        str: The title.
    """
    return code.replace("_", " ")


def note_title(code: str) -> str:
    """Return the title of a note code (a few words for a mark on a page), IDTrack's own (``NoteCode.title``).

    Args:
        code: A key of :py:data:`NOTE_CODES`.

    Returns:
        str: The title.

    Raises:
        KeyError: For a code that is not one of IDTrack's.
    """
    return _results.NOTE_CODES[code].title


def step_title(code: str) -> str:
    """Return the title of a step reason (a few words for a drawn step), IDTrack's own (``STEP_REASON_TITLES``).

    Args:
        code: A key of :py:data:`STEP_REASONS`.

    Returns:
        str: The title.

    Raises:
        KeyError: For a code that is not one of IDTrack's.
    """
    return _results.STEP_REASON_TITLES[code]


#: IDTrack's table of the statements of Ensembl a release's month is taken from (``ReleaseDate.sources``): code to
#: text (``idtrack.releases.RELEASE_DATE_SOURCES``).
RELEASE_DATE_SOURCES: dict[str, str] = dict(_releases.RELEASE_DATE_SOURCES)

#: The pattern of a batch item that may be another item made unique by a single-cell tool (``<item>-1``, ``.1``,
#: ``_1``): IDTrack's own (``idtrack.ids.NUMBERED_SUFFIX``), by which ``API.convert_many`` answers such an item as a
#: copy of the item it extends (``match`` ``copy:...``). The API converts the items tied by it in one call.
NUMBERED_SUFFIX: re.Pattern[str] = _ids.NUMBERED_SUFFIX
#: The words of that pattern, the one sentence every text of the API gives it: a separator of the pattern's and a number
#: (any number, not only 1), appended.
COPY_SUFFIX_WORDS = "`-`, `.` or `_` and a number appended"

#: The ``type`` IDTrack writes in a batch item's ``error`` when that identifier's search ran over its budget.
SEARCH_BUDGET_ERROR_TYPE: str = _errors.SearchBudgetExceededError.__name__


class InputRefusedError(Exception):
    """IDTrack refused an input: the caller's to change.

    Attributes:
        code: The API's code of the kind of input.
        message: IDTrack's message.
        argument: The argument, where IDTrack names one.
        allowed: The accepted values, where IDTrack lists them.
    """

    def __init__(self, code: str, message: str, argument: str | None, allowed: tuple[Any, ...] | None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.argument = argument
        self.allowed = allowed


@dataclass(frozen=True)
class Readings:
    """What a list of a join takes to read: each of its distinct identifiers once at every release it is read at.

    Attributes:
        identifiers: The distinct identifiers.
        releases: The releases the list is read at (1 where it is read at none in particular).
        read_at: Those releases in words' form (``48-75``), ``None`` where at none in particular.
        inferred: Whether they are the ones its identifiers fit best, not the ones it was sent with.
    """

    identifiers: int
    releases: int
    read_at: str | None
    inferred: bool

    @property
    def count(self) -> int:
        """The readings."""
        return self.identifiers * self.releases


class TooManyReadingsError(Exception):
    """A join takes more readings than it may; nothing was searched.

    Attributes:
        sides: What each list takes, by its name (``a``, ``b``).
    """

    def __init__(self, sides: dict[str, Readings]) -> None:
        super().__init__(sides)
        self.sides = sides


class SearchBudgetError(Exception):
    """One identifier's search needed more than its budget.

    Attributes:
        message: IDTrack's message.
        states_exhausted: The budget of states was reached (otherwise the budget of seconds).
    """

    def __init__(self, message: str, *, states_exhausted: bool) -> None:
        super().__init__(message)
        self.message = message
        self.states_exhausted = states_exhausted


class GraphLoadError(Exception):
    """A file could not be loaded as a graph this IDTrack reads (IDTrack's message)."""


#: A list written as Python writes one (``['a', 'b']``, ``[56, 57]``) inside a message, with the word before it.
_LISTED = re.compile(r"(?:valid: )?\[((?:'(?:[^'\\]|\\.)*'|\d+)(?:, (?:'(?:[^'\\]|\\.)*'|\d+))*)\]")


def readable(message: str, allowed: tuple[Any, ...] | None) -> str:
    """Return IDTrack's message with the list of accepted values it writes (Python's spelling) as a reference to them.

    IDTrack's refusals write the accepted values into their message as Python writes a list; the API sends the same
    values as ``allowed``, a JSON array. A list in the message that holds exactly the values of ``allowed`` is written
    as ```allowed` lists the N accepted``, so that the message is plain words; every other word is IDTrack's.

    Args:
        message: IDTrack's message.
        allowed: The accepted values IDTrack gives.

    Returns:
        str: The message.
    """
    if not allowed:
        return message

    def replaced(found: re.Match[str]) -> str:
        try:
            values = ast.literal_eval(f"[{found.group(1)}]")
        except (ValueError, SyntaxError):
            return found.group(0)
        if [str(v) for v in values] != [str(v) for v in allowed]:
            return found.group(0)
        return f"`allowed` lists the {len(values)} accepted"

    return _LISTED.sub(replaced, message)


def input_problem(error: BaseException) -> InputRefusedError | None:
    """Return the translation of one of IDTrack's input errors, or ``None`` for any other error.

    Args:
        error: An exception.

    Returns:
        InputRefusedError | None: The problem (IDTrack's message, its list of accepted values written as a reference
        to ``allowed``: :py:func:`readable`).
    """
    for cls in type(error).__mro__:
        code = _INPUT_CODES.get(cls)
        if code is not None and isinstance(error, _errors.InputError):
            return InputRefusedError(code, readable(error.message, error.allowed), error.argument, error.allowed)
    return None


def item_error_code(error_type: str) -> str:
    """Return the API's code of the error that stopped one item of a batch, by the class IDTrack names in it.

    ``API.convert_many`` records an item's error by its class's name (``ErrorInfo.type``): an input error of IDTrack
    answers with its code, as the same input sent alone to ``/convert`` would (:py:func:`input_problem`); a search over
    its budget is ``search_budget_exceeded``; any other error ``internal_error``.

    Args:
        error_type: The class name IDTrack recorded.

    Returns:
        str: The code.
    """
    cls = getattr(_errors, error_type, None)
    if not isinstance(cls, type):
        return "internal_error"
    if issubclass(cls, _errors.SearchBudgetExceededError):
        return "search_budget_exceeded"
    for base in cls.__mro__:
        code = _INPUT_CODES.get(base)
        if code is not None:
            return code
    return "internal_error"


def batch_groups(identifiers: list[str]) -> list[list[str]]:
    """Return the distinct identifiers of a batch in the groups that ``API.convert_many`` answers together.

    ``API.convert_many`` answers an item as itself, except an item that extends another item of the batch by a
    numbered suffix (:py:data:`NUMBERED_SUFFIX`), which it may answer as that item's copy (IDTrack's rule for names
    that a single-cell tool made unique: an item that is another item of the batch with ``-``, ``.`` or ``_`` and
    a number appended, and is itself no exact name at the release it is read at, is answered as that item: ``INS-1``
    beside ``INS``). Items tied so, directly or through a chain (``INS``, ``INS-1``, ``INS-1-1``), are one group; every
    other item is a group of its own. Converting each group by one ``convert_many`` call gives every item the answer
    that one call over the whole batch gives it (``tests/test_endpoints.py`` compares the two), and lets the API check
    the request's time between groups.

    Args:
        identifiers: The batch, as given.

    Returns:
        list[list[str]]: The groups, each in the order of first appearance, ordered by their first item.
    """
    distinct = list(dict.fromkeys(identifiers))
    given = set(distinct)
    root = {identifier: identifier for identifier in distinct}

    def find(identifier: str) -> str:
        while root[identifier] != identifier:
            root[identifier] = root[root[identifier]]
            identifier = root[identifier]
        return identifier

    for identifier in distinct:
        found = NUMBERED_SUFFIX.match(identifier.strip())
        if found is not None and found.group(1) in given:
            root[find(identifier)] = find(found.group(1))
    groups: dict[str, list[str]] = {}
    for identifier in distinct:  # a group is placed where its first item stands
        groups.setdefault(find(identifier), []).append(identifier)
    first = {identifier: position for position, identifier in enumerate(distinct)}
    return sorted(groups.values(), key=lambda group: first[group[0]])


def _translated(function: Any, *args: Any, **kwargs: Any) -> Any:
    """Call IDTrack, translating its input errors and an exceeded search budget."""
    try:
        return function(*args, **kwargs)
    except _errors.SearchBudgetExceededError as error:
        raise SearchBudgetError(str(error), states_exhausted=error.states >= error.budget_states) from None
    except _errors.InputError as error:
        problem = input_problem(error)
        if problem is None:  # every InputError is in _INPUT_CODES (its root is)
            raise
        raise problem from None


class _Candidates:
    """IDTrack's API and its graph as ``dating.releases_of`` asks them, which keeps the nodes a name can be read as.

    To look for these nodes a second time is half of what it costs to tell the annotation's own names.

    Attributes:
        graph: What the dating asks: this, which hands on whatever it does not hold.
        kept: The name last looked for, and its nodes (``TheGraph.name_candidates``).
    """

    def __init__(self, graph: Any) -> None:
        self.graph = self
        self.kept: tuple[str, tuple[str, ...]] = ("", ())
        self._graph = graph

    def __getattr__(self, name: str) -> Any:
        value = getattr(self._graph, name)
        self.__dict__[name] = value  # the next name finds it here
        return value

    def name_candidates(self, name: str) -> tuple[str, ...]:
        if self.kept[0] != name:
            self.kept = (name, self._graph.name_candidates(name))
        return self.kept[1]


def _keep_display_links(api: API) -> None:
    """Let the graph keep the display names it read last: the genes each of a few names is shown for.

    To tell whether a name is one gene's display name, IDTrack reads the genes of all it is shown for
    (``TheGraph.display_links``, ``TheGraph.display_releases``), and it asks for each gene of the name in turn: of a
    name of a thousand genes it read a thousand rows a thousand times, which was most of the time of its answer. What
    is kept is what was read; the graph never changes.

    Args:
        api: The API of the graph.
    """
    displays: Any = api.graph._frozen().displays  # noqa: SLF001 - the table has no public name
    if not hasattr(displays.of_node, "cache_info"):
        displays.of_node = functools.lru_cache(maxsize=_DISPLAY_NAMES_KEPT)(displays.of_node)


def _date_list_noting(found: dict[str, frozenset[int]], own: dict[str, frozenset[int]]) -> Callable[..., Any]:
    """Return IDTrack's ``dating.date_list``, which also writes down what it reads of each identifier.

    IDTrack finds the releases of every identifier (``dating.releases_of``) and returns their counts alone. To find
    them a second time makes the dating of 1,000 names a third slower, so its own function is run with a
    ``releases_of`` that keeps what it returns, and that asks at once whether a name is the annotation's own, while the
    nodes of the name are at hand. ``tests/test_lists.py`` holds that the dating is the same and that what is kept adds
    up to its counts.

    Args:
        found: Where the releases of every identifier are written, by the identifier as IDTrack reads it.
        own: Where :py:func:`_own_releases` of every name is written; an Ensembl ID is no name, and not in it.

    Returns:
        Callable: ``dating.date_list``, with the same arguments.
    """
    idtracks = _dating.date_list

    def date_list(api: API, *args: Any, **kwargs: Any) -> Any:
        asked: Any = _Candidates(api.graph)
        databases = frozenset(
            d for d in api.graph.available_external_databases if d.partition(" ")[0] in NON_BRIDGING_DATABASES
        )

        def releases_of(_api: API, text: str) -> frozenset[int]:
            found[text] = _dating.releases_of(asked, text)
            if not is_ensembl_id(text):
                own[text] = _own_releases(asked, text, databases)
            return found[text]

        noting = FunctionType(idtracks.__code__, {**vars(_dating), "releases_of": releases_of}, idtracks.__name__)
        noting.__kwdefaults__ = idtracks.__kwdefaults__
        return noting(api, *args, **kwargs)

    return date_list


def _own_releases(graph: Any, name: str, databases: frozenset[str]) -> frozenset[int]:
    """Return the releases at which Ensembl's annotation gives a name that no name authority ever gave.

    Ensembl names a gene without a symbol after its clone or its family of RNAs. A table made with an annotation holds
    these names, and a list of symbols does not. Only the assembly that serves a release is asked.

    Args:
        graph: IDTrack's graph (:py:class:`_Candidates`).
        name: The name, as IDTrack reads it.
        databases: The graph's databases of such names (IDTrack's ``NON_BRIDGING_DATABASES``; the graph's name of one
            may go on after a space).

    Returns:
        frozenset[int]: The releases; empty where an authority (``TheGraph.authority_databases``) gave the name at any.
    """
    nodes = [graph.trios(node) for node in graph.name_candidates(name)]
    if all(databases.isdisjoint({trio[0] for trio in trios}) for trios in nodes):
        return frozenset()  # nearly every symbol: told by its databases, without a look at each release
    serving = graph.serving_assembly
    served = [(database, release) for trios in nodes for database, at, release in trios if serving.get(release) == at]
    if any(database in graph.authority_databases for database, _release in served):
        return frozenset()
    return frozenset(int(release) for database, release in served if database in databases)


class Judged(NamedTuple):
    """What a reader needs to judge an answer: the fields of these names in it (:py:meth:`Graph._written`).

    One that could not be made holds nothing here, and :py:class:`Parts` names it.
    """

    had_by: HadBy
    other_meanings: list[OtherMeaning]
    symbols_read: list[lives.SymbolRead]
    symbol_of: list[str]
    y_copies: list[str]
    certainty: dict[str, Any] | None


class Parts:
    """The making of what the API adds to an answer, part by part: one that a fault keeps from being made is named.

    IDTrack's own answer then still reaches the reader, alone or in its list. What the part holds instead (``null``,
    nothing) says "none" elsewhere, so its name is given with it (``not_added`` of the answer).

    Attributes:
        missing: The parts not made, in the order they were asked for.
    """

    def __init__(self, logged: set[tuple[str, str, int]]) -> None:
        """Make the parts of one answer.

        Args:
            logged: The places of the faults that the log holds already, by file and line: a list that meets a fault in
                each of its names writes it once.
        """
        self.missing: list[str] = []
        self._logged = logged

    def made[T](self, part: str, make: Callable[[], T], instead: T, *, needs: Iterable[str] = ()) -> T:
        """Return a part of the answer, or what stands in its place where it cannot be made.

        Args:
            part: The part's name: the field that holds it.
            make: What makes it.
            instead: What stands in its place.
            needs: The parts it is made from: where one of them is missing, so is this.

        Returns:
            T: The part.
        """
        if not set(needs).isdisjoint(self.missing):
            self.missing.append(part)
            return instead
        try:
            return make()
        except Exception as error:
            self.missing.append(part)
            at = traceback.extract_tb(error.__traceback__)[-1]
            place = (part, at.filename, at.lineno or 0)
            if place not in self._logged:
                self._logged.add(place)
                log.exception("`%s` could not be added to an answer (written once for each place of the fault).", part)
            return instead


class _Noting:
    """IDTrack's API, which also keeps the tables of the conversions made with it.

    IDTrack's join converts each list and returns a report that leaves out the evidence of the answers. To convert them
    a second time would double the join's time, so its own function is given this in the place of the API.
    ``tests/test_join.py`` holds that the report is the same.

    Attributes:
        tables: The tables, in the order they were made.
    """

    def __init__(self, api: API) -> None:
        """Keep the tables of this API.

        Args:
            api: The API.
        """
        self.tables: list[Any] = []
        self._api = api

    def __getattr__(self, name: str) -> Any:
        """Return the API's own attribute."""
        return getattr(self._api, name)

    def convert_many(self, *args: Any, **kwargs: Any) -> Any:
        """Return ``API.convert_many(...)``, and keep it."""
        table = self._api.convert_many(*args, **kwargs)
        self.tables.append(table)
        return table


def stable_id_of(identifier: str) -> str:
    """Return an Ensembl ID without its version (IDTrack's ``ids.stable_id_of``); any other text as it is.

    Args:
        identifier: The identifier.

    Returns:
        str: The identifier without version.
    """
    return str(_ids.stable_id_of(identifier))


def organism_of(name: str) -> str | None:
    """Return the organism a name means (``pig``, ``Sus scrofa``, ``sus_scrofa``), without the network.

    Args:
        name: The name.

    Returns:
        str | None: The organism's production name; ``None`` if IDTrack knows no such organism.
    """
    try:
        return resolve_organism(name)
    except _errors.UnknownOrganismError:
        return None


def organism_aliases(organism: str) -> tuple[str, ...]:
    """Return the short names IDTrack declares for an organism (``idtrack.organisms.ALIASES``).

    Args:
        organism: The organism's production name.

    Returns:
        tuple[str, ...]: The short names (lower case).
    """
    return tuple(ALIASES.get(organism, ()))


def release_dates() -> list[dict[str, Any]]:
    """Return ``[d.to_dict() for d in idtrack.releases.release_dates().values()]``: every release IDTrack dates.

    The months Ensembl published its releases are IDTrack's table that ships with the package, the same for every
    organism and graph: no graph and no network is read.

    Returns:
        list[dict[str, Any]]: Each release's date (``release``, ``year``, ``month``, ``sources``), ascending.
    """
    return [date.to_dict() for date in _releases.release_dates().values()]


def release_dates_provenance() -> dict[str, Any]:
    """Return ``idtrack.releases.provenance()``: where IDTrack's table of release dates comes from.

    Returns:
        dict[str, Any]: ``retrieved``, ``sources`` and ``disagreements``, as IDTrack gives them.
    """
    return dict(_releases.provenance())


def idtrack_version() -> str:
    """Return the version of the IDTrack that answers.

    Returns:
        str: The version.
    """
    return str(idtrack.__version__)


def released_graphs() -> list[dict[str, Any]]:
    """Return the graphs IDTrack's catalogue publishes that this IDTrack reads: organism and snapshot release.

    The catalogue ships with the package (``idtrack.catalogue.catalogue()``); a graph of another file format is not
    listed, since this IDTrack would refuse it.

    Returns:
        list[dict[str, Any]]: ``{"organism", "snapshot_release"}``, by organism, then release.
    """
    return [
        {"organism": entry.organism, "snapshot_release": entry.snapshot_release}
        for entry in sorted(_catalogue.catalogue().readable(), key=lambda e: (e.organism, e.snapshot_release))
    ]


def idtrack_commit() -> str | None:
    """Return the commit of the installed IDTrack where its installation records one (PEP 610), else ``None``.

    Returns:
        str | None: The commit.
    """
    try:
        text = metadata.distribution("idtrack").read_text("direct_url.json")
    except metadata.PackageNotFoundError:
        return None
    if not text:
        return None
    commit = (json.loads(text).get("vcs_info") or {}).get("commit_id")
    return commit if isinstance(commit, str) else None


@dataclass(frozen=True)
class Identity:
    """What a loaded graph is (from its description).

    Attributes:
        organism: The organism.
        snapshot_release: The last release of the graph.
        content_digest: The digest of its content (``None`` for a graph made in memory).
        format_version: Its file's format version.
        package_version: The IDTrack version that built it.
        package_commit: The IDTrack commit that built it, where known.
        build_date: When it was built.
    """

    organism: str
    snapshot_release: int
    content_digest: str | None
    format_version: int | None
    package_version: str | None
    package_commit: str | None
    build_date: str | None


#: The most gene IDs whose way to a release is kept, some ten megabytes.
_LED_TO_MOST = 100_000


class Graph:
    """One loaded graph, and the IDTrack calls the API makes on it. Every answer is IDTrack's ``to_dict()``."""

    def __init__(self, api: API) -> None:
        """Hold IDTrack's API over a graph.

        Args:
            api: The API.
        """
        self.api = api
        _keep_display_links(api)
        #: The API where a gene's symbol is told: also that of a gene outside the reference sequence.
        self.named = names.everywhere(api)
        #: The API where all of a gene's names are told: also those given to its transcripts and proteins.
        self.named_whole = names.everywhere(api, whole=True)
        #: Where a gene ID leads at a release: a name's genes are asked again with every name they had.
        self._led_to: dict[tuple[str, int], tuple[str, ...]] = {}
        #: Whether a database gives a gene one entry as a rule at a release, by both.
        self._single: dict[tuple[str, int], bool] = {}
        #: The faults that the log holds of what the API adds to an answer (:py:class:`Parts`).
        self._logged: set[tuple[str, str, int]] = set()
        self._description = api.describe()
        self._databases = self._release_databases()

    @classmethod
    def load(
        cls,
        path: str,
        budget_states: int | None = None,
        budget_seconds: float | None = None,
        cache_entries: int | None = None,
    ) -> Graph:
        """Load a graph file (no network, no build).

        Args:
            path: The file.
            budget_states: The search budget of one identifier in states (``None``: IDTrack's default).
            budget_seconds: The search budget of one identifier in seconds (``None``: IDTrack's default).
            cache_entries: The bound of each of the graph's per-node caches; the caches of trios and of names a tenth
                of it, as in IDTrack's default (``None``: IDTrack's default, 200,000).

        Returns:
            Graph: The graph.

        Raises:
            GraphLoadError: If IDTrack cannot load it.
        """
        budget: dict[str, Any] = {}
        if budget_states is not None:
            budget["budget_states"] = budget_states
        if budget_seconds is not None:
            budget["budget_seconds"] = budget_seconds
        caches = None
        if cache_entries is not None:
            tenth = max(1, cache_entries // 10)
            sizes = {"adjacency": cache_entries, "node": cache_entries, "edges": cache_entries}
            caches = GraphSettings(cache_sizes={**sizes, "summary": cache_entries, "trios": tenth, "names": tenth})
        try:
            return cls(API.load(path, search=SearchSettings(**budget), graph_settings=caches))
        except _errors.IdtrackError as error:
            raise GraphLoadError(str(error)) from None

    def identity(self) -> Identity:
        """Return what the graph is.

        Returns:
            Identity: Organism, snapshot, digest, format and build record.
        """
        d = self._description
        return Identity(
            organism=d.organism,
            snapshot_release=d.snapshot_release,
            content_digest=d.content_digest,
            format_version=d.format_version,
            package_version=d.package_version,
            package_commit=d.package_commit,
            build_date=d.build_date,
        )

    def file_name(self) -> str:
        """Return the name IDTrack gives the graph's file: ``API.graph_path`` of its organism and releases.

        ``graph_<organism>_assembly<assembly>_min<first release>_max<snapshot release>.npz``, the name ``idtrack build``
        writes the graph under; the store keeps it under its SHA-256 instead.

        Returns:
            str: The file's name, without a folder.
        """
        d = self._description
        return Path(API.graph_path(d.organism, d.snapshot_release, ".", first_release=int(d.releases[0]))).name

    def warm(self) -> dict[str, float]:
        """Have IDTrack make everything it makes once per process, and return the seconds each took.

        IDTrack makes some tables of the whole graph, and loads some modules, the first time something asked needs them:
        the releases of each assembly, the hyper-connected nodes, the facts by which it counts genes, the punctuation
        that no identifier holds (read from every name of the graph, at the first string that carries some and that the
        graph does not hold), the case in which the graph writes each symbol (at the first plain string that it does not
        hold), the package in whose tables a join is reported, the databases whose versions count edits, the genes in
        the regions that Y shares with X, and the releases at which each kind of link holds. Made here, in the master
        before the fork, they are made once and shared by every worker, instead of once per worker in some visitor's
        request: with the time, each worker is spared its own copy of the pages they are read from. What the
        accessors of ``TheGraph`` do not give is made by asking, as a visitor would: of a string that names nothing, so
        that no answer depends on the graph.

        The rule is that no first question of its kind costs more than the next, whatever it is
        (``tests/test_first_questions.py`` asks every kind).

        Returns:
            dict[str, float]: Seconds per step.
        """
        graph = self.api.graph
        header, plain = "sp|QQQQQ|QQQ_QQQ", "QQQQQ"
        steps: dict[str, Any] = {
            "assembly_releases": lambda: graph.assembly_releases,
            "serving_assembly": lambda: graph.serving_assembly,
            "hyperconnective_nodes": lambda: graph.hyperconnective_nodes,
            "count_genes": lambda: graph.count_genes(()),
            "version_change_shares": graph.version_change_shares,
            "served_links": lambda: self._links,
            "pseudoautosomal_y": lambda: graph.in_pseudoautosomal_y("", self.identity().snapshot_release),
            "convert": lambda: self.api.convert(header),
            "convert_plain": lambda: self.api.convert(plain),
            "join": lambda: self.api.join([header], [header]),
        }
        seconds: dict[str, float] = {}
        for name, step in steps.items():
            start = time.monotonic()
            step()
            seconds[name] = time.monotonic() - start
        return seconds

    def history_counts(self) -> dict[str, Any]:  # noqa: PLR0912 - one pass over the backbone
        """Count Ensembl's stable id history of genes as the graph holds it, from ``TheGraph``'s public interface.

        Every node of the history backbone (``TheGraph.is_backbone``) is read: a gene version's active releases
        (``TheGraph.active_releases``), and every history edge that leaves it (``TheGraph.history_edges``), told by
        plain facts only: from the creation marker ``<id>.Void`` (an id created; its edge's two releases are the
        release it begins), to the retirement marker ``<id>.Retired``, to the node itself (the id and version kept,
        with a score; the edge of an id alive at the last release, whose later release is infinite, is left out), to
        another version of the same stable id, or to a version of another id. Per pair of releases it also counts
        the fan of Ensembl's mapping, from the same edges: the gene versions with edges to two or more distinct gene
        versions across the pair (``one_to_many``; the version itself among them where it is kept), and the gene
        versions reached by edges from two or more distinct gene versions (``many_to_one``). These are counts of the
        edges' ends, not IDTrack's reading of a step of a path (``PathStep.reason``).

        Returns:
            dict[str, Any]: ``releases`` (each with ``release``, ``genes_active``, ``versions_active``, ``created``)
            and ``transitions`` (each with ``from_release``, ``to_release``, the counts by kind, ``scored``,
            ``one_to_many`` and ``many_to_one``).
        """
        graph = self.api.graph
        releases = [int(r) for r in graph.releases]
        masks: dict[str, int] = {}
        versions = dict.fromkeys(releases, 0)
        created = dict.fromkeys(releases, 0)
        kinds = ("version_changes", "id_changes", "same_version", "retired", "scored")
        transitions: dict[tuple[int, int], dict[str, int]] = {}
        # Per pair of releases: each earlier gene version's later ends, and each later version's earlier ends.
        later: dict[tuple[int, int], dict[str, set[str]]] = {}
        earlier: dict[tuple[int, int], dict[str, set[str]]] = {}
        for node in graph.nodes:
            if not graph.is_backbone(node):
                continue
            version = graph.version(node)
            marker = version in {"Void", "Retired"}
            if not marker:
                active = graph.active_releases(node)
                base = graph.base_id(node)
                masks[base] = masks.get(base, 0) | active.mask
                for release in active:
                    versions[int(release)] = versions.get(int(release), 0) + 1
            for edge in graph.history_edges(node):
                if version == "Void":
                    created[int(edge.new_release)] = created.get(int(edge.new_release), 0) + 1
                    continue
                if edge.node == node:
                    if isinstance(edge.new_release, float) and math.isinf(edge.new_release):
                        continue
                    kind = "same_version"
                elif graph.version(edge.node) == "Retired":
                    kind = "retired"
                elif graph.base_id(edge.node) == graph.base_id(node):
                    kind = "version_changes"
                else:
                    kind = "id_changes"
                pair = (int(edge.old_release), int(edge.new_release))
                counts = transitions.setdefault(pair, dict.fromkeys(kinds, 0))
                counts[kind] += 1
                if kind != "retired":
                    later.setdefault(pair, {}).setdefault(node, set()).add(edge.node)
                    earlier.setdefault(pair, {}).setdefault(edge.node, set()).add(node)
                if not math.isnan(edge.weight):
                    counts["scored"] += 1
        genes = list(masks.values())
        return {
            "releases": [
                {
                    "release": release,
                    "genes_active": sum(1 for mask in genes if mask >> release & 1),
                    "versions_active": versions.get(release, 0),
                    "created": created.get(release, 0),
                }
                for release in releases
            ],
            "transitions": [
                {
                    "from_release": a,
                    "to_release": b,
                    **counts,
                    "one_to_many": sum(1 for ends in later.get((a, b), {}).values() if len(ends) > 1),
                    "many_to_one": sum(1 for ends in earlier.get((a, b), {}).values() if len(ends) > 1),
                }
                for (a, b), counts in sorted(transitions.items())
            ],
        }

    def describe(self) -> dict[str, Any]:
        """Return ``API.describe().to_dict()``.

        Returns:
            dict[str, Any]: The description.
        """
        return self._description.to_dict()

    def releases(self) -> tuple[int, ...]:
        """Return the releases the graph covers, ascending.

        Returns:
            tuple[int, ...]: The releases.
        """
        return tuple(self._description.releases)

    def _release_databases(self) -> dict[str, Any]:
        """Return what a conversion to each release can end in, from IDTrack's own calls (made once, at load)."""
        releases = [int(r) for r in self._description.releases]
        at: dict[str, list[int]] = {}
        for release in releases:
            for database in self.api.final_databases(release):
                at.setdefault(str(database), []).append(release)
        forms = self.api.database_forms()
        graph = self.api.graph
        label_names = {str(k): str(v) for k, v in graph.label_names.items()}
        labels = frozenset(str(d) for d in graph.label_databases)
        authorities = frozenset(str(d) for d in graph.authority_databases)
        former: dict[str, list[str]] = {}
        for old, new in graph.renamed_databases.items():
            if not str(old).startswith("synonym_id::"):
                former.setdefault(str(new), []).append(str(old))

        def row(name: str) -> dict[str, Any]:
            if name in ENSEMBL_NAMESPACES:
                kind, versioned = "ensembl", ENSEMBL_NAMESPACES[name]
            else:
                kind, versioned = ("label" if name in labels else "accession"), None
            return {
                "name": name,
                "form": forms.get(name),
                "releases": at[name],
                "kind": kind,
                "versioned": versioned,
                "authority": name in authorities,
                "labels": label_names.get(name) if kind == "accession" else None,
                "labels_of": sorted(k for k, v in label_names.items() if v == name) if kind == "label" else [],
                "former_names": sorted(former.get(name, [])),
            }

        return {
            "releases": releases,
            "databases": [row(name) for name in sorted(at)],
            "by_assembly": self.api.databases_by_assembly(),
            "symbol_databases": list(SYMBOL_DATABASES.get(str(self._description.organism), ())),
        }

    def databases(self) -> dict[str, Any]:
        """Return, for every release, the databases a conversion to it can end in, and each assembly's databases.

        From IDTrack's ``API.final_databases(release)`` at each release of the graph, ``API.database_forms()`` and
        ``API.databases_by_assembly()``, computed when the graph is loaded.

        Returns:
            dict[str, Any]: ``releases`` (ascending), ``databases`` (each ``name``, ``form`` and the ``releases``
            whose final databases include it, sorted by name), ``by_assembly`` and ``symbol_databases`` (IDTrack's
            ``organisms.SYMBOL_DATABASES`` of the organism, in IDTrack's order).
        """
        return self._databases

    def final_databases(self, to_release: int | None) -> list[str]:
        """Return ``API.final_databases(to_release)``.

        Args:
            to_release: The target release (``None``: the snapshot release).

        Returns:
            list[str]: The databases.
        """
        return list(_translated(self.api.final_databases, to_release))

    def convert(self, identifier: str, arguments: ConversionArguments, budget_seconds: float) -> dict[str, Any]:
        """Return ``API.convert(identifier, ...).to_dict()``, with the lives of its path's genes where it is explained.

        Args:
            identifier: The identifier.
            arguments: The conversion's arguments.
            budget_seconds: This search's budget in seconds.

        Returns:
            dict[str, Any]: The result, as :py:meth:`_written` gives it.
        """
        result = _translated(self.api.convert, identifier, **arguments.keywords(), budget_seconds=budget_seconds)
        return self._written(result, arguments, budget_seconds)

    def _written(self, result: Any, arguments: ConversionArguments, budget_seconds: float) -> dict[str, Any]:
        """Return a result's ``to_dict()`` with what the API adds, and without what it rests on where none is asked.

        The API adds to IDTrack's answer and never changes what it returned: whoever asks the package of the same
        version the same question gets the same status, candidates and notes. What a reader could take wrongly from
        them is stated in a field beside them.

        ``answers_requested_database`` states whether the targets of the answer are IDs of the database asked. IDTrack
        lets the genes stand in for IDs that are missing there (``final_database`` is then ``ensembl_gene``), with the
        status ``no_target`` and, of an identifier read at a range of releases that gives several genes, ``tie``.

        A symbol is the one IDTrack writes in its table's column ``symbol`` (``report.authority_symbol``): the name
        that the organism's name authority gives a gene at the target release. Each candidate holds its gene's
        (``symbol``); ``symbols`` holds those of every gene the answer names at that release, so that a reader of the
        other readings or of Ensembl's record alone needs no second request, and ``display_names`` what Ensembl shows
        for those among them that have no symbol. ``symbol_of`` holds the genes whose symbol the name read is there
        (:py:func:`idtrack_web_api.names.symbol_of`). An explained path holds the lives of its
        genes (:py:func:`idtrack_web_api.lives.lives_of_answer`).

        What a reader needs to judge the answer stands beside it, the same for every question about one text:
        ``had_by``, every gene that had the text, when and as what (:py:mod:`idtrack_web_api.had_by`), each followed
        to the target release within the budget of one search, and ``other_meanings``, those of them that had it while
        the answer's genes did not; ``symbols_read``, what the genes read were called
        (:py:func:`idtrack_web_api.lives.symbols_read`); ``form``, what a text that was not found is by its form, and
        ``current_version``, of an accession asked with another (:py:mod:`idtrack_web_api.forms`); ``authority_ids``,
        the genes' numbers at the name authority; ``y_copies``, which of the genes beside them are copies on Y; and
        ``certainty``, whether all of this settles the answer or leaves it to decide
        (:py:mod:`idtrack_web_api.certainty`).

        ``not_added`` names those of these fields that a fault kept from being made (:py:class:`Parts`).
        """
        data = dict(result.to_dict())
        asked = (arguments.to_database or _ids.GENE).strip().casefold()
        data["answers_requested_database"] = any(candidate.best for candidate in result.candidates) and (
            result.final_database != _ids.GENE or asked == _ids.GENE
        )
        graph, to_release = self.api.graph, result.to_release
        parts = Parts(self._logged)
        judged = self._judged(
            result,
            arguments.list_releases,
            parts,
            from_database=arguments.from_database,
            inference=arguments.inference,
            budget_seconds=budget_seconds,
        )
        data["had_by"] = None if "had_by" in parts.missing else judged.had_by
        data["other_meanings"] = judged.other_meanings
        data["symbols_read"], data["symbol_of"] = judged.symbols_read, judged.symbol_of
        data["form"] = parts.made(
            "form", lambda: forms.form_of(graph, result.query_id, found=result.status != "not_found"), None
        )
        data["current_version"] = parts.made(
            "current_version", lambda: forms.current_version(graph, result.query_id, result.graph_id, to_release), None
        )
        data["y_copies"], data["certainty"] = judged.y_copies, judged.certainty
        shown = [
            *(rival["gene"] for rival in (data["certainty"] or {"rivals": []})["rivals"]),
            *(candidate["gene"] for candidate in data["candidates"]),
            *result.alternative_locus_genes,
            *(gene for reading in data["other_readings"] for gene in reading["genes"]),
            *(gene for bearer in judged.had_by["genes"] for gene in bearer["genes"] or ()),
            *(gene for read in data["symbols_read"] for gene in read["symbol_of"]),
            *(data["record_answer"] or ()),
            *data["no_target_genes"],
        ]
        found: dict[str, str | None] = parts.made(
            "symbols", lambda: {gene: self.symbol(gene, to_release) for gene in dict.fromkeys(shown)}, {}
        )
        for candidate in data["candidates"]:
            candidate["symbol"] = found.get(candidate["gene"])
        data["symbols"] = {gene: symbol for gene, symbol in found.items() if symbol is not None}
        shown_as: dict[str, dict[str, str]] = parts.made(
            "display_names",
            lambda: self.display_names((gene for gene, symbol in found.items() if symbol is None), to_release),
            {},
            needs=("symbols",),
        )
        data["display_names"] = shown_as
        numbers: dict[str, dict[str, str] | None] = parts.made(
            "authority_ids",
            lambda: {gene: forms.authority_id(graph, gene, to_release) for gene in result.answer_genes},
            {},
        )
        data["authority_ids"] = {gene: number for gene, number in numbers.items() if number is not None}
        if data["path"] is not None:
            of_path: list[dict[str, Any]] = parts.made("path.lives", lambda: lives.lives_of_answer(graph, data), [])
            data["path"] = {**data["path"], "lives": of_path}
        if not arguments.evidence:
            data["evidence"] = []
            # Whoever goes through a list reads who else had a name, where there is something to know of the row.
            if data["certainty"] is not None and data["certainty"]["code"] == "settled":
                data["had_by"] = None
        data["not_added"] = parts.missing
        return data

    def _judged(
        self,
        result: _results.ConversionResult,
        list_releases: _releases.ReleaseRange | None,
        parts: Parts,
        *,
        from_database: str | None,
        inference: bool,
        budget_seconds: float | None,
    ) -> Judged:
        """Return who else had the text of an answer, and how sure the answer is: the same for a list and for a join.

        Args:
            result: The conversion.
            list_releases: The releases that the identifier's list fits (``None``: not known).
            parts: What makes each field, and names those not made.
            from_database: The database the identifier was said to be of (``None``: none).
            inference: Whether inferred links were allowed.
            budget_seconds: The budget in seconds of each search that follows a gene to the target release.

        Returns:
            Judged: The fields of the answer that say it.
        """
        graph, to_release = self.api.graph, result.to_release
        matches = functools.cache(lambda: had_by.matches_of(graph, result))
        nobody: HadBy = {"count": 0, "genes": []}
        had = parts.made(
            "had_by",
            lambda: had_by.had_by(graph, matches(), lambda gene: self._leads_to(gene, to_release, budget_seconds)),
            nobody,
        )
        meanings: list[OtherMeaning] = parts.made(
            "other_meanings",
            lambda: had_by.other_meanings(had, result.answer_genes, map(graph.base_id, result.answer_read)),
            [],
            needs=("had_by",),
        )
        typed = result.query_id.strip()
        symbol_of = functools.cache(
            lambda name: names.symbol_of(graph, name, to_release, matches() if name == typed else None)
        )
        read: list[lives.SymbolRead] = parts.made(
            "symbols_read", lambda: lives.symbols_read(graph, result, symbol_of), []
        )
        now: list[str] = parts.made(
            "symbol_of", lambda: [] if result.graph_id is None else symbol_of(result.graph_id), []
        )
        known = {*result.answer_genes, *result.alternative_locus_genes, *now}
        known.update(gene for bearer in had["genes"] for gene in bearer["genes"] or ())
        known.update(gene for one in read for gene in one["symbol_of"])
        nowhere: set[str] = set()
        on_y = parts.made(
            "y_copies",
            lambda: graph.y_copies(known, to_release),
            nowhere,
            needs=("had_by", "symbols_read", "symbol_of"),
        )

        def sure() -> dict[str, Any] | None:
            copies = self._copies(result) | on_y
            number = self._number_in_name(result, inference=inference, budget_seconds=budget_seconds)
            found = certainty.certainty_of(
                result,
                had,
                read,
                now,
                part_of=names.genes_of_part(graph, result.graph_id, to_release),
                copies=copies,
                from_its_last=self._from_its_last_release(result, inference=inference, budget_seconds=budget_seconds),
                other_entry=forms.is_other_entry(graph, result, functools.partial(self._gives_one_entry, to_release)),
                other_number=from_database is None and forms.is_as_of_omim(result.query_id),
                number=number,
            )
            dated = certainty.at_the_date(found, result, meanings, list_releases, copies)
            return dated and {
                **dated,
                "rivals": [{**rival, "symbol": self.symbol(rival["gene"], to_release)} for rival in dated["rivals"]],
            }

        rests_on = ("had_by", "other_meanings", "symbols_read", "symbol_of", "y_copies")
        told = parts.made("certainty", sure, None, needs=rests_on)
        return Judged(had, meanings, read, now, sorted(on_y.difference(result.answer_genes)), told)

    def _copies(self, result: _results.ConversionResult) -> set[str]:
        """Return the genes that IDTrack sets apart from an answer and that are the answer's own on another sequence.

        A gene on a haplotype, a patch or an alternative locus with the symbol of a gene of the answer, or with none, is
        that gene once more; one with a symbol of its own (``HLA-DRB4`` beside ``HLA-DRB1``) is another gene.
        """
        own = {name for gene in result.answer_genes for name in self._symbols_of(gene, result.to_release)}
        apart = {gene: self._symbols_of(gene, result.to_release) for gene in result.alternative_locus_genes}
        return {gene for gene, symbols in apart.items() if not symbols or not own.isdisjoint(symbols)}

    def _symbols_of(self, gene: str, release: int) -> list[str]:
        """Return the symbols of a gene at a release, each by itself."""
        symbol = self.symbol(gene, release)
        return symbol.split(",") if symbol else []

    @functools.cached_property
    def _links(self) -> forms.Served:
        """The releases at which each kind of link of the graph holds, read once."""
        return forms.served(self.api.graph)

    def _gives_one_entry(self, release: int, database: str) -> bool:
        """Return :py:func:`idtrack_web_api.forms.gives_one_entry`, counted once for a database and a release."""
        key = (database, release)
        if key not in self._single:
            self._single[key] = forms.gives_one_entry(self.api.graph, self._links, database, release)
        return self._single[key]

    def _leads_to(self, gene: str, release: int, budget_seconds: float | None) -> list[str] | None:
        """Return the genes a gene ID leads to at a release, by IDTrack's conversion of the ID alone.

        An ID that Ensembl lists there leads to itself, and is not searched; an LRG record's leads to Ensembl's gene.

        Args:
            gene: An Ensembl gene id without version.
            release: The release.
            budget_seconds: The search's budget in seconds.

        Returns:
            list[str] | None: The genes, with version; ``None`` where the search needed more than its budget.
        """
        listed = () if _ids.LRG_ID.match(gene) else self.api.graph.versions_at(gene, release)
        if listed:
            return list(listed)
        key = (gene, release)
        found = self._led_to.get(key)
        if found is None:
            search = dataclasses.replace(self.api.search, budget_seconds=budget_seconds)
            try:
                found = tuple(self.api.engine.convert(gene, to_release=release, search=search).answer_genes)
            except _errors.SearchBudgetExceededError:
                return None
            if len(self._led_to) >= _LED_TO_MOST:
                self._led_to.clear()
            self._led_to[key] = found
        return list(found)

    def _from_its_last_release(
        self, result: _results.ConversionResult, *, inference: bool, budget_seconds: float | None
    ) -> list[str]:
        """Return the genes that a gene ID leads to from the last release that lists it, where it leads to none as read.

        Args:
            result: The conversion.
            inference: Whether inferred links were allowed, by which such a gene can be reached.
            budget_seconds: The search's budget in seconds.

        Returns:
            list[str]: The genes, with version; none where the text is no gene ID, or was read without a release.
        """
        graph, text = self.api.graph, result.graph_id
        if text is None or result.answer_genes or result.read_at_given is None or not inference:
            return []
        if text not in graph.nodes or graph.node_type(text) not in {_ids.GENE, _ids.BASE_GENE}:
            return []
        return self._leads_to(stable_id_of(text), result.to_release, budget_seconds) or []

    def _number_in_name(
        self, result: _results.ConversionResult, *, inference: bool, budget_seconds: float | None
    ) -> certainty.Numbered | None:
        """Return what NCBI's number in a name leads to (``LOC7157``), by IDTrack's conversion of the number alone.

        The number is read without a release: NCBI never gives it to another gene, so the latest link is the best.

        Args:
            result: The conversion of the name.
            inference: Whether inferred links were allowed.
            budget_seconds: The search's budget in seconds.

        Returns:
            certainty.Numbered | None: ``None`` where the text is no such name, or the graph does not hold its number.
        """
        number = forms.ncbi_number_in(result.graph_id)
        if number is None or NCBI_GENE_DATABASE not in self.api.external_databases():
            return None
        to_release = result.to_release
        found = self.api.convert(
            number,
            to_release=to_release,
            from_database=NCBI_GENE_DATABASE,
            inference=inference,
            budget_seconds=budget_seconds,
        )
        if found.read_at is None:
            return None
        return certainty.Numbered(
            genes=list(found.answer_genes),
            copies=self._copies(found) | self.api.graph.y_copies(found.answer_genes, to_release),
            other_entry=forms.is_other_entry(
                self.api.graph, found, functools.partial(self._gives_one_entry, to_release)
            ),
            today=found.read_at.last == to_release,
        )

    def symbol(self, gene: str, release: int) -> str | None:
        """Return the name authority's symbol of a gene at a release (``report.authority_symbol``).

        Args:
            gene: An Ensembl gene id with version.
            release: The release.

        Returns:
            str | None: The symbol (several, joined by ``,``); ``None`` where the authority names none.
        """
        return _report.authority_symbol(self.named, gene, release) or None

    def display_names(self, genes: Iterable[str], release: int) -> dict[str, dict[str, str]]:
        """Return the names Ensembl shows for genes at a release, each with its database.

        Args:
            genes: Ensembl gene ids with version, those without a symbol.
            release: The release.

        Returns:
            dict[str, dict[str, str]]: By gene (:py:func:`idtrack_web_api.names.display_name`); a gene without a shown
            name is left out.
        """
        shown = {gene: names.display_name(self.api.graph, gene, release) for gene in genes}
        return {gene: name for gene, name in shown.items() if name is not None}

    def verify_evidence(
        self, identifier: str, arguments: ConversionArguments, budget_seconds: float
    ) -> tuple[int, tuple[str, ...]]:
        """Convert one identifier as :py:meth:`convert` does and check its evidence again (``API.verify_evidence``).

        Args:
            identifier: The identifier.
            arguments: The conversion's arguments.
            budget_seconds: This search's budget in seconds.

        Returns:
            tuple[int, tuple[str, ...]]: The rows of evidence of the result (``ConversionResult.evidence``), and
            IDTrack's sentence for each row or field not found again (empty where everything is).
        """
        result = _translated(self.api.convert, identifier, **arguments.keywords(), budget_seconds=budget_seconds)
        return len(result.evidence), tuple(self.api.verify_evidence(result))

    def convert_many(self, identifiers: list[str], arguments: ConversionArguments, budget_seconds: float) -> Batch:
        """Return ``API.convert_many(identifiers, ...)``: each result (:py:meth:`_written`), and IDTrack's table.

        The table's column ``symbol`` is IDTrack's (``output.authority_symbols``) over :py:attr:`named`.

        Args:
            identifiers: The identifiers.
            arguments: The conversion's arguments.
            budget_seconds: Each search's budget in seconds.

        Returns:
            Batch: The results, in input order, and IDTrack's table of them (for :py:func:`write_table`).
        """
        found = _translated(self.api.convert_many, identifiers, **arguments.keywords(), budget_seconds=budget_seconds)
        written = [self._written(result, arguments, budget_seconds) for result in found]
        symbols = _results.SymbolSource(functools.partial(_output.authority_symbols, self.named))
        table = _results.ConversionTable(found.results, found.provenance, symbols)
        return Batch(identifiers=list(identifiers), results=written, table=table)

    def gene_at(self, gene: str, release: int) -> str | None:
        """Return the gene ID with version that a gene ID is at a release.

        Args:
            gene: An Ensembl gene ID, with a version or without.
            release: The release.

        Returns:
            str | None: The ID as it is listed there: the one given, or of an ID without version the version of that
            release; ``None``: the release lists no such gene.
        """
        for version in [gene] if "." in gene else self.gene_versions(gene):
            try:
                self.api.gene_to_database(version, "ensembl_gene", release)
            except _errors.UnknownIdentifierError:
                continue
            return version
        return None

    def gene_ids(self, gene: str, database: str, release: int) -> list[str]:
        """Return the IDs of a database that a gene has at a release (``API.gene_to_database``).

        Args:
            gene: A gene ID with version that the release lists (:py:meth:`gene_at`).
            database: A database of :py:meth:`final_databases` of the release.
            release: The release.

        Returns:
            list[str]: The IDs, sorted: those a conversion of the gene into the database ends in.
        """
        return list(_translated(self.api.gene_to_database, gene, database, release)[0])

    def gene_versions(self, stable_id: str) -> tuple[str, ...]:
        """Return the versions the graph holds of an Ensembl stable id without version (``TheGraph.versions_of``).

        Args:
            stable_id: A stable id without version.

        Returns:
            tuple[str, ...]: ``<id>.<version>`` of each, by ascending version; empty when there is none.
        """
        return tuple(str(v) for v in self.api.graph.versions_of(stable_id))

    def date_list(self, identifiers: list[str], written: int | str | None = None, *, each: bool = False) -> Dating:
        """Return ``API.date_list(identifiers, written=written)``: a list's range of releases, or that it cannot tell.

        Args:
            identifiers: The identifiers.
            written: When the list was written, a year or a month; ``None``: no time is given.
            each: Also give the releases at which each identifier was found.

        Returns:
            Dating: ``ListDate.to_dict()``, and the range and sentence as IDTrack gives them; where the list is then
            read: :py:meth:`Dating.reading`.
        """
        found: dict[str, frozenset[int]] = {}
        own: dict[str, frozenset[int]] = {}
        dated = _translated(_date_list_noting(found, own), self.api, identifiers, written=written)
        span = dated.range
        return Dating(
            body=dict(dated.to_dict()),
            range=span,
            sentence=str(dated.sentence),
            ids=len(found) - len(own),
            names=len(own),
            own_names=[name for name, releases in own.items() if span and any(r in span for r in releases)],
            each=self._found_at(identifiers, found) if each else None,
        )

    def _found_at(self, identifiers: list[str], found: dict[str, frozenset[int]]) -> list[dict[str, Any]]:
        """Return the releases at which each identifier of a dated list was found, as runs of releases.

        Args:
            identifiers: The identifiers, as sent.
            found: The releases of each, by its text as IDTrack reads it (:py:func:`_date_list_noting`).

        Returns:
            list[dict[str, Any]]: One row for what IDTrack counts once, in the order of the list: ``identifiers``, as
            sent (several where it reads them as one), and ``releases``, ``[first, last]`` of each run. A spelling of
            a missing value has a row of its own, without a release.
        """
        runs = {at: lives.runs_of(sum(1 << release for release in at)) for at in set(found.values())}
        rows: dict[tuple[bool, str], dict[str, Any]] = {}
        for sent in dict.fromkeys(identifiers):
            try:
                key = (True, _reading.read_identifier(sent).text)
            except _errors.InputError:
                key = (False, sent)
            at = runs[found[key[1]]] if key[0] else []
            rows.setdefault(key, {"identifiers": [], "releases": at})["identifiers"].append(sent)
        return list(rows.values())

    def genes_named(self, name: str, *, fold_case: bool) -> list[dict[str, Any]]:
        """Return the genes a name names, each match its ``to_dict()``: ``API.genes_named`` of :py:attr:`named`.

        Args:
            name: The name.
            fold_case: Match without letter case.

        Returns:
            list[dict[str, Any]]: The matches.
        """
        return [dict(m.to_dict()) for m in _translated(API.genes_named, self.named, name, fold_case=fold_case)]

    def copied_name(self, text: str) -> str | None:
        """Return the name that a text is a numbered copy of (:py:data:`NUMBERED_SUFFIX`), where the graph reads it.

        A list reads ``TP53-1`` as the copy of ``TP53`` where both stand in it (``API.convert_many``). Whether a text
        alone would be read so beside its name is asked here by the same rule of IDTrack's: an identifier of its own is
        no copy (an isoform, a version, a name that ends in a number), nor is one of a name the graph does not hold.

        Args:
            text: The text.

        Returns:
            str | None: The name without the number; ``None`` where the text is no copy.
        """
        found = NUMBERED_SUFFIX.match(text.strip())
        if found is None:
            return None
        name, last = found.group(1), self.identity().snapshot_release
        copies = self.api._copies([name, text], None, None, last)  # noqa: SLF001 - the rule has no public name
        held = text in copies and _translated(self.api.graph.readings, name, None, None, last).taken
        return name if held else None

    def had_by(self, matches: list[dict[str, Any]], today: Mapping[str, dict[str, Any]]) -> had_by.HadBy:
        """Return the matches of a name gene by gene (:py:func:`idtrack_web_api.had_by.had_by`).

        Args:
            matches: What :py:meth:`genes_named` returned.
            today: What :py:meth:`gene_today` returned for each gene ID of them.

        Returns:
            HadBy: As every answer to the name holds it.
        """

        def follow(gene: str) -> list[str] | None:
            return None if today[gene]["status"] == "error" else [now["gene"] for now in today[gene]["genes"]]

        return had_by.had_by(self.api.graph, (_results.NameMatch.from_dict(m) for m in matches), follow)

    def lives_of_name(self, matches: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Return the lives of the genes of a name's matches (:py:func:`idtrack_web_api.lives.lives_of_name`).

        Args:
            matches: What :py:meth:`genes_named` returned.

        Returns:
            list[dict[str, Any]]: One life per gene ID, in the order the name came to them.
        """
        return lives.lives_of_name(self.api.graph, matches)

    def gene_today(self, gene: str, databases: set[str], budget_seconds: float) -> dict[str, Any]:
        """Follow a gene to the graph's last release and return what it is called there.

        Args:
            gene: An Ensembl gene id without version.
            databases: The databases whose names of the gene are given.
            budget_seconds: The search's budget in seconds.

        Returns:
            dict[str, Any]: ``gene``, the ``status`` of its conversion (IDTrack's; ``error`` for a search over its
            budget), and ``genes``: each gene of the best answer with the authority's ``symbol`` and its ``names`` in
            *databases* (``API.names_of`` at the last release, without synonyms).
        """
        last = self.identity().snapshot_release
        try:
            status, answer = self._answer_alone(gene, last, budget_seconds)
        except SearchBudgetError:
            return {"gene": gene, "status": "error", "genes": []}
        genes = [
            {
                "gene": now,
                "symbol": self.symbol(now, last),
                "names": [
                    {"database": name.database, "name": name.name}
                    for name in API.names_of(self.named, now, last)
                    if name.database in databases and not name.synonym
                ],
            }
            for now in answer
        ]
        return {"gene": gene, "status": status, "genes": genes}

    def _answer_alone(self, gene: str, release: int, budget_seconds: float) -> tuple[str, tuple[str, ...]]:
        """Return the status and the genes of a gene's conversion, without the path and the notes of the answer.

        ``API.convert`` builds the path of every candidate and words its notes, which take half its time; a name can
        be that of a thousand genes, and of each only these two are told. IDTrack answers the other meanings of an
        identifier by the same short form (``dating.read_by_meanings``). ``tests/test_lists.py`` holds that they are
        those of ``API.convert``.

        Args:
            gene: An Ensembl gene id.
            release: The release to follow it to.
            budget_seconds: The search's budget in seconds.

        Returns:
            tuple[str, tuple[str, ...]]: ``status`` and ``answer_genes`` of the ``ConversionResult``.
        """
        api = self.api
        search = api.search.replace(budget_seconds=budget_seconds)
        result = _translated(
            api._answer,  # noqa: SLF001 - IDTrack's own short form, which it offers under no other name
            gene, _reading.read_identifier(gene), None, release, _ids.GENE, None,
            inference=True, search=search, whole=False,
        )  # fmt: skip
        return result.status, result.answer_genes

    def names_of(self, gene: str, release: int | None) -> list[dict[str, Any]]:
        """Return the names of a gene, each match its ``to_dict()``: ``API.names_of`` of :py:attr:`named_whole`.

        Args:
            gene: An Ensembl gene id with version.
            release: Only names that hold at this release; ``None``: all.

        Returns:
            list[dict[str, Any]]: The names.
        """
        return [dict(m.to_dict()) for m in _translated(API.names_of, self.named_whole, gene, release)]

    def gene_page(self, gene: str) -> dict[str, Any]:
        """Return a gene ID's whole life over the releases of the graph: ``API.gene_page`` of :py:attr:`named_whole`.

        Args:
            gene: An Ensembl gene id, with or without its version.

        Returns:
            dict[str, Any]: The life (``GeneLife``): its versions, places, names and the events of Ensembl's gene id
            history within it, into it and from it; ``lives``, the runs of the gene and of every gene those events
            join it to (:py:func:`idtrack_web_api.lives.lives_around`).
        """
        page = _translated(API.gene_page, self.named_whole, gene).to_dict()
        return {**page, "lives": lives.lives_around(self.api.graph, page)}

    def genes_around(self, genes: Iterable[str], name: str | None, identifier: str | None) -> dict[str, Any]:
        """Return what lies around several genes (:py:func:`idtrack_web_api.around.around`).

        Args:
            genes: Ensembl gene ids without version (:py:meth:`gene_id`).
            name: A name whose releases on each gene are wanted too; ``None``: none.
            identifier: The identifier of an answer, whose releases on each gene are wanted; ``None``: none.

        Returns:
            dict[str, Any]: ``genes`` and ``names``.
        """
        return around.around(self.api.graph, dict.fromkeys(genes), name, identifier)

    def gene_id(self, gene: str) -> str:
        """Return a gene's id without its version, or refuse what is none, as ``API.gene_page`` does.

        Args:
            gene: An Ensembl gene id, with or without its version.

        Returns:
            str: The id without version.

        Raises:
            InputRefusedError: For a text that names no gene of the graph.
        """
        graph = self.api.graph
        if any(graph.node_type(version) == _ids.GENE for version in graph.versions_of(gene)):
            return gene
        _translated(API.names_of, self.named, gene)  # refuses all but a gene's id with its version
        return graph.base_id(gene)

    def join(
        self,
        lists: tuple[list[str], list[str]],
        counts: tuple[list[float] | None, list[float] | None],
        from_releases: tuple[int | _releases.ReleaseRange | str | None, int | _releases.ReleaseRange | str | None],
        *,
        to_release: int | None,
        to_database: str | None,
        command: str,
        readings_max: int,
        certain: bool = False,
    ) -> Joined:
        """Return ``API.join(a, b, ...)``: two lists joined through identifier history, beside every exact join.

        IDTrack reads each list as a sequence of identifiers, carries every feature to *to_release* and classes it
        (``REPORT_CLASSES["join"]``). A list asked with ``infer`` is read where its dating says
        (:py:meth:`Dating.reading`): at its range as IDTrack's own ``infer`` reads it, else by the default reading, and
        the report then gives the list no range and says why beside its dating (``dating`` of the list's side and
        ``dating_a`` or ``dating_b`` of the provenance's options), so that its sentence for a Methods section states
        how the list was read.
        IDTrack names a refused release of either list ``from_release``: the refusal is given the name of the list's
        own argument, the first whose value it names (``from_release_a``, then ``from_release_b``).

        Args:
            lists: The two lists, ``a`` and ``b``, each a sequence of identifiers in order.
            counts: Each list's counts, one number per identifier (``None``: none).
            from_releases: Where each list is read (``"infer"``, a release, a range or ``None``).
            to_release: The target release (``None``: the snapshot release).
            to_database: The database of the column ``target`` (``None``: Ensembl gene ids).
            command: What asked for the join, for the provenance's ``command`` (the API's request).
            readings_max: The most readings it may take (:py:class:`Readings`).
            certain: Whether to say how sure the answer of each identifier is, as a conversion of its list does: a list
                asked with ``infer`` is weighed with the releases its dating found.

        Returns:
            Joined: The report.

        Raises:
            InputRefusedError: For an argument IDTrack refuses.
            TooManyReadingsError: For lists that take more readings than that, before any search.
            SearchBudgetError: Never from IDTrack's join (a search over its budget is that feature's ``error``); kept
                for a search outside it.
        """
        target = self.identity().snapshot_release if to_release is None else to_release
        read = list(from_releases)
        undated: dict[str, str] = {}
        fits: list[_releases.ReleaseRange | None] = [None, None]
        takes: dict[str, Readings] = {}
        for index, side in enumerate(("a", "b")):
            at, inferred = from_releases[index], from_releases[index] == INFER
            if inferred:
                dating = self.date_list(lists[index])
                reading = dating.reading(target)
                at = reading.from_release
                if len(set(lists[index])) > 1:
                    fits[index] = dating.range
                if at is None:
                    read[index] = None
                    undated[side] = f"{dating.sentence}. {reading.words}"
            covered = sum(release in at for release in self.releases()) if isinstance(at, _releases.ReleaseRange) else 1
            words = None if at is None else str(at)
            takes[side] = Readings(len(set(lists[index])), max(1, covered), words, inferred)
        if sum(side.count for side in takes.values()) > readings_max:
            raise TooManyReadingsError(takes)
        noting = _Noting(self.named)
        try:
            report = API.join(
                cast("API", noting),
                lists[0],
                lists[1],
                to_release=to_release,
                to_database=to_database,
                from_release_a=read[0],
                from_release_b=read[1],
                counts_a=counts[0],
                counts_b=counts[1],
            )
        except _errors.SearchBudgetExceededError as error:
            raise SearchBudgetError(str(error), states_exhausted=error.states >= error.budget_states) from None
        except _errors.InputError as error:
            problem = input_problem(error)
            if problem is None:  # every InputError is in _INPUT_CODES (its root is)
                raise
            if problem.argument == "from_release":
                given = [str(v) for v in from_releases]
                at = given.index(str(error.value)) if str(error.value) in given else 0
                problem.argument = ("from_release_a", "from_release_b")[at]
            raise problem from None
        options = {**report.provenance.options, **{f"dating_{side}": words for side, words in undated.items()}}
        made = dataclasses.replace(report.provenance, options=options, command=command)
        sides = {
            side: {**about, "dating": undated.get(side, about["dating"])}
            for side, about in report.summary["sides"].items()
        }
        summary = {**report.summary, "sides": sides}
        parts = Parts(self._logged)
        answers: list[tenure.Answer] = parts.made(
            "each_identifier",
            lambda: [
                answer
                for side, table in zip(("a", "b"), noting.tables, strict=True)
                for answer in tenure.answers_of(side, table)
            ],
            [],
        )

        def shown() -> dict[str, dict[str, str]]:
            genes = dict.fromkeys(gene for answer in answers for gene in answer.genes)
            unnamed = [gene for gene in genes if self.symbol(gene, summary["to_release"]) is None]
            return self.display_names(unnamed, summary["to_release"])

        display_names: dict[str, dict[str, str]] = parts.made("display_names", shown, {}, needs=("each_identifier",))
        sure = None
        if certain:
            sure = [
                self._certain(side, result, at)
                for side, table, at in zip(("a", "b"), noting.tables, fits, strict=True)
                for result in {result.query_id: result for result in table}.values()
            ]
        whole = dataclasses.replace(report, summary=summary, provenance=made)
        return Joined(whole, answers, display_names, parts, sure)

    def _certain(
        self, side: str, result: _results.ConversionResult, list_releases: _releases.ReleaseRange | None
    ) -> dict[str, Any]:
        """Return how sure the answer of one identifier of a joined list is, and whether that could be told."""
        parts = Parts(self._logged)
        judged = self._judged(
            result,
            list_releases,
            parts,
            from_database=None,
            inference=True,
            budget_seconds=self.api.search.budget_seconds,
        )
        return {
            "side": side,
            "identifier": result.query_id,
            "certainty": judged.certainty,
            "not_added": [part for part in parts.missing if part == "certainty"],
        }

    def each_identifier(self, joined: Joined) -> list[tenure.Tenure] | None:
        """Return what each identifier of a join is to its gene, and at which releases.

        Args:
            joined: The join, of this graph.

        Returns:
            list[Tenure] | None: As :py:func:`idtrack_web_api.tenure.each_identifier` gives them; ``None`` where a fault
            kept them from being made, which the join's ``parts`` name.
        """
        if "each_identifier" in joined.parts.missing:
            return None
        return joined.parts.made(
            "each_identifier", lambda: tenure.each_identifier(self.api.graph, joined.answers), None
        )


@dataclass(frozen=True)
class Joined:
    """IDTrack's report of two lists joined (``JoinReport``), written in its own forms.

    Attributes:
        report: The report.
        answers: What is kept of the answer of each identifier (:py:class:`idtrack_web_api.tenure.Answer`), the first
            list's before the second's.
        display_names: The names Ensembl shows for the genes of the answers that have no symbol
            (:py:meth:`Graph.display_names`).
        parts: What made these, and names those that a fault kept from being made.
        certainty: How sure the answer of each different identifier is, the first list's before the second's
            (``None``: not asked).
    """

    report: Any
    answers: list[tenure.Answer]
    display_names: dict[str, dict[str, str]]
    parts: Parts
    certainty: list[dict[str, Any]] | None = None

    def incomplete(self) -> int:
        """Return how many of the parts, and of the identifiers' certainties, a fault kept from being made."""
        return len(self.parts.missing) + sum(bool(one["not_added"]) for one in self.certainty or ())

    def body(self) -> dict[str, Any]:
        """Return ``JoinReport.to_dict()``: table, summary, most counted features, provenance, Methods sentence.

        Returns:
            dict[str, Any]: The report as JSON data.
        """
        return dict(self.report.to_dict())

    def tsv(self, target: IO[str]) -> None:
        """Write ``JoinReport.to_tsv``: the provenance's comment lines, then the table.

        Args:
            target: Where to write the text.
        """
        self.report.to_tsv(target)

    def html(self) -> str:
        """Return the report's one page, as ``JoinReport.to_html`` writes it (``idtrack.report.join_html``).

        Returns:
            str: The page.
        """
        return str(_report.join_html(self.report))


#: The columns of a join's table, in order (``idtrack.join.TABLE_COLUMNS``): its side and position, the symbol the list
#: wrote, :py:data:`STANDARD_COLUMNS`, then :py:data:`JOIN_COLUMNS`.
JOIN_TABLE_COLUMNS: tuple[str, ...] = tuple(_join.TABLE_COLUMNS)
#: The columns a join adds after the standard columns: column to content (``idtrack.join.JOIN_COLUMNS``).
JOIN_COLUMNS: dict[str, str] = dict(_join.JOIN_COLUMNS)
#: The columns of each row of a join's ``top`` (``idtrack.join.TOP_COLUMNS``).
JOIN_TOP_COLUMNS: tuple[str, ...] = tuple(_join.TOP_COLUMNS)
#: The columns of a join's table that hold numbers, with their dtype (``idtrack.join.NUMBER_COLUMNS``).
JOIN_NUMBER_COLUMNS: dict[str, str] = dict(_join.NUMBER_COLUMNS)
#: The most features of each class a join's ``top`` lists (``idtrack.join.TOP``).
JOIN_TOP: int = _join.TOP


#: The value of ``from_release`` that asks IDTrack to date the list and read it at the range found (``"infer"``).
INFER = "infer"
#: The most years a list's range of releases spans where it dates the list (IDTrack's ``dating.DATABLE_YEARS``).
DATABLE_YEARS: int = _dating.DATABLE_YEARS


def _range_argument(value: int | str, argument: str, takes: str) -> _releases.ReleaseRange:
    """Return a release or a range of releases by IDTrack's own reader of them (``ReleaseRange.parse``).

    ``idtrack convert --from-release`` reads them so. A refusal has IDTrack's code, and says what the argument takes.

    Args:
        value: The argument as the request gave it.
        argument: Its name.
        takes: What it takes, in words.

    Returns:
        ReleaseRange: The range, of one release where one was given.

    Raises:
        InputRefusedError: For a text that is no release and no range (its ``argument`` the name given).
    """
    try:
        return _releases.ReleaseRange.parse(value)
    except _errors.InputError as error:
        problem = input_problem(error)
        if problem is None:  # every InputError is in _INPUT_CODES (its root is)
            raise
        if not str(value).replace("-", "").isdecimal():  # not two numbers in the wrong order, which IDTrack names
            problem.message = f"`{argument}` must be {takes}, not `{str(value)[:80]}`."
        problem.argument = argument
        raise problem from None


def from_release_argument(
    value: int | str | None, argument: str = "from_release"
) -> int | _releases.ReleaseRange | str | None:
    """Return a ``from_release`` as IDTrack takes it: a release, a range of releases (``74-75``) or ``infer``.

    A whole number is a release, and ``infer`` is passed on as it is. Whether the graph covers the release or the range
    is IDTrack's to answer when the conversion is asked (``unknown_release``).

    Args:
        value: The argument as the request gave it (``None``: not given, the default reading).
        argument: The name the request gave it (a join reads two lists: ``from_release_a``, ``from_release_b``).

    Returns:
        int | ReleaseRange | str | None: The argument for ``API.convert``, ``API.convert_many`` and ``API.join``.

    Raises:
        InputRefusedError: For a text that is no release and no range (:py:func:`_range_argument`).
    """
    if value is None or isinstance(value, int) or value == INFER:
        return value
    return _range_argument(value, argument, f"a release (115), a range (74-75) or `{INFER}`")


def list_releases_argument(value: int | str | None) -> _releases.ReleaseRange | None:
    """Return a ``list_releases``, the releases a list fits: a release (``48``) or a range (``45-54``).

    Args:
        value: The argument as the request gave it (``None``: not given).

    Returns:
        ReleaseRange | None: The range.

    Raises:
        InputRefusedError: For a text that is no release and no range (:py:func:`_range_argument`).
    """
    return None if value is None else _range_argument(value, "list_releases", "a release (48) or a range (45-54)")


@dataclass(frozen=True, kw_only=True)
class ConversionArguments:
    """The arguments of a conversion, as IDTrack's ``API.convert`` names them.

    Attributes:
        from_release: The release or the range of releases the identifier is read at (``None``: the default reading;
            ``infer``: where its list's dating says, :py:meth:`Dating.reading`, which the service puts in its place).
        to_release: The target release (``None``: the snapshot release).
        to_database: The database of the targets (``None``: Ensembl genes).
        from_database: The database the identifier is meant in (``None``: any).
        explain: Add the paths.
        inference: Read IDTrack's inferences beside Ensembl's record.
        evidence: Give the rows of evidence of each result (a matter of the answer's size, not of the conversion).
        list_releases: The releases that the identifier's list fits (``None``: not known). IDTrack does not take them:
            they count in how sure an answer is (:py:func:`idtrack_web_api.certainty.at_the_date`).
    """

    from_release: int | _releases.ReleaseRange | str | None
    to_release: int | None
    to_database: str | None
    from_database: str | None
    explain: bool
    inference: bool
    evidence: bool = True
    list_releases: _releases.ReleaseRange | None = None

    def keywords(self) -> dict[str, Any]:
        """Return IDTrack's keyword arguments of ``API.convert`` and ``API.convert_many`` after the identifier.

        Returns:
            dict[str, Any]: The keywords, by IDTrack's names.
        """
        return {
            "from_release": self.from_release,
            "to_release": self.to_release,
            "to_database": self.to_database,
            "from_database": self.from_database,
            "explain": self.explain,
            "inference": self.inference,
        }


@dataclass(frozen=True)
class Batch:
    """One ``API.convert_many`` call: its identifiers, each result's ``to_dict()``, and IDTrack's table of them.

    Attributes:
        identifiers: The identifiers converted, in order.
        results: One per identifier, in order (:py:meth:`Graph._written`; the service adds an item error's ``code``).
        table: IDTrack's ``ConversionTable`` of the call (its results, provenance and source of symbols).
    """

    identifiers: list[str]
    results: list[dict[str, Any]]
    table: Any


#: The widest range, in releases from its first to its last, at which a dated list is read (:py:meth:`Dating.reading`).
#:
#: Measured on the human graph of Ensembl 48 to 116 with 420 lists of 10 to 160 symbols, each list of one of 14
#: releases (50 to 110; 25,704 names in all), each name's right gene the one its own gene id leads to at 116. Answered
#: with another gene, read as at 116 and read at the list's range: 1.97% and 0.00% where the range spans 1 to 3
#: releases, 1.21% and 0.26% at 4 to 8, 0.91% and 0.10% at 9 to 14, 0.74% and 0.00% at 15 to 20, 0.48% and 0.00% at 21
#: to 30. What a range costs is ties, where a name changed its gene within it: 0.4% to 1.9% of the names up to 30
#: releases, but 3.0% at 31 to 45 and 5.7% at 46 to 69, more than the wrong answers it prevents there (0.9% and 1.2%).
#: A target before the range is the same case the other way round: over 59 lists of releases 70 to 116 converted to
#: releases 60 to 105 (4,292 names), 0.77% another gene read as at the target and 0.09% at the range, with 0.77% ties.
#: Gene IDs agree: over 392 lists of releases 60 to 104 converted to 116 (7,564 IDs that convert from their release),
#: the answer from their release is given for 99.98% by the default reading and 99.55% at the range (0.45% ties) where
#: the range holds the target, and for 99.93% and 100% where the range spans at most 30 releases before it.
READ_AT_RELEASES_MAX = 30

#: The percentage of a list's names from which names that only Ensembl's annotation gives make the list the
#: annotation's own (:py:meth:`Dating.reading`): a published list holds hardly any such name and a table made with the
#: annotation often a third or more, and ten lies between the two.
OWN_NAMES_PERCENT = 10

#: The percentage of a list's identifiers from which Ensembl IDs make it a list of IDs, whatever names stand beside them
#: (:py:meth:`Dating.reading`): most of a list says what it is, and a few names among many IDs do not.
IDS_PERCENT = 50


@dataclass(frozen=True)
class Reading:
    """Where a dated list is read: at its range, or by the default reading (:py:meth:`Dating.reading`).

    Attributes:
        from_release: The ``from_release`` of the list's conversion: its range, or ``None`` (the default reading: where
            an identifier holds at the target release, else at the last release that had it).
        read_at: The range as text (``74-75``), or ``None``.
        words: Where the list is read and why, in one or two sentences.
    """

    from_release: _releases.ReleaseRange | None
    read_at: str | None
    words: str


@dataclass(frozen=True)
class Dating:
    """IDTrack's dating of a list (``API.date_list``).

    Attributes:
        body: ``ListDate.to_dict()``.
        range: The range of releases found (``None``: none).
        sentence: The dating in one sentence.
        ids: How many different Ensembl IDs the list holds, found or not.
        names: How many different names: every other identifier, found or not.
        own_names: Those of them that only Ensembl's annotation gives, and that it gives within the range.
        each: The releases at which each identifier was found (:py:meth:`Graph.date_list`); ``None``: not asked.
    """

    body: dict[str, Any]
    range: _releases.ReleaseRange | None
    sentence: str
    ids: int
    names: int
    own_names: list[str]
    each: list[dict[str, Any]] | None = None

    def reading(self, to_release: int) -> Reading:
        """Return where the list is read when it is converted to *to_release*: the API's one rule for ``infer``.

        Names are read as they are used today, and a list that Ensembl's own annotation wrote is read at its date: one
        whose names are, for :py:data:`OWN_NAMES_PERCENT` percent or more, names that only the annotation gives. A list
        with Ensembl IDs for :py:data:`IDS_PERCENT` percent or more of its identifiers is read at its date, too,
        whatever its names. Either is read there only where the range spans at most :py:data:`READ_AT_RELEASES_MAX`
        releases and does not hold the target release: a list that already fits the target release has no release to
        travel from, and a wider range answers more names with a tie than it saves from a wrong gene. Every other list
        is read by IDTrack's default reading, as is one whose dating gives no range.
        IDTrack's own ``infer`` reads every list at its range.

        Args:
            to_release: The target release of the conversion.

        Returns:
            Reading: Where the list is read, and the reason in words.
        """
        default = f"each identifier is read as it is used at release {to_release}, or as it was last used"
        if self.range is None:
            words = f"The list fits no range of releases, so {default}; if you know its release, give it."
            return Reading(None, None, words)
        first, last = self.range.first, self.range.last
        span = last - first + 1
        named = f"release {first}" if span == 1 else f"releases {first} to {last}"
        if first <= to_release <= last:
            among = "" if span == 1 else ", the target release among them"
            return Reading(None, None, f"The list fits {named}{among}, so {default}; you can give another release.")
        if span > READ_AT_RELEASES_MAX:
            words = (
                f"The list fits {span} releases alike ({first} to {last}), more than the {READ_AT_RELEASES_MAX} a list "
                f"is read at, so {default}; if you know its release, give it."
            )
            return Reading(None, None, words)
        if 100 * self.ids >= IDS_PERCENT * (self.ids + self.names):
            words = f"The list fits {named} best, so it is read there; you can give another release."
        elif 100 * len(self.own_names) >= OWN_NAMES_PERCENT * self.names:
            words = (
                f"{100 * len(self.own_names) // self.names}% of the names are ones that only Ensembl's annotation "
                f"gives (such as {self.own_names[0]}), so the list is read at {named}, which it fits best; you can "
                "give another release."
            )
        else:
            words = f"{default[0].upper()}{default[1:]}; the list fits {named}, which you can give instead."
            return Reading(None, None, words)
        return Reading(self.range, str(self.range), words)


#: The strategy of a batch's table: the best answer of each identifier (IDTrack's default).
TABLE_STRATEGY = "best"

#: The API's own columns of a list's table, after IDTrack's (:py:data:`STANDARD_COLUMNS`). ``notes`` holds the codes
#: of every note of an answer, nearly all of them facts, so a filter for the answers to look at needs the warnings
#: alone; ``target`` can hold genes that have no ID in the database asked; and one gene is not always a settled answer.
OWN_COLUMNS: dict[str, str] = {
    "warnings": (
        "The codes of the answer's warnings, those of ``notes`` whose tone is ``warning``, each once, joined by ``;``; "
        "empty: nothing to check. Added by the API after IDTrack's columns; IDTrack's ``read_tsv`` reads the table and "
        "leaves it out."
    ),
    "answers_requested_database": (
        "``true``: ``target`` holds IDs of the database asked (``to_database``; Ensembl genes where none is given). "
        "``false``: it holds none, because no gene was found or because the genes found have no ID there; of a tie "
        "read at a range of releases, ``target`` then holds the gene IDs themselves. The same as the answer's field in "
        "JSON. Added by the API as ``warnings`` is."
    ),
    "certainty": (
        "``settled``, ``noted`` (settled, with something to know) or ``to_decide``, the ``code`` of the answer's "
        "``certainty`` in JSON; empty where there is no gene and none to propose; ``not_known`` where a fault of the "
        "server kept it from being told (``not_added`` of the answer in JSON). The rows to look at are those that are "
        "``to_decide`` or ``not_known``. Added by the API as ``warnings`` is."
    ),
    "because": (
        "Why the row is not ``settled``: the claims of its ``certainty``, joined by ``;``; empty where it is "
        "``not_known``. Added by the API as "
        "``warnings`` is."
    ),
    "rivals": (
        "The genes beside the answer with a claim of their own, joined by ``;``: the ``rivals`` of its ``certainty``. "
        "Added by the API as ``warnings`` is."
    ),
}
#: Every column of a list's table, in order: IDTrack's, then the API's own.
TABLE_COLUMNS: dict[str, str] = {**STANDARD_COLUMNS, **OWN_COLUMNS}


#: What puts a cell of a table in quotes: a tab, a quote and a line end, as CSV has it, and the ``#`` of a comment.
#: A reader told to skip comments then leaves out the lines above the table, and no row or end of a row.
_QUOTED = re.compile(r'[\t"\r\n#]')


def _line(cells: Iterable[Any]) -> str:
    """Return a line of a table: its cells apart by tabs, those that need it in quotes (a quote in it doubled)."""
    texts = ("" if cell is None else str(cell) for cell in cells)
    return "\t".join('"' + t.replace('"', '""') + '"' if _QUOTED.search(t) else t for t in texts) + "\n"


def write_table(
    batches: list[Batch],
    identifiers: list[str],
    target: IO[str],
    *,
    provenance: bool,
    options: dict[str, Any],
    command: str,
) -> None:
    """Write a batch's results as IDTrack writes its table (``ConversionTable.to_tsv``): one row per identifier.

    Its columns are :py:data:`TABLE_COLUMNS`: IDTrack's header lines, columns and rows (``idtrack.output``), each row
    with the API's own columns at its end, and a cell that holds a ``#`` in quotes (an identifier may begin as a
    comment does).

    The batch was converted in groups, one ``API.convert_many`` each (:py:func:`batch_groups`); the table is one
    ``ConversionTable`` of the results of every group in the order of *identifiers*, with the provenance and the source
    of symbols of the first group's table: the symbols are then those of the genes of the whole batch
    (:py:meth:`Graph.convert_many`), and the provenance that of the same graph and
    arguments, with *options* added (what the API's request adds to IDTrack's options) and the API's request as its
    ``command``.

    Args:
        batches: The calls, in the order made.
        identifiers: The batch, as given (repeats included).
        target: Where to write the text.
        provenance: Write the provenance's comment lines first (``# IDTrack ...``).
        options: Options to add to those IDTrack's provenance names.
        command: What made the table, for the provenance's ``command`` line.
    """
    found: dict[str, Any] = {}
    for batch in batches:
        found.update(zip(batch.identifiers, zip(batch.table.results, batch.results, strict=True), strict=True))
    first = batches[0].table
    made = None
    if provenance and first.provenance is not None:
        made = dataclasses.replace(first.provenance, options={**first.provenance.options, **options}, command=command)
    table = _results.ConversionTable(tuple(found[i][0] for i in identifiers), made, first.symbols_from)
    for line in _output.header_lines(made):
        target.write(line + "\n")
    if made is not None:
        target.write(f"# cite {citation.reference()}\n")
    target.write(_line(TABLE_COLUMNS))
    for identifier, row in zip(identifiers, _output.rows(table, strategy=TABLE_STRATEGY), strict=True):
        result, written = found[identifier]
        sure = written["certainty"] or {"code": "", "because": [], "rivals": []}
        cells = {
            **row,
            "warnings": _output.SEPARATOR.join(dict.fromkeys(n.code for n in result.notes if n.tone == "warning")),
            "answers_requested_database": "true" if written["answers_requested_database"] else "false",
            "certainty": "not_known" if "certainty" in written["not_added"] else sure["code"],
            "because": _output.SEPARATOR.join(sure["because"]),
            "rivals": _output.SEPARATOR.join(rival["gene"] for rival in sure["rivals"]),
        }
        target.write(_line(cells[column] for column in TABLE_COLUMNS))


__all__ = [
    "AGREEMENTS",
    "ANNOTATION_NAMES",
    "ASSEMBLY_RELATIONS",
    "CHANGES",
    "DATABLE_YEARS",
    "DECIDED_BY",
    "ENSEMBL_NAMESPACES",
    "EVIDENCE_KINDS",
    "FORMAT_VERSION",
    "IDS_PERCENT",
    "INFER",
    "JOIN_COLUMNS",
    "JOIN_METHODS",
    "JOIN_NUMBER_COLUMNS",
    "JOIN_TABLE_COLUMNS",
    "JOIN_TOP",
    "JOIN_TOP_COLUMNS",
    "LIST_KINDS",
    "MATCH_PREFIXES",
    "MATCH_STEPS",
    "METHOD_OUTCOMES",
    "NOTE_CODES",
    "NOTE_TONES",
    "NUMBERED_SUFFIX",
    "ORIGINS",
    "OWN_COLUMNS",
    "OWN_NAMES_PERCENT",
    "PLACE_CLASSES",
    "PLACE_RELATIONS",
    "READING_REASONS",
    "READ_AT_RELEASES_MAX",
    "RELEASE_DATE_SOURCES",
    "REPORT_CLASSES",
    "RESULT_CLASSES",
    "ROUTES",
    "SEARCH_BUDGET_ERROR_TYPE",
    "SHARED_IDENTIFIER_RULES",
    "SHARED_IDENTIFIER_RULES_TAKEN",
    "STANDARD_COLUMNS",
    "STATEMENTS",
    "STATUSES",
    "STATUS_NOTE_CODES",
    "STEP_KINDS",
    "STEP_REASONS",
    "SYMBOL_DATABASES",
    "TABLE_COLUMNS",
    "TABLE_STRATEGY",
    "Batch",
    "ConversionArguments",
    "Dating",
    "Graph",
    "GraphLoadError",
    "Identity",
    "InputRefusedError",
    "Joined",
    "Readings",
    "SearchBudgetError",
    "TooManyReadingsError",
    "batch_groups",
    "from_release_argument",
    "idtrack_commit",
    "idtrack_version",
    "input_problem",
    "item_error_code",
    "note_title",
    "organism_aliases",
    "organism_of",
    "release_dates",
    "release_dates_provenance",
    "step_title",
    "title_of",
    "write_table",
]
