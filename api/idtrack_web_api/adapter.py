"""The one place where the web API calls IDTrack.

Every name of IDTrack the API uses is here: loading a graph, describing it, converting, dating a list, joining two
lists, looking up names, the months Ensembl published its releases, its errors, its result classes (whose fields are
the response schemas), its tables of codes and their titles, a batch's table as IDTrack writes it, its version. A
renamed argument or class of IDTrack is a change of this module alone (and of its tests, ``tests/test_adapter.py``). The
rest of the API speaks only to this module and sees IDTrack's results only as their ``to_dict()``, passed through
unchanged.

The web API applies none of IDTrack's rules itself: which releases, databases and identifiers a graph accepts is
decided by IDTrack, whose input errors are translated here into :py:class:`InputRefusedError` (a stable code, IDTrack's
message, the argument and the accepted values), and a search over its budget into :py:class:`SearchBudgetError`.
"""

from __future__ import annotations

import ast
import dataclasses
import json
import math
import re
import time
from dataclasses import dataclass
from importlib import metadata
from pathlib import Path
from typing import IO, Any

import idtrack
from idtrack import catalogue as _catalogue
from idtrack import dating as _dating
from idtrack import errors as _errors
from idtrack import ids as _ids
from idtrack import join as _join
from idtrack import releases as _releases
from idtrack import report as _report
from idtrack import results as _results
from idtrack.api import API
from idtrack.graph import GRAPH_FORMAT_VERSION
from idtrack.organisms import ALIASES, SYMBOL_DATABASES, resolve_organism
from idtrack.settings import GraphSettings, SearchSettings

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


#: A list written as Python writes one (``['a', 'b']``, ``[56, 57]``) inside a message.
_LISTED = re.compile(r"\[(?:'(?:[^'\\]|\\.)*'|\d+)(?:, (?:'(?:[^'\\]|\\.)*'|\d+))*\]")


def readable(message: str, allowed: tuple[Any, ...] | None) -> str:
    """Return IDTrack's message with the list of accepted values it writes (Python's spelling) as a reference to them.

    IDTrack's refusals write the accepted values into their message as Python writes a list; the API sends the same
    values as ``allowed``, a JSON array. A list in the message that holds exactly the values of ``allowed`` is written
    as ``the N values of `allowed```, so that the message is plain words; every other word is IDTrack's.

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
            values = ast.literal_eval(found.group(0))
        except (ValueError, SyntaxError):
            return found.group(0)
        if [str(v) for v in values] != [str(v) for v in allowed]:
            return found.group(0)
        return f"the {len(values)} values of `allowed`"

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


def input_codes() -> tuple[str, ...]:
    """Return every code an input problem can have.

    Returns:
        tuple[str, ...]: The codes.
    """
    return tuple(dict.fromkeys(_INPUT_CODES.values()))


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


class Graph:
    """One loaded graph, and the IDTrack calls the API makes on it. Every answer is IDTrack's ``to_dict()``."""

    def __init__(self, api: API) -> None:
        """Hold IDTrack's API over a graph.

        Args:
            api: The API.
        """
        self.api = api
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
        """Compute every graph-wide table IDTrack computes lazily on the path of a conversion, and return the seconds.

        IDTrack computes some tables of the whole graph the first time a conversion needs them (the releases of each
        assembly, the hyper-connected nodes, the facts by which it counts genes, the last measured at 12 s and
        0.8 GB for the human graph). Computed in the master before the fork, through ``TheGraph``'s public
        accessors, they are computed once and shared by every worker, instead of once per worker within some
        visitor's request.

        Returns:
            dict[str, float]: Seconds per table.
        """
        graph = self.api.graph
        steps: dict[str, Any] = {
            "assembly_releases": lambda: graph.assembly_releases,
            "serving_assembly": lambda: graph.serving_assembly,
            "hyperconnective_nodes": lambda: graph.hyperconnective_nodes,
            "count_genes": lambda: graph.count_genes(()),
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
        """Return ``API.convert(identifier, ...).to_dict()``.

        Args:
            identifier: The identifier.
            arguments: The conversion's arguments.
            budget_seconds: This search's budget in seconds.

        Returns:
            dict[str, Any]: The result.
        """
        result = _translated(self.api.convert, identifier, **arguments.keywords(), budget_seconds=budget_seconds)
        return dict(result.to_dict())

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
        """Return ``API.convert_many(identifiers, ...)``: each result's ``to_dict()``, and the table as IDTrack made it.

        Args:
            identifiers: The identifiers.
            arguments: The conversion's arguments.
            budget_seconds: Each search's budget in seconds.

        Returns:
            Batch: The results, in input order, and IDTrack's table of them (for :py:func:`write_table`).
        """
        found = _translated(self.api.convert_many, identifiers, **arguments.keywords(), budget_seconds=budget_seconds)
        return Batch(identifiers=list(identifiers), results=[dict(r.to_dict()) for r in found], table=found)

    def gene_versions(self, stable_id: str) -> tuple[str, ...]:
        """Return the versions the graph holds of an Ensembl stable id without version (``TheGraph.versions_of``).

        Args:
            stable_id: A stable id without version.

        Returns:
            tuple[str, ...]: ``<id>.<version>`` of each, by ascending version; empty when there is none.
        """
        return tuple(str(v) for v in self.api.graph.versions_of(stable_id))

    def date_list(self, identifiers: list[str], written: int | str | None = None) -> Dating:
        """Return ``API.date_list(identifiers, written=written)``: a list's range of releases, or that it cannot tell.

        Args:
            identifiers: The identifiers.
            written: When the list was written, a year or a month; ``None``: no time is given.

        Returns:
            Dating: ``ListDate.to_dict()``, and the range and sentence as IDTrack gives them (for a batch read at the
            list's own range: :py:func:`Dating.reading`).
        """
        dated = _translated(self.api.date_list, identifiers, written=written)
        return Dating(body=dict(dated.to_dict()), range=dated.range, sentence=str(dated.sentence))

    def genes_named(self, name: str, *, fold_case: bool) -> list[dict[str, Any]]:
        """Return ``[m.to_dict() for m in API.genes_named(name, fold_case)]``.

        Args:
            name: The name.
            fold_case: Match without letter case.

        Returns:
            list[dict[str, Any]]: The matches.
        """
        return [dict(m.to_dict()) for m in _translated(self.api.genes_named, name, fold_case=fold_case)]

    def names_of(self, gene: str, release: int | None) -> list[dict[str, Any]]:
        """Return ``[m.to_dict() for m in API.names_of(gene, release)]``.

        Args:
            gene: An Ensembl gene id with version.
            release: Only names that hold at this release; ``None``: all.

        Returns:
            list[dict[str, Any]]: The names.
        """
        return [dict(m.to_dict()) for m in _translated(self.api.names_of, gene, release)]

    def gene_page(self, gene: str) -> dict[str, Any]:
        """Return ``API.gene_page(gene).to_dict()``: a gene id's whole life over the releases of the graph.

        Args:
            gene: An Ensembl gene id, with or without its version.

        Returns:
            dict[str, Any]: The life (``GeneLife``): its versions, places, names and the events of Ensembl's gene id
            history within it, into it and from it.
        """
        return dict(_translated(self.api.gene_page, gene).to_dict())

    def join(
        self,
        lists: tuple[list[str], list[str]],
        counts: tuple[list[float] | None, list[float] | None],
        from_releases: tuple[int | _releases.ReleaseRange | str | None, int | _releases.ReleaseRange | str | None],
        *,
        to_release: int | None,
        to_database: str | None,
        command: str,
    ) -> Joined:
        """Return ``API.join(a, b, ...)``: two lists joined through identifier history, beside every exact join.

        IDTrack reads each list as a sequence of identifiers, carries every feature to *to_release* and classes it
        (``REPORT_CLASSES["join"]``); nothing here reads or changes the report, but its provenance's ``command``.
        IDTrack names a refused release of either list ``from_release``: the refusal is given the name of the list's
        own argument, the first whose value it names (``from_release_a``, then ``from_release_b``).

        Args:
            lists: The two lists, ``a`` and ``b``, each a sequence of identifiers in order.
            counts: Each list's counts, one number per identifier (``None``: none).
            from_releases: Where each list is read (``"infer"``, a release, a range or ``None``).
            to_release: The target release (``None``: the snapshot release).
            to_database: The database of the column ``target`` (``None``: Ensembl gene ids).
            command: What asked for the join, for the provenance's ``command`` (the API's request).

        Returns:
            Joined: The report.

        Raises:
            InputRefusedError: For an argument IDTrack refuses.
            SearchBudgetError: Never from IDTrack's join (a search over its budget is that feature's ``error``); kept
                for a search outside it.
        """
        try:
            report = self.api.join(
                lists[0],
                lists[1],
                to_release=to_release,
                to_database=to_database,
                from_release_a=from_releases[0],
                from_release_b=from_releases[1],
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
                side = given.index(str(error.value)) if str(error.value) in given else 0
                problem.argument = ("from_release_a", "from_release_b")[side]
            raise problem from None
        made = dataclasses.replace(report.provenance, command=command)
        return Joined(dataclasses.replace(report, provenance=made))


@dataclass(frozen=True)
class Joined:
    """IDTrack's report of two lists joined (``JoinReport``), written in its own forms.

    Attributes:
        report: The report.
    """

    report: Any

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


def from_release_argument(
    value: int | str | None, argument: str = "from_release"
) -> int | _releases.ReleaseRange | str | None:
    """Return a ``from_release`` as IDTrack takes it: a release, a range of releases (``74-75``) or ``infer``.

    A whole number is a release; ``infer`` is passed on as it is; any other text is read by IDTrack's own reader of a
    release or a range (``ReleaseRange.parse``, as ``idtrack convert --from-release`` reads it), whose refusal is
    answered with its own code and message. Whether the graph covers the release or the range is IDTrack's to answer
    when the conversion is asked (``unknown_release``).

    Args:
        value: The argument as the request gave it (``None``: not given, the default reading).
        argument: The name the request gave it (a join reads two lists: ``from_release_a``, ``from_release_b``).

    Returns:
        int | ReleaseRange | str | None: The argument for ``API.convert``, ``API.convert_many`` and ``API.join``.

    Raises:
        InputRefusedError: For a text that is no release and no range (its ``argument`` the name given).
    """
    if value is None or isinstance(value, int) or value == INFER:
        return value
    try:
        return _releases.ReleaseRange.parse(value)
    except _errors.InputError as error:
        problem = input_problem(error)
        if problem is None:  # every InputError is in _INPUT_CODES (its root is)
            raise
        problem.argument = argument
        raise problem from None


@dataclass(frozen=True, kw_only=True)
class ConversionArguments:
    """The arguments of a conversion, as IDTrack's ``API.convert`` names them.

    Attributes:
        from_release: The release, the range of releases or ``infer`` the identifier is read at (``None``: the default
            reading, :py:func:`from_release_argument`).
        to_release: The target release (``None``: the snapshot release).
        to_database: The database of the targets (``None``: Ensembl genes).
        from_database: The database the identifier is meant in (``None``: any).
        explain: Add the paths.
        inference: Read IDTrack's inferences beside Ensembl's record.
    """

    from_release: int | _releases.ReleaseRange | str | None
    to_release: int | None
    to_database: str | None
    from_database: str | None
    explain: bool
    inference: bool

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
        results: One ``to_dict()`` per identifier, in order (the API may add to them: an item error's ``code``).
        table: IDTrack's ``ConversionTable`` of the call (its results, provenance and source of symbols).
    """

    identifiers: list[str]
    results: list[dict[str, Any]]
    table: Any


@dataclass(frozen=True)
class Dating:
    """IDTrack's dating of a list (``API.date_list``).

    Attributes:
        body: ``ListDate.to_dict()``.
        range: The range of releases found (``None``: none).
        sentence: The dating in one sentence.
    """

    body: dict[str, Any]
    range: _releases.ReleaseRange | None
    sentence: str

    def reading(self) -> tuple[_releases.ReleaseRange | str, dict[str, Any]]:
        """Return where a batch asked with ``from_release`` ``infer`` is read, and the options its table names.

        A list asked with ``infer`` is dated as one and every item read at the range found, as ``API.convert_many``
        does over the whole list: a batch the API converts in groups reads each group at the whole list's range. Where
        the list's dating finds no range, nothing of the list is found at any release, and so nothing of any group:
        each group is then asked with ``infer`` itself, which IDTrack answers as it answers the whole list.

        Returns:
            tuple: The ``from_release`` of each group, and IDTrack's options of the reading (``from_release``
            ``infer``, ``read_at`` and ``dating``, as ``API.convert_many`` writes them in its provenance).
        """
        read_at = None if self.range is None else str(self.range)
        options = {"from_release": INFER, "read_at": read_at, "dating": self.sentence}
        return (INFER if self.range is None else self.range), options


#: The strategy of a batch's table: the best answer of each identifier (IDTrack's default).
TABLE_STRATEGY = "best"


def write_table(
    batches: list[Batch],
    identifiers: list[str],
    target: IO[str],
    *,
    provenance: bool,
    options: dict[str, Any],
    command: str,
) -> None:
    """Write a batch's results as IDTrack's own table (``ConversionTable.to_tsv``): one row per identifier.

    Its columns are IDTrack's standard columns (:py:data:`STANDARD_COLUMNS`), in order.

    The batch was converted in groups, one ``API.convert_many`` each (:py:func:`batch_groups`); the table is one
    ``ConversionTable`` of the results of every group in the order of *identifiers*, with the provenance and the source
    of symbols of the first group's table: the symbols are then IDTrack's for the genes of the whole batch
    (``output.authority_symbols`` over the table it is asked for), and the provenance that of the same graph and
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
        found.update(zip(batch.identifiers, batch.table.results, strict=True))
    first = batches[0].table
    made = None
    if provenance and first.provenance is not None:
        made = dataclasses.replace(first.provenance, options={**first.provenance.options, **options}, command=command)
    table = _results.ConversionTable(tuple(found[i] for i in identifiers), made, first.symbols_from)
    table.to_tsv(target, strategy=TABLE_STRATEGY)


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
    "PLACE_CLASSES",
    "PLACE_RELATIONS",
    "READING_REASONS",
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
    "TABLE_STRATEGY",
    "Batch",
    "ConversionArguments",
    "Dating",
    "Graph",
    "GraphLoadError",
    "Identity",
    "InputRefusedError",
    "Joined",
    "SearchBudgetError",
    "batch_groups",
    "from_release_argument",
    "idtrack_commit",
    "idtrack_version",
    "input_codes",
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
