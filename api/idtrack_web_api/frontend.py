"""The built frontend as the server sends it: compressed where the client accepts it, with caching headers.

The page's text files (HTML, JavaScript, CSS, SVG, JSON, source maps, ...) are sent compressed to a client whose
``Accept-Encoding`` takes it: in Brotli's form (``br``, 10 to 15 % smaller) or in gzip's. The build writes both beside a
file (``<file>.br``, ``<file>.gz``: its ``scripts/compress.ts``); they are read when the server starts, before the
workers are forked, so that they share them, and a file without them is compressed with gzip then. Files that are
compressed already (fonts in WOFF2, images) are sent as they are, and a compressed form is not sent by its own name.
Every answer that could be compressed carries ``Vary: Accept-Encoding``. The files Vite names by their content's hash
(under ``assets/``) never change under their name: they are cached for a year as ``immutable``; every other file
(``index.html`` above all, which names the hashed files of the current build) is ``no-cache``, so the browser asks
again each time and gets ``304 Not Modified`` while it is unchanged (``If-None-Match`` compared weakly, as RFC 9110
asks, so a tag a proxy weakened still matches). A file's tag is of its content, so that a server started again over the
same build answers ``304`` to what a browser holds. A file changed on disk after the start is sent from disk,
uncompressed, until the server restarts; a hashed file of the build the server started with that is no longer on disk
(a new build put in place under a running server) is still sent, from memory, so that a page opened before keeps
loading its lazy parts. The page's Content-Security-Policy names its inline scripts and its inline style sheet by
their hashes (:py:func:`idtrack_web_api.guard.page_policy`), read from the ``index.html`` that is sent (again whenever
the file on disk changes), so that the policy always fits the page it comes with; a path that is not a route of the page
(:py:data:`PAGE_ROUTES`) is answered with the page and ``404``, and so is a path that names no file of the build where
the request asks for HTML (a browser's ``Accept`` names ``text/html``: a person who typed a wrong address with a dot in
it, ``/ENSG00000141510.20``, sees the page that says so), and the names of the files only the server reads, the page's
template (``/index.html``) and its frames. Only the build's own files are sent: no hidden file (a name that begins with
``.``, but ``.well-known``) and nothing outside the build's folder, even through a link.

The page is sent with the answers every view needs first written into it (:py:data:`PRELOAD_ID`: ``/organisms``,
``/version``, ``/releases``, ``/limits``, each its text exactly as the API sends it), so that its first drawing waits
for no request of the API. An answer too large to be sent with every page (``/vocabulary``) is served at an address
made of its content as well (``/assets/vocabulary-<digest>.json``: *apart*), cached as the build's hashed files are: the
page names that address and fetches it beside its code, once for as long as the answer stays the same. What a page will
ask before its code has come, that answer and an answer's own conversion (:py:func:`early_conversion`), stands in its
head (:py:data:`EARLY_NAME`): the page's first script asks it and its code takes the answer up, so that each is asked
once in every browser (Safari's engine gives a page nothing that a ``preload`` brought it, and asks again). The page's
``ETag`` is that of the page as sent (file, answers and frame), so a new build or a server with other graphs is a new
tag.

Each address gets the page with its **frame** (:py:data:`FRAMES_FILE`, written by the build's ``scripts/prerender.ts``):
the masthead and the page's head as HTML inside the page's root, drawn before any code has arrived, in its head the
links that fetch that page's own code beside the entry (:py:func:`frame_of` picks it by the address, as the page's
routes do), and the page's own title, description, canonical address and the cards of its link (Open Graph, Twitter),
into which the server writes the site's address (``public_url``, else the request's) and the page's canonical path.
The server also writes into the frame what only it knows: the address of IDTrack's documentation it is set to
(``docs_url``, in place of the build's default, so that a link drawn before any code runs follows the setting too), a
graph's own title and description on its page (``/organisms/<name>``, from the graph the server holds), the page's
language on the document (``<html lang="de">`` for a page at ``/<page>/de``), and on the privacy page what it says of
itself: the build draws that page once for each way of serving https and with or without counting visits
(:py:data:`FRAME_VARIANT`), and the server sends the one of its own settings, its measurement id written in for the
build's stand-in (:py:data:`STREAM_SLOT`); on the page of an address that is no page, the address itself, where the
frame quotes it (:py:data:`PATH_SLOT`); on an answer's page, the identifier asked for (:py:data:`ASKED_SLOT`), so that
what was asked stands before any code has run; and in a form that asks before then, the organism its address names
(:py:data:`ORGANISM_SLOT`). The app replaces the frame when it first renders. A build without the
file is sent without frames.

The build also lists its pages (``pages`` of :py:data:`FRAMES_FILE`, from the page's routes), from which the server
makes ``/sitemap.xml`` with each graph's page added, and what its pages ask of the API before a visitor chose anything
(``asked``), which the server holds from its start (:py:meth:`Frontend.asked`); ``/robots.txt`` allows every page and
names the sitemap (:py:func:`robots_txt`, :py:func:`sitemap_xml`).
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import html
import json
import mimetypes
import re
import struct
import zlib
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, NamedTuple
from urllib.parse import quote, quote_plus, unquote_plus, unquote_to_bytes

from starlette.responses import FileResponse, RedirectResponse, Response

from idtrack_web_api.adapter import release_dates
from idtrack_web_api.contract import ENDPOINT_ERRORS
from idtrack_web_api.guard import names_tag, page_policy

if TYPE_CHECKING:
    import os
    from collections.abc import Collection, Mapping

    from starlette.datastructures import Headers

#: The suffixes of the files sent compressed (text; WOFF2 and images are compressed already).
COMPRESSED_SUFFIXES = frozenset(
    {".html", ".js", ".mjs", ".css", ".svg", ".json", ".map", ".txt", ".xml", ".webmanifest", ".ico"}
)
#: What the build's compressed forms of a file are named by, after its name, the preferred first.
PACKED_SUFFIXES = (".br", ".gz")
#: Smaller files are sent as they are (compression would save less than its header costs).
MIN_COMPRESSED_BYTES = 512
#: The folder of the files the build names by their content's hash.
HASHED_FOLDER = "assets"
IMMUTABLE = "public, max-age=31536000, immutable"
#: The API's endpoints as the addresses of its reference name them (``web/src/lib/api/places.ts``, ``slugOf``).
_ENDPOINTS = tuple(name.replace("_", "-") for name in ENDPOINT_ERRORS)
#: The routes of the page (``web/src/lib/pages.ts``: each page, with or without a trailing slash, one graph's page
#: ``/organisms/<name>``, one gene id's page in it ``/organisms/<name>/genes/<gene id>`` and one endpoint's page of the
#: API's reference): any other path without a file extension is answered with the page and ``404``.
PAGE_ROUTES = re.compile(
    r"^/(convert|batch|join|names|organisms|docs|about|legal|privacy|licences|accessibility)?/?$"
    r"|^/docs/(answers|lists|graph|limits|api|codes|glossary)/?$"
    rf"|^/docs/api/fields/?$|^/docs/api/reference(/({'|'.join(_ENDPOINTS)}))?/?$"
    r"|^/(legal|privacy|accessibility)/de/?$|^/organisms/[^/]+/?$|^/organisms/[^/]+/genes/[^/]+/?$"
)
#: A section of the masthead whose word is no page's address, and the page the word leads to (``web/src/lib/pages.ts``).
SECTION_PAGES = {"/explore": "/names"}
#: The short names of a conversion's arguments in the addresses of the site's pages, and the API's names of the same.
PAGE_NAMES: dict[str, str] = {
    "id": "identifier",
    "ids": "identifiers",
    "from": "from_release",
    "to": "to_release",
    "db": "to_database",
    "from_db": "from_database",
}
#: The pages whose address asks for a conversion, and the arguments each reads there.
_ASKING_PAGES = {"/convert": ("id", "from", "to", "db", "from_db"), "/batch": ("from", "to", "db", "from_db")}
#: The pages in German: those at ``/<page>/de`` (``web/src/lib/pages.ts``).
GERMAN_PAGE = re.compile(r"^/[a-z]+/de/?$")
#: The build's own default address of IDTrack's documentation, which the server replaces by its setting.
BUILD_DOCS_URL = "https://idtrack.readthedocs.io/en/stable/"
_INLINE_SCRIPT = re.compile(rb"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.DOTALL | re.IGNORECASE)
_INLINE_STYLE = re.compile(rb"<style[^>]*>(.*?)</style>", re.DOTALL | re.IGNORECASE)
#: The page's own title and description, replaced by a frame's.
_TITLE = re.compile(rb"\s*<title>.*?</title>", re.DOTALL)
_DESCRIPTION = re.compile(rb'\s*<meta\s+name="description"[^>]*>', re.DOTALL)
#: The document's language as the page's file declares it.
_LANGUAGE = re.compile(rb"<html\s+lang=\"[^\"]*\"")
#: A frame's own title and description in its ``meta`` (each also its link cards').
_FRAME_TITLE = re.compile(r"<title>(.*?)</title>", re.DOTALL)
_FRAME_DESCRIPTION = re.compile(r'<meta name="description" content="([^"]*)">')
#: The most forms of the page kept in memory (each frame by the site's address, a graph's card and the language): the
#: least recently sent is dropped first, so that a page asked for keeps its place whatever else is asked.
PAGES_HELD = 128
#: The places a kept page leaves open for the words of one request: its canonical path, the path its frame quotes, the
#: identifier asked for, the organism named and the address of its conversion. A null byte stands in no page, address or
#: identifier that reaches one.
_CANONICAL, _QUOTED, _ASKED, _NAMED = b"\0canonical\0", b"\0quoted\0", b"\0asked\0", b"\0named\0"
_EARLY = b"\0early\0"
_OPEN = re.compile(b"(" + b"|".join((_CANONICAL, _QUOTED, _ASKED, _NAMED, _EARLY)) + b")")
#: The ten bytes a gzip stream begins with (no name, no time).
_GZIP_HEAD = b"\x1f\x8b\x08\0\0\0\0\0\x02\xff"
REVALIDATE = "no-cache"
#: The id of the page's block of the answers written into it (``<script type="application/json" id=...>``): a JSON
#: object of each answer's path (``/api/v1/organisms``) and its text as the API sends it, or ``{"at": <address>}`` for
#: one served at an address of its content.
PRELOAD_ID = "idtrack-preload"
#: The name of the tags that give what the page asks before its code has come (``web/index.html`` asks them).
EARLY_NAME = "idtrack-early"
#: The build's frames of the pages: ``{"frames": {name: {"html": ..., "head": ...}}, "pages": [...], "asked": [...]}``.
FRAMES_FILE = "frames.json"
_ROOT = b'<div id="root"></div>'
#: The frame of each page's path (``web/src/lib/pages.ts``; the Convert page's is "answer" when the address holds an
#: identifier, Names' "names-answer" when it holds a name, the lists' "batch-list" when it holds a list:
#: :py:func:`frame_of`); any other path gets the frame "none" (the masthead alone).
_FRAME_OF_PATH = {
    "": "home",
    "convert": "convert",
    "batch": "batch",
    "join": "join",
    "names": "names",
    "organisms": "organisms",
    "docs": "docs",
    "docs/answers": "docs-answers",
    "docs/lists": "docs-lists",
    "docs/graph": "docs-graph",
    "docs/limits": "docs-limits",
    "docs/api": "api",
    "docs/api/reference": "api-reference",
    "docs/api/fields": "api-fields",
    **{f"docs/api/reference/{endpoint}": f"endpoint-{endpoint}" for endpoint in _ENDPOINTS},
    "docs/codes": "docs-codes",
    "docs/glossary": "docs-glossary",
    "about": "about",
    "legal": "legal",
    "legal/de": "legal-de",
    "privacy": "privacy",
    "privacy/de": "privacy-de",
    "licences": "licences",
    "accessibility": "accessibility",
    "accessibility/de": "accessibility-de",
}
#: The name of a frame drawn for the server's own settings (``web/src/prerender.tsx``): the page's frame, how visitors
#: reach the server over https (``none`` where not stated) and whether it counts visits; a frame without such variants
#: is sent as it is.
FRAME_VARIANT = "{frame}@{route}@{counting}"
#: The stand-in for a measurement id's stream (the id without ``G-``) in a counting frame, which the server replaces.
STREAM_SLOT = "IDTRACKSTREAM"
#: The places in a frame the server fills: the site's address, in its ``meta`` and where its markup writes a request of
#: the API; and the page's canonical path, which is also where the markup quotes the address asked for (the page of an
#: address that is no page: :py:func:`quoted_address`).
ORIGIN_SLOT = "%ORIGIN%"
PATH_SLOT = "%PATH%"
#: The place in an answer's frame where the identifier asked for stands.
ASKED_SLOT = "%ASKED%"
#: The organism the address names, in the field that sends it with a form asked before the page's code runs (a browser
#: puts the form's fields in the place of the address's query); the field is left out where the address names none.
ORGANISM_SLOT = "%ORGANISM%"
_ORGANISM_FIELD = re.compile(rf'<input[^>]*value="{ORGANISM_SLOT}"[^>]*>')
#: A percent sign that starts no escape: an address holding one is quoted as it was sent, as the page quotes it.
_BARE_PERCENT = re.compile(r"%(?![0-9A-Fa-f]{2})")
#: How long a client may keep ``/robots.txt`` and ``/sitemap.xml`` before it asks again (they change with a new build
#: or another set of graphs).
SITE_TEXT_CACHE = "public, max-age=3600"


#: The parameters of an answer's address the page reads (``web/src/lib/convertParameters.ts`` ``readParameters``).
_ADDRESS_KEYS = ("id", "from", "to", "db", "from_db", "inference")
#: The largest release the API reads (its parameters' bound).
_RELEASE_MAX = 999_999_999
#: A range of releases as the page reads it from its address (``74-75``).
_RANGE = re.compile(r"\d+-\d+")


def in_page_names(path: str, query: str) -> str | None:
    """Return the query of a page's address that names a conversion's arguments as the API does, in the page's names.

    ``/convert?identifier=HBB&from_release=48`` asks what ``/convert?id=HBB&from=48`` asks, so that a program links to
    an answer's page with the names it sends to the API. Where an address gives an argument under both names, the page
    reads its own.

    Args:
        path: The page's path.
        query: The address's query, as it was sent.

    Returns:
        str | None: The query with the page's names, each value as it was sent; ``None`` where it holds none to change.
    """
    parts = [part.partition("=") for part in query.split("&")]
    given = {unquote_plus(name) for name, _, _ in parts}
    own = {PAGE_NAMES[name]: name for name in _ASKING_PAGES.get(path, ()) if name not in given}
    if given.isdisjoint(own):
        return None
    return "&".join(f"{own.get(unquote_plus(name), name)}{equals}{value}" for name, equals, value in parts)


def _form_encoded(value: str) -> str:
    """Return a value as a browser's ``URLSearchParams`` writes it (``*-._`` and letters and digits kept, ``+``)."""
    return quote_plus(value, safe="*").replace("~", "%7E")


def _dated_years() -> frozenset[int]:
    """Return the years in which IDTrack's table dates a release of Ensembl (``GET /api/v1/releases``)."""
    return frozenset(int(date["year"]) for date in release_dates() if date.get("year") is not None)


def early_conversion(
    organism: str, last: int, params: Mapping[str, str], repeated: frozenset[str] = frozenset()
) -> str | None:
    """Return the API's address of the conversion an answer's address asks for, exactly as the page will ask it.

    The page reads the address (``readParameters``), asks ``GET /api/v1/organisms/{organism}/convert`` with the
    query ``conversionQuery`` makes, written by its client (``queryString``: values left out where empty); the server
    writes that address into the page's head (:py:data:`EARLY_NAME`), so that the conversion starts with the document
    and the page's own request is answered by it. ``None`` where the page asks nothing (no identifier, a release that
    is no whole number (for the release read: nor a range of releases ``<first>-<last>`` nor ``infer``) or is a year of
    IDTrack's table of dates, which the page answers with the year's releases, a switch that is neither ``true`` nor
    ``false``) or reads the address otherwise (a parameter given twice). No graph holds a
    release numbered as a year, so a year is told by the table alone.

    Args:
        organism: The graph's production name (as the page resolves the address's organism).
        last: The graph's last release: the target where the address names none (``withTarget``).
        params: The address's query parameters.
        repeated: The parameters given more than once.

    Returns:
        str | None: The address.
    """
    if repeated & set(_ADDRESS_KEYS) or not params.get("id"):
        return None
    if params.get("inference") not in (None, "true", "false"):
        return None  # the page says the switch's value is none and asks nothing
    releases: dict[str, int | str | None] = {}
    for key, name in (("from", "from_release"), ("to", "to_release")):
        text = (params.get(key) or "").strip()
        compact = "".join(text.split())
        if not text:
            releases[name] = last if key == "to" else None
        elif text.isdigit() and int(text) <= _RELEASE_MAX:
            if int(text) in _dated_years():
                return None  # a year: the page offers its releases and asks nothing
            releases[name] = int(text)
        elif key == "from" and (_RANGE.fullmatch(compact) or compact == "infer"):
            releases[name] = compact  # a range of releases or `infer`, as the page sends it
        else:
            return None  # the page says the release is none and asks nothing
    query: list[tuple[str, str]] = [("identifier", params["id"])]
    query += [(name, str(value)) for name, value in releases.items() if value is not None]
    query += [
        (name, params[key]) for key, name in (("db", "to_database"), ("from_db", "from_database")) if params.get(key)
    ]
    query.append(("explain", "true"))
    query.append(("inference", "false" if params.get("inference") == "false" else "true"))
    written = "&".join(f"{_form_encoded(k)}={_form_encoded(v)}" for k, v in query)
    return f"/api/v1/organisms/{quote(organism, safe='')}/convert?{written}"


def quoted_address(raw_path: bytes, query: bytes) -> str:
    """Return the address asked for as the page of an address that is no page quotes it (``NotFound.tsx``).

    Its path and its query, never its fragment (no browser sends one), with their escapes read back where the whole
    reads as UTF-8 (``/gr%C3%B6%C3%9Fe`` is ``/größe``), else as it was sent: what the page's script quotes from the
    browser's address (``decodeURIComponent``), so the frame and the page say the same.

    Args:
        raw_path: The path as it was sent (the ASGI scope's ``raw_path``).
        query: The query as it was sent, without its ``?``.

    Returns:
        str: The address quoted.
    """
    sent = (raw_path + (b"?" + query if query else b"")).decode("latin-1")
    if _BARE_PERCENT.search(sent):
        return sent
    try:
        return unquote_to_bytes(sent).decode("utf-8")
    except UnicodeDecodeError:
        return sent


def frame_of(path: str, *, asked: Collection[str] = ()) -> str:
    """Return the name of the frame of a page's address.

    An address that asks a question is drawn in its answer's frame, whose head is the answer's: Convert with an
    identifier (``id``), a look-up with a name (``name``) and a list with the list that the browser keeps (``list``), so
    that nothing of the head moves when the answer is drawn.

    Args:
        path: The request's path.
        asked: The names of the parameters its query holds.

    Returns:
        str: The frame's name in :py:data:`FRAMES_FILE`.
    """
    trimmed = path.strip("/")
    if trimmed.startswith("organisms/") and "/" not in trimmed.removeprefix("organisms/"):
        return "organism"
    if _GENE_PAGE.match(trimmed):
        return "gene"
    name = _FRAME_OF_PATH.get(trimmed, "none")
    if name == "convert" and "id" in asked:
        return "answer"
    if name == "names" and "name" in asked:
        return "names-answer"
    if name == "batch" and "list" in asked:
        return "batch-list"
    return name


#: A gene id's page, as :py:func:`frame_of` reads its path (without its slashes at the ends).
_GENE_PAGE = re.compile(r"^organisms/[^/]+/genes/[^/]+$")

#: Media types of the build's files that Python's table does not know (a source map is JSON).
_MEDIA = {".map": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"}


def media_type(path: Path) -> str:
    """Return the media type a file of the build is sent as.

    Args:
        path: The file.

    Returns:
        str: The type (``application/octet-stream`` for an unknown one).
    """
    return _MEDIA.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"


def _hidden(parts: tuple[str, ...]) -> bool:
    return any(part.startswith(".") and part != ".well-known" for part in parts)


@dataclass(frozen=True)
class _Frames:
    """:py:data:`FRAMES_FILE` as it was read: the frames by name, the lists beside them, and the file's state then."""

    stamp: tuple[int, int] | None = None
    frames: dict[str, dict[str, str]] = field(default_factory=dict)
    pages: list[str] = field(default_factory=list)
    asked: list[str] = field(default_factory=list)


def _read_frames(path: Path, stamp: tuple[int, int]) -> _Frames:
    """Read the build's frames and its lists of addresses (none of any where the file is not the build's)."""
    try:
        read = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        read = None
    if not isinstance(read, dict):
        return _Frames(stamp)
    frames = read.get("frames")
    pages, asked = (
        [p for p in listed if isinstance(p, str) and p.startswith("/") and p.isascii()]
        if isinstance(listed, list)
        else []
        for listed in (read.get("pages"), read.get("asked"))
    )
    return _Frames(
        stamp,
        {k: v for k, v in frames.items() if isinstance(v, dict)} if isinstance(frames, dict) else {},
        pages,
        asked,
    )


class _Page(NamedTuple):
    """What the server made to be sent: its bytes, the digest that names it in its tag, and its gzip form."""

    body: bytes
    digest: str
    packed: bytes


def _deflated(part: bytes, *, last: bool) -> bytes:
    """Return a part of a gzip stream that can be joined to others: it refers to none and ends at a whole byte."""
    packing = zlib.compressobj(9, zlib.DEFLATED, -zlib.MAX_WBITS)
    return packing.compress(part) + packing.flush(zlib.Z_FINISH if last else zlib.Z_SYNC_FLUSH)


class _Template:
    """A page with its places open for the words of one request (:py:data:`_OPEN`).

    Its parts are compressed once; a request's page is those parts joined around its words, which costs a twentieth of
    compressing the page, so that the page of one visitor's address costs no more than the home.
    """

    def __init__(self, written: bytes) -> None:
        pieces = _OPEN.split(written)
        self._places = pieces[1::2]
        self._digest = _digest(written).encode()
        self._parts = [(part, _deflated(part, last=i == len(self._places))) for i, part in enumerate(pieces[::2])]

    def filled(self, words: Mapping[bytes, str]) -> _Page:
        """Return the page with the words of a request in their places.

        Args:
            words: The words of each place, as text (escaped here).

        Returns:
            _Page: The page.
        """
        given = [html.escape(words[place]).encode("utf-8", "replace") for place in self._places]
        plain, packed = [self._parts[0][0]], [_GZIP_HEAD, self._parts[0][1]]
        for word, (part, deflated) in zip(given, self._parts[1:], strict=True):
            plain += [word, part]
            packed += [_deflated(word, last=False), deflated]
        body = b"".join(plain)
        packed.append(struct.pack("<II", zlib.crc32(body), len(body) % 2**32))
        return _Page(body, _digest(b"\0".join([self._digest, *given])), b"".join(packed))


@dataclass(frozen=True)
class _Compressed:
    """A file's gzip form (and its Brotli form where the build made one), and the digest of the file they are of."""

    digest: str
    gzip: bytes
    br: bytes | None = None


def _digest(content: bytes) -> str:
    """Return the digest of what is sent, which names it in its tag."""
    return hashlib.blake2b(content, digest_size=12).hexdigest()


def _etag(digest: str, coding: str | None = None) -> str:
    return f'"{digest}{"-" + coding if coding else ""}"'


def accepts_gzip(header: str | None) -> bool:
    """Return whether an ``Accept-Encoding`` value takes gzip (``gzip`` or ``*`` with a weight above 0).

    Args:
        header: The header's value (``None``: absent).

    Returns:
        bool: Whether gzip may be sent.
    """
    return accepts(header, "gzip")


def accepts(header: str | None, wanted: str) -> bool:
    """Return whether an ``Accept-Encoding`` value takes a content coding (it or ``*`` with a weight above 0).

    Args:
        header: The header's value (``None``: absent).
        wanted: The coding (``gzip``, ``br``).

    Returns:
        bool: Whether it may be sent.
    """
    weights: dict[str, float] = {}
    for item in (header or "").split(","):
        coding, _, parameters = item.strip().partition(";")
        weight = 1.0
        name, _, value = parameters.strip().partition("=")
        if name.strip().lower() == "q":
            try:
                weight = float(value)
            except ValueError:
                weight = 0.0
        if coding.strip():
            weights[coding.strip().lower()] = weight
    if wanted in weights:
        return weights[wanted] > 0
    return weights.get("*", 0.0) > 0


#: What a kept page is made of: its frame, the site's address, its own title and description, whether it is a page in
#: German, whether its form names an organism, and whether its conversion is asked with it.
_PageKey = tuple[str | None, str, tuple[str, str] | None, bool, bool, bool]


class Frontend:
    """The files of a built frontend, their compressed forms made once, and the answers for them."""

    def __init__(
        self,
        root: Path,
        preload: dict[str, bytes] | None = None,
        *,
        apart: dict[str, bytes] | None = None,
        analytics_id: str | None = None,
        https_route: str | None = None,
        docs_url: str = BUILD_DOCS_URL,
    ) -> None:
        """Read the build: its hashed files, and the compressed forms of its text files (made here where it has none).

        Args:
            root: The built frontend (``web/dist``).
            preload: The answers written into the page, by path (their bytes exactly as the API sends them).
            apart: The answers the page needs first that are served beside it, at an address of their content.
            analytics_id: The measurement id the site counts visits with, or ``None`` (Google's hosts are allowed by
                the policy only with one).
            https_route: How visitors reach the server over https, or ``None`` (not stated).
            docs_url: The address of IDTrack's documentation the server is set to (written into the frames).
        """
        self.analytics_id = analytics_id
        self.analytics = analytics_id is not None
        self.https_route = https_route
        self.docs_url = docs_url
        #: The answers served at an address of their content, by that address without its leading ``/``.
        self._apart: dict[str, _Page] = {}
        addresses = {}
        for endpoint, body in (apart or {}).items():
            answer = _Page(body, _digest(body), gzip.compress(body, compresslevel=9, mtime=0))
            address = f"{HASHED_FOLDER}/{endpoint.rpartition('/')[2]}-{answer.digest}.json"
            self._apart[address] = answer
            addresses[endpoint] = f"/{address}"
        self.preload = _preload_block(preload or {}, addresses)
        self._early = b"".join(_early(html.escape(address).encode()) for address in addresses.values())
        #: The pages kept, by what they are made of; the least recently sent first.
        self._pages_kept: OrderedDict[_PageKey, _Template] = OrderedDict()
        self._pages_of: tuple[bytes, tuple[int, int] | None] = (b"", None)  # the files the kept pages are made of
        self._page_read: tuple[tuple[int, int] | None, bytes] = (None, b"")  # ``index.html``, and its state when read
        self._frames = _Frames()
        self.root = root.resolve()
        self.index = self.root / "index.html"
        #: The files of the build only the server reads: the page's template and the frames it is made with.
        self._servers = frozenset({self.index, self.root / FRAMES_FILE})
        self._policy: tuple[bytes, bytes] | None = None
        self._compressed: dict[Path, _Compressed] = {}
        #: The digest of each file, and the size and time of the file it is of.
        self._digests: dict[Path, tuple[tuple[int, int], str]] = {}
        #: The hashed files of the build at the start, kept to be sent when a later build removed them from disk.
        self._kept: dict[Path, bytes] = {}
        for path in sorted((self.root / HASHED_FOLDER).rglob("*")) if (self.root / HASHED_FOLDER).is_dir() else []:
            if self._own(path) and path.suffix not in PACKED_SUFFIXES:
                self._kept[path] = path.read_bytes()
        for path in sorted(self.root.rglob("*")):
            if self._own(path) and path.suffix.lower() in COMPRESSED_SUFFIXES and path not in self._servers:
                status = path.stat()
                if status.st_size < MIN_COMPRESSED_BYTES:
                    continue
                br, packed = (self._form(path, suffix) for suffix in PACKED_SUFFIXES)
                if packed is None:  # a build that was not compressed: here, once
                    packed = gzip.compress(path.read_bytes(), compresslevel=9, mtime=0)
                if len(packed) < status.st_size:
                    self._compressed[path] = _Compressed(self._digest_of(path, status), packed, br)

    def _digest_of(self, path: Path, found: os.stat_result) -> str:
        """Return the digest of a file's content, read again when its size or its time is another."""
        stamp = (found.st_size, found.st_mtime_ns)
        known = self._digests.get(path)
        if known is None or known[0] != stamp:
            known = (stamp, _digest(path.read_bytes()))
            self._digests[path] = known
        return known[1]

    def _form(self, path: Path, suffix: str) -> bytes | None:
        """Return the compressed form of a file that the build wrote beside it, if it did."""
        form = path.with_name(path.name + suffix)
        return form.read_bytes() if self._own(form) else None

    def _own(self, path: Path) -> bool:
        """Whether a path is a file of the build that may be sent: not hidden, and inside the build's folder."""
        if not path.is_file() or _hidden(path.relative_to(self.root).parts):
            return False
        try:
            return path.resolve().is_relative_to(self.root)
        except (OSError, ValueError):
            return False

    def _page(self) -> bytes:
        """Return ``index.html`` as it is on disk now, read again when its size or its time is another."""
        try:
            found = self.index.stat()
            stamp = (found.st_size, found.st_mtime_ns)
            if stamp != self._page_read[0]:
                self._page_read = (stamp, self.index.read_bytes())
        except OSError:
            return b""
        return self._page_read[1]

    def policy(self) -> bytes:
        """Return the page's Content-Security-Policy for the ``index.html`` on disk now (made again when it changes).

        Returns:
            bytes: The header's value.
        """
        page = self._page()
        if self._policy is None or self._policy[0] != page:
            scripts, styles = (
                [base64.b64encode(hashlib.sha256(text).digest()).decode() for text in inline.findall(page)]
                for inline in (_INLINE_SCRIPT, _INLINE_STYLE)
            )
            self._policy = (page, page_policy(scripts, styles, analytics=self.analytics))
        return self._policy[1]

    def apart(self, path: str, headers: Headers, query: str = "") -> Response | None:
        """Return the answer for an address that is no page's and no file's, or ``None`` for any other.

        Such an address is an answer's served by its content, the word of a section, which leads to its first page, or
        a page's with the API's names of a conversion's arguments, which leads to the page's own (`in_page_names`).

        Args:
            path: The request's path without its leading ``/``.
            headers: The request's headers.
            query: The request's query, which a section's page is asked too.

        Returns:
            Response | None: The answer, compressed when the client accepts it; ``304`` when it holds it; ``308`` for an
            address that leads to another.
        """
        page = f"/{path.removesuffix('/')}"
        section = SECTION_PAGES.get(page)
        if section is not None:
            return RedirectResponse(f"{section}?{query}" if query else section, status_code=308)
        asked = in_page_names(page, query)
        if asked is not None:
            return RedirectResponse(f"{page}?{asked}", status_code=308)
        held = self._apart.get(path)
        if held is None:
            return None
        return _sent(held, headers, 200, "application/json", {"Cache-Control": IMMUTABLE})

    def file(self, path: str) -> Path | None:
        """Return the file a request path names inside the build, or ``None``.

        Args:
            path: The request's path without its leading ``/``.

        Returns:
            Path | None: The file.
        """
        if "\x00" in path or _hidden(Path(path).parts):
            return None
        try:
            target = (self.root / path).resolve()
        except (OSError, ValueError):
            return None
        if not target.is_relative_to(self.root) or _hidden(target.relative_to(self.root).parts):
            return None
        if target in self._servers:
            return None  # sent as the pages made of them, at the pages' addresses, never by their own names
        if target.suffix in PACKED_SUFFIXES and target.with_suffix("").is_file():
            return None  # a file's compressed form is sent in the file's place, never by its own name
        return target if target.is_file() or target in self._kept else None

    @staticmethod
    def is_page(path: str) -> bool:
        """Return whether a path is a route of the page.

        Args:
            path: The request's path.

        Returns:
            bool: ``True`` for a route of :py:data:`PAGE_ROUTES`.
        """
        return PAGE_ROUTES.match(path) is not None

    def _built(self) -> _Frames:
        """The build's frames and pages, read again when the file changes."""
        path = self.root / FRAMES_FILE
        try:
            found = path.stat()
        except OSError:
            self._frames = _Frames()
            return self._frames
        stamp = (found.st_size, found.st_mtime_ns)
        if stamp != self._frames.stamp:
            self._frames = _read_frames(path, stamp)
        return self._frames

    def _frame(self, name: str) -> tuple[str, str, str]:
        """A frame's links for the head, its markup and its ``meta`` (each empty where the build has none)."""
        frames = self._built().frames
        variant = FRAME_VARIANT.format(
            frame=name, route=self.https_route or "none", counting="counting" if self.analytics else "none"
        )
        frame = frames.get(variant) or frames.get(name) or {}
        return frame.get("head", ""), frame.get("html", ""), frame.get("meta", "")

    def pages(self) -> list[str]:
        """Return the paths of the build's pages (``pages`` of :py:data:`FRAMES_FILE`; none without the file).

        Returns:
            list[str]: The paths, as the build lists them.
        """
        return self._built().pages

    def asked(self) -> list[str]:
        """Return what the build's pages ask of the API before a visitor chose anything (``asked`` of the same file).

        Returns:
            list[str]: The addresses, as the pages ask them.
        """
        return self._built().asked

    def _answer_page(
        self,
        headers: Headers,
        status: int,
        frame: str | None = None,
        site: str = "",
        canonical: str = "/",
        card: tuple[str, str] | None = None,
        quoted: str | None = None,
        identifier: str | None = None,
        organism: str | None = None,
        conversion: str | None = None,
    ) -> Response:
        page = self.page(frame, site, canonical, card, quoted, identifier, organism, conversion)
        common = {"Cache-Control": REVALIDATE, "Content-Security-Policy": self.policy().decode()}
        return _sent(page, headers, status, "text/html", common)

    def page(
        self,
        frame: str | None = None,
        site: str = "",
        canonical: str = "/",
        card: tuple[str, str] | None = None,
        quoted: str | None = None,
        identifier: str | None = None,
        organism: str | None = None,
        conversion: str | None = None,
    ) -> _Page:
        """Return ``index.html`` as it is sent: with the answers and the frame written in, and its tag's digest.

        A page is kept to be sent again (at most :py:data:`PAGES_HELD`, the least recently sent dropped first) without
        what one request alone gives, its path and the identifier it asks for: nothing a visitor looked up is kept.
        Every page is made again when the file on disk or the build's frames change. A frame's own title and description
        take the place of the page's; its canonical address and link cards get the site's address and the path; its
        links to IDTrack's documentation the server's address of it; a page in German declares its language.

        Args:
            frame: The name of the page's frame (:py:func:`frame_of`); ``None``: none.
            site: The site's address for absolute links (``https://host``; empty: links relative to the site).
            canonical: The page's canonical path.
            card: The page's own title and description in place of the frame's (a graph's page), or ``None``.
            quoted: The address the frame's markup quotes (:py:func:`quoted_address`); ``None``: the canonical path.
            identifier: The identifier an answer's page asks for, written into its frame; ``None``: no answer's page.
            organism: The organism the address names, for the frame's form; ``None`` or empty: none.
            conversion: The API's address of an answer's conversion (:py:func:`early_conversion`); ``None``: none.

        Returns:
            _Page: The page.
        """
        made_of = (self._page(), self._built().stamp)
        if made_of != self._pages_of:
            self._pages_kept.clear()
            self._pages_of = made_of
        german = frame not in {None, "none"} and GERMAN_PAGE.match(canonical) is not None
        named = bool(organism) and frame is not None and ORGANISM_SLOT in self._frame(frame)[1]
        key: _PageKey = (frame, site, card, german, named, conversion is not None)
        held = self._pages_kept.get(key)
        if held is None:
            held = _Template(self._written(made_of[0], *key))
            self._pages_kept[key] = held
            if len(self._pages_kept) > PAGES_HELD:
                self._pages_kept.popitem(last=False)
        else:
            self._pages_kept.move_to_end(key)
        return held.filled(
            {
                _CANONICAL: canonical,
                _QUOTED: canonical if quoted is None else quoted,
                _ASKED: ASKED_SLOT if identifier is None else identifier,
                _NAMED: organism or "",
                _EARLY: conversion or "",
            }
        )

    def _written(
        self,
        sent: bytes,
        frame: str | None,
        site: str,
        card: tuple[str, str] | None,
        german: bool,  # noqa: FBT001 - the parts of a page's key, in its order
        named: bool,  # noqa: FBT001
        early: bool,  # noqa: FBT001
    ) -> bytes:
        """Write a page's frame and answers into ``index.html`` (*sent*), its places left open (:py:meth:`page`)."""
        links, markup, meta = self._frame(frame) if frame is not None else ("", "", "")
        markup = markup.replace(BUILD_DOCS_URL, html.escape(self.docs_url))
        markup = markup.replace(ORIGIN_SLOT, html.escape(site))
        markup = markup.replace(PATH_SLOT, _QUOTED.decode()).replace(ASKED_SLOT, _ASKED.decode())
        markup = markup.replace(ORGANISM_SLOT, _NAMED.decode()) if named else _ORGANISM_FIELD.sub("", markup)
        if self.analytics_id:
            markup = markup.replace(STREAM_SLOT, html.escape(self.analytics_id.removeprefix("G-")))
        if german:
            sent = _LANGUAGE.sub(b'<html lang="de"', sent, count=1)
        if markup and _ROOT in sent:
            sent = sent.replace(_ROOT, b'<div id="root">' + markup.encode() + b"</div>", 1)
        if meta:
            sent = _TITLE.sub(b"", sent, count=1)
            sent = _DESCRIPTION.sub(b"", sent, count=1)
            if card is not None:
                meta = _with_card(meta, *card)
            meta = meta.replace(PATH_SLOT, _CANONICAL.decode()).replace(ORIGIN_SLOT, html.escape(site))
        head = sent.find(b"</head>")
        if head >= 0:
            sent = sent[:head] + meta.encode() + links.encode() + self.preload + sent[head:]
        # Before the first script of the page, which asks for them.
        script = sent.find(b"<script")
        if script >= 0:
            sent = sent[:script] + (_early(_EARLY) if early else b"") + self._early + sent[script:]
        return sent

    def answer(
        self,
        target: Path,
        headers: Headers,
        status: int = 200,
        frame: str | None = None,
        site: str = "",
        canonical: str = "/",
        card: tuple[str, str] | None = None,
        conversion: str | None = None,
        quoted: str | None = None,
        identifier: str | None = None,
        organism: str | None = None,
    ) -> Response:
        """Return the answer for a file of the build.

        Args:
            target: The file (from :py:meth:`file`, or the index).
            headers: The request's headers.
            status: The status of a full answer (``404`` for the page at a path that is none of its routes).
            frame: For the page: the name of its frame (:py:func:`frame_of`); ``None``: none.
            site: For the page: the site's address, written into its canonical address and link cards.
            canonical: For the page: its canonical path.
            card: For a graph's page: its own title and description.
            conversion: For an answer's page: the API's address of its conversion (:py:func:`early_conversion`), which
                the page asks with the document.
            quoted: For the page of an address that is no page: the address as its frame quotes it
                (:py:func:`quoted_address`); ``None``: the canonical path.
            identifier: For an answer's page: the identifier asked for, which its frame shows.
            organism: The organism the address names, which the form of a frame sends with what it asks.

        Returns:
            Response: The file, compressed when the client accepts it, with ``Cache-Control``, ``ETag`` and
            ``Vary``; ``304`` when the client's ``If-None-Match`` names the version it would get.
        """
        relative = target.relative_to(self.root)
        cache = IMMUTABLE if relative.parts[0] == HASHED_FOLDER and len(relative.parts) > 1 else REVALIDATE
        if target == self.index and target.is_file():
            return self._answer_page(
                headers, status, frame, site, canonical, card, quoted, identifier, organism, conversion
            )
        if not target.is_file():  # a hashed file of the build at the start, since removed from disk
            data = self._kept[target]
            media = media_type(target)
            kept_tag = _etag(_digest(data))
            if names_tag(headers.get("if-none-match"), kept_tag):
                return Response(status_code=304, headers={"Cache-Control": cache, "ETag": kept_tag})
            return Response(content=data, media_type=media, headers={"Cache-Control": cache, "ETag": kept_tag})
        digest = self._digest_of(target, target.stat())
        compressible = target.suffix.lower() in COMPRESSED_SUFFIXES
        packed = self._compressed.get(target)
        if packed is not None and packed.digest != digest:
            packed = None  # changed since the start: sent from disk as it is now
        taken = headers.get("accept-encoding")
        coding = None
        if packed is not None and packed.br is not None and accepts(taken, "br"):
            coding = "br"
        elif packed is not None and accepts(taken, "gzip"):
            coding = "gzip"
        etag = _etag(digest, coding)
        common = {"Cache-Control": cache, "ETag": etag}
        if compressible:
            common["Vary"] = "Accept-Encoding"
        if status == 200 and names_tag(headers.get("if-none-match"), etag):
            return Response(status_code=304, headers=common)
        if coding is not None and packed is not None:
            return Response(
                content=packed.br if coding == "br" and packed.br is not None else packed.gzip,
                status_code=status,
                media_type=media_type(target),
                headers={**common, "Content-Encoding": coding},
            )
        return FileResponse(target, status_code=status, headers=common, media_type=media_type(target))


def _sent(page: _Page, headers: Headers, status: int, media: str, common: dict[str, str]) -> Response:
    """Return the answer that sends a body the server made (gzip where the client takes it), or ``304``."""
    coding = "gzip" if accepts_gzip(headers.get("accept-encoding")) else None
    etag = _etag(page.digest, coding)
    common = {**common, "ETag": etag, "Vary": "Accept-Encoding"}
    if status == 200 and names_tag(headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=common)
    if coding is None:
        return Response(content=page.body, status_code=status, media_type=media, headers=common)
    return Response(
        content=page.packed, status_code=status, media_type=media, headers={**common, "Content-Encoding": coding}
    )


def _with_card(meta: str, title: str, description: str) -> str:
    """Return a frame's ``meta`` with its own title and description (every tag that repeats them) replaced."""
    found_title = _FRAME_TITLE.search(meta)
    found_description = _FRAME_DESCRIPTION.search(meta)
    if found_title is not None:
        meta = meta.replace(found_title.group(1), html.escape(title, quote=False))
    if found_description is not None:
        meta = meta.replace(f'content="{found_description.group(1)}"', f'content="{html.escape(description)}"')
    return meta


def prefers_html(accept: str | None) -> bool:
    """Return whether a request asks for HTML (its ``Accept`` names ``text/html`` with a weight above 0): a browser.

    Args:
        accept: The ``Accept`` header (``None``: absent; a program's ``*/*`` is no request for HTML).

    Returns:
        bool: Whether the page should answer.
    """
    for item in (accept or "").split(","):
        kind, _, parameters = item.strip().partition(";")
        if kind.strip().lower() != "text/html":
            continue
        name, _, value = parameters.strip().partition("=")
        try:
            return name.strip().lower() != "q" or float(value) > 0
        except ValueError:
            return False
    return False


def robots_txt(site: str) -> str:
    """Return ``/robots.txt``: every page may be fetched; the sitemap's address.

    Args:
        site: The site's address (``https://host``).

    Returns:
        str: The file.
    """
    return (
        "# IDTrack's web app: every page and the API may be fetched (the API's searches are bounded per client:\n"
        "# /api/v1/limits). The pages are listed in the sitemap.\n"
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        f"Sitemap: {site}/sitemap.xml\n"
    )


def sitemap_xml(site: str, pages: list[str], organisms: list[str]) -> str:
    """Return ``/sitemap.xml``: the build's pages, then each graph's page.

    Args:
        site: The site's address (``https://host``).
        pages: The build's pages (:py:meth:`Frontend.pages`).
        organisms: The production names of the graphs the server holds.

    Returns:
        str: The sitemap (sitemaps.org's protocol 0.9).
    """
    paths = [*pages, *(f"/organisms/{o}" for o in organisms if f"/organisms/{o}" not in pages)]
    urls = "".join(f"<url><loc>{html.escape(site + p, quote=False)}</loc></url>\n" for p in paths)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{urls}"
        "</urlset>\n"
    )


def _early(address: bytes) -> bytes:
    """Return the tag that names an address the page asks before its code has come."""
    return b'<meta name="' + EARLY_NAME.encode() + b'" content="' + address + b'">'


def _preload_block(answers: dict[str, bytes], apart: dict[str, str]) -> bytes:
    r"""Return the page's block of answers: a JSON object of each path and the answer's text, or where it is served.

    Every ``<`` is written ``\u003c`` (the same character for JSON), so that no text of it can end the block.
    """
    if not answers and not apart:
        return b""
    held: dict[str, object] = {path: body.decode("utf-8") for path, body in answers.items()}
    held |= {path: {"at": address} for path, address in apart.items()}
    text = json.dumps(held, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/json" id="{PRELOAD_ID}">{text}</script>'.encode()


__all__ = [
    "ASKED_SLOT",
    "COMPRESSED_SUFFIXES",
    "EARLY_NAME",
    "FRAMES_FILE",
    "HASHED_FOLDER",
    "IMMUTABLE",
    "ORGANISM_SLOT",
    "PAGE_NAMES",
    "PAGE_ROUTES",
    "PRELOAD_ID",
    "REVALIDATE",
    "SECTION_PAGES",
    "Frontend",
    "accepts",
    "accepts_gzip",
    "early_conversion",
    "frame_of",
    "in_page_names",
    "prefers_html",
    "robots_txt",
    "sitemap_xml",
]
