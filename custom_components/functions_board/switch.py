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
    """On: the board's Pause holds something (rc5, A3): an automation it turned off that is still off, or unavailable
    and to be turned on when it's back. Off turns those on again; with nothing held it does nothing. (Before, it was
    on only while everything Pause turned off was still off: with one turned back on by hand it read off, and off
    again turned the rest on.) Status says Paused by the board's own rule."""

    DOMAIN_OF = "switch"

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "pause")

    @property
    def available(self) -> bool:
        return self.view is not None and bool(self.view.autos or self.view.holding)

    @property
    def is_on(self) -> bool | None:
        return bool(self.view.holding) if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"paused": list(self.view.held), "paused_count": len(self.view.held), "held_by": list(self.view.held_by), "not_switched": list(self.view.unswitched)} if self.view else {}

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.hub.pause(self.label, True, self._context)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.hub.pause(self.label, False, self._context)
