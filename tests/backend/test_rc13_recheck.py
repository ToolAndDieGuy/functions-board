"""(0.38.0rc14) The outside recheck of 0.38.0rc13 (R13-01 to R13-09): its probes, held to what rc14 does, and what the
random suite found on the way. Two boundaries: nothing the integration writes has Home Assistant load an automation
turned on while a pause holds it; and whoever asks is answered about what they asked for, whatever else a pass does."""

from __future__ import annotations

from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er, label_registry as lr, restore_state
from homeassistant.helpers.dispatcher import async_dispatcher_connect
import pytest

from custom_components.functions_board import _load_pause, putback
from custom_components.functions_board.const import SIGNAL_UPDATED
from custom_components.functions_board.gateway import Refused

from fb_home import edit_auto, soon, waiting
from test_blueprint_versions import CFG, USE, _apply, _echo, _old
from test_blueprints import settle, with_blueprint
from test_entities import _call, _home, _look
from test_putback import _snap, _ticks
from test_remove import _ask
from test_switching import _add_auto

A, B = "automation.porch_on", "automation.porch_off"


async def _exterior(h):
    other = lr.async_get(h.hass).async_create("Exterior").label_id
    h.board.data = {**h.board.data, "functions": [h.label, other]}
    h.reg.async_update_entity(B, labels={other})
    await _look(h)
    return other


def _watch(hass, eid):
    """What it ran, with what makes it run fired the moment it is seen on."""
    states, seen = [], []
    hass.bus.async_listen("review_observed", seen.append)

    @callback
    def observe(event):
        s = event.data.get("new_state")
        if s and s.entity_id == eid:
            states.append(s.state)
            if s.state == "on" and states.count("on") == 1:
                hass.bus.async_fire("review_tick")

    hass.bus.async_listen("state_changed", observe)
    return states, seen


async def _event_auto(h, **kwargs):
    await edit_auto(h, "a2", triggers=[{"trigger": "event", "event_type": "review_tick"}], actions=[{"event": "review_observed"}], **kwargs)
    await settle(h.hass)


# ---------- R13-01: a pause from before, carried over


@pytest.mark.parametrize("inside", [True, False])
async def test_a_pause_carried_over_never_turns_on_another_automation(hass, tmp_path, inside, caplog):
    """One it had off is deleted since, and another has its entity id, in the function or not."""
    h = await _home(hass, tmp_path)
    await h.switch.delete_item(B, cause="item", label=h.label)
    await settle(hass)
    other = await _add_auto(h, "different", {"id": "different", "alias": "Porch off", "initial_state": False, "triggers": [{"trigger": "event", "event_type": "review_tick"}], "actions": [{"event": "review_observed"}]}, label=inside)
    assert other == B
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    h.board.data["layouts"][h.label].update(paused=[A, B], pausedIds={A: "a1", B: "a2"}, holds=["maintenance"])
    states, seen = _watch(hass, B)
    await _load_pause(hass, h.board)
    await h.board.pause._reconcile_alone()
    assert h.switch.holds(h.label) == ["maintenance"] and not h.reader.is_on(A) and "is gone or no longer in it" in caplog.text
    await h.switch.resume(h.label, hold="maintenance")
    await soon(h)
    assert h.reader.is_on(A) and not h.reader.is_on(B) and not seen and "on" not in states


async def test_a_pause_carried_over_follows_a_rename_and_leaves_what_was_taken_out(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    h.reg.async_update_entity(A, new_entity_id="automation.renamed")
    h.reg.async_update_entity(B, labels=set())
    assert h.board.pause.carry_over({h.label: {"paused": [A, B], "pausedIds": {A: "a1", B: "a2"}}})
    await h.board.pause._reconcile_alone()
    assert not h.reader.is_on(B), "taken out of the function, it is nobody's to turn on"
    await h.switch.resume(h.label)
    assert h.reader.is_on("automation.renamed") and not h.reader.is_on(B)


# ---------- R13-02: loaded on into a pause


async def test_put_back_leaves_one_that_would_come_on(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _event_auto(h, initial_state=True)
    sid = await _snap(h)
    await edit_auto(h, "a2", initial_state=False, mode="queued")
    await edit_auto(h, "a1", mode="queued")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    steps = putback.public(await h.board.putback.plan(sid))
    r = await h.board.putback.apply(sid, _ticks(steps, [f"automation:{A}", f"automation:{B}"]))
    await settle(hass)
    await soon(h)
    rows = {x["key"]: x for x in r["rows"]}
    assert rows[f"automation:{A}"]["state"] == "done"
    assert rows[f"automation:{B}"]["state"] == "not" and "would come on" in rows[f"automation:{B}"]["why"] and "resume Porch first" in rows[f"automation:{B}"]["why"]
    assert not seen and "on" not in states and (await h.gw.config_stored("automation", "a2"))["mode"] == "queued"
    await h.switch.resume(h.label, hold="maintenance")
    r = await h.board.putback.apply(sid, _ticks(putback.public(await h.board.putback.plan(sid)), [f"automation:{B}"]))
    assert r["rows"][0]["state"] == "done"


async def test_put_back_makes_one_again_into_a_pause(hass, tmp_path):
    """A snapshot doesn't say on or off: made again during a pause, it comes on when that ends, as a new one does."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    sid = await _snap(h)
    await h.switch.delete_item(B, cause="item", label=h.label)
    await settle(hass)
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    steps = putback.public(await h.board.putback.plan(sid))
    r = await h.board.putback.apply(sid, _ticks(steps, [s["key"] for s in steps if B in s["key"]]))
    await settle(hass)
    await soon(h)
    assert all(x["state"] == "done" for x in r["rows"]) and not seen and "on" not in states and waiting(h) == sorted([A, B]), r
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)


@pytest.mark.parametrize("initial", [True, None, False])
async def test_made_again_into_a_pause(hass, tmp_path, initial):
    h = await _home(hass, tmp_path)
    await _event_auto(h, **({} if initial is None else {"initial_state": initial}))
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await settle(hass)
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    if initial:
        with pytest.raises(Refused, match="would come on as Home Assistant loads it while Porch is paused"):
            await h.switch.restore_kept(kid)
        assert h.kept.get(kid) is not None and await h.gw.config_stored("automation", "a2") is None
        await h.switch.resume(h.label, hold="maintenance")
        assert (await h.switch.restore_kept(kid))["ok"]
        return
    assert (await h.switch.restore_kept(kid))["ok"]
    await settle(hass)
    await soon(h)
    assert not seen and "on" not in states and waiting(h) == sorted([A, B])
    assert (await h.gw.config_stored("automation", "a2")).get("initial_state") is initial, "its own config is what is kept"
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)


@pytest.mark.parametrize("forgot", [False, True])
async def test_a_version_makes_one_again_off_while_paused(hass, tmp_path, forgot):
    """forgot (rc15): Home Assistant no longer remembers whose it was, so only the version says."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    v = await h.switch.save(h.label, "Day")
    await h.switch.delete_item(B, cause="item", label=h.label)
    await settle(hass)
    if forgot:
        h.reg.deleted_entities.clear()
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    dry = await _apply(h, v["id"], dry_run=True)
    assert dry["refused"] is None
    r = await _apply(h, v["id"])
    await settle(hass)
    await soon(h)
    assert r["made_active"] and not seen and "on" not in states and B in waiting(h)
    assert "initial_state" not in await h.gw.config_stored("automation", "a2")
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)


async def test_deleted_while_paused_it_comes_back_on_with_the_rest(hass, tmp_path):
    """Found by the random suite: its copy said off, since the pause had it off."""
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label)
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await settle(hass)
    await h.switch.restore_kept(kid)
    await h.switch.resume(h.label)
    await soon(h)
    assert h.reader.is_on(B)


async def test_one_that_was_off_is_made_off(hass, tmp_path):
    """Made again long after (Home Assistant remembers how one was for a week), it came on by default for a moment, and
    could run."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await settle(hass)
    data = restore_state.async_get(hass)
    for kept in ("last_states", "last_states_by_entity_id", "last_states_by_entity_registry_id"):
        getattr(data, kept, {}).clear()
    states, seen = _watch(hass, B)
    assert (await h.switch.restore_kept(kid))["ok"]
    await settle(hass)
    assert not seen and "on" not in states and h.reader.is_on(B) is False
    assert "initial_state" not in await h.gw.config_stored("automation", "a2")


async def test_one_a_version_has_off_is_made_off(hass, tmp_path):
    """On when it was deleted, off in the version: it came on for a moment before it was turned off."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    v = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.delete_item(B, cause="item", label=h.label)
    await settle(hass)
    states, seen = _watch(hass, B)
    assert (await _apply(h, v["id"]))["made_active"]
    await settle(hass)
    assert not seen and "on" not in states and h.reader.is_on(B) is False


async def test_one_is_not_enabled_into_a_pause(hass, tmp_path):
    h = await _home(hass, tmp_path)
    h.reg.async_update_entity(B, disabled_by=er.RegistryEntryDisabler.USER)
    await settle(hass)
    await h.switch.pause(h.label, hold="maintenance")
    with pytest.raises(Refused, match="resume Porch first"):
        await h.gw.entity_update(B, {"disabled_by": None}, who=h.reader.who(B))
    await h.switch.resume(h.label, hold="maintenance")
    await h.gw.entity_update(B, {"disabled_by": None}, who=h.reader.who(B))


# ---------- R13-03: old versions and blueprints, each piece by itself


@pytest.mark.parametrize("other", ["disabled", "not loaded"])
async def test_an_old_version_with_one_piece_unknown_keeps_what_it_knows(hass, tmp_path, other, monkeypatch):
    h = await _echo(hass, tmp_path)
    if other == "disabled":
        h.reg.async_update_entity(B, disabled_by=er.RegistryEntryDisabler.USER)
        await settle(hass)
    v = await h.switch.save(h.label, "Original")
    _old(h, v["id"])
    await h.gw.config_save("automation", "echo", {**CFG, "use_blueprint": {**USE, "input": {"tick": "two"}}})
    await settle(hass)
    if other == "not loaded":
        real = h.reader.with_inputs

        async def unknown(reads, dom, uid, cfg):
            return ("unknown", None) if uid == "a2" else await real(reads, dom, uid, cfg)

        monkeypatch.setattr(h.reader, "with_inputs", unknown)
    dry = await _apply(h, v["id"], dry_run=True)
    assert dry["refused"] and "without its blueprint" in dry["refused"]
    with pytest.raises(HomeAssistantError, match="without its blueprint"):
        await _apply(h, v["id"])
    assert "use_blueprint" in await h.gw.config_stored("automation", "echo")
    snap = (await h.versions.async_get(h.label, v["id"]))["snapshot"]
    assert snap["filled"] and ("inputs" in snap) is (other == "disabled")


async def test_an_old_version_with_a_blueprint_switched_off(hass, tmp_path):
    """Switched off in the registry it isn't running: what its file fills in to is what it is told by."""
    h = await _echo(hass, tmp_path)
    v = await h.switch.save(h.label, "Original")
    _old(h, v["id"])
    eid = h.reg.async_get_entity_id("automation", "automation", "echo")
    h.reg.async_update_entity(eid, disabled_by=er.RegistryEntryDisabler.USER)
    await settle(hass)
    await h.switch.stamp(h.label)
    snap = (await h.versions.async_get(h.label, v["id"]))["snapshot"]
    assert "inputs" in snap and "use_blueprint" in snap["items"][eid]["cfg"]


async def test_one_not_told_yet_is_never_taken_for_plain(hass, tmp_path, monkeypatch):
    h = await _echo(hass, tmp_path)
    v = await h.switch.save(h.label, "Original")
    _old(h, v["id"])
    await h.gw.config_save("automation", "echo", {**CFG, "use_blueprint": {**USE, "input": {"tick": "two"}}})
    await settle(hass)

    async def unknown(*_a):
        return "unknown", None

    monkeypatch.setattr(h.reader, "with_inputs", unknown)
    with pytest.raises(HomeAssistantError, match="without its blueprint"):
        await _apply(h, v["id"])


# ---------- R13-04, R13-05: answered about what was asked; each asked again on its own


@pytest.mark.parametrize("only", [True, False])
async def test_another_functions_failure_is_not_this_ones(hass, tmp_path, monkeypatch, only):
    h = await _home(hass, tmp_path)
    other = await _exterior(h)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    v = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    await h.switch.pause(other, hold="maint")
    real, stuck = h.gw.action, [True]

    async def not_b(dom, svc, data=None, *args, **kwargs):
        if stuck and svc == "turn_on" and B in data["entity_id"]:
            raise Refused("failed", "Exterior failed")
        return await real(dom, svc, data, *args, **kwargs)

    monkeypatch.setattr(h.gw, "action", not_b)
    r = await h.switch.resume(other, hold="maint")
    assert (r["not"], r["why"]) == ([B], "Exterior failed")
    await soon(h)  # (asked again as often as it is: from here on any pass tries it, and fails)
    await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": v["id"], "on_off_only": only}, response=True)
    r = await h.switch.board_onoff(h.label, "all")
    assert (r["on"], r["not"], r["why"]) == ([A], [], None)
    back = await h.switch.board_onoff_back(r["op"], "undo")
    assert (back["done"], back["not"]) == ([A], [])
    stuck.clear()
    await h.board.pause._reconcile_alone()
    assert h.reader.is_on(B), "and it is asked again for the one who asked"


async def test_each_is_asked_again_on_its_own_count(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    other = await _exterior(h)
    await soon(h)
    calls = []

    async def fail(_dom, _svc, data, *args, **kwargs):
        calls.append(data["entity_id"])
        raise Refused("failed", "Not now")

    monkeypatch.setattr(h.gw, "action", fail)
    await h.switch.pause(other, hold="first")
    await soon(h)
    n = len(calls)
    assert n == 4
    await h.switch.pause(h.label, hold="second")
    await soon(h)
    assert sum(A in x for x in calls[n:]) == 4, calls


async def test_a_prompt_look_is_not_kept_waiting_by_a_retry(hass, tmp_path):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await soon(h)
    p.soon(30)
    late = p._later_due
    p.soon()
    assert p._later_due < late - 20
    p.soon(30)
    assert p._later_due < late - 20
    await soon(h)


# ---------- R13-06: hidden while paused


async def test_the_blueprint_that_paused_a_function_ends_it_though_it_is_hidden(hass, tmp_path, hass_ws_client):
    h = await _home(hass, tmp_path)
    flag = "input_boolean.maintenance"
    hass.states.async_set(flag, "off")
    await with_blueprint(h, "work", "pause_while_on.yaml", {"functions": [h.label], "entity": flag}, alias="Work")
    hass.states.async_set(flag, "on")
    await settle(hass)
    ws = await hass_ws_client(hass)
    assert (await _ask(ws, {"type": "functions_board/set_functions", "functions": []}))["success"]
    state = (await _ask(ws, {"type": "functions_board/pause_state"}))["result"]["functions"]
    assert state[h.label]["holds"] == ["work"], "its pause is still said"
    hass.states.async_set(flag, "off")
    await settle(hass)
    await soon(h)
    assert not h.board.pause.holds(h.label) and h.reader.is_on(A) and h.reader.is_on(B)
    with pytest.raises(HomeAssistantError, match="isn't a function on the board"):
        await _call(hass, "functions_board", "pause", {"function": h.label})


async def test_a_hidden_functions_automation_is_its_own_still(hass, tmp_path):
    """Found by the random suite: switched while the other was hidden, the shared one lost its label (or was parked)."""
    h = await _home(hass, tmp_path)
    other = await _exterior(h)
    h.reg.async_update_entity(A, labels={h.label, other})
    v = await h.switch.save(h.label, "Day")
    empty = await h.switch.save(other, "Exterior")
    await h.switch.pause(h.label, hold="m")
    h.board.data = {**h.board.data, "functions": [other]}
    assert (await h.switch.apply(other, empty["id"], attended=True))["ok"]
    assert h.reg.async_get(A).labels == {h.label, other} and not h.reader.is_on(A) and v


async def test_its_own_label_is_no_setting_of_a_piece(hass, tmp_path):
    """The first version of a function nothing is kept of yet says the same as the next one."""
    h = await _home(hass, tmp_path)
    h.board.data = {"functions": [], "layouts": {}}
    first = await h.switch.now(h.label)
    assert first["items"][A]["reg"]["labels"] == []
    v = await h.switch.save(h.label, "First")
    plan = await h.switch.plan(h.label, v["id"])
    assert plan["reg"] == [] and plan["is_active"]


# ---------- R13-07 to R13-09: Undo and Redo


async def test_undo_takes_no_more_holds_than_there_is_room_for(hass, tmp_path):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await h.switch.pause(h.label, hold="old")
    op = (await h.switch.board_onoff(h.label, "resume"))["op"]
    for i in range(49):
        await h.switch.pause(h.label, hold=f"new{i}")
    await h.switch.pause(h.label)
    before = p.holds(h.label)
    with pytest.raises(Refused, match="nothing was changed"):
        await h.switch.board_onoff_back(op, "undo")
    assert p.holds(h.label) == before
    await h.switch.resume(h.label, hold="new0")
    await h.switch.board_onoff_back(op, "undo")
    assert "old" in p.holds(h.label) and len(p.holds(h.label)) == 50


async def test_a_label_made_again_is_another_function(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maint")
    op = (await h.switch.board_onoff(h.label, "resume"))["op"]
    await h.switch.pause(h.label, hold="maint")
    reg = lr.async_get(hass)
    reg.async_delete(h.label)
    new = reg.async_create("Porch")  # (at once: nothing has looked in between)
    assert new.label_id == h.label
    h.reg.async_update_entity(B, labels={new.label_id})
    await settle(hass)
    await soon(h)
    assert h.board.pause.holds(h.label) == [] and h.reader.is_on(B)
    with pytest.raises(Refused, match="can't be taken back"):
        await h.switch.board_onoff_back(op, "undo")
    assert h.reader.is_on(B)


async def test_redo_says_what_a_hand_left_on(hass, tmp_path):
    """The newest decision stands: turned on by hand while another held it, it stays on, and Redo says so."""
    h = await _home(hass, tmp_path)
    op = (await h.switch.board_onoff(h.label, "pause"))["op"]
    await h.switch.board_onoff_back(op, "undo")
    await h.switch.pause(h.label, hold="maintenance")
    await _call(hass, "automation", "turn_on", {"entity_id": B})
    r = await h.switch.board_onoff_back(op, "redo")
    assert h.reader.is_on(B) and r["changed"] == [B] and h.board.pause.holds(h.label) == ["maintenance", "@person"]


# ---------- the integration turned off


async def test_turned_off_it_changes_nothing(hass, tmp_path, hass_ws_client):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Day")
    ws = await hass_ws_client(hass)
    # (0.38.0rc25) an open board is told, and one opened now reads it: it shows, and changes nothing
    told = []
    async_dispatcher_connect(hass, SIGNAL_UPDATED, lambda msg: told.append(msg) if msg.get("what") == "set_up" else None)
    assert (await _ask(ws, {"type": "functions_board/get"}))["result"]["set_up"] is True
    assert await hass.config_entries.async_unload(h.entry.entry_id)
    await hass.async_block_till_done()
    assert [m["on"] for m in told] == [False] and (await _ask(ws, {"type": "functions_board/get"}))["result"]["set_up"] is False
    for svc, data in (("pause", {}), ("resume", {}), ("save_version", {"name": "x"}), ("make_version_active", {"version": v["id"]})):
        with pytest.raises(HomeAssistantError, match="turned off in Home Assistant"):
            await _call(hass, "functions_board", svc, {"function": h.label, **data})
    for msg in ({"type": "functions_board/fn_onoff", "label": h.label, "what": "pause"}, {"type": "functions_board/set_functions", "functions": []}):
        r = await _ask(ws, msg)
        assert not r["success"] and r["error"]["code"] == "not_set_up" and "turned off" in r["error"]["message"], r
    with pytest.raises(Refused, match="turned off"):
        h.gw.ready()
    assert h.reader.is_on(A) and len(h.versions.list(h.label)) == 1
    assert (await _ask(ws, {"type": "functions_board/versions", "label": h.label}))["success"], "reading still answers"
    assert await hass.config_entries.async_setup(h.entry.entry_id)
    await hass.async_block_till_done()
    assert [m["on"] for m in told] == [False, True]
    await _call(hass, "functions_board", "pause", {"function": h.label})
    assert not h.reader.is_on(A)
