"""Trouble seen early (0.39.0, early.py): each automation held to its own usual. The judge is the integration's, so a function's
"Not as usual" entity and the board go by one answer."""

from __future__ import annotations

from typing import Any

from custom_components.functions_board import early

MIN, H, D, NOW = 60.0, 3600.0, 86400.0, 1798228800.0


def daily(days: int, quiet: float, secs: float | None = 2) -> list[list[Any]]:
    return [[NOW - quiet - (days - 1 - i) * D, secs] for i in range(days)]


def item(**more: Any) -> dict[str, Any]:
    return {"id": "automation.a", "on": True, "runs": [], "going": False, "last": None, "made": NOW - 60 * D, "edited": None, "blind": [], "traces": [], **more}


def at(**x: Any) -> dict[str, Any] | None:
    return early.early_of(item(**x), NOW)


def kind(**x: Any) -> str | None:
    return (at(**x) or {}).get("kind")


def shut(n: int, step: str = "condition/0", back: float = 0) -> list[dict[str, Any]]:
    return [{"start": NOW - i * H - back, "exec": "failed_conditions", "step": step} for i in range(n)]


def test_gone_quiet() -> None:
    # a daily automation quiet for four days is seen; for a day and a half it isn't
    assert kind(runs=daily(8, 4 * D)) == "stopped" and kind(runs=daily(8, 1.5 * D)) is None
    # it says since when, and what is usual for it
    one = at(runs=daily(8, 4 * D))
    assert one is not None and one["since"] == NOW - 4 * D and one["every"] == D
    # a weekly one six days quiet is as usual, and so is one with a long gap of its own
    weekly = [[NOW - 6 * D - (5 - i) * 7 * D, 1] for i in range(6)]
    assert kind(runs=weekly) is None and kind(runs=[*daily(5, 20 * D), *daily(3, 4 * D)]) is None
    # too few runs, or all in one day, are no rhythm
    assert kind(runs=daily(5, 10 * D)) is None and kind(runs=[[NOW - 10 * D - i * MIN, 1] for i in reversed(range(9))]) is None
    # quiet since it was changed: seen sooner, and the change is named
    ed = at(runs=daily(8, 1.6 * D), edited=NOW - 1.5 * D)
    assert ed is not None and ed["kind"] == "stopped" and ed["edited"] == NOW - 1.5 * D
    assert kind(runs=daily(8, 1.6 * D), edited=NOW - 5 * D) is None
    # turned off, or nobody listening in that time: nothing is said; a stretch off before the last run doesn't matter
    assert kind(runs=daily(8, 4 * D), on=False) is None and kind(runs=daily(8, 4 * D), blind=[[NOW - 3 * D, NOW - 2 * D]]) is None
    assert kind(runs=daily(8, 4 * D), blind=[[NOW - 9 * D, NOW - 8 * D]]) == "stopped"


def test_nothing_gets_through() -> None:
    # set off again and again, stopped each time by one condition, for more than a week: which one, and since when
    one = at(last=NOW - 30 * D, traces=shut(5))
    assert one is not None and [one["kind"], one["step"], one["since"]] == ["blocked", "condition/0", NOW - 30 * D]
    # not when it got through within the week, or one of them did, or nothing has set it off lately
    assert kind(last=NOW - 5 * D, traces=shut(5)) is None
    assert kind(last=NOW - 20 * D, traces=[*shut(4), {"start": NOW - 9 * H, "exec": "finished"}]) is None
    assert kind(last=NOW - 20 * D, traces=shut(5, back=8 * D)) is None
    # never through at all: from when it was made
    never = at(last=None, traces=shut(3))
    assert never is not None and never["made"] == NOW - 60 * D and kind(last=None, made=NOW - 2 * D, traces=shut(3)) is None
    # stopped by different ones: said without naming one
    two = at(last=NOW - 30 * D, traces=[*shut(2), *shut(2, "condition/1")])
    assert two is not None and two["step"] is None
    # one that waits as long as this between runs is as usual
    assert kind(last=NOW - 10 * D, runs=[[NOW - 30 * D, 1], [NOW - 10 * D, 1]], traces=shut(5)) is None


def slow(secs: float, before: float = 4, n: int = 9) -> dict[str, Any]:
    return {"runs": [*[[r[0], before + (i % 3)] for i, r in enumerate(daily(n, H + D))], [NOW - H, secs]]}


def test_slower_than_itself() -> None:
    # a run much longer than its own: how long, and what is usual
    one = at(**slow(120))
    assert one is not None and [one["kind"], one["secs"], one["usual"]] == ["slower", 120, 5]
    # one that always takes long isn't slow, nor one a little longer, nor one with little to go by
    assert kind(**slow(3700, 3600)) is None and kind(**slow(20)) is None and kind(**slow(120, 4, 6)) is None
    # one that is sometimes long isn't either
    assert kind(runs=[*[[r[0], 600 if i == 4 else 5] for i, r in enumerate(daily(9, H + D))], [NOW - H, 700]]) is None
    # one still going far past its usual is said while it goes
    going = at(going=True, runs=[*daily(9, H + D), [NOW - 40 * MIN, None]])
    assert going is not None and going["kind"] == "slower" and going["going"] and going["secs"] == 2400
    # several at once (how long isn't known) say nothing
    assert kind(runs=[*daily(9, H + D), [NOW - H, -1]]) is None


def test_far_busier_than_itself() -> None:
    dates = [f"2026-12-{26 - i:02d}" for i in range(17)]
    # (each with when it began and ended: the first of them has six hours of it behind it)
    keys = [(k, NOW - 6 * H - i * D, NOW - 6 * H - (i - 1) * D if i else NOW) for i, k in enumerate(dates)]

    def busy(today: int, before: int = 2, yday: int | None = None, **more: Any) -> dict[str, Any] | None:
        days = {k: before for k in dates[1:]}
        days[dates[0]] = today
        if yday is not None:
            days[dates[1]] = yday
        return at(**{"days": days, "daykeys": keys, "watched": NOW - 30 * D, "last": NOW - H, **more})

    # a day far busier than any before it: how often, on which day, and what its days were like
    one = busy(50)
    assert one is not None and [one["kind"], one["n"], one["most"], one["usual"], one["day"], one["days"]] == ["busier", 50, 2, 2, dates[0], 14] and one["of"] == 14
    # three times its busiest day and twenty more runs at least: neither alone
    assert (busy(22) or {}).get("kind") == "busier" and busy(21) is None and busy(50, before=20) is None
    # held to its busiest earlier day: a routine busy once a week is as usual on that day
    weekly = {k: (40 if i % 7 == 3 else 2) for i, k in enumerate(dates)}
    assert at(days={**weekly, dates[0]: 50}, daykeys=keys, watched=NOW - 30 * D, last=NOW - H) is None
    # yesterday's is still said today, and never from the day it is held up to
    late = busy(1, yday=50)
    assert late is not None and late["day"] == dates[1] and late["most"] == 2
    # nothing to go by: counted for under a week, made under a week ago, or the home's days not given
    assert busy(50, watched=NOW - 3 * D) is None and busy(50, made=NOW - 3 * D) is None and at(days={dates[0]: 50}, last=NOW - H) is None
    # never ran in those days at all: said too, with none as its most
    idle = at(days={dates[0]: 30}, daykeys=keys, watched=NOW - 30 * D, last=NOW - H)
    assert idle is not None and idle["kind"] == "busier" and idle["most"] == 0 and idle["usual"] == 0 and idle["days"] == 14
    # (0.39.0b11, U11) only days it was watched on are days it "didn't run": counted for seven days and a bit, it is said of the
    # seven whole ones; not watched for a fortnight (Home Assistant down, or it was turned off), there is nothing to go by
    def quiet(**more: Any) -> dict[str, Any] | None:
        return at(**{"days": {dates[0]: 30}, "daykeys": keys, "watched": NOW - 30 * D, "last": NOW - H, **more})

    fresh = quiet(watched=NOW - 7.26 * D)
    assert fresh is not None and (fresh["days"], fresh["of"]) == (7, 14) and quiet(watched=NOW - 6.9 * D) is None
    assert quiet(blind=[[NOW - 15 * D, NOW - 1000]]) is None and quiet(blind=[[NOW - 14 * D, NOW - 5 * D], [NOW - 6 * D, NOW - 4 * D]]) is None
    # an hour or a few unwatched leave the day; most of a day doesn't, and what was counted in it still counts towards the busiest
    short = quiet(blind=[[NOW - 6 * H - 3 * D + 60, NOW - 6 * H - 3 * D + 5 * H]])
    part = quiet(days={dates[0]: 30, dates[3]: 25}, blind=[[NOW - 6 * H - 3 * D + 60, NOW - 6 * H - 3 * D + 9 * H]])
    long = quiet(blind=[[NOW - 6 * H - 3 * D + 60, NOW - 6 * H - 3 * D + 9 * H]])
    assert short is not None and short["days"] == 14 and part is None and long is not None and long["days"] == 13
    # changed that day: said with it
    assert (busy(50, edited=NOW - 2 * H) or {}).get("edited") == NOW - 2 * H and (busy(50, edited=NOW - 9 * D) or {}).get("edited") is None
    # a word about it is about that day: another busy day is another question
    assert early.sig_of(one, "cfg") == dates[0] and early.sig_of(late, "cfg") == dates[1]


def test_failing_since_a_change() -> None:
    def tr(h: float, how: str) -> dict[str, Any]:
        return {"start": NOW - h * H, "exec": how}

    # every run since the change failed, and the one before didn't
    assert early.failed_since({"edited": NOW - 5 * H, "traces": [tr(1, "error"), tr(3, "error"), tr(9, "finished")]}) == {"edited": NOW - 5 * H}
    assert early.failed_since({"edited": NOW - 5 * H, "traces": [tr(1, "error"), tr(3, "finished"), tr(9, "finished")]}) is None
    assert early.failed_since({"edited": NOW - 5 * H, "traces": [tr(1, "error"), tr(9, "error")]}) is None
    assert early.failed_since({"edited": None, "traces": [tr(1, "error")]}) is None


def test_what_a_word_is_about() -> None:
    # "that's intended" is about this quiet (another is another question); the others, about the configuration
    one = at(runs=daily(8, 4 * D))
    assert one is not None and early.sig_of(one, "c1") == str(round(NOW - 4 * D)) and early.sig_of({"kind": "blocked"}, "c1") == "c1"



def test_quiet_with_no_rhythm_to_go_by() -> None:
    # not in a month, with too few runs to know a rhythm: since when
    one = at(last=NOW - 40 * D, runs=[[NOW - 40 * D, 1]])
    assert one is not None and [one["kind"], one["since"], one["made"]] == ["quiet", NOW - 40 * D, None] and early.sig_of(one, "c") == str(round(NOW - 40 * D))
    # never, since it was made that long ago; one made lately isn't counted
    never = at(last=None)
    assert never is not None and [never["kind"], never["since"], never["made"]] == ["quiet", None, NOW - 60 * D] and early.sig_of(never, "c") == "never"
    assert kind(last=None, made=NOW - 10 * D) is None and kind(last=None, made=None) is None
    # three weeks is no month; turned off, or running now, says nothing
    assert kind(last=NOW - 21 * D) is None and kind(last=NOW - 40 * D, on=False) is None and kind(last=NOW - 40 * D, going=True) is None
    # one with a rhythm is held to that, and said as stopped, never as both
    assert kind(runs=daily(8, 40 * D)) == "stopped"
