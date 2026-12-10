"""The deployment's files (deploy/): what Caddy keeps of a visit and for how long, and what a visitor sees while the
api cannot answer (the site's privacy page states the first; SETUP.md, section 10, both); the compose files as compose
reads them, the systemd units, the configuration's examples, and the release SETUP.md deploys."""

from __future__ import annotations

import base64
import configparser
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from dataclasses import fields
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import TYPE_CHECKING, Any

import idtrack
import pytest
import yaml

from idtrack_web_api.config import DOCS_URL, PREFIX, Settings, load_settings
from idtrack_web_api.errors import CODES
from idtrack_web_api.schemas import ErrorBody

if TYPE_CHECKING:
    from collections.abc import Iterator

REPOSITORY = Path(__file__).resolve().parents[2]
DEPLOY = REPOSITORY / "deploy"
CADDYFILES = [
    DEPLOY / "Caddyfile",
    DEPLOY / "vm" / "Caddyfile.behind-proxy",
    DEPLOY / "vm" / "Caddyfile.institute-cert",
]
#: The bound of every log Caddy writes about a request: a file a day, six earlier days kept (a line lives at most seven
#: days).
ROLL = "\t\t\troll_at 00:00\n\t\t\troll_size 100MiB\n\t\t\troll_keep 6\n\t\t\troll_keep_for 144h\n"
#: Caddy's loggers whose messages name a client (its address, its request's headers): a request's error, the
#: handlers' (a download the client broke off), the HTTP server's own (a failed handshake), the TLS handshake's and the
#: events' (the client's greeting, at the debug level). The access log is the site's own `log`.
CLIENT_LOGGERS = "http.log.error http.handlers http.stdlib tls.handshake events"


def block(text: str, opening: str) -> str:
    """Return the block that begins with the line ``opening`` (tabs included), up to its closing brace."""
    start = text.index(opening)
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    msg = f"{opening!r} is not closed"
    raise AssertionError(msg)


@pytest.mark.parametrize("path", CADDYFILES, ids=lambda p: p.name)
def test_every_log_of_a_request_is_kept_seven_days_at_most(path: Path) -> None:
    """The access log and every other message that names a client go to files rolled each midnight, six earlier days
    kept; Caddy's own output (the container's log, bounded by size only; the journal, kept months) holds none of
    them."""
    text = path.read_text(encoding="utf-8")
    access = block(text, "\tlog {\n")
    errors = block(text, "\tlog errors {\n")
    default = block(text, "\tlog default {\n")
    assert "/access.log {\n" + ROLL in access
    assert "/errors.log {\n" + ROLL in errors and f"\t\tinclude {CLIENT_LOGGERS}\n" in errors
    assert f"\t\texclude {CLIENT_LOGGERS}\n" in default and "output file" not in default
    assert text.count("output file") == 2


def test_the_caddy_files_share_their_logs_and_their_maintenance() -> None:
    """The three ways to a certificate differ in their certificate and their proxy, never in what they keep or show."""
    parts = [
        (
            block(t, "\tlog default {\n"),
            block(t, "\tlog errors {\n"),
            block(t, "\tlog {\n"),
            block(t, "\thandle_errors"),
        )
        for t in (p.read_text(encoding="utf-8") for p in CADDYFILES)
    ]
    assert parts[0] == parts[1] == parts[2]


def test_the_maintenance_page_is_allowed_its_style_and_nothing_else() -> None:
    """The page Caddy answers while the api cannot is static: no script, no request of its own, no refresh (a page that
    reloads itself fails WCAG 2.2.1); its one style, with the site's faces written in, is allowed by its hash, which the
    Caddy files name, and its faces as data alone."""
    page = (DEPLOY / "maintenance.html").read_text(encoding="utf-8")
    assert "<script" not in page.lower() and " src=" not in page and "<link" not in page
    styles = re.findall(r"<style>(.*?)</style>", page, re.DOTALL)
    assert len(styles) == 1
    digest = base64.b64encode(hashlib.sha256(styles[0].encode()).digest()).decode()
    errors = block((DEPLOY / "Caddyfile").read_text(encoding="utf-8"), "\thandle_errors")
    assert f"style-src 'sha256-{digest}';" in errors
    assert "default-src 'none'" in errors and "rewrite * /maintenance.html" in errors and "status 503" in errors
    assert "font-src data:;" in errors and 'http-equiv="refresh"' not in page
    assert re.findall(r"url\((data:[^;]+);", page) == ["data:font/woff2", "data:font/woff2"]
    compose = (DEPLOY / "compose.yaml").read_text(encoding="utf-8")
    assert "./maintenance.html:/etc/caddy/maintenance.html:ro" in compose


def test_a_program_is_answered_in_the_api_s_own_error() -> None:
    """While the api cannot answer, a program asking it gets the api's error shape: ``503 server_busy`` with the wait,
    every field of an error present."""
    errors = block((DEPLOY / "Caddyfile").read_text(encoding="utf-8"), "\thandle_errors")
    found = re.search(r"respond `(.*?)` (\d{3})", errors)
    assert found is not None
    body = json.loads(found.group(1))["error"]
    assert list(body) == list(ErrorBody.model_fields)  # every key of the api's own error, in its order
    assert body["code"] == "server_busy" and CODES["server_busy"][0] == int(found.group(2)) == 503
    assert body["retry_after"] == 60 and "Retry-After 60" in errors


def test_the_maintenance_answer_is_readable_by_any_page() -> None:
    """While the api cannot answer, a page on another origin reads the refusal and its wait as it reads the api's own
    (the api's CORS: any origin, ``Retry-After`` exposed), and no answer is read as another type."""
    for text in (p.read_text(encoding="utf-8") for p in CADDYFILES):
        errors = block(text, "\thandle_errors")
        common = block(errors, "\t\theader {\n")
        assert "X-Content-Type-Options nosniff" in common and "Retry-After 60" in common
        program = block(errors, "\t\thandle @program {")
        assert "Access-Control-Allow-Origin *" in program and "Access-Control-Expose-Headers Retry-After" in program


@pytest.mark.parametrize("path", CADDYFILES, ids=lambda p: p.name)
def test_no_answer_names_the_server_or_the_proxy(path: Path) -> None:
    """The site's headers drop Caddy's ``Server`` and the ``Via`` that its reverse proxy adds."""
    site = block(path.read_text(encoding="utf-8"), "\theader {\n")
    assert "\t\t-Server\n" in site and "\t\t-Via\n" in site


def caddy_binary() -> str | None:
    """Return a Caddy to run the Caddy files with: ``IDTRACK_WEB_TEST_CADDY``, else ``caddy`` on the ``PATH``."""
    return os.environ.get("IDTRACK_WEB_TEST_CADDY") or shutil.which("caddy")


def free_port() -> int:
    """Return a port free on 127.0.0.1 now."""
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class _Slow(BaseHTTPRequestHandler):
    """An upstream that sends a large answer in pieces, as the api sends a large file."""

    def do_GET(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(64 * 65536))
        self.end_headers()
        try:
            for _ in range(64):
                self.wfile.write(b"x" * 65536)
                time.sleep(0.01)
        except OSError:
            return

    def log_message(self, *_: Any) -> None:
        """Log nothing."""


@pytest.fixture
def upstream() -> Iterator[int]:
    """Serve :class:`_Slow` on a free port of 127.0.0.1; yield the port."""
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Slow)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield int(server.server_address[1])
    server.shutdown()
    server.server_close()


@pytest.mark.parametrize("path", [CADDYFILES[0], CADDYFILES[1]], ids=lambda p: p.name)
def test_caddy_names_no_client_in_its_own_output(path: Path, upstream: int, tmp_path: Path) -> None:
    """Run with Caddy itself: downloads a client breaks off (as a closed tab does) are written, with the client's
    address, to the errors file, and Caddy's own output (the container's log, the journal) never names the client.
    The client comes from 127.0.0.2, so that any line naming it is the client's and not the upstream's."""
    caddy = caddy_binary()
    if caddy is None:
        pytest.skip("no Caddy to run: set IDTRACK_WEB_TEST_CADDY to a caddy binary (SETUP.md, section 5)")
    port = free_port()
    text = path.read_text(encoding="utf-8").replace(
        "{\n", f"{{\n\tadmin off\n\thttp_port {port}\n\thttps_port {free_port()}\n\tstorage file_system {tmp_path}\n", 1
    )
    config = tmp_path / "Caddyfile"
    config.write_text(text, encoding="utf-8")
    env = {
        "PATH": os.environ.get("PATH", ""),
        "HOME": str(tmp_path),
        "IDTRACK_WEB_DOMAIN": f"http://127.0.0.1:{port}",
        "IDTRACK_WEB_UPSTREAM": f"127.0.0.1:{upstream}",
        "IDTRACK_WEB_LOG_DIR": str(tmp_path),
        "IDTRACK_WEB_MAINTENANCE_DIR": str(DEPLOY),
        "IDTRACK_WEB_TRUSTED_PROXIES": "127.0.0.0/8",
    }
    stderr = tmp_path / "stderr.log"
    with stderr.open("wb") as out:
        process = subprocess.Popen(
            [caddy, "run", "--config", str(config), "--adapter", "caddyfile"], env=env, stderr=out
        )
        try:
            for _ in range(100):
                try:
                    socket.create_connection(("127.0.0.1", port), timeout=1).close()
                    break
                except OSError:
                    time.sleep(0.1)
            for _ in range(3):
                with socket.create_connection(("127.0.0.1", port), timeout=10, source_address=("127.0.0.2", 0)) as s:
                    s.sendall(b"GET /a-large-file HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
                    s.recv(100)
                time.sleep(0.3)
            time.sleep(1)
        finally:
            process.terminate()
            process.wait(timeout=20)
    output = stderr.read_text(encoding="utf-8")
    assert "server running" in output
    assert "127.0.0.2" not in output
    assert "127.0.0.2" in (tmp_path / "errors.log").read_text(encoding="utf-8")


def test_the_image_takes_only_what_it_needs_and_no_secret() -> None:
    """The api's stage copies the api alone and the web stage the frontend; the build context (Docker and podman read
    .dockerignore) holds no environment file or key in any folder."""
    containerfile = (DEPLOY / "Containerfile").read_text(encoding="utf-8")
    copies = re.findall(r"^COPY (?!--from)(.*)$", containerfile, re.MULTILINE)
    assert copies == [
        "web/package.json web/package-lock.json ./",
        "api/openapi.json /api/openapi.json",
        "web/ ./",
        "api/ /src/api/",
    ]
    ignored = (REPOSITORY / ".dockerignore").read_text(encoding="utf-8").splitlines()
    assert {".git", "**/.env", "**/*.env", "**/secrets", "**/*.pem", "**/*.key"} <= set(ignored)
    assert not (REPOSITORY / ".containerignore").exists()


class _ComposeLoader(yaml.SafeLoader):
    """YAML as compose reads it: ``!override`` and ``!reset`` mark a value that replaces the earlier file's."""


class _Override(list):  # type: ignore[type-arg]
    """A sequence marked ``!override``: it replaces the earlier file's instead of adding to it."""


_ComposeLoader.add_constructor("!override", lambda loader, node: _Override(loader.construct_sequence(node)))  # type: ignore[arg-type]
_ComposeLoader.add_constructor("!reset", lambda _loader, _node: None)


def compose_files() -> list[list[str]]:
    """Return every COMPOSE_FILE that deploy/compose.env.example sets or names (each a list of files of deploy/)."""
    text = (DEPLOY / "compose.env.example").read_text(encoding="utf-8")
    combinations = re.findall(r"^#\s+[^:\n]+:\s+(compose\.yaml(?::vm/[\w.-]+)*)\s*$", text, re.MULTILINE)
    combinations += re.findall(r"^COMPOSE_FILE=(\S+)$", text, re.MULTILINE)
    return [c.split(":") for c in dict.fromkeys(combinations)]


def merged(files: list[str]) -> dict[str, Any]:
    """Merge compose files as compose does for what these use (mappings merged, sequences appended or replaced)."""

    def merge(a: Any, b: Any) -> Any:
        if isinstance(a, dict) and isinstance(b, dict):
            return {k: merge(a[k], b[k]) if k in a and k in b else b.get(k, a.get(k)) for k in a | b}
        if isinstance(b, _Override):
            return list(b)
        if isinstance(a, list) and isinstance(b, list):
            return a + [x for x in b if x not in a]
        return b

    result: dict[str, Any] = {}
    for name in files:
        data = yaml.load((DEPLOY / name).read_text(encoding="utf-8"), Loader=_ComposeLoader)  # noqa: S506 (a SafeLoader with two tags)
        assert isinstance(data, dict), name
        result = merge(result, data)
    return result


def bind_source(volume: str | dict[str, Any]) -> str:
    """Return the source of a volume of a service, in compose's short syntax or its long one."""
    return str(volume["source"]) if isinstance(volume, dict) else volume.split(":")[0]


def test_every_combination_of_compose_files_resolves() -> None:
    """Each COMPOSE_FILE of compose.env.example names files that exist, mounts files that exist, and asks only for
    variables compose.env.example sets or names; every combination, the Hetzner node's too, bounds every container's
    memory, swap included."""
    combinations = compose_files()
    assert len(combinations) == 4 and ["compose.yaml"] in combinations
    example = (DEPLOY / "compose.env.example").read_text(encoding="utf-8")
    for files in combinations:
        assert all((DEPLOY / f).is_file() for f in files), files
        config = merged(files)
        assert set(config["services"]) == {"api", "caddy", "caddy-volumes"}
        for service in config["services"].values():
            for volume in service.get("volumes", []):
                source = bind_source(volume)
                if source.startswith("./"):
                    assert (DEPLOY / source).exists(), (files, volume)
        text = "".join((DEPLOY / f).read_text(encoding="utf-8") for f in files)
        for variable in re.findall(r"\$\{(\w+):[?-]", text):
            assert re.search(rf"^#? ?{variable}=", example, re.MULTILINE), (files, variable)
        for name, service in config["services"].items():
            assert service.get("mem_limit") and service.get("memswap_limit") == service["mem_limit"], (files, name)
        # The api states the way to https of the Caddy file it runs behind.
        route = config["services"]["api"]["environment"]["IDTRACK_WEB_HTTPS_ROUTE"]
        caddyfile = next(
            v
            for v in reversed(config["services"]["caddy"]["volumes"])
            if isinstance(v, str) and v.endswith(":/etc/caddy/Caddyfile:ro")
        )
        expected = {"./Caddyfile": "lets_encrypt", "./vm/Caddyfile.institute-cert": "institute_certificate"}
        assert route == expected.get(caddyfile.split(":")[0], "behind_proxy"), files
    proxy = merged(["compose.yaml", "vm/compose.vm.yaml", "vm/compose.behind-proxy.yaml"])
    assert proxy["services"]["caddy"]["ports"] == ["80:80"]


def test_the_network_s_ranges_are_settings_and_ipv6_can_be_left_out() -> None:
    """The compose network's two private ranges are settings of deploy/.env (an institute's network may use the
    defaults), the api trusts X-Forwarded-For from those ranges alone, and vm/compose.ipv4-only.yaml, added to any
    combination, leaves IPv6 out of the network (a kernel without IPv6)."""
    base = merged(["compose.yaml"])
    subnets = [entry["subnet"] for entry in base["networks"]["web"]["ipam"]["config"]]
    assert subnets == ["${IDTRACK_WEB_SUBNET:-172.30.80.0/24}", "${IDTRACK_WEB_SUBNET6:-fd30:80::/64}"]
    assert base["networks"]["web"]["enable_ipv6"] is True
    assert base["services"]["api"]["environment"]["IDTRACK_WEB_FORWARDED_ALLOW_IPS"] == ",".join(subnets)
    example = (DEPLOY / "compose.env.example").read_text(encoding="utf-8")
    assert "# IDTRACK_WEB_SUBNET=172.30.80.0/24" in example and "# IDTRACK_WEB_SUBNET6=fd30:80::/64" in example
    assert "vm/compose.ipv4-only.yaml" in example
    for files in compose_files():
        network = merged([*files, "vm/compose.ipv4-only.yaml"])["networks"]["web"]
        assert network["enable_ipv6"] is False and network["ipam"]["config"] == [{"subnet": subnets[0]}], files


def test_both_containers_are_hardened_alike() -> None:
    """Caddy, which faces the internet, runs as the api does: as a user that is not root, with a read-only root file
    system (its state in volumes), no capability and no new privileges, binding its ports in its own network
    namespace; its image follows Caddy's 2.11 line, so the weekly refresh takes its security releases. Its volumes are
    given to its user by a one-off container without network that may only change owners, before each start."""
    services = merged(["compose.yaml"])["services"]
    containerfile = (DEPLOY / "Containerfile").read_text(encoding="utf-8")
    user = re.search(r"^USER (\S+)$", containerfile, re.MULTILINE)
    assert (
        user is not None
        and f"--uid 10001 --user-group --home-dir /srv/idtrack-web --no-create-home {user[1]}" in containerfile
    )
    assert services["api"]["user"] == user[1] and services["caddy"]["user"] == "10002:10002"
    for name in ("api", "caddy"):
        service = services[name]
        assert service["user"].split(":")[0] not in {"0", "root"}, name
        assert service["read_only"] is True and service["tmpfs"] == ["/tmp"], name  # noqa: S108 (the containers' own)
        assert service["cap_drop"] == ["ALL"] and service["security_opt"] == ["no-new-privileges:true"], name
        assert "cap_add" not in service, name
    assert services["caddy"]["sysctls"]["net.ipv4.ip_unprivileged_port_start"] == 0
    assert services["caddy"]["image"] == services["caddy-volumes"]["image"] == "docker.io/library/caddy:2.11"
    owner = services["caddy-volumes"]
    assert owner["entrypoint"] == ["chown", "-R", services["caddy"]["user"], "/data", "/config"]
    assert owner["volumes"] == ["caddy-data:/data", "caddy-config:/config"]
    assert {v for v in services["caddy"]["volumes"] if v.startswith("caddy-")} == set(owner["volumes"])
    assert owner["network_mode"] == "none" and owner["read_only"] is True and "restart" not in owner
    assert owner["cap_drop"] == ["ALL"] and owner["cap_add"] == ["CHOWN", "DAC_READ_SEARCH"]
    assert owner["security_opt"] == ["no-new-privileges:true"]
    assert services["caddy"]["depends_on"]["caddy-volumes"] == {"condition": "service_completed_successfully"}


UNITS = sorted(
    [*(DEPLOY / "vm").glob("*.service"), *(DEPLOY / "vm").glob("*.timer"), DEPLOY / "systemd" / "idtrack-web.service"]
)


def host_files() -> dict[str, str]:
    """Return what deploy/vm/install_host.sh installs on the machine: each file of deploy/vm/ and its installed copy."""
    text = (DEPLOY / "vm" / "install_host.sh").read_text(encoding="utf-8")
    return dict(re.findall(r'^\s+echo "([\w@.-]+) (/etc/[\w/@.$-]+|\$units/[\w/@.-]+)"$', text, re.MULTILINE))


def test_one_script_installs_and_compares_every_file_of_the_host() -> None:
    """Every unit, timer and setting of deploy/vm/ that the machine runs outside the containers is installed by
    install_host.sh, whose --check the daily check runs, so that an update installs them all and a copy that differs
    is a problem of the daily check; SETUP.md installs them with it alone."""
    installed = host_files()
    expected = {p.name for p in (DEPLOY / "vm").iterdir() if p.suffix in {".service", ".timer", ".conf"}}
    expected.add("52idtrack-web-unattended-upgrades")
    assert set(installed) == expected
    assert installed["apt-daily-upgrade.conf"] == "$units/apt-daily-upgrade.timer.d/idtrack-web.conf"
    check = (DEPLOY / "vm" / "check.sh").read_text(encoding="utf-8")
    assert '"$deploy/vm/install_host.sh" --check' in check
    setup = (REPOSITORY / "SETUP.md").read_text(encoding="utf-8")
    section = setup[setup.index("\n## 10. ") : setup.index("\n## 11. ")]
    assert not re.search(r"^\s*\$ .*\binstall .*deploy/vm/", section, re.MULTILINE), (
        "a file of deploy/vm/ installed by hand"
    )
    for part in ("docker", "site", "updates", "check"):
        assert f"sudo deploy/vm/install_host.sh {part}" in section, part


def test_the_security_updates_run_in_the_night_before_the_check() -> None:
    """Ubuntu runs its updates at 06:00 UTC, 08:00 in Berlin's summer: the drop-in moves them to 04:30 Berlin time
    in every season, after the Thursday refresh and reboot windows and before the daily check."""
    drop_in = (DEPLOY / "vm" / "apt-daily-upgrade.conf").read_text(encoding="utf-8")
    assert re.findall(r"^OnCalendar=(.*)$", drop_in, re.MULTILINE) == ["", "*-*-* 04:30:00 Europe/Berlin"]
    assert "\nRandomizedDelaySec=30min\n" in drop_in
    times = {
        name: re.search(
            r"^OnCalendar=.*(\d\d):(\d\d):00 Europe/Berlin$",
            (DEPLOY / "vm" / name).read_text(encoding="utf-8"),
            re.MULTILINE,
        )
        for name in ("idtrack-web-refresh.timer", "reboot-if-required.timer", "idtrack-web-check.timer")
    }
    hours = {name: int(found[1]) for name, found in times.items() if found}
    assert hours == {"idtrack-web-refresh.timer": 2, "reboot-if-required.timer": 3, "idtrack-web-check.timer": 8}


def test_the_refresh_goes_back_to_the_images_that_ran() -> None:
    """The weekly refresh tags the images the containers run as the previous ones before it pulls or builds, waits
    for the new ones to be healthy, and otherwise tags the previous ones back, starts them and fails (the alert);
    images no container uses are removed only after a healthy start."""
    text = (DEPLOY / "vm" / "refresh_images.sh").read_text(encoding="utf-8")
    order = [
        'docker tag "$(docker inspect -f \'{{.Image}}\' "$container")" "$name-previous"',
        "docker compose pull --quiet caddy",
        "build_image.sh",
        'if ! docker compose up -d --wait --wait-timeout "$wait"; then',
        'docker tag "$name-previous" "$name"',
        'fail "the new images did not start',
        "docker image prune -f",
    ]
    places = [text.index(part) for part in order]
    assert places == sorted(places)
    assert text.count("docker compose up -d") == 2 and text.count("docker image prune") == 1


def test_the_daily_check_reads_the_night_and_the_updates() -> None:
    """The daily check reads the kernel's messages of 24 hours across a reboot, and finds updates that stopped, a
    reboot overdue, a timer of the updates off and a host file that differs."""
    text = (DEPLOY / "vm" / "check.sh").read_text(encoding="utf-8")
    assert "journalctl --since -24h --no-pager _TRANSPORT=kernel" in text and "journalctl -k --since" not in text
    for found in (
        "last completed a run",
        "has never completed a run",
        "a reboot has been pending",
        "apt-daily-upgrade.timer",
    ):
        assert found in text, found
    assert "(( days < 3 ))" in text and "(( pending <= 8 ))" in text


@pytest.mark.parametrize("path", UNITS, ids=lambda p: p.name)
def test_every_unit_runs_what_the_repository_holds(path: Path) -> None:
    """Each unit's commands under /opt/idtrack-web are files of the repository (SETUP.md clones it there), executable
    where they are run; each timer starts a service of the repository; each OnFailure= names a unit of it."""
    unit = configparser.ConfigParser(strict=False, interpolation=None)
    unit.optionxform = str  # type: ignore[assignment,method-assign]
    unit.read_string(path.read_text(encoding="utf-8"))
    if path.suffix == ".timer":
        assert (path.with_suffix(".service")).is_file()
        assert "OnCalendar" in unit["Timer"] and unit["Install"]["WantedBy"] == "timers.target"
        return
    for command in unit["Service"].get("ExecStart", "").split("\n"):
        program = command.split()[0] if command.strip() else ""
        if program.startswith("/opt/idtrack-web/deploy/"):
            script = REPOSITORY / program.removeprefix("/opt/idtrack-web/")
            assert script.is_file() and os.access(script, os.X_OK), program
    failure = unit["Unit"].get("OnFailure") if "Unit" in unit else None
    if failure:
        assert (DEPLOY / "vm" / failure.replace("%n", "")).is_file(), failure


@pytest.mark.skipif(shutil.which("systemd-analyze") is None, reason="no systemd-analyze on this machine")
def test_systemd_reads_every_unit(tmp_path: Path) -> None:
    """``systemd-analyze verify`` finds no fault in the units (their scripts' paths laid out as on the machine, with
    stand-ins for what the machine has besides: Docker's service, the server's environment)."""
    root = tmp_path / "opt" / "idtrack-web"
    shutil.copytree(DEPLOY, root / "deploy")
    server = root / "venv" / "bin" / "idtrack-web"
    server.parent.mkdir(parents=True)
    server.write_text("#!/bin/sh\n", encoding="utf-8")
    server.chmod(0o755)
    units = tmp_path / "units"
    units.mkdir()
    (units / "docker.service").write_text("[Service]\nExecStart=/bin/true\n", encoding="utf-8")
    for path in UNITS:
        text = path.read_text(encoding="utf-8").replace("/opt/idtrack-web", str(root))
        (units / path.name).write_text(text, encoding="utf-8")
    instance = units / "idtrack-web-alert@idtrack-web-check.service.service"
    shutil.copy(units / "idtrack-web-alert@.service", instance)
    names = [str(p) for p in sorted(units.iterdir()) if not p.name.endswith("@.service")]
    done = subprocess.run(
        ["systemd-analyze", "verify", "--man=no", *names],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "SYSTEMD_UNIT_PATH": f"{units}:"},
    )
    faults = [line for line in done.stderr.splitlines() if str(units) in line or "idtrack" in line]
    assert done.returncode == 0 and not faults, done.stderr


def settings_named(path: Path) -> set[str]:
    """Return the IDTRACK_WEB_ settings an example file sets or shows (commented out), in its lines of assignment."""
    return set(re.findall(rf"^#? ?({PREFIX}\w+)=", path.read_text(encoding="utf-8"), re.MULTILINE))


def test_the_examples_of_the_configuration_name_every_setting() -> None:
    """The server's example names every setting the server reads, but those the image or compose set for it; every
    name in an example is one the server knows (a misspelt one would stop it); the virtual machine's example reads
    the folder store with its three workers."""
    known = {PREFIX + f.name.upper() for f in fields(Settings)}
    containerfile = (DEPLOY / "Containerfile").read_text(encoding="utf-8")
    compose = (DEPLOY / "compose.yaml").read_text(encoding="utf-8")
    set_for_it = {name for name in known if re.search(rf"\b{name}=", containerfile) or f"{name}:" in compose}
    example = settings_named(DEPLOY / "idtrack-web.env.example")
    assert known - set_for_it <= example <= known, (known - set_for_it - example, example - known)
    vm = DEPLOY / "vm" / "idtrack-web.env.example"
    assert settings_named(vm) <= known
    lines = vm.read_text(encoding="utf-8").splitlines()
    expected = {"IDTRACK_WEB_SOURCE=directory", "IDTRACK_WEB_DIRECTORY=/srv/store", "IDTRACK_WEB_WORKERS=3"}
    assert expected | {"IDTRACK_WEB_GRAPH_CACHE_ENTRIES=20000", "IDTRACK_WEB_WORKER_MAX_REQUESTS=150000"} <= set(lines)


def manifest(published: str, graphs: dict[str, tuple[str, str]]) -> dict[str, Any]:
    """Return a manifest of a folder store, as idtrack-web publish writes it, of the graph and lineages files named."""
    return {
        "published": published,
        "graphs": [
            {
                "organism": organism,
                "file": {"key": f"idtrack/6/{organism}/{graph}.npz"},
                "lineages": {"key": f"idtrack/6/{organism}/{lineages}.lineages.json"},
            }
            for organism, (graph, lineages) in graphs.items()
        ],
    }


def prune(store: Path, *arguments: str) -> list[str]:
    """Run deploy/prune_store.py on a store; return the keys it removed."""
    done = subprocess.run(
        [sys.executable, "-I", str(DEPLOY / "prune_store.py"), str(store), "--delete", *arguments],
        capture_output=True,
        text=True,
        check=True,
    )
    return sorted(line.split()[1] for line in done.stdout.splitlines() if line.startswith("  removing "))


@pytest.mark.parametrize(("keep", "release_a"), [(2, "kept"), (1, "removed")])
def test_pruning_counts_releases_by_their_graphs(tmp_path: Path, keep: int, release_a: str) -> None:
    """A release is its set of graph files: publishing release B again (its lineages written anew, as each update of
    the web app does) is not a release of its own, so the release before it, A, is kept to go back to; the manifest
    of B that the new one replaced, and every lineages file or graph file no kept manifest names, are removed."""
    folder = tmp_path / "idtrack" / "6"
    (folder / "manifests").mkdir(parents=True)
    (folder / "homo_sapiens").mkdir()
    manifests = {
        "A": manifest("2026-11-01T00:00:00Z", {"homo_sapiens": ("ga", "la")}),
        "B": manifest("2026-11-10T00:00:00Z", {"homo_sapiens": ("gb", "lb")}),
        "B2": manifest("2026-11-20T00:00:00Z", {"homo_sapiens": ("gb", "lb2")}),
    }
    for name, content in manifests.items():
        (folder / "manifests" / f"{name}.json").write_text(json.dumps(content), encoding="utf-8")
    (folder / "manifest.json").write_text(json.dumps(manifests["B2"]), encoding="utf-8")
    for name in ("ga.npz", "gb.npz", "la.lineages.json", "lb.lineages.json", "lb2.lineages.json", "lx.lineages.json"):
        (folder / "homo_sapiens" / name).write_bytes(b"x")
    removed = prune(tmp_path, "--keep", str(keep))
    always = ["idtrack/6/homo_sapiens/lb.lineages.json", "idtrack/6/homo_sapiens/lx.lineages.json"]
    always.append("idtrack/6/manifests/B.json")
    of_a = ["idtrack/6/homo_sapiens/ga.npz", "idtrack/6/homo_sapiens/la.lineages.json", "idtrack/6/manifests/A.json"]
    assert removed == sorted(always + (of_a if release_a == "removed" else []))
    left = sorted(str(p.relative_to(tmp_path)) for p in tmp_path.rglob("*") if p.is_file())
    assert "idtrack/6/homo_sapiens/gb.npz" in left and "idtrack/6/homo_sapiens/lb2.lineages.json" in left
    assert ("idtrack/6/manifests/A.json" in left) == (release_a == "kept")


def maintenance_page(tmp_path: Path, docs_url: str | None) -> subprocess.CompletedProcess[str]:
    """Write the maintenance page with deploy/maintenance_page.sh from a server's settings naming ``docs_url``."""
    settings = tmp_path / "idtrack-web.env"
    settings.write_text(
        "IDTRACK_WEB_SOURCE=directory\n" + (f"IDTRACK_WEB_DOCS_URL={docs_url}\n" if docs_url else ""), encoding="utf-8"
    )
    return subprocess.run(
        ["bash", str(DEPLOY / "maintenance_page.sh"), str(settings), str(tmp_path / "out" / "maintenance.html")],
        capture_output=True,
        text=True,
        check=False,
    )


def test_the_maintenance_page_links_the_documentation_where_the_setting_says(tmp_path: Path) -> None:
    """The page written for a server links IDTrack's documentation at IDTRACK_WEB_DOCS_URL (the server's default
    without it), in both its languages, and is otherwise the page of the repository, its style (allowed by its hash)
    included; an address that is not the documentation's root is refused."""
    template = (DEPLOY / "maintenance.html").read_text(encoding="utf-8")
    links = template.count(f'href="{DOCS_URL}"')
    assert links >= 2 and f'default="{DOCS_URL}"' in (DEPLOY / "maintenance_page.sh").read_text(encoding="utf-8")
    assert maintenance_page(tmp_path, None).returncode == 0
    assert (tmp_path / "out" / "maintenance.html").read_text(encoding="utf-8") == template
    done = maintenance_page(tmp_path, "https://docs.example.org/idtrack")
    assert done.returncode == 0, done.stderr
    page = (tmp_path / "out" / "maintenance.html").read_text(encoding="utf-8")
    assert page.count('href="https://docs.example.org/idtrack/"') == links and DOCS_URL not in page
    assert page == template.replace(f'href="{DOCS_URL}"', 'href="https://docs.example.org/idtrack/"')
    for wrong in ('https://docs.example.org/"><script>', "http://docs.example.org/", "https://a.org/?q=1"):
        assert maintenance_page(tmp_path, wrong).returncode == 2, wrong


def test_setup_deploys_a_release_that_holds_its_files() -> None:
    """Sections 10 to 12 of SETUP.md deploy one release, named alike in every command and in compose.env.example's
    image: this tree's version (api/pyproject.toml), whose tag is set on the tree that carries it. Every file of
    deploy/ they use is in this tree, and in that release's tag where the tag exists here."""
    setup = (REPOSITORY / "SETUP.md").read_text(encoding="utf-8")
    deploying = setup[setup.index("\n## 10. ") : setup.index("\n## 13. ")]
    commands = "\n".join(line for line in deploying.splitlines() if line.lstrip().startswith("$ "))
    named = set(re.findall(r"git checkout v(\d+\.\d+\.\d+)", commands))
    named |= set(re.findall(r"build_image\.sh (\d+\.\d+\.\d+)", commands))
    named |= set(re.findall(r"idtrack-web:(\d+\.\d+\.\d+)", commands))
    example = (DEPLOY / "compose.env.example").read_text(encoding="utf-8")
    named |= set(re.findall(r"^IDTRACK_WEB_IMAGE=idtrack-web:(\S+)$", example, re.MULTILINE))
    assert len(named) == 1, named
    (release,) = named
    # The checkouts of 10.3, 11 and 12.
    assert len(re.findall(r"git checkout v" + re.escape(release), commands)) == 3
    paths = sorted({p.rstrip(".,;:)") for p in re.findall(r"\bdeploy/[\w./@-]*[\w@]", deploying)})
    # The machine's two files of configuration are written from their examples (and kept out of git).
    written = {"deploy/.env": "deploy/compose.env.example", "deploy/idtrack-web.env": "deploy/idtrack-web.env.example"}
    paths = [written.get(p, p) for p in paths]
    assert len(paths) > 20
    assert [p for p in paths if not (REPOSITORY / p).exists()] == []
    tree = re.search(
        r'^version = "(.+)"$', (REPOSITORY / "api" / "pyproject.toml").read_text(encoding="utf-8"), re.MULTILINE
    )
    assert tree is not None
    tag = f"v{release}"
    found = subprocess.run(
        ["git", "-C", str(REPOSITORY), "rev-parse", "--quiet", "--verify", f"refs/tags/{tag}"],
        capture_output=True,
        check=False,
    )
    assert release == tree.group(1), f"SETUP.md deploys {tag}, not this tree's version {tree.group(1)}"
    if found.returncode == 0:
        listed = subprocess.run(
            ["git", "-C", str(REPOSITORY), "ls-tree", "-r", "--name-only", tag, "deploy/"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.split()
        assert [p for p in paths if p not in listed and not any(f.startswith(p + "/") for f in listed)] == [], tag


def setup_section(number: str) -> str:
    """Return a section or subsection of SETUP.md (``"3"``, ``"10.4"``), from its heading to the next of its level."""
    setup = (REPOSITORY / "SETUP.md").read_text(encoding="utf-8")
    level, heading = ("### ", f"### {number} ") if "." in number else ("## ", f"## {number}. ")
    start = setup.index(f"\n{heading}")
    following = re.search(rf"\n(#{{2,{len(level) - 1}}}) ", setup[start + 1 :])
    return setup[start : start + 1 + following.start()] if following else setup[start:]


def test_a_server_set_up_by_any_route_bounds_its_memory(tmp_path: Path) -> None:
    """The bound of IDTrack's caches and the requests after which a worker is renewed, which held three workers inside
    12 GiB (SETUP.md, 10.7), are the server's defaults, stated alike in SETUP's table and in both examples; the
    container is bounded on every route of compose (above), and the service without containers by its unit, at the
    bound compose gives by default."""
    assert (Settings.graph_cache_entries, Settings.worker_max_requests) == (20_000, 150_000)
    read = load_settings({"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)})
    assert (read.graph_cache_entries, read.worker_max_requests) == (20_000, 150_000)
    for name, value in (("GRAPH_CACHE_ENTRIES", "20000"), ("WORKER_MAX_REQUESTS", "150000")):
        for example in (DEPLOY / "idtrack-web.env.example", DEPLOY / "vm" / "idtrack-web.env.example"):
            text = example.read_text(encoding="utf-8")
            assert re.findall(rf"^#? ?IDTRACK_WEB_{name}=(\d+)$", text, re.MULTILINE) == [value], (example, name)
        assert f"| `IDTRACK_WEB_{name}` | `{value}` |" in setup_section("6")
    api = merged(["compose.yaml"])["services"]["api"]
    assert api["mem_limit"] == "${IDTRACK_WEB_API_MEMORY:-12g}"
    assert "\n# IDTRACK_WEB_API_MEMORY=12g\n" in (DEPLOY / "compose.env.example").read_text(encoding="utf-8")
    unit = configparser.ConfigParser(strict=False, interpolation=None)
    unit.read_string((DEPLOY / "systemd" / "idtrack-web.service").read_text(encoding="utf-8"))
    assert unit["Service"]["MemoryMax"] == "12G" and unit["Service"]["MemorySwapMax"] == "0"
    assert unit["Service"]["OOMPolicy"] == "continue"  # the kernel's stop takes a worker, which the server replaces


def test_the_graph_files_are_checked_against_the_release_s_own_sums(tmp_path: Path) -> None:
    """deploy/graphs.sha256, in the tag, names the release's graph files under IDTrack's names with their SHA-256, one
    per organism of the example manifest and the same sums; SETUP.md, 10.4, checks the downloads against it (not
    against a list fetched beside them), and the daily check names a graph file the server runs that it does not hold
    (run here with a stand-in for Docker that answers /api/v1/version)."""
    lines = (DEPLOY / "graphs.sha256").read_text(encoding="utf-8").splitlines()
    files: dict[str, tuple[str, int]] = {}
    for line in lines:
        found = re.fullmatch(r"([0-9a-f]{64})  graph_([a-z]+_[a-z]+)_assembly\w+_min\d+_max(\d+)\.npz", line)
        assert found, line
        files[found[2]] = (found[1], int(found[3]))
    assert len(files) == len(lines) == 5
    example = json.loads((REPOSITORY / "data" / "manifest.example.json").read_text(encoding="utf-8"))
    assert files == {g["organism"]: (g["file"]["sha256"], g["snapshot_release"]) for g in example["graphs"]}
    sums = {organism: sha for organism, (sha, _) in files.items()}
    section = setup_section("10.4")
    assert "$ sha256sum -c /opt/idtrack-web/deploy/graphs.sha256\n" in section
    assert "$(awk '{print $2}' /opt/idtrack-web/deploy/graphs.sha256)" in section and "SHA256SUMS" not in section
    if sys.platform != "linux" or shutil.which("free") is None:
        pytest.skip("deploy/vm/check.sh reads a Linux machine")
    docker = tmp_path / "bin" / "docker"
    docker.parent.mkdir()
    docker.write_text(
        '#!/bin/sh\ncase "$*" in *api/v1/version*) cat "$VERSION_JSON" ;; *) exit 1 ;; esac\n', encoding="utf-8"
    )
    docker.chmod(0o755)
    other = "0" * 64
    version = {"graphs": [{"organism": "homo_sapiens", "file": {"sha256": sums["homo_sapiens"]}}]}
    version["graphs"].append({"organism": "sus_scrofa", "file": {"sha256": other}})
    (tmp_path / "version.json").write_text(json.dumps(version), encoding="utf-8")
    done = subprocess.run(
        ["bash", str(DEPLOY / "vm" / "check.sh")],
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
        env={
            **os.environ,
            "PATH": f"{docker.parent}:{os.environ['PATH']}",
            "VERSION_JSON": str(tmp_path / "version.json"),
        },
    )
    assert done.returncode == 1
    assert f"homo_sapiens: {sums['homo_sapiens']}, a graph file of this release\n" in done.stdout
    assert f"check: the graph of sus_scrofa ({other}) is not a graph file of this release" in done.stdout
    assert "homo_sapiens (" not in done.stdout


def test_the_graphs_are_fetched_where_the_pinned_idtrack_publishes_them() -> None:
    """Every graph file of deploy/graphs.sha256 is in the catalogue of the IDTrack the api pins, with the same SHA-256,
    and the folder of its address there is the one the deployment fetches it from and offers it at:
    IDTRACK_WEB_GRAPHS_URL of both examples and SETUP.md's download (sections 7 and 10.4), so that the page and
    IDTrack's catalogue cannot drift apart."""
    catalogue = json.loads(
        (Path(idtrack.__file__).parent / "default_config" / "released_graphs.json").read_text(encoding="utf-8")
    )
    entries = {g["file"]: g for g in catalogue["graphs"]}
    folders = set()
    for line in (DEPLOY / "graphs.sha256").read_text(encoding="utf-8").splitlines():
        sha, name = line.split("  ")
        assert entries[name]["sha256"] == sha, name
        assert entries[name]["addresses"], name
        for address in entries[name]["addresses"]:
            assert address.endswith(f"/{name}"), address
            folders.add(address.removesuffix(name))
    assert len(folders) == 1, folders
    (folder,) = folders
    for example in (DEPLOY / "idtrack-web.env.example", DEPLOY / "vm" / "idtrack-web.env.example"):
        text = example.read_text(encoding="utf-8")
        assert re.findall(r"^IDTRACK_WEB_GRAPHS_URL=(\S+)$", text, re.MULTILINE) == [folder], example
    section = setup_section("10.4")
    assert f"$ u={folder.rstrip('/')}\n" in section
    assert f"idtrack-web.env:IDTRACK_WEB_GRAPHS_URL={folder}\n" in section
    assert f"`{folder}<file>`" in setup_section("7")


def test_the_daily_check_alarms_on_a_killed_worker_never_on_a_recycled_one(tmp_path: Path) -> None:
    """The daily check reads /api/v1/status: workers the server replaced after their requests (``workers_recycled``)
    are reported without an alarm; a worker killed within the last day (``workers_exited``, ``last_worker_exit_at``)
    raises one (run here with a stand-in for Docker that answers /api/v1/status)."""
    if sys.platform != "linux" or shutil.which("free") is None:
        pytest.skip("deploy/vm/check.sh reads a Linux machine")
    docker = tmp_path / "bin" / "docker"
    docker.parent.mkdir()
    docker.write_text('#!/bin/sh\ncase "$*" in *api/v1/status*) cat "$STATUS_JSON" ;; *) exit 1 ;; esac\n')
    docker.chmod(0o755)
    memory = {"pss_bytes": 8 * 2**30, "limit_bytes": 12 * 2**30}
    recycled = {"workers_alive": 3, "workers_configured": 3, "workers_exited": 0, "workers_recycled": 8}
    killed = {**recycled, "workers_exited": 1}
    now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    said = {}
    statuses: dict[str, dict[str, object]] = {
        "recycled": {**recycled, "last_worker_exit_at": None},
        "killed": {**killed, "last_worker_exit_at": now},
    }
    for name, status in statuses.items():
        (tmp_path / f"{name}.json").write_text(json.dumps({**status, "memory": memory}), encoding="utf-8")
        done = subprocess.run(
            ["bash", str(DEPLOY / "vm" / "check.sh")],
            capture_output=True,
            text=True,
            check=False,
            timeout=120,
            env={
                **os.environ,
                "PATH": f"{docker.parent}:{os.environ['PATH']}",
                "STATUS_JSON": str(tmp_path / f"{name}.json"),
            },
        )
        said[name] = done.stdout
    assert (
        "workers: 3 of 3 alive; 0 killed since the server started (the last: -); 8 replaced after their requests\n"
        in said["recycled"]
    )
    assert "a worker of the api ended" not in said["recycled"]
    assert f"workers: 3 of 3 alive; 1 killed since the server started (the last: {now}); 8 replaced" in said["killed"]
    assert "check: a worker of the api ended at " + now in said["killed"]


def test_a_graph_build_is_bounded_and_leaves_no_tables() -> None:
    """SETUP.md, 10.4: the build of a graph gives each graph's time, peak memory and tables from IDTrack's measures,
    runs in a container bounded above the peak of every graph built on the machine (swap included), never beside
    the api, and removes its tables after the move; a graph whose peak the bound does not hold is said to be built
    on a larger machine; 10.9 counts the build's folder."""
    section = setup_section("10.4")
    commands = re.sub(r"\\\n\s+", " ", section)
    build = re.search(
        r"^\$ sudo docker run (.*) --entrypoint idtrack idtrack-web:\S+ build .*$", commands, re.MULTILINE
    )
    assert build is not None
    memory = re.search(r"--memory (\d+)g --memory-swap (\d+)g", build[1])
    assert memory is not None and memory[1] == memory[2]
    rows = re.findall(r"^\| ([A-Z][\w -]+) \| [^|]+ \| ([\d.]+) GB \| [^|]+ \|$", section, re.MULTILINE)
    assert len(rows) == 5
    elsewhere = [graph for graph, peak in rows if float(peak) >= int(memory[1])]
    assert len(elsewhere) < len(rows)
    for graph in elsewhere:
        assert f"The {graph.lower()} graph's build needs more memory than this machine has: build it on" in section
    assert "sudo docker compose stop api" in section and "never beside the api" in section
    moved = commands.index("$ sudo mv /srv/idtrack-web/build/graph_*.npz")
    assert commands.index("$ sudo rm -r /srv/idtrack-web/build\n") > moved
    assert re.search(
        r"^\| A graph's build, `/srv/idtrack-web/build` .* \| Removed once", setup_section("10.9"), re.MULTILINE
    )


#: Each kind of command of SETUP.md, section 10, that reaches a host outside the machine, and the form of the proxy
#: that 10.2 gives it.
PROXY_FORMS = {
    r"\bapt-get (update|install)\b": 'Acquire::https::Proxy "<proxy>";',
    r"\bsudo curl\b": "`sudo env https_proxy=<proxy> curl ...`",
    r"\bgit (clone|fetch)\b": "`sudo git config --system http.proxy <proxy>`",
    r"\bbuild_image\.sh\b": "`/etc/idtrack-web/proxy.env`",
    r"--entrypoint idtrack\b": "`-e HTTPS_PROXY=<proxy> -e https_proxy=<proxy>`",
    r"\bdocker compose up\b": '`"proxies": {"http-proxy": "<proxy>", "https-proxy": "<proxy>"}`',
}


def test_every_step_that_leaves_the_machine_has_its_proxy() -> None:
    """Behind an outbound proxy (SETUP.md, 10.1), every kind of command of section 10 that reaches outside is given
    the proxy in 10.2's list, and the weekly refresh reads the proxy the image's build is given."""
    setup = (REPOSITORY / "SETUP.md").read_text(encoding="utf-8")
    deploying = re.sub(r"\\\n\s+", " ", setup[setup.index("\n## 10. ") : setup.index("\n## 11. ")])
    commands = "\n".join(line for line in deploying.splitlines() if line.lstrip().startswith("$ "))
    proxy = setup_section("10.2")
    proxy = proxy[proxy.index("**Behind an outbound proxy**") :]
    proxy = proxy[: proxy.index("\n\n", proxy.index("\n- "))]
    for kind, form in PROXY_FORMS.items():
        assert re.search(kind, commands), kind
        assert form in proxy, kind
    assert "/etc/idtrack-web/proxy.env" in (DEPLOY / "vm" / "refresh_images.sh").read_text(encoding="utf-8")


def test_the_guide_says_what_it_measured_and_where_a_date_comes_from() -> None:
    """The memory three workers reached is said as it was measured (each worker renewed after its requests; never
    renewed, a rise that had not ended, not a plateau, and the bound it would rise to computed) in every file that
    states it, and web/DESIGN.md cites it rather than a number of its own; a production failure reaches
    someone (10.1 asks for a watch from outside); a release's date comes with IDTrack (section 3), as 10.11 and
    web/DESIGN.md's "Release dates" say; SETUP's error answer has every key the api's errors have, in their order."""
    stating = [DEPLOY / "compose.yaml", DEPLOY / "vm" / "check.sh", DEPLOY / "idtrack-web.env.example"]
    stating += [DEPLOY / "vm" / "idtrack-web.env.example", DEPLOY / "systemd" / "idtrack-web.service"]
    for path in stating:
        text = path.read_text(encoding="utf-8")
        said = re.sub(r"\n\s*#\s*", " ", text)
        assert "settle" not in text, path
        assert "IDTRACK_WEB_WORKER_MAX_REQUESTS" in said and "in two hours of load" in said, path
    sizing = setup_section("10.7")
    assert "settle" not in sizing and "8.6 MB a minute" in sizing and "= 23.9 GB" in sizing
    design = (REPOSITORY / "web" / "DESIGN.md").read_text(encoding="utf-8")
    state_rule = design[design.index("- **The state rule**") :].split("\n", 1)[0]
    assert "SETUP.md, 10.7" in state_rule and not re.search(r"\d+ %, reads ok|\d+ % of it", state_rule)
    outside = setup_section("10.1")
    assert "**Watching from outside**" in outside and "https://<domain>/api/v1/health" in outside
    dates = setup_section("3")
    assert "**A release IDTrack's table does not date.**" in dates and "`GET /api/v1/releases`" in dates
    assert "IDTrack's `tools/README.md`" in dates and "the graphs no rebuild" in dates
    assert 'section 3, "A release IDTrack\'s table does not date"' in setup_section("10.11")
    release_dates = design[design.index("\n## Release dates") : design.index("\n## The path view")]
    assert "SETUP.md, section 3" in release_dates
    envelope = re.search(r'^\{"error":\{(.*)\}\}$', setup_section("8"), re.MULTILINE)
    assert envelope is not None
    assert re.findall(r'"(\w+)":', envelope[1]) == list(ErrorBody.model_fields)


def test_the_guide_and_the_command_name_the_same_commands(capsys: pytest.CaptureFixture[str]) -> None:
    """SETUP.md's usage line is what ``idtrack-web --help`` prints, and the command's docstring lists its commands."""
    from idtrack_web_api import cli

    with pytest.raises(SystemExit):
        cli.main(["--help"])
    usage = capsys.readouterr().out.splitlines()[0]
    assert usage in (REPOSITORY / "SETUP.md").read_text(encoding="utf-8")
    commands = re.search(r"\{([\w,-]+)\}", usage)
    assert commands is not None
    listed = (cli.__doc__ or "").splitlines()[0]
    assert listed == f"The command line: ``idtrack-web {' | '.join(commands.group(1).split(','))}``."


def test_the_readme_s_allowances_are_those_limits_names() -> None:
    """README.md's table of each client's allowances names every field of ``allowance_fields`` (``/api/v1/limits``)."""
    from idtrack_web_api.app import ALLOWANCE_FIELDS

    readme = (REPOSITORY / "README.md").read_text(encoding="utf-8")
    section = readme.split("### Each client's allowances", 1)[1].split("\n### ", 1)[0]
    rows = [line for line in section.splitlines() if line.startswith("| ")]
    named = set(re.findall(r"`(\w+)`", "\n".join(rows)))
    assert set(ALLOWANCE_FIELDS) <= named
