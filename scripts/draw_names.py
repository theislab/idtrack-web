"""Draw names from a graph by rule, for the check of what the pages say of them (``npm run told``, ``web/scripts``).

    python scripts/draw_names.py <graph file> <out.json> [--each 60] [--seed 7]

Every name, number and accession of the graph is drawn in a random order fixed by the seed, and put to the kinds of
:py:data:`KINDS` that it is of, by what the graph records of it, until each kind has as many as asked. No name is chosen
by hand. The file holds, per kind, its names in the order drawn. Needs IDTrack (the environment of the api's tests).
"""

from __future__ import annotations

import argparse
import json
import random
import re
from pathlib import Path
from typing import TYPE_CHECKING

from idtrack.api import API
from idtrack.ids import public_name
from idtrack.organisms import SYMBOL_DATABASES

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from idtrack.results import NameMatch


class Known:
    """What a graph records of a name, by the gene IDs without version that had it."""

    def __init__(
        self, name: str, matches: Iterable[NameMatch], authorities: tuple[str, ...], last: int, *, parent: bool
    ) -> None:
        """Read the matches of a name.

        Args:
            name: The name.
            matches: What ``TheGraph.genes_named`` gives of it.
            authorities: The databases of the organism's symbols.
            last: The graph's last release, its today.
            parent: Whether the name is that of another gene with ``P`` and a number at its end.
        """
        held = [(match.gene.split(".")[0], match) for match in matches]
        given = [(gene, match) for gene, match in held if match.database in authorities and not match.synonym]
        self.is_number = name.isdigit()
        self.beside_parent = parent
        self.genes = {gene for gene, _ in held}
        self.bearers = {gene for gene, _ in given}
        self.synonyms = {gene for gene, match in held if match.synonym}
        self.today = len({gene for gene, match in given if last in match.releases})


#: What a name can be, by the genes that had it: a kind to its rule, over what is known of the name.
KINDS: dict[str, Callable[[Known], bool]] = {
    "a symbol that several genes had, one after the other": lambda k: len(k.bearers) > 1 and k.today == 1,
    "a symbol that several genes have": lambda k: k.today > 1,
    "a symbol that several genes had, and none has": lambda k: len(k.bearers) > 1 and not k.today,
    "a former symbol of one gene": lambda k: len(k.bearers) == 1 and not k.today,
    "a symbol of one gene and a synonym of another": lambda k: k.today == 1 and bool(k.synonyms - k.bearers),
    "a symbol of one gene alone": lambda k: k.genes == k.bearers and len(k.bearers) == 1 and k.today == 1,
    "a synonym of one gene": lambda k: not k.bearers and len(k.synonyms) == 1,
    "a synonym of several genes": lambda k: not k.bearers and len(k.synonyms) > 1,
    "a name that the authority never gave": lambda k: not k.bearers and bool(k.genes - k.synonyms) and not k.is_number,
    "a name beside its parent's, as a pseudogene is named": lambda k: bool(k.bearers) and k.beside_parent,
    "a number of a gene": lambda k: k.is_number,
}


def main() -> None:
    """Draw the names of the graph named on the command line."""
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("graph", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--each", type=int, default=60, help="how many names of each kind")
    parser.add_argument("--seed", type=int, default=7)
    asked = parser.parse_args()
    graph = API.load(str(asked.graph)).graph
    last = max(graph.releases)
    authorities = SYMBOL_DATABASES.get(graph.organism or "", ())
    names = sorted({public_name(node) for node in graph.nodes if graph.node_type(node) == "external"})
    known = set(names)
    random.Random(asked.seed).shuffle(names)  # noqa: S311 (a draw that anyone can repeat)
    drawn: dict[str, list[str]] = {kind: [] for kind in KINDS}
    for name in names:
        open_kinds = [kind for kind, found in drawn.items() if len(found) < asked.each]
        if not open_kinds:
            break
        matches = graph.genes_named(name)
        if not matches:
            continue
        parent = re.fullmatch(r"(.*[A-Z0-9])P\d{0,3}", name)
        one = Known(name, matches, authorities, last, parent=parent is not None and parent[1] in known)
        for kind in open_kinds:
            if KINDS[kind](one):
                drawn[kind].append(name)
    asked.out.write_text(json.dumps({"release": last, "names": drawn}, indent=1) + "\n", encoding="utf-8")
    for kind, found in drawn.items():
        print(f"{len(found):4d}  {kind}")


if __name__ == "__main__":
    main()
