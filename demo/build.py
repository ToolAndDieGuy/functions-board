"""Builds the demo's website: venv314/bin/python demo/build.py <where it goes> <a Pyodide distribution's folder> [--home <a home made before>]

What is in it, and why, is in demo/README.md. Home Assistant's core, its frontend and the libraries come from the Python environment this runs in
(tests/setup.sh backend), so the demo is on the version the tests are on."""

from __future__ import annotations

import argparse
import ast
import datetime as dt
from importlib import metadata
import json
from pathlib import Path
import py_compile
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).parent
ROOT = HERE.parent
BOARD = ROOT / "custom_components" / "functions_board"
# what Pyodide has built for a page; the versions are its own
PYODIDE = {
    "core": "aiohttp audioop-lts jinja2 orjson pyyaml sqlalchemy typing-extensions tzdata".split(),
    "bench": "aiohttp audioop-lts jinja2 orjson pyyaml typing-extensions tzdata".split(),
}
# the rest of what Home Assistant imports here, all of it Python (py/shims.py stands in for what isn't in either)
PACKAGES = """aiohttp-fast-zlib aiozoneinfo annotatedyaml astral async-interrupt atomicwrites-homeassistant awesomeversion certifi cronsim
    fnv-hash-fast fnvhash gazetteer-matcher hassil home-assistant-intents mashumaro packaging probatio pyjwt pyserial python-dateutil python-slugify pytz
    text-unidecode ulid-transform unicode-rbnf voluptuous webrtc-models""".split()
# kinds of integration a home without hardware or accounts can have; the hundreds for a make of device stay out
KINDS = {"entity", "helper", "system"}
LEFT_OUT = {"alexa", "cloud", "google_assistant", "homeassistant_hardware"}
_OF = re.compile(r"homeassistant\.components\.(\w+)")
_FROM = re.compile(r"from homeassistant\.components import (\([^)]*\)|.*)")
SMALL = zipfile.ZIP_DEFLATED


def _components(at: Path, home: Path) -> list[Path]:
    """Those of these kinds, those the demo's home names, and what any of them needs or imports, or the core does."""

    def named(folder: Path, deep: bool = True) -> list[str]:
        found = []
        for f in folder.rglob("*.py") if deep else folder.glob("*.py"):
            text = f.read_text()
            found += _OF.findall(text) + [n for many in _FROM.findall(text) for n in re.findall(r"\w+", re.sub(r"#.*| as \w+", "", many))]
        return found

    about = {f.parent.name: json.loads(f.read_text()) for f in at.glob("*/manifest.json")}
    todo = [name for name, m in about.items() if name not in LEFT_OUT and m.get("integration_type") in KINDS]
    todo += re.findall(r"^(\w+):", (home / "configuration.yaml").read_text(), re.MULTILINE) + named(at.parent, False)
    for part in ("auth", "helpers", "util"):
        todo += named(at.parent / part)
    kept: set[str] = set()
    while todo:
        if (name := todo.pop()) not in kept and name in about:
            kept.add(name)
            todo += about[name].get("dependencies", []) + named(at / name)
    return [at / name for name in sorted(kept)]


def _absent(pack: zipfile.ZipFile, pyodide: Path) -> list[str]:
    """The libraries Home Assistant's files here import that aren't here: each is stood in for (py/shims.py). One it tries, and goes without, isn't."""
    here = {*sys.stdlib_module_names, "homeassistant", "hass_frontend", "custom_components", "ciso8601", "lru", "ifaddr"} | {n.split("/")[1].partition(".")[0] for n in pack.namelist() if n.startswith("site/")}
    lock = json.loads((pyodide / "pyodide-lock.json").read_text())["packages"]
    todo = list(PYODIDE["core"])
    while todo:
        name = todo.pop()
        here |= {i.partition(".")[0] for i in lock[name]["imports"]}
        todo += lock[name]["depends"]
    wanted: set[str] = set()

    def look(node: ast.AST) -> None:
        for part in ast.iter_child_nodes(node):
            if isinstance(part, ast.Import):
                wanted.update(a.name.partition(".")[0] for a in part.names)
            elif isinstance(part, ast.ImportFrom) and not part.level and part.module:
                wanted.add(part.module.partition(".")[0])
            elif not isinstance(part, ast.Try) and not (isinstance(part, ast.If) and "TYPE_CHECKING" in ast.dump(part.test)):
                look(part)

    for n in pack.namelist():
        if n.startswith("site/homeassistant/") and n.endswith(".py"):
            look(ast.parse(pack.read(n)))
    return sorted(wanted - here)


class Pack:
    """A zip of Python, each module with what it compiles to beside it, so that the page doesn't have to."""

    def __init__(self, to: Path) -> None:
        self.z = zipfile.ZipFile(to, "w", SMALL, compresslevel=9)

    def file(self, source: Path, name: str) -> None:
        self.z.write(source, name)
        if source.suffix == ".py":
            with tempfile.NamedTemporaryFile(suffix=".pyc") as out:
                py_compile.compile(str(source), out.name, dfile="/" + name, doraise=True, invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)
                folder, slash, last = name.rpartition("/")
                self.z.writestr(f"{folder}{slash}__pycache__/{last[:-3]}.cpython-314.pyc", Path(out.name).read_bytes())

    def folder(self, source: Path, name: str, skip: re.Pattern[str] = re.compile(r"$^")) -> None:
        for f in sorted(source.rglob("*")):
            said = f.relative_to(source).as_posix()
            if f.is_file() and "__pycache__" not in f.as_posix() and f.suffix not in (".so", ".c", ".pyi", ".pyx", ".h", ".map") and not skip.search(said):
                self.file(f, f"{name}/{said}".lstrip("/"))


def python(out: Path, home: Path, pyodide: Path) -> list[str]:
    """Home Assistant's core, the libraries, the bench and the demo's own modules. → the packages in it"""
    ha = Path(metadata.distribution("homeassistant").locate_file("homeassistant"))  # type: ignore[arg-type]
    pack, other_languages = Pack(out / "python.zip"), re.compile(r"(^|/)translations/(?!en\.json$)")
    pack.folder(ha, "site/homeassistant", re.compile(r"^components/"))
    pack.file(ha / "components" / "__init__.py", "site/homeassistant/components/__init__.py")
    for folder in _components(ha / "components", home):
        pack.folder(folder, f"site/homeassistant/components/{folder.name}", other_languages)
    for name in ("homeassistant", *PACKAGES):
        dist = metadata.distribution(name)
        for f in dist.files or ():
            said = f.as_posix()
            if (said.endswith(".dist-info/METADATA") if ".dist-info/" in said else name != "homeassistant") and not said.startswith("..") and "__pycache__" not in said and not said.endswith((".so", ".c", ".pyx")) and (name != "home-assistant-intents" or "/data/" not in said or said.endswith("/en.json")):
                pack.file(Path(dist.locate_file(f)), f"site/{said}")  # type: ignore[arg-type]
    # its frontend is files of the website: here is only where they would be
    pack.z.writestr("site/hass_frontend/__init__.py", 'from pathlib import Path\n\n\ndef where() -> Path:\n    return Path(__file__).parent\n')
    front = Path(metadata.distribution("home-assistant-frontend").locate_file("hass_frontend"))  # type: ignore[arg-type]
    for f in ("index.html", "onboarding.html", "authorize.html", "robots.txt", "service_worker.js", "sw-modern.js", "sw-legacy.js", "static/translations/translationMetadata.json"):
        if (front / f).exists():
            pack.z.write(front / f, f"site/hass_frontend/{f}")
    for d in ("frontend_latest", "frontend_es5", "static"):
        pack.z.writestr(f"site/hass_frontend/{d}/.here", "")
    for f in front.glob("frontend_*/manifest.json"):
        pack.z.write(f, f"site/hass_frontend/{f.relative_to(front)}")
    pack.folder(BOARD / "bench", "bench")
    pack.folder(HERE / "py", "demo", re.compile(r"^past\.py$"))
    pack.z.close()
    with zipfile.ZipFile(out / "python.zip", "a", SMALL) as z:
        absent = _absent(z, pyodide)
        z.writestr("demo/absent.json", json.dumps(absent))
    print("stood in for:", " ".join(absent))
    (out / "packages.json").write_text(json.dumps(PYODIDE))
    return ["homeassistant", *PACKAGES]


def frontend(out: Path) -> None:
    front = Path(metadata.distribution("home-assistant-frontend").locate_file("hass_frontend"))  # type: ignore[arg-type]
    other = re.compile(r"\.(map|br|gz)$|^static/locale-data/(?!(.*/)?en\.json$)|^static/translations/(?!(.*/)?en-[0-9a-f]+\.json$|translationMetadata\.json$)")
    for part in ("frontend_latest", "static"):
        for f in (front / part).rglob("*"):
            said = f.relative_to(front).as_posix()
            if f.is_file() and not other.search(said):
                (out / said).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(f, out / said)


def past(work: Path) -> None:
    """The home (home.js), and three weeks lived in it (past.py)."""
    home = work / "home"
    subprocess.run(["node", str(HERE / "home.js"), str(home)], check=True)
    ours = shutil.ignore_patterns("__pycache__", "*.map")
    shutil.copytree(HERE / "devices" / "home_devices", home / "custom_components" / "home_devices", ignore=ours)
    shutil.copytree(BOARD, home / "custom_components" / "functions_board", ignore=ours)
    blueprints = home / "blueprints" / "automation" / "homeassistant"
    blueprints.mkdir(parents=True)
    for f in Path(metadata.distribution("homeassistant").locate_file("homeassistant/components/automation/blueprints")).glob("*.yaml"):  # type: ignore[arg-type]
        shutil.copyfile(f, blueprints / f.name)
    subprocess.run([sys.executable, str(HERE / "py" / "past.py"), str(home), str(work / "past"), dt.date.today().isoformat()], check=True)


def house(work: Path, out: Path) -> None:
    home = work / "home"
    (out / "at").mkdir(parents=True)
    pack = Pack(out / "home.zip")
    pack.folder(home, "", re.compile(r"^\.storage/|^\.cache/|\.log|-(wal|shm)$|^functions\.json$|^custom_components/functions_board/frontend/"))
    pack.z.writestr("custom_components/functions_board/frontend/.here", "")  # (the page's files are the website's: board())
    pack.z.write(work / "past" / "past.json", "past.json")
    pack.z.close()
    for f in (work / "past" / "at").glob("*.zip"):
        shutil.copyfile(f, out / "at" / f.name)


def board(out: Path) -> None:
    """The board's own page, as the integration sends it: the page and its worker as one file each."""
    from custom_components.functions_board import joined  # noqa: PLC0415

    shutil.copytree(BOARD / "frontend", out, ignore=shutil.ignore_patterns("*.map"))
    for name, body in joined.joined({f.relative_to(out).as_posix(): f.read_bytes() for f in out.rglob("*") if f.is_file()}).items():
        if not name.endswith(".map"):
            (out / name).write_bytes(body)


def licenses(out: Path, packages: list[str], pyodide: Path) -> None:
    out.mkdir()
    shutil.copyfile(ROOT / "LICENSE", out / "functions-board.txt")
    shutil.copyfile(HERE / "licenses" / "pyodide.txt", out / "pyodide.txt")
    told = []

    def of(name: str) -> str:
        dist = metadata.distribution(name)
        said = [Path(dist.locate_file(f)).read_text(errors="replace") for f in dist.files or () if re.search(r"(^|/)(LICEN[CS]E|COPYING|NOTICE|AUTHORS)[^/]*$", f.as_posix(), re.IGNORECASE) and not f.as_posix().endswith(".py")]  # type: ignore[arg-type]
        meta = dist.metadata
        kind = meta.get("License-Expression") or next((c.rpartition(":: ")[2] for c in meta.get_all("Classifier") or () if c.startswith("License")), None) or (meta.get("License") or "").partition("\n")[0]
        return f"{'=' * 78}\n{meta['Name']} {dist.version}: {kind}\n{meta.get('Home-page') or ''}\n{'=' * 78}\n\n" + "\n\n".join(said)

    (out / "home-assistant.txt").write_text(of("homeassistant") + "\n\n" + of("home-assistant-frontend"))
    for name in packages[1:]:
        told.append(of(name))
    for f in sorted(pyodide.glob("*.whl")):
        with zipfile.ZipFile(f) as z:
            names = [n for n in z.namelist() if re.search(r"\.dist-info/(.*/)?(LICEN[CS]E|COPYING|NOTICE)[^/]*$", n, re.IGNORECASE)]
            told.append(f"{'=' * 78}\n{f.name}\n{'=' * 78}\n\n" + "\n\n".join(z.read(n).decode(errors="replace") for n in names))
    (out / "python-packages.txt").write_text("\n\n\n".join(told))


def runtime(out: Path, source: Path) -> None:
    """Pyodide, and of its packages those the demo loads (with what they need)."""
    lock = json.loads((source / "pyodide-lock.json").read_text())
    wanted, todo = set(), [n for names in PYODIDE.values() for n in names]
    while todo:
        if (name := todo.pop()) not in wanted:
            wanted.add(name)
            todo += lock["packages"][name]["depends"]
    lock["packages"] = {k: v for k, v in lock["packages"].items() if k in wanted}
    out.mkdir()
    (out / "pyodide-lock.json").write_text(json.dumps(lock))
    for name in ("pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", *(p["file_name"] for p in lock["packages"].values())):
        shutil.copyfile(source / name, out / name)


def main() -> None:
    args = argparse.ArgumentParser()
    args.add_argument("out", type=Path)
    args.add_argument("pyodide", type=Path)
    args.add_argument("--home", type=Path, help="where a home was made before (and is made, if there is none yet)")
    a = args.parse_args()
    sys.path.insert(0, str(ROOT))
    with tempfile.TemporaryDirectory() as spare:
        work = a.home or Path(spare)
        if not (work / "past" / "past.json").exists():
            past(work)
        if a.out.exists():
            shutil.rmtree(a.out)
        shutil.copytree(HERE / "web", a.out)
        shutil.copyfile(BOARD / "brand" / "icon.png", a.out / "icon.png")
        (a.out / "py").mkdir()
        packages = python(a.out / "py", work / "home", a.pyodide)
        house(work, a.out / "home")
    frontend(a.out / "ha")
    board(a.out / "ha" / "board")
    runtime(a.out / "pyodide", a.pyodide)
    licenses(a.out / "licenses", packages, a.out / "pyodide")
    (a.out / ".nojekyll").touch()
    print("the demo:", round(sum(f.stat().st_size for f in a.out.rglob("*") if f.is_file()) / 1e6), "MB in", a.out)


if __name__ == "__main__":
    main()
