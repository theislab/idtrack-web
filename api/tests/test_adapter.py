"""The adapter, the one module that calls idtrack: each call is idtrack's own; each refusal keeps idtrack's words."""

from __future__ import annotations

import inspect
import io
from collections import Counter
from typing import TYPE_CHECKING, Any

import pytest
from idtrack import errors as idtrack_errors
from idtrack import results as idtrack_results
from idtrack.api import API
from idtrack.releases import ReleaseRange

from idtrack_web_api import adapter
from idtrack_web_api.errors import CODES
from tests.answers import as_answered
from tests.conftest import CUT_GRAPH
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from pathlib import Path

GENE = "ENSSSCG00000040076.1"


@pytest.fixture(scope="module")
def graph() -> adapter.Graph:
    return adapter.Graph.load(str(CUT_GRAPH))


def arguments(**changes: Any) -> adapter.ConversionArguments:
    values: dict[str, Any] = {
        "from_release": None, "to_release": None, "to_database": None, "from_database": None,
        "explain": False, "inference": True,
    }  # fmt: skip
    return adapter.ConversionArguments(**(values | changes))


def test_the_keywords_are_idtracks() -> None:
    accepted = set(inspect.signature(API.convert).parameters) & set(inspect.signature(API.convert_many).parameters)
    assert set(arguments().keywords()) | {"budget_seconds"} <= accepted


def test_calls_are_idtracks(graph: adapter.Graph, cut_idtrack: API) -> None:
    assert graph.describe() == cut_idtrack.describe().to_dict()
    assert graph.releases() == tuple(cut_idtrack.releases())
    identity = graph.identity()
    description = cut_idtrack.describe()
    assert (identity.organism, identity.snapshot_release, identity.content_digest, identity.format_version) == (
        description.organism, description.snapshot_release, description.content_digest, adapter.FORMAT_VERSION,
    )  # fmt: skip
    for release in (None, 56, 90, 116):
        assert graph.final_databases(release) == cut_idtrack.final_databases(release)
    identifiers = sample_identifiers(cut_idtrack, 40)
    for identifier in identifiers:
        for kind in ({}, {"explain": True, "to_release": 80}, {"to_database": "EntrezGene"}):
            expected = as_answered(cut_idtrack, cut_idtrack.convert(identifier, **kind), **kind)
            assert graph.convert(identifier, arguments(**kind), 10.0) | {"other_organism": None} == expected
    batch = graph.convert_many(identifiers, arguments(), 10.0)
    assert [r | {"other_organism": None} for r in batch.results] == [
        as_answered(cut_idtrack, r) for r in cut_idtrack.convert_many(identifiers)
    ]
    assert batch.identifiers == identifiers
    assert graph.date_list(identifiers).body == cut_idtrack.date_list(identifiers).to_dict()
    assert graph.genes_named("ins", fold_case=True) == [
        m.to_dict() for m in cut_idtrack.genes_named("ins", fold_case=True)
    ]
    assert graph.names_of(GENE, None) == [m.to_dict() for m in cut_idtrack.names_of(GENE)]


def test_a_name_of_many_genes_is_read_once(graph: adapter.Graph) -> None:
    """The genes a name is shown for are read once for an answer, not again for each of them."""
    store = graph.api.graph._frozen()  # noqa: SLF001
    displays: Any = store.displays
    [(name, _)] = Counter(displays.source.tolist()).most_common(1)
    text = store.names[name]
    displays.of_node.cache_clear()
    genes = {m["gene"] for m in graph.genes_named(text, fold_case=False)}
    asked = [graph.api.graph.display_links(text, gene) for gene in genes]
    assert len(genes) > 1 and any(asked)
    assert displays.of_node.cache_info().misses == 1
    assert displays.of_node(name) == type(displays).of_node(displays, name)


def test_refusals_keep_idtracks_words(graph: adapter.Graph, cut_idtrack: API) -> None:
    with pytest.raises(adapter.InputRefusedError) as caught:
        graph.convert(GENE, arguments(to_release=999), 10.0)
    with pytest.raises(idtrack_errors.UnknownReleaseError) as direct:
        cut_idtrack.convert(GENE, to_release=999)
    assert (caught.value.code, caught.value.message, caught.value.argument, caught.value.allowed) == (
        "unknown_release", direct.value.message, direct.value.argument, direct.value.allowed,
    )  # fmt: skip
    with pytest.raises(adapter.InputRefusedError, match="to_database") as caught:
        graph.convert_many([GENE], arguments(to_database="nope"), 10.0)
    assert caught.value.code == "unknown_database"
    with pytest.raises(adapter.InputRefusedError) as caught:
        graph.names_of("NOT_A_GENE.1", None)
    assert caught.value.code == "unknown_identifier"
    with pytest.raises(adapter.InputRefusedError) as caught:
        graph.final_databases(20)
    assert caught.value.code == "unknown_release"


def test_search_over_budget() -> None:
    tight = adapter.Graph.load(str(CUT_GRAPH), budget_states=1)
    with pytest.raises(adapter.SearchBudgetError) as caught:
        tight.convert(GENE, arguments(to_release=56), 10.0)
    assert caught.value.states_exhausted
    [item] = tight.convert_many([GENE], arguments(to_release=56), 10.0).results
    assert item["error"]["type"] == adapter.SEARCH_BUDGET_ERROR_TYPE


def test_the_graph_caches_have_the_bound_set() -> None:
    """IDTRACK_WEB_GRAPH_CACHE_ENTRIES bounds every per-node cache of a graph (those of trios and names a tenth of
    it, as IDTrack's default is), the bound that holds a worker's memory as it answers."""
    sizes = adapter.Graph.load(str(CUT_GRAPH), cache_entries=5000).api.graph.graph_settings.cache_sizes
    assert sizes == {"adjacency": 5000, "node": 5000, "edges": 5000, "summary": 5000, "trios": 500, "names": 500}
    default = adapter.Graph.load(str(CUT_GRAPH)).api.graph.graph_settings.cache_sizes
    assert default["adjacency"] == 200_000 and default["trios"] == 20_000


def test_every_input_error_of_idtrack_has_a_code_of_the_api() -> None:
    classes = [
        c for c in vars(idtrack_errors).values() if isinstance(c, type) and issubclass(c, idtrack_errors.InputError)
    ]
    assert len(classes) >= 10
    special: dict[type, Any] = {
        idtrack_errors.InactiveAtReleaseError: lambda: idtrack_errors.InactiveAtReleaseError("G.1", 80, [[56, 70]]),
        idtrack_errors.UnknownVersionError: lambda: idtrack_errors.UnknownVersionError("G.9", ("G.1", "G.2")),
    }
    codes = set()
    for cls in classes:
        error = special[cls]() if cls in special else cls("message", argument="x", allowed=["a", 1])
        problem = adapter.input_problem(error)
        assert problem is not None
        assert 400 <= CODES[problem.code][0] < 500
        # A refusal the api's own checks make unreachable through its endpoints falls back to its root's code; every
        # other class has a code of its own (a version the graph does not hold, which `names-of` meets, is an invalid
        # argument).
        unreachable = {
            idtrack_errors.InputError,
            idtrack_errors.ArgumentTypeError,
            idtrack_errors.UnknownAssemblyError,
            idtrack_errors.InactiveAtReleaseError,
        }
        assert (problem.code == "invalid_input") == (cls in unreachable), cls
        codes.add(problem.code)
    assert codes == set(adapter._INPUT_CODES.values())  # noqa: SLF001
    assert adapter.input_problem(idtrack_errors.IntegrityError("x")) is None
    assert adapter.input_problem(ValueError("x")) is None


def test_item_error_codes() -> None:
    assert adapter.item_error_code("MissingValueError") == "missing_value"
    assert adapter.item_error_code("UnknownVersionError") == "invalid_argument"
    assert adapter.item_error_code("InactiveAtReleaseError") == "invalid_input"
    assert adapter.item_error_code(adapter.SEARCH_BUDGET_ERROR_TYPE) == "search_budget_exceeded"
    assert adapter.item_error_code("ZeroDivisionError") == "internal_error"
    assert adapter.item_error_code("IntegrityError") == "internal_error"


def test_load_and_names(tmp_path: Path) -> None:
    junk = tmp_path / "junk.npz"
    junk.write_bytes(b"not a graph")
    with pytest.raises(adapter.GraphLoadError):
        adapter.Graph.load(str(junk))
    with pytest.raises(adapter.GraphLoadError):
        adapter.Graph.load(str(tmp_path / "missing.npz"))
    assert adapter.organism_of("pig") == adapter.organism_of("Sus scrofa") == "sus_scrofa"
    assert adapter.organism_of("cow") is None
    assert adapter.idtrack_version()
    assert set(adapter.RESULT_CLASSES) >= {"ConversionResult", "GraphDescription", "NameMatch"}


def test_from_release_is_read_as_idtrack_reads_it() -> None:
    """A release and ``infer`` pass as they are; a range is IDTrack's ``ReleaseRange.parse``; any other text is its
    refusal, named as the API's argument."""
    assert adapter.from_release_argument(None) is None
    assert adapter.from_release_argument(80) == 80
    assert adapter.from_release_argument("infer") == adapter.INFER
    read = adapter.from_release_argument("74-75")
    assert read == ReleaseRange.parse("74-75")
    for text in ("74-", "seventy", "75-74", ""):
        with pytest.raises(adapter.InputRefusedError) as caught:
            adapter.from_release_argument(text)
        assert (caught.value.code, caught.value.argument) == ("invalid_argument", "from_release"), text


def test_titles_are_idtracks_or_the_spaced_code() -> None:
    """A note's and a step reason's title is IDTrack's own; every other code reads as itself, spaced."""
    for code in adapter.NOTE_CODES:
        assert adapter.note_title(code) == idtrack_results.NOTE_CODES[code].title
    for code in adapter.STEP_REASONS:
        assert adapter.step_title(code) == idtrack_results.STEP_REASON_TITLES[code]
    assert adapter.title_of("same_id") == "same id"


def test_the_batch_table_is_idtracks(graph: adapter.Graph, cut_idtrack: API) -> None:
    """The table of a batch converted in groups is IDTrack's table of one ``convert_many`` over the whole batch: the
    same rows and symbols, and IDTrack's provenance with the API's options and command."""
    identifiers = sample_identifiers(cut_idtrack, 12)
    groups = [identifiers[:5], identifiers[5:]]
    batches = [graph.convert_many(group, arguments(), 10.0) for group in groups]
    written = io.StringIO()
    adapter.write_table(
        batches, [*identifiers, identifiers[0]], written, provenance=True, options={"x": 1}, command="request r"
    )
    whole = cut_idtrack.convert_many([*identifiers, identifiers[0]])
    expected = io.StringIO()
    whole.to_tsv(expected, strategy=adapter.TABLE_STRATEGY)
    ours = written.getvalue().split("\n")
    theirs = expected.getvalue().split("\n")
    comments = [line for line in ours if line.startswith("# ")]
    added = len(adapter.TABLE_COLUMNS) - len(adapter.STANDARD_COLUMNS)  # the API's own, at the end
    rows = [line.rsplit("\t", added)[0] for line in ours if not line.startswith("# ")]
    assert rows == [line for line in theirs if not line.startswith("# ")]
    assert "# command request r" in comments
    assert any(line.startswith("# options ") and '"x": 1' in line for line in comments)
    assert comments[0] == theirs[0] and comments[1] == theirs[1]
    bare = io.StringIO()
    adapter.write_table(batches, identifiers, bare, provenance=False, options={}, command="c")
    assert bare.getvalue().split("\n")[0].split("\t") == list(adapter.TABLE_COLUMNS)
