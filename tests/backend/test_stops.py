"""Home Assistant's own traces of runs their conditions stopped (0.39.0b9). The page has one reader of them (lib/stopped.js), which
goes by how Home Assistant decides: the last condition looked at settles an "and", an "or" and a "not" alike, a condition that
can't be checked is an error, and so on. The cases are run here on the real thing and kept in tests/shared/stops.json (written with
FB_RECORD=1), which the page's test reads (tests/stopped.test.js): a Home Assistant that decides or writes it otherwise fails here."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pytest
from homeassistant.components.trace.util import async_get_trace, async_list_traces
from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import ExtendedJSONEncoder
from homeassistant.setup import async_setup_component

SHARED = Path(__file__).parents[1] / "shared" / "stops.json"

DOOR, AWAY, GUEST, LAMP, ZONE, TEMP, LIMIT = "cover.door", "input_boolean.away", "input_boolean.guest", "light.lamp", "climate.zone", "sensor.temp", "input_number.limit"
# what the home is in every case, but for what the case says is otherwise (None: not there)
HOME: dict[str, Any] = {DOOR: "closed", AWAY: "on", GUEST: "off", LAMP: "off", ZONE: ["heat", {"fan_mode": "low", "humidity": 40}], TEMP: "21.0", LIMIT: "20"}


def _is(ent: Any, state: Any, **more: Any) -> dict[str, Any]:
    return {"condition": "state", "entity_id": ent, "state": state, **more}


def _num(ent: str, **more: Any) -> dict[str, Any]:
    return {"condition": "numeric_state", "entity_id": ent, **more}


# name: (conditions, what is otherwise in the home)
CASES: dict[str, tuple[Any, dict[str, Any]]] = {
    "a state": (_is(DOOR, "open"), {}),
    "the second of two": ([_is(AWAY, "on"), _is(DOOR, "open")], {}),
    "as wanted, not for long enough": (_is(DOOR, "open", **{"for": {"minutes": 10}}), {DOOR: "open"}),
    "not as wanted, with a time": (_is(DOOR, "open", **{"for": "00:10:00"}), {}),
    "an attribute": (_is(ZONE, "auto", attribute="fan_mode"), {}),
    "an attribute it hasn't": (_is(ZONE, "auto", attribute="swing_mode"), {}),
    "one of two states": (_is(LAMP, ["on", "off"]), {LAMP: "unknown"}),
    "a state a helper has": (_is(LAMP, AWAY), {}),
    "all of several": (_is([AWAY, GUEST, LAMP], "on"), {}),
    "any of several": (_is([GUEST, LAMP], "on", match="any"), {}),
    "an and: the or in it held": ({"condition": "and", "conditions": [{"condition": "or", "conditions": [_is(GUEST, "on"), _is(AWAY, "on")]}, _is(DOOR, "open")]}, {}),
    "an or: none of it": ({"condition": "or", "conditions": [_is(GUEST, "on"), _is(DOOR, "open")]}, {}),
    "a not": ({"condition": "not", "conditions": [_is(AWAY, "on")]}, {}),
    "a not of an or": ({"condition": "not", "conditions": [{"condition": "or", "conditions": [_is(GUEST, "on"), _is(AWAY, "on"), _is(LAMP, "on")]}]}, {}),
    "a not of an and": ({"condition": "not", "conditions": [{"condition": "and", "conditions": [_is(GUEST, "on"), _is(AWAY, "on")]}]}, {GUEST: "on"}),
    "an and in an or": ({"condition": "or", "conditions": [{"condition": "and", "conditions": [_is(AWAY, "on"), _is(GUEST, "on")]}, _is(DOOR, "open")]}, {}),
    "written short": ([{"or": [_is(GUEST, "on"), {"not": [_is(AWAY, "on")]}]}], {}),
    "one switched off before it": ({"condition": "and", "conditions": [{**_is(LAMP, "on"), "enabled": False}, _is(AWAY, "on"), _is(DOOR, "open")]}, {}),
    "one switched off in an or": ({"condition": "or", "conditions": [{**_is(LAMP, "on"), "enabled": False}, _is(GUEST, "on"), _is(DOOR, "open")]}, {}),
    "a number": (_num(TEMP, above=25), {}),
    "a number, not": ({"condition": "not", "conditions": [_num(TEMP, above=15)]}, {}),
    "a number of an attribute": (_num(ZONE, below=30, attribute="humidity"), {}),
    "a number that is unavailable": (_num(TEMP, above=25), {TEMP: "unavailable"}),
    "a number that isn't one": (_num(TEMP, above=25), {TEMP: "warm"}),
    "a number against a helper": (_num(TEMP, below=LIMIT), {}),
    "a number against a helper with none": (_num(TEMP, below=LIMIT), {LIMIT: "unavailable"}),
    "a template": ({"condition": "template", "value_template": "{{ is_state('cover.door', 'open') }}"}, {}),
    "a template, written short": ("{{ is_state('cover.door', 'open') }}", {}),
    "a template that can't be worked out": ({"condition": "template", "value_template": "{{ 1 / 0 }}"}, {}),
    "a time": ({"condition": "time", "after": "22:00:00"}, {}),
    "a day of the week": ({"condition": "time", "weekday": ["sat", "sun"]}, {}),
    "an entity that is gone": (_is("light.gone", "on"), {}),
    "gone, in an and that says no anyway": ({"condition": "and", "conditions": [_is("light.gone", "on"), _is(DOOR, "open")]}, {}),
    "gone, in an or": ({"condition": "or", "conditions": [_is(GUEST, "on"), _is("light.gone", "on")]}, {}),
    "gone, and the next one says no": ([_is("light.gone", "on"), _is(DOOR, "open")], {}),
    "two gone, in an and": ({"condition": "and", "conditions": [_is("light.gone", "on"), _is("light.lost", "on")]}, {}),
}


async def _stopped(hass: HomeAssistant, conditions: Any, other: dict[str, Any]) -> dict[str, Any]:
    for ent, st in {**HOME, **other}.items():
        hass.states.async_set(ent, *(st if isinstance(st, list) else [st]))
    assert await async_setup_component(hass, "automation", {"automation": {"id": "one", "alias": "One", "triggers": [{"trigger": "event", "event_type": "fb_go"}], "conditions": conditions, "actions": [{"event": "fb_ran"}]}})
    await hass.async_block_till_done()
    hass.bus.async_fire("fb_go")
    await hass.async_block_till_done()
    short = (await async_list_traces(hass, "automation", "automation.one"))[-1]
    trace = await async_get_trace(hass, "automation.one", short["run_id"])
    return json.loads(json.dumps({"short": short, "trace": trace}, cls=ExtendedJSONEncoder))


@pytest.mark.parametrize("name", CASES)
async def test_where_a_run_stopped(hass: HomeAssistant, freezer: Any, name: str) -> None:
    # (a Monday, four in the morning in the test home's zone)
    freezer.move_to("2026-12-28T12:00:00+00:00")
    conditions, other = CASES[name]
    got = await _stopped(hass, conditions, other)
    assert got["short"]["script_execution"] == "failed_conditions", got["short"]
    row = {
        "conditions": got["trace"]["config"]["conditions"],
        "step": got["short"]["last_step"],
        "trace": {p: [{k: v for k, v in el.items() if k in ("timestamp", "result", "error")} for el in els] for p, els in got["trace"]["trace"].items() if p.startswith("condition/")},
    }
    kept = json.loads(SHARED.read_text()) if SHARED.exists() else {}
    if os.environ.get("FB_RECORD"):
        kept[name] = row
        SHARED.write_text(json.dumps({k: kept[k] for k in CASES if k in kept}, indent=1, ensure_ascii=False) + "\n")
        return
    assert list(kept) == list(CASES), "tests/shared/stops.json has other cases: record it again (FB_RECORD=1)"
    assert row == kept[name]
