"""The last reports of joins each worker keeps, so that a join's table and page are written from the report just made.

A join (``POST .../join``) is one call of IDTrack that takes as long as converting both its lists; the page asks for its
JSON, then for its table (``format=tsv``) and its page (``format=html``) when they are saved. Each is written from the
one report a join made (``JoinReport.to_dict``, ``to_tsv``, ``to_html``), so a download is the same report as the JSON
shown, made by the same request (its provenance's ``command`` names that request). The outer layer's cache of answers
(``idtrack_web_api.guard.AnswerCache``) cannot hold it: it keeps the bytes of one answer of a GET, by its address, and a
join is a POST whose request is its body and whose three formats are three answers of one report.

A report is kept under the digest of its request (the organism, both lists, both counts and every argument) and of the
graph's content digest, so a report is never given for another graph, and with the client whose request made it (as
the outer layer keeps an answer). The bounds are small and fixed:

- :py:data:`KEPT_REPORTS` reports a worker, the least recently used dropped first;
- :py:data:`KEPT_BYTES` of their JSON in all, a report larger than an eighth of it never kept (as the answer cache
  bounds an entry); a report holds about twice its JSON in memory (measured on the cut pig graph: 1.7 times at 100 and
  100 identifiers, 2.1 times at 50 and 50), so a worker holds at most about 32 MiB of reports (one of the
  default ``join_max``, 1,000 a list, has about 1.3 MB of JSON);
- :py:data:`KEPT_SECONDS`, as long as a client may keep an answer of the API (``Cache-Control``), after which a download
  searches again.

Every call is made on the worker's event loop: no lock is needed.
"""

from __future__ import annotations

import hashlib
import json
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import TYPE_CHECKING

from idtrack_web_api.guard import ANSWER_SECONDS

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

    from idtrack_web_api.adapter import Joined

#: The reports a worker keeps.
KEPT_REPORTS = 8
#: The bytes of the kept reports' JSON a worker holds in all (16 MiB); a report over an eighth of it is not kept.
KEPT_BYTES = 16_777_216
#: How long a report is kept, in seconds: as long as an answer of the API is (``guard.ANSWER_SECONDS``).
KEPT_SECONDS = ANSWER_SECONDS


def request_key(organism: str, content_digest: str | None, request: Mapping[str, object]) -> str:
    """Return the key a join's report is kept under: the digest of its graph and its whole request.

    Args:
        organism: The organism.
        content_digest: The graph's content digest (``None`` where it has none: its organism alone then).
        request: The request's body as read: both lists, both counts, and every argument the report is made of.

    Returns:
        str: The key.
    """
    text = json.dumps(
        {"organism": organism, "graph": content_digest, "request": request},
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )
    return hashlib.blake2b(text.encode("utf-8"), digest_size=16).hexdigest()


@dataclass(frozen=True)
class KeptReport:
    """A join's report kept: the report, the length of its JSON, the client whose request made it, and when."""

    joined: Joined
    size: int
    owner: str
    at: float


class KeptReports:
    """The last reports of joins this worker made, by the key of their request (:py:func:`request_key`)."""

    def __init__(
        self,
        entries: int = KEPT_REPORTS,
        max_bytes: int = KEPT_BYTES,
        seconds: float = KEPT_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        """Set the bounds.

        Args:
            entries: The most reports kept.
            max_bytes: The most bytes of their JSON kept in all; a report over an eighth of it is never kept.
            seconds: How long a report is kept.
            clock: The clock its time is read on.
        """
        self.entries = entries
        self.max_bytes = max_bytes
        self.entry_max = max_bytes // 8
        self.seconds = seconds
        self.clock = clock
        self.size = 0
        self._kept: OrderedDict[str, KeptReport] = OrderedDict()

    def __len__(self) -> int:
        """Return the number of reports kept."""
        return len(self._kept)

    def get(self, key: str) -> KeptReport | None:
        """Return the report kept under *key* (counted as used), if any and kept for less than its time.

        Args:
            key: The request's key.

        Returns:
            KeptReport | None: The report kept.
        """
        found = self._kept.get(key)
        if found is None:
            return None
        if self.clock() - found.at >= self.seconds:
            self._drop(key)
            return None
        self._kept.move_to_end(key)
        return found

    def put(self, key: str, joined: Joined, size: int, owner: str) -> None:
        """Keep a report made now (if it fits and lacks no part), dropping the least recently used beyond the bounds.

        Args:
            key: The request's key.
            joined: The report.
            size: The length of its JSON, in bytes.
            owner: What the outer layer keeps of the client whose request made it.
        """
        if size > self.entry_max or joined.incomplete():
            return
        if key in self._kept:
            self._drop(key)
        self._kept[key] = KeptReport(joined, size, owner, self.clock())
        self.size += size
        while len(self._kept) > self.entries or self.size > self.max_bytes:
            self._drop(next(iter(self._kept)))

    def _drop(self, key: str) -> None:
        self.size -= self._kept.pop(key).size
