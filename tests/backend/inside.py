"""What only the bench's own process can be asked (0.39.0b16, bench/): a few lines of Python run in one, set up as child.py sets it up. The clock there is the
bench's, so none of it can be imported beside Home Assistant's tests."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from typing import Any

BENCH = Path(__file__).parents[2] / "custom_components" / "functions_board" / "bench"
# `child` is all of child.py; `tell` what is handed back
AROUND = """
import json, logging, sys, types
here = sys.argv[1]
name = "functions_bench"
pkg = types.ModuleType(name); pkg.__path__ = [here]; sys.modules[name] = pkg
child = types.ModuleType(name + ".child"); child.__file__ = here + "/child.py"
exec(compile(open(child.__file__).read(), child.__file__, "exec"), vars(child))
said = []
tell = said.append
"""
READY = """
child._seal()
logging.disable(logging.WARNING)
from functions_bench import clock, home, record
logging.getLogger().handlers = [record.Stumbles()]
home.install(); clock.install()
"""


def inside(code: str, *, ready: bool = True, bench: Path = BENCH) -> list[Any]:
    """What it told. ready: with Home Assistant there, as for a scenario."""
    all_of_it = AROUND + (READY if ready else "") + code + "\nprint(json.dumps(said, default=str))\n"
    env = {**{k: v for k in ("PATH", "HOME", "LANG") if (v := os.environ.get(k))}, "PYTHONPATH": os.pathsep.join(p for p in sys.path if p), "PYTHONHASHSEED": "0"}
    # (somewhere of its own, for what it may write where nothing stops it)
    with tempfile.TemporaryDirectory() as there:
        got = subprocess.run([sys.executable, "-B", "-c", all_of_it, str(bench)], env=env, cwd=there, capture_output=True, text=True, timeout=120, check=False)  # noqa: S603
    assert got.returncode == 0, got.stderr[-3000:]
    said: list[Any] = json.loads(got.stdout.splitlines()[-1])
    return said
