"""Whether an answer is settled: held to the graph's own names, and to invented answers for each reason."""

from __future__ import annotations

import re
from dataclasses import replace
from types import SimpleNamespace
from typing import TYPE_CHECKING, Any

import pytest
from idtrack.releases import ReleaseRange
from idtrack.settings import NON_BRIDGING_DATABASES

from idtrack_web_api.adapter import ConversionArguments, Graph
from idtrack_web_api.certainty import CERTAINTIES, CLAIMS, Numbered, at_the_date, certainty_of
from idtrack_web_api.forms import gives_one_entry, is_as_of_omim, served
from idtrack_web_api.had_by import releases_of

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

PIG = "/api/v1/organisms/{organism}"
P = "/api/v1/organisms/pig"
TODAY = 116
ASKED = ConversionArguments(
    from_release=None, to_release=None, to_database=None, from_database=None, explain=False, inference=True
)


def given(kind: str, *releases: list[int], of: str = "gene", database: str = "Some database") -> dict[str, Any]:
    return {"database": database, "kind": kind, "of": of, "releases": list(releases)}


def bearer(gene: str, genes: list[str] | None, *by: dict[str, Any]) -> dict[str, Any]:
    return {"gene": gene, "given_by": list(by), "genes": genes}


def answered(*genes: str, **more: Any) -> Any:
    """Return an answer of these genes, as far as its certainty reads it."""
    fields: dict[str, Any] = {
        "answer_genes": genes,
        "answer_read": ("READ",),
        "alternative_locus_genes": (),
        "agreement": "single",
        "decided_by": "record",
        "to_release": TODAY,
        "match": "exact",
        "read_at_given": None,
        "candidates": [SimpleNamespace(best=True, route="same_id", content=None, display_name=False)],
        "other_readings": [],
        "evidence": [],
        "notes": [],
    }
    return SimpleNamespace(**{**fields, **more})


def weigh(result: Any, *bearers: dict[str, Any], symbol_of: tuple[str, ...] = (), read: tuple[str, ...] = ()) -> Any:
    """Return its certainty, each gene read having been called what is the symbol of ``read`` today."""
    had: Any = {"count": len(bearers), "genes": list(bearers)}
    symbols: Any = [{"gene": "READ", "symbol": "S", "release": 50, "symbol_of": list(read)}] if read else []
    return certainty_of(result, had, symbols, symbol_of)


def test_one_gene_that_alone_had_the_name_is_settled() -> None:
    assert weigh(answered("A.1"), bearer("A", ["A.1"], given("symbol", [48, 116])), symbol_of=("A.1",)) == {
        "code": "settled",
        "because": [],
        "rivals": [],
    }


def test_a_name_that_is_another_genes_symbol_today_is_left_to_decide() -> None:
    """Ensembl's record leads from the gene of then to one, and the name stands at the other."""
    found = weigh(
        answered("D.1"),
        bearer("OLD", ["D.1"], given("symbol", [48, 50])),
        bearer("B", ["B.1"], given("symbol", [56, 116])),
        symbol_of=("B.1",),
    )
    assert found["code"] == "to_decide"
    assert found["rivals"] == [{"gene": "B.1", "claims": ["symbol_today", "name_today", "named_longest"]}]
    assert found["because"] == found["rivals"][0]["claims"]


def test_the_gene_that_had_a_name_longer_is_a_rival() -> None:
    """One release at which a database gave a name to another gene does not make the name that gene's."""
    twice = (bearer("A", ["A.1"], given("symbol", [48, 49])), bearer("B", ["B.1"], given("symbol", [50, 98])))
    assert weigh(answered("A.1"), *twice)["rivals"] == [{"gene": "B.1", "claims": ["named_longest"]}]
    known = ["another_gene_then", "last_seen"]
    assert weigh(answered("B.1"), *twice) == {"code": "noted", "because": known, "rivals": []}


def test_as_long_counts_where_the_answer_has_no_symbol_to_show() -> None:
    both = (bearer("A", ["A.1"], given("synonym", [48, 116])), bearer("B", ["B.1"], given("synonym", [48, 116])))
    assert weigh(answered("A.1"), *both)["because"] == ["named_longest"]
    alike = (bearer("A", ["A.1"], given("symbol", [82, 116])), bearer("B", ["B.1"], given("symbol", [47, 81])))
    assert weigh(answered("A.1"), *alike, symbol_of=("A.1",))["because"] == ["another_gene_then"]


def test_a_synonym_is_not_weighed_against_a_symbol() -> None:
    found = weigh(
        answered("A.1"),
        bearer("A", ["A.1"], given("symbol", [60, 70])),
        bearer("B", ["B.1"], given("synonym", [48, 115])),
    )
    assert (found["code"], found["because"]) == ("noted", ["another_gene_then", "last_seen"])


def test_a_symbol_that_was_always_the_answers_is_settled() -> None:
    """Whatever synonym a database lists elsewhere, but not where another gene had it as a symbol, or before."""
    own = bearer("A", ["A.1"], given("symbol", [50, 116]))

    def because(other: dict[str, Any], **more: Any) -> list[str]:
        found = weigh(answered("A.1", **more), own, bearer("B", ["B.1"], other), symbol_of=("A.1",))
        assert (found["code"] == "settled") == (not found["because"])
        return list(found["because"])

    assert because(given("synonym", [84, 115])) == []
    assert because(given("symbol", [84, 87])) == []
    assert because(given("synonym", [48, 115])) == ["another_gene_then"]
    # Another gene's symbol while it was the answer's by another database only.
    between = bearer("A", ["A.1"], given("symbol", [48, 49], [53, 116]), given("name", [48, 116]))
    other = bearer("B", ["B.1"], given("symbol", [50, 52]))
    assert weigh(answered("A.1"), between, other, symbol_of=("A.1",))["because"] == ["another_gene_then"]
    noted = [SimpleNamespace(tone="warning", code="other_release", genes=("B.1",))]
    assert because(given("synonym", [84, 115]), notes=noted) == []


@pytest.mark.parametrize("kind", ["symbol", "name", "synonym", "identifier"])
def test_a_symbol_that_another_gene_has_too_is_not_settled(kind: str) -> None:
    """Whatever the other gene has it as: at the target release, or at the release that the question gives."""
    own = bearer("A", ["A.1"], given("symbol", [48, 116]))

    def told(*releases: list[int], at: tuple[int, int] | None = None, genes: tuple[str, ...] = ("B.1",)) -> Any:
        read = None if at is None else SimpleNamespace(first=at[0], last=at[1])
        other = bearer("B", list(genes), given(kind, *releases))
        found = weigh(answered("A.1", read_at_given=read), own, other, symbol_of=("A.1",))
        assert (found["code"], found["rivals"]) == ("noted" if found["because"] else "settled", [])
        return found["because"]

    assert told([92, 104]) == []
    assert told([92, 104], at=(91, 91)) == told([92, 104], at=(105, 105)) == []
    assert told([92, 104], at=(95, 95)) == ["another_gene_at_release", "another_gene_then"]
    assert told([92, 104], at=(104, 110)) == ["another_gene_at_release", "another_gene_then"]
    assert told([92, 104], at=(95, 95), genes=()) == ["another_gene_at_release", "another_gene_then"]
    assert told([92, 116]) == ["another_gene_today", "another_gene_then"]
    assert told([116, 116]) == told([116, 116], at=(116, 116)) == ["another_gene_today"]
    # A gene ID of then that leads to the answer's gene is that gene.
    assert told([92, 104], at=(95, 95), genes=("A.1",)) == []


def test_a_number_that_omim_can_have_given_is_not_settled(cut_idtrack: API) -> None:
    own = bearer("A", ["A.1"], given("identifier", [48, 116]))
    had: Any = {"count": 1, "genes": [own]}
    found: Any = certainty_of(answered("A.1"), had, [], (), other_number=True)
    assert found == {"code": "noted", "because": ["other_number"], "rivals": []}
    # A tie is left to decide, whatever its text can be besides.
    tie: Any = certainty_of(answered("A.1", "B.1"), had, [], (), other_number=True)
    assert tie["because"] == ["tie"]
    # Who names the database has said whose number it is.
    graph = cut_idtrack.graph
    numbers = [one for one in graph.nodes if is_as_of_omim(one)]
    assert numbers
    asked = Graph(cut_idtrack)
    codes = set()
    for number in sorted(numbers)[:20]:
        for database in (None, "EntrezGene"):
            answer = asked.convert(number, replace(ASKED, from_database=database), 5.0)
            if answer["answer_genes"] and answer["certainty"]["code"] != "to_decide":
                codes.add(database)
                assert ("other_number" in answer["certainty"]["because"]) == (database is None)
    assert codes == {None, "EntrezGene"}


def test_a_name_after_a_clone_is_the_gene_of_the_release_given() -> None:
    """Ensembl counts the genes of a clone afresh, so that who had such a name longer says nothing of a dated list."""
    clone = "Clone_based_ensembl_gene"
    longer = bearer("B", ["B.1"], given("name", [55, 88], database=clone), given("name", [76, 88]))
    own = bearer("A", ["A.1"], given("name", [89, 103], database=clone))
    assert weigh(answered("A.1"), longer, own)["code"] == "to_decide"
    shown = [SimpleNamespace(best=True, route="same_id", content=None, display_name=True)]
    dated = answered("A.1", candidates=shown, read_at_given=SimpleNamespace(first=93, last=93))
    assert weigh(dated, longer, own) == {"code": "settled", "because": [], "rivals": []}


def test_a_numbered_copy_is_as_likely_the_other_genes() -> None:
    copy = answered("A.1", match="copy:exact")
    own = bearer("A", ["A.1"], given("symbol", [48, 116]))
    other = bearer("B", ["B.1"], given("name", [67, 109]))
    found = weigh(copy, own, other, symbol_of=("A.1",))
    assert (found["code"], found["rivals"]) == ("to_decide", [{"gene": "B.1", "claims": ["copy"]}])
    assert weigh(copy, own, symbol_of=("A.1",)) == {"code": "noted", "because": ["copy"], "rivals": []}
    # A list of a release at which one gene had the name.
    early = answered("A.1", match="copy:exact", read_at_given=SimpleNamespace(first=50, last=50))
    assert weigh(early, own, other, symbol_of=("A.1",))["because"] == ["copy"]


def test_a_text_that_no_database_has_any_more_says_so() -> None:
    gone = bearer("A", ["A.1"], given("identifier", [48, 67], of="translation"))
    assert weigh(answered("A.1"), gone) == {"code": "noted", "because": ["last_seen"], "rivals": []}
    shown = [SimpleNamespace(best=True, route="same_id", content=None, display_name=True)]
    at = SimpleNamespace(first=60, last=60)
    # At a release that was given, the ID of a gene that Ensembl showed under the name vouches for it.
    assert weigh(answered("A.1", candidates=shown, read_at_given=at), gone)["code"] == "settled"
    assert weigh(answered("A.1", candidates=shown), gone)["because"] == ["last_seen"]
    assert weigh(answered("A.1", read_at_given=at), gone)["because"] == ["last_seen"]


def test_an_accession_that_is_another_genes_today_is_left_to_decide() -> None:
    """An accession of a protein is attached to proteins alone: the gene that holds them has it."""
    then = bearer("A", ["A.1"], given("identifier", [48, 55], of="translation"))
    now = bearer("B", ["B.1"], given("identifier", [56, 116], of="translation"))
    dated = answered("A.1", read_at_given=SimpleNamespace(first=48, last=48))
    rival = {"gene": "B.1", "claims": ["name_today"]}
    assert weigh(dated, then, now) == {"code": "to_decide", "because": ["name_today"], "rivals": [rival]}
    assert weigh(answered("B.1"), then, now) == {"code": "noted", "because": ["another_gene_then"], "rivals": []}
    # A name that a gene was given in passing is another thing than the accession.
    named = bearer("B", ["B.1"], given("name", [62, 63]), *now["given_by"])
    assert weigh(dated, then, named)["because"] == ["name_today", "named_longest"]
    # That gene has it, so nothing is said of an entry that no gene has.
    had: Any = {"count": 2, "genes": [then, now]}
    found: Any = certainty_of(dated, had, [], (), other_entry=True)
    assert found["because"] == ["name_today"]


def test_a_name_that_only_a_protein_of_another_gene_had_is_not_weighed() -> None:
    own = bearer("A", ["A.1"], given("name", [63, 116]))
    beside = bearer("B", ["B.1"], given("name", [48, 116], of="translation"))
    assert weigh(answered("A.1"), own, beside) == {"code": "settled", "because": [], "rivals": []}


def test_a_retired_symbol_is_no_name_after_a_clone() -> None:
    """The name authority gave it to one gene; that a clone's gene was once called by it too changes nothing."""
    longer = bearer("B", ["B.1"], given("symbol", [55, 60]))
    own = bearer("A", ["A.1"], given("name", [76, 79], database="Clone_based_vega_gene"), given("synonym", [80, 116]))
    dated = answered("A.1", read_at_given=SimpleNamespace(first=93, last=93))
    assert weigh(dated, longer, own)["because"] == ["named_longest"]


def test_another_entry_of_the_database_is_left_to_decide(cut_idtrack: API) -> None:
    none: Any = {"count": 0, "genes": []}
    found: Any = certainty_of(answered("A.1"), none, [], (), other_entry=True)
    assert found == {"code": "to_decide", "because": ["other_entry"], "rivals": []}
    graph = cut_idtrack.graph
    assert gives_one_entry(graph, served(graph), "EntrezGene", TODAY)
    assert not gives_one_entry(graph, served(graph), "ensembl_transcript", TODAY)


def test_a_name_made_of_a_number_is_as_sure_as_the_number() -> None:
    had: Any = {"count": 1, "genes": [bearer("A", ["A.1"], given("name", [67, 89]))]}

    def told(number: Numbered | None, *genes: str) -> Any:
        return certainty_of(answered(*genes), had if genes else {"count": 0, "genes": []}, [], (), number=number)

    assert told(None, "A.1") == {"code": "noted", "because": ["last_seen"], "rivals": []}
    # The number is the gene's still, or was given up as the name was, its entry merged into the gene's own.
    assert told(Numbered(["A.1"], (), other_entry=False, today=True), "A.1")["code"] == "settled"
    assert told(Numbered(["A.1"], (), other_entry=False, today=False), "A.1")["because"] == ["last_seen"]
    assert told(Numbered(["A.1"], (), other_entry=True, today=False), "A.1") == {
        "code": "to_decide",
        "because": ["other_entry"],
        "rivals": [],
    }
    # It is another gene's: that gene is named, also where the name leads to none.
    beside = [{"gene": "B.1", "claims": ["number_in_name"]}]
    for today in (True, False):
        elsewhere = Numbered(["B.1"], (), other_entry=False, today=today)
        assert told(elsewhere, "A.1") == {"code": "to_decide", "because": ["number_in_name"], "rivals": beside}
        assert told(elsewhere) == {"code": "to_decide", "because": ["no_gene", "number_in_name"], "rivals": beside}
    # The gene of the answer once more, on another sequence, is no other gene.
    assert told(Numbered(["B.1"], ("A.1",), other_entry=False, today=True), "A.1")["because"] == ["last_seen"]


def test_every_name_made_of_a_number_is_held_to_the_number(cut_idtrack: API) -> None:
    graph = Graph(cut_idtrack)
    names = sorted({found[1] for node in cut_idtrack.graph.nodes if (found := re.search(r"(?:^|::)(LOC\d+)$", node))})
    seen = set()
    for name in names:
        answer = graph.convert(name, ASKED, 5.0)
        number = graph.convert(name[3:], replace(ASKED, from_database="EntrezGene"), 5.0)
        genes, others = set(answer["answer_genes"]), set(number["answer_genes"])
        because = (answer["certainty"] or {"because": []})["because"]
        rivals = {one["gene"] for one in (answer["certainty"] or {"rivals": []})["rivals"]}
        apart = {*answer["alternative_locus_genes"], *answer["y_copies"]}
        assert others - genes - apart <= rivals, name
        assert ("number_in_name" in because) == bool(others - genes - apart), name
        if genes and genes == others:
            unsure = number["certainty"]["because"]
            assert ("other_entry" in because) == ("other_entry" in unsure), name
            assert "last_seen" not in because or number["read_at"]["last"] < TODAY, name
            seen.add("other_entry" if "other_entry" in because else answer["certainty"]["code"])
        elif others:
            seen.add("another gene")
    assert seen == {"other_entry", "settled", "noted", "to_decide", "another gene"}


def test_a_number_of_a_transcript_is_no_name_of_a_gene() -> None:
    found = weigh(
        answered("A.1"),
        bearer("A", ["A.1"], given("identifier", [48, 60])),
        bearer("B", ["B.1"], given("identifier", [48, 116], of="transcript")),
    )
    assert found["code"] == "settled"


def test_a_name_whose_gene_ended_is_left_to_decide() -> None:
    found = weigh(
        answered("A.1"),
        bearer("GONE", [], given("symbol", [48, 75])),
        bearer("A", ["A.1"], given("symbol", [60, 62])),
    )
    assert found == {"code": "to_decide", "because": ["ended"], "rivals": []}


def test_evidence_against_the_answer_counts_unless_the_answer_still_has_the_name() -> None:
    """The rows that count, of the genes read: the transcripts name the gene that holds the most of them."""
    rows = [
        SimpleNamespace(kind=kind, votes=votes, entry_gene=entry, gene=gene, objects=objects)
        for kind, votes, entry, gene, objects in (
            ("gene_record", True, "READ", "A.1", ()),
            ("kept_transcript", True, "READ", "A.1", ("T1",)),
            ("kept_transcript", True, "READ", "B.1", ("T2", "T3")),
            ("kept_transcript", False, "READ", "C.1", ("T4", "T5", "T6")),
            ("kept_transcript", True, "OTHER", "D.1", ("T4", "T5", "T6")),
        )
    ]
    contested = answered("A.1", agreement="contested", evidence=rows)
    name = bearer("A", ["A.1"], given("symbol", [48, 116]))
    assert weigh(contested, name)["rivals"] == [{"gene": "B.1", "claims": ["evidence"]}]
    assert weigh(contested, name, symbol_of=("A.1",))["because"] == []


def test_an_id_of_another_gene_symbol_and_a_link_of_few_transcripts_are_left_to_decide() -> None:
    few = answered(
        "A.1", decided_by="content", candidates=[SimpleNamespace(best=True, route="transcript_record", content=(1, 3))]
    )
    assert weigh(few, read=("B.1",)) == {
        "code": "to_decide",
        "because": ["symbol_read", "minority"],
        "rivals": [{"gene": "B.1", "claims": ["symbol_read"]}],
    }
    assert weigh(few)["because"] == ["minority"]
    assert weigh(few, read=("A.1",))["because"] == ["replaced"]
    # The same ID stands for itself, whatever its gene was called.
    assert weigh(answered("A.1"), read=("B.1",)) == {"code": "noted", "because": ["symbol_read"], "rivals": []}


def test_a_tie_names_the_gene_that_it_lacks() -> None:
    found = weigh(
        answered("A.1", "B.1"),
        bearer("A", ["A.1"], given("symbol", [61, 62])),
        bearer("B", ["B.1"], given("symbol", [63, 64])),
        bearer("C", ["C.1"], given("symbol", [76, 98])),
    )
    assert found["because"] == ["tie", "named_longest"]
    assert found["rivals"] == [{"gene": "C.1", "claims": ["named_longest"]}]


def test_no_gene_is_left_to_decide_only_where_there_is_one_to_propose() -> None:
    assert weigh(answered()) is None
    lost = weigh(answered(), bearer("B", ["B.1"], given("symbol", [80, 116])), symbol_of=("B.1",))
    assert (lost["code"], lost["because"][0]) == ("to_decide", "no_gene")
    called = weigh(answered(), read=("B.1",))
    assert (called["code"], called["because"]) == ("to_decide", ["no_gene", "symbol_read"])
    assert called["rivals"] == [{"gene": "B.1", "claims": ["symbol_read"]}]
    # Whom the text itself names comes before what a gene of the text was called besides.
    named = weigh(answered(), bearer("C", ["C.1"], given("synonym", [80, 116])), read=("B.1",))
    assert named["rivals"] == [{"gene": "C.1", "claims": ["name_today", "named_longest"]}]
    date = SimpleNamespace(reason="spreadsheet_date", genes=("M.1",))
    assert weigh(answered(other_readings=[date])) == {"code": "to_decide", "because": ["no_gene"], "rivals": []}


def test_a_gene_id_that_leads_to_a_gene_from_its_last_release_says_so(client: TestClient) -> None:
    def ask(**more: Any) -> dict[str, Any]:
        params = {"identifier": "ENSSSCG00000037597", "to_release": 80, **more}
        told: dict[str, Any] = client.get(f"{P}/convert", params=params).json()
        return told

    [gene] = ask()["answer_genes"]
    lost = ask(from_release=90)
    assert lost["answer_genes"] == []
    assert (lost["certainty"]["code"], lost["certainty"]["because"]) == ("to_decide", ["no_gene", "last_release"])
    assert [(rival["gene"], rival["claims"]) for rival in lost["certainty"]["rivals"]] == [(gene, ["last_release"])]
    assert ask(from_release=90, inference=False)["certainty"] is None


def test_a_copy_on_y_is_no_rival() -> None:
    had: Any = {"count": 1, "genes": [bearer("X", ["X.1"], given("symbol", [48, 116]))]}
    assert certainty_of(answered("X.1"), had, [], ("X.1", "Y.1"), copies={"Y.1"})["code"] == "settled"  # type: ignore[index]


def test_a_gene_of_a_haplotype_with_the_name_of_its_own_is_another_gene() -> None:
    """A copy has the symbol of the answer's gene; HLA-DRB4, on some haplotypes only, is no copy of HLA-DRB1."""
    answer = answered("A.1", alternative_locus_genes=("B.1",))
    had: Any = {"count": 1, "genes": [bearer("A", ["A.1"], given("name", [48, 75]))]}
    assert certainty_of(answer, had, [], ("B.1",), copies={"B.1"})["code"] != "to_decide"  # type: ignore[index]
    found = certainty_of(answer, had, [], ("B.1",))
    assert found is not None
    assert found["rivals"] == [{"gene": "B.1", "claims": ["symbol_today"]}]


def test_the_gene_that_holds_a_transcript_now_is_a_rival() -> None:
    had: Any = {"count": 0, "genes": []}
    found = certainty_of(answered("A.1"), had, [], (), part_of=("B.1",))
    assert found is not None
    assert (found["code"], found["rivals"]) == ("to_decide", [{"gene": "B.1", "claims": ["name_today"]}])
    assert certainty_of(answered("A.1"), had, [], (), part_of=("A.1", "B.1"))["code"] == "settled"  # type: ignore[index]


def test_a_symbol_in_other_letters_is_a_rival() -> None:
    """Vma21 is a synonym of one gene, and VMA21 the symbol of another, which IDTrack notes."""
    elsewhere = SimpleNamespace(tone="warning", code="name_now_another_gene", genes=("V.1",))
    found = weigh(answered("A.1", notes=[elsewhere]), bearer("A", ["A.1"], given("synonym", [48, 116])))
    assert (found["code"], found["rivals"]) == ("to_decide", [{"gene": "V.1", "claims": ["symbol_today"]}])


def test_another_reading_counts_where_its_genes_are_not_among_those_of_the_text() -> None:
    def read(gene: str) -> str:
        note = SimpleNamespace(tone="warning", code="other_reading", genes=(gene,))
        found = weigh(
            answered("A.1", notes=[note]), bearer("A", ["A.1"], given("symbol", [48, 116])), symbol_of=("A.1",)
        )
        return str(found["code"])

    assert (read("A.1"), read("V.1")) == ("settled", "noted")


def test_a_note_about_the_spelling_is_nothing_to_know() -> None:
    def warned(code: str) -> str:
        found = weigh(answered("A.1", notes=[SimpleNamespace(tone="warning", code=code, genes=())]))
        return str(found["code"])

    assert warned("match_case") == "settled"
    assert warned("match_embedded") == "noted"
    assert warned("shared_identifier") == "noted"


def test_a_name_that_was_another_genes_at_the_date_of_its_list_is_left_to_decide() -> None:
    noted: Any = {"code": "noted", "because": ["another_gene_then"], "rivals": []}
    decide: Any = {
        "code": "to_decide",
        "because": ["tie", "evidence"],
        "rivals": [{"gene": "C.1", "claims": ["evidence", "named_longest"]}, {"gene": "B.1", "claims": ["evidence"]}],
    }

    def told(sure: Any, first: int, last: int, answer: Any = None, copies: tuple[str, ...] = ()) -> Any:
        """The certainty beside a gene that had the text at releases 50 to 54, of a list that fits these releases."""
        meanings: Any = [
            {"databases": ["Some database"], "releases": [*range(50, 55)], "named": ["OLD"], "genes": ["B.1", "A.1"]},
            {"databases": ["Some database"], "releases": [*range(50, 55)], "named": ["GONE"], "genes": None},
        ]
        return at_the_date(sure, answer or answered("A.1"), meanings, ReleaseRange(first, last), copies)

    dated = {"code": "to_decide", "because": ["name_at_date", "another_gene_then"]}
    rival = {"gene": "B.1", "claims": ["name_at_date"]}
    assert told(noted, 52, 52) == {**dated, "rivals": [rival]}
    assert told(noted, 45, 54) == {**dated, "rivals": [rival]}  # at half of them
    assert told(noted, 44, 54) == noted  # at 5 of 11
    assert told(noted, 60, 65) == noted
    assert told(noted, 50, TODAY) == noted  # the list fits the target release as well
    # A gene that speaks for itself in other ways comes after the one of the list's date, which keeps what else it has.
    assert told(decide, 50, 54) == {
        "code": "to_decide",
        "because": ["name_at_date", "tie", "evidence"],
        "rivals": [{"gene": "B.1", "claims": ["name_at_date", "evidence"]}, decide["rivals"][0]],
    }
    # Settled stays settled, a copy is no other gene, and without an answer there is nothing it could be instead of.
    settled = {**noted, "code": "settled", "because": []}
    assert told(settled, 50, 54) == settled
    assert told(noted, 50, 54, copies=("B.1",)) == noted
    assert told(noted, 50, 54, answered()) == noted
    assert told(None, 50, 54) is None
    assert at_the_date(noted, answered("A.1"), [], None) == noted


@pytest.mark.parametrize("fits", ["70-75", "72", 72, "70-116"])
def test_the_releases_a_list_fits_change_nothing_but_the_certainty(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API, fits: str | int
) -> None:
    graph = cut_idtrack.graph
    texts = sorted(node for node in graph.nodes if graph.node_type(node) == "external")[::9]

    def ask(**more: Any) -> list[Any]:
        told = check_response(
            client.post(f"{P}/convert/batch", json={"identifiers": texts, **more}),
            f"{PIG}/convert/batch",
            method="post",
        )
        results: list[Any] = told["results"]
        return results

    first, _, last = str(fits).partition("-")
    dated = range(int(first), int(last or first) + 1)
    changed = 0
    for plain, answer in zip(ask(), ask(list_releases=fits), strict=True):
        before, after = plain.pop("certainty"), answer.pop("certainty")
        names = [(one.pop("symbols"), one.pop("display_names")) for one in (plain, answer)]
        assert plain == answer
        assert all(known.items() <= more.items() for known, more in zip(*names, strict=True))
        weighed = before and before["code"] != "settled" and answer["answer_genes"] and 116 not in dated
        then = {
            gene
            for meaning in answer["other_meanings"]
            if weighed and 2 * len(set(meaning["releases"]) & set(dated)) >= len(dated)
            for gene in meaning["genes"] or ()
        } - {*answer["answer_genes"], *answer["y_copies"]}
        if before == after:
            assert then <= set(answer["alternative_locus_genes"]), answer["query_id"]
            continue
        changed += 1
        assert after["code"] == "to_decide" and after["because"] == ["name_at_date", *before["because"]]
        leading = [rival["gene"] for rival in after["rivals"] if rival["claims"][0] == "name_at_date"]
        assert set(leading) <= then and [rival["gene"] for rival in after["rivals"]][: len(leading)] == leading
        assert after["rivals"][0]["gene"] == leading[0]
    assert (changed > 0) == (116 not in dated)


@pytest.mark.parametrize("release", [None, 80, 101])
def test_an_answer_says_what_the_record_of_its_name_says(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API, release: int | None
) -> None:
    """No answer of the graph is called settled while its record holds another gene, nor left open without a reason."""
    graph = cut_idtrack.graph
    texts = sorted(node for node in graph.nodes if graph.node_type(node) == "external")[::9]
    asked = {"identifiers": texts, "from_release": release}
    told = check_response(client.post(f"{P}/convert/batch", json=asked), f"{PIG}/convert/batch", method="post")
    codes = set()
    for answer in told["results"]:
        certainty = answer["certainty"]
        genes = set(answer["answer_genes"])
        if certainty is None:
            assert not genes
            continue
        codes.add(certainty["code"])
        assert certainty["code"] in CERTAINTIES
        assert set(certainty["because"]) <= set(CLAIMS)
        rivals = {rival["gene"] for rival in certainty["rivals"]}
        assert not rivals & genes
        assert all(rival["claims"] for rival in certainty["rivals"])
        # Of a name after a clone, asked at a release, only who had it there.
        bearers = answer["had_by"]["genes"]
        if release and any(by["database"] in NON_BRIDGING_DATABASES for one in bearers for by in one["given_by"]):
            bearers = [one for one in bearers if release in releases_of(one["given_by"])]
        others = {
            gene
            for one in bearers
            if any(by["of"] == "gene" for by in one["given_by"])
            for gene in one["genes"] or ()
            if genes.isdisjoint(one["genes"])
        }
        if certainty["code"] == "settled":
            assert not others or genes <= set(answer["symbol_of"]), answer["query_id"]
            assert len(genes) == 1
            # Nor has another gene the text at the target release, or had it at the release given.
            for one in bearers:
                if genes.isdisjoint(one["genes"]) and not set(one["genes"]) <= set(answer["y_copies"]):
                    at = releases_of([by for by in one["given_by"] if by["of"] == "gene"])
                    assert at.isdisjoint({116, release}), answer["query_id"]
        assert (certainty["code"] == "settled") == (not certainty["because"])
        if genes and not rivals and certainty["code"] != "to_decide":
            assert set(answer["symbol_of"]) <= genes, answer["query_id"]
    assert "settled" in codes
