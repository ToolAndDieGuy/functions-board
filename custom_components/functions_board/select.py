"""Each function's Version select (0.38.0, step 3; entities.py): the version it was last made from, and choosing one
makes it active, whole or refused."""

from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .entities import FunctionEntity, Hub, setup_platform


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddConfigEntryEntitiesCallback) -> None:
    """The functions' Version selects."""
    setup_platform(hass, add, lambda hub, label: [VersionSelect(hub, label)])


class VersionSelect(FunctionEntity, SelectEntity):
    """Its options are the versions a person saved; the one shown is the version the function was last made from
    (none: it was never made active, or that version was deleted)."""

    DOMAIN_OF = "select"

    def __init__(self, hub: Hub, label: str) -> None:
        super().__init__(hub, label, "version")

    @property
    def options(self) -> list[str]:
        v = self.view
        if v is None:
            return []
        # (rc5, A5) in Organize only a version can't be made active: the one it is on is shown, with nothing else
        # to choose (rather than choices that each answer "Full manager is needed")
        if v.mode != "full":
            return [v.current] if v.current else []
        return list(v.options)

    @property
    def current_option(self) -> str | None:
        return self.view.current if self.view else None

    @property
    def extra_state_attributes(self) -> dict[str, object]:
        v = self.view
        return {"version_id": (v.source or {}).get("id"), "auto_save": bool((v.source or {}).get("auto"))} if v else {}

    async def async_select_option(self, option: str) -> None:
        vid = self.view.options.get(option) if self.view else None
        if vid is None:
            raise HomeAssistantError(f'There is no version named "{option}"')
        await self.hub.make_active(self.label, vid, self._context)
