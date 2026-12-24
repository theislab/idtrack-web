r"""Find the histories the home follows through its rings: a hundred identifiers to which much happened (``RULE``).

    cd api && IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=<store> IDTRACK_WEB_ORGANISMS=homo_sapiens \\
        uv run --no-sync python ../scripts/make_histories.py homo_sapiens <folder>

It loads the organism's graph from the store the server would serve, collects the genes to which something happened and
the identifiers each was written by at its first release, converts every one of them as the server does
(:py:func:`idtrack_web_api.service.convert_one`), reads what happened from the answers and chooses by the rule stated in
:py:data:`RULE`. It writes, in ``<folder>``:

- ``<organism>.json``: the questions chosen, each an identifier with its kind and the release it is read at, the content
  digest of the graph they were found on, the rule and the counts of the search; copied to ``web/scripts/histories/``,
  from which ``npm run histories`` makes the file the home reads;
- ``<organism>.answers.jsonl``: every question and its answer (a second run reads them instead of converting again);
- ``<organism>.chosen.tsv``: the chosen, with what happened to each, to be read by a person.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import re
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from itertools import pairwise
from pathlib import Path
from typing import TYPE_CHECKING, Any

from idtrack.organisms import SYMBOL_DATABASES

from idtrack_web_api import lineages, service
from idtrack_web_api.adapter import ConversionArguments
from idtrack_web_api.cli import prepare_registry
from idtrack_web_api.config import load_settings
from idtrack_web_api.errors import ApiError

if TYPE_CHECKING:
    from collections.abc import Iterator

    from idtrack_web_api.config import Settings
    from idtrack_web_api.graphs import LoadedGraph

log = logging.getLogger("make_histories")

RULE = (
    "The genes: every gene ID that holds a protein and a symbol of the organism's name authority at its first release,"
    " and that later passed to another gene ID, ended, or changed its symbol. The questions: each gene's ID, its "
    "symbol, its synonyms, its first transcript and protein, its reviewed UniProt accession, its RefSeq mRNA and its "
    "NCBI gene ID, read at that release, and where the ID ended also at its last. A question stands for the choice "
    "where its answer is one to three genes, or a gene ID that ended without one; where something happened on its way;"
    " where every warning of the answer is one of what its kind shows; and where its path can be drawn clearly: at "
    "most seven gene IDs, at most twice a turn within three releases of the one before, a parting no sooner than four "
    "releases after the path came to the ID, no turn at the last three releases, and ten releases or more from where "
    "it begins to where it ends. What happened is, of a path, the "
    "first that holds: retired, a name of several genes, split, an inferred link, a successor by its transcripts, "
    "merged, a new ID, renamed. The answer must also be what the last release says, so that one who knows the gene "
    "agrees with the picture: several genes only where Ensembl records that the gene split, or where a name was a "
    "synonym of each; a synonym is that of each of them still, and the symbol of none; every gene of an answer has a "
    "symbol of its own; a gene renamed has another name at the end than where it was read; an identifier that is still"
    " given to a gene is answered by it, and the gene had a symbol where it was read, which is a name of an answer "
    "still, so that no gene ID passed on to a neighbour looks like a gene renamed; and a gene ended without another "
    "only where no gene of the last release, on the reference sequence or off it, has or ever had one of its names or "
    "holds its transcript, its protein or its records. The choice: first those chosen by hand from what is left "
    "(web/scripts/histories/by_hand/), none of them by an inferred link; then one after another, the question whose "
    "kind of identifier and whose kind of event are the furthest from their shares (most turn, part or join; no more "
    "than three in a hundred rest on an inferred link, no more than five end without a gene), then the one to which "
    "most happened, of a gene with many names and in the years the chosen show least; none of a family of gene IDs, a "
    "gene answered with, or a course of events that was chosen before; no more than three of one series of names, the "
    "identifier's or its gene's; no more than 44 in a hundred of one look, so that no two neighbours in their order "
    "look alike; no name of a clone or of a series, or that is a word; and none of those left out by hand. A graph "
    "that gives fewer than ten has no file."
)

#: What a person chose for an organism: the histories its set begins with (``first``), and the names left out of it
#: (``left_out``).
BY_HAND = Path(__file__).resolve().parent.parent / "web/scripts/histories/by_hand"
#: How many histories a graph gives, and the share of each kind of identifier and of each kind of event in them.
MOST = 100
#: Fewer than so many come round too soon: such a graph keeps the one gene that its home follows.
FEW = 10
FORMS = {
    "symbol": 34,
    "gene": 18,
    "uniprot": 14,
    "refseq": 10,
    "transcript": 8,
    "synonym": 8,
    "protein": 5,
    "ncbi": 3,
}
EVENTS = {
    "split": 20,
    "merged": 20,
    "replaced": 14,
    "transcripts": 14,
    "renamed": 13,
    "several": 11,
    "retired": 5,
    "inferred": 3,
}
#: The kinds of event of which there are no more than their share.
SCARCE = {"inferred", "retired"}
#: The databases of the identifiers a record gives (``TheGraph.keys_of``).
RECORDS = {"Uniprot/SWISSPROT": "uniprot", "RefSeq_mRNA": "refseq", "EntrezGene": "ncbi"}
#: The kinds of evidence a turn stands on, by the kind of its step; any other step is one of transcripts and proteins.
KINDS = {"history": "recorded", "shared_identifier": "shared", "same_coordinates": "place"}
#: The warnings any answer may carry, and those an event may beside them, which say what the event shows.
WARNINGS_ANY = {"shared_identifier", "places_unknown"}
WARNINGS = {
    "split": {"split", "tie", "places_apart", "match_synonym"},
    "several": {"tie", "match_synonym", "other_release", "other_reading"},
    "inferred": {"shared_identifier_beside"},
    "transcripts": {"contested", "transcript_record"},
    "renamed": {"other_release", "other_reading", "match_synonym"},
}
#: How many of a hundred may look alike: fewer than half, so that an order exists in which no two neighbours do.
LOOK_MOST = 44
#: How many may be of one series of names.
SERIES_MOST = 3
ANSWERS_MOST = 3
LANES_MOST = 7
APART = 3
NEAR_MOST = 2
#: The releases a path stays on an ID before it parts, and after its last turn.
BEFORE_PARTING = 4
AFTER_LAST = 3
#: The releases from where a path begins to where it ends: a shorter one is a point on the disc, and no way.
WAY_LEAST = 10
#: Names given by the number: of clones and of series, and any with a point or four figures in a row.
_SERIES = re.compile(
    r"^(?:LOC|LINC|MIR|SNOR|RNU|RNA|OR\d|CGI|HSPC|PRO\d|DKFZ|MGC|FLJ)|-AS\d*$|P\d*$|\d{4,}|[._ /]", re.ASCII
)
_VERSION = re.compile(r"\.\d+$")
_WORD = re.compile(r"^[A-Za-z]{4,}$")


@dataclass
class Question:
    """An identifier read at a release, and what became of it."""

    identifier: str
    release: int
    form: str
    gene: str
    family: int
    #: The symbol of the gene at the release read.
    symbol: str = ""
    event: str = ""
    #: The release at which it happened.
    at: int = 0
    #: Every turn of the paths: the release, the kind of the link, whether the ID split or merged there.
    turns: list[tuple[int, str, int, int]] = field(default_factory=list)
    renames: list[int] = field(default_factory=list)
    answers: list[str] = field(default_factory=list)
    lanes: int = 0
    #: What its drawing looks like at a glance: its ends, its turns, and the IDs it begins on.
    look: tuple[int, int, int] = (0, 0, 0)
    #: Every name the gene has had, in capitals: the more, the better known it is.
    names: frozenset[str] = frozenset()
    #: Everything the gene was written by at the release read, each with its kind.
    written: tuple[tuple[str, str], ...] = ()

    @property
    def score(self) -> float:
        """How much happened: the turns, those apart from the one before counted in full, the renames, the answers."""
        turns = sorted({t[0] for t in self.turns})
        clear = sum(1 if i == 0 or r - turns[i - 1] >= APART else 0.3 for i, r in enumerate(turns))
        fans = len({t[0] for t in self.turns if t[2] or t[3]})
        told = 2 * clear + 0.5 * fans + min(3, len(self.renames)) + 1.5 * (len(self.answers) - 1)
        return told + min(4.0, len(self.names) / 4)

    @property
    def course(self) -> tuple[object, ...]:
        """What the drawing of it looks like, to three releases: two of one course look alike."""
        return (
            self.release // 6,
            len(self.answers),
            tuple(sorted({(t[0] // 3, t[1]) for t in self.turns})),
            tuple(sorted({r // 3 for r in self.renames})) if len(self.turns) < 2 else (),
        )

    @property
    def stems(self) -> set[str]:
        """The names without their numbers, the identifier's and its gene's: those of one series have one stem."""
        named = {self.identifier} if self.form in {"symbol", "synonym"} else set()
        found = {re.sub(r"\d.*$", "", name.upper()) for name in named | {self.symbol}}
        return found - {""}


def genes_of(
    graph: LoadedGraph, symbols: tuple[str, ...]
) -> Iterator[tuple[str, list[tuple[str, int]], int, frozenset[str]]]:
    """Yield the genes of the search (``RULE``).

    Args:
        graph: The graph.
        symbols: The databases of the organism's symbols.

    Yields:
        tuple[str, list[tuple[str, int]], int, frozenset[str]]: A gene ID, the releases it is read at, each with the
        version listed there, its family, and every name it has had, in capitals.
    """
    g = graph.graph.api.graph
    content = lineages.compute(graph.graph)
    passes = {int(edge[0]) for edge in content["edges"]}  # type: ignore[arg-type]
    starts = content["family_starts"]
    last = content["releases"][-1]
    family = -1
    for i, base in enumerate(content["ids"]):
        while family + 1 < len(starts) and starts[family + 1] <= i:
            family += 1
        runs = content["active"][i]
        if not runs:
            continue
        first = runs[0][0]
        versions = graph.graph.gene_versions(base)
        version = next((v for v in versions if g.is_active(v, first)), None)
        if version is None or not g.parts_of(version, first, "translation"):
            continue
        named: dict[int, set[str]] = {}
        known: set[str] = set()
        for v in versions:
            for name in graph.graph.names_of(v, None):
                if name["database"] not in symbols:
                    continue
                known.add(name["name"].upper())
                if not name["synonym"]:
                    for release in name["releases"]:
                        named.setdefault(release, set()).add(name["name"].upper())
        if first not in named:
            continue
        ends = runs[-1][1] < last
        renamed = not named[first] & named.get(runs[-1][1], named[first])
        if i in passes or ends or renamed:
            read_at = [(version, first)]
            end = runs[-1][1]
            if ends and end > first:
                read_at += [(v, end) for v in versions if g.is_active(v, end)][:1]
            yield base, read_at, family, frozenset(known)


def questions_of(graph: LoadedGraph, version: str, release: int, symbols: tuple[str, ...]) -> Iterator[tuple[str, str]]:
    """Yield what a gene was written by at a release, each with its kind (the keys of ``FORMS``).

    Args:
        graph: The graph.
        version: The gene's version.
        release: The release.
        symbols: The databases of the organism's symbols.

    Yields:
        tuple[str, str]: An identifier and its kind.
    """
    g = graph.graph.api.graph
    yield unversioned(version), "gene"
    names = [n for n in graph.graph.names_of(version, release) if n["database"] in symbols]
    for name in sorted({n["name"] for n in names if not n["synonym"]})[:1]:
        yield name, "symbol"
    for name in sorted({n["name"] for n in names if n["synonym"]}):
        yield name, "synonym"
    for form, kind in (("transcript", "transcript"), ("translation", "protein")):
        for part in sorted(g.parts_of(version, release, form))[:1]:
            yield unversioned(part), kind
    seen: set[str] = set()
    for key in sorted(g.keys_of(version, release), key=lambda k: (k.database, k.accession)):
        record = RECORDS.get(key.database)
        if record and record not in seen:
            seen.add(record)
            yield unversioned(key.accession), record


def answer(graph: LoadedGraph, identifier: str, release: int, settings: Settings) -> dict[str, Any] | None:
    """Return the answer to an identifier read at a release, as ``GET .../convert`` gives it with ``explain``.

    Args:
        graph: The graph.
        identifier: The identifier.
        release: The release.
        settings: The server's settings (its search budget).

    Returns:
        dict[str, Any] | None: The answer; ``None`` when it is refused.
    """
    arguments = ConversionArguments(
        from_release=release,
        to_release=None,
        to_database=None,
        from_database=None,
        explain=True,
        inference=True,
    )
    try:
        return service.convert_one(graph, identifier, arguments, settings, time.monotonic() + 3600.0)
    except ApiError:
        return None


def unversioned(identifier: str) -> str:
    """Return an identifier of Ensembl or of a record without its version."""
    return _VERSION.sub("", identifier)


def tells(name: str) -> bool:
    """Return whether a name tells a reader something: none given by the number, and no word."""
    return len(name) >= 3 and not (_SERIES.search(name.upper()) or _WORD.match(name))


class Today:
    """What every gene of the last release is called and holds there: those off the reference sequence too."""

    def __init__(self, graph: LoadedGraph, symbols: tuple[str, ...]) -> None:
        """Read the genes of a graph's last release.

        Args:
            graph: The graph.
            symbols: The databases of the organism's symbols.
        """
        #: The gene IDs of each symbol, of each synonym and of each record, each by the name in capitals.
        self.symbols: dict[str, set[str]] = {}
        self.synonyms: dict[str, set[str]] = {}
        self.records: dict[str, set[str]] = {}
        #: The symbol of each gene ID that has one.
        self.symbol_of: dict[str, str] = {}
        #: Every name that a gene ID listed at the last release has ever had, in capitals.
        self.once: set[str] = set()
        self.graph = graph.graph.api.graph
        content = lineages.compute(graph.graph)
        self.release = content["releases"][-1]
        for base, runs in zip(content["ids"], content["active"], strict=True):
            if not runs or runs[-1][1] < self.release:
                continue
            for version in graph.graph.gene_versions(base):
                held_once = graph.graph.names_of(version, None)
                self.once.update(name["name"].upper() for name in held_once if name["database"] in symbols)
                if not self.graph.is_active(version, self.release):
                    continue
                for name in graph.graph.names_of(version, self.release):
                    if name["database"] in symbols:
                        held = self.synonyms if name["synonym"] else self.symbols
                        held.setdefault(name["name"].upper(), set()).add(base)
                        if not name["synonym"]:
                            self.symbol_of[base] = name["name"]
                for key in self.graph.keys_of(version, self.release):
                    if key.database in RECORDS:
                        self.records.setdefault(unversioned(key.accession).upper(), set()).add(base)

    def bearers(self, identifier: str, form: str) -> set[str]:
        """Return the gene IDs that an identifier names at the last release.

        Args:
            identifier: The identifier.
            form: Its kind.

        Returns:
            set[str]: The gene IDs; of a name, those whose symbol it is, or without one those it is a synonym of.
        """
        upper = identifier.upper()
        if form in {"symbol", "synonym"}:
            return self.symbols.get(upper) or self.synonyms.get(upper, set())
        if form in {"transcript", "protein"}:
            return {unversioned(h.gene) for h in self.graph.holders_of_part(identifier, self.release)}
        return self.records.get(upper, set())


def agrees(question: Question, today: Today) -> bool:
    """Return whether an answer is what the last release says of the identifier and of its gene's name (``RULE``).

    Args:
        question: The question, with its event and its answers.
        today: The last release.

    Returns:
        bool: Whether it is.
    """
    answers = set(question.answers)
    if question.event == "retired":
        return today.once.isdisjoint(question.names) and not any(
            today.bearers(*written) for written in question.written
        )
    borne = today.bearers(question.identifier, question.form)
    if not all(gene in today.symbol_of for gene in answers):
        return False
    called = {today.symbol_of[gene].upper() for gene in answers}
    if len(called) < len(answers) or (question.event == "renamed" and question.symbol.upper() in called):
        return False
    if len(answers) > 1 and question.form == "synonym":
        # By their symbols: a gene that stands off the reference sequence too has another ID there.
        return {today.symbol_of[gene] for gene in answers} == {today.symbol_of.get(gene) for gene in borne}
    known = bool(answers & today.bearers(question.symbol, "symbol"))
    return known and (not borne or answers <= borne or (question.event == "split" and question.form == "symbol"))


def left_in(question: Question, today: Today, left_out: set[str]) -> bool:
    """Return whether neither the identifier nor a symbol of its gene, then or now, is one of those left out by hand.

    Args:
        question: The question, with its answers.
        today: The last release.
        left_out: The names left out, in capitals.

    Returns:
        bool: Whether none is.
    """
    symbols = {question.symbol, *(today.symbol_of[gene] for gene in question.answers)}
    return left_out.isdisjoint(name.upper() for name in {question.identifier, *symbols})


@dataclass
class Walk:
    """The way an answer's best candidates were reached, by gene ID."""

    #: The IDs the identifier was read as.
    entered: set[str] = field(default_factory=set)
    #: The releases at which each ID was passed.
    passed: dict[str, list[int]] = field(default_factory=dict)
    #: Every turn, as ``Question.turns`` holds it.
    turns: set[tuple[int, str, int, int]] = field(default_factory=set)
    #: The IDs each ID led to, each with the release it did at.
    links: dict[str, set[tuple[str, int]]] = field(default_factory=dict)

    @property
    def releases(self) -> list[int]:
        """The releases at which the path turns."""
        return sorted({release for out in self.links.values() for _, release in out})


def walk_of(result: dict[str, Any], release: int, best: list[dict[str, Any]], lives: dict[str, Any]) -> Walk:
    """Return the way of an answer.

    Args:
        result: The answer.
        release: The release its identifier is read at.
        best: Its best candidates.
        lives: The lives of the gene IDs of its path.

    Returns:
        Walk: The way.
    """
    walk = Walk()
    for candidate in best:
        here, at, left = None, release, 0
        for i in candidate["path"]:
            step = result["path"]["steps"][i]
            target = unversioned(step["target"])
            if step["reason"] == "shared_identifier_out":
                left = left or step["release"]
                continue
            if target not in lives:
                continue
            if here is None:
                walk.entered.add(target)
            elif target != here:
                old = step["old_release"] or left or at
                kind = KINDS.get(step["kind"], "transcripts")
                walk.turns.add((step["new_release"] or old, kind, step["splits"], step["merges"]))
                walk.links.setdefault(here, set()).add((target, old + 1))
                walk.passed.setdefault(here, []).append(old)
                left = 0
            here, at = target, step["new_release"] or step["release"] or at
            walk.passed.setdefault(here, []).append(at)
        if here is not None:
            walk.passed[here].append(result["to_release"])
    return walk


def renames_of(walk: Walk, lives: dict[str, Any]) -> list[int]:
    """Return the releases at which a gene of the way took another symbol while the path was on it."""
    renames = set()
    for gene, releases in walk.passed.items():
        runs = sorted((run[0], name["name"].upper()) for name in lives[gene]["names"] for run in name["releases"])
        renames |= {b[0] for a, b in pairwise(runs) if a[1] != b[1] and min(releases) < b[0] <= max(releases)}
    return sorted(renames)


def event_of(question: Question, walk: Walk) -> tuple[str, int]:
    """Return what happened to a question that is answered, and the release (``RULE``: the first that holds).

    Args:
        question: The question, with its turns, its renames and its answers.
        walk: The way of its answer.

    Returns:
        tuple[str, int]: The event (one of ``EVENTS``, or empty: nothing did) and its release.
    """
    first: dict[str, int] = {}
    for release, kind, splits, merges in question.turns:
        first.setdefault("inferred" if kind in {"shared", "place"} else kind, release)
        if splits and kind == "recorded":
            first.setdefault("split", release)
        if merges:
            first["merged"] = release
    if len(walk.entered) > 1:
        return "several", question.release
    several = len(question.answers) > 1
    for event in ("split", "inferred", "transcripts", "merged"):
        if event in first and (event != "split" or several):
            return event, first[event]
    if question.turns:
        return "replaced", question.turns[-1][0]
    return ("renamed", question.renames[-1]) if question.renames else ("", 0)


def drawable(question: Question, walk: Walk, last: int) -> bool:
    """Return whether the path of a question can be drawn clearly (``RULE``).

    Args:
        question: The question, with its lanes and its answers.
        walk: The way of its answer.
        last: The release it is answered at.

    Returns:
        bool: Whether it can.
    """
    begun = dict.fromkeys(walk.entered, question.release)
    begun.update({target: release for out in walk.links.values() for target, release in out})
    parts_at_once = any(
        len(out) + (gene in question.answers) > 1 and min(release for _, release in out) - begun[gene] < BEFORE_PARTING
        for gene, out in walk.links.items()
    )
    near = sum(b - a < APART for a, b in pairwise(walk.releases))
    end = last if question.answers else question.at
    return (
        len(question.answers) <= ANSWERS_MOST
        and question.lanes <= LANES_MOST
        and near <= NEAR_MOST
        and not parts_at_once
        and end - question.release >= WAY_LEAST
        and all(release <= last - AFTER_LAST for release in walk.releases)
    )


def read(question: Question, result: dict[str, Any] | None) -> bool:
    """Read what happened to a question from its answer, and return whether it may be chosen (``RULE``).

    Args:
        question: The question; its event, turns, renames, answers, lanes and look are set.
        result: Its answer with its path.

    Returns:
        bool: Whether it may.
    """
    path = (result or {}).get("path")
    if result is None or not path or not path["lives"]:
        return False
    best = [c for c in result["candidates"] if c["best"]]
    lives = {life["gene"]: life for life in path["lives"]}
    walk = walk_of(result, question.release, best, lives)
    question.turns = sorted(walk.turns)
    question.renames = renames_of(walk, lives)
    question.lanes = len(walk.passed) or len(lives)
    question.answers = sorted({unversioned(c["gene"]) for c in best})
    question.look = (len(question.answers), sum(map(len, walk.links.values())), len(walk.entered))
    if best:
        question.event, question.at = event_of(question, walk)
    elif result["status"] == "unresolved" and result["change"] == "retired" and len(lives) == 1:
        question.event, question.at = "retired", path["lives"][0]["active"][-1][1]
    allowed = WARNINGS_ANY | WARNINGS.get(question.event, set())
    warned = {n["code"] for n in result["notes"] if n["tone"] == "warning"}
    # Several genes are an answer where Ensembl records that the gene split, or where the name was that of several.
    inferred = any(kind in {"shared", "place"} for _, kind, _, _ in question.turns)
    if len(question.answers) > 1 and (inferred or question.event not in {"split", "several"}):
        return False
    return bool(question.event) and warned <= allowed and drawable(question, walk, result["to_release"])


def opened(questions: list[Question], first: list[dict[str, Any]]) -> list[Question]:
    """Return the histories the home opens with, which are chosen by hand from what the rules leave.

    Args:
        questions: The questions that may be chosen.
        first: The choice, each an ``identifier`` and its ``from_release``.

    Returns:
        list[Question]: The questions, in that order.

    Raises:
        ValueError: If one of them may not be chosen, or rests on an inferred link.
    """
    able = {(q.identifier, q.release): q for q in questions if q.event != "inferred"}
    missed = [f["identifier"] for f in first if (f["identifier"], f["from_release"]) not in able]
    if missed:
        message = f"not left by the rules: {', '.join(missed)}"
        raise ValueError(message)
    return [able[f["identifier"], f["from_release"]] for f in first]


def choose(questions: list[Question], first: list[Question], most: int = MOST) -> list[Question]:
    """Return the histories of a graph (``RULE``).

    Args:
        questions: The questions that may be chosen.
        first: Those the home opens with.
        most: How many.

    Returns:
        list[Question]: The chosen: the first, then the others in the order chosen.
    """
    chosen: list[Question] = []
    forms: Counter[str] = Counter()
    events: Counter[str] = Counter()
    years: Counter[int] = Counter()
    looks: Counter[tuple[int, int, int]] = Counter()
    series: Counter[str] = Counter()

    def wanted(q: Question) -> tuple[float, float]:
        """Return how far a question's kinds are from their shares, and how much happened to it."""
        form = (FORMS[q.form] - forms[q.form]) / FORMS[q.form]
        event = (EVENTS[q.event] - events[q.event]) / EVENTS[q.event]
        return form + event, q.score - years[q.at // 4]

    left = sorted(questions, key=lambda q: (-q.score, q.identifier))
    opening = list(first)
    while (opening or left) and len(chosen) < most:
        found = opening.pop(0) if opening else max(left, key=wanted)
        chosen.append(found)
        forms[found.form] += 1
        events[found.event] += 1
        years[found.at // 4] += 1
        looks[found.look] += 1
        series.update(found.stems)
        long = {stem for stem in found.stems if series[stem] >= SERIES_MOST}
        full = looks[found.look] * 100 >= LOOK_MOST * most
        scarce = found.event in SCARCE and events[found.event] >= EVENTS[found.event]
        left = [
            q
            for q in left
            if q.family != found.family
            and not set(q.answers) & set(found.answers)
            and not q.stems & long
            and q.course != found.course
            and not (full and q.look == found.look)
            and not (scarce and q.event == found.event)
        ]
    # Of a graph that gives fewer, the scarce kinds keep their share.
    kept = {event: EVENTS[event] * len(chosen) // most for event in SCARCE}
    return [
        q
        for i, q in enumerate(chosen)
        if q.event not in SCARCE or sum(p.event == q.event for p in chosen[: i + 1]) <= kept[q.event]
    ]


def main() -> int:
    """Run the search for one organism.

    Returns:
        int: The exit status.
    """
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("organism", help="The organism (its graph is the only one loaded).")
    parser.add_argument("folder", type=Path, help="The folder the files are written in.")
    arguments = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s: %(message)s", stream=sys.stderr)
    settings = load_settings()
    graph = prepare_registry(settings).graphs[arguments.organism]
    arguments.folder.mkdir(parents=True, exist_ok=True)
    kept = arguments.folder / f"{graph.organism}.answers.jsonl"
    answers: dict[tuple[str, int], Any] = {}
    if kept.exists():
        for line in kept.read_text(encoding="utf-8").splitlines():
            item = json.loads(line)
            answers[item["query"]["identifier"], item["query"]["from_release"]] = item["result"]
    symbols = tuple(SYMBOL_DATABASES.get(graph.organism, ()))
    asked: list[Question] = []
    genes = 0
    with kept.open("a", encoding="utf-8") as handle:
        for gene, read_at, family, names in genes_of(graph, symbols):
            genes += 1
            for version, release in read_at:
                questions = tuple(questions_of(graph, version, release, symbols))
                symbol = next((identifier for identifier, form in questions if form == "symbol"), "")
                for identifier, form in questions:
                    if form in {"symbol", "synonym"} and not tells(identifier):
                        continue
                    key = (identifier, release)
                    if key not in answers:
                        answers[key] = answer(graph, identifier, release, settings)
                        query = {"identifier": identifier, "from_release": release}
                        handle.write(json.dumps({"query": query, "result": answers[key]}) + "\n")
                    asked.append(
                        Question(identifier, release, form, gene, family, symbol, names=names, written=questions)
                    )
            if genes % 500 == 0:
                log.info("%d genes, %d questions.", genes, len(asked))
    today = Today(graph, symbols)
    hand: dict[str, list[Any]] = {"first": [], "left_out": []}
    if (by_hand := BY_HAND / f"{graph.organism}.json").exists():
        hand = json.loads(by_hand.read_text(encoding="utf-8"))
    left_out = {name.upper() for name in hand["left_out"]}
    able = [
        q
        for q in asked
        if read(q, answers[q.identifier, q.release]) and agrees(q, today) and left_in(q, today, left_out)
    ]
    log.info("%d of %d questions may be chosen: %s", len(able), len(asked), Counter((q.event) for q in able))
    first = opened(able, hand["first"])
    chosen = choose(able, first)
    if len(chosen) < FEW:
        log.info("%d chosen, which are too few: no file is written.", len(chosen))
        return 0
    body = {
        "checked_on": graph.graph.identity().content_digest,
        "first": len(first),
        "histories": [{"identifier": q.identifier, "from_release": q.release, "form": q.form} for q in chosen],
        "found": {
            "rule": RULE,
            "script": "scripts/make_histories.py",
            "date": dt.datetime.now(dt.UTC).strftime("%Y-%m-%d"),
            "genes": genes,
            "questions": len(asked),
            "able": len(able),
        },
    }
    (arguments.folder / f"{graph.organism}.json").write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")
    rows = [
        "\t".join(
            map(str, (q.identifier, q.release, q.form, q.event, q.at, q.lanes, q.turns, q.renames, q.answers, q.score))
        )
        for q in chosen
    ]
    (arguments.folder / f"{graph.organism}.chosen.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8")
    log.info("%d chosen.", len(chosen))
    return 0


if __name__ == "__main__":
    start = time.monotonic()
    status = main()
    log.info("%.0f s.", time.monotonic() - start)
    sys.exit(status)
