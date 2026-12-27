"""Each function's Status, Last run, Parked and Automations on, and (0.39.0) its Runs today and Failed runs today; the
board's Functions with a problem, Parked, Last snapshot and Mode (0.38.0, step 3; entities.py)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .entities import STATUSES, BoardEntity, FunctionEntity, Hub, setup_platform


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddConfigEntryEntitiesCallback) -> None:
    """The functions' sensors and the board's."""
    setup_platform(
        hass,
        add,
        lambda hub, label: [StatusSensor(hub, label), LastRunSensor(hub, label), ParkedSensor(hub, label), OnSensor(hub, label), RunsTodaySensor(hub, label), FailedTodaySensor(hub, label)],
        lambda hub: [ProblemsSensor(hub), AllParkedSensor(hub), LastSnapshotSensor(hub)],
    )


class StatusSensor(FunctionEntity, SensorEntity):
    """Where its automations stand, as the board's Pause button and Home card say it."""

    DOMAIN_OF = "sensor"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = STATUSES

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "status")

    @property
    def native_value(self) -> str | None:
        return self.view.status if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        v = self.view
        if v is None:
            return {}
        return {"automations": len(v.autos), "on": v.on, "off": len(v.autos) - v.on - v.unavailable, "unavailable": v.unavailable, "told_against": (v.ref or {}).get("name")}


class LastRunSensor(FunctionEntity, SensorEntity):
    """When an automation or script of it last ran, and which."""

    DOMAIN_OF = "sensor"
    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "last_run")

    @property
    def native_value(self) -> datetime | None:
        return self.view.last_run if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"entity_id": self.view.last_run_of} if self.view else {}


class ParkedSensor(FunctionEntity, SensorEntity):
    """How many of its pieces are parked (under its parking label), and which. (0.38.0rc6) A diagnostic: it is 0 for
    almost every function, and Home Assistant shows it lower and leaves it off the dashboards it makes."""

    DOMAIN_OF = "sensor"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "parked")

    @property
    def native_value(self) -> int | None:
        return len(self.view.parked) if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"parked": list(self.view.parked)} if self.view else {}


class OnSensor(FunctionEntity, SensorEntity):
    """How many of its automations are on (disabled to start)."""

    DOMAIN_OF = "sensor"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_registry_enabled_default = False

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "automations_on")

    @property
    def native_value(self) -> int | None:
        return self.view.on if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"automations": len(self.view.autos)} if self.view else {}


class RunsTodaySensor(FunctionEntity, SensorEntity):
    """(0.39.0) How many times its automations ran today (days.py). It starts again from nothing at midnight, which is what
    Home Assistant's long-term statistics expect of a count like this: a chart of runs per day, week or month needs nothing else."""

    DOMAIN_OF = "sensor"
    _attr_state_class = SensorStateClass.TOTAL_INCREASING

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "runs_today")

    @property
    def native_value(self) -> int | None:
        return int(self.view.today.get("ran", 0)) if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        t = self.view.today if self.view else {}
        # (stopped: counted from the few traces Home Assistant keeps, so there may have been more)
        return {"failed": t.get("failed", 0), "stopped_by_a_condition_at_least": t.get("stopped", 0), "seconds_running": t.get("secs", 0.0)} if t else {}


class FailedTodaySensor(FunctionEntity, SensorEntity):
    """(0.39.0) How many of today's runs ended in an error. Something to be told of: an automation of your own can watch it."""

    DOMAIN_OF = "sensor"
    _attr_state_class = SensorStateClass.TOTAL_INCREASING

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "failed_today")

    @property
    def native_value(self) -> int | None:
        return int(self.view.today.get("failed", 0)) if self.view else None


class ProblemsSensor(BoardEntity, SensorEntity):
    """How many functions have something their automations or scripts use gone, and which."""

    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, hub: Hub) -> None:
        super().__init__(hub, "functions_with_a_problem")

    @property
    def native_value(self) -> int | None:
        names = self.hub.board_view["problems"]
        return None if names is None else len(names)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"functions": list(self.hub.board_view["problems"] or [])}


class AllParkedSensor(BoardEntity, SensorEntity):
    """How many pieces are parked, in every function."""

    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, hub: Hub) -> None:
        super().__init__(hub, "parked")

    @property
    def native_value(self) -> int:
        return int(self.hub.board_view["parked"])


class LastSnapshotSensor(BoardEntity, SensorEntity):
    """When the newest snapshot of the whole home was taken."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, hub: Hub) -> None:
        super().__init__(hub, "last_snapshot")

    @property
    def native_value(self) -> datetime | None:
        return self.hub.board_view["last_snapshot"]
