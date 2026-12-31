from homeassistant.components.light import ATTR_BRIGHTNESS, ColorMode, LightEntity

from . import Device, of_kind


class Light(Device, LightEntity):
    _attr_supported_color_modes = {ColorMode.BRIGHTNESS}
    _attr_color_mode = ColorMode.BRIGHTNESS
    level = 255

    @property
    def is_on(self):
        return self.now

    @property
    def brightness(self):
        return self.level if self.now else None

    def restore(self, state, attributes):
        super().restore(state, attributes)
        self.level = attributes.get("brightness") or 255

    async def async_turn_on(self, **kwargs):
        self.level = kwargs.get(ATTR_BRIGHTNESS, self.level)
        await self.turn(True)

    async def async_turn_off(self, **_):
        await self.turn(False)


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "light", Light))
