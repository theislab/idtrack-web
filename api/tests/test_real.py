"""The real pig graph (``IDTRACK_WEB_TEST_GRAPHS``): a sample of real calls, each answer equal to idtrack's own."""

from __future__ import annotations

import json
from dataclasses import replace
from typing import TYPE_CHECKING, Any

import pytest
from fastapi.testclient import TestClient
from idtrack.releases import ReleaseRange

from idtrack_web_api.app import asgi_app
from idtrack_web_api.graphs import package_version
from idtrack_web_api.names import synonyms_until
from tests.answers import all_as_answered, as_answered
from tests.conftest import settings_of
from tests.test_endpoints import floats_of, same_json, sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator
    from pathlib import Path

    from idtrack.api import API

    from idtrack_web_api.graphs import Registry

pytestmark = pytest.mark.real
P = "/api/v1"
CONVERT = f"{P}/organisms/{{organism}}/convert"


@pytest.fixture(scope="module")
def pig(real_pig: tuple[Registry, API, Path]) -> Iterator[tuple[TestClient, API]]:
    registry, api, root = real_pig
    with TestClient(asgi_app(replace(settings_of(root), rate_per_minute=0), registry)) as client:
        yield client, api


ARGUMENTS: list[dict[str, Any]] = [
    {},
    {"explain": True},
    {"to_release": 89, "explain": True},
    {"to_release": 66, "to_database": "base_ensembl_gene"},
    {"from_release": 80, "to_release": 116, "explain": True},
    {"from_release": ReleaseRange(74, 75), "to_database": "HGNC Symbol"},  # sent as `74-75`
    {"to_database": "HGNC Symbol", "explain": True},
    {"to_database": "EntrezGene", "to_release": 100},
    {"to_database": "RefSeq_peptide", "inference": False},
]


def params_of(arguments: dict[str, Any]) -> dict[str, str]:
    return {k: (str(v).lower() if isinstance(v, bool) else str(v)) for k, v in arguments.items()}


@pytest.mark.parametrize("arguments", ARGUMENTS, ids=[json.dumps(a, default=str) for a in ARGUMENTS])
def test_real_conversions_equal_idtrack(
    pig: tuple[TestClient, API], check_response: Callable[..., Any], arguments: dict[str, Any]
) -> None:
    client, api = pig
    floats: list[float] = []
    statuses: set[str] = set()
    for identifier in sample_identifiers(api, 150):
        response = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier, **params_of(arguments)})
        check_response(response, CONVERT)
        reference = as_answered(api, api.convert(identifier, **arguments), **arguments)
        same_json(response.content, reference)
        floats += floats_of(reference)
        statuses.add(reference["status"])
    assert floats, "the sample holds floats"
    assert len(statuses) >= 2, statuses


def test_real_floats_that_are_not_round(pig: tuple[TestClient, API]) -> None:
    """Floats of an answer that are not 0 or 1 (the values of its evidence) reach the client with every bit."""
    client, api = pig
    seen: list[float] = []
    nodes = set(api.graph.nodes)
    for identifier in sample_identifiers(api, 3000):
        if identifier not in nodes or api.graph.node_type(identifier) != "ensembl_gene":
            continue
        reference = as_answered(api, api.convert(identifier, to_release=116))
        floats = [f for f in floats_of(reference) if f not in (0.0, 1.0)]
        if floats:
            response = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier, "to_release": "116"})
            same_json(response.content, reference)
            seen += floats
        if len(seen) >= 25:
            break
    assert len(seen) >= 25, seen


def test_real_path_example(pig: tuple[TestClient, API], check_response: Callable[..., Any]) -> None:
    """A gene id gone at the Sscrofa10.2 to 11.1 handoff, read at its last release and answered through a shared
    identifier, with every link through a shared identifier the search considered."""
    client, api = pig
    response = client.get(
        f"{P}/organisms/sus_scrofa/convert", params={"identifier": "ENSSSCG00000024116.1", "explain": "true"}
    )
    data = check_response(response, CONVERT)
    same_json(response.content, as_answered(api, api.convert("ENSSSCG00000024116.1", explain=True)))
    assert data["read_at"] == {"first": 89, "last": 89} and data["route"] == "inferred"
    reasons = {step["reason"] for step in data["path"]["steps"]}
    assert {"shared_identifier_out", "shared_identifier_in"} <= reasons
    assert data["path"]["shared_identifiers"] and "shared_identifier" in {n["code"] for n in data["notes"]}


def test_real_batch_equals_idtrack(pig: tuple[TestClient, API], check_response: Callable[..., Any]) -> None:
    client, api = pig
    identifiers = sample_identifiers(api, 400)
    for arguments in ({"explain": True}, {"to_database": "HGNC Symbol", "to_release": 100}):
        response = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": identifiers, **arguments})
        check_response(response, f"{P}/organisms/{{organism}}/convert/batch", "post")
        reference = all_as_answered(api, api.convert_many(identifiers, **arguments), **arguments)
        read = {
            "from_release": None,
            "to_release": None,
            "to_database": None,
            "from_database": None,
            "explain": False,
            "inference": True,
            "evidence": True,
            "read_copies": True,
            "list_releases": None,
        } | arguments
        same_json(
            response.content,
            {
                "organism": "sus_scrofa",
                "arguments": read,
                "dating": None,
                "read_at": None,
                "reading": None,
                "count": len(identifiers),
                "results": reference,
            },
        )


def test_real_description_and_names(pig: tuple[TestClient, API], check_response: Callable[..., Any]) -> None:
    client, api = pig
    data = check_response(client.get(f"{P}/organisms/pig"), f"{P}/organisms/{{organism}}")
    described = api.describe().to_dict()
    described |= package_version(described["package_version"])  # the build's version as /version
    assert data == described | {"synonyms_until": synonyms_until(api.graph)}
    assert [a["name"] for a in data["assemblies"]] == ["Sscrofa11.1", "Sscrofa10.2", "Sscrofa9"]
    for name in ("INS", "TP53", "GCG", "PDX1"):
        response = client.get(f"{P}/organisms/pig/genes-named", params={"name": name})
        data = check_response(response, f"{P}/organisms/{{organism}}/genes-named")
        assert data["matches"] == [m.to_dict() for m in api.genes_named(name)]
        assert data["organism"] == "sus_scrofa" and data["arguments"]["name"] == name
        for gene in sorted({m["gene"] for m in data["matches"]})[:3]:
            response = client.get(f"{P}/organisms/pig/names-of", params={"gene": gene})
            names = check_response(response, f"{P}/organisms/{{organism}}/names-of")
            assert names["matches"] == [m.to_dict() for m in api.names_of(gene)]
