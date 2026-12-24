"""What one request may cost: every request is read in time linear in its bytes, refused before it is worked on where
it can be, and leaves nothing behind that slows the next; what is outside the API is counted too."""

from __future__ import annotations

import gzip
import json
import time
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import schemas
from idtrack_web_api.adapter import ConversionArguments, Graph
from idtrack_web_api.app import read_json_body
from idtrack_web_api.errors import ApiError
from idtrack_web_api.frontend import PAGES_HELD
from idtrack_web_api.guard import names_tag
from tests.conftest import CUT_GRAPH
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1/organisms/pig"
MIB = 1024 * 1024
#: Far above what any request below takes on a slow machine, and far below what a cost that grows with the square of
#: the request's bytes would.
SECONDS = 0.5


@pytest.mark.timeout(60)
@pytest.mark.parametrize(
    "body",
    [
        b'"' + b'\\"' * (MIB // 2),  # a string that is never closed, a quote at every second byte
        b'{"identifiers": ["' + b'\\"' * (MIB // 2),
        b'"' + b"\\" * MIB,
        b'""' * (MIB // 2),
        b'{"a":"' + b"\n" * MIB + b'"',
        b"[]" * (MIB // 2),
    ],
    ids=["quotes", "quotes in a list", "backslashes", "empty strings", "line breaks", "brackets"],
)
def test_a_body_is_read_in_linear_time(body: bytes) -> None:
    started = time.monotonic()
    with pytest.raises(ApiError) as refused:
        read_json_body(body, schemas.BatchRequest)
    assert time.monotonic() - started < SECONDS
    assert refused.value.code == "invalid_request"


@pytest.mark.parametrize(
    ("path", "body", "name"),
    [
        ("convert/batch", {"identifiers": [1] * 130_000}, "identifiers"),
        ("dating", {"identifiers": [1] * 300_000}, "identifiers"),
        ("join", {"a": ["ENSSSCG00000040076"], "b": [None] * 50_000}, "b"),
        ("join", {"a": ["x"], "b": ["y"], "counts_a": ["1"] * 60_000}, "counts_a"),
    ],
)
def test_a_list_is_counted_before_it_is_read(client: TestClient, path: str, body: dict[str, Any], name: str) -> None:
    """A list longer than its bound is refused by its length, whatever its items are: no item of it is looked at.
    Each body is under the bound of its bytes."""
    sent = json.dumps(body, separators=(",", ":"))
    started = time.monotonic()
    response = client.post(f"{P}/{path}", content=sent, headers={"Content-Type": "application/json"})
    assert time.monotonic() - started < SECONDS
    error = response.json()["error"]
    assert (response.status_code, error["code"], error["argument"]) == (413, "too_many_identifiers", name)
    assert str(len(body[name])) in error["message"]


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    """A build with a page and the frames the tests ask for."""
    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "assets" / "entry-1.js").write_text("export {};\n", encoding="utf-8")
    (root / "index.html").write_text(
        "<!doctype html><html lang='en'><head></head><body><div id=\"root\"></div>"
        + "<p>x</p>" * 400
        + "</body></html>",
        encoding="utf-8",
    )
    frames = {name: {"html": f"<main>{name} %PATH%</main>"} for name in ("home", "convert", "answer", "gene", "none")}
    (root / "frames.json").write_text(json.dumps({"frames": frames, "pages": ["/", "/convert"]}), encoding="utf-8")
    return root


@pytest.fixture
def web(make_client: Callable[..., TestClient], dist: Path) -> TestClient:
    return make_client(rate_per_minute=0, static_dir=dist)


def test_a_page_is_answered_in_time_linear_in_its_address(web: TestClient) -> None:
    query = "&".join(f"p{i}" for i in range(2_500)) + "&id=TP53&id=TP53"
    assert len(query) < 16_000
    started = time.monotonic()
    for _ in range(5):
        response = web.get(f"/convert?{query}")
        assert response.status_code == 200
        assert "link" not in response.headers  # `id` given twice: the page asks nothing, so nothing is fetched for it
    assert time.monotonic() - started < SECONDS


def test_the_pages_asked_for_stay_ready_whatever_else_is_asked(web: TestClient) -> None:
    """A page many ask for is kept, and one visitor's (an address that is no page, a gene's page) never takes a place
    from it; the pages kept are bounded, the least recently sent dropped first."""
    files = web.app.guard.app.state.frontend  # type: ignore[attr-defined]
    kept = files._pages_kept  # noqa: SLF001 - what is held, and its bound

    def page(site: str) -> object:
        files.page("convert", site, "/convert")
        return kept["convert", site, None, False, False, False]

    first = page("https://site")
    for i in range(3 * PAGES_HELD):
        assert web.get(f"/nothing-here-{i}").status_code == 404
        assert web.get(f"/organisms/pig/genes/ENSSSCG{i:011d}").status_code == 200
    assert page("https://site") is first
    assert len(kept) == 3
    for i in range(3 * PAGES_HELD):
        page(f"https://site-{i}")
        assert page("https://site") is first
    assert len(kept) == PAGES_HELD


def test_the_sitemap_reads_the_builds_pages_once(web: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from idtrack_web_api import frontend

    assert web.get("/sitemap.xml").text.count("<url>") == 3
    monkeypatch.setattr(frontend, "_read_frames", lambda *_: pytest.fail("the build's frames were read again"))
    assert web.get("/sitemap.xml").text.count("<url>") == 3
    assert web.get("/").status_code == 200


@pytest.mark.usefixtures("still_allowances")
def test_pages_have_an_allowance_of_their_own(make_client: Callable[..., TestClient], dist: Path) -> None:
    """A client that asks for pages without end is refused in words and told when to come back; the build's hashed files
    and the API are counted apart from its pages, and so is another client."""
    web = make_client(rate_per_minute=60, rate_burst=2, static_dir=dist)
    statuses = [web.get("/convert").status_code for _ in range(25)]
    assert statuses[:20] == [200] * 20 and statuses[-1] == 429
    refused = web.get("/")
    assert refused.status_code == 429 and refused.headers["content-type"] == "text/plain; charset=utf-8"
    assert refused.headers["cache-control"] == "no-store" and int(refused.headers["retry-after"]) >= 1
    assert refused.text == (
        f"Too many pages were asked for from this address at once; try again in {refused.headers['retry-after']} s.\n"
    )
    assert refused.headers["content-length"] == str(len(refused.content))
    assert web.get("/assets/entry-1.js").status_code == 200
    assert web.get("/api/v1/version").status_code == 200
    other = make_client(rate_per_minute=60, rate_burst=2, static_dir=dist)
    assert other.get("/convert").status_code == 200


@pytest.mark.parametrize(
    ("wanted", "same"),
    [
        ('"3f2a"', True),
        ('"3f2a-gzip"', True),
        ('W/"3f2a-gzip"', True),  # as Cloudflare weakens it
        ('W/"3f2a-br"', True),
        ('"3f2a-zstd"', True),  # as Caddy's `encode` names the coding it applied
        ('"other", W/"3f2a"', True),
        ("*", True),
        ('"3f2"', False),
        ('"3f2a-other"', False),
        ("", False),
        (None, False),
    ],
)
def test_a_tag_is_compared_by_one_rule(wanted: str | None, same: bool) -> None:  # noqa: FBT001
    assert names_tag(wanted, '"3f2a"') is same
    assert names_tag(wanted, '"3f2a-gzip"') is same


@pytest.mark.parametrize(
    "path", ["/", "/convert?id=TP53", "/robots.txt", "/sitemap.xml", "/assets/entry-1.js", "/api/v1/version"]
)
def test_every_answer_is_revalidated_whatever_a_proxy_did_to_its_tag(web: TestClient, path: str) -> None:
    for coding in ("gzip", "identity"):
        first = web.get(path, headers={"Accept-Encoding": coding})
        assert first.status_code == 200
        weakened = "W/" + first.headers["etag"]
        for again in ("gzip", "identity"):
            second = web.get(path, headers={"Accept-Encoding": again, "If-None-Match": weakened})
            assert (second.status_code, second.content) == (304, b"")


def test_a_page_made_for_one_request_is_the_page(web: TestClient) -> None:
    """A page that is not kept goes compressed as one that is, and holds what its uncompressed form holds."""
    with web.stream("GET", "/nothing-here?a=1", headers={"Accept-Encoding": "gzip"}) as response:
        packed = b"".join(response.iter_raw())
    plain = web.get("/nothing-here?a=1", headers={"Accept-Encoding": "identity"})
    assert gzip.decompress(packed) == plain.content and b"none /nothing-here?a=1" in plain.content


def test_what_the_api_adds_to_an_answer_is_small(client: TestClient, cut_idtrack: API) -> None:
    """A list asks thousands of answers at once: what stands beside IDTrack's own is bounded, in time and size."""
    names = sample_identifiers(cut_idtrack, 400)
    graph = Graph.load(str(CUT_GRAPH))
    asked = ConversionArguments(
        from_release=None,
        to_release=None,
        to_database=None,
        from_database=None,
        explain=False,
        inference=True,
        evidence=False,
    )

    def seconds(convert: Callable[[], object]) -> float:
        spent = []
        for _ in range(3):
            started = time.process_time()
            convert()
            spent.append(time.process_time() - started)
        return min(spent)

    alone = seconds(lambda: [result.to_dict() for result in cut_idtrack.convert_many(names)])
    assert seconds(lambda: graph.convert_many(names, asked, 20.0)) < 1.7 * alone
    since = {"certainty", "had_by", "symbols_read", "form", "current_version", "authority_ids", "y_copies"}
    told = client.post(f"{P}/convert/batch", json={"identifiers": names, "evidence": False}).json()["results"]
    before = [{key: value for key, value in answer.items() if key not in since} for answer in told]
    assert len(json.dumps(told)) < 1.2 * len(json.dumps(before))
