"""The notes on the real human graph: a documented class of wrong answers carries its note, whose code names the
section of IDTrack's limitations that describes it (skipped without the graph)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest
from idtrack.api import API

from idtrack_web_api import limitations
from tests.answers import ties_without_ids
from tests.conftest import real_graph_of, real_graphs_folder
from tests.test_real_served import client_of

if TYPE_CHECKING:
    from collections.abc import Iterator

    from fastapi.testclient import TestClient

P = "/api/v1"
pytestmark = pytest.mark.real


@pytest.fixture(scope="module")
def human(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    yield from client_of("homo_sapiens", tmp_path_factory)


def noted(client: TestClient, **params: str | int) -> tuple[dict[str, Any], dict[str, list[str]]]:
    """Return a conversion of the human graph and, for each code of its notes, the sections the vocabulary names."""
    result = client.get(f"{P}/organisms/homo_sapiens/convert", params=params).json()
    terms = {t["code"]: t["limitations"] for t in client.get(f"{P}/vocabulary").json()["notes"]}
    return result, {n["code"]: terms[n["code"]] for n in result["notes"]}


def section(anchor: str) -> str:
    return limitations.url(anchor)


def test_a_number_answered_by_copies_off_the_reference_says_so(human: TestClient) -> None:
    """`1898` is held last as a Havana number of release 52, and every gene it answers lies on a haplotype of the MHC
    region: the answer is a tie whose notes say both, with or without the path, in a batch too; each code names its
    section."""
    alone, codes = noted(human, identifier="1898")
    assert alone["status"] == "tie"
    assert section("copies-on-patches-and-alternative-loci") in codes["outside_reference"]
    assert section("numbers-that-several-numbering-schemes-share") in codes["bare_number"]
    explained = human.get(f"{P}/organisms/homo_sapiens/convert", params={"identifier": "1898", "explain": "true"})
    assert explained.json()["notes"] == alone["notes"]
    batch = human.post(f"{P}/organisms/homo_sapiens/convert/batch", json={"identifiers": ["1898", "TP53"]}).json()
    assert batch["results"][0]["notes"] == alone["notes"]
    assert [n for n in batch["results"][1]["notes"] if n["tone"] == "warning"] == []


def test_the_end_of_a_databases_synonyms_is_told_from_that_of_one(human: TestClient) -> None:
    """Ensembl carries HGNC's synonyms to this day, and NCBI's and UniProt's only up to release 87: HEPTP, which NCBI
    lists for PTPRA still, ends in the data where all of NCBI's do."""
    until = human.get(f"{P}/organisms/homo_sapiens").json()["synonyms_until"]
    assert until == {"NCBI gene (formerly Entrezgene)": 87, "UniProtKB Gene Name": 87}
    had = human.get(f"{P}/organisms/homo_sapiens/genes-named", params={"name": "HEPTP"}).json()["had_by"]["genes"]
    ends = {
        by["releases"][-1][1]
        for one in had
        for by in one["given_by"]
        if (by["database"], by["kind"]) == ("NCBI gene (formerly Entrezgene)", "synonym")
    }
    assert ends == {87}


@pytest.mark.parametrize("release", [None, 48, 93])
def test_the_copy_on_y_of_the_gene_of_a_name_is_told_as_one(human: TestClient, release: int | None) -> None:
    """IL9R lies in a region that X and Y share: its copy on Y has the symbol too, whatever release is read."""
    answer = human.post(
        f"{P}/organisms/homo_sapiens/convert/batch", json={"identifiers": ["IL9R"], "from_release": release}
    ).json()["results"][0]
    [gene], [copy] = answer["answer_genes"], answer["y_copies"]
    assert sorted(answer["symbol_of"]) == sorted([gene, copy])
    assert answer["certainty"] == {"code": "settled", "because": [], "rivals": []}


def test_another_gene_that_may_be_meant_is_said(human: TestClient) -> None:
    """HLA-DRB3 read at 70 in HGNC symbols is answered through UniProt's gene names alone while HGNC gives the name
    elsewhere; the retired MIR21 gene id is answered by the gene that holds its transcript, which Ensembl's gene record
    does not state."""
    _, hla = noted(human, identifier="HLA-DRB3", from_release=70, to_release=70, to_database="HGNC Symbol")
    assert section("a-name-that-another-source-gives-another-gene") in hla["name_elsewhere"]
    retired, codes = noted(human, identifier="ENSG00000199004", from_release=84)
    assert retired["route"] == "transcript_record"
    assert section("a-retired-gene-whose-accession-another-gene-holds-today") in codes["transcript_record"]


def test_a_shared_identifier_and_an_unmapped_assembly_are_said(human: TestClient) -> None:
    """ENSG00000212867 read at 48 is answered through shared identifiers across NCBI36 and GRCh37, which Ensembl's
    mapping of places does not cover: the warning names the section of answers only a bridge reaches, and the fact of
    the assembly change names the section on places across it."""
    result, codes = noted(human, identifier="ENSG00000212867", from_release=48)
    assert result["route"] == "inferred"
    assert section("answers-that-only-a-bridge-reaches") in codes["shared_identifier"]
    assert section("places-across-an-assembly-change") in codes["history_places_unknown"]


def test_the_genes_of_a_name_without_an_rfam_id_are_idtracks_tie(human: TestClient) -> None:
    """ADORA3 named two genes within releases 80 to 81, and neither has an RFAM ID: the API answers IDTrack's tie, and
    says beside it that its targets are no RFAM IDs."""
    own = API.load(str(real_graph_of(real_graphs_folder(), "homo_sapiens")))
    ties_without_ids(human, own, "homo_sapiens", "ADORA3", (80, 81), "RFAM")
