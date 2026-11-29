r"""Find a graph's showcase: its most convoluted answers, by a recorded search (``showcase.RULE``).

    cd api && IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=<store> IDTRACK_WEB_ORGANISMS=homo_sapiens \\
        uv run --no-sync python ../scripts/make_showcase.py homo_sapiens <folder>

It loads the organism's graph from the store the server would serve (the same settings, so the same search budget),
reads every history edge between two stable ids through IDTrack's public graph interface (the lineages of every gene
id, :py:func:`idtrack_web_api.lineages.compute`), finds the heaviest chains of such edges, converts both ends of each
as the server converts a showcase query (:py:func:`idtrack_web_api.showcase.answer`), scores every answer by the
measure of every page (:py:func:`idtrack_web_api.showcase.convolution`) and chooses the cases and the journeys by the
rule stated in :py:data:`idtrack_web_api.showcase.RULE`. It writes, in ``<folder>``:

- ``<organism>.json``: the showcase's data (``checked_on``, ``journeys``, ``cases``, each with its ``measure``, and
  ``found``: the rule, this script's commit, the graph's identity, the counts of the search), to be copied to
  ``api/idtrack_web_api/showcase_data/<organism>.json``;
- ``<organism>.answers.jsonl``: every query and its answer, as converted (a second run reads them instead of converting
  again, so a run stopped part way continues);
- ``<organism>.ranked.tsv``: every answer with its form, its measure, its cautions, the kinds it holds and allows, and
  what the search made of it.
"""

from __future__ import annotations

import argparse
import bisect
import datetime as dt
import json
import logging
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from idtrack.organisms import SYMBOL_DATABASES

from idtrack_web_api import lineages, showcase
from idtrack_web_api.cli import prepare_registry
from idtrack_web_api.config import load_settings

if TYPE_CHECKING:
    from idtrack_web_api.graphs import LoadedGraph

log = logging.getLogger("make_showcase")

#: How many chains the search converts, and at most how many of one family of ids among them.
CHAINS = 2000
CHAINS_PER_FAMILY = 3
#: The journeys of each form of query, in the order the file gives them, and how many of each the figures are drawn
#: for (the hero draws the 18 most convoluted; Explore's figure draws the sets, a phone three).
JOURNEY_FORMS = (("name", 10), ("version", 14), ("back", 8))
#: The forms of query a chain gives (``showcase.RULE``).
FORMS = ("forward", "version", "backward", "back", "name", "today")


def chains_of(content: lineages.LineagesFile, serving: dict[int, int]) -> list[dict[str, Any]]:
    """Return the heaviest chains of history edges between stable ids, each with an end no heavier chain has.

    An edge's weight is what the measure counts for such a step: 1 for the change of id, the width of the split it is
    part of (the other edges from its earlier id at its old release) and of the merge (the other edges into its later
    id at its new release), each as :py:func:`showcase.fan`, and 1 where the assembly serving its old release is not the
    one serving its new release. A chain's edges each start at or after the release the one before it ends at.

    Args:
        content: The lineages of every gene id of the graph.
        serving: The assembly serving each release.

    Returns:
        list[dict[str, Any]]: Per chain, heaviest first: ``weight``, ``edges``, ``first`` and ``last`` id, ``start``
        (the old release of its first edge), ``end`` (the new release of its last), ``family`` (its index).
    """
    ids = content["ids"]
    # An edge of the file: two ids (indices), its old and its new release, Ensembl's score.
    edges = [
        (int(cast("int", e[0])), int(cast("int", e[1])), int(cast("int", e[2])), int(cast("int", e[3])))
        for e in content["edges"]
    ]
    out_of: dict[tuple[int, int], int] = {}
    into: dict[tuple[int, int], int] = {}
    after: dict[int, list[int]] = {}
    for k, (a, b, o, n) in enumerate(edges):
        out_of[(a, o)] = out_of.get((a, o), 0) + 1
        into[(b, n)] = into.get((b, n), 0) + 1
        after.setdefault(a, []).append(k)
    weight = [
        1 + showcase.fan(out_of[(a, o)] - 1) + showcase.fan(into[(b, n)] - 1) + (serving.get(o) != serving.get(n))
        for a, b, o, n in edges
    ]
    best = [0] * len(edges)
    length = [0] * len(edges)
    following = [-1] * len(edges)
    # An edge's successors start at or after its new release, later than its old release: in the order of old releases
    # from the latest, each edge's successors are weighed before it.
    for k in sorted(range(len(edges)), key=lambda k: -edges[k][2]):
        _, b, _, n = edges[k]
        top, chosen = (0, 0), -1
        for k2 in after.get(b, ()):
            if edges[k2][2] >= n and (best[k2], length[k2]) > top:
                top, chosen = (best[k2], length[k2]), k2
        best[k], length[k], following[k] = weight[k] + top[0], 1 + top[1], chosen
    starts = content["family_starts"]
    chains: list[dict[str, Any]] = []
    firsts: set[int] = set()
    lasts: set[int] = set()
    per_family: dict[int, int] = {}
    for k in sorted(range(len(edges)), key=lambda k: (-best[k], -length[k], ids[edges[k][0]])):
        walk = [k]
        while following[walk[-1]] >= 0:
            walk.append(following[walk[-1]])
        first, last = edges[walk[0]][0], edges[walk[-1]][1]
        family = bisect.bisect_right(starts, first) - 1
        if first in firsts or last in lasts or per_family.get(family, 0) >= CHAINS_PER_FAMILY:
            continue
        firsts.add(first)
        lasts.add(last)
        per_family[family] = per_family.get(family, 0) + 1
        chains.append(
            {
                "weight": best[k],
                "edges": len(walk),
                "first": ids[first],
                "last": ids[last],
                "start": edges[walk[0]][2],
                "end": edges[walk[-1]][3],
                "family": family,
            }
        )
        if len(chains) >= CHAINS:
            break
    return chains


@dataclass(frozen=True)
class Naming:
    """Where the names of the search are read and answered (:py:func:`naming_of`).

    Attributes:
        release: The release names are read at: the first at which the graph answers in any of the organism's name
            databases.
        read: The name databases that answer there, in their order: a gene's name is the first of them that names it.
        answer: The database names are answered in: the first of the organism's name databases the graph answers in
            at its last release.
    """

    release: int
    read: tuple[str, ...]
    answer: str


def naming_of(graph: LoadedGraph) -> Naming | None:
    """Return where the search reads names and answers them, so that the names travel as far as the graph allows.

    The organism's name databases are its symbol databases (IDTrack's ``SYMBOL_DATABASES``, in their order), then
    NCBI's official symbols.

    Args:
        graph: The graph.

    Returns:
        Naming | None: Where (``None``: the graph answers in none of them).
    """
    ncbi = graph.graph.api.graph.label_names.get("EntrezGene")
    wanted = [*SYMBOL_DATABASES.get(graph.organism, ()), *([ncbi] if ncbi else [])]
    releases = graph.graph.releases()
    held = {r: [d for d in wanted if d in set(graph.graph.final_databases(r))] for r in releases}
    first = next((r for r in releases if held[r]), None)
    if first is None or not held[releases[-1]]:
        return None
    return Naming(release=first, read=tuple(held[first]), answer=held[releases[-1]][0])


def name_at(graph: LoadedGraph, stable: str, database: str, release: int) -> str | None:
    """Return the name a database gives a gene at a release (the first in order; ``None``: none).

    Args:
        graph: The graph.
        stable: The gene's stable id.
        database: The database.
        release: The release.

    Returns:
        str | None: The name.
    """
    names = {
        n["name"]
        for version in graph.graph.gene_versions(stable)
        for n in graph.graph.names_of(version, release)
        if n["database"] == database and not n["synonym"]
    }
    return min(names) if names else None


class Answers:
    """The answers of the search, kept in a file as they come (a second run reads them instead of converting)."""

    def __init__(self, path: Path, graph: LoadedGraph, settings: Any) -> None:
        self.path = path
        self.graph = graph
        self.settings = settings
        self.known: dict[str, dict[str, Any]] = {}
        self.converted = 0
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                item = json.loads(line)
                self.known[self.key(item["query"])] = item

    @staticmethod
    def key(query: dict[str, Any]) -> str:
        """Return a query's key (its four fields).

        Args:
            query: The query.

        Returns:
            str: The key.
        """
        return json.dumps([query.get(k) for k in ("identifier", "from_release", "to_release", "final_database")])

    def get(self, query: dict[str, Any]) -> dict[str, Any]:
        """Return a query's answer: the one read, else converted now and kept.

        Args:
            query: The query.

        Returns:
            dict[str, Any]: ``query``, ``result`` and ``error`` (:py:func:`idtrack_web_api.showcase.answer`).
        """
        key = self.key(query)
        if key not in self.known:
            item = showcase.answer(self.graph, query, self.settings)
            self.known[key] = item
            self.converted += 1
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(item, sort_keys=True) + "\n")
        return self.known[key]


def version_read(result: dict[str, Any] | None) -> str | None:
    """Return the version of the gene an answer read its stable id as (the target of its best path's entry step).

    Args:
        result: The answer of a stable id without version.

    Returns:
        str | None: The version (``None``: none read).
    """
    steps = showcase.best_steps(result) if result is not None else []
    first = steps[0] if steps else None
    if first is None or first["kind"] != "entry" or first["target"] == result["query_id"]:  # type: ignore[index]
        return None
    return str(first["target"])


def query_of(identifier: str, from_release: int | None, to_release: int | None, database: str | None) -> dict[str, Any]:
    """Return a query of the showcase's form.

    Args:
        identifier: The identifier.
        from_release: The release it is read at.
        to_release: The target release.
        database: The database of the targets.

    Returns:
        dict[str, Any]: The query.
    """
    return {
        "identifier": identifier,
        "from_release": from_release,
        "to_release": to_release,
        "final_database": database,
    }


def candidates_of(
    chains: list[dict[str, Any]], answers: Answers, graph: LoadedGraph, naming: Naming | None
) -> list[dict[str, Any]]:
    """Return every conversion of the chains (``showcase.RULE``) with its answer, form and family.

    Args:
        chains: The chains.
        answers: The answers.
        graph: The graph.
        naming: Where names are read and answered (``None``: no names).

    Returns:
        list[dict[str, Any]]: ``query``, ``result``, ``error``, ``form``, ``family``.
    """
    releases = graph.graph.releases()
    found: list[dict[str, Any]] = []
    seen: set[str] = set()

    def take(query: dict[str, Any], form: str, family: int) -> dict[str, Any]:
        item = answers.get(query)
        key = answers.key(query)
        if key not in seen:
            seen.add(key)
            found.append({**item, "form": form, "family": family})
        return item

    for i, chain in enumerate(chains):
        family = chain["family"]
        forward = take(query_of(chain["first"], chain["start"], None, None), "forward", family)
        backward = take(query_of(chain["last"], chain["end"], releases[0], None), "backward", family)
        for item, form, to in ((forward, "version", None), (backward, "back", releases[0])):
            read = version_read(item["result"])
            if read is not None:
                take(query_of(read, None, to, None), form, family)
        if naming is not None:
            # The first id's name where one of the databases names it at that release, else the last id's.
            named = next(
                (
                    (found_name, database)
                    for stable in (chain["first"], chain["last"])
                    for database in naming.read
                    if (found_name := name_at(graph, stable, database, naming.release)) is not None
                ),
                None,
            )
            if named is not None:
                take(query_of(named[0], naming.release, None, naming.answer), "name", family)
                if named[1] != naming.answer:
                    take(query_of(named[0], naming.release, None, named[1]), "name", family)
                # Read without a release, a string is what it means today: where it named other genes at other
                # releases, the answer says so.
                take(query_of(named[0], None, None, None), "today", family)
        if (i + 1) % 20 == 0:
            log.info("%d of %d chains converted (%d conversions made, %d read).", i + 1, len(chains),
                     answers.converted, len(answers.known) - answers.converted)  # fmt: skip
    return found


def answered(item: dict[str, Any]) -> bool:
    """Return whether a conversion has a best answer and its path (a journey's row).

    Args:
        item: The conversion.

    Returns:
        bool: Whether it has.
    """
    result = item["result"]
    return result is not None and any(c["best"] for c in result["candidates"]) and bool(result.get("path"))


def choose(found: list[dict[str, Any]], assemblies: set[int]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Return the cases and the journeys (``showcase.RULE``), each item with its ``kind`` (a case) and ``measure``.

    Args:
        found: Every conversion of the search with its answer.
        assemblies: The graph's assemblies.

    Returns:
        tuple[list[dict[str, Any]], list[dict[str, Any]]]: The cases by the measure; the journeys, form by form.
    """
    ranked = sorted(
        (f for f in found if f["result"] is not None),
        key=lambda f: showcase.rank_key(f["result"], f["query"]["identifier"]),
    )
    for item in ranked:
        result = item["result"]
        item["holds"] = [k for k in showcase.KINDS if showcase.holds_kind(k, result, assemblies)]
        item["allowed"] = [k for k in item["holds"] if showcase.allows(k, result)]
    count = {k: sum(k in f["allowed"] for f in ranked) for k in showcase.KINDS}
    cases: list[dict[str, Any]] = []
    used: set[int] = set()
    for item in ranked:
        open_kinds = [k for k in item["allowed"] if all(c["kind"] != k for c in cases)]
        if item["family"] in used or not open_kinds:
            continue
        kind = min(open_kinds, key=lambda k: (count[k], showcase.KINDS.index(k)))
        item["chosen"] = f"case {kind}"
        cases.append({"kind": kind, **item})
        used.add(item["family"])
    journeys: list[dict[str, Any]] = []
    for form, most in JOURNEY_FORMS:
        families: set[int] = set()
        taken = 0
        for item in ranked:
            if taken >= most:
                break
            if item["form"] != form or item["family"] in used | families:
                continue
            if not answered(item) or not showcase.allows(None, item["result"]):
                continue
            item["chosen"] = f"journey {form}"
            journeys.append(item)
            families.add(item["family"])
            taken += 1
    return cases, journeys


def commit() -> str:
    """Return this script's commit (with ``+changes`` where its tree has changes not committed).

    Returns:
        str: The commit.
    """
    root = Path(__file__).resolve().parents[1]
    git = shutil.which("git") or "git"
    # Two fixed git commands, no input of anyone's.
    head = subprocess.run([git, "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, check=False)  # noqa: S603
    dirty = subprocess.run([git, "status", "--porcelain"], cwd=root, capture_output=True, text=True, check=False)  # noqa: S603
    return head.stdout.strip() + ("+changes" if dirty.stdout.strip() else "")


def entry(item: dict[str, Any]) -> dict[str, Any]:
    """Return a conversion as the showcase's data gives it: its query and the measure of its answer.

    The query's fields are written in the order of their names, as the answers file writes them, so that a file made
    from answers converted now is the file made from the same answers read back.

    Args:
        item: The conversion.

    Returns:
        dict[str, Any]: The query's fields, by name, and ``measure``.
    """
    measure = showcase.convolution(item["result"])
    return {**dict(sorted(item["query"].items())), "measure": measure}


def write_ranked(path: Path, found: list[dict[str, Any]]) -> None:
    """Write every answer of the search, the most convoluted first, with what the search made of it.

    Args:
        path: The file (tab-separated).
        found: The conversions.
    """
    columns = ("identifier", "from_release", "to_release", "final_database")
    lines = [
        "\t".join([*columns, "form", "family", "total", "history", "status", "cautions", "holds", "allowed", "chosen"])
    ]
    for item in sorted(found, key=lambda f: showcase.rank_key(f["result"], f["query"]["identifier"])):
        result = item["result"]
        measure = showcase.convolution(result)
        lines.append(
            "\t".join(
                [
                    *(str(item["query"][c]) for c in columns),
                    item["form"],
                    str(item["family"]),
                    str(measure["total"]),
                    str(measure["history"]),
                    result["status"] if result else f"refused: {(item['error'] or {}).get('code')}",
                    ",".join(c["code"] for c in (result or {}).get("cautions") or []),
                    ",".join(item.get("holds", [])),
                    ",".join(item.get("allowed", [])),
                    item.get("chosen", ""),
                ]
            )
        )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    """Run the search for one organism.

    Returns:
        int: The exit status.
    """
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("organism", help="The organism (its graph is the only one loaded).")
    parser.add_argument("folder", type=Path, help="The folder the files are written in.")
    arguments = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s: %(message)s", stream=sys.stderr)
    started = time.monotonic()
    settings = load_settings()
    graph = prepare_registry(settings).graphs[arguments.organism]
    identity = graph.graph.identity()
    description = graph.description
    serving = {int(r): int(a) for r, a in description["serving_assembly"].items()}
    assemblies = {int(a["assembly"]) for a in description["assemblies"]}
    content = lineages.compute(graph.graph)
    chains = chains_of(content, serving)
    log.info("%s: %d edges between stable ids, %d chains kept (heaviest %d, lightest %d).", graph.organism,
             len(content["edges"]), len(chains), chains[0]["weight"], chains[-1]["weight"])  # fmt: skip
    naming = naming_of(graph)
    log.info(
        "Names read at %s in %s, answered in %s.",
        *((naming.release, naming.read, naming.answer) if naming else (None,) * 3),
    )
    arguments.folder.mkdir(parents=True, exist_ok=True)
    answers = Answers(arguments.folder / f"{graph.organism}.answers.jsonl", graph, settings)
    found = candidates_of(chains, answers, graph, naming)
    cases, journeys = choose(found, assemblies)
    cases.sort(key=lambda c: showcase.rank_key(c["result"], c["query"]["identifier"]))
    write_ranked(arguments.folder / f"{graph.organism}.ranked.tsv", found)
    body = {
        "checked_on": identity.content_digest,
        "journeys": [entry(j) for j in journeys],
        "cases": [{"kind": c["kind"], **entry(c)} for c in cases],
        "found": {
            "rule": showcase.RULE,
            "script": "scripts/make_showcase.py",
            "commit": commit(),
            "date": dt.datetime.now(dt.UTC).strftime("%Y-%m-%d"),
            "graph": {
                "content_digest": identity.content_digest,
                "package_version": identity.package_version,
                "package_commit": identity.package_commit,
            },
            "edges": len(content["edges"]),
            "chains": len(chains),
            "conversions": len(found),
            "names": {"release": naming.release, "read": list(naming.read), "answer": naming.answer}
            if naming
            else None,
        },
    }
    out = arguments.folder / f"{graph.organism}.json"
    out.write_text(json.dumps(body, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    kinds = [c["kind"] for c in cases]
    log.info("%s: %d cases (%s), %d journeys, from %d answers, in %.0f s; written to %s.", graph.organism, len(cases),
             ", ".join(f"{c['kind']} {c['query']['identifier']} {showcase.convolution(c['result'])['total']}"
                       for c in cases), len(journeys), len(found), time.monotonic() - started, out)  # fmt: skip
    missing = [k for k in showcase.KINDS if k not in kinds]
    log.info("Kinds no allowed answer of the search holds: %s.", ", ".join(missing) or "none")
    return 0


if __name__ == "__main__":
    sys.exit(main())
