"""The built site as files for the proxy: its assets at every moment, its pages while the server does not answer.

A page of the site needs the server only for what it asks of the API; what it says of itself, its documentation and its
legal pages are text the build drew. ``idtrack-web site`` therefore writes the site into a folder that the proxy reads
(``deploy/Caddyfile``), run once at each deployment from the image that is about to serve:

- the build's files as they are, with their compressed forms, but those only the server reads. The proxy sends those
  under ``/assets/`` itself, so that they reach a visitor while the server starts, and never take a worker's time;
- each page of the build as ``<path>/index.html``, with its frame, and :py:data:`ANY_PAGE` for an
  address whose page only the server can draw (an answer, an organism, a gene). The proxy sends them with ``503`` while
  the server does not answer; the page's code then asks the API again by itself, and goes on when it answers.

A page is what the server sends at the same address without the API's answers, and with its policy written into it as
well (``<meta http-equiv="Content-Security-Policy">``), because the policy names what is inline in this very build: a
proxy's own header would have to change with each. ``frame-ancestors``, which a page cannot say of itself, is the
proxy's.

The hashed files of earlier builds stay for :py:data:`KEPT_DAYS` days after the last deployment that had them, so that
a page opened before a deployment still finds its parts after it. Every file is put in its place whole.
"""

from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path
from typing import TYPE_CHECKING

from idtrack_web_api.frontend import FRAMES_FILE, HASHED_FOLDER, Frontend, frame_of

if TYPE_CHECKING:
    from idtrack_web_api.config import Settings

#: The page for an address whose own page only the server can draw.
ANY_PAGE = "any.html"
#: How long a hashed file stays after the last build that had it.
KEPT_DAYS = 30


def _policy_in_page(policy: bytes) -> bytes:
    """Return the page's policy as the page itself can state it."""
    said = b"; ".join(part for part in policy.split(b"; ") if not part.startswith(b"frame-ancestors"))
    return b'<meta http-equiv="Content-Security-Policy" content="' + said + b'" />'


def _put(target: Path, body: bytes) -> None:
    """Write a file whole: a reader meets the old one or the new one."""
    target.parent.mkdir(parents=True, exist_ok=True)
    handle, name = tempfile.mkstemp(dir=target.parent, prefix=".new-")
    with os.fdopen(handle, "wb") as written:
        written.write(body)
    Path(name).chmod(0o644)  # the proxy is another user
    Path(name).replace(target)


def _files(root: Path) -> list[Path]:
    """Return the files of a folder that are sent as they are, from *root*: not hidden, and not the server's own."""
    found = (path.relative_to(root) for path in root.rglob("*") if path.is_file())
    own = {"index.html", FRAMES_FILE}
    return sorted(p for p in found if str(p) not in own and not any(part.startswith(".") for part in p.parts))


def write_site(settings: Settings, output: Path, now: float | None = None) -> dict[str, int]:
    """Write the site's files and pages into a folder, and take away what an earlier build left there too long ago.

    Args:
        settings: The server's settings (the build's folder, and what its pages say of the server).
        output: The folder (made where it is missing).
        now: The time by which the age of a file is told; ``None``: now.

    Returns:
        dict[str, int]: The files and pages written, and the files removed.

    Raises:
        FileNotFoundError: When the settings name no built site.
    """
    root = settings.static_dir
    if root is None or not (root / "index.html").is_file():
        msg = "There is no built site to write: IDTRACK_WEB_STATIC_DIR names no folder with an index.html."
        raise FileNotFoundError(msg)
    now = time.time() if now is None else now
    output.mkdir(parents=True, exist_ok=True)
    files = _files(root)
    for path in files:
        _put(output / path, (root / path).read_bytes())
    site = Frontend(
        root,
        analytics_id=settings.analytics_id,
        https_route=settings.https_route,
        docs_url=settings.docs_url,
    )
    policy = _policy_in_page(site.policy())
    pages = {ANY_PAGE: site.page(None)}
    for address in site.pages():
        name = f"{address.strip('/')}/index.html".lstrip("/")
        pages[name] = site.page(frame_of(address), settings.public_url or "", address)
    for name, page in pages.items():
        _put(output / name, page.body.replace(b"<head>", b"<head>" + policy, 1))
    kept = {*(str(p) for p in files), *pages}
    removed = 0
    for path in _files(output):
        aged = path.parts[0] != HASHED_FOLDER or now - (output / path).stat().st_mtime > KEPT_DAYS * 86400
        if str(path) not in kept and aged:
            (output / path).unlink()
            removed += 1
    return {"files": len(files), "pages": len(pages), "removed": removed}


__all__ = ["ANY_PAGE", "KEPT_DAYS", "write_site"]
