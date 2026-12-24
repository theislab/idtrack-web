"""The clients to download, run as a user runs them: against this api, and against a server that makes them wait."""

from __future__ import annotations

import http.server
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import threading
import time
import urllib.request
from typing import TYPE_CHECKING, Any

import pytest
import uvicorn
from idtrack.output import read_tsv

from idtrack_web_api import citation, clients
from idtrack_web_api.app import asgi_app
from idtrack_web_api.clients import idtrack_list
from tests.conftest import settings_of
from tests.test_endpoints import sample_identifiers

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

    from fastapi.testclient import TestClient
    from idtrack.api import API

    from idtrack_web_api.graphs import Registry

BATCH = "/api/v1/organisms/pig/convert/batch"


@pytest.fixture(scope="module")
def server(cut_store: Path, cut_registry: Registry) -> Iterator[str]:
    """A server whose requests hold few identifiers, so that a list goes in many parts."""
    settings = settings_of(cut_store, rate_per_minute=0, batch_max=7, dating_max=11, join_max=5)
    running = uvicorn.Server(
        uvicorn.Config(asgi_app(settings, cut_registry), host="127.0.0.1", port=0, log_level="error")
    )
    thread = threading.Thread(target=running.run, daemon=True)
    thread.start()
    while not running.started:
        time.sleep(0.02)
    port = running.servers[0].sockets[0].getsockname()[1]
    yield f"http://127.0.0.1:{port}"
    running.should_exit = True
    thread.join(10)


@pytest.fixture(scope="module")
def listed(cut_idtrack: API) -> list[str]:
    """Identifiers with a repeated one, one the graph does not hold, and a name far from its numbered copies."""
    names = sample_identifiers(cut_idtrack, 40)
    return ["HSPB1", *names, "NOT_A_GENE", names[0], "INS", "HSPB1-1", "HSPB1-1-2"]


def without_comments(text: str) -> str:
    return "".join(line for line in text.splitlines(keepends=True) if not line.startswith("# "))


@pytest.mark.parametrize("name", clients.CLIENTS)
def test_a_client_asks_the_server_it_was_taken_from(client: TestClient, name: str) -> None:
    response = client.get(f"/clients/{name}")
    assert response.status_code == 200
    assert response.headers["content-type"] == f"{clients.CLIENTS[name][0]}; charset=utf-8"
    assert clients.SERVER not in response.text
    assert name.endswith(".nf") or '"http://testserver"' in response.text
    assert client.get(f"/clients/{name}", headers={"If-None-Match": response.headers["etag"]}).status_code == 304
    for text in ("/llms.txt", "/llms-full.txt"):
        assert f"http://testserver/clients/{name}" in client.get(text).text
    assert f"/clients/{name}" in client.get("/api/v1").json()["clients"]


def test_an_unknown_client_is_not_found(client: TestClient) -> None:
    error = client.get("/clients/__init__.py")
    assert error.status_code == 404 and error.json()["error"]["allowed"] == list(clients.CLIENTS)


def test_a_list_in_parts_is_the_list_in_one_request(
    server: str, client: TestClient, listed: list[str], tmp_path: Path
) -> None:
    """Run as a program: the table of one request over the whole list, whatever the parts."""
    source, table = tmp_path / "genes.txt", tmp_path / "converted.tsv"
    source.write_text("\n".join(listed) + "\n", encoding="utf-8")
    command = [sys.executable, idtrack_list.__file__, str(source), str(table), "--server", server]
    options = ["--organism", "pig", "--from-release", "none", "--to-release", "100", "--to-database", "EntrezGene"]
    done = subprocess.run([*command, *options], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    whole = client.post(
        BATCH,
        params={"to_release": 100, "to_database": "EntrezGene"},
        content="\n".join(listed),
        headers={"content-type": "text/plain"},
    )
    written = table.read_text(encoding="utf-8")
    assert without_comments(written) == whole.text
    assert "copy:" in written
    frame, provenance = read_tsv(str(table))
    assert list(frame["query"]) == listed
    assert provenance is not None
    assert (provenance.options["to_database"], provenance.options["to_release"]) == ("EntrezGene", 100)
    assert provenance.command is not None and provenance.command.startswith("idtrack_list.py, ")
    refused = subprocess.run([*command, "--organism", "cow"], capture_output=True, text=True, check=False)
    assert refused.returncode == 1 and "unknown_organism: " in refused.stderr


# ------------------------------------------------------------------------------------------------------------------
# Whatever the list holds, each row is its own identifier's

#: Files that hold a list as people write it, and the identifiers each holds.
LISTS: dict[str, tuple[bytes, list[str]]] = {
    "a comment on top": (
        b"# DE genes, padj < 0.05\nHSPB1\nINS\nTP53\nHSPB1\n",
        ["# DE genes, padj < 0.05", "HSPB1", "INS", "TP53", "HSPB1"],
    ),
    "comments in the middle of a list of several parts": (
        b"HSPB1\nINS\n# up\n#down\n# \n" + b"".join(b"GENE%d\n" % i for i in range(9)) + b"# up\nTP53\n",
        ["HSPB1", "INS", "# up", "#down", "#", *(f"GENE{i}" for i in range(9)), "# up", "TP53"],
    ),
    "a # inside a name": (b"HSPB1#2\nINS # insulin\nINS\n", ["HSPB1#2", "INS # insulin", "INS"]),
    "repeated names": (b"INS\nHSPB1\nINS\nINS\nHSPB1\n", ["INS", "HSPB1", "INS", "INS", "HSPB1"]),
    "blank lines": (b"\n\nINS\n  \n\t\nHSPB1\n\n", ["INS", "HSPB1"]),
    "CRLF, with a byte order mark": (b"\xef\xbb\xbfINS\r\nHSPB1\r\n# x\r\n", ["INS", "HSPB1", "# x"]),
    "CR alone": (b"INS\rHSPB1\r", ["INS", "HSPB1"]),
    "Latin-1": ("# G\u00e8nes\nINS\nHSPB1\n".encode("latin-1"), ["# G\u00e8nes", "INS", "HSPB1"]),
    "UTF-8": ("# G\u00e8nes \u2191\nINS\n".encode(), ["# G\u00e8nes \u2191", "INS"]),
    "UTF-16": ("INS\r\nHSPB1\r\n".encode("utf-16"), ["INS", "HSPB1"]),
    "quotes": (b'"INS"\nHSP"B1\n\'INS\'\nINS', ['"INS"', 'HSP"B1', "'INS'", "INS"]),
    "words of a table and of R": (b"NA\nquery\nTRUE\nINS\n", ["NA", "query", "TRUE", "INS"]),
    "one name, no line end": (b"INS", ["INS"]),
    "one comment": (b"# INS", ["# INS"]),
}


def command_of(program: str, folder: Path, server: str) -> list[str]:
    """Return the command that converts ``genes.txt`` of a folder into ``converted.tsv``, as either program takes it."""
    name = {"python": "idtrack_list.py", "r": "idtrack_list.R"}[program]
    interpreter = sys.executable if program == "python" else r_with_packages()
    if interpreter is None:
        pytest.skip("no R with the packages httr2 and jsonlite")
    (folder / name).write_text(clients.text(name, server), encoding="utf-8")
    options = ["--to-database", "EntrezGene", "--organism", "pig"]
    return [interpreter, name, "genes.txt", "converted.tsv", *options]


def run(folder: Path, command: list[str]) -> subprocess.CompletedProcess[str]:
    """Run a command in a folder, in a locale that is not UTF-8, as many a job's is."""
    env = {**os.environ, "LC_ALL": "C"}
    return subprocess.run(command, cwd=folder, env=env, capture_output=True, text=True, check=False)


def run_python(folder: Path, server: str) -> subprocess.CompletedProcess[str]:
    """Convert ``genes.txt`` of a folder with the Python program."""
    return run(folder, command_of("python", folder, server))


def run_r(folder: Path, server: str) -> subprocess.CompletedProcess[str]:
    """Convert ``genes.txt`` of a folder with the R program."""
    return run(folder, command_of("r", folder, server))


def run_nextflow(folder: Path, server: str) -> subprocess.CompletedProcess[str]:
    """Convert ``genes.txt`` of a folder with the command of the Nextflow process, as Nextflow writes it for a shell: a
    path in it is escaped, so this one holds a space and an apostrophe."""
    program = folder / "idtrack_list.py"
    program.write_text(clients.text(program.name, server), encoding="utf-8")
    program.chmod(0o755)
    (folder / "python3").symlink_to(sys.executable)
    (folder / "it's a list.txt").write_bytes((folder / "genes.txt").read_bytes())
    command = clients.text("idtrack_list.nf", server).split('"""')[1]
    given = {
        "list": r"it\'s\ a\ list.txt",
        "workflow.workDir": str(folder / "work"),
        "options": "--to-database 'EntrezGene' --organism pig",
    }
    for name, value in given.items():
        command = command.replace(f"${{{name}}}", value)
    assert "$" not in command
    env = {**os.environ, "PATH": f"{folder}{os.pathsep}{os.environ['PATH']}"}
    done = subprocess.run(
        ["bash", "-ue", "-c", command], cwd=folder, env=env, capture_output=True, text=True, check=False
    )
    if done.returncode == 0:
        (folder / "it's a list.txt.idtrack.tsv").rename(folder / "converted.tsv")
    return done


PROGRAMS = {"python": run_python, "r": run_r, "nextflow": run_nextflow}


@pytest.mark.parametrize("name", LISTS)
@pytest.mark.parametrize("program", PROGRAMS)
def test_every_row_is_its_own_identifiers(
    program: str, name: str, server: str, client: TestClient, tmp_path: Path
) -> None:
    """The program's table, read as IDTrack reads it, holds for each identifier the row the API gives it in JSON."""
    data, identifiers = LISTS[name]
    (tmp_path / "genes.txt").write_bytes(data)
    done = PROGRAMS[program](tmp_path, server)
    assert done.returncode == 0, done.stderr
    frame, provenance = read_tsv(str(tmp_path / "converted.tsv"))
    assert list(frame["query"]) == identifiers
    assert provenance is not None
    asked = {key: provenance.options[key] for key in ("from_release", "to_database")}
    results = client.post(BATCH, json={"identifiers": identifiers, **asked}).json()["results"]
    assert list(frame["status"]) == [result["status"] for result in results]
    assert list(frame["notes"]) == [";".join(note["code"] for note in result["notes"]) for result in results]


@pytest.mark.parametrize("program", ["python", "r"])
def test_a_program_stops_at_rows_that_are_not_those_it_asked_for(program: str, shifting: str, tmp_path: Path) -> None:
    """A row too few (Python), or another identifier's (R): asked again twice, then no table, and the words say why."""
    names = "INS\nMISSING\nHSPB1\n" if program == "python" else "INS\nOTHER\nHSPB1\n"
    (tmp_path / "genes.txt").write_text(names, encoding="utf-8")
    done = PROGRAMS[program](tmp_path, shifting)
    assert done.returncode == 1
    assert done.stderr.count("broken_answer: the ") == 3
    assert "are not those of the 3 identifiers sent" in done.stderr
    assert not (tmp_path / "converted.tsv").exists()


def test_a_file_that_is_no_list_is_told_in_one_line(tmp_path: Path) -> None:
    source = tmp_path / "genes.txt"
    command = [sys.executable, idtrack_list.__file__, str(source), "converted.tsv"]
    for data, said in ((None, "No such file"), (b"PK\x03\x04\x00\x00", "not_text: the list is not a text file")):
        if data is not None:
            source.write_bytes(data)
        done = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True, check=False)
        assert done.returncode == 1 and said in done.stderr and done.stderr.count("\n") == 1


# ------------------------------------------------------------------------------------------------------------------
# Whatever happens to a run


class Line(http.server.BaseHTTPRequestHandler):
    """A line to the server on which the n-th list converted meets a fault."""

    upstream: str
    faults: dict[int, str]
    lists: list[list[str]]

    def log_message(self, *_: Any) -> None:
        """Say nothing on the terminal."""

    def answer(self, status: int, data: bytes, headers: dict[str, str], length: int | None = None) -> None:
        """Answer, with the length stated where it is another than the data's."""
        self.send_response(status)
        for name, value in {**headers, "Content-Length": str(length or len(data))}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def forward(self) -> None:
        """Pass the request on and its answer back, or break off as the plan says."""
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        fault = None
        if "/convert/batch" in self.path:
            self.lists.append(body.decode().split("\n"))
            fault = self.faults.get(len(self.lists))
        if fault == "reset":
            self.connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
            self.connection.close()
            return
        if fault in {"502", "401", "200"}:
            self.answer(int(fault), b"<html>a proxy's page</html>", {"Content-Type": "text/html"})
            return
        headers = {"Content-Type": self.headers.get("Content-Type") or ""}
        asked = urllib.request.Request(self.upstream + self.path, body or None, headers)  # noqa: S310 - the test's own
        with urllib.request.urlopen(asked) as answer:  # noqa: S310
            data = answer.read()
            kept = {name: answer.headers[name] for name in ("Idtrack-Graph-Digest", "Idtrack-Version")}
        if fault == "other graph":
            kept["Idtrack-Graph-Digest"] = "another"
        self.answer(200, data[: len(data) // 2] if fault == "cut" else data, kept, len(data))

    def do_GET(self) -> None:
        """Pass a read on."""
        self.forward()

    def do_POST(self) -> None:
        """Pass a list on."""
        self.forward()


@pytest.fixture
def line(server: str) -> Iterator[tuple[str, type[Line]]]:
    """A line to the server whose faults a test sets."""
    handler = type("Handler", (Line,), {"upstream": server, "faults": {}, "lists": []})
    held = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=held.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{held.server_port}", handler
    held.shutdown()
    held.server_close()


GENES = ["HSPB1", "# up", "INS", "HSPB1-1", *(f"GENE{i}" for i in range(20)), "TP53", "HSPB1"]


def rows_of(folder: Path) -> str:
    """Return the table a run wrote, without the lines that say what made it."""
    return without_comments((folder / "converted.tsv").read_text(encoding="utf-8"))


@pytest.mark.parametrize("program", ["python", "r"])
def test_an_answer_that_breaks_off_is_asked_for_again(
    program: str, server: str, line: tuple[str, type[Line]], tmp_path: Path
) -> None:
    """Cut in half, a proxy's page in its place, no answer at all: the table is that of a line without a fault."""
    address, handler = line
    (tmp_path / "genes.txt").write_text("\n".join(GENES), encoding="utf-8")
    command = command_of(program, tmp_path, server)
    assert run(tmp_path, command).returncode == 0
    whole = rows_of(tmp_path)
    handler.faults = {1: "cut", 3: "502", 5: "200", 7: "reset"}
    done = run(tmp_path, command_of(program, tmp_path, address))
    assert done.returncode == 0, done.stderr
    assert len(handler.lists) == 8
    assert "waiting 1 s (http_502)" in done.stderr and "waiting 1 s (broken_answer: " in done.stderr
    assert done.stderr.count("waiting 1 s (no_answer: ") == 2
    assert rows_of(tmp_path) == whole


@pytest.mark.parametrize("program", ["python", "r"])
def test_an_interrupted_run_goes_on_from_its_finished_parts(
    program: str, server: str, line: tuple[str, type[Line]], tmp_path: Path
) -> None:
    """The same command asks only what is missing; another option, or other data, begins again."""
    address, handler = line
    part = tmp_path / "converted.tsv.part"
    (tmp_path / "genes.txt").write_text("\n".join(GENES), encoding="utf-8")
    assert run(tmp_path, command_of(program, tmp_path, server)).returncode == 0
    whole = rows_of(tmp_path)
    (tmp_path / "converted.tsv").unlink()
    command = command_of(program, tmp_path, address)
    handler.faults = {3: "401"}
    done = run(tmp_path, command)
    assert done.returncode == 1 and "http_401" in done.stderr
    assert "What is done is kept in" in done.stderr and "converted.tsv.part" in done.stderr
    assert not (tmp_path / "converted.tsv").exists()
    first = handler.lists[:2]
    # Killed while it wrote a line: what stands whole is used, the cut line is not.
    with part.open("a", encoding="utf-8") as file:
        file.write(part.read_text(encoding="utf-8").splitlines()[-1][:40])
    held = part.read_bytes()
    handler.lists.clear()
    handler.faults = {}
    done = run(tmp_path, command)
    assert done.returncode == 0, done.stderr
    assert f"{len(first[0]) + len(first[1])} of {len(set(GENES))} identifiers, by an earlier run" in done.stderr
    asked = [name for names in handler.lists for name in names]
    assert sorted([*first[0], *first[1], *asked]) == sorted(set(GENES))
    assert rows_of(tmp_path) == whole and not part.exists()
    # The parts of other options are not used.
    part.write_bytes(held)
    handler.lists.clear()
    assert run(tmp_path, [*command, "--from-release", "100"]).returncode == 0
    assert sorted(name for names in handler.lists for name in names) == sorted(set(GENES))
    assert not part.exists()
    # Data that changed under the run: no table, and nothing kept of it.
    (tmp_path / "converted.tsv").unlink()
    handler.lists.clear()
    handler.faults = {2: "other graph"}
    done = run(tmp_path, command)
    assert done.returncode == (75 if program == "python" else 1) and "server_changed" in done.stderr
    assert not (tmp_path / "converted.tsv").exists() and not part.exists()


@pytest.mark.parametrize("program", ["python", "r"])
def test_a_table_that_cannot_be_written_is_told_before_anything_is_asked(
    program: str, line: tuple[str, type[Line]], tmp_path: Path
) -> None:
    (tmp_path / "genes.txt").write_text("INS\n", encoding="utf-8")
    (tmp_path / "folder").mkdir()
    command = command_of(program, tmp_path, line[0])
    for table, said in (("nowhere/converted.tsv", "nowhere"), ("folder", "is a folder")):
        command[3] = table
        done = run(tmp_path, command)
        assert done.returncode == 1 and said in done.stderr and "Traceback" not in done.stderr
    assert not line[1].lists
    assert not [path for path in tmp_path.rglob("*") if path.suffix in {".part", ".new"}]


def test_why_a_client_waits_is_said_at_once(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(time, "sleep", lambda _: None)
    with pytest.raises(idtrack_list.ApiError) as caught:
        idtrack_list.convert_list(["INS"], server="http://127.0.0.1:9")
    assert caught.value.code == "no_answer"
    assert "refused" in capsys.readouterr().err.split("\n")[0]
    with pytest.raises(idtrack_list.ApiError) as caught:
        idtrack_list.convert_list(["INS"], server="idtrack.app")
    assert str(caught.value) == "no_server: a server's address begins with https://, not idtrack.app"


def test_a_program_that_the_server_may_answer_later_says_so_by_its_exit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """75 where the same command may do later (what a pipeline repeats a task for), 1 where something must change."""
    monkeypatch.setattr(time, "sleep", lambda _: None)
    (tmp_path / "genes.txt").write_text("INS\n", encoding="utf-8")
    for server, status in (("http://127.0.0.1:9", 75), ("idtrack.app", 1)):
        monkeypatch.setattr(sys, "argv", ["idtrack_list.py", str(tmp_path / "genes.txt"), "-", "--server", server])
        with pytest.raises(SystemExit) as left:
            idtrack_list.main()
        assert left.value.code == status


@pytest.mark.parametrize("program", ["python", "r"])
def test_a_program_converts_with_the_graph_it_is_given_or_not_at_all(
    program: str, server: str, line: tuple[str, type[Line]], tmp_path: Path
) -> None:
    """The first characters of the digest name the graph: with another at the server nothing is converted."""
    (tmp_path / "genes.txt").write_text("INS\nHSPB1\n", encoding="utf-8")
    command = command_of(program, tmp_path, line[0])
    with urllib.request.urlopen(f"{server}/api/v1/organisms/pig") as answer:  # noqa: S310 - the test's own
        digest = answer.headers["Idtrack-Graph-Digest"]
    for graph, said in (("0" * 12, "other_graph: "), (digest[:4], "no_digest: ")):
        done = run(tmp_path, [*command, "--graph", graph])
        assert done.returncode == 1 and said in done.stderr
    assert not line[1].lists and not (tmp_path / "converted.tsv").exists()
    done = run(tmp_path, [*command, "--graph", digest[:12].upper()])
    assert done.returncode == 0, done.stderr


@pytest.mark.parametrize("program", ["python", "r"])
def test_the_finished_parts_stand_where_they_are_asked_to(
    program: str, server: str, line: tuple[str, type[Line]], tmp_path: Path
) -> None:
    """A task of a pipeline begins again in a new folder: it goes on from the parts in the folder it is given."""
    (tmp_path / "genes.txt").write_text("\n".join(GENES), encoding="utf-8")
    line[1].faults = {3: "401"}
    options = ["--parts", str(tmp_path / "kept" / "parts")]
    assert run(tmp_path, [*command_of(program, tmp_path, line[0]), *options]).returncode == 1
    assert [path.name for path in tmp_path.rglob("*.part")] == ["converted.tsv.part"]
    again = tmp_path / "again"
    again.mkdir()
    (again / "genes.txt").write_text("\n".join(GENES), encoding="utf-8")
    line[1].faults = {}
    done = run(again, [*command_of(program, again, line[0]), *options])
    assert done.returncode == 0 and "by an earlier run" in done.stderr
    assert not list(tmp_path.rglob("*.part"))
    # A folder that cannot be made: the parts stand beside the table.
    (tmp_path / "file").write_text("", encoding="utf-8")
    done = run(again, [*command_of(program, again, server), "--parts", str(tmp_path / "file" / "parts")])
    assert done.returncode == 0 and "beside the table instead" in done.stderr


@pytest.mark.parametrize("program", ["python", "r"])
def test_a_program_and_its_table_say_how_idtrack_is_cited(program: str, server: str, tmp_path: Path) -> None:
    """The reference is the documentation's; a table names the version that answered in it."""
    command = command_of(program, tmp_path, server)
    told = run(tmp_path, [*command[:2], "--help"])
    assert told.returncode == 0
    without_version = re.sub(r" \(version [^)]*\)", "", citation.reference())
    assert without_version in " ".join(told.stdout.split())
    (tmp_path / "genes.txt").write_text("INS\n", encoding="utf-8")
    assert run(tmp_path, command).returncode == 0
    assert f"# cite {citation.reference()}" in (tmp_path / "converted.tsv").read_text(encoding="utf-8").splitlines()


def test_a_list_is_followed_in_ensembls_history_alone_where_that_is_asked(server: str, tmp_path: Path) -> None:
    """The site's switch of the inferred links is an option of both programs, sent with every part."""
    source, table = tmp_path / "genes.txt", tmp_path / "converted.tsv"
    source.write_text("HSPB1\n", encoding="utf-8")
    command = [sys.executable, idtrack_list.__file__, str(source), str(table), "--server", server, "--organism", "pig"]
    for option, inference in ([], True), (["--no-inference"], False):
        assert subprocess.run([*command, *option], capture_output=True, check=False).returncode == 0
        _, provenance = read_tsv(str(table))
        assert provenance is not None and provenance.options["inference"] is inference
    assert 'inference = if (!inference) "false"' in clients.text("idtrack_list.R", server)


def test_a_list_is_dated_once_and_whole(server: str, client: TestClient, cut_idtrack: API, tmp_path: Path) -> None:
    """More names than the server dates: those sent are spread over the list, and every part is read where they say."""
    from idtrack.crosswalk import gene_ids_at

    genes = [gene for ids in gene_ids_at(cut_idtrack, 80).values() for gene in ids][:30]
    table = tmp_path / "table.tsv"
    table.write_text(idtrack_list.convert_list(genes, "pig", server=server), encoding="utf-8")
    spread = [genes[i * 30 // 11] for i in range(11)]
    dated = client.post("/api/v1/organisms/pig/dating", json={"identifiers": spread}).json()
    _, provenance = read_tsv(str(table))
    assert provenance is not None and dated["read_at"] is not None
    assert provenance.options["from_release"] == dated["read_at"]
    assert provenance.options["dating"] == dated["dating"]["sentence"]
    whole = client.post(BATCH, json={"identifiers": genes, "from_release": dated["read_at"]}, params={"format": "tsv"})
    assert without_comments(table.read_text(encoding="utf-8")) == whole.text


# ------------------------------------------------------------------------------------------------------------------
# A server that makes a client wait, or cannot do so much at once


class Busy(http.server.BaseHTTPRequestHandler):
    """Refuses the first request of each kind, then answers; a part of more than two identifiers needs too much time."""

    waits: list[str]
    parts: list[int]

    def log_message(self, *_: Any) -> None:
        """Say nothing on the terminal."""

    def send(self, status: int, body: str, **headers: str) -> None:
        """Answer."""
        self.send_response(status)
        for name, value in {"Content-Length": str(len(body)), "Idtrack-Graph-Digest": "d", **headers}.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        self.wfile.write(body.encode())

    def refuse(self, status: int, code: str) -> None:
        """Answer an error that says to wait."""
        error = {"error": {"code": code, "message": "Wait."}}
        self.send(status, json.dumps(error, separators=(",", ":")), Content_Type="application/json", Retry_After="0")

    def do_GET(self) -> None:
        """The bounds, after a refusal."""
        if not self.waits:
            self.waits.append("limits")
            self.refuse(503, "server_busy")
            return
        self.send(200, json.dumps({"batch_max": 4, "dating_max": 10}), Content_Type="application/json")

    def do_POST(self) -> None:
        """A part of the list."""
        names = self.rfile.read(int(self.headers["Content-Length"])).decode().split("\n")
        self.parts.append(len(names))
        if len(names) > 2:
            self.refuse(503, "request_budget_exceeded")
        elif len(self.waits) == 1:
            self.waits.append("part")
            self.refuse(429, "rate_limited")
        else:
            rows = "".join(f"{name}\tanswer\n" for name in names)
            self.send(200, f'# IDTrack 1\n# command x\n# options {{"a": 1}}\nquery\ttarget\n{rows}')


@pytest.fixture
def busy() -> Iterator[tuple[str, type[Busy]]]:
    """A server that first makes a client wait, and never does more than two identifiers a request."""
    handler = type("Handler", (Busy,), {"waits": [], "parts": []})
    held = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=held.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{held.server_port}", handler
    held.shutdown()
    held.server_close()


class Shifting(Busy):
    """Leaves out the row of ``MISSING``, and answers another identifier than ``OTHER``."""

    def do_GET(self) -> None:
        """The bounds."""
        self.send(200, json.dumps({"batch_max": 4, "dating_max": 10}), Content_Type="application/json")

    def do_POST(self) -> None:
        """The dating, or a part of the list."""
        names = self.rfile.read(int(self.headers["Content-Length"])).decode().split("\n")
        if "/dating" in self.path:
            dated = {"read_at": None, "reading": "Read as given.", "dating": {"sentence": "No date", "range": None}}
            self.send(200, json.dumps(dated), Content_Type="application/json")
            return
        rows = "".join(f"{name.replace('OTHER', 'TP53')}\tanswer\n" for name in names if name != "MISSING")
        self.send(200, f'# IDTrack 1\n# command x\n# options {{"a": 1}}\nquery\ttarget\n{rows}')


@pytest.fixture
def shifting() -> Iterator[str]:
    """A server whose rows are not those asked for."""
    held = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Shifting)
    threading.Thread(target=held.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{held.server_port}"
    held.shutdown()
    held.server_close()


def test_a_client_waits_and_sends_smaller_parts(busy: tuple[str, type[Busy]], monkeypatch: pytest.MonkeyPatch) -> None:
    waited: list[float] = []
    monkeypatch.setattr(time, "sleep", waited.append)
    server, handler = busy
    text = idtrack_list.convert_list(list("ABCDEF"), from_release=None, server=server)
    rows = "".join(f"{name}\tanswer\n" for name in "ABCDEF")
    assert text == (
        f'# IDTrack 1\n# command idtrack_list.py, 3 requests to {server}\n# options {{"a": 1}}\nquery\ttarget\n{rows}'
    )
    # Four at once twice, then in halves (the first after a wait), then the last two.
    assert handler.parts == [4, 4, 2, 2, 2, 2]
    assert len(waited) == 3 and all(seconds >= 1 for seconds in waited)


def test_a_client_gives_up_on_a_request_that_is_wrong(server: str) -> None:
    with pytest.raises(idtrack_list.ApiError) as caught:
        idtrack_list.convert_list(["INS"], "pig", to_database="hgnc", server=server)
    assert caught.value.code == "unknown_database" and "Did you mean `HGNC Symbol`?" in str(caught.value)
    with pytest.raises(idtrack_list.ApiError) as caught:
        idtrack_list.convert_list([" ", ""], server=server)
    assert caught.value.code == "empty_list"


def test_a_name_and_its_copies_stay_in_one_part() -> None:
    tied = idtrack_list.groups(["A", "B-1", "C", "A-1", "B", "A-1-2", "D.7", "C"])
    assert tied == [["A", "A-1", "A-1-2"], ["B-1", "B"], ["C"], ["D.7"]]
    assert idtrack_list.parts(tied, 3) == [[tied[0]], [tied[1], tied[2]], [tied[3]]]


# ------------------------------------------------------------------------------------------------------------------
# R, and Nextflow


def r_with_packages() -> str | None:
    """Return the Rscript whose library holds the client's packages (``IDTRACK_WEB_TEST_RSCRIPT``, else the path's)."""
    rscript = os.environ.get("IDTRACK_WEB_TEST_RSCRIPT") or shutil.which("Rscript")
    if rscript is None:
        return None
    asked = "quit(status = !all(vapply(c('httr2', 'jsonlite'), requireNamespace, TRUE, quietly = TRUE)))"
    return rscript if subprocess.run([rscript, "-e", asked], capture_output=True, check=False).returncode == 0 else None


@pytest.fixture(scope="module")
def rscript() -> str:
    """An R that can run the client (else the test is skipped)."""
    found = r_with_packages()
    if found is None:
        pytest.skip("no R with the packages httr2 and jsonlite")
    return found


def test_the_client_in_r_writes_the_same_table(
    rscript: str, server: str, busy: tuple[str, type[Busy]], listed: list[str], tmp_path: Path
) -> None:
    source, table = tmp_path / "genes.txt", tmp_path / "converted.tsv"
    source.write_text("\n".join(listed) + "\n", encoding="utf-8")
    program = tmp_path / "idtrack_list.R"
    program.write_text(clients.text("idtrack_list.R", server), encoding="utf-8")
    options = ["--to-database", "EntrezGene", "--organism", "pig"]
    command = [rscript, str(program), str(source), str(table), *options]
    done = subprocess.run(command, capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    written = table.read_text(encoding="utf-8")
    python = idtrack_list.convert_list(listed, "pig", "EntrezGene", server=server)
    assert without_comments(written) == without_comments(python)
    frame, provenance = read_tsv(str(table))
    assert list(frame["query"]) == listed and provenance is not None
    assert provenance.options["to_database"] == "EntrezGene" and "dating" in provenance.options
    # A server that makes it wait: the same parts as in Python.
    waiting, handler = busy
    script = (
        f"source({json.dumps(str(program))}); "
        f"table <- convert_list(LETTERS[1:6], from_release = NULL, server = {json.dumps(waiting)}); "
        "cat(table$query, attr(table, 'made_by')[2])"
    )
    done = subprocess.run([rscript, "-e", script], capture_output=True, text=True, check=False)
    assert done.stdout == f"A B C D E F # command idtrack_list.R, 3 requests to {waiting}", done.stderr
    assert handler.parts == [4, 4, 2, 2, 2, 2]


def test_the_process_runs_in_nextflow(server: str, tmp_path: Path) -> None:
    """Nextflow itself, where it is (``IDTRACK_WEB_TEST_NEXTFLOW``, else the path's): a table for each list, whatever
    its name holds."""
    nextflow = os.environ.get("IDTRACK_WEB_TEST_NEXTFLOW") or shutil.which("nextflow")
    if nextflow is None:
        pytest.skip("no Nextflow")
    (tmp_path / "bin").mkdir()
    (tmp_path / "lists").mkdir()
    program = tmp_path / "bin" / "idtrack_list.py"
    program.write_text(clients.text(program.name, server), encoding="utf-8")
    program.chmod(0o755)
    (tmp_path / "idtrack_list.nf").write_text(clients.text("idtrack_list.nf", server), encoding="utf-8")
    names = ["plain.txt", "with a space.txt", "it's (1).txt"]
    for name in names:
        (tmp_path / "lists" / name).write_text("# up\nINS\n", encoding="utf-8")
    (tmp_path / "main.nf").write_text(
        "include { IDTRACK_LIST } from './idtrack_list'\n"
        "workflow { IDTRACK_LIST(Channel.fromPath('lists/*.txt'), '--organism pig --to-release 100') }\n",
        encoding="utf-8",
    )
    done = subprocess.run([nextflow, "run", "main.nf"], cwd=tmp_path, capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stdout + done.stderr
    tables = {path.name: path for path in tmp_path.glob("work/*/*/*.idtrack.tsv")}
    assert sorted(tables) == sorted(f"{name}.idtrack.tsv" for name in names)
    for table in tables.values():
        assert list(read_tsv(str(table))[0]["query"]) == ["# up", "INS"]
