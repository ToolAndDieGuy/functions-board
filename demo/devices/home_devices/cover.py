from homeassistant.components.cover import CoverEntity, CoverEntityFeature

from . import Device, of_kind


class Cover(Device, CoverEntity):
    _attr_supported_features = CoverEntityFeature.OPEN | CoverEntityFeature.CLOSE | CoverEntityFeature.STOP

    @property
    def is_closed(self):
        return not self.now

    async def async_open_cover(self, **_):
        await self.turn(True)

    async def async_close_cover(self, **_):
        await self.turn(False)

    async def async_stop_cover(self, **_):
        self.async_write_ha_state()


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "cover", Cover))
