"""The command line: ``idtrack-web serve | check-data | site | publish | openapi | vocabulary | docs``.

- ``serve``: read the configuration, verify and load the graphs (refusing to start on any mismatch), fork the workers
  and serve. Exit status 2 when the configuration or the data cannot be used.
- ``check-data``: what ``serve`` does before forking, then print what was verified and exit (0: usable).
- ``site``: write the built site as files, for the proxy (:py:mod:`idtrack_web_api.standing`).
- ``publish``: publish graph files and their manifest to a folder or a bucket.
- ``openapi``: write the OpenAPI document the application serves.
- ``vocabulary``: write the meanings of the codes, as ``/api/v1/vocabulary`` answers them.
- ``docs``: write README.md's generated tables from the document (``--check``: exit 1 where they differ).
"""

from __future__ import annotations

import argparse
import asyncio
import gc
import json
import logging
import sys
import time
from pathlib import Path
from typing import Any

from idtrack_web_api import __version__
from idtrack_web_api.config import LOG_LINE, LOG_TIME, ConfigError, Settings, load_s3_access, load_settings

log = logging.getLogger("idtrack_web_api")


def _configure_logging(level: str) -> None:
    logging.basicConfig(
        level=level,
        format=LOG_LINE,
        datefmt=LOG_TIME,
        stream=sys.stderr,
        force=True,
    )


def prepare_registry(settings: Settings) -> Any:
    """Verify the published data and load the graphs.

    Args:
        settings: The server's settings.

    Returns:
        idtrack_web_api.graphs.Registry: The loaded graphs.
    """
    from idtrack_web_api.data import default_manifest_key, prepare, store_of
    from idtrack_web_api.graphs import load_registry, resolve_organisms

    store = store_of(settings)
    manifest_key = settings.manifest_key or default_manifest_key()
    log.info("Reading %s from the %s.", manifest_key, store.describe())
    data = prepare(store, manifest_key, resolve_organisms(settings.organisms))
    return load_registry(data, settings.search_states, settings.search_seconds, settings.graph_cache_entries)


def _serve(settings: Settings) -> int:
    from idtrack_web_api.app import asgi_app
    from idtrack_web_api.server import run

    start = time.monotonic()
    gc.disable()  # what is made here stays: looking through it for garbage took a tenth of the start
    registry = prepare_registry(settings)
    # IDTrack's lazily built tables of each graph, computed once here and shared by the forked workers.
    for organism, graph in registry.graphs.items():
        seconds = graph.graph.warm()
        log.info("%s: graph-wide tables computed in %.1f s (%s).", organism, sum(seconds.values()),
                 ", ".join(f"{k} {v:.1f} s" for k, v in seconds.items()))  # fmt: skip
    application = asgi_app(settings, registry)
    # The answers held by every worker from its first request: the site's own examples, and those that never differ.
    began = time.monotonic()
    missed = asyncio.run(application.keep_ahead())
    log.info("%d answers kept from the start in %.1f s%s.", len(application.ahead) - len(missed),
             time.monotonic() - began, f"; not answered: {missed}" if missed else "")  # fmt: skip
    # The graphs are shared with the forked workers page by page; frozen objects are not touched by the collector,
    # so their pages stay shared longer.
    gc.collect()
    gc.freeze()
    gc.enable()
    log.info("Graphs of %s ready in %.1f s; starting %d workers.", list(registry.graphs), time.monotonic() - start,
             settings.workers)  # fmt: skip
    return run(application, settings)


def _check_data(settings: Settings) -> int:
    registry = prepare_registry(settings)
    report = {
        "manifest": registry.manifest_file.model_dump(mode="json"),
        "graphs": {
            organism: {
                "file": graph.entry.file.model_dump(mode="json"),
                "path": str(graph.path),
                "lineages": graph.entry.lineages.model_dump(mode="json"),
                "lineages_path": str(graph.lineages),
                "crosswalks": None
                if graph.entry.crosswalks is None or graph.crosswalks is None
                else {**graph.entry.crosswalks.model_dump(mode="json"), "files": len(graph.crosswalks.files)},
                "load_seconds": round(graph.load_seconds, 3),
                "releases": [graph.graph.releases()[0], graph.graph.releases()[-1]],
            }
            for organism, graph in registry.graphs.items()
        },
    }
    print(json.dumps(report, indent=2))
    return 0


def _site(settings: Settings, output: str) -> int:
    from idtrack_web_api.standing import write_site

    try:
        done = write_site(settings, Path(output))
    except OSError as error:
        raise ConfigError(str(error)) from None
    log.info("The site is in %s: %s.", output, done)
    return 0


def _publish(arguments: argparse.Namespace) -> int:
    from idtrack_web_api.data import s3_client
    from idtrack_web_api.publish import DirectoryTarget, S3Target, Target, publish

    target: Target
    if arguments.directory is not None:
        target = DirectoryTarget(Path(arguments.directory).resolve(), link=arguments.link)
    else:
        if arguments.link:
            msg = "--link applies to --directory only."
            raise ConfigError(msg)
        access = load_s3_access()
        client = s3_client(access.endpoint, access.region, access.access_key_id, access.secret_access_key)
        target = S3Target(client, access.bucket, access.endpoint)
    crosswalks = None if arguments.crosswalks is None else Path(arguments.crosswalks).resolve()
    manifest, done = publish([Path(p) for p in arguments.graph], target, arguments.manifest_key, crosswalks)
    print(
        json.dumps({"target": target.describe(), "done": done, "manifest": manifest.model_dump(mode="json")}, indent=2)
    )
    return 0


def _document(command: str, output: str | None) -> int:
    """Write one of the documents made from the application: ``openapi`` or ``vocabulary``."""
    from idtrack_web_api.openapi import openapi_text
    from idtrack_web_api.vocabulary import vocabulary_text

    text = openapi_text() if command == "openapi" else vocabulary_text()
    if output is None:
        sys.stdout.write(text)
    else:
        Path(output).write_text(text, encoding="utf-8")
    return 0


def _docs(readme: str, *, check: bool) -> int:
    from idtrack_web_api.docs import update_readme
    from idtrack_web_api.openapi import openapi_document

    path = Path(readme)
    text = update_readme(path, openapi_document())
    if text == path.read_text(encoding="utf-8"):
        return 0
    if check:
        print(f"idtrack-web: {path} is not current; run `idtrack-web docs`.", file=sys.stderr)
        return 1
    path.write_text(text, encoding="utf-8")
    return 0


def main(argv: list[str] | None = None) -> int:
    """Run the command line.

    Args:
        argv: The arguments; ``None``: :py:data:`sys.argv`.

    Returns:
        int: The exit status.
    """
    from idtrack_web_api.data import DataError

    parser = argparse.ArgumentParser(prog="idtrack-web", description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("serve", help="Verify and load the graphs, then serve (configuration: IDTRACK_WEB_*).")
    commands.add_parser("check-data", help="Verify and load the graphs, print what was verified, and exit.")
    site = commands.add_parser("site", help="Write the built site as files, for the proxy before the server.")
    site.add_argument("--output", required=True, help="The folder the proxy reads (made where it is missing).")
    publish = commands.add_parser("publish", help="Publish graph files and their manifest.")
    publish.add_argument("--graph", action="append", required=True, help="A graph file (repeat, one per organism).")
    where = publish.add_mutually_exclusive_group(required=True)
    where.add_argument("--directory", help="Publish to this folder (the bucket's layout).")
    where.add_argument("--s3", action="store_true", help="Publish to the bucket of IDTRACK_WEB_S3_*.")
    publish.add_argument("--link", action="store_true", help="With --directory: link the graph files (development).")
    publish.add_argument("--manifest-key", help="The current manifest's key (default idtrack/<format>/manifest.json).")
    publish.add_argument(
        "--crosswalks",
        help=(
            "The folder of the release's crosswalk files: each graph's crosswalk_<organism>_manifest.json there is "
            "checked with every file it lists and stored beside the graph (default: none)."
        ),
    )
    openapi = commands.add_parser("openapi", help="Write the OpenAPI document.")
    openapi.add_argument("--output", help="The file (default: standard output).")
    vocabulary = commands.add_parser("vocabulary", help="Write the meanings of the codes the API answers with.")
    vocabulary.add_argument("--output", help="The file (default: standard output).")
    docs = commands.add_parser("docs", help="Write README.md's generated tables of the API.")
    docs.add_argument("--readme", default="../README.md", help="The README (default ../README.md, from api/).")
    docs.add_argument("--check", action="store_true", help="Change nothing; exit 1 if the README is not current.")
    arguments = parser.parse_args(argv)

    try:
        if arguments.command in {"openapi", "vocabulary"}:
            return _document(arguments.command, arguments.output)
        if arguments.command == "docs":
            return _docs(arguments.readme, check=arguments.check)
        if arguments.command == "publish":
            _configure_logging("INFO")
            return _publish(arguments)
        settings = load_settings(reads_store=arguments.command != "site")
        _configure_logging(settings.log_level)
        commit = (
            f"built from commit {settings.commit}" if settings.commit else "its commit not known (IDTRACK_WEB_COMMIT)"
        )
        log.info("The IDTrack web app %s, %s.", __version__, commit)
        log.info("Settings: %s", settings.public())
        if arguments.command == "site":
            return _site(settings, arguments.output)
        return _check_data(settings) if arguments.command == "check-data" else _serve(settings)
    except (ConfigError, DataError) as error:
        # The message says what to change; a traceback would add nothing for the operator.
        print(f"idtrack-web: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
