"""The master process: it keeps the workers, and renews one only when its successor stands.

Gunicorn's master, with its rule of replacing a worker changed. A worker that is to be renewed (it has answered its
number of requests, or one of its searches was stopped: ``idtrack_web_api.server``) does not end and leave a gap that
its successor closes; it asks (:py:meth:`Renewal.ask`) and goes on serving. The master then has it end its lists and
long searches (those that come meanwhile wait in the queues the workers share), forks the successor, waits until it
takes connections, and only then stops the old one, which answers all it holds. One worker is renewed at a time, so the
server holds at most one worker more than it is set to.

**Why the long searches end first.** A worker copies the pages of the graphs its answers touch, most of them in its
first minute, so two workers beside each other need the memory of two only if they stand together for long. With
nothing but short searches left, the old one ends within a second or two of its successor's start, before that has
copied much. A list or a long search runs alone in its lane, so the next would have waited for it anyway.

Those asked for because a search was stopped are kept :py:data:`STOPPED_APART_SECONDS` apart, since a client can have
its searches stopped as often as it likes: what it costs the others stays the same, one worker's start in that time. A
worker whose event loop has said nothing for :py:data:`QUIET_SECONDS` has a successor beside it at once, so that a
worker that hangs does not leave the server without an answer until gunicorn's ``timeout`` ends it; one that was only
slow stops in its order. A worker that ends by itself is replaced at once, as gunicorn does, and an excess of workers
(gunicorn's reload, fewer workers asked for) is ended oldest first, once as many as are wanted stand.

When the whole server stops, the queues of searches are closed first (*closing*), so that only then a worker that
stops answers what still waits there; a worker that is renewed leaves it to the others. The master tells each worker
once, and a worker may have been forked just then, with nothing in place yet to hear it. So the signals that stop a
worker are held back over its fork (:py:data:`STOPS`): the kernel keeps one that comes until the worker takes them up
(:py:func:`hear_stops`), and a stop is heard at every moment of a start.
"""

from __future__ import annotations

import logging
import math
import mmap
import signal
import time
from typing import TYPE_CHECKING

from gunicorn.arbiter import Arbiter

if TYPE_CHECKING:
    from collections.abc import Callable

    from gunicorn.app.base import BaseApplication

    from idtrack_web_api.server import Worker

log = logging.getLogger("idtrack_web_api")

#: The signals that tell a worker to stop: at once, or after what it holds.
STOPS = (signal.SIGTERM, signal.SIGINT, signal.SIGQUIT)
#: The seconds between two renewals of workers one of whose searches was stopped (the whole server's).
STOPPED_APART_SECONDS = 60.0
#: The seconds without a sign of a worker's event loop (it gives one every second) after which a successor is forked.
QUIET_SECONDS = 5.0

_STANDS, _ASKED, _STOPPED, _ENDING, _ENDED = range(5)


def hear_stops() -> None:
    """Take up the signals held back over the fork (called in the worker, once they do in it what they are to do)."""
    signal.pthread_sigmask(signal.SIG_UNBLOCK, STOPS)


class Renewal:
    """What one worker and the master tell each other, in a few bytes of memory made before the worker's fork.

    The worker says that it takes connections, that it asks to be renewed, and that none of its lists and long searches
    runs any more; the master, that it is to end them.
    """

    def __init__(self) -> None:
        self._told = mmap.mmap(-1, mmap.PAGESIZE)
        #: The master has told the worker to stop, when (``time.monotonic()``; ``None``: it has not).
        self.told_to_stop: float | None = None
        #: The master has told the worker to end its lists and long searches, when.
        self.told_to_end: float | None = None

    @property
    def stands(self) -> bool:
        """Whether the worker takes connections."""
        return bool(self._told[_STANDS])

    @property
    def asked(self) -> bool:
        """Whether the worker asks to be renewed."""
        return bool(self._told[_ASKED])

    @property
    def stopped(self) -> bool:
        """Whether the worker asks to be renewed because one of its searches was stopped."""
        return bool(self._told[_STOPPED])

    @property
    def ending(self) -> bool:
        """Whether the worker is to begin no more lists and long searches."""
        return bool(self._told[_ENDING])

    @property
    def ended(self) -> bool:
        """Whether none of them runs in the worker that was told so."""
        return bool(self._told[_ENDED])

    def end_lasting(self, now: float) -> None:
        """Tell the worker to end its lists and long searches before it is renewed (called in the master).

        Args:
            now: The time (``time.monotonic()``).
        """
        self.told_to_end = now
        self._told[_ENDING] = 1

    def tell_ended(self, ended: bool) -> None:  # noqa: FBT001 - what it tells
        """Say whether no list and no long search runs any more (called in the worker).

        Args:
            ended: Whether none does.
        """
        self._told[_ENDED] = int(ended)

    def stand(self) -> None:
        """Say that this worker takes connections (called in the worker)."""
        self._told[_STANDS] = 1

    def ask(self, why: str) -> None:
        """Ask the master to renew this worker, which goes on serving until its successor stands (once).

        Args:
            why: What the log says of it.
        """
        if not self.asked:
            self._told[_ASKED] = 1
            log.info("This worker asks to be renewed: %s.", why)

    def ask_after_a_stop(self) -> None:
        """Ask the master to renew this worker because one of its searches was stopped, in its time (once)."""
        if not self.stopped:
            self._told[_STOPPED] = 1
            log.info(
                "This worker asks to be renewed: one of its searches was stopped (at most one is every %g s).",
                STOPPED_APART_SECONDS,
            )


class RenewingArbiter(Arbiter):  # type: ignore[misc]  # gunicorn has no type hints
    """Gunicorn's master with the rule of the module's text. Its workers have a ``renewal`` (:py:class:`Renewal`)."""

    def __init__(self, app: BaseApplication, closing: Callable[[], None]) -> None:
        """Set up the master.

        Args:
            app: Gunicorn's application.
            closing: Called when the whole server stops, before its workers are told.
        """
        self._closing = closing
        #: When a worker was last renewed because one of its searches was stopped (``time.monotonic()``).
        self._stopped_at = -math.inf
        super().__init__(app)

    def spawn_worker(self) -> int:
        """Fork a worker, with the signals that stop it held back until it hears them.

        Until then it has the master's own handlers, which would put a signal where nothing in the worker looks.

        Returns:
            int: Its pid (in the master; the worker's own process ends in here).
        """
        held = signal.pthread_sigmask(signal.SIG_BLOCK, STOPS)
        try:
            return int(super().spawn_worker())
        finally:
            signal.pthread_sigmask(signal.SIG_SETMASK, held)

    def manage_workers(self) -> None:
        """Fork the workers that are missing, and a successor for one that asks; stop those no longer needed."""
        now = time.monotonic()
        serving = []
        leaving = False
        for pid, worker in sorted(self.WORKERS.items(), key=lambda one: one[1].age):
            told = worker.renewal.told_to_stop
            if told is None:
                serving.append((pid, worker))
                continue
            leaving = True
            if now - told > self.cfg.graceful_timeout:
                self.log.warning("Worker (pid:%s) has not ended in the time a stopping worker has; killed.", pid)
                self.kill_worker(pid, signal.SIGKILL)
        first, ready = self._next(serving, now, leaving=leaving)
        wanted = self.num_workers + (1 if ready and not leaving else 0)
        for _ in range(wanted - len(serving)):
            try:
                self.spawn_worker()
            except OSError as error:  # no memory or no process left now: asked again at the next look, a second later
                self.log.warning("A worker could not be started: %s.", error)
                break
        # The one to renew goes first, then the oldest; and none before as many as are wanted stand without it.
        excess = sum(worker.renewal.stands for _, worker in serving) - self.num_workers
        for pid, worker in [*first, *(one for one in serving if one not in first)]:
            if excess <= 0:
                break
            if worker.renewal.stands:
                worker.renewal.told_to_stop = now
                if worker.renewal.stopped:
                    self._stopped_at = now
                self.kill_worker(pid, signal.SIGTERM)
                excess -= 1

    def _next(
        self, serving: list[tuple[int, Worker]], now: float, *, leaving: bool
    ) -> tuple[list[tuple[int, Worker]], bool]:
        """Choose the worker to renew, and have it end its lists and long searches first.

        Args:
            serving: The workers not told to stop, oldest first.
            now: The time.
            leaving: Whether a worker told to stop has not ended yet: no other is chosen then.

        Returns:
            tuple[list[tuple[int, Worker]], bool]: The worker, if any, and whether its successor may be forked: none
            of those searches runs in it any more, it has had the time a stopping worker has, or it is quiet.
        """
        quiet = [one for one in serving if self._quiet(one[1], now)][:1]
        if quiet:
            return quiet, True
        chosen = [one for one in serving if one[1].renewal.told_to_end is not None][:1]
        if not chosen and not leaving:
            chosen = [one for one in serving if one[1].renewal.asked][:1]
            if not chosen and now - self._stopped_at >= STOPPED_APART_SECONDS:
                chosen = [one for one in serving if one[1].renewal.stopped][:1]
            for _, worker in chosen:
                worker.renewal.end_lasting(now)
        for _, worker in chosen:
            renewal = worker.renewal
            return chosen, renewal.ended or now - (renewal.told_to_end or now) > self.cfg.graceful_timeout
        return [], False

    @staticmethod
    def _quiet(worker: Worker, now: float) -> bool:
        """Return whether a worker that took connections has given no sign for :py:data:`QUIET_SECONDS`."""
        try:
            return bool(worker.renewal.stands and now - worker.tmp.last_update() > QUIET_SECONDS)
        except (OSError, ValueError):  # its heartbeat's file is closed: it is ending
            return False

    def stop(self, graceful: bool = True) -> None:  # noqa: FBT001, FBT002 - gunicorn's own signature
        """Stop the whole server: the queues are closed, then every worker stops."""
        self._closing()
        super().stop(graceful)


__all__ = ["QUIET_SECONDS", "STOPPED_APART_SECONDS", "STOPS", "Renewal", "RenewingArbiter", "hear_stops"]
