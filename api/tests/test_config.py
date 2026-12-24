"""The configuration: every variable read and checked, misspellings refused, secrets never shown."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

from idtrack_web_api.config import ConfigError, Settings, load_s3_access, load_settings
from idtrack_web_api.lanes import SEARCH_THREADS
from idtrack_web_api.server import gunicorn_options

if TYPE_CHECKING:
    from pathlib import Path


#: A commit's name.
COMMIT = "0123456789abcdef0123456789abcdef01234567"


def test_defaults(tmp_path: Path) -> None:
    base = {"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)}
    # An image built without a commit holds the variable empty: the same as none.
    assert load_settings({**base, "IDTRACK_WEB_COMMIT": ""}) == load_settings(base)
    settings = load_settings(base)
    assert settings == Settings(source="directory", directory=tmp_path)
    assert settings.search_seconds <= settings.request_seconds
    assert settings.batch_max == settings.join_max == 1000
    assert settings.join_readings_max == 3000
    # A smaller bound of a batch bounds the join's lists too (as the request's bounds a search's time).
    small = load_settings({**base, "IDTRACK_WEB_BATCH_MAX": "40"})
    assert small.join_max == 40
    # Two lists as long as they may be, each read at one release, are always within the readings.
    longer = {**base, "IDTRACK_WEB_BATCH_MAX": "5000", "IDTRACK_WEB_DATING_MAX": "5000"}
    assert load_settings(longer).join_readings_max == 10_000
    with pytest.raises(
        ConfigError, match=r"JOIN_READINGS_MAX \(1999\) is less than twice IDTRACK_WEB_JOIN_MAX \(1000\)"
    ):
        load_settings({**base, "IDTRACK_WEB_JOIN_READINGS_MAX": "1999"})


def test_every_variable(tmp_path: Path) -> None:
    secret = tmp_path / "secret"
    secret.write_text("s3cr3t\n")
    environ = {
        "IDTRACK_WEB_SOURCE": "s3",
        "IDTRACK_WEB_S3_ENDPOINT": "https://example.r2.cloudflarestorage.com",
        "IDTRACK_WEB_S3_BUCKET": "graphs",
        "IDTRACK_WEB_S3_REGION": "auto",
        "IDTRACK_WEB_S3_ACCESS_KEY_ID": "key",
        "IDTRACK_WEB_S3_SECRET_ACCESS_KEY_FILE": str(secret),
        "IDTRACK_WEB_CACHE_DIR": str(tmp_path / "cache"),
        "IDTRACK_WEB_MANIFEST_KEY": "idtrack/2/manifest.json",
        "IDTRACK_WEB_ORGANISMS": "pig, human",
        "IDTRACK_WEB_WORKERS": "3",
        "IDTRACK_WEB_HOST": "127.0.0.1",
        "IDTRACK_WEB_PORT": "9000",
        "IDTRACK_WEB_FORWARDED_ALLOW_IPS": "127.0.0.1,10.0.0.0/8",
        "IDTRACK_WEB_REQUEST_SECONDS": "30",
        "IDTRACK_WEB_SEARCH_SECONDS": "12.5",
        "IDTRACK_WEB_SEARCH_STATES": "100000",
        "IDTRACK_WEB_BATCH_MAX": "50",
        "IDTRACK_WEB_JOIN_MAX": "20",
        "IDTRACK_WEB_WORKER_MAX_REQUESTS": "1000",
        "IDTRACK_WEB_IDENTIFIER_MAX_LENGTH": "100",
        "IDTRACK_WEB_BODY_MAX_BYTES": "65536",
        "IDTRACK_WEB_RESPONSE_MAX_BYTES": "1000000",
        "IDTRACK_WEB_RATE_PER_MINUTE": "0",
        "IDTRACK_WEB_RATE_BURST": "5",
        "IDTRACK_WEB_QUEUE_MAX": "8",
        "IDTRACK_WEB_STATIC_DIR": str(tmp_path),
        "IDTRACK_WEB_COMMIT": f"{COMMIT}-dirty",
        "IDTRACK_WEB_CORS_ORIGINS": "http://localhost:5173",
        "IDTRACK_WEB_LOG_LEVEL": "debug",
    }
    s = load_settings(environ)
    assert (s.source, s.s3_bucket, s.s3_secret_access_key, s.organisms, s.workers) == (
        "s3",
        "graphs",
        "s3cr3t",
        ("pig", "human"),
        3,
    )
    assert (s.search_seconds, s.request_seconds, s.queue_max, s.log_level) == (12.5, 30.0, 8, "DEBUG")
    assert (s.batch_max, s.join_max) == (50, 20)
    assert s.worker_max_requests == 1000
    assert s.commit == f"{COMMIT}-dirty"
    # The worker counts its requests itself and the master renews it (tests/test_renewal.py): gunicorn, whose own rule
    # ends the worker first, is not told of them.
    options = gunicorn_options(s)
    assert "max_requests" not in options
    # A worker is silent only when it is stuck, however long a search may be; and one that stops has the time its
    # searches may stand beside each other.
    assert options["timeout"] == 30
    assert options["graceful_timeout"] == SEARCH_THREADS * 30 + 10
    shown = s.public()
    assert shown["s3_secret_access_key"] == "<set>" and shown["s3_access_key_id"] == "<set>"
    assert "s3cr3t" not in repr(s) and "s3cr3t" not in str(shown)
    access = load_s3_access(environ)
    assert access.secret_access_key == "s3cr3t" and "s3cr3t" not in repr(access)


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"IDTRACK_WEB_SOURCE": None}, "SOURCE=None"),
        ({"IDTRACK_WEB_SOURCE": "ftp"}, "one of directory, s3"),
        ({"IDTRACK_WEB_DIRECTORY": None}, "needs IDTRACK_WEB_DIRECTORY"),
        ({"IDTRACK_WEB_DIRECTORY": "relative/path"}, "absolute path"),
        ({"IDTRACK_WEB_DIRECTORY": "/no/such/folder"}, "not an existing folder"),
        ({"IDTRACK_WEB_WORKERS": "0"}, "outside 1 to 64"),
        ({"IDTRACK_WEB_WORKERS": "two"}, "not a whole number"),
        ({"IDTRACK_WEB_REQUEST_SECONDS": "nan"}, "more than 0"),
        ({"IDTRACK_WEB_REQUEST_SECONDS": "-1"}, "more than 0"),
        ({"IDTRACK_WEB_REQUEST_SECONDS": "5", "IDTRACK_WEB_SEARCH_SECONDS": "6"}, "cannot take longer"),
        ({"IDTRACK_WEB_JOIN_MAX": "101", "IDTRACK_WEB_BATCH_MAX": "100"}, "never longer than a batch"),
        ({"IDTRACK_WEB_JOIN_MAX": "0"}, "outside 1 to 100000"),
        ({"IDTRACK_WEB_ORGANISMS": "pig,,human"}, "empty item"),
        ({"IDTRACK_WEB_ORGANISMS": "pig,pig"}, "twice"),
        ({"IDTRACK_WEB_FORWARDED_ALLOW_IPS": "proxy.local"}, "not an IP address"),
        ({"IDTRACK_WEB_LOG_LEVEL": "LOUD"}, "LOG_LEVEL"),
        ({"IDTRACK_WEB_MANIFEST_KEY": "../manifest.json"}, "without '..'"),
        ({"IDTRACK_WEB_WORKER": "2"}, "Unknown variables"),
        ({"IDTRACK_WEB_PORT": ""}, "set but empty"),
        ({"IDTRACK_WEB_COMMIT": COMMIT[:8]}, "a whole commit, 40 hexadecimal digits"),
    ],
)
def test_refusals(tmp_path: Path, changes: dict[str, str | None], message: str) -> None:
    environ: dict[str, str] = {"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)}
    for key, value in changes.items():
        if value is None:
            environ.pop(key, None)
        else:
            environ[key] = value
    with pytest.raises(ConfigError, match=message):
        load_settings(environ)


def test_s3_needs_everything(tmp_path: Path) -> None:
    with pytest.raises(ConfigError, match="IDTRACK_WEB_S3_ENDPOINT, IDTRACK_WEB_S3_BUCKET"):
        load_settings({"IDTRACK_WEB_SOURCE": "s3"})
    with pytest.raises(ConfigError, match="https://"):
        load_settings({"IDTRACK_WEB_SOURCE": "s3", "IDTRACK_WEB_S3_ENDPOINT": "r2.example"})
    with pytest.raises(ConfigError, match="not both"):
        load_s3_access({"IDTRACK_WEB_S3_ACCESS_KEY_ID": "a", "IDTRACK_WEB_S3_ACCESS_KEY_ID_FILE": "/x"})
    with pytest.raises(ConfigError, match="cannot be read"):
        load_s3_access({"IDTRACK_WEB_S3_ACCESS_KEY_ID_FILE": str(tmp_path / "missing")})
    with pytest.raises(ConfigError, match="needs IDTRACK_WEB_S3_ENDPOINT"):
        load_s3_access({})


def test_docs_url(tmp_path: Path) -> None:
    base = {"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)}
    assert load_settings(base).docs_url == "https://idtrack.readthedocs.io/en/stable/"
    # The documentation's own name, written with or without the closing slash: one root ending in "/".
    assert load_settings({**base, "IDTRACK_WEB_DOCS_URL": "https://docs.example.org"}).docs_url == (
        "https://docs.example.org/"
    )
    assert load_settings({**base, "IDTRACK_WEB_DOCS_URL": "https://example.org/idtrack/"}).docs_url == (
        "https://example.org/idtrack/"
    )
    for wrong in ("docs.example.org", "https://docs.example.org/?v=1", "ftp://docs.example.org/"):
        with pytest.raises(ConfigError, match="DOCS_URL"):
            load_settings({**base, "IDTRACK_WEB_DOCS_URL": wrong})


def test_graphs_url(tmp_path: Path) -> None:
    """Where the graph files are offered for download: unset by default; a folder, one address ending in "/"."""
    base = {"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)}
    assert load_settings(base).graphs_url is None
    for given in ("https://example.org/releases/download/v1", "https://example.org/releases/download/v1/"):
        assert load_settings({**base, "IDTRACK_WEB_GRAPHS_URL": given}).graphs_url == (
            "https://example.org/releases/download/v1/"
        )
    for wrong in ("example.org/graphs/", "https://example.org/graphs/?v=1", "ftp://example.org/graphs/"):
        with pytest.raises(ConfigError, match="GRAPHS_URL"):
            load_settings({**base, "IDTRACK_WEB_GRAPHS_URL": wrong})


def test_analytics_id(tmp_path: Path) -> None:
    """The site counts visits only where a measurement id is set; the page's policy allows Google's hosts only then."""
    from idtrack_web_api.guard import ANALYTICS_CONNECT, page_policy

    base = {"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)}
    assert load_settings(base).analytics_id is None
    assert load_settings({**base, "IDTRACK_WEB_ANALYTICS_ID": "G-FYKLWNJBVK"}).analytics_id == "G-FYKLWNJBVK"
    assert load_settings({**base, "IDTRACK_WEB_ANALYTICS_ID": " "}).analytics_id is None
    for wrong in ("UA-12345-1", "G-abc", "G-FYK LWN", "https://example.org"):
        with pytest.raises(ConfigError, match="ANALYTICS_ID"):
            load_settings({**base, "IDTRACK_WEB_ANALYTICS_ID": wrong})
    plain = page_policy(["abc"]).decode()
    counted = page_policy(["abc"], analytics=True).decode()
    assert "google" not in plain and "trusted-types idtrack-worker" in plain
    assert "script-src 'self' 'sha256-abc' https://www.googletagmanager.com/gtag/;" in counted
    # A request may reach Google Analytics' collection path alone: no other path, and not the tag's own host.
    assert (
        "connect-src 'self' https://*.google-analytics.com/g/collect https://*.analytics.google.com/g/collect;"
        in counted
    )
    assert "googletagmanager.com" not in counted.split("connect-src")[1].split(";")[0]
    assert "img-src 'self' data:;" in counted  # no hit can leave as an image, past the page's gate
    assert "trusted-types idtrack-worker idtrack-analytics goog#html" in counted
    # No hit can leave as an image (the page's gate sees only what is sent by its code): Google's hosts are no image's.
    assert "img-src 'self' data:;" in counted
    # Counting adds exactly these to the policy (the end-to-end tests of counting visits apply the same three to a
    # server's policy that counts none: web/e2e/consent.spec.ts).
    added = plain.replace(
        "script-src 'self' 'sha256-abc';", "script-src 'self' 'sha256-abc' https://www.googletagmanager.com/gtag/;"
    ).replace("connect-src 'self';", "connect-src 'self' " + ANALYTICS_CONNECT + ";")
    added = added.replace("trusted-types idtrack-worker", "trusted-types idtrack-worker idtrack-analytics goog#html")
    assert sorted(added.split("; ")) == sorted(counted.split("; "))


def test_https_route(tmp_path: Path, make_client: Any) -> None:
    """The way a deployment serves https is stated where it is set, and `/version` reports it for the privacy page."""
    base = {"IDTRACK_WEB_SOURCE": "directory", "IDTRACK_WEB_DIRECTORY": str(tmp_path)}
    assert load_settings(base).https_route is None
    for route in ("lets_encrypt", "institute_certificate", "behind_proxy"):
        assert load_settings({**base, "IDTRACK_WEB_HTTPS_ROUTE": route}).https_route == route
    with pytest.raises(ConfigError, match="HTTPS_ROUTE"):
        load_settings({**base, "IDTRACK_WEB_HTTPS_ROUTE": "caddy"})
    assert make_client(rate_per_minute=0).get("/api/v1/version").json()["https_route"] is None
    stated = make_client(rate_per_minute=0, https_route="behind_proxy").get("/api/v1/version").json()
    assert stated["https_route"] == "behind_proxy"
