"""Bounds on what one client takes: its allowances.

**Per client** (its address, as the trusted reverse proxy reports it; an IPv6 address by its ``/64`` network, the
block one host normally holds, so that a host cannot take a fresh allowance by changing the last 64 bits): token
buckets, kept in shared memory that is made before the workers are forked, so that each holds for the server as
a whole, not per worker. **Per IPv6 network**: the clients of one ``/48`` (the block a site is normally given, which
holds 65,536 ``/64``) share, beside each one's own, a bucket of each kind of request :py:data:`NETWORK_SHARE` times one
client's, so that one holder of a ``/48`` cannot multiply its allowance by its ``/64``:

- **searches**: every request that searches (a conversion, a batch, a name) takes one token; ``rate_per_minute``
  tokens come back per minute, and a bucket holds at most ``rate_burst``;
- **reads**: every other request of the API (the tables and documents answered from memory, and any answer served
  from the answer cache) takes one token of a bucket ten times as large and as fast (:py:data:`READ_SHARE`), so that a
  page's own reads never use up its searches, while a flood of them is still bounded;
- **pages**: every request outside the API but the build's hashed files (a page, which the server may have to write for
  its address, and the few files a browser asks for beside it) takes one token of a bucket as large and as fast as the
  reads', so that neither uses up the other;
- **search time**: the seconds a client's searches took (the search, and the writing and compressing of its answer: the
  time of their own threads, whatever ran beside them) are charged when the answer is written, and a client whose
  balance is below zero waits until it is back to zero;
  ``search_seconds_per_minute`` seconds come back per minute, and a balance holds at most ``search_seconds_burst``. A
  request then bounds the *work* a client makes the server do, not only the number of its requests: a batch of 1,000
  identifiers counts as the seconds it took. A client that has used more than :py:data:`MUCH` of them is served
  after the others where they ask at once: its searches run one at a time
  (:py:data:`idtrack_web_api.lanes.MOST`);
- **searches at once**: a client has at most ``concurrent_searches`` searching requests in progress at a time (from
  their admission until their answer is sent), so that a burst cannot occupy every worker before any of its time is
  charged, nor hold more than that many answers that its client is slow to take. Each such search holds a *place*: a
  row of a shared ledger that names the process holding it (the worker that admitted the search, then the worker that
  took it from the queue of searches), so that the places of a worker that is killed in a search are given back when
  the master learns of its end (:py:meth:`RateLimiter.release_holder`): a worker's death never locks its clients out.

``rate_per_minute`` of 0 turns every per-client allowance off. Clients are hashed (with a key drawn at start) into a
fixed table of buckets; two clients that share a bucket share its tokens, which with the default 65,536 buckets is rare
and errs on the side of limiting.
"""

from __future__ import annotations

import hashlib
import ipaddress
import math
import multiprocessing
import os
import time
from dataclasses import dataclass
from typing import Any, Literal

from idtrack_web_api.shared import SharedLock

#: The reads' bucket, and the pages', is this many times as large, and refills this many times as fast, as the
#: searches' bucket.
READ_SHARE = 10
#: The buckets of requests that the clients of one IPv6 ``/48`` share are this many times one client's.
NETWORK_SHARE = 16
#: The seconds of search that are much for a client to have used, whatever its balance holds. A person's conversions,
#: some hundredths of a second each, never use that much faster than it comes back; one name of hundreds of genes does.
#: It costs a client little to stand behind the others: the threads share the interpreter, so two of its searches side
#: by side end no sooner than one after the other.
MUCH = 1.5
#: The key of every client whose address cannot be read as an IP address (one shared allowance).
UNREADABLE_CLIENT = "unreadable"

Kind = Literal["search", "read", "page"]

#: The rows of the ledger of places (searches in progress at once, over every client): far more than the searches a
#: server holds at once (its workers' searches, the queue of searches, the answers being sent); when every row is in
#: use, a search is admitted without a place (it is then not counted among its client's searches in progress).
PLACES = 4096

# Per bucket of the table: the searches' tokens and when they were counted, the reads' tokens and when, the pages' and
# when, the balance of search seconds and when, the searches in progress (a time of 0: never used).
_FIELDS = 9
_SEARCH, _READ, _PAGE, _WORK, _RUNNING = 0, 2, 4, 6, 8
# Per row of the ledger of places: the pid of the process that holds it (0: free), the bucket it counts in, and its
# generation (raised each time the row is taken, so that a place given back twice frees nothing the second time).
_PLACE_FIELDS = 3
_HOLDER, _BUCKET, _GENERATION = 0, 1, 2

#: A place among a client's searches in progress: its row of the ledger and the row's generation when it was taken.
Place = tuple[int, int]
#: The place of a search admitted without one (the allowances off, or every row in use): giving it back does nothing.
NO_PLACE: Place = (-1, 0)


@dataclass(frozen=True)
class Wait:
    """A token refused: the seconds until one is there, and whether the bucket used up was the client's network's.

    Attributes:
        seconds: The wait.
        network: The client's IPv6 ``/48`` whose shared bucket is used up (``None``: the client's own bucket).
    """

    seconds: float
    network: str | None = None


@dataclass(frozen=True)
class Admission:
    """A search admitted by its client's allowances: the client, and its place among the client's searches.

    Attributes:
        client: The client's key (:py:func:`client_key`).
        place: The place it holds (:py:meth:`RateLimiter.enter_search`).
    """

    client: str
    place: Place = NO_PLACE


def client_key(host: str | None) -> str:
    """Return the key a client's allowance is kept under: its IPv4 address, or its IPv6 address's ``/64`` network.

    Args:
        host: The client's address as the server received it (from the socket, or from ``X-Forwarded-For`` of a
            trusted proxy).

    Returns:
        str: The key; :py:data:`UNREADABLE_CLIENT` for a value that is no IP address.
    """
    text = (host or "").strip().strip("[]")
    try:
        address = ipaddress.ip_address(text.split("%", 1)[0])
    except ValueError:
        return UNREADABLE_CLIENT
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped is not None:
            return str(address.ipv4_mapped)
        return str(ipaddress.IPv6Network((address, 64), strict=False))
    return str(address)


def network_key(client: str) -> str | None:
    """Return the IPv6 ``/48`` network of a client's key (its ``/64``), whose clients share a bucket; else ``None``.

    Args:
        client: The client's key (:py:func:`client_key`).

    Returns:
        str | None: The ``/48``, written as ``2001:db8:1::/48``; ``None`` for an IPv4 client or one not read.
    """
    if not client.endswith("/64"):
        return None
    return str(ipaddress.IPv6Network(client).supernet(new_prefix=48))


class RateLimiter:
    """The allowances of every client, shared by every process forked after it is made."""

    def __init__(
        self,
        per_minute: int,
        burst: int,
        search_seconds_per_minute: float = 0.0,
        search_seconds_burst: float = 0.0,
        slots: int = 65_536,
        concurrent_searches: int = 0,
        places: int = PLACES,
    ) -> None:
        """Make the shared table.

        Args:
            per_minute: Searching requests per minute (0: no allowance of any kind is enforced).
            burst: The most searching requests a bucket holds (requests at once).
            search_seconds_per_minute: Seconds of search a client gets back per minute (0: search time not limited).
            search_seconds_burst: The most seconds of search a client's balance holds.
            slots: The number of buckets.
            concurrent_searches: The most searching requests a client may have in progress (0: not limited).
            places: The rows of the ledger of places.
        """
        self.rate = per_minute / 60.0
        self.burst = float(burst)
        self.work_rate = search_seconds_per_minute / 60.0
        self.work_burst = float(search_seconds_burst)
        self.slots = slots
        self.enabled = per_minute > 0
        self.work_enabled = self.enabled and search_seconds_per_minute > 0 and search_seconds_burst > 0
        self.concurrent = concurrent_searches if self.enabled else 0
        context = multiprocessing.get_context("fork")
        self._table: Any = context.RawArray("d", _FIELDS * slots) if self.enabled else None
        self._lock: Any = SharedLock() if self.enabled else None
        self._ledger: Any = context.RawArray("d", _PLACE_FIELDS * places) if self.concurrent else None
        self.places = places if self.concurrent else 0
        self._next = 0  # where this process looks for a free row first
        self._key = os.urandom(16)

    def _slot(self, client: str) -> int:
        digest = hashlib.blake2b(client.encode("utf-8", "surrogatepass"), key=self._key, digest_size=8).digest()
        return _FIELDS * (int.from_bytes(digest, "little") % self.slots)

    def _bucket(self, kind: Kind) -> tuple[int, float, float]:
        if kind == "search":
            return _SEARCH, self.rate, self.burst
        return _READ if kind == "read" else _PAGE, self.rate * READ_SHARE, self.burst * READ_SHARE

    def _refilled(self, i: int, at: float, rate: float, burst: float) -> float:
        """Return a bucket's tokens at a time (called with the lock held)."""
        tokens, then = self._table[i], self._table[i + 1]
        return burst if then == 0.0 else min(burst, tokens + (at - then) * rate)

    def take(self, client: str, kind: Kind = "search", now: float | None = None) -> Wait | None:
        """Take one token of a client's bucket of a kind of request (and of its IPv6 network's, where it has one).

        Args:
            client: The client's key (:py:func:`client_key`).
            kind: ``search``, ``read`` or ``page``.
            now: The time (``time.monotonic()``; for tests).

        Returns:
            Wait | None: ``None`` when the request may go on (a token taken of each bucket); otherwise the wait until
            every bucket has one, and which was used up (none is taken).
        """
        if not self.enabled:
            return None
        at = time.monotonic() if now is None else now
        field, rate, burst = self._bucket(kind)
        i = self._slot(client) + field
        network = network_key(client)
        j = None if network is None else self._slot(network) + field
        with self._lock:
            tokens = self._refilled(i, at, rate, burst)
            shared = 1.0 if j is None else self._refilled(j, at, rate * NETWORK_SHARE, burst * NETWORK_SHARE)
            if tokens >= 1.0 and shared >= 1.0:
                self._table[i], self._table[i + 1] = tokens - 1.0, at
                if j is not None:
                    self._table[j], self._table[j + 1] = shared - 1.0, at
                return None
            self._table[i], self._table[i + 1] = tokens, at
            if j is not None:
                self._table[j], self._table[j + 1] = shared, at
            own = max(0.0, 1.0 - tokens) / rate
            theirs = max(0.0, 1.0 - shared) / (rate * NETWORK_SHARE)
            return Wait(own) if own >= theirs else Wait(theirs, network)

    def give_back(self, client: str, kind: Kind = "search", now: float | None = None) -> None:
        """Give a token back to a client's bucket and its network's (a searching request that searched nothing).

        Args:
            client: The client's key.
            kind: ``search``, ``read`` or ``page``.
            now: The time (for tests).
        """
        if not self.enabled:
            return
        at = time.monotonic() if now is None else now
        field, rate, burst = self._bucket(kind)
        i = self._slot(client) + field
        network = network_key(client)
        with self._lock:
            tokens = self._refilled(i, at, rate, burst)
            self._table[i], self._table[i + 1] = min(burst, tokens + 1.0), at
            if network is not None:
                j = self._slot(network) + field
                shared = self._refilled(j, at, rate * NETWORK_SHARE, burst * NETWORK_SHARE)
                self._table[j], self._table[j + 1] = min(burst * NETWORK_SHARE, shared + 1.0), at

    def remaining(self, client: str, kind: Kind = "search", now: float | None = None) -> tuple[int, float] | None:
        """Return the whole tokens left in a client's bucket and the seconds until it is full again (no token taken).

        Args:
            client: The client's key.
            kind: ``search``, ``read`` or ``page``.
            now: The time (for tests).

        Returns:
            tuple[int, float] | None: ``(tokens, seconds)``; ``None`` when allowances are off.
        """
        if not self.enabled:
            return None
        at = time.monotonic() if now is None else now
        field, rate, burst = self._bucket(kind)
        i = self._slot(client) + field
        with self._lock:
            tokens, then = self._table[i], self._table[i + 1]
        tokens = burst if then == 0.0 else min(burst, tokens + (at - then) * rate)
        return int(tokens), (burst - tokens) / rate

    def search_wait(self, client: str, now: float | None = None) -> float | None:
        """Return the seconds until a client's balance of search time is back to zero, or ``None`` if it is not below.

        Args:
            client: The client's key.
            now: The time (for tests).

        Returns:
            float | None: The wait; ``None`` when the client may search.
        """
        if not self.work_enabled:
            return None
        at = time.monotonic() if now is None else now
        i = self._slot(client) + _WORK
        with self._lock:
            balance, then = self._table[i], self._table[i + 1]
        balance = self.work_burst if then == 0.0 else min(self.work_burst, balance + (at - then) * self.work_rate)
        return None if balance >= 0.0 else -balance / self.work_rate

    def charge_search(self, client: str, seconds: float, now: float | None = None) -> None:
        """Charge the seconds a client's search took to its balance of search time.

        Args:
            client: The client's key.
            seconds: The search's own time.
            now: The time (for tests).
        """
        if not self.work_enabled or seconds <= 0:
            return
        at = time.monotonic() if now is None else now
        i = self._slot(client) + _WORK
        with self._lock:
            balance, then = self._table[i], self._table[i + 1]
            balance = self.work_burst if then == 0.0 else min(self.work_burst, balance + (at - then) * self.work_rate)
            self._table[i], self._table[i + 1] = balance - seconds, at

    def search_balance(self, client: str, now: float | None = None) -> tuple[float, float] | None:
        """Return a client's balance of search seconds and the seconds until it is full again.

        Args:
            client: The client's key.
            now: The time (for tests).

        Returns:
            tuple[float, float] | None: ``(balance, seconds)``; ``None`` when search time is not limited.
        """
        if not self.work_enabled:
            return None
        at = time.monotonic() if now is None else now
        i = self._slot(client) + _WORK
        with self._lock:
            balance, then = self._table[i], self._table[i + 1]
        balance = self.work_burst if then == 0.0 else min(self.work_burst, balance + (at - then) * self.work_rate)
        return balance, (self.work_burst - balance) / self.work_rate

    def used_much(self, client: str, now: float | None = None) -> bool:
        """Return whether a client has used more than :py:data:`MUCH` seconds of search that did not come back yet.

        Args:
            client: The client's key.
            now: The time (for tests).

        Returns:
            bool: ``False`` also when search time is not limited.
        """
        balance = self.search_balance(client, now)
        return balance is not None and balance[0] < self.work_burst - MUCH

    def enter_search(self, client: str) -> Place | None:
        """Take a place among a client's searching requests in progress, if it may have one more.

        The place is held by this process (:py:meth:`hold` passes it to another), and given back by
        :py:meth:`leave_search`, or by :py:meth:`release_holder` when its holder ends without giving it back.

        Args:
            client: The client's key.

        Returns:
            Place | None: The place (:py:data:`NO_PLACE` where none is counted); ``None`` when the client already has
            ``concurrent_searches`` in progress (nothing is taken).
        """
        if not self.concurrent:
            return NO_PLACE
        bucket = self._slot(client) + _RUNNING
        with self._lock:
            if self._table[bucket] >= self.concurrent:
                return None
            for step in range(self.places):
                row = (self._next + step) % self.places
                at = row * _PLACE_FIELDS
                if self._ledger[at + _HOLDER] == 0.0:
                    generation = self._ledger[at + _GENERATION] + 1.0
                    self._ledger[at + _HOLDER] = float(os.getpid())
                    self._ledger[at + _BUCKET] = float(bucket)
                    self._ledger[at + _GENERATION] = generation
                    self._table[bucket] += 1.0
                    self._next = (row + 1) % self.places
                    return row, int(generation)
        return NO_PLACE

    def _held(self, place: Place) -> int | None:
        """Return the ledger's offset of a place that is still the one taken (``None``: given back, or no place)."""
        row, generation = place
        if not self.concurrent or not 0 <= row < self.places:
            return None
        at = row * _PLACE_FIELDS
        if self._ledger[at + _HOLDER] == 0.0 or int(self._ledger[at + _GENERATION]) != generation:
            return None
        return at

    def hold(self, place: Place) -> None:
        """Make this process the holder of a place (a search taken from the queue that another worker admitted).

        Args:
            place: The place.
        """
        if not self.concurrent:
            return
        with self._lock:
            at = self._held(place)
            if at is not None:
                self._ledger[at + _HOLDER] = float(os.getpid())

    def _free(self, at: int) -> None:
        """Give a row of the ledger back and its count to its client's (called with the lock held)."""
        bucket = int(self._ledger[at + _BUCKET])
        self._ledger[at + _HOLDER] = 0.0
        self._table[bucket] = max(0.0, self._table[bucket] - 1.0)

    def leave_search(self, place: Place) -> None:
        """Give back a place taken by :py:meth:`enter_search` (once; a place given back already is left alone).

        Args:
            place: The place.
        """
        if not self.concurrent:
            return
        with self._lock:
            at = self._held(place)
            if at is not None:
                self._free(at)

    def release_holder(self, pid: int) -> int:
        """Give back every place a process holds (called in the master when a worker ends: ``child_exit``).

        Args:
            pid: The process that ended.

        Returns:
            int: The places given back.
        """
        if not self.concurrent:
            return 0
        freed = 0
        with self._lock:
            for row in range(self.places):
                at = row * _PLACE_FIELDS
                if int(self._ledger[at + _HOLDER]) == pid:
                    self._free(at)
                    freed += 1
        return freed

    def in_progress(self, client: str) -> int:
        """Return the searching requests a client has in progress (its places).

        Args:
            client: The client's key.

        Returns:
            int: The count (0 where it is not limited).
        """
        if not self.concurrent:
            return 0
        return int(self._table[self._slot(client) + _RUNNING])

    @staticmethod
    def retry_after(seconds: float) -> str:
        """Return a ``Retry-After`` value (whole seconds, at least 1).

        Args:
            seconds: The wait.

        Returns:
            str: The header value.
        """
        return str(max(1, math.ceil(seconds)))
