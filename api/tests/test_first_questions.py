"""No visitor's question makes a table of the whole graph: what is made once per process is made before the fork."""

from __future__ import annotations

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from pathlib import Path
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api.guard import is_search
from tests.first_questions import Held, questions

if TYPE_CHECKING:
    from idtrack.api import API

    from idtrack_web_api.graphs import Registry

API_ROOT = Path(__file__).parents[1]
#: What the pig's graphs hold, the cut one and the whole.
PIG = Held("sus_scrofa", ("HSPB1", "HTR2C"), ("ENSSSCG00000029247", "ENSSSCG00000008777"), (80, 82))


def made_by_the_first(root: Path, held: Held) -> dict[str, str]:
    """Return, by kind, what a question makes when it is the first of its kind, in words (a kind not named: nothing).

    Each of a pair is asked first in one fresh process and second in another, and its cost first is held against its own
    cost second. A table is made whichever of the two comes first, so both must show it: half as many lines again, or
    five times the seconds and a twentieth of one at least (a table that no line of Python makes). A module loaded shows
    itself.
    """

    def asked(swapped: int) -> dict[str, list[list[float]]]:
        command = [sys.executable, "-m", "tests.first_questions", str(root), json.dumps(asdict(held)), str(swapped)]
        done = subprocess.run(command, cwd=API_ROOT, capture_output=True, text=True, timeout=300, check=False)
        assert done.returncode == 0, done.stderr[-2000:]
        answers: dict[str, list[list[float]]] = json.loads(done.stdout.splitlines()[-1])
        return answers

    with ThreadPoolExecutor(2) as pool:
        plain, swapped = pool.map(asked, (0, 1))
    made = {}
    for kind, (one, other) in plain.items():
        pairs = ((one, swapped[kind][1]), (swapped[kind][0], other))
        assert {row[0] for pair in pairs for row in pair} == {200}, (kind, pairs)
        lines = min(first[1] / second[1] for first, second in pairs)
        modules = min(first[2] for first, _ in pairs)
        slower = all(first[3] > max(5 * second[3], second[3] + 0.05) for first, second in pairs)
        if lines > 1.5 or modules or slower:
            seconds = ", ".join(f"{first[3]:.3f} s, then {second[3]:.3f} s" for first, second in pairs)
            made[kind] = f"{lines:.1f} times the lines, {modules:.0f} modules; {seconds}"
    return made


def test_every_searching_endpoint_is_asked(openapi: dict[str, Any]) -> None:
    held = {
        operation["operationId"]
        for path, methods in openapi["paths"].items()
        for method, operation in methods.items()
        if is_search(method.upper(), path.replace("{organism}", "pig").replace("{gene}", "GENE"))
    }
    assert {question.operation for pair in questions(PIG).values() for question in pair} == held


def test_no_first_question_makes_what_the_next_finds(cut_store: Path) -> None:
    """Whatever is asked first of its kind costs what it costs after another of its kind."""
    assert made_by_the_first(cut_store, PIG) == {}


@pytest.mark.real
def test_no_first_question_of_a_real_graph_makes_what_the_next_finds(real_pig: tuple[Registry, API, Path]) -> None:
    assert made_by_the_first(real_pig[2], PIG) == {}
