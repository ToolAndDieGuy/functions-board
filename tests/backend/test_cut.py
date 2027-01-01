"""A stretch of a home's life cut in two at any moment (0.39.0b16, an outside review): what comes after the cut, tried in the sandbox from how things were
then, is what came of it at home; or the sandbox says that it can't tell from there on.

The home is Home Assistant itself, with its own recorder, on a clock the test moves. It is cut in the middle of whatever is going on: a wait that is counting,
a run in its delay, an automation switched off a moment ago. Nothing is told to the sandbox but what a board tells it (each state, and that it is the home's
own), so all that led up to the cut is what the integration finds out (bench/host.py, Lead; pastevents.py; bench/underway.py).

Five outside reviews found holes of this kind one at a time, each in a case nobody had thought of. These histories are made up by chance:
FB_CUTS: how many (12; the weekly run 200); FB_CUT_SEED: the first; FB_CUT_LOST: how many times things are left out of each (2). One that fails says its number."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import UTC, datetime
import json
import logging
import os
import random
from typing import Any

import pytest
from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers import event
from homeassistant.helpers.json import json_bytes
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import async_mock_service

from custom_components.functions_board.bench.host import Host
from custom_components.functions_board.sources import async_sources

N, SEED, LOST = (int(os.environ.get(k, d)) for k, d in (("FB_CUTS", "12"), ("FB_CUT_SEED", "0"), ("FB_CUT_LOST", "2")))
T0 = datetime(2026, 12, 8, 9, 0, 0, tzinfo=UTC)
# a wait here is a multiple of these seconds, and each thing that happens is off that by a part of a second of its own: in a home, no two things happen at
# the same moment, and what comes first of two that would isn't what is asked here
GRID, OFF = 5, 0.2
DOOR, DARK, TEMP, WAIT, GO, FLAG = "binary_sensor.door", "binary_sensor.dark", "sensor.temp", "sensor.wait", "input_boolean.go", "input_boolean.flag"
# ... and two that go by those, and wait by themselves
HELD, LEFT = "binary_sensor.held", "binary_sensor.left"
HELPERS = [
    {"name": "Held", "unique_id": "held", "state": "{{ is_state('binary_sensor.door', 'on') and states('sensor.temp') | float > 18 }}", "delay_on": {"seconds": 45}},
    {"name": "Left", "unique_id": "left", "state": "{{ is_state('binary_sensor.door', 'on') }}", "delay_off": {"seconds": 75}},
]
# a script they may call, or start
SCRIPT = {"mode": "restart", "sequence": [{"variables": {"told": "{{ keep | default('-') }}"}}, {"delay": {"seconds": 25}}, {"action": "notify.mark", "data": {"message": "script {{ told }} {{ states('sensor.temp') }}"}}]}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(request: pytest.FixtureRequest) -> None:
    """The recorder is made before Home Assistant is (its own rule), so before what the others here need."""
    if "recorder_mock" in request.fixturenames:
        request.getfixturevalue("recorder_mock")
    request.getfixturevalue("enable_custom_integrations")
    # (every line and every statement written down takes longer than what is tried)
    for name in ("sqlalchemy.engine", "homeassistant", "asyncio"):
        logging.getLogger(name).setLevel(logging.WARNING)


@pytest.fixture
async def host(hass: HomeAssistant):
    one = Host(hass)
    yield one
    await one.close()


@pytest.fixture
def expected_lingering_timers() -> bool:
    """(a helper that waits is waiting when the time is up)"""
    return True


def says(what: str) -> dict[str, Any]:
    return {"action": "notify.mark", "data": {"message": what}}


class Home:
    """A home whose clock the test moves, and what its automations did."""

    def __init__(self, hass: HomeAssistant, freezer: Any, patch: pytest.MonkeyPatch, person: str) -> None:
        self.hass, self.freezer, self.patch, self.person = hass, freezer, patch, person
        self.did: list[tuple[float, str]] = []
        self.acts: list[tuple[float, str]] = []  # what they had done to the rest of the home
        self.all = [hass]  # those on this clock

    async def begin(self, autos: list[dict[str, Any]], states: dict[str, Any]) -> None:
        hass = self.hass
        # (seconds since 1970 as a float: as near as that, it is time)
        self.hass.loop._clock_resolution = 1e-6  # noqa: SLF001
        # (what goes by the time does so a random part of a second later: not here, as in the sandbox (clock.py))
        self.patch.setattr(event, "RANDOM_MICROSECOND_MIN", 0)
        self.patch.setattr(event, "RANDOM_MICROSECOND_MAX", 0)
        async_mock_service(hass, "notify", "mark")

        async def slowly(_: Any) -> None:
            await asyncio.sleep(3)

        hass.services.async_register("speaker", "play", slowly)  # (a device that is three seconds about it)
        hass.bus.async_listen("call_service", self._called)
        assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"go": {}, "flag": {}}})
        for eid, (state, attrs) in states.items():
            if not eid.startswith("input_boolean."):
                hass.states.async_set(eid, state, attrs)
        assert await async_setup_component(hass, "template", {"template": {"binary_sensor": HELPERS}})
        assert await async_setup_component(hass, "script", {"script": {"cut": SCRIPT}})
        # (each helper is what it is by the time they listen, whatever this machine is busy with)
        await hass.async_block_till_done()
        assert await async_setup_component(hass, "automation", {"automation": [{"id": f"cut_{i}", "alias": f"Cut {i}", **a} for i, a in enumerate(autos)]})
        await hass.async_block_till_done()

    def _called(self, call: Any) -> None:
        if call.data["domain"] == "notify":
            self.did.append((round(self.now(), 1), call.data["service_data"]["message"]))
        elif call.context.user_id is None:
            self.acts.append((round(self.now(), 1), f"{call.data['domain']}.{call.data['service']}"))

    async def to(self, t: float) -> None:
        """All that is due by then, each at its own time."""
        loop = self.hass.loop
        while (due := min((h.when() for h in loop._scheduled if not h.cancelled()), default=None)) is not None and due <= self.at(t) + 0.05:  # noqa: SLF001
            await self.goes_to(due + 1e-6)
        await self.goes_to(self.at(t))

    def now(self) -> float:
        return self.freezer.time_to_freeze.replace(tzinfo=UTC).timestamp() - T0.timestamp()

    @staticmethod
    def at(t: float) -> float:
        return T0.timestamp() + t

    async def goes_to(self, when: float) -> None:
        if when > self.at(self.now()):
            self.freezer.move_to(datetime.fromtimestamp(when, UTC))
        await self.still()

    async def still(self) -> None:
        """Until all that this set off is done, or waits. (Home Assistant's own way for tests waits for a run in its delay too: for ever, with the clock standing)"""
        loop, idle = self.hass.loop, 0

        def busy() -> bool:
            # (what is done in a thread is a future that isn't a task: a run that waits is a task)
            return bool(loop._ready) or any(h.when() <= loop.time() for h in loop._scheduled if not h.cancelled()) or any(not isinstance(f, asyncio.Task) and not f.done() for hass in self.all for f in (*hass._tasks, *hass._background_tasks))  # noqa: SLF001

        while idle < 3:
            await asyncio.sleep(0)
            idle = 0 if busy() else idle + 1

    async def do(self, step: dict[str, Any]) -> None:
        """One thing that happens, as the sandbox would be told of it (play.py)."""
        hass, by = self.hass, Context(user_id=self.person) if step.get("whose") else Context()
        if step["do"] == "fire":  # (at home alone: before it is cut)
            hass.bus.async_fire(step["event"], step.get("data") or {}, context=by)
        elif step["do"] == "call":
            dom, svc = step["svc"].split(".")
            await hass.services.async_call(dom, svc, {"entity_id": step["ids"], **(step.get("data") or {})}, blocking=False, context=Context(user_id=self.person))
        else:
            hass.states.async_set(step["id"], step["state"], step["attrs"], context=by)
        await self.still()

    def states(self) -> dict[str, Any]:
        """As a board has them: nobody tells it when each was last heard of."""
        return {s.entity_id: {**{k: v for k, v in json.loads(json_bytes(s.as_dict())).items() if k != "last_reported"}, "live": True} for s in self.hass.states.async_all()}


def scenario(autos: list[dict[str, Any]], states: dict[str, Any], derived: dict[str, Any], now: float, steps: list[tuple[float, dict[str, Any]]], until: float) -> tuple[dict[str, Any], list[Any]]:
    """What is left of a history from a moment on, as a set for the bench and its steps."""
    out, at = [], now
    for t, step in steps:
        out += [{"do": "advance", "ms": round((t - at) * 1000)}] if t > at else []
        out.append({**step, **({"whole": True, "whose": step.get("whose") or 0} if step["do"] == "set" else {})})
        at = t
    what = {
        "items": [{"id": f"automation.cut_{i}", "cfg": {"id": f"cut_{i}", "alias": f"Cut {i}", **a}} for i, a in enumerate(autos)] + [{"id": "script.cut", "cfg": SCRIPT}],
        "now": round((T0.timestamp() + now) * 1000), "states": states, "derived": derived, "full": False, "brief": False,
    }
    return what, [*out, {"do": "advance", "ms": (until - at) * 1000 + 500}]


def lost(r: random.Random, states: dict[str, Any]) -> dict[str, Any]:
    """The same moment as somebody kept it who left things out, here and there."""
    out = {}
    for eid, s in sorted(states.items()):
        one = out[eid] = {"state": s["state"], "attributes": dict(sorted(s["attributes"].items()))}
        if r.random() < 0.3:
            out[eid] = s
            continue
        for part in ("last_changed", "last_updated"):
            if r.random() < 0.5:
                one[part] = s[part]
        if r.random() < 0.5:
            one["whose"] = (1 if s["context"]["user_id"] else 0) + (2 if s["context"]["parent_id"] else 0)
        for k in sorted(s["attributes"]):
            if r.random() < 0.3:
                del one["attributes"][k]
                one["more"] = True
    return out


def outcome(out: dict[str, Any], now: float) -> tuple[list[tuple[float, str]], float | None, str]:
    """What the sandbox says came of it: each call and when, from when on it can't be told, and why."""
    assert "error" not in out, out
    assert not out["stumbled"], out["stumbled"]
    start = (T0.timestamp() + now) * 1000
    did = [(round(now + (e["t"] - start) / 1000, 1), e["data"]["message"]) for e in out["log"] if e["kind"] == "call" and e["svc"] == "notify.mark"]
    since = [e["t"] for e in out["log"] if e.get("gap")] + ([out["since"][1]] if out["since"] else [])
    why = [e.get("gap") for e in out["log"] if e.get("gap")] + [f"{k}: {v}" for k, v in out["leaned"].items()]
    return did, now + (min(since) - start) / 1000 if since else None, ", ".join(why)


def held(real: list[tuple[float, str]], did: list[tuple[float, str]], doubt: float | None) -> bool:
    """Is it as it was at home, up to where the sandbox says it can't tell?"""

    def upto(x: list[tuple[float, str]]) -> list[tuple[float, str]]:
        return sorted(e for e in x if doubt is None or e[0] < doubt - 0.6)

    return upto(real) == upto(did)


# ---- what an automation here may be made of
def a_trigger(r: random.Random) -> dict[str, Any]:
    held_for = r.choice([{}, {"for": {"seconds": r.choice([30, 60, 90])}}, {"for": {"seconds": r.choice([60, 120])}}, {"for": {"seconds": "{{ states('sensor.wait') | int }}"}}])
    return r.choice([
        {"trigger": "state", "entity_id": DOOR, "to": "on", **held_for},
        {"trigger": "state", "entity_id": DOOR, "from": "on", "to": "off", **held_for},
        {"trigger": "state", "entity_id": [DOOR, DARK], "to": "on", **held_for},
        {"trigger": "state", "entity_id": TEMP, "attribute": "level", "to": "high", **held_for},
        {"trigger": "numeric_state", "entity_id": TEMP, "above": 20, **held_for},
        {"trigger": "numeric_state", "entity_id": TEMP, "above": 18, "below": 24, **held_for},
        {"trigger": "numeric_state", "entity_id": TEMP, "below": 0, "value_template": "{{ state.state | float - 20 }}", **held_for},
        {"trigger": "template", "value_template": "{{ is_state('binary_sensor.door', 'on') and states('sensor.temp') | float > 20 }}", **held_for},
        {"trigger": "template", "value_template": "{{ states('sensor.temp') | float > 20 }}", **held_for},
        {"trigger": "state", "entity_id": GO, "to": "on"},
        {"trigger": "state", "entity_id": [HELD, LEFT], "to": r.choice(["on", "off"]), **held_for},
        {"trigger": "state", "entity_id": TEMP, **r.choice([{}, held_for])},
    ])


def a_step(r: random.Random, deep: int = 0) -> dict[str, Any]:
    simple = [
        lambda: {"delay": {"seconds": r.choice([20, 45, 100])}},
        lambda: {"wait_template": "{{ is_state('binary_sensor.dark', 'on') }}", **r.choice([{}, {"timeout": {"seconds": 60}}])},
        lambda: {"wait_for_trigger": [{"trigger": "state", "entity_id": DOOR, "to": r.choice(["on", "off"]), **r.choice([{}, {"for": {"seconds": 30}}])}], "timeout": {"seconds": r.choice([60, 120])}},
        lambda: {"variables": {"seen": "{{ states('sensor.temp') }}"}},
        lambda: says("{{ seen | default('-') }} {{ states('sensor.temp') }} {{ (trigger.to_state.state if trigger.to_state is defined and trigger.to_state else '') }}"),
        lambda: {"action": r.choice(["input_boolean.turn_on", "input_boolean.turn_off"]), "target": {"entity_id": FLAG}},
        lambda: r.choice([{"action": "script.cut"}, {"action": "script.turn_on", "target": {"entity_id": "script.cut"}}, {"action": "script.cut", "data": {"keep": "{{ states('sensor.temp') }}"}}, {"action": "script.turn_on", "target": {"entity_id": "script.cut"}, "data": {"variables": {"keep": "{{ states('sensor.temp') }}"}}}]),
        lambda: {"wait_template": "{{ (now() - states.sensor.temp.last_reported).total_seconds() > 40 }}", "timeout": {"seconds": 100}},
    ]
    if deep < 1 and r.random() < 0.15:
        return r.choice([
            {"repeat": {"count": 2, "sequence": [a_step(r, 1), a_step(r, 1)]}},
            {"repeat": {"until": [{"condition": "state", "entity_id": DARK, "state": "on"}], "sequence": [{"delay": {"seconds": 35}}]}},
            {"parallel": [a_step(r, 1), a_step(r, 1)]},
        ])
    if deep < 1 and r.random() < 0.25:
        return {"if": [{"condition": "state", "entity_id": r.choice([DOOR, DARK, FLAG, HELD, LEFT]), "state": "on"}], "then": [a_step(r, 1), a_step(r, 1)], "else": [a_step(r, 1)]}
    return r.choice(simple)()


def an_automation(r: random.Random) -> dict[str, Any]:
    asks = r.choice([
        [], [], [{"condition": "state", "entity_id": DARK, "state": "off", **r.choice([{}, {"for": {"seconds": 60}}])}],
        [{"condition": "template", "value_template": "{{ trigger.to_state is not defined or not trigger.to_state or trigger.to_state.attributes.get('n', 0) % 2 == 0 }}"}],
        [{"condition": "template", "value_template": "{{ trigger.to_state is not defined or not trigger.to_state or trigger.to_state.context.user_id is none }}"}],
        [{"condition": "template", "value_template": "{{ states.binary_sensor.door.context.user_id is none }}"}],
        [{"condition": "template", "value_template": "{{ states.input_boolean.flag.context.parent_id is none }}"}],
        [{"condition": "template", "value_template": "{{ (now() - states.sensor.temp.last_reported).total_seconds() > 40 }}"}],
        [{"condition": "template", "value_template": "{{ (now() - states.binary_sensor.door.last_updated).total_seconds() < 90 }}"}],
        [{"condition": "template", "value_template": "{{ this.attributes.last_triggered is none or (now() - this.attributes.last_triggered).total_seconds() > 100 }}"}],
    ])
    return {"mode": r.choice(["single", "restart", "queued", "parallel"]), "triggers": [a_trigger(r) for _ in range(r.choice([1, 1, 2]))], "conditions": asks, "actions": [a_step(r) for _ in range(r.randint(1, 4))] + [says("done {{ seen | default('-') }}")]}


def a_history(r: random.Random, autos: int, until: int) -> list[tuple[float, dict[str, Any]]]:
    out, whole, n = [], 0, 0
    while (whole := whole + GRID * r.randint(1, 14)) < until:
        n += 1
        t = whole + OFF * (n % 24)
        who = {"whose": 1} if r.random() < 0.3 else {}
        kind = r.random()
        if kind < 0.4:
            out.append((t, {"do": "set", "id": r.choice([DOOR, DOOR, DARK]), "state": r.choice(["on", "off"]), "attrs": {"n": n if r.random() < 0.5 else 0}, **who}))
        elif kind < 0.75:
            out.append((t, {"do": "set", "id": TEMP, "state": str(r.choice([15, 19, 21, 22, 26])), "attrs": {"level": r.choice(["low", "high"]), "n": 0}, **who}))
        elif kind < 0.82:
            out.append((t, {"do": "set", "id": WAIT, "state": str(r.choice([30, 60, 120])), "attrs": {}, **who}))
        elif kind < 0.85:
            out.append((t, {"do": "call", "svc": "script.turn_on", "ids": ["script.cut"], **r.choice([{}, {"data": {"variables": {"keep": n}}}])}))
        elif kind < 0.92:
            out.append((t, {"do": "call", "svc": f"input_boolean.{r.choice(['turn_on', 'turn_off'])}", "ids": [r.choice([GO, GO, FLAG])]}))
        else:
            out.append((t, {"do": "call", "svc": f"automation.{r.choice(['turn_on', 'turn_on', 'turn_off'])}", "ids": [f"automation.cut_{r.randrange(autos)}"]}))
    return out


BEGIN = {DOOR: ("off", {"n": 0}), DARK: ("off", {"n": 0}), TEMP: ("19", {"level": "low", "n": 0}), WAIT: ("60", {})}


async def cut_up(hass: HomeAssistant, host: Host, home: Home, autos: list[dict[str, Any]], steps: list[tuple[float, dict[str, Any]]], cuts: list[float], until: float, ways: Callable[[float, dict[str, Any]], dict[str, dict[str, Any]]], begin: dict[str, Any] = BEGIN) -> list[tuple[float, str, list[Any], tuple[Any, ...]]]:
    """The history as it goes at home, and what the sandbox says comes of the rest of it from each of these moments on. ways: what it is told of the moment."""
    await home.begin(autos, begin)
    tried, left = {}, list(steps)
    for cut in [*cuts, until]:
        while left and left[0][0] < cut:
            t, step = left.pop(0)
            await home.to(t)
            await home.do(step)
        await home.to(cut)
        if cut == until:
            await hass.services.async_call("automation", "turn_off", {"entity_id": "all"}, blocking=True)
        else:
            here = round(home.now(), 3)
            what, todo = scenario(autos, home.states(), await async_sources(hass, [HELD, LEFT]), here, left, until)
            sets = {f"{cut}/{name}": one for name, one in ways(cut, what).items()}
            answers = await host.play("h", sets, [{"set": key, "steps": todo} for key in sets])
            # (one that isn't said to be the home's own is taken as it is told: a history that came in all the same would hide what the sandbox makes of having none)
            assert not host.past([key for key, one in sets.items() if not any(s.get("live") for s in one["states"].values())]), "something was looked up"
            tried[cut] = (len(home.did), {key.partition("/")[2]: outcome(a, here) for key, a in zip(sets, answers, strict=True)})
    return [(cut, name, home.did[before:], said) for cut, (before, all_) in tried.items() for name, said in all_.items()]


def blind(what: dict[str, Any]) -> dict[str, Any]:
    """The same with nothing looked up: what isn't known is said, and nothing made up for it."""
    return {**what, "states": {k: {x: y for x, y in s.items() if x != "live"} for k, s in what["states"].items()}}


# (time goes on by a little whenever anyone asks what it is, as anywhere)
@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("seed", range(SEED, SEED + N))
async def test_a_history_cut_anywhere_goes_on_as_it_did(recorder_mock, hass: HomeAssistant, host: Host, freezer, monkeypatch, hass_admin_user, seed: int) -> None:
    r = random.Random(seed)
    autos = [an_automation(r) for _ in range(r.choice([1, 2]))]
    until = 600
    steps = a_history(r, len(autos), until)
    # (anywhere between two moments; and right before something is done, so that it is the first thing the scenario does)
    cuts = sorted({*(GRID * r.randrange(1, until // GRID) - OFF / 2 for _ in range(4)), *random.Random(f"{seed}/cuts").sample([t for t, _ in steps if t > GRID], 2)})

    def ways(cut: float, what: dict[str, Any]) -> dict[str, dict[str, Any]]:
        return {
            "with all that was recorded": what,
            "with nothing looked up": blind(what),
            **{f"with some of it lost, {i}": {**what, "states": lost(random.Random(f"{seed}/{cut}/{i}"), what["states"])} for i in range(LOST)},
        }

    told = await cut_up(hass, host, Home(hass, freezer, monkeypatch, hass_admin_user.id), autos, steps, cuts, until, ways)
    wrong = [f"cut at {cut}, {name}: at home {real}, in the sandbox {did}, sure until {doubt} ({why})" for cut, name, real, (did, doubt, why) in told if not held(real, did, doubt)]
    assert not wrong, f"history {seed}:\n" + "\n".join(wrong) + "\n" + json.dumps({"autos": autos, "steps": steps}, indent=1)


def on_door(to: str = "on", **more: Any) -> dict[str, Any]:
    return {"trigger": "state", "entity_id": DOOR, "to": to, **more}


def door(state: str) -> dict[str, Any]:
    return {"do": "set", "id": DOOR, "state": state, "attrs": {"n": 1}}


def temp(level: str) -> dict[str, Any]:
    return {"do": "set", "id": TEMP, "state": "21", "attrs": {"level": level, "n": 0}}


IF_LEFT = {"if": [{"condition": "state", "entity_id": LEFT, "state": "on"}], "then": [says("on by then")], "else": [says("not yet")]}
IF_HELD = {"if": [{"condition": "state", "entity_id": HELD, "state": "on"}], "then": [says("on by then")], "else": [says("not yet")]}
IF_FLAG = {"if": [{"condition": "state", "entity_id": FLAG, "state": "on"}], "then": [says("on by then")], "else": [says("not yet")]}
SETS_FLAG = {"action": "input_boolean.turn_on", "target": {"entity_id": FLAG}}


def lately(when: str) -> dict[str, Any]:
    return {"if": [{"condition": "template", "value_template": f"{{{{ (now() - {when}).total_seconds() < 90 }}}}"}], "then": [says("lately")], "else": [says("long since")]}


def vaguely(eid: str, **more: Any) -> Any:
    """What a check has of an entity that somebody kept without all there was to it."""
    return lambda what: {**what, "states": {**what["states"], eid: {**{k: v for k, v in what["states"][eid].items() if k in ("state", "attributes", "last_changed", "last_updated")}, "whose": 0, **more}}}


ON_TEMP = {"mode": "single", "triggers": [{"trigger": "state", "entity_id": TEMP}]}
FLAG_ON = {"do": "call", "svc": "input_boolean.turn_on", "ids": [FLAG]}
# what random histories found, each as small as it gets: the automations, what happens, where it is cut, and what of it is known. sure: it can be told
FOUND: dict[str, dict[str, Any]] = {
    "a helper that waits hears of a door before the automation does": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [IF_LEFT]}],
        "steps": [(171.0, door("on"))], "cut": 100.2, "sure": True,
    },
    "of two that wait, the first is told first, however long the other may have been waiting": {
        "autos": [{"mode": "single", "triggers": [on_door(**{"for": 60})], "actions": [SETS_FLAG]}, {"mode": "single", "triggers": [on_door(**{"for": 60}), on_door(**{"for": 200})], "actions": [IF_FLAG]}],
        "steps": [(80.0, door("on"))], "cut": 100.2, "until": 200, "sure": True,
    },
    "a run that had to wait for its turn didn't begin when it was started": {
        "autos": [{"mode": "queued", "triggers": [on_door(), on_door("off")], "actions": [SETS_FLAG, {"delay": 30}, says("done")]}],
        "steps": [(50.0, door("on")), (72.0, door("off"))], "cut": 90.2, "ways": blind, "sure": False,
    },
    "a run that waits for something looks again when it is told of it, and goes by what isn't known then": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [{"wait_template": "{{ (now() - states.sensor.temp.last_reported).total_seconds() > 40 }}", "timeout": 100}, says("done")]}],
        "steps": [(20.0, temp("low")), (30.0, door("on")), (50.0, temp("high"))], "cut": 65.2, "sure": False,
        "ways": lambda what: {**what, "states": {**what["states"], TEMP: {k: v for k, v in what["states"][TEMP].items() if k in ("state", "attributes", "last_changed")}}},
    },
    "... also where it went by nothing of the kind until then, and by nothing after": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [{"wait_template": "{{ is_state('input_boolean.flag', 'on') and (now() - states.sensor.temp.last_reported).total_seconds() > 20 }}", "timeout": 100}, {"delay": 60}, says("done")]}],
        "steps": [(20.0, temp("low")), (30.0, door("on")), (50.0, FLAG_ON)], "cut": 65.2, "sure": False,
        "ways": lambda what: {**what, "states": {**what["states"], TEMP: {k: v for k, v in what["states"][TEMP].items() if k in ("state", "attributes", "last_changed")}, "automation.cut_0": {k: v for k, v in what["states"]["automation.cut_0"].items() if k != "live"}}},
    },
    "... but where Home Assistant's trace has it past that, at the step it is at here, that makes no difference any more": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [{"wait_template": "{{ is_state('input_boolean.flag', 'on') and (now() - states.sensor.temp.last_reported).total_seconds() > 20 }}", "timeout": 100}, {"delay": 60}, says("done")]}],
        "steps": [(20.0, temp("low")), (30.0, door("on")), (50.0, FLAG_ON)], "cut": 65.2, "sure": True,
        "ways": lambda what: {**what, "states": {**what["states"], TEMP: {k: v for k, v in what["states"][TEMP].items() if k in ("state", "attributes", "last_changed")}}},
    },
    "a script was handed something as it was started, which only its trace has": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [says("door")]}],
        "steps": [(50.0, {"do": "call", "svc": "script.turn_on", "ids": ["script.cut"], "data": {"variables": {"keep": "the rain"}}})], "cut": 60.2, "sure": True,
    },
    "a step that took a while at home is over when it was over there, and what was so by then is what was gone by": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [{"action": "speaker.play"}, {"if": [{"condition": "state", "entity_id": DARK, "state": "on"}], "then": [{"delay": 60}, says("dark")], "else": [says("light")]}]}],
        "steps": [(50.0, door("on")), (51.0, {"do": "set", "id": DARK, "state": "on", "attrs": {}})], "cut": 65.2, "sure": True,
    },
    "a door that a run waits for may have opened while nobody knows what it did": {
        "autos": [{"mode": "single", "triggers": ON_TEMP["triggers"], "actions": [{"wait_for_trigger": [on_door()], "timeout": 60}, {"delay": 60}, says("done")]}],
        "steps": [(50.0, temp("high")), (60.0, door("on")), (70.0, door("off"))], "cut": 100.2, "sure": False,
        "ways": blind,
    },
    "a switch that is on since a moment was off right before that, and may have been on before": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [{"if": [{"condition": "state", "entity_id": FLAG, "state": "on"}], "then": [{"delay": 100}], "else": [{"delay": 60}]}, says("done")]}],
        "steps": [(20.0, FLAG_ON), (50.0, door("on")), (60.0, {**FLAG_ON, "svc": "input_boolean.turn_off"}), (70.0, FLAG_ON)], "cut": 90.2, "sure": False,
        "ways": blind,
    },
    "of two that start one script at the same moment, whose comes first can't be told": {
        "autos": [
            {"mode": "single", "triggers": [{**on_door(), "for": 10}], "actions": [{"wait_template": "{{ is_state('binary_sensor.door', 'on') }}"}, {"action": "script.cut"}, says("one")]},
            {"mode": "single", "triggers": [{**on_door(), "for": 10}], "actions": [{"action": "script.cut"}, {"delay": 60}, says("other")]},
        ],
        "steps": [(50.0, door("on"))], "cut": 90.2, "sure": False,
        "ways": blind,
    },
    "a number worked out from another too, which was something else by then": {
        "autos": [{"mode": "single", "triggers": [{"trigger": "numeric_state", "entity_id": TEMP, "value_template": "{{ state.state | float - states('sensor.wait') | float }}", "above": 5, "for": 300}], "actions": [says("done")]}],
        "steps": [(60.0, {"do": "set", "id": WAIT, "state": "10", "attrs": {}}), (120.0, temp("low")), (200.0, {"do": "set", "id": WAIT, "state": "100", "attrs": {}})], "cut": 300.2, "until": 480, "sure": False, "ways": blind,
    },
    "of two that are due at one moment, the one set first comes first: a trigger that waits ends the run before that has waited": {
        "autos": [{"mode": "restart", "triggers": [{"trigger": "template", "value_template": "{{ states('sensor.temp') | float > 20 }}", "for": 60}, {"trigger": "numeric_state", "entity_id": TEMP, "above": 20}], "actions": [{"wait_for_trigger": [on_door()], "timeout": 60}, says("done")]}],
        "steps": [(80.0, temp("high"))], "cut": 100.2, "sure": True,
    },
    "a helper that goes by now this and now that is told of a door before the automation, or after it": {
        "autos": [{"mode": "single", "triggers": [on_door("off")], "actions": [IF_HELD]}],
        "steps": [(20.0, door("on")), (171.0, door("off"))], "cut": 100.2, "sure": False,
    },
    "of two automations, the one that has been on for longer is told first, wherever it is written": {
        "autos": [{"mode": "single", "triggers": [on_door()], "actions": [SETS_FLAG]}, {"mode": "single", "triggers": [on_door()], "actions": [IF_FLAG]}],
        "steps": [(20.0, {"do": "call", "svc": "automation.turn_off", "ids": ["automation.cut_0"]}), (40.0, {"do": "call", "svc": "automation.turn_on", "ids": ["automation.cut_0"]}), (171.0, door("on"))], "cut": 100.2, "sure": True,
    },
    "a door that says it is shut may have said just that before, where not all of it was known: it is so since then, or since now": {
        "autos": [{**ON_TEMP, "actions": [lately("states.binary_sensor.door.last_updated")]}],
        "steps": [(171.0, {**door("off"), "attrs": {"n": 0}}), (200.0, temp("high"))], "cut": 100.2, "sure": False, "ways": vaguely(DOOR, attributes={}, more=True),
    },
    "... and what it says now may be less than it said": {
        "autos": [{**ON_TEMP, "actions": [lately("states.binary_sensor.door.last_updated")]}],
        "steps": [(20.0, {**door("off"), "attrs": {"n": 0, "m": 1}}), (171.0, {**door("off"), "attrs": {"n": 0}}), (200.0, temp("high"))], "cut": 100.2, "sure": False, "ways": vaguely(DOOR, attributes={"n": 0}, more=True),
    },
    "... and it is still whoever's doing it was": {
        "autos": [{**ON_TEMP, "actions": [says("{{ states.binary_sensor.door.context.user_id is none }}")]}],
        "steps": [(171.0, {**door("off"), "attrs": {"n": 0}, "whose": 1}), (200.0, temp("high"))], "cut": 100.2, "sure": False, "ways": vaguely(DOOR, attributes={}, more=True),
    },
    "... or whoever's it is now": {
        "autos": [{**ON_TEMP, "actions": [says("{{ states.binary_sensor.door.context.user_id is none }}")]}],
        "steps": [(20.0, {**door("off"), "attrs": {"n": 0, "m": 1}}), (171.0, {**door("off"), "attrs": {"n": 0}, "whose": 1}), (200.0, temp("high"))], "cut": 100.2, "sure": False, "ways": vaguely(DOOR, attributes={"n": 0}, more=True),
    },
    "... but where something that was known is another now, it is so since now": {
        "autos": [{**ON_TEMP, "actions": [lately("states.binary_sensor.door.last_updated")]}],
        "steps": [(171.0, door("off")), (200.0, temp("high"))], "cut": 100.2, "sure": True, "ways": vaguely(DOOR, more=True),
    },
    "a helper that is turned on may have been on, where nobody knows": {
        "autos": [{**ON_TEMP, "actions": [lately("states.input_boolean.flag.last_changed")]}],
        "steps": [(20.0, FLAG_ON), (171.0, FLAG_ON), (200.0, temp("high"))], "cut": 100.2, "sure": False, "ways": vaguely(FLAG, state="off", left=[""]),
    },
    "... and may not have been, though it was taken to be": {
        "autos": [{**ON_TEMP, "actions": [lately("states.input_boolean.flag.last_changed")]}],
        "steps": [(171.0, FLAG_ON), (200.0, temp("high"))], "cut": 100.2, "sure": False, "ways": vaguely(FLAG, state="on", left=[""]),
    },
    "one that counts anew for every attribute starts once for each count": {
        "autos": [{"mode": "parallel", "triggers": [{"trigger": "state", "entity_id": TEMP}, {"trigger": "state", "entity_id": TEMP, "for": {"seconds": 90}}], "actions": [{"delay": 60}, says("done")]}],
        "steps": [(60.0, temp("high")), (80.0, temp("low"))], "cut": 100.2, "sure": True,
    },
}


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("name", list(FOUND))
async def test_what_the_cuts_found(recorder_mock, hass: HomeAssistant, host: Host, freezer, monkeypatch, hass_admin_user, name: str) -> None:
    case = FOUND[name]
    autos = [{"conditions": [], **a} for a in case["autos"]]
    [(_, _, real, (did, doubt, why))] = await cut_up(hass, host, Home(hass, freezer, monkeypatch, hass_admin_user.id), autos, case["steps"], [case["cut"]], case.get("until", 300), lambda _, what: {"": case.get("ways", dict)(what)})
    assert real, "nothing came of it at home, so nothing was tried"
    assert held(real, did, doubt), f"at home {real}, in the sandbox {did}, sure until {doubt} ({why})"
    assert (doubt is None) is case["sure"], (doubt, why)


def number(what: str) -> dict[str, Any]:
    return {"trigger": "numeric_state", "entity_id": TEMP, "value_template": what}


FROM_20 = "{{ (state.state | float(0) - 20) | abs }}"
# a trigger that waits, what it goes by at first and what then. Each has been waiting since then, and nothing but what was before says so
WAITING: dict[str, tuple[dict[str, Any], tuple[str, dict[str, Any]], tuple[str, dict[str, Any]]]] = {
    "a number that is out of its bounds on either side of them": ({**number(FROM_20), "above": 5}, ("20", {}), ("30", {})),
    "... and in them in between": ({**number(FROM_20), "below": 5}, ("30", {}), ("20", {})),
    "a number that something else has a part in": ({**number("{{ state.state | float - states('sensor.wait') | float }}"), "above": 5}, ("60", {}), ("70", {})),
    "an attribute that is a number": ({"trigger": "state", "entity_id": TEMP, "attribute": "level", "from": 0, "to": 1}, ("20", {"level": 0}), ("20", {"level": 1})),
    "an attribute that is yes or no": ({"trigger": "state", "entity_id": TEMP, "attribute": "level", "from": False, "to": True}, ("20", {"level": False}), ("20", {"level": True})),
    "a template that would be so of nearly anything": ({"trigger": "template", "value_template": "{{ states('sensor.temp') | int(0) % 2 == 0 }}"}, ("21", {}), ("30", {})),
    "from none of these": ({"trigger": "state", "entity_id": TEMP, "not_from": ["a", "b"], "to": "30"}, ("20", {}), ("30", {})),
}


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("name", list(WAITING))
async def test_whether_one_is_waiting_is_never_guessed(recorder_mock, hass: HomeAssistant, host: Host, freezer, monkeypatch, hass_admin_user, name: str) -> None:
    """What was before is known: told to the second. It isn't: that is said, whatever the trigger makes of a value."""
    trigger, first, then = WAITING[name]
    autos = [{"conditions": [], "mode": "single", "triggers": [{**trigger, "for": "00:05:00"}], "actions": [says("done")]}]
    steps = [(120.0, {"do": "set", "id": TEMP, "state": then[0], "attrs": then[1]})]
    told = await cut_up(hass, host, Home(hass, freezer, monkeypatch, hass_admin_user.id), autos, steps, [300.2], 480, lambda _, what: {"known": what, "blind": blind(what)}, {**BEGIN, TEMP: first})
    for _, way, real, (did, doubt, why) in told:
        assert real == [(420.0, "done")]
        assert held(real, did, doubt), f"{way}: {did}, sure until {doubt} ({why})"
        assert (doubt is None) is (way == "known"), (way, doubt, why)
