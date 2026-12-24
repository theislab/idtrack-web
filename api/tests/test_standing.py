"""The site as files, for the proxy: what is written, what a page carries, what stays and what goes."""

from __future__ import annotations

import json
import os
import re
from typing import TYPE_CHECKING

from idtrack_web_api.cli import main
from idtrack_web_api.config import Settings
from idtrack_web_api.guard import page_policy
from idtrack_web_api.standing import ANY_PAGE, KEPT_DAYS, write_site

if TYPE_CHECKING:
    from pathlib import Path

    import pytest

INDEX = (
    '<!doctype html><html lang="en"><head><title>IDTrack</title><style>p{margin:0}</style>'
    '<script>console.log("inline")</script><script type="module" src="/assets/index-1a.js"></script></head>'
    '<body><div id="root"></div></body></html>'
)
ORIGIN = "https://idtrack.example.org"


def build(root: Path, script: str) -> Path:
    """Write a built site: its page, one hashed script with a compressed form, an icon, and its frames."""
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text(INDEX, encoding="utf-8")
    (root / "assets" / script).write_text("export {};", encoding="utf-8")
    (root / "assets" / f"{script}.br").write_bytes(b"brotli")
    (root / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (root / ".hidden").write_text("no", encoding="utf-8")
    frames = {name: {"head": "", "html": f"<h1>{name}</h1>", "meta": ""} for name in ("home", "about", "docs-lists")}
    (root / "frames.json").write_text(
        json.dumps({"frames": frames, "pages": ["/", "/about", "/docs/lists"], "asked": []}), encoding="utf-8"
    )
    return root


def settings_of(static: Path | None) -> Settings:
    return Settings(source="directory", directory=static, static_dir=static, public_url=ORIGIN)


def written(folder: Path) -> set[str]:
    return {str(p.relative_to(folder)) for p in folder.rglob("*") if p.is_file()}


def test_the_site_is_written_as_files_and_pages(tmp_path: Path) -> None:
    """Every file of the build but the two only the server reads, and each page at its path."""
    out = tmp_path / "site"
    done = write_site(settings_of(build(tmp_path / "dist", "index-1a.js")), out)
    assert written(out) == {
        "assets/index-1a.js",
        "assets/index-1a.js.br",
        "favicon.svg",
        "index.html",
        "about/index.html",
        "docs/lists/index.html",
        ANY_PAGE,
    }
    assert done == {"files": 3, "pages": 4, "removed": 0}
    assert (out / "assets" / "index-1a.js.br").read_bytes() == b"brotli"
    assert "<h1>docs-lists</h1>" in (out / "docs" / "lists" / "index.html").read_text(encoding="utf-8")
    assert "<h1>" not in (out / ANY_PAGE).read_text(encoding="utf-8")
    assert all((out / name).stat().st_mode & 0o777 == 0o644 for name in written(out))  # another user's proxy reads them


def test_a_page_states_its_own_policy(tmp_path: Path) -> None:
    """The policy the server sends with the page, before anything it governs, but what a page cannot say of itself."""
    out = tmp_path / "site"
    write_site(settings_of(build(tmp_path / "dist", "index-1a.js")), out)
    page = (out / "about" / "index.html").read_text(encoding="utf-8")
    said = re.search(r'<head><meta http-equiv="Content-Security-Policy" content="([^"]*)" />', page)
    assert said is not None
    scripts, styles = (re.findall(rf"{of}-src [^;]*'sha256-([^']+)'", said.group(1)) for of in ("script", "style"))
    whole = page_policy(scripts, styles).decode()
    assert len(scripts) == len(styles) == 1
    assert "frame-ancestors 'none'; " in whole and said.group(1) == whole.replace("frame-ancestors 'none'; ", "")


def test_the_parts_of_an_open_page_outlive_a_deployment(tmp_path: Path) -> None:
    """A build after another: its files take the place of the earlier one's, whose hashed files stay for a time."""
    out = tmp_path / "site"
    first, second = build(tmp_path / "first", "index-1a.js"), build(tmp_path / "second", "index-2b.js")
    (first / "old.txt").write_text("gone", encoding="utf-8")
    write_site(settings_of(first), out)
    written_at = (out / "assets" / "index-1a.js").stat().st_mtime
    write_site(settings_of(second), out, now=written_at + 86400)
    assert {"assets/index-1a.js", "assets/index-2b.js"} < written(out) and "old.txt" not in written(out)
    os.utime(out / "assets" / "index-2b.js", (written_at + 86400, written_at + 86400))
    done = write_site(settings_of(second), out, now=written_at + (KEPT_DAYS + 1) * 86400)
    assert done["removed"] == 2  # the script and its compressed form
    assert "assets/index-1a.js" not in written(out) and "assets/index-2b.js" in written(out)


def test_the_command_says_what_is_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    # The command refuses a variable it does not know, and the tests have some of their own (IDTRACK_WEB_TEST_GRAPHS).
    for name in [name for name in os.environ if name.startswith("IDTRACK_WEB_")]:
        monkeypatch.delenv(name)
    monkeypatch.setenv("IDTRACK_WEB_SOURCE", "directory")
    monkeypatch.setenv("IDTRACK_WEB_DIRECTORY", str(tmp_path))
    assert main(["site", "--output", str(tmp_path / "site")]) == 2
    assert "IDTRACK_WEB_STATIC_DIR" in capsys.readouterr().err
    monkeypatch.setenv("IDTRACK_WEB_STATIC_DIR", str(build(tmp_path / "dist", "index-1a.js")))
    assert main(["site", "--output", str(tmp_path / "site")]) == 0
    assert (tmp_path / "site" / "index.html").is_file()
