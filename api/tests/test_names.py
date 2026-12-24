"""The tool's name in the texts the API serves: IDTrack in prose, ``idtrack`` only where it is code.

Code is a code span (between backticks), an address, a path, a header, a package or command name joined to the word
(``idtrack-web``, ``Idtrack-Graph-Digest``, ``idtrack.API``). The rule holds every text the API serves, its own words
and IDTrack's alike: the terms of ``/vocabulary`` whose ``source`` is ``idtrack``, the descriptions of the OpenAPI
document taken from the docstrings of IDTrack's result classes, and IDTrack's messages that refusals pass on.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import TYPE_CHECKING, Any

from idtrack_web_api import docs

if TYPE_CHECKING:
    from fastapi.testclient import TestClient

P = "/api/v1"
_CODE = re.compile(r"`[^`]*`")
#: A block of code of a Markdown text, its fences included.
_BLOCK = re.compile(r"^```.*?^```$", re.DOTALL | re.MULTILINE)
_ADDRESS = re.compile(r"https?://\S+")
#: The name as a word of prose: not joined to a path, an address, a package or a header by ``-./:_@#``.
_BARE = re.compile(r"(?<![\w./\-#:@])idtrack(?![\w\-/:@#])(?!\.\w)")
_KEYS = ("description", "summary", "title", "x-recorded", "meaning", "message", "text", "label", "retry")


def bare_names(text: str) -> list[str]:
    """Return each prose use of the lower-case name in a text, with the words around it."""
    prose = _ADDRESS.sub("<address>", _CODE.sub("<code>", text))
    return [prose[max(0, m.start() - 50) : m.end() + 50] for m in _BARE.finditer(prose)]


def prose_of(node: Any, where: str = "") -> list[tuple[str, str]]:
    """Every prose use of the lower-case name in a JSON value's texts, with where it is."""
    found: list[tuple[str, str]] = []
    if isinstance(node, dict):
        for key, value in node.items():
            if key in {"example", "examples", "value"}:
                continue  # recorded answers: data
            if isinstance(value, str) and key in _KEYS:
                found += [(f"{where}/{key}", text) for text in bare_names(value)]
            else:
                found += prose_of(value, f"{where}/{key}")
    elif isinstance(node, list):
        for i, value in enumerate(node):
            found += prose_of(value, f"{where}[{i}]")
    return found


def test_the_documents_write_idtrack_in_prose(client: TestClient) -> None:
    """The OpenAPI document, the index, the vocabulary, the limits, the versions and the texts for programs."""
    found: list[tuple[str, str]] = []
    for path in ("/openapi.json", "", "/vocabulary", "/limits", "/version", "/organisms", "/releases"):
        found += prose_of(client.get(f"{P}{path}").json(), path or "/")
    for path in ("/llms.txt", "/llms-full.txt"):
        prose = _BLOCK.sub("", client.get(path).text)
        found += [(path, text) for line in prose.splitlines() for text in bare_names(line)]
    assert found == []
    document = client.get(f"{P}/openapi.json").json()
    assert document["info"]["title"] == "IDTrack web API"
    # A title made from a field's name (`idtrack_version`: "Idtrack Version") is prose too: the name as IDTrack.
    titles = re.findall(r'"title": "([^"]*)"', json.dumps(document))
    assert [t for t in titles if re.search(r"\bIdtrack\b(?![-\w])", t)] == []
    assert "IDTrack version" in titles and "IDTrack commit" in titles
    assert client.get("/llms.txt").text.startswith("# IDTrack web API\n")


def test_answers_write_idtrack_in_prose(client: TestClient) -> None:
    """The API's own words in answers: cautions, refusals, the table's provenance line."""
    found: list[tuple[str, str]] = []
    batch = client.post(
        f"{P}/organisms/pig/convert/batch",
        json={"identifiers": ["ENSSSCG00000038317", "1898", "NOT_A_GENE", "TP53"], "explain": True},
    ).json()
    found += prose_of(batch, "batch")
    for refused in (
        client.get(f"{P}/organisms/pig/convert", params={"identifier": ""}),
        client.get(f"{P}/organisms/nowhere/convert", params={"identifier": "TP53"}),
        client.get(f"{P}/organisms/pig/convert", params={"identifier": "TP53", "to_release": "x"}),
        client.post(f"{P}/organisms/pig/source-inference", json={"identifiers": ["TP53"], "mode": "x"}),
    ):
        found += prose_of(refused.json(), str(refused.url))
    table = client.post(f"{P}/organisms/pig/convert/batch?format=tsv&provenance=true", json={"identifiers": ["TP53"]})
    found += [("tsv", text) for text in bare_names(table.text.splitlines()[0])]
    assert found == []


def test_the_texts_for_programs_name_idtrack_in_code_only() -> None:
    """The texts are written from one source: a bare name in a template of ``docs`` fails here too."""
    for template in (docs._READING_TEXT, docs._RULES):  # noqa: SLF001 - the templates themselves
        assert [t for line in template.splitlines() for t in bare_names(line)] == []


def test_the_published_manifest_schema_writes_idtrack_in_its_titles() -> None:
    """The data manifest's schema (``data/manifest.schema.json``) is published too: its titles name IDTrack."""
    path = Path(__file__).resolve().parents[2] / "data" / "manifest.schema.json"
    text = path.read_text(encoding="utf-8")
    titles = re.findall(r'"title": "([^"]*)"', text)
    assert [t for t in titles if re.search(r"\b[Ii]dtrack\b(?![-\w])", t)] == []
    assert "IDTrack version" in titles and "IDTrack commit" in titles
    prose = [s for key, s in re.findall(r'"(description|title)": "([^"]*)"', text)]
    assert [t for s in prose for t in bare_names(s)] == []
