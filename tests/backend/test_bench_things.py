"""Every kind of device's stand-in (0.39.0b16, bench/things.py), told all its services take: one that says nothing of itself, as a saved check may
have it, one that says all, and one that is unavailable or not known. Home Assistant may refuse; the stand-in itself never stumbles."""

from __future__ import annotations

from importlib import resources
from pathlib import Path
import re
from typing import Any

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util.yaml import parse_yaml

from custom_components.functions_board.bench import host as host_module
from custom_components.functions_board.bench.host import Host

from test_bench import a_set, host  # noqa: F401

# what a service has to be told, where it has to be told anything
TOLD: dict[str, dict[str, Any]] = {
    "climate.set_temperature": {"temperature": 21}, "climate.set_humidity": {"humidity": 50}, "climate.set_fan_mode": {"fan_mode": "low"}, "climate.set_preset_mode": {"preset_mode": "away"},
    "climate.set_hvac_mode": {"hvac_mode": "heat"}, "climate.set_swing_mode": {"swing_mode": "both"}, "climate.set_swing_horizontal_mode": {"swing_horizontal_mode": "on"},
    "cover.set_cover_position": {"position": 30}, "cover.set_cover_tilt_position": {"tilt_position": 30}, "valve.set_valve_position": {"position": 30},
    "date.set_value": {"date": "2026-02-03"}, "datetime.set_value": {"datetime": "2026-02-03 04:05:06"}, "time.set_value": {"time": "04:05:06"}, "text.set_value": {"value": "abc"}, "number.set_value": {"value": 3},
    "fan.set_percentage": {"percentage": 50}, "fan.set_preset_mode": {"preset_mode": "auto"}, "fan.set_direction": {"direction": "reverse"}, "fan.oscillate": {"oscillating": True},
    "humidifier.set_humidity": {"humidity": 40}, "humidifier.set_mode": {"mode": "eco"}, "light.turn_on": {"brightness_step": 20, "rgb_color": [255, 0, 0]}, "light.toggle": {"brightness": 9},
    "media_player.volume_set": {"volume_level": 0.5}, "media_player.volume_mute": {"is_volume_muted": True}, "media_player.media_seek": {"seek_position": 10}, "media_player.select_source": {"source": "TV"},
    "media_player.play_media": {"media": {"media_content_id": "x", "media_content_type": "music"}}, "media_player.select_sound_mode": {"sound_mode": "night"}, "media_player.shuffle_set": {"shuffle": True},
    "media_player.repeat_set": {"repeat": "all"}, "media_player.join": {"group_members": ["media_player.y"]},
    "remote.send_command": {"command": "up"}, "remote.learn_command": {"command": "up"}, "remote.delete_command": {"command": "up"}, "select.select_option": {"option": "a"}, "siren.turn_on": {"duration": 3},
    "vacuum.set_fan_speed": {"fan_speed": "max"}, "vacuum.send_command": {"command": "dance"}, "water_heater.set_temperature": {"temperature": 50}, "water_heater.set_operation_mode": {"operation_mode": "eco"},
    "water_heater.set_away_mode": {"away_mode": True}, "alarm_control_panel.alarm_disarm": {"code": "1234"}, "lock.unlock": {"code": "1234"},
}
# asked for what they answer, which nothing here does
ANSWERS = {"media_player.browse_media", "media_player.search_media", "vacuum.clean_area"}
# a state of its own, and all it says of itself then
SAYS: dict[str, tuple[str, dict[str, Any]]] = {
    "alarm_control_panel": ("disarmed", {"supported_features": 63}), "button": ("2026-01-01T00:00:00+00:00", {}), "date": ("2026-01-01", {}), "datetime": ("2026-01-01T00:00:00+00:00", {}), "time": ("01:00:00", {}),
    "climate": ("cool", {"supported_features": 1023, "hvac_modes": ["off", "heat", "cool", "heat_cool"], "temperature": 20, "target_temp_low": None, "target_temp_high": None, "min_temp": 7, "max_temp": 35, "target_temp_step": 0.5,
                         "humidity": 40, "min_humidity": 30, "max_humidity": 90, "fan_mode": "auto", "fan_modes": ["auto", "low"], "preset_mode": "home", "preset_modes": ["home", "away"], "swing_mode": "off", "swing_modes": ["off", "both"],
                         "swing_horizontal_mode": "off", "swing_horizontal_modes": ["off", "on"], "hvac_action": "cooling"}),
    "cover": ("open", {"supported_features": 255, "current_position": 50, "current_tilt_position": 50}), "valve": ("open", {"supported_features": 15, "current_position": 50}),
    "fan": ("on", {"supported_features": 63, "percentage": 33, "percentage_step": 33.3, "preset_mode": None, "preset_modes": ["auto"], "oscillating": False, "direction": "forward"}),
    "humidifier": ("on", {"supported_features": 1, "humidity": 50, "min_humidity": 30, "max_humidity": 90, "mode": "baby", "available_modes": ["eco", "baby"]}),
    "lawn_mower": ("docked", {"supported_features": 15}), "lock": ("locked", {"supported_features": 1, "code_format": None}), "number": ("5", {"min": 0, "max": 10, "step": 1, "mode": "auto"}),
    "light": ("on", {"supported_features": 44, "supported_color_modes": ["color_temp", "hs"], "color_mode": "hs", "brightness": 100, "hs_color": [10, 10], "effect_list": ["a"], "effect": None, "min_color_temp_kelvin": 2000, "max_color_temp_kelvin": 6500}),
    "media_player": ("playing", {"supported_features": 8388607, "volume_level": 0.3, "is_volume_muted": False, "source": "Radio", "source_list": ["Radio", "TV"], "sound_mode": "day", "sound_mode_list": ["day", "night"], "shuffle": False, "repeat": "off"}),
    "remote": ("on", {"supported_features": 7}), "select": ("b", {"options": ["a", "b"]}), "siren": ("off", {"supported_features": 31, "available_tones": ["x"]}), "switch": ("off", {}), "text": ("x", {"min": 0, "max": 9, "mode": "text", "pattern": None}),
    "vacuum": ("docked", {"supported_features": 30716, "fan_speed": "low", "fan_speed_list": ["low", "max"]}),
    "water_heater": ("eco", {"supported_features": 15, "temperature": 45, "min_temp": 40, "max_temp": 60, "operation_list": ["off", "eco"], "operation_mode": "eco", "away_mode": "off"}),
}
# (read, never loaded: what runs in the bench's process stops the clock of the one it is loaded in)
KINDS = set(re.findall(r'"(\w+)":', Path(host_module.SOURCE, "things.py").read_text(encoding="utf-8").partition("KINDS: dict[str, type[Thing]] = {")[2].partition("}")[0]))
# what Python says of a fault of its own, and no part of Home Assistant to whoever calls it
STUMBLES = re.compile(r"has no attribute|unexpected keyword|positional argument|not iterable|not callable|not subscriptable|not supported between|NoneType|KeyError|NotImplemented|local variable")


def _services(domain: str) -> list[str]:
    """All Home Assistant has for a kind of thing, by its own list: one a later version adds is here by itself."""
    return [s for s in parse_yaml((resources.files("homeassistant.components") / domain / "services.yaml").read_text(encoding="utf-8")) if f"{domain}.{s}" not in ANSWERS and s != "reload" and not s.startswith(".")]


@pytest.mark.parametrize("how", ["bare", "full", "unknown", "unavailable"])
async def test_no_stand_in_stumbles(hass: HomeAssistant, host: Host, how: str) -> None:  # noqa: F811
    assert SAYS.keys() == KINDS
    sets, asked = {}, {}
    for domain, (state, attrs) in SAYS.items():
        eid, all_ = f"{domain}.x", _services(domain)
        asked[domain] = all_
        actions = [{"action": f"{domain}.{s}", "target": {"entity_id": eid}, "data": TOLD.get(f"{domain}.{s}", {}), "continue_on_error": True} for s in all_]
        cfg = {"triggers": [{"trigger": "event", "event_type": "go"}], "actions": [*actions, {"event": "there"}]}
        sets[domain] = a_set({"automation.x": cfg}, {eid: {"state": state if how in ("bare", "full") else how, "attributes": {} if how == "bare" else attrs}, "automation.x": {"state": "on"}})
    out = await host.play("h", sets, [{"set": d, "steps": [{"do": "event", "type": "go"}]} for d in SAYS])
    bad = []
    for domain, got in zip(SAYS, out, strict=True):
        if "error" in got:
            bad.append((domain, got["error"][-300:]))
            continue
        if got["broken"]:
            bad.append((domain, "isn't taken", got["broken"]))
            continue
        said = [e.get("e") or e.get("why") or "" for e in got["log"]]
        bad += [(domain, x) for x in said if STUMBLES.search(x)]
        if len([e for e in got["log"] if e["kind"] == "call"]) != len(asked[domain]) + 1:  # (and the event at the end)
            bad.append((domain, "didn't get to its end", [e.get("svc") for e in got["log"] if e["kind"] == "call"][-1:], said[-3:]))
        # what it was told is what it does, where it says all of itself and nothing refuses it
        if how == "full" and (refused := [x for x in said if x]):
            bad.append((domain, refused))
    assert not bad, "\n".join(map(str, bad))
