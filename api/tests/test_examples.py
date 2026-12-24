"""The site's examples as data (``idtrack_web_api/example_data/<organism>.json``): what needs no graph to be checked.

Every key a page shows names a conversion, every settings value is one the API takes, and every text is read by its
data: its names, IDs and numbers are among those of its entry, and its words are the site's. Whether the answers and the
facts are so is asked of the real graphs (``tests/test_real_examples.py``); here a checker is also shown to find a
difference, on answers made for it.
"""

from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path
from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api import examples
from idtrack_web_api.docs import llms_txt
from idtrack_web_api.openapi import openapi_document

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "check_examples.py"
ORGANISMS = examples.organisms()
#: What the home says a question's answer shows, each with what the answer must be for it. Three lines stand beside the
#: home's field, so the words are few.
SHOWS: dict[str, Callable[[dict[str, Any]], bool]] = {
    "renamed since": lambda a: (a["status"], a["change"]) == ("converted", "renamed"),
    "a name of two genes": lambda a: a["status"] == "tie" and a["change"] == "unchanged" and len(a["genes"]) == 2,
    "now retired": lambda a: a["change"] in {"replaced", "retired"},
    "no gene today": lambda a: (a["status"], a["change"], a["genes"]) == ("unresolved", "retired", []),
    "a new ID since": lambda a: (a["status"], a["change"]) == ("converted", "replaced"),
    "merged since": lambda a: (a["status"], a["change"]) == ("converted", "merged"),
    "one ID, now two": lambda a: a["change"] == "split" and len(a["genes"]) == 2,
    "one ID, now three": lambda a: a["change"] == "split" and len(a["genes"]) == 3,
    "another gene today": lambda a: (a["status"], a["change"]) == ("converted", "reassigned"),
}
SHOWS_AT_MOST = 23
#: Words of a text in the form of a name that are none: databases, assemblies' and species' words, abbreviations.
WORDS = {"NCBI", "Gene", "UniProt", "GEO", "RIKEN", "RNA", "ID", "IDs", "Ensembl"}
#: Words that the site's texts do not use of an example (its word list), and the marks they do without.
UNUSED = re.compile(
    r"\b(?:batch|bridge|case|graph|journey|lineage|story|thread|translation|walk)s?\b|[\u2013\u2014!]", re.IGNORECASE
)
_NAME = re.compile(r"\b[A-Za-z][A-Za-z0-9_.-]*\d[A-Za-z0-9_.-]*\b|\b[A-Z][A-Z0-9-]{2,}\b")
_NUMBER = re.compile(r"(?<![\w.])\d+(?![\w.]*[A-Za-z_])")
_IN_WORDS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6}


def script() -> Any:
    """Return the checking script as a module."""
    spec = importlib.util.spec_from_file_location("check_examples", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def data_of(organism: str) -> dict[str, Any]:
    data = examples.data_of(organism)
    assert data is not None
    return data


def entries(data: dict[str, Any]) -> Iterator[tuple[str, dict[str, Any]]]:
    """Every entry of a file that has a text, with its place."""
    for part in ("conversions", "lists"):
        for key, entry in data.get(part, {}).items():
            yield f"{part}.{key}", entry
    if "pair" in data:
        yield "pair", data["pair"]
    for entry in data["names"]:
        yield f"names.{entry['name']}", entry


def held_in(value: Any) -> Iterator[Any]:
    """Every plain value of an entry but its own text and label."""
    if isinstance(value, dict):
        for key, inner in value.items():
            if key not in {"text", "label"}:
                yield from held_in(inner)
    elif isinstance(value, list):
        yield len(value)
        for inner in value:
            yield from held_in(inner)
    else:
        yield value


@pytest.mark.parametrize("organism", ORGANISMS)
def test_every_key_shown_names_a_conversion_and_each_is_shown(organism: str) -> None:
    data = data_of(organism)
    assert data["organism"] == organism
    assert re.fullmatch(r"[0-9a-f]{64}", data["checked_on"])
    first = data["api_first"]
    pairs = [key for pair in first["release_changes"] for key in pair]
    convert = data["convert"]
    asked = [question["key"] for question in data["home"]]
    tried = [one["key"] for one in convert["to_try"]]
    keys = [data["ways"][way] for way in ("one", "change")] if "ways" in data else []
    shown = {convert["key"], *tried, *data["explore"], *asked, first["first"], *pairs, *keys}
    assert shown == set(data["conversions"])
    assert len(set(data["explore"])) == len(data["explore"])
    for then, now in first["release_changes"]:
        a, b = data["conversions"][then], data["conversions"][now]
        assert (a["identifier"], a["to_database"]) == (b["identifier"], b["to_database"])
        assert a["from_release"] is not None and b["from_release"] is None
        assert a["answer"]["genes"] != b["answer"]["genes"]


@pytest.mark.parametrize("organism", ORGANISMS)
def test_convert_shows_an_id_that_was_replaced_and_offers_five_to_try(organism: str) -> None:
    data = data_of(organism)
    convert, conversions = data["convert"], data["conversions"]
    example = conversions[convert["key"]]
    # The visitor turns it to any release, so it is one gene ID, read at the one the example names until then.
    (own,) = [
        fact["listed"] for fact in example["facts"] if fact.get("gene") == example["identifier"] and "listed" in fact
    ]
    assert re.fullmatch(r"ENS[A-Z]*G\d{11}", example["identifier"])
    assert own[0] <= example["from_release"] <= own[1] < data["last_release"]
    assert (example["answer"]["change"], len(example["answer"]["genes"])) == ("replaced", 1)
    assert (example["to_release"], example["to_database"]) == (None, None)
    assert 3 <= len(convert["beside"]) <= 5
    assert all(one["ids"] == sorted(set(one["ids"])) and one["ids"] for one in convert["beside"])
    tried = [conversions[one["key"]] for one in convert["to_try"]]
    assert len({one["identifier"] for one in tried}) == len({one["says"] for one in convert["to_try"]}) == 5
    # Its last two are the hard cases: one that split, and one with no gene today.
    *_, split, gone = [(one["answer"]["status"], one["answer"]["change"]) for one in tried]
    assert (split, gone) == (("tie", "split"), ("unresolved", "retired"))
    assert all(re.fullmatch(r"an? \S.*[^.]", one["says"]) for one in convert["to_try"])


@pytest.mark.parametrize("organism", ORGANISMS)
def test_no_gene_is_the_example_of_two_ways_of_working(organism: str) -> None:
    data = data_of(organism)
    convert, conversions = data["convert"], data["conversions"]

    def genes(entry: dict[str, Any]) -> set[str]:
        said = {
            gene for fact in entry["facts"] for gene in ([fact["gene"]] if "gene" in fact else fact.get("into", []))
        }
        return said | set(entry.get("answer", {}).get("genes", []))

    ways = {
        "convert": [conversions[key] for key in (convert["key"], *(one["key"] for one in convert["to_try"]))],
        "explore": [conversions[key] for key in data["explore"]],
        "names": data["names"],
    }
    drawn = {way: set().union(*map(genes, shown)) for way, shown in ways.items()}
    # The keys of the ways, over the pages, are drawn from examples of their own.
    if "ways" in data:
        keys = data["ways"]
        drawn |= {f"the key '{way}'": genes(conversions[keys[way]]) for way in ("one", "change")}
        drawn |= {"the key 'name'": genes(keys["name"])}
    for way, own in drawn.items():
        for other, others in drawn.items():
            assert way == other or not own & others, (way, other)


@pytest.mark.parametrize("organism", ORGANISMS)
def test_the_home_asks_three_questions_and_says_what_each_answer_shows(organism: str) -> None:
    data = data_of(organism)
    assert len({question["key"] for question in data["home"]}) == 3
    for question in data["home"]:
        # Each is read at a release, whose year stands beside it: "GNB2L1 from release 84 (2016), renamed since".
        conversion = data["conversions"][question["key"]]
        assert conversion["from_release"] is not None
        assert SHOWS[question["shows"]](conversion["answer"]), question
        assert len(question["shows"]) <= SHOWS_AT_MOST


@pytest.mark.parametrize("organism", ORGANISMS)
def test_the_home_follows_one_renamed_gene(organism: str) -> None:
    followed = data_of(organism)["followed"]
    assert re.fullmatch(r"ENS[A-Z]*G\d{11}", followed["gene"])
    assert followed["databases"]
    assert len(set(followed["names"])) >= 2


def test_the_human_file_holds_what_the_pages_show() -> None:
    data = data_of("homo_sapiens")
    assert (len(data["explore"]), len(data["lists"]), len(data["names"])) == (6, 3, 5)
    pair, key = data["pair"], data["ways"]["two"]
    assert len(pair["a"]) == len(pair["b"])
    assert len(key["a"]) == len(key["b"])
    # The page of two lists shows no gene of the key over it.
    assert not {*pair["a"], *pair["b"]} & {*key["a"], *key["b"]}


def text_problems(entry: dict[str, Any], last_release: int) -> Iterator[str]:
    """What a text says that its entry's data does not: a name or an ID, a number; and a word the site does not use."""
    text = entry["text"]
    values = [last_release, *held_in(entry)]
    written = set(re.split(r"[\s(),]+", " ".join(map(str, values))))
    for name in _NAME.findall(text):
        if name.rstrip(".") not in WORDS | written:
            yield f"{name}: not among its data"
    counts = {v for v in values if isinstance(v, int)} | {int(w) for w in written if w.isdigit()}
    numbers = {int(n) for n in _NUMBER.findall(text) if not re.fullmatch(r"(?:19|20)\d\d", n)}
    numbers |= {n for word, n in _IN_WORDS.items() if re.search(rf"\b{word}\b", text, re.IGNORECASE)}
    yield from (f"{n}: not among its data" for n in sorted(numbers - counts))
    if found := UNUSED.search(text):
        yield f"{found.group()}: not a word of the site"
    if not re.fullmatch(r"\S.*\.", text):
        yield "no sentence"


@pytest.mark.parametrize("organism", ORGANISMS)
def test_every_text_is_read_by_its_data(organism: str) -> None:
    data = data_of(organism)
    found = [f"{place}: {p}" for place, entry in entries(data) for p in text_problems(entry, data["last_release"])]
    assert found == []


def test_the_texts_for_programs_open_with_the_first_example() -> None:
    data = data_of("homo_sapiens")
    held = [{"organism": "homo_sapiens", "aliases": [], "releases": [48, 116]}]
    asked = examples.request_of("homo_sapiens", data["checked_on"])
    assert asked == {"identifier": "GNB2L1", "from_release": 84, "to_database": "HGNC Symbol"}
    text = llms_txt("https://idtrack.example", openapi_document(), [{**held[0], "example": asked}])
    assert "/organisms/homo_sapiens/convert?identifier=GNB2L1&from_release=84&to_database=HGNC%20Symbol`" in text
    # On another graph the example claims nothing; an organism without examples has none.
    assert examples.request_of("homo_sapiens", "0" * 64) == {"identifier": data["plain"]["identifier"]}
    assert examples.request_of("gallus_gallus", "0" * 64) is None


def test_the_check_finds_what_changed() -> None:
    check = script()
    assert check.runs([1, 2, 4, 5, 9], [1, 2, 3, 4, 5, 9]) == [[1, 2], [4, 9]]
    answer = {
        "status": "converted",
        "change": "renamed",
        "route": "same_id",
        "read_at": {"first": 84, "last": 84},
        "candidates": [
            {"best": True, "target": "RACK1", "gene": "ENSG00000204628.14"},
            {"best": False, "target": "X", "gene": "ENSG00000000001.1"},
        ],
        "notes": [{"code": "contested", "tone": "warning"}, {"code": "renamed", "tone": "fact"}],
    }
    found = check.summary(answer)
    assert found == {
        "status": "converted",
        "change": "renamed",
        "route": "same_id",
        "read_at": 84,
        "targets": ["RACK1"],
        "genes": ["ENSG00000204628"],
        "others": ["X"],
        "warnings": ["contested"],
    }
    assert check.differences(found, found) == []
    assert check.differences({**found, "others": []}, found) == ["others: said [], found ['X']"]


class Server:
    """A server of one made-up gene, for the checker: named OLD to release 2, NEW from 3, each of another year.

    Read at release 4 its answer is the gene ``last``.
    """

    def __init__(self, target: str = "NEW", last: str = "G1.2") -> None:
        self.target = target
        self.last = last

    def __call__(self, path: str, query: dict[str, Any], _body: Any) -> Any:
        if path == "/releases":
            return {"releases": [{"release": r, "year": 2000 + r} for r in (1, 2, 3, 4)]}
        if path.endswith("/convert"):
            release = query.get("from_release", 4)
            gene = {"best": True, "target": self.target, "gene": self.last if release == 4 else "G1.2"}
            read = {"first": release, "last": release}
            body = {"status": "converted", "change": "renamed", "route": "same_id", "read_at": read, "notes": []}
            return {**body, "candidates": [gene]}
        if path.endswith("/each-database"):
            return {
                "conversions": [{"database": "D", "result": self(path.removesuffix("/each-database"), query, None)}]
            }
        if path.endswith("/genes-named"):
            releases = [1, 2] if query["name"] == "OLD" else [3, 4]
            return {"matches": [{"gene": "G1.1", "database": "D", "synonym": False, "releases": releases}]}
        if "/genes/" in path:
            names = [
                {"name": "OLD", "database": "D", "synonym": False, "releases": [1, 2]},
                {"name": "NEW", "database": "D", "synonym": False, "releases": [3, 4]},
                {"name": "OLD", "database": "D", "synonym": True, "releases": [3, 4]},
            ]
            return {"active": [[1, 4]], "versions": [], "names": names, "before": [], "after": []}
        return {"releases": [1, 2, 3, 4], "content_digest": "d", "assemblies": [{"name": "A", "serves": [1, 2, 3, 4]}]}


def test_the_check_reads_the_facts_and_the_years_of_a_text() -> None:
    check = script()
    named = {"gene": "G1", "name": "OLD", "database": "D", "synonym": False, "releases": [1, 2]}
    answer = {"status": "converted", "route": "same_id", "targets": ["NEW"], "genes": ["G1"], "read_at": 1}
    one = {
        "identifier": "OLD",
        "from_release": 1,
        "to_release": None,
        "to_database": None,
        "text": "NEW was named OLD until 2002.",
        "answer": answer,
        "facts": [named, {"gene": "G1", "listed": [1, 4]}, {"release": 4, "assembly": "A"}],
    }
    data: dict[str, Any] = {
        "organism": "o",
        "checked_on": "d",
        "last_release": 4,
        "conversions": {"one": one},
        "followed": {"gene": "G1", "databases": ["D"], "names": ["OLD", "NEW"]},
        "convert": {
            "key": "one",
            "beside": [{"database": "D", "label": "D", "ids": ["NEW"]}],
            "to_try": [{"key": "one", "says": "a name of 2001"}],
        },
        "names": [],
        "plain": {"identifier": "NEW", "gene": "G1"},
    }

    def problems(server: Server, **changed: Any) -> list[str]:
        found: list[str] = check.Checker(server, {**data, "conversions": {"one": {**one, **changed}}}).problems()
        return found

    assert problems(Server()) == []
    assert problems(Server("OTHER")) == [
        "conversions.one: targets: said ['NEW'], found ['OTHER']",
        "convert: D: said ['NEW'], found ['OTHER']",
    ]
    assert problems(Server(last="G2.1")) == [
        "convert: at 4: genes: said ['G1'], found ['G2']",
        "plain: NEW gives ['G2']",
    ]
    data["convert"]["to_try"][0]["says"] = "a name of 1999"
    assert problems(Server()) == ["convert: no release of its facts is of 1999"]
    data["convert"]["to_try"] = []
    assert problems(Server(), text="In 1999 it was OLD.") == ["conversions.one: no release of its facts is of 1999"]
    wrong = {**named, "releases": [1, 3]}
    assert problems(Server(), facts=[wrong], text="It was OLD.") == [f"conversions.one: not so: {json.dumps(wrong)}"]
    data["followed"] = {"gene": "G1", "databases": ["D"], "names": ["NEW"]}
    assert problems(Server()) == ["followed: names: said ['NEW'], found ['OLD', 'NEW']"]
    data["followed"]["names"] = ["OLD", "NEW"]
    assert problems(Server(), facts=[{"says": "x"}], text="It was.") == ['conversions.one: not so: {"says": "x"}']
