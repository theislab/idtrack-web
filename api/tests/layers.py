"""What ``/layers`` and ``/history`` of one graph say of each other."""

from __future__ import annotations

import itertools
from typing import Any


def agree_with_the_history(layers: dict[str, Any], history: dict[str, Any]) -> None:
    """Hold the layers of a graph against its history: two counts of the same gene ids, made from different records.

    The layers are counted from the runs of releases that list each id (the lineages file), the history from the
    graph's versions and from Ensembl's creation and retirement markers. At every release the sum over the layers is
    the ids active there, the layer the ids created there, and what the layers lose from the release before is the ids
    retired into it, those that come back set apart.
    """
    releases = layers["releases"]
    assert [row["release"] for row in history["releases"]] == releases
    listed = [sum(layer["listed"][i] for layer in layers["layers"]) for i in range(len(releases))]
    assert listed == [row["genes_active"] for row in history["releases"]]
    created = [layer["created"] for layer in layers["layers"]]
    assert created == [row["created"] for row in history["releases"]]
    assert sum(created) == layers["genes"]
    retired = dict.fromkeys(releases, 0)
    for transition in history["transitions"]:
        retired[transition["to_release"]] += transition["retired"]
    for i, (before, now) in enumerate(itertools.pairwise(listed), start=1):
        assert before + created[i] + layers["returned"][i] - now == retired[releases[i]], releases[i]
    for i, layer in enumerate(layers["layers"]):
        assert layer["listed"][:i] == [0] * i and layer["listed"][i] == layer["created"]
        assert all(0 <= n <= layer["created"] for n in layer["listed"])
