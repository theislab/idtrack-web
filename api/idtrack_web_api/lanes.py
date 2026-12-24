"""The searches of a worker: on threads beside its event loop, single ones, lists and joins apart, each with an end.

**Three lanes, four kinds.** A list (a batch, a dating) can take seconds, a join of two long lists ten, one identifier a
few milliseconds. Each worker therefore runs them on threads of their own: :py:data:`JOIN_THREADS` for joins,
:py:data:`LIST_THREADS` for the other lists (every other ``POST``) and :py:data:`SINGLE_THREADS` for every other search,
each lane with a queue of its own, so that one visitor's list never stands before another's conversion, nor a join,
which cannot be cut into parts as a list is, before another's list. One identifier in every database can take as long as
a list, and so can a stream of names that hundreds of genes carry: such searches, and those of a client that used much
search time lately (:py:meth:`idtrack_web_api.limits.RateLimiter.used_much`), are of the kind ``long`` and run one at a
time (:py:data:`MOST`), so that a thread of the single ones is always left for everybody else's conversions. IDTrack
answers from several threads at once as from one (``idtrack.api``: a conversion only reads the graph); the threads share
the interpreter, so a server still scales with its workers.

**An end.** A search is work inside IDTrack, which has no way to ask whether it should go on. Its budget
(``request_seconds``) is therefore kept from outside: the event loop looks at each running search every
:py:data:`WATCH_SECONDS`, and stops one that is over its budget, or whose client has gone, by raising
:py:class:`SearchStoppedError` in its thread, which the interpreter does at the next instruction of its Python code. The
budget is counted in the thread's own time, the processor time the search itself used, so that a search is given the
same work whether or not others run beside it; as a bound of last resort, no search stands longer than its budget times
the threads that may share the interpreter with it. What a search leaves behind when it is stopped is what it had
finished: IDTrack keeps a value it computed once it is whole (its caches take what a function returned), so the next
answers are the ones they would have been (``tests/test_lanes.py`` stops searches at every point of their work and
compares). As a precaution for all that is not IDTrack's (a lock, a thread in code that cannot be stopped), the worker
is renewed all the same, not more than once a minute (:py:attr:`Lanes.on_stopped`;
:py:mod:`idtrack_web_api.arbiter`).
"""

from __future__ import annotations

import asyncio
import contextlib
import ctypes
import functools
import logging
import queue
import threading
import time
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

log = logging.getLogger("idtrack_web_api")

#: The threads of a worker that search for one identifier or name at a time: two, so that a long search leaves one for
#: everybody else.
SINGLE_THREADS = 2
#: The threads of a worker that convert or date lists: one, so that lists never take more than their share of
#: the interpreter.
LIST_THREADS = 1
#: The threads of a worker that join two lists: one, so that a join shares the interpreter with a list and neither waits
#: for the other's end.
JOIN_THREADS = 1
#: The searches a worker may run at once, which share one interpreter: how many times longer than its own work a search
#: can stand on the clock.
SEARCH_THREADS = SINGLE_THREADS + LIST_THREADS + JOIN_THREADS
#: How long a thread of a worker keeps the interpreter while others wait for it (``sys.setswitchinterval``; Python's
#: own is 5 ms). A request that searches nothing takes and gives it back some tens of times (at each read and write of
#: a socket), and waits for as long each time while searches run: beside a search of a name of very many genes, one page
#: in twenty took 0.2 s or more at 5 ms, and 0.04 s at this. A search alone takes the same time; three at once about a
#: tenth more.
SWITCH_SECONDS = 0.0005
#: The seconds between two looks at the running searches.
WATCH_SECONDS = 0.1
#: How far a search passes its budget before it is stopped from outside: a search that counts its own budget (a batch
#: between its identifiers, IDTrack within one) ends first, and says how far it came.
GRACE_SECONDS = 0.5
#: A search whose client has gone is stopped once it has taken this many seconds; a shorter one ends sooner by itself.
GONE_SECONDS = 0.3
#: The seconds a request waits for a stopped search to end before it is answered without it.
PATIENCE_SECONDS = 2.0

#: One thing in one database (or by its name); one identifier in every database, or anything single a client asks that
#: used much search time lately; a list; two lists joined.
Kind = Literal["single", "long", "list", "join"]
KINDS: tuple[Kind, ...] = ("single", "long", "list", "join")
#: What waits in the queue of each kind that the workers share, in words.
QUEUES: dict[Kind, str] = {
    "list": "lists", "join": "joins", "long": "long searches of one identifier", "single": "every other search",
}  # fmt: skip
Name = Literal["single", "list", "join"]
#: The threads of each lane.
THREADS: dict[Name, int] = {"single": SINGLE_THREADS, "list": LIST_THREADS, "join": JOIN_THREADS}
#: The lane whose threads run a kind, and how many of its searches a worker runs at once.
LANE: dict[Kind, Name] = {"single": "single", "long": "single", "list": "list", "join": "join"}
MOST: dict[Kind, int] = {
    "single": SINGLE_THREADS, "long": SINGLE_THREADS - 1, "list": LIST_THREADS, "join": JOIN_THREADS,
}  # fmt: skip
#: The kinds whose searches can take seconds: a worker to be renewed ends them before its successor is made.
LASTING: tuple[Kind, ...] = ("long", "list", "join")
Reason = Literal["budget", "gone"]


def kind_of(method: str, path: str, *, used_much: bool = False) -> Kind:
    """Return the kind of a searching request: a ``POST`` sends a list, or two to join; every other asks for one.

    Args:
        method: The request's method.
        path: Its path, decoded.
        used_much: Whether its client used much search time lately.

    Returns:
        Kind: The kind.
    """
    if method == "POST":
        return "join" if path.endswith("/join") else "list"
    return "long" if used_much or path.endswith("/each-database") else "single"


def has_room(kind: Kind, running: Mapping[Kind, int]) -> bool:
    """Return whether a worker may begin a search of a kind.

    Args:
        kind: The kind.
        running: The searches of each kind it holds.

    Returns:
        bool: Whether a thread of its lane is free, and fewer of its kind run than may.
    """
    lane = LANE[kind]
    held = sum(running[other] for other in KINDS if LANE[other] == lane)
    return held < THREADS[lane] and running[kind] < MOST[kind]


class SearchStoppedError(BaseException):
    """Raised inside a search's thread to end it.

    No ``Exception``: IDTrack answers an exception of one identifier of a list as that item's error and goes on.
    """


def _raise_in(thread: int, error: type[BaseException] | None) -> None:
    """Raise an error in a thread at its next instruction; ``None`` takes back one not raised yet."""
    ctypes.pythonapi.PyThreadState_SetAsyncExc(
        ctypes.c_ulong(thread), None if error is None else ctypes.py_object(error)
    )


class Search:
    """One search: queued by the event loop, run by a thread of its lane, watched and answered on the event loop."""

    def __init__(
        self,
        name: str,
        work: Callable[[], None],
        budget: float,
        gone: threading.Event,
        changed: Callable[[Search], None],
    ) -> None:
        """Describe the search (the caller queues it).

        Args:
            name: The request's id, for the log.
            work: What the thread runs.
            budget: The processor seconds it may use.
            gone: Set when its client has gone.
            changed: Called on the event loop when the search begins, and when it ends.
        """
        self.name = name
        self.budget = budget
        self.gone = gone
        self.loop = asyncio.get_running_loop()
        self.ended: asyncio.Future[None] = self.loop.create_future()
        self.running = False
        #: Why it was stopped (``None``: it was not).
        self.reason: Reason | None = None
        self.stopped_at = 0.0
        self.taken_at_stop = 0.0
        self.began_at = 0.0
        self._work = work
        self._changed = changed
        self._clock = 0
        self._cpu_began = 0.0
        # The thread it runs on, while its work runs there. The lock makes sure that nothing is raised in the thread
        # once the search has left it: the thread waits for it, the event loop never does. It is one that its owner
        # may take twice: raised between its taking and its holder's next step, the error leaves it taken.
        self._thread: int | None = None
        self._lock = threading.RLock()

    # -- on its thread -------------------------------------------------------------------------------------------

    def run(self) -> None:
        """Run the work on this thread and tell the event loop that it ended, or what it raised."""
        self._clock = time.pthread_getcpuclockid(threading.get_ident())
        self._cpu_began = time.clock_gettime(self._clock)
        self.began_at = time.monotonic()
        self._tell(self._began)
        wanted = self.reason is None  # else it was stopped before it began
        try:
            self._thread = threading.get_ident()
            if wanted:
                self._work()
            self.end(None if wanted else SearchStoppedError())
        except BaseException as raised:  # noqa: BLE001 - whatever ends a search is its request's to answer
            self.end(raised)

    def end(self, error: BaseException | None) -> None:
        """Leave the thread and tell the event loop what ended the search (told again, it changes nothing).

        The error that stops a search can be raised here too, at its last step: the caller then ends it once more
        (nothing is raised in the thread twice within :py:data:`PATIENCE_SECONDS`).

        Args:
            error: What the work raised (``None``: it returned).
        """
        with self._lock:
            _raise_in(threading.get_ident(), None)
            self._thread = None
        self._tell(functools.partial(self._ended, error))

    def _tell(self, what: Callable[[], None]) -> None:
        with contextlib.suppress(RuntimeError):  # the event loop closed: nobody waits any more
            self.loop.call_soon_threadsafe(what)

    # -- on the event loop ---------------------------------------------------------------------------------------

    def _began(self) -> None:
        self.running = True
        self._changed(self)

    def _ended(self, error: BaseException | None) -> None:
        self.running = False
        if not self.ended.done():
            if error is None:
                self.ended.set_result(None)
            elif isinstance(error, (Exception, SearchStoppedError)):
                self.ended.set_exception(error)
            else:  # an exit or an interrupt raised in a search is a fault of it, never the event loop's end
                self.ended.set_exception(RuntimeError(repr(error)))
        self._changed(self)

    def taken(self) -> float:
        """Return the processor seconds the search has used so far (once it runs)."""
        return time.clock_gettime(self._clock) - self._cpu_began

    def over(self) -> Reason | None:
        """Return why the search should be stopped now (``None``: it may go on)."""
        taken, stands = self.taken(), time.monotonic() - self.began_at
        if taken > self.budget + GRACE_SECONDS or stands > SEARCH_THREADS * self.budget + GRACE_SECONDS:
            return "budget"
        return "gone" if self.gone.is_set() and taken > GONE_SECONDS else None

    def stop(self, reason: Reason) -> None:
        """Stop the search: raise in its thread, or let it end before it begins."""
        if self.reason is None:
            self.reason, self.stopped_at = reason, time.monotonic()
            self.taken_at_stop = self.taken() if self.running else 0.0
        if self._lock.acquire(blocking=False):  # else it is ending now
            try:
                if self._thread is not None:
                    _raise_in(self._thread, SearchStoppedError)
            finally:
                self._lock.release()


class Lane:
    """The threads of one kind of search in this worker, and the searches queued for them."""

    def __init__(self, name: Name, threads: int, on_stopped: Callable[[], None]) -> None:
        """Describe the lane (its threads start with its first search).

        Args:
            name: Its name.
            threads: Its threads.
            on_stopped: Called on the event loop when a search was stopped.
        """
        self.name = name
        self.threads = threads
        #: The searches queued or running.
        self.held = 0
        self.running: set[Search] = set()
        self._on_stopped = on_stopped
        self._queue: queue.SimpleQueue[Search | None] = queue.SimpleQueue()
        self._started = 0
        self._watching: asyncio.TimerHandle | None = None

    async def search[T](
        self, name: str, work: Callable[[], T], budget: float, gone: threading.Event, on_change: Callable[[bool], None]
    ) -> T:
        """Run *work* on a thread of this lane, after the searches queued before it, and return what it returned.

        Args:
            name: The request's id, for the log.
            work: What to run.
            budget: The processor seconds it may use.
            gone: Set by the caller when the client has gone.
            on_change: Called with ``True`` when the search begins, with ``False`` when it ends.

        Returns:
            T: What *work* returned.

        Raises:
            StoppedError: When the search was stopped (its ``reason``).
        """

        def changed(one: Search) -> None:
            if one.running == (one in self.running):
                return
            if one.running:
                self.running.add(one)
                self._watch()
            else:
                self.running.discard(one)
                if not self.running and self._watching is not None:
                    self._watching.cancel()
                    self._watching = None
            on_change(one.running)

        made: list[T] = []
        one = Search(name, lambda: made.append(work()), budget, gone, changed)
        if self._started < self.threads:
            self._started += 1
            threading.Thread(target=_serve, args=(self._queue,), name=f"idtrack-{self.name}", daemon=True).start()
        self.held += 1
        self._queue.put(one)
        try:
            await one.ended
        except SearchStoppedError:
            raise StoppedError(one.reason or "budget", one.taken_at_stop) from None
        except asyncio.CancelledError:  # the server stops, or the request's task was ended
            one.stop("gone")
            raise
        finally:
            self.held -= 1
        return made[0]

    def _watch(self) -> None:
        """Look at the running searches while there are any, and stop those that are over."""
        if self._watching is None:
            self._watching = asyncio.get_running_loop().call_later(WATCH_SECONDS, self._look)

    def _look(self) -> None:
        self._watching = None
        for one in tuple(self.running):
            if one.reason is None:
                reason = one.over()
                if reason is None:
                    continue
                one.stop(reason)
                log.warning(
                    "Request %s: its %s search was stopped after %.1f s of its own time (%s).",
                    one.name, self.name, one.taken_at_stop,
                    "its budget" if reason == "budget" else "its client had gone",
                )  # fmt: skip
                self._on_stopped()
            elif time.monotonic() - one.stopped_at > PATIENCE_SECONDS:
                if not one.ended.done():  # answered without it: its thread is in code that cannot be stopped
                    one.ended.set_exception(SearchStoppedError())
                one.stopped_at = time.monotonic()
                one.stop(one.reason)  # again, in case what was raised was swallowed (in a finalizer)
        if self.running:
            self._watch()

    def close(self) -> None:
        """End the lane's threads once they are free."""
        if self._watching is not None:
            self._watching.cancel()
        for _ in range(self._started):
            self._queue.put(None)


def _serve(waiting: queue.SimpleQueue[Search | None]) -> None:
    """Run the searches of a lane, one after another (a thread's whole life)."""
    while (one := waiting.get()) is not None:
        try:
            one.run()
        except BaseException as raised:  # noqa: BLE001 - stopped at its last step: ended here
            one.end(raised)
        del one  # its answer is not held until the next search


class StoppedError(Exception):
    """A search was stopped before it ended: it was over its budget, or its client had gone (``reason``)."""

    def __init__(self, reason: Reason, seconds: float) -> None:
        super().__init__(reason)
        self.reason = reason
        #: The processor seconds it had used when it was stopped.
        self.seconds = seconds


class Lanes:
    """The lanes of a worker."""

    def __init__(self, queue_max: int) -> None:
        """Set the bound.

        Args:
            queue_max: The most searches a lane holds, running and waiting.
        """
        self.queue_max = queue_max
        #: Told when a search was stopped: the process model renews the worker in its time (``None``: nobody to tell).
        self.on_stopped: Callable[[], None] | None = None
        self._lanes = self._made()

    def _made(self) -> dict[Name, Lane]:
        return {name: Lane(name, threads, self._stopped) for name, threads in THREADS.items()}

    def _stopped(self) -> None:
        if self.on_stopped is not None:
            self.on_stopped()

    def __getitem__(self, kind: Kind) -> Lane:
        return self._lanes[LANE[kind]]

    def reset(self) -> None:
        """Begin anew: a worker's own lanes, after the fork (threads do not outlive one)."""
        self._lanes = self._made()

    def close(self) -> None:
        """End the threads (the worker stops)."""
        for lane in self._lanes.values():
            lane.close()


__all__ = [
    "KINDS",
    "MOST",
    "QUEUES",
    "SEARCH_THREADS",
    "SWITCH_SECONDS",
    "Kind",
    "Lanes",
    "SearchStoppedError",
    "StoppedError",
    "has_room",
    "kind_of",
]
