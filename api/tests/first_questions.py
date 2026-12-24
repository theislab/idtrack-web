"""Every kind of question the API answers by a search, each in two of different values, and what each costs.

Run as a program (``python -m tests.first_questions <store> <held as JSON> <0 or 1>``) it warms the graph of a store as
the server does before it forks its workers, asks every pair in this fresh process, and prints each question's cost: the
lines of Python run for it, on every thread, which are the same at every run where seconds are not, the modules loaded,
and the seconds. With ``1`` the
second of each pair is asked first. The cost of one question asked before the other of its kind, against its own cost
asked after it, is then what the first of its kind has to make.
"""

from __future__ import annotations

import asyncio
import gc
import json
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from fastapi.testclient import TestClient

#: Strings a person may send that name nothing as they stand, in pairs of one kind. None depends on the graph.
TEXTS: dict[str, tuple[str, str]] = {
    "unknown": ("QQQ1", "QQQ2"),
    "a FASTA header": ("sp|P99998|QQQA_QQQ", "tr|P99997|QQQB_QQQ"),
    "a list in one cell": ("QQQ3;QQQ4", "QQQ5;QQQ6"),
    "two words": ("QQQ7 QQQ8", "QQQ9 QQQ0"),
    "markup": ("<b>QQQ1</b>", "<i>QQQ2</i>"),
    "a Greek letter": ("TNF\u03b1", "IFN\u03b3"),
    "a spreadsheet's date": ("2-Sep", "1-Dec"),
    "full-width letters": ("\uff34\uff30\uff15\uff13", "\uff2d\uff39\uff23"),
    "a bare number": ("7157", "1956"),
    "an isoform": ("P04637-2", "P00533-2"),
    "another organism's id": ("ENSDARG00000035559", "ENSDARG00000013847"),
    "a copy on the Y": ("ENSG00000182378.15_PAR_Y", "ENSG00000002586.20_PAR_Y"),
    "the longest": ("Z" * 256, "Y" * 256),
}


@dataclass(frozen=True)
class Held:
    """What a graph holds: two symbols, two stable gene ids, and two releases it covers, the earlier first."""

    organism: str
    symbols: tuple[str, str]
    genes: tuple[str, str]
    releases: tuple[int, int]


@dataclass(frozen=True)
class Question:
    """One request that searches: its endpoint (the end of its path, with *gene* filled in), and what it sends."""

    operation: str
    path: str
    params: dict[str, Any] = field(default_factory=dict)
    body: dict[str, Any] | None = None

    def ask(self, client: TestClient, organism: str) -> int:
        """Ask it, and return the answer's status."""
        url = f"/api/v1/organisms/{organism}/{self.path}"
        if self.body is not None:
            return client.post(url, params=self.params, json=self.body).status_code
        return client.get(url, params=self.params).status_code


def questions(held: Held) -> dict[str, tuple[Question, Question]]:
    """Return the pairs of questions to a graph, by kind, in the order they are asked."""

    def pair(operation: str, path: str, *sent: dict[str, Any], body: bool = False) -> tuple[Question, Question]:
        first, second = (
            Question(operation, path, body=one) if body else Question(operation, path, params=one) for one in sent
        )
        return first, second

    a, b = held.symbols
    g, h = held.genes
    early, late = held.releases
    span = f"{early}-{late}"
    pairs = {
        f"convert: {kind}": pair("convert", "convert", {"identifier": x}, {"identifier": y})
        for kind, (x, y) in {**TEXTS, "lower case": (a.lower(), b.lower()), "a symbol": (a, b), "an id": (g, h)}.items()
    }
    options: dict[str, dict[str, Any]] = {
        "with its path": {"explain": "true"},
        "with the inference": {"explain": "true", "inference": "true"},
        "read at a release": {"from_release": early},
        "read at a range": {"from_release": span},
        "read where it is dated": {"from_release": "infer"},
        "to a database": {"to_database": "EntrezGene"},
        "to an earlier release": {"to_release": early},
    }
    pairs |= {
        f"convert: {kind}": pair("convert", "convert", {"identifier": a, **sent}, {"identifier": b, **sent})
        for kind, sent in options.items()
    }
    one, two = {"identifier": a}, {"identifier": b}
    lists = ({"identifiers": [a, g, "QQQ1"]}, {"identifiers": [b, h, "QQQ2"]})
    joins = ({"a": [a, g], "b": [g, "QQQ3"]}, {"a": [b, h], "b": [h, "QQQ4"]})
    return pairs | {
        "every database": pair("convert_each_database", "convert/each-database", one, two),
        "the evidence": pair("verify_evidence", "convert/evidence-check", one, two),
        "a list": pair("convert_batch", "convert/batch", *lists, body=True),
        "a list that is dated": pair(
            "convert_batch", "convert/batch", *({**x, "from_release": "infer"} for x in lists), body=True
        ),
        "genes in several databases": pair(
            "convert_genes",
            "convert/genes",
            *({"genes": [gene], "to_databases": ["HGNC Symbol", "EntrezGene"]} for gene in (g, h)),
            body=True,
        ),
        "a dating": pair("dating", "dating", *lists, body=True),
        "a join": pair("join", "join", *joins, body=True),
        "the genes of a name": pair("genes_named", "genes-named", {"name": a}, {"name": b}),
        "what lies around genes": pair(
            "genes_around", "genes-around", {"genes": g, "name": a}, {"genes": h, "name": b}
        ),
        "the names near a text": pair("names_near", "names-near", {"name": f"{a}Q"}, {"name": f"{b}Q"}),
        "the names of a gene": pair("names_of", "names-of", {"gene": g}, {"gene": h}),
        "a gene's page": (Question("gene_page", f"genes/{g}"), Question("gene_page", f"genes/{h}")),
    }


def costs(root: Path, held: Held, *, swapped: bool) -> dict[str, list[tuple[int, int, int, float]]]:
    """Ask every pair of a store's graph in this process, and return the status and the cost of each, first and second.

    Args:
        root: The folder of the store.
        held: What its graph holds.
        swapped: Ask the second of each pair first.

    Returns:
        dict[str, list[tuple[int, int, int, float]]]: By kind, of the two in the order asked: the status, the lines
        run, the modules loaded and the seconds.
    """
    from fastapi.testclient import TestClient

    from idtrack_web_api.app import asgi_app
    from tests.conftest import registry_of, settings_of

    settings = settings_of(root, rate_per_minute=0, organisms=(held.organism,))
    registry = registry_of(settings)
    for graph in registry.graphs.values():
        graph.graph.warm()
    lines = 0

    def ran(*_: Any) -> None:
        nonlocal lines
        lines += 1

    watch, tool = sys.monitoring, sys.monitoring.PROFILER_ID
    watch.use_tool_id(tool, "costs")
    watch.register_callback(tool, watch.events.LINE, ran)
    watch.set_events(tool, watch.events.LINE)
    found: dict[str, list[tuple[int, int, int, float]]] = {}
    application = asgi_app(settings, registry)
    asyncio.run(application.keep_ahead())
    # As the server does before it forks: a pass of the collector over the graph is no question's own cost.
    gc.collect()
    gc.freeze()
    with TestClient(application) as client:
        client.get("/api/v1/organisms")  # what the first request of all loads (the access log's codec) is no search's
        for kind, pair in questions(held).items():
            for question in reversed(pair) if swapped else pair:
                lines, modules, began = 0, len(sys.modules), time.perf_counter()
                status = question.ask(client, held.organism)
                seconds = time.perf_counter() - began
                found.setdefault(kind, []).append((status, lines, len(sys.modules) - modules, seconds))
    return found


if __name__ == "__main__":
    given = json.loads(sys.argv[2])
    what = Held(given["organism"], *(tuple(given[key]) for key in ("symbols", "genes", "releases")))
    sys.stdout.write(json.dumps(costs(Path(sys.argv[1]), what, swapped=sys.argv[3] == "1")))
