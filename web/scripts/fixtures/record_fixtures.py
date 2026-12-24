"""Record real answers of a running idtrack-web api as the frontend's test fixtures (the bytes the api sent).

    python record_fixtures.py <base url> <organism> <scan.json> <out dir> [--curated <json file>]...
    python record_fixtures.py <base url> <organism> again <out dir>
    python record_fixtures.py <base url> <organism> add <out dir> --curated <json file>

From the scan (scan_features.py) few conversions are chosen that together show every feature it found: the features
are taken from the rarest on, and a feature no chosen conversion shows yet adds the one of its examples that shows the
most features not yet shown (of those, the shortest path), named after that feature (``convert_<feature>``). For the
step kinds, handoffs, splits and merges the example with the longest path is added too (``convert_<feature>_long``).
Each is asked of the api with ``explain=true``; then the curated requests; then the api's health and version and the
organism's description and final databases. Each answer is written as it came (``<name>.json`` or ``.tsv``) and listed
in ``index.json`` with its request and status, and, for a conversion, every feature its answer shows
(:func:`scan_features.features_of`). With ``again`` in place of the scan, the requests of ``index.json`` are asked
again (when the api's answers change and the choice of requests does not); with ``add``, only the curated requests that
``index.json`` does not list yet are asked, and join it.
"""

from __future__ import annotations

import argparse
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from scan_features import features_of

#: The features whose longest example is recorded beside the one chosen: the drawings of long paths.
LONG = ("kind:", "handoff", "splits>0", "merges>0")


def slug(text: str) -> str:
    """Return a file name part of a feature's name."""
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_").lower()


def chosen(scan: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    """Return the conversions to record of a scan: few that show every feature, and the long ones, each with its name.

    Args:
        scan: The scan (``counts`` and ``features`` of scan_features.py).

    Returns:
        list: ``(name, example)`` pairs, the chosen ones by name, then the long ones by name.
    """
    counts: dict[str, int] = scan["counts"]
    features: dict[str, list[dict[str, Any]]] = {
        f: e for f, e in scan["features"].items() if not f.startswith("raise:")
    }
    shown: set[str] = set()
    picked: list[tuple[str, dict[str, Any]]] = []
    for feature in sorted(features, key=lambda f: (counts[f], f)):
        if feature in shown:
            continue
        example = max(
            features[feature],
            key=lambda e: (len(set(e["features"]) - shown), e["steps"] > 0, -e["steps"], e["identifier"]),
        )
        picked.append(("convert_" + slug(feature), example))
        shown.update(example["features"])
    long = [
        ("convert_" + slug(feature) + "_long", max(examples, key=lambda e: (e["steps"], e["identifier"])))
        for feature, examples in features.items()
        if feature.startswith(LONG)
    ]
    return sorted(picked, key=lambda p: p[0]) + sorted(long, key=lambda p: p[0])


class Recorder:
    """Asks a running api and writes each answer as it came, listing it in the index."""

    def __init__(self, base: str, organism: str, out: Path) -> None:
        """Record from the api at ``base`` (its root) the answers of one organism into ``out``."""
        self.base = base.rstrip("/") + "/api/v1"
        self.organism = organism
        self.out = out
        self.index: list[dict[str, Any]] = []
        self.seen: set[str] = set()

    def ask(self, name: str, method: str, path: str, query: dict[str, Any] | None = None, body: object = None) -> None:
        """Send a request; write its answer as sent and list it in the index."""
        url = self.base + path + ("?" + urllib.parse.urlencode(query) if query else "")
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(url, data=data, method=method)  # noqa: S310 - the server being recorded
        if data is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310
                status, kind, raw = response.status, response.headers.get("content-type", ""), bytes(response.read())
        except urllib.error.HTTPError as error:
            status, kind, raw = error.code, error.headers.get("content-type", ""), error.read()
        ext = "tsv" if kind.startswith("text/tab-separated-values") else "json"
        file = f"{name}.{ext}"
        (self.out / file).write_bytes(raw)
        entry: dict[str, Any] = {
            "name": name,
            "method": method,
            "path": path,
            "query": query or {},
            "body": body,
            "status": status,
            "content_type": kind,
            "file": file,
        }
        if status == 200 and ext == "json" and method == "GET" and path.endswith("/convert"):
            entry["features"] = features_of(json.loads(raw))
        self.index.append(entry)
        print(status, name, len(raw))

    def read_at(self, example: dict[str, Any]) -> dict[str, Any]:
        """Return the arguments of an example of the scan, a reading IDTrack infers given as its range.

        IDTrack's ``infer`` reads an identifier at the range that dates it however wide it is, the api's only at a
        narrow one: the range itself (``POST …/dating``) gives the reading the scan saw.
        """
        arguments: dict[str, Any] = example["arguments"]
        if arguments.get("from_release") != "infer":
            return arguments
        body = json.dumps({"identifiers": [example["identifier"]]}).encode()
        url = f"{self.base}/organisms/{self.organism}/dating"
        request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})  # noqa: S310
        with urllib.request.urlopen(request, timeout=300) as answer:  # noqa: S310
            span = json.load(answer)["dating"]["range"]
        return {**arguments, "from_release": f"{span['first']}-{span['last']}"} if span else arguments

    def convert(self, name: str, identifier: str, arguments: dict[str, Any], *, once: bool = False) -> None:
        """Record one conversion with its path; with ``once``, not where the same query was recorded already."""
        query = {"identifier": identifier, "explain": "true"}
        query.update({k: (str(v).lower() if isinstance(v, bool) else v) for k, v in arguments.items()})
        key = json.dumps(query, sort_keys=True)
        if once and key in self.seen:
            return
        self.seen.add(key)
        self.ask(name, "GET", f"/organisms/{self.organism}/convert", query)

    def curated(self, item: dict[str, Any]) -> None:
        """Record one curated request."""
        organism = self.organism
        if item["kind"] == "convert":
            self.convert(item["name"], item["identifier"], item.get("arguments", {}))
        elif item["kind"] == "convert_plain":  # without explain
            query = {"identifier": item["identifier"], **item.get("arguments", {})}
            self.ask(item["name"], "GET", f"/organisms/{organism}/convert", query)
        elif item["kind"] == "get":
            self.ask(item["name"], "GET", item["path"].replace("{organism}", organism), item.get("query"))
        elif item["kind"] == "names_of_best":  # names of the best gene of an earlier recorded conversion
            earlier = json.loads((self.out / f"{item['source']}.json").read_text())
            gene = earlier["candidates"][0]["gene"]
            self.ask(item["name"], "GET", f"/organisms/{organism}/names-of", {"gene": gene, **item.get("query", {})})
        elif item["kind"] == "post":
            path = item["path"].replace("{organism}", organism)
            self.ask(item["name"], "POST", path, item.get("query"), item["body"])
        else:
            msg = f"unknown kind of curated request: {item['kind']}"
            raise ValueError(msg)

    def write_index(self) -> None:
        """Write the index of what was recorded."""
        (self.out / "index.json").write_text(json.dumps(self.index, indent=1) + "\n")
        print("recorded", len(self.index))


def main() -> None:
    """Record the fixtures the command line names."""
    parser = argparse.ArgumentParser()
    parser.add_argument("base")
    parser.add_argument("organism")
    parser.add_argument(
        "scan",
        help="The scan of the graph (scan_features.py); `again`: ask the requests of out/index.json; `add`: "
        "ask only the curated requests it does not list.",
    )
    parser.add_argument("out")
    parser.add_argument("--curated", action="append", default=[], help="Curated requests (curated_*.json); repeatable.")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    recorder = Recorder(args.base, args.organism, out)
    # Ask again the requests recorded before (out/index.json), in their order, under their names: the api's answers
    # changed and the choice of requests did not (a field the api adds, a changed refusal), so no scan is run.
    if args.scan == "again":
        for entry in json.loads((out / "index.json").read_text()):
            recorder.ask(entry["name"], entry["method"], entry["path"], entry["query"] or None, entry["body"])
        recorder.write_index()
        return
    if args.scan == "add":
        recorder.index = json.loads((out / "index.json").read_text())
        listed = {entry["name"] for entry in recorder.index}
        for curated in args.curated:
            for item in json.loads(Path(curated).read_text()):
                if item["name"] not in listed:
                    recorder.curated(item)
        recorder.write_index()
        return

    for name, example in chosen(json.loads(Path(args.scan).read_text())):
        recorder.convert(name, example["identifier"], recorder.read_at(example), once=True)
    for curated in args.curated:
        for item in json.loads(Path(curated).read_text()):
            recorder.curated(item)
    recorder.ask("health", "GET", "/health")
    recorder.ask("version", "GET", "/version")
    recorder.ask("organism", "GET", f"/organisms/{args.organism}")
    recorder.ask("final_databases", "GET", f"/organisms/{args.organism}/final-databases")
    recorder.write_index()


if __name__ == "__main__":
    main()
