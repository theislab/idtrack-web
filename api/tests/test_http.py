"""The http layer's rules: every request's cost bounded before work, malformed input a 4xx, methods and paths answered
as RFC 9110 asks, CORS, the security headers, conditional and repeated requests, the clients' keys, one log line per
request, and the documents for programs (the index, ``/llms.txt``, ``/llms-full.txt``, README's tables)."""

from __future__ import annotations

import gzip
import json
import logging
import re
import sys
import threading
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

import anyio
import pytest
from fastapi.testclient import TestClient

from idtrack_web_api import citation, docs, history, lineages, schemas
from idtrack_web_api.contract import index
from idtrack_web_api.errors import CODES
from idtrack_web_api.guard import ANSWER_SECONDS, API_POLICY, CACHE_CONTROL, URI_MAX_BYTES, AnswerCache, Guard, Kept
from idtrack_web_api.lanes import SINGLE_THREADS
from idtrack_web_api.limits import NETWORK_SHARE, UNREADABLE_CLIENT, RateLimiter, client_key, network_key
from idtrack_web_api.monitor import LoadMonitor
from idtrack_web_api.openapi import openapi_document

if TYPE_CHECKING:
    from collections.abc import Callable

    from idtrack_web_api.graphs import Registry

P = "/api/v1"
CONVERT = f"{P}/organisms/pig/convert"
BATCH = f"{P}/organisms/pig/convert/batch"
GENE = "ENSSSCG00000040076.1"


def app_ms(response: Any) -> float:
    found = re.search(r"app;dur=([0-9.]+)", response.headers["server-timing"])
    assert found is not None
    return float(found.group(1))


def code_of(response: Any) -> str:
    error = response.json()["error"]
    assert CODES[error["code"]][0] == response.status_code
    return str(error["code"])


# ------------------------------------------------------------------------------------------------------------------
# Cost bounded before work


def test_repeated_parameters_cost_linear_time(client: TestClient) -> None:
    """A query of thousands of repeated parameters is refused in milliseconds (it was quadratic)."""
    query = "&".join(["name"] * 3000)
    response = client.get(f"{P}/organisms/pig/genes-named?{query}")
    assert code_of(response) == "unknown_parameter"
    assert app_ms(response) < 100
    assert len(response.content) < 2000
    response = client.get(f"{P}/organisms/pig/genes-named?" + "&".join(f"k{i}" for i in range(2000)))
    assert code_of(response) == "unknown_parameter"
    assert "and 1980 more" in response.json()["error"]["message"]
    assert len(response.content) < 4000


def test_an_overlong_address_is_414(client: TestClient) -> None:
    response = client.get(f"{CONVERT}?identifier={'A' * (URI_MAX_BYTES + 10)}")
    assert response.status_code == 414
    assert code_of(response) == "uri_too_long"
    # The bound is one of /limits, named in the error's fields and in the code's meaning.
    [detail] = response.json()["error"]["details"]
    assert detail["limit"] == "uri_max_bytes" and detail["most"] == URI_MAX_BYTES < detail["given"]
    assert client.get(f"{P}/limits").json()["uri_max_bytes"] == URI_MAX_BYTES
    meanings = {e["code"]: e["meaning"] for e in client.get(f"{P}/vocabulary").json()["errors"]}
    assert "`uri_max_bytes`" in meanings["uri_too_long"]


@pytest.mark.parametrize(
    ("body", "content_type", "status", "words"),
    [
        ('{"identifiers":["CAFÉ"]}'.encode("latin-1"), "application/json; charset=latin-1", 415, "UTF-8"),
        ('{"identifiers":["CAF\xc9"]}'.encode("latin-1"), "application/json", 400, "not UTF-8"),
        (b"[" * 50_000, "application/json", 400, "nested"),
        (b'{"identifiers":["A"],"from_release":' + b"9" * 100_000 + b"}", "application/json", 400, "body"),
        (b'{"identifiers":["A"],"identifiers":["B"]}', "application/json", 400, "more than once"),
        (b'{"identifiers":["A"],"to_release":NaN}', "application/json", 400, "NaN"),
        (b'["A"]', "application/json", 400, "object"),
        (b'{"identifiers": ["A"]', "application/json", 400, "not JSON"),
    ],
)
def test_malformed_bodies_are_4xx(
    client: TestClient, body: bytes, content_type: str, status: int, words: str, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.ERROR, logger="idtrack_web_api"):
        response = client.post(BATCH, content=body, headers={"content-type": content_type})
    assert response.status_code == status, response.text
    assert words in response.json()["error"]["message"]
    assert not [r for r in caplog.records if r.levelno >= logging.ERROR]


def test_many_unknown_body_keys_are_refused_cheaply(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # The work is counted, not timed (a time depends on what else the machine runs): every key of the body is read once
    # by the parser's hook, the refusal is made once, and it lists 20 keys and counts the rest.
    from idtrack_web_api import app as app_module

    read: list[int] = []
    hook = app_module._no_duplicates  # noqa: SLF001 - its hook, counted

    def counted_hook(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        read.append(len(pairs))
        return hook(pairs)

    monkeypatch.setattr(app_module, "_no_duplicates", counted_hook)
    for keys in (5_000, 20_000):
        read.clear()
        body = {"identifiers": ["A"], **{f"k{i}": 1 for i in range(keys)}}
        response = client.post(BATCH, json=body)
        # A key the body does not take is the mistake of a query parameter the endpoint does not take: one code.
        assert code_of(response) == "unknown_parameter"
        error = response.json()["error"]
        assert len(error["details"]) == 20 and error["argument"] == "k0" and "identifiers" in error["allowed"]
        assert f"and {keys - 20} more" in error["message"]
        assert len(response.content) < 6000
        assert read == [keys + 1]  # one object, each of its keys once


def test_one_release_rule_in_query_and_body(client: TestClient) -> None:
    for value in (0, 999):
        query = client.get(CONVERT, params={"identifier": GENE, "to_release": str(value)})
        body = client.post(BATCH, json={"identifiers": [GENE], "to_release": value})
        assert code_of(query) == code_of(body) == "unknown_release"
        assert query.json()["error"]["allowed"] == body.json()["error"]["allowed"]
    for query_value, body_value in (("1000000000", 1_000_000_000), ("-1", -1)):
        query = client.get(CONVERT, params={"identifier": GENE, "to_release": query_value})
        body = client.post(BATCH, json={"identifiers": [GENE], "to_release": body_value})
        assert code_of(query) == code_of(body) == "invalid_request"
        assert query.json()["error"]["argument"] == body.json()["error"]["argument"] == "to_release"


def test_a_bad_file_path_is_404(make_client: Callable[..., TestClient], tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<html></html>")
    client = make_client(rate_per_minute=0, static_dir=tmp_path)
    for path in ("/assets/%00", "/index.html%00.js"):
        assert client.get(path).status_code == 404


# ------------------------------------------------------------------------------------------------------------------
# Methods and paths


def test_methods_are_answered_with_allow(make_client: Callable[..., TestClient], tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<html></html>")
    client = make_client(rate_per_minute=0, static_dir=tmp_path)
    for method, path, allowed in (
        ("DELETE", f"{P}/health", ["GET", "HEAD"]),
        ("GET", BATCH, ["POST"]),
        ("POST", CONVERT, ["GET", "HEAD"]),
    ):
        response = client.request(method, path)
        assert response.status_code == 405, (method, path)
        assert code_of(response) == "method_not_allowed"
        assert response.json()["error"]["allowed"] == allowed
        assert response.headers["allow"] == ", ".join(allowed)
    for path in ("/api/health", "/api/v2/health", f"{P}/nothing", "/api"):
        response = client.get(path)
        assert response.status_code == 404, path
        assert response.headers["content-type"] == "application/json"
    assert client.post(f"{P}/nothing", json={}).status_code == 404


def test_head_is_get_without_a_body(client: TestClient) -> None:
    got = client.get(f"{P}/vocabulary", headers={"accept-encoding": "identity"})
    head = client.head(f"{P}/vocabulary", headers={"accept-encoding": "identity"})
    assert head.status_code == 200
    assert head.content == b""
    assert head.headers["content-length"] == str(len(got.content))
    assert head.headers["etag"] == got.headers["etag"]
    assert client.head(f"{P}/health").status_code == 200


def test_cors_lets_any_page_call_the_keyless_api(client: TestClient) -> None:
    response = client.get(f"{P}/health", headers={"origin": "https://notebook.example"})
    assert response.headers["access-control-allow-origin"] == "*"
    assert "Retry-After" in response.headers["access-control-expose-headers"]
    preflight = client.options(
        BATCH,
        headers={
            "origin": "https://notebook.example",
            "access-control-request-method": "POST",
            "access-control-request-headers": "content-type",
        },
    )
    assert preflight.status_code == 204
    assert preflight.headers["access-control-allow-origin"] == "*"
    assert "POST" in preflight.headers["access-control-allow-methods"]
    assert "Content-Type" in preflight.headers["access-control-allow-headers"]
    assert "access-control-allow-credentials" not in preflight.headers
    refused = client.get(f"{P}/organisms/cow", headers={"origin": "https://notebook.example"})
    assert refused.status_code == 404 and refused.headers["access-control-allow-origin"] == "*"


def test_cors_can_be_narrowed(make_client: Callable[..., TestClient]) -> None:
    client = make_client(rate_per_minute=0, cors_origins=("https://a.example",))
    good = client.get(f"{P}/health", headers={"origin": "https://a.example"})
    other = client.get(f"{P}/health", headers={"origin": "https://b.example"})
    assert good.headers["access-control-allow-origin"] == "https://a.example"
    assert "access-control-allow-origin" not in other.headers
    assert "Origin" in other.headers["vary"]


def test_security_headers_on_every_answer(client: TestClient) -> None:
    for response in (client.get(f"{P}/health"), client.get(f"{P}/organisms/cow"), client.post(BATCH, json={})):
        assert response.headers["content-security-policy"] == API_POLICY.decode()
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["cross-origin-opener-policy"] == "same-origin"
        assert response.headers["cross-origin-resource-policy"] == "cross-origin"
        assert "geolocation=()" in response.headers["permissions-policy"]
        # The topics of a visitor's browsing are closed, so nothing of them can ride on a counted page view.
        assert "browsing-topics=()" in response.headers["permissions-policy"]
    assert client.get(f"{P}/organisms/cow").headers["cache-control"] == "no-store"


def test_no_interactive_reference_loads_third_party_code(client: TestClient) -> None:
    """The reference for people is the page /docs/api, the one for programs the document and /llms-full.txt."""
    for path in (f"{P}/docs", f"{P}/redoc", "/docs", "/redoc"):
        response = client.get(path, follow_redirects=False)
        assert response.status_code == 404
        assert "cdn" not in response.text and "fastapi.tiangolo" not in response.text


# ------------------------------------------------------------------------------------------------------------------
# Repeated and conditional requests


def test_a_kept_answer_tells_no_client_what_another_asked(make_client: Callable[..., TestClient]) -> None:
    """An answer of a search kept for one client is sent to another as the search it would have been (charged and
    reported as one: ``RateLimit`` of its searches), nothing in ``Server-Timing`` names it, and no answer is kept
    longer than its time (``Cache-Control``'s ``max-age``)."""
    first = make_client(rate_per_minute=60)
    app = first.app
    other = TestClient(app, client=("192.0.2.7", 50000))
    params = {"identifier": GENE, "to_release": "71"}
    asked = first.get(CONVERT, params=params)
    assert asked.status_code == 200 and '"searches"' in asked.headers["ratelimit"]
    again = first.get(CONVERT, params=params)  # the same client: from memory, a read
    assert '"reads"' in again.headers["ratelimit"] and "search;dur=" not in again.headers["server-timing"]
    theirs = other.get(CONVERT, params=params)
    assert theirs.content == asked.content
    assert '"searches"' in theirs.headers["ratelimit"] and '"reads"' not in theirs.headers["ratelimit"]
    assert "cache" not in theirs.headers["server-timing"]


def test_an_answer_is_kept_for_its_time_only() -> None:
    """An answer is forgotten :py:data:`ANSWER_SECONDS` after it was kept (as long as ``Cache-Control`` lets a client
    keep it); its compressed bytes added later keep its client and its time."""
    now = [100.0]
    cache = AnswerCache(1_000_000, clock=lambda: now[0])
    cache.put("t", Kept(200, (), b"body", owner="a"))
    now[0] += ANSWER_SECONDS - 1
    cache.put("t", Kept(200, (), b"again", owner="b"))
    kept = cache.get("t")
    assert kept is not None and (kept.owner, kept.at, kept.body) == ("a", 100.0, b"body")
    now[0] += 1
    assert cache.get("t") is None and cache.size == 0
    assert f"public, max-age={int(ANSWER_SECONDS)}".encode() == CACHE_CONTROL


def test_answers_are_tagged_kept_and_revalidated(client: TestClient) -> None:
    params = {"identifier": GENE, "to_release": "70"}
    first = client.get(CONVERT, params=params, headers={"accept-encoding": "identity"})
    assert first.status_code == 200
    assert first.headers["cache-control"] == "public, max-age=600"
    tag = first.headers["etag"]
    assert "search;dur=" in first.headers["server-timing"]
    second = client.get(CONVERT, params=params, headers={"accept-encoding": "identity"})
    assert second.content == first.content
    assert second.headers["etag"] == tag
    assert "cache" not in second.headers["server-timing"]  # an answer from memory is not named as one
    assert "search;dur=" not in second.headers["server-timing"]
    for sent in (tag, f"W/{tag}", tag[:-1] + '-gzip"', f'"other", {tag}', "*"):
        response = client.get(CONVERT, params=params, headers={"if-none-match": sent})
        assert response.status_code == 304, sent
        assert response.content == b""
        assert response.headers["etag"] == tag
    assert client.get(CONVERT, params=params, headers={"if-none-match": '"other"'}).status_code == 200
    # The order of the query does not change the answer, nor its tag.
    swapped = client.get(f"{CONVERT}?to_release=70&identifier={GENE}", headers={"accept-encoding": "identity"})
    assert swapped.headers["etag"] == tag
    # The live answers are never tagged.
    assert "etag" not in client.get(f"{P}/status").headers
    assert "etag" not in client.get(f"{P}/health").headers


def test_a_parameter_at_its_default_asks_the_same_question(client: TestClient) -> None:
    """A request that writes a parameter out at its default has the tag of the one that leaves it out, and is answered
    from memory, without a search; the two answers are byte for byte one, at every endpoint that takes a query."""
    guard: Guard = client.app.guard  # type: ignore[attr-defined]  # inside the check of every refusal
    organism = f"{P}/organisms/sus_scrofa"
    snapshot = str(client.get(organism).json()["snapshot_release"])
    at_defaults = {
        f"{organism}/convert": (
            {"identifier": GENE},
            {"explain": "false", "inference": "true", "to_release": snapshot},
        ),
        f"{organism}/convert/each-database": ({"identifier": GENE}, {"inference": "true"}),
        f"{organism}/convert/evidence-check": ({"identifier": GENE}, {"inference": "true"}),
        f"{organism}/final-databases": ({}, {"to_release": snapshot}),
        f"{organism}/lineages": ({}, {"limit": str(lineages.DEFAULT_LIMIT)}),
    }
    for path, (asked, defaults) in at_defaults.items():
        plain = client.get(path, params=asked)
        written = client.get(path, params={**defaults, **asked})
        assert plain.status_code == written.status_code == 200, (path, written.text)
        assert written.headers["etag"] == plain.headers["etag"], path
        assert "search;dur=" not in written.headers["server-timing"], path
        guard.cache = AnswerCache(1_000_000)
        assert client.get(path, params={**defaults, **asked}).content == plain.content, path
    # However it is written: `%20` or `+`, and the order of its parameters.
    names = client.get(f"{organism}/final-databases").json()["final_databases"]
    spaced = next(name for name in names if " " in name)
    into = f"{organism}/convert?identifier={GENE}&to_database="
    tags = {client.get(into + spaced.replace(" ", space)).headers["etag"] for space in ("%20", "+")}
    assert len(tags) == 1
    # Another value is another question; and a parameter given twice is refused, never taken for its default.
    convert = f"{organism}/convert"
    tag = client.get(convert, params={"identifier": GENE}).headers["etag"]
    for changed in ({"inference": "false"}, {"to_release": "100"}, {"explain": "true"}):
        assert client.get(convert, params={"identifier": GENE, **changed}).headers["etag"] != tag
    assert client.get(f"{convert}?identifier={GENE}&explain=false&explain=false").status_code == 400


def test_the_load_page_tells_what_was_searched_from_what_was_held(make_client: Callable[..., TestClient]) -> None:
    client = make_client(rate_per_minute=0)
    tag = client.get(CONVERT, params={"identifier": GENE}).headers["etag"]
    client.get(CONVERT, params={"identifier": GENE})
    client.get(CONVERT, params={"identifier": GENE}, headers={"if-none-match": tag})
    requests = client.get(f"{P}/status").json()["requests"]
    assert (requests["searched"], requests["from_memory"], requests["revalidated"]) == (1, 1, 1)


def test_a_start_over_the_same_code_graphs_and_settings_keeps_the_tags(
    make_client: Callable[..., TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """What a browser or an edge holds is confirmed after a restart; a change of what the answers are made of (a
    setting they give or are bounded by, the code) tags every answer anew."""

    def tag(**settings: Any) -> str:
        return make_client(rate_per_minute=0, **settings).get(f"{P}/vocabulary").headers["etag"]

    first = tag()
    assert tag() == first
    changed = {tag(docs_url="https://docs.example.org/"), tag(batch_max=7)}
    read = Path.read_bytes
    monkeypatch.setattr(Path, "read_bytes", lambda path: read(path) + (b"#" if path.name == "adapter.py" else b""))
    changed.add(tag())
    assert len(changed) == 3 and first not in changed


def test_what_never_differs_is_kept_from_the_start_in_each_coding(make_client: Callable[..., TestClient]) -> None:
    """The graphs, the vocabulary, the document and the like: from memory for everyone, in the smallest coding a client
    takes, each with a tag of its own that names the same answer; what is decoded is the endpoint's answer."""
    client = make_client(rate_per_minute=0)
    guard: Guard = client.app.guard  # type: ignore[attr-defined]
    fixed = [address for address in guard.ahead if "?" not in address]
    assert {f"{P}/openapi.json", f"{P}/organisms/sus_scrofa/history"} <= {*fixed}
    plain = {address: client.get(address, headers={"accept-encoding": "identity"}).content for address in fixed}
    guard.cache = AnswerCache(1_000_000)
    assert anyio.run(guard.keep_ahead) == []
    decoders: dict[str, Callable[[bytes], bytes]] = {"": bytes, "gzip": gzip.decompress}
    if sys.version_info >= (3, 14):
        from compression import zstd

        decoders["zstd"] = zstd.decompress
    for address in fixed:
        tags = set()
        for coding, decoded in decoders.items():
            accepted = {"": "identity", "gzip": "gzip, deflate, br"}.get(coding, "gzip, deflate, br, zstd")
            with client.stream("GET", address, headers={"accept-encoding": accepted}) as answer:
                sent = b"".join(answer.iter_raw())
            if len(plain[address]) < 1024:
                assert sent == plain[address], address
                continue
            assert answer.headers.get("content-encoding", "") == coding, address
            assert decoded(sent) == plain[address], (address, coding)
            tags.add(answer.headers["etag"])
        assert len(tags) == (len(decoders) if len(plain[address]) >= 1024 else 0)
        for tag in tags:
            assert client.get(address, headers={"if-none-match": tag}).status_code == 304, address


def test_the_pages_first_questions_are_answered_from_memory(
    make_client: Callable[..., TestClient], tmp_path: Path
) -> None:
    """What the build says its pages ask before a visitor chose anything is held from the start, for the graphs the
    server holds (a graph of the build that it does not hold is left out): each is answered from memory, as a read, to
    every client, also once an answer kept for a client would be forgotten."""
    gene = f"{P}/organisms/sus_scrofa/genes/{GENE}"
    example = f"{P}/organisms/sus_scrofa/convert?identifier={GENE}&explain=true&inference=true"
    (tmp_path / "index.html").write_text("<!doctype html><title>IDTrack</title>", encoding="utf-8")
    listed = [gene, example, f"{P}/organisms/homo_sapiens/genes/ENSG00000204628", f"{P}/status", "/convert"]
    (tmp_path / "frames.json").write_text(json.dumps({"frames": {}, "asked": listed}), encoding="utf-8")
    client = make_client(rate_per_minute=60, static_dir=tmp_path)
    guard: Guard = client.app.guard  # type: ignore[attr-defined]  # inside the check of every refusal
    assert {gene, example} <= {*guard.ahead} and not {*listed[2:]} & {*guard.ahead}
    assert anyio.run(guard.keep_ahead) == []
    guard.cache.clock = lambda: time.monotonic() + 10 * ANSWER_SECONDS
    for client_address in ("192.0.2.7", "192.0.2.8"):
        visitor = TestClient(guard, client=(client_address, 50000))
        for address in (gene, example):
            answer = visitor.get(address)
            assert answer.status_code == 200 and '"reads"' in answer.headers["ratelimit"], address
            assert "search;dur=" not in answer.headers["server-timing"], address
            assert answer.content == visitor.get(address, headers={"accept-encoding": "identity"}).content
    assert client.get(gene).json()["gene"].startswith(GENE.split(".", maxsplit=1)[0])
    assert client.get(example).json()["query_id"] == GENE


def test_client_keys() -> None:
    assert client_key("203.0.113.9") == "203.0.113.9"
    assert client_key("2001:db8::1") == client_key("2001:db8::2") == client_key("2001:DB8:0:0:ffff::9")
    assert client_key("2001:db8::1") != client_key("2001:db8:0:1::1")
    assert client_key("::ffff:203.0.113.9") == "203.0.113.9"
    assert client_key("[2001:db8::1]") == client_key("2001:db8::1")
    assert client_key("198.51.100.2986") == client_key("not an address") == client_key(None) == UNREADABLE_CLIENT


def test_a_client_has_used_much_beyond_a_second_and_a_half() -> None:
    limiter = RateLimiter(60, 2, search_seconds_per_minute=15, search_seconds_burst=120)
    assert not limiter.used_much("a", now=100.0)
    limiter.charge_search("a", 1.4, now=100.0)
    assert not limiter.used_much("a", now=100.0)
    limiter.charge_search("a", 1.0, now=100.0)
    assert limiter.used_much("a", now=100.0) and not limiter.used_much("b", now=100.0)
    assert not limiter.used_much("a", now=104.0)  # a quarter of a second comes back each second
    unlimited = RateLimiter(60, 2)
    unlimited.charge_search("a", 1000.0, now=100.0)
    assert not unlimited.used_much("a", now=100.0)


def test_one_ipv6_host_shares_one_allowance() -> None:
    limiter = RateLimiter(60, 2)
    for address in ("2001:db8::1", "2001:db8::2"):
        limiter.take(client_key(address), now=1.0)
    assert limiter.take(client_key("2001:db8::3"), now=1.0) is not None
    assert limiter.take(client_key("2001:db8:1::1"), now=1.0) is None


def test_the_hosts_of_one_ipv6_network_share_an_allowance_beside_their_own() -> None:
    """Each /64 has its own allowance; the /64s of one /48 share one :py:data:`NETWORK_SHARE` times as large, so that
    one holder of a /48 cannot take a fresh allowance per /64; another /48, and IPv4, are untouched."""
    limiter = RateLimiter(60, 2)
    taken = 0
    for host in range(NETWORK_SHARE * 2 + 1):
        if limiter.take(client_key(f"2001:db8:7:{host:x}::1"), now=1.0) is None:
            taken += 1
    assert taken == NETWORK_SHARE * 2
    refused = limiter.take(client_key("2001:db8:7:ffff::1"), now=1.0)
    assert refused is not None and refused.network == "2001:db8:7::/48"
    assert limiter.take(client_key("2001:db8:8::1"), now=1.0) is None
    assert limiter.take(client_key("203.0.113.9"), now=1.0) is None
    assert network_key(client_key("203.0.113.9")) is None


def test_one_request_one_log_line(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO, logger="idtrack_web_api.access"):
        client.get(f"{P}/x%0a2026-11-27T03:09:00%20INFO%20forged%1b%5b31m")
    [record] = [r for r in caplog.records if r.name == "idtrack_web_api.access"]
    line = record.getMessage()
    assert "\n" not in line and "\x1b" not in line
    assert "%0a" in line or "\\n" in line
    # The client's address is the proxy's to keep (for a bounded time), never the api's log line's.
    assert line.startswith("GET /api/v1/x") and "testclient" not in line


def test_a_genes_page_is_logged_without_its_gene(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    """The gene a page or its endpoint shows is what a visitor looked up: the log line holds `{gene}` in its place."""
    with caplog.at_level(logging.INFO, logger="idtrack_web_api.access"):
        client.get(f"{P}/organisms/pig/genes/ENSSSCG00000029247.2")
        client.get("/organisms/pig/genes/ENSSSCG00000029247")
    lines = [r.getMessage() for r in caplog.records if r.name == "idtrack_web_api.access"]
    assert [line.split()[1] for line in lines] == [f"{P}/organisms/pig/genes/{{gene}}", "/organisms/pig/genes/{gene}"]
    assert not any("ENSSSCG" in line for line in lines)


def test_a_slow_body_is_408(cut_settings: Any) -> None:
    from dataclasses import replace

    settings = replace(cut_settings, body_seconds=0.2)
    sent: list[dict[str, Any]] = []

    async def app(_scope: Any, _receive: Any, _send: Any) -> None:  # never reached
        raise AssertionError

    guard = Guard(app, settings, RateLimiter(0, 1), LoadMonitor(1))

    async def receive() -> dict[str, Any]:
        await anyio.sleep(1.0)
        return {"type": "http.request", "body": b"{", "more_body": True}

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": BATCH, "raw_path": BATCH.encode(), "query_string": b"",
             "headers": [(b"content-type", b"application/json")], "client": ("127.0.0.1", 1)}  # fmt: skip
    start = time.monotonic()
    anyio.run(guard, scope, receive, send)  # type: ignore[arg-type]
    assert time.monotonic() - start < 0.9
    assert sent[0]["status"] == 408
    assert json.loads(sent[1]["body"])["error"]["code"] == "request_timeout"


# ------------------------------------------------------------------------------------------------------------------
# Batches


def test_batch_item_errors_carry_codes_and_copies_are_explicit(client: TestClient) -> None:
    data = client.post(BATCH, json={"identifiers": ["HSPB1", "NA", "HSPB1-1"]}).json()
    assert data["results"][1]["error"]["code"] == "missing_value"
    assert data["results"][2]["match"].startswith("copy:")
    alone = client.post(BATCH, json={"identifiers": ["HSPB1", "NA", "HSPB1-1"], "read_copies": False}).json()
    single = client.get(CONVERT, params={"identifier": "HSPB1-1"}).json()
    assert alone["results"][2] == single
    assert alone["results"][0] == data["results"][0]


@pytest.mark.parametrize("as_text", [True, False])
def test_the_releases_a_list_fits_are_a_release_or_a_range_of_the_graph(client: TestClient, *, as_text: bool) -> None:
    def ask(value: str) -> Any:
        if as_text:
            asked = {"list_releases": value, "format": "json"}
            return client.post(BATCH, params=asked, content="HSPB1", headers={"Content-Type": "text/plain"})
        return client.post(BATCH, json={"identifiers": ["HSPB1"], "list_releases": value})

    assert ask("60-65").json()["arguments"]["list_releases"] == "60-65"
    for value, code in (("infer", "invalid_argument"), ("65-60", "invalid_argument"), ("3-60", "unknown_release")):
        refused = ask(value)
        assert (refused.status_code, code_of(refused)) == (400, code), value
        assert refused.json()["error"]["argument"] == "list_releases"
    said = ask("infer").json()["error"]["message"]
    assert "`list_releases` must be a release (48) or a range (45-54), not `infer`" in said


def test_whole_batch_refusal_says_so(client: TestClient) -> None:
    response = client.post(BATCH, json={"identifiers": ["TP53", "A\u0001B"]})
    assert code_of(response) == "invalid_identifier"
    message = response.json()["error"]["message"]
    assert message.startswith("1 identifier cannot be read, so nothing was answered")
    assert ".;" not in message and not message.endswith("..")


# ------------------------------------------------------------------------------------------------------------------
# Documents for programs


def test_the_index_names_every_endpoint(client: TestClient) -> None:
    data = client.get(P).json()
    document = client.get(f"{P}/openapi.json").json()
    operations = {o["operationId"] for ops in document["paths"].values() for o in ops.values()}
    assert {e["operation_id"] for e in data["endpoints"]} == operations
    assert data["openapi"] == f"{P}/openapi.json" and data["llms_full_txt"] == "/llms-full.txt"


def test_llms_txt_follows_the_convention(client: TestClient) -> None:
    text = client.get("/llms.txt").text
    lines = text.splitlines()
    assert lines[0] == "# IDTrack web API"
    assert lines[2].startswith("> ")
    sections = re.split(r"^## ", text, flags=re.MULTILINE)[1:]
    assert [s.splitlines()[0] for s in sections] == ["Docs", "Optional"]
    for section in sections:
        items = [line for line in section.splitlines()[1:] if line.strip()]
        assert items and all(re.match(r"^- \[[^\]]+\]\((https?://[^)]+)\)", line) for line in items), section
    assert "http://testserver/llms-full.txt" in text


def test_the_texts_for_programs_say_how_idtrack_is_cited_and_its_terms(client: TestClient) -> None:
    for path in ("/llms.txt", "/llms-full.txt"):
        text = client.get(path).text
        assert citation.reference() in text, path
        assert "commercial use included" in text and "http://testserver/licences" in text, path
    assert citation.bibtex() in client.get("/llms-full.txt").text


def test_llms_full_txt_holds_every_rule(client: TestClient) -> None:
    text = client.get("/llms-full.txt").text
    document = client.get(f"{P}/openapi.json").json()
    for path, operations in document["paths"].items():
        for method in operations:
            # Every path whole, as a request writes it; the index named outside its code.
            assert f"- `{method.upper()} {path}`" + (" (the index)" if path == "/api/v1" else ":") in text, path
            for parameter in operations[method].get("parameters", []):
                assert f"`{parameter['name']}`" in text
    for code, (status, _) in CODES.items():
        assert f"| `{code}` | {status} |" in text
    for words in (
        "no_target",
        "read_copies",
        "HGNC:11998",
        "201746_at",
        "Retry-After",
        "If-None-Match",
        "unresolved",
        "`warning`",
        "read_at",
        "POST .../dating",
        "answers_requested_database",
        "sus_scrofa",  # the organisms this server holds
    ):
        assert words in text, words
    # What a client does with an answer, in a sentence; the package's documentation holds the rest.
    assert "look at one that carries a note of `tone` `warning` before you rely on it" in text
    assert "limitation" not in text[: text.index("## Documentation: ")].lower()
    # The shapes an agent reads in the lineages, the end of the numbered releases, the year's recipe, and a trimmed list
    # marked as trimmed.
    for words in ("runs `[first, last]`", "`[from index, to index, old release, new release, score]`"):
        assert words in text, words
    assert schemas.RELEASE_SERIES in text and "A year names candidates, not the release a list was written at" in text
    assert "... 25 more" in text  # the each-database example's conversions, cut to 2 of 27 when recorded
    releases = client.get(f"{P}/openapi.json").json()["paths"][f"{P}/releases"]["get"]["description"]
    assert schemas.RELEASE_SERIES in releases and "POST .../dating" in releases


def test_llms_full_txt_holds_the_documentation(client: TestClient) -> None:
    """The pages of the site's documentation as Markdown, a section each, every link of them whole."""
    text = client.get("/llms-full.txt").text
    pages = text[text.index("## Documentation: ") :]
    addresses = re.findall(r"^## Documentation: \[[^\]]+\]\(http://testserver(/docs[^)]*)\)$", pages, re.MULTILINE)
    assert addresses[0] == "/docs" and {"/docs/answers", "/docs/codes", "/docs/glossary"} <= set(addresses)
    prose = re.sub(r"```.*?```", "", pages, flags=re.DOTALL)
    links = re.findall(r"\]\(([^)]*)\)", prose)
    assert links and all(re.match(r"https?://", link) for link in links), links
    # No construct of the texts' own format is left in it.
    assert not re.search(r"\{(?:limit|codes|columns|info)\b|\[\[|\{#", prose)


def test_readme_tables_are_current() -> None:
    readme = Path(__file__).resolve().parents[2] / "README.md"
    assert docs.update_readme(readme, openapi_document()) == readme.read_text(encoding="utf-8"), (
        "README.md's tables are not current: run `idtrack-web docs` in api/"
    )


def test_readme_gives_the_index_s_size_as_llms_txt_does() -> None:
    """README's row of the index states its size as /llms.txt does (the index as the page reads it, in whole KB)."""
    listing = json.dumps(index(openapi_document(), page=True), ensure_ascii=False, separators=(",", ":"))
    size = f"about {max(1, round(len(listing.encode('utf-8')) / 1000))} KB"
    readme = (Path(__file__).resolve().parents[2] / "README.md").read_text(encoding="utf-8")
    row = next(line for line in readme.splitlines() if line.startswith("| `GET /api/v1` | Every endpoint"))
    assert f"({size})" in row, (row, size)


def test_the_history_covers_every_release_of_the_graph(client: TestClient) -> None:
    history = client.get(f"{P}/organisms/pig/history").json()
    releases = [r["release"] for r in history["releases"]]
    assert releases == list(range(56, 117))
    assert all(r["versions_active"] >= r["genes_active"] >= 0 for r in history["releases"])
    assert sum(r["genes_active"] for r in history["releases"]) > 0
    assert all(t["from_release"] < t["to_release"] for t in history["transitions"])
    assert all(
        t["scored"] <= t["version_changes"] + t["id_changes"] + t["same_version"] + t["retired"]
        for t in history["transitions"]
    )


def test_a_graphs_history_is_counted_only_where_it_is_not_recorded(
    cut_registry: Registry, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The counts recorded for the graph the server holds, named by its content digest, are given as they were
    recorded, and the graph is not read for them; another graph of the organism is counted."""
    graph = cut_registry.graphs["sus_scrofa"]
    monkeypatch.setattr(history, "DATA", tmp_path)
    counted = history.compute(graph)
    assert counted["releases"] and counted["transitions"]
    (tmp_path / "sus_scrofa.json").write_text(json.dumps(counted), encoding="utf-8")

    def unread(_graph: object) -> dict[str, Any]:
        pytest.fail("the graph was counted")

    monkeypatch.setattr(type(graph.graph), "history_counts", unread)
    assert history.compute(graph) == counted
    monkeypatch.undo()
    monkeypatch.setattr(history, "DATA", tmp_path)
    of_another = {**counted, "content_digest": "0" * 64, "releases": []}
    (tmp_path / "sus_scrofa.json").write_text(json.dumps(of_another), encoding="utf-8")
    assert history.compute(graph)["releases"] == counted["releases"]


def test_a_search_whose_client_went_away_is_not_run(
    make_client: Callable[..., TestClient], caplog: pytest.LogCaptureFixture
) -> None:
    """A request that waits for a search thread while its client closes the connection is dropped, unsearched."""
    monitor = LoadMonitor(1)
    client = make_client(monitor=monitor, rate_per_minute=0)
    app = client.app
    fastapi_app = app.app  # type: ignore[attr-defined]  # Guard -> FastAPI
    lanes = fastapi_app.state.lanes
    free = threading.Event()
    sent: list[dict[str, Any]] = []
    states: list[dict[str, Any]] = []

    async def run() -> None:
        async def receive() -> dict[str, Any]:
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            sent.append(message)

        scope: dict[str, Any] = {"type": "http", "method": "GET", "path": CONVERT, "raw_path": CONVERT.encode(),
                 "query_string": f"identifier={GENE}&to_release=71".encode(), "headers": [],
                 "client": ("127.0.0.1", 1), "server": ("testserver", 80), "scheme": "http", "root_path": "",
                 "http_version": "1.1", "state": {}}  # fmt: skip
        states.append(scope["state"])
        lanes.reset()
        async with anyio.create_task_group() as group:
            for _ in range(SINGLE_THREADS):  # the search threads are busy: the request waits
                group.start_soon(
                    lanes["single"].search, "other", free.wait, 10.0, threading.Event(), lambda _began: None
                )
            group.start_soon(app, scope, receive, send)  # type: ignore[arg-type]
            await anyio.sleep(0.3)  # meanwhile its client has gone
            free.set()

    with caplog.at_level(logging.INFO, logger="idtrack_web_api.access"):
        anyio.run(run)
    assert sent[0]["status"] == 408
    assert "search" not in states[0].get("timing", {})
    # Nobody was refused, and nothing failed: the log and the counts say that the client had gone.
    [line] = [r.getMessage() for r in caplog.records if r.name == "idtrack_web_api.access"]
    assert re.fullmatch(rf"GET {CONVERT} 499 \S+ \S+ client gone", line)
    requests = monitor.snapshot()["requests"]
    counts = [requests[name] for name in ("total", "abandoned", "errors_4xx", "errors_5xx", "faults")]
    assert counts == [1, 1, 0, 0, 0]


def test_a_client_that_goes_before_its_body_came_is_no_error(cut_settings: Any) -> None:
    monitor = LoadMonitor(1)

    async def app(_scope: Any, _receive: Any, _send: Any) -> None:  # never reached
        raise AssertionError

    async def receive() -> dict[str, Any]:
        return {"type": "http.disconnect"}

    async def send(_message: dict[str, Any]) -> None:  # nobody is answered
        raise AssertionError

    scope = {"type": "http", "method": "POST", "path": BATCH, "raw_path": BATCH.encode(), "query_string": b"",
             "headers": [(b"content-type", b"application/json")], "client": ("127.0.0.1", 1)}  # fmt: skip
    anyio.run(Guard(app, cut_settings, RateLimiter(0, 1), monitor), scope, receive, send)  # type: ignore[arg-type]
    requests = monitor.snapshot()["requests"]
    assert [requests[name] for name in ("total", "abandoned", "errors_4xx", "faults")] == [1, 1, 0, 0]


def test_a_refused_request_is_logged_with_why(
    make_client: Callable[..., TestClient], caplog: pytest.LogCaptureFixture
) -> None:
    """The error's code, and of an allowance which one: a 429 is one of four, a 503 of three."""
    client = make_client(rate_per_minute=1, rate_burst=1)
    with caplog.at_level(logging.INFO, logger="idtrack_web_api.access"):
        client.get(CONVERT, params={"identifier": GENE, "to_release": 71})
        client.get(CONVERT, params={"identifier": GENE, "to_release": 72})
        client.get(f"{P}/nothing")
        client.get(f"{P}/organisms", params={"what": "1"})
    lines = [r.getMessage() for r in caplog.records if r.name == "idtrack_web_api.access"]
    assert [line.split()[2:3] + line.split()[5:] for line in lines] == [
        ["200"], ["429", "rate_limited", "(searches)"], ["404", "not_found"], ["400", "unknown_parameter"],
    ]  # fmt: skip


def test_a_batch_whose_client_went_away_stops(cut_registry: Any, cut_settings: Any) -> None:
    from idtrack_web_api import service
    from idtrack_web_api.adapter import ConversionArguments
    from idtrack_web_api.errors import ApiError

    graph = cut_registry.graphs["sus_scrofa"]
    arguments = ConversionArguments(
        from_release=None, to_release=None, to_database=None, from_database=None, explain=False, inference=True
    )
    with pytest.raises(ApiError) as caught:
        service.convert_batch(graph, [GENE], arguments, cut_settings, time.monotonic() + 10, abandoned=lambda: True)
    assert caught.value.code == "request_timeout"


def test_nesting_is_bounded_before_the_body_is_parsed() -> None:
    from idtrack_web_api.app import BODY_DEPTH_MAX, _nesting_exceeds

    deep = "[" * BODY_DEPTH_MAX + "]" * BODY_DEPTH_MAX
    assert not _nesting_exceeds(deep, BODY_DEPTH_MAX)
    assert _nesting_exceeds("[" + deep + "]", BODY_DEPTH_MAX)
    assert _nesting_exceeds("[" * 50_000, BODY_DEPTH_MAX)  # never closed: refused all the same
    # Brackets inside strings are text, not nesting (escaped quotes included).
    assert not _nesting_exceeds(json.dumps({"identifiers": ["[" * 1000, '"]{' * 500]}), BODY_DEPTH_MAX)
