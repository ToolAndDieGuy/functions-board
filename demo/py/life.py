"""What goes on in the demo's home: two people, their doors, lamps and washing, as a list for each day.

The same day comes out the same every time. past.py plays the days before the visit; the page plays on from now (page.py), so that something
happens on the board while somebody looks at it."""

from __future__ import annotations

from collections.abc import Iterator
import math
import random
from typing import Any

# (when, in seconds of the day; the action; its entity; its data)
Event = tuple[float, str, str, dict[str, Any]]
H, M = 3600, 60
ROOMS = ("hall", "kitchen", "living_room", "dining_room", "office", "bedroom", "kids_room", "bathroom", "laundry", "basement", "stairs", "pantry")
EVENING = ("kitchen", "living_room", "living_room", "dining_room", "hall", "bathroom", "stairs", "kids_room")


def _day(n: int, weekday: int, month: int) -> Iterator[Event]:
    r = random.Random(1000 + n)

    def say(at: float, entity: str, state: Any) -> Event:
        return (at, "home_devices.report", entity, {"state": state})

    def do(at: float, action: str, entity: str, **data: Any) -> Event:
        return (at, action, entity, data)

    def moves(room: str, at: float) -> Iterator[Event]:
        yield say(at, f"binary_sensor.{room}_motion", "on")
        yield say(at + r.uniform(20, 200), f"binary_sensor.{room}_motion", "off")

    def drive(at: float, left_open: bool) -> Iterator[Event]:
        """The garage door for a car, sometimes forgotten: that is what its auto-close is for."""
        yield do(at, "cover.open_cover", "cover.garage_door")
        yield say(at + 25, "binary_sensor.garage_beam", "on")
        yield say(at + 33, "binary_sensor.garage_beam", "off")
        if not left_open:
            yield do(at + r.uniform(60, 200), "cover.close_cover", "cover.garage_door")

    work = weekday < 5
    cold = 10 - 10 * math.cos((month - 1) / 12 * 2 * math.pi) + 3 * math.sin(n * 0.9)  # (January: 0 °C, July: 20)
    # what the sensors say through the day
    for q in range(48):
        at = q * 30 * M + r.uniform(5, 90)
        h = at / H
        sun = max(0.0, math.sin((h - 7) / 10 * math.pi)) if 7 < h < 17 else 0.0
        out = cold + 5 * math.sin((h - 9) / 24 * 2 * math.pi) + r.uniform(-0.4, 0.4)
        yield say(at, "sensor.outside_temperature", round(out, 1))
        yield say(at + 7, "sensor.coop_temperature", round(out + 2.2, 1))
        yield say(at + 12, "sensor.inside_temperature", round(20.2 + 0.8 * math.sin((h - 11) / 24 * 2 * math.pi) + r.uniform(-0.3, 0.3), 1))
        yield say(at + 20, "sensor.daylight", round(sun * (9000 if n % 3 else 2500) + r.uniform(0, 4)))
        yield say(at + 31, "sensor.house_load", round(320 + 900 * (17 < h < 22) + 500 * (6.5 < h < 8.5) + r.uniform(0, 260)))
        if q % 2 == 0:
            yield say(at + 40, "sensor.power_price", round(0.08 + 0.1 * (h > 6) + 0.12 * (17 <= h < 21) + r.uniform(0, 0.015), 3))
        if q % 8 == 0:
            yield say(at + 50, "sensor.soil_moisture", round(38 - (n % 6) * 3 - h / 12, 1))
    # the morning. Now and then nobody thinks of the alarm before going through the hall
    if n % 7 != 4:
        yield do(5.9 * H, "alarm_control_panel.alarm_disarm", "alarm_control_panel.alarm")
    up = 6.4 * H + r.uniform(0, 25) * M if work else 7.8 * H + r.uniform(0, 45) * M
    for k, room in enumerate(("bedroom", "bathroom", "stairs", "hall", "kitchen", "bathroom", "kitchen", "pantry")):
        yield from moves(room, up + k * r.uniform(3, 6) * M)
    yield do(up + 25 * M, "light.turn_on", "light.kitchen_light", brightness_pct=80)
    yield do(up + 70 * M, "light.turn_off", "light.kitchen_light")
    for _ in range(r.randint(2, 4)):
        yield do(r.uniform(9, 11) * H if not work else r.uniform(7.2, 7.9) * H, "input_button.press", "input_button.egg")
    yield do(up + 12 * M, "input_button.press", "input_button.loop_now")
    back = 17 * H
    if work:
        gone = 8 * H + r.uniform(0, 25) * M
        yield do(gone - 5 * M, "lock.unlock", "lock.front_door")
        if n % 2:
            yield do(gone - 20 * M, "light.turn_on", f"light.{r.choice(('office', 'living_room', 'bedroom'))}_ceiling")
        yield say(gone - 4 * M, "binary_sensor.front_door_open", "on")
        yield say(gone - 3.6 * M, "binary_sensor.front_door_open", "off")
        yield from drive(gone, left_open=n % 4 == 1)
        yield do(gone + 6 * M, "input_boolean.turn_off", "input_boolean.alex_home")
        home_office = weekday == 4
        if not home_office:
            yield do(gone + 14 * M, "input_boolean.turn_off", "input_boolean.sam_home")
            yield do(16.4 * H + r.uniform(0, 30) * M, "input_boolean.turn_on", "input_boolean.sam_home")
        else:
            for _ in range(9):
                yield from moves(r.choice(("office", "office", "kitchen", "hall")), r.uniform(9, 16) * H)
        back = 17.2 * H + r.uniform(0, 40) * M
        yield from drive(back - 4 * M, left_open=n % 5 == 2)
        yield do(back, "input_boolean.turn_on", "input_boolean.alex_home")
        yield do(back + M, "lock.unlock", "lock.front_door")
        yield say(back + 2 * M, "binary_sensor.front_door_open", "on")
        yield say(back + 2.5 * M, "binary_sensor.front_door_open", "off")
    else:
        for _ in range(14):
            yield from moves(r.choice(ROOMS), r.uniform(9.5, 17) * H)
        yield from drive(10.1 * H, left_open=n % 2 == 0)
        yield say(13 * H, "binary_sensor.window", "on")
        yield say(13.4 * H, "binary_sensor.window", "off")
    # the evening
    for _ in range(13):
        yield from moves(r.choice(EVENING), r.uniform(back + 10 * M, 22 * H))
    yield do(18 * H + r.uniform(0, 20) * M, "light.turn_on", "light.kitchen_light", brightness_pct=100)
    yield do(21.2 * H, "light.turn_on", "light.bedroom_lamp", brightness_pct=40)
    if n % 3 == 0:
        yield do(20 * H, "input_button.press", "input_button.loop_now")
    if n % 2 == 0:
        wash = 18.5 * H + r.uniform(0, 40) * M
        yield say(wash, "sensor.washer_power", 12)
        for k in range(1, 8):
            yield say(wash + k * 7 * M, "sensor.washer_power", round(r.uniform(180, 520)))
        yield say(wash + 57 * M, "sensor.washer_power", 1.4)
        yield from moves("laundry", wash - 40)
    yield do(22.7 * H + r.uniform(0, 25) * M, "script.turn_on", "script.good_night")
    yield from moves("bathroom", 23 * H)
    yield do(23.4 * H, "light.turn_off", "light.bedroom_lamp")
    if r.random() < 0.5:
        yield from moves("bathroom", r.uniform(2, 4.5) * H)
    # what doesn't happen every day
    if n % 6 == 3:
        yield say(14 * H, "binary_sensor.rain", "on")
        yield say(16.2 * H, "binary_sensor.rain", "off")
    if n % 14 == 9:
        yield say(19.1 * H, "binary_sensor.leak_kitchen", "on")
        yield say(19.4 * H, "binary_sensor.leak_kitchen", "off")
        yield do(19.6 * H, "switch.turn_on", "switch.main_valve")
    if n % 7 == 5:
        for k in range(3):
            yield from moves("spare_room", (11 + 2 * k) * H)


# how the house stands when it is first lived in: what its helpers are set to, and which devices are on
START: list[tuple[str, str, dict[str, Any]]] = [
    ("input_number.set_value", "input_number.comfort", {"value": 20.5}),
    ("input_number.set_value", "input_number.cheap_below", {"value": 0.1}),
    ("input_number.set_value", "input_number.water_minutes", {"value": 12}),
    ("input_number.set_value", "input_number.night_level", {"value": 15}),
    ("input_datetime.set_datetime", "input_datetime.quiet_from", {"time": "22:00:00"}),
    ("input_datetime.set_datetime", "input_datetime.quiet_to", {"time": "07:00:00"}),
    ("input_datetime.set_datetime", "input_datetime.coop_light_at", {"time": "05:30:00"}),
    ("input_boolean.turn_on", "input_boolean.alex_home", {}),
    ("input_boolean.turn_on", "input_boolean.sam_home", {}),
    ("input_boolean.turn_on", "input_boolean.anyone_home", {}),
    ("input_boolean.turn_on", "input_boolean.garage_auto_close", {}),
    ("switch.turn_on", "switch.main_valve", {}),
]


def day(n: int, weekday: int, month: int) -> list[Event]:
    """Day n of the home, in order."""
    return sorted((e for e in _day(n, weekday, month) if 0 <= e[0] < 24 * H), key=lambda e: e[0])
