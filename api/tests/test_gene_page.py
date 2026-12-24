"""A gene id's whole life (``GET /organisms/{organism}/genes/{gene}``): IDTrack's ``API.gene_page``, passed through.

The answer is ``GeneLife.to_dict()`` and the runs of the gene and its neighbours (``tests/test_lives.py`` holds those to
the graph), for the ID with or without its version. An address whose last part is no gene of the graph (a name, a
transcript ID, another organism's ID, a version the graph does not hold) is ``404 unknown_gene`` with the argument
`gene`. It searches, so it is charged as a search.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api.errors import CODES

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
DOCUMENTED = f"{P}/organisms/{{organism}}/genes/{{gene}}"
#: The cut graph's gene of the page: two versions, two ids before it (66 to 67), two after it (89 to 90), names. Found
#: by the search the frontend's end-to-end data states (`web/e2e/data/cut.json`, `gene`).
GENE = "ENSSSCG00000029247"
#: A gene id of the cut graph with one version, no link before or after it, and names.
PLAIN = "ENSSSCG00000032536"


def refusal(response: Any, check_response: Callable[..., Any]) -> dict[str, Any]:
    """The refusal of an answer, checked against the document and the code's status."""
    error: dict[str, Any] = check_response(response, DOCUMENTED)["error"]
    assert CODES[error["code"]][0] == response.status_code
    return error


def test_a_life_with_versions_links_and_names_is_idtracks(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]
) -> None:
    """The id without its version and with each of them: the same body, IDTrack's ``to_dict()`` and the lives."""
    expected = cut_idtrack.gene_page(GENE).to_dict()
    assert len(expected["versions"]) == 2 and expected["before"] and expected["after"] and expected["names"]
    response = client.get(f"{P}/organisms/pig/genes/{GENE}")
    assert response.status_code == 200
    data = check_response(response, DOCUMENTED)
    assert {name: value for name, value in data.items() if name != "lives"} == expected
    assert response.headers["idtrack-graph-digest"]
    assert "search;" in response.headers["server-timing"]  # a search, charged as one
    for version in expected["versions"]:
        assert client.get(f"{P}/organisms/pig/genes/{version['gene']}").json() == data
    # Every link names its two ids and its releases; the ids before and after are other gene ids, each with a page.
    for step in expected["before"]:
        assert step["target"].startswith(f"{GENE}.") and not step["source"].startswith(f"{GENE}.")
        assert client.get(f"{P}/organisms/pig/genes/{step['source']}").status_code == 200
    for step in expected["after"]:
        assert step["source"].startswith(f"{GENE}.") and not step["target"].startswith(f"{GENE}.")


def test_a_life_without_links(client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]) -> None:
    """A gene id of one version, still listed at the graph's last release, with no event before or after it."""
    data = check_response(client.get(f"{P}/organisms/pig/genes/{PLAIN}"), DOCUMENTED)
    lives = data.pop("lives")
    assert data == cut_idtrack.gene_page(PLAIN).to_dict()
    assert [life["gene"] for life in lives] == [PLAIN]
    assert (len(data["versions"]), data["before"], data["after"], data["retired"]) == (1, [], [], None)


@pytest.mark.parametrize(
    ("gene", "words"),
    [
        ("HSPB1", "genes-named?name="),  # a name: genes-named gives its genes
        ("ENSSSCT00000000064.1", "convert?identifier="),  # a transcript ID
        ("ENSSSCG99999999999", "is not an Ensembl gene ID of this graph"),
        ("ENSMUSG00000059552", "an Ensembl ID of `mus_musculus` (mouse), not of `sus_scrofa`"),
        (f"{GENE}.9", "holds no version"),
        (f"{GENE}.Void", "is not an Ensembl gene ID of this graph"),  # the graph's mark of an ID's birth
    ],
)
def test_an_address_that_names_no_gene_is_not_found(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any], gene: str, words: str
) -> None:
    """An address without a gene is a 404 whatever its last part is, and says what gives the gene meant."""
    response = client.get(f"{P}/organisms/pig/genes/{gene}")
    error = refusal(response, check_response)
    assert (response.status_code, error["code"], error["argument"]) == (404, "unknown_gene", "gene")
    assert gene in error["message"] and words in error["message"]
    versions = gene == f"{GENE}.9"
    assert error["allowed"] == (list(cut_idtrack.graph.versions_of(GENE)) if versions else None)


def test_the_path_and_the_organism_are_checked_first(client: TestClient, check_response: Callable[..., Any]) -> None:
    """White space alone is a missing value, a control character no identifier, an organism not held refused."""
    assert refusal(client.get(f"{P}/organisms/pig/genes/%20"), check_response)["code"] == "missing_value"
    assert refusal(client.get(f"{P}/organisms/pig/genes/ENS%07G"), check_response)["code"] == "invalid_identifier"
    assert refusal(client.get(f"{P}/organisms/cow/genes/{GENE}"), check_response)["code"] == "unknown_organism"
    assert refusal(client.get(f"{P}/organisms/pig/genes/{GENE}?release=90"), check_response)["code"] == (
        "unknown_parameter"
    )
