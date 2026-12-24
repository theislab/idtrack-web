r"""Record each graph's gene id history (``history.count``), so that a server that starts need not count it.

    cd api && IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=<store> \\
        uv run --no-sync python ../scripts/make_history.py

It loads the graphs a server with the same settings would serve (``IDTRACK_WEB_ORGANISMS`` names some of them alone),
counts each and writes ``api/idtrack_web_api/history_data/<organism>.json``: the body of
``GET /api/v1/organisms/<organism>/history``, with the content digest of the graph it was counted on. Run it for every
new graph; without it a server counts the graph itself at each start.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

from idtrack_web_api import history
from idtrack_web_api.cli import prepare_registry
from idtrack_web_api.config import load_settings


def main() -> None:
    """Count every graph of the settings and write its file."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    folder = Path(str(history.DATA))
    folder.mkdir(exist_ok=True)
    for organism, graph in prepare_registry(load_settings()).graphs.items():
        text = json.dumps(history.count(graph), indent=1, ensure_ascii=False)
        (folder / f"{organism}.json").write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
