"""Ask a running server every example of the site and compare its answers with what the examples say.

    uv run --no-sync python ../scripts/check_examples.py http://127.0.0.1:8000 \
        [--record ../web/src/generated/example_answers]

For every organism the server holds that has examples (``idtrack_web_api/example_data/<organism>.json``; what a file
holds: ``idtrack_web_api/examples.py``), every conversion is asked, every list dated and converted, the two lists
joined, and every fact looked up: when a gene ID was listed, when a database gave a gene a name, which gene IDs Ensembl
passed into which, which assembly a release used, what a note of the answer says. The gene the home's picture follows
must be listed in every release, under the names its entry gives in their order. Convert's example is asked at every
release of the graph, since its page lets a visitor turn it to any: the answer must be the same at each, read at that
release or, once its ID is no longer listed, at the last that lists it; and its IDs in the other databases must be those
its entry gives. Every year in a text must be the date of a release among its facts. It prints each difference and exits
with 1 where there is one: an example whose answer changed is written again or replaced, and ``checked_on`` is set to
the graph's content digest once the rest holds.

With ``--record``, an organism without a difference has the answers of Convert's example, of Explore's rows and of the
API's first request, and the genes of the first of its names, written to ``<folder>/<organism>.json``, the dating and
the answers of the first of its lists, written to ``<folder>/<organism>.list.json``, and the join of its two lists,
written to ``<folder>/<organism>.pair.json``, all as the server sent them: the pages draw them before a visitor has
asked anything. They are recorded here, and not beside the documents' examples (``record_examples.py``), so that no
drawing is kept whose example was not checked against the same answer.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any

from idtrack_web_api import examples

API = "/api/v1"
#: A request to a server: the path, its query and its JSON body (``None``: a ``GET``), and the answer's JSON.
Ask = Callable[[str, dict[str, Any], Any], Any]
#: The record of a gene ID that the graph does not hold.
_NO_GENE: dict[str, Any] = {
    "active": [],
    "versions": [],
    "names": [],
    "before": [],
    "after": [],
}
_YEAR = re.compile(r"\b(?:19|20)\d\d\b")


def asker(base: str) -> Ask:
    """Return the requests of a running server.

    Args:
        base: The server's address.

    Returns:
        Ask: The function that asks it.
    """

    def ask(path: str, query: dict[str, Any], body: Any) -> Any:
        url = base + API + path + ("?" + urllib.parse.urlencode(query) if query else "")
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(  # noqa: S310 - the server given
            url,
            data=data,
            headers={"Accept": "application/json", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310 - the server given
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            return json.loads(error.read())

    return ask


def runs(releases: Iterable[int], held: list[int]) -> list[list[int]]:
    """Return a set of releases as runs of releases that follow each other in a graph.

    Args:
        releases: The releases.
        held: Every release of the graph, ascending.

    Returns:
        list[list[int]]: Each run's first and last release.
    """
    wanted = set(releases)
    found: list[list[int]] = []
    before = None
    for release in held:
        if release in wanted:
            if before in wanted and found:
                found[-1][1] = release
            else:
                found.append([release, release])
        before = release
    return found


def stable(gene: str) -> str:
    """Return an Ensembl gene ID without its version."""
    return gene.partition(".")[0]


def summary(answer: dict[str, Any]) -> dict[str, Any]:
    """Return what an example says about an answer (its ``answer``), read from the answer itself.

    Args:
        answer: An answer of ``/convert``.

    Returns:
        dict[str, Any]: The status, the change, the route, the release read at (its last), the best answers and their
        gene IDs without versions, the other answers, and the codes of the warnings.
    """
    best = [c for c in answer["candidates"] if c["best"]]
    return {
        "status": answer["status"],
        "change": answer["change"],
        "route": answer["route"],
        "read_at": answer["read_at"]["last"] if answer["read_at"] else None,
        "targets": sorted({c["target"] for c in best}),
        "genes": sorted({stable(c["gene"]) for c in best}),
        "others": sorted({c["target"] for c in answer["candidates"] if not c["best"]}),
        "warnings": sorted({n["code"] for n in answer["notes"] if n["tone"] == "warning"}),
    }


def differences(expected: dict[str, Any], found: dict[str, Any]) -> list[str]:
    """Return where a found answer differs from the expected one, field by field."""
    return [
        f"{key}: said {value!r}, found {found.get(key)!r}" for key, value in expected.items() if found.get(key) != value
    ]


class Checker:
    """The examples of one organism, checked against a server."""

    def __init__(self, ask: Ask, data: dict[str, Any]) -> None:
        self.ask = ask
        self.data = data
        self.base = f"/organisms/{data['organism']}"
        self.description = ask(self.base, {}, None)
        self.releases: list[int] = self.description["releases"]
        self.years = {r["release"]: r["year"] for r in ask("/releases", {}, None)["releases"]}
        self.assemblies = {r: a["name"] for a in self.description["assemblies"] for r in a["serves"]}
        self.recorded: dict[str, Any] = {}
        self.recorded_lists: dict[str, Any] = {}
        self.recorded_pair: dict[str, Any] | None = None
        self._genes: dict[str, dict[str, Any]] = {}
        self._named: dict[str, dict[str, Any]] = {}

    def problems(self) -> list[str]:
        """Ask every example; return what differs, each with the example's place in the file."""
        found: list[str] = []
        digest = self.description["content_digest"]
        if self.data["checked_on"] != digest:
            found.append(f"checked_on: the examples were checked on another graph; this one is {digest}")
        if self.data["last_release"] != self.releases[-1]:
            found.append(f"last_release: the graph's is {self.releases[-1]}")
        for key, conversion in self.data["conversions"].items():
            found += [f"conversions.{key}: {p}" for p in self.conversion(key, conversion)]
        for key, listed in self.data.get("lists", {}).items():
            found += [f"lists.{key}: {p}" for p in self.listed_answers(key, listed)]
        if "pair" in self.data:
            pair = self.data["pair"]
            self.recorded_pair = self.joined(pair)
            releases = (pair["from_release_a"], pair["from_release_b"])
            said = [
                *self.pair(pair, self.recorded_pair),
                *self.dated(f"{pair['label']}. {pair['text']}", [], releases),
            ]
            found += [f"pair: {p}" for p in said]
        if "ways" in self.data:
            two, name = self.data["ways"]["two"], self.data["ways"]["name"]
            found += [f"ways.two: {p}" for p in self.pair(two, self.joined(two))]
            found += [f"ways.name: {p}" for p in self.facts(name["facts"], None)]
        found += [f"convert: {p}" for p in self.convert(self.data["convert"])]
        for entry in self.data["names"]:
            said = [
                *self.facts(entry["facts"], None),
                *self.dated(entry["text"], entry["facts"], ()),
            ]
            found += [f"names.{entry['name']}: {p}" for p in said]
        found += [f"followed: {p}" for p in self.followed(self.data["followed"])]
        plain = self.data["plain"]
        answer = self.ask(f"{self.base}/convert", {"identifier": plain["identifier"]}, None)
        genes = summary(answer)["genes"] if "candidates" in answer else None
        if genes != [plain["gene"]]:
            found.append(f"plain: {plain['identifier']} gives {genes}")
        return found

    def conversion(self, key: str, conversion: dict[str, Any]) -> list[str]:
        """Check one conversion: its answer, its facts and the years of its text."""
        answer = self.ask(
            f"{self.base}/convert",
            {**examples.query_of(conversion), "explain": "true"},
            None,
        )
        if "candidates" not in answer:
            return [f"the server refused it: {answer.get('error')}"]
        self.recorded[key] = answer
        settings = (
            conversion["answer"]["read_at"],
            conversion["from_release"],
            conversion["to_release"],
        )
        return [
            *differences(conversion["answer"], summary(answer)),
            *self.facts(conversion["facts"], answer),
            *self.dated(
                conversion["text"],
                conversion["facts"],
                [r for r in settings if r is not None],
            ),
        ]

    def convert(self, shown: dict[str, Any]) -> list[str]:
        """Check what stands under Convert's form: its example at every release, its IDs elsewhere, the ones to try."""
        example = self.data["conversions"][shown["key"]]
        asked = examples.query_of(example)
        expected = {part: example["answer"][part] for part in ("status", "route", "genes")}
        listed = self.gene(stable(example["identifier"]))["active"]
        found = []
        for release in self.releases:
            answer = self.ask(f"{self.base}/convert", {**asked, "from_release": release}, None)
            if "candidates" not in answer:
                found.append(f"at {release}: the server refused it")
                continue
            before = [min(last, release) for first, last in listed if first <= release]
            at = {**expected, "read_at": before[-1] if before else None}
            found += [f"at {release}: {p}" for p in differences(at, summary(answer))]
        elsewhere = self.ask(f"{self.base}/convert/each-database", asked, None)["conversions"]
        ids = {c["database"]: summary(c["result"])["targets"] for c in elsewhere}
        found += differences({one["database"]: one["ids"] for one in shown["beside"]}, ids)
        for one in shown["to_try"]:
            release = self.data["conversions"][one["key"]]["from_release"]
            found += self.dated(one["says"], [], [] if release is None else [release])
        return found

    def facts(self, facts: list[dict[str, Any]], answer: dict[str, Any] | None) -> list[str]:
        """Look every fact up; return those the server does not hold."""
        return [f"not so: {json.dumps(fact)}" for fact in facts if not self.holds(fact, answer)]

    def holds(self, fact: dict[str, Any], answer: dict[str, Any] | None) -> bool:
        """Return whether a fact holds on the server (its kinds: ``idtrack_web_api/examples.py``)."""
        if "listed" in fact:
            listed: list[list[int]] = [list(run) for run in self.gene(fact["gene"])["active"]]
            return fact["listed"] in listed
        if "into" in fact:
            return self.passed(fact)
        if "name" in fact:
            releases = [
                r
                for m in self.named(fact["name"])
                if stable(m["gene"]) == fact["gene"]
                and m["database"] == fact["database"]
                and m["synonym"] == fact["synonym"]
                for r in m["releases"]
            ]
            return fact["releases"] in runs(releases, self.releases)
        if "assembly" in fact:
            named: str | None = self.assemblies.get(fact["release"])
            return named == str(fact["assembly"])
        return answer is not None and any(fact["says"] in note["text"] for note in answer["notes"])

    def gene(self, gene: str) -> dict[str, Any]:
        """Return the record of a gene ID (empty: the graph does not hold it)."""
        if gene not in self._genes:
            page = self.ask(f"{self.base}/genes/{gene}", {}, None)
            self._genes[gene] = page if "active" in page else {**_NO_GENE}
        return self._genes[gene]

    def followed(self, followed: dict[str, Any]) -> list[str]:
        """Check the gene the home's picture follows: where it is listed, and its names through the releases."""
        page = self.gene(followed["gene"])
        given = {
            (name["database"], release): name["name"]
            for name in page["names"]
            if not name["synonym"]
            for release in name["releases"]
        }
        names: list[str] = []
        for release in self.releases:
            at = [given[database, release] for database in followed["databases"] if (database, release) in given]
            if at and at[0] not in names[-1:]:
                names.append(at[0])
        expected = {
            "listed": [[self.releases[0], self.releases[-1]]],
            "names": followed["names"],
        }
        return differences(expected, {"listed": [list(run) for run in page["active"]], "names": names})

    def passed(self, fact: dict[str, Any]) -> bool:
        """Return whether Ensembl's record passes these gene IDs into those at a release, and no others with them."""
        old, new = fact["at"]
        sources = {
            stable(event["source"])
            for gene in fact["into"]
            for event in self.gene(gene)["before"]
            if (event["old_release"], event["new_release"]) == (old, new)
        }
        targets = {
            stable(event["target"])
            for gene in fact["from"]
            for event in self.gene(gene)["after"]
            if (event["old_release"], event["new_release"]) == (old, new)
        }
        one_way = sources == set(fact["from"]) if len(fact["into"]) == 1 else targets == set(fact["into"])
        return one_way and sources >= set(fact["from"]) and targets >= set(fact["into"])

    def name(self, name: str) -> dict[str, Any]:
        """Return the answer of a name, exactly as it is written: the genes it was given to and their lives."""
        if name not in self._named:
            self._named[name] = self.ask(f"{self.base}/genes-named", {"name": name}, None)
        return self._named[name]

    def named(self, name: str) -> list[dict[str, Any]]:
        """Return the genes a name was given to, exactly as it is written."""
        matches: list[dict[str, Any]] = self.name(name).get("matches", [])
        return matches

    def dated(self, text: str, facts: list[dict[str, Any]], releases: Iterable[int]) -> list[str]:
        """Return the years of a text that no release of its facts was published in.

        A run of releases gives the years of its first, of its last and of the one after it: what ended with a release
        is said to have ended by the next.
        """
        years = {self.years[r] for r in releases}
        for fact in facts:
            first, last = fact.get("releases") or fact.get("listed") or fact.get("at") or [fact.get("release")] * 2
            if first is not None:
                years |= {self.years[r] for r in (first, last, last + 1) if r in self.years}
        return [f"no release of its facts is of {y}" for y in _YEAR.findall(text) if int(y) not in years]

    def batch(self, listed: dict[str, Any], from_release: Any) -> list[dict[str, Any]]:
        """Return a list's answers."""
        body = {
            "identifiers": listed["identifiers"],
            "to_database": listed["to_database"],
        }
        if from_release is not None:
            body["from_release"] = from_release
        results: list[dict[str, Any]] = self.ask(f"{self.base}/convert/batch", {}, body)["results"]
        return results

    def listed_answers(self, key: str, listed: dict[str, Any]) -> list[str]:
        """Check one list: the releases it dates to and its answers, counted by their status."""
        said = listed["answer"]
        asked = {"identifiers": listed["identifiers"], "each_identifier": True}
        answer = self.ask(f"{self.base}/dating", {}, asked)
        dating = answer["dating"]
        dated = [dating["range"]["first"], dating["range"]["last"]] if dating["datable"] else None
        results = self.batch(listed, listed["from_release"])
        self.recorded_lists[key] = {"dating": answer, "results": results}
        found: dict[str, Any] = {"dated": dated, "statuses": counted(results)}
        if "statuses_without_release" in said:
            found["statuses_without_release"] = counted(self.batch(listed, None))
        if (release := said.get("none_listed_at")) is not None:
            still = [i for i in listed["identifiers"] if any(a <= release <= b for a, b in self.versions(i))]
            found["none_listed_at"] = None if still else release
        years = [] if dated is None else [{"releases": dated}]
        return [*differences(said, found), *self.dated(listed["text"], years, ())]

    def versions(self, identifier: str) -> list[list[int]]:
        """Return the runs of releases that list one version of a gene ID."""
        versions = self.gene(stable(identifier))["versions"]
        return [list(run) for v in versions if v["gene"] == identifier for run in v["active"]]

    def joined(self, pair: dict[str, Any]) -> dict[str, Any]:
        """Return the join of two lists."""
        body = {key: pair[key] for key in ("a", "b", "from_release_a", "from_release_b")}
        answer: dict[str, Any] = self.ask(f"{self.base}/join", {}, {**body, "each_identifier": True})
        return answer

    def pair(self, pair: dict[str, Any], answer: dict[str, Any]) -> list[str]:
        """Check two lists by their join: how many genes of the first keep their partner by name and by history."""
        methods = answer["join"]["summary"]["methods"]
        found = {
            said: {part: methods[method]["a"][part]["features"] for part in ("kept", "another_gene", "lost")}
            for said, method in (("by_name", "by_symbol"), ("by_history", "history"))
        }
        for counts in found.values():
            counts["pairs"] = counts["kept"] + counts["another_gene"]
        return differences(pair["answer"], found)


def counted(results: list[dict[str, Any]]) -> dict[str, int]:
    """Return how many answers have each status."""
    return dict(Counter(r["status"] for r in results))


def shown_first(data: dict[str, Any]) -> list[str]:
    """Return the keys of the conversions whose answers a page draws before it asks."""
    api_first = data["api_first"]
    return sorted(
        {
            data["convert"]["key"],
            *data["explore"],
            api_first["first"],
            *(then for then, _ in api_first["release_changes"]),
        }
    )


def main(base: str, record: Path | None) -> int:
    """Check every organism the server holds; return the exit status."""
    ask = asker(base.rstrip("/"))
    held = [o["organism"] for o in ask("/organisms", {}, None)["organisms"]]
    failed = False
    for organism in held:
        data = examples.data_of(organism)
        if data is None:
            print(f"{organism}: no examples")
            continue
        checker = Checker(ask, data)
        problems = checker.problems()
        for problem in problems:
            print(f"{organism}: {problem}")
        failed = failed or bool(problems)
        if problems:
            continue
        print(f"{organism}: every example holds")
        if record is not None:
            record.mkdir(parents=True, exist_ok=True)
            answers = {key: checker.recorded[key] for key in shown_first(data)}
            name = checker.name(data["names"][0]["name"])
            kept = {organism: {"answers": answers, "name": name}}
            if data.get("lists"):
                kept[f"{organism}.list"] = checker.recorded_lists[next(iter(data["lists"]))]
            if checker.recorded_pair is not None:
                kept[f"{organism}.pair"] = checker.recorded_pair
            for file, content in kept.items():
                text = json.dumps(
                    {"checked_on": data["checked_on"], **content}, ensure_ascii=False, separators=(",", ":")
                )
                (record / f"{file}.json").write_text(text + "\n", encoding="utf-8")
    return 1 if failed else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("server", help="The server to ask.")
    parser.add_argument("--record", type=Path, help="The folder of the recorded answers.")
    arguments = parser.parse_args()
    sys.exit(main(arguments.server, arguments.record))
