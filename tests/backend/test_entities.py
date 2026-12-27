"""The board in Home Assistant (0.38.0, step 3; entities.py and its platforms, services.py), on Home Assistant's own
code: each function a device with its entities, the board's own device, the actions, and the option that turns the
entities off. The engine underneath is held by test_switching.py; here, what Home Assistant sees and can do.

The home is fb_home.py's ("Porch"), with the integration's config entry set up on it.
"""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import pytest
from pytest_homeassistant.common import MockConfigEntry, MockUser

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er, label_registry as lr
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from custom_components.functions_board import version_check
from custom_components.functions_board.const import DOMAIN, SIGNAL_UPDATED
from custom_components.functions_board.entities import _clean_changed

from fb_home import auto_cfg, edit_auto, make_home, waiting

ENTITIES = {
    "select.porch_version", "switch.porch_pause", "button.porch_go_back", "sensor.porch_status", "sensor.porch_last_run",
    "sensor.porch_parked", "sensor.porch_automations_on", "binary_sensor.porch_problem", "binary_sensor.porch_changed",
    "binary_sensor.porch_running", "binary_sensor.porch_unusual", "event.porch_changes", "sensor.porch_runs_today", "sensor.porch_failed_today",
}
BOARD = {"sensor.functions_board_functions_with_a_problem", "sensor.functions_board_parked", "sensor.functions_board_last_snapshot", "button.functions_board_take_a_snapshot"}


@pytest.fixture(autouse=True)
def _quick_settle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def _home(hass: HomeAssistant, tmp_path: Path, **options: Any):
    home = await make_home(hass, tmp_path)
    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={}, options={**options})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    home.entry, home.hub = entry, home.board.hub
    return home


async def _look(home) -> None:
    """The slow look and the quick one, now (they run on timers in a home)."""
    if home.board.hub is not None:
        await home.board.hub.async_look()
    await home.hass.async_block_till_done()


def _dev(hass: HomeAssistant, entry_id: str, ident: str) -> dr.DeviceEntry | None:
    return next((d for d in dr.async_entries_for_config_entry(dr.async_get(hass), entry_id) if (DOMAIN, ident) in d.identifiers), None)


async def _someone(hass: HomeAssistant) -> Any:
    """A person signed in who isn't an administrator (Home Assistant's own Users group)."""
    users = await hass.auth.async_get_group("system-users")
    user = MockUser(name="Pat", groups=[users]).add_to_hass(hass)
    assert not user.is_admin
    return user


def _st(hass: HomeAssistant, eid: str) -> Any:
    return hass.states.get(eid)


def _heard(hass: HomeAssistant) -> list[tuple[str, dict[str, Any], Context]]:
    """What the Changes event says, as it says it."""
    out: list[tuple[str, dict[str, Any], Context]] = []

    def hear(event) -> None:
        new, old = event.data["new_state"], event.data["old_state"]
        # (its device renamed is a change of its attributes, not something said again: its state, when it was said, is)
        if event.data["entity_id"] == "event.porch_changes" and new is not None and new.attributes.get("event_type") and (old is None or old.state != new.state):
            out.append((new.attributes["event_type"], dict(new.attributes), new.context))

    hass.bus.async_listen(EVENT_STATE_CHANGED, hear)
    return out


async def _call(hass: HomeAssistant, domain: str, service: str, data: dict[str, Any], context: Context | None = None, response: bool = False) -> Any:
    out = await hass.services.async_call(domain, service, data, blocking=True, context=context, return_response=response)
    await hass.async_block_till_done()
    return out


# ---------- what Home Assistant gets


async def test_each_function_is_a_device_with_its_entities(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await _home(hass, tmp_path)
    reg, devs = er.async_get(hass), dr.async_get(hass)
    mine = {e.entity_id: e for e in er.async_entries_for_config_entry(reg, home.entry.entry_id)}
    assert set(mine) == ENTITIES | BOARD
    # Automations on and Running start disabled; the rest are there
    assert {e for e, x in mine.items() if x.disabled_by is not None} == {"sensor.porch_automations_on", "binary_sensor.porch_running"}
    dev = _dev(hass, home.entry.entry_id, "fn_porch")
    assert (dev.name, dev.entry_type, dev.configuration_url) == ("Porch", dr.DeviceEntryType.SERVICE, "homeassistant://functions/porch")
    assert {e.entity_id for e in mine.values() if e.device_id == dev.id} == ENTITIES
    board = _dev(hass, home.entry.entry_id, "board")
    assert board.name == "Functions Board" and {e.entity_id for e in mine.values() if e.device_id == board.id} == BOARD
    # the function's own entities carry nothing of its label: they are not in it
    assert all(home.label not in e.labels for e in mine.values()) and dev.labels == set()
    await _look(home)
    assert _st(hass, "sensor.porch_status").state == "all_on" and _st(hass, "switch.porch_pause").state == "off"
    # (0.39.0b7) nothing has looked for what is missing yet: not known, which isn't "nothing"
    count = "sensor.functions_board_functions_with_a_problem"
    assert _st(hass, "binary_sensor.porch_problem").state == "unknown" and _st(hass, count).state == "unknown"
    home.board.missing._check()
    await _look(home)
    assert _st(hass, "binary_sensor.porch_problem").state == "off" and _st(hass, "sensor.porch_parked").state == "0"
    # never made active from a version: it can't say changed since; nothing to go back to
    assert _st(hass, "binary_sensor.porch_changed").state == "unknown" and _st(hass, "button.porch_go_back").state == "unavailable"
    assert hass.states.get("sensor.functions_board_mode") is None and _st(hass, count).state == "0"


async def test_a_hybrid_is_named_so_and_its_ids_stay_plain(hass: HomeAssistant, tmp_path: Path) -> None:
    """Node-RED flows working on its pieces: the device says so after its name; the entity ids keep the plain one.
    Renamed, the device follows and the entity ids stay; a function taken off the list loses its device."""
    home = await _home(hass, tmp_path)
    home.board.nodered.kept = {"at": 1, "slug": "x", "groups": [{"id": "g1", "name": "Porch flow", "trig": ["binary_sensor.motion"], "read": [], "change": [], "calls": []}]}
    home.board.notify(hass, {"what": "nodered", "client": ""})
    home.hub.refresh()
    await hass.async_block_till_done()
    devs = dr.async_get(hass)
    assert _dev(hass, home.entry.entry_id, "fn_porch").name == "Porch (Node-RED hybrid)"
    assert _st(hass, "select.porch_version") is not None
    lr.async_get(hass).async_update(home.label, name="Front porch")
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _dev(hass, home.entry.entry_id, "fn_porch").name == "Front porch (Node-RED hybrid)"
    assert _st(hass, "sensor.porch_status") is not None
    # a person's own name for the device stays theirs
    did = _dev(hass, home.entry.entry_id, "fn_porch").id
    devs.async_update_device(did, name_by_user="Porch things")
    home.board.nodered.kept = None
    home.hub.refresh()
    await hass.async_block_till_done()
    assert (devs.async_get(did).name, devs.async_get(did).name_by_user) == ("Front porch", "Porch things")
    home.board.data = {**home.board.data, "functions": []}
    home.hub.refresh()
    await hass.async_block_till_done()
    assert devs.async_get(did) is None and er.async_get(hass).async_get("select.porch_version") is None


async def test_a_new_function_gets_its_entities(hass: HomeAssistant, tmp_path: Path) -> None:
    """Made on the board: its device and entities come; a hybrid from the start still gets ids of its plain name."""
    home = await _home(hass, tmp_path)
    lab = lr.async_get(hass).async_create("Garden")
    er.async_get(hass).async_update_entity("light.porch", labels={home.label, lab.label_id})
    home.board.nodered.kept = {"at": 1, "slug": "x", "groups": [{"id": "g1", "name": "Lights", "trig": [], "read": [], "change": ["light.porch"], "calls": []}]}
    home.board.data = {**home.board.data, "functions": [home.label, lab.label_id]}
    home.board.notify(hass, {"what": "functions", "client": ""})
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _st(hass, "select.garden_version") is not None and _st(hass, "sensor.garden_status").state == "no_automations"
    assert _st(hass, "switch.garden_pause").state == "unavailable"
    assert _dev(hass, home.entry.entry_id, "fn_" + lab.label_id).name == "Garden (Node-RED hybrid)"


def test_where_a_functions_automations_stand() -> None:
    """The board's own rule (onState, lib/home.js), word for word."""
    from custom_components.functions_board.entities import status_of  # noqa: PLC0415

    a, b, c = "automation.a", "automation.b", "automation.c"
    assert status_of({}, None) == "no_automations"
    assert status_of({a: None}, None) is None
    assert status_of({a: True, b: True}, None) == "all_on"
    # (rc5, A4) one of them neither on nor off (unavailable): said as that, never as all on, all off or as saved
    assert status_of({a: True, b: True, c: None}, None) == "some_unavailable"
    assert status_of({a: False, b: None}, None, True) == "some_unavailable"
    assert status_of({a: True, b: None}, {a: True}) == "some_unavailable"
    # (rc11) paused is one fact: the function has a hold, whatever is on
    assert status_of({a: False, b: False}, None, True) == "paused"
    assert status_of({a: True, b: False}, None, True) == "paused"
    assert status_of({a: True, b: False}, None) == "partly_on"
    # as the version has them, nothing off that the version doesn't know
    assert status_of({a: True, b: False}, {a: True, b: False}) == "as_saved"
    assert status_of({a: True, b: False, c: False}, {a: True, b: False}) == "partly_on"
    assert status_of({a: False, b: False}, {a: True, b: False}) == "all_off"


# ---------- Pause and Resume


async def test_pause_is_the_boards_pause(hass: HomeAssistant, tmp_path: Path) -> None:
    """Anyone signed in may: on turns off what is on and remembers it; off turns exactly those back on."""
    home = await _home(hass, tmp_path)
    heard = _heard(hass)
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_off"})
    await _look(home)
    assert _st(hass, "sensor.porch_status").state == "partly_on"
    someone = await _someone(hass)
    pat = Context(user_id=someone.id)
    await _call(hass, "switch", "turn_on", {"entity_id": "switch.porch_pause"}, pat)
    assert _st(hass, "automation.porch_on").state == "off" and waiting(home) == ["automation.porch_on"]
    assert _st(hass, "switch.porch_pause").state == "on" and _st(hass, "sensor.porch_status").state == "paused"
    assert [(k, a.get("by")) for k, a, _ in heard] == [("paused", "Pat")]
    await _call(hass, "switch", "turn_off", {"entity_id": "switch.porch_pause"}, pat)
    # (the one that was off before stays off)
    assert (_st(hass, "automation.porch_on").state, _st(hass, "automation.porch_off").state) == ("on", "off")
    assert not home.switch.holds(home.label) and _st(hass, "switch.porch_pause").state == "off"
    assert [k for k, _, _ in heard] == ["paused", "resumed"]


async def test_the_boards_own_pause_is_said_too(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """A board's Pause is the engine's: the switch follows, and the Changes event says who. (rc11) A layout an older
    board writes with a pause in it brings none, and isn't kept with it."""
    home = await _home(hass, tmp_path)
    heard = _heard(hass)
    ws = await hass_ws_client(hass)
    lay = {**home.board.data["layouts"][home.label], "paused": ["automation.porch_on", "automation.porch_off"]}
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": home.label, "layout": lay})
    assert (await ws.receive_json())["success"]
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _st(hass, "switch.porch_pause").state == "off" and not heard and "paused" not in home.board.data["layouts"][home.label]
    await ws.send_json_auto_id({"type": "functions_board/fn_onoff", "label": home.label, "what": "pause"})
    assert (await ws.receive_json())["success"]
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _st(hass, "switch.porch_pause").state == "on" and heard[-1][0] == "paused" and heard[-1][1]["by"]


# ---------- versions


async def test_the_version_select_makes_a_version_active(hass: HomeAssistant, tmp_path: Path) -> None:
    """Its options are the versions a person saved; the one shown, the one it was last made from. Choosing one is a
    switch from Home Assistant: an auto-save first when what's there isn't saved, said by the Changes event in the
    switch's own context. Go back makes active what it was before."""
    home = await _home(hass, tmp_path)
    heard = _heard(hass)
    await home.switch.save(home.label, "Before")
    await edit_auto(home, "a1", mode="queued")
    await home.switch.save(home.label, "After")
    await _look(home)
    sel = _st(hass, "select.porch_version")
    assert (sel.attributes["options"], sel.state) == (["Before", "After"], "After")
    assert _st(hass, "binary_sensor.porch_changed").state == "off" and _st(hass, "button.porch_go_back").state == "unavailable"
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    assert _st(hass, "binary_sensor.porch_changed").state == "on" and [k for k, _, _ in heard] == ["version_saved", "version_saved", "edited"]
    home.board.nodered.kept = {"at": 1, "slug": "x", "groups": [{"id": "g1", "name": "Porch flow", "trig": ["binary_sensor.motion"], "read": [], "change": [], "calls": []}]}
    await _call(hass, "select", "select_option", {"entity_id": "select.porch_version", "option": "Before"})
    home.board.nodered.kept = None
    await _look(home)
    assert "mode" not in auto_cfg(hass, "automation.porch_on") or auto_cfg(hass, "automation.porch_on")["mode"] == "single"
    assert _st(hass, "select.porch_version").state == "Before" and _st(hass, "binary_sensor.porch_changed").state == "off"
    # (the auto-save isn't among the options while it isn't the one the function was made from)
    assert _st(hass, "select.porch_version").attributes["options"] == ["Before", "After"]
    # what was there was saved first, and shows while it is the one the function was made from
    names = [v["name"] for v in home.versions.list(home.label)]
    assert names == ["Before", "After", 'Auto-save 1, before "Before"']
    made = [x for x in heard if x[0] == "version_made_active"]
    assert len(made) == 1 and made[0][1]["version"] == "Before" and made[0][1]["by"] == "Home Assistant"
    # (a function with Node-RED flows on its pieces: the flows it didn't switch are said, not refused)
    assert made[0][1]["nodered_flows"] == ["Porch flow"]
    # (no edit is said for the switch's own writes)
    assert [k for k, _, _ in heard].count("edited") == 1
    assert _st(hass, "button.porch_go_back").state != "unavailable"
    await _call(hass, "button", "press", {"entity_id": "button.porch_go_back"})
    await _look(home)
    assert auto_cfg(hass, "automation.porch_on")["description"] == "edited"
    assert _st(hass, "select.porch_version").state == 'Auto-save 1, before "Before"'
    assert _st(hass, "select.porch_version").attributes["options"] == ["Before", "After", 'Auto-save 1, before "Before"']


async def test_when_a_function_last_changed(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """For Home's order by it: an edit, or a version made active, is a change; Pause and a look that finds nothing new
    are none. It is kept with the fingerprint, so a restart forgets nothing and what changed meanwhile counts. The
    first time a function is looked at, it is as old as its newest version, or its label."""
    home = await _home(hass, tmp_path)
    client = await hass_ws_client(hass)

    async def told() -> int:
        await client.send_json_auto_id({"type": "functions_board/get"})
        return (await client.receive_json())["result"]["changed"].get(home.label)

    await home.switch.save(home.label, "First")
    await _look(home)
    made = int(lr.async_get(hass).async_get_label(home.label).created_at.timestamp() * 1000)
    first = await told()
    assert first >= made
    said: list[dict[str, Any]] = []
    async_dispatcher_connect(hass, SIGNAL_UPDATED, lambda c: said.append(c) if c["what"] == "changed" else None)
    await asyncio.sleep(0.005)
    await _look(home)
    await _call(hass, "switch", "turn_on", {"entity_id": "switch.porch_pause"})
    await _look(home)
    await _call(hass, "switch", "turn_off", {"entity_id": "switch.porch_pause"})
    await _look(home)
    assert await told() == first and said == []
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    edited = await told()
    assert edited > first and [(c["label"], c["at"]) for c in said] == [(home.label, edited)]
    await asyncio.sleep(0.005)
    await _call(hass, "select", "select_option", {"entity_id": "select.porch_version", "option": "First"})
    await _look(home)
    switched = await told()
    assert switched > edited
    # turned off, changed, and on again: the change is found, once
    await asyncio.sleep(0.005)
    kept = {k: dict(v) for k, v in home.hub._changed.items()}
    assert await hass.config_entries.async_unload(home.entry.entry_id)
    await home.hub._store.save_now(kept)
    assert await hass.config_entries.async_setup(home.entry.entry_id)
    await hass.async_block_till_done()
    home.hub = home.board.hub
    assert await told() == switched
    # (before its first look since it started, so all it has to go by is what it kept)
    await edit_auto(home, "a1", description="edited while it was off")
    await _look(home)
    again = await told()
    assert again > switched
    await asyncio.sleep(0.005)
    await _look(home)
    assert await told() == again


def test_what_is_kept_of_changes_is_made_sound() -> None:
    """Only what is a fingerprint and a time is taken from the file."""
    good = {"print": "x", "at": 5}
    assert _clean_changed({"a": good, "b": {"print": 1, "at": 5}, "c": {"print": "x", "at": True}, "d": None}) == {"a": good}
    assert _clean_changed(None) == {} and _clean_changed([1]) == {}


async def test_from_home_assistant_whole_or_refused_and_who_may(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await _home(hass, tmp_path)
    heard = _heard(hass)
    v = await home.switch.save(home.label, "First")
    snap = await home.switch.now(home.label)
    snap["items"]["automation.by_hand"] = {"dom": "automation", "id": None, "name": "By hand", "cfg": {**auto_cfg(hass, "automation.by_hand"), "mode": "queued"}, "yaml": True}
    await home.versions.add(home.label, "Differs", "", "", snap, False, "", make_active=False)
    await _look(home)
    writes = len(home.gw.log)
    with pytest.raises(HomeAssistantError, match="never edits YAML"):
        await _call(hass, "select", "select_option", {"entity_id": "select.porch_version", "option": "Differs"})
    # (the call raised, so nothing waited for what it set going: the refusal's event is on its way)
    await hass.async_block_till_done()
    assert len(home.gw.log) == writes and heard[-1][0] == "switch_failed" and heard[-1][1]["code"] == "refused"
    # someone who isn't an administrator may not switch, go back or take a snapshot
    pat = Context(user_id=(await _someone(hass)).id)
    with pytest.raises(HomeAssistantError, match="administrator"):
        await _call(hass, "select", "select_option", {"entity_id": "select.porch_version", "option": "First"}, pat)
    with pytest.raises(HomeAssistantError, match="administrator"):
        await _call(hass, "button", "press", {"entity_id": "button.functions_board_take_a_snapshot"}, pat)
    with pytest.raises(HomeAssistantError, match="administrator"):
        await _call(hass, DOMAIN, "make_version_active", {"function": "Porch", "version": "First"}, pat)
    assert home.versions.active[home.label]["id"] == v["id"]


async def test_a_switch_set_off_by_the_last_one_is_refused_and_not_said(hass: HomeAssistant, tmp_path: Path) -> None:
    """The loop guard: what reacts to a switch (the select's own state, the Changes event) and asks to switch the same
    function again is refused, and that refusal is said nowhere (said, it would set it off again)."""
    home = await _home(hass, tmp_path)
    heard = _heard(hass)
    await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="queued")
    await home.switch.save(home.label, "Second")
    await _look(home)
    asked = Context()
    await _call(hass, "select", "select_option", {"entity_id": "select.porch_version", "option": "First"}, asked)
    made = next(x for x in heard if x[0] == "version_made_active")
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _st(hass, "select.porch_version").state == "First"
    for ctx in (Context(parent_id=asked.id), Context(parent_id=made[2].id), Context(parent_id=_st(hass, "select.porch_version").context.id)):
        with pytest.raises(HomeAssistantError, match="last switch set off"):
            await _call(hass, DOMAIN, "make_version_active", {"function": "porch", "version": "Second"}, ctx)
    assert [k for k, _, _ in heard].count("switch_failed") == 0
    # something new asks: made
    await _call(hass, DOMAIN, "make_version_active", {"function": "porch", "version": "Second"}, Context())
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "queued"
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _st(hass, "select.porch_version").state == "Second"
    # a switch from the board (no asker's context in Home Assistant): its entities say what follows in its own
    first = next(v for v in home.versions.list(home.label) if v["name"] == "First")
    await home.switch.apply(home.label, first["id"])
    home.hub.refresh()
    await hass.async_block_till_done()
    assert _st(hass, "select.porch_version").context.id == home.switch.own_context(home.label).id


# ---------- what else it says


async def test_problem_parked_and_the_boards_counts(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await _home(hass, tmp_path)
    home.board.missing.found = {home.label: [("automation.porch_on", "entity", "light.gone")]}
    await home.switch.park(home.label, "script.chime")
    await _look(home)
    prob = _st(hass, "binary_sensor.porch_problem")
    assert prob.state == "on" and prob.attributes["missing"] == [{"in": "automation.porch_on", "kind": "entity", "what": "light.gone"}]
    assert _st(hass, "sensor.porch_parked").state == "1" and _st(hass, "sensor.porch_parked").attributes["parked"] == ["script.chime"]
    assert _st(hass, "sensor.functions_board_functions_with_a_problem").attributes["functions"] == ["Porch"]
    assert _st(hass, "sensor.functions_board_parked").state == "1"


async def test_not_as_usual_is_an_entity_of_the_function(hass: HomeAssistant, tmp_path: Path) -> None:
    """0.39.0: an automation that stopped running in its own rhythm turns the function's Not as usual on, with which and
    what; said to be intended, it is off again. (When one is found is test_early.py.)"""
    import time  # noqa: PLC0415

    home = await _home(hass, tmp_path)
    watch, eid, now, day = home.board.tplwatch, "automation.porch_on", time.time(), 86400.0
    await _look(home)
    assert _st(hass, "binary_sensor.porch_unusual").state == "off" and _st(hass, "binary_sensor.porch_unusual").attributes["count"] == 0
    watch.data["autos"].setdefault(eid, {"first": now - 40 * day, "fired": None})["runs"] = [[now - 4 * day - (7 - i) * day, 2.0] for i in range(8)]
    watch._early = None
    await _look(home)
    st = _st(hass, "binary_sensor.porch_unusual")
    assert st.state == "on" and st.attributes["automations"] == [{"entity_id": eid, "what": "stopped"}] and st.attributes["device_class"] == "problem"
    assert watch.aside.put(f"stopped|{eid}", "meant", watch.early()["found"][0]["sig"]) is None
    await _look(home)
    assert _st(hass, "binary_sensor.porch_unusual").state == "off"


async def test_what_it_did_today_is_two_sensors_of_the_function(hass: HomeAssistant, tmp_path: Path) -> None:
    """0.39.0: how often a function's automations ran today, and how many of those runs failed: counts that start again each
    day, which is what Home Assistant's long-term statistics take a total from."""
    from custom_components.functions_board import days  # noqa: PLC0415

    home = await _home(hass, tmp_path)
    watch, eid = home.board.tplwatch, "automation.porch_on"
    await _look(home)
    assert _st(hass, "sensor.porch_runs_today").state == "0" and _st(hass, "sensor.porch_failed_today").state == "0"
    assert _st(hass, "sensor.porch_runs_today").attributes["state_class"] == "total_increasing" and _st(hass, "sensor.porch_failed_today").attributes["state_class"] == "total_increasing"
    rec = watch.data["autos"].setdefault(eid, {"first": 1.0, "fired": None})
    days.add(rec.setdefault("days", {}), watch._day(__import__("time").time()), ran=4, failed=1, secs=12.5, stopped=3)
    days.add(rec["days"], "2020-01-01", ran=50, failed=9)
    await _look(home)
    st = _st(hass, "sensor.porch_runs_today")
    assert st.state == "4" and st.attributes["failed"] == 1 and st.attributes["stopped_by_a_condition_at_least"] == 3 and st.attributes["seconds_running"] == 12.5
    assert _st(hass, "sensor.porch_failed_today").state == "1"


async def test_last_run_and_running(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await _home(hass, tmp_path)
    er.async_get(hass).async_update_entity("sensor.porch_automations_on", disabled_by=None)

    # (rc24) the action the script calls is there: with none, Home Assistant before 2026.12 raised from the run when
    # the test ended (this test is about the run being seen, not about what it does)
    async def _nothing(call: Any) -> None:
        return None

    hass.services.async_register("light", "toggle", _nothing)
    await _call(hass, "script", "turn_on", {"entity_id": "script.chime"})
    await _look(home)
    run = _st(hass, "sensor.porch_last_run")
    assert run.state not in ("unknown", "unavailable") and run.attributes["entity_id"] == "script.chime"


# ---------- the actions


async def test_the_actions_answer_with_what_they_did(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await _home(hass, tmp_path)
    saved = await _call(hass, DOMAIN, "save_version", {"function": "Porch", "name": "Winter", "description": "cold"}, response=True)
    assert saved["name"] == "Winter" and home.versions.active[home.label]["id"] == saved["version_id"]
    await edit_auto(home, "a1", mode="queued")
    dry = await _call(hass, DOMAIN, "make_version_active", {"function": "porch", "version": "winter", "dry_run": True}, response=True)
    assert dry["would"]["write"] == ["Porch on"] and dry["refused"] is None and dry["auto_save"] == 'Auto-save 1, before "Winter"'
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "queued" and len(home.versions.list(home.label)) == 1
    done = await _call(hass, DOMAIN, "make_version_active", {"function": "porch", "version": saved["version_id"]}, response=True)
    assert done["made_active"] and "mode" not in auto_cfg(hass, "automation.porch_on")
    # on and off only
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    res = await _call(hass, DOMAIN, "make_version_active", {"function": "Porch", "version": "Winter", "on_off_only": True}, response=True)
    assert res["on_off_only"] and _st(hass, "automation.porch_on").state == "on"
    # names that don't say which
    with pytest.raises(HomeAssistantError, match='no function "Garage"'):
        await _call(hass, DOMAIN, "make_version_active", {"function": "Garage", "version": "Winter"})
    # (two kept under one name, as could be before rc5: a second save by that name is refused now)
    with pytest.raises(HomeAssistantError, match="already"):
        await home.switch.save(home.label, " winter")
    other = await home.switch.save(home.label, "Winter too")
    home.versions.by_label[home.label] = [{**v, "name": "Winter"} if v["id"] == other["id"] else v for v in home.versions.by_label[home.label]]
    with pytest.raises(HomeAssistantError, match="Two versions"):
        await _call(hass, DOMAIN, "make_version_active", {"function": "Porch", "version": "Winter"})
    snap = await _call(hass, DOMAIN, "take_snapshot", {"name": "Before the party"}, response=True)
    assert snap["stored"] and snap["snapshot_id"]
    plain = await _call(hass, DOMAIN, "take_snapshot", {}, response=True)
    metas = await home.board.snapshots.metas() if home.board.snapshots else []
    # (rc4: one with no name the same as an automatic one already kept isn't kept again, wherever that one is in the list)
    assert sorted((m["reason"], m["name"]) for m in metas if m["id"] in (snap["snapshot_id"], plain["snapshot_id"])) == [("named", "Before the party"), ("write", "")]
    await _look(home)
    # (0.38.0rc6) ... and it is when the snapshot was taken (it was read as milliseconds: a day in January 1970)
    from homeassistant.util import dt as dt_util  # noqa: PLC0415

    taken = dt_util.parse_datetime(_st(hass, "sensor.functions_board_last_snapshot").state)
    assert taken is not None and abs((dt_util.utcnow() - taken).total_seconds()) < 300, _st(hass, "sensor.functions_board_last_snapshot").state


async def test_the_two_options_that_are_gone_are_let_go_of(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.38.0rc25) A home from before, in Organize only and with the entities turned off: both options are taken out, the
    devices are there, a version can be made active, and the sensor that said the mode leaves the registry."""
    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={}, options={"mode": "organise", "entities": False, "card": True, "on_delete": "delete"}, minor_version=1)
    entry.add_to_hass(hass)
    er.async_get(hass).async_get_or_create("sensor", DOMAIN, "board_mode", config_entry=entry, suggested_object_id="functions_board_mode")
    home = await make_home(hass, tmp_path)
    if home.board.hub is None:
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    assert entry.options == {"card": True, "on_delete": "delete"} and entry.minor_version == 2
    assert er.async_get(hass).async_get("sensor.functions_board_mode") is None
    assert home.board.hub is not None and dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    # the form asks for neither
    form = await hass.config_entries.options.async_init(entry.entry_id)
    assert sorted(str(k) for k in form["data_schema"].schema) == ["card", "hear", "on_delete"]
    # what needed Full manager is done
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="queued")
    assert (await home.switch.apply(home.label, v["id"], attended=False))["ok"]



@pytest.mark.parametrize("asked", [(3, 15), (15, 3), (3,)])
async def test_the_slow_look_comes_when_it_was_first_due(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, asked: tuple[int, ...]) -> None:
    """Asked again it comes sooner, never later, whichever was asked first."""
    from datetime import timedelta  # noqa: PLC0415

    from homeassistant.util import dt as dt_util  # noqa: PLC0415
    from pytest_homeassistant.common import async_fire_time_changed  # noqa: PLC0415

    hub, looks = (await _home(hass, tmp_path)).hub, []
    if hub._slow is not None:
        hub._slow()
        hub._slow = None

    async def look() -> None:
        looks.append(1)

    monkeypatch.setattr(hub, "async_look", look)
    for seconds in asked:
        hub.slow_soon(seconds)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=5))
    await hass.async_block_till_done()
    assert looks == [1]


async def test_they_follow_by_themselves(hass: HomeAssistant, tmp_path: Path) -> None:
    """No one asks them to look: a moment after an automation is turned off, and a while after a config changes."""
    from datetime import timedelta  # noqa: PLC0415

    from homeassistant.util import dt as dt_util  # noqa: PLC0415
    from pytest_homeassistant.common import async_fire_time_changed  # noqa: PLC0415

    home = await _home(hass, tmp_path)
    heard = _heard(hass)

    async def later(seconds: float) -> None:
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=seconds))
        await hass.async_block_till_done()

    await later(20)
    await home.switch.save(home.label, "First")
    await later(5)
    assert _st(hass, "select.porch_version").state == "First" and _st(hass, "binary_sensor.porch_changed").state == "off"
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    await later(2)
    assert _st(hass, "sensor.porch_status").state == "partly_on"
    await edit_auto(home, "a2", description="edited")
    await later(20)
    assert _st(hass, "binary_sensor.porch_changed").state == "on" and [k for k, _, _ in heard] == ["version_saved", "edited"]
