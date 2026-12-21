"""(rc10) An outside recheck of 0.38.0rc9 (R9-01 to R9-07), its probes kept as cases with what rc10 does: a hold lasts
with nothing waiting (and is shown), a whole switch that would load an automation on while paused is refused before
anything is written, an old Undo or Redo lets go only of the acquisition it recorded, one automation in two functions
waits for the other's pause, a waiting set passes to the hold that is left, and a renamed automation is followed."""

import pytest
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import label_registry as lr

from custom_components.functions_board import switching
from fb_home import edit_auto
from test_blueprints import settle, with_blueprint
from test_entities import _call, _home, _look

A, B = "automation.porch_on", "automation.porch_off"
P, S = "switch.porch_pause", "sensor.porch_status"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


async def apply_ha(h, v, only=False, dry=False):
    return await _call(h.hass, "functions_board", "make_version_active", {"function": h.label, "version": v["id"], "on_off_only": only, "dry_run": dry}, response=True)


async def day_and_night(h):
    day = await h.switch.save(h.label, "Day")
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    night = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": [A, B]})
    return day, night


# ---------- R9-01: a hold with nothing waiting


@pytest.mark.parametrize("only", [True, False])
async def test_an_all_off_version_keeps_the_hold_and_shows_it(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    day, night = await day_and_night(h)
    await h.switch.pause(h.label, hold="maintenance")
    await apply_ha(h, night, only)
    await _look(h)
    # between the two: held, nothing waiting, and Home Assistant says so
    assert h.switch.holds(h.label) == ["maintenance"] and h.switch.paused_list(h.label) == []
    p = hass.states.get(P)
    assert p.state == "on" and p.attributes["held_by"] == ["maintenance"] and p.attributes["paused_count"] == 0 and hass.states.get(S).state == "paused"
    await apply_ha(h, day, only)
    await _look(h)
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and sorted(h.switch.paused_list(h.label)) == sorted([A, B])
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A) and h.reader.is_on(B) and h.switch.holds(h.label) == []


async def test_a_hold_with_nothing_waiting_ends_with_its_resume_and_survives_a_reload(hass, tmp_path):
    h = await _home(hass, tmp_path)
    _day, night = await day_and_night(h)
    await h.switch.pause(h.label, hold="maintenance")
    await apply_ha(h, night)
    await hass.config_entries.async_reload(h.entry.entry_id)
    await hass.async_block_till_done()
    board = hass.data["functions_board"]
    assert board.switch.holds(h.label) == ["maintenance"]
    # another takes it too, and they let go in either order: nothing comes on (Night has them off)
    await board.switch.pause(h.label, hold="vacation")
    await board.switch.resume(h.label, hold="maintenance")
    assert board.switch.holds(h.label) == ["vacation"]
    res = await board.switch.resume(h.label, hold="vacation")
    assert res["on"] == [] and board.switch.holds(h.label) == [] and not board.reader.is_on(A)


@pytest.mark.parametrize("only", [True, False])
async def test_the_two_blueprints_together_never_end_maintenance(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    await day_and_night(h)
    work, day = "input_boolean.maintenance", "input_boolean.day"
    hass.states.async_set(work, "off")
    hass.states.async_set(day, "on")
    await with_blueprint(h, "maint", "pause_while_on.yaml", {"functions": [h.label], "entity": work}, alias="Maintenance")
    await with_blueprint(h, "shift", "version_while_on.yaml", {"function": h.label, "entity": day, "version_on": "Day", "version_off": "Night", "on_off_only": only}, alias="Shift")
    hass.states.async_set(work, "on")
    await settle(hass)
    hass.states.async_set(day, "off")
    await settle(hass)
    assert h.switch.holds(h.label) == ["maint"]
    hass.states.async_set(day, "on")
    await settle(hass)
    assert not h.reader.is_on(A) and not h.reader.is_on(B)
    hass.states.async_set(work, "off")
    await settle(hass)
    assert h.reader.is_on(A) and h.reader.is_on(B)


# ---------- R9-02: a whole switch that would load an automation on while paused


@pytest.mark.parametrize("case", ["rewrite", "recreate", "default_create"])
async def test_a_switch_that_would_load_one_on_while_paused_is_refused_before_anything(hass, tmp_path, case):
    h = await _home(hass, tmp_path)
    if case in ("rewrite", "recreate"):
        await edit_auto(h, "a2", initial_state=True)
    v = await h.switch.save(h.label, "Day")
    if case == "rewrite":
        await edit_auto(h, "a2", initial_state=False)
        await h.gw.action("automation", "turn_on", {"entity_id": B})
    else:
        await h.switch.delete_item(B, cause="item", label=h.label)
    await settle(hass)
    await h.switch.pause(h.label, hold="maintenance")
    seen = []

    @callback
    def observe(ev):
        s = ev.data.get("new_state")
        if s and s.entity_id == B:
            seen.append(s.state)

    hass.bus.async_listen("state_changed", observe)
    preview = await apply_ha(h, v, dry=True)
    assert preview["refused"] and "Porch off" in preview["refused"] and "paused" in preview["refused"], preview["refused"]
    last = h.gw.log[-1] if h.gw.log else None
    with pytest.raises(HomeAssistantError, match="would come on"):
        await apply_ha(h, v)
    await settle(hass)
    assert "on" not in seen and not h.reader.is_on(B) and (h.gw.log[-1] if h.gw.log else None) is last
    assert h.switch.holds(h.label) == ["maintenance"]


async def test_no_action_runs_while_paused_when_a_version_is_refused(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=True, triggers=[{"trigger": "event", "event_type": "review_tick"}], actions=[{"event": "review_observed"}])
    v = await h.switch.save(h.label, "Active")
    await edit_auto(h, "a2", initial_state=False)
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.pause(h.label, hold="maintenance")
    seen = []
    hass.bus.async_listen("review_observed", seen.append)
    with pytest.raises(HomeAssistantError):
        await apply_ha(h, v)
    await settle(hass)
    hass.bus.async_fire("review_tick")
    await settle(hass)
    assert not seen and not h.reader.is_on(B)
    # from the board, a person ends the pause: then it is made active, and B is on as the version has it
    res = await h.switch.apply(h.label, v["id"], attended=True)
    assert res["ok"] and h.reader.is_on(B) and h.switch.holds(h.label) == []


async def test_a_rewrite_that_loads_off_while_paused_is_made_and_waits(hass, tmp_path):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Day")
    await edit_auto(h, "a2", mode="queued")
    await h.switch.pause(h.label, hold="maintenance")
    res = await apply_ha(h, v)
    assert res["made_active"] and sorted(res["waiting_for_resume"]) == sorted([A, B]) and res["paused_by"] == ["maintenance"]
    assert not h.reader.is_on(A) and not h.reader.is_on(B)


# ---------- R9-03: an old Undo or Redo and a hold taken again


async def test_an_old_undo_leaves_a_pause_taken_again_by_hand(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await _call(hass, "switch", "turn_off", {"entity_id": P})
    assert h.reader.is_on(A)
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    assert not h.reader.is_on(A)
    assert h.switch.board_onoff_check(op, "undo")["held_by"] == ["a person"]
    res = await h.switch.board_onoff_back(op, "undo")
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == [switching.PERSON], res


async def test_an_old_redo_leaves_a_hold_taken_again_by_name(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maintenance")
    op = (await h.switch.board_onoff(h.label, "resume"))["op"]
    await h.switch.board_onoff_back(op, "undo")
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A)
    await h.switch.pause(h.label, hold="maintenance")
    assert h.switch.board_onoff_check(op, "redo")["held_by"] == ["maintenance"]
    res = await h.switch.board_onoff_back(op, "redo")
    assert not h.reader.is_on(A) and h.switch.holds(h.label) == ["maintenance"], res


async def test_pausing_again_with_a_hold_it_has_keeps_its_token(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maintenance")
    t = h.switch.hold_tokens(h.label)["maintenance"]
    await h.switch.pause(h.label, hold="maintenance")
    assert h.switch.hold_tokens(h.label)["maintenance"] == t
    await h.switch.resume(h.label, hold="maintenance")
    await h.switch.pause(h.label, hold="maintenance")
    assert h.switch.hold_tokens(h.label)["maintenance"] != t


# ---------- R9-04: one automation in two functions


@pytest.mark.parametrize("only", [True, False])
async def test_another_functions_version_leaves_off_what_this_ones_pause_holds(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    other = lr.async_get(hass).async_create("Exterior").label_id
    h.board.data = {**h.board.data, "functions": [h.label, other]}
    h.reg.async_update_entity(A, labels={h.label, other})
    await _look(h)
    v = await h.switch.save(other, "Lights")
    await h.switch.pause(h.label, hold="maintenance")
    dry = await _call(hass, "functions_board", "make_version_active", {"function": other, "version": v["id"], "on_off_only": only, "dry_run": True}, response=True)
    assert dry["would"]["held_elsewhere"] == [{"name": "Porch on", "function": "Porch"}] and "Porch on" not in dry["would"]["turn_on"], dry["would"]
    res = await _call(hass, "functions_board", "make_version_active", {"function": other, "version": v["id"], "on_off_only": only}, response=True)
    assert res["held_elsewhere"] == [{"entity_id": A, "function": "Porch"}]
    assert not h.reader.is_on(A) and A in h.switch.paused_list(h.label)
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A)


async def test_resume_and_undo_leave_off_what_another_functions_pause_holds(hass, tmp_path):
    h = await _home(hass, tmp_path)
    other = lr.async_get(hass).async_create("Exterior").label_id
    h.board.data = {**h.board.data, "functions": [h.label, other]}
    h.reg.async_update_entity(A, labels={h.label, other})
    await _look(h)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    await h.switch.pause(other, hold="maintenance")  # (Exterior's pause: A off again, held by it)
    assert not h.reader.is_on(A) and h.switch.paused_list(other) == [A]
    res = await h.switch.board_onoff_back(op, "undo")
    assert [x["id"] for x in res["elsewhere"]] == [A] and not h.reader.is_on(A) and h.reader.is_on(B)
    assert A in h.switch.paused_list(other)
    await h.switch.resume(other, hold="maintenance")
    assert h.reader.is_on(A)


# ---------- R9-05: Undo with another hold and one unavailable


async def test_an_undo_passes_what_waits_to_the_hold_that_is_left(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await h.switch.pause(h.label, hold="maintenance")
    hass.states.async_set(B, "unavailable")
    await h.switch.board_onoff_back(op, "undo")
    assert h.switch.holds(h.label) == ["maintenance"]
    hass.states.async_set(B, "off")
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(A) and h.reader.is_on(B) and h.switch.holds(h.label) == []


# ---------- R9-06: a paused automation renamed


async def test_a_paused_automation_renamed_is_resumed_where_it_is(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maintenance")
    renamed = "automation.porch_renamed"
    h.reg.async_update_entity(A, new_entity_id=renamed)
    await settle(hass)
    r = await _call(hass, "functions_board", "resume", {"function": h.label, "hold": "maintenance"}, response=True)
    assert h.reader.is_on(renamed) and renamed in r["turned_on"] and r["let_go"] == [], r


async def test_another_at_a_paused_ones_old_entity_id_is_said_and_not_turned_on(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maintenance")
    renamed = "automation.porch_renamed"
    h.reg.async_update_entity(A, new_entity_id=renamed)
    await settle(hass)
    # another automation of the function given the old entity id, off
    await edit_auto(h, "a2", mode="queued")
    h.reg.async_update_entity(B, new_entity_id=A)
    await settle(hass)
    r = await _call(hass, "functions_board", "resume", {"function": h.label, "hold": "maintenance"}, response=True)
    assert h.reader.is_on(renamed), r
