"""The crosswalk files of a release: published beside a graph after every check, read at start, listed by an endpoint.

The files of ``tests/data/crosswalks`` were written by IDTrack's ``tools/make_crosswalks.py`` from the cut graph (three
pairs and every gene id of one; SETUP.md, section 5, says how to make them again).
"""

from __future__ import annotations

import hashlib
import json
import shutil
from typing import TYPE_CHECKING, Any

import pytest
from idtrack.graph import GRAPH_FORMAT_VERSION

from idtrack_web_api import crosswalks
from idtrack_web_api.data import DataError, DirectoryStore, Manifest, default_manifest_key, manifest_bytes, prepare
from idtrack_web_api.publish import DirectoryTarget, publish
from tests.conftest import CUT_GRAPH, TESTS, registry_of, settings_of

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path

    from fastapi.testclient import TestClient

    from idtrack_web_api.graphs import Registry

P = "/api/v1"
FILES = TESTS / "data" / "crosswalks"
NAME = "crosswalk_sus_scrofa_manifest.json"


def folder_copy(tmp_path: Path) -> Path:
    """A copy of the test crosswalks, to change."""
    folder = tmp_path / "crosswalks"
    shutil.copytree(FILES, folder)
    return folder


def published(tmp_path: Path, folder: Path | None = FILES) -> tuple[Path, Manifest, dict[str, str]]:
    root = tmp_path / "store"
    manifest, done = publish([CUT_GRAPH], DirectoryTarget(root), crosswalks=folder)
    return root, manifest, done


def rewritten(folder: Path, change: Callable[[dict[str, Any]], None]) -> None:
    """Change the folder's crosswalk manifest."""
    data = json.loads((folder / NAME).read_text(encoding="utf-8"))
    change(data)
    (folder / NAME).write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")


@pytest.fixture(scope="module")
def crosswalk_registry(tmp_path_factory: pytest.TempPathFactory) -> Registry:
    """The cut graph published with the test crosswalks, loaded."""
    root, _, _ = published(tmp_path_factory.mktemp("crosswalk_store"))
    return registry_of(settings_of(root))


# ------------------------------------------------------------------------------------------------------------------
# Publishing


def test_publish_stores_the_crosswalk_manifest_beside_the_graph(tmp_path: Path) -> None:
    """The manifest of the folder is stored as it is, named by its content; the app's manifest names it."""
    root, manifest, done = published(tmp_path)
    [graph] = manifest.graphs
    content = (FILES / NAME).read_bytes()
    sha256 = hashlib.sha256(content).hexdigest()
    assert graph.crosswalks is not None
    assert graph.crosswalks.model_dump() == {
        "key": f"idtrack/{GRAPH_FORMAT_VERSION}/sus_scrofa/{sha256}.crosswalks.json",
        "sha256": sha256,
        "size": len(content),
    }
    assert (root / graph.crosswalks.key).read_bytes() == content
    assert done[graph.crosswalks.key] == "written"
    # The files themselves are not stored.
    assert not list(root.rglob("crosswalk_*"))
    # Publishing again keeps it; the manifest read back is the one written.
    again, done = publish([CUT_GRAPH], DirectoryTarget(root), crosswalks=FILES)
    assert done[graph.crosswalks.key] == "kept"
    assert again.graphs == manifest.graphs
    assert Manifest.model_validate_json((root / default_manifest_key()).read_bytes()) == again


def test_publish_without_crosswalks(tmp_path: Path) -> None:
    """Without the option, or with a folder that holds no manifest of the organism: the graph has none."""
    root, manifest, _ = published(tmp_path, folder=None)
    assert manifest.graphs[0].crosswalks is None
    empty = tmp_path / "empty"
    empty.mkdir()
    _, manifest, _ = published(tmp_path / "other", folder=empty)
    assert manifest.graphs[0].crosswalks is None
    # A manifest without the field (as written before crosswalks) is read as one without crosswalks.
    data = json.loads(manifest_bytes(manifest))
    data["graphs"][0].pop("crosswalks")
    assert Manifest.model_validate_json(json.dumps(data)).graphs[0].crosswalks is None
    with pytest.raises(DataError, match="no such folder"):
        publish([CUT_GRAPH], DirectoryTarget(root), crosswalks=tmp_path / "missing")


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda d: d["graph"].update(digest="0" * 64), r"is not of the graph published: \{'digest'"),
        (lambda d: d["graph"].update(snapshot_release=117), r"is not of the graph published: \{'snapshot_release'"),
        (lambda d: d["graph"].update(first_release=55), r"is not of the graph published: \{'first_release'"),
        (lambda d: d["graph"].update(format=GRAPH_FORMAT_VERSION + 1), r"not of the graph published: \{'format'"),
        (lambda d: d.update(idtrack="0.0.1"), r"made by IDTrack 0\.0\.1; the graph was built by IDTrack"),
        (lambda d: d["files"][0].update(file="crosswalk_sus_scrofa_1_2.tsv"), "is named"),
        (lambda d: d["files"][0].update(from_release=40, file="crosswalk_sus_scrofa_40_98.tsv"), "outside the graph"),
        (lambda d: d["files"].append(dict(d["files"][0])), "listed twice"),
        (lambda d: d["files"][0].update(format="csv"), "not a crosswalk manifest of IDTrack"),
        (lambda d: d.update(extra=1), "not a crosswalk manifest of IDTrack"),
        (lambda d: d.pop("graph"), "not a crosswalk manifest of IDTrack"),
    ],
)
def test_publish_refuses_a_manifest_of_another_graph_or_version(
    tmp_path: Path, change: Callable[[dict[str, Any]], None], message: str
) -> None:
    """A crosswalk manifest that is not of the graph published (organism, releases, format, content digest) or not
    of the IDTrack that built it, or that is not IDTrack's manifest, stops the publication before anything is
    stored."""
    folder = folder_copy(tmp_path)
    rewritten(folder, change)
    with pytest.raises(DataError, match=message):
        published(tmp_path, folder)
    assert not (tmp_path / "store").exists()


def test_publish_refuses_a_damaged_or_absent_file(tmp_path: Path) -> None:
    """Every file the manifest lists is checked against its bytes and SHA-256: one bit changed, one byte less or a
    file absent stops the publication; the store offers no file nobody checked."""
    folder = folder_copy(tmp_path)
    path = folder / "crosswalk_sus_scrofa_97_98.tsv"
    content = bytearray(path.read_bytes())
    content[len(content) // 2] ^= 0x01
    path.write_bytes(bytes(content))
    with pytest.raises(DataError, match=r"crosswalk_sus_scrofa_97_98\.tsv has \d+ bytes and SHA-256 .* says"):
        published(tmp_path, folder)
    path.write_bytes(bytes(content[:-1]))
    with pytest.raises(DataError, match="bytes and SHA-256"):
        published(tmp_path, folder)
    path.unlink()
    with pytest.raises(DataError, match=r"lists crosswalk_sus_scrofa_97_98\.tsv, which is not in .*checked"):
        published(tmp_path, folder)
    assert not (tmp_path / "store").exists()


# ------------------------------------------------------------------------------------------------------------------
# The server's start


def test_the_server_reads_the_crosswalks_at_start(crosswalk_registry: Registry) -> None:
    loaded = crosswalk_registry.graphs["sus_scrofa"]
    assert loaded.crosswalks is not None
    expected = json.loads((FILES / NAME).read_text(encoding="utf-8"))
    assert [f.model_dump() for f in loaded.crosswalks.files] == expected["files"]
    assert loaded.crosswalks.graph.digest == loaded.entry.content_digest


def test_a_damaged_or_mismatched_stored_manifest_is_refused_at_start(tmp_path: Path) -> None:
    """The stored crosswalk manifest is verified as the lineages file is (size and SHA-256 against the app's manifest)
    and read against the loaded graph: either failing stops the server with what to do."""
    root, manifest, _ = published(tmp_path)
    entry = manifest.graphs[0].crosswalks
    assert entry is not None
    path = root / entry.key
    content = path.read_bytes()
    path.write_bytes(content[:-1])
    with pytest.raises(DataError, match=r"crosswalk manifest of sus_scrofa .* cannot be used .*publish the graphs"):
        prepare(DirectoryStore(root), default_manifest_key(), ())
    path.unlink()
    with pytest.raises(DataError, match=r"crosswalk manifest of sus_scrofa .*cannot be read"):
        prepare(DirectoryStore(root), default_manifest_key(), ())
    # Bytes the app's manifest names, but of another graph: refused when the graph is loaded.
    other = json.loads(content)
    other["graph"]["digest"] = "0" * 64
    other_bytes = json.dumps(other).encode()
    sha256 = hashlib.sha256(other_bytes).hexdigest()
    key = f"idtrack/{GRAPH_FORMAT_VERSION}/sus_scrofa/{sha256}.crosswalks.json"
    (root / key).write_bytes(other_bytes)
    changed = json.loads(manifest_bytes(manifest))
    changed["graphs"][0]["crosswalks"] = {"key": key, "sha256": sha256, "size": len(other_bytes)}
    (root / "changed.json").write_text(json.dumps(changed))
    with pytest.raises(DataError, match=r"is not of the graph published.*--crosswalks"):
        registry_of(settings_of(root, manifest_key="changed.json"))
    # A key that is not the content key of its bytes is no manifest.
    changed["graphs"][0]["crosswalks"]["key"] = key.replace(sha256, "1" * 64)
    with pytest.raises(ValueError, match="the crosswalks key of sus_scrofa"):
        Manifest.model_validate_json(json.dumps(changed))


# ------------------------------------------------------------------------------------------------------------------
# /organisms/{organism}/crosswalks


def test_a_graphs_crosswalk_files_are_listed(
    make_client: Callable[..., TestClient], check_response: Callable[..., Any], crosswalk_registry: Registry
) -> None:
    """Per file its name, pair, rows, size and SHA-256 as IDTrack's manifest gives them, and its address beside the
    graph file's; `null` addresses where the server offers no download, and no file for a graph without crosswalks."""
    path, template = (f"{P}/organisms/{name}/crosswalks" for name in ("sus_scrofa", "{organism}"))
    expected = json.loads((FILES / NAME).read_text(encoding="utf-8"))["files"]
    unset = check_response(make_client(crosswalk_registry, rate_per_minute=0).get(path), template)
    fields = ("file", "from_release", "to_release", "all_ids", "format", "rows", "bytes", "sha256")
    assert unset["files"] == [{**{k: f[k] for k in fields}, "download": None} for f in expected]
    folder = "https://example.org/graphs/v0/"
    client = make_client(crosswalk_registry, rate_per_minute=0, graphs_url=folder)
    data = check_response(client.get(path), template)
    [graph] = client.get(f"{P}/version").json()["graphs"]
    assert graph["download"] == folder + "graph_sus_scrofa_assembly111_min56_max116.npz"
    assert (data["organism"], data["content_digest"]) == ("sus_scrofa", graph["content_digest"])
    assert [f["download"] for f in data["files"]] == [folder + f["file"] for f in expected]
    assert {f["all_ids"] for f in data["files"]} == {True, False}
    # The cut store of the other tests is published without crosswalks.
    assert check_response(make_client(rate_per_minute=0).get(path), template)["files"] == []


def test_the_listing_is_the_manifests() -> None:
    manifest = crosswalks.parse((FILES / NAME).read_bytes(), "test")
    listed = crosswalks.listing(manifest, None)
    assert [f["file"] for f in listed] == [f.file for f in manifest.files]
    assert crosswalks.manifest_name("sus_scrofa") == NAME
