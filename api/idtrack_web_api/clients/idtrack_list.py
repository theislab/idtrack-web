#!/usr/bin/env python3
"""Convert a list of gene identifiers of any length over IDTrack's HTTP API, and write one table.

    python idtrack_list.py genes.txt converted.tsv --to-database "HGNC Symbol"

The list holds one identifier a line. It is dated once as a whole, sent in parts that the server accepts, and written
as one table (tab-separated values) with one row per identifier, in the order of the list. The server is asked again
where it says to wait, and where its answer breaks off. The finished parts stand in ``converted.tsv.part`` until the
table is whole: the same command goes on from them after an interruption. Needs Python 3.8 or later and nothing else.

For the same table next year, name the release and the data, both of which stand in the first lines of a table: the
program converts with the graph of that digest, and stops where the server holds another.

    python idtrack_list.py genes.txt converted.tsv --to-release 116 --graph 0c48a186f46a

It exits with 1 where the request or a file must change, and with 75 where the same command may do later.

From Python:

    from idtrack_list import convert_list
    table = convert_list(["GNB2L1", "SEPT2"], to_database="HGNC Symbol", from_release=84)  # the table as text
"""

from __future__ import annotations

import argparse
import hashlib
import http.client
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from functools import partial
from itertools import takewhile
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Sequence
    from email.message import Message

SERVER = "https://idtrack.app"
#: How IDTrack is cited; the line ``# cite`` of a table names the version that answered too.
CITATION = (
    "Inecik, K. (2026). IDTrack: Cross-Temporal and Cross-Database Biological Identifier Mapping [Software]. "
    "https://github.com/theislab/idtrack"
)
#: The fewest characters that name a graph by its digest.
DIGEST_MIN = 12
#: How often a request is sent before the client gives up, and how often where what comes is not what was asked for.
TRIES, BROKEN_TRIES = 10, 3
#: A name and its numbered copies (TP53, TP53-1): the server answers them together, so they stay in one request.
COPY = re.compile(r"(.+)[-_.][0-9]+")


class ApiError(Exception):
    """An answer that is an error: its ``code`` (stable, to branch on), its message, and whether it may do later."""

    def __init__(self, code: str, message: str, *, later: bool = False) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.later = later


def say(text: str) -> None:
    """Report on standard error: the table may be written to standard output."""
    print(text, file=sys.stderr, flush=True)


def error_of(answer: urllib.error.HTTPError) -> ApiError:
    """Return the error an answer states."""
    try:
        with answer:
            error = json.loads(answer.read())["error"]
        return ApiError(error["code"], error["message"])
    except (ValueError, KeyError, TypeError, OSError, http.client.HTTPException):  # a proxy's page, for one
        return ApiError(f"http_{answer.code}", str(answer.reason))


def ask(address: str, read: Callable[[str], Any], body: str | None = None) -> tuple[Any, Message]:
    """Return what *read* makes of an answer's text, and the answer's headers.

    ``body`` (lines of text) makes the request a POST. The request is sent again where the server says to wait, where
    no answer comes or one breaks off, and where *read* finds another thing than was asked for (``ValueError``).
    """
    data = None if body is None else body.encode("utf-8")
    headers = {"User-Agent": "idtrack_list.py", "Content-Type": "text/plain; charset=utf-8"}
    if not address.startswith(("https://", "http://")):
        code = "no_server"
        raise ApiError(code, f"a server's address begins with https://, not {address.partition('/api/')[0]}")
    request = urllib.request.Request(address, data, headers)
    slow = broken = 0
    for attempt in range(1, TRIES + 1):
        wait = min(60, 2 ** (attempt - 1))
        try:
            with urllib.request.urlopen(request, timeout=120) as answer:
                return read(answer.read().decode("utf-8")), answer.headers
        except urllib.error.HTTPError as answer:
            problem = error_of(answer)
            slow += problem.code == "request_budget_exceeded"
            last = slow == 2 or not (answer.code in {408, 429} or answer.code >= 500)
            asked = answer.headers.get("Retry-After") or ""
            wait = max(wait, int(asked) if asked.isdigit() else 0)
            why = problem.code
        except (OSError, http.client.HTTPException) as error:  # no connection, or one that broke off
            problem = ApiError("no_answer", str(getattr(error, "reason", error)) or type(error).__name__)
            last, why = False, str(problem)
        except ValueError as error:
            problem = ApiError("broken_answer", str(error))
            broken += 1
            last, why = broken == BROKEN_TRIES, str(problem)
        if last or attempt == TRIES:
            problem.later = not last
            raise problem
        say(f"waiting {wait} s ({why})")
        time.sleep(wait)
    raise AssertionError


def groups(identifiers: Iterable[str]) -> list[list[str]]:
    """Return the list's distinct identifiers, each name together with its numbered copies."""
    root = {name: name for name in identifiers}

    def find(name: str) -> str:
        while root[name] != name:
            name = root[name]
        return name

    for name in list(root):
        copy = COPY.fullmatch(name)
        if copy and copy.group(1) in root:
            root[find(name)] = find(copy.group(1))
    tied: dict[str, list[str]] = {}
    for name in root:
        tied.setdefault(find(name), []).append(name)
    return list(tied.values())


def parts(tied: Sequence[list[str]], size: int) -> list[list[list[str]]]:
    """Return groups joined into parts of at most *size* identifiers (a larger group is a part of its own)."""
    made: list[list[list[str]]] = []
    room = 0
    for group in tied:
        if not made or len(group) > room:
            made.append([])
            room = size
        made[-1].append(group)
        room -= len(group)
    return made


def table_of(answer: str, names: list[str]) -> tuple[list[str], str, list[str]]:
    """Return an answer's lines: what made it, the column names, and the rows, one for each of *names* in their order.

    The lines above the column names begin with ``# ``. So may an identifier, and so its row: only the first run counts.
    """
    lines = answer.rstrip("\n").split("\n")
    made = list(takewhile(lambda line: line.startswith("# "), lines))
    columns, rows = "".join(lines[len(made) : len(made) + 1]), lines[len(made) + 1 :]
    cells = [row.partition("\t")[0] for row in rows]
    if [cell[1:-1].replace('""', '"') if cell.startswith('"') else cell for cell in cells] != names:
        msg = f"the {len(rows)} rows answered are not those of the {len(names)} identifiers sent"
        raise ValueError(msg)
    return made, columns, rows


class Kept:
    """The answers of a run as they come, kept in a file, so that an interrupted run goes on from them.

    A line of JSON each, with the key of what was asked: the answers to another list, with other options, of another
    server or of other data are passed over. Without a path they are held for this run alone.
    """

    def __init__(self, path: str | None) -> None:
        self.path = None if path is None else Path(path)
        self.file = io.StringIO() if self.path is None else self.path.open("a+", encoding="utf-8", newline="")
        self.key = ""
        self.answers: list[dict[str, Any]] = []

    def __enter__(self) -> Kept:
        return self

    def __exit__(self, failed: object, *_: object) -> None:
        """Close the file, and say what it is for where the run did not end."""
        self.file.close()
        if self.path is None:
            return
        if self.path.exists() and not self.path.stat().st_size:
            self.path.unlink()
        elif failed and self.answers:
            say(f"What is done is kept in {self.path}: asked again, the run goes on from there.")

    def read(self, asked: object) -> None:
        """Read the answers the file holds of what is asked now."""
        self.key = hashlib.sha256(json.dumps(asked).encode()).hexdigest()
        self.file.seek(0)
        text = self.file.read()
        if text and not text.endswith("\n"):  # its last line was cut off
            self.file.write("\n")
        for line in text.split("\n"):
            try:
                answer = json.loads(line)
            except ValueError:
                continue
            if answer["of"] == self.key:
                self.answers.append(answer)

    def add(self, **answer: Any) -> None:
        """Keep an answer."""
        self.answers.append(answer)
        self.file.write(json.dumps({"of": self.key, **answer}) + "\n")
        self.file.flush()

    def clear(self) -> None:
        """Drop every answer."""
        self.answers = []
        self.file.seek(0)
        self.file.truncate()

    def those_with(self, field: str) -> list[dict[str, Any]]:
        """Return the answers that hold *field*."""
        return [answer for answer in self.answers if field in answer]


def date_whole(address: str, distinct: list[str], count: int, kept: Kept) -> dict[str, Any]:
    """Return when a list was written and the releases it fits, dated once and whole.

    A longer list than the server dates (*count*) is dated by identifiers spread evenly over it.
    """
    if not kept.those_with("read_at"):
        count = min(len(distinct), count)
        sample = "\n".join(distinct[i * len(distinct) // count] for i in range(count))
        found, _ = ask(address, json.loads, sample)
        fits = found["dating"]["range"]
        kept.add(
            read_at=found["read_at"],
            list_releases=None if fits is None else f"{fits['first']}-{fits['last']}",
            dating=found["dating"]["sentence"],
            reading=found["reading"],
        )
    return kept.those_with("read_at")[0]


def convert_parts(address: str, tied: list[list[str]], size: int, data: list[str | None], kept: Kept) -> dict[str, str]:
    """Return the row of every identifier, asked in parts of at most *size*; those kept are not asked again."""
    rows = {name: row for answer in kept.those_with("rows") for name, row in answer["rows"]}
    count = sum(len(group) for group in tied)
    if rows:
        say(f"{len(rows)} of {count} identifiers, by an earlier run")
    waiting = parts([group for group in tied if group[0] not in rows], size)
    while waiting:
        part = waiting.pop(0)
        names = [name for group in part for name in group]
        try:
            (made, columns, answered), headers = ask(address, partial(table_of, names=names), "\n".join(names))
        except ApiError as error:
            if error.code != "request_budget_exceeded" or len(part) == 1:
                raise
            waiting[:0] = [part[: len(part) // 2], part[len(part) // 2 :]]  # too much work for one request: halved
            continue
        kept.add(made=made, columns=columns, rows=list(zip(names, answered)))
        if data_of(headers) != data or columns != kept.those_with("rows")[0]["columns"]:
            kept.clear()
            code = "server_changed"
            raise ApiError(code, "the server's data or version changed during the run; run it again", later=True)
        rows.update(zip(names, answered))
        say(f"{len(rows)} of {count} identifiers")
    return rows


def data_of(headers: Message) -> list[str | None]:
    """Return what answered: the graph and IDTrack's version. The answers of two do not belong in one table."""
    return [headers["Idtrack-Graph-Digest"], headers["Idtrack-Version"]]


def check_graph(graph: str | None, held: str | None, organism: str) -> None:
    """Stop where the server's graph is not the one named by the first characters of its digest."""
    if graph is None:
        return
    if len(graph) < DIGEST_MIN:
        code = "no_digest"
        raise ApiError(code, f"a graph is named by {DIGEST_MIN} or more characters of its digest, not by {graph!r}")
    if not (held or "").startswith(graph.lower()):
        code = "other_graph"
        raise ApiError(
            code,
            f"the server converts {organism} with the graph {held}, not {graph}. The Python package converts with the "
            f"one you name: idtrack fetch --digest {graph}",
        )


def convert_list(
    identifiers: Iterable[str],
    organism: str = "homo_sapiens",
    to_database: str | None = None,
    to_release: int | None = None,
    from_release: int | str | None = "infer",
    from_database: str | None = None,
    server: str = SERVER,
    *,
    inference: bool = True,
    graph: str | None = None,
    kept: str | None = None,
) -> str:
    """Convert a list and return its table as text.

    Args:
        identifiers: The identifiers.
        organism: The organism (``homo_sapiens``, ``mus_musculus``).
        to_database: What to convert to (``HGNC Symbol``, ``base_ensembl_gene``); ``None``: Ensembl gene IDs.
        to_release: The Ensembl release to convert to; ``None``: the last one the server holds.
        from_release: The release the list was written at (``93``), a range (``"92-94"``), ``"infer"`` (dated from the
            list) or ``None`` (each identifier is read where it holds at the target release, else at the last release
            that had it).
        from_database: The database the identifiers are of; ``None``: any.
        server: The server's address.
        inference: Whether IDTrack may add its own inferred links to Ensembl's gene and transcript history.
        graph: The digest of the graph to convert with, or its first 12 characters or more: where the server holds
            another, nothing is converted. ``None``: the graph the server holds.
        kept: A file for the finished parts, from which the same call goes on after an interruption; it stays until you
            remove it. ``None``: they are held for this call alone.

    Returns:
        str: The table: lines that say what made it, each beginning with ``#``, then the column names, then one row per
        identifier, in the order given.
    """
    # A file's byte order mark is no part of its first name, nor is the space around any.
    stripped = (name.replace("\ufeff", "").strip() for name in identifiers)
    identifiers = [name for name in stripped if name]
    if not identifiers:
        msg = "empty_list"
        raise ApiError(msg, "the list holds no identifier")
    api = server.rstrip("/") + "/api/v1"
    lists = f"{api}/organisms/{urllib.parse.quote(organism, safe='')}"
    asked: dict[str, Any] = {
        "from_release": from_release,
        "to_release": to_release,
        "to_database": to_database,
        "from_database": from_database,
        "inference": None if inference else "false",
    }
    said: dict[str, str] = {}
    with Kept(kept) as done:
        limits, _ = ask(api + "/limits", json.loads)
        data = data_of(ask(lists, json.loads)[1])
        check_graph(graph, data[0], organism)
        done.read([lists, data, asked, identifiers])
        tied = groups(identifiers)
        if from_release == "infer":
            address = lists + "/dating" + ("" if to_release is None else f"?to_release={to_release}")
            dated = date_whole(address, [name for group in tied for name in group], limits["dating_max"], done)
            asked["from_release"], asked["list_releases"] = dated["read_at"], dated["list_releases"]
            said = {"dating": dated["dating"], "reading": dated["reading"]}
            say(f"Dating: {said['dating']}.\n{said['reading']}")
        query = {name: value for name, value in asked.items() if value is not None}
        address = f"{lists}/convert/batch?{urllib.parse.urlencode({**query, 'provenance': 'true'})}"
        rows = convert_parts(address, tied, limits["batch_max"], data, done)

    # What made the table, as IDTrack writes and reads it, for the whole list rather than for its first part.
    answers = done.those_with("rows")
    header = list(answers[0]["made"])
    for i, line in enumerate(header):
        if line.startswith("# command "):
            header[i] = f"# command idtrack_list.py, {len(answers)} requests to {server}"
        elif line.startswith("# options "):
            options = {**json.loads(line[len("# options ") :]), **said}
            header[i] = "# options " + json.dumps(options, sort_keys=True)
    return "\n".join([*header, answers[0]["columns"], *(rows[name] for name in identifiers)]) + "\n"


def lines_of(data: bytes) -> list[str]:
    """Return the lines of a file, whatever ends them: UTF-8, or as spreadsheets write text, UTF-16 or Windows-1252."""
    text = None
    for encoding in ["utf-16"] if data[:2] in {b"\xff\xfe", b"\xfe\xff"} else ["utf-8", "cp1252"]:
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None or "\0" in text:
        code = "not_text"
        raise ApiError(code, "the list is not a text file with one identifier a line")
    return text.replace("\r\n", "\n").replace("\r", "\n").split("\n")


def convert_into(table: Path, identifiers: Iterable[str], parts_in: str | None = None, **options: Any) -> None:
    """Convert a list into a file, which appears once it is whole.

    Until then the finished parts stand beside it, or in the folder *parts_in*, which may outlast the one the table is
    written in (beside it too where that folder cannot be made).
    """
    if table.is_dir():
        code = "no_table"
        raise ApiError(code, f"{table} is a folder; name the file to write")
    folder = table.parent
    if parts_in is not None:
        try:
            Path(parts_in).mkdir(parents=True, exist_ok=True)
            folder = Path(parts_in)
        except OSError as error:
            say(f"no folder for the finished parts, which stand beside the table instead: {error}")
    part, new = folder / f"{table.name}.part", Path(f"{table}.new")
    new.write_bytes(convert_list(identifiers, **options, kept=str(part)).encode())
    new.replace(table)
    part.unlink(missing_ok=True)


def main() -> None:
    """Read the command line, convert the list and write its table."""
    parser = argparse.ArgumentParser(
        description="Convert a list of gene identifiers with IDTrack and write one table.",
        epilog=f"To cite: {CITATION} (the first lines of a table name the version and the data)",
    )
    parser.add_argument("list", help="a file with one identifier a line (-: standard input)")
    parser.add_argument("table", nargs="?", default="-", help="the table to write (default: standard output)")
    parser.add_argument("--organism", default="homo_sapiens", help="default: homo_sapiens")
    parser.add_argument("--to-database", help='such as "HGNC Symbol" or base_ensembl_gene (default: Ensembl gene IDs)')
    parser.add_argument("--to-release", type=int, help="the Ensembl release to convert to (default: the server's last)")
    parser.add_argument(
        "--from-release", default="infer", help="93, 92-94, none, or infer: dated from the list (default)"
    )
    parser.add_argument("--from-database", help="the database the identifiers are of (default: any)")
    parser.add_argument(
        "--no-inference",
        dest="inference",
        action="store_false",
        help="follow Ensembl's gene and transcript history alone, without IDTrack's inferred links",
    )
    parser.add_argument("--graph", help="the digest of the graph to convert with; stops where the server holds another")
    parser.add_argument("--parts", help="a folder for the finished parts of a run (default: beside the table)")
    parser.add_argument("--server", default=SERVER, help="default: " + SERVER)
    given = vars(parser.parse_args())
    source, table, parts_in = given.pop("list"), given.pop("table"), given.pop("parts")
    if given["from_release"] == "none":
        given["from_release"] = None
    try:
        lines = lines_of(sys.stdin.buffer.read() if source == "-" else Path(source).read_bytes())
        written = Path(table).resolve()
        if table == "-":
            sys.stdout.buffer.write(convert_list(lines, **given).encode())
        elif written.exists() and not written.is_file() and not written.is_dir():  # a pipe, for one
            written.write_bytes(convert_list(lines, **given).encode())
        else:
            convert_into(written, lines, parts_in, **given)
    except (ApiError, OSError) as error:
        say(f"idtrack_list.py: {error}")
        sys.exit(75 if isinstance(error, ApiError) and error.later else 1)
    except KeyboardInterrupt:
        sys.exit(130)


if __name__ == "__main__":
    main()
