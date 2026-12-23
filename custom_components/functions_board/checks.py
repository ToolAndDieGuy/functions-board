"""Saved sandbox checks per function, stored separately from board layouts.

Saved checks carry starting entity state snapshots, steps and expectations, which can grow
large for history-replay checks. Keeping them in their own store frees the 200 KB layout
budget and avoids re-serialising every check whenever boxes are moved on the whiteboard.
"""

from __future__ import annotations

import json
import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .const import DOMAIN, MAX_CHECKS_BYTES, MAX_CHECKS_FN_BYTES, MAX_CHECKS_PER_FN
from .storage import Kept, WriteFailed

STORAGE_KEY = f"{DOMAIN}.checks"
STORAGE_VERSION = 1

CHECK_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _check_ok(item: Any, strict: bool) -> bool:
    """One saved check is what a check is: an id, a name, its steps and what should come of them."""
    if not isinstance(item, dict):
        return False
    cid, name, steps, expect = item.get("id"), item.get("name"), item.get("steps"), item.get("expect")
    if not isinstance(cid, str) or not CHECK_ID.match(cid):
        return False
    if not isinstance(name, str) or not name or len(name) > 160:
        return False
    # (0.37.2, N27) a check is a scenario and what should come of it: none of either is no check (the board's own
    # cleaning drops one, so it was stored and never shown); each step and expectation names what it is
    if not isinstance(steps, list) or not isinstance(expect, list):
        return False
    return not strict or (
        bool(steps)
        and bool(expect)
        and all(isinstance(x, dict) and isinstance(x.get("op"), str) for x in steps)
        and all(isinstance(x, dict) and isinstance(x.get("k"), str) for x in expect)
    )


def clean_checks(raw: Any, strict: bool = False) -> list[dict[str, Any]] | None:
    """Validate a function's saved checks list, or return None if malformed.

    strict (0.37.2, N27): what is written now is held to what a check is (what was kept before is read as it was)."""
    if not isinstance(raw, list) or len(raw) > MAX_CHECKS_PER_FN:
        return None
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in raw:
        if not _check_ok(item, strict):
            return None
        # (0.37.1, N27) one check an id: two with one id are one row to the board and two to the list, so which
        # of them a later edit or delete reaches isn't said
        if item["id"] in seen:
            return None
        seen.add(item["id"])
        out.append(dict(item))
    return out


def _sort_out(raw: Any) -> tuple[list[dict[str, Any]], list[Any]]:
    """(0.37.1, a third review: 10, 21) A stored list, read one check at a time: (the good ones, each id once; what
    isn't a check). An id of the wrong kind (a list, an object) is a row that isn't a check, never the end of the
    integration's start (it was used as a set's key). Of two good ones under one id, the second gets the id with a
    number after it, so both stay to be seen."""
    if not isinstance(raw, list):
        return [], ([raw] if raw is not None else [])
    good: list[dict[str, Any]] = []
    bad: list[Any] = []
    seen: set[str] = set()
    for item in raw:
        if not _check_ok(item, False):
            bad.append(item)
            continue
        cid, n = item["id"], 2
        while cid in seen:
            cid = f"{item['id'][:60]}-{n}"
            n += 1
        seen.add(cid)
        good.append(dict(item) if cid == item["id"] else {**item, "id": cid})
    return good[:MAX_CHECKS_PER_FN], bad + good[MAX_CHECKS_PER_FN:]


def _body(check: Any) -> str:
    """A check as written, without its id: two the same are the same check."""
    return json.dumps({k: v for k, v in check.items() if k != "id"} if isinstance(check, dict) else check, sort_keys=True, default=str)


def _new_checks(have: list[dict[str, Any]], incoming: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """(0.37.1, a fourth review: 10) Of `incoming`, the checks not here yet: one the same as one here (under any id: a
    move that stopped and is made again gave it a number) is here already; another one under an id that is taken gets
    the id with a number after it."""
    known, ids, out = {_body(c) for c in have}, {c["id"] for c in have}, []
    for c in incoming:
        b = _body(c)
        if b in known:
            continue
        cid, n = c["id"], 2
        while cid in ids:
            cid = f"{c['id'][:60]}-{n}"
            n += 1
        ids.add(cid)
        known.add(b)
        out.append(c if cid == c["id"] else {**c, "id": cid})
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
        # (0.37.1, a third review: 21) rows that aren't checks, kept as they were for a diagnostics file to show, not used
        self.invalid: dict[str, list[Any]] = {}

    async def async_load(self) -> None:
        """Read the store, one check at a time: a row that isn't a check is kept aside, and its good neighbours stay."""
        raw = await self.store.read()
        out: dict[str, list[dict[str, Any]]] = {}
        bad: dict[str, list[Any]] = {}
        if isinstance(raw, dict) and isinstance(raw.get("functions"), dict):
            for label, checks in raw["functions"].items():
                if not isinstance(label, str) or not label:
                    continue
                good, odd = _sort_out(checks)
                if good:
                    out[label] = good
                if odd:
                    bad[label] = odd
        kept = raw.get("invalid") if isinstance(raw, dict) else None
        for label, rows in (kept if isinstance(kept, dict) else {}).items():
            if isinstance(label, str) and isinstance(rows, list):
                bad[label] = [*rows, *bad.get(label, [])]
        self.by_label = out
        self.invalid = bad
        revs = raw.get("revs") if isinstance(raw, dict) else None
        self.revs = {k: v for k, v in (revs if isinstance(revs, dict) else {}).items() if isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and v >= 0}

    def _data(self, by_label: dict[str, list[dict[str, Any]]] | None = None) -> dict[str, Any]:
        out: dict[str, Any] = {"functions": self.by_label if by_label is None else by_label, "revs": self.revs}
        if self.invalid:
            out["invalid"] = self.invalid
        return out

    def _save(self) -> None:
        self.store.save(self._data)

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

    def replace(self, by_label: dict[str, Any]) -> tuple[list[str], str | None]:
        """(rc13, an audit: M06) Every function's checks replaced at once (a snapshot put back): all of them, or none
        with why not. One at a time, two big lists trading places were for a moment too much together, and what came
        before the one refused was already changed. → (the functions changed, why not)"""
        want: dict[str, list[dict[str, Any]]] = {}
        for label, checks in by_label.items():
            cleaned = clean_checks(checks, False)
            if cleaned is None:
                return [], "invalid_format"
            try:
                if len(json_bytes(cleaned)) > MAX_CHECKS_FN_BYTES:
                    return [], "too_large"
            except (TypeError, ValueError, RecursionError):
                return [], "invalid_format"
            if cleaned:
                want[label] = cleaned
        if sum(len(json_bytes(v)) for v in want.values()) > MAX_CHECKS_BYTES:
            return [], "full"
        diff = sorted(label for label in {*self.by_label, *want} if self.by_label.get(label) != want.get(label))
        if diff:
            self.by_label = want
            self.revs = {**self.revs, **{label: self.rev(label) + 1 for label in diff}}
            self._save()
        return diff, None

    async def async_migrate_from_layouts(self, layouts: Any) -> bool:
        """Move any legacy layout.checks into this store and strip them from layouts.

        (0.37.1, a third review: 10) The checks are put here and written to the disk first; only then are they taken out
        of the layouts (the caller writes those). A list this store can't take (too big, the store full) stays where it
        is; checks under one id are each kept (the second under the id with a number after it); a row that isn't a
        check is kept aside. Stopped anywhere, every check is still in one place or the other, and moving them again
        finds them here. Before, the layout's copy went first, and one that was then refused was gone."""
        if not isinstance(layouts, dict):
            return False
        moved: list[str] = []
        changed: set[str] = set()
        async with self.store.lock:
            return await self._migrate(layouts, moved, changed)

    async def _migrate(self, layouts: dict[str, Any], moved: list[str], changed: set[str]) -> bool:
        revs0 = dict(self.revs)
        by_label = dict(self.by_label)
        invalid = {k: list(v) for k, v in self.invalid.items()}
        for label, layout in layouts.items():
            if not isinstance(label, str) or not label or not isinstance(layout, dict) or "checks" not in layout:
                continue
            good, odd = _sort_out(layout.get("checks"))
            # (0.37.1, a fourth review: 10) a function with checks here already (a backup put back, a move that stopped):
            # the layout's are compared with them, and the ones not here are added (they were all dropped, as if the
            # same). Too many or too big together: all left in the layout
            have = by_label.get(label, [])
            add = _new_checks(have, good)
            if add:
                merged = [*have, *add]
                try:
                    size = len(json_bytes(merged))
                except (TypeError, ValueError, RecursionError):
                    continue
                total = sum(len(json_bytes(v)) for k, v in by_label.items() if k != label)
                if len(merged) > MAX_CHECKS_PER_FN or size > MAX_CHECKS_FN_BYTES or total + size > MAX_CHECKS_BYTES:
                    continue
                by_label[label] = merged
                changed.add(label)
            if odd:
                seen = {_body(x) for x in invalid.get(label, [])}
                invalid[label] = [*invalid.get(label, []), *[x for x in odd if _body(x) not in seen]]
            moved.append(label)
        if not moved:
            return False
        revs = {**self.revs, **{label: self.rev(label) + 1 for label in changed}}
        data: dict[str, Any] = {"functions": by_label, "revs": revs}
        if invalid:
            data["invalid"] = invalid
        try:
            await self.store.save_now(data)
        except WriteFailed:
            return False
        # (0.37.1b5) a function's checks saved by a board while this was written (set() changes them at once, under no
        # lock): that save is newer than what was moved, so it stays, and the store is written again with it
        later = {label for label in {*self.revs, *revs0} if self.revs.get(label) != revs0.get(label)}
        for label in later:
            if label in self.by_label:
                by_label[label] = self.by_label[label]
            else:
                by_label.pop(label, None)
            revs[label] = self.revs.get(label, 0)
        self.by_label, self.revs, self.invalid = by_label, revs, invalid
        if later:
            self._save()
        # (rc13, an audit: M10) a function whose checks a board saved meanwhile: that list hasn't the layout's, so they stay
        # in the layout for the next time
        for label in moved:
            if label not in later:
                layouts[label].pop("checks", None)
        return True
