"""What a service does (0.39.0b16): calls made up from Home Assistant's own list of what each takes, told to a thing of every kind in the
sandbox and to Home Assistant's own service, one after another, and what the thing says then held beside it.

The things are Home Assistant's own helpers, and for each kind of device a stand-in on its own base class that is at once exactly what it was
told: whatever a real one makes of it besides, nobody can know. A difference has three ends: what the sandbox does is put right, what it
can't know is said to be so (`vague`), or it doesn't do that service. "Close enough" isn't one.

FB_SERVICES=20000 FB_DIFF_SEED=7: so many calls, from that seed (weekly; the seed is in the report). A failure prints the thing as it was and the call."""

from __future__ import annotations

import json
import os
import random
from typing import Any

import pytest
import voluptuous as vol
from homeassistant.components.alarm_control_panel import AlarmControlPanelEntity, AlarmControlPanelEntityFeature, AlarmControlPanelState
from homeassistant.components.button import ButtonEntity
from homeassistant.components.climate import ClimateEntity, ClimateEntityFeature, HVACMode
from homeassistant.components.cover import CoverEntity, CoverEntityFeature
from homeassistant.components.fan import FanEntity, FanEntityFeature
from homeassistant.components.humidifier import HumidifierEntity, HumidifierEntityFeature
from homeassistant.components.lock import LockEntity, LockEntityFeature
from homeassistant.components.media_player import MediaPlayerEntity, MediaPlayerEntityFeature, MediaPlayerState
from homeassistant.components.number import NumberEntity
from homeassistant.components.remote import RemoteEntity, RemoteEntityFeature
from homeassistant.components.select import SelectEntity
from homeassistant.components.siren import SirenEntity, SirenEntityFeature
from homeassistant.components.switch import SwitchEntity
from homeassistant.components.text import TextEntity
from homeassistant.components.vacuum import StateVacuumEntity, VacuumActivity, VacuumEntityFeature
from homeassistant.components.valve import ValveEntity, ValveEntityFeature
from homeassistant.components.water_heater import WaterHeaterEntity, WaterHeaterEntityFeature
from homeassistant.const import UnitOfTemperature
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.setup import async_setup_component
from test_lights import LIGHTS, Lamp, _node

COUNT, SEED = int(os.environ.get("FB_SERVICES", "2500")), int(os.environ.get("FB_DIFF_SEED", "1"))


class Told:
    """A thing that is at once what it was told."""

    _attr_should_poll = False

    def __init__(self, entity_id: str, features: int | None = None, **attrs: Any) -> None:
        self.entity_id = entity_id
        if features is not None:
            self._attr_supported_features = type(self).FEATURES(features)
        self._is(**attrs)

    def _is(self, **attrs: Any) -> None:
        for k, v in attrs.items():
            setattr(self, "_attr_" + k, v)
        if self.hass is not None:
            self.async_write_ha_state()

    hass = None


class Alarm(Told, AlarmControlPanelEntity):
    FEATURES = AlarmControlPanelEntityFeature
    _attr_code_arm_required = False
    _attr_alarm_state = AlarmControlPanelState.DISARMED

    async def async_alarm_disarm(self, code=None): self._is(alarm_state=AlarmControlPanelState.DISARMED)
    async def async_alarm_arm_home(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_HOME)
    async def async_alarm_arm_away(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_AWAY)
    async def async_alarm_arm_night(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_NIGHT)
    async def async_alarm_arm_vacation(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_VACATION)
    async def async_alarm_arm_custom_bypass(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_CUSTOM_BYPASS)
    async def async_alarm_trigger(self, code=None): self._is(alarm_state=AlarmControlPanelState.TRIGGERED)


class Button(Told, ButtonEntity):
    async def async_press(self): """Pressed: its state is when, which its own base class says."""


class Climate(Told, ClimateEntity):
    FEATURES = ClimateEntityFeature
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_hvac_mode, _attr_target_temperature, _attr_target_temperature_low, _attr_target_temperature_high = HVACMode.HEAT, 20.0, 18.0, 25.0
    _attr_target_humidity, _attr_fan_mode, _attr_preset_mode, _attr_swing_mode, _attr_swing_horizontal_mode = 40, "low", "none", "off", "off"
    _attr_fan_modes, _attr_preset_modes, _attr_swing_modes, _attr_swing_horizontal_modes = ["low", "high"], ["none", "eco"], ["off", "both"], ["off", "wide"]

    async def async_set_temperature(self, **kw):
        if kw.get("hvac_mode") is not None:
            await self.async_set_hvac_mode(kw["hvac_mode"])
        self._is(**{to: kw[k] for k, to in (("temperature", "target_temperature"), ("target_temp_low", "target_temperature_low"), ("target_temp_high", "target_temperature_high")) if k in kw})

    async def async_set_humidity(self, humidity): self._is(target_humidity=humidity)
    async def async_set_fan_mode(self, fan_mode): self._is(fan_mode=fan_mode)
    async def async_set_hvac_mode(self, hvac_mode): self._is(hvac_mode=hvac_mode)
    async def async_set_swing_mode(self, swing_mode): self._is(swing_mode=swing_mode)
    async def async_set_swing_horizontal_mode(self, swing_horizontal_mode): self._is(swing_horizontal_mode=swing_horizontal_mode)
    async def async_set_preset_mode(self, preset_mode): self._is(preset_mode=preset_mode)


class Cover(Told, CoverEntity):
    FEATURES = CoverEntityFeature
    _attr_is_closed = False

    def _at(self, n):
        self._is(is_closed=n == 0, **({"current_cover_position": n} if self._attr_supported_features & CoverEntityFeature.SET_POSITION else {}))

    async def async_open_cover(self, **kw): self._at(100)
    async def async_close_cover(self, **kw): self._at(0)
    async def async_set_cover_position(self, **kw): self._at(kw["position"])
    async def async_stop_cover(self, **kw): self._is()
    async def async_open_cover_tilt(self, **kw): self._is(current_cover_tilt_position=100)
    async def async_close_cover_tilt(self, **kw): self._is(current_cover_tilt_position=0)
    async def async_set_cover_tilt_position(self, **kw): self._is(current_cover_tilt_position=kw["tilt_position"])
    async def async_stop_cover_tilt(self, **kw): self._is()


class Valve(Told, ValveEntity):
    FEATURES = ValveEntityFeature
    _attr_is_closed, _attr_reports_position = False, False

    async def async_open_valve(self): self._is(is_closed=False)
    async def async_close_valve(self): self._is(is_closed=True)
    async def async_set_valve_position(self, position): self._is(is_closed=position == 0, current_valve_position=position)
    async def async_stop_valve(self): self._is()


class Fan(Told, FanEntity):
    FEATURES = FanEntityFeature
    _attr_percentage, _attr_preset_modes, _attr_oscillating, _attr_current_direction = 0, ["auto", "sleep"], False, "forward"

    async def async_turn_on(self, percentage=None, preset_mode=None, **kw):
        if preset_mode is not None:
            await self.async_set_preset_mode(preset_mode)
        if percentage is not None or (preset_mode is None and not self.is_on):
            self._is(percentage=percentage if percentage is not None else 60, **({"preset_mode": None} if preset_mode is None else {}))

    async def async_turn_off(self, **kw): self._is(percentage=0, preset_mode=None)
    async def async_set_percentage(self, percentage): self._is(percentage=percentage, preset_mode=None)
    async def async_set_preset_mode(self, preset_mode): self._is(preset_mode=preset_mode)
    async def async_set_direction(self, direction): self._is(current_direction=direction)
    async def async_oscillate(self, oscillating): self._is(oscillating=oscillating)


class Humidifier(Told, HumidifierEntity):
    FEATURES = HumidifierEntityFeature
    _attr_is_on, _attr_target_humidity, _attr_mode, _attr_available_modes, _attr_min_humidity, _attr_max_humidity = True, 40, "eco", ["eco", "boost"], 20, 80

    async def async_turn_on(self, **kw): self._is(is_on=True)
    async def async_turn_off(self, **kw): self._is(is_on=False)
    async def async_set_humidity(self, humidity): self._is(target_humidity=humidity)
    async def async_set_mode(self, mode): self._is(mode=mode)


class Lock(Told, LockEntity):
    FEATURES = LockEntityFeature
    _attr_is_locked, _attr_is_open = True, False

    async def async_lock(self, **kw): self._is(is_locked=True, is_open=False)
    async def async_unlock(self, **kw): self._is(is_locked=False, is_open=False)
    async def async_open(self, **kw): self._is(is_locked=False, is_open=True)


class Player(Told, MediaPlayerEntity):
    FEATURES = MediaPlayerEntityFeature
    _attr_state, _attr_volume_level, _attr_is_volume_muted, _attr_shuffle, _attr_repeat = MediaPlayerState.PLAYING, 0.25, False, False, "off"
    _attr_source, _attr_source_list, _attr_sound_mode, _attr_sound_mode_list, _attr_media_position = "tv", ["tv", "radio"], "flat", ["flat", "loud"], 5

    async def async_turn_on(self): self._is(**({"state": MediaPlayerState.ON} if self.state == MediaPlayerState.OFF else {}))
    async def async_turn_off(self): self._is(state=MediaPlayerState.OFF)
    async def async_mute_volume(self, mute): self._is(is_volume_muted=mute)
    async def async_set_volume_level(self, volume): self._is(volume_level=volume)
    async def async_media_play(self): self._is(state=MediaPlayerState.PLAYING)
    async def async_media_pause(self): self._is(state=MediaPlayerState.PAUSED)
    async def async_media_stop(self): self._is(state=MediaPlayerState.IDLE)
    async def async_media_previous_track(self): self._is()
    async def async_media_next_track(self): self._is()
    async def async_media_seek(self, position): self._is(media_position=position)
    async def async_play_media(self, media_type, media_id, **kw): self._is(state=MediaPlayerState.PLAYING, media_title=str(media_id))
    async def async_select_source(self, source): self._is(source=source)
    async def async_select_sound_mode(self, sound_mode): self._is(sound_mode=sound_mode)
    async def async_clear_playlist(self): self._is(state=MediaPlayerState.IDLE)
    async def async_set_shuffle(self, shuffle): self._is(shuffle=shuffle)
    async def async_set_repeat(self, repeat): self._is(repeat=repeat)
    async def async_join_players(self, group_members): self._is()
    async def async_unjoin_player(self): self._is()
    async def async_browse_media(self, media_content_type=None, media_content_id=None): return None
    async def async_search_media(self, query): return None


class Number(Told, NumberEntity):
    _attr_native_value = 5.0

    async def async_set_native_value(self, value): self._is(native_value=value)


class Remote(Told, RemoteEntity):
    FEATURES = RemoteEntityFeature
    _attr_is_on, _attr_activity_list, _attr_current_activity = False, ["tv", "music"], "tv"

    async def async_turn_on(self, **kw): self._is(is_on=True, current_activity=kw.get("activity", self._attr_current_activity))
    async def async_turn_off(self, **kw): self._is(is_on=False)
    async def async_send_command(self, command, **kw): self._is()
    async def async_learn_command(self, **kw): self._is()
    async def async_delete_command(self, **kw): self._is()


class Select(Told, SelectEntity):
    _attr_options, _attr_current_option = ["a", "b", "c"], "c"

    async def async_select_option(self, option): self._is(current_option=option)


class Siren(Told, SirenEntity):
    FEATURES = SirenEntityFeature
    _attr_is_on = False

    async def async_turn_on(self, **kw): self._is(is_on=True)
    async def async_turn_off(self, **kw): self._is(is_on=False)


class Switch(Told, SwitchEntity):
    _attr_is_on = False

    async def async_turn_on(self, **kw): self._is(is_on=True)
    async def async_turn_off(self, **kw): self._is(is_on=False)


class Text(Told, TextEntity):
    _attr_native_value = "abc"

    async def async_set_value(self, value): self._is(native_value=value)


class Vacuum(Told, StateVacuumEntity):
    FEATURES = VacuumEntityFeature
    _attr_activity, _attr_fan_speed, _attr_fan_speed_list = VacuumActivity.DOCKED, "low", ["low", "high"]

    async def async_start(self): self._is(activity=VacuumActivity.CLEANING)
    async def async_pause(self): self._is(activity=VacuumActivity.PAUSED)
    async def async_stop(self, **kw): self._is(activity=VacuumActivity.IDLE)
    async def async_return_to_base(self, **kw): self._is(activity=VacuumActivity.RETURNING)
    async def async_clean_spot(self, **kw): self._is(activity=VacuumActivity.CLEANING)
    async def async_locate(self, **kw): self._is()
    async def async_set_fan_speed(self, fan_speed, **kw): self._is(fan_speed=fan_speed)
    async def async_send_command(self, command, **kw): self._is()


class Heater(Told, WaterHeaterEntity):
    FEATURES = WaterHeaterEntityFeature
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_target_temperature, _attr_current_operation, _attr_operation_list, _attr_is_away_mode_on = 45.0, "eco", ["eco", "gas", "off"], False

    async def async_set_temperature(self, **kw):
        self._is(target_temperature=kw["temperature"], **({"current_operation": kw["operation_mode"]} if kw.get("operation_mode") is not None else {}))

    async def async_turn_on(self, **kw): self._is(current_operation="eco")
    async def async_turn_off(self, **kw): self._is(current_operation="off")
    async def async_set_operation_mode(self, operation_mode): self._is(current_operation=operation_mode)
    async def async_turn_away_mode_on(self): self._is(is_away_mode_on=True)
    async def async_turn_away_mode_off(self): self._is(is_away_mode_on=False)


class Kinds(Lamp):
    """The lights' own stand-in (test_lights.py), of any kind."""

    def __init__(self, entity_id: str, modes: tuple[str, ...]) -> None:
        self.be(modes)
        if modes[0] == "onoff":
            self._attr_brightness = None
        self.entity_id = entity_id


KINDS = {"alarm_control_panel": Alarm, "button": Button, "climate": Climate, "cover": Cover, "fan": Fan, "humidifier": Humidifier, "lock": Lock, "media_player": Player, "number": Number, "remote": Remote,
         "select": Select, "siren": Siren, "switch": Switch, "text": Text, "vacuum": Vacuum, "valve": Valve, "water_heater": Heater}
# things of a kind that are otherwise than the first, besides what they can do
OTHERS: dict[str, list[dict[str, Any]]] = {
    "climate": [{"hvac_modes": [HVACMode.OFF, HVACMode.HEAT, HVACMode.COOL]}, {"hvac_modes": [HVACMode.OFF, HVACMode.HEAT], "min_temp": 10.5, "max_temp": 30}, {"hvac_modes": [HVACMode.OFF, HVACMode.AUTO, HVACMode.HEAT_COOL, HVACMode.DRY], "min_humidity": 30, "max_humidity": 60}],
    "number": [{}, {"native_min_value": -5.5, "native_max_value": 7.25, "native_step": 0.25}, {"native_min_value": 0, "native_max_value": 255, "native_step": 1}],
    "text": [{}, {"native_min": 2, "native_max": 4}, {"pattern": "[0-9]+", "native_value": "12"}], "select": [{}, {"options": ["1", "2"], "current_option": None}],
    "siren": [{"available_tones": ["bell", "horn"]}, {"available_tones": {1: "bell", 2: "horn"}}], "fan": [{}, {"speed_count": 3}, {"speed_count": 7}], "water_heater": [{}, {"operation_list": ["eco", "gas"]}, {"min_temp": 30, "max_temp": 60}],
}
HELPERS = {
    "input_boolean": {"x1": {}, "x2": {"initial": True}}, "input_button": {"x1": {}}, "counter": {"x1": {}, "x2": {"initial": 3, "step": 4, "minimum": -2, "maximum": 21}},
    "input_number": {"x1": {"min": 0, "max": 100, "step": 1}, "x2": {"min": -1.5, "max": 2.25, "step": 0.1, "initial": 0.3}}, "input_select": {"x1": {"options": ["a", "b", "c"]}, "x2": {"options": ["7", "off"]}},
    "input_text": {"x1": {}, "x2": {"min": 2, "max": 5}, "x3": {"pattern": "[a-c]*"}},
    "input_datetime": {"x1": {"has_date": True, "has_time": True}, "x2": {"has_date": True, "has_time": False}, "x3": {"has_date": False, "has_time": True}},
}
# the words of a field that a thing has a list of
WORDS = {"fan_mode": "fan_modes", "preset_mode": "preset_modes", "swing_mode": "swing_modes", "swing_horizontal_mode": "swing_horizontal_modes", "hvac_mode": "hvac_modes", "option": "options", "source": "source_list", "sound_mode": "sound_mode_list",
         "fan_speed": "fan_speed_list", "tone": "available_tones", "operation_mode": "operation_list", "mode": "available_modes", "activity": "activity_list"}
BOUNDS = [("min_temp", "max_temp"), ("min_humidity", "max_humidity"), ("min", "max"), ("minimum", "maximum")]
# what is not looked at: these are the engine's own, held to Home Assistant by the random homes (test_diff.py)
APART = {"automation", "timer", "homeassistant"}
# ... and cleaning an area asks the vacuum's own registry entry for a map
NOT = {"vacuum.clean_area"}
# (what a number helper has beyond the fifteen digits it shows is told by nobody: 0.1 may be 0.10000000000000003, and a step down from it 2.8e-17)
STEPS = {"input_number.increment", "input_number.decrement"}
JS = """
const L = require('./tests/lib/board-lib'), cases = JSON.parse(require('fs').readFileSync(0, 'utf8')), S = (state) => ({ state, attributes: {} });
(async () => {
  const out = [];
  for (const [id, st, svc, data, now, keys] of cases) {
    const items = [{ id: 'automation.a', cfg: { triggers: [{ trigger: 'state', entity_id: 'input_boolean.go', to: 'on' }], actions: [{ action: svc, target: { entity_id: id }, data, continue_on_error: true }, { action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.seen' } }] } }];
    const e = new L.Sandbox({ states: { [id]: st, 'input_boolean.go': S('off'), 'input_boolean.seen': S('off'), 'automation.a': S('on') }, items, now, tz: 'America/New_York', tpl: async () => ({ ok: false, err: '' }), resolve: () => [], fetch: async () => null, name: (x) => x, condText: () => '', ask: async () => false });
    await e.start(); await e.userSet('input_boolean.go', 'on');
    const went = e.get('input_boolean.seen').state === 'on', call = e.log.find((x) => x.kind === 'call'), x = e.get(id);
    out.push([!went ? 'stops' : e.log.some((y) => y.kind === 'note' && y.key === 'automation.a') ? 'no' : 'done', x.state, x.attributes, [''].concat(keys, Object.keys(x.attributes)).filter((k) => e.isVague(id, k)), !!(call && call.unknown)]);
  }
  console.log(JSON.stringify(out));
})();
"""


def _plain(attrs: Any) -> Any:
    return json.loads(json.dumps(dict(attrs), default=lambda x: list(x) if isinstance(x, (set, tuple, frozenset)) else str(x)))


class Calls:
    """Calls made up from the list, for a thing as it stands."""

    def __init__(self, seed: int, services: dict[str, Any]) -> None:
        self.r, self.services, self.by = random.Random(seed), services, {}
        for svc in services:
            dom, name = svc.split(".")
            if dom not in APART and name != "reload" and svc not in NOT:
                self.by.setdefault(dom, []).append(svc)

    def value(self, field: str, kind: list[Any], attrs: dict[str, Any]) -> Any:
        r, name, more = self.r, kind[0], kind[1] if len(kind) > 1 else {}
        words = attrs.get(WORDS.get(field, ""))
        if words and r.random() < 0.85:
            return r.choice([*words, *words.values()] if isinstance(words, dict) else words)
        if r.random() < 0.06:
            return r.choice(["warm", "", None, -1, 1000, True, [], "12", 7.9, "7.9", {"a": 1}])
        if name in ("int", "float"):
            lo, hi = more.get("lo"), more.get("hi")
            own = [attrs[k] for pair in BOUNDS for k in pair if isinstance(attrs.get(k), (int, float))]
            lo, hi = (lo if lo is not None else min(own, default=0)), (hi if hi is not None else max(own, default=100))
            n = r.choice([lo, hi, lo - 1, hi + 1, (lo + hi) / 2, r.uniform(lo, hi), r.uniform(lo, hi), round(r.uniform(lo, hi), 1), int(r.uniform(lo, hi)), int(r.uniform(lo, hi))]) or 0
            return str(n) if r.random() < 0.1 else n
        if name in ("in", "is"):
            return r.choice(more["of"]) if name == "in" else more["v"]
        if name == "or":
            return self.value(field, r.choice(more["of"]), {})
        if name == "seq":
            return [self.value(field, k, {}) for k in more["of"]]
        if name in ("each", "list"):
            some = [self.value(field, more["of"], {}) for _ in range(r.randint(1, 3))] if "of" in more else ["a"]
            return some[0] if name == "each" and r.random() < 0.2 else some
        if name == "map":
            return {k: r.choice(["a", "b"]) for k in more.get("has", ["a"])}
        two = lambda lo, hi: f"{r.randint(lo, hi):02d}"  # noqa: E731
        day, time = f"{r.randint(1999, 2030)}-{two(1, 12)}-{two(1, 28)}", f"{two(0, 23)}:{two(0, 59)}:{two(0, 59)}"
        return {"bool": lambda: r.choice([True, False, True, False, "on", "no", 1, 0]), "str": lambda: r.choice(["a", "b", "abc", "abcdef", "12", 7, "Bell", "x y"]), "text": lambda: r.choice(["a", "12"]), "flag": lambda: r.choice([True, False]), "entity": lambda: r.choice(["media_player.x1", "Light.X2", "nothing"]), "any": lambda: r.choice(["x", 5, {"a": 1}]), "tuple": lambda: [1, 2], "date": lambda: day,
                "time": lambda: r.choice([time, time[:5]]), "datetime": lambda: r.choice([f"{day} {time}", f"{day}T{time}"]), "span": lambda: r.choice(["0:00:05", 30, {"minutes": 2}])}[name]()

    def one(self, dom: str, attrs: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        r = self.r
        svc = r.choice(self.by[dom])
        s = self.services[svc]
        fields = {k for k in s["f"] if r.random() < (0.12 if len(s["f"]) > 4 else 0.35)}
        if r.random() < 0.97:
            fields |= set(s.get("req", []))
        fields |= {r.choice(x) for x in s.get("one", []) if not fields & set(x) and r.random() < 0.97}
        if r.random() < 0.9:
            for only in s.get("only", []):
                both = sorted(fields & set(only))
                fields -= set(both[1:]) if both else set()
        return svc, {k: self.value(k, s["f"][k], attrs) for k in sorted(fields)}


async def _things(hass: HomeAssistant, r: random.Random) -> list[str]:
    """One or more of every kind: able to do all of it, and to do some."""
    for dom, cfg in HELPERS.items():
        assert await async_setup_component(hass, dom, {dom: cfg})
    for dom, cls in KINDS.items():
        assert await async_setup_component(hass, dom, {})
        made, feats, others = [], getattr(cls, "FEATURES", None), OTHERS.get(dom, [{}])
        for i, more in enumerate(others * (3 if feats else 1)):
            f = None if feats is None else sum(x.value for x in feats if i == 0 or r.random() < 0.75)
            if dom == "valve" and f & ValveEntityFeature.SET_POSITION:
                more = {**more, "reports_position": True, "current_valve_position": 100}
            made.append(cls(f"{dom}.x{i + 1}", f, **more))
        await hass.data[dom].async_add_entities(made)
    assert await async_setup_component(hass, "light", {})
    await hass.data["light"].async_add_entities([Kinds(f"light.x{i + 1}", m) for i, m in enumerate(LIGHTS)])
    await hass.async_block_till_done()
    return sorted(e for e in hass.states.async_entity_ids() if e.split(".")[0] in {*KINDS, *HELPERS, "light"})


@pytest.mark.parametrize("expected_lingering_timers", [True])
async def test_calls_of_every_service(hass: HomeAssistant) -> None:
    await hass.config.async_set_time_zone("America/New_York")
    calls = Calls(SEED, _node("console.log(JSON.stringify(require('./tests/lib/board-lib').SERVICES))", []))
    things, asked, theirs = await _things(hass, calls.r), [], []
    assert {t.split(".")[0] for t in things} == set(calls.by), "a kind of thing the list has and this doesn't make"
    for _ in range(COUNT):
        eid = calls.r.choice(things)
        st = hass.states.get(eid)
        was = {"state": st.state, "attributes": _plain(st.attributes)}
        svc, data = calls.one(eid.split(".")[0], was["attributes"])
        out = "done"
        try:
            await hass.services.async_call(*svc.split("."), {**data, "entity_id": eid}, blocking=True)
        except vol.Invalid:
            out = "stops"
        except HomeAssistantError:
            out = "no"
        except (ValueError, TypeError, KeyError, AttributeError):
            out = "stops"
        await hass.async_block_till_done()
        st = hass.states.get(eid)
        asked.append([eid, was, svc, data, 1768237200000, list(st.attributes)])
        theirs.append([out, st.state, _plain(st.attributes)])
    off: dict[str, list[Any]] = {}
    held = set()
    for (_, was, svc, data, *_), (out, state, attrs), (our, st, at, vague, unknown) in zip(asked, theirs, _node(JS, asked), strict=True):
        held.add(svc)
        if unknown:
            continue
        # (what has no value there and isn't there here are one)
        wrong = {k: [attrs.get(k), at.get(k)] for k in {*attrs, *at} if attrs.get(k) != at.get(k)}
        if state != st and not (svc.endswith(".press") and out == our == "done") and not (svc in STEPS and abs(float(state) - float(st)) < 1e-12):
            wrong[""] = [state, st]
        left = [k for k in wrong if k not in vague]
        if out != our or left:
            off.setdefault(svc, []).append({"call": data, "home assistant": out, "sandbox": our, "differs [there, here]": {k: wrong[k] for k in left}, "was": was})
    said = [f"{k} ({len(v)}): " + "\n      ".join(json.dumps(x, default=str, ensure_ascii=False)[:1200] for x in v[:3]) for k, v in sorted(off.items())]
    assert not off, f"seed {SEED}: {sum(map(len, off.values()))} of {COUNT} calls came out otherwise\n" + "\n".join(said)
    if COUNT >= 2500:
        assert held >= {s for l in calls.by.values() for s in l}, "a service that was never called"
