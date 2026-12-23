"""(rc8) An outside recheck of 0.38.0rc7 (R7-01 to R7-08), its probes kept as cases with what rc8 does: a label's id
is that function, a version's options never collide and its ids are offered, the board's on and off taken back and
done again as each automation was left, holds of their own on a pause, the blueprints run by hand, unavailable
automations kept and said, and the outcome said as it was."""

import pytest
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from custom_components.functions_board import changes, switching
from custom_components.functions_board.entities import option_names
from custom_components.functions_board.gateway import Refused
from fb_home import auto_cfg, edit_auto, waiting, soon
from test_blueprints import settle, with_blueprint
from test_entities import _call, _home, _look
from test_rc4_review import same_name, two_porches

A = "automation.porch_on"
B = "automation.porch_off"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


def refusing(monkeypatch, h, svc=None):
    """The gateway's actions refused (only `svc`'s, when given), as Home Assistant can."""
    real = h.gw.action

    async def refuse(dom, s, *args, **kwargs):
        if svc is None or s == svc:
            raise Refused("failed", "test failure")
        return await real(dom, s, *args, **kwargs)

    monkeypatch.setattr(h.gw, "action", refuse)


# ---------- R7-01: the picker's id


async def test_a_hidden_functions_id_never_reaches_another_named_after_it(hass, tmp_path):
    h = await _home(hass, tmp_path)
    other = await two_porches(hass, h)
    h.reg.async_update_entity(B, labels={other.label_id})
    h.board.data = {**h.board.data, "functions": [other.label_id]}  # the renamed one hidden from the board
    await _look(h)
    writes = len(h.gw.log)
    for act in ("pause", "resume", "go_back", "save_version"):
        with pytest.raises(ServiceValidationError, match="isn't a function on the board"):
            await _call(hass, "functions_board", act, {"function": h.label, **({"name": "N"} if act == "save_version" else {})}, response=True)
    assert h.reader.is_on(A) and h.reader.is_on(B) and len(h.gw.log) == writes and not h.versions.list(other.label_id)


async def test_a_blueprints_label_picker_for_a_hidden_function_switches_nothing(hass, tmp_path):
    h = await _home(hass, tmp_path)
    other = await two_porches(hass, h)
    h.reg.async_update_entity(B, labels={other.label_id})
    h.board.data = {**h.board.data, "functions": [other.label_id]}
    await _look(h)
    hass.states.async_set("input_boolean.work", "off")
    await with_blueprint(h, "picker", "pause_while_on.yaml", {"functions": [h.label], "entity": "input_boolean.work"})
    hass.states.async_set("input_boolean.work", "on")
    await settle(hass)
    assert h.reader.is_on(A) and h.reader.is_on(B)


# ---------- R7-02: a version's name, its option and its id


async def test_a_name_is_the_version_named_so_now_and_an_id_stays_one(hass, tmp_path):
    """A name deleted and saved again is the new version's (said in the docs); its id is offered on the Version
    entity for an automation that must always mean one version, and the old id is refused with nothing changed."""
    h = await _home(hass, tmp_path)
    first = await h.switch.save(h.label, "Winter")
    await h.versions.remove(h.label, first["id"])
    await edit_auto(h, "a1", mode="queued")
    second = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="restart")
    await _look(h)
    assert hass.states.get("select.porch_version").attributes["version_ids"] == {"Winter": second["id"]}
    with pytest.raises(HomeAssistantError):
        await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": first["id"]})
    assert auto_cfg(hass, A).get("mode") == "restart"
    await _call(hass, "select", "select_option", {"entity_id": "select.porch_version", "option": "Winter"})
    assert auto_cfg(hass, A).get("mode") == "queued"


async def test_a_name_a_select_option_shows_is_refused_and_options_never_collide(hass, tmp_path):
    h = await _home(hass, tmp_path)
    one = await h.switch.save(h.label, "Winter")
    two = await h.switch.save(h.label, "Another")
    same_name(h, two["id"], "Winter")  # two kept under one name from before rc5
    await _look(h)
    token = f"Winter ({one['id'][:4]})"
    assert hass.states.get("select.porch_version").attributes["version_ids"][token] == one["id"]
    for name in (token, token.upper(), f"Winter ({one['id'][:8]})"):
        with pytest.raises(Refused, match="already"):
            await h.switch.save(h.label, name)
    assert await h.versions.edit(h.label, two["id"], token, None) == "name_taken"
    # (kept from before: a third saved under such a name) every version is still one option of its own
    vs = [{"id": one["id"], "name": "Winter"}, {"id": two["id"], "name": "Winter"}, {"id": "c" * 32, "name": token}]
    opts = option_names(vs, None)
    assert len(opts) == 3 and sorted(opts.values()) == sorted(v["id"] for v in vs) and opts[token] == "c" * 32


# ---------- R7-03, R7-04: the board's Undo and Redo


async def test_redo_after_an_undo_pauses_all_of_it_again(hass, tmp_path):
    h = await _home(hass, tmp_path)
    r = await h.switch.board_onoff(h.label, "pause")
    await h.gw.action("automation", "turn_on", {"entity_id": A})  # a person turns one back on
    u = await h.switch.board_onoff_back(r["op"], "undo")
    assert u["done"] == [B] and h.reader.is_on(A)
    assert h.switch.board_onoff_check(r["op"], "redo") == {"changed": [], "paused_changed": False, "n": 1, "held_by": []}
    # (rc11, choice 3) Redo of Pause is "pause it again now": all of it, A too, and Undo lets go of that pause
    redo = await h.switch.board_onoff_back(r["op"], "redo")
    assert sorted(redo["done"]) == sorted([A, B]) and not h.reader.is_on(A) and not h.reader.is_on(B)
    assert h.switch.holds(h.label) == [switching.PERSON]
    await h.switch.board_onoff_back(r["op"], "undo")
    assert h.reader.is_on(A) and h.reader.is_on(B) and waiting(h, h.label) == []


async def test_undo_still_works_whole(hass, tmp_path):
    h = await _home(hass, tmp_path)
    r = await h.switch.board_onoff(h.label, "pause")
    for _ in range(2):
        for direction, state in (("undo", True), ("redo", False)):
            result = await h.switch.board_onoff_back(r["op"], direction)
            assert set(result["done"]) == {A, B} and h.reader.is_on(A) is state and h.reader.is_on(B) is state
            assert sorted(waiting(h, h.label)) == ([] if state else sorted([A, B]))


async def test_undo_leaves_one_that_left_the_function_alone(hass, tmp_path):
    h = await _home(hass, tmp_path)
    r = await h.switch.board_onoff(h.label, "pause")
    h.reg.async_update_entity(A, labels=set())
    await _look(h)
    # (rc11, choice 5) no longer held once it is out, so back to what was wanted; what a person does to it then stays
    await soon(h)
    assert h.reader.is_on(A)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    u = await h.switch.board_onoff_back(r["op"], "undo")
    assert u["done"] == [B] and not h.reader.is_on(A) and waiting(h, h.label) == []


async def test_an_undo_refused_is_said_and_tried_again_by_itself(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    r = await h.switch.board_onoff(h.label, "pause")
    with monkeypatch.context() as m:
        refusing(m, h)
        u = await h.switch.board_onoff_back(r["op"], "undo")
    assert set(u["not"]) == {A, B} and not u["done"]
    # (rc11) the pause is let go; what didn't switch is still wanted on, and is asked again a while later
    assert h.switch.holds(h.label) == [] and h.board.pause.view(h.label)["pending"]
    await soon(h)
    assert h.reader.is_on(A) and h.reader.is_on(B) and not h.board.pause.data["wants"]


async def test_a_half_done_undo_finishes_by_itself(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    r = await h.switch.board_onoff(h.label, "pause")
    real = h.gw.action

    async def only_a(dom, svc, data, *args, **kwargs):
        ids = [x for x in data["entity_id"] if x == A]
        await real(dom, svc, {**data, "entity_id": ids}, *args, **kwargs)

    with monkeypatch.context() as m:
        m.setattr(h.gw, "action", only_a)
        u = await h.switch.board_onoff_back(r["op"], "undo")
    assert u["done"] == [A] and u["not"] == [B]
    await soon(h)
    assert h.reader.is_on(B) and not h.board.pause.data["wants"]


# ---------- R7-06: holds of their own


async def test_a_blueprints_resume_never_ends_a_pause_a_person_holds(hass, tmp_path):
    h = await _home(hass, tmp_path)
    flag = "input_boolean.maintenance"
    hass.states.async_set(flag, "off")
    await with_blueprint(h, "bp_qa", "pause_while_on.yaml", {"functions": [h.label], "entity": flag})
    await _call(hass, "functions_board", "pause", {"function": h.label})
    for s in ("on", "off"):
        hass.states.async_set(flag, s)
        await settle(hass)
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == [switching.PERSON]


@pytest.mark.parametrize("first", [0, 1])
async def test_two_holds_end_in_either_order(hass, tmp_path, first):
    h = await _home(hass, tmp_path)
    flags = ["input_boolean.maintenance", "input_boolean.vacation"]
    for i, flag in enumerate(flags):
        hass.states.async_set(flag, "off")
        await with_blueprint(h, f"hold{i}", "pause_while_on.yaml", {"functions": [h.label], "entity": flag}, alias=f"Hold {i}")
    for flag in flags:
        hass.states.async_set(flag, "on")
        await settle(hass)
    assert not h.reader.is_on(A) and len(h.switch.holds(h.label)) == 2
    hass.states.async_set(flags[first], "off")
    await settle(hass)
    assert not h.reader.is_on(A) and not h.reader.is_on(B)
    hass.states.async_set(flags[1 - first], "off")
    await settle(hass)
    assert h.reader.is_on(A) and h.reader.is_on(B) and h.switch.holds(h.label) == []


async def test_holds_by_the_action_let_go_in_either_order_and_a_person_ends_them_all(hass, tmp_path):
    h = await _home(hass, tmp_path)
    for first, second in (("m", "v"), ("v", "m")):
        for k in ("m", "v"):
            await _call(hass, "functions_board", "pause", {"function": h.label, "hold": k})
        res = await _call(hass, "functions_board", "resume", {"function": h.label, "hold": first}, response=True)
        assert res["turned_on"] == [] and not h.reader.is_on(A) and h.switch.holds(h.label) == [second]
        res = await _call(hass, "functions_board", "resume", {"function": h.label, "hold": second}, response=True)
        assert sorted(res["turned_on"]) == sorted([A, B]) and h.switch.holds(h.label) == [] and waiting(h, h.label) == []
    # a hold that isn't there changes nothing; Resume with none (a person, the board, the switch) ends every hold
    await _call(hass, "functions_board", "pause", {"function": h.label, "hold": "m"})
    res = await _call(hass, "functions_board", "resume", {"function": h.label, "hold": "x"}, response=True)
    assert res["turned_on"] == [] and res["held_by"] == ["m"] and not h.reader.is_on(A)
    await _call(hass, "functions_board", "pause", {"function": h.label})
    assert h.switch.holds(h.label) == ["m", switching.PERSON]
    await _look(h)
    assert hass.states.get("switch.porch_pause").attributes["held_by"] == ["m", "a person"]
    await _call(hass, "functions_board", "resume", {"function": h.label})
    assert h.reader.is_on(A) and h.switch.holds(h.label) == []


async def test_home_and_away_never_ends_a_pause_a_person_holds(hass, tmp_path):
    h = await _home(hass, tmp_path)
    hass.states.async_set("zone.home", "1")
    await with_blueprint(h, "solo", "home_away.yaml", {"presence": "zone.home", "pause_away": [h.label], "away_after": {"seconds": 0}})
    await _call(hass, "functions_board", "pause", {"function": h.label})
    for n in ("0", "1"):
        hass.states.async_set("zone.home", n)
        await settle(hass)
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == [switching.PERSON]


async def test_a_list_from_before_holds_is_a_persons(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label)
    # (rc11) as a layout from before kept it: carried over once, then out of the layout
    h.board.pause.data = {"holds": {}, "wants": {}, "exempt": [], "making": {}}
    lay = {**h.switch._layout_of(h.label), "paused": [A, B]}
    assert h.board.pause.carry_over({h.label: lay}) and "paused" not in lay and sorted(waiting(h)) == sorted([A, B])
    assert h.switch.holds(h.label) == [switching.PERSON]
    res = await h.switch.resume(h.label, hold="m")
    assert res["on"] == [] and not h.reader.is_on(A)


# ---------- R7-05: the blueprints run by hand


async def test_home_and_away_run_by_hand_with_nobody_known_does_nothing(hass, tmp_path):
    """Paused by Home and away itself (its own hold), then nobody known: run by hand, with Home Assistant's conditions
    skipped or not, it neither comes home nor goes away."""
    h = await _home(hass, tmp_path)
    hass.states.async_set("zone.home", "1")
    eid = await with_blueprint(h, "unknownhome", "home_away.yaml", {"presence": "zone.home", "pause_away": [h.label], "away_after": {"seconds": 0}})
    hass.states.async_set("zone.home", "0")
    await settle(hass)
    assert not h.reader.is_on(A) and h.switch.holds(h.label) == ["unknownhome"]
    hass.states.async_set("zone.home", "unavailable")
    await settle(hass)
    for skip in (None, True, False):
        await _call(hass, "automation", "trigger", {"entity_id": eid, **({} if skip is None else {"skip_condition": skip})})
        await settle(hass)
        assert not h.reader.is_on(A) and not h.reader.is_on(B) and h.switch.holds(h.label) == ["unknownhome"]


async def test_pause_while_on_run_by_hand_follows_the_entity(hass, tmp_path):
    h = await _home(hass, tmp_path)
    flag = "input_boolean.work"
    hass.states.async_set(flag, "on")
    eid = await with_blueprint(h, "manualpause", "pause_while_on.yaml", {"functions": [h.label], "entity": flag})
    for state, on in (("on", False), ("unavailable", False), ("off", True)):
        hass.states.async_set(flag, state)
        await settle(hass)
        if state == "on":
            await h.switch.pause(h.label, hold="manualpause")
        await _call(hass, "automation", "trigger", {"entity_id": eid})
        await settle(hass)
        assert h.reader.is_on(A) is on, state


async def test_a_version_while_on_run_by_hand_follows_the_entity(hass, tmp_path):
    h = await _home(hass, tmp_path)
    flag = "input_boolean.work"
    await h.switch.save(h.label, "On profile")
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    await h.switch.save(h.label, "Off profile")
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    hass.states.async_set(flag, "on")
    eid = await with_blueprint(h, "manualversion", "version_while_on.yaml", {"function": h.label, "entity": flag, "version_on": "On profile", "version_off": "Off profile", "on_off_only": True})
    await _call(hass, "automation", "trigger", {"entity_id": eid})
    await settle(hass)
    assert h.reader.is_on(A)
    hass.states.async_set(flag, "unknown")
    await settle(hass)
    await _call(hass, "automation", "trigger", {"entity_id": eid})
    await settle(hass)
    assert h.reader.is_on(A)


# ---------- R7-07, R7-08: what the board's on and off says


async def test_resume_from_the_board_says_what_is_unavailable_and_keeps_it(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.board_onoff(h.label, "pause")
    hass.states.async_set(B, "unavailable")
    r = await h.switch.board_onoff(h.label, "resume")
    assert r["on"] == [A] and r["waiting"] == [B]
    # (rc11) it comes on by itself once it is back: no second Resume
    hass.states.async_set(B, "off")
    await soon(h)
    assert h.reader.is_on(B)


async def test_all_on_keeps_what_is_unavailable(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.board_onoff(h.label, "pause")
    hass.states.async_set(B, "unavailable")
    r = await h.switch.board_onoff(h.label, "all")
    assert r["on"] == [A] and r["waiting"] == [B] and h.switch.holds(h.label) == []
    hass.states.async_set(B, "off")
    await soon(h)
    assert h.reader.is_on(B)


async def test_a_refused_as_saved_is_said_as_a_failure(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    await _look(h)
    said = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, said.append)
    with monkeypatch.context() as m:
        refusing(m, h)
        r = await h.switch.board_onoff(h.label, "version", vid=v["id"])
    await settle(hass)
    assert set(r["not"]) == {A, B}
    kinds = [(x["kind"], x.get("code")) for x in said]
    assert kinds == [(changes.FAILED, "not_done")], said
    said.clear()
    r = await h.switch.board_onoff(h.label, "version", vid=v["id"])
    await settle(hass)
    assert [x["kind"] for x in said] == [changes.MADE_ACTIVE]


async def test_one_refused_half_of_a_version_is_said_as_partly(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    v = await h.switch.save(h.label, "Half")
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    await _look(h)
    said = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, said.append)
    with monkeypatch.context() as m:
        refusing(m, h, "turn_off")
        r = await h.switch.board_onoff(h.label, "version", vid=v["id"])
    await settle(hass)
    assert r["on"] == [B] and r["not"] == [A]
    assert [(x["kind"], x.get("code"), x.get("count")) for x in said] == [(changes.FAILED, "partly", 1)]


async def test_who_holds_a_pause_is_anonymised_in_the_diagnostics(hass, tmp_path, hass_ws_client):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="Bramblewood shed")
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True})
    res = await ws.receive_json()
    assert res["success"], res
    holds = next(iter(res["result"]["pause_facts"]["functions"].values()))["holds"]
    import re as _re  # noqa: PLC0415
    assert len(holds) == 1 and "bramblewood" not in str(res["result"]).lower(), (holds, [m.group(0) for m in _re.finditer(r".{0,80}ramblewood.{0,20}", str(res["result"]))][:3])
