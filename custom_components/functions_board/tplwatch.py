"""Templates not true in a while (0.37.0): what Home Assistant itself says about a template being true, kept longer.

A template binary sensor turning on, and an automation started by a template trigger, are the two places Home
Assistant records a template being true. The recorder keeps them ten days by default, so the board can say "not true
in a week" from it on day one; this keeps the same two facts for good, so it can also say "not true in a month":

- when each template binary sensor last turned on;
- when each automation was last started by a template trigger (the run's `source` ends "via template");
- when it first saw each, and when it began to keep any of this.

It only listens. It changes nothing in Home Assistant, reads no automation's config and renders no template; it keeps
entity IDs and times in `.storage/functions_board.tplwatch` (through `Kept`) and nothing else. What's worth a look is
worked out by the board (`lib/tpltrue.js`); the dismissals people make there are kept here, shared by every board.
"""

from __future__ import annotations

import re
import time
from typing import Any

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, EVENT_STATE_CHANGED
from homeassistant.core import CALLBACK_TYPE, CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.event import async_call_later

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
MAX_DISMISSED = 2000
LEVELS = ("week", "month")
KEY = re.compile(r"^(sensor|trigger)\|[a-z0-9_]+\.[a-z0-9_]+$")
# what's kept is written at most this often (a sensor that flickers doesn't write the disk each time)
SAVE_AFTER = 30.0
# a look at which sensors and automations there are, this long after something changed
SCAN_AFTER = 10.0


def _clean(raw: Any, now: float) -> dict[str, Any]:
    """What's stored made sound: times as numbers, known keys only."""
    out: dict[str, Any] = {"since": now, "sensors": {}, "autos": {}, "dismissed": {}}
    if not isinstance(raw, dict):
        return out

    def num(v: Any) -> float | None:
        return float(v) if isinstance(v, int | float) and not isinstance(v, bool) and 0 < v <= now + 86400 else None

    if (since := num(raw.get("since"))) is not None:
        out["since"] = since
    for part, last in (("sensors", "on"), ("autos", "fired")):
        items = raw.get(part)
        if not isinstance(items, dict):
            continue
        for eid, rec in list(items.items())[:MAX_WATCHED]:
            if isinstance(eid, str) and isinstance(rec, dict) and (first := num(rec.get("first"))) is not None:
                out[part][eid] = {"first": first, last: num(rec.get(last))}
    dismissed = raw.get("dismissed")
    if isinstance(dismissed, dict):
        for key, rec in list(dismissed.items())[:MAX_DISMISSED]:
            if isinstance(key, str) and KEY.match(key) and isinstance(rec, dict) and rec.get("level") in LEVELS:
                out["dismissed"][key] = {"level": rec["level"], "sig": str(rec.get("sig") or "")[:64], "at": num(rec.get("at")) or now}
    return out


class TemplateWatch:
    """Listens for templates being true while the integration is set up, and keeps when."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing read yet."""
        self.hass = hass
        self.store = Kept(hass, "tplwatch", STORAGE_VERSION)
        self.data: dict[str, Any] = {"since": time.time(), "sensors": {}, "autos": {}, "dismissed": {}}
        self._unsubs: list[CALLBACK_TYPE] = []
        self._start_unsub: CALLBACK_TYPE | None = None
        self._later: CALLBACK_TYPE | None = None
        self._pending = False
        self._loaded = False
        # (0.37.0rc3) whether Home Assistant has started: no look at what there is before that
        self._started = False

    async def async_load(self) -> None:
        """Read what's kept (once)."""
        if self._loaded:
            return
        self.data = _clean(await self.store.read(), time.time())
        self._loaded = True

    @callback
    def start(self) -> None:
        """Listen, and look at what there is once Home Assistant has started."""
        hass = self.hass
        self._unsubs.append(hass.bus.async_listen(EVENT_STATE_CHANGED, self._on_state, event_filter=self._state_matters))
        self._unsubs.append(hass.bus.async_listen(EVENT_AUTOMATION_TRIGGERED, self._on_fired))
        self._unsubs.append(hass.bus.async_listen(EVENT_AUTOMATION_RELOADED, self._soon))
        self._unsubs.append(hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._on_registry, event_filter=self._registry_matters))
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
    def stop(self) -> None:
        """Stop listening; what's kept stays."""
        for u in self._unsubs:
            u()
        self._unsubs.clear()
        if self._start_unsub:
            self._start_unsub()
            self._start_unsub = None
        if self._later:
            self._later()
            self._later = None

    # ---- what's kept, written shortly after it changes

    @callback
    def _save(self) -> None:
        if self._pending:
            return
        self._pending = True
        self.store.save(self._to_store, SAVE_AFTER)

    def _to_store(self) -> dict[str, Any]:
        self._pending = False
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
        if self._later:
            self._later()
        self._later = async_call_later(self.hass, SCAN_AFTER, self._scan)

    @callback
    def _scan(self, *_: Any) -> None:
        """Every template binary sensor and every automation there is now: new ones noted, gone ones let go."""
        self._later = None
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
                changed = True
        if changed:
            self._save()

    @callback
    def _on_registry(self, event: Event) -> None:
        """One removed is let go at once (another made under its entity ID a moment later is a new one, with nothing
        kept of the old); one renamed keeps what was kept under its new entity ID. Then a look, as for any change."""
        action, eid, changed = event.data.get("action"), event.data.get("entity_id"), False
        for part in ("sensors", "autos"):
            kept = self.data[part]
            if action == "remove":
                changed = kept.pop(eid, None) is not None or changed
            elif action == "update" and (old := event.data.get("old_entity_id")) and old != eid and old in kept:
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
        if not eid.startswith("binary_sensor."):
            return False
        old, new = data.get("old_state"), data.get("new_state")
        # one not seen before (it may be a template's), or a watched one turning on
        return (old is None and new is not None and eid not in self.data["sensors"]) or (
            eid in self.data["sensors"] and new is not None and new.state == "on" and (old is None or old.state != "on")
        )

    @callback
    def _on_state(self, event: Event) -> None:
        eid, new = event.data["entity_id"], event.data.get("new_state")
        kept, now = self.data["sensors"], time.time()
        if eid not in kept:
            if len(kept) >= MAX_WATCHED or not self._is_template(eid):
                return
            kept[eid] = {"first": now, "on": None}
        if new is not None and new.state == "on":
            kept[eid]["on"] = now
        self._save()

    @callback
    def _on_fired(self, event: Event) -> None:
        eid, source = event.data.get("entity_id"), event.data.get("source")
        if not isinstance(eid, str) or not isinstance(source, str) or not source.endswith(VIA_TEMPLATE):
            return
        kept, now = self.data["autos"], time.time()
        if eid not in kept:
            if len(kept) >= MAX_WATCHED:
                return
            kept[eid] = {"first": now, "fired": None}
        kept[eid]["fired"] = now
        self._save()

    # ---- for the board

    def seen(self) -> dict[str, Any]:
        """What's kept, with the time here now (the board's clock may differ)."""
        return {"now": time.time(), **self.data}

    def dismiss(self, key: str, level: str | None, sig: str) -> str | None:
        """Keep a dismissal (level "week": ask again at a month; "month": until the template is edited), or let one go
        (level None). Returns why not, or None."""
        if not KEY.match(key):
            return "bad_key"
        kept = self.data["dismissed"]
        if level is None:
            if kept.pop(key, None) is None:
                return None
        elif level not in LEVELS:
            return "bad_level"
        elif key not in kept and len(kept) >= MAX_DISMISSED:
            return "too_many"
        else:
            kept[key] = {"level": level, "sig": sig[:64], "at": time.time()}
        self._save()
        return None

    def counts(self) -> dict[str, Any]:
        """For the diagnostics file: how many, never which."""
        return {"since": self.data["since"], "sensors": len(self.data["sensors"]), "automations": len(self.data["autos"]), "dismissed": len(self.data["dismissed"])}
