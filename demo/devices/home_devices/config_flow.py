"""Set up by itself, once, as the demo's home is first made."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult


class DevicesFlow(ConfigFlow, domain="home_devices"):
    async def async_step_import(self, _: dict[str, Any]) -> ConfigFlowResult:
        await self.async_set_unique_id("home")
        self._abort_if_unique_id_configured()
        return self.async_create_entry(title="Demo home devices", data={})
