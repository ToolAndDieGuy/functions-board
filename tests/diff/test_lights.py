"""What a light comes to when it is told so much brightness, or a color by name (0.39.0b15): the sandbox beside Home Assistant's own light
service, on a light that reports exactly what it was given. An outside audit found four percentages one step apart, which is enough for
"brighter than 50%" to start something in the one and not in the other.
"""

from __future__ import annotations

import json
import subprocess
from unittest.mock import patch

from homeassistant.components.light import ColorMode, LightEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_component import EntityComponent
from homeassistant.setup import async_setup_component
from homeassistant.util.color import COLORS
from test_diff import ROOT


class Lamp(LightEntity):
    """A light that is at once what it was told to be."""

    _attr_should_poll = False
    _attr_color_mode = ColorMode.RGB
    _attr_rgb_color = (1, 2, 3)

    def __init__(self) -> None:
        self.entity_id = "light.lamp"
        self._attr_supported_color_modes = {ColorMode.RGB, ColorMode.WHITE}
        self._attr_is_on = True
        self._attr_brightness = 20

    async def async_turn_on(self, **kw) -> None:
        self._attr_is_on = True
        self._attr_brightness = kw.get("white", kw.get("brightness", self._attr_brightness))
        self._attr_rgb_color = kw.get("rgb_color", self._attr_rgb_color)
        self.async_write_ha_state()

    async def async_turn_off(self, **kw) -> None:
        self._attr_is_on = False
        self.async_write_ha_state()


CASES = (
    [(20, True, {"brightness_pct": n}) for n in range(101)]
    + [(b, True, {"brightness_step_pct": n}) for b in (1, 20, 77, 127, 128, 200, 255) for n in (-100, -50, -25, -10, -1, 1, 10, 25, 33, 50)]
    + [(b, True, {"brightness_step": n}) for b in (1, 20, 128, 250) for n in (-255, -20, -1, 1, 20, 255)]
    + [(20, False, {"brightness_step_pct": 10}), (20, False, {"brightness_step": 10})]
    + [(20, True, {"color_name": n}) for n in COLORS]
    + [(20, True, {"color_name": "Dark Red"}), (20, True, {"white": 90}), (20, True, {"white": True})]
)
JS = """
const L = require('./tests/lib/board-lib'), cases = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(cases.map(([b, on, d]) => { const [s, a] = L.sbxEffect('light', 'turn_on', { state: on ? 'on' : 'off', attributes: on ? { brightness: b, rgb_color: [1, 2, 3] } : {} }, d, ''); return [s, s === 'off' ? null : a.brightness ?? b, s === 'off' ? null : a.rgb_color || [1, 2, 3]]; })));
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


async def test_lights(hass: HomeAssistant) -> None:
    """Every percentage, steps up and down, and every color it has a name for."""
    ours = _node(JS, CASES)
    lamp, off = await _lamp(hass), []
    for (b, on, data), mine in zip(CASES, ours, strict=True):
        lamp._attr_is_on, lamp._attr_brightness, lamp._attr_rgb_color = on, b, (1, 2, 3)
        lamp.async_write_ha_state()
        await hass.services.async_call("light", "turn_on", {"entity_id": "light.lamp", **data}, blocking=True)
        st = hass.states.get("light.lamp")
        theirs = [st.state, st.attributes.get("brightness"), list(st.attributes["rgb_color"]) if st.attributes.get("rgb_color") else None]
        if theirs != mine:
            off.append((b, on, data, theirs, mine))
    assert not off, off[:10]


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
