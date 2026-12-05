"""The api's own words in ``/vocabulary`` follow idtrack: each fails here when idtrack's set of codes changes."""

from __future__ import annotations

from idtrack import results

from idtrack_web_api import adapter
from idtrack_web_api.vocabulary import ANSWERING_STATUSES, vocabulary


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
    own = {"errors", "database_kinds", "allowances"}
    for key, table in served.items():
        if key in own:
            continue
        entries = [t for group in table.values() for t in group] if isinstance(table, dict) else table
        assert entries and all(t["source"] == "idtrack" and t["title"] for t in entries), key
    assert [t["code"] for t in served["notes"]] == list(adapter.NOTE_CODES)
    assert [t["code"] for t in served["step_reasons"]] == list(adapter.STEP_REASONS)
    assert [t["code"] for t in served["evidence_kinds"]] == list(adapter.EVIDENCE_KINDS)
    assert set(served["report_classes"]) == set(adapter.REPORT_CLASSES)
    assert {"criteria", "source_modes", "cautions", "reasons", "bridge_rules"}.isdisjoint(served)


def test_titles_are_idtracks_where_it_gives_them() -> None:
    """A note's and a step reason's title is IDTrack's where IDTrack names one, else its code with spaces; every other
    code's title is its code with spaces."""
    served = vocabulary()
    for term in served["notes"]:
        own = getattr(results.NOTE_CODES[term["code"]], "title", None)
        assert term["title"] == (own or term["code"].replace("_", " "))
    titles = getattr(results, "STEP_REASON_TITLES", {})
    for term in served["step_reasons"]:
        assert term["title"] == titles.get(term["code"], term["code"].replace("_", " "))
    assert all(t["title"] == t["code"].replace("_", " ") for t in served["routes"])
