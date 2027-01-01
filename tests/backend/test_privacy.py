"""Privacy: what the integration's data can become, and where it can go.

Canary data: every field the board keeps, and every name and ID in Home Assistant, carries a marker word
("bramblewood") or a marker value (an address, a phone number, a key). Then:

- B1 diagnostics: anonymised, none of it is left, but the shape is (layouts, types, modes, the same stand-in for
  the same thing everywhere); with real names, it's all there; there is no third choice.
- B2 logs: the integration never writes what it keeps (layouts, notes, snapshots) into the log.
- B3 network: these tests run with the network off, so any connection the integration's code tried would fail
  them; the first test proves the switch is on.
"""

from __future__ import annotations

import importlib
import json
import re
import logging
import re
import socket

import pytest

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component

from pytest_homeassistant.common import MockConfigEntry

MARK = "bramblewood"
SECRET_BITS = ["192.0.2.47", "616-555-0123", "sam@example.com", "https://bramble.example.org/hook", "Zx9Kq2LmP4vR7tY1wE5uI8oA3sD6fG0h", "AA:BB:CC:11:22:33", "4321-alarm"]
NOTE = "Spare key is under the bramblewood pot, alarm code 4321-alarm, call 616-555-0123"


def _has(dump: str, code: str) -> bool:
    """Whether a number is in the file, as a number of its own. (0.39.1) The file has times in it (when it was made, since when
    something is watched), and among the digits of a time any four turn up: from 23:33 on the last of December 2026 every one had
    9876 in it, for three hours."""
    return re.search(rf"(?<!\d)(?<!\d\.){re.escape(code)}(?!\d)", dump) is not None


def test_a_code_is_told_from_the_digits_of_a_time() -> None:
    """0.39.1: what the tests below look for codes with."""
    assert not _has('{"at": 1798760590044, "since": 1798760590.0422277, "to": 1798.9876}', "9876")
    for leaked in ('{"code": 9876}', '{"code": "9876"}', '"canary-pass-9876"', '"the code is 9876."', '"x9876y"'):
        assert _has(leaked, "9876"), leaked


def test_network_is_off_in_these_tests() -> None:
    """B3: the backend suite runs with sockets blocked: any test whose code opens one fails (the test plugin
    checks after every test), so no test can pass by reaching out. Trying one here would fail this test, so it
    checks the guard is in place instead."""
    import pytest_socket  # noqa: PLC0415

    assert socket.socket is not pytest_socket._true_socket  # noqa: SLF001


async def _home(hass: HomeAssistant) -> dict[str, str]:
    """A home whose every name and ID carries the marker; the board's store and a version full of it."""
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board", title="Functions Board", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    other = MockConfigEntry(domain="demo", title="Bramblewood hub")
    other.add_to_hass(hass)
    area = ar.async_get(hass).async_create("Bramblewood Kitchen")
    label = lr.async_get(hass).async_create("Bramblewood garage")
    dev = dr.async_get(hass).async_get_or_create(
        config_entry_id=other.entry_id, identifiers={("demo", "bramblewood-opener-0042")}, connections={(dr.CONNECTION_NETWORK_MAC, "aa:bb:cc:11:22:33")},
        name="Bramblewood opener", manufacturer="Acme", model="GD-1",
    )
    ent = er.async_get(hass).async_get_or_create("cover", "demo", "bramblewood_door_1", suggested_object_id="bramblewood_door", device_id=dev.id, original_name="Bramblewood door")
    er.async_get(hass).async_update_entity(ent.entity_id, area_id=area.id, labels={label.label_id})
    hass.states.async_set(ent.entity_id, "closed", {"friendly_name": "Bramblewood door"})
    hass.states.async_set("light.bramblewood_lamp", "on", {"friendly_name": "Bramblewood lamp"})
    await hass.async_block_till_done()
    return {"label": label.label_id, "door": ent.entity_id, "device": dev.id, "area": area.id}


def _snapshot(home: dict[str, str]) -> dict:
    """A version's snapshot, as the board makes one."""
    return {
        "members": [home["door"], "automation.bramblewood_left_open"],
        "items": {
            "automation.bramblewood_left_open": {
                "dom": "automation", "id": "1700000000001", "name": "Bramblewood: left open",
                "cfg": {
                    "id": "1700000000001", "alias": "Bramblewood: left open", "description": "Tells Sam when the bramblewood door is open",
                    "mode": "single",
                    "triggers": [{"trigger": "state", "entity_id": home["door"], "to": "open", "for": {"minutes": 15}}, {"trigger": "event", "event_type": "timer.finished"}],
                    "conditions": [{"condition": "template", "value_template": "{{ is_state('light.bramblewood_lamp', 'on') }}"}],
                    "actions": [
                        {"action": "notify.mobile_app_bramblewood_phone", "data": {"title": "Bramblewood", "message": NOTE}},
                        {"action": "rest_command.bramblewood_hook", "data": {"url": "https://bramble.example.org/hook", "token": "Zx9Kq2LmP4vR7tY1wE5uI8oA3sD6fG0h", "host": "192.0.2.47", "to": "sam@example.com"}},
                        {"action": "light.turn_on", "target": {"entity_id": "light.bramblewood_lamp", "area_id": home["area"]}},
                        {"device_id": home["device"], "domain": "cover", "entity_id": home["door"], "type": "close"},
                        # an area that's gone since (its ID is all that's left, and it names a place)
                        {"action": "light.turn_off", "target": {"area_id": ["bramblewood_old_shed"]}},
                    ],
                },
                # (0.38.0) what a version keeps of a piece since: its name, voice names and labels in the registry
                "on": True,
                "reg": {"name": "Bramblewood left open", "icon": "mdi:garage", "area_id": home["area"], "categories": {}, "labels": [home["label"]], "hidden_by": None, "disabled_by": None, "aliases": ["Bramblewood watcher", "Wilhelmina's door thing"]},
            },
            # ... a setting's value (a text helper's text is someone's words; a number is a number) ...
            "input_text.bramblewood_note": {"dom": "input_text", "id": "bramblewood_note", "name": "Bramblewood note", "cfg": {"name": "Bramblewood note", "max": 100}, "value": "Wilhelmina is at the old shed", "reg": {"name": None, "icon": None, "area_id": None, "categories": {}, "labels": [], "hidden_by": None, "disabled_by": None, "aliases": []}},
            "input_number.bramblewood_minutes": {"dom": "input_number", "id": "bramblewood_minutes", "name": "Bramblewood minutes", "cfg": {"name": "Bramblewood minutes", "min": 0, "max": 60}, "value": "15.0"},
            # ... and a helper set up through a form, with its entry's title
            "binary_sensor.bramblewood_any_open": {"dom": "binary_sensor", "id": "abc123", "name": "Bramblewood any open", "kind": "entry", "platform": "group", "entry": {"id": "01JBRAMBLEWOODENTRY0000000", "domain": "group", "title": "Bramblewood any open"}, "cfg": {"entities": [home["door"]], "all": False}},
        },
        # ... and the Node-RED flows it leans on, by name
        "fmt": 2,
        "prints": {"nodered": "0f0f0f0f0f0f0f0f4", "flows": ["Bramblewood night flow"]},
        "devices": {home["device"]: {"name": "Bramblewood opener", "model": "GD-1", "manufacturer": "Acme"}},
        "layout": {"nodes": {home["door"]: {"x": 0, "y": 0}}},
    }


async def _fill(hass: HomeAssistant, ws, home: dict[str, str]) -> str:
    """The board's store and versions, as boards fill them."""
    layout = {
        "nodes": {home["door"]: {"x": 10, "y": 20}, "automation.bramblewood_left_open": {"x": 300, "y": 20}, "event:timer.finished": {"x": 150, "y": 90}},
        "frames": [{"id": "f1", "title": "Bramblewood corner", "x": 0, "y": 0, "w": 500, "h": 300}],
        "notes": [{"id": "n1", "text": NOTE, "x": 0, "y": 400}],
        "tests": [{"id": "t1", "name": "Bramblewood open test", "kind": "state", "target": home["door"], "state": "open"}],
        # a saved check (0.9.0): its name, starting states, steps (an MQTT payload) and the answers it was given
        "checks": [{"id": "k1", "name": "Bramblewood closes itself", "at": 0, "start": {home["door"]: {"state": "closed", "attributes": {"friendly_name": "Bramblewood door", "device_class": "door", "unit_of_measurement": "°C", "agenda": [{"what": f"{NOTE}, says a calendar", "at": "2026-05-04 09:00:00"}]},
                     "was": [[600000, "open", {"agenda": f"{NOTE}, said before"}, 600000, 1, None], [900000, f"{NOTE}, it was", None, 900000, 0, None]], "unkept": ["entity_picture"], "ran": [[5000, f"webhook {NOTE}", {"vars": {"say": f"{NOTE}, handed over", "n": 3}, "names": ["bramblewood_room"], "steps": [["sequence/0", 5000, "1a2b3c"]]}]]}},
                    "items": ["automation.bramblewood_left_open"], "steps": [{"op": "mqtt", "topic": "home/bramblewood/door", "payload": NOTE},
                                                                               {"op": "run", "id": "automation.bramblewood_left_open", "conds": False, "vars": {"room": f"{NOTE}, says a call", "of": home["door"], "n": 3}}],
                    "answers": [{"key": "automation.bramblewood_left_open", "text": "Is the bramblewood gate shut?", "value": True}],
                    "expect": [{"k": "state", "id": home["door"], "state": "closed"}]}],
        # dismissed problems (0.9.0): what's wrong and with what, an entity, an action, an area by name
        "dismissed": [{"k": f"e_unavail|{home['door']}", "at": 1}, {"k": "s_missing|notify.mobile_app_bramblewood_phone", "at": 2},
                      {"k": "t_missing|area:bramblewood_shed", "at": 3, "gone": 4}],
        "dir": "right",
        # Tune's pins (0.24.0) with a name of someone's own (0.29.0): which value of which part, and its name
        "pins": [{"k": "automation.bramblewood_left_open", "sig": f"trigger|state|{home['door']}#for", "name": "Bramblewood quiet time"}],
        # the notification builder's spec (0.11.3): what it says, who gets it, a phone by its mobile app action, a tag
        "builders": {"script.bramblewood_notify": {"kind": "notify", "spec": {
            "title": "Bramblewood", "message": NOTE, "say": "Sam, the bramblewood door is open, the side gate too", "tag": "bramblewood",
            "phones": [{"svc": "mobile_app_bramblewood_phone", "os": "ios", "name": "Bramblewood phone"}],
            "people": [{"id": "person.bramblewood_sam", "away": True, "phones": [{"svc": "mobile_app_bramblewood_pixel", "os": "android", "name": "Bramblewood pixel"}]}],
            "speakers": ["media_player.bramblewood_kitchen"], "tts": "tts.bramblewood_voice",
            "buttons": [{"title": "Close the bramblewood door", "then": [{"action": "script.bramblewood_close"}]}], "timeout": [], "wait": 30, "clear": True,
            "level": "time", "quiet": {"from": "22:00", "to": "07:00"}, "speakAlways": False}},
            # Template Studio's specs (0.15.0, 0.16.1): someone's words under the recipe's own keys (a label, a fallback, a map's to)
            "sensor.bramblewood_gate_words": {"kind": "tpl_map_state", "spec": {"entity": home["door"], "rows": [{"from": "open", "to": "Elspeth aired the gate"}], "fallback": "Elspeth asleep"}},
            "sensor.bramblewood_mood": {"kind": "tpl_band", "spec": {"entity": "sensor.bramblewood_temp", "bands": [{"upTo": 18, "label": "Elspeth's cold room"}], "aboveLabel": "Elspeth's hot room"}},
            "binary_sensor.bramblewood_any": {"kind": "tpl_any_all", "spec": {"entities": [home["door"]], "mode": "any", "state": "on"}}},
    }
    for msg in (
        {"type": "functions_board/set_layout", "label": home["label"], "layout": layout},
        {"type": "functions_board/set_functions", "functions": [home["label"]]},
    ):
        await ws.send_json_auto_id(msg)
        assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/version_save", "label": home["label"], "name": "Bramblewood before winter", "desc": NOTE, "snapshot": _snapshot(home)})
    res = await ws.receive_json()
    assert res["success"], res
    return res["result"]["id"]


def _leaks(dump: str) -> list[str]:
    low = dump.lower()
    return [m for m in [MARK, *SECRET_BITS] if m.lower() in low]


async def test_anonymised_diagnostics_keep_shape_not_names(hass: HomeAssistant, hass_ws_client) -> None:
    """B1: anonymised, nothing personal is left; the layout, types and modes are, with one stand-in per thing."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    vid = await _fill(hass, ws, home)
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": _snapshot(home), "version_ids": [vid]})
    res = await ws.receive_json()
    assert res["success"], res
    d = res["result"]
    dump = json.dumps(d)
    import re as _re  # noqa: PLC0415
    assert _leaks(dump) == [], [m.group(0) for m in _re.finditer(r".{0,60}bramblewood.{0,30}", dump, _re.I)][:8]
    # (what the builder says aloud is someone's own words, whole: not only the names in it)
    assert "the side gate too" not in dump
    assert home["device"] not in dump and home["area"] not in dump and home["label"] not in dump
    # a recipe's words go, its shape stays (0.16.1)
    assert "elspeth" not in dump.lower(), [l for l in dump.splitlines() if "lspeth" in l][:3]
    assert '"mode": "any"' in dump or "'mode': 'any'" in dump or '"mode":"any"' in dump
    assert d["about"]["anonymised"] is True
    # the shape stays: layout geometry, types, modes, generic services and event types
    layout = next(iter(d["board"]["layouts"].values()))
    assert sorted(v["x"] for v in layout["nodes"].values()) == [10, 150, 300]
    assert "event:timer.finished" in layout["nodes"]
    cfg = next(iter(d["snapshot_now"]["items"].values()))["cfg"]
    assert cfg["mode"] == "single" and cfg["triggers"][0]["trigger"] == "state" and cfg["triggers"][0]["for"] == {"minutes": 15}
    assert [a.get("action") for a in cfg["actions"]][2] == "light.turn_on"
    assert cfg["actions"][0]["action"].startswith("notify.") and "bramblewood" not in cfg["actions"][0]["action"]
    assert cfg["actions"][0]["data"]["message"] == f"[text, {len(NOTE)} characters]"
    # one stand-in per thing: the door is the same in the layout keys, the trigger and the device step
    door = cfg["triggers"][0]["entity_id"]
    assert door.startswith("cover.e") and door in layout["nodes"] and cfg["actions"][3]["entity_id"] == door
    lamp = cfg["actions"][2]["target"]["entity_id"]
    assert lamp in cfg["conditions"][0]["value_template"]
    assert len(d["version_snapshots"]) == 1
    # (0.38.0) what a version keeps since: a text setting's words go and a number stays, voice names and flows are
    # stand-ins, a form helper's title goes
    items = d["snapshot_now"]["items"]
    by_dom = {it["dom"]: it for it in items.values()}
    assert by_dom["input_text"]["value"] == "[text, 29 characters]" and by_dom["input_number"]["value"] == "15.0", by_dom["input_text"]
    assert all(a.startswith("name_") or "wilhelmina" not in a.lower() for a in by_dom["automation"]["reg"]["aliases"]) and "wilhelmina" not in dump.lower()
    assert by_dom["binary_sensor"]["entry"]["title"].startswith("[text, ") and by_dom["binary_sensor"]["platform"] == "group"
    assert "night flow" not in dump.lower() and len(d["snapshot_now"]["prints"]["flows"]) == 1
    # an area Home Assistant no longer knows is replaced too, in a config and in the board's own names for it
    assert cfg["actions"][4]["target"]["area_id"][0].startswith("area_"), cfg["actions"][4]
    # a dismissed problem keeps what kind it is, with the same stand-in for the thing as everywhere else
    dis = layout["dismissed"]
    assert [x["k"].split("|")[0] for x in dis] == ["e_unavail", "s_missing", "t_missing"] and dis[0]["k"] == f"e_unavail|{door}" and dis[2]["gone"] == 4 and dis[2]["k"].startswith("t_missing|area:area_"), dis
    # an MQTT topic keeps its shape and protocol words, not the names in it
    step = d["checks"]["label_1"][0]["steps"][0] if "label_1" in (d.get("checks") or {}) else d["board"]["layouts"]["label_1"]["checks"][0]["steps"][0]
    assert step["topic"] == "home/topic_1/door" or step["topic"].split("/")[1].startswith("topic_"), step
    # (0.39.0b16) what a thing had, and what a call handed over: whoever's words they are, and what Home Assistant has a word for as it is
    kept = (d["checks"]["label_1"] if "label_1" in (d.get("checks") or {}) else d["board"]["layouts"]["label_1"]["checks"])[0]
    had, handed = next(iter(kept["start"].values()))["attributes"], kept["steps"][1]["vars"]
    said = re.compile(r"\[text, \d+ characters\]")
    assert had["device_class"] == "door" and had["unit_of_measurement"] == "°C" and had["agenda"][0]["at"] == "2026-05-04 09:00:00" and said.fullmatch(had["agenda"][0]["what"]), had
    # (... and what it was before that, and what set it off)
    led = next(iter(kept["start"].values()))
    assert led["was"][0][:2] == [600000, "open"] and said.fullmatch(led["was"][0][2]["agenda"]) and said.fullmatch(led["was"][1][1]) and led["was"][1][2:] == [None, 900000, 0, None], led
    assert led["unkept"] == ["entity_picture"] and led["ran"][0][0] == 5000 and said.fullmatch(led["ran"][0][1]), led
    assert said.fullmatch(led["ran"][0][2]["vars"]["say"]) and led["ran"][0][2]["vars"]["n"] == 3 and led["ran"][0][2]["steps"][0][:2] == ["sequence/0", 5000], led
    assert said.fullmatch(handed["room"]) and handed["of"] == door and handed["n"] == 3, handed


async def test_anonymised_icons_stay_as_they_are(hass: HomeAssistant, hass_ws_client) -> None:
    """0.16.2: an icon names a picture: an area called Garage doesn't make mdi:garage-lock a stand-in."""
    home = await _home(hass)
    ar.async_get(hass).async_create("Garage")
    ws = await hass_ws_client(hass)
    snap = {"fmt": 1, "members": ["script.x"], "items": {"script.x": {"dom": "script", "id": "x", "name": "Garage", "cfg": {"alias": "Garage", "icon": "mdi:garage-lock", "sequence": []}}}, "devices": {}, "layout": None}
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    cfg = res["result"]["snapshot_now"]["items"]
    cfg = next(iter(cfg.values()))["cfg"]
    assert cfg["icon"] == "mdi:garage-lock" and cfg["alias"] != "Garage", cfg


async def test_anonymised_redacts_numeric_pii_and_codes(hass: HomeAssistant, hass_ws_client) -> None:
    """0.18.3: anonymised diagnostics redact sensitive keys even when their values are numbers (GPS lat/lon, numeric PIN/code)."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({
        "type": "functions_board/set_checks",
        "label": home["label"],
        "checks": [{
            "id": "k_gps", "name": "Location check", "at": 0,
            "start": {"person.bramblewood_sam": {"state": "home", "attributes": {"latitude": 42.9634, "longitude": -85.6681, "gps_accuracy": 15, "battery_level": 88}}},
            "items": [], "steps": [{"op": "next"}], "answers": [], "expect": [{"k": "state", "id": "person.bramblewood_sam", "state": "home"}],
        }],
    })
    assert (await ws.receive_json())["success"]
    snap = _snapshot(home)
    snap["items"]["automation.bramblewood_left_open"]["cfg"]["actions"].append(
        {"action": "alarm_control_panel.alarm_disarm", "data": {"code": 9876, "pin": "5432", "brightness": 180}}
    )
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    dump = json.dumps(res["result"])
    # (0.37.1) looked for where they were put: the file's own times (when it was made, since when templates were
    # watched) are numbers too, and a four-digit canary can turn up in one of them by chance
    put = json.dumps({"checks": res["result"].get("checks"), "snapshot": res["result"].get("snapshot_now")})
    assert "[redacted]" in put, put[:600]
    for leaked in ("42.9634", "-85.6681", "9876", "5432"):
        assert leaked not in put, (leaked, put[:600])
    # non-sensitive numbers stay intact
    assert "180" in dump and "88" in dump


async def test_anonymised_redacts_whatever_a_secret_key_holds(hass: HomeAssistant, hass_ws_client) -> None:
    """0.36.6 (D29): under a key that holds secrets, a dict or a list is redacted whole, not walked key by key (where
    the keys inside don't say they're secret)."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    snap = _snapshot(home)
    snap["items"]["automation.bramblewood_left_open"]["cfg"]["actions"].append(
        {"action": "rest_command.ping", "data": {"credentials": {"u": "canary-user-7731", "p": "canary-pass-7731"}, "password": ["canary-list-7731"], "auth": {"x": 7731}, "brightness": 180}}
    )
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    dump = json.dumps(res["result"])
    assert not _has(dump, "7731"), dump[:600]
    assert "180" in dump


async def test_anonymiser_case_insensitive_and_structural_label_safe(hass: HomeAssistant, hass_ws_client) -> None:
    """Phase 2: mixed-case names are redacted case-insensitively, and structural label IDs ('mode', 'on') don't corrupt keys."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    # Create a label with a structural-word ID ("mode") and a mixed-case device ("Bramblewood Heater")
    other = MockConfigEntry(domain="demo", title="Heater hub")
    other.add_to_hass(hass)
    dr.async_get(hass).async_get_or_create(config_entry_id=other.entry_id, identifiers={("demo", "heater-1")}, name="Bramblewood Heater")
    await ws.send_json_auto_id({"type": "functions_board/set_functions", "functions": ["mode", home["label"]]})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({"type": "functions_board/set_layout", "label": "mode", "layout": {"nodes": {"light.bramblewood_lamp": {"x": 1, "y": 2}}}})
    assert (await ws.receive_json())["success"]
    await ws.send_json_auto_id({
        "type": "functions_board/set_checks",
        "label": "mode",
        "checks": [{"id": "c1", "name": "Heater check", "at": 0, "steps": [{"op": "mqtt", "topic": "home/bramblewood/heater"}], "expect": [{"k": "ran", "id": "automation.bramblewood_heater"}]}],
    })
    assert (await ws.receive_json())["success"]
    snap = _snapshot(home)
    snap["items"]["automation.bramblewood_left_open"]["cfg"]["conditions"].append(
        {"condition": "template", "value_template": "{{ 'bramblewood heater' in state_attr('light.bramblewood_lamp', 'note') }}"}
    )
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": "mode", "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    d = res["result"]
    dump = json.dumps(d)
    assert "bramblewood" not in dump.lower(), dump
    assert "mode" not in d["board"]["functions"] and "mode" not in d["board"]["layouts"] and "mode" not in d["checks"]
    assert d["function"].startswith("label_")
    # Structural keys/values ("mode": "single") must NOT be corrupted by a label named "mode"
    cfg = next(iter(d["snapshot_now"]["items"].values()))["cfg"]
    assert cfg["mode"] == "single"


async def test_anonymiser_keeps_home_assistants_own_words(hass: HomeAssistant, hass_ws_client) -> None:
    """0.16.2 an entity Home Assistant named "Temperature", "Motion" or "Battery" (its device class's name) doesn't turn
    attribute: temperature, a device trigger's type: motion or a template's 'battery' into stand-ins: the shape stays.
    A name that isn't one of Home Assistant's words is still found whatever its case."""
    home = await _home(hass)
    reg = er.async_get(hass)
    for dom, uid, obj, name, dc in (("sensor", "t1", "porch_temperature", "Temperature", "temperature"), ("binary_sensor", "m1", "porch_motion", "Motion", "motion"),
                                    ("sensor", "b1", "porch_battery", "Battery", "battery"), ("sensor", "e1", "porch_elderflower", "Elderflower", None)):
        e = reg.async_get_or_create(dom, "demo", uid, suggested_object_id=obj, original_name=name, device_id=home["device"])
        hass.states.async_set(e.entity_id, "1", {"device_class": dc} if dc else {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    snap = {"members": [], "items": {"automation.porch": {"dom": "automation", "id": "1", "name": "Porch", "cfg": {
        "id": "1", "alias": "Temperature watch", "mode": "single",
        "triggers": [{"trigger": "device", "domain": "binary_sensor", "type": "motion", "device_id": home["device"]},
                     {"trigger": "numeric_state", "entity_id": "climate.porch", "attribute": "temperature", "above": 20}],
        "conditions": [{"condition": "template", "value_template": "{{ states.sensor | selectattr('attributes.device_class', 'eq', 'battery') | list | count > 0 and 'elderflower' != 'x' }}"}],
        "actions": [{"action": "climate.set_temperature", "data": {"temperature": 21}}]}}}}
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    cfg = next(iter(res["result"]["snapshot_now"]["items"].values()))["cfg"]
    assert cfg["triggers"][0]["type"] == "motion" and cfg["triggers"][1]["attribute"] == "temperature", cfg["triggers"]
    assert "temperature" in cfg["actions"][0]["data"], cfg["actions"]
    tpl = cfg["conditions"][0]["value_template"]
    assert "'battery'" in tpl and "'attributes.device_class'" in tpl, tpl
    # the names themselves still go: written as named, and a word of no one else's in any case
    assert "Temperature" not in cfg["alias"] and "elderflower" not in tpl.lower(), (cfg["alias"], tpl)


async def test_anonymiser_covers_states_dot_compressed_ipv6_rtsps_and_recipe_secrets(hass: HomeAssistant, hass_ws_client) -> None:
    """0.20.0 anonymise=True replaces states.<dom>.<obj>, compressed :: IPv6, rtsps:// URLs, and secrets/SSIDs inside builder recipes."""
    home = await _home(hass)
    reg = er.async_get(hass)
    p = reg.async_get_or_create("person", "demo", "p_short", suggested_object_id="elspeth", original_name="Resident")
    hass.states.async_set(p.entity_id, "home")
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({
        "type": "functions_board/set_layout",
        "label": home["label"],
        "layout": {
            "builders": {
                "automation.a": {
                    "kind": "auto_left_open",
                    "spec": {
                        "then": [{"action": "alarm_control_panel.alarm_disarm", "data": {"code": "9876"}}],
                        "conds": [{"kind": "attr", "id": "sensor.wifi", "attr": "ssid", "value": "SecretHomeWiFi"}],
                    },
                },
            },
        },
    })
    assert (await ws.receive_json())["success"]
    snap = {"members": [], "items": {"automation.a": {"dom": "automation", "id": "1", "name": "A", "cfg": {
        "alias": "Check",
        "conditions": [
            {"condition": "template", "value_template": "{{ states.person.elspeth.state == 'home' and states.person['elspeth'].state == 'home' }}"},
            {"condition": "template", "value_template": "{{ 'Cam rtsps://cam.local:7441/abc on fe80::1a2b:3c4d at 12:30:00' }}"},
        ],
        "actions": [],
    }}}}
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    dump = json.dumps(res["result"])
    assert "elspeth" not in dump.lower(), dump
    assert not _has(dump, "9876") and "secrethomewifi" not in dump.lower(), dump
    assert "rtsps://" not in dump and "fe80::" not in dump, dump
    assert "12:30:00" in dump, dump


async def test_home_assistants_own_download_is_anonymised(hass: HomeAssistant, hass_ws_client) -> None:
    """B1: Home Assistant's own Download diagnostics can't ask, so it's always anonymised, and says where the choice is."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    await _fill(hass, ws, home)
    from custom_components.functions_board.diagnostics import async_get_config_entry_diagnostics  # noqa: PLC0415

    entry = hass.config_entries.async_entries("functions_board")[0]
    d = await async_get_config_entry_diagnostics(hass, entry)
    dump = json.dumps(d)
    assert _leaks(dump) == [], [dump[max(0, i - 160) : i + 60] for i in [dump.lower().find(MARK.lower())]]
    assert d["about"]["anonymised"] is True and "About dialog" in d["about"]["note"]
    assert "snapshot_now" not in d and "version_snapshots" not in d


async def test_real_names_are_a_choice_and_there_is_no_default(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token) -> None:
    """B1: with real names everything is there; leaving the choice out is refused; non-admins are refused."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    vid = await _fill(hass, ws, home)
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": False, "label": home["label"], "version_ids": [vid]})
    res = await ws.receive_json()
    dump = json.dumps(res["result"])
    assert MARK in dump.lower() and NOTE in dump and res["result"]["about"]["anonymised"] is False
    await ws.send_json_auto_id({"type": "functions_board/diagnostics"})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "invalid_format"
    ro = await hass_ws_client(hass, hass_read_only_access_token)
    await ro.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True})
    res = await ro.receive_json()
    assert not res["success"] and res["error"]["code"] == "unauthorized"


async def test_the_log_never_holds_what_the_board_keeps(hass: HomeAssistant, hass_ws_client, caplog: pytest.LogCaptureFixture) -> None:
    """B2: every command run at debug level; the board's notes, layouts and snapshots never reach the log."""
    caplog.set_level(logging.DEBUG)
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    vid = await _fill(hass, ws, home)
    for msg in (
        {"type": "functions_board/get"},
        {"type": "functions_board/versions", "label": home["label"]},
        {"type": "functions_board/version_get", "label": home["label"], "version_id": vid},
        {"type": "functions_board/version_edit", "label": home["label"], "version_id": vid, "desc": NOTE + " again"},
        {"type": "functions_board/diagnostics", "anonymise": False, "label": home["label"], "snapshot": _snapshot(home)},
        {"type": "functions_board/nodered_keep", "slug": "a0d7b954_nodered", "groups": [{"id": "g", "tab": "t", "tabLabel": "Bramblewood flows", "name": NOTE, "size": 1, "trig": [home["door"]], "read": [], "change": [], "calls": [], "events": []}]},
        {"type": "functions_board/version_delete", "label": home["label"], "version_id": vid},
    ):
        await ws.send_json_auto_id(msg)
        await ws.receive_json()
    ours = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("custom_components.functions_board"))
    assert NOTE not in ours and "Bramblewood before winter" not in ours and "bramble.example.org" not in ours, ours[:500]


# ---------- A5: the Python side has no way to reach the network ----------
import ast  # noqa: E402
from pathlib import Path  # noqa: E402

INTEGRATION = Path(__file__).resolve().parents[2] / "custom_components" / "functions_board"
BANNED_MODULES = (
    "aiohttp", "requests", "httpx", "urllib", "urllib3", "http.client", "socket", "ssl", "smtplib", "ftplib",
    "telnetlib", "websockets", "paho", "zeroconf", "dns", "aiodns",
    "homeassistant.helpers.aiohttp_client", "homeassistant.helpers.httpx_client", "homeassistant.components.cloud",
    "homeassistant.components.network", "homeassistant.components.webhook", "homeassistant.components.mqtt",
)
# (0.39.0, the maintainer's word: keep a record of the MQTT messages that start automations) the one exception: listening, through Home
# Assistant's own MQTT, in the one file that does it. Never sending
LISTENS = ("heard.py: homeassistant.components.mqtt", "heard.py: homeassistant.components.mqtt.async_subscribe")
# (0.39.0b16) the sandbox's process: Home Assistant's own code for messages on MQTT and webhooks runs in it, with every kind of socket taken
# away before any of it is loaded. These of its files run there and nowhere else (the check below); the rest of bench/ is held as all is
SEALED = {f"bench/{x}.py" for x in ("calls", "child", "clock", "drafts", "feeds", "home", "mqtt", "play", "record", "things", "triggers", "turns", "underway", "unsure", "zwave")}
INSIDE = ("homeassistant.components.mqtt", "homeassistant.components.webhook")
BANNED_CALLS = ("open_connection", "create_connection", "start_server", "async_get_clientsession", "get_async_client", "async_create_clientsession")


def _imports_and_calls() -> tuple[list[str], list[str]]:
    mods, calls = [], []
    for py in sorted(INTEGRATION.rglob("*.py")):
        name = py.relative_to(INTEGRATION).as_posix()
        tree = ast.parse(py.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                mods += [f"{name}: {a.name}" for a in node.names]
            elif isinstance(node, ast.ImportFrom):
                base = "." * node.level + (node.module or "")
                mods.append(f"{name}: {base}")
                mods += [f"{name}: {base}.{a.name}" for a in node.names]
            elif isinstance(node, ast.Attribute) and node.attr in BANNED_CALLS:
                calls.append(f"{name}: .{node.attr}")
            elif isinstance(node, ast.Name) and node.id in BANNED_CALLS:
                calls.append(f"{name}: {node.id}")
    return mods, calls


def test_python_imports_nothing_that_reaches_the_network() -> None:
    """A5: no HTTP client, socket, mail, DNS or cloud module, and none of Home Assistant's web sessions."""
    mods, calls = _imports_and_calls()
    assert len(mods) > 20  # the walk found the imports
    of = lambda m, names: any(m.split(": ", 1)[1] == b or m.split(": ", 1)[1].startswith(b + ".") for b in names)  # noqa: E731
    bad = [m for m in mods if m not in LISTENS and of(m, BANNED_MODULES) and not (m.split(":")[0] in SEALED and of(m, INSIDE))]
    # (the one that takes the sockets away names them)
    assert bad == ["bench/child.py: socket"] and calls == [], (bad, calls)
    assert not re.search(r"async_publish|\bpublish\(", (INTEGRATION / "heard.py").read_text(encoding="utf-8"))


def test_what_runs_sealed_runs_nowhere_else() -> None:
    """A5 (0.39.0b16): what of the sandbox may load Home Assistant's MQTT is loaded by its own process alone, after that has no socket left."""
    there = {p.relative_to(INTEGRATION).as_posix() for p in (INTEGRATION / "bench").glob("*.py")}
    out_here = {"bench/__init__.py", "bench/host.py", "bench/home_of.py", "bench/marks.py", "bench/given.py"}
    assert there == SEALED | out_here
    mods, _ = _imports_and_calls()
    sealed = {f[6:-3] for f in SEALED}
    reached = [m for m in mods if m.split(":")[0] not in SEALED and set(re.split(r"[ .:]+", m.split(": ", 1)[1])) & sealed and (m.startswith("bench/") or "bench" in m.split(": ", 1)[1])]
    assert reached == [], reached
    with pytest.raises(ImportError, match="no other"):
        importlib.import_module("custom_components.functions_board.bench.clock")
    main = (INTEGRATION / "bench" / "child.py").read_text(encoding="utf-8").partition("def main()")[2]
    assert main.index("_seal()") < main.index("import home") and "homeassistant" not in main.partition("_seal()")[0]


def test_manifest_keeps_it_local() -> None:
    """A5: no Python packages to install, only the four parts of Home Assistant it needs, nothing it discovers."""
    m = json.loads((INTEGRATION / "manifest.json").read_text(encoding="utf-8"))
    assert m["requirements"] == []
    assert sorted(m["dependencies"]) == ["frontend", "http", "panel_custom", "websocket_api"]
    # (0.39.0) parts of Home Assistant itself, on this computer, used when they are there: its recorder (the events it kept are
    # read from it: pastevents.py), its MQTT client (listened to, never published with: heard.py, and the check above), and the
    # traces it holds in memory (traces.py). (0.39.0b16) Its blueprints are loaded by the sandbox's own process alone, as automations need
    # them (bench/home.py), and so is what tells a schedule's turns there (bench/feeds.py). hassfest wants each named
    assert m.get("after_dependencies", []) == ["blueprint", "mqtt", "recorder", "schedule", "trace"]
    assert m["iot_class"] == "calculated"
    assert not {"zeroconf", "ssdp", "dhcp", "usb", "bluetooth", "mqtt", "homekit", "cloud"} & set(m)


async def test_anonymiser_covers_credentials_in_urls_and_free_text(hass: HomeAssistant, hass_ws_client) -> None:
    """0.37.3: a user name and password inside a URL, and a person's words in a message, never leave anonymised."""
    home = await _home(hass)
    ws = await hass_ws_client(hass)
    snap = {"members": [], "items": {"automation.a": {"dom": "automation", "id": "1", "name": "A", "cfg": {
        "alias": "Camera",
        "triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}],
        "actions": [
            {"action": "rest_command.ping", "data": {"url": "http://canaryuser:canarypass@cam-canary.example.org:8080/snap.jpg"}},
            {"action": "notify.notify", "data": {"title": "Door", "message": "Call Wilhelmina on 555-0142, the code is 4417"}},
            {"action": "shell_command.x", "data": {"cmd": "curl https://tok:canarytoken9@api.canary-host.net/v1"}},
        ],
    }}}}
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": True, "label": home["label"], "snapshot": snap})
    res = await ws.receive_json()
    assert res["success"], res
    dump = json.dumps(res["result"])
    for canary in ("canaryuser", "canarypass", "cam-canary", "canarytoken9", "canary-host", "wilhelmina", "555-0142"):
        assert canary not in dump.lower(), (canary, dump)
    assert not _has(dump, "4417"), dump
