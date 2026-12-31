from homeassistant.components.fan import FanEntity, FanEntityFeature

from . import Device, of_kind


class Fan(Device, FanEntity):
    _attr_supported_features = FanEntityFeature.TURN_ON | FanEntityFeature.TURN_OFF

    @property
    def is_on(self):
        return self.now

    async def async_turn_on(self, percentage=None, preset_mode=None, **_):
        await self.turn(True)

    async def async_turn_off(self, **_):
        await self.turn(False)


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "fan", Fan))
