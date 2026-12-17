"""Saved sandbox checks per function, stored separately from board layouts.

Saved checks carry starting entity state snapshots, steps and expectations, which can grow
large for history-replay checks. Keeping them in their own store frees the 200 KB layout
budget and avoids re-serialising every check whenever boxes are moved on the whiteboard.
"""

from __future__ import annotations

import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .const import DOMAIN, MAX_CHECKS_BYTES, MAX_CHECKS_FN_BYTES, MAX_CHECKS_PER_FN
from .storage import Kept

STORAGE_KEY = f"{DOMAIN}.checks"
STORAGE_VERSION = 1

CHECK_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def clean_checks(raw: Any, strict: bool = False) -> list[dict[str, Any]] | None:
    """Validate a function's saved checks list, or return None if malformed.

    strict (0.37.2, N27): what is written now is held to what a check is (what was kept before is read as it was)."""
    if not isinstance(raw, list) or len(raw) > MAX_CHECKS_PER_FN:
        return None
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            return None
        cid = item.get("id")
        name = item.get("name")
        steps = item.get("steps")
        expect = item.get("expect")
        if not isinstance(cid, str) or not CHECK_ID.match(cid):
            return None
        if not isinstance(name, str) or not name or len(name) > 160:
            return None
        # (0.37.2, N27) a check is a scenario and what should come of it: none of either is no check (the board's own
        # cleaning drops one, so it was stored and never shown); each step and expectation names what it is
        if not isinstance(steps, list) or not isinstance(expect, list):
            return None
        if strict and (
            not steps
            or not expect
            or not all(isinstance(x, dict) and isinstance(x.get("op"), str) for x in steps)
            or not all(isinstance(x, dict) and isinstance(x.get("k"), str) for x in expect)
        ):
            return None
        # (0.37.1, N27) one check an id: two with one id are one row to the board and two to the list, so which
        # of them a later edit or delete reaches isn't said
        if cid in seen:
            return None
        seen.add(cid)
        out.append(dict(item))
    return out


def _dedupe(raw: Any) -> Any:
    """What's stored, read: of two checks kept under one id before 0.37.1, the first stays (the one the board showed)."""
    if not isinstance(raw, list):
        return raw
    seen: set[Any] = set()
    out = []
    for item in raw:
        cid = item.get("id") if isinstance(item, dict) else None
        if isinstance(cid, str) and cid in seen:
            continue
        seen.add(cid)
        out.append(item)
    return out


class Checks:
    """Saved sandbox checks per function label: {label: [check, ...]}.

    revs (0.37.1, N42): how many times each function's checks were saved, kept in the same file as the checks, so the
    two are read back together after a restart and a board writing from an older read is always told. A function's
    count stays when its last check goes: starting again at 0 would make an old board's count current again.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing loaded yet."""
        self.store = Kept(hass, "checks", STORAGE_VERSION)
        self.by_label: dict[str, list[dict[str, Any]]] = {}
        self.revs: dict[str, int] = {}

    async def async_load(self) -> None:
        """Read the store; anything malformed is dropped."""
        raw = await self.store.read()
        out: dict[str, list[dict[str, Any]]] = {}
        if isinstance(raw, dict) and isinstance(raw.get("functions"), dict):
            for label, checks in raw["functions"].items():
                if isinstance(label, str) and label and (cleaned := clean_checks(_dedupe(checks))) is not None and cleaned:
                    out[label] = cleaned
        self.by_label = out
        revs = raw.get("revs") if isinstance(raw, dict) else None
        self.revs = {k: v for k, v in (revs if isinstance(revs, dict) else {}).items() if isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and v >= 0}

    def _save(self) -> None:
        self.store.save(lambda: {"functions": self.by_label, "revs": self.revs})

    def rev(self, label: str) -> int:
        """How many times this function's checks have been saved."""
        return self.revs.get(label, 0)

    def _total(self) -> int:
        return sum(len(json_bytes(v)) for v in self.by_label.values())

    def get(self, label: str) -> list[dict[str, Any]]:
        """One function's saved checks."""
        return list(self.by_label.get(label, []))

    def set(self, label: str, checks: list[dict[str, Any]], strict: bool = True) -> str | None:
        """Replace one function's saved checks; returns error code or None."""
        cleaned = clean_checks(checks, strict)
        if cleaned is None:
            return "invalid_format"
        if not cleaned:
            self.by_label.pop(label, None)
            self.revs = {**self.revs, label: self.rev(label) + 1}
            self._save()
            return None
        try:
            size = len(json_bytes(cleaned))
        except (TypeError, ValueError, RecursionError):
            return "invalid_format"
        if size > MAX_CHECKS_FN_BYTES:
            return "too_large"
        old_size = len(json_bytes(self.by_label[label])) if label in self.by_label else 0
        if self._total() - old_size + size > MAX_CHECKS_BYTES:
            return "full"
        self.by_label[label] = cleaned
        self.revs = {**self.revs, label: self.rev(label) + 1}
        self._save()
        return None

    def migrate_from_layouts(self, layouts: Any) -> bool:
        """Move any legacy layout.checks into this store and strip them from layouts."""
        if not isinstance(layouts, dict):
            return False
        changed = False
        for label, layout in layouts.items():
            if not isinstance(label, str) or not label or not isinstance(layout, dict) or "checks" not in layout:
                continue
            raw = layout.pop("checks", None)
            changed = True
            if label not in self.by_label and isinstance(raw, list) and raw:
                cleaned = clean_checks(raw)
                if cleaned:
                    self.set(label, cleaned, strict=False)
        return changed
