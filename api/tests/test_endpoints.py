"""Every endpoint against its schema, and every answer equal to what idtrack itself returns for the same call."""

from __future__ import annotations

import csv
import io
import json
import math
from typing import TYPE_CHECKING, Any, cast

import pandas as pd  # type: ignore[import-untyped]
import pytest
from idtrack import releases, results
from idtrack.ids import public_name
from idtrack.output import read_tsv

from idtrack_web_api.adapter import FORMAT_VERSION, NUMBERED_SUFFIX, STANDARD_COLUMNS, TABLE_COLUMNS
from idtrack_web_api.graphs import package_version
from idtrack_web_api.names import synonyms_until
from tests.answers import all_as_answered, as_answered, holds, ties_without_ids

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path

    from fastapi.testclient import TestClient
    from idtrack.api import API

    from idtrack_web_api.graphs import Registry

P = "/api/v1"


def sample_identifiers(api: API, count: int) -> list[str]:
    """Return a spread of the graph's identifiers (every kind: genes with and without version, transcripts, external
    ids, synonyms), every k-th of the sorted names, as idtrack's results name them (``idtrack.ids.public_name``:
    a synonym without the graph's prefix), without the graph's own markers of birth and retirement."""
    names = sorted({public_name(n) for n in api.graph.nodes if not n.endswith((".Void", ".Retired"))})
    step = max(1, len(names) // count)
    return names[::step][:count]


def floats_of(data: Any) -> list[float]:
    """Return every float inside a JSON value."""
    if isinstance(data, float):
        return [data]
    if isinstance(data, dict):
        return [f for v in data.values() for f in floats_of(v)]
    if isinstance(data, list):
        return [f for v in data for f in floats_of(v)]
    return []


def same_json(web: bytes, reference: Any) -> None:
    """The bytes the api sent read back to exactly the data expected, and every float with the same bits."""
    data = json.loads(web)
    assert data == reference
    assert [f.hex() for f in floats_of(data)] == [f.hex() for f in floats_of(reference)]
    assert all(math.isfinite(f) for f in floats_of(data))


@pytest.mark.parametrize("commit", [None, "0123456789abcdef0123456789abcdef01234567-dirty"])
def test_health(make_client: Callable[..., TestClient], check_response: Callable[..., Any], commit: str | None) -> None:
    """The server is up, and which build it is: the commit it was built from, or that this is not known."""
    from idtrack_web_api import __version__

    client = make_client(rate_per_minute=0, commit=commit)
    response = client.get(f"{P}/health")
    assert response.status_code == 200
    assert check_response(response, f"{P}/health") == {
        "status": "ok",
        "organisms": ["sus_scrofa"],
        "version": __version__,
        "commit": commit,
    }
    version = check_response(client.get(f"{P}/version"), f"{P}/version")
    assert (version["api_version"], version["commit"]) == (__version__, commit)


def test_version(client: TestClient, check_response: Callable[..., Any], cut_registry: Registry) -> None:
    import idtrack

    response = client.get(f"{P}/version")
    data = check_response(response, f"{P}/version")
    assert data["idtrack_version"] == idtrack.__version__
    [graph] = data["graphs"]
    loaded = cut_registry.graphs["sus_scrofa"]
    assert graph["file"] == loaded.entry.file.model_dump(mode="json")
    assert graph["content_digest"] == loaded.graph.identity().content_digest
    assert data["manifest"]["key"] == f"idtrack/{FORMAT_VERSION}/manifest.json"
    assert data["manifest_from_cache"] is False
    assert data["graph_format_version"] == FORMAT_VERSION == graph["format_version"]


def test_version_lists_idtracks_catalogue_and_what_this_server_serves(
    make_client: Callable[..., TestClient], check_response: Callable[..., Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """`catalogue` is every graph of IDTrack's catalogue this IDTrack reads, each said served or not."""
    from types import SimpleNamespace

    from idtrack import catalogue

    data = check_response(make_client(rate_per_minute=0).get(f"{P}/version"), f"{P}/version")
    readable = sorted((e.organism, e.snapshot_release) for e in catalogue.catalogue().readable())
    assert [(e["organism"], e["snapshot_release"]) for e in data["catalogue"]] == readable

    listed = (
        SimpleNamespace(organism="sus_scrofa", snapshot_release=116),
        SimpleNamespace(organism="danio_rerio", snapshot_release=116),
    )
    monkeypatch.setattr(catalogue, "catalogue", lambda: SimpleNamespace(readable=lambda: listed))
    data = check_response(make_client(rate_per_minute=0).get(f"{P}/version"), f"{P}/version")
    assert data["catalogue"] == [
        {"organism": "danio_rerio", "snapshot_release": 116, "served": False},
        {"organism": "sus_scrofa", "snapshot_release": 116, "served": True},
    ]


def test_version_offers_each_graph_for_download_where_the_setting_says(
    make_client: Callable[..., TestClient], check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    """No download without `IDTRACK_WEB_GRAPHS_URL`; with it, the folder joined with IDTrack's name of the file."""
    from idtrack.api import API

    unset = check_response(make_client(rate_per_minute=0).get(f"{P}/version"), f"{P}/version")
    assert [g["download"] for g in unset["graphs"]] == [None]
    folder = "https://example.org/graphs/v0/"
    data = check_response(make_client(rate_per_minute=0, graphs_url=folder).get(f"{P}/version"), f"{P}/version")
    described = cut_idtrack.describe()
    path = API.graph_path(described.organism, described.snapshot_release, "folder", first_release=described.releases[0])
    [graph] = data["graphs"]
    assert (
        graph["download"]
        == folder + path.rsplit("/", 1)[-1]
        == folder + "graph_sus_scrofa_assembly111_min56_max116.npz"
    )


def test_releases_are_idtracks_dates(client: TestClient, check_response: Callable[..., Any]) -> None:
    """`/releases` is IDTrack's `release_dates()` and `provenance()` passed on, served from memory with an ETag."""
    response = client.get(f"{P}/releases")
    data = check_response(response, f"{P}/releases")
    assert data == {
        "releases": [date.to_dict() for date in releases.release_dates().values()],
        "table": releases.provenance(),
    }
    assert data["releases"] and all(set(d["sources"]) <= set(releases.RELEASE_DATE_SOURCES) for d in data["releases"])
    tag = response.headers["etag"]
    assert client.get(f"{P}/releases", headers={"if-none-match": tag}).status_code == 304
    assert client.get(P).json()["releases"] == f"{P}/releases"


def test_vocabulary_is_idtracks_own_tables(client: TestClient, check_response: Callable[..., Any]) -> None:
    """Every table of IDTrack's codes is served from IDTrack, each entry with IDTrack's text, a title and its source;
    the API's own tables, and its own columns, are marked as the API's."""
    from idtrack_web_api.cautions import limitations_of
    from idtrack_web_api.errors import CODES, RETRY, RETRYABLE, TITLES, retry_words
    from idtrack_web_api.schemas import attribute_docs, plain_text
    from idtrack_web_api.vocabulary import WRITTEN_TITLES

    data = check_response(client.get(f"{P}/vocabulary"), f"{P}/vocabulary")

    def term(code: str, meaning: str, title: str | None = None) -> dict[str, Any]:
        return {
            "code": code,
            "meaning": plain_text(meaning),
            "title": code.replace("_", " ") if title is None else title,
            "source": "idtrack",
        }

    assert data["statuses"] == [
        term(k, v) | {"answers_requested_database": k in {"converted", "tie"}} for k, v in results.STATUSES.items()
    ]
    tables = {
        "routes": results.ROUTES,
        "changes": results.CHANGES,
        "decided_by": results.DECIDED_BY,
        "agreements": results.AGREEMENTS,
        "origins": results.ORIGINS,
        "assembly_relations": results.ASSEMBLY_RELATIONS,
        "statements": results.STATEMENTS,
        "place_classes": results.PLACE_CLASSES,
        "note_tones": results.NOTE_TONES,
        "step_kinds": results.STEP_KINDS,
        "match_steps": results.MATCH_STEPS,
        "match_prefixes": results.MATCH_PREFIXES,
        "reading_reasons": results.READING_REASONS,
        "place_relations": results.PLACE_RELATIONS,
        "join_methods": results.JOIN_METHODS,
        "list_kinds": results.LIST_KINDS,
        "release_date_sources": releases.RELEASE_DATE_SOURCES,
    }
    for key, table in tables.items():
        titles = WRITTEN_TITLES.get(key, {})
        assert data[key] == [term(k, v, titles.get(k)) for k, v in dict(table).items()], key
    columns = data["standard_columns"]
    assert [c for c in columns if c["source"] == "idtrack"] == [term(k, v) for k, v in results.STANDARD_COLUMNS.items()]
    assert [t["code"] for t in data["step_reasons"]] == list(results.STEP_REASONS)
    assert all(t["meaning"] == plain_text(results.STEP_REASONS[t["code"]]) for t in data["step_reasons"])
    assert data["report_classes"] == {
        report: [term(k, v) for k, v in dict(results.REPORT_CLASSES[report]).items()]
        for report in ("join", "crosswalk")
    }
    assert data["shared_identifier_rules"] == [
        term(k, v, WRITTEN_TITLES["shared_identifier_rules"].get(k))
        | {"taken": k in results.SHARED_IDENTIFIER_RULES_TAKEN}
        for k, v in results.SHARED_IDENTIFIER_RULES.items()
    ]
    assert [t["code"] for t in data["evidence_kinds"]] == list(results.EVIDENCE_KINDS)
    for entry in data["evidence_kinds"]:
        kind = results.EVIDENCE_KINDS[entry["code"]]
        assert (entry["statement"], entry["origin"], entry["route"], entry["step"]) == (
            kind.statement, kind.origin, kind.route, kind.step,
        )  # fmt: skip
        assert entry["meaning"] == plain_text(kind.meaning)
    # The notes: IDTrack's codes, tones and meanings in its order, which explain a status, and the limitations each
    # falls under (the API's table).
    assert [t["code"] for t in data["notes"]] == list(results.NOTE_CODES)
    for entry in data["notes"]:
        note = results.NOTE_CODES[entry["code"]]
        assert (entry["tone"], entry["meaning"], entry["source"]) == (note.tone, plain_text(note.meaning), "idtrack")
        assert entry["explains_status"] == (entry["code"] in results.STATUS_NOTE_CODES)
        assert entry["limitations"] == limitations_of(entry["code"])
        assert entry["title"]
    candidate = attribute_docs(results.Candidate)
    assert data["candidate_fields"] == [term(k, v) for k, v in candidate.items()]
    assert data["errors"] == [
        {
            "code": k,
            "status": s,
            "title": TITLES[k],
            "meaning": m,
            "retryable": k in RETRYABLE,
            "retry_after": k in RETRY and RETRY[k][0],
            "retry": retry_words(k),
            "source": "idtrack-web",
        }
        for k, (s, m) in CODES.items()
    ]
    # The api's own tables: the kinds of database, what an identifier is to its gene, and the allowances a 429 names.
    assert [t["code"] for t in data["database_kinds"]] == ["ensembl", "accession", "label"]
    assert [t["code"] for t in data["allowances"]] == ["searches", "reads", "search_seconds", "concurrent_searches"]
    kinds = ["name", "gene_id", "transcript_id", "protein_id", "synonym", "identifier"]
    assert [t["code"] for t in data["identifier_kinds"]] == kinds
    own = ("database_kinds", "identifier_kinds", "allowances")
    assert all(t["source"] == "idtrack-web" for key in own for t in data[key])
    assert {"criteria", "source_modes", "cautions", "reasons", "bridge_rules"}.isdisjoint(data)


def test_limits_are_the_settings(make_client: Callable[..., TestClient], check_response: Callable[..., Any]) -> None:
    client = make_client(rate_per_minute=0, batch_max=7, identifier_max_length=99, request_seconds=12.5)
    data = check_response(client.get(f"{P}/limits"), f"{P}/limits")
    assert data["batch_max"] == 7
    assert data["identifier_max_length"] == 99
    assert data["request_seconds"] == 12.5
    assert data["rate_per_minute"] == 0
    assert (data["dating_max"], data["join_max"], data["join_readings_max"]) == (10_000, 1000, 3000)
    assert set(data) == {
        "batch_max",
        "dating_max",
        "join_max",
        "join_readings_max",
        "identifier_max_length",
        "body_max_bytes",
        "list_body_max_bytes",
        "uri_max_bytes",
        "response_max_bytes",
        "request_seconds",
        "queue_seconds",
        "search_seconds",
        "search_states",
        "rate_per_minute",
        "rate_burst",
        "read_share",
        "network_share",
        "rate_search_seconds",
        "rate_search_burst_seconds",
        "queue_max",
        "head_seconds",
        "body_seconds",
        "answer_cache_bytes",
        "allowances_enforced",
        "allowance_fields",
        "rate_concurrent_searches",
        "send_seconds",
        "send_min_bytes_per_second",
        "sending_max_bytes",
    }
    assert data["allowances_enforced"] is False  # rate_per_minute 0 turns every allowance off
    # The allowances are named by the api (the page marks them as not applied here), each a field of this answer; the
    # bounds of the server as a whole (the send's deadlines, the queue, the sizes) are not among them.
    assert data["allowance_fields"] == [
        "rate_per_minute",
        "rate_burst",
        "read_share",
        "network_share",
        "rate_search_seconds",
        "rate_search_burst_seconds",
        "rate_concurrent_searches",
    ]
    assert set(data["allowance_fields"]) <= set(data)
    too_many = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": ["A"] * 8})
    assert too_many.status_code == 413
    assert "at most 7" in too_many.json()["error"]["message"]


def test_organisms(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    data = check_response(client.get(f"{P}/organisms"), f"{P}/organisms")
    # IDTrack's description, its build's version given as `/version` gives it (a version, or null beside the note).
    described = cut_idtrack.describe().to_dict()
    described |= package_version(described["package_version"])
    described |= {"synonyms_until": synonyms_until(cut_idtrack.graph)}
    assert data == {"organisms": [described], "names": [{"organism": "sus_scrofa", "aliases": ["pig"]}]}
    for name in ("sus_scrofa", "pig", "Sus scrofa"):
        response = client.get(f"{P}/organisms/{name}")
        assert check_response(response, f"{P}/organisms/{{organism}}") == described


def test_final_databases(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    path = f"{P}/organisms/{{organism}}/final-databases"
    for release in (None, 56, 66, 67, 89, 90, 116):
        query = "" if release is None else f"?to_release={release}"
        data = check_response(client.get(f"{P}/organisms/pig/final-databases{query}"), path)
        assert data == {
            "organism": "sus_scrofa",
            "to_release": 116 if release is None else release,
            "final_databases": cut_idtrack.final_databases(release),
        }


def test_databases_matrix_is_idtracks_own_calls(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    path = f"{P}/organisms/{{organism}}/databases"
    data = check_response(client.get(f"{P}/organisms/pig/databases"), path)
    releases = cut_idtrack.describe().releases
    assert data["organism"] == "sus_scrofa"
    assert data["releases"] == list(releases)
    for release in releases:
        row = sorted(d["name"] for d in data["databases"] if release in d["releases"])
        assert row == sorted(cut_idtrack.final_databases(release)), release
    names = [d["name"] for d in data["databases"]]
    assert names == sorted({d for r in releases for d in cut_idtrack.final_databases(r)})
    forms = cut_idtrack.database_forms()
    assert all(d["form"] == forms.get(d["name"]) for d in data["databases"])
    assert {d["name"] for d in data["databases"] if d["form"] is None} == {"ensembl_gene", "base_ensembl_gene"}
    assert data["by_assembly"] == cut_idtrack.databases_by_assembly()
    # The same answer by any name of the organism; an unknown organism is refused.
    assert client.get(f"{P}/organisms/sus_scrofa/databases").json() == data
    response = client.get(f"{P}/organisms/cow/databases")
    assert response.status_code == 404
    assert check_response(response, path)["error"]["code"] == "unknown_organism"


@pytest.mark.parametrize("explain", [False, True])
def test_convert_equals_idtrack(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API, *, explain: bool
) -> None:
    path = f"{P}/organisms/{{organism}}/convert"
    identifiers = sample_identifiers(cut_idtrack, 120)
    statuses = set()
    for identifier in identifiers:
        response = client.get(
            f"{P}/organisms/sus_scrofa/convert", params={"identifier": identifier, "explain": str(explain).lower()}
        )
        check_response(response, path)
        reference = as_answered(cut_idtrack, cut_idtrack.convert(identifier, explain=explain))
        same_json(response.content, reference)
        statuses.add(reference["status"])
    # The sample reaches more than one kind of outcome.
    assert {"converted", "not_found"} <= statuses or len(statuses) >= 2


@pytest.mark.parametrize(
    ("arguments", "params"),
    [
        ({"to_release": 80}, {"to_release": "80"}),
        ({"from_release": 70, "to_release": 116}, {"from_release": "70", "to_release": "116"}),
        ({"from_release": "74-75"}, {"from_release": "74-75"}),
        ({"to_database": "HGNC Symbol"}, {"to_database": "HGNC Symbol"}),
        ({"to_database": "hgnc symbol"}, {"to_database": "hgnc symbol"}),
        (
            {"to_database": "RefSeq_peptide", "to_release": 100},
            {"to_database": "RefSeq_peptide", "to_release": "100"},
        ),
        (
            {"to_database": "base_ensembl_gene", "to_release": 60},
            {"to_database": "base_ensembl_gene", "to_release": "60"},
        ),
        ({"inference": False}, {"inference": "false"}),
        ({"from_database": "EntrezGene"}, {"from_database": "EntrezGene"}),
    ],
)
def test_convert_arguments_equal_idtrack(
    client: TestClient,
    check_response: Callable[..., Any],
    cut_idtrack: API,
    arguments: dict[str, Any],
    params: dict[str, str],
) -> None:
    for identifier in sample_identifiers(cut_idtrack, 40):
        response = client.get(
            f"{P}/organisms/sus_scrofa/convert", params={"identifier": identifier, "explain": "true", **params}
        )
        check_response(response, f"{P}/organisms/{{organism}}/convert")
        keywords = arguments | (
            {"from_release": releases.ReleaseRange.parse(arguments["from_release"])}
            if str(arguments.get("from_release", "")).count("-") == 1
            else {}
        )
        same_json(
            response.content,
            as_answered(cut_idtrack, cut_idtrack.convert(identifier, explain=True, **keywords), **keywords),
        )


def test_convert_keeps_the_identifier_as_given(client: TestClient, cut_idtrack: API) -> None:
    identifier = "  " + sample_identifiers(cut_idtrack, 10)[3] + " "
    response = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier})
    assert response.status_code == 200
    same_json(response.content, as_answered(cut_idtrack, cut_idtrack.convert(identifier)))
    assert response.json()["query_id"] == identifier


def test_batch_equals_idtrack(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    identifiers = sample_identifiers(cut_idtrack, 150)
    identifiers += identifiers[:7]  # repeated identifiers keep their places
    identifiers += ["NOT_AN_IDENTIFIER_OF_THIS_GRAPH", " " + identifiers[0]]
    choices: list[dict[str, Any]] = [{}, {"to_release": 90, "to_database": "EntrezGene", "explain": True}]
    for arguments in choices:
        response = client.post(
            f"{P}/organisms/sus_scrofa/convert/batch", json={"identifiers": identifiers, **arguments}
        )
        data = check_response(response, f"{P}/organisms/{{organism}}/convert/batch", "post")
        reference = all_as_answered(cut_idtrack, cut_idtrack.convert_many(identifiers, **arguments), **arguments)
        assert data["count"] == len(identifiers)
        same_json(json.dumps(data["results"]).encode(), reference)
        read = {
            "from_release": None,
            "to_release": None,
            "to_database": None,
            "from_database": None,
            "explain": False,
            "inference": True,
            "evidence": True,
            "read_copies": True,
            "list_releases": None,
        } | arguments
        same_json(
            response.content,
            {
                "organism": "sus_scrofa",
                "arguments": read,
                "dating": None,
                "read_at": None,
                "reading": None,
                "count": len(identifiers),
                "results": reference,
            },
        )


def test_batch_with_copies_equals_idtrack(
    client: TestClient, check_response: Callable[..., Any], cut_idtrack: API
) -> None:
    """Items that extend another item by a numbered suffix are answered as idtrack's one call over the batch answers
    them (as copies where idtrack judges them so), wherever they stand in the batch."""
    nodes = set(cut_idtrack.graph.nodes)
    genes = [
        g
        for g in sample_identifiers(cut_idtrack, 400)
        if g in nodes and cut_idtrack.graph.node_type(g) == "ensembl_gene"
    ]
    names = sorted({m.name for gene in genes for m in cut_idtrack.names_of(gene)})[:20]
    assert names
    identifiers = [f"{n}-1" for n in names[:10]] + names + [f"{n}.2" for n in names[5:15]] + [f"{names[0]}-1-1"]
    identifiers += ["ENSSSCG00000040076", "ENSSSCG00000040076.1", " " + names[3] + "_3"]
    reference = all_as_answered(cut_idtrack, cut_idtrack.convert_many(identifiers))
    assert any((r["match"] or "").startswith("copy:") for r in reference)  # the batch holds copies
    response = client.post(f"{P}/organisms/sus_scrofa/convert/batch", json={"identifiers": identifiers})
    data = check_response(response, f"{P}/organisms/{{organism}}/convert/batch", "post")
    same_json(json.dumps(data["results"]).encode(), reference)


def test_batch_tsv(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API, tmp_path: Path) -> None:
    """`format=tsv` is IDTrack's own table of the batch (`ConversionTable.to_tsv`), one row per identifier, its
    symbols those of one call over the whole batch, and the API's own columns at the end of its row, and
    IDTrack's `read_tsv` reads it back; with `provenance=true`, IDTrack's provenance first, the API's
    request as its command."""
    identifiers = sample_identifiers(cut_idtrack, 80)
    identifiers += identifiers[:3]
    body = {"identifiers": identifiers, "to_database": "HGNC Symbol"}
    response = client.post(f"{P}/organisms/sus_scrofa/convert/batch?format=tsv", json=body)
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/tab-separated-values; charset=utf-8"
    # The file is named after what made it: the organism, the target release and the graph's digest.
    digest = str(cut_idtrack.describe().content_digest)
    assert response.headers["content-disposition"] == f'attachment; filename="idtrack_sus_scrofa_116_{digest[:12]}.tsv"'
    check_response(response, f"{P}/organisms/{{organism}}/convert/batch", "post")
    expected = io.StringIO()
    converted = cut_idtrack.convert_many(identifiers, to_database="HGNC Symbol")
    converted.to_tsv(expected, strategy="best")
    own = [line for line in expected.getvalue().split("\n") if not line.startswith("# ")]
    lines = response.text.split("\n")
    added = ("warnings", "answers_requested_database", "certainty", "because", "rivals")
    assert [line.rsplit("\t", len(added))[0] for line in lines] == own
    assert tuple(lines[0].split("\t")) == tuple(TABLE_COLUMNS) == (*STANDARD_COLUMNS, *added)
    warnings = [{n.code for n in r.notes if n.tone == "warning"} for r in converted]
    ours = [line.rsplit("\t", len(added))[1:] for line in lines[1:-1]]
    assert [set(filter(None, codes.split(";"))) for codes, *_ in ours] == warnings
    assert any(warnings) and not all(warnings)
    # Whether a row holds IDs of the database asked, and how sure it is, is what the identifier's answer says in JSON.
    answers = client.post(f"{P}/organisms/sus_scrofa/convert/batch", json=body).json()["results"]
    assert [cell for _, cell, *_ in ours] == [json.dumps(a["answers_requested_database"]) for a in answers]
    assert {cell for _, cell, *_ in ours} == {"true", "false"}
    # So is how sure it is, with the reasons and the genes beside it.
    sure = [a["certainty"] or {"code": "", "because": [], "rivals": []} for a in answers]
    assert [cells[2:] for cells in ours] == [
        [one["code"], ";".join(one["because"]), ";".join(rival["gene"] for rival in one["rivals"])] for one in sure
    ]
    assert {cells[2] for cells in ours} >= {"settled", "to_decide"}
    rows = list(csv.reader(io.StringIO(response.text), delimiter="\t", quoting=csv.QUOTE_MINIMAL))
    assert len(rows) - 1 == len(identifiers)
    assert [r[list(STANDARD_COLUMNS).index("query")] for r in rows[1:]] == identifiers
    written = client.post(
        f"{P}/organisms/sus_scrofa/convert/batch?format=tsv&provenance=true",
        json=body,
        headers={"x-request-id": "tsv-1"},
    )
    comments = [line for line in written.text.split("\n") if line.startswith("# ")]
    theirs = [line for line in expected.getvalue().split("\n") if line.startswith("# ")]
    assert comments[:2] == theirs[:2]
    assert comments[2].startswith("# command idtrack-web ") and comments[2].endswith(", request tsv-1")
    assert [line for line in written.text.split("\n") if not line.startswith("# ")] == lines
    saved = tmp_path / "table.tsv"
    saved.write_text(written.text, encoding="utf-8")
    frame, provenance = read_tsv(str(saved))
    assert list(frame.columns) == list(STANDARD_COLUMNS) and list(frame["query"]) == identifiers
    assert provenance is not None and provenance.options["to_database"] == "HGNC Symbol"


def test_a_reader_that_skips_comments_leaves_out_no_row(client: TestClient) -> None:
    """An identifier, and the sentence of its note, may begin with a `#` or hold one: such a cell stands in quotes, so
    the lines above the table are the only comments in it."""
    identifiers = ["# DE genes, padj < 0.05", "INS", "#", "INS # insulin", 'IN"S', "HSPB1"]
    text = client.post(
        f"{P}/organisms/sus_scrofa/convert/batch?provenance=true",
        content="\n".join(identifiers),
        headers={"content-type": "text/plain"},
    ).text
    frame = pd.read_csv(io.StringIO(text), sep="\t", comment="#", dtype=str, keep_default_na=False)
    results = client.post(f"{P}/organisms/sus_scrofa/convert/batch", json={"identifiers": identifiers}).json()[
        "results"
    ]
    assert list(frame.columns) == list(TABLE_COLUMNS)
    assert list(frame["query"]) == identifiers
    assert list(frame["status"]) == [result["status"] for result in results]
    assert all(identifiers[i] in frame["note"][i] for i in (0, 2, 3, 4))


def test_names(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    nodes = set(cut_idtrack.graph.nodes)
    genes = [
        n
        for n in sample_identifiers(cut_idtrack, 400)
        if n in nodes and cut_idtrack.graph.node_type(n) == "ensembl_gene"
    ][:15]
    assert genes
    seen_names = []
    for gene in genes:
        for release in (None, 116, 80):
            params = {"gene": gene} | ({} if release is None else {"release": str(release)})
            data = check_response(
                client.get(f"{P}/organisms/pig/names-of", params=params), f"{P}/organisms/{{organism}}/names-of"
            )
            assert (data["organism"], data["arguments"]) == ("sus_scrofa", {"gene": gene, "release": release})
            assert holds(data["matches"], cut_idtrack.names_of(gene, release))
            seen_names += [m["name"] for m in data["matches"]]
    assert seen_names
    for name in sorted(set(seen_names))[:30]:
        for fold_case in (False, True):
            response = client.get(
                f"{P}/organisms/pig/genes-named", params={"name": name.lower(), "fold_case": str(fold_case).lower()}
            )
            data = check_response(response, f"{P}/organisms/{{organism}}/genes-named")
            matches = data["matches"]
            assert (data["organism"], data["last_release"]) == ("sus_scrofa", 116)
            assert holds(matches, cut_idtrack.genes_named(name.lower(), fold_case))
            assert data["arguments"] == {"name": name.lower(), "fold_case": fold_case, "release": None}
            assert [g["gene"] for g in data["genes"]] == list(
                dict.fromkeys(m["gene"].partition(".")[0] for m in matches)
            )


def test_names_near(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """A text one letter away from a symbol gives that symbol, whichever slip it is, the names of the last release
    first; a synonym, a text too short or too long, and the symbol itself give nothing of themselves."""
    symbols = set(client.get(f"{P}/organisms/pig/databases").json()["symbol_databases"])
    named: dict[str, int] = {}
    for gene in sample_identifiers(cut_idtrack, 400):
        if gene not in cut_idtrack.graph.nodes or cut_idtrack.graph.node_type(gene) != "ensembl_gene":
            continue
        for match in cut_idtrack.names_of(gene):
            if match.database in symbols and not match.synonym:
                named[match.name] = max(named.get(match.name, 0), *match.releases)
    names = sorted(name for name in named if 4 <= len(name) <= 20)[:12]
    assert names
    path = f"{P}/organisms/{{organism}}/names-near"

    def near(text: str) -> list[dict[str, Any]]:
        data = check_response(client.get(f"{P}/organisms/pig/names-near", params={"name": text}), path)
        assert (data["organism"], data["arguments"]) == ("sus_scrofa", {"name": text})
        releases = [found["last_release"] for found in data["names"]]
        assert len(releases) <= 6
        assert releases == sorted(releases, reverse=True)
        return list(data["names"])

    for name in names:
        slips = [name[:-1], name + "Q", name[:2] + "-" + name[2:], name[1] + name[0] + name[2:], name[:-1].lower()]
        for slip in slips:
            found = {n["name"]: n["last_release"] for n in near(slip)}
            if len(found) < 6 and slip.upper() != name.upper():
                # Another gene can have had the symbol later.
                assert found.get(name, 0) >= named[name], (slip, found)
        assert name not in {n["name"] for n in near(name)}
    assert near("ab") == []
    assert near("A" * 25) == []


def test_a_numbered_copy_alone_is_told_the_name_a_list_reads_it_as(client: TestClient, cut_idtrack: API) -> None:
    """``copy_of`` is what IDTrack reads the text as in a list that holds the name too, and names nothing otherwise."""

    def copy_of(text: str) -> str | None:
        answer = client.get(f"{P}/organisms/pig/names-near", params={"name": text})
        assert answer.status_code == 200
        return cast("str | None", answer.json()["copy_of"])

    told = set()
    names = [n for n in sample_identifiers(cut_idtrack, 300) if not n.isspace()]
    for text in [*names, *(f"{name}{end}" for name in names[:120] for end in ("-1", ".1", "_12"))]:
        numbered = NUMBERED_SUFFIX.match(text.strip())
        if numbered is None:
            assert copy_of(text) is None
            continue
        base = numbered.group(1)
        read, copy = cut_idtrack.convert_many([base, text])
        as_copy = str(copy.match).startswith("copy:") and read.graph_id is not None
        assert copy_of(text) == (base if as_copy else None), text
        told.add(as_copy)
    assert told == {True, False}
    assert copy_of("NOT_A_NAME-1") is None


def test_the_documentation_address_follows_the_setting(make_client: Callable[..., TestClient]) -> None:
    default = make_client(rate_per_minute=0)
    assert default.get(f"{P}/version").json()["docs_url"] == "https://idtrack.readthedocs.io/en/stable/"
    moved = make_client(rate_per_minute=0, docs_url="https://docs.example.org/")
    assert moved.get(f"{P}/version").json()["docs_url"] == "https://docs.example.org/"
    # The texts for programs link the documentation where this server says it is, never the default's address.
    assert "https://docs.example.org/" in moved.get("/llms.txt").text
    for path in ("/llms.txt", "/llms-full.txt"):
        assert "idtrack.readthedocs.io" not in moved.get(path).text


def test_a_tie_whose_genes_have_no_id_in_the_database_asked_is_idtracks_and_says_so(
    client: TestClient, cut_idtrack: API
) -> None:
    """The number is read at a range as several genes, none with an RFAM ID: the answer and its table are IDTrack's, and
    the field the API adds says that the targets are no RFAM IDs."""
    ties_without_ids(client, cut_idtrack, "sus_scrofa", "100037288", (48, 115), "RFAM")
