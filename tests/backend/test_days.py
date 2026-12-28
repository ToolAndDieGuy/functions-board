"""0.39.0: each automation's days (days.py): what is added to a day, what several automations come to together, which stops
by a condition are new, and what is read back from what was stored."""

from __future__ import annotations

from custom_components.functions_board import days


def test_a_day_adds_up_and_old_days_fall_away() -> None:
    kept: dict = {}
    days.add(kept, "2026-12-01", ran=1)
    days.add(kept, "2026-12-01", ran=1, secs=2.26)
    days.add(kept, "2026-12-01", failed=1, secs=1.0)
    days.add(kept, "2026-12-01", stopped=2, more=True)
    days.add(kept, "2026-12-01", stopped=1)
    assert kept == {"2026-12-01": [2, 1, 3.3, 3, 1]}
    # a run can't have failed more often than it ran (a failure heard twice), nor take less than no time
    days.add(kept, "2026-12-02", failed=3, secs=-5)
    assert kept["2026-12-02"] == [0, 0, 0.0, 0, 0]
    for i in range(days.KEEP_DAYS + 10):
        days.add(kept, f"2027-{1 + i // 28:02d}-{1 + i % 28:02d}", ran=1)
    assert len(kept) == days.KEEP_DAYS and "2026-12-01" not in kept and max(kept) == f"2027-{1 + (days.KEEP_DAYS + 9) // 28:02d}-{1 + (days.KEEP_DAYS + 9) % 28:02d}"


def test_several_automations_are_one_function() -> None:
    assert days.total([[2, 1, 3.5, 0, 0], None, [5, 0, 1.25, 4, 1]]) == {"ran": 7, "failed": 1, "secs": 4.8, "stopped": 4, "more": True}
    assert days.total([]) == {"ran": 0, "failed": 0, "secs": 0.0, "stopped": 0, "more": False}


def test_which_stops_are_new() -> None:
    tr = lambda t, how, step="condition/0": {"start": float(t), "exec": how, "step": step}  # noqa: E731
    kept = [tr(50, "failed_conditions"), tr(40, "finished"), tr(30, "failed_conditions"), tr(20, "failed_conditions")]
    # the ones a condition stopped, since the last one counted; a run that went through isn't one
    assert days.new_stops(kept, None) == ([(50.0, "condition/0"), (30.0, "condition/0"), (20.0, "condition/0")], False)
    assert days.new_stops(kept, 30.0) == ([(50.0, "condition/0")], False)
    assert days.new_stops(kept, 50.0) == ([], False)
    # every trace kept is a new stop, and Home Assistant keeps five: there were likely more
    assert days.new_stops([tr(t, "failed_conditions") for t in (9, 8, 7, 6, 5)], 4.0) == ([(float(t), "condition/0") for t in (9, 8, 7, 6, 5)], True)
    # the step it stopped at is the condition that said no, nested ones too; anything that isn't a path is not kept
    assert [s for _t, s in days.new_stops([tr(3, "failed_conditions", "condition/1/conditions/0"), tr(2, "failed_conditions", "it's {{ x }}"), tr(1, "failed_conditions", None)], None)[0]] == ["condition/1/conditions/0", None, None]
    assert days.new_stops([tr(t, "failed_conditions") for t in (9, 8, 7, 6, 5)], 5.0)[1] is False
    assert days.new_stops([tr(t, "failed_conditions") for t in (9, 8, 7)], None)[1] is False


def test_read_back_as_stored() -> None:
    raw = {"2026-12-01": [2, 1, 3.26, 0, 0], "2026-12-02": [1, 5, 1, 2, 7], "x": [1, 0, 0, 0, 0], "2026-12-03": [1, 0, 0], "2026-12-04": [True, 0, 0, 0, 0], "2026-12-05": [-1, 0, 0, 0, 0], "2026-12-06": [1, 0, "2", 0, 0]}
    assert days.clean(raw) == {"2026-12-01": [2, 1, 3.3, 0, 0], "2026-12-02": [1, 1, 1.0, 2, 1]}
    assert days.clean(None) == {} and days.clean([1]) == {}
    assert len(days.clean({f"2026-{1 + i // 28:02d}-{1 + i % 28:02d}": [1, 0, 0, 0, 0] for i in range(days.KEEP_DAYS + 30)})) == days.KEEP_DAYS


def test_each_stop_is_kept_oldest_first_and_only_so_many() -> None:
    kept: list = []
    assert days.keep_stops(kept, [(30.0, "condition/1"), (10.0, "condition/0")]) is None
    assert days.keep_stops(kept, [(40.0, None)]) is None
    assert kept == [[10.0, "condition/0"], [30.0, "condition/1"], [40.0, None]]
    # (0.39.0b11, U12) when the last one let go was: from then on all of them are here, and only from then on is a count whole
    assert days.keep_stops(kept, [(100.0 + i, "condition/0") for i in range(days.KEEP_STOPS)]) == 40.0
    assert days.keep_stops(list(kept), []) is None and days.keep_stops(list(kept), [(9000.0, None)]) == 100.0
    assert len(kept) == days.KEEP_STOPS and kept[0][0] == 100.0 and kept[-1][0] == 99.0 + days.KEEP_STOPS
    # read back as stored: what isn't a time and a step is left out, a step that isn't a path is none, the newest are kept
    assert days.clean_stops([[5.0, "condition/0"], [3, "condition/2"], ["x", "condition/0"], [7.0, "<b>"], [True, None], [9.0], "no"]) == [[3.0, "condition/2"], [5.0, "condition/0"], [7.0, None]]
    assert days.clean_stops({"a": 1}) == [] and len(days.clean_stops([[float(i + 1), None] for i in range(days.KEEP_STOPS + 5)])) == days.KEEP_STOPS
