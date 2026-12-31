"""The things of a home on the bench (0.39.0b16): Home Assistant's own helpers, and for a device a stand-in on its own base class.

A stand-in does what it was told, at once, and says what of itself nobody here can know then: which speed a fan told only to go on goes at,
how bright a lamp comes back. What it is told, whether it is asked right and whom a call is for is Home Assistant's own code; what a real
one makes of it besides is known to nobody, and so is never made up here.

None is made before something reaches for it (Things): a home has thousands, a function a handful."""

from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping
from contextlib import suppress
from importlib import import_module
import re
from typing import Any

from homeassistant.components.alarm_control_panel import AlarmControlPanelEntity, AlarmControlPanelEntityFeature, AlarmControlPanelState
from homeassistant.components.button import ButtonEntity
from homeassistant.components.climate import ClimateEntity, ClimateEntityFeature, HVACMode
from homeassistant.components.cover import CoverEntity, CoverEntityFeature
from homeassistant.components.date import DateEntity
from homeassistant.components.datetime import DateTimeEntity
from homeassistant.components.fan import FanEntity, FanEntityFeature
from homeassistant.components.humidifier import HumidifierEntity, HumidifierEntityFeature
from homeassistant.components.lawn_mower import LawnMowerActivity, LawnMowerEntity, LawnMowerEntityFeature
from homeassistant.components.light import ColorMode, LightEntity, LightEntityFeature
from homeassistant.components.lock import LockEntity, LockEntityFeature
from homeassistant.components.media_player import MediaPlayerEntity, MediaPlayerEntityFeature, MediaPlayerState
from homeassistant.components.number import NumberEntity
from homeassistant.components.remote import RemoteEntity, RemoteEntityFeature
from homeassistant.components.select import SelectEntity
from homeassistant.components.siren import SirenEntity, SirenEntityFeature
from homeassistant.components.switch import SwitchEntity
from homeassistant.components.text import TextEntity
from homeassistant.components.time import TimeEntity
from homeassistant.components.vacuum import StateVacuumEntity, VacuumActivity, VacuumEntityFeature
from homeassistant.components.valve import ValveEntity, ValveEntityFeature
from homeassistant.components.water_heater import WaterHeaterEntity, WaterHeaterEntityFeature
from homeassistant.core import Context, HomeAssistant, State
from homeassistant.helpers.entity import Entity, EntityPlatformState
from homeassistant.helpers.entity_platform import DATA_DOMAIN_ENTITIES
from homeassistant.util import dt as dt_util

from .record import QUIET, Record
from .unsure import MORE

GONE = ("unavailable", "unknown")
# told to be something that goes by what it is: of one whose state isn't known here, what it comes to isn't either
STEP_ON = re.compile(r"toggle|increment|decrement|increase|decrease|next|previous|_up$|_down$|play_pause|^change$")
STEP_IN = {"brightness_step", "brightness_step_pct", "percentage_step"}


# what of itself it holds, as it says it: '' is its state
TELLS = {
    **dict.fromkeys(("is_on", "is_closed", "is_open", "is_locked", "is_jammed", "hvac_mode", "alarm_state", "activity", "state", "current_option", "native_value", "current_operation"), ""),
    "target_temperature": "temperature", "target_temperature_low": "target_temp_low", "target_temperature_high": "target_temp_high", "target_humidity": "humidity", "current_cover_position": "current_position",
    "current_valve_position": "current_position", "current_cover_tilt_position": "current_tilt_position", "current_direction": "direction", "is_away_mode_on": "away_mode",
}


def num(value: Any) -> float | None:
    try:
        return None if value is None or isinstance(value, bool) else float(value)
    except (TypeError, ValueError):
        return None


class Thing:
    """A device that is at once what it was told."""

    _attr_should_poll = False
    FEATURES: Any = None

    def __init__(self, entity_id: str) -> None:
        self.entity_id = entity_id

    def take(self, st: State) -> None:
        """Be as this state says, whoever set it so."""
        a = st.attributes
        if self.FEATURES is not None:
            told = a.get("supported_features")
            self._attr_supported_features = self.FEATURES(int(told)) if isinstance(told, (int, float)) else self.FEATURES(sum(x.value for x in self.FEATURES))
        self._attr_available = st.state != "unavailable"
        self._from(st.state, a)

    def _from(self, state: str, a: Any) -> None:
        """What of itself it holds, from its state."""

    def has(self, feature: Any) -> bool:
        return bool(self._attr_supported_features & feature)

    def _keep(self, a: Any, **names: str) -> None:
        for own, told in names.items():
            if told in a:
                setattr(self, "_attr_" + own, a[told])

    def _is(self, vague: tuple[str, ...] | list[str] = (), mid: dict[str, Any] | None = None, **attrs: Any) -> None:
        """It is so now, or once the device has answered. vague: what of it nobody here can know then; mid: how it is on the way there."""
        rec, eid = Record.now, self.entity_id
        how, ms = rec.behave.get(eid, ("ok", 0)) if rec else ("ok", 0)
        if how == "unavailable":
            self._attr_available = False
            self.async_write_ha_state()
            return
        if how == "fails":
            rec.add("note", eid, code="dev_failed", warn=True)
            if isinstance(self, LockEntity):
                self._attr_is_jammed = True
                self.async_write_ha_state()
            return

        def now(*_: Any) -> None:
            self._put({**dict.fromkeys(self.MID, False), **attrs}, vague)
            if rec is not None and rec.answers.pop(eid, None) is not None:
                rec.hangs.pop(eid, None)

        if how == "slow":
            if mid:
                self._put(mid, ())
            if (old := rec.answers.pop(eid, None)) is not None:
                old.cancel()
            rec.answers[eid] = self.hass.loop.call_later(ms / 1000, now)
        else:
            now()

    MID: tuple[str, ...] = ()

    def _put(self, attrs: dict[str, Any], vague: tuple[str, ...] | list[str]) -> None:
        for k, v in attrs.items():
            setattr(self, "_attr_" + k, v)
        rec, eid = Record.now, self.entity_id
        if rec is not None:
            rec.clear(eid, {TELLS.get(k, k) for k in attrs})
            has = self._told()
            rec.coming[eid] = [k for k in vague if k == "" or k.endswith("*") or k in has]
        self.async_write_ha_state()

    def _told(self) -> dict[str, Any]:
        st = self.hass.states.bare(self.entity_id)
        return {**(st.attributes if st else {}), **self._async_calculate_state().attributes}


class Alarm(Thing, AlarmControlPanelEntity):
    FEATURES = AlarmControlPanelEntityFeature
    _attr_code_arm_required = False

    def _from(self, state, a):
        self._attr_alarm_state = AlarmControlPanelState(state) if state in list(AlarmControlPanelState) else None

    async def async_alarm_disarm(self, code=None): self._is(alarm_state=AlarmControlPanelState.DISARMED)
    async def async_alarm_arm_home(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_HOME)
    async def async_alarm_arm_away(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_AWAY)
    async def async_alarm_arm_night(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_NIGHT)
    async def async_alarm_arm_vacation(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_VACATION)
    async def async_alarm_arm_custom_bypass(self, code=None): self._is(alarm_state=AlarmControlPanelState.ARMED_CUSTOM_BYPASS)
    async def async_alarm_trigger(self, code=None): self._is(alarm_state=AlarmControlPanelState.TRIGGERED)


class Button(Thing, ButtonEntity):
    async def async_press(self): """Pressed: its state is when, which its own base class says."""


class Climate(Thing, ClimateEntity):
    FEATURES = ClimateEntityFeature

    def _from(self, state, a):
        units = self.hass.config.units.temperature_unit
        self._attr_temperature_unit = units
        self._attr_hvac_modes = [HVACMode(m) for m in a.get("hvac_modes") or list(HVACMode) if m in list(HVACMode)]
        self._attr_hvac_mode = HVACMode(state) if state in list(HVACMode) else None
        for own, told in (("target_temperature", "temperature"), ("target_temperature_low", "target_temp_low"), ("target_temperature_high", "target_temp_high"), ("current_temperature", "current_temperature"), ("target_humidity", "humidity"), ("current_humidity", "current_humidity")):
            setattr(self, "_attr_" + own, num(a.get(told)))
        for k in ("fan_mode", "fan_modes", "preset_mode", "preset_modes", "swing_mode", "swing_modes", "swing_horizontal_mode", "swing_horizontal_modes", "hvac_action"):
            setattr(self, "_attr_" + k, a.get(k))
        for k in ("min_temp", "max_temp", "min_humidity", "max_humidity"):
            if num(a.get(k)) is not None:
                setattr(self, "_attr_" + k, num(a[k]))
        if num(a.get("target_temp_step")) is not None:
            self._attr_target_temperature_step = num(a["target_temp_step"])

    # (what it does then, to get there, is its own)
    def _to(self, vague=(), **attrs): self._is([*vague, "hvac_action"], **attrs)

    async def async_set_temperature(self, **kw):
        mode, vague = kw.get("hvac_mode"), []
        to = {to: kw[k] for k, to in (("temperature", "target_temperature"), ("target_temp_low", "target_temperature_low"), ("target_temp_high", "target_temperature_high")) if k in kw}
        # (it is told in tenths, or whole in °F, unless the thermostat says otherwise: one told finer than that isn't known)
        for k in to:
            if to[k] is not None and round(to[k] / self.precision) * self.precision != to[k]:
                vague.append({"target_temperature": "temperature", "target_temperature_low": "target_temp_low", "target_temperature_high": "target_temp_high"}[k])
        if mode is not None:
            to["hvac_mode"] = mode
            if mode not in self.hvac_modes:
                vague.append("")
        self._to(vague, **to)

    async def async_set_humidity(self, humidity): self._to(target_humidity=humidity)
    async def async_set_fan_mode(self, fan_mode): self._is(fan_mode=fan_mode)

    async def async_set_hvac_mode(self, hvac_mode):
        if hvac_mode == HVACMode.OFF:
            self._is(hvac_mode=hvac_mode, **({"hvac_action": "off"} if self._attr_hvac_action is not None else {}))
        else:
            self._to(hvac_mode=hvac_mode)

    async def async_turn_on(self):
        # (Home Assistant's own way: the other mode of two; else warm and cool, warm, cool. A thermostat may have a way of its own)
        if self._attr_hvac_mode not in (None, HVACMode.OFF):
            return self._is([""])
        modes = [m for m in self.hvac_modes if m != HVACMode.OFF]
        to = modes[0] if len(modes) == 1 else next((m for m in (HVACMode.HEAT_COOL, HVACMode.HEAT, HVACMode.COOL) if m in modes), modes[0] if modes else HVACMode.HEAT)
        return self._to([] if len(modes) == 1 else [""], hvac_mode=to)

    async def async_turn_off(self): await self.async_set_hvac_mode(HVACMode.OFF)

    async def async_toggle(self):
        await (self.async_turn_on() if self._attr_hvac_mode == HVACMode.OFF else self.async_turn_off())

    async def async_set_swing_mode(self, swing_mode): self._is(swing_mode=swing_mode)
    async def async_set_swing_horizontal_mode(self, swing_horizontal_mode): self._is(swing_horizontal_mode=swing_horizontal_mode)

    async def async_set_preset_mode(self, preset_mode):
        self._is([] if preset_mode == self._attr_preset_mode else ["temperature", "target_temp_high", "target_temp_low", "hvac_action"], preset_mode=preset_mode)


class Cover(Thing, CoverEntity):
    FEATURES = CoverEntityFeature
    MID = ("is_opening", "is_closing")

    def _from(self, state, a):
        self._attr_is_closed = None if state in GONE else state == "closed"
        self._attr_is_opening, self._attr_is_closing = state == "opening", state == "closing"
        self._attr_current_cover_position, self._attr_current_cover_tilt_position = a.get("current_position"), a.get("current_tilt_position")

    def _at(self, n):
        way = {"is_opening": True, "is_closing": False} if n else {"is_opening": False, "is_closing": True}
        still = (n == 0 and self._attr_is_closed) or (n == 100 and self._attr_is_closed is False and self._attr_current_cover_position in (None, 100))
        self._is(mid=None if still else way, is_closed=n == 0, **({"current_cover_position": n} if self.has(CoverEntityFeature.SET_POSITION) or self._attr_current_cover_position is not None else {}))

    async def async_open_cover(self, **kw): self._at(100)
    async def async_close_cover(self, **kw): self._at(0)
    async def async_set_cover_position(self, **kw): self._at(kw["position"])

    # (part of the way, wherever that is; one that stands still stays as it is)
    async def async_stop_cover(self, **kw): self._is(["current_position"], is_closed=False) if self._attr_is_opening or self._attr_is_closing else self._is()
    async def async_open_cover_tilt(self, **kw): self._is(current_cover_tilt_position=100)
    async def async_close_cover_tilt(self, **kw): self._is(current_cover_tilt_position=0)
    async def async_set_cover_tilt_position(self, **kw): self._is(current_cover_tilt_position=kw["tilt_position"])
    async def async_stop_cover_tilt(self, **kw): self._is()

    async def async_toggle(self, **kw):
        # (part of the way: it goes the other way from the last time, which only it knows)
        pos = self._attr_current_cover_position
        await super().async_toggle(**kw)
        if pos is not None and 0 < pos < 100 and (rec := Record.now):
            rec.blur(self.entity_id, ["", "current_position", "is_closed"], silent=True)


class Valve(Thing, ValveEntity):
    FEATURES = ValveEntityFeature
    MID = ("is_opening", "is_closing")

    def _from(self, state, a):
        self._attr_is_closed = None if state in GONE else state == "closed"
        self._attr_is_opening, self._attr_is_closing = state == "opening", state == "closing"
        self._attr_current_valve_position = a.get("current_position")
        self._attr_reports_position = a.get("current_position") is not None

    def _at(self, n):
        self._is(mid={"is_opening": n > 0, "is_closing": n == 0}, is_closed=n == 0, **({"current_valve_position": n} if self._attr_reports_position else {}))

    async def async_open_valve(self): self._at(100)
    async def async_close_valve(self): self._at(0)
    async def async_set_valve_position(self, position): self._at(position)
    async def async_stop_valve(self): self._is(["current_position"], is_closed=False) if self._attr_is_opening or self._attr_is_closing else self._is()


class Fan(Thing, FanEntity):
    FEATURES = FanEntityFeature

    def _from(self, state, a):
        self._on = state == "on"
        self._attr_percentage = a.get("percentage", None if self._on else 0)
        self._keep(a, preset_mode="preset_mode", preset_modes="preset_modes", oscillating="oscillating", current_direction="direction")
        if (step := num(a.get("percentage_step"))) and step > 0:
            self._attr_speed_count = max(1, round(100 / step))

    @property
    def is_on(self): return self._on if self._attr_available else None

    def _go(self, on, vague=(), **attrs):
        self._on = on
        self._is(vague, **attrs)

    async def async_turn_on(self, percentage=None, preset_mode=None, **kw):
        # (told only to go on it goes at a speed of its own; told one, whether it drops its mode is its own too)
        if percentage is None and preset_mode is None:
            self._go(True, [] if self._on else ["percentage", "preset_mode"])
        else:
            vague = (["percentage"] if percentage is None else []) + (["preset_mode"] if preset_mode is None and self._attr_preset_mode is not None else []) + ([""] if percentage == 0 else [])
            self._go(True, vague, **({"percentage": percentage} if percentage is not None else {}), **({"preset_mode": preset_mode} if preset_mode is not None else {}))

    async def async_turn_off(self, **kw): self._go(False, ["percentage", "preset_mode"] if self._on else [])
    async def async_set_percentage(self, percentage): self._go(percentage > 0, ["preset_mode"] if self._attr_preset_mode is not None else [], percentage=percentage)
    async def async_set_preset_mode(self, preset_mode): self._go(True, ["percentage"], preset_mode=preset_mode)
    async def async_set_direction(self, direction): self._is(current_direction=direction)
    async def async_oscillate(self, oscillating): self._is(oscillating=oscillating)


class Humidifier(Thing, HumidifierEntity):
    FEATURES = HumidifierEntityFeature
    _attr_available_modes = None  # (its base class has none of its own for one that says nothing)

    def _from(self, state, a):
        self._attr_is_on = None if state in GONE else state == "on"
        self._keep(a, target_humidity="humidity", current_humidity="current_humidity", mode="mode", available_modes="available_modes", min_humidity="min_humidity", max_humidity="max_humidity", action="action")

    async def async_turn_on(self, **kw): self._is(["action"], is_on=True)
    async def async_turn_off(self, **kw): self._is(["action"], is_on=False)
    async def async_set_humidity(self, humidity): self._is(["action"], target_humidity=humidity)
    async def async_set_mode(self, mode): self._is(["humidity", "action"], mode=mode)


COLORS = {"rgb": "rgb_color", "rgbw": "rgbw_color", "rgbww": "rgbww_color", "hs": "hs_color", "xy": "xy_color", "color_temp": "color_temp_kelvin"}
LIT = ("brightness", "color_mode", *COLORS.values(), "effect")


class Lamp(Thing, LightEntity):
    FEATURES = LightEntityFeature

    def _from(self, state, a):
        modes = {ColorMode(m) for m in a.get("supported_color_modes") or () if m in list(ColorMode)}
        if not modes:  # (one that doesn't say what it can do: whatever it has told of itself, else all a lamp is usually told)
            modes = {ColorMode.HS, ColorMode.COLOR_TEMP}
        self._attr_supported_color_modes = modes
        self._attr_is_on = None if state in GONE else state == "on"
        self._keep(a, effect_list="effect_list", min_color_temp_kelvin="min_color_temp_kelvin", max_color_temp_kelvin="max_color_temp_kelvin")
        # (a light that is off tells nothing of how it was when it was on: that is kept, where it was seen, and else only it knows)
        if state == "on" or not hasattr(self, "_lit"):
            self._lit = state == "on"
            for k in LIT:
                v = a.get(k)
                setattr(self, "_attr_" + k, tuple(v) if isinstance(v, list) else v)
            mode = a.get("color_mode")
            self._attr_color_mode = ColorMode(mode) if mode in list(ColorMode) else next(iter(modes)) if len(modes) == 1 else next((ColorMode(m) for m in modes if a.get(COLORS.get(m)) is not None), ColorMode.HS if ColorMode.HS in modes else sorted(modes)[0])

    async def async_turn_on(self, **kw) -> None:
        to, vague, was, modes = {"is_on": True}, [], self._attr_is_on, self._attr_supported_color_modes
        told = None
        for k in ("brightness", "effect"):
            if k in kw:
                to[k] = kw[k]
        for mode, k in COLORS.items():
            if k in kw:
                told = to["color_mode"] = ColorMode(mode)
                to[k] = kw[k]
        if "white" in kw:
            told = to["color_mode"] = ColorMode.WHITE
            to["brightness"] = kw["white"]
        # (it was off before anything here was known of it: it comes on as it was the last time, and only it knows how)
        if was is not True and not self._lit:
            if "brightness" not in to and modes != {ColorMode.ONOFF} and self._attr_brightness is None:
                vague.append("brightness")
            if "effect" not in to and self._attr_effect is None and self.has(LightEntityFeature.EFFECT):
                vague.append("effect")
            if told is None and (len(modes) > 1 or not modes & {ColorMode.ONOFF, ColorMode.BRIGHTNESS}):
                vague += ["color_mode", *COLORS.values()]
        # (what wasn't known of it as it went off, or has become so since, isn't as it comes back)
        if was is not True:
            vague += [k for k in LIT if k in self._unsure | self._dim_now() and k not in to and k not in vague]
            self._unsure = set()
        self._lit = self._lit or not vague
        self._is(vague, **to)

    _unsure: set[str] = set()

    def _dim_now(self) -> set[str]:
        rec = Record.now
        return {k for k in LIT if rec is not None and rec.is_dim(self.entity_id, k)}

    async def async_turn_off(self, **kw) -> None:
        if self._attr_is_on:
            self._unsure = self._dim_now()
        self._is(is_on=False)


class Lock(Thing, LockEntity):
    FEATURES = LockEntityFeature
    MID = ("is_locking", "is_unlocking", "is_opening", "is_jammed")

    def _from(self, state, a):
        self._attr_is_locked = None if state in GONE else state == "locked"
        for k in ("locking", "unlocking", "opening", "jammed", "open"):
            setattr(self, "_attr_is_" + k, state == k)

    async def async_lock(self, **kw): self._is(mid={"is_locking": True}, is_locked=True, is_open=False)
    async def async_unlock(self, **kw): self._is(mid={"is_unlocking": True}, is_locked=False, is_open=False)
    async def async_open(self, **kw): self._is(mid={"is_opening": True}, is_locked=False, is_open=True)


class Mower(Thing, LawnMowerEntity):
    FEATURES = LawnMowerEntityFeature

    def _from(self, state, a): self._attr_activity = LawnMowerActivity(state) if state in list(LawnMowerActivity) else None
    async def async_start_mowing(self): self._is(activity=LawnMowerActivity.MOWING)
    async def async_pause(self): self._is(activity=LawnMowerActivity.PAUSED)
    async def async_dock(self): self._is([""], activity=LawnMowerActivity.DOCKED)
    async def async_stop(self): self._is(activity="idle")


# what a player says of what it plays: nothing, while it is off, and how it comes back only it knows
DARK = ("media_*", "app_*", "volume_level", "is_volume_muted", "source", "sound_mode", "shuffle", "repeat", "entity_picture_local")


class Player(Thing, MediaPlayerEntity):
    FEATURES = MediaPlayerEntityFeature

    def _from(self, state, a):
        self._attr_state = MediaPlayerState(state) if state in list(MediaPlayerState) else None
        for k in ("volume_level", "is_volume_muted", "shuffle", "repeat", "source", "source_list", "sound_mode", "sound_mode_list", "media_position", "media_content_id", "media_content_type", "media_title", "media_artist", "media_album_name", "media_duration", "app_id", "app_name", "group_members"):
            if k in a:
                setattr(self, "_attr_" + k, a[k])

    # (standing by was a state of its own until Home Assistant 2026.12)
    def _asleep(self): return self._attr_state in (None, "off", "standby")
    def _dark(self): return DARK if self._asleep() else ()
    def _of(self, *vague, **attrs): self._is([*self._dark(), *vague], **attrs)

    async def async_turn_on(self): self._of(state=MediaPlayerState.ON) if self._asleep() else self._is()
    async def async_turn_off(self): self._is(state=MediaPlayerState.OFF)
    async def async_mute_volume(self, mute): self._is(is_volume_muted=mute)
    async def async_set_volume_level(self, volume): self._is(volume_level=volume)
    async def async_volume_up(self): self._is(["volume_level"])
    async def async_volume_down(self): self._is(["volume_level"])
    async def async_media_play(self): self._of(state=MediaPlayerState.PLAYING)
    async def async_media_pause(self): self._of(state=MediaPlayerState.PAUSED)
    async def async_media_stop(self): self._of("media_*", state=MediaPlayerState.IDLE)
    async def async_media_previous_track(self): self._is(["media_*"])
    async def async_media_next_track(self): self._is(["media_*"])
    async def async_media_seek(self, position): self._is(["media_position_updated_at"], media_position=position)

    # (told to say something, or to play it after what is on: whether it plays then, and what, is the player's)
    async def async_play_media(self, media_type, media_id, **kw):
        if kw.get("announce") or str(kw.get("enqueue") or "play") not in ("play", "replace"):
            self._of("", "media_*")
        else:
            self._of("media_*", "source", "app_id", "app_name", state=MediaPlayerState.PLAYING)

    async def async_select_source(self, source): self._of(*([""] if self._dark() else ["media_*"]), source=source)
    async def async_select_sound_mode(self, sound_mode): self._is(sound_mode=sound_mode)
    async def async_clear_playlist(self): self._of("", "media_*")
    async def async_set_shuffle(self, shuffle): self._is(shuffle=shuffle)
    async def async_set_repeat(self, repeat): self._is(repeat=repeat)
    async def async_join_players(self, group_members): self._is(["group_members"])
    async def async_unjoin_player(self): self._is(["group_members"])
    async def async_browse_media(self, media_content_type=None, media_content_id=None): raise NotImplementedError
    async def async_search_media(self, query): raise NotImplementedError


class Number(Thing, NumberEntity):
    def _from(self, state, a):
        self._attr_native_value = num(state)
        if state.lstrip("-").isdigit():
            self._attr_native_value = int(state)
        self._attr_native_unit_of_measurement = None
        self._keep(a, native_min_value="min", native_max_value="max", native_step="step")

    async def async_set_native_value(self, value):
        self._is(native_value=int(value) if isinstance(self._attr_native_value, int) and float(value).is_integer() else value)


class Remote(Thing, RemoteEntity):
    FEATURES = RemoteEntityFeature

    def _from(self, state, a):
        self._attr_is_on = None if state in GONE else state == "on"
        self._keep(a, activity_list="activity_list", current_activity="current_activity")

    async def async_turn_on(self, **kw): self._is(["current_activity"], is_on=True)
    async def async_turn_off(self, **kw): self._is(["current_activity"], is_on=False)
    async def async_send_command(self, command, **kw): self._is()
    async def async_learn_command(self, **kw): self._is()
    async def async_delete_command(self, **kw): self._is()


class Select(Thing, SelectEntity):
    def _from(self, state, a):
        self._attr_options = [str(x) for x in a.get("options") or ()]
        self._attr_current_option = None if state in GONE else state

    async def async_select_option(self, option): self._is(current_option=option)


class Siren(Thing, SirenEntity):
    FEATURES = SirenEntityFeature

    def _from(self, state, a):
        self._attr_is_on = None if state in GONE else state == "on"
        self._keep(a, available_tones="available_tones")

    # (for so long: when it goes off again is the siren's to say)
    async def async_turn_on(self, **kw): self._is([""] if kw.get("duration") is not None else [], is_on=True)
    async def async_turn_off(self, **kw): self._is(is_on=False)


class Switch(Thing, SwitchEntity):
    def _from(self, state, a): self._attr_is_on = None if state in GONE else state == "on"
    async def async_turn_on(self, **kw): self._is(is_on=True)
    async def async_turn_off(self, **kw): self._is(is_on=False)


class Text(Thing, TextEntity):
    def _from(self, state, a):
        self._attr_native_value = None if state in GONE else state
        self._keep(a, native_min="min", native_max="max", pattern="pattern")

    async def async_set_value(self, value): self._is(native_value=value)


class Date(Thing, DateEntity):
    def _from(self, state, a): self._attr_native_value = dt_util.parse_date(state)
    async def async_set_value(self, value): self._is(native_value=value)


class Time(Thing, TimeEntity):
    def _from(self, state, a): self._attr_native_value = dt_util.parse_time(state)
    async def async_set_value(self, value): self._is(native_value=value)


class DateTime(Thing, DateTimeEntity):
    def _from(self, state, a): self._attr_native_value = dt_util.parse_datetime(state)
    async def async_set_value(self, value): self._is(native_value=value)


class Vacuum(Thing, StateVacuumEntity):
    FEATURES = VacuumEntityFeature
    _attr_fan_speed_list: list[str] = []

    def _from(self, state, a):
        self._attr_activity = VacuumActivity(state) if state in list(VacuumActivity) else None
        self._keep(a, fan_speed="fan_speed", fan_speed_list="fan_speed_list")

    async def async_start(self): self._is(activity=VacuumActivity.CLEANING)
    async def async_pause(self): self._is(activity=VacuumActivity.PAUSED)
    async def async_stop(self, **kw): self._is(activity=VacuumActivity.IDLE)
    async def async_return_to_base(self, **kw): self._is(activity=VacuumActivity.RETURNING)
    async def async_clean_spot(self, **kw): self._is(activity=VacuumActivity.CLEANING)
    async def async_clean_segments(self, segment_ids, **kw): self._is(activity=VacuumActivity.CLEANING)
    async def async_locate(self, **kw): self._is()
    async def async_set_fan_speed(self, fan_speed, **kw): self._is(fan_speed=fan_speed)
    async def async_send_command(self, command, params=None, **kw): self._is(["", "*"])


class Heater(Thing, WaterHeaterEntity):
    FEATURES = WaterHeaterEntityFeature

    def _from(self, state, a):
        self._attr_temperature_unit = self.hass.config.units.temperature_unit
        self._attr_current_operation = None if state in GONE else state
        self._attr_operation_list = list(a.get("operation_list") or []) or None
        self._attr_target_temperature, self._attr_current_temperature = num(a.get("temperature")), num(a.get("current_temperature"))
        self._attr_is_away_mode_on = a.get("away_mode") == "on"
        for k in ("min_temp", "max_temp"):
            if num(a.get(k)) is not None:
                setattr(self, "_attr_" + k, num(a[k]))

    async def async_set_temperature(self, **kw):
        at, mode = kw["temperature"], kw.get("operation_mode")
        vague = (["temperature"] if round(at / self.precision) * self.precision != at else []) + (["", "operation_mode"] if mode is not None and mode not in (self._attr_operation_list or [mode]) else [])
        self._is(vague, target_temperature=at, **({"current_operation": mode} if mode is not None else {}))

    # (its state is the way it heats: off is one where it lists it, and which it goes back to only it knows)
    async def async_turn_on(self, **kw): self._is(["", "operation_mode"])
    async def async_turn_off(self, **kw): self._is([] if "off" in (self._attr_operation_list or ()) else ["", "operation_mode"], current_operation="off")
    async def async_set_operation_mode(self, operation_mode): self._is(current_operation=operation_mode)
    async def async_turn_away_mode_on(self): self._is(is_away_mode_on=True)
    async def async_turn_away_mode_off(self): self._is(is_away_mode_on=False)


KINDS: dict[str, type[Thing]] = {
    "alarm_control_panel": Alarm, "button": Button, "climate": Climate, "cover": Cover, "date": Date, "datetime": DateTime, "fan": Fan, "humidifier": Humidifier, "lawn_mower": Mower, "light": Lamp, "lock": Lock,
    "media_player": Player, "number": Number, "remote": Remote, "select": Select, "siren": Siren, "switch": Switch, "text": Text, "time": Time, "vacuum": Vacuum, "valve": Valve, "water_heater": Heater,
}


# ---- Home Assistant's own helpers, set up as the home has them: from what they say of themselves
def _span(v: Any) -> str:
    return str(v if v not in (None, "") else "0:00:00")


HELPERS: dict[str, tuple[str, Callable[[Any], dict[str, Any]]]] = {
    "input_boolean": ("InputBoolean", lambda a: {}),
    "input_button": ("InputButton", lambda a: {}),
    "input_number": ("InputNumber", lambda a: {"min": num(a.get("min")) or 0.0, "max": 100.0 if num(a.get("max")) is None else num(a.get("max")), "step": num(a.get("step")) or 1.0, "mode": a.get("mode", "slider"), "unit_of_measurement": a.get("unit_of_measurement")}),
    "input_select": ("InputSelect", lambda a: {"options": [str(x) for x in a.get("options") or ["unknown"]]}),
    "input_text": ("InputText", lambda a: {"min": int(num(a.get("min")) or 0), "max": int(100 if num(a.get("max")) is None else num(a.get("max"))), "mode": a.get("mode", "text"), "pattern": a.get("pattern")}),
    "input_datetime": ("InputDatetime", lambda a: {"has_date": bool(a.get("has_date")), "has_time": bool(a.get("has_time", not a.get("has_date")))}),
    "counter": ("Counter", lambda a: {"initial": int(num(a.get("initial")) or 0), "step": int(num(a.get("step")) or 1), "minimum": None if num(a.get("minimum")) is None else int(num(a.get("minimum"))), "maximum": None if num(a.get("maximum")) is None else int(num(a.get("maximum"))), "restore": True}),
    "timer": ("Timer", lambda a: {"duration": _span(a.get("duration")), "restore": True}),
}


def drive(coro: Any) -> Any:
    """A coroutine that waits for nothing, done here and now."""
    try:
        coro.send(None)
    except StopIteration as done:
        return done.value
    coro.close()
    raise RuntimeError("it waits for something")


def _helper(hass: HomeAssistant, domain: str, st: State) -> Entity:
    name, config = HELPERS[domain]
    a = dict(st.attributes)
    if domain == "input_datetime" and "has_date" not in a and "has_time" not in a:
        a["has_date"], a["has_time"] = "-" in st.state, ":" in st.state
    try:
        cls = getattr(import_module(f"homeassistant.components.{domain}.entity"), name)
    except (ImportError, AttributeError):
        cls = getattr(import_module(f"homeassistant.components.{domain}"), name)
    ent = cls.from_yaml({"id": st.entity_id.partition(".")[2], "name": a.get("friendly_name"), "icon": a.get("icon"), **config(a)})
    ent.entity_id = st.entity_id
    return ent


class Things(dict):
    """The entities of one kind, each made when something reaches for it. Home Assistant's services find whom they are for in here."""

    def __init__(self, hass: HomeAssistant, domain: str) -> None:
        super().__init__()
        self.hass, self.domain, self.platform = hass, domain, None

    def make(self, entity_id: str) -> Entity | None:
        st = self.hass.states.bare(entity_id)
        if st is None or entity_id.partition(".")[0] != self.domain:
            return None
        token = QUIET.set(True)
        try:
            ent = _helper(self.hass, self.domain, st) if self.domain in HELPERS else KINDS[self.domain](entity_id)
            ent._attr_name = st.attributes.get("friendly_name")  # noqa: SLF001
            ent.add_to_platform_start(self.hass, self.platform, None)
            ent._platform_state = EntityPlatformState.ADDED  # noqa: SLF001
            if self.domain in HELPERS:
                with suppress(Exception):
                    drive(ent.async_added_to_hass())
                self.hass.states.put(st)
            else:
                ent.take(st)
            self[entity_id] = ent
            self.hass.states.told[entity_id] = _tells(ent)
        finally:
            QUIET.reset(token)
        return ent

    @staticmethod
    def take_in(stage: Any, eid: str, state: str, attrs: dict[str, Any] | None, *, whole: bool = False, whose: int | None = None) -> bool:
        """It says it is so now: the person set it, or its device told. False: it was so already. whole: it was recorded so (whose doing it was with it, as
        much as is known), and that is all there was to it."""
        hass, rec, domain = stage.hass, stage.rec, eid.partition(".")[0]
        old = hass.states.bare(eid)
        a = dict(attrs or {}) if whole else {**(old.attributes if old else {}), **(attrs or {})}
        if isinstance(things := hass.data.get(DATA_DOMAIN_ENTITIES, {}).get(domain), Things):
            things.take(State(eid, state, a))
        rec.clear(eid, {"", *(a if whole else attrs or {}), *((MORE,) if whole else ())})
        by = rec.whom(eid, whose) if whole else Context()
        hass.states.by_hand = True
        # (said again, it is what it was, and has been heard of now)
        hass.states.async_set_internal(eid, state, a, False, by, None, hass.loop.time())
        return old is None or old.state != state or dict(old.attributes) != a

    def take(self, st: State) -> None:
        """Somebody set it so by hand: it is so."""
        ent = super().get(st.entity_id)
        if ent is None:
            return
        if isinstance(ent, Thing):
            ent.take(st)
            self.hass.states.told[st.entity_id] = _tells(ent)
            return
        if self.domain not in HELPERS:  # (Home Assistant's own, worked out from others: it goes on as that)
            return
        with suppress(Exception):
            drive(ent.async_will_remove_from_hass())
        del self[st.entity_id]

    def get(self, key: str, default: Any = None) -> Any:
        return super().get(key) or self.make(key) or default

    def __getitem__(self, key: str) -> Any:
        if (ent := self.get(key)) is None:
            raise KeyError(key)
        return ent

    def __contains__(self, key: object) -> bool:
        return isinstance(key, str) and key.partition(".")[0] == self.domain and self.hass.states.bare(key) is not None

    def _all(self) -> list[str]:
        return [*{**super().copy(), **dict.fromkeys(self.hass.states.async_entity_ids(self.domain))}]

    def values(self) -> Any:
        return [e for k in self._all() if (e := self.get(k)) is not None]

    def items(self) -> Any:
        return [(k, e) for k in self._all() if (e := self.get(k)) is not None]

    def __iter__(self) -> Iterator[str]:
        return iter(self._all())


def _tells(ent: Entity) -> tuple[str, dict[str, Any]]:
    try:
        calc = ent._async_calculate_state()  # noqa: SLF001
        return calc.state, dict(calc.attributes)
    except Exception:  # noqa: BLE001 - one that can't say yet how it is has said nothing
        return "", {}
