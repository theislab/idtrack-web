"""The crosswalk files of a release: IDTrack's manifest of them, checked when publishing and stored beside the graph.

A release of IDTrack attaches crosswalks as files beside its graphs, written by ``tools/make_crosswalks.py`` of
IDTrack's repository: per organism ``crosswalk_<organism>_<A>_<B>[_all_ids].<tsv|parquet>`` (the table of what became
of the gene ids of release ``A`` at release ``B``) and ``crosswalk_<organism>_manifest.json``, which gives the graph
they were made from (organism, releases, format, content digest), the IDTrack version, and per file its pair, rows,
bytes and SHA-256.

``idtrack-web publish --crosswalks <folder>`` reads the organism's manifest in the folder, checks that it is of the
graph being published and of the IDTrack that built it, and checks every file it lists against the manifest's bytes
and SHA-256: the store offers no file whose bytes were not checked. It then stores the manifest's bytes as they are,
named by their content, beside the graph (``idtrack/<format>/<organism>/<sha256>.crosswalks.json``). The files
themselves are not stored: they are served where the release publishes them, beside the graph files
(``IDTRACK_WEB_GRAPHS_URL``). At start the server reads the stored manifest of each graph, verified as the lineages
file is, and ``/version`` lists its files.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from idtrack_web_api.data import DataError, file_digest

if TYPE_CHECKING:
    from pathlib import Path

    from idtrack_web_api.adapter import Graph

log = logging.getLogger(__name__)

#: The largest crosswalk manifest read (human's, every consecutive pair and the pinned pairs in two formats, is about
#: 70 kB).
MANIFEST_MAX_BYTES = 1_048_576
_SHA256 = r"^[0-9a-f]{64}$"
_STRICT = ConfigDict(extra="forbid", strict=True, frozen=True)


def manifest_name(organism: str) -> str:
    """Return the name IDTrack gives an organism's crosswalk manifest.

    Args:
        organism: The organism (Ensembl production name).

    Returns:
        str: ``crosswalk_<organism>_manifest.json``.
    """
    return f"crosswalk_{organism}_manifest.json"


class CrosswalkGraph(BaseModel):
    """The graph the crosswalks were made from, as IDTrack's manifest of them names it."""

    model_config = _STRICT
    organism: str = Field(..., pattern=r"^[a-z][a-z0-9_]*$", description="The organism (Ensembl production name).")
    first_release: int = Field(..., gt=0, description="The graph's first Ensembl release.")
    snapshot_release: int = Field(..., gt=0, description="The graph's last Ensembl release.")
    format: int = Field(..., gt=0, description="The graph's file format.")
    digest: str = Field(..., pattern=_SHA256, description="The graph's content digest.")


class CrosswalkFile(BaseModel):
    """One crosswalk file, as IDTrack's manifest of them lists it."""

    model_config = _STRICT
    file: str = Field(..., description="The file's name: `crosswalk_<organism>_<A>_<B>[_all_ids].<format>`.")
    from_release: int = Field(..., gt=0, description="The earlier release `A`, whose gene IDs the table holds.")
    to_release: int = Field(..., gt=0, description="The later release `B`, at which each is answered.")
    all_ids: bool = Field(
        ...,
        description="`true`: every gene ID of `A`; `false`: the gene IDs of `A` that are not active at `B`.",
    )
    format: Literal["tsv", "parquet"] = Field(..., description="The file's format.")
    rows: int = Field(..., ge=0, description="The table's rows.")
    bytes: int = Field(..., gt=0, description="The file's size in bytes.")
    sha256: str = Field(..., pattern=_SHA256, description="The SHA-256 of the file's bytes.")
    table_sha256: str = Field(
        ...,
        pattern=_SHA256,
        description="The SHA-256 of the table alone (its rows as TSV, without the comment lines that hold the time).",
    )
    classes: dict[str, int] = Field(..., description="The rows of each class.")
    seconds: float = Field(..., ge=0, description="The seconds the crosswalk took.")


class CrosswalkManifest(BaseModel):
    """IDTrack's manifest of an organism's crosswalk files (``crosswalk_<organism>_manifest.json``)."""

    model_config = _STRICT
    graph: CrosswalkGraph = Field(..., description="The graph the crosswalks were made from.")
    idtrack: str = Field(..., description="The IDTrack version that made them.")
    files: tuple[CrosswalkFile, ...] = Field(..., description="The files, in the order they were written.")
    seconds: float = Field(..., ge=0, description="The seconds of the whole run.")
    peak_memory_mb: float = Field(..., ge=0, description="The peak memory of the run, in MB.")

    @model_validator(mode="after")
    def _named(self) -> CrosswalkManifest:
        """Each file is named as IDTrack names it from its fields, once; its pair lies in the graph's releases."""
        names = [f.file for f in self.files]
        if len(set(names)) != len(names):
            msg = f"a file is listed twice: {sorted(names)}"
            raise ValueError(msg)
        span = range(self.graph.first_release, self.graph.snapshot_release + 1)
        for f in self.files:
            expected = (
                f"crosswalk_{self.graph.organism}_{f.from_release}_{f.to_release}"
                f"{'_all_ids' if f.all_ids else ''}.{f.format}"
            )
            if f.file != expected:
                msg = f"the file {f.file!r} is named {expected!r} by its fields"
                raise ValueError(msg)
            if f.from_release not in span or f.to_release not in span:
                msg = f"the pair of {f.file} lies outside the graph's releases {span.start} to {span.stop - 1}"
                raise ValueError(msg)
        return self


def parse(content: bytes, where: str) -> CrosswalkManifest:
    """Read the bytes of a crosswalk manifest, refusing anything that is not one.

    Args:
        content: The bytes.
        where: Where they were read (for messages).

    Returns:
        CrosswalkManifest: The manifest.

    Raises:
        DataError: If it is not one.
    """
    if len(content) > MANIFEST_MAX_BYTES:
        msg = f"The crosswalk manifest {where} is {len(content)} bytes; one is at most {MANIFEST_MAX_BYTES}."
        raise DataError(msg)
    try:
        return CrosswalkManifest.model_validate_json(content, strict=True)
    except ValidationError as error:
        msg = f"The crosswalk manifest {where} is not a crosswalk manifest of IDTrack: {error}"
        raise DataError(msg) from None


def check_graph(manifest: CrosswalkManifest, graph: Graph, where: str) -> None:
    """Check that a crosswalk manifest is of a graph and of the IDTrack that built it.

    Args:
        manifest: The crosswalk manifest.
        graph: The loaded graph.
        where: Where the manifest was read (for messages).

    Raises:
        DataError: If its organism, releases, format or content digest are not the graph's, or the IDTrack version
            that made the files is not the one that built the graph (or the graph records none).
    """
    identity = graph.identity()
    releases = graph.releases()
    found = manifest.graph.model_dump()
    expected = {
        "organism": identity.organism,
        "first_release": int(releases[0]),
        "snapshot_release": identity.snapshot_release,
        "format": identity.format_version,
        "digest": identity.content_digest,
    }
    if found != expected:
        differing = {k: (found[k], expected[k]) for k in found if found[k] != expected[k]}
        msg = (
            f"The crosswalk manifest {where} is not of the graph published: {differing} (manifest, graph). Make the "
            "crosswalks from this graph file (IDTrack's tools/make_crosswalks.py)."
        )
        raise DataError(msg)
    if manifest.idtrack != identity.package_version:
        msg = (
            f"The crosswalk manifest {where} was made by IDTrack {manifest.idtrack}; the graph was built by IDTrack "
            f"{identity.package_version}. Make the crosswalks with the IDTrack that built the graph."
        )
        raise DataError(msg)


def from_folder(folder: Path, graph: Graph) -> bytes | None:
    """Read and check an organism's crosswalk manifest in a folder of a release's crosswalks, and the files it lists.

    Args:
        folder: The folder (``idtrack-web publish --crosswalks``).
        graph: The loaded graph being published.

    Returns:
        bytes | None: The manifest's bytes, to be stored as they are; ``None`` where the folder holds no manifest of
        the organism.

    Raises:
        DataError: If the manifest is not one, is not of the graph, or a file it lists is absent from the folder or
            not the bytes it names.
    """
    organism = graph.identity().organism
    path = folder / manifest_name(organism)
    if not path.is_file():
        log.info("%s: %s holds no %s; published without crosswalks.", organism, folder, path.name)
        return None
    content = path.read_bytes()
    manifest = parse(content, str(path))
    check_graph(manifest, graph, str(path))
    for listed in manifest.files:
        file = folder / listed.file
        if not file.is_file():
            msg = (
                f"The crosswalk manifest {path} lists {listed.file}, which is not in {folder}: the store offers only "
                "files whose bytes were checked. Put every file the manifest lists in the folder."
            )
            raise DataError(msg)
        sha256, size = file_digest(file)
        if (sha256, size) != (listed.sha256, listed.bytes):
            msg = (
                f"{file} has {size} bytes and SHA-256 {sha256}; its manifest {path.name} says {listed.bytes} and "
                f"{listed.sha256}. Make the crosswalks again, or copy the files whole."
            )
            raise DataError(msg)
    log.info("%s: %s and its %d files checked.", organism, path.name, len(manifest.files))
    return content


def read(path: Path, graph: Graph, key: str) -> CrosswalkManifest:
    """Read a verified crosswalk manifest from the store and check that it is of the loaded graph.

    Args:
        path: The file (its size and SHA-256 verified against the app's manifest).
        graph: The loaded graph.
        key: Its key in the store (for messages).

    Returns:
        CrosswalkManifest: The manifest.

    Raises:
        DataError: If it is not a crosswalk manifest of IDTrack, or not of the graph.
    """
    try:
        content = path.read_bytes()
    except OSError as error:
        msg = f"{key}: the crosswalk manifest cannot be read ({error.strerror}); publish the graphs again."
        raise DataError(msg) from None
    try:
        manifest = parse(content, key)
        check_graph(manifest, graph, key)
    except DataError as error:
        msg = f"{error} Publish the graphs again with `idtrack-web publish --crosswalks` (SETUP.md, section 7)."
        raise DataError(msg) from None
    return manifest


def listing(manifest: CrosswalkManifest, graphs_url: str | None) -> list[dict[str, object]]:
    """Return the files of a crosswalk manifest as ``/organisms/{organism}/crosswalks`` gives them.

    Args:
        manifest: The crosswalk manifest.
        graphs_url: The folder where the release's files are published (``IDTRACK_WEB_GRAPHS_URL``), or ``None``.

    Returns:
        list[dict[str, object]]: Per file its name, pair, ``all_ids``, format, rows, bytes, SHA-256 and address.
    """
    return [
        {
            "file": f.file,
            "from_release": f.from_release,
            "to_release": f.to_release,
            "all_ids": f.all_ids,
            "format": f.format,
            "rows": f.rows,
            "bytes": f.bytes,
            "sha256": f.sha256,
            "download": None if graphs_url is None else graphs_url + f.file,
        }
        for f in manifest.files
    ]


__all__ = [
    "CrosswalkFile",
    "CrosswalkGraph",
    "CrosswalkManifest",
    "check_graph",
    "from_folder",
    "listing",
    "manifest_name",
    "parse",
    "read",
]
