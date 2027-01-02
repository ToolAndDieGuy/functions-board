"""The sandbox's processes (0.39.0b16, bench/host.py): started when asked, handed the home, and what they say an answer rests on."""

from __future__ import annotations

import asyncio
from datetime import timedelta
import json
import os
import sys
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er, label_registry as lr
from homeassistant.helpers.json import JSONEncoder
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_system import US_CUSTOMARY_SYSTEM
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.functions_board import DATA_KEY
from custom_components.functions_board.bench import host as host_module
from custom_components.functions_board.bench.host import Host, copied
from custom_components.functions_board.sources import async_sources, rule_with

NOW = 1_770_000_000_000
LAMP = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}], "actions": [{"action": "light.turn_on", "target": {"area_id": "hall"}}]}


@pytest.fixture
async def host(hass: HomeAssistant):
    one = Host(hass)
    yield one
    await one.close()


def a_set(items: dict[str, Any], states: dict[str, Any] | None = None, **more: Any) -> dict[str, Any]:
    return {"items": [{"id": k, "cfg": v} for k, v in items.items()], "now": NOW, "states": states or {}, "full": False, "brief": False, **more}


OPEN = [{"do": "set", "id": "binary_sensor.door", "state": "on"}]


async def a_home(hass: HomeAssistant) -> None:
    """A hall with a lamp of its own and one of a device's in it."""
    entry = MockConfigEntry(domain="made_up")
    entry.add_to_hass(hass)
    ar.async_get(hass).async_create("Hall")
    dev = dr.async_get(hass).async_get_or_create(config_entry_id=entry.entry_id, identifiers={("made_up", "1")}, name="Ceiling")
    dr.async_get(hass).async_update_device(dev.id, area_id="hall")
    reg = er.async_get(hass)
    reg.async_get_or_create("light", "made_up", "a", suggested_object_id="ceiling", device_id=dev.id, config_entry=entry)
    lamp = reg.async_get_or_create("light", "made_up", "b", suggested_object_id="lamp")
    reg.async_update_entity(lamp.entity_id, area_id="hall", labels={lr.async_get(hass).async_create("Night").label_id})
    for e in ("light.ceiling", "light.lamp", "light.other", "binary_sensor.door"):
        hass.states.async_set(e, "off")


def lines(out: dict[str, Any], kind: str) -> list[Any]:
    return [e["key"] for e in out["log"] if e["kind"] == kind]


async def test_a_scenario_goes_by_the_home(hass: HomeAssistant, host: Host) -> None:
    """An area's lights are found as Home Assistant finds them, though the board sent none of it."""
    await a_home(hass)
    (out,) = await host.play("h", {"s": a_set({"automation.lamp": LAMP}, {"binary_sensor.door": {"state": "off"}})}, [{"set": "s", "steps": OPEN}])
    assert sorted(lines(out, "state")) == ["binary_sensor.door", "light.ceiling", "light.lamp"], out
    # what it went by that wasn't sent with it is told, as the home had it
    st = hass.states.get("light.lamp")
    assert out["found"]["light.lamp"] == ["off", int(st.last_updated.timestamp() * 1000)] and "binary_sensor.door" not in out["found"]
    # the home itself: nothing of it changed
    assert hass.states.get("light.lamp") is st


async def test_what_an_answer_rests_on(hass: HomeAssistant, host: Host) -> None:
    """(0.39.0b16) Each thing a scenario was given has the mark the integration has for it now, and another once that thing is another."""
    await a_home(hass)
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    lamp = er.async_get(hass).async_get("light.lamp").id
    cfg = {
        "id": "1", "alias": "lamp",
        "triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}],
        "conditions": [{"condition": "device", "type": "is_off", "device_id": er.async_get(hass).async_get("light.ceiling").device_id, "entity_id": lamp, "domain": "light"},
                       {"condition": "template", "value_template": "{{ area_entities('hall') | count > 1 and states('binary_sensor.door', with_unit=True) == 'on' }}"}],
        "actions": [{"action": "light.turn_on", "target": {"label_id": "night"}}],
    }
    assert await async_setup_component(hass, "automation", {"automation": [cfg]})
    await hass.async_block_till_done()
    a = a_set({"automation.lamp": cfg}, {"binary_sensor.door": {"state": "off"}})
    (out,) = await host.play("h", {"s": a}, [{"set": "s", "steps": OPEN, "given": True}])
    assert "light.lamp" in lines(out, "state"), out
    said = out["given"]
    assert {"items", "zone", "registry", "automation.lamp", "on:automation.lamp", "target:label:night", f"reg:{lamp}", "dp:binary_sensor.door"} <= said.keys()
    reader = hass.data[DATA_KEY].reader
    now = await reader.given_now(said)
    assert {k: v for k, v in said.items() if k != "items" and now.get(k, "?") != v} == {}

    async def moved() -> set[str]:
        got = await reader.given_now(said)
        return {k for k in said if k != "items" and got.get(k, "?") != said[k]}

    er.async_get(hass).async_update_entity("light.lamp", labels=set())
    assert await moved() == {"target:label:night", "registry"}
    await hass.config.async_update(latitude=1.5)
    assert "zone" in await moved()


async def test_templates_as_things_stand(hass: HomeAssistant, host: Host) -> None:
    hass.states.async_set("sensor.t", "20")
    (out,) = await host.play("h", {"s": a_set({}, {"sensor.t": {"state": "21.5"}})}, [{"set": "s", "steps": [], "render": [{"t": "{{ states('sensor.t') | float + a }}", "v": {"a": 1}}, {"t": "{{ 1 / 0 }}"}]}])
    assert out["rendered"][0] == {"r": 22.5} and "ZeroDivisionError" in out["rendered"][1]["e"]


async def test_a_home_that_is_another(hass: HomeAssistant, host: Host) -> None:
    """Its time zone, its registries or its services changed: nothing is played on the home that was, though the board names it as it did."""
    await a_home(hass)
    s = {"s": a_set({"automation.lamp": {**LAMP, "conditions": [{"condition": "template", "value_template": "{{ now().utcoffset().total_seconds() == 0 }}"}]}}, {"binary_sensor.door": {"state": "off"}})}
    play = {"set": "s", "steps": OPEN, "sid": "x", "have": 0, "given": True}
    await hass.config.async_update(time_zone="America/New_York")
    (one,) = await host.play("h", s, [play])
    await hass.config.async_update(time_zone="UTC")
    assert await host.play("h", {}, [play]) == [{"gone": True}]
    (two,) = await host.play("h", s, [{**play, "have": len(one["log"])}])
    assert "light.lamp" not in lines(one, "state") and "light.lamp" in lines(two, "state")
    assert two["given"]["zone"] != one["given"]["zone"]
    # (one that was being gone on with is told from its start: what whoever asked has of it was on another home)
    assert two["anew"] is True and two["log"][0] == one["log"][0]
    for change in (lambda: lr.async_get(hass).async_create("Another"), lambda: hass.services.async_register("vendor", "go", lambda _: None)):
        (still,) = await host.play("h", s, [play])
        assert not still.get("gone") and (await host.play("h", {}, [play]))[0].get("gone") is None
        change()
        await hass.async_block_till_done()
        assert await host.play("h", {}, [play]) == [{"gone": True}]


async def test_one_is_gone_on_with(hass: HomeAssistant, host: Host) -> None:
    """A scenario someone goes on with stays in one process; a set nobody has is asked for again."""
    await a_home(hass)
    s = {"s": a_set({"automation.lamp": LAMP}, {"binary_sensor.door": {"state": "off"}})}
    (one,) = await host.play("h", s, [{"set": "s", "steps": [], "sid": "x"}])
    w = host.at["x"][0]
    (two,) = await host.play("h", {}, [{"set": "s", "steps": OPEN, "sid": "x", "have": len(one["log"])}])
    assert host.at["x"][0] is w and "light.lamp" in lines(two, "state")
    assert (await host.play("h", {}, [{"set": "other", "steps": []}])) == [{"gone": True}]
    # its process lost everything (ended in between): all of it is said to the next one, and the answer is the same
    w.end()
    (three,) = await host.play("h", {}, [{"set": "s", "steps": OPEN, "sid": "x", "have": 0}])
    assert three["log"] == [*one["log"], *two["log"]]


async def test_one_without_an_end(hass: HomeAssistant, host: Host) -> None:
    """One that takes too long is ended, whoever asked is told, and the next is played."""
    forever = {"triggers": [{"trigger": "event", "event_type": "go"}], "conditions": ["{% for a in range(99999) %}{% for b in range(99999) %}{% endfor %}{% endfor %}"], "actions": []}
    s = {"s": a_set({"automation.x": forever}), "ok": a_set({"automation.lamp": LAMP}, {"binary_sensor.door": {"state": "off"}})}
    await host.play("h", s, [{"set": "ok", "steps": []}])
    with patch.object(host_module, "LIMIT", 1), patch.object(host_module._Worker.ask, "__defaults__", (1,)):
        (out,) = await host.play("h", {}, [{"set": "s", "steps": [{"do": "event", "type": "go"}]}])
    assert "no answer in 1 seconds" in out["error"]
    (out,) = await host.play("h", {}, [{"set": "ok", "steps": OPEN}])
    assert "error" not in out and "binary_sensor.door" in lines(out, "state")


def alive(group: int) -> bool:
    try:
        os.killpg(group, 0)
    except ProcessLookupError:
        return False
    return True


async def gone(group: int) -> bool:
    for _ in range(50):
        if not alive(group):
            return True
        await asyncio.sleep(0.1)
    return False


async def test_it_ends_with_all_it_started(hass: HomeAssistant, host: Host) -> None:
    """A scenario is played in a copy of the process: ended for taking too long, the copy goes too. One that ends by itself says with what."""
    forever = {"triggers": [{"trigger": "event", "event_type": "go"}], "conditions": ["{% for a in range(99999) %}{% for b in range(99999) %}{% endfor %}{% endfor %}"], "actions": []}
    ok = a_set({"automation.lamp": LAMP}, {"binary_sensor.door": {"state": "off"}})
    play = {"set": "ok", "steps": OPEN}
    # (the first of a set is played in the process itself, the ones after it in a copy)
    await host.play("h", {"ok": ok, "s": a_set({"automation.x": forever})}, [{"set": "s", "steps": []}])
    (w,) = [w for w in host.workers if w.proc]
    group = w.proc.pid
    with patch.object(host_module, "LIMIT", 1), patch.object(host_module._Worker.ask, "__defaults__", (1,)):
        (out,) = await host.play("h", {}, [{"set": "s", "steps": [{"do": "event", "type": "go"}]}])
    assert "no answer" in out["error"] and await gone(group)
    # nobody asks it any more (Home Assistant went without a word): it goes by itself
    assert "error" not in (await host.play("h", {}, [play]))[0]
    group = w.proc.pid
    w.proc.stdin.close()
    assert await gone(group)
    # ... and whoever asks next is answered by a new one, as after the system ended it
    assert "error" not in (await host.play("h", {}, [play]))[0]
    os.killpg(w.proc.pid, 9)
    assert "error" not in (await host.play("h", {}, [play]))[0]
    told = host.counts()
    assert (told["played"], told["processes"]) == (5, 1) and told["no_answer"] == {"no answer in 1 seconds": 1, "its process ended (0)": 1, "its process ended (-9)": 1}, told
    # (what a scenario's own fault says may name what is in the home)
    with patch.object(host_module._Worker, "_line", return_value={"error": "KeyError: light.of_somebody", "trace": ""}):
        assert "somebody" in (await host.play("h", {}, [play]))[0]["error"]
    assert host.counts()["no_answer"]["it failed"] == 1 and "somebody" not in str(host.counts())
    # one that ends whatever process it is asked of is said to: no third try
    with patch.object(host_module._Worker, "_line", side_effect=host_module.Ended("its process ended (-9)")):
        (out,) = await host.play("h", {}, [play])
    assert out == {"error": "its process ended (-9)"} and host.counts()["no_answer"]["its process ended (-9)"] == 3


async def test_the_command(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token: str) -> None:
    """Asked by the board; not by one who isn't an administrator, and not while the integration is off."""
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await a_home(hass)
    ask = {"type": "functions_board/bench", "home": "h", "sets": {"s": a_set({"automation.lamp": LAMP}, {"binary_sensor.door": {"state": "off"}})}, "plays": [{"set": "s", "steps": OPEN}]}
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id(ask)
    got = await ws.receive_json()
    assert got["success"] and "light.lamp" in lines(got["result"]["plays"][0], "state")
    other = await hass_ws_client(hass, hass_read_only_access_token)
    await other.send_json_auto_id(ask)
    assert (await other.receive_json())["error"]["code"] == "unauthorized"
    # (the diagnostics file says how it goes: numbers, and nothing of what was played)
    await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": False})
    told = (await ws.receive_json())["result"]["sandbox"]
    assert told["played"] == 1 and told["no_answer"] == {} and told["slowest_ms"] > 0 and set(told) == {"played", "slowest_ms", "no_answer", "processes", "at_most"}
    assert await hass.config_entries.async_unload(entry.entry_id)
    await ws.send_json_auto_id(ask)
    assert (await ws.receive_json())["error"]["code"] == "not_set_up"


async def test_an_update_before_the_restart(hass: HomeAssistant, tmp_path) -> None:
    """What this run starts is what it was set up with, whatever is written over its files since; copies of other runs go."""
    (tmp_path / "bench-old").mkdir()
    one = await hass.async_add_executor_job(copied, tmp_path)
    assert (one / "child.py").read_bytes() == (host_module.SOURCE / "child.py").read_bytes()
    assert [p.name for p in tmp_path.iterdir()] == [one.name] and await hass.async_add_executor_job(copied, tmp_path) == one


async def test_a_kind_that_cant_be_set_up(hass: HomeAssistant, tmp_path) -> None:
    """A version of Home Assistant whose lights don't come up here: said, what is done to one isn't known from then on, and all else is played."""
    await a_home(hass)

    async def turn_on(_: Any) -> None:
        """The home has it."""

    hass.services.async_register("light", "turn_on", turn_on)
    one = await hass.async_add_executor_job(copied, tmp_path)
    file = one / "home.py"
    was = file.read_text(encoding="utf-8")
    at = "            if await async_setup_component(self.hass, domain, config):\n"
    assert was.count(at) == 1
    file.write_text(was.replace(at, '            if domain == "light":\n                raise RuntimeError("not today")\n' + at), encoding="utf-8")
    host = Host(hass, one)
    cfg = {**LAMP, "actions": [*LAMP["actions"], {"event": "after"}]}
    (out,) = await host.play("h", {"s": a_set({"automation.lamp": cfg}, {"binary_sensor.door": {"state": "off"}})}, [{"set": "s", "steps": OPEN}])
    await host.close()
    assert out["without"] == {"light": "RuntimeError: not today"} and {"light.ceiling", "light.lamp"} <= out["dim"].keys() and "light.other" not in out["dim"]
    assert [e["key"] for e in out["log"] if e["kind"] == "event"] == ["event:after"] and not out["broken"]


PARTS = {
    "mqtt": ("mqtt.py", "async def set_up(stage: Any) -> None:\n", "sensor.probe", [{"do": "mqtt", "topic": "probe", "payload": "7"}]),
    "group": ("feeds.py", "async def _groups(stage: Any) -> None:\n", "group.doors", [{"do": "set", "id": "binary_sensor.door", "state": "on"}]),
    "zone": ("feeds.py", "async def zones(stage: Any) -> None:\n", "zone.home", [{"do": "set", "id": "person.ann", "state": "home"}]),
    "sun": ("feeds.py", "async def _sun(stage: Any) -> None:\n", "sun.sun", [{"do": "advance", "ms": 60000}]),
    "scene": ("feeds.py", "async def _scenes(stage: Any) -> None:\n", "light.lamp", [{"do": "call", "svc": "scene.turn_on", "ids": ["scene.dusk"], "data": {}}]),
    "conversation": ("feeds.py", "async def _assist(stage: Any) -> None:\n", None, [{"do": "say", "text": "good night"}]),
}


@pytest.mark.parametrize("part", PARTS)
async def test_a_part_that_cant_be_set_up(hass: HomeAssistant, tmp_path, part: str) -> None:
    """The same of any part of the home that Home Assistant makes otherwise some day (2027.1's MQTT did): the scenario is played, that part is said to be
    missing, and what would have followed is as the home has it until what it goes by moves."""
    file, at, follows, steps = PARTS[part]
    for e, (st, attrs) in {
        "sensor.probe": ("5", {}), "binary_sensor.door": ("off", {}), "group.doors": ("off", {"entity_id": ["binary_sensor.door"]}), "person.ann": ("not_home", {}), "zone.home": ("0", {"latitude": 1, "longitude": 1, "radius": 100, "persons": []}),
        "sun.sun": ("above_horizon", {"elevation": 5}), "scene.dusk": ("unknown", {}), "light.lamp": ("off", {}),
    }.items():
        hass.states.async_set(e, st, attrs)
    if part == "scene":
        hass.services.async_register("scene", "turn_on", lambda _: None)
    one = await hass.async_add_executor_job(copied, tmp_path)
    was = (one / file).read_text(encoding="utf-8")
    assert was.count(at) == 1
    (one / file).write_text(was.replace(at, at + '    raise AttributeError("not today")\n'), encoding="utf-8")
    host = Host(hass, one)
    asks = {"triggers": [{"trigger": "conversation", "command": "good night"}, {"trigger": "mqtt", "topic": "probe"}, {"trigger": "state", "entity_id": ["sun.sun", "person.ann", "scene.dusk"]}], "actions": [{"event": "after"}]}
    what = a_set({"automation.all": asks}, derived={"sensor.probe": {"rule": {"kind": "mqtt", "domain": "sensor", "config": {"state_topic": "probe"}}, "reads": []}}, scenes={"scene.dusk": {"entities": {"light.lamp": "on"}}})
    still, moved = await host.play("h", {"s": what}, [{"set": "s", "steps": []}, {"set": "s", "steps": steps}])
    await host.close()
    assert "error" not in still and "error" not in moved, (still, moved)
    assert still["without"] == {part: "AttributeError: not today"} and not still["changed"] and not still["dim"], still
    assert (follows in moved["dim"]) == (follows is not None), moved["dim"]


HELPERS = {
    "template": [
        {"sensor": [
            {"name": "Warmest room", "state": "{{ [states('sensor.a') | float(0), states('sensor.b') | float(0)] | max }}", "unit_of_measurement": "°C", "device_class": "temperature", "state_class": "measurement",
             "attributes": {"which": "{{ 'a' if states('sensor.a') | float(0) > states('sensor.b') | float(0) else 'b' }}"}, "availability": "{{ has_value('sensor.a') }}"},
            {"name": "By a variable", "variables": {"x": "{{ states('sensor.a') | float(0) }}"}, "state": "{{ x * 2 }}"},
        ]},
        {"binary_sensor": [{"name": "Warm", "state": "{{ states('sensor.a') | float(0) > 20 }}", "delay_off": {"seconds": 30}, "device_class": "heat"}, {"name": "Late", "state": "{{ states('sensor.b') | float(0) > 20 }}", "delay_on": "00:01:00"}]},
        {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}], "sensor": [{"name": "Openings", "state": "{{ this.state | int(0) + 1 }}", "attributes": {"by": "{{ trigger.entity_id }}"}}]},
        {"triggers": [{"trigger": "event", "event_type": "rang"}], "conditions": [{"condition": "state", "entity_id": "binary_sensor.door", "state": "off"}], "actions": [{"variables": {"loud": "{{ trigger.event.data.n * 2 }}"}}], "sensor": [{"name": "Loudness", "state": "{{ loud }}"}]},
    ],
    "sensor": [{"platform": "min_max", "name": "Mean", "type": "mean", "round_digits": 1, "entity_ids": ["sensor.a", "sensor.b"]}],
    "binary_sensor": [{"platform": "threshold", "name": "Hot", "entity_id": "sensor.a", "upper": 25, "hysteresis": 1}, {"platform": "group", "name": "Any door", "entities": ["binary_sensor.door", "binary_sensor.gate"]}],
}
DID = [
    ("sensor.a", "21.5"), ("binary_sensor.door", "on"), ("sensor.b", "24"), ("sensor.a", "unavailable"), 45, ("sensor.a", "25.5"), ("sensor.a", "26.2"), {"n": 3}, ("binary_sensor.door", "off"), {"n": 4}, 20, ("sensor.a", "24.5"), ("sensor.b", "unknown"),
    ("binary_sensor.gate", "on"), ("sensor.a", "19"), 10, ("binary_sensor.door", "on"), 90, ("binary_sensor.gate", "off"), ("binary_sensor.door", "off"),
]


async def test_a_helper_follows_as_it_does_at_home(hass: HomeAssistant, host: Host, freezer) -> None:
    """(0.39.0b16) Templates with all they are set up with (what starts them, their delays, their variables), and the helpers that go by others, made in
    the sandbox of what is handed over: after each thing done they are as they are at home."""
    freezer.move_to("2026-02-02T02:40:00+00:00")
    hass.config.units = US_CUSTOMARY_SYSTEM
    ids = ["sensor.warmest_room", "sensor.by_a_variable", "binary_sensor.warm", "binary_sensor.late", "sensor.openings", "sensor.loudness", "sensor.mean", "binary_sensor.hot", "binary_sensor.any_door"]
    for e, s in {"sensor.a": "18", "sensor.b": "19", "binary_sensor.door": "off", "binary_sensor.gate": "off"}.items():
        hass.states.async_set(e, s)
    for domain in ("sensor", "binary_sensor", "template"):
        assert await async_setup_component(hass, domain, {domain: HELPERS[domain]})
    await hass.async_block_till_done()
    src = await async_sources(hass, ids)
    assert all(src[i].get("rule") for i in ids), src
    steps = [{"do": "advance", "ms": d * 1000} if isinstance(d, int) else {"do": "event", "type": "rang", "data": d} if isinstance(d, dict) else {"do": "set", "id": d[0], "state": d[1]} for d in DID]
    derived = {i: {"rule": src[i]["rule"], "reads": src[i]["entities"]} for i in ids}
    said = await host.play("h", {"s": {"items": [], "now": NOW, "states": {}, "derived": derived, "full": False, "brief": False}}, [{"set": "s", "steps": steps[:n]} for n in range(1, len(steps) + 1)])
    began = {i: hass.states.get(i) for i in ids}
    for n, (did, out) in enumerate(zip(DID, said, strict=True)):
        if isinstance(did, int):
            for _ in range(did):
                freezer.tick(1)
                async_fire_time_changed(hass)
                await hass.async_block_till_done()
        elif isinstance(did, dict):
            hass.bus.async_fire("rang", did)
        else:
            hass.states.async_set(*did)
        await hass.async_block_till_done()
        assert "error" not in out and not out["lost"] and not out["without"], out
        for i in ids:
            now, here = hass.states.get(i), out["changed"].get(i)
            got = (here["state"], here["attributes"]) if here else (began[i].state, dict(began[i].attributes))
            assert got == (now.state, dict(now.attributes)), (n, did, i)


# ... and the rest of what Home Assistant works out from others: groups of every kind, what goes by the clock, a switch shown as something else, a
# thermostat made of a switch and a sensor, template things that do something, people and zones
OTHERS = {
    "template": [
        {"switch": [{"name": "Heater", "turn_on": [], "turn_off": []}, {"name": "Fan", "turn_on": [], "turn_off": []}, {"name": "Bolt", "turn_on": [], "turn_off": []}, {"name": "Damp", "turn_on": [], "turn_off": []}, {"name": "Vent", "turn_on": [], "turn_off": []}, {"name": "Dryer", "turn_on": [], "turn_off": []}]},
        {"switch": [{"name": "Both", "state": "{{ is_state('switch.fan', 'on') and is_state('switch.bolt', 'on') }}", "turn_on": [{"action": "switch.turn_on", "target": {"entity_id": ["switch.fan", "switch.bolt"]}}], "turn_off": [{"action": "switch.turn_off", "target": {"entity_id": "switch.fan"}}, {"action": "switch.turn_off", "target": {"entity_id": "switch.bolt"}}]}]},
        {"cover": [{"name": n, "open_cover": [], "close_cover": [], "position": "{{ states('sensor.%s') | int(0) }}" % n.lower()} for n in ("Left", "Right")]},
        {"select": [{"name": "Mode", "options": "{{ ['day', 'night'] }}", "optimistic": True, "select_option": []}]},
    ],
    "cover": [{"platform": "group", "name": "Blinds", "entities": ["cover.left", "cover.right"]}],
    "switch": [{"platform": "group", "name": "Some", "entities": ["switch.fan", "switch.bolt"]}],
    "sensor": [{"platform": "group", "name": "Total", "type": "sum", "entities": ["sensor.left", "sensor.right"], "unit_of_measurement": "%"},
               {"platform": "mold_indicator", "name": "Mold", "indoor_temp_sensor": "sensor.den", "indoor_humidity_sensor": "sensor.damp", "outdoor_temp_sensor": "sensor.out", "calibration_factor": 2}],
    "climate": [{"platform": "generic_thermostat", "name": "Attic", "heater": "switch.vent", "target_sensor": "sensor.den", "ac_mode": True, "initial_hvac_mode": "cool", "target_temp": 21, "min_temp": 16, "max_temp": 30, "cold_tolerance": 0.3,
                 "hot_tolerance": 0.7, "min_cycle_duration": "00:01:00", "eco_temp": 25, "precision": 0.5, "target_temp_step": 0.5}],
    "humidifier": [{"platform": "generic_hygrostat", "name": "Loft", "humidifier": "switch.dryer", "target_sensor": "sensor.damp", "device_class": "dehumidifier", "target_humidity": 50, "min_humidity": 30, "max_humidity": 70, "dry_tolerance": 1, "wet_tolerance": 4, "initial_state": True, "away_humidity": 65}],
    "binary_sensor": [{"platform": "tod", "name": "Late", "after": "20:00", "before": "23:30", "before_offset": "-00:30:00"}, {"platform": "tod", "name": "Dark", "after": "sunset", "before": "sunrise", "after_offset": "00:15:00"}],
    "schedule": {"heating": {"name": "Heating", "monday": [{"from": "19:00", "to": "20:30", "data": {"warm": 21}}, {"from": "20:30", "to": "22:00", "data": {"warm": 18}}], "tuesday": [{"from": "06:00", "to": "24:00"}]}},
    "person": [{"id": "1", "name": "Ann", "device_trackers": ["device_tracker.phone", "device_tracker.router"]}],
    "zone": [{"name": "Work", "latitude": 41, "longitude": 5, "radius": 100}],
}
ENTRIES = [
    ("switch_as_x", "Fan shown", {"entity_id": "switch.fan", "target_domain": "fan", "invert": False}, "fan.fan_shown"),
    ("switch_as_x", "Bolt shown", {"entity_id": "switch.bolt", "target_domain": "lock", "invert": True}, "lock.bolt_shown"),
    ("generic_thermostat", "Den", {"name": "Den", "heater": "switch.heater", "target_sensor": "sensor.den", "ac_mode": False, "cold_tolerance": 0.5, "hot_tolerance": 0.5, "away_temp": 15}, "climate.den"),
    ("generic_hygrostat", "Cellar", {"name": "Cellar", "humidifier": "switch.damp", "target_sensor": "sensor.damp", "device_class": "humidifier", "dry_tolerance": 2, "wet_tolerance": 2}, "humidifier.cellar"),
    ("template", "Porch", {"template_type": "light", "name": "Porch", "state": "{{ is_state('switch.fan', 'on') }}", "turn_on": [{"action": "switch.turn_on", "target": {"entity_id": "switch.fan"}}], "turn_off": [{"action": "switch.turn_off", "target": {"entity_id": "switch.fan"}}]}, "light.porch"),
    ("group", "Openers", {"group_type": "lock", "name": "Openers", "entities": ["lock.bolt_shown"], "hide_members": False}, "lock.openers"),
]
HOME, AWAY = ({"tracking_type": "connection", "source_type": "router", "in_zones": z} for z in (["zone.home"], []))
MORE = [
    ("switch.turn_on", {"entity_id": "switch.both"}), ("switch.turn_off", {"entity_id": "switch.both"}), 6, ("fan.turn_on", {"entity_id": "fan.fan_shown"}), ("lock.unlock", {"entity_id": "lock.openers"}), ("lock.lock", {"entity_id": "lock.bolt_shown"}),
    ("light.turn_off", {"entity_id": "light.porch"}), ("sensor.left", "40"), ("sensor.right", "100"), ("switch.toggle", {"entity_id": "switch.some"}),
    ("climate.set_hvac_mode", {"entity_id": "climate.den", "hvac_mode": "heat"}), ("climate.set_temperature", {"entity_id": "climate.den", "temperature": 21}), ("sensor.den", "19"), ("sensor.den", "22"), ("climate.set_preset_mode", {"entity_id": "climate.den", "preset_mode": "away"}),
    ("sensor.den", "14"), ("humidifier.turn_on", {"entity_id": "humidifier.cellar"}), ("humidifier.set_humidity", {"entity_id": "humidifier.cellar", "humidity": 50}), ("sensor.damp", "40"), ("sensor.damp", "60"),
    ("select.select_option", {"entity_id": "select.mode", "option": "night"}), ("select.select_next", {"entity_id": "select.mode"}), 90, ("sensor.den", "24"), ("climate.set_preset_mode", {"entity_id": "climate.attic", "preset_mode": "eco"}), 90, ("sensor.out", "2"),
    ("climate.set_hvac_mode", {"entity_id": "climate.attic", "hvac_mode": "off"}), ("sensor.den", "27.4"), ("sensor.damp", "52"), ("sensor.damp", "71"), ("humidifier.set_mode", {"entity_id": "humidifier.loft", "mode": "away"}), ("sensor.damp", "48"), ("device_tracker.router", "home", HOME), ("device_tracker.router", "not_home", AWAY), 3600, 5400, 3600, 7200,
]


def as_sent(st: State) -> tuple[str, Any]:
    return st.state, json.loads(json.dumps(dict(st.attributes), cls=JSONEncoder))


async def made_of_others(hass: HomeAssistant) -> list[str]:
    for e, s in {"sensor.left": "0", "sensor.right": "0", "sensor.den": "20", "sensor.out": "8", "sensor.damp": "55", "device_tracker.router": "not_home", "device_tracker.phone": "unknown"}.items():
        hass.states.async_set(e, s, {"sensor.den": {"unit_of_measurement": "°C"}, "sensor.out": {"unit_of_measurement": "°C"}}.get(e, {"unit_of_measurement": "%"} if e.startswith("sensor") else {}))
    assert await async_setup_component(hass, "homeassistant", {})
    for domain in ("zone", "person", "schedule", "cover", "switch", "sensor", "binary_sensor", "climate", "humidifier", "template"):  # (a kind is set up once: with its groups)
        assert await async_setup_component(hass, domain, {domain: OTHERS[domain]})
    await hass.async_block_till_done()
    ids = ["switch.heater", "switch.fan", "switch.bolt", "switch.damp", "switch.vent", "switch.dryer", "climate.attic", "humidifier.loft", "sensor.mold", "switch.both", "cover.left", "cover.right", "select.mode", "cover.blinds", "switch.some", "sensor.total", "binary_sensor.late", "binary_sensor.dark", "schedule.heating", "person.ann"]
    for domain, title, options, eid in ENTRIES:
        entry = MockConfigEntry(domain=domain, title=title, options=options, version=1)
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        got = [e.entity_id for e in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)]
        assert got == [eid], got
        ids.append(eid)
    return ids


@pytest.mark.parametrize("expected_lingering_timers", [True])
async def test_everything_that_follows_does(hass: HomeAssistant, host: Host, freezer) -> None:
    """(0.39.0b16) No helper stands still in the sandbox while what it goes by moves, or the clock: each is Home Assistant's own there."""
    freezer.move_to("2026-02-02T17:40:00+00:00")
    await hass.config.async_update(latitude=52, longitude=5, time_zone="Europe/Amsterdam")
    ids = await made_of_others(hass)
    src = await async_sources(hass, ids)
    assert all(src[i].get("rule") for i in ids), src
    steps = [
        {"do": "advance", "ms": d * 1000} if isinstance(d, int) else {"do": "call", "svc": d[0], "ids": [d[1]["entity_id"]], "data": {k: v for k, v in d[1].items() if k != "entity_id"}} if isinstance(d[1], dict)
        else {"do": "set", "id": d[0], "state": d[1], "attrs": d[2] if len(d) > 2 else {}} for d in MORE
    ]
    derived = {i: {"rule": src[i]["rule"], "reads": src[i]["entities"]} for i in ids}
    now = int(dt_util.utcnow().timestamp() * 1000)
    said = await host.play("h", {"s": {"items": [], "now": now, "states": {}, "derived": derived, "full": False, "brief": False}}, [{"set": "s", "steps": steps[:n]} for n in range(1, len(steps) + 1)])
    ids += ["zone.home", "zone.work"]
    began = {i: hass.states.get(i) for i in ids}
    wrong = []
    for n, (did, out) in enumerate(zip(MORE, said, strict=True)):
        if isinstance(did, int):
            for _ in range(did // 30 if did > 60 else did):
                freezer.tick(30 if did > 60 else 1)
                async_fire_time_changed(hass)
                await hass.async_block_till_done()
        elif isinstance(did[1], dict):
            await hass.services.async_call(*did[0].split("."), did[1], blocking=True)
        else:
            hass.states.async_set(did[0], did[1], did[2] if len(did) > 2 else hass.states.get(did[0]).attributes)
        await hass.async_block_till_done()
        assert "error" not in out and not out["lost"] and not out["without"], out
        for i in ids:
            there, here = hass.states.get(i), out["changed"].get(i)
            got = (here["state"], here["attributes"]) if here else as_sent(began[i])
            if got != as_sent(there):
                wrong.append((n, did, i, got, as_sent(there)))
    assert not wrong, "\n".join(map(str, wrong[:12]))


class Odd:
    """An integration's own, which nothing can write down."""


async def test_an_attribute_is_what_it_is_at_home(hass: HomeAssistant, host: Host) -> None:
    """(0.39.0b16) A time that is one at home (when an automation last ran) is one to a template in the sandbox, whoever sent it; and one thing that can't
    be written down isn't known there, and takes nothing else with it."""
    at = dt_util.utc_from_timestamp(NOW / 1000 - 90)
    attrs = {"last": at, "day": at.date(), "o_clock": at.time(), "took": timedelta(seconds=90), "of": {"a"}, "at": (1, 2), "plain": "x"}
    hass.states.async_set("sensor.typed", "1", attrs)
    asks = "{{ [(now() - state_attr(e, 'last')).total_seconds(), state_attr(e, 'day').year, state_attr(e, 'o_clock').hour, state_attr(e, 'took').total_seconds(), state_attr(e, 'of') | list, state_attr(e, 'at')[1], state_attr(e, 'plain')] }}"
    here = {"e": "sensor.typed"}
    shown = {"sensor.typed": {"state": "1", "attributes": {"last": at.isoformat()}}}  # (as the page has it)
    said = await host.play("h", {"s": a_set({}), "t": a_set({}, shown)}, [{"set": "s", "steps": [], "render": [{"t": asks, "v": here}]}, {"set": "t", "steps": [], "render": [{"t": "{{ (now() - state_attr(e, 'last')).total_seconds() }}", "v": here}]}])
    assert said[0]["rendered"] == [{"r": [90, 2026, at.hour, 90, ["a"], 2, "x"]}]
    assert said[1]["rendered"] == [{"r": 90}]

    hass.states.async_set("sensor.odd", "5", {"it": Odd(), "deep": [{"x": Odd()}], "fine": 3})
    host.homes.clear()
    reads = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door"}], "actions": [{"action": "counter.increment", "target": {"entity_id": "{{ 'counter.a' if state_attr('sensor.odd', '%s') else 'counter.b' }}"}}]}
    one = {w: json.loads(json.dumps(reads).replace("%s", w)) for w in ("fine", "it", "deep")}
    out = await host.play("h", {w: a_set({"automation.a": cfg}) for w, cfg in one.items()}, [{"set": w, "steps": OPEN} for w in one])
    assert [("error" in o, list(o["leaned"])) for o in out] == [(False, []), (False, ["sensor.odd"]), (False, ["sensor.odd"])], out


async def test_what_hangs_on_the_past_isnt_known(hass: HomeAssistant, host: Host) -> None:
    """(0.39.0b16) A helper whose value comes of what has been can't be made anew: it is as the home has it until what it goes by changes, or the clock
    has moved for one that goes by that, and isn't known from then on."""
    for e, s in {"sensor.power": "100", "sensor.other": "1", "switch.pump": "off"}.items():
        hass.states.async_set(e, s, {"unit_of_measurement": "W"} if e.startswith("sensor") else {})
    assert await async_setup_component(hass, "homeassistant", {})
    past = [
        ("derivative", {"name": "Rise", "source": "sensor.power", "round": 1, "time_window": {"seconds": 0}, "unit_time": "h"}, "sensor.rise"),
        ("integration", {"name": "Used", "source": "sensor.power", "round": 1, "method": "trapezoidal", "unit_time": "h"}, "sensor.used"),
        ("random", {"name": "Dice", "entity_type": "sensor", "minimum": 0, "maximum": 9}, "sensor.dice"),
        ("utility_meter", {"name": "Month", "source": "sensor.power", "cycle": "hourly", "offset": 0, "tariffs": [], "net_consumption": False, "delta_values": False, "periodically_resetting": True, "always_available": False}, "sensor.month"),
    ]
    for domain, options, eid in past:
        entry = MockConfigEntry(domain=domain, title=options["name"], options=options, version=1)
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        assert hass.states.get(eid) is not None, (eid, hass.states.async_entity_ids())
    ids = [x[2] for x in past]
    src = await async_sources(hass, ids)
    rules = {i: src[i]["rule"] for i in ids}
    assert {i: (r["kind"], r["by"], r["entities"], r.get("clock")) for i, r in rules.items()} == {
        "sensor.rise": ("follows", "derivative", ["sensor.power"], None), "sensor.used": ("follows", "integration", ["sensor.power"], None),
        "sensor.dice": ("follows", "random", [], True), "sensor.month": ("follows", "utility_meter", ["sensor.power"], "next_reset"),
    }
    shown = {"sensor.month": {"state": "3", "attributes": {"next_reset": dt_util.utc_from_timestamp(NOW / 1000 + 600).isoformat()}}}
    what = a_set({}, shown, derived={i: {"rule": r, "reads": src[i]["entities"]} for i, r in rules.items()})
    later = [
        [{"do": "set", "id": "sensor.other", "state": "2"}], [{"do": "set", "id": "sensor.power", "state": "200"}], [{"do": "advance", "ms": 60000}], [{"do": "advance", "ms": 660000}],
        [{"do": "set", "id": "sensor.power", "state": "200"}, {"do": "set", "id": "sensor.used", "state": "7"}],
    ]
    out = await host.play("h", {"s": what}, [{"set": "s", "steps": x} for x in later])
    assert [sorted(e for e, (what, _) in o["dim"].items() if "" in what) for o in out] == [[], ["sensor.month", "sensor.rise", "sensor.used"], ["sensor.dice"], ["sensor.dice", "sensor.month"], ["sensor.month", "sensor.rise"]]


async def test_one_that_cant_be_made_isnt_known(hass: HomeAssistant, host: Host) -> None:
    """(0.39.0b16) A helper Home Assistant doesn't make here after all (its settings are another version's) is as the home has it, until what it goes by
    changes. It isn't gone, and nothing else goes with it."""
    for e, s in {"switch.pump": "off", "light.pump": "off", "sensor.warm": "5", "sensor.t": "5", "switch.heater": "off", "climate.den": "heat", "sensor.den": "20"}.items():
        hass.states.async_set(e, s)
    odd = {"kind": "entry", "domain": "switch_as_x", "id": "x", "title": "Pump", "version": [9, 9], "options": {"entity_id": "switch.pump", "target_domain": "light"}, "entities": ["switch.pump"], "keeps": False}
    wrong = {"kind": "templated", "with": {"nothing": "of it"}, "keeps": False}
    den = {"kind": "entry", "domain": "generic_thermostat", "id": "y", "title": "Den", "version": [9, 9], "options": {"heater": "switch.heater", "target_sensor": "sensor.den"}, "entities": ["sensor.den", "switch.heater"], "keeps": True}
    derived = {"light.pump": {"rule": odd, "reads": ["switch.pump"]}, "climate.den": {"rule": den, "reads": den["entities"]}, "switch.none": {"rule": wrong, "reads": []}, "sensor.warm": {"rule": {"kind": "template", "state": "{{ states('sensor.t') }}"}, "reads": ["sensor.t"]}}
    say = lambda e, to: {"do": "set", "id": e, "state": to}  # noqa: E731
    still, moved, warm = await host.play("h", {"s": a_set({}, derived=derived)}, [
        {"set": "s", "steps": [], "render": [{"t": "{{ states('light.pump') }}"}]}, {"set": "s", "steps": [say("switch.pump", "on"), say("sensor.t", "6")]}, {"set": "s", "steps": [say("sensor.den", "19")]},
    ])
    assert (still["rendered"], sorted(still["dim"])) == ([{"r": "off"}], [])
    assert (sorted(moved["dim"]), moved["changed"]["sensor.warm"]["state"]) == (["light.pump"], "6")
    assert sorted(warm["dim"]) == ["climate.den", "switch.heater"]  # (the heater is that thermostat's to turn, and each goes by the other)


async def test_what_follows_is_set_by_what_it_follows(hass: HomeAssistant, host: Host) -> None:
    """(0.39.0b16) The person says a group is on: its members are, as at home nothing else makes it so. The same for a switch shown as something else and a
    thermostat made of a switch and a sensor; a schedule that is turned has another turn to come, which its triggers go by."""
    for e, s in {"light.a": "off", "light.b": "off", "light.both": "off", "switch.pump": "off", "fan.pump": "off", "switch.heater": "off", "sensor.den": "18", "climate.den": "off", "schedule.week": "off", "counter.c": "0"}.items():
        hass.states.async_set(e, s, {"supported_color_modes": ["brightness"]} if e.startswith("light") else {"next_event": dt_util.utcnow()} if e.startswith("schedule") else {})
    entry = lambda domain, title, options: {"kind": "entry", "domain": domain, "id": title, "title": title, "version": [1, 1], "options": options, "entities": [v for v in options.values() if isinstance(v, str) and "." in v], "keeps": domain != "switch_as_x"}  # noqa: E731
    rules = {
        "light.both": {"kind": "group", "entities": ["light.a", "light.b"], "all": False}, "fan.pump": entry("switch_as_x", "Pump", {"entity_id": "switch.pump", "target_domain": "fan", "invert": False}),
        "climate.den": entry("generic_thermostat", "Den", {"name": "Den", "heater": "switch.heater", "target_sensor": "sensor.den", "ac_mode": False, "cold_tolerance": 0.3, "hot_tolerance": 0.3}),
        "schedule.week": {"kind": "schedule", "week": {"friday": [{"from": "10:00:00", "to": "11:00:00", "data": {"warm": 21}}]}},
    }
    starts = {"triggers": [{"trigger": "schedule.block_started", "target": {"entity_id": "schedule.week"}}], "actions": [{"action": "counter.increment", "target": {"entity_id": "counter.c"}}]}
    what = a_set({"automation.a": starts}, derived={i: {"rule": r, "reads": r.get("entities") or []} for i, r in rules.items()})
    say = lambda e, s, **attrs: {"do": "set", "id": e, "state": s, "attrs": attrs}  # noqa: E731
    plays = [
        [say("light.both", "on", brightness=90, color_mode="brightness")], [say("light.both", "on"), {"do": "call", "svc": "light.turn_off", "ids": ["light.both"]}], [say("fan.pump", "on")], [say("climate.den", "heat", temperature=21)],
        [say("schedule.week", "on")], [{**say("light.both", "on"), "whole": True}],
    ]
    out = await host.play("h", {"s": what}, [{"set": "s", "steps": x} for x in plays])
    assert all("error" not in o and not o["lost"] for o in out), out
    is_ = [{e: st["state"] for e, st in o["changed"].items()} for o in out]
    assert is_[0] == {"light.a": "on", "light.b": "on", "light.both": "on"} and {out[0]["changed"][e]["attributes"]["brightness"] for e in is_[0]} == {90}
    assert is_[1] == {"light.a": "off", "light.b": "off", "light.both": "off"}
    assert is_[2] == {"fan.pump": "on", "switch.pump": "on"}
    assert is_[3] == {"climate.den": "heat", "switch.heater": "on"} and out[3]["changed"]["climate.den"]["attributes"]["temperature"] == 21
    assert is_[4]["counter.c"] == "1" and out[4]["dim"]["schedule.week"][0] == ["next_event", "warm"] and not out[4]["leaned"]
    assert is_[5] == {"light.both": "on"}  # (what was recorded is taken as it was: each of them has a row)
    # one that a check says nothing of begins as a new one does
    (new,) = await host.play("h", {"n": {**what, "states": {"climate.den": {"state": "unknown", "attributes": {}}}}}, [{"set": "n", "steps": plays[3]}])
    assert {e: st["state"] for e, st in new["changed"].items()} == is_[3] and not new["dim"], new
    # ... and one Home Assistant stumbles over, and goes on without, is said to be missing
    damp = {"rule": entry("generic_hygrostat", "Damp", {"name": "Damp", "device_class": "humidifier", "humidifier": "switch.heater", "target_sensor": "sensor.den", "dry_tolerance": 3, "wet_tolerance": 0}), "reads": ["switch.heater", "sensor.den"]}
    wet = lambda v: {**what, "derived": {**what["derived"], "humidifier.damp": damp}, "states": {"humidifier.damp": {"state": "on", "attributes": {"humidity": v}}}}
    fine, fell = await host.play("h", {"f": wet(40), "w": wet("wet")}, [{"set": k, "steps": [say("sensor.den", "30")]} for k in "fw"])
    assert not fine["lost"] and not fine["stumbled"], fine
    # (it begins with its switch as it was, whatever it would tell it as Home Assistant starts, and tells it once it hears of its sensor)
    assert [(x["from"], x["to"]) for x in fine["log"] if x["key"] == "switch.heater"] == [("off", "on")], fine
    assert "ValueError" in fell["lost"].get("humidifier.damp", "") and fell["stumbled"], fell
    assert not new["lost"] and not new["stumbled"], new


async def test_a_run_ended_as_it_gives_up_by_itself_is_no_fault(hass: HomeAssistant, host: Host) -> None:
    """It is started again in the very moment its wait runs out: nobody waits any more for the part of it that gives up then, and Python says so in the log, at home too."""
    waits = {"wait_for_trigger": [{"trigger": "state", "entity_id": "binary_sensor.a", "to": "on"}], "timeout": 30, "continue_on_timeout": False}
    at = dt_util.as_local(dt_util.utc_from_timestamp(NOW / 1000 + 30)).strftime("%H:%M:%S")
    one = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}, {"trigger": "time", "at": at}], "actions": [{"repeat": {"count": 3, "sequence": [waits]}}], "mode": "restart"}
    (out,) = await host.play("h", {"s": a_set({"automation.b": one}, {"binary_sensor.door": {"state": "off"}, "binary_sensor.a": {"state": "off"}})}, [{"set": "s", "steps": [*OPEN, {"do": "advance", "ms": 40000}]}])
    assert len(lines(out, "trigger")) == 2 and not out["stumbled"], out["stumbled"]


@pytest.mark.parametrize(("recorded", "sure"), [(True, True), (False, False)])
async def test_what_the_recorder_wrote_down_was_a_change(hass: HomeAssistant, host: Host, recorded: bool, sure: bool) -> None:
    """Of a door of which an attribute isn't known, that it is shut may have been said before. But the recorder only has a row where something was another."""
    lately = {"condition": "template", "value_template": "{{ (now() - states.binary_sensor.door.last_updated).total_seconds() < 90 }}"}
    one = {"triggers": [{"trigger": "state", "entity_id": "sensor.t"}], "actions": [{"if": [lately], "then": [{"action": "notify.mark", "data": {"message": "lately"}}]}]}
    before = dt_util.utc_from_timestamp(NOW / 1000 - 600).isoformat()
    states = {"binary_sensor.door": {"state": "off", "attributes": {}, "more": True, "unkept": [], "last_changed": before, "last_updated": before, "whose": 0}, "sensor.t": {"state": "20"}}
    again = {"do": "set", "id": "binary_sensor.door", "state": "off", "attrs": {"n": 1}, "whole": True, **({"recorded": True} if recorded else {})}
    (out,) = await host.play("h", {"s": a_set({"automation.a": one}, states)}, [{"set": "s", "steps": [again, {"do": "advance", "ms": 5000}, {"do": "set", "id": "sensor.t", "state": "21"}]}])
    assert "notify.mark" in [e.get("svc") for e in out["log"]] and (out["since"] is None) is sure, (out["since"], out["log"])


async def test_a_look_on_the_way_changes_nothing(hass: HomeAssistant, host: Host) -> None:
    """(0.39.2) What a scenario came to at each step, asked for at once: how far its log was, the time and the state, and the run is the same as without."""
    one = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}], "actions": [{"delay": 30}, {"action": "light.turn_on", "target": {"entity_id": "light.x"}}]}
    sets, steps = {"s": a_set({"automation.a": one}, {"binary_sensor.door": {"state": "off"}, "light.x": {"state": "off"}})}, [*OPEN, {"do": "advance", "ms": 40000}]
    look = {"do": "look", "id": "light.x"}
    bare, seen = await host.play("h", sets, [{"set": "s", "steps": steps}, {"set": "s", "steps": [look, *(x for st in steps for x in (st, look)), {"do": "look", "id": None}]}])
    assert seen["log"] == bare["log"] and (seen["now"], seen["changed"]) == (bare["now"], bare["changed"]) and bare["looks"] == []
    at = seen["looks"]
    assert [x["now"] - NOW for x in at] == [0, 0, 40000, 40000] and [(x["state"] or {}).get("state") for x in at] == [None, None, "on", None], at
    assert at[0]["n"] < at[1]["n"] < at[2]["n"] == at[3]["n"] == len(seen["log"]), at


async def test_a_section_of_a_form_is_kept_as_home_assistant_keeps_it(hass: HomeAssistant) -> None:
    """(0.39.3) Home Assistant 2027.1 (a template helper's version 3) keeps the options in a section of the form beside the rest; before, under the
    section's name. An edit is put together as the home keeps its own, so that none of what it changes or empties stays behind."""
    fields = ["state", "additional_options", "additional_options.availability"]
    base, inner = {"name": "Late", "template_type": "sensor", "state": "{{ 1 }}"}, {"availability": "{{ has_value('sensor.a') }}"}
    for version, kept in ((2, {"additional_options": inner}), (3, inner)):
        entry = MockConfigEntry(domain="template", title="Late", options={**base, **kept}, version=version)
        entry.add_to_hass(hass)
        eid = er.async_get(hass).async_get_or_create("sensor", "template", f"late{version}", config_entry=entry).entity_id

        def edited(values: dict[str, Any], eid: str = eid) -> dict[str, Any]:
            return rule_with(hass, eid, {"state": "{{ 2 }}", **values}, fields)["edited"]["rule"]["options"]

        new = {"availability": "{{ has_value('sensor.b') }}"}
        assert edited({"additional_options": new}) == {**base, "state": "{{ 2 }}", **(new if version == 3 else {"additional_options": new})}, version
        assert edited({}) == {**base, "state": "{{ 2 }}"}, version


async def test_a_helper_as_it_would_be_saved(hass: HomeAssistant, host: Host) -> None:
    """(0.39.2) A helper's settings that aren't saved yet: the sandbox has Home Assistant make the helper of them, beside the one that is saved, and each
    begins as its own settings make it. What the form doesn't ask stays, and nothing of the home's is changed."""
    for e, s in {"sensor.a": "18", "sensor.b": "30", "light.x": "on", "light.y": "off"}.items():
        hass.states.async_set(e, s)
    made = {
        "sensor.late": ("template", {"name": "Late", "template_type": "sensor", "state": "{{ states('sensor.a') | int + 1 }}", "additional_options": {"availability": "{{ has_value('sensor.a') }}"}}),
        "light.both": ("group", {"name": "Both", "group_type": "light", "entities": ["light.x"], "all": False, "hide_members": False}),
        "sensor.top": ("min_max", {"name": "Top", "type": "max", "round_digits": 0, "entity_ids": ["sensor.a"]}),
        "binary_sensor.hot": ("threshold", {"name": "Hot", "entity_id": "sensor.a", "upper": 25.0, "lower": None, "hysteresis": 0.0}),
        "sensor.rise": ("derivative", {"name": "Rise", "source": "sensor.a", "round": 1, "time_window": {"seconds": 0}, "unit_time": "h"}),
    }
    entries = {}
    for eid, (domain, options) in made.items():
        entries[eid] = MockConfigEntry(domain=domain, title=options["name"], options=options, version=1)
        entries[eid].add_to_hass(hass)
        assert await hass.config_entries.async_setup(entries[eid].entry_id)
        await hass.async_block_till_done()
        assert hass.states.get(eid) is not None, (eid, hass.states.async_entity_ids())
    edits = {
        "sensor.late": ({"state": "{{ states('sensor.b') | int + 60 }}"}, ["state", "additional_options", "additional_options.availability"]),
        "light.both": ({"entities": ["light.x", "light.y"], "all": True, "hide_members": False}, ["entities", "all", "hide_members"]),
        "sensor.top": ({"type": "max", "round_digits": 0, "entity_ids": ["sensor.a", "sensor.b"]}, ["entity_ids", "type", "round_digits"]),
        "binary_sensor.hot": ({"entity_id": "sensor.a", "upper": 15.0, "hysteresis": 0.0}, ["entity_id", "upper", "lower", "hysteresis"]),
    }
    was = {eid: dict(e.options) for eid, e in entries.items()}
    got = {eid: rule_with(hass, eid, *e) for eid, e in edits.items()}
    assert got["sensor.late"]["saved"]["entities"] == ["sensor.a"] and got["sensor.late"]["edited"]["entities"] == ["sensor.b"]
    assert not {"additional_options", "availability"} & set(got["sensor.late"]["edited"]["rule"]["options"]) and got["sensor.late"]["edited"]["rule"]["options"]["template_type"] == "sensor"
    assert rule_with(hass, "sensor.rise", {}, []) is None and rule_with(hass, "sensor.a", {}, []) is None  # (one whose value comes of what has been; no helper)
    is_ = {}
    for side in ("saved", "edited"):
        what = a_set({}, derived={eid: {"rule": g[side]["rule"], "reads": g[side]["entities"]} for eid, g in got.items()}, anew=sorted(got))
        (out,) = await host.play(side, {side: what}, [{"set": side, "steps": [], "render": [{"t": f"{{{{ states('{eid}') }}}}", "v": {}} for eid in edits]}])
        assert "error" not in out and not out["lost"] and not out["without"], out
        is_[side] = [str(r.get("r")) for r in out["rendered"]]
    assert is_ == {"saved": [hass.states.get(eid).state for eid in edits], "edited": ["90", "off", "30.0", "on"]}
    assert was == {eid: dict(e.options) for eid, e in entries.items()} and hass.states.get("sensor.late").state == "19"


async def test_a_recorded_day_told_in_short(hass: HomeAssistant, host: Host) -> None:
    """(0.39.3) Each recorded change told as what of it is another than in the one before it comes to the same as all of it told."""
    auto = {"triggers": [{"trigger": "state", "entity_id": "climate.hall"}], "actions": [{"action": "notify.x", "data": {"message": "{{ trigger.to_state.state }} {{ state_attr('climate.hall', 'fan_mode') }} {{ state_attr('climate.hall', 'current_temperature') }} {{ state_attr('climate.hall', 'hvac_action') }}"}}]}
    start = {"climate.hall": {"state": "heat", "attributes": {"fan_mode": "auto", "current_temperature": 20, "hvac_action": "idle"}, "recorded": True}}
    had = {"do": "set", "id": "climate.hall", "whole": True, "recorded": True, "whose": 0}
    full = [{**had, "state": "heat", "attrs": {"fan_mode": "on", "current_temperature": 20, "hvac_action": "idle"}}, {**had, "state": "heat", "attrs": {"fan_mode": "on", "current_temperature": 21}}, {**had, "state": "off", "attrs": {"fan_mode": "on", "current_temperature": 21}}]
    short = [full[0], {**had, "state": "heat", "attrs": {"current_temperature": 21}, "like": 1, "less": ["hvac_action"]}, {**had, "state": "off", "attrs": {}, "like": 1}]
    (a, b) = await host.play("h", {"s": a_set({"automation.tell": auto}, start)}, [{"set": "s", "steps": full}, {"set": "s", "steps": short}])
    said = [e["data"]["message"] for e in a["log"] if e["kind"] == "call"]
    assert said == ["heat on 20 idle", "heat on 21 None", "off on 21 None"] and a["log"] == b["log"]
