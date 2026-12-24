"""What a text that is no identifier of the graph is by its form, and which identifiers in it to ask."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api.forms import TEXT_FORMS, authority_id, current_version, form_of, gives_one_entry, served
from idtrack_web_api.names import entries_of

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1/organisms/pig"
CONVERT = "/api/v1/organisms/{organism}/convert"
LAST = 116
#: IDTrack's mark of an entry that is a synonym.
SYNONYM_PREFIX = "synonym_id::"
#: The symbol of a gene of the test graph.
SYMBOL = "KRT73"


@pytest.fixture(scope="module")
def held(cut_idtrack: API) -> dict[str, str]:
    """A symbol, a gene ID and a transcript of the graph, and the number of the gene at NCBI."""
    graph = cut_idtrack.graph
    gene = cut_idtrack.convert(SYMBOL).answer_genes[0]
    number = next(m.name for m in cut_idtrack.names_of(gene, LAST) if m.database == "EntrezGene")
    transcript = next(n for n in sorted(graph.nodes) if graph.node_type(n) == "ensembl_transcript")
    return {"symbol": SYMBOL, "gene": gene.partition(".")[0], "number": number, "transcript": transcript}


@pytest.mark.parametrize(
    ("text", "code", "asks"),
    [
        ("GeneID:{number}", "ncbi_number", "{number}"),
        ("LOC999999999", "ncbi_number", ""),
        ("OMIM:219700", "omim_number", ""),
        ("MIM #219700", "omim_number", ""),
        ("219700", "omim_or_ncbi_number", ""),
        ("chr7:117559592-117559594", "genome_position", ""),
        ("7-117559592-A-G", "genome_position", ""),
        ("7q31.2", "genome_position", ""),
        ("NC_000007.14:g.117559592del", "genome_position", ""),
        ("rs334", "variant_number", ""),
        ("VCV000007105.120", "variant_number", ""),
        ("{transcript}:c.1521_1523del", "variant", "{transcript}"),
        ("{symbol} V600E", "variant", "{symbol}"),
        ("{symbol}:p.Val600Glu", "variant", "{symbol}"),
        ("NM_9999999.1:c.35delG", "variant", ""),
        ("201746_at", "probe", ""),
        ("1007_s_at", "probe", ""),
        ("ILMN_1779356", "probe", ""),
        ("A_23_P26810", "probe", ""),
        ("cg00000029", "probe", ""),
        ("Q99999", "uniprot_accession", ""),
        ("Q99999-2", "uniprot_isoform", ""),
        ("P53_HUMAN", "uniprot_entry_name", ""),
        ("URS000075C808_9606", "rnacentral", ""),
        ("{symbol} / {gene}", "holds_identifiers", "{symbol} {gene}"),
        ("{gene}_{symbol}", "holds_identifiers", "{gene} {symbol}"),
        ("the gene {symbol}", "holds_identifiers", "{symbol}"),
    ],
)
def test_a_pasted_text_is_told_by_its_form(
    client: TestClient, check_response: Callable[..., Any], held: dict[str, str], text: str, code: str, asks: str
) -> None:
    """The status stays IDTrack's, and every identifier offered is one that the graph answers."""
    asked = text.format(**held)
    answer = check_response(client.get(f"{P}/convert", params={"identifier": asked}), CONVERT)
    assert answer["status"] == "not_found"
    assert answer["form"] == {"code": code, "identifiers": asks.format(**held).split()}
    for identifier in answer["form"]["identifiers"]:
        own = client.get(f"{P}/convert", params={"identifier": identifier}).json()
        assert own["status"] != "not_found"


def test_a_variant_told_of_a_transcript_and_its_gene_offers_both(cut_idtrack: API, held: dict[str, str]) -> None:
    """As reports write it. IDTrack reads some such texts itself, where the databases of the graph write labels so."""
    told = f"{held['transcript']}({SYMBOL}):c.1521_1523delCTT (p.Phe508del)"
    form = form_of(cut_idtrack.graph, told, found=False)
    assert form == {"code": "variant", "identifiers": [held["transcript"], SYMBOL]}
    assert form_of(cut_idtrack.graph, told, found=True) is None


@pytest.mark.parametrize("text", ["no such name", "12", "XYZ-1", "-", "V600E", "Homo sapiens"])
def test_a_text_without_a_form_is_told_nothing(cut_idtrack: API, text: str) -> None:
    assert form_of(cut_idtrack.graph, text, found=False) is None


def test_an_identifier_that_was_found_needs_no_form(client: TestClient, held: dict[str, str]) -> None:
    """But for six digits as OMIM writes them, which are a gene's number at NCBI too."""
    for text in held.values():
        answer = client.get(f"{P}/convert", params={"identifier": text}).json()
        digits = len(text) == 6 and text.isdigit() and text[0] in "123456"
        assert (answer["form"] or {}).get("code") == ("omim_or_ncbi_number" if digits else None)


def test_the_older_id_of_a_copy_on_y_is_offered_as_it_is_written_now(cut_idtrack: API) -> None:
    graph = cut_idtrack.graph
    gene = next(n for n in sorted(graph.nodes) if graph.node_type(n) == "ensembl_gene" and "." in n)
    older = gene.replace("G0", "GR", 1)
    assert form_of(graph, older, found=False) == {"code": "y_copy", "identifiers": [f"{gene}_PAR_Y"]}
    assert cut_idtrack.convert(f"{gene}_PAR_Y").status != "not_found"


def test_a_gene_has_its_number_at_the_name_authority(client: TestClient, cut_idtrack: API) -> None:
    """The same as IDTrack's answer in the authority's database, and the number leads back to the gene's symbol."""
    graph = cut_idtrack.graph
    genes = [n for n in sorted(graph.nodes) if graph.node_type(n) == "ensembl_gene" and graph.is_active(n, LAST)]
    numbered = {gene: number for gene in genes if (number := authority_id(graph, gene, LAST))}
    assert numbered
    for gene, number in list(numbered.items())[:20]:
        answer = client.get(f"{P}/convert", params={"identifier": gene}).json()
        assert answer["authority_ids"] == {gene: number}
        form = form_of(graph, number["id"], found=False)
        if form is not None:
            assert form["code"] == "authority_number"
            assert answer["symbols"][gene].split(",")[0] in form["identifiers"]


def test_an_older_version_of_an_accession_is_told_with_the_current_one(client: TestClient, cut_idtrack: API) -> None:
    graph = cut_idtrack.graph
    versions = {
        text: max(int(version) for version, releases in found.items() if releases >> LAST & 1)
        for text in sorted(n for n in graph.nodes if graph.node_type(n) == "external" and n.startswith(("NM_", "XM_")))
        for found in [
            graph.accession_versions(text, "RefSeq_mRNA") or graph.accession_versions(text, "RefSeq_mRNA_predicted")
        ]
        if any(releases >> LAST & 1 for releases in found.values())
    }
    text, current = next((text, version) for text, version in versions.items() if version > 1)
    asked = client.get(f"{P}/convert", params={"identifier": f"{text}.{current - 1}"}).json()
    assert asked["current_version"] == f"{text}.{current}"
    for same in (text, f"{text}.{current}"):
        assert client.get(f"{P}/convert", params={"identifier": same}).json()["current_version"] is None
    assert current_version(graph, SYMBOL, SYMBOL, LAST) is None


@pytest.fixture(scope="module")
def synonyms(cut_idtrack: API) -> list[str]:
    """Names that the graph holds as synonyms alone: no entry of it is written so (IDTrack reads them all the same)."""
    graph = cut_idtrack.graph
    marked = [n for n in sorted(graph.nodes) if n.startswith(SYNONYM_PREFIX)]
    alone = [name for n in marked if (name := n.removeprefix(SYNONYM_PREFIX)) not in graph.nodes]
    found = [name for name in alone if cut_idtrack.convert(name).graph_id == name]
    assert len(found) > 20
    return found[:: max(1, len(found) // 100)]


def test_a_name_that_is_a_synonym_alone_is_answered_wherever_it_is_asked(
    client: TestClient, synonyms: list[str]
) -> None:
    """By itself, in a list, a dating and a join, and beside the copies that tools write of a repeated name: with a
    number after a point (as the version of an accession has), a hyphen or an underscore."""
    copies = {name: [f"{name}.1", f"{name}-1", f"{name}_1"] for name in synonyms}
    for name in synonyms:
        for text in (name, *copies[name]):
            assert client.get(f"{P}/convert", params={"identifier": text, "explain": "true"}).status_code == 200, text
            assert client.get(f"{P}/genes-named", params={"name": text}).status_code == 200, text
            assert client.get(f"{P}/names-near", params={"name": text}).status_code == 200, text
    listed = [text for name in synonyms for text in (name, *copies[name])]
    for body in ({"explain": True}, {"from_release": "infer"}, {"evidence": False}):
        listing = client.post(f"{P}/convert/batch", json={"identifiers": listed, **body})
        assert listing.status_code == 200, listing.text[:300]
    results = client.post(f"{P}/convert/batch", json={"identifiers": listed}).json()["results"]
    copied = {result["query_id"] for result in results if (result["match"] or "").startswith("copy:")}
    assert all(result["current_version"] is None for result in results)
    assert len(copied & {f"{name}.1" for name in synonyms}) > len(synonyms) / 2
    dated = client.post(f"{P}/dating", json={"identifiers": listed, "each_identifier": True})
    assert dated.status_code == 200, dated.text[:300]
    joined = client.post(f"{P}/join", json={"a": listed, "b": synonyms, "each_identifier": True})
    assert joined.status_code == 200, joined.text[:300]


def test_every_form_has_words() -> None:
    assert all(meaning.endswith(".") for meaning in TEXT_FORMS.values())


def test_a_databases_entries_are_counted_as_gene_by_gene(cut_idtrack: API) -> None:
    """Counted from a database's links all at once, a gene has the entries that it has when it is asked by itself."""
    graph = cut_idtrack.graph
    links = served(graph)
    databases = sorted({name for connection in links.store.connections for name in connection.databases})
    genes = [node for node in graph.nodes if graph.node_type(node) == "ensembl_gene"]
    told = {}
    for release in (min(graph.releases), 75, 76, max(graph.releases)):
        active = [gene for gene in genes if release in graph.active_releases(gene)]
        for database in databases:
            counts = [len(entries_of(graph, gene, database, release)) for gene in active]
            held = [count for count in counts if count][:200]
            one = bool(held) and held.count(1) >= 0.9 * len(held)
            told[database, release] = one
            assert gives_one_entry(graph, links, database, release) == one, (database, release)
    assert set(told.values()) == {True, False}
