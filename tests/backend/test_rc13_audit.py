"""(0.38.0rc13) A second outside audit of the integration: each fault it found that is one, held to what is right."""

from __future__ import annotations

import asyncio
import json
import re
import time
from pathlib import Path

import pytest
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed, mock_restore_cache_with_extra_data

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState, HomeAssistant, State
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er, label_registry as lr
from homeassistant.helpers.template import TemplateEnvironment
from homeassistant.setup import async_setup_component

from custom_components.functions_board import DATA_KEY, tplparse
from custom_components.functions_board.diagnostics import Anonymiser, async_build
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.missing import missing_by_function
from custom_components.functions_board.nodered import clean_groups
from custom_components.functions_board.prints import as_saved
from custom_components.functions_board.storage import WriteFailed
from custom_components.functions_board.version_rules import layout_key
from custom_components.functions_board.uses import build_uses, read_uses

from fb_home import make_home
from test_blueprints import heard, settle, with_blueprint
from test_entities import _call, _home, _look, _someone
from test_remove import _ask, _keep_some, _ours, _setup
from test_switching import _add_auto

A, B = "automation.porch_on", "automation.porch_off"


# ---------- what the integration keeps


async def test_added_back_after_deleting_it_keeps_what_is_saved(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    """A01: deleted with its data and added back before a restart, what is saved on the board reaches the disk."""
    entry = await _setup(hass, {"on_delete": "delete"})
    board = hass.data[DATA_KEY]
    board.gateway.log.append({"what": "before"})
    ws = await hass_ws_client(hass)
    await _keep_some(hass, ws, freezer)
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _ours(hass_storage) == []
    await _setup(hass)
    assert not any(x.get("what") == "before" for x in board.gateway.log)
    ws = await hass_ws_client(hass)
    assert (await _ask(ws, {"type": "functions_board/set_functions", "functions": ["porch"]}))["success"]
    freezer.tick(60)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert hass_storage["functions_board"]["data"]["functions"] == ["porch"]


async def test_board_data_of_the_wrong_shape(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """A08: a list that isn't one, or no layouts, is refused; and a store that has it already breaks no snapshot."""
    home = await make_home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    was = home.board.data
    for data in ({"functions": None}, {"functions": "porch"}, {"functions": [], "layouts": None}):
        r = await _ask(ws, {"type": "functions_board/set", "data": data})
        assert not r["success"] and r["error"]["code"] == "invalid_format", data
    assert home.board.data == was
    home.board.data = {"functions": None, "layouts": None}
    items, missed = await home.reader.home()
    assert items and not missed


async def test_every_functions_checks_replaced_at_once(hass: HomeAssistant, tmp_path: Path) -> None:
    """M06: two big lists trading places are never too much together for a moment; too much in all changes nothing."""
    home = await make_home(hass, tmp_path)
    checks = home.board.checks

    def some(n: int) -> list[dict]:
        return [{"id": f"c{i}", "name": "x" * 20, "steps": [{"t": "wait", "s": 1}], "expect": [{"id": "light.a", "state": "on"}], "start": {}} for i in range(n)]

    await home.board.putback._set_checks({"b": some(2)})  # noqa: SLF001
    assert len(checks.get("b")) == 2 and checks.rev("b") == 1
    await home.board.putback._set_checks({"a": some(3)})  # noqa: SLF001
    assert checks.get("b") == [] and len(checks.get("a")) == 3 and (checks.rev("a"), checks.rev("b")) == (1, 2)
    await home.board.putback._set_checks({"a": some(3)})  # noqa: SLF001
    assert checks.rev("a") == 1, "the same again is no save"
    with pytest.raises(Refused):
        await home.board.putback._set_checks({"a": some(1), "b": "no list"})  # noqa: SLF001
    assert len(checks.get("a")) == 3


async def test_a_failed_write_is_not_the_next_ones(hass: HomeAssistant, tmp_path: Path, monkeypatch) -> None:
    """A07: a delayed write in hand that fails says nothing of the write that waited for it."""
    home = await make_home(hass, tmp_path)
    store = home.kept.store
    inside, go, n = asyncio.Event(), asyncio.Event(), []

    async def disk(*_a, **_k):
        n.append(1)
        if len(n) == 1:
            inside.set()
            await go.wait()
            raise OSError("no room")

    with monkeypatch.context() as m:
        m.setattr(type(store.store).__mro__[1], "_async_write_data", disk)
        first = hass.async_create_task(store.store.async_save({"items": []}))
        await inside.wait()
        second = hass.async_create_task(store.save_now({"items": []}))
        await asyncio.sleep(0)
        go.set()
        await asyncio.gather(first, return_exceptions=True)
        await second
        assert len(n) == 2
        m.setattr(type(store.store).__mro__[1], "_async_write_data", _no_room)
        with pytest.raises(WriteFailed):
            await store.save_now({"items": []})


async def _no_room(*_a, **_k):
    raise OSError("no room")


async def test_made_again_in_part_is_remembered(hass: HomeAssistant, tmp_path: Path, monkeypatch) -> None:
    """M07: the automation made again and its settings refused: asked again, it goes on with that same one."""
    home = await _home(hass, tmp_path)
    kid = (await home.switch.delete_item(A, cause="item"))["kept"]
    real = home.gw.entity_update

    async def refuse(*_a, **_k):
        raise Refused("failed", "not now")

    monkeypatch.setattr(home.gw, "entity_update", refuse)
    out = await home.switch.restore_kept(kid)
    assert not out["ok"]
    assert home.switch.copies()[0]["part"] and home.reader.note(A)["of"] == kid, "what was made says which copy it is from"
    monkeypatch.setattr(home.gw, "entity_update", real)
    out = await home.switch.restore_kept(kid)
    assert out["ok"], out
    assert [e.entity_id for e in home.reg.entities.values() if e.unique_id == "a1"] == [A]
    assert home.label in home.reg.async_get(A).labels


def test_two_layouts_the_same_to_a_version() -> None:
    """The rule the board's Compare is held to as well (tests/shared/layout.json)."""
    cases = json.loads((Path(__file__).parents[1] / "shared" / "layout.json").read_text(encoding="utf-8"))["cases"]
    off = [c["name"] for c in cases if (layout_key(c["was"]) == layout_key(c["now"])) is not c["same"]]
    assert len(cases) > 5 and not off, off


# ---------- who uses what


def test_who_uses_it_however_it_is_written() -> None:
    reg = {"entities": [{"entity_id": x, "id": i * 32, "area_id": None, "device_id": None, "labels": []} for x, i in (("input_boolean.guest", "a"), ("sensor.power", "b"), ("light.porch", "c"), ("scene.x", "d"))], "devices": [], "areas": []}
    known = [e["entity_id"] for e in reg["entities"]]

    def uses(cfg):
        return build_uses({"logic": [{"id": "automation.x", "cfg": cfg}], "holders": [], "sources": {}, "nodered": [], "reg": reg, "known": known})

    for cfg in (
        {"triggers": [{"trigger": "template", "value_template": "{{ states.input_boolean.guest.state == 'on' }}"}]},
        {"triggers": [{"trigger": "state", "entity_id": f"{'b' * 32}, {'a' * 32}"}]},
    ):
        assert [u["who"] for u in uses(cfg).of("input_boolean.guest")] == ["automation.x"], cfg
    for step in ({"action": "light.turn_off", "target": {"entity_id": "all"}}, {"service_template": "light.turn_off", "entity_id": "light.porch"}, {"action": None, "service": "light.turn_on", "data": {"entity_id": "light.porch"}}):
        assert [c["who"] for c in uses({"actions": [step]}).changed_by("light.porch")] == ["automation.x"], step
    assert uses({"actions": [{"action": "light.turn_off", "target": {"entity_id": "all"}}]}).changed_by("input_boolean.guest") == []


async def test_what_is_switched_off_uses_what_it_names(hass: HomeAssistant, tmp_path: Path) -> None:
    """A04: an automation turned off in the registry, and a YAML template sensor with no id."""
    home = await make_home(hass, tmp_path)
    assert await async_setup_component(hass, "template", {"template": [{"sensor": [{"name": "Porch minutes", "state": "{{ states('input_number.minutes') }}"}]}]})
    await hass.async_block_till_done()
    home.reg.async_update_entity(B, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    idx = await read_uses(hass, None, home.gw.config_stored_many)
    who = {u["who"] for u in idx.of("input_number.minutes")}
    assert {B, "sensor.porch_minutes"} <= who and idx.complete, who
    assert not (await read_uses(hass, None)).complete, "not read is said"


# ---------- Home Assistant's own life


async def test_the_first_slow_look_when_home_assistant_starts(hass: HomeAssistant, tmp_path: Path, caplog) -> None:
    """A05: set up while Home Assistant starts, the slow look comes once it has."""
    home = await make_home(hass, tmp_path)
    hass.set_state(CoreState.starting)
    entry = MockConfigEntry(domain="functions_board", title="Functions Board", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    hub = home.board.hub
    if hub._slow:
        hub._slow()
        hub._slow = None
    hass.set_state(CoreState.running)
    hass.bus.async_fire(EVENT_HOMEASSISTANT_STARTED)
    await hass.async_block_till_done()
    assert hub._slow is not None
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert "Unable to remove unknown" not in caplog.text and "thread" not in caplog.text.lower()


async def test_what_last_happened_is_there_after_a_restart(hass: HomeAssistant, tmp_path: Path) -> None:
    """The Changes event reads back when it last happened (Home Assistant does it itself; the audit thought not)."""
    at = "2026-12-01T10:00:00+00:00"
    mock_restore_cache_with_extra_data(hass, [(State("event.porch_changes", at, {"event_type": "switch_failed", "why": "x"}), {"last_event_type": "switch_failed", "last_event_attributes": {"why": "x"}}), (State("button.porch_go_back", at), {})])
    await _home(hass, tmp_path)
    st = hass.states.get("event.porch_changes")
    assert st.state.startswith("2026-12-01T10:00:00") and st.attributes["event_type"] == "switch_failed"


async def test_nothing_is_said_after_it_is_unloaded(hass: HomeAssistant, tmp_path: Path, monkeypatch) -> None:
    """M09: a slow look on its way as the integration is unloaded ends there."""
    h = await _home(hass, tmp_path)
    await _look(h)
    hub, go, inside = h.hub, asyncio.Event(), asyncio.Event()
    real = h.switch.state

    async def slow(*a, **k):
        inside.set()
        await go.wait()
        return await real(*a, **k)

    monkeypatch.setattr(h.switch, "state", slow)
    refreshed = []
    task = hass.async_create_task(hub.async_look())
    await inside.wait()
    hub.stop()
    monkeypatch.setattr(hub, "refresh", lambda: refreshed.append(1))
    go.set()
    await task
    assert not refreshed and hub._slow is None
    hub.slow_soon()
    assert hub._slow is None


# ---------- the actions and commands


async def test_a_label_deleted_is_no_function(hass: HomeAssistant, tmp_path: Path) -> None:
    """A10: its label deleted in Home Assistant, a function still on the board's list is refused by every action."""
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    lr.async_get(hass).async_delete(h.label)
    for svc, data in (("save_version", {"name": "x"}), ("make_version_active", {"version": v["id"]}), ("pause", {})):
        with pytest.raises(HomeAssistantError, match="No function has the label"):
            await _call(hass, "functions_board", svc, {"function": h.label, **data})
    assert [x["name"] for x in h.versions.list(h.label)] == ["Winter"]


async def test_who_may_is_asked_before_anything_is_named(hass: HomeAssistant, tmp_path: Path) -> None:
    """M14: someone who may not is told only that, whatever they ask for."""
    h = await _home(hass, tmp_path)
    ctx = Context(user_id=(await _someone(hass)).id)
    said = set()
    for fn in (h.label, "Nothing by this name"):
        for svc, data in (("save_version", {"name": "x"}), ("make_version_active", {"version": "no such"})):
            with pytest.raises(HomeAssistantError) as e:
                await _call(hass, "functions_board", svc, {"function": fn, **data}, ctx)
            said.add(str(e.value))
    assert len(said) == 1, said


async def test_a_parked_piece_put_back_meanwhile_is_not_deleted(hass: HomeAssistant, tmp_path: Path) -> None:
    """A09: Delete on a parked piece waits for the engine's turn, and looks again then."""
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Two")
    eid = await _add_auto(h)
    out = await h.switch.apply(h.label, v["id"], attended=False, by="t")
    assert out["ok"]
    assert [p["entity_id"] for p in await h.switch.parked(h.label)] == [eid]
    async with h.gw.lock():
        task = hass.async_create_task(h.switch.delete_parked(h.label, eid))
        await asyncio.sleep(0)
        h.reg.async_update_entity(eid, labels={h.label})
    with pytest.raises(Refused, match="isn't parked"):
        await task
    assert h.reg.async_get(eid) is not None and hass.states.get(eid) is not None


def test_landed_whichever_way_it_is_written() -> None:
    """M05: written the old way, Home Assistant runs it with the names of now."""
    want = {"alias": "X", "trigger": [{"trigger": "event", "event_type": "a"}], "action": [{"delay": 1}], "mode": "single"}
    now = {"id": "a", "alias": "X", "triggers": [{"trigger": "event", "event_type": "a"}], "actions": [{"delay": 1}]}
    assert as_saved(now, want, "automation")
    assert not as_saved({**now, "actions": [{"delay": 2}]}, want, "automation")
    assert not as_saved({**now, "alias": "Y"}, want, "automation")


async def test_answers_not_errors(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """M08: a template with a number too long to read, one too deep, a wrong escape; a snapshot while starting."""
    env = TemplateEnvironment(hass)
    long = tplparse.parse(env, "{{ " + "9" * 5000 + " }}")
    assert not long["ok"] and long["error"]["message"]
    deep = tplparse.parse(env, "{{ " + " + ".join(["a"] * 3000) + " }}")
    assert deep["ok"] in (True, False)
    esc = tplparse.parse(env, '{{ 1 }} {{ "\\u12" }}')
    assert not esc["ok"] and esc["error"]["at"] == 11
    assert clean_groups([{"id": "a", "name": "b", "size": 10**400}]) is None
    await _home(hass, tmp_path)
    ws = await hass_ws_client(hass)
    hass.set_state(CoreState.starting)
    r = await _ask(ws, {"type": "functions_board/snapshot_take", "reason": "named", "name": "x"})
    hass.set_state(CoreState.running)
    assert not r["success"] and r["error"]["code"] in ("unreadable", "not_started"), r


async def test_missing_only_commas(hass: HomeAssistant, tmp_path: Path) -> None:
    h = await make_home(hass, tmp_path)
    await _add_auto(h, "a9", {"id": "a9", "alias": "Odd", "triggers": [], "conditions": [], "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.gone"}}]})
    assert any(w == "light.gone" for _x, _k, w in missing_by_function(hass, [h.label])[h.label])


async def test_the_versions_settings_go_with_the_function(hass: HomeAssistant, tmp_path: Path) -> None:
    h = await make_home(hass, tmp_path)
    assert await h.versions.set_fn(h.label, extra="leave")
    assert h.versions.fn_of(h.label)["extra"] == "leave"
    await h.versions.remove(h.label)
    assert h.label not in h.versions.fn


# ---------- the template watch


async def test_a_computer_asleep_listened_to_nothing(hass: HomeAssistant, freezer) -> None:
    """M12: a beat that comes hours late is a gap; what was dismissed of one that is gone goes too."""
    from test_tplwatch import _home as tpl_home  # noqa: PLC0415

    await tpl_home(hass)
    w = hass.data[DATA_KEY].tplwatch
    freezer.tick(9 * 3600)
    w._beat_on()
    assert w.data["gaps"] and w.data["gaps"][-1][1] - w.data["gaps"][-1][0] >= 9 * 3600 - 60
    aside = hass.data[DATA_KEY].aside
    aside.put("sensor|binary_sensor.no_id", "week", "a:b")
    assert "binary_sensor.no_id" in w.data["sensors"]
    hass.states.async_remove("binary_sensor.no_id")
    w._scan()
    assert "sensor|binary_sensor.no_id" not in aside.items


# ---------- the diagnostics file


async def test_what_the_diagnostics_file_leaves_out(hass: HomeAssistant, tmp_path: Path) -> None:
    """A11: the name a version was saved before, what a text helper holds (a PIN is only digits), a check's states."""
    h = await make_home(hass, tmp_path)
    await h.gw.helper_create("input_text", {"name": "Gate", "initial": "8642"})
    await hass.async_block_till_done()
    await h.gw.set_value("input_text.gate", "97531")
    h.reg.async_update_entity("input_text.gate", labels={h.label})
    v = await h.switch.save(h.label, "Marigold")
    await _add_auto(h)
    await h.switch.apply(h.label, v["id"], attended=False, by="t")
    assert any(x.get("before") == "Marigold" for x in h.versions.list(h.label))
    h.board.checks.by_label = {h.label: [{"id": "c1", "name": "n", "steps": [], "start": {"input_text.gate": {"state": "97531"}, "person.a": {"state": "Greenhouse"}, "light.porch": {"state": "on"}, "sensor.t": {"state": "21.5"}}, "expect": [{"id": "input_text.gate", "state": "97531"}]}]}
    text = str(await async_build(hass, anonymise=True))
    for word in ("Marigold", "97531", "8642", "Greenhouse"):
        # (0.39.1: a number as one of its own: the digits of the file's own times can be any)
        assert not re.search(rf"(?<!\d)(?<!\d\.){word}(?!\d)", text), word
    assert "21.5" in text and "'state': 'on'" in text
    assert "97531" in str(await async_build(hass, anonymise=False)), "asked as it is, it is as it is"


async def test_a_text_helpers_words_are_never_in_a_version_that_is_sent(hass: HomeAssistant, tmp_path: Path) -> None:
    """... nor in a version added to the file: its value and what it starts with, digits too; a number's own stay."""
    a = Anonymiser(hass, [], set())
    out = a.anonymise({"items": {"input_text.gate": {"dom": "input_text", "id": "gate", "cfg": {"initial": "8642", "max": 9}, "value": "97531"}, "input_number.n": {"dom": "input_number", "id": "n", "cfg": {"max": 7}, "value": "5"}}})
    text = str(out)
    assert "97531" not in text and "8642" not in text and "'value': '5'" in text and "'max': 9" in text, text


# ---------- Tell me


async def test_tell_me_with_nothing_to_tell(hass: HomeAssistant, tmp_path: Path, caplog) -> None:
    """A12: the entity it watches deleted, or gone for a while, and Run pressed by hand: nothing said, no error."""
    await _home_and_tell(hass, tmp_path)
    told = heard(hass, "fb_told")
    caplog.clear()
    hass.states.async_set("event.watched", "unavailable")
    await settle(hass)
    hass.states.async_set("event.watched", "2026-12-01T10:00:00+00:00", {"event_type": "saved"})
    await settle(hass)
    hass.states.async_remove("event.watched")
    await settle(hass)
    await _call(hass, "automation", "trigger", {"entity_id": "automation.from_a_blueprint"})
    await settle(hass)
    assert not told
    assert "Error" not in caplog.text and "undefined" not in caplog.text.lower(), caplog.text


async def _home_and_tell(hass, tmp_path):
    h = await _home(hass, tmp_path)
    hass.states.async_set("event.watched", "2026-12-01T09:00:00+00:00", {"event_type": "saved"})
    await with_blueprint(h, "bp3", "tell_me.yaml", {"changes": ["event.watched"], "tell": [{"event": "fb_told", "event_data": {"title": "{{ title }}"}}]})
    return h
