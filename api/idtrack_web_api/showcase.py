"""``GET /api/v1/organisms/{organism}/showcase``: the conversions the site draws, answered once at the server's start.

The home page and Explore draw conversions that show the kinds of journey IDTrack follows (the *journeys*) and
phenomena of Ensembl's history (the *cases*, each with the kind its answer shows). They are data, one file per organism
(``showcase_data/<organism>.json``), found by a recorded search of the graph (``scripts/make_showcase.py``, its rule in
:py:data:`RULE`): ``checked_on``, the content digest of the graph the search ran on, then ``journeys`` and ``cases``,
each a query as ``/convert`` takes it, a case with its ``kind``, each with the measure of its answer
(:py:func:`convolution`), then the search's provenance. Each is converted once, in the master before the workers are
forked (so a visit costs no search, and the lazily built parts of the graph that these conversions touch are shared by
every worker), with ``explain=true`` and the server's search budget, exactly as ``GET .../convert`` answers it. A case
claims a property of one graph's answer, so the cases are answered only when the loaded graph is the one they were
found on; ``tests/test_real_showcase.py`` checks every case's kind on the real graphs.

The rules the search chooses by are here, beside the data they made: the kind of an answer (:py:func:`holds_kind`, the
rules of ``web/src/lib/home/caseKinds.ts``), the measure of how convoluted it is (:py:func:`convolution`, the measure
of ``web/src/lib/path/steps.ts``; the web's unit tests recompute it on the recorded human showcase and compare), and
the warnings a case of a kind may carry (:py:func:`allows`).
"""

from __future__ import annotations

import json
import logging
import math
import re
import time
from importlib import resources
from typing import TYPE_CHECKING, Any

from idtrack_web_api import service
from idtrack_web_api.adapter import ConversionArguments
from idtrack_web_api.errors import ApiError

if TYPE_CHECKING:
    from idtrack_web_api.config import Settings
    from idtrack_web_api.graphs import LoadedGraph

log = logging.getLogger(__name__)

#: The kinds a case can show (``ShowcaseCase.kind``).
KINDS = (
    "lineage",
    "renamed",
    "new_version",
    "replaced",
    "split",
    "merge",
    "handoff",
    "bridge",
    "other_release",
    "tie",
    "final",
    "retired",
    "refused",
)
_QUERY_KEYS = ("identifier", "from_release", "to_release", "to_database")

#: The rule of the search that makes ``showcase_data/<organism>.json`` (``scripts/make_showcase.py``), in words; the
#: file states it beside the data it made.
RULE = (
    "Every history edge between two stable ids of the graph is read through IDTrack's public graph interface (the"
    " lineages of every gene id). The chains of such edges, each edge taken at or after the release the one "
    "before it ends, are weighed edge by edge as the measure weighs a step (a change of id, the width of the "
    "split and of the merge it is part of, a change of assembly), and the 2,000 heaviest chains with a first id "
    "and a last id no heavier chain has are kept, at most three of one family of ids. Each chain gives up to "
    "seven conversions: its first id from the release of its first edge to the last release, and the version read"
    " there from its own release; its last id from the release of its last edge back to the first release, and "
    "the version read there; and the first id's name (else the last id's), read at the first release at which the"
    " graph answers in one of the organism's name databases (its symbol databases, then NCBI's symbols: the first"
    " that names the gene there) and answered in the first of them the graph answers in at its last release (and,"
    " where that is another, also in the database that names it), and the same name read without a release as an "
    "Ensembl gene. Every answer is scored by the measure (convolution). The cases: repeatedly the highest-scoring"
    " answer that holds a kind no case has yet, of a family of ids no case has yet, whose warnings are those the "
    "kind allows, taken as the kind it holds that the fewest allowed answers hold; in the file by the measure. "
    "The journeys: in each of the three forms of query, the highest-scoring answers with a best answer and its "
    "path whose warnings every kind allows, one per family of ids, none of a case's family. Ties by the history "
    "steps, then by the identifier."
)

#: IDTrack's notes of tone ``warning`` that any case may carry: what the case's card itself says (the path passes a
#: link through a shared identifier, IDTrack's inference marked as one: ``web/src/lib/path/steps.ts``
#: ``conceptClauses``) or a fact of the graph's assembly change rather than of the answer (Ensembl published no mapping
#: of places across it). Every note of tone ``fact`` is an exact fact that is no fault, and any case may carry it.
WARNINGS_ANY_KIND = frozenset({"shared_identifier", "places_unknown"})
#: The further warnings a kind allows: those that say what the kind shows (a split's several genes; a tie; the gene
#: record refused across the mitochondrial genome; a shared identifier's own doubt; a string's other meanings, among
#: them its reading as another gene's synonym).
WARNINGS_OF_KIND: dict[str, frozenset[str]] = {
    "split": frozenset({"split"}),
    "tie": frozenset({"tie"}),
    "refused": frozenset({"mitochondrial_genome"}),
    "bridge": frozenset({"shared_identifier_beside"}),
    "other_release": frozenset({"other_release", "other_reading", "match_synonym"}),
}
_HISTORY = frozenset({"history", "self_loop"})
_VERSION = re.compile(r"\.\d+$")


def data_of(organism: str) -> dict[str, Any] | None:
    """Return the showcase's conversions of an organism (``None``: none found).

    Args:
        organism: The organism's production name.

    Returns:
        dict[str, Any] | None: ``checked_on``, ``journeys`` and ``cases`` (and the search's provenance).
    """
    found = resources.files("idtrack_web_api").joinpath("showcase_data", f"{organism}.json")
    if not found.is_file():
        return None
    data: dict[str, Any] = json.loads(found.read_text(encoding="utf-8"))
    return data


def best_steps(result: dict[str, Any]) -> list[dict[str, Any]]:
    """Return the steps of the first best candidate, in order (its path, then its final path; ``caseKinds.ts``).

    Args:
        result: An answer of ``/convert`` with its path.

    Returns:
        list[dict[str, Any]]: The steps.
    """
    best = next((c for c in result["candidates"] if c["best"]), None)
    steps = (result.get("path") or {}).get("steps") or []
    if best is None:
        return []
    return [steps[i] for i in [*best["path"], *best["final_path"]] if 0 <= i < len(steps)]


def crosses_assembly(step: dict[str, Any]) -> bool:
    """Return whether a step is a step of Ensembl's history across an assembly change (``steps.ts``).

    Args:
        step: A step of an explained path.

    Returns:
        bool: Its two ends lie on different assemblies.
    """
    return (
        step["kind"] in _HISTORY
        and step["old_assembly"] is not None
        and step["assembly"] is not None
        and step["old_assembly"] != step["assembly"]
    )


def fan(others: int) -> int:
    """Return the weight of a split or a merge that passed ids to (or received ids from) ``others`` other ids.

    Args:
        others: The other ids (``splits`` or ``merges`` of a step).

    Returns:
        int: ``ceil(log2(1 + others))``: 1 for one other id, 2 for two or three, 4 for up to fifteen.
    """
    return math.ceil(math.log2(1 + others)) if others > 0 else 0


def stable_id(identifier: str) -> str:
    """Return an Ensembl id without its version (any other string as it is).

    Args:
        identifier: The id.

    Returns:
        str: The id without ``.<version>``.
    """
    return _VERSION.sub("", identifier)


def convolution(result: dict[str, Any] | None) -> dict[str, int]:
    """Return how convoluted an answer is, read from its best path (``convolution`` of ``web/src/lib/path/steps.ts``).

    Args:
        result: An answer of ``/convert`` with its path (``None``: no answer).

    Returns:
        dict[str, int]: ``id_changes`` (history steps between two stable ids), ``splits`` and ``merges`` (for each
        history step whose earlier id passed to other ids too, or whose later id received other ids too, the width of
        that fan: :py:func:`fan`), ``bridges`` (links through a shared identifier: steps of reason
        ``shared_identifier_out``), ``handoffs`` (history steps across an
        assembly change), ``history`` (history steps of any kind, which break ties) and ``total``, the sum of the
        first five.
    """
    counts = {"id_changes": 0, "splits": 0, "merges": 0, "bridges": 0, "handoffs": 0, "history": 0, "total": 0}
    if result is None:
        return counts
    for step in best_steps(result):
        if step["reason"] == "shared_identifier_out":
            counts["bridges"] += 1
        if step["kind"] not in _HISTORY:
            continue
        counts["history"] += 1
        if step["source"] is not None and stable_id(step["source"]) != stable_id(step["target"]):
            counts["id_changes"] += 1
        counts["splits"] += fan(step["splits"])
        counts["merges"] += fan(step["merges"])
        counts["handoffs"] += crosses_assembly(step)
    counts["total"] = sum(counts[k] for k in ("id_changes", "splits", "merges", "bridges", "handoffs"))
    return counts


def rank_key(result: dict[str, Any] | None, identifier: str) -> tuple[int, int, str]:
    """Return the key that orders answers by the measure: the most convoluted first, ties by history steps, then id.

    Args:
        result: The answer.
        identifier: The identifier asked.

    Returns:
        tuple[int, int, str]: The key (ascending sorts the most convoluted first).
    """
    c = convolution(result)
    return (-c["total"], -c["history"], identifier)


def holds_kind(kind: str, result: dict[str, Any], assemblies: set[int]) -> bool:  # noqa: PLR0911 - one per kind
    """Return whether an answer shows a kind (``holdsKind`` of ``web/src/lib/home/caseKinds.ts``).

    Args:
        kind: A kind of :py:data:`KINDS`.
        result: The answer, with its path.
        assemblies: Every assembly of the graph (a lineage holds steps on each).

    Returns:
        bool: Whether the answer is a case of the kind.
    """
    steps = best_steps(result)
    reasons = {s["reason"] for s in steps}
    answered = any(c["best"] for c in result["candidates"])
    if kind in {"new_version", "replaced", "merge", "final"}:
        return kind in reasons and answered
    if kind == "renamed":
        asked = result["final_database"]
        targets = {c["target"] for c in result["candidates"] if c["best"]}
        return (
            "final" in reasons
            and asked in result["from_databases"]
            and bool(targets)
            and result["query_id"] not in targets
        )
    if kind == "split":
        return bool(reasons & {"split", "split_and_merge"})
    if kind == "handoff":
        return any(crosses_assembly(s) for s in steps)
    if kind == "bridge":
        return {"shared_identifier_out", "shared_identifier_in"} <= reasons
    if kind == "other_release":
        # Another meaning: at other releases the string answers a gene outside the best answer, not the same gene.
        best_genes = {c["gene"] for c in result["candidates"] if c["best"]}
        return any(
            r["reason"] == "other_release" and any(g not in best_genes for g in r["genes"])
            for r in result["other_readings"]
        )
    if kind == "tie":
        return bool(result["status"] == "tie" and result["tie"])
    if kind == "retired":
        return result["status"] == "unresolved" and any(n["code"] == "no_path_to_target" for n in result["notes"])
    if kind == "refused":
        return any(s["reason"] == "mitochondrial_genome" for s in (result.get("path") or {}).get("refused") or [])
    if kind == "lineage":
        held = {a for s in steps for a in (s["assembly"], s["old_assembly"]) if a is not None}
        return held == assemblies
    msg = f"unknown kind {kind}"
    raise ValueError(msg)


def allows(kind: str | None, result: dict[str, Any]) -> bool:
    """Return whether every warning of an answer is one a case of the kind may carry (``None``: a journey).

    A case shows its kind where its answer is what Ensembl's records support: its notes of tone ``warning`` are those
    any case may carry (:py:data:`WARNINGS_ANY_KIND`) and those that say what its kind shows
    (:py:data:`WARNINGS_OF_KIND`); a journey's, those any case may carry.

    Args:
        kind: The kind (``None``: a journey).
        result: The answer.

    Returns:
        bool: Whether it may be a case of the kind (or a journey).
    """
    allowed = WARNINGS_ANY_KIND | WARNINGS_OF_KIND.get(kind or "", frozenset())
    return all(n["tone"] != "warning" or n["code"] in allowed for n in result.get("notes") or [])


def answer(graph: LoadedGraph, item: dict[str, Any], settings: Settings) -> dict[str, Any]:
    """Return a conversion of the showcase and its answer, exactly as ``GET .../convert`` answers it with ``explain``.

    Args:
        graph: The graph.
        item: The query (``identifier``, ``from_release``, ``to_release``, ``to_database``).
        settings: The server's settings (its search budget).

    Returns:
        dict[str, Any]: ``query``, ``result`` (``None`` when refused) and ``error``.
    """
    query = {key: item.get(key) for key in _QUERY_KEYS} | {"explain": True}
    arguments = ConversionArguments(
        from_release=query["from_release"],
        to_release=query["to_release"],
        to_database=query["to_database"],
        from_database=None,
        explain=True,
        inference=True,
    )
    try:
        result = service.convert_one(graph, str(query["identifier"]), arguments, settings, time.monotonic() + 3600.0)
    except ApiError as error:
        return {"query": query, "result": None, "error": error.body("showcase")["error"]}
    return {"query": query, "result": result, "error": None}


def compute(graph: LoadedGraph, settings: Settings) -> dict[str, Any]:
    """Return the body of ``/organisms/{organism}/showcase`` for one graph.

    Args:
        graph: The graph.
        settings: The server's settings (its search budget).

    Returns:
        dict[str, Any]: As :py:class:`idtrack_web_api.schemas.ShowcaseResponse` describes it.
    """
    start = time.monotonic()
    digest = graph.graph.identity().content_digest
    data = data_of(graph.organism) or {"checked_on": None, "journeys": [], "cases": []}
    checked = data["checked_on"] is not None and data["checked_on"] == digest
    body = {
        "organism": graph.organism,
        "content_digest": digest,
        "checked_on": data["checked_on"],
        "journeys": [answer(graph, item, settings) for item in data["journeys"]],
        "cases": [{"kind": c["kind"], **answer(graph, c, settings)} for c in data["cases"]] if checked else [],
    }
    log.info("%s: showcase answered in %.1f s.", graph.organism, time.monotonic() - start)
    return body


def queries_of(body: dict[str, Any]) -> dict[str, Any]:
    """Return the body of ``/organisms/{organism}/showcase/queries``: the showcase without its answers.

    Args:
        body: The showcase (:py:func:`compute`).

    Returns:
        dict[str, Any]: As :py:class:`idtrack_web_api.schemas.ShowcaseQueriesResponse` describes it: each journey's
        query, each case's query and kind (the cases given exactly where the showcase gives them), each with the codes
        of its answer's notes, so that an example of a code is one request away.
    """

    def codes(item: dict[str, Any]) -> list[str]:
        return [n["code"] for n in (item.get("result") or {}).get("notes", [])]

    return {
        "organism": body["organism"],
        "content_digest": body["content_digest"],
        "checked_on": body["checked_on"],
        "journeys": [{"query": item["query"], "notes": codes(item)} for item in body["journeys"]],
        "cases": [{"query": item["query"], "kind": item["kind"], "notes": codes(item)} for item in body["cases"]],
    }
