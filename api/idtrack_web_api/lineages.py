"""``GET /api/v1/organisms/{organism}/lineages``: the lineages of a graph's gene ids, whole families at a time.

A gene id's lineage is what Ensembl's stable id history says of it as the graph holds it: the runs of the graph's
releases at which a version of it is active (``TheGraph.active_releases``; a release of the graph at which no version
is active ends a run, so an id active again after a gap has a run on each side of it), the releases at which a new
version of it begins (a history edge from one version of the id to another), and its history edges to versions of
other ids, each with its two releases and Ensembl's mapping score. Ids joined by such edges, directly or through
others, form a family; a family is given whole or not at all, so that every edge between ids given has both its ends.

Reading every gene id's lineage walks the whole graph (about 30 s for the human graph), so it is done once, when the
graph is published (``idtrack-web publish``, :py:func:`compute`): the publisher writes the lineages of every gene id
as one JSON file named by its content beside the graph file, and the manifest names it with its SHA-256 and size
(SETUP.md, section 7, "The lineages file"). The families stand there in the order of the SHA-256 digest of each one's
smallest id (a fixed order that favours no kind of family). The server reads that file at start (:py:func:`read`) and
writes each list of the answer once over every family (:py:func:`table`, :py:class:`Table`). A request for ``limit``
gene ids is given the families in that order until the next would pass it: its answer is a function of how many
families fit (:py:meth:`Table.families_within`), cut from those lists (:py:func:`body_bytes`) at the cost of copying
its bytes; the answers the site's pages ask for are written at the start (:py:data:`PREPARED_LIMITS`).

``GET /api/v1/organisms/{organism}/layers`` counts the same runs, of every gene id: by the release that first lists an
id, how many of those ids each release lists (:py:func:`layers`). It is counted at the start, from the file read there.
"""

from __future__ import annotations

import bisect
import hashlib
import itertools
import json
import logging
import math
import time
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal, TypedDict, cast

from idtrack_web_api.data import DataError

if TYPE_CHECKING:
    from collections.abc import Iterable, Iterator, Sequence
    from pathlib import Path

    from idtrack_web_api.adapter import Graph
    from idtrack_web_api.data import ManifestGraph

log = logging.getLogger(__name__)

#: The gene ids given when a request names no ``limit``: enough for a figure of the whole history, small to send.
DEFAULT_LIMIT = 12_000
#: The most gene ids one answer gives (about 2 MB of JSON for the human graph).
LIMIT_MAX = 50_000
#: The longest gene id `id` takes (characters, its version included): longer than any Ensembl stable id with version, so
#: that a longer value is refused for its length (``invalid_request``) before it is looked up.
ID_MAX_LENGTH = 64
#: The limits whose answers the server writes at its start: the one the site's page of an unknown address asks for
#: (``web/src/lib/site/endedThread.ts``), the default and the largest.
PREPARED_LIMITS = (1_500, DEFAULT_LIMIT, LIMIT_MAX)
#: How many other answers each worker keeps (the last asked).
RECENT_ANSWERS = 16
#: The version of the lineages file's own layout (``layout`` in the file). It rises whenever a field's meaning changes,
#: not only its shape, so that a server never reads a file whose values mean something else than it means: layout 2
#: splits an id's runs of ``active`` at every release of the graph at which no version of it is active.
FILE_LAYOUT = 2
#: The largest lineages file read (the human graph's is about 9 MB).
FILE_MAX_BYTES = 256 * 1024 * 1024


class LineagesFile(TypedDict):
    """The content of a lineages file (layout 2): the graph it was read from, then every family as ``/lineages``."""

    layout: int
    organism: str
    content_digest: str
    releases: list[int]
    genes: int
    ids: list[str]
    family_starts: list[int]
    active: list[list[list[int]]]
    versions: list[list[int]]
    edges: list[list[int | float | None]]


@dataclass(frozen=True)
class Table:
    """The lineages of one graph, in the order they are given, with every answer's parts written once.

    The body for the first *k* families is the same few heading fields and, for each list, the first items of the one
    list over every family (an edge's indices are its ids' places in the whole order, which a prefix keeps): each list
    is written once as JSON items joined by commas (``parts``), with the byte at which each family's items end
    (``ends``), so that an answer of any size is cut from them (:py:func:`body_bytes`) rather than written again.
    """

    organism: str
    content_digest: str
    releases: list[int]
    genes: int
    families: int
    #: Per family in the order given, the number of ids given with it and the families before it (``sizes[0]`` is 0).
    sizes: list[int]
    #: Per list of the body (``ids``, ``family_starts``, ``active``, ``versions``, ``edges``), its items over every
    #: family as JSON joined by commas.
    parts: dict[str, bytes]
    #: Per list, the byte of ``parts`` at which the items of the first *k* families end (``ends[name][0]`` is 0).
    ends: dict[str, list[int]]
    #: Each id's family, by its place in the order given (an id's whole family is one request away).
    family_of: dict[str, int]

    def families_within(self, limit: int) -> int:
        """Return how many families, taken whole in the order, fit in *limit* gene ids (the next would pass it).

        Args:
            limit: The most gene ids.

        Returns:
            int: The families: every *limit* from one family's end to the next one's gives the same number.
        """
        return bisect.bisect_right(self.sizes, limit) - 1


#: The lists of the body, in its order (after the heading fields).
LISTS = ("ids", "family_starts", "active", "versions", "edges")


def active_runs(mask: int, releases: list[int]) -> list[list[int]]:
    """The runs of consecutive graph releases set in an active-release mask, as ``[first, last]``.

    A run is a stretch of the graph's releases, one after the other in *releases*, at each of which the mask is set:
    a release of the graph at which it is not set ends the run, so that an id active again after a gap has two.
    """
    runs: list[list[int]] = []
    open_run = False
    for release in releases:
        if not mask >> release & 1:
            open_run = False
            continue
        if open_run:
            runs[-1][1] = release
        else:
            runs.append([release, release])
            open_run = True
    return runs


def _families(masks: dict[str, int], edges: Iterable[tuple[str, str, int, int]]) -> dict[str, str]:
    """Join the ids an edge joins, through any number of others.

    Args:
        masks: The ids (the keys).
        edges: The edges between ids.

    Returns:
        dict[str, str]: Each id's parent; the root of a family is its smallest id.
    """
    parent = {base: base for base in masks}

    def find(base: str) -> str:
        while parent[base] != base:
            parent[base] = parent[parent[base]]
            base = parent[base]
        return base

    for a, b, _, _ in edges:
        if a in parent and b in parent:
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[max(ra, rb)] = min(ra, rb)
    return parent


def compute(graph: Graph) -> LineagesFile:
    """Read every gene id's lineage from the graph's public interface: the lineages file's content.

    Args:
        graph: The graph.

    Returns:
        LineagesFile: ``layout``, ``organism``, ``content_digest``, ``releases``, ``genes``, then every family in the
        order of the SHA-256 digest of its smallest id, as the body of ``/lineages`` gives families: ``ids``,
        ``family_starts``, ``active``, ``versions`` and ``edges`` (indices into ``ids``).
    """
    start = time.monotonic()
    g = graph.api.graph
    identity = graph.identity()
    releases = [int(r) for r in g.releases]
    masks: dict[str, int] = {}
    versions: dict[str, set[int]] = {}
    edges: dict[tuple[str, str, int, int], float | None] = {}
    for node in g.nodes:
        if not g.is_backbone(node) or g.version(node) in {"Void", "Retired"}:
            continue
        base = g.base_id(node)
        masks[base] = masks.get(base, 0) | g.active_releases(node).mask
        for edge in g.history_edges(node):
            if edge.node == node or g.version(edge.node) in {"Void", "Retired"}:
                continue
            other = g.base_id(edge.node)
            if other == base:
                versions.setdefault(base, set()).add(int(edge.new_release))
                continue
            key = (base, other, int(edge.old_release), int(edge.new_release))
            score = None if math.isnan(edge.weight) else float(edge.weight)
            # Two versions of one id may each have an edge to the other id across the same releases: the best score
            # Ensembl gave between the two ids there is kept.
            if key not in edges or (score is not None and (edges[key] is None or score > edges[key])):  # type: ignore[operator]
                edges[key] = score
    parent = _families(masks, edges)

    def find(base: str) -> str:
        while parent[base] != base:
            base = parent[base]
        return base

    members: dict[str, list[str]] = {}
    for base in masks:
        members.setdefault(find(base), []).append(base)
    family_edges: dict[str, list[tuple[str, str, int, int, float | None]]] = {}
    for (a, b, old, new), score in edges.items():
        if a in parent and b in parent:
            family_edges.setdefault(find(a), []).append((a, b, old, new, score))
    ids: list[str] = []
    family_starts: list[int] = []
    active: list[list[list[int]]] = []
    changes: list[list[int]] = []
    links: list[list[int | float | None]] = []
    for root in sorted(members, key=lambda r: hashlib.sha256(r.encode()).hexdigest()):
        runs = {base: active_runs(masks[base], releases) for base in members[root]}
        # Within a family: by the first release a version of the id is active, then by the id.
        order = sorted(members[root], key=lambda b: (runs[b][0][0] if runs[b] else releases[-1] + 1, b))
        offset = len(ids)
        index = {base: offset + i for i, base in enumerate(order)}
        family_starts.append(offset)
        for base in order:
            ids.append(base)
            active.append(runs[base])
            changes.append(sorted(versions.get(base, ())))
        links.extend(
            [a, b, old, new, score]
            for a, b, old, new, score in sorted(
                (index[a], index[b], old, new, score) for a, b, old, new, score in family_edges.get(root, [])
            )
        )
    log.info("%s: lineages of %d gene ids read in %.1f s.", identity.organism, len(masks), time.monotonic() - start)
    return {
        "layout": FILE_LAYOUT,
        "organism": identity.organism,
        "content_digest": identity.content_digest or "",
        "releases": releases,
        "genes": len(masks),
        "ids": ids,
        "family_starts": family_starts,
        "active": active,
        "versions": changes,
        "edges": links,
    }


def file_bytes(content: LineagesFile) -> bytes:
    """Return the lineages file's bytes: compact JSON, keys sorted, a final line break.

    The same graph always gives the same bytes, so the file's key, named by its content, is the same at every
    publication.

    Args:
        content: As :py:func:`compute` returns it.

    Returns:
        bytes: The file.
    """
    return (json.dumps(content, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def read(path: Path, entry: ManifestGraph) -> LineagesFile:
    """Read a verified lineages file and check that it is of this layout and of the manifest's graph.

    Args:
        path: The file (its size and SHA-256 verified against the manifest).
        entry: The manifest's entry of the graph.

    Returns:
        LineagesFile: The file's content.

    Raises:
        DataError: If it is not a lineages file of this layout, or not of the graph the manifest names.
    """
    key = entry.lineages.key
    start = time.monotonic()
    try:
        content: object = json.loads(path.read_bytes())
    except (OSError, ValueError) as error:
        msg = f"{key}: the lineages file cannot be read ({error}); publish the graphs again (idtrack-web publish)."
        raise DataError(msg) from None
    found = {k: content.get(k) for k in ("layout", "organism", "content_digest")} if isinstance(content, dict) else {}
    expected = {"layout": FILE_LAYOUT, "organism": entry.organism, "content_digest": entry.content_digest}
    if found.get("layout") != FILE_LAYOUT and found.get("organism") == entry.organism:
        msg = (
            f"{key} is a lineages file of layout {found.get('layout')}; this server reads layout {FILE_LAYOUT}, whose "
            "values mean something else; publish the graphs again (idtrack-web publish)."
        )
        raise DataError(msg)
    if found != expected:
        msg = (
            f"{key} is not the lineages file of the manifest's graph in this server's layout: {found} (file), "
            f"{expected} (expected); publish the graphs again (idtrack-web publish)."
        )
        raise DataError(msg)
    read_file = cast("LineagesFile", content)
    log.info("%s: lineages of %d gene ids read from %s in %.2f s.", entry.organism, read_file["genes"], key,
             time.monotonic() - start)  # fmt: skip
    return read_file


def layers(content: LineagesFile) -> dict[str, object]:
    """Count every gene id of a graph by the release that first lists it, at each release: the body of ``/layers``.

    An id belongs to one layer for good, that of its first release, so an id that a release does not list and a later
    one lists again is counted out of its layer in between and back in it after, and is new at neither: the release at
    which it comes back counts it in ``returned``. So a release lists what the one before it lists, and its ``created``
    and ``returned``, without those it lists no more (``retired`` of ``/history``).

    Args:
        content: The lineages file's content (:py:func:`read`).

    Returns:
        dict[str, object]: As :py:class:`idtrack_web_api.schemas.LayersResponse` describes it.
    """
    start = time.monotonic()
    releases = content["releases"]
    place = {release: i for i, release in enumerate(releases)}
    # Per layer, what begins less what ends at each release; the sums along it are the ids listed.
    steps = [[0] * (len(releases) + 1) for _ in releases]
    created = [0] * len(releases)
    returned = [0] * len(releases)
    for runs in content["active"]:
        if not runs:
            continue
        layer = place[runs[0][0]]
        created[layer] += 1
        for first, last in runs:
            steps[layer][place[first]] += 1
            steps[layer][place[last] + 1] -= 1
        for first, _ in runs[1:]:
            returned[place[first]] += 1
    log.info("%s: layers of %d gene ids counted in %.2f s.", content["organism"], sum(created),
             time.monotonic() - start)  # fmt: skip
    return {
        "organism": content["organism"],
        "content_digest": content["content_digest"],
        "releases": releases,
        "genes": sum(created),
        "layers": [
            {"release": release, "created": created[i], "listed": list(itertools.accumulate(steps[i][:-1]))}
            for i, release in enumerate(releases)
        ],
        "returned": returned,
    }


def table(content: LineagesFile) -> Table:
    """Write each list of a lineages file once, family by family in the file's order.

    Args:
        content: The lineages file's content (:py:func:`read`).

    Returns:
        Table: The lineages, ready to give any number of families.
    """
    ids = content["ids"]
    starts = [*content["family_starts"], len(ids)]
    count = len(starts) - 1
    family_of = {ids[place]: family for family in range(count) for place in range(starts[family], starts[family + 1])}
    edges: list[list[object]] = [[] for _ in range(count)]
    for edge in content["edges"]:
        edges[family_of[ids[cast("int", edge[0])]]].append(edge)

    def of_ids(name: Literal["ids", "active", "versions"]) -> Iterator[Sequence[object]]:
        items: Sequence[object] = content[name]
        return (items[starts[family] : starts[family + 1]] for family in range(count))

    lists: dict[str, Iterable[Sequence[object]]] = {
        "ids": of_ids("ids"),
        "family_starts": ([start] for start in starts[:-1]),
        "active": of_ids("active"),
        "versions": of_ids("versions"),
        "edges": edges,
    }
    written = {name: _written(lists[name]) for name in LISTS}
    return Table(
        organism=content["organism"],
        content_digest=content["content_digest"],
        releases=content["releases"],
        genes=content["genes"],
        families=count,
        sizes=starts,
        parts={name: part for name, (part, _) in written.items()},
        ends={name: ends for name, (_, ends) in written.items()},
        family_of=family_of,
    )


#: What stands between two families where a list is written: a string no list holds.
_BETWEEN = "\0"


def _written(families: Iterable[Sequence[object]]) -> tuple[bytes, list[int]]:
    """Write one list over every family, and where each family's items end in it (:py:class:`Table`).

    The list is written once, in one call, with a mark after each family's items, and taken apart at the marks: a call
    for each of the human graph's 120,000 families and five lists took most of the server's start after its graph.

    Args:
        families: Each family's items of the list, in the order given.

    Returns:
        tuple[bytes, list[int]]: The items as JSON joined by commas, and the byte at which those of the first *k*
        families end.
    """
    marked = [item for family in families for item in (*family, _BETWEEN)]
    text = json.dumps(marked, ensure_ascii=False, allow_nan=False, separators=(",", ":"))[1:-1].encode()
    pieces = [piece.strip(b",") for piece in text.split(json.dumps(_BETWEEN).encode())[:-1]]
    ends = [0]
    for piece in pieces:
        ends.append(ends[-1] + len(piece) + (1 if piece and ends[-1] else 0))
    return b",".join(filter(None, pieces)), ends


def family_bytes(table: Table, family: int) -> bytes:
    """Return the body of ``/organisms/{organism}/lineages?id=``: one family alone, its indices counted from its start.

    Args:
        table: The graph's lineages.
        family: The family's place in the order (``Table.family_of`` of one of its ids).

    Returns:
        bytes: As :py:class:`idtrack_web_api.schemas.LineagesResponse` describes it, one family given.
    """
    offset = table.sizes[family]

    def items(name: str) -> list[object]:
        piece = table.parts[name][table.ends[name][family] : table.ends[name][family + 1]].lstrip(b",")
        return cast("list[object]", json.loads(b"[" + piece + b"]"))

    body = {
        "organism": table.organism,
        "content_digest": table.content_digest,
        "releases": table.releases,
        "genes": table.genes,
        "families": table.families,
        "ids": items("ids"),
        "family_starts": [0],
        "active": items("active"),
        "versions": items("versions"),
        "edges": [
            [a - offset, b - offset, old, new, score]
            for a, b, old, new, score in cast("list[tuple[int, int, int, int, float | None]]", items("edges"))
        ],
    }
    return json.dumps(body, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


def body_bytes(table: Table, families: int) -> bytes:
    """Return the body of ``/organisms/{organism}/lineages`` that gives the first *families* families, as JSON.

    The answer to a ``limit`` is this body for :py:meth:`Table.families_within` of it: a function of the families
    given, cut from the lists written once (:py:class:`Table`), so that its cost is that of copying its bytes.

    Args:
        table: The graph's lineages.
        families: How many of the families, in the order, to give.

    Returns:
        bytes: As :py:class:`idtrack_web_api.schemas.LineagesResponse` describes it.
    """
    head = json.dumps(
        {
            "organism": table.organism,
            "content_digest": table.content_digest,
            "releases": table.releases,
            "genes": table.genes,
            "families": table.families,
        },
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
    ).encode()
    lists = b",".join(
        b'"' + name.encode() + b'":[' + table.parts[name][: table.ends[name][families]] + b"]" for name in LISTS
    )
    return head[:-1] + b"," + lists + b"}"
