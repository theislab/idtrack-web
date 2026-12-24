"""The words of the API's own texts: a short sentence first, and one name for each thing.

IDTrack's sentences (the meanings of its codes, the fields of its answers, the columns of its tables) are sent as
IDTrack writes them and are not read here.
"""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import changes, clients
from idtrack_web_api.errors import CODES
from tests.conftest import OPENAPI

if TYPE_CHECKING:
    from collections.abc import Iterator

    from fastapi.testclient import TestClient

#: The bodies the API takes and the arguments it says it read: its own models, like its parameters.
OWN_MODELS = re.compile(r"(Request|Arguments|Limits\w*|Changes\w*|DatedChanges|ChangeModel)$")
#: A word the API's texts do not use, and the one they use instead.
NEVER = {
    r"refus\w*": "error",
    r"[Gg]ene ids?|stable ids?|\bids?\b": "gene ID, ID",
    r"human beings|bridges?|journeys?|walk(s|ed|ing)?|lineages?|showcase": "inferred link, path",
    r"cautions?|facts?": "warning, note",
    r"attach(es|ed|ments?)?": "gives, entry",
    r"release asked": "target release",
    r"results?|outputs?": "answer",
    r"batch(es)?": "list",
    r"features?": "identifier",
    r"translations?": "protein",
    r"omitted": "left out",
    r"please|simply|easily|powerful|seamless\w*|robust\w*|leverag\w*": "nothing",
}
FIRST_SENTENCE_WORDS = 25


def first_sentence(text: str) -> str:
    """The sentence a text begins with."""
    return re.split(r"(?<=[.!?])\s+(?=[A-Z`])", text.split("\n", maxsplit=1)[0])[0]


def prose(text: str) -> str:
    """A text without its code spans, links' addresses and quotations."""
    return re.sub(r"`[^`]*`|\]\([^)]*\)|\"[^\"]*\"", " ", text)


def endpoint_texts(document: dict[str, Any]) -> Iterator[tuple[str, str]]:
    """Every endpoint's summary, description and parameters."""
    for operations in document["paths"].values():
        for operation in operations.values():
            name = operation["operationId"]
            yield f"{name}: summary", operation["summary"]
            yield f"{name}: description", operation["description"]
            for parameter in operation.get("parameters", []):
                yield f"{name}: {parameter['name']}", parameter["description"]


def model_texts(document: dict[str, Any]) -> Iterator[tuple[str, str]]:
    """The fields of the bodies the API takes and of its own answers."""
    for name, schema in document["components"]["schemas"].items():
        if OWN_MODELS.search(name):
            for field, described in schema.get("properties", {}).items():
                if "description" in described:
                    yield f"{name}.{field}", described["description"]


@pytest.fixture(scope="module")
def document() -> dict[str, Any]:
    """The committed document."""
    return dict(json.loads(OPENAPI.read_text(encoding="utf-8")))


def test_every_parameter_and_endpoint_opens_with_a_short_sentence(document: dict[str, Any]) -> None:
    bodies = [(where, text) for where, text in model_texts(document) if where.split(".")[0].endswith("Request")]
    long = {
        where: len(first_sentence(text).split())
        for where, text in [*endpoint_texts(document), *bodies]
        if len(first_sentence(text).split()) > FIRST_SENTENCE_WORDS
    }
    assert long == {}


def test_the_api_s_own_texts_use_one_word_for_each_thing(document: dict[str, Any]) -> None:
    texts = [
        *endpoint_texts(document),
        *model_texts(document),
        ("info", document["info"]["description"]),
        *((f"header {name}", header["description"]) for name, header in document["components"]["headers"].items()),
        *((f"error {code}", text) for code, (_status, text) in CODES.items()),
        *(("changes", line) for line in changes.change_lines()),
    ]
    wrong = [
        f"{where}: `{found.group(0)}` (say: {instead}) in: {text[:120]}"
        for where, text in texts
        for word, instead in NEVER.items()
        if (found := re.search(rf"(?<![\w-])({word})(?![\w-])", prose(text)))
    ]
    assert not wrong, "\n".join(wrong)


def test_no_text_the_api_writes_says_that_it_refuses(client: TestClient) -> None:
    """What a program reads: the two texts, the clients and the messages of errors speak of errors."""
    for path in ("/llms.txt", *(f"/clients/{name}" for name in clients.CLIENTS)):
        assert re.findall(r"(?i)\brefus\w*", client.get(path).text) == [], path
    own = client.get("/llms-full.txt").text
    assert re.findall(r"(?i)\brefus\w*", prose(own.split("\n## Examples")[0])) == []
