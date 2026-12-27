"""(0.38.0rc11) pause.py by itself: what is kept made sound, how Home Assistant reads `initial_state`, holds and their
tokens, the plan, Undo as its own inverse, a pause from before carried over, and what loading on while held comes to.
The orders of steps are test_pause_model.py's."""

from __future__ import annotations

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er, label_registry as lr
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_component import DATA_INSTANCES
import pytest
from pytest_homeassistant.common import flush_store

from custom_components.functions_board import changes, pause, version_check
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.pause import PERSON, _clean, loads_on
from custom_components.functions_board.unfinished import marked

from fb_home import edit_auto, soon, waiting
from test_blueprints import settle
from test_entities import _call, _home, _look
from test_switching import _add_auto

A, B = "automation.porch_on", "automation.porch_off"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


def test_what_is_kept_is_made_sound() -> None:
    assert _clean(None) == _clean([]) == _clean({"holds": 3, "wants": [], "exempt": "x"}) == {"holds": {}, "wants": {}, "exempt": [], "last": {}}
    got = _clean({"holds": {"porch": {"m": {"token": "t1", "at": 5, "by": "Pat"}, "": {}, "n": 3}, "x": {}, 4: {}}, "wants": {"r1": {"on": True}, "r2": {"on": "yes"}, "r3": 1}, "exempt": ["r1", "r1", 2]})
    assert got == {"holds": {"porch": {"m": {"at": 5, "by": "Pat"}}}, "wants": {"r1": {"on": True}, "r2": {"on": None}}, "exempt": ["r1"], "last": {}}
    # a hold kept with no token gets one
    assert _clean({"holds": {"porch": {"m": {}}}})["holds"]["porch"]["m"] == {"at": 0, "by": ""}


@pytest.mark.parametrize(("cfg", "want"), [
    ({}, False), ({"initial_state": None}, False), ({"initial_state": False}, False), ({"initial_state": "off"}, False), ({"initial_state": "false"}, False), ({"initial_state": 0}, False),
    ({"initial_state": True}, True), ({"initial_state": "on"}, True), ({"initial_state": "true"}, True), ({"initial_state": "yes"}, True), ({"initial_state": 1}, True),
    ({"initial_state": "maybe"}, None), ({"initial_state": []}, None), (None, None), ("x", None),
])
def test_initial_state_is_read_as_home_assistant_reads_it(cfg, want) -> None:
    assert loads_on(cfg) is want


async def test_a_hold_is_what_it_is_from_when_it_was_taken(hass, tmp_path):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    first = p.take(h.label, "m", "Pat")
    assert first["m"]["by"] == "Pat" and p.take(h.label, "m") is None and p.data["holds"][h.label] == first
    assert p.release(h.label, "m") == first and p.holds(h.label) == [] and p.release(h.label, "m") == {}
    # taken again it is another; put back it is the one it was, and never over one that is there
    assert p.take(h.label, "m") != first
    assert p.put_back(h.label, first) == {} and p.data["holds"][h.label] != first
    p.release(h.label, None)
    assert p.put_back(h.label, first) == first and p.data["holds"][h.label] == first


async def test_the_plan_is_worked_out_from_the_facts(hass, tmp_path):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    a, b = h.reg.async_get(A).id, h.reg.async_get(B).id
    held = {h.label: {"m": {"token": "t", "at": 0, "by": ""}}}
    do = lambda facts: {r["entity_id"]: r["do"] for r in p.plan({"holds": {}, "wants": {}, "exempt": [], **facts})}  # noqa: E731
    assert do({}) == {}
    assert do({"holds": held}) == {A: "turn_off", B: "turn_off"}
    assert do({"holds": held, "wants": {a: {"on": True}}, "exempt": [a]}) == {A: None, B: "turn_off"}
    assert do({"wants": {a: {"on": False}, b: {"on": True}}}) == {A: "turn_off", B: None}
    assert do({"wants": {a: {"on": None}}}) == {A: None}
    # a hold of a label that is gone holds nothing; and a plan changes nothing
    assert do({"holds": {"gone": held[h.label]}}) == {} and p.data["holds"] == {} and h.reader.is_on(A)


async def test_undo_is_its_own_inverse(hass, tmp_path):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await h.switch.pause(h.label, hold="m")
    op = (await h.switch.board_onoff(h.label, "all"))["op"]
    for held, way in ((True, "undo"), (False, "redo"), (True, "undo"), (False, "redo")):
        with pytest.raises(Refused):
            await h.switch.board_onoff_back(op, "redo" if way == "undo" else "undo")
        await h.switch.board_onoff_back(op, way)
        assert p.holds(h.label) == (["m"] if held else []) and h.reader.is_on(A) is not held and h.reader.is_on(B) is not held


async def test_steps_taken_back_one_after_another_each_know_their_own(hass, tmp_path):
    """(0.38.1) Taking a step back leaves things as the step before it left them, that step's hold and decisions still
    known as its own: Undo of a Resume brought the pause back as another one, and the Pause before couldn't be undone."""
    h = await _home(hass, tmp_path)
    ons = lambda: (h.reader.is_on(A), h.reader.is_on(B), h.board.pause.holds(h.label))  # noqa: E731
    seen, ops = [ons()], []
    for what in ("pause", "resume", "pause", "all"):
        ops.append((await h.switch.board_onoff(h.label, what))["op"])
        await settle(hass)
        seen.append(ons())
    for _again in range(2):
        for way, order in (("undo", [3, 2, 1, 0]), ("redo", [0, 1, 2, 3])):
            for i in order:
                found = h.switch.board_onoff_check(ops[i], way)
                assert not found["changed"] and not found.get("paused_changed"), (way, i, found)
                await h.switch.board_onoff_back(ops[i], way)
                await settle(hass)
                assert ons() == seen[i if way == "undo" else i + 1], (way, i)


async def test_decisions_taken_back_one_after_another_each_know_their_own(hass, tmp_path):
    """(0.38.1) The same for what was turned on and off, with no pause in it."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A]})
    v = await h.switch.save(h.label, "A off", "")
    await h.gw.action("automation", "turn_on", {"entity_id": [A]})
    await settle(hass)
    first = (await h.switch.board_onoff(h.label, "version", vid=v["id"]))["op"]
    second = (await h.switch.board_onoff(h.label, "all"))["op"]
    await settle(hass)
    assert h.reader.is_on(A)
    for op, on in ((second, False), (first, True)):
        assert not h.switch.board_onoff_check(op, "undo")["changed"]
        await h.switch.board_onoff_back(op, "undo")
        await settle(hass)
        assert h.reader.is_on(A) is on


async def test_a_choice_can_be_undone_past_a_delete_that_was_undone(hass, tmp_path):
    """(0.38.1) Turned on, deleted, and made again as it was by Undo: it is as the first left it, so the Undo before it
    takes it back (random sequences found it refused)."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A]})
    await settle(hass)
    op = (await h.switch.board_onoff(h.label, "all"))["op"]
    await settle(hass)
    kid = (await h.switch.delete_item(A, cause="item", label=h.label))["kept"]
    await settle(hass)
    assert h.switch.board_onoff_check(op, "undo")["changed"] == []
    assert (await h.switch.restore_kept(kid))["ok"]
    await settle(hass)
    assert h.reader.is_on(A)
    await h.switch.board_onoff_back(op, "undo")
    await settle(hass)
    assert not h.reader.is_on(A)


async def test_a_choice_can_be_undone_past_two_deletes_that_were_undone(hass, tmp_path):
    """(0.38.1) The second deletion went over what was remembered of the first (random sequences found it)."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A]})
    await settle(hass)
    op = (await h.switch.board_onoff(h.label, "all"))["op"]
    await settle(hass)
    kids = []
    for eid in (A, B):
        kids.append((await h.switch.delete_item(eid, cause="item", label=h.label))["kept"])
        await settle(hass)
    for kid in reversed(kids):
        assert (await h.switch.restore_kept(kid))["ok"]
        await settle(hass)
    assert h.switch.board_onoff_check(op, "undo")["changed"] == []
    await h.switch.board_onoff_back(op, "undo")
    await settle(hass)
    assert not h.reader.is_on(A)


async def test_the_review_knows_what_a_version_puts_in_a_paused_function(hass, tmp_path):
    """(0.38.1) One taken out of the function since, which a version has and has on: made active by Home Assistant while the
    function is paused, it joins the pause, so it isn't said to come on."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A]})
    h.reg.async_update_entity(A, labels=h.reg.async_get(A).labels - {h.label})
    await settle(hass)
    await h.switch.pause(h.label, hold="m")
    await soon(h)
    r = h.board.pause.preview(h.label, {A: True}, attended=False)
    assert r["turn_on"] == [] and r["waits"] == [A], r


async def test_one_not_finished_turned_off_in_a_pause_leaves_nothing_wanted(hass, tmp_path):
    """(0.38.1) Turned on by hand while its function is paused, then off: nothing is wanted of it till it is finished
    (random sequences found an "off" left there)."""
    h = await _home(hass, tmp_path)
    p, rid = h.board.pause, h.reg.async_get(A).id
    cfg = await h.gw.config_stored("automation", h.reg.async_get(A).unique_id)
    await h.gw.action("automation", "turn_off", {"entity_id": [A]})
    await h.gw._view_call("automation", "POST", str(cfg["id"]), marked(cfg, None, []))
    await settle(hass)
    await h.switch.pause(h.label)
    await soon(h)
    for on in (True, False):
        await hass.services.async_call("automation", "turn_on" if on else "turn_off", {"entity_id": A}, blocking=True)
        await settle(hass)
        assert h.reader.is_on(A) is on and p.data["exempt"] == ([rid] if on else [])
    assert p.unfinished(h.reg.async_get(A)) and rid not in p.data["wants"]


async def test_one_finished_in_a_pause_comes_on_after_it_a_start_in_between_too(hass, tmp_path):
    """(0.39.0b8) Decided off while it was made only in part, then finished while its function is paused: that is the newer
    decision, and a start of Home Assistant doesn't bring the older one back (the weekly random sequences)."""
    h = await _home(hass, tmp_path)
    p, key = h.board.pause, h.reg.async_get(A).unique_id
    cfg = await h.gw.config_stored("automation", key)
    await h.gw.action("automation", "turn_off", {"entity_id": [A]})
    await h.gw._view_call("automation", "POST", str(key), marked(cfg, None, []))
    await settle(hass)
    await h.switch.pause(h.label)
    p.decide({A: False})  # (a version's on and off, say)
    await soon(h)
    await h.gw._config_save("automation", key, cfg)
    p.finished(key, False)
    await settle(hass)
    await soon(h)
    assert not h.reader.is_on(A) and A in waiting(h)
    await _started(h, {A: True, B: True})
    assert not h.reader.is_on(A) and A in waiting(h), "held, and still to come on"
    await h.switch.resume(h.label)
    assert h.reader.is_on(A)


async def test_a_pause_from_before_is_carried_over_once(hass, tmp_path):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    h.reg.async_update_entity(A, new_entity_id="automation.renamed")
    await hass.async_block_till_done()
    lay = {"nodes": {}, "paused": [A, B], "pausedIds": {A: "a1", B: "a2"}, "holds": ["m", PERSON], "holdTokens": {"m": "tok"}}
    assert p.carry_over({h.label: lay, "x": None}) and lay == {"nodes": {}}
    assert p.holds(h.label) == ["m", PERSON] and sorted(waiting(h)) == ["automation.porch_off", "automation.renamed"]
    assert not p.carry_over({h.label: lay})
    await h.switch.resume(h.label)
    assert h.reader.is_on("automation.renamed") and h.reader.is_on(B)


async def test_deleting_a_function_ends_its_pause(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="m")
    lr.async_get(hass).async_delete(h.label)
    await hass.async_block_till_done()
    await soon(h)
    assert h.reader.is_on(A) and h.reader.is_on(B) and {**h.board.pause.data, "last": {}} == {"holds": {}, "wants": {}, "exempt": [], "last": {}}


async def test_one_home_assistant_loads_on_while_held_is_turned_off_and_said(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="m")
    said = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, said.append)
    await edit_auto(h, "a1", initial_state=True)  # (saved in Home Assistant's own editor, say)
    await soon(h)
    assert not h.reader.is_on(A) and [(x["kind"], "loaded turned on" in (x.get("why") or "")) for x in said] == [(changes.PAUSED, True)], said
    await h.switch.resume(h.label, hold="m")
    assert h.reader.is_on(A)


async def test_one_that_comes_back_on_while_held_is_turned_off(hass, tmp_path):
    """Nothing but its own state says so: no config saved, nothing in the registry changed."""
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label)
    await soon(h)
    ent = hass.data[DATA_INSTANCES]["automation"].get_entity(A)
    ent.async_set_context(Context())
    ent._attr_available = False
    ent.async_write_ha_state()
    await ent.async_turn_on()
    ent._attr_available = True
    ent.async_write_ha_state()
    assert h.reader.is_on(A)
    await soon(h)
    assert not h.reader.is_on(A) and sorted(waiting(h)) == [B, A]


async def test_pause_asked_again_turns_off_what_was_turned_on_by_hand(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label)
    await _by_hand(hass, A)
    await soon(h)
    assert h.reader.is_on(A)  # (left on till the pause ends, or is asked for again)
    await h.switch.pause(h.label)
    assert not h.reader.is_on(A) and sorted(waiting(h)) == [B, A]


async def test_put_in_a_paused_function_it_is_held_and_taken_out_it_comes_back(hass, tmp_path):
    h = await _home(hass, tmp_path)
    h.reg.async_update_entity(B, labels=set())
    await soon(h)
    await h.switch.pause(h.label)
    await soon(h)
    assert h.reader.is_on(B)
    h.reg.async_update_entity(B, labels={h.label})
    await soon(h)
    assert not h.reader.is_on(B)
    h.reg.async_update_entity(B, labels=set())
    await soon(h)
    assert h.reader.is_on(B) and not h.reader.is_on(A)


async def test_one_parked_while_held_stays_off(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label)
    await h.switch.park(h.label, A, who=h.reader.who(A))
    await soon(h)
    await h.switch.resume(h.label)
    await soon(h)
    assert not h.reader.is_on(A) and h.reader.is_on(B)


async def test_disabled_and_enabled_while_held_it_comes_back_with_the_rest(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="m")
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    await soon(h)
    h.reg.async_update_entity(A, disabled_by=None)
    await _call(hass, "automation", "reload", {})
    await settle(hass)
    await soon(h)
    assert not h.reader.is_on(A)
    await h.switch.resume(h.label, hold="m")
    assert h.reader.is_on(A)


async def test_go_back_while_paused_goes_back_to_what_was_wanted(hass, tmp_path):
    """The way back from a switch is the function but for its pause: not the pause's "all off"."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    night = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": [A, B]})
    day = await h.switch.save(h.label, "Day")
    await h.switch.pause(h.label, hold="m")
    r = await h.switch.apply(h.label, night["id"], attended=False)
    assert r["ok"] and r["back"]["id"] == day["id"], r["back"]
    assert (await h.switch.go_back(h.label))["ok"] and not h.reader.is_on(A)
    await h.switch.resume(h.label, hold="m")
    assert h.reader.is_on(A) and h.reader.is_on(B)
    # not a saved version: what is saved first has what is wanted, too
    await edit_auto(h, "a1", mode="queued")
    await h.switch.pause(h.label, hold="m")
    r = await h.switch.apply(h.label, night["id"], attended=False)
    auto = await h.versions.async_get(h.label, r["back"]["id"])
    assert auto["auto"] and auto["snapshot"]["items"][A]["on"] is True


async def test_a_copy_made_again_into_a_paused_function_waits(hass, tmp_path):
    h = await _home(hass, tmp_path)
    kid = (await h.switch.delete_item(A, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    await h.switch.pause(h.label, hold="m")
    r = await h.switch.restore_kept(kid)
    await soon(h)
    assert r["ok"] and not h.reader.is_on(A) and A in waiting(h), r["rows"]
    await h.switch.resume(h.label, hold="m")
    assert h.reader.is_on(A)


async def test_the_board_is_told_what_is_so(hass, tmp_path, hass_ws_client):
    h = await _home(hass, tmp_path)
    ws = await hass_ws_client(hass)

    async def ask() -> dict:
        await ws.send_json_auto_id({"type": "functions_board/pause_state"})
        return (await ws.receive_json())["result"]["functions"]

    assert await ask() == {}
    told = []
    h.board.notify = lambda _hass, change: told.append(change["what"])
    await h.switch.pause(h.label, hold="m")
    got = (await ask())[h.label]
    assert (got["paused"], got["holds"], got["held_by"], sorted(got["waiting"])) == (True, ["m"], ["m"], sorted([A, B])) and "pause" in told
    await h.switch.resume(h.label, hold="m")
    assert await ask() == {}


async def test_what_is_refused_for_one_is_still_done_for_the_rest(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    real = h.gw.action

    async def one_moved(dom, svc, data, *a, **k):
        if A in data["entity_id"]:
            raise Refused("moved", "Another thing has its entity id now")
        return await real(dom, svc, data, *a, **k)

    monkeypatch.setattr(h.gw, "action", one_moved)
    r = await h.switch.pause(h.label)
    assert (r["off"], r["not"], r["why"]) == ([B], [A], "Another thing has its entity id now")


async def test_it_is_asked_again_three_times_and_no_more(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)

    asks = []

    async def refuse(*a, **k):
        asks.append(a)
        raise Refused("failed", "Not now")

    monkeypatch.setattr(h.gw, "action", refuse)
    await h.switch.pause(h.label)
    n = 0
    while h.board.pause._later is not None and n < 9:
        n += 1
        # (not before its time: another pass meanwhile neither asks it again nor counts)
        asked = len(asks)
        await h.board.pause._reconcile_alone()
        assert len(asks) == asked
        await soon(h, once=True)
    assert n == pause.RETRIES


async def test_a_config_that_cant_be_read_is_refused(hass, tmp_path):
    """What can't be told is treated as loading on (a blueprint that is gone, a value Home Assistant refuses)."""
    h = await _home(hass, tmp_path)
    p = h.board.pause
    ask = lambda cfg: [r["why"] for r in p.load_risks(h.label, attended=False, saves=[{"key": "a1", "name": "x", "cfg": cfg, "off": False}], enabled=[])["risks"]]  # noqa: E731
    assert ask({"initial_state": True}) == []
    await h.switch.pause(h.label, hold="m")
    assert ask({"initial_state": "maybe"}) == ask(None) == ["unreadable"] and ask({"initial_state": True}) == ["initial_state"] and ask({}) == []


async def test_undo_leaves_what_was_parked_or_taken_out_since(hass, tmp_path):
    """Found by the random suite: Turn on everything, one parked since, Undo and Redo: the parked one was turned on."""
    h = await _home(hass, tmp_path)
    await _call(hass, "automation", "turn_off", {"entity_id": [A, B]})
    r = await h.switch.board_onoff(h.label, "all")
    await settle(hass)
    assert [h.reader.is_on(x) for x in (A, B)] == [True, True]
    await h.switch.board_onoff_back(r["op"], "undo")
    await h.switch.park(h.label, A, who=h.reader.who(A))
    h.reg.async_update_entity(B, labels=set())
    assert sorted(h.switch.board_onoff_check(r["op"], "redo")["changed"]) == sorted([A, B])
    back = await h.switch.board_onoff_back(r["op"], "redo")
    await settle(hass)
    assert back["done"] == [] and [h.reader.is_on(x) for x in (A, B)] == [False, False]


async def test_an_undo_leaves_what_was_switched_by_hand_since(hass, tmp_path):
    """Turned on by the board, off by hand: it isn't as the step left it, so it is left, and Undo says it changed. On again
    it is as the step left it, and Undo takes it back (0.38.1: the board's rule everywhere; who decided last was kept
    beside the facts before, and three ways of putting something back forgot it)."""
    h = await _home(hass, tmp_path)
    await _call(hass, "automation", "turn_off", {"entity_id": [A, B]})
    r = await h.switch.board_onoff(h.label, "all")
    await settle(hass)
    await _call(hass, "automation", "turn_off", {"entity_id": A})
    assert h.switch.board_onoff_check(r["op"], "undo")["changed"] == [A]
    await _call(hass, "automation", "turn_on", {"entity_id": A})
    assert h.switch.board_onoff_check(r["op"], "undo")["changed"] == []
    await _call(hass, "automation", "turn_off", {"entity_id": A})
    assert (await h.switch.board_onoff_back(r["op"], "undo"))["changed"] == [A]
    await _call(hass, "automation", "turn_on", {"entity_id": A})
    # (what an Undo left alone, Redo leaves alone too)
    await h.switch.board_onoff_back(r["op"], "redo")
    await settle(hass)
    assert h.reader.is_on(A) is True and h.reader.is_on(B) is True


async def test_an_undo_leaves_one_it_cant_tell_of(hass, tmp_path):
    """(0.38.1) Turned on, off by hand, and unavailable now: whether it is as the step left it can't be told, so it is left."""
    h = await _home(hass, tmp_path)
    await _call(hass, "automation", "turn_off", {"entity_id": A})
    r = await h.switch.board_onoff(h.label, "all")
    await settle(hass)
    hass.states.async_set(A, "unavailable")
    await settle(hass)
    assert h.switch.board_onoff_check(r["op"], "undo")["changed"] == [A]
    await h.switch.board_onoff_back(r["op"], "undo")
    assert h.reg.async_get(A).id not in h.board.pause.data["wants"]


async def test_turned_on_and_off_again_by_hand_it_stays_off(hass, tmp_path):
    """While paused: on by hand is left on, off again by hand is the newest word, so Resume leaves it off. And what was
    left on by hand is remembered no longer than the pause."""
    h = await _home(hass, tmp_path)
    for back, after in ((True, False), (False, True)):
        await _call(hass, "automation", "turn_on", {"entity_id": [A, B]})
        await h.switch.pause(h.label)
        await _call(hass, "automation", "turn_on", {"entity_id": A})
        await settle(hass)
        assert [h.reader.is_on(x) for x in (A, B)] == [True, False] and len(h.board.pause.data["exempt"]) == 1
        if back:
            await _call(hass, "automation", "turn_off", {"entity_id": A})
        await h.switch.resume(h.label)
        await settle(hass)
        assert [h.reader.is_on(x) for x in (A, B)] == [after, True]
        assert h.board.pause.data["exempt"] == [] and h.board.pause.data["wants"] == {}


async def test_an_old_undo_never_ends_a_pause_taken_again_since(hass, tmp_path):
    h = await _home(hass, tmp_path)
    r = await h.switch.board_onoff(h.label, "pause")
    await h.switch.resume(h.label)
    await h.switch.pause(h.label)
    assert h.switch.board_onoff_check(r["op"], "undo")["paused_changed"]
    await h.switch.board_onoff_back(r["op"], "undo")
    await settle(hass)
    assert h.board.pause.holds(h.label) == [PERSON] and h.reader.is_on(A) is False


async def test_a_hold_on_a_label_gone_meanwhile_is_let_go(hass, tmp_path):
    """(rc15) A label deleted while the integration wasn't there to hear it: nothing of its pause is kept."""
    h = await _home(hass, tmp_path)
    h.board.pause.data["holds"]["gone_since"] = {"m": {"token": "t", "at": 0, "by": ""}}
    await h.board.pause._reconcile_alone()
    assert h.board.pause.data["holds"] == {}


async def test_a_version_decides_for_one_unavailable(hass, tmp_path):
    """(rc15) Asked to be on while it was unavailable, then a version (on and off only) says off: off is what it is once
    it's back, not what was wanted before."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    night = await h.switch.save(h.label, "Night")
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await h.switch.pause(h.label)
    hass.states.async_set(B, "unavailable")
    assert B in (await h.switch.resume(h.label))["waiting"]
    with pytest.raises(HomeAssistantError):
        await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": night["id"], "on_off_only": True}, response=True)
    hass.states.async_set(B, "off")
    await soon(h)
    assert h.reader.is_on(B) is False and h.board.pause.data["wants"] == {}


# ---------- (0.38.2) after Home Assistant starts


async def _started(h, came: dict[str, bool], during=None) -> list[dict]:
    """Home Assistant started again on what is on the disk, each of these coming up on or off as given; during: what
    happens before it has started. → what Changes was told"""
    p, said = h.board.pause, []
    off = async_dispatcher_connect(h.hass, changes.SIGNAL_CHANGE, callback(lambda c: said.append(c) if c["kind"] == changes.PUT_RIGHT else None))
    await flush_store(p.store.store)
    p.stop()
    h.hass.set_state(CoreState.starting)
    await p.async_load()
    p.start()
    for eid, on in came.items():
        ent = h.hass.data[DATA_INSTANCES]["automation"].get_entity(eid)
        ent.async_set_context(Context())  # (one loaded anew has none of what switched it before)
        ent._attr_available = False
        ent.async_write_ha_state()
        await (ent.async_turn_on() if on else ent.async_turn_off())
        ent._attr_available = True
        ent.async_write_ha_state()
    if during is not None:
        await during()
    h.hass.set_state(CoreState.running)
    h.hass.bus.async_fire(EVENT_HOMEASSISTANT_STARTED)
    await settle(h.hass)
    await soon(h)
    off()
    return said


async def _left(hass, tmp_path, on: bool):
    """Both automations as a version has them, made active."""
    h = await _home(hass, tmp_path)
    for eid in (A, B):
        await h.gw.action("automation", "turn_on" if on else "turn_off", {"entity_id": eid})
    vid = (await h.switch.save(h.label, "It"))["id"]
    for eid in (A, B):
        await h.gw.action("automation", "turn_off" if on else "turn_on", {"entity_id": eid})
    await settle(hass)
    await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": vid}, response=True)
    await soon(h)
    assert [h.reader.is_on(x) for x in (A, B)] == [on, on]
    return h


async def test_what_came_up_otherwise_is_put_right_and_said(hass, tmp_path):
    h = await _left(hass, tmp_path, False)
    said = await _started(h, {A: True, B: False})
    assert [h.reader.is_on(x) for x in (A, B)] == [False, False]
    assert [(c["label"], c["count"], c["why"]) for c in said] == [(h.label, 1, "Turned off again: Porch on")]
    assert not await _started(h, {A: False, B: False})  # nothing to put right, nothing said
    assert h.board.pause.data["wants"] == {}


async def test_a_version_that_had_nothing_to_switch_still_says_how_it_is_left(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _by_hand(hass, A)
    await hass.services.async_call("automation", "turn_off", {"entity_id": A}, blocking=True)
    vid = (await h.switch.save(h.label, "It"))["id"]
    assert h.board.pause.data["last"] == {}  # (switched by hand, and saved: nothing of the board set it)
    await _call(hass, "functions_board", "make_version_active", {"function": h.label, "version": vid}, response=True)
    await _started(h, {A: True, B: True})
    assert not h.reader.is_on(A) and h.reader.is_on(B)


async def test_it_ran_before_it_was_put_right(hass, tmp_path):
    """Found by the random sequences: that it ran as Home Assistant started (on, and still on) is nobody's switch."""
    h = await _left(hass, tmp_path, False)

    async def runs() -> None:
        s = hass.states.get(A)
        hass.states.async_set(A, s.state, {**s.attributes, "last_triggered": "now"})

    await _started(h, {A: True, B: False}, runs)
    assert not h.reader.is_on(A)


async def test_switched_as_home_assistant_starts_is_the_newer_decision(hass, tmp_path):
    h = await _left(hass, tmp_path, False)
    said = await _started(h, {A: False, B: True}, lambda: _by_hand(hass, A))
    assert [h.reader.is_on(x) for x in (A, B)] == [True, False] and said[0]["count"] == 1


async def _by_hand(hass, eid) -> None:
    await hass.services.async_call("automation", "turn_on", {"entity_id": eid}, blocking=True)


async def test_switched_since_it_is_left_alone(hass, tmp_path):
    h = await _left(hass, tmp_path, False)
    await _by_hand(hass, A)
    assert not await _started(h, {A: True, B: False}) and h.reader.is_on(A)
    # ... turned off again some other way, too: nothing of the board set it last
    await hass.services.async_call("automation", "turn_off", {"entity_id": A}, blocking=True)
    assert not await _started(h, {A: True, B: False}) and h.reader.is_on(A)


async def test_switched_while_the_integration_was_off_it_is_left_alone(hass, tmp_path):
    h = await _left(hass, tmp_path, False)
    p = h.board.pause
    p.stop()
    await _by_hand(hass, A)
    p.start()  # (turned on in a home that runs)
    await soon(h)
    assert h.reader.is_on(A) and list(p.data["last"]) == [h.reg.async_get(B).id]
    assert not await _started(h, {A: True, B: False}) and h.reader.is_on(A)


async def test_resumed_it_is_on_after_a_start(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label)
    assert h.board.pause.data["last"] == {}  # (what a pause turns off is its hold's to say)
    await h.switch.resume(h.label)
    [said] = await _started(h, {A: False, B: False})
    assert h.reader.is_on(A) and h.reader.is_on(B) and said["why"] == "Turned on again: Porch off, Porch on"


async def test_a_pause_and_a_function_left_come_first(hass, tmp_path):
    h = await _left(hass, tmp_path, True)
    h.reg.async_update_entity(B, labels=set())
    await h.switch.pause(h.label)
    said = await _started(h, {A: False, B: False})
    assert not h.reader.is_on(A) and not h.reader.is_on(B) and not said, "paused, and in no function"
    await h.switch.resume(h.label)
    assert h.reader.is_on(A)


async def test_one_parked_is_off_after_a_start(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.park(h.label, A, who=h.reader.who(A))
    [said] = await _started(h, {A: True, B: True})
    assert not h.reader.is_on(A) and h.reader.is_on(B) and said["label"] == h.label
