"""Templates of a simulated run, rendered by Home Assistant (0.39.0b12): many in one message, each compiled once.

A search in the sandbox plays hundreds of scenarios, each asking for dozens of templates with the states it has made. One
`render_template` subscription for each is a round trip apiece, and Home Assistant compiles the text anew every time. Here they come
together (lib/sandbox/render.js gathers them), and a compiled text is kept.

Nothing is changed, and nothing is followed: a template is rendered once with the variables it came with. As Home Assistant's own command
does with a time limit, one not seen before is tried in a worker first and refused when it is slower than RENDER_SECS, so a heavy
template never holds Home Assistant's event loop; one that proved slow is tried so every time.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import logging
import time
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import TemplateError
from homeassistant.helpers.json import json_bytes
from homeassistant.helpers.template import Template

RENDER_SECS = 3
MAX_ITEMS = 200
MAX_TEXT = 64_000
# compiled texts kept, the one longest unused going first
KEEP = 300
# one that took longer than this is tried in a worker each time
SLOW = 0.05
# others get their turn after this much work in a row
TURN = 0.02


class _Text:
    """One text, compiled, with what its last rendering said was wrong."""

    def __init__(self, hass: HomeAssistant, text: str) -> None:
        self.template = Template(text, hass)
        self.errors: list[str] = []
        self.tried = False
        self.slow = False

    def said(self, level: int, message: str) -> None:
        """What Home Assistant would have written in its log (an undefined name is a warning, and no error)."""
        if level > logging.WARNING:
            self.errors.append(message)


class Renderer:
    """Renders what the board's simulations ask, one message at a time."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._texts: OrderedDict[str, _Text] = OrderedDict()
        self._lock = asyncio.Lock()

    def _text(self, text: str) -> _Text:
        if (one := self._texts.get(text)) is None:
            one = self._texts[text] = _Text(self.hass, text)
            while len(self._texts) > KEEP:
                self._texts.popitem(last=False)
        else:
            self._texts.move_to_end(text)
        return one

    async def render(self, before: str, templates: list[str], items: list[dict[str, Any]], tz: str | None = None) -> list[dict[str, Any]]:
        """Each item's value ({"r"}), or why there is none ({"e"}; "late": it took too long, which another time it may not).

        (0.39.0b13) tz: the time zone the run is played in. now(), as_local() and the rest go by Home Assistant's: once that is another, what
        they came to is no answer to what was asked, and none is given ("why": "zone")."""
        rows: list[dict[str, Any]] = []
        async with self._lock:
            began = time.monotonic()
            for item in items:
                if not 0 <= item["t"] < len(templates):
                    rows.append({"e": "no such template"})
                    continue
                # (looked at before and after: a template tried in a worker lets the loop go on)
                row = await self._one(before + templates[item["t"]], item["v"]) if self._in(tz) else None
                rows.append(row if row is not None and self._in(tz) else {"e": "Home Assistant's time zone has changed", "why": "zone", "late": True})
                if time.monotonic() - began > TURN:
                    await asyncio.sleep(0)
                    began = time.monotonic()
        return rows

    def _in(self, tz: str | None) -> bool:
        return tz is None or tz == self.hass.config.time_zone

    async def _one(self, text: str, variables: dict[str, Any]) -> dict[str, Any]:
        one = self._text(text)
        try:
            if not one.tried or one.slow:
                if await one.template.async_render_will_timeout(RENDER_SECS, variables, log_fn=one.said):
                    return {"e": f"Exceeded maximum execution time of {RENDER_SECS}s", "late": True}
                one.tried = True
            one.errors.clear()
            began = time.monotonic()
            value = one.template.async_render(variables, log_fn=one.said)
            one.slow = time.monotonic() - began > SLOW
        except TemplateError as err:
            return {"e": str(err)}
        if one.errors:
            return {"e": one.errors[0]}
        if not isinstance(value, str | int | float | bool | None):
            try:
                json_bytes(value)
            except (TypeError, ValueError):
                return {"e": "its value can't be sent"}
        return {"r": value}
