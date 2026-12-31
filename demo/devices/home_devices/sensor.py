from homeassistant.components.sensor import SensorEntity, SensorStateClass

from . import Device, of_kind


class Meter(Device, SensorEntity):
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, d, kind):
        super().__init__(d, kind)
        self._attr_native_unit_of_measurement = d.get("unit")

    @property
    def native_value(self):
        return self.now

    def restore(self, state, attributes):
        self.now = float(state)

    def told(self, value):
        self.now = value
        self.async_write_ha_state()


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "sensor", Meter))
