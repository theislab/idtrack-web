"""The evidence of an answer a reader should weigh before trusting it: the API's reading of IDTrack's own fields.

IDTrack's result says how it read the identifier, which path each candidate took and how the candidates were ranked; it
does not say which of those facts make an answer one to review. The API reads them by the rules below, each a general
rule stated by what the fields mean (never a list of identifiers), and adds the result's ``cautions``: one item per
class of evidence that holds, each with its ``code`` (``cautions`` of ``GET /api/v1/vocabulary`` gives its meaning), its
``tone`` (``caution``: it changes how far the answer can be trusted; ``note``: an exact fact about it that is no fault),
a sentence with the result's own values, and, where IDTrack documents a limitation of that class, the address of that
section of the document of limitations the site cites (:py:mod:`idtrack_web_api.limitations`), and, where a conversion
answers what the mark doubts, that conversion (ask). This module is the one source of these classes: the page shows the
marks the API sends. A mark says only what the result's fields (and IDTrack's public calls it names) show.

The rules read the best answer: the candidates marked best, and the steps of their paths. A search is always made with
its path (a request without ``explain`` gets the result without it), so every rule holds for every answer; which
rules read the path is said per code (:py:data:`CAUTIONS`).
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Literal

from idtrack.ids import NUMBERED_SUFFIX

from idtrack_web_api import limitations
from idtrack_web_api.adapter import COPY_SUFFIX_WORDS

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

Tone = Literal["caution", "note"]

#: Every class of evidence: its tone, what it means (the vocabulary's text), and every section of IDTrack's limitations
#: that can describe one of its marks (anchors, keys of :py:data:`idtrack_web_api.limitations.SECTIONS`): a mark names
#: the one that applies to its answer (the only one, where the class has one), or none.
CAUTIONS: dict[str, tuple[Tone, str, tuple[str, ...]]] = {
    "bridge": (
        "caution",
        (
            "The best answer is reached through a bridge: where Ensembl's history gives the gene no successor "
            "(walking back: no predecessor), the walk passes to another gene that carried the same id after it "
            "(before it), where their places overlap or cannot be compared (the path's `bridges` give each check). "
            "That is IDTrack's inference, not Ensembl's record."
        ),
        ("answers-that-only-a-bridge-reaches",),
    ),
    "bridge_beside": (
        "caution",
        (
            "A bridge on the best answer's path joins two genes that both exist at one release: the gene it enters "
            "lived beside the gene it leaves rather than after it. A bridge's gene is a plausible successor at that "
            "place, not one that Ensembl's history proves, and here the two genes overlap in time."
        ),
        ("answers-that-only-a-bridge-reaches",),
    ),
    "bridge_rival": (
        "caution",
        (
            "The bridge taken enters the gene nearest in releases, while another gene, reached by a bridge from the "
            "same gene through ids the bridge taken does not pass, ranks below by the bridge's gap alone."
        ),
        ("a-retired-gene-whose-accession-another-gene-holds-today",),
    ),
    "runner_named": (
        "caution",
        (
            "At the target release, the name typed is the organism's name authority's symbol of a gene outside the "
            "best answer (IDTrack's `genes_named`), and no gene of the best answer carries it: the name was followed "
            "with its gene from the release it was read at, or ranked by the candidates' evidence at that release, and "
            "at the target release the authority gives it to another gene."
        ),
        (
            "a-symbol-of-the-name-authority-can-answer-another-gene",
            "among-the-successors-of-a-split-the-best-answer-does-not-look-at-the-old-place",
            "without-a-release-a-string-is-what-it-means-today",
            "symbols-typed-in-small-letters-where-symbols-are-written-in-capitals",
        ),
    ),
    "name_elsewhere": (
        "caution",
        (
            "The name is read through several databases at the release read, but the best answer through some of them "
            "only, and no gene of it has the name from a name authority or as Ensembl's display name: the databases "
            "left out give the name to other genes (ranked below, or among the copies set apart)."
        ),
        ("a-name-that-another-source-gives-another-gene",),
    ),
    "own_continuation": (
        "caution",
        (
            "The best answer's path leaves the entry gene's stable id while the id itself lived on: a candidate ranked "
            "below follows the id to a later version, and a branch outranks the id's own continuation."
        ),
        ("a-branch-can-outrank-the-gene-s-own-continuation",),
    ),
    "projected_symbols": (
        "note",
        (
            "The database asked is a symbol database of the graph that is not the organism's name authority: it holds "
            "another authority's symbols as Ensembl projects them onto the organism's genes."
        ),
        (),
    ),
    "places_apart": (
        "caution",
        (
            "A step of Ensembl's history on the best answer's path joins two genes that do not lie at one place: the "
            "walk follows Ensembl's record, which moved the gene."
        ),
        ("an-id-that-ensembl-moves-to-another-place",),
    ),
    "places_unknown": (
        "caution",
        (
            "A bridge of the best answer's path joins genes that never lie on one assembly at the same time, and "
            "nothing tells them apart (a sequence of one name, or a scaffold): their places cannot be compared, so the "
            "bridge was taken without a check of places. Where the graph holds no mapping of Ensembl's between the "
            "two assemblies, genes across the change are told apart only by the names of their chromosomes."
        ),
        ("places-across-an-assembly-change",),
    ),
    "history_places_unknown": (
        "note",
        (
            "A step of Ensembl's history on the best answer's path joins genes that never lie on one assembly at the "
            "same time, and nothing tells them apart (a sequence of one name, or a scaffold): their places cannot be "
            "compared. The walk follows Ensembl's record, as at every step of its history."
        ),
        (),
    ),
    "outside_reference": (
        "caution",
        (
            "Every gene of the best answer lies outside the reference sequence at the target release (on a haplotype, "
            "a patch or an alternative locus): the answer holds no gene of the reference sequence."
        ),
        ("copies-on-patches-and-alternative-loci",),
    ),
    "bare_number": (
        "caution",
        (
            "The identifier is a bare number, read in every database whose ids are numbers, and the graph holds it "
            "only at an earlier release than the target: it was read as an id of a database of that time, which may "
            "not be the one meant. Name the database as `from_database` to read it in one database only."
        ),
        ("numbers-that-several-numbering-schemes-share",),
    ),
    "unscored": (
        "caution",
        ("The best answer's path holds history steps between two different stable ids to which Ensembl gave no score."),
        (),
    ),
    "final_other_release": (
        "caution",
        (
            "The id in the database asked is attached, at the target release, to a transcript or translation the gene "
            "had at another release, not to the gene itself."
        ),
        (),
    ),
    "read_at_another_release": (
        "caution",
        (
            "The graph does not hold the identifier at the release given; it was read at another release, where the "
            "graph holds it: the answer is what the identifier meant there."
        ),
        (),
    ),
    "match_synonym": (
        "caution",
        "The identifier was read as a synonym, not as the name or id itself.",
        (
            "symbols-typed-in-small-letters-where-symbols-are-written-in-capitals",
            "single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol",
        ),
    ),
    "match_copy": (
        "caution",
        f"The item was read as the copy of another item of the batch (a name with {COPY_SUFFIX_WORDS}).",
        ("single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol",),
    ),
    "match_case": (
        "caution",
        "The identifier matched only without letter case.",
        (),
    ),
    "match_separator": (
        "caution",
        "The identifier matched only with its separators taken as one.",
        (),
    ),
    "match_version_newer_than_graph": (
        "caution",
        ("The identifier's version is newer than any version the graph holds: it was read as the latest version held."),
        (),
    ),
    "other_release": (
        "caution",
        (
            "At other releases the same string is read otherwise (as another id, or matched another way) and answers "
            "other genes than the best answer, part of it, or none: a list made at that time means those. Read it at "
            "such a release (`from_release`) to have what it meant then."
        ),
        ("without-a-release-a-string-is-what-it-means-today",),
    ),
    "other_release_same_gene": (
        "note",
        (
            "At other releases the same string is read otherwise (as another id, or matched another way) but answers "
            "the same genes as the best answer: the release a list was made at does not change its answer."
        ),
        (),
    ),
    "other_reading": (
        "caution",
        "The same string is also read as another id, with another answer.",
        ("single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol",),
    ),
    "listed_as_copy": (
        "note",
        (
            "The best answer is also listed among the copies the result sets apart (`alternative_locus_genes`): the "
            "answer is the gene, and code that drops the genes of that list would drop it."
        ),
        (
            "copies-on-patches-and-alternative-loci",
            "the-grch37-gene-ids-of-lrg-records-list-their-answer-among-the-copies",
        ),
    ),
    "number_read": (
        "note",
        (
            "The identifier is a bare number, read in every database whose ids are numbers; name the database as "
            "`from_database` to read it in one database only."
        ),
        ("numbers-that-several-numbering-schemes-share",),
    ),
    "one_gene": (
        "note",
        (
            "The targets are every id the best gene carries in the database asked: IDTrack converts at the level of "
            "the gene, not the counterpart of the identifier alone."
        ),
        (),
    ),
    "split_ranked": (
        "note",
        (
            "The runner-up leaves the best answer's path where Ensembl's history branches (a split; walking back, the "
            "genes that merged), and Ensembl's scores or the candidates' annotation decided between them: IDTrack "
            "ranks the successors of a split (walking back, its ancestors) by these, not by which of them lies where "
            "the gene the walk comes from lies."
        ),
        ("among-the-successors-of-a-split-the-best-answer-does-not-look-at-the-old-place",),
    ),
    "also_read_same_step": (
        "note",
        "The same string is also read as another id at the same step.",
        (),
    ),
    "match_version_not_judged": (
        "note",
        "The identifier's version was not judged (`version_not_judged`).",
        (),
    ),
    "match_unicode": (
        "note",
        "The identifier was read after a Unicode normalisation.",
        (),
    ),
    "match_punctuation": (
        "note",
        "The identifier was read with punctuation removed.",
        (),
    ),
    "match_par_y": (
        "note",
        "A gene's copy on the Y chromosome's pseudoautosomal region was read as its gene.",
        (),
    ),
    "match_lrg": (
        "note",
        "An LRG record was read as its gene.",
        (),
    ),
    "cross_reference": (
        "note",
        (
            "The answer is read through, or answers in, a database of accessions (`kind` `accession` of `GET "
            "/api/v1/organisms/{organism}/databases`): its ids reach the graph as Ensembl's cross-references, so an "
            "id answers the gene Ensembl gives it, also where the database's own file gives it another gene, or none."
        ),
        ("ensembl-s-cross-references-against-the-databases-own-files",),
    ),
    "target_at_other_releases": (
        "note",
        (
            "No gene of the answer has an id in the database asked at the target release (`no_target`), but the "
            "database gives the gene ids at other releases: those releases are named, and the latest of them asked."
        ),
        # IDTrack's documented case of a database that names a gene at some releases only. The answer alone cannot
        # tell that case from a database that simply names the gene later, so a mark names no section of its own.
        ("mgi-s-symbols-of-mouse-releases-48-to-54-that-are-havana-ids",),
    ),
    "lowest_score": (
        "note",
        (
            "The lowest of Ensembl's mapping scores on the best answer's path, stated exactly (the candidate's score "
            "is the product of the scores along its path)."
        ),
        (),
    ),
}


#: The codes whose rule reads the path (its steps, nodes or bridges).
PATH_CODES = frozenset(
    {
        "bridge_beside",
        "bridge_rival",
        "own_continuation",
        "places_apart",
        "places_unknown",
        "history_places_unknown",
        "outside_reference",
        "split_ranked",
        "lowest_score",
    }
)
#: The anchor that replaces ``copies-on-patches-and-alternative-loci`` for an LRG record's gene id (IDTrack documents
#: that class apart).
_LRG_COPY = "the-grch37-gene-ids-of-lrg-records-list-their-answer-among-the-copies"
_HISTORY = frozenset({"history", "self_loop"})
_SPLITS = frozenset({"split", "split_and_merge"})
_NUMBER = re.compile(r"^([0-9]+)(?:\.([0-9]+))?$")
_STABLE = re.compile(r"^(ENS[A-Z]*[GTP][0-9]+)\.[0-9]+$")
_MATCH_NOTES = {
    "unicode": ("match_unicode", "Unicode normalised"),
    "punctuation": ("match_punctuation", "punctuation removed"),
    "par_y": ("match_par_y", "Y copy read as its gene"),
    "lrg": ("match_lrg", "LRG record read as its gene"),
}
#: The most genes whose symbols one result's rules look up (a page shows far fewer).
SYMBOLS_MAX = 200


@dataclass(frozen=True)
class Facts:
    """What the rules read beside the result: the organism's symbol databases, who holds a name, genes' symbols.

    Attributes:
        symbol_databases: The organism's symbol databases in IDTrack's order (``idtrack.organisms.SYMBOL_DATABASES``):
            the first a conversion to a release can end in is the organism's name authority there.
        authority_at: The organism's name authority at a release, or ``None`` where the graph holds none there.
        holders: The genes to which a database gives a name (not as a synonym, in any letter case) at a release, each
            with the first release from which it holds the name there without a break and the name as the database
            spells it at the release (IDTrack's ``genes_named``).
        symbols_of: The symbols of genes at a release in a database: the best targets of IDTrack's conversion of each
            gene (read at that release, to it, without bridges), as the page shows a gene's symbol.
        asked: The database the conversion asked for (``None``: Ensembl genes).
        mappings: The pairs of assemblies (earlier, later) whose mapping of Ensembl's the graph carried places by (the
            graph's record, ``assembly_mappings``).
        assembly_names: Each assembly's name (``GET /api/v1/organisms/{organism}``).
        kinds: Each database's kind (``kind`` of ``GET /api/v1/organisms/{organism}/databases``).
        spellings: The spellings that databases give a name of the graph at a release, each with whether it is a
            synonym there (IDTrack's ``genes_named`` in any letter case).
        held_at: The releases at which a database gives a gene (any version of its stable id) an id, not as a synonym
            (IDTrack's ``names_of``).
        held_in: The databases that give a gene (any version of its stable id) an id at a release, not as a synonym,
            and that a conversion to that release can end in (IDTrack's ``names_of`` and ``final_databases``), in the
            order IDTrack lists the release's final databases.
        forms: Each database's form (``form`` of ``GET /api/v1/organisms/{organism}/databases``: ``gene``,
            ``transcript``, ``translation``).
    """

    symbol_databases: tuple[str, ...] = ()
    authority_at: Callable[[int], str | None] = lambda _release: None
    holders: Callable[[str, str, int], dict[str, tuple[int, str]]] = lambda _name, _database, _release: {}
    symbols_of: Callable[[list[str], int, str], dict[str, list[str]]] = lambda _genes, _release, _database: {}
    asked: str | None = None
    mappings: frozenset[tuple[int, int]] = frozenset()
    assembly_names: Mapping[int, str] = field(default_factory=dict)
    kinds: Mapping[str, str] = field(default_factory=dict)
    spellings: Callable[[str, int], list[tuple[str, bool]]] = lambda _name, _release: []
    held_at: Callable[[str, str], list[int]] = lambda _gene, _database: []
    held_in: Callable[[str, int], list[str]] = lambda _gene, _release: []
    forms: Mapping[str, str] = field(default_factory=dict)


def limitation_url(anchor: str | None) -> str | None:
    """Return the address of a section of IDTrack's limitations in the document the site cites (``None`` for none).

    Args:
        anchor: The section's anchor (a key of :py:data:`idtrack_web_api.limitations.SECTIONS`).

    Returns:
        str | None: The address.
    """
    return None if anchor is None else limitations.url(anchor)


def _code(value: Any) -> str:
    return f"`{value}`"


def _list(items: list[str]) -> str:
    """Return items as words: ``A, B and C``."""
    if len(items) <= 1:
        return items[0] if items else ""
    return f"{', '.join(items[:-1])} and {items[-1]}"


def _plural(count: int, one: str, many: str | None = None) -> str:
    return f"{count} {one if count == 1 else (many or one + 's')}"


#: The letters whose names begin with a vowel sound, which an initialism read letter by letter begins with.
_VOWEL_LETTERS = frozenset("AEFHILMNORSX")
#: Beginnings of words written with a vowel but spoken with a consonant (``a UniProt``, ``a one``, ``a European``).
_CONSONANT_SOUNDS = ("uni", "use", "usu", "eu", "one")


def _article(word: str) -> str:
    """Return the indefinite article of a word by its first sound: ``an EntrezGene id``, ``an NCBI``, ``a UniProt``.

    An initialism (two capitals first) is read by its letters' names; any other word by its first letter, but for the
    beginnings that a vowel spells with a consonant's sound.
    """
    text = word.strip("`")
    if len(text) >= 2 and text[0].isupper() and text[1].isupper():
        return "an" if text[0] in _VOWEL_LETTERS else "a"
    if text[:1].lower() in {"a", "e", "i", "o", "u"} and not text.lower().startswith(_CONSONANT_SOUNDS):
        return "an"
    return "a"


#: The dash between a run's first and last release (an en dash, as the site writes every range).
RANGE_DASH = "\N{EN DASH}"


def _ranges(releases: list[int]) -> str:
    """Return releases as runs, a run's ends joined by :py:data:`RANGE_DASH`: ``52`` dash ``60, 70``."""
    runs: list[list[int]] = []
    for release in sorted(releases):
        if runs and release == runs[-1][1] + 1:
            runs[-1][1] = release
        else:
            runs.append([release, release])
    return ", ".join(str(a) if a == b else f"{a}{RANGE_DASH}{b}" for a, b in runs)


def _rank_words(ranks: list[int]) -> str:
    return f"rank {ranks[0]}" if len(ranks) == 1 else f"ranks {_ranges(ranks)}"


def _active(active: list[Any]) -> str:
    return ", ".join(f"{a} on" if b is None else str(a) if a == b else f"{a}{RANGE_DASH}{b}" for a, b in active)


def _shared(left: list[Any], right: list[Any]) -> tuple[int, int | None] | None:
    """Return the first and last release at which two lives hold (``None`` last: both still active), or ``None``."""
    first: int | None = None
    last: int | None = None
    still = False
    for a0, a1 in left:
        for b0, b1 in right:
            low = max(a0, b0)
            high = min(math.inf if a1 is None else a1, math.inf if b1 is None else b1)
            if low > high:
                continue
            first = low if first is None else min(first, low)
            if math.isinf(high):
                still = True
            else:
                last = int(high) if last is None else max(last, int(high))
    if first is None:
        return None
    return first, None if still else last


def _stable(identifier: str | None) -> str | None:
    """Return an Ensembl id's stable id without its version (``ENSG00000141510.5``: ``ENSG00000141510``)."""
    if identifier is None:
        return None
    found = _STABLE.match(identifier)
    return found.group(1) if found else identifier


def _active_at(node: dict[str, Any] | None, release: int) -> bool:
    return node is not None and any(release >= a and (b is None or release <= b) for a, b in node.get("active", []))


@dataclass
class _Context:
    """One result's best answer, and what the rules work out from it once."""

    result: dict[str, Any]
    facts: Facts
    bests: list[dict[str, Any]] = field(default_factory=list)
    steps: list[dict[str, Any]] = field(default_factory=list)
    nodes: dict[str, dict[str, Any]] = field(default_factory=dict)
    explained: bool = False

    def __post_init__(self) -> None:
        r = self.result
        self.bests = [c for c in r.get("candidates", []) if c.get("best")]
        path = r.get("path") or {}
        self.nodes = {n["id"]: n for n in path.get("nodes") or []}
        seen: set[int] = set()
        for candidate in _distinct(self.bests):
            for index in [*candidate.get("path", []), *candidate.get("final_path", [])]:
                step = self.step(index)
                if step is not None and index not in seen:
                    seen.add(index)
                    self.steps.append(step)
        self.explained = r.get("path") is not None and bool(self.steps)

    @property
    def backward(self) -> bool:
        """Whether the walk goes back in releases (to a target release before the release read)."""
        r = self.result
        frm, to = r.get("from_release"), r.get("to_release")
        return frm is not None and to is not None and to < frm

    def step(self, index: int) -> dict[str, Any] | None:
        steps = (self.result.get("path") or {}).get("steps") or []
        return steps[index] if 0 <= index < len(steps) else None

    def steps_of(self, candidate: dict[str, Any]) -> list[dict[str, Any]]:
        indices = [*candidate.get("path", []), *candidate.get("final_path", [])]
        return [s for s in (self.step(i) for i in indices) if s is not None]

    def event(self, step: dict[str, Any]) -> str:
        """A history step in Ensembl's direction: its releases and its earlier and later ids."""
        r = self.result
        old, new = step.get("old_release"), step.get("new_release")
        source, target = self.nodes.get(step.get("source") or ""), self.nodes.get(step["target"])
        backward = False
        if old is not None and new is not None:
            if _active_at(source, old) and _active_at(target, new):
                backward = False
            elif _active_at(source, new) and _active_at(target, old):
                backward = True
            else:
                start = r.get("from_release") if r.get("from_release") is not None else r.get("to_release")
                backward = r.get("to_release", 0) < (start or 0)
        earlier, later = (step["target"], step.get("source")) if backward else (step.get("source"), step["target"])
        none = "—"
        return (
            f"releases {none if old is None else old} → {none if new is None else new} "
            f"({_code(earlier or none)} → {_code(later or none)})"
        )


def _distinct(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return the candidates of distinct paths to their gene, the first of each (a gene's targets share one path)."""
    seen: set[tuple[int, ...]] = set()
    out = []
    for candidate in candidates:
        key = tuple(candidate.get("path", []))
        if key not in seen:
            seen.add(key)
            out.append(candidate)
    return out


def _bridges_taken(c: _Context, candidate: dict[str, Any]) -> list[tuple[str, str]]:
    """The bridges a candidate's path takes: the gene each leaves and the gene it enters, in the walk's order."""
    steps = c.steps_of(candidate)
    out = []
    for i, near in enumerate(steps):
        if near.get("kind") != "bridge_near" or near.get("source") is None:
            continue
        far = next((s for s in steps[i + 1 :] if s.get("kind") == "bridge_far"), None)
        if far is not None:
            out.append((near["source"], far["target"]))
    return out


def _best_bridges(c: _Context) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for candidate in _distinct(c.bests):
        for pair in _bridges_taken(c, candidate):
            if pair not in out:
                out.append(pair)
    return out


Mark = dict[str, Any]


#: The fewest and the most words of a mark's line (:py:func:`words`): one sentence that says what is doubtful and why.
LINE_WORDS = (8, 24)


def words(text: str) -> int:
    """Return the words of a line as a reader counts them: a code span, a range or a number is one word.

    Args:
        text: The line.

    Returns:
        int: The count.
    """
    return len(re.sub(r"`[^`]*`", "x", text).split())


def _mark(code: str, label: str, text: str, line: str, **extra: Any) -> Mark:
    """A mark of a class: its code, its words (a label, the whole sentence, one line); ``limitation``: an anchor."""
    return {"code": code, "label": label, "text": text, "line": line} | extra


def _sentence(text: str) -> str:
    """Return a line as a sentence: its first letter a capital (a code span left as written), one full stop."""
    text = text.strip().rstrip(".")
    return (text if text.startswith("`") else text[:1].upper() + text[1:]) + "."


def _runs(releases: list[int], most: int = 3) -> str:
    """Return releases as at most *most* runs (:py:func:`_ranges`); more runs as their span and count."""
    text = _ranges(releases)
    runs = text.count(",") + 1
    if runs <= most:
        return text
    ordered = sorted(releases)
    return f"{ordered[0]} to {ordered[-1]} ({runs} runs)"


def _bridge(c: _Context) -> list[Mark]:
    bridged = [x for x in c.bests if x.get("bridges", 0) > 0]
    if not bridged or c.result.get("no_target"):
        return []
    most = max(x["bridges"] for x in bridged)
    through = list(dict.fromkeys(s["target"] for s in c.steps if s.get("kind") == "bridge_near"))
    return [
        _mark(
            "bridge",
            f"through {_plural(most, 'bridge')}",
            f"The best answer is reached through {_plural(most, 'bridge')}"
            + (f" (through {', '.join(map(_code, through))})" if through else "")
            + f": where Ensembl's history gives the gene no {'predecessor' if c.backward else 'successor'}, the walk "
            f"passes to another gene that carried the same id {'before' if c.backward else 'after'} it, where their "
            "places overlap or cannot be compared. That is IDTrack's inference, not Ensembl's record.",
            f"Through {_plural(most, 'bridge')}: that is IDTrack's inference, not Ensembl's record.",
        )
    ]


def _bridge_beside(c: _Context) -> list[Mark]:
    if not c.explained or c.result.get("no_target"):
        return []
    beside: list[str] = []
    spans: list[str] = []
    for source, target in _best_bridges(c):
        left, right = c.nodes.get(source), c.nodes.get(target)
        if left is None or right is None:
            continue
        both = _shared(left.get("active", []), right.get("active", []))
        if both is None:
            continue
        at = f" {both[0]}" if both[0] == both[1] else f"s {_active([list(both)])}"
        text = (
            f"{_code(left['label'])} (releases {_active(left.get('active', []))}) and {_code(right['label'])} "
            f"(releases {_active(right.get('active', []))}) both exist at release{at}"
        )
        if text not in beside:
            beside.append(text)
        span = (
            f"from {both[0]} on"
            if both[1] is None
            else f"at {both[0]}"
            if both[0] == both[1]
            else f"at {both[0]}{RANGE_DASH}{both[1]}"
        )
        if span not in spans:
            spans.append(span)
    if not beside:
        return []
    when = _list(spans[:3]) + (f" and {len(spans) - 3} more" if len(spans) > 3 else "")
    return [
        _mark(
            "bridge_beside",
            "the bridge joins two genes of one time"
            if len(beside) == 1
            else f"{len(beside)} bridges join genes of one time",
            f"{'; '.join(beside)}: the bridge joins two genes that lived side by side, so the gene it enters is not "
            "one that came after the gene it leaves. A bridge's gene is a plausible successor at that place, not one "
            "that Ensembl's history proves.",
            f"The bridge joins two genes that coexisted {when}: a plausible successor, not one Ensembl's history "
            "proves."
            if len(beside) == 1
            else f"{len(beside)} bridges join genes that coexisted ({when}): plausible successors, not ones Ensembl's "
            "history proves.",
        )
    ]


def _bridge_rival(c: _Context) -> list[Mark]:
    r = c.result
    best = next((x for x in c.bests if x.get("bridges", 0) > 0), None)
    if best is None or r.get("no_target") or not c.explained or r.get("decided_by") != "bridge_gap":
        return []
    runner = next((x for x in r.get("candidates", []) if not x.get("best") and x.get("bridges", 0) > 0), None)
    if runner is None:
        return []
    records = (r.get("path") or {}).get("bridges") or []

    def through(candidate: dict[str, Any]) -> list[str]:
        pairs = _bridges_taken(c, candidate)
        return [
            item[0]
            for b in records
            if b.get("taken") and (b.get("source"), b.get("target")) in pairs
            for item in b.get("through", [])
        ]

    taken = set(through(best))
    own = [i for i in dict.fromkeys(through(runner)) if i not in taken]
    if not own:
        return []

    def label(identifier: str) -> str:
        return str(c.nodes.get(identifier, {}).get("label", identifier))

    to = r["to_release"]
    first = label(next((i for i in own if c.nodes.get(i, {}).get("kind") == "external"), own[0]))
    shown = ", ".join(_code(label(i)) for i in own[:6]) + (f" and {len(own) - 6} more" if len(own) > 6 else "")
    rank = r["candidates"].index(runner) + 1
    return [
        _mark(
            "bridge_rival",
            "another gene shares the bridged gene's ids",
            f"The bridge taken enters the gene nearest in releases. {_code(runner['target'])} (rank {rank}), a gene at "
            f"release {to}, is reached by a bridge from the same gene through ids the bridge taken does not pass: "
            f"{shown}. It ranks below only by the bridge's gap in releases ({runner.get('bridge_gap')} against "
            f"{best.get('bridge_gap')}); the criteria before it are equal. Ask by such an id at release {to} to have "
            "the gene that holds it then.",
            f"Another gene, {_code(runner['target'])} (rank {rank}), is reached by a bridge through other ids and "
            "ranks below by the bridge's gap alone.",
            alert=True,
            ask={"words": f"Ask {first} at release {to}", "identifier": first, "from_release": to, "to_release": to},
        )
    ]


def _runner_named(c: _Context) -> list[Mark]:
    """The name typed is, at the target release, the name authority's symbol of a gene outside the best answer."""
    r = c.result
    if not c.bests or r.get("no_target") or r.get("graph_id") is None:
        return []
    to = r["to_release"]
    authority = c.facts.authority_at(to)
    typed = str(r.get("query_id", "")).strip()
    if authority is None or not typed:
        return []
    holders = c.facts.holders(typed, authority, to)
    best_ids = {_stable(x["gene"]) for x in c.bests}
    if not holders or any(_stable(g) in best_ids for g in holders):
        return []
    others = list(holders)
    ranks = {_stable(g): i + 1 for i, g in reversed(list(enumerate(x["gene"] for x in r.get("candidates", []))))}
    if authority == (r.get("final_database") or c.facts.asked):  # the targets are the symbols: nothing to ask
        symbols: dict[str, list[str]] = {}
        for x in c.bests:
            symbols.setdefault(x["gene"], [])
            if x["target"] not in symbols[x["gene"]]:
                symbols[x["gene"]].append(x["target"])
    else:
        symbols = c.facts.symbols_of(list(dict.fromkeys(x["gene"] for x in c.bests))[:SYMBOLS_MAX], to, authority)
    best_names = []
    for gene in dict.fromkeys(x["gene"] for x in c.bests):
        own = symbols.get(gene, [])
        best_names.append(
            f"{_code(gene)} carries {', '.join(map(_code, own))}" if own else f"{_code(gene)} carries none"
        )

    def holder(gene: str) -> str:
        rank = ranks.get(_stable(gene))
        where = f"rank {rank}" if rank is not None else "not among the candidates"
        return f"{_code(gene)} ({where}; since release {holders[gene][0]})"

    spelt = list(dict.fromkeys(name for _, name in holders.values()))

    frm = r.get("from_release")
    at_own = frm == to
    split = any(s.get("kind") == "history" and s.get("reason") in _SPLITS for s in c.steps)
    case_only = typed not in spelt  # the authority writes the name in another letter case than typed
    ranked = sorted(k for g in others if (k := ranks.get(_stable(g))) is not None)
    # IDTrack's order of reading a string (its documentation, "How a string is read"): its exact names, then its exact
    # synonyms, before any reading without letter case. A string read exactly as a synonym, whose authority's gene
    # holds the name only in another letter case and is no candidate, never reached that gene: no ranking decided.
    match = str(r.get("match") or "").split(":")
    synonym_first = at_own and case_only and not ranked and "synonym" in match and match[-1] == "exact"
    written = f" (written {_list(list(map(_code, spelt)))})" if case_only else ""
    holder_genes = "a gene" if len(others) == 1 else "genes"
    if synonym_first:
        read_as = _list(list(map(_code, dict.fromkeys(x["gene"] for x in c.bests))))
        how = (
            f"{_code(typed)} was read exactly as a synonym of {read_as}; an exact synonym comes before a symbol read "
            f"without letter case, so the gene of {_list(list(map(_code, spelt)))} was not reached."
        )
        line = (
            f"{_code(typed)} was read exactly as a synonym; {authority}'s {_list(list(map(_code, spelt)))} names "
            f"another gene at {to}, which the reading never reached."
        )
    elif at_own:
        how = (
            "IDTrack ranked the best answer first by the evidence of the candidates (Ensembl's display name, then the "
            "support of the name)."
        )
        line = (
            f"At {to}, {authority} gives {_code(typed)}{written} to {holder_genes} "
            + (f"ranked {_ranges(ranked)}" if ranked else "outside the candidates")
            + ": the candidates' evidence put the best answer first."
        )
    else:
        how = (
            f"The name was read at release {frm} and followed with its gene through Ensembl's history to {to}"
            + (", where its gene's successors are ranked by Ensembl's scores" if split else "")
            + f"; at {to} the authority gives the name to another gene."
        )
        line = (
            f"{_code(typed)} was read at {frm} and followed with its gene; at {to}, {authority} gives it to "
            f"{'another gene' if len(others) == 1 else 'other genes'}."
        )
    anchor = (
        "symbols-typed-in-small-letters-where-symbols-are-written-in-capitals"
        if case_only
        else "a-symbol-of-the-name-authority-can-answer-another-gene"
        if at_own
        else "among-the-successors-of-a-split-the-best-answer-does-not-look-at-the-old-place"
        if split
        else "without-a-release-a-string-is-what-it-means-today"
    )
    ask_as = spelt[0] if case_only and len(spelt) == 1 else typed
    return [
        _mark(
            "runner_named",
            f"{authority} gives {_code(typed)}{written} to another gene at {to}",
            f"At release {to}, {authority} gives {_code(typed)}{written} to {_list([holder(g) for g in others])}, "
            f"{holder_genes} outside the best answer; of the best answer, {_list(best_names)}. {how} Ask "
            f"{_code(ask_as)} at release {to} to read the name as it is then.",
            line,
            limitation=anchor,
            alert=True,
            ask={"words": f"Ask {ask_as} at release {to}", "from_release": to, "to_release": to}
            | ({"identifier": ask_as} if ask_as != typed else {}),
        )
    ]


def _name_elsewhere(c: _Context) -> list[Mark]:
    r = c.result
    match = r.get("match") or ""
    if not c.bests or r.get("no_target") or not match or "synonym" in match.split(":"):
        return []
    if any(x.get("authority") or x.get("display_name") for x in c.bests):
        return []
    reached = list(dict.fromkeys(d for x in c.bests for d in x.get("entry_databases", [])))
    if not reached:
        return []
    left = [d for d in r.get("from_databases", []) if d not in reached]
    if not left:
        return []
    below = [
        (x, i + 1)
        for i, x in enumerate(r.get("candidates", []))
        if not x.get("best") and any(d in left for d in x.get("entry_databases", []))
    ]
    copies = len(r.get("alternative_locus_genes") or [])
    where = [
        f"{_plural(len({x['gene'] for x, _ in below}), 'gene')} ranked below ({_rank_words([k for _, k in below])})"
        if below
        else "",
        f"the {_plural(copies, 'copy', 'copies')} on haplotypes, patches or alternative loci the result sets apart"
        if copies
        else "",
    ]
    where = [w for w in where if w]
    authority = c.facts.symbol_databases[0] if c.facts.symbol_databases else None
    source = authority if authority in left else left[0]
    gives = "gives" if len(left) == 1 else "give"
    return [
        _mark(
            "name_elsewhere",
            f"the best answer is read only through {_list(reached)}",
            f"At release {r.get('from_release')}, {_code(r.get('query_id'))} is read through "
            f"{_list(list(r.get('from_databases', [])))}, but the best answer through {_list(reached)} alone: no "
            "gene of "
            f"it has the name from a name authority or as Ensembl's display name. The genes to which {_list(left)} "
            f"{gives} the name are not in the best answer"
            + (f"; they are among {_list(where)}" if where else "")
            + ". Name the database to read the name in it alone.",
            (
                f"The best answer is read only through {_list(reached)}; {_list(left)} {gives} the name to other genes."
                if len(reached) + len(left) <= 4
                else f"The best answer is read through {len(reached)} of the name's {len(reached) + len(left)} "
                "databases; the others give it to other genes."
            ),
            alert=True,
            ask={"words": f"Ask with {source} as the source database", "from_database": source},
        )
    ]


def _own_continuation(c: _Context) -> list[Mark]:
    r = c.result
    frm, to = r.get("from_release"), r.get("to_release")
    if not c.explained or r.get("no_target") or frm is None or to is None or to <= frm:
        return []
    entry = c.bests[0].get("entry_gene") if c.bests else None
    own = _stable(entry)
    if own is None or own == entry:
        return []

    def leaves(candidate: dict[str, Any]) -> dict[str, Any] | None:
        return next(
            (
                s
                for s in c.steps_of(candidate)
                if s.get("kind") in _HISTORY
                and _stable(s.get("source")) == own
                and _stable(s["target"]) != own
                and s.get("old_release") is not None
            ),
            None,
        )

    def lives(candidate: dict[str, Any]) -> int:
        ends: list[int] = [
            int(s["new_release"]) if s.get("new_release") is not None else -1
            for s in c.steps_of(candidate)
            if s.get("kind") in _HISTORY
            and s.get("source") != s["target"]
            and _stable(s.get("source")) == own
            and _stable(s["target"]) == own
        ]
        return max([-1, *ends])

    bests = _distinct(c.bests)
    left = [leaves(x) for x in bests]
    if any(s is None for s in left):
        return []
    left_at = max(s["old_release"] for s in left if s is not None)
    if any(lives(x) > left_at for x in bests):
        return []
    known: dict[tuple[int, ...], int] = {}
    continuing = []
    for i, x in enumerate(r.get("candidates", [])):
        key = tuple(x.get("path", []))
        at = known.setdefault(key, lives(x))
        if not x.get("best") and at > left_at:
            continuing.append(i + 1)
    first = left[0]
    if not continuing or first is None:
        return []
    step = next(
        (
            s
            for k in continuing
            for s in c.steps_of(r["candidates"][k - 1])
            if s.get("kind") in _HISTORY
            and _stable(s.get("source")) == own
            and _stable(s["target"]) == own
            and s.get("source") != s["target"]
        ),
        None,
    )
    ranks = _rank_words(continuing).removeprefix("ranks ").removeprefix("rank ")
    return [
        _mark(
            "own_continuation",
            "the id's own continuation ranks below a branch",
            f"The best answer's path leaves {_code(own)} at {c.event(first)}, while the id itself lived on"
            + (f" ({c.event(step)})" if step else "")
            + f". The candidates that follow the id's own continuation rank {ranks}: IDTrack ranks a branch and the "
            "id's continuation by the product of Ensembl's scores.",
            f"The answer leaves {_code(own)} at {first.get('old_release')}\N{RIGHTWARDS ARROW}"
            f"{first.get('new_release')} while the id lived on; its own continuation ranks {ranks}, by Ensembl's "
            "scores.",
            alert=True,
        )
    ]


def _places_apart(c: _Context) -> list[Mark]:
    if not c.explained:
        return []
    apart = [s for s in c.steps if s.get("kind") in _HISTORY and s.get("places") == "places_apart"]
    if not apart:
        return []
    more = f" ({_plural(len(apart), 'such step')} on the path)" if len(apart) > 1 else ""
    first = apart[0]
    at = f"{first.get('old_release')}\N{RIGHTWARDS ARROW}{first.get('new_release')}"
    one_id = first.get("source") is not None and _stable(first["source"]) == _stable(first["target"])
    joined = (
        f"moves {_code(_stable(first['target']))} to another place"
        if one_id
        else "joins two ids that do not lie at one place"
    )
    return [
        _mark(
            "places_apart",
            "a step puts the gene elsewhere" if len(apart) == 1 else f"{len(apart)} steps put the gene elsewhere",
            f"Ensembl's history at {c.event(apart[0])} joins two genes that do not lie at one place; the walk follows "
            f"Ensembl's record{more}.",
            f"At {at} Ensembl's history {joined}; the walk follows Ensembl's record."
            if len(apart) == 1
            else f"{len(apart)} steps of Ensembl's history, the first at {at}, move the gene to another place; the "
            "walk follows Ensembl's record.",
        )
    ]


def _per_path(counts: list[int], one: str, many: str) -> str:
    """Return a count of things on the best answer's path, per path where a tie holds several.

    For example ``2 steps on each of the 6 tied answers' paths``.
    """
    if len(counts) == 1:
        return f"{_plural(counts[0], one, many)} on the best answer's path"
    if len(set(counts)) == 1:
        return f"{_plural(counts[0], one, many)} on each of the {len(counts)} tied answers' paths"
    return f"{min(counts)} to {max(counts)} {many} on the {len(counts)} tied answers' paths"


def _mapping_words(c: _Context, pairs: list[tuple[int, int]]) -> str:
    """Say per pair of assemblies (earlier, later) whether the graph holds Ensembl's mapping of the two.

    As the graph's record states it (``assembly_mappings``); with one, the mapping carried no base of the earlier gene's
    place onto the later assembly (else the two places would have been compared).
    """

    def name(assembly: int) -> str:
        return c.facts.assembly_names.get(assembly) or f"assembly {assembly}"

    held = [p for p in pairs if p in c.facts.mappings]
    none = [p for p in pairs if p not in c.facts.mappings]
    words = []
    if none:
        words.append(
            "Ensembl publishes no mapping of "
            + _list([f"{name(a)} onto {name(b)}" for a, b in none])
            + ": only the names of chromosomes tell genes apart across it"
        )
    if held:
        words.append(
            "Ensembl's mapping of "
            + _list([f"{name(a)} onto {name(b)}" for a, b in held])
            + " carries none of the earlier gene's bases"
        )
    return "; ".join(words)


def _assemblies(step: dict[str, Any]) -> tuple[int, int] | None:
    """A history step's two assemblies in Ensembl's order, where both are known and differ.

    The assembly that serves its old release, then the one that serves its new release.
    """
    a, b = step.get("old_assembly"), step.get("assembly")
    if a is None or b is None or a == b:
        return None
    return (int(a), int(b))


def _bridge_assemblies(c: _Context, source: str, target: str) -> tuple[int, int] | None:
    """A bridge's two assemblies in Ensembl's order: the earlier gene's last place's, then the later gene's first."""

    def ends(node: str) -> tuple[tuple[int, int], tuple[int, int]] | None:
        held = [
            (int(run[0]), int(run[1] if run[1] is not None else run[0]), int(p["assembly"]))
            for p in (c.nodes.get(node) or {}).get("places") or []
            for run in p.get("releases", [])
        ]
        if not held:
            return None
        return min((a, k) for a, _, k in held), max((b, k) for _, b, k in held)

    one, other = ends(source), ends(target)
    if one is None or other is None:
        return None
    earlier, later = (one, other) if one[0] <= other[0] else (other, one)
    pair = (earlier[1][1], later[0][1])
    return pair if pair[0] != pair[1] else None


def _places_unknown(c: _Context) -> list[Mark]:
    """A bridge whose two genes' places cannot be compared: IDTrack's inference taken without a check of places."""
    if not c.explained:
        return []
    records = (c.result.get("path") or {}).get("bridges") or []

    def unknown(candidate: dict[str, Any]) -> list[tuple[str, str]]:
        return [
            pair
            for pair in _bridges_taken(c, candidate)
            if any(
                b.get("taken") and (b.get("source"), b.get("target")) == pair and b.get("places") == "other_assemblies"
                for b in records
            )
        ]

    per_path = [unknown(x) for x in _distinct(c.bests)]
    counts = [len(found) for found in per_path]
    if not any(counts):
        return []
    pairs = list(
        dict.fromkeys(
            p for found in per_path for source, target in found if (p := _bridge_assemblies(c, source, target))
        )
    )
    most = max(counts)
    mapping = _mapping_words(c, pairs)
    names = c.facts.assembly_names
    across = (
        f"{names.get(pairs[0][0]) or 'one assembly'} \N{RIGHTWARDS ARROW} {names.get(pairs[0][1]) or 'another'}"
        if len(pairs) == 1
        else "two assemblies"
    )
    unmapped = bool(pairs) and all(p not in c.facts.mappings for p in pairs)
    line = (
        f"{'A bridge' if most == 1 else f'{most} bridges'} across {across}, which Ensembl does not map: taken without "
        "comparing places."
        if unmapped
        else f"{'A bridge' if most == 1 else f'{most} bridges'} across {across} taken without comparing places: "
        "nothing tells the genes apart."
    )
    return [
        _mark(
            "places_unknown",
            "a bridge across assemblies, places not compared" if most == 1 else f"{most} bridges across assemblies",
            f"{_per_path(counts, 'bridge', 'bridges')} join{'s' if counts == [1] else ''} genes that never share "
            "an assembly, and nothing tells them apart (a sequence of one name, or a scaffold): taken without "
            "comparing places" + (f". {mapping[0].upper()}{mapping[1:]}." if mapping else "."),
            line,
        )
    ]


def _history_places_unknown(c: _Context) -> list[Mark]:
    """A step of Ensembl's history whose two genes' places cannot be compared: Ensembl's record, followed as such."""
    if not c.explained:
        return []

    def unknown(candidate: dict[str, Any]) -> list[dict[str, Any]]:
        return [
            s
            for s in c.steps_of(candidate)
            if s.get("kind") in _HISTORY and s.get("places") == "other_assemblies" and _assemblies(s) is not None
        ]

    per_path = [unknown(x) for x in _distinct(c.bests)]
    counts = [len(found) for found in per_path]
    if not any(counts):
        return []
    first = next(found[0] for found in per_path if found)
    pairs = list(dict.fromkeys(p for found in per_path for s in found if (p := _assemblies(s)) is not None))
    mapping = _mapping_words(c, pairs)
    most = max(counts)
    return [
        _mark(
            "history_places_unknown",
            "Ensembl's step across assemblies, places not compared"
            if most == 1
            else f"{most} of Ensembl's steps across assemblies, places not compared",
            (
                f"Ensembl's step at {c.event(first)} joins"
                if counts == [1]
                else f"{_per_path(counts, "step of Ensembl's history", "steps of Ensembl's history")}, the first at "
                f"{c.event(first)}, join"
            )
            + " genes that never share an assembly, and nothing tells them apart (a sequence of one name, or a "
            "scaffold)" + (f"; {mapping}" if mapping else "") + ". The walk follows Ensembl's record.",
            f"At {first.get('old_release')}\N{RIGHTWARDS ARROW}{first.get('new_release')} Ensembl's step crosses "
            "assemblies whose places cannot be compared; the walk follows Ensembl's record."
            if most == 1
            else f"{most} of Ensembl's steps cross assemblies whose places cannot be compared; the walk follows "
            "Ensembl's record.",
        )
    ]


def _outside_reference(c: _Context) -> list[Mark]:
    r = c.result
    if not c.bests or r.get("no_target") or not r.get("path"):
        return []
    to = r["to_release"]
    genes = list(dict.fromkeys(x["gene"] for x in c.bests))

    def at(ranges: list[Any]) -> bool:
        return any(a <= to <= b for a, b in ranges)

    outside = [g for g in genes if at(c.nodes.get(g, {}).get("non_reference") or [])]
    if not genes or len(outside) != len(genes):
        return []
    regions = list(
        dict.fromkeys(
            p["region"]
            for g in genes
            for p in c.nodes.get(g, {}).get("places") or []
            if not p.get("reference") and at(p.get("releases", []))
        )
    )
    shown = (
        f" ({', '.join(map(_code, regions[:4]))}{f' and {len(regions) - 4} more' if len(regions) > 4 else ''})"
        if regions
        else ""
    )
    whose = "the gene of the best answer lies" if len(genes) == 1 else f"all {len(genes)} genes of the best answer lie"
    return [
        _mark(
            "outside_reference",
            "the answer lies outside the reference sequence"
            if len(genes) == 1
            else "every answer lies outside the reference sequence",
            f"At release {to}, {whose} outside the reference sequence{shown}: on a haplotype, a patch or an "
            "alternative "
            "locus. The answer holds no gene of the reference sequence.",
            f"At release {to} the answer lies outside the reference sequence, on a haplotype, a patch or an "
            "alternative locus."
            if len(genes) == 1
            else f"At release {to} all {len(genes)} genes of the answer lie outside the reference sequence, on "
            "haplotypes, "
            "patches or alternative loci.",
        )
    ]


def _listed_as_copy(c: _Context) -> list[Mark]:
    r = c.result
    listed = [g for g in dict.fromkeys(x["gene"] for x in c.bests) if g in (r.get("alternative_locus_genes") or [])]
    if not listed or r.get("no_target"):
        return []
    lrg = str(r.get("query_id", "")).startswith("LRG_")
    return [
        _mark(
            "listed_as_copy",
            "the answer is also listed among the copies set apart",
            f"{', '.join(map(_code, listed))}, the best answer, is also listed among the copies the result sets apart "
            "(`alternative_locus_genes`). The answer is the gene; code that drops the genes of that list from a result "
            "would drop it.",
            "The best answer is also listed among the copies set apart: code that drops that list drops it.",
            limitation=_LRG_COPY if lrg else "copies-on-patches-and-alternative-loci",
        )
    ]


def _number_readings(c: _Context) -> list[dict[str, Any]]:
    """The readings of a number written with a version that the number's rule names (its digits alone)."""
    if not re.fullmatch(r"[0-9]+\.[0-9]+", str(c.result.get("query_id", ""))):
        return []
    return [o for o in c.result.get("other_readings") or [] if o.get("reason") == "unversioned_database"]


def _number(c: _Context) -> list[Mark]:
    r = c.result
    query = str(r.get("query_id", ""))
    form = _NUMBER.match(query)
    if not form or r.get("graph_id") is None or r.get("from_release") is None:
        return []
    read = ", ".join(r.get("from_databases") or []) or "a database"
    old = bool(r.get("from_release_inferred")) and r.get("from_release") != r.get("to_release")
    digits, version = form.group(1), form.group(2)
    others = _number_readings(c)
    other_text = ""
    if others:
        genes = [g for o in others for g in o.get("genes", [])]
        many = any(len(o.get("genes", [])) > 1 for o in others)
        other_text = (
            f" Read without its version, as {_code(digits)}, it answers {', '.join(map(_code, genes))}: another "
            f"gene{'s' if many else ''}, reported by IDTrack beside the answer."
        )
    what = (
        f"{_code(query)} is a number written with the version {version}"
        if version
        else f"{_code(query)} is a bare number"
    )
    if old:
        text = (
            f"{what}, and a number is read in every database whose ids are numbers. The graph holds it last at release "
            f"{r['from_release']}, as {_article(read)} {read} id{f' (version {version})' if version else ''}, and "
            "read it there (the "
            f"release was inferred: no database holds it at release {r.get('to_release')}). If it is another "
            "database's number (an NCBI gene id, for example), name that database as the source database"
            f"{', or write it without the version' if version else ''}.{other_text}"
        )
    else:
        text = (
            f"{what}, read as {_article(read)} {read} id at release {r['from_release']}. A number is read in every "
            "database whose ids "
            f"are numbers; to read it in one database only, name it as the source database.{other_text}"
        )
    label = f"a number read as {_article(read)} {read} id" + (f" of release {r['from_release']}" if old else "")
    extra: dict[str, Any] = {}
    if version and others:
        extra["ask"] = {"words": f"Ask {digits} without the version", "identifier": digits}
    if old:
        line = (
            f"{_code(query)}, a number, is held only at release {r['from_release']}, as {_article(read)} {read} id: "
            "perhaps not the database meant."
        )
    elif others:
        line = (
            f"Read without its version, {_code(digits)} answers another gene: {_code(query)} may be that number, "
            "not this one."
        )
    else:
        line = (
            f"{_code(query)} is a bare number, read as {_article(read)} {read} id; name a database to read it in one."
        )
    return [_mark("bare_number" if old or others else "number_read", label, text, line, **extra)]


def _one_gene(c: _Context) -> list[Mark]:
    r = c.result
    genes = {x["gene"] for x in c.bests}
    targets = {x["target"] for x in c.bests}
    if len(genes) != 1 or len(targets) <= 1 or r.get("no_target"):
        return []
    gene = next(iter(genes))
    return [
        _mark(
            "one_gene",
            f"all {len(targets)} ids of one gene",
            f"The {len(targets)} targets are the ids {_code(gene)} carries in "
            f"{r.get('final_database') or 'the database asked'} at release {r.get('to_release')}. IDTrack converts at "
            "the level of the gene: the identifier is read as its gene and followed as a gene, and the answer in the "
            f"database asked is every id of the best gene there, not the counterpart of {_code(r.get('query_id'))} "
            "alone.",
            f"The {len(targets)} targets are every id {_code(gene)} carries in "
            f"{r.get('final_database') or 'the database asked'}: IDTrack converts the gene, not the id alone.",
        )
    ]


#: The criteria by which a branch of Ensembl's history is ranked: its scores, then the genes' annotation.
_BRANCH_CRITERIA = frozenset({"score", "annotation"})


def _step_key(step: dict[str, Any]) -> tuple[Any, ...]:
    return (step.get("kind"), step.get("source"), step.get("target"), step.get("old_release"), step.get("new_release"))


def _split_ranked(c: _Context) -> list[Mark]:
    """The runner-up leaves a best answer's path at a branch of Ensembl's history, and the branch's ranking decided."""
    r = c.result
    if not c.explained or r.get("no_target") or r.get("decided_by") not in _BRANCH_CRITERIA:
        return []
    runner = next((x for x in r.get("candidates", []) if not x.get("best")), None)
    if runner is None:
        return []
    theirs = c.steps_of(runner)
    split = None
    for best in _distinct(c.bests):
        ours = c.steps_of(best)
        at = next((i for i, (a, b) in enumerate(zip(ours, theirs, strict=False)) if _step_key(a) != _step_key(b)), None)
        if at is None:
            continue
        a, b = ours[at], theirs[at]
        branches = a.get("source") == b.get("source") and all(
            x.get("kind") == "history" and x.get("reason") in _SPLITS for x in (a, b)
        )
        if branches:
            split = a
            break
    if split is None:
        return []
    others = {x["gene"] for x in r.get("candidates", []) if not x.get("best")}
    reason = str(split["reason"]).replace("_", " ")
    many = len(others) != 1
    reached = f"{_plural(len(others), 'other gene')} {'were' if many else 'was'} reached"
    scored = r.get("decided_by") == "score"
    by = "Ensembl's scores" if scored else "the genes' annotation"
    short = "score" if scored else "annotation"
    when = f"{split.get('old_release')}\N{RIGHTWARDS ARROW}{split.get('new_release')}"
    if c.backward:
        return [
            _mark(
                "split_ranked",
                f"walked back through a merge: its ancestors ranked by {short}, not by place",
                f"Walked back through Ensembl's {reason} at {c.event(split)}, {reached}: the genes that merged, "
                f"ranked by {by}, not by which lay where the later gene lies.",
                f"Walked back through a merge at {when}, the genes that merged were ranked by {by}, not by place.",
            )
        ]
    return [
        _mark(
            "split_ranked",
            f"a split: its successors ranked by {short}, not by place",
            f"At Ensembl's {reason} at {c.event(split)} the runner-up leaves the best answer's path, and {reached}: "
            f"the successors are ranked by {by}, not by which lies where the old gene lay.",
            f"At the split at {when} the successors were ranked by {by}, not by which lies where the old gene lay.",
        )
    ]


def _unscored(c: _Context) -> list[Mark]:
    n = max([0, *(x.get("unscored_steps", 0) for x in c.bests)])
    if n <= 0 or c.result.get("no_target"):
        return []
    return [
        _mark(
            "unscored",
            f"{_plural(n, 'step')} without Ensembl's score",
            f"The path of the best answer holds {_plural(n, 'history step')} between two different stable ids to which "
            "Ensembl gave no score.",
            f"The path holds {_plural(n, 'history step')} between two different ids to which Ensembl gave no score.",
        )
    ]


def _final_other_release(c: _Context) -> list[Mark]:
    if not any(x.get("final_confidence") == 1 for x in c.bests):
        return []
    return [
        _mark(
            "final_other_release",
            "target attached at another release",
            "The id in the database asked is attached, at the target release, to a transcript or translation that "
            "belonged to the gene at another release, not to the gene itself.",
            "The id asked is attached to a transcript or translation the gene had at another release, not to the gene.",
        )
    ]


def _read_elsewhere(c: _Context) -> list[Mark]:
    r = c.result
    if "read_at_another_release" not in (r.get("reasons") or []) or r.get("from_release") is None:
        return []
    given = r.get("from_release_given")
    given_text = "—" if given is None else given
    return [
        _mark(
            "read_at_another_release",
            f"read at release {r['from_release']}, not {given_text}",
            f"The graph does not hold {_code(r.get('query_id'))} at release {given_text}, the release given; it was "
            f"read at release {r['from_release']}, where the graph holds it. The answer is what the identifier meant "
            "there.",
            f"The graph does not hold {_code(r.get('query_id'))} at release {given_text}; it was read at "
            f"{r['from_release']}, where it does.",
        )
    ]


#: How a string matched, by the last step of ``match``, in words (IDTrack's ``MATCH_STEPS`` says each in full).
_MATCH_WORDS = {
    "exact": "exactly",
    "case": "when letter case is ignored",
    "separator": "when '-', '_' and '.' are taken as one character (and letter case is ignored)",
    "version": "with the version written after it",
    "version_newer_than_graph": "as the latest version the graph holds",
    "version_not_judged": "without its version, which is not judged",
}


def _match(c: _Context) -> list[Mark]:
    r = c.result
    match = r.get("match")
    if not match:
        return []
    parts = str(match).split(":")
    step = parts.pop()
    synonym = "synonym" in parts
    loose = step in {"case", "separator"}
    suffix = NUMBERED_SUFFIX.match(str(r.get("query_id", "")).strip()) is not None
    found: list[tuple[str, str, str | None]] = []
    if synonym:
        anchor = (
            "single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol"
            if step == "separator" and suffix
            else "symbols-typed-in-small-letters-where-symbols-are-written-in-capitals"
            if step == "case"
            else None
        )
        found.append(("match_synonym", "read as a synonym", anchor))
    if "copy" in parts:
        found.append(("match_copy", "read as a copy of another item", None))
    if loose:
        words = "read without letter case" if step == "case" else "read with separators taken as one"
        found.append((f"match_{step}", words, None))
    if step == "version_newer_than_graph":
        found.append(("match_version_newer_than_graph", "version newer than the graph: read as its latest", None))
    if step == "version_not_judged":
        found.append(("match_version_not_judged", "version not judged", None))
    found += [(code, words, None) for prefix, (code, words) in _MATCH_NOTES.items() if prefix in parts]
    if not found:
        return []
    query, node = str(r.get("query_id", "")), r.get("graph_id")
    release = r.get("from_release")
    spelt = [
        name
        for name, is_synonym in (c.facts.spellings(node, release) if node is not None and release is not None else [])
        if is_synonym == synonym
    ]
    spelling = next((x for x in spelt if x == query.strip()), spelt[0] if spelt else node)
    what = "the synonym" if synonym else "the name or id"
    how = _MATCH_WORDS.get(step, f"as `{step}`")
    graph_node = f" (the graph's node {_code(node)})" if node is not None and node != spelling else ""
    text = (
        f"{_code(query)} matched {what} {_code(spelling or '—')} {how}{graph_node}"
        + (f", at release {release}" if release is not None else "")
        + "."
    )
    q, sp = _code(query.strip()), _code(spelling or "—")
    lines = {
        "match_synonym": f"{q} was read as a synonym, not as the name or id of the gene itself.",
        "match_copy": f"{q} was read as the copy of another item of the batch, with {COPY_SUFFIX_WORDS}.",
        "match_case": f"{q} matched {sp} only when letter case is ignored: the graph spells it otherwise.",
        "match_separator": f"{q} matched {sp} only with '-', '_' and '.' taken as one character.",
        "match_version_newer_than_graph": f"The version of {q} is newer than any the graph holds: read as its latest.",
        "match_version_not_judged": f"The version of {q} was not judged: the identifier was read without it.",
        "match_unicode": f"{q} was read after a Unicode normalisation, as {sp}.",
        "match_punctuation": f"{q} was read with its punctuation removed, as {sp}.",
        "match_par_y": f"{q}, a copy on the Y chromosome's pseudoautosomal region, was read as its gene.",
        "match_lrg": f"{q}, an LRG record, was read as the gene the record describes.",
    }
    return [_mark(code, words, text, lines[code], limitation=a) for code, words, a in found]


def _read_at_words(r: dict[str, Any]) -> str:
    """How the result itself was read: at the release given, at another, or without a release."""
    given, frm = r.get("from_release_given"), r.get("from_release")
    if given is None:
        return f"Without a release it is read as it is at release {frm}"
    if given == frm:
        return f"It was read at release {frm}, as given"
    return f"It was read at release {frm}, where the graph holds it"


def _readings(c: _Context) -> list[Mark]:
    r = c.result
    named = [id(o) for o in _number_readings(c)]
    best_genes = list(dict.fromkeys(x["gene"] for x in c.bests))
    out = []
    for reading in r.get("other_readings") or []:
        if id(reading) in named:
            continue
        reading_genes = list(reading.get("genes") or [])
        genes = ", ".join(map(_code, reading_genes)) or "no gene"
        if reading.get("reason") == "other_release" and reading.get("releases"):
            releases = list(reading["releases"])
            at = _ranges(releases)
            how = f"is read as {_code(reading.get('graph_id'))} (matched as {_code(reading.get('match'))})"
            if best_genes and set(reading_genes) == set(best_genes):
                many = len(best_genes) > 1
                out.append(
                    _mark(
                        "other_release_same_gene",
                        f"the same {'genes' if many else 'gene'} at releases {at}",
                        f"At releases {at}, {_code(r.get('query_id'))} {how}; read there, it answers the same "
                        f"{'genes' if many else 'gene'} as the best answer, {genes} at release {r.get('to_release')}. "
                        f"{_read_at_words(r)}; a list made at those releases means the same.",
                        f"At releases {_runs(releases)}, {_code(r.get('query_id'))} is read otherwise but answers the "
                        "same gene: the list's release changes nothing.",
                    )
                )
                continue
            other = [g for g in reading_genes if g not in best_genes]
            if reading.get("graph_id") == r.get("query_id") and other and best_genes:
                meant = f"named {'another gene' if len(other) == 1 else 'other genes'}"
            else:
                meant = how
            part = (
                ", part of the best answer"
                if reading_genes and not other and set(reading_genes) != set(best_genes)
                else ""
            )
            those = "that gene" if len(reading_genes) == 1 else "those genes" if reading_genes else "no gene"
            q = _code(r.get("query_id"))
            when = f"At releases {_runs(releases)}"
            line = (
                f"{when}, {q} answers {'another gene' if len(other) == 1 else f'{len(other)} other genes'}: a list "
                f"made then means {'that gene' if len(other) == 1 else 'those'}, not the best answer."
                if other
                else f"{when}, {q} answers only part of the best answer: a list made then means that part."
                if reading_genes
                else f"{when}, {q} answers no gene: a list made then converts it to nothing."
            )
            out.append(
                _mark(
                    "other_release",
                    f"another meaning at releases {at}",
                    f"At releases {at}, {_code(r.get('query_id'))} {meant}; read there, it answers {genes} at release "
                    f"{r.get('to_release')}{part}. {_read_at_words(r)}; a list made at that other time means {those}.",
                    line,
                    # Another gene than the best answer is meant where a list was made at those releases.
                    alert=bool(other),
                    read_at=releases[-1],
                    ask={"words": f"Read it at release {releases[-1]}", "from_release": releases[-1]},
                )
            )
            continue
        same = reading.get("reason") == "same_step"
        out.append(
            _mark(
                "also_read_same_step" if same else "other_reading",
                f"also read as {_code(reading.get('graph_id'))}"
                if same
                else f"another reading: {_code(reading.get('graph_id'))}",
                f"{_code(r.get('query_id'))} is also read as {_code(reading.get('graph_id'))} (matched as "
                f"{_code(reading.get('match'))}; its answer: {genes}).",
                f"{_code(r.get('query_id'))} is also read as {_code(reading.get('graph_id'))} at the same step, beside "
                "the reading shown."
                if same
                else f"{_code(r.get('query_id'))} is also read as {_code(reading.get('graph_id'))}, with another "
                f"answer: {_plural(len(reading_genes), 'gene')}.",
                limitation="single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol"
                if not same and reading.get("reason") == "make_unique_suffix"
                else None,
            )
        )
    return out


def _projected_symbols(c: _Context) -> list[Mark]:
    order = c.facts.symbol_databases
    asked = c.facts.asked or c.result.get("final_database")
    authority = order[0] if order else None
    if not order or not asked or authority is None or asked == authority or asked not in order:
        return []
    return [
        _mark(
            "projected_symbols",
            f"{asked} is not this organism's name authority",
            f"{asked} is a symbol database of this graph, after {authority} in IDTrack's order of the organism's "
            "symbol databases: it holds another authority's symbols as Ensembl projects them onto this organism's "
            f"genes. The organism's own name authority is {authority}.",
            f"{asked} holds another authority's symbols as Ensembl projects them; this organism's own is {authority}.",
            ask={"words": f"Ask in {authority}", "final_database": authority},
        )
    ]


def _cross_reference(c: _Context) -> list[Mark]:
    """The answer is read through, or answers in, a database of accessions: Ensembl's cross-references decide it."""
    r = c.result
    if not c.bests or r.get("status") not in {"converted", "tie"}:
        return []
    read = [
        d
        for d in dict.fromkeys(d for x in c.bests for d in x.get("entry_databases", []))
        if c.facts.kinds.get(d) == "accession"
    ]
    asked = r.get("final_database")
    answers = [asked] if asked and c.facts.kinds.get(asked) == "accession" else []
    if not read and not answers:
        return []
    parts = []
    if read:
        parts.append(f"{_code(r.get('query_id'))} was read as {_article(read[0])} {_list(read)} id")
    if answers:
        parts.append(f"the answer's ids are {asked}'s")
    databases = list(dict.fromkeys([*read, *answers]))
    return [
        _mark(
            "cross_reference",
            f"{_list(databases)}: Ensembl's cross-references",
            f"{' and '.join(parts)}: the answer is the gene Ensembl's cross-references give, and the database's own "
            "file can give another gene, or none.",
            f"The ids of {_list(databases)} reach the graph as Ensembl's cross-references: the database's own file "
            "can say otherwise.",
        )
    ]


def _target_at_other_releases(c: _Context) -> list[Mark]:
    """No gene of the answer has an id in the database asked at the target release; the database names it at others."""
    r = c.result
    asked = c.facts.asked
    to = r.get("to_release")
    if not r.get("no_target") or not asked or to is None or not c.bests:
        return []
    genes = list(dict.fromkeys(x["gene"] for x in c.bests))[:SYMBOLS_MAX]
    held = sorted({int(release) for g in genes for release in c.facts.held_at(g, asked)} - {int(to)})
    if not held:
        return []
    nearest = min(held, key=lambda release: (abs(release - to), -release))
    # The other databases of the asked database's form that hold an id of the gene at the target release, each one a
    # conversion to that release can end in: what the graph does hold of the gene there.
    form = c.facts.forms.get(asked)
    others = [
        d
        for d in dict.fromkeys(d for g in genes for d in c.facts.held_in(g, int(to)))
        if d != asked and (form is None or c.facts.forms.get(d) == form)
    ]
    shown = _list(others[:4]) + (f" and {len(others) - 4} more" if len(others) > 4 else "")
    the_gene = _list(list(map(_code, genes)))
    there = (
        f" At release {to} it holds ids of {'the gene' if len(genes) == 1 else 'these genes'} in {shown}: ask "
        f"{'it' if len(others) == 1 else 'one of them'} as the target database."
        if others
        else ""
    )
    return [
        _mark(
            "target_at_other_releases",
            f"{asked} names the gene at releases {_ranges(held)}",
            f"The graph holds no {asked} id of {the_gene} at release {to}; it holds one at releases {_ranges(held)}."
            + there,
            f"The graph holds no {asked} id of {the_gene if len(genes) == 1 else 'these genes'} at release {to}; it "
            f"holds one at {_runs(held)}.",
            ask={"words": f"Ask to release {nearest}", "to_release": nearest},
            limitation=None,
        )
    ]


def _lowest_score(c: _Context) -> list[Mark]:
    if not c.explained or c.result.get("no_target"):
        return []
    scored = [s for s in c.steps if s.get("kind") in _HISTORY and s.get("weight") is not None and s["weight"] < 1]
    if not scored:
        return []
    low = min(scored, key=lambda s: s["weight"])
    return [
        _mark(
            "lowest_score",
            f"lowest Ensembl score {low['weight']!r}",
            f"The lowest of Ensembl's mapping scores on the path of the best answer is {low['weight']!r}, at "
            f"{c.event(low)}. The candidate's score is the product of the scores along its path.",
            f"The lowest of Ensembl's mapping scores on the path is {low['weight']!r}, at "
            f"{low.get('old_release')}\N{RIGHTWARDS ARROW}{low.get('new_release')}.",
        )
    ]


#: Every rule, in the order a reader meets the classes: what the answer may be instead first, then the path.
RULES: tuple[Callable[[_Context], list[Mark]], ...] = (
    _bridge,
    _bridge_beside,
    _bridge_rival,
    _runner_named,
    _name_elsewhere,
    _own_continuation,
    _places_apart,
    _places_unknown,
    _history_places_unknown,
    _outside_reference,
    _listed_as_copy,
    _number,
    _one_gene,
    _split_ranked,
    _unscored,
    _final_other_release,
    _read_elsewhere,
    _match,
    _readings,
    _projected_symbols,
    _cross_reference,
    _target_at_other_releases,
    _lowest_score,
)

#: The fields of the conversion a mark's way on (``ask``) may change; the others are the result's own.
ASK_FIELDS = ("identifier", "from_release", "to_release", "final_database", "from_database")


def cautions_of(result: dict[str, Any], facts: Facts | None = None) -> list[dict[str, Any]]:
    """Return the cautions and notes of a result (its path read where it has one), cautions first.

    Args:
        result: IDTrack's ``ConversionResult.to_dict()``, with its path.
        facts: What the rules read beside the result (:py:class:`Facts`; ``None``: none, so the rules that need the
            organism's symbols hold no mark).

    Returns:
        list[dict[str, Any]]: Each ``{"code", "tone", "label", "line", "text", "limitation", "alert", "ask",
        "read_at"}``, one per class of evidence (and, for the other readings of the string, one per reading), cautions
        before notes, each tone in the order of :py:data:`RULES`.
    """
    c = _Context(result, facts or Facts())
    made = []
    for rule in RULES:
        for mark in rule(c):
            tone, _, anchors = CAUTIONS[mark["code"]]
            anchor = mark["limitation"] if "limitation" in mark else anchors[0] if len(anchors) == 1 else None
            if anchor is not None and anchor not in anchors:
                msg = f"{mark['code']}: {anchor} is not among the limitations of its class"
                raise ValueError(msg)
            ask = mark.get("ask")
            made.append(
                {
                    "code": mark["code"],
                    "tone": tone,
                    "label": mark["label"],
                    "line": _sentence(mark["line"]),
                    "text": mark["text"],
                    "limitation": limitation_url(anchor),
                    "alert": bool(mark.get("alert", False)),
                    "ask": None
                    if ask is None
                    else {
                        "words": ask["words"],
                        **{name: ask.get(name) for name in ASK_FIELDS},
                        "changes": [name for name in ASK_FIELDS if name in ask],
                    },
                    "read_at": mark.get("read_at"),
                }
            )
    return [m for m in made if m["tone"] == "caution"] + [m for m in made if m["tone"] == "note"]


def vocabulary_terms() -> list[dict[str, Any]]:
    """Return the cautions table of /vocabulary.

    Returns:
        list[dict[str, Any]]: Per code its tone, meaning, whether it reads the path, and the addresses of every
        limitation one of its marks can name.
    """
    return [
        {
            "code": code,
            "tone": tone,
            "meaning": meaning,
            "reads_path": code in PATH_CODES,
            "limitations": [limitations.url(a) for a in anchors],
            "source": "idtrack-web",
        }
        for code, (tone, meaning, anchors) in CAUTIONS.items()
    ]


__all__ = ["CAUTIONS", "PATH_CODES", "RULES", "Facts", "cautions_of", "limitation_url", "vocabulary_terms"]
