"""(rc9) An outside recheck of 0.38.0rc8 (R8-01 to R8-08), its probes kept as cases with what rc9 does: a version or
an Undo never turns on what someone else's pause holds off, a version never carries a pause, text written as an id is
only ever an id, Redo after an Undo that switched nothing does nothing, unavailable automations wait, holds of one's
own never name the board's and have room, and an unavailable automation is never said as made active."""

import pytest
import voluptuous as vol
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import label_registry as lr
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from custom_components.functions_board import changes, switching, pause
from custom_components.functions_board.gateway import Refused
from fb_home import auto_cfg, edit_auto, waiting, soon
from test_blueprints import settle, with_blueprint
from test_entities import _call, _home, _look
from test_rc4_review import two_porches

A = "automation.porch_on"
B = "automation.porch_off"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


# ---------- R8-01: a version applied while someone else holds the pause


@pytest.mark.parametrize("only", [True, False])
async def test_coming_home_to_a_function_maintenance_holds_leaves_it_off(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Home")
    hass.states.async_set("zone.home", "1")
    await with_blueprint(h, "trip", "home_away.yaml", {"presence": "zone.home", "pause_away": [h.label], "away_after": {"seconds": 0}, "on_off_only": only,
                                                       "home_versions": [{"function": h.label, "version": "Home"}]})
    await _call(hass, "functions_board", "pause", {"function": h.label, "hold": "maintenance"})
    hass.states.async_set("zone.home", "0")
    await settle(hass)
    assert not h.reader.is_on(A) and sorted(h.switch.holds(h.label)) == ["maintenance", "trip"]
    hass.states.async_set("zone.home", "1")
    await settle(hass)
    await _look(h)
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == ["maintenance"]
    assert hass.states.get("switch.porch_pause").state == "on"
    # maintenance over: the Home version's on and off, as the pause kept them for its Resume
    await _call(hass, "functions_board", "resume", {"function": h.label, "hold": "maintenance"})
    assert h.reader.is_on(A) and h.reader.is_on(B) and h.switch.holds(h.label) == []


@pytest.mark.parametrize("only", [True, False])
async def test_coming_home_with_only_its_own_hold_makes_the_home_set(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    await h.switch.save(h.label, "Home")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    hass.states.async_set("zone.home", "1")
    await with_blueprint(h, "trip", "home_away.yaml", {"presence": "zone.home", "pause_away": [h.label], "away_after": {"seconds": 0}, "on_off_only": only,
                                                       "home_versions": [{"function": h.label, "version": "Home"}]})
    hass.states.async_set("zone.home", "0")
    await settle(hass)
    assert not h.reader.is_on(A) and not h.reader.is_on(B)
    hass.states.async_set("zone.home", "1")
    await settle(hass)
    assert h.reader.is_on(A) and not h.reader.is_on(B) and not h.switch.holds(h.label) and not waiting(h, h.label)


@pytest.mark.parametrize("only", [True, False])
async def test_a_version_from_home_assistant_while_paused_waits_for_resume_and_its_dry_run_says_so(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    v = await h.switch.save(h.label, "Half")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.pause(h.label, hold="maintenance")
    dry = await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": "Half", "dry_run": True, "on_off_only": only}, response=True)
    assert dry["would"]["turn_on"] == [] and dry["would"]["wait_for_resume"] == ["Porch on"] and dry["would"]["paused_by"] == ["maintenance"], dry["would"]
    said = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, said.append)
    await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": v["id"], "on_off_only": only}, response=True)
    await settle(hass)
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and waiting(h, h.label) == [A] and h.switch.holds(h.label) == ["maintenance"]
    if not only:
        assert [(x["kind"], x.get("waiting_for_resume")) for x in said if x["kind"] == changes.MADE_ACTIVE] == [(changes.MADE_ACTIVE, 1)], said
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A) and not h.reader.is_on(B)


async def test_the_boards_make_active_ends_the_pause_and_says_whose(hass, tmp_path):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Both")
    await h.switch.pause(h.label, hold="maintenance")
    res = await h.switch.apply(h.label, v["id"], attended=True)
    assert res["ok"] and res["released"] == ["maintenance"] and h.reader.is_on(A) and h.reader.is_on(B)
    assert h.switch.holds(h.label) == [] and waiting(h, h.label) == []


# ---------- R8-06: a version never carries a pause


async def test_a_version_saved_while_paused_brings_back_no_ones_hold(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="vacation")
    # (0.38.0rc25: a layout from before rc11, which still says it is paused: the pause has a store of its own since)
    old = {"nodes": {}, "paused": [A], "pausedIds": {A: "a1"}, "holds": ["vacation"], "holdTokens": {"vacation": "t"}}
    h.board.data = {**h.board.data, "layouts": {**(h.board.data.get("layouts") or {}), h.label: old}}
    v = await h.switch.save(h.label, "Away")
    lay = (await h.versions.async_get(h.label, v["id"]))["snapshot"]["layout"] or {}
    assert not any(k in lay for k in ("paused", "pausedIds", "holds", "holdTokens")), lay
    await h.switch.resume(h.label, hold="vacation")
    assert not h.switch.holds(h.label)
    result = await h.switch.apply(h.label, v["id"], attended=False)
    assert result["ok"] and "vacation" not in h.switch.holds(h.label) and not waiting(h, h.label)
    assert not h.reader.is_on(A) and not h.reader.is_on(B)  # (off as the version has them)


async def test_a_version_from_before_with_a_pause_in_its_layout_doesnt_put_it_back(hass, tmp_path):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Old")
    snap = (await h.versions.async_get(h.label, v["id"]))["snapshot"]
    snap["layout"] = {**(snap["layout"] or {}), "paused": [A], "pausedIds": {A: "a1"}, "holds": ["vacation"]}
    result = await h.switch.apply(h.label, v["id"], attended=False)
    assert result["ok"] and h.switch.holds(h.label) == [] and waiting(h, h.label) == []


# ---------- R8-02: an old Undo and a later hold


async def test_an_undo_of_pause_leaves_off_what_a_later_hold_keeps(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await _call(hass, "functions_board", "pause", {"function": h.label, "hold": "maintenance"})
    assert h.switch.board_onoff_check(op, "undo")["held_by"] == ["maintenance"]
    result = await h.switch.board_onoff_back(op, "undo")
    assert sorted(result["held"]) == sorted([A, B]) and result["held_by"] == ["maintenance"]
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == ["maintenance"]
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A) and h.reader.is_on(B)


async def test_an_undo_after_a_new_pause_leaves_it(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await _call(hass, "functions_board", "resume", {"function": h.label})
    await _call(hass, "functions_board", "pause", {"function": h.label, "hold": "maintenance"})
    await h.switch.board_onoff_back(op, "undo")
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == ["maintenance"]


# ---------- R8-03: ids


async def test_a_deleted_labels_id_is_refused_never_read_as_a_name(hass, tmp_path):
    h = await _home(hass, tmp_path)
    other = await two_porches(hass, h)
    h.reg.async_update_entity(B, labels={other.label_id})
    hass.states.async_set("input_boolean.work", "off")
    await with_blueprint(h, "oldpicker", "pause_while_on.yaml", {"functions": [h.label], "entity": "input_boolean.work"})
    h.board.data = {**h.board.data, "functions": [other.label_id]}
    lr.async_get(hass).async_delete(h.label)
    await _look(h)
    hass.states.async_set("input_boolean.work", "on")
    await settle(hass)
    assert h.reader.is_on(B) and h.switch.holds(other.label_id) == []
    with pytest.raises(HomeAssistantError, match="has the id"):
        await _call(hass, "functions_board", "pause", {"function": h.label})


async def test_a_deleted_versions_id_is_refused_and_no_version_can_be_named_like_one(hass, tmp_path):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await h.versions.remove(h.label, v["id"])
    with pytest.raises(Refused, match="32 letters"):
        await h.switch.save(h.label, v["id"])
    with pytest.raises(Refused, match="32 letters"):
        await h.switch.save(h.label, v["id"].upper())
    other = await h.switch.save(h.label, "Spring")
    assert await h.versions.edit(h.label, other["id"], v["id"], None) == "name_like_id"
    await edit_auto(h, "a1", mode="restart")
    with pytest.raises(HomeAssistantError, match="no version with the id"):
        await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": v["id"]})
    assert auto_cfg(hass, A).get("mode") == "restart"


# ---------- R8-04: Redo after an Undo that switched nothing


async def test_an_undo_that_found_all_on_again_switches_nothing_and_redo_pauses(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await h.gw.action("automation", "turn_on", {"entity_id": [A, B]})
    u = await h.switch.board_onoff_back(op, "undo")
    assert not u["done"] and not u["not"] and h.switch.holds(h.label) == [] and h.reader.is_on(A) and h.reader.is_on(B)
    # (rc11, choice 3) and Redo pauses it again, now
    redo = await h.switch.board_onoff_back(op, "redo")
    assert set(redo["done"]) == {A, B} and h.switch.holds(h.label) == [switching.PERSON]


# ---------- R8-05: unavailable


async def test_an_undo_with_one_unavailable_keeps_it_waiting(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    hass.states.async_set(B, "unavailable")
    result = await h.switch.board_onoff_back(op, "undo")
    assert result["done"] == [A] and result["waiting"] == [B] and h.switch.holds(h.label) == []
    hass.states.async_set(B, "off")
    await soon(h)
    assert h.reader.is_on(B)


async def test_a_resume_with_one_unavailable_is_done_and_a_newer_hold_holds_it(hass, tmp_path):
    h = await _home(hass, tmp_path)
    data = {"function": h.label, "hold": "maintenance"}
    await _call(hass, "functions_board", "pause", data)
    hass.states.async_set(B, "unavailable")
    result = await _call(hass, "functions_board", "resume", data, response=True)
    assert result["turned_on"] == [A] and result["still_paused"] == [B] and h.switch.holds(h.label) == []
    # a newer hold meanwhile: the old one's Resume again doesn't end it, and B waits for the newer one
    await h.switch.pause(h.label, hold="vacation")
    hass.states.async_set(B, "off")
    result = await _call(hass, "functions_board", "resume", data, response=True)
    assert result["turned_on"] == [] and not h.reader.is_on(B) and h.switch.holds(h.label) == ["vacation"]
    result = await _call(hass, "functions_board", "resume", {"function": h.label, "hold": "vacation"}, response=True)
    assert B in result["turned_on"] and h.reader.is_on(A) and h.reader.is_on(B)


# ---------- R8-07: holds of one's own


async def test_a_hold_can_never_be_the_boards_own(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, "functions_board", "pause", {"function": h.label})
    for act in ("pause", "resume"):
        with pytest.raises((HomeAssistantError, vol.Invalid)):
            await _call(hass, "functions_board", act, {"function": h.label, "hold": "@person"})
    with pytest.raises(Refused, match="can't start with @"):
        await h.switch.resume(h.label, hold="@person")
    assert not h.reader.is_on(A) and h.switch.holds(h.label) == [switching.PERSON]


async def test_holds_have_room_and_a_persons_always_fits(hass, tmp_path):
    h = await _home(hass, tmp_path)
    for i in range(pause.HOLDS_KEPT - 1):
        await h.switch.pause(h.label, hold=f"other_{i}")
    writes = len(h.gw.log)
    with pytest.raises(Refused, match="held by 49"):
        await h.switch.pause(h.label, hold="one_more")
    assert len(h.gw.log) == writes and "one_more" not in h.switch.holds(h.label)
    await h.switch.pause(h.label, hold="other_0")  # (one it has: fine)
    r = await _call(hass, "functions_board", "pause", {"function": h.label}, response=True)
    assert switching.PERSON in h.switch.holds(h.label) and len(r["held_by"]) == pause.HOLDS_KEPT
    for i in range(pause.HOLDS_KEPT - 1):
        await h.switch.resume(h.label, hold=f"other_{i}")
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == [switching.PERSON]


# ---------- R8-08: an unavailable automation is never "made active"


async def test_as_saved_with_every_one_unavailable_is_said_as_not_done(hass, tmp_path):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Both")
    for member in (A, B):
        hass.states.async_set(member, "unavailable")
    await _look(h)
    said = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, said.append)
    r = await h.switch.board_onoff(h.label, "version", vid=v["id"])
    await settle(hass)
    assert len(r["skipped"]) == 2
    assert [(x["kind"], x.get("code"), x.get("count")) for x in said] == [(changes.FAILED, "unavailable", 2)], said
    with pytest.raises(HomeAssistantError, match="unavailable"):
        await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": "Both", "on_off_only": True})


async def test_owners_let_go_in_turn(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maintenance")
    await h.switch.pause(h.label, hold="vacation")
    await h.switch.resume(h.label, hold="vacation")
    assert not h.reader.is_on(A) and h.switch.holds(h.label) == ["maintenance"]
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A) and h.reader.is_on(B)
