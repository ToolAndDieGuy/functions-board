"""Templates not true in a while (0.37.0): what Home Assistant itself says about a template being true, kept longer.

A template binary sensor turning on, and an automation started by a template trigger, are the two places Home
Assistant records a template being true. The recorder keeps them ten days by default, so the board can say "not true
in a week" from it on day one; this keeps the same two facts for good, so it can also say "not true in a month":

- when each template binary sensor last turned on;
- when each automation was last started by a template trigger (the run's `source` ends "via template");
- when it first saw each, and when it began to keep any of this.

0.37.2 (an audit: N15, N28, N31, N32): also
- when each sensor stopped being on (`off`): "last true" is that, not when it turned on, so one on for weeks that
  went off a week ago isn't "not true in a month";
- a heartbeat (`beat`, every hour) and the stretches nobody was listening (`gaps`: Home Assistant down, or the
  integration not set up), so a quiet that wasn't watched is never counted as watched;
- the template's mark the board last saw (`sig`) and when its clock restarted (`reset`): a template edited starts
  again rather than inheriting months of quiet;
- (0.38.0rc20) the stretches each automation was turned off (`offs`, and `off_at` while it is): nobody was listening
  for its triggers then, so they count as unwatched for it, as a gap does for everything. Until rc20 turning one back
  on restarted its clock, which was right for one off for months and wrong once Pause and Resume became routine (a
  function paused every few days was never listed again);
- a dismissal goes with its entity: removed, it goes; renamed, it moves (kept in `setaside.py`, the home's one list of them).

0.39.0: and each automation's own rhythm, so the board can say one stopped or is slower than its own usual (`lib/early.js`):
its last RUNS runs (when each began, how long it took and how it ended: from Home Assistant's event, then the trace of that run, or
from the automation's `current` going back to 0 where there is no trace; -1 when several went on at once and nobody can tell), a fingerprint of its configuration as it runs, and when that was last another (`edited`).

It only listens. It changes nothing in Home Assistant, keeps nothing of an automation's config but that fingerprint, and renders no
template; it keeps entity IDs and times in `.storage/functions_board.tplwatch` (through `Kept`) and nothing else. What's worth a look is
worked out by the board (`lib/tpltrue.js`).
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from typing import Any

from datetime import timedelta

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, EVENT_HOMEASSISTANT_STOP, EVENT_STATE_CHANGED
from homeassistant.core import CALLBACK_TYPE, CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.event import async_track_time_change, async_track_time_interval
from homeassistant.util import dt as dt_util

from . import days as days_of, early
from .pairs import pair_up
from .setaside import SetAside
from .soon import Soon
from .storage import Kept
from .traces import runs_of

STORAGE_VERSION = 1

# Home Assistant's own names for these (automation/__init__.py): not imported, so the automation integration
# needn't be loaded for this to be
EVENT_AUTOMATION_TRIGGERED = "automation_triggered"
EVENT_AUTOMATION_RELOADED = "automation_reloaded"
# how a template trigger describes itself (template/trigger.py): "<entity> via template", or "time change or manual
# update via template" when its template reads only the clock
VIA_TEMPLATE = " via template"

MAX_WATCHED = 5000
KEY = re.compile(r"^(sensor|trigger)\|[a-z0-9_]+\.[a-z0-9_]+\Z")
# what's kept is written at most this often (a sensor that flickers doesn't write the disk each time)
SAVE_AFTER = 30.0
# ... and a run by itself, which can wait longer: an automation that runs all day doesn't write the disk all day
SAVE_RUNS = 900.0
# the runs kept of each automation
RUNS = 100
# how far apart (seconds) Home Assistant's event of a run and its trace can say it began
NEAR = 2.0
# how a run ended, as Home Assistant's trace says it (finished, error, aborted…): kept short
HOW = re.compile(r"^[a-z_]{1,24}\Z")
# what is not as usual, worked out at most this often
EARLY_KEEP = 60.0
# a look at which sensors and automations there are, this long after something changed
SCAN_AFTER = 10.0
# (rc20) ... and this long after the first change at the latest
SCAN_MOST = 60.0
# (0.37.2, N15) the heartbeat: noted this often while listening; a silence longer than GAP_AFTER is a gap, nobody
# listening. Gaps older than GAPS_FOR are let go, and at most MAX_GAPS are kept (the oldest go first)
BEAT = 3600.0
# (0.39.0) how often every automation's traces are looked at for stops by a condition. Home Assistant tells nobody of one and
# keeps five traces an automation; the look only reads what it holds in memory
STOPS_LOOK = 60.0
GAP_AFTER = 2 * BEAT + 300
GAPS_FOR = 40 * 86400.0
MAX_GAPS = 200
# (rc20) the stretches one automation was off, kept for as long as a gap is; the oldest go first
MAX_OFFS = 60
SIG = re.compile(r"^[a-z0-9]{1,16}:[a-z0-9]{1,12}\Z")
PRINT = re.compile(r"^[a-f0-9]{16}\Z")


def _clean(raw: Any, now: float) -> dict[str, Any]:
    """What's stored made sound: times as numbers, known keys only."""
    out: dict[str, Any] = {"since": now, "beat": None, "gaps": [], "sensors": {}, "autos": {}}
    if not isinstance(raw, dict):
        return out

    def num(v: Any) -> float | None:
        return float(v) if isinstance(v, int | float) and not isinstance(v, bool) and 0 < v <= now + 86400 else None

    if (since := num(raw.get("since"))) is not None:
        out["since"] = since
    out["beat"] = num(raw.get("beat"))
    gaps = raw.get("gaps")
    if isinstance(gaps, list):
        for g in gaps[-MAX_GAPS:]:
            if isinstance(g, list | tuple) and len(g) == 2 and (a := num(g[0])) is not None and (b := num(g[1])) is not None and a < b:
                out["gaps"].append([a, b])
    for part, last in (("sensors", "on"), ("autos", "fired")):
        items = raw.get(part)
        if not isinstance(items, dict):
            continue
        for eid, rec in list(items.items())[:MAX_WATCHED]:
            if isinstance(eid, str) and isinstance(rec, dict) and (first := num(rec.get("first"))) is not None:
                one: dict[str, Any] = {"first": first, last: num(rec.get(last))}
                if part == "sensors" and (off := num(rec.get("off"))) is not None:
                    one["off"] = off
                if isinstance(rec.get("sig"), str) and SIG.match(rec["sig"]):
                    one["sig"] = rec["sig"]
                if (reset := num(rec.get("reset"))) is not None:
                    one["reset"] = reset
                if part == "autos":
                    offs = [[a, b] for g in (rec.get("offs") if isinstance(rec.get("offs"), list) else [])[-MAX_OFFS:]
                            if isinstance(g, list | tuple) and len(g) == 2 and (a := num(g[0])) is not None and (b := num(g[1])) is not None and a < b]
                    if offs:
                        one["offs"] = offs
                    if (off_at := num(rec.get("off_at"))) is not None:
                        one["off_at"] = off_at
                    # (0.39.0) each with how it ended, once known: [t, secs] or [t, secs, how]
                    runs = [[t, secs if isinstance(secs, int | float) and not isinstance(secs, bool) and secs >= -1 else None,
                             *([r[2]] if len(r) == 3 and isinstance(r[2], str) and HOW.match(r[2]) else [])]
                            for r in (rec.get("runs") if isinstance(rec.get("runs"), list) else [])[-RUNS:]
                            if isinstance(r, list | tuple) and len(r) in (2, 3) and (t := num(r[0])) is not None for secs in (r[1],)]
                    if runs:
                        one["runs"] = runs
                    if isinstance(rec.get("cfg"), str) and PRINT.match(rec["cfg"]):
                        one["cfg"] = rec["cfg"]
                    if (edited := num(rec.get("edited"))) is not None:
                        one["edited"] = edited
                    # (0.39.0) its days (days.py), and up to when its stops by a condition were counted
                    if kept_days := days_of.clean(rec.get("days")):
                        one["days"] = kept_days
                    if (stop_seen := num(rec.get("stop_seen"))) is not None:
                        one["stop_seen"] = stop_seen
                    if kept_stops := days_of.clean_stops(rec.get("stops")):
                        one["stops"] = kept_stops
                        # (kept from before 0.39.0b11, as many as there can be: some were let go before the first of them)
                        if (cut := num(rec.get("stops_cut"))) is not None or len(kept_stops) >= days_of.KEEP_STOPS:
                            one["stops_cut"] = cut if cut is not None else kept_stops[0][0]
                out[part][eid] = one
    return out


class TemplateWatch:
    """Listens for templates being true while the integration is set up, and keeps when."""

    def __init__(self, hass: HomeAssistant, aside: SetAside) -> None:
        """Nothing read yet."""
        self.hass = hass
        self.aside = aside
        self.store = Kept(hass, "tplwatch", STORAGE_VERSION)
        self.data: dict[str, Any] = {"since": time.time(), "beat": None, "gaps": [], "sensors": {}, "autos": {}}
        self._unsubs: list[CALLBACK_TYPE] = []
        self._start_unsub: CALLBACK_TYPE | None = None
        self._look = Soon(hass, SCAN_AFTER, SCAN_MOST, self._scan)
        # how soon what changed will be written (seconds), or None: nothing is waiting
        self._pending: float | None = None
        self._loaded = False
        # (0.37.0rc3) whether Home Assistant has started: no look at what there is before that
        self._started = False
        self._early: tuple[float, dict[str, Any]] | None = None
        # (0.39.0) told each hour, and when a run ends: what is not as usual may be another answer now (the hub's entities)
        self.on_look: Any = None
        # (0.39.0) whoever else goes by an automation's start is told here: one listener for it in the integration
        self.on_run: list[Any] = []
        # (0.39.0b11) what names each of the runs kept, as Home Assistant's event did: its trace has the same (since it started)
        self._names: dict[str, list[tuple[float, str]]] = {}

    async def async_load(self) -> None:
        """Read what's kept (once)."""
        if self._loaded:
            return
        raw = await self.store.read()
        self.data = _clean(raw, time.time())
        # (0.39.0) what was dismissed was kept here
        self.aside.take(raw.get("dismissed") if isinstance(raw, dict) else None)
        self._loaded = True

    @callback
    def start(self) -> None:
        """Listen, and look at what there is once Home Assistant has started."""
        hass = self.hass
        self._unsubs.append(hass.bus.async_listen(EVENT_STATE_CHANGED, self._on_state, event_filter=self._state_matters))
        self._unsubs.append(hass.bus.async_listen(EVENT_AUTOMATION_TRIGGERED, self._on_fired))
        self._unsubs.append(hass.bus.async_listen(EVENT_AUTOMATION_RELOADED, self._soon))
        self._unsubs.append(hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._on_registry, event_filter=self._registry_matters))
        # (0.37.2, N15) the heartbeat: a silence since the last one is a stretch nobody was listening
        self._beat(gap=True)
        # (rc13, an audit: M12) at each beat too: a computer that slept for hours listened to nothing meanwhile
        self._unsubs.append(async_track_time_interval(hass, self._beat_on, timedelta(seconds=BEAT)))
        self._unsubs.append(hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, self._beat))
        self._unsubs.append(async_track_time_interval(hass, self._stops_on, timedelta(seconds=STOPS_LOOK)))
        # (0.39.0) a new day: "today" starts from nothing, for whoever shows it
        self._unsubs.append(async_track_time_change(hass, self._new_day, hour=0, minute=0, second=5))
        if hass.state is CoreState.running:
            self._started = True
            self._soon()
        else:

            @callback
            def _on_started(_ev: Event) -> None:
                self._start_unsub = None
                self._started = True
                self._soon()

            self._start_unsub = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _on_started)

    @callback
    def _beat_on(self, *_: Any) -> None:
        self._beat(gap=True)

    @callback
    def _stops_on(self, *_: Any) -> None:
        # (0.39.0) the stops by a condition since the last look, of every automation: nothing tells of one when it happens
        for eid, rec in self.data["autos"].items():
            self._count_stops(eid, rec)

    @callback
    def _new_day(self, *_: Any) -> None:
        if self.on_look is not None:
            self.on_look()

    @callback
    def _beat(self, *_: Any, gap: bool = False) -> None:
        """Note that it is listening now; a silence since the last note longer than GAP_AFTER is a gap."""
        now, last = time.time(), self.data.get("beat")
        gaps = self.data.setdefault("gaps", [])
        if gap and last is not None and now - last > GAP_AFTER:
            gaps.append([last, now])
        gaps[:] = [g for g in gaps if g[1] > now - GAPS_FOR][-MAX_GAPS:]
        self.data["beat"] = now
        self._save()
        if gap and self.on_look is not None:
            self.on_look()

    @callback
    def stop(self) -> None:
        """Stop listening; what's kept stays (with when it stopped: the time until it starts again is a gap)."""
        if self._unsubs:
            self.data["beat"] = time.time()
            self._save()
        for u in self._unsubs:
            u()
        self._unsubs.clear()
        if self._start_unsub:
            self._start_unsub()
            self._start_unsub = None
        self._look.cancel()

    # ---- what's kept, written shortly after it changes

    @callback
    def _save(self, after: float = SAVE_AFTER) -> None:
        if self._pending is not None and self._pending <= after:
            return
        self._pending = after
        self.store.save(self._to_store, after)

    def _to_store(self) -> dict[str, Any]:
        self._pending = None
        return self.data

    # ---- which entities are a template binary sensor, and which automations there are

    def _is_template(self, entity_id: str) -> bool:
        entry = er.async_get(self.hass).async_get(entity_id)
        if entry is not None:
            return entry.platform == "template"
        # set up in YAML with no unique ID: not in the registry, known by the entity itself
        comp = self.hass.data.get(DATA_INSTANCES, {}).get("binary_sensor")
        entity = comp.get_entity(entity_id) if comp is not None else None
        return entity is not None and type(entity).__module__.startswith("homeassistant.components.template.")

    @callback
    def _soon(self, *_: Any) -> None:
        # (0.37.0rc3) not while Home Assistant is starting: a registry event from an integration that loads early
        # would bring a look before the template sensors and automations set up in YAML without an ID are there, and
        # the look lets go of what has neither a state nor a registry entry. Their times, kept for months, were lost
        # to a slow start. The look made once it has started sees what there is.
        if not self._started:
            return
        self._look.ask()

    @callback
    def _scan(self, *_: Any) -> None:
        """Every template binary sensor and every automation there is now: new ones noted, gone ones let go."""
        hass, now, changed = self.hass, time.time(), False
        reg = er.async_get(hass)
        there = {
            "sensors": {e for e in hass.states.async_entity_ids("binary_sensor") if self._is_template(e)},
            "autos": set(hass.states.async_entity_ids("automation")),
        }
        for part, last in (("sensors", "on"), ("autos", "fired")):
            kept = self.data[part]
            for eid in there[part]:
                if eid not in kept and len(kept) < MAX_WATCHED:
                    state = hass.states.get(eid)
                    # (one that's on as it's first seen is true now)
                    kept[eid] = {"first": now, last: now if part == "sensors" and state is not None and state.state == "on" else None}
                    changed = True
            for eid in [e for e in kept if e not in there[part] and reg.async_get(e) is None]:
                del kept[eid]
                # (rc13, an audit: M12) and what was dismissed of it: another made under its entity ID starts fresh
                self.aside.gone(eid)
                changed = True
        # (0.37.2, N31) one that was on when listening stopped and is off now went off some time in between: at the
        # latest, when listening began again
        for eid, rec in self.data["sensors"].items():
            state = hass.states.get(eid)
            if rec.get("on") and (rec.get("off") or 0) < rec["on"] and state is not None and state.state != "on":
                rec["off"] = now
                changed = True
        # (rc20) an automation off now with no stretch begun (first seen off, or turned off while nobody listened): it
        # begins now; one on with a stretch begun was turned on meanwhile: it ends now
        for eid, rec in self.data["autos"].items():
            state = hass.states.get(eid)
            if state is not None and state.state in ("on", "off"):
                changed = self._off_now(rec, state.state == "off", now) or changed
            if (mark := self._print(eid)) is not None and rec.get("cfg") != mark:
                # (the first one kept says nothing changed: it was so all along, as far as anyone knows)
                if rec.get("cfg"):
                    rec["edited"] = now
                rec["cfg"] = mark
                changed = True
        if changed:
            self._save()

    def _print(self, entity_id: str) -> str | None:
        """A fingerprint of an automation's configuration as Home Assistant runs it, or None when there's none to read."""
        comp = self.hass.data.get(DATA_INSTANCES, {}).get("automation")
        entity = comp.get_entity(entity_id) if comp is not None else None
        raw = getattr(entity, "raw_config", None)
        if not isinstance(raw, dict):
            return None
        return hashlib.sha256(json.dumps(raw, sort_keys=True, default=str).encode()).hexdigest()[:16]

    @staticmethod
    def _off_now(rec: dict[str, Any], off: bool, now: float) -> bool:
        """An automation is off (a stretch begins, unless one has) or on (the stretch begun ends). Was anything noted?"""
        began = rec.get("off_at")
        if off:
            if began is None:
                rec["off_at"] = now
            return began is None
        if began is None:
            return False
        del rec["off_at"]
        if now > began:
            rec["offs"] = [g for g in [*rec.get("offs", []), [began, now]] if g[1] > now - GAPS_FOR][-MAX_OFFS:]
        return True

    @callback
    def _on_registry(self, event: Event) -> None:
        """One removed is let go at once (another made under its entity ID a moment later is a new one, with nothing
        kept of the old); one renamed keeps what was kept under its new entity ID. Then a look, as for any change."""
        action, eid, changed = event.data.get("action"), event.data.get("entity_id"), False
        old = event.data.get("old_entity_id")
        for part in ("sensors", "autos"):
            kept = self.data[part]
            if action == "remove":
                changed = kept.pop(eid, None) is not None or changed
            elif action == "update" and old and old != eid and old in kept:
                kept.setdefault(eid, kept.pop(old))
                kept.pop(old, None)
                changed = True
        if changed:
            self._save()
        self._soon()

    @staticmethod
    @callback
    def _registry_matters(data: Any) -> bool:
        return str(data.get("entity_id", "")).startswith(("binary_sensor.", "automation."))

    # ---- a template being true

    @callback
    def _state_matters(self, data: Any) -> bool:
        eid = data["entity_id"]
        old, new = data.get("old_state"), data.get("new_state")
        # (rc20) an automation turned off, or on again: the stretch it is off is one nobody listened for it
        if eid.startswith("automation."):
            if eid not in self.data["autos"] or old is None or new is None:
                return False
            # (0.39.0) or its last run going has ended
            return {old.state, new.state} == {"on", "off"} or bool(old.attributes.get("current")) and new.attributes.get("current") == 0
        if not eid.startswith("binary_sensor."):
            return False
        was_on, is_on = old is not None and old.state == "on", new is not None and new.state == "on"
        # one not seen before (it may be a template's), or a watched one turning on, or (0.37.2, N31) going off
        return (old is None and new is not None and eid not in self.data["sensors"]) or (eid in self.data["sensors"] and was_on != is_on)

    @callback
    def _on_state(self, event: Event) -> None:
        eid, old, new = event.data["entity_id"], event.data.get("old_state"), event.data.get("new_state")
        now = time.time()
        if eid.startswith("automation."):
            rec = self.data["autos"][eid]
            if self._off_now(rec, new.state == "off", now):
                self._save()
            # (nothing of it is running any more: how long each run took and how it ended, as its trace says; else by when it was
            # over, for one alone. Of several at once with no trace, nobody can tell)
            if old.attributes.get("current") and new.attributes.get("current") == 0 and any(r[1] is None for r in rec.get("runs", [])):
                self._settle(eid, rec, self._traces(eid))
                going = [r for r in rec["runs"] if r[1] is None]
                if len(going) == 1 and old.attributes["current"] == 1:
                    going[0][1] = round(now - going[0][0], 1)
                    days_of.add(rec.setdefault("days", {}), self._day(going[0][0]), secs=going[0][1])
                else:
                    for r in going:
                        r[1] = -1
                self._save(SAVE_RUNS)
                self._early = None
                if self.on_look is not None:
                    self.on_look()
            return
        kept = self.data["sensors"]
        if eid not in kept:
            if len(kept) >= MAX_WATCHED or not self._is_template(eid):
                return
            kept[eid] = {"first": now, "on": None}
        if new is not None and new.state == "on":
            kept[eid]["on"] = now
        elif old is not None and old.state == "on":
            kept[eid]["off"] = now
        self._save()

    @callback
    def _on_fired(self, event: Event) -> None:
        eid, source = event.data.get("entity_id"), event.data.get("source")
        if not isinstance(eid, str):
            return
        for told in self.on_run:
            told(event)
        kept, now = self.data["autos"], time.time()
        # (0.39.0) when it ran. (0.39.0b11) Home Assistant says "triggered" of one its mode doesn't let start too: that is no run
        if eid in kept and not self._full(eid):
            kept[eid]["runs"] = [*kept[eid].get("runs", []), [round(now, 1), None]][-RUNS:]
            self._names[eid] = [*self._names.get(eid, []), (round(now, 1), event.context.id)][-RUNS:]
            days_of.add(kept[eid].setdefault("days", {}), self._day(now), ran=1)
            self._count_stops(eid, kept[eid])
            self._save(SAVE_RUNS)
            self._early = None
        if not isinstance(source, str) or not source.endswith(VIA_TEMPLATE):
            return
        if eid not in kept:
            if len(kept) >= MAX_WATCHED:
                return
            kept[eid] = {"first": now, "fired": None}
        kept[eid]["fired"] = now
        self._save()

    # ---- for the board

    def seen(self) -> dict[str, Any]:
        """What's kept, with the time here now (the board's clock may differ)."""
        autos = {k: {x: y for x, y in rec.items() if x not in ("runs", "cfg", "edited", "stops", "stops_cut")} for k, rec in self.data["autos"].items()}
        return {"now": time.time(), **self.data, "autos": autos, "dismissed": self.aside.of("sensor", "trigger")}

    # ---- (0.39.0) each automation's days (days.py): what a trend is drawn from, and what today came to

    @staticmethod
    def _day(t: float) -> str:
        """The home's own date a time belongs to."""
        return dt_util.as_local(dt_util.utc_from_timestamp(t)).date().isoformat()

    def _count_stops(self, entity_id: str, rec: dict[str, Any], traces: list[dict[str, Any]] | None = None) -> None:
        """The times a condition stopped it that its traces show and that weren't counted yet, each on its own day."""
        stops, more = days_of.new_stops(self._traces(entity_id) if traces is None else traces, rec.get("stop_seen", self.data["since"]))
        if not stops:
            return
        for i, (t, _step) in enumerate(stops):
            days_of.add(rec.setdefault("days", {}), self._day(t), stopped=1, more=more and i == 0)
        # each one kept, with the step it stopped at: Home Assistant's own five traces are gone within the hour
        if (gone := days_of.keep_stops(rec.setdefault("stops", []), stops)) is not None:
            rec["stops_cut"] = gone
        rec["stop_seen"] = max(t for t, _step in stops)
        self._save(SAVE_RUNS)

    def today(self, autos: list[str]) -> dict[str, Any]:
        """What these automations did today, together: { ran, failed, secs, stopped, more }."""
        day, kept = self._day(time.time()), self.data["autos"]
        return days_of.total([(kept.get(a) or {}).get("days", {}).get(day) for a in autos])

    def activity(self, ids: list[str] | None = None) -> dict[str, Any]:
        """Every automation's days (or these automations'): { now, today, since, days: { id: { date: row } } }. Asked for some,
        each one's stops by a condition too, one by one ({ id: [[when, step]] }), and when its configuration last changed
        (a step's place is that of the configuration it ran with)."""
        kept = self.data["autos"]
        out = {"now": time.time(), "today": self._day(time.time()), "since": self.data["since"],
               "days": {eid: rec["days"] for eid, rec in kept.items() if rec.get("days") and (ids is None or eid in ids)}}
        if ids is not None:
            out["stops"] = {eid: kept[eid]["stops"] for eid in ids if eid in kept and kept[eid].get("stops")}
            # (0.39.0b11) since when all of them are among those: earlier ones were let go
            out["stops_cut"] = {eid: kept[eid]["stops_cut"] for eid in ids if eid in kept and kept[eid].get("stops_cut")}
            out["edited"] = {eid: kept[eid]["edited"] for eid in ids if eid in kept and kept[eid].get("edited")}
        return out

    # ---- (0.39.0) the runs of each automation, and what is not as usual about them (early.py)

    def _traces(self, entity_id: str) -> list[dict[str, Any]]:
        """What Home Assistant keeps of an automation's last runs, newest first: when, how it ended, where, and any error."""
        entry = er.async_get(self.hass).async_get(entity_id)
        out = []
        for trace in runs_of(self.hass, entry.unique_id if entry is not None else None):
            short = trace.as_short_dict()
            start, finish = short["timestamp"].get("start"), short["timestamp"].get("finish")
            if not hasattr(start, "timestamp"):
                continue
            out.append({"start": start.timestamp(), "end": finish.timestamp() if hasattr(finish, "timestamp") else None,
                        "exec": short.get("script_execution"), "step": short.get("last_step"), "error": short.get("error"),
                        "name": getattr(getattr(trace, "context", None), "id", None)})
        return sorted(out, key=lambda t: -t["start"])

    def _full(self, entity_id: str) -> bool:
        """Whether its mode lets no other run of it start now (Home Assistant's own rule: helpers/script.py)."""
        a = getattr(self.hass.states.get(entity_id), "attributes", {})
        going, most = a.get("current") or 0, 1 if a.get("mode") == "single" else a.get("max")
        return a.get("mode") in ("single", "queued", "parallel") and isinstance(most, int) and going >= most

    def _settle(self, entity_id: str, rec: dict[str, Any], traces: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """(0.39.0b11) How long the runs kept of it took and how they ended, as the traces of them say: each trace is of one run
        (pairs.py), and what a run is once said to have come to is counted on its day once. → the traces of runs not among those
        kept (from before anybody listened). A trace may be finished only after the end of its run was heard: it is asked again."""
        rows, told = rec.get("runs", []), [t for t in traces if t["exec"] not in early.NO_RUN]
        names: dict[float, list[str]] = {}
        for t, name in self._names.get(entity_id, []):
            names.setdefault(t, []).append(name)
        of = pair_up([(r[0], names[r[0]].pop(0) if names.get(r[0]) else None) for r in rows], [(t["start"], t.get("name")) for t in told], NEAR)
        for i, j in of.items():
            r, t = rows[i], told[j]
            if t["end"] is None:
                continue
            how = t["exec"] if len(r) == 2 and isinstance(t["exec"], str) and HOW.match(t["exec"]) else None
            secs = max(0.0, round(t["end"] - t["start"], 1)) if r[1] is None or r[1] < 0 else None
            if how is None and secs is None:
                continue
            days_of.add(rec.setdefault("days", {}), self._day(r[0]), secs=secs or 0.0, failed=1 if how == "error" else 0)
            if secs is not None:
                r[1] = secs
            if how is not None:
                r.append(how)
            self._save(SAVE_RUNS)
        return [t for j, t in enumerate(told) if j not in set(of.values())]

    def early(self) -> dict[str, Any]:
        """What is not as usual, for every automation: { now, since, found: [finding, with `sig` (what a word about it is
        about) and `cfg`], failed: { id: { edited } }, runs: { id: [[t, secs, how?]] } }. Kept a minute."""
        now = time.time()
        if self._early is not None and now - self._early[0] < EARLY_KEEP:
            return self._early[1]
        hass, reg, gaps = self.hass, er.async_get(self.hass), self.data["gaps"]
        found: list[dict[str, Any]] = []
        failed: dict[str, Any] = {}
        runs_of: dict[str, Any] = {}
        # the home's days, today first (each once: a day of 23 or 25 hours is still one)
        # (0.39.0b11) by the calendar: a day back is another date, not 24 hours, which skipped one the night the clocks change
        today = dt_util.as_local(dt_util.utc_from_timestamp(now)).date()
        begins = [dt_util.start_of_local_day(today + timedelta(days=1 - k)).timestamp() for k in range(early.BUSY_DAYS + 4)]
        daykeys = [((today - timedelta(days=k)).isoformat(), begins[k + 1], min(begins[k], now)) for k in range(early.BUSY_DAYS + 3)]
        for eid, rec in self.data["autos"].items():
            state = hass.states.get(eid)
            if state is None:
                continue
            traces = self._traces(eid)
            self._count_stops(eid, rec, traces)
            more = [[t["start"], t["end"] - t["start"] if t["end"] is not None else None, *([t["exec"]] if t["end"] is not None and isinstance(t["exec"], str) and HOW.match(t["exec"]) else [])]
                    for t in self._settle(eid, rec, traces)]
            all_runs = sorted([*rec.get("runs", []), *more], key=lambda r: r[0])
            runs = [r[:2] for r in all_runs]
            last, entry = state.attributes.get("last_triggered"), reg.async_get(eid)
            made = getattr(entry, "created_at", None)
            item = {
                "id": eid, "on": state.state == "on", "runs": runs, "going": (state.attributes.get("current") or 0) > 0,
                "last": last.timestamp() if hasattr(last, "timestamp") else None,
                # (an entity made before Home Assistant kept when says 1970: not known)
                "made": made.timestamp() if hasattr(made, "timestamp") and made.timestamp() > 86400 else None, "edited": rec.get("edited"),
                "blind": [*gaps, *rec.get("offs", []), *([[rec["off_at"], now]] if rec.get("off_at") else [])], "traces": traces,
                # (0.39.0b4) how often it ran each day, for a day far busier than its own (early.py: busier)
                "days": {day: row[0] for day, row in (rec.get("days") or {}).items() if row}, "daykeys": daykeys, "watched": self.data.get("since"),
            }
            runs_of[eid] = [list(r) for r in all_runs]
            if (one := early.early_of(item, now)) is not None:
                found.append({**one, "cfg": rec.get("cfg") or "", "sig": early.sig_of(one, rec.get("cfg"))})
            if (bad := early.failed_since(item)) is not None:
                failed[eid] = bad
        rank = {"blocked": 0, "stopped": 1, "busier": 2, "slower": 3, "quiet": 4}
        found.sort(key=lambda f: (rank[f["kind"]], f["id"]))
        out = {"now": now, "since": self.data["since"], "found": found, "failed": failed, "runs": runs_of}
        self._early = (now, out)
        return out

    def unusual(self, autos: list[str]) -> list[dict[str, Any]]:
        """Those of these automations that are not as usual, and that nobody has said are intended (setaside.py)."""
        mine, aside = set(autos), self.aside.of("blocked", "stopped", "busier", "slower", "quiet")
        return [f for f in self.early()["found"]
                if f["id"] in mine and not ((a := aside.get(f"{f['kind']}|{f['id']}")) and a.get("level") == "meant" and a.get("sig") == f["sig"])]

    def marks(self, sigs: dict[str, str]) -> dict[str, Any]:
        """(0.37.2, N32) The template marks the board sees now ({ "sensor|<id>": sig, "trigger|<id>": sig }). One
        different from the mark kept starts the item's clock again (`reset`); the first mark kept starts nothing (it
        was the template all along, as far as anyone knows). Returns what changed: { key: reset time }."""
        now, out = time.time(), {}
        for key, sig in sigs.items():
            if not KEY.match(key) or not SIG.match(sig):
                continue
            kind, eid = key.split("|", 1)
            rec = self.data["sensors" if kind == "sensor" else "autos"].get(eid)
            if rec is None or rec.get("sig") == sig:
                continue
            if rec.get("sig"):
                rec["reset"] = now
                out[key] = now
            rec["sig"] = sig
        if sigs:
            self._save()
        return out

    def counts(self) -> dict[str, Any]:
        """For the diagnostics file: how many, never which."""
        return {"since": self.data["since"], "sensors": len(self.data["sensors"]), "automations": len(self.data["autos"]), "dismissed": len(self.aside.of("sensor", "trigger"))}
