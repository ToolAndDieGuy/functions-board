"""A home, put together for the bench (0.39.0b16): what there is in it, as Home Assistant has it now. Read only, and sent to a process on this
machine that has no way out of it (child.py)."""

from __future__ import annotations

import hashlib
from typing import Any

from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import area_registry as ar, entity_registry as er, floor_registry as fr, label_registry as lr
from homeassistant.helpers.json import json_bytes
from homeassistant.util.unit_system import US_CUSTOMARY_SYSTEM

from ..devices import all_devices

CONFIG = ("latitude", "longitude", "elevation", "radius", "location_name", "country", "currency", "language", "internal_url", "external_url", "time_zone")


def _state(st: State) -> dict[str, Any]:
    return {"state": st.state, "attributes": st.attributes, "last_changed": st.last_changed.timestamp(), "last_reported": st.last_reported.timestamp(), "last_updated": st.last_updated.timestamp(), "context": st.context.id}


def _entity(e: er.RegistryEntry) -> dict[str, Any]:
    return {
        "entity_id": e.entity_id, "id": e.id, "unique_id": e.unique_id, "platform": e.platform, "device_id": e.device_id, "area_id": e.area_id, "labels": sorted(e.labels), "name": e.name,
        "original_name": e.original_name, "device_class": e.device_class, "original_device_class": e.original_device_class, "capabilities": e.capabilities, "supported_features": e.supported_features,
        "options": {k: dict(v) for k, v in e.options.items() if k.partition(".")[0] in ("sensor", "number")}, "hidden_by": e.hidden_by, "disabled_by": e.disabled_by, "translation_key": e.translation_key,
    }


def registries_of(hass: HomeAssistant) -> dict[str, Any]:
    return {
        "areas": [{"area_id": a.id, "name": a.name, "floor_id": a.floor_id, "labels": sorted(a.labels), "aliases": sorted(map(str, a.aliases))} for a in ar.async_get(hass).async_list_areas()],
        "floors": [{"floor_id": f.floor_id, "name": f.name, "level": f.level, "aliases": sorted(map(str, f.aliases))} for f in fr.async_get(hass).async_list_floors()],
        "labels": [{"label_id": x.label_id, "name": x.name} for x in lr.async_get(hass).async_list_labels()],
        "devices": [
            {"id": d.id, "area_id": d.area_id, "name": d.name, "name_by_user": d.name_by_user, "labels": sorted(d.labels), "manufacturer": d.manufacturer, "model": d.model, "sw_version": d.sw_version,
             "identifiers": sorted(map(list, d.identifiers), key=str), "connections": sorted(map(list, d.connections), key=str), "via_device_id": d.via_device_id}
            for d in all_devices(hass)
        ],
        "entities": [_entity(e) for e in er.async_get(hass).entities.values()],
    }


def registry_mark(regs: dict[str, Any]) -> str:
    """Another once anything of them is."""
    return hashlib.sha1(json_bytes(regs), usedforsecurity=False).hexdigest()[:16]


def home_of(hass: HomeAssistant) -> dict[str, Any]:
    """Its settings, its states, its registries, and which services it has."""
    conf = {k: getattr(hass.config, k, None) for k in CONFIG}
    conf["unit_system"] = "us_customary" if hass.config.units is US_CUSTOMARY_SYSTEM else "metric"
    regs = registries_of(hass)
    return {
        "config": conf,
        "states": {st.entity_id: _state(st) for st in hass.states.async_all()},
        "reg": regs,
        "mark": registry_mark(regs),
        "profiles": [[x.name, x.color_x, x.color_y, x.brightness, x.transition] for x in getattr(hass.data.get("light_profiles"), "data", {}).values()],
        "services": {dom: sorted(all_) for dom, all_ in hass.services.async_services_internal().items()},
    }
