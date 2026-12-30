"""The board's own data, changed in one place (0.39.0b9): saved checks, a function's rules, layouts, the functions list.

Whoever changes any of it asks here: a board (`functions_board/change`), the engine (a version made active, a snapshot put
back, two functions merged). A change is a list of parts, each naming one thing and what it was read as:

- `check`: {label, id, on, to, at?} one saved check, or the function's rules (id `fn-rules`): on: the mark it was read with
  (None: it wasn't there); to: what it becomes (None: it goes); at: its place in the list
- `move`: {label, id, on, into, as?, name?, at?} a check to another function: the row as it is stored, with what a board
  that asks can't read of it. Only its id and its name may change
- `layout`: {label, on, to} a function's layout: on: the revision it was read at, or the mark of what it held (None: it had none,
  or one nobody made anything of); or {label, set}:
  only some places in it, each {at: [key, key ...], on: the mark of what is there, to: what comes there (left out: it goes)}
- `function`: {label, to: "in" | "out", at?, bare?} one function on the list, or off it. bare: with all that is kept with it; checks
  or a layout this change doesn't name are something it wasn't read with
- `functions`: {to, on?} the list in another order (on: the list's revision)
- `checks`: {label, to, on?} all of one function's (the engine's: a version, a snapshot; and a board from before 0.39.0b9)

All of it happens or none of it: the parts are carried out on a copy, that is judged, and only then is it the board's. The
answers:

- {done: True, ...}: with what each function's checks are now (and a layout changed in places), their marks, the new
  revisions, and `undo`: the parts that take it back, each with the mark this change left (so an Undo is a change like any other, and is told when something else
  changed since) and with `back`, the part it takes back: a part that finds all as it asks already is still taken back
- {done: False, changed: [{op, label, id, now, mark}]}: something isn't as it was read; what is there now. (What is asked for is
  there already: nothing to do, whatever it was read as. So a change whose answer was lost can be asked for again)
- {done: False, over: [{what, label, n, most}]}: more than there can be, in numbers
- {done: False, bad: [{op, why}]}: a part that can't be read

Nothing else in the integration changes this data (a static rule), but for reading it at the start.
"""

from __future__ import annotations

import math
import re
from typing import TYPE_CHECKING, Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .checks import RULES_ID, check_problem
from .const import (
    CHECK_PARTS_MAX,
    LAYOUT_PARTS_MAX,
    MAX_CHECKS_BYTES,
    MAX_CHECKS_FN_BYTES,
    MAX_CHECKS_PER_FN,
    MAX_DATA_BYTES,
    MAX_LABEL_LEN,
    MAX_LAYOUT_BYTES,
    PAUSE_KEYS,
)
from .prints import mark
from .storage import WriteFailed

if TYPE_CHECKING:
    from . import BoardData

ITEM_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
# what a layout holds that says nothing of what a person made of it: where they were looking, and that its label was gone a
# moment (left out of its mark)
_ASIDE = ("view", "gone", "goneFn")
NOTHING: Any = object()


def json_len(obj: Any) -> int | None:
    """Serialized UTF-8 byte length, or None when unserialisable (e.g. >128-deep nesting)."""
    try:
        return len(json_bytes(obj))
    except (TypeError, ValueError, RecursionError):
        return None


def layout_mark(layout: Any) -> str:
    """The mark of a layout, by what a person made of it."""
    return mark({k: v for k, v in layout.items() if k not in _ASIDE} if isinstance(layout, dict) else layout)


def blank(layout: Any) -> bool:
    """A layout nobody made anything of: a board gives a function one the first time it is opened, so it counts as none."""
    return not isinstance(layout, dict) or not any(v for k, v in layout.items() if k not in _ASIDE and (k, v) != ("dir", "right"))


def differ(was: dict[str, Any], now: dict[str, Any], at: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    """What takes a layout from `now` to `was`, place by place (a `layout` part's `set`): so taking a change back asks only
    whether what it changed is still so, not whether a box was moved since. Where someone was looking is left out."""
    out: list[dict[str, Any]] = []
    for k in dict.fromkeys([*was, *now]):
        if not at and k in _ASIDE:
            continue
        a, b = was.get(k, NOTHING), now.get(k, NOTHING)
        if isinstance(a, dict) and isinstance(b, dict):
            out += differ(a, b, (*at, k))
        elif a is NOTHING or b is NOTHING or a != b:
            out.append({"at": [*at, k], "on": None if b is NOTHING else mark(b), **({} if a is NOTHING else {"to": a})})
    return out


def no_pause(layout: Any) -> Any:
    """(rc11) A layout without the pause older boards kept in it (pause.py keeps it now)."""
    return {k: v for k, v in layout.items() if k not in PAUSE_KEYS} if isinstance(layout, dict) else layout


def layout_problem(layout: dict[str, Any]) -> str | None:
    """Why a layout can't be stored, or None. Positions must be numbers, ids short and plain."""
    if json_len(layout) is None:
        return "unserialisable layout"
    nodes = layout.get("nodes", {})
    if not isinstance(nodes, dict):
        return "nodes must be an object"
    for key, pos in nodes.items():
        if not isinstance(key, str) or len(key) > 300 or not isinstance(pos, dict):
            return "bad node"
        for axis in ("x", "y"):
            val = pos.get(axis)
            if isinstance(val, bool) or not isinstance(val, int | float) or not math.isfinite(val):
                return f"node position {axis} must be a number"
    # frames, notes, and the test buttons and monitor boxes of v0.5 (tools)
    for kind in ("frames", "notes", "tools"):
        items = layout.get(kind, [])
        if not isinstance(items, list):
            return f"{kind} must be a list"
        for item in items:
            iid = item.get("id") if isinstance(item, dict) else None
            if not isinstance(iid, str) or not ITEM_ID.match(iid):
                return f"bad {kind[:-1]} id"
    return None


def _count(layout: Any, path: str) -> int:
    v = layout
    for k in path.split("."):
        v = v.get(k) if isinstance(v, dict) else None
    return len(v) if isinstance(v, list) else 0


class _Draft:
    """The board's data as a change would leave it: copied where it is touched, so nothing is the board's until all of it is."""

    def __init__(self, board: BoardData, force: bool, strict: bool) -> None:
        lays = board.data.get("layouts")
        self.board = board
        self.force = force
        self.strict = strict
        self.fns0 = [f for f in (board.data.get("functions") or []) if isinstance(f, str)]
        self.lays0: dict[str, Any] = lays if isinstance(lays, dict) else {}
        self.chk0: dict[str, list[dict[str, Any]]] = board.checks.by_label if board.checks is not None else {}
        self.fns = list(self.fns0)
        self.lays = dict(self.lays0)
        self.chk: dict[str, list[dict[str, Any]]] = {}
        # rows this change writes: held to what a check may be (what was kept before is left as it was read)
        self.wrote: list[tuple[str, dict[str, Any]]] = []
        self.changed: list[dict[str, Any]] = []
        self.bad: list[dict[str, Any]] = []
        self.undo: list[dict[str, Any]] = []
        # the layouts this change is about, and those changed in some places: whoever asked doesn't know the rest of them
        self.laid: set[str] = set()
        self.placed: set[str] = set()
        # whether it is about the list of functions: what the list is now is answered then, changed by this or not (0.39.0b10: a function
        # taken off that another board had taken off already was answered without it, and the board that asked had an error it met again
        # at every try)
        self.listed = False
        # the functions that go with all that is kept with them: (the part's number, the label)
        self.bare: list[tuple[int, str]] = []

    def rows(self, label: str) -> list[dict[str, Any]]:
        """A function's checks as the change has them so far."""
        if label not in self.chk:
            self.chk[label] = list(self.chk0.get(label, []))
        return self.chk[label]

    def at(self, label: str, cid: str) -> int:
        """Where a check is in its function's list, or -1."""
        return next((i for i, r in enumerate(self.rows(label)) if r["id"] == cid), -1)

    def back(self, undo: dict[str, Any], part: dict[str, Any]) -> None:
        """A part that takes back what was just done, and with it (`back`) the part that does it again. (0.39.0b16: a part that finds all as
        it asks does nothing, so its answer had nothing that takes it back. A check deleted, taken back, deleted by a phone, then Redo
        and Undo: that Undo did nothing, and said it had. What stands as a step leaves it can be taken back, whoever left it so.)
        A layout named by a revision, or by nothing, comes without: once it was taken back it is at another."""
        loose = part["op"] == "layout" and part.get("on", NOTHING) is not None and not isinstance(part.get("on"), str)
        self.undo.append(undo if loose else {**undo, "back": {k: v for k, v in part.items() if k != "back"}})

    def stood(self, p: dict[str, Any]) -> None:
        """A part that found all as it asks: what takes it back is what it came with."""
        if isinstance(p.get("back"), dict):
            self.back(p["back"], p)

    # ---- one part each. i: its number in the change, for the answer

    def check(self, i: int, p: dict[str, Any]) -> None:
        """One saved check (or the function's rules) made, changed or taken out."""
        label, cid, to = p.get("label"), p.get("id"), p.get("to")
        if to is not None and (why := check_problem(to, self.strict)):
            self.bad.append({"op": i, "why": why})
            return
        if to is not None and to["id"] != cid:
            self.bad.append({"op": i, "why": "the check has another id"})
            return
        rows, k = self.rows(label), self.at(label, cid)
        now = rows[k] if k >= 0 else None
        if now == to:
            self.stood(p)
            return
        if not self.force and p.get("on", None) != (mark(now) if now is not None else None):
            self.changed.append({"op": i, "label": label, "id": cid, "now": now, "mark": mark(now) if now is not None else None})
            return
        if to is None:
            rows.pop(k)
        elif now is None:
            rows.insert(p["at"] if isinstance(p.get("at"), int) and 0 <= p["at"] <= len(rows) else len(rows), dict(to))
        else:
            rows[k] = dict(to)
        if to is not None:
            self.wrote.append((label, to))
        self.back(
            {"op": "check", "label": label, "id": cid, "on": mark(to) if to is not None else None, "to": now, **({"at": k} if to is None else {})},
            {"op": "check", "label": label, "id": cid, "on": mark(now) if now is not None else None, "to": to, **({"at": p["at"]} if "at" in p else {})},
        )

    def move(self, i: int, p: dict[str, Any]) -> None:
        """A check to another function: its row as it is stored, its id and its name aside."""
        label, cid, into = p.get("label"), p.get("id"), p.get("into")
        new, name = p.get("as", cid), p.get("name")
        if not isinstance(into, str) or not into or len(into) > MAX_LABEL_LEN or not isinstance(new, str) or not ITEM_ID.match(new) or (name is not None and (not isinstance(name, str) or not name or len(name) > 160)):
            self.bad.append({"op": i, "why": "nowhere to move it to"})
            return
        rows, k = self.rows(label), self.at(label, cid)
        now = rows[k] if k >= 0 else None
        if now is None or (not self.force and p.get("on") != mark(now)):
            if now is not None or not self.force:
                self.changed.append({"op": i, "label": label, "id": cid, "now": now, "mark": mark(now) if now is not None else None})
            return
        there, j = self.rows(into), self.at(into, new)
        if j >= 0:
            self.changed.append({"op": i, "label": into, "id": new, "now": there[j], "mark": mark(there[j])})
            return
        row = {**now, "id": new, **({"name": name} if name is not None else {})}
        rows.pop(k)
        there.insert(p["at"] if isinstance(p.get("at"), int) and 0 <= p["at"] <= len(there) else len(there), row)
        self.undo.append({"op": "move", "label": into, "id": new, "on": mark(row), "into": label, "as": cid, "at": k, **({"name": now.get("name")} if row.get("name") != now.get("name") else {})})

    def checks(self, i: int, p: dict[str, Any]) -> None:
        """All of one function's checks (the engine's, and a board's from before 0.39.0b9)."""
        label, to, rev = p.get("label"), p.get("to"), p.get("on")
        if not isinstance(to, list):
            self.bad.append({"op": i, "why": "the checks must be a list"})
            return
        seen: set[str] = set()
        for row in to:
            why = check_problem(row, self.strict) or ("two checks with one id" if row["id"] in seen else None)
            if why:
                self.bad.append({"op": i, "why": why})
                return
            seen.add(row["id"])
        ch = self.board.checks
        if rev is not None and not self.force and ch is not None and rev != ch.rev(label):
            self.changed.append({"op": i, "label": label, "rev": ch.rev(label)})
            return
        was = self.rows(label)
        self.chk[label] = [dict(r) for r in to]
        old = {r["id"]: r for r in was}
        self.wrote += [(label, r) for r in to if old.get(r["id"]) != r]
        self.undo.append({"op": "checks", "label": label, "to": was})

    def _places(self, i: int, p: dict[str, Any]) -> None:
        """Some places in a layout, each by what was there."""
        label, now = p["label"], self.lays.get(p["label"])
        lay = dict(now) if isinstance(now, dict) else {"nodes": {}, "frames": [], "notes": []}
        for x in p["set"] if isinstance(p["set"], list) else [None]:
            keys = x.get("at") if isinstance(x, dict) else None
            if not isinstance(keys, list) or not keys or len(keys) > 8 or not all(isinstance(k, str) for k in keys):
                self.bad.append({"op": i, "why": "no place in the layout named"})
                return
            # (copied along the way: what is there now is somebody's until all of this is done)
            here = lay
            for k in keys[:-1]:
                below = here.get(k)
                here[k] = dict(below) if isinstance(below, dict) else {}
                here = here[k]
            was = here.get(keys[-1], NOTHING)
            if not self.force and x.get("on") != (None if was is NOTHING else mark(was)):
                self.changed.append({"op": i, "label": label, "layout": True, "at": keys, "now": now, "rev": self.board.revs.get(label, 0)})
                return
            if "to" in x:
                here[keys[-1]] = x["to"]
            else:
                here.pop(keys[-1], None)
        if why := layout_problem(lay):
            self.bad.append({"op": i, "why": why})
            return
        self.lays[label] = lay
        self.placed.add(label)
        self.laid.add(label)
        self.undo.append({"op": "layout", "label": label, "set": differ(now if isinstance(now, dict) else {}, lay)})

    def layout(self, i: int, p: dict[str, Any]) -> None:
        """A function's layout, by the revision it was read at (a number) or the mark of what it held; or places in it (set)."""
        if "set" in p:
            self._places(i, p)
            return
        label, to, on = p.get("label"), p.get("to"), p.get("on", NOTHING)
        if to is not None and not isinstance(to, dict):
            self.bad.append({"op": i, "why": "a layout must be an object"})
            return
        if to is not None and (why := layout_problem(to)):
            self.bad.append({"op": i, "why": why})
            return
        now, rev = self.lays.get(label), self.board.revs.get(label, 0)
        self.laid.add(label)
        if now == to:
            self.stood(p)
            return
        fits = on is NOTHING or (on is None and blank(now)) or (isinstance(on, int) and not isinstance(on, bool) and on == rev) or (isinstance(on, str) and now is not None and on == layout_mark(now))
        if not fits and not self.force:
            self.changed.append({"op": i, "label": label, "layout": True, "now": now, "rev": rev})
            return
        if to is None:
            self.lays.pop(label, None)
        else:
            self.lays[label] = no_pause(to)
        lay = self.lays.get(label)
        # (one that stays is taken back place by place; one made, or taken off, whole)
        if isinstance(lay, dict) and (isinstance(now, dict) or p.get("into")):
            self.undo.append({"op": "layout", "label": label, "set": differ(now if isinstance(now, dict) else {}, lay)})
        else:
            self.back({"op": "layout", "label": label, "on": layout_mark(lay) if lay is not None else None, "to": now}, p)

    def function(self, i: int, p: dict[str, Any]) -> None:
        """One function on the list, or off it."""
        label, to, at = p.get("label"), p.get("to"), p.get("at")
        if to not in ("in", "out"):
            self.bad.append({"op": i, "why": "a function is put in the list or taken out of it"})
            return
        self.listed = True
        k, bare = self.fns.index(label) if label in self.fns else -1, {"bare": True} if p.get("bare") else {}
        if bare and to == "out":
            self.bare.append((i, label))
        if (to == "in") == (k >= 0):
            self.stood(p)
            return
        if to == "out":
            self.fns.pop(k)
            self.back({"op": "function", "label": label, "to": "in", "at": k, **bare}, p)
        else:
            self.fns.insert(at if isinstance(at, int) and not isinstance(at, bool) and 0 <= at <= len(self.fns) else len(self.fns), label)
            self.back({"op": "function", "label": label, "to": "out", **bare}, p)

    def left(self) -> None:
        """What is still kept with a function that goes with all of it: something saved since it was read. (force: it goes too)"""
        for i, label in self.bare:
            for r in list(self.rows(label)):
                self.check(i, {"op": "check", "label": label, "id": r["id"], "to": None})
            if label in self.lays:
                self.layout(i, {"op": "layout", "label": label, "on": None, "to": None})
                self.placed.add(label)

    def functions(self, i: int, p: dict[str, Any]) -> None:
        """The whole list."""
        to, on = p.get("to"), p.get("on")
        if not isinstance(to, list) or not all(isinstance(x, str) and 0 < len(x) <= MAX_LABEL_LEN for x in to):
            self.bad.append({"op": i, "why": "the functions must be a list of labels"})
            return
        self.listed = True
        if on is not None and not self.force and on != self.board.fn_rev:
            self.changed.append({"op": i, "functions": list(self.fns0), "rev": self.board.fn_rev})
            return
        self.undo.append({"op": "functions", "to": list(self.fns)})
        self.fns = list(dict.fromkeys(to))

    # ---- all of it, judged

    def over(self) -> list[dict[str, Any]]:
        """What is more than there can be. Only what this change makes more: something kept from before that is too much
        already never stands in the way of taking some of it out."""
        out: list[dict[str, Any]] = []
        for label, row in self.wrote:
            for part, most in CHECK_PARTS_MAX.items():
                n = len(row[part]) if isinstance(row.get(part), list | dict) else 0
                if n > most:
                    out.append({"what": "rules" if row["id"] == RULES_ID else part, "label": label, "id": row["id"], "n": n, "most": most})
        for label, rows in self.chk.items():
            was = self.chk0.get(label, [])
            n, n0 = (sum(r["id"] != RULES_ID for r in x) for x in (rows, was))
            if n > MAX_CHECKS_PER_FN and n > n0:
                out.append({"what": "checks", "label": label, "n": n, "most": MAX_CHECKS_PER_FN})
            size = json_len(rows)
            if size is None:
                self.bad.append({"op": 0, "why": "the checks can't be stored as they are"})
            elif size > MAX_CHECKS_FN_BYTES and size > (json_len(was) or 0):
                out.append({"what": "checks_bytes", "label": label, "n": size, "most": MAX_CHECKS_FN_BYTES})
        if self.chk and not out and not self.bad:
            total, total0 = (sum(json_len(v) or 0 for v in x.values()) for x in ({**self.chk0, **self.chk}, self.chk0))
            if total > MAX_CHECKS_BYTES and total > total0:
                out.append({"what": "all_checks_bytes", "n": total, "most": MAX_CHECKS_BYTES})
        for label, lay in self.lays.items():
            was_l = self.lays0.get(label)
            if lay is was_l:
                continue
            size = json_len(lay) or 0
            if size > MAX_LAYOUT_BYTES and size > (json_len(was_l) or 0):
                out.append({"what": "layout_bytes", "label": label, "n": size, "most": MAX_LAYOUT_BYTES})
            for path, most in LAYOUT_PARTS_MAX.items():
                n = _count(lay, path)
                if n > most and n > _count(was_l, path):
                    out.append({"what": path, "label": label, "n": n, "most": most})
        if (self.lays != self.lays0 or self.fns != self.fns0) and not out:
            size = json_len({**self.board.data, "functions": self.fns, "layouts": self.lays})
            if size is None:
                self.bad.append({"op": 0, "why": "the board's data can't be stored as it is"})
            elif size > MAX_DATA_BYTES and size > (json_len(self.board.data) or 0):
                out.append({"what": "data_bytes", "n": size, "most": MAX_DATA_BYTES})
        return out


OPS = ("check", "move", "layout", "function", "functions", "checks")


def change(hass: HomeAssistant, board: BoardData, parts: list[dict[str, Any]], *, client: str = "", dry: bool = False, force: bool = False, strict: bool = True) -> dict[str, Any]:
    """Carry a change out: all of it, or none of it with why not. Nothing is awaited, so no other change comes between what
    is looked at and what is written.

    dry: only say how it would go. force: over whatever is there now (Undo anyway). strict: a check written is held to what
    a check is; what a version or a snapshot kept is taken as it was kept."""
    d = _Draft(board, force, strict)
    for i, p in enumerate(parts):
        op = p.get("op") if isinstance(p, dict) else None
        if op not in OPS or (op in ("check", "move", "checks") and board.checks is None):
            d.bad.append({"op": i, "why": "no such change"})
        elif op != "functions" and (not isinstance(p.get("label"), str) or not p["label"] or len(p["label"]) > MAX_LABEL_LEN):
            d.bad.append({"op": i, "why": "no function named"})
        elif op in ("check", "move") and (not isinstance(p.get("id"), str) or not ITEM_ID.match(p["id"])):
            d.bad.append({"op": i, "why": "no check named"})
        else:
            getattr(d, op)(i, p)
    if not d.bad:
        d.left()
    over = [] if d.bad or d.changed else d.over()
    if d.bad:
        return {"done": False, "bad": d.bad}
    if d.changed:
        return {"done": False, "changed": d.changed}
    if over:
        return {"done": False, "over": over}
    out: dict[str, Any] = {"done": True, "undo": d.undo[::-1]}
    if dry:
        return {**out, "dry": True}
    return {**out, **_commit(hass, board, d, client)}


def _commit(hass: HomeAssistant, board: BoardData, d: _Draft, client: str) -> dict[str, Any]:
    """What a change left, made the board's: saved, every revision it touches moved on, and open boards told."""
    out: dict[str, Any] = {}
    told: list[dict[str, Any]] = []
    fns, lays = d.fns != d.fns0, sorted(lab for lab in {*d.lays, *d.lays0} if d.lays.get(lab) != d.lays0.get(lab))
    if fns or lays:
        board.data = {**board.data, "functions": d.fns, "layouts": d.lays}
        if fns:
            board.fn_rev += 1
            told.append({"what": "functions"})
        # (a layout that is gone keeps its count: begun again at 0, an old board's count would pass for current)
        board.revs = {**board.revs, **{lab: board.revs.get(lab, 0) + 1 for lab in lays}}
        told += [{"what": "layout", "label": lab, "rev": board.revs[lab]} for lab in lays]
        board.save()
    if d.listed:
        out |= {"functions": list(d.fns), "fn_rev": board.fn_rev}
    if d.laid:
        out["revs"] = {lab: board.revs.get(lab, 0) for lab in sorted(d.laid)}
    if d.placed:
        out["layouts"] = {lab: d.lays.get(lab) for lab in sorted(d.placed)}
    ch = board.checks
    if d.chk and ch is not None:
        moved = ch.put(d.chk)
        told += [{"what": "checks", "label": lab} for lab in moved]
        out |= {"checks": {lab: ch.get(lab) for lab in d.chk}, "marks": {lab: ch.marks(lab) for lab in d.chk}, "check_revs": {lab: ch.rev(lab) for lab in d.chk}}
    for t in told:
        board.notify(hass, {**t, "client": client})
    return out


def why_not(res: dict[str, Any]) -> str:
    """Why a change wasn't made, in a few words."""
    if over := res.get("over"):
        return "; ".join(f"{o['what']}: {o['n']} of at most {o['most']}" for o in over)
    return res["bad"][0]["why"] if res.get("bad") else "it changed meanwhile"


async def change_now(hass: HomeAssistant, board: BoardData, parts: list[dict[str, Any]], *, client: str = "", force: bool = False, strict: bool = True) -> dict[str, Any]:
    """The same, on the disk before it is called done: for a change after which something can't be had back (the label of a
    function merged away). Not written, it is taken back, and WriteFailed is raised."""
    res = change(hass, board, parts, client=client, force=force, strict=strict)
    if not res["done"]:
        return res
    try:
        # (the checks first: stopped between the two, every check is in one place or the other)
        if "checks" in res and board.checks is not None:
            await board.checks.save_now()
        if "revs" in res or "functions" in res:
            await board.store.save_now(board.stored())
    except WriteFailed:
        # (what someone changed on top of it meanwhile stays as they left it)
        change(hass, board, res["undo"], client="", strict=False)
        raise
    return res


def fill(hass: HomeAssistant, board: BoardData, data: dict[str, Any], *, client: str = "") -> None:
    """The whole of it at once, for a store that has none yet (a board from before the integration kept its data).

    (0.37.1, N42) Everything this replaces counts as saved again: every layout there was or is, and the functions list."""
    layouts = data.get("layouts") if isinstance(data.get("layouts"), dict) else {}
    board.data = {**data, "layouts": {label: no_pause(lay) for label, lay in layouts.items()}} if "layouts" in data else data
    board.revs = {label: board.revs.get(label, 0) + 1 for label in {*board.revs, *layouts}}
    board.fn_rev += 1
    board.save()
    board.notify(hass, {"what": "all", "client": client})

