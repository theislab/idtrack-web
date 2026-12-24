"""The HTTP application: endpoints, error answers, bounds, and (optionally) the built frontend.

Every endpoint is under ``/api/v1``. A success is JSON (a batch also as TSV); every failure is
``{"error": {...}}`` (:py:class:`idtrack_web_api.schemas.ErrorResponse`) with a stable code
(:py:data:`idtrack_web_api.errors.CODES`). Results are IDTrack's ``to_dict()`` written as JSON as they are: no
value is rounded, renamed or reformatted on the way. Every response carries ``Server-Timing``: the server's own time
on the request (``app``), and for a request that searched, the time it waited for its worker's search thread
(``queue``) and the search's own time (``search``), in milliseconds.
"""

import asyncio
import collections
import functools
import gzip
import hashlib
import json
import logging
import re
import sys
import threading
import time
from collections.abc import AsyncIterator, Callable, Collection, Iterable, Iterator, Mapping
from contextlib import asynccontextmanager, contextmanager
from importlib import metadata, resources
from pathlib import Path
from typing import Annotated, Any, Literal, TypeVar
from urllib.parse import unquote_to_bytes

import anyio
import pydantic
from fastapi import Depends, FastAPI, Query, Request
from fastapi import Path as PathParam
from fastapi.exceptions import RequestValidationError
from fastapi.responses import Response
from fastapi.routing import APIRoute
from pydantic import BeforeValidator
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.routing import Match

import idtrack_web_api
from idtrack_web_api import (
    around,
    changes,
    clients,
    contract,
    docs,
    examples,
    history,
    kept,
    lineages,
    schemas,
    service,
    writing,
)
from idtrack_web_api import crosswalks as crosswalk_files
from idtrack_web_api.adapter import (
    FORMAT_VERSION,
    InputRefusedError,
    Joined,
    Readings,
    TooManyReadingsError,
    from_release_argument,
    idtrack_commit,
    idtrack_version,
    organism_aliases,
    release_dates,
    release_dates_provenance,
    released_graphs,
    write_table,
)
from idtrack_web_api.config import DOCS_URL, Settings
from idtrack_web_api.errors import ApiError, bound_detail, error_json, listed
from idtrack_web_api.frontend import (
    PAGE_NAMES,
    SITE_TEXT_CACHE,
    Frontend,
    accepts_gzip,
    early_conversion,
    frame_of,
    prefers_html,
    quoted_address,
    robots_txt,
    sitemap_xml,
)
from idtrack_web_api.graphs import LoadedGraph, Registry, package_version
from idtrack_web_api.guard import (
    API_PREFIX,
    CONNECTION,
    SEND_MIN_RATE,
    STATUS_PATH,
    URI_MAX_BYTES,
    Guard,
    names_tag,
)
from idtrack_web_api.lanes import Lanes, StoppedError, kind_of
from idtrack_web_api.limits import NETWORK_SHARE, READ_SHARE, RateLimiter
from idtrack_web_api.monitor import CACHE_SECONDS, LoadMonitor
from idtrack_web_api.vocabulary import vocabulary

log = logging.getLogger("idtrack_web_api")

T = TypeVar("T")
#: The most problems an ``invalid_request`` answer lists (the message says how many more there were).
DETAILS_MAX = 20
#: An id with its version (``ENSG00000141510.18``): its lineage is its stable id's.
_VERSIONED = re.compile(r"^[A-Za-z0-9_]+\.[0-9]+$")
_DIGITS = re.compile(r"[0-9]{1,9}")
#: The page of one organism's graph (``web/src/lib/routes.ts``), its name as the path writes it.
ORGANISM_PAGE = re.compile(r"^/organisms/([^/]+)/?$")
#: The page of one gene id in one organism's graph (``web/src/lib/routes.ts``): the organism's name and the gene id as
#: the path writes them (a gene id's version holds a dot, so its page is never taken for a file of the build).
GENE_PAGE = re.compile(r"^/organisms/([^/]+)/genes/([^/]+)/?$")
#: JSON's names of the types of Python's values, for messages about a body.
_JSON_TYPES = {
    "dict": "an object", "list": "an array", "str": "a string", "int": "a number", "float": "a number",
    "bool": "`true` or `false`", "NoneType": "`null`",
}  # fmt: skip
#: The query parameters that carry an identifier or a name (refused as ``invalid_identifier``, as in a body).
_TEXT_PARAMETERS = frozenset({"identifier", "name", "gene"})
#: A ``Host`` header the API writes into absolute links (``/llms.txt``) when no ``public_url`` is set: a name or an
#: address, with a port.
_HOST = re.compile(r"[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?|\[[0-9A-Fa-f:.]{2,45}\](:[0-9]{1,5})?")


def _json_bytes(data: Any) -> bytes:
    """Write JSON exactly: floats as their shortest round-trip text, no NaN or infinity, UTF-8."""
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def too_large(error: writing.TooLargeError, advice: tuple[str, str | None]) -> ApiError:
    """Return the refusal of an answer that passed ``response_max_bytes`` while it was written.

    Args:
        error: Where writing stopped.
        advice: What in the request can make the answer smaller (it depends on the endpoint and its arguments), in
            words, and the argument to change (:py:func:`advice_of`).

    Returns:
        ApiError: ``response_too_large``, its ``argument`` the one to change where there is one.
    """
    words, argument = advice
    return ApiError(
        "response_too_large",
        f"The answer is larger than the {error.limit} bytes this server sends (writing it stopped at {error.written} "
        f"bytes); {words}.",
        argument=argument,
    )


def advice_of(*, identifiers: int = 1, explain: bool = False) -> tuple[str, str | None]:
    """Return what can make an answer smaller, for the request that was sent.

    Args:
        identifiers: The identifiers the request holds (a batch: more than one).
        explain: Whether it asked for the paths.

    Returns:
        tuple[str, str | None]: The advice in words, and the argument to change first (``explain``: the paths are most
        of an answer; else ``identifiers`` for a batch; ``None`` where nothing helps).
    """
    ways = []
    if explain:
        ways.append("ask without `explain` (the paths are most of the answer)")
    if identifiers > 1:
        ways.append("send fewer identifiers per request")
    if ways:
        return " or ".join(ways), "explain" if explain else "identifiers"
    return "no argument of this request makes it smaller, so the same request gives the same error again", None


def utf8_query(query: bytes) -> None:
    """Refuse a query whose parameters are not UTF-8 once percent-decoded (as a body that is not UTF-8 is refused).

    Args:
        query: The query string, as sent.

    Raises:
        ApiError: ``invalid_identifier`` for an identifier or a name, ``invalid_request`` for any other parameter.
    """
    for part in query.split(b"&"):
        name, _, value = part.partition(b"=")
        key = unquote_to_bytes(name.replace(b"+", b" ")).decode("utf-8", "replace")
        for what, raw in (("name", name), ("value", value)):
            try:
                unquote_to_bytes(raw.replace(b"+", b" ")).decode("utf-8")
            except UnicodeDecodeError as error:
                code = "invalid_identifier" if what == "value" and key in _TEXT_PARAMETERS else "invalid_request"
                raise ApiError(
                    code,
                    f"The {what} of the query parameter {key!r} is not UTF-8 once percent-decoded (byte {error.start} "
                    "cannot be read); send UTF-8, percent-encoded.",
                    argument=key if what == "value" else None,
                ) from None


def _whole_text(value: Any, bounds: str = "") -> Any:
    """Read a whole number of the query: the one reader of every one.

    Digits only (``115``; not ``115.0``, ``1e2``, `` 115`` or ``+115``); *bounds* names its range in the message
    (`` from 0 to 999999999``).
    """
    if isinstance(value, str):
        if not _DIGITS.fullmatch(value):
            msg = f"must be a whole number{bounds}, written in digits only, not {json.dumps(value)[:80]}"
            raise ValueError(msg)
        return int(value)
    return value


def _release_text(value: Any) -> Any:
    """Read a release of the query (:py:func:`_whole_text`, with the releases' range)."""
    return _whole_text(value, f" from 0 to {schemas.RELEASE_MAX}")


def _boolean_text(value: Any) -> Any:
    """Read a boolean of the query: ``true`` or ``false`` only (as JSON writes them)."""
    if isinstance(value, str):
        if value not in {"true", "false"}:
            msg = f"must be `true` or `false`, not {json.dumps(value)[:80]}"
            raise ValueError(msg)
        return value == "true"
    return value


def _from_release_text(value: Any) -> Any:
    """Read a release or a range of the query: digits are a release (:py:func:`_release_text`); other text is passed on.

    A text that is not a release (a range, ``infer``) is IDTrack's to read
    (:py:func:`idtrack_web_api.adapter.from_release_argument`), which answers what it does not read.
    """
    if isinstance(value, str) and value.isascii() and value.isdigit():
        release = int(value)
        if release > schemas.RELEASE_MAX:
            msg = f"must be a release from 0 to {schemas.RELEASE_MAX}, or a range of releases, not {value[:80]}"
            raise ValueError(msg)
        return release
    return value


def _from_release_query(text: str) -> Any:
    return Annotated[
        int | str | None,
        BeforeValidator(_from_release_text),
        Query(description=text, examples=["93", "92-94", "infer"]),
    ]


def _release_query(first: str, *rules: str) -> Any:
    return Annotated[
        int | None,
        BeforeValidator(_release_text),
        Query(ge=0, le=schemas.RELEASE_MAX, description=schemas.points(first, *rules, *schemas.RELEASE_RULES)),
    ]


def _boolean_query(text: str) -> Any:
    return Annotated[bool, BeforeValidator(_boolean_text), Query(description=text)]


def _incomplete(results: Iterable[dict[str, Any]]) -> int:
    """Return how many answers lack a part that the API adds: the request is then a fault, and its answer not kept."""
    return sum(bool(result["not_added"]) for result in results)


def _joined(graph: LoadedGraph, joined: Joined, arguments: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    """Return a join as JSON data, with what its request asked for beside IDTrack's report, and note what it lacks."""
    answer = {
        "organism": graph.organism,
        "arguments": arguments,
        "join": joined.body(),
        "display_names": joined.display_names,
        "each_identifier": graph.graph.each_identifier(joined) if arguments["each_identifier"] else None,
        "certainty": joined.certainty if arguments["certainty"] else None,
        "not_added": joined.parts.missing,
    }
    state["incomplete"] = joined.incomplete()
    return answer


def _request_id(request: Request) -> str:
    return str(request.scope.get("state", {}).get("request_id", "none"))


def _error_response(request: Request, error: ApiError) -> Response:
    request.scope.setdefault("state", {})["refused"] = error  # for the log's line of the request (Guard)
    return Response(
        content=error_json(error, _request_id(request)),
        status_code=error.status,
        media_type="application/json",
        headers=error.headers,
    )


def _location(raw: tuple[Any, ...] | list[Any]) -> list[str | int]:
    return [p if isinstance(p, int) and not isinstance(p, bool) else str(p) for p in raw]


def _json_type(value: Any) -> str:
    """Return the JSON type of a value as words (a query's value is text)."""
    return _JSON_TYPES.get(type(value).__name__, "that")


def _plural(count: Any, one: str) -> str:
    return f"{count} {one}" + ("" if count == 1 else "s")


#: A whole number, as each place writes it: a query in digits, a body as a JSON number.
_WHOLE = {
    True: "must be a whole number, written in digits only",
    False: "must be a whole number written as a JSON number (such as 115)",
}
#: The kinds of problem whose value is outside a set: the value is quoted (it has the right type), and the set listed.
_CHOICES = frozenset({"literal_error", "enum"})

#: The words of a value that was not sent.
_MISSING = "is required"
#: The API's words for each kind of validation problem (pydantic's ``type``): a function of the problem's context, of
#: what was sent (``sent``: "not a string", or the value itself where it is a query's text or one outside a set), of
#: the validator's own text without its prefix, and of whether it is in the query (or the path).
_PROBLEM_WORDS: dict[str, Callable[[dict[str, Any], str, str, bool], str]] = {
    "value_error": lambda _ctx, _sent, text, _query: text,
    "int_type": lambda _ctx, sent, _text, query: f"{_WHOLE[query]}, {sent}",
    "int_parsing": lambda _ctx, sent, _text, query: f"{_WHOLE[query]}, {sent}",
    "int_from_float": lambda _ctx, sent, _text, query: f"{_WHOLE[query]}, {sent}",
    "bool_type": lambda _ctx, sent, _text, _query: f"must be `true` or `false`, {sent}",
    "bool_parsing": lambda _ctx, sent, _text, _query: f"must be `true` or `false`, {sent}",
    "string_type": lambda _ctx, sent, _text, _query: f"must be a string, {sent}",
    "list_type": lambda _ctx, sent, _text, _query: f"must be an array, {sent}",
    "missing": lambda _ctx, _sent, _text, _query: _MISSING,
    "too_short": lambda ctx, _sent, _text, _query: (
        f"must hold at least {_plural(ctx.get('min_length'), 'item')}, not {ctx.get('actual_length')}"
    ),
    "too_long": lambda ctx, _sent, _text, _query: (
        f"must hold at most {_plural(ctx.get('max_length'), 'item')}, not {ctx.get('actual_length')}"
    ),
    "string_too_short": lambda ctx, _sent, _text, _query: (
        f"must have at least {_plural(ctx.get('min_length'), 'character')}"
    ),
    "string_too_long": lambda ctx, _sent, _text, _query: (
        f"must have at most {_plural(ctx.get('max_length'), 'character')}"
    ),
    "literal_error": lambda ctx, sent, _text, _query: (
        f"must be {str(ctx.get('expected', '')).replace(chr(39), '`')}, {sent}"
    ),
    "enum": lambda ctx, sent, _text, _query: f"must be {str(ctx.get('expected', '')).replace(chr(39), '`')}, {sent}",
    "greater_than_equal": lambda ctx, _sent, _text, _query: f"must be at least {ctx.get('ge')}",
    "less_than_equal": lambda ctx, _sent, _text, _query: f"must be at most {ctx.get('le')}",
}
_EXPECTED = re.compile(r"'((?:[^'\\]|\\.)*)'")


def choices_of(error: dict[str, Any]) -> list[str] | None:
    """Return the values a problem's set accepts (an enumeration or literal), as the validator lists them, or ``None``.

    Args:
        error: One problem as pydantic reports it.

    Returns:
        list[str] | None: The values, for a value outside a set; ``None`` for any other problem.
    """
    if str(error.get("type", "")) not in _CHOICES:
        return None
    return _EXPECTED.findall(str((error.get("ctx") or {}).get("expected", ""))) or None


def problem_text(error: dict[str, Any]) -> str:
    """Return a validation problem in the API's own words: what the value must be, and what was sent instead.

    The validator's own wording (its type names, ``Value error,``, ``after validation``) never reaches a message: each
    kind of problem is written by :py:data:`_PROBLEM_WORDS`, and a problem of another kind keeps the validator's text
    without those words.

    Args:
        error: One problem as pydantic reports it (``type``, ``loc``, ``msg``, ``input``, ``ctx``).

    Returns:
        str: The problem, without the name of the value (the caller writes where it is).
    """
    given = error.get("input")
    in_query = (error.get("loc") or ("",))[0] in {"query", "path"}
    kind = str(error.get("type", ""))
    # A query's value is always text: it is quoted. So is a value of the body of the right type outside a set.
    quoted = in_query or (kind in _CHOICES and isinstance(given, (str, int, float, bool)) and given is not None)
    sent = f"not {json.dumps(given, ensure_ascii=False)[:80]}" if quoted else f"not {_json_type(given)}"
    text = str(error.get("msg", "")).removeprefix("Value error, ").replace(" after validation", "")
    words = _PROBLEM_WORDS.get(kind)
    return text if words is None else words(error.get("ctx") or {}, sent, text, in_query)


def _problems(errors: list[Any], prefix: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    """Return the validator's problems as the API lists them: where each is, and the problem in the API's words."""
    return [{"location": [*prefix, *_location(e.get("loc", ()))], "message": problem_text(e)} for e in errors]


def _where(location: list[Any]) -> str:
    """Return where a problem is, in words.

    For example ```to_release` in the query``, or ``item 3 (from 0) of `identifiers` in the body``.
    """
    if len(location) < 2 or location[0] not in {"query", "path", "body"}:
        return f"`{'.'.join(map(str, location))}`"
    names = [str(p) for p in location[1:] if not isinstance(p, int)]
    items = [p for p in location[1:] if isinstance(p, int)]
    where = f"`{'.'.join(names)}` in the {location[0]}"
    return f"item {items[-1]} (from 0) of {where}" if items else where


def _problem(detail: dict[str, Any]) -> str:
    """Return a problem as a clause: what is missing (``the query needs `identifier```), or what a value must be."""
    location, message = detail["location"], str(detail["message"]).rstrip(".")
    if message == _MISSING and len(location) == 2:
        return f"the {location[0]} needs `{location[1]}`"
    return f"{_where(location)} {message}"


def _argument(details: list[dict[str, Any]]) -> str | None:
    """Return the one argument every problem is about (``query``/``path``/``body`` and a name), else ``None``."""
    names = {
        str(d["location"][1])
        for d in details
        if len(d["location"]) > 1 and d["location"][0] in {"query", "path", "body"}
    }
    if len(names) == 1 and all(len(d["location"]) > 1 for d in details):
        return names.pop()
    return None


def invalid_request_error(problems: list[dict[str, Any]], allowed: list[str] | None = None) -> ApiError:
    """Return ``invalid_request`` for problems: at most :py:data:`DETAILS_MAX` listed, the rest counted.

    Args:
        problems: ``{"location": [...], "message": ...}`` each.
        allowed: The values the one argument at fault accepts, where they can be listed (a set's values, a body's
            keys); kept only when every problem is about that argument.

    Returns:
        ApiError: The error, with ``argument`` when every problem is about one argument, and then ``allowed``.
    """
    shown = problems[:DETAILS_MAX]
    parts = [_problem(d) for d in shown]
    more = len(problems) - len(shown)
    if more:
        parts.append(f"and {more} more")
    argument = _argument(problems)
    return ApiError(
        "invalid_request",
        f"{parts[0][0].upper()}{'; '.join(parts)[1:]}.",
        argument=argument,
        allowed=allowed if argument is not None else None,
        details=shown,
    )


def validation_error(errors: list[Any], prefix: tuple[str, ...] = ()) -> ApiError:
    """Return ``invalid_request`` for the validator's problems, with the set's values where one value is outside it.

    Args:
        errors: The problems as pydantic reports them.
        prefix: Where they are (``("body",)`` for a body's).

    Returns:
        ApiError: The error.
    """
    choices = [choices_of(e) for e in errors]
    allowed = choices[0] if len(errors) == 1 else None
    return invalid_request_error(_problems(errors, prefix), allowed)


#: The deepest nesting of arrays and objects a request's body may have (a batch needs three: the object, the list of
#: identifiers, nothing deeper); deeper is refused before the body is parsed.
BODY_DEPTH_MAX = 32
#: The media type of a list sent as text.
TEXT = "text/plain"
#: A string of a JSON text, read once from its start whatever it holds: nothing is given back (``*+``), and a string
#: that is never closed runs to the text's end, so that no later quote starts the reading again.
_JSON_STRING = re.compile(r'"(?:[^"\\]|\\.)*+(?:"|\\?\Z)', re.DOTALL)


def _nesting_exceeds(text: str, limit: int) -> bool:
    """Whether a JSON text nests arrays and objects deeper than ``limit``, read in linear time (strings left out).

    The parser's own recursion is no bound: how deep it goes before it fails differs between Python's versions.
    """
    brackets = _JSON_STRING.sub("", text)
    opening = brackets.count("[") + brackets.count("{")
    if opening <= limit:
        return False
    depth = 0
    for character in brackets:
        if character in "[{":
            depth += 1
            if depth > limit:
                return True
        elif character in "]}":
            depth -= 1
    return False


def _no_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    keys = [k for k, _ in pairs]
    if len(set(keys)) != len(keys):
        repeated = sorted({k for k, n in collections.Counter(keys).items() if n > 1})
        msg = f"the keys {listed(repeated, DETAILS_MAX)} are given more than once in one object"
        raise ValueError(msg)
    return dict(pairs)


def _no_constant(name: str) -> Any:
    msg = f"{name} is not a JSON number"
    raise ValueError(msg)


def _check_media(content_type: str, content_encoding: str | None, *, lines: bool) -> str:
    """Return the body's media type, or refuse it: JSON, or where the endpoint takes a list as text, plain text.

    Args:
        content_type: The ``Content-Type`` header.
        content_encoding: The ``Content-Encoding`` header (``None``: not sent).
        lines: Whether the endpoint takes a list as text, one identifier a line.

    Returns:
        str: ``application/json`` or ``text/plain``.

    Raises:
        ApiError: ``unsupported_media_type``.
    """
    msg = "unsupported_media_type"
    codings = [c.strip().lower() for c in (content_encoding or "").split(",") if c.strip()]
    if any(c != "identity" for c in codings):
        raise ApiError(
            msg,
            f"The body is sent with `Content-Encoding: {content_encoding}`; this server reads bodies uncompressed "
            "only: send it without `Content-Encoding` (or as `identity`).",
        )
    media, _, parameters = content_type.partition(";")
    kind = media.strip().lower()
    if kind != "application/json" and not (lines and kind == TEXT):
        got = f"got {json.dumps(kind or 'no type')}"
        if lines:
            raise ApiError(
                msg,
                "Send the list as JSON (`Content-Type: application/json`) or as text, one identifier a line "
                f"(`Content-Type: text/plain`; with curl `--data-binary @genes.txt`: `-d` joins the lines); {got}.",
            )
        raise ApiError(msg, f"The body must be JSON with the header `Content-Type: application/json`; {got}.")
    # A text of ASCII alone is UTF-8 too.
    accepted = {"utf-8", "utf8"} | ({"us-ascii"} if kind == TEXT else set())
    for parameter in parameters.split(";"):
        name, _, value = parameter.partition("=")
        if name.strip().lower() == "charset" and value.strip().strip('"').lower() not in accepted:
            raise ApiError(msg, f"The body is read as UTF-8; it declares charset={json.dumps(value.strip())}.")
    return kind


def _decoded(body: bytes) -> str:
    """Return a body's text, without the byte order mark that a reader may ignore (RFC 8259, 8.1)."""
    try:
        return body.decode("utf-8").removeprefix("\ufeff")
    except UnicodeDecodeError as error:
        msg = f"it is not UTF-8 (byte {error.start} cannot be read)"
        raise _body_error(msg) from None


def _body_error(message: str) -> ApiError:
    return ApiError(
        "invalid_request",
        f"The body is not valid: {message}.",
        details=[{"location": ["body"], "message": message}],
    )


def read_lines(body: bytes) -> list[str]:
    """Read a list sent as text: one identifier a line, empty lines left out.

    Args:
        body: The bytes, UTF-8 with any line end.

    Returns:
        list[str]: The lines, each without its line end.

    Raises:
        ApiError: ``invalid_request`` for a body that is not UTF-8 or holds no identifier.
    """
    text = _decoded(body).replace("\r\n", "\n").replace("\r", "\n")
    found = [line for line in text.split("\n") if line.strip()]
    if not found:
        msg = "it holds no identifier (one a line)"
        raise _body_error(msg)
    return found


def read_json_body(
    body: bytes, model: type[pydantic.BaseModel], counted: Callable[[dict[str, Any]], None] | None = None
) -> Any:
    """Read a JSON body as the API reads every one: UTF-8, strictly, into *model*; refuse with a 4xx else.

    The body is decoded as UTF-8 (RFC 8259), parsed without NaN or infinity, with
    no key given twice in one object, no number of more than 4,300 digits and no nesting deeper than Python's parser
    reads; an unknown key is refused before the model reads the rest (so that a body of many unknown keys costs no
    more than its parse), and so is a list longer than its bound (*counted*: the model makes a problem of every item of
    a wrong type, so what a list costs is bounded by the items it may have, not by the body's bytes); the model's
    problems are listed (at most :py:data:`DETAILS_MAX`).

    Args:
        body: The bytes.
        model: The body's model.
        counted: Refuses the body's object where one of its lists is longer than its bound (``None``: it has none).

    Returns:
        Any: The model's instance.

    Raises:
        ApiError: ``invalid_request`` or ``unknown_parameter``.
    """
    text = _decoded(body)
    if _nesting_exceeds(text, BODY_DEPTH_MAX):
        msg = "it is nested more deeply than the server reads"
        raise _body_error(msg)
    try:
        data = json.loads(text, object_pairs_hook=_no_duplicates, parse_constant=_no_constant)
    except json.JSONDecodeError as error:
        msg = f"it is not JSON ({error.msg} at character {error.pos})"
        raise _body_error(msg) from None
    except RecursionError:
        msg = "it is nested more deeply than the server reads"
        raise _body_error(msg) from None
    except ValueError as error:  # a key given twice, NaN or infinity, a number too long to read
        if str(error).startswith("Exceeds the limit"):  # Python's bound on the digits of an integer it reads
            msg = f"it holds a number of more than {sys.get_int_max_str_digits()} digits"
            raise _body_error(msg) from None
        raise _body_error(str(error)) from None
    if not isinstance(data, dict):
        msg = f"it must be a JSON object, not {_JSON_TYPES.get(type(data).__name__, 'that')}"
        raise _body_error(msg)
    unknown = [k for k in data if k not in model.model_fields]
    if unknown:  # the same mistake as a query parameter the endpoint does not take: the same code
        msg = "unknown_parameter"
        raise ApiError(
            msg,
            f"The body holds {'a key' if len(unknown) == 1 else 'keys'} the endpoint does not take: "
            f"{listed(unknown, DETAILS_MAX)}; it takes {listed(list(model.model_fields))}."
            f"{_page_names(unknown, model.model_fields)}",
            argument=unknown[0],
            allowed=list(model.model_fields),
            details=[
                {"location": ["body", k], "message": "is a key the body does not take"} for k in unknown[:DETAILS_MAX]
            ],
        )
    if counted is not None:
        counted(data)
    try:
        return model.model_validate(data)
    except pydantic.ValidationError as error:
        raise validation_error(list(error.errors()), ("body",)) from None


def _page_names(unknown: list[str], takes: Collection[str]) -> str:
    """Say what the API calls an argument that a page's address names in short (:py:data:`PAGE_NAMES`)."""
    found = [f"`{name}` is `{PAGE_NAMES[name]}` here" for name in unknown if PAGE_NAMES.get(name) in takes]
    return f" The site's pages use shorter names: {', '.join(found)}." if found else ""


@contextmanager
def _measured(timing: dict[str, float], name: str) -> Iterator[None]:
    """Add what a step takes to a request's times (``Server-Timing``)."""
    began = time.monotonic()
    try:
        yield
    finally:
        timing[name] = timing.get(name, 0.0) + time.monotonic() - began


#: The endpoints that answer a request without a target release exactly as one that gives the snapshot release (the
#: others quote the request in their answer).
_SNAPSHOT_IMPLIED = frozenset({"convert", "final_databases"})


#: The endpoints whose body is read up to ``list_body_max_bytes`` (the dating's, up to ``body_max_bytes``).
_BOUNDED_LISTS = frozenset({"convert_batch", "join"})


def _declared_defaults(route: APIRoute) -> frozenset[tuple[bytes, bytes]]:
    """Return the query parameters of an endpoint at their declared defaults, each as a client writes it out."""
    given = {p.alias: p.default for p in route.dependant.query_params if isinstance(p.default, (int, str))}
    written = {name: str(value).lower() if isinstance(value, bool) else str(value) for name, value in given.items()}
    return frozenset((name.encode(), value.encode()) for name, value in written.items())


def create_app(  # noqa: PLR0915 - every endpoint, in one place
    settings: Settings, registry: Registry, monitor: LoadMonitor | None = None
) -> FastAPI:
    """Make the application over loaded graphs.

    Args:
        settings: The server's settings.
        registry: The loaded graphs.
        monitor: The load monitor shared with the outer layer (``None``: one of its own).

    Returns:
        FastAPI: The application without its outer layer (:py:func:`asgi_app` returns what a server runs).
    """
    lanes = Lanes(settings.queue_max)
    monitor = monitor or LoadMonitor(settings.workers)
    # The last reports of joins this worker made, for their table and page (idtrack_web_api.kept).
    kept_reports = kept.KeptReports()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        # The search threads belong to this worker (made after the fork); so do its row of the load table and its
        # sampler.
        lanes.reset()
        monitor.start_sampler()
        try:
            yield
        finally:
            lanes.close()
            monitor.stop_sampler()
            monitor.detach()

    app = FastAPI(
        title="IDTrack web API",
        version=idtrack_web_api.__version__,
        summary="Gene identifiers through Ensembl releases, assemblies and external databases.",
        description=contract.DESCRIPTION,
        openapi_url=f"{API_PREFIX}/openapi.json",
        docs_url=None,
        redoc_url=None,
        openapi_tags=[
            {"name": "conversion", "description": "Identifiers converted between releases and databases."},
            {"name": "names", "description": "Names of external databases and the genes they name."},
            {"name": "organisms", "description": "What each loaded graph holds."},
            {"name": "server", "description": "The server: health, load, versions, the meanings of codes, bounds."},
        ],
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.registry = registry
    app.state.lanes = lanes
    app.state.monitor = monitor
    version_body = _json_bytes(_version(registry, settings))
    health_body = _json_bytes(
        {
            "status": "ok",
            "organisms": list(registry.graphs),
            "version": idtrack_web_api.__version__,
            "commit": settings.commit,
        }
    )
    vocabulary_body = _json_bytes(vocabulary())
    releases_body = _json_bytes({"releases": release_dates(), "table": release_dates_provenance()})
    changes_body = _json_bytes(changes.body())
    limits_body = _json_bytes(limits(settings))
    organisms_body = _json_bytes(
        {
            "organisms": [g.description for g in registry.graphs.values()],
            "names": [
                {"organism": organism, "aliases": list(organism_aliases(organism))} for organism in registry.graphs
            ],
        }
    )
    databases_bodies = {
        organism: _json_bytes({"organism": organism, **graph.graph.databases()})
        for organism, graph in registry.graphs.items()
    }
    graphs_load: list[dict[str, Any]] = [
        {"organism": g.organism, "file_bytes": g.entry.file.size} for g in registry.graphs.values()
    ]
    graphs_bytes = sum(g.entry.file.size for g in registry.graphs.values())
    status_cache: dict[str, Any] = {"at": -float("inf"), "body": b""}
    # Computed before the fork, once per graph (the workers inherit them): the lineages, which the publisher read (the
    # store's lineages file of each graph), and the count of their ids by the release that lists each first.
    lineage_tables: dict[str, lineages.Table] = {}
    layers_bodies: dict[str, bytes] = {}
    for g in registry.graphs.values():
        lineages_file = lineages.read(g.lineages, g.entry)
        lineage_tables[g.organism] = lineages.table(lineages_file)
        layers_bodies[g.organism] = _json_bytes(lineages.layers(lineages_file))
        del lineages_file
    last_releases = {o: graph.graph.identity().snapshot_release for o, graph in registry.graphs.items()}
    # What the served pages ask before a visitor chose anything (filled where the server serves them).
    app.state.examples = []
    # The lineages' answers the site's pages ask for, the default and the largest, written and compressed now (the
    # workers inherit them); any other is cut when asked (:py:func:`lineages.body_bytes`) and kept among the last few.
    lineage_answers: dict[tuple[str, int], tuple[bytes, bytes | None]] = {}
    for held_organism, lineage_table in lineage_tables.items():
        for asked in lineages.PREPARED_LIMITS:
            families = lineage_table.families_within(asked)
            if (held_organism, families) not in lineage_answers:
                prepared = lineages.body_bytes(lineage_table, families)
                packed = gzip.compress(prepared, compresslevel=5, mtime=0)
                lineage_answers[held_organism, families] = (prepared, packed)
    # The answers that are the same for every client, by their addresses.
    app.state.fixed = [
        *(
            f"{API_PREFIX}{path}"
            for path in ("", "/organisms", "/version", "/changes", "/vocabulary", "/releases", "/limits")
        ),
        f"{API_PREFIX}/openapi.json",
        *(
            f"{API_PREFIX}/organisms/{organism}{path}"
            for organism in registry.graphs
            for path in ("", "/databases", "/history", "/layers", "/crosswalks")
        ),
    ]
    lineage_recent: collections.OrderedDict[tuple[str, int], tuple[bytes, bytes | None]] = collections.OrderedDict()
    history_bodies = {organism: _json_bytes(history.compute(graph)) for organism, graph in registry.graphs.items()}
    crosswalk_bodies = {
        organism: _json_bytes(
            {
                "organism": organism,
                "content_digest": graph.graph.identity().content_digest,
                "files": []
                if graph.crosswalks is None
                else crosswalk_files.listing(graph.crosswalks, settings.graphs_url),
            }
        )
        for organism, graph in registry.graphs.items()
    }

    # ---------------------------------------------------------------------------------------------------------------
    # Errors

    def methods_at(path: str) -> list[str]:
        """Return the methods the API's routes take at a path (``HEAD`` with every ``GET``)."""
        found: list[str] = []
        scope = {"type": "http", "path": path, "method": "", "root_path": ""}
        for route in app.routes:
            if getattr(route, "name", "") == "frontend":
                continue
            match, _ = route.matches(scope)
            if match != Match.NONE:
                found += sorted(getattr(route, "methods", None) or ())
        if "GET" in found and "HEAD" not in found:
            found.append("HEAD")
        return list(dict.fromkeys(found))

    app.state.methods_at = methods_at

    def endpoint_at(method: str, path: str) -> tuple[APIRoute | None, dict[str, str]]:
        """Return the endpoint that answers a request, with the parts of its path (none: no endpoint does)."""
        scope = {"type": "http", "path": path, "method": method, "root_path": ""}
        for route in app.routes:
            if isinstance(route, APIRoute):
                match, found = route.matches(scope)
                if match == Match.FULL:
                    return route, found["path_params"]
        return None, {}

    declared: dict[str, frozenset[tuple[bytes, bytes]]] = {}  # by the endpoint, read once each

    def defaults_at(path: str) -> frozenset[tuple[bytes, bytes]]:
        """Return the query parameters of the ``GET`` at a path, each at the value that asks for nothing new."""
        route, parts = endpoint_at("GET", path)
        if route is None:
            return frozenset()
        if route.unique_id not in declared:
            declared[route.unique_id] = _declared_defaults(route)
        plain = declared[route.unique_id]
        graph = registry.graphs.get(parts.get("organism", ""))
        if graph is None or route.operation_id not in _SNAPSHOT_IMPLIED:
            return plain
        return plain | {(b"to_release", str(graph.graph.identity().snapshot_release).encode())}

    app.state.defaults_at = defaults_at

    def body_bound_at(path: str) -> str:
        """Return the bound of the body of a ``POST`` at a path, by its key in ``/limits``."""
        route, _ = endpoint_at("POST", path)
        return "list_body_max_bytes" if route is not None and route.operation_id in _BOUNDED_LISTS else "body_max_bytes"

    app.state.body_bound_at = body_bound_at

    reference = (
        " The guide and the reference for people, with a form per endpoint: `/docs/api`." if settings.static_dir else ""
    )

    def no_endpoint(path: str) -> ApiError:
        return ApiError(
            "not_found",
            f"There is no endpoint {path}. The API's endpoints are under {API_PREFIX}: `GET {API_PREFIX}` lists them "
            f"all, and `{API_PREFIX}/openapi.json` describes them.{reference}",
        )

    app.state.no_endpoint = no_endpoint

    def not_allowed(request: Request, methods: list[str]) -> ApiError:
        return ApiError(
            "method_not_allowed",
            f"{request.method} is not taken at {request.url.path}; it takes {', '.join(methods)}.",
            allowed=methods,
            headers={"Allow": ", ".join(methods)},
        )

    @app.exception_handler(ApiError)
    async def api_error(request: Request, error: ApiError) -> Response:
        return _error_response(request, error)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError) -> Response:
        return _error_response(request, validation_error(list(error.errors())))

    @app.exception_handler(Exception)
    async def fault(request: Request, _error: Exception) -> Response:
        # Answered here; the outer layer (Guard) logs the traceback with the request's id.
        request_id = _request_id(request)
        return _error_response(
            request,
            ApiError(
                "internal_error",
                f"The server failed to answer this request; quote the request ID {request_id} when reporting it.",
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, error: StarletteHTTPException) -> Response:
        path = request.url.path
        if error.status_code == 405:
            methods = methods_at(path) if path.startswith("/api/") else ["GET", "HEAD"]
            if not methods:
                return _error_response(request, no_endpoint(path))
            return _error_response(request, not_allowed(request, methods))
        if error.status_code == 404:
            if path == "/api" or path.startswith("/api/"):
                return _error_response(request, no_endpoint(path))
            return _error_response(request, ApiError("not_found", f"There is nothing at {path}."))
        if 400 <= error.status_code < 500:
            return _error_response(request, ApiError("invalid_request", f"The request is not valid: {error.detail}."))
        log.error("Unexpected HTTP error %s in request %s", error.status_code, _request_id(request))
        return _error_response(
            request, ApiError("internal_error", f"Unexpected error; quote the request ID {_request_id(request)}.")
        )

    # ---------------------------------------------------------------------------------------------------------------
    # Shared parts of the endpoints

    def only(*names: str) -> Callable[[Request], None]:
        allowed = frozenset(names)

        def check(request: Request) -> None:
            # Linear in the query's length, and refused before anything else reads it: an endpoint takes few
            # parameters, so a query of more items than it takes is refused without counting them.
            keys = [k for k, _ in request.query_params.multi_items()]
            unknown = sorted({k for k in keys if k not in allowed})
            if unknown:
                takes = f"it takes {listed(sorted(allowed))}" if allowed else "it takes none"
                msg = "unknown_parameter"
                raise ApiError(
                    msg,
                    f"This endpoint does not take the query {'parameter' if len(unknown) == 1 else 'parameters'} "
                    f"{listed(unknown, DETAILS_MAX)}; {takes}.{_page_names(unknown, allowed)}",
                    argument=unknown[0],
                    allowed=sorted(allowed),
                )
            repeated = sorted(k for k, n in collections.Counter(keys).items() if n > 1)
            if repeated:
                msg = "unknown_parameter"
                raise ApiError(
                    msg,
                    f"The query {'parameter' if len(repeated) == 1 else 'parameters'} {listed(repeated)} "
                    f"{'is' if len(repeated) == 1 else 'are'} given more than once; give each once.",
                    argument=repeated[0],
                    allowed=sorted(allowed),
                )
            utf8_query(request.scope.get("query_string", b""))

        return check

    def graph_of(
        organism: Annotated[
            str,
            PathParam(
                description=schemas.points(
                    "The organism your identifiers are of: `homo_sapiens`, or its short name `human`.",
                    "An Ensembl production name, in any letter case, with spaces or underscores (`Homo sapiens`), or a "
                    "short name IDTrack declares.",
                    "The names this server takes: `names` of `GET /api/v1/organisms`; any other is "
                    "`404 unknown_organism`.",
                ),
                max_length=100,
                examples=["homo_sapiens"],
            ),
        ],
    ) -> LoadedGraph:
        graph = registry.get(organism)
        if graph is None:
            msg = "unknown_organism"
            raise ApiError(
                msg,
                f"This server does not serve `{organism}`. It serves {listed(sorted(registry.graphs))}; "
                "`GET /api/v1/organisms` lists the names it accepts.",
                argument="organism",
                allowed=sorted(registry.graphs),
            )
        return graph

    graph_headers = {
        organism: {
            "Idtrack-Version": idtrack_version(),
            "Idtrack-Graph-Digest": str(graph.description.get("content_digest")),
        }
        for organism, graph in registry.graphs.items()
    }

    def answered(
        body: bytes, graph: LoadedGraph | None = None, media_type: str = "application/json", **headers: str
    ) -> Response:
        """An answer of bytes written already, with the graph's and IDTrack's versions where it is a graph's."""
        extra = {**(graph_headers.get(graph.organism, {}) if graph is not None else {}), **headers}
        return Response(content=body, media_type=media_type, headers=extra or None)

    def json_body(data: Any, graph: LoadedGraph | None = None) -> Response:
        """An answer computed on the event loop (a table of the graph), within the answer's bound."""
        try:
            body = writing.json_bytes(data, settings.response_max_bytes)
        except writing.TooLargeError as error:
            raise too_large(error, advice_of()) from None
        return answered(body, graph)

    def memory(body: bytes, graph: LoadedGraph | None = None, **headers: str) -> Response:
        return answered(body, graph, **headers)

    def written(advice: tuple[str, str | None]) -> Callable[[Any], bytes]:
        """Write an answer as JSON on the search thread, within the answer's bound."""

        def write(data: Any) -> bytes:
            try:
                return writing.json_bytes(data, settings.response_max_bytes)
            except writing.TooLargeError as error:
                raise too_large(error, advice) from None

        return write

    def queue_full(state: dict[str, Any], waiting: int) -> ApiError:
        """Return the refusal of a search this worker cannot queue for its search threads (its client's token back)."""
        state["capacity"] = True
        return ApiError(
            "server_busy",
            f"The server is busy: {waiting} searches wait for their turn already; retry in 2 s.",
            headers={"Retry-After": "2"},
        )

    async def on_search_thread(
        request: Request,
        work: Callable[[float], Any],
        write: Callable[[Any], bytes],
        stopped: Callable[[], ApiError] | None = None,
    ) -> bytes:
        """Run *work(deadline)* on a search thread of this worker, then *write* its result there, waiting in a queue.

        A list (a ``POST``) and any other search wait and run apart (:py:mod:`idtrack_web_api.lanes`). A search that
        waited more than ``queue_seconds`` for a worker (in the queue the workers share, then for a search thread of
        this one) is answered ``503 server_busy`` without being searched. The request's time budget
        (``request_seconds``) runs from when its search begins, in the search's own time (the *deadline*, by
        ``time.thread_time()``); a search that passes it is stopped wherever it is and answered
        ``503 request_budget_exceeded``: with how far it came where its endpoint counts that, else with *stopped*.
        The search and the writing of its answer are charged to the client as its search's time (their own time:
        ``state["worked"]``), told in ``Server-Timing`` (``search`` and ``write``: what they took) and recorded with the
        recent searches' time. A request whose client closed its
        connection is not searched: it is dropped where it waits, a batch stops between its groups, and any search is
        stopped once it has run a moment (``state["gone"]``, set by a watcher of the connection). When it is done, the
        worker counts its search as ended (the process model then gives it the next search), even while the answer is
        still being sent.
        """
        state = request.scope["state"]
        kind = state.get("kind") or kind_of(request.method, request.url.path)
        lane = lanes[kind]
        if lane.held >= lanes.queue_max:
            raise queue_full(state, lane.held)
        timing: dict[str, float] = state.setdefault("timing", {})
        queued = time.monotonic()
        gone: threading.Event = state.setdefault("gone", threading.Event())

        async def watch() -> None:
            while True:
                message = await request.receive()
                if message["type"] == "http.disconnect":
                    gone.set()
                    return

        def timed() -> bytes:
            if gone.is_set():
                msg = "request_timeout"
                raise ApiError(msg, "The client closed its connection before its search began.")
            started, worked = time.monotonic(), time.thread_time()
            # Waiting for a search thread of this worker, and before for a worker with one free (the hand-off queue).
            waited = started - queued + float(state.get("handed_off", 0.0))
            timing["queue"] = timing.get("queue", 0.0) + waited
            if waited > settings.queue_seconds:
                state["capacity"] = True
                raise service.waited_out(settings, waited)
            try:
                with _measured(timing, "search"):
                    result = work(worked + settings.request_seconds)
                with _measured(timing, "write"):
                    return write(result)
            finally:
                state["worked"] = state.get("worked", 0.0) + time.thread_time() - worked
                monitor.search_ended(time.monotonic() - started, kind)

        if state.get("ahead"):  # asked by the server itself before it serves: nobody waits, nothing is counted
            return write(work(time.thread_time() + settings.request_seconds))
        monitor.search_held(1)
        watcher = asyncio.get_running_loop().create_task(watch())
        try:
            return await lane.search(
                _request_id(request),
                timed,
                settings.request_seconds,
                gone,
                lambda began: monitor.search_running(1 if began else -1),
            )
        except StoppedError as stop:
            state["worked"] = max(state.get("worked", 0.0), stop.seconds)  # also where its thread has not left it yet
            if stop.reason == "gone":
                msg = "request_timeout"
                raise ApiError(msg, "The client closed its connection during its search, which was stopped.") from None
            raise (service.stopped(settings) if stopped is None else stopped()) from None
        finally:
            watcher.cancel()
            monitor.search_held(-1)
            connection = CONNECTION.get()
            if connection is not None:
                connection.release_search()

    responses = contract.responses
    explain_query = _boolean_query(schemas.EXPLAIN_TEXT)
    inference_query = _boolean_query(schemas.INFERENCE_TEXT)
    evidence_query = _boolean_query(schemas.EVIDENCE_TEXT)
    each_identifier_query = _boolean_query(schemas.EACH_IDENTIFIER_TEXT)

    # ---------------------------------------------------------------------------------------------------------------
    # Endpoints

    @app.get(
        API_PREFIX,
        response_model=None,
        responses=responses("index", {"model": schemas.IndexResponse, "description": "The API's documents."}),
        tags=["server"],
        summary="Where everything is: the API's documents and every endpoint",
        operation_id="index",
        description=schemas.points(
            "Where a program begins that knows only this address.",
            "Every endpoint by method, path and summary, and the OpenAPI document.",
            (
                "The texts for language models, the clients to download, the changes of the API, the "
                "vocabulary and the bounds."
            ),
        ),
        dependencies=[Depends(only())],
    )
    async def index() -> Response:
        return memory(index_body["body"])

    @app.get(
        f"{API_PREFIX}/health",
        response_model=None,
        responses=responses("health", {"model": schemas.HealthResponse, "description": "The server is up."}),
        tags=["server"],
        summary="The server is up and holds its graphs (no allowance taken)",
        operation_id="health",
        description=(
            "The server is up and its graphs are loaded: the organisms it holds, and which build answers. For health "
            "checks."
        ),
        dependencies=[Depends(only())],
    )
    async def health() -> Response:
        return Response(content=health_body, media_type="application/json", headers={"Cache-Control": "no-store"})

    @app.get(
        STATUS_PATH,
        response_model=None,
        responses=responses("status", {"model": schemas.StatusResponse, "description": "The server's load."}),
        tags=["server"],
        summary="The server's load: CPU, memory and requests of every worker and the master",
        operation_id="status",
        description=schemas.points(
            "The load of the whole server, as the server measures it.",
            (
                "Per process (the master and every worker): the share of a core and the memory (RSS, PSS, "
                "USS) it uses, with the limit each is measured against and where that limit comes from."
            ),
            ("The connections and requests waiting, the latency of recent requests, and the workers that ended."),
            (
                "It is kept for about a second. A value that cannot be measured on this machine is `null` and "
                "named in `unavailable`."
            ),
        ),
        dependencies=[Depends(only())],
    )
    async def status() -> Response:
        now = time.monotonic()
        if now - status_cache["at"] >= CACHE_SECONDS:
            measured = monitor.snapshot()
            unavailable = measured.pop("unavailable")
            body = {**measured, "graphs": graphs_load, "graphs_file_bytes": graphs_bytes, "unavailable": unavailable}
            status_cache["body"] = _json_bytes(body)
            status_cache["at"] = now
        return memory(status_cache["body"], None, **{"Cache-Control": "no-store"})

    @app.get(
        f"{API_PREFIX}/version",
        response_model=None,
        responses=responses("version", {"model": schemas.VersionResponse, "description": "The versions."}),
        tags=["server"],
        summary="The versions of the API, IDTrack and every loaded graph, its files, and the graphs IDTrack publishes",
        operation_id="version",
        description=schemas.points(
            "The versions of the API, of IDTrack and of every graph this server holds.",
            "`commit`: the build of the site that answers; several can carry one version.",
            (
                "Per graph: its file (key, SHA-256, size) with the address to download it from, its content "
                "digest and its build record."
            ),
            "The crosswalk files of a graph: `GET /api/v1/organisms/{organism}/crosswalks`.",
            ("`catalogue`: the graphs IDTrack publishes that this IDTrack reads, each said to be served here or not."),
            "Quote it with any answer you publish.",
        ),
        dependencies=[Depends(only())],
    )
    async def version() -> Response:
        return memory(version_body)

    @app.get(
        f"{API_PREFIX}/vocabulary",
        response_model=None,
        responses=responses(
            "vocabulary", {"model": schemas.VocabularyResponse, "description": "The meanings of the codes."}
        ),
        tags=["server"],
        summary="What the codes of the answers mean: IDTrack's own tables, the API's where IDTrack has none",
        operation_id="vocabulary",
        description=schemas.points(
            "What every code in an answer means, in IDTrack's own words and titles.",
            (
                "IDTrack's tables: statuses, routes, changes, what decided an answer, agreements and origins, "
                "kinds of statement and of evidence, notes with their tones, steps of a path, match steps and "
                "prefixes, reading reasons, places, the rules of shared identifiers, the columns of a table "
                "and the classes of its reports."
            ),
            ("The API's own tables, marked by `source`: the error codes, the allowances and the kinds of database."),
            "Read it once and keep it (`ETag`).",
        ),
        dependencies=[Depends(only())],
    )
    async def vocabulary_endpoint() -> Response:
        return memory(vocabulary_body)

    @app.get(
        f"{API_PREFIX}/releases",
        response_model=None,
        responses=responses(
            "list_releases", {"model": schemas.ReleasesResponse, "description": "The months of Ensembl's releases."}
        ),
        tags=["server"],
        summary="The month Ensembl published each of its releases, as IDTrack states it",
        operation_id="list_releases",
        description=schemas.points(
            "The month and the year Ensembl published each of its releases; Ensembl states no day.",
            (
                "Every release IDTrack's table dates, whether or not a graph here holds it (IDTrack's "
                "`release_dates()`); the same for every organism."
            ),
            (
                "`provenance`: the statements of Ensembl the table was read from, their files' SHA-256, and "
                "where they disagree."
            ),
            f"{schemas.RELEASE_SERIES}",
            (
                "A year names candidates, not the release a list was written at. To date a list, ask `POST "
                f".../dating` and send {schemas.AS_DATED}."
            ),
            "Read it once and keep it (`ETag`).",
        ),
        dependencies=[Depends(only())],
    )
    async def releases_endpoint() -> Response:
        return memory(releases_body)

    @app.get(
        f"{API_PREFIX}/changes",
        response_model=None,
        responses=responses(
            "changes", {"model": schemas.ChangesResponse, "description": "The promise, and the changes by day."}
        ),
        tags=["server"],
        summary="What v1 of this API promises, and its changes with their dates",
        operation_id="changes",
        description=schemas.points(
            "What a client of v1 may rely on, and every change since, newest first.",
            "Read it when `api_version` of `GET /api/v1/version` is another than the one your client was written for.",
        ),
        dependencies=[Depends(only())],
    )
    async def changes_endpoint() -> Response:
        return memory(changes_body)

    @app.get(
        f"{API_PREFIX}/limits",
        response_model=None,
        responses=responses("limits", {"model": schemas.LimitsResponse, "description": "The bounds."}),
        tags=["server"],
        summary="The bounds this server enforces, as configured",
        operation_id="limits",
        description=schemas.points(
            "The bounds this server enforces, as configured.",
            (
                "Identifiers per list, characters per identifier, the sizes of bodies and answers, the time a "
                "search may take, and each client's allowances."
            ),
            (
                "A bound that is the same on every server (a length, the range of `limit` of `.../lineages`) "
                "stands with its parameter's schema instead."
            ),
        ),
        dependencies=[Depends(only())],
    )
    async def limits_endpoint() -> Response:
        return memory(limits_body)

    @app.get(
        f"{API_PREFIX}/organisms",
        response_model=None,
        responses=responses("list_organisms", {"model": schemas.OrganismsResponse, "description": "The organisms."}),
        tags=["organisms"],
        summary="Every loaded organism and what its graph holds",
        operation_id="list_organisms",
        description=schemas.points(
            "Every organism this server holds, and what its graph holds.",
            (
                "Per organism: the releases, the assemblies with the releases each serves, the external "
                "databases, the build and its counts (IDTrack's `API.describe()`)."
            ),
            "`names`: every name the path `{organism}` takes for it.",
        ),
        dependencies=[Depends(only())],
    )
    async def organisms() -> Response:
        return memory(organisms_body)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}",
        response_model=None,
        responses=responses(
            "describe_organism", {"model": schemas.GraphDescriptionModel, "description": "The organism's graph."}
        ),
        tags=["organisms"],
        summary="What one organism's graph holds: releases, assemblies, databases, its build",
        operation_id="describe_organism",
        description=schemas.points(
            "What one organism's graph holds.",
            (
                "The releases, the assemblies with the releases each serves, the databases, the build and its "
                "counts (IDTrack's `API.describe()`)."
            ),
        ),
        dependencies=[Depends(only())],
    )
    async def organism(graph: Annotated[LoadedGraph, Depends(graph_of)]) -> Response:
        return json_body(graph.description, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/final-databases",
        response_model=None,
        responses=responses(
            "final_databases",
            {"model": schemas.FinalDatabasesResponse, "description": "The databases at that release."},
        ),
        tags=["organisms"],
        summary="The databases a conversion to a release can end in",
        operation_id="final_databases",
        description=schemas.points(
            "The databases a conversion to one release can end in: the values `to_database` takes there.",
            "What each database holds: `GET /api/v1/organisms/{organism}/databases`.",
            "It is IDTrack's `API.final_databases(to_release)`.",
        ),
        dependencies=[Depends(only("to_release"))],
    )
    async def final_databases(
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        to_release: _release_query("The target release; left out: the graph's last.") = None,  # type: ignore[valid-type]
    ) -> Response:
        databases = service.final_databases(graph, to_release)
        release = graph.graph.identity().snapshot_release if to_release is None else to_release
        return json_body({"organism": graph.organism, "to_release": release, "final_databases": databases}, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/databases",
        response_model=None,
        responses=responses("databases_by_release", {"model": schemas.DatabasesResponse, "description": "The matrix."}),
        tags=["organisms"],
        summary=(
            "What a conversion to each release can end in: a release-by-database matrix, and each assembly's databases"
        ),
        operation_id="databases_by_release",
        description=schemas.points(
            "The databases a conversion can end in at every release of the graph.",
            "One row per database, with the releases it is available at.",
            (
                "`kind` says what a database holds: an Ensembl gene ID with or without version, an accession, "
                "or a label such as a symbol."
            ),
            (
                "Where a database holds accessions, the row names the database of their labels; "
                "`former_names` are the names Ensembl gave it before."
            ),
            "Per genome assembly, its external databases.",
        ),
        dependencies=[Depends(only())],
    )
    async def databases(graph: Annotated[LoadedGraph, Depends(graph_of)]) -> Response:
        return memory(databases_bodies[graph.organism], graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/history",
        response_model=None,
        responses=responses(
            "history", {"model": schemas.HistoryResponse, "description": "Ensembl's gene history, per release."}
        ),
        tags=["organisms"],
        summary="Ensembl's gene history in the graph: gene IDs active per release, recorded links between releases",
        operation_id="history",
        description=schemas.points(
            "Counts of Ensembl's gene history as the graph holds it, per release and between releases.",
            "Per release: the gene IDs active and those created.",
            (
                "Between two releases: the recorded links by kind, and how many versions have two or more "
                "later or earlier ends."
            ),
            (
                "The counts are of Ensembl's records alone. Whether a step is a split or a merge is a "
                "property of a path (`path.steps[].reason`)."
            ),
            "Computed once per graph when the server started.",
        ),
        dependencies=[Depends(only())],
    )
    async def history_endpoint(graph: Annotated[LoadedGraph, Depends(graph_of)]) -> Response:
        return memory(history_bodies[graph.organism], graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/layers",
        response_model=None,
        responses=responses(
            "layers", {"model": schemas.LayersResponse, "description": "The gene IDs by first release, per release."}
        ),
        tags=["organisms"],
        summary="Every gene ID counted by the release that lists it first, and how many of them each release lists",
        operation_id="layers",
        description=schemas.points(
            "How much of what each release brought is still listed, over all gene IDs of the graph.",
            (
                "A layer is the gene IDs one release lists first (`created`); `listed` says how many of them every "
                "release lists, and the rest of them are gone there."
            ),
            (
                "A gene ID stays in the layer of its first release. One that is not listed for some releases and then "
                "again is gone in between, and is in `returned` of the release at which it comes back, not among the "
                "new ones."
            ),
            (
                "So a release lists what the one before it lists, with its `created` and `returned` and without the "
                "`retired` of `GET .../history`."
            ),
            "Counted once per graph when the server started.",
        ),
        dependencies=[Depends(only())],
    )
    async def layers_endpoint(graph: Annotated[LoadedGraph, Depends(graph_of)]) -> Response:
        return memory(layers_bodies[graph.organism], graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/crosswalks",
        response_model=None,
        responses=responses(
            "crosswalks", {"model": schemas.CrosswalksResponse, "description": "The graph's crosswalk files."}
        ),
        tags=["organisms"],
        summary="The crosswalk files of the release made from the graph, each with its address and SHA-256",
        operation_id="crosswalks",
        description=(
            "The tables IDTrack's release gives as files beside this graph: what became of the gene IDs of one "
            "Ensembl release at another. Each file has its two releases, its rows, its size, its SHA-256 and its "
            "address; there is none where the graph was published without them."
        ),
        dependencies=[Depends(only())],
    )
    async def crosswalks_endpoint(graph: Annotated[LoadedGraph, Depends(graph_of)]) -> Response:
        return memory(crosswalk_bodies[graph.organism], graph)

    def lineage_answer(key: tuple[str, int], found: tuple[bytes, bytes | None] | None, *, compressed: bool) -> Any:
        """Cut the body of a number of families (or compress one cut before), on a thread beside the event loop."""
        body = found[0] if found is not None else lineages.body_bytes(lineage_tables[key[0]], key[1])
        packed = found[1] if found is not None else None
        if compressed and packed is None:
            packed = gzip.compress(body, compresslevel=5, mtime=0)
        return body, packed

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/lineages",
        response_model=None,
        responses=responses(
            "lineages",
            {
                "model": schemas.LineagesResponse,
                "description": "The gene IDs and their links, whole families at a time.",
            },
        ),
        tags=["organisms"],
        summary="The gene IDs of the graph with the links between them: releases, new versions, other IDs",
        operation_id="lineages",
        description=schemas.points(
            ("The graph's gene IDs over the releases, with the links Ensembl's gene history records between them."),
            (
                "Per gene ID (`ids`): `active`, the runs `[first, last]` of releases that list it, and "
                "`versions`, the releases at which a new version of it begins."
            ),
            (
                "`edges`: the links between two gene IDs, each `[from index, to index, old release, new "
                "release, score]` with Ensembl's score."
            ),
            "Gene IDs joined by links form a family, given whole, in a fixed order until `limit`.",
            "With `id`: the whole family of one gene ID alone.",
            (
                "They are Ensembl's records alone. Whether a step is a split or a merge is a property of a "
                "path (`path.steps[].reason`)."
            ),
        ),
        dependencies=[Depends(only("limit", "id"))],
    )
    async def lineages_endpoint(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        limit: Annotated[
            int,
            BeforeValidator(lambda value: _whole_text(value, f" from 1 to {lineages.LIMIT_MAX}")),
            Query(
                ge=1,
                le=lineages.LIMIT_MAX,
                description=(
                    "The most gene IDs to give. A family is given whole or not at all, so the answer is the families "
                    "that fit: every limit from one family's end to the next one's gives the same answer."
                ),
            ),
        ] = lineages.DEFAULT_LIMIT,
        id: Annotated[  # noqa: A002 - the query parameter's name
            str | None,
            Query(
                description=(
                    "A gene ID, with or without its version, to have its whole family alone. The lists are the same, "
                    "their indices from the family's first; "
                    "`unknown_identifier` for a gene ID the graph's history does not hold, `missing_value` for an "
                    "empty one."
                ),
                examples=["ENSG00000141510"],
                max_length=lineages.ID_MAX_LENGTH,
                json_schema_extra={"minLength": 1},
            ),
        ] = None,
    ) -> Response:
        if id is not None:
            if "limit" in request.query_params:
                msg = "invalid_request"
                raise ApiError(msg, "Give `id` or `limit`, not both: `id` answers one family alone.", argument="id")
            table = lineage_tables[graph.organism]
            base = service.require_present(id, "id", "a gene ID, such as `ENSG00000141510`")
            family = table.family_of.get(base)
            if family is None and _VERSIONED.match(base):
                family = table.family_of.get(base.rsplit(".", 1)[0])
            if family is None:
                msg = "unknown_identifier"
                raise ApiError(
                    msg, f"`{base}` is no gene id of this graph's history: its lineages hold none.", argument="id"
                )
            return memory(lineages.family_bytes(table, family), graph)
        # The answer is a function of the families that fit, not of the limit: every limit between two families' ends
        # is one answer, written once. One not prepared at the start is cut and compressed beside the event loop, and
        # that time is charged to the client as a search's (``write`` of ``Server-Timing``).
        key = (graph.organism, lineage_tables[graph.organism].families_within(limit))
        compressed = accepts_gzip(request.headers.get("accept-encoding"))
        state = request.scope["state"]
        held = lineage_answers.get(key) or lineage_recent.get(key)
        found: tuple[bytes, bytes | None]
        if held is None or (compressed and held[1] is None):
            began = time.monotonic()
            found = await anyio.to_thread.run_sync(functools.partial(lineage_answer, key, held, compressed=compressed))
            timing = state.setdefault("timing", {})
            timing["write"] = timing.get("write", 0.0) + time.monotonic() - began
        else:
            found = held
        if key not in lineage_answers:
            lineage_recent[key] = found
            lineage_recent.move_to_end(key)
            while len(lineage_recent) > lineages.RECENT_ANSWERS:
                lineage_recent.popitem(last=False)
        state["answer_kept"] = True  # kept here, by the families given: the outer layer keeps no copy by the query
        if compressed:
            state["gzipped"] = found[1]
        return memory(found[0], graph)

    from_release_query = _from_release_query(
        schemas.points(schemas.FROM_RELEASE_FIRST.format(what="identifier was"), *schemas.FROM_RELEASE_RULES)
    )
    to_release_query = _release_query("The release to convert to; left out, the graph's last release.")
    # The same arguments of a list sent as text: a JSON body holds its own.
    of_text = "For a list sent as text; a JSON body holds its own arguments."
    list_from_release_query = _from_release_query(
        schemas.points(schemas.FROM_RELEASE_FIRST.format(what="list was"), of_text, *schemas.FROM_RELEASE_RULES)
    )
    list_to_release_query = _release_query("The release to convert to; left out, the graph's last release.", of_text)
    list_releases_query = Annotated[
        int | str | None,
        BeforeValidator(_from_release_text),
        Query(description=schemas.LIST_RELEASES_TEXT, examples=["48", "45-54"]),
    ]

    def database_query(text: str, examples: list[str]) -> Any:
        return Annotated[
            str | None,
            Query(
                description=text,
                examples=examples,
                json_schema_extra={"minLength": 1, "maxLength": schemas.DATABASE_MAX_LENGTH},
            ),
        ]

    to_database_query = database_query(schemas.TO_DATABASE_TEXT, ["HGNC Symbol", "base_ensembl_gene"])
    from_database_query = database_query(schemas.FROM_DATABASE_TEXT, ["EntrezGene"])
    identifier_query = Annotated[
        str,
        Query(
            description=schemas.points(
                "The identifier to convert: an Ensembl ID, a gene symbol, or an ID of another database.",
                "An Ensembl ID with or without its version, of a gene, a transcript or a protein.",
                "The databases the graph holds: `external_databases` of `GET /api/v1/organisms/{organism}`. IDs of any "
                "other are `not_found`: the name authorities' own numbers (`HGNC:11998`), UniProt's secondary "
                "accessions, entry names and isoforms, RNAcentral, microarray probe sets (`201746_at`).",
                "White space at its ends is not part of it.",
            ),
            examples=["TP53", "ENSG00000141510.5", "NM_000546"],
        ),
    ]

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/convert",
        response_model=None,
        responses=responses(
            "convert",
            {
                "model": schemas.ConversionResultModel,
                "description": "The answer.",
            },
        ),
        tags=["conversion"],
        summary="Convert one identifier: every candidate, the best marked, what decided it, optionally its path",
        operation_id="convert",
        description=schemas.points(
            "The gene an identifier is at the release you name, with the evidence for it.",
            (
                "`candidates` holds every gene reached, the answer's marked `best`; `decided_by` and "
                "`evidence` say what decided it."
            ),
            ("`read_at` is the release the identifier was read at; `notes` holds what to weigh: check each `warning`."),
            "`explain=true` adds the path of every candidate.",
            "An identifier the graph does not hold is an answer with `status` `not_found`, not an error.",
            (
                "`answers_requested_database` says whether `target` holds IDs of the database asked. Where the genes "
                "found have none there, it is `false` and the best candidates are the genes themselves "
                "(`final_database` is `ensembl_gene`)."
            ),
            "It is IDTrack's `API.convert`.",
        ),
        dependencies=[
            Depends(
                only(
                    "identifier",
                    "from_release",
                    "to_release",
                    "to_database",
                    "from_database",
                    "explain",
                    "inference",
                    "evidence",
                )
            )
        ],
    )
    async def convert(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        identifier: identifier_query,
        from_release: from_release_query = None,  # type: ignore[valid-type]
        to_release: to_release_query = None,  # type: ignore[valid-type]
        to_database: to_database_query = None,  # type: ignore[valid-type]
        from_database: from_database_query = None,  # type: ignore[valid-type]
        *,
        explain: explain_query = False,  # type: ignore[valid-type]
        inference: inference_query = True,  # type: ignore[valid-type]
        evidence: evidence_query = True,  # type: ignore[valid-type]
    ) -> Response:
        service.require_text(identifier, "identifier", settings)
        conversion = service.conversion_arguments(
            from_release,
            to_release,
            to_database,
            from_database,
            explain=explain,
            inference=inference,
            evidence=evidence,
        )

        def work(deadline: float) -> dict[str, Any]:
            result = service.convert_one(graph, identifier, conversion, settings, deadline)
            request.scope["state"]["incomplete"] = _incomplete([result])
            return result

        body = await on_search_thread(request, work, written(advice_of(explain=explain)))
        return answered(body, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/convert/each-database",
        response_model=None,
        responses=responses(
            "convert_each_database",
            {"model": schemas.EachDatabaseResponse, "description": "One conversion per database."},
        ),
        tags=["conversion"],
        summary="Convert one identifier into every database: an answer for each the target release can end in",
        operation_id="convert_each_database",
        description=schemas.points(
            "One request, and an answer in every database the target release has.",
            "The databases are those of `GET .../final-databases?to_release=`, in that order.",
            "Each answer is the one `GET .../convert` gives with that `to_database`, without `explain`.",
            ("It is as many searches as there are databases (about 20), each charged to the client's search time."),
        ),
        dependencies=[
            Depends(only("identifier", "from_release", "to_release", "from_database", "inference", "evidence"))
        ],
    )
    async def convert_each_database(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        identifier: identifier_query,
        from_release: from_release_query = None,  # type: ignore[valid-type]
        to_release: to_release_query = None,  # type: ignore[valid-type]
        from_database: from_database_query = None,  # type: ignore[valid-type]
        *,
        inference: inference_query = True,  # type: ignore[valid-type]
        evidence: evidence_query = True,  # type: ignore[valid-type]
    ) -> Response:
        service.require_text(identifier, "identifier", settings)
        conversion = service.conversion_arguments(
            from_release, to_release, None, from_database, explain=False, inference=inference, evidence=evidence
        )

        arguments = {
            "identifier": identifier,
            "from_release": from_release,
            "to_release": to_release,
            "from_database": from_database,
            "inference": inference,
            "evidence": evidence,
        }

        def work(deadline: float) -> dict[str, Any]:
            release, conversions = service.convert_each_database(graph, identifier, conversion, settings, deadline)
            request.scope["state"]["incomplete"] = _incomplete(each["result"] for each in conversions)
            return {
                "organism": graph.organism,
                "arguments": arguments,
                "to_release": release,
                "conversions": conversions,
            }

        body = await on_search_thread(request, work, written(advice_of()))
        return answered(body, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/convert/evidence-check",
        response_model=None,
        responses=responses(
            "verify_evidence",
            {"model": schemas.EvidenceCheckResponse, "description": "The evidence checked again."},
        ),
        tags=["conversion"],
        summary="Convert one identifier and check its evidence again: every row found again, the answer decided again",
        operation_id="verify_evidence",
        description=schemas.points(
            "The conversion, and every line of its evidence looked up again in the graph's stored tables.",
            "The conversion is the one of `GET .../convert` with the same arguments.",
            (
                "Every line of evidence is looked up again apart from the engine that found it, and the "
                "answer's genes, `decided_by`, agreement, fork and class are computed again from what is "
                "found."
            ),
            ("`problems` holds IDTrack's sentence for each line or field not found again; an empty list: all were."),
            "It is IDTrack's `API.verify_evidence`.",
        ),
        dependencies=[
            Depends(only("identifier", "from_release", "to_release", "to_database", "from_database", "inference"))
        ],
    )
    async def verify_evidence(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        identifier: identifier_query,
        from_release: from_release_query = None,  # type: ignore[valid-type]
        to_release: to_release_query = None,  # type: ignore[valid-type]
        to_database: to_database_query = None,  # type: ignore[valid-type]
        from_database: from_database_query = None,  # type: ignore[valid-type]
        *,
        inference: inference_query = True,  # type: ignore[valid-type]
    ) -> Response:
        service.require_text(identifier, "identifier", settings)
        conversion = service.conversion_arguments(
            from_release, to_release, to_database, from_database, explain=False, inference=inference
        )
        arguments = {
            "identifier": identifier,
            "from_release": from_release,
            "to_release": to_release,
            "to_database": to_database,
            "from_database": from_database,
            "inference": inference,
        }

        def work(deadline: float) -> dict[str, Any]:
            checked = service.verify_one(graph, identifier, conversion, settings, deadline)
            return {"organism": graph.organism, "arguments": arguments, **checked}

        body = await on_search_thread(request, work, written(advice_of()))
        return answered(body, graph)

    def longer(_data: dict[str, Any]) -> str:
        """What to do with a longer list than a batch takes."""
        return f"{schemas.LIST_IN_PARTS}; `GET /clients/idtrack_list.py` does this for a list of any length."

    async def body_of(
        request: Request, model: type[pydantic.BaseModel], counted: Callable[[dict[str, Any]], None]
    ) -> Any:
        """Read the JSON body of an endpoint that takes JSON alone, its lists counted (*counted*) before all else."""
        body = await request.body()
        _check_media(request.headers.get("content-type", ""), request.headers.get("content-encoding"), lines=False)
        return read_json_body(body, model, counted)

    async def list_of(
        request: Request,
        model: type[pydantic.BaseModel],
        asked: dict[str, Any],
        counted: Callable[[dict[str, Any]], None],
    ) -> tuple[Any, bool]:
        """Read a list and its arguments: a JSON body, or the list as text with the arguments of the query (*asked*).

        The list is counted (*counted*) before the model reads its items. Returns the model's instance, and whether the
        list came as text. A JSON body holds every argument, so one in the query beside it is refused rather than left
        unread.
        """
        body = await request.body()
        kind = _check_media(
            request.headers.get("content-type", ""), request.headers.get("content-encoding"), lines=True
        )
        if kind == TEXT:
            lines = read_lines(body)
            counted({"identifiers": lines})
            return model(identifiers=lines, **asked), True
        beside = [name for name in asked if name in request.query_params]
        if beside:
            msg = "unknown_parameter"
            raise ApiError(
                msg,
                f"With a JSON body, {listed(beside)} {'is a key' if len(beside) == 1 else 'are keys'} of the body, not "
                "of the query; the query holds the arguments of a list sent as text (`Content-Type: text/plain`).",
                argument=beside[0],
            )
        return read_json_body(body, model, counted), False

    def list_content(schema: str) -> dict[str, Any]:
        """The request body of an endpoint that takes a list: JSON, or one identifier a line."""
        lines = {"type": "string", "description": "One identifier a line, UTF-8; empty lines are left out."}
        return {
            "requestBody": {
                "required": True,
                "content": {
                    "application/json": {"schema": {"$ref": f"#/components/schemas/{schema}"}},
                    TEXT: {"schema": lines},
                },
            }
        }

    @app.post(
        f"{API_PREFIX}/organisms/{{organism}}/convert/batch",
        response_model=None,
        responses=responses(
            "convert_batch",
            {
                "model": schemas.BatchResponse,
                "content": {"text/tab-separated-values": contract.tsv_content()},
                "description": (
                    "JSON (`format=json`), or a table with one row per identifier (`format=tsv`; its columns: the "
                    "description of `text/tab-separated-values`)."
                ),
                "headers": {
                    "Content-Disposition": {
                        "description": (
                            "With `format=tsv`: `attachment; "
                            "filename=\"idtrack_<organism>_<to_release>_<the first 12 characters of the graph's "
                            'digest>.tsv"` (a file to save, named after what produced it).'
                        ),
                        "schema": {"type": "string"},
                    }
                },
            },
        ),
        tags=["conversion"],
        summary="Convert a list: one answer per identifier in the order given, each with its own status",
        operation_id="convert_batch",
        description=schemas.points(
            "One answer for each identifier, in the order given.",
            "As text: send one identifier a line (`Content-Type: text/plain`) with the arguments in the query; the "
            "answer is a table (TSV).",
            "As JSON: send `identifiers` and the arguments in the body; the answer is JSON, or the table with "
            "`format=tsv`.",
            'Each identifier has its own `status`. One that cannot be converted is `"error"` with `error.code`; the '
            "others are still answered.",
            "An identifier that is too long or holds control characters stops the whole request "
            "(`400 invalid_identifier`, each such place in `details`).",
            f"A longer list than `batch_max`: {schemas.LIST_IN_PARTS[0].lower()}{schemas.LIST_IN_PARTS[1:]}. "
            "`GET /clients/idtrack_list.py` does this.",
            "A tie is told by `status`, not by a `;` in the table: `target` holds each ID once and leaves out a gene "
            "that has none. To see every gene of a tie, ask for `ensembl_gene`.",
            "It is IDTrack's `API.convert_many`.",
        ),
        dependencies=[
            Depends(
                only(
                    "format",
                    "provenance",
                    "from_release",
                    "to_release",
                    "to_database",
                    "from_database",
                    "explain",
                    "inference",
                    "evidence",
                    "read_copies",
                    "list_releases",
                )
            )
        ],
        openapi_extra=list_content("BatchRequest"),
    )
    async def convert_batch(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        answer_format: Annotated[
            Literal["json", "tsv"] | None,
            Query(
                alias="format",
                description=schemas.points(
                    "The answer's form: `json` or `tsv`; left out, `tsv` for a list sent as text, else `json`.",
                    "`tsv`: one row per identifier with its best answer, in IDTrack's columns and the API's own.",
                    "`json`: every candidate, the rows of evidence and, with `explain`, the paths.",
                ),
            ),
        ] = None,
        from_release: list_from_release_query = None,  # type: ignore[valid-type]
        to_release: list_to_release_query = None,  # type: ignore[valid-type]
        to_database: to_database_query = None,  # type: ignore[valid-type]
        from_database: from_database_query = None,  # type: ignore[valid-type]
        *,
        provenance: _boolean_query(  # type: ignore[valid-type]
            schemas.points(
                "Whether the table begins with lines that say what made it (`false`, the default).",
                "Each begins with `#`: IDTrack's version, the graph and its content digest, the request, the options "
                "and the time. Readers of tables skip them as comments; IDTrack's `read_tsv` reads them back.",
                "Only with `format=tsv`: a JSON answer and its headers carry the same.",
            )
        ) = False,
        explain: explain_query = False,  # type: ignore[valid-type]
        inference: inference_query = True,  # type: ignore[valid-type]
        evidence: evidence_query = True,  # type: ignore[valid-type]
        read_copies: _boolean_query(schemas.READ_COPIES_TEXT) = True,  # type: ignore[valid-type]
        list_releases: list_releases_query = None,
    ) -> Response:
        asked = {
            "from_release": from_release,
            "to_release": to_release,
            "to_database": to_database,
            "from_database": from_database,
            "explain": explain,
            "inference": inference,
            "evidence": evidence,
            "read_copies": read_copies,
            "list_releases": list_releases,
        }
        counted = functools.partial(counted_lists, limit="batch_max")
        body, as_text = await list_of(request, schemas.BatchRequest, asked, counted)
        as_table = answer_format == "tsv" or (answer_format is None and as_text)
        if provenance and not as_table:
            msg = "invalid_argument"
            raise ApiError(
                msg,
                "`provenance=true` writes lines of the table (`format=tsv`); a JSON answer names the organism and the "
                "arguments itself, and its headers the versions and the graph's digest.",
                argument="provenance",
            )
        identifiers = checked_identifiers(body.identifiers)
        conversion = service.conversion_arguments(
            body.from_release,
            body.to_release,
            body.to_database,
            body.from_database,
            explain=body.explain,
            inference=body.inference,
            evidence=body.evidence,
            list_releases=body.list_releases,
        )
        advice = advice_of(identifiers=len(identifiers), explain=body.explain)

        def work(deadline: float) -> service.Converted:
            state = request.scope["state"]
            converted = service.convert_batch(
                graph,
                identifiers,
                conversion,
                settings,
                deadline,
                read_copies=body.read_copies,
                abandoned=state["gone"].is_set,
            )
            # The list is answered, each such identifier with its error; the server counts the request as a fault.
            state["failed"] = sum((r.get("error") or {}).get("code") == "internal_error" for r in converted.results)
            state["incomplete"] = _incomplete(converted.results)
            return converted

        if as_table:
            identity = graph.graph.identity()
            target = identity.snapshot_release if body.to_release is None else body.to_release
            digest = identity.content_digest or "none"
            command = (
                f"idtrack-web {idtrack_web_api.__version__} POST {request.url.path}, request {_request_id(request)}"
            )

            def table(converted: service.Converted) -> bytes:
                out = writing.TextOut(settings.response_max_bytes)
                try:
                    write_table(
                        converted.batches,
                        identifiers,
                        out,
                        provenance=provenance,
                        options={
                            **converted.read.options(),
                            "read_copies": body.read_copies,
                            "list_releases": body.list_releases,
                        },
                        command=command,
                    )
                except writing.TooLargeError as error:
                    raise too_large(error, advice) from None
                return out.bytes()

            text = await on_search_thread(request, work, table)
            name = f"idtrack_{graph.organism}_{target}_{digest[:12]}.tsv"
            return answered(
                text,
                graph,
                media_type="text/tab-separated-values; charset=utf-8",
                **{"Content-Disposition": f'attachment; filename="{name}"'},
            )
        write = written(advice)
        arguments = body.model_dump(exclude={"identifiers"})
        data = await on_search_thread(
            request,
            work,
            lambda converted: write(
                {
                    "organism": graph.organism,
                    "arguments": arguments,
                    "dating": None if converted.read.dating is None else converted.read.dating.body,
                    "read_at": converted.read.read_at,
                    "reading": converted.read.words,
                    "count": len(converted.results),
                    "results": converted.results,
                }
            ),
        )
        return answered(data, graph)

    @app.post(
        f"{API_PREFIX}/organisms/{{organism}}/convert/genes",
        response_model=None,
        responses=responses(
            "convert_genes",
            {"model": schemas.GenesResponse, "description": "The IDs of each gene in each database."},
        ),
        tags=["conversion"],
        summary="The IDs of a list of genes in several databases at once",
        operation_id="convert_genes",
        description=schemas.points(
            "Give each gene of a list its IDs in several databases, in one request.",
            "Convert a list once (`POST .../convert/batch`), then send the genes of its answers (`answer_genes`) here: "
            "a symbol, an NCBI number and a UniProt accession of each come without a search of the list again.",
            "It is the last step of a conversion alone, so `ids` holds what a conversion of the gene into the database "
            "ends in. A gene can have several IDs in a database, or none.",
            "It is IDTrack's `API.gene_to_database` for each gene and database.",
        ),
        dependencies=[Depends(only())],
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": {"$ref": "#/components/schemas/GenesRequest"}}},
            }
        },
    )
    async def convert_genes(request: Request, graph: Annotated[LoadedGraph, Depends(graph_of)]) -> Response:
        def parts(_data: dict[str, Any]) -> str:
            """What to do with more genes than one request takes."""
            return "Send the genes in parts: the IDs of each are the same in any."

        body: schemas.GenesRequest = await body_of(
            request, schemas.GenesRequest, functools.partial(counted_lists, limit="batch_max", advice=parts)
        )
        checked_identifiers(body.genes, "genes")

        def work(deadline: float) -> dict[str, Any]:
            release, genes = service.convert_genes(graph, body, settings, deadline)
            return {
                "organism": graph.organism,
                "arguments": body.model_dump(exclude={"genes"}),
                "to_release": release,
                "count": len(genes),
                "genes": genes,
            }

        found = await on_search_thread(request, work, written(advice_of(identifiers=len(body.genes))))
        return answered(found, graph)

    def counted_lists(data: dict[str, Any], limit: str, advice: Callable[[dict[str, Any]], str] = longer) -> None:
        """Refuse a body one of whose lists is longer than its bound, by the lists' lengths alone.

        Args:
            data: The body's object (a list sent as text: under ``identifiers``).
            limit: The bound's key in ``/limits`` (``batch_max``, ``dating_max``, ``join_max``).
            advice: What to do with a longer list, in words (made only for a refusal).
        """
        most = getattr(settings, limit)
        for name, value in data.items():
            if not isinstance(value, list) or len(value) <= most:
                continue
            count, items = len(value), "values" if name.startswith("counts_") else "identifiers"
            named = "The list" if name == "identifiers" else f"The list `{name}`"
            msg = "too_many_identifiers"
            raise ApiError(
                msg,
                f"{named} has {count} {items}; this server takes at most {most} here (`{limit}`). {advice(data)}",
                argument=name,
                details=[bound_detail(["body", name], limit, most, count, items)],
            )

    def releases_of_lists(body: schemas.JoinRequest) -> tuple[Any, Any]:
        """Return where each list of a join is read, as IDTrack takes it, or refuse what names no release."""
        try:
            return (
                from_release_argument(body.from_release_a, "from_release_a"),
                from_release_argument(body.from_release_b, "from_release_b"),
            )
        except InputRefusedError as problem:
            raise service.answered(problem, where="body") from None

    def join_stopped() -> ApiError:
        """Return the refusal of a join that was stopped at the time of one request."""
        return ApiError(
            "request_budget_exceeded",
            f"The join needed more than the {settings.request_seconds:g} s of search one request may take, and was "
            "stopped. Names that very many genes carry (`U6`, `Y_RNA`) take the most time: join shorter lists, leave "
            "such names out, or join the lists with IDTrack itself (`idtrack join`).",
            headers={"Retry-After": "5"},
        )

    def too_many_readings(graph: LoadedGraph, sides: dict[str, Readings], asked: dict[str, Any]) -> ApiError:
        """Return the refusal of a join that takes more readings than it may: why, and which releases to name.

        Args:
            graph: The graph.
            sides: What each list takes.
            asked: The body's arguments (for the command that joins the lists elsewhere).

        Returns:
            ApiError: ``too_many_readings``. Its details name each list that is to be read at one release for the join
            to fit, the one that takes the most first (its ``argument``).
        """
        most, given = settings.join_readings_max, sum(side.count for side in sides.values())
        named: list[str] = []
        left = given
        for name, side in sorted(sides.items(), key=lambda one: -one[1].count):
            if left > most:
                named.append(name)
                left -= side.count - side.identifiers
        where = {True: "fits releases {} alike", False: "is read at releases {}"}
        why = "; ".join(
            f"the list `{name}` {where[sides[name].inferred].format(sides[name].read_at)}, and each of its "
            f"{sides[name].identifiers} identifiers would be read at every one of them"
            for name in named
        )
        fields = ", ".join(f"`from_release_{name}`" for name in named)
        both = len(named) > 1
        msg = "too_many_readings"
        return ApiError(
            msg,
            f"{why[0].upper()}{why[1:]}: {given} readings in all, where one join makes {most} at most "
            f"(`join_readings_max`). Name the release {'each' if both else 'the'} list was written at ({fields}), or "
            f"join shorter lists. {larger_join(graph, asked)}",
            argument=named[0],
            details=[bound_detail(["body", name], "join_readings_max", most, given, "readings") for name in named],
        )

    def larger_join(graph: LoadedGraph, data: dict[str, Any]) -> str:
        """Return the sentence that says how lists larger than a join's bound are joined, for the release asked."""
        asked = data.get("to_release")
        known = type(asked) is int and 0 <= asked <= schemas.RELEASE_MAX
        release = asked if known else graph.graph.identity().snapshot_release
        return (
            "Larger lists are joined with IDTrack itself: "
            f"`idtrack join {graph.organism} a.txt b.txt --to-release {release}`."
        )

    def checked_identifiers(identifiers: list[str], name: str = "identifiers") -> list[str]:
        """Refuse a list (*name* in its body) that holds an identifier the API cannot pass on."""
        problems = [
            {"location": ["body", name, i], "message": problem}
            for i, text in enumerate(identifiers)
            if (problem := service.check_text(text, name, settings, [name, i])) is not None
        ]
        if problems:
            count = len(problems)
            shown = [str(p["message"]) for p in problems[:5]] + ([f"and {count - 5} more"] if count > 5 else [])
            msg = "invalid_identifier"
            raise ApiError(
                msg,
                f"{count} {'identifier' if count == 1 else 'identifiers'} cannot be read, so nothing was answered "
                f"(remove or correct them and send the list again): {'; '.join(shown)}.",
                argument=name,
                details=problems[:DETAILS_MAX],
            )
        return identifiers

    @app.post(
        f"{API_PREFIX}/organisms/{{organism}}/dating",
        response_model=None,
        responses=responses(
            "dating",
            {"model": schemas.DatingResponse, "description": "The list's dating, and where to read the list."},
        ),
        tags=["conversion"],
        summary="When a list of identifiers was written: the range of releases it fits, or that it cannot tell",
        operation_id="dating",
        description=schemas.points(
            "Find the Ensembl releases a list was written at, from its identifiers alone.",
            "`dating.range` is the range of releases the list fits, and `dating.sentence` says it in words.",
            f"Convert the list, or every part of it, with {schemas.AS_DATED}; `reading` says why. "
            f"{schemas.READING_RULE}",
            f"How a list is dated (IDTrack's `API.date_list`): {schemas.DATING_RULE}",
            "As JSON, or as text: one identifier a line (`Content-Type: text/plain`), the arguments in the query.",
        ),
        dependencies=[Depends(only("to_release", "written", "each_identifier"))],
        openapi_extra=list_content("DatingRequest"),
    )
    async def dating(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        to_release: _release_query(  # type: ignore[valid-type]
            "With a list sent as text: the release it is to be converted to; left out, the graph's last release."
        ) = None,
        written_in: Annotated[
            str | None,
            Query(
                alias="written",
                description="With a list sent as text: when it was written, a year or a month (`2014`, `2014-06`).",
                examples=["2014"],
            ),
        ] = None,
        *,
        each_identifier: each_identifier_query = False,  # type: ignore[valid-type]
    ) -> Response:
        def fewer(_data: dict[str, Any]) -> str:
            return (
                "Send as many taken evenly from the whole list: they date it as well (measured: 10,000 names of one "
                "release give the range that 20,000 give)."
            )

        body, _ = await list_of(
            request,
            schemas.DatingRequest,
            {"to_release": to_release, "written": written_in, "each_identifier": each_identifier},
            functools.partial(counted_lists, limit="dating_max", advice=fewer),
        )
        identifiers = checked_identifiers(body.identifiers)
        arguments = body.model_dump(exclude={"identifiers"})

        def work(_deadline: float) -> dict[str, Any]:
            return {
                "organism": graph.organism,
                "arguments": arguments,
                **service.date_list(graph, identifiers, body.to_release, body.written, each=body.each_identifier),
            }

        body_bytes = await on_search_thread(request, work, written(advice_of(identifiers=len(identifiers))))
        return answered(body_bytes, graph)

    @app.post(
        f"{API_PREFIX}/organisms/{{organism}}/join",
        response_model=None,
        responses=responses(
            "join",
            {
                "model": schemas.JoinResponse,
                "content": {
                    "text/tab-separated-values": contract.join_tsv_content(),
                    "text/html": contract.join_html_content(),
                },
                "description": (
                    "JSON (`format=json`): IDTrack's report of the join; or its table (`format=tsv`) or its page "
                    "(`format=html`), as files."
                ),
                "headers": {
                    "Content-Disposition": {
                        "description": (
                            'With `format=tsv` or `format=html`: `attachment; filename="idtrack_<organism>_<to_release>'
                            "_<the first 12 characters of the graph's digest>_join.<tsv or html>\"`."
                        ),
                        "schema": {"type": "string"},
                    }
                },
            },
        ),
        tags=["conversion"],
        summary="Join two lists through identifier history, beside every exact join, with IDTrack's report",
        operation_id="join",
        description=schemas.points(
            ("Join two lists by the gene each identifier leads to, whatever release each list was written at."),
            f"{schemas.JOIN_RULE}",
            (
                "The answer is IDTrack's report: one row per identifier of either list, the summary per list "
                "by class, route and way of joining, the identifiers with the most counts of each class, the "
                "provenance, and a sentence for a Methods section."
            ),
            "`format=tsv` gives its table and `format=html` its page, as IDTrack writes them.",
            (
                "Each list holds at most `join_max` identifiers (`GET /api/v1/limits`); a longer one is `413 "
                "too_many_identifiers`, `argument` naming `a` or `b`. A join of more than `join_readings_max` readings "
                "is `413 too_many_readings`: an identifier is read once at every release its list is read at, so a "
                "list read at releases 48 to 75 takes 28 times what it takes at release 75. `details` names each list "
                "to be read at one release (`from_release_a`, `from_release_b`) so that the join fits. A join that "
                "still needs more than the time of one request (`request_seconds`) is stopped: `503 "
                "request_budget_exceeded`. Join such lists with IDTrack itself (`idtrack join`)."
            ),
            (
                "It is one search over both lists, charged to the client's search time as it took. The same "
                "request in another format within a few minutes is written from the kept report and counts as "
                "a read."
            ),
            "It is IDTrack's `API.join`.",
        ),
        dependencies=[Depends(only("format"))],
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": {"$ref": "#/components/schemas/JoinRequest"}}},
            }
        },
    )
    async def join(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        answer_format: Annotated[
            Literal["json", "tsv", "html"],
            Query(
                alias="format",
                description=(
                    "`json` (default): IDTrack's `JoinReport.to_dict()`; `tsv`: its table with its provenance "
                    "(`JoinReport.to_tsv`); `html`: its page (`JoinReport.to_html`)."
                ),
            ),
        ] = "json",
    ) -> Response:
        body: schemas.JoinRequest = await body_of(
            request,
            schemas.JoinRequest,
            functools.partial(counted_lists, limit="join_max", advice=functools.partial(larger_join, graph)),
        )
        identity = graph.graph.identity()
        target = identity.snapshot_release if body.to_release is None else body.to_release
        lists = (checked_identifiers(body.a, "a"), checked_identifiers(body.b, "b"))
        service.check_database_text(body.to_database, "to_database")
        from_releases = releases_of_lists(body)
        arguments = body.model_dump(exclude={"a", "b", "counts_a", "counts_b"})
        asked = {
            "from_release_a": body.from_release_a,
            "from_release_b": body.from_release_b,
            "to_release": body.to_release,
            "to_database": body.to_database,
        }
        command = f"idtrack-web {idtrack_web_api.__version__} POST {request.url.path}, request {_request_id(request)}"
        advice = advice_of(identifiers=len(lists[0]) + len(lists[1]))
        state = request.scope["state"]
        # What each identifier is to its gene is read from the kept report, and how sure its answer is stands in one
        # that was made with it: the same join with these and without is one.
        key = kept.request_key(
            graph.organism, identity.content_digest, body.model_dump(exclude={"each_identifier", "certainty"})
        )
        owner = str(state.get("owner", ""))

        def write(joined: Joined) -> bytes:
            """Write the report in the format asked, within the answer's bound."""
            if answer_format == "json":
                return written(advice)(_joined(graph, joined, arguments, state))
            if answer_format == "html":
                page = joined.html().encode("utf-8")
                if len(page) > settings.response_max_bytes:
                    raise too_large(writing.TooLargeError(len(page), settings.response_max_bytes), advice)
                return page
            out = writing.TextOut(settings.response_max_bytes)
            try:
                joined.tsv(out)
            except writing.TooLargeError as error:
                raise too_large(error, advice) from None
            return out.bytes()

        found = kept_reports.get(key)
        if found is not None and (found.joined.certainty is not None or not body.certainty):
            # The report this worker made of the same request on the same graph: written again without a search. Sent
            # to the client whose request made it as a read; to another, as the search it would have been (as the
            # outer layer answers from memory: idtrack_web_api.guard).
            if found.owner == owner:
                state["from_memory"] = True
            text = await anyio.to_thread.run_sync(write, found.joined)
        else:
            made: dict[str, Any] = {}

            def work(_deadline: float) -> Joined:
                try:
                    joined = graph.graph.join(
                        lists,
                        (body.counts_a, body.counts_b),
                        from_releases,
                        to_release=body.to_release,
                        to_database=body.to_database,
                        command=command,
                        readings_max=settings.join_readings_max,
                        certain=body.certainty,
                    )
                except TooManyReadingsError as problem:
                    raise too_many_readings(graph, problem.sides, asked) from None
                except InputRefusedError as problem:
                    raise service.answered(problem, asked, "body", graph.organism) from None
                made["joined"] = joined
                return joined

            def write_and_measure(joined: Joined) -> bytes:
                text = write(joined)
                # A report is kept by the length of its JSON, whatever format was asked first.
                made["size"] = len(text) if answer_format == "json" else len(_json_bytes(joined.body()))
                return text

            text = await on_search_thread(request, work, write_and_measure, join_stopped)
            kept_reports.put(key, made["joined"], made["size"], owner)
        if answer_format == "json":
            return answered(text, graph)
        name = f"idtrack_{graph.organism}_{target}_{(identity.content_digest or 'none')[:12]}_join.{answer_format}"
        media = "text/html" if answer_format == "html" else "text/tab-separated-values"
        return answered(
            text,
            graph,
            media_type=f"{media}; charset=utf-8",
            **{"Content-Disposition": f'attachment; filename="{name}"'},
        )

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/genes-named",
        response_model=None,
        responses=responses(
            "genes_named", {"model": schemas.GenesNamedResponse, "description": "The matches, and their genes today."}
        ),
        tags=["names"],
        summary="The genes a name names, per database and release, and what each is today",
        operation_id="genes_named",
        description=schemas.points(
            "The genes a name names: per database, with the releases at which the database gave it.",
            "A name is a symbol, a synonym or an accession.",
            "`had_by` gives the same gene by gene, as an answer to the name holds it.",
            "`genes` says for each of these genes what it is at the graph's last release, with its symbol.",
            "`lives` says when each is listed, under which symbols, and when it has the name.",
            (
                "With `release`, only the matches that hold there. To convert the name as it was then, ask "
                "`GET .../convert` with that release as `from_release`."
            ),
            (
                "It is IDTrack's `API.genes_named`, with the names Ensembl gives to a transcript or a protein of a "
                "gene, as it did with those of NCBI and UniProt before release 63, and with a gene outside the "
                "reference sequence at the releases where no gene on it has the name."
            ),
        ),
        dependencies=[Depends(only("name", "fold_case", "release"))],
    )
    async def genes_named(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        name: Annotated[
            str,
            Query(
                description="The name to look up, such as the symbol `TP53`; white space at its ends is no part of it.",
                examples=["TP53"],
            ),
        ],
        *,
        fold_case: _boolean_query("`true`: letter case is ignored, so `tp53` finds `TP53`.") = False,  # type: ignore[valid-type]
        release: _release_query(  # type: ignore[valid-type]
            "Only the matches that hold at this release; left out: every match, each with its `releases`."
        ) = None,
    ) -> Response:
        service.require_text(name, "name", settings)
        service.require_present(name, "name", "the name to look up, such as `TP53`")
        arguments = {"name": name, "fold_case": fold_case, "release": release}
        body = await on_search_thread(
            request,
            lambda deadline: {
                "organism": graph.organism,
                "arguments": arguments,
                **service.genes_named(graph, name, settings, deadline, fold_case=fold_case, release=release),
            },
            written(advice_of()),
        )
        return answered(body, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/genes-around",
        response_model=None,
        responses=responses(
            "genes_around",
            {"model": schemas.GenesAroundResponse, "description": "The genes, and the genes of their names."},
        ),
        tags=["names"],
        summary="What lies around genes: the life of each, its links to other gene IDs, and the genes of its names",
        operation_id="genes_around",
        description=schemas.points(
            f"Up to {around.GENES_MOST} Ensembl gene IDs at once: what a drawing of them can open further.",
            "`genes[].life`: when the gene ID is listed, in which versions and under which symbols.",
            (
                "`genes[].events`: the recorded links that join it to other gene IDs, by the two releases of each: "
                "those that passed into it (`before`) and those it passed to (`after`)."
            ),
            "`names`: for each symbol of the genes, and for the `name` sent, the gene IDs that have had it.",
            "It is what Ensembl's records say of these IDs; it chooses no gene.",
        ),
        dependencies=[Depends(only("genes", "name", "identifier"))],
    )
    async def genes_around(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        genes: Annotated[
            str,
            Query(
                description=(
                    f"Ensembl gene IDs, with or without version, separated by commas: at most {around.GENES_MOST}."
                ),
                examples=["ENSG00000185990,ENSG00000274791"],
            ),
        ],
        name: Annotated[
            str | None,
            Query(
                description=(
                    "A name, a synonym or an accession: `asked` of each life then holds the releases at which the gene "
                    "had it."
                ),
                examples=["F8A1"],
            ),
        ] = None,
        identifier: Annotated[
            str | None,
            Query(
                description=(
                    "The identifier of an answer: its `graph_id`, or an Ensembl ID without its version. "
                    "`asked` of each life then holds the releases at which it stands for the gene, as in "
                    "`path.lives` of an explained answer, and not those of `name`."
                ),
                examples=["F8A1"],
            ),
        ] = None,
    ) -> Response:
        if name is not None:
            service.require_text(name, "name", settings)
            service.require_present(name, "name", "a name, such as `F8A1`, or leave the parameter out")
        if identifier is not None:
            service.require_text(identifier, "identifier", settings)
            service.require_present(
                identifier, "identifier", "an identifier, such as `F8A1`, or leave the parameter out"
            )
        body = await on_search_thread(
            request,
            lambda _deadline: {
                "organism": graph.organism,
                "arguments": {"genes": genes, "name": name, "identifier": identifier},
                **service.genes_around(graph, genes, name, identifier, settings),
            },
            written(advice_of()),
        )
        return answered(body, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/names-near",
        response_model=None,
        responses=responses("names_near", {"model": schemas.NamesNearResponse, "description": "The names."}),
        tags=["names"],
        summary="The gene symbols one letter away from a text",
        operation_id="names_near",
        description=schemas.points(
            "For a text the graph does not hold: the gene symbols that differ from it by one letter.",
            (
                "`copy_of`: the name without its number, for a repeated name that a tool made unique (`TP53-1`): what "
                "a list that also holds that name reads it as."
            ),
            "A letter may be missing, added, exchanged with the one beside it, or another one; letter case is ignored.",
            "They are names to choose from, not an answer.",
            "A text under 3 or over 24 characters has none.",
        ),
        dependencies=[Depends(only("name"))],
    )
    async def names_near(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        name: Annotated[str, Query(description="The text, such as `GAPHD`.", examples=["GAPHD"])],
    ) -> Response:
        service.require_text(name, "name", settings)
        service.require_present(name, "name", "the text to look near, such as `GAPHD`")
        body = await on_search_thread(
            request,
            lambda _deadline: {
                "organism": graph.organism,
                "arguments": {"name": name},
                "copy_of": graph.graph.copied_name(name),
                "names": service.names_near(graph, name),
            },
            written(advice_of()),
        )
        return answered(body, graph)

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/names-of",
        response_model=None,
        responses=responses("names_of", {"model": schemas.NamesResponse, "description": "The matches."}),
        tags=["names"],
        summary="The names external databases give a gene, per database and release",
        operation_id="names_of",
        description=schemas.points(
            "The names external databases give one gene, each with the releases at which it holds.",
            (
                "A gene ID with its version asks for that version. Without it, every version the graph holds "
                "is asked for, or at a `release` the version listed there."
            ),
            "Each match names the version it is of (`gene`).",
            (
                "It is IDTrack's `API.names_of`, with the names Ensembl gives to a transcript or a protein of the "
                "gene, and those a gene has while it lies outside the reference sequence, which that leaves out."
            ),
        ),
        dependencies=[Depends(only("gene", "release"))],
    )
    async def names_of(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        gene: Annotated[
            str,
            Query(
                description=(
                    "An Ensembl gene ID, with its version (`ENSG00000141510.20`) or without it (every version the "
                    "graph holds)."
                ),
                examples=["ENSG00000141510.20"],
            ),
        ],
        release: _release_query(  # type: ignore[valid-type]
            "Only the names that hold at this release; left out: every name, each with its `releases`."
        ) = None,
    ) -> Response:
        service.require_text(gene, "gene", settings)
        service.require_present(gene, "gene", "an Ensembl gene ID, such as `ENSG00000141510.20`")
        body = await on_search_thread(
            request,
            lambda _deadline: {
                "organism": graph.organism,
                "arguments": {"gene": gene, "release": release},
                "matches": service.names_of(graph, gene, release),
            },
            written(advice_of()),
        )
        return answered(body, graph)

    example_gene = examples.first_gene("homo_sapiens")

    @app.get(
        f"{API_PREFIX}/organisms/{{organism}}/genes/{{gene}}",
        response_model=None,
        responses=responses("gene_page", {"model": schemas.GeneLifeModel, "description": "The gene ID's life."}),
        tags=["organisms"],
        summary="One gene ID's whole life: its versions, places and names, and the links to and from it",
        operation_id="gene_page",
        description=schemas.points(
            "One Ensembl gene ID over every release of the graph.",
            "`active` and `retired`: the releases that list it, and the first that no longer does.",
            (
                "`versions`: each with its releases, its places on the assemblies, and the releases at which "
                "it lies outside the reference sequence."
            ),
            "`names`: every name an external database gives it, with the releases, wherever it lies.",
            (
                "`within`, `before`, `after`: the recorded links between its own versions, from other gene "
                "IDs to it, and from it to other gene IDs."
            ),
            "`lives`: the releases that list it as runs, then those of every gene ID the recorded links join it to.",
            (
                "It is what Ensembl's records say of this ID; it chooses no gene. For the gene a retired ID "
                "leads to, convert it."
            ),
            (
                "A name or a transcript ID is `404 unknown_gene`: `GET .../genes-named` gives the genes of a "
                "name, and `GET .../convert` takes any identifier."
            ),
            "It is IDTrack's `API.gene_page`.",
        ),
        dependencies=[Depends(only())],
    )
    async def gene_page(
        request: Request,
        graph: Annotated[LoadedGraph, Depends(graph_of)],
        gene: Annotated[
            str,
            PathParam(
                description=(
                    f"An Ensembl gene ID, without its version (`{example_gene}`) or with it: the same life either way. "
                    "A version the graph does not hold is `404 unknown_gene`."
                ),
                examples=[example_gene],
            ),
        ],
    ) -> Response:
        service.require_text(gene, "gene", settings)
        service.require_present(gene, "gene", f"an Ensembl gene ID, such as `{example_gene}`")
        body = await on_search_thread(request, lambda _deadline: service.gene_page(graph, gene), written(advice_of()))
        return answered(body, graph)

    def base_url(request: Request) -> str:
        """The site's address for absolute links: ``public_url``, else the request's, if its host is a plain name."""
        if settings.public_url:
            return settings.public_url
        host = request.headers.get("host", "")
        if not _HOST.fullmatch(host):
            return ""  # links relative to the site, rather than to a host the request named oddly
        return f"{request.url.scheme}://{host}"

    texts: dict[tuple[str, str], tuple[bytes, bytes, str]] = {}

    held = [
        {
            "organism": organism,
            "aliases": list(organism_aliases(organism)),
            "releases": list(graph.description.get("releases", [])),
            "example": examples.request_of(organism, str(graph.description["content_digest"])),
        }
        for organism, graph in registry.graphs.items()
    ]

    def text_answer(
        request: Request, kind: str, make: Callable[[str], str], media_type: str = "text/markdown"
    ) -> Response:
        """A text for programs: made once per site address, compressed for a client that accepts it, revalidated."""
        base = base_url(request)
        found = texts.get((kind, base))
        if found is None:
            body = make(base).replace(DOCS_URL, settings.docs_url).encode("utf-8")
            found = (
                body,
                gzip.compress(body, compresslevel=9, mtime=0),
                hashlib.blake2b(body, digest_size=16).hexdigest(),
            )
            if len(texts) < 32:
                texts[(kind, base)] = found
        body, packed, digest = found
        coded = accepts_gzip(request.headers.get("accept-encoding"))
        etag = f'"{digest}-gzip"' if coded else f'"{digest}"'
        headers = {"Cache-Control": "no-cache", "ETag": etag, "Vary": "Accept-Encoding"}
        wanted = request.headers.get("if-none-match")
        if wanted is not None and any(
            t.strip() == "*" or t.strip().removeprefix("W/").strip('"').removesuffix("-gzip") == digest
            for t in wanted.split(",")
        ):
            return Response(status_code=304, headers=headers)
        if coded:
            headers["Content-Encoding"] = "gzip"
        return Response(content=packed if coded else body, media_type=f"{media_type}; charset=utf-8", headers=headers)

    @app.get("/llms.txt", include_in_schema=False)
    async def llms_txt(request: Request) -> Response:
        return text_answer(request, "llms", lambda base: docs.llms_txt(base, openapi(), held, settings))

    @app.get("/llms-full.txt", include_in_schema=False)
    async def llms_full_txt(request: Request) -> Response:
        return text_answer(request, "llms-full", lambda base: docs.llms_full_txt(base, openapi(), held))

    @app.get("/clients/{name}", include_in_schema=False)
    async def client(request: Request, name: str) -> Response:
        if name not in clients.CLIENTS:
            msg = "not_found"
            raise ApiError(
                msg,
                f"There is no client `{name}`; the clients are {listed(list(clients.CLIENTS))}.",
                allowed=list(clients.CLIENTS),
            )
        media_type, _ = clients.CLIENTS[name]
        return text_answer(request, f"clients/{name}", lambda base: clients.text(name, base), media_type)

    def openapi() -> dict[str, Any]:
        """The document, completed by :py:func:`idtrack_web_api.contract.complete` (enums, examples, headers)."""
        if app.openapi_schema is None:
            from fastapi.openapi.utils import get_openapi

            document = get_openapi(
                title=app.title, version=app.version, summary=app.summary, description=app.description,
                routes=app.routes, tags=app.openapi_tags,
            )  # fmt: skip
            app.openapi_schema = contract.complete(document)
        return app.openapi_schema

    app.openapi = openapi  # type: ignore[method-assign]
    index_body = {"body": _json_bytes(contract.index(openapi(), page=settings.static_dir is not None))}

    if settings.static_dir is not None:
        preload = {
            f"{API_PREFIX}/organisms": organisms_body,
            f"{API_PREFIX}/version": version_body,
            f"{API_PREFIX}/releases": releases_body,
            f"{API_PREFIX}/limits": limits_body,
        }

        def resolve(name: str) -> str | None:
            graph = registry.get(name)
            return None if graph is None else graph.organism

        _serve_frontend(
            app,
            settings.static_dir,
            methods_at,
            not_allowed,
            resolve,
            preload,
            {f"{API_PREFIX}/vocabulary": vocabulary_body},
            base_url,
            {organism: _card(graph) for organism, graph in registry.graphs.items()},
            last_releases=last_releases,
            analytics_id=settings.analytics_id,
            https_route=settings.https_route,
            docs_url=settings.docs_url,
            public_url=settings.public_url,
        )
        # What the build's pages ask before a visitor chose anything, of the graphs held here.
        graphs = tuple(f"{API_PREFIX}/organisms/{organism}/" for organism in registry.graphs)
        app.state.examples = [address for address in app.state.frontend.asked() if address.startswith(graphs)]
    return app


def _sent_path(request: Request) -> bytes:
    """Return the path as the client sent it (its escapes kept), for the page that quotes it.

    Args:
        request: The request.

    Returns:
        bytes: The ASGI scope's ``raw_path``, else the decoded path encoded.
    """
    raw = request.scope.get("raw_path")
    return raw if isinstance(raw, bytes) and raw else request.url.path.encode()


def _serve_frontend(
    app: FastAPI,
    root: Path,
    methods_at: Callable[[str], list[str]],
    not_allowed: Callable[..., ApiError],
    resolve: Callable[[str], str | None] = lambda name: name,
    preload: dict[str, bytes] | None = None,
    apart: dict[str, bytes] | None = None,
    site_of: Callable[[Request], str] = lambda _request: "",
    organisms: dict[str, tuple[str, str]] | None = None,
    *,
    last_releases: Mapping[str, int] | None = None,
    analytics_id: str | None = None,
    https_route: str | None = None,
    docs_url: str = DOCS_URL,
    public_url: str | None = None,
) -> None:
    """Serve the built frontend: its files, and ``index.html`` for every other path without a file extension.

    Text files go compressed to clients that accept gzip, the content-hashed files under ``assets/`` are cached as
    immutable and every other file is revalidated (:py:mod:`idtrack_web_api.frontend`). A path of the page's routes
    gets ``index.html`` with ``200``; any other path without a file extension, and any path that names no file where
    the request asks for HTML (``/index.html`` too), gets it with ``404`` (the page says so), so that the status
    tells crawlers and link checkers the truth; so does the page of an organism the server does not hold, and a
    gene's page in it (``/organisms/<name>``, ``/organisms/<name>/genes/<gene id>``: ``404``); a gene's page is a
    page whatever its Accept, though its id's version holds a dot. Every other path that names no file is a JSON
    ``404``. Every path under ``/api`` that is no endpoint is a JSON ``404`` (``405`` with ``Allow`` where the path
    takes other methods). ``/robots.txt`` and ``/sitemap.xml`` are made from the site's address, the build's pages
    and the graphs held; ``security.txt`` is the build's, with its canonical address where the server is set to its
    public one.

    Args:
        app: The application.
        root: The built frontend.
        methods_at: The methods an API path takes.
        not_allowed: The refusal of a method a path does not take.
        resolve: The production name of an organism by any of its names (``None``: not held).
        preload: The answers written into the page.
        apart: The answers the page needs first that are served beside it, at an address of their content.
        site_of: The site's address for absolute links, for a request.
        organisms: The graphs held by production name (their pages are in the sitemap), each with its page's title and
            description (:py:func:`_card`).
        last_releases: The last release of each graph held, by production name.
        analytics_id: The measurement id the site counts visits with, or ``None`` (the page's policy allows Google's
            hosts only with one; the privacy page's frame names it).
        https_route: How visitors reach the server over https, or ``None`` (the privacy page's frame names it).
        docs_url: The address of IDTrack's documentation the server is set to (written into the pages' frames).
        public_url: The site's public address, where the server is set to one (``security.txt``'s ``Canonical``).
    """
    files = Frontend(root, preload, apart=apart, analytics_id=analytics_id, https_route=https_route, docs_url=docs_url)
    app.state.frontend = files
    cards = organisms or {}
    lasts = last_releases or {}
    held = sorted(cards)

    def site_text(request: Request, body: str, media: str) -> Response:
        data = body.encode("utf-8")
        tag = f'"{hashlib.blake2b(data, digest_size=12).hexdigest()}"'
        headers = {"Cache-Control": SITE_TEXT_CACHE, "ETag": tag}
        if names_tag(request.headers.get("if-none-match"), tag):
            return Response(status_code=304, headers=headers)
        return Response(content=data, media_type=media, headers=headers)

    @app.get("/robots.txt", include_in_schema=False)
    async def robots(request: Request) -> Response:
        return site_text(request, robots_txt(site_of(request)), "text/plain; charset=utf-8")

    @app.get("/sitemap.xml", include_in_schema=False)
    async def sitemap(request: Request) -> Response:
        return site_text(request, sitemap_xml(site_of(request), files.pages(), held), "application/xml")

    @app.get("/.well-known/security.txt", include_in_schema=False)
    async def security_txt(request: Request) -> Response:
        # The build's file, with its canonical address (RFC 9116, 2.5.2) where the server knows its public one.
        target = files.file(".well-known/security.txt")
        if target is None:
            msg = "not_found"
            raise ApiError(msg, "There is no file /.well-known/security.txt.")
        if not public_url:
            return files.answer(target, request.headers)
        text = target.read_text(encoding="utf-8").rstrip("\n")
        canonical = f"Canonical: {public_url}/.well-known/security.txt"
        return site_text(request, f"{text}\n{canonical}\n", "text/plain; charset=utf-8")

    def page_at(path: str) -> tuple[bool, str, tuple[str, str] | None]:
        # Whether a path is a page this server serves, its canonical address and its graph's card: a graph's page and a
        # gene's page in it by the graph's production name, whatever name the address used; neither where the server
        # does not hold the graph (the page says so, the status too).
        page = files.is_page(f"/{path}")
        organism = ORGANISM_PAGE.match(f"/{path}")
        gene = GENE_PAGE.match(f"/{path}")
        named = organism or gene
        name = None if named is None else resolve(named.group(1))
        if named is not None and name is None:
            return False, "/" + path.strip("/"), None
        if gene is not None:
            return page, f"/organisms/{name}/genes/{gene.group(2)}", None
        if organism is not None and name is not None:
            return page, f"/organisms/{name}", cards.get(name)
        return page, "/" + path.strip("/"), None

    @app.get("/{path:path}", include_in_schema=False, name="frontend")
    async def frontend(request: Request, path: str) -> Response:
        if path == "api" or path.startswith("api/"):
            methods = methods_at(f"/{path}")
            if methods:
                raise not_allowed(request, methods)
            msg = f"/{path}"
            raise app.state.no_endpoint(msg)
        apart = files.apart(path, request.headers, request.url.query)
        if apart is not None:
            return apart
        target = files.file(path)
        if target is not None:
            return files.answer(target, request.headers)
        asks_page = (
            "." not in Path(path).name
            or GENE_PAGE.match(f"/{path}") is not None
            or prefers_html(request.headers.get("accept"))
        )
        if asks_page and files.index.is_file():
            page, canonical, card = page_at(path)
            frame = frame_of(f"/{path}", asked=frozenset(request.query_params)) if page else "none"
            # An answer's conversion goes with the document (its address as the page will ask it).
            asked = resolve(request.query_params.get("organism") or "") if frame == "answer" else None
            params = request.query_params
            repeated = frozenset(k for k, n in collections.Counter(k for k, _ in params.multi_items()).items() if n > 1)
            return files.answer(
                files.index,
                request.headers,
                status=200 if page else 404,
                frame=frame,
                site=site_of(request),
                canonical=canonical,
                card=card,
                conversion=None if asked is None else early_conversion(asked, lasts[asked], params, repeated),
                quoted=None if page else quoted_address(_sent_path(request), request.scope.get("query_string", b"")),
                identifier=request.query_params.get("id") if frame == "answer" else None,
                organism=request.query_params.get("organism"),
            )
        msg = "not_found"
        raise ApiError(msg, f"There is no file /{path}.")


#: The fields of ``/limits`` that are per-client allowances (:py:mod:`idtrack_web_api.limits`), applied only where
#: ``rate_per_minute`` is above 0; every other bound holds on every server.
ALLOWANCE_FIELDS: tuple[str, ...] = (
    "rate_per_minute",
    "rate_burst",
    "read_share",
    "network_share",
    "rate_search_seconds",
    "rate_search_burst_seconds",
    "rate_concurrent_searches",
)


def limits(settings: Settings) -> dict[str, Any]:
    """Return the body of ``/limits``: the bounds of the server's settings.

    Args:
        settings: The server's settings.

    Returns:
        dict[str, Any]: As :py:class:`idtrack_web_api.schemas.LimitsResponse` describes it.
    """
    return {
        "batch_max": settings.batch_max,
        "dating_max": settings.dating_max,
        "join_max": settings.join_max,
        "join_readings_max": settings.join_readings_max,
        "identifier_max_length": settings.identifier_max_length,
        "body_max_bytes": settings.body_max_bytes,
        "list_body_max_bytes": settings.list_body_max_bytes,
        "uri_max_bytes": URI_MAX_BYTES,
        "response_max_bytes": settings.response_max_bytes,
        "request_seconds": float(settings.request_seconds),
        "queue_seconds": float(settings.queue_seconds),
        "search_seconds": float(settings.search_seconds),
        "search_states": settings.search_states,
        "rate_per_minute": settings.rate_per_minute,
        "rate_burst": settings.rate_burst,
        "read_share": READ_SHARE,
        "network_share": NETWORK_SHARE,
        "rate_search_seconds": float(settings.rate_search_seconds),
        "rate_search_burst_seconds": float(settings.rate_search_burst_seconds),
        "queue_max": settings.queue_max,
        "head_seconds": float(settings.head_seconds),
        "body_seconds": float(settings.body_seconds),
        "answer_cache_bytes": settings.answer_cache_bytes,
        "allowances_enforced": settings.rate_per_minute > 0,
        "allowance_fields": list(ALLOWANCE_FIELDS),
        "rate_concurrent_searches": settings.rate_concurrent_searches,
        "send_seconds": float(settings.send_seconds),
        "send_min_bytes_per_second": SEND_MIN_RATE,
        "sending_max_bytes": settings.sending_max_bytes,
    }


def _card(graph: LoadedGraph) -> tuple[str, str]:
    """Return a graph's page's title and description, as its link cards give them.

    The title is the organism's name as the page writes it (``web/src/lib/organismNames.ts``); the description names
    the releases and the genome assemblies the graph holds.
    """
    name = graph.organism.replace("_", " ")
    name = name[:1].upper() + name[1:]
    description = graph.description
    releases = list(description.get("releases", []))
    assemblies = [str(a.get("name")) for a in description.get("assemblies", []) if a.get("name")]
    span = f"releases {releases[0]} to {releases[-1]}" if releases else "no release"
    held = f", {listed_words(assemblies)}" if assemblies else ""
    return (
        f"{name} · IDTrack",
        f"The {name} graph of IDTrack: Ensembl {span}{held}; what it holds, its databases and its history.",
    )


def listed_words(items: list[str]) -> str:
    """Return items as words: ``A, B and C``."""
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"


def _version(registry: Registry, settings: Settings) -> dict[str, Any]:
    """Return the body of ``/version``: the versions, the build, and the settings the pages state.

    The settings are the documentation's address, the measurement id of the statistics and the route of https; and,
    where the graph files are published for download, each graph's address there (its file under IDTrack's name).
    """
    graphs = []
    for graph in registry.graphs.values():
        identity = graph.graph.identity()
        graphs.append(
            {
                "organism": graph.organism,
                "snapshot_release": identity.snapshot_release,
                "file": graph.entry.file.model_dump(mode="json"),
                "format_version": identity.format_version,
                "content_digest": identity.content_digest,
                **package_version(identity.package_version),
                "package_commit": identity.package_commit,
                "build_date": identity.build_date,
                "download": None if settings.graphs_url is None else settings.graphs_url + graph.graph.file_name(),
            }
        )
    return {
        "api_version": idtrack_web_api.__version__,
        "commit": settings.commit,
        "idtrack_version": idtrack_version(),
        "idtrack_commit": idtrack_commit(),
        "graph_format_version": FORMAT_VERSION,
        "manifest": registry.manifest_file.model_dump(mode="json"),
        "manifest_from_cache": registry.from_cache,
        "graphs": graphs,
        "catalogue": [{**entry, "served": entry["organism"] in registry.graphs} for entry in released_graphs()],
        "docs_url": settings.docs_url,
        "analytics_id": settings.analytics_id,
        "https_route": settings.https_route,
    }


def server_identity(registry: Registry, settings: Settings) -> str:
    """Return what every ``ETag`` of a server includes: all that its answers are made of beside the request.

    That is the graphs held with the files published beside them (their digests), the settings an answer gives or is
    bounded by, the code of this package and of IDTrack (its files' contents), and every other package and the
    interpreter by their versions. A server started again over the same of all these tags its answers as before, so
    that what a client or an edge holds is confirmed and not sent again; a change of any one of them tags every answer
    anew.

    Args:
        registry: The loaded graphs.
        settings: The server's settings.

    Returns:
        str: A digest.
    """
    made_of = [
        _version(registry, settings),
        limits(settings),
        [[g.entry.model_dump(mode="json"), g.graph.identity().content_digest] for g in registry.graphs.values()],
        sorted({f"{d.name} {d.version}" for d in metadata.distributions()}),
        sys.version,
    ]
    digest = hashlib.blake2b(json.dumps(made_of, sort_keys=True).encode(), digest_size=16)
    for package in ("idtrack_web_api", "idtrack"):
        root = Path(str(resources.files(package)))
        for path in sorted(root.rglob("*")):
            if path.suffix != ".pyc" and path.is_file():
                digest.update(f"\n{package}/{path.relative_to(root)} {path.stat().st_size}\n".encode())
                digest.update(path.read_bytes())
    return digest.hexdigest()


def asgi_app(settings: Settings, registry: Registry, monitor: LoadMonitor | None = None) -> Guard:
    """Return what a server runs: the application inside its outer layer.

    The allowances' table and the load monitor's are made here, in the process that later forks the workers, so the
    workers share them; so are the answers computed once per graph (the history, the lineages).

    Args:
        settings: The server's settings.
        registry: The loaded graphs.
        monitor: The load monitor (``None``: one over the system's ``/proc``).

    Returns:
        Guard: The application.
    """
    limiter = RateLimiter(
        settings.rate_per_minute,
        settings.rate_burst,
        settings.rate_search_seconds,
        settings.rate_search_burst_seconds,
        concurrent_searches=settings.rate_concurrent_searches,
    )
    monitor = monitor or LoadMonitor(settings.workers)
    app = create_app(settings, registry, monitor)
    frontend: Frontend | None = getattr(app.state, "frontend", None)
    page = frontend.policy if frontend is not None else None
    return Guard(
        app,
        settings,
        limiter,
        monitor,
        identity=server_identity(registry, settings),
        page=page,
        methods=app.state.methods_at,
        defaults=app.state.defaults_at,
        ahead=[*app.state.fixed, *app.state.examples],
        body_bound=app.state.body_bound_at,
    )


__all__ = ["API_PREFIX", "STATUS_PATH", "Guard", "asgi_app", "create_app", "limits", "read_json_body"]
