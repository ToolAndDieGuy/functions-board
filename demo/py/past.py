"""Makes the demo's past, as the demo is built: python demo/py/past.py <the home's folder> <where it goes> [the day it ends] [days]

The home (home.js) is started three weeks before that day, on the clock the sandbox has (bench/clock.py), and lived in: its automations run as
they do at a home, its recorder writes them down, and the board keeps what it keeps. Its days are 24 hours with no time zone, and end on a Monday
at midnight. A visit comes in at some hour of some weekday, so of the last week all that is kept in .storage is put aside at every hour
(<where it goes>/at/<weekday>-<hour>.zip), and the page (page.py) takes the hour before the visit, with the recorder's file up to then, and moves
both to the visitor's days."""

from __future__ import annotations

import asyncio
import datetime as dt
import json
import logging
from pathlib import Path
import sys
import types
from typing import Any
import zipfile

HERE = Path(__file__).parent
BENCH = HERE.parents[1] / "custom_components" / "functions_board" / "bench"
sys.path.insert(0, str(HERE))
_pkg = types.ModuleType("functions_bench")
_pkg.__path__ = [str(BENCH)]
sys.modules["functions_bench"] = _pkg

from functions_bench import clock  # noqa: E402

import house  # noqa: E402
import life  # noqa: E402

from homeassistant.components.trace.const import DATA_TRACE, DATA_TRACE_STORE  # noqa: E402
from homeassistant.helpers import entity_registry as er, restore_state  # noqa: E402
from jwt import api_jwt  # noqa: E402

Clock = clock.Clock


class Loop(clock.Loop):
    """The sandbox's, on which time also goes by, a little, while things are done: a statistics helper that looks at the very moment a
    value is as old as it may be would otherwise look again at that moment for ever."""

    def _run_once(self) -> None:
        Clock.now += 1e-5
        super()._run_once()


DAY = 86400
WEEK = 7


async def _named(home: house.House) -> None:
    """Its helpers under the ids the automations have, and its functions: a label on each piece, as the board's own import makes them."""
    reg, hass = er.async_get(home.hass), home.hass
    for e in list(reg.entities.values()):
        want = f"{e.domain}.{e.unique_id}"
        if e.platform == e.domain and e.domain not in ("automation", "scene", "person") and e.entity_id != want:
            reg.async_update_entity(e.entity_id, new_entity_id=want)
    labels = []
    for f in json.loads((home.dir / "functions.json").read_text()):
        label = (await home.ask("config/label_registry/create", name=f["name"], icon=f["icon"]))["label_id"]
        labels.append(label)
        for domain, uid in f["items"]:
            found = next((e for e in reg.entities.values() if e.domain == domain and e.unique_id == uid), None)
            if found is None:
                logging.getLogger("past").warning("%s: no %s.%s", f["name"], domain, uid)
                continue
            reg.async_update_entity(found.entity_id, labels={*found.labels, label})
    at = await home.ask("functions_board/get")
    await home.ask("functions_board/set_functions", functions=labels, rev=at["fn_rev"], client="past")
    await hass.async_block_till_done()


async def _going(loop: Loop, work: Any) -> Any:
    """Something of Home Assistant's own that waits for a timer: time goes on until it is done."""
    task = asyncio.ensure_future(work)
    while not task.done():
        await loop.to(Clock.now + 0.05)
    return task.result()


async def _do(home: house.House, action: str, entity: str, data: dict[str, Any]) -> None:
    domain, name = action.split(".")
    await home.hass.services.async_call(domain, name, {**data, "entity_id": entity}, blocking=False)


def _state(state: str, **attributes: Any) -> dict[str, Any]:
    return {"state": state, "attributes": attributes}


def _check(name: str, items: list[str], start: dict[str, Any], steps: list[dict[str, Any]], expect: list[dict[str, Any]]) -> dict[str, Any]:
    return {"name": name, "items": items, "start": start, "steps": steps, "answers": [], "expect": expect}


# what somebody made of the board in that time. How many days before the last week (a visit can be on its first day), at what hour, what:
#   version: a function saved as it is, under a name; edit: a piece of an automation, by its path, made something else; checks and rules: saved
WORK: list[tuple[int, float, str, str, Any]] = [
    (9, 9.5, "version", "Garage", ("As it was", "Before the message was made clearer")),
    (8, 20.1, "version", "Chicken coop", ("Autumn hours", "Light until eight in the evening")),
    (8, 20.2, "edit", "chicken_coop_evening_light_off", (["triggers", 0, "at"], "19:30:00")),
    (6, 18.6, "edit", "garage_left_open", (["actions", 0, "else", 0, "data", "message"], "The garage door has been open for ten minutes.")),
    (5, 10.4, "rules", "Garage", [{"k": "atmost", "id": "cover.garage_door", "is": "open", "secs": 3600}]),
    (5, 10.6, "checks", "Garage", [
        _check("Left open, it closes by itself", ["automation.garage_opened_starts_the_timer", "automation.garage_left_open", "script.garage_close"],
               {"cover.garage_door": _state("closed"), "input_boolean.garage_auto_close": _state("on"), "binary_sensor.garage_beam": _state("off")},
               [{"op": "set", "id": "cover.garage_door", "state": "open"}, {"op": "advance", "ms": 11 * 60000}],
               [{"k": "ran", "id": "automation.garage_left_open"}, {"k": "state", "id": "cover.garage_door", "state": "closed"}]),
        _check("Something in the doorway: it stays open", ["automation.garage_opened_starts_the_timer", "automation.garage_left_open", "script.garage_close"],
               {"cover.garage_door": _state("closed"), "input_boolean.garage_auto_close": _state("on"), "binary_sensor.garage_beam": _state("on")},
               [{"op": "set", "id": "cover.garage_door", "state": "open"}, {"op": "advance", "ms": 11 * 60000}],
               [{"k": "state", "id": "cover.garage_door", "state": "open"}]),
    ]),
    (4, 11.0, "rules", "Climate", [{"k": "apart", "id": "switch.heater", "is": "on", "other": "switch.cooler", "otherIs": "on", "secs": 5}]),
    (4, 11.2, "checks", "Water safety", [
        _check("A wet kitchen floor shuts the water", ["automation.water_safety_a_leak_shuts_the_water"],
               {"switch.main_valve": _state("on"), "group.leaks": _state("off"), **{f"binary_sensor.leak_{r}": _state("off") for r in ("kitchen", "bath", "basement")}},
               [{"op": "set", "id": "binary_sensor.leak_kitchen", "state": "on"}, {"op": "advance", "ms": 5000}],
               [{"k": "state", "id": "switch.main_valve", "state": "off"}]),
    ]),
    (1, 19.8, "edit", "security_door_left_unlocked", (["triggers", 0, "for", "minutes"], 10)),
]


async def _work(home: house.House, what: str, on: str, how: Any) -> None:
    if what == "edit":
        path = f"/api/config/automation/config/{on}"
        config = json.loads((await home.fetch("GET", path))[2])
        *way, last = how[0]
        at = config
        for k in way:
            at = at[k]
        if last not in at:
            raise KeyError(f"{on}: nothing at {how[0]}")
        at[last] = how[1]
        status, _, said = await home.fetch("POST", path, json.dumps(config).encode())
        if status != 200:
            raise RuntimeError(f"{on}: {said!r}")
        return
    label = next(x["label_id"] for x in await home.ask("config/label_registry/list") if x["name"] == on)
    if what == "version":
        await home.ask("functions_board/version_save", label=label, name=how[0], desc=how[1])
        return
    now = int(Clock.now * 1000)
    rows = [{"id": "fn-rules", "name": "Rules", "at": now, "start": {}, "items": [], "steps": [{"op": "next"}], "answers": [], "expect": how}] if what == "rules" else [{**c, "id": f"c{now + k}", "at": now} for k, c in enumerate(how)]
    done = await home.ask("functions_board/change", parts=[{"op": "check", "label": label, "id": r["id"], "on": None, "to": r} for r in rows], client="past")
    if not done["done"]:
        raise RuntimeError(f"{on}: {done}")


async def _put_aside(home: house.House, to: Path) -> None:
    """All of .storage as it is this hour."""
    hass = home.hass
    await restore_state.async_get(hass).async_dump_states()
    await hass.data[DATA_TRACE_STORE].async_save({k: list(b.all_traces()) for k, b in hass.data[DATA_TRACE].items()})
    with zipfile.ZipFile(to, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted((home.dir / ".storage").iterdir()):
            if f.name.startswith("tmp"):  # (one being written)
                continue
            z.write(f, f".storage/{f.name}")


async def _live(home: house.House, loop: Loop, first: float, days: int, out: Path) -> None:
    work, week = [w for w in WORK if w[0] <= days - WEEK], first + (days - WEEK) * DAY
    hours = [week + h * 3600 for h in range(WEEK * 24)]

    async def on(to: float) -> None:
        """On to then, putting aside every hour of the last week on the way, and with somebody at the board now and then."""
        while True:
            at = week - work[0][0] * DAY + work[0][1] * 3600 if work else to + 1
            if at <= to:
                await loop.to(at)
                await _going(loop, _work(home, *work.pop(0)[2:]))
            elif hours and hours[0] <= to:
                await loop.to(hours[0])
                await _going(loop, _put_aside(home, out / "at" / f"{int(hours[0] - week) // DAY}-{int(hours[0] - week) % DAY // 3600}.zip"))
                hours.pop(0)
            else:
                break
        await loop.to(to)

    for n in range(days):
        start = first + n * DAY
        for at, action, entity, data in life.day(n, (day := dt.datetime.fromtimestamp(start, dt.UTC)).weekday(), day.month):
            await on(start + at)
            await _do(home, action, entity, data)
        await on(start + DAY - 1)
        print(f"day {n + 1} of {days}: {len(home.hass.states.async_all())} states, {clock.real() - BEGAN:.0f} s", flush=True)


class _Then(dt.datetime):
    @classmethod
    def now(cls, tz: Any = None) -> Any:
        return cls.fromtimestamp(Clock.now, tz)


BEGAN = clock.real()


async def main(folder: str, to: str, last: dt.date, days: int) -> None:
    loop = asyncio.get_running_loop()
    end = dt.datetime.combine(last - dt.timedelta(days=last.weekday()), dt.time(), dt.UTC).timestamp()
    first, out = end - days * DAY, Path(to)
    (out / "at").mkdir(parents=True, exist_ok=True)
    Clock.now = first - 600
    home = house.House(folder)

    await _going(loop, home.start())
    await _going(loop, _named(home))
    # (started again, now that every piece has its name)
    await _going(loop, home.hass.async_stop(force=True))
    home = house.House(folder)
    await _going(loop, home.start())
    await loop.to(first)
    for action, entity, data in life.START:
        await _do(home, action, entity, data)
    await _live(home, loop, first, days, out)
    await loop.to(end - 0.5)
    await _going(loop, home.hass.async_stop(force=True))
    (out / "past.json").write_text(json.dumps({"end": end, "days": days}))


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING)
    house.one_thread()
    clock.install()
    api_jwt.datetime = _Then  # type: ignore[attr-defined]  # (a token made on this clock is held against it)
    loop_ = Loop()
    try:
        loop_.run_until_complete(main(sys.argv[1], sys.argv[2], dt.date.fromisoformat(sys.argv[3]) if len(sys.argv) > 3 else dt.date.today(), int(sys.argv[4]) if len(sys.argv) > 4 else 21))
    finally:
        logging.shutdown()
