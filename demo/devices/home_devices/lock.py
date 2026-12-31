from homeassistant.components.lock import LockEntity

from . import Device, of_kind


class Lock(Device, LockEntity):
    @property
    def is_locked(self):
        return not self.now

    async def async_lock(self, **_):
        await self.turn(False)

    async def async_unlock(self, **_):
        await self.turn(True)


async def async_setup_entry(hass, _entry, add):
    add(of_kind(hass, "lock", Lock))
