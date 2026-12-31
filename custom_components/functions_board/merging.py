"""Functions merged into one of them, asked of the engine (0.39.0b9; Sort into functions).

One stays; every piece of the others gets its label in place of theirs, what the board keeps of them comes along, and their
labels are deleted. Until 0.39.0b9 the page did it, from what it had read: a read that failed counted as nothing there, whole
lists were written that the integration then refused, and Undo put whole lists back over what was changed since. Here nothing
has to be read across: what is paused, parked and saved is this side's own.

- **plan**: what comes with each (saved checks, rules, pinned values, what was dismissed, what a recipe was made from), what
  can't, what doesn't fit (in numbers), and what stands in the way. A person reviews it, and hands its `sig` back
- **carried out** as one piece of work, covered by a snapshot, planned again first: the label on every piece, then the board's own
  data as one change (boarddata.py, on the disk), and only then the labels deleted, a copy of each kept. Stopped anywhere, it is
  taken back; and until the last step each piece has both labels, and every check is in one function or the other
- **taken back**, and made again, by what it left: looked at first, so what was changed since is told

Part of `Switch` (switching.py). What each did is kept in memory for its Undo, as Pause's is."""

from __future__ import annotations

import uuid
from typing import Any

from homeassistant.core import Context
from homeassistant.helpers import area_registry as ar, entity_registry as er, label_registry as lr

from .boarddata import blank, change, change_now, layout_mark, why_not
from .checks import RULES_ID
from .devices import all_devices
from .gateway import Refused
from .prints import canon, mark
from .storage import WriteFailed

_GONE: Any = object()
MERGES_KEPT = 20
NAME_MAX = 160
ID_MAX = 64
GROUP_NAME_MAX = 60


def _fitted(want: str, tail: str, most: int) -> str:
    """A name with something after it, the name cut where the two are longer than there can be."""
    return want[: most - len(tail)].rstrip() + tail


def free_id(want: str, taken: set[str]) -> str:
    """An id nobody has there yet: the same with a number after it."""
    out, n = want, 2
    while out in taken:
        out = _fitted(want, f"-{n}", ID_MAX)
        n += 1
    taken.add(out)
    return out


def free_name(want: str, taken: set[str], of: str) -> str:
    """A check's name nobody has there yet: the same, saying whose it was."""
    out, n = want, 1
    while out.lower() in taken:
        out = _fitted(want, f" ({of})" if n == 1 else f" ({of} {n})", NAME_MAX)
        n += 1
    taken.add(out.lower())
    return out


def _list(v: Any, key: str) -> list[Any]:
    got = v.get(key) if isinstance(v, dict) else None
    return got if isinstance(got, list) else []


def merge_pins(mine: list[dict[str, Any]], theirs: list[dict[str, Any]], group: str, fresh: Any) -> tuple[list[dict[str, Any]], int]:
    """Pinned values brought in, under a group of their own: (all of them, how many came). One that is pinned here already stays
    as it is. Values moved together (a link) stay so: their link gets an id of its own here, and one of them that is pinned here
    already takes it, or gives the others its own."""
    def key(p: dict[str, Any]) -> tuple[Any, Any]:
        return p.get("k"), p.get("sig")

    out = [dict(p) for p in mine]
    here = {key(p): p for p in out}
    links: dict[Any, str] = {}
    for p in theirs:
        if p.get("link") and p["link"] not in links:
            both = [here[key(q)] for q in theirs if q.get("link") == p["link"] and key(q) in here]
            links[p["link"]] = next((q["link"] for q in both if q.get("link")), None) or fresh()
            for q in both:
                q.setdefault("link", links[p["link"]])
    came = 0
    for p in theirs:
        if key(p) in here:
            continue
        q = {**{k: v for k, v in p.items() if k not in ("g", "link")}, "g": group, **({"link": links[p["link"]]} if p.get("link") else {})}
        here[key(q)] = q
        out.append(q)
        came += 1
    return out, came


class Merging:
    """Functions merged into one."""

    # op id → what it did
    _merges: dict[str, dict[str, Any]]

    # ---------- what it would come to

    def _merge_data(self, into: str, others: list[str]) -> dict[str, Any]:
        """What the board keeps of these functions, merged: the parts of one change, what comes with each, and what can't."""
        board = self._board()
        lays = board.data.get("layouts") if isinstance(board.data.get("layouts"), dict) else {}
        ch = board.checks
        rows = {lab: ch.get(lab) if ch is not None else [] for lab in (into, *others)}
        marks = {lab: ch.marks(lab) if ch is not None else {} for lab in (into, *others)}
        was = lays.get(into)
        lay: dict[str, Any] = dict(was) if isinstance(was, dict) else {"nodes": {}, "frames": [], "notes": []}
        ids = {r["id"] for r in rows[into]}
        names = {str(r.get("name") or "").lower() for r in rows[into] if r["id"] != RULES_ID}
        mine = next((r for r in rows[into] if r["id"] == RULES_ID), None)
        rules = dict(mine) if mine else None
        said = {canon(x) for x in _list(rules, "expect")}
        pins = [p for p in _list(lay, "pins") if isinstance(p, dict)]
        panel = dict(lay["panel"]) if isinstance(lay.get("panel"), dict) else {}
        groups = list(_list(panel, "groups"))
        dismissed = [d for d in _list(lay, "dismissed") if isinstance(d, dict)]
        gone = {d.get("k") for d in dismissed}
        builders = dict(lay["builders"]) if isinstance(lay.get("builders"), dict) else {}
        parts: list[dict[str, Any]] = []
        each: list[dict[str, Any]] = []
        for lab in others:
            name, theirs = self.reader.name_of_label(lab), lays.get(lab) if isinstance(lays.get(lab), dict) else {}
            came = {"checks": 0, "rules": 0, "pins": 0, "dismissed": 0, "recipes": 0}
            for r in rows[lab]:
                if r["id"] != RULES_ID:
                    parts.append({"op": "move", "label": lab, "id": r["id"], "on": marks[lab][r["id"]], "into": into, "as": free_id(r["id"], ids), "name": free_name(str(r.get("name") or "")[:NAME_MAX] or "Check", names, name)})
                    came["checks"] += 1
                    continue
                new = [x for x in _list(r, "expect") if canon(x) not in said]
                said |= {canon(x) for x in new}
                came["rules"] = len(new)
                if new:
                    rules = {**(rules or r), "expect": [*_list(rules, "expect"), *new]}
                    # (rules read cut short somewhere are never called all of them)
                    if cut := sorted({*_list(rules, "cut"), *_list(r, "cut")}):
                        rules["cut"] = cut
                parts.append({"op": "check", "label": lab, "id": RULES_ID, "on": marks[lab][RULES_ID], "to": None})
            gid = "from-" + uuid.uuid4().hex[:12]
            pins, came["pins"] = merge_pins(pins, [p for p in _list(theirs, "pins") if isinstance(p, dict)], gid, lambda: uuid.uuid4().hex[:12])
            if came["pins"]:
                groups.append({"id": gid, "name": name[:GROUP_NAME_MAX]})
            for d in _list(theirs, "dismissed"):
                if isinstance(d, dict) and d.get("k") not in gone:
                    gone.add(d.get("k"))
                    dismissed.append(d)
                    came["dismissed"] += 1
            for eid, spec in (theirs.get("builders") if isinstance(theirs.get("builders"), dict) else {}).items():
                if eid not in builders:
                    builders[eid] = spec
                    came["recipes"] += 1
            left = {
                "frames": len(_list(theirs, "frames")),
                "notes": sum(1 for n in _list(theirs, "notes") if isinstance(n, dict) and str(n.get("text") or "").strip()),
                "presets": len(_list(theirs.get("panel"), "presets")),
                "buttons": len(_list(theirs, "tools")),
                "versions": sum(1 for v in self.versions.list(lab) if not v.get("auto")),
            }
            each.append({"label": lab, "name": name, "came": came, "left": left})
            if lab in lays:
                parts.append({"op": "layout", "label": lab, "on": layout_mark(lays[lab]), "to": None})
            parts.append({"op": "function", "label": lab, "to": "out", "bare": True})
        if rules is not None and rules != mine:
            parts.append({"op": "check", "label": into, "id": RULES_ID, "on": mark(mine) if mine else None, "to": rules})
        for k, v in (("pins", pins), ("dismissed", dismissed), ("builders", builders)):
            if v:
                lay[k] = v
        if groups:
            lay["panel"] = {**panel, "groups": groups}
        if lay != was and not blank(lay):
            # (into: taken back place by place too where the one that stays had no layout yet: the board gives its boxes one)
            parts.append({"op": "layout", "label": into, "on": layout_mark(was) if isinstance(was, dict) else None, "to": lay, "into": True})
        return {"parts": parts, "each": each}

    def _pieces(self, label: str) -> list[tuple[str, str]]:
        """Every piece of a function, by who it is: ("entity", its registry id) and ("device", its id)."""
        reg = er.async_get(self.hass)
        return [("device", k[7:]) if k.startswith("device:") else ("entity", e.id) for k in self.reader.members(label) if k.startswith("device:") or (e := reg.async_get(k)) is not None]

    async def merge_plan(self, into: str, others: list[str]) -> dict[str, Any]:
        """What merging `others` into `into` comes to, with nothing changed. → {into, from: [{label, name, pieces, came, left,
        used, paused, parked, named}], over, unread, can, sig}. can: nothing stands in the way."""
        self.gw.ready()
        labels, fns = lr.async_get(self.hass), set(self.reader.functions())
        others = [x for x in dict.fromkeys(others) if x != into]
        if not others or any(x not in fns or labels.async_get_label(x) is None for x in (into, *others)):
            raise Refused("not_found", "One of them isn't a function any more: look again")
        data = self._merge_data(into, others)
        parked: dict[str, list[str]] = {}
        for p in await self.parked():
            parked.setdefault(p["label"], []).append(p["name"])
        uses = await self.reader.uses()
        reg = er.async_get(self.hass)
        pieces = {lab: self._pieces(lab) for lab in (into, *others)}
        for x in data["each"]:
            lab = x["label"]
            x["pieces"] = len(pieces[lab])
            x["paused"] = bool(self.pauses.holds(lab))
            x["parked"] = sorted(parked.get(lab, []))
            # what names the label itself (an action on everything with it): it would name nothing any more
            x["named"] = sorted({self.reader.name_of(u["who"]) for k in self.reader.members(lab) if not k.startswith("device:") for u in uses.of(k) if f"label:{lab}" in u["via"]})
            # what uses the entities Home Assistant has for the function itself (its Status, its Version): they go with it
            own = [e.entity_id for e in reg.entities.values() if e.platform == "functions_board" and str(e.unique_id).startswith(f"fn_{lab}_")]
            x["used"] = sorted({self.reader.name_of(u["who"]) if not u["who"].startswith("nr:") else u["who"][3:] for k in own for u in uses.of(k, own)})
        dry = change(self.hass, self._board(), data["parts"], dry=True, strict=False)
        out = {
            "into": {"label": into, "name": self.reader.name_of_label(into), "pieces": len(pieces[into])},
            "from": data["each"],
            "over": dry.get("over", []),
            "bad": dry.get("bad", []),
            "unread": [] if uses.complete else sorted({self.reader.name_of(x) if "." in x else x for x in uses.unread}),
        }
        out["can"] = not out["over"] and not out["bad"] and not any(x["paused"] or x["parked"] or x["named"] for x in out["from"])
        # (what was reviewed: the plan, who is in each, and everything the change was made from)
        out["sig"] = mark([out, {k: sorted(v) for k, v in pieces.items()}, [{k: v for k, v in p.items() if k != "to" or v is None} for p in data["parts"] if p["op"] != "move"], [[p["label"], p["id"], p["on"]] for p in data["parts"] if p["op"] == "move"]])
        return out

    # ---------- carried out

    async def merge(self, into: str, others: list[str], sig: str, *, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Merge them, as reviewed. → {op, pieces, plan} or, when anything is another since, {replanned: the plan now}."""
        async def work() -> dict[str, Any]:
            async with self.gw.lock(), self.gw.batch("functions.merge"):
                plan = await self.merge_plan(into, others)
                if plan["sig"] != sig:
                    return {"replanned": plan}
                if not plan["can"]:
                    raise Refused("blocked", "These can't be merged as they are")
                labels = lr.async_get(self.hass)
                m: dict[str, Any] = {
                    "id": uuid.uuid4().hex[:12], "into": into, "undone": True, "names": [x["name"] for x in plan["from"]], "added": [],
                    "from": [{"label": x["label"], "fields": {k: getattr(labels.async_get_label(x["label"]), k) for k in ("name", "icon", "color", "description")}} for x in plan["from"]],
                    "parts": self._merge_data(into, [x["label"] for x in plan["from"]])["parts"],
                }
                n = await self._merge_do(m, by)
                self._merges[m["id"]] = m
                while len(self._merges) > MERGES_KEPT:
                    self._merges.pop(next(iter(self._merges)))
                self._merge_said(m, by, count=n)
                return {"op": m["id"], "pieces": n, "plan": plan}

        return await self.gw.whole(work(), "merge")

    def _merge_said(self, m: dict[str, Any], by: str, **more: Any) -> None:
        """In the list of what was done to the function that stays: which were merged into it, and how that ended."""
        if (log := getattr(self._board(), "log", None)) is not None:
            log.merged(m["into"], by=by or None, names=", ".join(m["names"]), **more)
        self._notify({"what": "merged", "label": m["into"]})

    async def _merge_do(self, m: dict[str, Any], by: str) -> int:
        """The label on every piece, the board's data, the labels deleted; or all of it as it was, and why. How many pieces."""
        reg, into, seen = er.async_get(self.hass), m["into"], set()
        for f in m["from"]:
            f["holders"] = self._pieces(f["label"])
            f["areas"] = [a.id for a in ar.async_get(self.hass).async_list_areas() if f["label"] in a.labels]
        m["added"] = []
        try:
            for f in m["from"]:
                for kind, rid in f["holders"]:
                    seen.add((kind, rid))
                    if kind == "device":
                        if into not in next((d.labels for d in all_devices(self.hass) if d.id == rid), ()):
                            await self.gw.relabel("device", rid, {into})
                            m["added"].append((kind, rid))
                    elif (e := reg.async_get(rid)) is not None and into not in e.labels:
                        await self.gw.relabel("entity", e.entity_id, {into}, who=self.reader.who(e.entity_id))
                        m["added"].append((kind, rid))
            res = await self._merge_change(m["parts"])
            m["back"] = res["undo"]
            for f in m["from"]:
                item = {"label_id": f["label"], **f["fields"]}
                f["kept"] = await self.gw.label_delete(f["label"], self.reader.record("label", f"label:{f['label']}", item, cause="merge", by=by, label=into, name=f["fields"]["name"], holders=self.reader.holders("label", f["label"])))
        except Refused as err:
            left = await self._merge_undo(m)
            if left:
                self._merge_said(m, by, code="stopped", why=f"{err}. {left}")
                raise Refused("merge_part", f"{err}. {left}") from err
            raise
        m["undone"] = False
        return len(seen)

    async def _merge_change(self, parts: list[dict[str, Any]]) -> dict[str, Any]:
        """One change of the board's own data, on the disk, or refused."""
        try:
            res = await change_now(self.hass, self._board(), parts, strict=False)
        except WriteFailed as err:
            raise Refused("write_failed", str(err)) from err
        if not res["done"]:
            raise Refused("changed" if res.get("changed") else "over", why_not(res))
        return res

    async def _merge_undo(self, m: dict[str, Any]) -> str:
        """Everything it did taken back, as far as it got. What couldn't be, in words ('' when all of it was)."""
        reg, labels, left = er.async_get(self.hass), lr.async_get(self.hass), []
        moved: dict[str, str] = {}
        for f in m["from"]:
            if labels.async_get_label(f["label"]) is None:
                try:
                    now = await self.gw.label_create(f["fields"], as_id=f["label"])
                except Refused as err:
                    left.append(f"The label {f['fields']['name']} couldn't be made again: {err}")
                    continue
                if now != f["label"]:
                    moved[f["label"]] = now
                    f["label"] = now
                if f.get("kept"):
                    await self.kept.drop(f.pop("kept"))
            for kind, rid in f["holders"]:
                try:
                    if kind == "device":
                        await self.gw.relabel("device", rid, {f["label"]})
                    elif (e := reg.async_get(rid)) is not None:
                        await self.gw.relabel("entity", e.entity_id, {f["label"]}, who=self.reader.who(e.entity_id))
                except Refused as err:
                    left.append(str(err))
            for aid in f["areas"]:
                if (a := ar.async_get(self.hass).async_get_area(aid)) is not None and f["label"] not in a.labels:
                    await self.gw.registry_labels("area", aid, {*a.labels, f["label"]})
        if left:
            return " ".join(left)
        if back := m.pop("back", None):
            back = [_renamed(p, moved) for p in back]
            try:
                m["parts"] = (await self._merge_change(back))["undo"]
            except Refused as err:
                m["back"] = back
                return f"The board's own data couldn't be put back: {err}"
        for kind, rid in m["added"]:
            try:
                if kind == "device":
                    await self.gw.relabel("device", rid, set(), {m["into"]})
                elif (e := reg.async_get(rid)) is not None:
                    await self.gw.relabel("entity", e.entity_id, set(), {m["into"]}, who=self.reader.who(e.entity_id))
            except Refused as err:
                left.append(str(err))
        m["undone"] = True
        return " ".join(left)

    # ---------- taken back, and made again

    def _merge_of(self, op: str, direction: str) -> dict[str, Any]:
        m = self._merges.get(op)
        if m is None or m["undone"] is (direction == "undo"):
            raise Refused("not_found", "What this merge did isn't kept any more (Home Assistant was restarted since)" if m is None else "That was done already")
        return m

    def merge_check(self, op: str, direction: str) -> dict[str, Any]:
        """Whether everything is still as this merge left it (undo), or as its Undo did (redo). → {changed: [what, in words]}"""
        m = self._merge_of(op, direction)
        labels, reg, changed = lr.async_get(self.hass), er.async_get(self.hass), []
        res = change(self.hass, self._board(), m["back"] if direction == "undo" else m["parts"], dry=True, strict=False)
        if not res["done"]:
            changed += sorted({self.reader.name_of_label(c["label"]) for c in res.get("changed", []) if c.get("label")}) or [why_not(res)]
        if direction == "undo":
            changed += [f["fields"]["name"] for f in m["from"] if labels.async_get_label_by_name(f["fields"]["name"]) is not None]
            changed += [self.reader.name_of(e.entity_id) for kind, rid in m["added"] if kind == "entity" and (e := reg.async_get(rid)) is not None and m["into"] not in e.labels]
        else:
            changed += [f["fields"]["name"] for f in m["from"] if labels.async_get_label(f["label"]) is None or self._pieces(f["label"]) != f["holders"]]
        return {"changed": list(dict.fromkeys(changed))}

    async def merge_back(self, op: str, direction: str, *, force: bool = False, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Take a merge back, or make it again. force: over what was changed since (Undo anyway)."""
        async def work() -> dict[str, Any]:
            async with self.gw.lock(), self.gw.batch("functions.merge"):
                m = self._merge_of(op, direction)
                if not force and (was := self.merge_check(op, direction)["changed"]):
                    raise Refused("changed", f"Changed since: {', '.join(was)}")
                if force and direction == "undo":
                    # (what is there now is what it is made from: the parts again, on it)
                    m["back"] = _on_now(self._board(), m["back"])
                elif force:
                    m["parts"] = self._merge_data(m["into"], [f["label"] for f in m["from"]])["parts"]
                if direction == "undo":
                    if left := await self._merge_undo(m):
                        raise Refused("merge_part", left)
                    self._merge_said(m, by, code="undone")
                    return {"pieces": len(m["added"]), "labels": [f["label"] for f in m["from"]]}
                n = await self._merge_do(m, by)
                self._merge_said(m, by, count=n)
                return {"pieces": n, "labels": []}

        return await self.gw.whole(work(), f"merge.{direction}")


def _renamed(part: dict[str, Any], moved: dict[str, str]) -> dict[str, Any]:
    """A part of a change, on a label that was made again under another id."""
    return {**part, **{k: moved[part[k]] for k in ("label", "into") if part.get(k) in moved}}


def _on_now(board: Any, parts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The same parts, each made on what is there now; one whose check is gone, or is where it goes already, left out. (A place
    in a layout is taken back while it is as it was left: what someone made of it since is theirs.)"""
    lays = board.data.get("layouts") or {}
    out = []
    for p in parts:
        marks = board.checks.marks(p["label"]) if board.checks is not None and p["op"] in ("check", "move") else {}
        if p["op"] == "move" and (p["id"] not in marks or p.get("as", p["id"]) in board.checks.marks(p["into"])):
            continue
        if p["op"] in ("check", "move"):
            p = {**p, "on": marks.get(p["id"])}
        elif p["op"] == "layout" and "set" in p:
            p = {**p, "set": [x for x in p["set"] if _still(lays.get(p["label"]), x)]}
            if not p["set"]:
                continue
        elif p["op"] == "layout":
            p = {**p, "on": layout_mark(lays[p["label"]]) if isinstance(lays.get(p["label"]), dict) else None}
        out.append(p)
    return out


def _still(lay: Any, x: dict[str, Any]) -> bool:
    """Whether a place in a layout still has what a change left there."""
    for k in x["at"]:
        lay = lay.get(k, _GONE) if isinstance(lay, dict) else _GONE
    return x["on"] == (None if lay is _GONE else mark(lay))
