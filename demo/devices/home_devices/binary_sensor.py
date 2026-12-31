from homeassistant.components.binary_sensor import BinarySensorEntity

from . import Device, of_kind


class Contact(Device, BinarySensorEntity):
    @property
    def is_on(self):
        return self.now


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "binary_sensor", Contact))
