"""One reading of every parameter: its declared bounds enforced, one reader of a whole number, one code for an empty
value, a year's advice by the argument's role, the copies rule in one sentence, and a refusal's rate headers."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import contract, schemas
from idtrack_web_api.adapter import COPY_SUFFIX_WORDS, NUMBERED_SUFFIX, release_dates
from tests.conftest import resolved

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator

    from fastapi.testclient import TestClient

P = "/api/v1"
GENE = "ENSSSCG00000040076.1"


def _operations(openapi: dict[str, Any]) -> Iterator[tuple[str, str, dict[str, Any]]]:
    document = resolved(openapi, openapi)
    for path, operations in document["paths"].items():
        for method, operation in operations.items():
            yield path, method, operation


def _schema(parameter: dict[str, Any]) -> dict[str, Any]:
    """The parameter's schema without a ``null`` alternative."""
    schema: dict[str, Any] = parameter["schema"]
    for alternative in schema.get("anyOf", []):
        if alternative.get("type") != "null":
            return {**alternative, **{k: v for k, v in schema.items() if k != "anyOf"}}
    return schema


def _example(parameter: dict[str, Any]) -> str:
    if parameter["name"] == "organism":
        return "pig"
    if parameter["name"] in {"identifier", "gene"}:
        return GENE
    value = parameter.get("example", (parameter.get("examples") or [None])[0])
    return "TP53" if value is None else str(value).lower() if isinstance(value, bool) else str(value)


def _ask(
    client: TestClient, path: str, method: str, operation: dict[str, Any], name: str, value: str
) -> tuple[Any, dict[str, Any]]:
    """Send one request of the operation with *name* set to *value* and every other required parameter its example."""
    query: dict[str, str] = {}
    url = path
    for parameter in operation.get("parameters", []):
        given = value if parameter["name"] == name else _example(parameter)
        if parameter["in"] == "path":
            url = url.replace("{" + parameter["name"] + "}", given)
        elif parameter["name"] == name or parameter.get("required"):
            query[parameter["name"]] = given
    if method == "post":
        # A list sent as text takes its arguments in the query, which a JSON body holds itself.
        text = "text/plain" in operation["requestBody"]["content"]
        sent: dict[str, Any] = {"content": "INS", "headers": {"content-type": "text/plain"}} if text else {}
        response = client.post(url, params=query, **(sent or {"json": {"identifiers": ["INS"]}}))
    else:
        response = client.get(url, params=query)
    return response, response.json()["error"] if response.status_code >= 400 else {}


def test_every_declared_bound_is_enforced_with_a_declared_code(
    openapi: dict[str, Any], client: TestClient, check_response: Callable[..., Any]
) -> None:
    """A parameter's ``maxLength`` and ``maximum`` hold: one past either is ``invalid_request``, which the operation
    lists, decided before the value is looked up (the message never quotes the value whole)."""
    tried = 0
    for path, method, operation in _operations(openapi):
        for parameter in operation.get("parameters", []):
            schema = _schema(parameter)
            sent = []
            if "maxLength" in schema:
                sent.append("E" * (schema["maxLength"] + 1))
            if "maximum" in schema:
                sent.append(str(schema["maximum"] + 1))
            for value in sent:
                response, error = _ask(client, path, method, operation, parameter["name"], value)
                check_response(response, path, method)
                # A database name over its bound is refused as a database name is (`invalid_argument`); every other
                # value as a malformed request.
                bounded = "invalid_argument" if "database" in parameter["name"] else "invalid_request"
                assert (response.status_code, error.get("code")) == (400, bounded), (path, parameter["name"])
                assert error["code"] in contract.ENDPOINT_ERRORS[operation["operationId"]]
                if value.startswith("E"):  # a text over its bound is never quoted back whole
                    assert value not in error["message"], (path, parameter["name"])
                tried += 1
    assert tried >= 20


def test_every_whole_number_of_a_query_is_read_by_one_rule(
    openapi: dict[str, Any], client: TestClient, check_response: Callable[..., Any]
) -> None:
    """Every whole number of a query is digits only: ``12.0``, ``1e2``, ``+5`` and `` 5`` are refused alike.
    ``from_release`` and ``list_releases`` are also ranges: their text that is no release is IDTrack's to read, and what
    IDTrack does not read (``12.0``, ``1e2``, ``+5``) is refused as IDTrack refuses it, naming the argument."""
    names, texts = set(), set()
    for path, method, operation in _operations(openapi):
        for parameter in operation.get("parameters", []):
            if parameter["in"] != "query" or _schema(parameter).get("type") != "integer":
                continue
            kinds = {a.get("type") for a in parameter["schema"].get("anyOf", [parameter["schema"]])}
            if "string" in kinds:
                texts.add(parameter["name"])
                for value in ("12.0", "1e2", "+5"):
                    response, error = _ask(client, path, method, operation, parameter["name"], value)
                    check_response(response, path, method)
                    assert (error.get("code"), error.get("argument")) == ("invalid_argument", parameter["name"])
                continue
            names.add(parameter["name"])
            for value in ("12.0", "1e2", "+5", " 5"):
                response, error = _ask(client, path, method, operation, parameter["name"], value)
                check_response(response, path, method)
                assert error.get("code") == "invalid_request", (path, parameter["name"], value)
                assert "written in digits only" in error["message"]
    assert {"limit", "to_release", "release"} <= names
    assert texts == {"from_release", "list_releases"}


def test_an_empty_required_value_is_missing_everywhere(
    openapi: dict[str, Any], client: TestClient, check_response: Callable[..., Any]
) -> None:
    """An empty identifier, name or gene id (or white space alone) is ``missing_value`` at every endpoint, declared."""
    seen = set()
    for path, method, operation in _operations(openapi):
        for parameter in operation.get("parameters", []):
            text = _schema(parameter).get("type") == "string" and parameter["in"] == "query"
            if not text or not (parameter.get("required") or parameter["name"] == "id"):
                continue
            for value in ("", "  "):
                response, error = _ask(client, path, method, operation, parameter["name"], value)
                check_response(response, path, method)
                assert (error.get("code"), error.get("argument")) == ("missing_value", parameter["name"]), path
            seen.add(parameter["name"])
    assert {"identifier", "name", "gene", "id"} <= seen


def _year() -> tuple[int, list[int]]:
    """A year of IDTrack's table with more than one release, and its releases (read from the table, never typed)."""
    by_year: dict[int, list[int]] = {}
    for date in release_dates():
        by_year.setdefault(int(date["year"]), []).append(int(date["release"]))
    year = max(y for y, releases in by_year.items() if len(releases) > 1)
    return year, sorted(by_year[year])


def test_a_year_sent_as_a_release_names_its_releases_and_what_to_send_by_the_argument(client: TestClient) -> None:
    """A year of the table is ``unknown_release`` with its releases in the message and ``details``; the advice is the
    argument's: dating a list for ``from_release``, a choice among them for a target or a release to read at; a
    four-digit number that is no dated year gets no such sentence."""
    year, releases = _year()
    named = ", ".join(map(str, releases[:-1])) + f" and {releases[-1]}"
    found = f"{year} is a year: Ensembl published releases {named} in {year}"
    convert, batch = f"{P}/organisms/pig/convert", f"{P}/organisms/pig/convert/batch"
    asked = {
        "from_release": [
            client.get(convert, params={"identifier": GENE, "from_release": str(year)}),
            client.post(batch, json={"identifiers": [GENE], "from_release": year}),
        ],
        "to_release": [
            client.get(convert, params={"identifier": GENE, "to_release": str(year)}),
            client.post(batch, json={"identifiers": [GENE], "to_release": year}),
            client.get(f"{P}/organisms/pig/final-databases", params={"to_release": str(year)}),
        ],
        "release": [
            client.get(f"{P}/organisms/pig/names-of", params={"gene": GENE, "release": str(year)}),
            client.get(f"{P}/organisms/pig/genes-named", params={"name": "INS", "release": str(year)}),
        ],
    }
    for argument, responses in asked.items():
        for response in responses:
            error = response.json()["error"]
            assert (response.status_code, error["code"], error["argument"]) == (400, "unknown_release", argument)
            assert found in error["message"]
            assert found in error["details"][0]["message"]
            if argument == "from_release":
                assert "POST .../dating" in error["message"] and "`infer`" in error["message"]
                assert "Send the one your identifier was written at." in error["message"]  # one name is not a list
            else:
                assert "dating" not in error["message"]
                assert "Choose the release" in error["message"] and f"leave `{argument}` out" in error["message"]
    dated = {int(d["year"]) for d in release_dates()}
    last = max(int(d["release"]) for d in release_dates())
    undated = next(y for y in range(1990, 2100) if y not in dated and y > last)
    error = client.get(convert, params={"identifier": GENE, "to_release": str(undated)}).json()["error"]
    assert error["code"] == "unknown_release" and "is a year" not in error["message"]


def test_the_releases_end_is_read_from_the_table(client: TestClient) -> None:
    """``/releases``' description and the texts for programs name the table's first and last release, as dated."""
    dated = sorted(int(d["release"]) for d in release_dates())
    words = f"IDTrack's table dates releases {dated[0]} to {dated[-1]}, and {dated[-1]}, of "
    assert words in schemas.RELEASE_SERIES
    description = client.get(f"{P}/openapi.json").json()["paths"][f"{P}/releases"]["get"]["description"]
    assert words in description
    assert words in client.get("/llms-full.txt").text


def test_the_copies_rule_is_one_sentence_true_of_the_reading(client: TestClient) -> None:
    """Every text that states the copies rule gives IDTrack's own (a separator and any number), and the batch reads
    a copy with a number other than 1 so."""
    for separator in "-._":
        assert f"`{separator}`" in COPY_SUFFIX_WORDS
        assert NUMBERED_SUFFIX.fullmatch(f"TP53{separator}27")
    document = client.get(f"{P}/openapi.json").text
    vocabulary = client.get(f"{P}/vocabulary").text
    for text in (document, vocabulary, client.get("/llms.txt").text, client.get("/llms-full.txt").text):
        assert "`-1`, `.1` or `_1`" not in text
    for text in (document, client.get("/llms-full.txt").text):
        assert COPY_SUFFIX_WORDS.replace("`", "\\u0060") in text or COPY_SUFFIX_WORDS in text
    data = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": ["HSPB1", "HSPB1-7"]}).json()
    assert data["results"][1]["match"].startswith("copy:")


@pytest.mark.usefixtures("still_allowances")
def test_a_refusal_of_each_allowance_states_the_clients_standing(make_client: Callable[..., TestClient]) -> None:
    """A ``429`` carries ``RateLimit-Policy`` and ``RateLimit`` of the allowance it names, as every answer does."""
    client = make_client(rate_per_minute=6, rate_burst=3, rate_search_seconds=0.0)
    for i in range(3):
        params = {"identifier": GENE, "to_release": str(60 + i)}
        assert client.get(f"{P}/organisms/pig/convert", params=params).status_code == 200
    searched = client.get(f"{P}/organisms/pig/convert", params={"identifier": GENE, "to_release": "70"})
    reads = [client.get(f"{P}/vocabulary") for _ in range(31)]
    read = reads[-1]
    for response, allowance in ((searched, "searches"), (read, "reads")):
        assert response.status_code == 429 and response.json()["error"]["allowance"] == allowance
        assert f'"{allowance}";q=' in response.headers["ratelimit-policy"]
        assert response.headers["ratelimit"].startswith(f'"{allowance}";r=0;t=')
        assert response.headers["retry-after"]
