"""The trees Home Assistant's own Jinja makes of tests/tpl/corpus.json, and of every preset of tests/tpl/presets.json
as the blocks compile it ("block_<preset>", "block_<preset>_avail"), for the Node tests of the explainer and the blocks.

    venv314/bin/python tests/tpl/make_parsed.py          write tests/tpl/parsed.json
    venv314/bin/python tests/tpl/make_parsed.py --check  fail if it isn't what the parser makes now (tests/tpl pytest)
"""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import subprocess
import sys

from homeassistant.helpers.template import TemplateEnvironment

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
spec = importlib.util.spec_from_file_location("tplparse", ROOT / "custom_components/functions_board/tplparse.py")
tplparse = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tplparse)


def build() -> str:
    env = TemplateEnvironment(None)
    corpus = json.loads((HERE / "corpus.json").read_text(encoding="utf-8"))
    run = subprocess.run(["node", str(HERE / "blocks.js")], cwd=ROOT, capture_output=True, text=True, check=True)
    for key, made in json.loads(run.stdout).items():
        corpus["block_" + key] = made["state"]
        if made["availability"]:
            corpus["block_" + key + "_avail"] = made["availability"]
    out = {k: tplparse.parse(env, v) for k, v in corpus.items()}
    return json.dumps(out, indent=1, sort_keys=True) + "\n"


if __name__ == "__main__":
    text = build()
    target = HERE / "parsed.json"
    if "--check" in sys.argv:
        sys.exit(0 if target.exists() and target.read_text(encoding="utf-8") == text else 1)
    target.write_text(text, encoding="utf-8")
    print("wrote", target)
