"""A list in one request: as text or JSON, where `infer` reads it, and what each answer carries."""

from __future__ import annotations

import json
import re
from types import SimpleNamespace
from typing import TYPE_CHECKING, Any

import pytest
from idtrack.crosswalk import gene_ids_at
from idtrack.report import authority_symbol

from idtrack_web_api import schemas, service, species
from idtrack_web_api.adapter import IDS_PERCENT, OWN_NAMES_PERCENT, READ_AT_RELEASES_MAX, _own_releases, organism_of
from tests.answers import all_as_answered, as_answered
from tests.conftest import OPENAPI
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
PIG = f"{P}/organisms/pig"
BATCH = f"{PIG}/convert/batch"
BATCH_PATH = f"{P}/organisms/{{organism}}/convert/batch"
DATING = f"{PIG}/dating"
DATING_PATH = f"{P}/organisms/{{organism}}/dating"
TEXT = {"content-type": "text/plain"}


@pytest.fixture(scope="module")
def of_80(cut_idtrack: API) -> list[str]:
    """Gene IDs of release 80: a list whose range is 69 to 89."""
    return [gene for genes in gene_ids_at(cut_idtrack, 80).values() for gene in genes][:60]


# ------------------------------------------------------------------------------------------------------------------
# The releases of each identifier of a dated list


@pytest.fixture(scope="module")
def symbols_of_80(cut_idtrack: API, of_80: list[str]) -> list[str]:
    """The symbols of those genes at release 80."""
    named = (authority_symbol(cut_idtrack, gene, 80) for gene in of_80)
    return list(dict.fromkeys(name for name in named if name))


@pytest.fixture(scope="module")
def own_names(cut_idtrack: API) -> list[str]:
    """Names that Ensembl's annotation gives at release 80, each of a clone, and that no name authority ever gave."""
    graph = cut_idtrack.graph
    serving = graph.serving_assembly[80]
    named = {
        name
        for name in graph.nodes
        if graph.node_type(name) == "external" and ("Clone_based_ensembl_gene", serving, 80) in graph.trios(name)
    }
    return sorted(name for name in named if not {d for d, _, _ in graph.trios(name)} & graph.authority_databases)


@pytest.mark.parametrize("kind", ["symbols", "gene IDs", "both", "unknown names among them"])
def test_the_releases_of_each_identifier_add_up_to_the_counts(
    client: TestClient,
    check_response: Callable[..., Any],
    cut_idtrack: API,
    of_80: list[str],
    symbols_of_80: list[str],
    kind: str,
) -> None:
    """At every release of the graph, the identifiers found there are as many as the dating counts, and the dating is
    IDTrack's own; what a list holds twice is one row, and what IDTrack reads as one identifier is one row too."""
    assert len(symbols_of_80) > 20
    lists = {
        "symbols": symbols_of_80,
        "gene IDs": of_80,
        "both": [*of_80[:30], *symbols_of_80],
        "unknown names among them": ["NOT_A_GENE", *symbols_of_80, "ALSO_NONE", "NA", of_80[0]],
    }
    first = lists[kind][1]
    identifiers = [*lists[kind], first, f" {first}"]
    answer = client.post(DATING, json={"identifiers": identifiers, "each_identifier": True})
    data = check_response(answer, DATING_PATH, "post")
    assert data["dating"] == json.loads(json.dumps(cut_idtrack.date_list(identifiers).to_dict()))
    rows = data["each_identifier"]
    counted = [dict(kind["counts"]) for kind in data["dating"]["by_kind"].values()]
    for release in cut_idtrack.graph.releases:
        found = sum(any(a <= release <= b for a, b in row["releases"]) for row in rows)
        assert found == sum(counts.get(release, 0) for counts in counted), release
    # Every identifier has its one row, in the order of the list.
    assert [row["identifiers"][0] for row in rows] == list(dict.fromkeys(lists[kind]))
    assert next(row for row in rows if first in row["identifiers"])["identifiers"] == [first, f" {first}"]
    assert len(rows) == data["dating"]["distinct"]
    for row in rows:
        assert (row["releases"] == []) == (row["identifiers"][0] in {"NOT_A_GENE", "ALSO_NONE", "NA"})
        ends = [end for run in row["releases"] for end in run]
        assert ends == sorted(ends)
    # The same list as text, and asked without it.
    text = client.post(f"{DATING}?each_identifier=true", content="\n".join(lists[kind]), headers=TEXT).json()
    assert text["dating"]["range"] == data["dating"]["range"] and len(text["each_identifier"]) == len(rows)
    assert client.post(DATING, json={"identifiers": identifiers}).json() == {
        **data,
        "arguments": {**data["arguments"], "each_identifier": False},
        "each_identifier": None,
    }


# ------------------------------------------------------------------------------------------------------------------
# Where a list asked with `infer` is read: one rule, at every endpoint


def test_infer_reads_a_list_at_a_narrow_range(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API, of_80: list[str]
) -> None:
    """A range of at most 30 releases that does not hold the target is where the list is read, as IDTrack's own
    `infer` reads it; the answer, `/dating` and the table's provenance say the same."""
    identifiers = [*of_80, "NOT_A_GENE", of_80[0]]
    dated = cut_idtrack.date_list(identifiers)
    assert dated.range is not None and len(dated.range) <= READ_AT_RELEASES_MAX
    answer = client.post(BATCH, json={"identifiers": identifiers, "from_release": "infer"})
    data = check_response(answer, BATCH_PATH, "post")
    own = cut_idtrack.convert_many(identifiers, from_release="infer")
    assert data["results"] == json.loads(json.dumps(all_as_answered(cut_idtrack, own)))
    assert (data["arguments"]["from_release"], data["read_at"]) == ("infer", str(dated.range))
    assert data["dating"] == json.loads(json.dumps(dated.to_dict()))
    assert "69 to 89" in data["reading"]
    asked = check_response(client.post(DATING, json={"identifiers": identifiers}), DATING_PATH, "post")
    assert {k: asked[k] for k in ("dating", "read_at", "reading")} == {
        k: data[k] for k in ("dating", "read_at", "reading")
    }
    # The range sent with the list says the same as `infer`.
    sent = client.post(BATCH, json={"identifiers": identifiers, "from_release": asked["read_at"]}).json()
    assert sent["results"] == data["results"]
    assert (sent["read_at"], sent["dating"], sent["reading"]) == (asked["read_at"], None, None)
    table = client.post(f"{BATCH}?from_release=infer&provenance=true", content="\n".join(identifiers), headers=TEXT)
    options = json.loads(table.text.splitlines()[3].removeprefix("# options "))
    assert {k: options[k] for k in ("from_release", "read_at", "dating", "reading")} == {
        "from_release": "infer",
        "read_at": asked["read_at"],
        "dating": dated.sentence,
        "reading": asked["reading"],
    }


@pytest.mark.parametrize(
    ("release", "to_release", "why"),
    [
        (
            None,
            None,
            "34 releases alike (56 to 89), more than the 30 a list is read at",
        ),  # too wide
        (80, 75, "the target release among them"),  # the list already fits the target
        (0, None, "fits no range"),  # nothing found
    ],
)
def test_infer_leaves_other_lists_to_the_default_reading(
    client: TestClient, cut_idtrack: API, of_80: list[str], release: int | None, to_release: int | None, why: str
) -> None:
    """A range too wide, one that holds the target, and no range: read as without a source release, with the reason."""
    from tests.test_join import A

    identifiers = {None: A, 80: of_80, 0: ["NOT_A_GENE", "NOR_THIS"]}[release]
    body = {"identifiers": identifiers, "to_release": to_release}
    data = client.post(BATCH, json={**body, "from_release": "infer"}).json()
    own = cut_idtrack.convert_many(identifiers, to_release=to_release)
    assert data["results"] == json.loads(json.dumps(all_as_answered(cut_idtrack, own)))
    assert data["read_at"] is None and why in data["reading"]
    assert (
        f"each identifier is read as it is used at release {to_release or 116}, or as it was last used"
        in data["reading"]
    )
    assert data["reading"].endswith(("; if you know its release, give it.", "; you can give another release."))
    asked = client.post(DATING, json=body).json()
    assert (asked["read_at"], asked["reading"]) == (None, data["reading"])


@pytest.mark.parametrize("ids", [0, 10], ids=["names alone", "names and some IDs"])
@pytest.mark.parametrize(
    ("own", "symbols", "at_date"),
    [(0, 24, False), (2, 19, False), (2, 18, True), (12, 12, True)],
    ids=["a published list", "just under the threshold", "at the threshold", "a list of the annotation"],
)
def test_names_are_read_as_today_and_the_annotations_at_their_date(
    client: TestClient,
    check_response: Callable[..., Any],
    cut_idtrack: API,
    of_80: list[str],
    symbols_of_80: list[str],
    own_names: list[str],
    ids: int,
    own: int,
    symbols: int,
    *,
    at_date: bool,
) -> None:
    """Names that only Ensembl's annotation gives, from the threshold on, have a list read at its date; fewer
    Ensembl IDs than names beside them count for nothing in that. A release sent with the list is the one read."""
    assert at_date == (100 * own >= OWN_NAMES_PERCENT * (own + symbols))
    identifiers = [*of_80[:ids], *own_names[:own], *symbols_of_80[:symbols]]
    assert len(identifiers) == ids + own + symbols
    dated = cut_idtrack.date_list(identifiers).range
    assert dated is not None and len(dated) <= READ_AT_RELEASES_MAX and 116 not in dated
    data = check_response(
        client.post(BATCH, json={"identifiers": identifiers, "from_release": "infer"}), BATCH_PATH, "post"
    )
    assert data["read_at"] == (str(dated) if at_date else None)
    expected = cut_idtrack.convert_many(identifiers, from_release=dated if at_date else None)
    assert data["results"] == json.loads(json.dumps(all_as_answered(cut_idtrack, expected, list_releases=dated)))
    named = f"releases {dated.first} to {dated.last}"
    if at_date:
        assert data["reading"] == (
            f"{100 * own // (own + symbols)}% of the names are ones that only Ensembl's annotation gives (such as "
            f"{own_names[0]}), so the list is read at {named}, which it fits best; you can give another release."
        )
    else:
        assert data["reading"] == (
            "Each identifier is read as it is used at release 116, or as it was last used; the list fits "
            f"{named}, which you can give instead."
        )
    asked = client.post(DATING, json={"identifiers": identifiers}).json()
    assert (asked["read_at"], asked["reading"]) == (data["read_at"], data["reading"])
    # The target within the range: read as without a source release, whoever wrote the names.
    held = client.post(DATING, json={"identifiers": identifiers, "to_release": 80}).json()
    assert held["read_at"] is None and "the target release among them" in held["reading"]
    given = client.post(BATCH, json={"identifiers": identifiers, "from_release": 100}).json()
    assert (given["read_at"], given["reading"]) == ("100", None)


@pytest.mark.parametrize(("ids", "at_date"), [(24, True), (23, False)], ids=["half IDs", "just under half"])
def test_a_list_that_is_half_ids_is_read_as_one_of_ids(
    client: TestClient, cut_idtrack: API, of_80: list[str], symbols_of_80: list[str], *, ids: int, at_date: bool
) -> None:
    """From half on, Ensembl IDs have the list read at its date, whatever names stand beside them."""
    assert len(symbols_of_80) == 24
    assert at_date == (100 * ids >= IDS_PERCENT * (ids + 24))
    identifiers = [*of_80[:ids], *symbols_of_80]
    dated = cut_idtrack.date_list(identifiers).range
    assert dated is not None and len(dated) <= READ_AT_RELEASES_MAX and 116 not in dated
    asked = client.post(DATING, json={"identifiers": identifiers}).json()
    assert asked["read_at"] == (str(dated) if at_date else None)
    assert ("best, so it is read there" if at_date else "which you can give instead") in asked["reading"]


def test_the_annotations_own_names_are_told_by_their_databases() -> None:
    """A name counts at the releases at which a database of the annotation gives it on the assembly that serves them,
    under its name in the graph too, and at none where a name authority gave it at any release."""
    of = {
        "clone": {("Clone", 37, 74), ("Clone", 38, 74), ("Clone", 38, 76), ("Other", 38, 77)},
        "family": {("Family label", 38, 77)},
        "since a symbol": {("Clone", 38, 76), ("Symbols", 38, 90)},
        "a symbol elsewhere": {("Clone", 38, 76), ("Symbols", 38, 74)},
        "symbol": {("Symbols", 38, 76), ("Other", 38, 76)},
        "unknown": set(),
    }
    graph = SimpleNamespace(
        serving_assembly={74: 37, 76: 38, 77: 38, 90: 38},
        authority_databases=frozenset({"Symbols"}),
        name_candidates=lambda name: (name,) if of[name] else (),
        trios=of.__getitem__,
    )
    found = {name: set(_own_releases(graph, name, frozenset({"Clone", "Family label"}))) for name in of}
    assert found == {
        "clone": {74, 76},
        "family": {77},
        "since a symbol": set(),
        "a symbol elsewhere": {76},
        "symbol": set(),
        "unknown": set(),
    }


def test_one_identifier_follows_the_rule_of_a_list(client: TestClient, cut_idtrack: API) -> None:
    """`infer` with a single identifier, at each endpoint that takes one, is the rule on a list of one."""
    read = set()
    for identifier in sample_identifiers(cut_idtrack, 40):
        dated = cut_idtrack.date_list([identifier]).range
        narrow = dated is not None and len(dated) <= READ_AT_RELEASES_MAX and 116 not in dated
        asked = client.post(DATING, json={"identifiers": [identifier]}).json()["reading"]
        narrow = narrow and (identifier.startswith("ENS") or asked.startswith("100% of the names"))
        params = {"identifier": identifier, "from_release": "infer"}
        answer = client.get(f"{PIG}/convert", params=params).json()
        expected = cut_idtrack.convert(identifier, dated if narrow else None)
        assert answer == json.loads(json.dumps(as_answered(cut_idtrack, expected)))
        read.add(narrow)
    assert read == {True, False}


def test_a_target_not_covered_is_said_before_the_list_is_dated(client: TestClient) -> None:
    for url, body in ((BATCH, {"from_release": "infer"}), (DATING, {})):
        error = client.post(url, json={"identifiers": ["INS"], "to_release": 12, **body}).json()["error"]
        assert (error["code"], error["argument"]) == ("unknown_release", "to_release")


def test_a_list_to_date_has_a_bound_of_its_own(make_client: Callable[..., TestClient]) -> None:
    client = make_client(rate_per_minute=0, batch_max=2, dating_max=4)
    assert client.post(DATING, json={"identifiers": ["A", "B", "C", "D"]}).status_code == 200
    response = client.post(DATING, content="A\nB\nC\nD\nE", headers=TEXT)
    error = response.json()["error"]
    assert (response.status_code, error["code"], error["argument"]) == (413, "too_many_identifiers", "identifiers")
    assert error["details"][0] | {"message": ""} == {
        "location": ["body", "identifiers"], "message": "", "limit": "dating_max", "most": 4, "given": 5,
    }  # fmt: skip
    assert "taken evenly from the whole list" in error["message"]
    batch = client.post(BATCH, json={"identifiers": ["A", "B", "C"]}).json()["error"]
    assert batch["details"][0]["limit"] == "batch_max" and "idtrack_list.py" in batch["message"]


# ------------------------------------------------------------------------------------------------------------------
# A list as text


def test_a_list_as_text_is_the_list_as_json(
    client: TestClient, check_response: Callable[..., Any], of_80: list[str]
) -> None:
    """One identifier a line, the arguments in the query: the same table and the same JSON as the body of keys."""
    names = [*of_80[:20], "INS", "INS-1"]
    arguments = {"from_release": 80, "to_release": 100, "to_database": "HGNC Symbol", "inference": False}
    query = {k: str(v).lower() if isinstance(v, bool) else str(v) for k, v in arguments.items()}
    table = client.post(f"{BATCH}?format=tsv", json={"identifiers": names, **arguments})
    for content in ("\n".join(names), "\r\n".join(names) + "\r\n", "﻿" + "\n\n".join(names) + "\n\n"):
        text = client.post(BATCH, params=query, content=content.encode(), headers=TEXT)
        assert text.headers["content-type"].startswith("text/tab-separated-values")
        assert text.text == table.text
        check_response(text, BATCH_PATH, "post")
    answer = client.post(BATCH, params={**query, "format": "json"}, content="\n".join(names), headers=TEXT)
    data = check_response(answer, BATCH_PATH, "post")
    assert data == client.post(BATCH, json={"identifiers": names, **arguments}).json()
    dated = client.post(DATING, params={"to_release": 100, "written": "2014"}, content="\n".join(names), headers=TEXT)
    assert (
        check_response(dated, DATING_PATH, "post")
        == client.post(DATING, json={"identifiers": names, "to_release": 100, "written": "2014"}).json()
    )


def test_a_body_that_is_no_list_says_what_to_send(client: TestClient) -> None:
    """The body curl sends by default, an empty list, a JSON body beside arguments in the query, bytes of no text."""

    def error(url: str = BATCH, **sent: Any) -> dict[str, Any]:
        response = client.post(url, **sent)
        assert response.status_code >= 400
        return dict(response.json()["error"])

    form = error(content="INS", headers={"content-type": "application/x-www-form-urlencoded"})
    assert form["code"] == "unsupported_media_type"
    assert "Content-Type: text/plain" in form["message"] and "--data-binary" in form["message"]
    assert error(content="\n \n", headers=TEXT)["code"] == "invalid_request"
    assert error(content=b"\xff\xfe", headers=TEXT)["code"] == "invalid_request"
    beside = error(f"{BATCH}?to_release=100&explain=true", json={"identifiers": ["INS"]})
    assert (beside["code"], beside["argument"]) == ("unknown_parameter", "to_release")
    assert "are keys of the body" in beside["message"]
    only_json = error(f"{PIG}/join", content="INS", headers=TEXT)
    assert only_json["code"] == "unsupported_media_type" and "text/plain" not in only_json["message"].split(";")[0]
    inside = error(content="INS\nA\tB", headers=TEXT)
    assert (inside["code"], inside["details"][0]["location"]) == ("invalid_identifier", ["body", "identifiers", 1])


def test_a_single_string_is_a_list_of_one(client: TestClient) -> None:
    one = client.post(BATCH, json={"identifiers": "INS"}).json()
    assert one == client.post(BATCH, json={"identifiers": ["INS"]}).json() and one["count"] == 1
    assert client.post(DATING, json={"identifiers": "INS"}).status_code == 200
    joined = client.post(f"{PIG}/join", json={"a": "INS", "b": "HSPB1", "counts_a": 3})
    assert joined.status_code == 200 and len(joined.json()["join"]["table"]) == 2


# ------------------------------------------------------------------------------------------------------------------
# What an answer carries


def test_every_candidate_names_its_gene(client: TestClient, cut_idtrack: API) -> None:
    """`symbol` is the gene's official symbol at the target release whatever database is asked, alone and in a batch."""
    names = sample_identifiers(cut_idtrack, 60)
    for release in (100, 116):
        data = client.post(BATCH, json={"identifiers": names, "to_release": release}).json()
        named = [(c["gene"], c["symbol"]) for r in data["results"] for c in r["candidates"]]
        assert named == [(gene, authority_symbol(cut_idtrack, gene, release) or None) for gene, _ in named]
        assert any(s for _, s in named) and not all(s for _, s in named)


def test_evidence_may_be_left_out(client: TestClient, cut_idtrack: API) -> None:
    """`evidence=false` leaves out what an answer rests on and nothing else, at the endpoints that answer results."""
    names = sample_identifiers(cut_idtrack, 30)
    whole = client.post(BATCH, json={"identifiers": names}).json()["results"]
    short = client.post(BATCH, json={"identifiers": names, "evidence": False}).json()["results"]
    settled = [r["certainty"] is not None and r["certainty"]["code"] == "settled" for r in whole]
    assert short == [
        r | {"evidence": [], "had_by": None if sure else r["had_by"]} for r, sure in zip(whole, settled, strict=True)
    ]
    assert any(settled) and not all(settled)
    assert any(r["evidence"] for r in whole) and all(r["had_by"] for r in whole)
    alone = client.get(f"{PIG}/convert", params={"identifier": names[0], "evidence": "false"}).json()
    assert alone == short[0]
    each = client.get(f"{PIG}/convert/each-database", params={"identifier": "INS", "evidence": "false"}).json()
    assert each["arguments"]["evidence"] is False
    assert all(c["result"]["evidence"] == [] for c in each["conversions"])


def test_genes_named_says_what_each_gene_is_named_today(client: TestClient, cut_idtrack: API) -> None:
    """Every gene of the name once, followed to the last release, with its names in the databases of the matches."""
    seen = set()
    genes = [g for g in sample_identifiers(cut_idtrack, 400) if g.startswith("ENSSSCG") and "." in g]
    names = sorted({m.name for g in genes for m in cut_idtrack.names_of(g)})[:40]
    for name in names:
        data = client.get(f"{PIG}/genes-named", params={"name": name}).json()
        databases = {m["database"] for m in data["matches"]}
        for gene in data["genes"]:
            own = cut_idtrack.convert(gene["gene"])
            assert (gene["status"], [g["gene"] for g in gene["genes"]]) == (own.status, list(own.answer_genes))
            for now in gene["genes"]:
                assert now["symbol"] == (authority_symbol(cut_idtrack, now["gene"], 116) or None)
                assert {(n["database"], n["name"]) for n in now["names"]} == {
                    (m.database, m.name)
                    for m in cut_idtrack.names_of(now["gene"], 116)
                    if m.database in databases and not m.synonym
                }
                seen |= {n["name"] == name for n in now["names"]}
    assert seen == {True, False}  # some genes are still named so, others are not
    assert client.get(f"{PIG}/genes-named", params={"name": "NOT_A_NAME"}).json()["genes"] == []


# ------------------------------------------------------------------------------------------------------------------
# An ID of another organism, and names that mean another


def test_an_id_of_another_organism_is_said_to_be_one(client: TestClient) -> None:
    ids = ["ENSMUSG00000059552", "ENSG00000141510.20", "ENST00000269305", "ENSSSCG99999999999", "NOT_A_GENE", "LRG_1"]
    named = [r["other_organism"] for r in client.post(BATCH, json={"identifiers": ids}).json()["results"]]
    assert named == ["mus_musculus", "homo_sapiens", "homo_sapiens", None, None, None]
    assert client.get(f"{PIG}/convert", params={"identifier": ids[0]}).json()["other_organism"] == "mus_musculus"
    for path in ("names-of?gene=", "genes/"):
        error = client.get(f"{PIG}/{path}{ids[0]}").json()["error"]
        assert "an Ensembl ID of `mus_musculus` (mouse), not of `sus_scrofa`" in error["message"]


def test_the_prefixes_are_those_of_the_organisms_idtrack_knows(cut_idtrack: API) -> None:
    """Each prefix is an organism's IDTrack resolves, once, and the graph's own gene IDs begin with its prefix."""
    assert len(set(species.PREFIXES.values())) == len(species.PREFIXES)
    assert all(organism_of(organism) == organism for organism in species.PREFIXES)
    genes = [g for genes in gene_ids_at(cut_idtrack, 116).values() for g in genes]
    assert {species.organism_of_id(g) for g in genes} == {"sus_scrofa"}
    assert species.organism_of_id("ENSEMBL") is None and species.organism_of_id("ENSG1") is None


@pytest.mark.parametrize(
    ("asked", "meant"),
    [
        ("hgnc", "HGNC Symbol"), ("symbol", "VGNC Symbol"), ("Gene Symbol", "VGNC Symbol"), ("entrez", "EntrezGene"),
        ("ncbi", "EntrezGene"), ("uniprot", "Uniprot/SWISSPROT"), ("ensembl", "ensembl_gene"),
        ("refseq", "RefSeq_mRNA"), ("nothing like it", None),
    ],
)  # fmt: skip
def test_a_refused_database_names_the_one_meant(client: TestClient, asked: str, meant: str | None) -> None:
    """A word for the official symbol means the organism's own (for pig, VGNC's); `hgnc` means HGNC's."""
    for error in (
        client.get(f"{PIG}/convert", params={"identifier": "INS", "to_database": asked}).json()["error"],
        client.post(BATCH, json={"identifiers": ["INS"], "to_database": asked}).json()["error"],
    ):
        assert error["code"] == "unknown_database"
        assert (f"Did you mean `{meant}`?" in error["message"]) == (meant is not None)
        assert meant is None or meant in error["allowed"]


def test_no_database_is_named_that_the_release_does_not_take() -> None:
    assert service.likely_database("hgnc", ["EntrezGene"], "homo_sapiens") is None
    assert service.likely_database("symbol", ["MGI Symbol", "HGNC Symbol"], "mus_musculus") == "MGI Symbol"


def test_the_pages_short_names_are_said_to_be_the_pages(client: TestClient) -> None:
    error = client.get(f"{PIG}/convert", params={"id": "INS"}).json()["error"]
    assert error["code"] == "unknown_parameter" and "`id` is `identifier` here" in error["message"]


def test_every_text_gives_one_recipe_for_a_list_in_parts(client: TestClient, openapi: dict[str, Any]) -> None:
    """A list is read where its dating says (``read_at``), never at the range it fits, which only marks its names
    (``list_releases``): the error for a list that is too long says so, and so does every text that tells a program
    what to send as ``from_release`` of a dating, the guide of the site and the clients among them."""
    long = ["TP53"] * (client.get(f"{P}/limits").json()["batch_max"] + 1)
    error = client.post(BATCH, json={"identifiers": long}).json()["error"]
    assert schemas.LIST_IN_PARTS in error["message"]
    assert "its `read_at` as `from_release` and the `range` of its `dating` as `list_releases`" in error["message"]

    def strings(node: Any) -> Iterator[str]:
        if isinstance(node, str):
            yield node
        elif isinstance(node, (dict, list)):
            for one in node.values() if isinstance(node, dict) else node:
                yield from strings(one)

    texts = [*strings(openapi)]
    texts += [client.get(path).text for path in ("/llms.txt", "/llms-full.txt")]
    texts += [(OPENAPI.parents[1] / name).read_text(encoding="utf-8") for name in ("README.md", "web/src/docs/api.md")]
    advice = re.compile(
        r"`read_at` (?:is what to send )?as `from_release`|\bthe range as `from_release`|in parts\b.*as `from_release`"
    )
    said = [line for text in texts for line in text.split("\n") if advice.search(line)]
    assert len(said) >= 8
    for line in said:
        assert "`read_at`" in line and "`list_releases`" in line, line[:300]
        assert "the range as `from_release`" not in line
