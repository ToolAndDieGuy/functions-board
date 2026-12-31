"""The page's modules sent as one file (after 0.38.2).

The board is written as many small modules, and a browser has to fetch each and read it to learn of the next: over a
slow connection most of the first open was that waiting. So the copy of `frontend/` that is served (`__init__.py`,
`_frontend_snapshot`) has its two ways in, the page and its worker, written with everything they import in one file. The
addresses are the same, the modules are still there beside them, and nothing has to be built: it is done when the copy is.

Each module becomes a function run once, in the order a browser would have run them, that hands back what it exports.
That needs the modules written in the few forms below, which the static test holds them to. Anything else is a `JoinError`,
and the files are served one by one, as they were.
"""

from __future__ import annotations

import json
import posixpath
import re

ENTRIES = ("functions-board.js", "lib/layworker.js")

_IMPORT = re.compile(r"^import \{([^{}]*)\} from '(\.[^']+)';", re.M)
_STAR = re.compile(r"^export \* from '(\.[^']+)';", re.M)
# an exported `let` is one other modules see change (the language's words): it is the joined file's own variable
_LET = re.compile(r"^export let ([\w$]+)(?= =|;)", re.M)
_MADE = re.compile(r"^export (?=(?:(?:async )?function|class|const) ([\w$]+))", re.M)
_LEFT = re.compile(r"^(?:import|export)\b.*", re.M)
_NAME = re.compile(r"[\w$]+")


class JoinError(ValueError):
    """A module that isn't written in a form that can be joined."""


class MissingFile(JoinError):
    """A module that isn't there at all: joined or not, the page can't open. The installation isn't whole."""


def join(files: dict[str, str], entry: str) -> tuple[str, str]:
    """`entry` and all it imports as one module, and its source map (a line of the joined file is a line of a module)."""
    order: list[str] = []
    going: list[str] = []

    def visit(rel: str) -> None:
        if rel in order:
            return
        if rel in going:
            raise JoinError(f"{' > '.join([*going, rel])}: modules that import each other")
        if rel not in files:
            raise MissingFile(f"{going[-1]}: there is no {rel}" if going else f"there is no {rel}")
        going.append(rel)
        # (in the order they are written, whichever form)
        for m in sorted([*_IMPORT.finditer(files[rel]), *_STAR.finditer(files[rel])], key=lambda m: m.start()):
            visit(_place(rel, m[m.lastindex]))
        going.pop()
        order.append(rel)

    visit(entry)
    lets: dict[str, str] = {}
    for rel in order:
        for name in _LET.findall(files[rel]):
            if name in lets:
                raise JoinError(f"{rel}: {name} changes, and {lets[name]} has one too")
            lets[name] = rel
    number = {rel: f"$m{i}" for i, rel in enumerate(order)}
    gives: dict[str, list[str]] = {}
    changes: dict[str, set[str]] = {}  # (which of the changing names a module hands on, its own and those of the modules it passes on)
    lines = [f"/* {entry} and the {len(order) - 1} modules it imports, joined by the integration: the files themselves are beside this one */"]
    if lets:
        lines.append(f"let {', '.join(lets)};")
    maps = []
    for rel in order:
        text = files[rel]
        # an address beside the module: right only where the joined file is in the module's folder
        if "import.meta" in text and posixpath.dirname(rel) != posixpath.dirname(entry):
            raise JoinError(f"{rel}: import.meta outside the folder of {entry}")
        gives[rel], changes[rel] = _MADE.findall(text), set(_LET.findall(text))
        stars = [_place(rel, m) for m in _STAR.findall(text)]
        for star in stars:
            gives[rel] += gives[star]
            changes[rel] |= changes[star]
        if len(set(gives[rel])) != len(gives[rel]):
            raise JoinError(f"{rel}: exports {sorted(n for n in set(gives[rel]) if gives[rel].count(n) > 1)} twice")

        def taken(m: re.Match[str], rel: str = rel) -> str:
            of = _place(rel, m[2])
            names = [n.strip() for n in m[1].split(",") if n.strip()]
            for n in names:
                # (0.39.0b11) a changing name too only from a module that has it: a browser would refuse the page
                if not _NAME.fullmatch(n) or (n not in gives[of] and n not in changes[of]):
                    raise JoinError(f"{rel}: {n!r} isn't an export of {of}")
            own = [n for n in names if n not in changes[of]]
            return (f"const {{ {', '.join(own)} }} = {number[of]};" if own else "") + "\n" * m[0].count("\n")

        body = _IMPORT.sub(taken, text)
        body = _STAR.sub("", body)
        body = _LET.sub(lambda m: m[1], body)
        body = _MADE.sub("", body)
        if left := _LEFT.search(body):
            raise JoinError(f"{rel}: can't be joined: {left[0][:80]}")
        out = [f"...{number[s]}" for s in stars] + [n for n in _MADE.findall(text)]
        lines.append(f"const {number[rel]} = (() => {{ // ---- {rel}")
        source = {"version": 3, "sources": [posixpath.relpath(rel, posixpath.dirname(entry) or ".")], "names": []}
        if rel == entry:
            source["sourcesContent"] = [text]  # (the file at its address is this one)
        n = body.count("\n") + 1
        maps.append({"offset": {"line": len(lines), "column": 0}, "map": {**source, "mappings": "AAAA" + ";AACA" * (n - 1)}})
        lines += body.split("\n")
        lines.append(f"return {{ {', '.join(out)} }};" if out else "")
        lines.append("})();")
    lines.append(f"//# sourceMappingURL={posixpath.basename(entry)}.map")
    return "\n".join(lines) + "\n", json.dumps({"version": 3, "file": posixpath.basename(entry), "sections": maps})


def _place(rel: str, to: str) -> str:
    return posixpath.normpath(posixpath.join(posixpath.dirname(rel), to))


def joined(files: dict[str, bytes]) -> dict[str, bytes]:
    """What is served in place of the entries, and the maps beside them. Raises `JoinError` where it can't be done."""
    try:
        text = {rel: body.decode("utf-8").replace("\r\n", "\n") for rel, body in files.items() if rel.endswith(".js")}
    except UnicodeDecodeError as err:
        raise JoinError(str(err)) from err
    out: dict[str, bytes] = {}
    for entry in ENTRIES:
        code, source_map = join(text, entry)
        out[entry] = code.encode("utf-8")
        out[f"{entry}.map"] = source_map.encode("utf-8")
    return out
