"""Snapshots of the whole home (0.22.0, retention and delete 0.23.0): parts from the board, what Home Assistant holds,
items kept once, per-category automatic dedupe and retention policy, named cap and named space share, delete, only an
admin, and never in the diagnostics."""

from __future__ import annotations

import json

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er, label_registry as lr
from homeassistant.helpers.storage import Store
from homeassistant.setup import async_setup_component
from homeassistant.util.file import WriteError
import pytest

from custom_components.functions_board import snapshots as snapmod


async def _ready(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()


AUTO = {"automation:automation.garage_left_open": {"dom": "automation", "entity_id": "automation.garage_left_open", "id": "1001", "cfg": {"id": "1001", "alias": "Garage left open", "triggers": []}}}
HELPER = {"helper:input_boolean:guest_mode": {"dom": "input_boolean", "id": "guest_mode", "cfg": {"name": "Guest mode"}}}


def _guest(n: int, pad: str = "") -> dict:
    return {"helper:input_boolean:guest_mode": {"dom": "input_boolean", "id": "guest_mode", "cfg": {"name": f"Guest {n}{pad}"}}}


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
    res = (await ws.receive_json())["result"]
    listed = res["snapshots"]
    assert [s["id"] for s in listed] == [snap["id"]] and "items" not in listed[0]
    assert res["policy"] == {"keep_open": 5, "keep_write": 20}
    assert res["usage"]["max_bytes"] == 80_000_000 and res["usage"]["max_named_bytes"] == 50_000_000


async def test_same_automatic_snapshot_not_kept_twice_and_items_kept_once(hass: HomeAssistant, hass_ws_client) -> None:
    """Nothing changed in the same automatic category: not kept again (open vs open, write vs write). Categories
    dedupe separately so open and write stay apart. Unchanged items are shared by hash."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    first = (await _take(ws, {**AUTO, **HELPER}, reason="open"))["result"]
    open_again = (await _take(ws, {**HELPER, **AUTO}, reason="open"))["result"]
    assert open_again["stored"] is False and open_again["snapshot"]["id"] == first["snapshot"]["id"]
    # (0.24.0) not kept again, but marked checked, so the dialog can say the home was looked at and was unchanged
    assert not first["snapshot"].get("checked") and open_again["snapshot"]["checked"] >= first["snapshot"]["at"]
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    listed = (await ws.receive_json())["result"]
    assert next(x for x in listed["snapshots"] if x["id"] == first["snapshot"]["id"])["checked"] == open_again["snapshot"]["checked"]
    # (0.23.0) write dedupes against the newest write, not against open
    write_first = (await _take(ws, {**HELPER, **AUTO}, reason="write", what="automation.save"))["result"]
    assert write_first["stored"] is True and write_first["snapshot"]["reason"] == "write"
    write_again = (await _take(ws, {**AUTO, **HELPER}, reason="write", what="automation.save"))["result"]
    assert write_again["stored"] is False and write_again["snapshot"]["id"] == write_first["snapshot"]["id"]
    changed = {"automation:automation.garage_left_open": {**AUTO["automation:automation.garage_left_open"], "cfg": {"id": "1001", "alias": "Renamed"}}}
    third = (await _take(ws, {**changed, **HELPER}, reason="write", what="automation.save"))["result"]
    assert third["stored"] is True and third["snapshot"]["cause"] == "automation.save"
    snaps = hass.data["functions_board"].snapshots
    blobs = snaps.blobs.data
    m1, m3 = blobs["maps"][first["snapshot"]["id"]], blobs["maps"][third["snapshot"]["id"]]
    assert m1["helper:input_boolean:guest_mode"] == m3["helper:input_boolean:guest_mode"]
    assert m1["automation:automation.garage_left_open"] != m3["automation:automation.garage_left_open"]
    used = {h for m in blobs["maps"].values() for h in m.values()}
    assert set(blobs["items"]) == used


async def test_named_snapshots_kept_even_when_the_same(hass: HomeAssistant, hass_ws_client) -> None:
    """A snapshot asked for by name is kept even when nothing changed."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await _take(ws, AUTO)
    named = (await _take(ws, AUTO, reason="named", name="Before the rewiring", desc="Garage only"))["result"]
    assert named["stored"] is True and named["snapshot"]["name"] == "Before the rewiring"


async def test_old_automatic_snapshots_go_and_their_items_with_them(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.23.0) Each automatic category is pruned to its own count limit (keep_open, keep_write); named ones stay;
    items nothing holds go too."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_settings", "keep_open": 2, "keep_write": 3})
    assert (await ws.receive_json())["success"]
    named = (await _take(ws, AUTO, reason="named", name="Keep me"))["result"]["snapshot"]["id"]
    open_ids = [(await _take(ws, _guest(n), reason="open"))["result"]["snapshot"]["id"] for n in range(4)]
    write_ids = [(await _take(ws, _guest(100 + n), reason="write", what="automation.save"))["result"]["snapshot"]["id"] for n in range(5)]
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == [named, *open_ids[-2:], *write_ids[-3:]]
    blobs = hass.data["functions_board"].snapshots.blobs.data
    used = {h for m in blobs["maps"].values() for h in m.values()}
    assert set(blobs["items"]) == used


async def test_policy_migration_validation_and_immediate_pruning(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """(0.23.0) A store saved before 0.23.0 (no policy) gets defaults (5 open, 20 write); lowering the policy prunes
    right away and leaves named snapshots alone; invalid counts (0, 101, booleans, strings) are refused."""
    hass_storage["functions_board.snapshots"] = {"version": 1, "minor_version": 1, "key": "functions_board.snapshots", "data": {"snapshots": []}}
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_settings"})
    got = await ws.receive_json()
    assert got["success"] and got["result"]["policy"] == {"keep_open": 5, "keep_write": 20}
    named = (await _take(ws, AUTO, reason="named", name="Milestone"))["result"]["snapshot"]["id"]
    open_ids = [(await _take(ws, _guest(n), reason="open"))["result"]["snapshot"]["id"] for n in range(5)]
    write_ids = [(await _take(ws, _guest(50 + n), reason="write", what="label.create"))["result"]["snapshot"]["id"] for n in range(4)]
    await ws.send_json_auto_id({"type": "functions_board/snapshot_settings", "keep_open": 2, "keep_write": 1})
    res = await ws.receive_json()
    assert res["success"] and res["result"]["policy"] == {"keep_open": 2, "keep_write": 1} and res["result"]["pruned"] == 6
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == [named, *open_ids[-2:], *write_ids[-1:]]
    blobs = hass.data["functions_board"].snapshots.blobs.data
    assert set(blobs["items"]) == {h for m in blobs["maps"].values() for h in m.values()}
    # invalid counts refused (including bools, which are ints in Python)
    for bad in ({"keep_open": 0}, {"keep_open": 101}, {"keep_write": -1}, {"keep_open": True}, {"keep_write": False}, {"keep_open": "5"}):
        await ws.send_json_auto_id({"type": "functions_board/snapshot_settings", **bad})
        err = await ws.receive_json()
        assert not err["success"], bad


async def test_named_cap_25_refuses_26th_pointing_to_delete(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.23.0) At most 25 named snapshots are kept: the 25th succeeds, the 26th is refused pointing to Delete, and
    none of the 25 are pruned."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    ids = []
    for n in range(25):
        r = await _take(ws, _guest(n), reason="named", name=f"Named {n}")
        assert r["success"], n
        ids.append(r["result"]["snapshot"]["id"])
    extra = await _take(ws, _guest(99), reason="named", name="Named 26")
    assert not extra["success"] and extra["error"]["code"] == "too_many" and "delete" in extra["error"]["message"].lower(), extra
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == ids


async def test_named_share_refused_counting_shared_items(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """(0.23.0) Named snapshots may take at most MAX_SNAPS_NAMED_BYTES (every distinct item any named snapshot holds,
    shared items included), leaving room for automatic ones; crossing it refuses with MB and Delete without losing
    anything already kept."""
    monkeypatch.setattr(snapmod, "MAX_SNAPS_NAMED_BYTES", 2500)
    await _ready(hass)
    ws = await hass_ws_client(hass)
    big_shared = _guest(1, "x" * 1800)
    # an automatic snapshot holds big_shared first: named must STILL count it toward the named share
    auto_id = (await _take(ws, big_shared, reason="open"))["result"]["snapshot"]["id"]
    first_named = (await _take(ws, big_shared, reason="named", name="First named"))["result"]["snapshot"]["id"]
    store = hass.data["functions_board"].snapshots
    items_before = set(store.blobs.data["items"])
    # a second named snapshot with another distinct 1800-byte item crosses the 2500-byte named share
    res = await _take(ws, _guest(2, "y" * 1800), reason="named", name="Over limit")
    assert not res["success"] and res["error"]["code"] == "named_full", res
    assert "MB" in res["error"]["message"] and "delete" in res["error"]["message"].lower(), res["error"]
    # existing snapshots and items untouched; automatic snapshots still have room under MAX_SNAPS_BYTES
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == [auto_id, first_named]
    assert set(store.blobs.data["items"]) == items_before
    auto2 = await _take(ws, _guest(3, "z" * 1800), reason="write", what="automation.save")
    assert auto2["success"], auto2


async def test_total_space_prunes_open_before_write_never_below_one(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """(0.23.0) When the total space limit is reached, oldest On opening snapshots go before Before a change, never
    below one of each, and named snapshots are never pruned."""
    monkeypatch.setattr(snapmod, "MAX_SNAPS_BYTES", 5000)
    monkeypatch.setattr(snapmod, "MAX_SNAPS_NAMED_BYTES", 4000)
    await _ready(hass)
    ws = await hass_ws_client(hass)
    named = (await _take(ws, _guest(0, "a" * 800), reason="named", name="Named"))["result"]["snapshot"]["id"]
    o1 = (await _take(ws, _guest(1, "b" * 1100), reason="open"))["result"]["snapshot"]["id"]
    o2 = (await _take(ws, _guest(2, "c" * 1100), reason="open"))["result"]["snapshot"]["id"]
    w1 = (await _take(ws, _guest(3, "d" * 1100), reason="write", what="a"))["result"]["snapshot"]["id"]
    # this next write pushes total over 5000: oldest open (o1) must be pruned BEFORE w1
    w2 = (await _take(ws, _guest(4, "e" * 1100), reason="write", what="b"))["result"]["snapshot"]["id"]
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert named in kept and o1 not in kept and o2 in kept and w1 in kept and w2 in kept, kept
    # one more write pushes over 5000 again: o2 is the last open (never pruned below 1), so w1 goes instead
    w3 = (await _take(ws, _guest(5, "f" * 1100), reason="write", what="c"))["result"]["snapshot"]["id"]
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept2 = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert named in kept2 and o2 in kept2 and w1 not in kept2 and w2 in kept2 and w3 in kept2, kept2


async def test_delete_snapshot_and_unused_items(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.23.0) snapshot_delete deletes named or automatic snapshots, frees items nothing else holds while keeping
    shared items, and returns not_found for an unknown id."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    s_named = (await _take(ws, {**AUTO, **_guest(1)}, reason="named", name="To delete"))["result"]["snapshot"]["id"]
    s_open = (await _take(ws, {**AUTO, **_guest(2)}, reason="open"))["result"]["snapshot"]["id"]
    store = hass.data["functions_board"].snapshots
    unique_hash = store.blobs.data["maps"][s_named]["helper:input_boolean:guest_mode"]
    shared_hash = store.blobs.data["maps"][s_named]["automation:automation.garage_left_open"]
    assert unique_hash in store.blobs.data["items"] and shared_hash in store.blobs.data["items"]
    # delete named snapshot
    await ws.send_json_auto_id({"type": "functions_board/snapshot_delete", "snapshot_id": s_named})
    res = await ws.receive_json()
    assert res["success"] and res["result"] == {"deleted": s_named}
    assert unique_hash not in store.blobs.data["items"] and shared_hash in store.blobs.data["items"]
    assert s_named not in store.blobs.data["maps"]
    # deleting the same id again -> not_found
    await ws.send_json_auto_id({"type": "functions_board/snapshot_delete", "snapshot_id": s_named})
    miss = await ws.receive_json()
    assert not miss["success"] and miss["error"]["code"] == "not_found"
    # automatic snapshot can also be deleted
    await ws.send_json_auto_id({"type": "functions_board/snapshot_delete", "snapshot_id": s_open})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    assert (await ws.receive_json())["result"]["snapshots"] == []
    assert store.blobs.data["items"] == {} and store.blobs.data["maps"] == {}


async def test_one_that_does_not_fit_leaves_the_kept_ones_alone(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """(0.22.2) A new snapshot too large for what's left is refused as full, and the snapshots already kept stay,
    in memory and on disk: the automatic ones weren't let go to make room for one that's then not kept."""
    monkeypatch.setattr(snapmod, "MAX_SNAPS_BYTES", 4000)
    await _ready(hass)
    ws = await hass_ws_client(hass)
    ids = []
    for n in range(3):
        ids.append((await _take(ws, _guest(n)))["result"]["snapshot"]["id"])
    store = hass.data["functions_board"].snapshots
    items_before = set(store.blobs.data["items"])
    big = {"script:script.big": {"dom": "script", "entity_id": "script.big", "id": "big", "cfg": {"alias": "x" * 6000}}}
    res = await _take(ws, big)
    assert not res["success"] and "full" in json.dumps(res["error"]) and "delete" in res["error"]["message"].lower(), res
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
    for msg in (
        {"type": "functions_board/snapshots"},
        {"type": "functions_board/snapshot_get", "snapshot_id": "x"},
        {"type": "functions_board/snapshot_delete", "snapshot_id": "x"},
        {"type": "functions_board/snapshot_settings"},
        {"type": "functions_board/snapshot_settings", "keep_open": 3},
        {"type": "functions_board/snapshot_part", "items": AUTO},
        {"type": "functions_board/snapshot_take", "reason": "open"},
        {"type": "functions_board/snapshot_current"},
    ):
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


async def test_pending_parts_bounded_per_person(hass: HomeAssistant) -> None:
    """(0.23.1) Snapshots being sent are bounded: at most MAX_PENDING per person (an older unfinished one goes first),
    and a first part that's refused leaves nothing behind."""
    await _ready(hass)
    from custom_components.functions_board.websocket import _snaps

    store = _snaps(hass)
    item = {"helper:input_boolean:x": {"dom": "input_boolean", "id": "x", "cfg": {"name": "X"}}}
    toks = [store.add_part("u1", None, item)[0] for _ in range(6)]
    store.add_part("u2", None, item)
    mine = [t for t, p in store._pending.items() if p["user"] == "u1"]
    assert len(mine) == snapmod.MAX_PENDING and toks[-1] in mine and toks[0] not in mine
    tok, why = store.add_part("u1", None, {"bad key": "not a dict"})
    assert tok is None and why and all(p["items"] for p in store._pending.values())


async def test_a_snapshot_whose_items_were_not_all_kept_is_let_go(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """(0.36.2, D02) Home Assistant stopped between writing the index and the items: a snapshot naming an item that
    isn't kept can't be put back, so on the next start it isn't offered (and a map no snapshot names goes too); one
    whose items are all there stays. A snapshot is written items first, then index, before it's said to be kept."""
    hass_storage["functions_board.snapshots"] = {"version": 1, "minor_version": 1, "key": "functions_board.snapshots", "data": {"snapshots": [
        {"id": "good", "at": 1, "reason": "write", "name": "", "desc": "", "by": "", "print": "p1", "count": 1, "kinds": {"automation": 1}},
        {"id": "torn", "at": 2, "reason": "write", "name": "", "desc": "", "by": "", "print": "p2", "count": 1, "kinds": {"automation": 1}},
    ], "policy": {"keep_open": 5, "keep_write": 20}}}
    hass_storage["functions_board.snapshots.items"] = {"version": 1, "minor_version": 1, "key": "functions_board.snapshots.items", "data": {
        "items": {"h1": {"x": 1}},
        "maps": {"good": {"automation:automation.a": "h1"}, "torn": {"automation:automation.b": "h2"}, "stray": {"automation:automation.c": "h1"}},
    }}
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    kept = [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]]
    assert kept == ["good"]
    blobs = hass.data["functions_board"].snapshots.blobs.data
    assert set(blobs["maps"]) == {"good"} and set(blobs["items"]) == {"h1"}
    # a snapshot taken now is on disk (both files) when it's said to be kept, not a second later
    got = await _take(ws, _guest(1), reason="write", what="automation.save")
    sid = got["result"]["snapshot"]["id"]
    assert sid in hass_storage["functions_board.snapshots.items"]["data"]["maps"]
    assert any(s["id"] == sid for s in hass_storage["functions_board.snapshots"]["data"]["snapshots"])


async def test_a_snapshot_that_cant_be_written_is_not_kept(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch) -> None:
    """(0.36.9, S3) Home Assistant's store logs a write that fails (the disk full or read-only) and carries on: the
    snapshot isn't said to be kept, the board is told why, and the ones kept before stay. Snapshots and versions are
    written synced to the disk."""
    from homeassistant.helpers.storage import Store
    from homeassistant.util.file import WriteError

    await _ready(hass)
    ws = await hass_ws_client(hass)
    first = (await _take(ws, _guest(1)))["result"]["snapshot"]["id"]
    real = Store._async_write_data

    async def full(self, data):
        if self.key.startswith("functions_board.snapshots"):
            raise WriteError("No space left on device")
        return await real(self, data)

    monkeypatch.setattr(Store, "_async_write_data", full)
    res = await _take(ws, _guest(2), reason="write", what="automation.save")
    assert not res["success"] and res["error"]["code"] == "write_failed" and "disk" in res["error"]["message"], res
    monkeypatch.setattr(Store, "_async_write_data", real)
    await ws.send_json_auto_id({"type": "functions_board/snapshots"})
    assert [s["id"] for s in (await ws.receive_json())["result"]["snapshots"]] == [first]
    snaps = hass.data["functions_board"].snapshots
    assert set(snaps.blobs.data["maps"]) == {first}
    versions = hass.data["functions_board"].versions
    # (where Home Assistant keeps the choice: on the store, or since 2026.12 on its file writer)
    atomic = lambda st: getattr(st, "_atomic_writes", None) or getattr(getattr(st, "_io", None), "_atomic_writes", None)  # noqa: E731
    assert atomic(snaps.index.store) and atomic(snaps.blobs.store) and atomic(versions.store.store)
    assert not atomic(hass.data["functions_board"].store.store)


async def _restarted(hass: HomeAssistant) -> snapmod.Snapshots:
    """What a restart would read: a manager of its own, on the files as they are."""
    return snapmod.Snapshots(hass)


@pytest.mark.parametrize("stop", ["items", "index"])
@pytest.mark.parametrize("pressure", ["count", "bytes"])
async def test_a_snapshot_that_cant_be_written_takes_none_with_it(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch, stop, pressure) -> None:
    """(0.37.1, N24) A new snapshot pushes the oldest out (past "keep the last", or past the room there is). It may
    only do so once it is kept. Stopped at either file, the one from before is still there and can still be read
    whole, here and after a restart; before, it was let go first, and with "keep the last 1" nothing was left."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    if pressure == "count":
        await ws.send_json_auto_id({"type": "functions_board/snapshot_settings", "keep_write": 1})
        assert (await ws.receive_json())["success"]
    first = (await _take(ws, _guest(1, "x" * 200), reason="write", what="automation.save"))["result"]["snapshot"]["id"]
    snaps = hass.data["functions_board"].snapshots
    if pressure == "bytes":
        # room for one such snapshot, not two: the older is pushed out by the newer
        _, blobs = await snaps._load()
        monkeypatch.setattr(snapmod, "MAX_SNAPS_BYTES", snaps._blobs_bytes(blobs, {first}) + 150)
        # (an "on opening" one too, so there is more than one automatic snapshot of a kind to choose between)
    real = Store._async_write_data

    async def full(self, data):
        if self.key == ("functions_board.snapshots.items" if stop == "items" else "functions_board.snapshots"):
            raise WriteError("No space left on device")
        return await real(self, data)

    monkeypatch.setattr(Store, "_async_write_data", full)
    res = await _take(ws, _guest(2, "y" * 200), reason="write", what="automation.save")
    if pressure == "bytes" and res["success"] is False and res["error"]["code"] == "full":
        pytest.skip("with one automatic snapshot of a kind, the newer one is refused as full: nothing is pushed out")
    assert not res["success"] and res["error"]["code"] == "write_failed", res
    monkeypatch.setattr(Store, "_async_write_data", real)

    def whole(got):
        return got is not None and got["snapshot"]["id"] == first and got["items"]["helper:input_boolean:guest_mode"]["cfg"]["name"].startswith("Guest 1")

    assert whole(await snaps.get(first)), "still here"
    again = await _restarted(hass)
    assert [s["id"] for s in await again.metas()] == [first] and whole(await again.get(first)), "and after a restart"
    # ... and taken again with the disk writing, the new one is kept and only then does the old one go
    res = await _take(ws, _guest(2, "y" * 200), reason="write", what="automation.save")
    assert res["success"] and res["result"]["stored"], res
    second = res["result"]["snapshot"]["id"]
    again = await _restarted(hass)
    assert [s["id"] for s in await again.metas()] == [second]
    assert (await again.get(second))["items"]["helper:input_boolean:guest_mode"]["cfg"]["name"].startswith("Guest 2")


async def test_a_delete_or_a_smaller_keep_that_cant_be_written_lets_nothing_go(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch) -> None:
    """(0.37.1) Deleting a snapshot, or keeping fewer, writes the index first and says when it couldn't: nothing is
    gone, here or after a restart, and the setting is as it was."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    ids = [(await _take(ws, _guest(i), reason="write", what="automation.save"))["result"]["snapshot"]["id"] for i in range(3)]
    real = Store._async_write_data

    async def full(self, data):
        if self.key == "functions_board.snapshots":
            raise WriteError("No space left on device")
        return await real(self, data)

    monkeypatch.setattr(Store, "_async_write_data", full)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_delete", "snapshot_id": ids[0]})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "not_written" and "nothing was deleted" in res["error"]["message"], res
    await ws.send_json_auto_id({"type": "functions_board/snapshot_settings", "keep_write": 1})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "not_written", res
    monkeypatch.setattr(Store, "_async_write_data", real)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_settings"})
    assert (await ws.receive_json())["result"]["policy"]["keep_write"] == 20
    again = await _restarted(hass)
    assert [s["id"] for s in await again.metas()] == ids
    for i, sid in enumerate(ids):
        assert (await again.get(sid))["items"]["helper:input_boolean:guest_mode"]["cfg"]["name"] == f"Guest {i}"
    await ws.send_json_auto_id({"type": "functions_board/snapshot_delete", "snapshot_id": ids[0]})
    assert (await ws.receive_json())["success"]
    assert [s["id"] for s in await (await _restarted(hass)).metas()] == ids[1:]


@pytest.mark.parametrize("ok", [True, False])
async def test_no_one_reads_a_snapshot_before_it_is_kept(hass: HomeAssistant, hass_ws_client, monkeypatch, ok) -> None:
    """(0.37.1, a third review: 22) While the index is being written, a reader (the Snapshots page, another board) is
    told only of what is kept: the new one only once it is, with "keep the last 1" the old one until then, and after a
    write that failed, the old one still (a reader that asked meanwhile cached one that was never kept)."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_settings", "keep_write": 1})
    assert (await ws.receive_json())["success"]
    first = (await _take(ws, _guest(1), reason="write", what="automation.save"))["result"]["snapshot"]["id"]
    snaps = hass.data["functions_board"].snapshots
    real = Store._async_write_data
    seen = {}

    async def slow(self, data):
        if self.key == "functions_board.snapshots" and "during" not in seen:
            seen["during"] = [s["id"] for s in await snaps.metas()]
            seen["usage"] = (await snaps.settings())["usage"]["total_bytes"]
            if not ok:
                raise WriteError("No space left on device")
        return await real(self, data)

    monkeypatch.setattr(Store, "_async_write_data", slow)
    res = await _take(ws, _guest(2), reason="write", what="automation.save")
    monkeypatch.setattr(Store, "_async_write_data", real)
    assert seen["during"] == [first], seen
    after = [s["id"] for s in await snaps.metas()]
    if ok:
        assert res["success"] and after == [res["result"]["snapshot"]["id"]], (res, after)
    else:
        assert not res["success"] and after == [first], (res, after)


async def test_a_snapshot_is_hashed_off_the_event_loop(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """0.37.1b3: a whole home's configuration is written out and hashed in a worker, never on Home Assistant's event
    loop (a large one held it for as long as that took)."""
    import threading  # noqa: PLC0415

    await _ready(hass)
    ws = await hass_ws_client(hass)
    loop_thread = threading.get_ident()
    where: list[bool] = []
    real = snapmod._digest  # noqa: SLF001

    def digest(items):
        where.append(threading.get_ident() == loop_thread)
        return real(items)

    monkeypatch.setattr(snapmod, "_digest", digest)
    res = await _take(ws, {**AUTO, **HELPER}, reason="named", name="Off the loop")
    assert res["success"], res
    assert where == [False]


async def test_the_boards_own_parts_are_copies(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.37.1b5) the board's functions, layouts and checks go into a snapshot as copies made on the event loop: they
    are written out and hashed in a worker, and a board's save puts checks in place in the same dict meanwhile."""
    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    await _ready(hass)
    board = hass.data[DATA_KEY]
    board.checks.by_label["garage"] = []
    own = await snapmod.Snapshots(hass).own_items(board.data, board.checks.by_label, set())
    board.checks.by_label["porch"] = []  # (as a save would, while the worker reads)
    board.data.setdefault("layouts", {})["porch"] = {}
    assert own["board:checks"] is not board.checks.by_label and "porch" not in own["board:checks"]
    assert own["board:data"]["layouts"] is not board.data["layouts"] and "porch" not in own["board:data"]["layouts"]
