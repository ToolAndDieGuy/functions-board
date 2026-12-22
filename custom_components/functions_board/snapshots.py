"""Snapshots of the whole home (0.22.0): what the board can change, kept before anything is changed.

A snapshot is the whole home as the integration's own reader reads it (reader.py's `home()`, 0.38.0): the automations,
scripts and scenes in Home Assistant's own storage, the helpers made in the UI, setup-flow helpers (config entries
whose integration is a helper) with their settings, the labels and categories, the registry settings of the entities,
devices and areas it covers, and the board's own data and saved checks. Until 0.38.0 a board read the configs through
Home Assistant's APIs and sent them in parts; now nothing of a snapshot comes from a browser. This module keeps
them, in the integration's own storage only; putting one back is the engine's (engine.py), through the write gateway.

Every item is kept once, by its content's hash, so ten snapshots of a home that changed a little cost about one. An
automatic snapshot that would be the same as the newest isn't kept again. A snapshot is never in the diagnostics.
"""

from __future__ import annotations

import hashlib
import json
import logging
import time
import uuid
from typing import Any

from homeassistant.core import HomeAssistant

from .const import (
    DEFAULT_SNAP_OPEN,
    DEFAULT_SNAP_WRITE,
    MAX_SNAP_BYTES,
    MAX_SNAP_KEEP,
    MAX_SNAP_NAMED,
    MAX_SNAPS_BYTES,
    MAX_SNAPS_NAMED_BYTES,
    MIN_SNAP_KEEP,
)
from .storage import Kept, WriteFailed

_LOGGER = logging.getLogger(__name__)

REASONS = ("open", "write", "named")
META = ("id", "at", "reason", "name", "desc", "by", "print", "count", "kinds", "cause", "checked")


def _canon(item: Any) -> bytes:
    """An item written one way whatever order its keys came in."""
    return json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str).encode("utf-8")


def _hash(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()[:24]


def _digest(items: dict[str, Any]) -> tuple[dict[str, bytes], dict[str, str], str]:
    """Each item written one way, its hash, and the snapshot's print (the hashes of everything in it)."""
    canon = {k: _canon(v) for k, v in items.items()}
    hmap = {k: _hash(c) for k, c in canon.items()}
    return canon, hmap, _hash("\n".join(f"{k}={h}" for k, h in sorted(hmap.items())).encode("utf-8"))


def _clean_keep(val: Any, default: int) -> int:
    if isinstance(val, bool) or not isinstance(val, int) or not (MIN_SNAP_KEEP <= val <= MAX_SNAP_KEEP):
        return default
    return val


def _last_stood(snap: dict[str, Any]) -> float:
    """When a snapshot last stood for the home as it was: taken then, or found the same since."""
    times = [t for t in (snap.get("at"), snap.get("checked")) if isinstance(t, int | float) and not isinstance(t, bool)]
    return max(times, default=0.0)


class Snapshots:
    """The snapshots kept: an index of what each holds, and every distinct item once."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing read yet."""
        self.hass = hass
        # (0.36.9, S3) synced to the disk before they're moved into place
        self.index = Kept(hass, "snapshots", atomic=True)
        self.blobs = Kept(hass, "snapshots.items", atomic=True)
        # (0.23.1) each kept item's size in bytes, by its hash: an item never changes under its hash, so it's measured
        # once rather than serialized again on every list, prune and space check
        self._sizes: dict[str, int] = {}
        self._repaired = False

    # ---- storage
    @staticmethod
    def _clean_policy(raw: Any) -> dict[str, int]:
        pol = raw if isinstance(raw, dict) else {}
        return {
            "keep_open": _clean_keep(pol.get("keep_open"), DEFAULT_SNAP_OPEN),
            "keep_write": _clean_keep(pol.get("keep_write"), DEFAULT_SNAP_WRITE),
        }

    @classmethod
    def _clean_index(cls, raw: Any) -> dict[str, Any]:
        snaps = []
        if isinstance(raw, dict) and isinstance(raw.get("snapshots"), list):
            snaps = [s for s in raw["snapshots"] if isinstance(s, dict) and isinstance(s.get("id"), str) and s.get("reason") in REASONS]
        return {"snapshots": snaps, "policy": cls._clean_policy(raw.get("policy") if isinstance(raw, dict) else None)}

    @staticmethod
    def _clean_blobs(raw: Any) -> dict[str, Any]:
        items = raw.get("items") if isinstance(raw, dict) else None
        maps = raw.get("maps") if isinstance(raw, dict) else None
        return {
            "items": {k: v for k, v in (items or {}).items() if isinstance(k, str)} if isinstance(items, dict) else {},
            "maps": {k: v for k, v in (maps or {}).items() if isinstance(k, str) and isinstance(v, dict)} if isinstance(maps, dict) else {},
        }

    def _size(self, blobs: dict[str, Any], h: str) -> int:
        n = self._sizes.get(h)
        if n is None:
            n = self._sizes[h] = len(_canon(blobs["items"][h]))
        return n

    async def _load(self) -> tuple[dict[str, Any], dict[str, Any]]:
        index, blobs = await self.index.load(self._clean_index), await self.blobs.load(self._clean_blobs)
        if not self._repaired:
            # (rc13, an audit: M10) every item measured in a worker, once: up to 80 MB was written out on the event loop
            # the first time anything asked how much room there is
            sizes = await self.hass.async_add_executor_job(lambda items: {h: len(_canon(v)) for h, v in items.items()}, dict(blobs["items"]))
            if not self._repaired:
                self._repaired = True
                self._sizes = {**sizes, **self._sizes}
                self._repair(index, blobs)
        return index, blobs

    def _repair(self, index: dict[str, Any], blobs: dict[str, Any]) -> None:
        """(0.36.2, D02) The two files agree: a snapshot whose items aren't all kept (Home Assistant stopped between
        writing the index and the items) can't be put back, so it isn't offered; items and maps no snapshot holds go."""
        broken = {
            s["id"] for s in index["snapshots"]
            if not isinstance(blobs["maps"].get(s["id"]), dict) or any(h not in blobs["items"] for h in blobs["maps"][s["id"]].values())
        }
        known = {s["id"] for s in index["snapshots"]}
        orphans = {sid for sid in blobs["maps"] if sid not in known}
        if not broken and not orphans:
            return
        if broken:
            _LOGGER.warning("Functions Board: %d snapshot(s) whose items weren't all kept were let go", len(broken))
        self._drop(index, blobs, broken | orphans)
        self.index.save()
        self.blobs.save()

    async def metas(self) -> list[dict[str, Any]]:
        """Every snapshot's description, oldest first."""
        index, _ = await self._load()
        return [{k: s.get(k) for k in META} for s in index["snapshots"]]

    def _blobs_bytes(self, blobs: dict[str, Any], sids: set[str]) -> int:
        used = {h for sid in sids for h in blobs["maps"].get(sid, {}).values()}
        return sum(self._size(blobs, h) for h in used if h in blobs["items"])

    def _usage(self, index: dict[str, Any], blobs: dict[str, Any]) -> dict[str, int]:
        all_ids = {s["id"] for s in index["snapshots"]}
        named_ids = {s["id"] for s in index["snapshots"] if s["reason"] == "named"}
        return {
            "total_bytes": self._blobs_bytes(blobs, all_ids),
            "named_bytes": self._blobs_bytes(blobs, named_ids),
            "max_bytes": MAX_SNAPS_BYTES,
            "max_named_bytes": MAX_SNAPS_NAMED_BYTES,
            "max_named": MAX_SNAP_NAMED,
            "named_count": len(named_ids),
        }

    async def settings(self) -> dict[str, Any]:
        """The retention policy and current space use."""
        index, blobs = await self._load()
        return {"policy": dict(index["policy"]), "usage": self._usage(index, blobs)}

    async def set_policy(self, keep_open: Any = None, keep_write: Any = None) -> tuple[dict[str, Any] | None, str | None]:
        """Update the retention policy (keep_open, keep_write in 1..100) and prune snapshots past it at once."""
        async with self.index.lock:
            index, blobs = await self._load()
            cur = index["policy"]
            ko = cur["keep_open"] if keep_open is None else keep_open
            kw = cur["keep_write"] if keep_write is None else keep_write
            if isinstance(ko, bool) or not isinstance(ko, int) or not (MIN_SNAP_KEEP <= ko <= MAX_SNAP_KEEP):
                return None, "bad_policy"
            if isinstance(kw, bool) or not isinstance(kw, int) or not (MIN_SNAP_KEEP <= kw <= MAX_SNAP_KEEP):
                return None, "bad_policy"
            index["policy"] = {"keep_open": ko, "keep_write": kw}
            drop = self._to_drop(index, blobs, new_sid=None)
            if not await self._let_go(index, blobs, drop):
                index["policy"] = cur
                return None, "not_written"
            return {"policy": dict(index["policy"]), "pruned": len(drop), "usage": self._usage(index, blobs)}, None

    async def delete(self, sid: str) -> bool | None:
        """Delete one snapshot (named or automatic) and any items nothing holds anymore. None: it couldn't be
        written, and the snapshot is still there."""
        async with self.index.lock:
            index, blobs = await self._load()
            if not any(s["id"] == sid for s in index["snapshots"]):
                return False
            return True if await self._let_go(index, blobs, {sid}) else None

    async def get(self, sid: str) -> dict[str, Any] | None:
        """One snapshot: its description and every item in it."""
        index, blobs = await self._load()
        meta = next((s for s in index["snapshots"] if s["id"] == sid), None)
        if meta is None:
            return None
        hmap = blobs["maps"].get(sid, {})
        return {"snapshot": {k: meta.get(k) for k in META}, "items": {k: blobs["items"].get(h) for k, h in hmap.items() if h in blobs["items"]}}

    # ---- keeping one
    async def take(self, by: str, reason: str, name: str, desc: str, cause: str, items: dict[str, Any]) -> tuple[dict[str, Any] | None, bool, str | None]:
        """A snapshot of `items` (the whole home as the integration's reader read it, reader.py's `home()`; until
        0.38.0 a board read the configs and sent them in parts): (meta, stored, why not).
        cause: for one taken before a write, the kind of write (automation.save, label.create …)."""
        if reason not in REASONS:
            return None, False, "bad_reason"
        items = dict(items)
        # (0.37.1b3) written out and hashed in a worker: a whole home's configuration (up to 40 MB) held Home
        # Assistant's event loop for as long as it took
        canon, hmap, print_ = await self.hass.async_add_executor_job(_digest, items)
        if sum(len(c) for c in canon.values()) > MAX_SNAP_BYTES:
            return None, False, "too_large"
        kinds: dict[str, int] = {}
        for k in hmap:
            kind = k.split(":", 1)[0]
            if kind != "named":  # (rc4: who the configs' entities are, kept beside the items: not one of them)
                kinds[kind] = kinds.get(kind, 0) + 1
        async with self.index.lock:
            index, blobs = await self._load()
            snaps = index["snapshots"]
            # (0.23.0) dedupe per automatic category: an On opening snapshot the same as the newest On opening isn't kept
            # (rc4, F4) nor one the same as any kept in its category: a home switched between two versions by an
            # automation is the same two homes over and over, and each "before a change" snapshot of them pushed out
            # one taken before a person's own edit
            last_same = next((s for s in reversed(snaps) if s["reason"] == reason and s.get("print") == print_), None)
            if reason != "named" and last_same and last_same.get("print") == print_:
                # (0.24.0) not kept again, but marked as looked at, so the dialog shows the home was checked and unchanged
                last_same["checked"] = time.time()
                self.index.save()
                return {k: last_same.get(k) for k in META}, False, None
            if reason == "named" and sum(1 for s in snaps if s["reason"] == "named") >= MAX_SNAP_NAMED:
                return None, False, "too_many"
            sid = uuid.uuid4().hex[:12]
            new = {h: canon[k] for k, h in hmap.items() if h not in blobs["items"]}
            blobs["items"].update(await self.hass.async_add_executor_job(lambda: {h: json.loads(c) for h, c in new.items()}))
            self._sizes.update({h: len(c) for h, c in new.items()})
            blobs["maps"][sid] = hmap
            meta = {"id": sid, "at": time.time(), "reason": reason, "name": name, "desc": desc, "by": by, "print": print_, "count": sum(kinds.values()), "kinds": kinds, "cause": cause}
            # (0.37.1, a third review: 22) worked out on a copy of the list, which is what's there only once it is on the
            # disk: a reader asking meanwhile (the Snapshots page, another board) never sees one that may not be kept
            was = list(snaps)
            staged = {**index, "snapshots": [*was, meta]}
            # (0.23.0) named snapshots may take at most MAX_SNAPS_NAMED_BYTES (every item any named snapshot holds,
            # shared items included), so automatic snapshots always keep room
            if reason == "named" and self._blobs_bytes(blobs, {s["id"] for s in staged["snapshots"] if s["reason"] == "named"}) > MAX_SNAPS_NAMED_BYTES:
                self._drop(staged, blobs, {sid})
                return None, False, "named_full"
            drop = self._to_drop(staged, blobs, new_sid=sid)
            if sid in drop:
                # (0.22.2) the new one doesn't fit: only it goes; the snapshots kept stay as they were
                self._drop(staged, blobs, {sid})
                return None, False, "full"
            # (0.36.2, D02) on disk before it's said to be kept: the items first, then the index that names them, so a
            # stop between the two leaves items no snapshot names (let go on the next start), never a snapshot without
            # its items; the write it stands for waits for this
            # (0.36.9, S3) a write that failed (the disk full or read-only) isn't a snapshot kept: it's let go and said, so
            # the write it was to stand for doesn't happen (a stop between the two is _repair's, as before)
            # (0.37.1, N24) and the snapshots it pushes out go only once it is kept: its items are written beside
            # every kept one's, then the index without the ones pushed out, and only then are their items let go.
            # Before, they were let go first: a write that then failed had already taken them (with "keep the last 1",
            # the only one there was), and the new one wasn't kept either.
            kept = [s for s in staged["snapshots"] if s["id"] not in drop]
            try:
                await self.blobs.save_now(blobs)
                await self.index.save_now({**index, "snapshots": kept})
            except WriteFailed as err:
                _LOGGER.warning("Functions Board: a snapshot couldn't be kept: %s", err)
                self._drop(staged, blobs, {sid})
                # (its items, if they reached the disk, are room to give back; nothing kept depends on this write)
                self.blobs.save()
                return None, False, "write_failed"
            index["snapshots"] = kept
            if drop:
                self._drop(index, blobs, drop)
                self.blobs.save()
            return {k: meta.get(k) for k in META}, True, None

    async def _let_go(self, index: dict[str, Any], blobs: dict[str, Any], drop: set[str]) -> bool:
        """Snapshots let go on purpose (a delete, a smaller "keep the last"): the index without them first, written
        now; their items only once that is on the disk. False: it couldn't be written, and they are all still there."""
        was = index["snapshots"]
        index["snapshots"] = [s for s in was if s["id"] not in drop]
        try:
            await self.index.save_now(index)
        except WriteFailed as err:
            _LOGGER.warning("Functions Board: snapshots couldn't be let go: %s", err)
            index["snapshots"] = was
            return False
        self._drop(index, blobs, drop)
        self.blobs.save()
        return True

    def _to_drop(self, index: dict[str, Any], blobs: dict[str, Any], *, new_sid: str | None = None) -> set[str]:
        """What to let go (nothing is changed here): automatic snapshots past each category's count limit, then while
        every kept item takes more than MAX_SNAPS_BYTES, oldest On opening before oldest Before a change (never below
        one of each; named snapshots are never pruned); the newest snapshot itself if it still doesn't fit."""
        snaps = index["snapshots"]
        pol = index["policy"]
        # (rc20) oldest first by when each last stood for the home: when it was taken, or when one that would have
        # been the same was last asked for (`checked`). By its place in the list, a snapshot handed out a moment ago
        # as "how things were before this change" was the first one let go when it happened to be an old one (a home
        # switched back to how it was before)
        opens = sorted((s for s in snaps if s["reason"] == "open"), key=_last_stood)
        writes = sorted((s for s in snaps if s["reason"] == "write"), key=_last_stood)
        drop = {s["id"] for s in opens[: max(0, len(opens) - pol["keep_open"])]}
        drop |= {s["id"] for s in writes[: max(0, len(writes) - pol["keep_write"])]}

        def kept_bytes(skip: set[str]) -> int:
            used = {h for sid, m in blobs["maps"].items() if sid not in skip for h in m.values()}
            return sum(self._size(blobs, h) for h in used if h in blobs["items"])

        rest_open = [s for s in opens if s["id"] not in drop]
        rest_write = [s for s in writes if s["id"] not in drop]
        while len(rest_open) > 1 and kept_bytes(drop) > MAX_SNAPS_BYTES:
            drop.add(rest_open.pop(0)["id"])
        while len(rest_write) > 1 and kept_bytes(drop) > MAX_SNAPS_BYTES:
            drop.add(rest_write.pop(0)["id"])
        if new_sid is not None and kept_bytes(drop) > MAX_SNAPS_BYTES and new_sid not in drop:
            drop.add(new_sid)  # the new one doesn't fit: it isn't kept
        return drop

    def _drop(self, index: dict[str, Any], blobs: dict[str, Any], drop: set[str]) -> None:
        """Let the snapshots in drop go, then the items no snapshot holds."""
        index["snapshots"] = [s for s in index["snapshots"] if s["id"] not in drop]
        for sid in drop:
            blobs["maps"].pop(sid, None)
        used = {h for m in blobs["maps"].values() for h in m.values()}
        for h in [h for h in blobs["items"] if h not in used]:
            del blobs["items"][h]
            self._sizes.pop(h, None)
