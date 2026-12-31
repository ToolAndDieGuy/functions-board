"""The devices of the demo's home (demo/README.md): lights, locks, doors and sensors with no hardware behind them.

Each does what it is told, and a sensor says what `report` tells it to: the demo's life of the house (life.py) is what does."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import area_registry as ar, config_validation as cv
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.helpers.typing import ConfigType

DOMAIN = "home_devices"
PLATFORMS = ("binary_sensor", "calendar", "cover", "fan", "light", "lock", "sensor", "switch")
CONFIG_SCHEMA = vol.Schema({DOMAIN: vol.Schema({})}, extra=vol.ALLOW_EXTRA)
MADE_BY = {"light": ("Lumen", "Dimmable lamp"), "switch": ("Relay Works", "Smart relay"), "cover": ("Rollwell", "Drive"), "fan": ("Relay Works", "Fan control"), "lock": ("Latchkey", "Deadbolt"), "binary_sensor": ("Sensical", "Contact and motion"), "sensor": ("Sensical", "Meter")}


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    hass.data[DOMAIN] = {"all": json.loads(await hass.async_add_executor_job(Path(hass.config.path("devices.json")).read_text)), "by_id": {}}

    async def report(call: ServiceCall) -> None:
        for entity_id in call.data["entity_id"]:
            if (entity := hass.data[DOMAIN]["by_id"].get(entity_id)) is not None:
                entity.told(call.data["state"])

    hass.services.async_register(DOMAIN, "report", report, vol.Schema({vol.Required("entity_id"): cv.entity_ids, vol.Required("state"): vol.Any(str, int, float, bool)}))
    if not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={}))
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    areas = ar.async_get(hass)
    for d in hass.data[DOMAIN]["all"]:
        areas.async_get_or_create(d["area"])
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


class Device(RestoreEntity):
    """One device with one entity, by its line in devices.json."""

    _attr_should_poll = False
    _attr_has_entity_name = False

    def __init__(self, d: dict[str, Any], kind: str) -> None:
        self.d = d
        self.entity_id = f"{kind}.{d['key']}"
        self._attr_unique_id = d["key"]
        self._attr_name = d["name"]
        self._attr_icon = d.get("icon")
        self._attr_device_class = d.get("device_class")
        by, model = MADE_BY[kind]
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, d["key"])}, name=d["name"], manufacturer=by, model=model, suggested_area=d["area"])
        self.now: Any = d.get("initial", False)

    async def async_added_to_hass(self) -> None:
        self.hass.data[DOMAIN]["by_id"][self.entity_id] = self
        if (last := await self.async_get_last_state()) is not None and last.state not in ("unknown", "unavailable"):
            self.restore(last.state, last.attributes)

    def restore(self, state: str, attributes: Any) -> None:
        self.now = state in ("on", "open", "unlocked")

    def told(self, value: Any) -> None:
        self.now = value in (True, "on", "open", "unlocked")
        self.async_write_ha_state()

    async def turn(self, on: bool) -> None:
        self.now = on
        self.async_write_ha_state()


def of_kind(hass: HomeAssistant, kind: str, cls: type[Device]) -> list[Device]:
    return [cls(d, kind) for d in hass.data[DOMAIN]["all"] if d["kind"] == kind]
