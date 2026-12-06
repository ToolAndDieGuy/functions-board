"""The integration's own storage (0.22.0): one way to keep data under its name.

A `Kept` store is loaded once, read and changed under one lock (two calls at once never lose each other's change),
and written shortly after a change, batching quick ones. Every key is the integration's own (`functions_board…`):
a static rule holds the integration to storing nothing anywhere else.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import DOMAIN


class Kept:
    """One store of the integration's own, under `.storage/functions_board.<name>`."""

    def __init__(self, hass: HomeAssistant, name: str, version: int = 1) -> None:
        """Nothing read yet."""
        self.hass = hass
        self.store: Store[Any] = Store(hass, version, f"{DOMAIN}.{name}")
        self.lock = asyncio.Lock()
        self._loaded = False
        self.data: Any = None

    async def load(self, clean: Callable[[Any], Any]) -> Any:
        """The data, read once and made sound by `clean` (what's stored may be old or damaged)."""
        if not self._loaded:
            raw = await self.store.async_load()
            if not self._loaded:  # another call read it first
                self.data = clean(raw)
                self._loaded = True
        return self.data

    def save(self, delay: float = 1) -> None:
        """Written shortly, with what `data` holds then."""
        self.store.async_delay_save(lambda: self.data, delay)

    async def remove(self) -> None:
        """The file removed, and nothing held."""
        self.data = None
        self._loaded = False
        await self.store.async_remove()
