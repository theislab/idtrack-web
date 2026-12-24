"""The notes of an answer are IDTrack's, unchanged; the API adds only the sections of IDTrack's limitations each code
falls under, every one a section of the document at the commit the pages quote."""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING, Any

from idtrack import results

from idtrack_web_api import limitations
from idtrack_web_api.adapter import idtrack_commit
from idtrack_web_api.cautions import LIMITATIONS, limitations_of
from tests.answers import all_as_answered
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Callable

    from fastapi.testclient import TestClient
    from idtrack.api import API

P = "/api/v1"
GENERATED = Path(__file__).parents[2] / "web/src/generated/limitations.json"


def test_notes_are_idtracks_unchanged(client: TestClient, cut_idtrack: API) -> None:
    """Every answer's notes are IDTrack's own, asked alone or in a batch, with or without the path; the API adds no
    reading of its own to a result."""
    identifiers = sample_identifiers(cut_idtrack, 120)
    seen: set[str] = set()
    for arguments in ({}, {"to_database": "HGNC Symbol"}, {"to_release": 80}):
        notes = []
        for explain in (False, True):
            own = all_as_answered(
                cut_idtrack, cut_idtrack.convert_many(identifiers, explain=explain, **arguments), **arguments
            )
            response = client.post(
                f"{P}/organisms/pig/convert/batch", json={"identifiers": identifiers, "explain": explain, **arguments}
            )
            answered = response.json()["results"]
            assert [r["notes"] for r in answered] == [r["notes"] for r in own]
            assert answered == own
            seen |= {n["code"] for r in answered for n in r["notes"]}
            assert all(list(r) == list(o) and "cautions" not in r for r, o in zip(answered, own, strict=True))
            notes.append([r["notes"] for r in answered])
        assert notes[0] == notes[1]  # the same with or without the path
    for identifier in identifiers[::10]:
        alone = client.get(f"{P}/organisms/pig/convert", params={"identifier": identifier}).json()
        assert alone["notes"] == cut_idtrack.convert(identifier).to_dict()["notes"]
    # The sample meets notes of both tones.
    tones = {results.NOTE_CODES[code].tone for code in seen}
    assert tones == set(results.NOTE_TONES), seen


def test_the_vocabulary_lists_idtracks_note_codes(
    client: TestClient, check_response: Callable[..., Any], openapi: dict[str, Any]
) -> None:
    """The vocabulary's notes are IDTrack's NOTE_CODES, in its order, each with IDTrack's tone and meaning; the
    document's enumeration of a note's code is the same."""
    terms = check_response(client.get(f"{P}/vocabulary"), f"{P}/vocabulary")["notes"]
    assert [t["code"] for t in terms] == list(results.NOTE_CODES)
    assert [t["tone"] for t in terms] == [n.tone for n in results.NOTE_CODES.values()]
    assert all(t["meaning"] and t["title"] and t["source"] == "idtrack" for t in terms)
    enum = openapi["components"]["schemas"]["Note"]["properties"]["code"]["anyOf"][0]["enum"]
    assert enum == list(results.NOTE_CODES)


def test_every_note_code_has_its_sections_and_every_section_exists() -> None:
    """The API's table covers exactly IDTrack's note codes, in its order; every section it names is a section of the
    document, each code's sections in the document's order."""
    assert list(LIMITATIONS) == list(results.NOTE_CODES)
    order = list(limitations.SECTIONS)
    for code, anchors in LIMITATIONS.items():
        assert set(anchors) <= set(order), (code, set(anchors) - set(order))
        assert list(anchors) == sorted(anchors, key=order.index), code
        assert len(set(anchors)) == len(anchors), code
    # The warnings that name a documented class of wrong answers carry its section.
    assert LIMITATIONS["shared_identifier"] and LIMITATIONS["outside_reference"] and LIMITATIONS["split"]


def test_every_address_names_a_section_at_the_pinned_commit(make_client: Callable[..., TestClient]) -> None:
    """The sections are those of IDTrack's limitations at the commit the API pins (the page's generated file, read at
    that commit), whatever the server's address of the documentation is set to."""
    generated = json.loads(GENERATED.read_text("utf-8"))
    assert generated["commit"] == idtrack_commit()
    assert generated["source"] == f"{limitations.DOCUMENT}#limitations"
    assert (
        f"https://github.com/theislab/idtrack/blob/{generated['docsCommit']}/docs/limitations.rst"
    ) == limitations.DOCUMENT
    assert {s["anchor"]: s["title"] for s in generated["sections"]} == limitations.SECTIONS
    moved = make_client(rate_per_minute=0, docs_url="https://docs.example.org/")
    for term in moved.get(f"{P}/vocabulary").json()["notes"]:
        assert term["limitations"] == limitations_of(term["code"])
        for address in term["limitations"]:
            document, anchor = address.split("#")
            assert document == limitations.DOCUMENT and anchor in limitations.SECTIONS
