"""What each identifier of two joined lists is to its gene, and at which releases it was that.

IDTrack's report of a join says which gene each identifier reaches, and at which release it was read. It does not say
since when an identifier has stood for that gene, which is what tells two names of one gene apart: the first list's
name was the gene's until a release, and the second list's has been since. This module reads it from the graph for the
answers of one join, and applies no rule of IDTrack's: what a text names comes from
:py:func:`idtrack_web_api.names.genes_named`, and Ensembl's own name of a gene from ``TheGraph.display_links``.

A gene is followed under every ID by which the two lists meet it: the ID at the target release, the IDs the lists'
identifiers were read at, and those the answers' records of history pass between them. So a name that was given before
the gene's ID changed is dated by the name, not by the ID.

This is not the question of :py:mod:`idtrack_web_api.had_by`, which genes had a string. Here the gene is known, and
asked is what it was called: by its authority, or by Ensembl's own display where the authority's link was missing for a
release or names another of several genes of that name.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, NamedTuple, TypedDict

from idtrack import ids as _ids
from idtrack.graph.types import ReleaseSet
from idtrack.organisms import SYMBOL_DATABASES

from idtrack_web_api import lives, names

if TYPE_CHECKING:
    from collections.abc import Iterable, Mapping

    from idtrack.graph import TheGraph
    from idtrack.results import ConversionResult, NameMatch

#: What an Ensembl ID is, by the type of its node.
_ENSEMBL_KINDS = {
    of[form]: kind
    for of in (_ids.ENSEMBL_TYPE, _ids.BASE_ENSEMBL_TYPE)
    for form, kind in (("gene", "gene_id"), ("transcript", "transcript_id"), ("translation", "protein_id"))
}
#: The part of ``match`` that says an LRG record was read: its ID is the record's, not the gene's.
_LRG = "lrg"
#: The kind of evidence whose events are those of gene IDs; the events of another kind are of transcripts or proteins.
_GENE_RECORD = "gene_record"


class Answer(NamedTuple):
    """What a join keeps of one identifier's answer.

    ``read_as`` and ``match`` as IDTrack's; ``read_at`` the releases it was read at, as a bit mask; ``genes``, for each
    gene of the answer (with version), every gene ID its evidence passes from the gene read to that one.
    """

    side: str
    identifier: str
    read_as: str
    match: str
    read_at: int
    genes: Mapping[str, frozenset[str]]


class Tenure(TypedDict):
    """What one identifier of a list is to one gene, and the runs of releases at which it is that.

    ``kind`` is a code of ``IDENTIFIER_KINDS`` (:py:mod:`idtrack_web_api.vocabulary`): what the identifier is to the
    gene at the releases it was read at.
    """

    side: str
    identifier: str
    gene: str
    kind: str
    releases: list[list[int]]


def answers_of(side: str, results: Iterable[ConversionResult]) -> list[Answer]:
    """Return what is kept of the answers of one list: one for each different identifier that has a gene.

    Args:
        side: The list, ``a`` or ``b``.
        results: IDTrack's results of its identifiers, in order.

    Returns:
        list[Answer]: The answers, in the order of the list.
    """
    kept: dict[str, Answer] = {}
    for result in results:
        if result.query_id in kept or result.graph_id is None or result.match is None or result.read_at is None:
            continue
        if result.genes:
            kept[result.query_id] = Answer(
                side=side,
                identifier=result.query_id,
                read_as=result.graph_id,
                match=result.match,
                read_at=lives.window_of(result.read_at.first, result.read_at.last),
                genes={gene: _passed(result, gene) for gene in result.genes},
            )
    return list(kept.values())


def each_identifier(graph: TheGraph, answers: Iterable[Answer]) -> list[Tenure]:
    """Return what each identifier of a join is to each gene of its answer, and at which releases.

    Args:
        graph: The graph the join was answered from.
        answers: The answers of both lists (:py:func:`answers_of`), the first list's before the second's.

    Returns:
        list[Tenure]: One for each identifier and each gene of its answer, in that order.
    """
    each = list(answers)
    known_as: dict[str, set[str]] = {}  # by gene: every ID by which the lists meet it
    for answer in each:
        for gene, passed in answer.genes.items():
            known_as.setdefault(gene, set()).update(passed)
    symbols = frozenset(SYMBOL_DATABASES.get(graph.organism or "", ()))
    read: dict[tuple[str, str, str], tuple[int, int]] = {}  # most identifiers of two lists stand in both
    told: list[Tenure] = []
    for answer in each:
        for gene in answer.genes:
            key = (answer.identifier, answer.read_as, gene)
            if key not in read:
                read[key] = _named(graph, answer, known_as[gene], symbols)
            kind, mask = _tenure_of(graph, answer, known_as[gene], *read[key])
            told.append(
                Tenure(
                    side=answer.side,
                    identifier=answer.identifier,
                    gene=gene,
                    kind=kind,
                    releases=lives.runs_of(mask),
                )
            )
    return told


def _passed(result: ConversionResult, gene: str) -> frozenset[str]:
    """Return the gene IDs, without version, that the evidence of one gene of an answer passes, that gene's too."""
    evidence = result.evidence_of(gene)
    rows = [row for row in evidence if row.votes] or evidence
    events = [event for row in rows if row.kind == _GENE_RECORD for event in row.events]
    passed = (gene, *(row.entry_gene for row in rows), *(end for event in events for end in event[:2]))
    return frozenset(one.partition(".")[0] for one in passed if one)


def _tenure_of(graph: TheGraph, answer: Answer, known: set[str], name: int, synonym: int) -> tuple[str, int]:
    """Return what an identifier is to a gene where it was read, and the releases at which it is that.

    Args:
        graph: The graph.
        answer: The identifier's answer.
        known: Every ID of the gene.
        name: The releases at which the identifier is the gene's name.
        synonym: Those at which a database records it as a synonym of the gene.
    """
    if name & answer.read_at:
        return "name", name
    if synonym & answer.read_at:
        return "synonym", synonym
    asked = lives.asked_releases(graph, answer.read_as, answer.identifier)
    held = 0
    for gene, at in asked.items():
        if gene in known:
            held |= at.held
    node = graph.node_type(answer.read_as) if answer.read_as in graph.nodes else _ids.EXTERNAL
    if _LRG in answer.match.split(":"):
        node = _ids.EXTERNAL
    return _ENSEMBL_KINDS.get(node, "identifier"), held


def _named(graph: TheGraph, answer: Answer, known: set[str], symbols: frozenset[str]) -> tuple[int, int]:
    """Return the releases at which an identifier is a gene's name, and those at which it is a synonym of the gene.

    A name counts as the list writes it; only one that no database writes so is taken in any letter case.

    Args:
        graph: The graph.
        answer: The identifier's answer.
        known: Every ID of the gene.
        symbols: The databases of the organism's name authority.
    """

    def matching(text: str, *, fold_case: bool) -> list[NameMatch]:
        return [
            match
            for match in names.genes_named(graph, text, fold_case=fold_case)
            if match.gene.partition(".")[0] in known
        ]

    matches = matching(answer.identifier, fold_case=False) or matching(answer.read_as, fold_case=True)
    displayed = {gene: graph.display_links(answer.read_as, gene) for gene in {match.gene for match in matches}}
    name = synonym = 0
    for match in matches:
        mask = ReleaseSet.of(match.releases).mask
        if match.synonym:
            synonym |= mask
        elif match.database in symbols:
            name |= mask
        else:
            name |= mask & displayed[match.gene].get(match.database, 0)
    return name, synonym
