"""Who had the text of an answer: every gene that a database gave it to, when, as what, and what the gene is today.

A name does not belong to a gene for good. It passes from one to another, a synonym of one gene is the symbol of the
next, and a list that holds it says neither when it was written nor by whose names. IDTrack answers what the text means
at one release, and names the reading of others where it differs; a reader who must judge the answer needs to know who
else had the name, at whatever release and by whichever database. This module says it, for every answer in the same
way: it does not depend on the release the text was read at, so a question with a year is told no less than one without.

It adds no rule of its own. The links are those of :py:func:`idtrack_web_api.names.genes_named`, which the look-up of a
name (``GET .../genes-named``) answers with too, and what became of a gene is IDTrack's own conversion of its ID.

Where the genes of an answer did not have its text and another gene did, a list made then means that one
(:py:func:`other_meanings`): of all that ``had_by`` tells, this is what a reader has to check.

A text that more than :py:data:`HAD_MOST` genes had names a kind of gene (``U6``), not a gene: of such a one the number
alone is given.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, TypedDict

from idtrack import ids as _ids
from idtrack.graph.types import ReleaseSet
from idtrack.organisms import SYMBOL_DATABASES
from idtrack.settings import NON_BRIDGING_DATABASES

from idtrack_web_api import names
from idtrack_web_api.lives import runs_of, symbols_held, window_of

if TYPE_CHECKING:
    from collections.abc import Callable, Container, Iterable

    from idtrack.graph import TheGraph
    from idtrack.results import ConversionResult, NameMatch

#: The most genes that are told one by one. The largest families whose members passed their names among each other have
#: up to forty (the histones H3 and H4, the KIR genes, the copies of DUX4); a name of more is a kind of small RNA.
HAD_MOST = 40

#: What a text can be to a gene that had it: code to meaning.
NAME_KINDS: dict[str, str] = {
    "symbol": "The gene's symbol by the organism's name authority (HGNC for human, MGI for mouse).",
    "name": (
        "The gene's name in another database, or in a second name authority where the first names the gene otherwise "
        "(HGNC after VGNC for pig); or Ensembl's own name of it after the clone it lies on."
    ),
    "synonym": "A synonym that the database records for the gene.",
    "identifier": "The database's own identifier of the gene, of one of its transcripts or of one of its proteins.",
}


class GivenBy(TypedDict):
    """What one database gave the text as, and the runs of releases at which it did."""

    database: str
    kind: str
    of: str
    releases: list[list[int]]


class Bearer(TypedDict):
    """A gene that had the text, as :py:class:`idtrack_web_api.schemas.Bearer` describes it."""

    gene: str
    given_by: list[GivenBy]
    genes: list[str] | None


class HadBy(TypedDict):
    """The genes that had a text, as :py:class:`idtrack_web_api.schemas.HadBy` describes them."""

    count: int
    genes: list[Bearer]


class OtherMeaning(TypedDict):
    """One meaning of other releases, as :py:class:`idtrack_web_api.schemas.OtherMeaning` describes it."""

    databases: list[str]
    releases: list[int]
    named: list[str]
    genes: list[str] | None


def matches_of(graph: TheGraph, result: ConversionResult) -> list[NameMatch]:
    """Return the links of the text of an answer to genes, in any letter case: as it was typed, and as it was read.

    Databases differ in the letters of a name (``MIR-663A`` and ``mir-663a``), and seldom does the case of its letters
    alone tell two genes apart (``Vma21`` and ``VMA21``), so both are told. Where IDTrack read the text in another
    spelling (``H3.2`` for ``H3-2``), so are the genes of that one. An Ensembl ID is no name, and has none.

    Args:
        graph: The graph.
        result: The conversion.

    Returns:
        list[NameMatch]: As :py:func:`idtrack_web_api.names.genes_named` gives them.
    """
    read = result.graph_id
    if read is None or (read in graph.nodes and graph.node_type(read) != _ids.EXTERNAL):
        return []
    typed = result.query_id.strip()
    found = names.genes_named(graph, typed, fold_case=True)
    if read.casefold() != typed.casefold():
        found += names.genes_named(graph, read, fold_case=True)
    return found


def had_by(graph: TheGraph, matches: Iterable[NameMatch], follow: Callable[[str], list[str] | None]) -> HadBy:
    """Return the genes that had a text.

    Args:
        graph: The graph.
        matches: The text's links to genes.
        follow: What a gene ID leads to at the target release: its genes with version, ``None`` where the search
            needed more than its budget.

    Returns:
        HadBy: ``count``, the gene IDs that had it; ``genes``, those of at most ``HAD_MOST``, by the first release at
        which each had it, then by ID.
    """
    given: dict[str, dict[tuple[str, bool], int]] = {}
    texts = set[str]()
    for match in matches:
        texts.add(match.name.casefold())
        of = given.setdefault(graph.base_id(match.gene), {})
        key = (match.database, match.synonym)
        of[key] = of.get(key, 0) | ReleaseSet.of(match.releases).mask
    if len(given) > HAD_MOST:
        return HadBy(count=len(given), genes=[])
    first = {gene: min((mask & -mask) for mask in by.values()) for gene, by in given.items()}
    return HadBy(
        count=len(given),
        genes=[
            Bearer(gene=gene, given_by=_given_by(graph, gene, texts, given[gene]), genes=follow(gene))
            for gene in sorted(given, key=lambda gene: (first[gene], gene))
        ],
    )


def _given_by(graph: TheGraph, gene: str, texts: Container[str], by: dict[tuple[str, bool], int]) -> list[GivenBy]:
    """Return what each database gave a text as, the gene's own names before synonyms, then by first release.

    An organism can have two name authorities, one before the other (VGNC and HGNC for pig). Where the first names a
    gene otherwise, what the second calls it is another name of the gene and not its symbol.
    """
    symbols = SYMBOL_DATABASES.get(graph.organism or "", ())
    form = graph.external_database_connection_form
    # The releases at which the text is the gene's symbol, where a second authority has a word in it.
    symbol: int | None = None
    if any(database in symbols[1:] and not synonym for database, synonym in by):
        own = [held for held in symbols_held(graph, graph.versions_of(gene)) if held["name"].casefold() in texts]
        symbol = _union(window_of(first, last) for held in own for first, last in held["releases"])
    found = []
    for (database, synonym), mask in by.items():
        if synonym:
            kinds = {"synonym": mask}
        elif database in symbols:
            first = mask if symbol is None else mask & symbol
            kinds = {"symbol": first, "name": mask & ~first}
        else:
            named = database in graph.label_databases or database in NON_BRIDGING_DATABASES
            kinds = {"name" if named else "identifier": mask}
        of = form[f"{_ids.SYNONYM_PREFIX}{database}" if synonym else database]
        found += [
            (synonym, at & -at, database, GivenBy(database=database, kind=kind, of=of, releases=runs_of(at)))
            for kind, at in kinds.items()
            if at
        ]
    return [one for *_, one in sorted(found, key=lambda row: row[:3])]


def other_meanings(had: HadBy, answer: Iterable[str], read: Iterable[str]) -> list[OtherMeaning]:
    """Return the other genes that had a text at releases at which none of its answer's genes had it.

    A gene ID that the answer's genes replaced is one of them, and so is the gene the text was read as. A number of a
    transcript is no meaning of a number of a gene.

    Args:
        had: The genes that had the text.
        answer: The genes of the answer, with their versions.
        read: The genes the text was read as, by ID without version.

    Returns:
        list[OtherMeaning]: One entry for the genes that lead to the same at the target release, by first release.
    """
    own, known = set(answer), set(read)
    mine = 0
    others: dict[tuple[str, ...] | None, tuple[int, set[str], set[str]]] = {}
    each: list[tuple[Bearer, dict[str, int]]] = []
    for bearer in had["genes"]:
        given: dict[str, int] = {}
        for by in bearer["given_by"]:
            if by["of"] == "gene":
                given[by["database"]] = given.get(by["database"], 0) | _mask_of(by)
        each.append((bearer, given))
    for bearer, given in each:
        if bearer["gene"] in known or not own.isdisjoint(bearer["genes"] or ()):
            mine |= _union(given.values())
    for bearer, given in each:
        apart = {database: mask & ~mine for database, mask in given.items() if mask & ~mine}
        if apart:
            leads = None if bearer["genes"] is None else tuple(bearer["genes"])
            mask, databases, named = others.setdefault(leads, (0, set(), set()))
            others[leads] = (mask | _union(apart.values()), databases | set(apart), named | {bearer["gene"]})
    meanings = [
        OtherMeaning(
            databases=sorted(databases),
            releases=sorted(ReleaseSet.from_mask(mask)),
            named=sorted(named),
            genes=None if leads is None else list(leads),
        )
        for leads, (mask, databases, named) in others.items()
    ]
    return sorted(meanings, key=lambda meaning: (meaning["releases"][0], meaning["named"]))


def releases_of(given_by: Iterable[GivenBy]) -> set[int]:
    """Return the releases at which some of the databases gave a text."""
    return {release for by in given_by for first, last in by["releases"] for release in range(first, last + 1)}


def _mask_of(by: GivenBy) -> int:
    """Return the releases of one database's runs as a bit mask."""
    return _union(window_of(first, last) for first, last in by["releases"])


def _union(masks: Iterable[int]) -> int:
    """Return the releases of any of the bit masks."""
    union = 0
    for mask in masks:
        union |= mask
    return union


__all__ = [
    "HAD_MOST",
    "NAME_KINDS",
    "Bearer",
    "GivenBy",
    "HadBy",
    "OtherMeaning",
    "had_by",
    "matches_of",
    "other_meanings",
    "releases_of",
]
