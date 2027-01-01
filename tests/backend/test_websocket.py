"""The storage commands: admin gate, revisions, conflicts, validation, subscriptions, size limits."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
import pytest
from homeassistant.setup import async_setup_component


async def _ready(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()


async def test_get_and_set_layout_with_revisions(hass: HomeAssistant, hass_ws_client) -> None:
    """A layout write carries the revision it was based on; a stale one gets the stored layout back."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/get"})
    res = await ws.receive_json()
    assert res["success"] and res["result"] == {"data": {}, "revs": {}, "set_up": True, "fn_rev": 0, "version": None, "parking": {}, "changed": {}}
    lay = {"nodes": {"light.a": {"x": 1, "y": 2}}, "frames": [{"id": "f1", "title": "F"}], "notes": []}
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "garage", "layout": lay, "rev": 0, "client": "a"})
    res = await ws.receive_json()
    assert res["result"] == {"rev": 1}
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "garage", "layout": {"nodes": {}}, "rev": 0, "client": "b"})
    res = await ws.receive_json()
    assert res["result"] == {"conflict": True, "rev": 1, "layout": lay}
    await ws.send_json_auto_id({"type": "functions_board/set_functions", "functions": ["garage", "garage", "morning"]})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/get"})
    res = await ws.receive_json()
    assert res["result"]["data"] == {"layouts": {"garage": lay}, "functions": ["garage", "morning"]}
    assert res["result"]["revs"] == {"garage": 1}
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "garage", "layout": None, "rev": 1})
    assert (await ws.receive_json())["result"] == {"rev": 2}
    await ws.send_json_auto_id({"type": "functions_board/get"})
    assert (await ws.receive_json())["result"]["data"]["layouts"] == {}


async def test_layout_validation(hass: HomeAssistant, hass_ws_client) -> None:
    """Positions must be numbers, ids plain, a layout under 200 KB, a label under 100 characters."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    bad = [
        {"nodes": {"a.b": {"x": "1", "y": 2}}},
        {"nodes": {"a.b": {"x": True, "y": 2}}},
        {"frames": [{"id": 'a"b'}]},
        {"notes": "x"},
        {"tools": [{"id": "a b", "type": "inject"}]},
        {"tools": {"id": "x"}},
    ]
    for layout in bad:
        await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "x", "layout": layout})
        res = await ws.receive_json()
        assert not res["success"] and res["error"]["code"] == "invalid_format", layout
    good = {"nodes": {"tool:t1": {"x": 1, "y": 2}}, "tools": [{"id": "t1", "type": "monitor", "what": "event", "topic": "my_event"}]}
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "x", "layout": good})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "x", "layout": {"big": "y" * 210_000}})
    res = await ws.receive_json()
    assert res["error"]["code"] == "too_large"
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "x" * 101, "layout": {}})
    assert not (await ws.receive_json())["success"]


async def test_subscribers_hear_changes_and_the_bus_does_not(hass: HomeAssistant, hass_ws_client) -> None:
    """Changes go to subscribed boards with the sender's client id, never to the event bus (the recorder)."""
    await _ready(hass)
    bus = []
    hass.bus.async_listen("functions_board_updated", bus.append)
    sub = await hass_ws_client(hass)
    await sub.send_json_auto_id({"type": "functions_board/subscribe"})
    assert (await sub.receive_json())["success"]
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "garage", "layout": {"nodes": {}}, "client": "abc"})
    await ws.receive_json()
    msg = await sub.receive_json()
    assert msg["type"] == "event" and msg["event"] == {"what": "layout", "label": "garage", "rev": 1, "client": "abc"}
    await hass.async_block_till_done()
    assert bus == []


async def test_whole_store_set_kept_for_migration(hass: HomeAssistant, hass_ws_client) -> None:
    """functions_board/set replaces everything (used once to move per-user data) and bumps every layout."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    data = {"v": 1, "functions": ["a"], "layouts": {"a": {"nodes": {}}, "b": {}}}
    await ws.send_json_auto_id({"type": "functions_board/set", "data": data})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/get"})
    res = (await ws.receive_json())["result"]
    assert res["data"] == data and res["revs"] == {"a": 1, "b": 1}
    await ws.send_json_auto_id({"type": "functions_board/set", "data": {"x": "y" * 2_100_000}})
    assert (await ws.receive_json())["error"]["code"] == "too_large"


async def test_non_admin_refused(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token) -> None:
    """Every command is for administrators only."""
    await _ready(hass)
    ws = await hass_ws_client(hass, hass_read_only_access_token)
    tried: set[str] = set()
    for msg in (
        {"type": "functions_board/get"},
        {"type": "functions_board/pause_state"},
        {"type": "functions_board/template_watch"},
        {"type": "functions_board/set_aside", "key": "sensor|binary_sensor.x", "level": "week"},
        {"type": "functions_board/aside"},
        {"type": "functions_board/undeployed"},
        {"type": "functions_board/undeployed_set", "entity_id": "automation.x", "draft": None, "on": None},
        {"type": "functions_board/helper_with", "entity_id": "sensor.x", "values": {}, "fields": []},
        {"type": "functions_board/early"},
        {"type": "functions_board/activity"},
        {"type": "functions_board/log", "label": "x"},
        {"type": "functions_board/log_change", "label": "x", "row": "y"},
        {"type": "functions_board/check_results", "label": "x", "rows": [{"id": "c", "of": "m", "how": "ok", "with": 0}], "sets": [{}], "answers": 1},
        {"type": "functions_board/change", "parts": [{"op": "function", "label": "x", "to": "in"}]},
        {"type": "functions_board/log_keep", "days": 30},
        {"type": "functions_board/past_events", "start": 0, "end": 1},
        {"type": "functions_board/template_watch_marks", "marks": {}},
        {"type": "functions_board/set", "data": {}},
        {"type": "functions_board/set_functions", "functions": []},
        {"type": "functions_board/set_layout", "label": "a", "layout": {}},
        {"type": "functions_board/subscribe"},
        {"type": "functions_board/sources", "entity_ids": []},
        {"type": "functions_board/checks"},
        {"type": "functions_board/set_checks", "label": "a", "checks": []},
        {"type": "functions_board/zwave_values", "device_id": "d"},
        {"type": "functions_board/nodered"},
        {"type": "functions_board/nodered_keep", "slug": "s", "groups": []},
        {"type": "functions_board/versions", "label": "a"},
        {"type": "functions_board/version_get", "label": "a", "version_id": "0" * 32},
        {"type": "functions_board/version_save", "label": "a", "name": "n", "snapshot": {}},
        {"type": "functions_board/version_edit", "label": "a", "version_id": "0" * 32},
        {"type": "functions_board/version_overwrite", "label": "a", "version_id": "0" * 32, "snapshot": {}, "print": ""},
        {"type": "functions_board/version_active", "label": "a", "version_id": "0" * 32},
        {"type": "functions_board/version_delete", "label": "a"},
        {"type": "functions_board/diagnostics", "anonymise": True},
        {"type": "functions_board/template_parse", "template": "{{ 1 }}"},
        {"type": "functions_board/template_env"},
        {"type": "functions_board/bench", "home": "h", "sets": {}, "plays": []},
        {"type": "functions_board/snapshots"},
        {"type": "functions_board/snapshot_get", "snapshot_id": "x"},
        {"type": "functions_board/snapshot_delete", "snapshot_id": "x"},
        {"type": "functions_board/snapshot_settings"},
        {"type": "functions_board/snapshot_take", "reason": "open"},
        {"type": "functions_board/snapshot_current"},
        # (0.38.0) the engine's own
        {"type": "functions_board/version_now", "label": "a"},
        {"type": "functions_board/version_plan", "label": "a", "version_id": "0" * 32},
        {"type": "functions_board/version_apply", "label": "a", "version_id": "0" * 32, "sig": "s"},
        {"type": "functions_board/version_check", "label": "a", "version_id": "0" * 32, "rows": []},
        {"type": "functions_board/version_settings", "label": "a", "extra": "park"},
        {"type": "functions_board/parked"},
        {"type": "functions_board/parked_back", "label": "a", "entity_id": "automation.a"},
        {"type": "functions_board/parked_delete", "label": "a", "entity_id": "automation.a"},
        {"type": "functions_board/kept"},
        {"type": "functions_board/kept_get", "kept_id": "0" * 32},
        {"type": "functions_board/kept_drop", "kept_id": "0" * 32},
        {"type": "functions_board/kept_restore", "kept_id": "0" * 32},
        {"type": "functions_board/yaml_copy", "label": "garage", "entity_id": "automation.x"},
        {"type": "functions_board/snapshot_plan", "snapshot_id": "x"},
        {"type": "functions_board/snapshot_apply", "snapshot_id": "x", "ticks": {}},
        {"type": "functions_board/snapshot_check", "snapshot_id": "x", "rows": []},
        {"type": "functions_board/item_delete", "entity_id": "automation.x", "cause": "item"},
        {"type": "functions_board/log_remake", "label": "x", "row": "y", "entity_id": "automation.x"},
        # (0.38.0rc7) the board's own Pause and on/off, by the engine
        {"type": "functions_board/fn_onoff", "label": "a", "what": "pause"},
        {"type": "functions_board/fn_onoff_check", "op": "x", "dir": "undo"},
        {"type": "functions_board/fn_onoff_back", "op": "x", "dir": "undo"},
        # (0.39.0b9) functions merged, by the engine
        {"type": "functions_board/fn_merge_plan", "into": "a", "from": ["b"]},
        {"type": "functions_board/fn_merge", "into": "a", "from": ["b"], "sig": "s"},
        {"type": "functions_board/fn_merge_check", "op": "x", "dir": "undo"},
        {"type": "functions_board/fn_merge_back", "op": "x", "dir": "undo"},
    ):
        tried.add(msg["type"])
        await ws.send_json_auto_id(msg)
        res = await ws.receive_json()
        assert not res["success"] and res["error"]["code"] == "unauthorized", (msg, res)
    # 0.16.2: every command the integration registers is in the list above, so a new one can't miss the admin gate
    from homeassistant.components.websocket_api import const as ws_const

    ours = {t for t in hass.data[ws_const.DOMAIN] if t.startswith("functions_board/")}
    assert ours == tried, ours ^ tried


async def test_nodered_kept_for_every_board(hass: HomeAssistant, hass_ws_client) -> None:
    """A board's Node-RED read is kept (summary only, checked) and offered to every board."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/nodered"})
    assert (await ws.receive_json())["result"] == {"kept": None}
    await ws.send_json_auto_id({"type": "functions_board/subscribe"})
    sub = (await ws.receive_json())["id"]
    group = {"id": "t1:a1", "tab": "t1", "tabLabel": "Flows", "name": "Watcher", "size": 3,
             "trig": ["light.a"], "read": [], "change": ["light.b"], "calls": [], "events": [],
             "code": "msg.payload = secret"}
    await ws.send_json_auto_id({"type": "functions_board/nodered_keep", "slug": "x_nodered", "groups": [group], "client": "a"})
    got = [await ws.receive_json(), await ws.receive_json()]
    assert any(m.get("type") == "result" and m["success"] for m in got)
    ev = next(m for m in got if m.get("type") == "event")
    assert ev["id"] == sub and ev["event"] == {"what": "nodered", "client": "a"}
    await ws.send_json_auto_id({"type": "functions_board/nodered"})
    kept = (await ws.receive_json())["result"]["kept"]
    assert kept["slug"] == "x_nodered" and kept["at"] > 0
    # nothing but the summary; a board older than 0.11.0 doesn't say whether the tab is disabled: it isn't
    assert kept["groups"] == [{**{k: v for k, v in group.items() if k != "code"}, "off": False}]
    # 0.11.0: a disabled tab's group is kept marked off; "off" must be true or false
    await ws.send_json_auto_id({"type": "functions_board/nodered_keep", "slug": "x_nodered", "groups": [{**group, "off": True}]})
    assert any(m.get("type") == "result" and m["success"] for m in [await ws.receive_json(), await ws.receive_json()])
    await ws.send_json_auto_id({"type": "functions_board/nodered"})
    assert (await ws.receive_json())["result"]["kept"]["groups"][0]["off"] is True
    await ws.send_json_auto_id({"type": "functions_board/nodered_keep", "slug": "x", "groups": [{**group, "off": "yes"}]})
    assert (await ws.receive_json())["error"]["code"] == "invalid_format"
    await ws.send_json_auto_id({"type": "functions_board/nodered_keep", "slug": "x", "groups": [{"id": 5}]})
    assert (await ws.receive_json())["error"]["code"] == "invalid_format"
    await ws.send_json_auto_id({"type": "functions_board/nodered_keep", "slug": "x", "groups": [{**group, "trig": ["a" * 200]}] * 5000})
    assert (await ws.receive_json())["error"]["code"] == "too_large"


async def test_versions_saved_listed_edited_deleted(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """0.8.0: a function's snapshots are kept by name, listed without their content, handed back whole, and limited."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/subscribe"})
    sub = (await ws.receive_json())["id"]
    snap = {"fmt": 1, "members": ["automation.a"], "items": {"automation.a": {"dom": "automation", "id": "1", "cfg": {"alias": "A", "triggers": []}}}}
    await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "garage", "name": "Winter", "desc": "shorter timer", "snapshot": snap, "client": "a"})
    got = [await ws.receive_json(), await ws.receive_json()]
    res = next(m for m in got if m.get("type") == "result")
    ev = next(m for m in got if m.get("type") == "event")
    assert res["success"] and ev["id"] == sub and ev["event"] == {"what": "versions", "label": "garage", "client": "a"}
    v = res["result"]
    assert v["name"] == "Winter" and v["desc"] == "shorter timer" and len(v["id"]) == 32 and v["size"] > 0 and "snapshot" not in v
    await ws.send_json_auto_id({"type": "functions_board/versions", "label": "garage"})
    listed = (await ws.receive_json())["result"]["versions"]
    assert [x["id"] for x in listed] == [v["id"]] and "snapshot" not in listed[0]
    await ws.send_json_auto_id({"type": "functions_board/version_get", "label": "garage", "version_id": v["id"]})
    assert (await ws.receive_json())["result"]["snapshot"] == snap
    await ws.send_json_auto_id({"type": "functions_board/version_edit", "label": "garage", "version_id": v["id"], "name": "Winter 2"})
    got = [await ws.receive_json(), await ws.receive_json()]
    assert next(m for m in got if m.get("type") == "result")["result"]["name"] == "Winter 2"
    # too big, and a bad id
    await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "garage", "name": "Big", "snapshot": {"x": "a" * 2_600_000}})
    assert (await ws.receive_json())["error"]["code"] == "too_large"
    await ws.send_json_auto_id({"type": "functions_board/version_get", "label": "garage", "version_id": "0" * 32})
    assert (await ws.receive_json())["error"]["code"] == "not_found"
    await ws.send_json_auto_id({"type": "functions_board/version_delete", "label": "garage", "version_id": v["id"]})
    got = [await ws.receive_json(), await ws.receive_json()]
    assert next(m for m in got if m.get("type") == "result")["success"]
    await ws.send_json_auto_id({"type": "functions_board/versions", "label": "garage"})
    assert (await ws.receive_json())["result"]["versions"] == []


async def test_versions_limit_and_automatic_ones_make_room(hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """0.8.0: a limit per function; one the board saves before a restore pushes out the oldest automatic one.
    (0.38.0rc20) 30 a person saved, the automatic ones aside (two here, with a limit of their own)."""
    from custom_components.functions_board import versions as vmod  # noqa: PLC0415

    await _ready(hass)
    monkeypatch.setattr(vmod, "MAX_AUTO_VERSIONS", 2)
    ws = await hass_ws_client(hass)
    for i in range(32):
        await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "f", "name": f"v{i}", "snapshot": {"i": i}, "auto": i < 2})
        assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "f", "name": "one more", "snapshot": {}})
    assert (await ws.receive_json())["error"]["code"] == "too_many"
    await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "f", "name": "Before restoring", "snapshot": {}, "auto": True})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/versions", "label": "f"})
    names = [x["name"] for x in (await ws.receive_json())["result"]["versions"]]
    assert len(names) == 32 and "v0" not in names and "v2" in names and names[-1] == "Before restoring"


async def test_versions_save_over_and_the_active_one(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """0.11.3: a version changes only when it's saved over on purpose; the one a function was last made from is kept."""
    await _ready(hass)
    ws = await hass_ws_client(hass)

    async def call(msg):
        await ws.send_json_auto_id(msg)
        return await ws.receive_json()

    good = (await call({"type": "functions_board/version_save", "label": "f", "name": "Good", "snapshot": {"n": 1}, "print": "p1"}))["result"]
    listed = (await call({"type": "functions_board/versions", "label": "f"}))["result"]
    assert listed["active"] == {"id": good["id"], "print": "p1"}, "a version saved from what's there is the active one"
    bad = (await call({"type": "functions_board/version_save", "label": "f", "name": "Throwaway", "snapshot": {"n": 2}, "print": "p2"}))["result"]
    # a backup taken on the way doesn't become the active one
    await call({"type": "functions_board/version_save", "label": "f", "name": "Before", "snapshot": {"n": 3}, "print": "p3", "auto": True})
    assert (await call({"type": "functions_board/versions", "label": "f"}))["result"]["active"]["id"] == bad["id"]
    # made active again, with the fingerprint the function has after
    assert (await call({"type": "functions_board/version_active", "label": "f", "version_id": good["id"], "print": "p1b"}))["success"]
    listed = (await call({"type": "functions_board/versions", "label": "f"}))["result"]
    assert listed["active"] == {"id": good["id"], "print": "p1b"}
    assert (await call({"type": "functions_board/version_get", "label": "f", "version_id": bad["id"]}))["result"]["snapshot"] == {"n": 2}, "the throwaway is as it was"
    # Save: over the good one, on purpose; name kept, content replaced, still active
    over = (await call({"type": "functions_board/version_overwrite", "label": "f", "version_id": good["id"], "snapshot": {"n": 4}, "print": "p4"}))["result"]
    assert over["id"] == good["id"] and over["name"] == "Good" and over["print"] == "p4"
    assert (await call({"type": "functions_board/version_get", "label": "f", "version_id": good["id"]}))["result"]["snapshot"] == {"n": 4}
    assert (await call({"type": "functions_board/versions", "label": "f"}))["result"]["active"] == {"id": good["id"], "print": "p4"}
    # unknown ids, and deleting the active one forgets it
    assert (await call({"type": "functions_board/version_overwrite", "label": "f", "version_id": "0" * 32, "snapshot": {}, "print": ""}))["error"]["code"] == "not_found"
    assert (await call({"type": "functions_board/version_active", "label": "f", "version_id": "0" * 32}))["error"]["code"] == "not_found"
    await call({"type": "functions_board/version_delete", "label": "f", "version_id": good["id"]})
    assert (await call({"type": "functions_board/versions", "label": "f"}))["result"]["active"] is None


async def test_versions_admin_only(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token) -> None:
    """0.8.0: versions are for administrators only."""
    await _ready(hass)
    ws = await hass_ws_client(hass, hass_read_only_access_token)
    await ws.send_json_auto_id({"type": "functions_board/versions", "label": "garage"})
    assert (await ws.receive_json())["error"]["code"] == "unauthorized"
    for msg in ({"type": "functions_board/version_overwrite", "label": "garage", "version_id": "0" * 32, "snapshot": {}, "print": ""}, {"type": "functions_board/version_active", "label": "garage", "version_id": None}):
        await ws.send_json_auto_id(msg)
        assert (await ws.receive_json())["error"]["code"] == "unauthorized", msg["type"]


async def test_a_version_that_cant_be_kept_takes_nothing_with_it(hass: HomeAssistant, monkeypatch) -> None:
    """0.10.0: an automatic version makes room by pushing out older automatic ones only if it's then kept.

    With versions full by size, it isn't kept ("full"), and the automatic ones it would have pushed out are still
    there (they were deleted in memory, and the next save of anything stored that).
    """
    from custom_components.functions_board import versions as vmod  # noqa: PLC0415 - the module, to set its limit

    store = vmod.Versions(hass)
    monkeypatch.setattr(vmod, "MAX_VERSIONS", 3)
    for i in range(3):
        v, problem = await store.add("f", f"v{i}", "", "", {"i": i, "pad": "x" * 100}, auto=i == 0)
        assert v is not None and problem is None
    monkeypatch.setattr(vmod, "MAX_VERSIONS_BYTES", store._total() + 50)
    v, problem = await store.add("f", "Before restoring", "", "", {"pad": "y" * 400}, auto=True)
    assert v is None and problem == "full"
    assert [x["name"] for x in store.list("f")] == ["v0", "v1", "v2"]
    # one that fits once the oldest automatic one has gone is kept, and that one goes
    v, problem = await store.add("f", "Before restoring", "", "", {"pad": "y" * 100}, auto=True)
    assert problem is None and [x["name"] for x in store.list("f")] == ["v1", "v2", "Before restoring"]


async def test_versions_remove_last_cleans_label_key(hass: HomeAssistant) -> None:
    """Deleting the last saved version of a function removes its empty key from by_label (0.13.2)."""
    from custom_components.functions_board import versions as vmod

    store = vmod.Versions(hass)
    v, problem = await store.add("only_one", "v1", "", "", {"items": {}})
    assert v is not None and problem is None
    assert store.counts()["functions"] == 1
    assert await store.remove("only_one", v["id"]) is True
    assert "only_one" not in store.by_label
    assert store.counts()["functions"] == 0


async def test_ws_set_validates_layouts(hass: HomeAssistant, hass_ws_client) -> None:
    """functions_board/set rejects invalid layout shapes consistently with set_layout (0.13.2)."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({
        "type": "functions_board/set",
        "data": {"functions": ["garage"], "layouts": {"garage": {"nodes": {"light.a": {"x": "bad", "y": 0}}}}},
    })
    msg = await ws.receive_json()
    assert not msg["success"] and msg["error"]["code"] == "invalid_format", msg
    await ws.send_json_auto_id({
        "type": "functions_board/set_layout",
        "label": "garage",
        "layout": {"frames": [{"id": None}]},
    })
    msg2 = await ws.receive_json()
    assert not msg2["success"] and msg2["error"]["code"] == "invalid_format", msg2


async def test_versions_domain_allowlist(hass: HomeAssistant, hass_ws_client) -> None:
    """Phase 2 (HACS review hardening): version_save and version_overwrite reject non-allowlisted domains."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    bad_snaps = [
        {"items": {"cloud.evil": {"dom": "cloud", "id": "1", "cfg": {}}}},
        {"items": {"config/auth.evil": {"dom": "config/auth", "id": "1", "cfg": {}}}},
        {"items": {"light.kitchen": {"dom": "automation", "id": "1", "cfg": {}}}},
        {"items": {"cloud.evil": {"id": "1", "cfg": {}}}},
        {"items": {"evil": {"dom": "automation", "id": "1", "cfg": {}}}},
    ]
    for snap in bad_snaps:
        await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "garage", "name": "Bad", "snapshot": snap})
        res = await ws.receive_json()
        assert not res["success"] and res["error"]["code"] == "invalid_format", (snap, res)
    # Valid snapshot succeeds, then overwriting it with a rogue domain fails
    good = {"items": {"input_boolean.ok": {"dom": "input_boolean", "id": "ok", "cfg": {"name": "OK"}}}}
    await ws.send_json_auto_id({"type": "functions_board/version_save", "label": "garage", "name": "Good", "snapshot": good})
    saved = await ws.receive_json()
    assert saved["success"], saved
    vid = saved["result"]["id"]
    await ws.send_json_auto_id({"type": "functions_board/version_overwrite", "label": "garage", "version_id": vid, "snapshot": bad_snaps[0], "print": "p1"})
    over = await ws.receive_json()
    assert not over["success"] and over["error"]["code"] == "invalid_format", over


async def test_versions_split_metadata_and_lazy_blobs(hass: HomeAssistant, hass_storage) -> None:
    """Phase 2: legacy inline snapshots migrate to per-function blob stores; metadata stays lean and blobs load on demand."""
    from custom_components.functions_board import versions as vmod

    legacy_snap = {"items": {"automation.a": {"dom": "automation", "id": "1", "cfg": {"alias": "A"}}}}
    vid = "a" * 32
    hass_storage[vmod.STORAGE_KEY] = {
        "version": 1,
        "minor_version": 1,
        "key": vmod.STORAGE_KEY,
        "data": {
            "functions": {"garage": [{"id": vid, "name": "Legacy", "desc": "", "at": 1, "by": "", "size": 50, "auto": False, "print": "p", "snapshot": legacy_snap}]},
            "active": {"garage": {"id": vid, "print": "p"}},
        },
    }
    store = vmod.Versions(hass)
    await store.async_load()
    # Index store on disk no longer embeds snapshot payloads
    stored_index = hass_storage[vmod.STORAGE_KEY]["data"]
    assert "snapshot" not in stored_index["functions"]["garage"][0]
    # Fresh instance loads only metadata (blobs not cached until async_get)
    fresh = vmod.Versions(hass)
    await fresh.async_load()
    assert fresh.list("garage")[0]["name"] == "Legacy"
    assert "garage" not in fresh._blobs
    assert await fresh.edit("garage", vid, "Renamed", None) is not None
    assert "garage" not in fresh._blobs
    got = await fresh.async_get("garage", vid)
    assert got is not None and got["snapshot"] == legacy_snap


async def test_checks_store_and_layout_migration(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """Phase 2: saved checks live in their own store, auto-migrating any legacy layout.checks on load."""
    from custom_components.functions_board.const import STORAGE_KEY

    legacy_chk = {"id": "k1", "name": "Migrated check", "at": 0, "steps": [{"op": "advance", "ms": 1000}], "expect": []}
    hass_storage[STORAGE_KEY] = {
        "version": 1,
        "minor_version": 2,
        "key": STORAGE_KEY,
        "data": {"functions": ["garage"], "layouts": {"garage": {"nodes": {}, "checks": [legacy_chk]}}, "revs": {"garage": 1}},
    }
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/get"})
    board_data = (await ws.receive_json())["result"]["data"]
    assert "checks" not in board_data["layouts"]["garage"]
    await ws.send_json_auto_id({"type": "functions_board/checks", "label": "garage"})
    assert (await ws.receive_json())["result"]["checks"] == [legacy_chk]
    # Saving new checks works and notifies subscribers; malformed checks are rejected
    await ws.send_json_auto_id({"type": "functions_board/set_checks", "label": "garage", "checks": [{"id": "bad id!", "name": "x", "steps": [], "expect": []}]})
    assert (await ws.receive_json())["error"]["code"] == "invalid_format"
    new_chk = {"id": "k2", "name": "Fresh check", "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}
    await ws.send_json_auto_id({"type": "functions_board/set_checks", "label": "garage", "checks": [new_chk]})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/checks", "label": "garage"})
    assert (await ws.receive_json())["result"]["checks"] == [new_chk]



async def test_versions_two_saves_at_once_keep_both(hass: HomeAssistant, hass_storage) -> None:
    """0.16.2 two versions saved at once for a function whose snapshots aren't read yet both keep their snapshots: the
    second read of the blob store no longer replaces what the first save put in it."""
    import asyncio  # noqa: PLC0415

    from custom_components.functions_board import versions as vmod  # noqa: PLC0415

    key = f"{vmod.STORAGE_KEY}.{vmod._blob_key('f')}"  # noqa: SLF001
    hass_storage[vmod.STORAGE_KEY] = {"version": 1, "minor_version": 1, "key": vmod.STORAGE_KEY, "data": {"functions": {"f": [{"id": "old", "name": "Old", "desc": "", "at": 1, "by": "", "size": 2, "auto": False, "print": ""}]}, "active": {}}}
    hass_storage[key] = {"version": 1, "minor_version": 1, "key": key, "data": {"snapshots": {"old": {"items": {}}}}}
    store = vmod.Versions(hass)
    await store.async_load()
    # reading a store takes a moment on a real disk (an executor job), and a second read asked meanwhile is handed the
    # first one's answer (Store.async_load): both saves wait on the same read
    blobs = store._blob_store("f").store  # noqa: SLF001
    read = blobs._async_load  # noqa: SLF001

    async def slow_read():
        await asyncio.sleep(0.01)
        return await read()

    blobs._async_load = slow_read  # noqa: SLF001

    async def save(name: str) -> str:
        await store.async_ensure_blobs("f")
        v, problem = await store.add("f", name, "", "", {"items": {}, "n": name})
        assert problem is None, problem
        return v["id"]

    a, b = await asyncio.gather(save("a"), save("b"))
    for vid in ("old", a, b):
        got = await store.async_get("f", vid)
        assert got is not None and got["snapshot"] is not None, (vid, sorted(store._blobs["f"]))  # noqa: SLF001


async def test_a_board_writing_from_an_older_read_is_told(hass: HomeAssistant, hass_ws_client) -> None:
    """0.36.5 (B06): the functions list and each function's checks have revisions, as layouts do: a write from an older
    revision lands nothing and is answered with what's stored (the board then puts its changes on it). A write without
    one (an older board) still lands."""
    await _ready(hass)
    a, b = await hass_ws_client(hass), await hass_ws_client(hass)

    async def call(ws, **m):
        await ws.send_json_auto_id(m)
        res = await ws.receive_json()
        assert res["success"], res
        return res["result"]

    assert (await call(a, type="functions_board/get"))["fn_rev"] == 0
    assert await call(a, type="functions_board/set_functions", functions=["garage", "porch"], rev=0) == {"rev": 1}
    got = await call(b, type="functions_board/set_functions", functions=["garage", "shed"], rev=0)
    assert got == {"conflict": True, "rev": 1, "functions": ["garage", "porch"]}
    assert await call(b, type="functions_board/set_functions", functions=["garage", "porch", "shed"], rev=1) == {"rev": 2}
    assert await call(a, type="functions_board/set_functions", functions=["garage"]) == {"rev": 3}

    c = lambda cid: {"id": cid, "name": "C", "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    assert await call(a, type="functions_board/set_checks", label="garage", checks=[c("k1")], rev=0) == {"rev": 1}
    got = await call(b, type="functions_board/set_checks", label="garage", checks=[c("k2")], rev=0)
    assert got["conflict"] and got["rev"] == 1 and [x["id"] for x in got["checks"]] == ["k1"]
    assert (await call(b, type="functions_board/checks", label="garage"))["rev"] == 1
    assert (await call(b, type="functions_board/checks"))["revs"] == {"garage": 1}


async def test_revisions_are_kept_with_what_they_count(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    """(0.37.1, N42) The functions list's revision is in the board's store with the list, and each function's checks'
    revision in the checks' store with the checks: written together, read back together. Kept only in memory they
    began again at 0 with every restart, and a board from before the restart whose count happened to equal the new
    one wrote over what another had saved since."""
    from pytest_homeassistant.common import async_fire_time_changed  # noqa: PLC0415

    from custom_components.functions_board.checks import Checks  # noqa: PLC0415
    from custom_components.functions_board.const import STORAGE_KEY  # noqa: PLC0415

    c = lambda cid: {"id": cid, "name": "C", "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    # a home that was restarted: what it reads is what was counted before
    hass_storage[STORAGE_KEY] = {"version": 1, "minor_version": 2, "key": STORAGE_KEY, "data": {"functions": ["garage"], "layouts": {}, "revs": {}, "fn_rev": 5}}
    hass_storage[f"{STORAGE_KEY}.checks"] = {"version": 1, "minor_version": 1, "key": f"{STORAGE_KEY}.checks", "data": {"functions": {"garage": [c("k1")]}, "revs": {"garage": 3, "porch": 2}}}
    await _ready(hass)
    ws = await hass_ws_client(hass)

    async def call(**m):
        await ws.send_json_auto_id(m)
        res = await ws.receive_json()
        assert res["success"], res
        return res["result"]

    got = await call(type="functions_board/get")
    assert got["fn_rev"] == 5 and "fn_rev" not in got["data"], got
    assert (await call(type="functions_board/checks"))["revs"] == {"garage": 3, "porch": 2}
    # a board from before the restart, whose counts were 1: told, where a count begun again at 0 and saved once would
    # have let it through
    assert (await call(type="functions_board/set_functions", functions=["x"], rev=1))["conflict"]
    assert (await call(type="functions_board/set_checks", label="garage", checks=[], rev=1))["conflict"]
    # a function whose last check went (porch, at 2) keeps its count: a board that last saw it at 0 is still told
    assert (await call(type="functions_board/set_checks", label="porch", checks=[c("k9")], rev=0))["conflict"]
    assert await call(type="functions_board/set_checks", label="garage", checks=[], rev=3) == {"rev": 4}
    assert (await call(type="functions_board/checks"))["revs"]["garage"] == 4
    assert (await call(type="functions_board/set_checks", label="garage", checks=[c("k2")], rev=0))["conflict"]
    assert await call(type="functions_board/set_functions", functions=["garage", "porch"], rev=5) == {"rev": 6}
    # ... and each is written in the file of what it counts
    freezer.tick(5)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass_storage[STORAGE_KEY]["data"]["fn_rev"] == 6 and hass_storage[STORAGE_KEY]["data"]["functions"] == ["garage", "porch"]
    kept = hass_storage[f"{STORAGE_KEY}.checks"]["data"]
    assert kept["revs"] == {"garage": 4, "porch": 2} and "garage" not in kept["functions"]
    again = Checks(hass)
    await again.async_load()
    assert again.rev("garage") == 4 and again.get("garage") == []


async def test_the_whole_store_written_counts_as_everything_saved_again(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.37.1, N42) `functions_board/set` (the move from the dashboard card's own data) replaces the list and every
    layout: the list's revision goes up, and a layout it took away keeps its count, so a board that read before it is
    told whichever of them it writes."""
    await _ready(hass)
    ws = await hass_ws_client(hass)

    async def call(**m):
        await ws.send_json_auto_id(m)
        res = await ws.receive_json()
        assert res["success"], res
        return res["result"]

    assert await call(type="functions_board/set_functions", functions=["garage"], rev=0) == {"rev": 1}
    assert await call(type="functions_board/set_layout", label="garage", layout={"nodes": {}}, rev=0) == {"rev": 1}
    assert await call(type="functions_board/set_layout", label="porch", layout={"nodes": {}}, rev=0) == {"rev": 1}
    await call(type="functions_board/set", data={"functions": ["garage"], "layouts": {"garage": {"nodes": {}}}, "fn_rev": 99})
    got = await call(type="functions_board/get")
    assert got["fn_rev"] == 2 and got["revs"] == {"garage": 2, "porch": 2} and "fn_rev" not in got["data"], got
    assert (await call(type="functions_board/set_functions", functions=["x"], rev=1))["conflict"]
    assert (await call(type="functions_board/set_layout", label="porch", layout={"nodes": {}}, rev=0))["conflict"]


async def test_one_check_an_id(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """(0.37.1, N27) Two checks with one id aren't stored; (a third review: 10) of two kept so before, both are read, the
    second under its id with a number after it (the first was read alone, and the second lost at the next save)."""
    from custom_components.functions_board.const import STORAGE_KEY  # noqa: PLC0415

    c = lambda cid, name: {"id": cid, "name": name, "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    hass_storage[f"{STORAGE_KEY}.checks"] = {"version": 1, "minor_version": 1, "key": f"{STORAGE_KEY}.checks", "data": {"functions": {"garage": [c("k1", "first"), c("k1", "second"), c("k2", "other")]}}}
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/checks", "label": "garage"})
    assert [(x["id"], x["name"]) for x in (await ws.receive_json())["result"]["checks"]] == [("k1", "first"), ("k1-2", "second"), ("k2", "other")]
    await ws.send_json_auto_id({"type": "functions_board/set_checks", "label": "garage", "checks": [c("k1", "a"), c("k1", "b")]})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "invalid_format", res
    await ws.send_json_auto_id({"type": "functions_board/checks", "label": "garage"})
    assert [x["name"] for x in (await ws.receive_json())["result"]["checks"]] == ["first", "second", "other"]


async def test_a_check_is_a_scenario_and_what_should_come_of_it(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.37.2, N27) A check with no steps, or no expectations, or a step or expectation that doesn't say what it is,
    isn't stored: the board drops such a check, so it was stored and never shown."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    good = {"id": "k1", "name": "ok", "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}
    for bad in ({"steps": []}, {"expect": []}, {"steps": [{"no": "op"}]}, {"steps": ["next"]}, {"expect": [{"id": "automation.x"}]}):
        await ws.send_json_auto_id({"type": "functions_board/set_checks", "label": "garage", "checks": [{**good, **bad}]})
        res = await ws.receive_json()
        assert not res["success"] and res["error"]["code"] == "invalid_format", (bad, res)
    await ws.send_json_auto_id({"type": "functions_board/set_checks", "label": "garage", "checks": [good]})
    assert (await ws.receive_json())["success"]


async def test_a_bad_check_row_never_stops_the_start(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """(0.37.1, a third review: 21) A stored check whose id is a list, an object, null, a number or empty: the
    integration starts (a list id stopped it), the good one beside it is read, and the bad rows are kept aside."""
    from custom_components.functions_board.const import STORAGE_KEY  # noqa: PLC0415

    c = lambda cid, name: {"id": cid, "name": name, "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    rows = [c([], "list"), c({}, "object"), c(None, "null"), c(7, "number"), c("", "empty"), c("good", "good")]
    hass_storage[f"{STORAGE_KEY}.checks"] = {"version": 1, "minor_version": 1, "key": f"{STORAGE_KEY}.checks", "data": {"functions": {"garage": rows}}}
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/checks", "label": "garage"})
    assert [x["name"] for x in (await ws.receive_json())["result"]["checks"]] == ["good"]
    assert len(hass.data["functions_board"].checks.invalid["garage"]) == 5


@pytest.mark.parametrize("case", ["distinct", "identical", "same_id_other_body", "over"])
async def test_checks_moved_into_a_function_that_has_some(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch, case) -> None:
    """(0.37.1, a fourth review: 10) The layout's checks moved into a function that has checks in their own file
    already (a backup put back, a move that stopped): those not there are added, the same ones once, two under one
    id both kept, and too many together leaves the layout's where they were; read again twice, nothing more is added.
    (They were all dropped as if the same, and the layout's copy taken out.)"""
    from custom_components.functions_board import checks as cmod  # noqa: PLC0415
    from custom_components.functions_board.const import STORAGE_KEY  # noqa: PLC0415

    c = lambda cid, name: {"id": cid, "name": name, "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    here = [c("x", "in the file")]
    legacy = {"distinct": [c("y", "in the layout")], "identical": [c("x", "in the file")], "same_id_other_body": [c("x", "another under x")], "over": [c("y", "in the layout")]}[case]
    if case == "over":
        monkeypatch.setattr(cmod, "MAX_CHECKS_PER_FN", 1)
    hass_storage[f"{STORAGE_KEY}.checks"] = {"version": 1, "minor_version": 1, "key": f"{STORAGE_KEY}.checks", "data": {"functions": {"garage": here}, "revs": {"garage": 3}}}
    hass_storage[STORAGE_KEY] = {"version": 1, "minor_version": 1, "key": STORAGE_KEY, "data": {"functions": ["garage"], "layouts": {"garage": {"nodes": {}, "checks": legacy}}}}
    want = {"distinct": [("x", "in the file"), ("y", "in the layout")], "identical": [("x", "in the file")], "same_id_other_body": [("x", "in the file"), ("x-2", "another under x")], "over": [("x", "in the file")]}[case]
    await _ready(hass)
    board = hass.data["functions_board"]
    assert [(x["id"], x["name"]) for x in board.checks.get("garage")] == want, board.checks.get("garage")
    if case == "over":
        assert board.data["layouts"]["garage"]["checks"] == legacy, "too many together: left where they were"
        return
    assert "checks" not in board.data["layouts"]["garage"]
    # moved again (the layout's copy put back, as a backup would): nothing more added
    for _ in range(2):
        again = cmod.Checks(hass)
        await again.async_load()
        await again.async_migrate_from_layouts({"garage": {"nodes": {}, "checks": legacy}})
        assert [(x["id"], x["name"]) for x in again.get("garage")] == want, again.get("garage")


@pytest.mark.parametrize("case", ["same_id", "too_big", "write_fails"])
async def test_checks_moved_out_of_a_layout_are_never_lost(hass: HomeAssistant, hass_ws_client, hass_storage, monkeypatch, case) -> None:
    """(0.37.1, a third review: 10) Checks kept in a layout (before 0.14) move to their own file. Two under one id: both
    kept. Too big for that file, or the file can't be written: left in the layout, every one of them, and moved again
    later. (The layout's copy went first, and one refused was gone.)"""
    from homeassistant.helpers.storage import Store  # noqa: PLC0415
    from homeassistant.util.file import WriteError  # noqa: PLC0415

    from custom_components.functions_board import checks as cmod  # noqa: PLC0415
    from custom_components.functions_board.const import STORAGE_KEY  # noqa: PLC0415

    c = lambda cid, name: {"id": cid, "name": name, "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    legacy = [c("k1", "first"), c("k1", "second")]
    hass_storage[STORAGE_KEY] = {"version": 1, "minor_version": 1, "key": STORAGE_KEY, "data": {"functions": ["garage"], "layouts": {"garage": {"nodes": {}, "checks": legacy}}}}
    if case == "too_big":
        monkeypatch.setattr(cmod, "MAX_CHECKS_FN_BYTES", 10)
    real = Store._async_write_data

    async def write(self, data):
        if case == "write_fails" and self.key == f"{STORAGE_KEY}.checks":
            raise WriteError("No space left on device")
        return await real(self, data)

    monkeypatch.setattr(Store, "_async_write_data", write)
    await _ready(hass)
    board = hass.data["functions_board"]
    got = board.checks.get("garage")
    if case == "same_id":
        assert [(x["id"], x["name"]) for x in got] == [("k1", "first"), ("k1-2", "second")]
        assert "checks" not in board.data["layouts"]["garage"]
    else:
        assert got == [] and board.data["layouts"]["garage"]["checks"] == legacy, "left where it was"


async def test_checks_saved_while_older_ones_move_in_are_kept(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    """(0.37.1b5) A board saves a function's checks while an older page's layouts are moving theirs into the checks'
    file (the move waits for that file to be written): the save is kept, and written, not undone by the move."""
    from pytest_homeassistant.common import async_fire_time_changed  # noqa: PLC0415

    from custom_components.functions_board.boarddata import change  # noqa: PLC0415
    from custom_components.functions_board.const import STORAGE_KEY  # noqa: PLC0415

    c = lambda cid, name: {"id": cid, "name": name, "at": 1, "steps": [{"op": "next"}], "expect": [{"k": "ran", "id": "automation.x"}]}  # noqa: E731
    await _ready(hass)
    board = hass.data["functions_board"]
    checks = board.checks
    real = checks.store.save_now

    async def slow(data):
        # meanwhile, another board saves the porch's checks (a callback: no lock, at once)
        assert change(hass, board, [{"op": "check", "label": "porch", "id": "p", "on": None, "to": c("p", "saved meanwhile")}])["done"]
        await real(data)

    checks.store.save_now = slow
    assert await checks.async_migrate_from_layouts({"garage": {"nodes": {}, "checks": [c("g", "moved in")]}})
    checks.store.save_now = real
    assert [x["name"] for x in checks.get("porch")] == ["saved meanwhile"]
    assert [x["name"] for x in checks.get("garage")] == ["moved in"]
    freezer.tick(10)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    stored = hass_storage[f"{STORAGE_KEY}.checks"]["data"]["functions"]
    assert set(stored) == {"garage", "porch"}, stored


async def test_a_first_board_is_moved_in_only_once(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.38.0rc21) Two people's first visits each read the store empty: the second one's board, asked for an empty
    store only, is not written over the first's."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/set", "data": {"v": 1, "functions": ["first"], "layouts": {}}, "if_empty": True})
    first = await ws.receive_json()
    assert first["success"] and not (first["result"] or {}).get("taken")
    await ws.send_json_auto_id({"type": "functions_board/set", "data": {"v": 1, "functions": ["second"], "layouts": {}}, "if_empty": True})
    assert (await ws.receive_json())["result"] == {"taken": True}
    await ws.send_json_auto_id({"type": "functions_board/get"})
    assert (await ws.receive_json())["result"]["data"]["functions"] == ["first"]
