"""What lies around genes (``GET /organisms/{organism}/genes-around``) is what the endpoints of one gene and of one name
say, for several genes at once: the lives and the recorded links of a gene's page, and the genes of ``genes-named``.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import around, lives
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
DOCUMENTED = f"{P}/organisms/{{organism}}/genes-around"
#: The cut graph's gene of a page (``tests/test_gene_page.py``): events before it and after it, and names.
GENE = "ENSSSCG00000029247"
#: Gene symbols the cut graph holds.
NAMES = ("KRT73", "KLRB1")


@pytest.fixture
def ask(client: TestClient, check_response: Callable[..., Any]) -> Callable[..., dict[str, Any]]:
    """Ask the endpoint, and hold its answer against the document."""

    def asked(**query: str) -> dict[str, Any]:
        answer: dict[str, Any] = check_response(client.get(f"{P}/organisms/pig/genes-around", params=query), DOCUMENTED)
        return answer

    return asked


def bases(steps: list[dict[str, Any]], end: str) -> dict[tuple[int, int], set[str]]:
    """The gene IDs at one end of a page's steps, by the two releases of each."""
    found: dict[tuple[int, int], set[str]] = {}
    for step in steps:
        found.setdefault((step["old_release"], step["new_release"]), set()).add(step[end].rpartition(".")[0])
    return found


def test_the_events_are_those_of_each_genes_page(
    client: TestClient, cut_idtrack: API, ask: Callable[..., dict[str, Any]]
) -> None:
    """The gene, then every gene an event joins to it: each life and each event as the gene's own page has them."""
    page = client.get(f"{P}/organisms/pig/genes/{GENE}").json()
    genes = [life["gene"] for life in page["lives"]]
    assert len(genes) > 3
    answer = ask(genes=",".join(genes))
    assert answer["arguments"] == {"genes": ",".join(genes), "name": None, "identifier": None}
    assert [one["life"]["gene"] for one in answer["genes"]] == genes
    for one in answer["genes"]:
        gene = one["life"]["gene"]
        page = client.get(f"{P}/organisms/pig/genes/{gene}").json()
        assert one["life"] == {**page["lives"][0], "asked": [], "synonym": []}
        before, after = bases(page["before"], "source"), bases(page["after"], "target")
        events = {(e["old_release"], e["new_release"]): e for e in one["events"]}
        assert list(events) == sorted({*before, *after})
        for at, event in events.items():
            for side, page_side in (("before", before), ("after", after)):
                assert [called["gene"] for called in event[side]] == sorted(page_side.get(at, set()))
                for called in event[side]:
                    assert called["symbol"] == lives.last_symbol(cut_idtrack.graph, called["gene"])


def test_the_names_are_those_of_each_symbol_and_of_the_name_sent(
    client: TestClient, ask: Callable[..., dict[str, Any]]
) -> None:
    """The genes of every symbol, and the releases of the name sent on each gene, as ``genes-named`` gives them."""
    name = NAMES[0]
    asked_of = [client.get(f"{P}/organisms/pig/genes-named", params={"name": text}).json()["lives"] for text in NAMES]
    genes = list(dict.fromkeys(life["gene"] for lives_of in asked_of for life in lives_of))
    symbols = [
        one["name"]
        for gene in genes
        for one in client.get(f"{P}/organisms/pig/genes/{gene}").json()["lives"][0]["names"]
    ]
    assert len(set(symbols)) > 1
    answer = ask(genes=",".join(genes), name=name)
    assert [given["name"] for given in answer["names"]] == list(dict.fromkeys([name, *symbols]))
    for given in answer["names"]:
        named = client.get(f"{P}/organisms/pig/genes-named", params={"name": given["name"]}).json()["lives"]
        assert [called["gene"] for called in given["genes"]][: lives.NAMED_MOST] == [life["gene"] for life in named]
        assert given["total"] == len(given["genes"])
        if given["name"] == name:
            asked = {life["gene"]: (life["asked"], life["synonym"]) for life in named}
            for one in answer["genes"]:
                life = one["life"]
                assert (life["asked"], life["synonym"]) == asked.get(life["gene"], ([], []))


def test_the_identifier_of_an_answer_stands_for_a_gene_as_in_the_answer(
    client: TestClient, cut_idtrack: API, ask: Callable[..., dict[str, Any]]
) -> None:
    """The lives of an explained answer's genes, whatever carries the identifier: the gene or a product of it."""
    met = products = 0
    for identifier in sample_identifiers(cut_idtrack, 60):
        asked = {"identifier": identifier, "explain": "true"}
        result = client.get(f"{P}/organisms/pig/convert", params=asked).json()
        if not result["path"] or not result["path"]["lives"]:
            continue
        # An Ensembl ID asked without its version stands for all its versions.
        read = result["graph_id"]
        written = identifier if read.partition(".")[0] == identifier else read
        genes = [life["gene"] for life in result["path"]["lives"]]
        answer = ask(genes=",".join(genes), name=NAMES[0], identifier=written)
        assert [one["life"] for one in answer["genes"]] == result["path"]["lives"]
        assert answer["names"][0]["name"] == NAMES[0]
        met += 1
        named = ask(genes=",".join(genes), name=read)["genes"]
        products += [one["life"] for one in named] != result["path"]["lives"]
    assert met > 30
    assert products


def test_an_identifier_the_graph_does_not_hold_stands_for_no_gene(ask: Callable[..., dict[str, Any]]) -> None:
    life = ask(genes=GENE, identifier="no such text")["genes"][0]["life"]
    assert (life["asked"], life["synonym"]) == ([], [])


def test_a_name_of_a_family_is_said_to_be_too_many(
    monkeypatch: pytest.MonkeyPatch, ask: Callable[..., dict[str, Any]]
) -> None:
    """A name of more links than are looked up names no gene here and has no count, rather than a part of it."""
    monkeypatch.setattr(around, "NAME_LINKS", 0)
    assert ask(genes=GENE, name=NAMES[0])["names"] == [{"name": NAMES[0], "genes": [], "total": None}]


def test_a_gene_is_read_once_with_or_without_its_version(ask: Callable[..., dict[str, Any]]) -> None:
    """White space, an empty place between commas and a version change nothing."""
    plain = ask(genes=GENE)
    assert ask(genes=f" {GENE}.2 ,, {GENE},")["genes"] == plain["genes"]


@pytest.mark.parametrize(
    ("query", "code", "argument"),
    [
        ({"genes": " , "}, "missing_value", "genes"),
        ({"genes": GENE, "name": " "}, "missing_value", "name"),
        ({"genes": "HSPB1"}, "unknown_gene", "genes"),
        ({"genes": f"{GENE},{GENE}.9"}, "unknown_gene", "genes"),
        ({"genes": "ENS\aG"}, "invalid_identifier", "genes"),
        ({"genes": GENE, "name": "\a1"}, "invalid_identifier", "name"),
        ({"genes": GENE, "identifier": " "}, "missing_value", "identifier"),
        ({"genes": GENE, "identifier": "\a1"}, "invalid_identifier", "identifier"),
        ({"genes": ",".join([GENE] * (around.GENES_MOST + 1))}, "invalid_argument", "genes"),
        ({"gene": GENE}, "unknown_parameter", "gene"),
    ],
)
def test_what_is_no_gene_is_refused(
    client: TestClient, check_response: Callable[..., Any], query: dict[str, str], code: str, argument: str
) -> None:
    """Each refusal names its argument."""
    error = check_response(client.get(f"{P}/organisms/pig/genes-around", params=query), DOCUMENTED)["error"]
    assert (error["code"], error["argument"]) == (code, argument)
