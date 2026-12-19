"""0.37.1b4: deleting the integration, with its data kept (the default) or deleted, as its options say."""

from __future__ import annotations

from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.setup import async_setup_component

from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

DOMAIN = "functions_board"
SNAP = {"fmt": 1, "members": ["automation.a"], "items": {"automation.a": {"dom": "automation", "id": "1", "cfg": {"alias": "A", "triggers": []}}}}
ITEMS = {"automation:automation.a": {"dom": "automation", "entity_id": "automation.a", "id": "1", "cfg": {"id": "1", "alias": "A", "triggers": []}}}


async def _setup(hass: HomeAssistant, options: dict | None = None) -> MockConfigEntry:
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={}, options=options or {})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def _ask(ws, msg: dict) -> dict:
    await ws.send_json_auto_id(msg)
    while True:
        res = await ws.receive_json()
        if res.get("type") == "result":
            return res


async def _keep_some(hass: HomeAssistant, ws, freezer) -> None:
    """A function with a layout, a saved check, a version and a snapshot: every store the board writes."""
    r = await _ask(ws, {"type": "functions_board/set_functions", "functions": ["garage"]})
    assert r["success"], r
    assert (await _ask(ws, {"type": "functions_board/set_layout", "label": "garage", "layout": {"nodes": {"automation.a": {"x": 1, "y": 2}}}}))["success"]
    assert (await _ask(ws, {"type": "functions_board/set_checks", "label": "garage", "checks": [{"id": "c1", "name": "Opens", "at": 0, "start": {"cover.door": {"state": "closed", "attributes": {}}}, "items": [], "steps": [{"op": "next"}], "answers": [], "expect": [{"k": "state", "id": "cover.door", "state": "open"}]}]}))["success"]
    assert (await _ask(ws, {"type": "functions_board/version_save", "label": "garage", "name": "Winter", "snapshot": SNAP}))["success"]
    part = await _ask(ws, {"type": "functions_board/snapshot_part", "items": ITEMS})
    assert part["success"], part
    taken = await _ask(ws, {"type": "functions_board/snapshot_take", "reason": "named", "name": "Before", "token": part["result"]["token"]})
    assert taken["success"], taken
    freezer.tick(600)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()


def _ours(hass_storage: dict) -> list[str]:
    return sorted(k for k in hass_storage if k == DOMAIN or k.startswith(f"{DOMAIN}."))


async def test_the_option_is_asked_and_keep_is_the_default(hass: HomeAssistant) -> None:
    """The options form asks what happens on deleting, with Keep chosen until someone picks Delete."""
    entry = await _setup(hass)
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    field = next(k for k in result["data_schema"].schema if str(k) == "on_delete")
    assert field.default() == "keep"
    result = await hass.config_entries.options.async_configure(result["flow_id"], {"mode": "organise", "card": False, "on_delete": "delete"})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options["on_delete"] == "delete"


async def test_deleted_with_its_data_kept(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    """Keep (the default): everything stays, and a page left open can't change it any more."""
    entry = await _setup(hass)
    ws = await hass_ws_client(hass)
    await _keep_some(hass, ws, freezer)
    before = _ours(hass_storage)
    assert {DOMAIN, f"{DOMAIN}.checks", f"{DOMAIN}.versions", f"{DOMAIN}.snapshots", f"{DOMAIN}.snapshots.items"} <= set(before)
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    freezer.tick(600)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _ours(hass_storage) == before
    ws = await hass_ws_client(hass)
    refused = await _ask(ws, {"type": "functions_board/set_functions", "functions": []})
    assert not refused["success"] and refused["error"]["code"] == "not_set_up"
    # (0.37.1b5) the template marks a page sends are a change too (they made the template watch's file again)
    marks = await _ask(ws, {"type": "functions_board/template_watch_marks", "marks": {"sensor|binary_sensor.x": "abc"}})
    assert not marks["success"] and marks["error"]["code"] == "not_set_up", marks
    # reading still answers (it changes nothing)
    got = await _ask(ws, {"type": "functions_board/get"})
    assert got["success"] and got["result"]["data"]["functions"] == ["garage"]


async def test_deleted_with_its_data_deleted(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    """Delete: every store under the integration's name goes, the copy of the page's files too, and the integration
    added back before a restart starts afresh."""
    entry = await _setup(hass, {"on_delete": "delete"})
    ws = await hass_ws_client(hass)
    await _keep_some(hass, ws, freezer)
    assert any(k.startswith(f"{DOMAIN}.versions.") for k in hass_storage)
    cache = Path(hass.config.cache_path(DOMAIN))
    assert cache.is_dir()
    # a change written shortly, still waiting when the integration is deleted
    assert (await _ask(ws, {"type": "functions_board/set_layout", "label": "garage", "layout": {"nodes": {"automation.a": {"x": 5, "y": 5}}}}))["success"]
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    freezer.tick(600)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _ours(hass_storage) == []
    assert not cache.exists()
    # added back: nothing of before, and the page served again
    entry2 = await _setup(hass)
    ws = await hass_ws_client(hass)
    got = await _ask(ws, {"type": "functions_board/get"})
    assert got["success"] and not got["result"]["data"].get("functions") and not got["result"]["data"].get("layouts")
    assert (await _ask(ws, {"type": "functions_board/versions", "label": "garage"}))["result"]["versions"] == []
    assert (await _ask(ws, {"type": "functions_board/checks", "label": "garage"}))["result"]["checks"] == []
    assert (await _ask(ws, {"type": "functions_board/snapshots"}))["result"]["snapshots"] == []
    assert entry2.state.value == "loaded"
    url = hass.data["frontend_panels"]["functions"].config["_panel_custom"]["module_url"]
    client_file = cache / url.split("/")[2] / "functions-board.js"
    assert client_file.is_file()


async def test_kept_data_stays_when_only_unloaded(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    """Delete is about deleting: turning the integration off (unloading it) or reloading it keeps everything."""
    entry = await _setup(hass, {"on_delete": "delete"})
    ws = await hass_ws_client(hass)
    await _keep_some(hass, ws, freezer)
    before = _ours(hass_storage)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert _ours(hass_storage) == before
    got = await _ask(ws, {"type": "functions_board/get"})
    assert got["result"]["data"]["functions"] == ["garage"]


async def test_deleted_with_what_an_earlier_version_kept(hass: HomeAssistant, hass_storage, freezer) -> None:
    """Delete takes every store, also those this run never opened (snapshots are read when first asked for, a
    function's versions when first shown): here, all that 0.36 kept."""
    import json  # noqa: PLC0415

    old = json.loads((Path(__file__).parent / "fixtures" / "storage_0_36.json").read_text())
    hass_storage.update(old)
    kept = _ours(hass_storage)
    assert {f"{DOMAIN}.snapshots", f"{DOMAIN}.snapshots.items"} <= set(kept) and any(k.startswith(f"{DOMAIN}.versions.") for k in kept)
    entry = await _setup(hass, {"on_delete": "delete"})
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    freezer.tick(600)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _ours(hass_storage) == []


async def test_a_version_save_waiting_for_the_lock_cant_bring_deleted_data_back(hass, hass_ws_client, hass_storage):
    """(0.37.2, a review: R2) a save admitted before the integration was deleted ("Delete it"), waiting for the versions'
    lock, finishes before the files are removed (removal waits for the lock) or writes nothing: never back after."""
    import asyncio

    from custom_components.functions_board import DATA_KEY
    from custom_components.functions_board.versions import Versions

    entry = await _setup(hass, {"on_delete": "delete"})
    ws = await hass_ws_client(hass)
    versions = hass.data[DATA_KEY].versions

    async def save(name):
        return await _ask(ws, {"type": "functions_board/version_save", "label": "garage", "name": name, "snapshot": SNAP})

    assert (await save("Old"))["success"]
    lock = versions.store.lock
    async with lock:
        # (another function's: its file isn't made before the removal, and isn't made after)
        pending = asyncio.create_task(_ask(ws, {"type": "functions_board/version_save", "label": "porch", "name": "Winter", "snapshot": SNAP}))
        async with asyncio.timeout(3):
            while not lock._waiters:
                await asyncio.sleep(0)
        removal = asyncio.create_task(hass.config_entries.async_remove(entry.entry_id))
        async with asyncio.timeout(5):
            while not hass.data[DATA_KEY].removed and not removal.done():
                await asyncio.sleep(0)
        await asyncio.wait({removal}, timeout=1)
    await asyncio.wait_for(asyncio.gather(pending, removal), 10)
    await hass.async_block_till_done()
    fresh = Versions(hass)
    await fresh.async_load()
    assert not fresh.list("garage") and not fresh.list("porch")
    assert not _ours(hass_storage)


async def test_a_version_save_between_its_writes_cant_bring_deleted_data_back(hass, hass_ws_client, hass_storage):
    """(0.37.2, R2) the same, paused between taking the lock and writing its function's file: the removal closes the
    files, and the write after is refused (the save says it couldn't be kept)."""
    import asyncio

    from custom_components.functions_board import DATA_KEY
    from custom_components.functions_board.storage import Kept
    from custom_components.functions_board.versions import Versions

    entry = await _setup(hass, {"on_delete": "delete"})
    ws = await hass_ws_client(hass)
    assert (await _ask(ws, {"type": "functions_board/version_save", "label": "garage", "name": "Old", "snapshot": SNAP}))["success"]
    gate, reached = asyncio.Event(), asyncio.Event()
    real = Kept.save_now

    async def held(self, data):
        if ".versions." in self.key and not reached.is_set():
            reached.set()
            await gate.wait()
        return await real(self, data)

    Kept.save_now = held
    try:
        pending = asyncio.create_task(_ask(ws, {"type": "functions_board/version_save", "label": "garage", "name": "Winter", "snapshot": SNAP}))
        async with asyncio.timeout(3):
            await reached.wait()
        removal = asyncio.create_task(hass.config_entries.async_remove(entry.entry_id))
        async with asyncio.timeout(5):
            while not hass.data[DATA_KEY].removed:
                await asyncio.sleep(0)
        await asyncio.sleep(0.05)
        gate.set()
        answer = await asyncio.wait_for(pending, 10)
        await asyncio.wait_for(removal, 10)
    finally:
        Kept.save_now = real
    await hass.async_block_till_done()
    fresh = Versions(hass)
    await fresh.async_load()
    assert not fresh.list("garage")
    assert not _ours(hass_storage)
    assert not answer["success"] or answer["result"] is not None


async def test_a_closed_store_writes_nothing(hass, hass_storage):
    """(0.37.2, R2) a store closed with the integration's data refuses a write at once and drops one asked for later;
    Versions writes no function's file for it (a store made after the removal is one it never saw)."""
    from custom_components.functions_board.storage import Kept, WriteFailed
    from custom_components.functions_board.versions import Versions

    kept = Kept(hass, "checks")
    await kept.close()
    try:
        await kept.save_now({"x": 1})
        refused = False
    except WriteFailed:
        refused = True
    kept.save(lambda: {"x": 2}, delay=0)
    await hass.async_block_till_done()
    assert refused and "functions_board.checks" not in hass_storage
    vs = Versions(hass)
    await vs.async_load()
    await vs.store.close()
    _, problem = await vs.add("porch", "Winter", "", "u", SNAP, print_="p")
    await hass.async_block_till_done()
    assert problem and not _ours(hass_storage)
