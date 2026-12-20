"""The Python write gateway (0.38.0, gateway.py), on Home Assistant's own code: the two routes it leans on (the
config view, the helpers' collections), what each mode allows, and what is refused.

These are the routes' contract tests: when a Home Assistant release moves what the gateway reaches for, they fail
here before a home finds out. Run from the repo root: sh tests/run.sh --only backend
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from homeassistant import config as conf_util
from homeassistant.components import automation
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component

from pytest_homeassistant.common import MockConfigEntry

from custom_components.functions_board.gateway import Gateway, Refused

CONFIG = """
automation: !include automations.yaml
script: !include scripts.yaml
scene: !include scenes.yaml
input_boolean:
  flag:
    name: Flag
input_number:
"""
AUTOS = """
- id: a1
  alias: A one
  triggers:
    - trigger: event
      event_type: gateway_go
  actions:
    - action: input_boolean.turn_on
      target:
        entity_id: input_boolean.flag
"""


async def _home(hass: HomeAssistant, tmp_path: Path, mode: str = "full", parts: tuple[str, ...] = ("config",)) -> tuple[Gateway, SimpleNamespace]:
    """A home whose files are in a folder of its own, set up as Home Assistant reads them, and a gateway on it."""
    (tmp_path / "configuration.yaml").write_text(CONFIG)
    (tmp_path / "automations.yaml").write_text(AUTOS)
    (tmp_path / "scripts.yaml").write_text("{}\n")
    (tmp_path / "scenes.yaml").write_text("[]\n")
    hass.config.config_dir = str(tmp_path)
    conf = await conf_util.async_hass_config_yaml(hass)
    for dom in ("http", *parts, "input_boolean", "input_number", "automation", "script", "scene"):
        assert await async_setup_component(hass, dom, conf), dom
    await hass.async_block_till_done()
    board = SimpleNamespace(mode=mode, removed=False)
    return Gateway(hass, lambda: board), board


def _auto(hass: HomeAssistant, entity_id: str = "automation.a_one"):
    return hass.data[automation.DATA_COMPONENT].get_entity(entity_id)


async def _refused(run) -> str:
    with pytest.raises(Refused) as err:
        await run
    return err.value.code


async def test_an_automation_saved_read_and_deleted_as_the_editor_would(hass: HomeAssistant, tmp_path: Path) -> None:
    """The config view, called inside Home Assistant: it checks, writes its file and reloads that automation."""
    gw, _ = await _home(hass, tmp_path)
    assert (await gw.config_stored("automation", "a1"))["alias"] == "A one"
    assert await gw.config_stored("automation", "nope") is None
    await gw.config_save("automation", "a1", {**_auto(hass).raw_config, "description": "written from inside", "mode": "queued"})
    await hass.async_block_till_done()
    assert "written from inside" in (tmp_path / "automations.yaml").read_text()
    assert _auto(hass).raw_config["description"] == "written from inside" and _auto(hass).raw_config["mode"] == "queued"
    # a new one gets its entity and its id; deleted, both go
    await gw.config_save("automation", "a2", {"alias": "A two", "triggers": [{"trigger": "event", "event_type": "two"}], "actions": []})
    await hass.async_block_till_done()
    assert er.async_get(hass).async_get("automation.a_two").unique_id == "a2"
    await gw.config_delete("automation", "a2")
    await hass.async_block_till_done()
    assert hass.states.get("automation.a_two") is None and "A two" not in (tmp_path / "automations.yaml").read_text()
    assert [e["kind"] for e in gw.log if e["ok"]] == ["automation.save", "automation.save", "automation.delete"]


async def test_a_config_home_assistant_refuses_is_refused_and_nothing_is_written(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    before = (tmp_path / "automations.yaml").read_text()
    bad = {"alias": "bad", "triggers": [{"trigger": "no_such_trigger"}], "actions": []}
    assert await _refused(gw.config_save("automation", "a1", bad)) == "invalid"
    assert (tmp_path / "automations.yaml").read_text() == before
    assert await _refused(gw.config_delete("automation", "never_was")) == "not_found"
    assert await _refused(gw.config_save("light", "x", {})) == "invalid"
    assert gw.log[0]["ok"] is False and gw.log[0]["error"] == "invalid"


async def test_a_script_and_a_scene_the_same_way(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    await gw.config_save("script", "s_one", {"alias": "S one", "sequence": [{"action": "input_boolean.turn_off", "target": {"entity_id": "input_boolean.flag"}}]})
    await hass.async_block_till_done()
    assert hass.data["script"].get_entity("script.s_one").raw_config["alias"] == "S one"
    assert (await gw.config_stored("script", "s_one"))["alias"] == "S one"
    await gw.config_delete("script", "s_one")
    await hass.async_block_till_done()
    assert hass.states.get("script.s_one") is None
    await gw.config_save("scene", "sc1", {"name": "Evening", "entities": {"input_boolean.flag": "on"}})
    await hass.async_block_till_done()
    assert hass.states.get("scene.evening") is not None
    assert (await gw.config_stored("scene", "sc1"))["name"] == "Evening"
    await gw.config_delete("scene", "sc1")
    await hass.async_block_till_done()
    assert hass.states.get("scene.evening") is None


async def test_a_ui_helper_made_changed_and_deleted_through_its_own_collection(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    assert gw.helper_list("input_number") == []
    made = await gw.helper_create("input_number", {"name": "Wait minutes", "min": 0, "max": 60, "step": 1, "mode": "slider"})
    await hass.async_block_till_done()
    assert hass.states.get("input_number.wait_minutes") is not None
    assert [h["id"] for h in gw.helper_list("input_number")] == [made["id"]]
    # its settings whole, as Home Assistant's form sends them (the id aside)
    await gw.helper_update("input_number", made["id"], {**made, "max": 120})
    await hass.async_block_till_done()
    assert hass.states.get("input_number.wait_minutes").attributes["max"] == 120
    # what the form would refuse is refused, and the helper is as it was
    assert await _refused(gw.helper_update("input_number", made["id"], {**made, "min": 500})) == "invalid"
    assert gw.helper_list("input_number")[0]["max"] == 120
    assert await _refused(gw.helper_update("input_number", "never_was", dict(made))) == "not_found"
    await gw.helper_delete("input_number", made["id"])
    await hass.async_block_till_done()
    assert hass.states.get("input_number.wait_minutes") is None
    assert await _refused(gw.helper_delete("input_number", made["id"])) == "not_found"
    # a domain with no such helpers, and one Home Assistant hasn't set up
    assert await _refused(gw.helper_create("light", {"name": "x"})) == "invalid"
    assert await _refused(gw.helper_create("timer", {"name": "x"})) == "route_gone"


async def test_organize_only_allows_labels_and_switching_automations_and_nothing_else(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path, mode="organise")
    before = (tmp_path / "automations.yaml").read_text()
    assert await _refused(gw.config_save("automation", "a1", {**_auto(hass).raw_config, "description": "no"})) == "not_allowed"
    assert await _refused(gw.config_delete("automation", "a1")) == "not_allowed"
    assert await _refused(gw.helper_create("input_number", {"name": "N", "min": 0, "max": 1})) == "not_allowed"
    assert await _refused(gw.action("input_boolean", "turn_on", {"entity_id": "input_boolean.flag"})) == "not_allowed"
    assert (tmp_path / "automations.yaml").read_text() == before and gw.helper_list("input_number") == []
    assert hass.states.get("input_boolean.flag").state == "off"
    # reading is allowed in any mode
    assert (await gw.config_stored("automation", "a1"))["alias"] == "A one"
    # pausing, and labels
    await gw.action("automation", "turn_off", {"entity_id": "automation.a_one"})
    assert hass.states.get("automation.a_one").state == "off"
    await gw.action("automation", "turn_on", {"entity_id": "automation.a_one"})
    assert hass.states.get("automation.a_one").state == "on"
    lr.async_get(hass).async_create("Garage")
    lr.async_get(hass).async_create("Other")
    assert await gw.relabel("entity", "automation.a_one", add={"garage"}) == {"garage"}
    assert er.async_get(hass).async_get("automation.a_one").labels == {"garage"}
    assert await gw.relabel("entity", "automation.a_one", add={"other"}, remove={"garage"}) == {"other"}
    # added to what it has, never in its place
    assert await gw.relabel("entity", "automation.a_one", add={"garage"}) == {"garage", "other"}
    assert await gw.relabel("entity", "automation.a_one", remove={"garage"}) == {"other"}
    assert await _refused(gw.relabel("entity", "automation.never_was", add={"garage"})) == "not_found"
    # a label Home Assistant doesn't have is its own refusal, and the entity keeps what it had
    assert await _refused(gw.relabel("entity", "automation.a_one", add={"never_made"})) == "failed"
    assert er.async_get(hass).async_get("automation.a_one").labels == {"other"}


async def test_a_device_gets_and_loses_a_label(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path, mode="organise")
    entry = MockConfigEntry(domain="demo")
    entry.add_to_hass(hass)
    dev = dr.async_get(hass).async_get_or_create(config_entry_id=entry.entry_id, identifiers={("demo", "opener")})
    lr.async_get(hass).async_create("Garage")
    assert await gw.relabel("device", dev.id, add={"garage"}) == {"garage"}
    assert dr.async_get(hass).async_get(dev.id).labels == {"garage"}
    assert await gw.relabel("device", dev.id, remove={"garage"}) == set()
    assert await _refused(gw.relabel("area", "kitchen", add={"garage"})) == "invalid"


async def test_nothing_is_changed_once_deleted_or_before_home_assistant_has_started(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, board = await _home(hass, tmp_path)
    board.removed = True
    assert await _refused(gw.action("automation", "turn_off", {"entity_id": "automation.a_one"})) == "not_set_up"
    assert await _refused(gw.config_save("automation", "a1", dict(_auto(hass).raw_config))) == "not_set_up"
    board.removed = False
    hass.set_state(CoreState.starting)
    assert await _refused(gw.action("automation", "turn_off", {"entity_id": "automation.a_one"})) == "not_started"
    hass.set_state(CoreState.running)
    assert hass.states.get("automation.a_one").state == "on"
    assert [e["error"] for e in gw.log] == ["not_set_up", "not_set_up", "not_started"]


async def test_a_route_home_assistant_no_longer_has_is_refused_not_guessed(hass: HomeAssistant, tmp_path: Path) -> None:
    """Without Home Assistant's config pages there is no config view: the gateway says so and writes nothing."""
    gw, _ = await _home(hass, tmp_path, parts=())
    before = (tmp_path / "automations.yaml").read_text()
    assert await _refused(gw.config_save("automation", "a1", {**_auto(hass).raw_config, "description": "no"})) == "route_gone"
    assert await _refused(gw.config_stored("automation", "a1")) == "route_gone"
    assert (tmp_path / "automations.yaml").read_text() == before


async def test_one_piece_of_work_at_a_time_on_a_function(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    assert gw.lock("garage") is gw.lock("garage") and gw.lock("garage") is not gw.lock("porch")


async def test_the_integration_makes_its_gateway_when_it_starts(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board", title="Functions Board", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    board = hass.data[DATA_KEY]
    assert isinstance(board.gateway, Gateway) and board.gateway.can("organise") and not board.gateway.can("full")
