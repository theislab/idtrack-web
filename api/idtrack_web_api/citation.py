"""How IDTrack is cited: the reference the site gives, for the texts and the tables the api sends.

``citation.json`` is made from the citation of IDTrack's documentation by the web app's ``npm run docs`` and never
written by hand.
"""

from __future__ import annotations

import json
from functools import cache
from importlib import resources

import idtrack


@cache
def _written() -> dict[str, str]:
    """Return the reference as text and as a BibTeX entry, ``{version}`` in the place of the version."""
    found: dict[str, str] = json.loads((resources.files("idtrack_web_api") / "citation.json").read_text("utf-8"))
    return found


def reference() -> str:
    """Return the reference to IDTrack as one line of text, with the version that answers."""
    return _written()["text"].replace("{version}", idtrack.__version__)


def bibtex() -> str:
    """Return the reference to IDTrack as a BibTeX entry, with the version that answers."""
    return _written()["bibtex"].replace("{version}", idtrack.__version__)


__all__ = ["bibtex", "reference"]
