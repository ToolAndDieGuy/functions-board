"""The backend tests' own setup (conftest.py): what the tests stand on."""

from __future__ import annotations

import asyncio
import subprocess
import sys

from conftest import processes, waits_at, watchdog
from test_blueprints import settle
from test_entities import _home
from test_rc14_recheck import _gone


async def test_waiting_in_the_middle_of_the_engines_work_never_waits_for_its_other_work(hass, tmp_path, monkeypatch):
    """0.38.0rc25: the engine's own tidying up wakes just then, and waits for the lock this work holds (the suite stood
    still there now and then, until its time was up)."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    born, seen = h.board.pause.born, []

    async def meanwhile(key):
        tidy = hass.async_create_task(h.board.pause._reconcile_alone(), "functions_board pause")
        await asyncio.sleep(0)
        async with asyncio.timeout(5):
            await settle(hass)
        seen.append((h.gw.lock().locked(), tidy.done()))
        await born(key)

    monkeypatch.setattr(h.board.pause, "born", meanwhile)
    assert (await h.switch.restore_kept(kid))["ok"]
    await settle(hass)
    assert seen == [(True, False)]


def test_the_watchdog_leaves_no_thread_behind():
    """After 0.38.1: found once by Home Assistant's own check, in 5,000 tests."""
    for _ in range(20):
        with watchdog(60, lambda: None) as timer:
            assert timer.is_alive()
        assert not timer.is_alive()


async def test_a_test_that_hangs_says_how_far_in_it_waits():
    """0.39.0b16: a weekly run ended with no more to go by than that it had."""

    async def inner(over: asyncio.Event) -> None:
        await over.wait()

    async def outer(over: asyncio.Event) -> None:
        await inner(over)

    over = asyncio.Event()
    task = asyncio.create_task(outer(over))
    await asyncio.sleep(0)
    at = [part.split(":")[0] for part in waits_at(task).split(" > ")]
    over.set()
    await task
    assert at == ["test_harness.py", "test_harness.py", "locks.py"]


def test_a_test_that_hangs_says_what_it_started(monkeypatch):
    monkeypatch.setenv("COLUMNS", "80")
    with subprocess.Popen([sys.executable, "-c", "input()  # a planted child"], stdin=subprocess.PIPE) as one:  # noqa: S603
        there = [line for line in processes() if f"{one.pid} " in line and "a planted child" in line]
    assert there
