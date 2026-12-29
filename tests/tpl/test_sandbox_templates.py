"""A template asked for by the sandbox gives what it gives in a home that is as the sandbox has it (0.39.0b12).

Home Assistant's own core renders each template twice: as it is written, in a home whose states are S; and as the sandbox asks for it
(lib/sandbox/render.js, render.py), in a home where every one of those entities is something else, with S handed to it. Both have to come to
the same. Until this, no comparison with Home Assistant had a template in it: select('is_state', 'on') read the real home, and nothing
noticed.
"""

from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import subprocess

from freezegun.api import FrozenDateTimeFactory
import pytest

from custom_components.functions_board.render import Renderer
from homeassistant.core import HomeAssistant
from homeassistant.helpers import template
from homeassistant.util import dt as dt_util

ROOT = Path(__file__).resolve().parents[2]
# the sandbox's states, each with what the real home has instead
S = {
    "light.hall": ("on", {"brightness": 120, "friendly_name": "Hall"}, "off", {"friendly_name": "Hall"}),
    "light.porch": ("off", {"friendly_name": "Porch"}, "on", {"brightness": 9, "friendly_name": "Porch"}),
    "sensor.temp": ("21.5", {"unit_of_measurement": "°C", "friendly_name": "Temp"}, "3", {"friendly_name": "Temp"}),
    "binary_sensor.door": ("on", {"device_class": "door", "friendly_name": "Door"}, "off", {"device_class": "door", "friendly_name": "Door"}),
    "binary_sensor.window": ("unavailable", {"friendly_name": "Window"}, "on", {"friendly_name": "Window"}),
    "input_select.mode": ("away", {"options": ["home", "away"], "friendly_name": "Mode"}, "home", {"options": ["home", "away"], "friendly_name": "Mode"}),
}
TEMPLATES = [
    "{{ states('sensor.temp') | float(0) > 20 }}",
    "{{ (states('sensor.temp') | float(0) * 2) | round(1) }}",
    "{{ is_state('light.hall', 'on') and not is_state('light.porch', ['on', 'unknown']) }}",
    "{{ state_attr('light.hall', 'brightness') | int(0) + 1 }}",
    "{{ state_attr('light.porch', 'brightness') is none }}",
    "{{ states.light.hall.state }} {{ states.light.hall.attributes.brightness }} {{ states.sensor.temp.name }}",
    "{{ states['binary_sensor.door'].state }}",
    "{{ has_value('binary_sensor.window') }}",
    "{{ ['light.hall', 'light.porch'] | select('is_state', 'on') | list }}",
    "{{ ['light.hall', 'light.porch', 'binary_sensor.door'] | reject('is_state', 'on') | list | count }}",
    "{{ ['light.hall', 'light.porch'] | map('states') | list }}",
    "{{ ['light.hall', 'light.porch'] | map('state_attr', 'brightness') | list }}",
    "{{ ['sensor.temp', 'binary_sensor.window'] | select('has_value') | list }}",
    "{{ [{'e': 'light.hall'}, {'e': 'light.porch'}] | selectattr('e', 'is_state', 'on') | map(attribute='e') | list }}",
    "{{ states.light | selectattr('state', 'eq', 'on') | map(attribute='entity_id') | list }}",
    "{{ expand('light.hall', 'light.porch') | selectattr('state', 'eq', 'on') | map(attribute='name') | list }}",
    "{{ 'light.hall' is is_state('on') }}",
    "{{ 'sensor.temp' | states | float(0) }}",
    "{% set x = 'light.hall' %}{{ states(x) }}",
    "{% set ns = namespace(n=0) %}{% for e in ['light.hall', 'light.porch'] %}{% if is_state(e, 'on') %}{% set ns.n = ns.n + 1 %}{% endif %}{% endfor %}{{ ns.n }}",
    "{{ now().hour }}:{{ now().minute }} {{ now() > today_at('06:30') }}",
    "{{ who }} {{ trigger.to_state.state }} {{ trigger.to_state.attributes.level | int(0) + n }}",
    "{{ {'a': states('sensor.temp') | float, 'b': [1, who]} }}",
    "{{ iif(is_state('input_select.mode', 'away'), 'gone', 'here') }}",
    "{{ states('sensor.nothing_here') }} {{ is_state('sensor.nothing_here', 'on') }}",
]
VARS = {"who": "me", "n": 2, "trigger": {"platform": "state", "to_state": {"state": "warm", "attributes": {"level": 4}}}}


@pytest.fixture(name="asked")
def asked_fixture(tmp_path: Path) -> list[dict]:
    """What the sandbox asks for, for each template."""
    when = "2027-01-04T09:15:00+00:00"
    states = {k: {"state": s, "attributes": a, "last_changed": when, "last_updated": when} for k, (s, a, _x, _y) in S.items()}
    for name, what in (("in", [{"t": t, "vars": VARS} for t in TEMPLATES]), ("states", states), ("changed", list(S))):
        (tmp_path / f"{name}.json").write_text(json.dumps(what), encoding="utf-8")
    args = ["node", str(ROOT / "tests" / "tpl" / "rewrite.js"), *(str(tmp_path / f"{n}.json") for n in ("in", "states", "changed")), str(int(datetime.fromisoformat(when).timestamp() * 1000))]
    return json.loads(subprocess.run(args, capture_output=True, text=True, check=True, timeout=60).stdout)


async def test_as_in_a_home_that_is_so(hass: HomeAssistant, asked: list[dict], freezer: FrozenDateTimeFactory) -> None:
    """As written where the home is as the sandbox has it, and as asked where it is not: the same."""
    await hass.config.async_set_time_zone("UTC")
    freezer.move_to("2027-01-04T09:15:00+00:00")
    for k, (state, attrs, _s, _a) in S.items():
        hass.states.async_set(k, state, attrs)
    want = [template.Template(t, hass).async_render(VARS) for t in TEMPLATES]
    freezer.move_to("2027-01-06T22:40:00+00:00")
    for k, (_s, _a, state, attrs) in S.items():
        hass.states.async_set(k, state, attrs, force_update=True)
    assert dt_util.now().hour == 22
    one = Renderer(hass)
    got = await one.render(asked[0]["before"], [a["text"] for a in asked], [{"t": i, "v": a["v"]} for i, a in enumerate(asked)])
    bad = [(t, w, g) for t, w, g in zip(TEMPLATES, want, got, strict=True) if g.get("r") != w]
    assert not bad
    # (and none of these says it read the real home)
    assert not [a["t"] for a in asked if a["partly"]]
    # the test can fail: as written, in this other home, most come to something else
    now = [template.Template(t, hass).async_render(VARS) for t in TEMPLATES]
    assert sum(a != b for a, b in zip(now, want, strict=True)) > 15
