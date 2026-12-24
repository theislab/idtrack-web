"""What a text that IDTrack does not hold is, by its form, and which identifiers to ask in its place.

People paste what they have: a line of a variant report, a disease's number, a probe set, two names in one cell. None is
an identifier of a graph, and IDTrack answers ``not_found``. Most have a form that says what they are, and many hold an
identifier that IDTrack reads. This module says both, by rules of the text's form alone, the same for every organism,
and by asking the graph which parts of the text it holds. It reads nothing in the text's place: IDTrack's answer stays
``not_found``, and what it offers is asked by whoever sent the text.

One form is told of a text that was found too: six digits that begin with 1 to 6 are how OMIM writes a number, and
IDTrack reads digits as the number of a gene at NCBI.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, NamedTuple, TypedDict

import numpy as np
from idtrack import ids as _ids
from idtrack.graph.types import _KIND_XREF, RecordKey, ReleaseSet, served_mask
from idtrack.organisms import SYMBOL_DATABASES

from idtrack_web_api import names
from idtrack_web_api.names import PARTS

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from idtrack.graph import TheGraph
    from idtrack.graph.store import _Store
    from idtrack.results import ConversionResult
    from numpy.typing import NDArray

#: The forms, in the order in which a text is held against them: code to meaning.
TEXT_FORMS: dict[str, str] = {
    "y_copy": (
        "GENCODE's older ID of the copy of a gene or transcript on Y, `ENSGR` in the place of `ENSG0`. `identifiers` "
        "holds the ID as GENCODE writes it now, with `_PAR_Y`."
    ),
    "authority_number": (
        "The number of a gene at the organism's name authority (`HGNC:11998`). `identifiers` holds the gene's symbol; "
        "empty where no gene of the graph has the number."
    ),
    "ncbi_number": (
        "The number of a gene at NCBI with a word before it (`GeneID:7157`, or `LOC7157`, NCBI's name for a gene "
        "without a symbol). `identifiers` holds the number; empty where the graph does not."
    ),
    "omim_number": "A number of OMIM: of a disease or of a gene's entry there, which the graph does not hold.",
    "omim_or_ncbi_number": (
        "Six digits that begin with 1 to 6: the form of a number of OMIM. IDTrack reads digits as the number of a gene "
        "at NCBI, which has some of the same."
    ),
    "genome_position": "A place on the genome, a chromosome band or a change of the sequence at a place.",
    "variant_number": "The number of a variant at dbSNP, ClinVar or COSMIC.",
    "variant": (
        "A variant of a gene, in the form of HGVS or as a gene and a change of its protein. `identifiers` holds the "
        "transcript, protein or gene it is told of."
    ),
    "probe": "A probe or a probe set of a microarray (Affymetrix, Illumina, Agilent).",
    "uniprot_accession": (
        "An accession of UniProt that the graph does not hold: as a rule one merged into another entry."
    ),
    "uniprot_isoform": "An isoform of UniProt's. `identifiers` holds the accession of its entry.",
    "uniprot_entry_name": "The name of an entry of UniProt (`P53_HUMAN`), which changes and is no accession.",
    "rnacentral": "An ID of RNAcentral.",
    "holds_identifiers": "A text that is no identifier but holds some, or two in one. `identifiers` holds them.",
}

#: The most identifiers a text is told to hold.
_HELD_MOST = 12
#: The digits of a chromosome's or another molecule's name before a place on it.
_REGION = r"(?:chr)?(?:\d{1,2}|[XYMWZ]|MT)"
#: A change of a protein as papers write it: one or three letters, the place, and what stands there (``V600E``).
_CHANGE = r"(?:[A-Z]|[A-Z][a-z]{2})\d+(?:[A-Z]|[A-Z][a-z]{2}|\*|=|fs\S*|del\S*|dup\S*|ins\S*|_\S+)"
_UNIPROT = r"(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})"

_Y_COPY = re.compile(r"^(ENS[A-Z]*[GT])R(\d{10})((?:\.\d+)?)$", re.IGNORECASE)
#: A database and a number; some tables write the database twice (``HGNC:HGNC:11998``).
_NUMBERED = re.compile(r"^(?:[A-Z]+\s*:\s*)?([A-Z]+?)(?:\s?ID)?[\s:#_]*(\d+)$", re.IGNORECASE)
_NCBI = re.compile(
    r"^(?:(?:NCBI|Entrez|Gene(?:\s?ID)?)(?:[\s_-]?Gene)?(?:[\s_-]?ID)?\s*[:=#\s]\s*|LOC)(\d+)$", re.IGNORECASE
)
_OMIM = re.compile(r"^O?MIM\s*(?:ID|number|no\.?)?\s*[:=#*+%\s]*\s*(\d{6})$", re.IGNORECASE)
_LOC = re.compile(r"^LOC(\d+)$")
_OMIM_DIGITS = re.compile(r"^[1-6]\d{5}$")
_PLACES = (
    # chr7:117559592-117559594, 7:117,559,592, chr7 117559592 A G, 7-117559592-A-G, NC_000007.14:g.117559592del
    re.compile(rf"^{_REGION}\s*[:\s-]\s*(?:g\.)?\d[\d,]{{3,}}(?:\D.*)?$", re.IGNORECASE),
    re.compile(r"^(?:NC|NT|NW)_\d+(?:\.\d+)?(?:\s*:.*)?$"),
    re.compile(r"^(?:\d{1,2}|[XY])(?:[pq](?:\d+(?:\.\d+)?|ter)?)(?:-[pq]?(?:\d+(?:\.\d+)?|ter))?$"),
)
_VARIANT_NUMBER = re.compile(r"^(?:rs\d+|(?:RCV|VCV|SCV)\d+(?:\.\d+)?|COS[MV]\d+)$", re.IGNORECASE)
#: What a variant is told of, with the gene in brackets where it is given, then the change after a colon.
_HGVS = re.compile(r"^([^\s:()]+)\s*(?:\(([^\s:()]+)\))?\s*:\s*[cgmnopr]\.\s*\S.*$")
_PROTEIN_CHANGE = re.compile(rf"^([^\s:()]+)[\s:]+\(?(?:[cgmnpr]\.\S+|{_CHANGE})\)?$")
#: The transcript or protein of an LRG record, after the record's ID.
_LRG_PART = re.compile(r"^(LRG_\d+)[tp]\d+$")
_PROBE = re.compile(r"^(?:\d+(?:_[a-z]{1,2})?_[as]t|AFFX-\S+|ILMN_\d+|A_\d+_P\d+|cg\d{8})$", re.IGNORECASE)
_FORMS = (
    ("uniprot_accession", re.compile(rf"^{_UNIPROT}$")),
    ("uniprot_isoform", re.compile(rf"^({_UNIPROT})-\d+$")),
    ("uniprot_entry_name", re.compile(r"^[A-Z0-9]{1,10}_(?=\d*[A-Z])[A-Z0-9]{1,5}$")),
    ("rnacentral", re.compile(r"^URS[0-9A-F]{10}(?:_\d+)?$")),
)
_BETWEEN = re.compile(r"[\s,;|/()\[\]{}\"'=:*]+")


class TextForm(TypedDict):
    """What a text is by its form, and the identifiers to ask in its place."""

    code: str
    identifiers: list[str]


def is_as_of_omim(text: str) -> bool:
    """Return whether a text is a number alone that OMIM can have as well as NCBI: six digits that begin with 1 to 6."""
    return _OMIM_DIGITS.match(text.strip()) is not None


def form_of(graph: TheGraph, text: str, *, found: bool) -> TextForm | None:
    """Return what a text is by its form.

    Args:
        graph: The graph.
        text: The text, as sent.
        found: The graph holds it, and IDTrack read it.

    Returns:
        TextForm | None: ``code``, a key of :py:data:`TEXT_FORMS`; ``identifiers``, those of the text that the graph
        holds, in the text's order. ``None`` where its form says nothing.
    """
    typed = text.strip()
    if is_as_of_omim(typed):
        return TextForm(code="omim_or_ncbi_number", identifiers=[])
    return None if found else _numbered(graph, typed) or _placed(graph, typed) or _named(graph, typed)


def _numbered(graph: TheGraph, text: str) -> TextForm | None:
    """Return the form of a text that is one identifier written otherwise, or the number of a record."""
    copy = _Y_COPY.match(text)
    if copy:
        today = f"{copy[1].upper()}0{copy[2]}"
        return TextForm(code="y_copy", identifiers=_held(graph, [f"{today}{copy[3]}"], "_PAR_Y"))
    ncbi = _NCBI.match(text)
    if ncbi:
        return TextForm(code="ncbi_number", identifiers=_held(graph, [ncbi[1]]))
    if _OMIM.match(text):
        return TextForm(code="omim_number", identifiers=[])
    numbered = _NUMBERED.match(text)
    if numbered:
        databases = _authorities(graph)
        for database in databases:
            if numbered[1].casefold() == database.casefold():
                symbols = _numbered_genes(graph, database, numbered[2])
                return TextForm(code="authority_number", identifiers=symbols)
    return None


def _placed(graph: TheGraph, text: str) -> TextForm | None:
    """Return the form of a place on the genome, or of a variant."""
    if any(place.match(text) for place in _PLACES):
        return TextForm(code="genome_position", identifiers=[])
    if _VARIANT_NUMBER.match(text):
        return TextForm(code="variant_number", identifiers=[])
    variant = _HGVS.match(text) or _PROTEIN_CHANGE.match(text)
    if variant:
        told = [part for part in variant.groups() if part]
        record = _LRG_PART.match(told[0])
        held = _held(graph, [record[1] if record else told[0], *told[1:]])
        if held or ":" in text:
            return TextForm(code="variant", identifiers=held)
    return None


def _named(graph: TheGraph, text: str) -> TextForm | None:
    """Return the form of an identifier of a scheme the graph lacks, or of a text that holds identifiers."""
    if _PROBE.match(text):
        return TextForm(code="probe", identifiers=[])
    for code, form in _FORMS:
        found = form.match(text)
        if found:
            return TextForm(code=code, identifiers=_held(graph, found.groups()))
    # An ID and a symbol joined by a line, as tables of counts name their rows: only where both are held.
    joined = text.split("_")
    if len(joined) > 1 and len(held := _held(graph, joined)) == len(joined):
        return TextForm(code="holds_identifiers", identifiers=held)
    parts = [part for part in _BETWEEN.split(text) if part]
    # A number in a sentence is no gene's: it counts only where every part is held.
    held = _held(graph, parts)
    if len(held) < len(set(parts)):
        held = [part for part in held if not part.isdigit() and not part.islower()]
    return TextForm(code="holds_identifiers", identifiers=held[:_HELD_MOST]) if len(parts) > 1 and held else None


def _held(graph: TheGraph, texts: Iterable[str | None], suffix: str = "") -> list[str]:
    """Return those of some texts that the graph holds, as an identifier of any kind, each once."""
    return [
        f"{text}{suffix}"
        for text in dict.fromkeys(texts)
        if text and (text in graph.nodes or graph.versions_of(text.partition(".")[0]) or graph.name_candidates(text))
    ]


def _authorities(graph: TheGraph) -> list[str]:
    """Return the databases of the organism's name authorities whose numbers the graph holds (``HGNC``)."""
    labels = SYMBOL_DATABASES.get(graph.organism or "", ())
    return [database for database, label in graph.label_names.items() if label in labels]


def authority_id(graph: TheGraph, gene: str, release: int) -> dict[str, str] | None:
    """Return the record of a gene at the organism's name authority.

    Args:
        graph: The graph.
        gene: An Ensembl gene ID with its version.
        release: The release.

    Returns:
        dict[str, str] | None: ``database`` (``HGNC``) and ``id``, as it writes it (``HGNC:11998``); ``None`` where the
        graph holds none.
    """
    databases = _authorities(graph)
    keys = [key for key in graph.keys_of(gene, release) if key.database in databases]
    keys.sort(key=lambda key: databases.index(key.database))
    return {"database": keys[0].database, "id": keys[0].accession} if keys else None


def _numbered_genes(graph: TheGraph, database: str, number: str) -> list[str]:
    """Return the symbols of the genes with a number at a name authority, at the last release that has it."""
    for text in (f"{database}:{number}", number):
        key = RecordKey(database, text)
        releases = graph.key_releases(key)
        if releases:
            last = max(releases)
            labels = SYMBOL_DATABASES.get(graph.organism or "", ())
            return sorted(
                {
                    match.name
                    for holder in graph.holders_of_key(key, last, own=True)
                    for match in names.names_of(graph, holder.gene, last)
                    if match.database in labels and not match.synonym
                }
            )
    return []


def current_version(graph: TheGraph, text: str, read: str | None, release: int) -> str | None:
    """Return the version of an accession at a release, where the text gives another one.

    Args:
        graph: The graph.
        text: The text, as sent (``NM_000492.3``).
        read: What IDTrack read it as (``NM_000492``).
        release: The release.

    Returns:
        str | None: The accession with the version its database gives it there (``NM_000492.4``); ``None`` where the
        text gives that one or none, or where the database's number counts the edits of its entry.
    """
    asked, point, version = text.strip().rpartition(".")
    if read is None or not point or not version.isdigit() or asked.casefold() != read.casefold():
        return None
    if read not in graph.nodes:  # a name the graph holds as a synonym alone: the number made it a copy, no version
        return None
    counters = graph.edit_counter_databases()
    versions = {
        number
        for database in {database for _, link in graph.xref_edges(read) for database in link.databases} - counters
        for number, releases in graph.accession_versions(read, database).items()
        if releases >> release & 1
    }
    return f"{read}.{max(versions)}" if versions and int(version) not in versions else None


#: The genes whose entries tell whether a database gives a gene one: so many that have an entry are counted, and this
#: share of them has one alone (of the human graph's databases, 98 of 100 genes at NCBI's and all at UniProt's reviewed
#: entries, and at most 73 of 100 at any other of proteins or transcripts).
_ENTRIES_COUNTED = 200
_ONE_ENTRY = 0.9


def ncbi_number_in(text: str | None) -> str | None:
    """Return NCBI's number in a name that NCBI makes of it for a gene without a symbol (``LOC7157``), or ``None``."""
    found = _LOC.match(text or "")
    return found[1] if found else None


def is_other_entry(graph: TheGraph, result: ConversionResult, single: Callable[[str], bool]) -> bool:
    """Return whether the identifier of an answer was another entry of its database than the one of the answer's gene.

    Its database does not link it to the answer's gene at the target release, gave the gene read a second entry beside
    it, gives the answer's gene that one still, and gives a gene one entry as a rule. An entry merged into another
    leaves its gene to it: the two do not stand there together. Whether another gene has the identifier there is not
    asked here: :py:mod:`idtrack_web_api.certainty` names that gene.

    Args:
        graph: The graph.
        result: The conversion.
        single: Whether a database gives a gene one entry as a rule at the target release
            (:py:func:`gives_one_entry`).

    Returns:
        bool: ``False`` where the database gives genes several entries, or the answer has no gene or several.
    """
    text, read, to = result.graph_id, result.read_at, result.to_release
    if text is None or read is None or read.last == to or len(result.answer_genes) != 1:
        return False
    if text not in graph.nodes or graph.node_type(text) != _ids.EXTERNAL:
        return False
    for database in result.from_databases:
        if database in graph.label_databases:
            continue
        kept = names.entries_of(graph, result.answer_genes[0], database, to)
        then = {entry for gene in result.answer_read for entry in names.entries_of(graph, gene, database, read.last)}
        if text in then and text not in kept and kept & then and single(database):
            return True
    return False


class Served(NamedTuple):
    """The releases at which each kind of link holds on the assembly that serves them, a row for each of its databases.

    ``store`` is the graph's own table of links, whose column ``e_ref`` names a link's kind (``connection``).
    """

    store: _Store
    connection: NDArray[np.int_]
    database: NDArray[np.str_]
    holds: NDArray[np.bool_]

    def at(self, release: int, database: str | None = None) -> NDArray[np.bool_]:
        """Return for each kind of link whether it holds at a release, by a database (``None``: by any)."""
        rows = self.holds[:, release]
        if database is not None:
            rows = rows & (self.database == database)
        found = np.zeros(len(self.store.connections), dtype=bool)
        found[self.connection[rows]] = True
        return found


def served(graph: TheGraph) -> Served:
    """Return the releases at which each kind of link of a graph holds.

    Args:
        graph: The graph.

    Returns:
        Served: The table.
    """
    store = graph._frozen()  # noqa: SLF001 - the links as columns; the public way gives them node by node
    line = {int(assembly): releases for assembly, releases in graph.serving_line.items()}
    rows = [
        (number, database, served_mask(connection.items, line, database))
        for number, connection in enumerate(store.connections)
        for database in connection.databases
    ]
    holds = np.zeros((len(rows), max(graph.releases) + 1), dtype=bool)
    for row, (_, _, mask) in enumerate(rows):
        holds[row, list(ReleaseSet.from_mask(mask))] = True
    return Served(store, np.array([row[0] for row in rows]), np.array([row[1] for row in rows]), holds)


def gives_one_entry(graph: TheGraph, links: Served, database: str, release: int) -> bool:
    """Return whether a database gives a gene one entry as a rule, by the first genes of the graph that have one.

    The entries of a gene are those of :py:func:`idtrack_web_api.names.entries_of`. They are counted from the
    database's own links, all at once in the columns the graph keeps them in: gene by gene, a database that has few
    genes was looked for in all of them, for 15 to 30 s of one answer.

    Args:
        graph: The graph.
        links: Where its links hold (:py:func:`served`).
        database: The database.
        release: The release.

    Returns:
        bool: Whether nine of ten genes that have an entry there have one alone; ``False`` where none has any.
    """
    store, holds, given = links.store, links.at(release), links.at(release, database)
    part = np.array([kind in PARTS for kind in store.node_types])[store.ntype]
    link = store.e_kind == _KIND_XREF
    own = np.flatnonzero(link & given[np.where(link, store.e_ref, 0)])
    own = own[~part[store.e_src[own]]]
    entry, holder = store.e_src[own], store.e_dst[own]
    # A transcript's entries and a protein's are its gene's: each is led up the links that hold at the release.
    genes, entries = [], []
    while len(holder):
        genes.append(holder[~part[holder]])
        entries.append(entry[~part[holder]])
        entry, holder = entry[part[holder]], holder[part[holder]]
        first = store.out_ptr[holder]
        many = store.out_ptr[holder + 1] - first
        up = np.repeat(first - np.cumsum(many) + many, many) + np.arange(many.sum())
        entry = np.repeat(entry, many)
        kept = link[up]
        kept[kept] = holds[store.e_ref[up[kept]]]
        entry, holder = entry[kept], store.e_dst[up[kept]]
    if not genes:
        return False
    pairs = np.unique(np.stack([np.concatenate(genes), np.concatenate(entries)]), axis=1)
    counts: list[int] = []
    for gene, count in zip(*np.unique(pairs[0], return_counts=True), strict=True):
        name = store.names[gene]
        if graph.node_type(name) == _ids.GENE and release in graph.active_releases(name):
            counts.append(int(count))
            if len(counts) == _ENTRIES_COUNTED:
                break
    return bool(counts) and counts.count(1) >= _ONE_ENTRY * len(counts)


__all__ = [
    "TEXT_FORMS",
    "TextForm",
    "authority_id",
    "current_version",
    "form_of",
    "gives_one_entry",
    "is_other_entry",
    "ncbi_number_in",
    "served",
]
