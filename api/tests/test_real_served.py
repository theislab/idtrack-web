"""The real graphs of ``IDTRACK_WEB_TEST_GRAPHS`` (the five organisms; one missing is skipped), each published and
served as a server serves it: the examples of the OpenAPI document are still the answers, the recorded history is what
each graph counts, and the history, the layers and the lineages of a graph agree with each other."""

from __future__ import annotations

import itertools
import json
import re
from dataclasses import replace
from pathlib import Path
from typing import TYPE_CHECKING, Any

import pytest
from fastapi.testclient import TestClient
from idtrack.api import API

from idtrack_web_api import history
from idtrack_web_api.adapter import Graph
from idtrack_web_api.app import asgi_app
from idtrack_web_api.contract import _examples
from idtrack_web_api.publish import DirectoryTarget, publish
from tests.conftest import real_graph_of, real_graphs_folder, registry_of, settings_of
from tests.layers import agree_with_the_history

if TYPE_CHECKING:
    from collections.abc import Iterator

    from idtrack_web_api.graphs import Registry

pytestmark = pytest.mark.real
P = "/api/v1"


#: The store each organism's client serves, by organism (its files, such as the lineages file, are read by tests).
STORES: dict[str, Path] = {}


def client_of(organism: str, tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    graph = real_graph_of(real_graphs_folder(), organism)
    if isinstance(graph, str):
        pytest.skip(graph)
    root = tmp_path_factory.mktemp(f"real_{organism}")
    # Published as a server publishes it: with the release's crosswalk files of the organism where they lie beside it.
    crosswalks = graph.parent if (graph.parent / f"crosswalk_{organism}_manifest.json").is_file() else None
    publish([graph], DirectoryTarget(root, link=True), crosswalks=crosswalks)
    STORES[organism] = root
    settings = replace(settings_of(root), rate_per_minute=0)
    registry: Registry = registry_of(settings)
    with TestClient(asgi_app(settings, registry)) as client:
        yield client


@pytest.fixture(scope="module")
def human(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    yield from client_of("homo_sapiens", tmp_path_factory)


@pytest.fixture(scope="module")
def pig(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    yield from client_of("sus_scrofa", tmp_path_factory)


def agrees(found: Any, recorded: Any, *, trimmed: bool) -> bool:
    """Whether an answer is the recorded one: equal, or (a recorded answer trimmed to its first items) its prefix."""
    if isinstance(recorded, dict):
        return (
            isinstance(found, dict)
            and found.keys() == recorded.keys()
            and all(agrees(found[k], v, trimmed=trimmed) for k, v in recorded.items())
        )
    if isinstance(recorded, list):
        if not isinstance(found, list) or len(found) < len(recorded) or (not trimmed and len(found) != len(recorded)):
            return False
        return all(agrees(f, r, trimmed=trimmed) for f, r in zip(found, recorded, strict=False))
    return bool(found == recorded)


def unstamped(answer: Any) -> Any:
    """An answer without what names its own request: a provenance's time of writing and the request id its command
    names (``idtrack-web <version> POST <path>, request <id>``), which every request writes anew."""
    if isinstance(answer, dict):
        kept = {k: unstamped(v) for k, v in answer.items() if k != "written"}
        if isinstance(kept.get("command"), str):
            kept["command"] = re.sub(r", request [0-9a-f]{32}$", "", kept["command"])
        return kept
    if isinstance(answer, list):
        return [unstamped(v) for v in answer]
    return answer


#: What a recorded answer holds of the recording server itself (five graphs, its start, its load), not of the human
#: graph: compared where the human graph's part of it is, or not at all (the live load).
_SERVER_WIDE = {"health", "status", "version", "list_organisms", "index"}


def test_examples_are_the_answers(human: TestClient) -> None:
    """Every example of the document is what the API answers now for the request recorded beside it (a change of
    IDTrack or of the graph fails here): each answer of the human graph whole, or its first items
    where the recording trimmed it and says so; of the answers about the server, the human graph's part."""
    from idtrack_web_api.contract import index

    graph = real_graph_of(real_graphs_folder(), "homo_sapiens")
    if isinstance(graph, Path) and not (graph.parent / "crosswalk_homo_sapiens_manifest.json").is_file():
        pytest.skip(
            "the examples were recorded on graphs published with their crosswalk files: none lie beside the human "
            "graph (SETUP.md, section 5)"
        )
    operations = _examples()["operations"]
    document = human.get(f"{P}/openapi.json").json()
    paths = {op["operationId"]: (m, p) for p, ops in document["paths"].items() for m, op in ops.items()}
    assert set(operations) == set(paths), set(paths) ^ set(operations)
    differ: list[str] = []
    for op, sample in operations.items():
        method, template = paths[op]
        given = dict(sample["parameters"])
        url = template.replace("{organism}", str(given.pop("organism", "homo_sapiens")))
        for name in [name for name in given if f"{{{name}}}" in url]:  # the path's other parameters; the rest a query
            url = url.replace(f"{{{name}}}", str(given.pop(name)))
        response = human.post(url, json=sample["body"]) if method == "post" else human.get(url, params=given)
        found = unstamped(response.json())
        recorded = unstamped(sample["responses"]["application/json"])
        trimmed = "trimmed" in sample["recorded"]
        if op == "history":
            found.pop("compute_seconds")
            recorded = {k: v for k, v in recorded.items() if k != "compute_seconds"}
        if op in _SERVER_WIDE:
            if op == "index":
                assert recorded == index(document, page=True), op
            elif op == "list_organisms":
                [mine] = [o for o in recorded["organisms"] if o["organism"] == "homo_sapiens"]
                assert agrees(found["organisms"][0], mine, trimmed=False), op
            elif op == "version":
                [mine] = [g for g in recorded["graphs"] if g["organism"] == "homo_sapiens"]
                assert agrees(found["graphs"], [mine], trimmed=trimmed), op
                assert {k: found[k] for k in ("api_version", "idtrack_version", "graph_format_version")} == {
                    k: recorded[k] for k in ("api_version", "idtrack_version", "graph_format_version")
                }, op
            continue
        if not agrees(found, recorded, trimmed=trimmed):
            differ.append(op)
    assert differ == []


def test_history_holds_together(human: TestClient) -> None:
    data = human.get(f"{P}/organisms/homo_sapiens/history").json()
    releases = {r["release"]: r for r in data["releases"]}
    assert min(releases) == 48 and max(releases) == 116
    # A gene id begins once: the ids created over the releases are at least the ids active at the first release.
    assert sum(r["created"] for r in data["releases"]) >= releases[48]["genes_active"]
    assert all(r["versions_active"] >= r["genes_active"] > 0 for r in data["releases"])
    assert sum(t["retired"] for t in data["transitions"]) > 0


@pytest.mark.parametrize(
    "organism", ["homo_sapiens", "mus_musculus", "sus_scrofa", "macaca_mulatta", "macaca_fascicularis"]
)
def test_the_recorded_history_is_what_the_graph_counts(organism: str) -> None:
    """``history_data/<organism>.json``, which a server gives for the graph it names, is that graph counted now: every
    release and every pair of releases of it."""
    path = real_graph_of(real_graphs_folder(), organism)
    if isinstance(path, str):
        pytest.skip(path)
    graph = Graph(API.load(str(path)))
    recorded = history.recorded(organism)
    assert recorded is not None
    if recorded["content_digest"] != graph.identity().content_digest:
        pytest.skip(f"{path.name} is not the graph {organism}'s history was recorded on")
    assert {k: recorded[k] for k in ("releases", "transitions")} == graph.history_counts()


def test_history_is_read_from_the_graph(human: TestClient) -> None:
    """One count recomputed by hand from idtrack's public graph interface: the versions active at the last release."""
    graph = real_graph_of(real_graphs_folder(), "homo_sapiens")
    assert isinstance(graph, Path)
    g = API.load(str(graph)).graph
    last = g.snapshot_release
    count = sum(
        1
        for node in g.nodes
        if g.is_backbone(node) and g.version(node) not in {"Void", "Retired"} and g.is_active(node, last)
    )
    data = human.get(f"{P}/organisms/homo_sapiens/history").json()
    assert data["releases"][-1]["versions_active"] == count


@pytest.mark.parametrize("organism", ["homo_sapiens", "sus_scrofa"])
def test_the_layers_agree_with_the_history(organism: str, human: TestClient, pig: TestClient) -> None:
    """Every gene id of the graph is in one layer, and what each release lists, brings and retires is what `/history`
    counts of it; the ids that come back (the human graph holds some) are the only difference between two releases
    that is neither."""
    client = human if organism == "homo_sapiens" else pig
    layers = client.get(f"{P}/organisms/{organism}/layers").json()
    agree_with_the_history(layers, client.get(f"{P}/organisms/{organism}/history").json())
    assert layers["genes"] == client.get(f"{P}/organisms/{organism}/lineages", params={"limit": 1}).json()["genes"]
    if organism == "homo_sapiens":
        assert sum(layers["returned"]) > 0
        listed = sum(layer["listed"][-1] for layer in layers["layers"])
        assert (listed, layers["genes"] - listed) == (87_735, 39_585)


@pytest.mark.parametrize("organism", ["homo_sapiens", "sus_scrofa"])
def test_lineages_agree_with_the_history(organism: str, human: TestClient, pig: TestClient) -> None:
    """Every gene id of the published lineages file, counted active at each release from its runs, gives `/history`'s
    `genes_active` at every release of the graph (the human graph holds ids active again after a gap, whose runs end at
    the gap), and `/lineages` gives that file's families."""
    client = human if organism == "homo_sapiens" else pig
    [path] = sorted(STORES[organism].glob(f"idtrack/*/{organism}/*.lineages.json"))
    content = json.loads(path.read_bytes())
    history = client.get(f"{P}/organisms/{organism}/history").json()
    for row in history["releases"]:
        release = row["release"]
        active = sum(1 for runs in content["active"] if any(a <= release <= b for a, b in runs))
        assert active == row["genes_active"], (organism, release)
    releases = content["releases"]
    for runs in content["active"]:
        # Runs are of consecutive releases of the graph, apart from each other by at least one release without one.
        for (_, last), (first, _) in itertools.pairwise(runs):
            assert releases.index(first) > releases.index(last) + 1, runs
    gaps = sum(1 for runs in content["active"] if len(runs) > 1)
    if organism == "homo_sapiens":
        assert gaps > 0, "the human graph holds ids active again after a gap"
    given = client.get(f"{P}/organisms/{organism}/lineages", params={"limit": 50_000}).json()
    file_runs = dict(zip(content["ids"], content["active"], strict=True))
    assert all(file_runs[i] == runs for i, runs in zip(given["ids"], given["active"], strict=True))
