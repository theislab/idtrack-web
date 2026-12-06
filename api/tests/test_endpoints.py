"""Every endpoint against its schema, and every answer equal to what idtrack itself returns for the same call."""

from __future__ import annotations

import csv
import io
import json
import math
from typing import TYPE_CHECKING, Any

import pytest
from idtrack import releases, results
from idtrack.ids import public_name

from idtrack_web_api.adapter import FORMAT_VERSION, STANDARD_COLUMNS
from idtrack_web_api.graphs import package_version

if TYPE_CHECKING:
    from collections.abc import Callable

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
    """The bytes the api sent read back to exactly idtrack's data, and every float with the same bits."""
    data = json.loads(web)
    assert data == reference
    assert [f.hex() for f in floats_of(data)] == [f.hex() for f in floats_of(reference)]
    assert all(math.isfinite(f) for f in floats_of(data))


def test_health(client: TestClient, check_response: Callable[..., Any]) -> None:
    response = client.get(f"{P}/health")
    assert response.status_code == 200
    assert check_response(response, f"{P}/health") == {"status": "ok", "organisms": ["sus_scrofa"]}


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
    the API's own tables are marked as the API's."""
    from idtrack_web_api.cautions import limitations_of
    from idtrack_web_api.errors import CODES, RETRY, RETRYABLE, TITLES, retry_words
    from idtrack_web_api.schemas import attribute_docs, plain_text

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
        "standard_columns": results.STANDARD_COLUMNS,
        "join_methods": results.JOIN_METHODS,
        "list_kinds": results.LIST_KINDS,
        "release_date_sources": releases.RELEASE_DATE_SOURCES,
    }
    for key, table in tables.items():
        assert data[key] == [term(k, v) for k, v in dict(table).items()], key
    assert [t["code"] for t in data["step_reasons"]] == list(results.STEP_REASONS)
    assert all(t["meaning"] == plain_text(results.STEP_REASONS[t["code"]]) for t in data["step_reasons"])
    assert data["report_classes"] == {
        report: [term(k, v) for k, v in dict(classes).items()] for report, classes in results.REPORT_CLASSES.items()
    }
    assert data["shared_identifier_rules"] == [
        term(k, v) | {"taken": k in results.SHARED_IDENTIFIER_RULES_TAKEN}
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
    # The api's own tables: the kinds of database and the allowances a 429 names.
    assert [t["code"] for t in data["database_kinds"]] == ["ensembl", "accession", "label"]
    assert [t["code"] for t in data["allowances"]] == ["searches", "reads", "search_seconds", "concurrent_searches"]
    assert all(t["source"] == "idtrack-web" for key in ("database_kinds", "allowances") for t in data[key])
    assert {"criteria", "source_modes", "cautions", "reasons", "bridge_rules"}.isdisjoint(data)


def test_limits_are_the_settings(make_client: Callable[..., TestClient], check_response: Callable[..., Any]) -> None:
    client = make_client(rate_per_minute=0, batch_max=7, identifier_max_length=99, request_seconds=12.5)
    data = check_response(client.get(f"{P}/limits"), f"{P}/limits")
    assert data["batch_max"] == 7
    assert data["identifier_max_length"] == 99
    assert data["request_seconds"] == 12.5
    assert data["rate_per_minute"] == 0
    assert data["join_max"] == 100
    assert set(data) == {
        "batch_max",
        "join_max",
        "identifier_max_length",
        "body_max_bytes",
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
        reference = cut_idtrack.convert(identifier, explain=explain).to_dict()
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
        ({"from_release": "infer"}, {"from_release": "infer"}),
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
        same_json(response.content, cut_idtrack.convert(identifier, explain=True, **keywords).to_dict())


def test_convert_keeps_the_identifier_as_given(client: TestClient, cut_idtrack: API) -> None:
    identifier = "  " + sample_identifiers(cut_idtrack, 10)[3] + " "
    response = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier})
    assert response.status_code == 200
    same_json(response.content, cut_idtrack.convert(identifier).to_dict())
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
        reference = [r.to_dict() for r in cut_idtrack.convert_many(identifiers, **arguments)]
        assert data["count"] == len(identifiers)
        same_json(json.dumps(data["results"]).encode(), reference)
        read = {
            "from_release": None,
            "to_release": None,
            "to_database": None,
            "from_database": None,
            "explain": False,
            "inference": True,
            "read_copies": True,
        } | arguments
        same_json(
            response.content,
            {"organism": "sus_scrofa", "arguments": read, "count": len(identifiers), "results": reference},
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
    reference = [r.to_dict() for r in cut_idtrack.convert_many(identifiers)]
    assert any((r["match"] or "").startswith("copy:") for r in reference)  # the batch holds copies
    response = client.post(f"{P}/organisms/sus_scrofa/convert/batch", json={"identifiers": identifiers})
    data = check_response(response, f"{P}/organisms/{{organism}}/convert/batch", "post")
    same_json(json.dumps(data["results"]).encode(), reference)


def test_batch_tsv(client: TestClient, check_response: Callable[..., Any], cut_idtrack: API) -> None:
    """`format=tsv` is IDTrack's own table of the batch (`ConversionTable.to_tsv`), one row per identifier, its
    symbols those of one call over the whole batch; with `provenance=true`, IDTrack's provenance first, the API's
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
    cut_idtrack.convert_many(identifiers, to_database="HGNC Symbol").to_tsv(expected, strategy="best")
    own = [line for line in expected.getvalue().split("\n") if not line.startswith("# ")]
    assert response.text.split("\n") == own
    rows = list(csv.reader(io.StringIO(response.text), delimiter="\t", quoting=csv.QUOTE_MINIMAL))
    assert tuple(rows[0]) == tuple(STANDARD_COLUMNS)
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
    assert [line for line in written.text.split("\n") if not line.startswith("# ")] == own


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
            assert data == {
                "organism": "sus_scrofa",
                "arguments": {"gene": gene, "release": release},
                "matches": [m.to_dict() for m in cut_idtrack.names_of(gene, release)],
            }
            seen_names += [m["name"] for m in data["matches"]]
    assert seen_names
    for name in sorted(set(seen_names))[:30]:
        for fold_case in (False, True):
            response = client.get(
                f"{P}/organisms/pig/genes-named", params={"name": name.lower(), "fold_case": str(fold_case).lower()}
            )
            data = check_response(response, f"{P}/organisms/{{organism}}/genes-named")
            assert data == {
                "organism": "sus_scrofa",
                "arguments": {"name": name.lower(), "fold_case": fold_case, "release": None},
                "matches": [m.to_dict() for m in cut_idtrack.genes_named(name.lower(), fold_case)],
            }


def test_the_documentation_address_follows_the_setting(make_client: Callable[..., TestClient]) -> None:
    default = make_client(rate_per_minute=0)
    assert default.get(f"{P}/version").json()["docs_url"] == "https://idtrack.readthedocs.io/en/stable/"
    moved = make_client(rate_per_minute=0, docs_url="https://docs.example.org/")
    assert moved.get(f"{P}/version").json()["docs_url"] == "https://docs.example.org/"
    # The texts for programs link the documentation where this server says it is, never the default's address.
    assert "https://docs.example.org/" in moved.get("/llms.txt").text
    for path in ("/llms.txt", "/llms-full.txt"):
        assert "idtrack.readthedocs.io" not in moved.get(path).text
