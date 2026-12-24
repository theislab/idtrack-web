"""The loaded graphs of a server: one per organism, loaded once, checked against the manifest.

The graphs are loaded before the worker processes are forked (``preload_app``), so every worker starts with them; a
worker never loads a graph itself.
"""

from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from idtrack_web_api import crosswalks as crosswalk_files
from idtrack_web_api.adapter import FORMAT_VERSION, Graph, GraphLoadError, organism_of
from idtrack_web_api.data import DataError, ManifestFile, ManifestGraph, VerifiedData
from idtrack_web_api.names import synonyms_until

if TYPE_CHECKING:
    from pathlib import Path

    from idtrack_web_api.crosswalks import CrosswalkManifest

log = logging.getLogger(__name__)


#: A version as a build record writes one (PEP 440's public forms IDTrack's builds give).
_VERSION = re.compile(r"^[0-9]+(\.[0-9]+)*([a-z]+[0-9]+)?(\.post[0-9]+)?(\.dev[0-9]+)?(\+[A-Za-z0-9.]+)?$")


def package_version(recorded: str | None) -> dict[str, str | None]:
    """Return a build record's IDTrack version as a version, or its text where the record holds no version.

    Every answer that states what built a graph (``/version``, ``/organisms``, ``/organisms/{organism}``) gives this
    one pair.

    Args:
        recorded: The record's ``package_version``.

    Returns:
        dict[str, str | None]: ``package_version`` (a version or ``None``) and ``package_version_note`` (the record's
        text where it is no version, else ``None``).
    """
    if recorded is None or _VERSION.match(recorded):
        return {"package_version": recorded, "package_version_note": None}
    return {"package_version": None, "package_version_note": recorded}


@dataclass(frozen=True)
class LoadedGraph:
    """One organism's graph, as the server holds it.

    Attributes:
        organism: The organism.
        graph: The graph (the IDTrack calls on it: :py:class:`idtrack_web_api.adapter.Graph`).
        entry: The manifest's entry of the graph.
        path: The verified local file it was loaded from.
        lineages: The verified local file of the lineages of its gene ids (:py:mod:`idtrack_web_api.lineages`).
        description: IDTrack's description of the graph (``to_dict()``), its build's version as
            :py:func:`package_version` gives it.
        load_seconds: How long the load took.
        crosswalks: IDTrack's manifest of the graph's crosswalk files, checked against the graph; ``None`` for a graph
            published without them.
    """

    organism: str
    graph: Graph
    entry: ManifestGraph
    path: Path
    lineages: Path
    description: dict[str, Any]
    load_seconds: float
    crosswalks: CrosswalkManifest | None = None


@dataclass(frozen=True)
class Registry:
    """Every loaded graph, and what they were read from.

    Attributes:
        graphs: Organism to its graph, in the manifest's order.
        manifest_file: The manifest's key, SHA-256 and size.
        from_cache: Whether the store did not answer at the start (:py:func:`idtrack_web_api.data.prepare`).
    """

    graphs: dict[str, LoadedGraph]
    manifest_file: ManifestFile
    from_cache: bool = False

    def get(self, name: str) -> LoadedGraph | None:
        """Return the graph of an organism by any name IDTrack resolves offline (``sus_scrofa``, ``pig``).

        Args:
            name: The name.

        Returns:
            LoadedGraph | None: The graph; ``None`` if the name means no loaded organism.
        """
        organism = organism_of(name)
        return None if organism is None else self.graphs.get(organism)


def load_graph(
    path: Path,
    lineages: Path,
    entry: ManifestGraph,
    budget_states: int | None = None,
    budget_seconds: float | None = None,
    cache_entries: int | None = None,
    crosswalks: Path | None = None,
) -> LoadedGraph:
    """Load one verified graph file and check that it is the graph the manifest names, and its crosswalks of it.

    Args:
        path: The verified file.
        lineages: The verified lineages file of the graph.
        entry: The manifest's entry.
        budget_states: The search budget of one identifier in states (``None``: IDTrack's default).
        budget_seconds: The search budget of one identifier in seconds (``None``: IDTrack's default).
        cache_entries: The bound of the graph's per-node caches (``None``: IDTrack's default).
        crosswalks: The verified crosswalk manifest of the graph, where the manifest names one.

    Returns:
        LoadedGraph: The graph.

    Raises:
        DataError: If the file is not the manifest's graph (organism, snapshot, content digest, format), or the
            crosswalk manifest is not of it.
    """
    start = time.monotonic()
    try:
        graph = Graph.load(str(path), budget_states, budget_seconds, cache_entries)
    except GraphLoadError as error:
        msg = f"{entry.file.key} cannot be loaded as a graph: {error}"
        raise DataError(msg) from None
    seconds = time.monotonic() - start
    identity = graph.identity()
    found = {
        "organism": identity.organism,
        "snapshot_release": identity.snapshot_release,
        "content_digest": identity.content_digest,
        "format_version": identity.format_version,
    }
    expected = {
        "organism": entry.organism,
        "snapshot_release": entry.snapshot_release,
        "content_digest": entry.content_digest,
        "format_version": FORMAT_VERSION,
    }
    if found != expected:
        differing = {k: (found[k], expected[k]) for k in found if found[k] != expected[k]}
        msg = f"{entry.file.key} is not the graph the manifest names: {differing} (file, manifest)."
        raise DataError(msg)
    log.info("%s: loaded in %.1f s.", identity.organism, seconds)
    listed = None
    if crosswalks is not None and entry.crosswalks is not None:
        listed = crosswalk_files.read(crosswalks, graph, entry.crosswalks.key)
        log.info("%s: %d crosswalk files listed by %s.", identity.organism, len(listed.files), entry.crosswalks.key)
    return LoadedGraph(
        organism=identity.organism,
        graph=graph,
        entry=entry,
        path=path,
        lineages=lineages,
        description=(described := graph.describe())
        | package_version(described.get("package_version"))
        | {"synonyms_until": synonyms_until(graph.api.graph)},
        load_seconds=seconds,
        crosswalks=listed,
    )


def load_registry(
    data: VerifiedData,
    budget_states: int | None = None,
    budget_seconds: float | None = None,
    cache_entries: int | None = None,
) -> Registry:
    """Load every verified graph.

    Args:
        data: The manifest and the verified files.
        budget_states: The search budget of one identifier in states.
        budget_seconds: The search budget of one identifier in seconds.
        cache_entries: The bound of each graph's per-node caches (``None``: IDTrack's default).

    Returns:
        Registry: The graphs.
    """
    graphs = {
        organism: load_graph(
            path,
            data.lineages[organism],
            data.manifest.graph(organism),
            budget_states,
            budget_seconds,
            cache_entries,
            data.crosswalks.get(organism),
        )
        for organism, path in data.files.items()
    }
    return Registry(graphs=graphs, manifest_file=data.manifest_file, from_cache=data.from_cache)


def resolve_organisms(names: tuple[str, ...]) -> tuple[str, ...]:
    """Return the production names of organisms given by any name IDTrack resolves offline.

    Args:
        names: The names (``IDTRACK_WEB_ORGANISMS``).

    Returns:
        tuple[str, ...]: The organisms, in the order given.

    Raises:
        DataError: If a name means no organism of IDTrack, or two names mean one organism.
    """
    organisms = []
    for name in names:
        organism = organism_of(name)
        if organism is None:
            msg = f"IDTRACK_WEB_ORGANISMS: IDTrack knows no organism {name!r}."
            raise DataError(msg)
        organisms.append(organism)
    if len(set(organisms)) != len(organisms):
        msg = f"IDTRACK_WEB_ORGANISMS names an organism twice: {list(names)}."
        raise DataError(msg)
    return tuple(organisms)
