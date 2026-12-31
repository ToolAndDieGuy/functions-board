"""Each automation's days (0.39.0): how often it ran, how many of those runs failed, how long they took, and how often its
conditions stopped it, one row a day. It is what a trend is drawn from and what "today" on a function's entities is: the last
runs kept one by one (tplwatch.py) cover hours for an automation that runs all day, and these cover months.

A row is `[ran, failed, secs, stopped, more]`:

- `ran`: runs that began (Home Assistant fired `automation_triggered`: its conditions let it through). Exact.
- `failed`: of those, the ones whose trace ended in an error. Exact when one run goes at a time; several at once can't be
  told apart, and none of them is counted as failed.
- `secs`: how long the runs whose length is known took, together.
- `stopped`: times a trigger fired and a condition said no. Home Assistant tells nobody of these: they are counted from the few
  traces it keeps (five an automation, runs and stops together), whenever those are looked at: each minute, and at each run.
  One is missed only when more than that came between two looks, so this is *at least* that many, and nearly always all.
  Each is also kept one by one (`stops`: when, and the step it stopped at), which is what says which condition stops it.
- `more`: 1 when every trace kept was such a stop when they were counted, so that there were more is likely.

Pure: nothing here reads a clock or Home Assistant; the day a time belongs to is given (the home's own date).
"""

from __future__ import annotations

import re
from typing import Any

KEEP_DAYS = 120
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}\Z")
EMPTY = (0, 0, 0.0, 0, 0)


def clean(raw: Any) -> dict[str, list[Any]]:
    """What's stored made sound: days as dates, counts as whole numbers, the newest KEEP_DAYS."""
    out: dict[str, list[Any]] = {}
    if not isinstance(raw, dict):
        return out
    for day, row in raw.items():
        if not (isinstance(day, str) and DAY.match(day) and isinstance(row, list | tuple) and len(row) == 5):
            continue
        ran, failed, secs, stopped, more = row
        if all(isinstance(v, int) and not isinstance(v, bool) and 0 <= v < 10**7 for v in (ran, failed, stopped)) and isinstance(secs, int | float) and not isinstance(secs, bool) and 0 <= secs < 10**9:
            out[day] = [ran, min(failed, ran), round(float(secs), 1), stopped, 1 if more else 0]
    return dict(sorted(out.items())[-KEEP_DAYS:])


def add(days: dict[str, list[Any]], day: str, *, ran: int = 0, failed: int = 0, secs: float = 0.0, stopped: int = 0, more: bool = False) -> None:
    """Something that happened on a day, added to its row; days older than are kept fall away."""
    row = days.get(day) or list(EMPTY)
    row[0] += ran
    row[1] = min(row[1] + failed, row[0])
    row[2] = round(row[2] + max(0.0, secs), 1)
    row[3] += stopped
    row[4] = 1 if more or row[4] else 0
    days[day] = row
    if len(days) > KEEP_DAYS:
        for old in sorted(days)[:-KEEP_DAYS]:
            del days[old]


def total(rows: list[list[Any] | None]) -> dict[str, Any]:
    """Several rows as one: what a function's automations did on a day, together."""
    out = {"ran": 0, "failed": 0, "secs": 0.0, "stopped": 0, "more": False}
    for row in rows:
        if row:
            out["ran"] += row[0]
            out["failed"] += row[1]
            out["secs"] = round(out["secs"] + row[2], 1)
            out["stopped"] += row[3]
            out["more"] = out["more"] or bool(row[4])
    return out


def new_stops(traces: list[dict[str, Any]], seen: float | None) -> tuple[list[tuple[float, str | None]], bool]:
    """Of the traces kept (newest first: { start, exec, step }), the stops by a condition not counted yet: when each was and at
    which step (the condition that said no), and whether there were likely more (every trace kept is one of them, so others
    were pushed out before anyone looked)."""
    stops = [(t["start"], step_of(t.get("step"))) for t in traces if t.get("exec") == "failed_conditions" and (seen is None or t["start"] > seen)]
    return stops, bool(stops) and len(stops) == len(traces) and len(traces) >= 5


# ---- each stop, kept: Home Assistant keeps an automation's last five traces, runs and stops together, so the stops are copied
# here as they are seen: when, and the step it stopped at. Nothing else of a trace is kept (no values, no names)
KEEP_STOPS = 300
STEP = re.compile(r"^[a-z0-9_]+(/[a-z0-9_]+){0,11}$")


def step_of(raw: Any) -> str | None:
    """A trace's last step as kept: its path ("condition/1", "condition/0/conditions/2"), or None when it isn't one."""
    return raw if isinstance(raw, str) and len(raw) <= 120 and STEP.match(raw) else None


def clean_stops(raw: Any) -> list[list[Any]]:
    """What's stored made sound: [when, step] oldest first, the newest KEEP_STOPS."""
    if not isinstance(raw, list):
        return []
    out = [[float(x[0]), step_of(x[1])] for x in raw if isinstance(x, list | tuple) and len(x) == 2 and isinstance(x[0], int | float) and not isinstance(x[0], bool) and 0 < x[0] < 10**11]
    return sorted(out, key=lambda x: x[0])[-KEEP_STOPS:]


def keep_stops(kept: list[list[Any]], new: list[tuple[float, str | None]]) -> float | None:
    """New stops added to those kept, oldest first, the oldest let go past KEEP_STOPS. → (0.39.0b11) when the last one let go was,
    or None: every one since then is here, and a count that goes back further would be of a part, told as if it were all."""
    kept.extend([t, step] for t, step in sorted(new, key=lambda x: x[0]))
    gone = kept[:-KEEP_STOPS]
    del kept[:-KEEP_STOPS]
    return gone[-1][0] if gone else None
