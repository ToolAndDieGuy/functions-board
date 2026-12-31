"""The runs Home Assistant keeps traces of (0.39.0): one way to them, for everything here that reads one (the record of
each automation's runs in tplwatch.py, what a trigger brought in heard.py). It only reads what the trace integration holds in
memory; nothing is asked of the recorder."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from .bench.marks import is_plain, mark_vars

# a run in a trace is the one the recorder has the start of when the two are this near (seconds); and no longer than this is one told step by step
SAME, STEPS = 0.5, 200


def kept_of(hass: HomeAssistant, unique_id: str | None, domain: str = "automation") -> list[list[Any]]:
    """The traces kept of one automation, or script (by its unique ID), as Home Assistant keeps them: so many of each kind, each kind oldest first. Up to 2026.12 all
    runs are one kind; from 2027.1 there is one for each way a run ends, and one for those still going. A trigger that started nothing is no run."""
    from homeassistant.components.trace.const import DATA_TRACE  # noqa: PLC0415

    bucket = (hass.data.get(DATA_TRACE) or {}).get(f"{domain}.{unique_id}") if unique_id else None
    kinds = getattr(bucket, "buckets", None)
    lists = list(kinds.values()) if kinds is not None else [getattr(bucket, "runs", {})]
    return [runs for one in lists if (runs := [t for t in list(one.values()) if not getattr(t, "not_triggered", False)])]


def runs_of(hass: HomeAssistant, unique_id: str | None) -> list[Any]:
    """All of them, oldest first."""
    return sorted((t for one in kept_of(hass, unique_id) for t in one), key=lambda t: _iso(t.as_short_dict()["timestamp"]["start"]))


def began(trace: Any) -> float | None:
    """When a run began. None for one from before the last restart, which is kept as text."""
    start = trace.as_short_dict()["timestamp"]["start"]
    return start.timestamp() if hasattr(start, "timestamp") else None


def went(hass: HomeAssistant, entity_id: str, start: float, now: float) -> dict[str, Any] | None:
    """How far one of its runs, begun then, had come by a moment (seconds), as Home Assistant's trace of it has that. The recorder keeps when a script was started,
    and neither what it was handed nor which step it is at. None: there is no trace of it (any more).

    vars    what a script was handed: each that is plain and wasn't given a value by its first step as well, for that is all a trace tells of those
    names   the others: that there was one is known, and not what
    steps   [[its place in the config, how long before that moment it began (ms), what became of the run's variables there (marks.py), or None where that was
            still to come]], in turn. Not there: it goes round, or does several things at once, and a trace has only the last of that"""
    if (domain := entity_id.partition(".")[0]) not in ("automation", "script") or (entry := er.async_get(hass).async_get(entity_id)) is None:
        return None
    near = [t for one in kept_of(hass, entry.unique_id, domain) for t in one if (at := began(t)) is not None and abs(at - start) <= SAME]
    if len(near) != 1:
        return None
    told = near[0].as_extended_dict()
    all_ = sorted((x for l in (told.get("trace") or {}).values() for x in l if x["timestamp"].timestamp() <= now), key=lambda x: x["timestamp"])
    own = [x for x in all_ if x["path"].startswith(("action/", "sequence/"))]
    out: dict[str, Any] = {}
    if domain == "script" and own and own[0]["path"] == "sequence/0":
        given = _assigned((told.get("config") or {}).get("sequence"))
        first = {k: v for k, v in (own[0].get("changed_variables") or {}).items() if k not in ("this", "context")}
        out["vars"] = {k: v for k, v in first.items() if k not in given and is_plain(v)}
        out["names"] = sorted(str(k) for k in first.keys() | given if k not in out["vars"])
    if own and len(own) <= STEPS and not any("/repeat/" in x["path"] or "/parallel/" in x["path"] for x in own):
        last = own[-1]["path"]
        out["steps"] = [[x["path"], round((now - x["timestamp"].timestamp()) * 1000, 3), None if f"{last}/".startswith(f"{x['path']}/") else mark_vars(x.get("changed_variables"))] for x in own]
    return out or None


def _assigned(steps: Any) -> set[str]:
    """The variables the first of these steps may give a value, whatever is in it."""
    out: set[str] = set()
    todo = [steps[0] if isinstance(steps, list) and steps else steps]
    while todo:
        s = todo.pop()
        if isinstance(s, list):
            todo += s
        elif isinstance(s, dict):
            out |= {k for k in (s.get("variables") or ()) if isinstance(k, str)} if isinstance(s.get("variables"), dict) else set()
            out |= {s["response_variable"]} if isinstance(s.get("response_variable"), str) else set()
            out |= {"wait"} if s.keys() & {"wait_template", "wait_for_trigger"} else set()
            todo += [v for v in s.values() if isinstance(v, (list, dict))]
    return out


def _iso(when: Any) -> str:
    return when.isoformat() if hasattr(when, "isoformat") else str(when)
