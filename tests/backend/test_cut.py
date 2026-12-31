"""A stretch of a home's life cut in two at any moment (0.39.0b16, an outside review): what comes after the cut, tried in the sandbox from how things were
then, is what came of it at home; or the sandbox says that it can't tell from there on.

The home is Home Assistant itself, with its own recorder, on a clock the test moves. It is cut in the middle of whatever is going on: a wait that is counting,
a run in its delay, an automation switched off a moment ago. Nothing is told to the sandbox but what a board tells it (each state, and that it is the home's
own), so all that led up to the cut is what the integration finds out (bench/host.py, Lead; pastevents.py; bench/underway.py).

Five outside reviews found holes of this kind one at a time, each in a case nobody had thought of. These histories are made up by chance:
FB_CUTS: how many (12; the weekly run 200); FB_CUT_SEED: the first; FB_CUT_LOST: how many times things are left out of each (2). One that fails says its number."""

from __future__ import annotations

import asyncio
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
SCRIPT = {"mode": "restart", "sequence": [{"delay": {"seconds": 25}}, {"action": "notify.mark", "data": {"message": "script {{ states('sensor.temp') }}"}}]}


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

    async def begin(self, autos: list[dict[str, Any]], states: dict[str, Any]) -> None:
        hass = self.hass
        # (seconds since 1970 as a float: as near as that, it is time)
        self.hass.loop._clock_resolution = 1e-6  # noqa: SLF001
        # (what goes by the time does so a random part of a second later: not here, as in the sandbox (clock.py))
        self.patch.setattr(event, "RANDOM_MICROSECOND_MIN", 0)
        self.patch.setattr(event, "RANDOM_MICROSECOND_MAX", 0)
        async_mock_service(hass, "notify", "mark")
        hass.bus.async_listen("call_service", self._called)
        assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"go": {}, "flag": {}}})
        for eid, (state, attrs) in states.items():
            if not eid.startswith("input_boolean."):
                hass.states.async_set(eid, state, attrs)
        assert await async_setup_component(hass, "template", {"template": {"binary_sensor": HELPERS}})
        assert await async_setup_component(hass, "script", {"script": {"cut": SCRIPT}})
        assert await async_setup_component(hass, "automation", {"automation": [{"id": f"cut_{i}", "alias": f"Cut {i}", **a} for i, a in enumerate(autos)]})
        await hass.async_block_till_done()

    def _called(self, call: Any) -> None:
        if call.data["domain"] == "notify":
            self.did.append((round(self.now(), 1), call.data["service_data"]["message"]))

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
        hass, loop, idle = self.hass, self.hass.loop, 0

        def busy() -> bool:
            # (what is done in a thread is a future that isn't a task: a run that waits is a task)
            return bool(loop._ready) or any(h.when() <= loop.time() for h in loop._scheduled if not h.cancelled()) or any(not isinstance(f, asyncio.Task) and not f.done() for f in (*hass._tasks, *hass._background_tasks))  # noqa: SLF001

        while idle < 3:
            await asyncio.sleep(0)
            idle = 0 if busy() else idle + 1

    async def do(self, step: dict[str, Any]) -> None:
        """One thing that happens, as the sandbox would be told of it (play.py)."""
        hass, by = self.hass, Context(user_id=self.person) if step.get("whose") else Context()
        if step["do"] == "call":
            dom, svc = step["svc"].split(".")
            await hass.services.async_call(dom, svc, {"entity_id": step["ids"]}, blocking=False, context=Context(user_id=self.person))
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
        lambda: r.choice([{"action": "script.cut"}, {"action": "script.turn_on", "target": {"entity_id": "script.cut"}}]),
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
        elif kind < 0.92:
            out.append((t, {"do": "call", "svc": f"input_boolean.{r.choice(['turn_on', 'turn_off'])}", "ids": [r.choice([GO, GO, FLAG])]}))
        else:
            out.append((t, {"do": "call", "svc": f"automation.{r.choice(['turn_on', 'turn_on', 'turn_off'])}", "ids": [f"automation.cut_{r.randrange(autos)}"]}))
    return out


BEGIN = {DOOR: ("off", {"n": 0}), DARK: ("off", {"n": 0}), TEMP: ("19", {"level": "low", "n": 0}), WAIT: ("60", {})}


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
    home = Home(hass, freezer, monkeypatch, hass_admin_user.id)
    await home.begin(autos, BEGIN)
    tried = {}
    left = list(steps)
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
            # (and the same with nothing looked up: what isn't known is said, and nothing made up for it)
            blind = {**what, "states": {k: {x: y for x, y in s.items() if x != "live"} for k, s in what["states"].items()}, "past": {k: {} for k in what["states"]}}
            some = {f"l{cut}/{i}": {**what, "states": lost(random.Random(f"{seed}/{cut}/{i}"), what["states"])} for i in range(LOST)}
            sets = {f"s{cut}": what, f"b{cut}": blind, **some}
            answers = await host.play("h", sets, [{"set": key, "steps": todo} for key in sets])
            tried[cut] = (len(home.did), [outcome(a, here) for a in answers])
    wrong = []
    for cut, (before, both) in tried.items():
        real = home.did[before:]
        for name, (did, doubt, why) in zip(("with all that was recorded", "with nothing looked up", *(f"with some of it lost, {i}" for i in range(LOST))), both, strict=True):
            if not held(real, did, doubt):
                wrong.append(f"cut at {cut}, {name}: at home {real}, in the sandbox {did}, sure until {doubt} ({why})")
    assert not wrong, f"history {seed}:\n" + "\n".join(wrong) + "\n" + json.dumps({"autos": autos, "steps": steps}, indent=1)
