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
    tr = lambda t, how: {"start": float(t), "exec": how}  # noqa: E731
    kept = [tr(50, "failed_conditions"), tr(40, "finished"), tr(30, "failed_conditions"), tr(20, "failed_conditions")]
    # the ones a condition stopped, since the last one counted; a run that went through isn't one
    assert days.new_stops(kept, None) == ([50.0, 30.0, 20.0], False)
    assert days.new_stops(kept, 30.0) == ([50.0], False)
    assert days.new_stops(kept, 50.0) == ([], False)
    # every trace kept is a new stop, and Home Assistant keeps five: there were likely more
    assert days.new_stops([tr(t, "failed_conditions") for t in (9, 8, 7, 6, 5)], 4.0) == ([9.0, 8.0, 7.0, 6.0, 5.0], True)
    assert days.new_stops([tr(t, "failed_conditions") for t in (9, 8, 7, 6, 5)], 5.0)[1] is False
    assert days.new_stops([tr(t, "failed_conditions") for t in (9, 8, 7)], None)[1] is False


def test_read_back_as_stored() -> None:
    raw = {"2026-12-01": [2, 1, 3.26, 0, 0], "2026-12-02": [1, 5, 1, 2, 7], "x": [1, 0, 0, 0, 0], "2026-12-03": [1, 0, 0], "2026-12-04": [True, 0, 0, 0, 0], "2026-12-05": [-1, 0, 0, 0, 0], "2026-12-06": [1, 0, "2", 0, 0]}
    assert days.clean(raw) == {"2026-12-01": [2, 1, 3.3, 0, 0], "2026-12-02": [1, 1, 1.0, 2, 1]}
    assert days.clean(None) == {} and days.clean([1]) == {}
    assert len(days.clean({f"2026-{1 + i // 28:02d}-{1 + i % 28:02d}": [1, 0, 0, 0, 0] for i in range(days.KEEP_DAYS + 30)})) == days.KEEP_DAYS
