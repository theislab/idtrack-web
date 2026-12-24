"""Write each graph's whole id set, as a person types it, for the load of SETUP.md's sizing (``measure_load.py``).

    python scripts/sizing_ids.py <store folder> <manifest key> <out folder>

For every graph the manifest names (a folder store's ``idtrack/<graph format>/manifest.json``): every id, name and
synonym the graph holds (its nodes but IDTrack's placeholders of a retired or empty gene, each by its public name), one
per line, sorted, in ``<out folder>/<organism>.txt``. The graphs are loaded one at a time; an organism whose list is
written already is skipped. Needs IDTrack (the image's own environment: SETUP.md, 10.7).
"""

from __future__ import annotations

import gc
import json
import sys
from pathlib import Path


def main() -> None:
    """Write the id lists of the graphs of the manifest named on the command line."""
    from idtrack.api import API
    from idtrack.ids import public_name

    store, key, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((store / key).read_text(encoding="utf-8"))
    for graph in manifest["graphs"]:
        organism = graph["organism"]
        target = out / f"{organism}.txt"
        if target.exists():
            continue
        api = API.load(str(store / graph["file"]["key"]))
        names = sorted({public_name(n) for n in api.graph.nodes if not str(n).endswith((".Void", ".Retired"))})
        part = target.with_suffix(".part")
        part.write_text("\n".join(names) + "\n", encoding="utf-8")
        part.replace(target)
        print(organism, len(names), flush=True)
        del api, names
        gc.collect()


if __name__ == "__main__":
    main()
