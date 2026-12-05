"""`POST .../join`: IDTrack's `API.join` of two lists, as JSON, its table and its page, and its refusals."""

from __future__ import annotations

import io
import json
from typing import TYPE_CHECKING, Any

import pytest
from idtrack.releases import ReleaseRange
from idtrack.report import join_html

from idtrack_web_api.adapter import JOIN_TABLE_COLUMNS

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
JOIN = f"{P}/organisms/sus_scrofa/join"
PATH = f"{P}/organisms/{{organism}}/join"

#: Two lists of the cut graph, chosen by a stated search over IDTrack's crosswalk of the graph's ids from 56 to 116
#: (``web/scripts/fixtures/record_join.py`` states it): A, written at 56, the first id of the crosswalk's classes
#: `same`, `replaced`, `retired`, `tie` and `split`, the first two ids whose answers at 116 are one gene, and an id the
#: graph never held; B, written at 116, the ids at 116 of A's `same` and `replaced` rows and two more ids of `same`.
A = [
    "ENSSSCG00000000058",
    "ENSSSCG00000001462",
    "ENSSSCG00000000468",
    "ENSSSCG00000000654",
    "ENSSSCG00000001194",
    "ENSSSCG00000001227",
    "ENSSSCG00000001228",
    "ENSSSCG00000999999",
]
B = ["ENSSSCG00000000058", "ENSSSCG00000025618", "ENSSSCG00000000066", "ENSSSCG00000000158"]
COUNTS_A = [10.0, 20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0]


def without_written(data: dict[str, Any]) -> dict[str, Any]:
    """Return a report's data without what differs between two calls: when it was written and what asked for it."""
    data = json.loads(json.dumps(data))
    for key in ("written", "command"):
        data["provenance"].pop(key)
    return data


def test_join_is_idtracks(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """The answer is IDTrack's `JoinReport.to_dict()` of the same call, with the API's request as its command."""
    body = {"a": A, "b": B, "counts_a": COUNTS_A}
    response = client.post(JOIN, json=body, headers={"x-request-id": "join-1"})
    data = check_response(response, PATH, "post")
    assert data["organism"] == "sus_scrofa"
    assert data["arguments"] == {
        "from_release_a": "infer",
        "from_release_b": "infer",
        "to_release": None,
        "to_database": None,
    }
    reference = cut_idtrack.join(A, B, counts_a=COUNTS_A).to_dict()
    assert without_written(data["join"]) == without_written(reference)
    assert data["join"]["provenance"]["command"].endswith(f"POST {JOIN}, request join-1")
    rows = data["join"]["table"]
    assert [list(row) for row in rows] == [list(JOIN_TABLE_COLUMNS)] * len(rows)
    assert [row["side"] for row in rows] == ["a"] * len(A) + ["b"] * len(B)
    # The lists exercise seven of the join's classes, and the counts are summed per class.
    classes = {row["report_class"] for row in rows}
    assert classes == {"kept", "restored", "unresolved", "tie", "merged_in_list", "not_found", "lost_by_id"}
    summary = data["join"]["summary"]
    assert summary["with_counts"] is True
    assert summary["classes"]["a"]["merged_in_list"] == {"features": 2, "counts": 130.0}
    assert "counts" not in summary["classes"]["b"]["kept"]
    assert summary["methods"]["by_symbol"] == {"a": None, "b": None}  # lists of gene ids: no symbol to join by
    assert data["join"]["methods_sentence"] == reference["methods_sentence"]


def test_join_arguments_are_idtracks(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """A release, a range and `null` for each list, the target and its database, as IDTrack takes them."""
    body = {
        "a": A,
        "b": B,
        "from_release_a": "56-60",
        "from_release_b": None,
        "to_release": 100,
        "to_database": "HGNC Symbol",
        "counts_b": [1, 2, 3, 4],
    }
    data = check_response(client.post(JOIN, json=body), PATH, "post")
    reference = cut_idtrack.join(
        A,
        B,
        from_release_a=ReleaseRange.parse("56-60"),
        from_release_b=None,
        to_release=100,
        to_database="HGNC Symbol",
        counts_b=[1, 2, 3, 4],
    ).to_dict()
    assert without_written(data["join"]) == without_written(reference)
    sides = data["join"]["summary"]["sides"]
    assert (sides["a"]["read_at"], sides["b"]["read_at"]) == ("56-60", None)
    assert data["join"]["summary"]["to_release"] == 100


def test_join_files_are_idtracks(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """`format=tsv` is `JoinReport.to_tsv`, `format=html` its page, each a file named after what made it."""
    digest = str(cut_idtrack.describe().content_digest)[:12]
    reference = cut_idtrack.join(A, B, counts_a=COUNTS_A)
    body = {"a": A, "b": B, "counts_a": COUNTS_A}
    tsv = client.post(f"{JOIN}?format=tsv", json=body, headers={"x-request-id": "join-tsv"})
    assert tsv.status_code == 200
    assert tsv.headers["content-type"] == "text/tab-separated-values; charset=utf-8"
    assert tsv.headers["content-disposition"] == f'attachment; filename="idtrack_sus_scrofa_116_{digest}_join.tsv"'
    check_response(tsv, PATH, "post")
    expected = io.StringIO()
    reference.to_tsv(expected)

    def body_lines(text: str) -> list[str]:
        return [line for line in text.split("\n") if not line.startswith("#")]

    assert body_lines(tsv.text) == body_lines(expected.getvalue())
    assert body_lines(tsv.text)[0].split("\t") == list(JOIN_TABLE_COLUMNS)
    assert any(
        line.startswith("# command idtrack-web ") and line.endswith("request join-tsv") for line in tsv.text.split("\n")
    )
    html = client.post(f"{JOIN}?format=html", json=body)
    assert html.status_code == 200
    assert html.headers["content-type"] == "text/html; charset=utf-8"
    assert html.headers["content-disposition"] == f'attachment; filename="idtrack_sus_scrofa_116_{digest}_join.html"'
    # The page is IDTrack's of the same call; only its provenance's lines of when and by what it was made differ.
    page = join_html(reference)

    def made(text: str) -> list[str]:
        return [line for line in text.split("\n") if not line.startswith(("# written", "# command"))]

    assert made(html.text) == made(page)
    assert "<script" not in html.text


def test_join_refuses_what_it_cannot_join(make_client: Callable[..., TestClient]) -> None:
    """A list over the batch's bound, counts of the wrong length or not numbers, a release or range the graph does
    not cover, a text that is no range, and an unknown format: each refused with its code and the argument."""
    client = make_client(batch_max=5)

    def refused(body: dict[str, Any], query: str = "") -> dict[str, Any]:
        response = client.post(f"{JOIN}{query}", json=body)
        assert response.status_code >= 400, response.text
        return dict(response.json()["error"]) | {"status": response.status_code}

    too_long = refused({"a": A, "b": B})
    assert (too_long["status"], too_long["code"], too_long["argument"]) == (413, "too_many_identifiers", "a")
    a, b = A[:4], B
    counts = refused({"a": a, "b": b, "counts_b": [1.0, 2.0]})
    assert (counts["status"], counts["code"], counts["argument"]) == (400, "invalid_argument", "counts_b")
    assert "2 counts for 4 features" in counts["message"]
    assert refused({"a": a, "b": b, "counts_a": ["1", "2", "3", "4"]})["code"] == "invalid_request"
    release = refused({"a": a, "b": b, "from_release_b": 200})
    assert (release["code"], release["argument"]) == ("unknown_release", "from_release_b")
    assert len(release["allowed"]) == 61
    span = refused({"a": a, "b": b, "from_release_a": "10-20"})
    assert (span["code"], span["argument"]) == ("unknown_release", "from_release_a")
    backwards = refused({"a": a, "b": b, "from_release_b": "75-74"})
    assert (backwards["code"], backwards["argument"]) == ("invalid_argument", "from_release_b")
    target = refused({"a": a, "b": b, "to_release": 300})
    assert (target["code"], target["argument"]) == ("unknown_release", "to_release")
    database = refused({"a": a, "b": b, "to_database": "not a database"})
    assert (database["code"], database["argument"]) == ("unknown_database", "to_database")
    assert refused({"a": a, "b": b}, "?format=xml")["code"] == "invalid_request"
    assert refused({"a": [], "b": b})["code"] == "invalid_request"
    assert refused({"identifiers": a})["code"] == "unknown_parameter"


@pytest.mark.parametrize("list_name", ["a", "b"])
def test_join_refuses_an_identifier_it_cannot_pass_on(client: TestClient, list_name: str) -> None:
    """An identifier with a control character inside refuses the join, `details` naming its list and index."""
    body = {"a": A[:2], "b": B[:2]}
    body[list_name] = [body[list_name][0], "ENSSSCG\x0000000058"]
    response = client.post(JOIN, json=body)
    assert response.status_code == 400
    error = response.json()["error"]
    assert (error["code"], error["argument"]) == ("invalid_identifier", list_name)
    assert error["details"][0]["location"] == ["body", list_name, 1]
