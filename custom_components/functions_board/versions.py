"""Saved versions of functions: snapshots a person names, and makes active.

A snapshot is made by the board from what Home Assistant's own APIs return (the configs of the function's
automations and scripts, its helpers' settings, which items are in it, its layout and the devices its steps
use). The integration only keeps them, in stores of their own: it never reads or writes a config itself.
Making one active is done by the board, through Home Assistant's own config APIs, in Full manager mode only.

Metadata and active pointers live in a small index store (.storage/functions_board.versions) while snapshot
payloads live in per-function blob stores (.storage/functions_board.versions.<hash>), loaded on demand.
Renaming a version or updating the active pointer rewrites only the lightweight index, never the blobs.

Saving (0.37.1): a version's row and its snapshot are two files, so a save is done in an order that leaves a version
whole whenever it stops. Each save writes its snapshot under a key of its own ("p" in the row; a row from before has
none and its snapshot is under the version's id), with the snapshots already there untouched; then the list, pointing
at it; and only then are the snapshots nothing points at any more let go. Stopped before the list is written, the
list on the disk still points at what it did (an overwritten version is still the old one, name, fingerprint and
contents together); stopped after, it points at the new one. Nothing is changed in memory until both are written, so
a save that failed leaves nothing for a later write to publish. One lock holds every change to the list.
"""

from __future__ import annotations

import hashlib
import time
import uuid
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .const import DOMAIN, MAX_VERSION_BYTES, MAX_VERSIONS, MAX_VERSIONS_BYTES, VERSION_DOMAINS
from .storage import Kept, WriteFailed

STORAGE_KEY = f"{DOMAIN}.versions"
STORAGE_VERSION = 1

# what a version says about itself; the snapshot is kept in its function's blob store
META = ("id", "name", "desc", "at", "by", "size", "auto", "print")
# ... and, kept with it but not handed out: "p", the key its snapshot is under in that store (0.37.1)
KEPT = (*META, "p")


def meta(version: dict[str, Any]) -> dict[str, Any]:
    """A version without its snapshot, for the list."""
    return {k: version.get(k) for k in META}


def _row(version: dict[str, Any]) -> dict[str, Any]:
    """A version's row as the list keeps it."""
    out = {k: version.get(k) for k in META}
    if isinstance(version.get("p"), str) and version["p"]:
        out["p"] = version["p"]
    return out


def _pkey(version: dict[str, Any]) -> str:
    """Where a version's snapshot is in its function's store: its own key, or (one saved before 0.37.1) its id."""
    return version.get("p") or version["id"]


def snapshot_problem(snapshot: Any) -> str | None:
    """Validate that every item in a snapshot uses an allowlisted domain, or return why not."""
    if not isinstance(snapshot, dict):
        return "snapshot must be an object"
    try:
        json_bytes(snapshot)
    except (TypeError, ValueError, RecursionError):
        return "unserialisable snapshot"
    items = snapshot.get("items")
    if items is None:
        return None
    if not isinstance(items, dict):
        return "snapshot items must be an object"
    for key, item in items.items():
        if not isinstance(key, str) or not isinstance(item, dict):
            return "bad snapshot item"
        dom = item.get("dom")
        if not isinstance(dom, str) or dom not in VERSION_DOMAINS:
            return f"unsupported domain: {dom}"
        if "." not in key or key.split(".", 1)[0] != dom:
            return f"mismatched domain for {key}"
        # (0.37.1, N26) each field what the board writes there, when it's there at all: a version from before may
        # lack any of them (no "on": it says nothing of which automations were on), but never has one of another kind
        if "cfg" in item and item["cfg"] is not None and not isinstance(item["cfg"], dict):
            return f"bad config for {key}"
        if "on" in item and not isinstance(item["on"], bool):
            return f"bad on/off for {key}"
        if "yaml" in item and not isinstance(item["yaml"], bool):
            return f"bad yaml mark for {key}"
        if "id" in item and item["id"] is not None and not isinstance(item["id"], str):
            return f"bad id for {key}"
        # (0.37.1, a review: N26) and a new one says what it holds: a config, or that it is set up in YAML (one with
        # neither was a member left out of a version, which Make active then took for gone)
        if item.get("cfg") is None and item.get("yaml") is not True:
            return f"no config for {key}"
    members = snapshot.get("members")
    if members is not None and (not isinstance(members, list) or any(not isinstance(m, str) for m in members)):
        return "snapshot members must be a list of entity ids"
    return None


def _blob_key(label: str) -> str:
    return hashlib.sha256(label.encode("utf-8")).hexdigest()[:16]


class Versions:
    """The versions of every function, by label: {label: [meta, …]}, newest last.

    Snapshot payloads are split into per-function blob stores and loaded on demand.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing loaded yet."""
        self.hass = hass
        # (0.36.9, S3) synced to the disk before they're moved into place, as snapshots are
        self.store = Kept(hass, "versions", STORAGE_VERSION, atomic=True)
        self.by_label: dict[str, list[dict[str, Any]]] = {}
        # label → {"id": version id, "print": the function's fingerprint when it was made from that version}
        self.active: dict[str, dict[str, str]] = {}
        self._blob_stores: dict[str, Kept] = {}
        self._blobs: dict[str, dict[str, dict[str, Any]]] = {}

    def _blob_store(self, label: str) -> Kept:
        if (st := self._blob_stores.get(label)) is None:
            st = Kept(self.hass, f"versions.{_blob_key(label)}", STORAGE_VERSION, atomic=True)
            self._blob_stores[label] = st
        return st

    async def async_load(self) -> None:
        """Read the index store; transparently migrate legacy inline snapshots into blob stores."""
        raw = await self.store.read()
        out: dict[str, list[dict[str, Any]]] = {}
        migrated: dict[str, dict[str, dict[str, Any]]] = {}
        if isinstance(raw, dict):
            for label, vs in (raw.get("functions") or {}).items():
                if isinstance(label, str) and isinstance(vs, list):
                    keep: list[dict[str, Any]] = []
                    for v in vs:
                        if not isinstance(v, dict) or not isinstance(v.get("id"), str):
                            continue
                        if isinstance(v.get("snapshot"), dict):
                            migrated.setdefault(label, {})[v["id"]] = v["snapshot"]
                        keep.append(_row(v))
                    if keep:
                        out[label] = keep
        self.by_label = out
        act: dict[str, dict[str, str]] = {}
        if isinstance(raw, dict) and isinstance(raw.get("active"), dict):
            for label, a in raw["active"].items():
                if isinstance(a, dict) and isinstance(a.get("id"), str) and isinstance(a.get("print"), str) and self._meta(label, a["id"]):
                    act[label] = {"id": a["id"], "print": a["print"]}
        self.active = act
        if migrated:
            for label, snaps in migrated.items():
                self._blobs[label] = snaps
                await self._blob_store(label).save_now({"snapshots": snaps})
            await self.store.save_now({"functions": self.by_label, "active": self.active})

    async def async_ensure_blobs(self, label: str) -> dict[str, dict[str, Any]]:
        """Load one function's snapshot blobs into cache if not already loaded."""
        if (snaps := self._blobs.get(label)) is not None:
            return snaps
        raw = await self._blob_store(label).read()
        # a call that asked at the same time got the same answer and may already have kept a version in what it made
        # of it (0.16.2: making another from the answer here replaced that, so one of two versions saved at once lost
        # its snapshot)
        if (snaps := self._blobs.get(label)) is not None:
            return snaps
        snaps = {}
        if isinstance(raw, dict) and isinstance(raw.get("snapshots"), dict):
            snaps = {k: v for k, v in raw["snapshots"].items() if isinstance(k, str) and isinstance(v, dict)}
        # (0.37.1) a snapshot no row points at is what a save left when it stopped before its list was written, or
        # before it could clear up: let go here, as the file is first read (a save in hand has read it already)
        used = {_pkey(v) for v in self.by_label.get(label, [])}
        if any(k not in used for k in snaps):
            snaps = {k: v for k, v in snaps.items() if k in used}
            self._blobs[label] = snaps
            self._save_blobs(label)
        else:
            self._blobs[label] = snaps
        return snaps

    def _index(self, by_label: dict[str, list[dict[str, Any]]] | None = None, active: dict[str, dict[str, str]] | None = None) -> dict[str, Any]:
        """The list as it's written (as it is, or as a save in hand would leave it)."""
        return {"functions": self.by_label if by_label is None else by_label, "active": self.active if active is None else active}

    def _save(self) -> None:
        self.store.save(self._index)

    async def _commit(
        self, label: str, snaps: dict[str, dict[str, Any]], by_label: dict[str, list[dict[str, Any]]], active: dict[str, dict[str, str]], drop: set[str]
    ) -> bool:
        """Write a function's snapshots (those there with the new one), then the list; only then is either taken as
        so here, and what `drop` names let go. False: one of them couldn't be written, and nothing has changed (a
        snapshot written with no list to point at it is let go the next time the file is read)."""
        try:
            await self._blob_store(label).save_now({"snapshots": snaps})
            await self.store.save_now(self._index(by_label, active))
        except WriteFailed:
            return False
        self.by_label, self.active = by_label, active
        self._blobs[label] = {k: v for k, v in snaps.items() if k not in drop}
        if drop:
            self._save_blobs(label)
        return True

    def _save_blobs(self, label: str) -> None:
        """A function's snapshots written shortly, as they are held then (after a version left: room given back).
        The file itself is only removed by `remove`, under the lock: removed from a task of its own it could take
        a version saved a moment later with it."""
        self._blob_store(label).save(lambda lab=label: {"snapshots": self._blobs.get(lab, {})})

    def _total(self) -> int:
        return sum(v.get("size", 0) for vs in self.by_label.values() for v in vs)

    def _meta(self, label: str, vid: str) -> dict[str, Any] | None:
        return next((v for v in self.by_label.get(label, []) if v["id"] == vid), None)

    def list(self, label: str) -> list[dict[str, Any]]:
        """A function's versions, without their snapshots."""
        return [meta(v) for v in self.by_label.get(label, [])]

    def labels(self) -> list[str]:
        """Every label with a saved version, whether or not the board lists it as a function (0.37.1, a third review: 15)."""
        return sorted(label for label, vs in self.by_label.items() if vs)

    def get(self, label: str, vid: str) -> dict[str, Any] | None:
        """One version with its snapshot if its blob store is cached."""
        m = self._meta(label, vid)
        if m is None:
            return None
        snap = (self._blobs.get(label) or {}).get(_pkey(m))
        return {**meta(m), "snapshot": snap} if snap is not None else meta(m)

    async def async_get(self, label: str, vid: str) -> dict[str, Any] | None:
        """One version with its snapshot, loading the function's blob store on demand."""
        m = self._meta(label, vid)
        if m is None:
            return None
        snaps = await self.async_ensure_blobs(label)
        if (snap := snaps.get(_pkey(m))) is None:
            return None
        return {**meta(m), "snapshot": snap}

    async def add(self, label: str, name: str, desc: str, by: str, snapshot: dict[str, Any], auto: bool = False, print_: str = "") -> tuple[dict[str, Any] | None, str | None]:
        """Keep a new version; it, or why it can't be kept. It is kept once this returns it (0.37.1: written, not
        about to be)."""
        if snapshot_problem(snapshot):
            return None, "invalid_format"
        size = len(json_bytes(snapshot))
        if size > MAX_VERSION_BYTES:
            return None, "too_large"
        async with self.store.lock:
            have = await self.async_ensure_blobs(label)
            was = self.by_label.get(label, [])
            vs = list(was)
            # versions saved by the board itself before a restore make room for themselves: the oldest of those go
            # first (decided on a copy: a version that can't be kept takes nothing with it)
            while auto and len(vs) >= MAX_VERSIONS and any(v.get("auto") for v in vs):
                vs.remove(next(v for v in vs if v.get("auto")))
            if len(vs) >= MAX_VERSIONS:
                return None, "too_many"
            kept = {v["id"] for v in vs}
            evicted = [v for v in was if v["id"] not in kept]
            if self._total() - sum(v.get("size", 0) for v in evicted) + size > MAX_VERSIONS_BYTES:
                return None, "full"
            vid = uuid.uuid4().hex
            version = {"id": vid, "name": name, "desc": desc, "at": int(time.time() * 1000), "by": by, "size": size, "auto": auto, "print": print_, "p": uuid.uuid4().hex}
            vs.append(version)
            active = dict(self.active)
            if (active.get(label) or {}).get("id") in {v["id"] for v in evicted}:
                active.pop(label, None)
            if not await self._commit(label, {**have, version["p"]: snapshot}, {**self.by_label, label: vs}, active, {_pkey(v) for v in evicted}):
                return None, "write_failed"
            return {**meta(version), "snapshot": snapshot}, None

    async def overwrite(self, label: str, vid: str, by: str, snapshot: dict[str, Any], print_: str) -> tuple[dict[str, Any] | None, str | None]:
        """Save over a version on purpose: its snapshot replaced, its name and description kept. Its new snapshot goes
        under a key of its own, so the list never points at one while saying another's fingerprint (0.37.1, N25)."""
        if snapshot_problem(snapshot):
            return None, "invalid_format"
        size = len(json_bytes(snapshot))
        if size > MAX_VERSION_BYTES:
            return None, "too_large"
        async with self.store.lock:
            have = await self.async_ensure_blobs(label)
            v = self._meta(label, vid)
            if v is None:
                return None, "not_found"
            if self._total() - v.get("size", 0) + size > MAX_VERSIONS_BYTES:
                return None, "full"
            new = {**v, "print": print_, "size": size, "at": int(time.time() * 1000), "by": by, "auto": False, "p": uuid.uuid4().hex}
            vs = [new if x["id"] == vid else x for x in self.by_label[label]]
            if not await self._commit(label, {**have, new["p"]: snapshot}, {**self.by_label, label: vs}, dict(self.active), {_pkey(v)}):
                return None, "write_failed"
            return {**meta(new), "snapshot": snapshot}, None

    async def set_active(self, label: str, vid: str | None, print_: str = "") -> bool:
        """Note which version the function was last made from (None: none). Under the list's lock (0.37.1): a save
        in hand writes the list it began with, and a note made beside it would be lost."""
        async with self.store.lock:
            if vid is None:
                self.active = {k: v for k, v in self.active.items() if k != label}
            elif self._meta(label, vid) is None:
                return False
            else:
                self.active = {**self.active, label: {"id": vid, "print": print_}}
            self._save()
            return True

    async def edit(self, label: str, vid: str, name: str | None, desc: str | None) -> dict[str, Any] | None:
        """Rename or describe a version (index store only; blobs untouched)."""
        async with self.store.lock:
            v = self._meta(label, vid)
            if v is None:
                return None
            new = {**v, **({"name": name} if name is not None else {}), **({"desc": desc} if desc is not None else {})}
            self.by_label = {**self.by_label, label: [new if x["id"] == vid else x for x in self.by_label[label]]}
            self._save()
            return meta(new)

    async def remove(self, label: str, vid: str | None = None) -> bool | None:
        """Delete one version, or all of a function's (vid None). None: it couldn't be written, and nothing is gone.
        The list first (0.37.1): a snapshot with no row is only room to give back, a row with no snapshot is a
        version that opens as nothing."""
        async with self.store.lock:
            vs = self.by_label.get(label)
            if not vs:
                return False
            await self.async_ensure_blobs(label)
            by_label, active = dict(self.by_label), dict(self.active)
            if vid is None:
                gone = list(vs)
                del by_label[label]
                active.pop(label, None)
            else:
                gone = [v for v in vs if v["id"] == vid]
                if not gone:
                    return False
                keep = [v for v in vs if v["id"] != vid]
                if keep:
                    by_label[label] = keep
                else:
                    del by_label[label]
                if (active.get(label) or {}).get("id") == vid:
                    active.pop(label, None)
            try:
                await self.store.save_now(self._index(by_label, active))
            except WriteFailed:
                return None
            self.by_label, self.active = by_label, active
            drop = {_pkey(v) for v in gone}
            left = {k: s for k, s in (self._blobs.get(label) or {}).items() if k not in drop}
            self._blobs[label] = left
            if left:
                self._save_blobs(label)
            else:
                await self._blob_store(label).remove()
            return True

    def counts(self) -> dict[str, Any]:
        """How many versions there are and how big, for diagnostics (no content)."""
        return {"functions": len(self.by_label), "versions": sum(len(vs) for vs in self.by_label.values()), "bytes": self._total()}
