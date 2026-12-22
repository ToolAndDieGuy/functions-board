"""(0.38.0rc11) The outside recheck of 0.38.0rc10 (R10-01 to R10-08): its probes, held to what rc11 does. A second
function reloading a paused automation on; every form of `initial_state` Home Assistant takes; an older "on" kept
after a newer "off"; Undo after a version said off; the dry run by who each automation is; one renamed; a second
maintenance pause over automations another function holds."""

from __future__ import annotations

from pathlib import Path

from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import label_registry as lr
import pytest

from fb_home import edit_auto, waiting
from test_blueprints import settle
from test_entities import _call, _home, _look
from test_switching import _add_auto

A, B = "automation.porch_on", "automation.porch_off"


async def _exterior(h, *members):
    other = lr.async_get(h.hass).async_create("Exterior").label_id
    h.board.data = {**h.board.data, "functions": [h.label, other]}
    for eid in members:
        h.reg.async_update_entity(eid, labels={h.label, other})
    await _look(h)
    return other


async def _apply(h, fn, v, only=False, dry=False):
    return await _call(h.hass, "functions_board", "make_version_active", {"function": fn, "version": v["id"], "on_off_only": only, "dry_run": dry}, response=True)


def _watch(hass, eid):
    """What B ran, with what makes it run fired the moment it is seen on."""
    states, seen = [], []
    hass.bus.async_listen("review_observed", seen.append)

    @callback
    def observe(ev):
        s = ev.data.get("new_state")
        if s and s.entity_id == eid:
            states.append(s.state)
            if s.state == "on" and states.count("on") == 1:
                hass.bus.async_fire("review_tick")

    hass.bus.async_listen("state_changed", observe)
    return states, seen


# ---------- R10-01, R10-02: loaded on while held


@pytest.mark.parametrize("cross", [True, False])
@pytest.mark.parametrize("initial", [True, "on", "true", 1])
async def test_nothing_is_loaded_on_while_any_pause_holds_it(hass, tmp_path, cross, initial):
    h = await _home(hass, tmp_path)
    fn = await _exterior(h, B) if cross else h.label
    await edit_auto(h, "a2", initial_state=initial, triggers=[{"trigger": "event", "event_type": "review_tick"}], actions=[{"event": "review_observed"}])
    await settle(hass)
    v = await h.switch.save(fn, "Day")
    await edit_auto(h, "a2", initial_state=False)
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    dry = await _apply(h, fn, v, dry=True)
    assert "Porch off" in dry["refused"] and "Porch is paused" in dry["refused"]
    with pytest.raises(HomeAssistantError, match="would come on"):
        await _apply(h, fn, v)
    await settle(hass)
    hass.bus.async_fire("review_tick")
    await settle(hass)
    assert not seen and "on" not in states and not h.reader.is_on(B)
    # and from the board: its own function's pause ends with it, another's still refuses
    if cross:
        r = await h.board.switch.preflight(fn, await h.switch.plan(fn, v["id"]))
        assert r is not None and r.code == "held_load"
    else:
        assert (await h.switch.apply(fn, v["id"]))["ok"] and h.reader.is_on(B) and not h.switch.holds(fn)


@pytest.mark.parametrize("initial", [False, "off", "false", 0, None])
async def test_what_loads_off_is_written_while_held(hass, tmp_path, initial):
    h = await _home(hass, tmp_path)
    await edit_auto(h, "a2", mode="queued", **({} if initial is None else {"initial_state": initial}))
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    v = await h.switch.save(h.label, "Day")
    await edit_auto(h, "a2", mode="single")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.pause(h.label, hold="maintenance")
    states, _seen = _watch(hass, B)
    r = await _apply(h, h.label, v)
    assert r["made_active"] and "on" not in states and B in waiting(h)


async def test_a_blueprint_that_comes_up_on_is_refused_while_held(hass, tmp_path):
    h = await _home(hass, tmp_path)
    folder = Path(hass.config.path("blueprints", "automation", "review"))
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "one.yaml").write_text("""blueprint:
  name: Check initial state
  domain: automation
  input:
    tick:
      name: Event name
      selector:
        text: {}
initial_state: true
triggers:
  - trigger: event
    event_type: !input tick
actions:
  - event: review_observed
""")
    cfg = lambda tick: {"id": "audit", "alias": "Review automation", "use_blueprint": {"path": "review/one.yaml", "input": {"tick": tick}}}  # noqa: E731
    eid = await _add_auto(h, "audit", cfg("review_tick"))
    await settle(hass)
    v = await h.switch.save(h.label, "Before")
    await h.gw.config_save("automation", "audit", cfg("another_tick"))
    await settle(hass)
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, eid)
    assert "Review automation" in (await _apply(h, h.label, v, dry=True))["refused"]
    with pytest.raises(HomeAssistantError, match="would come on"):
        await _apply(h, h.label, v)
    await settle(hass)
    assert "on" not in states and not seen
    # (a config that is still a blueprint's inputs is filled in before it is asked; one that can't be tells nothing)
    assert (await h.reader.filled(cfg("x")))["initial_state"] is True and "use_blueprint" in cfg("x")
    assert await h.reader.filled({"id": "a", "use_blueprint": {"path": "review/gone.yaml", "input": {}}}) is None


async def test_one_disabled_and_renamed_since_is_still_refused(hass, tmp_path):
    """(the audit's A03) looked for where it is now, not where the version knew it."""
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Day")
    h.reg.async_update_entity(B, new_entity_id="automation.renamed")
    h.reg.async_update_entity("automation.renamed", disabled_by=er.RegistryEntryDisabler.USER)
    await settle(hass)
    await h.switch.pause(h.label, hold="maintenance")
    dry = await _apply(h, h.label, v, dry=True)
    assert "would come on" in dry["refused"], dry["refused"]


# ---------- R10-03: the newest decision


@pytest.mark.parametrize("only", [True, False])
@pytest.mark.parametrize("began_on", [True, False])
async def test_a_newer_off_replaces_an_older_on_that_waited(hass, tmp_path, only, began_on):
    h = await _home(hass, tmp_path)
    fn = await _exterior(h, A)
    day = await h.switch.save(fn, "Day")
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    night = await h.switch.save(fn, "Night")
    if began_on:
        await h.gw.action("automation", "turn_on", {"entity_id": A})
    await h.switch.pause(h.label, hold="maintenance")
    await _apply(h, fn, day, only)
    assert A in waiting(h)
    await _apply(h, fn, night, only)
    assert A not in waiting(h)
    await h.switch.resume(h.label, hold="maintenance")
    assert not h.reader.is_on(A) and h.reader.is_on(B)


# ---------- R10-04: Undo of an older Pause


@pytest.mark.parametrize("only", [True, False])
async def test_undo_of_a_pause_after_a_version_said_off_turns_nothing_on(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    night = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": [A, B]})
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await _apply(h, h.label, night, only)
    await h.switch.board_onoff_back(op, "undo")
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == []


@pytest.mark.parametrize("only", [True, False])
async def test_an_old_undo_adds_nothing_to_a_newer_pause(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    night = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": [A, B]})
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await h.switch.resume(h.label)
    await h.switch.pause(h.label, hold="maintenance")
    await _apply(h, h.label, night, only)
    await h.switch.board_onoff_back(op, "undo")
    assert h.switch.holds(h.label) == ["maintenance"] and waiting(h) == []
    await h.switch.resume(h.label, hold="maintenance")
    assert not h.reader.is_on(A) and not h.reader.is_on(B)


# ---------- R10-05: the dry run


@pytest.mark.parametrize("only", [True, False])
async def test_two_of_one_name_are_told_apart(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    fn = await _exterior(h, A)
    for eid in (A, B):
        h.reg.async_update_entity(eid, name="Patio")
    await _look(h)
    v = await h.switch.save(h.label, "Day")
    await h.switch.pause(fn, hold="maintenance")
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    w = (await _apply(h, h.label, v, only, dry=True))["would"]
    assert w["turn_on"] == [f"Patio ({B})"] and [x["entity_id"] for x in w["held_elsewhere"]] == [A]
    await _apply(h, h.label, v, only)
    assert not h.reader.is_on(A) and h.reader.is_on(B)


@pytest.mark.parametrize("only", [True, False])
async def test_one_renamed_is_held_where_it_is(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    fn = await _exterior(h, A)
    day = await h.switch.save(fn, "Day")
    await h.switch.pause(h.label, hold="maintenance")
    h.reg.async_update_entity(A, new_entity_id="automation.renamed")
    await settle(hass)
    w = (await _apply(h, fn, day, only, dry=True))["would"]
    r = await _apply(h, fn, day, only)
    assert w["turn_on"] == [] and [x["entity_id"] for x in w["held_elsewhere"]] == [x["entity_id"] for x in r["held_elsewhere"]] == ["automation.renamed"]


# ---------- R10-07, R10-08


async def test_undo_of_a_pause_follows_a_rename(hass, tmp_path):
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    h.reg.async_update_entity(A, new_entity_id="automation.renamed")
    await settle(hass)
    await h.switch.board_onoff_back(op, "undo")
    assert h.reader.is_on("automation.renamed") and h.reader.is_on(B)


@pytest.mark.parametrize("first", ["porch", "exterior"])
async def test_a_second_maintenance_pause_holds_what_the_first_lets_go(hass, tmp_path, first):
    h = await _home(hass, tmp_path)
    fn = await _exterior(h, A)
    await h.switch.pause(h.label, hold="porch_owner")
    r = await _call(hass, "functions_board", "pause", {"function": fn, "hold": "exterior_owner"}, response=True)
    assert r["turned_off"] == [] and h.switch.holds(fn) == ["exterior_owner"]
    order = [(h.label, "porch_owner"), (fn, "exterior_owner")]
    for i, (f, hold) in enumerate(order if first == "porch" else reversed(order)):
        await h.switch.resume(f, hold=hold)
        assert h.reader.is_on(A) is (i == 1)


async def test_the_two_maintenance_blueprints_hold_an_all_off_function(hass, tmp_path):
    """(the audit's A02) paused while a version with everything off is on: the next version's on waits."""
    h = await _home(hass, tmp_path)
    day = await h.switch.save(h.label, "Day")
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    await _call(hass, "functions_board", "pause", {"function": h.label, "hold": "maintenance"})
    await _apply(h, h.label, day)
    assert not h.reader.is_on(A) and sorted(waiting(h)) == sorted([A, B])
    await _call(hass, "functions_board", "resume", {"function": h.label, "hold": "maintenance"})
    assert h.reader.is_on(A) and h.reader.is_on(B)
