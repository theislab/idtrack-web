"""The API's contract as a program reads it: what the OpenAPI document holds beyond what FastAPI writes.

FastAPI writes the endpoints, parameters and schemas; :py:func:`complete` adds, from the API's own tables, what a
client needs to use the API from the document alone:

- **answers left open, requests closed**: v1 adds fields and codes, so no schema of an answer refuses a field it does
  not name; the bodies of requests do (:py:data:`_BODIES`), as the API does; :py:func:`closed` gives the strict form;
- **the lists of codes as enumerations beside any other string** (a code may be added), each with its meanings
  (``x-enum-descriptions``, in the order of ``enum``), from the
  same tables as ``/vocabulary`` (``tests/test_openapi.py`` compares them): the statuses, routes, changes, kinds of
  decision and agreements, origins, assembly relations, kinds of evidence and classes of place, note codes and tones,
  step kinds and reasons, reading reasons, place relations, the rules of shared identifiers, what an identifier of a
  join is to its gene, the error codes; a match (prefixes, then a step) as ``x-pattern`` with both tables;
- **the error codes each endpoint can answer** (:py:data:`ENDPOINT_ERRORS`), per status, in each response's text and as
  ``x-error-codes``, with the code's ``enum`` narrowed to them;
- **the headers** every answer carries (``X-Request-ID``, ``Server-Timing``), those of a ``GET`` of the API that is
  kept (``ETag``, ``Cache-Control``) and that of an error to retry after a wait (``Retry-After``);
- **examples**: real answers of this API over the human graph (``examples.json``, written by
  ``scripts/record_examples.py``; ``tests/test_real.py`` checks them against the graph where it is present), and the
  bounds of the default settings (:py:func:`_examples`), every one checked against its schema;
- ``servers``, ``license`` and ``externalDocs``; the batch's request body (read by the API's own strict reader).
"""

from __future__ import annotations

import copy
import json
import re
from importlib import resources
from pathlib import Path
from typing import Any

from idtrack_web_api import schemas
from idtrack_web_api.adapter import (
    AGREEMENTS,
    ASSEMBLY_RELATIONS,
    CHANGES,
    DECIDED_BY,
    EVIDENCE_KINDS,
    MATCH_PREFIXES,
    MATCH_STEPS,
    NOTE_CODES,
    NOTE_TONES,
    ORIGINS,
    PLACE_CLASSES,
    PLACE_RELATIONS,
    READING_REASONS,
    RELEASE_DATE_SOURCES,
    ROUTES,
    SHARED_IDENTIFIER_RULES,
    STATUSES,
    STEP_KINDS,
    STEP_REASONS,
    TABLE_COLUMNS,
)
from idtrack_web_api.certainty import CERTAINTIES, CLAIMS
from idtrack_web_api.changes import PROMISE
from idtrack_web_api.clients import CLIENTS
from idtrack_web_api.errors import CODES, RETRYABLE, TITLES
from idtrack_web_api.forms import TEXT_FORMS
from idtrack_web_api.had_by import NAME_KINDS
from idtrack_web_api.vocabulary import IDENTIFIER_KINDS

DESCRIPTION = (
    "Converts gene identifiers (Ensembl gene, transcript and protein IDs, symbols, IDs of other databases) between "
    "Ensembl releases, genome assemblies and databases, within one organism at a time, with IDTrack. Every answer is "
    "IDTrack's own, with the evidence and the path that led to it.\n\nWhat v1 promises:\n\n"
    + "\n".join(f"- {sentence}" for sentence in PROMISE)
)

#: Codes every endpoint can answer: a path and query too long, an unknown or repeated query parameter, a wrong method at
#: its path, a fault.
_EVERY = ("unknown_parameter", "uri_too_long", "method_not_allowed", "internal_error")
#: Codes of an endpoint that reads from memory: its allowance of reads.
_READ = (*_EVERY, "rate_limited")
#: Codes of an endpoint under ``/organisms/{organism}`` that reads from memory: an organism the server does not hold,
#: and one longer than the path parameter's bound (``maxLength``), refused before it is looked up.
_ORGANISM = (*_READ, "unknown_organism", "invalid_request")
#: Codes of every searching request: its allowances, the queue of searches, the client gone before its search, the
#: request's time budget, the answer's bound, a malformed parameter, an identifier or name the API cannot pass on.
_SEARCH = (
    *_READ,
    "unknown_organism",
    "invalid_request",
    "invalid_identifier",
    "server_busy",
    "request_timeout",
    "request_budget_exceeded",
    "response_too_large",
)
#: Codes of a request with a JSON body.
_BODY = ("payload_too_large", "unsupported_media_type", "too_many_identifiers")

#: The error codes each endpoint can answer, by ``operationId``: each reached by a test (``tests/test_errors.py``), and
#: every refusal a test meets checked to be listed for its endpoint (``tests/conftest.py``).
ENDPOINT_ERRORS: dict[str, tuple[str, ...]] = {
    "index": _READ,
    "health": _EVERY,
    "status": _READ,
    "version": _READ,
    "vocabulary": _READ,
    "list_releases": _READ,
    "changes": _READ,
    "limits": _READ,
    "list_organisms": _READ,
    "describe_organism": _ORGANISM,
    "final_databases": (*_ORGANISM, "unknown_release"),
    "databases_by_release": _ORGANISM,
    "history": _ORGANISM,
    "layers": _ORGANISM,
    "crosswalks": _ORGANISM,
    "lineages": (*_ORGANISM, "unknown_identifier", "missing_value"),
    "convert": (
        *_SEARCH,
        "unknown_release",
        "unknown_database",
        "invalid_argument",
        "missing_value",
        "search_budget_exceeded",
    ),
    "convert_each_database": (
        *_SEARCH,
        "unknown_release",
        "unknown_database",
        "invalid_argument",
        "missing_value",
        "search_budget_exceeded",
    ),
    "verify_evidence": (
        *_SEARCH,
        "unknown_release",
        "unknown_database",
        "invalid_argument",
        "missing_value",
        "search_budget_exceeded",
    ),
    "convert_batch": (*_SEARCH, *_BODY, "unknown_release", "unknown_database", "invalid_argument"),
    "convert_genes": (*_SEARCH, *_BODY, "unknown_release", "unknown_database"),
    "dating": (*_SEARCH, *_BODY, "unknown_release", "invalid_argument"),
    "join": (*_SEARCH, *_BODY, "too_many_readings", "unknown_release", "unknown_database", "invalid_argument"),
    "genes_named": (*_SEARCH, "unknown_release", "missing_value"),
    "genes_around": (*_SEARCH, "unknown_gene", "invalid_argument", "missing_value"),
    "names_near": (*_SEARCH, "missing_value"),
    "names_of": (*_SEARCH, "unknown_release", "unknown_identifier", "invalid_argument", "missing_value"),
    "gene_page": (*_SEARCH, "unknown_gene", "missing_value"),
}

#: Query parameters of an endpoint, by ``operationId``, that are given alone: each answers in place of the others, and
#: the endpoint refuses them together (``invalid_request``). Each one's text says so, and ``x-excludes`` names the
#: others, so that a client (a form of the API's reference) can empty them as one is set.
GIVEN_ALONE: dict[str, tuple[str, ...]] = {"lineages": ("limit", "id")}

#: IDTrack's input codes, which a batch item's error can carry.
_IDTRACK_INPUT = (
    "unknown_release",
    "unknown_database",
    "unknown_identifier",
    "missing_value",
    "invalid_argument",
    "invalid_input",
)

#: The codes a batch item's ``error.code`` can carry (:py:func:`idtrack_web_api.adapter.item_error_code`).
ITEM_ERROR_CODES = (*_IDTRACK_INPUT, "unknown_organism", "search_budget_exceeded", "internal_error")

#: The metrics of ``Server-Timing`` (:py:func:`idtrack_web_api.guard.server_timing` writes them) and what each
#: measures: the one text of them, which the OpenAPI document carries as ``x-metrics`` of the header (the page's
#: meanings are generated from it).
TIMING_METRICS: dict[str, str] = {
    "app": (
        "The server's whole time on the request, from the moment a worker took its connection until its answer "
        "started; it contains `queue`, `search` and `write`."
    ),
    "queue": (
        "For a request that searched: the time it waited for a search thread, in the queue the workers share and in "
        "its worker."
    ),
    "search": "For a request that searched: the search's own time.",
    "write": "For a request that searched: the time spent writing its answer and compressing it.",
    "cache": (
        '`cache;desc="revalidated"`: a `304` to an `If-None-Match` that names the answer\'s `ETag`. An answer sent '
        "again from the server's memory (for up to ten minutes) is not named, so that no client learns what another "
        "asked."
    ),
}

_CACHED_HEADERS = ("ETag", "Cache-Control")
#: The headers of an answer of one graph (an endpoint under ``/organisms/{organism}``).
_GRAPH_HEADERS = ("Idtrack-Version", "Idtrack-Graph-Digest")
HEADERS: dict[str, dict[str, Any]] = {
    "X-Request-ID": {
        "description": (
            "The request's ID (also `error.request_id`): the client's own `X-Request-ID` where it sent one of 1 to 64 "
            "letters, digits and `._:-`, else 32 hexadecimal digits the server made; quote it when reporting an "
            "`internal_error`."
        ),
        "schema": {"type": "string", "pattern": "^[A-Za-z0-9._:-]{1,64}$"},
    },
    "Idtrack-Version": {
        "description": "The version of IDTrack that answered (as `idtrack_version` of `GET /api/v1/version`).",
        "schema": {"type": "string"},
    },
    "Idtrack-Graph-Digest": {
        "description": (
            "The content digest of the graph that answered (`content_digest` of the organism in `GET "
            "/api/v1/version`): "
            "record it with the answer, so it stays tied to its graph without a second request."
        ),
        "schema": {"type": "string"},
    },
    "RateLimit-Policy": {
        "description": (
            "Where the per-client allowances apply (`allowances_enforced` of `GET /api/v1/limits`): each "
            "allowance as the "
            'IETF draft on rate-limit fields writes a policy, `"searches";q=30;w=15`: its name (as `allowance` of a '
            "`429` names it), `q` the most a client holds, `w` the seconds in which an empty allowance fills again."
        ),
        "schema": {"type": "string"},
    },
    "RateLimit": {
        "description": (
            'The client\'s standing in the allowances this request drew on, `"searches";r=29;t=1`: `r` what is left '
            "(whole units: requests, or seconds of search), `t` the seconds until it is full again."
        ),
        "schema": {"type": "string"},
    },
    "Server-Timing": {
        "description": (
            "The server's own time on the request, in milliseconds, as metrics `name;dur=` (`x-metrics` gives the "
            "meaning of each): "
            + "; ".join(f"`{name}`: {text[0].lower()}{text[1:].rstrip('.')}" for name, text in TIMING_METRICS.items())
            + "."
        ),
        "schema": {"type": "string"},
        "example": "app;dur=12.402, queue;dur=0.081, search;dur=11.734, write;dur=0.204",
        "x-metrics": TIMING_METRICS,
    },
    "Retry-After": {
        "description": "Whole seconds to wait before sending the request again.",
        "schema": {"type": "integer", "minimum": 1},
    },
    "ETag": {
        "description": (
            "The answer's tag: what the server's answers are made of (its versions, graphs and settings) and the "
            "request, digested, so a server started again over the same keeps it; send "
            "it as `If-None-Match` to be answered `304` while it holds (`-gzip` ends the tag of a compressed answer; "
            "either form matches)."
        ),
        "schema": {"type": "string"},
    },
    "Cache-Control": {
        "description": "`public, max-age=600`: an answer may be reused for ten minutes, then revalidated.",
        "schema": {"type": "string"},
    },
}

#: The meanings of the kinds of evidence and of the note codes, as their tables give them.
_EVIDENCE_MEANINGS: dict[str, str] = {code: str(kind["meaning"]) for code, kind in EVIDENCE_KINDS.items()}
_NOTE_MEANINGS: dict[str, str] = {code: meaning for code, (_, meaning) in NOTE_CODES.items()}

#: Where each closed set of codes is a field of a schema: (schema, property, table, whether in a list).
_ENUMS: tuple[tuple[str, str, dict[str, str], bool], ...] = (
    ("ConversionResult", "status", STATUSES, False),
    ("ConversionResult", "route", ROUTES, False),
    ("ConversionResult", "change", CHANGES, False),
    ("ConversionResult", "decided_by", DECIDED_BY, False),
    ("ConversionResult", "agreement", AGREEMENTS, False),
    ("ConversionResult", "origins_for", ORIGINS, True),
    ("ConversionResult", "origins_against", ORIGINS, True),
    ("ConversionResult", "assembly_relation", ASSEMBLY_RELATIONS, False),
    ("Candidate", "route", ROUTES, False),
    ("Candidate", "links", _EVIDENCE_MEANINGS, True),
    ("Note", "code", _NOTE_MEANINGS, False),
    ("Note", "tone", NOTE_TONES, False),
    ("EvidenceRow", "kind", _EVIDENCE_MEANINGS, False),
    ("EvidenceRow", "place", PLACE_CLASSES, False),
    ("OtherReading", "reason", READING_REASONS, False),
    ("PathStep", "kind", STEP_KINDS, False),
    ("PathStep", "reason", STEP_REASONS, False),
    ("PathStep", "places", PLACE_RELATIONS, False),
    ("SharedIdentifierCheck", "places", PLACE_RELATIONS, False),
    ("SharedIdentifierCheck", "through", SHARED_IDENTIFIER_RULES, True),
    ("ReleaseDate", "sources", RELEASE_DATE_SOURCES, True),
    ("JoinedIdentifier", "kind", IDENTIFIER_KINDS, False),
    ("GivenBy", "kind", NAME_KINDS, False),
    ("TextForm", "code", TEXT_FORMS, False),
    ("Certainty", "code", CERTAINTIES, False),
    ("Certainty", "because", CLAIMS, True),
    ("Rival", "claims", CLAIMS, True),
)


def enum_tables() -> dict[tuple[str, str], list[str]]:
    """Return every enumeration the document holds, by (schema, property), in its order.

    Returns:
        dict[tuple[str, str], list[str]]: The codes.
    """
    found = {(schema, prop): list(table) for schema, prop, table, _ in _ENUMS}
    found[("ErrorBody", "code")] = list(CODES)
    found[("ErrorInfo", "code")] = list(ITEM_ERROR_CODES)
    return found


def _match_pattern() -> str:
    prefixes = "|".join(re.escape(p) for p in MATCH_PREFIXES)
    steps = "|".join(re.escape(s) for s in MATCH_STEPS)
    return f"^(({prefixes}):)*({steps})$"


def _set_enum(prop: dict[str, Any], codes: list[str], meanings: dict[str, str], *, listed: bool) -> None:
    """Put an enumeration (and its meanings) on a property's string schema.

    The schema is the property's own, its items' for a list, or the second part's of a pair for a list of pairs.
    """
    target = prop.get("items", prop) if listed else prop
    if "prefixItems" in target:
        target = target["prefixItems"][1]
    branches = target.get("anyOf")
    if branches is not None:
        target = next(b for b in branches if b.get("type") == "string")
    known: dict[str, Any] = {"type": "string", "enum": codes}
    if meanings:
        known["x-enum-descriptions"] = [schemas.plain_text(meanings.get(c, "")) for c in codes]
    if branches is None:
        target.pop("type")
        target["anyOf"] = [known, dict(_LATER)]
    else:
        at = branches.index(target)
        branches[at : at + 1] = [known, dict(_LATER)]


#: The second form of a list of codes: v1 adds codes, so the document names those there are and takes any other.
_LATER = {"type": "string", "description": "A code added later: new ones may come."}


def closed(document: dict[str, Any]) -> dict[str, Any]:
    """Return the document as this version's answers fulfil it: no field and no code but those it names.

    The published document leaves both open, since v1 adds fields and codes: a client that checks an answer against it
    goes on working when one is added. The API's own tests hold every answer to the closed form.

    Args:
        document: The published document.

    Returns:
        dict[str, Any]: A copy in which each named schema of fields takes no other field, each list of codes no other
        code, and a ``match`` its known parts alone.
    """

    def close(node: Any) -> Any:
        if isinstance(node, list):
            return [close(one) for one in node if one != _LATER]
        if isinstance(node, dict):
            return {("pattern" if key == "x-pattern" else key): close(value) for key, value in node.items()}
        return node

    found: dict[str, Any] = close(document)
    for schema in found["components"]["schemas"].values():
        if "properties" in schema:
            schema["additionalProperties"] = False
    return found


#: IDTrack's names of its tables, as its texts cite them (by name, or by the full name in their module), and the
#: vocabulary's key of each.
_TABLES = {
    "STATUSES": "statuses",
    "ROUTES": "routes",
    "CHANGES": "changes",
    "DECIDED_BY": "decided_by",
    "AGREEMENTS": "agreements",
    "ORIGINS": "origins",
    "ASSEMBLY_RELATIONS": "assembly_relations",
    "STATEMENTS": "statements",
    "EVIDENCE_KINDS": "evidence_kinds",
    "PLACE_CLASSES": "place_classes",
    "NOTE_CODES": "notes",
    "STATUS_NOTE_CODES": "notes",
    "NOTE_TONES": "note_tones",
    "STEP_KINDS": "step_kinds",
    "STEP_REASONS": "step_reasons",
    "MATCH_STEPS": "match_steps",
    "MATCH_PREFIXES": "match_prefixes",
    "READING_REASONS": "reading_reasons",
    "PLACE_RELATIONS": "place_relations",
    "SHARED_IDENTIFIER_RULES": "shared_identifier_rules",
    "SHARED_IDENTIFIER_RULES_TAKEN": "shared_identifier_rules",
    "STANDARD_COLUMNS": "standard_columns",
    "REPORT_CLASSES": "report_classes",
    "JOIN_METHODS": "join_methods",
    "LIST_KINDS": "list_kinds",
    "RELEASE_DATE_SOURCES": "release_date_sources",
}
_TABLE_NAME = re.compile(
    r"`(?:idtrack\.(?:results|releases)\.)?(" + "|".join(sorted(_TABLES, key=len, reverse=True)) + r")(?:\['(\w+)'\])?`"
)


def cite(text: str) -> str:
    """Return a text with IDTrack's names of its tables replaced by the vocabulary's key (a document a client has).

    Args:
        text: A description.

    Returns:
        str: The text.
    """

    def key(match: re.Match[str]) -> str:
        table, part = match.groups()
        return f"`{_TABLES[table]}{'.' + part if part else ''}` of `GET /api/v1/vocabulary`"

    return _TABLE_NAME.sub(key, text)


def _cite_vocabulary(node: Any) -> None:
    """Apply :py:func:`cite` to every description of a part of the document."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "description" and isinstance(value, str):
                node[key] = cite(value)
            else:
                _cite_vocabulary(value)
    elif isinstance(node, list):
        for item in node:
            _cite_vocabulary(item)


#: ``id`` or ``ids`` standing as a word of its own: not a part of a name (``gene_id``, ``.id``, ``id=``).
_ID_WORD = re.compile(r"(?<![\w.`/=&?-])(ids?)(?![\w`/=(]|\.\w)")
#: The database the targets are IDs of, by the names IDTrack's docstrings have for it.
_TARGET_DATABASE = re.compile(r"\bthe (?:database asked(?: for)?|requested database|final database)\b")
_CODE_SPAN = re.compile(r"(`[^`]*`)")


def prose(text: str) -> str:
    """Return a text of the document in the words of the site's texts: ID, and the target database.

    Most descriptions are IDTrack's docstrings, which have other words for both. The pages write IDTrack's sentences by
    the same rule (``web/src/lib/prose.ts``), so that the reference and the pages beside it say one word for one thing.

    Args:
        text: A description or a summary; what stands between back quotes is code and stays.

    Returns:
        str: The text.
    """
    parts = _CODE_SPAN.split(text)
    parts[::2] = [_TARGET_DATABASE.sub("the target database", _ID_WORD.sub(_id_in_capitals, p)) for p in parts[::2]]
    return "".join(parts)


def _id_in_capitals(match: re.Match[str]) -> str:
    return "ID" if match.group(1) == "id" else "IDs"


def _write_in_prose(node: Any) -> None:
    """Apply :py:func:`prose` to every description and summary of the document, but to no recorded answer."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key in {"description", "summary"} and isinstance(value, str):
                node[key] = prose(value)
            elif key not in {"example", "examples"}:
                _write_in_prose(value)
    elif isinstance(node, list):
        for item in node:
            _write_in_prose(item)


def _json_schema_bounds(schema: dict[str, Any]) -> None:
    """Write a parameter's bounds as JSON Schema writes them (``minimum``, ``maximum`` on its integer branch).

    FastAPI copies the bounds of a parameter whose type has a validator in front as pydantic's own keys (``ge``,
    ``le``), which JSON Schema does not know.
    """
    bounds = {"minimum": schema.pop("ge", None), "maximum": schema.pop("le", None)}
    if all(v is None for v in bounds.values()):
        return
    branches = schema.get("anyOf") or [schema]
    for branch in branches:
        if branch.get("type") == "integer":
            branch.update({k: v for k, v in bounds.items() if v is not None})


def responses(operation_id: str, success: dict[str, Any]) -> dict[int | str, dict[str, Any]]:
    """Return the ``responses`` of an endpoint: its success, and its error codes by status.

    Args:
        operation_id: The endpoint's ``operationId`` (a key of :py:data:`ENDPOINT_ERRORS`).
        success: The ``200`` response.

    Returns:
        dict[int | str, dict[str, Any]]: For FastAPI's ``responses``.
    """
    found: dict[int | str, dict[str, Any]] = {200: success}
    by_status: dict[int, list[str]] = {}
    for code in ENDPOINT_ERRORS[operation_id]:
        by_status.setdefault(CODES[code][0], []).append(code)
    for status, codes in sorted(by_status.items()):
        named = "; ".join(f"`{code}`, {TITLES[code][0].lower()}{TITLES[code][1:].rstrip('.')}" for code in codes)
        text = f"{named}. (What each means and whether to retry: `errors` of `GET /api/v1/vocabulary`.)"
        found[status] = {"model": schemas.ErrorResponse, "description": text}
    return found


def tsv_content() -> dict[str, Any]:
    """Return the ``text/tab-separated-values`` content of a batch's answer: IDTrack's table, its columns.

    Returns:
        dict[str, Any]: The media type object; ``x-columns`` lists the columns in order, each with what it holds
        (:py:data:`idtrack_web_api.adapter.TABLE_COLUMNS`).
    """
    columns = [{"name": name, "description": schemas.plain_text(text)} for name, text in TABLE_COLUMNS.items()]
    rows = [f"| `{c['name']}` | {c['description']} |" for c in columns]
    text = (
        "The list's table: tab-separated values in UTF-8, one row per identifier in the order given, repeats included; "
        "blank lines of a list sent as text are left out. "
        "The first line names the columns. A tie is told by `status`, not by a `;`. Several genes or targets are "
        "joined by `;`, but the two need not match place by place: equal targets are written once, and a gene "
        "without an ID in the target database is left out (`notes` then holds `answer_gene_without_id`), so that a "
        "tie can show a single target; asked for `ensembl_gene`, it shows every gene. A cell that holds a tab, a "
        "quote or a `#` stands in quotes, as in CSV. Every candidate, the rows of evidence and the paths are in the "
        "JSON answer. With "
        "`provenance=true`, lines beginning with `#` come first (`Content-Disposition` names the file "
        "after the organism, the target release and the graph's digest). The columns, in order (also as "
        "`x-columns`):\n\n"
        "| Column | What it holds |\n| --- | --- |\n" + "\n".join(rows)
    )
    return {"schema": {"type": "string", "description": text}, "x-columns": columns}


def join_tsv_content() -> dict[str, Any]:
    """Return the ``text/tab-separated-values`` content of a join's answer: IDTrack's table of the join, its columns.

    Returns:
        dict[str, Any]: The media type object; ``x-columns`` lists the columns in order, each with what it holds (the
        join's rows' schema, ``JoinRow``).
    """
    properties = schemas.JoinRow.model_json_schema()["properties"]
    columns = [{"name": name, "description": prop["description"]} for name, prop in properties.items()]
    rows = [f"| `{c['name']}` | {c['description']} |" for c in columns]
    text = (
        "IDTrack's table of the join, as `JoinReport.to_tsv` writes it: IDTrack's provenance as lines beginning with "
        "`#`, then tab-separated values, UTF-8: the first line names the columns, then one row per feature, the first "
        "list's then the second's, each in its order. The columns, in order (also as `x-columns`):\n\n"
        "| Column | What it holds |\n| --- | --- |\n" + "\n".join(rows)
    )
    return {"schema": {"type": "string", "description": text}, "x-columns": columns}


def join_html_content() -> dict[str, Any]:
    """Return the ``text/html`` content of a join's answer: IDTrack's page of the join.

    Returns:
        dict[str, Any]: The media type object.
    """
    text = (
        "IDTrack's page of the join, as `JoinReport.to_html` writes it: one HTML file, its style inline, no script and "
        "no address outside it, holding the lists, the classes, the methods, the routes, the most counted features of "
        "each class, the Methods sentence and the provenance."
    )
    return {"schema": {"type": "string", "description": text}}


_RATE_HEADERS = ("RateLimit-Policy", "RateLimit")


def _typed(value: Any, schema: dict[str, Any]) -> Any:
    """Return a recorded query value (text) as the parameter's type writes it: an integer or a boolean."""
    kinds = {branch.get("type") for branch in schema.get("anyOf", [schema])}
    if isinstance(value, str):
        if "integer" in kinds and value.isdigit():
            return int(value)
        if "boolean" in kinds and value in {"true", "false"}:
            return value == "true"
    return value


def _examples() -> dict[str, Any]:
    """Return the examples: the recorded answers, and those the API's own code gives without a server.

    The bounds are a server's own, so no server's are recorded as if they held everywhere: the example is the bounds
    of the default settings. The changes are the same on every server.
    """
    from idtrack_web_api.app import limits
    from idtrack_web_api.changes import body
    from idtrack_web_api.config import Settings

    found = resources.files("idtrack_web_api").joinpath("examples.json")
    if not found.is_file():
        return {}
    data: dict[str, Any] = json.loads(found.read_text(encoding="utf-8"))
    defaults = Settings(source="directory", directory=Path())
    for op, answer, whose in (
        ("limits", limits(defaults), "the bounds of a server with the default settings"),
        ("changes", body(), "the list as this version holds it"),
    ):
        data["operations"][op] = {"responses": {"application/json": answer}, "recorded": whose, "parameters": {}}
    return data


#: The bodies a request sends: a key they do not name is refused, and the document says so.
_BODIES = (schemas.BatchRequest, schemas.GenesRequest, schemas.DatingRequest, schemas.JoinRequest)


def _describe_models(found: dict[str, Any]) -> None:
    """Complete the document's models: the bodies the API reads itself, and the codes and meanings of each field.

    Args:
        found: The document's ``components/schemas``.
    """
    for name in ("HTTPValidationError", "ValidationError"):
        found.pop(name, None)
    for model in _BODIES:
        body = model.model_json_schema(ref_template="#/components/schemas/{model}")
        for prop in body["properties"].values():
            if prop.get("default", ...) is None:
                del prop["default"]  # absent and `null` mean the same: the text says what
        found[model.__name__] = body
    asked = {model.__name__ for model in _BODIES}
    for name, schema in found.items():
        # The models are strict, so that no answer holds a field its schema does not name; the document leaves the
        # answers open, because v1 adds fields.
        if name not in asked and schema.get("additionalProperties") is False:
            del schema["additionalProperties"]
    meanings = {(schema, prop): table for schema, prop, table, _ in _ENUMS}
    meanings[("ErrorBody", "code")] = {c: m for c, (_, m) in CODES.items()}
    meanings[("ErrorInfo", "code")] = meanings[("ErrorBody", "code")]
    listed = {(schema, prop): is_list for schema, prop, _, is_list in _ENUMS}
    for (schema, prop), codes in enum_tables().items():
        target = found.get(schema, {}).get("properties", {}).get(prop)
        if target is not None:
            _set_enum(target, codes, meanings.get((schema, prop), {}), listed=listed.get((schema, prop), False))
    for schema in ("ConversionResult", "OtherReading"):
        target = found.get(schema, {}).get("properties", {}).get("match")
        if target is not None:
            for branch in target.get("anyOf") or [target]:
                if branch.get("type") == "string":
                    branch["x-pattern"] = _match_pattern()
                    branch["x-match-prefixes"] = dict(MATCH_PREFIXES)
                    branch["x-match-steps"] = dict(MATCH_STEPS)
    _cite_vocabulary(found)


def _describe_parameter(op: str, parameter: dict[str, Any]) -> None:
    """Complete one parameter of the operation *op*: its bounds, its text once, and what it cannot be given with."""
    schema = parameter.get("schema", {})
    _json_schema_bounds(schema)
    # FastAPI writes a parameter's text twice (the parameter's and its schema's) and a title from its name: the document
    # keeps the parameter's text once.
    if schema.get("description") == parameter.get("description"):
        schema.pop("description", None)
    schema.pop("title", None)
    alone = GIVEN_ALONE.get(op, ())
    if parameter["name"] in alone:
        names = " and ".join(f"`{name}`" for name in alone)
        parameter["description"] += f" {names} are given alone: both is 400 `invalid_request`."
        parameter["x-excludes"] = [name for name in alone if name != parameter["name"]]


def _answers_validation(response: dict[str, Any]) -> bool:
    """Return whether a response is FastAPI's own ``422``, which the API never sends."""
    schema = response.get("content", {}).get("application/json", {}).get("schema", {})
    return bool(schema.get("$ref") == "#/components/schemas/HTTPValidationError")


def _headers_of(path: str, method: str, op: str, status: str) -> dict[str, Any]:
    """Return the headers an answer of this status carries at this operation, each by reference."""
    names = ["X-Request-ID", "Server-Timing"]
    if status in {"429", "503"}:
        names.append("Retry-After")
    if path.startswith("/api/v1") and op != "health":
        names += _RATE_HEADERS
    if status == "200" and method == "get" and op not in {"health", "status"}:
        names += _CACHED_HEADERS
    if status == "200" and "{organism}" in path:
        names += _GRAPH_HEADERS
    return {name: {"$ref": f"#/components/headers/{name}"} for name in names}


def _describe_errors(op: str, status: str, response: dict[str, Any], recorded: dict[str, Any]) -> None:
    """Write which codes an error of this status can have at *op*, which of them pass, and an example of each."""
    if status == "200" or op not in ENDPOINT_ERRORS:
        return
    codes = [c for c in ENDPOINT_ERRORS[op] if str(CODES[c][0]) == status]
    response["x-error-codes"] = codes
    response["x-retryable"] = [c for c in codes if c in RETRYABLE]
    content = response.setdefault("content", {}).setdefault("application/json", {})
    shown = [c for c in codes if c in recorded]
    if shown:
        content["examples"] = {c: {"$ref": f"#/components/examples/{c}"} for c in shown}


def _show_example(operation: dict[str, Any], sample: dict[str, Any]) -> None:
    """Write a recorded question and its answer into the operation it was asked of."""
    ok = operation["responses"]["200"].setdefault("content", {})
    for media, value in sample.get("responses", {}).items():
        ok.setdefault(media, {})["example"] = value
        if "recorded" in sample:
            ok[media]["x-recorded"] = sample["recorded"]
    if "trimmed:" in sample.get("recorded", ""):
        operation["responses"]["200"]["description"] += (
            " Lists of the example are cut to their first items; its `x-recorded` names each with its whole length."
        )
    for parameter in operation.get("parameters", []):
        value = sample.get("parameters", {}).get(parameter["name"])
        if value is not None:
            parameter["example"] = _typed(value, parameter.get("schema", {}))
            parameter.get("schema", {}).pop("examples", None)
            parameter.pop("examples", None)
    if "body" in sample and "requestBody" in operation:
        content = operation["requestBody"]["content"]
        content["application/json"]["example"] = sample["body"]
        if "text/plain" in content:  # the same list as text, so that the answers beside it are its own
            content["text/plain"]["example"] = "".join(f"{one}\n" for one in sample["body"]["identifiers"])


def complete(document: dict[str, Any]) -> dict[str, Any]:
    """Complete FastAPI's document (see the module's text).

    Args:
        document: The document as FastAPI wrote it.

    Returns:
        dict[str, Any]: The completed document.
    """
    document = copy.deepcopy(document)
    components = document.setdefault("components", {})
    _describe_models(components.setdefault("schemas", {}))
    components["headers"] = HEADERS
    examples = _examples()
    errors = examples.get("errors", {})
    components["examples"] = {
        code: {
            "summary": f"`{code}`"
            + (" (written by the API's own code: no request makes it on purpose)" if "constructed" in value else ""),
            "value": value.get("answer", value),
        }
        for code, value in errors.items()
    }
    for path, operations in document.get("paths", {}).items():
        for method, operation in operations.items():
            op = operation.get("operationId")
            for parameter in operation.get("parameters", []):
                _describe_parameter(op, parameter)
            answers = operation.get("responses", {})
            if "422" in answers and _answers_validation(answers["422"]):
                del answers["422"]
            for status, response in answers.items():
                response["headers"] = {**_headers_of(path, method, op, status), **response.get("headers", {})}
                _describe_errors(op, status, response, errors)
            sample = examples.get("operations", {}).get(op)
            if sample is not None:
                _show_example(operation, sample)
    _write_in_prose(document)
    _share_errors(document)
    document["servers"] = [{"url": "/", "description": "The origin that serves this document."}]
    document["info"]["license"] = {"name": "BSD-3-Clause", "identifier": "BSD-3-Clause"}
    document["externalDocs"] = {
        "description": "IDTrack's documentation: what it answers, and how",
        "url": "https://idtrack.readthedocs.io/en/stable/",
    }
    return document


def _share_errors(document: dict[str, Any]) -> None:
    """Write each error response once, in ``components/responses``, and refer to it from every operation that has it.

    An operation's errors of one status are the same object wherever their codes are the same, so the document holds
    each once, named after what it holds: ``Error<status>`` where every operation that answers the status answers it
    with the same codes (``Error414``), else ``Error<status>_<operationId>`` after the first operation, in the
    document's order, that answers it with those codes (``Error400_convert``, which ``convert_each_database`` shares).
    """
    shared: dict[str, Any] = document.setdefault("components", {}).setdefault("responses", {})
    found: dict[tuple[str, str], list[str]] = {}  # (status, response) -> the operations that answer it
    for operations in document.get("paths", {}).values():
        for operation in operations.values():
            for status, response in operation.get("responses", {}).items():
                if status != "200" and "$ref" not in response:
                    key = (status, json.dumps(response, sort_keys=True))
                    found.setdefault(key, []).append(operation["operationId"])
    kinds: dict[str, int] = {}
    for status, _ in found:
        kinds[status] = kinds.get(status, 0) + 1
    names = {
        key: f"Error{key[0]}" if kinds[key[0]] == 1 else f"Error{key[0]}_{operations[0]}"
        for key, operations in found.items()
    }
    for operations in document.get("paths", {}).values():
        for operation in operations.values():
            for status, response in operation.get("responses", {}).items():
                if status == "200" or "$ref" in response:
                    continue
                name = names[(status, json.dumps(response, sort_keys=True))]
                shared[name] = response
                operation["responses"][status] = {"$ref": f"#/components/responses/{name}"}


def index(document: dict[str, Any], *, page: bool) -> dict[str, Any]:
    """Return the body of ``GET /api/v1``: the API's documents and every endpoint of the document.

    Args:
        document: The OpenAPI document.
        page: Whether the server serves the page (``/docs/api``).

    Returns:
        dict[str, Any]: As :py:class:`idtrack_web_api.schemas.IndexResponse` describes it.
    """
    endpoints = [
        {
            "method": method.upper(),
            "path": path,
            "operation_id": operation["operationId"],
            "summary": operation.get("summary", ""),
        }
        for path, operations in document["paths"].items()
        for method, operation in operations.items()
    ]
    return {
        "api_version": document["info"]["version"],
        "openapi": "/api/v1/openapi.json",
        "llms_txt": "/llms.txt",
        "llms_full_txt": "/llms-full.txt",
        "reference": "/docs/api" if page else None,
        "vocabulary": "/api/v1/vocabulary",
        "releases": "/api/v1/releases",
        "changes": "/api/v1/changes",
        "clients": [f"/clients/{name}" for name in CLIENTS],
        "limits": "/api/v1/limits",
        "organisms": "/api/v1/organisms",
        "endpoints": endpoints,
    }


__all__ = [
    "DESCRIPTION",
    "ENDPOINT_ERRORS",
    "HEADERS",
    "ITEM_ERROR_CODES",
    "TIMING_METRICS",
    "closed",
    "complete",
    "enum_tables",
    "index",
    "responses",
]
