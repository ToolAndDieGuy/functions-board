"""Changes that aren't deployed yet (0.39.2): what is edited of a function on the board, kept until someone presses Deploy or discards it.

One for each automation, script or helper that is edited, under its entity id: what it was read as (`base`), what it is to be (`draft`), and what the
board needs to write it (its kind, its id). Nothing here is Home Assistant's: no automation runs it, no entity has it, and no version or snapshot keeps
it. Deploying is the board's, through the one way to change things (lib/change.js), which looks whether what is there is still what was edited.

It is here and not in a page so that leaving the page loses nothing, and so that a phone has what was begun at a computer. Every board has the same
ones. A change names the count (`n`) it was read with: one that another device changed since is handed back instead of written over. An entity renamed,
its changes follow; removed, they go. Kept in `.storage/functions_board.undeployed`; never in a diagnostics file, but for how many there are.
"""

from __future__ import annotations

import time
from typing import Any

from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback, valid_entity_id
from homeassistant.helpers import entity_registry as er

from .boarddata import json_len
from .storage import Kept

KINDS = ("logic", "helper", "entry")
MAX_ITEMS = 300
MAX_ONE = 1_000_000
MAX_ALL = 8_000_000
SAVE_AFTER = 1.0
# what is said of one, in letters at most
_TEXT = {"kind": 20, "dom": 100, "id": 255, "entry": 255, "name": 255, "label": 255}


def sound(row: Any) -> bool:
    """Whether this can be kept as an edit that isn't deployed."""
    return (
        isinstance(row, dict)
        and row.get("kind") in KINDS
        and isinstance(row.get("base"), dict)
        and isinstance(row.get("draft"), dict)
        and row.get("gone") in (None, True)  # it is to be deleted
        and all(row.get(k) is None or (isinstance(row[k], str) and len(row[k]) <= most) for k, most in _TEXT.items())
        and (json_len(row) or MAX_ONE + 1) <= MAX_ONE
    )


class Undeployed:
    """The edits that aren't deployed, by entity."""

    def __init__(self, hass: HomeAssistant, told: Any = None) -> None:
        """Nothing read yet. told: called when one followed its entity, or went with it."""
        self.hass = hass
        self.told = told
        self.store = Kept(hass, "undeployed", atomic=True)
        self.items: dict[str, dict[str, Any]] = {}
        # (counted for all of them together, and never back: one discarded and begun again isn't taken for the one before it)
        self.count = 0
        self._unsub: CALLBACK_TYPE | None = None

    async def async_load(self) -> None:
        """Read what's kept."""
        raw = await self.store.read()
        kept = raw.get("items") if isinstance(raw, dict) else None
        self.items = {k: v for k, v in list(kept.items())[:MAX_ITEMS] if isinstance(k, str) and valid_entity_id(k) and sound(v)} if isinstance(kept, dict) else {}
        count = raw.get("count") if isinstance(raw, dict) else 0
        self.count = max([count if isinstance(count, int) else 0, *(v["n"] for v in self.items.values() if isinstance(v.get("n"), int))])

    @callback
    def start(self) -> None:
        """Follow the entities."""
        if self._unsub is None:
            self._unsub = self.hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._on_registry)

    @callback
    def stop(self) -> None:
        """Stop following; what's kept stays."""
        if self._unsub:
            self._unsub()
            self._unsub = None

    @callback
    def _save(self) -> None:
        self.store.save(lambda: {"count": self.count, "items": self.items}, SAVE_AFTER)

    @callback
    def _on_registry(self, event: Event) -> None:
        action, eid, old = event.data.get("action"), event.data.get("entity_id"), event.data.get("old_entity_id")
        if action == "remove" and eid in self.items:
            del self.items[eid]
        elif action == "update" and old and old != eid and old in self.items:
            self.items[eid] = self.items.pop(old)
        else:
            return
        self._save()
        if self.told:
            self.told()

    @callback
    def put(self, key: str, row: dict[str, Any] | None, on: int | None) -> dict[str, Any]:
        """One kept, changed or (None) let go. {done: True, n}, {done: False, now: what is there instead} or {done: False, why}."""
        now = self.items.get(key)
        if (now or {}).get("n") != on and not (now is None and row is None):
            return {"done": False, "now": now}
        if row is None:
            if now is not None:
                del self.items[key]
                self._save()
            return {"done": True, "n": None}
        if not sound(row):
            return {"done": False, "why": "bad"}
        if (now is None and len(self.items) >= MAX_ITEMS) or sum(json_len(v) or 0 for k, v in self.items.items() if k != key) + (json_len(row) or 0) > MAX_ALL:
            return {"done": False, "why": "too_many"}
        self.count += 1
        self.items[key] = {**row, "n": self.count, "at": time.time()}
        self._save()
        return {"done": True, "n": self.count}
