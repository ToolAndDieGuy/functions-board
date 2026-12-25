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
its last RUNS runs (when each began and how long it took, -1 when several went on at once: from Home Assistant's event and from the automation's `current` going
back to 0), a fingerprint of its configuration as it runs, and when that was last another (`edited`).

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
from homeassistant.helpers.event import async_track_time_interval

from .setaside import SetAside
from .soon import Soon
from .storage import Kept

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
RUNS = 30
# a look at which sensors and automations there are, this long after something changed
SCAN_AFTER = 10.0
# (rc20) ... and this long after the first change at the latest
SCAN_MOST = 60.0
# (0.37.2, N15) the heartbeat: noted this often while listening; a silence longer than GAP_AFTER is a gap, nobody
# listening. Gaps older than GAPS_FOR are let go, and at most MAX_GAPS are kept (the oldest go first)
BEAT = 3600.0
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
                    runs = [[t, secs if isinstance(secs, int | float) and not isinstance(secs, bool) and secs >= -1 else None]
                            for r in (rec.get("runs") if isinstance(rec.get("runs"), list) else [])[-RUNS:]
                            if isinstance(r, list | tuple) and len(r) == 2 and (t := num(r[0])) is not None for secs in (r[1],)]
                    if runs:
                        one["runs"] = runs
                    if isinstance(rec.get("cfg"), str) and PRINT.match(rec["cfg"]):
                        one["cfg"] = rec["cfg"]
                    if (edited := num(rec.get("edited"))) is not None:
                        one["edited"] = edited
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
    def _beat(self, *_: Any, gap: bool = False) -> None:
        """Note that it is listening now; a silence since the last note longer than GAP_AFTER is a gap."""
        now, last = time.time(), self.data.get("beat")
        gaps = self.data.setdefault("gaps", [])
        if gap and last is not None and now - last > GAP_AFTER:
            gaps.append([last, now])
        gaps[:] = [g for g in gaps if g[1] > now - GAPS_FOR][-MAX_GAPS:]
        self.data["beat"] = now
        self._save()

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
            # (one run was going: how long it took. Several at once can't be told apart)
            going = [r for r in rec.get("runs", []) if r[1] is None]
            if old.attributes.get("current") and new.attributes.get("current") == 0 and going:
                if old.attributes["current"] == 1 and len(going) == 1:
                    going[0][1] = round(now - going[0][0], 1)
                else:
                    for r in going:
                        r[1] = -1
                self._save(SAVE_RUNS)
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
        kept, now = self.data["autos"], time.time()
        # (0.39.0) when it ran
        if eid in kept:
            kept[eid]["runs"] = [*kept[eid].get("runs", []), [round(now, 1), None]][-RUNS:]
            self._save(SAVE_RUNS)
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
        autos = {k: {x: y for x, y in rec.items() if x not in ("runs", "cfg", "edited")} for k, rec in self.data["autos"].items()}
        return {"now": time.time(), **self.data, "autos": autos, "dismissed": self.aside.of("sensor", "trigger")}

    def rhythm(self) -> dict[str, Any]:
        """(0.39.0) Each automation's last runs, and when it was last changed, with the stretches nobody was listening."""
        parts = ("first", "runs", "cfg", "edited", "offs", "off_at")
        return {"now": time.time(), "since": self.data["since"], "gaps": self.data["gaps"],
                "autos": {k: {x: rec[x] for x in parts if x in rec} for k, rec in self.data["autos"].items()}}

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
