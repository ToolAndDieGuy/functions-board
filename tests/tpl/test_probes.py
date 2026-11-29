"""Template Studio (0.17.0) held to Home Assistant's own core.

- The trees the Node tests explain (parsed.json) are the ones Home Assistant's Jinja makes now.
- Every value the studio shows comes from a render of the step's own text, after the statements before it: here each
  corpus template's probes are rendered by Home Assistant with a small home's states, every one comes back, a step's
  value is the same rendered with the others or alone, and the values are the template's own (checked by hand).
"""

from __future__ import annotations

import json
from pathlib import Path
import subprocess

from homeassistant.core import HomeAssistant
from homeassistant.helpers import template

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def _probes() -> dict:
    out = subprocess.run(["node", str(HERE / "probes.js")], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def _render(hass: HomeAssistant, text: str) -> str:
    return template.Template(text, hass).async_render(parse_result=False)


def _read(text: str, marks: list[str]) -> dict:
    a, b = text.rfind(marks[0]), text.rfind(marks[1])
    assert a >= 0 and b > a, text
    return json.loads(text[a + len(marks[0]):b])


async def test_parsed_fixtures_are_home_assistants() -> None:
    import importlib.util

    spec = importlib.util.spec_from_file_location("make_parsed", HERE / "make_parsed.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.build() == (HERE / "parsed.json").read_text(encoding="utf-8"), "run venv314/bin/python tests/tpl/make_parsed.py"


async def test_every_value_comes_back_and_is_the_templates_own(hass: HomeAssistant) -> None:
    hass.states.async_set("sensor.kitchen_temp", "21.46", {"unit_of_measurement": "°C"})
    hass.states.async_set("sensor.a", "10")
    hass.states.async_set("sensor.b", "20")
    hass.states.async_set("sensor.t", "21")
    hass.states.async_set("binary_sensor.door", "on")
    hass.states.async_set("binary_sensor.w1", "on", {"device_class": "window", "friendly_name": "Kitchen window"})
    hass.states.async_set("binary_sensor.w2", "off", {"device_class": "window", "friendly_name": "Hall window"})
    hass.states.async_set("climate.hall", "heat", {"current_temperature": 19.5})
    hass.states.async_set("light.porch", "on", {"brightness": 180, "color_mode": "brightness"})
    hass.states.async_set("input_boolean.away", "off")
    data = _probes()
    marks = data["marks"]
    values: dict[str, dict] = {}
    for key, c in data["corpus"].items():
        got: dict = {}
        for pr in c["probes"]:
            together = _read(_render(hass, pr["template"]), marks)
            assert set(together) == set(pr["ids"]), (key, together)
            for id_ in pr["ids"]:
                alone = _read(_render(hass, c["alone"][id_]), marks)
                # a value read from the clock moves between two renders: then only its kind must agree
                if "now()" in c["source"]:
                    assert alone[id_][0] == together[id_][0], (key, id_)
                else:
                    assert alone[id_] == together[id_], (key, id_)
            got.update(together)
        # every step the studio says it can show, it shows
        assert {s["id"] for s in c["steps"] if s["probe"]} == set(got), key
        values[key] = {s["code"]: got[s["id"]] for s in c["steps"] if s["id"] in got}
    v = values["number"]
    assert v["states('sensor.kitchen_temp')"] == ["str", "21.46"] and v["| float(0)"] == ["float", "21.46"] and v["| round(1)"] == ["float", "21.5"]
    # the round applies to the 2 alone: the whole is 15.0 either way here, and the 2 is 2.0
    v = values["precedence"]
    assert v["(states('sensor.a') | float(0) + states('sensor.b') | float(0)) / 2 | round(1)"] == ["float", "15.0"]
    v = values["set_after"]
    assert v["t"] == ["float", "21.0"] and v["t > 25"] == ["bool", "False"] and v["'warm' if warm else 'cool'"] == ["str", "cool"]
    v = values["selectattr"]
    assert v["| join(', ')"] == ["str", "Kitchen window"] and v["| map(attribute='name')"] == ["generator", "['Kitchen window']"]
    v = values["attrs"]
    assert v["state_attr('climate.hall', 'current_temperature')"] == ["float", "19.5"] and v["states.light.porch.attributes['color_mode']"] == ["str", "brightness"]
    v = values["if_elif"]
    assert v["is_state('binary_sensor.door', 'on')"] == ["bool", "True"]
    v = values["count_on"]
    assert v["| count"] == ["int", "0"] and v["n"] == ["int", "0"]
