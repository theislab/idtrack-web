"""A lock that the server's processes share and that no holder leaves behind.

The master and its workers keep tables in shared memory (the clients' allowances, the queues of searches, the load),
each behind one lock. A process can be stopped at any instant (the kernel at the memory's bound, the master's
watchdog), also while it holds such a lock; a semaphore would then stay held for ever, and every process that needs it
would wait without end, the health check's answer included. This lock is the kernel's own on a file, which it takes
from a process that ends, however it ends: no process judges of another whether it still holds the lock.
"""

from __future__ import annotations

import contextlib
import fcntl
import os
import tempfile
import threading
import time
import weakref
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Iterator

#: The seconds between two attempts at a lock that another process holds: the first, and the most (it doubles). A holder
#: has it for some microseconds.
FIRST_PAUSE, LONGEST_PAUSE = 0.00005, 0.001


class SharedLock:
    """A lock made before the workers are forked, shared by every process forked after and by their threads.

    The kernel's lock belongs to a process as a whole, so a lock of the process's own stands before it for its threads.
    It is asked for again and again rather than waited for in the kernel, which takes two locks held by the threads of
    two processes for a deadlock. Used as ``with lock:``, or with :py:meth:`trying` where the caller can do without.
    """

    def __init__(self) -> None:
        self._file, name = tempfile.mkstemp(prefix="idtrack-lock-")
        Path(name).unlink()
        weakref.finalize(self, os.close, self._file)
        self._threads = threading.Lock()
        _LOCKS.add(self)

    def __enter__(self) -> None:
        self._acquired(None)

    def __exit__(self, *_: object) -> None:
        fcntl.lockf(self._file, fcntl.LOCK_UN)
        self._threads.release()

    @contextlib.contextmanager
    def trying(self, wait: float) -> Iterator[bool]:
        """Hold the lock if it can be had within *wait* seconds; yield whether it is held.

        Args:
            wait: The seconds.

        Yields:
            bool: Whether the caller holds the lock.
        """
        held = self._acquired(wait)
        try:
            yield held
        finally:
            if held:
                self.__exit__()

    def _acquired(self, wait: float | None) -> bool:
        """Take the lock within some seconds (``None``: however long it takes); return whether it is held."""
        end = None if wait is None else time.monotonic() + wait
        if not (self._threads.acquire() if wait is None else self._threads.acquire(timeout=wait)):
            return False
        held = False
        pause = FIRST_PAUSE
        try:
            while not (held := self._taken()) and (end is None or time.monotonic() < end):
                time.sleep(pause)
                pause = min(2 * pause, LONGEST_PAUSE)
        finally:
            if not held:
                self._threads.release()
        return held

    def _taken(self) -> bool:
        """Take the kernel's lock if no other process holds it; return whether this process holds it now."""
        try:
            fcntl.lockf(self._file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except (BlockingIOError, PermissionError):  # which of the two is the system's to choose
            return False
        return True

    def forked(self) -> None:
        """Begin anew in a process just forked: a thread that held the lock then is the parent's, and stayed there."""
        self._threads = threading.Lock()


_LOCKS: weakref.WeakSet[SharedLock] = weakref.WeakSet()


def _forked() -> None:
    for lock in _LOCKS:
        lock.forked()


os.register_at_fork(after_in_child=_forked)

__all__ = ["SharedLock"]
