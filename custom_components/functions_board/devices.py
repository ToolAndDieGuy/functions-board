"""Home Assistant's devices, whichever Home Assistant it is (0.39.0b10).

From 2026.12 on its registry hands them out as entries (as ids before), and a device belongs to one config entry (to several before;
asking for those is deprecated there, said in the log with our name on it, and goes in 2027.10). Both are known here and nowhere else:
two modules had the first of them each, and one of two had the second."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr


def all_devices(hass: HomeAssistant) -> list[dr.DeviceEntry]:
    """Every device there is."""
    reg = dr.async_get(hass)
    found = [reg.async_get(d) if isinstance(d, str) else d for d in reg.devices]
    return [d for d in found if d is not None]


def entries_of(dev: dr.DeviceEntry) -> list[str]:
    """The config entries a device belongs to."""
    own = getattr(dev, "config_entry_id", None)
    return [own] if own else sorted(getattr(dev, "config_entries", ()) or ())
