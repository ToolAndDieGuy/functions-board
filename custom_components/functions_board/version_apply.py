"""A version made active (0.38.0).

`apply` is the way in: it refuses a loop, waits for Home Assistant to have started, plans again, and carries the plan out
through the engine and the gateway with its nets (a save of what is there, kept copies, a snapshot), then has it checked.
Part of `Switch` (switching.py)."""

from __future__ import annotations

import asyncio
from collections import deque
import time
from typing import Any

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState, callback
from homeassistant.helpers import device_registry as dr

from . import changes, engine
from .boarddata import change, why_not
from .const import EXTRA_CHOICES, EXTRA_DELETE, EXTRA_LEAVE, EXTRA_PARK, LAYOUT_ASIDE, PAUSE_KEYS
from .gateway import Refused
from .identity import domain_of, identify, names_id, platform_of
from .pause import PERSON
from .prints import same, swap_devices, ver_print
from .reader import Unread, plain
from .uses import Uses
from .version_rules import item_kind, layout_moved

AUTO_NAME = 'Auto-save {n}, before "{name}"'
# how many of a function's last contexts are remembered, and for how long, to refuse a switch asked for by something
# its own last switch set off; and (rc4, F2) how many switches Home Assistant may ask of one function in a while:
# a loop two steps long has no context to be told by
LOOP_KEPT = 16
LOOP_SECONDS = 60.0
RATE_MAX = 6
RATE_SECONDS = 60.0
# how long a switch asked for while Home Assistant starts waits for it to have started
START_WAIT = 600.0


class Applying:
    """A version made active."""

    # ---------- making it active

    def moves(self, label: str) -> dict[str, str]:
        """(rc2, R11) The replacements picked for a function's devices that are gone: {old device: new device}, only
        where the new one is there."""
        devs = dr.async_get(self.hass)
        out = {}
        for old, m in (self.versions.fn_of(label).get("moves") or {}).items():
            new = m.get("to") if isinstance(m, dict) else None
            if isinstance(new, str) and devs.async_get(new) is not None and devs.async_get(old) is None:
                out[old] = new
        return out

    def own_context(self, label: str) -> Context | None:
        """The context the function's last switch made its changes in."""
        return self._own_ctx.get(label)

    def _seen(self, label: str, cid: str, kind: str) -> None:
        self._ctx.setdefault(label, deque(maxlen=LOOP_KEPT)).append((cid, kind, time.monotonic()))

    def looped(self, label: str, context: Context | None) -> bool:
        """Was this asked for by something the function's own last switch set off? Something started by what the
        switch changed or said (its context's parent is the switch's own, or the asker's: Home Assistant writes the
        Version select's state in the asker's), within LOOP_SECONDS. (rc4, F2) Not the asker's own next action: a
        script that makes one version active, waits, and makes another active asks twice in one context."""
        if context is None:
            return False
        recent = [(cid, kind) for cid, kind, at in self._ctx.get(label) or () if time.monotonic() - at <= LOOP_SECONDS]
        own = {cid for cid, kind in recent if kind == "own"}
        return context.id in own or (context.parent_id is not None and context.parent_id in {cid for cid, _ in recent})

    def _too_often(self, label: str) -> bool:
        """(rc4, F2) Has Home Assistant asked for more switches of this function than RATE_MAX in RATE_SECONDS? What
        stops a loop that goes round by way of something else (a helper one automation flips and another hears)."""
        asked = self._asked.setdefault(label, deque(maxlen=RATE_MAX))
        now = time.monotonic()
        if len(asked) == RATE_MAX and now - asked[0] <= RATE_SECONDS:
            return True
        asked.append(now)
        return False

    async def started(self) -> None:
        """(rc4) Asked while Home Assistant starts (an automation triggered by its start): wait until it has started
        (START_WAIT at most), rather than refuse."""
        if self.hass.state is not CoreState.starting:
            return
        ev = asyncio.Event()

        @callback
        def heard(_event: Any) -> None:  # (a callback: a plain function would be run in a worker thread)
            ev.set()

        unsub = self.hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, heard)
        try:
            async with asyncio.timeout(START_WAIT):
                await ev.wait()
        except TimeoutError:
            unsub()

    async def apply(self, label: str, vid: str, **how: Any) -> dict[str, Any]:
        """Make a version active (see `_switch` for how). (rc4, F3) Carried out as a task of its own: whoever asked
        being cancelled (an automation in mode restart triggered again, a script stopped) doesn't leave it half made."""
        if not how.get("attended", True):
            await self.started()
        return await self.gw.whole(self._switch(label, vid, **how), "switch")

    async def _switch(  # noqa: C901, PLR0912, PLR0913, PLR0915
        self,
        label: str,
        vid: str,
        *,
        sig: str | None = None,
        choices: dict[str, str] | None = None,
        devmap: dict[str, str] | None = None,
        attended: bool = True,
        extra: str | None = None,
        by: str = "",
        context: Context | None = None,
        onoff_only: bool = False,
        keys: set[str] | None = None,
    ) -> dict[str, Any]:
        """Make a version active.
        sig: the plan a person reviewed; when what is there now gives another, nothing is written and the new plan
          is handed back ({"replanned": plan}).
        choices: {entity id: park | leave | delete} for what the version doesn't have; extra: the choice for the rest
          (else the function's own setting).
        attended=False (asked by Home Assistant): whole or refused.
        onoff_only: only which automations are on, as the version has them.
        (step 3) What it came to is said for Home Assistant (changes.py): made active, or failed, with who asked, in
        the switch's own context, so what reacts to it can't switch this function again (the loop guard). One refused
        as a loop is said nowhere: said, it could set off what asked for it again, for ever.
        The asker's own context is remembered with the switch's: what else it set off is the switch's doing too
        (the Version select's own state changing, as Home Assistant writes it in the asker's context)."""
        if self.looped(label, context):
            raise Refused("loop", "This switch was asked for by something the function's last switch set off, so it wasn't made")
        if not attended and self._too_often(label):
            raise Refused("too_often", f"Home Assistant asked for more than {RATE_MAX} switches of this function within a minute, so this one wasn't made: something may be switching it round in a loop")
        if context is not None:
            self._seen(label, context.id, "asker")
        # (rc11) the context this switch made its changes in, once it has one (never another switch's, waiting beside it)
        ran: list[Context] = []
        try:
            out = await self._make_active(label, vid, sig=sig, choices=choices, devmap=devmap, attended=attended, extra=extra, by=by, context=context, onoff_only=onoff_only, keys=keys, ran=ran)
        except BaseException as err:
            # (rc4, F3) however it ended without a result (refused, stopped with Home Assistant, anything else), it
            # is said: a switch never ends half made with nothing to show for it
            code = getattr(err, "code", None) or ("stopped" if isinstance(err, asyncio.CancelledError) else "failed")
            changes.said(self.hass, label, changes.FAILED, by=by or None, version=self._version_name(label, vid), code=code, why=str(err) or code, context=ran[0] if ran else context)
            raise
        if "replanned" not in out:
            name, ctx = (out.get("version") or {}).get("name"), ran[0] if ran else context
            if out.get("ok"):
                # (with the Node-RED flows it didn't switch, and the blueprints changed since: said, not refused)
                warn = out.get("warn") or {}
                changes.said(self.hass, label, changes.MADE_ACTIVE, by=by or None, version=name, onoff_only=onoff_only or None, context=ctx,
                             waiting_for_resume=len(out.get("waits") or []) or None, nodered_flows=((warn.get("nodered") or {}).get("flows")) or None, blueprints_changed=warn.get("blueprints") or None,
                             also_changed=[x["name"] for x in out.get("shared") or []] or None, also_in=sorted({f for x in out.get("shared") or [] for f in x["fns"]}) or None)
            else:
                bad = [r for r in out.get("rows") or [] if r.get("state") in ("not", "held", "unknown")]
                changes.said(self.hass, label, changes.FAILED, by=by or None, version=name, code="partly", why="; ".join(str(r.get("why") or r.get("code")) for r in bad[:5]), count=len(bad), context=ctx)
        return out

    def _version_name(self, label: str, vid: str) -> str | None:
        return next((v["name"] for v in self.versions.list(label) if v["id"] == vid), None)

    async def _make_active(  # noqa: C901, PLR0913
        self,
        label: str,
        vid: str,
        *,
        sig: str | None,
        choices: dict[str, str] | None,
        devmap: dict[str, str] | None,
        attended: bool,
        extra: str | None,
        by: str,
        context: Context | None,
        onoff_only: bool,
        keys: set[str] | None,
        ran: list[Context],
    ) -> dict[str, Any]:
        async with self.gw.lock(label):
            self.gw.ready()
            if onoff_only:
                # (rc2, R03) on and off only: its own selection, none of the full plan's writes or refusals
                ctx = Context(user_id=context.user_id if context else None, parent_id=context.id if context else None)
                self._seen(label, ctx.id, "own")
                self._own_ctx[label] = ctx
                ran.append(ctx)
                return await self._onoff(label, vid, ctx)
            plan = await self.plan(label, vid, keys=keys)
            if sig is not None and plan["sig"] != sig:
                return {"replanned": await self.reviewed(label, plan)}
            if plan["ambiguous"]:
                raise Refused("ambiguous", "Two entities answer to one saved piece, so nothing was changed: " + ", ".join(plan["ambiguous"]))
            missing = [d for d in plan["missing"] if not (devmap or {}).get(d)]
            if not attended and not onoff_only:
                refuse = [r for r in plan["refuse"] if r["code"] != "device_gone" or missing]
                if refuse:
                    raise Refused("refused", self.refusal_text(plan, refuse))
            # (rc2, R08; rc3, C05, C08) what would refuse it part way, known before anything is written: room for the
            # automatic save, and for a copy of each piece it would delete
            if (no := await self.preflight(label, plan, extra=extra, choices=choices, by=by, attended=attended, devmap={k: v for k, v in (devmap or {}).items() if v})) is not None:
                raise no
            ctx = Context(user_id=context.user_id if context else None, parent_id=context.id if context else None)
            self._seen(label, ctx.id, "own")
            self._own_ctx[label] = ctx
            ran.append(ctx)
            # (rc14) from the board, a person ends this function's pause with it
            async with self.gw.batch("version.restore"):
                with self.pauses.ending(label if attended else None):
                    picked = {k: v for k, v in (devmap or {}).items() if v and dr.async_get(self.hass).async_get(v) is not None}
                    out = await self._apply(label, vid, plan, choices or {}, {**self.moves(label), **picked}, extra, by, ctx, attended)
            if picked and out.get("ok"):
                # kept for the function: picked once, not asked again for any of its versions
                await self.versions.set_fn(label, moves={**self.versions.fn_of(label).get("moves", {}), **{old: {"to": new} for old, new in picked.items()}})
            return out

    def refusal_text(self, plan: dict[str, Any], refuse: list[dict[str, Any]]) -> str:
        """Why a switch nobody reviews wasn't made, in words."""
        names = plan["names"]
        parts = []
        for r in refuse:
            who = ", ".join(str(names.get(k) or k) for k in r.get("items") or [])
            parts.append({
                "ambiguous": f"two entities answer to one saved piece ({who})",
                "yaml_differs": f"{who} is set up in YAML and differs from the version: the board never edits YAML",
                "yaml_gone": f"{who} was set up in YAML and isn't there any more",
                "entry_gone": f"{who} was set up through a form and is gone: it can't be made again here",
                "id_taken": f"the entity id of {who} is another thing's now",
                "held": f"{who} names an entity id that isn't the saved piece's any more",
                "blueprint_filled": f"{who} was saved before 0.38.0 without its blueprint, so it would no longer be made from it: save the version again, or make it active from the board",
                "device_gone": "a device its steps use is gone (" + ", ".join(r.get("devices") or []) + "): make the version active from the board once, to pick its replacement",
            }.get(r["code"], r["code"]))
        return f'"{plan["version"]["name"]}" wasn\'t made active, and nothing was changed: ' + "; ".join(parts)

    async def _apply(  # noqa: C901, PLR0912, PLR0913, PLR0915
        self, label: str, vid: str, plan: dict[str, Any], choices: dict[str, str], devmap: dict[str, str], extra: str | None, by: str, ctx: Context, attended: bool
    ) -> dict[str, Any]:
        version = await self.versions.async_get(label, vid)
        if version is None:
            raise Refused("not_found", "No such version")
        snap = version["snapshot"] or {}
        items = {k: it for k, it in (snap.get("items") or {}).items() if isinstance(it, dict) and item_kind(k, it)}
        ver_members = [k for k in snap.get("members") or [] if isinstance(k, str)]
        names, read, who = plan["names"], plan["_read"], plan["_who"]
        entries = await self.reader.helper_entries()
        rows: list[dict[str, Any]] = []
        notes: list[dict[str, Any]] = []

        def name(k: str) -> str:
            return str(names.get(k) or k)

        def fail(code: str, vk: str | None = None, state: str = "not", why: str = "", **data: Any) -> None:
            rows.append({"key": f"x{len(rows)}", "name": name(vk) if vk else None, "state": state, "code": code, "why": why, "vk": vk, "data": data})

        def said(vk: str) -> bool:
            return any(r["vk"] == vk for r in rows)

        # what's there now is kept first: when it's already a saved version nothing needs saving; when it isn't, it
        # is saved (making another version active never loses what's there)
        back = plan["saved_as"]
        if back is None and not (plan["is_active"] and plan["recovers"]):
            saved = await self.save(label, AUTO_NAME.replace("{name}", str(version.get("name") or "")), "", by, auto=True, before=str(version.get("name") or ""), context=ctx, keep={vid})
            back = {k: saved.get(k) for k in ("id", "name", "auto", "n", "before")}
        by_id = {e["entity_id"]: e for e in self.reader.ents()}

        def live_of(k: str) -> str | None:
            w = who.get(k)
            return w["id"] if w and w["state"] in ("same", "renamed", "byname") else None

        # the configs, helpers and form helpers, through the put-back engine: saved as the version has them, a
        # helper there now updated and one gone made again
        target: dict[str, Any] = {}
        now: dict[str, Any] = {}
        key_of: dict[str, str] = {}
        # (rc2, R11) and a piece the same as the version that names a device replaced: written with the new one
        mapped = self._mapped(plan, items, devmap)
        for k in [*plan["write"], *plan["recreate"], *mapped]:
            it = items[k]
            kind, dom = item_kind(k, it), it.get("dom") or domain_of(k)
            cfg = swap_devices(it["cfg"], devmap)
            live = live_of(k)
            live_reg = by_id.get(live) if live else None
            if kind == "config":
                key = f"{dom}:{live or k}"
                target[key] = {"dom": dom, "entity_id": live or k, "id": str((live_reg or {}).get("unique_id") or it["id"]), "cfg": cfg}
                # there now: written only over what the plan read
                if live and read.get(k) is not None:
                    now[key] = {"dom": dom, "entity_id": live, "id": target[key]["id"], "cfg": read[k]}
            elif kind == "helper":
                live_uid = (live_reg or {}).get("unique_id")
                live_uid = live_uid if live_uid is not None else it.get("id")
                there = bool(live) and self.reader.helper(dom, live_uid) is not None
                hid = str(live_uid if there else it["id"])
                key = f"helper:{dom}:{hid}"
                # with the entity id it had: made again, it gets that back before any config naming it is saved
                target[key] = {"dom": dom, "id": hid, "cfg": cfg, "entity_id": k}
                if there:
                    now[key] = {"dom": dom, "id": hid, "cfg": read.get(k), "entity_id": k}
            else:
                entry_id = (live_reg or {}).get("config_entry_id")
                key = f"entry:{entry_id}"
                if key in target:
                    key_of.setdefault(key, k)
                    continue
                target[key] = {"options": cfg}
                now[key] = {"options": read.get(k)}
            key_of[key] = k

        async def still(st: dict[str, Any]) -> bool:
            """Is what a write goes over still what the plan read? And one found gone, gone still?"""
            k = key_of[st["key"]]
            it = items[k]
            kind, dom = item_kind(k, it), it.get("dom") or domain_of(k)
            # (rc4, D06) who the config names, looked at again just before it is written: an entity renamed, or its
            # entity id given to another thing, since the plan was made (the snapshot and the automatic save take
            # a while) isn't written back pointing at the other thing
            if kind == "config" and self.reader.moved(plan.get("_idents"), (st.get("target") or {}).get("cfg")):
                return False
            cur = st.get("now")
            if not cur:
                if kind != "config":
                    return True
                tid = str(st["target"]["id"])
                return (await self.reader.stored(dom, tid)) is None and not any(
                    e["entity_id"].split(".", 1)[0] == dom and e["unique_id"] is not None and str(e["unique_id"]) == tid for e in self.reader.ents() if e["platform"] in (dom, "homeassistant")
                )
            if kind == "config":
                fresh = await self.reader.stored("scene", cur["id"]) if dom == "scene" else await self.reader.config_now(dom, cur["entity_id"])
                return same(fresh, cur["cfg"])
            if kind == "helper":
                return same(self.reader.helper(dom, cur["id"]), cur["cfg"])
            entry = self.hass.config_entries.async_get_entry(st["key"][6:])
            return entry is not None and same(plain(dict(entry.options)), cur.get("options"))

        steps = engine.plan(target, now)
        try:
            res = await engine.apply(steps, self.gw, engine.Context(still=still, record=lambda s: self.reader.step_record(s, "version", by), joins=[label], off=[key for key, k in key_of.items() if (items.get(k) or {}).get("on") is False], later=True))
        except Unread as err:
            raise Refused("unreadable", str(err)) from err
        for f in res["failed"]:
            k = key_of.get(f["key"])
            fail("stale_item" if f.get("code") == "stale" else "taken_item" if f.get("code") == "taken" else "failed", k, why=f["error"])
        for h in res["held"]:
            fail("held", key_of.get(h["key"]), "held", needs=[name(key_of.get(x) or x) for x in h["needs"]])
        for k in plan["held"]:
            needs = plan["holds"].get(k) or []
            fail("held" if any(t in needs for t in plan["taken"]) else "held_moved", k, "held", needs=needs)
        for k in plan["taken"]:
            fail("taken", None, "held", name=name(k), id=k)
        for k in plan["lost"]:
            fail("yaml_lost", k, "held", id=k)
        for k in plan["entry_gone"]:
            fail("entry_gone", k, "held", id=k)
        for n in res["notes"]:
            notes.append({**n, "vk": key_of.get(n["key"])})
        new_ids: dict[str, str] = {}
        for key, k in key_of.items():
            if key.startswith("helper:"):
                made = res["made"].get(f"{items[k]['dom']}:{key[key.rindex(':') + 1:]}")
                if made:
                    new_ids[k] = made
        # what came back, once Home Assistant has it
        for k in plan["recreate"]:
            it = items[k]
            uid, dom = new_ids.get(k) or it.get("id"), it.get("dom") or domain_of(k)
            if uid is not None:
                await self.gw.find(lambda x, dom=dom, uid=uid: x.domain == dom and x.platform in (dom, "homeassistant") and str(x.unique_id) == str(uid), 6)
        # who each of the version's pieces is now, read fresh: by its identity only (one made again, by the id it was
        # made under), never by what has its saved entity id. Not found: nothing is done to it
        devs = dr.async_get(self.hass)

        def fresh() -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
            ents = self.reader.ents()
            return ents, {e["entity_id"]: e for e in ents}

        reg, reg_by = fresh()
        # (rc4) who each entity id found below is meant to be: handed to the gateway with every change, which looks
        # again with nothing awaited before it (None: no identity to go by, only its entity id)
        meant: dict[str, tuple[Any, Any] | None] = {}

        def id_now(k: str) -> str | None:
            if k.startswith("device:"):
                return k if devs.async_get(k[7:]) is not None else None
            it = items.get(k)
            # (rc3, C01) a plain member by who it was, so the light that has its old entity id now is never labelled
            saved = self._saved(k, it, plan.get("_idents"))
            if k in new_ids:
                saved = {**saved, "id": new_ids[k], "yaml": False}
            r = identify(saved, reg, self.reader.has)
            eid = r["id"] if r["state"] in ("same", "renamed", "byname") else None
            if eid:
                known = r["state"] != "byname" and saved.get("id") not in (None, "")
                meant[eid] = (saved.get("platform") or platform_of(saved.get("dom") or domain_of(k)), str(saved["id"])) if known else None
            return eid

        def who_extra(k: str) -> tuple[Any, Any] | None:
            w = (plan["extra"].get(k) or {}).get("who")
            return (w[0], w[1]) if w and w[1] is not None else None

        # what each piece came to. Only what was put back (or needed nothing written) is put in the function, turned
        # on or off, given its value and settings: one held, refused, changed since the review or left is as it is
        # now, and so is whatever of the version names it (it would run against what wasn't put back)
        done_k = {key_of[key] for key in res["done"] if key in key_of}
        why: dict[str, str] = {}
        for f in res["failed"]:
            if (k := key_of.get(f["key"])) is not None:
                why[k] = ""
        for h in res["held"]:
            if (k := key_of.get(h["key"])) is not None:
                why[k] = ""
        for k in [*plan["held"], *plan["lost"], *plan["entry_gone"]]:
            why[k] = ""
        for st in steps:
            k = key_of.get(st["key"])
            if k and (st["how"] == "manual" or (st.get("tick") and k not in done_k)) and k not in why:
                why[k] = ""
        grew = True
        while grew:
            grew = False
            for k, it in items.items():
                if k in why or not it.get("cfg"):
                    continue
                on = [b for b in why if b != k and names_id(it["cfg"], b)]
                if on:
                    why[k] = ", ".join(name(b) for b in on)
                    grew = True

        def barred(k: str) -> bool:
            if k not in why:
                return False
            if why[k] and not said(k):
                fail("effects_held", k, "held", needs=why[k])
            return True

        # (rc16) those the function's label couldn't be put on: not turned on either, wherever they are now
        unjoined: set[str] = set()
        park = await self.parking_label(label)
        need_sync = list(dict.fromkeys([*plan["rejoin"], *plan["recreate"], *[k for k in plan["write"] if k in ver_members]]))
        for k in need_sync:
            if barred(k):
                continue
            eid = id_now(k)
            if not eid:
                if not said(k):
                    fail("verify_missing", k)
                continue
            try:
                # only a piece made again gets its old entity id back (one renamed in Home Assistant since keeps its
                # new one, which other things may use by now), and only while nothing else has it
                if not k.startswith("device:") and eid != k and k in plan["recreate"] and k not in plan["taken"] and not self.reader.has(k):
                    try:
                        was = eid
                        eid = await self.gw.entity_update(eid, {"new_entity_id": k}, who=meant.get(eid))
                        meant[eid] = meant.get(was)
                    except Refused as err:
                        if err.code in engine.FATAL:
                            raise
                if k.startswith("device:"):
                    await self.gw.relabel("device", k[7:], add={label})
                elif k in plan["rejoin"] or k in plan["recreate"] or eid != k or label not in (reg_by.get(eid) or {}).get("labels", ()) or k in plan["unpark"]:
                    await self.gw.relabel("entity", eid, add={label}, remove={park} if park else set(), who=meant.get(eid))
            except Refused as err:
                if err.code in engine.FATAL:
                    raise
                unjoined.add(k)
                fail("failed", k, why=self.stays_off(str(err), eid))
        # (rc18) what was made off gets its own config last, now that it is in the function
        for key, o in res["open"].items():
            k = key_of.get(key, key)
            if k in unjoined or barred(k):
                res["wrote"].pop(key, None)
                why.setdefault(k, "")
                continue
            try:
                await self.gw.config_finish(o["dom"], o["key"], o["cfg"], o["first"], joins=o["joins"] or [], off=o["off"])
            except Refused as err:
                if err.code in engine.FATAL:
                    raise
                res["wrote"].pop(key, None)
                fail("failed", k, why=str(err))
                why[k] = ""
        # who each is, read again before anything is switched: one made again and given its entity id back above is
        # there now, not under the id it was made with
        reg, reg_by = fresh()
        # what was added since and is shared only leaves the function, while it is still the thing reviewed
        for x in plan["shared"]:
            try:
                left, _ = await self._extra_still(x["k"], plan["extra"].get(x["k"]), False)
                if left:
                    fail(left, None, name=name(x["k"]))
                    continue
                await self.gw.relabel("entity", x["k"], remove={label}, who=who_extra(x["k"]))
            except (Refused, Unread) as err:
                if getattr(err, "code", "") in engine.FATAL:
                    raise
                fail("failed", None, why=str(err), name=name(x["k"]))
        # what was added since: parked, taken out of the function, or deleted (kept first), as chosen. Done only to
        # the thing the review listed, read again just before; and never to something shared by now
        uses_now: Uses | None = None
        parked: list[str] = []
        deleted: list[dict[str, Any]] = []
        default = extra if extra in EXTRA_CHOICES else plan["extra_default"]
        for k in plan["added"]:
            if k.startswith("device:"):
                try:
                    await self.gw.relabel("device", k[7:], remove={label})
                except Refused as err:
                    if err.code in engine.FATAL:
                        raise
                    fail("failed", None, why=str(err), name=name(k))
                continue
            logic = plan["kinds"].get(k) == "logic"
            act = (choices.get(k) if choices.get(k) in EXTRA_CHOICES else default) if logic else EXTRA_LEAVE
            try:
                left, e = await self._extra_still(k, plan["extra"].get(k), True)
                if left:
                    fail(left, None, name=name(k))
                    continue
                if act != EXTRA_LEAVE:
                    if uses_now is None:
                        uses_now = await self.reader.uses()
                    shared_now = self._shared(k, label, set(self.reader.members(label)), uses_now, reg_by)
                    if shared_now:
                        fail("added_shared_now", None, name=name(k), shared=shared_now)
                        continue
                if act == EXTRA_DELETE and EXTRA_DELETE not in (plan["allowed"].get(k) or ()):
                    # it can't come back whole from a copy (set up in YAML, or through a form): parked instead
                    act = EXTRA_PARK
                    notes.append({"key": k, "vk": None, "name": name(k), "why": "parked_not_deleted"})
                if act == EXTRA_LEAVE:
                    await self.gw.relabel("entity", k, remove={label}, who=who_extra(k))
                elif act == EXTRA_PARK:
                    await self.park(label, k, ctx, who=who_extra(k))
                    parked.append(k)
                else:
                    kid = await self._delete_piece(k, e or {}, label, "version", by)
                    deleted.append({"k": k, "name": name(k), "kept": kid})
            except (Refused, Unread) as err:
                if getattr(err, "code", "") in engine.FATAL:
                    raise
                fail("failed", None, why=str(err), name=name(k))
        # on and off as the version has them: each by who it is now, and only what was put back; once what was saved
        # is what Home Assistant runs (one turned on or off while it is being put in the old one's place isn't turned)
        await self._landed(res["wrote"], target)
        # (rc3, C09) an automation or script the version has enabled and the registry has switched off now: enabled
        # first, and loaded (Home Assistant loads one enabled only on a reload of its kind), so it can be turned on or
        # off and read back. One the version has switched off is switched off last, with its other settings
        reg, reg_by = fresh()
        woke: dict[str, list[tuple[str, str, str]]] = {}
        for k in plan["reg"]:
            dom = items[k].get("dom") or domain_of(k)
            eid = id_now(k) if not barred(k) and dom in ("automation", "script") else None
            e = reg_by.get(eid) if eid else None
            if e is None or items[k]["reg"].get("disabled_by") is not None or self.reader.reg_settings(e).get("disabled_by") != "user":
                continue
            try:
                await self.gw.entity_update(eid, {"disabled_by": None}, who=meant.get(eid))
                woke.setdefault(dom, []).append((k, eid, str(e.get("unique_id"))))
            except Refused as err:
                if err.code in engine.FATAL:
                    raise
                fail("reg_fail", k, why=str(err))
        loading: dict[str, tuple[str, str]] = {}
        for dom, woken in woke.items():
            try:
                await self.gw.action(dom, "reload", None, ctx, who=None)
            except Refused as err:
                if err.code in engine.FATAL:
                    raise
                for k, _eid, _uid in woken:
                    fail("reg_fail", k, why=str(err))
                    why[k] = ""
                continue
            for k, eid, uid in woken:
                if dom == "automation":
                    loading[k] = (eid, uid)
        # (rc4, D07) every automation the switch wrote, made again or enabled comes up as its `initial_state` says,
        # or as it was: each is waited for (the same thing, loaded), and then every automation the version says is
        # on or off is looked at as it is now, not as it was when the plan was made
        wrote_k = {key_of[key] for key in res["wrote"] if key in key_of}
        reg, reg_by = fresh()
        for k in dict.fromkeys([*wrote_k, *plan["recreate"]]):
            it = items.get(k) or {}
            # (one switched off in the registry isn't loaded at all: nothing to wait for)
            if (it.get("dom") or domain_of(k)) == "automation" and k not in why and k not in loading and (eid := id_now(k)) and meant.get(eid) and not (reg_by.get(eid) or {}).get("disabled_by"):
                loading[k] = (eid, str(meant[eid][1]))
        for k, (eid, uid) in loading.items():
            # (rc4, D02) not loaded in time, or another thing at its entity id by now: nothing more is done to it
            ready = await self._ready(eid, uid, "automation")
            if ready != "ok":
                fail("verify_missing" if ready == "timeout" else "moved_since", k, why="Home Assistant hadn't loaded it in time" if ready == "timeout" else "Another thing has its entity id now")
                why[k] = ""
        reg, reg_by = fresh()
        # (rc11) each automation the version says is on or off is a decision (pause.py): carried out now for what no
        # pause holds, waiting for the rest. Asked from the board, a person ends this function's pause first; another
        # function's pause still holds what it has
        ons: dict[str, bool] = {}
        key_at: dict[str, str] = {}
        for k, on in self._says(items, plan):
            planned = k in plan["on"] or k in plan["off"]
            if k in why:
                if planned:
                    barred(k)
                continue
            eid = id_now(k)
            if not eid:
                if planned and not said(k):
                    fail("verify_missing", k)
                continue
            if (reg_by.get(eid) or {}).get("disabled_by") or (on and k in unjoined):
                continue
            ons[eid], key_at[eid] = on, k
        dec = await self.pauses.decided(label, ons, attended=attended, by=by, context=ctx)
        for eid in dec["failed"]:
            fail("onoff_fail", key_at[eid], why=self.stays_off(f"It isn't {'on' if ons[eid] else 'off'}", eid))
        waits, elsewhere = list(dec["waits"]), dict(dec["elsewhere"])
        released = [*dec["released"]]
        # each setting's value, and each piece's registry settings
        for k in plan["values"]:
            if barred(k):
                continue
            eid = id_now(k)
            if not eid:
                if not said(k):
                    fail("verify_missing", k)
                continue
            try:
                await self.gw.set_value(eid, items[k]["value"], ctx, who=meant.get(eid))
            except Refused as err:
                if err.code in engine.FATAL:
                    raise
                fail("value_fail", k, why=str(err))
        reg, reg_by = fresh()
        for k in plan["reg"]:
            if barred(k):
                continue
            eid = id_now(k)
            if not eid or eid not in reg_by:
                if not said(k):
                    fail("verify_missing", k)
                continue
            try:
                if fields := self._reg_fields(items[k]["reg"], reg_by[eid]):
                    await self.gw.entity_update(eid, fields, who=meant.get(eid))
            except Refused as err:
                if err.code in engine.FATAL:
                    raise
                fail("reg_fail", k, why=str(err))
        for k in plan["value_left"]:
            notes.append({"key": k, "vk": k, "name": name(k), "why": "value_left"})
        # its saved checks, and the board as it was laid out (over the layout the review was made on: one moved
        # meanwhile is left, and said)
        board = self._board()
        if plan["checks"] and getattr(board, "checks", None) is not None:
            # (looked at and written with nothing awaited between: no other save can come in between the two)
            if board.checks.rev(label) != plan.get("_checks_rev"):
                fail("checks_left", None, why="The saved checks were changed since this was reviewed, so they were left as they are now")
            else:
                kept = change(self.hass, board, [{"op": "checks", "label": label, "to": snap.get("checks") or []}], strict=False)
                if not kept["done"]:
                    fail("checks_fail", None, why=why_not(kept))
        if snap.get("layout"):
            layouts = (board.data or {}).get("layouts") or {}
            live = plain(layouts[label]) if isinstance(layouts.get(label), dict) else None
            aside = {k: live[k] for k in LAYOUT_ASIDE if k in live} if live else {}
            if layout_moved(plan["liveLayout"], live):
                fail("layout_left", None)
            else:
                # (a version from before rc9 may keep a pause in its layout: never taken from it)
                laid = change(self.hass, board, [{"op": "layout", "label": label, "to": {**{k: v for k, v in plain(snap["layout"]).items() if k not in (*LAYOUT_ASIDE, *PAUSE_KEYS)}, **aside}}])
                if not laid["done"]:
                    fail("layout_left", None, why=why_not(laid))
        # is the function what the version is, now? Every piece it meant to put back is looked for by who it is and
        # read again; one that never came back, or isn't as the version has it, means it isn't active
        skip = {"yaml": plan["yaml"], "held": plan["held"], "lost": plan["lost"], "entry_gone": plan["entry_gone"], "value_left": plan["value_left"], "waits": waits}
        unmet: set[str] = set()
        try:
            checked = await self.verify(label, snap, skip, devmap, new_ids, settle=True)
            for bad in checked["bad"]:
                unmet.add(bad["k"])
                if not said(bad["k"]):
                    fail("verify_" + bad["why"], bad["k"])
        except (Refused, Unread) as err:
            fail("verify_unread", None, why=str(err))
        failed = [r for r in rows if r["state"] in ("not", "held", "unknown")]
        noted = True
        if failed and back and back.get("id") and back["id"] != vid:
            # (rc4, F5) part of it not made: what was there before is the version just saved (or the one it stood
            # on), and Go back is the way to it, from Home Assistant too
            await self.versions.set_fn(label, prev=back["id"])
        if not failed:
            now_snap = await self.now(label)
            # (rc2, R10) which version it is now and the one to go back to, in one write: both or neither
            prev = back["id"] if back and back.get("id") and back["id"] != vid else None
            noted = bool(await self.versions.set_active(label, vid, ver_print(now_snap, 2 if (version.get("fmt") or 1) >= 2 else 1), prev=prev))
        # all of it as rows: what the engine did, with what this run said of the rest
        mine = []
        for r in engine.result(steps, res):
            k = key_of.get(r["key"])
            if r["state"] == "done" and k in unmet:
                continue
            if r["state"] != "done" and any(x["vk"] == k for x in rows):
                continue
            mine.append({"key": r["key"], "name": name(k) if k else r["name"], "state": r["state"], "code": r.get("code") or ("failed" if r["state"] == "not" else ""), "why": r["why"], "vk": k, "data": {"needs": r["needs"]}})
        # (0.39.0b5) what was written that another function has too: said with the switch, whoever asked for it (a person
        # was warned in the dialog; Home Assistant's own switch had nobody to warn), and the other function is told why
        # it will be found edited
        wrote = done_k - {r["vk"] for r in [*rows, *mine] if r.get("state") != "done"}
        shared = [{"name": name(x["k"]), "fns": x["why"]["fns"], "labels": x["why"].get("labels") or []} for x in plan.get("writeShared") or [] if x["why"].get("code") == "also_in" and x["k"] in wrote]
        for other in sorted({lab for x in shared for lab in x["labels"]}):
            changes.because(self.hass, other, function=self.reader.name_of_label(label), version=(plan["version"] or {}).get("name"), pieces=[x["name"] for x in shared if other in x["labels"]])
        out = {
            "ok": not failed,
            "active": not failed and noted,
            "noted": noted,
            # (rc9) what waits for Resume (a pause someone holds), and the holds a person's switch let go
            "waits": waits,
            "elsewhere": {x: self.reader.name_of_label(f) for x, f in elsewhere.items()},
            "released": self.hold_names([h for h in released if h != PERSON]),
            "version": plan["version"],
            "back": back,
            "rows": [*rows, *mine],
            "notes": notes,
            "parked": parked,
            "deleted": deleted,
            "ids": new_ids,
            "skip": skip,
            "warn": plan["warn"],
            "shared": [{"name": x["name"], "fns": x["fns"]} for x in shared],
            # (rc2, R10) all of it made, but which version it is now (and the way back) couldn't be written down
            "warning": None if failed or noted else "It was all made as the version has it, but which version the function is now couldn't be written, so Go back and the Version entity don't know it",
        }
        self.last[label] = {"at": int(time.time() * 1000), **{k: out[k] for k in ("ok", "active", "version", "back")}, "by": by, "failed": len(failed)}
        self._notify({"what": "versions", "label": label})
        self._notify({"what": "switch", "label": label, "version": vid, "ok": out["ok"], "by": by})
        return out
