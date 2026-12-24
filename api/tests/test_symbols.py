"""What a gene is called in an answer: the name authority's symbol wherever it lies, else the name Ensembl shows for it.

A gene keeps its names when it is moved off the reference sequence, which is what holds them to IDTrack's own look-ups:
these give the names while the gene lies on it.

The names Ensembl shows are held to IDTrack's own look-ups: ``TheGraph.names_of``, which gives every name of a gene with
its database, and ``TheGraph.display_releases``, which says at which releases one of them is the gene's display name.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest
from idtrack.graph import TheGraph
from idtrack.graph.types import ReleaseSet
from idtrack.report import authority_symbol

from idtrack_web_api.names import display_name, everywhere, genes_named, names_of, symbol_of
from tests.answers import holds

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
#: The last release of the tests' graph.
LAST = 116


@pytest.fixture(scope="module")
def genes(cut_idtrack: API) -> list[str]:
    """Every gene of the graph that is listed at the last release."""
    graph = cut_idtrack.graph
    return sorted(n for n in graph.nodes if graph.node_type(n) == "ensembl_gene" and graph.is_active(n, LAST))


@pytest.fixture(scope="module")
def unnamed(cut_idtrack: API, genes: list[str]) -> list[str]:
    """Those of the genes that the name authority gives no symbol and Ensembl shows under a name."""
    graph = cut_idtrack.graph
    return [g for g in genes if not authority_symbol(cut_idtrack, g, LAST) and display_name(graph, g, LAST)]


def test_the_display_name_is_ensembls(cut_idtrack: API, genes: list[str]) -> None:
    """At every fifth release, the name that IDTrack's look-ups say Ensembl shows for the gene, and only that."""
    graph = cut_idtrack.graph
    found = 0
    for gene in genes:
        for release in range(60, LAST + 1, 8):
            names = [n for n in graph.names_of(gene, release) if not n.synonym]
            shown = {(n.database, n.name) for n in names if graph.display_releases(n.name, gene) >> release & 1}
            name = display_name(graph, gene, release)
            if name is None:
                assert not shown, (gene, release)
            else:
                assert (name["database"], name["name"]) in shown, (gene, release)
                found += 1
    assert found > 100


def test_an_answer_tells_a_shown_name_from_a_symbol(client: TestClient, cut_idtrack: API, unnamed: list[str]) -> None:
    """A gene has a symbol or, where it has none, the name Ensembl shows: the same alone and in a batch."""
    asked = [*unnamed[:20], "SRY", "RACK1"]
    batch = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": asked}).json()["results"]
    for identifier, sent in zip(asked, batch, strict=True):
        answer: dict[str, Any] = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier}).json()
        assert sent["display_names"] == answer["display_names"]
        assert not answer["symbols"].keys() & answer["display_names"].keys()
        for gene in {c["gene"] for c in answer["candidates"]} - answer["symbols"].keys():
            shown = display_name(cut_idtrack.graph, gene, answer["to_release"])
            assert answer["display_names"].get(gene) == shown
    assert unnamed


def test_a_join_tells_the_shown_names_of_its_genes(
    client: TestClient, check_response: Callable[..., Any], unnamed: list[str]
) -> None:
    """The genes of a join's rows without a symbol, each with the name its own answer gives it."""
    ids = unnamed[:10]
    data = check_response(
        client.post(f"{P}/organisms/pig/join", json={"a": ids, "b": ids, "from_release_a": LAST}),
        f"{P}/organisms/{{organism}}/join",
        "post",
    )
    nameless = {row["gene"] for row in data["join"]["table"] if row["gene"] and not row["symbol"]}
    assert nameless
    for gene in ids:
        answer = client.get(f"{P}/organisms/pig/convert", params={"identifier": gene}).json()
        assert data["display_names"].items() >= answer["display_names"].items()
    assert data["display_names"].keys() <= nameless


@pytest.fixture
def move(monkeypatch: pytest.MonkeyPatch) -> Callable[..., None]:
    """Move genes off the reference sequence, at every release or at some."""
    stands = TheGraph.non_reference_releases

    def moved(genes: set[str], releases: tuple[int, ...] = tuple(range(200))) -> None:
        def places(graph: TheGraph, node: str) -> ReleaseSet:
            return ReleaseSet.of(releases) if node in genes else stands(graph, node)

        monkeypatch.setattr(TheGraph, "non_reference_releases", places)

    return moved


def test_a_gene_keeps_its_names_where_it_lies_outside(
    cut_idtrack: API, genes: list[str], move: Callable[..., None]
) -> None:
    """The names of a gene are IDTrack's on the reference sequence, and the same outside it."""
    graph = cut_idtrack.graph
    held = {gene: names_of(graph, gene) for gene in genes}
    assert held == {gene: graph.names_of(gene) for gene in genes}
    texts = {match.name for gene in genes[:80] for match in held[gene]}
    named = {name: genes_named(graph, name) for name in texts}
    assert all(holds([match.to_dict() for match in named[name]], graph.genes_named(name)) for name in texts)
    move(set(graph.nodes))
    assert not any(graph.names_of(gene) for gene in genes)
    assert {gene: names_of(graph, gene) for gene in genes} == held
    assert {name: genes_named(graph, name) for name in named} == named


def test_a_name_is_told_of_a_gene_outside_only_where_none_on_the_reference_sequence_has_it(
    cut_idtrack: API, genes: list[str], move: Callable[..., None]
) -> None:
    """Of the two genes of a name, the one outside is set apart, but for the releases at which it alone has the name."""
    graph = cut_idtrack.graph
    matches = {name: genes_named(graph, name) for gene in genes for name in {m.name for m in graph.names_of(gene)}}
    alone = both = 0
    for name, found in matches.items():
        of = [m for m in found if m.database == found[0].database and not m.synonym]
        if len(of) != 2 or any(graph.display_releases(name, m.gene) for m in found if m not in of):
            continue
        on, outside = of
        move({outside.gene})
        shown = ReleaseSet.of(
            r
            for m in found
            if m.gene != outside.gene
            for r in m.releases
            if graph.display_releases(name, m.gene) >> r & 1
        )
        left = {r for r in outside.releases if r not in on.releases and r not in shown}
        told = [m for m in genes_named(graph, name) if m.gene == outside.gene and m.database == outside.database]
        assert {r for m in told for r in m.releases if not m.synonym} == left, name
        alone += bool(left)
        both += len(left) < len(outside.releases)
    assert alone
    assert both


def test_every_answer_tells_the_symbol_of_a_gene_outside(
    client: TestClient, cut_idtrack: API, genes: list[str], move: Callable[..., None]
) -> None:
    """One answer, a batch, its table, a join and the gene's page give the symbol it has on the reference sequence."""
    of = {gene: authority_symbol(cut_idtrack, gene, LAST) for gene in genes}
    ids = [gene for gene in genes if of[gene]][:6]
    move(set(ids))
    assert not any(authority_symbol(cut_idtrack, gene, LAST) for gene in ids)
    assert all(authority_symbol(everywhere(cut_idtrack), gene, LAST) == of[gene] for gene in ids)
    pig = f"{P}/organisms/pig"
    batch = client.post(f"{pig}/convert/batch", json={"identifiers": ids}).json()["results"]
    table = client.post(f"{pig}/convert/batch?format=tsv", json={"identifiers": ids}).text.splitlines()
    header, *rows = [line.split("\t") for line in table if not line.startswith("#")]
    joined = client.post(f"{pig}/join", json={"a": ids, "b": ids, "from_release_a": LAST}).json()["join"]["table"]
    for gene, sent, row in zip(ids, batch, rows, strict=True):
        answer = client.get(f"{pig}/convert", params={"identifier": gene}).json()
        assert answer["symbols"][gene] == sent["symbols"][gene] == of[gene]
        assert {c["symbol"] for c in answer["candidates"] if c["gene"] == gene} == {of[gene]}
        assert dict(zip(header, row, strict=True))["symbol"] == of[gene]
        assert {r["symbol"] for r in joined if r["gene"] == gene} == {of[gene]}
        page = client.get(f"{pig}/genes/{gene.partition('.')[0]}").json()
        assert of[gene] in {name["name"] for name in page["names"]}
        assert of[gene] in {name["name"] for name in page["lives"][0]["names"]}


def test_a_name_is_told_with_the_genes_whose_symbol_it_is(
    client: TestClient, cut_idtrack: API, genes: list[str], move: Callable[..., None]
) -> None:
    """The genes whose symbol the name is by IDTrack's rule: read as today or as then, passed on or lost by its gene."""
    graph = cut_idtrack.graph
    of: dict[str, set[str]] = {}
    for gene in (n for n in graph.nodes if graph.node_type(n) == "ensembl_gene" and graph.is_active(n, LAST)):
        for symbol in filter(None, authority_symbol(cut_idtrack, gene, LAST).split(",")):
            of.setdefault(symbol, set()).add(gene)
    texts = sorted({m.name for gene in genes for m in graph.names_of(gene)})
    for text in texts:
        assert set(symbol_of(graph, text, LAST)) == of.get(text, set())
    passed = 0
    for text in ["RACK1", "ins", genes[-1], *texts[:: len(texts) // 60]]:
        for asked in ({}, {"from_release": 80}):
            answer = client.get(f"{P}/organisms/pig/convert", params={"identifier": text, **asked}).json()
            assert set(answer["symbol_of"]) == of.get(answer["graph_id"], set())
            passed += bool(answer["symbol_of"]) and not {*answer["symbol_of"]} & {*answer["answer_genes"]}
    assert passed
    symbol = next(text for text in texts if len(of.get(text, ())) == 1)
    move(of[symbol])
    assert symbol_of(graph, symbol, LAST) == [*of[symbol]]
