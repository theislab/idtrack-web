"""``GET /api/v1/organisms/{organism}/history``: Ensembl's stable id history of genes in a graph, counted once.

The counts are read from IDTrack's graph through its public interface (:py:meth:`idtrack_web_api.adapter.Graph.
history_counts`): plain facts of Ensembl's history (an id created, a version followed by another version or by another
id, kept, retired), never IDTrack's classification of an event, which is a property of a path (a split or a merge is a
``PathStep.reason`` of a conversion). They are a function of the graph's content alone, and counting the human graph
takes about 25 s: so they are recorded, one file per organism (``history_data/<organism>.json``, written by
``scripts/make_history.py``), with the content digest of the graph they were counted on. A graph of that digest is
answered from its file; any other is counted in the master, before the workers are forked. ``tests/test_real.py`` counts
the real graphs again and compares.
"""

from __future__ import annotations

import json
import logging
import time
from importlib import resources
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from idtrack_web_api.graphs import LoadedGraph

log = logging.getLogger(__name__)

#: The recorded counts, one file per organism.
DATA = resources.files("idtrack_web_api") / "history_data"


def count(graph: LoadedGraph) -> dict[str, Any]:
    """Count a graph's history.

    Args:
        graph: The graph.

    Returns:
        dict[str, Any]: The body of ``/organisms/{organism}/history``, as
        :py:class:`idtrack_web_api.schemas.HistoryResponse` describes it: also what ``history_data`` records.
    """
    start = time.monotonic()
    counts = graph.graph.history_counts()
    seconds = time.monotonic() - start
    log.info("%s: history counted in %.1f s.", graph.organism, seconds)
    return {
        "organism": graph.organism,
        "content_digest": graph.graph.identity().content_digest,
        **counts,
        "compute_seconds": round(seconds, 3),
    }


def recorded(organism: str) -> dict[str, Any] | None:
    """Return the counts recorded for an organism's graph.

    Args:
        organism: The organism.

    Returns:
        dict[str, Any] | None: What :py:func:`count` returned for the graph it names (``None``: no graph of the
        organism was counted).
    """
    file = DATA / f"{organism}.json"
    if not file.is_file():
        return None
    counts: dict[str, Any] = json.loads(file.read_text(encoding="utf-8"))
    return counts


def compute(graph: LoadedGraph) -> dict[str, Any]:
    """Return the body of ``/organisms/{organism}/history`` for one graph: its recorded counts, or counted now.

    Args:
        graph: The graph.

    Returns:
        dict[str, Any]: As :py:func:`count` returns it.
    """
    counts = recorded(graph.organism)
    digest = graph.graph.identity().content_digest
    if counts is not None and digest is not None and counts["content_digest"] == digest:
        return counts
    log.info("%s: no recorded history of this graph; it is counted now (scripts/make_history.py records it).",
             graph.organism)  # fmt: skip
    return count(graph)
