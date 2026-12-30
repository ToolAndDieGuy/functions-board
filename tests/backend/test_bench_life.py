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
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry

from custom_components.functions_board import DATA_KEY
from custom_components.functions_board.bench import host as host_module
from custom_components.functions_board.bench.host import Host, copied

from inside import inside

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
    under_way = asyncio.create_task(host.play("h", {}, [{"set": "long", "steps": [{"do": "event", "type": "go"}]}, {"set": "s", "steps": []}, {"set": "s", "steps": []}]))
    await asyncio.sleep(0.3)
    assert len(started.pids) == 1 and not under_way.done()
    await host.close()
    assert not any(there(p) for p in started.pids) and host.workers == []
    assert await under_way == [CLOSED] * 3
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

    with patch.object(host_module._Worker, "_line", ends):
        assert await host.play("h", {"s": a_set({})}, [{"set": "s", "steps": []}]) == [CLOSED]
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
