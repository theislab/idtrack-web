"""`POST .../join`: IDTrack's `API.join` of two lists, as JSON, its table and its page, and its refusals."""

from __future__ import annotations

import io
import json
from dataclasses import replace
from types import SimpleNamespace
from typing import TYPE_CHECKING, Any

import pytest
from idtrack.crosswalk import gene_ids_at
from idtrack.releases import ReleaseRange
from idtrack.report import authority_symbol, join_html

from idtrack_web_api.adapter import JOIN_TABLE_COLUMNS
from idtrack_web_api.guard import API_POLICY
from idtrack_web_api.kept import KeptReports, request_key

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

    from idtrack_web_api.adapter import Joined
    from idtrack_web_api.monitor import LoadMonitor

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


def without_dating(data: dict[str, Any]) -> dict[str, Any]:
    """Return a report's data also without what the API says of a list it does not read at its dating's range."""
    data = without_written(data)
    for side in ("a", "b"):
        data["summary"]["sides"][side].pop("dating")
        data["provenance"]["options"].pop(f"dating_{side}", None)
    return data


def test_join_is_idtracks(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """The answer is IDTrack's `JoinReport.to_dict()` of the same call, with the API's request as its command."""
    body = {"a": A, "b": B, "from_release_a": 56, "from_release_b": 116, "counts_a": COUNTS_A}
    response = client.post(JOIN, json=body, headers={"x-request-id": "join-1"})
    data = check_response(response, PATH, "post")
    assert data["organism"] == "sus_scrofa"
    assert data["arguments"] == {
        "from_release_a": 56,
        "from_release_b": 116,
        "to_release": None,
        "to_database": None,
        "each_identifier": False,
        "certainty": False,
    }
    reference = cut_idtrack.join(A, B, from_release_a=56, from_release_b=116, counts_a=COUNTS_A).to_dict()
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


def test_a_list_not_read_at_its_range_says_why(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    """Asked with `infer` (the default), neither list is read at its range (A's spans 34 releases, B's holds the
    target): the join is the one without a source release, and each side and the provenance say why."""
    data = check_response(client.post(JOIN, json={"a": A, "b": B}), PATH, "post")
    assert (data["arguments"]["from_release_a"], data["arguments"]["from_release_b"]) == ("infer", "infer")
    reference = cut_idtrack.join(A, B, from_release_a=None, from_release_b=None).to_dict()
    assert without_dating(data["join"]) == without_dating(reference)
    sides, options = data["join"]["summary"]["sides"], data["join"]["provenance"]["options"]
    for side, listed, why in (("a", A, "34 releases alike (56 to 89)"), ("b", B, "the target release among them")):
        dated = cut_idtrack.date_list(listed).sentence
        assert sides[side]["dating"].startswith(f"{dated}. ") and why in sides[side]["dating"]
        assert options[f"dating_{side}"] == sides[side]["dating"] and options[f"from_release_{side}"] is None
        assert sides[side]["read_at"] is None


def test_a_list_of_a_narrow_range_is_joined_as_idtracks_infer(client: TestClient, cut_idtrack: API) -> None:
    """A list that fits few releases before the target best is read there, as IDTrack's own `infer`."""
    a = [gene for genes in gene_ids_at(cut_idtrack, 80).values() for gene in genes][:60]
    data = client.post(JOIN, json={"a": a, "b": B, "from_release_b": 116}).json()["join"]
    reference = cut_idtrack.join(a, B, from_release_a="infer", from_release_b=116).to_dict()
    assert without_written(data) == without_written(reference)
    assert data["summary"]["sides"]["a"]["read_at"] == str(cut_idtrack.date_list(a).range)


def test_each_list_of_a_join_follows_the_rule(client: TestClient, cut_idtrack: API) -> None:
    """Of a list that Ensembl's annotation wrote and one of official symbols, both of release 80, the first is read at
    its date and the second as today, with the reason and the range to give instead."""
    genes = [gene for genes in gene_ids_at(cut_idtrack, 80).values() for gene in genes][:60]
    b = list(dict.fromkeys(name for name in (authority_symbol(cut_idtrack, gene, 80) for gene in genes) if name))
    graph = cut_idtrack.graph
    clone = ("Clone_based_ensembl_gene", graph.serving_assembly[80], 80)
    a = [*sorted(n for n in graph.nodes if graph.node_type(n) == "external" and clone in graph.trios(n))[:12], *b[:12]]
    data = client.post(JOIN, json={"a": a, "b": b}).json()["join"]
    at = cut_idtrack.date_list(a).range
    reference = cut_idtrack.join(a, b, from_release_a=at, from_release_b=None).to_dict()
    sides = data["summary"]["sides"]
    assert data["table"] == json.loads(json.dumps(reference["table"]))
    assert (sides["a"]["read_at"], sides["b"]["read_at"]) == (str(at), None)
    fits = cut_idtrack.date_list(b).range
    assert fits is not None
    assert sides["b"]["dating"].endswith(
        f"the list fits releases {fits.first} to {fits.last}, which you can give instead."
    )


def test_join_files_are_idtracks(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """`format=tsv` is `JoinReport.to_tsv`, `format=html` its page, each a file named after what made it."""
    digest = str(cut_idtrack.describe().content_digest)[:12]
    reference = cut_idtrack.join(A, B, from_release_a=None, from_release_b=None, counts_a=COUNTS_A)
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
    assert html.headers["content-security-policy"] == API_POLICY.decode()  # a file to save, never a page of the site
    assert html.headers["content-disposition"] == f'attachment; filename="idtrack_sus_scrofa_116_{digest}_join.html"'
    # The page is IDTrack's of the same call; only its provenance's lines of when and by what it was made differ.
    page = join_html(reference)

    def made(text: str) -> list[str]:
        return [line for line in text.split("\n") if not line.startswith(("# written", "# command", "# options"))]

    differ = [(ours, theirs) for ours, theirs in zip(made(html.text), made(page), strict=True) if ours != theirs]
    assert all("cannot tell when it was written" in ours for ours, _ in differ), differ
    assert "<script" not in html.text


def test_join_refuses_what_it_cannot_join(make_client: Callable[..., TestClient]) -> None:
    """A list over the join's bound, counts of the wrong length or not numbers, a release or range the graph does
    not cover, a text that is no range, and an unknown format: each refused with its code and the argument."""
    client = make_client(join_max=5)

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


# ------------------------------------------------------------------------------------------------------------------
# The bound of each list, and the report kept for the join's other formats


def searches(client: TestClient) -> int:
    """The searches the app's load monitor counted (each search counted when it ends)."""
    monitor: LoadMonitor = client.app.app.state.monitor  # type: ignore[attr-defined]  # ListedCodes, then FastAPI
    return monitor.searches_measured()


@pytest.mark.parametrize("list_name", ["a", "b"])
def test_each_list_is_bounded_by_join_max_before_any_search(
    make_client: Callable[..., TestClient], check_response: Callable[..., Any], list_name: str
) -> None:
    """A list of exactly `join_max` identifiers is joined; one more is refused `413 too_many_identifiers` before any
    search, naming its list and the bound, and saying how larger lists are joined (IDTrack's own command)."""
    client = make_client(join_max=5, rate_per_minute=0)
    five = (A + B)[:5]
    body: dict[str, Any] = {"a": A[:2], "b": B[:2], list_name: five}
    assert check_response(client.post(JOIN, json=body), PATH, "post")["join"]["table"]
    before = searches(client)
    body[list_name] = [*five, "ENSSSCG00000000066"]
    response = client.post(JOIN, json=body)
    check_response(response, PATH, "post")
    assert searches(client) == before
    error = response.json()["error"]
    assert (response.status_code, error["code"], error["argument"]) == (413, "too_many_identifiers", list_name)
    assert [(d["limit"], d["most"], d["given"], d["location"]) for d in error["details"]] == [
        ("join_max", 5, 6, ["body", list_name])
    ]
    assert error["message"] == (
        f"The list `{list_name}` has 6 identifiers; this server takes at most 5 here (`join_max`). Larger lists are "
        "joined with IDTrack itself: `idtrack join sus_scrofa a.txt b.txt --to-release 116`."
    )
    # The command names the target release the request asks for.
    body["to_release"] = 100
    assert "--to-release 100`" in client.post(JOIN, json=body).json()["error"]["message"]
    assert searches(client) == before
    assert client.get(f"{P}/limits").json()["join_max"] == 5


@pytest.mark.parametrize("span", ["60-69", "infer"])
def test_a_join_of_more_readings_than_it_may_take_is_refused_before_any_search(
    make_client: Callable[..., TestClient],
    check_response: Callable[..., Any],
    cut_idtrack: API,
    monkeypatch: pytest.MonkeyPatch,
    span: str,
) -> None:
    """A list is read once at every release of its range, given or dated: the readings are counted before the search,
    each identifier once however often it stands in the list, and the refusal names the list and what to send."""
    genes = [gene for genes in gene_ids_at(cut_idtrack, 80).values() for gene in genes][:60]
    read_at = str(cut_idtrack.date_list(genes).range) if span == "infer" else span
    first, last = (int(end) for end in read_at.split("-"))
    takes = 60 * (last - first + 1)
    body = {"a": [*genes, *genes[:5]], "b": B[:2], "from_release_a": span, "from_release_b": 116}
    enough = make_client(join_readings_max=takes + 2, rate_per_minute=0)
    report = check_response(enough.post(JOIN, json=body), PATH, "post")["join"]
    assert report["summary"]["sides"]["a"]["read_at"] == read_at

    client = make_client(join_readings_max=takes + 1, rate_per_minute=0)
    monkeypatch.setattr("idtrack.API.join", lambda *_, **__: pytest.fail("searched"))
    response = client.post(JOIN, json=body)
    check_response(response, PATH, "post")
    error = response.json()["error"]
    assert (response.status_code, error["code"], error["argument"]) == (413, "too_many_readings", "a")
    assert [(d["limit"], d["most"], d["given"]) for d in error["details"]] == [
        ("join_readings_max", takes + 1, takes + 2)
    ]
    where = f"fits releases {read_at} alike" if span == "infer" else f"is read at releases {read_at}"
    assert error["message"].startswith(
        f"The list `a` {where}, and each of its 60 identifiers would be read at every one of them: {takes + 2} readings"
    )
    assert "Name the release the list was written at (`from_release_a`)" in error["message"]
    # Its release given, the same list is read once and joined.
    monkeypatch.undo()
    assert client.post(JOIN, json={**body, "from_release_a": last}).status_code == 200


@pytest.mark.parametrize(
    ("most", "named"),
    [
        (60 * 10 + 40 * 20 - 1, ["b"]),
        (60 * 10 + 40, ["b"]),
        (60 * 10 + 40 - 1, ["b", "a"]),
        (60 + 40, ["b", "a"]),
    ],
)
def test_the_refusal_names_each_list_that_is_to_be_read_at_one_release(
    make_client: Callable[..., TestClient],
    check_response: Callable[..., Any],
    cut_idtrack: API,
    most: int,
    named: list[str],
) -> None:
    """What it names, given at one release each, is enough for the join, and no list is named for nothing."""
    genes = [gene for genes in gene_ids_at(cut_idtrack, 80).values() for gene in genes][:60]
    body = {"a": genes, "b": genes[:40], "from_release_a": "70-79", "from_release_b": "70-89"}
    client = make_client(join_readings_max=most, rate_per_minute=0)
    response = client.post(JOIN, json=body)
    check_response(response, PATH, "post")
    error = response.json()["error"]
    assert (response.status_code, error["code"], error["argument"]) == (413, "too_many_readings", named[0])
    assert [detail["location"] for detail in error["details"]] == [["body", name] for name in named]
    assert ", ".join(f"`from_release_{name}`" for name in named) in error["message"]
    for i, name in enumerate(named):
        answer = client.post(JOIN, json={**body, **{f"from_release_{one}": 80 for one in named[: i + 1]}})
        assert answer.status_code == (200 if name == named[-1] else 413)


def test_a_download_after_a_join_makes_no_second_search(client: TestClient, cut_idtrack: API) -> None:
    """The table and the page of a join just made are written from its kept report: no second search, the same
    report (its provenance's command names the request that made it), counted as a read for the same client."""
    body = {"a": A, "b": B, "counts_a": COUNTS_A}
    first = client.post(JOIN, json=body, headers={"x-request-id": "made-it"})
    assert first.status_code == 200
    made = searches(client)
    tsv = client.post(f"{JOIN}?format=tsv", json=body, headers={"x-request-id": "tsv-later"})
    html = client.post(f"{JOIN}?format=html", json=body)
    again = client.post(JOIN, json=body)
    assert (tsv.status_code, html.status_code, again.status_code) == (200, 200, 200)
    assert searches(client) == made
    assert "search;dur=" not in tsv.headers["server-timing"]
    assert again.content == first.content
    commands = [line for line in tsv.text.split("\n") if line.startswith("# command ")]
    assert len(commands) == 1 and commands[0].endswith(f"POST {JOIN}, request made-it")
    reference = cut_idtrack.join(A, B, from_release_a=None, from_release_b=None, counts_a=COUNTS_A)
    expected = io.StringIO()
    reference.to_tsv(expected)
    assert [r for r in tsv.text.split("\n") if not r.startswith("#")] == [
        r for r in expected.getvalue().split("\n") if not r.startswith("#")
    ]
    # Another request (other counts, or another target) is another report: it searches.
    client.post(JOIN, json={**body, "counts_a": None})
    client.post(f"{JOIN}?format=tsv", json={**body, "to_release": 100})
    assert searches(client) == made + 2


def test_a_kept_report_tells_no_client_what_another_asked(make_client: Callable[..., TestClient]) -> None:
    """A kept report sent again to the client whose join made it counts as a read (`RateLimit` of its reads); sent to
    another client it is charged and reported as the search it would have been, and nothing names it."""
    from fastapi.testclient import TestClient as Client

    first = make_client(rate_per_minute=60)
    other = Client(first.app, client=("192.0.2.7", 50000))
    body = {"a": A[:3], "b": B[:3]}
    asked = first.post(JOIN, json=body)
    assert asked.status_code == 200 and '"searches"' in asked.headers["ratelimit"]
    mine = first.post(f"{JOIN}?format=tsv", json=body)
    assert '"reads"' in mine.headers["ratelimit"] and "search;dur=" not in mine.headers["server-timing"]
    theirs = other.post(JOIN, json=body)
    assert theirs.content == asked.content
    assert '"searches"' in theirs.headers["ratelimit"] and '"reads"' not in theirs.headers["ratelimit"]
    assert "cache" not in theirs.headers["server-timing"]
    assert searches(first) == 1


def test_a_kept_report_does_not_outlive_its_graph(
    client: TestClient, cut_registry: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A report is kept under its graph's content digest: the same request on a graph of another content searches."""
    body = {"a": A[:3], "b": B[:3]}
    assert client.post(JOIN, json=body).status_code == 200
    made = searches(client)
    graph = cut_registry.get("sus_scrofa").graph
    identity = graph.identity()
    monkeypatch.setattr(graph, "identity", lambda: replace(identity, content_digest="0" * 64))
    assert client.post(f"{JOIN}?format=tsv", json=body).status_code == 200
    assert searches(client) == made + 1


def test_kept_reports_are_bounded_in_number_bytes_and_age() -> None:
    """The least recently used report is dropped beyond the entries or the bytes, a report over an eighth of the bytes
    is never kept, and a report is forgotten once its time is over; the key changes with the graph and the request."""
    now = [0.0]
    kept = KeptReports(entries=2, max_bytes=800, seconds=10.0, clock=lambda: now[0])
    report: Joined = SimpleNamespace(incomplete=lambda: 0)  # type: ignore[assignment]  # else it is not read here
    lacking: Joined = SimpleNamespace(incomplete=lambda: 1)  # type: ignore[assignment]
    kept.put("lacking", lacking, 100, "o")
    assert kept.get("lacking") is None
    kept.put("x", report, 100, "o")
    kept.put("y", report, 100, "o")
    assert kept.get("x") is not None  # x is now the most recently used
    kept.put("z", report, 100, "o")
    assert (kept.get("y"), len(kept), kept.size) == (None, 2, 200)
    kept.put("big", report, 101, "o")  # over an eighth of 800
    assert kept.get("big") is None
    by_bytes = KeptReports(entries=100, max_bytes=800, clock=lambda: now[0])
    for name in "abcdefghi":
        by_bytes.put(name, report, 100, "o")
    assert (len(by_bytes), by_bytes.size, by_bytes.get("a") is None, by_bytes.get("b") is not None) == (
        8,
        800,
        True,
        True,
    )
    now[0] = 10.0
    assert kept.get("x") is None and kept.get("z") is None and kept.size == 0
    request = {"a": A, "b": B}
    assert request_key("sus_scrofa", "d1", request) != request_key("sus_scrofa", "d2", request)
    assert request_key("sus_scrofa", "d1", request) != request_key("sus_scrofa", "d1", {**request, "to_release": 1})
    assert request_key("sus_scrofa", "d1", request) == request_key("sus_scrofa", "d1", dict(reversed(request.items())))
