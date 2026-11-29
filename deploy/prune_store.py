#!/usr/bin/env python3
"""Remove from a folder store the files that no recent release names (SETUP.md, section 10.9).

    sudo python3 deploy/prune_store.py /srv/idtrack-web/store             # lists what it would remove
    sudo python3 deploy/prune_store.py /srv/idtrack-web/store --delete    # removes it

A store keeps every manifest ever published (idtrack-web publish never removes a file). A release of graphs is a set
of graph files: publishing the same graphs again (as an update of the web app does, to write their lineages files as
the new version reads them) writes a new manifest of the same release. So, for each graph format, this keeps the
releases named by its manifest.json and the newest others (``--keep`` in all, 2 by default: the current release and
the one before it, to go back to with IDTRACK_WEB_MANIFEST_KEY), each with its newest manifest and every graph file
and lineages file that manifest names, and removes every other manifest, graph file and lineages file. Only the
standard library: Ubuntu's python3 runs it, or the image (`docker run ... --entrypoint python idtrack-web:<tag>`).
"""

import argparse
import json
import pathlib
import sys


def graph_keys(manifest: dict) -> frozenset:
    """Return the release a manifest names: the keys of its graph files."""
    return frozenset(graph["file"]["key"] for graph in manifest["graphs"])


def named_files(manifest: dict) -> set:
    """Return the keys of every file a manifest names: its graph files and their lineages files."""
    keys = set(graph_keys(manifest))
    keys |= {graph["lineages"]["key"] for graph in manifest["graphs"] if graph.get("lineages")}
    return keys


def kept_manifests(folder: pathlib.Path, keep: int) -> tuple[list, list]:
    """Return the manifests to keep (the newest of each kept release) and those to remove, of one graph format."""
    current = json.loads((folder / "manifest.json").read_text())
    published = sorted(
        ((json.loads(path.read_text()), path) for path in (folder / "manifests").glob("*.json")),
        key=lambda item: item[0]["published"],
        reverse=True,
    )
    # The releases from the newest: the current one first, then each other set of graph files by its newest manifest.
    releases = [graph_keys(current)]
    for manifest, _ in published:
        if graph_keys(manifest) not in releases:
            releases.append(graph_keys(manifest))
    kept_releases = releases[:keep]
    kept, newest_of = [], set()
    for manifest, path in published:
        release = graph_keys(manifest)
        if release in kept_releases and release not in newest_of:
            newest_of.add(release)
            kept.append((manifest, path))
    kept_paths = {path for _, path in kept}
    removed = [path for _, path in published if path not in kept_paths]
    return [current] + [manifest for manifest, _ in kept], removed


def main() -> int:
    """List, or remove, what the kept releases do not name; return the exit status."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("store", type=pathlib.Path, help="the store's folder (it holds idtrack/<format>/manifest.json)")
    parser.add_argument("--keep", type=int, default=2, help="the newest releases to keep per format (at least 1)")
    parser.add_argument("--delete", action="store_true", help="remove; without it, only list")
    arguments = parser.parse_args()
    if arguments.keep < 1:
        parser.error("--keep is at least 1")
    formats = sorted(p.parent for p in (arguments.store / "idtrack").glob("*/manifest.json"))
    if not formats:
        print(f"No idtrack/<format>/manifest.json under {arguments.store}", file=sys.stderr)
        return 2
    freed = 0
    for folder in formats:
        manifests, old = kept_manifests(folder, arguments.keep)
        kept_keys = set().union(*(named_files(manifest) for manifest in manifests))
        releases = {graph_keys(manifest) for manifest in manifests}
        files = [*folder.glob("*/*.npz"), *folder.glob("*/*.lineages.json")]
        unnamed = [path for path in files if str(path.relative_to(arguments.store)) not in kept_keys]
        print(f"{folder.relative_to(arguments.store)}: keeping {len(releases)} releases and {len(kept_keys)} files")
        for path in sorted(unnamed) + sorted(old):
            size = path.stat().st_size
            freed += size
            verb = "removing" if arguments.delete else "would remove"
            print(f"  {verb} {path.relative_to(arguments.store)} ({size / 1e6:.1f} MB)")
            if arguments.delete:
                path.unlink()
    print(f"{'freed' if arguments.delete else 'would free'} {freed / 1e9:.2f} GB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
