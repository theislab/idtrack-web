"""The outermost layer of every request: what holds for every answer, before and after the endpoints.

In the order a request meets it:

1. **Its id and its clock**: a request id (``X-Request-ID`` of the answer: the client's own where it sent a
   well-formed one, :py:data:`REQUEST_ID`, else one made here) and the time a worker took its connection.
2. **HEAD** is answered as GET without the body (every GET endpoint and file takes HEAD).
3. **The size of its address**: a path and query longer than :py:data:`URI_MAX_BYTES` is ``414 uri_too_long``, before
   anything reads them. A path of the API that ends in ``/`` is redirected (``308``) to the path without it.
4. **A full queue**: a search that no worker could take nor queue (``idtrack_web_api.server``) is ``503 server_busy``.
5. **CORS**: an ``OPTIONS`` request to the API is answered at once (``204`` with ``Allow``, and the preflight headers
   for the allowed origins).
6. **Conditional and repeated requests**, answered before anything waits for a worker or a search thread
   (:py:meth:`Guard.held_for`, which the process model asks first): a GET of the API other than ``/health`` and
   ``/status`` has an ``ETag`` made of the server's identity (its start, versions and graphs: an answer is a function
   of the graphs and the arguments) and the request's path and query, the parameters at their defaults left out;
   ``If-None-Match`` naming it is answered ``304`` at once, and an answer this worker sent in the last
   :py:data:`ANSWER_SECONDS` is sent again from memory (:py:class:`AnswerCache`), without a search: both are reads,
   looked up before the client's allowance of searches is read, so that a repeated request is never refused as a
   search. The answers of the site's own examples, and those that are the same for every client (the graphs, the
   vocabulary, the document), are kept from the start (:py:meth:`Guard.keep_ahead`), for every
   client and for as long as the server runs. An answer of a search kept for another client is charged to this one as a
   search and its standing reported as a search's (``RateLimit``), and ``Server-Timing`` names no answer from memory,
   so that no client learns what another asked. A join (a POST) keeps its last reports in the endpoint itself
   (:py:mod:`idtrack_web_api.kept`), by the client's ``owner`` this layer gives it: one sent again to the client
   whose request made it (``from_memory`` of the state) is counted as a read, as here.
7. **The client's allowances** (:py:mod:`idtrack_web_api.limits`): a search takes a token of the client's searches
   (given back, and a token of its reads taken instead, where nothing was searched: the server had no room for it, or
   the request is refused for what it holds, a ``4xx`` other than ``408``, ``422`` and ``429``),
   needs a balance of search time and a place among the client's searches in progress; any other request of the API
   (and an answer from memory) a token of its reads; ``/health`` none. Each answer of the API says the client's
   standing in ``RateLimit-Policy`` and ``RateLimit`` (the IETF draft's fields) where the allowances are enforced. A
   request outside the API takes a token of the client's pages, the build's hashed files (:py:data:`ASSETS_PREFIX`)
   none; one refused is told so in a line of text, for the person who reads it.
8. **The body**: read up to ``body_max_bytes``, a batch's or a join's up to ``list_body_max_bytes`` (``413``
   beyond), within ``body_seconds`` (``408 request_timeout`` after), then replayed to the endpoint.
9. **The answer**: every answer gets ``X-Request-ID``, ``Server-Timing``, the security headers (a strict
   Content-Security-Policy on the API's answers, the page's own on every file of the page, a ``304`` included), and
   an answer of the API the CORS headers; an answer of the API of 1 KiB or more is compressed with gzip for a
   client that accepts it, one kept from the start with Zstandard where the client takes that (its bytes, decoded,
   are the endpoint's exactly; its ``ETag`` then ends in the coding's name, ``-gzip``; a
   large one is compressed beside the event loop and its time charged as the search's). **It is sent in pieces of
   :py:data:`SEND_CHUNK` bytes, each written only once the client has taken enough of the last**, so that a worker
   holds at most one piece of it in the connection's buffer; a client that takes nothing for ``send_seconds``, or
   takes the answer more slowly than :py:data:`SEND_MIN_RATE` after the first ``send_seconds``, has its connection
   closed, and a worker holds at most ``sending_max_bytes`` of answers not yet taken (a larger answer is refused,
   ``503 server_busy``).
10. **After**: the request is counted in the load monitor (``/status`` in a count of its own; one that a fault of the
    server left without its answer, and one whose client had gone, each apart from the errors), its search time
    charged to the client, and one line logged (method, path, status, seconds, request id; of a refused request the
    error's code and the allowance used up; not the client's address), with every value from the client escaped (one
    request, one line). A client that had gone before its answer was made is ``499`` there, as in Caddy's log.

No exception leaves it: an error after the answer started is logged and the connection closed; one before is
answered as ``500 internal_error`` with the request's id (the traceback goes to the log only).
"""

from __future__ import annotations

import contextvars
import dataclasses
import gzip
import hashlib
import logging
import os
import re
import sys
import threading
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal
from urllib.parse import unquote, unquote_to_bytes

import anyio

from idtrack_web_api.errors import CODES, ApiError, bound_detail, error_json
from idtrack_web_api.limits import NETWORK_SHARE, READ_SHARE, Admission, RateLimiter, Wait, client_key
from idtrack_web_api.monitor import CLIENT_GONE

if sys.version_info >= (3, 14):
    from compression import zstd

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from starlette.types import ASGIApp, Message, Receive, Scope, Send

    from idtrack_web_api.config import Settings
    from idtrack_web_api.monitor import LoadMonitor

log = logging.getLogger("idtrack_web_api")
access_log = logging.getLogger("idtrack_web_api.access")

API_PREFIX = "/api/v1"
STATUS_PATH = f"{API_PREFIX}/status"
HEALTH_PATH = f"{API_PREFIX}/health"
#: The folder of the files the build names by their content's hash: sent as they are, and kept by every browser.
ASSETS_PREFIX = "/assets/"
#: The longest path and query (bytes, as sent) the server reads; longer is ``414``. An identifier of 256 characters,
#: each of four UTF-8 bytes percent-encoded, is 3 KiB.
URI_MAX_BYTES = 16_384
#: The answers of the API compressed for a client that accepts gzip: these types, of at least this many bytes.
COMPRESS_MIN_BYTES = 1024
#: Answers at least this large are compressed on a thread beside the event loop (and the time charged as the search's).
COMPRESS_ASIDE_BYTES = 262_144
#: Zstandard's level of an answer kept from the start (made once, before the fork).
ZSTD_LEVEL = 19
_COMPRESSED_TYPES = (b"application/json", b"text/tab-separated-values", b"text/plain", b"text/markdown")
#: How long a browser may reuse an answer of the API before it revalidates it (``ETag``, ``304``).
CACHE_CONTROL = b"public, max-age=600"
#: The seconds an answer is kept to be sent again (as long as ``Cache-Control`` lets a client keep it).
ANSWER_SECONDS = 600.0
#: An answer is written in pieces of this many bytes, each once the connection's buffer has room for it.
SEND_CHUNK = 65_536
#: A body refused for its size is read and dropped up to this many times the bound, so that its client reads the
#: refusal instead of a reset connection.
DRAIN_FACTOR = 4
#: The slowest a client may take an answer, in bytes per second, once ``send_seconds`` have passed since its start.
SEND_MIN_RATE = 65_536
#: The requests that search, by path: they need one of a worker's search threads. Every other request of the API is a
#: read.
SEARCH_PATH = re.compile(
    r"^/api/v1/organisms/[^/]+/(convert|convert/batch|convert/each-database|convert/evidence-check|convert/genes|genes-named|genes-around|names-near|names-of|genes/[^/]+|dating|join)$"
)
_SEARCH_METHODS = frozenset({"GET", "HEAD", "POST"})
#: The statuses of a searching request refused for what it holds, before any search (a malformed or unknown
#: argument, a body too large, an organism not held): such a request gives its search token back and counts as a read.
#: Not among them: ``408`` (the client was too slow), ``422`` (a search ran out of its budget), ``429``.
_SHAPE_REFUSALS = frozenset({400, 404, 405, 413, 414, 415})
#: GETs of the API that are never conditional nor kept: the live answers.
_LIVE = frozenset({HEALTH_PATH, STATUS_PATH})
#: A request id the client may give (``X-Request-ID``): it is then the request's id, in the answer and the log.
REQUEST_ID = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")

#: The connection a request came on, as the process model gives it (``idtrack_web_api.server``): when a worker took
#: it, a refusal decided before the request was read, the end of its search, and closing it at once. ``None`` where
#: the application runs without that server (tests in one process).
CONNECTION: contextvars.ContextVar[Any] = contextvars.ContextVar("idtrack_web_connection", default=None)

#: The policy of every answer but the page: nothing may be loaded, framed or run from it.
API_POLICY = b"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
#: What the page may ask of the browser: none of its devices, and not the topics of a visitor's browsing (the one
#: interface for advertising the browsers recognise in this header), so that nothing of it can ride on a counted page
#: view. A feature a browser does not recognise is an error in its console, so none is named in vain.
_PERMISSIONS = (
    b"accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), "
    b"browsing-topics=()"
)
#: What every answer carries (the proxy says the same on the files and pages it sends itself: deploy/Caddyfile).
COMMON_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"no-referrer"),
    (b"x-frame-options", b"DENY"),
    (b"cross-origin-opener-policy", b"same-origin"),
    (b"permissions-policy", _PERMISSIONS),
]
_EXPOSED = (
    b"X-Request-ID, Server-Timing, Retry-After, ETag, Content-Disposition, RateLimit, RateLimit-Policy, "
    b"Idtrack-Version, Idtrack-Graph-Digest"
)


def is_search(method: str, path: str) -> bool:
    """Return whether a request searches (needs one of a worker's search threads): by its method and decoded path.

    Args:
        method: The request's method.
        path: Its path, percent-decoded, without the query.

    Returns:
        bool: Whether it is a search.
    """
    return method in _SEARCH_METHODS and SEARCH_PATH.match(path) is not None


#: Where Google's tag is loaded from and where a count may be sent, allowed only where the site counts visits
#: (``analytics``). The tag is allowed by its own folder (``/gtag/js?id=...``), not the whole host: the host also serves
#: Tag Manager containers (``/gtm.js``), which the site never loads. A request may reach Google Analytics' collection
#: path alone (``connect-src``). The page's gate in front of the browser's ways of sending decides what leaves by either
#: (``web/src/lib/analytics.ts``: a page view the site counts, and no script beside the tag, whose address could hold
#: more), and nothing of Google's hosts is ever an image's or a frame's source, which no gate of the page can see.
ANALYTICS_SCRIPTS = "https://www.googletagmanager.com/gtag/"
ANALYTICS_CONNECT = "https://*.google-analytics.com/g/collect https://*.analytics.google.com/g/collect"


def page_policy(script_hashes: Iterable[str], style_hashes: Iterable[str] = (), *, analytics: bool = False) -> bytes:
    """Return the Content-Security-Policy of the page: its own files only, and what is inline in it by its hash.

    Scripts are typed (Trusted Types): the page has one policy of its own, ``idtrack-worker``, which passes the
    addresses of its own workers alone (``web/src/lib/workers.ts``). Where the site counts visits
    (``IDTRACK_WEB_ANALYTICS_ID``), Google's tag is allowed its scripts and the hosts it sends to, never an image or a
    frame from them (a hit sent as an image would pass by the page's gate of what it sends:
    ``web/src/lib/analytics.ts``), and two policies more: ``idtrack-analytics`` (which passes the tag's address alone)
    and the tag's own (``goog#html``).

    Args:
        script_hashes: The base64 SHA-256 of each inline script of ``index.html``.
        style_hashes: The same of each inline style sheet.
        analytics: Whether the site counts visits with Google Analytics.

    Returns:
        bytes: The header's value.
    """
    scripts, styles = (
        " ".join(["'self'", *(f"'sha256-{h}'" for h in sorted(set(hashes)))])
        for hashes in (script_hashes, style_hashes)
    )
    if analytics:
        return (
            f"default-src 'none'; script-src {scripts} {ANALYTICS_SCRIPTS}; style-src {styles}; "
            f"img-src 'self' data:; font-src 'self'; connect-src 'self' {ANALYTICS_CONNECT}; "
            "manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; "
            "require-trusted-types-for 'script'; trusted-types idtrack-worker idtrack-analytics goog#html"
        ).encode()
    return (
        f"default-src 'none'; script-src {scripts}; style-src {styles}; img-src 'self' data:; font-src 'self'; "
        "connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; "
        "object-src 'none'; require-trusted-types-for 'script'; trusted-types idtrack-worker"
    ).encode()


def printable(text: str) -> str:
    r"""Return text with every control or non-ASCII character escaped (``\\n``, ``\\x1b``, ``\\u00e9``): one log line.

    Args:
        text: A value from the client.

    Returns:
        str: The escaped text.
    """
    return text.encode("unicode_escape").decode("ascii").replace('"', '\\"')


#: A gene id in a path (a gene's page, ``/organisms/<organism>/genes/<gene>``, and its endpoint under ``/api/v1``): what
#: a visitor looked up, which the log keeps out as it keeps out the query that holds a converted identifier.
_GENE_SEGMENT = re.compile(r"(/organisms/[^/?]+/genes/)[^/?]+")


def logged_path(path: str) -> str:
    """Return a request's path as the log writes it: a gene id's segment as ``{gene}``, every other character as sent.

    Args:
        path: The path as sent (percent-encoded), or as read.

    Returns:
        str: The path, the gene of a gene's page left out.
    """
    return _GENE_SEGMENT.sub(r"\1{gene}", path)


#: The end of a tag that names the coding its answer was sent in: the server's own, and those a proxy in front adds
#: when it compresses an answer itself (Caddy's ``encode``).
_CODED_TAG = re.compile(r"-(?:gzip|br|zstd)$")


def _bare_tag(tag: str) -> str:
    """Return a tag without what a proxy or a coding adds to it: ``W/"3f2a-gzip"`` is ``3f2a``."""
    return _CODED_TAG.sub("", tag.strip().removeprefix("W/").strip('"'))


def names_tag(wanted: str | None, etag: str) -> bool:
    """Return whether an ``If-None-Match`` value names what *etag* tags: the one comparison of every answer.

    Weak (RFC 9110, 13.1.2), and whatever coding either was sent in: a proxy weakens a tag, or adds the coding it
    compressed the answer in, and a client may ask again in another coding than it holds; the content is the same.

    Args:
        wanted: The header's value (``None``: not sent).
        etag: The tag of the answer the request would get.

    Returns:
        bool: Whether the client holds it already (``*`` names every tag).
    """
    if wanted is None:
        return False
    bare = _bare_tag(etag)
    return any(item.strip() == "*" or _bare_tag(item) == bare for item in wanted.split(","))


@dataclass(frozen=True)
class Kept:
    """An answer kept to be sent again: its status, its headers of content and its body in one form.

    A body that is sent compressed is kept so alone (``packed``), about a tenth of its size; the few clients that do
    not take gzip are sent it unpacked. An answer kept from the start has its Zstandard form beside it (``zstd``:
    a tenth to a third smaller, too slow to make while a client waits). ``owner`` is a keyed digest of the key of the
    client whose request made it (:py:meth:`AnswerCache.owner_of`; never the client's address; ``None``: the
    server itself, for every client), ``at`` when it was kept (the cache's clock).
    """

    status: int
    headers: tuple[tuple[bytes, bytes], ...]
    content: bytes
    packed: bool = False
    owner: str | None = None
    at: float = 0.0
    zstd: bytes | None = None

    @property
    def body(self) -> bytes:
        """The answer's bytes."""
        return gzip.decompress(self.content) if self.packed else self.content


class AnswerCache:
    """The answers this worker sent recently, by ``ETag``, up to a total size (least recently used dropped first).

    An answer is kept for :py:data:`ANSWER_SECONDS` at most, then forgotten; one the server made itself, for every
    client, is kept beside them for as long as it runs.
    """

    def __init__(
        self, max_bytes: int, seconds: float = ANSWER_SECONDS, clock: Callable[[], float] = time.monotonic
    ) -> None:
        """Set the bounds.

        Args:
            max_bytes: The most bytes kept in all; an answer larger than an eighth of it is never kept.
            seconds: How long an answer is kept.
            clock: The clock its time is read on.
        """
        self.max_bytes = max_bytes
        self.entry_max = max_bytes // 8
        self.seconds = seconds
        self.clock = clock
        self._key = os.urandom(16)  # drawn anew at each start, as the allowances' key
        self.size = 0
        self._entries: OrderedDict[str, Kept] = OrderedDict()
        self._own: dict[str, Kept] = {}

    def owner_of(self, client: str) -> str:
        """Return what an entry keeps of the client whose request made it: a keyed digest of its key.

        Args:
            client: The client's key.

        Returns:
            str: The digest.
        """
        return hashlib.blake2b(client.encode("utf-8", "surrogatepass"), key=self._key, digest_size=16).hexdigest()

    def get(self, etag: str, *, count: bool = True) -> Kept | None:
        """Return the answer kept under *etag*, if any and kept for less than its time (an older one is forgotten).

        Args:
            etag: The tag.
            count: Count it as used, as when it is sent (the least recently used is dropped first).

        Returns:
            Kept | None: The answer.
        """
        own = self._own.get(etag)
        if own is not None:
            return own
        found = self._entries.get(etag)
        if found is not None and self.clock() - found.at >= self.seconds:
            del self._entries[etag]
            self.size -= len(found.content)
            return None
        if found is not None and count:
            self._entries.move_to_end(etag)
        return found

    def put(self, etag: str, kept: Kept) -> None:
        """Keep an answer from now (if it fits), unless it is kept already.

        Args:
            etag: The tag.
            kept: The answer.
        """
        if kept.owner is None:
            self._own[etag] = kept
            return
        if len(kept.content) > self.entry_max or self.get(etag, count=False) is not None:
            return
        self._entries[etag] = dataclasses.replace(kept, at=self.clock())
        self.size += len(kept.content)
        while self.size > self.max_bytes and self._entries:
            _, dropped = self._entries.popitem(last=False)
            self.size -= len(dropped.content)


class NotTakenError(Exception):
    """The client did not take an answer within the send's deadlines."""

    def __init__(self, sent: int, size: int) -> None:
        super().__init__(f"{sent} of {size} bytes taken")
        self.sent = sent
        self.size = size


def _server_timing(state: dict[str, Any]) -> bytes:
    """Return the ``Server-Timing`` value: the server's time on the request so far, and its search's, in ms."""
    parts = [f"app;dur={(time.monotonic() - state['arrived']) * 1000:.3f}"]
    timing: dict[str, float] = state.get("timing") or {}
    parts += [f"{name};dur={timing[name] * 1000:.3f}" for name in ("queue", "search", "write") if name in timing]
    if state.get("cache"):
        parts.append(f'cache;desc="{state["cache"]}"')
    return ", ".join(parts).encode()


def _accepts(scope: Scope, coding: str) -> bool:
    from idtrack_web_api.frontend import accepts

    return accepts(_header(scope, b"accept-encoding"), coding)


def _header(scope: Scope, wanted: bytes) -> str | None:
    for name, value in scope.get("headers", []):
        if name == wanted:
            return str(value.decode("latin-1"))
    return None


def _request_id(scope: Scope) -> str:
    given = _header(scope, b"x-request-id")
    if given is not None and REQUEST_ID.match(given):
        return given
    return uuid.uuid4().hex


class _Exchange:
    """One request as the outer layer serves it: what is known of it, and the ways its answer leaves.

    An answer of the API is held until it is whole, then sent with its tag, compressed and with its length
    (:py:meth:`finish`); a file of the page passes as the application gives it (:py:meth:`_passed`).
    """

    def __init__(self, guard: Guard, scope: Scope, sending: Send) -> None:
        """Read the request's head.

        Args:
            guard: The outer layer.
            scope: The request.
            sending: What sends to its client.
        """
        self.guard = guard
        self.connection = CONNECTION.get()
        self.request_id = _request_id(scope)
        self.state: dict[str, Any] = scope.setdefault("state", {})
        self.state["request_id"] = self.request_id
        self.state["arrived"] = time.monotonic() if self.connection is None else self.connection.taken_at
        if self.connection is not None and self.connection.waited:
            self.state["handed_off"] = self.connection.waited
        if self.connection is not None and self.connection.kind is not None:
            self.state["kind"] = self.connection.kind
        self.head = scope.get("method") == "HEAD"
        self.scope: Scope = {**scope, "method": "GET"} if self.head else scope
        self.path: str = scope["path"]
        self.api = self.path == "/api" or self.path.startswith("/api/")
        self.searching = self.api and is_search(self.scope["method"], self.path)
        self.client = client_key((scope.get("client") or ("unknown", 0))[0])
        if self.searching:
            # Whose request it is, for an endpoint that keeps answers of its own: a keyed digest, as AnswerCache keeps.
            self.state["owner"] = guard.cache.owner_of(self.client)
        self.accepts_gzip = self.api and _accepts(scope, "gzip")
        #: The tag of what is asked, once it is known to be an answer that can be kept.
        self.etag: str | None = None
        #: The headers of the client's allowances.
        self.limits: list[tuple[bytes, bytes]] = []
        #: The search's admission, where it was admitted here and not when its connection was routed.
        self.own: Admission | None = None
        #: The status answered (0: none yet), and whether the answer's head has left.
        self.status = 0
        self.begun = False
        #: The answer to keep once it was sent.
        self.keeps: Kept | None = None
        self._sending = sending
        self._start: Message = {}
        self._body: list[bytes] = []
        #: The body on its way: when it began, how much of it the client took, and how much there is.
        self.started_at = 0.0
        self.taken = 0
        self.size = 0

    @property
    def admitted(self) -> bool:
        """Whether the request was admitted as a search when its connection was routed."""
        return self.connection is not None and self.connection.admitted is not None

    # -- the client's allowances ---------------------------------------------------------------------------------

    def charge_work(self) -> None:
        """Charge the client the search time worked and not yet charged.

        Called before its answer leaves, so that its next request already meets the balance, and again at the end for
        what came after.
        """
        worked = float(self.state.get("worked", 0.0))
        owed = worked - float(self.state.get("charged", 0.0))
        if owed > 0:
            self.guard.limiter.charge_search(self.client, owed)
            self.state["charged"] = worked

    def give_back(self) -> bool:
        """Give the client its search's token back (refused for the server's capacity, or before any search)."""
        if self.searching and (self.own is not None or self.admitted):
            self.guard.limiter.give_back(self.client, "search")
            return True
        return False

    def state_limits(self, kind: str) -> None:
        """Say the client's allowances in the answer's headers, as they stand now."""
        self.limits = self.guard.rate_headers(self.client, kind)

    def _settle(self, answered: int) -> None:
        """Give a search's token back where it searched nothing.

        Refused for the server's capacity, or for what the request holds, or answered by the endpoint from an answer it
        keeps for this client (``from_memory`` of the state: a join's report): each charged as a read (the allowance of
        searches counts the requests that were searched).
        """
        if not self.searching:
            return
        if self.state.pop("capacity", False):  # the app refused it for the server's capacity
            stated = None
        elif answered == 200 and self.state.pop("from_memory", False):
            stated = "read"
        elif answered in _SHAPE_REFUSALS and not self.state.get("refused_shape"):
            self.state["refused_shape"] = True
            stated = "search"
        else:
            return
        if self.give_back():
            self.guard.limiter.take(self.client, "read")
            if stated is not None and self.limits:
                self.state_limits(stated)

    # -- the answer ----------------------------------------------------------------------------------------------

    async def send(self, message: Message) -> None:
        """Send a message to the client."""
        if message["type"] == "http.response.start":
            self.begun = True
        await self._sending(message)

    async def begin(self, status: int, headers: list[tuple[bytes, bytes]], body: bytes | None) -> None:
        """Send the answer's head, with what every answer carries (its length where *body* is given)."""
        self.status = status
        await self.send({"type": "http.response.start", "status": status, "headers": self._headers_of(headers, body)})

    def _headers_of(self, given: Iterable[tuple[bytes, bytes]], body: bytes | None) -> list[tuple[bytes, bytes]]:
        headers = [h for h in given if h[0] != b"content-length"]
        own_policy = any(k == b"content-security-policy" for k, _ in headers)
        headers += [
            (b"x-request-id", self.request_id.encode()),
            (b"server-timing", _server_timing(self.state)),
            *COMMON_HEADERS,
        ]
        if not own_policy:
            # The page's policy on every file of the page, a 304 too (a browser keeps the policy of the answer that
            # revalidated its copy); the API's strict one on every answer of the API (its one HTML, a join's report, is
            # a file to save).
            headers.append((b"content-security-policy", API_POLICY if self.api else self.guard.page()))
        if self.api:
            headers += self.guard._cors(self.scope)  # noqa: SLF001 - the layer's own request
            shared = b"cross-origin" if self.guard.any_origin else b"same-origin"
            headers.append((b"cross-origin-resource-policy", shared))
            headers += self.limits
        else:
            headers.append((b"cross-origin-resource-policy", b"same-origin"))
        if body is not None:
            headers.append((b"content-length", str(len(body)).encode()))
        return headers

    async def _compressed(self, body: bytes) -> bytes:
        """Compress an answer: a large one beside the event loop, its time part of a search's writing."""
        if len(body) < COMPRESS_ASIDE_BYTES:
            return _gzip(body)
        began = time.monotonic()
        packed, worked = await anyio.to_thread.run_sync(_gzip_timed, body)
        if self.searching:
            timing = self.state.setdefault("timing", {})
            timing["write"] = timing.get("write", 0.0) + time.monotonic() - began
            self.state["worked"] = self.state.get("worked", 0.0) + worked
        return packed

    async def finish(
        self,
        status: int,
        given: Iterable[tuple[bytes, bytes]],
        body: bytes,
        gzipped: bytes | None = None,
        zstandard: bytes | None = None,
    ) -> None:
        """Send a whole answer of the API: its tag, compressed where accepted, its length, in pieces.

        An answer kept to be sent again is kept compressed, whether or not this client takes it so. Compressing a large
        answer of a search is part of writing it (``write`` of ``Server-Timing``, charged as its search time); any other
        answer is compressed within ``app``.

        Args:
            status: Its status.
            given: Its headers.
            body: Its bytes (empty where they are given compressed alone).
            gzipped: Its compressed form, where it is kept so.
            zstandard: Its Zstandard form, where it is kept in one and the client takes it.
        """
        headers = list(given)
        if self.state.get("incomplete"):
            self.etag = None  # an answer without one of its parts is nobody's to keep: the next may be whole
        kind = next((v for k, v in headers if k == b"content-type"), b"")
        keeping = status == 200 and self.etag is not None and not self.state.get("answer_kept")
        packing = gzipped is not None or _compressible(headers, body)
        if packing and gzipped is None and (self.accepts_gzip or keeping):
            gzipped = await self._compressed(body)
        if keeping:
            self.keeps = Kept(
                200,
                tuple(h for h in headers if h[0] in _KEPT_HEADERS),
                gzipped if packing and gzipped is not None else body,
                packing,
                self.guard.cache.owner_of(self.client),
            )
        coding = ""
        if zstandard is not None:
            coding, body = "zstd", zstandard
        elif packing and self.accepts_gzip and gzipped is not None:
            coding, body = "gzip", gzipped
        if coding:
            headers.append((b"content-encoding", coding.encode()))
        self._settle(status)
        bound = self.guard.settings.sending_max_bytes
        if status < 400 and body and self.guard.sending + len(body) > bound:
            self.give_back()
            await self.refuse(
                ApiError(
                    "server_busy",
                    f"The server is busy: it holds {self.guard.sending} bytes of answers that their clients have not "
                    f"taken yet, and this one ({len(body)} bytes) would pass its bound of {bound}; retry in 5 s.",
                    headers={"Retry-After": "5"},
                )
            )
            return
        if kind.startswith(_COMPRESSED_TYPES):
            headers.append((b"vary", b"Accept-Encoding"))
        if status == 200 and self.etag is not None:
            tag = f'{self.etag[:-1]}-{coding}"' if coding else self.etag
            headers += [(b"etag", tag.encode()), (b"cache-control", CACHE_CONTROL)]
        elif (status >= 400 or self.state.get("incomplete")) and not any(k == b"cache-control" for k, _ in headers):
            headers.append((b"cache-control", b"no-store"))
        self.charge_work()
        await self.begin(status, headers, body)
        content = b"" if self.head else body
        self.started_at, self.size = time.monotonic(), len(content)
        await self._give(content, more_body=False)

    async def refuse(self, error: ApiError) -> None:
        """Answer with an error."""
        self.state["refused"] = error
        if self.api and error.code == "rate_limited":
            # A refusal for an allowance states the client's standing as every other answer does.
            self.state_limits("read" if error.allowance == "reads" else "search")
        headers = [(b"content-type", b"application/json"), *_encoded(error.headers)]
        await self.finish(error.status, headers, error_json(error, self.request_id))

    async def answer(self, message: Message) -> None:
        """Take a message of the application's answer: the API's until it is whole, the page's as it comes."""
        if not self.api:
            await self._passed(message)
        elif message["type"] == "http.response.start":
            self._start = message
        elif message["type"] == "http.response.body":
            self._body.append(message.get("body", b""))
            if not message.get("more_body", False):
                # An endpoint that keeps its answers compressed already gives them (``gzipped`` of the state).
                headers = self._start.get("headers", [])
                await self.finish(self._start["status"], headers, b"".join(self._body), self.state.get("gzipped"))
        else:
            await self.send(message)

    async def _passed(self, message: Message) -> None:
        """Send a message of the page's answer, its head with what every answer carries."""
        if message["type"] == "http.response.start":
            self.status = message["status"]
            given = message.get("headers", [])
            length = next((v for k, v in given if k == b"content-length"), None)
            headers = self._headers_of(given, None)
            if message["status"] >= 400 and not any(k == b"cache-control" for k, _ in headers):
                # A file of another version, asked for while one follows the other, is nobody's to keep as missing.
                headers.append((b"cache-control", b"no-store"))
            if length is not None:
                headers.append((b"content-length", length))
            self.started_at, self.size = time.monotonic(), int(length) if length is not None else 0
            await self.send({**message, "headers": headers})
        elif message["type"] == "http.response.body":
            content = b"" if self.head else message.get("body", b"")
            await self._give(content, more_body=message.get("more_body", False))
        else:
            await self.send(message)

    async def _give(self, content: bytes, *, more_body: bool) -> None:
        """Deliver bytes, counted as held for the client until it has taken them."""
        self._held(len(content))
        try:
            await self._deliver(content, more_body=more_body)
        finally:
            self._held(-len(content))

    def _held(self, change: int) -> None:
        """Count bytes of answers this worker holds for clients that have not taken them."""
        if change:
            self.guard.sending += change
            self.guard.monitor.sending(change)

    async def _deliver(self, body: bytes, *, more_body: bool) -> None:
        """Send a body (or a part of one) in pieces, each within the send's deadlines (see the module's text).

        Raises:
            NotTakenError: When a deadline passed (the caller closes the connection).
        """
        size = len(body)
        offset = 0
        seconds = self.guard.settings.send_seconds
        view = memoryview(body)
        while True:
            piece = bytes(view[offset : offset + SEND_CHUNK])
            last = offset + SEND_CHUNK >= size
            now = time.monotonic()
            stalled = now + seconds
            slowest = self.started_at + seconds + self.taken / SEND_MIN_RATE
            try:
                with anyio.fail_after(max(0.0, min(stalled, slowest) - now)):
                    await self.send({"type": "http.response.body", "body": piece, "more_body": more_body or not last})
            except TimeoutError:
                raise NotTakenError(self.taken, self.size) from None
            self.taken += len(piece)
            offset += SEND_CHUNK
            if last:
                return


class Guard:
    """The outer layer of the application (see the module's text for what it does, in order)."""

    def __init__(
        self,
        app: ASGIApp,
        settings: Settings,
        limiter: RateLimiter,
        monitor: LoadMonitor,
        identity: str = "",
        page: bytes | Callable[[], bytes] | None = None,
        methods: Any = None,
        defaults: Callable[[str], frozenset[tuple[bytes, bytes]]] = lambda _path: frozenset(),
        ahead: Iterable[str] = (),
        body_bound: Callable[[str], str] = lambda _path: "body_max_bytes",
    ) -> None:
        """Wrap an application.

        Args:
            app: The application.
            settings: The server's settings.
            limiter: The clients' allowances (shared by the workers).
            monitor: The load monitor (shared by the workers).
            identity: What the server answers from (start, versions, graphs): part of every ``ETag``.
            page: The Content-Security-Policy of the page, or a function that returns the current one (``None``: no
                page served); an answer that sets its own policy (the page itself, by its inline scripts) keeps it.
            methods: A function of a path that returns the methods the API takes at it (for ``OPTIONS``).
            defaults: A function of a path that returns the parameters of its ``GET`` at the values (name, value) that
                ask for what the request without them asks.
            ahead: The path and query of the requests whose answers :py:meth:`keep_ahead` keeps.
            body_bound: A function of a path that returns which of the settings' bounds a body sent to it is read up to
                (``body_max_bytes``, or ``list_body_max_bytes`` for a list of bounded length).
        """
        self.app = app
        self.settings = settings
        self.limiter = limiter
        self.monitor = monitor
        self.identity = identity
        policy = page or API_POLICY
        self.page: Callable[[], bytes] = policy if callable(policy) else (lambda: policy)
        self.methods = methods
        self.defaults = defaults
        self.ahead = tuple(dict.fromkeys(ahead))
        self.body_bound = body_bound
        self.cache = AnswerCache(settings.answer_cache_bytes)
        #: The bytes of answers this worker holds for clients that have not taken them yet.
        self.sending = 0
        origins = settings.cors_origins
        self.any_origin = origins == ("*",)
        self.origins = frozenset(o for o in origins if o != "*")

    # ---------------------------------------------------------------------------------------------------------------

    def _cors(self, scope: Scope) -> list[tuple[bytes, bytes]]:
        if self.any_origin:
            return [
                (b"access-control-allow-origin", b"*"),
                (b"access-control-expose-headers", _EXPOSED),
                (b"timing-allow-origin", b"*"),
            ]
        origin = _header(scope, b"origin")
        headers = [(b"vary", b"Origin")]
        if origin is not None and origin in self.origins:
            headers += [
                (b"access-control-allow-origin", origin.encode("latin-1")),
                (b"access-control-expose-headers", _EXPOSED),
                (b"timing-allow-origin", origin.encode("latin-1")),
            ]
        return headers

    def etag(self, scope: Scope) -> str:
        """Return the ``ETag`` of a GET of the API: the server's identity, the path and the query, digested.

        The query is taken as the endpoint reads it: its parameters in any order and however they are written
        (``%20`` or ``+``), those that ask for nothing new left out (``defaults``), so that one question has one tag
        and one kept answer.

        Args:
            scope: The request.

        Returns:
            str: The tag, quoted.
        """

        def read(text: bytes) -> bytes:
            return unquote_to_bytes(text.replace(b"+", b" "))

        parts = [part.partition(b"=") for part in scope.get("query_string", b"").split(b"&") if part]
        items = sorted((read(name), read(value)) for name, _, value in parts)
        if len(dict(items)) == len(items):  # one given twice is refused: it asks for nothing
            plain = self.defaults(scope["path"])
            items = [item for item in items if item not in plain]
        path = scope.get("raw_path") or scope["path"].encode()
        text = b"\n".join([self.identity.encode(), path, repr(items).encode()])
        return f'"{hashlib.blake2b(text, digest_size=16).hexdigest()}"'

    def kept_for(self, etag: str, client: str, *, searching: bool, count: bool = True) -> Kept | None:
        """Return the answer kept under *etag* that a client is sent from memory as a read.

        Any kept answer of a request that does not search; of a search, only one its own request made: another
        client's request of the same search is not given it, and searches.

        Args:
            etag: The tag.
            client: The client's key.
            searching: Whether the request searches.
            count: Count it as used.

        Returns:
            Kept | None: The answer.
        """
        kept = self.cache.get(etag, count=count)
        given = kept is not None and (not searching or kept.owner is None or kept.owner == self.cache.owner_of(client))
        return kept if given else None

    def held_for(self, scope: Scope, client: str) -> Literal["read", "search"] | None:
        """Return how this worker answers a request it needs not search for, if it can.

        A ``GET`` (or ``HEAD``) of the API whose tag the client sends back (``304``), or whose answer this worker holds
        for the client (:py:meth:`kept_for`), is a read. One whose answer it holds for another client is answered from
        memory too, but as the search it would have been: admitted and charged as one.

        Args:
            scope: The request's scope.
            client: The client's key.

        Returns:
            Literal["read", "search"] | None: As what it is answered from memory; ``None``: it is not held.
        """
        path = scope["path"]
        if scope["method"] not in {"GET", "HEAD"} or not path.startswith(API_PREFIX) or path in _LIVE:
            return None
        etag = self.etag(scope)
        if names_tag(_header(scope, b"if-none-match"), etag):
            return "read"
        if self.kept_for(etag, client, searching=is_search(scope["method"], path), count=False) is not None:
            return "read"
        return None if self.cache.get(etag, count=False) is None else "search"

    async def keep_ahead(self) -> list[str]:
        """Ask the application for the answers of ``ahead`` and keep them for every client while the server runs.

        Called in the master before the fork, so that every worker holds them from its start. The searches run where
        this is awaited (``ahead`` of the state: ``idtrack_web_api.app``), so that no thread is left at the fork.

        Returns:
            list[str]: The addresses that were not answered ``200``, which are not kept.
        """
        missed = []
        for target in self.ahead:
            raw, _, query = target.encode("ascii").partition(b"?")
            scope: Scope = {
                "type": "http", "http_version": "1.1", "method": "GET", "scheme": "http", "root_path": "",
                "path": unquote(raw.decode("ascii")), "raw_path": raw, "query_string": query, "headers": [],
                "client": None, "server": None, "state": {"request_id": uuid.uuid4().hex, "ahead": True},
            }  # fmt: skip
            start: Message = {"status": 0, "headers": []}
            body: list[bytes] = []

            async def nothing() -> Message:
                return {"type": "http.request", "body": b"", "more_body": False}

            async def take(message: Message, start: Message = start, body: list[bytes] = body) -> None:
                if message["type"] == "http.response.start":
                    start.update(message)
                else:
                    body.append(message.get("body", b""))

            await self.app(scope, nothing, take)
            if start["status"] != 200:
                missed.append(target)
                continue
            content = b"".join(body)
            packed = _compressible(start["headers"], content)
            headers = tuple(h for h in start["headers"] if h[0] in _KEPT_HEADERS)
            kept = Kept(200, headers, gzip.compress(content, 9, mtime=0) if packed else content, packed)
            if packed and sys.version_info >= (3, 14):  # the first interpreter that has it
                kept = dataclasses.replace(kept, zstd=zstd.compress(content, level=ZSTD_LEVEL))
            self.cache.put(self.etag(scope), kept)
        return missed

    def rate_headers(self, client: str, kind: str) -> list[tuple[bytes, bytes]]:
        """Return ``RateLimit-Policy`` and ``RateLimit`` for a client (none where the allowances are off).

        Each allowance is a policy named as ``allowance`` of a ``429`` names it, with ``q`` its quota (the most a
        client holds at once) and ``w`` the seconds in which an empty allowance fills again; ``RateLimit`` gives the
        policy this request drew on: ``r`` what is left (whole units), ``t`` the seconds until it is full again.

        Args:
            client: The client's key.
            kind: ``search`` or ``read``.

        Returns:
            list[tuple[bytes, bytes]]: The headers.
        """
        limiter = self.limiter
        if not limiter.enabled:
            return []
        burst, rate = limiter.burst, limiter.rate
        policies = [f'"searches";q={int(burst)};w={round(burst / rate)}']
        policies.append(f'"reads";q={int(burst * READ_SHARE)};w={round(burst / rate)}')
        if limiter.work_enabled:
            policies.append(
                f'"search_seconds";q={int(limiter.work_burst)};w={round(limiter.work_burst / limiter.work_rate)}'
            )
        current = []
        name = "searches" if kind == "search" else "reads"
        left = limiter.remaining(client, "search" if kind == "search" else "read")
        if left is not None:
            current.append(f'"{name}";r={max(0, left[0])};t={round(left[1])}')
        if kind == "search":
            balance = limiter.search_balance(client)
            if balance is not None:
                current.append(f'"search_seconds";r={max(0, int(balance[0]))};t={round(balance[1])}')
        headers = [(b"ratelimit-policy", ", ".join(policies).encode())]
        if current:
            headers.append((b"ratelimit", ", ".join(current).encode()))
        return headers

    # ---------------------------------------------------------------------------------------------------------------

    async def __call__(self, scope: Scope, receive: Receive, sending: Send) -> None:
        """Serve one request (see the module's text)."""
        if scope["type"] != "http":
            await self.app(scope, receive, sending)
            return
        one = _Exchange(self, scope, sending)
        broken = False
        if one.path != STATUS_PATH:
            self.monitor.request_started()
        else:
            self.monitor.status_request()
        try:
            if not (await self._answered_unasked(one) or await self._answered_from_memory(one)):
                await self._ask(one, receive)
        except NotTakenError as error:
            log.warning(
                "Request %s: its client took %d of the %d bytes of its answer within the send's deadlines; its "
                "connection was closed.",
                one.request_id, error.sent, error.size,
            )  # fmt: skip
            if one.connection is not None:
                one.connection.abort()
        except Exception:
            broken = True
            log.exception(
                "Internal error in request %s (%s %s)",
                one.request_id, one.scope.get("method"), printable(logged_path(one.path)),
            )  # fmt: skip
            await self._fault(one)
            if not one.begun:
                one.status = 500
        finally:
            self._end(one, broken=broken)

    async def _answered_unasked(self, one: _Exchange) -> bool:
        """Answer what needs neither the application nor an answer kept; return whether it was answered.

        An address too long, one with a slash too many, a refusal decided when the connection was routed, a client's
        page over its allowance, and ``OPTIONS``.
        """
        scope = one.scope
        target = len(scope.get("raw_path") or b"") + len(scope.get("query_string", b""))
        if target > URI_MAX_BYTES:
            one.api = True  # answered as the API answers
            await one.refuse(
                ApiError(
                    "uri_too_long",
                    f"The request's path and query have {target} bytes; this server reads at most {URI_MAX_BYTES}.",
                    details=[bound_detail(["path"], "uri_max_bytes", URI_MAX_BYTES, target, "bytes")],
                )
            )
            return True
        if one.api and len(one.path) > 1 and one.path.endswith("/"):
            if not await self._limited(one.client, one.refuse):
                await self._redirect(scope, one.send, one.request_id, one.state)
                one.status = 308
            return True
        refusal = None if one.connection is None else one.connection.refusal
        if refusal is not None:
            if one.api:
                one.state_limits("search")
            await one.refuse(refusal)
            return True
        if not one.api:
            asset = one.path.startswith(ASSETS_PREFIX)
            return not asset and await self._pages_used_up(one.client, one.answer)
        if scope["method"] == "OPTIONS":
            await self._options(scope, one.send, one.request_id, one.state)
            one.status = 204
            return True
        return False

    async def _answered_from_memory(self, one: _Exchange) -> bool:
        """Answer a ``GET`` of the API that the client or this worker holds the answer of; return whether it was."""
        if not (one.api and one.scope["method"] == "GET" and one.path.startswith(API_PREFIX)) or one.path in _LIVE:
            return False
        one.etag = etag = self.etag(one.scope)
        if one.admitted and self.held_for(one.scope, one.client) == "read":
            # Admitted as a search by a worker that did not hold its answer, and handed to this one, which does: a read
            # after all.
            self.limiter.give_back(one.client, "search")
            one.connection.release_admission()
        if names_tag(_header(one.scope, b"if-none-match"), etag):
            one.state["cache"] = "revalidated"
            if not await self._limited(one.client, one.refuse):
                self.monitor.answered_from("revalidated")
                one.state_limits("read")
                headers = [(b"etag", etag.encode()), (b"cache-control", CACHE_CONTROL), (b"vary", b"Accept-Encoding")]
                await one.begin(304, headers, None)
                await one.send({"type": "http.response.body", "body": b""})
            return True
        kept = self.kept_for(etag, one.client, searching=one.searching)
        if kept is not None:
            if await self._limited(one.client, one.refuse):
                return True
            one.state_limits("read")
        elif one.searching and self.cache.get(etag, count=False) is not None:
            # Kept for another client: charged and reported as the search it would have been.
            if not await self._admitted(one):
                return True
            kept = self.cache.get(etag)
            one.state_limits("search")
        if kept is None:
            return False
        one.state["answer_kept"] = True
        self.monitor.answered_from("memory")
        await one.finish(
            200,
            kept.headers,
            b"" if kept.packed and one.accepts_gzip else kept.body,
            kept.content if kept.packed else None,
            kept.zstd if kept.zstd is not None and _accepts(one.scope, "zstd") else None,
        )
        return True

    async def _admitted(self, one: _Exchange) -> bool:
        """Admit a search by its client's allowances, unless its connection's routing did; answer its refusal."""
        if one.admitted or one.own is not None:
            return True
        decided = self.admit_search(one.client)
        if isinstance(decided, ApiError):
            await one.refuse(decided)
            return False
        one.own = decided
        return True

    async def _ask(self, one: _Exchange, receive: Receive) -> None:
        """Have the application answer, within the client's allowances and the server's bounds, and keep its answer."""
        if one.api and one.path != HEALTH_PATH:
            if one.searching:
                if not await self._admitted(one):
                    return
            elif await self._limited(one.client, one.refuse):
                return
            if one.searching and self.sending > self.settings.sending_max_bytes:
                self.limiter.give_back(one.client, "search")  # refused for capacity
                self.limiter.take(one.client, "read")
                await one.refuse(
                    ApiError(
                        "server_busy",
                        f"The server is busy: it holds {self.sending} bytes of answers that their clients have not "
                        f"taken yet, more than its bound of {self.settings.sending_max_bytes}; retry in 5 s.",
                        headers={"Retry-After": "5"},
                    )
                )
                return
            one.state_limits("search" if one.searching else "read")
        replayed = await self._bounded_body(one.scope, receive, one.refuse)
        if replayed is None:
            return
        if one.searching and one.connection is not None:
            one.connection.request_arrived()  # its search counts in this worker from now on
        await self.app(one.scope, replayed, one.answer)
        if one.keeps is not None and one.etag is not None:
            self.cache.put(one.etag, one.keeps)

    def _end(self, one: _Exchange, *, broken: bool) -> None:
        """Count the request, give its places back, charge what it still owes and write its line of the log."""
        seconds = time.monotonic() - one.state["arrived"]
        gone = one.state.get("gone")
        if broken or one.status == CODES["internal_error"][0] or one.state.get("failed") or one.state.get("incomplete"):
            self.monitor.fault()
        elif gone is not None and gone.is_set():
            one.status = CLIENT_GONE
        if one.path != STATUS_PATH:
            self.monitor.request_ended(seconds, one.status)
        if one.own is not None:
            self.limiter.leave_search(one.own.place)
        if one.connection is not None:
            one.connection.release_admission()
        one.charge_work()
        if one.connection is not None:
            one.connection.release_search()
        raw = one.scope.get("raw_path") or one.path.encode("utf-8", "surrogateescape")
        given = _header(one.scope, b"x-request-id")
        # The client's address is not written: the proxy in front keeps it in its own log, for a bounded time
        # (deploy/Caddyfile), and the request id ties a line of one log to the other. Nor is a gene a page shows.
        access_log.info(
            "%s %s %d %.3fs %s%s%s", "HEAD" if one.head else one.scope.get("method"),
            printable(logged_path(raw.decode("latin-1"))), one.status, seconds, one.request_id,
            _why(one.status, one.state),
            "" if given is None or given == one.request_id else f" (client's id refused: {printable(given[:80])})",
        )  # fmt: skip

    async def _fault(self, one: _Exchange) -> None:
        """Answer a fault: ``500 internal_error`` if none has started, else close the connection (nothing raises)."""
        if not one.begun:
            try:
                await one.refuse(
                    ApiError(
                        "internal_error",
                        f"The server failed to answer this request; quote the request ID {one.request_id} when "
                        "reporting it.",
                    )
                )
            except Exception:  # noqa: BLE001 - the connection is closed instead; the fault is logged already
                log.warning(
                    "Request %s: its refusal could not be sent either; its connection is closed.", one.request_id
                )
            else:
                return
        if one.connection is not None:
            one.connection.abort()

    def admit_search(self, client: str) -> ApiError | Admission:
        """Admit a searching request by its client's allowances.

        Its allowances: a token of its searches, a balance of search time, and a place among its searches in progress
        (taken here, and given back when the request ends). The process model calls it when it routes a connection,
        before the search waits for a worker (``idtrack_web_api.server``); without it, the outer layer calls it.

        Args:
            client: The client's key.

        Returns:
            ApiError | Admission: The refusal (``429 rate_limited``, naming the allowance), or the admission (its place
            to give back when the request ends).
        """
        taken = self.limiter.take(client, "search")
        if taken is not None:
            again = RateLimiter.retry_after(taken.seconds)
            return ApiError(
                "rate_limited",
                f"{_whose(taken, 'searching requests')} is used up (it holds "
                f"{self.settings.rate_burst * _share(taken)} at most and fills again at "
                f"{self.settings.rate_per_minute * _share(taken)} per minute); retry in {again} s.",
                headers={"Retry-After": again},
                allowance="searches",
            )
        wait = self.limiter.search_wait(client)
        if wait is not None:
            again = RateLimiter.retry_after(wait)
            return ApiError(
                "rate_limited",
                "This client's balance of search time is used up (it holds "
                f"{self.settings.rate_search_burst_seconds:g} s at most and fills again at "
                f"{self.settings.rate_search_seconds:g} s per minute); retry in {again} s.",
                headers={"Retry-After": again},
                allowance="search_seconds",
            )
        place = self.limiter.enter_search(client)
        if place is None:
            self.limiter.give_back(client, "search")
            # A search in progress ends, on average, within the recent searches' mean time.
            again = RateLimiter.retry_after(self.monitor.mean_seconds())
            return ApiError(
                "rate_limited",
                f"This client already has {self.limiter.concurrent} searching requests in progress, as many as it may "
                f"(`rate_concurrent_searches`); send the next when one has been answered (searches take about "
                f"{again} s now).",
                headers={"Retry-After": again},
                allowance="concurrent_searches",
            )
        return Admission(client, place)

    async def _limited(self, client: str, refuse: Any) -> bool:
        """Take the client's token of a read; answer 429 and return whether it was refused."""
        taken = self.limiter.take(client, "read")
        if taken is not None:
            again = RateLimiter.retry_after(taken.seconds)
            await refuse(
                ApiError(
                    "rate_limited",
                    f"{_whose(taken, 'requests that read')} is used up (it holds "
                    f"{self.settings.rate_burst * READ_SHARE * _share(taken)} at most and fills again at "
                    f"{self.settings.rate_per_minute * READ_SHARE * _share(taken)} per minute); retry in {again} s.",
                    headers={"Retry-After": again},
                    allowance="reads",
                )
            )
            return True
        return False

    async def _pages_used_up(self, client: str, send: Send) -> bool:
        """Take the client's token of a page; answer ``429`` in a line of text and return whether it was refused."""
        taken = self.limiter.take(client, "page")
        if taken is None:
            return False
        again = RateLimiter.retry_after(taken.seconds)
        whose = "this address" if taken.network is None else f"the network {taken.network}"
        text = f"Too many pages were asked for from {whose} at once; try again in {again} s.\n".encode()
        headers = [
            (b"content-type", b"text/plain; charset=utf-8"),
            (b"content-length", str(len(text)).encode()),
            (b"cache-control", b"no-store"),
            (b"retry-after", again.encode()),
        ]
        await send({"type": "http.response.start", "status": 429, "headers": headers})
        await send({"type": "http.response.body", "body": text})
        return True

    def _final_headers(self, request_id: str, state: dict[str, Any]) -> list[tuple[bytes, bytes]]:
        return [
            (b"x-request-id", request_id.encode()),
            (b"server-timing", _server_timing(state)),
            *COMMON_HEADERS,
            (b"content-security-policy", API_POLICY),
            (b"content-length", b"0"),
        ]

    async def _redirect(self, scope: Scope, send: Send, request_id: str, state: dict[str, Any]) -> None:
        """Answer a path of the API that ends in ``/``: ``308`` to the same path without it (method and body kept).

        The address is the path as the client wrote it (its percent-encoding kept: an encoded ``?`` or line break stays
        encoded), without its final slashes.
        """
        query = scope.get("query_string", b"")
        raw = scope.get("raw_path") or scope["path"].encode("utf-8")
        to = raw.rstrip(b"/") or b"/"
        location = scope.get("root_path", "").encode("utf-8") + to + (b"?" + query if query else b"")
        headers = [(b"location", location), (b"cache-control", b"no-store"), *self._cors(scope)]
        headers += self._final_headers(request_id, state)
        await send({"type": "http.response.start", "status": 308, "headers": headers})
        await send({"type": "http.response.body", "body": b""})

    async def _options(self, scope: Scope, send: Send, request_id: str, state: dict[str, Any]) -> None:
        """Answer ``OPTIONS``: the methods the path takes, and the CORS preflight for an allowed origin."""
        methods = list(self.methods(scope["path"])) if self.methods is not None else []
        allow = ", ".join([*methods, "OPTIONS"]).encode()
        headers = [(b"allow", allow), *self._cors(scope)]
        if _header(scope, b"access-control-request-method") is not None and (
            self.any_origin or _header(scope, b"origin") in self.origins
        ):
            headers += [
                (b"access-control-allow-methods", allow),
                (b"access-control-allow-headers", b"Content-Type, Accept, If-None-Match, X-Request-ID"),
                (b"access-control-max-age", b"86400"),
            ]
        headers += self._final_headers(request_id, state)
        await send({"type": "http.response.start", "status": 204, "headers": headers})
        await send({"type": "http.response.body", "body": b""})

    async def _drain(self, receive: Receive, declared: int, limit: int) -> None:
        """Read and drop a refused body, when it is at most four times the bound, within the body's deadline.

        A connection closed with request bytes unread is reset by the kernel, and the client may then lose the answer
        that says why its body was refused; a body over four times the bound is not read (its client may see a reset).
        """
        if declared > DRAIN_FACTOR * limit:
            return
        with anyio.move_on_after(self.settings.body_seconds):
            while True:
                message = await receive()
                if message["type"] == "http.disconnect" or not message.get("more_body", False):
                    return

    async def _bounded_body(self, scope: Scope, receive: Receive, refuse: Any) -> Receive | None:
        """Read a request body up to its bound and deadline and replay it; answer 413 or 408 and return ``None``."""
        if scope.get("method") not in {"POST", "PUT", "PATCH"}:
            return receive
        bound = self.body_bound(scope["path"])
        limit: int = getattr(self.settings, bound)

        def too_large(given: int | None) -> ApiError:
            return ApiError(
                "payload_too_large",
                f"The request body is larger than {limit} bytes; send fewer identifiers per request.",
                details=[bound_detail(["body"], bound, limit, given, "bytes")],
            )

        declared = _header(scope, b"content-length")
        if declared is not None and declared.strip().isdigit() and int(declared) > limit:
            await self._drain(receive, int(declared), limit)
            await refuse(too_large(int(declared)))
            return None
        chunks: list[bytes] = []
        size = 0
        more = True
        try:
            with anyio.fail_after(self.settings.body_seconds):
                while more:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        scope["state"].setdefault("gone", threading.Event()).set()
                        return None
                    chunk = message.get("body", b"")
                    size += len(chunk)
                    if size > limit:
                        whole = not message.get("more_body", False)
                        if not whole:
                            await self._drain(receive, size + 1, limit)
                        await refuse(too_large(size if whole else None))
                        return None
                    chunks.append(chunk)
                    more = message.get("more_body", False)
        except TimeoutError:
            await refuse(
                ApiError(
                    "request_timeout",
                    f"The request's body did not arrive within {self.settings.body_seconds:g} s ({size} bytes came).",
                )
            )
            return None
        body = b"".join(chunks)
        replayed = False

        async def replay() -> Message:
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        return replay


def _why(status: int, state: dict[str, Any]) -> str:
    """Why a request was not answered as asked, for its line of the log: the error's code, and the allowance used up."""
    if status == CLIENT_GONE:
        return " client gone"
    if state.get("failed"):
        return f" internal_error ({state['failed']} of its list)"
    if state.get("incomplete"):
        return f" not_added ({state['incomplete']})"
    error = state.get("refused")
    if error is None or status < 400:
        return ""
    return f" {error.code}" + ("" if error.allowance is None else f" ({error.allowance})")


def _whose(taken: Wait, what: str) -> str:
    """Whose allowance a refusal names: the client's own, or its IPv6 network's that its clients share."""
    if taken.network is None:
        return f"This client's allowance of {what}"
    return f"The allowance of {what} that the clients of the IPv6 network {taken.network} share"


def _share(taken: Wait) -> int:
    return 1 if taken.network is None else NETWORK_SHARE


def _compressible(headers: Iterable[tuple[bytes, bytes]], body: bytes) -> bool:
    """Return whether an answer is sent compressed to a client that accepts it: its size and its type say so."""
    given = dict(headers)
    kind = given.get(b"content-type", b"")
    return len(body) >= COMPRESS_MIN_BYTES and kind.startswith(_COMPRESSED_TYPES) and b"content-encoding" not in given


def _gzip(body: bytes) -> bytes:
    return gzip.compress(body, compresslevel=5, mtime=0)


def _gzip_timed(body: bytes) -> tuple[bytes, float]:
    """Return the body compressed, and the thread's own seconds it took."""
    began = time.thread_time()
    packed = _gzip(body)
    return packed, time.thread_time() - began


_KEPT_HEADERS = frozenset({b"content-type", b"content-disposition", b"idtrack-version", b"idtrack-graph-digest"})


def _encoded(headers: dict[str, str]) -> list[tuple[bytes, bytes]]:
    return [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in headers.items()]


__all__ = [
    "API_POLICY",
    "API_PREFIX",
    "CACHE_CONTROL",
    "CONNECTION",
    "HEALTH_PATH",
    "SEARCH_PATH",
    "SEND_CHUNK",
    "SEND_MIN_RATE",
    "STATUS_PATH",
    "URI_MAX_BYTES",
    "AnswerCache",
    "Guard",
    "NotTakenError",
    "is_search",
    "names_tag",
    "page_policy",
    "printable",
]
