"""Putting a snapshot back (0.38.0, step 2): planned and carried out by the integration, on the put-back engine.

A snapshot is the whole home as the integration read it (reader.py `home()`). Putting one back compares it with the
whole home read now (engine.py `plan`), hands the person the steps to look over, and carries out only the ones they
ticked, every change through the write gateway (gateway.py): until 0.38.0 the board did all of this in the browser
(frontend/lib/restore.js). The rules are the engine's; what is here is what a snapshot adds around them:

- what the person looked over is what is carried out: each step has a fingerprint (`sig`), and a ticked step that
  isn't the same when Go is pressed (changed since, somewhere else) changes nothing; the new plan comes back;
- a snapshot of how things are now is taken first (the gateway's batch), so a put-back can be put back too;
- each config or helper is read again just before it is written, and read back afterwards (a few times, a second
  apart): one that isn't as the snapshot has it is not done, and said;
- what was added since and is deleted is kept first (kept.py), like every delete of the engine's;
- the board's own data (functions, layouts, saved checks) is the integration's to write, and open boards are told.
"""

from __future__ import annotations

import asyncio
from typing import Any

from homeassistant.core import HomeAssistant

from . import engine
from .boarddata import change, why_not
from .const import PAUSE_KEYS
from .gateway import Gateway, Refused
from .prints import canon, same, short_hash
from .reader import Reader, Unread, plain

# reading back what was put back: how many looks, how far apart
READ_BACK_TRIES = 3
READ_BACK_SECONDS = 1.0
# what a step shows of what's kept and what's there: a registry entry's settings (the rest is said in words)
REG_KINDS = ("entity", "device", "area")
STEP_FIELDS = ("key", "kind", "change", "how", "name", "tick", "needs", "labelNeeds", "labelIds", "why", "ids", "idTaken", "entity")


def step_sig(s: dict[str, Any]) -> str:
    """A step's fingerprint: what it is and what it goes from and to."""
    return short_hash(canon([s["key"], s["how"], s["change"], s.get("target"), s.get("now")]))


def public(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The steps as the board shows them: what each is, its fingerprint, and (for a registry entry, a device, an
    area) its settings kept and now, to say which changed. A config isn't sent back: the words say what it is."""
    out = []
    for s in steps:
        p = {k: s[k] for k in STEP_FIELDS if k in s}
        p["sig"] = step_sig(s)
        if s["kind"] in REG_KINDS:
            p["target"] = s.get("target")
            p["now"] = s.get("now")
        out.append(p)
    return out


class PutBack:
    """Snapshots' Put back: plan, carry out, look again."""

    def __init__(self, hass: HomeAssistant, board: Any, gateway: Gateway, reader: Reader) -> None:
        self.hass = hass
        self._board = board
        self.gw = gateway
        self.reader = reader

    # ---------- reading

    async def _target(self, sid: str) -> dict[str, Any]:
        from .websocket import snapshots_of  # noqa: PLC0415 - the store is made when it is first asked for

        got = await snapshots_of(self.hass).get(sid)
        if got is None:
            raise Refused("not_found", "No such snapshot")
        items = {k: v for k, v in (got.get("items") or {}).items() if isinstance(v, dict)}
        # (rc11) a pause is the integration's own fact, never brought back with the board's data
        if isinstance(lays := (items.get("board:data") or {}).get("layouts"), dict):
            items["board:data"] = {**items["board:data"], "layouts": {lab: {k: v for k, v in lay.items() if k not in PAUSE_KEYS} if isinstance(lay, dict) else lay for lab, lay in lays.items()}}
        return items

    async def _now(self) -> dict[str, Any]:
        """The whole home now. Not read whole, nothing is planned: what just didn't come back would look gone, and
        putting the snapshot back would write its old config over the one that's there."""
        items, missed = await self.reader.home()
        if missed:
            some = ", ".join(missed[:3]) + (", …" if len(missed) > 3 else "")
            raise Refused("incomplete", f"{len(missed)} item{'' if len(missed) == 1 else 's'} couldn't be read from Home Assistant just now ({some}), so what's there now can't be compared")
        return items

    async def plan(self, sid: str) -> list[dict[str, Any]]:
        """The steps from now to the snapshot, in the order they're carried out."""
        target = await self._target(sid)
        now = await self._now()
        return engine.plan(target, now, self.reader.ents())

    # ---------- carrying out

    async def apply(self, sid: str, ticks: dict[str, str], *, by: str = "") -> dict[str, Any]:
        """Carry out the ticked steps, as looked over: `ticks` is each ticked step's key and fingerprint. One that
        isn't the same now changes nothing: {"stale": [names], "steps": the plan now}. Else {"rows", "notes"}.
        (rc4) As a task of its own, and one piece of the engine's work at a time (gateway.whole, gateway.lock)."""
        return await self.gw.whole(self._apply(sid, ticks, by=by), "put back")

    async def _apply(self, sid: str, ticks: dict[str, str], *, by: str = "") -> dict[str, Any]:
        self.gw.ready()
        async with self.gw.lock():
            return await self._apply_now(sid, ticks, by=by)

    async def _apply_now(self, sid: str, ticks: dict[str, str], *, by: str = "") -> dict[str, Any]:
        target = await self._target(sid)
        # (rc4, D04, D06) who each entity the kept configs name was: looked at again before each config is written
        named = {eid: {"platform": v.get("platform"), "id": v.get("id")} for eid, v in (target.get("named:all") or {}).items() if isinstance(v, dict)}
        for key, t in target.items():
            if key.startswith("entity:") and t.get("platform") and t.get("unique_id") is not None:
                named.setdefault(key[7:], {"platform": t["platform"], "id": str(t["unique_id"])})
        steps = await self.plan(sid)
        by_key = {s["key"]: s for s in steps}
        names = {}
        stale = []
        for k, sig in ticks.items():
            s = by_key.get(k)
            if s is None or s["how"] == "manual" or step_sig(s) != sig:
                stale.append(k)
                names[k] = s["name"] if s else k
        if stale:
            return {"stale": [names[k] for k in stale], "steps": public(steps)}
        for s in steps:
            s["tick"] = s["key"] in ticks and s["how"] != "manual"
        if not any(s["tick"] for s in steps):
            return {"rows": [], "notes": []}
        board = self._board()
        ctx = engine.Context(
            still=lambda st: self._still(st, named),
            record=lambda s: self.reader.step_record(s, "snapshot", by),
            read_config=self.reader.stored,
            set_board=lambda d: self._set_board(d, by),
            set_checks=self._set_checks,
            relabel_board=self._relabel_board,
        )
        ctx.board_same = self._board_same
        try:
            async with self.gw.batch("snapshot.restore"):
                res = await engine.apply(steps, self.gw, ctx)
        except Unread as err:
            raise Refused("unreadable", str(err)) from err
        # (rc5, A6) what was written is waited for until Home Assistant runs it (a few seconds at most), as a switch
        # waits: a row said done while the automation was for a moment still the old one, or not there at all
        if board.switch is not None and res.get("wrote"):
            await board.switch.landed(res["wrote"], target)
        await self._read_back(steps, res)
        board.notify(self.hass, {"what": "putback", "snapshot": sid})
        if res.get("kept"):
            board.notify(self.hass, {"what": "kept"})
        rows = engine.result(steps, res)
        return {"rows": rows, "notes": res["notes"]}

    async def _still(self, st: dict[str, Any], names: dict[str, Any] | None = None) -> bool:
        """Is what this step writes over still what the plan read? And one found gone, gone still (no config under
        its id, and no entity made from one)? A read that fails throws: not known is not "unchanged".
        names: who each entity the kept configs name was; a config naming one that isn't that thing at that entity
        id any more (since the plan was made) isn't written."""
        n, kind = st.get("now"), st["kind"]
        if kind in engine.CONFIGS and st.get("how") == "save" and self.reader.moved(names, (st.get("target") or {}).get("cfg")):
            return False
        if not n:
            t = st.get("target") or {}
            if kind not in engine.CONFIGS or t.get("id") is None:
                return True
            tid = str(t["id"])
            if await self.reader.stored(kind, tid) is not None:
                return False
            plat = "homeassistant" if kind == "scene" else kind
            return not any(e["entity_id"].split(".", 1)[0] == kind and e["platform"] == plat and str(e["unique_id"]) == tid for e in self.reader.ents())
        if kind == "helper":
            return same(self.reader.helper(n["dom"], n["id"]), n.get("cfg"))
        if kind in engine.CONFIGS:
            return same(await self.reader.stored(kind, str(n["id"])), n.get("cfg"))
        return True

    async def _read_back(self, steps: list[dict[str, Any]], res: dict[str, Any]) -> None:
        """Home Assistant answering a write is no proof it is there as written: each config and helper put back is
        read back, and one that isn't as written after a few looks is moved from done to not done, and said."""
        done = set(res["done"])
        want = [
            s
            for s in steps
            if s["key"] in done
            and (s.get("target") or {}).get("cfg") is not None
            and ((s["kind"] == "helper" and s["how"] != "delete") or (s["kind"] in engine.CONFIGS and s["how"] == "save"))
        ]
        why: dict[str, tuple[str, bool]] = {}
        for i in range(READ_BACK_TRIES):
            if not want:
                break
            if i:
                await asyncio.sleep(READ_BACK_SECONDS)
            left = []
            for s in want:
                t = s["target"]
                try:
                    if s["kind"] == "helper":
                        cur = self.reader.helper(t["dom"], res["made"].get(f"{t['dom']}:{t['id']}") or t["id"])
                    else:
                        cur = await self.reader.stored(s["kind"], str((s.get("now") or {}).get("id") or t["id"]))
                except (Unread, Refused) as err:
                    why[s["key"]] = (f"It couldn't be read back: {err}", True)
                    left.append(s)
                    continue
                if same(cur, res["wrote"].get(s["key"], t["cfg"])):
                    why.pop(s["key"], None)
                else:
                    why[s["key"]] = ("Home Assistant took it, but it isn't as the snapshot has it when read back", False)
                    left.append(s)
            want = left
        for s in want:
            res["done"].remove(s["key"])
            text, unsure = why[s["key"]]
            res["failed"].append({"key": s["key"], "name": s["name"], "error": text, "unsure": unsure, "code": "read_back"})

    # ---------- the board's own data

    def _change(self, parts: list[dict[str, Any]], what: str) -> None:
        """The board's own data changed (boarddata.py): what was kept is taken as it was kept. All of it, or refused."""
        if parts and not (res := change(self.hass, self._board(), parts, strict=False))["done"]:
            raise Refused("write_failed", f"{what} couldn't be put back ({why_not(res)})")

    async def _set_board(self, d: dict[str, Any], by: str = "") -> None:
        lays, now = d.get("layouts") or {}, self._board().data.get("layouts") or {}
        self._change([{"op": "functions", "to": list(d.get("functions") or [])}, *({"op": "layout", "label": lab, "to": lays.get(lab)} for lab in sorted({*lays, *now}) if lays.get(lab) != now.get(lab))], "The board's data")

    async def _set_checks(self, by_label: dict[str, Any]) -> None:
        if (checks := self._board().checks) is not None:
            self._change([{"op": "checks", "label": lab, "to": by_label.get(lab) or []} for lab in sorted({*by_label, *checks.by_label}) if (by_label.get(lab) or []) != checks.get(lab)], "The saved checks")

    async def _relabel_board(self, remap: dict[str, str], which: str) -> dict[str, Any]:
        """A label back under a new id: the board's data or checks kept under the old one move to the new one, as
        they are now; one the board already has under the new id is left where it is, and said."""
        board = self._board()
        taken: list[str] = []
        # (rc21) every key's move worked out at once (engine.label_moves): labels renamed in a chain or swapped
        if which == "data":
            was = dict(board.data.get("layouts") or {})
            fns0 = list(board.data.get("functions") or [])
            moves, taken = engine.label_moves([*fns0, *was], remap)
            layouts = {moves.get(k, k): v for k, v in was.items()}
            await self._set_board({"functions": list(dict.fromkeys(moves.get(lab, lab) for lab in fns0)), "layouts": layouts})
        elif board.checks is not None:
            by = {k: v for k, v in board.checks.by_label.items() if v}
            moves, taken = engine.label_moves(list(by), remap)
            await self._set_checks({moves.get(k, k): v for k, v in by.items()})
        return {"collisions": taken}

    def _board_same(self, which: str, was: Any) -> bool:
        """(rc21) Is the board's own data (or its saved checks) still what the plan read? Looked at with nothing
        awaited before it is written."""
        board = self._board()
        if which == "data":
            lays = board.data.get("layouts")
            now: Any = {"functions": list(self.reader.functions()), "layouts": dict(lays) if isinstance(lays, dict) else {}}
            was = {"functions": list((was or {}).get("functions") or []), "layouts": dict((was or {}).get("layouts") or {})}
        else:
            now = dict(board.checks.by_label) if board.checks is not None else {}
            was = dict(was or {})
        return plain(now) == plain(was)

    # ---------- afterwards

    async def recheck(self, sid: str, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """A result's rows looked at again, by reading only: planned again against what is there now."""
        return engine.recheck(rows, await self.plan(sid))
