"""An answer's evidence checked again (``GET /organisms/{organism}/convert/evidence-check``): IDTrack's
``API.verify_evidence`` of the result ``GET .../convert`` gives with the same arguments.

The answer counts the result's rows of evidence and passes IDTrack's sentences of what was not found again through
unchanged; the cut graph is sound, so every case's evidence is found again. Its arguments and refusals are convert's,
and it searches, so it is charged as a search.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
DOCUMENTED = f"{P}/organisms/{{organism}}/convert/evidence-check"
#: Answers of the cut graph of several kinds (`web/e2e/data/cut.json`, `cases`): a history with a merge, a split, a
#: link through a shared identifier at an earlier release, a tie of genes, an answer read through another database, and
#: an identifier the graph does not hold.
CASES: list[dict[str, Any]] = [
    {"identifier": "ENSSSCG00000008777"},
    {"identifier": "ENSSSCG00000020168"},
    {"identifier": "ENSSSCG00000053533", "to_release": 86},
    {"identifier": "100144484"},
    {"identifier": "ENSSSCG00000000406.3", "from_release": 77, "to_release": 77, "to_database": "HGNC Symbol"},
    {"identifier": "ENSSSCG99999999999"},
]


@pytest.mark.parametrize("query", CASES, ids=[c["identifier"] for c in CASES])
def test_the_check_is_idtracks_of_the_answer_convert_gives(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any], query: dict[str, Any]
) -> None:
    """The rows are the result's, the problems IDTrack's (none: the cut graph's evidence is all found again)."""
    keywords = {k: v for k, v in query.items() if k != "identifier"}
    result = cut_idtrack.convert(query["identifier"], **keywords)
    response = client.get(f"{P}/organisms/pig/convert/evidence-check", params=query)
    assert response.status_code == 200
    body = check_response(response, DOCUMENTED)
    assert body["organism"] == "sus_scrofa"
    assert body["arguments"] == {
        "identifier": query["identifier"],
        "from_release": query.get("from_release"),
        "to_release": query.get("to_release"),
        "to_database": query.get("to_database"),
        "from_database": None,
        "inference": True,
    }
    assert body["rows"] == len(result.evidence)
    assert body["problems"] == list(cut_idtrack.verify_evidence(result)) == []
    converted = client.get(f"{P}/organisms/pig/convert", params=query).json()
    assert body["rows"] == len(converted["evidence"])
    assert "search;" in response.headers["server-timing"]  # a search, charged as one


def test_its_arguments_and_refusals_are_converts(client: TestClient, check_response: Callable[..., Any]) -> None:
    """A release the graph does not hold, an unknown database and a parameter convert does not take here."""
    cases: dict[str, tuple[dict[str, str | int], str]] = {
        "unknown_release": ({"identifier": "INS", "to_release": 500}, "to_release"),
        "unknown_database": ({"identifier": "INS", "to_database": "No such database"}, "to_database"),
        "unknown_parameter": ({"identifier": "INS", "explain": "true"}, "explain"),
    }
    for code, (params, argument) in cases.items():
        response = client.get(f"{P}/organisms/pig/convert/evidence-check", params=params)
        error = check_response(response, DOCUMENTED)["error"]
        assert (error["code"], error["argument"]) == (code, argument), error
    assert client.get(f"{P}/organisms/pig/convert/evidence-check").status_code == 400  # no identifier
