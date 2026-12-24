"""The search threads of a worker: lists and single searches apart, and an end to every search."""

from __future__ import annotations

import asyncio
import functools
import random
import re
import sys
import threading
import time
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import lanes as lanes_module
from idtrack_web_api.adapter import ConversionArguments, Graph
from idtrack_web_api.lanes import KINDS, QUEUES, Lanes, StoppedError, has_room, kind_of
from tests.conftest import API_ROOT, registry_of
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient

    from idtrack_web_api.config import Settings
    from idtrack_web_api.graphs import Registry
    from idtrack_web_api.lanes import Kind

P = "/api/v1"
GENE = "ENSSSCG00000040076.1"


def work_for(seconds: float, answer: str = "done") -> Callable[[], str]:
    """Return a search that computes for some seconds of its own time, holding the interpreter as a search does."""

    def work() -> str:
        end = time.thread_time() + seconds
        while time.thread_time() < end:
            pass
        return answer

    return work


async def searched(lanes: Lanes, kind: Any, work: Callable[[], Any], budget: float = 30.0, **more: Any) -> Any:
    gone = more.get("gone") or threading.Event()
    return await lanes[kind].search("a-request", work, budget, gone, more.get("on_change", lambda _began: None))


def test_a_join_never_stands_before_a_list_nor_a_list_before_a_join() -> None:
    async def run() -> None:
        lanes = Lanes(8)
        for long, short in (("join", "list"), ("list", "join")):
            first = asyncio.create_task(searched(lanes, long, work_for(1.5)))
            await asyncio.sleep(0.05)
            await searched(lanes, short, work_for(0.02))
            assert not first.done()
            await first
        lanes.close()

    asyncio.run(run())


def test_a_list_never_stands_before_a_single_search() -> None:
    async def run() -> tuple[float, float]:
        lanes = Lanes(8)
        listed = asyncio.create_task(searched(lanes, "list", work_for(1.5)))
        second = asyncio.create_task(searched(lanes, "list", work_for(0.1)))
        await asyncio.sleep(0.05)
        began = time.monotonic()
        await searched(lanes, "single", work_for(0.02))
        single = time.monotonic() - began
        assert not listed.done() and not second.done()
        await asyncio.gather(listed, second)
        lanes.close()
        return single, time.monotonic() - began

    single, both = asyncio.run(run())
    assert single < 0.5 < both


def test_a_long_single_search_leaves_a_thread_for_the_others() -> None:
    async def run() -> None:
        lanes = Lanes(8)
        long = asyncio.create_task(searched(lanes, "single", work_for(1.0)))
        for _ in range(5):
            assert await searched(lanes, "single", work_for(0.01)) == "done"
        assert not long.done()
        await long
        lanes.close()

    asyncio.run(run())


def test_a_search_over_its_budget_is_stopped_and_the_thread_goes_on() -> None:
    told = []

    async def run() -> float:
        lanes = Lanes(8)
        lanes.on_stopped = lambda: told.append("stopped")
        changes: list[bool] = []
        began = time.monotonic()
        with pytest.raises(StoppedError) as caught:
            await searched(lanes, "list", work_for(20), 0.2, on_change=changes.append)
        seconds = time.monotonic() - began
        assert caught.value.reason == "budget" and 0.2 <= caught.value.seconds < 2
        assert changes == [True, False] and lanes["list"].held == 0
        assert await searched(lanes, "list", work_for(0.3)) == "done"
        lanes.close()
        return seconds

    assert asyncio.run(run()) < 2
    assert told == ["stopped"]


def test_the_budget_is_the_searchs_own_time() -> None:
    """What others compute beside a search, and what it waits, is none of its budget."""

    async def run() -> None:
        lanes = Lanes(8)
        beside = asyncio.create_task(searched(lanes, "single", work_for(1.5)))
        # Stands about twice as long as its budget: past it on the clock, and far from the bound of last resort, so
        # that a machine at work on other things does not reach that one.
        assert await searched(lanes, "list", work_for(1.0), 1.0) == "done"
        await beside
        lanes.close()

    asyncio.run(run())


def test_a_search_that_does_not_compute_is_bounded_on_the_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lanes_module, "PATIENCE_SECONDS", 0.2)

    async def run() -> float:
        lanes = Lanes(8)
        began = time.monotonic()
        with pytest.raises(StoppedError):
            await searched(lanes, "single", lambda: time.sleep(4), 0.1)
        return time.monotonic() - began

    assert asyncio.run(run()) < 2  # a call that cannot be interrupted: answered without it


def test_a_search_whose_client_has_gone_is_stopped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lanes_module, "GONE_SECONDS", 0.3)

    async def run() -> float:
        lanes = Lanes(8)
        gone = threading.Event()
        gone.set()
        assert await searched(lanes, "single", work_for(0.1), gone=gone) == "done"  # a short one ends by itself
        began = time.monotonic()
        with pytest.raises(StoppedError) as caught:
            await searched(lanes, "single", work_for(20), gone=gone)
        assert caught.value.reason == "gone"
        lanes.close()
        return time.monotonic() - began

    assert asyncio.run(run()) < 2


def test_a_stop_that_is_swallowed_is_raised_again(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lanes_module, "PATIENCE_SECONDS", 0.2)
    swallowed = []

    def stubborn() -> None:
        try:
            work_for(20)()
        except BaseException:  # noqa: BLE001 - what the test is of
            swallowed.append(1)
        work_for(20)()

    async def run() -> None:
        lanes = Lanes(8)
        with pytest.raises(StoppedError):
            await searched(lanes, "list", stubborn, 0.1)
        assert await searched(lanes, "list", work_for(0.1)) == "done"  # the thread is free again
        lanes.close()

    began = time.monotonic()
    asyncio.run(run())
    assert swallowed == [1] and time.monotonic() - began < 5


def test_an_error_of_a_search_is_its_requests() -> None:
    def fails() -> None:
        msg = "no search"
        raise ValueError(msg)

    def leaves() -> None:
        raise SystemExit(3)

    async def run() -> None:
        lanes = Lanes(8)
        with pytest.raises(ValueError, match="no search"):
            await searched(lanes, "single", fails)
        with pytest.raises(RuntimeError, match="SystemExit"):
            await searched(lanes, "single", leaves)
        assert await searched(lanes, "single", work_for(0.0)) == "done"
        lanes.close()

    asyncio.run(run())


def test_a_stop_never_reaches_the_next_search(monkeypatch: pytest.MonkeyPatch) -> None:
    """Searches that end just as they are stopped: each ends once, stopped or done, and the one after it is whole."""
    monkeypatch.setattr(lanes_module, "GRACE_SECONDS", 0.0)
    monkeypatch.setattr(lanes_module, "WATCH_SECONDS", 0.0005)
    draw = random.Random(5)
    ends = {"done": 0, "stopped": 0}

    async def run() -> None:
        lanes = Lanes(1000)

        async def pair() -> None:
            first = searched(lanes, "list", work_for(draw.uniform(0.0035, 0.0055)), 0.004)
            after = asyncio.create_task(searched(lanes, "list", work_for(0.0005, "whole")))
            try:
                assert await first == "done"
                ends["done"] += 1
            except StoppedError:
                ends["stopped"] += 1
            assert await after == "whole"

        for _ in range(400):
            await pair()
        assert lanes["list"].held == 0 and not lanes["list"].running
        lanes.close()

    interval = sys.getswitchinterval()
    sys.setswitchinterval(0.0001)  # the event loop looks in the middle of so short a search
    try:
        asyncio.run(run())
    finally:
        sys.setswitchinterval(interval)
    assert sum(ends.values()) == 400 and min(ends.values()) > 20, ends


# ---------------------------------------------------------------------------------------------------------------------
# The endpoints


def compute(*_: Any, **__: Any) -> None:
    """Compute for ten seconds in place of a call of IDTrack."""
    work_for(10)()


LISTS = {"a": [GENE], "b": [GENE]}


@pytest.mark.parametrize(
    ("call", "method", "path", "sent", "progress"),
    [
        ("convert", "GET", "convert", {"identifier": GENE}, None),
        ("convert", "GET", "convert/each-database", {"identifier": GENE}, "databases"),
        ("verify_evidence", "GET", "convert/evidence-check", {"identifier": GENE}, None),
        ("genes_named", "GET", "genes-named", {"name": "INS"}, None),
        ("genes_around", "GET", "genes-around", {"genes": GENE}, None),
        ("names_of", "GET", "names-of", {"gene": GENE}, None),
        ("gene_page", "GET", f"genes/{GENE}", {}, None),
        ("convert_many", "POST", "convert/batch", {"identifiers": [GENE]}, "identifiers"),
        ("date_list", "POST", "dating", {"identifiers": [GENE]}, None),
        ("join", "POST", "join", LISTS, None),
    ],
)
def test_every_search_ends_at_the_requests_budget(
    make_client: Callable[..., TestClient],
    monkeypatch: pytest.MonkeyPatch,
    call: str,
    method: str,
    path: str,
    sent: dict[str, Any],
    progress: str | None,
) -> None:
    client = make_client(rate_per_minute=0, request_seconds=0.2, search_seconds=0.2)
    monkeypatch.setattr(Graph, call, compute)
    began = time.monotonic()
    url = f"{P}/organisms/pig/{path}"
    response = client.get(url, params=sent) if method == "GET" else client.post(url, json=sent)
    assert time.monotonic() - began < 3
    assert response.status_code == 503, response.text
    error = response.json()["error"]
    assert error["code"] == "request_budget_exceeded" and error["retry_after"] == 5
    if progress is None:
        assert error["progress"] is None and "0.2 s" in error["message"]
    else:
        assert error["progress"]["items"] == progress and error["progress"]["answered"] == 0
    if call == "join":
        assert "idtrack join" in error["message"]
    monkeypatch.undo()
    assert client.get(f"{P}/organisms/pig/convert", params={"identifier": GENE}).status_code == 200


def test_a_batch_says_how_far_it_came(make_client: Callable[..., TestClient], monkeypatch: pytest.MonkeyPatch) -> None:
    client = make_client(rate_per_minute=0, request_seconds=1.0, search_seconds=1.0)
    convert_many = Graph.convert_many

    def third_computes(self: Graph, identifiers: list[str], *arguments: Any) -> Any:
        if identifiers == ["C"]:
            compute()
        return convert_many(self, identifiers, *arguments)

    monkeypatch.setattr(Graph, "convert_many", third_computes)
    response = client.post(f"{P}/organisms/pig/convert/batch", json={"identifiers": ["A", "B", "C", "D"]})
    assert response.json()["error"]["progress"] == {"answered": 2, "of": 4, "items": "identifiers"}


def test_a_client_is_charged_its_searches_own_time(
    make_client: Callable[..., TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Waiting inside a search (for the interpreter, for a core) is not the client's."""
    client = make_client(rate_per_minute=60, rate_burst=60, rate_search_seconds=1.0, rate_search_burst_seconds=10.0)
    names_of = Graph.names_of

    def late(self: Graph, *arguments: Any) -> Any:
        time.sleep(1.5)
        return names_of(self, *arguments)

    monkeypatch.setattr(Graph, "names_of", late)
    response = client.get(f"{P}/organisms/pig/names-of", params={"gene": GENE})
    assert response.status_code == 200
    balance = next(p for p in response.headers["ratelimit"].split(", ") if p.startswith('"search_seconds"'))
    response = client.get(f"{P}/organisms/pig/names-of", params={"gene": GENE, "release": 100})
    balance = next(p for p in response.headers["ratelimit"].split(", ") if p.startswith('"search_seconds"'))
    assert int(balance.split(";r=")[1].split(";")[0]) >= 9


def counted(work: Callable[[], Any], at: int = -1, then: Callable[[], None] = lambda: None) -> tuple[Any, int]:
    """Return what some work returns and the lines of Python it ran, and do something as it begins one of them."""
    lines = 0

    def count(_frame: Any, event: str, _argument: Any) -> Any:
        nonlocal lines
        if event == "line":
            lines += 1
            if lines == at:
                then()
        return count

    sys.settrace(count)
    try:
        return work(), lines
    finally:
        sys.settrace(None)


# Raised while the interpreter clears an object away, a stop is told on the error stream alone and lost: the event loop
# raises it again, and the search ends all the same.
@pytest.mark.filterwarnings("ignore::pytest.PytestUnraisableExceptionWarning")
def test_a_search_broken_off_anywhere_changes_no_later_answer(cut_settings: Settings, cut_registry: Registry) -> None:
    """Conversions stopped at points spread over their work leave the graph's caches as they would be: every answer
    after them is the one of a graph in which nothing was stopped."""
    broken = registry_of(cut_settings).graphs["sus_scrofa"].graph
    sound = cut_registry.graphs["sus_scrofa"].graph
    names = sample_identifiers(broken.api, 1000)
    asked = [
        (
            name,
            ConversionArguments(
                from_release=None,
                to_release=release,
                to_database=None,
                from_database=None,
                explain=True,
                inference=True,
            ),
        )
        for name in names
        for release in (80, 90, 100, 116)
    ]
    chance = random.Random(3)
    chance.shuffle(asked)
    stopped: list[Any] = []

    async def go() -> None:
        lanes = Lanes(4)

        def stop() -> None:
            for one in tuple(lanes["single"].running):
                one.stop("gone")

        for name, arguments in asked[:100]:
            _, lines = counted(functools.partial(sound.convert, name, arguments, 30))
            work = functools.partial(broken.convert, name, arguments, 30)
            listed = threading.Event()  # among the running searches: only such a one can be stopped

            def search(listed: threading.Event = listed, work: Any = work, at: int = chance.randint(1, lines)) -> Any:
                assert listed.wait(30)
                return counted(work, at, stop)

            try:
                await searched(lanes, "single", search, on_change=lambda _began, listed=listed: listed.set())
            except StoppedError:
                stopped.append((name, arguments))
        lanes.close()

    asyncio.run(go())
    assert len(stopped) >= 80
    for name, arguments in [*stopped, *asked[:: len(asked) // 300]]:
        assert broken.convert(name, arguments, 30) == sound.convert(name, arguments, 30), name


@pytest.mark.parametrize(
    ("method", "path", "kind"),
    [
        ("GET", "/api/v1/organisms/pig/convert", "single"),
        ("GET", "/api/v1/organisms/pig/genes-named", "single"),
        ("GET", "/api/v1/organisms/pig/convert/each-database", "long"),
        ("POST", "/api/v1/organisms/pig/convert/batch", "list"),
        ("POST", "/api/v1/organisms/pig/dating", "list"),
        ("POST", "/api/v1/organisms/pig/join", "join"),
    ],
)
def test_the_kind_of_a_search_follows_what_it_asks(method: str, path: str, kind: Kind) -> None:
    assert kind_of(method, path) == kind


def test_a_long_kind_leaves_a_thread_of_its_lane() -> None:
    """Two conversions may run at once, or one beside an identifier in every database; lists stand apart."""
    idle: dict[Kind, int] = {"single": 0, "long": 0, "list": 0, "join": 0}
    assert all(has_room(kind, idle) for kind in KINDS)
    one_long = {**idle, "long": 1}
    assert [has_room(kind, one_long) for kind in KINDS] == [True, False, True, True]
    full = {**idle, "single": 1, "long": 1}
    assert [has_room(kind, full) for kind in KINDS] == [False, False, True, True]
    listing = {**idle, "list": 1}
    assert [has_room(kind, listing) for kind in KINDS] == [True, True, False, True]
    joining = {**idle, "join": 1}
    assert [has_room(kind, joining) for kind in KINDS] == [True, True, True, False]


def test_the_documents_count_the_queues_as_they_are() -> None:
    """README.md and SETUP.md say how many queues of searches the workers share."""
    number = ("no", "one", "two", "three", "four", "five", "six")[len(KINDS)]
    assert set(QUEUES) == set(KINDS)
    for name in ("README.md", "SETUP.md"):
        text = (API_ROOT.parent / name).read_text(encoding="utf-8")
        said = re.findall(r"(\w+) queues the workers share", text)
        assert said and set(said) == {number}, name
