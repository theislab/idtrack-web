"""The OpenAPI document: the checked-in copy equals what the app serves, and it describes every answer."""

from __future__ import annotations

import copy
import dataclasses
import json
import re
import typing
from importlib import resources
from pathlib import Path
from typing import Any

import jsonschema
from idtrack import results

from idtrack_web_api import changes, contract
from idtrack_web_api.adapter import ANNOTATION_NAMES, RESULT_CLASSES
from idtrack_web_api.app import limits
from idtrack_web_api.config import Settings
from idtrack_web_api.contract import ITEM_ERROR_CODES
from idtrack_web_api.errors import CODES, RETRYABLE
from idtrack_web_api.openapi import openapi_text
from idtrack_web_api.schemas import API_FIELDS, API_TEXTS, attribute_docs
from idtrack_web_api.vocabulary import vocabulary
from tests.conftest import OPENAPI, resolved

if typing.TYPE_CHECKING:
    from fastapi.testclient import TestClient


def test_checked_in_document_is_current() -> None:
    assert OPENAPI.read_text(encoding="utf-8") == openapi_text(), (
        "api/openapi.json is not what the app generates: run `idtrack-web openapi --output api/openapi.json` "
        "(and regenerate the frontend's types)"
    )


def test_served_document_is_the_checked_in_one(client: TestClient) -> None:
    response = client.get("/api/v1/openapi.json")
    assert response.status_code == 200
    assert response.json() == json.loads(OPENAPI.read_text(encoding="utf-8"))


def test_result_schemas_follow_idtrack(openapi: dict[str, Any]) -> None:
    """Every result dataclass of idtrack is a schema with exactly its fields (and the api's few), in order, all
    required, documented by idtrack's text (its table names cited as the vocabulary's keys, in the site's words), or by
    the api's where its answer holds more."""
    schemas = openapi["components"]["schemas"]
    for cls in RESULT_CLASSES.values():
        schema = schemas[cls.__name__]
        names = [f.name for f in dataclasses.fields(cls)]
        added = list(API_FIELDS.get(cls.__name__, {}))
        assert list(schema["properties"]) == names + added
        assert schema["required"] == names + added
        docs = attribute_docs(cls) | API_TEXTS.get(cls.__name__, {})
        assert all(schema["properties"][n]["description"] == contract.prose(contract.cite(docs[n])) for n in names)
        assert "STEP_REASONS" not in json.dumps(schema) and "BRIDGE_RULES" not in json.dumps(schema)


def test_answers_are_open_and_requests_closed(openapi: dict[str, Any]) -> None:
    """v1 adds fields and codes, so an answer with one more of either is still valid by the published document, and one
    of this version's own is held to the closed form; a body with a key the API does not take is invalid by both."""
    asked = {"BatchRequest", "DatingRequest", "GenesRequest", "JoinRequest"}
    schemas = openapi["components"]["schemas"]
    refusing = {name for name, schema in schemas.items() if schema.get("additionalProperties") is False}
    assert refusing == asked
    for sentence in changes.PROMISE:
        assert sentence in openapi["info"]["description"]

    def valid(document: dict[str, Any], data: Any, name: str) -> bool:
        whole = {"$ref": f"#/components/schemas/{name}", "components": document["components"]}
        return bool(jsonschema.Draft202012Validator(whole).is_valid(data))

    batch = openapi["paths"]["/api/v1/organisms/{organism}/convert/batch"]["post"]
    answer = batch["responses"]["200"]["content"]["application/json"]["example"]
    grown = copy.deepcopy(answer)
    one = grown["results"][0]
    grown["added"] = one["added"] = 1
    one["status"], one["certainty"]["because"], one["match"] = "added_later", ["added_later"], "added_later"
    for code in ("added", "added_later"):
        assert code in json.dumps(grown)
    assert valid(openapi, answer, "BatchResponse") and valid(openapi, grown, "BatchResponse")
    closed = contract.closed(openapi)
    assert valid(closed, answer, "BatchResponse")
    for field, value in (("added", 1), ("status", "added_later"), ("match", "added_later")):
        other = copy.deepcopy(answer)
        other["results"][0][field] = value
        assert not valid(closed, other, "BatchResponse"), field
    body = {"identifiers": ["TP53"]}
    assert valid(openapi, body, "BatchRequest") and not valid(openapi, body | {"added": 1}, "BatchRequest")


def test_every_example_says_that_it_is_cut_and_a_list_as_text_is_the_one_answered(openapi: dict[str, Any]) -> None:
    """What a reader of the document alone meets: a cut list is told by the answer's own text, and the text a list may
    be sent as holds the identifiers whose answer stands beside it."""
    cut = 0
    for operations in openapi["paths"].values():
        for operation in operations.values():
            answer = operation["responses"]["200"]
            notes = [content.get("x-recorded", "") for content in answer["content"].values()]
            trimmed = any("trimmed:" in note for note in notes)
            assert trimmed == ("are cut to their first items" in answer["description"])
            cut += trimmed
            sent = operation.get("requestBody", {}).get("content", {})
            if "text/plain" in sent:
                assert sent["text/plain"]["example"].split() == sent["application/json"]["example"]["identifiers"]
    assert cut


def _enum_of(prop: dict[str, Any]) -> dict[str, Any]:
    target = prop.get("items", prop) if prop.get("type") == "array" else prop
    if "prefixItems" in target:
        target = target["prefixItems"][1]
    if "anyOf" in target:
        target = next(b for b in target["anyOf"] if b.get("type") == "string")
    return target


def test_closed_sets_are_enumerations_of_the_vocabulary(openapi: dict[str, Any]) -> None:
    """Every closed set of codes is an enumeration with meanings, the same codes as /vocabulary serves."""
    words = vocabulary()
    schemas = openapi["components"]["schemas"]
    table = {
        ("ConversionResult", "status"): "statuses",
        ("ConversionResult", "route"): "routes",
        ("ConversionResult", "change"): "changes",
        ("ConversionResult", "decided_by"): "decided_by",
        ("ConversionResult", "agreement"): "agreements",
        ("ConversionResult", "origins_for"): "origins",
        ("ConversionResult", "origins_against"): "origins",
        ("ConversionResult", "assembly_relation"): "assembly_relations",
        ("Candidate", "route"): "routes",
        ("Candidate", "links"): "evidence_kinds",
        ("Note", "code"): "notes",
        ("Note", "tone"): "note_tones",
        ("EvidenceRow", "kind"): "evidence_kinds",
        ("EvidenceRow", "place"): "place_classes",
        ("OtherReading", "reason"): "reading_reasons",
        ("PathStep", "kind"): "step_kinds",
        ("PathStep", "reason"): "step_reasons",
        ("PathStep", "places"): "place_relations",
        ("SharedIdentifierCheck", "places"): "place_relations",
        ("SharedIdentifierCheck", "through"): "shared_identifier_rules",
        ("ReleaseDate", "sources"): "release_date_sources",
        ("JoinedIdentifier", "kind"): "identifier_kinds",
        ("ErrorBody", "code"): "errors",
    }
    for (schema, prop), key in table.items():
        found = _enum_of(schemas[schema]["properties"][prop])
        assert found["enum"] == [t["code"] for t in words[key]], (schema, prop)
        assert len(found["x-enum-descriptions"]) == len(found["enum"])
        assert all(found["x-enum-descriptions"]), (schema, prop)
        # Each code's description is the vocabulary's meaning of it (written in Markdown), never its code again.
        meanings = [t["meaning"].replace("``", "`") for t in words[key]]
        assert [d.replace("``", "`") for d in found["x-enum-descriptions"]] == meanings, (schema, prop)
    assert set(_enum_of(schemas["ErrorInfo"]["properties"]["code"])["enum"]) <= set(CODES)
    text = json.dumps(openapi)
    assert re.search(r"(?<![-\w])(None|True|False)(?![-\w])", text) is None, "a Python spelling of a JSON value"


def test_document_is_written_in_the_words_of_the_site(openapi: dict[str, Any]) -> None:
    """ID and the target database in every description and summary, whichever docstring it comes from; code stays."""
    assert contract.prose("Its id in the database asked, as `id` of `GET /lineages?id=`.") == (
        "Its ID in the target database, as `id` of `GET /lineages?id=`."
    )
    assert contract.prose("Two ids; the key final_id and the final databases.") == (
        "Two IDs; the key final_id and the final databases."
    )

    def texts(node: Any) -> typing.Iterator[str]:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in {"description", "summary"} and isinstance(value, str):
                    yield value
                elif key not in {"example", "examples"}:
                    yield from texts(value)
        elif isinstance(node, list):
            for item in node:
                yield from texts(item)

    assert [text for text in texts(openapi) if contract.prose(text) != text] == []


def test_every_summary_is_a_whole_sentence(openapi: dict[str, Any]) -> None:
    """An operation's summary is read alone (the index, README's table, the page's rows): it never ends mid-phrase."""
    cut = re.compile(r"(?:'s|s'|\b(?:and|or|of|the|a|an|its|their))$", re.IGNORECASE)
    for path, operations in openapi["paths"].items():
        for method, operation in operations.items():
            summary = operation["summary"].rstrip(".")
            assert summary and cut.search(summary) is None, (method, path, summary)


def test_every_endpoint_lists_its_error_codes_and_headers(openapi: dict[str, Any]) -> None:
    listed: set[str] = set()
    openapi = resolved(openapi, openapi)
    for path, operations in openapi["paths"].items():
        for method, operation in operations.items():
            codes = contract.ENDPOINT_ERRORS[operation["operationId"]]
            by_status = {s: r for s, r in operation["responses"].items() if int(s) >= 400}
            assert sorted({str(CODES[c][0]) for c in codes}) == sorted(by_status), (path, method)
            for status, response in by_status.items():
                assert response["x-error-codes"] == [c for c in codes if str(CODES[c][0]) == status]
                assert response["x-retryable"] == [c for c in response["x-error-codes"] if c in RETRYABLE]
                assert all(f"`{c}`" in response["description"] for c in response["x-error-codes"])
                if status in {"429", "503"}:
                    assert "Retry-After" in response["headers"]
            for response in operation["responses"].values():
                assert {"X-Request-ID", "Server-Timing"} <= set(response["headers"])
            listed |= set(codes)
    # `not_found` answers a path that is no endpoint: no operation lists it; `invalid_input` (an input idtrack refuses
    # that the api's own checks leave reachable only inside a batch) is a batch item's code.
    assert listed | {"not_found"} | set(ITEM_ERROR_CODES) == set(CODES), set(CODES) - listed
    assert openapi["servers"] and openapi["info"]["license"]["identifier"] == "BSD-3-Clause"
    assert openapi["externalDocs"]["url"].startswith("https://idtrack.readthedocs.io")


def test_parameters_given_alone_say_so_and_are_refused_together(openapi: dict[str, Any], client: TestClient) -> None:
    """A parameter given alone (``contract.GIVEN_ALONE``) names the others it excludes (``x-excludes``) and says so in
    its text; sent together, they are refused with ``invalid_request``."""
    seen = 0
    for path, operations in openapi["paths"].items():
        for operation in operations.values():
            alone = contract.GIVEN_ALONE.get(operation["operationId"], ())
            marked = {p["name"]: p for p in operation.get("parameters", []) if "x-excludes" in p}
            assert sorted(marked) == sorted(alone), path
            for name, parameter in marked.items():
                assert sorted(parameter["x-excludes"]) == sorted(set(alone) - {name})
                assert "are given alone: both is 400 `invalid_request`" in parameter["description"]
            if not alone:
                continue
            values = {name: p.get("example", p["schema"].get("default")) for name, p in marked.items()}
            answer = client.get(path.replace("{organism}", "pig"), params=values)
            assert answer.status_code == 400 and answer.json()["error"]["code"] == "invalid_request", path
            seen += 1
    assert seen == len(contract.GIVEN_ALONE)


def test_every_result_class_reached_from_an_answer_is_listed() -> None:
    """Every result dataclass inside an answer (nested at any depth) is one of the api's result classes."""
    seen: set[type] = set()
    pending: list[type] = [
        RESULT_CLASSES[name]
        for name in (
            "ConversionResult",
            "GraphDescription",
            "NameMatch",
            "ListDate",
            "ReleaseDate",
            "GeneLife",
            "Provenance",
        )
    ]
    while pending:
        cls = pending.pop()
        if cls in seen:
            continue
        seen.add(cls)
        for hint in typing.get_type_hints(cls, localns=ANNOTATION_NAMES).values():
            pending += [t for t in _types_in(hint) if dataclasses.is_dataclass(t) and isinstance(t, type)]
    assert seen == set(RESULT_CLASSES.values())
    assert all(getattr(results, cls.__name__, None) is cls or cls in ANNOTATION_NAMES.values() for cls in seen)


def _types_in(hint: Any) -> list[Any]:
    return [hint, *[t for arg in typing.get_args(hint) for t in _types_in(arg)]]


def test_every_error_response_is_the_error_schema(openapi: dict[str, Any]) -> None:
    statuses = {status for status, _ in CODES.values()}
    openapi = resolved(openapi, openapi)
    for path, operations in openapi["paths"].items():
        for method, operation in operations.items():
            for status, response in operation["responses"].items():
                if int(status) >= 400:
                    assert int(status) in statuses, (path, method, status)
                    ref = response["content"]["application/json"]["schema"]["$ref"]
                    assert ref == "#/components/schemas/ErrorResponse"


def test_every_example_is_valid_against_its_schema(openapi: dict[str, Any], check_schema: Any) -> None:
    """The examples are real answers; each one is what its schema says (a change of the answers fails here)."""
    checked = 0
    openapi = resolved(openapi, openapi)
    for operations in openapi["paths"].values():
        for operation in operations.values():
            for status, response in operation["responses"].items():
                for media, content in response.get("content", {}).items():
                    ref = content.get("schema", {}).get("$ref")
                    if ref is None or media != "application/json":
                        continue
                    name = ref.rsplit("/", 1)[-1]
                    values = [e["value"] for e in content.get("examples", {}).values()]
                    if "example" in content:
                        values.append(content["example"])
                    for value in values:
                        check_schema(value, name)
                        checked += 1
                    if status != "200":
                        assert {v["error"]["code"] for v in values} <= set(response["x-error-codes"])
    assert checked >= 40


def test_no_server_s_own_bounds_or_changes_are_recorded(openapi: dict[str, Any]) -> None:
    """The bounds are the server's that answers: a document shows those of the default settings, never another's."""
    recorded = json.loads(resources.files("idtrack_web_api").joinpath("examples.json").read_text(encoding="utf-8"))
    assert not {"limits", "changes"} & set(recorded["operations"])

    def example(path: str) -> Any:
        return openapi["paths"][path]["get"]["responses"]["200"]["content"]["application/json"]["example"]

    defaults = Settings(source="directory", directory=Path())
    assert example("/api/v1/limits") == limits(defaults)
    assert example("/api/v1/limits")["allowances_enforced"] is True
    assert example("/api/v1/changes") == changes.body()
