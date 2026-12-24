"""The search of the histories the home follows (``scripts/make_histories.py``): what it reads from an answer, which it
may choose, and how the chosen are spread over the kinds of identifiers, of events and of drawings. The answers are the
human graph's as the API sent them, recorded for the frontend's tests, and small ones written here."""

from __future__ import annotations

import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "make_histories.py"
RECORDED = ROOT / "web" / "tests" / "fixtures" / "homo_sapiens"
CHOSEN = ROOT / "web" / "scripts" / "histories"


def script() -> Any:
    """Return the script as a module."""
    spec = importlib.util.spec_from_file_location("make_histories", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # its dataclasses look their module up
    spec.loader.exec_module(module)
    return module


make = script()


def life(gene: str, first: int, last: int, *names: tuple[str, int, int]) -> dict[str, Any]:
    """Return the life of a gene as an answer gives it."""
    return {
        "gene": gene,
        "active": [[first, last]],
        "names": [{"name": name, "releases": [[a, b]]} for name, a, b in names],
    }


def step(target: str, release: int, kind: str = "history", splits: int = 0, merges: int = 0) -> dict[str, Any]:
    """Return a step of a path to a gene at a release."""
    return {
        "target": f"{target}.1",
        "kind": kind,
        "reason": kind,
        "release": release,
        "old_release": None if kind == "entry" else release - 1,
        "new_release": None if kind == "entry" else release,
        "splits": splits,
        "merges": merges,
    }


def answer(
    lives: list[dict[str, Any]], steps: list[dict[str, Any]], paths: dict[str, list[int]], **more: Any
) -> dict[str, Any]:
    """Return an answer with its path: ``paths`` gives each best candidate the numbers of its steps."""
    return {
        "to_release": 116,
        "status": "resolved" if paths else "unresolved",
        "change": None if paths else "retired",
        "notes": [],
        "candidates": [{"gene": f"{gene}.1", "best": True, "path": path} for gene, path in paths.items()],
        "path": {"lives": lives, "steps": steps},
    } | more


def asked(identifier: str = "X1", release: int = 48, form: str = "symbol", family: int = 0) -> Any:
    """Return a question of the search."""
    return make.Question(identifier, release, form, "G1", family)


def split_at(release: int) -> dict[str, Any]:
    """Return the answer of a gene that split at a release."""
    return answer(
        [life("A", 48, release - 1), life("B", release, 116), life("C", release, 116)],
        [step("A", 48, "entry"), step("B", release, splits=2), step("C", release, splits=2)],
        {"B": [0, 1], "C": [0, 2]},
    )


def test_what_happened_is_read_from_the_path() -> None:
    question = asked()
    assert make.read(question, split_at(76))
    assert (question.event, question.at, question.answers) == ("split", 76, ["B", "C"])
    assert question.look == (2, 2, 1)
    question = asked()
    moved = [life("A", 48, 75), life("B", 70, 116)]
    assert make.read(question, answer(moved, [step("A", 48, "entry"), step("B", 76, merges=2)], {"B": [0, 1]}))
    assert (question.event, question.look) == ("merged", (1, 1, 1))
    question = asked()
    named = [life("A", 48, 116, ("OLD", 48, 86), ("NEW", 87, 116))]
    assert make.read(question, answer(named, [step("A", 48, "entry")], {"A": [0]}))
    assert (question.event, question.at, question.renames) == ("renamed", 87, [87])
    question = asked()
    assert make.read(question, answer([life("A", 48, 75)], [step("A", 48, "entry")], {}))
    assert (question.event, question.at) == ("retired", 75)
    # A gene of one name to which nothing happened is no history.
    assert not make.read(asked(), answer([life("A", 48, 116)], [step("A", 48, "entry")], {"A": [0]}))


@pytest.mark.parametrize("release", [50, 115])
def test_a_path_that_parts_at_once_or_turns_at_the_last_rings_is_not_chosen(release: int) -> None:
    assert not make.read(asked(), split_at(release))


@pytest.mark.parametrize("crossed", [0, 9, 10])
def test_a_path_too_short_to_be_a_way_is_not_chosen(crossed: int) -> None:
    ended = answer([life("A", 48, 75)], [step("A", 75 - crossed, "entry")], {})
    assert make.read(asked(release=75 - crossed), ended) == (crossed >= 10)
    names = [life("A", 48, 116, ("OLD", 48, 110), ("NEW", 111, 116))]
    renamed = answer(names, [step("A", 116 - crossed, "entry")], {"A": [0]})
    assert make.read(asked(release=116 - crossed), renamed) == (crossed >= 10)


def test_an_answer_with_a_warning_of_another_matter_is_not_chosen() -> None:
    contested = split_at(76) | {"notes": [{"tone": "warning", "code": "name_now_another_gene"}]}
    assert not make.read(asked(), contested)
    assert make.read(asked(), split_at(76) | {"notes": [{"tone": "warning", "code": "tie"}]})


@pytest.mark.parametrize(
    ("name", "event"),
    [
        ("split", "split"),
        # An ID that went into one that was there already: replaced, for who asks for it, by a merge.
        ("replaced", "merged"),
        ("renamed", "renamed"),
        ("retired", "retired"),
        ("shared_identifier", "inferred"),
    ],
)
def test_a_recorded_answer_is_read_as_what_the_page_says_became_of_it(name: str, event: str) -> None:
    result = json.loads((RECORDED / f"convert_became_{name}.json").read_text(encoding="utf-8"))
    question = asked(release=result["read_at"]["first"])
    make.read(question, result)
    assert question.event == event
    assert question.answers == sorted(c["gene"].partition(".")[0] for c in result["candidates"] if c["best"])


@pytest.mark.parametrize("name", ["GNB2L1", "F8A1", "HLA-DRB1", "SOD2"])
def test_a_name_tells_something(name: str) -> None:
    assert make.tells(name)


@pytest.mark.parametrize("name", ["LOC100", "RP11-34P13.7", "AC0001", "MARCH", "OR4F5", "GUSBP1", "AB"])
def test_a_name_of_a_series_or_a_word_does_not(name: str) -> None:
    assert not make.tells(name)


def test_several_genes_are_an_answer_only_where_the_gene_is_recorded_to_have_split() -> None:
    guessed = split_at(76)
    for taken in guessed["path"]["steps"][1:]:
        taken["kind"] = "shared_identifier"
    assert not make.read(asked(), guessed)
    parted = split_at(76)
    for taken in parted["path"]["steps"][1:]:
        taken["kind"] = "kept_transcript"
    assert not make.read(asked(), parted)


def last_release(symbols: dict[str, str], synonyms: dict[str, set[str]], records: dict[str, set[str]]) -> Any:
    """Return a last release in which each gene has a symbol, and names and records are of the genes given."""
    today = object.__new__(make.Today)
    today.symbol_of = symbols
    today.symbols = {name: {gene for gene in symbols if symbols[gene] == name} for name in symbols.values()}
    today.synonyms, today.records = synonyms, records
    today.once = set(symbols.values()) | set(synonyms)
    return today


def happened(identifier: str, form: str, event: str, answers: list[str], symbol: str = "OLD") -> Any:
    """Return a question of the gene named OLD that is answered."""
    question = make.Question(identifier, 48, form, "A", 0, symbol, names=frozenset({"OLD"}))
    question.event, question.answers, question.written = event, answers, (("OLD", "symbol"), ("P1", "uniprot"))
    return question


def test_an_answer_agrees_with_the_last_release() -> None:
    today = last_release({"B": "NEW", "C": "NEW2"}, {"OLD": {"B"}, "BOTH": {"B", "C"}}, {"P1": {"B"}, "P2": {"C"}})
    assert make.agrees(happened("OLD", "symbol", "merged", ["B"]), today)
    assert make.agrees(happened("P1", "uniprot", "merged", ["B"]), today)
    # The accession is another gene's today, or the gene's symbol is.
    assert not make.agrees(happened("P2", "uniprot", "merged", ["B"]), today)
    assert not make.agrees(happened("P3", "uniprot", "merged", ["C"]), today)
    # The gene ID went to a neighbour: nobody calls the gene of the answer by the name it had.
    assert not make.agrees(happened("P3", "uniprot", "renamed", ["C"], symbol="ELSE"), today)
    # Without a symbol where it was read, nothing says that the gene of the answer is the one it was.
    assert not make.agrees(happened("G1", "gene", "merged", ["B"], symbol=""), today)
    # Renamed and named back is not renamed, and two answers of one name cannot be told apart.
    same = last_release({"B": "OLD", "C": "OLD"}, {}, {})
    assert make.agrees(happened("A", "gene", "merged", ["B"]), same)
    assert not make.agrees(happened("A", "gene", "renamed", ["B"]), same)
    assert not make.agrees(happened("A", "gene", "split", ["B", "C"]), same)
    # A gene without a symbol tells nothing.
    assert not make.agrees(happened("P3", "uniprot", "merged", ["D"], symbol="D1"), today)


def test_a_name_left_out_by_hand_is_neither_asked_for_nor_answered() -> None:
    today = last_release({"B": "New", "C": "NEW2"}, {}, {})
    question = happened("P1", "uniprot", "split", ["B", "C"], symbol="Old")
    assert make.left_in(question, today, set())
    assert make.left_in(question, today, {"ELSE"})
    # The identifier, the gene's symbol where it was read, and that of any gene of the answer; in capitals.
    for name in ("P1", "OLD", "NEW", "NEW2"):
        assert not make.left_in(question, today, {name})


def test_a_tie_agrees_with_the_last_release() -> None:
    today = last_release({"B": "NEW", "C": "NEW2"}, {"OLD": {"B"}, "BOTH": {"B", "C"}}, {"P1": {"B"}})
    # Ensembl records that the gene split: one of them bears the name still.
    assert make.agrees(happened("OLD", "symbol", "split", ["B", "C"]), today)
    # An accession that is one gene's alone is not both's.
    assert not make.agrees(happened("P1", "uniprot", "split", ["B", "C"]), today)
    # A synonym is that of each of them still, and the symbol of none.
    assert make.agrees(happened("BOTH", "synonym", "several", ["B", "C"]), today)
    assert not make.agrees(happened("OLD", "synonym", "split", ["B", "C"]), today)
    # A gene that stands off the reference sequence too, with an ID of its own there, is one gene.
    today.symbol_of["B2"] = "NEW"
    today.synonyms["BOTH"] = {"B", "B2", "C"}
    assert make.agrees(happened("BOTH", "synonym", "several", ["B", "C"]), today)
    assert not make.agrees(happened("NEW", "synonym", "several", ["B", "C"]), today)


def test_a_gene_has_ended_only_where_nothing_of_it_lives_on() -> None:
    gone = happened("OLD", "symbol", "retired", [])
    assert make.agrees(gone, last_release({"B": "NEW"}, {}, {}))
    assert not make.agrees(gone, last_release({"B": "OLD"}, {}, {}))
    assert not make.agrees(gone, last_release({"B": "NEW"}, {"OLD": {"B"}}, {}))
    assert not make.agrees(gone, last_release({"B": "NEW"}, {}, {"P1": {"B"}}))
    # A gene listed today had the name once and has none now: it may well be the same gene.
    unnamed = last_release({"B": "NEW"}, {}, {})
    unnamed.once.add("OLD")
    assert not make.agrees(gone, unnamed)


def test_the_choice_opens_with_those_chosen_by_hand_and_none_of_them_is_inferred() -> None:
    questions = [happened(name, "symbol", "merged", ["B"]) for name in ("ONE", "TWO", "THREE")]
    for i, question in enumerate(questions):
        question.family, question.answers, question.turns = i, [f"B{i}"], [(50 + 10 * i, "recorded", 0, 0)]
    by_hand = [{"identifier": "THREE", "from_release": 48}]
    assert next(q.identifier for q in make.choose(questions, make.opened(questions, by_hand), 3)) == "THREE"
    questions[2].event = "inferred"
    with pytest.raises(ValueError, match="THREE"):
        make.opened(questions, by_hand)


def test_the_chosen_are_spread_and_none_repeats_another() -> None:
    questions = []
    forms, events = list(make.FORMS), list(make.EVENTS)
    for i in range(600):
        q = make.Question(f"N{chr(65 + i % 26)}{chr(65 + i // 26)}", 48 + i % 60, forms[i % 8], f"G{i}", i // 2)
        q.event, q.at = events[i % 7], 50 + i % 60
        q.answers, q.look = [f"A{i // 2}"], (1, 1, 1) if i % 3 else (2, 2, 1)
        q.turns = [(50 + i % 60, "recorded", 0, 0)]
        questions.append(q)
    chosen = make.choose(questions, [], 50)
    assert len({q.family for q in chosen}) == len(chosen)
    assert len({q.course for q in chosen}) == len(chosen)
    assert len({gene for q in chosen for gene in q.answers}) == len(chosen)
    assert max(Counter(q.look for q in chosen).values()) <= make.LOOK_MOST * 50 / 100
    assert make.choose(questions, [], 50) == chosen
    assert all(Counter(q.event for q in chosen)[event] <= make.EVENTS[event] for event in make.SCARCE)
    # Where little else is left, the scarce kinds are still no more than their share of a hundred.
    few = make.choose([q for q in questions if q.event in make.SCARCE or q.family < 20], [], 100)
    ends = Counter(q.event for q in few)
    assert all(ends[event] <= make.EVENTS[event] * 60 // 100 for event in make.SCARCE)


def test_no_more_than_three_of_a_series_of_genes_are_shown() -> None:
    questions = []
    for i in range(12):
        form, name = ("symbol", f"Olfr{i}") if i % 2 else ("gene", f"ENSMUSG{i}")
        q = make.Question(name, 48, form, f"G{i}", i, f"Olfr{i}" if i < 8 else f"Gene{chr(65 + i)}")
        q.event, q.at, q.answers, q.turns = "merged", 50 + 4 * i, [f"A{i}"], [(50 + 4 * i, "recorded", 0, 0)]
        questions.append(q)
    chosen = make.choose(questions, [], 12)
    assert sum("OLFR" in q.stems for q in chosen) == make.SERIES_MOST
    assert {q.family for q in chosen} >= {8, 10}


def test_the_files_of_choices_name_their_rule_and_their_graph() -> None:
    files = sorted(CHOSEN.glob("*.json"))
    assert files
    for path in files:
        body = json.loads(path.read_text(encoding="utf-8"))
        assert body["found"]["rule"] == make.RULE, path.name
        assert len(body["checked_on"]) == 64, path.name
        asked_for = [h["identifier"] for h in body["histories"]]
        by_hand = make.BY_HAND / path.name
        hand = json.loads(by_hand.read_text(encoding="utf-8")) if by_hand.exists() else {"first": [], "left_out": []}
        assert asked_for[: body["first"]] == [h["identifier"] for h in hand["first"]], path.name
        assert {name.upper() for name in asked_for}.isdisjoint(name.upper() for name in hand["left_out"]), path.name
        assert 0 < len(asked_for) == len(set(asked_for)) <= make.MOST, path.name
        assert {h["form"] for h in body["histories"]} <= set(make.FORMS), path.name
