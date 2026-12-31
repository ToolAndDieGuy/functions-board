from homeassistant.components.switch import SwitchEntity

from . import Device, of_kind


class Switch(Device, SwitchEntity):
    @property
    def is_on(self):
        return self.now

    async def async_turn_on(self, **_):
        await self.turn(True)

    async def async_turn_off(self, **_):
        await self.turn(False)


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "switch", Switch))
