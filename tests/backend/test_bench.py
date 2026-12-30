"""The sandbox's processes (0.39.0b16, bench/host.py): started when asked, handed the home, and what they say an answer rests on."""

from __future__ import annotations

import asyncio
import os
import sys
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component
from homeassistant.util.unit_system import US_CUSTOMARY_SYSTEM
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.functions_board import DATA_KEY
from custom_components.functions_board.bench import host as host_module
from custom_components.functions_board.bench.host import Host, copied
from custom_components.functions_board.sources import async_sources

NOW = 1_770_000_000_000
LAMP = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}], "actions": [{"action": "light.turn_on", "target": {"area_id": "hall"}}]}


@pytest.fixture
async def host(hass: HomeAssistant):
    one = Host(hass)
    yield one
    procs = [w.proc for w in one.workers if w.proc]
    one.close()
    for p in procs:
        await p.wait()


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


async def test_it_is_sealed(hass: HomeAssistant, host: Host) -> None:
    """It is given none of Home Assistant's environment (its keys are there), and has no way out."""
    seen: dict[str, Any] = {}
    real = asyncio.create_subprocess_exec

    async def start(*args: Any, **kw: Any) -> Any:
        seen.update(kw["env"])
        return await real(*args, **kw)

    with patch.dict(os.environ, {"SUPERVISOR_TOKEN": "secret"}), patch.object(asyncio, "create_subprocess_exec", start):
        await host.play("h", {"s": a_set({})}, [{"set": "s", "steps": []}])
    assert "PYTHONPATH" in seen and "secret" not in seen.values() and "SUPERVISOR_TOKEN" not in seen
    # (the process's own way of closing every socket, tried by itself)
    code = "import re, sys\nexec(re.search(r'def _seal.*?(?=\\ndef )', open(sys.argv[1]).read(), re.S)[0])\n_seal()\nimport socket\ntry:\n    socket.create_connection(('127.0.0.1', 9))\nexcept OSError as e:\n    print(e)"
    proc = await real(sys.executable, "-c", code, str(host.source / "child.py"), stdout=asyncio.subprocess.PIPE)
    assert b"the bench has no network" in (await proc.communicate())[0]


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
    procs = [w.proc for w in hass.data[DATA_KEY].bench.workers]
    assert await hass.config_entries.async_unload(entry.entry_id)
    for p in procs:
        assert await p.wait() is not None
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
    proc = host.workers[0].proc
    host.close()
    await proc.wait()
    assert out["without"] == {"light": "RuntimeError: not today"} and {"light.ceiling", "light.lamp"} <= out["dim"].keys() and "light.other" not in out["dim"]
    assert [e["key"] for e in out["log"] if e["kind"] == "event"] == ["event:after"] and not out["broken"]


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
