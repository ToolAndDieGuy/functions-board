"""Template Studio's blocks (0.17.0, lib/tpl/blocks.js), held to Home Assistant's core.

Every preset of presets.json, as the blocks compile it, renders in Home Assistant without an error or a warning and
gives the type the blocks say, in three homes: one where everything reports, one where nothing does, and one with
none of it. In the first it gives the value written beside it (or a number, or a yes or no, where it reads the clock),
and its availability too. A list of names is never longer than the 255 characters a state can hold.
"""

from __future__ import annotations

from datetime import timedelta
import json
import logging
from pathlib import Path
import subprocess

import pytest

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, entity_registry as er, label_registry as lr, template
from homeassistant.util import dt as dt_util

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PRESETS = json.loads((HERE / "presets.json").read_text(encoding="utf-8"))

WINDOWS = [
    ("binary_sensor.w1", "on", {"device_class": "window", "friendly_name": "Kitchen window"}),
    ("binary_sensor.w2", "off", {"device_class": "window", "friendly_name": "Hall window"}),
    ("binary_sensor.w3", "off", {"device_class": "window", "friendly_name": "Bath window"}),
    ("binary_sensor.d1", "off", {"device_class": "door", "friendly_name": "Back door"}),
]
HALL = [("sensor.h1", "21", {}), ("sensor.h2", "22", {}), ("sensor.h3", "unavailable", {})]
OTHER = [
    ("sensor.t1", "20.46", {"friendly_name": "Kitchen temperature"}),
    ("sensor.t2", "22.5", {"friendly_name": "Hall temperature"}),
    ("sensor.t3", "unavailable", {"friendly_name": "Attic temperature"}),
    ("sensor.t4", "unknown", {}),
    ("sensor.t5", "23", {"friendly_name": "Bath temperature"}),
    ("light.porch", "on", {"brightness": 180, "color_mode": "brightness"}),
    ("light.hall", "off", {}),
]


@pytest.fixture
def compiled() -> dict:
    out = subprocess.run(["node", str(HERE / "blocks.js")], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def _home(hass: HomeAssistant, kind: str) -> None:
    if kind == "empty":
        return
    labels = lr.async_get(hass)
    labels.async_create("Windows")
    labels.async_create("Many")
    ar.async_get(hass).async_create("Hall")
    ents = er.async_get(hass)

    def add(entity_id: str, state: str, attrs: dict, **reg) -> None:
        domain, obj = entity_id.split(".")
        ents.async_get_or_create(domain, "test", obj, suggested_object_id=obj)
        if reg:
            ents.async_update_entity(entity_id, **reg)
        hass.states.async_set(entity_id, state if kind == "some" else "unavailable", attrs)

    for eid, st, at in WINDOWS:
        add(eid, st, at, labels={"windows"})
    for eid, st, at in HALL:
        add(eid, st, at, area_id="hall")
    for eid, st, at in OTHER:
        add(eid, st, at)
    for i in range(40):
        add(f"binary_sensor.many_{i}", "on", {"friendly_name": f"Window number {i} on the long side of the house"}, labels={"many"})
    later = dt_util.now() + timedelta(days=2)
    add("sensor.when", later.isoformat(), {"device_class": "timestamp"})
    add("calendar.bins", "off", {"start_time": (dt_util.now() + timedelta(hours=5)).strftime("%Y-%m-%d %H:%M:%S")})
    hass.states.async_set("group.temps", "unknown", {"entity_id": ["sensor.t1", "sensor.t2"]})
    soon = dt_util.utcnow()
    hass.states.async_set("sun.sun", "above_horizon" if kind == "some" else "unavailable", {
        "next_rising": (soon + timedelta(hours=14)).isoformat(), "next_setting": (soon + timedelta(hours=3)).isoformat(),
    } if kind == "some" else {})


def _render(hass: HomeAssistant, text: str, parse: bool):
    return template.Template(text, hass).async_render(parse_result=parse)


@pytest.mark.parametrize("kind", ["some", "none", "empty"])
async def test_every_block_renders_in_any_home(hass: HomeAssistant, compiled: dict, caplog: pytest.LogCaptureFixture, kind: str) -> None:
    _home(hass, kind)
    await hass.async_block_till_done()
    caplog.clear()
    caplog.set_level(logging.WARNING)
    for key, made in compiled.items():
        want = PRESETS[key]
        value = _render(hass, made["state"], True)
        text = _render(hass, made["state"], False)
        kind_of = made["type"]
        if kind_of == "timestamp":
            assert value is None or dt_util.parse_datetime(str(value)) is not None, (key, value)
        elif kind_of == "bool":
            assert isinstance(value, bool), (key, value)
        elif kind_of == "number":
            assert value is None or (isinstance(value, (int, float)) and not isinstance(value, bool)), (key, value)
        else:
            assert isinstance(text, str) and len(text) <= 255, (key, text)
        if made["availability"]:
            assert isinstance(_render(hass, made["availability"], True), bool), key
        if kind != "some":
            continue
        if "state" in want:
            assert text == want["state"], (key, text, made["state"])
        if want.get("timestamp"):
            assert dt_util.parse_datetime(str(value)) is not None, (key, value)
        if want.get("number"):
            assert isinstance(value, (int, float)) and not isinstance(value, bool), (key, value)
        if "availability" in want:
            assert _render(hass, made["availability"], False) == want["availability"], key
        if want.get("long"):
            assert len(text) == 255 and text.endswith("…"), (key, len(text))
    bad = [r.getMessage() for r in caplog.records if r.levelno >= logging.WARNING and r.name.startswith("homeassistant.helpers.template")]
    assert not bad, bad


async def test_a_countdown_counts_and_how_long_reads_the_clock(hass: HomeAssistant, compiled: dict) -> None:
    _home(hass, "some")
    await hass.async_block_till_done()
    days = _render(hass, compiled["until_date"]["state"], True)
    assert 1.9 <= days <= 2.0, days
    hours = _render(hass, compiled["until_attr"]["state"], True)
    assert 4.9 <= hours <= 5.0, hours
    assert _render(hass, compiled["since_on"]["state"], True) == 0  # it just turned on
    info = template.Template(compiled["since_on"]["state"], hass).async_render_to_info()
    assert info.has_time, "how long it's been updates with the clock"
    # half an hour before the next sunset: in Home Assistant's own time zone
    at = dt_util.parse_datetime(_render(hass, compiled["sun_setting_before"]["state"], False))
    want = dt_util.as_local(dt_util.utcnow() + timedelta(hours=3) - timedelta(minutes=30))
    assert abs((at - want).total_seconds()) < 5 and at.utcoffset() == want.utcoffset(), (at, want)


async def test_a_time_moved_by_an_offset_and_given_as_a_timestamp_a_time_of_day_or_a_count(hass: HomeAssistant, compiled: dict) -> None:
    # 0.18.2: offsets in hours, minutes and seconds (16 hours, past the old 12-hour cap); a time, a time of day or a count
    _home(hass, "some")
    await hass.async_block_till_done()
    now = dt_util.utcnow()

    def at(key: str):
        return dt_util.parse_datetime(_render(hass, compiled[key]["state"], False))

    def near(got, want, key: str) -> None:
        want = dt_util.as_local(want)
        assert got is not None and abs((got - want).total_seconds()) < 5 and got.utcoffset() == want.utcoffset(), (key, got, want)

    near(at("sun_after_16h"), now + timedelta(hours=3, minutes=0) + timedelta(hours=16), "sun_after_16h")
    near(at("since_time"), now + timedelta(hours=16), "since_time")  # it just turned on
    near(at("until_time"), now + timedelta(days=1), "until_time")  # two days away, a day before
    near(at("until_attr_time"), now + timedelta(hours=5), "until_attr_time")  # no zone: read in Home Assistant's
    near(at("remember_after"), now + timedelta(hours=16), "remember_after")
    clock = _render(hass, compiled["sun_clock"]["state"], False)
    want = dt_util.as_local(now + timedelta(hours=14) - timedelta(hours=1, minutes=30, seconds=30))
    assert clock in {want.strftime("%H:%M"), (want - timedelta(seconds=5)).strftime("%H:%M"), (want + timedelta(seconds=5)).strftime("%H:%M")}, (clock, want)
    assert 149 <= _render(hass, compiled["sun_count"]["state"], True) <= 150
    assert 46.9 <= _render(hass, compiled["until_before"]["state"], True) <= 47.0

    # 0.18.3: once sunset passes, next_setting jumps ~24 h ahead; +16 h targets yesterday's sunset + 16 h (12 h from now)
    hass.states.async_set("sun.sun", "below_horizon", {
        "next_rising": (now + timedelta(hours=8)).isoformat(),
        "next_setting": (now + timedelta(hours=20)).isoformat(),
    })
    await hass.async_block_till_done()
    near(at("sun_after_16h"), now + timedelta(hours=12), "sun_after_16h_prev")

    # ... and holds that target through its 1-minute firing window before rolling to tomorrow's
    hass.states.async_set("sun.sun", "above_horizon", {
        "next_rising": (now + timedelta(hours=20)).isoformat(),
        "next_setting": (now + timedelta(hours=8) - timedelta(seconds=30)).isoformat(),
    })
    await hass.async_block_till_done()
    near(at("sun_after_16h"), now - timedelta(seconds=30), "sun_after_16h_grace")
