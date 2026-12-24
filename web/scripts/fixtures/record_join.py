"""Record the join of two lists (``POST .../join``) of a running idtrack-web api as the frontend's test fixtures.

    python record_join.py <base url> <organism> curated_join.json <out dir>

Each request of the curated file (``kind`` ``get`` or ``post``, ``path`` with ``{organism}``, ``query``, ``body``) is
asked once, and its answer written as it came (``<name>.json``, ``.tsv`` or ``.html``) and listed in ``index.json``
with its request and status, as ``record_fixtures.py`` records its curated requests. The lists are those of the api's
tests of the join on the cut graph (``api/tests/test_join.py`` states the search that chose them), with the vocabulary
that titles the report's codes. Recorded against the api serving the cut graph:

    python scripts/fixtures/record_join.py http://127.0.0.1:<port> sus_scrofa scripts/fixtures/curated_join.json \
        tests/fixtures/sus_scrofa/join

and lists of names, whose pairs the page draws, against the api serving the human graph:

    python scripts/fixtures/record_join.py http://127.0.0.1:<port> homo_sapiens \
        scripts/fixtures/curated_join_names.json tests/fixtures/homo_sapiens/join
"""

from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

parser = argparse.ArgumentParser()
parser.add_argument("base")
parser.add_argument("organism")
parser.add_argument("curated", help="The requests (curated_join.json).")
parser.add_argument("out")
args = parser.parse_args()

base = args.base.rstrip("/") + "/api/v1"
out = Path(args.out)
out.mkdir(parents=True, exist_ok=True)
EXTENSIONS = {"text/tab-separated-values": "tsv", "text/html": "html"}
index: list[dict[str, Any]] = []
for entry in json.loads(Path(args.curated).read_text(encoding="utf-8")):
    path = str(entry["path"]).replace("{organism}", args.organism)
    query: dict[str, Any] = entry.get("query") or {}
    body = entry.get("body")
    method = "POST" if entry["kind"] == "post" else "GET"
    url = base + path + ("?" + urllib.parse.urlencode(query) if query else "")
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(url, data=data, method=method)  # noqa: S310 - the server being recorded
    if data is not None:
        request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310
            status, kind, raw = response.status, response.headers.get("content-type", ""), bytes(response.read())
    except urllib.error.HTTPError as error:
        status, kind, raw = error.code, error.headers.get("content-type", ""), error.read()
    ext = EXTENSIONS.get(kind.split(";")[0].strip(), "json")
    file = f"{entry['name']}.{ext}"
    (out / file).write_bytes(raw)
    index.append(
        {
            "name": entry["name"],
            "method": method,
            "path": path,
            "query": query,
            "body": body,
            "status": status,
            "content_type": kind,
            "file": file,
        }
    )
    print(status, entry["name"], len(raw))
(out / "index.json").write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")
