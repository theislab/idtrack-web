"""Find identifiers whose conversions show each feature the pages draw, on a real graph.

The features: every status, route, change, kind of statement that decided (``decided_by``), agreement, origin, relation
of assemblies, fork and note code of a result, and an answer without an id in the database asked whose split leads to
genes besides the best; match kinds and other readings; every step kind and reason (with
``shared_identifier_out`` and ``shared_identifier_in``), handoffs, splits and merges, Ensembl's scores on history
steps, the place relation of history steps and refused history steps; every link through a shared identifier the
search considered, taken and refused, with its rules and place relations; every evidence kind and place class; gene
places, external entries and finals; and of the candidates the authority, the display rank, the content and the
places.

    python scan_features.py <graph.npz> <out.json> <sample> [seconds]

Each sampled identifier is converted in several ways (the arguments as the api's ``GET .../convert`` takes them: a
target release, a release or a range of two releases of one assembly to read at, ``infer``, a database, without
inference). Writes, per feature, how often it was seen and up to 4 examples (identifier, arguments, path length, size of
the answer and every feature it shows: the three shortest paths and a long one), so that the recording can choose few
conversions that show every feature (record_fixtures.py, which names the features of every answer it records by
:func:`features_of`). The fixtures are then recorded from the running api with these arguments, so they are the api's
own answers. Needs the api's environment (idtrack).
"""

from __future__ import annotations

import collections
import json
import random
import sys
import time
from pathlib import Path
from typing import Any

#: A result's fields whose value is a code of one of IDTrack's tables, each a feature ``<field>:<code>``.
CODED_FIELDS = ("route", "change", "decided_by", "agreement", "assembly_relation", "match")


def _result_features(r: dict[str, Any]) -> set[str]:
    """Return the features of a result's own fields (not of its path)."""
    shown = {"status:" + r["status"]}
    best = {c["gene"] for c in r["candidates"] if c["best"]}
    shown.update("note:" + n["code"] for n in r["notes"])
    shown.update("other_reading:" + reading["reason"] for reading in r["other_readings"])
    shown.update(f"{field}:{r[field]}" for field in CODED_FIELDS if r[field] is not None)
    shown.update("origin_for:" + o for o in r["origins_for"])
    shown.update("origin_against:" + o for o in r["origins_against"])
    flags = {
        "fork": bool(r["fork"]),
        "tie": r["tie"],
        "read_at_given": r["read_at_given"] is not None,
        "read_at_range": r["read_at"] is not None and r["read_at"]["first"] != r["read_at"]["last"],
        "read_at_fallback": r["read_at_fallback"],
        "known_versions": bool(r["known_versions"]),
        "no_target_genes": bool(r["no_target_genes"]),
        "no_target_split_other_genes": r["status"] == "no_target"
        and r["change"] == "split"
        and any(not c["best"] and c["gene"] not in best for c in r["candidates"]),
        "alternative_locus_genes": bool(r["alternative_locus_genes"]),
        "candidates>1": len(r["candidates"]) > 1,
        "candidates>5": len(r["candidates"]) > 5,
    }
    shown.update(name for name, holds in flags.items() if holds)
    for row in r["evidence"]:
        shown.add("evidence:" + row["kind"])
        if row["place"] is not None:
            shown.add("place_class:" + row["place"])
        if not row["votes"]:
            shown.add("evidence_not_voting")
    for c in r["candidates"]:
        candidate_flags = {
            "final_confidence_1": c["final_confidence"] == 1,
            "candidate_authority": c["authority"],
            f"candidate_display_rank_{c['display_rank']}": c["display_rank"] > 0,
            "candidate_content_partial": c["content"] is not None and c["content"][0] < c["content"][1],
            "candidate_place_at_target": c["place_at_target"] is not None,
            "candidate_links>1": len(c["links"]) > 1,
        }
        shown.update(name for name, holds in candidate_flags.items() if holds)
    return shown


def _step_features(s: dict[str, Any]) -> set[str]:
    """Return the features of one step of a path."""
    flags = {
        "kind:" + s["kind"]: True,
        "step_reason:" + s["reason"]: True,
        "handoff": s["kind"] == "history" and s["old_assembly"] is not None and s["assembly"] != s["old_assembly"],
        "weight<1": s["weight"] is not None and s["weight"] != 1.0,
        "weight_none": s["kind"] == "history" and s["weight"] is None,
        "splits>0": bool(s["splits"]),
        "merges>0": bool(s["merges"]),
        "synonym_database_step": any(db.startswith("synonym_id::") for db in s["databases"]),
        "final_release_none": s["kind"] == "final" and s["release"] is None,
    }
    shown = {name for name, holds in flags.items() if holds}
    if s["places"] is not None:
        shown.add("step_places:" + s["places"])
    return shown


def _node_features(n: dict[str, Any]) -> set[str]:
    """Return the features of one node of a path."""
    flags = {
        "node:" + n["kind"]: True,
        "node_non_reference": bool(n["non_reference"]),
        "node_active_ranges>1": len(n["active"]) > 1,
        "node_places>1": len(n["places"]) > 1,
        "node_place_outside_reference": any(not place["reference"] for place in n["places"]),
        "node_ended": bool(n["active"]) and all(end is not None for _, end in n["active"]),
    }
    return {name for name, holds in flags.items() if holds}


def features_of(r: dict[str, Any]) -> list[str]:
    """Return every feature a conversion's result shows (``to_dict()``, as ``GET .../convert`` answers it).

    Args:
        r: The result; its ``path`` is ``None`` without ``explain``.

    Returns:
        list[str]: The features, sorted.
    """
    shown = _result_features(r)
    path = r["path"] or {"nodes": [], "steps": [], "shared_identifiers": [], "refused": []}
    if len(path["steps"]) > 15:
        shown.add("long_path>15")
    for step in path["steps"]:
        shown |= _step_features(step)
    for check in path["shared_identifiers"]:
        shown.add("shared_identifier_check:" + ("taken" if check["taken"] else "refused"))
        shown.add("shared_identifier_places:" + check["places"])
        shown.update("shared_identifier_rule:" + rule for _, rule in check["through"])
    shown.update("refused:" + s["reason"] for s in path["refused"])
    for node in path["nodes"]:
        shown |= _node_features(node)
    return sorted(shown)


#: The largest answer (bytes of its JSON) the long example of a feature may have: the largest conversion of the fixtures
#: recorded from IDTrack 0.1.3 had 320 kB; a longer path, or one with hundreds of candidates, adds megabytes and shows
#: the drawing nothing that a path of a few hundred steps does not.
LONG_BYTES = 330_000


class Examples:
    """Per feature, how often it was seen and up to four examples.

    The examples are the three shortest paths and the longest one whose answer has at most :data:`LONG_BYTES` bytes, of
    equal lengths the first seen.
    """

    def __init__(self) -> None:
        """Start with no feature seen."""
        self.counts: collections.Counter[str] = collections.Counter()
        self.short: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
        self.long: dict[str, dict[str, Any]] = {}

    def note(self, name: str, entry: dict[str, Any]) -> None:
        """Count a feature and keep its example where it is among the shortest or the longest kept."""
        self.counts[name] += 1
        short = self.short[name]
        short.append(entry)
        short.sort(key=lambda e: e["steps"])
        del short[3:]
        if entry["bytes"] <= LONG_BYTES and (name not in self.long or entry["steps"] > self.long[name]["steps"]):
            self.long[name] = entry

    def features(self) -> dict[str, list[dict[str, Any]]]:
        """Return each feature's examples, in the order of their names."""
        kept: dict[str, list[dict[str, Any]]] = {}
        for name in sorted(self.short):
            examples = self.short[name]
            long = self.long.get(name)
            kept[name] = examples + ([long] if long is not None and long not in examples else [])
        return kept


def variants_of(releases: list[int], serving: dict[int, int]) -> list[dict[str, Any]]:
    """Return the arguments each identifier is converted with, as the api's query takes them.

    Args:
        releases: The graph's releases, ascending.
        serving: The assembly that serves each release.

    Returns:
        list: The arguments: none, the first release as target and as start, the middle release as target, a range of
        two releases one assembly serves (the first such pair from the middle release on), ``infer``, two databases,
        and no inference.
    """
    first, mid = releases[0], releases[len(releases) // 2]
    pair = next(r for r in releases if r >= mid and serving.get(r + 1) == serving[r])
    return [
        {},
        {"to_release": first},
        {"from_release": first},
        {"to_release": mid},
        {"from_release": f"{pair}-{pair + 1}"},
        {"from_release": "infer"},
        {"to_database": "HGNC Symbol"},
        {"to_database": "RefSeq_mRNA"},
        {"inference": False},
    ]


def main() -> None:
    """Scan the graph named on the command line and write the features with their examples."""
    # Only the scan needs the package: the recording imports features_of alone.
    from idtrack.api import API
    from idtrack.ids import public_name
    from idtrack.releases import ReleaseRange

    graph_path, out_path, sample = sys.argv[1], sys.argv[2], int(sys.argv[3])
    limit_seconds = float(sys.argv[4]) if len(sys.argv) > 4 else 1800.0
    api = API.load(graph_path)
    d = api.describe()
    releases = [int(r) for r in d.releases]
    variants = variants_of(releases, {int(r): int(a) for r, a in d.serving_assembly.items()})
    nodes = sorted({public_name(n) for n in api.graph.nodes if not str(n).endswith((".Void", ".Retired"))})
    random.Random(7).shuffle(nodes)  # noqa: S311 - a fixed sample, not a secret
    nodes = nodes[:sample]

    examples = Examples()
    start = time.monotonic()
    done = 0
    for ident in nodes:
        if time.monotonic() - start > limit_seconds:
            break
        for args in variants:
            asked = dict(args)
            if isinstance(asked.get("from_release"), str) and asked["from_release"] != "infer":
                asked["from_release"] = ReleaseRange.parse(asked["from_release"])
            try:
                r = api.convert(str(ident), explain=True, **asked).to_dict()
            except Exception as error:  # noqa: BLE001 - a scan: note the class
                failed = {"identifier": str(ident), "arguments": args, "steps": 0, "bytes": 0}
                examples.note("raise:" + type(error).__name__, failed)
                continue
            done += 1
            shown = features_of(r)
            entry = {
                "identifier": str(ident),
                "arguments": args,
                "steps": len(r["path"]["steps"]),
                "bytes": len(json.dumps(r, separators=(",", ":"))),
                "features": shown,
            }
            for name in shown:
                examples.note(name, entry)

    Path(out_path).write_text(
        json.dumps(
            {
                "graph": graph_path,
                "sampled": len(nodes),
                "variants": variants,
                "conversions": done,
                "seconds": round(time.monotonic() - start, 1),
                "counts": dict(sorted(examples.counts.items())),
                "features": examples.features(),
            },
            indent=1,
        )
    )
    print("conversions", done, "features", len(examples.counts))


if __name__ == "__main__":
    main()
