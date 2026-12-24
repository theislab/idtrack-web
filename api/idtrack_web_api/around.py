"""What lies around genes: the events that join each to other genes, and the other genes that have had its names.

A drawing of an answer holds the genes of the answer. What it can open further is known only from the graph: at which
releases Ensembl's record joins a gene of the drawing to one that is not in it, and which other genes have carried a
name written over a line. ``GET .../genes-around`` reads both for the genes of a drawing at once, with the life of each
(:py:mod:`idtrack_web_api.lives`), so that a press on the drawing asks one question and its answer says already what the
genes it adds can open in their turn.

It applies no rule of IDTrack's and chooses no gene: an event is one the graph stores (``TheGraph.gene_events``), and a
name's genes are those ``GET .../genes-named`` gives (:py:mod:`idtrack_web_api.names`).
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from idtrack import ids as _ids

from idtrack_web_api import lives, names

if TYPE_CHECKING:
    from collections.abc import Iterable

    from idtrack.graph import TheGraph

#: The most genes asked about at once: more than any drawing of the site holds.
GENES_MOST = 60
#: The most genes listed for one name; ``total`` counts them all.
NAMED_LISTED = 60
#: The most links a name may have in the graph for its genes to be told. A name of more is that of a family with
#: hundreds of genes (``U6``, ``5S_rRNA``), whose look-up takes a second where any other takes a few milliseconds.
NAME_LINKS = 600


def around(graph: TheGraph, genes: Iterable[str], name: str | None, identifier: str | None) -> dict[str, Any]:
    """Return the lives of several genes, the events that join each to other genes, and their names' other genes.

    Args:
        graph: The graph.
        genes: Ensembl gene IDs without version, each once.
        name: A name whose releases on each gene are wanted too (``asked`` and ``synonym`` of its life), besides the
            genes' own symbols; ``None``: none.
        identifier: The identifier of an answer as the graph has it (``ConversionResult.graph_id``), or an Ensembl ID
            without its version: ``asked`` and ``synonym`` of each life are then those of the answer's own lives
            (:py:func:`idtrack_web_api.lives.asked_releases`), which count what a gene's transcripts and translations
            carry too, and not those of ``name``. One the graph does not hold stands for no gene. ``None``: none.

    Returns:
        dict[str, Any]: ``genes`` and ``names``, as :py:class:`idtrack_web_api.schemas.GenesAroundResponse` describes
        them.
    """
    called: dict[str, dict[str, Any]] = {}

    def call(gene: str) -> dict[str, Any]:
        if gene not in called:
            called[gene] = {"gene": gene, "symbol": lives.last_symbol(graph, gene)}
        return called[gene]

    if identifier is not None:
        held = lives.asked_releases(graph, identifier, identifier)
    else:
        held = {} if name is None else lives.named_releases(graph, _matches(graph, name) or [])
    found: list[dict[str, Any]] = []
    texts = dict.fromkeys([] if name is None else [name])  # an ordered set
    for gene in genes:
        life = lives.life_of(graph, gene, held.get(gene, lives.NEVER))
        texts.update(dict.fromkeys(symbol["name"] for symbol in life["names"]))
        events = [
            {
                "old_release": old,
                "new_release": new,
                "before": [call(other) for other in sorted(before)],
                "after": [call(other) for other in sorted(after)],
            }
            for (old, new), (before, after) in sorted(events_of(graph, gene).items())
        ]
        found.append({"life": life, "events": events})
    given: list[dict[str, Any]] = []
    for text in texts:
        matches = _matches(graph, text)
        if matches is None:
            given.append({"name": text, "genes": [], "total": None})
            continue
        having = lives.by_first_release(lives.named_releases(graph, matches))
        given.append({"name": text, "genes": [call(gene) for gene in having[:NAMED_LISTED]], "total": len(having)})
    return {"genes": found, "names": given}


def events_of(graph: TheGraph, gene: str) -> dict[tuple[int, int], tuple[set[str], set[str]]]:
    """Return the events of Ensembl's gene history that join a gene to other genes, by the two releases of each.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID without version.

    Returns:
        dict[tuple[int, int], tuple[set[str], set[str]]]: By the last release before the event and the first after it:
        the gene IDs that passed into the gene there, and those it passed to.
    """
    events: dict[tuple[int, int], tuple[set[str], set[str]]] = {}
    for version in graph.versions_of(gene):
        if graph.node_type(version) != _ids.GENE:
            continue
        for side, reverse in enumerate((True, False)):
            for event in graph.gene_events(version, reverse=reverse):
                other = graph.base_id(event.old if reverse else event.new)
                if other != gene:
                    at = (int(event.old_release), int(event.new_release))
                    events.setdefault(at, (set(), set()))[side].add(other)
    return events


def _matches(graph: TheGraph, name: str) -> list[dict[str, Any]] | None:
    """Return the matches of a name, each its ``to_dict()``; ``None``: it has too many links (:py:data:`NAME_LINKS`)."""
    nodes = (name, f"{_ids.SYNONYM_PREFIX}{name}")
    if sum(len(graph.xref_edges(node)) for node in nodes if node in graph.nodes) > NAME_LINKS:
        return None
    return [match.to_dict() for match in names.genes_named(graph, name)]


__all__ = ["GENES_MOST", "NAMED_LISTED", "NAME_LINKS", "around", "events_of"]
