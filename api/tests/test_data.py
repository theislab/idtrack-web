"""The data layer: the manifest, the folder store, the bucket store (through a local S3 server), and every refusal."""

from __future__ import annotations

import errno
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
from dataclasses import replace
from pathlib import Path
from typing import TYPE_CHECKING, Any

import idtrack
import jsonschema
import pytest
from idtrack.graph import GRAPH_FORMAT_VERSION

from idtrack_web_api import __version__, lineages
from idtrack_web_api.adapter import Graph
from idtrack_web_api.data import (
    DataError,
    DirectoryStore,
    Manifest,
    ManifestFile,
    S3Store,
    StoreUnreachableError,
    default_manifest_key,
    file_digest,
    manifest_bytes,
    parse_manifest,
    prepare,
    s3_client,
)
from idtrack_web_api.graphs import load_registry
from idtrack_web_api.publish import DirectoryTarget, S3Target, graph_entry, publish
from tests.conftest import API_ROOT, CUT_GRAPH, registry_of, settings_of

if TYPE_CHECKING:
    from collections.abc import Iterator

ACCESS = {"access_key_id": "testing-key", "secret_access_key": "testing-secret"}


def published(tmp_path: Path, *, link: bool = False) -> tuple[Path, Manifest]:
    root = tmp_path / "store"
    manifest, _ = publish([CUT_GRAPH], DirectoryTarget(root, link=link))
    return root, manifest


# ------------------------------------------------------------------------------------------------------------------
# The manifest


def test_manifest_round_trip_and_example(tmp_path: Path) -> None:
    root, manifest = published(tmp_path)
    content = (root / default_manifest_key()).read_bytes()
    assert content == manifest_bytes(manifest)
    assert parse_manifest(content, "here") == manifest
    [graph] = manifest.graphs
    sha256, size = file_digest(CUT_GRAPH)
    assert graph.file == ManifestFile(
        key=f"idtrack/{GRAPH_FORMAT_VERSION}/sus_scrofa/{sha256}.npz", sha256=sha256, size=size
    )
    # The lineages file, computed from the graph by the publisher and named by its content.
    computed = lineages.file_bytes(lineages.compute(Graph.load(str(CUT_GRAPH))))
    assert (root / graph.lineages.key).read_bytes() == computed
    assert graph.lineages == ManifestFile(
        key=f"idtrack/{GRAPH_FORMAT_VERSION}/sus_scrofa/{graph.lineages.sha256}.lineages.json",
        sha256=graph.lineages.sha256,
        size=len(computed),
    )
    # The immutable copy is named by its own content.
    copies = list((root / f"idtrack/{GRAPH_FORMAT_VERSION}/manifests").iterdir())
    assert [c.read_bytes() for c in copies] == [content]
    # The example of data/ is a valid manifest, and the schema of data/ is the model's.
    example = API_ROOT.parent / "data" / "manifest.example.json"
    parse_manifest(example.read_bytes(), str(example))
    schema = json.loads((API_ROOT.parent / "data" / "manifest.schema.json").read_text())
    assert schema == Manifest.model_json_schema()


def test_the_example_manifest_names_the_graphs_of_this_release() -> None:
    """data/manifest.example.json is valid against data/manifest.schema.json, was published by this release's api
    with the IDTrack it pins (the app's own version: the three repositories carry one), and each graph it names is
    a graph the pinned IDTrack publishes: its catalogue lists the file's SHA-256 and content digest for the organism
    and release, built by IDTrack of this version at the commit the graph records, so that the files it describes
    are the ones a reader of the Build tab can fetch, check and build again from public code."""
    example = json.loads((API_ROOT.parent / "data" / "manifest.example.json").read_text(encoding="utf-8"))
    schema = json.loads((API_ROOT.parent / "data" / "manifest.schema.json").read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator(schema).validate(example)
    catalogue = json.loads(
        (Path(idtrack.__file__).parent / "default_config" / "released_graphs.json").read_text(encoding="utf-8")
    )
    published = {
        g["sha256"]: (g["organism"], g["snapshot_release"], g["digest"], g["built_by"], g["built_commit"])
        for g in catalogue["graphs"]
    }
    assert example["publisher"] == f"idtrack-web-api {__version__}, IDTrack {__version__}"
    for graph in example["graphs"]:
        assert published.get(graph["file"]["sha256"]) == (
            graph["organism"],
            graph["snapshot_release"],
            graph["content_digest"],
            graph["idtrack_version"],
            graph["idtrack_commit"],
        ), graph["organism"]
        assert graph["idtrack_version"] == __version__, graph["organism"]


@pytest.mark.parametrize(
    "change",
    [
        lambda d: d.update(schema_version=3),
        lambda d: d.update(format_version="2"),
        lambda d: d.update(extra=1),
        lambda d: d["graphs"][0].update(organism="Sus Scrofa"),
        lambda d: d["graphs"][0]["file"].update(sha256="A" * 64),
        lambda d: d["graphs"][0]["file"].update(size=0),
        lambda d: d["graphs"][0]["file"].update(key="idtrack/2/sus_scrofa/other.npz"),
        lambda d: d["graphs"][0]["lineages"].update(key=d["graphs"][0]["file"]["key"]),
        lambda d: d["graphs"][0].pop("lineages"),
        lambda d: d["graphs"].append(dict(d["graphs"][0])),
        lambda d: d.update(graphs=[]),
    ],
)
def test_manifest_refusals(tmp_path: Path, change: Any) -> None:
    _, manifest = published(tmp_path)
    data = json.loads(manifest_bytes(manifest))
    change(data)
    with pytest.raises(DataError, match="not a valid manifest"):
        parse_manifest(json.dumps(data).encode(), "test")
    with pytest.raises(DataError, match="not a valid manifest"):
        parse_manifest(b"{not json", "test")
    with pytest.raises(DataError, match="at most"):
        parse_manifest(b" " * 2_000_000, "test")


# ------------------------------------------------------------------------------------------------------------------
# The folder store: verification and refusals


def test_directory_store_verifies(tmp_path: Path) -> None:
    root, manifest = published(tmp_path)
    data = prepare(DirectoryStore(root), default_manifest_key(), ())
    assert data.files == {"sus_scrofa": root / manifest.graphs[0].file.key}
    registry = load_registry(data)
    assert registry.graphs["sus_scrofa"].graph.releases()[0] == 56


def test_checksum_refusal(tmp_path: Path) -> None:
    """A file whose bytes differ from the manifest's SHA-256 is never loaded; the size is checked first."""
    root, manifest = published(tmp_path)
    path = root / manifest.graphs[0].file.key
    content = bytearray(path.read_bytes())
    content[len(content) // 2] ^= 0x01  # one bit, same size
    path.write_bytes(bytes(content))
    with pytest.raises(DataError, match="SHA-256"):
        prepare(DirectoryStore(root), default_manifest_key(), ())
    path.write_bytes(bytes(content[:-1]))
    with pytest.raises(DataError, match="bytes; the manifest says"):
        prepare(DirectoryStore(root), default_manifest_key(), ())
    path.unlink()
    with pytest.raises(DataError, match="cannot be read"):
        prepare(DirectoryStore(root), default_manifest_key(), ())


def test_other_refusals(tmp_path: Path) -> None:
    root, manifest = published(tmp_path)
    with pytest.raises(DataError, match="cannot be read"):
        prepare(DirectoryStore(tmp_path / "empty"), default_manifest_key(), ())
    with pytest.raises(DataError, match="lists no graph of 'homo_sapiens'"):
        prepare(DirectoryStore(root), default_manifest_key(), ("homo_sapiens",))
    with pytest.raises(DataError, match="leaves the store"):
        DirectoryStore(root).read_bytes("../outside.json", 100)
    # A manifest of another graph format.
    other = json.loads(manifest_bytes(manifest))
    other["format_version"] = GRAPH_FORMAT_VERSION + 1
    for file in ("file", "lineages"):
        other["graphs"][0][file]["key"] = other["graphs"][0][file]["key"].replace(
            f"idtrack/{GRAPH_FORMAT_VERSION}/", f"idtrack/{GRAPH_FORMAT_VERSION + 1}/"
        )
    (root / "other.json").write_text(json.dumps(other))
    with pytest.raises(DataError, match="this IDTrack reads"):
        prepare(DirectoryStore(root), "other.json", ())


def test_the_lineages_file_is_required(tmp_path: Path) -> None:
    """A server never computes the lineages itself: a manifest of the layout before lineages files, a missing or
    damaged lineages file, and one of another graph are each refused at start with what to do."""
    root, manifest = published(tmp_path)
    older = json.loads(manifest_bytes(manifest))
    older["schema_version"] = 1
    older["graphs"][0].pop("lineages")
    (root / "older.json").write_text(json.dumps(older))
    with pytest.raises(DataError, match=r"of layout 1, which names no lineages file.*Publish the graphs again"):
        prepare(DirectoryStore(root), "older.json", ())
    path = root / manifest.graphs[0].lineages.key
    content = path.read_bytes()
    path.write_bytes(content[:-1])
    with pytest.raises(DataError, match=r"lineages file of sus_scrofa.*publish the graphs again"):
        prepare(DirectoryStore(root), default_manifest_key(), ())
    path.unlink()
    with pytest.raises(DataError, match=r"lineages file of sus_scrofa.*cannot be read.*publish the graphs again"):
        prepare(DirectoryStore(root), default_manifest_key(), ())
    # A lineages file of another layout (its values mean something else) is refused by its layout.
    older_file = json.loads(content) | {"layout": lineages.FILE_LAYOUT - 1}
    older_bytes = lineages.file_bytes(older_file)
    path.write_bytes(older_bytes)
    changed = json.loads(manifest_bytes(manifest))
    sha256 = hashlib.sha256(older_bytes).hexdigest()
    changed["graphs"][0]["lineages"] = {
        "key": f"idtrack/{GRAPH_FORMAT_VERSION}/sus_scrofa/{sha256}.lineages.json",
        "sha256": sha256,
        "size": len(older_bytes),
    }
    (root / changed["graphs"][0]["lineages"]["key"]).write_bytes(older_bytes)
    (root / "older_file.json").write_text(json.dumps(changed))
    registry = registry_of(settings_of(root, manifest_key="older_file.json"))
    loaded = registry.graphs["sus_scrofa"]
    with pytest.raises(DataError, match=rf"of layout {lineages.FILE_LAYOUT - 1}; this server reads layout 2.*publish"):
        lineages.read(loaded.lineages, loaded.entry)
    # A lineages file whose bytes are the manifest's but whose graph is not (the digest it records).
    other = json.loads(content)
    other["content_digest"] = "0" * 64
    other_bytes = lineages.file_bytes(other)
    path.write_bytes(other_bytes)
    changed = json.loads(manifest_bytes(manifest))
    sha256 = hashlib.sha256(other_bytes).hexdigest()
    changed["graphs"][0]["lineages"] = {
        "key": f"idtrack/{GRAPH_FORMAT_VERSION}/sus_scrofa/{sha256}.lineages.json",
        "sha256": sha256,
        "size": len(other_bytes),
    }
    (root / changed["graphs"][0]["lineages"]["key"]).write_bytes(other_bytes)
    (root / "changed.json").write_text(json.dumps(changed))
    registry = registry_of(settings_of(root, manifest_key="changed.json"))
    loaded = registry.graphs["sus_scrofa"]
    with pytest.raises(DataError, match=r"is not the lineages file of the manifest's graph.*publish the graphs again"):
        lineages.read(loaded.lineages, loaded.entry)


def test_a_graph_that_is_not_the_manifests(tmp_path: Path) -> None:
    """The file's bytes match, but the graph inside is not what the manifest says (digest, snapshot): refused."""
    root, manifest = published(tmp_path)
    for field, value in (("content_digest", "0" * 64), ("snapshot_release", 114)):
        changed = json.loads(manifest_bytes(manifest))
        changed["graphs"][0][field] = value
        (root / "changed.json").write_text(json.dumps(changed))
        with pytest.raises(DataError, match="is not the graph the manifest names"):
            registry_of(settings_of(root, manifest_key="changed.json"))


def test_check_data_command_refuses_a_damaged_file(tmp_path: Path) -> None:
    """``idtrack-web check-data`` (what ``serve`` does before forking) exits 2 with the reason, and 0 when sound."""
    root, manifest = published(tmp_path)
    environment = {
        **{k: v for k, v in os.environ.items() if not k.startswith("IDTRACK_WEB_")},
        "IDTRACK_WEB_SOURCE": "directory",
        "IDTRACK_WEB_DIRECTORY": str(root),
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    command = [sys.executable, "-m", "idtrack_web_api.cli", "check-data"]
    sound = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=300, check=False)
    assert sound.returncode == 0, sound.stderr
    assert json.loads(sound.stdout)["graphs"]["sus_scrofa"]["file"]["sha256"] == manifest.graphs[0].file.sha256
    # The log opens with which build it is.
    assert f"The IDTrack web app {__version__}, its commit not known" in sound.stderr.splitlines()[0]
    stated = {**environment, "IDTRACK_WEB_COMMIT": "0" * 40, "IDTRACK_WEB_ORGANISMS": "homo_sapiens"}
    other = subprocess.run(command, env=stated, capture_output=True, text=True, timeout=300, check=False)
    assert f"The IDTrack web app {__version__}, built from commit {'0' * 40}." in other.stderr.splitlines()[0]
    path = root / manifest.graphs[0].file.key
    content = bytearray(path.read_bytes())
    content[100] ^= 0xFF
    path.write_bytes(bytes(content))
    damaged = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=300, check=False)
    assert damaged.returncode == 2
    assert "the SHA-256 of" in damaged.stderr
    for serve in ([sys.executable, "-m", "idtrack_web_api.cli", "serve"],):
        refused = subprocess.run(serve, env=environment, capture_output=True, text=True, timeout=300, check=False)
        assert refused.returncode == 2
        assert "the SHA-256 of" in refused.stderr


# ------------------------------------------------------------------------------------------------------------------
# Publishing to a folder


def test_publish_directory(tmp_path: Path) -> None:
    target = DirectoryTarget(tmp_path / "store")
    manifest, done = publish([CUT_GRAPH], target)
    key = manifest.graphs[0].file.key
    assert done[key] == "copied"
    assert done[manifest.graphs[0].lineages.key] == "written"
    again, done = publish([CUT_GRAPH], target)
    assert done[key] == "kept"
    # The same graph gives the same lineages file.
    assert done[manifest.graphs[0].lineages.key] == "kept"
    assert again.graphs == manifest.graphs
    # A content key that holds other bytes is never replaced.
    (tmp_path / "store" / key).write_bytes(b"other")
    with pytest.raises(DataError, match="never replaced"):
        publish([CUT_GRAPH], target)
    # Links (development): the store refers to the source file.
    linked, done = publish([CUT_GRAPH], DirectoryTarget(tmp_path / "linked", link=True))
    path = tmp_path / "linked" / linked.graphs[0].file.key
    assert path.is_symlink() and path.resolve() == CUT_GRAPH.resolve()
    # The lineages file, computed by the publisher, is a file of the store, never a link.
    assert not (tmp_path / "linked" / linked.graphs[0].lineages.key).is_symlink()
    assert done[linked.graphs[0].file.key] == "linked"


def test_publish_refuses_what_is_not_a_graph(tmp_path: Path) -> None:
    junk = tmp_path / "junk.npz"
    junk.write_bytes(b"not a graph")
    with pytest.raises(DataError, match="not a graph this IDTrack reads"):
        publish([junk], DirectoryTarget(tmp_path / "store"))
    copy = tmp_path / "copy.npz"
    shutil.copyfile(CUT_GRAPH, copy)
    with pytest.raises(DataError, match="one organism"):
        publish([CUT_GRAPH, copy], DirectoryTarget(tmp_path / "store"))
    assert not (tmp_path / "store").exists()


def test_graph_entry() -> None:
    entry, content, crosswalk_content = graph_entry(CUT_GRAPH)
    assert entry.crosswalks is None
    assert crosswalk_content is None
    assert entry.organism == "sus_scrofa"
    assert entry.lineages.size == len(content)
    assert json.loads(content)["content_digest"] == entry.content_digest
    assert entry.snapshot_release == 116


# ------------------------------------------------------------------------------------------------------------------
# A bucket, through a local S3-compatible server (moto)


@pytest.fixture(scope="module")
def s3_endpoint() -> Iterator[str]:
    from moto.server import ThreadedMotoServer

    server = ThreadedMotoServer(ip_address="127.0.0.1", port=0, verbose=False)
    server.start()
    host, port = server.get_host_and_port()
    try:
        yield f"http://{host}:{port}"
    finally:
        server.stop()


def bucket(endpoint: str, name: str) -> Any:
    """Make a bucket (in the local server's default region) and return a client that signs as R2 does (``auto``)."""
    s3_client(endpoint, "us-east-1", **ACCESS).create_bucket(Bucket=name)
    return s3_client(endpoint, "auto", **ACCESS)


def test_s3_publish_fetch_and_verify(s3_endpoint: str, tmp_path: Path) -> None:
    client = bucket(s3_endpoint, "graphs-a")
    manifest, done = publish([CUT_GRAPH], S3Target(client, "graphs-a", s3_endpoint))
    key = manifest.graphs[0].file.key
    assert done[key] == "uploaded"
    head = client.head_object(Bucket="graphs-a", Key=key)
    assert head["ContentLength"] == manifest.graphs[0].file.size
    assert head["Metadata"]["sha256"] == manifest.graphs[0].file.sha256
    lineages_key = manifest.graphs[0].lineages.key
    assert done[lineages_key] == "uploaded"
    assert client.head_object(Bucket="graphs-a", Key=lineages_key)["Metadata"]["sha256"] == (
        manifest.graphs[0].lineages.sha256
    )
    kept = publish([CUT_GRAPH], S3Target(client, "graphs-a", s3_endpoint))[1]
    assert kept[key] == kept[lineages_key] == "kept"
    keys = {o["Key"] for o in client.list_objects_v2(Bucket="graphs-a")["Contents"]}
    assert key in keys and lineages_key in keys and default_manifest_key() in keys
    assert any(k.startswith(f"idtrack/{GRAPH_FORMAT_VERSION}/manifests/") for k in keys)

    cache = tmp_path / "cache"
    store = S3Store(client, "graphs-a", cache, s3_endpoint)
    data = prepare(store, default_manifest_key(), ())
    path = data.files["sus_scrofa"]
    assert path == cache / key
    assert data.lineages["sus_scrofa"] == cache / lineages_key
    assert file_digest(path) == (manifest.graphs[0].file.sha256, manifest.graphs[0].file.size)
    assert not [p for p in path.parent.iterdir() if ".part-" in p.name]

    # The served app over the bucket, through the server's own configuration.
    settings = replace(
        settings_of(tmp_path),
        source="s3",
        directory=None,
        s3_endpoint=s3_endpoint,
        s3_bucket="graphs-a",
        s3_access_key_id=ACCESS["access_key_id"],
        s3_secret_access_key=ACCESS["secret_access_key"],
        cache_dir=tmp_path / "cache2",
    )
    registry = registry_of(settings)
    assert registry.graphs["sus_scrofa"].path == tmp_path / "cache2" / key

    # A damaged cached copy is fetched again.
    content = bytearray(path.read_bytes())
    content[10] ^= 0x01
    path.write_bytes(bytes(content))
    again = prepare(store, default_manifest_key(), ())
    assert file_digest(again.files["sus_scrofa"])[0] == manifest.graphs[0].file.sha256


def test_s3_refuses_a_damaged_object(s3_endpoint: str, tmp_path: Path) -> None:
    client = bucket(s3_endpoint, "graphs-b")
    manifest, _ = publish([CUT_GRAPH], S3Target(client, "graphs-b", s3_endpoint))
    key = manifest.graphs[0].file.key
    content = bytearray(CUT_GRAPH.read_bytes())
    content[1000] ^= 0x01
    client.put_object(Bucket="graphs-b", Key=key, Body=bytes(content))  # replaced behind the publisher's back
    store = S3Store(client, "graphs-b", tmp_path / "cache", s3_endpoint)
    with pytest.raises(DataError, match="SHA-256"):
        prepare(store, default_manifest_key(), ())
    # Nothing unverified is left in the cache.
    folder = tmp_path / "cache" / Path(key).parent
    assert not any(folder.iterdir())
    # A publisher never replaces a content key that holds another object.
    with pytest.raises(DataError, match="never replaced"):
        publish([CUT_GRAPH], S3Target(client, "graphs-b", s3_endpoint))


class AwayClient:
    """A bucket's client whose bucket stops answering: from then on every call fails with the error given."""

    def __init__(self, client: Any) -> None:
        self.client = client
        self.error: Exception | None = None

    def get_object(self, **asked: str) -> Any:
        """Answer as the bucket does, or not."""
        if self.error is not None:
            raise self.error
        return self.client.get_object(**asked)


def answered(status: int, code: str) -> Exception:
    """An answer of the bucket that is an error."""
    from botocore.exceptions import ClientError

    response: Any = {"Error": {"Code": code, "Message": "."}, "ResponseMetadata": {"HTTPStatusCode": status}}
    return ClientError(response, "GetObject")


def test_a_server_starts_without_its_bucket(
    s3_endpoint: str, tmp_path: Path, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    """From the files an earlier start verified, where the bucket does not answer; never where it refuses, where one of
    them is damaged, or where none are kept."""
    from botocore.exceptions import EndpointConnectionError, ReadTimeoutError

    client = AwayClient(bucket(s3_endpoint, "graphs-d"))
    publish([CUT_GRAPH], S3Target(client.client, "graphs-d", s3_endpoint))
    store = S3Store(client, "graphs-d", tmp_path / "cache", s3_endpoint)  # type: ignore[arg-type]
    key = default_manifest_key()
    away = [
        EndpointConnectionError(endpoint_url=s3_endpoint),
        ReadTimeoutError(endpoint_url=s3_endpoint),
        answered(503, "SlowDown"),
    ]
    client.error = away[0]
    with pytest.raises(StoreUnreachableError, match="EndpointConnectionError"):
        prepare(store, key, ())
    client.error = None
    whole = prepare(store, key, ())
    assert not whole.from_cache
    for error in away:
        client.error = error
        caplog.clear()
        assert prepare(store, key, ()) == replace(whole, from_cache=True)
        assert "starts from the files it verified at an earlier start" in caplog.text
    for error in (answered(403, "AccessDenied"), answered(404, "NoSuchKey")):
        client.error = error
        with pytest.raises(DataError, match=r"AccessDenied|NoSuchKey"):
            prepare(store, key, ())
    client.error = away[0]
    whole.files["sus_scrofa"].write_bytes(b"damaged")
    with pytest.raises(DataError, match="cannot stand in for it"):
        prepare(store, key, ())
    # A bucket nobody listens at, by the client the server makes (its waits between attempts left out).
    monkeypatch.setattr("time.sleep", lambda _: None)
    nowhere = s3_client("http://127.0.0.1:9", "auto", **ACCESS)
    with pytest.raises(StoreUnreachableError):
        prepare(S3Store(nowhere, "graphs-d", tmp_path / "none", "http://127.0.0.1:9"), key, ())


def test_a_newer_release_that_cannot_be_fetched_does_not_stop_a_start(s3_endpoint: str, tmp_path: Path) -> None:
    """The bucket gives the new manifest and is then gone: the server starts from the release it had."""
    from botocore.exceptions import EndpointConnectionError

    client = bucket(s3_endpoint, "graphs-e")
    publish([CUT_GRAPH], S3Target(client, "graphs-e", s3_endpoint))
    key = default_manifest_key()
    before = prepare(S3Store(client, "graphs-e", tmp_path / "cache", s3_endpoint), key, ())
    newer = json.loads(before.manifest.model_dump_json())
    newer["graphs"][0]["file"]["sha256"] = "0" * 64
    newer["graphs"][0]["file"]["key"] = newer["graphs"][0]["file"]["key"].replace(
        before.manifest.graphs[0].file.sha256, "0" * 64
    )

    class HalfAway(AwayClient):
        def get_object(self, **asked: str) -> Any:
            if asked["Key"] != key:
                raise EndpointConnectionError(endpoint_url=s3_endpoint)
            return {"Body": io.BytesIO(json.dumps(newer).encode())}

    half: Any = HalfAway(client)
    assert prepare(S3Store(half, "graphs-e", tmp_path / "cache", s3_endpoint), key, ()) == replace(
        before, from_cache=True
    )


def test_a_cache_folder_that_cannot_be_written_is_said(
    s3_endpoint: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """A full disk names the folder, what was to be written and what is free, and no traceback; a manifest that cannot
    be kept stops nothing."""
    client = bucket(s3_endpoint, "graphs-f")
    manifest, _ = publish([CUT_GRAPH], S3Target(client, "graphs-f", s3_endpoint))
    cache = tmp_path / "cache"
    store = S3Store(client, "graphs-f", cache, s3_endpoint)
    full = OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))

    def nothing_fits(_temporary: Path, _path: Path) -> None:
        raise full

    monkeypatch.setattr("idtrack_web_api.data.move_into_place", nothing_fits)
    size = manifest.graphs[0].file.size
    said = rf"folder {cache}: No space left on device \({size} bytes are needed, \d+ are free\)\."
    with pytest.raises(DataError, match=said):
        prepare(store, default_manifest_key(), ())
    monkeypatch.undo()
    prepare(store, default_manifest_key(), ())
    monkeypatch.setattr("idtrack_web_api.data.move_into_place", nothing_fits)
    assert not prepare(store, default_manifest_key(), ()).from_cache
    assert "The manifest cannot be kept" in caplog.text


def test_s3_errors_say_what(s3_endpoint: str, tmp_path: Path) -> None:
    client = s3_client(s3_endpoint, "auto", **ACCESS)
    store = S3Store(client, "no-such-bucket", tmp_path, s3_endpoint)
    with pytest.raises(DataError, match="NoSuchBucket"):
        prepare(store, default_manifest_key(), ())
    client = bucket(s3_endpoint, "graphs-c")
    with pytest.raises(DataError, match="NoSuchKey"):
        prepare(S3Store(client, "graphs-c", tmp_path, s3_endpoint), default_manifest_key(), ())
