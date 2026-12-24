"""The API's answer to a conversion, made from IDTrack's own result: ``to_dict()`` and the fields the API adds."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from idtrack.releases import ReleaseRange
from idtrack.report import authority_symbol

from idtrack_web_api.certainty import Numbered, at_the_date, certainty_of
from idtrack_web_api.forms import (
    authority_id,
    current_version,
    form_of,
    gives_one_entry,
    is_as_of_omim,
    is_other_entry,
    served,
)
from idtrack_web_api.had_by import had_by, matches_of, other_meanings
from idtrack_web_api.lives import lives_of_answer, symbols_read
from idtrack_web_api.names import display_name, everywhere, genes_of_part, symbol_of

if TYPE_CHECKING:
    from collections.abc import Iterable

    from fastapi.testclient import TestClient
    from idtrack.api import API
    from idtrack.results import NameMatch


def as_answered(api: API, result: Any, *, list_releases: ReleaseRange | None = None, **asked: Any) -> dict[str, Any]:
    """Return a result as the API answers it, where the identifier is of no other organism.

    Args:
        api: IDTrack over the graph.
        result: IDTrack's ``ConversionResult``.
        list_releases: The releases that its list fits, where they are known.
        asked: The arguments of ``API.convert`` it was made with, but for its defaults.

    Returns:
        dict[str, Any]: ``to_dict()``, ``answers_requested_database``, each candidate with the symbol of its gene at the
        target release (IDTrack's table's column ``symbol``), ``symbols`` of every gene it names, ``display_names`` of
        those without one and ``symbol_of`` (``tests/test_symbols.py`` holds them), an explained path with the lives of
        its genes (``tests/test_lives.py`` holds those to the graph), ``had_by``, ``other_meanings`` and
        ``symbols_read`` (``tests/test_had_by.py``), ``form``, ``current_version`` and ``authority_ids``
        (``tests/test_forms.py``), ``y_copies``, ``certainty`` (``tests/test_certainty.py``) and
        ``other_organism``.
    """
    data: dict[str, Any] = result.to_dict()
    # The targets are IDs of `final_database`; without a candidate there is none.
    database = (asked.get("to_database") or "ensembl_gene").casefold()
    data["answers_requested_database"] = bool(result.answer_genes) and result.final_database.casefold() == database
    graph, to = api.graph, result.to_release
    data["had_by"] = had_by(
        graph, matches_of(graph, result), lambda gene: list(api.convert(gene, to_release=to).answer_genes)
    )
    data["other_meanings"] = other_meanings(
        data["had_by"], result.answer_genes, [graph.base_id(gene) for gene in result.answer_read]
    )
    data["symbols_read"] = symbols_read(graph, result, lambda name: symbol_of(graph, name, to))
    data["symbol_of"] = [] if result.graph_id is None else symbol_of(graph, result.graph_id, to)
    data["form"] = form_of(graph, result.query_id, found=result.status != "not_found")
    data["current_version"] = current_version(graph, result.query_id, result.graph_id, to)
    apart = set(result.alternative_locus_genes)
    # A gene set apart that has a symbol of its own, which the answer has not, is another gene and no copy.
    called = {gene: authority_symbol(everywhere(api), gene, to) for gene in (*result.answer_genes, *apart)}
    answers = {called[gene] for gene in result.answer_genes}
    known = {*result.answer_genes, *apart, *data["symbol_of"]}
    known |= {gene for bearer in data["had_by"]["genes"] for gene in bearer["genes"]}
    known |= {gene for one in data["symbols_read"] for gene in one["symbol_of"]}
    data["y_copies"] = sorted(graph.y_copies(known, to) - set(result.answer_genes))
    copies = {gene for gene in apart if called[gene] in {None, "", *answers}} | graph.y_copies(known, to)
    # A gene ID that leads nowhere from the release given can lead somewhere from its last one.
    lost = result.read_at_given is not None and not result.answer_genes and asked.get("inference", True)
    gene_id = re.fullmatch(r"(ENS[A-Z]*G\d{11})(\.\d+)?", result.graph_id or "") if lost else None

    def is_other(answer: Any) -> bool:
        return is_other_entry(graph, answer, lambda database: gives_one_entry(graph, served(graph), database, to))

    # NCBI's number in a name that NCBI made of it is asked by itself.
    name = re.fullmatch(r"LOC(\d+)", result.graph_id or "")
    by_number = name and api.convert(
        name[1], to_release=to, from_database="EntrezGene", inference=asked.get("inference", True)
    )
    sure = certainty_of(
        result,
        data["had_by"],
        data["symbols_read"],
        data["symbol_of"],
        part_of=genes_of_part(graph, result.graph_id, to),
        copies=copies,
        from_its_last=api.convert(gene_id[1], to_release=to).answer_genes if gene_id else (),
        other_entry=is_other(result),
        other_number=asked.get("from_database") is None and is_as_of_omim(result.query_id),
        number=Numbered(
            list(by_number.answer_genes),
            {*by_number.alternative_locus_genes, *graph.y_copies(by_number.answer_genes, to)},
            is_other(by_number),
            by_number.read_at.last == to,
        )
        if by_number and by_number.read_at
        else None,
    )
    data["certainty"] = at_the_date(sure, result, data["other_meanings"], list_releases, copies)
    genes = {*(data["record_answer"] or []), *data["no_target_genes"], *apart}
    genes |= {candidate["gene"] for candidate in data["candidates"]}
    genes |= {rival["gene"] for rival in (data["certainty"] or {"rivals": []})["rivals"]}
    genes |= {gene for reading in data["other_readings"] for gene in reading["genes"]}
    genes |= {gene for bearer in data["had_by"]["genes"] for gene in bearer["genes"]}
    genes |= {gene for read in data["symbols_read"] for gene in read["symbol_of"]}
    numbers = {gene: authority_id(graph, gene, to) for gene in result.answer_genes}
    symbols = {gene: authority_symbol(everywhere(api), gene, result.to_release) for gene in genes}
    for candidate in data["candidates"]:
        candidate["symbol"] = symbols[candidate["gene"]] or None
    for rival in (data["certainty"] or {"rivals": []})["rivals"]:
        rival["symbol"] = symbols[rival["gene"]] or None
    data["symbols"] = {gene: symbol for gene, symbol in symbols.items() if symbol}
    shown = {gene: display_name(api.graph, gene, result.to_release) for gene, symbol in symbols.items() if not symbol}
    data["display_names"] = {gene: name for gene, name in shown.items() if name}
    data["authority_ids"] = {gene: number for gene, number in numbers.items() if number}
    if data["path"]:
        data["path"]["lives"] = lives_of_answer(api.graph, data)
    data["not_added"] = []
    data["other_organism"] = None
    return data


def all_as_answered(api: API, results: Iterable[Any], **asked: Any) -> list[dict[str, Any]]:
    """Return results as :py:func:`as_answered` does, in order."""
    return [as_answered(api, result, **asked) for result in results]


def holds(matches: Iterable[dict[str, Any]], own: Iterable[NameMatch]) -> bool:
    """Return whether the matches of a name or of a gene hold all of IDTrack's own, each at its releases or more.

    The API adds the links through a gene's transcripts and proteins, which IDTrack reads an identifier by and does not
    list (``tests/test_had_by.py`` holds those to its reading).
    """

    def link(match: dict[str, Any]) -> tuple[Any, ...]:
        return (match["name"], match["gene"], match["database"], match["synonym"])

    told = {link(match): set(match["releases"]) for match in matches}
    return all(told.get(link(match.to_dict()), set()) >= set(match.releases) for match in own)


def ties_without_ids(
    client: TestClient, api: API, organism: str, name: str, within: tuple[int, int], database: str
) -> None:
    """Hold the API to IDTrack's own answer, field by field, for a tie whose genes have no ID in the database asked.

    Args:
        client: The API over the graph.
        api: IDTrack over the same graph.
        organism: The graph's organism.
        name: An identifier that is several genes over the releases, none with an ID in the database.
        within: The first and the last release it is read at.
        database: The database asked.
    """
    base = f"/api/v1/organisms/{organism}/convert"
    where = {"from_release": "-".join(map(str, within)), "to_database": database}
    own = api.convert(name, from_release=ReleaseRange(*within), to_database=database)
    assert (own.status, own.tie, own.no_target, own.final_database) == ("tie", True, False, "ensembl_gene")
    one = client.get(base, params={"identifier": name, **where}).json()
    assert {key: one[key] for key in own.to_dict() if key != "candidates"} == {
        key: value for key, value in own.to_dict().items() if key != "candidates"
    }
    assert one == as_answered(api, own, to_database=database)
    assert one["answers_requested_database"] is False
    many = client.post(f"{base}/batch", json={"identifiers": [name], **where}).json()
    assert many["results"] == [one]
    table = client.post(f"{base}/batch", params={"format": "tsv"}, json={"identifiers": [name], **where}).text
    header, row = (line.split("\t") for line in table.splitlines()[-2:])
    cells = dict(zip(header, row, strict=True))
    # The row is IDTrack's too, with the genes in the place of the IDs; the API's column says so.
    assert (cells["status"], cells["target"]) == ("tie", ";".join(sorted(own.answer_genes)))
    assert cells["answers_requested_database"] == "false"
    # Where the genes themselves are asked, the same tie answers in the database asked.
    for genes in ({}, {"to_database": "Ensembl_Gene"}):
        asked = client.get(base, params={"identifier": name, "from_release": where["from_release"], **genes}).json()
        assert (asked["status"], asked["answers_requested_database"]) == ("tie", True)
