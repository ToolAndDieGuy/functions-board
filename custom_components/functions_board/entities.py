"""The board in Home Assistant (0.38.0, step 3).

Each function is a device of its own, named as the function (with "(Node-RED hybrid)" after its name while Node-RED
flows work on its pieces), whose link opens its board, with entities that say how it stands and do what the board
does:

  select         Version              the version it was last made from; choosing one makes it active
  switch         Pause                on while the board's Pause is in effect; on pauses, off resumes
  button         Go back              makes active what it was before its last switch
  sensor         Status               all on, paused, as saved, partly on, all off, no automations
  sensor         Last run             its newest automation or script run, and which
  sensor         Parked               how many of its pieces are parked, and which
  sensor         Automations on       (disabled to start) how many of its automations are on
  binary_sensor  Problem              something its automations or scripts use is gone (what missing.py finds)
  binary_sensor  Changed since saved  it differs from the version it was last made from
  binary_sensor  Running              (disabled to start) an automation or script of it is running
  event          Changes              a version made active, saved or deleted; paused, resumed; edited; a switch failed

and one device for the board itself: Functions with a problem, Parked, Last snapshot, Mode, Take a snapshot.

Entity ids are pinned to the function's plain name when they are made (select.porch_version), so a hybrid's tag never
lands in them; a function renamed renames its device and leaves its entity ids alone, as Home Assistant does.

What they show is worked out here, by the Hub, from what Home Assistant holds (states, registries) and what the
integration keeps (layouts, versions, what the missing-reference look found): a quick look a moment after anything
that matters changes, and a slow one (each function read as a version, to tell "changed since saved") a while after
its configs, helpers or registry settings change. Everything they do goes through the engine (switching.py), and so
through the write gateway, which also makes every change to the integration's own devices.

Who may: administrators and automations (a call with no person) switch versions, go back and take snapshots; anyone
signed in may pause and resume. From Home Assistant a switch is whole or refused, as the engine has it.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_RESTORED, EVENT_CALL_SERVICE, EVENT_CORE_CONFIG_UPDATE, EVENT_HOMEASSISTANT_STARTED, EVENT_STATE_CHANGED, STATE_OFF, Platform
from homeassistant.core import CALLBACK_TYPE, Context, CoreState, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import (
    area_registry as ar,
    category_registry as cr,
    device_registry as dr,
    entity_registry as er,
    label_registry as lr,
)
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.event import async_call_later
from homeassistant.util import dt as dt_util, slugify

from . import changes
from .const import DOMAIN, PANEL_URL, SIGNAL_UPDATED
from .gateway import Refused
from .missing import SIGNAL_MISSING
from .reader import Unread
from .soon import Soon
from .storage import Kept

_LOGGER = logging.getLogger(__name__)

PLATFORMS = [Platform.BINARY_SENSOR, Platform.BUTTON, Platform.EVENT, Platform.SELECT, Platform.SENSOR, Platform.SWITCH]
HYBRID = "{name} (Node-RED hybrid)"
BOARD_DEVICE = "board"
BOARD_NAME = "Functions Board"
# a function's own: its device's identifier, and its entities' unique ids, start so (the board's with "board_")
FN_PREFIX = "fn_"
SIGNAL_FN = "functions_board_fn_{}"
SIGNAL_BOARD = "functions_board_board"
QUICK_SECONDS = 1.0
SLOW_SECONDS = 15.0
SOON_SECONDS = 2.0
# (0.39.0b11) entities set up again are told once they have come: so long after the last, and no later than that after the first. More than
# so many are told as many, not by name
ANEW_AFTER, ANEW_MOST, ANEW_NAMED = 1.0, 10.0, 200
# (0.39.0) for this long after a switch, the function's fingerprint moving is the switch's doing, whichever look sees it. Home
# Assistant loads a saved automation a moment after it says it is saved, so a look right after a switch can still read it as it
# ran before: the look after that one sees it move, and it is no edit
SWITCH_SETTLES = 10.0
STATUSES = ["all_on", "paused", "as_saved", "partly_on", "all_off", "some_unavailable", "no_automations"]
# what Home Assistant calls an asker with no person (an automation, a script it started, Home Assistant itself)
NOBODY = "Home Assistant"
# the domains whose state changes can change what a version keeps (a helper's settings, or a setting's value)
SLOW_DOMAINS = frozenset({"input_boolean", "input_number", "input_text", "input_select", "input_datetime", "input_button", "counter", "timer", "schedule"})
_REGISTRIES = (
    er.EVENT_ENTITY_REGISTRY_UPDATED,
    dr.EVENT_DEVICE_REGISTRY_UPDATED,
    lr.EVENT_LABEL_REGISTRY_UPDATED,
    cr.EVENT_CATEGORY_REGISTRY_UPDATED,
    ar.EVENT_AREA_REGISTRY_UPDATED,  # (what a floor holds)
)


def status_of(now: dict[str, bool | None], ref: dict[str, bool] | None, held: bool = False) -> str | None:
    """Where a function's automations stand (the board's onState, lib/home.js): all on; paused (it has a hold,
    pause.py); as saved (on and off exactly as the version it is told against, and
    nothing off that the version doesn't have); all off; else partly on. No automations: none; None: none of them is
    on or off (all unavailable). (rc5, A4) Some unavailable (neither on nor off: not loaded, a config Home Assistant
    couldn't set up) and some not: said as that, before anything else. "All on" with one of two unknown told a
    dashboard or an automation that all was well just when it wasn't."""
    if not now:
        return "no_automations"
    ids = [k for k, x in now.items() if x is not None]
    if not ids:
        return None
    if len(ids) != len(now):
        return "some_unavailable"
    off = [k for k in ids if not now[k]]
    if held:
        return "paused"
    if not off:
        return "all_on"
    if ref:
        shared = [k for k in ids if k in ref]
        if shared and all(ref[k] == now[k] for k in shared) and all(k in ref for k in off):
            return "as_saved"
    return "all_off" if len(off) == len(ids) else "partly_on"


NO_VALUE = frozenset({"unknown", "unavailable"})


def option_names(versions: list[dict[str, Any]], current: str | None) -> dict[str, str]:
    """The Version select's options, {name: version id}: every version a person saved (an auto-save only while it is
    the one the function was last made from), oldest first. (rc5, A2) A name two of them share (kept from before a
    name had to be one of a kind) is shown for each with the start of its own id, "Winter (3a4b)", and for neither
    alone: a number by its place in the list moved to another version when the first was deleted, so an automation
    choosing "Winter" got the other one. With one of them gone, the one left is "Winter", the only version named so."""
    shown = [v for v in versions if not v.get("auto") or v["id"] == current]
    names = [str(v.get("name") or v["id"]).strip() for v in shown]
    keys = [n.casefold() for n in names]
    # (rc8, R7-02) every option is one of a kind, whatever the names: a label made with an id's start is made longer
    # while it is another version's name or label (a version saved as "Winter (3a4b)" took the option of one of two
    # older Winters, so two options stood for three versions and an automation's choice moved)
    taken = {k for k in keys if keys.count(k) == 1}
    out: dict[str, str] = {}
    for v, name, key in zip(shown, names, keys):
        # (rc21) ... and a version named "unknown" or "unavailable" is shown with its id's start too: as the select's
        # state, the bare word is Home Assistant's own for no value, so has_value() and every "is it available" test
        # took a working select for a broken one
        if keys.count(key) > 1 or key in NO_VALUE:
            n = 4
            while f"{name} ({v['id'][:n]})".casefold() in taken and n < len(v["id"]):
                n += 2
            name = f"{name} ({v['id'][:n]})"
            taken.add(name.casefold())
        out[name] = v["id"]
    return out


@dataclass
class View:
    """How one function stands, as its entities say it."""

    label: str
    name: str = ""
    hybrid: bool = False
    autos: list[str] = field(default_factory=list)
    on: int = 0
    status: str | None = None
    # (rc5, A3) what Pause turned off and still holds: the same automations, still off (or unavailable, to turn on
    # when they are back). The Pause switch is on while there is any.
    held: list[str] = field(default_factory=list)
    # (rc8, R7-06) who holds the pause, in words: a person, and the automations with a hold of their own
    held_by: list[str] = field(default_factory=list)
    unswitched: list[dict[str, Any]] = field(default_factory=list)  # (rc15) asked for, and not done by Home Assistant
    holding: bool = False
    unavailable: int = 0
    problems: list[tuple[str, str, str]] | None = None
    # (0.39.0) its automations that are not as usual (early.py), less those said to be intended
    unusual: list[dict[str, Any]] = field(default_factory=list)
    # (0.39.0) what its automations did today, together (days.py): { ran, failed, secs, stopped, more }
    today: dict[str, Any] = field(default_factory=dict)
    parked: list[str] = field(default_factory=list)
    last_run: datetime | None = None
    last_run_of: str | None = None
    running: list[str] = field(default_factory=list)
    options: dict[str, str] = field(default_factory=dict)
    source: dict[str, Any] | None = None
    prev: str | None = None
    # from the slow look: changed since the version it was last made from (None: no such version, or not read);
    # the version on and off are told against, and what it says
    changed: bool | None = None
    ref: dict[str, Any] | None = None
    ref_on: dict[str, bool] | None = None
    looked: bool = False

    @property
    def device_name(self) -> str:
        return HYBRID.format(name=self.name) if self.hybrid else self.name

    @property
    def current(self) -> str | None:
        vid = (self.source or {}).get("id")
        return next((n for n, i in self.options.items() if i == vid), None)


def _clean_changed(raw: Any) -> dict[str, dict[str, Any]]:
    """What is kept of when each function changed, only what is sound."""
    return {
        k: {"print": v["print"], "at": v["at"]}
        for k, v in (raw.items() if isinstance(raw, dict) else ())
        if isinstance(v, dict) and isinstance(v.get("print"), str) and isinstance(v.get("at"), int) and not isinstance(v["at"], bool)
    }


class Hub:
    """The functions as Home Assistant's entities show them: their views, their devices, and what they do."""

    def __init__(self, hass: HomeAssistant, board: Callable[[], Any], entry: ConfigEntry) -> None:
        self.hass = hass
        self._board = board
        self.entry = entry
        self.views: dict[str, View] = {}
        self.board_view: dict[str, Any] = {"problems": None, "parked": 0, "last_snapshot": None}
        self._adders: list[Callable[[list[str]], None]] = []
        self._unsubs: list[CALLBACK_TYPE] = []
        self._quick: CALLBACK_TYPE | None = None
        self._slow: CALLBACK_TYPE | None = None
        self._slow_due = 0.0
        self._slow_running = False
        self._slow_again = False
        self._unlooked: set[str] = set()
        # (0.39.0b11) entities set up again, or no more, since boards were last told
        self._anew: set[str] = set()
        self._anew_soon = Soon(hass, ANEW_AFTER, ANEW_MOST, self._tell_anew)
        # each function's fingerprint at the last slow look, and when each function was switched since (not an edit)
        self._prints: dict[str, str] = {}
        self._switched: dict[str, float] = {}
        # (0.38.0) when each function last changed (an edit, or a version made active), for Home's order by it: kept
        # with the fingerprint it had then, so what changed while Home Assistant was off counts too. {label: {print, at}}
        self._store = Kept(hass, "changed")
        self._changed: dict[str, dict[str, Any]] = {}
        # a switch's own context, for what its entities next say (so what reacts to them is known to be its doing)
        self._ctx_for: dict[str, Context] = {}
        self._start_unsub: Callable[[], None] | None = None
        self._stopped = False

    # ---- what it reads

    @property
    def switch(self) -> Any:
        return self._board().switch

    @property
    def reader(self) -> Any:
        return self._board().reader

    def functions(self) -> list[str]:
        """The functions shown: the board's list, those whose label is there."""
        labels = lr.async_get(self.hass)
        return [f for f in dict.fromkeys(self.reader.functions()) if labels.async_get_label(f) is not None]

    # ---- starting and stopping

    async def async_start(self) -> None:
        """Look once, then listen while the integration is set up."""
        hass = self.hass
        self._changed = await self._store.load(_clean_changed)
        self.refresh()
        for ev in _REGISTRIES:
            self._unsubs.append(hass.bus.async_listen(ev, self._registry_changed))
        self._unsubs.append(hass.bus.async_listen(EVENT_STATE_CHANGED, self._state_changed, event_filter=self._state_matters))
        self._unsubs.append(hass.bus.async_listen(EVENT_CALL_SERVICE, self._reloaded, event_filter=_reload_matters))
        # (0.39.0b12: another time zone: a time of day in a check is another moment)
        self._unsubs.append(hass.bus.async_listen(EVENT_CORE_CONFIG_UPDATE, self._zone_changed))
        self._unsubs.append(async_dispatcher_connect(hass, SIGNAL_UPDATED, self._board_changed))
        self._unsubs.append(async_dispatcher_connect(hass, SIGNAL_MISSING, self.soon))
        self._unsubs.append(async_dispatcher_connect(hass, changes.SIGNAL_SNAPSHOT, self._snapshot_changed))
        if hass.state is CoreState.running:
            self.slow_soon(SOON_SECONDS)
        else:

            # (rc13, an audit: A05) a callback, not a lambda: Home Assistant runs a plain function in a worker thread,
            # where nothing can be put on its clock, so the first slow look never came
            @callback
            def started(_event: Event) -> None:
                self._start_unsub = None
                self.slow_soon(SOON_SECONDS)

            self._start_unsub = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, started)

    @callback
    def stop(self) -> None:
        """Stop listening (the integration unloaded). A slow look in hand ends where it is: nothing is said, told or
        looked at again after (rc13, an audit: M09)."""
        self._stopped = True
        if self._start_unsub is not None:
            self._start_unsub()
            self._start_unsub = None
        while self._unsubs:
            self._unsubs.pop()()
        for later in (self._quick, self._slow):
            if later:
                later()
        self._quick = self._slow = None
        self._anew_soon.cancel()

    @callback
    def register(self, add: Callable[[list[str]], None]) -> None:
        """A platform's adder: called now with every function shown, and later with each new one (and with [] once
        for the board's own entities)."""
        self._adders.append(add)
        add(list(self.views))

    # ---- listening

    @callback
    def _registry_changed(self, _event: Event) -> None:
        self.soon()
        self.slow_soon()

    @callback
    def _state_matters(self, data: Any) -> bool:
        dom = data["entity_id"].split(".", 1)[0]
        return dom in ("automation", "script") or dom in SLOW_DOMAINS or (_set_up(data) and self._gone_by(data["entity_id"]))

    def _gone_by(self, entity_id: str) -> bool:
        """(0.39.0b11) Whether something hangs on this entity's own settings: a board asked what it goes by, an answer of a check is of
        its rule, or it is a piece of a function."""
        board = self._board()
        if entity_id in board.asked or (board.checks is not None and entity_id in board.checks.ruled()):
            return True
        entry = er.async_get(self.hass).async_get(entity_id)
        return entry is not None and not entry.labels.isdisjoint(self.views)

    @callback
    def _state_changed(self, event: Event) -> None:
        dom = (eid := event.data["entity_id"]).split(".", 1)[0]
        if dom in ("automation", "script") or dom in SLOW_DOMAINS:
            self.soon()
            # (0.39.0b12) turned on or off, and an answer of a check is of that
            old, new = event.data["old_state"], event.data["new_state"]
            if dom == "automation" and old and new and (old.state == STATE_OFF) != (new.state == STATE_OFF) and (ch := self._board().checks) is not None and eid in ch.lit():
                self.slow_soon(SOON_SECONDS)
        if dom in SLOW_DOMAINS:
            self.slow_soon()
        elif dom not in ("automation", "script") and self.hass.state is CoreState.running:
            self._anew.add(eid)
            self._anew_soon.ask()

    @callback
    def _tell_anew(self) -> None:
        """(0.39.0b11) Entities set up again (or just now, or no more): boards let go of what they held of them, and each function is
        looked at. Changing the settings of a helper made in a form, reloading templates and MQTT's discovery show in nothing else:
        Home Assistant takes the entity away and puts it back, and fires no other event. A board open meanwhile went on working such
        a helper out by its old template."""
        ids, self._anew = sorted(self._anew), set()
        self._board().notify(self.hass, {"what": "sources", "ids": ids if len(ids) <= ANEW_NAMED else None, "client": ""})
        self.slow_soon(SOON_SECONDS)

    @callback
    def _zone_changed(self, event: Event) -> None:
        if "time_zone" in event.data:
            self.slow_soon(SOON_SECONDS)

    @callback
    def _reloaded(self, _event: Event) -> None:
        self.slow_soon()

    @callback
    def _board_changed(self, change: dict[str, Any]) -> None:
        what, label = change.get("what"), change.get("label")
        if what in ("changed", "results", "sources"):  # its own words (_note_changed, look_runs, _tell_anew): nothing to look at again
            return
        if what in ("switch", "merged") and isinstance(label, str):
            self._switched[label] = self.hass.loop.time()
            if (ctx := self.switch.own_context(label)) is not None:
                self._ctx_for[label] = ctx
        self.soon()
        self.slow_soon(SOON_SECONDS if what in ("versions", "switch", "functions", "all", "nodered") else SLOW_SECONDS)

    @callback
    def _snapshot_changed(self) -> None:
        self.hass.async_create_task(self._last_snapshot(), "functions_board last snapshot")

    @callback
    def soon(self, *_: Any) -> None:
        """The quick look, a moment from now (what comes in a burst is looked at once). (rc4, F7) Within that
        moment of the first change, never put off by the next: a home where some automation or script changes state
        every second had no quiet moment, and its entities never caught up."""
        if self._quick is None:
            self._quick = async_call_later(self.hass, QUICK_SECONDS, self._quick_now)

    @callback
    def _quick_now(self, _now: Any = None) -> None:
        self._quick = None
        self.refresh()

    @callback
    def slow_soon(self, seconds: float = SLOW_SECONDS) -> None:
        """The slow look, after a while (sooner, never later, when asked again)."""
        if self._stopped:
            return
        if self._slow_running:
            self._slow_again = True
            return
        due = self.hass.loop.time() + seconds
        if self._slow is not None:
            if self._slow_due <= due:
                return
            self._slow()
        self._slow, self._slow_due = async_call_later(self.hass, seconds, self._slow_now), due

    @callback
    def _slow_now(self, _now: Any = None) -> None:
        self._slow = None
        self.hass.async_create_task(self.async_look(), "functions_board slow look")

    # ---- the quick look

    @callback
    def refresh(self) -> None:
        """Every function looked at now from what Home Assistant holds; new functions get their entities, gone ones
        lose their device; every entity told."""
        labels = self.functions()
        new = [lab for lab in labels if lab not in self.views]
        for label in new:
            self.views[label] = View(label)
        for label in labels:
            self._look(label)
        gone = [lab for lab in self.views if lab not in labels]
        for label in gone:
            del self.views[label]
            self._prints.pop(label, None)
            self._board().stands.pop(label, None)
        self._devices(labels)
        if new:
            for add in self._adders:
                add(new)
        self._board_look()
        for label in labels:
            async_dispatcher_send(self.hass, SIGNAL_FN.format(label), self._ctx_for.pop(label, None))
        async_dispatcher_send(self.hass, SIGNAL_BOARD)

    def _look(self, label: str) -> None:  # noqa: C901
        hass, reader = self.hass, self.reader
        v = self.views[label]
        reg = er.async_get(hass)
        lab = lr.async_get(hass).async_get_label(label)
        v.name = lab.name if lab is not None else label
        mine = [e for e in er.async_entries_for_label(reg, label) if e.disabled_by is None]
        autos = sorted(e.entity_id for e in mine if e.domain == "automation")
        scripts = sorted(e.entity_id for e in mine if e.domain == "script")
        now = {a: reader.is_on(a) for a in autos}
        v.autos, v.on = autos, sum(1 for x in now.values() if x)
        # (rc11) paused is one fact, the function has a hold (pause.py); held: what waits to come on
        pv = self._board().pause.view(label)
        v.holding, v.held, v.held_by = pv["paused"], pv["waiting"], self.switch.hold_names(pv["holds"])
        v.unswitched = self._board().pause.unswitched(label)
        v.unavailable = sum(1 for x in now.values() if x is None)
        v.status = status_of(now, v.ref_on, v.holding)
        missing = getattr(self._board(), "missing", None)
        # (0.39.0b7) None until a look has finished: not known isn't nothing missing
        v.problems = None if missing is None or missing.found is None else list(missing.found.get(label) or [])
        watch = getattr(self._board(), "tplwatch", None)
        v.unusual = watch.unusual(autos) if watch is not None else []
        v.today = watch.today(autos) if watch is not None else {}
        versions = self._board().versions
        park = versions.fn_of(label).get("park") if versions is not None else None
        v.parked = sorted(e.entity_id for e in er.async_entries_for_label(reg, park)) if park else []
        last, last_of, running = None, None, []
        for x in [*autos, *scripts]:
            st = hass.states.get(x)
            if st is None:
                continue
            t = st.attributes.get("last_triggered")
            if isinstance(t, datetime) and (last is None or t > last):
                last, last_of = t, x
            if (x.startswith("automation.") and (st.attributes.get("current") or 0) > 0) or (x.startswith("script.") and st.state == "on"):
                running.append(x)
        v.last_run, v.last_run_of, v.running = last, last_of, running
        v.hybrid = bool(reader.nodered_of({e.entity_id for e in mine}))
        vs = versions.list(label) if versions is not None else []
        made = (versions.active.get(label) or {}).get("id") if versions is not None else None
        v.source = next(({"id": x["id"], "name": x["name"], "auto": bool(x.get("auto"))} for x in vs if x["id"] == made), None)
        v.options = option_names(vs, made)
        # (rc2, R10) Go back only to a version that is there
        prev = versions.fn_of(label).get("prev") if versions is not None else None
        v.prev = prev if prev and any(x["id"] == prev for x in vs) else None
        v.looked = True

    def _board_look(self) -> None:
        board = self._board()
        missing = getattr(board, "missing", None)
        found = missing.found if missing is not None else None
        self.board_view["problems"] = None if found is None else [self.views[lab].name for lab in self.views if found.get(lab)]
        self.board_view["parked"] = sum(len(v.parked) for v in self.views.values())

    def _devices(self, labels: list[str]) -> None:
        """Each function's device named as it is now; the devices of what isn't a function any more taken off."""
        devs = dr.async_get(self.hass)
        gone = []
        for dev in dr.async_entries_for_config_entry(devs, self.entry.entry_id):
            ids = [i for d, i in dev.identifiers if d == DOMAIN]
            if not ids or ids[0] == BOARD_DEVICE:
                continue
            label = ids[0][len(FN_PREFIX):] if ids[0].startswith(FN_PREFIX) else None
            if label not in self.views:
                gone.append(dev.id)
            elif dev.name != (want := self.views[label].device_name):
                self._board().gateway.own_device_name(dev.id, want)
        if gone:
            self._board().gateway.own_devices_drop(self.entry.entry_id, gone)

    # ---- the slow look

    async def async_look(self) -> None:
        """Each function read as a version: has it changed since the version it was last made from; the version its
        on and off are told against; an edit said (its fingerprint changed with no switch)."""
        self._slow_running = True
        try:
            # (rc4, F1) one pass: each of Home Assistant's files read once, the uses index built once, for every
            # function (each function asking for itself read the whole automations file once per automation)
            reads = self.reader.reads()
            for label in list(self.views):
                try:
                    await self._look_slowly(label, reads)
                    self._unlooked.discard(label)
                except Exception:  # noqa: BLE001 (0.39.0b11) one that can't be looked at, whatever the reason, doesn't keep the others from it
                    if label not in self._unlooked:
                        _LOGGER.exception("The function %s couldn't be looked at", label)
                    self._unlooked.add(label)
                # (0.39.0b11) Home Assistant's own work in between: nothing in the look waits for anything, and with 44 functions of ten
                # automations each it stood still for half a second
                await asyncio.sleep(0)
                if self._stopped:
                    return
            await self._last_snapshot()
        finally:
            self._slow_running = False
        if self._stopped:
            return
        if self._slow_again:
            self._slow_again = False
            self.slow_soon()
        self.refresh()

    async def _look_slowly(self, label: str, reads: Any = None) -> None:
        v = self.views.get(label)
        if v is None:
            return
        try:
            st = await self.switch.state(label, reads)
            ref, ref_on = await self.switch.reference_on(label)
        except (Refused, Unread) as err:
            _LOGGER.debug("Function %s not read: %s", label, err)
            v.changed = None
            return
        if self._stopped:
            return
        v.changed = bool(st["changed"]) if st["source"] else None
        v.ref, v.ref_on = ref, ref_on
        print_ = st["prints"]["2"]
        self._note_changed(label, print_)
        await self.look_runs(label)
        was = self._prints.get(label)
        moved, since = was is not None and was != print_, self._switched.get(label)
        mine = since is not None and self.hass.loop.time() - since < SWITCH_SETTLES
        edited = moved and not mine
        if edited:
            # (0.39.0b5) ... and by what, when a version made active in another function rewrote a piece both have
            cause = changes.cause_of(self.hass, label)
            changes.said(self.hass, label, changes.EDITED, version=(st["source"] or {}).get("name"),
                         by_function=cause["function"] if cause else None, by_version=cause["version"] if cause else None, pieces=cause["pieces"] if cause else None)
        self._prints[label] = print_
        # (0.39.0) a switch is done with once its change was seen, or its time is up. Let go at the first look whatever
        # that saw (before), a look that still read the function as it ran before the switch used the switch up, and the
        # next look called what the switch did an edit
        if moved or not mine:
            self._switched.pop(label, None)
        # (0.39.0) and kept, with what was changed
        if (log := self._board().log) is not None:
            await log.look(label, st["now"].get("items") or {}, edited)

    async def look_runs(self, label: str) -> None:
        """(0.39.0b9) Whether how the function's checks came out still is of what there is now, looked at: another answer than before,
        and open boards are told. (0.39.0b11) Each is held against everything its run was given: a script called on the way too."""
        board = self._board()
        if board.note_stands(label, (await board.check_results([label])).get(label)):
            board.notify(self.hass, {"what": "results", "label": label, "client": ""})

    def _note_changed(self, label: str, print_: str) -> None:
        """When this function last changed: now, if its fingerprint isn't the one kept. One never looked at before is
        as old as its newest version, or its label."""
        rec = self._changed.get(label)
        if rec is not None and rec["print"] == print_:
            return
        if rec is not None:
            at = int(dt_util.utcnow().timestamp() * 1000)
        else:
            versions = self._board().versions
            lab = lr.async_get(self.hass).async_get_label(label)
            at = max([int(x["at"]) for x in (versions.list(label) if versions is not None else []) if isinstance(x.get("at"), int)]
                     + ([int(lab.created_at.timestamp() * 1000)] if lab is not None else []), default=0)
        self._changed[label] = {"print": print_, "at": at}
        labels = lr.async_get(self.hass)
        self._store.save(lambda: {k: v for k, v in self._changed.items() if labels.async_get_label(k) is not None})
        self._board().notify(self.hass, {"what": "changed", "label": label, "at": at, "client": ""})

    def changed_at(self) -> dict[str, int]:
        """When each function last changed, in milliseconds, as far as is known."""
        return {k: v["at"] for k, v in self._changed.items() if v["at"] > 0}

    async def _last_snapshot(self) -> None:
        from .websocket import snapshots_of  # noqa: PLC0415 - avoids an import cycle

        try:
            metas = await snapshots_of(self.hass).metas()
        except Exception as err:  # noqa: BLE001 - the sensor says unknown
            _LOGGER.debug("Snapshots not read: %s", err)
            return
        if self._stopped:
            return
        at = max((m.get("at") or 0 for m in metas), default=0)
        # (a snapshot's time is kept in seconds; read as milliseconds it was shown as a day in January 1970)
        self.board_view["last_snapshot"] = dt_util.utc_from_timestamp(at) if at else None
        async_dispatcher_send(self.hass, SIGNAL_BOARD)

    # ---- what they do

    async def who(self, context: Context | None, *, admin: bool = True) -> str:
        """Who asks (asker below)."""
        return await asker(self.hass, context, admin=admin)

    async def make_active(self, label: str, vid: str, context: Context | None, *, extra: str | None = None, onoff_only: bool = False) -> dict[str, Any]:
        """A version made active from Home Assistant: whole or refused (the engine's unattended switch)."""
        await self.switch.started()
        by = await self.who(context)
        res = await self.switch.apply(label, vid, attended=False, by=by, context=context, extra=extra, onoff_only=onoff_only)
        self.soon()
        if not res.get("ok"):
            raise HomeAssistantError(failed_text(res))
        if res.get("warning"):
            raise HomeAssistantError(res["warning"])
        return res

    async def go_back(self, label: str, context: Context | None) -> dict[str, Any]:
        """What the function was before its last switch, made active again (go_back_function below)."""
        return await go_back_function(self.hass, self._board(), label, context)

    async def pause(self, label: str, on: bool, context: Context | None) -> None:
        """The board's Pause (on) or Resume (off), asked from Home Assistant (pause_function below)."""
        await pause_function(self.hass, self._board(), label, on, context)

    async def take_snapshot(self, context: Context | None, name: str = "", desc: str = "") -> dict[str, Any]:
        """A snapshot of the whole home (snapshot below)."""
        return await snapshot(self.hass, context, name, desc)

    # ---- devices

    def device_info(self, label: str) -> DeviceInfo:
        v = self.views[label]
        return DeviceInfo(
            identifiers={(DOMAIN, FN_PREFIX + label)},
            name=v.device_name,
            entry_type=DeviceEntryType.SERVICE,
            manufacturer=BOARD_NAME,
            model="Function",
            configuration_url=f"homeassistant://{PANEL_URL}/{label}",
        )

    @staticmethod
    def board_device_info() -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, BOARD_DEVICE)},
            name=BOARD_NAME,
            entry_type=DeviceEntryType.SERVICE,
            manufacturer=BOARD_NAME,
            model="Board",
            configuration_url=f"homeassistant://{PANEL_URL}",
        )


async def pause_function(hass: HomeAssistant, board: Any, label: str, on: bool, context: Context | None, hold: str | None = None) -> dict[str, Any]:
    """The board's Pause (on) or Resume (off), asked from Home Assistant: by a function's Pause switch, or by the
    pause and resume actions. Anyone signed in may.
    → {done: turned off (or on) now, held: what waits for the pause's end after}. An error when some of them didn't
    switch (the pause is taken, or let go, all the same). (rc8, R7-06) `hold`: who holds the pause (an
    automation's own id; none: a person); Resume with a hold lets go of that hold only, and turns the automations on
    when it was the last, and with none lets go of every hold."""
    sw = board.switch
    await sw.started()
    by = await asker(hass, context, admin=False)
    res = await (sw.pause if on else sw.resume)(label, hold=hold, by=by, context=context)
    if board.hub is not None:
        board.hub.refresh()
    held = board.pause.view(label)["waiting"]
    # (rc11) Pause always takes, with nothing on too: the function has a hold, so the switch stays on. What is
    # unavailable is no failure: it is switched once it is back
    if left := res["not"]:
        names = ", ".join(board.reader.name_of(x) for x in left[:3]) + (" …" if len(left) > 3 else "")
        raise HomeAssistantError(f"{len(left)} of the automations didn't turn {'off' if on else 'on'}: {names}")
    # (rc10, R9-04) what wasn't turned on because another function's pause holds it, said; and what is unavailable
    let_go = [{"entity_id": x, "why": "held_by", "function": board.reader.name_of_label(f)} for x, f in (res.get("elsewhere") or {}).items()]
    return {"done": list(res["off" if on else "on"]), "held": held, "held_by": sw.hold_names(sw.holds(label)), "let_go": let_go, "waiting": list(res.get("waiting") or [])}


async def go_back_function(hass: HomeAssistant, board: Any, label: str, context: Context | None) -> dict[str, Any]:
    """What the function was before its last switch, made active again: by its Go back button or the go_back action.
    An administrator or an automation; whole or refused, as any switch from Home Assistant."""
    sw = board.switch
    await sw.started()
    by = await asker(hass, context)
    res = await sw.go_back(label, by=by, context=context)
    if board.hub is not None:
        board.hub.soon()
    if not res.get("ok"):
        raise HomeAssistantError(failed_text(res))
    if res.get("warning"):
        raise HomeAssistantError(res["warning"])
    return res


async def asker(hass: HomeAssistant, context: Context | None, *, admin: bool = True) -> str:
    """Who asks: a person's name, or Home Assistant (an automation, or Home Assistant itself: a call with no person).
    Refused for a person who isn't an administrator, where one must be."""
    if context is None or context.user_id is None:
        return NOBODY
    user = await hass.auth.async_get_user(context.user_id)
    if user is None or (admin and not user.is_admin):
        raise HomeAssistantError("Only an administrator, or an automation, can do this")
    return user.name or NOBODY


async def snapshot(hass: HomeAssistant, context: Context | None, name: str = "", desc: str = "") -> dict[str, Any]:
    """A snapshot of the whole home, asked from Home Assistant. With a name it is a named one, kept until it's
    deleted; without, an automatic one, kept with those taken before a change (the newest few, as the board keeps
    them; one the same as the newest isn't kept again)."""
    from .websocket import take_snapshot  # noqa: PLC0415 - avoids an import cycle

    by = await asker(hass, context)
    meta, stored, bad = await take_snapshot(hass, by, "named" if name else "write", name, desc, "" if name else "Taken from Home Assistant")
    if bad is not None:
        raise HomeAssistantError(bad[1])
    return {"snapshot_id": (meta or {}).get("id"), "stored": stored}


def failed_text(res: dict[str, Any]) -> str:
    """A switch that didn't all happen, in words."""
    bad = [r for r in res.get("rows") or [] if r.get("state") in ("not", "held", "unknown")]
    name = (res.get("version") or {}).get("name") or "The version"
    some = "; ".join(f"{r.get('name') or r.get('key')}: {r.get('why') or r.get('code')}" for r in bad[:3]) + (" …" if len(bad) > 3 else "")
    if res.get("onoff_only"):
        # (rc2, R03: switching on and off takes no snapshot first, so none is offered)
        return f'Not all of "{name}"\'s automations are on or off as it has them ({len(bad)} not done): {some}.'
    # (rc4, F5) the way back from Home Assistant itself: the version what was there was saved as, which Go back makes active
    back = (res.get("back") or {}).get("name")
    way = f' Go back returns to "{back}", saved first; a snapshot taken first holds how things were too.' if back else " A snapshot taken first holds how things were."
    return f'"{name}" was only partly made active ({len(bad)} not done): {some}.{way}'


def _set_up(data: Any) -> bool:
    """Whether an entity was just set up, or taken away (Home Assistant keeps the place of one it knows: unavailable, `restored`)."""
    old, new = data.get("old_state"), data.get("new_state")
    return old is None or new is None or bool(old.attributes.get(ATTR_RESTORED) or new.attributes.get(ATTR_RESTORED))


@callback
def _reload_matters(data: Any) -> bool:
    return data.get("service") == "reload" and data.get("domain") in ("automation", "script", "scene")


class FunctionEntity(Entity):
    """One of a function's entities."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    DOMAIN_OF = ""

    def __init__(self, hub: Hub, label: str, key: str) -> None:
        self.hub, self.label = hub, label
        self._attr_translation_key = key
        self._attr_unique_id = f"{FN_PREFIX}{label}_{key}"
        self._attr_device_info = hub.device_info(label)
        # pinned to the plain name when it is made (Home Assistant keeps whatever id it has after)
        self.entity_id = f"{self.DOMAIN_OF}.{slugify(hub.views[label].name) or slugify(label)}_{key}"

    @property
    def view(self) -> View | None:
        return self.hub.views.get(self.label)

    @property
    def available(self) -> bool:
        return self.view is not None

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_FN.format(self.label), self._updated))

    @callback
    def _updated(self, context: Context | None = None) -> None:
        if self.hass is not None and self.entity_id:
            if context is not None:
                self.async_set_context(context)
            self.async_write_ha_state()


class BoardEntity(Entity):
    """One of the board device's entities."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, hub: Hub, key: str) -> None:
        self.hub = hub
        self._attr_translation_key = key
        self._attr_unique_id = f"{BOARD_DEVICE}_{key}"
        self._attr_device_info = hub.board_device_info()

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_BOARD, self.async_write_ha_state))


def hub_of(hass: HomeAssistant) -> Hub:
    """The entities' hub (made when the config entry is set up)."""
    from . import DATA_KEY  # noqa: PLC0415 - avoids an import cycle

    hub = hass.data[DATA_KEY].hub
    if hub is None:
        raise HomeAssistantError("Functions Board isn't set up")
    return hub


def setup_platform(hass: HomeAssistant, add_entities: Callable[[list[Entity]], None], per_function: Callable[[Hub, str], list[Entity]], for_board: Callable[[Hub], list[Entity]] | None = None) -> None:
    """A platform's entities: the board's now, and each function's now and as functions are made."""
    hub = hub_of(hass)
    if for_board is not None:
        add_entities(for_board(hub))
    hub.register(lambda labels: add_entities([e for lab in labels for e in per_function(hub, lab)]) if labels else None)
