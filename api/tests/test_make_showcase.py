"""The showcase's search (``scripts/make_showcase.py``) writes its data in one stated order, whatever the answers came
from: a query's fields by their names, as its answers file writes them, so a run that converts and a run that reads its
answers back write the same file, and the files the server ships keep that order."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "make_showcase.py"
SHIPPED = Path(__file__).resolve().parents[1] / "idtrack_web_api" / "showcase_data"


def script() -> Any:
    """Return the script as a module."""
    spec = importlib.util.spec_from_file_location("make_showcase", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # its dataclasses look their module up
    spec.loader.exec_module(module)
    return module


def test_a_querys_fields_are_written_by_name_whether_converted_now_or_read_back() -> None:
    make = script()
    query = make.query_of("ENSG00000000001", 64, 48, None) | {"explain": True}
    converted = {"query": query, "result": None, "error": None}
    read_back = json.loads(json.dumps(converted, sort_keys=True))
    assert list(make.entry(converted)) == list(make.entry(read_back))
    assert list(make.entry(converted)) == [*sorted(query), "measure"]


def test_the_shipped_showcases_keep_that_order() -> None:
    for path in sorted(SHIPPED.glob("*.json")):
        body = json.loads(path.read_text(encoding="utf-8"))
        for item in [*body["journeys"], *body["cases"]]:
            fields = [k for k in item if k not in {"kind", "measure"}]
            assert fields == sorted(fields), path.name
            assert list(item)[-1] == "measure", path.name
