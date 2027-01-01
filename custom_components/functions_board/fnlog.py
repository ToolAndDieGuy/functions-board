"""What was changed about a function, and what its checks said, kept in one list with the time of each (0.39.0).

Home Assistant's logbook and traces say what ran and what changed; nothing said when the automations themselves were edited, so
"it stopped working on Tuesday" had no Tuesday to look at. This keeps, for each function, newest last:

- an edit (its fingerprint became another without a version being made active), with each piece that was changed as it was before
  and after, so the difference can be shown and the one before put back;
- a version made active, saved or deleted, a pause, a resume, a switch that failed, an on and off put right after a start
  (`changes.py` says those);
- how its saved checks came out, when a board ran them and the answer was another than the last one kept, or the first since a
  change. (Only a board runs checks: they are played in its sandbox.)

It keeps to itself: `.storage/functions_board.log` for the list, `.storage/functions_board.log.<hash>` for each function's pieces
before and after. Nothing older than `days` is kept (90 unless the person says otherwise; 0 keeps nothing), nor more than MAX_ROWS
a function. A piece too large isn't kept, only that it changed.
"""

from __future__ import annotations

import hashlib
import time
from typing import Any
from uuid import uuid4

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import label_registry as lr
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from . import changes
from .prints import canon
from .storage import Kept

DAYS = (0, 30, 90, 365)
DEFAULT_DAYS = 90
MAX_ROWS = 300
# one piece as text, before or after
MAX_PIECE = 60000
SAVE_AFTER = 5.0
# an edit looked at this long after a version was made active is part of that
SAME_SWITCH = 900.0
# ... and an edit is seen this long after it was made, at most
SEEN_AFTER = 60.0
CHECKS = "checks"
# (0.39.0b9) functions merged into this one (merging.py): `version` has their names, `count` how many pieces came; code: undone
# (taken back), or stopped (part of it, with why)
MERGED = "merged"
_TEXT = ("by", "version", "why", "code")


def _clean_row(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict) or not isinstance(raw.get("id"), str) or raw.get("kind") not in (*changes.KINDS, CHECKS, MERGED):
        return None
    at = raw.get("at")
    if not isinstance(at, int | float) or isinstance(at, bool) or at <= 0:
        return None
    out: dict[str, Any] = {"id": raw["id"][:32], "at": float(at), "kind": raw["kind"]}
    out.update({k: str(raw[k])[:300] for k in _TEXT if raw.get(k)})
    if isinstance(raw.get("count"), int) and not isinstance(raw["count"], bool):
        out["count"] = raw["count"]
    if raw.get("onoff"):
        out["onoff"] = True
    if isinstance(raw.get("items"), list):
        out["items"] = [str(x)[:255] for x in raw["items"] if isinstance(x, str)][:200]
    if raw["kind"] == CHECKS:
        for k in ("ok", "failed", "unsure"):
            out[k] = [{"id": str(x.get("id"))[:64], "name": str(x.get("name") or "")[:160], **({"why": str(x["why"])[:400]} if x.get("why") else {})}
                      for x in (raw.get(k) if isinstance(raw.get(k), list) else []) if isinstance(x, dict)][:50]
    return out


def differ(before: dict[str, Any], after: dict[str, Any]) -> dict[str, list[Any]]:
    """The pieces that aren't the same in two readings of a function: { entity: [before, after] }, None for not there."""
    out: dict[str, list[Any]] = {}
    for k in sorted({*before, *after}):
        a, b = before.get(k), after.get(k)
        if a is not None and b is not None and canon(_acts(a)) == canon(_acts(b)):
            continue
        out[k] = [a, b]
    return out


def _acts(item: Any) -> Any:
    """A piece without what isn't its doing: a setting's value now, whether it is on (a pause turns it off)."""
    return {k: v for k, v in item.items() if k not in ("value", "on")} if isinstance(item, dict) else item


def _config(item: Any) -> dict[str, Any] | None:
    return item["cfg"] if isinstance(item, dict) and isinstance(item.get("cfg"), dict) else None


class FunctionLog:
    """The list, and what was changed."""

    def __init__(self, hass: HomeAssistant, tell: Any) -> None:
        """tell: (label) → every board is told that a function's list has something new."""
        self.hass = hass
        self._tell = tell
        self.store = Kept(hass, "log")
        self.rows: dict[str, list[dict[str, Any]]] = {}
        self.days = DEFAULT_DAYS
        self._blobs: dict[str, Kept] = {}
        self._held: dict[str, dict[str, Any]] = {}
        self._unsub: CALLBACK_TYPE | None = None
        # the functions looked at since Home Assistant started
        self._looked: set[str] = set()

    async def async_load(self) -> None:
        """Read the list."""
        raw = await self.store.read()
        raw = raw if isinstance(raw, dict) else {}
        self.days = raw["days"] if raw.get("days") in DAYS and not isinstance(raw.get("days"), bool) else DEFAULT_DAYS
        fns = raw.get("functions") if isinstance(raw.get("functions"), dict) else {}
        self.rows = {lab: [r for r in map(_clean_row, rows) if r is not None] for lab, rows in fns.items() if isinstance(lab, str) and isinstance(rows, list)}

    @callback
    def start(self) -> None:
        """Hear what is said of the functions."""
        if self._unsub is None:
            self._unsub = async_dispatcher_connect(self.hass, changes.SIGNAL_CHANGE, self._said)

    @callback
    def stop(self) -> None:
        """Stop hearing; what's kept stays."""
        if self._unsub:
            self._unsub()
            self._unsub = None

    # ---------- what is kept

    def _blob(self, label: str) -> Kept:
        if label not in self._blobs:
            self._blobs[label] = Kept(self.hass, f"log.{hashlib.sha256(label.encode()).hexdigest()[:16]}")
        return self._blobs[label]

    async def _hold(self, label: str) -> dict[str, Any]:
        """A function's pieces as last read, and those of each change: { last: { entity: piece } | None, changes: { id: … }, since }."""
        if label not in self._held:
            raw = await self._blob(label).read()
            raw = raw if isinstance(raw, dict) and raw.get("label") == label else {}
            self._held.setdefault(label, {
                "last": raw["last"] if isinstance(raw.get("last"), dict) else None,
                "changes": {k: v for k, v in raw["changes"].items() if isinstance(k, str) and isinstance(v, dict)} if isinstance(raw.get("changes"), dict) else {},
                # (0.39.0b16) from when on every change of it was seen
                "since": raw["since"] if isinstance(raw.get("since"), int | float) else time.time(),
            })
            if raw and "since" not in raw:
                self._save_blob(label)
        return self._held[label]

    @callback
    def _save(self) -> None:
        self.store.save(lambda: {"days": self.days, "functions": {k: v for k, v in self.rows.items() if v}}, SAVE_AFTER)

    @callback
    def _save_blob(self, label: str) -> None:
        held = self._held[label]
        self._blob(label).save(lambda: {"label": label, **held}, SAVE_AFTER)

    @callback
    def _trim(self, label: str) -> None:
        """Nothing older than it is to be kept, nor more."""
        rows, since = self.rows.get(label, []), time.time() - self.days * 86400
        keep = [r for r in rows if r["at"] >= since][-MAX_ROWS:] if self.days else []
        if len(keep) == len(rows):
            return
        self.rows[label] = keep
        if (held := self._held.get(label)) is not None:
            ids = {r["id"] for r in keep}
            held["changes"] = {k: v for k, v in held["changes"].items() if k in ids}
            self._save_blob(label)

    @callback
    def _add(self, label: str, kind: str, **more: Any) -> dict[str, Any] | None:
        if not self.days:
            return None
        row = _clean_row({"id": uuid4().hex[:12], "at": time.time(), "kind": kind, **more})
        if row is None:
            return None
        self.rows.setdefault(label, []).append(row)
        self._trim(label)
        self._save()
        self._tell(label)
        return row

    # ---------- what happens

    @callback
    def _said(self, d: dict[str, Any]) -> None:
        # (an edit is told by the look that found it, with what was changed)
        if d["kind"] == changes.EDITED:
            return
        # (0.39.0b5) a switch that rewrote what another function has too: which pieces, and whose they are as well
        also = d.get("also_changed") if d["kind"] == changes.MADE_ACTIVE else None
        self._add(d["label"], d["kind"], by=d.get("by"), version=d.get("version"), why=d.get("why") or ("; ".join([", ".join(also), ", ".join(d.get("also_in") or [])]) if also else None),
                  code=d.get("code") or ("shared" if also else None), count=d.get("count"), onoff=d.get("onoff_only"))

    async def look(self, label: str, items: dict[str, Any], edited: bool) -> None:
        """A function read again (entities.py): its pieces as they are. edited: it isn't what it was, and no switch made it so."""
        if not self.days:
            return
        held = await self._hold(label)
        before, first = held["last"], label not in self._looked
        self._looked.add(label)
        now = {k: v for k, v in items.items() if isinstance(v, dict)}
        if before is None:
            held["last"], held["since"] = now, time.time()
            if edited:
                self._add(label, changes.EDITED)
            self._save_blob(label)
            return
        diff = differ(before, now)
        if not diff and not edited:
            return
        held["last"] = now
        kept = {k: ab if all(len(canon(x)) <= MAX_PIECE for x in ab) else None for k, ab in diff.items()}
        if edited:
            # (0.39.0b5) by a version made active in another function, when that is why: its name and the version's
            cause = changes.cause_of(self.hass, label)
            row = self._add(label, changes.EDITED, items=list(diff), code=changes.BY_SWITCH if cause else None, why=cause["function"] if cause else None, version=cause["version"] if cause else None)
        else:
            # what a switch changed is told with the switch
            row = next((r for r in reversed(self.rows.get(label, [])) if r["kind"] in (changes.MADE_ACTIVE, changes.FAILED, MERGED) and time.time() - r["at"] < SAME_SWITCH), None)
            if row is not None:
                row["items"] = list(diff)
                self._save()
            elif first and diff:
                # (changed while Home Assistant was off, or before the integration was set up again: when, isn't known)
                row = self._add(label, changes.EDITED, items=list(diff), code="away")
        if row is not None and kept:
            held["changes"][row["id"]] = kept
        self._save_blob(label)

    @callback
    def checks(self, label: str, res: dict[str, Any], by: str | None = None) -> dict[str, Any] | None:
        """How a function's checks came out: kept when it is another answer than the last, or the first since a change."""
        new = _clean_row({"id": "x", "at": time.time(), "kind": CHECKS, **res})
        if new is None:
            return None
        rows = self.rows.get(label, [])
        last = next((i for i in range(len(rows) - 1, -1, -1) if rows[i]["kind"] == CHECKS), None)

        def said(r: dict[str, Any]) -> list[list[str]]:
            return [sorted(x["id"] for x in r[k]) for k in ("ok", "failed", "unsure")]

        if last is not None and said(rows[last]) == said(new) and not any(r["kind"] in (changes.EDITED, changes.MADE_ACTIVE) for r in rows[last + 1:]):
            return None
        return self._add(label, CHECKS, by=by, **{k: new[k] for k in ("ok", "failed", "unsure")})

    @callback
    def merged(self, label: str, *, by: str | None, names: str, count: int | None = None, code: str | None = None, why: str | None = None) -> None:
        """Functions merged into this one, that taken back, or stopped part way (why)."""
        self._add(label, MERGED, by=by, version=names, count=count, code=code, why=why)

    # ---------- for the board

    def answer(self, label: str) -> dict[str, Any]:
        """A function's list, with the time here now."""
        self._trim(label)
        return {"now": time.time(), "days": self.days, "rows": self.rows.get(label, [])}

    async def change(self, label: str, rid: str) -> dict[str, Any] | None:
        """What a change was: { entity: [before, after] | None }, or None when it isn't kept."""
        return (await self._hold(label))["changes"].get(rid)

    async def config_at(self, eid: str, then: float) -> dict[str, Any] | None:
        """(0.39.0b16) A piece's config as it was then. None: that isn't known (it is in no function, it changed while Home Assistant was off, it wasn't kept)."""
        return _config(await self.item_at(eid, then))

    async def item_at(self, eid: str, then: float) -> dict[str, Any] | None:
        """... the piece as it is kept: with the mark of its blueprint."""
        for label in {*self.rows, *self._looked} if self.days else ():
            held, rows = await self._hold(label), self.rows.get(label, [])
            since = max(held["since"], time.time() - self.days * 86400, rows[0]["at"] if len(rows) >= MAX_ROWS else 0)
            if eid not in (held["last"] or {}) or since > then:
                continue
            after = next((r for r in rows if r["at"] > then and eid in r.get("items", ())), None)
            if after is None:
                return held["last"][eid]
            was = (held["changes"].get(after["id"]) or {}).get(eid)
            # (it is seen a while after it was made)
            return was[0] if was and after.get("code") != "away" and after["at"] - then > SEEN_AFTER else None
        return None

    async def configs(self, eid: str) -> list[dict[str, Any]]:
        """(0.39.0b16) Each config a piece had that is kept, the last first."""
        out = []
        for label in {*self.rows, *self._looked}:
            held = await self._hold(label)
            out += [one for r in reversed(self.rows.get(label, [])) for one in reversed((held["changes"].get(r["id"]) or {}).get(eid) or ())]
        return [cfg for one in out if (cfg := _config(one)) is not None]

    async def keep(self, days: int) -> None:
        """How long it is kept, for every function. 0: nothing, and what there is goes."""
        self.days = days
        for label in list(self.rows):
            await self._hold(label)
            self._trim(label)
        if not days:
            for label in {*self.rows, *self._held}:
                self._held[label] = {"last": None, "changes": {}, "since": time.time()}
                self._save_blob(label)
        self._save()

    async def drop_gone(self) -> None:
        """What was kept of functions whose label is gone goes."""
        labels = lr.async_get(self.hass)
        for label in [x for x in self.rows if labels.async_get_label(x) is None]:
            del self.rows[label]
            self._held.pop(label, None)
            await self._blob(label).remove()
            self._save()

    def counts(self) -> dict[str, Any]:
        """For the diagnostics file: how many, never what."""
        return {"days": self.days, "functions": len(self.rows), "rows": sum(len(r) for r in self.rows.values())}
