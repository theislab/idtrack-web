"""Who had the text of an answer (``had_by``, ``other_meanings``, ``symbols_read``): held to what IDTrack itself reads
at each release, and the same whatever is asked."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace
from typing import TYPE_CHECKING, Any

import pytest
from idtrack.ids import ENSEMBL_TYPE
from idtrack.report import authority_symbol

from idtrack_web_api import had_by
from idtrack_web_api.adapter import ConversionArguments, Graph
from idtrack_web_api.names import everywhere, genes_of_part, synonyms_until
from idtrack_web_api.vocabulary import vocabulary
from tests.conftest import CUT_GRAPH

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1/organisms/pig"
#: The endpoints as the contract names them.
EACH = "/api/v1/organisms/{organism}"
#: A symbol that HGNC gave to three genes in turn.
SYMBOL = "KRT73"


@pytest.fixture(scope="module")
def graph() -> Graph:
    return Graph.load(str(CUT_GRAPH))


@pytest.fixture(scope="module")
def names(cut_idtrack: API) -> list[str]:
    """Every fifth text of the graph that is no Ensembl ID: names, synonyms, numbers and accessions."""
    held = cut_idtrack.graph
    texts = {node.removeprefix("synonym_id::") for node in held.nodes if held.node_type(node) == "external"}
    return sorted(texts)[::5]


def converted(graph: Graph, identifier: str, **changes: Any) -> dict[str, Any]:
    """Convert as the API does, with these arguments."""
    arguments = ConversionArguments(
        from_release=None, to_release=None, to_database=None, from_database=None, explain=False, inference=True
    )
    return graph.convert(identifier, replace(arguments, **changes), 10.0)


def releases_of(bearer: dict[str, Any]) -> set[int]:
    """The releases at which a gene had the text."""
    return {r for by in bearer["given_by"] for first, last in by["releases"] for r in range(first, last + 1)}


@pytest.mark.timeout(100)
def test_every_gene_that_idtrack_reads_a_name_as_had_it(graph: Graph, cut_idtrack: API, names: list[str]) -> None:
    """IDTrack, asked at each release, never reads a text as a gene that ``had_by`` does not give it there."""
    held = cut_idtrack.graph
    read = 0
    for name in names[::4]:
        had = converted(graph, name)["had_by"]
        at = {bearer["gene"]: releases_of(bearer) for bearer in had["genes"]}
        for release in cut_idtrack.releases()[::3]:
            result = cut_idtrack.convert(name, from_release=release)
            if result.read_at is None or result.read_at_fallback or result.graph_id != name:
                continue
            for gene in result.answer_read:
                if release not in held.non_reference_releases(gene):
                    assert release in at[held.base_id(gene)], (name, release, gene)
                    read += 1
    assert read > 200


@pytest.mark.timeout(100)
def test_a_name_in_other_letters_has_the_genes_it_was_read_as(graph: Graph, cut_idtrack: API, names: list[str]) -> None:
    """A text typed in capitals or small letters is read as a name written otherwise, whose genes are told as well."""
    held = cut_idtrack.graph
    read = 0
    for name in names[::3]:
        for typed in {name.upper(), name.lower()} - {name}:
            data = converted(graph, typed)
            if data["read_at"] is None or not data["had_by"]["genes"]:
                continue
            at = {bearer["gene"] for bearer in data["had_by"]["genes"]}
            assert at.issuperset(map(held.base_id, data["answer_read"])), (typed, data["graph_id"])
            read += 1
    assert read > 100


@pytest.mark.timeout(100)
def test_a_transcript_that_another_gene_has_now_is_left_to_decide(graph: Graph, cut_idtrack: API) -> None:
    """IDTrack follows the gene that a transcript was in; where another holds it at the target, the answer names it."""
    held = cut_idtrack.graph
    last = cut_idtrack.releases()[-1]
    transcripts = {node.partition(".")[0] for node in held.nodes if held.node_type(node) == ENSEMBL_TYPE["transcript"]}
    seen = {"settled": 0, "moved": 0}
    for node in sorted(transcripts)[::2]:
        listed = {release for one in held.versions_of(node) for release in held.active_releases(one)}
        if last not in listed or min(listed) == last:
            continue
        data = converted(graph, node, from_release=min(listed))
        now = set(genes_of_part(held, data["graph_id"], last))
        assert len(now) == 1, node
        if now <= set(data["answer_genes"]):
            assert "name_today" not in data["certainty"]["because"], node
            seen["settled"] += 1
        elif data["answer_genes"]:
            assert data["certainty"]["code"] == "to_decide", node
            assert now <= {rival["gene"] for rival in data["certainty"]["rivals"]}, node
            seen["moved"] += 1
    assert seen["settled"] > 20
    assert seen["moved"], seen


def test_it_holds_what_the_look_up_of_a_name_gives(graph: Graph, cut_idtrack: API, names: list[str]) -> None:
    """Every match of IDTrack's own look-up is there with its database, its releases and whether it is a synonym."""
    for name in names:
        of = {bearer["gene"]: bearer["given_by"] for bearer in converted(graph, name)["had_by"]["genes"]}
        for match in cut_idtrack.genes_named(name):
            by = [
                by
                for by in of[cut_idtrack.graph.base_id(match.gene)]
                if (by["database"], by["kind"] == "synonym") == (match.database, match.synonym)
            ]
            assert set(match.releases) <= releases_of({"given_by": by}), name


def test_it_does_not_depend_on_what_is_asked(graph: Graph, names: list[str]) -> None:
    """A question with a release, a range or a database is told of the same genes as one without."""
    told = 0
    for name in names[::3]:
        whole = converted(graph, name)
        for asked in ({"from_release": 90}, {"from_database": "EntrezGene"}, {"to_database": "HGNC Symbol"}):
            other = converted(graph, name, **asked)
            if other["graph_id"] == whole["graph_id"]:
                assert other["had_by"] == whole["had_by"], (name, asked)
                told += whole["had_by"]["count"] > 1
    assert told


def test_the_look_up_of_a_name_and_its_answer_tell_the_same(
    client: TestClient, check_response: Callable[..., Any], names: list[str]
) -> None:
    """Looked up in any letter case, as the page of a name does."""
    for name in [SYMBOL, SYMBOL.lower(), *names[::12]]:
        answer = check_response(client.get(f"{P}/convert", params={"identifier": name}), f"{EACH}/convert")
        if answer["graph_id"] is None or answer["graph_id"].casefold() != name.casefold():
            continue
        asked = {"name": name, "fold_case": "true"}
        named = check_response(client.get(f"{P}/genes-named", params=asked), f"{EACH}/genes-named")
        assert named["had_by"] == answer["had_by"], name
        assert [life["gene"] for life in named["lives"]] == [bearer["gene"] for bearer in named["had_by"]["genes"]]


def test_what_became_of_each_gene_is_its_own_conversion(graph: Graph, cut_idtrack: API) -> None:
    for to_release in (None, 80):
        for bearer in converted(graph, SYMBOL, to_release=to_release)["had_by"]["genes"]:
            alone = cut_idtrack.convert(bearer["gene"], to_release=to_release)
            assert bearer["genes"] == list(alone.answer_genes)


def test_each_name_is_told_as_what_it_was(graph: Graph, names: list[str]) -> None:
    """The kind says symbol, name, synonym or identifier, and what the database's entries are of."""
    [first, *_] = converted(graph, SYMBOL)["had_by"]["genes"]
    assert {by["kind"] for by in first["given_by"] if by["database"] == "HGNC Symbol"} == {"symbol"}
    codes = {term["code"] for term in vocabulary()["name_kinds"]}
    seen: dict[tuple[str, str], str] = {}
    for name in names[::5]:
        for bearer in converted(graph, name)["had_by"]["genes"]:
            for by in bearer["given_by"]:
                assert by["kind"] in codes
                seen.setdefault((by["kind"], by["of"]), by["database"])
    assert {kind for kind, _ in seen} == codes
    assert {of for _, of in seen} == {"gene", "transcript", "translation"}


def test_a_symbol_is_what_idtrack_calls_the_gene_at_that_release(
    graph: Graph, cut_idtrack: API, names: list[str]
) -> None:
    """Pig has two name authorities: where VGNC names a gene, HGNC's other name of it is a name and not its symbol."""
    api, seen = everywhere(cut_idtrack), set()
    for name in names[::3]:
        for bearer in converted(graph, name)["had_by"]["genes"]:
            for by in bearer["given_by"]:
                if by["database"] not in {"HGNC Symbol", "VGNC Symbol"} or by["kind"] == "synonym":
                    continue
                for release in {run[0] for run in by["releases"]} | {run[1] for run in by["releases"]}:
                    [gene] = cut_idtrack.graph.versions_at(bearer["gene"], release)
                    called = authority_symbol(api, gene, release).casefold().split(",")
                    assert (name.casefold() in called) == (by["kind"] == "symbol"), (name, bearer["gene"], release)
                seen.add((by["database"], by["kind"]))
    assert seen == {("HGNC Symbol", "symbol"), ("HGNC Symbol", "name"), ("VGNC Symbol", "symbol")}


def test_a_database_whose_synonyms_end_before_the_last_release_is_told(graph: Graph, cut_idtrack: API) -> None:
    """After that release, next to none of the names that a database lists as synonyms are its own."""
    own = cut_idtrack.graph
    until = synonyms_until(own)
    assert set(until) <= set(cut_idtrack.describe().synonym_databases)
    texts = sorted(node.removeprefix("synonym_id::") for node in own.nodes if node.startswith("synonym_id::"))
    at: dict[str, Counter[int]] = {}
    for text in texts:
        for bearer in converted(graph, text)["had_by"]["genes"]:
            for by in bearer["given_by"]:
                if by["kind"] == "synonym":
                    at.setdefault(by["database"], Counter()).update(releases_of({"given_by": [by]}))
    for database, counts in at.items():
        last = until.get(database, max(own.releases))
        assert counts[last]
        assert all(count < counts[last] / 4 for release, count in counts.items() if release > last), database


def test_an_ensembl_id_is_no_name(graph: Graph) -> None:
    for identifier in ("ENSSSCG00000000250", "ENSSSCG00000000250.5", "NOT_A_GENE"):
        answer = converted(graph, identifier)
        assert (answer["had_by"], answer["other_meanings"]) == ({"count": 0, "genes": []}, [])


def test_other_meanings_are_the_releases_without_the_genes_of_the_answer(graph: Graph, names: list[str]) -> None:
    """By the definition: another gene had the text there, and none of the answer's or of those read did."""
    told = 0
    for name in [SYMBOL, *names]:
        for asked in ({}, {"from_release": 80}):
            answer = converted(graph, name, **asked)
            own = {gene.partition(".")[0] for gene in answer["answer_read"]}
            mine: set[int] = set()
            others: dict[int, set[str]] = {}
            for bearer in answer["had_by"]["genes"]:
                at = releases_of({"given_by": [by for by in bearer["given_by"] if by["of"] == "gene"]})
                if bearer["gene"] in own or set(bearer["genes"]) & set(answer["answer_genes"]):
                    mine |= at
                else:
                    for release in at:
                        others.setdefault(release, set()).add(bearer["gene"])
            expected = {release: genes for release, genes in others.items() if release not in mine}
            found: dict[int, set[str]] = {}
            for meaning in answer["other_meanings"]:
                assert meaning["named"] and meaning["databases"]
                for release in meaning["releases"]:
                    found.setdefault(release, set()).update(meaning["named"])
            assert set(found) == set(expected), name
            assert all(expected[release] <= found[release] for release in expected)
            told += bool(found)
    assert told > 5


def test_a_symbol_of_three_genes_in_turn(graph: Graph) -> None:
    answer = converted(graph, SYMBOL)
    assert answer["answer_genes"] == ["ENSSSCG00000000250.5"]
    meanings = {meaning["named"][0]: meaning for meaning in answer["other_meanings"]}
    assert meanings["ENSSSCG00000000249"] == {
        "databases": ["HGNC Symbol"],
        "releases": [81],
        "named": ["ENSSSCG00000000249"],
        "genes": ["ENSSSCG00000000249.5"],
    }
    assert "ENSSSCG00000000247" in meanings
    assert answer["symbols"]["ENSSSCG00000000249.5"] == "KRT72"
    # Read as it was then, it is that gene, and the answer of before is among the other meanings.
    then = converted(graph, SYMBOL, from_release=81)
    assert then["answer_genes"] == ["ENSSSCG00000000249.5"]
    assert ["ENSSSCG00000000250.5"] in [meaning["genes"] for meaning in then["other_meanings"]]


def test_a_text_of_many_genes_is_counted(graph: Graph, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(had_by, "HAD_MOST", 1)
    answer = converted(graph, SYMBOL)
    assert (answer["had_by"], answer["other_meanings"]) == ({"count": 3, "genes": []}, [])


def test_a_search_over_its_budget_leaves_the_genes_open(cut_idtrack: API) -> None:
    """The gene is told all the same: whose name it was needs no search."""
    result = cut_idtrack.convert(SYMBOL)
    had = had_by.had_by(cut_idtrack.graph, had_by.matches_of(cut_idtrack.graph, result), lambda _gene: None)
    assert [bearer["genes"] for bearer in had["genes"]] == [None] * 3
    others = had_by.other_meanings(had, result.answer_genes, ["ENSSSCG00000000250"])
    assert [meaning["genes"] for meaning in others] == [None]
    tight = Graph.load(str(CUT_GRAPH), budget_states=1)
    held = cut_idtrack.graph
    genes = sorted({held.base_id(node) for node in held.nodes if held.node_type(node) == "ensembl_gene"})
    ended = [gene for gene in genes if not held.versions_at(gene, 116)]
    leads = [tight._leads_to(gene, 116, 5.0) for gene in ended]  # noqa: SLF001 - the budget is one of the graph's
    assert None in leads


def test_a_listed_gene_leads_to_itself(graph: Graph, cut_idtrack: API) -> None:
    """It is told without a search, as IDTrack's conversion of its ID answers."""
    held = cut_idtrack.graph
    genes = sorted({held.base_id(node) for node in held.nodes if held.node_type(node) == "ensembl_gene"})[::7]
    leads = [graph._leads_to(gene, 116, 5.0) for gene in genes]  # noqa: SLF001 - what every record of a name follows
    assert leads == [list(cut_idtrack.convert(gene).answer_genes) for gene in genes]
    listed = [gene for gene in genes if held.versions_at(gene, 116)]
    assert 0 < len(listed) < len(genes)


def test_what_the_gene_read_was_called(graph: Graph, cut_idtrack: API) -> None:
    """Its symbol at the release read or the nearest that has one, and the genes whose symbol that is today."""
    held = cut_idtrack.graph
    genes = sorted({held.base_id(node) for node in held.nodes if held.node_type(node) == "ensembl_gene"})
    symbols = ("VGNC Symbol", "HGNC Symbol")
    told = lost = 0
    for gene in genes[::3]:
        first = min(r for version in held.versions_of(gene) for r in held.active_releases(version))
        answer = converted(graph, gene, from_release=first)
        named: dict[int, set[str]] = {}
        for version in held.versions_of(gene):
            for match in held.names_of(version):
                if match.database in symbols and not match.synonym:
                    for release in match.releases:
                        named.setdefault(release, set()).add(match.name)
        for read in answer["symbols_read"]:
            assert abs(read["release"] - first) == min(abs(release - first) for release in named)
            assert read["symbol"] in named[read["release"]]
            matches = cut_idtrack.genes_named(read["symbol"])
            now = {match.gene for match in matches if match.database in symbols and 116 in match.releases}
            assert set(read["symbol_of"]) <= now or not now
            told += 1
        # Of an ID without a gene too: what it was called is what is left to look for.
        assert bool(answer["symbols_read"]) == (bool(named) and first != 116)
        lost += bool(answer["symbols_read"]) and not answer["answer_genes"]
    assert told > 30 and lost


def test_a_list_and_one_name_are_told_the_same(client: TestClient, check_response: Callable[..., Any]) -> None:
    one = check_response(client.get(f"{P}/convert", params={"identifier": SYMBOL}), f"{EACH}/convert")
    batch = check_response(
        client.post(f"{P}/convert/batch", json={"identifiers": [SYMBOL, "INS"]}),
        f"{EACH}/convert/batch",
        "post",
    )
    fields = ("had_by", "other_meanings", "symbols_read", "form", "current_version", "authority_ids", "y_copies")
    assert {field: batch["results"][0][field] for field in fields} == {field: one[field] for field in fields}
