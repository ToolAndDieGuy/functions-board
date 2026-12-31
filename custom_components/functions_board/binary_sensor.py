"""Each function's Problem, Not as usual, Changed since saved and Running (0.38.0, step 3; entities.py)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .entities import FunctionEntity, Hub, setup_platform

# what Problem lists of what's missing (the Repair says the rest)
MAX_LISTED = 20


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddConfigEntryEntitiesCallback) -> None:
    """The functions' binary sensors."""
    setup_platform(hass, add, lambda hub, label: [ProblemSensor(hub, label), UnusualSensor(hub, label), ChangedSensor(hub, label), RunningSensor(hub, label)])


class ProblemSensor(FunctionEntity, BinarySensorEntity):
    """On: something an automation or script of the function uses is gone (the integration's Repair for it)."""

    DOMAIN_OF = "binary_sensor"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "problem")

    @property
    def is_on(self) -> bool | None:
        return bool(self.view.problems) if self.view and self.view.problems is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        rows = (self.view.problems if self.view else None) or []
        return {"missing": [{"in": who, "kind": kind, "what": what} for who, kind, what in rows[:MAX_LISTED]], "count": len(rows)}


class UnusualSensor(FunctionEntity, BinarySensorEntity):
    """(0.39.0) On: an automation of the function stopped running in its own rhythm, is stopped by the same condition every
    time, or takes far longer than it does (early.py). Not an error: worth a look. One said to be intended isn't counted."""

    DOMAIN_OF = "binary_sensor"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "unusual")

    @property
    def is_on(self) -> bool | None:
        return bool(self.view.unusual) if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        rows = self.view.unusual if self.view else []
        return {"automations": [{"entity_id": f["id"], "what": f["kind"]} for f in rows[:MAX_LISTED]], "count": len(rows)}


class ChangedSensor(FunctionEntity, BinarySensorEntity):
    """On: the function differs from the version it was last made from (unknown when it was never made active from
    one, or couldn't be read)."""

    DOMAIN_OF = "binary_sensor"

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "changed")

    @property
    def is_on(self) -> bool | None:
        return self.view.changed if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"version": (self.view.source or {}).get("name")} if self.view else {}


class RunningSensor(FunctionEntity, BinarySensorEntity):
    """On: an automation or script of the function is running."""

    DOMAIN_OF = "binary_sensor"
    _attr_device_class = BinarySensorDeviceClass.RUNNING
    _attr_entity_registry_enabled_default = False

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "running")

    @property
    def is_on(self) -> bool | None:
        return bool(self.view.running) if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"running": list(self.view.running)} if self.view else {}
