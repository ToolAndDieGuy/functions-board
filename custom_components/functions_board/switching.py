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

`Switch` is here: what it holds, saving, and parking. The rest of it is in files of its own, one job each: what a version
would change (version_plan.py), making it active (version_apply.py), checking afterwards (version_check.py), one piece
deleted and made again (deletes.py), Pause and on and off (onoff.py), functions merged (merging.py). version_rules.py has
what they compare by.
"""

from __future__ import annotations

from collections import deque
from typing import Any

from homeassistant.core import Context, CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import label_registry as lr

from . import changes
from .deletes import Deletes
from .gateway import Gateway, Refused
from .identity import domain_of, ids_named
from .kept import KeptItems
from .merging import Merging
from .onoff import OnOff
from .pause import Pause
from .prints import ver_print
from .reader import Reader, Unread
from .uses import Uses
from .version_apply import Applying
from .version_check import Checking
from .version_plan import Planning
from .version_rules import layout_key

PARKED = "{name} (parked)"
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


class Switch(Planning, Applying, Deletes, Checking, OnOff, Merging):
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
        # what each merge did, for its Undo (merging.py)
        self._merges: dict[str, dict[str, Any]] = {}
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
            "now": now,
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

    def forget(self) -> None:
        """(rc13) The integration was deleted with its data: nothing of what was done before is remembered."""
        self._ctx.clear()
        self._asked.clear()
        self.last.clear()
        self.pauses.forget_ops()
