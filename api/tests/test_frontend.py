"""The built frontend as the server sends it: gzip where accepted, caching headers, revalidation, the page's status
and security policy; and the api's answers compressed where accepted, their decoded bytes the endpoint's exactly."""

from __future__ import annotations

import base64
import gzip
import hashlib
import html
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import parse_qsl, urlsplit

import pytest

from idtrack_web_api.frontend import (
    ASKED_SLOT,
    BUILD_DOCS_URL,
    EARLY_NAME,
    IMMUTABLE,
    ORGANISM_SLOT,
    ORIGIN_SLOT,
    PAGE_NAMES,
    PAGE_ROUTES,
    PATH_SLOT,
    PRELOAD_ID,
    REVALIDATE,
    SECTION_PAGES,
    accepts_gzip,
    early_conversion,
    frame_of,
    quoted_address,
)

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient

INDEX = (
    "<!doctype html><html><head><script type=module src=/assets/index-3f9a1c.js></script></head><body>"
    + ("<p>idtrack</p>" * 60)
    + "</body></html>"
)
SCRIPT = "export const words = [" + ",".join(f'"word {i}"' for i in range(2000)) + "];\n"
FONT = bytes(range(256)) * 40  # compressed already, as WOFF2 is


#: The block of the answers the server writes into the page, just before ``</head>``.
PRELOAD = re.compile(rf'<script type="application/json" id="{PRELOAD_ID}">(.*?)</script>(?=</head>)', re.DOTALL)
#: The tags of what the page asks before its code has come, just before its first script: the answer served beside the
#: page last, an answer's conversion first.
EARLY = re.compile(
    rf'(?:<meta name="{EARLY_NAME}" content="([^"]*)">)?'
    rf'<meta name="{EARLY_NAME}" content="(/assets/vocabulary-[0-9a-f]{{24}}\.json)">(?=<script)'
)


def without_preload(page: str) -> str:
    """Return the page as sent without what the server wrote into its head (which must be there)."""
    for written in (PRELOAD, EARLY):
        found = written.search(page)
        assert found is not None, "the page holds no block of answers or names none it asks early"
        page = page[: found.start()] + page[found.end() :]
    return page


def early(page: str) -> str | None:
    """Return the address of the conversion the page asks before its code has come, if it names one."""
    found = EARLY.search(page)
    assert found is not None, "the page names nothing it asks early"
    return None if found.group(1) is None else html.unescape(found.group(1))


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    """A build laid out as Vite lays it out: the page, hashed files under ``assets/``, unhashed files beside."""
    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text(INDEX, encoding="utf-8")
    (root / "assets" / "index-3f9a1c.js").write_text(SCRIPT, encoding="utf-8")
    (root / "assets" / "inter-latin-7c2e.woff2").write_bytes(FONT)
    (root / "favicon.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>", encoding="utf-8")
    return root


@pytest.fixture
def web(make_client: Callable[..., TestClient], dist: Path) -> TestClient:
    return make_client(rate_per_minute=0, static_dir=dist)


def raw_get(client: TestClient, path: str, encoding: str | None, **headers: str) -> tuple[int, dict[str, str], bytes]:
    """GET with an exact ``Accept-Encoding``; return the status, headers and the body as sent (not decoded)."""
    sent = dict(headers)
    sent["Accept-Encoding"] = encoding if encoding is not None else "identity"
    with client.stream("GET", path, headers=sent) as response:
        body = b"".join(response.iter_raw())
        return response.status_code, dict(response.headers), body


@pytest.mark.usefixtures("dist")
def test_hashed_text_files_go_compressed_and_immutable(web: TestClient) -> None:
    status, headers, body = raw_get(web, "/assets/index-3f9a1c.js", "gzip, deflate, br")
    assert status == 200
    assert headers["content-encoding"] == "gzip"
    assert gzip.decompress(body) == SCRIPT.encode()
    assert len(body) < len(SCRIPT) / 3
    assert headers["cache-control"] == IMMUTABLE
    assert headers["vary"] == "Accept-Encoding"
    assert headers["content-type"].startswith(("text/javascript", "application/javascript"))
    # Without gzip in Accept-Encoding: the same bytes, as they are on disk.
    for encoding in ("identity", "br", "gzip;q=0, *", "deflate"):
        status, headers, body = raw_get(web, "/assets/index-3f9a1c.js", encoding)
        assert status == 200 and "content-encoding" not in headers, encoding
        assert body == SCRIPT.encode()
        assert headers["vary"] == "Accept-Encoding"


def test_compressed_files_and_small_files_go_as_they_are(web: TestClient) -> None:
    status, headers, body = raw_get(web, "/assets/inter-latin-7c2e.woff2", "gzip")
    assert (status, body) == (200, FONT)
    assert "content-encoding" not in headers and "vary" not in headers
    assert headers["cache-control"] == IMMUTABLE
    status, headers, body = raw_get(web, "/favicon.svg", "gzip")  # too small to gain
    assert status == 200 and "content-encoding" not in headers
    assert headers["cache-control"] == REVALIDATE  # not hashed: revalidated


def test_the_page_is_revalidated_at_every_path(web: TestClient) -> None:
    for path in ("/", "/batch", "/organisms/sus_scrofa"):
        status, headers, body = raw_get(web, path, "gzip")
        assert status == 200, path
        assert headers["content-encoding"] == "gzip"
        assert without_preload(gzip.decompress(body).decode()) == INDEX
        assert headers["cache-control"] == REVALIDATE
        assert headers["content-type"].startswith("text/html")


def test_etags_and_not_modified(web: TestClient) -> None:
    _, zipped, _ = raw_get(web, "/", "gzip")
    _, plain, _ = raw_get(web, "/", None)
    assert zipped["etag"] != plain["etag"]  # two representations, two tags
    status, headers, body = raw_get(web, "/", "gzip", **{"If-None-Match": zipped["etag"]})
    assert (status, body) == (304, b"")
    assert headers["etag"] == zipped["etag"] and headers["cache-control"] == REVALIDATE
    # One content in two codings: a client that holds either holds it, in whatever coding it asks again.
    assert raw_get(web, "/", None, **{"If-None-Match": zipped["etag"]})[0] == 304


def test_a_file_is_tagged_by_its_content(make_client: Callable[..., TestClient], dist: Path) -> None:
    """A build put in place again, and a server started again over it, answer ``304`` to what a browser holds."""
    paths = ("/", "/favicon.svg", "/assets/index-3f9a1c.js", "/assets/inter-latin-7c2e.woff2")
    before = make_client(rate_per_minute=0, static_dir=dist)
    tags = {path: raw_get(before, path, "gzip")[1]["etag"] for path in paths}
    for file in dist.rglob("*"):
        os.utime(file, ns=(1_000_000_000, 1_000_000_000))
    again = make_client(rate_per_minute=0, static_dir=dist)
    for web in (before, again):
        for path in paths:
            status, headers, _ = raw_get(web, path, "gzip", **{"If-None-Match": tags[path]})
            assert (status, headers["etag"]) == (304, tags[path]), path
    (dist / "favicon.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg' />", encoding="utf-8")
    assert raw_get(before, "/favicon.svg", "gzip", **{"If-None-Match": tags["/favicon.svg"]})[0] == 200


def test_an_inline_style_sheet_is_allowed_by_its_hash(make_client: Callable[..., TestClient], dist: Path) -> None:
    """The build writes the entry's style sheet into the page: the policy names that text and no other."""
    sheet = "body{color:#111}"
    (dist / "index.html").write_text(INDEX.replace("<body>", f"<style>{sheet}</style><body>"), encoding="utf-8")
    policy = make_client(rate_per_minute=0, static_dir=dist).get("/").headers["content-security-policy"]
    digest = base64.b64encode(hashlib.sha256(sheet.encode()).digest()).decode()
    assert f"style-src 'self' 'sha256-{digest}';" in policy and "unsafe" not in policy


def test_a_file_changed_after_the_start_is_sent_from_disk(web: TestClient, dist: Path) -> None:
    index = dist / "index.html"
    before = raw_get(web, "/", "gzip")[1]["etag"]
    changed = INDEX.replace("idtrack", "idtrack, rebuilt")
    index.write_text(changed, encoding="utf-8")
    os.utime(index, ns=(index.stat().st_atime_ns, index.stat().st_mtime_ns + 1_000_000_000))
    status, headers, body = raw_get(web, "/", "gzip")
    assert status == 200 and without_preload(gzip.decompress(body).decode()) == changed
    assert headers["etag"] != before


def test_outside_the_build_and_missing_files(web: TestClient) -> None:
    missing = web.get("/assets/missing-0000.js")
    assert missing.status_code == 404 and missing.headers["cache-control"] == "no-store"  # another version's, perhaps
    # A path that leaves the build names no file of it: an address of the page, answered by the page.
    escaped = web.get("/..%2F..%2Fetc%2Fpasswd")
    assert without_preload(escaped.text) == INDEX
    assert escaped.status_code == 404  # the page, but no route of it
    assert web.get("/assets/%00").status_code == 404
    assert web.get("/index.html%00.js").status_code == 404
    assert web.get("/..%2F..%2Fetc%2Fhosts.txt").status_code == 404
    assert web.get("/api/v1/nothing").json()["error"]["code"] == "not_found"


def test_api_answers_go_compressed_where_accepted(web: TestClient) -> None:
    """gzip is lossless: an answer of the api decoded is the same bytes as the answer sent as it is."""
    for path in ("/api/v1/organisms", "/api/v1/vocabulary", "/api/v1/openapi.json"):
        status, headers, body = raw_get(web, path, "gzip")
        plain_status, plain_headers, plain = raw_get(web, path, None)
        assert status == plain_status == 200
        assert headers["content-encoding"] == "gzip", path
        assert "content-encoding" not in plain_headers
        assert gzip.decompress(body) == plain
        assert headers["vary"] == plain_headers["vary"] == "Accept-Encoding"
        assert headers["etag"] == plain_headers["etag"][:-1] + '-gzip"'
    status, headers, body = raw_get(web, "/api/v1/health", "gzip")  # under 1 KiB: as it is
    assert "content-encoding" not in headers and body.startswith(b"{")
    with web.stream(
        "POST",
        "/api/v1/organisms/pig/convert/batch?format=tsv",
        json={"identifiers": ["ENSSSCG00000040076.1", "INS"] * 10},
        headers={"Accept-Encoding": "gzip"},
    ) as response:
        assert response.status_code == 200 and response.headers["content-encoding"] == "gzip"
        assert gzip.decompress(b"".join(response.iter_raw())).startswith(b"query\tread_as\t")


def test_the_page_has_its_security_policy(web: TestClient) -> None:
    page = web.get("/batch")
    assert page.status_code == 200
    policy = page.headers["content-security-policy"]
    assert "script-src 'self'" in policy and "frame-ancestors 'none'" in policy and "'unsafe-inline'" not in policy
    assert page.headers["cross-origin-opener-policy"] == "same-origin"
    assert "camera=()" in page.headers["permissions-policy"]
    assert page.headers["x-content-type-options"] == "nosniff"
    assert web.get("/no/such/page").status_code == 404
    assert web.get("/organisms/pig").status_code == 200
    # A revalidation keeps the page's policy: a browser applies the 304's headers to the copy it keeps.
    again = web.get("/batch", headers={"if-none-match": page.headers["etag"]})
    assert again.status_code == 304
    assert again.headers["content-security-policy"] == policy


def test_inline_scripts_are_hashed_into_the_policy(make_client: Callable[..., TestClient], tmp_path: Path) -> None:
    import base64
    import hashlib

    root = tmp_path / "dist"
    root.mkdir()
    script = "\n      var theme = 'light';\n    "
    (root / "index.html").write_text(f"<html><head><script>{script}</script></head><body></body></html>")
    client = make_client(rate_per_minute=0, static_dir=root)
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    assert f"'sha256-{digest}'" in client.get("/").headers["content-security-policy"]


@pytest.mark.parametrize(
    ("header", "gzip_taken"),
    [
        ("gzip", True),
        ("gzip, deflate, br, zstd", True),
        ("GZIP;q=0.5", True),
        ("br;q=1.0, gzip;q=0.8", True),
        ("*", True),
        ("gzip;q=0", False),
        ("gzip;q=0, *", False),
        ("*;q=0", False),
        ("identity", False),
        ("br", False),
        ("", False),
        (None, False),
        ("gzip;q=x", False),
    ],
)
def test_accept_encoding(header: str | None, *, gzip_taken: bool) -> None:
    assert accepts_gzip(header) is gzip_taken


def test_a_hashed_file_of_the_build_at_the_start_is_kept(make_client: Callable[..., TestClient], dist: Path) -> None:
    """A new build put in place under a running server: a page opened before still loads its old lazy parts."""
    client = make_client(rate_per_minute=0, static_dir=dist)
    (dist / "assets" / "index-3f9a1c.js").unlink()
    response = client.get("/assets/index-3f9a1c.js")
    assert response.status_code == 200
    assert response.text == SCRIPT
    assert response.headers["cache-control"] == IMMUTABLE


@pytest.mark.parametrize(
    ("path", "status"),
    [("/", 200), ("/batch", 200), ("/batch/", 200), ("/organisms/", 200), ("/organisms/pig", 200),
     ("/organisms/pig/", 200), ("/organisms/pig/extra", 404), ("/nothing", 404),
     ("/legal", 200), ("/legal/de", 200), ("/legal/de/", 200), ("/privacy", 200), ("/privacy/de", 200),
     ("/licences", 200), ("/accessibility", 200), ("/accessibility/de", 200), ("/legal/fr", 404),
     ("/licences/de", 404), ("/organisms/homo_sapiens", 404)],
)  # fmt: skip
def test_the_page_routes(web: TestClient, path: str, status: int) -> None:
    assert web.get(path).status_code == status


def test_the_page_holds_the_answers_it_needs_first(web: TestClient) -> None:
    """The page carries the answers every view asks first, each its text exactly as the api sends it."""
    page = web.get("/").text
    found, named = PRELOAD.search(page), EARLY.search(page)
    assert found is not None and "<" not in found.group(1)  # nothing in it can end the block
    answers = json.loads(found.group(1))
    assert named is not None and answers.pop("/api/v1/vocabulary") == {"at": named.group(2)}
    assert sorted(answers) == ["/api/v1/limits", "/api/v1/organisms", "/api/v1/releases", "/api/v1/version"]
    for path, text in answers.items():
        assert text == web.get(path, headers={"Accept-Encoding": "identity"}).text, path


def test_the_vocabulary_is_served_at_an_address_of_its_content(web: TestClient) -> None:
    """The page names it and asks it before its code; a browser keeps it for as long as it is the same."""
    found = EARLY.search(web.get("/").text)
    assert found is not None
    address = found.group(2)
    status, headers, body = raw_get(web, address, "gzip")
    assert status == 200 and headers["content-encoding"] == "gzip"
    assert headers["cache-control"] == IMMUTABLE and headers["vary"] == "Accept-Encoding"
    assert headers["content-type"] == "application/json"
    vocabulary = web.get("/api/v1/vocabulary", headers={"Accept-Encoding": "identity"}).content
    assert gzip.decompress(body) == vocabulary == raw_get(web, address, None)[2]
    assert raw_get(web, address, "gzip", **{"If-None-Match": f"W/{headers['etag']}"})[0] == 304
    assert web.get("/assets/vocabulary-000000000000000000000000.json").status_code == 404


FRAMES = {
    name: {
        "html": f"<header>masthead</header><main><h1>{name}</h1></main>",
        "head": f'<link rel="modulepreload" href="/assets/{name}.js">',
    }
    for name in (
        "home", "convert", "answer", "batch", "names", "organisms", "organism", "gene", "api", "none",
        "api-reference", "api-fields", "endpoint-convert-batch",
        "legal", "legal-de", "privacy", "privacy-de", "licences", "accessibility", "accessibility-de",
    )
}  # fmt: skip


@pytest.mark.parametrize(
    ("path", "frame", "status"),
    [("/", "home", 200), ("/?organism=pig&id=TP53", "home", 200), ("/convert", "convert", 200),
     ("/convert?organism=pig&id=TP53", "answer", 200), ("/batch", "batch", 200),
     ("/batch/", "batch", 200), ("/names", "names", 200), ("/organisms", "organisms", 200),
     ("/organisms/pig", "organism", 200), ("/organisms/pig/genes/ENSSSCG00000029247", "gene", 200),
     ("/organisms/pig/genes/ENSSSCG00000029247.2/", "gene", 200), ("/docs/api", "api", 200),
     ("/docs/api/reference", "api-reference", 200), ("/docs/api/fields/", "api-fields", 200),
     ("/docs/api/reference/convert-batch/", "endpoint-convert-batch", 200),
     ("/docs/api/reference/convert_batch", "none", 404),
     ("/nothing", "none", 404), ("/organisms/pig/extra", "none", 404),
     ("/organisms/pig/genes", "none", 404), ("/organisms/pig/genes/a/b", "none", 404),
     ("/organisms/cow/genes/ENSBTAG00000000001", "none", 404), ("/legal", "legal", 200),
     ("/legal/de", "legal-de", 200), ("/privacy/", "privacy", 200), ("/privacy/de", "privacy-de", 200),
     ("/licences", "licences", 200), ("/accessibility", "accessibility", 200),
     ("/accessibility/de", "accessibility-de", 200)],
)  # fmt: skip
def test_each_page_is_sent_with_its_frame(
    make_client: Callable[..., TestClient], dist: Path, path: str, frame: str, status: int
) -> None:
    """The build's frame of the address is written into the page's root, and its links into its head (before the
    block of answers), so the page's head is drawn and its code fetched before the entry has run."""
    index = INDEX.replace("<html>", '<html lang="en">').replace("<body>", '<body><div id="root"></div>')
    (dist / "index.html").write_text(index, encoding="utf-8")
    (dist / "frames.json").write_text(json.dumps({"frames": FRAMES}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist)
    response = web.get(path)
    assert response.status_code == status
    page = without_preload(response.text)
    assert f'<div id="root"><header>masthead</header><main><h1>{frame}</h1></main></div>' in page
    assert f'<link rel="modulepreload" href="/assets/{frame}.js"></head>' in page
    # A page in German says so to the browser before any script has run.
    assert page.startswith(f'<!doctype html><html lang="{"de" if frame.endswith("-de") else "en"}">')
    # One frame per page, each its own tag.
    others = {web.get(p).headers["etag"] for p in ("/", "/batch", "/names")}
    assert len(others) == 3


def test_a_build_without_frames_is_sent_without_them(make_client: Callable[..., TestClient], dist: Path) -> None:
    (dist / "index.html").write_text(INDEX.replace("<body>", '<body><div id="root"></div>'), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist)
    assert '<div id="root"></div>' in web.get("/batch").text


def test_the_compressed_forms_the_build_made_are_sent(make_client: Callable[..., TestClient], dist: Path) -> None:
    """The build's `<file>.br` is sent in the file's place to a client that takes br (before gzip), with its own tag,
    and its `<file>.gz` to one that takes gzip; neither is sent by its own name; a client of neither gets the file."""
    packed = b"brotli bytes of the script"
    (dist / "assets" / "index-3f9a1c.js.br").write_bytes(packed)
    gzipped = gzip.compress(SCRIPT.encode(), compresslevel=1, mtime=7)  # told from one the server would make
    (dist / "assets" / "index-3f9a1c.js.gz").write_bytes(gzipped)
    web = make_client(rate_per_minute=0, static_dir=dist)
    status, headers, body = raw_get(web, "/assets/index-3f9a1c.js", "gzip, deflate, br")
    assert (status, body, headers["content-encoding"]) == (200, packed, "br")
    assert headers["etag"].endswith('-br"') and headers["vary"] == "Accept-Encoding"
    status, headers, body = raw_get(web, "/assets/index-3f9a1c.js", "gzip")
    assert headers["content-encoding"] == "gzip" and body == gzipped
    status, headers, body = raw_get(web, "/assets/index-3f9a1c.js", "br;q=0, gzip")
    assert headers["content-encoding"] == "gzip" and body == gzipped
    status, headers, body = raw_get(web, "/assets/index-3f9a1c.js", None)
    assert "content-encoding" not in headers and body == SCRIPT.encode()
    for form in ("br", "gz"):
        assert web.get(f"/assets/index-3f9a1c.js.{form}").status_code == 404


def test_the_files_only_the_server_reads_are_never_sent(make_client: Callable[..., TestClient], dist: Path) -> None:
    """The page's template and the frames the pages are made with are sent as those pages, not by their own names."""
    (dist / "frames.json").write_text(json.dumps({"frames": FRAMES}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist)
    for name in ("/index.html", "/frames.json"):
        assert web.get(name).status_code == 404, name


PAGE_WITH_HEAD = (
    '<!doctype html><html><head><meta charset="UTF-8" />\n    <meta\n      name="description"\n      content="The '
    'page\'s own."\n    />\n    <title>idtrack</title></head><body><div id="root"></div>'
    + "<p>x</p>" * 80
    + "</body></html>"
)
META = (
    '<title>{title}</title><meta name="description" content="{title}, described.">'
    '<link rel="canonical" href="%ORIGIN%%PATH%"><meta property="og:url" content="%ORIGIN%%PATH%">'
)


@pytest.mark.parametrize(
    ("path", "title", "canonical"),
    [("/legal", "Legal notice", "/legal"), ("/legal/de/", "Impressum", "/legal/de"),
     ("/organisms/pig", "A graph", "/organisms/sus_scrofa"),
     ("/organisms/SUS_SCROFA/", "A graph", "/organisms/sus_scrofa"),
     ("/organisms/pig/genes/ENSSSCG00000029247.2/", "A gene", "/organisms/sus_scrofa/genes/ENSSSCG00000029247.2")],
)  # fmt: skip
def test_a_frame_brings_its_title_description_and_canonical_address(
    make_client: Callable[..., TestClient], dist: Path, path: str, title: str, canonical: str
) -> None:
    """A frame's title and description take the page's place; the site's address (``public_url``) and the page's
    canonical path (a graph's and a gene's page by the graph's production name, whatever name the address used) are
    written into its tags."""
    (dist / "index.html").write_text(PAGE_WITH_HEAD, encoding="utf-8")
    frames = {name: {"html": "<main></main>", "head": "", "meta": META.format(title=title)} for name in FRAMES}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist, public_url="https://idtrack.example")
    page = web.get(path).text
    # A graph's page has its own title, from the graph the server holds; any other page its frame's.
    title = "Sus scrofa · IDTrack" if path.lower().startswith("/organisms/") and "/genes/" not in path else title
    assert page.count("<title>") == 1 and f"<title>{title}</title>" in page
    assert page.count('name="description"') == 1 and "The page's own." not in page
    assert f'<link rel="canonical" href="https://idtrack.example{canonical}">' in page
    assert f'<meta property="og:url" content="https://idtrack.example{canonical}">' in page


@pytest.mark.parametrize(
    ("settings", "drawn"),
    [({}, "none, none"), ({"https_route": "behind_proxy"}, "behind_proxy, none"),
     ({"https_route": "lets_encrypt", "analytics_id": "G-ABC123"}, "lets_encrypt, counting ABC123 G-ABC123")],
)  # fmt: skip
def test_the_privacy_page_is_drawn_for_the_servers_own_settings(
    make_client: Callable[..., TestClient], dist: Path, settings: dict[str, str], drawn: str
) -> None:
    """The build draws the privacy page's frame for each way of serving https and with or without counting visits; the
    server sends the one of its settings (else the frame without variants), its measurement id written in."""
    (dist / "index.html").write_text(PAGE_WITH_HEAD, encoding="utf-8")
    frames = {"privacy": {"html": "<main>the default</main>", "head": "", "meta": ""}}
    for route in ("lets_encrypt", "behind_proxy", "none"):
        for counting in ("counting", "none"):
            text = f"{route}, {counting}" + (" IDTRACKSTREAM G-IDTRACKSTREAM" if counting == "counting" else "")
            frames[f"privacy@{route}@{counting}"] = {"html": f"<main>{text}</main>", "head": "", "meta": ""}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist, **settings)
    assert f"<main>{drawn}</main>" in web.get("/privacy").text
    # A build without variants: the page's one frame.
    (dist / "frames.json").write_text(json.dumps({"frames": {"privacy": frames["privacy"]}}), encoding="utf-8")
    assert (
        "<main>the default</main>" in make_client(rate_per_minute=0, static_dir=dist, **settings).get("/privacy").text
    )


def test_robots_and_the_sitemap(make_client: Callable[..., TestClient], dist: Path) -> None:
    """``/robots.txt`` allows every page and names the sitemap; ``/sitemap.xml`` lists the build's pages and each
    graph's page, by the site's address; both are cached for an hour and revalidated by their tags."""
    pages = ["/", "/batch", "/legal", "/legal/de"]
    (dist / "frames.json").write_text(json.dumps({"frames": {}, "pages": pages}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist, public_url="https://idtrack.example")
    robots = web.get("/robots.txt")
    assert robots.headers["content-type"] == "text/plain; charset=utf-8"
    assert "User-agent: *\nAllow: /\n" in robots.text
    assert robots.text.endswith("Sitemap: https://idtrack.example/sitemap.xml\n")
    sitemap = web.get("/sitemap.xml")
    assert sitemap.headers["content-type"] == "application/xml"
    assert sitemap.headers["cache-control"] == "public, max-age=3600"
    locs = re.findall(r"<loc>(.*?)</loc>", sitemap.text)
    assert locs == [*(f"https://idtrack.example{p}" for p in pages), "https://idtrack.example/organisms/sus_scrofa"]
    assert sitemap.text.startswith('<?xml version="1.0" encoding="UTF-8"?>')
    again = web.get("/sitemap.xml", headers={"If-None-Match": sitemap.headers["etag"]})
    assert again.status_code == 304


def test_the_files_beside_the_page_go_with_their_types(make_client: Callable[..., TestClient], dist: Path) -> None:
    """security.txt (under ``.well-known``, the one hidden folder served), the web manifest and the icons."""
    (dist / ".well-known").mkdir()
    (dist / ".well-known" / "security.txt").write_text("Contact: https://example.org\n", encoding="utf-8")
    (dist / "site.webmanifest").write_text('{"name": "IDTrack"}', encoding="utf-8")
    (dist / "apple-touch-icon.png").write_bytes(b"\x89PNG\r\n\x1a\n" + bytes(64))
    web = make_client(rate_per_minute=0, static_dir=dist)
    assert web.get("/.well-known/security.txt").headers["content-type"] == "text/plain; charset=utf-8"
    assert web.get("/site.webmanifest").headers["content-type"] == "application/manifest+json"
    assert web.get("/apple-touch-icon.png").headers["content-type"] == "image/png"
    assert web.get("/.hidden/security.txt").status_code == 404
    assert "Canonical" not in web.get("/.well-known/security.txt").text
    # Where the server knows its public address, the file names its canonical address there (RFC 9116, 2.5.2).
    public = make_client(rate_per_minute=0, static_dir=dist, public_url="https://idtrack.example")
    stated = public.get("/.well-known/security.txt")
    assert stated.headers["content-type"] == "text/plain; charset=utf-8"
    assert stated.text == "Contact: https://example.org\nCanonical: https://idtrack.example/.well-known/security.txt\n"


def test_the_routes_are_the_pages_routes() -> None:
    """The server's routes of the page are the rows of the page's own table (``web/src/lib/pages.ts``, and
    ``web/src/docs/order.ts`` for the documentation), each with the frame of its page's name: a page added there and not
    here fails here."""
    source = Path(__file__).parents[2] / "web/src"
    pages: dict[str, str] = {}
    for table, some in (("lib/pages.ts", {"/", "/convert", "/legal/de"}), ("docs/order.ts", {"/docs", "/docs/api"})):
        rows = re.findall(r'\bpage: "([a-z-]+)",\s+path: "([^"]+)"', (source / table).read_text(encoding="utf-8"))
        assert some <= {path for _, path in rows}, f"the rows of {table} are read"
        pages.update({path: page for page, path in rows})
    # An organism's and a gene's page have the address of what they are of, asked below.
    assert pages.pop("/organisms/:organism") == "organism"
    assert pages.pop("/organisms/:organism/genes/:gene") == "gene"
    for path, name in pages.items():
        assert PAGE_ROUTES.match(path) and PAGE_ROUTES.match(path.rstrip("/") + "/"), path
        assert frame_of(path) == name, path
    assert frame_of("/organisms/sus_scrofa") == "organism"
    assert frame_of("/organisms/sus_scrofa/genes/ENSSSCG00000029247.2") == "gene"
    assert PAGE_ROUTES.match("/organisms/sus_scrofa/genes/ENSSSCG00000029247")
    # An address that asks a question is drawn in its answer's frame.
    assert frame_of("/convert", asked={"id", "organism"}) == "answer"
    assert frame_of("/names", asked={"name"}) == "names-answer"
    assert frame_of("/names", asked={"organism"}) == "names"
    assert frame_of("/batch", asked={"list", "organism"}) == "batch-list"
    for path in (
        "/legal/fr",
        "/licences/de",
        "/nothing",
        "/organisms/a/b",
        "/organisms/a/genes",
        "/organisms/a/genes/b/c",
    ):
        assert not PAGE_ROUTES.match(path), path


def test_an_answers_conversion_goes_with_its_page(web: TestClient) -> None:
    """An answer's page names its conversion before its first script, which asks it: the API's address exactly as the
    page's code asks it (``web/tests/fixtures/early_conversions.json``, which ``web/tests/links.test.ts`` holds the page
    to); none where the page asks nothing, nor on any other page."""
    listed = json.loads((Path(__file__).parents[2] / "web/tests/fixtures/early_conversions.json").read_text("utf-8"))
    for item in listed["answers"]:
        params = dict(parse_qsl(item["query"], keep_blank_values=True))
        assert early_conversion(listed["organism"], listed["last_release"], params) == item["request"], item
        response = web.get(f"/convert?organism=pig&{item['query']}", headers={"Accept": "text/html"})
        assert early(response.text) == item["request"], item
    assert early(web.get("/convert?organism=pig", headers={"Accept": "text/html"}).text) is None
    assert early(web.get("/convert?id=TP53&organism=nowhere", headers={"Accept": "text/html"}).text) is None
    assert early_conversion("sus_scrofa", 116, {"id": "TP53"}, frozenset({"id"})) is None  # read otherwise: not sent
    # A year or a switch that is neither true nor false: the page asks nothing, and so does the server's word.
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "from": "2012"}) is None
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "to": "2009"}) is None
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "inference": "maybe"}) is None
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "inference": "true", "from": "60"}) is not None
    # The release read may be a range of releases or `infer`, as the page sends it; any other text asks nothing.
    ranged = early_conversion("sus_scrofa", 116, {"id": "TP53", "from": "74 - 75", "inference": "false"})
    assert ranged == (
        "/api/v1/organisms/sus_scrofa/convert?identifier=TP53&from_release=74-75&to_release=116&explain=true&inference=false"
    )
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "from": "infer"}) is not None
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "from": "74-"}) is None
    assert early_conversion("sus_scrofa", 116, {"id": "TP53", "to": "74-75"}) is None


class _Tags(HTMLParser):
    """The elements of a page as a browser reads them, their attributes' names, and the addresses its script asks."""

    def __init__(self, text: str) -> None:
        super().__init__()
        self.read: list[tuple[str, tuple[str, ...]]] = []
        self.asked: list[str | None] = []
        self.feed(text)
        self.close()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.read.append((tag, tuple(name for name, _ in attrs)))
        if tag == "meta" and dict(attrs).get("name") == EARLY_NAME:
            self.asked.append(dict(attrs)["content"])


@pytest.mark.parametrize(
    "typed",
    [
        "</script><script>alert(1)</script>", '"><img src=x onerror=alert(1)>', "' onload='alert(1)", "<!--", "-->",
        "\u2028\u2029", "&quot;&lt;", "\0early\0", "]]>", "TP53\r\nLink: </x>; rel=preload",
    ],
)  # fmt: skip
def test_what_an_address_asks_for_is_text_in_its_page(web: TestClient, typed: str) -> None:
    """Whatever a visitor's address holds, its page has the elements and the policy of any other answer's page."""
    browser = {"Accept": "text/html"}
    plain = web.get("/convert", params={"organism": "pig", "id": "TP53"}, headers=browser)
    page = web.get("/convert", params={"organism": "pig", "id": typed}, headers=browser)
    assert page.status_code == 200
    assert page.headers["content-security-policy"] == plain.headers["content-security-policy"]
    assert page.headers.keys() == plain.headers.keys()
    read = _Tags(page.text)
    assert read.read == _Tags(plain.text).read
    own = [address for address in read.asked if "/convert?" in str(address)]
    assert len(own) == 1
    assert dict(parse_qsl(urlsplit(str(own[0])).query))["identifier"] == typed


def test_a_page_holds_what_its_own_address_asks_alone(web: TestClient) -> None:
    """The page kept for the next visitor has its places open: no visitor's address is in another's page."""
    browser = {"Accept": "text/html"}
    asked = ["FIRST1", "SECOND2", "FIRST1"]
    pages = [web.get("/convert", params={"organism": "pig", "id": name}, headers=browser) for name in asked]
    for name, page in zip(asked, pages, strict=True):
        assert name in page.text
        assert ({"FIRST1", "SECOND2"} - {name}).pop() not in page.text
        assert page.headers["cache-control"] == "no-cache"
    assert pages[0].headers["etag"] == pages[2].headers["etag"] != pages[1].headers["etag"]
    other = browser | {"If-None-Match": pages[0].headers["etag"]}
    assert web.get("/convert", params={"organism": "pig", "id": "SECOND2"}, headers=other).status_code == 200


def test_an_address_of_an_odd_form_is_a_page_as_the_page_reads_it(web: TestClient) -> None:
    """The server and the page read an address alike (percent-decoded once, at most one trailing slash): each address
    of the list both read (``web/tests/fixtures/page_paths.json``; ``web/tests/site.test.ts`` holds the page to it) is
    answered 200 exactly where it is a page, 404 elsewhere."""
    listed = json.loads((Path(__file__).parents[2] / "web/tests/fixtures/page_paths.json").read_text(encoding="utf-8"))
    browser = {"Accept": "text/html"}
    for item in listed["paths"]:
        response = web.get("http://testserver" + item["path"], headers=browser)
        assert response.status_code == (200 if item["page"] else 404), item


def test_a_sections_word_leads_to_its_first_page(web: TestClient) -> None:
    """The word of a section of the masthead that is no page's address leads where the word does, its question kept."""
    source = (Path(__file__).parents[2] / "web/src/lib/pages.ts").read_text(encoding="utf-8")
    firsts: dict[str, str] = {}
    for path, section in re.findall(r'\bpath: "([^"]+)"(?:(?!\bpath: )[\s\S])*?\bsection: "([a-z]+)"', source):
        firsts.setdefault(f"/{section}", path)
    del firsts["/site"]
    assert {word: path for word, path in firsts.items() if not PAGE_ROUTES.match(word)} == SECTION_PAGES
    for word, path in SECTION_PAGES.items():
        for asked, led in ((word, path), (f"{word}/?organism=pig", f"{path}?organism=pig")):
            answer = web.get(asked, follow_redirects=False)
            assert (answer.status_code, answer.headers["location"]) == (308, led)


@pytest.mark.parametrize(
    ("asked", "led"),
    [
        ("/convert?identifier=HBB&from_release=48&to_database=a%20b", "/convert?id=HBB&from=48&db=a%20b"),
        ("/convert/?organism=pig&identifier=A%26B&to_release=80", "/convert?organism=pig&id=A%26B&to=80"),
        ("/convert?id=TP53&from_database=RefSeq+mRNA&q=1", "/convert?id=TP53&from_db=RefSeq+mRNA&q=1"),
        ("/batch?from_release=74-75&inference=false", "/batch?from=74-75&inference=false"),
    ],
)  # fmt: skip
def test_a_page_takes_the_names_of_the_api(web: TestClient, asked: str, led: str) -> None:
    """An address of a page that names an argument as the API does leads to the page's own, its values untouched."""
    answer = web.get(asked, headers={"Accept": "text/html"}, follow_redirects=False)
    assert (answer.status_code, answer.headers["location"]) == (308, led)
    assert web.get(led, headers={"Accept": "text/html"}, follow_redirects=False).status_code == 200


def test_a_page_reads_its_own_name_where_an_address_gives_both(web: TestClient) -> None:
    """Nothing is led in a circle: an argument given under both names, and a name no page takes, stay as they are."""
    for path in ("/convert?id=TP53&identifier=HBB", "/names?identifier=TP53", "/batch?identifiers=TP53"):
        assert web.get(path, headers={"Accept": "text/html"}, follow_redirects=False).status_code == 200


def test_the_short_names_are_those_the_page_reads() -> None:
    """Each short name of a conversion is one that the frontend reads (``web/src/lib/convertParameters.ts``)."""
    source = (Path(__file__).parents[2] / "web/src/lib/convertParameters.ts").read_text(encoding="utf-8")
    read = set(re.findall(r'search\.get\("([a-z_]+)"\)', source))
    assert set(PAGE_NAMES) - {"ids"} <= read


def test_a_wrong_address_asked_by_a_browser_is_the_page_that_says_so(web: TestClient) -> None:
    """The page's template is no address, and an address that names no file is the 404 page wherever a browser asks
    for HTML, a dot in it or not; a program (no `text/html` in `Accept`) gets the JSON error."""
    browser = {"Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"}
    for path in ("/index.html", "/ENSG00000141510.20", "/privacy.html", "/organisms/homo_sapiens.x", "/wp-login.php"):
        response = web.get(path, headers=browser)
        assert (response.status_code, response.headers["content-type"]) == (404, "text/html; charset=utf-8"), path
    for path in ("/ENSG00000141510.20", "/index.html"):
        response = web.get(path, headers={"Accept": "*/*"})
        assert response.status_code == 404 and response.json()["error"]["code"] == "not_found", path
    assert web.get("/assets/nothing.js", headers=browser).status_code == 404
    assert web.get("/", headers=browser).status_code == 200


def test_the_frame_holds_what_only_the_server_knows(make_client: Callable[..., TestClient], dist: Path) -> None:
    """The documentation's address the server is set to, in place of the build's; a graph's own title and
    description on its page; German on the German pages (not on a 404 page whose address ends so)."""
    (dist / "index.html").write_text(
        '<!doctype html><html lang="en"><head><title>IDTrack</title></head><body><div id="root"></div>'
        + "<p>x</p>" * 80
        + "</body></html>",
        encoding="utf-8",
    )
    meta = (
        '<title>Explore · IDTrack</title><meta name="description" content="One graph.">'
        '<meta property="og:title" content="Explore · IDTrack"><meta property="og:description" content="One graph.">'
    )
    markup = f'<header><a href="{BUILD_DOCS_URL}">Docs</a></header><main></main>'
    frames = {name: {"html": markup, "head": "", "meta": meta} for name in FRAMES}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist, docs_url="https://docs.example.org/")
    page = web.get("/legal").text
    assert '<a href="https://docs.example.org/">Docs</a>' in page and BUILD_DOCS_URL not in page
    assert '<html lang="en"' in page
    organism = web.get("/organisms/pig").text
    assert "<title>Sus scrofa · IDTrack</title>" in organism
    assert '<meta property="og:title" content="Sus scrofa · IDTrack">' in organism
    assert "Explore · IDTrack" not in organism and "One graph." not in organism
    assert re.search(
        r'name="description" content="The Sus scrofa graph of IDTrack: Ensembl releases \d+ to 116', organism
    )
    for path in ("/legal/de", "/privacy/de/"):
        assert '<html lang="de"' in web.get(path).text, path
    missing = web.get("/nothing/de")
    assert missing.status_code == 404 and '<html lang="en"' in missing.text


def test_a_frame_writes_requests_for_the_address_it_was_asked_at(
    make_client: Callable[..., TestClient], dist: Path
) -> None:
    """The code of a page as sent, before any script has run, asks the server that sent it."""
    (dist / "index.html").write_text(
        '<!doctype html><html lang="en"><head><title>IDTrack</title></head><body><div id="root"></div></body></html>',
        encoding="utf-8",
    )
    frames = {name: {"html": f"<pre>curl {ORIGIN_SLOT}/api/v1</pre>", "head": ""} for name in FRAMES}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    page = make_client(rate_per_minute=0, static_dir=dist).get("/docs/api").text
    assert "<pre>curl http://testserver/api/v1</pre>" in page and ORIGIN_SLOT not in page


def test_the_frame_of_an_address_that_is_no_page_quotes_it(make_client: Callable[..., TestClient], dist: Path) -> None:
    """The page of an address that is no page quotes the address before any script has run: the server writes it,
    escaped, where the build's frame holds its slot."""
    (dist / "index.html").write_text(
        '<!doctype html><html lang="en"><head><title>IDTrack</title></head><body><div id="root"></div>'
        + "<p>x</p>" * 80
        + "</body></html>",
        encoding="utf-8",
    )
    frames = {name: {"html": f"<main><p>The address {PATH_SLOT} ends here.</p></main>", "head": ""} for name in FRAMES}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist)
    missing = web.get("/nothing-here")
    assert missing.status_code == 404 and "<p>The address /nothing-here ends here.</p>" in missing.text
    assert PATH_SLOT not in missing.text
    escaped = web.get("/a%3Cb%3E")
    assert "<p>The address /a&lt;b&gt; ends here.</p>" in escaped.text and "<b>" not in escaped.text
    # Its query too, as the visitor reads it; the page of a route is quoted nowhere.
    asked = web.get("/a%20b/?x=1&name=gr%C3%B6%C3%9Fe")
    assert asked.status_code == 404 and "<p>The address /a b/?x=1&amp;name=größe ends here.</p>" in asked.text


def test_the_frame_of_an_answer_names_what_was_asked(make_client: Callable[..., TestClient], dist: Path) -> None:
    """The identifier of an answer's address stands in its frame before any script has run, escaped; what is kept of the
    page is what every answer's page has."""
    index = INDEX.replace("<body>", '<body><div id="root"></div>')
    (dist / "index.html").write_text(index, encoding="utf-8")
    frames = {name: {"html": f"<main><bdi>{ASKED_SLOT}</bdi></main>", "head": ""} for name in FRAMES}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist)
    for asked, shown in (
        ("TP53", "TP53"),
        ("%3Cb%3E%22", "&lt;b&gt;&quot;"),
        ("%25PATH%25", "%PATH%"),
        ("HLA-DRB1+", "HLA-DRB1 "),
    ):
        address = f"/convert?organism=pig&id={asked}"
        status, headers, packed = raw_get(web, address, "gzip")
        page = gzip.decompress(packed).decode()
        assert status == 200 and f"<bdi>{shown}</bdi>" in page, asked
        assert raw_get(web, address, None)[2].decode() == page
        assert raw_get(web, address, "gzip", **{"If-None-Match": headers["etag"]})[0] == 304
    served = web.app.guard.app.state.frontend  # type: ignore[attr-defined]
    assert len(served._pages_kept) == 1  # noqa: SLF001
    assert f"<bdi>{ASKED_SLOT}</bdi>" in web.get("/nothing").text  # no other page asks for one


def test_a_form_asked_before_the_code_runs_keeps_the_organism(
    make_client: Callable[..., TestClient], dist: Path
) -> None:
    """The organism of the address stands in the frame's form, escaped, since a browser that sends the form drops the
    address's own query; an address that names none sends no field, and a page without such a form is kept once."""
    (dist / "index.html").write_text(INDEX.replace("<body>", '<body><div id="root"></div>'), encoding="utf-8")
    form = f'<form><input type="hidden" name="organism" value="{ORGANISM_SLOT}"/><input name="id"/></form>'
    frames = {name: {"html": form if name == "convert" else "<h1>A page</h1>", "head": ""} for name in FRAMES}
    (dist / "frames.json").write_text(json.dumps({"frames": frames}), encoding="utf-8")
    web = make_client(rate_per_minute=0, static_dir=dist)
    page = web.get("/convert?organism=pig").text
    assert '<form><input type="hidden" name="organism" value="pig"/><input name="id"/></form>' in page
    assert 'value="&quot;&gt;&lt;b&gt;"' in web.get("/convert?organism=%22%3E%3Cb%3E").text
    for address in ("/convert", "/convert?organism="):
        assert '<form><input name="id"/></form>' in web.get(address).text
    served = web.app.guard.app.state.frontend  # type: ignore[attr-defined]
    held = len(served._pages_kept)  # noqa: SLF001
    assert web.get("/batch").text == web.get("/batch?organism=pig").text
    assert len(served._pages_kept) == held + 1  # noqa: SLF001


def test_an_address_is_quoted_as_the_page_quotes_it() -> None:
    """Path and query with their escapes read back where the whole reads as UTF-8, else as sent (the page's
    ``decodeURIComponent``)."""
    assert quoted_address(b"/gr%C3%B6%C3%9Fe", b"") == "/größe"
    assert quoted_address(b"/a", b"x=1&y=%3Cz%3E") == "/a?x=1&y=<z>"
    assert quoted_address(b"/a+b", b"q=a+b") == "/a+b?q=a+b"
    # An escape that is no UTF-8, or a bare percent sign: the address as it was sent.
    assert quoted_address(b"/%FF", b"") == "/%FF"
    assert quoted_address(b"/50%", b"a=%20") == "/50%?a=%20"
