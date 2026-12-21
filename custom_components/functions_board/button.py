"""Each function's Go back button, and the board's Take a snapshot (0.38.0, step 3; entities.py)."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .entities import BoardEntity, FunctionEntity, Hub, setup_platform


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddConfigEntryEntitiesCallback) -> None:
    """The functions' Go back buttons; the board's Take a snapshot."""
    setup_platform(hass, add, lambda hub, label: [GoBackButton(hub, label)], lambda hub: [SnapshotButton(hub)])


class GoBackButton(FunctionEntity, ButtonEntity):
    """Makes active what the function was before its last switch (whole or refused)."""

    DOMAIN_OF = "button"

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "go_back")

    @property
    def available(self) -> bool:
        # (rc5, A5) and only where it can be done: going back makes a version active, which is Full manager's
        return self.view is not None and bool(self.view.prev) and self.view.mode == "full"

    async def async_press(self) -> None:
        await self.hub.go_back(self.label, self._context)


class SnapshotButton(BoardEntity, ButtonEntity):
    """A snapshot of the whole home, kept with those taken before a change."""

    def __init__(self, hub: Hub) -> None:
        super().__init__(hub, "take_snapshot")

    async def async_press(self) -> None:
        await self.hub.take_snapshot(self._context)
