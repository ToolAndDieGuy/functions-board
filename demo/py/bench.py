"""The sandbox's process, in the visitor's page: the same bench/child.py, asked by messages where a home has a pipe (demo/web/bench.js)."""

from __future__ import annotations

import asyncio
import json
import logging
import traceback
from typing import Any

from functions_bench import child, clock, home, record

logging.disable(logging.WARNING)
logging.getLogger().handlers = [record.Stumbles()]
home.install()
clock.install()
_now: list[child.Bench] = [child.Bench()]


def ask(line: str) -> str:
    """As its `main` does, for one line."""
    asyncio._set_running_loop(None)  # noqa: SLF001
    m = json.loads(line)
    if m["op"] == "new":
        _now[0] = child.Bench()
        return '{"id":null,"out":true}'
    bench = _now[0]
    try:
        got: dict[str, Any] = {"out": getattr(bench, m["op"])(m)}
    except child.PlayError as err:
        got = {"error": err.args[0], "trace": err.args[1]}
    except Exception as err:  # noqa: BLE001 - told, and the next one is asked
        got = {"error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-4000:]}
    bench.settle()
    return json.dumps({"id": m.get("id"), **got}, default=str, separators=(",", ":"))
