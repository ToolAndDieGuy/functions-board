"""The Python write gateway (0.38.0, gateway.py), on Home Assistant's own code: the two routes it leans on (the
config view, the helpers' collections), what each mode allows, and what is refused.

These are the routes' contract tests: when a Home Assistant release moves what the gateway reaches for, they fail
here before a home finds out. Run from the repo root: sh tests/run.sh --only backend
"""

from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace

import pytest

from homeassistant import config as conf_util
from homeassistant.components import automation
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component

from pytest_homeassistant.common import MockConfigEntry

from custom_components.functions_board.gateway import Gateway, Refused
from fb_home import files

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


async def _home(hass: HomeAssistant, tmp_path: Path, parts: tuple[str, ...] = ("config",)) -> tuple[Gateway, SimpleNamespace]:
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
    board = SimpleNamespace(closed=None)
    gw = Gateway(hass, lambda: board)
    gw.keeper = _Keeper()
    return gw, board


class _Keeper:
    """What a delete keeps, noted: add(record) → its id, drop(id)."""

    def __init__(self) -> None:
        self.kept: dict[str, dict] = {}
        self.full = False

    async def add(self, record: dict) -> str:
        if self.full:
            raise Refused("kept_full", "no room")
        self.kept[f"k{len(self.kept) + 1}"] = record
        return f"k{len(self.kept)}"

    async def drop(self, kid: str) -> bool:
        return self.kept.pop(kid, None) is not None


def _rec(key: str) -> dict:
    return {"kind": key.split(":", 1)[0], "key": key, "item": {}}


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
    assert await gw.config_delete("automation", "a2", _rec("automation:automation.a_two")) == "k1"
    await hass.async_block_till_done()
    assert hass.states.get("automation.a_two") is None and "A two" not in (tmp_path / "automations.yaml").read_text()
    assert [e["kind"] for e in gw.log if e["ok"]] == ["automation.save", "automation.save", "automation.delete"]


async def test_many_configs_are_one_read_of_the_file(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A snapshot asks for every config of a domain: Home Assistant's view reads its file once for them all, and each
    is what the view answers when asked for it alone. Without the view's own parts, each is asked for the usual way."""
    gw, _ = await _home(hass, tmp_path)
    await gw.config_save("script", "s_one", {"alias": "S one", "sequence": []})
    await hass.async_block_till_done()
    assert all(gw._view_behind(dom) is not None for dom in ("automation", "script", "scene"))
    reads: list[str] = []
    read = files._read

    def counted(path):
        reads.append("read")
        return read(path)

    monkeypatch.setattr(files, "_read", counted)
    many = await gw.config_stored_many("automation", ["a1", "nope"])
    assert reads == ["read"]
    assert many == {"a1": await gw.config_stored("automation", "a1"), "nope": None} and many["a1"]["alias"] == "A one"
    assert await gw.config_stored_many("script", ["s_one", "gone"]) == {"s_one": await gw.config_stored("script", "s_one"), "gone": None}
    assert await gw.config_stored_many("automation", []) == {}
    assert await _refused(gw.config_stored_many("light", ["x"])) == "invalid"
    # a view that isn't found with its parts (a Home Assistant that changed it): the same answer, each asked for alone
    monkeypatch.setattr(gw, "_view_behind", lambda dom: None)
    del reads[:]
    assert await gw.config_stored_many("automation", ["a1", "nope"]) == many and len(reads) == 2

    # a file that can't be read is refused, never "nothing there"
    def broken(path):
        raise HomeAssistantError("the file is not YAML")

    monkeypatch.undo()
    monkeypatch.setattr(files, "_read", broken)
    assert await _refused(gw.config_stored_many("automation", ["a1"])) == "failed"


async def test_the_file_is_read_in_one_go_whoever_reads_it(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """0.39.0b16: Home Assistant 2027.1 has its views read and write by a config editor they are given. Whichever it is, what reads the whole file and the lock it does
    so under are found, and many configs are one read. (Whole homes were read one file a config there, without a word.)"""
    gw, _ = await _home(hass, tmp_path)
    reads: list[bool] = []

    class Editor:
        def __init__(self) -> None:
            self._lock = asyncio.Lock()

        async def _async_read(self) -> list[dict]:
            reads.append(self._lock.locked())
            return [{"id": "a1", "alias": "By the editor"}]

        def _get_value(self, data: list[dict], key: str) -> dict | None:
            return next((x for x in data if x["id"] == key), None)

    class View:
        def __init__(self) -> None:
            self.editor = Editor()

        async def get(self, request: object, config_key: str) -> None:
            raise AssertionError("asked one by one")

    def handler(view: View):
        async def handle(request: object) -> None:
            await view.get(request, "")

        return handle

    monkeypatch.setattr(gw, "_view", lambda dom, method, made=handler(View()): made)
    assert await gw.config_stored_many("automation", ["a1", "nope"]) == {"a1": {"id": "a1", "alias": "By the editor"}, "nope": None} and reads == [True]


async def test_a_config_home_assistant_refuses_is_refused_and_nothing_is_written(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    before = (tmp_path / "automations.yaml").read_text()
    bad = {"alias": "bad", "triggers": [{"trigger": "no_such_trigger"}], "actions": []}
    assert await _refused(gw.config_save("automation", "a1", bad)) == "invalid"
    assert (tmp_path / "automations.yaml").read_text() == before
    assert await _refused(gw.config_delete("automation", "never_was", _rec("automation:x"))) == "not_found"
    assert await _refused(gw.config_save("light", "x", {})) == "invalid"
    assert gw.log[0]["ok"] is False and gw.log[0]["error"] == "invalid"


async def test_a_script_and_a_scene_the_same_way(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    await gw.config_save("script", "s_one", {"alias": "S one", "sequence": [{"action": "input_boolean.turn_off", "target": {"entity_id": "input_boolean.flag"}}]})
    await hass.async_block_till_done()
    assert hass.data["script"].get_entity("script.s_one").raw_config["alias"] == "S one"
    assert (await gw.config_stored("script", "s_one"))["alias"] == "S one"
    await gw.config_delete("script", "s_one", _rec("script:script.s_one"))
    await hass.async_block_till_done()
    assert hass.states.get("script.s_one") is None
    await gw.config_save("scene", "sc1", {"name": "Evening", "entities": {"input_boolean.flag": "on"}})
    await hass.async_block_till_done()
    assert hass.states.get("scene.evening") is not None
    assert (await gw.config_stored("scene", "sc1"))["name"] == "Evening"
    await gw.config_delete("scene", "sc1", _rec("scene:scene.x"))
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
    await gw.helper_delete("input_number", made["id"], _rec("helper:input_number:x"))
    await hass.async_block_till_done()
    assert hass.states.get("input_number.wait_minutes") is None
    assert await _refused(gw.helper_delete("input_number", made["id"], _rec("helper:input_number:x"))) == "not_found"
    # a domain with no such helpers, and one Home Assistant hasn't set up
    assert await _refused(gw.helper_create("light", {"name": "x"})) == "invalid"
    assert await _refused(gw.helper_create("timer", {"name": "x"})) == "route_gone"


async def test_switching_automations_and_labels(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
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


async def test_a_label_home_assistant_does_not_have_is_refused_by_the_gateway_itself(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """(rc24) Home Assistant before 2026.12 took any text as a label: its registries' own check is taken away here,
    as on that release, and the gateway still refuses one that doesn't exist."""
    gw, _ = await _home(hass, tmp_path)
    monkeypatch.setattr(er, "_validate_area_and_labels", lambda *a, **k: None, raising=False)
    lr.async_get(hass).async_create("Garage")
    assert await gw.relabel("entity", "automation.a_one", add={"garage"}) == {"garage"}
    assert await _refused(gw.relabel("entity", "automation.a_one", add={"never_made"})) == "failed"
    assert await _refused(gw.entity_update("automation.a_one", {"labels": ["garage", "never_made"]})) == "failed"
    assert er.async_get(hass).async_get("automation.a_one").labels == {"garage"}
    # one it has already, whose label is gone since, isn't in the way of a change to the rest
    lr.async_get(hass).async_create("Other")
    assert await gw.relabel("entity", "automation.a_one", add={"other"}) == {"garage", "other"}


async def test_a_device_gets_and_loses_a_label(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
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
    board.closed = "Functions Board isn't set up"
    assert await _refused(gw.action("automation", "turn_off", {"entity_id": "automation.a_one"})) == "not_set_up"
    assert await _refused(gw.config_save("automation", "a1", dict(_auto(hass).raw_config))) == "not_set_up"
    board.closed = None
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


async def test_one_piece_of_the_engines_work_at_a_time(hass: HomeAssistant, tmp_path: Path) -> None:
    """(rc4) One lock for the whole home, whichever function: two functions can share a piece, and an automation can
    ask for a switch while a person puts a snapshot back."""
    gw, _ = await _home(hass, tmp_path)
    assert gw.lock("garage") is gw.lock("garage") and gw.lock("garage") is gw.lock("porch") and gw.lock() is gw.lock("porch")


async def test_the_integration_makes_its_gateway_when_it_starts(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board", title="Functions Board", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    board = hass.data[DATA_KEY]
    assert isinstance(board.gateway, Gateway) and board.gateway._board() is board


async def test_what_is_deleted_is_kept_first(hass: HomeAssistant, tmp_path: Path) -> None:
    """A delete is handed what it deletes, whole, and writes that down first: with no copy, or no room for one,
    nothing is deleted; and a copy whose delete then isn't made is let go again."""
    gw, _ = await _home(hass, tmp_path)
    assert await _refused(gw.config_delete("automation", "a1", None)) == "not_kept"
    assert _auto(hass) is not None and gw.keeper.kept == {}
    gw.keeper.full = True
    assert await _refused(gw.config_delete("automation", "a1", _rec("automation:automation.a_one"))) == "kept_full"
    assert _auto(hass) is not None
    gw.keeper.full = False
    assert await _refused(gw.config_delete("automation", "never_was", _rec("automation:x"))) == "not_found"
    assert gw.keeper.kept == {}  # (the copy of what wasn't deleted is let go)
    kid = await gw.config_delete("automation", "a1", {"kind": "automation", "key": "automation:automation.a_one", "item": {"id": "a1"}})
    await hass.async_block_till_done()
    assert _auto(hass) is None and gw.keeper.kept[kid]["item"] == {"id": "a1"}
    made = await gw.helper_create("input_number", {"name": "Gone soon", "min": 0, "max": 5})
    gw.keeper = None
    assert await _refused(gw.helper_delete("input_number", made["id"], _rec("helper:input_number:x"))) == "not_kept"
    assert any(i["id"] == made["id"] for i in gw.helper_list("input_number"))


async def test_a_batch_is_covered_once_and_a_change_alone_each_time(hass: HomeAssistant, tmp_path: Path) -> None:
    """`before` runs before a change is made: once for a batch, else for each; what it raises refuses the change.
    An action alone isn't covered: a snapshot holds nothing of which automations are on, or of a helper's value."""
    gw, board = await _home(hass, tmp_path)
    seen: list[str] = []

    async def before(cause: str) -> None:
        seen.append(cause)

    gw.before = before
    await gw.action("automation", "turn_off", {"entity_id": "automation.a_one"})
    await gw.action("automation", "turn_on", {"entity_id": "automation.a_one"})
    assert seen == []
    await gw.relabel("entity", "automation.a_one", add=set())
    await gw.entity_update("automation.a_one", {"icon": "mdi:star"})
    assert seen == ["entity.labels", "entity.update"]
    async with gw.batch("version.restore"):
        await gw.action("automation", "turn_off", {"entity_id": "automation.a_one"})
        await gw.relabel("entity", "automation.a_one", add=set())
    assert seen[2:] == ["version.restore"]

    async def none(cause: str) -> None:
        raise RuntimeError("the disk is full")

    gw.before = none
    assert await _refused(gw.entity_update("automation.a_one", {"icon": "mdi:moon"})) == "no_snapshot"
    assert er.async_get(hass).async_get("automation.a_one").icon == "mdi:star"
    with pytest.raises(Refused) as err:
        async with gw.batch("x"):
            raise AssertionError("never entered")
    assert err.value.code == "no_snapshot"
    # the integration turned off: refused before the snapshot is asked for, and also when that happens while it is taken
    gw.before = before
    board.closed = "turned off"
    with pytest.raises(Refused) as err:
        async with gw.batch("x"):
            raise AssertionError("never entered")
    assert err.value.code == "not_set_up" and seen[-1] == "version.restore"
    board.closed = None

    async def meanwhile(cause: str) -> None:
        board.closed = "turned off"

    gw.before = meanwhile
    assert await _refused(gw.entity_update("automation.a_one", {"icon": "mdi:sun"})) == "not_set_up"
    assert er.async_get(hass).async_get("automation.a_one").icon == "mdi:star"


async def test_registry_settings_labels_and_values(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, board = await _home(hass, tmp_path)
    reg = er.async_get(hass)
    lid = await gw.label_create({"name": "Garage", "icon": "mdi:garage"})
    assert lr.async_get(hass).async_get_label(lid).name == "Garage"
    assert await _refused(gw.label_create({"name": "Garage"})) == "invalid"  # (a name Home Assistant has already)
    await gw.label_update(lid, {"name": "Garage door"})
    assert lr.async_get(hass).async_get_label(lid).name == "Garage door"
    cid = await gw.category_create("automation", {"name": "Doors"})
    assert await gw.entity_update("automation.a_one", {"name": "First", "icon": "mdi:one", "labels": [lid], "categories": {"automation": cid}, "aliases": ["the first"]}) == "automation.a_one"
    e = reg.async_get("automation.a_one")
    assert (e.name, e.icon, e.labels, e.categories, [a for a in e.aliases if isinstance(a, str)]) == ("First", "mdi:one", {lid}, {"automation": cid}, ["the first"])
    # a scope named with None is taken off; the entity id as asked, and refused when it is another's
    await gw.entity_update("automation.a_one", {"categories": {"automation": None}})
    assert reg.async_get("automation.a_one").categories == {}
    assert await gw.entity_update("automation.a_one", {"new_entity_id": "automation.renamed"}) == "automation.renamed"
    assert await _refused(gw.entity_update("automation.renamed", {"new_entity_id": "input_boolean.flag"})) == "invalid"
    assert await _refused(gw.entity_update("automation.renamed", {"unique_id": "x"})) == "invalid"
    assert await _refused(gw.entity_update("automation.nope", {"name": "x"})) == "not_found"
    # a value through the helper's own action
    made = await gw.helper_create("input_number", {"name": "Level", "min": 0, "max": 10})
    await hass.async_block_till_done()
    await gw.set_value("input_number.level", 4)
    await gw.set_value("input_boolean.flag", "on")
    assert hass.states.get("input_number.level").state == "4.0" and hass.states.get("input_boolean.flag").state == "on" and made["id"] == "level"
    assert await _refused(gw.set_value("light.x", 1)) == "invalid"
    await gw.entity_update("automation.renamed", {"labels": []})
    kid = await gw.label_delete(lid, {"kind": "label", "key": f"label:{lid}", "item": {"name": "Garage door"}})
    assert lr.async_get(hass).async_get_label(lid) is None and gw.keeper.kept[kid]["key"] == f"label:{lid}"
    await gw.category_delete("automation", cid, _rec(f"category:automation:{cid}"))
    assert await _refused(gw.category_delete("automation", cid, _rec("category:automation:x"))) == "not_found"


async def test_what_a_change_made_is_found_once_it_is_there(hass: HomeAssistant, tmp_path: Path) -> None:
    gw, _ = await _home(hass, tmp_path)
    await gw.helper_create("input_number", {"name": "Late", "min": 0, "max": 5})
    found = await gw.find(lambda e: e.domain == "input_number" and e.unique_id == "late", 2)
    assert found is not None and found.entity_id == "input_number.late"
    assert await gw.find(lambda e: e.unique_id == "never", 0.1) is None
