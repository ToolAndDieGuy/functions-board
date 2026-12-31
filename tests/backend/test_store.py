"""The store: version 1.1 data (no revisions) loads and migrates; 1.2 keeps revisions inside the data."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component


async def test_migrates_from_1_1(hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client) -> None:
    """A v0.3 store loads; its layouts start at revision 0."""
    hass_storage["functions_board"] = {"version": 1, "minor_version": 1, "key": "functions_board",
        "data": {"v": 1, "functions": ["garage"], "layouts": {"garage": {"nodes": {"a.b": {"x": 1, "y": 2}}}}}}
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/get"})
    res = (await ws.receive_json())["result"]
    assert res["data"]["functions"] == ["garage"] and res["revs"] == {}


async def test_revisions_saved_inside_the_data(hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client, freezer) -> None:
    """Saved as 1.2 with the revisions under "revs", which v0.3 boards ignore, so a downgrade still loads."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "garage", "layout": {"nodes": {}}})
    await ws.receive_json()
    freezer.tick(5)
    from pytest_homeassistant.common import async_fire_time_changed  # noqa: PLC0415

    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    stored = hass_storage["functions_board"]
    assert stored["version"] == 1 and stored["minor_version"] == 2
    assert stored["data"]["revs"] == {"garage": 1}
    assert stored["data"]["layouts"] == {"garage": {"nodes": {}}}


async def test_a_write_that_fails_any_way_is_write_failed(hass: HomeAssistant, monkeypatch) -> None:
    """(0.37.1b5) Home Assistant's store logs a disk error and carries on, but lets anything else through: either way
    save_now says WriteFailed, so a caller's rollback (which catches that) runs, and nothing is noted as failed after."""
    import pytest  # noqa: PLC0415

    from homeassistant.helpers.storage import Store  # noqa: PLC0415

    from custom_components.functions_board.storage import Kept, WriteFailed  # noqa: PLC0415

    kept = Kept(hass, "probe_write")

    async def boom(self, data):
        raise RuntimeError("the disk went away")

    monkeypatch.setattr(Store, "_async_write_data", boom)
    with pytest.raises(WriteFailed, match="the disk went away"):
        await kept.save_now({"a": 1})
    assert kept.store.failed is None


async def test_what_cant_be_written_later_is_said_in_the_log(hass: HomeAssistant, hass_storage: dict[str, Any], caplog) -> None:
    """(0.39.0b16) A write of a while after the change has nobody waiting for it: what stops it is logged by the store's name, whichever Home Assistant it is, and
    thrown at nobody (from 2027.1 it throws what isn't JSON, as a number of more than 64 bits in an automation); the next one that can be written is."""
    from pytest_homeassistant.common import async_fire_time_changed  # noqa: PLC0415

    from homeassistant.util import dt as dt_util  # noqa: PLC0415

    from custom_components.functions_board.storage import Kept  # noqa: PLC0415

    kept = Kept(hass, "probe_later")
    for data, there in (({"card": 123456789012345678901234567890}, False), ({"card": 1}, True)):
        kept.save(lambda data=data: data, 1)
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=5))
        await hass.async_block_till_done()
        assert (kept.key in hass_storage) is there
    assert caplog.text.count("functions_board.probe_later couldn't be written") == 1 and kept.store.failed is None


async def test_revisions_read_are_whole_numbers(hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client) -> None:
    """(0.37.1b5) a layout's revision that isn't a whole number of none or more (true, -3) is read as none, as the
    functions list's is: a board writing at revision 0 isn't refused over it."""
    hass_storage["functions_board"] = {"version": 1, "minor_version": 2, "key": "functions_board",
        "data": {"functions": ["a", "b", "c"], "layouts": {}, "revs": {"a": True, "b": -3, "c": 4}, "fn_rev": 2}}
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/get"})
    assert (await ws.receive_json())["result"]["revs"] == {"c": 4}
