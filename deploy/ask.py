"""Ask a running server one conversion, as a visitor would, and say how it was answered (exit status 1 where it was not).

A server can be up, hold its graphs and answer its health check while every conversion fails: only a conversion tells.
It is a gene ID of the first graph's own, converted to a release that changes with every minute, so that it is searched
for and never an answer the server kept. The watch asks it each minute, the daily check and an update once
(deploy/vm/watch.sh, check.sh, update.sh); it needs the standard library alone, so that the Python of any image runs it:

    sudo docker compose exec -T api python - < ask.py          (in deploy/)
    python3 deploy/ask.py [http://127.0.0.1:8000]
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
from typing import Any
from urllib.parse import urlencode

#: The longest any one answer is waited for: more than a search may wait for its turn (IDTRACK_WEB_QUEUE_SECONDS, 15 s).
PATIENCE = 20.0


def get(address: str) -> dict[str, Any]:
    """Return the JSON object a server answers."""
    with urllib.request.urlopen(address, timeout=PATIENCE) as answer:
        found: dict[str, Any] = json.load(answer)
    return found


def ask(api: str) -> str:
    """Ask the conversion; return what was answered."""
    organism = get(f"{api}/health")["organisms"][0]
    record = get(f"{api}/organisms/{organism}/lineages?limit=50")
    release = record["releases"][int(time.time() / 60) % len(record["releases"])]
    asked = urlencode({"identifier": record["ids"][0], "to_release": release})
    began = time.monotonic()
    status = get(f"{api}/organisms/{organism}/convert?{asked}")["status"]
    return f"{status} in {time.monotonic() - began:.2f} s ({organism}, release {release})"


def why(refused: urllib.error.HTTPError) -> str:
    """Return the api's code of an error with the request's id, by which its line of the log is found."""
    try:
        error = json.load(refused)["error"]
        return f"{error['code']} (request {error['request_id']})"
    except (OSError, ValueError, KeyError, TypeError):  # not the api's words: a proxy's page, or nothing
        return str(refused.reason)


def main() -> int:
    """Ask, print one line, return the exit status."""
    base = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8000"
    try:
        said = ask(f"{base}/api/v1")
    except urllib.error.HTTPError as error:
        print(f"a conversion is not answered: {error.code} {why(error)}")
        return 1
    except (OSError, ValueError, KeyError, IndexError) as error:
        print(f"a conversion is not answered: {type(error).__name__}: {error}")
        return 1
    print(f"a conversion is answered: {said}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
