"""The engine's commands for the board (0.38.0, ws_engine.py), over the websocket, on the invented home: a function
read, a version planned and made active as reviewed, checked afterwards; what is parked put back or deleted; what was
deleted listed, made again from its copy, or thrown away."""

from __future__ import annotations

from pathlib import Path

import pytest

from homeassistant.core import HomeAssistant

from custom_components.functions_board import switching as switchmod

from fb_home import auto_cfg, edit_auto, make_home

NEW = {"alias": "Porch late", "triggers": [{"trigger": "event", "event_type": "porch_late"}], "actions": []}


@pytest.fixture(autouse=True)
def _quick_settle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(switchmod, "SETTLE_SECONDS", 0.01)


async def _ask(ws, **msg):
    await ws.send_json_auto_id({**msg, "type": "functions_board/" + msg["type"]})
    while True:
        res = await ws.receive_json()
        if res.get("type") == "result":
            return res


def _forget(hass: HomeAssistant, entity_id: str) -> None:
    """What Home Assistant remembers of a removed entity's last state, forgotten (as after its week)."""
    from homeassistant.helpers.restore_state import async_get  # noqa: PLC0415

    data = async_get(hass)
    for name in ("last_states", "last_states_by_entity_id"):
        getattr(data, name, {}).pop(entity_id, None)
    by_reg = getattr(data, "last_states_by_entity_registry_id", {})
    for key in [k for k, v in by_reg.items() if v.state.entity_id == entity_id]:
        by_reg.pop(key)


async def _add(home, key: str, cfg: dict | None = None) -> str:
    await home.gw.config_save("automation", key, cfg or NEW)
    await home.hass.async_block_till_done()
    eid = next(e.entity_id for e in home.reg.entities.values() if e.domain == "automation" and e.unique_id == key)
    home.reg.async_update_entity(eid, labels={home.label})
    return eid


async def test_a_version_planned_and_made_active_as_reviewed(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    now = (await _ask(ws, type="version_now", label=home.label))["result"]
    assert now["snapshot"]["fmt"] == 2 and now["prints"]["2"].startswith("2") and now["prints"]["1"] != now["prints"]["2"]
    v = await home.switch.save(home.label, "First")
    listed = (await _ask(ws, type="versions", label=home.label))["result"]
    assert listed["fn"] == {"extra": "park"} and listed["versions"][0]["fmt"] == 2 and listed["active"]["id"] == v["id"]
    await edit_auto(home, "a1", mode="restart")
    plan = (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]
    assert plan["write"] == ["automation.porch_on"] and plan["auto_n"] == 1 and not any(k.startswith("_") for k in plan)
    # changed since the review: nothing written, the new plan handed back
    await edit_auto(home, "a2", mode="queued")
    res = (await _ask(ws, type="version_apply", label=home.label, version_id=v["id"], sig=plan["sig"]))["result"]
    assert sorted(res["replanned"]["write"]) == ["automation.porch_off", "automation.porch_on"] and auto_cfg(hass, "automation.porch_on")["mode"] == "restart"
    res = (await _ask(ws, type="version_apply", label=home.label, version_id=v["id"], sig=res["replanned"]["sig"]))["result"]
    assert res["ok"] and res["active"] and res["back"]["name"] == 'Auto-save 1, before "First"' and "mode" not in auto_cfg(hass, "automation.porch_on")
    # by whom, as the versions list says it
    assert [x["by"] for x in home.versions.list(home.label) if x["auto"]] == ["Mock User"]
    rows = (await _ask(ws, type="version_check", label=home.label, version_id=v["id"], rows=res["rows"], skip=res["skip"], ids=res["ids"]))["result"]["rows"]
    assert rows == res["rows"]
    # what it refuses, as a code
    bad = await _ask(ws, type="version_plan", label=home.label, version_id="0" * 32)
    assert not bad["success"] and bad["error"]["code"] == "not_found"
    home.board.mode = "organise"
    bad = await _ask(ws, type="version_apply", label=home.label, version_id=v["id"], sig="x")
    assert bad["error"]["code"] == "not_allowed"


async def test_a_function_saved_and_saved_over_from_the_integrations_own_read(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    # a snapshot of the sender's own making isn't taken any more: the integration reads the function
    assert not (await _ask(ws, type="version_save", label=home.label, name="Mine", snapshot={"items": {}}))["success"]
    assert home.versions.list(home.label) == []
    v = (await _ask(ws, type="version_save", label=home.label, name="First", desc="as built"))["result"]
    assert v["fmt"] == 2 and v["desc"] == "as built" and "snapshot" not in v
    kept = (await home.versions.async_get(home.label, v["id"]))["snapshot"]
    assert kept["members"] and kept["items"]["automation.porch_on"]["cfg"] == auto_cfg(hass, "automation.porch_on")
    # which version the function is: this one, wiring and layout
    now = (await _ask(ws, type="version_now", label=home.label))["result"]
    assert (now["active"], now["wiring"], now["made"]["id"], [x["id"] for x in now["versions"]], now["fn"]) == (v["id"], v["id"], v["id"], [v["id"]], {"extra": "park"})
    # a box's place left over from one that is gone: a board that says which boxes it has isn't told the layout changed
    lay = home.board.data["layouts"][home.label]
    home.board.data = {**home.board.data, "layouts": {home.label: {**lay, "nodes": {**lay["nodes"], "sensor.gone": {"x": 1, "y": 2}}}}}
    assert (await _ask(ws, type="version_now", label=home.label))["result"]["active"] is None
    told = (await _ask(ws, type="version_now", label=home.label, keys=["automation.porch_on"]))["result"]
    assert told["active"] == v["id"] and told["wiring"] == v["id"]
    plan = (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"], keys=["automation.porch_on"]))["result"]
    assert plan["is_active"] and plan["auto_n"] is None and (plan["only"], plan["changed"]) == ([], [])
    assert (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]["auto_n"] == 1
    # edited: no version's wiring; saved over on purpose, at the version as this board saw it
    await edit_auto(home, "a1", mode="restart")
    now = (await _ask(ws, type="version_now", label=home.label, keys=["automation.porch_on"]))["result"]
    assert (now["active"], now["wiring"], now["made"]["id"]) == (None, None, v["id"])
    assert (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]["changed"] == ["automation.porch_on"]
    over = (await _ask(ws, type="version_overwrite", label=home.label, version_id=v["id"], expect_at=v["at"], desc="restarts"))["result"]
    assert over["at"] > v["at"] and over["desc"] == "restarts"
    assert (await home.versions.async_get(home.label, v["id"]))["snapshot"]["items"]["automation.porch_on"]["cfg"]["mode"] == "restart"
    stale = await _ask(ws, type="version_overwrite", label=home.label, version_id=v["id"], expect_at=v["at"])
    assert stale["error"]["code"] == "stale"
    # the version a function was last saved as is the one it is made from: a new one, then the first saved over again
    made = lambda: home.versions.active.get(home.label)["id"]  # noqa: E731
    second = (await _ask(ws, type="version_save", label=home.label, name="Second"))["result"]
    assert made() == second["id"]
    assert (await _ask(ws, type="version_overwrite", label=home.label, version_id=v["id"]))["success"]
    assert made() == v["id"]
    # ... but a save made on the way to another version (an automatic one) isn't what the function is made from
    auto = await home.switch.save(home.label, "", auto=True, before="Second")
    assert auto["auto"] and made() == v["id"]


async def test_a_versions_tab_is_told_what_only_the_version_has(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    v = await home.switch.save(home.label, "First")
    # taken out of the function since, and one deleted since: both only the version's
    home.reg.async_update_entity("automation.porch_off", labels=set())
    plan = (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]
    assert plan["only"] == ["automation.porch_off"] and plan["rejoin"] == ["automation.porch_off"]
    await home.switch._delete_piece("automation.porch_on", home.reader.ent("automation.porch_on"), home.label, "test", "")  # noqa: SLF001
    await hass.async_block_till_done()
    plan = (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]
    assert sorted(plan["only"]) == ["automation.porch_off", "automation.porch_on"] and plan["recreate"] == ["automation.porch_on"]


async def test_what_to_do_with_what_a_version_does_not_have_is_the_functions_setting(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    v = await home.switch.save(home.label, "First")
    assert (await _ask(ws, type="version_settings", label=home.label, extra="leave"))["result"]["fn"]["extra"] == "leave"
    assert not (await _ask(ws, type="version_settings", label=home.label, extra="burn"))["success"]
    added = await _add(home, "a3")
    plan = (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]
    assert plan["extra_default"] == "leave"
    # asked by Home Assistant (nobody picks): the function's setting decides
    res = await home.switch.apply(home.label, v["id"], attended=False)
    assert res["ok"] and res["parked"] == [] and home.reg.async_get(added).labels == set() and hass.states.get(added).state == "on"
    # ... and what a person picks for one piece wins over it
    added = await _add(home, "a4", {**NEW, "alias": "Porch later"})
    plan = (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["result"]
    res = (await _ask(ws, type="version_apply", label=home.label, version_id=v["id"], sig=plan["sig"], choices={added: "park"}))["result"]
    assert res["parked"] == [added]


async def test_parked_pieces_put_back_or_deleted_and_what_is_deleted_made_again(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    v = await home.switch.save(home.label, "First")
    a3 = await _add(home, "a3")
    a4 = await _add(home, "a4", {**NEW, "alias": "Porch later"})
    home.reg.async_update_entity(a4, icon="mdi:moon")
    await home.switch.apply(home.label, v["id"])
    got = (await _ask(ws, type="parked", label=home.label))["result"]
    park = home.versions.fn_of(home.label)["park"]
    assert sorted(x["entity_id"] for x in got["parked"]) == [a3, a4] and got["parking"] == {park: home.label}
    assert (await _ask(ws, type="get"))["result"]["parking"] == {park: home.label}
    # put back: in the function again, as it is (off)
    assert (await _ask(ws, type="parked_back", label=home.label, entity_id=a3))["success"]
    assert home.reg.async_get(a3).labels == {home.label} and hass.states.get(a3).state == "off"
    # deleted: a copy kept first; not something that isn't parked for this function
    assert (await _ask(ws, type="parked_delete", label=home.label, entity_id=a3))["error"]["code"] == "not_found"
    kid = (await _ask(ws, type="parked_delete", label=home.label, entity_id=a4))["result"]["kept"]
    await hass.async_block_till_done()
    assert hass.states.get(a4) is None
    kept = (await _ask(ws, type="kept", label=home.label))["result"]
    assert [x["id"] for x in kept["kept"]] == [kid] and kept["kept"][0]["cause"] == "park" and kept["room"]["count"] == 1
    whole = (await _ask(ws, type="kept_get", kept_id=kid))["result"]
    assert whole["item"]["cfg"]["alias"] == "Porch later" and whole["on"] is False and whole["entity"]["icon"] == "mdi:moon"
    # made again from its copy: its config, its entity id, its labels and settings, off as it was; the copy let go
    # (Home Assistant itself remembers a removed entity's last state for a week: not here, so the copy is what says)
    _forget(hass, a4)
    res = (await _ask(ws, type="kept_restore", kept_id=kid))["result"]
    await hass.async_block_till_done()
    assert res["ok"] and res["entity_id"] == a4, res
    assert auto_cfg(hass, a4)["alias"] == "Porch later" and hass.states.get(a4).state == "off"
    assert home.reg.async_get(a4).labels == {park} and home.reg.async_get(a4).icon == "mdi:moon"
    assert (await _ask(ws, type="kept"))["result"]["kept"] == []
    assert (await _ask(ws, type="kept_restore", kept_id=kid))["error"]["code"] == "not_found"


async def test_a_helper_made_again_from_its_copy_has_its_value_back(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    v = await home.switch.save(home.label, "First")
    await home.gw.helper_create("input_number", {"name": "Extra", "min": 0, "max": 10, "step": 1, "mode": "slider"})
    await hass.async_block_till_done()
    home.reg.async_update_entity("input_number.extra", labels={home.label}, name="An extra")
    await home.gw.set_value("input_number.extra", 4)
    await home.switch.apply(home.label, v["id"], extra="delete")
    await hass.async_block_till_done()
    assert hass.states.get("input_number.extra") is None
    kid = home.kept.list()[0]["id"]
    # thrown away is for good; put back first here
    _forget(hass, "input_number.extra")
    res = (await _ask(ws, type="kept_restore", kept_id=kid))["result"]
    await hass.async_block_till_done()
    assert res["ok"] and res["entity_id"] == "input_number.extra"
    assert hass.states.get("input_number.extra").state == "4.0" and home.reg.async_get("input_number.extra").name == "An extra" and home.reg.async_get("input_number.extra").labels == {home.label}
    # something there under its id again: a copy is never put over it
    await home.switch.apply(home.label, v["id"], extra="delete")
    await hass.async_block_till_done()
    kid = home.kept.list()[0]["id"]
    await home.gw.helper_create("input_number", {"name": "Extra", "min": 0, "max": 5, "step": 1, "mode": "box"})
    await hass.async_block_till_done()
    assert (await _ask(ws, type="kept_restore", kept_id=kid))["error"]["code"] == "taken"
    assert (await _ask(ws, type="kept_drop", kept_id=kid))["success"] and home.kept.list() == []
    assert (await _ask(ws, type="kept_drop", kept_id=kid))["error"]["code"] == "not_found"


async def test_nothing_is_changed_once_the_integration_is_deleted(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    v = await home.switch.save(home.label, "First")
    home.board.removed = True
    for msg in (
        {"type": "version_apply", "label": home.label, "version_id": v["id"], "sig": "x"},
        {"type": "version_settings", "label": home.label, "extra": "park"},
        {"type": "parked_back", "label": home.label, "entity_id": "automation.porch_on"},
        {"type": "parked_delete", "label": home.label, "entity_id": "automation.porch_on"},
        {"type": "kept_drop", "kept_id": "0" * 32},
        {"type": "kept_restore", "kept_id": "0" * 32},
        {"type": "yaml_copy", "label": home.label, "entity_id": "automation.porch_on"},
        {"type": "version_save", "label": home.label, "name": "After"},
        {"type": "version_overwrite", "label": home.label, "version_id": v["id"]},
    ):
        res = await _ask(ws, **msg)
        assert not res["success"] and res["error"]["code"] == "not_set_up", msg
    assert (await _ask(ws, type="version_plan", label=home.label, version_id=v["id"]))["success"]


async def test_a_yaml_piece_copied_to_move_it_over_the_websocket(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    no_id = await _ask(ws, type="yaml_copy", label=home.label, entity_id="automation.by_hand")
    assert no_id["error"]["code"] == "no_id" and home.kept.list() == []
    conf = tmp_path / "configuration.yaml"
    conf.write_text(conf.read_text() + "automation moved:\n  - id: yaml1\n    alias: Hall light\n    triggers: []\n    actions: []\n")
    await hass.services.async_call("automation", "reload", blocking=True)
    await hass.async_block_till_done()
    got = (await _ask(ws, type="yaml_copy", label=home.label, entity_id="automation.hall_light"))["result"]
    assert got["id"] == "yaml1" and got["name"] == "Hall light"
    kept = (await _ask(ws, type="kept", label=home.label))["result"]["kept"]
    assert [(k["id"], k["cause"]) for k in kept] == [(got["kept"], "yaml")]
    still = await _ask(ws, type="kept_restore", kept_id=got["kept"])
    assert still["error"]["code"] == "yaml_there"
    # Organize only: no copy is taken to move something (making it again would be refused)
    home.board.mode = "organise"
    assert (await _ask(ws, type="yaml_copy", label=home.label, entity_id="automation.hall_light"))["error"]["code"] == "not_allowed"

