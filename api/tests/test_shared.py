"""The lock the server's processes share: held by one at a time, and by no process that ended."""

from __future__ import annotations

import multiprocessing
import os
import signal
import threading
import time
from typing import Any

import pytest

from idtrack_web_api.shared import SharedLock

FORK = multiprocessing.get_context("fork")


def hold_for_ever(lock: SharedLock, held: Any) -> None:
    """Take the lock and keep it (a process of its own, which the test kills)."""
    with lock:
        held.set()
        time.sleep(600)


def killed_holding(lock: SharedLock, *, collected: bool = True) -> multiprocessing.process.BaseProcess:
    """Return a process that was killed while it held the lock."""
    held = FORK.Event()
    process = FORK.Process(target=hold_for_ever, args=(lock, held))
    process.start()
    assert held.wait(20)
    assert process.pid is not None
    os.kill(process.pid, signal.SIGKILL)
    if collected:
        process.join()
    return process


@pytest.mark.parametrize("collected", [True, False])
def test_a_lock_held_by_a_killed_process_is_free(*, collected: bool) -> None:
    lock = SharedLock()
    process = killed_holding(lock, collected=collected)
    with lock.trying(5) as held:
        assert held
    process.join()


def test_a_lock_of_a_living_holder_is_waited_for() -> None:
    lock = SharedLock()
    held = FORK.Event()
    process = FORK.Process(target=hold_for_ever, args=(lock, held))
    process.start()
    try:
        assert held.wait(20)
        began = time.monotonic()
        with lock.trying(0.3) as mine:
            assert not mine
        assert time.monotonic() - began >= 0.3
        with lock.trying(0.0) as mine:
            assert not mine
    finally:
        process.kill()
        process.join()


def add_ones(lock: SharedLock, count: Any, times: int, threads: int) -> None:
    """Add to a shared number from several threads, reading and writing it apart, so that two at once would lose one."""

    def add() -> None:
        for _ in range(times):
            with lock:
                read = count.value
                time.sleep(0)
                count.value = read + 1

    adding = [threading.Thread(target=add) for _ in range(threads)]
    for thread in adding:
        thread.start()
    for thread in adding:
        thread.join()


def test_one_thread_of_one_process_holds_it_at_a_time_also_after_a_killed_holder() -> None:
    lock = SharedLock()
    count = FORK.RawValue("q", 0)
    killed_holding(lock)
    workers = [FORK.Process(target=add_ones, args=(lock, count, 200, 3)) for _ in range(6)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join(60)
        assert worker.exitcode == 0
    assert count.value == 6 * 200 * 3


def take_once(lock: SharedLock, taken: Any) -> None:
    """Say whether the lock can be had at once, and whether it can once its holder has let it go."""
    with lock.trying(0.0) as held:
        taken[0] = int(held)
    with lock.trying(20) as held:
        taken[1] = int(held)


def test_a_process_forked_while_a_thread_holds_the_lock_can_take_it_afterwards() -> None:
    lock = SharedLock()
    taken = FORK.RawArray("i", [-1, -1])
    inside, go = threading.Event(), threading.Event()

    def hold() -> None:
        with lock:
            inside.set()
            go.wait(20)

    thread = threading.Thread(target=hold)
    thread.start()
    assert inside.wait(20)
    process = FORK.Process(target=take_once, args=(lock, taken))
    process.start()
    while taken[0] == -1:
        time.sleep(0.01)
    go.set()
    process.join(30)
    thread.join()
    assert list(taken) == [0, 1]
