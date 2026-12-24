"""The site's examples: the identifiers, lists and names its pages offer to a visitor, chosen by hand and tested.

They are data, one file per organism (``example_data/<organism>.json``). The files lie in this package because it is the
one part that is installed alone: the server reads them (``/llms.txt``, ``/llms-full.txt``), the scripts that record the
documents' examples read them, and the frontend, which is built from the repository, makes its own copy of them
(``npm run examples``). A file holds:

- ``checked_on`` and ``last_release``: the content digest of the graph every example was checked on, and its last
  release;
- ``conversions``, by key: an identifier with its settings as ``/convert`` takes them, a ``label``, a ``text`` of one
  to three sentences, the ``answer`` that the text needs (status, change, route, the release read at, the best answers
  and the others, the codes of the warnings) and the ``facts`` it states about the graph's record (when a gene ID was
  listed, when a database gave a gene a name, which gene IDs Ensembl passed into which, which assembly a release used,
  what a note of the answer says);
- ``convert``: what stands under Convert's form before a visitor has asked: the ``key`` of its example, a gene ID that
  was replaced, which is drawn as it is read at whatever release the visitor turns to; what the databases beside
  Ensembl hold for its answer (``beside``: each with the word the page has for it and every ID); and the keys of others
  ``to_try``, each with what it ``says`` of itself in a few words ("a symbol of 2018");
- ``ways``: what the keys of the ways of working are drawn from, where the file has it (one organism's has, whose
  drawings stand on every page): by key the conversions of the gene renamed (``one``) and of the gene ID that split
  (``change``), each true at every release a drawing stands at; the two lists (``two``) and the name (``name``, with its
  ``facts``), which are others than those the pages under the keys open with;
- ``explore`` and ``api_first``: which conversions the pages show, by key: those *How IDs change* draws, one for each
  kind of thing that happens to an ID, and the API's first request with the pairs that a release tells apart;
- ``home``: the questions the home asks beside its field, by key, each with what its answer ``shows`` in a few words
  after the release it is read at ("GNB2L1 from release 84 (2016), renamed since");
- ``followed``: the gene the home's picture follows, listed in every release of the graph under one ID while its name
  changed: its gene ID, the ``databases`` its name is read from (at each release the first that gives one) and the
  ``names`` they give it, in order;
- ``lists``, ``pair`` and ``names``: the examples of the pages for lists, for two lists and for names (the first is
  drawn before a visitor has asked);
- ``placeholders``: what the empty fields show;
- ``plain``: a name and its gene ID that a small graph of the organism holds too, for requests that claim nothing (the
  empty fields and the API's reference where the graph is another than the one the examples were checked on).

A gene is the example of one way of working and of no other. Every text is read by its data: a year is the date of a
release among its facts, and a number is one of its answer.
``scripts/check_examples.py`` asks a running server every example and compares (``tests/test_real_examples.py`` does so
on the real graphs); ``tests/test_examples.py`` checks what needs no graph.
"""

from __future__ import annotations

import json
from functools import cache
from importlib import resources
from typing import Any

#: The arguments of ``/convert`` an example sets, in the order the API documents them.
SETTINGS = ("identifier", "from_release", "to_release", "to_database")


def organisms() -> list[str]:
    """Return the organisms that have examples.

    Returns:
        list[str]: Their production names, in order.
    """
    folder = resources.files("idtrack_web_api").joinpath("example_data")
    return sorted(f.name.removesuffix(".json") for f in folder.iterdir() if f.name.endswith(".json"))


@cache
def data_of(organism: str) -> dict[str, Any] | None:
    """Return the examples of an organism (``None``: none chosen).

    Args:
        organism: The organism's production name.

    Returns:
        dict[str, Any] | None: The file's content; one object for every caller, so it is read and never changed.
    """
    found = resources.files("idtrack_web_api").joinpath("example_data", f"{organism}.json")
    if not found.is_file():
        return None
    data: dict[str, Any] = json.loads(found.read_text(encoding="utf-8"))
    return data


def query_of(conversion: dict[str, Any]) -> dict[str, Any]:
    """Return the query of an example's request.

    Args:
        conversion: An entry of ``conversions``.

    Returns:
        dict[str, Any]: The arguments of ``/convert`` that it sets.
    """
    return {key: conversion[key] for key in SETTINGS if conversion[key] is not None}


def _chosen(organism: str) -> dict[str, Any]:
    """Return an organism's examples, or raise where none are chosen."""
    data = data_of(organism)
    if data is None:
        msg = f"{organism} has no examples"
        raise LookupError(msg)
    return data


def first_conversion(organism: str) -> dict[str, Any]:
    """Return the first example of the API: the one conversion its texts and documents show.

    Args:
        organism: The organism's production name; it has examples.

    Returns:
        dict[str, Any]: Its entry of ``conversions``.
    """
    data = _chosen(organism)
    conversion: dict[str, Any] = data["conversions"][data["api_first"]["first"]]
    return conversion


def first_gene(organism: str) -> str:
    """Return the gene ID that the API's first example answers: the documents' example of a gene's page.

    Args:
        organism: The organism's production name; it has examples.

    Returns:
        str: The Ensembl gene ID, without its version.
    """
    gene: str = first_conversion(organism)["answer"]["genes"][0]
    return gene


def request_of(organism: str, content_digest: str) -> dict[str, Any] | None:
    """Return the query that the texts for programs show for a graph.

    Args:
        organism: The organism's production name.
        content_digest: The content digest of the graph held.

    Returns:
        dict[str, Any] | None: The query of ``/convert``: the API's first example where the graph is the one the
        examples were checked on, else the organism's plain name; ``None`` for an organism without examples.
    """
    data = data_of(organism)
    if data is None:
        return None
    if data["checked_on"] != content_digest:
        return {"identifier": data["plain"]["identifier"]}
    return query_of(first_conversion(organism))
