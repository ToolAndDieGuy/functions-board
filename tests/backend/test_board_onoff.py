"""(0.38.0rc7) The board's Pause, Resume, all on and "as a version has them", by the engine: one implementation of
them, what each did kept, and taken back (or done again) by the engine, only what is still as it left it."""

import pytest
from homeassistant.helpers import entity_registry as er

from homeassistant.helpers.dispatcher import async_dispatcher_connect

from custom_components.functions_board import changes, switching
from custom_components.functions_board.gateway import Refused
from fb_home import edit_auto, make_home
from test_switching import _add_auto

A = "automation.porch_on"
B = "automation.porch_off"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


async def ws(hass, client, **m):
    await client.send_json_auto_id(m)
    return await client.receive_json()


async def test_pause_by_the_engine_and_back(hass, tmp_path, hass_ws_client):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    r = await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="pause")
    assert r["success"], r
    res = r["result"]
    assert sorted(res["off"]) == sorted([A, B]) and res["on"] == [] and res["not"] == [] and sorted(res["held"]) == sorted([A, B])
    assert h.reader.is_on(A) is False and sorted(h.board.data["layouts"][h.label]["paused"]) == sorted([A, B])
    # nothing changed since: Undo has nothing in its way, and puts both back on, and Pause's list as it was
    chk = await ws(hass, c, type="functions_board/fn_onoff_check", op=res["op"], dir="undo")
    assert chk["result"] == {"changed": [], "paused_changed": False, "n": 2, "held_by": []}
    back = (await ws(hass, c, type="functions_board/fn_onoff_back", op=res["op"], dir="undo"))["result"]
    assert sorted(back["done"]) == sorted([A, B]) and back["changed"] == [] and not back["paused_changed"]
    assert h.reader.is_on(A) and h.reader.is_on(B) and "paused" not in h.board.data["layouts"][h.label]
    # and Redo pauses again, by the same record
    again = (await ws(hass, c, type="functions_board/fn_onoff_back", op=res["op"], dir="redo"))["result"]
    assert sorted(again["done"]) == sorted([A, B]) and sorted(h.board.data["layouts"][h.label]["paused"]) == sorted([A, B])


async def test_undo_leaves_what_changed_since_and_never_switches_another_automation(hass, tmp_path, hass_ws_client):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    res = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="pause"))["result"]
    # one turned back on by hand; the other replaced by another automation given its entity id
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    h.reg.async_update_entity(B, new_entity_id="automation.porch_off_old")
    await hass.async_block_till_done()
    # (rc8: given the function's label too, so only who it is tells it apart)
    other = await _add_auto(h, "zz", {"id": "zz", "alias": "Porch off", "initial_state": False, "triggers": [], "actions": []})
    assert other == B and h.reader.is_on(B) is False
    chk = (await ws(hass, c, type="functions_board/fn_onoff_check", op=res["op"], dir="undo"))["result"]
    assert sorted(chk["changed"]) == sorted([A, B]) and chk["paused_changed"] is False
    back = (await ws(hass, c, type="functions_board/fn_onoff_back", op=res["op"], dir="undo"))["result"]
    assert back["done"] == [] and sorted(back["changed"]) == sorted([A, B]) and h.reader.is_on(B) is False


async def test_all_on_and_as_a_version_has_them(hass, tmp_path, hass_ws_client):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    v = await h.switch.save(h.label, "B off")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    # as "B off" has them: A on, B off; said as a version made active, on and off only
    said = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, said.append)
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="version", version_id=v["id"]))["result"]
    await hass.async_block_till_done()
    assert [(x["kind"], x.get("version"), x.get("onoff_only")) for x in said] == [("version_made_active", "B off", True)], said
    assert (r["on"], r["off"], r["not"], r["version"]["name"]) == ([A], [B], [], "B off") and h.reader.is_on(A) and h.reader.is_on(B) is False
    back = (await ws(hass, c, type="functions_board/fn_onoff_back", op=r["op"], dir="undo"))["result"]
    assert sorted(back["done"]) == sorted([A, B]) and h.reader.is_on(A) is False and h.reader.is_on(B)
    # all on
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="all"))["result"]
    assert r["on"] == [A] and h.reader.is_on(A)
    # a version the function doesn't have
    bad = await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="version", version_id="0" * 32)
    assert not bad["success"] and bad["error"]["code"] == "not_found"


async def test_all_on_clears_a_pause_and_undo_puts_the_pause_back(hass, tmp_path, hass_ws_client):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="pause")
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="all"))["result"]
    assert sorted(r["on"]) == sorted([A, B]) and r["held"] == [] and "paused" not in h.board.data["layouts"][h.label]
    await ws(hass, c, type="functions_board/fn_onoff_back", op=r["op"], dir="undo")
    assert h.reader.is_on(A) is False and sorted(h.board.data["layouts"][h.label]["paused"]) == sorted([A, B])
    assert h.board.data["layouts"][h.label]["pausedIds"][A] == h.reg.async_get(A).unique_id


async def test_resume_by_the_engine_and_an_operation_that_is_gone(hass, tmp_path, hass_ws_client):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    await h.switch.pause(h.label)
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="resume"))["result"]
    assert sorted(r["on"]) == sorted([A, B]) and r["held"] == []
    gone = await ws(hass, c, type="functions_board/fn_onoff_back", op="nope", dir="undo")
    assert not gone["success"] and gone["error"]["code"] == "not_found" and "restarted" in gone["error"]["message"]
    # Organize only is enough; with the integration deleted, refused
    h.board.mode = "organise"
    assert (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="pause"))["success"]
    h.board.removed = True
    no = await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="resume")
    assert not no["success"] and no["error"]["code"] == "not_set_up"
    h.board.removed = False


async def test_a_disabled_automation_is_left_alone(hass, tmp_path, hass_ws_client):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="pause"))["result"]
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    back = (await ws(hass, c, type="functions_board/fn_onoff_back", op=r["op"], dir="undo"))["result"]
    assert back["changed"] == [A] and back["done"] == [B]


async def test_the_ops_kept_are_bounded(hass, tmp_path, monkeypatch):
    monkeypatch.setattr(switching, "OPS_KEPT", 3)
    h = await make_home(hass, tmp_path)
    ops = []
    for i in range(5):
        ops.append((await h.switch.board_onoff(h.label, "pause" if i % 2 == 0 else "resume"))["op"])
    assert list(h.switch._ops) == ops[2:]
    with pytest.raises(Refused):
        h.switch.board_onoff_check(ops[0], "undo")


async def test_a_refusal_is_said(hass, tmp_path, hass_ws_client, monkeypatch):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    real = h.gw.action

    async def refuse(dom, svc, *a, **k):
        if svc == "turn_on":
            raise Refused("failed", "Not now")
        return await real(dom, svc, *a, **k)

    monkeypatch.setattr(h.gw, "action", refuse)
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="all"))["result"]
    assert r["on"] == [] and sorted(r["not"]) == sorted([A, B]) and r["why"] == "Not now"


async def test_one_half_refused_the_other_is_still_sent(hass, tmp_path, hass_ws_client, monkeypatch):
    h = await make_home(hass, tmp_path)
    c = await hass_ws_client(hass)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    v = await h.switch.save(h.label, "A on, B off")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    real = h.gw.action

    async def refuse(dom, svc, *a, **k):
        if svc == "turn_on":
            raise Refused("failed", "Not now")
        return await real(dom, svc, *a, **k)

    monkeypatch.setattr(h.gw, "action", refuse)
    r = (await ws(hass, c, type="functions_board/fn_onoff", label=h.label, what="version", version_id=v["id"]))["result"]
    assert (r["on"], r["off"], r["not"], r["why"]) == ([], [B], [A], "Not now") and h.reader.is_on(B) is False
