"""Versions on the engine (0.38.0, switching.py with reader.py, engine.py, kept.py), on Home Assistant's own code.

Until 0.38.0 these rules ran in a browser and were held by cases on a pretend Home Assistant (tests/board/regress:
0.11.0 to 0.37.2, "Make active …", "versions: …"). The engine is in the integration now, so they are held here, on
the real thing: an invented home whose automations, scripts, scenes and helpers Home Assistant itself runs, checks
and writes (fb_home.py). Run from the repo root: sh tests/run.sh --only backend
"""

from __future__ import annotations

from pathlib import Path

import pytest
from pytest_homeassistant.common import MockConfigEntry

from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers import entity_registry as er, label_registry as lr

from custom_components.functions_board import version_check
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.reader import Unread

from fb_home import auto_cfg, edit_auto, make_home, put_checks, put_layout

NEW_AUTO = {"alias": "Porch late", "triggers": [{"trigger": "event", "event_type": "porch_late"}], "actions": [{"action": "light.turn_off", "target": {"entity_id": "light.porch"}}]}


@pytest.fixture(autouse=True)
def _quick_settle(monkeypatch: pytest.MonkeyPatch) -> None:
    """Reading back waits a second between looks in a home; not here."""
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def _refused(run) -> Refused:
    with pytest.raises(Refused) as err:
        await run
    return err.value


def _codes(res: dict) -> list[str]:
    return sorted(r["code"] for r in res["rows"] if r["state"] != "done")


async def _add_auto(home, key: str = "a3", cfg: dict | None = None, label: bool = True) -> str:
    cfg = cfg or NEW_AUTO
    await home.gw.config_save("automation", key, cfg)
    await home.hass.async_block_till_done()
    eid = next(e.entity_id for e in home.reg.entities.values() if e.domain == "automation" and e.unique_id == key)
    if label:
        home.reg.async_update_entity(eid, labels={home.label})
    return eid


# ---------- reading a function as a version


async def test_a_function_read_as_a_version_keeps_everything_it_is(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    home.reg.async_update_entity("script.chime", icon="mdi:bell", name="Door chime")
    put_checks(home.board, home.label, [{"id": "c1", "name": "Lights", "steps": [{"at": 0, "set": {"entity_id": "binary_sensor.motion", "state": "on"}}], "expect": []}])
    snap = await home.switch.now(home.label)
    items = snap["items"]
    assert snap["fmt"] == 2 and snap["members"][:2] == ["light.porch", "binary_sensor.motion"]
    assert set(items) == {"automation.porch_on", "automation.porch_off", "script.chime", "scene.evening", "input_number.minutes", "input_boolean.armed"}
    on = items["automation.porch_on"]
    assert (on["id"], on["yaml"], on["on"], on["cfg"]["alias"]) == ("a1", False, True, "Porch on")
    assert (items["script.chime"]["id"], items["script.chime"]["yaml"]) == ("chime", False)
    # a scene's config, a helper's settings (without its id)
    assert items["scene.evening"]["cfg"]["entities"] == {"light.porch": {"state": "on"}} and items["scene.evening"]["id"] == "s1"
    assert items["input_number.minutes"]["cfg"] == {"name": "Minutes", "min": 0.0, "max": 60.0, "step": 1.0, "mode": "slider"}
    # a setting's value is kept; what the function is doing (a flag its own automation changes) is not
    assert items["input_number.minutes"]["value"] == "7.0" and "value" not in items["input_boolean.armed"]
    # each piece's registry settings; who is in a function is not among an entity's own labels
    assert items["script.chime"]["reg"] == {"name": "Door chime", "icon": "mdi:bell", "area_id": None, "categories": {}, "labels": [], "hidden_by": None, "disabled_by": None, "aliases": []}
    # its layout without where it is scrolled to, and its saved checks
    assert snap["layout"] == {"nodes": {"automation.porch_on": {"x": 10, "y": 20}}} and [c["id"] for c in snap["checks"]] == ["c1"]


async def test_a_read_that_failed_is_never_not_there(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A version isn't saved, and a plan isn't made, on a piece that couldn't be read (0.37.1, N02)."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")

    async def broken(dom: str, key: str):
        raise Refused("failed", "the file couldn't be read")

    async def broken_many(dom: str, keys: list):
        raise Refused("failed", "the file couldn't be read")

    monkeypatch.setattr(home.gw, "config_stored", broken)
    monkeypatch.setattr(home.gw, "config_stored_many", broken_many)  # (rc4: a function's file is read once, whole)
    assert (await _refused(home.switch.save(home.label, "Second"))).code == "unreadable"
    assert (await _refused(home.switch.plan(home.label, v["id"]))).code == "unreadable"
    assert [x["name"] for x in home.versions.list(home.label)] == ["First"]
    with pytest.raises(Unread):
        await home.reader.stored("automation", "a1")


async def test_saving_is_the_integrations_own_read(hass: HomeAssistant, tmp_path: Path) -> None:
    """Saved with no board: what is kept is what the integration read, with its fingerprint; the function is made
    from it."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First", "as it came", "someone")
    assert (v["name"], v["desc"], v["by"], v["fmt"], v["auto"]) == ("First", "as it came", "someone", 2, False)
    assert home.versions.active[home.label] == {"id": v["id"], "print": v["print"]}
    full = await home.versions.async_get(home.label, v["id"])
    assert full["snapshot"]["items"]["automation.porch_on"]["cfg"]["alias"] == "Porch on"
    st = await home.switch.state(home.label)
    assert st["source"]["id"] == v["id"] and st["active"]["id"] == v["id"] and st["changed"] is False
    # a step changed: it has changed since; turning an automation off is not a change
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    assert (await home.switch.state(home.label))["changed"] is False
    await edit_auto(home, "a1", description="edited")
    st = await home.switch.state(home.label)
    assert st["changed"] is True and st["active"] is None
    # ... and a setting's value changed is a change too
    await edit_auto(home, "a1", description="")
    assert (await home.switch.state(home.label))["changed"] is True  # (the description is there now, empty)


async def test_a_version_from_before_still_reads_as_the_function(hass: HomeAssistant, tmp_path: Path) -> None:
    """A version a board saved before 0.38.0 (fmt 1: no scenes, values or registry settings in it) is still told
    apart from "changed" by the fingerprint it was saved with."""
    home = await make_home(hass, tmp_path)
    now = await home.switch.now(home.label)
    old = {"fmt": 1, "members": now["members"], "items": {k: {x: it[x] for x in ("dom", "id", "name", "cfg", "yaml", "on") if x in it} for k, it in now["items"].items() if it["dom"] != "scene"}, "devices": {}, "layout": now["layout"]}
    version, problem = await home.versions.add(home.label, "Old", "", "", old, False, home.switch.prints(now)["1"], make_active=True)
    assert problem is None and version["fmt"] == 1
    st = await home.switch.state(home.label)
    assert st["active"]["id"] == version["id"] and not st["changed"]
    # what it didn't keep says nothing: a value or a scene changed is no change against it
    await home.gw.set_value("input_number.minutes", 9)
    assert not (await home.switch.state(home.label))["changed"]
    plan = await home.switch.plan(home.label, version["id"])
    assert plan["values"] == [] and plan["reg"] == [] and plan["checks"] is False and "scene.evening" not in plan["added"]
    await edit_auto(home, "a2", mode="queued")
    assert (await home.switch.state(home.label))["changed"]


# ---------- planning


async def test_a_plan_says_what_would_be_done(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["is_active"] and plan["auto_n"] is None and plan["refuse"] == []
    assert all(plan[f] == [] for f in ("write", "recreate", "rejoin", "added", "on", "off", "values", "reg", "held", "taken"))
    # edited, deleted, switched off, a value and a setting changed, one added, one taken out of the function
    await edit_auto(home, "a1", mode="restart")
    await home.gw.config_delete("automation", "a2", home.reader.record("automation", "automation:automation.porch_off", {"dom": "automation", "id": "a2", "cfg": {}}, entity_id="automation.porch_off"))
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    await home.gw.set_value("input_number.minutes", 3)
    home.reg.async_update_entity("script.chime", icon="mdi:bell")
    home.reg.async_update_entity("scene.evening", labels=set())
    added = await _add_auto(home)
    await hass.async_block_till_done()
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["write"] == ["automation.porch_on"] and plan["recreate"] == ["automation.porch_off"] and plan["rejoin"] == ["scene.evening"]
    assert plan["on"] == ["automation.porch_on"] and plan["off"] == []
    assert plan["values"] == ["input_number.minutes"] and plan["reg"] == ["script.chime"]
    assert plan["added"] == [added] and plan["kinds"][added] == "logic" and plan["allowed"][added] == ["park", "leave", "delete"] and plan["extra_default"] == "park"
    assert not plan["is_active"] and plan["saved_as"] is None and plan["auto_n"] == 1
    assert plan["names"]["automation.porch_off"] == "Porch off" and plan["now"]["items"][added]["cfg"]["alias"] == "Porch late"
    # planned again on the same home, it is the same plan; anything changed, it isn't
    assert (await home.switch.plan(home.label, v["id"]))["sig"] == plan["sig"]
    await home.gw.set_value("input_number.minutes", 4)
    assert (await home.switch.plan(home.label, v["id"]))["sig"] != plan["sig"]


async def test_what_is_shared_only_leaves_the_function(hass: HomeAssistant, tmp_path: Path) -> None:
    """Something added since that is in another function too, or that something outside this one uses, is never
    parked, turned off or deleted (0.11.0)."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    lr.async_get(hass).async_create("Garden")
    home.board.data = {**home.board.data, "functions": [home.label, "garden"]}
    both = await _add_auto(home, "a3")
    home.reg.async_update_entity(both, labels={home.label, "garden"})
    used = (await home.gw.helper_create("input_boolean", {"name": "Guest"}))["id"]
    await hass.async_block_till_done()
    home.reg.async_update_entity("input_boolean.guest", labels={home.label})
    await _add_auto(home, "a9", {"alias": "Outside", "triggers": [{"trigger": "state", "entity_id": "input_boolean.guest"}], "actions": []}, label=False)
    plan = await home.switch.plan(home.label, v["id"])
    assert {x["k"]: x["why"]["code"] for x in plan["shared"]} == {both: "also_in", "input_boolean.guest": "used_by"}
    assert plan["shared"][0]["why"]["fns"] == ["Garden"] and plan["added"] == []
    # (who uses it, by name: what the review says)
    assert plan["shared"][1]["why"]["names"] == ["Outside"]
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], extra="delete")
    assert res["ok"], res["rows"]
    assert home.reg.async_get(both).labels == {"garden"} and home.reg.async_get("input_boolean.guest").labels == set()
    assert hass.states.get(both).state == "on" and used == "guest" and home.kept.list() == []


async def test_who_a_saved_piece_is_is_its_identity_never_its_name(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1, N01) An automation renamed since, its old entity id another's now: it is written back where it is,
    labelled and switched there; the other one is asked nothing."""
    home = await make_home(hass, tmp_path)
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    v = await home.switch.save(home.label, "First")
    home.reg.async_update_entity("automation.porch_on", new_entity_id="automation.porch_evening", labels=set())
    await hass.async_block_till_done()
    other = await _add_auto(home, "zz", {"alias": "Porch on", "triggers": [{"trigger": "event", "event_type": "x"}], "actions": []}, label=False)
    assert other == "automation.porch_on"
    await edit_auto(home, "a1", mode="queued")
    await home.gw.action("automation", "turn_on", {"entity_id": "automation.porch_evening"})
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["moved"] == {"automation.porch_on": "automation.porch_evening"} and plan["write"] == ["automation.porch_on"] and plan["off"] == ["automation.porch_on"]
    assert plan["rejoin"] == ["automation.porch_on"] and plan["taken"] == [] and plan["added"] == []
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert res["ok"] and res["active"], res["rows"]
    assert "mode" not in auto_cfg(hass, "automation.porch_evening") and home.reg.async_get("automation.porch_evening").labels == {home.label}
    assert hass.states.get("automation.porch_evening").state == "off"
    # the one that has its old entity id now: not written over, not labelled, not switched
    assert auto_cfg(hass, other)["triggers"][0]["event_type"] == "x" and home.reg.async_get(other).labels == set() and hass.states.get(other).state == "on"


async def test_an_entity_id_taken_since_holds_what_names_it(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1, N49) A helper deleted, its entity id something else's now: made again it can't have the id back, so
    the automation that names it is held (left as it is), and the version isn't active."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await home.gw.helper_delete("input_boolean", home.armed_id, home.reader.record("helper", f"helper:input_boolean:{home.armed_id}", {"dom": "input_boolean", "id": home.armed_id, "cfg": {"name": "Armed"}}, entity_id="input_boolean.armed"))
    await hass.async_block_till_done()
    assert (await home.gw.helper_create("input_boolean", {"name": "Armed"}))["id"] == "armed"  # (another thing, under the same name)
    await hass.async_block_till_done()
    # (Home Assistant gives a helper made again the id its name makes, and its registry settings back: this one is the
    # same identity, so it is it, in the function as before)
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["taken"] == [] and plan["recreate"] == [] and plan["rejoin"] == [] and plan["same"].count("input_boolean.armed") == 1
    # now one that really is another thing at that entity id
    await home.gw.helper_delete("input_boolean", "armed", home.reader.record("helper", "helper:input_boolean:armed", {"dom": "input_boolean", "id": "armed", "cfg": {"name": "Armed"}}, entity_id="input_boolean.armed"))
    await hass.async_block_till_done()
    home.reg.async_get_or_create("input_boolean", "other", "x1", suggested_object_id="armed")
    hass.states.async_set("input_boolean.armed", "off")
    await edit_auto(home, "a1", mode="queued")
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["taken"] == ["input_boolean.armed"] and plan["recreate"] == ["input_boolean.armed"]
    # (what names it and had something to do is held; one that needed nothing is simply left)
    assert plan["held"] == ["automation.porch_on"] and plan["holds"]["automation.porch_on"] == ["input_boolean.armed"] and plan["write"] == []
    assert [r["code"] for r in plan["refuse"]] == ["id_taken", "held"]
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert not res["ok"] and not res["active"]
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "queued"  # held: not written
    assert {"held", "taken"} <= set(_codes(res))
    # the helper came back under an id of its own, never the other thing's
    made = [e.entity_id for e in home.reg.entities.values() if e.platform == "input_boolean" and e.domain == "input_boolean" and e.entity_id != "input_boolean.armed" and e.unique_id == res["ids"].get("input_boolean.armed", "armed")]
    assert home.reg.async_get("input_boolean.armed").platform == "other" and len(made) == 1


# ---------- making it active


async def test_on_and_off_wait_for_what_was_saved_to_be_what_runs(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Home Assistant puts a saved automation in the old one's place a moment later, and one turned on in that moment
    isn't turned on at all. Here the moment is made long: the switch waits for it, then turns the automation on."""
    import asyncio  # noqa: PLC0415

    from homeassistant.helpers.entity_component import DATA_INSTANCES  # noqa: PLC0415

    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    await hass.async_block_till_done()
    comp = hass.data[DATA_INSTANCES]["automation"]
    add = comp.async_add_entities
    gaps: list[str | None] = []

    async def slowly(new_entities, *a, **kw):
        # (what a switch sees meanwhile: the old one gone, the new one not there yet)
        gaps.append(getattr(hass.states.get("automation.porch_on"), "state", None))
        await asyncio.sleep(0.3)
        return await add(new_entities, *a, **kw)

    monkeypatch.setattr(comp, "async_add_entities", slowly)
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["write"] == ["automation.porch_on"] and plan["on"] == ["automation.porch_on"]
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], by="someone")
    await hass.async_block_till_done()
    assert gaps == ["unavailable"], gaps
    assert res["ok"] and res["active"] and hass.states.get("automation.porch_on").state == "on", res["rows"]
    assert "mode" not in auto_cfg(hass, "automation.porch_on")


async def test_made_active_everything_is_as_the_version_has_it(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    home.reg.async_update_entity("script.chime", icon="mdi:bell")
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    await home.gw.config_delete("automation", "a2", home.reader.record("automation", "automation:automation.porch_off", {"dom": "automation", "id": "a2", "cfg": {}}, entity_id="automation.porch_off"))
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    await home.gw.set_value("input_number.minutes", 3)
    await home.gw.helper_update("input_number", home.minutes_id, {"name": "Minutes", "min": 0, "max": 99, "step": 1, "mode": "box"})
    home.reg.async_update_entity("script.chime", icon=None, name="Renamed")
    home.reg.async_update_entity("scene.evening", labels=set())
    await home.gw.config_save("scene", "s1", {"id": "s1", "name": "Evening", "entities": {"light.porch": {"state": "off"}}})
    put_layout(home.board, home.label, {"nodes": {"automation.porch_on": {"x": 99, "y": 99}}, "view": {"z": 2}, "area_id": ["garden"]})
    await hass.async_block_till_done()
    plan = await home.switch.plan(home.label, v["id"])
    assert sorted(plan["write"]) == ["automation.porch_on", "input_number.minutes", "scene.evening"]
    before = len(home.gw.log)
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], by="someone")
    await hass.async_block_till_done()
    assert res["ok"] and res["active"] and res["noted"], res["rows"]
    assert "mode" not in auto_cfg(hass, "automation.porch_on") and hass.states.get("automation.porch_on").state == "on"
    # the one deleted is made again, under its entity id, in the function, on
    assert auto_cfg(hass, "automation.porch_off")["alias"] == "Porch off" and home.reg.async_get("automation.porch_off").labels == {home.label} and hass.states.get("automation.porch_off").state == "on"
    assert hass.states.get("input_number.minutes").state == "7.0" and home.reader.helper("input_number", "minutes")["max"] == 60.0
    assert (home.reg.async_get("script.chime").icon, home.reg.async_get("script.chime").name) == ("mdi:bell", None)
    assert home.reg.async_get("scene.evening").labels == {home.label} and (await home.gw.config_stored("scene", "s1"))["entities"]["light.porch"]["state"] == "on"
    # the board as it was laid out, where it is scrolled to and its areas kept
    assert home.board.data["layouts"][home.label] == {"nodes": {"automation.porch_on": {"x": 10, "y": 20}}, "view": {"z": 2}, "area_id": ["garden"]}
    # what was there before was saved first, numbered, and is what Go back makes active
    back = res["back"]
    assert back["name"] == 'Auto-save 1, before "First"' and back["auto"] is True
    vs = {x["name"]: x for x in home.versions.list(home.label)}
    assert vs[back["name"]]["n"] == 1 and vs[back["name"]]["before"] == "First"
    assert home.versions.active[home.label]["id"] == v["id"] and home.versions.fn_of(home.label)["prev"] == back["id"]
    assert all(r["state"] == "done" for r in res["rows"])
    # every change went through the gateway, in the order: helpers before the configs that name them
    kinds = [e["kind"] for e in list(home.gw.log)[before:] if e["ok"]]
    assert kinds.index("input_number.update") < kinds.index("automation.save") < kinds.index("entity.labels") < kinds.index("automation.turn_on")
    assert kinds.count("automation.save") == 2 and kinds.count("scene.save") == 1 and "input_number.set_value" in kinds and "entity.update" in kinds


async def test_go_back_and_automatic_saves_are_numbered_once(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    first = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    second = await home.switch.save(home.label, "Second")
    # between two saved versions nothing is saved first: what's there is already a version
    res = await home.switch.apply(home.label, first["id"])
    assert res["ok"] and res["back"]["id"] == second["id"] and len(home.versions.list(home.label)) == 2
    assert "mode" not in auto_cfg(hass, "automation.porch_on")
    res = await home.switch.go_back(home.label)
    assert res["ok"] and auto_cfg(hass, "automation.porch_on")["mode"] == "restart" and home.versions.active[home.label]["id"] == second["id"]
    assert home.versions.fn_of(home.label)["prev"] == first["id"]
    # changed, then switched twice: one automatic save each time something unsaved would be lost, never a number twice
    await edit_auto(home, "a1", mode="queued")
    res = await home.switch.apply(home.label, first["id"])
    assert res["back"]["name"] == 'Auto-save 1, before "First"'
    # (its number and what it was saved before, for a board to word its name in its own language)
    assert (res["back"]["auto"], res["back"]["n"], res["back"]["before"]) == (True, 1, "First")
    await edit_auto(home, "a1", mode="parallel")
    await home.versions.remove(home.label, res["back"]["id"])
    res = await home.switch.apply(home.label, second["id"])
    assert res["back"]["name"] == 'Auto-save 2, before "Second"' and home.versions.fn_of(home.label)["auto_n"] == 2
    # making active what it is already saves nothing and changes nothing
    n = len(home.versions.list(home.label))
    writes = len(home.gw.log)
    res = await home.switch.apply(home.label, second["id"])
    assert res["ok"] and res["back"] is None and len(home.versions.list(home.label)) == n and len(home.gw.log) == writes
    with pytest.raises(Refused):
        await home.versions.remove(home.label, first["id"]) and await home.versions.set_fn(home.label, prev=first["id"]) and await home.switch.go_back(home.label)


async def test_planned_again_when_it_is_carried_out(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1, N38) The review is of a moment: anything changed since, and nothing is written; the new plan is
    handed back."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    plan = await home.switch.plan(home.label, v["id"])
    await edit_auto(home, "a2", mode="queued")
    n = len(home.versions.list(home.label))
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert sorted(res["replanned"]["write"]) == ["automation.porch_off", "automation.porch_on"] and "_read" not in res["replanned"]
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "restart" and len(home.versions.list(home.label)) == n
    res = await home.switch.apply(home.label, v["id"], sig=res["replanned"]["sig"])
    assert res["ok"] and "mode" not in auto_cfg(hass, "automation.porch_off")


async def test_the_review_is_of_the_version_and_the_layout_too(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """(0.37.1, N38) The board's layout moved since the review, or the version saved over since: drawn up again,
    nothing written. The layout moved while it is carried out: left as it is, said, and the version isn't active."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    plan = await home.switch.plan(home.label, v["id"])

    def move(x: int) -> None:
        lay = home.board.data["layouts"][home.label]
        home.board.data = {**home.board.data, "layouts": {home.label: {**lay, "nodes": {**lay["nodes"], "automation.porch_on": {"x": x, "y": 1}}}}}

    move(999)
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert "replanned" in res and auto_cfg(hass, "automation.porch_on")["mode"] == "restart"
    plan = res["replanned"]
    # moved while it runs (as the first config is written): what was reviewed isn't what would be replaced
    real = home.gw.config_save

    async def save(dom: str, key: str, cfg: dict, **k: object) -> None:
        move(555)
        await real(dom, key, cfg, **k)

    monkeypatch.setattr(home.gw, "config_save", save)
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert not res["ok"] and [r["code"] for r in res["rows"] if r["state"] != "done"] == ["layout_left"]
    assert home.board.data["layouts"][home.label]["nodes"]["automation.porch_on"] == {"x": 555, "y": 1} and "mode" not in auto_cfg(hass, "automation.porch_on")
    monkeypatch.undo()
    # the version saved over since the review (it is what's there now): drawn up again, with nothing to write
    await edit_auto(home, "a1", mode="queued")
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["write"] == ["automation.porch_on"]
    await home.switch.save_over(home.label, v["id"])
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert res["replanned"]["write"] == [] and auto_cfg(hass, "automation.porch_on")["mode"] == "queued"


async def test_an_automation_neither_on_nor_off_is_asked_to_be_as_the_version_has_it(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1) Unavailable isn't "as saved": the version says on, so it is asked to be on."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    assert (await home.switch.plan(home.label, v["id"]))["on"] == []
    hass.states.async_set("automation.porch_off", "unavailable")
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["on"] == ["automation.porch_off"] and plan["off"] == []


async def test_a_config_edited_in_the_moment_before_it_is_written_is_left(hass: HomeAssistant, tmp_path: Path) -> None:
    """Each write goes only over what the plan read: one edited between the plan and its write is left, said, and
    the version isn't active."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    await edit_auto(home, "a2", mode="restart")
    plan = await home.switch.plan(home.label, v["id"])
    await edit_auto(home, "a1", mode="queued")  # (someone else, after the plan was made)
    async with home.gw.batch("test"):
        res = await home.switch._apply(home.label, v["id"], plan, {}, {}, None, "", Context(), True)  # noqa: SLF001
    assert not res["ok"] and not res["active"] and home.versions.active[home.label]["id"] == v["id"]
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "queued" and "mode" not in auto_cfg(hass, "automation.porch_off")
    row = next(r for r in res["rows"] if r["vk"] == "automation.porch_on")
    assert (row["state"], row["code"]) == ("not", "stale_item")
    # looked at again, it still differs; put right by hand, the row is done
    rows = await home.switch.recheck(home.label, v["id"], res["rows"], res["skip"], {}, res["ids"])
    assert next(r for r in rows if r["vk"] == "automation.porch_on")["state"] == "not"
    await edit_auto(home, "a1", mode="single")
    cfg = await home.gw.config_stored("automation", "a1")
    await home.gw.config_save("automation", "a1", {k: x for k, x in cfg.items() if k != "mode"})
    await hass.async_block_till_done()
    assert next(r for r in res["rows"] if r["vk"] == "automation.porch_on")["code"] == "stale_item"


async def test_the_function_is_the_version_only_when_read_back_so(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """(0.37.1, N41) A config Home Assistant answers for and doesn't keep means the version isn't active."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    real = home.gw.config_save

    async def answered_not_kept(dom: str, key: str, cfg: dict, **k: object) -> None:
        if key != "a1":
            await real(dom, key, cfg, **k)

    monkeypatch.setattr(home.gw, "config_save", answered_not_kept)
    res = await home.switch.apply(home.label, v["id"])
    assert not res["ok"] and not res["active"]
    assert [(r["vk"], r["code"]) for r in res["rows"] if r["state"] == "not"] == [("automation.porch_on", "verify_differs")]
    # a trigger, condition or step added since is a difference though every field the version has reads back the same
    checked = await home.switch.verify(home.label, (await home.versions.async_get(home.label, v["id"]))["snapshot"], {}, {}, {})
    assert checked["bad"] == [{"k": "automation.porch_on", "why": "differs"}] and "automation.porch_off" in checked["ok"]


async def test_reading_back_waits_for_what_follows_a_moment_later(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    real, late, verify = home.reader.is_on, {"n": 0, "reading": False}, home.switch.verify

    # (0.38.0rc25: late only while it is read back; counted from the start, the switch's own looks before that used
    # the late ones up, and reading back once passed)
    async def reading_back(*a, **k):
        late["reading"] = True
        try:
            return await verify(*a, **k)
        finally:
            late["reading"] = False

    def not_yet(entity_id: str):
        if entity_id == "automation.porch_on" and late["reading"]:
            late["n"] += 1
            return False if late["n"] < 2 else real(entity_id)
        return real(entity_id)

    monkeypatch.setattr(home.switch, "verify", reading_back)
    monkeypatch.setattr(home.reader, "is_on", not_yet)
    res = await home.switch.apply(home.label, v["id"])
    assert res["ok"] and res["active"] and late["n"] >= 2, (res["rows"], late)


# ---------- what a version doesn't have: park, take out, delete


async def test_what_a_version_does_not_have_is_parked(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    added = await _add_auto(home)
    helper = (await home.gw.helper_create("input_text", {"name": "Note"}))["id"]
    await hass.async_block_till_done()
    home.reg.async_update_entity("input_text.note", labels={home.label})
    home.reg.async_get_or_create("light", "demo", "extra", suggested_object_id="extra")
    hass.states.async_set("light.extra", "off")
    home.reg.async_update_entity("light.extra", labels={home.label})
    res = await home.switch.apply(home.label, v["id"])
    await hass.async_block_till_done()
    assert res["ok"] and res["active"], res["rows"]
    park = home.versions.fn_of(home.label)["park"]
    assert lr.async_get(hass).async_get_label(park).name == "Porch (parked)" and home.versions.parking() == {park: home.label}
    # parked: the function's label given up for its parking label, an automation turned off; nothing deleted
    assert home.reg.async_get(added).labels == {park} and hass.states.get(added).state == "off"
    assert home.reg.async_get("input_text.note").labels == {park} and helper == "note"
    assert sorted(res["parked"]) == sorted([added, "input_text.note"]) and res["deleted"] == [] and home.kept.list() == []
    # what isn't logic only leaves the function
    assert home.reg.async_get("light.extra").labels == set()
    # a parked piece is not a piece of the function: not in a version, not in a plan
    now = await home.switch.now(home.label)
    assert added not in now["members"] and added not in now["items"]
    assert (await home.switch.plan(home.label, v["id"]))["added"] == []
    parked = {x["entity_id"]: x for x in await home.switch.parked(home.label)}
    assert set(parked) == {added, "input_text.note"} and parked[added]["running"] is False
    # only the automatic save made before the switch holds it
    assert [x["auto"] for x in parked[added]["versions"]] == [True]
    # turned on while parked, it is said to be running
    await home.gw.action("automation", "turn_on", {"entity_id": added})
    assert {x["entity_id"]: x["running"] for x in await home.switch.parked()}[added] is True
    # coming back: a switch to a version that holds it gives it the function's label back, on as that version has it
    res = await home.switch.go_back(home.label)
    assert res["ok"], res["rows"]
    assert home.reg.async_get(added).labels == {home.label} and hass.states.get(added).state == "on" and home.reg.async_get("input_text.note").labels == {home.label}
    assert await home.switch.parked(home.label) == []


async def test_a_function_renamed_has_its_parking_label_follow(hass: HomeAssistant, tmp_path: Path) -> None:
    """Renamed anywhere in Home Assistant, the parking label follows, while it still has the name the board gave it."""
    home = await make_home(hass, tmp_path)
    entry = MockConfigEntry(domain="functions_board", title="Functions Board", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    labels = lr.async_get(hass)
    lid = await home.switch.parking_label(home.label, create=True)
    assert labels.async_get_label(lid).name == "Porch (parked)"
    labels.async_update(home.label, name="Front porch")
    await hass.async_block_till_done()
    assert labels.async_get_label(lid).name == "Front porch (parked)"
    # one a person renamed themselves is theirs to name: left
    labels.async_update(lid, name="Spare parts")
    labels.async_update(home.label, name="Porch")
    await hass.async_block_till_done()
    assert labels.async_get_label(lid).name == "Spare parts" and home.versions.fn_of(home.label)["park"] == lid
    # unloaded: it listens no more
    assert await hass.config_entries.async_unload(entry.entry_id)
    labels.async_update(lid, name="Porch (parked)")
    labels.async_update(home.label, name="Back porch")
    await hass.async_block_till_done()
    assert labels.async_get_label(lid).name == "Porch (parked)"


async def test_taken_out_or_deleted_as_chosen_and_what_is_deleted_is_kept(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    a3 = await _add_auto(home, "a3")
    a4 = await _add_auto(home, "a4", {**NEW_AUTO, "alias": "Porch later"})
    await home.gw.helper_create("input_number", {"name": "Extra", "min": 0, "max": 10, "step": 1, "mode": "slider"})
    await hass.async_block_till_done()
    home.reg.async_update_entity("input_number.extra", labels={home.label}, icon="mdi:star")
    await home.gw.set_value("input_number.extra", 4)
    plan = await home.switch.plan(home.label, v["id"])
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], choices={a3: "leave", a4: "delete", "input_number.extra": "delete"}, by="someone")
    await hass.async_block_till_done()
    assert res["ok"], res["rows"]
    # taken out and left as it is
    assert home.reg.async_get(a3).labels == set() and hass.states.get(a3).state == "on"
    # deleted from Home Assistant, each kept first, whole: its config, its registry settings, its last value
    assert hass.states.get(a4) is None and hass.states.get("input_number.extra") is None
    assert [d["k"] for d in res["deleted"]] == [a4, "input_number.extra"]
    kept = {x["entity_id"]: home.kept.get(x["id"]) for x in home.kept.list(home.label)}
    assert set(kept) == {a4, "input_number.extra"}
    assert kept[a4]["item"]["cfg"]["alias"] == "Porch later" and kept[a4]["on"] is True and kept[a4]["cause"] == "version" and kept[a4]["by"] == "someone"
    assert kept["input_number.extra"]["state"]["state"] == "4.0" and kept["input_number.extra"]["entity"]["icon"] == "mdi:star" and kept["input_number.extra"]["item"]["cfg"]["max"] == 10.0
    assert not home.versions.fn_of(home.label).get("park")  # (nothing was parked: no parking label made)


async def test_what_cannot_come_back_whole_is_parked_instead_of_deleted(hass: HomeAssistant, tmp_path: Path) -> None:
    """A helper set up through a form can't be made again from a copy: asked to delete it, it is parked."""
    from pytest_homeassistant.common import MockConfigEntry  # noqa: PLC0415

    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    entry = MockConfigEntry(domain="template", options={"template_type": "sensor", "name": "Twice", "state": "{{ 2 * 2 }}"}, title="Twice")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    home.reg.async_update_entity("sensor.twice", labels={home.label})
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["added"] == ["sensor.twice"] and plan["allowed"]["sensor.twice"] == ["park", "leave"]
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], extra="delete")
    assert res["ok"] and res["parked"] == ["sensor.twice"] and res["deleted"] == []
    assert [n["why"] for n in res["notes"]] == ["parked_not_deleted"] and hass.config_entries.async_get_entry(entry.entry_id) is not None


async def test_added_since_is_touched_only_while_it_is_still_what_was_reviewed(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1, R2, B2) Read again just before: edited since, or in another function by now, it is left and said."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    a3 = await _add_auto(home, "a3")
    a4 = await _add_auto(home, "a4", {**NEW_AUTO, "alias": "Porch later"})
    plan = await home.switch.plan(home.label, v["id"])
    await edit_auto(home, "a3", mode="queued")
    lr.async_get(hass).async_create("Garden")
    home.reg.async_update_entity(a4, labels={home.label, "garden"})
    async with home.gw.batch("test"):
        res = await home.switch._apply(home.label, v["id"], plan, {a3: "delete", a4: "delete"}, {}, None, "", Context(), True)  # noqa: SLF001
    assert hass.states.get(a3) is not None and hass.states.get(a4) is not None and home.kept.list() == []
    assert sorted(r["code"] for r in res["rows"] if r["state"] == "not") == ["added_edited", "added_relabelled"]
    assert home.reg.async_get(a3).labels == {home.label} and not res["ok"]


async def test_nothing_is_deleted_without_a_copy_kept(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    a3 = await _add_auto(home, "a3")
    assert (await _refused(home.gw.config_delete("automation", "a3", None))).code == "not_kept"

    async def full(record: dict) -> str:
        raise Refused("kept_full", "no room")

    monkeypatch.setattr(home.kept, "add", full)
    err = await _refused(home.switch.apply(home.label, v["id"], extra="delete"))
    assert err.code == "kept_full" and hass.states.get(a3) is not None and home.reg.async_get(a3).labels == {home.label}


async def test_a_value_is_put_back_only_while_it_is_still_a_setting(hass: HomeAssistant, tmp_path: Path) -> None:
    """A helper something changes by now is what the function is doing, not a setting: its value is left, and said."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await home.gw.set_value("input_number.minutes", 3)
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["values"] == ["input_number.minutes"] and plan["value_left"] == []
    await _add_auto(home, "a9", {"alias": "Counts", "triggers": [{"trigger": "event", "event_type": "x"}], "actions": [{"action": "input_number.set_value", "target": {"entity_id": "input_number.minutes"}, "data": {"value": 1}}]}, label=False)
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["values"] == [] and plan["value_left"] == ["input_number.minutes"]
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    assert res["ok"] and hass.states.get("input_number.minutes").state == "3.0"
    assert [(n["vk"], n["why"]) for n in res["notes"]] == [("input_number.minutes", "value_left")]


# ---------- whole or refused, and who may ask


async def test_from_home_assistant_a_switch_is_whole_or_refused(hass: HomeAssistant, tmp_path: Path) -> None:
    """Nobody reviews it: anything that would leave it in part refuses it, naming why, and nothing is changed."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await home.gw.helper_delete("input_boolean", home.armed_id, home.reader.record("helper", "helper:input_boolean:armed", {"dom": "input_boolean", "id": "armed", "cfg": {"name": "Armed"}}, entity_id="input_boolean.armed"))
    await hass.async_block_till_done()
    home.reg.async_get_or_create("input_boolean", "other", "x1", suggested_object_id="armed")
    hass.states.async_set("input_boolean.armed", "off")
    await edit_auto(home, "a1", mode="queued")
    n, writes = len(home.versions.list(home.label)), len(home.gw.log)
    err = await _refused(home.switch.apply(home.label, v["id"], attended=False))
    assert err.code == "refused" and "wasn't made active, and nothing was changed" in str(err) and "Armed" in str(err)
    assert len(home.versions.list(home.label)) == n and len(home.gw.log) == writes and auto_cfg(hass, "automation.porch_on")["mode"] == "queued"


async def test_a_device_that_is_gone_needs_a_person_once(hass: HomeAssistant, tmp_path: Path) -> None:
    from homeassistant.helpers import device_registry as dr  # noqa: PLC0415
    from pytest_homeassistant.common import MockConfigEntry  # noqa: PLC0415

    home = await make_home(hass, tmp_path)
    entry = MockConfigEntry(domain="demo")
    entry.add_to_hass(hass)
    devs = dr.async_get(hass)
    old = devs.async_get_or_create(config_entry_id=entry.entry_id, identifiers={("demo", "old")}, name="Old sensor")
    new = devs.async_get_or_create(config_entry_id=entry.entry_id, identifiers={("demo", "new")}, name="New sensor")
    await edit_auto(home, "a1", description=f"uses {old.id}", variables={"device_id": old.id})
    v = await home.switch.save(home.label, "First")
    assert (await home.versions.async_get(home.label, v["id"]))["snapshot"]["devices"] == {old.id: {"name": "Old sensor", "model": "", "manufacturer": ""}}
    await edit_auto(home, "a1", variables={"device_id": "none"})
    devs.async_remove_device(old.id)
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["missing"] == [old.id] and plan["refuse"] == [{"code": "device_gone", "devices": ["Old sensor"]}]
    assert "pick its replacement" in str(await _refused(home.switch.apply(home.label, v["id"], attended=False)))
    # from the board, with the replacement picked: written with the new device, and that is the version
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], devmap={old.id: new.id})
    assert res["ok"] and res["active"], res["rows"]
    assert auto_cfg(hass, "automation.porch_on")["variables"] == {"device_id": new.id}


async def test_a_piece_set_up_in_yaml_is_never_edited(hass: HomeAssistant, tmp_path: Path) -> None:
    """A YAML piece blocks a switch from Home Assistant only when it differs from the version; the same, it is left."""
    home = await make_home(hass, tmp_path)
    yaml_before = (tmp_path / "configuration.yaml").read_text()
    snap = await home.switch.now(home.label)
    snap["items"]["automation.by_hand"] = {"dom": "automation", "id": None, "name": "By hand", "cfg": auto_cfg(hass, "automation.by_hand"), "yaml": True}
    same_v, _ = await home.versions.add(home.label, "Same", "", "", snap, False, "", make_active=False)
    plan = await home.switch.plan(home.label, same_v["id"])
    assert plan["yaml"] == ["automation.by_hand"] and plan["yaml_differs"] == [] and plan["refuse"] == []
    other = {**snap, "items": {**snap["items"], "automation.by_hand": {**snap["items"]["automation.by_hand"], "cfg": {**snap["items"]["automation.by_hand"]["cfg"], "mode": "queued"}}}}
    diff_v, _ = await home.versions.add(home.label, "Differs", "", "", other, False, "", make_active=False)
    plan = await home.switch.plan(home.label, diff_v["id"])
    assert plan["yaml_differs"] == ["automation.by_hand"] and plan["refuse"] == [{"code": "yaml_differs", "items": ["automation.by_hand"]}]
    assert "never edits YAML" in str(await _refused(home.switch.apply(home.label, diff_v["id"], attended=False)))
    res = await home.switch.apply(home.label, diff_v["id"])  # (reviewed by a person: the rest is made active, this is left)
    assert res["ok"] and "mode" not in auto_cfg(hass, "automation.by_hand") and (tmp_path / "configuration.yaml").read_text() == yaml_before
    gone = {**snap, "items": {**snap["items"], "automation.gone_by_hand": {"dom": "automation", "id": None, "name": "Gone", "cfg": {"alias": "Gone"}, "yaml": True}}}
    gone_v, _ = await home.versions.add(home.label, "Gone", "", "", gone, False, "", make_active=False)
    assert [r["code"] for r in (await home.switch.plan(home.label, gone_v["id"]))["refuse"]] == ["yaml_gone"]


async def test_a_yaml_piece_is_moved_by_a_copy_the_person_taking_it_out_and_the_copy_made_again(hass: HomeAssistant, tmp_path: Path) -> None:
    """Moving an automation out of hand-written YAML into Home Assistant's own storage: the engine keeps a copy and
    changes nothing; while the YAML one still runs, the copy isn't made again (two under one id); once the person
    has taken it out, it is made again under the same id, the same entity, labelled and off as it was."""
    home = await make_home(hass, tmp_path)
    conf = tmp_path / "configuration.yaml"
    plain_yaml = conf.read_text()
    conf.write_text(plain_yaml + "automation moved:\n  - id: yaml1\n    alias: Hall light\n    triggers:\n      - trigger: event\n        event_type: hall\n    actions: []\n")
    await hass.services.async_call("automation", "reload", blocking=True)
    await hass.async_block_till_done()
    eid = "automation.hall_light"
    home.reg.async_update_entity(eid, labels={home.label}, icon="mdi:lamp")
    await hass.services.async_call("automation", "turn_off", {"entity_id": eid}, blocking=True)
    with_yaml = conf.read_text()
    # one with no id can't be kept as the same automation: said, nothing kept
    assert (await _refused(home.switch.yaml_copy(home.label, "automation.by_hand"))).code == "no_id"
    assert (await _refused(home.switch.yaml_copy(home.label, "automation.porch_on"))).code == "invalid"  # (in Home Assistant's storage already)
    got = await home.switch.yaml_copy(home.label, eid, by="Sam")
    assert got["id"] == "yaml1" and [(r["cause"], r["entity_id"]) for r in home.kept.list()] == [("yaml", eid)]
    # nothing was changed: the YAML is as the person wrote it, the automation still runs from it
    assert conf.read_text() == with_yaml and hass.states.get(eid).state == "off" and await home.reader.stored("automation", "yaml1") is None
    # a second copy of the same piece replaces the first
    again = await home.switch.yaml_copy(home.label, eid)
    assert [r["id"] for r in home.kept.list()] == [again["kept"]] != [got["kept"]]
    # still in YAML: not made again
    assert (await _refused(home.switch.restore_kept(again["kept"]))).code == "yaml_there"
    assert await home.reader.stored("automation", "yaml1") is None and len(home.kept.list()) == 1
    # the person takes it out and reloads: made again from the copy, the same automation to Home Assistant
    conf.write_text(plain_yaml)
    await hass.services.async_call("automation", "reload", blocking=True)
    await hass.async_block_till_done()
    assert hass.states.get(eid) is None or hass.states.get(eid).state == "unavailable"
    res = await home.switch.restore_kept(again["kept"])
    await hass.async_block_till_done()
    assert res["ok"] and res["entity_id"] == eid, res
    stored = await home.reader.stored("automation", "yaml1")
    assert stored["alias"] == "Hall light" and stored["triggers"] == [{"trigger": "event", "event_type": "hall"}]
    e = home.reg.async_get(eid)
    assert e.unique_id == "yaml1" and e.labels == {home.label} and e.icon == "mdi:lamp" and hass.states.get(eid).state == "off"
    assert home.kept.list() == [] and conf.read_text() == plain_yaml


async def test_only_on_and_off(hass: HomeAssistant, tmp_path: Path) -> None:
    """Which automations are on, as the version has them, and nothing written; nothing at all once it is deleted."""
    home = await make_home(hass, tmp_path)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_off"})
    res = await home.switch.apply(home.label, v["id"], onoff_only=True, attended=False)
    assert res["ok"] and res["onoff_only"] and res["on"] == ["automation.porch_off"] and hass.states.get("automation.porch_off").state == "on"
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "restart" and not res["active"]
    home.board.removed = True
    assert (await _refused(home.switch.apply(home.label, v["id"], onoff_only=True))).code == "not_set_up"


async def test_a_switch_asked_for_by_what_its_own_last_switch_set_off_is_refused(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await make_home(hass, tmp_path)
    first = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    second = await home.switch.save(home.label, "Second")
    asked = Context()
    await home.switch.apply(home.label, first["id"], attended=False, context=asked)
    mine = home.switch._ctx[home.label][-1][0]  # noqa: SLF001
    # an automation started by a change this switch made asks for another: refused
    assert (await _refused(home.switch.apply(home.label, second["id"], attended=False, context=Context(parent_id=mine)))).code == "loop"
    assert home.versions.active[home.label]["id"] == first["id"]
    # anyone else may
    assert (await home.switch.apply(home.label, second["id"], attended=False, context=Context()))["ok"]


# ---------- helpers set up through a form


async def test_a_form_helpers_settings_go_back_through_its_own_form(hass: HomeAssistant, tmp_path: Path) -> None:
    from pytest_homeassistant.common import MockConfigEntry  # noqa: PLC0415

    home = await make_home(hass, tmp_path)
    entry = MockConfigEntry(domain="template", options={"template_type": "sensor", "name": "Twice", "state": "{{ 2 * 2 }}"}, title="Twice")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    home.reg.async_update_entity("sensor.twice", labels={home.label})
    v = await home.switch.save(home.label, "First")
    item = (await home.versions.async_get(home.label, v["id"]))["snapshot"]["items"]["sensor.twice"]
    assert item["kind"] == "entry" and item["cfg"]["state"] == "{{ 2 * 2 }}" and item["entry"]["domain"] == "template"
    hass.config_entries.async_update_entry(entry, options={**entry.options, "state": "{{ 3 * 3 }}"})
    await hass.async_block_till_done()
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["write"] == ["sensor.twice"]
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"])
    await hass.async_block_till_done()
    assert res["ok"] and res["active"], res["rows"]
    assert entry.options["state"] == "{{ 2 * 2 }}" and entry.options["template_type"] == "sensor"
    assert [e["kind"] for e in home.gw.log if e["ok"]][-1:] != [] and "entry.options" in [e["kind"] for e in home.gw.log if e["ok"]]
    # gone, it can't be made again here: held, and a switch nobody reviews is refused
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    plan = await home.switch.plan(home.label, v["id"])
    assert plan["entry_gone"] == ["sensor.twice"] and [r["code"] for r in plan["refuse"]] == ["entry_gone"]


async def test_the_whole_home_as_a_snapshot_keeps_it(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """What a snapshot is of (0.38.0, step 2: read by the integration, not sent by a browser): every config Home
    Assistant's own files hold, the helpers made in its pages, and what Home Assistant holds in memory. What can't
    be read is said, never left out without a word."""
    home = await make_home(hass, tmp_path)
    items, missed = await home.reader.home()
    assert missed == []
    assert items["automation:automation.porch_on"] == {"dom": "automation", "entity_id": "automation.porch_on", "id": "a1", "cfg": await home.gw.config_stored("automation", "a1")}
    assert items["script:script.chime"]["id"] == "chime" and items["script:script.chime"]["cfg"]["alias"] == "Chime"
    assert items["scene:scene.evening"]["cfg"]["entities"]["light.porch"]["state"] == "on"
    minutes = items[f"helper:input_number:{home.minutes_id}"]
    assert minutes["dom"] == "input_number" and minutes["cfg"]["max"] == 60.0 and "id" not in minutes["cfg"]
    # one set up in YAML by hand has no stored config: it lives in its files, and isn't in a snapshot
    assert not any("by_hand" in k for k in items if k.startswith("automation:"))
    assert items["label:porch"]["name"] == "Porch" and items["entity:light.porch"]["labels"] == ["porch"]
    # one switched off in the registry has no state, and its config is in the file all the same: read too
    home.reg.async_update_entity("automation.porch_off", disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    assert hass.states.get("automation.porch_off") is None
    items, missed = await home.reader.home()
    assert missed == [] and items["automation:automation.porch_off"]["cfg"]["alias"] == "Porch off"
    # a file that can't be read: every piece it holds is named, none taken as "not there"
    many = home.gw.config_stored_many

    async def no_scripts(dom: str, keys: list[str]):
        if dom == "script":
            raise Refused("failed", "the file is not YAML")
        return await many(dom, keys)

    monkeypatch.setattr(home.gw, "config_stored_many", no_scripts)
    items, missed = await home.reader.home()
    assert missed == ["script.chime"] and "script:script.chime" not in items and "automation:automation.porch_on" in items
    monkeypatch.undo()
    # a helper with no id: its whole list is unread (it was once left out without a word, and the rest kept)
    helpers = home.reader.helpers
    monkeypatch.setattr(home.reader, "helpers", lambda dom: [*helpers(dom), {"name": "no id"}] if dom == "timer" else helpers(dom))
    items, missed = await home.reader.home()
    assert missed == ["timer helpers"]


async def test_the_engines_own_changes_are_covered_by_a_snapshot(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """(0.38.0, step 2) What the engine changes with no board open can be put back like anything else: before a
    version is made active, the integration takes a snapshot of the whole home itself. One that can't be taken
    refuses the switch, and nothing is changed. Turning automations on and off alone takes none (a snapshot holds
    nothing of it)."""
    from custom_components.functions_board import websocket as wsmod  # noqa: PLC0415

    home = await make_home(hass, tmp_path)
    snaps = wsmod.snapshots_of(hass)
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    await hass.async_block_till_done()
    before = len(await snaps.metas())
    # only on and off: no snapshot
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})
    plan = await home.switch.plan(home.label, v["id"])
    await home.switch.apply(home.label, v["id"], sig=plan["sig"], by="someone", onoff_only=True)
    assert len(await snaps.metas()) == before and hass.states.get("automation.porch_on").state == "on"
    # the whole switch: a snapshot of how things were, taken first, holding the config the switch then wrote over
    plan = await home.switch.plan(home.label, v["id"])
    res = await home.switch.apply(home.label, v["id"], sig=plan["sig"], by="someone")
    assert res["ok"], res["rows"]
    metas = await snaps.metas()
    assert len(metas) == before + 1 and (metas[-1]["reason"], metas[-1]["cause"], metas[-1]["by"]) == ("write", "version.restore", "Functions Board")
    kept = await snaps.get(metas[-1]["id"])
    assert kept["items"]["automation:automation.porch_on"]["cfg"]["mode"] == "restart" and "mode" not in auto_cfg(hass, "automation.porch_on")
    # a home that can't be read whole is no snapshot: the switch is refused, and nothing is changed
    await edit_auto(home, "a1", mode="queued")
    await hass.async_block_till_done()
    real = type(home.reader).home

    async def short(self):
        items, _ = await real(self)
        return items, ["script.chime"]

    kept_now = len(await snaps.metas())
    monkeypatch.setattr(type(home.reader), "home", short)
    plan = await home.switch.plan(home.label, v["id"])
    err = await _refused(home.switch.apply(home.label, v["id"], sig=plan["sig"], by="someone"))
    assert err.code == "no_snapshot" and "script.chime" in str(err)
    assert auto_cfg(hass, "automation.porch_on")["mode"] == "queued" and len(await snaps.metas()) == kept_now


async def test_one_item_deleted_with_a_copy_and_made_again_by_undo(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.38.0, step 2) The board's Delete: the integration deletes the automation, script, scene or helper with a
    copy kept first, and Undo makes it again from the copy: its config or settings, its registry settings, its labels
    (one made again under a new id since: the new one, by the map Undo sends), and whether it was on."""
    home = await make_home(hass, tmp_path)
    home.reg.async_update_entity("automation.porch_off", icon="mdi:moon", name="Off at night")
    await home.gw.action("automation", "turn_off", {"entity_id": "automation.porch_off"})
    await hass.async_block_till_done()
    out = await home.switch.delete_item("automation.porch_off", cause="item", label=home.label, by="Someone")
    await hass.async_block_till_done()
    assert await home.gw.config_stored("automation", "a2") is None and hass.states.get("automation.porch_off") is None
    rec = home.kept.get(out["kept"])
    assert (rec["cause"], rec["by"], rec["label"], rec["key"]) == ("item", "Someone", home.label, "automation:automation.porch_off")
    # its function's label made again under a new id meanwhile (a function deleted with it, undone)
    labels = lr.async_get(hass)
    labels.async_delete(home.label)
    garden = labels.async_create("Garden").label_id
    back = await home.switch.restore_kept(out["kept"], ids={home.label: garden})
    await hass.async_block_till_done()
    assert back["ok"] and back["entity_id"] == "automation.porch_off", back
    e = home.reg.async_get("automation.porch_off")
    assert e.labels == {garden} and (e.icon, e.name) == ("mdi:moon", "Off at night") and hass.states.get("automation.porch_off").state == "off"
    assert auto_cfg(hass, "automation.porch_off")["alias"] == "Porch off" and home.kept.get(out["kept"]) is None
    # a helper the same way: its settings and its value
    minutes = home.reader.helper("input_number", home.minutes_id)
    out = await home.switch.delete_item("input_number.minutes", cause="function", label=home.label)
    await hass.async_block_till_done()
    assert hass.states.get("input_number.minutes") is None and home.kept.get(out["kept"])["cause"] == "function"
    back = await home.switch.restore_kept(out["kept"])
    await hass.async_block_till_done()
    assert back["ok"] and back["entity_id"] == "input_number.minutes" and hass.states.get("input_number.minutes").state == "7.0"
    assert {k: v for k, v in home.reader.helper("input_number", back_id(home)).items() if k != "id"} == {k: v for k, v in minutes.items() if k != "id"}
    # one set up in YAML can't be deleted here
    with pytest.raises(Refused) as err:
        await home.switch.delete_item("automation.by_hand", cause="item")
    assert err.value.code == "invalid"


def back_id(home) -> str:
    """The helper's id now (made again, it may have another)."""
    return str(home.reg.async_get("input_number.minutes").unique_id)


async def test_a_helper_set_up_through_a_form_is_deleted_with_a_copy_of_its_settings(hass: HomeAssistant, tmp_path: Path) -> None:
    """A helper set up through a form (a template helper, a group …) is deleted with its settings kept, though it can't
    be made again here: the copy says so, and Home Assistant's own pages set it up again."""
    home = await make_home(hass, tmp_path)
    entry = MockConfigEntry(domain="template", title="Porch busy", options={"template_type": "binary_sensor", "name": "Porch busy", "state": "{{ true }}"})
    entry.add_to_hass(hass)
    home.reg.async_get_or_create("binary_sensor", "template", "porch_busy", config_entry=entry, suggested_object_id="porch_busy")
    out = await home.switch.delete_item("binary_sensor.porch_busy", cause="item")
    await hass.async_block_till_done()
    assert hass.config_entries.async_get_entry(entry.entry_id) is None
    rec = home.kept.get(out["kept"])
    assert rec["kind"] == "entry" and rec["item"]["options"]["state"] == "{{ true }}" and rec["item"]["entities"] == ["binary_sensor.porch_busy"]
    with pytest.raises(Refused) as err:
        await home.switch.restore_kept(out["kept"])
    assert err.value.code == "manual"


async def test_a_switch_that_rewrites_what_another_function_has_too_says_so(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.39.0b5) A piece in two functions is each one's to rewrite by a version. A person is warned in the dialog; a
    switch Home Assistant makes has nobody to warn. Either way the switch says which pieces it rewrote that another
    function has too, and that function is told why it will be found edited."""
    from homeassistant.helpers.dispatcher import async_dispatcher_connect

    from custom_components.functions_board import changes

    home = await make_home(hass, tmp_path)
    lr.async_get(hass).async_create("Garden")
    home.board.data = {**home.board.data, "functions": [home.label, "garden"]}
    home.reg.async_update_entity("automation.porch_on", labels={home.label, "garden"})
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a1", mode="restart")
    await edit_auto(home, "a2", mode="restart")
    heard: list[dict] = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, heard.append)
    plan = await home.switch.plan(home.label, v["id"])
    assert [x["why"] for x in plan["writeShared"]] == [{"code": "also_in", "fns": ["Garden"], "labels": ["garden"]}]
    # made by Home Assistant itself: nobody reviewed it
    res = await home.switch.apply(home.label, v["id"], attended=False, by="automation")
    await hass.async_block_till_done()
    assert res["ok"], res["rows"]
    name = hass.states.get("automation.porch_on").attributes["friendly_name"]
    assert res["shared"] == [{"name": name, "fns": ["Garden"]}]
    made = next(d for d in heard if d["kind"] == changes.MADE_ACTIVE)
    # the piece both have, and whose it is too; the one only this function has isn't named
    assert made["also_changed"] == [name] and made["also_in"] == ["Garden"]
    # the other function knows why it changed, for a while; this one has no cause of its own
    cause = changes.cause_of(hass, "garden")
    assert cause is not None and cause["function"] == home.reader.name_of_label(home.label) and cause["version"] == "First" and cause["pieces"] == [name]
    assert changes.cause_of(hass, home.label) is None
    hass.data[changes.CAUSES]["garden"]["at"] -= changes.CAUSE_FOR + 1
    assert changes.cause_of(hass, "garden") is None


async def test_a_switch_that_rewrites_only_its_own_says_nothing_of_others(hass: HomeAssistant, tmp_path: Path) -> None:
    """... and a piece another function has that the switch didn't have to write isn't said either."""
    from homeassistant.helpers.dispatcher import async_dispatcher_connect

    from custom_components.functions_board import changes

    home = await make_home(hass, tmp_path)
    lr.async_get(hass).async_create("Garden")
    home.board.data = {**home.board.data, "functions": [home.label, "garden"]}
    home.reg.async_update_entity("automation.porch_on", labels={home.label, "garden"})
    v = await home.switch.save(home.label, "First")
    await edit_auto(home, "a2", mode="restart")
    heard: list[dict] = []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, heard.append)
    res = await home.switch.apply(home.label, v["id"], attended=False, by="automation")
    await hass.async_block_till_done()
    assert res["ok"] and res["shared"] == []
    made = next(d for d in heard if d["kind"] == changes.MADE_ACTIVE)
    assert "also_changed" not in made and "also_in" not in made and changes.cause_of(hass, "garden") is None
