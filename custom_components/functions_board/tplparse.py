"""Templates read by Home Assistant's own Jinja, for Template Studio (0.17.0). Read only: nothing is rendered here.

The studio never parses Jinja itself. The tree comes from Jinja's own parser, in Home Assistant's own template
environment (its functions, filters, tests and extensions: loop controls, `do`), so it is the tree Home Assistant
renders. Jinja's tree has line numbers only, so the parser here is Jinja's own with each of its parse steps noting
the first and last token it read: every node gets the place of its text, [start, end) in the source with newlines as
Jinja reads them (\\n). A sub-expression's text can then be rendered on its own, and a fix can change only its text.

`environment()` lists what this Home Assistant's templates have: every global, filter and test, and whether a
limited template (a trigger's variables, some integrations' fields) may use it.
"""

from __future__ import annotations

import math
from typing import Any

from jinja2 import nodes
from jinja2.exceptions import TemplateSyntaxError
from jinja2.ext import Extension
from jinja2.lexer import TokenStream, newline_re
from jinja2.parser import Parser

from homeassistant.core import HomeAssistant
from homeassistant.helpers.template import TemplateEnvironment

MAX_SOURCE = 20000
MAX_NODES = 5000


class _Stream(TokenStream):
    """Jinja's token stream, keeping the last token read (the end of what a parse step read)."""

    prev: Any = None

    def __next__(self) -> Any:
        self.prev = self.current
        return super().__next__()


def _spanning(orig: Any) -> Any:
    def method(self: _SpanParser, *args: Any, **kwargs: Any) -> Any:
        start = self.stream.current
        rv = orig(self, *args, **kwargs)
        if isinstance(rv, nodes.Node) and id(rv) in self.spans:
            # the same node, read again in brackets: (a - b) in "(a - b).x" keeps its own place, and its place with
            # the brackets is what a step on it starts from
            a, b = self.places.get(id(start)), self.places.get(id(self.stream.prev))
            if a and b and getattr(start, "type", None) == "lparen" and getattr(self.stream.prev, "type", None) == "rparen" and a[0] < self.spans[id(rv)][0]:
                self.outer[id(rv)] = (a[0], b[1])
        elif isinstance(rv, nodes.Node):
            a, b = self.places.get(id(start)), self.places.get(id(self.stream.prev))
            # a step given what's on its left (a filter, a call, an attribute, a test) starts where that starts
            left = None
            if args and isinstance(args[0], nodes.Node):
                left = self.outer.get(id(args[0])) or self.spans.get(id(args[0]))
            if a and left:
                a = (min(a[0], left[0]), a[1])
            if a and b and b[1] >= a[0]:
                self.spans[id(rv)] = (a[0], b[1])
                self.keep.append(rv)
        return rv

    return method


class _SpanParser(Parser):
    """Jinja's parser, unchanged but for noting where each node's text is."""

    def __init__(self, env: TemplateEnvironment, source: str, stream: _Stream, places: dict[int, tuple[int, int]]) -> None:
        super().__init__(env, source)
        self.stream = stream
        self.places = places
        self.spans: dict[int, tuple[int, int]] = {}
        self.outer: dict[int, tuple[int, int]] = {}
        self.keep: list[nodes.Node] = []  # so no id is reused while the spans are read


for _name in dir(Parser):
    if _name.startswith("parse") and callable(getattr(Parser, _name)):
        setattr(_SpanParser, _name, _spanning(getattr(Parser, _name)))


_OPEN = {"variable_begin": "out", "block_begin": "stmt", "comment_begin": "note"}
_CLOSE = {"variable_end", "block_end", "comment_end"}


def _tokens(env: TemplateEnvironment, source: str, tags: list[list[Any]] | None = None) -> tuple[list[Any], dict[int, tuple[int, int]], list[tuple[int, int, str]]]:
    """The tokens the parser reads, where each one is, and where each piece of plain text is. With tags, also where
    each {{ }}, {% %} and {# #} is, whitespace control included ([start, end, kind])."""
    lexer = env.lexer
    out: list[Any] = []
    places: dict[int, tuple[int, int]] = {}
    data: list[tuple[int, int, str]] = []
    pos = 0
    raw = lexer.tokeniter(source, None)
    while True:
        try:
            lineno, kind, value = next(raw)
        except StopIteration:
            break
        except TemplateSyntaxError as err:
            # the lexer stops at a bracket that doesn't match: it's just after the last token it read
            err.fb_at = pos  # type: ignore[attr-defined]
            raise
        start = source.find(value, pos) if value else pos
        # only whitespace a "-" strips lies between tokens; anything else means the places can't be trusted
        if start < 0 or source[pos:start].strip():
            raise ValueError("token not found")
        end = start + len(value)
        pos = end
        if tags is not None:
            if kind in _OPEN:
                tags.append([start, None, _OPEN[kind]])
            elif kind in _CLOSE and tags and tags[-1][1] is None:
                # the closing token's text may carry the whitespace a "-" strips after it: the tag ends at its brace
                close = value.rstrip()
                tags[-1][1] = start + len(close)
        try:
            wrapped = list(lexer.wrap(iter([(lineno, kind, value)])))
        except TemplateSyntaxError as err:
            err.fb_at = start  # type: ignore[attr-defined]
            raise
        for tok in wrapped:
            out.append(tok)
            places[id(tok)] = (start, end)
            if tok.type == "data":
                data.append((start, end, tok.value))
    return out, places, data


def _value(v: Any) -> Any:
    if v is None or isinstance(v, (bool, str)):
        return v
    if isinstance(v, int):
        return v if abs(v) < 2**53 else {"big": str(v)}
    if isinstance(v, float):
        return v if math.isfinite(v) else {"float": repr(v)}
    return {"repr": repr(v)[:200]}


def _u16(src: str) -> Any:
    """(0.36.5) a place in the text, from Python's count (code points) to the board's (UTF-16 code units, as JavaScript
    slices strings): a character beyond the Basic Multilingual Plane (an emoji) is two there."""
    if all(ord(c) < 0x10000 for c in src):
        return lambda i: i
    at = [0]
    for c in src:
        at.append(at[-1] + (2 if ord(c) >= 0x10000 else 1))
    return lambda i: i if i is None else at[min(max(i, 0), len(src))]


def _tree(root: nodes.Node, spans: dict[int, tuple[int, int]], u16: Any = lambda i: i) -> Any:
    count = 0

    def walk(n: Any) -> Any:
        nonlocal count
        if isinstance(n, nodes.Node):
            count += 1
            if count > MAX_NODES:
                raise OverflowError
            out: dict[str, Any] = {"t": type(n).__name__, "l": n.lineno}
            if id(n) in spans:
                out["s"] = [u16(x) for x in spans[id(n)]]
            for f in n.fields:
                out[f] = walk(getattr(n, f))
            return out
        if isinstance(n, (list, tuple)):
            return [walk(x) for x in n]
        return _value(n)

    return walk(root)


_BOTH_SIDES = (nodes.BinExpr, nodes.And, nodes.Or, nodes.Pair)


def _fill(
    root: nodes.Node,
    toks: list[Any],
    places: dict[int, tuple[int, int]],
    spans: dict[int, tuple[int, int]],
    outer: dict[int, tuple[int, int]] | None = None,
) -> None:
    """The places of nodes Jinja makes inside one of its steps (a + b + c, a | f | g, -x | abs), from their parts and
    the tokens around them: what each covers is exact, or it gets no place."""
    pos = [(places[id(t)][0], places[id(t)][1], t.type) for t in toks if id(t) in places]
    starts = [p[0] for p in pos]
    outer_map = outer or {}

    def span_of(node: nodes.Node) -> tuple[int, int] | None:
        return outer_map.get(id(node)) or spans.get(id(node))

    def after(offset: int) -> int:
        lo, hi = 0, len(starts)
        while lo < hi:
            mid = (lo + hi) // 2
            if starts[mid] < offset:
                lo = mid + 1
            else:
                hi = mid
        return lo

    def filter_end(offset: int) -> int | None:
        i = after(offset)
        if i + 1 >= len(pos) or pos[i][2] != "pipe" or pos[i + 1][2] != "name":
            return None
        i += 2
        while i + 1 < len(pos) and pos[i][2] == "dot" and pos[i + 1][2] == "name":
            i += 2
        if i < len(pos) and pos[i][2] == "lparen":
            depth = 0
            for j in range(i, len(pos)):
                if pos[j][2] in ("lparen", "lbracket", "lbrace"):
                    depth += 1
                elif pos[j][2] in ("rparen", "rbracket", "rbrace"):
                    depth -= 1
                    if depth == 0:
                        return pos[j][1]
            return None
        return pos[i - 1][1]

    def walk(n: nodes.Node) -> None:
        for child in n.iter_child_nodes():
            walk(child)
        left = getattr(n, "node", None) if isinstance(n, (nodes.Filter, nodes.Test, nodes.Getattr, nodes.Getitem, nodes.Call)) else None
        if id(n) in spans and isinstance(left, nodes.Node):
            ls = span_of(left)
            if ls and ls[0] < spans[id(n)][0]:
                # a step on a part whose own place was only found here (-x | abs) starts where that part starts
                spans[id(n)] = (ls[0], spans[id(n)][1])
        if id(n) in spans:
            return
        if isinstance(n, _BOTH_SIDES):
            a = span_of(n.left if not isinstance(n, nodes.Pair) else n.key)
            b = span_of(n.right if not isinstance(n, nodes.Pair) else n.value)
            if a and b:
                spans[id(n)] = (a[0], b[1])
        elif isinstance(n, nodes.Filter) and n.node is not None:
            ls = span_of(n.node)
            if ls:
                end = filter_end(ls[1])
                if end is not None:
                    spans[id(n)] = (ls[0], end)
        elif isinstance(n, (nodes.Neg, nodes.Pos)):
            ls = span_of(n.node)
            if ls:
                i = after(ls[0]) - 1
                if i >= 0 and pos[i][2] == ("sub" if isinstance(n, nodes.Neg) else "add"):
                    spans[id(n)] = (pos[i][0], ls[1])

    walk(root)


def _place_text(root: nodes.Node, data: list[tuple[int, int, str]], spans: dict[int, tuple[int, int]]) -> None:
    """Plain text pieces get the places of their data tokens: both come in the order they're written."""
    found = [n for n in root.find_all(nodes.TemplateData)]
    texts = [d for d in data if d[2]]
    if len(found) == len(texts) and all(n.data == t[2] for n, t in zip(found, texts, strict=True)):
        for n, (a, b, _) in zip(found, texts, strict=True):
            spans[id(n)] = (a, b)
    # an output's place is that of what's in it
    for out in root.find_all(nodes.Output):
        inner = [spans[id(x)] for x in out.nodes if id(x) in spans]
        if inner and id(out) not in spans:
            spans[id(out)] = (min(a for a, _ in inner), max(b for _, b in inner))


def parse(env: TemplateEnvironment, source: str) -> dict[str, Any]:
    """The template's tree as Home Assistant's Jinja reads it, or the error it reports, with where it is."""
    if len(source) > MAX_SOURCE:
        return {"ok": False, "error": {"message": f"longer than {MAX_SOURCE} characters", "line": None, "at": None}}
    src = newline_re.sub("\n", env.preprocess(source))
    u16 = _u16(src)
    # what the studio can't follow (an extension that rewrites the tokens) still parses, without places
    plain = any(type(e).filter_stream is not Extension.filter_stream for e in env.iter_extensions())
    places: dict[int, tuple[int, int]] = {}
    data: list[tuple[int, int, str]] = []
    tags: list[list[Any]] = []
    try:
        if plain:
            raise ValueError("tokens rewritten")
        toks, places, data = _tokens(env, src, tags)
        parser = _SpanParser(env, src, _Stream(iter(toks), None, None), places)
    except TemplateSyntaxError as err:
        return {"ok": False, "source": src, "error": {"message": err.message, "line": err.lineno, "at": u16(getattr(err, "fb_at", None))}}
    except ValueError:
        parser = None
    try:
        if parser is None:
            root, spans = env.parse(src), {}
        else:
            root, spans = parser.parse(), parser.spans
            _fill(root, toks, places, spans, parser.outer)
        _place_text(root, data, spans)
    except TemplateSyntaxError as err:
        at = places.get(id(parser.stream.current)) if parser else None
        return {"ok": False, "source": src, "error": {"message": err.message, "line": err.lineno, "at": u16(at[0]) if at else None}}
    except RecursionError:
        return {"ok": False, "source": src, "error": {"message": "too deeply nested", "line": None, "at": None}}
    except ValueError as err:
        # (rc13, an audit: M08) a number of more digits than Python reads
        return {"ok": False, "source": src, "error": {"message": str(err), "line": None, "at": None}}
    try:
        tree = _tree(root, spans, u16)
    except OverflowError:
        return {"ok": False, "source": src, "error": {"message": f"more than {MAX_NODES} parts", "line": None, "at": None}}
    except RecursionError:
        return {"ok": False, "source": src, "error": {"message": "too deeply nested", "line": None, "at": None}}
    return {"ok": True, "source": src, "tree": tree, "spans": parser is not None, "tags": [[u16(t[0]), u16(t[1]), t[2]] for t in tags if t[1] is not None] if parser else []}


def _kind_names(env: TemplateEnvironment, limited: TemplateEnvironment, kind: str) -> dict[str, dict[str, bool]]:
    have, small = getattr(env, kind), getattr(limited, kind)
    out = {}
    for name in sorted(have):
        stub = small.get(name)
        out[name] = {"limited": stub is not None and getattr(stub, "__name__", "") != "unsupported"}
    return out


def environment(hass: HomeAssistant, env: TemplateEnvironment, limited: TemplateEnvironment) -> dict[str, Any]:
    """Every global, filter and test this Home Assistant's templates have, and which a limited template may use."""
    from homeassistant.const import __version__  # noqa: PLC0415

    return {
        "version": __version__,
        "globals": _kind_names(env, limited, "globals"),
        "filters": _kind_names(env, limited, "filters"),
        "tests": _kind_names(env, limited, "tests"),
    }


def environments(hass: HomeAssistant, cache: dict[str, TemplateEnvironment]) -> tuple[TemplateEnvironment, TemplateEnvironment]:
    """Home Assistant's own template environments, normal and limited, made once."""
    if "env" not in cache:
        cache["env"] = TemplateEnvironment(hass)
        cache["limited"] = TemplateEnvironment(hass, limited=True)
    return cache["env"], cache["limited"]
