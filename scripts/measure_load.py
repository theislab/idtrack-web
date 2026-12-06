"""Load a running idtrack-web server as SETUP.md's sizing does, and record its rate, its times and its memory.

    python3 scripts/measure_load.py <base url> <id lists folder> --minutes 3 --out <file.json>

46 clients convert one identifier at a time (``GET .../convert`` with its paths, to release 100 where the graph holds
it), each identifier drawn at random from a graph's whole id set (``sizing_ids.py``; the organism drawn at random too);
2 clients send batches of 300 identifiers of one organism (``POST .../convert/batch``). Every 2 s the server's own
reading is taken (``/api/v1/status``: its footprint, PSS summed over its processes, and each process's; the workers
killed and the workers replaced after their requests). Writes as it goes (every minute) and at the end: the rate of
conversions, their p50 / p95 / p99 and the batches' p50 / p95 (in ms, of the answers ``200``), the count of every
status (a request whose connection broke counted by its error), the server's footprint after the start and at its
peak, and the readings. Every organism the server holds is loaded unless ``--organisms`` names some. Run it against
the address the visitors use (through the proxy) with the server's rate limit off (``IDTRACK_WEB_RATE_PER_MINUTE=0``):
a client of the limit's default would be refused after its first 30 requests. Needs Python 3.12 alone.
"""

from __future__ import annotations

import argparse
import json
import random
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

#: The clients that convert one identifier at a time, and those that send batches.
CONVERTERS = 46
BATCHERS = 2
#: The identifiers of a batch.
BATCH = 300
#: The release converted to, where a graph holds it.
TO_RELEASE = 100


class Load:
    """The load's state: what was answered, how fast, and the server's readings."""

    def __init__(self, base: str, ids: dict[str, list[str]], releases: dict[str, list[int]], seconds: float) -> None:
        self.base = base
        self.ids = ids
        self.releases = releases
        self.start = time.monotonic()
        self.stop = self.start + seconds
        self.lock = threading.Lock()
        self.single: list[float] = []
        self.batches: list[float] = []
        self.codes: dict[str, int] = {}
        self.readings: list[dict[str, object]] = []

    def ask(self, url: str, body: dict[str, object] | None = None) -> tuple[str, float]:
        """Return the status of one request (or its error's name) and its seconds."""
        started = time.monotonic()
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})  # noqa: S310
        try:
            with urllib.request.urlopen(request, timeout=600) as answer:  # noqa: S310 - the server named
                answer.read()
                code = str(answer.status)
        except urllib.error.HTTPError as error:
            error.read()
            code = str(error.code)
        except OSError as error:  # a connection lost (a worker stopped) or refused
            code = type(error).__name__
        return code, time.monotonic() - started

    def count(self, code: str, seconds: float, times: list[float], prefix: str = "") -> None:
        """Count one answer, and keep its time where it is ``200``."""
        with self.lock:
            self.codes[prefix + code] = self.codes.get(prefix + code, 0) + 1
            if code == "200":
                times.append(seconds)

    def converter(self, seed: int) -> None:
        """Convert one identifier at a time until the load's end."""
        rng = random.Random(seed)  # noqa: S311 - a load, not a secret
        organisms = sorted(self.ids)
        while time.monotonic() < self.stop:
            organism = rng.choice(organisms)
            query = {"identifier": rng.choice(self.ids[organism]), "explain": "true"}
            if TO_RELEASE in self.releases[organism]:
                query["to_release"] = str(TO_RELEASE)
            url = f"{self.base}/api/v1/organisms/{organism}/convert?" + urllib.parse.urlencode(query)
            self.count(*self.ask(url), self.single)

    def batcher(self, seed: int) -> None:
        """Send batches until the load's end."""
        rng = random.Random(seed)  # noqa: S311 - a load, not a secret
        organisms = sorted(self.ids)
        while time.monotonic() < self.stop:
            organism = rng.choice(organisms)
            body: dict[str, object] = {"identifiers": rng.sample(self.ids[organism], BATCH)}
            if TO_RELEASE in self.releases[organism]:
                body["to_release"] = TO_RELEASE
            url = f"{self.base}/api/v1/organisms/{organism}/convert/batch?format=json"
            self.count(*self.ask(url, body), self.batches, "batch_")

    def read(self) -> dict[str, object]:
        """Return the server's reading now (``/api/v1/status``), with the second of the load it was taken at."""
        with urllib.request.urlopen(f"{self.base}/api/v1/status", timeout=30) as answer:  # noqa: S310
            status = json.load(answer)
        return {
            "second": round(time.monotonic() - self.start),
            "pss_bytes": status["memory"]["pss_bytes"],
            "master_pss_bytes": status["master"]["pss_bytes"],
            "workers_pss_bytes": [worker["pss_bytes"] for worker in status["workers"]],
            "workers_exited": status["workers_exited"],
            "workers_recycled": status["workers_recycled"],
        }

    def summary(self) -> dict[str, object]:
        """Return what the load measured so far."""

        def ms(times: list[float], share: float) -> int | None:
            ordered = sorted(times)
            return round(ordered[min(len(ordered) - 1, int(share * len(ordered)))] * 1000) if ordered else None

        with self.lock:
            elapsed = max(1.0, time.monotonic() - self.start)
            peak = max((int(str(r["pss_bytes"])) for r in self.readings), default=None)
            return {
                "elapsed_s": round(elapsed),
                "conversions": len(self.single),
                "per_second": round(len(self.single) / elapsed, 1),
                "p50_p95_p99_ms": [ms(self.single, 0.5), ms(self.single, 0.95), ms(self.single, 0.99)],
                "batches": len(self.batches),
                "batch_p50_p95_ms": [ms(self.batches, 0.5), ms(self.batches, 0.95)],
                "codes": dict(sorted(self.codes.items())),
                "peak_pss_bytes": peak,
                "readings": list(self.readings),
            }


def main() -> None:
    """Load the server named on the command line and write what was measured."""
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("base", help="the server's address, e.g. https://<domain>")
    parser.add_argument("ids", type=Path, help="the folder of <organism>.txt (sizing_ids.py)")
    parser.add_argument("--minutes", type=float, default=3.0)
    parser.add_argument("--organisms", help="the organisms to load, comma-separated (default: every one served)")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    base = args.base.rstrip("/")
    with urllib.request.urlopen(f"{base}/api/v1/organisms", timeout=30) as answer:  # noqa: S310
        served = [entry["organism"] for entry in json.load(answer)["organisms"]]
    organisms = args.organisms.split(",") if args.organisms else served
    releases: dict[str, list[int]] = {}
    for organism in organisms:
        with urllib.request.urlopen(f"{base}/api/v1/organisms/{organism}", timeout=30) as answer:  # noqa: S310
            releases[organism] = json.load(answer)["releases"]
    ids = {o: (args.ids / f"{o}.txt").read_text(encoding="utf-8").split("\n")[:-1] for o in organisms}
    load = Load(base, ids, releases, args.minutes * 60)
    first = load.read()
    heading = {"after_start": first, "organisms": organisms, "minutes": args.minutes}

    def write(*, final: bool) -> None:
        record = {**heading, **load.summary(), "final": final}
        args.out.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")

    threads = [threading.Thread(target=load.converter, args=(k,), daemon=True) for k in range(CONVERTERS)]
    threads += [threading.Thread(target=load.batcher, args=(1000 + k,), daemon=True) for k in range(BATCHERS)]
    for thread in threads:
        thread.start()
    written = time.monotonic()
    while time.monotonic() < load.stop:
        try:
            reading = load.read()
        except OSError:
            reading = None
        if reading is not None:
            with load.lock:
                load.readings.append(reading)
        if time.monotonic() - written > 60:
            write(final=False)
            written = time.monotonic()
            print(json.dumps({k: v for k, v in load.summary().items() if k != "readings"}), flush=True)
        time.sleep(2)
    for thread in threads:
        thread.join(timeout=900)
    with load.lock:
        load.readings.append(load.read())
    write(final=True)
    print(json.dumps({k: v for k, v in load.summary().items() if k != "readings"}), flush=True)


if __name__ == "__main__":
    main()
