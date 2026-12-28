"""Trouble seen early (0.39.0): each automation held to its own usual, never to a number that fits none. Pure.

- blocked: something keeps setting it off, and the same condition has stopped it every time for a week or more;
- stopped: it ran in a rhythm of its own, and has been quiet for far longer than it ever was in between; or for clearly
  longer, when it was changed in that quiet (`edited` says when);
- slower: its last run took much longer than its own runs do. One that always takes long is as usual;
- busier (0.39.0b4): it ran far more often in a day (today, or yesterday) than on any of the two weeks of days before it.
  From the day rows already kept (days.py): nothing more is collected;
- quiet: it has no rhythm to hold it to (too few runs to know one), and it hasn't run in a month, or ever since it was
  made a month or more ago. Often one nobody needs any more.

Each is worth a look, never an error. A stretch when it was turned off, or when nobody was listening, isn't its doing:
nothing is said over one.

It is judged here, in the integration, so it is known whether or not a board is open: a function's "Not as usual" entity
goes by it, and the board reads the same answer (`functions_board/early`). Times are seconds.

item: { id, on, runs: [[t, secs or None (not known, or going)], …] oldest first, going: a run is going now, last: when it
last ran (None: never), made: when it was made or None, edited or None, blind: [[from, to]] stretches off or unwatched,
traces: [{ start, exec, step, error }] newest first, days: { "YYYY-MM-DD": runs that began that day }, daykeys: the home's
days newest first, today first, each [its date, when it began, when it ended] (given by whoever knows the home's clock), watched:
since when anyone was counting }
"""

from __future__ import annotations

from typing import Any

DAY = 86400.0
WEEK = 7 * DAY
# a rhythm: so many runs, over so many days
RUNS_MIN = 6
SPAN_MIN = 3 * DAY
# slower: so many earlier runs to go by, so many times their middle one, and so much longer at least
SLOW_RUNS = 8
SLOW_TIMES = 3
SLOW_MIN = 30
# quiet, with no rhythm of its own to go by: so long without a run (the board may ask for longer)
QUIET_AFTER = 30 * DAY
# busier: so many earlier days to go by, so many times the busiest of them, and so many more runs at least
BUSY_DAYS = 14
BUSY_KNOWN = 7
BUSY_TIMES = 3
BUSY_MORE = 20
# ... each of them watched, with the automation there and turned on, for all but so much of it
BUSY_UNSEEN = 0.25
# what a trace says of a run that never was one: a condition stopped it, or one was going already
NO_RUN = ("failed_conditions", "failed_single", "failed_max_runs")


def _middle(xs: list[float]) -> float:
    s = sorted(xs)
    i = len(s) // 2
    return s[i] if len(s) % 2 else (s[i - 1] + s[i]) / 2


def _gaps(runs: list[list[Any]]) -> list[float]:
    return [b[0] - a[0] for a, b in zip(runs, runs[1:], strict=False)]


def _longest(runs: list[list[Any]]) -> float | None:
    return max(_gaps(runs)) if len(runs) > 1 else None


def _after(edited: float | None, since: float | None, to: float) -> float | None:
    """It was changed in that stretch: when, else None."""
    return edited if edited is not None and (since or 0) <= edited <= to else None


def _busier(x: dict[str, Any], now: float) -> dict[str, Any] | None:
    """A day (today, else yesterday) on which it ran far more often than on any of the days before it, or None.

    Held to its busiest earlier day, not its middle one: a routine that is busy every Saturday is as usual on a Saturday.
    (0.39.0b11) A day with no run of it says something only where it was watched: nobody counting yet, Home Assistant down, the
    automation off or not made, and it is no day it "didn't run at all". Under a week of days that were, it has no usual yet.
    (What was counted on a day watched in part still counts towards the busiest: it was at least that.)"""
    days, keys, watched = x.get("days") or {}, x.get("daykeys") or [], x.get("watched")
    if watched is None:
        return None
    first, blind = max(watched, x.get("made") or 0), []
    for p, q in sorted(x.get("blind") or []):  # (off while Home Assistant was down is one stretch, not two)
        if blind and p <= blind[-1][1]:
            blind[-1][1] = max(blind[-1][1], q)
        else:
            blind.append([p, q])

    def seen(day: tuple[str, float, float]) -> bool:
        _date, a, b = day
        away = max(0.0, min(first, b) - a) + sum(max(0.0, min(q, b) - max(p, a, first)) for p, q in blind)
        return b > a and away <= BUSY_UNSEEN * (b - a)

    for i in (0, 1):
        before = keys[i + 1:i + 1 + BUSY_DAYS]
        known = [d for d in before if seen(d)]
        if len(known) < BUSY_KNOWN:
            continue
        n, most = days.get(keys[i][0], 0), max((days.get(d[0], 0) for d in before), default=0)
        if n >= BUSY_TIMES * most and n - most >= BUSY_MORE:
            usual = _middle([float(days.get(d[0], 0)) for d in known])
            return {"kind": "busier", "id": x["id"], "day": keys[i][0], "n": n, "most": most, "usual": round(usual, 1), "days": len(known), "of": len(before),
                    "edited": _after(x.get("edited"), keys[i][1], now)}
    return None


def early_of(x: dict[str, Any], now: float) -> dict[str, Any] | None:  # noqa: C901
    """What is not as usual about one automation, or None."""
    if not x.get("on"):
        return None
    traces = x.get("traces") or []
    runs = x.get("runs") or []
    last_ran, edited = x.get("last"), x.get("edited")
    # ---- nothing gets through
    if len(traces) >= 3 and all(t.get("exec") == "failed_conditions" for t in traces):
        since = last_ran if last_ran is not None else x.get("made")
        usual = _longest(runs)
        if since is not None and now - since >= WEEK and (usual is None or now - since > 2 * usual) and now - traces[0]["start"] < WEEK:
            steps = {t.get("step") or "" for t in traces}
            return {"kind": "blocked", "id": x["id"], "since": last_ran, "made": since if last_ran is None else None,
                    "step": next(iter(steps)) if len(steps) == 1 else None, "at": traces[0]["start"], "edited": _after(edited, last_ran, now)}
    # ---- gone quiet
    last = max(last_ran or 0, runs[-1][0] if runs else 0)
    if len(runs) >= RUNS_MIN and last - runs[0][0] >= SPAN_MIN and not x.get("going"):
        long, quiet, changed = _longest(runs) or 0, now - last, _after(edited, last, now)
        blind = any(a < now and b > last for a, b in x.get("blind") or [])
        if not blind and (quiet > max(1.5 * long, DAY / 2) if changed else quiet > max(3 * long, 2 * DAY)):
            return {"kind": "stopped", "id": x["id"], "since": last, "every": _middle(_gaps(runs)), "long": long, "edited": changed}
    # ---- far busier than itself
    if (busy := _busier(x, now)) is not None:
        return busy
    # ---- slower than itself
    done = [r for r in runs if r[1] is not None and r[1] >= 0]
    last_run = runs[-1] if runs else None
    going = bool(x.get("going")) and last_run is not None and last_run[1] is None
    secs = now - last_run[0] if going and last_run else done[-1][1] if done else None
    before = [r[1] for r in (done if going else done[:-1])]
    if secs is not None and len(before) >= SLOW_RUNS and (going or done[-1] is last_run):
        usual = _middle(before)
        if secs > SLOW_TIMES * max(usual, 1) and secs > 1.5 * max(before) and secs - usual >= SLOW_MIN and last_run is not None:
            return {"kind": "slower", "id": x["id"], "t": last_run[0], "secs": round(secs), "usual": round(usual, 1), "most": max(before),
                    "n": len(before), "going": going, "edited": _after(edited, runs[max(0, len(runs) - 4)][0], now)}
    # ---- quiet, with no rhythm to hold it to: not in a month, or never since it was made that long ago
    ran = last or None
    since = ran if ran is not None else x.get("made")
    if not x.get("going") and since is not None and now - since >= QUIET_AFTER:
        return {"kind": "quiet", "id": x["id"], "since": ran, "made": None if ran is not None else since, "edited": _after(edited, since, now)}
    return None


def failed_since(x: dict[str, Any]) -> dict[str, Any] | None:
    """Its last run failed and it was changed shortly before: { edited } when every run since the change failed and the
    one before didn't, else None."""
    traces, edited = x.get("traces") or [], x.get("edited")

    def bad(t: dict[str, Any]) -> bool:
        return t.get("exec") == "error" or bool(t.get("error"))

    if edited is None or not traces or not bad(traces[0]):
        return None
    since = [t for t in traces if t["start"] >= edited - 1]
    was = [t for t in traces if t["start"] < edited - 1]
    return {"edited": edited} if since and all(bad(t) for t in since) and was and not bad(was[0]) else None


def sig_of(found: dict[str, Any], cfg: str | None) -> str:
    """What a word about it ("that's intended") is about: another quiet is another question; so is another configuration."""
    # (a busy day: another day is another question)
    if found["kind"] == "busier":
        return str(found["day"])
    if found["kind"] == "quiet":
        return str(round(found["since"])) if found.get("since") is not None else "never"
    return str(round(found["since"])) if found["kind"] == "stopped" else cfg or ""
