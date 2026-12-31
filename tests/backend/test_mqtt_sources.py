"""MQTT entities' topics and settings from functions_board/sources (sources.py _mqtt), on pytest-homeassistant's mocked broker: entities from YAML
and from discovery, an entity that isn't MQTT's, and what the sandbox makes of the settings held to what they are at home."""

from __future__ import annotations

import json

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.setup import async_setup_component
from homeassistant.helpers.json import json_dumps
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_system import US_CUSTOMARY_SYSTEM
from pytest_homeassistant.common import async_fire_mqtt_message

from custom_components.functions_board.bench.host import Host

YAML = {
    "mqtt": {
        "sensor": [
            {"name": "Lvl", "state_topic": "h/lvl", "unit_of_measurement": "%", "value_template": "{{ value_json.l }}", "expire_after": 60},
            {"name": "Seen", "state_topic": "h/seen", "device_class": "timestamp"},
        ],
        "binary_sensor": [
            {"name": "Door", "state_topic": "h/door", "payload_on": "open", "payload_off": "closed", "availability_topic": "h/av", "off_delay": 30},
        ],
    }
}


@pytest.fixture
def expected_lingering_timers() -> bool:
    """MQTT's client keeps a periodic timer of its own while it's set up."""
    return True


async def _sources(hass: HomeAssistant, hass_ws_client, ids: list[str]) -> dict:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ids})
    msg = await ws.receive_json()
    assert msg["success"], msg
    return msg["result"]["sources"]


@pytest.mark.parametrize("hass_config", [YAML])
async def test_mqtt_entities_from_yaml(hass: HomeAssistant, mock_hass_config: None, mqtt_mock_entry, hass_ws_client) -> None:
    """A YAML sensor and binary sensor: their topics, and their settings."""
    await mqtt_mock_entry()
    await hass.async_block_till_done()
    hass.states.async_set("input_boolean.a", "off")
    res = await _sources(hass, hass_ws_client, ["sensor.lvl", "binary_sensor.door", "sensor.seen", "input_boolean.a"])
    # these fail loudly if a Home Assistant release moves the private attributes the answer comes from
    lvl, door = res["sensor.lvl"], res["binary_sensor.door"]
    assert (lvl["how"], lvl["topics"], lvl["entities"], lvl["rule"]["kind"], lvl["rule"]["domain"]) == ("mqtt", ["h/lvl"], [], "mqtt", "sensor")
    want = {"state_topic": "h/lvl", "unit_of_measurement": "%", "value_template": {"~": "template", "v": "{{ value_json.l }}"}, "expire_after": 60}
    assert lvl["rule"]["held"] | want == lvl["rule"]["held"]
    assert door["topics"] == ["h/av", "h/door"] and door["rule"]["held"]["payload_on"] == "open" and door["rule"]["held"]["off_delay"] == 30
    assert res["sensor.seen"]["rule"]["held"]["device_class"]["v"] == "timestamp"
    # nothing of what it is called or belongs to is part of it: renamed, it is worked out as before
    assert not {"name", "device", "unique_id"} & set(lvl["rule"]["held"])
    # not MQTT's (and reading nothing): left out
    assert "input_boolean.a" not in res


async def _discover(hass: HomeAssistant, dom: str, obj: str, cfg: dict) -> None:
    async_fire_mqtt_message(hass, f"homeassistant/{dom}/{obj}/config", json.dumps(dict(cfg, name=obj, unique_id="fbt_" + obj, default_entity_id=f"{dom}.{obj}")))
    await hass.async_block_till_done()
    assert hass.states.get(f"{dom}.{obj}") is not None, f"discovery made no {dom}.{obj}"


# kinds of MQTT entity as integrations describe them, and messages on their topics
KINDS = [
    ("cover", "gate", {"state_topic": "h/gate", "command_topic": "h/gate/set", "position_topic": "h/gate/pos", "position_template": "{{ value_json.p }}", "position_closed": 0, "position_open": 255},
     [("h/gate", "opening"), ("h/gate/pos", '{"p": 128}'), ("h/gate", "open"), ("h/gate", "stopped")]),
    ("cover", "blind", {"position_topic": "h/bl", "set_position_topic": "h/bl/set", "position_closed": 100, "position_open": 0}, [("h/bl", "30"), ("h/bl", "100")]),
    ("lock", "front", {"state_topic": "h/lock", "command_topic": "h/lock/set", "state_jammed": "STUCK", "availability_mode": "all",
                       "availability": [{"topic": "h/av1"}, {"topic": "h/av2", "payload_available": "up", "payload_not_available": "down"}]},
     [("h/av1", "online"), ("h/av2", "up"), ("h/lock", "LOCKED"), ("h/lock", "STUCK"), ("h/lock", "JAMMED"), ("h/av2", "down")]),
    ("select", "mode", {"state_topic": "h/mode", "command_topic": "h/mode/set", "options": ["Off", "Eco"], "json_attributes_topic": "h/mode/attr"}, [("h/mode", "Eco"), ("h/mode/attr", '{"left": 3}'), ("h/mode", "Boost")]),
    ("light", "strip", {"schema": "json", "state_topic": "h/strip", "command_topic": "h/strip/set", "brightness": True, "supported_color_modes": ["color_temp"]},
     [("h/strip", '{"state": "ON", "brightness": 99, "color_mode": "color_temp", "color_temp": 300}'), ("h/strip", '{"state": "OFF"}')]),
    ("light", "bulb", {"state_topic": "h/bulb", "command_topic": "h/bulb/set", "brightness_state_topic": "h/bulb/b", "brightness_command_topic": "h/bulb/bs", "brightness_scale": 100}, [("h/bulb", "ON"), ("h/bulb/b", "50")]),
    ("switch", "plug", {"state_topic": "h/plug", "command_topic": "h/plug/set", "state_on": "", "payload_on": "1", "payload_off": "0"}, [("h/plug", "1"), ("h/plug", "x"), ("h/plug", "0"), ("h/plug", "None")]),
    ("fan", "vent", {"state_topic": "h/fan", "command_topic": "h/fan/set", "percentage_state_topic": "h/fan/p", "percentage_command_topic": "h/fan/ps", "speed_range_max": 4}, [("h/fan", "ON"), ("h/fan/p", "2")]),
    ("number", "level", {"state_topic": "h/num", "command_topic": "h/num/set", "min": 5, "max": 20}, [("h/num", "7"), ("h/num", "70"), ("h/num", "None")]),
    ("text", "note", {"state_topic": "h/txt", "command_topic": "h/txt/set", "max": 5}, [("h/txt", "hi"), ("h/txt", "far too long")]),
    ("event", "press", {"state_topic": "h/ev", "event_types": ["single", "double"]}, [("h/ev", '{"event_type": "double"}'), ("h/ev", '{"event_type": "other"}')]),
    ("device_tracker", "phone", {"state_topic": "h/dt", "payload_home": "in"}, [("h/dt", "in"), ("h/dt", "Work")]),
    ("climate", "heat", {"mode_state_topic": "h/cl/m", "mode_command_topic": "h/cl/ms", "modes": ["off", "heat"], "current_temperature_topic": "h/cl/t", "temperature_state_topic": "h/cl/sp", "temperature_command_topic": "h/cl/sps", "temperature_unit": "C"},
     [("h/cl/m", "heat"), ("h/cl/t", "19.5"), ("h/cl/sp", "21")]),
    ("valve", "water", {"state_topic": "h/v", "command_topic": "h/v/set", "reports_position": True}, [("h/v", "40"), ("h/v", '{"state": "closing", "position": 20}')]),
    ("binary_sensor", "leak", {"state_topic": "h/leak", "value_template": "{{ value_json.leak }}", "payload_on": "yes", "payload_off": "no"}, [("h/leak", '{"leak": "yes"}'), ("h/leak", '{"leak": "maybe"}'), ("h/leak", '{"leak": "no"}')]),
    ("sensor", "temp", {"state_topic": "h/t", "unit_of_measurement": "°C", "device_class": "temperature", "state_class": "measurement"}, [("h/t", "20.5"), ("h/t", "cold")]),
    ("sensor", "seen", {"state_topic": "h/seen", "device_class": "timestamp"}, [("h/seen", "2026-01-12T17:00:00+00:00"), ("h/seen", "yesterday")]),
]


def _said(state: str) -> str:
    """(the sandbox has a clock of its own)"""
    return state if dt_util.parse_datetime(state) is None else "a time"


async def test_a_message_does_in_the_sandbox_what_it_does_at_home(hass: HomeAssistant, mock_hass_config: None, mqtt_mock_entry, hass_ws_client) -> None:
    """(0.39.0b16) Each kind of MQTT entity, made in the sandbox of the settings handed over: sent the same messages it is as it is at home, whatever
    was made of a payload that means nothing, a unit that is converted or a scale that runs the other way."""
    hass.config.units = US_CUSTOMARY_SYSTEM
    await mqtt_mock_entry()
    for dom, obj, cfg, _ in KINDS:
        await _discover(hass, dom, obj, cfg)
    ids = [f"{dom}.{obj}" for dom, obj, *_ in KINDS]
    res = await _sources(hass, hass_ws_client, ids)
    told = {i: [_said((st := hass.states.get(i)).state), json.loads(json_dumps(st.attributes))] for i in ids}
    assert res["cover.gate"]["topics"] == ["h/gate", "h/gate/pos"] and res["lock.front"]["topics"] == ["h/av1", "h/av2", "h/lock"]
    host = Host(hass)
    try:
        derived = {i: {"rule": res[i]["rule"], "reads": []} for i in ids}
        steps = [{"do": "mqtt", "topic": t, "payload": p} for *_, all_ in KINDS for t, p in all_]
        # after every message, not only the last
        plays = [{"set": "s", "steps": steps[:n]} for n in range(1, len(steps) + 1)]
        said = await host.play("h", {"s": {"items": [], "now": 1_770_000_000_000, "states": {}, "derived": derived, "full": False, "brief": False}}, plays)
        for (eid, topic, payload), out in zip([(f"{d}.{o}", t, p) for d, o, _, all_ in KINDS for t, p in all_], said, strict=True):
            async_fire_mqtt_message(hass, topic, payload)
            await hass.async_block_till_done()
            assert "error" not in out and not out["lost"], (out.get("error"), out.get("lost"))
            here = out["changed"].get(eid)
            if here is not None:
                told[eid] = [_said(here["state"]), here["attributes"]]
            now = hass.states.get(eid)
            assert told[eid] == [_said(now.state), json.loads(json_dumps(now.attributes))], (eid, topic, payload)
    finally:
        await host.close()


async def test_a_topics_device(hass: HomeAssistant, mock_hass_config: None, mqtt_mock_entry, hass_ws_client) -> None:
    """(0.39.1) The device a topic is one of: what it says, what it is told on, and a button of its own. Not one that two devices share, not the
    bridge's that says whether they are there, and not one nothing follows."""
    await mqtt_mock_entry()
    for name, topic in (("Paddle", "z/paddle"), ("Plug", "z/plug")):
        await _discover(hass, "switch", name.lower(), {"state_topic": topic, "command_topic": topic + "/set", "json_attributes_topic": "z/both", "availability_topic": "z/" + name.lower() + "/there", "device": {"identifiers": [name], "name": name}})
    button = {"automation_type": "trigger", "type": "action", "subtype": "double", "topic": "z/paddle/action", "payload": "double", "device": {"identifiers": ["Paddle"]}}
    async_fire_mqtt_message(hass, "homeassistant/device_automation/paddle/double/config", json.dumps(button))
    await hass.async_block_till_done()
    asked = ["z/paddle", "z/paddle/set", "z/paddle/action", "z/plug", "z/both", "z/paddle/there", "z/nobody"]
    res = await _sources(hass, hass_ws_client, [f"mqtt:{t}" for t in asked])
    devices = {d.id: d.name for d in dr.async_get(hass).devices}
    assert {t: devices[res[f"mqtt:{t}"]["device"]] for t in asked if f"mqtt:{t}" in res} == {"z/paddle": "Paddle", "z/paddle/set": "Paddle", "z/paddle/action": "Paddle", "z/plug": "Plug"}
