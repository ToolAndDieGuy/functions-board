"""Each function's Changes event (0.38.0, step 3; entities.py, changes.py): a version made active, saved or
deleted; paused, resumed; edited; a switch that failed. With who asked (by), the version's name, and why."""

from __future__ import annotations

from typing import Any

from homeassistant.components.event import EventEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import changes
from .entities import FunctionEntity, Hub, setup_platform


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddConfigEntryEntitiesCallback) -> None:
    """The functions' Changes events."""
    setup_platform(hass, add, lambda hub, label: [ChangesEvent(hub, label)])


class ChangesEvent(FunctionEntity, EventEntity):
    """What happened to the function, as it happens."""

    DOMAIN_OF = "event"
    _attr_event_types = list(changes.KINDS)

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "changes")

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(async_dispatcher_connect(self.hass, changes.SIGNAL_CHANGE, self._heard))

    @callback
    def _heard(self, change: dict[str, Any]) -> None:
        if change.get("label") != self.label:
            return
        # (in the context of what it tells of: a switch's own, so what reacts to it is known to be its doing)
        if isinstance(ctx := change.get("context"), Context):
            self.async_set_context(ctx)
        self._trigger_event(change["kind"], {k: v for k, v in change.items() if k not in ("label", "kind", "context")})
        self.async_write_ha_state()
