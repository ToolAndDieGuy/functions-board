"""What derived helpers read (functions_board/sources) and the diagnostics download."""

from __future__ import annotations

import json

from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.setup import async_setup_component

from pytest_homeassistant.common import MockConfigEntry


async def test_template_sensor_inputs(hass: HomeAssistant, hass_ws_client) -> None:
    """A template sensor reports the entities its template listens to."""
    hass.states.async_set("input_boolean.a", "off")
    hass.states.async_set("counter.b", "3")
    assert await async_setup_component(hass, "template", {"template": {"sensor": [{"name": "T", "state": "{{ states('counter.b') }}{{ is_state('input_boolean.a', 'on') }}"}]}})
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ["sensor.t", "input_boolean.a"]})
    res = (await ws.receive_json())["result"]["sources"]
    # this fails loudly if a Home Assistant release moves the private attribute the answer comes from
    assert res == {"sensor.t": {"entities": ["counter.b", "input_boolean.a"], "domains": [], "all": False, "how": "template",
        "rule": {"kind": "template", "state": "{{ states('counter.b') }}{{ is_state('input_boolean.a', 'on') }}"}}}


async def test_what_could_not_be_looked_into_is_named(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.37.1, N51) "Nothing found" is not "reads nothing": an entity whose internals couldn't be read is named.

    A template sensor without the attribute its listeners come from (a Home Assistant release that moved it), and a
    helper whose internals raise, are in `unread`; everything read normally is not.
    """
    hass.states.async_set("input_boolean.a", "off")
    hass.states.async_set("counter.b", "3")
    assert await async_setup_component(hass, "template", {"template": {"sensor": [
        {"name": "T", "state": "{{ states('counter.b') }}"}, {"name": "Moved", "state": "{{ states('input_boolean.a') }}"}]}})
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    ids = ["sensor.t", "sensor.moved", "input_boolean.a", "counter.b"]
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ids})
    res = (await ws.receive_json())["result"]
    assert res["unread"] == [], "read normally, nothing is named as not looked into"
    assert set(res["sources"]) == {"sensor.t", "sensor.moved"}

    from homeassistant.helpers.entity_component import DATA_INSTANCES

    moved = hass.data[DATA_INSTANCES]["sensor"].get_entity("sensor.moved")
    # the attribute its listeners are read from is gone, as after a release that moved it
    moved._template_result_info = None  # noqa: SLF001
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ids})
    res = (await ws.receive_json())["result"]
    assert res["unread"] == ["sensor.moved"]
    assert res["sources"]["sensor.t"]["entities"] == ["counter.b"]

    # internals that raise when looked at
    class Raises:
        def __get__(self, obj, objtype=None):
            raise RuntimeError("moved")

        def __set__(self, obj, value):  # (a data descriptor: it comes before what the instance holds)
            raise RuntimeError("moved")

    t = hass.data[DATA_INSTANCES]["sensor"].get_entity("sensor.t")
    patched = type("Patched", (type(t),), {"_template_result_info": Raises()})
    patched.__module__ = type(t).__module__
    t.__class__ = patched
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ids})
    res = (await ws.receive_json())["result"]
    assert res["unread"] == ["sensor.moved", "sensor.t"]
    # ... and the next call starts clean: what one call couldn't read isn't carried into another
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ["input_boolean.a", "counter.b"]})
    assert (await ws.receive_json())["result"]["unread"] == []


async def test_trigger_based_template_inputs(hass: HomeAssistant, hass_ws_client) -> None:
    """A trigger-based template sensor reports what its triggers and templates name."""
    hass.states.async_set("input_boolean.a", "off")
    hass.states.async_set("counter.b", "3")
    assert await async_setup_component(hass, "template", {"template": [{"triggers": [{"trigger": "state", "entity_id": "input_boolean.a"}],
        "sensor": [{"name": "Alarms", "state": "{{ states('counter.b') | int + 1 }}"}]}]})
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ["sensor.alarms"]})
    res = (await ws.receive_json())["result"]["sources"]
    rule = res["sensor.alarms"].pop("rule")
    assert res == {"sensor.alarms": {"entities": ["counter.b", "input_boolean.a"], "domains": [], "all": False, "how": "triggers"}}
    # (0.39.0b16) and what starts it, for the sandbox to make it of
    assert rule["state"] == "{{ states('counter.b') | int + 1 }}" and rule["on"]["triggers"][0]["entity_id"] == ["input_boolean.a"]


async def test_min_max_helper_inputs(hass: HomeAssistant, hass_ws_client) -> None:
    """A helper set up in the UI reports the entities named in its options."""
    hass.states.async_set("sensor.one", "1")
    hass.states.async_set("sensor.two", "2")
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    entry = MockConfigEntry(domain="min_max", title="Max", options={"name": "Max", "entity_ids": ["sensor.one", "sensor.two"], "type": "max", "round_digits": 2})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ["sensor.max"]})
    res = (await ws.receive_json())["result"]["sources"]
    assert res == {"sensor.max": {"entities": ["sensor.one", "sensor.two"], "domains": [], "all": False, "how": "options",
        "rule": {"kind": "min_max", "type": "max", "round": 2, "entities": ["sensor.one", "sensor.two"]}}}


async def test_rules_the_sandbox_follows(hass: HomeAssistant, hass_ws_client) -> None:
    """0.11.2: a threshold sensor and a binary sensor group say how they follow what they read (UI helpers here)."""
    hass.states.async_set("sensor.t", "20")
    hass.states.async_set("binary_sensor.d1", "off")
    hass.states.async_set("binary_sensor.d2", "off")
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    thr = MockConfigEntry(domain="threshold", title="Hot", options={"name": "Hot", "entity_id": "sensor.t", "lower": None, "upper": 25.0, "hysteresis": 1.0})
    grp = MockConfigEntry(domain="group", title="Doors", options={"name": "Doors", "group_type": "binary_sensor", "entities": ["binary_sensor.d1", "binary_sensor.d2"], "all": True, "hide_members": False})
    for e in (thr, grp):
        e.add_to_hass(hass)
        assert await hass.config_entries.async_setup(e.entry_id)
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/sources", "entity_ids": ["binary_sensor.hot", "binary_sensor.doors"]})
    res = (await ws.receive_json())["result"]["sources"]
    assert res["binary_sensor.hot"]["rule"] == {"kind": "threshold", "entity": "sensor.t", "lower": None, "upper": 25.0, "hysteresis": 1.0}
    assert res["binary_sensor.doors"]["rule"] == {"kind": "group", "entities": ["binary_sensor.d1", "binary_sensor.d2"], "all": True}


async def test_diagnostics_have_sizes_not_names(hass: HomeAssistant, hass_ws_client) -> None:
    """Home Assistant's own download: anonymised; the layout's shape, no labels or entity IDs (more in test_privacy)."""
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board", title="Functions Board", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "secret_garage", "layout": {"nodes": {"light.secret": {"x": 0, "y": 0}}, "frames": [{"id": "f"}]}})
    await ws.receive_json()
    await ws.send_json_auto_id({"type": "functions_board/set_functions", "functions": ["secret_garage"]})
    await ws.receive_json()
    from custom_components.functions_board.diagnostics import async_get_config_entry_diagnostics  # noqa: PLC0415

    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert "mode" not in diag["about"] and diag["about"]["anonymised"] is True
    assert diag["board"]["functions"] == ["label_1"]
    assert diag["board"]["layouts"] == {"label_1": {"nodes": {"light.e1": {"x": 0, "y": 0}}, "frames": [{"id": "f"}]}}
    assert "secret" not in str(diag)


async def test_diagnostics_with_odd_stored_data(hass: HomeAssistant, hass_ws_client) -> None:
    """0.10.0: functions_board/set takes any data; the anonymised file is still made when what it stored isn't labels."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/set", "data": {"functions": [{"odd": 1}, "garage", 7], "layouts": {"garage": {}}}})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True})
    res = await ws.receive_json()
    assert res["success"], res
    assert "garage" not in json.dumps(res["result"]["board"])


async def test_template_sources_with_availability_and_time_only(hass: HomeAssistant, hass_ws_client) -> None:
    """0.15.0: include_templates exposes state, availability, attributes, and time-only templates for Template Studio."""
    hass.states.async_set("sensor.temp_in", "21.5")
    assert await async_setup_component(
        hass,
        "template",
        {
            "template": {
                "sensor": [
                    {
                        "name": "Guarded Temp",
                        "state": "{{ states('sensor.temp_in') | float(0) }}",
                        "availability": "{{ has_value('sensor.temp_in') }}",
                        "attributes": {"label": "{{ 'warm' if states('sensor.temp_in') | float(0) > 20 else 'cool' }}"},
                    }
                ],
                "binary_sensor": [
                    {
                        "name": "Night Window",
                        "state": "{{ now().hour >= 22 or now().hour < 7 }}",
                    }
                ],
            }
        },
    )
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    try:
        ws = await hass_ws_client(hass)
        await ws.send_json_auto_id(
            {
                "type": "functions_board/sources",
                "entity_ids": ["sensor.guarded_temp", "binary_sensor.night_window"],
                "include_templates": True,
            }
        )
        res = (await ws.receive_json())["result"]["sources"]
        assert res["sensor.guarded_temp"]["templates"]["state"] == "{{ states('sensor.temp_in') | float(0) }}"
        assert res["sensor.guarded_temp"]["templates"]["availability"] == "{{ has_value('sensor.temp_in') }}"
        assert "label" in res["sensor.guarded_temp"]["templates"]["attributes"]
        assert res["sensor.guarded_temp"]["rule"]["availability"] == "{{ has_value('sensor.temp_in') }}"
        assert res["binary_sensor.night_window"]["templates"]["state"] == "{{ now().hour >= 22 or now().hour < 7 }}"
        assert res["binary_sensor.night_window"]["rule"]["state"] == "{{ now().hour >= 22 or now().hour < 7 }}"
    finally:
        # now() templates register a minute-tick TrackTemplateResultInfo timer; remove them so teardown has no lingering timer.
        comps = hass.data.get(DATA_INSTANCES, {})
        for eid in ("sensor.guarded_temp", "binary_sensor.night_window"):
            comp = comps.get(eid.split(".", 1)[0])
            if comp is not None and (ent := comp.get_entity(eid)) is not None:
                await ent.async_remove()
        await hass.async_block_till_done()


async def test_template_sources_yaml_edit_metadata(hass: HomeAssistant, hass_ws_client) -> None:
    """0.19.0: include_templates exposes unique_id, delay_on/delay_off/auto_off, icon, and triggers for YAML round-trip editing."""
    hass.states.async_set("binary_sensor.motion_hall", "off")
    assert await async_setup_component(
        hass,
        "template",
        {
            "template": [
                {
                    "binary_sensor": [
                        {
                            "name": "Steady Motion",
                            "unique_id": "fb_steady_motion",
                            "state": "{{ is_state('binary_sensor.motion_hall', 'on') }}",
                            "icon": "mdi:motion-sensor",
                            "delay_on": "00:00:15",
                            "delay_off": "00:02:00",
                        }
                    ]
                },
                {
                    "triggers": [{"trigger": "state", "entity_id": "binary_sensor.motion_hall", "to": "on"}],
                    "binary_sensor": [
                        {
                            "name": "Motion Pulse",
                            "unique_id": "fb_motion_pulse",
                            "state": "{{ true }}",
                            "auto_off": "00:10:00",
                        }
                    ],
                },
            ]
        },
    )
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    try:
        ws = await hass_ws_client(hass)
        await ws.send_json_auto_id(
            {
                "type": "functions_board/sources",
                "entity_ids": ["binary_sensor.steady_motion", "binary_sensor.motion_pulse"],
                "include_templates": True,
            }
        )
        res = (await ws.receive_json())["result"]["sources"]
        bs = res["binary_sensor.steady_motion"]["templates"]
        assert bs["unique_id"] == "fb_steady_motion"
        assert bs["icon"] == "mdi:motion-sensor"
        assert bs["delay_on"] == "00:00:15"
        assert bs["delay_off"] == "00:02:00"
        assert not bs.get("ui")
        tr = res["binary_sensor.motion_pulse"]["templates"]
        assert tr["unique_id"] == "fb_motion_pulse"
        assert tr["auto_off"] == "00:10:00"
        assert tr["triggered"] is True
        assert isinstance(tr.get("triggers"), list) and len(tr["triggers"]) == 1
    finally:
        # delay_off schedules a call_later timer on StateBinarySensorEntity; remove entities so teardown has no lingering timer.
        comps = hass.data.get(DATA_INSTANCES, {})
        for eid in ("binary_sensor.steady_motion", "binary_sensor.motion_pulse"):
            comp = comps.get(eid.split(".", 1)[0])
            if comp is not None and (ent := comp.get_entity(eid)) is not None:
                await ent.async_remove()
        await hass.async_block_till_done()
