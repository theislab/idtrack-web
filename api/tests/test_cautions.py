"""The cautions: the api's reading of a result's evidence, by stated rules over idtrack's own fields."""

from __future__ import annotations

import csv
import io
import json
import re
from dataclasses import replace
from pathlib import Path
from typing import TYPE_CHECKING, Any

from idtrack_web_api import limitations, tsv
from idtrack_web_api.adapter import Graph
from idtrack_web_api.cautions import CAUTIONS, LINE_WORDS, PATH_CODES, Facts, cautions_of, words
from idtrack_web_api.service import caution_facts
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable

    import pytest
    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"


def test_cautions_are_read_with_the_path_whatever_explain_asks(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]
) -> None:
    """Every answer's cautions are those of its result with the path, asked with or without `explain`."""
    identifiers = sample_identifiers(cut_idtrack, 120)
    graph = Graph(cut_idtrack)
    seen: set[str] = set()
    for arguments in ({}, {"final_database": "HGNC Symbol"}, {"to_release": 80}):
        explained = [r.to_dict() for r in cut_idtrack.convert_many(identifiers, explain=True, **arguments)]
        asked = arguments.get("final_database")
        facts = caution_facts(graph, asked if isinstance(asked, str) else None, 10.0)
        expected = [cautions_of(r, facts) for r in explained]
        for explain in (False, True):
            response = client.post(
                f"{P}/organisms/pig/convert/batch", json={"identifiers": identifiers, "explain": explain, **arguments}
            )
            results = check_response(response, f"{P}/organisms/{{organism}}/convert/batch", "post")["results"]
            assert [r["cautions"] for r in results] == expected
            seen |= {c["code"] for r in results for c in r["cautions"]}
    # The sample meets cautions that read the path and cautions that read the fields alone.
    assert seen & PATH_CODES and seen - PATH_CODES, seen


def result(**fields: Any) -> dict[str, Any]:
    """A result of idtrack's form with the fields given (the rest empty)."""
    base: dict[str, Any] = {
        "query_id": "X",
        "graph_id": "X",
        "match": "exact",
        "status": "converted",
        "from_release": 115,
        "from_release_inferred": True,
        "from_release_given": None,
        "from_databases": [],
        "to_release": 115,
        "final_database": "ensembl_gene",
        "candidates": [],
        "reasons": [],
        "no_target": False,
        "alternative_locus_genes": [],
        "other_readings": [],
        "decided_by": None,
        "path": None,
    }
    return base | fields


def candidate(**fields: Any) -> dict[str, Any]:
    base = {"gene": "G1", "target": "G1", "best": True, "bridges": 0, "unscored_steps": 0, "final_confidence": 0}
    return base | {"path": [], "final_path": []} | fields


def codes(found: list[dict[str, Any]]) -> list[str]:
    return [c["code"] for c in found]


def test_each_rule_reads_what_its_meaning_says() -> None:
    # A bridge on the best answer, with the gene it went through.
    path = {
        "nodes": [],
        "bridges": [],
        "steps": [{"kind": "bridge_near", "source": "G0", "target": "NM_1"}, {"kind": "bridge_far", "target": "G1"}],
    }
    found = cautions_of(result(candidates=[candidate(bridges=1, path=[0, 1])], path=path))
    assert codes(found) == ["bridge"] and "`NM_1`" in found[0]["text"]
    assert found[0]["limitation"] == f"{limitations.DOCUMENT}#answers-that-only-a-bridge-reaches"
    # A bare number held only at an earlier release than the target: a caution; read at the target: a note.
    old = result(query_id="1898", graph_id="1898", from_release=52, from_databases=["HGNC"], candidates=[candidate()])
    assert codes(cautions_of(old)) == ["bare_number"]
    now = old | {"from_release": 115, "from_release_inferred": False}
    assert [(c["code"], c["tone"]) for c in cautions_of(now)] == [("number_read", "note")]
    # Every best gene outside the reference sequence at the target release, with the regions.
    nodes = [
        {
            "id": "G1",
            "label": "G1",
            "active": [[100, None]],
            "non_reference": [[100, 115]],
            "places": [{"region": "HSCHR6_MHC_COX", "reference": False, "releases": [[100, 115]]}],
        }
    ]
    outside = result(candidates=[candidate()], path={"nodes": nodes, "steps": [], "bridges": []})
    found = cautions_of(outside)
    assert codes(found) == ["outside_reference"] and "HSCHR6_MHC_COX" in found[0]["text"]
    # A synonym read without letter case: both marks, the synonym's with idtrack's section of that class.
    loose = cautions_of(result(match="synonym:case", candidates=[candidate()]))
    assert codes(loose) == ["match_synonym", "match_case"]
    assert str(loose[0]["limitation"]).endswith("#symbols-typed-in-small-letters-where-symbols-are-written-in-capitals")
    # Another meaning at other releases, its releases written as runs.
    reading = {
        "reason": "other_release",
        "releases": [52, 53, 54, 60],
        "graph_id": "X",
        "genes": ["G9"],
        "match": "exact",
    }
    found = cautions_of(result(candidates=[candidate()], other_readings=[reading]))
    assert codes(found) == ["other_release"] and "52\N{EN DASH}54, 60" in found[0]["text"]
    assert found[0]["read_at"] == 60 and found[0]["ask"]["from_release"] == 60  # the way to read it there
    assert found[0]["ask"]["changes"] == ["from_release"]
    assert (
        "named another gene" in found[0]["text"]
        and "Without a release it is read as it is at release 115" in (found[0]["text"])
    )
    # Cautions come before notes, whatever the order of the rules.
    mixed = cautions_of(result(match="unicode:synonym:exact", candidates=[candidate()]))
    assert [c["tone"] for c in mixed] == ["caution", "note"]
    # The name typed is the name authority's symbol of a gene ranked below at the target release, and of no best gene.
    symbols = {"G1": ["OLD1"], "G2": ["TYPED"]}
    holders = {"G2": (61, "typed")}
    facts = Facts(
        symbol_databases=("HGNC Symbol",),
        authority_at=lambda _release: "HGNC Symbol",
        holders=lambda _name, _database, _release: holders,
        symbols_of=lambda genes, _release, _database: {g: symbols.get(g, []) for g in genes},
    )
    runner = result(
        query_id="typed", graph_id="TYPED", from_release=80, candidates=[candidate(), candidate(gene="G2", best=False)]
    )
    found = cautions_of(runner, facts)
    assert codes(found)[:1] == ["runner_named"] and found[0]["alert"]
    assert "`G2` (rank 2; since release 61)" in found[0]["text"] and "`G1` carries `OLD1`" in found[0]["text"]
    assert found[0]["ask"]["changes"] == ["from_release", "to_release"]
    assert codes(cautions_of(runner)) == []  # without the organism's symbols the rule holds nothing
    # The same where the gene that holds the name is no candidate at all: the name moved to a gene the walk never met.
    holders = {"G7.3": (56, "typed")}
    found = cautions_of(runner, facts)
    assert codes(found)[:1] == ["runner_named"]
    assert "`G7.3` (not among the candidates; since release 56)" in found[0]["text"]
    # Where a gene of the best answer holds the name (any version of its stable id), nothing is said.
    holders = {"G1": (48, "typed")}
    assert "runner_named" not in codes(cautions_of(runner, facts))
    # The best answer read through some of the databases that read the name only, with no authority nor display name.
    elsewhere = result(
        from_databases=["EntrezGene", "HGNC Symbol"],
        candidates=[
            candidate(entry_databases=["EntrezGene"], authority=False, display_name=False),
            candidate(gene="G3", best=False, entry_databases=["HGNC Symbol"]),
        ],
    )
    found = cautions_of(elsewhere, facts)
    assert codes(found) == ["name_elsewhere"] and found[0]["ask"]["from_database"] == "HGNC Symbol"
    # A symbol database that is not the organism's name authority, asked: a note with the authority as the way on.
    projected = cautions_of(
        result(candidates=[candidate()]),
        replace(facts, symbol_databases=("VGNC Symbol", "HGNC Symbol"), asked="HGNC Symbol"),
    )
    assert [(c["code"], c["ask"]["final_database"]) for c in projected] == [("projected_symbols", "VGNC Symbol")]
    # The best answer's path leaves the entry gene's id while a candidate ranked below follows the id on.
    steps = [
        {"kind": "history", "source": "ENSG1.1", "target": "ENSG9.1", "old_release": 80, "new_release": 81},
        {"kind": "history", "source": "ENSG1.1", "target": "ENSG1.2", "old_release": 90, "new_release": 91},
    ]
    branch = result(
        from_release=70,
        to_release=100,
        candidates=[
            candidate(gene="ENSG9.1", target="ENSG9.1", entry_gene="ENSG1.1", path=[0]),
            candidate(gene="ENSG1.2", target="ENSG1.2", best=False, entry_gene="ENSG1.1", path=[1]),
        ],
        path={"nodes": [], "bridges": [], "steps": steps},
    )
    found = cautions_of(branch)
    assert codes(found) == ["own_continuation"] and "own continuation rank 2:" in found[0]["text"]
    # A result without answer has no caution of its answer.
    assert cautions_of(result(status="not_found", candidates=[], graph_id=None, match=None)) == []


def test_another_reading_of_the_same_gene_is_a_note_and_its_release_is_said() -> None:
    """A reading at other releases whose genes are the best answer's is no other meaning: a note, with no way to
    read it there; one of other genes is a caution that says another gene only where its genes differ; the sentence
    says how the result itself was read: at the release given, at another one, or without a release."""
    same = {"reason": "other_release", "releases": [48, 49, 50], "graph_id": "X", "genes": ["G1"], "match": "exact"}
    given = result(from_release=67, from_release_given=67, from_release_inferred=False, match="synonym:exact")
    found = cautions_of(given | {"candidates": [candidate()], "other_readings": [same]})
    [note] = [c for c in found if c["code"] == "other_release_same_gene"]
    assert note["tone"] == "note" and note["read_at"] is None and note["ask"] is None
    assert "another gene" not in note["text"] and "the same gene as the best answer" in note["text"]
    assert "It was read at release 67, as given" in note["text"]
    assert "other_release" not in codes(found)
    other = same | {"genes": ["G9"]}
    [caution] = cautions_of(given | {"candidates": [candidate()], "other_readings": [other]})[1:]
    assert caution["code"] == "other_release" and "named another gene" in caution["text"]
    assert "It was read at release 67, as given" in caution["text"] and caution["read_at"] == 50
    fallback = given | {"from_release": 70, "candidates": [candidate()], "other_readings": [other]}
    assert "It was read at release 70, where the graph holds it" in cautions_of(fallback)[1]["text"]
    # Part of the best answer, or no gene: no "another gene".
    two = [candidate(), candidate(gene="G2", target="G2")]
    part = cautions_of(given | {"status": "tie", "candidates": two, "other_readings": [same]})[1]
    assert part["code"] == "other_release" and "part of the best answer" in part["text"]
    assert "another gene" not in part["text"]
    none = cautions_of(given | {"candidates": [candidate()], "other_readings": [same | {"genes": []}]})[1]
    assert "answers no gene" in none["text"] and "another gene" not in none["text"]


def test_the_vocabulary_states_every_caution(client: TestClient, openapi: dict[str, Any]) -> None:
    terms = client.get(f"{P}/vocabulary").json()["cautions"]
    assert [t["code"] for t in terms] == list(CAUTIONS)
    assert all(t["meaning"] and t["tone"] in {"caution", "note"} for t in terms)
    assert {t["code"] for t in terms if t["reads_path"]} == PATH_CODES
    enum = openapi["components"]["schemas"]["Caution"]["properties"]["code"]["enum"]
    assert enum == list(CAUTIONS)


def test_every_limitation_is_a_section_of_the_document_the_site_cites(
    make_client: Callable[..., TestClient],
) -> None:
    """A caution's limitation is a section of IDTrack's limitations at the documentation commit the pages quote
    (``web/src/generated/limitations.json``): the same document, every anchor one of its sections, whatever the
    server's address of the documentation is set to."""
    generated = json.loads((Path(__file__).parents[2] / "web/src/generated/limitations.json").read_text("utf-8"))
    assert generated["source"] == limitations.EVERY
    assert {s["anchor"]: s["title"] for s in generated["sections"]} == limitations.SECTIONS
    anchors = [anchor for _, _, held in CAUTIONS.values() for anchor in held]
    assert set(anchors) <= set(limitations.SECTIONS), set(anchors) - set(limitations.SECTIONS)
    moved = make_client(rate_per_minute=0, docs_url="https://docs.example.org/")
    for term in moved.get(f"{P}/vocabulary").json()["cautions"]:
        assert term["limitations"] == [limitations.url(a) for a in CAUTIONS[term["code"]][2]]


def test_the_table_names_each_results_cautions(client: TestClient, cut_idtrack: API) -> None:
    identifiers = sample_identifiers(cut_idtrack, 80)
    data = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": identifiers}).json()["results"]
    text = client.post(f"{P}/organisms/pig/convert/batch?format=tsv", json={"identifiers": identifiers}).text
    rows = list(csv.reader(io.StringIO(text), delimiter="\t", quoting=csv.QUOTE_NONE))
    column = rows[0].index("cautions")
    first_rows: dict[int, str] = {}
    for row in rows[1:]:
        first_rows.setdefault(int(row[tsv.COLUMNS.index("input_index")]), row[column])
    assert [first_rows[i] for i in range(len(identifiers))] == [";".join(codes(r["cautions"])) for r in data]
    assert any(first_rows.values())


def history_step(source: str, target: str, old: int, new: int, **fields: Any) -> dict[str, Any]:
    return {"kind": "history", "source": source, "target": target, "old_release": old, "new_release": new} | fields


def test_places_not_compared_are_a_caution_on_bridges_and_a_note_on_ensembls_steps() -> None:
    """Only a bridge (IDTrack's inference) whose places cannot be compared is a caution; a step of Ensembl's history
    so is a note in the package's own reason. Steps are counted per best path ("on each of the tied answers' paths"),
    and the missing mapping is said only for a pair of assemblies whose mapping the graph's record does not hold."""
    steps = [
        history_step("A.1", "B.1", 54, 55, reason="split", places="other_assemblies", old_assembly=36, assembly=37),
        history_step("B.1", "C.1", 66, 67, reason="split", places="other_assemblies", old_assembly=37, assembly=38),
        history_step("B.1", "D.1", 66, 67, reason="split", places="other_assemblies", old_assembly=37, assembly=38),
    ]
    two_paths = result(
        status="tie",
        from_release=48,
        candidates=[candidate(gene="C.1", target="C.1", path=[0, 1]), candidate(gene="D.1", target="D.1", path=[0, 2])],
        path={"nodes": [], "bridges": [], "steps": steps},
    )
    names = {36: "Old", 37: "Middle", 38: "New"}
    facts = Facts(mappings=frozenset({(36, 37)}), assembly_names=names)
    [note] = [c for c in cautions_of(two_paths, facts) if c["code"] == "history_places_unknown"]
    assert note["tone"] == "note" and "places_unknown" not in codes(cautions_of(two_paths, facts))
    assert "2 steps of Ensembl's history on each of the 2 tied answers' paths" in note["text"]  # 2 per path, not 3
    assert "no mapping of Middle onto New" in note["text"]  # the record holds none for this pair
    assert "Ensembl's mapping of Old onto Middle carries none" in note["text"]  # it holds this one: never "no mapping"
    # A bridge whose places cannot be compared: the caution, with the bridge's assemblies.
    nodes = [
        {"id": "G0", "places": [{"assembly": 37, "releases": [[55, 75]]}]},
        {"id": "G1", "places": [{"assembly": 38, "releases": [[76, 115]]}]},
    ]
    bridged = result(
        from_release=60,
        candidates=[candidate(bridges=1, path=[0, 1])],
        path={
            "nodes": nodes,
            "bridges": [{"source": "G0", "target": "G1", "taken": True, "places": "other_assemblies"}],
            "steps": [{"kind": "bridge_near", "source": "G0", "target": "X"}, {"kind": "bridge_far", "target": "G1"}],
        },
    )
    [caution] = [c for c in cautions_of(bridged, facts) if c["code"] == "places_unknown"]
    assert caution["tone"] == "caution" and "1 bridge on the best answer's path" in caution["text"]
    assert "no mapping of Middle onto New" in caution["text"]


def test_a_split_note_names_only_a_split_that_decided_in_the_walks_direction() -> None:
    """The split note holds where the runner-up leaves the best path at a split and the scores (or annotation) decided;
    walked back, the genes reached are the ones that merged (ancestors), never "successors"."""
    steps = [
        history_step("E.1", "S.1", 59, 60, reason="split"),
        history_step("E.1", "T.1", 59, 60, reason="split"),
        {"kind": "bridge_near", "source": "S.1", "target": "X"},
    ]
    forward = result(
        from_release=50,
        decided_by="score",
        candidates=[
            candidate(gene="S.1", target="S.1", path=[0]),
            candidate(gene="T.1", target="T.1", best=False, path=[1]),
        ],
        path={"nodes": [], "bridges": [], "steps": steps},
    )
    [note] = [c for c in cautions_of(forward) if c["code"] == "split_ranked"]
    assert "successors" in note["text"] and "ancestors" not in note["label"]
    # Another criterion decided (the bridge's gap): the split did not, so nothing is said of it.
    assert "split_ranked" not in codes(cautions_of(forward | {"decided_by": "bridge_gap"}))
    # The runner-up shares the split and leaves the path later: not the split's doing.
    later = forward | {
        "candidates": [
            candidate(gene="S.1", target="S.1", path=[0]),
            candidate(gene="Y", target="Y", best=False, path=[0, 2]),
        ]
    }
    assert "split_ranked" not in codes(cautions_of(later))
    backward = forward | {"from_release": 115, "to_release": 48}
    [back] = [c for c in cautions_of(backward) if c["code"] == "split_ranked"]
    assert back["text"].startswith("Walked back") and "merged" in back["text"] and "successors" not in back["text"]


def test_limitations_are_named_by_rules_read_from_the_answer_and_the_graph() -> None:
    """Each documented limitation the answer's own fields reveal is linked by a general rule: an accession database's
    ids (Ensembl's cross-references), a single-cell suffix read with separators as one, a synonym in another letter
    case, a name the authority spells otherwise only by case; and a target the database gives at other releases."""
    facts = Facts(kinds={"EntrezGene": "accession", "HGNC Symbol": "label"})
    number = result(query_id="100425060", graph_id="100425060", from_databases=["EntrezGene"])
    number |= {"candidates": [candidate(entry_databases=["EntrezGene"])]}
    [cross] = [c for c in cautions_of(number, facts) if c["code"] == "cross_reference"]
    assert cross["limitation"].endswith("#ensembl-s-cross-references-against-the-databases-own-files")
    assert "an EntrezGene id" in cross["text"]
    [read] = [c for c in cautions_of(number, facts) if c["code"] == "number_read"]
    assert "an EntrezGene id" in read["text"] and "a EntrezGene" not in read["text"]
    by_label = number | {"candidates": [candidate(entry_databases=["HGNC Symbol"])]}
    assert "cross_reference" not in codes(cautions_of(by_label, facts))
    suffix = cautions_of(
        result(query_id="CAV1-1", graph_id="Cav1.1", match="synonym:separator", candidates=[candidate()])
    )
    assert suffix[0]["limitation"].endswith("#single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol")
    plain = cautions_of(result(query_id="AB-C", graph_id="ABC", match="synonym:separator", candidates=[candidate()]))
    assert plain[0]["code"] == "match_synonym" and plain[0]["limitation"] is None
    # The match said in words, quoting the database's spelling, the graph's node apart.
    spelt = replace(facts, spellings=lambda _name, _release: [("C17orf44", True)])
    [synonym] = cautions_of(
        result(query_id="C17orf44", graph_id="C17ORF44", match="synonym:exact", candidates=[candidate()]), spelt
    )
    assert synonym["text"].startswith("`C17orf44` matched the synonym `C17orf44` exactly (the graph's node `C17ORF44`)")
    assert ":" not in synonym["text"].split("`")[-1]  # no code of the match in its words
    # A name the authority gives another gene, typed in another letter case: the letter-case limitation.
    authority = Facts(
        symbol_databases=("VGNC Symbol",),
        authority_at=lambda _release: "VGNC Symbol",
        holders=lambda _name, _database, _release: {"G2": (101, "AFP")},
    )
    typed = result(query_id="afp", graph_id="afp", match="synonym:exact", candidates=[candidate()])
    [runner] = [c for c in cautions_of(typed, authority) if c["code"] == "runner_named"]
    assert runner["limitation"].endswith("#symbols-typed-in-small-letters-where-symbols-are-written-in-capitals")
    assert runner["ask"]["identifier"] == "AFP"
    # No target at the release asked, but the database gives the gene ids at others: they are named, the nearest asked.
    held = Facts(asked="MGI Symbol", held_at=lambda _gene, _database: [61, 62, 115])
    none = result(status="no_target", no_target=True, from_release=52, to_release=52, candidates=[candidate()])
    [other] = cautions_of(none, held)
    assert other["code"] == "target_at_other_releases" and other["ask"]["to_release"] == 61
    assert "61\N{EN DASH}62, 115" in other["text"]
    # The class names IDTrack's documented case of a database that names a gene at some releases only (the vocabulary
    # lists it); the answer alone cannot tell that case from a later name, so the mark links no section of its own.
    assert CAUTIONS["target_at_other_releases"][2] and other["limitation"] is None


def one_sentence(line: str) -> bool:
    """Whether a line is one sentence: a capital, a number or a code span first, one full stop, at its end (code spans
    and numbers such as ``0.0455`` hold no end of a sentence)."""
    plain = re.sub(r"`[^`]*`", "x", line)
    ends = re.findall(r"[.!?](?=\s|$)", plain)
    return (line.startswith("`") or line[:1].isupper() or line[:1].isdigit()) and ends == ["."] and plain.endswith(".")


def test_every_line_is_one_sentence_of_8_to_24_words(
    client: TestClient, cut_idtrack: API, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A mark's ``line`` is what a page shows beside the answer: one sentence of 8 to 24 words that says what is
    doubtful and why, for every mark the rules make (the synthetic results of the tests above and a sample of the cut
    graph)."""
    seen: list[dict[str, Any]] = []
    rules = cautions_of

    def recording(*args: Any, **kwargs: Any) -> list[dict[str, Any]]:
        found = rules(*args, **kwargs)
        seen.extend(found)
        return found

    monkeypatch.setitem(globals(), "cautions_of", recording)
    for test in (
        test_each_rule_reads_what_its_meaning_says,
        test_another_reading_of_the_same_gene_is_a_note_and_its_release_is_said,
        test_places_not_compared_are_a_caution_on_bridges_and_a_note_on_ensembls_steps,
        test_a_split_note_names_only_a_split_that_decided_in_the_walks_direction,
        test_limitations_are_named_by_rules_read_from_the_answer_and_the_graph,
        test_a_mark_says_its_own_rule,
        test_the_other_classes_are_read_from_their_fields,
    ):
        test()
    identifiers = sample_identifiers(cut_idtrack, 120)
    for arguments in ({}, {"final_database": "HGNC Symbol"}, {"to_release": 80}):
        answers = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": identifiers, **arguments})
        seen += [c for r in answers.json()["results"] for c in r["cautions"]]
    low, high = LINE_WORDS
    wrong = [(c["code"], words(c["line"]), c["line"]) for c in seen if not low <= words(c["line"]) <= high]
    assert not wrong, wrong
    assert all(one_sentence(c["line"]) for c in seen), [c["line"] for c in seen if not one_sentence(c["line"])]
    assert sorted(set(CAUTIONS) - {c["code"] for c in seen}) == []


def test_a_mark_says_its_own_rule() -> None:
    """Each mark says the rule that produced its answer: another gene at other releases is an alert, the same gene a
    note; a split's label names the criterion that decided; a name read exactly as another gene's synonym before the
    authority's symbol in another letter case says the reading rule, not a ranking; a missing target is said by what the
    graph holds, with the other databases that hold the gene at that release."""
    reading = {"reason": "other_release", "releases": [86, 87, 95], "graph_id": "X", "genes": ["G9"], "match": "exact"}
    [other] = cautions_of(result(candidates=[candidate()], other_readings=[reading]))
    assert other["code"] == "other_release" and other["alert"] is True
    two = [candidate(), candidate(gene="G2", target="G2")]
    part = cautions_of(result(status="tie", candidates=two, other_readings=[reading | {"genes": ["G1"]}]))
    assert part[0]["code"] == "other_release" and part[0]["alert"] is False  # part of the best answer: no other gene
    same = cautions_of(result(candidates=[candidate()], other_readings=[reading | {"genes": ["G1"]}]))
    assert [(c["code"], c["alert"]) for c in same] == [("other_release_same_gene", False)]
    # The split's label and line name what decided: the annotation here, Ensembl's scores where the score did.
    steps = [history_step("E.1", "S.1", 59, 60, reason="split"), history_step("E.1", "T.1", 59, 60, reason="split")]
    split = result(
        from_release=50,
        decided_by="annotation",
        candidates=[
            candidate(gene="S.1", target="S.1", path=[0]),
            candidate(gene="T.1", target="T.1", best=False, path=[1]),
        ],
        path={"nodes": [], "bridges": [], "steps": steps},
    )
    [note] = cautions_of(split)
    assert note["label"] == "a split: its successors ranked by annotation, not by place"
    assert "the genes' annotation" in note["line"] and "score" not in note["line"]
    [scored] = cautions_of(split | {"decided_by": "score"})
    assert scored["label"] == "a split: its successors ranked by score, not by place"
    # A name read exactly as a synonym; the authority's gene holds it in capitals and is no candidate: the reading rule.
    authority = Facts(
        symbol_databases=("VGNC Symbol",),
        authority_at=lambda _release: "VGNC Symbol",
        holders=lambda _name, _database, _release: {"G2.5": (101, "AFP")},
    )
    typed = result(query_id="afp", graph_id="afp", match="synonym:exact", candidates=[candidate()])
    [runner] = [c for c in cautions_of(typed, authority) if c["code"] == "runner_named"]
    assert "was read exactly as a synonym of `G1`; an exact synonym comes before a symbol read" in runner["text"]
    assert (
        "ranked" not in runner["text"]
        and runner["label"] == "VGNC Symbol gives `afp` (written `AFP`) to another gene at 115"
    )
    # The authority's gene among the candidates (rank 2): the ranking decided, and the sentence says so.
    ranked = typed | {"candidates": [candidate(), candidate(gene="G2.5", target="G2.5", best=False)]}
    [runner] = [c for c in cautions_of(ranked, authority) if c["code"] == "runner_named"]
    assert "IDTrack ranked the best answer first" in runner["text"] and "ranked 2" in runner["line"]
    # No target in the database asked: what the graph holds there, and the databases of its form that hold the gene.
    held = Facts(
        asked="MGI Symbol",
        held_at=lambda _gene, _database: [61, 115],
        held_in=lambda _gene, _release: ["EntrezGene", "Havana gene", "MGI Symbol", "RefSeq_mRNA"],
        forms={"MGI Symbol": "gene", "Havana gene": "gene", "EntrezGene": "gene", "RefSeq_mRNA": "transcript"},
    )
    none = result(status="no_target", no_target=True, from_release=52, to_release=52, candidates=[candidate()])
    [note] = cautions_of(none, held)
    assert note["text"].startswith(
        "The graph holds no MGI Symbol id of `G1` at release 52; it holds one at releases 61"
    )
    assert "At release 52 it holds ids of the gene in EntrezGene and Havana gene: ask one of them" in note["text"]
    assert "RefSeq_mRNA" not in note["text"]  # another form: not the gene's own id


def test_the_other_classes_are_read_from_their_fields() -> None:
    """The classes no test above meets, each from the one field its rule reads."""
    one = [candidate()]
    scored = {"nodes": [], "bridges": [], "steps": [history_step("G0", "G1", 60, 61, weight=0.0455)]}
    apart = {"nodes": [], "bridges": [], "steps": [history_step("ENSG1.10", "ENSG1.11", 61, 62, places="places_apart")]}
    cases = {
        "also_read_same_step": result(
            candidates=one,
            other_readings=[{"reason": "same_step", "graph_id": "Y", "genes": ["G1"], "match": "exact"}],
        ),
        "other_reading": result(
            candidates=one,
            other_readings=[{"reason": "make_unique_suffix", "graph_id": "Y", "genes": ["G2"], "match": "exact"}],
        ),
        "final_other_release": result(candidates=[candidate(final_confidence=1)]),
        "listed_as_copy": result(candidates=one, alternative_locus_genes=["G1"]),
        "lowest_score": result(candidates=[candidate(path=[0])], path=scored),
        "places_apart": result(candidates=[candidate(gene="ENSG1.11", target="ENSG1.11", path=[0])], path=apart),
        "unscored": result(candidates=[candidate(unscored_steps=2)]),
        "one_gene": result(candidates=[candidate(target="T1"), candidate(target="T2")], final_database="RefSeq_mRNA"),
        "read_at_another_release": result(
            candidates=one, reasons=["read_at_another_release"], from_release=70, from_release_given=60
        ),
        "match_copy": result(candidates=one, query_id="TP53-1", match="copy:exact"),
        "match_version_newer_than_graph": result(candidates=one, match="version_newer_than_graph"),
        "match_version_not_judged": result(candidates=one, match="version_not_judged"),
        "match_punctuation": result(candidates=one, match="punctuation:exact"),
        "match_par_y": result(candidates=one, match="par_y:exact"),
        "match_lrg": result(candidates=one, query_id="LRG_1", match="lrg:exact"),
    }
    for code, answer in cases.items():
        assert code in codes(cautions_of(answer)), code
    [moved] = [c for c in cautions_of(cases["places_apart"]) if c["code"] == "places_apart"]
    assert (
        moved["line"] == "At 61→62 Ensembl's history moves `ENSG1` to another place; the walk follows Ensembl's record."
    )
