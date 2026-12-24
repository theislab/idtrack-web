"""The lives of an answer's genes (``path.lives``, and a gene page's ``lives``) are the graph's: every run is held to
IDTrack's own look-ups, asked release by release, and to the same conversion asked at each release.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import adapter
from idtrack_web_api.lives import NAMED_MOST
from tests.conftest import CUT_GRAPH
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
#: The cut graph's symbol databases, in IDTrack's order.
SYMBOLS = ("VGNC Symbol", "HGNC Symbol")


def released(runs: Iterable[tuple[int, int]]) -> set[int]:
    """The releases of runs ``[first, last]``, which are ascending, apart, and never empty."""
    found: set[int] = set()
    last = -1
    for first, end in runs:
        assert last + 1 < first <= end or (last == -1 and first <= end)
        found |= set(range(first, end + 1))
        last = end
    return found


def explained(client: TestClient, identifier: str, **arguments: str) -> dict[str, Any]:
    response = client.get(
        f"{P}/organisms/pig/convert", params={"identifier": identifier, "explain": "true", **arguments}
    )
    assert response.status_code == 200
    data: dict[str, Any] = response.json()
    return data


def genes_of(answer: dict[str, Any]) -> list[str]:
    """The gene IDs the steps of an answer pass, each once, in the order they first meet it."""
    kinds = {n["id"]: n["kind"] for n in answer["path"]["nodes"]}
    ends = [end for step in answer["path"]["steps"] for end in (step["source"], step["target"])]
    return list(dict.fromkeys(e.rpartition(".")[0] for e in ends if kinds.get(e) == "ensembl_gene"))


def check_life(cut_idtrack: API, life: dict[str, Any]) -> None:
    """A life against IDTrack's look-ups of its gene at every release of the graph."""
    graph = cut_idtrack.graph
    gene = life["gene"]
    numbers = [v["version"] for v in life["versions"]]
    assert numbers == sorted(set(numbers)) and numbers
    active = released(life["active"])
    by_version = {v["version"]: released(v["active"]) for v in life["versions"]}
    names = [(n["name"], n["database"], released(n["releases"])) for n in life["names"]]
    assert [min(r) for _, _, r in names] == sorted(min(r) for _, _, r in names)
    for release in graph.releases:
        listed = graph.versions_at(gene, release)
        assert (release in active) == bool(listed)
        assert {n for n, r in by_version.items() if release in r} == {int(graph.version(v)) for v in listed}
        held = [m for v in listed for m in cut_idtrack.names_of(v, release) if not m.synonym]
        expected: set[tuple[str, str]] = set()
        for database in SYMBOLS:  # the first that names the gene there
            expected = {(m.name, database) for m in held if m.database == database}
            if expected:
                break
        assert {(name, database) for name, database, r in names if release in r} == expected


def test_a_path_carries_the_lives_of_its_genes(client: TestClient, cut_idtrack: API) -> None:
    """One life per gene ID of the path, in its order, each the graph's; none without the path."""
    met = 0
    for identifier in sample_identifiers(cut_idtrack, 80):
        answer = explained(client, identifier)
        if answer["path"] is None:
            continue
        lives = answer["path"]["lives"]
        genes = genes_of(answer)
        if genes:
            assert [life["gene"] for life in lives] == genes
            met += len(genes)
        for life in lives:
            check_life(cut_idtrack, life)
        plain = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier}).json()
        assert plain["path"] is None
    assert met > 40


def test_a_batch_carries_them_as_a_conversion_does(client: TestClient, cut_idtrack: API) -> None:
    identifiers = sample_identifiers(cut_idtrack, 30)
    body = {"identifiers": identifiers, "explain": True}
    results = client.post(f"{P}/organisms/pig/convert/batch", json=body).json()["results"]
    assert [r["path"] for r in results] == [explained(client, i)["path"] for i in identifiers]


def test_asked_says_where_the_identifier_stands_for_the_gene(client: TestClient, cut_idtrack: API) -> None:
    """Every release at which IDTrack reads the identifier as the gene is in ``asked``; a gene the answer reaches
    without it has none there."""
    entered = 0
    for identifier in sample_identifiers(cut_idtrack, 60):
        answer = explained(client, identifier)
        if answer["path"] is None or answer["read_at"] is None:
            continue
        asked = {life["gene"]: released(life["asked"]) for life in answer["path"]["lives"]}
        entries = {c["entry_gene"].rpartition(".")[0] for c in answer["candidates"]}
        read = set(range(answer["read_at"]["first"], answer["read_at"]["last"] + 1))
        for gene in entries:
            assert asked[gene] & read, (identifier, gene)
            entered += 1
    assert entered > 30


def test_synonym_says_where_the_identifier_is_no_name(client: TestClient, cut_idtrack: API) -> None:
    """Of the releases at which a text stands for a gene, those at which every database that gives it to the gene gives
    it as a synonym; an ID is never one."""
    graph = cut_idtrack.graph
    genes = [n for n in graph.nodes if graph.node_type(n) == "ensembl_gene"]
    reference = [gene for gene in genes if not graph.non_reference_releases(gene)]
    texts = sorted({m.name for gene in reference for m in graph.names_of(gene) if m.synonym})[:40]
    beside = 0
    for text in texts:
        answer = explained(client, text)
        for life in answer["path"]["lives"] if answer["path"] else []:
            matches = [m for m in graph.genes_named(text) if graph.base_id(m.gene) == life["gene"]]
            own = {r for m in matches if not m.synonym for r in m.releases}
            only = {r for m in matches if m.synonym for r in m.releases} - own
            assert released(life["synonym"]) <= released(life["asked"])
            assert only <= released(life["synonym"])  # also where only a product of the gene has it
            assert not released(life["synonym"]) & own
            beside += bool(life["synonym"])
    assert beside > 10
    own_id = graph.base_id(reference[0])
    assert all(life["synonym"] == [] for life in explained(client, own_id)["path"]["lives"])


@pytest.mark.parametrize("form", ["name", "transcript", "gene", "version"])
def test_asked_of_each_form_of_identifier(client: TestClient, cut_idtrack: API, form: str) -> None:
    """A name where a database attaches it, a transcript's ID where the gene holds it, a gene's ID where it is listed,
    and one asked with its version where that version is."""
    graph = cut_idtrack.graph
    gene = next(
        g
        for g in sorted({graph.base_id(n) for n in graph.nodes if graph.node_type(n) == "ensembl_gene"})
        if len(graph.versions_of(g)) > 1
        and any(m.database in SYMBOLS and not m.synonym for v in graph.versions_of(g) for m in graph.names_of(v))
    )
    versions = graph.versions_of(gene)
    last = max(graph.active_releases(versions[-1]))
    if form == "name":
        matches = [m for v in versions for m in graph.names_of(v) if m.database in SYMBOLS and not m.synonym]
        identifier = matches[-1].name
        expected = {r for m in graph.genes_named(identifier) if graph.base_id(m.gene) == gene for r in m.releases}
    elif form == "transcript":
        identifier = graph.parts_of(versions[-1], last)[0].rpartition(".")[0]
        expected = {
            r
            for r in graph.releases
            if any(graph.base_id(h.gene) == gene for h in graph.holders_of_part(identifier, r))
        }
    else:
        identifier = gene if form == "gene" else versions[0]
        expected = {r for v in versions for r in graph.active_releases(v) if form == "gene" or v == identifier}
    answer = explained(client, identifier)
    life = next(life for life in answer["path"]["lives"] if life["gene"] == gene)
    assert released(life["asked"]) >= expected if form == "name" else released(life["asked"]) == expected


def test_an_identifier_without_an_answer_carries_the_life_that_ended(client: TestClient, cut_idtrack: API) -> None:
    """A gene ID that ends before the target and leads nowhere: its own life, up to the last release that lists it."""
    graph = cut_idtrack.graph
    retired = 0
    for gene in sorted({graph.base_id(n) for n in graph.nodes if graph.node_type(n) == "ensembl_gene"}):
        active = {r for v in graph.versions_of(gene) for r in graph.active_releases(v)}
        if not active or max(active) == graph.snapshot_release:
            continue
        answer = explained(client, gene)
        if answer["candidates"]:
            continue
        lives = answer["path"]["lives"]
        assert [life["gene"] for life in lives] == [gene]
        assert released(lives[0]["active"]) == active == released(lives[0]["asked"])
        retired += 1
        if retired == 5:
            break
    assert retired


def test_an_unknown_identifier_has_none(client: TestClient) -> None:
    answer = explained(client, "NOT_AN_IDENTIFIER_OF_THIS_GRAPH")
    assert answer["status"] == "not_found"
    assert answer["path"] is None or answer["path"]["lives"] == []


def test_a_gene_page_carries_its_neighbours(
    client: TestClient, cut_idtrack: API, check_response: Callable[..., Any]
) -> None:
    """The page's gene first, then every gene an event joins it to, each the graph's own life."""
    page = check_response(
        client.get(f"{P}/organisms/pig/genes/ENSSSCG00000029247"), f"{P}/organisms/{{organism}}/genes/{{gene}}"
    )
    own, *others = [life["gene"] for life in page["lives"]]
    assert own == page["gene"]
    ends = [s["source"] for s in page["before"]] + [s["target"] for s in page["after"]]
    assert set(others) == {e.rpartition(".")[0] for e in ends} and len(others) == len(set(others)) == 4
    for life in page["lives"]:
        check_life(cut_idtrack, life)
    assert released(page["lives"][0]["active"]) == released(page["active"]) == released(page["lives"][0]["asked"])
    assert all(life["asked"] == [] for life in page["lives"][1:])


def test_the_symbol_databases_are_idtracks() -> None:
    databases = adapter.Graph.load(str(CUT_GRAPH)).databases()
    assert tuple(databases["symbol_databases"]) == SYMBOLS


def test_the_lives_of_a_name(client: TestClient, cut_idtrack: API) -> None:
    """The genes of a name's matches in the order the name came to them, each with the releases of its matches."""
    graph = cut_idtrack.graph
    genes = [i for i in sample_identifiers(cut_idtrack, 400) if i.startswith("ENSSSCG") and "." in i]
    several = 0
    for name in sorted({m.name for gene in genes for m in graph.names_of(gene)})[:40]:
        data = client.get(f"{P}/organisms/pig/genes-named", params={"name": name}).json()
        named: dict[str, set[int]] = {}
        for match in data["matches"]:
            named.setdefault(match["gene"].rpartition(".")[0], set()).update(match["releases"])
        order = sorted(named, key=lambda gene: (min(named[gene]), gene))
        assert [life["gene"] for life in data["lives"]] == order[:NAMED_MOST]
        own = {(m["gene"].rpartition(".")[0], r) for m in data["matches"] if not m["synonym"] for r in m["releases"]}
        for life in data["lives"]:
            gene = life["gene"]
            assert released(life["asked"]) == named[gene]
            assert released(life["synonym"]) == {r for r in named[gene] if (gene, r) not in own}
            check_life(cut_idtrack, life)
        several += len(order) > 1
    assert several
    assert client.get(f"{P}/organisms/pig/genes-named", params={"name": "NOT_A_NAME"}).json()["lives"] == []
