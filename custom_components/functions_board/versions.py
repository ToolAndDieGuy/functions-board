"""Saved versions of functions: snapshots a person names, and makes active.

This module keeps them. Since 0.38.0 the integration reads a function itself (reader.py) and makes a version active
itself (switching.py, through the write gateway), so a version can be saved and made active with no browser open; a
version from before (fmt 1, made by a board from what Home Assistant's own commands returned) stays readable for
good. A version (fmt 2) keeps everything the function is: its automations', scripts' and scenes' configs, which
automations are on, its helpers' settings (those set up through a form too), its settings' values, its pieces'
registry settings, who is in it, its layout, its saved checks and the devices its steps use.

With the versions, per function (`fn`): the id of its parking label (where what a version doesn't have is parked),
what to do with what a version doesn't have when nobody is asked (`extra`: park, leave or delete), how many
automatic saves it has had (`auto_n`: their numbers are never used twice), and what it was before the last switch
(`prev`: what Go back makes active).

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
import re
import time
import uuid
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .const import DOMAIN, EXTRA_CHOICES, EXTRA_PARK, MAX_AUTO_VERSIONS, MAX_VERSION_BYTES, MAX_VERSIONS, MAX_VERSIONS_BYTES, VERSION_DOMAINS
from .prints import ver_print
from .storage import Kept, WriteFailed

STORAGE_KEY = f"{DOMAIN}.versions"
STORAGE_VERSION = 1

# what a version says about itself; the snapshot is kept in its function's blob store
# (0.38.0) fmt: what its snapshot keeps (none: 1, a version from before); n and before: an automatic save's number
# and the version that was about to be made active
META = ("id", "name", "desc", "at", "by", "size", "auto", "print", "fmt", "n", "before")
# ... and, kept with it but not handed out: "p", the key its snapshot is under in that store (0.37.1)
KEPT = (*META, "p")


def meta(version: dict[str, Any]) -> dict[str, Any]:
    """A version without its snapshot, for the list."""
    return {k: version.get(k) for k in META}


def _row(version: dict[str, Any]) -> dict[str, Any]:
    """A version's row as the list keeps it. (0.37.1, a third review: 31) a size that isn't a whole number of bytes,
    as a list written by hand or damaged may have, counts as none (the totals add sizes up)."""
    out = {k: version.get(k) for k in META}
    if isinstance(out.get("size"), bool) or not isinstance(out.get("size"), int):
        out["size"] = 0
    if isinstance(version.get("p"), str) and version["p"]:
        out["p"] = version["p"]
    return out


def _pkey(version: dict[str, Any]) -> str:
    """Where a version's snapshot is in its function's store: its own key, or (one saved before 0.37.1) its id."""
    return version.get("p") or version["id"]


def name_key(name: Any) -> str:
    """A version's name as it is compared: capitals and the spaces round it aside."""
    return str(name or "").strip().casefold()


def like_id(name: Any) -> bool:
    """(rc9, R8-03) a name written as a version's id is (32 hex digits): never given, so an action given a deleted
    version's id refuses rather than finding a version named so."""
    return re.fullmatch(r"[0-9a-f]{32}", name_key(name)) is not None


MADE_LABEL = re.compile(r"(.*) \(([0-9a-f]{4,})\)", re.IGNORECASE)


def name_free(name: Any, vs: list[dict[str, Any]], vid: str | None = None) -> bool:
    """May a version (`vid`, or a new one) be named so? Not with a name another version of the function has, nor
    (rc8, R7-02) with what the Version select shows for one of two kept under one name from before rc5, "Winter (3a4b)":
    saved so, the option an automation chose moved to the new version."""
    key = name_key(name)
    if like_id(name):
        return False
    others = [x for x in vs if x["id"] != vid]
    if any(name_key(x.get("name")) == key for x in others):
        return False
    if (m := MADE_LABEL.fullmatch(str(name or "").strip())) is not None:
        alike = [x for x in vs if name_key(x.get("name")) == name_key(m.group(1))]
        if len(alike) > 1 and any(str(x["id"]).lower().startswith(m.group(2).lower()) for x in alike):
            return False
    return True


def snapshot_problem(snapshot: Any) -> str | None:
    """Validate that every item in a snapshot uses an allowlisted domain, or return why not."""
    if not isinstance(snapshot, dict):
        return "snapshot must be an object"
    try:
        json_bytes(snapshot)
    except (TypeError, ValueError, RecursionError):
        return "unserialisable snapshot"
    # (0.37.1, a third review: 31) each field on its own: no items (a version from before) still has its members checked
    members = snapshot.get("members")
    if members is not None and (not isinstance(members, list) or any(not isinstance(m, str) for m in members)):
        return "snapshot members must be a list of entity ids"
    items = snapshot.get("items")
    if items is None:
        return None
    if not isinstance(items, dict):
        return "snapshot items must be an object"
    for key, item in items.items():
        if not isinstance(key, str) or not isinstance(item, dict):
            return "bad snapshot item"
        dom = item.get("dom")
        # (0.38.0) a helper set up through a form is an entity of whatever kind it makes (a sensor, a switch, a light)
        if not isinstance(dom, str) or (dom not in VERSION_DOMAINS and item.get("kind") != "entry"):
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
    return None


def _fmt(snapshot: Any) -> int:
    fmt = snapshot.get("fmt") if isinstance(snapshot, dict) else None
    return fmt if isinstance(fmt, int) and not isinstance(fmt, bool) and fmt > 0 else 1


def _fn_clean(f: dict[str, Any]) -> dict[str, Any]:
    """A function's settings as kept: only what is known, each of its kind."""
    out: dict[str, Any] = {"extra": f.get("extra") if f.get("extra") in EXTRA_CHOICES else EXTRA_PARK}
    if isinstance(f.get("park"), str) and f["park"]:
        out["park"] = f["park"]
    if isinstance(f.get("auto_n"), int) and not isinstance(f.get("auto_n"), bool) and f["auto_n"] > 0:
        out["auto_n"] = f["auto_n"]
    if isinstance(f.get("prev"), str) and f["prev"]:
        out["prev"] = f["prev"]
    if isinstance(f.get("moves"), dict) and f["moves"]:
        out["moves"] = {str(k): v for k, v in f["moves"].items() if isinstance(v, dict)}
    return out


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
        # (0.38.0) label → what is kept for the function besides its versions (see the top of this file)
        self.fn: dict[str, dict[str, Any]] = {}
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
        functions = raw.get("functions") if isinstance(raw, dict) else None
        if isinstance(functions, dict):
            for label, vs in functions.items():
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
        fn: dict[str, dict[str, Any]] = {}
        for label, f in (raw.get("fn") if isinstance(raw, dict) and isinstance(raw.get("fn"), dict) else {}).items():
            if isinstance(label, str) and isinstance(f, dict):
                fn[label] = _fn_clean(f)
        self.fn = fn
        if migrated:
            # (0.37.1, a third review: 30) put beside what the function's file already holds, never over it: a list that
            # has both kinds of row (a backup put back over newer files, a repair that stopped) kept only the ones moved
            # in. On a clash the file's own stays: it is what the list already pointed at. Read again, it is the same.
            for label, snaps in migrated.items():
                raw_blobs = await self._blob_store(label).read()
                have = raw_blobs.get("snapshots") if isinstance(raw_blobs, dict) else None
                have = {k: v for k, v in have.items() if isinstance(k, str) and isinstance(v, dict)} if isinstance(have, dict) else {}
                merged = {**snaps, **have}
                self._blobs[label] = merged
                await self._blob_store(label).save_now({"snapshots": merged})
            await self.store.save_now(self._index())
        # (0.37.1, a third review: 05) a row still pointing at a snapshot under a key of its own (a save over that stopped
        # before it was settled) is settled now, so 0.37.0, which reads a version's snapshot under its id, reads it too
        for label, vs in list(self.by_label.items()):
            for v in vs:
                if v.get("p") and v["p"] != v["id"]:
                    await self.async_ensure_blobs(label)
                    await self._settle(label, v["id"])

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
            # (0.37.1, a fourth review: 05) one a save over left that the list still describes (its row has this save's
            # time, but no key of its own: an older integration rewrote the list before it was settled) is the
            # version's snapshot, put under its id, never let go as unused (the older snapshot under the id was let
            # go in its place, and the version opened with contents that weren't what its fingerprint says)
            for k in [k for k in snaps if k not in used]:
                vid, sep, at = k.rpartition("@")
                row = self._meta(label, vid) if sep else None
                if row is not None and not row.get("p") and str(row.get("at")) == at:
                    snaps[vid] = snaps[k]
            snaps = {k: v for k, v in snaps.items() if k in used}
            self._blobs[label] = snaps
            self._save_blobs(label)
        else:
            self._blobs[label] = snaps
        return snaps

    def _index(self, by_label: dict[str, list[dict[str, Any]]] | None = None, active: dict[str, dict[str, str]] | None = None) -> dict[str, Any]:
        """The list as it's written (as it is, or as a save in hand would leave it)."""
        return {"functions": self.by_label if by_label is None else by_label, "active": self.active if active is None else active, "fn": self.fn}

    def _save(self) -> None:
        self.store.save(self._index)

    async def _commit(
        self, label: str, snaps: dict[str, dict[str, Any]], by_label: dict[str, list[dict[str, Any]]], active: dict[str, dict[str, str]], drop: set[str]
    ) -> bool:
        """Write a function's snapshots (those there with the new one), then the list; only then is either taken as
        so here, and what `drop` names let go. False: one of them couldn't be written, and nothing has changed (a
        snapshot written with no list to point at it is let go the next time the file is read)."""
        # (0.37.2, a review: R2) the integration deleted with its data while this waited for the lock: nothing is
        # written (a function's file made now would be one the removal never saw)
        if self.store.closed:
            return False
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
        if self.store.closed:
            return
        self._blob_store(label).save(lambda lab=label: {"snapshots": self._blobs.get(lab, {})})

    def _total(self) -> int:
        return sum(v["size"] for vs in self.by_label.values() for v in vs if isinstance(v.get("size"), int) and not isinstance(v.get("size"), bool))

    def _meta(self, label: str, vid: str) -> dict[str, Any] | None:
        return next((v for v in self.by_label.get(label, []) if v["id"] == vid), None)

    def list(self, label: str) -> list[dict[str, Any]]:
        """A function's versions, without their snapshots."""
        return [meta(v) for v in self.by_label.get(label, [])]

    def store_names(self) -> list[str]:
        """(0.37.1b4) the names of every store versions keep (the index, and each function's snapshots), for removing them."""
        return ["versions", *(f"versions.{_blob_key(label)}" for label in self.by_label)]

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

    async def add(  # noqa: PLR0913
        self, label: str, name: str, desc: str, by: str, snapshot: dict[str, Any], auto: bool = False, print_: str = "", make_active: bool = False,
        before: str | None = None, keep: set[str] | None = None,
    ) -> tuple[dict[str, Any] | None, str | None]:
        """Keep a new version; it, or why it can't be kept. It is kept once this returns it (0.37.1: written, not
        about to be). make_active (0.37.1, a third review: 24): "made from this" goes in the same write of the list.
        keep (rc2, R09): versions an automatic save may not make room by letting go (the one a switch goes to)."""
        if snapshot_problem(snapshot):
            return None, "invalid_format"
        size = len(json_bytes(snapshot))
        if size > MAX_VERSION_BYTES:
            return None, "too_large"
        if not auto:
            name = str(name).strip()
            if not name:
                return None, "no_name"
        async with self.store.lock:
            have = await self.async_ensure_blobs(label)
            was = self.by_label.get(label, [])
            # (rc5, A2) a name a person gives is one of a kind in its function (capitals and the spaces round it
            # aside), looked at under the lock the list is written under: two saves asked at once can't both take
            # it. An automatic save's name carries its own number. Versions kept from before stay as they are.
            if not auto and not name_free(name, was):
                return None, "name_like_id" if like_id(name) else "name_taken"
            vs = list(was)
            # (rc20) two limits, neither taking the other's room: the versions a person saved, and the automatic saves.
            # An automatic save makes room among the automatic ones, the oldest first (decided on a copy: a version
            # that can't be kept takes nothing with it); a person's save is never refused for the automatic ones
            spare = keep or set()

            def oldest_auto() -> dict[str, Any] | None:
                return next((v for v in vs if v.get("auto") and v["id"] not in spare), None)

            if auto:
                while sum(1 for v in vs if v.get("auto")) >= MAX_AUTO_VERSIONS and (gone := oldest_auto()) is not None:
                    vs.remove(gone)
                if sum(1 for v in vs if v.get("auto")) >= MAX_AUTO_VERSIONS:
                    return None, "too_many"
            elif sum(1 for v in vs if not v.get("auto")) >= MAX_VERSIONS:
                return None, "too_many"

            def room() -> bool:
                kept_ids = {v["id"] for v in vs}
                return self._total() - sum(v.get("size", 0) for v in was if v["id"] not in kept_ids) + size <= MAX_VERSIONS_BYTES

            # ... and for space too: this function's oldest automatic saves give way before a save is refused as full
            while not room() and (gone := oldest_auto()) is not None:
                vs.remove(gone)
            kept = {v["id"] for v in vs}
            evicted = [v for v in was if v["id"] not in kept]
            if not room():
                return None, "full"
            vid = uuid.uuid4().hex
            # (0.37.1, a third review: 05) a new version's snapshot is under its own id, a key nothing else has, where
            # every version of the integration looks for it (a key of its own made 0.37.0 read nothing, and rewrite the
            # list without it)
            version = {"id": vid, "name": name, "desc": desc, "at": int(time.time() * 1000), "by": by, "size": size, "auto": auto, "print": print_, "fmt": _fmt(snapshot)}
            fn = self.fn
            # (rc2, R10) Go back's version let go with them: nothing to go back to
            if self.fn_of(label).get("prev") in {v["id"] for v in evicted}:
                fn = {**fn, label: _fn_clean({k: v for k, v in (fn.get(label) or {}).items() if k != "prev"})}
            if auto and before is not None:
                # (0.38.0) an automatic save before a switch: numbered, the number never used twice for the function
                n = int(self.fn_of(label).get("auto_n") or 0) + 1
                version.update(n=n, before=before, name=name.replace("{n}", str(n)))
                fn = {**fn, label: {**(fn.get(label) or {}), "auto_n": n}}
            vs.append(version)
            active = dict(self.active)
            if (active.get(label) or {}).get("id") in {v["id"] for v in evicted}:
                active.pop(label, None)
            if make_active:
                active[label] = {"id": vid, "print": print_}
            was_fn, self.fn = self.fn, fn
            if not await self._commit(label, {**have, vid: snapshot}, {**self.by_label, label: vs}, active, {_pkey(v) for v in evicted}):
                self.fn = was_fn
                return None, "write_failed"
            return {**meta(version), "snapshot": snapshot}, None

    async def overwrite(
        self, label: str, vid: str, by: str, snapshot: dict[str, Any], print_: str, desc: str | None = None, expect_at: int | None = None, active: bool = False
    ) -> tuple[dict[str, Any] | None, str | None]:
        """Save over a version on purpose: its snapshot replaced, its name kept. Its new snapshot goes under a key of its
        own, so the list never points at one while saying another's fingerprint (0.37.1, N25); once the list is on the
        disk it is settled back under the version's id (a third review: 05).

        (0.37.1, a third review: 23, 24) expect_at: the version as the person saw it (its `at`): saved over since by
        someone else, it is refused ("stale"), never written over theirs. desc and active go in the same write of the
        list, so the snapshot, its description and "the function is made from this" are one change, all or none."""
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
            if expect_at is not None and v.get("at") != expect_at:
                return None, "stale"
            # (rc20) saved over, an automatic save becomes a person's: only while there is room among those
            if v.get("auto") and sum(1 for x in self.by_label[label] if not x.get("auto")) >= MAX_VERSIONS:
                return None, "too_many"
            if self._total() - v.get("size", 0) + size > MAX_VERSIONS_BYTES:
                return None, "full"
            # (its time moves on with every save over, even two in one millisecond: what a later Save over is checked by)
            at = max(int(time.time() * 1000), int(v["at"]) + 1 if isinstance(v.get("at"), int) and not isinstance(v.get("at"), bool) else 0)
            # (0.37.1, a fourth review: 05) its key says which version and which save it is ("<id>@<at>"): found with no
            # row pointing at it (an older integration rewrote the list before it was settled), it is told apart from
            # one a later save left behind
            new = {**v, "print": print_, "size": size, "at": at, "by": by, "auto": False, "p": f"{vid}@{at}", "fmt": _fmt(snapshot)}
            if desc is not None:
                new["desc"] = desc
            vs = [new if x["id"] == vid else x for x in self.by_label[label]]
            act = {**self.active, label: {"id": vid, "print": print_}} if active else dict(self.active)
            # (the snapshot it replaces stays until the new one is settled under the version's id)
            was_by, was_act, was_blobs = self.by_label, self.active, dict(have)
            if not await self._commit(label, {**have, new["p"]: snapshot}, {**self.by_label, label: vs}, act, {_pkey(v)} - {vid}):
                return None, "write_failed"
            if await self._settle(label, vid):
                return {**meta(new), "snapshot": snapshot}, None
            # (0.37.1, a fourth review: 05) the copy under its id couldn't be written: 0.37.0 would read the version's
            # earlier snapshot under the new fingerprint. The list goes back to the version as it was (its snapshot
            # under its id is still that one), and the save is said not to be made
            try:
                await self.store.save_now(self._index(was_by, was_act))
            except WriteFailed:
                # neither could be written: the new one stands here, settled when the integration next starts, and
                # it is said that it isn't yet where an older version of the integration reads it
                return {**meta(new), "snapshot": snapshot, "pending": True}, None
            self.by_label, self.active = was_by, was_act
            self._blobs[label] = was_blobs
            self._save_blobs(label)
            return None, "write_failed"

    async def _settle(self, label: str, vid: str) -> bool:
        """(0.37.1, a third review: 05) A version whose snapshot is under a key of its own (a save over, just written)
        has it put back under its id, where every version of the integration looks: the snapshot first, beside the one
        the list points at, then the list without its own key, and only then is that key let go. Stopped at any step,
        the list points at a whole version, and 0.37.0 reads the one under the id. Not written now, it is settled
        when the integration next starts.

        True: the snapshot is under the version's id (all 0.37.0 needs), or there was nothing to settle. False: it
        couldn't be written there (a fourth review: 05)."""
        v = self._meta(label, vid)
        snaps = self._blobs.get(label) or {}
        p = v and v.get("p")
        if not v or not p or p == vid or p not in snaps:
            return True
        try:
            await self._blob_store(label).save_now({"snapshots": {**snaps, vid: snaps[p]}})
        except WriteFailed:
            return False
        self._blobs[label] = {**snaps, vid: snaps[p]}
        row = {k: x for k, x in v.items() if k != "p"}
        by_label = {**self.by_label, label: [row if x["id"] == vid else x for x in self.by_label[label]]}
        try:
            await self.store.save_now(self._index(by_label))
        except WriteFailed:
            # (the list still points at its own key, which holds the same: settled at the next start)
            return True
        self.by_label = by_label
        self._blobs[label] = {k: x for k, x in self._blobs[label].items() if k != p}
        self._save_blobs(label)
        return True

    async def stamp(self, label: str, who: Any) -> int:
        """(rc4, F6) Each of a function's versions that keeps no identities (saved before 0.38.0rc2) is given them:
        who(snapshot) → {entity id: {platform, id}} for what is there now. Its fingerprint, its time and everything
        else of it stay. How many got them."""
        async with self.store.lock:
            snaps = await self.async_ensure_blobs(label)
            n = 0
            for v in self.by_label.get(label, []):
                snap = snaps.get(_pkey(v))
                if isinstance(snap, dict) and "idents" not in snap:
                    snap["idents"] = who(snap)
                    snap["idents_at"] = int(time.time() * 1000)
                    n += 1
            if n:
                self._save_blobs(label)
            return n

    async def refill(self, label: str, inputs_of: Any) -> int:
        """(rc13) A function's versions from before a blueprint's automation was kept as its inputs: each is given
        them where they can be told, once. inputs_of(domain, unique id, config) → as
        Reader.with_inputs answers. What was filled
        in from other inputs than it has now can't be told: named in `filled`, kept as it was, and asked again the
        next time (its inputs put back as they were, it can). (rc14) Each piece by itself: one that isn't loaded
        is asked of again then (the snapshot isn't marked `inputs` until all are told), and the rest are kept as found. Its fingerprint follows, so a function that is as that version is still said to be. How many
        were changed."""
        async with self.store.lock:
            snaps = await self.async_ensure_blobs(label)
            new_snaps, rows, active, n = dict(snaps), [], self.active.get(label), 0
            for v in self.by_label.get(label, []):
                rows.append(v)
                snap = snaps.get(_pkey(v))
                if not isinstance(snap, dict) or ("inputs" in snap and not snap.get("filled")):
                    continue
                items, filled, unknown = dict(snap.get("items") or {}), [], False
                for k, it in items.items():
                    if not isinstance(it, dict) or it.get("yaml") or not it.get("id") or not isinstance(it.get("cfg"), dict) or "use_blueprint" in it["cfg"]:
                        continue
                    dom = it.get("dom") or k.split(".", 1)[0]
                    if dom not in ("automation", "script"):
                        continue
                    what, cfg = await inputs_of(dom, str(it["id"]), it["cfg"])
                    if what == "same":
                        items[k] = {**it, "cfg": cfg}
                    elif what == "filled":
                        filled.append(k)
                    unknown = unknown or what == "unknown"
                new = {**{f: x for f, x in snap.items() if f not in ("filled", "inputs")}, "items": items, **({} if unknown else {"inputs": 1}), **({"filled": filled} if filled else {})}
                if new == snap:
                    continue
                new_snaps[_pkey(v)] = new
                n += 1
                was, now = ({f: ver_print(s, f) for f in (1, 2)} for s in (snap, new))
                if v.get("print") == was[min(_fmt(snap), 2)]:
                    rows[-1] = {**v, "print": now[min(_fmt(snap), 2)]}
                if active and active.get("id") == v["id"] and (f := next((f for f in (1, 2) if active.get("print") == was[f]), None)):
                    active = {**active, "print": now[f]}
            if n:
                by_label = {**self.by_label, label: rows}
                acts = {**self.active, label: active} if active else self.active
                if not await self._commit(label, new_snaps, by_label, acts, set()):
                    return 0
            return n

    def auto_room(self, label: str, keep: set[str] | None = None) -> bool:
        """(rc3, C08) Would an automatic save find room among the function's versions (letting go of an automatic one
        not in `keep`), as `add` decides? Asked before a switch writes anything."""
        autos = [v for v in self.by_label.get(label, []) if v.get("auto")]
        return len(autos) < MAX_AUTO_VERSIONS or any(v["id"] not in (keep or set()) for v in autos)

    async def set_active(self, label: str, vid: str | None, print_: str = "", prev: str | None = None) -> bool | None:
        """Note which version the function was last made from (vid None: none); None when it couldn't be written.
        Under the list's lock (0.37.1): a save in hand writes the list it began with, and a note made beside it would be
        lost. prev (rc2, R10): Go back's version, written in the same write (one that isn't there is let go)."""
        async with self.store.lock:
            if vid is None:
                active = {k: v for k, v in self.active.items() if k != label}
            elif self._meta(label, vid) is None:
                return False
            else:
                active = {**self.active, label: {"id": vid, "print": print_}}
            was_fn = self.fn
            if prev is not None and prev != vid:
                cur = {k: v for k, v in (self.fn.get(label) or {}).items() if k != "prev"}
                if self._meta(label, prev) is not None:
                    cur["prev"] = prev
                self.fn = {**self.fn, label: _fn_clean(cur)}
            # (0.37.1, a third review: 24) on the disk before it is said: a restart a second later read the old one
            try:
                await self.store.save_now(self._index(None, active))
            except WriteFailed:
                self.fn = was_fn
                return None
            self.active = active
            return True

    async def edit(self, label: str, vid: str, name: str | None, desc: str | None) -> dict[str, Any] | str | None:
        """Rename or describe a version (index store only; blobs untouched); "write_failed" when it couldn't be written."""
        async with self.store.lock:
            v = self._meta(label, vid)
            if v is None:
                return None
            if name is not None:
                name = str(name).strip()
                if not name:
                    return "no_name"
                # (rc5, A2) renamed to a name another version of the function has: refused, as a save is
                if name_key(name) != name_key(v.get("name")) and not name_free(name, self.by_label.get(label, []), vid):
                    return "name_like_id" if like_id(name) else "name_taken"
            new = {**v, **({"name": name} if name is not None else {}), **({"desc": desc} if desc is not None else {})}
            by_label = {**self.by_label, label: [new if x["id"] == vid else x for x in self.by_label[label]]}
            # (0.37.1, a third review: 24) on the disk before it is said (it was written a second later: a restart read
            # the old name while the board showed the new one); not written, nothing changed
            try:
                await self.store.save_now(self._index(by_label))
            except WriteFailed:
                return "write_failed"
            self.by_label = by_label
            return meta(new)

    async def remove(self, label: str, vid: str | None = None) -> bool | None:
        """Delete one version, or all of a function's (vid None). None: it couldn't be written, and nothing is gone.
        The list first (0.37.1): a snapshot with no row is only room to give back, a row with no snapshot is a
        version that opens as nothing."""
        async with self.store.lock:
            vs = self.by_label.get(label)
            if not vs:
                if vid is None and label in self.fn:
                    # (rc13, an audit) a function with no versions left: what was kept for it besides goes with it too
                    was, self.fn = self.fn, {k: v for k, v in self.fn.items() if k != label}
                    try:
                        await self.store.save_now(self._index())
                    except WriteFailed:
                        self.fn = was
                        return None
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
            # (0.38.0) with a function's last version (its label is gone for good), what was kept for it besides
            was_fn = self.fn
            if vid is None:
                self.fn = {k: v for k, v in self.fn.items() if k != label}
            elif self.fn_of(label).get("prev") == vid:
                # (rc2, R10) Go back's version deleted: nothing to go back to
                self.fn = {**self.fn, label: _fn_clean({k: v for k, v in (self.fn.get(label) or {}).items() if k != "prev"})}
            try:
                await self.store.save_now(self._index(by_label, active))
            except WriteFailed:
                self.fn = was_fn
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

    # ---- what is kept for a function besides its versions (0.38.0)

    def fn_of(self, label: str) -> dict[str, Any]:
        """A function's own settings for versions: {park, extra, auto_n, prev, moves}, each with its default."""
        return _fn_clean(self.fn.get(label) or {})

    async def set_fn(self, label: str, **changes: Any) -> bool:
        """Change some of a function's settings (a value of None takes one off); False when it couldn't be written."""
        async with self.store.lock:
            cur = dict(self.fn.get(label) or {})
            for k, v in changes.items():
                if v is None:
                    cur.pop(k, None)
                else:
                    cur[k] = v
            fn = {**self.fn, label: _fn_clean(cur)} if cur else {k: v for k, v in self.fn.items() if k != label}
            was, self.fn = self.fn, fn
            try:
                await self.store.save_now(self._index())
            except WriteFailed:
                self.fn = was
                return False
            return True

    def parking(self) -> dict[str, str]:
        """Every function's parking label: {parking label id: the function's label}."""
        return {f["park"]: label for label, f in self.fn.items() if isinstance(f.get("park"), str) and f["park"]}

    def counts(self) -> dict[str, Any]:
        """How many versions there are and how big, for diagnostics (no content)."""
        return {"functions": len(self.by_label), "versions": sum(len(vs) for vs in self.by_label.values()), "bytes": self._total()}
