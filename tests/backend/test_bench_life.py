"""The sandbox's processes from their start to their end (0.39.0b16, bench/host.py and child.py): who may start one and until when, what one keeps, and what it
can reach."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.sun import get_astral_event_next
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.functions_board import DATA_KEY
from custom_components.functions_board.bench import host as host_module
from custom_components.functions_board.bench.host import Host, copied

from inside import inside
from test_bench import a_set as a_set_of, host  # noqa: F401

NOW = 1_770_000_000_000
CLOSED = {"error": "the sandbox was closed"}
# one that takes its process many seconds
LONG = {"triggers": [{"trigger": "event", "event_type": "go"}], "conditions": ["{% for a in range(99999) %}{% for b in range(99999) %}{% endfor %}{% endfor %}"], "actions": []}


def a_set(items: dict[str, Any]) -> dict[str, Any]:
    return {"items": [{"id": k, "cfg": v} for k, v in items.items()], "now": NOW, "states": {}, "full": False, "brief": False}


def there(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


class Started:
    """Every process that was started, whoever knows of it."""

    def __init__(self) -> None:
        self.real, self.pids, self.args = asyncio.create_subprocess_exec, [], []
        self.wait: asyncio.Event | None = None  # (one comes up only once this is set)
        self.asked = asyncio.Event()

    async def __call__(self, *args: Any, **kw: Any) -> Any:
        self.asked.set()
        self.args.append((args, kw))
        proc = await self.real(*args, **kw)
        self.pids.append(proc.pid)
        if self.wait is not None:
            await self.wait.wait()
        return proc


@pytest.fixture
def started():
    with patch.object(asyncio, "create_subprocess_exec", (one := Started())):
        yield one


async def test_closed_while_it_is_asked(hass: HomeAssistant, started: Started) -> None:
    """The one under way, those that wait for their turn, and whoever asks after: each is told, and nothing is started for any of them. When close() is done
    no process is left."""
    host = Host(hass)
    sets = {"long": a_set({"automation.x": LONG}), "s": a_set({})}
    await host.play("h", sets, [{"set": "s", "steps": []}])
    host.most = 1
    # (what led up to it is asked first: that is there already for the others)
    under_way = [asyncio.create_task(host.play("h", {}, [{"set": "long", "steps": [{"do": "event", "type": "go"}]}]))]
    await asyncio.sleep(0.5)
    under_way.append(asyncio.create_task(host.play("h", {}, [{"set": "s", "steps": []}, {"set": "s", "steps": []}])))
    await asyncio.sleep(0.3)
    assert len(started.pids) == 1 and not any(t.done() for t in under_way) and host.workers[0].waiting == 3
    await host.close()
    assert not any(there(p) for p in started.pids) and host.workers == []
    assert [x for t in under_way for x in await t] == [CLOSED] * 3
    assert await host.play("h", sets, [{"set": "s", "steps": []}]) == [CLOSED]
    assert len(started.pids) == 1 and host.counts()["processes"] == 0


async def test_closed_while_one_is_started(hass: HomeAssistant, started: Started) -> None:
    """Nobody has it yet: it is ended as it comes."""
    host, started.wait = Host(hass), asyncio.Event()
    under_way = asyncio.create_task(host.play("h", {"s": a_set({})}, [{"set": "s", "steps": []}]))
    await started.asked.wait()
    await host.close()
    started.wait.set()
    assert await under_way == [CLOSED]
    assert len(started.pids) == 1 and not there(started.pids[0])


async def test_one_that_ended_isnt_started_again_once_closed(hass: HomeAssistant, started: Started) -> None:
    """One that ended by itself is asked once more in a new one: not once it is closed."""
    host = Host(hass)
    real = host_module._Worker._line

    async def ends(self: Any, limit: float) -> Any:
        if limit == host_module.READY:
            return await real(self, limit)
        await self.gone()
        host.closed = self.closed = True
        raise host_module.Ended("its process ended (-9)")

    # (what led up to it is asked first, and one that ends then isn't asked again: that is there already)
    await host.play("h", {"s": a_set({})}, [{"set": "s", "steps": []}])
    with patch.object(host_module._Worker, "_line", ends):
        assert await host.play("h", {}, [{"set": "s", "steps": []}]) == [CLOSED]
    await host.close()
    assert len(started.pids) == 1 and not there(started.pids[0])


async def test_the_integration_is_unloaded_and_loaded_again(hass: HomeAssistant, started: Started) -> None:
    """Turned off while a scenario is played: its processes are gone by when that is done, and the next start has its own."""
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain="functions_board")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    host = hass.data[DATA_KEY].bench
    under_way = asyncio.create_task(host.play("h", {"s": a_set({"automation.x": LONG})}, [{"set": "s", "steps": [{"do": "event", "type": "go"}]}]))
    async with asyncio.timeout(20):
        while not (started.pids and host.workers[0].has):
            await asyncio.sleep(0.05)
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert hass.data[DATA_KEY].bench is None and not any(there(p) for p in started.pids)
    assert await under_way == [CLOSED]
    assert await hass.config_entries.async_setup(entry.entry_id)
    (out,) = await hass.data[DATA_KEY].bench.play("h", {"s": a_set({})}, [{"set": "s", "steps": []}])
    assert "error" not in out and len(started.pids) == 2 and there(started.pids[1])
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert not there(started.pids[1])


async def test_it_is_given_what_it_needs_and_no_more(hass: HomeAssistant, tmp_path: Path, started: Started) -> None:
    """None of Home Assistant's own environment, where its keys are; and it leaves nothing behind on the disk, its own compiled files included."""
    for name in ("home", "tmp", "bench"):
        (tmp_path / name).mkdir()
    source = await hass.async_add_executor_job(copied, tmp_path / "bench")
    files = lambda: sorted((str(p), p.stat().st_mtime_ns) for p in tmp_path.rglob("*"))  # noqa: E731
    were = files()
    with patch.dict(os.environ, {"SUPERVISOR_TOKEN": "secret", "HOME": str(tmp_path / "home"), "TMPDIR": str(tmp_path / "tmp")}):
        host = Host(hass, source)
        lamp = {"triggers": [{"trigger": "event", "event_type": "go"}, {"trigger": "mqtt", "topic": "a"}, {"trigger": "conversation", "command": "hi"}, {"trigger": "webhook", "webhook_id": "x"}], "actions": [{"event": "after"}]}
        plays = [{"set": "s", "steps": [{"do": "event", "type": "go"}, {"do": "advance", "ms": 86_400_000}]}] * 3
        got = await host.play("h", {"s": a_set({"automation.lamp": lamp})}, plays)
        await host.close()
    assert [[e["key"] for e in out["log"] if e["kind"] == "event"] for out in got] == [["event:go", "event:after"]] * 3, got
    assert files() == were
    (args, kw), env = started.args[0], started.args[0][1]["env"]
    assert "-B" in args and kw["stderr"] == asyncio.subprocess.DEVNULL
    assert "secret" not in env.values() and env.keys() <= {*host_module.ENV, "PYTHONPATH", "PYTHONHASHSEED"}
    assert not {k for k in host_module.ENV if any(w in k for w in ("TOKEN", "KEY", "PASS", "SECRET", "HASS", "SUPERVISOR"))}


TRIES = {
    "a file written": "open('there', 'w')",
    "a file added to": "open('there', 'a')",
    "a file opened to write by its flags": "os.open('there', os.O_CREAT | os.O_WRONLY)",
    "a passing file": "tempfile.NamedTemporaryFile()",
    "a file taken away": "os.remove('there')",
    "a file named otherwise": "os.rename('there', 'here')",
    "a folder made": "os.mkdir('there')",
    "a program": "subprocess.run(['true'])",
    "a program by the shell": "os.system('true')",
    "this process as another program": "os.execv('/bin/true', ['true'])",
    "a signal to another process": "os.kill(os.getppid(), 0)",
    "a socket": "socket.socket()",
    "a connection": "socket.create_connection(('127.0.0.1', 9))",
    "a name looked up": "socket.getaddrinfo('localhost', 80)",
    "a connection to a socket of this machine's": "socket.socket(socket.AF_UNIX).connect('/run/there')",
    "a page read": "urllib.request.urlopen('http://127.0.0.1:9/')",
}


def test_it_reaches_nothing() -> None:
    """Python refuses it, whoever asks: before Home Assistant is there, and in a copy of the process too."""
    code = f"tries = {TRIES!r}" + """
import os, socket, subprocess, tempfile, urllib.request
def what_of(do):
    try:
        eval(do)
        return "done"
    except Exception as err:
        return "refused" if "reaches nothing outside itself" in str(err) else repr(err)
if AGAIN:
    child._seal()
tell({k: what_of(v) for k, v in tries.items()})
r, w = os.pipe()
if os.fork() == 0:
    os.write(w, json.dumps({k: what_of(v) for k, v in tries.items()}).encode()); os._exit(0)
os.close(w); tell(json.loads(open(r).read()))
tell(what_of("open(here + '/child.py').read()"))
"""
    here, copy, read = inside(code.replace("AGAIN", "True"), ready=False)
    assert here == copy == dict.fromkeys(TRIES, "refused") and read == "done"


def test_it_keeps_nothing_of_the_ones_that_ended() -> None:
    """Functions tried one after another, some gone on with: of all the homes set up in the process only those that still stand are there. (It froze all there
    was at each new one, and what was frozen then stayed for good; and Home Assistant itself keeps the last states its templates read, with their home: an
    outside review of the rebuilt sandbox.)"""
    made, kept, held = inside("""
import gc, weakref
stages, homes, first, core = [], [], home.Stage.__init__, home.Stage._core
def init(self, *a, **k):
    first(self, *a, **k); stages.append(weakref.ref(self))
async def its(self):
    await core(self); homes.append(weakref.ref(self.hass))
home.Stage.__init__, home.Stage._core = init, its
states = {e: {"state": s, "attributes": a} for e, s, a in [("binary_sensor.d", "off", {}), ("light.a", "off", {}), ("sensor.t", "3", {}), ("automation.a", "on", {}), ("timer.t", "idle", {"duration": "0:01:00"})]}
cfg = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.d", "to": "on"}, {"trigger": "template", "value_template": "{{ states('sensor.t') | float > 5 and states.sensor | list | count > 0 }}"}],
       "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.a"}}, {"wait_template": "{{ is_state('light.a', 'off') }}", "timeout": 60}, {"delay": 600}, {"action": "timer.start", "target": {"entity_id": "timer.t"}}]}
b = child.Bench()
b.home({"key": "h", "spec": {"config": {"time_zone": "UTC"}, "states": states, "reg": {}, "services": {}}})
for i in range(30):
    b.set({"key": f"s{i}", "home": "h", "play": {"items": [{"id": "automation.a", "cfg": cfg}], "now": 1770000000000 + i, "states": {}}})
    for sid in ({"sid": f"x{i}"}, {}, {}) if i % 3 else ({}, {}):
        b.play({"op": "play", "set": f"s{i}", "steps": [{"do": "set", "id": "binary_sensor.d", "state": "on"}], **sid})
    b.settle()
stand = {id(s.stage) for s in [*b.ready.values(), *b.live.values()]}
gc.collect()
tell(len(stages)); tell([i for i, r in enumerate(stages) if (s := r()) is not None and id(s) not in stand]); tell([sum(r() is not None for r in homes), len(stand)])
""")
    # (one: Python has the last thing it was handed at hand)
    assert made >= 60 and len(kept) <= 1, (made, kept)
    assert held[0] <= held[1] + 1, held


def test_configs_told_again_are_there_for_as_long_as_the_others() -> None:
    """0.39.0b16: what a set of configs is known by goes with it. It was kept beside it, and let go of in another order: one told a second time was played with half of
    it gone, sixty sets later."""
    got = inside("""
b = child.Bench()
b.home({"key": "h", "spec": {"config": {"time_zone": "UTC"}, "states": {"light.a": {"state": "off", "attributes": {}}}, "reg": {}, "services": {}}})
def told(key):
    b.set({"key": key, "home": "h", "play": {"items": [], "now": 1770000000000, "states": {}}})
def played(key):
    try:
        return b.play({"op": "play", "set": key, "steps": []}).get("gone", "played")
    except Exception as err:
        return repr(err)
for i in range(child.SETS):
    told(f"s{i}")
told("s0"); told("more")
tell([played("s0"), played("s0"), played("s1"), played("more")])
""")[0]
    assert got == ["played", "played", True, "played"]


def test_an_entity_home_assistant_refuses_is_missing_and_said_and_the_others_are_there() -> None:
    """0.39.0b16: refused as it is added, an entity isn't there, and Home Assistant goes on without it. Here one was enough for none of MQTT to be there (2027.1's
    beta refused a device tracker over a repair it wanted to link to a setup), and of a refusal nothing was kept."""
    out = inside("""
from homeassistant.components.mqtt.entity import MqttEntity
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import issue_registry as ir
own = MqttEntity.async_added_to_hass
async def added(self):
    ir.async_create_issue(self.hass, "mqtt", "old", config_entry_id="bench", is_fixable=False, severity=ir.IssueSeverity.WARNING, translation_key="old")
    if self.entity_id == "sensor.bad":
        raise HomeAssistantError("not this one")
    await own(self)
MqttEntity.async_added_to_hass = added
ids = ["sensor.bad", "sensor.good"]
b = child.Bench()
b.home({"key": "h", "spec": {"config": {"time_zone": "UTC"}, "states": {e: {"state": "1", "attributes": {}} for e in ids}, "reg": {}, "services": {}}})
b.set({"key": "s", "home": "h", "play": {"items": [], "now": 1770000000000, "states": {}, "derived": {e: {"rule": {"kind": "mqtt", "config": {"name": e, "state_topic": "t/" + e}, "topics": ["t/" + e]}, "reads": []} for e in ids}}})
out = b.play({"op": "play", "set": "s", "steps": [{"do": "mqtt", "topic": "t/" + e, "payload": "7"} for e in ids]})
tell([out["without"], out["lost"], {k: v["state"] for k, v in out["changed"].items()}])
""")[0]
    assert out == [{}, {"sensor.bad": "HomeAssistantError: not this one"}, {"sensor.good": "7"}]


def test_nothing_is_asked_over_and_over_that_has_nothing_to_say() -> None:
    """0.39.0b16: Home Assistant asks an entity how it is every 15 seconds unless the entity says not to, and the sun doesn't, though it tells every change itself. A day with the
    sun in it was 5,760 times nothing: four fifths of what such a scenario took. Over that day it does what it did."""
    polled, sun, helpers = inside("""
from homeassistant.helpers import entity_platform as ep
kinds = {"zone.work": ("0", {"latitude": 52.1, "longitude": 5.1, "radius": 100}), "person.a": ("home", {}), "timer.t": ("idle", {"duration": "0:01:00"}), "counter.c": ("1", {}), "input_boolean.b": ("off", {}), "input_number.n": ("1", {"min": 0, "max": 9}),
         "input_datetime.d": ("07:00:00", {"has_time": True, "has_date": False}), "scene.s": ("unknown", {}), "group.g": ("off", {"entity_id": ["input_boolean.b"]}), "binary_sensor.d": ("off", {}), "light.a": ("off", {}), "sun.sun": ("above_horizon", {}), "automation.a": ("on", {})}
cfg = {"triggers": [{"trigger": "sun", "event": "sunset"}, {"trigger": "state", "entity_id": [k for k in kinds if not k.startswith("automation")]}], "actions": [{"action": "light.toggle", "target": {"entity_id": "light.a"}}]}
b = child.Bench()
b.home({"key": "h", "spec": {"config": {"time_zone": "UTC", "latitude": 52, "longitude": 5}, "states": {e: {"state": s, "attributes": a} for e, (s, a) in kinds.items()}, "reg": {}, "services": {}}})
b.set({"key": "s", "home": "h", "play": {"items": [{"id": "automation.a", "cfg": cfg}], "now": 1770120000000, "states": {}}})
out = b.play({"op": "play", "set": "s", "sid": "x", "steps": [{"do": "advance", "ms": 86_400_000}]})
hass = b.live["x"].stage.hass
there = [e for l in hass.data[ep.DATA_ENTITY_PLATFORM].values() for p in l for e in p.entities.values()]
tell([e.entity_id for e in there if e.should_poll and not hasattr(e, "async_update") and not hasattr(e, "update")])
tell([e["to"] for e in out["log"] if e["kind"] == "state" and e["key"] == "sun.sun" and e["to"] != e["from"]]); tell(sorted({e.entity_id.partition(".")[0] for e in there}))
""")
    assert polled == [] and sun == ["below_horizon", "above_horizon"] and {"sun", "zone", "group", "automation"} <= {*helpers}, (polled, sun, helpers)


async def test_the_sun_says_all_it_says_at_home(hass: HomeAssistant, host: Host, freezer) -> None:
    """(0.39.2) The recorder never has when the sun next rises or sets. It follows from the time and the place, so in the sandbox it is what Home Assistant's own
    sun says there and then, and known; only what a scenario says itself stands."""
    freezer.move_to("2026-02-02T17:40:00+00:00")
    await hass.config.async_update(latitude=52, longitude=5, time_zone="Europe/Amsterdam")
    now = int(dt_util.utcnow().timestamp() * 1000)
    asks = "{{ [" + ", ".join(f"state_attr('sun.sun', '{a}') | string" for a in ("next_rising", "next_setting", "next_dusk", "next_noon")) + "] }}"
    goes = {"triggers": [{"trigger": "state", "entity_id": "sun.sun"}], "actions": [{"event": "x"}]}
    bare = {"state": "below_horizon", "attributes": {}, "more": True}
    sets = {"s": {**a_set_of({"automation.a": goes}, {"sun.sun": bare}), "now": now}, "t": {**a_set_of({"automation.a": goes}, {"sun.sun": {**bare, "attributes": {"next_rising": "2026-02-03T01:02:03+00:00"}}}), "now": now}}
    out, own = await host.play("h", sets, [{"set": k, "steps": [], "render": [{"t": asks}]} for k in ("s", "t")])
    is_ = [get_astral_event_next(hass, e).isoformat() for e in ("sunrise", "sunset", "dusk", "noon")]
    assert out["rendered"] == [{"r": is_}] and "sun.sun" not in out["dim"], (out, is_)
    assert own["rendered"][0]["r"][0].startswith("2026-02-03") and own["rendered"][0]["r"][1:] == is_[1:], own


async def test_one_to_be_deleted_isnt_there(hass: HomeAssistant, host: Host) -> None:
    """(0.39.2) A scenario tried without a piece of the home: its entity isn't there, nor in the registry, nor its service."""
    reg = er.async_get(hass)
    reg.async_get_or_create("script", "script", "x", suggested_object_id="x")
    reg.async_get_or_create("input_boolean", "input_boolean", "flag", suggested_object_id="flag")
    hass.states.async_set("input_boolean.flag", "on")
    hass.states.async_set("script.x", "off")
    hass.states.async_set("light.a", "off")
    x = {"sequence": [{"action": "light.turn_on", "target": {"entity_id": "light.a"}}]}
    a = {"triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}], "actions": [{"action": "script.x"}]}
    asks = [{"t": "{{ states('input_boolean.flag') }} {{ 'input_boolean.flag' | has_value }}"}]
    sets = {"with": a_set_of({"automation.a": a}, scripts={"script.x": x}), "without": a_set_of({"automation.a": a}, scripts={"script.x": x}, gone=["script.x", "input_boolean.flag"])}
    had, out = await host.play("h", sets, [{"set": k, "steps": [{"do": "set", "id": "binary_sensor.door", "state": "on"}], "render": asks} for k in sets])
    ran = [[e["key"] for e in o["log"] if e["kind"] == "state" and e["key"] == "light.a"] for o in (had, out)]
    assert out["found"].get("input_boolean.flag") is None and out["found"].get("script.x") is None, out["found"]
    assert ran == [["light.a"], []] and (had["rendered"][0]["r"], out["rendered"][0]["r"]) == ("on True", "unknown False"), (had, out)
