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


def test_failing_since_a_change() -> None:
    def tr(h: float, how: str) -> dict[str, Any]:
        return {"start": NOW - h * H, "exec": how}

    # every run since the change failed, and the one before didn't
    assert early.failed_since({"edited": NOW - 5 * H, "traces": [tr(1, "error"), tr(3, "error"), tr(9, "finished")]}) == {"edited": NOW - 5 * H}
    assert early.failed_since({"edited": NOW - 5 * H, "traces": [tr(1, "error"), tr(3, "finished"), tr(9, "finished")]}) is None
    assert early.failed_since({"edited": NOW - 5 * H, "traces": [tr(1, "error"), tr(9, "error")]}) is None
    assert early.failed_since({"edited": None, "traces": [tr(1, "error")]}) is None


def test_runs_told_by_several_and_what_a_word_is_about() -> None:
    # each once, with how long where someone knew
    assert early.merge_runs([[5.0, None], [90.0, 3]], [[5.4, 7]], [[60.0, None]]) == [[5.0, 7], [60.0, None], [90.0, 3]]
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
