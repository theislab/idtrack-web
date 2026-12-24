"""Every example of the site asked of the real graphs of ``IDTRACK_WEB_TEST_GRAPHS`` (one missing is skipped): each
answer is the one its text needs, each fact it states is in the graph, each year is the date of a release among them
(``scripts/check_examples.py``, which asks a running server the same), and the answers the pages draw before a visitor
has asked are still the server's."""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import examples
from tests.test_examples import data_of, script
from tests.test_real_served import client_of

if TYPE_CHECKING:
    from collections.abc import Iterator

    from fastapi.testclient import TestClient

pytestmark = pytest.mark.real
RECORDED = Path(__file__).resolve().parents[2] / "web" / "src" / "generated" / "example_answers"


@pytest.fixture(scope="module", params=examples.organisms())
def checked(request: pytest.FixtureRequest, tmp_path_factory: pytest.TempPathFactory) -> Iterator[Any]:
    """The checker of one organism's examples over its real graph, and what it found."""
    for client in client_of(request.param, tmp_path_factory):

        def ask(path: str, query: dict[str, Any], body: Any, client: TestClient = client) -> Any:
            url = f"/api/v1{path}"
            return (client.get(url, params=query) if body is None else client.post(url, json=body)).json()

        checker = script().Checker(ask, data_of(request.param))
        yield checker, checker.problems()


def test_every_example_is_answered_as_its_text_says(checked: Any) -> None:
    _, problems = checked
    assert problems == []


def test_the_answers_drawn_before_a_visitor_asks_are_the_servers(checked: Any) -> None:
    checker, _ = checked
    data = checker.data
    recorded = json.loads((RECORDED / f"{data['organism']}.json").read_text(encoding="utf-8"))
    assert recorded["checked_on"] == data["checked_on"]
    assert recorded["answers"] == {key: checker.recorded[key] for key in script().shown_first(data)}
    if data.get("lists"):
        kept = json.loads((RECORDED / f"{data['organism']}.list.json").read_text(encoding="utf-8"))
        assert kept.pop("checked_on") == data["checked_on"]
        assert kept == checker.recorded_lists[next(iter(data["lists"]))]
