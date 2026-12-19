"""The integration's own storage (0.22.0): one way to keep data under its name.

Every store the integration keeps is a `Kept`: the board's own data (`.storage/functions_board`, with its migrations),
saved checks, the Node-RED summary, versions and their snapshots, snapshots of the whole home. A `Kept` is read once,
changed under one lock where calls could cross (two calls at once never lose each other's change), and written shortly
after a change, batching quick ones, or at once when asked. Every key is the integration's own (`functions_board` or
`functions_board.<name>`): a static rule holds the integration to making no store anywhere else.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Iterable
from pathlib import Path
import weakref
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import STORAGE_DIR, Store
from homeassistant.util.hass_dict import HassKey

from .const import DOMAIN

# old major version, old minor version, old data → the data as this version keeps it
Migrate = Callable[[int, int, Any], Awaitable[Any]]


# (0.37.1b4) every Kept made this run, so removing the integration's data can drop each one's pending write
_LIVE: HassKey[weakref.WeakSet[Kept]] = HassKey(f"{DOMAIN}_kept")


class WriteFailed(HomeAssistantError):
    """(0.36.9, S3) A store couldn't be written (the disk full or read-only): what was asked to be kept isn't."""


class _Store(Store[Any]):
    """Home Assistant's store, with the migration a Kept was given, and (0.36.9) a write that failed noted: Home
    Assistant's store logs it and carries on, so save_now would otherwise return as if it had written."""

    def __init__(self, hass: HomeAssistant, version: int, key: str, minor_version: int, migrate: Migrate | None, atomic: bool = False) -> None:
        super().__init__(hass, version, key, minor_version=minor_version, atomic_writes=atomic)
        self._migrate = migrate
        self.failed: Exception | None = None

    async def _async_write_data(self, data: dict[str, Any]) -> None:
        try:
            await super()._async_write_data(data)
        except Exception as err:
            self.failed = err
            raise

    async def _async_migrate_func(self, old_major_version: int, old_minor_version: int, old_data: Any) -> Any:
        if self._migrate is None:
            return await super()._async_migrate_func(old_major_version, old_minor_version, old_data)
        return await self._migrate(old_major_version, old_minor_version, old_data)


class Kept:
    """One store of the integration's own: `.storage/functions_board` (name "") or `functions_board.<name>`."""

    def __init__(
        self, hass: HomeAssistant, name: str, version: int = 1, *, minor_version: int = 1, migrate: Migrate | None = None, atomic: bool = False
    ) -> None:
        """Nothing read yet. atomic (0.36.9, S3): each write synced to the disk before it's moved into place, so a power cut
        never leaves the file empty or a write behind (for stores whose loss would lose what a person kept on purpose:
        snapshots and versions; Home Assistant's registries are kept this way)."""
        self.hass = hass
        self.key = f"{DOMAIN}.{name}" if name else DOMAIN
        self.store = _Store(hass, version, self.key, minor_version, migrate, atomic)
        self.lock = asyncio.Lock()
        self._loaded = False
        self.data: Any = None
        hass.data.setdefault(_LIVE, weakref.WeakSet()).add(self)

    async def read(self) -> Any:
        """What's stored, as it is (None when nothing is)."""
        return await self.store.async_load()

    async def load(self, clean: Callable[[Any], Any]) -> Any:
        """The data, read once and made sound by `clean` (what's stored may be old or damaged)."""
        if not self._loaded:
            raw = await self.store.async_load()
            if not self._loaded:  # another call read it first
                self.data = clean(raw)
                self._loaded = True
        return self.data

    def save(self, data: Callable[[], Any] | None = None, delay: float = 1) -> None:
        """Written shortly, with what `data()` gives then (or what `data` holds)."""
        self.store.async_delay_save(data or (lambda: self.data), delay)

    async def save_now(self, data: Any) -> None:
        """Written at once; WriteFailed if it couldn't be (0.36.9, S3)."""
        self.store.failed = None
        # (0.37.1b5) whatever stopped the write: Home Assistant's store logs a disk error and carries on (noted in
        # failed), but anything else it lets through; each is a write that didn't happen, so the callers' rollback runs
        try:
            await self.store.async_save(data)
        except Exception as err:
            self.store.failed = None
            raise WriteFailed(f"{self.key} couldn't be written: {err}") from err
        if (err := self.store.failed) is not None:
            self.store.failed = None
            raise WriteFailed(f"{self.key} couldn't be written: {err}") from err

    async def remove(self) -> None:
        """The file removed, and nothing held."""
        self.data = None
        self._loaded = False
        await self.store.async_remove()


async def remove_all(hass: HomeAssistant, names: Iterable[str]) -> list[str]:
    """(0.37.1b4) Every store of the integration's removed, for "Delete its data" when the integration is deleted: each
    named store and each Kept made this run (its pending write dropped first, so none is written again after), then any
    other file under the integration's name in .storage (one an older version kept). The names of what was removed."""
    live = {k.key: k for k in list(hass.data.get(_LIVE, ()))}
    for name in names:
        key = f"{DOMAIN}.{name}" if name else DOMAIN
        if key not in live:
            live[key] = Kept(hass, name)
    for kept in live.values():
        await kept.remove()

    def sweep() -> list[str]:
        gone = []
        folder = Path(hass.config.path(STORAGE_DIR))
        for path in folder.glob(f"{DOMAIN}*") if folder.is_dir() else ():
            if path.is_file() and (path.name == DOMAIN or path.name.startswith(f"{DOMAIN}.")):
                path.unlink(missing_ok=True)
                gone.append(path.name)
        return gone

    return sorted(set(live) | set(await hass.async_add_executor_job(sweep)))
