"""What each identifier of a join is to its gene, and at which releases (`each_identifier` of `POST .../join`): every
release is held to IDTrack's own look-ups of the genes its explained answers pass.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest
from idtrack.crosswalk import gene_ids_at
from idtrack.organisms import SYMBOL_DATABASES
from idtrack.report import authority_symbol

from idtrack_web_api.vocabulary import IDENTIFIER_KINDS
from tests.test_join import A, B, searches, without_written
from tests.test_lives import released

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
JOIN = f"{P}/organisms/sus_scrofa/join"
PATH = f"{P}/organisms/{{organism}}/join"
SYMBOLS = SYMBOL_DATABASES["sus_scrofa"]


def symbols_at(idtrack: API, release: int) -> list[str]:
    """Every symbol the genes of a release have there, each once."""
    genes = [gene for genes in gene_ids_at(idtrack, release).values() for gene in genes]
    return list(dict.fromkeys(filter(None, (authority_symbol(idtrack, gene, release) for gene in genes))))


def is_name(idtrack: API, text: str, gene: str, release: int) -> bool:
    """Whether a text is a gene ID's name at a release: a symbol of its name authority, or what Ensembl displays."""
    graph = idtrack.graph
    for version in graph.versions_at(gene, release):
        for match in graph.names_of(version, release):
            if match.name != text or match.synonym:
                continue
            shown = graph.display_links(text, version).get(match.database, 0)
            if match.database in SYMBOLS or shown >> release & 1:
                return True
    return False


def passed(idtrack: API, identifier: str, release: int) -> dict[str, set[str]]:
    """The gene IDs an identifier's explained answer passes, by the gene it ends in."""
    result = idtrack.convert(identifier, from_release=release, explain=True)
    assert result.path is not None
    genes = {node.id for node in result.path.nodes if node.kind == "ensembl_gene"}
    steps = [(step.source, step.target) for step in result.path.steps if step.source and step.target]
    found = {}
    for gene in result.genes:
        reached = {gene}
        for _ in steps:
            reached |= {source for source, target in steps if target in reached}
        found[gene] = {node.partition(".")[0] for node in reached & genes}
    return found


def test_two_names_of_a_gene_are_told_apart_by_their_releases(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    """The symbols of release 60 and those of 110: each identifier is its gene's name at the releases, and only those,
    at which IDTrack gives it to a gene ID that the answers of the two lists pass, whatever ID the gene had."""
    a, b = symbols_at(cut_idtrack, 60), symbols_at(cut_idtrack, 110)
    body = {"a": a, "b": b, "from_release_a": 60, "from_release_b": 110, "each_identifier": True}
    data = check_response(client.post(JOIN, json=body), PATH, "post")
    given = data["each_identifier"]
    # One for each different identifier and gene of the table, in its order.
    rows = [(row["side"], row["query"], gene) for row in data["join"]["table"] for gene in row["gene"].split(";")]
    assert [(one["side"], one["identifier"], one["gene"]) for one in given] == [row for row in rows if row[2]]

    known: dict[str, set[str]] = {}
    for texts, release in ((a, 60), (b, 110)):
        for text in texts:
            for gene, ids in passed(cut_idtrack, text, release).items():
                known.setdefault(gene, set()).update(ids)
    names = [one for one in given if one["kind"] == "name"]
    assert len(names) > 0.95 * len(given)
    moved = 0
    for one in names:
        at = {
            release
            for release in cut_idtrack.graph.releases
            if any(is_name(cut_idtrack, one["identifier"], gene, release) for gene in known[one["gene"]])
        }
        told = released(one["releases"])
        assert told >= at, one
        # A name can stand at a transcript or a protein of the gene: IDTrack reads it there as the gene all the same.
        for release in sorted(told - at)[::4]:
            read = cut_idtrack.convert(one["identifier"], from_release=release).answer_read
            assert {gene.partition(".")[0] for gene in read} & known[one["gene"]], (one, release)
        moved += len(known[one["gene"]]) > 1
    assert moved > 10  # the genes whose ID changed between the lists are among them

    # A gene of two names: the later took over after the first list, at or before the release of the second.
    of_gene: dict[str, dict[str, dict[str, Any]]] = {}
    for one in names:
        of_gene.setdefault(one["gene"], {})[one["side"]] = one
    renamed = [of for of in of_gene.values() if len(of) == 2 and of["a"]["identifier"] != of["b"]["identifier"]]
    assert len(renamed) > 10
    for of in renamed:
        assert 60 in released(of["a"]["releases"]) and 110 in released(of["b"]["releases"])


def test_what_an_identifier_is_to_its_gene(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    """A gene ID, a transcript's, a protein's, a synonym and an accession say what they are and when they were it."""
    graph = cut_idtrack.graph
    gene = "ENSSSCG00000000158"
    [version] = graph.versions_at(gene, 110)
    transcript = graph.parts_of(version, 110)[0].partition(".")[0]
    protein = graph.parts_of(version, 110, "translation")[0].partition(".")[0]
    matches = [m for m in graph.names_of(version, 110) if m.name != "RTCB"]
    accession = next(m.name for m in matches if m.database not in graph.label_databases)
    listed = [gene, version, transcript, protein, "RTCB", accession]
    body = {"a": listed, "b": ["RTCB"], "from_release_a": 110, "from_release_b": 110, "each_identifier": True}
    data = check_response(client.post(JOIN, json=body), PATH, "post")
    kinds = {one["identifier"]: one["kind"] for one in data["each_identifier"] if one["side"] == "a"}
    assert [kinds[text] for text in listed] == [
        "gene_id",
        "gene_id",
        "transcript_id",
        "protein_id",
        "name",
        "identifier",
    ]
    of = {one["identifier"]: released(one["releases"]) for one in data["each_identifier"]}
    assert of[gene] == {release for release in graph.releases if graph.versions_at(gene, release)}
    assert of[version] == set(graph.active_releases(version))
    assert all(110 in at for at in of.values())
    assert set(kinds.values()) < set(IDENTIFIER_KINDS)

    # A synonym at the release it is read at, though it once was the name.
    once = next(m.name for v in graph.versions_of(gene) for m in graph.names_of(v) if m.synonym)
    at = next(
        m.releases[-1] for v in graph.versions_of(gene) for m in graph.names_of(v) if m.synonym and m.name == once
    )
    [synonym, _] = client.post(
        JOIN, json={"a": [once], "b": [gene], "from_release_a": at, "from_release_b": 110, "each_identifier": True}
    ).json()["each_identifier"]
    assert synonym["kind"] == "synonym" and at in released(synonym["releases"])


def test_the_target_release_does_not_change_the_releases_of_a_name(client: TestClient) -> None:
    """Joined at the last release or, against time, at the first list's, the names were given when they were given."""
    body = {"a": ["C22orf28"], "b": ["RTCB"], "from_release_a": 60, "from_release_b": 110, "each_identifier": True}
    told = [client.post(JOIN, json={**body, "to_release": to}).json()["each_identifier"] for to in (116, 60)]
    assert len({one["gene"] for each in told for one in each}) == 2  # another version of the gene
    late, early = ([(one["identifier"], one["kind"], one["releases"]) for one in each] for each in told)
    assert late == early and [kind for _, kind, _ in late] == ["name", "name"]


def test_it_is_asked_for_and_read_from_the_kept_report(client: TestClient) -> None:
    """Left out it is `null` and the rest is the same; asked after the join it takes no second search."""
    body = {"a": A, "b": B, "from_release_a": 56, "from_release_b": 116}
    plain = client.post(JOIN, json=body).json()
    assert plain["each_identifier"] is None and plain["arguments"]["each_identifier"] is False
    made = searches(client)
    with_it = client.post(JOIN, json={**body, "each_identifier": True}).json()
    assert searches(client) == made
    assert with_it["join"] == plain["join"] and with_it["arguments"]["each_identifier"] is True
    without_gene = {row["query"] for row in plain["join"]["table"] if not row["gene"]}
    assert without_gene and without_gene.isdisjoint(one["identifier"] for one in with_it["each_identifier"])
    tsv = client.post(f"{JOIN}?format=tsv", json={**body, "each_identifier": True})
    assert tsv.status_code == 200 and searches(client) == made
    assert client.post(JOIN, json={**body, "each_identifier": "yes"}).status_code == 400


@pytest.mark.parametrize("list_name", ["a", "b"])
def test_an_identifier_twice_in_a_list_is_told_once(client: TestClient, list_name: str) -> None:
    """A list that repeats an identifier says once what it is."""
    body = {"a": ["RTCB"], "b": ["RTCB"], "from_release_a": 110, "from_release_b": 110, "each_identifier": True}
    body[list_name] = ["RTCB", "RTCB"]
    given = client.post(JOIN, json=body).json()["each_identifier"]
    assert [(one["side"], one["identifier"]) for one in given] == [("a", "RTCB"), ("b", "RTCB")]


def test_a_join_says_how_sure_an_answer_is_as_a_conversion_of_its_list(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    """Of the names of an old release, read as today, and of a list given with its release: the same `certainty` as the
    list converted alone, with the releases it fits, which leave a name of another gene then to decide."""
    batch = JOIN.replace("/join", "/convert/batch")
    old, given = symbols_at(cut_idtrack, 60), symbols_at(cut_idtrack, 110)[::3]
    body = {"a": [*old, old[0]], "b": given, "from_release_b": 110}
    plain = client.post(JOIN, json=body).json()
    assert plain["certainty"] is None
    data = check_response(client.post(JOIN, json={**body, "certainty": True}), PATH, "post")
    assert without_written(data["join"]) == without_written(plain["join"]) and data["each_identifier"] is None
    # The report made with it answers the same join without it, and as a file.
    made = searches(client)
    assert client.post(JOIN, json=body).json()["certainty"] is None
    assert client.post(f"{JOIN}?format=tsv", json=body).status_code == 200 and searches(client) == made
    assert [(one["side"], one["identifier"]) for one in data["certainty"]] == [
        *(("a", name) for name in old),
        *(("b", name) for name in given),
    ]
    for side, names, release in (("a", [*old, old[0]], "infer"), ("b", given, 110)):
        alone = client.post(batch, json={"identifiers": names, "from_release": release}).json()["results"]
        told = {one["identifier"]: one["certainty"] for one in data["certainty"] if one["side"] == side}
        assert {result["query_id"]: result["certainty"] for result in alone} == told
    rivals = [rival for one in data["certainty"] for rival in (one["certainty"] or {"rivals": []})["rivals"]]
    assert any("name_at_date" in rival["claims"] for rival in rivals) and any(rival["symbol"] for rival in rivals)
