"""What a light comes to when it is told to turn on so (0.39.0b15, and all of it after): the sandbox beside Home Assistant's own light
service, on a light of every kind that is exactly what it was told. Two outside audits found percentages one step apart, a white level that
won over a brightness, and a color told in one way of three: enough to start something in the one and not in the other.
"""

from __future__ import annotations

import json
import subprocess
from unittest.mock import patch

import pytest
import voluptuous as vol
from homeassistant.components.light import ColorMode, LightEntity, LightEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_component import EntityComponent
from homeassistant.setup import async_setup_component
from homeassistant.util.color import COLORS
from test_diff import ROOT


class Lamp(LightEntity):
    """A light that is at once what it was told to be, in the way it was told."""

    _attr_should_poll = False
    _attr_supported_features = LightEntityFeature.EFFECT
    _attr_effect_list = ["rainbow", "off"]

    def __init__(self) -> None:
        self.entity_id = "light.lamp"
        self.be(("rgb", "white"))

    def be(self, modes: tuple[str, ...], on: bool = True, brightness: int = 20) -> None:
        """Begin again, as a light of these modes."""
        self._attr_supported_color_modes = {ColorMode(m) for m in modes}
        self._attr_is_on = on
        self._attr_brightness = brightness
        self._attr_effect = None
        self._attr_color_mode = ColorMode(modes[0])
        self._attr_min_color_temp_kelvin, self._attr_max_color_temp_kelvin = 2000, 6500
        for k, v in FIRST.items():
            setattr(self, "_attr_" + k, v)
        for name in ("supported_color_modes", "color_mode", "brightness", "effect", *(k for k in FIRST if k != "color_temp_kelvin")):
            self.__dict__.pop(name, None)

    async def async_turn_on(self, **kw) -> None:
        self._attr_is_on = True
        self._attr_brightness = kw.get("brightness", self._attr_brightness)
        self._attr_effect = kw.get("effect", self._attr_effect)
        for k in FIRST:
            if k in kw:
                setattr(self, "_attr_" + k, kw[k])
                self._attr_color_mode = ColorMode(k.removesuffix("_color").removesuffix("_kelvin"))
        if "white" in kw:
            self._attr_color_mode = ColorMode.WHITE
            self._attr_brightness = kw["white"]
        self.async_write_ha_state()

    async def async_turn_off(self, **kw) -> None:
        self._attr_is_on = False
        self.async_write_ha_state()


FIRST = {"rgb_color": (1, 2, 3), "rgbw_color": (1, 2, 3, 4), "rgbww_color": (1, 2, 3, 4, 5), "hs_color": (12.0, 34.0), "xy_color": (0.4, 0.3), "color_temp_kelvin": 3000}
RW = ("rgb", "white")
LIGHTS = [RW, ("rgb",), ("hs",), ("xy",), ("rgbw",), ("rgbww",), ("color_temp",), ("color_temp", "rgb"), ("color_temp", "hs"), ("color_temp", "xy"), ("color_temp", "rgbww"), ("color_temp", "rgbw"), ("hs", "white"), ("brightness",), ("onoff",)]
RGB = [[255, 0, 0], [0, 0, 0], [255, 255, 255], [50, 0, 0], [0, 200, 1], [12, 34, 56], [200, 180, 90], [1, 1, 2], [128, 64, 200]]
SAID = (
    [{"rgb_color": c} for c in RGB]
    + [{"rgbw_color": [*c, w]} for c in RGB[:6] for w in (0, 77, 255)]
    + [{"rgbww_color": [*c, *w]} for c in RGB[:6] for w in ((0, 0), (77, 10), (255, 255))]
    + [{"hs_color": c} for c in ([0, 100], [359.9, 1], [120, 50.5], [240, 0], [33.333, 66.666], [360, 100])]
    + [{"xy_color": c} for c in ([0.701, 0.299], [0.3127, 0.329], [0.15, 0.06], [0, 0], [0.1, 0.8], [0.123456789, 0.4])]
    + [{"color_temp_kelvin": k} for k in (1000, 2000, 2700, 4000.9, 6500, 9000)]
    + [{"color_name": "red"}, {"color_name": "Dark Red"}, {"color_name": "nothing like it"}, {"effect": "rainbow"}, {}]
    + [{"white": w, **b} for w in (True, 0, 10, 90, 200, 255, 90.9) for b in ({}, {"brightness_pct": 50}, {"brightness": 0}, {"brightness": 200}, {"brightness_step": 5}, {"brightness_step_pct": -100}, {"brightness": 107.6})]
    + [{"color_name": "red", "brightness": 128}, {"rgb_color": [255, 0, 0], "brightness": 0}, {"color_temp_kelvin": 3000, "brightness": 99}, {"brightness": "107"}, {"brightness": True}, {"brightness": 300}, {"brightness_pct": "33.3"}]
)
# what the service refuses: a value of another kind, one out of what there is, two colors at once
BAD = [
    {"brightness": "107.6"}, {"brightness": "bright"}, {"brightness_pct": 101}, {"brightness_pct": -1}, {"brightness": 10, "brightness_pct": 10}, {"brightness_step": "x"},
    {"rgb_color": [1, 2]}, {"rgb_color": [1, 2, 256]}, {"rgb_color": "red"}, {"hs_color": [361, 1]}, {"xy_color": [0.5, 1.1]}, {"white": 10, "color_name": "red"}, {"color_temp_kelvin": -1}, {"color_name": "red", "rgb_color": [1, 2, 3]},
]
CASES = (
    [(RW, 20, True, {"brightness_pct": n}) for n in range(101)]
    + [(RW, 20, True, {"brightness_pct": n / 7}) for n in range(0, 700, 13)]
    + [(RW, b, True, {"brightness_step_pct": n}) for b in (1, 20, 77, 127, 128, 200, 255) for n in (-100, -50, -25, -10.4, -1, 0.5, 1, 10, 25, 33, 50.5, 150)]
    + [(RW, b, True, {"brightness_step": n}) for b in (1, 20, 128, 250) for n in (-300, -255, -20, -7.9, -1, -0.5, 0.9, 1, 20, 107.6, 255)]
    + [(RW, 20, False, {"brightness_step_pct": 10}), (RW, 20, False, {"brightness_step": 10})]
    + [(RW, 20, True, {"color_name": n}) for n in COLORS]
    + [(m, 20, True, d) for m in LIGHTS for d in SAID]
)
JS = """
const L = require('./tests/lib/board-lib'), cases = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(cases.map(([st, d]) => {
  const no = L.sbxRefuse('light', 'turn_on', st, d, 'Lamp');
  if (no) return ['refused', no.cfg];
  const [s, a, more] = L.sbxEffect('light', 'turn_on', st, d, '');
  return [s, s === 'off' ? null : Object.assign({}, st.attributes, a), (more && more.vague) || []];
})));
"""


def _node(js: str, data: list) -> list:
    """What the sandbox makes of it."""
    return json.loads(subprocess.run(["node", "-e", js], cwd=ROOT, input=json.dumps(data), capture_output=True, text=True, check=True).stdout)


async def _lamp(hass: HomeAssistant) -> Lamp:
    assert await async_setup_component(hass, "light", {})
    lamp = Lamp()
    comp: EntityComponent = hass.data["light"]
    await comp.async_add_entities([lamp])
    return lamp


def _plain(attrs: dict) -> dict:
    """A light's attributes as they are read."""
    return json.loads(json.dumps(dict(attrs), default=list))


async def test_lights(hass: HomeAssistant) -> None:
    """All a light can be told, on a light of every kind: what it is then, in each way it tells it."""
    lamp, begun, theirs = await _lamp(hass), [], []
    for modes, b, on, data in CASES:
        lamp.be(modes, on, b)
        lamp.async_write_ha_state()
        st = hass.states.get("light.lamp")
        begun.append([{"state": st.state, "attributes": _plain(st.attributes)}, data])
        await hass.services.async_call("light", "turn_on", {"entity_id": "light.lamp", **data}, blocking=True)
        st = hass.states.get("light.lamp")
        theirs.append([st.state, None if st.state == "off" else _plain(st.attributes)])
    off = []
    for case, there, (state, attrs, vague) in zip(CASES, theirs, _node(JS, begun), strict=True):
        if [state, attrs] != there:
            wrong = {k: (there[1].get(k), attrs.get(k)) for k in {*there[1], *attrs} if there[1].get(k) != attrs.get(k)} if attrs and there[1] else {"state": (there, state)}
            # (what it says it can't know is all it may have otherwise)
            if not set(wrong) <= set(vague):
                off.append((case, wrong, vague))
    assert not off, (len(off), off[:10])


async def test_what_it_refuses(hass: HomeAssistant) -> None:
    """What the service doesn't take stops the run, there and here."""
    await _lamp(hass)
    st = hass.states.get("light.lamp")
    for data in BAD:
        with pytest.raises(vol.Invalid):
            await hass.services.async_call("light", "turn_on", {"entity_id": "light.lamp", **data}, blocking=True)
    assert _node(JS, [[{"state": st.state, "attributes": _plain(st.attributes)}, d] for d in BAD]) == [["refused", True]] * len(BAD)


CHAIN = """
const L = require('./tests/lib/board-lib'), [autos, pct] = JSON.parse(require('fs').readFileSync(0, 'utf8')), S = (state, attributes = {}) => ({ state, attributes });
(async () => {
  const items = Object.entries(autos).map(([k, cfg]) => ({ id: 'automation.' + k, cfg }));
  const e = new L.Sandbox({ states: { 'light.lamp': S('on', { brightness: 20 }), 'binary_sensor.motion': S('off'), 'input_boolean.pump': S('off'), 'automation.dim': S('on'), 'automation.pump': S('on') }, items, now: Date.parse('2026-01-12T17:00:00Z'), tz: 'UTC',
    tpl: async () => ({ ok: false, err: '' }), resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => '', ask: async () => false });
  await e.start(); await e.setState('binary_sensor.motion', 'on', null, null, true); await e.advance(2000);
  console.log(JSON.stringify([e.get('light.lamp').attributes.brightness, e.get('input_boolean.pump').state]));
})();
"""


async def test_what_a_percentage_starts(hass: HomeAssistant) -> None:
    """Motion asks for so many percent, and something else starts above just that many."""
    await _lamp(hass)
    assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"pump": {}}})
    for pct in (30, 50, 70, 90):
        autos = {
            "dim": {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.motion", "to": "on"}], "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.lamp"}, "data": {"brightness_pct": pct}}]},
            "pump": {"triggers": [{"trigger": "light.brightness_crossed_threshold", "target": {"entity_id": "light.lamp"}, "options": {"threshold": {"type": "above", "value": {"number": pct}}}}], "actions": [{"action": "input_boolean.turn_on", "target": {"entity_id": "input_boolean.pump"}}]},
        }
        ours = _node(CHAIN, [autos, pct])
        hass.states.async_set("binary_sensor.motion", "off")
        await hass.services.async_call("light", "turn_on", {"entity_id": "light.lamp", "brightness": 20}, blocking=True)
        await hass.services.async_call("input_boolean", "turn_off", {"entity_id": "input_boolean.pump"}, blocking=True)
        if pct == 30:
            assert await async_setup_component(hass, "automation", {"automation": []})
        with patch("homeassistant.config.async_hass_config_yaml", return_value={"automation": [dict(c, id=k, alias=k) for k, c in autos.items()]}):
            await hass.services.async_call("automation", "reload", blocking=True)
        await hass.async_block_till_done()
        hass.states.async_set("binary_sensor.motion", "on")
        await hass.async_block_till_done()
        assert [hass.states.get("light.lamp").attributes["brightness"], hass.states.get("input_boolean.pump").state] == ours, pct
