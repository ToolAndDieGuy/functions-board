"""(0.38.0rc11) Pause as facts and one reconciler.

Four facts are kept (`.storage/functions_board.pause`), every automation named by its entity registry id, never
its entity id (a rename changes nothing here):

  holds   {label: {hold: {at, by}}}   who is pausing each function ("@person": a person)
  wants   {registry id: {on: True | False | None}}   what an automation held off should be once nothing holds it
                                             (None: not known yet, it was unavailable when the pause began); also
                                             a decision not carried out yet (unavailable)
  exempt  [registry id]                      turned on by hand while held: left on until the pause ends
  last    {registry id: True | False}        (0.38.2) how the board left it: what a version or one of the board's choices
                                             decided, or what the reconciler switched it to. Gone the moment anything
                                             else has it otherwise. Read once, when Home Assistant has started: one that
                                             came up otherwise is put back (`_after_start`), for Home Assistant's own
                                             record can be 15 minutes old after a power cut, and `initial_state` in a
                                             config is a start's, whatever was decided since.

(rc18) One made again only in part is no fact here: it says so itself (unfinished.py), and stays off till it is finished
or a person turns it on (then it is exempt).

Everything else is worked out: an automation is *masked* while any function it has the label of has a hold; it
*should be on* when wanted and not masked (or exempt). `reconcile()` is the only code that turns an automation on
or off for a pause: every operation changes a fact and reconciles. Nothing is handed between functions, nothing is
replayed: Undo lets go of the hold it took and reconciles.

(rc14) Two boundaries. Home Assistant turns an automation on by itself as it loads it, whoever wrote its config, so
the gateway asks `may_load()` before every automation config it saves and every automation it enables: one that would
come on while a pause holds it is refused, or, made anew, is made off. (rc15) `loading()` is that rule, and a switch's
refusals and dry run ask it too. Whose one made again is counts from before it is there: Home Assistant remembers the
labels it had when it was deleted, and gives them back the moment it is made (`Reader.remembered`). And a pass is home-wide, while whoever asked
for something is answered about that only: `reconcile(context, about)` takes whom it is about, and what else it does,
fails at or tries again is its own (each automation is tried again on its own count, at its own time).

Every method that changes facts or reconciles is called with the engine's lock held (`Gateway.lock()`), inside
`Gateway.whole`; `soon()` is the one that takes them itself.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
import uuid
from collections import deque
from collections.abc import Iterable, Iterator
from typing import Any

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, EVENT_STATE_CHANGED
from homeassistant.core import Context, CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import config_validation as cv, entity_registry as er, label_registry as lr
from homeassistant.helpers.event import async_call_later

from .engine import FATAL
from .gateway import Gateway, Refused
from .reader import Reader
from .storage import Kept

_LOGGER = logging.getLogger(__name__)

PERSON = "@person"
HOLDS_KEPT = 50
OPS_KEPT = 200
SOON_SECONDS = 0.2
# an automation asked to switch and still as it was is asked again, so many times, so long apart
RETRIES = 3
RETRY_SECONDS = 30.0
# how long one made off (may_load) is waited for before its own config is saved over it
BORN_SECONDS = 8.0
BORN_STEP = 0.05


def _clean(raw: Any) -> dict[str, Any]:
    """What's stored, made sound."""
    raw = raw if isinstance(raw, dict) else {}
    holds: dict[str, dict[str, dict[str, Any]]] = {}
    for label, hs in (raw.get("holds") if isinstance(raw.get("holds"), dict) else {}).items():
        if not isinstance(label, str) or not isinstance(hs, dict):
            continue
        ok = {
            k: {"at": v.get("at") if isinstance(v.get("at"), (int, float)) else 0, "by": str(v.get("by") or "")}
            for k, v in hs.items()
            if isinstance(k, str) and k and isinstance(v, dict)
        }
        if ok:
            holds[label] = dict(list(ok.items())[:HOLDS_KEPT])
    wants = {
        k: {"on": v.get("on") if isinstance(v.get("on"), bool) else None}
        for k, v in (raw.get("wants") if isinstance(raw.get("wants"), dict) else {}).items()
        if isinstance(k, str) and isinstance(v, dict)
    }
    exempt = [x for x in (raw.get("exempt") if isinstance(raw.get("exempt"), list) else []) if isinstance(x, str)]
    last = {k: v for k, v in (raw.get("last") if isinstance(raw.get("last"), dict) else {}).items() if isinstance(k, str) and isinstance(v, bool)}
    return {"holds": holds, "wants": wants, "exempt": list(dict.fromkeys(exempt)), "last": last}


def loads_on(cfg: Any) -> bool | None:
    """Would Home Assistant load an automation with this config turned on, whatever it was before? False: no
    (`initial_state` absent, so its last state is restored, or false as Home Assistant reads booleans). True: yes.
    None: it can't be told (not a config, or a value Home Assistant's own reading refuses): treat as yes."""
    if not isinstance(cfg, dict):
        return None
    if "initial_state" not in cfg or cfg["initial_state"] is None:
        return False
    try:
        return bool(cv.boolean(cfg["initial_state"]))
    except Exception:  # noqa: BLE001 (voluptuous's Invalid, or anything its reading raises)
        return None


class Pause:
    """The pause facts, and the one reconciler."""

    def __init__(self, hass: HomeAssistant, board: Any, gateway: Gateway, reader: Reader) -> None:
        self.hass = hass
        self._board = board
        self.gw = gateway
        self.reader = reader
        self.store: Kept | None = None
        self.data: dict[str, Any] = _clean(None)
        # the contexts of the reconciler's own switches (the listener tells them from a person's)
        self._own: deque[str] = deque(maxlen=400)
        self._ops: dict[str, dict[str, Any]] = {}
        self._unsubs: list[Any] = []
        self._later: Any = None
        self._stopped = True
        self._later_due = 0.0
        # registry id → {on: what it was asked to be, n: how often it wasn't, due: when it is asked again (None: no
        # more, till something else happens to it)}
        self._tries: dict[str, dict[str, Any]] = {}
        self._said: dict[str, Any] = {}  # (as it was last told)
        # the function whose pause a person is ending with what is being carried out (Make active from the board)
        self._ending: str | None = None
        gateway.loads = self
        # the facts as they were last written
        self._kept = ""
        # those just given their own config, till Home Assistant is seen to run it
        self._whole: set[str] = set()
        self._start_unsub: Any = None
        # held automations Home Assistant was seen to load turned on: turned off again, and said (on_loaded)
        self._loaded: list[str] = []
        # set by the engine: told each context the reconciler switches in, with the asker's (the loop guard), and
        # each held automation found loaded on and turned off again
        self.seen: Any = lambda ctx, asker: None
        self.on_loaded: Any = lambda entry, labels: None
        # (0.38.2) Home Assistant is starting, and what it came up as isn't looked at yet (_after_start); and told what
        # was put back then: {function label: {registry id: on}}
        self._starting = False
        self.on_start: Any = lambda put: None

    # ---------- the store

    async def async_load(self) -> None:
        """Read (again, empty, once the integration was deleted with its data: a store of its own each time)."""
        # (rc20) synced to the disk before it is moved into place, as versions are: lost to a power cut, what a pause
        # turned off stayed off with nothing left to say it was wanted on
        self.store = Kept(self.hass, "pause", atomic=True)
        self.data = await self.store.load(_clean)
        self._kept = json.dumps(self.data, sort_keys=True)
        self._ops.clear()
        self._tries.clear()

    def _save(self) -> None:
        """Kept, and open boards told; nothing when nothing changed since the last time."""
        text = json.dumps(self.data, sort_keys=True)
        if text == self._kept:
            return
        self._kept = text
        if self.store is not None:
            self.store.save(lambda: self.data)
        self._board().notify(self.hass, {"what": "pause"})

    def start(self) -> None:
        """Listen while the integration is set up."""
        self.stop()
        self._stopped = False
        self._unsubs.append(self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._on_state, event_filter=self._is_automation))
        self._unsubs.append(self.hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._on_registry))
        self._unsubs.append(self.hass.bus.async_listen(lr.EVENT_LABEL_REGISTRY_UPDATED, self._on_label))
        self._starting = self.hass.state is not CoreState.running
        if not self._starting:
            # (set up in a home that runs already: nobody listened till now, so one that is otherwise was switched since)
            for rid in [r for r, on in self.data["last"].items() if (e := self._entry(r)) is None or (now := self.reader.is_on(e.entity_id)) is not None and now is not on]:
                self.data["last"].pop(rid)
            self._save()
            self.soon()
        else:

            @callback
            def started(_event: Event) -> None:
                self._start_unsub = None
                self.soon()

            self._start_unsub = self.hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, started)


    def stop(self) -> None:
        self._stopped = True
        while self._unsubs:
            self._unsubs.pop()()
        if self._start_unsub is not None:
            self._start_unsub()
            self._start_unsub = None
        if self._later is not None:
            self._later()
            self._later = None

    # ---------- reading the facts

    def holds(self, label: str) -> list[str]:
        """Who holds this function's pause (hold keys, oldest first)."""
        return list(self.data["holds"].get(label, {}))

    def held(self) -> list[str]:
        """The functions that are paused: a hold, and a label that is still there."""
        labels = lr.async_get(self.hass)
        return [f for f, hs in self.data["holds"].items() if hs and labels.async_get_label(f) is not None]

    def members(self, label: str) -> list[er.RegistryEntry]:
        """The function's automations: what has its label (a parked one has its parking label instead), not disabled."""
        reg = er.async_get(self.hass)
        return sorted((e for e in er.async_entries_for_label(reg, label) if e.domain == "automation" and e.disabled_by is None), key=lambda e: e.entity_id)

    def masked_by(self, entry: er.RegistryEntry, joining: str | None = None) -> list[str]:
        """The paused functions this automation belongs to (joining: a function it is about to belong to too)."""
        if entry.disabled_by is not None:
            return []
        return [f for f in self.held() if f in entry.labels or f == joining]

    def _entry(self, rid: str) -> er.RegistryEntry | None:
        reg = er.async_get(self.hass)
        e = reg.entities.get_entry(rid) if hasattr(reg.entities, "get_entry") else next((x for x in reg.entities.values() if x.id == rid), None)
        return e if e is not None and e.domain == "automation" else None

    def _rid(self, entity_id: str) -> str | None:
        e = er.async_get(self.hass).async_get(entity_id)
        return e.id if e is not None and e.domain == "automation" else None

    def want(self, rid: str) -> bool | None:
        w = self.data["wants"].get(rid)
        return w["on"] if w is not None else None

    def should(self, entry: er.RegistryEntry, masked: list[str] | None = None) -> bool | None:
        """What its switch should be: False while masked (and not exempt), else its want; None: leave it as it is."""
        masked = self.masked_by(entry) if masked is None else masked
        if (masked and entry.id not in self.data["exempt"]) or self.unfinished(entry):
            return False
        return self.want(entry.id)

    # ---------- what is made again only in part (rc18; unfinished.py)

    def unfinished(self, entry: er.RegistryEntry) -> bool:
        """Does it say that it isn't finished, and nobody turned it on by hand: it stays off?"""
        if entry.id in self.data["exempt"] or entry.entity_id in self.data.get("finishing", ()):
            return False
        return self._says_so(entry)

    def _says_so(self, entry: er.RegistryEntry) -> bool:
        if entry.platform != "automation" or self.reader.note(entry.entity_id) is None:
            self._whole.discard(str(entry.unique_id))
            return False
        return str(entry.unique_id) not in self._whole

    def needs(self, entry: er.RegistryEntry) -> list[str]:
        """The labels one not finished was made for and hasn't."""
        return [x for x in (self.reader.note(entry.entity_id) or {}).get("needs", []) if x not in entry.labels]

    def lacks(self, key: str, needs: Iterable[str]) -> list[str]:
        """The names of those labels that one doesn't have (one deleted since isn't waited for)."""
        reg, there = er.async_get(self.hass), lr.async_get(self.hass)
        eid = reg.async_get_entity_id("automation", "automation", str(key))
        e = reg.async_get(eid) if eid else None
        return [lab.name for x in needs if (e is None or x not in e.labels) and (lab := there.async_get_label(x)) is not None]

    def why_unfinished(self, entity_id: str) -> str | None:
        """In words, for whoever is told that something of it failed (None: it is finished, or there is none)."""
        e = er.async_get(self.hass).async_get(entity_id)
        return "It stays off until it is finished: try again, or turn it on yourself" if e is not None and self.unfinished(e) else None

    async def born(self, key: str) -> None:
        """One made off is there, and off: its own config can be saved over it. Not there in time, it can't: Home
        Assistant would make it from that one, on. (One switched off in the registry is never loaded.)"""
        waited = 0.0
        reg = er.async_get(self.hass)
        while waited < BORN_SECONDS:
            eid = reg.async_get_entity_id("automation", "automation", str(key))
            if eid is not None and (e := reg.async_get(eid)) is not None and (self.reader.is_on(eid) is False or e.disabled_by is not None or e.id in self.data["exempt"]):
                return  # (or turned on by hand: it stays as it is)
            await asyncio.sleep(BORN_STEP)
            waited += BORN_STEP
        raise Refused("not_ready", "Home Assistant hadn't loaded it yet")

    async def landed(self, key: str) -> None:
        """Its own config is saved: Home Assistant reloads it a moment later, and what is decided of it before that is
        undone by that. (Not seen in time: it goes on, `finished` minds it.)"""
        waited = 0.0
        reg = er.async_get(self.hass)
        while waited < BORN_SECONDS:
            eid = reg.async_get_entity_id("automation", "automation", str(key))
            e = reg.async_get(eid) if eid else None
            if e is None or e.disabled_by is not None or (self.reader.note(eid) is None and self.reader.is_on(eid) is not None):
                return
            await asyncio.sleep(BORN_STEP)
            waited += BORN_STEP

    def begun(self, key: str) -> None:
        """One is made off, or is about to be."""
        self._whole.discard(str(key))

    def finished(self, key: str, off: bool) -> None:
        """It has its own config: it comes on, as a new one does (off: it was to be off), once nothing holds it, unless
        whoever made it decides something else of it."""
        self._whole.add(str(key))
        eid = er.async_get(self.hass).async_get_entity_id("automation", "automation", str(key))
        if eid is not None and (rid := self._rid(eid)) is not None:
            self._decided(rid, not off or rid in self.data["exempt"])
            self.soon()

    # ---------- changing the facts (the caller holds the engine's lock, and reconciles after)

    def check_hold(self, label: str, hold: str | None) -> None:
        """A hold of one's own never names the board's, and there is room for it."""
        if hold is not None and (not hold or hold.startswith("@")):
            raise Refused("bad_hold", "A hold can't start with @: that is the board's own")
        cur = self.holds(label)
        if hold is not None and hold not in cur and sum(1 for h in cur if h != PERSON) >= HOLDS_KEPT - 1:
            raise Refused("too_many_holds", f"This function is held by {HOLDS_KEPT - 1} automations already, so nothing was paused")

    def _capture(self) -> None:
        """Every masked automation has a want: what it is when it is first held (None while that can't be told), and
        what it turns out to be once it can. One added to a paused function is held like the rest."""
        wants = self.data["wants"]
        for label in self.held():
            for e in self.members(label):
                if (e.id not in wants or wants[e.id]["on"] is None) and not self.unfinished(e):
                    wants[e.id] = {"on": self.reader.is_on(e.entity_id)}

    def take(self, label: str, hold: str | None, by: str = "") -> dict[str, Any] | None:
        """Add a hold: what it is, {hold: {at, by}}, or None when it was there already. (What each automation is now
        becomes its want in reconcile(), before anything is switched.)"""
        key = hold or PERSON
        if key in self.data["holds"].get(label, {}):
            return None
        return self.put_back(label, {key: {"at": time.time(), "by": by}})

    def put_back(self, label: str, holds: dict[str, Any]) -> dict[str, Any]:
        """Holds as they were, each where there is none by its name now. → those"""
        hs = self.data["holds"].setdefault(label, {})
        new = {k: dict(v) for k, v in holds.items() if k not in hs}
        hs.update(new)
        if not hs:
            self.data["holds"].pop(label, None)
        return {k: dict(v) for k, v in new.items()}

    def release(self, label: str, hold: str | None) -> dict[str, Any]:
        """Let go of one hold, or with hold None of every hold: a person ending the pause. → {hold: {at, by}} let go."""
        hs = self.data["holds"].get(label, {})
        out = {k: hs.pop(k) for k in (list(hs) if hold is None else [hold] if hold in hs else [])}
        if not hs:
            self.data["holds"].pop(label, None)
        return out

    def _decided(self, rid: str, on: bool) -> None:
        """The board decided on or off: what is wanted of it now, and how it is after a start of Home Assistant. Always both:
        one written without the other is an older decision that comes back at the next start (0.39.0b8: `finished` wrote only
        what is wanted, and one made again in part, then finished while paused, stayed off after a start and the pause's end)."""
        self.data["wants"][rid] = {"on": on}
        self.data["last"][rid] = on

    def decide(self, ons: dict[str, bool]) -> list[str]:
        """A decision about automations' on and off ({entity id: on}): each one's want, to be carried out by
        reconcile() now, or when nothing holds it. → [registry id]."""
        out = []
        for eid, on in ons.items():
            rid = self._rid(eid)
            if rid is None:
                continue
            self._tries.pop(rid, None)
            self._decided(rid, bool(on))
            if not on and rid in self.data["exempt"]:
                self.data["exempt"].remove(rid)
            out.append(rid)
        return out

    def forget(self, entity_ids: list[str]) -> None:
        """Parked, or taken off the board's hands some other way: no want, no exemption (it stays as it is)."""
        for eid in entity_ids:
            if (rid := self._rid(eid)) is not None:
                self.data["wants"].pop(rid, None)
                self.data["last"].pop(rid, None)
                if rid in self.data["exempt"]:
                    self.data["exempt"].remove(rid)

    def left_off(self, entity_id: str) -> None:
        """(0.38.2) One parked, and off: it is off after a start too, until a person turns it on."""
        if (rid := self._rid(entity_id)) is not None:
            self.data["last"][rid] = False
            self._save()

    # ---------- after a start (0.38.2)

    def _functions_of(self, entry: er.RegistryEntry) -> list[str]:
        """The functions it is in, or parked from."""
        parking = self.reader.parking()
        return sorted({*(entry.labels & self.reader.functions_kept()), *(parking[x] for x in entry.labels if x in parking)})

    def _after_start(self) -> dict[str, dict[str, bool]]:
        """Home Assistant has started: each automation that came up otherwise than the board left it, with nobody having
        switched it since, is wanted as it was left: reconcile carries it out, or keeps it for when no pause holds it (what
        is wanted already is the same: every decision is both). Not one in no function any more.
        → {function label: {registry id: on}}"""
        self._starting = False
        put: dict[str, dict[str, bool]] = {}
        for rid, on in list(self.data["last"].items()):
            if (e := self._entry(rid)) is None:
                self.data["last"].pop(rid)
                continue
            now = self.reader.is_on(e.entity_id)
            if e.disabled_by is not None or now is None or now is on or self.unfinished(e):
                continue
            if not (fns := self._functions_of(e)):
                self.data["last"].pop(rid)
                continue
            self.data["wants"][rid] = {"on": on}
            for f in fns:
                put.setdefault(f, {})[rid] = on
        return put

    # ---------- the plan and the reconciler

    def plan(self, facts: dict[str, Any] | None = None, joining: dict[str, str] | None = None) -> list[dict[str, Any]]:
        """What reconcile() would do, for every automation with a want or in a paused function. Pure but for reading
        the registry and the states. facts: other facts than the kept ones (a dry run); joining: {registry id: the function it is about to be in}."""
        kept = self.data
        if facts is not None:
            self.data = facts
        try:
            rows = []
            seen: set[str] = set()
            reg = er.async_get(self.hass)
            new = [e for eid in self.reader.notes() if (e := reg.async_get(eid)) is not None]
            entries = [e for f in self.held() for e in self.members(f)] + [e for rid in self.data["wants"] if (e := self._entry(rid)) is not None] + new
            for e in entries:
                if e.id in seen or e.disabled_by is not None:
                    continue
                seen.add(e.id)
                masked = self.masked_by(e, (joining or {}).get(e.id))
                should = self.should(e, masked)
                now = self.reader.is_on(e.entity_id)
                do = None if should is None or now is None or now is should else ("turn_on" if should else "turn_off")
                rows.append({
                    "id": e.id, "entity_id": e.entity_id, "name": self.reader.name_of(e.entity_id), "who": (e.platform, str(e.unique_id)),
                    "want": self.want(e.id), "masked_by": masked, "exempt": e.id in self.data["exempt"],
                    "is": "unavailable" if now is None else "on" if now else "off", "do": do,
                })
            return rows
        finally:
            self.data = kept

    async def reconcile(self, context: Context | None, about: Iterable[str] | None, *, save: bool = True) -> dict[str, Any]:
        """Make every automation's switch what it should be, and let go of what is settled.
        about: the registry ids whoever asked is answered about (None: all of them, a pass of its own). (rc14) The
        rest of the home is seen to in the same pass, and what fails there is tried again without being said here.
        → {on: turned on, off: turned off, failed: asked and not so, pending: wanted and unavailable} (entity ids),
        why: the first refusal's words"""
        mine_only = None if about is None else set(about)
        # (asked about now: asked again now, whatever it is waiting for)
        for rid in mine_only or ():
            self._tries.pop(rid, None)
        # (a context of its own, under whoever asked: what else the asker does in theirs is told apart by the listener)
        ctx = Context(user_id=context.user_id if context else None, parent_id=context.id if context else None)
        self._own.append(ctx.id)
        self.seen(ctx, context)
        self._prune()
        self._capture()
        out: dict[str, Any] = {"on": [], "off": [], "failed": [], "pending": [], "why": None}
        clock = self.hass.loop.time()
        # (one that wasn't switched waits its own turn to be asked again: another's pass neither hurries it nor counts)
        rows = [r for r in self.plan() if r["do"] is None or (t := self._tries.get(r["id"])) is None or t["on"] is not (r["do"] == "turn_on") or t["due"] is None or t["due"] <= clock]
        whys: dict[str, str] = {}
        for do, want in (("turn_off", False), ("turn_on", True)):
            mine = [r for r in rows if r["do"] == do]
            if not mine:
                continue
            fresh = [r for r in mine if r["id"] not in self._tries]
            for batch in ([fresh] if len(fresh) > 1 else []) + [[r] for r in mine]:
                # (all at once, but for one that wasn't switched before; refused for one of them, each by itself)
                if all(self.reader.is_on(r["entity_id"]) is want for r in batch):
                    continue
                try:
                    await self.gw.action("automation", do, {"entity_id": [r["entity_id"] for r in batch]}, ctx, who={r["entity_id"]: r["who"] for r in batch})
                except Refused as err:
                    whys.update({r["id"]: str(err) for r in batch})
                    if err.code in FATAL:
                        break
            for r in mine:
                done = self.reader.is_on(r["entity_id"]) is want
                if done:
                    self._tries.pop(r["id"], None)
                    if self.want(r["id"]) is want and not r["masked_by"]:
                        self.data["last"][r["id"]] = want  # (not what a pause turns off: its hold says that)
                else:
                    t = self._tries.get(r["id"])
                    n = t["n"] + 1 if t is not None and t["on"] is want else 1
                    self._tries[r["id"]] = {"on": want, "n": n, "due": clock + RETRY_SECONDS if n <= RETRIES else None, "why": whys.get(r["id"])}
                if mine_only is not None and r["id"] not in mine_only:
                    continue
                (out["on" if want else "off"] if done else out["failed"]).append(r["entity_id"])
                if not done:
                    out["why"] = out["why"] or whys.get(r["id"])
        # settled: not masked, and as wanted (or nothing known to want)
        for rid in list(self.data["wants"]):
            e = self._entry(rid)
            if e is None:
                self._drop(rid)
                continue
            if e.disabled_by is not None:
                # (disabled in Home Assistant's settings while held: what is wanted of it is kept with the pause)
                if not self._held_label(e):
                    self._drop(rid)
                continue
            if self.unfinished(e):
                self._drop(rid)  # (whatever finishes it decides)
                continue
            if self.masked_by(e):
                continue
            w, now = self.want(rid), self.reader.is_on(e.entity_id)
            if w is None or now is w:
                self.data["wants"].pop(rid, None)  # (one not finished and turned on by hand stays exempt)
            elif now is None and (mine_only is None or rid in mine_only):
                out["pending"].append(e.entity_id)
        for rid in list(self.data["exempt"]):
            e = self._entry(rid)
            if e is None or not (self.masked_by(e) or self._says_so(e)):
                self.data["exempt"].remove(rid)
        # (refused, or not switched for some other reason: tried again a few times, a while apart, each on its own)
        todo = {r["id"] for r in self.plan() if r["do"]}
        self._tries = {rid: t for rid, t in self._tries.items() if rid in todo}
        if dues := [t["due"] for t in self._tries.values() if t["due"] is not None]:
            self.soon(max(0.0, min(dues) - self.hass.loop.time()))
        if save:
            self._save()
        # (what wasn't switched is no fact that is kept, and the Pause switch says it)
        if (said := {rid: (t["on"], t["due"] is None, t["why"]) for rid, t in self._tries.items()}) != self._said:
            self._said = said
            self._board().notify(self.hass, {"what": "pause"})
        return out

    def _held_label(self, e: er.RegistryEntry) -> bool:
        """Has it the label of a paused function (disabled or not)?"""
        return any(f in e.labels for f in self.held())

    def _drop(self, rid: str) -> None:
        self.data["wants"].pop(rid, None)
        if rid in self.data["exempt"]:
            self.data["exempt"].remove(rid)

    def _prune(self) -> None:
        """A hold on a label that is gone is gone with it (deleting a function ends its pause)."""
        labels = lr.async_get(self.hass)
        for f in list(self.data["holds"]):
            if labels.async_get_label(f) is None or not self.data["holds"][f]:
                self.data["holds"].pop(f)

    def soon(self, seconds: float = SOON_SECONDS) -> None:
        """Reconcile shortly, as a piece of the engine's work of its own (something changed outside an operation).
        Sooner than was asked before, never later."""
        due = self.hass.loop.time() + seconds
        if self._stopped or (self._later is not None and self._later_due <= due):
            return
        if self._later is not None:
            self._later()

        @callback
        def fire(_now: Any) -> None:
            self._later = None
            if not self._stopped:
                self.hass.async_create_task(self._reconcile_alone(), "functions_board pause")

        self._later, self._later_due = async_call_later(self.hass, seconds, fire), due

    async def _reconcile_alone(self) -> None:
        async def work() -> None:
            async with self.gw.lock():
                try:
                    self.gw.ready()
                except Refused:
                    return
                loaded, self._loaded = self._loaded, []
                put = self._after_start() if self._starting else {}
                res = await self.reconcile(None, None)
                switched = {rid for x in (*res["on"], *res["off"]) if (rid := self._rid(x)) is not None}
                if put := {f: ok for f, ons in put.items() if (ok := {rid: on for rid, on in ons.items() if rid in switched})}:
                    self.on_start(put)
                for rid in dict.fromkeys(loaded):
                    if (e := self._entry(rid)) is not None and e.entity_id in res["off"]:
                        self.on_loaded(e, self.masked_by(e))

        await self.gw.whole(work(), "pause.reconcile")

    # ---------- listening

    @staticmethod
    @callback
    def _is_automation(data: Any) -> bool:
        return str(data.get("entity_id", "")).startswith("automation.")

    @callback
    def _on_state(self, event: Event) -> None:
        new, old = event.data.get("new_state"), event.data.get("old_state")
        ns, os_ = (new.state if new is not None else None), (old.state if old is not None else None)
        e = er.async_get(self.hass).async_get(event.data["entity_id"])
        if e is None or ns not in ("on", "off"):
            return
        own = event.context.id in self._own
        if os_ not in ("on", "off") or (os_ != ns and not own):
            self._tries.pop(e.id, None)  # (there again, or switched by someone: whatever wasn't done before is over)
        wants, exempt = self.data["wants"], self.data["exempt"]
        # (0.38.2) not as the board left it any more, by whoever's hand: theirs is the newer decision. Not what Home
        # Assistant loads as it starts (that is what is put right; that it ran before that is no switch: on, and still on),
        # nor one a pause turns off again at once
        if not own and self.data["last"].get(e.id, ns == "on") is not (ns == "on") and (os_ != ns if os_ in ("on", "off") else not (self._starting or self.masked_by(e))):
            self.data["last"].pop(e.id)
            self._save()
        if ns == "on" and not own and self.unfinished(e):
            if os_ != "off":
                self.soon()  # (Home Assistant loaded it on: off again)
                return
            # turned on by hand: it is on from here, finished or not
            exempt.append(e.id)
            self._save()
        elif ns == "off" and e.id in exempt and not self.masked_by(e):
            exempt.remove(e.id)  # (one not finished, and off again: by hand, or as it was loaded)
            self._save()
        if self.masked_by(e):
            if ns == "on" and not own and os_ == "off":
                # turned on by hand (or by someone's automation) during the pause: left on until the pause ends
                if e.id not in exempt:
                    exempt.append(e.id)
                wants[e.id] = {"on": True}
                self._save()
            elif ns == "on" and not own and e.id not in exempt:
                # Home Assistant loaded it turned on: off again at once (the backstop; what could be foreseen was refused)
                if self.want(e.id) is None:
                    wants[e.id] = {"on": True}
                self._loaded.append(e.id)
                self.soon()
            elif ns == "off" and os_ == "on" and not own and e.id in exempt:
                exempt.remove(e.id)
                if self.unfinished(e):
                    wants.pop(e.id, None)  # (0.38.1: whatever finishes it decides; nothing is wanted of it till then)
                else:
                    wants[e.id] = {"on": False}
                self._save()
            elif e.id not in wants or self.want(e.id) is None:
                self.soon()
        elif e.id in wants:
            if os_ in ("on", "off") and os_ != ns and not own:
                # switched by hand since a decision that couldn't be carried out: the newest decision is this one
                wants.pop(e.id)
                self._save()
            else:
                self.soon()  # a decision that waited for it to be available

    @callback
    def _on_registry(self, event: Event) -> None:
        """A label added or taken off, an automation enabled, disabled or removed, a label deleted: who is masked may
        have changed."""
        if event.data.get("action") == "remove" and str(event.data.get("entity_id", "")).startswith("automation."):
            # (one deleted: nothing is wanted of it, and a hand that turned it on is forgotten)
            for rid in [r for r in {*self.data["wants"], *self.data["exempt"], *self.data["last"]} if self._entry(r) is None]:
                self._drop(rid)
                self.data["last"].pop(rid, None)
            self._save()  # (rc19: at once, also when nothing is left to be done: a restart must not find it again)
        if self.data["holds"] or self.data["wants"]:
            self.soon()

    @callback
    def _on_label(self, event: Event) -> None:
        """A label deleted: its function's pause ends with it, and nothing done to that function before can be taken
        back (rc14: at once, so a label made again under the same id is a new function, with nothing of the old one's)."""
        if event.data.get("action") == "remove":
            gone = event.data.get("label_id")
            if self.data["holds"].pop(gone, None) is not None:
                self._save()
            self._ops = {k: op for k, op in self._ops.items() if op["label"] != gone}
        self._on_registry(event)

    # ---------- what Home Assistant loads turned on (rc14: asked by the gateway, whatever is being carried out)

    @contextlib.contextmanager
    def ending(self, label: str | None) -> Iterator[None]:
        """A person is ending this function's pause with what is carried out inside (Make active from the board): its
        holds no longer keep anything from loading on. (The engine's lock is held: one at a time.)"""
        was, self._ending = self._ending, label
        try:
            yield
        finally:
            self._ending = was

    def _would_hold(self, labels: Iterable[str]) -> list[str]:
        labs = set(labels)
        return [f for f in self.held() if f in labs and f != self._ending]

    def _refuse_load(self, name: str, held: list[str]) -> Refused:
        by = ", ".join(self.reader.name_of_label(f) for f in held)
        return Refused("held_load", f"{name} would come on as Home Assistant loads it while {by} is paused: resume {by} first")

    def _whose(self, key: str, joins: Iterable[str] | None) -> tuple[er.RegistryEntry | None, set[str], bool]:
        """(rc15) An automation by the id its config is under, there or about to be made: its registry entry if it has
        one, the labels it has or will be given back, and whether no pause turns it off (disabled, or on by hand)."""
        reg = er.async_get(self.hass)
        eid = reg.async_get_entity_id("automation", "automation", str(key))
        if eid and (e := reg.async_get(eid)) is not None:
            # (rc16: one not finished is whose it was made for, unless this makes it someone's)
            return e, {*e.labels, *(self.needs(e) if joins is None else ())}, e.disabled_by is not None or e.id in self.data["exempt"]
        if (kept := self.reader.remembered("automation", key)) is None:
            return None, set(self.held()), False  # (it can't be told whose it was: anyone's who is paused)
        return None, *kept

    def holders(self, key: str, joins: Iterable[str] | None = None, ending: str | None = None) -> list[str]:
        """(rc15) The paused functions that hold it, or will as soon as it is made."""
        _e, has, free = self._whose(key, joins)
        return [] if free else [f for f in self.held() if f != ending and (f in has or f in set(joins or ()))]

    def loading(self, key: str, run: Any, joins: Iterable[str] | None = None, *, off: bool = False, ending: str | None = None, of: str | None = None) -> dict[str, Any]:
        """(rc15) The one rule for an automation about to be saved under this id, asked before a switch (its refusals and
        its dry run) and again by the gateway as it saves. run: its config, a blueprint's filled in; joins: labels it is
        about to have; off: it is to be off once it is there; ending: a function whose pause ends with this; of: the kept copy it is made
        from (one made from a copy is always made off first, so that what is left of it can be told from another's).
        → {how, why, held_by, brief}. how:
          "as it is": nothing holds it, or it comes up off, or as it was, which is off
          "off": it is made anew and would come on by default, so it is made off first (`born`)
          "refused": a pause holds it and its own config says to come on (why: initial_state), or may (unreadable)
        brief: it is to be off, nothing holds it, and its own config has it come on first, for a moment."""
        fine = {"how": "as it is", "why": None, "held_by": [], "brief": False}
        e, _has, free = self._whose(key, joins)
        first = {**fine, "how": "off", "brief": off and loads_on(run) is True}
        if free:
            return first if of and e is None else fine
        held = self.holders(key, joins, ending)
        if (on := loads_on(run)) is not False:
            if held and isinstance(run, dict) and e is not None and self.hass.states.get(e.entity_id) is not None and self.reader.running_config("automation", e.entity_id) == {**run, "id": str(key)}:
                return fine  # (rc16: it runs exactly that, which is when Home Assistant keeps it as it is and loads nothing)
            if held:
                return {**fine, "how": "refused", "why": "initial_state" if on else "unreadable", "held_by": held}
            return first if of and e is None else {**fine, "brief": off and on is True}
        if of and e is None:
            return first
        if not (off or held) or run.get("initial_state") is not None or (e is not None and self.hass.states.get(e.entity_id) is not None):
            return fine
        return {**fine, "how": "off"}

    async def may_load(self, key: str, cfg: Any, joins: Iterable[str] | None = None, off: bool = False, of: str | None = None) -> str:
        """An automation's config is about to be saved: may Home Assistant load it? → "as it is" or "off" (`loading`),
        or Refused."""
        res = self.loading(key, await self.reader.filled(cfg), joins, off=off, ending=self._ending, of=of)
        if res["how"] == "refused":
            raise self._refuse_load(str((cfg or {}).get("alias") or key) if isinstance(cfg, dict) else str(key), res["held_by"])
        return res["how"]

    def may_enable(self, entry: er.RegistryEntry) -> None:
        """One switched off in the registry is about to be enabled: it comes up as it last was, which nobody can tell."""
        if entry.domain == "automation" and entry.disabled_by is not None and (held := self._would_hold(entry.labels)):
            raise self._refuse_load(self.reader.name_of(entry.entity_id), held)

    # ---------- the operations (called with the engine's lock held)

    # (each keeps its facts and its switches in step: nothing between a changed fact and reconcile() awaits)

    async def pause(self, label: str, *, hold: str | None = None, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Pause: the function gains a hold (always, with nothing on too), and what it holds is turned off.
        → {off, not, held_by, took: {hold: {at, by}}, empty when it was there}"""
        self.gw.ready()
        self.check_hold(label, hold)
        took = self.take(label, hold, by)
        # (asked again while one was turned on by hand: a newer decision, so it is off like the rest)
        for e in self.members(label):
            if e.id in self.data["exempt"]:
                self.data["exempt"].remove(e.id)
        res = await self.reconcile(context, [e.id for e in self.members(label)])
        return {"off": res["off"], "not": res["failed"], "held_by": self.holds(label), "took": took or {}, "why": res["why"]}

    async def resume(self, label: str, *, hold: str | None = None, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Resume: with a hold, that hold is let go; with none (a person), every hold of the function. What nothing
        holds any more goes to what is wanted of it.
        → {on, not, waiting: wanted and unavailable, held_by: who still holds this function, released: {hold: {at, by}},
        elsewhere: {entity id: the other function whose pause still holds it}}"""
        self.gw.ready()
        if hold is not None and (not hold or hold.startswith("@")):
            raise Refused("bad_hold", "A hold can't start with @: that is the board's own")
        members = self.members(label)
        released = self.release(label, hold)
        res = await self.reconcile(context, [e.id for e in members])
        return {
            "on": res["on"], "not": res["failed"], "waiting": res["pending"],
            "held_by": self.holds(label), "why": res["why"], "released": released, "elsewhere": self._elsewhere(label, members),
        }

    def _elsewhere(self, label: str, members: list[er.RegistryEntry]) -> dict[str, str]:
        """With this function's pause ended, which of these are wanted on and held off by another function's still."""
        return {} if self.holds(label) else {e.entity_id: fs[0] for e in members if self.want(e.id) and e.id not in self.data["exempt"] and (fs := self.masked_by(e))}

    async def decided(self, label: str, ons: dict[str, bool], *, attended: bool, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """A decision about this function's automations' on and off (a version made active, Turn on): attended (a
        person on the board), every hold of the function is let go first; then each automation's want, carried out
        for what nothing holds and waiting for the rest.
        → {on, off, failed, pending, waits: wanted on and held off, elsewhere: {entity id: function} of those held by
        another function, also_failed: others of the function that its pause let go of and that didn't switch, released: {hold: {at, by}}, decided: [registry id], before: {registry id: on}}"""
        self.gw.ready()
        released = self.release(label, None) if attended else {}
        # what each was before: its want if it had one, else its switch (None: neither could be told)
        before = {rid: self.meant(rid) for eid in ons if (rid := self._rid(eid)) is not None}
        # (rc18) one not finished: a person's word turns it on; anyone else's isn't taken, for it stays off, and what is
        # wanted of it is for whatever finishes it to say
        # (one another function's pause holds too isn't turned on by that word: that pause is still on)
        open_ = {eid: e for eid, on in ons.items() if on and (e := er.async_get(self.hass).async_get(eid)) is not None and self.unfinished(e)}
        for eid in [x for x, e in open_.items() if attended and not self.masked_by(e)]:
            self.data["exempt"].append(open_.pop(eid).id)
        gens = self.decide({eid: on for eid, on in ons.items() if eid not in open_})
        res = await self.reconcile(context, [*gens, *((e.id for e in self.members(label)) if released else ())])
        for eid, on in ons.items():
            if on and eid not in res["failed"] and (why := self.why_unfinished(eid)) is not None:
                res["failed"].append(eid)
                res["why"] = res["why"] or why
        also = [x for x in res["failed"] if x not in ons]
        res["failed"] = [x for x in res["failed"] if x in ons]
        waits, elsewhere = [], {}
        for eid, on in ons.items():
            e = er.async_get(self.hass).async_get(eid)
            if e is None or not on or eid in res["failed"] or not (fs := self.masked_by(e)) or e.id in self.data["exempt"]:
                continue
            waits.append(eid)
            if label not in fs:
                elsewhere[eid] = fs[0]
        return {**res, "also_failed": also, "waits": waits, "elsewhere": elsewhere, "released": released, "decided": gens, "before": before}

    def preview(self, label: str, ons: dict[str, bool], *, attended: bool, finishes: Iterable[str] = ()) -> dict[str, Any]:
        """What decided() would do, with nothing changed: the same facts, the same plan. finishes (rc16, rc18): those not
        finished that a whole switch finishes first (it has their whole config).
        → {turn_on, turn_off: [entity id], waits, elsewhere: {entity id: function}, paused_by: [hold]}"""
        facts = {"holds": {f: dict(hs) for f, hs in self.data["holds"].items()}, "wants": {k: dict(v) for k, v in self.data["wants"].items()}, "exempt": list(self.data["exempt"]), "finishing": set(finishes)}
        if attended:
            facts["holds"].pop(label, None)
        for eid, on in ons.items():
            if (rid := self._rid(eid)) is not None:
                facts["wants"][rid] = {"on": bool(on)}
                if not on and rid in facts["exempt"]:
                    facts["exempt"].remove(rid)
        # (every automation a version has is in the function once it is made active, in it now or not)
        joining = {rid: label for eid in ons if (rid := self._rid(eid)) is not None}
        rows = {r["entity_id"]: r for r in self.plan(facts, joining)}
        out: dict[str, Any] = {"turn_on": [], "turn_off": [], "waits": [], "elsewhere": {}, "paused_by": list(facts["holds"].get(label, {}))}
        for eid, on in ons.items():
            r = rows.get(eid)
            if r is None:
                continue
            if r["do"]:
                out[r["do"]].append(eid)
            if on and r["masked_by"] and not r["exempt"]:
                out["waits"].append(eid)
                if label not in r["masked_by"]:
                    out["elsewhere"][eid] = r["masked_by"][0]
        return out

    def load_risks(self, label: str, *, attended: bool, saves: list[dict[str, Any]], enabled: list[dict[str, Any]]) -> dict[str, list[Any]]:
        """Which automations a switch would have Home Assistant load turned on while a pause holds them off (R9-02,
        R10-01, R10-02): the switch is refused before its first write if any.
          saves: [{key: the id its config is under, name, cfg: filled in, off: the version has it off}], what is written
          over and what is made (again) alike, all of which will be this function's; (rc15) each by its id, so two of
          one name are two; enabled: the same for those to be enabled in the registry, with their entity_id.
        → {risks: [{name, why: enabled | initial_state | unreadable, held_by: [function label]}],
        brief: [name] of those the version has off that come on for a moment first, or may}"""
        reg = er.async_get(self.hass)
        ending = label if attended else None
        risks: list[dict[str, Any]] = []
        keys = set()
        brief = []
        for x in enabled:
            e = reg.async_get(x["entity_id"])
            if e is None or e.domain != "automation" or e.id in self.data["exempt"]:
                continue
            keys.add(str(e.unique_id))
            # (by its labels: one disabled is held once it is enabled)
            if held := [f for f in self.held() if f != ending and (f in e.labels or f == label)]:
                risks.append({"name": x["name"], "why": "enabled", "held_by": held})
            elif x["off"] and not (isinstance(x["cfg"], dict) and x["cfg"].get("initial_state") is not None and loads_on(x["cfg"]) is False):
                # (rc16) it comes up as its config says, or, where that says nothing, as it was when it was disabled
                brief.append(x["name"])
        for x in saves:
            if str(x["key"]) in keys:
                continue
            res = self.loading(x["key"], x["cfg"], [label], off=x["off"], ending=ending)
            if res["how"] == "refused":
                risks.append({"name": x["name"], "why": res["why"], "held_by": res["held_by"]})
            elif res["brief"]:
                brief.append(x["name"])
        return {"risks": risks, "brief": brief}

    def unswitched(self, label: str) -> list[dict[str, Any]]:
        """(rc15) The function's automations Home Assistant was asked to switch and didn't: what each should be, why it
        isn't, and whether it is asked again by itself (else with the next change anywhere, or when asked)."""
        return [
            {"entity_id": e.entity_id, "to": "on" if t["on"] else "off", "why": t.get("why"), "again": t["due"] is not None}
            for e in self.members(label) if (t := self._tries.get(e.id)) is not None
        ] + [{"entity_id": e.entity_id, "to": "on", "why": why, "again": False} for e in self.members(label) if (why := self.why_unfinished(e.entity_id)) is not None]

    # ---------- the board's Undo and Redo

    # One rule, the board's everywhere (0.38.1): a step is taken back while what it left is still so. What it left is looked
    # at, never who decided last: that was kept beside the facts (a mark for each decision, a token for each hold), and
    # each way of putting something back as it was had to put the mark back too. Three in a row didn't.

    def keep_op(self, label: str, what: str, *, took: dict[str, Any] | None = None, released: dict[str, Any] | None = None, decided: list[list[Any]] | None = None) -> str:
        """What one of the board's choices did, for its Undo: the holds it took and let go, as they were, and what it decided
        ([[registry id, before, after]]). In memory only (lost at a restart). Its id."""
        op_id = uuid.uuid4().hex[:12]
        self._ops[op_id] = {"id": op_id, "label": label, "what": what, "took": took or {}, "released": released or {}, "decided": decided or [], "undone": False}
        while len(self._ops) > OPS_KEPT:
            self._ops.pop(next(iter(self._ops)))
        return op_id

    def meant(self, rid: str) -> bool | None:
        """What an automation is to be: what is wanted of it, else what it is (None: neither can be told)."""
        e = self._entry(rid)
        return want if (want := self.want(rid)) is not None else self.reader.is_on(e.entity_id) if e is not None else None

    def _stands(self, label: str, rid: str, after: bool) -> bool:
        """Is what a choice decided still so: the automation is in the function, and is to be what it was left. One that
        can't be told (unavailable, and nothing waiting to be done to it) isn't known to be, so it is left alone."""
        e = self._entry(rid)
        return e is not None and label in e.labels and self.meant(rid) is after

    def forget_ops(self) -> None:
        """(The integration deleted with its data: no Undo of what was done before.)"""
        self._ops.clear()

    def _op(self, op_id: str, direction: str) -> dict[str, Any]:
        op = self._ops.get(op_id)
        if op is None or op["undone"] is (direction == "undo"):
            raise Refused("not_found", "This can't be taken back any more: Home Assistant was restarted since, or it was too long ago")
        return op

    def check_op(self, op_id: str, direction: str) -> dict[str, Any]:
        """What taking it back (or doing it again) would find changed since.
        → {n: what it would still change, changed: [entity id] no longer as it was left, gone: [hold] let go since,
        held_by: who else holds the function}"""
        op = self._op(op_id, direction)
        holds = self.data["holds"].get(op["label"], {})
        # (after an Undo the record's roles are swapped, so "took" is always what to let go of. One let go and taken again
        # since is another hold: its own record says when, and by whom)
        gone = [k for k, was in op["took"].items() if holds.get(k) != was]
        changed = [e.entity_id for rid, _b, after in op["decided"] if not self._stands(op["label"], rid, after) and (e := self._entry(rid)) is not None]
        n = len(op["took"]) - len(gone) + len([k for k in op["released"] if k not in holds]) + len(op["decided"]) - len(changed)
        return {"n": n, "changed": changed, "gone": gone, "held_by": [h for h, is_ in holds.items() if op["took"].get(h) != is_]}

    async def back_op(self, op_id: str, direction: str, *, by: str = "", context: Context | None = None) -> dict[str, Any]:
        """Take one of the board's choices back, or do it again: let go of the holds it took that are still those; put back
        the holds it let go, as they were; decide back each automation that is still as it left it. Then reconcile.
        Afterwards the record is its own inverse, so Redo is this again."""
        self.gw.ready()
        op = self._op(op_id, direction)
        label = op["label"]
        ending = bool(op["took"])
        # (rc14) room for the holds it takes again, looked at before anything is let go: no hold is lost to one more
        holds = self.data["holds"].get(label, {})
        mine = [k for k, was in op["took"].items() if holds.get(k) == was]
        after = ({*holds} - {*mine} | {*op["released"]}) - {PERSON}
        if len(after) >= HOLDS_KEPT:
            raise Refused("too_many_holds", f"This function would be held by {len(after)} automations, and there is room for {HOLDS_KEPT - 1}: nothing was changed")
        # (looked at before anything is let go or taken: that changes what is wanted)
        stands = [row for row in op["decided"] if row[1] is not None and self._stands(label, row[0], row[2])]
        skipped = [row for row in op["decided"] if row not in stands]
        let_go = {k: v for x in mine for k, v in self.release(label, x).items()}
        taken = self.put_back(label, op["released"])
        self.decide({e.entity_id: before for rid, before, _after in stands if (e := self._entry(rid)) is not None})
        # (rc14) one turned on by hand while another held the function is a newer decision than the pause taken again:
        # it stays on, and that is said
        by_hand = [e.entity_id for e in self.members(label) if e.id in self.data["exempt"]] if taken else []
        res = await self.reconcile(context, {*(e.id for e in self.members(label)), *(rid for rid, *_ in op["decided"])})
        # its own inverse: what was let go is what Redo takes again, and so on; what was skipped stays skipped
        op.update(took=taken, released=let_go, decided=[[rid, after, before] for rid, before, after in stands], undone=direction == "undo")
        # (kept: it was to end a pause, and another hold, or the same taken again since, still keeps these off)
        kept = self.view(label)["waiting"] if ending and self.holds(label) else []
        return {**res, "kept": kept, "let_go": [*let_go], "taken": [*taken], "skipped": list(dict.fromkeys([*(e.entity_id for rid, *_ in skipped if (e := self._entry(rid)) is not None), *by_hand])), "held_by": self.holds(label), "elsewhere": self._elsewhere(label, self.members(label))}

    # ---------- what the entities and the board are told

    def view(self, label: str) -> dict[str, Any]:
        """A function's pause, in one place: paused (it has a hold), by whom, which of its automations wait to come on
        when nothing holds them, which wait only to be available, and each member's own state of affairs."""
        holds = self.holds(label)
        members = []
        for e in self.members(label):
            masked = self.masked_by(e)
            members.append({"entity_id": e.entity_id, "masked_by": masked, "want": self.want(e.id), "exempt": e.id in self.data["exempt"]})
        return {
            "paused": bool(holds), "holds": holds,
            "waiting": [m["entity_id"] for m in members if m["masked_by"] and m["want"] and not m["exempt"]],
            "pending": [m["entity_id"] for m in members if not m["masked_by"] and m["want"] is not None],
            "members": members,
        }

    def state(self) -> dict[str, Any]:
        """Every function's view that has anything to say (functions_board/pause_state): one with no hold, nothing
        waiting and nothing held by another function's pause is left out. (rc14) One hidden from the board and held still
        is in it: its pause goes on."""
        out = {f: self.view(f) for f in dict.fromkeys([*self.reader.functions(), *self.held()])}
        return {f: v for f, v in out.items() if v["paused"] or v["pending"] or any(m["masked_by"] for m in v["members"])}

    def counts(self) -> dict[str, Any]:
        """For the diagnostics file: who holds what, how many wait. No automation."""
        wants = [w["on"] for w in self.data["wants"].values()]
        return {
            "functions": {f: {"holds": list(hs)} for f, hs in self.data["holds"].items()},
            "wants": {"on": wants.count(True), "off": wants.count(False), "unknown": wants.count(None)},
            "exempt": len(self.data["exempt"]),
            "last": len(self.data["last"]),
            "unfinished": len(self.reader.notes()),
        }

    def wanted(self, entity_id: str) -> bool | None:
        """What an automation is but for a pause: its want while one holds it off, else its switch."""
        e = er.async_get(self.hass).async_get(entity_id)
        if e is not None and e.id not in self.data["exempt"] and self.masked_by(e) and (w := self.want(e.id)) is not None:
            return w
        return self.reader.is_on(entity_id)

    # ---------- a pause from before rc11, carried over once

    def carry_over(self, layouts: Any) -> bool:
        """Layouts that keep a pause the old way (paused, pausedIds, holds, holdTokens): their holds become holds
        (a list with none is a person's), each listed automation is wanted on, and the keys leave the layout
        (changed in place). (rc14) Each is found by who it was, where that was kept, and only there: one gone is left
        out, never another thing given its entity id since. And only what is in the function still: one taken out of it
        while it was paused stayed off then too. True when anything was carried."""
        if not isinstance(layouts, dict):
            return False
        reg = er.async_get(self.hass)
        any_ = False
        for label, lay in layouts.items():
            if not isinstance(lay, dict) or not any(k in lay for k in ("paused", "pausedIds", "holds", "holdTokens")):
                continue
            any_ = True
            paused = [x for x in lay.pop("paused", None) or [] if isinstance(x, str)]
            ids = lay.pop("pausedIds", None)
            ids = ids if isinstance(ids, dict) else {}
            holds = [h for h in lay.pop("holds", None) or [] if isinstance(h, str) and h]
            lay.pop("holdTokens", None)
            if paused and not holds:
                holds = [PERSON]
            for h in holds:
                self.data["holds"].setdefault(label, {}).setdefault(h, {"at": time.time(), "by": ""})
            for eid in paused:
                uid = ids.get(eid)
                e = reg.async_get(reg.async_get_entity_id("automation", "automation", str(uid)) or "") if uid else reg.async_get(eid)
                if e is None or e.domain != "automation" or label not in e.labels:
                    _LOGGER.warning("%s was turned off by an earlier version's Pause of %s, and is gone or no longer in it: left as it is", eid, label)
                    continue
                self.data["wants"].setdefault(e.id, {"on": True})
        return any_
