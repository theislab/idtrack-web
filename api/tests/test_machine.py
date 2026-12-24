"""The scripts that build the image and keep the site on a machine (deploy/build_image.sh, deploy/vm/), run in a
checkout of the test's own with a stand-in for Docker: which commit an image states, and what is refused."""

from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
import yaml

REPOSITORY = Path(__file__).resolve().parents[2]
DEPLOY = REPOSITORY / "deploy"
#: git as a test uses it: no setting of the machine's or the user's, an author of its own.
GIT = {
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
    **{f"GIT_{who}_{what}": "test" for who in ("AUTHOR", "COMMITTER") for what in ("NAME", "EMAIL")},
}

#: A Docker that says of every image the commit in ``built_from``, holds the images of ``images``, writes down what
#: else it was told to do, and lets the file ``fails`` name what fails: a step, and for a container's its image.
DOCKER = r"""#!/usr/bin/env bash
image="$(sed -n 's/^IDTRACK_WEB_IMAGE=idtrack-web://p' .env 2> /dev/null)"
fails() { grep -qsx "$1" "$FAKE/fails"; }
case "$*" in
    "image inspect -f {{index .Config.Labels \"org.opencontainers.image.revision\"}} "*) cat "$FAKE/built_from"; exit ;;
    "image inspect "*) grep -qsx "${3#idtrack-web:}" "$FAKE/images"; exit ;;
    "images "*) cat "$FAKE/images"; exit ;;
    "compose logs "*) echo "the log of $image"; exit ;;
    "compose ps -q "*) echo "a-container-of-${4}"; exit ;;
    "inspect -f {{.Image}} a-container-of-"*) echo "what-${4#a-container-of-}-ran"; exit ;;
    "inspect -f {{range .Mounts}}"*Caddyfile*) echo "$PWD/Caddyfile"; exit ;;
    "inspect -f {{range .Mounts}}"*maintenance.html*) echo "$PWD/maintenance.html"; exit ;;
    "compose exec -T caddy cat "*) cat "$FAKE/page" 2> /dev/null || cat maintenance.html; exit ;;
esac
echo "$*" >> "$FAKE/done"
case "$*" in
    "build "*)
        [[ ! -e "$FAKE/slow" ]] || { touch "$FAKE/building"; while [[ -e "$FAKE/slow" ]]; do /bin/sleep 0.05; done; }
        ! fails build || exit 1
        sed 's/.* -t idtrack-web:\([^ ]*\) .*/\1/' <<< "$*" >> "$FAKE/images" ;;
    "image rm "*) sed -i "/^${3#idtrack-web:}\$/d" "$FAKE/images" ;;
    "compose run "*) ! fails data || exit 2; ! fails memory || exit 137 ;;
    "compose up "*) if fails "up once"; then : > "$FAKE/fails"; exit 1; fi; ! fails "up $image" ;;
    "compose exec -T caddy "*) cat > "$FAKE/given"; ! fails reload || { echo "no such directive"; exit 1; } ;;
    "compose exec "*) cat > /dev/null; ! fails "conversion $image" ;;
esac
"""


#: What hands Caddy its file as it runs.
RELOADED = "compose exec -T caddy caddy reload"


def run(command: list[str], **environment: str) -> subprocess.CompletedProcess[str]:
    """Run a command with the test's git and what else it is given, its output kept."""
    return subprocess.run(
        command, env={**os.environ, **GIT, **environment}, capture_output=True, text=True, check=False, timeout=60
    )


def git(folder: Path, *arguments: str) -> str:
    """Run git in a folder; return what it printed."""
    done = run(["git", "-C", str(folder), *arguments])
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


@pytest.fixture
def checkout(tmp_path: Path) -> Path:
    """A checkout that holds this tree's deployment and its version, committed once."""
    root = tmp_path / "checkout"
    shutil.copytree(DEPLOY, root / "deploy", ignore=shutil.ignore_patterns("*.env", ".env"))
    (root / "api").mkdir()
    shutil.copy(REPOSITORY / "api" / "pyproject.toml", root / "api")
    for name in (".gitignore", ".gitattributes"):
        shutil.copy(REPOSITORY / name, root)
    git(tmp_path, "init", "-q", str(root))
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "one")
    return root


@pytest.fixture
def docker(tmp_path: Path) -> dict[str, str]:
    """The environment in which ``docker`` is the stand-in, and the lock and the state are the test's own."""
    fake = tmp_path / "bin"
    fake.mkdir()
    curl = """#!/usr/bin/env bash\necho "curl ${*: -1}" >> "$FAKE/done"; ! grep -qsx caddy "$FAKE/fails"\n"""
    for name, text in (("docker", DOCKER), ("curl", curl), ("sleep", "#!/bin/sh\n")):
        (fake / name).write_text(text, encoding="utf-8")
        (fake / name).chmod(0o755)
    return {
        "PATH": f"{fake}:{os.environ['PATH']}",
        "FAKE": str(fake),
        "IDTRACK_WEB_WATCH_LOCK": str(tmp_path / "lock"),
        "IDTRACK_WEB_STATE": str(tmp_path / "state"),
    }


def done_by(docker: dict[str, str]) -> list[str]:
    """Return what the stand-in was told to do."""
    path = Path(docker["FAKE"], "done")
    return path.read_text(encoding="utf-8").splitlines() if path.exists() else []


def test_the_files_know_their_commit(checkout: Path, tmp_path: Path) -> None:
    """A checkout names its commit, and says where its files are not the commit's (never for the machine's own two
    files, which git ignores); an export of it names the same commit; files that are neither do not know."""

    def named(root: Path) -> tuple[str, str]:
        done = run([str(root / "deploy" / "commit.sh")])
        assert done.returncode == 0, done.stderr
        return done.stdout.strip(), done.stderr

    commit = git(checkout, "rev-parse", "HEAD")
    (checkout / "deploy" / ".env").write_text("IDTRACK_WEB_IMAGE=idtrack-web:0\n", encoding="utf-8")
    assert named(checkout) == (commit, "")
    exported = tmp_path / "exported"
    exported.mkdir()
    git(checkout, "archive", "-o", str(tmp_path / "exported.tar"), "HEAD")
    shutil.unpack_archive(tmp_path / "exported.tar", exported, filter="data")
    assert named(exported) == (commit, "")
    (checkout / "api" / "added.py").write_text("", encoding="utf-8")
    assert named(checkout) == (f"{commit}-dirty", "")
    # A folder of files within another checkout is not that checkout.
    shutil.copytree(DEPLOY, checkout / "copied" / "deploy")
    printed, said = named(checkout / "copied")
    assert printed == "" and "its commit is not known" in said


def test_the_image_states_the_commit_it_was_built_from(checkout: Path, docker: dict[str, str]) -> None:
    """The build is given it, and the image keeps it as a label and as the server's setting, after every step that it
    would otherwise have run anew."""
    done = run([str(checkout / "deploy" / "build_image.sh"), "0.2.0", "docker"], **docker)
    assert done.returncode == 0, done.stderr
    [built] = done_by(docker)
    commit = git(checkout, "rev-parse", "HEAD")
    assert f" --build-arg IDTRACK_WEB_COMMIT={commit} " in built and " -t idtrack-web:0.2.0 " in built
    text = (DEPLOY / "Containerfile").read_text(encoding="utf-8")
    stated = text.index("ARG IDTRACK_WEB_COMMIT=\n")
    assert "ENV IDTRACK_WEB_COMMIT=$IDTRACK_WEB_COMMIT\n" in text[stated:]
    assert "org.opencontainers.image.revision=$IDTRACK_WEB_COMMIT\n" in text[stated:]
    assert not re.search(r"^(RUN|COPY|FROM) ", text[stated:], re.MULTILINE)


def test_a_conversion_that_fails_is_told_from_one_that_is_answered() -> None:
    """deploy/ask.py asks a gene ID of the graph's own record, and passes on nothing but an answer."""
    answers = {
        "/api/v1/health": (200, {"organisms": ["homo_sapiens"]}),
        "/api/v1/organisms/homo_sapiens/lineages": (200, {"releases": [115, 116], "ids": ["ENSG0", "ENSG1"]}),
    }
    asked: list[dict[str, list[str]]] = []

    class Api(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            address = urlsplit(self.path)
            if address.path.endswith("/convert"):
                asked.append(parse_qs(address.query))
            status, body = answers[address.path]
            self.send_response(status)
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

        def log_message(self, *_: object) -> None:
            pass

    def ask(port: int) -> tuple[int, str]:
        done = run([sys.executable, str(DEPLOY / "ask.py"), f"http://127.0.0.1:{port}"])
        assert done.stderr == ""
        return done.returncode, done.stdout

    convert = "/api/v1/organisms/homo_sapiens/convert"
    with ThreadingHTTPServer(("127.0.0.1", 0), Api) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        port = server.server_address[1]
        answers[convert] = (200, {"status": "converted"})
        status, said = ask(port)
        assert status == 0 and said.startswith("a conversion is answered: converted in ")
        answers[convert] = (500, {"error": {"code": "internal_error", "request_id": "a1"}})
        assert ask(port) == (1, "a conversion is not answered: 500 internal_error (request a1)\n")
        answers[convert] = (502, {})
        assert ask(port) == (1, "a conversion is not answered: 502 Bad Gateway\n")
        answers[convert] = (200, {"error": "no answer"})
        assert ask(port)[0] == 1
        server.shutdown()
    assert ask(port)[0] == 1  # nothing answers there any more
    assert len(asked) == 4
    assert all(a["identifier"] == ["ENSG0"] and a["to_release"][0] in {"115", "116"} for a in asked)


def test_the_refresh_builds_only_the_commit_that_runs(checkout: Path, docker: dict[str, str]) -> None:
    """Whatever it is, a release or not; anything else checked out, or changed, is an update and not a refresh."""
    refresh = [str(checkout / "deploy" / "vm" / "refresh_images.sh")]
    (checkout / "deploy" / ".env").write_text("IDTRACK_WEB_IMAGE=idtrack-web:0.2.0-1234abcd\n", encoding="utf-8")
    built_from = Path(docker["FAKE"], "built_from")
    commit = git(checkout, "rev-parse", "HEAD")
    for other, said in (("", "not stated"), ("0" * 40, "0" * 40), (f"{commit}-dirty", f"{commit}-dirty")):
        built_from.write_text(f"{other}\n", encoding="utf-8")
        done = run(refresh, **docker)
        assert done.returncode == 1 and f"built from commit '{said}'" in done.stderr, done.stderr
    assert not [line for line in done_by(docker) if "build" in line or "up" in line]


def test_the_refresh_goes_back_to_the_images_that_ran(checkout: Path, docker: dict[str, str]) -> None:
    """It keeps the images the containers run before it pulls or builds, and where the site does not answer on the new
    ones it keeps their log, starts those again and fails; images no container uses go only after a start that
    answers."""
    refresh = [str(checkout / "deploy" / "vm" / "refresh_images.sh")]
    settings = "IDTRACK_WEB_IMAGE=idtrack-web:0.2.0\nIDTRACK_WEB_DOMAIN=site.example\n"
    (checkout / "deploy" / ".env").write_text(settings, encoding="utf-8")
    Path(docker["FAKE"], "built_from").write_text(git(checkout, "rev-parse", "HEAD"), encoding="utf-8")
    caddy = "docker.io/library/caddy:2.11"
    images = ["idtrack-web:0.2.0", caddy]
    kept = [f"tag what-api-ran {images[0]}-previous", f"tag what-caddy-ran {caddy}-previous"]
    renewed = [*kept, "compose pull", "build"]
    started = ["compose up -d", RELOADED, "compose exec -T api python -"]
    # The guide's last look at an image that is kept is the stand-in's list of them.
    Path(docker["FAKE"], "images").write_text(f"0.2.0-previous\n{caddy}-previous\n", encoding="utf-8")

    def refreshed() -> tuple[int, str, list[str]]:
        Path(docker["FAKE"], "done").unlink(missing_ok=True)
        done = run(refresh, **docker)
        return done.returncode, done.stderr, [line.split(" --")[0] for line in done_by(docker)]

    status, said, done = refreshed()
    assert status == 0, said
    assert done[:4] == renewed and done[4:7] == started and "image prune -f" in done[7:]
    state = Path(docker["IDTRACK_WEB_STATE"])
    assert (state / "refreshed").exists()
    (state / "refreshed").unlink()
    Path(docker["FAKE"], "fails").write_text("up once\n", encoding="utf-8")
    status, said, done = refreshed()
    assert status == 1 and "the site runs on the previous ones again" in said, said
    back = [f"tag {name}-previous {name}" for name in images]
    assert done[4:10] == ["compose up -d", *back, *started]
    assert not [line for line in done if "prune" in line] and not (state / "refreshed").exists()
    assert (state / "failed.log").read_text(encoding="utf-8") == "the log of 0.2.0\n"


class Machine:
    """A machine that serves the first commit of a repository, the later ones to be fetched from it.

    Attributes:
        origin: The repository.
        repo: Its checkout on the machine.
        docker: The environment of the stand-ins.
        commits: The commits made, the first the one that serves.
    """

    def __init__(self, origin: Path, docker: dict[str, str]) -> None:
        self.origin, self.docker = origin, docker
        host = origin / "deploy" / "vm" / "install_host.sh"  # it writes in /etc: here it says that it was run
        host.write_text('#!/bin/sh\necho "the files of the host" >> "$FAKE/done"\n', encoding="utf-8")
        self.commits = [self.commit("the first")]
        self.repo = origin.parent / "machine"
        git(origin.parent, "clone", "-q", str(origin), str(self.repo))
        self.settings("A=1\n", f"IDTRACK_WEB_IMAGE={self.image(0)}\nIDTRACK_WEB_DOMAIN=site.example\n")
        Path(docker["FAKE"], "images").write_text(self.image(0).partition(":")[2] + "\n", encoding="utf-8")

    def commit(self, what: str) -> str:
        """Commit a change to the repository."""
        (self.origin / "api" / "what.txt").write_text(what, encoding="utf-8")
        git(self.origin, "add", "-A")
        git(self.origin, "commit", "-q", "-m", what)
        return git(self.origin, "rev-parse", "HEAD")

    def image(self, n: int) -> str:
        """Name the image of a commit that is no release."""
        text = (self.origin / "api" / "pyproject.toml").read_text(encoding="utf-8")
        version = re.search(r'^version = "(.*)"$', text, re.MULTILINE)
        assert version is not None
        return f"idtrack-web:{version[1]}-{self.commits[n][:10]}"

    def settings(self, server: str, compose: str) -> None:
        """Write the machine's own two files."""
        (self.repo / "deploy" / "idtrack-web.env").write_text(server, encoding="utf-8")
        (self.repo / "deploy" / ".env").write_text(compose, encoding="utf-8")

    def fails(self, *what: str) -> None:
        """Say what fails from now on."""
        Path(self.docker["FAKE"], "fails").write_text("".join(f"{w}\n" for w in what), encoding="utf-8")

    def command(self, argument: str) -> list[str]:
        """The update's command."""
        return [str(self.repo / "deploy" / "vm" / "update.sh"), argument]

    def update(self, argument: str) -> tuple[int, str, list[str]]:
        """Run the update; return its status, what it said, and what was done to the containers and the host."""
        Path(self.docker["FAKE"], "done").unlink(missing_ok=True)
        done = run(self.command(argument), **self.docker)
        assert done.stderr == "" and self.kept("update.log") == done.stdout
        return done.returncode, done.stdout, [line.split(" --")[0] for line in done_by(self.docker)]

    def serves(self) -> tuple[str, str, str]:
        """What is checked out, the image that runs, and the server's settings."""
        deploy = self.repo / "deploy"
        image = re.search("^IDTRACK_WEB_IMAGE=(.*)$", (deploy / ".env").read_text(encoding="utf-8"), re.MULTILINE)
        assert image is not None
        return git(self.repo, "rev-parse", "HEAD"), image[1], (deploy / "idtrack-web.env").read_text(encoding="utf-8")

    def images(self) -> list[str]:
        """The images the machine holds."""
        return Path(self.docker["FAKE"], "images").read_text(encoding="utf-8").split()

    def kept(self, name: str) -> str:
        """A file of the folder that remembers what was done."""
        return Path(self.docker["IDTRACK_WEB_STATE"], name).read_text(encoding="utf-8")


@pytest.fixture
def machine(checkout: Path, docker: dict[str, str]) -> Machine:
    """A machine that serves the first commit."""
    return Machine(checkout, docker)


#: What is done to the containers and the host to replace the site, once.
REPLACED = [
    "the files of the host",
    "compose up -d",
    RELOADED,
    "compose exec -T api python -",
    "curl https://site.example/api/v1/health",
]


def test_an_update_and_its_way_back(machine: Machine) -> None:
    """The new version is built and tries the graphs before anything is replaced; what ran before is kept, with its
    settings, and nothing older."""
    machine.commits.append(machine.commit("the second"))
    status, said, done = machine.update(machine.commits[1])
    assert status == 0, said
    assert done[:2] == ["build", "compose run"] and done[2:7] == REPLACED
    assert machine.serves() == (machine.commits[1], machine.image(1), "A=1\n")
    first, second = (machine.image(n).partition(":")[2] for n in (0, 1))
    assert machine.images() == [first, second]
    # A setting of the new version's own goes when the version before comes back: it would refuse to start on it.
    (machine.repo / "deploy" / "idtrack-web.env").write_text("A=1\nB=2\n", encoding="utf-8")
    status, said, done = machine.update("--back")
    assert status == 0 and done[:5] == REPLACED, said
    assert machine.serves() == (machine.commits[0], machine.image(0), "A=1\n")
    assert machine.update("--back")[0] == 0
    assert machine.serves() == (machine.commits[1], machine.image(1), "A=1\nB=2\n")
    # A release is named by its version, a branch is what it is where the repository is; the first image goes.
    machine.commits.append(machine.commit("the third"))
    release = machine.image(2).partition("-")[2].partition(":")[2].partition("-")[0]
    git(machine.origin, "tag", f"v{release}")
    Path(machine.docker["FAKE"], "images").write_text(f"{first}\n{first}-previous\n{second}\n", encoding="utf-8")
    status, said, _ = machine.update(git(machine.origin, "rev-parse", "--abbrev-ref", "HEAD"))
    assert status == 0, said
    assert machine.serves() == (machine.commits[2], f"idtrack-web:{release}", "A=1\nB=2\n")
    assert machine.images() == [second, release]
    status, said, done = machine.update(f"v{release}")
    assert status == 1 and f"idtrack-web:{release} is what runs" in said and not done


def test_caddy_runs_on_while_the_site_is_replaced(machine: Machine) -> None:
    """It is handed its file as the new checkout has it. Its container is made anew only where the page of maintenance
    is another, or where it refuses the file, which is said."""
    anew = "compose up -d --wait --wait-timeout 400 --no-deps --force-recreate caddy"

    def updated(what: str) -> tuple[str, bool]:
        status, said, _ = machine.update(machine.commit(what))
        assert status == 0, said
        return said, anew in done_by(machine.docker)

    caddyfile = machine.origin / "deploy" / "Caddyfile"
    caddyfile.write_text(caddyfile.read_text(encoding="utf-8") + "# another line\n", encoding="utf-8")
    assert updated("another file of Caddy") == (machine.kept("update.log"), False)
    given = Path(machine.docker["FAKE"], "given")
    assert given.read_text(encoding="utf-8") == caddyfile.read_text(encoding="utf-8")
    machine.fails("reload")
    said, made = updated("a file it refuses")
    assert made and "Caddy does not take its file as it runs: no such directive" in said
    machine.fails()
    Path(machine.docker["FAKE"], "page").write_text("the page before", encoding="utf-8")
    assert updated("another page of maintenance")[1]


@pytest.mark.parametrize(
    ("step", "said"),
    [("build", "nothing was replaced"), ("data", "refuses the graphs as they are published")],
)
def test_an_update_that_cannot_be_made_replaces_nothing(machine: Machine, step: str, said: str) -> None:
    """The image does not build, or the new version refuses the graphs."""
    before = machine.serves()
    machine.fails(step)
    status, printed, done = machine.update(machine.commit("the second"))
    assert status == 1 and said in printed and "serves as before" in printed, printed
    assert machine.serves() == before
    assert not set(done) & set(REPLACED)


@pytest.mark.parametrize("step", ["up {}", "conversion {}", "caddy"])
def test_an_update_that_does_not_answer_goes_back(machine: Machine, step: str) -> None:
    """The new containers are not healthy, answer no conversion, or are not reached: their log is kept, and the
    version before is started again, which is what is said, or that it did not start either."""
    before = machine.serves()
    machine.commits.append(machine.commit("the second"))
    new = machine.image(1).partition(":")[2]
    machine.fails(step.format(new))
    status, said, done = machine.update(machine.commits[1])
    assert status == 1 and done.count("compose up -d") == 2, said
    assert machine.serves() == before
    assert machine.kept("failed.log") == f"the log of {new}\n"
    again = f"{before[1]} serves again" if step != "caddy" else f"{before[1]} did not start again either"
    assert said.strip().endswith(again) or again in said.splitlines()[-1], said


def test_an_update_goes_on_without_memory_to_try_the_graphs(machine: Machine) -> None:
    """The trial is stopped for want of memory, never the site; the start is then the trial."""
    machine.commits.append(machine.commit("the second"))
    machine.fails("memory")
    status, said, _ = machine.update(machine.commits[1])
    assert status == 0 and "there is no memory to try them" in said
    assert machine.serves()[0] == machine.commits[1]


def test_an_update_refuses_what_it_could_not_undo(machine: Machine) -> None:
    """A checkout with changes of its own, a commit nobody knows, no version before, or an image that is gone."""
    before = machine.serves()
    for argument, said in (("--back", "no version before is kept"), ("v9.9.9", "no commit or tag 'v9.9.9'")):
        status, printed, done = machine.update(argument)
        assert status == 1 and said in printed and not done, printed
    (machine.repo / "api" / "what.txt").write_text("edited on the machine", encoding="utf-8")
    status, printed, done = machine.update(machine.commit("the second"))
    assert status == 1 and "holds changes of its own" in printed and not done
    assert machine.serves() == before


@pytest.mark.parametrize("sent", [signal.SIGHUP, signal.SIGINT, signal.SIGTERM])
def test_an_update_survives_its_terminal_and_undoes_itself_when_stopped(machine: Machine, sent: signal.Signals) -> None:
    """The connection lost while it builds: it goes on. Stopped there: everything is as it was."""
    before = machine.serves()
    machine.commits.append(machine.commit("the second"))
    slow, building = (Path(machine.docker["FAKE"], name) for name in ("slow", "building"))
    slow.touch()
    with subprocess.Popen(
        machine.command(machine.commits[1]),
        env={**os.environ, **GIT, **machine.docker},
        stdout=subprocess.PIPE,
        start_new_session=True,
    ) as process:
        until = time.monotonic() + 30
        while not building.exists():
            assert time.monotonic() < until
            time.sleep(0.02)
        os.killpg(process.pid, sent)  # as a terminal does: to the script and to all it started
        assert process.stdout is not None
        if sent == signal.SIGHUP:
            process.stdout.close()  # nobody reads what it says any more
        time.sleep(0.2)
        slow.unlink()
        done = process.wait(timeout=30) == 0
    assert done == (sent == signal.SIGHUP)
    assert machine.serves() == ((machine.commits[1], machine.image(1), before[2]) if done else before)
    assert ("compose up -d" in "".join(done_by(machine.docker))) == done


@pytest.mark.skipif(shutil.which("jq") is None, reason="no jq on this machine")
def test_the_public_site_is_asked_from_outside(tmp_path: Path) -> None:
    """.github/workflows/site.yml, its script run with a stand-in for curl: a health check and a conversion pass, and
    either one missing three times fails; it holds no permission, and its tries fit in its time."""
    workflow = yaml.safe_load((REPOSITORY / ".github" / "workflows" / "site.yml").read_text(encoding="utf-8"))
    assert workflow["permissions"] == {}
    assert set(workflow[True]) == {"schedule", "workflow_dispatch"}  # YAML reads the key "on" as true
    [job] = workflow["jobs"].values()
    [step] = job["steps"]
    script = step["run"]
    assert set(step) == {"name", "timeout-minutes", "shell", "run"} and step["shell"] == "bash"
    assert step["timeout-minutes"] * 60 > 3 * 3 * 30 + 2 * 60
    assert step["timeout-minutes"] < job["timeout-minutes"]

    (tmp_path / "curl").write_text(
        """#!/usr/bin/env bash
echo "${*: -1}" >> "$FAKE/asked"
case "${*: -1}" in
    */health) echo '{"status": "ok", "organisms": ["sus_scrofa"]}' ;;
    */lineages*) echo '{"releases": [115, 116], "ids": ["ENSSSCG0", "ENSSSCG1"]}' ;;
    *) [[ ! -e "$FAKE/broken" ]] || { echo '{"error": {"code": "internal_error"}}'; exit 22; }
       echo '{"status": "converted"}' ;;
esac
""",
        encoding="utf-8",
    )
    (tmp_path / "sleep").write_text('#!/bin/sh\necho "sleep $1" >> "$FAKE/asked"\n', encoding="utf-8")
    for name in ("curl", "sleep"):
        (tmp_path / name).chmod(0o755)
    environment = {"PATH": f"{tmp_path}:{os.environ['PATH']}", "FAKE": str(tmp_path)}
    asked = tmp_path / "asked"

    def answer() -> tuple[int, str, list[str]]:
        asked.unlink(missing_ok=True)
        done = run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script], **environment)
        return done.returncode, done.stdout, asked.read_text(encoding="utf-8").splitlines()

    status, said, requests = answer()
    assert status == 0 and said.splitlines()[-1] == "converted"
    site = "https://idtrack.app/api/v1"
    assert requests[:2] == [f"{site}/health", f"{site}/organisms/sus_scrofa/lineages?limit=50"]
    question = rf"{site}/organisms/sus_scrofa/convert\?identifier=ENSSSCG0&to_release=11[56]"
    assert len(requests) == 3 and re.fullmatch(question, requests[2])
    (tmp_path / "broken").touch()
    status, _, requests = answer()
    assert status == 1 and requests.count("sleep 60") == 2 and len(requests) == 3 * 3 + 2
