"""The lives of the genes an answer is about: where each is listed over the releases, its versions, its names.

IDTrack's explained answer gives the path it followed: the versions the path passes, the releases it steps over. A
drawing of that path needs what stands around it (a gene is listed before the release read and after the release asked,
and carried other names), which only the graph knows. This module reads it from the graph for the genes of one answer,
and applies no rule of IDTrack's: every run is what the graph's look-ups return (``TheGraph.active_releases``, the
gene's names by :py:mod:`idtrack_web_api.names`, the graph's cross-reference links), counted on the assembly that serves
each release.

A life is a gene ID's, not one version's: its runs are those of all its versions together.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, NamedTuple, TypedDict

from idtrack import ids as _ids
from idtrack.graph.types import ReleaseSet, served_mask
from idtrack.organisms import SYMBOL_DATABASES

from idtrack_web_api import names

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from idtrack.graph import TheGraph
    from idtrack.results import ConversionResult

#: The most genes of a name whose lives are read: a name that means more of them (``U6`` names over a thousand) is no
#: gene's own, and its matches say where each has it.
NAMED_MOST = 12


class Asked(NamedTuple):
    """The releases at which an identifier stands for a gene, as bit masks.

    ``held``: at which it does in any way; ``synonym``: those of them at which it does only as a synonym.
    """

    held: int
    synonym: int


#: An identifier that stands for the gene at no release.
NEVER = Asked(0, 0)


def lives_of_answer(graph: TheGraph, answer: dict[str, Any]) -> list[dict[str, Any]]:
    """Return the lives of the genes of an explained answer, in the order its candidates' paths first meet them.

    Where no path passes a gene (the identifier has no gene at the target release), the genes the identifier stands
    for at the release it is read at, by name; at no release read, those it stands for at any. A gene the search only
    considered (a link through a shared identifier it refused) is none of them.

    Args:
        graph: The graph the answer was read from.
        answer: IDTrack's ``ConversionResult.to_dict()``, explained.

    Returns:
        list[dict[str, Any]]: One life per gene ID (:py:func:`life_of`), with ``asked``.
    """
    asked = asked_releases(graph, answer["graph_id"], answer["query_id"])
    kinds = {node["id"]: node["kind"] for node in answer["path"]["nodes"]}
    genes = dict.fromkeys(
        graph.base_id(node)
        for step in answer["path"]["steps"]
        for node in (step["source"], step["target"])
        if kinds.get(node) == _ids.GENE
    )  # an ordered set
    if not genes:
        read = answer["read_at"]
        window = window_of(read["first"], read["last"]) if read else 0
        genes = dict.fromkeys(sorted(gene for gene, at in asked.items() if at.held & window) or sorted(asked))
    return [life_of(graph, gene, asked.get(gene, NEVER)) for gene in genes]


def lives_around(graph: TheGraph, page: dict[str, Any]) -> list[dict[str, Any]]:
    """Return the life of a gene page's gene, then those of the genes its events before and after it join it to.

    Args:
        graph: The graph.
        page: IDTrack's ``GeneLife.to_dict()``.

    Returns:
        list[dict[str, Any]]: One life per gene ID (:py:func:`life_of`), the page's gene first, the others in the order
        of its ``before`` and ``after``; ``asked`` is the gene's own life for the page's gene, and empty for the others.
    """
    own = page["gene"]
    others = dict.fromkeys(
        graph.base_id(node)
        for step in (*page["before"], *page["after"])
        for node in (step["source"], step["target"])
        if graph.base_id(node) != own
    )  # an ordered set
    return [life_of(graph, own, asked_releases(graph, own, own).get(own, NEVER)), *(life_of(graph, g) for g in others)]


def lives_of_name(graph: TheGraph, matches: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return the lives of the genes a name names, in the order the name came to them.

    Args:
        graph: The graph.
        matches: IDTrack's ``NameMatch.to_dict()`` of the name.

    Returns:
        list[dict[str, Any]]: One life per gene ID (:py:func:`life_of`), of at most ``NAMED_MOST`` genes, by the first
        release at which the gene has the name, then by ID; ``asked`` holds the releases of its matches, ``synonym``
        those at which each of them is a synonym.
    """
    named = named_releases(graph, matches)
    return [life_of(graph, gene, named[gene]) for gene in by_first_release(named)[:NAMED_MOST]]


def named_releases(graph: TheGraph, matches: Iterable[dict[str, Any]]) -> dict[str, Asked]:
    """Return the releases at which a name's matches give it to each gene, by gene ID.

    Args:
        graph: The graph.
        matches: IDTrack's ``NameMatch.to_dict()`` of the name.

    Returns:
        dict[str, Asked]: By gene ID; ``synonym`` holds the releases at which every match of the gene is a synonym.
    """
    own: dict[str, int] = {}
    beside: dict[str, int] = {}
    for match in matches:
        into = beside if match["synonym"] else own
        gene = graph.base_id(match["gene"])
        into[gene] = into.get(gene, 0) | ReleaseSet.of(match["releases"]).mask
    return _asked(own, beside)


class SymbolRead(TypedDict):
    """What a gene read was called, as :py:class:`idtrack_web_api.schemas.SymbolRead` describes it."""

    gene: str
    symbol: str
    release: int
    symbol_of: list[str]


def symbols_read(graph: TheGraph, result: ConversionResult, symbol_of: Callable[[str], list[str]]) -> list[SymbolRead]:
    """Return what the genes an identifier was read as were called there, and whose symbol that is at the target.

    An ID that ended is followed by its transcripts or by its place, and the gene found so is not always the one that
    its symbol went to. Both are the graph's own data, and only together do they tell a reader how good a link is.

    Args:
        graph: The graph.
        result: The conversion.
        symbol_of: The genes whose symbol a name is at the target release (:py:func:`idtrack_web_api.names.symbol_of`).

    Returns:
        list[SymbolRead]: For each gene of ``answer_read``, or, where no gene came back, each that the identifier stood
        for at the release read, and each symbol it had: ``gene``, with version;
        ``symbol``; ``release``, the release read, or the nearest at which the gene ID had a symbol, the later of two
        as near; ``symbol_of``, the genes whose symbol it is at the target release. Empty where the identifier was read
        at the target release.
    """
    if result.read_at is None or result.read_at.last == result.to_release:
        return []
    read = result.read_at.last
    genes: Iterable[str] = result.answer_read
    if not result.answer_genes:  # IDTrack names no gene read where none came back: those that the text stood for there
        held = asked_releases(graph, result.graph_id, result.query_id.strip())
        there = window_of(result.read_at.first, read)
        genes = [
            (graph.versions_at(gene, read) or graph.versions_of(gene))[-1]
            for gene in sorted(held)
            if held[gene].held & there
        ]
    found: list[SymbolRead] = []
    for gene in genes:
        release, symbols = read, names.symbols_at(graph, gene, read)
        if not symbols:
            runs = [
                (abs(read - near), -near, symbol["name"])
                for symbol in symbols_held(graph, graph.versions_of(graph.base_id(gene)))
                for first, last in symbol["releases"]
                for near in (min(max(read, first), last),)
            ]
            nearest = min(runs, default=(0, 0, ""))[:2]
            release, symbols = -nearest[1], sorted(symbol for *near, symbol in runs if tuple(near) == nearest)
        found += [
            SymbolRead(gene=gene, symbol=symbol, release=release, symbol_of=symbol_of(symbol)) for symbol in symbols
        ]
    return found


def by_first_release(named: dict[str, Asked]) -> list[str]:
    """Return the genes of a name in the order it came to them: by its first release on each, then by ID."""
    return sorted(named, key=lambda gene: (_first(named[gene].held), gene))


def life_of(graph: TheGraph, gene: str, asked: Asked = NEVER) -> dict[str, Any]:
    """Return one gene ID's life over the releases of the graph.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID without version.
        asked: The releases at which the identifier asked stands for the gene.

    Returns:
        dict[str, Any]: ``gene``; ``active``, the runs of releases it is listed at; ``versions``, each version's number
        and runs; ``names``, the symbols it carries, each with its database and runs; ``asked`` and ``synonym``, the
        runs of *asked*.
    """
    versions = graph.versions_of(gene)
    masks = {version: graph.active_releases(version).mask for version in versions}
    listed = 0
    for mask in masks.values():
        listed |= mask
    return {
        "gene": gene,
        "active": runs_of(listed),
        "versions": [
            {"version": int(graph.version(version)), "active": runs_of(mask)} for version, mask in masks.items() if mask
        ],
        "names": symbols_held(graph, versions),
        "asked": runs_of(asked.held),
        "synonym": runs_of(asked.synonym),
    }


def asked_releases(graph: TheGraph, node: str | None, text: str) -> dict[str, Asked]:
    """Return the releases at which an identifier stands for each gene, by gene ID.

    A gene's ID stands for it where it is listed (an ID asked with its version where that version is); a name, a synonym
    or an accession where a database attaches it to the gene, to one of its transcripts or to one of its translations; a
    transcript's or protein's ID where the gene holds it.

    Args:
        graph: The graph.
        node: The node the identifier was read as (``ConversionResult.graph_id``); ``None``: none.
        text: The identifier as asked: an Ensembl ID without a version stands for all its versions.

    Returns:
        dict[str, Asked]: By gene ID; empty for an identifier the graph does not hold.
    """
    if node is None:
        return {}
    stable = node.partition(".")[0]
    # Every version of an Ensembl ID asked without one; no name or accession has versions of its own in the graph.
    versions = graph.versions_of(stable) if "." not in text and stable in text.upper() else ()
    nodes = versions or [name for name in (node, f"{_ids.SYNONYM_PREFIX}{node}") if name in graph.nodes]
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    own: dict[str, int] = {}
    beside: dict[str, int] = {}
    for name in nodes:
        into = beside if name.startswith(_ids.SYNONYM_PREFIX) else own
        for version, mask in names.genes_holding(graph, name, line):
            gene = graph.base_id(version)
            into[gene] = into.get(gene, 0) | mask
    return _asked(own, beside)


def _asked(own: dict[str, int], beside: dict[str, int]) -> dict[str, Asked]:
    """Return where an identifier stands for each gene, by gene ID.

    Args:
        own: The releases at which it does otherwise than as a synonym, as a bit mask by gene ID.
        beside: Those at which it is a synonym.

    Returns:
        dict[str, Asked]: By gene ID; a gene it never stands for is left out.
    """
    masks = {gene: (own.get(gene, 0), beside.get(gene, 0)) for gene in {**own, **beside}}
    return {gene: Asked(name | synonym, synonym & ~name) for gene, (name, synonym) in masks.items() if name | synonym}


def symbols_held(graph: TheGraph, versions: Iterable[str]) -> list[dict[str, Any]]:
    """Return the symbols of a gene: at each release those of the first symbol database that names it there.

    The organism's symbol databases in IDTrack's order (:py:data:`idtrack.organisms.SYMBOL_DATABASES`); a synonym is no
    symbol. A database can give a gene two symbols at one release: both are returned.
    """
    databases = SYMBOL_DATABASES.get(graph.organism or "", ())
    held: dict[str, dict[str, int]] = {database: {} for database in databases}
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    for version in versions:
        for node, connection in graph.xref_edges(version, reverse=True):
            for database in connection.databases & held.keys():
                of = held[database]
                mask = served_mask(connection.items, line, database)
                for name, spelt in names.by_spelling(graph, node, version, database, mask).items():
                    of[name] = of.get(name, 0) | spelt
    named = 0
    symbols: list[tuple[int, str, str, int]] = []
    for database in databases:
        here = 0
        for name, mask in held[database].items():
            here |= mask
            if mask & ~named:
                symbols.append((_first(mask & ~named), name, database, mask & ~named))
        named |= here
    return [
        {"name": name, "database": database, "releases": runs_of(mask)} for _, name, database, mask in sorted(symbols)
    ]


def last_symbol(graph: TheGraph, gene: str) -> str | None:
    """Return the last symbol of a gene ID; of two at one release, the one it took first; ``None`` where it had none."""
    symbols = symbols_held(graph, graph.versions_of(gene))
    return max(symbols, key=lambda symbol: symbol["releases"][-1][1])["name"] if symbols else None


def _first(mask: int) -> int:
    """Return the first release of a bit mask that has one."""
    return (mask & -mask).bit_length() - 1


def window_of(first: int, last: int) -> int:
    """Return the bit mask of the releases from ``first`` to ``last``."""
    return ((1 << (last - first + 1)) - 1) << first


def runs_of(mask: int) -> list[list[int]]:
    """Return the runs of consecutive releases of a bit mask, ``[first, last]`` each."""
    return [list(run) for run in ReleaseSet.from_mask(mask).ranges()]
