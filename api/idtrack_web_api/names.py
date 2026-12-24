"""What a gene is called: its names wherever it lies, and the name Ensembl shows for one without a symbol.

Ensembl annotates genes on alternative loci (haplotypes) and patches too, and its name authorities name them there: some
symbols have no other gene. ``TheGraph.names_of`` and ``TheGraph.genes_named`` count a name only while its gene lies on
the reference sequence, so what they do not say of a gene outside it is no statement that it has no name. Here the same
look-ups are run over the graph as one in which no gene lies outside (:py:class:`_EveryPlace`): every other rule of
theirs holds (the assembly that serves a release, the spelling of a link, a synonym marked as one), and for a gene of
the reference sequence the answer is theirs. :py:func:`everywhere` gives IDTrack's API with these look-ups, so that its
own functions (a gene's page, its table's column ``symbol``, a join) tell the names of every gene.

Whom a name was given to is told whole. Ensembl attached the entries of some databases to a gene's proteins in early
releases and to the gene itself in later ones (NCBI's and UniProt's names and synonyms, NCBI's numbers), and it attaches
an accession of a sequence to a transcript or a protein. IDTrack reads every such link where it converts; its look-up of
a name counts those of genes alone, and by it a name would begin where only its bookkeeping changed. So
:py:func:`genes_named` follows an entry through the transcripts and proteins it is attached to, to the genes that hold
them at each release. It is the one source of who had a name, when and as what: a name's page is made from it, and what
an answer says of the other genes of its name (:py:mod:`idtrack_web_api.had_by`).

Whose name a name is, is told as IDTrack tells it in an answer: at a release where a gene of the reference sequence has
it (the database gives it to one, or Ensembl shows one under it), its copies outside are set apart; where none has it,
the genes outside do.

Ensembl gives a gene at a release at most one display name (``gene.display_xref_id``), whatever database it came from.
Where the authority names the gene it is the authority's symbol; where it does not, it is what a reader finds over the
gene on Ensembl's pages and in its files: a name of NCBI's, UniProt's or RFAM's, or one of the clone the gene was found
on. It is no official symbol, so the API tells it apart from one, with the database it is of.
"""

from __future__ import annotations

import functools
from collections import Counter
from typing import TYPE_CHECKING, cast

from idtrack import ids as _ids
from idtrack.graph import TheGraph
from idtrack.graph.types import ReleaseSet, served_mask
from idtrack.organisms import SYMBOL_DATABASES
from idtrack.results import NameMatch

if TYPE_CHECKING:
    from collections.abc import Iterable, Iterator, Mapping

    from idtrack.api import API

#: The node types a link of a name may pass on its way to a gene: a gene's transcripts and proteins.
PARTS = frozenset(_ids.ENSEMBL_TYPE[form] for form in ("transcript", "translation"))


#: How many of a graph's synonyms are counted by release, and the share under which so few are left that a database's
#: synonyms have ended.
_COUNTED, _FEW = 20_000, 0.1


class _EveryPlace:
    """The graph, as one whose genes all lie on the reference sequence."""

    def __init__(self, graph: TheGraph) -> None:
        """Keep the graph.

        Args:
            graph: The graph.
        """
        self._graph = graph

    def __getattr__(self, name: str) -> object:
        """Return the graph's own attribute."""
        return getattr(self._graph, name)

    @staticmethod
    def non_reference_releases(_node: str) -> ReleaseSet:
        """Return the releases at which a gene lies outside: none."""
        return ReleaseSet.from_mask(0)


#: The genes whose names are kept, as read last: an answer asks for the names of each of its genes more than once (its
#: symbol, its names in some databases), and two names of a thousand genes hold fewer.
_GENES_KEPT = 2_048


class _NamedGraph:
    """The graph, its two look-ups of names those of this module."""

    def __init__(self, graph: TheGraph, *, whole: bool) -> None:
        """Keep the graph.

        Args:
            graph: The graph.
            whole: The names of a gene are all of them (:py:func:`names_of`), not only what its symbol is read from.
        """
        self._graph = graph
        self._names_of = functools.lru_cache(maxsize=_GENES_KEPT)(functools.partial(names_of, graph, whole=whole))

    def __getattr__(self, name: str) -> object:
        """Return the graph's own attribute."""
        return getattr(self._graph, name)

    def names_of(self, gene: str, release: int | None = None) -> list[NameMatch]:
        """Return :py:func:`names_of`."""
        return [*self._names_of(gene, release)]

    def genes_named(self, name: str, fold_case: bool = False) -> list[NameMatch]:  # noqa: FBT001, FBT002 - as IDTrack's
        """Return :py:func:`genes_named`."""
        return genes_named(self._graph, name, fold_case=fold_case)


class _NamedApi:
    """IDTrack's API over :py:class:`_NamedGraph`."""

    def __init__(self, api: API, *, whole: bool) -> None:
        """Keep the API.

        Args:
            api: The API.
            whole: As :py:class:`_NamedGraph` takes it.
        """
        self._api = api
        self.graph = _NamedGraph(api.graph, whole=whole)

    def __getattr__(self, name: str) -> object:
        """Return the API's own attribute."""
        return getattr(self._api, name)


def everywhere(api: API, *, whole: bool = False) -> API:
    """Return IDTrack's API as one that names every gene, wherever it lies.

    For the functions of IDTrack's that read names (``API.names_of``, ``API.genes_named``, ``API.gene_page``,
    ``output.authority_symbols``, ``join``): a conversion reads the graph itself.

    Args:
        api: The API.
        whole: The names of a gene are those given to its transcripts and proteins in its place too. No name authority
            gave a symbol so, and the look-up of a symbol does without them.

    Returns:
        API: The same API, its graph's look-ups of names those of this module.
    """
    return cast("API", _NamedApi(api, whole=whole))


def names_of(graph: TheGraph, gene: str, release: int | None = None, *, whole: bool = False) -> list[NameMatch]:
    """Return the names external databases give one version of a gene, wherever it lies.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID with its version.
        release: Only the names that hold at this release; ``None``: all.
        whole: With the names of a database of genes that Ensembl attached to a transcript or a protein of the gene.

    Returns:
        list[NameMatch]: As ``TheGraph.names_of`` gives them and in its order.
    """
    direct = TheGraph.names_of(cast("TheGraph", _EveryPlace(graph)), gene, release)
    if not whole:
        return direct
    masks: dict[tuple[str, bool, str, str], int] = {}
    for match in (*direct, *_names_of_parts(graph, gene, -1 if release is None else 1 << release)):
        masks[_key(match)] = masks.get(_key(match), 0) | ReleaseSet.of(match.releases).mask
    return _matches(masks)


def _names_of_parts(graph: TheGraph, gene: str, within: int) -> Iterator[NameMatch]:
    """Yield the names of a gene that Ensembl attached to its transcripts and proteins, though they are of genes.

    A database's entries are of genes where Ensembl attaches most of them to genes
    (``TheGraph.external_database_connection_form``): an accession of a transcript stays the transcript's.
    """
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    form = graph.external_database_connection_form
    parts = [(gene, within & graph.active_releases(gene).mask)]
    while parts:
        whole, held = parts.pop()
        for other, connection in graph.xref_edges(whole, reverse=True):
            if graph.node_type(other) in PARTS:
                mask = held & served_mask(connection.items, line)
                if mask:
                    parts.append((other, mask))
            elif whole != gene:
                for database in connection.databases:
                    if form.get(database) == "gene":
                        mask = held & served_mask(connection.items, line, database)
                        for text, spelt in by_spelling(graph, other, whole, database, mask).items():
                            yield _match(text, gene, database, spelt)


def entries_of(graph: TheGraph, gene: str, database: str, release: int) -> set[str]:
    """Return what a database gives a gene at a release, itself or through its transcripts and proteins.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID with its version.
        database: The database.
        release: The release.

    Returns:
        set[str]: Its entries, as the graph writes them.
    """
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    at = 1 << release
    found: set[str] = set()
    parts = [gene]
    while parts:
        for other, connection in graph.xref_edges(parts.pop(), reverse=True):
            if graph.node_type(other) in PARTS:
                if served_mask(connection.items, line) & at:
                    parts.append(other)
            elif database in connection.databases and served_mask(connection.items, line, database) & at:
                found.add(other)
    return found


def genes_named(graph: TheGraph, name: str, *, fold_case: bool = False) -> list[NameMatch]:
    """Return the genes a name names, per database, itself or through a transcript or a protein of theirs.

    Those outside the reference sequence are told at the releases where none on it has the name. A gene that has the
    name as it is written is told with the releases at which a database wrote it in other letter case too: HGNC's
    synonym ``C7orf55-LUC7L2`` did not end where HGNC began to write it in capitals.

    Args:
        graph: The graph.
        name: The name.
        fold_case: Match without letter case: also the genes that have it in no other spelling.

    Returns:
        list[NameMatch]: As ``TheGraph.genes_named`` gives them and in its order, with the links it leaves out.
    """
    if name.casefold().startswith(_ids.SYNONYM_PREFIX.casefold()):
        return graph.genes_named(name)  # refused: it is the graph's own mark of a synonym
    nodes = _nodes_of(graph, name)
    masks = _links_of(graph, nodes, name, fold_case=fold_case)
    if masks and not fold_case and any(_ids.public_name(node) != name or graph.respelled(node) for node in nodes):
        genes = {graph.base_id(gene) for _, _, gene, _ in masks}
        spelt = _links_of(graph, nodes, name, fold_case=True)
        masks |= {key: mask for key, mask in spelt.items() if graph.base_id(key[2]) in genes}
    outside = {gene: graph.non_reference_releases(gene).mask for gene in {gene for _, _, gene, _ in masks}}
    if any(outside.values()):
        held: dict[tuple[str, bool], int] = {}
        for (database, synonym, gene, _), mask in masks.items():
            held[database, synonym] = held.get((database, synonym), 0) | mask & ~outside[gene]
        alone = {key: mask & outside[key[2]] & ~held[key[0], key[1]] for key, mask in masks.items()}
        if any(alone.values()):
            shown = 0
            for (_, synonym, gene, text), mask in masks.items():
                if not synonym and mask & ~outside[gene]:
                    shown |= graph.display_releases(text, gene) & mask & ~outside[gene]
            alone = {key: mask & ~shown for key, mask in alone.items()}
        masks = {key: mask & ~outside[key[2]] | alone[key] for key, mask in masks.items()}
    return _matches(masks)


def synonyms_until(graph: TheGraph) -> dict[str, int]:
    """Return the databases whose synonyms a graph holds only up to a release before its last one, and that release.

    Ensembl took in the synonyms of some databases for years and then no more. A synonym that ends where all of its
    database end was not given up by it, which one alone cannot show. Counted over synonyms spread evenly over the
    graph's, on the assembly that serves each release: they end at the last release with a tenth of what the database
    held at its fullest one, where none after it has a tenth of what that one has.

    Args:
        graph: The graph.

    Returns:
        dict[str, int]: The database, by its public name, to the last release that holds its synonyms.
    """
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    marked = sorted(node for node in graph.nodes if node.startswith(_ids.SYNONYM_PREFIX))
    counts: dict[str, Counter[int]] = {}
    for node in marked[:: max(1, len(marked) // _COUNTED)]:
        for _, connection in graph.xref_edges(node):
            for database in connection.databases:
                held = ReleaseSet.from_mask(served_mask(connection.items, line, database))
                counts.setdefault(_ids.public_name(database), Counter()).update(held)
    until: dict[str, int] = {}
    for database, at in sorted(counts.items()):
        last = max((release for release, count in at.items() if count >= _FEW * max(at.values())), default=None)
        if last is None or last == max(graph.releases):
            continue
        if max((count for release, count in at.items() if release > last), default=0) < _FEW * at[last]:
            until[database] = last
    return until


def _nodes_of(graph: TheGraph, name: str) -> list[str]:
    """Return the graph's entries of a name in any letter case, those of a synonym with the graph's mark of one."""
    marked = f"{_ids.SYNONYM_PREFIX}{name}"
    texts = {name.casefold(), marked.casefold()}
    return [
        node
        for node in dict.fromkeys((name, marked, *graph.name_candidates(name)))
        if node in graph.nodes and node.casefold() in texts and graph.node_type(node) == _ids.EXTERNAL
    ]


def _links_of(
    graph: TheGraph, nodes: Iterable[str], name: str, *, fold_case: bool
) -> dict[tuple[str, bool, str, str], int]:
    """Return the links of a name to genes wherever they lie, each with its releases as a bit mask.

    A database attaches a name to a gene, or to a transcript or a protein, which is then followed to the genes that hold
    it. The key is what tells a link apart, in the order in which IDTrack lists them: the database, whether it is a
    synonym, the gene and the name as it is written.
    """
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    masks: dict[tuple[str, bool, str, str], int] = {}
    for node in nodes:
        query = f"{_ids.SYNONYM_PREFIX}{name}" if node.startswith(_ids.SYNONYM_PREFIX) else name
        if not fold_case and node != query and not graph.respelled(node):
            continue
        for part, connection in graph.xref_edges(node):
            kind = graph.node_type(part)
            if kind != _ids.GENE and kind not in PARTS:
                continue
            for database in connection.databases:
                mask = served_mask(connection.items, line, database)
                for text, spelt in by_spelling(graph, node, part, database, mask).items():
                    if not fold_case and text != query:
                        continue
                    of = ((part, spelt),) if kind == _ids.GENE else genes_holding(graph, part, line, spelt)
                    for gene, held in of:
                        key = (
                            _ids.public_name(database),
                            _ids.is_synonym_database(database),
                            gene,
                            _ids.public_name(text),
                        )
                        masks[key] = masks.get(key, 0) | held
    return masks


def by_spelling(graph: TheGraph, node: str, part: str, database: str, mask: int) -> dict[str, int]:
    """Return the releases of a link by how the database writes the name there."""
    if not mask or not graph.respelled(node):
        return {node: mask} if mask else {}
    split: dict[str, int] = {}
    for release in ReleaseSet.from_mask(mask):
        text = graph.spelling(node, database, release, part)
        split[text] = split.get(text, 0) | 1 << release
    return split


def genes_holding(
    graph: TheGraph, node: str, line: Mapping[int, ReleaseSet], within: int = -1
) -> Iterator[tuple[str, int]]:
    """Yield the genes a node belongs to, along its links, and the releases at which it does.

    Args:
        graph: The graph.
        node: A gene, or what is attached to one, or to a transcript or a protein of one.
        line: The releases that each assembly serves (``TheGraph.serving_line``).
        within: The releases that count, as a bit mask; -1: all.

    Yields:
        tuple[str, int]: A gene with its version, and the releases as a bit mask.
    """
    if graph.node_type(node) == _ids.GENE:
        held = within & graph.active_releases(node).mask
        if held:
            yield node, held
        return
    for other, connection in graph.xref_edges(node):
        kind = graph.node_type(other)
        if kind != _ids.GENE and kind not in PARTS:
            continue
        mask = within & served_mask(connection.items, line)
        if mask:
            yield from genes_holding(graph, other, line, mask)


def genes_of_part(graph: TheGraph, node: str | None, release: int) -> list[str]:
    """Return the genes that hold a transcript or a protein at a release, in whatever version of it.

    Args:
        graph: The graph.
        node: The node an identifier was read as; ``None``: none.
        release: The release.

    Returns:
        list[str]: Gene IDs with version; empty where the node is no transcript and no protein.
    """
    if node is None or node not in graph.nodes or graph.node_type(node) not in PARTS:
        return []
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    versions = graph.versions_of(node.partition(".")[0])
    return list(dict.fromkeys(gene for one in versions for gene, _ in genes_holding(graph, one, line, 1 << release)))


def _match(text: str, gene: str, database: str, mask: int) -> NameMatch:
    """Return the record of a link at the releases of a bit mask, without the graph's marks of a synonym."""
    return NameMatch(
        name=_ids.public_name(text),
        gene=gene,
        database=_ids.public_name(database),
        synonym=_ids.is_synonym_database(database),
        releases=tuple(sorted(ReleaseSet.from_mask(mask))),
    )


def _matches(masks: Mapping[tuple[str, bool, str, str], int]) -> list[NameMatch]:
    """Return the records of names, by :py:func:`_key`, in IDTrack's order."""
    return [
        NameMatch(name, gene, database, synonym, tuple(sorted(ReleaseSet.from_mask(mask))))
        for (database, synonym, gene, name), mask in sorted(masks.items())
        if mask
    ]


def _key(match: NameMatch) -> tuple[str, bool, str, str]:
    """Return what tells a match apart, in the order in which IDTrack lists them."""
    return (match.database, match.synonym, match.gene, match.name)


def symbol_of(graph: TheGraph, name: str, release: int, named: Iterable[NameMatch] | None = None) -> list[str]:
    """Return the genes whose symbol a name is at a release, by the organism's name authority.

    Args:
        graph: The graph.
        name: The name, as a database writes it.
        release: The release.
        named: The genes of the name (:py:func:`genes_named`), where the caller has them.

    Returns:
        list[str]: Gene IDs with version, sorted; those outside the reference sequence where none on it has the symbol.
    """
    databases = SYMBOL_DATABASES.get(graph.organism or "", ())
    given: dict[str, set[str]] = {}
    for match in genes_named(graph, name) if named is None else named:
        if match.name == name and match.database in databases and not match.synonym and release in match.releases:
            given.setdefault(match.gene, set()).add(match.database)
    # What the first database calls a gene is its symbol; a later one counts where those before it name none.
    return sorted(gene for gene, by in given.items() if databases[0] in by or name in symbols_at(graph, gene, release))


def symbols_at(graph: TheGraph, gene: str, release: int) -> list[str]:
    """Return a gene's symbol at a release: what the first of the name authority's databases that names it calls it.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID with its version.
        release: The release.

    Returns:
        list[str]: The symbol; several, sorted, where that database gives the gene several; empty where none names it.
    """
    databases = SYMBOL_DATABASES.get(graph.organism or "", ())
    own = [match for match in names_of(graph, gene, release) if match.database in databases and not match.synonym]
    first = min((databases.index(match.database) for match in own), default=0)
    return sorted({match.name for match in own if match.database == databases[first]})


def display_name(graph: TheGraph, gene: str, release: int) -> dict[str, str] | None:
    """Return the name Ensembl shows for a gene at a release, and its database.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID with its version.
        release: The release.

    Returns:
        dict[str, str] | None: ``database`` and ``name``, spelt as that database writes it there; where two databases
        give the gene its display name, the one of a name authority first, then by name. ``None`` where Ensembl shows
        none, or the graph does not keep its database.
    """
    shown = {
        (database not in graph.authority_databases, database, node)
        for node in {name for name, _ in graph.xref_edges(gene, reverse=True)}
        for database, releases in graph.display_links(node, gene).items()
        if database and releases >> release & 1
    }
    if not shown:
        return None
    _, database, node = min(shown)
    return {"database": database, "name": graph.spelling(node, database, release, gene)}


__all__ = [
    "PARTS",
    "by_spelling",
    "display_name",
    "entries_of",
    "everywhere",
    "genes_holding",
    "genes_named",
    "genes_of_part",
    "names_of",
    "symbol_of",
    "symbols_at",
    "synonyms_until",
]
