"""The api's rules for programs: answers written within their bound and charged, refusals in plain words with what to
change, near misses led to the right request, the client's standing in its allowances, every answer tied to its graph,
the tables a client reads (databases, TSV columns), and the endpoints that answer a list's source and every database."""

from __future__ import annotations

import csv
import io
import json
import logging
import random
import re
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import citation, examples, lineages, writing
from idtrack_web_api.adapter import STANDARD_COLUMNS, TABLE_COLUMNS
from idtrack_web_api.contract import ENDPOINT_ERRORS
from idtrack_web_api.errors import CODES
from idtrack_web_api.frontend import Frontend
from idtrack_web_api.graphs import package_version
from idtrack_web_api.schemas import DATING_RULE
from tests.answers import all_as_answered, as_answered, holds
from tests.layers import agree_with_the_history
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
CONVERT = f"{P}/organisms/pig/convert"
BATCH = f"{P}/organisms/pig/convert/batch"
GENE = "ENSSSCG00000040076.1"
#: Python's spellings that a message for people never holds.
PYTHON = re.compile(r"\[['\d]|'\]|NoneType|\bdict\b|sys\.|\.\.$|\.;")


def error_of(response: Any) -> dict[str, Any]:
    error: dict[str, Any] = response.json()["error"]
    assert CODES[error["code"]][0] == response.status_code
    assert not PYTHON.search(error["message"]), error["message"]
    return error


# ------------------------------------------------------------------------------------------------------------------
# Answers written within their bound


def test_the_bounded_writer_writes_json_exactly(cut_idtrack: API) -> None:
    """The writer's bytes are ``json.dumps``'s exactly, on real answers and on values of every JSON kind."""

    def exact(data: Any) -> bytes:
        return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()

    identifiers = sample_identifiers(cut_idtrack, 40)
    answers = all_as_answered(cut_idtrack, cut_idtrack.convert_many(identifiers, explain=True))
    rng = random.Random(3)
    odd: list[Any] = [{}, [], "", 0, -0.0, 1e300, 5e-324, 0.1, True, None, 'é\u2028"\\', {"a": [1, [2, {"b": []}]]}]
    for data in [{"count": 3, "results": answers}, *answers, *odd, [rng.random() for _ in range(50)], (1, "x")]:
        assert writing.json_bytes(data, 1 << 30) == exact(data)
    big = {"count": len(answers), "results": answers}
    size = len(exact(big))
    with pytest.raises(writing.TooLargeError) as stopped:
        writing.json_bytes(big, size // 3)
    # It stops soon after the bound: the part that passed it is one result at most.
    assert size // 3 < stopped.value.written < size // 3 + max(len(exact(a)) for a in answers) + 64


def test_the_bounded_text_writer_keeps_a_table_within_its_bound(cut_idtrack: API) -> None:
    """IDTrack's table written into the bounded handle is its text exactly, and stops soon after the bound."""
    table = cut_idtrack.convert_many(sample_identifiers(cut_idtrack, 40))
    whole = io.StringIO()
    table.to_tsv(whole)
    out = writing.TextOut(1 << 30)
    table.to_tsv(out)
    assert out.bytes() == whole.getvalue().encode()
    size = len(whole.getvalue().encode())
    with pytest.raises(writing.TooLargeError) as stopped:
        table.to_tsv(writing.TextOut(size // 3))
    assert size // 3 < stopped.value.written < size // 3 + max(len(line) for line in whole.getvalue().split("\n")) * 4


def test_a_large_answer_is_refused_with_advice_for_its_request(make_client: Callable[..., TestClient]) -> None:
    client = make_client(rate_per_minute=0, response_max_bytes=65_536)
    many = [f"ENSSSCG{n:011d}" for n in range(1, 400)] + [GENE] * 3
    with_paths = client.post(BATCH, json={"identifiers": [GENE, "INS", *many], "explain": True})
    error = error_of(with_paths)
    assert error["code"] == "response_too_large"
    assert "ask without `explain` (the paths are most of the answer) or send fewer identifiers" in error["message"]
    assert error["argument"] == "explain"
    without = error_of(client.post(BATCH, json={"identifiers": [GENE, "INS", *many] * 3}))
    if without["code"] == "response_too_large":
        assert without["argument"] == "identifiers"
    alone = client.get(CONVERT, params={"identifier": GENE, "explain": "true"})
    if alone.status_code == 422:  # one answer over the bound: only `explain` narrows it
        assert "fewer identifiers" not in error_of(alone)["message"]


def test_writing_is_part_of_the_charged_search(client: TestClient) -> None:
    response = client.post(BATCH, json={"identifiers": [GENE, "INS"]})
    timing = dict(part.split(";dur=") for part in response.headers["server-timing"].split(", ") if ";dur=" in part)
    assert {"app", "queue", "search", "write"} <= set(timing)


# ------------------------------------------------------------------------------------------------------------------
# Refusals in plain words


def test_refusals_hold_no_programming_spelling(client: TestClient) -> None:
    answers = [
        client.get(CONVERT, params={"identifier": GENE, "to_database": "Foo"}),
        client.get(CONVERT, params={"identifier": GENE, "foo": "1", "bar": "2"}),
        client.get(f"{CONVERT}?identifier={GENE}&identifier=X"),
        client.get(f"{P}/organisms/cow"),
        client.post(BATCH, json={"identifiers": ["TP53", "A\u0001B", "C\u0002D"]}),
        client.post(BATCH, content=b"null", headers={"content-type": "application/json"}),
        client.post(
            BATCH,
            content=b'{"identifiers": ["X"], "to_release": ' + b"9" * 5000 + b"}",
            headers={"content-type": "application/json"},
        ),
        client.post(
            BATCH, content=b'{"identifiers": ["X"], "x": 1, "x": 2}', headers={"content-type": "application/json"}
        ),
    ]
    for response in answers:
        error = error_of(response)
        assert error["message"].endswith(".") and not error["message"].endswith(".."), error["message"]
    unknown = answers[0].json()["error"]
    assert unknown["code"] == "unknown_database" and "`allowed`" in unknown["message"] and unknown["allowed"]
    assert answers[1].json()["error"]["argument"] == "bar"  # the first unknown parameter, by name
    assert "a JSON object, not `null`" in answers[5].json()["error"]["message"]
    assert "more than 4300 digits" in answers[6].json()["error"]["message"]


def test_a_body_may_begin_with_a_byte_order_mark(client: TestClient) -> None:
    body = "﻿" + json.dumps({"identifiers": [GENE]})
    response = client.post(BATCH, content=body.encode(), headers={"content-type": "application/json"})
    assert response.status_code == 200, response.text


def test_a_query_that_is_not_utf8_is_refused_as_a_body_is(client: TestClient) -> None:
    for raw in ("%FF%FE", "%ED%A0%80"):
        error = error_of(client.get(f"{CONVERT}?identifier={raw}"))
        assert (error["code"], error["argument"]) == ("invalid_identifier", "identifier")
    assert error_of(client.get(f"{CONVERT}?identifier={GENE}&to_release=%FF"))["code"] == "invalid_request"


def test_white_space_at_the_ends_is_no_part_of_an_identifier(client: TestClient, cut_idtrack: API) -> None:
    """A tab or line break at an end is read as idtrack reads it (stripped); inside an identifier it is refused."""
    items = [f"{GENE}\t", f"\t{GENE}\r\n", f" {GENE} "]
    answer = client.post(BATCH, json={"identifiers": items}).json()
    assert [r["query_id"] for r in answer["results"]] == items
    assert answer["results"] == all_as_answered(cut_idtrack, map(cut_idtrack.convert, items))
    table = client.post(f"{BATCH}?format=tsv", json={"identifiers": items}).text
    rows = list(csv.reader(io.StringIO(table), delimiter="\t"))
    assert all(len(row) == len(TABLE_COLUMNS) for row in rows)
    assert [row[list(STANDARD_COLUMNS).index("query")] for row in rows[1:]] == items
    single = client.get(CONVERT, params={"identifier": f"{GENE}\t"})
    assert single.status_code == 200 and single.json()["query_id"] == f"{GENE}\t"
    inside = error_of(client.post(BATCH, json={"identifiers": ["TP\t53"]}))
    assert inside["code"] == "invalid_identifier" and "inside it, at character 2" in inside["message"]


# ------------------------------------------------------------------------------------------------------------------
# Near misses led to the right request


def test_a_trailing_slash_is_redirected(client: TestClient) -> None:
    response = client.get(f"{P}/organisms/pig/convert/?identifier={GENE}", follow_redirects=False)
    assert response.status_code == 308
    assert response.headers["location"] == f"{P}/organisms/pig/convert?identifier={GENE}"
    assert client.get(f"{P}/").status_code == 200  # followed
    assert client.post(f"{BATCH}/", json={"identifiers": [GENE]}).status_code == 200  # 308 keeps method and body


def test_a_trailing_slash_keeps_the_paths_encoding(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    """The redirect's address is the path as sent, its percent-encoding kept: a line break, a NUL or an encoded `?`
    stays encoded (never a header that cannot be written, never a query made from a path); nothing raises."""
    with caplog.at_level(logging.WARNING, logger="idtrack_web_api"):
        for sent, location in (
            ("/api/x%0a/", "/api/x%0a"),
            (f"{P}/a%00b/", f"{P}/a%00b"),
            (f"{P}/x%0d%0aX-Evil:%201/", f"{P}/x%0d%0aX-Evil:%201"),
            (f"{P}/organisms%3Fa=b/", f"{P}/organisms%3Fa=b"),
        ):
            response = client.get(sent, follow_redirects=False)
            assert response.status_code == 308, sent
            assert response.headers["location"] == location
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING], caplog.text


def test_no_validation_message_speaks_the_validators_words(client: TestClient) -> None:
    """Every refusal of a request's shape is in the api's own words: no validator's prefix or type names."""
    answers = [
        client.get(CONVERT, params={"identifier": GENE, "to_release": "116.0"}),
        client.get(CONVERT, params={"identifier": GENE, "explain": "yes"}),
        client.post(BATCH, json={"identifiers": []}),
        client.post(BATCH, json={"identifiers": [GENE], "to_release": "116"}),
        client.post(BATCH, json={"identifiers": [GENE], "explain": "yes"}),
        client.post(f"{BATCH}?format=csv", json={"identifiers": [GENE]}),
        client.post(f"{P}/organisms/pig/dating", json={"identifiers": [GENE], "mode": "genes"}),
        client.post(BATCH, json={"identifiers": [GENE, 7]}),
    ]
    for response in answers:
        message = error_of(response)["message"]
        for words in ("Value error", "after validation", "Input should", "valid integer", "Field required"):
            assert words not in message, message
    assert error_of(client.get(CONVERT))["message"] == "The query needs `identifier`."
    assert error_of(client.post(BATCH, json={"to_release": 100}))["message"] == "The body needs `identifiers`."
    assert error_of(answers[3])["message"].startswith("`to_release` in the body must be a whole number")
    assert "`identifiers` in the body must hold at least 1 item, not 0" in error_of(answers[2])["message"]
    assert '`format` in the query must be `json` or `tsv`, not "csv"' in error_of(answers[5])["message"]
    assert (
        "Item 1 (from 0) of `identifiers` in the body must be a string, not a number" in error_of(answers[7])["message"]
    )


def test_a_compressed_body_is_refused_by_its_encoding(client: TestClient) -> None:
    import gzip
    import json as json_module

    body = gzip.compress(json_module.dumps({"identifiers": [GENE]}).encode())
    response = client.post(
        BATCH, content=body, headers={"content-type": "application/json", "content-encoding": "gzip"}
    )
    error = error_of(response)
    assert response.status_code == 415 and error["code"] == "unsupported_media_type"
    assert "Content-Encoding: gzip" in error["message"] and "uncompressed" in error["message"]


def test_a_saved_table_names_what_made_it(client: TestClient, cut_idtrack: API) -> None:
    """With `provenance=true`, the table begins with IDTrack's provenance: its version, the graph, the API's request as
    the command (with its id), the options of the conversion as IDTrack names them and those the API adds; then how
    IDTrack is cited."""
    response = client.post(f"{BATCH}?format=tsv&provenance=true", json={"identifiers": [GENE], "to_release": 100})
    lines = response.text.splitlines()
    described = cut_idtrack.describe()
    assert lines[0] == f"# IDTrack {described.package_version}"
    assert lines[1].startswith(f"# graph sus_scrofa {described.releases[0]}-{described.snapshot_release} format ")
    assert lines[1].endswith(f"digest {response.headers['idtrack-graph-digest']}")
    assert lines[2].startswith("# command idtrack-web ") and "POST /api/v1/organisms/pig/convert/batch" in lines[2]
    assert lines[2].endswith(f"request {response.headers['x-request-id']}")
    options = json.loads(lines[3].removeprefix("# options "))
    assert options["to_release"] == 100 and options["read_copies"] is True and options["from_release"] is None
    assert lines[4].startswith("# written ")
    assert lines[5] == f"# cite {citation.reference()}" and str(described.package_version) in lines[5]
    assert lines[6].split("\t") == list(TABLE_COLUMNS)
    assert response.headers["content-disposition"].startswith('attachment; filename="idtrack_sus_scrofa_100_')
    assert not client.post(f"{BATCH}?format=tsv", json={"identifiers": [GENE]}).text.startswith("#")
    # The target the server resolved where none was sent.
    snapshot = client.get(f"{P}/organisms/pig").json()["snapshot_release"]
    unsent = client.post(f"{BATCH}?format=tsv&provenance=true", json={"identifiers": [GENE]}).text.splitlines()
    assert json.loads(unsent[3].removeprefix("# options "))["to_release"] == snapshot
    refused = error_of(client.post(f"{BATCH}?provenance=true", json={"identifiers": [GENE]}))
    assert (refused["code"], refused["argument"]) == ("invalid_argument", "provenance")


def test_no_endpoint_points_to_the_index(client: TestClient) -> None:
    for path in ("/api", "/api/v2", f"{P}/nothing", f"{P}/organisms/pig/convertt"):
        error = error_of(client.get(path))
        assert error["code"] == "not_found" and f"`GET {P}`" in error["message"], path


def test_names_of_an_id_without_version_are_idtracks(client: TestClient, cut_idtrack: API) -> None:
    """An id without version names every version of it the graph holds, as IDTrack's ``names_of`` answers it."""
    base = GENE.split(".", maxsplit=1)[0]
    data = client.get(f"{P}/organisms/pig/names-of", params={"gene": base}).json()
    assert data["matches"] == [m.to_dict() for m in cut_idtrack.names_of(base)]
    assert data["matches"] and {m["gene"] for m in data["matches"]} <= set(cut_idtrack.graph.versions_of(base))
    # A version the graph does not hold is refused as the argument it is, those it holds in `allowed`.
    error = error_of(client.get(f"{P}/organisms/pig/names-of", params={"gene": f"{base}.999"}))
    assert (error["code"], error["argument"]) == ("invalid_argument", "gene")
    assert error["allowed"] == list(cut_idtrack.graph.versions_of(base))
    assert error_of(client.get(f"{P}/organisms/pig/names-of", params={"gene": "ENSSSCG99999999999"}))["code"] == (
        "unknown_identifier"
    )


def test_genes_named_at_one_release(client: TestClient, cut_idtrack: API) -> None:
    names = [
        m.name
        for g in sample_identifiers(cut_idtrack, 40)
        if g.startswith("ENSSSCG") and "." in g
        for m in cut_idtrack.names_of(g)
    ]
    name = next(n for n in names if len({r for m in cut_idtrack.genes_named(n) for r in m.releases}) > 1)
    every = cut_idtrack.genes_named(name)
    releases = sorted({r for m in every for r in m.releases})
    for release in (releases[0], releases[-1], 116):
        data = client.get(f"{P}/organisms/pig/genes-named", params={"name": name, "release": release}).json()
        assert all(release in match["releases"] for match in data["matches"])
        assert holds(data["matches"], [match for match in every if release in match.releases])
    error = error_of(client.get(f"{P}/organisms/pig/genes-named", params={"name": name, "release": 3}))
    assert (error["code"], error["argument"]) == ("unknown_release", "release") and error["allowed"]


# ------------------------------------------------------------------------------------------------------------------
# The client's standing, and every answer tied to its graph


@pytest.mark.usefixtures("still_allowances")
def test_allowances_are_stated_in_headers_and_refusals(make_client: Callable[..., TestClient]) -> None:
    client = make_client(rate_per_minute=60, rate_burst=2, rate_concurrent_searches=2)
    first = client.get(CONVERT, params={"identifier": GENE})
    assert '"searches";q=2;w=2' in first.headers["ratelimit-policy"]
    assert first.headers["ratelimit"].startswith('"searches";r=1;')
    client.get(CONVERT, params={"identifier": "INS"})
    refused = client.get(CONVERT, params={"identifier": "PDX1"})
    error = error_of(refused)
    assert (error["code"], error["allowance"]) == ("rate_limited", "searches")
    assert error["retry_after"] == int(refused.headers["retry-after"]) >= 1
    off = make_client(rate_per_minute=0).get(CONVERT, params={"identifier": GENE})
    assert "ratelimit-policy" not in off.headers and "ratelimit" not in off.headers


def test_a_client_has_few_searches_in_progress() -> None:
    import os

    from idtrack_web_api.limits import NO_PLACE, RateLimiter

    limiter = RateLimiter(60, 30, concurrent_searches=2)
    first, second = limiter.enter_search("a"), limiter.enter_search("a")
    assert first is not None and second is not None and first != second
    assert limiter.enter_search("a") is None  # a third at once is refused, and nothing is taken
    other = limiter.enter_search("b")
    assert other is not None
    limiter.leave_search(first)
    assert limiter.in_progress("a") == 1
    again = limiter.enter_search("a")
    assert again is not None
    # A place given back twice frees nothing the second time, though its row now holds another search.
    limiter.leave_search(first)
    assert limiter.in_progress("a") == 2
    # A worker that ends without giving its places back (killed in a search): the master gives them back, and its
    # clients may search at once (no count is left to expire).
    assert limiter.release_holder(os.getpid()) == 3
    assert limiter.in_progress("a") == limiter.in_progress("b") == 0
    assert limiter.enter_search("a") is not None
    assert RateLimiter(0, 30, concurrent_searches=2).enter_search("a") == NO_PLACE  # allowances off


def test_a_place_follows_its_search_to_the_worker_that_takes_it() -> None:
    import os

    from idtrack_web_api.limits import RateLimiter

    limiter = RateLimiter(60, 30, concurrent_searches=2)
    place = limiter.enter_search("a")
    assert place is not None
    child = os.fork()
    if child == 0:  # the worker that takes the search from the queue holds its place, then is killed
        limiter.hold(place)
        os._exit(0)
    os.waitpid(child, 0)
    assert limiter.release_holder(os.getpid()) == 0  # the place is no longer this process's
    assert limiter.release_holder(child) == 1
    assert limiter.in_progress("a") == 0


def test_a_clients_request_id_is_kept(client: TestClient) -> None:
    mine = client.get(CONVERT, params={"identifier": GENE}, headers={"X-Request-ID": "run-7.item:3"})
    assert mine.headers["x-request-id"] == "run-7.item:3"
    odd = client.get(f"{CONVERT}?to_release=1", headers={"X-Request-ID": "has space"})
    assert re.fullmatch(r"[0-9a-f]{32}", odd.headers["x-request-id"])
    assert odd.json()["error"]["request_id"] == odd.headers["x-request-id"]


def test_answers_of_a_graph_name_it(client: TestClient, cut_registry: Any) -> None:
    digest = cut_registry.graphs["sus_scrofa"].description["content_digest"]
    version = client.get(f"{P}/version").json()
    for response in (
        client.get(CONVERT, params={"identifier": GENE}),
        client.post(BATCH, json={"identifiers": [GENE]}),
        client.post(f"{BATCH}?format=tsv", json={"identifiers": [GENE]}),
        client.get(f"{P}/organisms/pig/databases"),
    ):
        assert response.headers["idtrack-graph-digest"] == digest
        assert response.headers["idtrack-version"] == version["idtrack_version"]
    exposed = client.get(CONVERT, params={"identifier": GENE}).headers["access-control-expose-headers"]
    assert "Idtrack-Graph-Digest" in exposed and "RateLimit" in exposed
    assert client.get(CONVERT, params={"identifier": GENE}).headers["timing-allow-origin"] == "*"


def test_a_version_field_holds_a_version(client: TestClient) -> None:
    """A build record's version is a version or `null` beside the record's own text, in one shape in every answer that
    states what built a graph."""
    assert package_version("0.1.2") == {"package_version": "0.1.2", "package_version_note": None}
    text = "none: built from a source folder, not an installed IDTrack"
    assert package_version(text) == {"package_version": None, "package_version_note": text}
    pair = ("package_version", "package_version_note")
    [built] = client.get(f"{P}/version").json()["graphs"]
    [listed] = client.get(f"{P}/organisms").json()["organisms"]
    one = client.get(f"{P}/organisms/pig").json()
    assert {k: built[k] for k in pair} == {k: listed[k] for k in pair} == {k: one[k] for k in pair}


# ------------------------------------------------------------------------------------------------------------------
# Tables a client reads


def test_every_database_says_what_it_holds(client: TestClient, cut_idtrack: API) -> None:
    rows = {r["name"]: r for r in client.get(f"{P}/organisms/pig/databases").json()["databases"]}
    graph = cut_idtrack.graph
    assert rows["ensembl_gene"]["kind"] == "ensembl" and rows["ensembl_gene"]["versioned"] is True
    assert rows["base_ensembl_gene"]["versioned"] is False
    for name, row in rows.items():
        if row["kind"] == "ensembl":
            continue
        assert row["kind"] == ("label" if name in graph.label_databases else "accession")
        assert row["authority"] == (name in graph.authority_databases)
        if row["labels"] is not None:
            assert graph.label_names[name] == row["labels"]
        assert all(graph.label_names[a] == name for a in row["labels_of"])


def test_the_table_has_its_documented_columns(client: TestClient, openapi: dict[str, Any]) -> None:
    response = client.post(f"{BATCH}?format=tsv", json={"identifiers": [GENE, "NOT_A_GENE", "NA"]})
    header = response.text.splitlines()[0].split("\t")
    content = openapi["paths"][BATCH.replace("pig", "{organism}")]["post"]["responses"]["200"]["content"]
    documented = content["text/tab-separated-values"]
    assert header == list(TABLE_COLUMNS) == [c["name"] for c in documented["x-columns"]]
    assert all(f"`{c}`" in documented["schema"]["description"] for c in TABLE_COLUMNS)
    last = response.text.splitlines()[-1].split("\t")
    assert (last[list(STANDARD_COLUMNS).index("status")], last[list(STANDARD_COLUMNS).index("notes")]) == (
        "error",
        "error",
    )
    assert response.headers["content-disposition"].startswith('attachment; filename="idtrack_sus_scrofa_116_')


# ------------------------------------------------------------------------------------------------------------------
# When a list was written, and every database


def test_dating_is_idtracks(client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]) -> None:
    """`POST .../dating` is IDTrack's `API.date_list`, as it answers: a range, or none where nothing is found."""
    path = f"{P}/organisms/{{organism}}/dating"
    data: dict[str, Any] = {}
    for identifiers in ([GENE], sample_identifiers(cut_idtrack, 30), ["NOT_A_GENE", "NA"]):
        data = check_response(client.post(f"{P}/organisms/pig/dating", json={"identifiers": identifiers}), path, "post")
        assert data == {
            "organism": "sus_scrofa",
            "arguments": {"to_release": None, "written": None, "each_identifier": False},
            "dating": json.loads(json.dumps(cut_idtrack.date_list(identifiers).to_dict())),
            "read_at": data["read_at"],  # the API's own rule: tests/test_lists.py
            "reading": data["reading"],
            "each_identifier": None,
        }
    assert data["dating"]["range"] is None and data["dating"]["sentence"]
    empty = client.post(f"{P}/organisms/pig/dating", json={"identifiers": []})
    assert error_of(empty)["code"] == "invalid_request"


def test_a_time_of_writing_cuts_the_dating_as_idtrack_cuts_it(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]
) -> None:
    """`written` (a year or a month, as a number or a string) is IDTrack's `date_list(written=...)`: the range cut to
    the releases in use then, or a list that then cannot be dated; a time IDTrack refuses is refused with its words."""
    path = f"{P}/organisms/{{organism}}/dating"
    identifiers = sample_identifiers(cut_idtrack, 30)
    for written in (2010, "2010", "2011-06", 2024):
        data = check_response(
            client.post(f"{P}/organisms/pig/dating", json={"identifiers": identifiers, "written": written}),
            path,
            "post",
        )
        assert data["arguments"] == {"to_release": None, "written": written, "each_identifier": False}
        assert data["dating"] == json.loads(json.dumps(cut_idtrack.date_list(identifiers, written=written).to_dict()))
    for written in (1990, "2014-13", "June 2014"):
        error = error_of(
            client.post(f"{P}/organisms/pig/dating", json={"identifiers": identifiers, "written": written})
        )
        assert error["code"] == "invalid_argument" and error["argument"] == "written", error
    error = error_of(client.post(f"{P}/organisms/pig/dating", json={"identifiers": identifiers, "written": True}))
    assert error["code"] == "invalid_request", error


def test_one_rule_dates_a_list(client: TestClient) -> None:
    """The endpoint and the texts for programs state how a list is dated in the same words."""
    document = client.get(f"{P}/openapi.json").json()
    operation = document["paths"][f"{P}/organisms/{{organism}}/dating"]["post"]
    texts = {
        "endpoint": operation["description"],
        "llms-full.txt": client.get("/llms-full.txt").text,
    }
    for name, text in texts.items():
        assert DATING_RULE in text, name


def test_each_database_is_convert_with_it(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]
) -> None:
    data = check_response(
        client.get(f"{P}/organisms/pig/convert/each-database", params={"identifier": "INS", "to_release": 100}),
        f"{P}/organisms/{{organism}}/convert/each-database",
    )
    assert [c["database"] for c in data["conversions"]] == cut_idtrack.final_databases(100)
    for conversion in data["conversions"]:
        alone = as_answered(cut_idtrack, cut_idtrack.convert("INS", to_release=100, to_database=conversion["database"]))
        assert conversion["result"] == json.loads(json.dumps(alone))


def test_the_ids_of_genes_are_those_a_conversion_ends_in(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]
) -> None:
    """The genes of a list converted once are given their IDs in every database without being converted again."""
    path = f"{P}/organisms/{{organism}}/convert/genes"
    url = f"{P}/organisms/pig/convert/genes"
    last = cut_idtrack.releases()[-1]
    genes = sorted({c.gene for r in cut_idtrack.convert_many(["INS", "HSPB1"]) for c in r.candidates if c.best})
    databases = cut_idtrack.final_databases(last)
    for start in range(0, len(databases), 12):
        asked = databases[start : start + 12]
        data = check_response(client.post(url, json={"genes": genes, "to_databases": asked}), path, "post")
        assert data["to_release"] == last and [one["read_as"] for one in data["genes"]] == genes
        for database in asked:
            for one in data["genes"]:
                converted = cut_idtrack.convert(one["gene"], from_release=last, to_database=database)
                # Where the gene has no ID there, a conversion lets the gene itself stand in, in Ensembl's genes.
                in_database = converted.final_database == database
                there = sorted({c.target for c in converted.candidates if c.best}) if in_database else []
                assert one["ids"][database] == there, (one["gene"], database)
    # Without its version a gene is read as the one of the release; what the release does not list has no answer.
    bare = genes[0].split(".")[0]
    body = {"genes": [bare, "ENSSSCG99999999999", "INS", bare], "to_databases": [databases[0].upper()]}
    data = check_response(client.post(url, json=body), path, "post")
    assert [one["read_as"] for one in data["genes"]] == [genes[0], None, None, genes[0]]
    assert [one["ids"] is None for one in data["genes"]] == [False, True, True, False]
    assert list(data["genes"][0]["ids"]) == [databases[0]] and data["count"] == 4


def test_the_ids_of_genes_are_refused_for_what_they_name(make_client: Callable[..., TestClient]) -> None:
    client = make_client(rate_per_minute=0, batch_max=2)
    url = f"{P}/organisms/pig/convert/genes"
    refused = error_of(client.post(url, json={"genes": ["ENSSSCG00000040076"], "to_databases": ["Symbols"]}))
    assert (refused["code"], refused["argument"]) == ("unknown_database", "to_databases") and refused["allowed"]
    late = {"genes": ["ENSSSCG00000040076"], "to_databases": ["EntrezGene"], "to_release": 40}
    assert error_of(client.post(url, json=late))["code"] == "unknown_release"
    long = {"genes": ["a", "b", "c"], "to_databases": ["EntrezGene"]}
    refused = error_of(client.post(url, json=long))
    # Genes have no date: the recipe of a list to convert names arguments that this endpoint does not take.
    assert refused["code"] == "too_many_identifiers" and "in parts" in refused["message"]
    assert "from_release" not in refused["message"] and "list_releases" not in refused["message"]
    for wrong in ({"genes": ["a"], "to_databases": []}, {"genes": ["a"]}):
        assert error_of(client.post(url, json=wrong))["code"] == "invalid_request"
    many = {"genes": ["a"], "to_databases": ["EntrezGene"] * 13}
    refused = error_of(make_client(rate_per_minute=0).post(url, json=many))
    assert (refused["code"], refused["argument"]) == ("invalid_request", "to_databases")


def test_the_listed_codes_of_each_endpoint_are_met(make_client: Callable[..., TestClient]) -> None:
    """Every new or narrowed code is reached at its endpoint (the conftest's check keeps every other one listed)."""
    client = make_client(rate_per_minute=0)
    assert error_of(client.post(f"{P}/organisms/pig/dating", json={"identifiers": []}))["code"] == "invalid_request"
    for endpoint in ("convert_each_database", "dating"):
        assert endpoint in ENDPOINT_ERRORS
    # `missing_value` and `search_budget_exceeded` are a batch item's, never the batch's refusal.
    assert "missing_value" not in ENDPOINT_ERRORS["convert_batch"]
    item = client.post(BATCH, json={"identifiers": ["NA"]}).json()["results"][0]
    assert item["error"]["code"] == "missing_value"


# ------------------------------------------------------------------------------------------------------------------
# Texts for programs


def test_texts_for_programs_are_compressed_and_revalidated(client: TestClient) -> None:
    for path in ("/llms.txt", "/llms-full.txt"):
        plain = client.get(path, headers={"Accept-Encoding": "identity"})
        packed = client.get(path, headers={"Accept-Encoding": "gzip"})
        assert packed.headers["content-encoding"] == "gzip" and packed.headers["cache-control"] == "no-cache"
        assert packed.text == plain.text  # the client decodes it
        again = client.get(path, headers={"If-None-Match": plain.headers["etag"]})
        assert again.status_code == 304
    text = client.get("/llms-full.txt").text
    assert "to_database=HGNC%20Symbol" in text and "to_database=HGNC Symbol" not in text
    assert "`http://testserver/clients/idtrack_list.py`" in text
    assert "else at the last release that had it" in text  # the default reading
    short = client.get("/llms.txt").text
    # The examples are the site's own of an organism this server holds: on the cut graph, the pig's plain name.
    data = examples.data_of("sus_scrofa")
    assert data is not None
    assert f"/api/v1/organisms/sus_scrofa/convert?identifier={data['plain']['identifier']}" in short
    assert "homo_sapiens" not in short.split("## Docs")[0]
    assert "http://testserver/clients/idtrack_list.py" in short
    # What a list longer than one request's bound needs, and what a tie, a transcript and next year's answer are.
    limits = client.get(f"{P}/limits").json()
    for bound in ("batch_max", "dating_max"):
        assert f"`{bound}` ({limits[bound]:,})" in short, bound
    for words in ("told by `status`, not by a `;`", "always a gene", "`to_release`", "`Idtrack-Graph-Digest`"):
        assert words in short, words
    odd = client.get("/llms.txt", headers={"Host": "evil.example/x"}).text
    assert "evil.example" not in odd


# ------------------------------------------------------------------------------------------------------------------
# The page's files


def test_the_page_sends_only_its_own_files(tmp_path: Path) -> None:
    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text("<html><script>var a = 1;</script></html>")
    (root / ".env").write_text("SECRET=1")
    (root / "assets" / "app.js.map").write_text("{}" * 400)
    (tmp_path / "outside.txt").write_text("OUTSIDE")
    (root / "assets" / "link.txt").symlink_to(tmp_path / "outside.txt")
    files = Frontend(root)
    assert files.file(".env") is None and files.file("assets/../.env") is None
    assert files.file("assets/link.txt") is None
    # What the server holds in memory: nothing from outside the build.
    assert all(b"OUTSIDE" not in data for data in files._kept.values())  # noqa: SLF001 - the test reads the cache
    assert files.file(".well-known") is None  # a folder, not a file
    before = files.policy()
    (root / "index.html").write_text(
        "<html><script>var a = 22;</script></html>"
    )  # another size, whatever the clock's step
    after = files.policy()
    assert before != after and b"'sha256-" in after


def test_a_source_map_is_json(make_client: Callable[..., TestClient], tmp_path: Path) -> None:
    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text("<html><script>1</script></html>")
    (root / "assets" / "a.js.map").write_text('{"version":3}')
    client = make_client(rate_per_minute=0, static_dir=root)
    response = client.get("/assets/a.js.map", headers={"Accept-Encoding": "identity"})
    assert response.headers["content-type"].startswith("application/json")
    page = client.get("/")
    assert "require-trusted-types-for 'script'" in page.headers["content-security-policy"]


def test_a_search_that_waited_out_its_budget_is_not_run(make_client: Callable[..., TestClient]) -> None:
    """Every searching endpoint refuses, unsearched, a request that waited longer for a worker than a search may."""
    client = make_client(rate_per_minute=0, queue_seconds=1e-9)
    for response in (
        client.get(f"{P}/organisms/pig/genes-named", params={"name": "INS"}),
        client.get(f"{P}/organisms/pig/names-of", params={"gene": GENE}),
        client.post(f"{P}/organisms/pig/dating", json={"identifiers": [GENE]}),
        client.get(CONVERT, params={"identifier": GENE}),
    ):
        error = error_of(response)
        assert error["code"] == "server_busy" and error["retry_after"] == 5


def test_the_page_of_an_organism_not_held_is_404(make_client: Callable[..., TestClient], tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<html><script>1</script></html>")
    client = make_client(rate_per_minute=0, static_dir=tmp_path)
    for path in ("/organisms/sus_scrofa", "/organisms/pig", "/organisms/Sus%20scrofa", "/organisms/pig/"):
        assert client.get(path).status_code == 200, path
    for path in ("/organisms/cow", "/organisms/%3Cb%3E"):
        response = client.get(path)
        assert response.status_code == 404 and response.text.startswith("<html>"), path  # the page, which says so


def test_the_fan_of_ensembls_mapping_is_counted_from_the_edges(client: TestClient, cut_idtrack: API) -> None:
    """`one_to_many` and `many_to_one` of a transition: the gene versions with two or more distinct later (earlier)
    ends among the history edges across it, the retirement marker left out, recounted here edge by edge."""
    graph = cut_idtrack.graph
    later: dict[tuple[int, int], dict[str, set[str]]] = {}
    earlier: dict[tuple[int, int], dict[str, set[str]]] = {}
    for node in graph.nodes:
        if not graph.is_backbone(node) or graph.version(node) in {"Void", "Retired"}:
            continue
        for edge in graph.history_edges(node):
            if graph.version(edge.node) == "Retired" or edge.new_release == float("inf"):
                continue
            pair = (int(edge.old_release), int(edge.new_release))
            later.setdefault(pair, {}).setdefault(node, set()).add(edge.node)
            earlier.setdefault(pair, {}).setdefault(edge.node, set()).add(node)
    data = client.get(f"{P}/organisms/pig/history").json()
    fanned = 0
    for transition in data["transitions"]:
        pair = (transition["from_release"], transition["to_release"])
        assert transition["one_to_many"] == sum(1 for e in later.get(pair, {}).values() if len(e) > 1)
        assert transition["many_to_one"] == sum(1 for e in earlier.get(pair, {}).values() if len(e) > 1)
        fanned += transition["one_to_many"] + transition["many_to_one"]
    assert fanned > 0, "the cut graph holds a fan of Ensembl's mapping"


def test_a_release_without_the_id_ends_its_run() -> None:
    """A gene id's runs are of consecutive releases of the graph: one at which it is not active ends a run (the id is
    active again after a gap: two runs); a release the graph does not hold is no gap."""
    releases = list(range(98, 106))
    assert lineages.active_runs(sum(1 << r for r in (100, 101, 103)), releases) == [[100, 101], [103, 103]]
    assert lineages.active_runs(sum(1 << r for r in (98, 105)), releases) == [[98, 98], [105, 105]]
    assert lineages.active_runs(sum(1 << r for r in range(98, 106)), releases) == [[98, 105]]
    assert lineages.active_runs((1 << 60) | (1 << 62), [59, 60, 62, 63]) == [[60, 62]]
    assert lineages.active_runs(0, releases) == []


def test_a_gene_id_that_comes_back_stays_in_the_layer_of_its_first_release() -> None:
    """Counted by hand: an id gone for some releases and listed again leaves its layer and returns to it, and is new
    only once; the last release's column is what is listed there; a release that brings none has a layer of none."""
    content: lineages.LineagesFile = {
        "layout": lineages.FILE_LAYOUT,
        "organism": "sus_scrofa",
        "content_digest": "",
        "releases": [98, 99, 101, 102],
        "genes": 5,
        "ids": ["A", "B", "C", "D", "E"],
        "family_starts": [0, 1, 2, 3, 4],
        "versions": [[], [], [], [], []],
        "edges": [],
        # Always; gone at 99 and back at 101; the first release alone; from 99 on; the last release alone.
        "active": [[[98, 102]], [[98, 98], [101, 102]], [[98, 98]], [[99, 102]], [[102, 102]]],
    }
    counted = lineages.layers(content)
    assert counted["layers"] == [
        {"release": 98, "created": 3, "listed": [3, 1, 2, 2]},
        {"release": 99, "created": 1, "listed": [0, 1, 1, 1]},
        {"release": 101, "created": 0, "listed": [0, 0, 0, 0]},
        {"release": 102, "created": 1, "listed": [0, 0, 0, 1]},
    ]
    assert counted["returned"] == [0, 0, 1, 0]
    assert counted["genes"] == 5


def test_the_layers_are_every_gene_id_of_the_lineages_and_agree_with_the_history(client: TestClient) -> None:
    layers = client.get(f"{P}/organisms/pig/layers").json()
    whole = client.get(f"{P}/organisms/pig/lineages", params={"limit": lineages.LIMIT_MAX}).json()
    assert layers["genes"] == whole["genes"]
    assert layers["releases"] == whole["releases"] == [layer["release"] for layer in layers["layers"]]
    # Recounted from the ids themselves: the ids of a layer are those whose first run begins at its release.
    for layer in layers["layers"]:
        runs_of = [runs for runs in whole["active"] if runs[0][0] == layer["release"]]
        assert layer["created"] == len(runs_of)
        recounted = [sum(any(a <= r <= b for a, b in runs) for runs in runs_of) for r in layers["releases"]]
        assert layer["listed"] == recounted, layer["release"]
    agree_with_the_history(layers, client.get(f"{P}/organisms/pig/history").json())


def test_a_lineages_answer_is_the_families_that_fit(client: TestClient) -> None:
    """Every limit from one family's end to the next one's gives one answer, byte for byte, with no echo of the limit;
    the answer is that of the whole order cut after those families."""
    whole = client.get(f"{P}/organisms/pig/lineages", params={"limit": 50_000}).json()
    ends = [*whole["family_starts"][1:], len(whole["ids"])]
    some = [e for e in ends if e > 1][:3]
    for end in some:
        nexts = [e for e in ends if e > end]
        top = (nexts[0] if nexts else 50_001) - 1
        answers = {client.get(f"{P}/organisms/pig/lineages", params={"limit": limit}).content for limit in (end, top)}
        assert len(answers) == 1, (end, top)
        body = json.loads(answers.pop())
        assert "limit" not in body
        assert body["ids"] == whole["ids"][:end]
        assert body["edges"] == [e for e in whole["edges"] if e[0] < end]
        assert body["family_starts"] == [s for s in whole["family_starts"] if s < end]


def test_an_ids_whole_family_is_one_request_away(client: TestClient) -> None:
    """``?id=`` answers one gene id's family alone, wherever it stands in the order: the same lists as the families
    up to a limit give it, its indices counted from its own start; an id with its version reads its stable id."""
    url = f"{P}/organisms/pig/lineages"
    whole = client.get(url, params={"limit": lineages.LIMIT_MAX}).json()
    starts = [*whole["family_starts"], len(whole["ids"])]
    last = len(starts) - 2  # the last family of the order: never among the first families a small limit gives
    first, end = starts[last], starts[last + 1]
    one = client.get(url, params={"id": whole["ids"][first]}).json()
    assert one["ids"] == whole["ids"][first:end] and one["family_starts"] == [0]
    assert one["active"] == whole["active"][first:end] and one["versions"] == whole["versions"][first:end]
    edges = [[a - first, b - first, *rest] for a, b, *rest in whole["edges"] if first <= a < end]
    assert one["edges"] == edges
    assert client.get(url, params={"id": f"{whole['ids'][first]}.1"}).json()["ids"] == one["ids"]
    error = client.get(url, params={"id": "NOT_A_GENE"}).json()["error"]
    assert error["code"] == "unknown_identifier" and error["argument"] == "id"
    for empty in ("", " "):  # an empty id is a request of the wrong form, as an empty name is
        error = client.get(url, params={"id": empty}).json()["error"]
        assert error["code"] == "missing_value" and error["argument"] == "id", empty
    both = client.get(url, params={"id": whole["ids"][first], "limit": 10}).json()["error"]
    assert both["code"] == "invalid_request" and both["argument"] == "id"


def test_lineages_are_read_from_the_graph(client: TestClient, cut_idtrack: API) -> None:
    """`/lineages`: every gene id's active releases agree with `/history` release by release when all are given; the
    families are whole (every edge's two ends given); a smaller `limit` gives a prefix of the same order."""
    history = client.get(f"{P}/organisms/pig/history").json()
    whole = client.get(f"{P}/organisms/pig/lineages", params={"limit": 50_000}).json()
    assert whole["genes"] == len(whole["ids"]) == len(set(whole["ids"]))
    for row in history["releases"]:
        release = row["release"]
        active = sum(1 for runs in whole["active"] if any(a <= release <= b for a, b in runs))
        assert active == row["genes_active"], release
    # New versions, recounted from the graph's history edges between two versions of one id.
    graph = cut_idtrack.graph
    changes = 0
    edges = 0
    for node in graph.nodes:
        if not graph.is_backbone(node) or graph.version(node) in {"Void", "Retired"}:
            continue
        for edge in graph.history_edges(node):
            if edge.node == node or graph.version(edge.node) in {"Void", "Retired"}:
                continue
            if graph.base_id(edge.node) == graph.base_id(node):
                changes += 1
            else:
                edges += 1
    assert sum(len(v) for v in whole["versions"]) <= changes
    assert 0 < len(whole["edges"]) <= edges
    starts = [*whole["family_starts"], len(whole["ids"])]
    family = {i: f for f in range(len(starts) - 1) for i in range(starts[f], starts[f + 1])}
    assert all(family[a] == family[b] for a, b, *_ in whole["edges"])
    some = client.get(f"{P}/organisms/pig/lineages", params={"limit": 100}).json()
    assert 0 < len(some["ids"]) <= 100
    assert some["ids"] == whole["ids"][: len(some["ids"])]
    assert client.get(f"{P}/organisms/pig/lineages", params={"limit": 0}).status_code == 400
