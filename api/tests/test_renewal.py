"""The workers' renewal: a successor stands before a worker stops, and no request is lost by it."""

from __future__ import annotations

import math
import os
import signal
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from typing import TYPE_CHECKING, Any

from idtrack_web_api.arbiter import QUIET_SECONDS, STOPPED_APART_SECONDS, Renewal, RenewingArbiter
from idtrack_web_api.lanes import SINGLE_THREADS
from tests.test_concurrency import GENE, P, batch_of, children_of, get, serving, status_of, until, until_status

if TYPE_CHECKING:
    import pytest


# ---------------------------------------------------------------------------------------------------------------------
# Against the server


def test_no_request_is_lost_while_workers_are_renewed(cut_store: Path) -> None:
    """One worker, renewed after every 60 requests, asked by eight clients for pages, reads and searches at once: every
    request of every client is answered."""
    asked = (
        f"{P}/organisms",
        f"{P}/organisms/pig/convert?identifier=NOT_A_GENE_{{}}",
        "/llms.txt",
        f"{P}/organisms/pig/names-of?gene={GENE}&release={{}}",
    )
    answers: list[int | str] = []
    ends = threading.Event()

    def client(number: int, base: str) -> None:
        i = number
        while not ends.is_set():
            i += 1
            url = asked[i % 4].format(60 + i % 50 if i % 4 == 3 else i)
            try:
                answers.append(get(f"{base}{url}")[0])
            except OSError as error:
                answers.append(repr(error))

    extra = {"IDTRACK_WEB_WORKER_MAX_REQUESTS": "60"}
    with serving(cut_store, 0, 1, boots=None, workers=1, extra=extra) as (base, master):
        first = children_of(master)
        clients = [threading.Thread(target=client, args=(1000 * n, base)) for n in range(8)]
        for one in clients:
            one.start()
        until(lambda: status_of(base)["workers_recycled"] >= 4, 60)
        ends.set()
        for one in clients:
            one.join()
        after = status_of(base)
        assert children_of(master) != first
    assert len(answers) > 200
    assert set(answers) <= {200, 400}, {a for a in answers if a not in (200, 400)}
    assert after["workers_exited"] == 0 and after["requests"]["lost"] == 0


def test_a_renewal_leaves_the_searches_queued_to_the_other_workers(cut_store: Path) -> None:
    """A worker told to stop finishes the searches it runs, and what waits in the queue is searched by its successor."""
    with (
        serving(cut_store, 0, 1, boots=2, workers=1, slow=True, extra={"IDTRACK_WEB_WORKER_MAX_REQUESTS": "8"}) as (
            base,
            master,
        ),
        ThreadPoolExecutor(12) as pool,
    ):
        [old] = children_of(master)
        running = [
            pool.submit(get, f"{base}{P}/organisms/pig/convert?identifier=SLOW6.{'0' * i}", 60)
            for i in range(SINGLE_THREADS)
        ]
        until_status(base, lambda requests: requests["searches_running"] == SINGLE_THREADS)
        for _ in range(8):
            assert get(f"{base}{P}/organisms")[0] == 200
        queued = [
            pool.submit(get, f"{base}{P}/organisms/pig/convert?identifier={GENE}&to_release={r}", 60)
            for r in range(80, 86)
        ]
        began = time.monotonic()
        answers = [f.result() for f in queued]
        assert {status for status, _, _ in answers} == {200}, answers
        assert time.monotonic() - began < 5, "the queued searches waited for the long ones"
        assert not any(f.done() for f in running)
        assert {f.result()[0] for f in running} == {200}
        until(lambda: old not in children_of(master))
        assert len(children_of(master)) == 1


def test_a_worker_ends_its_lists_before_its_successor_is_made(cut_store: Path) -> None:
    """So that two workers stand together only for a moment; what is short is answered meanwhile, and a list that comes
    is searched by the successor."""
    extra = {"IDTRACK_WEB_WORKER_MAX_REQUESTS": "8"}
    with (
        serving(cut_store, 0, 1, boots=2, workers=1, slow=True, extra=extra) as (base, master),
        ThreadPoolExecutor(3) as pool,
    ):
        [old] = children_of(master)
        a_list = pool.submit(batch_of, base, ["SLOW5"], 90)
        wide = pool.submit(get, f"{base}{P}/organisms/pig/convert/each-database?identifier=SLOW0.5", 60)
        until_status(base, lambda requests: requests["searches_running"] == 2)
        for _ in range(8):
            assert get(f"{base}{P}/organisms")[0] == 200
        time.sleep(1.5)  # the master looks every second
        later = pool.submit(batch_of, base, [GENE], 91)
        while not (a_list.done() and wide.done()):
            assert children_of(master) == [old]
            began = time.monotonic()
            assert get(f"{base}{P}/organisms/pig/convert?identifier={GENE}&to_release=90")[0] == 200
            assert time.monotonic() - began < 3  # beside a list of five seconds, also on a machine with other work
        assert (a_list.result()[1], wide.result()[0], later.result()[1]) == (200, 200, 200)
        until(lambda: len(children_of(master)) == 1 and old not in children_of(master))
        assert status_of(base)["workers_exited"] == 0


def test_refusals_do_not_bring_a_worker_nearer_to_its_renewal(cut_store: Path) -> None:
    """A client over its allowances costs the others no worker's start, however often it asks."""
    extra = {"IDTRACK_WEB_WORKER_MAX_REQUESTS": "12"}
    with serving(cut_store, 1, 2, boots=2, workers=1, extra=extra) as (base, master):
        [old] = children_of(master)
        asked = [get(f"{base}{P}/organisms/pig/convert?identifier=NOT_A_GENE_{i}")[0] for i in range(60)]
        assert asked.count(429) >= 55, asked
        time.sleep(2.5)  # the master looks every second
        assert children_of(master) == [old]
        for _ in range(12):
            assert get(f"{base}{P}/organisms")[0] == 200
        until(lambda: old not in children_of(master))


def test_a_worker_is_renewed_after_a_search_was_stopped(cut_store: Path) -> None:
    """The site answers at every moment of it."""
    extra = {"IDTRACK_WEB_REQUEST_SECONDS": "1"}
    with serving(cut_store, 0, 1, boots=2, workers=1, slow=True, extra=extra) as (base, master):
        [old] = children_of(master)
        status, headers, body = get(f"{base}{P}/organisms/pig/convert?identifier=SLOW30", 60)
        assert (status, headers["retry-after"]) == (503, "5") and b"request_budget_exceeded" in body

        def renewed() -> bool:
            assert get(f"{base}{P}/organisms")[0] == 200
            return old not in children_of(master)

        until(renewed)
        after = status_of(base)
    assert (after["workers_recycled"], after["workers_exited"]) == (1, 0)


def test_stopped_searches_renew_a_worker_once_a_minute_at_most(cut_store: Path) -> None:
    """A client whose searches are stopped one after another costs the others one start of a worker, not one each."""
    extra = {"IDTRACK_WEB_REQUEST_SECONDS": "0.2"}
    with serving(cut_store, 0, 1, boots=2, workers=1, slow=True, extra=extra) as (base, master):
        [old] = children_of(master)
        for i in range(8):
            assert get(f"{base}{P}/organisms/pig/convert?identifier=SLOW30.{'0' * i}", 60)[0] == 503
        until(lambda: old not in children_of(master) and len(children_of(master)) == 1)
        renewed = children_of(master)
        for i in range(8, 12):
            assert get(f"{base}{P}/organisms/pig/convert?identifier=SLOW30.{'0' * i}", 60)[0] == 503
        time.sleep(3)  # the master looks every second
        assert children_of(master) == renewed
        assert status_of(base)["workers_recycled"] == 1


def test_the_site_answers_again_beside_a_worker_that_hangs(cut_store: Path) -> None:
    """Within seconds, and what the worker held is answered when it goes on."""
    with serving(cut_store, 0, 1, boots=2, workers=1) as (base, master), ThreadPoolExecutor(1) as pool:
        [old] = children_of(master)
        os.kill(old, signal.SIGSTOP)
        try:
            began = time.monotonic()
            asked = pool.submit(get, f"{base}{P}/organisms", 60)
            until(lambda: len(children_of(master)) == 2)
            assert get(f"{base}{P}/organisms", 20)[0] == 200
            assert time.monotonic() - began < 15  # it would be killed after 30
        finally:
            os.kill(old, signal.SIGCONT)
        assert asked.result()[0] == 200
        until(lambda: old not in children_of(master))
        assert status_of(base)["workers_exited"] == 0


def test_the_kernel_ends_a_worker_before_the_master(cut_store: Path) -> None:
    with serving(cut_store, 0, 1) as (_, master):

        def score(pid: int) -> int:
            return int(Path(f"/proc/{pid}/oom_score_adj").read_text())

        # The master keeps the score it was started with (a runner of tests may give one); a worker's is higher.
        assert score(master) == score(os.getpid())
        assert [score(pid) for pid in children_of(master)] == [min(1000, score(master) + 500)] * 2


# ---------------------------------------------------------------------------------------------------------------------
# The master's rule, alone


class Master(RenewingArbiter):
    """The master with workers that are no processes."""

    def __init__(self, wanted: int) -> None:
        self.cfg = SimpleNamespace(graceful_timeout=40, nworkers_changed=lambda *_: None)
        self.log = SimpleNamespace(warning=lambda *_: None)
        self.WORKERS: dict[int, Any] = {}
        self.killed: list[tuple[int, int]] = []
        self._num_workers = wanted
        self._stopped_at = -math.inf
        self.refused = False
        self.forks = 0

    def spawn_worker(self) -> int:
        if self.refused:
            raise OSError
        self.forks += 1
        heart = SimpleNamespace(last_update=time.monotonic)
        self.WORKERS[self.forks] = SimpleNamespace(age=self.forks, renewal=Renewal(), tmp=heart)
        return self.forks

    def kill_worker(self, pid: int, sig: int) -> None:
        self.killed.append((pid, sig))

    def look(self, *standing: int, busy: tuple[int, ...] = ()) -> list[tuple[int, int]]:
        """Let some workers stand, look at them all, and return what was killed at this look.

        A worker told to end its lists and long searches has none by the end of the look, but for the *busy* ones.
        """
        for pid in standing:
            self.WORKERS[pid].renewal.stand()
        self.killed = []
        self.manage_workers()
        for pid, worker in self.WORKERS.items():
            if worker.renewal.ending:
                worker.renewal.tell_ended(pid not in busy)
        return self.killed


def test_a_quiet_worker_has_a_successor_beside_it() -> None:
    master = Master(1)
    master.look()
    master.look(1)
    last = time.monotonic() - QUIET_SECONDS
    master.WORKERS[1].tmp.last_update = lambda: last
    assert master.look() == [] and list(master.WORKERS) == [1, 2]
    assert master.look(2) == [(1, signal.SIGTERM)]
    assert master.look() == [] and list(master.WORKERS) == [1, 2]


def test_a_worker_that_was_only_slow_loses_nothing() -> None:
    """It speaks again before its successor stands: one of the two stops in its order, and none is killed."""
    master = Master(1)
    master.look()
    master.look(1)
    master.WORKERS[1].tmp.last_update = lambda: 0.0
    master.look()
    master.WORKERS[1].tmp.last_update = time.monotonic
    assert master.look() == [] and list(master.WORKERS) == [1, 2]
    assert master.look(2) == [(1, signal.SIGTERM)]


def test_a_successor_stands_before_its_worker_stops() -> None:
    master = Master(1)
    assert master.look() == [] and list(master.WORKERS) == [1]
    assert master.look(1) == []
    assert not master.WORKERS[1].renewal.ending
    master.WORKERS[1].renewal.ask("a test")
    assert master.look(busy=(1,)) == [] and list(master.WORKERS) == [1]
    assert master.WORKERS[1].renewal.ending
    assert master.look() == [] and list(master.WORKERS) == [1]  # a list ran in it until now
    assert master.look() == [] and list(master.WORKERS) == [1, 2]
    assert master.look() == [] and list(master.WORKERS) == [1, 2]  # not before the successor stands
    assert master.look(2) == [(1, signal.SIGTERM)]
    assert master.look() == [] and list(master.WORKERS) == [1, 2]  # told once
    del master.WORKERS[1]
    assert master.look() == [] and list(master.WORKERS) == [2]


def test_a_worker_whose_long_searches_do_not_end_is_renewed_beside_them(monkeypatch: pytest.MonkeyPatch) -> None:
    """In the time a stopping worker has."""
    master = Master(1)
    master.look()
    master.look(1)
    master.WORKERS[1].renewal.ask("a test")
    master.look(busy=(1,))
    master.WORKERS[1].tmp.last_update = lambda: math.inf  # it gives its signs all the while
    now = time.monotonic()
    monkeypatch.setattr(time, "monotonic", lambda: now + 39)
    assert master.look(busy=(1,)) == [] and list(master.WORKERS) == [1]
    monkeypatch.setattr(time, "monotonic", lambda: now + 41)
    master.look(busy=(1,))
    assert list(master.WORKERS) == [1, 2]
    assert master.look(2, busy=(1,)) == [(1, signal.SIGTERM)]


def test_a_worker_that_hangs_while_it_ends_its_searches_has_a_successor_at_once() -> None:
    master = Master(1)
    master.look()
    master.look(1)
    master.WORKERS[1].renewal.ask("a test")
    master.look(busy=(1,))
    master.WORKERS[1].tmp.last_update = lambda: 0.0
    assert master.look(busy=(1,)) == [] and list(master.WORKERS) == [1, 2]
    assert master.look(2, busy=(1,)) == [(1, signal.SIGTERM)]


def test_a_successor_that_dies_is_replaced() -> None:
    master = Master(1)
    master.look()
    master.look(1)
    master.WORKERS[1].renewal.ask("a test")
    master.look()
    master.look()
    del master.WORKERS[2]
    assert master.look() == [] and list(master.WORKERS) == [1, 3]
    assert master.look(3) == [(1, signal.SIGTERM)]


def test_workers_are_renewed_one_at_a_time() -> None:
    master = Master(3)
    master.look()
    master.look(1, 2, 3)
    for pid in (1, 2, 3):
        master.WORKERS[pid].renewal.ask("a test")
    master.look()
    assert [master.WORKERS[pid].renewal.ending for pid in (1, 2, 3)] == [True, False, False]
    master.look()
    assert list(master.WORKERS) == [1, 2, 3, 4]
    assert master.look(4) == [(1, signal.SIGTERM)]
    assert master.look() == [] and len(master.WORKERS) == 4  # the first has not ended yet
    assert not master.WORKERS[2].renewal.ending
    del master.WORKERS[1]
    master.look()
    master.look()
    assert list(master.WORKERS) == [2, 3, 4, 5]
    assert master.look(5) == [(2, signal.SIGTERM)]


def test_renewals_after_stopped_searches_are_kept_apart(monkeypatch: pytest.MonkeyPatch) -> None:
    """The first at once, the next a minute later, whichever worker asks; one that is due for another reason does not
    wait for it."""
    now = time.monotonic()
    monkeypatch.setattr(time, "monotonic", lambda: now)
    master = Master(2)
    master.look()
    master.look(1, 2)
    for pid in (1, 2):
        master.WORKERS[pid].renewal.ask_after_a_stop()
    master.look()
    master.look()
    assert master.look(3) == [(1, signal.SIGTERM)]
    del master.WORKERS[1]
    now += STOPPED_APART_SECONDS - 1
    assert master.look() == [] and list(master.WORKERS) == [2, 3]
    now += 1
    master.look()
    master.look()
    assert master.look(4) == [(2, signal.SIGTERM)]
    del master.WORKERS[2]
    master.WORKERS[3].renewal.ask_after_a_stop()
    master.WORKERS[4].renewal.ask("a test")
    master.look()
    master.look()
    assert master.look(5) == [(4, signal.SIGTERM)]


def test_a_missing_worker_is_replaced_at_once_and_a_refused_fork_is_tried_again() -> None:
    master = Master(2)
    master.look()
    master.look(1, 2)
    del master.WORKERS[1]
    master.refused = True  # no memory for a process now
    assert master.look() == [] and list(master.WORKERS) == [2]
    master.refused = False
    master.look()
    assert list(master.WORKERS) == [2, 3]


def test_a_worker_that_does_not_end_is_killed(monkeypatch: pytest.MonkeyPatch) -> None:
    master = Master(1)
    master.look()
    master.look(1)
    master.WORKERS[1].renewal.ask("a test")
    master.look()
    master.look()
    master.look(2)
    now = time.monotonic()
    monkeypatch.setattr(time, "monotonic", lambda: now + 41)
    assert master.look() == [(1, signal.SIGKILL)]


def test_the_oldest_of_too_many_workers_stop() -> None:
    master = Master(3)
    master.look()
    master.look(1, 2, 3)
    master.num_workers = 2
    assert master.look() == [(1, signal.SIGTERM)]


def test_a_renewal_is_told_across_the_fork() -> None:
    renewal = Renewal()
    pid = os.fork()
    if pid == 0:
        renewal.stand()
        renewal.ask("a test")
        while not renewal.ending:
            time.sleep(0.01)
        renewal.tell_ended(ended=True)
        os._exit(0)
    until(lambda: renewal.stands and renewal.asked)
    before = renewal.ended
    renewal.end_lasting(time.monotonic())
    os.waitpid(pid, 0)
    assert (before, renewal.ended, renewal.told_to_stop) == (False, True, None)
