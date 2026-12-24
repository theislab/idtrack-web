"""The programs to download that convert a list of any length over the API, served at ``/clients/<name>``.

Each is a file of this package, whole and readable as it is served; only the server's address in it is written for the
site that serves it, so that a client asks the server it was taken from. ``tests/test_clients.py`` runs them against a
running server.
"""

from __future__ import annotations

from importlib import resources

#: The address the files hold as the server's.
SERVER = "https://idtrack.app"
#: Each file: its media type, and what it is in one line.
CLIENTS: dict[str, tuple[str, str]] = {
    "idtrack_list.py": (
        "text/x-python",
        "Convert a list of any length, in Python 3.8 or later with nothing to install",
    ),
    "idtrack_list.R": ("text/x-r", "The same in R, with the packages httr2 and jsonlite"),
    "idtrack_list.nf": (
        "text/plain",
        "The Python client as a process of a Nextflow pipeline, with the client's options as its second input",
    ),
}


def text(name: str, base: str) -> str:
    """Return a client as it is served.

    Args:
        name: A key of :py:data:`CLIENTS`.
        base: The site's address (``https://<domain>``); empty where the request names none: the file as it is.

    Returns:
        str: The program.
    """
    written = (resources.files(__name__) / name).read_text(encoding="utf-8")
    return written.replace(SERVER, base) if base else written


__all__ = ["CLIENTS", "SERVER", "text"]
