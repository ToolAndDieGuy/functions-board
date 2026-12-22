"""Repairs for a function whose automations or scripts use something Home Assistant no longer has (0.16.2).

No simulation, and no reading of configs of its own: what each automation and script uses is what Home Assistant
itself works out for it (the referenced entities, devices, areas, floors and labels its editor and "related" panel
show). An entity counts as missing when it has neither a state nor a registry entry (a disabled one isn't missing);
a device, area, floor or label when its registry has no such id. Automations that are turned off are left out: they
may be off on purpose; so is what the board has dismissed for that function. One Repair per function, made again whenever something it depends on changes, and taken
away once nothing is missing.
"""

from __future__ import annotations

from collections.abc import Callable
import time
from typing import Any

from homeassistant.const import (
    ENTITY_MATCH_ALL,
    ENTITY_MATCH_NONE,
    EVENT_CALL_SERVICE,
    EVENT_HOMEASSISTANT_STARTED,
    EVENT_STATE_CHANGED,
    STATE_OFF,
)
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
    floor_registry as fr,
    issue_registry as ir,
    label_registry as lr,
)
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.helpers.event import async_call_later

from .const import DOMAIN, SIGNAL_UPDATED

ISSUE_PREFIX = "missing_refs_"
# (0.38.0, step 3) said after each look, for the Problem entities
SIGNAL_MISSING = "functions_board_missing"
DELAY = 10.0  # seconds: changes come in bursts (a reload, an integration starting); look once they settle
MAX_LINES = 20
DISMISS_TTL_MS = 86_400_000  # 24 h: matches DISMISS_TTL in frontend/lib/wiring.js

# what a change has to be to matter here
_REGISTRY_EVENTS = (
    er.EVENT_ENTITY_REGISTRY_UPDATED,
    dr.EVENT_DEVICE_REGISTRY_UPDATED,
    ar.EVENT_AREA_REGISTRY_UPDATED,
    fr.EVENT_FLOOR_REGISTRY_UPDATED,
    lr.EVENT_LABEL_REGISTRY_UPDATED,
    "automation_reloaded",
)


def _uses(hass: HomeAssistant, entity_id: str) -> dict[str, list[str]]:
    """What Home Assistant says this automation or script uses, by kind."""
    dom = entity_id.split(".", 1)[0]
    if dom not in hass.config.components:
        return {}
    if dom == "automation":
        from homeassistant.components import automation as m  # noqa: PLC0415

        get = {
            "entity": m.entities_in_automation, "device": m.devices_in_automation, "area": m.areas_in_automation,
            "floor": m.floors_in_automation, "label": m.labels_in_automation,
        }
    else:
        from homeassistant.components import script as m  # noqa: PLC0415

        get = {
            "entity": m.entities_in_script, "device": m.devices_in_script, "area": m.areas_in_script,
            "floor": m.floors_in_script, "label": m.labels_in_script,
        }
    return {kind: sorted(fn(hass, entity_id)) for kind, fn in get.items()}


# the key of the board's own problem for the same thing (probKey in lib/wiring.js), so one dismissed on the board,
# or ignored for good, isn't raised here either
def _board_key(kind: str, ref: str) -> str:
    if kind == "entity":
        return "e_missing|" + ref
    if kind == "device":
        return "d_missing|device:" + ref
    return f"t_missing|{kind}:{ref}"


def missing_by_function(
    hass: HomeAssistant, functions: list[str], layouts: dict[str, Any] | None = None
) -> dict[str, list[tuple[str, str, str]]]:
    """For each function (label id): (automation or script, kind, what's missing), in order."""
    ents, devs = er.async_get(hass), dr.async_get(hass)
    areas, floors, labels = ar.async_get(hass), fr.async_get(hass), lr.async_get(hass)
    def entity_there(x: str) -> bool:
        if x in (ENTITY_MATCH_ALL, ENTITY_MATCH_NONE):
            return True
        if "," in x:
            parts = [p.strip() for p in x.split(",") if p.strip()]
            return bool(parts) and all(entity_there(p) for p in parts)
        # an entity id or a registry id (UUID), as state triggers take both
        eid = er.async_resolve_entity_id(ents, x)
        return eid is not None and (hass.states.get(eid) is not None or ents.async_get(eid) is not None)

    there: dict[str, Callable[[str], bool]] = {
        "entity": entity_there,
        "device": lambda x: devs.async_get(x) is not None,
        "area": lambda x: areas.async_get_area(x) is not None,
        "floor": lambda x: floors.async_get_floor(x) is not None,
        "label": lambda x: labels.async_get_label(x) is not None,
    }
    layouts_map = layouts if isinstance(layouts, dict) else {}
    now_ms = time.time() * 1000
    out: dict[str, list[tuple[str, str, str]]] = {}
    for label in (functions if isinstance(functions, list) else ()):
        if not isinstance(label, str) or not label:
            continue
        lay = layouts_map.get(label)
        raw_dis = lay.get("dismissed") if isinstance(lay, dict) else None
        dismissed = {
            d.get("k")
            for d in (raw_dis if isinstance(raw_dis, list) else ())
            if isinstance(d, dict)
            and (
                d.get("ever")
                or not (not isinstance(gone := d.get("gone"), bool) and isinstance(gone, (int, float)) and gone > 0)
                or (now_ms - gone) < DISMISS_TTL_MS
            )
        }
        rows = []
        for entry in sorted(er.async_entries_for_label(ents, label), key=lambda e: e.entity_id):
            if entry.domain not in ("automation", "script"):
                continue
            st = hass.states.get(entry.entity_id)
            # off may be on purpose; disabled or not loaded has nothing to say
            if st is None or (entry.domain == "automation" and st.state == STATE_OFF):
                continue
            for kind, refs in _uses(hass, entry.entity_id).items():
                if kind == "entity":
                    refs = sorted({p for r in refs if isinstance(r, str) for p in (s.strip() for s in r.split(",")) if p})
                rows += [(entry.entity_id, kind, x) for x in refs
                         if x != entry.entity_id and not there[kind](x) and _board_key(kind, x) not in dismissed]
        if rows:
            out[label] = rows
    return out


def _describe(hass: HomeAssistant, rows: list[tuple[str, str, str]]) -> str:
    def name(eid: str) -> str:
        st = hass.states.get(eid)
        return str(st.attributes.get("friendly_name") or eid) if st else eid

    lines = [f"- {name(who)}: {kind} `{what}`" for who, kind, what in rows[:MAX_LINES]]
    if len(rows) > MAX_LINES:
        lines.append(f"- … and {len(rows) - MAX_LINES} more")
    return "\n".join(lines)


class MissingRefs:
    """Keeps the Repairs in step with Home Assistant while the integration is set up."""

    def __init__(self, hass: HomeAssistant, data: Callable[[], dict[str, Any]]) -> None:
        self.hass = hass
        self._data = data
        self._unsubs: list[CALLBACK_TYPE] = []
        self._start_unsub: CALLBACK_TYPE | None = None
        self._later: CALLBACK_TYPE | None = None
        # (0.38.0, step 3) what the last look found, for each function's Problem entity (entities.py)
        self.found: dict[str, list[tuple[str, str, str]]] = {}

    @callback
    def start(self) -> None:
        hass = self.hass
        for ev in _REGISTRY_EVENTS:
            self._unsubs.append(hass.bus.async_listen(ev, self._soon))
        self._unsubs.append(hass.bus.async_listen(EVENT_CALL_SERVICE, self._soon, event_filter=self._service_matters))
        self._unsubs.append(hass.bus.async_listen(EVENT_STATE_CHANGED, self._soon, event_filter=self._state_matters))
        self._unsubs.append(async_dispatcher_connect(hass, SIGNAL_UPDATED, self._board_changed))
        if hass.is_running:
            self._soon()
        else:
            @callback
            def _on_started(_ev: Event) -> None:
                self._start_unsub = None
                self._soon()

            self._start_unsub = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _on_started)

    @callback
    def stop(self) -> None:
        for u in self._unsubs:
            u()
        self._unsubs.clear()
        if self._start_unsub:
            self._start_unsub()
            self._start_unsub = None
        if self._later:
            self._later()
            self._later = None
        for domain, issue_id in list(ir.async_get(self.hass).issues):
            if domain == DOMAIN and issue_id.startswith(ISSUE_PREFIX):
                ir.async_delete_issue(self.hass, DOMAIN, issue_id)

    @staticmethod
    @callback
    def _service_matters(data: Any) -> bool:
        return data.get("domain") == "script" and data.get("service") == "reload"

    @staticmethod
    @callback
    def _state_matters(data: Any) -> bool:
        # an entity appearing or going away, or an automation turned on or off
        old, new = data.get("old_state"), data.get("new_state")
        if old is None or new is None:
            return True
        return data["entity_id"].startswith("automation.") and old.state != new.state

    @callback
    def _board_changed(self, change: dict[str, Any]) -> None:
        if change.get("what") in ("functions", "layout", "all"):
            self._soon()

    @callback
    def _soon(self, *_: Any) -> None:
        if self._later:
            self._later()
        self._later = async_call_later(self.hass, DELAY, self._check)

    @callback
    def _check(self, *_: Any) -> None:
        self._later = None
        hass = self.hass
        data = self._data()
        raw_fns = data.get("functions") if isinstance(data, dict) else None
        fns = [x for x in raw_fns if isinstance(x, str) and x] if isinstance(raw_fns, list) else []
        raw_layouts = data.get("layouts") if isinstance(data, dict) else None
        layouts = raw_layouts if isinstance(raw_layouts, dict) else {}
        found = missing_by_function(hass, fns, layouts)
        self.found = found
        async_dispatcher_send(hass, SIGNAL_MISSING)
        labels = lr.async_get(hass)
        for label, rows in found.items():
            lab = labels.async_get_label(label)
            ir.async_create_issue(
                hass, DOMAIN, ISSUE_PREFIX + label,
                is_fixable=False, is_persistent=False, severity=ir.IssueSeverity.WARNING,
                translation_key="missing_refs",
                translation_placeholders={"function": lab.name if lab else label, "items": _describe(hass, rows)},
            )
        for domain, issue_id in list(ir.async_get(hass).issues):
            if domain == DOMAIN and issue_id.startswith(ISSUE_PREFIX) and issue_id[len(ISSUE_PREFIX):] not in found:
                ir.async_delete_issue(hass, DOMAIN, issue_id)
