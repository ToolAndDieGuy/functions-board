"""Whether what was asked for is what Home Assistant has now (0.38.0).

`landed` waits for each automation or script just saved to be the one Home Assistant runs; `verify` reads every field
again and names what differs. Part of `Switch` (switching.py)."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN

from .gateway import VALUE_ACTIONS, Refused
from .identity import domain_of, identify
from .prints import as_saved, same, swap_devices
from .version_rules import item_kind, same_value

SETTLE_TRIES = 4
SETTLE_SECONDS = 1.0
# how long an automation or script just saved may take to be the one Home Assistant runs, and how often that is looked at
LAND_SECONDS = 8.0
LAND_STEP = 0.05


class Checking:
    """What was asked for, read again."""

    # ---------- afterwards

    async def _ready(self, eid: str | None, uid: str, dom: str) -> str:
        """(rc3, C03) Wait (`LAND_SECONDS` at most) until the entity made again is loaded: still the same thing (its
        unique id) at that entity id, with a state that is one ('on' or 'off' for an automation). → 'ok', 'moved'
        (another thing has that entity id now) or 'timeout'."""
        waited = 0.0
        while True:
            e = self.reader.ent(eid) if eid else None
            if e is None or str(e.get("unique_id")) != uid:
                return "moved"
            st = self.hass.states.get(eid)
            if st is not None and st.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN) and (dom != "automation" or st.state in ("on", "off")):
                return "ok"
            if waited >= LAND_SECONDS:
                return "timeout"
            await asyncio.sleep(LAND_STEP)
            waited += LAND_STEP

    async def _until(self, test: Callable[[], bool], seconds: float = SETTLE_SECONDS * 2) -> bool:
        """(rc3, C03) A read-back given a moment: True as soon as `test()` is, False if it isn't within `seconds`."""
        waited = 0.0
        while not test():
            if waited >= seconds:
                return False
            await asyncio.sleep(LAND_STEP)
            waited += LAND_STEP
        return True

    async def landed(self, wrote: dict[str, Any], target: dict[str, Any]) -> None:
        """(rc5, A6) For Put back too: its "done" is what Home Assistant runs, not only what its file holds."""
        await self._landed(wrote, target)

    async def _landed(self, wrote: dict[str, Any], target: dict[str, Any]) -> None:
        """Wait (`LAND_SECONDS` at most) until each automation or script just saved is the one Home Assistant runs.
        Home Assistant puts the new one in the old one's place a moment after its file is written, on its own time;
        an automation turned on or off in that moment isn't turned at all, and comes up as the old one was."""
        # (rc13) by the steps it runs, a blueprint's filled in: that is what Home Assistant itself goes by. One that
        # can't be filled in isn't loaded either, so there is nothing to wait for
        waiting = {key: await self.reader.filled(cfg, target[key]["dom"]) for key, cfg in wrote.items() if (target.get(key) or {}).get("dom") in ("automation", "script")}
        waiting = {key: cfg for key, cfg in waiting.items() if cfg is not None}
        waited = 0.0
        while waiting:
            there = {(e["platform"], str(e["unique_id"])): e["entity_id"] for e in self.reader.ents() if e["platform"] in ("automation", "script")}
            for key in list(waiting):
                dom = target[key]["dom"]
                eid = there.get((dom, str(target[key]["id"])))
                st = self.hass.states.get(eid) if eid else None
                live = self.reader.running_config(dom, eid) if st is not None and st.state != STATE_UNAVAILABLE else None
                if as_saved(live, waiting[key], dom):
                    del waiting[key]
            if not waiting or waited >= LAND_SECONDS:
                return
            await asyncio.sleep(LAND_STEP)
            waited += LAND_STEP

    async def verify(self, label: str, snap: dict[str, Any], skip: dict[str, list[str]], devmap: dict[str, str] | None, new_ids: dict[str, str] | None, *, settle: bool = False) -> dict[str, Any]:
        """Is the function what the version is, now? Every piece the version meant to put back is looked for by who
        it is (strictly): 'missing' never came back, 'out' isn't in the function, 'differs' isn't as the version has
        it, 'switch' isn't on or off as the version has it, 'value' hasn't the value the version kept. What was left
        on purpose (set up in YAML with no id, held) isn't asked about. → {bad: [{k, why}], ok: [k]}"""
        items = {k: it for k, it in (snap.get("items") or {}).items() if isinstance(it, dict) and item_kind(k, it)}
        members = set(snap.get("members") or [])
        left = {k for k in skip.get("yaml") or [] if not (items.get(k) or {}).get("id")} | set(skip.get("held") or []) | set(skip.get("lost") or []) | set(skip.get("entry_gone") or [])
        value_left = set(skip.get("value_left") or [])
        waits = set(skip.get("waits") or [])
        out: dict[str, Any] = {"bad": [], "ok": []}
        for i in range(SETTLE_TRIES if settle else 1):
            if i:
                await asyncio.sleep(SETTLE_SECONDS)
            bad: list[dict[str, str]] = []
            ok: list[str] = []
            ents = self.reader.ents()
            cur = set(self.reader.members(label))
            entries = await self.reader.helper_entries()
            by_id = {e["entity_id"]: e for e in ents}
            for k, it in items.items():
                if k in left or (it.get("cfg") is None and not it.get("yaml")):
                    continue
                kind, dom = item_kind(k, it), it.get("dom") or domain_of(k)
                saved = self._saved(k, it)
                if new_ids and k in new_ids:
                    saved = {**saved, "id": new_ids[k], "yaml": False}
                r = identify(saved, ents, self.reader.has)
                live = r["id"] if r["state"] in ("same", "renamed") or (r["state"] == "byname" and it.get("yaml")) else None
                if not live:
                    bad.append({"k": k, "why": "missing"})
                    continue
                if not it.get("yaml") and it.get("cfg") is not None:
                    piece = it if not (new_ids and k in new_ids) else {**it, "id": new_ids[k]}
                    now = await self._read_piece(k, piece, live, by_id, entries)
                    want = swap_devices(it["cfg"], devmap or {})
                    if not (same(now, want) if kind == "entry" else as_saved(now, want, dom)):
                        bad.append({"k": k, "why": "differs"})
                        continue
                if k in members and live not in cur:
                    bad.append({"k": k, "why": "out"})
                    continue
                if dom == "automation" and isinstance(it.get("on"), bool) and self.reader.is_on(live) is not it["on"] and not (it["on"] and live in waits and self.reader.is_on(live) is False):
                    bad.append({"k": k, "why": "switch"})
                    continue
                if "value" in it and k not in value_left and dom in VALUE_ACTIONS and not same_value(self.reader.value(live), it["value"]):
                    bad.append({"k": k, "why": "value"})
                    continue
                ok.append(k)
            # (rc3, C01) a plain member the version has, by who it was: in the function, wherever it is now (one gone,
            # or one whose identity the version doesn't know, isn't asked about)
            idents = snap.get("idents") or {}
            for k in sorted(members):
                if k in items or k.startswith("device:") or k in left or k not in idents:
                    continue
                r = identify(self._saved(k, None, idents), ents, self.reader.has)
                if r["state"] in ("same", "renamed") and r["id"] not in cur:
                    bad.append({"k": k, "why": "out"})
            out = {"bad": bad, "ok": ok}
            if not bad:
                break
        return out

    async def recheck(self, label: str, vid: str, rows: list[dict[str, Any]], skip: dict[str, list[str]], devmap: dict[str, str] | None, new_ids: dict[str, str] | None) -> list[dict[str, Any]]:
        """A result's rows looked at again, by reading only: a row is done only when what it is about was read back
        as the version has it; one held stays held, and one nothing was read for stays as it was."""
        version = await self.versions.async_get(label, vid)
        if version is None:
            raise Refused("not_found", "No such version")
        checked = await self.verify(label, version["snapshot"] or {}, skip or {}, devmap, new_ids)
        bad = {x["k"]: x["why"] for x in checked["bad"]}
        ok = set(checked["ok"])
        out = []
        for r in rows:
            vk = r.get("vk")
            if r.get("state") in ("done", "held") or not vk or r.get("code") == "stale_item":
                out.append(r)
            elif vk in bad:
                out.append({**r, "state": "not", "code": "verify_" + bad[vk], "why": "", "checked": True})
            elif vk in ok:
                out.append({**r, "state": "done", "code": "", "why": "", "checked": True})
            else:
                out.append(r)
        return out
