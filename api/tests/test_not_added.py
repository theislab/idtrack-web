"""A fault in a part that the API adds costs an answer that part, not IDTrack's answer and not the rest of a list."""

from __future__ import annotations

import csv
import io
import logging
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import certainty, forms, had_by, lives, tenure
from idtrack_web_api.adapter import Graph
from idtrack_web_api.monitor import LoadMonitor

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient

P = "/api/v1/organisms/pig"
CONVERT = "/api/v1/organisms/{organism}/convert"
#: The name whose parts fail, and two that stand beside it in a list.
NAME, BESIDE = "HSPB1", ["HTR2C", "NOT-A-GENE"]
#: What rests on the genes that had the text.
JUDGED = ["had_by", "other_meanings", "symbols_read", "symbol_of", "y_copies", "certainty"]
#: By part: what makes it, and every field that is missing without it.
PARTS: dict[str, tuple[Any, str, list[str]]] = {
    "matches": (had_by, "matches_of", JUDGED),
    "had_by": (had_by, "had_by", ["had_by", "other_meanings", "y_copies", "certainty"]),
    "symbols_read": (lives, "symbols_read", ["symbols_read", "y_copies", "certainty"]),
    "certainty": (certainty, "certainty_of", ["certainty"]),
    "form": (forms, "form_of", ["form"]),
    "current_version": (forms, "current_version", ["current_version"]),
    "symbols": (Graph, "symbol", ["certainty", "symbols", "display_names"]),
    "authority_ids": (forms, "authority_id", ["authority_ids"]),
    "path.lives": (lives, "lives_of_answer", ["path.lives"]),
}


def fail(monkeypatch: pytest.MonkeyPatch, part: str, *, everywhere: bool = False) -> None:
    """Let what makes a part fail for one name (``everywhere``: for each)."""
    module, function, _ = PARTS[part]
    works = getattr(module, function)

    def of(value: Any) -> object:
        return value.get("query_id") if isinstance(value, dict) else getattr(value, "query_id", value)

    def made(*args: Any, **kwargs: Any) -> Any:
        if everywhere or any(isinstance(text := of(value), str) and text == NAME for value in args):
            raise KeyError("a fault")  # noqa: EM101 - as a dictionary raises it
        return works(*args, **kwargs)

    monkeypatch.setattr(module, function, made)


def without(answer: dict[str, Any], fields: list[str]) -> dict[str, Any]:
    """Return an answer without some fields, and without those that hold what is found for them."""
    rest = {
        key: value for key, value in answer.items() if key not in {*fields, "not_added", "symbols", "display_names"}
    }
    if "symbols" in fields:
        rest["candidates"] = [{**candidate, "symbol": None} for candidate in rest["candidates"]]
    if "path.lives" in fields:
        rest["path"] = {**rest["path"], "lives": []}
    return rest


@pytest.mark.parametrize("part", PARTS)
def test_a_fault_costs_one_part_of_one_answer(
    client: TestClient, check_response: Callable[..., Any], monkeypatch: pytest.MonkeyPatch, part: str
) -> None:
    body = {"identifiers": [NAME, *BESIDE], "from_release": 90, "explain": True}
    whole = client.post(f"{P}/convert/batch", json=body).json()["results"]
    assert [answer["not_added"] for answer in whole] == [[], [], []]
    general = part in {"had_by", "symbols", "authority_ids"}  # asked by gene and not by name
    fail(monkeypatch, part, everywhere=general)
    answered = client.post(f"{P}/convert/batch", json=body)
    found = check_response(answered, f"{CONVERT}/batch", "post")["results"]
    missing = PARTS[part][2]
    assert found[0]["not_added"] == missing
    assert without(found[0], missing) == without(whole[0], missing)
    if not general:
        assert found[1:] == whole[1:]
    for field in set(missing) - {"path.lives"}:
        assert not found[0][field]


def test_a_row_whose_certainty_is_not_known_says_so(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    fail(monkeypatch, "certainty")
    body = {"identifiers": [NAME, *BESIDE]}
    table = client.post(f"{P}/convert/batch", params={"format": "tsv"}, json=body).text
    rows = list(csv.DictReader(io.StringIO(table), delimiter="\t"))
    assert [row["query"] for row in rows] == [NAME, *BESIDE]
    assert (rows[0]["certainty"], rows[0]["because"], rows[0]["rivals"]) == ("not_known", "", "")
    assert "not_known" not in {row["certainty"] for row in rows[1:]}
    # Who else had the name is told where the answer is not known to be settled, as where it is not.
    short = client.post(f"{P}/convert/batch", json={**body, "evidence": False}).json()["results"][0]
    assert short["had_by"]["count"] >= 1


def test_an_answer_that_lacks_a_part_is_a_fault_and_is_not_kept(
    make_client: Callable[..., TestClient], check_response: Callable[..., Any], caplog: pytest.LogCaptureFixture
) -> None:
    monitor = LoadMonitor(workers=1)
    client = make_client(monitor=monitor, rate_per_minute=0)
    asked = {"identifier": NAME, "from_release": "91"}
    with pytest.MonkeyPatch.context() as monkeypatch, caplog.at_level(logging.INFO):
        fail(monkeypatch, "form")
        for _ in range(2):
            response = client.get(f"{P}/convert", params=asked)
            assert check_response(response, CONVERT, "get")["not_added"] == ["form"]
            assert (response.headers["cache-control"], response.headers.get("etag")) == ("no-store", None)
    lines = [record.getMessage() for record in caplog.records]
    assert sum(line.endswith(" not_added (1)") for line in lines) == 2
    assert sum(line.startswith("`form` could not be added") for line in lines) <= 1  # each place of a fault once
    assert monitor.snapshot()["requests"]["faults"] == 2
    again = client.get(f"{P}/convert", params=asked)
    assert again.json()["not_added"] == []
    assert again.headers["etag"]
    assert monitor.snapshot()["requests"]["faults"] == 2


def test_a_join_keeps_its_report(
    client: TestClient, check_response: Callable[..., Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    body = {"a": [NAME, *BESIDE], "b": [NAME], "each_identifier": True, "certainty": True}
    path = "/api/v1/organisms/{organism}/join"
    fail(monkeypatch, "certainty")
    monkeypatch.setattr(tenure, "answers_of", None)
    lacking = check_response(client.post(f"{P}/join", json=body), path, "post")
    assert (lacking["not_added"], lacking["each_identifier"]) == (["each_identifier", "display_names"], None)
    named = {NAME: ["certainty"]}
    assert [one["not_added"] for one in lacking["certainty"]] == [
        named.get(one["identifier"], []) for one in lacking["certainty"]
    ]
    monkeypatch.undo()
    whole = client.post(f"{P}/join", json=body).json()
    assert whole["not_added"] == []
    assert whole["each_identifier"]
    assert whole["join"]["table"] == lacking["join"]["table"]
