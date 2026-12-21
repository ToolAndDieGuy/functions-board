"""Write the board's list of the project's blueprints (frontend/lib/blueprints.js) from the files themselves.

The board's Blueprints page shows each blueprint's name and explanation, its YAML, a download, and Home Assistant's
own import. The blueprint files under blueprints/automation/functions_board/ are the one source: this copies each
whole (and its name and description, read from it) into a module the board loads, so the page needs nothing from
the network. Run it after changing a blueprint:

    venv314/bin/python scripts/gen_blueprints.py          # write it
    venv314/bin/python scripts/gen_blueprints.py --check  # fail if it isn't what the files make

tests/static.test.js also holds every file's text to the module's.
"""

from __future__ import annotations

import json
import pathlib
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "blueprints" / "automation" / "functions_board"
OUT = ROOT / "custom_components" / "functions_board" / "frontend" / "lib" / "blueprints.js"
# the order the page shows them in: what most people want first
ORDER = ["home_away.yaml", "pause_while_on.yaml", "version_while_on.yaml", "tell_me.yaml", "nightly_snapshot.yaml"]
PREFIX = "Functions Board: "


class _Loader(yaml.SafeLoader):
    """Home Assistant's blueprint tags read as plain values (only the name and description are wanted here)."""


_Loader.add_constructor("!input", lambda loader, node: loader.construct_scalar(node))


def build() -> str:
    files = sorted(p.name for p in SRC.glob("*.yaml"))
    missing = [f for f in files if f not in ORDER]
    if missing:
        raise SystemExit(f"blueprints not in ORDER (add them where the page should show them): {missing}")
    rows = []
    for name in ORDER:
        text = (SRC / name).read_text(encoding="utf-8")
        meta = yaml.load(text, Loader=_Loader)["blueprint"]
        title = str(meta["name"])
        rows.append({
            "file": name,
            "name": (lambda t: t[:1].upper() + t[1:])(title[len(PREFIX):] if title.startswith(PREFIX) else title),
            "domain": meta.get("domain", "automation"),
            "description": str(meta.get("description") or "").strip(),
            "text": text,
        })
    body = ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows)
    return (
        "// Written by scripts/gen_blueprints.py from blueprints/automation/functions_board/: don't edit it by hand.\n"
        "// The project's blueprints, each whole, with its name and description, for the Blueprints page.\n"
        f"export const BLUEPRINTS = [\n{body},\n];\n"
    )


def main() -> None:
    text = build()
    if "--check" in sys.argv:
        if OUT.read_text(encoding="utf-8") != text:
            raise SystemExit(f"{OUT.relative_to(ROOT)} isn't what the blueprint files make: run scripts/gen_blueprints.py")
        print("blueprints: up to date")
        return
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(text)} bytes)")


if __name__ == "__main__":
    main()
