"""A look made a while after the last change, and never much later than the first (0.38.0rc20).

Changes come in bursts (a reload, an integration starting), so the integration's watchers look once they settle. Each
used to put its look off at every change, with no limit: in a home where something changes more often than the wait,
the look never came (entities.py met this in rc4; missing.py and tplwatch.py had the same wait). One rule for them:
`ask()` puts the look off by `delay`, but not past `most` seconds after the first ask it stands for.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later


class Soon:
    """One look, asked for any number of times."""

    def __init__(self, hass: HomeAssistant, delay: float, most: float, look: Callable[[], Any]) -> None:
        self.hass = hass
        self.delay, self.most = delay, max(most, delay)
        self._look = look
        self._later: CALLBACK_TYPE | None = None
        self._first = 0.0

    @property
    def waiting(self) -> bool:
        return self._later is not None

    @callback
    def ask(self, *_: Any) -> None:
        """Look `delay` from now; one already waiting is put off, unless that would be past `most` from its first ask."""
        now = self.hass.loop.time()
        if self._later is not None:
            if now + self.delay > self._first + self.most:
                return
            self._later()
        else:
            self._first = now
        self._later = async_call_later(self.hass, self.delay, self._fire)

    @callback
    def _fire(self, *_: Any) -> None:
        self._later = None
        self._look()

    @callback
    def cancel(self) -> None:
        if self._later is not None:
            self._later()
            self._later = None
