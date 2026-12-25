"""Pause, Resume, and on and off, asked of the engine (0.38.0).

What pauses and what turns an automation on is pause.py's: this only asks it, with the engine's lock held and as a piece of
work of its own, and says what happened. A version's own on and off (`onoff_plan`) is here too. Part of `Switch`
(switching.py)."""

from __future__ import annotations

import time
from typing import Any

from homeassistant.core import Context
from homeassistant.helpers import entity_registry as er

from . import changes
from .gateway import Refused
from .identity import domain_of, identify, live_id
from .pause import PERSON


class OnOff:
    """Pause, Resume, on and off."""

    async def onoff_plan(self, label: str, vid: str, *, attended: bool = False) -> dict[str, Any]:
        """(rc2, R03) Only which automations are on, as a version has them: its own selection, not the full plan's.
        Each automation the version says was on or off, by who it is now, and only one that is there, not disabled
        and in the function now. A parked one (or one taken out) is left as it is and said; one gone is said, not
        counted as switched. → {version, on: [entity id], off: [...], skipped: [{k, name, why}], names}"""
        version = await self.versions.async_get(label, vid)
        if version is None:
            raise Refused("not_found", "No such version")
        items = ((version.get("snapshot") or {}).get("items") or {})
        ents, has = self.reader.ents(), self.reader.has
        reg = er.async_get(self.hass)
        park = self.versions.fn_of(label).get("park")
        on: list[str] = []
        off: list[str] = []
        skipped: list[dict[str, Any]] = []
        names: dict[str, str] = {}
        who: dict[str, tuple[Any, Any] | None] = {}
        want: dict[str, bool] = {}
        for k, it in items.items():
            if not isinstance(it, dict) or (it.get("dom") or domain_of(k)) != "automation" or not isinstance(it.get("on"), bool):
                continue
            names[k] = str(it.get("name") or k)
            w = identify(self._saved(k, it), ents, has)
            eid = w["id"] if w["state"] in ("same", "renamed", "byname") else None
            e = reg.async_get(eid) if eid else None
            why = (
                "ambiguous" if w["state"] == "ambiguous"
                else "missing" if e is None
                else "disabled" if e.disabled_by is not None
                else "parked" if park and park in e.labels
                else "outside" if label not in e.labels
                else None
            )
            cur = self.reader.is_on(eid) if why is None and eid else None
            if why is None:
                # (rc11) decided for one unavailable too: said as not done, and carried out once it is back (a
                # decision before this one doesn't come true instead)
                want[eid] = it["on"]
                if cur is None:
                    why = "unavailable"
                elif it["on"] and not attended and self.pauses.unfinished(e):
                    why = "unfinished"  # (rc16: a person's word turns it on; Home Assistant's doesn't)
            if why:
                skipped.append({"k": k, "name": names[k], "why": why, "at": eid})
                continue
            if cur != it["on"]:
                (on if it["on"] else off).append(eid)
                who[eid] = (e.platform, str(e.unique_id)) if e.unique_id is not None and w["state"] != "byname" else None
        return {"version": {x: version.get(x) for x in ("id", "name", "auto")}, "on": on, "off": off, "skipped": skipped, "names": names, "who": who, "want": want}

    async def _onoff(self, label: str, vid: str, ctx: Context) -> dict[str, Any]:
        """Only which automations are on, as the version has them (onoff_plan), each read back: what was asked and
        isn't so is a row. Never "the version is active": it only switches."""
        sel = await self.onoff_plan(label, vid)
        # (rc11) the version's on and off are decisions (pause.py): carried out for what no pause holds, waiting for
        # the rest. Home Assistant asked, so no hold is let go
        res = await self.pauses.decided(label, dict(sel["want"]), attended=False, context=ctx)
        waits, elsewhere = list(res["waits"]), dict(res["elsewhere"])
        left = {x["at"] for x in sel["skipped"] if x["why"] == "unfinished"}
        rows: list[dict[str, Any]] = [{"key": eid, "name": self.reader.name_of(eid), "state": "not", "code": "onoff_differs", "why": f"It isn't {'on' if sel['want'].get(eid) else 'off'}", "vk": None} for eid in res["failed"] if eid not in left]
        # (rc9, R8-08) one the version has that is unavailable couldn't be set: not done, unlike one left on purpose
        # (parked, taken out, disabled, gone), so a version none of whose automations could be set isn't "made active"
        rows += [{"key": x["k"], "name": x["name"], "state": "not" if x["why"] in ("unavailable", "unfinished") else "skipped", "code": "onoff_" + x["why"],
                  "why": "It is unavailable, so it wasn't turned on or off (it will be once it is back)" if x["why"] == "unavailable" else "It was made again only in part. " + (self.pauses.why_unfinished(x["at"]) or "") if x["why"] == "unfinished" else x["why"], "vk": x["k"]} for x in sel["skipped"]]
        ok = not any(r["state"] == "not" for r in rows)
        out = {"ok": ok, "active": False, "rows": rows, "onoff_only": True, "version": sel["version"], "on": [x for x in sel["on"] if x not in waits], "off": sel["off"], "skipped": sel["skipped"], "waits": waits,
               "elsewhere": {x: self.reader.name_of_label(f) for x, f in elsewhere.items()}}
        self.last[label] = {"at": int(time.time() * 1000), **{k: out[k] for k in ("ok", "active", "version")}, "onoff_only": True}
        self._notify({"what": "switch", "label": label, "version": vid, "ok": ok, "onoff_only": True})
        return out

    # ---------- Pause and Resume (step 3: the board's own, from Home Assistant too)

    def automations(self, label: str) -> list[str]:
        """The function's automations: what has its label (a parked one has its parking label instead), not disabled."""
        reg = er.async_get(self.hass)
        return sorted(e.entity_id for e in er.async_entries_for_label(reg, label) if e.domain == "automation" and e.disabled_by is None)

    def _layout_of(self, label: str) -> dict[str, Any]:
        lay = ((self._board().data or {}).get("layouts") or {}).get(label)
        return lay if isinstance(lay, dict) else {}

    # ---- (rc11) Pause is pause.py's: three facts and one reconciler. What follows only asks it, with the engine's
    # lock held and as a piece of work of its own.

    def holds(self, label: str) -> list[str]:
        """Who holds this function's pause."""
        return self.pauses.holds(label)

    def hold_names(self, keys: list[str]) -> list[str]:
        """Holds in words: an automation by its name (found by its id or entity id), a person as such."""
        reg = er.async_get(self.hass)
        out = []
        for k in keys:
            if k == PERSON:
                out.append("a person")
                continue
            e = reg.async_get(k) if "." in k else None
            e = e or next((x for x in reg.entities.values() if x.domain == "automation" and x.unique_id == k), None)
            out.append(self.reader.name_of(e.entity_id) if e is not None else k)
        return out

    def _pause_seen(self, ctx: Context, asker: Context | None) -> None:
        """The loop guard hears of the reconciler's own context when it is a switch's (its parent is one)."""
        for label, seen in self._ctx.items():
            if asker is not None and any(cid == asker.id and kind == "own" for cid, kind, _at in seen):
                self._seen(label, ctx.id, "own")
                return

    def _loaded_on(self, entry: er.RegistryEntry, labels: list[str]) -> None:
        """Home Assistant loaded an automation turned on while a pause holds it: turned off again, and said."""
        for label in labels:
            changes.said(self.hass, label, changes.PAUSED, count=1, why=f"{self.reader.name_of(entry.entity_id)} was loaded turned on while paused, and turned off again")

    def _put_right(self, put: dict[str, dict[str, bool]]) -> None:
        """(0.38.2) Automations that came up otherwise than they were left when Home Assistant started, put back: said."""
        for label, ons in put.items():
            names = {on: sorted(self.reader.name_of(e.entity_id) for rid, is_ in ons.items() if is_ is on and (e := self.pauses._entry(rid)) is not None) for on in (True, False)}  # noqa: SLF001
            why = "; ".join(f"turned {'on' if on else 'off'} again: {', '.join(names[on])}" for on in (True, False) if names[on])
            changes.said(self.hass, label, changes.PUT_RIGHT, count=len(ons), why=why[:1].upper() + why[1:])

    def _said_pause(self, label: str, was: bool, by: str, context: Context | None = None) -> None:
        """Paused when a function goes from no hold to one, resumed when from some to none: the one place it is said."""
        now = bool(self.pauses.holds(label))
        if was != now:
            changes.said(self.hass, label, changes.PAUSED if now else changes.RESUMED, by=by or None, count=len(self.pauses.members(label)), context=context)

    async def pause(self, label: str, *, hold: str | None = None, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Pause: the function gains a hold (a person's, or `hold`), with nothing on too, and what it holds is turned
        off. → {off: turned off now, not: asked and still on, held_by}"""
        async def work() -> dict[str, Any]:
            async with self.gw.lock(label):
                was = bool(self.pauses.holds(label))
                res = await self.pauses.pause(label, hold=hold, by=by, context=context)
                self._said_pause(label, was, by, context)
                return res

        return await self.gw.whole(work(), "pause")

    async def resume(self, label: str, *, hold: str | None = None, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Resume: with a `hold`, only that hold is let go; with none (a person: the board, the Pause switch) every
        hold of the function. What nothing holds any more goes to what is wanted of it.
        → {on, not, waiting, replaced, removed, held_by, released, elsewhere}"""
        async def work() -> dict[str, Any]:
            async with self.gw.lock(label):
                was = bool(self.pauses.holds(label))
                res = await self.pauses.resume(label, hold=hold, by=by, context=context)
                self._said_pause(label, was, by, context)
                return res

        return await self.gw.whole(work(), "resume")

    async def board_onoff(self, label: str, what: str, *, vid: str | None = None, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """The board's own choices. what: pause, resume, all (every automation of the function on) or version (on
        and off as version `vid` has them). All but pause are a person ending this function's pause: every hold of
        it is let go. → {op, on, off, not, waiting, skipped, held, version, why, released, elsewhere}; `op` is what
        the board's Undo hands back (board_onoff_back)."""
        async def work() -> dict[str, Any]:
            async with self.gw.lock(label):
                self.gw.ready()
                p = self.pauses
                was = bool(p.holds(label))
                skipped: list[dict[str, Any]] = []
                version: dict[str, Any] | None = None
                took: dict[str, Any] = {}
                released: dict[str, Any] = {}
                decided: list[list[Any]] = []
                if what == "pause":
                    r = await p.pause(label, by=by, context=context)
                    took = r["took"]
                    on, off, notdone, waiting, elsewhere = [], list(r["off"]), list(r["not"]), [], {}
                elif what == "resume":
                    r = await p.resume(label, by=by, context=context)
                    released = r["released"]
                    on, off, notdone, waiting, elsewhere = list(r["on"]), [], list(r["not"]), list(r["waiting"]), dict(r["elsewhere"])
                elif what in ("all", "version"):
                    if what == "all":
                        ons = {e.entity_id: True for e in p.members(label)}
                    else:
                        if not vid:
                            raise Refused("not_found", "No such version")
                        sel = await self.onoff_plan(label, vid, attended=True)
                        ons, skipped, version = dict(sel["want"]), [{f: x[f] for f in ("k", "name", "why")} for x in sel["skipped"]], sel["version"]
                    rids = {eid: e.id for eid in ons if (e := er.async_get(self.hass).async_get(eid)) is not None}
                    r = await p.decided(label, ons, attended=True, by=by, context=context)
                    released = r["released"]
                    decided = [[rid, r["before"].get(rid), ons[eid]] for eid, rid in rids.items() if rid in r["decided"] and r["before"].get(rid) is not ons[eid]]
                    on, off, notdone, waiting, elsewhere = list(r["on"]), list(r["off"]), [*r["failed"], *r["also_failed"]], list(r["pending"]), dict(r["elsewhere"])
                    if what == "version" and version is not None:
                        # (rc8, R7-08; rc9, R8-08) said as the outcome was: made active (on and off only) only when
                        # all of it was done, else a failed switch, so the "tell me" blueprint hears
                        na = [x for x in skipped if x.get("why") == "unavailable"]
                        if not notdone and not na:
                            changes.said(self.hass, label, changes.MADE_ACTIVE, by=by or None, version=version.get("name"), onoff_only=True, context=context)
                        else:
                            n = len(notdone) + len(na)
                            code = "partly" if on or off else "unavailable" if not notdone else "not_done"
                            changes.said(self.hass, label, changes.FAILED, by=by or None, version=version.get("name"), onoff_only=True, code=code,
                                         why=r["why"] or (f"{len(na)} unavailable" if not notdone else f"{len(notdone)} didn't switch"), count=n, context=context)
                else:
                    raise Refused("invalid", f"{what} isn't something the board turns on and off")
                op = p.keep_op(label, what, took=took, released=released, decided=decided)
                self._said_pause(label, was, by, context)
                return {"op": op, "on": on, "off": off, "not": notdone, "waiting": waiting, "skipped": skipped, "held": self.pauses.view(label)["waiting"], "version": version, "why": r["why"],
                        "released": self.hold_names([k for k in released if k != PERSON]),
                        "elsewhere": [{"id": x, "name": self.reader.name_of(x), "by": self.reader.name_of_label(f)} for x, f in elsewhere.items()]}

        return await self.gw.whole(work(), f"board.{what}")

    def board_onoff_check(self, op_id: str, direction: str) -> dict[str, Any]:
        """What taking one of the board's choices back (or doing it again) would find changed since."""
        r = self.pauses.check_op(op_id, direction)
        return {"changed": r["changed"], "paused_changed": bool(r["gone"]), "n": r["n"], "held_by": self.hold_names(r["held_by"])}

    async def board_onoff_back(self, op_id: str, direction: str, *, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Take one of the board's choices back, or do it again (pause.back_op): the holds it took are let go if they
        are still those, the holds it let go are put back, each automation it decided that is still as it left it is decided back; then the reconciler does what is right now."""
        async def work() -> dict[str, Any]:
            async with self.gw.lock():
                label = (self.pauses._ops.get(op_id) or {}).get("label") or ""  # noqa: SLF001
                was = bool(self.pauses.holds(label))
                r = await self.pauses.back_op(op_id, direction, by=by, context=context)
                self._said_pause(label, was, by, context)
                return {"done": [*r["on"], *r["off"]], "changed": r["skipped"], "not": r["failed"], "waiting": r["pending"], "held": r["kept"],
                        "held_by": self.hold_names(r["held_by"]) if r["kept"] else [], "elsewhere": [{"id": x, "name": self.reader.name_of(x), "by": self.reader.name_of_label(f)} for x, f in r["elsewhere"].items()], "paused_changed": False}

        return await self.gw.whole(work(), f"board.{direction}")

    async def reference_on(self, label: str) -> tuple[dict[str, Any] | None, dict[str, bool] | None]:
        """The version a function's on and off are told against (the one it was last made from, else the newest)
        and which of its automations that version says were on, by their entity ids now ({id: on}); None for either
        when there's none, or when the version doesn't say (saved before versions kept it). The board's onState."""
        vs = self.versions.list(label)
        made = self.versions.active.get(label)
        ref = next((v for v in vs if made and v["id"] == made["id"]), None) or (vs[-1] if vs else None)
        if ref is None:
            return None, None
        full = await self.versions.async_get(label, ref["id"])
        items = ((full or {}).get("snapshot") or {}).get("items") or {}
        ents, has = self.reader.ents(), self.reader.has
        out: dict[str, bool] = {}
        for k, it in items.items():
            if not isinstance(it, dict) or (it.get("dom") or domain_of(k)) != "automation" or not isinstance(it.get("on"), bool):
                continue
            if (eid := live_id(self._saved(k, it), ents, has)) is not None:
                out[eid] = it["on"]
        return {"id": ref["id"], "name": ref["name"]}, (out or None)

    async def go_back(self, label: str, *, by: str = "", context: Context | None = None, attended: bool = False) -> dict[str, Any]:
        """Make active whatever the function was before its last switch."""
        prev = self.versions.fn_of(label).get("prev")
        if not prev or not any(v["id"] == prev for v in self.versions.list(label)):
            raise Refused("not_found", "There is nothing to go back to: no version was made active here yet, or the one before it was deleted")
        return await self.apply(label, prev, attended=attended, by=by, context=context)
