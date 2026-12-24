"""Versions on the engine (0.38.0): a function read as a version, saved, made active, checked afterwards, parked.

Until 0.38.0 all of this ran in a browser (ui/versions.js: `_verSnapshot`, `_verDiff`, `_verPlan`, `_verRestoreGo`,
`_verVerify`). It is here now, rule for rule, so the board and Home Assistant itself (a version select, an action,
an automation) make a version active the same way, through the same engine (engine.py) and the write gateway.

Making a version active:
1. **plan**: who each saved piece is now (identity.py), what is there now for each (reader.py, strictly), and from
   that what is written, made again, put in the function, turned on or off, left (set up in YAML), held (it names an
   entity id that isn't the saved piece's any more), and what is in the function that the version doesn't have.
2. **the nets**: what is there now is saved first when it isn't a saved version already (`Auto-save 12, before
   "Winter"`); whatever is deleted is kept (kept.py); the gateway's `before` hook covers the batch with a snapshot.
3. **apply**, planned again first: anything changed since the review means nothing is written and the new plan is
   handed back. Each config is written only over what the plan read. Labels, renames and on/off go by identity on a
   fresh registry read. What was held, refused or changed bars its own label and on/off and those of whatever names it.
4. **verify**: every field the version has and each automation's on/off, read again a few times a second apart. The
   version is noted as active only when all of it is as the version has it.

What a version doesn't have ("added since") is **parked** unless asked otherwise: the piece gives up the function's
label for the function's parking label (`<Function> (parked)`, made on first use, known by its id), and a parked
automation is turned off. The other choices are to take it out of the function and leave it as it is, or to delete
it (kept first). Something shared with another function, or used outside this one, only leaves this function. What
can't come back whole (a helper set up through a form, a piece set up in YAML) is parked instead of deleted.

From Home Assistant a switch is **whole or refused** (`attended=False`): a plan with anything in `refuse` changes
nothing. From the board a person reviews the plan, picks replacement devices, and may go on in part.
"""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
import time
from typing import Any

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Context, CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import (
    area_registry as ar,
    category_registry as cr,
    device_registry as dr,
    entity_registry as er,
    label_registry as lr,
)

from . import changes, engine, unfinished
from .const import EXTRA_CHOICES, EXTRA_DELETE, EXTRA_LEAVE, EXTRA_PARK, HELPER_COLLECTIONS, LAYOUT_ASIDE, PAUSE_KEYS
from .gateway import VALUE_ACTIONS, Gateway, Refused
from .identity import domain_of, identify, ids_named, live_id, names_id, platform_of
from .kept import KeptItems
from .pause import PERSON, Pause
from .prints import as_saved, canon, same, short_hash, swap_devices, ver_print
from .reader import CONFIG_DOMAINS, Reader, Unread, plain
from .uses import Uses

AUTO_NAME = 'Auto-save {n}, before "{name}"'
PARKED = "{name} (parked)"
SETTLE_TRIES = 4
SETTLE_SECONDS = 1.0
# how long an automation or script just saved may take to be the one Home Assistant runs, and how often that is looked at
LAND_SECONDS = 8.0
LAND_STEP = 0.05
# an entity's registry settings as a kept copy has them
ENTITY_KEPT = ("entity_id", "platform", "unique_id", "name", "icon", "area_id", "labels", "categories")
# how many of a function's last contexts are remembered, and for how long, to refuse a switch asked for by something
# its own last switch set off; and (rc4, F2) how many switches Home Assistant may ask of one function in a while:
# a loop two steps long has no context to be told by
LOOP_KEPT = 16
LOOP_SECONDS = 60.0
RATE_MAX = 6
RATE_SECONDS = 60.0
# how long a switch asked for while Home Assistant starts waits for it to have started
START_WAIT = 600.0


def item_kind(key: str, it: dict[str, Any]) -> str | None:
    """What kind of piece a version's item is: a config (automation, script, scene), a helper made in Home
    Assistant's pages, an entry (a helper set up through a form), or nothing the engine puts back."""
    dom = it.get("dom") or domain_of(key)
    if it.get("kind") == "entry":
        return "entry"
    if dom in CONFIG_DOMAINS:
        return "config"
    if dom in HELPER_COLLECTIONS:
        return "helper"
    return None


def layout_key(layout: Any, keys: set[str] | None = None) -> str:
    """A layout as versions compare it: everything but where it is scrolled to, its areas, which problems were
    dismissed, and what is empty. keys: the boxes on the board now, when a board says which they are: a place or a builder's spec
    left over from a box that is gone doesn't count then (with nobody to say, all of it counts: the worst that comes
    of that is one automatic save more)."""
    c = dict(layout) if isinstance(layout, dict) else {}
    for k in (*LAYOUT_ASIDE, "dismissed", "checks", *PAUSE_KEYS):
        c.pop(k, None)
    if keys is not None:
        c["nodes"] = {k: v for k, v in (c.get("nodes") or {}).items() if k in keys or k.startswith("tool:")} if isinstance(c.get("nodes"), dict) else c.get("nodes")
        c["builders"] = {k: v for k, v in (c.get("builders") or {}).items() if k in keys} if isinstance(c.get("builders"), dict) else c.get("builders")
    if not c.get("dir"):
        c["dir"] = "right"
    return canon({k: v for k, v in c.items() if v is not None and v != [] and v != {}})


def _layout_moved(was: Any, now: Any) -> bool:
    """Has the board's layout changed since `was`: a box that was placed then is somewhere else, or anything else of
    it changed (a box the board placed meanwhile, new on the board, isn't a change)."""
    if not was or not now:
        return bool(was) != bool(now)

    def rest(lay: dict[str, Any]) -> str:
        # (rc9: Pause is live state, not the layout a person reviewed)
        return canon({**{k: v for k, v in lay.items() if k not in (*LAYOUT_ASIDE, *PAUSE_KEYS)}, "nodes": None})

    nodes_now = now.get("nodes") or {}
    return rest(was) != rest(now) or any(canon(nodes_now.get(k)) != canon(p) for k, p in (was.get("nodes") or {}).items())


class Switch:
    """Versions, made and made active by the integration."""

    def __init__(self, hass: HomeAssistant, board: Any, gateway: Gateway, reader: Reader, kept: KeptItems) -> None:
        """board(): what the integration holds (its versions, checks, layouts)."""
        self.hass = hass
        self._board = board
        self.gw = gateway
        self.reader = reader
        self.kept = kept
        # label → the contexts of its last switches (the loop guard): (context id, own or asker, when)
        self._ctx: dict[str, deque[tuple[str, str, float]]] = {}
        # label → when Home Assistant last asked for a switch of it (the rate limit)
        self._asked: dict[str, deque[float]] = {}
        # label → the context its last switch made its changes in (what is said of it is said in it too)
        self._own_ctx: dict[str, Context] = {}
        # label → what the last switch came to, for whoever asks afterwards (the entities)
        self.last: dict[str, dict[str, Any]] = {}
        self._unsubs: list[Any] = []
        # (rc11) the pause facts and the one reconciler (pause.py)
        self.pauses = Pause(hass, board, gateway, reader)
        self.pauses.seen = self._pause_seen
        self.pauses.on_loaded = self._loaded_on
        self.pauses.on_start = self._put_right

    def start(self) -> None:
        """Listen while the integration is set up: a function renamed in Home Assistant (wherever: the board, the
        labels page) has its parking label follow."""
        self.stop()
        self._unsubs.append(self.hass.bus.async_listen(lr.EVENT_LABEL_REGISTRY_UPDATED, self._on_label))

    def stop(self) -> None:
        """Stop listening."""
        while self._unsubs:
            self._unsubs.pop()()

    @callback
    def _on_label(self, event: Event) -> None:
        label, versions = event.data.get("label_id"), self._board().versions
        if event.data.get("action") != "update" or not isinstance(label, str) or versions is None or not versions.fn_of(label).get("park"):
            return
        self.hass.async_create_task(self.rename_parking(label), "functions_board parking label")

    @property
    def versions(self) -> Any:
        """The versions store."""
        vs = self._board().versions
        if vs is None:
            raise Refused("not_set_up", "Versions aren't loaded")
        return vs

    def _notify(self, change: dict[str, Any]) -> None:
        self._board().notify(self.hass, {"client": "", **change})

    # ---------- the function as it is now

    async def now(self, label: str, uses: Uses | None = None, reads: Any = None) -> dict[str, Any]:
        """The function as a version would keep it, read now (reads: the pass this is part of, reader.reads())."""
        try:
            return await self.reader.function(label, uses, reads)
        except Unread as err:
            raise Refused("unreadable", str(err)) from err

    @staticmethod
    def prints(snap: dict[str, Any]) -> dict[str, str]:
        """The function's fingerprint as each format of version has it."""
        return {"1": ver_print(snap, 1), "2": ver_print(snap, 2)}

    @staticmethod
    def _print_for(prints: dict[str, str], version: dict[str, Any]) -> str:
        return prints["2" if (version.get("fmt") or 1) >= 2 else "1"]

    async def resolve(self, label: str, now: dict[str, Any] | None = None, keys: set[str] | None = None) -> dict[str, Any]:
        """Which saved version the function is now: one whose fingerprint it has (the one it was last made from
        first, then the newest) and whose layout it has too (keys: see layout_key).
        → {versions, made, prints, active, wiring}"""
        vs = self.versions.list(label)
        made = self.versions.active.get(label)
        if now is None:
            now = await self.now(label)
        prints = self.prints(now)
        source = next((v for v in vs if made and v["id"] == made["id"]), None)
        cands = [source] if source and (source.get("print") == self._print_for(prints, source) or made["print"] in prints.values()) else []
        for v in reversed(vs):
            if v.get("print") and v["print"] == self._print_for(prints, v) and v not in cands:
                cands.append(v)
        active = None
        mine = layout_key(now.get("layout"), keys)
        for v in cands:
            full = await self.versions.async_get(label, v["id"])
            if full is not None and layout_key((full.get("snapshot") or {}).get("layout"), keys) == mine:
                active = v
                break
        return {"versions": vs, "made": made, "prints": prints, "active": active, "wiring": cands[0] if cands else None}

    async def state(self, label: str, reads: Any = None) -> dict[str, Any]:
        """What Home Assistant's entities say of a function's versions: which it was last made from, and whether it
        has changed since. reads: the pass this is part of (every function looked at in one)."""
        now = await self.now(label, None, reads)
        res = await self.resolve(label, now)
        made = res["made"]
        source = next((v for v in res["versions"] if made and v["id"] == made["id"]), None)
        return {
            "source": source,
            "active": res["active"],
            "changed": bool(source) and not (source.get("print") == self._print_for(res["prints"], source) or made["print"] in res["prints"].values()),
            "versions": res["versions"],
            "prints": res["prints"],
        }

    # ---------- saving

    async def save(self, label: str, name: str, desc: str = "", by: str = "", *, auto: bool = False, before: str | None = None, context: Context | None = None, keep: set[str] | None = None) -> dict[str, Any]:
        """Save the function as it is now as a new version. An automatic one (before a switch) is numbered, and said
        in the switch's own context (rc2, R12: what reacts to it is the switch's doing too)."""
        snap = await self.now(label)
        if auto:
            snap = self._as_wanted(snap)
        version, problem = await self.versions.add(label, name, desc, by, snap, auto, ver_print(snap, 2), make_active=not auto, before=before, keep=keep)
        if problem == "too_many" and auto:
            # (rc2, R09) no automatic save to let go but the one it is going to: refused before anything is changed
            raise Refused("too_many", "What's there now can't be saved first: this function keeps 50 automatic saves and none can make room. Delete one, then try again")
        if problem == "name_taken":
            raise Refused("name_taken", NAME_TAKEN.format(name=name.strip()))
        if problem == "name_like_id":
            raise Refused("name_like_id", NAME_LIKE_ID)
        if problem or version is None:
            raise Refused(problem or "failed", _SAVE_WHY.get(problem or "", "The version wasn't saved"))
        self._notify({"what": "versions", "label": label})
        changes.said(self.hass, label, changes.SAVED, version=version["name"], by=by or None, auto=auto or None, context=context)
        return {k: v for k, v in version.items() if k != "snapshot"}

    async def save_over(self, label: str, vid: str, by: str = "", desc: str | None = None, expect_at: int | None = None) -> dict[str, Any]:
        """Save the function as it is now over a version, on purpose."""
        snap = await self.now(label)
        version, problem = await self.versions.overwrite(label, vid, by, snap, ver_print(snap, 2), desc, expect_at, active=True)
        if problem or version is None:
            raise Refused(problem or "failed", _SAVE_WHY.get(problem or "", "The version wasn't saved"))
        self._notify({"what": "versions", "label": label})
        changes.said(self.hass, label, changes.SAVED, version=version.get("name"), by=by or None)
        return {k: v for k, v in version.items() if k != "snapshot"}

    # ---------- versions saved before identities were kept (rc4, F6)

    async def stamp(self, label: str | None = None) -> int:
        """A version saved before 0.38.0rc2 keeps its lights, and what its steps name, by entity id only: nothing
        can tell one of them from another thing given its entity id later. Each such version is given the identity
        of every such entity that is there now, once (a function's, or every function's): from then on it is
        protected like one saved today. What changed hands before this can't be known, as before. How many got them."""
        if self.hass.state is not CoreState.running:
            return 0

        def who(snap: dict[str, Any]) -> dict[str, Any]:
            items = snap.get("items") if isinstance(snap.get("items"), dict) else {}
            members = {k for k in snap.get("members") or [] if isinstance(k, str) and not k.startswith("device:")}
            return self.reader.identities(members | ids_named([it.get("cfg") for it in items.values() if isinstance(it, dict)]))

        reads = self.reader.reads()

        async def inputs_of(dom: str, uid: str, cfg: dict[str, Any]) -> Any:
            return await self.reader.with_inputs(reads, dom, uid, cfg)

        n = 0
        for lab in [label] if label is not None else self.versions.labels():
            n += await self.versions.stamp(lab, who)
            await self.versions.refill(lab, inputs_of)
        return n

    # ---------- parking

    def _fn_name(self, label: str) -> str:
        lab = lr.async_get(self.hass).async_get_label(label)
        return lab.name if lab is not None else label

    async def parking_label(self, label: str, create: bool = False) -> str | None:
        """The function's parking label: the one the board made for it (by its id), made now if asked."""
        reg = lr.async_get(self.hass)
        lid = self.versions.fn_of(label).get("park")
        if lid and reg.async_get_label(lid) is not None:
            return lid
        if not create:
            return None
        base = PARKED.format(name=self._fn_name(label))
        last: Refused | None = None
        for n in range(1, 10):
            try:
                lid = await self.gw.label_create({"name": base if n == 1 else f"{base} {n}", "icon": "mdi:parking", "description": f"Functions Board: pieces of {self._fn_name(label)} that its active version doesn't have"})
                break
            except Refused as err:
                if err.code != "invalid":
                    raise
                last = err
        else:
            raise last or Refused("failed", "No parking label could be made")
        if not await self.versions.set_fn(label, park=lid):
            raise Refused("failed", "The parking label couldn't be noted")
        self._notify({"what": "parking", "label": label})
        return lid

    async def rename_parking(self, label: str) -> None:
        """A function renamed: its parking label follows (while it still has the name the board gave it)."""
        reg = lr.async_get(self.hass)
        lid = self.versions.fn_of(label).get("park")
        lab = reg.async_get_label(lid) if lid else None
        want = PARKED.format(name=self._fn_name(label))
        if lab is None or lab.name == want or not lab.name.rstrip("0123456789 ").endswith("(parked)"):
            return
        try:
            await self.gw.label_update(lid, {"name": want})
        except Refused:
            return  # (a name taken, or not allowed now: it keeps the one it has)

    async def park(self, label: str, entity_id: str, context: Context | None = None, *, who: tuple[Any, Any] | None = None) -> None:
        """Park a piece: out of the function, under its parking label, an automation turned off. who: who it is meant
        for (the gateway does nothing to another thing given its entity id meanwhile)."""
        lid = await self.parking_label(label, create=True)
        # (parked: off until a person turns it on, whatever a pause remembered of it)
        self.pauses.forget([entity_id])
        await self.gw.relabel("entity", entity_id, add={lid}, remove={label}, who=who)
        if entity_id.startswith("automation.") and self.reader.is_on(entity_id) is not False:
            await self.gw.action("automation", "turn_off", {"entity_id": entity_id}, context, who={entity_id: who})
        self.pauses.left_off(entity_id)

    async def unpark(self, label: str, entity_id: str) -> None:
        """Put a parked piece back in its function (as it is: an automation stays off until it is turned on)."""
        lid = await self.parking_label(label)
        async with self.gw.lock():
            await self.gw.relabel("entity", entity_id, add={label}, remove={lid} if lid else set(), who=self.reader.who(entity_id))
        self._notify({"what": "parking", "label": label})

    async def parked(self, label: str | None = None) -> list[dict[str, Any]]:
        """Every parked piece (of one function, or all): which versions hold it, and whether it is running anyway."""
        out = []
        for lid, fn_label in self.versions.parking().items():
            if label is not None and fn_label != label:
                continue
            ents = [e for e in self.reader.ents() if lid in e["labels"]]
            if not ents:
                continue
            await self.versions.async_ensure_blobs(fn_label)
            snaps = []
            for v in self.versions.list(fn_label):
                full = self.versions.get(fn_label, v["id"]) or {}
                snaps.append((v, (full.get("snapshot") or {}).get("items") or {}))
            for e in ents:
                eid = e["entity_id"]
                held_by = []
                for v, items in snaps:
                    for k, it in items.items():
                        if not isinstance(it, dict):
                            continue
                        if (k == eid and it.get("id") is None) or (it.get("id") is not None and e.get("unique_id") is not None and str(it["id"]) == str(e["unique_id"]) and (it.get("dom") or domain_of(k)) == domain_of(eid)):
                            held_by.append({"id": v["id"], "name": v["name"], "auto": bool(v.get("auto"))})
                            break
                out.append({"label": fn_label, "parking": lid, "entity_id": eid, "name": self.reader.name_of(eid), "versions": held_by, "running": self.reader.is_on(eid) is True})
        return out

    # ---------- planning

    def forget(self) -> None:
        """(rc13) The integration was deleted with its data: nothing of what was done before is remembered."""
        self._ctx.clear()
        self._asked.clear()
        self.last.clear()
        self.pauses.forget_ops()

    @staticmethod
    def _saved(key: str, it: dict[str, Any] | None, idents: dict[str, Any] | None = None) -> dict[str, Any]:
        """A version's piece as the identity rule takes it. A plain member (a light) is no item: who it was is in the
        version's `idents` (rc2, R01), when it was saved since."""
        got = (idents or {}).get(key) if not it else None
        if isinstance(got, dict) and got.get("id") is not None:
            return {"key": key, "dom": domain_of(key), "id": str(got["id"]), "platform": got.get("platform"), "yaml": False}
        it = it or {}
        return {"key": key, "dom": it.get("dom"), "id": it.get("id"), "platform": it.get("platform") if it.get("kind") == "entry" else None, "yaml": bool(it.get("yaml"))}

    async def _read_piece(self, key: str, it: dict[str, Any], live: str, by_id: dict[str, dict[str, Any]], entries: dict[str, Any], reads: Any = None) -> dict[str, Any] | None:
        """What is there now for a version's piece, as the version keeps it (None: nothing is)."""
        kind, dom = item_kind(key, it), it.get("dom") or domain_of(key)
        e = by_id.get(live) or {}
        if kind == "config":
            if dom == "scene":
                return await (reads or self.reader).stored("scene", e.get("unique_id") or it.get("id"))
            return await self.reader.config_now(dom, live, reads)
        if kind == "helper":
            uid = e.get("unique_id") if e.get("unique_id") is not None else it.get("id")
            return self.reader.helper(dom, uid) if uid is not None else None
        if kind == "entry":
            entry = entries.get(e.get("config_entry_id") or "")
            return plain(dict(entry.options)) if entry is not None else None
        return None

    def _shared(self, key: str, label: str, mine: set[str], uses: Uses, by_id: dict[str, dict[str, Any]], *, plain_only: bool = False) -> dict[str, Any] | None:
        """Why a piece only leaves the function (it is never parked, turned off or deleted): it is also in another
        function, something outside this one uses it, or what uses it couldn't all be read. None: it may go."""
        others = [lab for lab in (by_id.get(key) or {}).get("labels") or [] if lab != label and lab in self.reader.functions_kept()]
        if others:
            return {"code": "also_in", "fns": [self._fn_name(lab) for lab in others]}
        users = uses.of(key, skip=mine)
        if users:
            flows = {"nr:" + str(g.get("id") or g.get("name") or ""): str(g.get("name") or g.get("id") or "") for g in (self.reader.nodered() or {}).get("groups") or []}
            names = [flows.get(str(u["who"]), str(u["who"])) if u["kind"] == "nodered" else self.reader.name_of(u["who"]) for u in users]
            return {"code": "used_by", "users": [u["who"] for u in users], "names": names}
        if not uses.complete and not plain_only:
            return {"code": "unread"}
        return None

    async def _extra(self, key: str, e: dict[str, Any] | None = None, *, asked: bool = False) -> dict[str, Any]:
        """What something added since is, as a review saw it: who it is, its labels, and its config."""
        if not asked:
            e = self.reader.ent(key)
        out: dict[str, Any] = {"who": [e["platform"], None if e.get("unique_id") is None else str(e["unique_id"])] if e else None, "labels": sorted(e["labels"]) if e else []}
        dom = domain_of(key)
        if dom in ("automation", "script"):
            out["cfg"] = canon(self.reader.live_config(dom, key))
        elif dom == "scene" and e and e.get("unique_id"):
            out["cfg"] = canon(await self.reader.stored("scene", e["unique_id"]))
        elif dom in HELPER_COLLECTIONS and e and e.get("unique_id") is not None:
            out["cfg"] = canon(self.reader.helper(dom, e["unique_id"]))
        return out

    async def _extra_still(self, key: str, want: dict[str, Any] | None, cfg_too: bool = True) -> tuple[str | None, dict[str, Any] | None]:
        """... and whether it still is, read now, just before something is done to it: why it is left (another thing
        under its entity id, in another function or taken out of this one since, edited since), or None."""
        e = self.reader.ent(key)
        if not want:
            return None, e
        if want.get("who") and not (e and e["platform"] == want["who"][0] and str(e.get("unique_id")) == str(want["who"][1])):
            return "added_moved", e
        if (sorted(e["labels"]) if e else []) != list(want.get("labels") or []):
            return "added_relabelled", e
        if cfg_too and "cfg" in want and (await self._extra(key, e, asked=True)).get("cfg") != want["cfg"]:
            return "added_edited", e
        return None, e

    def _reg_fields(self, want: dict[str, Any], e: dict[str, Any]) -> dict[str, Any]:
        """The registry settings to write so a piece is as the version has it: only what differs, and only what
        can be put back now (an area, a category or a label that is gone is left out; who hid or disabled it other
        than a person isn't a person's to change)."""
        cur = self.reader.reg_settings(e)
        out: dict[str, Any] = {}
        for f in ("name", "icon"):
            if want.get(f) != cur.get(f):
                out[f] = want.get(f)
        area = want.get("area_id")
        if area != cur.get("area_id") and (area is None or ar.async_get(self.hass).async_get_area(area) is not None):
            out["area_id"] = area
        for f in ("hidden_by", "disabled_by"):
            if want.get(f) != cur.get(f) and want.get(f) in (None, "user") and cur.get(f) in (None, "user"):
                out[f] = want.get(f)
        if sorted(want.get("aliases") or []) != sorted(cur.get("aliases") or []):
            out["aliases"] = sorted(want.get("aliases") or [])
        cats = cr.async_get(self.hass).categories
        want_cats = {s: c for s, c in (want.get("categories") or {}).items() if c in (cats.get(s) or {})}
        if want_cats != (cur.get("categories") or {}):
            out["categories"] = {**{s: None for s in cur.get("categories") or {} if s not in want_cats}, **want_cats}
        labels = lr.async_get(self.hass)
        want_labels = [lab for lab in self.reader.own_labels(want.get("labels")) if labels.async_get_label(lab) is not None]
        if want_labels != cur.get("labels"):
            # (its labels of its own; a function's label and a parking label stay as they are)
            out["labels"] = sorted((set(e.get("labels") or ()) - set(cur.get("labels") or ())) | set(want_labels))
        return out

    async def plan(self, label: str, vid: str, *, uses: Uses | None = None, keys: set[str] | None = None) -> dict[str, Any]:
        """What making a version active would do, from what is there now. Nothing is changed.
        keys: the boxes on the asking board (see layout_key)."""
        try:
            return await self._plan(label, vid, uses, keys)
        except Unread as err:
            raise Refused("unreadable", str(err)) from err

    async def _plan(self, label: str, vid: str, uses: Uses | None, keys: set[str] | None = None) -> dict[str, Any]:  # noqa: C901, PLR0912, PLR0915
        self.reader.ready()
        version = await self.versions.async_get(label, vid)
        if version is None:
            raise Refused("not_found", "No such version")
        if any(f not in (version.get("snapshot") or {}) for f in ("idents", "inputs")) or (version.get("snapshot") or {}).get("filled"):
            # (rc4, F6) one saved before identities were kept, not stamped yet: now, before it is planned (and, rc13,
            # before a blueprint's automation was kept as its inputs)
            await self.stamp(label)
            version = await self.versions.async_get(label, vid) or version
        snap = version.get("snapshot") or {}
        items = {k: it for k, it in (snap.get("items") or {}).items() if isinstance(it, dict) and item_kind(k, it)}
        ver_members = [k for k in snap.get("members") or [] if isinstance(k, str)]
        ents = self.reader.ents()
        by_id = {e["entity_id"]: e for e in ents}
        has = self.reader.has
        cur = self.reader.members(label)
        cur_set = set(cur)
        fn = self.versions.fn_of(label)
        park = await self.parking_label(label)
        entries = await self.reader.helper_entries()
        if uses is None:
            uses = await self.reader.uses()
        devs = dr.async_get(self.hass)
        who = {k: identify(self._saved(k, it), ents, has) for k, it in items.items()}

        # (rc2, R01) a plain member, and what the pieces name, by who it was when saved (a version from before has
        # its entity id only)
        idents = {k: v for k, v in (snap.get("idents") or {}).items() if isinstance(v, dict) and v.get("id") is not None}

        def plain_who(k: str) -> dict[str, Any]:
            return identify(self._saved(k, None, idents), ents, has)

        def live_of(k: str) -> str | None:
            w = who[k] if k in who else plain_who(k)
            return w["id"] if w["state"] in ("same", "renamed", "byname") else None

        # what is there now for each piece the version has, read strictly; and which differ
        read: dict[str, Any] = {}
        reads = self.reader.reads()
        differs: set[str] = set()
        for k, it in items.items():
            live = live_of(k)
            if live is None or it.get("cfg") is None:
                continue
            read[k] = await self._read_piece(k, it, live, by_id, entries, reads)
            if read[k] is not None and not same(read[k], it["cfg"]):
                differs.add(k)

        p: dict[str, list[str]] = {f: [] for f in ("write", "recreate", "same", "yaml", "rejoin", "added", "missing", "taken", "held", "lost", "on", "off", "values", "reg", "unpark", "entry_gone", "yaml_differs", "ambiguous", "value_left")}
        moved: dict[str, str] = {}
        holds: dict[str, list[str]] = {}
        for k, it in items.items():
            w, kind, dom = who[k], item_kind(k, it), it.get("dom") or domain_of(k)
            # (two entities answering to one identity can't be told apart: nothing is done to either)
            if w["state"] == "ambiguous":
                p["ambiguous"].append(k)
                continue
            if w["state"] == "renamed":
                moved[k] = w["id"]
            if it.get("yaml") or it.get("cfg") is None or (not it.get("id") and dom in ("automation", "script")):
                p["yaml"].append(k)
                # set up in YAML, and not there any more (another thing has its entity id, or nothing does): it
                # can't be made again here, and nothing of the version is done to it
                if w["state"] in ("reused", "missing"):
                    p["lost"].append(k)
                elif k in differs:
                    p["yaml_differs"].append(k)
                continue
            live = live_of(k)
            if kind == "entry":
                # a helper set up through a form can't be made again here
                if live is None or read.get(k) is None:
                    p["entry_gone"].append(k)
                elif k in differs:
                    p["write"].append(k)
                else:
                    p["same"].append(k)
                continue
            # gone, and its entity id is another thing's now: made again, it can't have that id back
            if w["state"] == "reused":
                p["taken"].append(k)
            if live is None:
                p["recreate"].append(k)
            elif live != k or k in differs:
                p["write"].append(k)
            else:
                p["same"].append(k)
        for k in ver_members:
            if k in p["recreate"]:
                continue
            if k.startswith("device:"):
                if k not in cur_set and devs.async_get(k[7:]) is not None:
                    p["rejoin"].append(k)
                continue
            live = live_of(k)
            if live and (live not in cur_set or live != k):
                p["rejoin"].append(k)
            if live and park and park in (by_id.get(live) or {}).get("labels", ()):
                p["unpark"].append(k)
        # the automations to turn on or off to be as the version has them (one made again comes back on; one whose
        # state isn't on or off now is asked to be as the version has it)
        for k, it in items.items():
            if (it.get("dom") or domain_of(k)) != "automation" or not isinstance(it.get("on"), bool) or k in p["ambiguous"]:
                continue
            live = live_of(k)
            if not live and (k in p["yaml"] or k not in p["recreate"]):
                continue
            is_on = True if not live else self.reader.is_on(live)
            if it["on"] != is_on:
                p["on" if it["on"] else "off"].append(k)
        # a setting's value, where the version kept one and it is still a setting (nothing in the home changes it)
        for k, it in items.items():
            if "value" not in it or k in p["ambiguous"] or (it.get("dom") or domain_of(k)) not in VALUE_ACTIONS:
                continue
            live = live_of(k)
            if not live:
                if k in p["recreate"]:
                    p["values"].append(k)
                continue
            if _same_value(self.reader.value(live), it["value"]):
                continue
            if not uses.complete or uses.changed_by(live):
                p["value_left"].append(k)
            else:
                p["values"].append(k)
        # a piece's registry settings
        for k, it in items.items():
            if not isinstance(it.get("reg"), dict) or k in p["ambiguous"]:
                continue
            live = live_of(k)
            # (one made again: whatever of its settings isn't what a new entity starts with)
            if (not live and k in p["recreate"] and any(it["reg"].get(f) for f in it["reg"])) or (live and self._reg_fields(it["reg"], by_id[live])):
                p["reg"].append(k)
        # an entity id the version names that isn't the saved piece's any more (taken by another thing since, or the
        # piece has another one now), or a piece that can't come back: whatever of the version names it would, put
        # back, point at the other thing or at nothing. Those are held: left as they are now
        # (rc2, R01) and a plain member, or an entity a piece names, whose entity id is another thing's now; (rc3, C01)
        # or that has another entity id now: what names its old one would point at nothing, or at whatever took it.
        # Its old entity id held by another thing is a conflict like a reused one (from Home Assistant, refused)
        for k in idents:
            if k in items or k.startswith("device:"):
                continue
            w = plain_who(k)
            if w["state"] == "reused" or (w["state"] == "renamed" and w["holder"]):
                p["taken"].append(k)
            if w["state"] == "renamed":
                moved[k] = w["id"]
        gone = [*p["taken"], *moved, *p["lost"], *p["entry_gone"]]
        if gone:
            for k in dict.fromkeys([*p["write"], *p["recreate"], *p["rejoin"], *p["on"], *p["off"], *p["values"], *p["reg"]]):
                it = items.get(k)
                names = [t for t in gone if t != k and names_id(it["cfg"], t)] if it and it.get("cfg") else []
                if names:
                    holds[k] = names
        p["held"] = sorted(holds)
        for f in ("write", "recreate", "rejoin", "on", "off", "values", "reg", "unpark"):
            p[f] = [k for k in p[f] if k not in holds]
        # what is in the function now that the version doesn't have (what has a version piece's old entity id now,
        # but isn't it, is something added since like any other)
        matched = {live_of(k) for k in dict.fromkeys([*ver_members, *items]) if not k.startswith("device:")} - {None}
        other = {k for k in items if who[k]["state"] == "reused" or (who[k]["state"] == "renamed" and who[k]["holder"] == k)}
        ver_set = set(ver_members)
        added_all = [k for k in cur if k not in matched and (k not in ver_set or k in other)]

        def logic(k: str) -> bool:
            dom = domain_of(k)
            return dom in CONFIG_DOMAINS or dom in HELPER_COLLECTIONS or (by_id.get(k) or {}).get("config_entry_id") in entries

        shared: list[dict[str, Any]] = []
        kinds: dict[str, str] = {}
        allowed: dict[str, list[str]] = {}
        for k in added_all:
            if k.startswith("device:") or not logic(k):
                p["added"].append(k)
                kinds[k] = "other"
                continue
            why = self._shared(k, label, cur_set, uses, by_id)
            if why:
                shared.append({"k": k, "why": why})
                continue
            p["added"].append(k)
            kinds[k] = "logic"
            allowed[k] = [EXTRA_PARK, EXTRA_LEAVE, *([EXTRA_DELETE] if await self._deletable(k, by_id) else [])]
        # (rc2, R11) a device gone whose replacement was picked once, and is there, isn't asked for again
        moves = self.moves(label)
        p["missing"] = [d for d in (snap.get("devices") or {}) if devs.async_get(d) is None and d not in moves]
        extra = {k: await self._extra(k) for k in [*p["added"], *[x["k"] for x in shared]] if not k.startswith("device:")}
        write_shared = [{"k": k, "why": why} for k in p["write"] if (why := self._shared(live_of(k) or k, label, cur_set, uses, by_id, plain_only=True))]
        now = await self.now(label, uses)
        # what refuses a switch nobody reviews: it would not be whole
        refuse: list[dict[str, Any]] = []
        for code, f in (("ambiguous", "ambiguous"), ("yaml_differs", "yaml_differs"), ("yaml_gone", "lost"), ("entry_gone", "entry_gone"), ("id_taken", "taken"), ("held", "held")):
            if p[f]:
                refuse.append({"code": code, "items": list(p[f])})
        # (rc13) kept as what a blueprint filled in to, from inputs nobody can tell any more: written back, it would
        # be a plain automation. On the board that is said, and the person's to choose
        # (rc14: each piece by itself, and one it isn't known of yet counts as such: never taken for one that was plain)
        told = "inputs" in snap
        unblueprint = [k for k in p["write"] if isinstance(read.get(k), dict) and "use_blueprint" in read[k] and "use_blueprint" not in ((items.get(k) or {}).get("cfg") or {}) and (not told or k in (snap.get("filled") or []))]
        if unblueprint:
            refuse.append({"code": "blueprint_filled", "items": unblueprint})
        if p["missing"]:
            refuse.append({"code": "device_gone", "devices": [str(((snap.get("devices") or {}).get(d) or {}).get("name") or d) for d in p["missing"]]})
        res = await self.resolve(label, now, keys)
        active = res["active"]
        # (rc2, R04) the way back from a switch is the version it is now only when that version holds all of what a
        # switch changes (which automations are on, the saved checks): else what's there is saved first
        recovers = bool(active) and self._recovers(self._as_wanted(now), ((await self.versions.async_get(label, active["id"])) or {}).get("snapshot"))
        saved_as = active if active and recovers and active["id"] != vid else None
        flows = self.reader.nodered_of({k for k in [*cur, *items] if not k.startswith("device:")})
        was_flows = (snap.get("prints") or {}).get("nodered")
        blueprints = [k for k, it in items.items() if it.get("bp") and (now["items"].get(live_of(k) or k) or {}).get("bp") not in (None, it["bp"])]
        names = {k: str((items.get(k) or {}).get("name") or (self.reader.name_of(k) if not k.startswith("device:") else ((devs.async_get(k[7:]).name_by_user or devs.async_get(k[7:]).name) if devs.async_get(k[7:]) else k)))
                 for k in dict.fromkeys([*items, *ver_members, *cur])}
        checks_differ = "checks" in snap and not same(snap.get("checks") or [], now.get("checks") or [])
        only = [k for k in ver_members if k not in cur_set and (k.startswith("device:") or live_of(k) not in cur_set)]
        live_layout = now.get("layout")
        out: dict[str, Any] = {
            "version": {k: version.get(k) for k in ("id", "name", "at", "fmt", "auto", "n", "before")},
            **p,
            "moved": moved,
            "holds": holds,
            "shared": shared,
            "writeShared": write_shared,
            "unblueprint": unblueprint,
            "unread": not uses.complete,
            "kinds": kinds,
            "allowed": allowed,
            "extra_default": fn.get("extra", EXTRA_PARK),
            "addedWho": {k: (extra[k]["who"] if k in extra else None) for k in p["added"]},
            "extra": extra,
            "checks": checks_differ,
            "layout": bool(snap.get("layout")),
            "refuse": refuse,
            # for a version shown on the board: its pieces that aren't in the function now, and those that aren't as
            # the version has them (another config, or another entity id)
            "only": only,
            "changed": sorted(differs | set(moved)),
            "saved_as": {k: saved_as.get(k) for k in ("id", "name", "auto", "n", "before")} if saved_as else None,
            "is_active": bool(active and active["id"] == vid),
            "recovers": recovers,
            "auto_n": None if (saved_as or (active and recovers and active["id"] == vid)) else int(fn.get("auto_n") or 0) + 1,
            "warn": {"nodered": {"flows": [g["name"] or g["id"] for g in flows], "changed": bool(was_flows) and was_flows != (now.get("prints") or {}).get("nodered")} if flows else None, "blueprints": blueprints},
            "names": names,
            "now": now,
            "liveLayout": live_layout,
        }
        # what the plan was made on, exactly. Planned again when it is carried out, anything here that differs means
        # the review is shown again and nothing is written
        out["sig"] = short_hash(canon({
            "ver": canon(snap), "at": version.get("at"), "live": self.prints(now), "on": {k: it.get("on") for k, it in now["items"].items() if "on" in it}, "read": read,
            "who": {k: [w["state"], w["id"], w["holder"]] for k, w in sorted(who.items())},
            "lists": {f: sorted(v) for f, v in p.items()}, "moved": moved, "holds": holds, "liveLayout": live_layout, "shared": [[x["k"], x["why"]] for x in shared],
            "extra": extra, "writeShared": [[x["k"], x["why"]] for x in write_shared], "saved_as": saved_as["id"] if saved_as else None, "allowed": allowed, "checks": checks_differ, "park": park,
            # (rc2, R05) the saved checks as they were reviewed, not only whether they differ
            "checksNow": canon(now.get("checks") or []), "recovers": recovers,
        }))
        out["_read"] = read
        out["_who"] = who
        out["_idents"] = idents
        # (rc3, C04) how many times the saved checks were saved, as the review saw them: a check saved while the
        # switch runs is never written over
        board = self._board()
        out["_checks_rev"] = board.checks.rev(label) if getattr(board, "checks", None) is not None else None
        return out

    def _deletes(self, plan: dict[str, Any], extra: str | None, choices: dict[str, str] | None) -> list[str]:
        """What a switch would delete of what the version doesn't have: each choice asked, else the function's own,
        and only where Delete is offered (else it is parked)."""
        fallback = extra if extra in EXTRA_CHOICES else plan["extra_default"]
        return [k for k in plan["added"] if not k.startswith("device:") and plan["kinds"].get(k) == "logic"
                and ((choices or {}).get(k) if (choices or {}).get(k) in EXTRA_CHOICES else fallback) == EXTRA_DELETE
                and EXTRA_DELETE in (plan["allowed"].get(k) or ())]

    @staticmethod
    def _mapped(plan: dict[str, Any], items: dict[str, Any], devmap: dict[str, str]) -> list[str]:
        """(rc2, R11) The pieces the same as the version that name a device replaced: written with the new one."""
        return [k for k in plan["same"] if devmap and items[k].get("cfg") is not None and swap_devices(items[k]["cfg"], devmap) != items[k]["cfg"]]

    @staticmethod
    def _says(items: dict[str, Any], plan: dict[str, Any]) -> list[tuple[str, bool]]:
        """Each automation a version says is on or off: what a whole switch decides, and its dry run."""
        return [(k, it["on"]) for k, it in items.items() if isinstance(it, dict) and (it.get("dom") or domain_of(k)) == "automation" and isinstance(it.get("on"), bool) and k not in plan["ambiguous"]]

    async def would_decide(self, label: str, plan: dict[str, Any]) -> tuple[dict[str, bool], list[dict[str, Any]], list[str]]:
        """(rc11) For a dry run: {entity id as it is now: on} for every automation the version says, and those it
        would make again (nothing is there to look at yet): (rc15) {entity_id: the one it had, name, on, held_by: the
        functions whose pause will hold it}; (rc18) and those not finished that this finishes: it has their own config."""
        version = await self.versions.async_get(label, plan["version"]["id"])
        items = ((version or {}).get("snapshot") or {}).get("items") or {}
        called = self.callings(plan["names"], plan.get("moved"))
        moved, reg = plan.get("moved") or {}, er.async_get(self.hass)
        ons = {moved.get(k) or k: on for k, on in self._says(items, plan) if k not in plan["recreate"]}
        return {eid: on for eid, on in ons.items() if (e := reg.async_get(eid)) is not None and e.disabled_by is None}, [
            {"entity_id": k, "name": called[k], "on": on, "held_by": self.pauses.holders(str(items[k].get("id")), [label])}
            for k, on in self._says(items, plan) if k in plan["recreate"]
        ], [moved.get(k) or k for k, _on in self._says(items, plan) if unfinished.read(items[k].get("cfg")) is None]

    def callings(self, names: dict[str, Any], moved: dict[str, str] | None = None) -> dict[str, str]:
        """(rc15) What to call each piece of a switch: its name, with its entity id where another of them has the same
        one. (rc16) There now or made again, all counted together: each by the entity id it has now, its name as saved
        and as it is now. → {piece, and the entity id it has now: what to call it}"""
        at = {k: (moved or {}).get(k) or k for k in names}
        said = {k: {str(names[k] or k)} | ({self.reader.name_of(e)} if not e.startswith("device:") and self.reader.has(e) else set()) for k, e in at.items()}
        who: dict[str, set[str]] = {}
        for k, ns in said.items():
            for n in ns:
                who.setdefault(n, set()).add(at[k])

        def text(name: str, k: str) -> str:
            return f"{name} ({at[k]})" if any(len(who[n]) > 1 for n in said[k]) else name

        out = {k: text(str(names[k] or k), k) for k in names}
        for k, e in at.items():
            if not e.startswith("device:") and self.reader.has(e):
                out[e] = text(self.reader.name_of(e), k)
        return out

    async def load_risks(self, label: str, plan: dict[str, Any], attended: bool, devmap: dict[str, str] | None = None) -> dict[str, list[Any]]:
        """(rc11; R9-02, R10-01, R10-02) What a whole switch would have Home Assistant load turned on while a pause
        (this function's, or another's that has the automation) holds it off: pause.load_risks, asked with each
        automation where it is now (the plan's `moved`) and the config that would be written."""
        version = await self.versions.async_get(label, plan["version"]["id"])
        items = ((version or {}).get("snapshot") or {}).get("items") or {}
        reg = er.async_get(self.hass)
        moved = plan.get("moved") or {}
        saves: list[dict[str, Any]] = []
        enabled: list[dict[str, Any]] = []
        called = self.callings(plan["names"], moved)
        devmap = {**self.moves(label), **(devmap or {})}
        writes = {*plan["write"], *self._mapped(plan, items, devmap)}
        for k, it in items.items():
            if not isinstance(it, dict) or (it.get("dom") or domain_of(k)) != "automation":
                continue
            live = moved.get(k) or k
            e = reg.async_get(live)
            if k in plan["recreate"] or k in writes:
                # (under the id it is saved under: the live one's, as the switch does)
                key = it.get("id") if k in plan["recreate"] or e is None else e.unique_id
                cfg = swap_devices(it["cfg"], devmap) if it.get("cfg") is not None else None
                saves.append({"key": str(key), "name": called[k], "cfg": await self.reader.filled(cfg), "off": it.get("on") is False})
            if k in plan["reg"] and e is not None and e.disabled_by is not None and isinstance(it.get("reg"), dict) and it["reg"].get("disabled_by") is None:
                # (rc16: with the config it will have, the version's where that is written)
                cfg = saves[-1]["cfg"] if k in writes else await self.reader.filled(await self.reader.config_now("automation", live))
                enabled.append({"entity_id": live, "name": called[k], "cfg": cfg, "off": it.get("on") is False})
        return self.pauses.load_risks(label, attended=attended, saves=saves, enabled=enabled)

    async def reviewed(self, label: str, plan: dict[str, Any]) -> dict[str, Any]:
        """A plan as a person on the board looks it over: (rc16) with what the version has off and Home Assistant has on
        for a moment first (warn.brief: what each is called)."""
        plan["warn"]["brief"] = (await self.load_risks(label, plan, True))["brief"]
        return self.public(plan)

    async def preflight(self, label: str, plan: dict[str, Any], *, extra: str | None = None, choices: dict[str, str] | None = None, by: str = "", attended: bool = True, devmap: dict[str, str] | None = None) -> Refused | None:
        """(rc3, C05, C08) What would refuse a whole switch made from this plan, read only: whether anything may be written, room for the
        automatic save before it, and room to keep a copy of each piece it would delete, by the copies' sizes (each
        built as it would be, nothing deleted). The dry run asks it; the switch asks it again just before writing."""
        try:
            self.gw.ready()
        except Refused as err:
            return err
        if risky := (await self.load_risks(label, plan, attended, devmap))["risks"]:
            names = ", ".join(dict.fromkeys(r["name"] for r in risky))
            by_fn = ", ".join(dict.fromkeys(self.reader.name_of_label(f) for r in risky for f in r["held_by"]))
            return Refused("held_load", f"{names} would come on as Home Assistant loads it while {by_fn} is paused, so nothing was changed: resume {by_fn} first")
        vid = plan["version"]["id"]
        if plan["saved_as"] is None and not (plan["is_active"] and plan["recovers"]) and not self.versions.auto_room(label, keep={vid}):
            return Refused("too_many", "What's there now can't be saved first: this function keeps 50 automatic saves and none can make room. Delete one, then try again")
        sizes = []
        for k in self._deletes(plan, extra, choices):
            try:
                _, _, record = await self._piece_copy(k, self.reader.ent(k) or {}, label, "version", by)
            except Refused:
                continue
            sizes.append(self.kept.size_of(record))
        if sizes and not self.kept.fits(sizes):
            return Refused("kept_full", "No room to keep a copy of what would be deleted, so nothing was changed: throw some kept copies away first")
        return None

    def _as_wanted(self, snap: dict[str, Any]) -> dict[str, Any]:
        """(rc11) The function read as a version, each automation on or off as it is wanted but for a pause. For the
        way back from a switch (the automatic save, and whether a saved version stands for what's there): made while
        paused, Go back would else bring back the pause's "off" as if someone had chosen it. A version a person
        saves keeps what is on at that moment (decision 384)."""
        items = {k: ({**it, "on": w} if isinstance(it, dict) and "on" in it and (w := self.pauses.wanted(k)) is not None else it) for k, it in (snap.get("items") or {}).items()}
        return {**snap, "items": items}

    @staticmethod
    def _recovers(now: dict[str, Any], saved: dict[str, Any] | None) -> bool:
        """(rc2, R04, R05) Can a saved version stand for what's there now, as the way back from a switch? Its
        fingerprint leaves out which automations are on (so turning one off is not "changed since"), and a switch
        sets those and the saved checks too: so only when each automation is on or off as it has it, and its checks
        are the same. A version from before (fmt 1) keeps neither, so it can't say."""
        if not saved or (saved.get("fmt") or 1) < 2:
            return False
        kept = saved.get("items") or {}
        for k, it in (now.get("items") or {}).items():
            if isinstance(it, dict) and "on" in it and (kept.get(k) or {}).get("on") != it["on"]:
                return False
        return same(now.get("checks") or [], saved.get("checks") or [])

    async def _deletable(self, key: str, by_id: dict[str, dict[str, Any]]) -> bool:
        """Can this piece be deleted here and come back whole from its copy? One set up in YAML or through a form
        can't: it is parked instead."""
        dom, e = domain_of(key), by_id.get(key) or {}
        if dom in ("automation", "script"):
            cfg = self.reader.live_config(dom, key) or {}
            cid = cfg.get("id") if dom == "automation" else (e.get("unique_id") or key[7:])
            return cid is not None and (await self.reader.stored(dom, str(cid))) is not None
        if dom == "scene":
            return bool(e.get("platform") == "homeassistant" and e.get("unique_id") and (await self.reader.stored("scene", str(e["unique_id"]))) is not None)
        if dom in HELPER_COLLECTIONS:
            return e.get("platform") == dom and e.get("unique_id") is not None and self.reader.helper(dom, e["unique_id"]) is not None
        return False

    @staticmethod
    def public(plan: dict[str, Any]) -> dict[str, Any]:
        """A plan as it is handed out (what it was made on stays here)."""
        return {k: v for k, v in plan.items() if not k.startswith("_")}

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
                             waiting_for_resume=len(out.get("waits") or []) or None, nodered_flows=((warn.get("nodered") or {}).get("flows")) or None, blueprints_changed=warn.get("blueprints") or None)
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
            elif problem := board.checks.set(label, snap.get("checks") or [], False):
                fail("checks_fail", None, why=problem)
            else:
                self._notify({"what": "checks", "label": label})
        if snap.get("layout"):
            layouts = (board.data or {}).get("layouts") or {}
            live = plain(layouts[label]) if isinstance(layouts.get(label), dict) else None
            aside = {k: live[k] for k in LAYOUT_ASIDE if k in live} if live else {}
            if _layout_moved(plan["liveLayout"], live):
                fail("layout_left", None)
            else:
                # (a version from before rc9 may keep a pause in its layout: never taken from it)
                board.set_layout(self.hass, label, {**{k: v for k, v in plain(snap["layout"]).items() if k not in (*LAYOUT_ASIDE, *PAUSE_KEYS)}, **aside}, by)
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
            # (rc2, R10) all of it made, but which version it is now (and the way back) couldn't be written down
            "warning": None if failed or noted else "It was all made as the version has it, but which version the function is now couldn't be written, so Go back and the Version entity don't know it",
        }
        self.last[label] = {"at": int(time.time() * 1000), **{k: out[k] for k in ("ok", "active", "version", "back")}, "by": by, "failed": len(failed)}
        self._notify({"what": "versions", "label": label})
        self._notify({"what": "switch", "label": label, "version": vid, "ok": out["ok"], "by": by})
        return out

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
                if ok and not await self._until(lambda: (not want_value or _same_value(self.reader.value(now_id), state)) and (want_on is None or self.reader.is_on(now_id) is (want_on and not held_off))):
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
                if "value" in it and k not in value_left and dom in VALUE_ACTIONS and not _same_value(self.reader.value(live), it["value"]):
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


def _same_value(now: Any, want: Any) -> bool:
    """A helper's value as kept against what it is now: one number written two ways is one value."""
    if now == want:
        return True
    try:
        return float(now) == float(want)
    except (TypeError, ValueError):
        return False


_SAVE_WHY = {
    "invalid_format": "The function isn't in a form versions keep",
    "too_large": "A version can be at most 2.5 MB",
    "too_many": "A function can keep at most 30 saved versions (automatic saves aside): delete one, or save over one",
    "full": "Versions can take at most 20 MB in all",
    "write_failed": "The version couldn't be written to the disk, so it isn't kept",
    "not_found": "No such version",
    "stale": "Someone saved over this version since: open it again first",
    "no_name": "A version needs a name",
}
NAME_TAKEN = 'This function has a version named "{name}" already: give this one another name, or delete that one first'
NAME_LIKE_ID = "A version can't be named with 32 letters and digits the way a version's id is written: give it another name"
