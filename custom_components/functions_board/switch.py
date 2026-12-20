"""Each function's Pause switch (0.38.0, step 3; entities.py): the board's own Pause. On while what Pause turned
off is all still off; turned on, every automation of the function that is on is turned off and remembered; turned
off, exactly those are turned back on. Anyone signed in may."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .entities import FunctionEntity, Hub, setup_platform


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddConfigEntryEntitiesCallback) -> None:
    """The functions' Pause switches."""
    setup_platform(hass, add, lambda hub, label: [PauseSwitch(hub, label)])


class PauseSwitch(FunctionEntity, SwitchEntity):
    """On: the function is paused (the board's Paused)."""

    DOMAIN_OF = "switch"

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "pause")

    @property
    def available(self) -> bool:
        return self.view is not None and bool(self.view.autos)

    @property
    def is_on(self) -> bool | None:
        return self.view.status == "paused" if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"paused": list(self.view.paused)} if self.view else {}

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.hub.pause(self.label, True, self._context)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.hub.pause(self.label, False, self._context)
