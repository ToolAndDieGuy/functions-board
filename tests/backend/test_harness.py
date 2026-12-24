"""The backend tests' own setup (conftest.py): what the tests stand on."""

from __future__ import annotations

import asyncio

from conftest import watchdog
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
