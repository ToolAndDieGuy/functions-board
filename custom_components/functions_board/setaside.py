"""What people set aside across the home: a finding that is as it should be, kept so it isn't said again.

One list for every finding that is about the home rather than about one function (a function's own problems are dismissed
in its layout): a template that hasn't been true in a while, two automations that pull one thing two ways on purpose.
Each is a key, `<kind>|<entity>|<entity>…`, with how it was set aside. A kind that can find more than one thing of an entity
says which after a colon (`found:<mark>|<entity>`, 0.39.0b8: any row of Home health, dismissed), and what has no entity
(a blueprint, a dashboard) goes by a name shaped like one:

- `level`: "week" (ask again at a month), "month" (until its template is edited), "meant" (it is meant to be like this);
- `sig`: what it was said of (a mark of the template, of what the two automations do). The board shows it again once that is
  another: a word about how things are doesn't cover how they are changed to later;
- `note`: why, in the person's words, when they gave any;
- `at`: when.

Any of its entities removed, it goes; one renamed, it follows. What a later version set aside in a way this one doesn't know (a
kind, a level) is kept as it is and written back, so going back a version and forward again loses nothing (0.39.0b9: 0.39.0b7
dropped what b8 had dismissed). It is shared by every board. Kept in
`.storage/functions_board.setaside`. Until 0.38.2 the templates' were in `functions_board.tplwatch`; they are taken over once.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any

from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from .storage import Kept

ENT = r"[a-z0-9_]+\.[a-z0-9_]+"
# each kind: how many entities its key names, and the levels it may have
KINDS: dict[str, tuple[int, tuple[str, ...]]] = {
    "sensor": (1, ("week", "month")),
    "trigger": (1, ("week", "month")),
    "conflict": (3, ("meant",)),
    # an automation nothing gets through, one that stopped, one slower than its own usual (lib/early.js)
    "blocked": (1, ("meant",)),
    "stopped": (1, ("meant",)),
    "slower": (1, ("meant",)),
    "busier": (1, ("meant",)),
    # one with no rhythm that hasn't run in a long time (0.39.0: the list that was Quiet automations)
    "quiet": (1, ("meant",)),
    # one that Explore found no way to start, or no way past its conditions (0.39.0: ui/sandbox/explore.js)
    "nostart": (1, ("meant",)),
    # a row of Home health's own lists, dismissed there (0.39.0b8: lib/health.js foundKey): its mark is what was found
    "found": (1, ("meant",)),
}
MARKED = ("found",)
LEVELS = ("week", "month", "meant")
_KEY = re.compile(rf"^([a-z]+)(:[a-z0-9]{{1,16}})?((?:\|{ENT})+)\Z")
# ... and of one this version doesn't know: a kind, then what it names
_LATER = re.compile(r"^[a-z][a-z0-9_:-]{0,60}(?:\|[^|\s]{1,255}){1,12}\Z")
MAX_ITEMS = 2000
MAX_NOTE = 200
SAVE_AFTER = 5.0


def parts(key: Any) -> tuple[str, list[str]] | None:
    """A key's kind and entities, or None for one that isn't a key."""
    m = _KEY.match(key) if isinstance(key, str) else None
    if m is None or m[1] not in KINDS or bool(m[2]) != (m[1] in MARKED):
        return None
    ents = m[3][1:].split("|")
    return (m[1], ents) if len(ents) == KINDS[m[1]][0] else None


def clean(raw: Any, now: float) -> dict[str, dict[str, Any]]:
    """What's stored made sound: known kinds, levels and shapes only."""
    out: dict[str, dict[str, Any]] = {}
    for key, rec in list(raw.items())[:MAX_ITEMS] if isinstance(raw, dict) else []:
        p = parts(key)
        if p is None or not isinstance(rec, dict) or rec.get("level") not in KINDS[p[0]][1]:
            continue
        at = rec.get("at")
        one = {"level": rec["level"], "sig": str(rec.get("sig") or "")[:64], "at": float(at) if isinstance(at, int | float) and not isinstance(at, bool) and 0 < at <= now + 86400 else now}
        if isinstance(rec.get("note"), str) and rec["note"].strip():
            one["note"] = rec["note"].strip()[:MAX_NOTE]
        out[key] = one
    return out


def later(raw: Any) -> dict[str, dict[str, Any]]:
    """What's stored that this version has no word for: of a kind or a level it doesn't know, and of a sound shape and size."""
    out: dict[str, dict[str, Any]] = {}
    for key, rec in list(raw.items())[:MAX_ITEMS] if isinstance(raw, dict) else []:
        if not isinstance(key, str) or not _LATER.match(key) or not isinstance(rec, dict) or not isinstance(rec.get("level"), str):
            continue
        p = parts(key)
        if (p is None or rec["level"] not in KINDS[p[0]][1]) and len(json.dumps(rec, default=str)) <= 2000:
            out[key] = rec
    return out


class SetAside:
    """The one list of what was set aside across the home."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing read yet."""
        self.hass = hass
        self.store = Kept(hass, "setaside")
        self.items: dict[str, dict[str, Any]] = {}
        self.later: dict[str, dict[str, Any]] = {}
        self._unsub: CALLBACK_TYPE | None = None
        self._loaded = False
        self._new = True

    async def async_load(self) -> None:
        """Read what's kept (once)."""
        if self._loaded:
            return
        raw = await self.store.read()
        self._new = not isinstance(raw, dict)
        kept = raw.get("items") if isinstance(raw, dict) else None
        self.items, self.later = clean(kept, time.time()), later(kept)
        self._loaded = True

    @callback
    def take(self, old: Any) -> None:
        """What was kept of this elsewhere before there was one list: taken over the first time only (one brought back since
        isn't set aside again)."""
        if not self._new:
            return
        self._new = False
        if was := clean(old, time.time()):
            self.items = {**was, **self.items}
            self._save()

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
        self.store.save(lambda: {"items": {**self.later, **self.items}}, SAVE_AFTER)

    @callback
    def _on_registry(self, event: Event) -> None:
        action, eid, old = event.data.get("action"), event.data.get("entity_id"), event.data.get("old_entity_id")
        if action == "remove":
            self.gone(eid)
        elif action == "update" and old and old != eid:
            moved = False
            for held in (self.items, self.later):
                for key in [k for k in held if old in k.split("|")[1:]]:
                    rec, moved = held.pop(key), True
                    head, *ents = key.split("|")
                    held["|".join([head, *(eid if e == old else e for e in ents)])] = rec
            if moved:
                self._save()

    @callback
    def gone(self, eid: str | None) -> None:
        """An entity is gone: what was set aside of it goes (another made under its ID later starts fresh)."""
        went = False
        for held in (self.items, self.later):
            for key in [k for k in held if eid in k.split("|")[1:]]:
                del held[key]
                went = True
        if went:
            self._save()

    def of(self, *kinds: str) -> dict[str, dict[str, Any]]:
        """Those of these kinds (none given: all)."""
        return {k: v for k, v in self.items.items() if not kinds or k.split("|", 1)[0].split(":", 1)[0] in kinds}

    @callback
    def put(self, key: str, level: str | None, sig: str = "", note: str = "") -> str | None:
        """Set one aside, or bring one back (level None). Returns why not, or None."""
        p = parts(key)
        if p is None:
            return "bad_key"
        if level is None:
            if self.items.pop(key, None) is None:
                return None
        elif level not in KINDS[p[0]][1]:
            return "bad_level"
        elif key not in self.items and len(self.items) >= MAX_ITEMS:
            return "too_many"
        else:
            rec: dict[str, Any] = {"level": level, "sig": sig[:64], "at": time.time()}
            if note.strip():
                rec["note"] = note.strip()[:MAX_NOTE]
            self.items[key] = rec
        self._save()
        return None

    def answer(self) -> dict[str, Any]:
        """For the board: all of it, with the time here now (the board's clock may differ)."""
        return {"now": time.time(), "items": self.items}
