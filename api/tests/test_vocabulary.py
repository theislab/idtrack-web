"""The api's own words in ``/vocabulary`` follow idtrack: each fails here when idtrack's set of codes changes."""

from __future__ import annotations

from typing import TYPE_CHECKING

from idtrack import results

from idtrack_web_api import adapter
from idtrack_web_api.vocabulary import ANSWERING_STATUSES, WRITTEN_TITLES, vocabulary, vocabulary_text
from tests.conftest import API_ROOT

if TYPE_CHECKING:
    from fastapi.testclient import TestClient


def test_the_checked_in_vocabulary_is_current() -> None:
    """The site's documentation is made from `api/vocabulary.json`: it is what `/vocabulary` answers."""
    assert (API_ROOT / "vocabulary.json").read_text(encoding="utf-8") == vocabulary_text(), (
        "api/vocabulary.json is not what the app answers: run `idtrack-web vocabulary --output api/vocabulary.json` "
        "(and `npm run docs` in web/)"
    )


def test_the_answering_statuses_are_idtracks_statuses() -> None:
    """`answers_requested_database` is given for exactly IDTrack's statuses; those that answer in the database asked
    are statuses of IDTrack whose meanings say they answer."""
    served = vocabulary()["statuses"]
    assert [t["code"] for t in served] == list(results.STATUSES)
    assert {t["code"] for t in served if t["answers_requested_database"]} == ANSWERING_STATUSES
    assert set(results.STATUSES) >= ANSWERING_STATUSES == {"converted", "tie"}
    assert "no_target" not in ANSWERING_STATUSES


def test_every_table_is_served_from_idtrack() -> None:
    """Every table of the vocabulary but the API's own lists IDTrack's codes in IDTrack's order, marked as IDTrack's;
    no table of 0.1.3's ranking or of the API's former reading of an answer remains."""
    served = vocabulary()
    own = {"errors", "database_kinds", "identifier_kinds", "name_kinds", "text_forms", "certainties", "claims"}
    own.add("allowances")
    for key, table in served.items():
        if key in {*own, "standard_columns"}:  # the table's own columns stand beside IDTrack's
            continue
        entries = [t for group in table.values() for t in group] if isinstance(table, dict) else table
        assert entries and all(t["source"] == "idtrack" and t["title"] for t in entries), key
    assert [t["code"] for t in served["notes"]] == list(adapter.NOTE_CODES)
    assert [t["code"] for t in served["step_reasons"]] == list(adapter.STEP_REASONS)
    assert [t["code"] for t in served["evidence_kinds"]] == list(adapter.EVIDENCE_KINDS)
    assert set(served["report_classes"]) < set(adapter.REPORT_CLASSES)
    assert {"criteria", "source_modes", "cautions", "reasons", "bridge_rules"}.isdisjoint(served)


def test_titles_are_idtracks_where_it_gives_them() -> None:
    """A note's and a step reason's title is IDTrack's where IDTrack names one, else its code with spaces."""
    served = vocabulary()
    for term in served["notes"]:
        own = getattr(results.NOTE_CODES[term["code"]], "title", None)
        assert term["title"] == (own or term["code"].replace("_", " "))
    titles = getattr(results, "STEP_REASON_TITLES", {})
    for term in served["step_reasons"]:
        assert term["title"] == titles.get(term["code"], term["code"].replace("_", " "))


def test_a_title_reads_as_words() -> None:
    """A title written here is of a code its table has, and says more than the code spaced; a claim always has one,
    since a program shows it to a person beside a gene."""
    served = vocabulary()
    for key, titles in WRITTEN_TITLES.items():
        given = {t["code"]: t["title"] for t in served[key]}
        assert titles.items() <= given.items(), key
        assert all(title != code.replace("_", " ") for code, title in titles.items()), key
    assert [t["code"] for t in served["claims"]] == list(WRITTEN_TITLES["claims"])


def test_every_column_of_a_real_table_is_in_the_vocabulary(client: TestClient) -> None:
    """The columns of a table as it is sent are those of `standard_columns`, in its order, the API's own marked so."""
    text = {"content-type": "text/plain"}
    table = client.post("/api/v1/organisms/pig/convert/batch", content="INS\nNOT_A_GENE\n", headers=text).text
    header = table.splitlines()[0].split("\t")
    columns = client.get("/api/v1/vocabulary").json()["standard_columns"]
    assert header == [c["code"] for c in columns]
    assert [c["code"] for c in columns if c["source"] == "idtrack-web"] == header[len(results.STANDARD_COLUMNS) :]
    assert all(c["meaning"] for c in columns)
