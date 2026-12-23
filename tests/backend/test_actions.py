"""The pause, resume and go_back actions (0.38.0rc6): the board's Pause, Resume and Go back from a script or an
automation, on the same paths the function's entities use, and there with the entities turned off too."""

import pytest
from homeassistant.core import Context
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import label_registry as lr

from custom_components.functions_board import switching
from fb_home import auto_cfg, edit_auto, waiting
from test_entities import _call, _home, _look, _someone

A = "automation.porch_on"
B = "automation.porch_off"
P = "switch.porch_pause"
DOM = "functions_board"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


async def entities_off(hass, h):
    hass.config_entries.async_update_entry(h.entry, options={**h.entry.options, "entities": False})
    await hass.async_block_till_done()
    assert h.board.hub is None and hass.states.get(P) is None


async def test_pause_and_resume_with_the_entities_turned_off(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await entities_off(hass, h)
    for act in ("pause", "resume", "go_back"):
        assert hass.services.has_service(DOM, act)
    r = await _call(hass, DOM, "pause", {"function": "Porch"}, response=True)
    assert (r["function"], r["function_name"], sorted(r["turned_off"]), sorted(r["paused"]), r["paused_count"]) == (h.label, "Porch", sorted([A, B]), sorted([A, B]), 2)
    assert h.reader.is_on(A) is False and h.reader.is_on(B) is False and sorted(waiting(h)) == sorted([A, B])
    # again while paused: nothing more to turn off, and no error (it holds what it held)
    r = await _call(hass, DOM, "pause", {"function": h.label}, response=True)
    assert r["turned_off"] == [] and r["paused_count"] == 2
    # one turned back on by hand: Resume turns on the rest, and holds nothing after
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    r = await _call(hass, DOM, "resume", {"function": "porch"}, response=True)
    assert (r["turned_on"], r["still_paused"], r["paused_count"]) == ([B], [], 0) and h.reader.is_on(B) and not h.switch.holds(h.label)
    # with nothing held, Resume does nothing (one turned off by hand stays off)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    r = await _call(hass, DOM, "resume", {"function": "Porch"}, response=True)
    assert r["turned_on"] == [] and h.reader.is_on(A) is False
    # (rc11) nothing on: paused all the same, with nothing waiting, and Resume turns nothing on
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    r = await _call(hass, DOM, "pause", {"function": "Porch"}, response=True)
    assert (r["turned_off"], r["paused_count"], r["held_by"]) == ([], 0, ["a person"])
    r = await _call(hass, DOM, "resume", {"function": "Porch"}, response=True)
    assert r["turned_on"] == [] and not h.reader.is_on(A) and not h.reader.is_on(B)
    with pytest.raises(ServiceValidationError, match="no function"):
        await _call(hass, DOM, "pause", {"function": "Garage"})


async def test_the_pause_action_is_the_switchs_own_pause(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, DOM, "pause", {"function": "Porch"})
    await _look(h)
    assert hass.states.get(P).state == "on" and hass.states.get("sensor.porch_status").state == "paused"
    await _call(hass, "switch", "turn_off", {"entity_id": P})
    assert h.reader.is_on(A) and h.reader.is_on(B)
    # anyone signed in may pause and resume, in Organize only too; going back is an administrator's, in Full manager
    pat = Context(user_id=(await _someone(hass)).id)
    h.board.mode = "organise"
    r = await _call(hass, DOM, "pause", {"function": "Porch"}, context=pat, response=True)
    assert r["paused_count"] == 2
    await _call(hass, DOM, "resume", {"function": "Porch"}, context=pat)
    with pytest.raises(HomeAssistantError, match="administrator"):
        await _call(hass, DOM, "go_back", {"function": "Porch"}, context=pat)


async def test_go_back_as_an_action(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await entities_off(hass, h)
    with pytest.raises(ServiceValidationError, match="nothing to go back to"):
        await _call(hass, DOM, "go_back", {"function": "Porch"}, response=True)
    winter = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    summer = await h.switch.save(h.label, "Summer")
    await _call(hass, DOM, "make_version_active", {"function": "Porch", "version": "Winter"})
    assert auto_cfg(hass, A).get("mode") is None
    # what it would do, with nothing changed
    writes = len(h.gw.log)
    plan = await _call(hass, DOM, "go_back", {"function": "Porch", "dry_run": True}, response=True)
    assert (plan["version"], plan["version_id"], plan["refused"]) == ("Summer", summer["id"], None) and plan["would"]["write"] == ["Porch on"]
    assert len(h.gw.log) == writes and auto_cfg(hass, A).get("mode") is None
    r = await _call(hass, DOM, "go_back", {"function": "Porch"}, response=True)
    assert (r["function"], r["function_name"], r["version"], r["version_id"], r["made_active"]) == (h.label, "Porch", "Summer", summer["id"], True)
    assert auto_cfg(hass, A).get("mode") == "queued" and h.versions.active[h.label]["id"] == summer["id"]
    # ... and back again is the one before that
    r = await _call(hass, DOM, "go_back", {"function": "Porch"}, response=True)
    assert r["version_id"] == winter["id"] and auto_cfg(hass, A).get("mode") is None
    # Organize only: refused, nothing changed
    h.board.mode = "organise"
    with pytest.raises(HomeAssistantError, match="Full manager"):
        await _call(hass, DOM, "go_back", {"function": "Porch"})
    assert auto_cfg(hass, A).get("mode") is None


async def test_the_actions_take_a_label_id_as_that_function(hass, tmp_path):
    """(rc8, R7-01) the picker's id is that function, whatever another is named; a label that isn't a function on
    the board (hidden from it) is refused, never read as another's name, and nothing is switched."""
    h = await _home(hass, tmp_path)
    labels = lr.async_get(hass)
    labels.async_update(h.label, name="Driveway")
    other = labels.async_create("porch")
    h.board.data = {**h.board.data, "functions": [other.label_id]}  # Driveway hidden from the board
    for act in ("pause", "resume", "go_back"):
        with pytest.raises(ServiceValidationError, match="isn't a function on the board"):
            await _call(hass, DOM, act, {"function": "porch"})
    assert h.reader.is_on(A) and h.reader.is_on(B)


async def test_make_version_active_by_the_functions_version_entity(hass, tmp_path):
    """(0.38.0rc22) The form picks the function's Version entity and one of its options: that is the function and
    the version, with nothing typed. Its device does too. An area, something that isn't a function's, or nothing at
    all is refused."""
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    h = await _home(hass, tmp_path)
    winter = await h.switch.save(h.label, "Winter")
    await _look(h)
    e = next(x for x in er.async_get(hass).entities.values() if x.platform == DOM and x.unique_id.endswith("_version"))
    for target in ({"entity_id": [e.entity_id]}, {"device_id": [e.device_id]}):
        res = await _call(hass, DOM, "make_version_active", {**target, "version": "Winter", "dry_run": True}, response=True)
        assert (res["function"], res["version_id"]) == (h.label, winter["id"]), res
    for bad in ({"area_id": ["kitchen"]}, {"entity_id": [A]}, {}):
        with pytest.raises(ServiceValidationError):
            await _call(hass, DOM, "make_version_active", {**bad, "version": "Winter", "dry_run": True}, response=True)


async def test_every_action_takes_the_function_as_its_target(hass, tmp_path):
    """(0.38.0rc23) Pause, Resume, Go back and Save a version take one of the function's entities, or its device, as
    the action's target, as Make a version active does; the board's own device is no function."""
    from homeassistant.helpers import device_registry as dr, entity_registry as er  # noqa: PLC0415

    h = await _home(hass, tmp_path)
    e = next(x for x in er.async_get(hass).entities.values() if x.platform == DOM and x.unique_id.endswith("_pause"))
    res = await _call(hass, DOM, "pause", {"entity_id": [e.entity_id]}, response=True)
    assert res["function"] == h.label and h.reader.is_on(A) is False
    res = await _call(hass, DOM, "resume", {"device_id": [e.device_id]}, response=True)
    assert res["function"] == h.label and h.reader.is_on(A)
    saved = await _call(hass, DOM, "save_version", {"entity_id": [e.entity_id], "name": "Winter"}, response=True)
    assert saved["function"] == h.label and saved["name"] == "Winter"
    board_dev = next(d for d in dr.async_entries_for_config_entry(dr.async_get(hass), h.entry.entry_id) if any(i[0] == DOM and not i[1].startswith("fn_") for i in d.identifiers))
    for bad in ({"device_id": [board_dev.id]}, {"entity_id": [e.entity_id], "function": "nothing_named_so"}, {}):
        with pytest.raises(ServiceValidationError):
            await _call(hass, DOM, "pause", bad, response=True)


def test_every_choice_in_an_actions_form_says_what_it_does() -> None:
    """(0.38.0rc25) Home Assistant's automation editor doesn't load the translations of a choice (its Actions page does),
    so one that counts on them shows its bare value there ("as_set"). Each says what it does in services.yaml itself."""
    from pathlib import Path

    import yaml

    from custom_components.functions_board import services

    said = yaml.safe_load((Path(services.__file__).parent / "services.yaml").read_text(encoding="utf-8"))
    seen = []

    def look(fields: dict) -> None:
        for name, f in fields.items():
            if "fields" in f:
                look(f["fields"])
            elif (sel := (f.get("selector") or {}).get("select")) is not None:
                seen.append(name)
                assert "translation_key" not in sel, name
                for o in sel["options"]:
                    assert isinstance(o, dict) and len(o["label"].split()) > 4, (name, o)
                assert f.get("default") in [o["value"] for o in sel["options"]], name

    for action in said.values():
        look((action or {}).get("fields") or {})
    assert seen == ["not_in_version"]
