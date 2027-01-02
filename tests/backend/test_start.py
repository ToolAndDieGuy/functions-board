"""What a scenario starts from (0.39.0b16, an outside review): everything Home Assistant says of how a thing is has a place in it, all the way there; and what
led up to it, which no state says, is looked up by the integration as the page takes it in (tests/shared/start.json, read by tests/start.test.js too).

FB_RECORD=1 writes that file anew from what the integration answers; then read the diff."""

from __future__ import annotations

from datetime import UTC, datetime
import importlib
import json
import os
from pathlib import Path
import pkgutil
from typing import Any

import pytest
from homeassistant import components, core
from homeassistant.components.select import SelectEntity
from homeassistant.core import Context, HomeAssistant, State
from homeassistant.helpers.json import json_bytes
from homeassistant.setup import async_setup_component

from custom_components.functions_board.bench import home_of, marks, unsure
from custom_components.functions_board.const import DOMAIN
from custom_components.functions_board.pastevents import unkept

from test_cut import DOOR, FLAG, GO, T0, TEMP, WAIT, Home, auto_enable_custom_integrations, expected_lingering_timers, says  # noqa: F401
from pytest_homeassistant.common import MockConfigEntry, setup_test_component_platform
from pytest_homeassistant.components.recorder.common import async_wait_recording_done

FILE = Path(__file__).parent.parent / "shared" / "start.json"
# what a state of Home Assistant's is → what it is in a scenario's start (start.js); of a context: whose; None: it is told by the others, or is no part of how a
# thing is (the numbers by which a run is found again, where in the recorder it is kept)
PLACE = {
    "attributes": "attributes", "context": "whose", "domain": None, "entity_id": None, "last_changed": "age", "last_reported": "seen", "last_updated": "still", "object_id": None, "state": "state",
    "state_info": "unkept",
}
# ... the same said in another way
ALSO = {"last_changed_timestamp", "last_reported_timestamp", "last_updated_timestamp", "name", "as_compressed_state", "as_compressed_state_json", "as_dict_json", "json_fragment"}
WHOSE = {"id": None, "user_id": "whose", "parent_id": "whose", "origin_event": None}


def test_all_that_a_state_is_has_its_place() -> None:
    """A newer Home Assistant whose states say something more says so here, before anybody finds that the sandbox has lost it."""
    st = State("light.a", "on", {}, context=Context(user_id="u"))
    has = {k for k in {*vars(type(st)), *getattr(st, "__dict__", {})} if not k.startswith("_") and not callable(getattr(st, k, None))}
    assert has - PLACE.keys() - ALSO == set()
    of = {k for k in {*getattr(Context, "__slots__", ()), *getattr(Context(), "__dict__", {})} if not k.startswith("_")}
    assert of - WHOSE.keys() == set()
    told = home_of._state(st, True)
    assert told.keys() >= {"state", "attributes", "last_changed", "last_updated", "last_reported", "context"} and told["context"].keys() == {"id", "user_id", "parent_id"}
    # ... and the page's form of it has a place for each
    page = (Path(home_of.__file__).parent.parent / "frontend" / "lib" / "sandbox" / "start.js").read_text(encoding="utf-8")
    parts = page.split("const PARTS = new Set([", 1)[1].split("]", 1)[0]
    assert {f"'{x}'" for x in (*PLACE.values(), *WHOSE.values()) if x} <= {x.strip() for x in parts.split(",")}
    # what may not be known of it, by the names the bench has for that
    assert {unsure.CHANGED, unsure.UPDATED, unsure.REPORTED} == {f"@{k}" for k in PLACE if k in ("last_changed", "last_updated", "last_reported")}


THEN = [{"action": "input_boolean.turn_on", "target": {"entity_id": FLAG}}, says("done")]
OPEN = {"trigger": "state", "entity_id": DOOR, "to": "on", "for": {"seconds": 300}}
WARM = {"trigger": "numeric_state", "entity_id": TEMP, "above": 25, "for": {"seconds": 300}}


def _set(t: float, eid: str, state: str, attrs: dict[str, Any] | None = None, **more: Any) -> tuple[float, dict[str, Any]]:
    return t, {"do": "set", "id": eid, "state": state, "attrs": attrs or {}, **more}


# name, the automation, what happens before the moment (720 s), and what a check of it that has nothing of what led up to it says of "it is on three minutes later"
CASES: list[tuple[str, dict[str, Any], list[tuple[float, dict[str, Any]]], str]] = [
    ("a door open for three of the five minutes", {"triggers": [OPEN]}, [_set(540, DOOR, "on")], "pass"),
    ("a number that came above its limit three minutes ago", {"triggers": [WARM]}, [_set(540, TEMP, "30")], "cant waiting"),
    ("a number that had been above it all along", {"triggers": [WARM]}, [_set(200, TEMP, "26"), _set(540, TEMP, "30"), (600, {"do": "call", "svc": "input_boolean.turn_off", "ids": [FLAG]})], "cant waiting"),
    ("a door that opened with something it has no longer", {"triggers": [OPEN], "conditions": ["{{ trigger.to_state.attributes.x == 1 }}"]}, [_set(540, DOOR, "on", {"x": 1}), _set(660, DOOR, "on", {"x": 0})], "cant vague"),
    ("a wait as long as was said then", {"triggers": [{**OPEN, "for": {"seconds": "{{ states('sensor.wait') | int }}"}}]}, [_set(400, WAIT, "300"), _set(540, DOOR, "on"), _set(660, WAIT, "600")], "cant waiting"),
    ("an automation turned on after the door had opened", {"triggers": [OPEN]}, [(400, {"do": "call", "svc": "automation.turn_off", "ids": ["automation.cut_0"]}), _set(540, DOOR, "on"), (660, {"do": "call", "svc": "automation.turn_on", "ids": ["automation.cut_0"]})], "fail"),
    ("a run in the middle of its delay", {"triggers": [{"trigger": "state", "entity_id": GO, "to": "on"}], "actions": [{"delay": {"seconds": 300}}, *THEN]}, [(540, {"do": "call", "svc": "input_boolean.turn_on", "ids": [GO]})], "pass"),
    ("a sensor heard of a minute ago, that says the same since ten", {"triggers": [{"trigger": "state", "entity_id": GO, "to": "on"}], "conditions": ["{{ (now() - states.sensor.temp.last_reported).total_seconds() < 120 }}"]}, [_set(120, TEMP, "22"), _set(660, TEMP, "22")], "cant vague"),
    ("a door a person opened", {"triggers": [{"trigger": "state", "entity_id": GO, "to": "on"}], "conditions": ["{{ states.binary_sensor.door.context.user_id is not none }}"]}, [_set(540, DOOR, "on", whose=1)], "pass"),
]
AT, UNTIL, LATER = 720, 900, 1500


def _told(what: Any, now: float) -> Any:
    """Times as so long before the moment, in milliseconds, to the nearest tenth of a second: the same whenever this runs."""
    if isinstance(what, dict):
        return {k: (int(round((now - v) * 1000, -2)) if k.startswith("last_") and isinstance(v, float) else _told(v, now)) for k, v in what.items()}
    if isinstance(what, list):
        return [_told(x, now) for x in what]
    return int(round(what, -2)) if isinstance(what, float) else what


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("i", range(len(CASES)), ids=[c[0].replace(" ", "_") for c in CASES])
async def test_what_led_up_to_a_start_is_told_as_the_page_takes_it(recorder_mock, hass: HomeAssistant, hass_ws_client, freezer, monkeypatch, hass_admin_user, i: int) -> None:
    name, auto, steps, lost = CASES[i]
    auto = {"triggers": [], "conditions": [], "actions": THEN, "mode": "single", **auto}
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    home = Home(hass, freezer, monkeypatch, hass_admin_user.id)
    await home.begin([auto], {DOOR: ("off", {}), TEMP: ("20", {}), WAIT: ("300", {})})
    for t, step in steps:
        await home.to(t)
        await home.do(step)
    await home.to(AT)
    now = round(home.now())
    # as the page tells it: each state as Home Assistant has it, and that it is that
    text = json.dumps([auto, FLAG])
    states = {k: s for k, s in home.states().items() if k in text or k == "automation.cut_0"}
    # (GO is turned on as the scenario's first step, for those that start by it)
    begins = [{"do": "call", "svc": "input_boolean.turn_on", "ids": [GO]}] if GO in text and "delay" not in text else []
    play = {"items": [{"id": "automation.cut_0", "cfg": {"id": "cut_0", "alias": "Cut 0", **auto}}], "now": (T0.timestamp() + now) * 1000, "states": states, "derived": {}, "full": False, "brief": False}
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/bench", "home": "h", "sets": {"s": play}, "plays": [{"set": "s", "steps": [*begins, {"do": "advance", "ms": (UNTIL - now) * 1000}]}]})
    res = await ws.receive_json()
    assert res["success"], res
    out = res["result"]["plays"][0]
    on = (out["changed"].get(FLAG) or {}).get("state") == "on"
    if begins:
        await home.do(begins[0])
    await home.to(UNTIL)
    assert (hass.states.get(FLAG).state == "on") == on and not out["since"], (on, out["log"])
    # ... and the same moment again, tried later from what the recorder has of it (a stretch of history): it goes the same way, or it can't be told
    await home.to(LATER)
    then = {k: {"state": s["state"], "attributes": {a: v for a, v in s["attributes"].items() if a not in (unkept(hass, k) or ())}, "recorded": True} for k, s in states.items()}
    ws = await hass_ws_client(hass)  # (so much time later nobody has heard of the one from before)
    await ws.send_json_auto_id({"type": "functions_board/bench", "home": "h", "sets": {"r": {**play, "states": then}}, "plays": [{"set": "r", "steps": [*begins, {"do": "advance", "ms": (UNTIL - now) * 1000}]}]})
    res2 = await ws.receive_json()
    assert res2["success"], res2
    out2 = res2["result"]["plays"][0]
    again = "cant" if out2["since"] else "on" if (out2["changed"].get(FLAG) or {}).get("state") == "on" else "off"
    assert again in ("cant", "on" if on else "off"), (again, out2["log"])
    # (whose, as start.js takes it from the context a page has; nothing of who)
    seen = {k: {**{x: s[x] for x in ("state", "attributes")}, **_told({x: core.dt_util.parse_datetime(s[x]).timestamp() for x in ("last_changed", "last_updated")}, home.at(now)), "whose": (1 if s["context"]["user_id"] else 0) + (2 if s["context"]["parent_id"] else 0)} for k, s in states.items()}
    for s in seen.values():
        # (when an automation last ran is a time of day)
        s["attributes"] = {k: v for k, v in s["attributes"].items() if k != "last_triggered"} | ({"last_triggered": int(round((home.at(now) - core.dt_util.parse_datetime(v).timestamp()) * 1000, -2))} if (v := s["attributes"].get("last_triggered")) else {})
    got = json.loads(json_bytes({"name": name, "auto": auto, "begins": bool(begins), "states": seen, "led": _told(res["result"]["past"].get("s") or {}, home.at(now)), "on": on, "lost": lost, "again": again}))
    assert hass_admin_user.id not in json.dumps(got)
    if os.environ.get("FB_RECORD"):
        had = json.loads(FILE.read_text(encoding="utf-8")) if FILE.exists() else {}
        FILE.write_text(json.dumps({**had, "cases": [*(c for c in had.get("cases", []) if c["name"] != name), got]}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    kept = next((c for c in json.loads(FILE.read_text(encoding="utf-8"))["cases"] if c["name"] == name), None)
    assert got == kept


# one the recorder keeps, and beside it one that is too much for it: with that, it keeps none of them
ALARM = {"alarm": True, "series": "x" * 17000}


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("asks", ["{{ state_attr('sensor.temp', 'alarm') }}", "{{ is_state('sensor.temp', '21') }}"], ids=["an attribute", "its state alone"])
@pytest.mark.parametrize("later", [False, True], ids=["as it begins", "of a change after that"])
async def test_attributes_that_were_too_many_for_the_recorder(recorder_mock, hass: HomeAssistant, hass_ws_client, freezer, monkeypatch, hass_admin_user, later: bool, asks: str) -> None:
    """What the recorder has of it then is that it had none, as it has of one that had none."""
    assert await async_setup_component(hass, "history", {})
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    auto = {"triggers": [{"trigger": "state", "entity_id": GO, "to": "on"}], "conditions": [{"condition": "template", "value_template": asks}], "actions": [says("alarm")], "mode": "single"}
    home = Home(hass, freezer, monkeypatch, hass_admin_user.id)
    await home.begin([auto], {TEMP: ("20", {"alarm": False})})
    steps = [(400 if later else 200, {"do": "set", "id": TEMP, "state": "21", "attrs": ALARM}), (500, {"do": "call", "svc": "input_boolean.turn_on", "ids": [GO]})]
    for t, step in steps:
        await home.to(t)
        await home.do(step)
    assert [m for _, m in home.did] == ["alarm"]
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "history/history_during_period", "start_time": datetime.fromtimestamp(home.at(300), UTC).isoformat(), "end_time": datetime.fromtimestamp(home.at(499), UTC).isoformat(), "entity_ids": [TEMP], "minimal_response": False, "no_attributes": False, "significant_changes_only": False})
    rows = (await ws.receive_json())["result"][TEMP]
    assert rows[-1]["s"] == "21" and rows[-1]["a"] == {}
    states = {k: {"state": s["state"], "attributes": {}, "recorded": True} for k, s in home.states().items() if k in (GO, "automation.cut_0")} | {TEMP: {"state": rows[0]["s"], "attributes": rows[0]["a"], "recorded": True}}
    states[GO]["state"] = "off"
    went = [x for r in rows[1:] for x in ({"do": "advance", "ms": round((r["lu"] - home.at(300)) * 1000)}, {"do": "set", "id": TEMP, "state": r["s"], "attrs": r["a"], "whole": True, "recorded": True, "whose": 0})]
    play = {"items": [{"id": "automation.cut_0", "cfg": {"id": "cut_0", "alias": "Cut 0", **auto}}], "now": home.at(300) * 1000, "states": states, "derived": {}, "full": False, "brief": False}
    await ws.send_json_auto_id({"type": "functions_board/bench", "home": "h", "sets": {"s": play}, "plays": [{"set": "s", "steps": [*went, {"do": "call", "svc": "input_boolean.turn_on", "ids": [GO]}, {"do": "advance", "ms": 1000}]}]})
    out = (await ws.receive_json())["result"]["plays"][0]
    did = [e["data"]["message"] for e in out["log"] if e["kind"] == "call" and e.get("svc") == "notify.mark"]
    if "alarm" in asks:
        assert out["since"] and out["leaned"] == {TEMP: ["alarm"]}, out["log"]
    else:
        assert did == ["alarm"] and not out["since"], out["log"]


def test_what_home_assistant_calls_a_capability_is_what_one_is_set_up_with() -> None:
    """(0.39.3) What the recorder leaves out of that is as the home has it now (bench/home.py made). A newer Home Assistant with one more says so here."""
    found = set()
    for m in pkgutil.iter_modules(components.__path__):
        if m.ispkg and (Path(m.module_finder.path) / m.name / "const.py").exists() and "CapabilityAttribute(" in (Path(m.module_finder.path) / m.name / "const.py").read_text(encoding="utf-8"):
            const = importlib.import_module(f"homeassistant.components.{m.name}.const")
            found |= {str(a) for name, of in vars(const).items() if name.endswith("CapabilityAttribute") and isinstance(of, type) for a in of}
    assert {a for a in found if not marks.is_setup(a)} == set()
    # (and what becomes of a thing is never that)
    assert not any(marks.is_setup(a) for a in ("brightness", "color_mode", "current_position", "media_position", "last_triggered", "current", "entity_picture", "next_event"))


class Modes(SelectEntity):
    """A device's own select, whose options the recorder never has."""

    _attr_name, _attr_options, _attr_current_option = "Mode", ["Home", "Away", "Sleep"], "Home"

    async def async_select_option(self, option: str) -> None:
        self._attr_current_option = option
        self.async_write_ha_state()


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("step", [
    {"action": "select.select_option", "target": {"entity_id": "select.mode"}, "data": {"option": "Sleep"}},
    {"action": "select.select_next", "target": {"entity_id": "select.mode"}},
    {"action": "counter.decrement", "target": {"entity_id": "counter.left"}},
], ids=["an option", "the next option", "a counter"])
@pytest.mark.parametrize("edited", [False, True], ids=["as saved", "edited"])
async def test_what_one_is_set_up_with_outlasts_a_recorded_change(recorder_mock, hass: HomeAssistant, hass_ws_client, freezer, monkeypatch, hass_admin_user, step: dict[str, Any], edited: bool) -> None:
    """(0.39.3, an outside audit) The recorder leaves out a select's options of every change, and of everything what few things have. With a change recorded after the start, the select
    had no options: what told it to be another failed, and nothing after that was done, by the saved version and the edited one alike. They were the same."""
    for part in ("history", "counter"):
        assert await async_setup_component(hass, part, {"counter": {"left": {"initial": 5}}})
    setup_test_component_platform(hass, "select", [Modes()])
    assert await async_setup_component(hass, "select", {"select": {"platform": "test"}})
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    auto = {"triggers": [{"trigger": "state", "entity_id": GO, "to": "on"}], "conditions": [], "actions": [step, {"condition": "numeric_state", "entity_id": "counter.left", "below": 5}, {"action": f"input_boolean.turn_{'off' if edited else 'on'}", "target": {"entity_id": FLAG}}], "mode": "single"}
    home = Home(hass, freezer, monkeypatch, hass_admin_user.id)
    await home.begin([auto], {})
    await home.to(400)
    await hass.services.async_call("select", "select_option", {"entity_id": "select.mode", "option": "Away"}, blocking=True)
    await hass.services.async_call("counter", "decrement", {"entity_id": "counter.left"}, blocking=True)
    await home.to(500)
    await async_wait_recording_done(hass)
    ws, eids = await hass_ws_client(hass), ["select.mode", "counter.left"]
    await ws.send_json_auto_id({"type": "history/history_during_period", "start_time": datetime.fromtimestamp(home.at(300), UTC).isoformat(), "end_time": datetime.fromtimestamp(home.at(499), UTC).isoformat(), "entity_ids": eids, "minimal_response": False, "no_attributes": False, "significant_changes_only": False})
    rows = (await ws.receive_json())["result"]
    assert [r["s"] for r in rows["select.mode"]] == ["Home", "Away"] and not any("options" in r["a"] for r in rows["select.mode"])
    states = {k: {"state": s["state"], "attributes": {}, "recorded": True} for k, s in home.states().items() if k in (GO, FLAG, "automation.cut_0")} | {k: {"state": rows[k][0]["s"], "attributes": rows[k][0]["a"], "recorded": True} for k in eids}
    later = sorted(((r["lu"], k, r) for k in eids for r in rows[k][1:]), key=lambda x: x[0])
    went = [x for t, k, r in later for x in ({"do": "until", "at": t * 1000}, {"do": "set", "id": k, "state": r["s"], "attrs": r["a"], "whole": True, "recorded": True, "whose": 0})]
    play = {"items": [{"id": "automation.cut_0", "cfg": {"id": "cut_0", "alias": "Cut 0", **auto}}], "now": home.at(300) * 1000, "states": states, "derived": {}, "full": False, "brief": False}
    await ws.send_json_auto_id({"type": "functions_board/bench", "home": "h", "sets": {"s": play}, "plays": [{"set": "s", "steps": [*went, {"do": "call", "svc": "input_boolean.turn_on", "ids": [GO]}, {"do": "advance", "ms": 1000}]}]})
    out = (await ws.receive_json())["result"]["plays"][0]
    assert not out["since"] and not out["leaned"], (out["leaned"], out["log"])
    assert [(e["key"], e["to"]) for e in out["log"] if e["kind"] == "state" and e["key"] not in (GO,) and e.get("cause")][-1 if not edited else 0] == ((FLAG, "on") if not edited else ("counter.left", "3") if "counter" in step["action"] else ("select.mode", "Sleep")), out["log"]
    assert not any(e.get("code") == "run_error" or e["kind"] == "error" for e in out["log"]), out["log"]
