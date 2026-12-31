"""Saved sandbox checks per function, stored separately from board layouts, and how each came out when it was last run.

Saved checks carry starting entity state snapshots, steps and expectations, which can grow
large for history-replay checks. Keeping them in their own store frees the 200 KB layout
budget and avoids re-serialising every check whenever boxes are moved on the whiteboard.

What is kept here is changed by `boarddata.change` alone. A function's own rules are one record of its list (`RULES_ID`).

How a check came out (0.39.0b9) is kept beside it, with what it was run on: the check as it was (its mark), the function's
rules, and (0.39.0b11) the fingerprint of everything the run was given: the configuration of each of the function's automations
and scripts, of a script one of them calls, of a scene, and the rule of each helper it worked out; and (0.39.0b12) which automations and
scripts it was handed to begin with (ITEMS), which of them were on, and the home's time zone. A board runs checks, in its sandbox, and says so here with those; every board shows the same. The integration compares them with what Home Assistant runs, as the
answer comes in and whenever it is asked. One of anything else isn't taken, and one kept from before a change is still told, as
that (`current` false), never as how the check stands. Where it can't be compared (an answer from before this was kept, Home
Assistant still starting) that is a third answer (`current` None), never the first.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any
from uuid import uuid4

from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import json_bytes

from .const import CHECK_ANSWERS, DOMAIN, ITEMS, MAX_CHECKS_BYTES, MAX_CHECKS_FN_BYTES, MAX_CHECKS_PER_FN
from .prints import canon, mark, short_hash
from .storage import Kept, WriteFailed

STORAGE_KEY = f"{DOMAIN}.checks"
STORAGE_VERSION = 1

CHECK_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


# a function's own rules, kept with its checks as one record of this id (FN_RULES_ID in the page's lib/sandbox/rules.js)
RULES_ID = "fn-rules"
HOW = ("ok", "failed", "unsure")


def check_problem(item: Any, strict: bool) -> str | None:
    """Why this can't be kept as a check, or None. One saved check is what a check is: an id, a name, its steps and what
    should come of them.

    strict (0.37.2, N27): what is written now is held to what a check is (what was kept before is read as it was)."""
    if not isinstance(item, dict):
        return "malformed check entry"
    cid, name, steps, expect = item.get("id"), item.get("name"), item.get("steps"), item.get("expect")
    if not isinstance(cid, str) or not CHECK_ID.match(cid):
        return "a check's id is letters, digits, - and _, at most 64 of them"
    if not isinstance(name, str) or not name or len(name) > 160:
        return "a check has a name of at most 160 characters"
    # (0.37.2, N27) a check is a scenario and what should come of it: none of either is no check (the board's own
    # cleaning drops one, so it was stored and never shown); each step and expectation names what it is
    if not isinstance(steps, list) or not isinstance(expect, list):
        return "malformed check entry"
    if strict and not (
        steps
        and expect
        and all(isinstance(x, dict) and isinstance(x.get("op"), str) for x in steps)
        and all(isinstance(x, dict) and isinstance(x.get("k"), str) for x in expect)
    ):
        return "a check has a step and something to expect"
    return None


def _in_order(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """A full list with the rules before the checks: a board from before 0.39.0b9 takes 50 rows of it, and puts the rest aside."""
    return rows if len(rows) <= MAX_CHECKS_PER_FN else sorted(rows, key=lambda r: r["id"] != RULES_ID)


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
        if check_problem(item, False):
            bad.append(item)
            continue
        cid, n = item["id"], 2
        while cid in seen:
            cid = f"{item['id'][:60]}-{n}"
            n += 1
        seen.add(cid)
        good.append(dict(item) if cid == item["id"] else {**item, "id": cid})
    rules, own = [r for r in good if r["id"] == RULES_ID], [r for r in good if r["id"] != RULES_ID]
    if len(own) <= MAX_CHECKS_PER_FN:
        return good, bad
    return [*rules, *own[:MAX_CHECKS_PER_FN]], bad + own[MAX_CHECKS_PER_FN:]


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


def _fits_again(have: list[dict[str, Any]], rows: list[Any]) -> tuple[list[Any], list[dict[str, Any]]]:
    """(0.39.0b9) Of rows put aside: (those that stay so, the checks there is room for again). A check was put aside for want of
    room only by a board from before 0.39.0b9, for which the function's rules take the place of one."""
    room = MAX_CHECKS_PER_FN - sum(r["id"] != RULES_ID for r in have)
    good = [x for x in rows if check_problem(x, False) is None and x["id"] != RULES_ID]
    back = _new_checks(have, good)[: max(0, room)]
    here = {_body(c) for c in [*have, *back]}
    return [x for x in rows if x not in good or _body(x) not in here], back


def _clean_results(raw: Any, by_label: dict[str, list[dict[str, Any]]]) -> dict[str, dict[str, dict[str, Any]]]:
    out: dict[str, dict[str, dict[str, Any]]] = {}
    for label, rows in (raw if isinstance(raw, dict) else {}).items():
        ids = {r["id"] for r in by_label.get(label, [])}
        for cid, r in (rows if isinstance(rows, dict) else {}).items():
            if cid not in ids or not isinstance(r, dict) or r.get("how") not in HOW or not isinstance(r.get("of"), str) or not isinstance(r.get("at"), int | float) or isinstance(r["at"], bool):
                continue
            out.setdefault(label, {})[cid] = {"of": r["of"], "how": r["how"], "at": float(r["at"]), "ha": str(r.get("ha") or ""), **{k: r[k] if isinstance(r.get(k), str) else None for k in ("rules", "runs")}, "as": r["as"] if isinstance(r.get("as"), int) else 0, **({"why": r["why"][:300]} if isinstance(r.get("why"), str) else {})}
    return out


def _clean_ran(raw: Any, results: dict[str, dict[str, dict[str, Any]]]) -> dict[str, dict[str, dict[str, str | None]]]:
    out: dict[str, dict[str, dict[str, str | None]]] = {}
    for label, rows in results.items():
        sets = raw.get(label) if isinstance(raw, dict) else None
        for r in rows.values():
            one = sets.get(r["runs"]) if isinstance(sets, dict) and r["runs"] is not None else None
            if isinstance(one, dict) and all(isinstance(k, str) and (v is None or isinstance(v, str)) for k, v in one.items()):
                out.setdefault(label, {})[r["runs"]] = one
    return out


def runs_in(check: dict[str, Any]) -> set[str]:
    """The automations and scripts a check names besides those of its function."""
    return {k for k in check.get("items") or [] if isinstance(k, str) and k.split(".", 1)[0] in ("automation", "script")}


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
        # (0.39.0b9) how each check came out when it was last run: {label: {check id: {of, rules, runs, as, how, why, at, ha}}};
        # (0.39.0b11) and what they were given, each such set once: {label: {runs: {what: its fingerprint, or None: there was none}}}
        self.results: dict[str, dict[str, dict[str, Any]]] = {}
        self.given: dict[str, dict[str, dict[str, str | None]]] = {}
        self._kinds: dict[str, frozenset[str]] = {}
        self._marks: dict[str, tuple[Any, dict[str, str]]] = {}
        # (0.39.0b16) one look at how the answers stand at a time (`looking`), each with its number: two answers on their way to a page
        # are told apart by which look was the later one, never by a clock or by which came first
        self.looking = asyncio.Lock()
        self._born = uuid4().hex[:12]
        self._looks = 0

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
                aside, back = _fits_again(out.get(label, []), rows)
                if back:
                    out[label] = [*out.get(label, []), *back]
                if aside or label in bad:
                    bad[label] = [*aside, *bad.get(label, [])]
        self.by_label = out
        self.invalid = bad
        revs = raw.get("revs") if isinstance(raw, dict) else None
        self.revs = {k: v for k, v in (revs if isinstance(revs, dict) else {}).items() if isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and v >= 0}
        self.results = _clean_results(raw.get("results") if isinstance(raw, dict) else None, out)
        self.given, self._kinds = _clean_ran(raw.get("given") if isinstance(raw, dict) else None, self.results), {}

    def _data(self, by_label: dict[str, list[dict[str, Any]]] | None = None, revs: dict[str, int] | None = None, invalid: dict[str, list[Any]] | None = None) -> dict[str, Any]:
        """The whole store as it is written (what is given: that instead of what is held)."""
        out: dict[str, Any] = {"functions": self.by_label if by_label is None else by_label, "revs": self.revs if revs is None else revs}
        if odd := self.invalid if invalid is None else invalid:
            out["invalid"] = odd
        if self.results:
            out["results"] = self.results
        if self.given:
            out["given"] = self.given
        return out

    def _save(self) -> None:
        self.store.save(self._data)

    async def save_now(self) -> None:
        """On the disk before this returns; WriteFailed when it couldn't be."""
        await self.store.save_now(self._data())

    def rev(self, label: str) -> int:
        """How many times this function's checks have been saved."""
        return self.revs.get(label, 0)

    def get(self, label: str) -> list[dict[str, Any]]:
        """One function's saved checks."""
        return list(self.by_label.get(label, []))

    def marks(self, label: str) -> dict[str, str]:
        """Each of a function's checks, and its rules, by the mark of what they hold (prints.mark)."""
        rows = self.by_label.get(label)
        if rows is None:
            return {}
        held = self._marks.get(label)
        if held is None or held[0] is not rows:
            held = self._marks[label] = (rows, {r["id"]: mark(r) for r in rows})
        return dict(held[1])

    def put(self, rows: dict[str, list[dict[str, Any]]]) -> list[str]:
        """(boarddata.change, and nobody else) What these functions' checks are from now on. The ones that are another now."""
        moved = sorted(lab for lab, r in rows.items() if self.by_label.get(lab, []) != r)
        if moved:
            self.by_label = {**{k: v for k, v in self.by_label.items() if k not in moved}, **{lab: _in_order(rows[lab]) for lab in moved if rows[lab]}}
            self.revs = {**self.revs, **{lab: self.rev(lab) + 1 for lab in moved}}
            for lab in moved:
                ids = {r["id"] for r in rows[lab]}
                if left := {k: v for k, v in self.results.get(lab, {}).items() if k in ids}:
                    self.results[lab] = left
                else:
                    self.results.pop(lab, None)
                self._keep_given(lab)
            self._save()
        return moved

    # ---------- how they came out

    def looked(self) -> None:
        """(0.39.0b16) How the answers stand was looked at anew. Only while `looking` is held: what Home Assistant has is read and
        held against them with nobody else's look, and nobody's new answer, in between."""
        self._looks += 1

    def look(self) -> list[Any]:
        """The last look: which start of the integration it is of, and its number. Told with every answer that says how checks stand."""
        return [self._born, self._looks]

    def ruled(self) -> frozenset[str]:
        """The entities whose rule an answer kept is of (a helper worked out by its settings)."""
        return self._told("rule:")

    def lit(self) -> frozenset[str]:
        """(0.39.0b12) The automations whose being on an answer kept is of."""
        return self._told("on:")

    def _told(self, kind: str) -> frozenset[str]:
        if (held := self._kinds.get(kind)) is None:
            held = self._kinds[kind] = frozenset(k[len(kind):] for own in self.given.values() for one in own.values() for k in one if k.startswith(kind))
        return held

    def _keep_given(self, label: str) -> None:
        self._kinds = {}
        used = {r["runs"] for r in self.results.get(label, {}).values()}
        if left := {k: v for k, v in self.given.get(label, {}).items() if k in used}:
            self.given[label] = left
        else:
            self.given.pop(label, None)

    def names(self, label: str) -> set[str]:
        """Everything the answers kept of a function's checks are of, and the pieces its checks name."""
        return {k for one in self.given.get(label, {}).values() for k in one} | {k for r in self.by_label.get(label, []) for k in runs_in(r)}

    @staticmethod
    def _same(given: dict[str, str | None] | None, needs: set[str], now: dict[str, str | None] | None) -> bool | None:
        """Whether what a run was given is what there is now: just the automations and scripts it would be handed now (needs: the
        function's pieces and the check's), and each thing it was given. None: not known (an answer from before 0.39.0b12 doesn't say
        which it was handed). One thing known to be another settles it, whatever else can't be told."""
        if given is None or now is None or given.get(ITEMS) is None:
            return None
        if given[ITEMS] != short_hash(canon(sorted(needs))) or not needs <= given.keys() or any(k in now and now[k] != v for k, v in given.items() if k != ITEMS):
            return False
        return True if all(k in now for k in given if k != ITEMS) else None

    def ran(self, label: str, rows: list[dict[str, Any]], rules: str | None, sets: list[dict[str, str | None]], answers: int, now: dict[str, str | None] | None, members: set[str], ha: str) -> tuple[list[dict[str, Any]], list[str]]:
        """How a board's run of these checks came out, kept with what it was of. Only of a check that is still as it was run, and of
        what Home Assistant runs now (rows: each `with` its place in sets, what it was given): any other is an answer to another
        question, however late it comes, and what is kept stays. The rows taken, and (0.39.0b12) the ids of those known to be of
        something that is another now: the board that ran them has no answer either (of what can't be told, it may)."""
        marks, items = self.marks(label), {r["id"]: runs_in(r) for r in self.by_label.get(label, [])}
        if rules != marks.get(RULES_ID) or answers != CHECK_ANSWERS:
            return [], []
        asked = [r for r in rows if r["id"] != RULES_ID and r["how"] in HOW and marks.get(r["id"]) == r["of"] and r["with"] < len(sets)]
        same = {r["id"]: self._same(sets[r["with"]], members | items[r["id"]], now) for r in asked}
        took = [r for r in asked if same[r["id"]]]
        if took:
            at, by = time.time(), {i: mark(sets[i]) for i in {r["with"] for r in took}}
            self.results[label] = {**self.results.get(label, {}), **{r["id"]: {"of": r["of"], "rules": rules, "runs": by[r["with"]], "as": answers, "how": r["how"], "at": at, "ha": ha, **({"why": r["why"][:300]} if r.get("why") else {})} for r in took}}
            self.given[label] = {**self.given.get(label, {}), **{k: sets[i] for i, k in by.items()}}
            self._keep_given(label)
            self._save()
        return took, [r["id"] for r in asked if same[r["id"]] is False]

    def said(self, label: str, now: dict[str, str | None] | None, members: set[str]) -> dict[str, dict[str, Any]]:
        """How each check came out when it was last run: {id: {of, rules, how, why?, at, ha, current, run}}. current: it is still of the
        check, the rules and everything it was given, as they are now (now: the fingerprint of each, None while Home Assistant
        starts; members: the function's automations and scripts). None: that can't be told.
        run (0.39.0b16, an outside audit, A): which run this is, as one mark of what it was of, what it was given, how it came out and why.
        A board that has an answer of its own goes by it: its own stands only while the one kept here is that very run, and current."""
        marks, items = self.marks(label), {r["id"]: runs_in(r) for r in self.by_label.get(label, [])}
        out: dict[str, dict[str, Any]] = {}
        for cid, r in self.results.get(label, {}).items():
            if cid not in marks:
                continue
            stands: bool | None = r["of"] == marks[cid] and r.get("rules") == marks.get(RULES_ID)
            if stands:
                stands = None if r.get("as") != CHECK_ANSWERS else self._same(self.given.get(label, {}).get(r["runs"] or ""), members | items[cid], now)
            out[cid] = {k: r[k] for k in ("of", "rules", "how", "why", "at", "ha") if k in r} | {"current": stands, "run": mark({k: r.get(k) for k in ("of", "rules", "runs", "as", "how", "why")})}
        return out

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
                if sum(r["id"] != RULES_ID for r in merged) > MAX_CHECKS_PER_FN or size > MAX_CHECKS_FN_BYTES or total + size > MAX_CHECKS_BYTES:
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
        try:
            await self.store.save_now(self._data(by_label, revs, invalid))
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
