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
from contextvars import ContextVar
import logging
from pathlib import Path
import weakref
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import STORAGE_DIR, Store
from homeassistant.util.hass_dict import HassKey

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

# a write that somebody asked for and waits for (save_now)
_ASKED: ContextVar[bool] = ContextVar(f"{DOMAIN}_write_asked", default=False)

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
        # (Home Assistant's store writes one at a time, under a lock of its own. rc13, an audit: A07: so a write asked
        # at once waits for a delayed one in hand, and the one before it failing isn't this one's failure)
        self.failed = None
        try:
            await super()._async_write_data(data)
        except Exception as err:
            self.failed = err
            if _ASKED.get():
                raise
            # (0.39.0b16) one of a while after the change has nobody waiting for it. Home Assistant logged whatever stopped it up to 2026.12; from 2027.1 what
            # can't be written as JSON (a number of more than 64 bits in an automation) is thrown at nobody
            _LOGGER.error("%s couldn't be written: %s", self.key, err)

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
        # (0.37.2, a review: R2) removed with the integration's data: nothing is written through it again (a write
        # admitted before, waiting for the lock, wrote both version files back after they were removed)
        self.closed = False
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
        """Written shortly, with what `data()` gives then (or what `data` holds); never once it's closed."""
        if self.closed:
            return
        self.store.async_delay_save(data or (lambda: self.data), delay)

    async def save_now(self, data: Any) -> None:
        """Written at once; WriteFailed if it couldn't be (0.36.9, S3), or it's closed (removed, 0.37.2)."""
        if self.closed:
            raise WriteFailed(f"{self.key} was removed with the integration's data")
        self.store.failed = None
        # (0.37.1b5) whatever stopped the write: Home Assistant's store logs a disk error and carries on (noted in
        # failed), but anything else it lets through; each is a write that didn't happen, so the callers' rollback runs
        asked = _ASKED.set(True)
        try:
            await self.store.async_save(data)
        except Exception as err:
            self.store.failed = None
            raise WriteFailed(f"{self.key} couldn't be written: {err}") from err
        finally:
            _ASKED.reset(asked)
        if (err := self.store.failed) is not None:
            self.store.failed = None
            raise WriteFailed(f"{self.key} couldn't be written: {err}") from err

    async def remove(self) -> None:
        """The file removed, and nothing held (a function's last version gone: a version saved after makes it again)."""
        self.data = None
        self._loaded = False
        await self.store.async_remove()

    async def close(self) -> None:
        """(0.37.2, a review: R2) Removed with the integration's data, for good: once what holds its lock is done (a write
        admitted before the integration was deleted finishes, and is removed with the rest), and closed: whatever waits
        for the lock after writes nothing."""
        async with self.lock:
            self.closed = True
            await self.remove()


async def remove_all(hass: HomeAssistant, names: Iterable[str]) -> list[str]:
    """(0.37.1b4) Every store of the integration's removed, for "Delete its data" when the integration is deleted: each
    named store and each Kept made this run (its pending write dropped first, so none is written again after), then any
    other file under the integration's name in .storage (one an older version kept). The names of what was removed."""
    have = {k.key for k in list(hass.data.get(_LIVE, ()))}
    named = [Kept(hass, name) for name in names if (f"{DOMAIN}.{name}" if name else DOMAIN) not in have]
    # (0.37.2, a review: R2) each removed once what holds it is done, and then whatever that made meanwhile (a write
    # admitted before, finishing first, can make a store of its own: another function's versions), until none is left
    closed: set[Kept] = set()
    while todo := [k for k in {*named, *hass.data.get(_LIVE, ())} if k not in closed]:
        for kept in todo:
            closed.add(kept)
            await kept.close()

    def sweep() -> list[str]:
        gone = []
        folder = Path(hass.config.path(STORAGE_DIR))
        for path in folder.glob(f"{DOMAIN}*") if folder.is_dir() else ():
            if path.is_file() and (path.name == DOMAIN or path.name.startswith(f"{DOMAIN}.")):
                path.unlink(missing_ok=True)
                gone.append(path.name)
        return gone

    return sorted({k.key for k in closed} | set(await hass.async_add_executor_job(sweep)))
