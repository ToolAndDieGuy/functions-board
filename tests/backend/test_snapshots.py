"""Snapshots of the whole home (0.22.0): parts from the board, what Home Assistant holds, items kept once, the same
automatic one not kept twice, the limits, only an admin, and never in the diagnostics."""

from __future__ import annotations

import json

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component

from custom_components.functions_board import snapshots as snapmod


async def _ready(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()


AUTO = {"automation:automation.garage_left_open": {"dom": "automation", "entity_id": "automation.garage_left_open", "id": "1001", "cfg": {"id": "1001", "alias": "Garage left open", "triggers": []}}}
HELPER = {"helper:input_boolean:guest_mode": {"dom": "input_boolean", "id": "guest_mode", "cfg": {"name": "Guest mode"}}}


async def _take(ws, items, reason="open", **more):
    token = None
    if items:
        await ws.send_json_auto_id({"type": "functions_board/snapshot_part", "items": items})
        res = await ws.receive_json()
        assert res["success"], res
        token = res["result"]["token"]
    msg = {"type": "functions_board/snapshot_take", "reason": reason, **more}
    if token:
        msg["token"] = token
    await ws.send_json_auto_id(msg)
    return await ws.receive_json()


async def test_snapshot_taken_with_what_home_assistant_holds(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """The board's items and the integration's own (labels, the registry settings of what's covered, the board's
    data) are kept; get gives them back."""
    await _ready(hass)
    label = lr.async_get(hass).async_create("Garage", icon="mdi:garage")
    ents = er.async_get(hass)
    ents.async_get_or_create("automation", "automation", "1001", suggested_object_id="garage_left_open")
    ents.async_update_entity("automation.garage_left_open", labels={label.label_id}, name="Left open")
    ws = await hass_ws_client(hass)
    res = await _take(ws, {**AUTO, **HELPER})
    assert res["success"], res
    snap = res["result"]["snapshot"]
    assert res["result"]["stored"] is True and snap["reason"] == "open"
    assert snap["kinds"]["automation"] == 1 and snap["kinds"]["helper"] == 1 and snap["kinds"]["label"] == 1 and snap["kinds"]["board"] == 2
    await ws.send_json_auto_id({"type": "functions_board/snapshot_get", "snapshot_id": snap["id"]})
    got = (await ws.receive_json())["result"]
    assert got["items"]["automation:automation.garage_left_open"]["cfg"]["alias"] == "Garage left open"
    assert got["items"][f"label:{label.label_id}"]["name"] == "Garage"
    e = got["items"]["entity:automation.garage_left_open"]
    assert e["name"] == "Left open" and e["labels"] == [label.label_id] and e["unique_id"] == "1001"
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    listed = (await ws.receive_json())["result"]["snapshots"]
    assert [s["id"] for s in listed] == [snap["id"]] and "items" not in listed[0]


async def test_same_automatic_snapshot_not_kept_twice_and_items_kept_once(hass: HomeAssistant, hass_ws_client) -> None:
    """Nothing changed: an automatic snapshot isn't kept again. A small change: a new snapshot, the unchanged items
    shared with the old one."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    first = (await _take(ws, {**AUTO, **HELPER}))["result"]
    again = (await _take(ws, {**HELPER, **AUTO}, reason="write", what="automation.save"))["result"]
    assert again["stored"] is False and again["snapshot"]["id"] == first["snapshot"]["id"]
    changed = {"automation:automation.garage_left_open": {**AUTO["automation:automation.garage_left_open"], "cfg": {"id": "1001", "alias": "Renamed"}}}
    third = (await _take(ws, {**changed, **HELPER}, reason="write", what="automation.save"))["result"]
    assert third["stored"] is True and third["snapshot"]["cause"] == "automation.save"
    snaps = hass.data["functions_board"].snapshots
    blobs = snaps.blobs.data
    m1, m3 = blobs["maps"][first["snapshot"]["id"]], blobs["maps"][third["snapshot"]["id"]]
    assert m1["helper:input_boolean:guest_mode"] == m3["helper:input_boolean:guest_mode"]
    assert m1["automation:automation.garage_left_open"] != m3["automation:automation.garage_left_open"]
    assert len(blobs["items"]) == len(set(m1.values()) | set(m3.values()))


async def test_named_snapshots_kept_even_when_the_same(hass: HomeAssistant, hass_ws_client) -> None:
    """A snapshot asked for by name is kept even when nothing changed."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await _take(ws, AUTO)
    named = (await _take(ws, AUTO, reason="named", name="Before the rewiring", desc="Garage only"))["result"]
    assert named["stored"] is True and named["snapshot"]["name"] == "Before the rewiring"


async def test_old_automatic_snapshots_go_and_their_items_with_them(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """Past the limit the oldest automatic snapshots go; named ones stay; items nothing holds go too."""
    monkeypatch.setattr(snapmod, "MAX_SNAP_AUTO", 3)
    await _ready(hass)
    ws = await hass_ws_client(hass)
    named = (await _take(ws, AUTO, reason="named", name="Keep me"))["result"]["snapshot"]["id"]
    ids = []
    for n in range(5):
        item = {"helper:input_boolean:guest_mode": {"dom": "input_boolean", "id": "guest_mode", "cfg": {"name": f"Guest {n}"}}}
        ids.append((await _take(ws, item))["result"]["snapshot"]["id"])
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == [named, *ids[-3:]]
    blobs = hass.data["functions_board"].snapshots.blobs.data
    used = {h for m in blobs["maps"].values() for h in m.values()}
    assert set(blobs["items"]) == used


async def test_one_that_does_not_fit_leaves_the_kept_ones_alone(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """(0.22.2) A new snapshot too large for what's left is refused as full, and the snapshots already kept stay,
    in memory and on disk: the automatic ones weren't let go to make room for one that's then not kept."""
    monkeypatch.setattr(snapmod, "MAX_SNAPS_BYTES", 4000)
    await _ready(hass)
    ws = await hass_ws_client(hass)
    ids = []
    for n in range(3):
        item = {"helper:input_boolean:guest_mode": {"dom": "input_boolean", "id": "guest_mode", "cfg": {"name": f"Guest {n}"}}}
        ids.append((await _take(ws, item))["result"]["snapshot"]["id"])
    store = hass.data["functions_board"].snapshots
    items_before = set(store.blobs.data["items"])
    big = {"script:script.big": {"dom": "script", "entity_id": "script.big", "id": "big", "cfg": {"alias": "x" * 6000}}}
    res = await _take(ws, big)
    assert not res["success"] and "full" in json.dumps(res["error"]), res
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == ids
    assert set(store.blobs.data["items"]) == items_before
    assert set(store.blobs.data["maps"]) == set(ids)


async def test_what_the_board_may_send(hass: HomeAssistant, hass_ws_client) -> None:
    """Only automations, scripts, scenes and the helpers made in the UI, under keys that match what they are; an
    unknown token is refused, as is one another user started."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    for items in ({"light:light.kitchen": {}}, {"automation:script.x": {}}, {"helper:sensor:x": {}}, {"script:script.x": "not an object"}):
        await ws.send_json_auto_id({"type": "functions_board/snapshot_part", "items": items})
        res = await ws.receive_json()
        assert not res["success"], items
    await ws.send_json_auto_id({"type": "functions_board/snapshot_take", "reason": "open", "token": "nope"})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "unknown_token"
    snaps = hass.data["functions_board"].snapshots
    token, _ = snaps.add_part("someone-else", None, AUTO)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_take", "reason": "open", "token": token})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "unknown_token"


async def test_one_item_too_large_is_refused(hass: HomeAssistant, hass_ws_client) -> None:
    """One item is at most 1 MB."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    big = {"script:script.big": {"dom": "script", "entity_id": "script.big", "id": "big", "cfg": {"description": "x" * 1_100_000}}}
    await ws.send_json_auto_id({"type": "functions_board/snapshot_part", "items": big})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "item_too_large"


async def test_snapshots_need_an_admin(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token) -> None:
    """None of the snapshot commands answer anyone but an admin."""
    await _ready(hass)
    ws = await hass_ws_client(hass, hass_read_only_access_token)
    for msg in ({"type": "functions_board/snapshots"}, {"type": "functions_board/snapshot_get", "snapshot_id": "x"}, {"type": "functions_board/snapshot_part", "items": AUTO}, {"type": "functions_board/snapshot_take", "reason": "open"}, {"type": "functions_board/snapshot_current"}):
        await ws.send_json_auto_id(msg)
        res = await ws.receive_json()
        assert not res["success"] and res["error"]["code"] == "unauthorized", msg


async def test_snapshots_never_in_the_diagnostics(hass: HomeAssistant, hass_ws_client) -> None:
    """A snapshot is the whole home's config: none of it is in the diagnostics file, anonymized or not."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    canary = {"script:script.canary": {"dom": "script", "entity_id": "script.canary", "id": "canary", "cfg": {"alias": "SNAPSHOT-CANARY-7731"}}}
    assert (await _take(ws, canary))["success"]
    for anonymise in (True, False):
        await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": anonymise})
        res = await ws.receive_json()
        assert res["success"], res
        assert "SNAPSHOT-CANARY-7731" not in json.dumps(res["result"])


async def test_what_is_there_now_is_read_and_not_kept(hass: HomeAssistant, hass_ws_client) -> None:
    """A restore compares a snapshot with what the integration would add now: the same items, nothing kept."""
    await _ready(hass)
    label = lr.async_get(hass).async_create("Garage")
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_current", "entity_ids": []})
    res = await ws.receive_json()
    assert res["success"] and res["result"]["items"][f"label:{label.label_id}"]["name"] == "Garage" and "board:data" in res["result"]["items"]
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    assert (await ws.receive_json())["result"]["snapshots"] == []
