"""What the engine deletes, it keeps (0.38.0).

A delete made by the engine (something a version doesn't have, deleted when the version is made active; something
added since a snapshot, deleted when the snapshot is put back; a piece deleted from the board) can happen with nobody
watching, so whatever is deleted is written down here first, whole: its config or settings, its registry entry's
settings, its last value and whether it was on. The gateway refuses a delete it wasn't handed such a copy for
(gateway.py), so this is the one way a delete is made.

A copy stays until a person throws it away or it is put back (made again from the copy). **Nothing is pruned by
itself:** when the store is full, the next delete is refused (`kept_full`), and says so.

One file, .storage/functions_board.kept, written to the disk before the delete it covers is made (a copy that
couldn't be written refuses the delete). Never in the diagnostics but as a count.

A record: {"id", "at", "by" (who or what asked), "cause" (why: version, snapshot, board, park), "label" (the function
it was a piece of, if any), "kind" (automation, script, scene, helper, entry, label, category), "key" (as a snapshot
keys it), "name", "item" (what a snapshot keeps for it), "entity" (its registry entry's settings, entity id and
identity), "state" (its last state and attributes), "on" (an automation: was it on)}.
"""

from __future__ import annotations

import logging
import time
from typing import Any
import uuid

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .gateway import Refused
from .storage import Kept, WriteFailed

_LOGGER = logging.getLogger(__name__)

MAX_KEPT = 500
MAX_KEPT_BYTES = 10_000_000
MAX_KEPT_ITEM_BYTES = 1_000_000
KINDS = ("automation", "script", "scene", "helper", "entry", "label", "category")
# what the list says of a copy (the copy itself is asked for by its id)
META = ("id", "at", "by", "cause", "label", "kind", "key", "name", "size", "entity_id")

def _size(record: dict[str, Any]) -> int:
    try:
        return len(json_bytes(record))
    except (TypeError, ValueError, RecursionError):
        return -1


class KeptItems:
    """Every copy kept, oldest first."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing read yet."""
        self.hass = hass
        self.store = Kept(hass, "kept", 1, atomic=True)
        self.items: list[dict[str, Any]] = []

    @staticmethod
    def _clean(raw: Any) -> list[dict[str, Any]]:
        out = []
        for rec in (raw.get("items") if isinstance(raw, dict) else None) or []:
            if isinstance(rec, dict) and isinstance(rec.get("id"), str) and rec.get("kind") in KINDS and isinstance(rec.get("item"), dict):
                size = rec.get("size")
                out.append(rec if isinstance(size, int) and not isinstance(size, bool) else {**rec, "size": 0})
        return out

    async def async_load(self) -> None:
        """Read what's kept."""
        self.items = list(await self.store.load(self._clean))

    def _total(self, items: list[dict[str, Any]] | None = None) -> int:
        return sum(int(r.get("size") or 0) for r in (self.items if items is None else items))

    def list(self, label: str | None = None) -> list[dict[str, Any]]:
        """What the list says of each copy (a function's, or all)."""
        # (rc16) part: made again, and not all of it: making it again does what is left
        return [{**{k: r.get(k) for k in META}, "part": bool(r.get("made"))} for r in self.items if label is None or r.get("label") == label]

    def get(self, kid: str) -> dict[str, Any] | None:
        """One copy, whole."""
        return next((r for r in self.items if r["id"] == kid), None)

    def room(self) -> dict[str, int]:
        """How much is kept and how much may be."""
        return {"count": len(self.items), "bytes": self._total(), "max_count": MAX_KEPT, "max_bytes": MAX_KEPT_BYTES}

    @staticmethod
    def _normal(record: dict[str, Any]) -> dict[str, Any]:
        """A copy as it is kept (what `add` writes, its size aside)."""
        return {
            "id": uuid.uuid4().hex,
            "at": int(time.time() * 1000),
            "by": str(record.get("by") or ""),
            "cause": str(record.get("cause") or ""),
            "label": record.get("label") if isinstance(record.get("label"), str) else None,
            "kind": record["kind"],
            "key": record["key"],
            "name": str(record.get("name") or record["key"]),
            "entity_id": record.get("entity_id") if isinstance(record.get("entity_id"), str) else None,
            "item": record["item"],
            "entity": record.get("entity") if isinstance(record.get("entity"), dict) else None,
            "state": record.get("state") if isinstance(record.get("state"), dict) else None,
            "on": record.get("on") if isinstance(record.get("on"), bool) else None,
            "holders": record.get("holders") if isinstance(record.get("holders"), list) else None,
            "names": record.get("names") if isinstance(record.get("names"), dict) else None,
            "holders_who": record.get("holders_who") if isinstance(record.get("holders_who"), dict) else None,
        }

    @classmethod
    def size_of(cls, record: dict[str, Any]) -> int:
        """(rc3, C05) How many bytes a copy of this would take, before it is made (-1: it can't be kept)."""
        return _size(cls._normal(record))

    async def add(self, record: dict[str, Any]) -> str:
        """Keep a copy, on the disk before this returns; its id. Refused when it can't be kept."""
        if record.get("kind") not in KINDS or not isinstance(record.get("item"), dict) or not isinstance(record.get("key"), str):
            raise Refused("not_kept", "What is deleted is kept whole: this copy isn't one")
        rec = self._normal(record)
        size = _size(rec)
        if size < 0 or size > MAX_KEPT_ITEM_BYTES:
            raise Refused("not_kept", "It is too big to keep a copy of, so it isn't deleted")
        rec["size"] = size
        async with self.store.lock:
            if len(self.items) >= MAX_KEPT or self._total() + size > MAX_KEPT_BYTES:
                raise Refused("kept_full", "No room to keep a copy of what would be deleted: throw some kept copies away first")
            items = [*self.items, rec]
            try:
                await self.store.save_now({"items": items})
            except WriteFailed as err:
                raise Refused("not_kept", f"The copy couldn't be written, so nothing is deleted: {err}") from err
            self.items = items
        return rec["id"]

    async def drop(self, kid: str) -> bool:
        """Let a copy go: thrown away by a person, put back, or the delete it covered wasn't made. False: no such
        copy; None-raising never: a write that fails leaves it kept (and says so)."""
        async with self.store.lock:
            if not any(r["id"] == kid for r in self.items):
                return False
            items = [r for r in self.items if r["id"] != kid]
            try:
                await self.store.save_now({"items": items})
            except WriteFailed as err:
                raise Refused("failed", f"What is kept couldn't be written: {err}") from err
            self.items = items
            return True

    async def note(self, kid: str, **fields: Any) -> bool:
        """(rc2, R06) Note on a copy what was done with it so far (`made`: the entity it was made again as, when its
        state couldn't be put back too), so the next try does only what is left. False: no such copy."""
        async with self.store.lock:
            if not any(r["id"] == kid for r in self.items):
                return False
            items = [{**r, **fields} if r["id"] == kid else r for r in self.items]
            try:
                await self.store.save_now({"items": items})
            except WriteFailed as err:
                raise Refused("failed", f"What is kept couldn't be written: {err}") from err
            self.items = items
            return True

    async def unmade(self, dom: str, key: str | None, entity_id: str) -> None:
        """(rc17) What was made from a copy, in part, is deleted: whatever is made under its id after is another's, and
        making the copy again begins anew. In memory at once, whether or not it can be written."""

        def its(r: dict[str, Any]) -> bool:
            made = r.get("made")
            return isinstance(made, dict) and ((r.get("item") or {}).get("dom") or r["kind"]) == dom and (str(made.get("unique_id")) == key if key is not None else made.get("entity_id") == entity_id)

        if not any(its(r) for r in self.items):
            return
        async with self.store.lock:
            self.items = [{**r, "made": None} if its(r) else r for r in self.items]
            try:
                await self.store.save_now({"items": self.items})
            except WriteFailed as err:
                _LOGGER.warning("Functions Board: what is kept couldn't be written: %s", err)

    def fits(self, sizes: list[int]) -> bool:
        """(rc2, R08; rc3, C05) Is there room for these copies, by their sizes (`size_of`): each one keepable, and all
        of them together in what's left?"""
        return (len(self.items) + len(sizes) <= MAX_KEPT and all(0 <= z <= MAX_KEPT_ITEM_BYTES for z in sizes)
                and self._total() + sum(sizes) <= MAX_KEPT_BYTES)

    def counts(self) -> dict[str, int]:
        """How many copies and how big, for diagnostics (no content)."""
        return {"count": len(self.items), "bytes": self._total()}
