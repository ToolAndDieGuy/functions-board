"""Config flow for Functions Board: one click adds the page to the sidebar; options set what it may change."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .const import (
    CONF_CARD,
    CONF_ENTITIES,
    CONF_MODE,
    CONF_ON_DELETE,
    DOMAIN,
    MODE_FULL,
    MODE_ORGANISE,
    ON_DELETE_DELETE,
    ON_DELETE_KEEP,
)


class FunctionsBoardConfigFlow(ConfigFlow, domain=DOMAIN):
    """Set up Functions Board."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Confirm and add the Functions page."""
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        if user_input is not None:
            return self.async_create_entry(title="Functions Board", data={})
        return self.async_show_form(step_id="user")

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """What the board may change, and the dashboard card."""
        return FunctionsBoardOptionsFlow()


class FunctionsBoardOptionsFlow(OptionsFlow):
    """Organise only or Full manager, whether dashboards can use the card, (0.38.0) whether each function is a
    device with entities in Home Assistant, and (0.37.1b4) whether the board's own data goes when the integration is
    deleted."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """One form with every option."""
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        options = self.config_entry.options
        schema = vol.Schema(
            {
                vol.Required(
                    CONF_MODE, default=options.get(CONF_MODE, MODE_ORGANISE)
                ): SelectSelector(
                    SelectSelectorConfig(
                        options=[MODE_ORGANISE, MODE_FULL],
                        translation_key=CONF_MODE,
                        mode=SelectSelectorMode.LIST,
                    )
                ),
                vol.Required(
                    CONF_CARD, default=options.get(CONF_CARD, False)
                ): BooleanSelector(),
                vol.Required(
                    CONF_ENTITIES, default=options.get(CONF_ENTITIES, True)
                ): BooleanSelector(),
                vol.Required(
                    CONF_ON_DELETE, default=options.get(CONF_ON_DELETE, ON_DELETE_KEEP)
                ): SelectSelector(
                    SelectSelectorConfig(
                        options=[ON_DELETE_KEEP, ON_DELETE_DELETE],
                        translation_key=CONF_ON_DELETE,
                        mode=SelectSelectorMode.LIST,
                    )
                ),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
