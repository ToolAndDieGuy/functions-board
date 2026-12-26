"""One piece deleted, with a copy kept first, and made again from that copy (0.38.0).

The board's Delete, a parked piece deleted, a piece set up in YAML copied into Home Assistant's own storage, and Undo of a
delete. The copies are kept.py's. Part of `Switch` (switching.py)."""

from __future__ import annotations

from typing import Any

from homeassistant.core import Context
from homeassistant.helpers import area_registry as ar, category_registry as cr, label_registry as lr

from . import engine, unfinished
from .const import HELPER_COLLECTIONS
from .gateway import VALUE_ACTIONS, Refused
from .identity import domain_of
from .prints import same
from .reader import CONFIG_DOMAINS, Unread, plain
from .version_rules import same_value

# an entity's registry settings as a kept copy has them
ENTITY_KEPT = ("entity_id", "platform", "unique_id", "name", "icon", "area_id", "labels", "categories")


class Deletes:
    """One piece deleted, and made again."""

    async def _piece_copy(self, key: str, e: dict[str, Any], label: str | None, cause: str, by: str) -> tuple[str, str, dict[str, Any]]:
        """The copy kept of one piece of logic before it is deleted: (config or helper, its id, the copy). Read only."""
        dom = domain_of(key)
        if dom in CONFIG_DOMAINS:
            if dom == "automation":
                cid = (self.reader.live_config(dom, key) or {}).get("id")
            else:
                cid = e.get("unique_id") or (key[7:] if dom == "script" else None)
            cfg = await self.reader.stored(dom, str(cid)) if cid is not None else None
            if cfg is None:
                raise Refused("invalid", "It is set up in YAML, so it can't be deleted here")
            item = {"dom": dom, "entity_id": key, "id": str(cid), "cfg": cfg}
            return "config", str(cid), self.reader.record(dom, f"{dom}:{key}", item, entity_id=key, cause=cause, by=by, label=label)
        if dom in HELPER_COLLECTIONS and e.get("platform") == dom and e.get("unique_id") is not None:
            cfg = self.reader.helper(dom, e["unique_id"])
            if cfg is None:
                raise Refused("invalid", "It is set up in YAML, so it can't be deleted here")
            hid = str(e["unique_id"])
            return "helper", hid, self.reader.record("helper", f"helper:{dom}:{hid}", {"dom": dom, "id": hid, "cfg": cfg, "entity_id": key}, entity_id=key, cause=cause, by=by, label=label)
        raise Refused("invalid", "It can't be deleted here")

    async def _delete_piece(self, key: str, e: dict[str, Any], label: str | None, cause: str, by: str) -> str:
        """Delete one piece of logic from Home Assistant, its copy kept first; the copy's id."""
        how, pid, record = await self._piece_copy(key, e, label, cause, by)
        dom = domain_of(key)
        if how == "config":
            return await self.gw.config_delete(dom, pid, record)
        return await self.gw.helper_delete(dom, pid, record)

    # ---------- one item deleted, from the board (0.38.0, step 2)

    async def delete_item(self, entity_id: str, *, cause: str, label: str | None = None, by: str = "") -> dict[str, Any]:
        """Delete an automation, script, scene or helper from Home Assistant, its copy kept first (kept.py): what the
        board's Delete does, and what its Undo makes again from the copy (`restore_kept`). A helper set up through a
        form is deleted with a copy of its settings too, though it can't be made again here."""
        return await self.gw.whole(self._delete_item(entity_id, cause=cause, label=label, by=by), "delete")

    async def delete_parked(self, label: str, entity_id: str, *, by: str = "") -> dict[str, Any]:
        """A parked piece deleted from Home Assistant, a copy kept first. (rc13, an audit: A09) As any delete: a piece
        of work of its own, a helper set up through a form too, and looked at once its turn has come: one put back in
        its function while this waited for a switch to finish was deleted all the same."""

        async def run() -> dict[str, Any]:
            self.gw.ready()
            async with self.gw.lock(), self.gw.batch("parked.delete"):
                lid = await self.parking_label(label)
                e = self.reader.ent(entity_id)
                if e is None or not lid or lid not in e["labels"]:
                    raise Refused("not_found", "It isn't parked for this function")
                return await self._delete_item_now(entity_id, cause="park", label=label, by=by)

        return await self.gw.whole(run(), "delete")

    async def _delete_item(self, entity_id: str, *, cause: str, label: str | None, by: str) -> dict[str, Any]:
        self.gw.ready()
        async with self.gw.lock():
            return await self._delete_item_now(entity_id, cause=cause, label=label, by=by)

    async def _delete_item_now(self, entity_id: str, *, cause: str, label: str | None, by: str) -> dict[str, Any]:
        e = self.reader.ent(entity_id) or {}
        entries = await self.reader.helper_entries()
        if e.get("config_entry_id") in entries:
            entry = entries[e["config_entry_id"]]
            item = {
                "domain": entry.domain,
                "title": entry.title,
                "data": plain(dict(entry.data)),
                "options": plain(dict(entry.options)),
                "entities": sorted(x["entity_id"] for x in self.reader.ents() if x["config_entry_id"] == entry.entry_id),
            }
            kid = await self.gw.entry_delete(entry.entry_id, self.reader.record("entry", f"entry:{entry.entry_id}", item, entity_id=entity_id, cause=cause, by=by, label=label))
        else:
            kid = await self._delete_piece(entity_id, e, label, cause, by)
        self._notify({"what": "kept", "label": label})
        return {"kept": kid}

    # ---------- a piece set up in YAML, moved into Home Assistant's own storage

    async def yaml_copy(self, label: str | None, entity_id: str, *, by: str = "") -> dict[str, Any]:
        """The first step of moving an automation or a script set up in YAML into Home Assistant's own storage, where
        a version can write it: a copy of it kept, as it is now (its config, its registry settings, whether it is on).
        Nothing is changed and nothing is deleted: the YAML is the person's own to take out, and the board never
        edits it. Once it is gone from there (reloaded), `restore_kept` makes it again from the copy, under the same
        id, so it is the same automation to Home Assistant and to every version that holds it."""
        self.gw.ready()
        dom = domain_of(entity_id)
        if dom not in ("automation", "script"):
            raise Refused("invalid", "Only an automation or a script set up in YAML can be moved this way")
        e = self.reader.ent(entity_id) or {}
        try:
            cfg = self.reader.live_config(dom, entity_id)
        except Unread as err:
            raise Refused("unreadable", str(err)) from err
        if cfg is None:
            raise Refused("not_found", "There is no such automation or script")
        if dom == "automation":
            cid = str(cfg["id"]) if cfg.get("id") not in (None, "") else None
        else:
            cid = str(e["unique_id"]) if e.get("unique_id") is not None else entity_id.split(".", 1)[1]
        if cid is None:
            raise Refused("no_id", "It has no id, so Home Assistant couldn't keep it as the same automation: give it an id in your YAML first")
        if await self.reader.stored(dom, cid) is not None:
            raise Refused("invalid", "It is in Home Assistant's own storage already")
        # (one copy a piece: an older one of it is let go once the new one is kept)
        older = [r["id"] for r in self.kept.list() if r.get("cause") == "yaml" and r.get("entity_id") == entity_id]
        item = {"dom": dom, "entity_id": entity_id, "id": cid, "cfg": cfg}
        kid = await self.kept.add({**self.reader.record(dom, f"{dom}:{entity_id}", item, entity_id=entity_id, cause="yaml", by=by, label=label)})
        for old in older:
            await self.kept.drop(old)
        self._notify({"what": "kept", "label": label})
        return {"kept": kid, "name": self.reader.name_of(entity_id), "id": cid}

    # ---------- (0.39.0) what was deleted outside the board, made again from what the change log kept of it

    async def remake_logged(self, label: str, row: str, entity_id: str, *, by: str = "") -> dict[str, Any]:
        """A piece of a function that was deleted (in Home Assistant's own editor, say), as the function's change log has it
        from before (fnlog.py): made again the way anything deleted is, from a kept copy (restore_kept), so it gets every
        check that has. The copy is made of the log's piece and its function's label; it stays when it can't be made again."""
        log = getattr(self._board(), "log", None)
        change = (await log.change(label, row)) if log is not None else None
        pair = (change or {}).get(entity_id)
        before = pair[0] if isinstance(pair, list) and len(pair) == 2 and pair[1] is None else None
        if not isinstance(before, dict) or before.get("cfg") is None or before.get("id") is None or before.get("yaml"):
            raise Refused("not_found", "Nothing is kept of it to make it again from")
        if self.reader.ent(entity_id) is not None or self.hass.states.get(entity_id) is not None:
            raise Refused("taken", "Something is there under its entity id")
        dom, hid = domain_of(entity_id), str(before["id"])
        if dom in CONFIG_DOMAINS:
            rec = self.reader.record(dom, f"{dom}:{entity_id}", {"dom": dom, "entity_id": entity_id, "id": hid, "cfg": before["cfg"]}, cause="log", by=by, label=label, name=before.get("name"))
        elif dom in HELPER_COLLECTIONS:
            rec = self.reader.record("helper", f"helper:{dom}:{hid}", {"dom": dom, "id": hid, "cfg": before["cfg"], "entity_id": entity_id}, cause="log", by=by, label=label, name=before.get("name"))
        else:
            raise Refused("manual", "It can't be made again here")
        # (who it was, and that it was this function's: it comes back in it)
        rec.update(entity_id=entity_id, entity={"platform": dom, "unique_id": hid, "name": None, "icon": None, "area_id": None, "labels": [label], "categories": {}})
        kid = await self.kept.add(rec)
        return await self.restore_kept(kid, by=by)

    # ---------- what was deleted, made again from its kept copy

    async def restore_kept(self, kid: str, *, by: str = "", context: Context | None = None, ids: dict[str, str] | None = None) -> dict[str, Any]:
        """Make again what the engine deleted, from the copy it kept: its config or settings (a helper under its old
        entity id, while nothing else has it), its registry settings and the labels that are still there, its value,
        and an automation off when it was off. The copy is let go once all of it is back.
        ids: labels and categories made again under new ids since it was deleted (a function deleted with its items,
        undone): {old id: new id}, so it gets its function's label and category back."""
        return await self.gw.whole(self._restore_kept(kid, by=by, context=context, ids=ids), "kept copy")

    async def _restore_kept(self, kid: str, *, by: str = "", context: Context | None = None, ids: dict[str, str] | None = None) -> dict[str, Any]:
        async with self.gw.lock():
            return await self._restore_kept_now(kid, by=by, context=context, ids=ids)

    async def _restore_kept_now(self, kid: str, *, by: str = "", context: Context | None = None, ids: dict[str, str] | None = None) -> dict[str, Any]:  # noqa: C901, PLR0912, PLR0915
        ids = ids or {}
        rec = self.kept.get(kid)
        if rec is None:
            raise Refused("not_found", "No such copy")
        kind, key, item = rec["kind"], rec["key"], rec["item"]
        labels = lr.async_get(self.hass)
        # (rc4) who each entity holding the label or category was (a copy from before has only their entity ids)
        held_by = rec.get("holders_who") if isinstance(rec.get("holders_who"), dict) else {}

        def holder(h: str) -> tuple[Any, Any] | None:
            w = held_by.get(h)
            return (w.get("platform"), w.get("id")) if isinstance(w, dict) and w.get("id") is not None else None

        async with self.gw.batch("kept.restore"):
            if kind == "label":
                lid = await self.gw.label_create({k: item.get(k) for k in ("name", "icon", "color", "description")})
                left = []
                for h in rec.get("holders") or []:
                    try:
                        if h.startswith("device:"):
                            await self.gw.relabel("device", h[7:], add={lid})
                        elif h.startswith("area:"):
                            area = ar.async_get(self.hass).async_get_area(h[5:])
                            if area is None:
                                raise Refused("not_found", "gone")
                            await self.gw.registry_labels("area", h[5:], set(area.labels) | {lid})
                        else:
                            await self.gw.relabel("entity", h, add={lid}, who=holder(h))
                    except Refused as err:
                        if err.code in engine.FATAL:
                            raise
                        left.append(h)
                await self.kept.drop(kid)
                return {"ok": True, "label_id": lid, "left": left, "rows": []}
            if kind == "category":
                scope = key.split(":")[1]
                cid = await self.gw.category_create(scope, {"name": item.get("name"), "icon": item.get("icon")})
                left = []
                for h in rec.get("holders") or []:
                    try:
                        await self.gw.entity_update(h, {"categories": {scope: cid}}, who=holder(h))
                    except Refused as err:
                        if err.code in engine.FATAL:
                            raise
                        left.append(h)
                await self.kept.drop(kid)
                return {"ok": True, "category_id": cid, "left": left, "rows": []}
            if kind not in CONFIG_DOMAINS and kind != "helper":
                raise Refused("manual", "A helper set up through a form can't be made again here: its settings are in the copy, to set it up again in Home Assistant")
            dom = item.get("dom") or kind
            # (rc18) an automation not finished says itself which copy it is made from, so nothing is noted of it here; of
            # a script, a scene or a helper, what was made again only in part is noted on the copy
            mine = kind == "automation" and ((unfinished.read(await self.reader.stored(dom, item.get("id"))) or {}).get("of") == kid)
            made = {"unique_id": str(item.get("id")), "settings": False} if mine else rec.get("made") if kind != "automation" and isinstance(rec.get("made"), dict) else None
            # (rc15: by who it is; it may have been renamed since)
            again = next((e for e in self.reader.ents() if domain_of(e["entity_id"]) == dom and e["platform"] in (dom, "homeassistant") and str(e["unique_id"]) == str(made.get("unique_id"))), None) if made else None
            rows: list[dict[str, Any]] = []
            notes: list[Any] = []
            if made and again is not None:
                # (rc2, R06) made again before, its state not: only what is left, on that same thing
                now_id = again["entity_id"]
                left, theirs = await self._kept_left(rec, made, now_id, ids)
                rows = [r for r in left if r["state"] != "done"]
                ok = not rows
                made = {**made, "entity_id": now_id, "settings": not any(r["kind"] == "entity" for r in rows)}
                notes = [{"key": "entity", "name": rec.get("name"), "why": "kept_theirs", "fields": theirs}] if theirs else []
            else:
                there = (await self.reader.stored(dom, item.get("id"))) if kind in CONFIG_DOMAINS else self.reader.helper(dom, item.get("id"))
                if there is not None:
                    raise Refused("taken", "Something is there under its id again, so the copy wasn't put over it")
                # (a copy made to move it out of YAML: while Home Assistant still runs the YAML one, making it again
                # would be two automations under one id)
                if kind in ("automation", "script") and rec.get("entity_id") and self.reader.live_config(kind, rec["entity_id"]) is not None:
                    raise Refused("yaml_there", "It is still set up in YAML: take it out of your YAML file and reload, then make it again from the copy")
                # (rc4, D03) what its config names, by who each was when it was deleted: one renamed since, or whose
                # entity id is another thing's now, would have it made again pointing at the other thing (or at
                # nothing), and running. Not made again: the copy stays, and says which
                if away := self.reader.moved(rec.get("names"), item.get("cfg")):
                    raise Refused("names_moved", f"It names {', '.join(away)}, which {'is' if len(away) == 1 else 'are'}n't what {'it was' if len(away) == 1 else 'they were'} when this was deleted (renamed since, or another thing has that entity id now), so it wasn't made again. Its copy is kept: its config is in it")
                eid0 = rec.get("entity_id")
                target: dict[str, Any] = {key: item, **self._kept_settings(rec, ids)}
                now: dict[str, Any] = {}
                if eid0 and (cur := self.reader.ent(eid0)) is not None:
                    # (something has its entity id now: the engine tells whether it is the same thing)
                    now[f"entity:{eid0}"] = {f: cur.get(f) for f in ENTITY_KEPT}
                steps = engine.plan(target, now)
                if dom == "automation":
                    # (rc14) said at once where it would come on into a pause: nothing is made, and the copy stays
                    await self.pauses.may_load(str(item.get("id")), item.get("cfg"), (target.get(f"entity:{eid0}") or {}).get("labels") or [], of=kid)
                # (its settings go back on once it is made again, whether or not they differ from a new entity's)
                res = await engine.apply(steps, self.gw, engine.Context(off=[key] if rec.get("on") is False else [], of=kid))
                rows, notes = engine.result(steps, res), res["notes"]
                uid = res["made"].get(f"{dom}:{item.get('id')}") or item.get("id")
                found = await self.gw.find(lambda x: x.domain == dom and x.platform in (dom, "homeassistant") and str(x.unique_id) == str(uid), 6)
                now_id = found.entity_id if found is not None else None
                ok = not res["failed"] and not res["held"] and now_id is not None
                # (rc15) its settings too are noted done or not: trying again gives it those it didn't get
                made = {"entity_id": now_id, "unique_id": str(uid), "settings": all(r["state"] == "done" for r in rows if r["kind"] == "entity")} if now_id is not None else None
            eid = rec.get("entity_id")
            if ok:
                # (rc2, R06) its state, then read back: the copy goes only once all of it is as it was. One that
                # couldn't be put back keeps the copy, with what was made noted, so trying again does only what's left
                state = (rec.get("state") or {}).get("state")
                want_value = dom in VALUE_ACTIONS and state not in (None, "unavailable", "unknown")
                # (rc3, C02) on or off, whichever the copy knows (an automation whose `initial_state` says otherwise
                # comes up as that); one the copy doesn't know is left as it comes up
                want_on = rec.get("on") if dom == "automation" and isinstance(rec.get("on"), bool) else None
                held_off = False
                # (rc3, C03) Home Assistant loads what it made a moment after its registry entry is there: wait for
                # the same thing to be there with a state before anything is set on it, never on another that took
                # its entity id meanwhile
                ready = await self._ready(now_id, str((made or {}).get("unique_id")), dom) if (want_value or want_on is not None) else "ok"
                try:
                    if ready == "moved":
                        raise Refused("moved", "Something else has its entity id now, so nothing was set on it")
                    if ready == "timeout":
                        raise Refused("not_ready", "It was made again, but Home Assistant hadn't loaded it yet, so its state wasn't set: try again")
                    meant = (None, (made or {}).get("unique_id")) if (made or {}).get("unique_id") is not None else None
                    if want_value:
                        await self.gw.set_value(now_id, state, context, who=meant)
                    if want_on is not None:
                        # (rc11) a decision like any other: it waits while a pause holds what was made
                        self.gw.meant(now_id, meant)
                        dec = await self.pauses.decided(rec.get("label") or "", {now_id: want_on}, attended=False, by=by, context=context)
                        held_off = now_id in dec["waits"]
                        if now_id in dec["failed"]:
                            raise Refused("failed", dec["why"] or f"It isn't {'on' if want_on else 'off'}")
                except Refused as err:
                    if err.code in engine.FATAL:
                        raise
                    ok = False
                    rows.append({"key": "state", "name": rec.get("name"), "kind": dom, "state": "not", "why": str(err), "code": err.code, "note": "", "needs": [], "id": None, "now": now_id})
                if ok and not await self._until(lambda: (not want_value or same_value(self.reader.value(now_id), state)) and (want_on is None or self.reader.is_on(now_id) is (want_on and not held_off))):
                    ok = False
                    rows.append({"key": "state", "name": rec.get("name"), "kind": dom, "state": "unknown", "why": "It was made again, but isn't as it was (on or off, or its value)", "code": "state_differs", "note": "", "needs": [], "id": None, "now": now_id})
                if not ok and dom == "automation":
                    # (rc18; rc19: whatever the reason) all of it is made, and how it is to be is decided (Pause.finished,
                    # if not here): that is asked again by itself, and the Pause switch says so meanwhile. The copy has
                    # nothing left to give, and kept, it could only say that something is there under its id
                    notes.append({"key": "state", "name": rec.get("name"), "why": "onoff_later", "said": rows.pop()["why"]})
                    ok = True
                if ok:
                    await self.kept.drop(kid)
            # (rc13, an audit: M07) what was made is noted whichever step failed, its settings too: trying again then does
            # what's left on it. Not noted, it was refused as taken (a config) or made a second time (a helper)
            if not ok and made and kind != "automation":
                await self.kept.note(kid, made=made)
        if rec.get("label"):
            self._notify({"what": "parking", "label": rec["label"]})
        return {"ok": ok, "entity_id": now_id, "was": eid, "rows": rows, "notes": notes}

    def _kept_settings(self, rec: dict[str, Any], ids: dict[str, str], entity_id: str | None = None) -> dict[str, Any]:
        """A kept copy's registry settings as a step's target (none kept: nothing). entity_id: where it is now."""
        eid, ent = entity_id or rec.get("entity_id"), rec.get("entity")
        if not eid or not ent or not ent.get("platform") or ent.get("unique_id") is None:
            return {}
        labels = lr.async_get(self.hass)
        return {f"entity:{eid}": {
            **{f: ent.get(f) for f in ("platform", "unique_id", "name", "icon", "area_id")}, "entity_id": eid,
            "labels": [x for x in (ids.get(lab, lab) for lab in ent.get("labels") or []) if labels.async_get_label(x) is not None],
            "categories": {s: c for s, c in ((s, ids.get(c, c)) for s, c in (ent.get("categories") or {}).items()) if c in (cr.async_get(self.hass).categories.get(s) or {})},
        }}

    def stays_off(self, why: str, entity_id: str | None) -> str:
        """(rc16) Why something of it failed, and that it is off till it is finished, where it is."""
        more = self.pauses.why_unfinished(entity_id) if entity_id else None
        return why if more is None or "stays off" in why else f"{why.rstrip('.')}. {more}" if why else more

    @staticmethod
    def _kept_merged(target: dict[str, Any], cur: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
        """(rc16) A copy's settings onto what a first try made without them: each goes back, but where it has another by
        now, someone gave it that, and theirs stays (labels: both). → (what to set, [what was left as theirs])"""
        out = dict(target)
        theirs = [f for f in ("name", "icon", "area_id") if cur.get(f) and cur.get(f) != target.get(f)]
        out.update({f: cur.get(f) for f in theirs})
        out["labels"] = sorted({*(cur.get("labels") or []), *(target.get("labels") or [])})
        out["categories"] = {**(target.get("categories") or {}), **(cur.get("categories") or {})}
        if any(c != (target.get("categories") or {}).get(s) for s, c in (cur.get("categories") or {}).items()):
            theirs.append("categories")
        return out, theirs

    async def _kept_left(self, rec: dict[str, Any], made: dict[str, Any], now_id: str, ids: dict[str, str]) -> tuple[list[dict[str, Any]], list[str]]:
        """(rc15, a recheck: R14-02) What an earlier try at a copy left undone on what it made, besides its state: the
        config, where the one Home Assistant keeps is still the one this copy was made off with, and its settings.
        → (rows, the settings someone changed since and that are left as theirs)"""
        steps: list[dict[str, Any]] = []
        theirs: list[str] = []
        kind, item, uid = rec["kind"], rec["item"], str(made["unique_id"])
        if kind in CONFIG_DOMAINS:
            there = await self.reader.stored(kind, uid)
            if not same(there, item.get("cfg")):
                note = unfinished.read(there) or {}
                if note.get("of") != rec["id"] or not same(unfinished.marked(item.get("cfg") or {}, rec["id"], note["needs"]), there):
                    raise Refused("changed", "It was made again from this copy, and its config was changed since, so the copy wasn't put over it. The copy is kept")
                steps += engine.plan({rec["key"]: item}, {rec["key"]: {**item, "cfg": there}})
        target: dict[str, Any] = {}
        if made.get("settings") is False and (target := self._kept_settings(rec, ids, now_id)) and (cur := self.reader.ent(now_id)) is not None:
            key = f"entity:{now_id}"
            target[key], theirs = self._kept_merged(target[key], cur)
            steps += engine.plan(target, {key: {f: cur.get(f) for f in ENTITY_KEPT}})
        if not steps:
            return [], theirs
        return engine.result(steps, await engine.apply(steps, self.gw, engine.Context(off=[rec["key"]] if rec.get("on") is False else [], of=rec["id"]))), theirs

    def copies(self, label: str | None = None) -> list[dict[str, Any]]:
        """The kept copies, as listed. part (rc16): made again, and not all of it, so making it again does what is left:
        (rc18) an automation there now says it is this copy's; of any other kind, it was noted, and is there still."""
        open_ = {n["of"] for n in self.reader.notes().values()}
        ents = {(domain_of(e["entity_id"]), str(e["unique_id"])) for e in self.reader.ents()}

        def part(r: dict[str, Any]) -> bool:
            made = r.get("made")
            return r["id"] in open_ or (r["kind"] != "automation" and isinstance(made, dict) and ((r.get("item") or {}).get("dom") or r["kind"], str(made.get("unique_id"))) in ents)

        return [{**x, "part": part(self.kept.get(x["id"]) or x)} for x in self.kept.list(label)]
