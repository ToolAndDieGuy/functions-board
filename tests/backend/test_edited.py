"""An edit, tried from a moment of the home's (0.39.0b16, an outside review): what comes of it is what comes of it in a home that had it all along.

A door opened three minutes ago. With a delay of a minute the automation is over; with one of five it is in the middle. The home says how the one it has is, and
nothing of the other. So two homes live through the same here, side by side on one clock (test_cut.py: a real Home Assistant with its recorder): one has the
automation as it is saved, the other as it is edited. At a moment of the first the sandbox is asked what the edited one does from there on, and that is held to what
it did in the second; or it says that it can't tell. What the sandbox is given is the first home's: of the second it knows nothing.

How things are is as the home had them: what an edit would have done otherwise is part of the answer as far back as a run of it may be going still, and not from
before that. (LASTS: such a moment isn't held to anything.)

FB_CUTS and FB_CUT_SEED: as in test_cut.py; half as many homes."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
import copy
import json
import random
from typing import Any

import pytest
from homeassistant import core
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockUser, async_test_home_assistant

from custom_components.functions_board.asrun import version
from custom_components.functions_board.bench.host import Host
from custom_components.functions_board.sources import async_sources
from test_cut import (  # noqa: F401 - what each test here is given is made there
    BEGIN, DARK, DOOR, FLAG, GO, GRID, HELD, LEFT, N, OFF, SEED, T0, Home, a_history, a_step, a_trigger, an_automation, auto_enable_custom_integrations, blind, door, expected_lingering_timers, held, host,
    on_door, outcome, says, scenario,
)

Autos = list[dict[str, Any]]


@pytest.fixture
async def homes(recorder_mock: Any, hass: HomeAssistant, freezer: Any, monkeypatch: pytest.MonkeyPatch, hass_admin_user: Any) -> AsyncIterator[tuple[Home, Home]]:
    """The home, and one that is like it but for the edit."""
    async with async_test_home_assistant() as other:
        MockUser(id=hass_admin_user.id, is_owner=True).add_to_hass(other)
        both = Home(hass, freezer, monkeypatch, hass_admin_user.id), Home(other, freezer, monkeypatch, hass_admin_user.id)
        for one in both:
            one.all = [hass, other]
        yield both
        core._hass.hass = other  # noqa: SLF001
        await other.async_stop(force=True)
        core._hass.hass = hass  # noqa: SLF001


async def side_by_side(
    host: Host, homes: tuple[Home, Home], before: Autos, after: Autos, steps: list[tuple[float, dict[str, Any]]], cuts: list[float], until: float,
    given: Callable[[dict[str, Any]], dict[str, Any]] = dict,
) -> list[tuple[float, str, list[Any], tuple[Any, ...]]]:
    """At each of these moments: what came of each version in its own home from there on, and what the sandbox says that does."""
    hass, tried, left = homes[0].hass, {}, list(steps)
    for home, autos in zip(homes, (before, after), strict=True):
        core._hass.hass = home.hass  # noqa: SLF001
        await home.begin(autos, BEGIN)
    core._hass.hass = hass  # noqa: SLF001
    for cut in [*cuts, until]:
        while left and left[0][0] < cut:
            t, step = left.pop(0)
            await homes[0].to(t)
            for home in homes:
                await home.do(step)
        await homes[0].to(cut)
        if cut == until:
            for home in homes:
                await home.hass.services.async_call("automation", "turn_off", {"entity_id": "all"}, blocking=True)
            break
        here = round(homes[0].now(), 3)
        states, derived = homes[0].states(), await async_sources(hass, [HELD, LEFT])
        both = [scenario(autos, states, derived, here, left, until) for autos in (before, after)]
        sets = {f"{cut}/{i}": given(what) for i, (what, _) in enumerate(both)}
        answers = await host.play("h", sets, [{"set": key, "steps": both[0][1]} for key in sets])
        tried[cut] = [(len(home.did), outcome(a, here)) for home, a in zip(homes, answers, strict=True)]
    return [(cut, name, home.did[n:], said) for cut, two in tried.items() for name, home, (n, said) in zip(("saved", "edited"), homes, two, strict=True)]


async def nobody(eid: str, then: float) -> None:
    """Which version there was then: nobody can say."""


# ---- an edit made up by chance
def times_in(node: Any) -> list[dict[str, Any]]:
    if isinstance(node, list):
        return [x for one in node for x in times_in(one)]
    return ([node] if {"delay", "timeout", "for"} & node.keys() else []) + [x for one in node.values() for x in times_in(one)] if isinstance(node, dict) else []


def an_edit(r: random.Random, auto: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(auto)
    for _ in range(r.randint(1, 2)):
        kind, times = r.random(), times_in([out["triggers"], out["actions"]])
        if kind < 0.5 and times:
            one = r.choice(times)
            one[next(k for k in ("delay", "timeout", "for") if k in one)] = {"seconds": r.choice([15, 40, 90, 200])}
        elif kind < 0.75:
            out["actions"].insert(r.randrange(len(out["actions"])), a_step(r))
        elif kind < 0.85:
            out["conditions"] = an_automation(r)["conditions"]
        elif kind < 0.95:
            out["triggers"] = [*out["triggers"], a_trigger(r)] if len(out["triggers"]) < 2 else out["triggers"][:1]
        else:
            out["mode"] = r.choice(["single", "restart", "queued", "parallel"])
    return out


def lasts(*autos: dict[str, Any]) -> float:
    """For how long a run of one of these may be going, at least."""
    return max((float(x[k]["seconds"]) for a in autos for x in times_in(a["actions"]) for k in ("delay", "timeout") if k in x), default=0) + 10


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("told_which", [True, False], ids=["", "nobody knows which version there was"])
@pytest.mark.parametrize("seed", range(SEED, SEED + max(1, N // 2)))
async def test_an_edit_tried_from_any_moment_goes_as_it_would_have(host: Host, homes: tuple[Home, Home], monkeypatch: pytest.MonkeyPatch, seed: int, told_which: bool) -> None:
    if not told_which:
        monkeypatch.setattr(host.asrun, "at", nobody)
    r, until = random.Random(f"{seed}/edited"), 600
    before = [an_automation(r) for _ in range(r.choice([1, 2]))]
    steps, which = a_history(r, len(before), until), r.randrange(len(before))
    after = [an_edit(r, a) if i == which else a for i, a in enumerate(before)]
    cuts = sorted({GRID * r.randrange(12, until // GRID) - OFF / 2 for _ in range(4)})
    told = await side_by_side(host, homes, before, after, steps, cuts, until)
    # (one of the two has done something else to the rest of the home)
    acts = [{(round(t), what) for t, what in home.acts} for home in homes]
    # (0.39.2) ... or had been started at another time, where anything goes by that: when it last was is as the home has it, like the rest
    if "last_triggered" in json.dumps(after):
        acts = [a | {(round(x[0]), str(x[1:])) for x in home.did} for a, home in zip(acts, homes, strict=True)]
    since = min((t for t, _ in acts[0] ^ acts[1]), default=until) + lasts(*([before[which]] if told_which else []), after[which])
    wrong = [f"cut at {cut}, {name}: in its own home {real}, in the sandbox {did}, sure until {doubt} ({why})" for cut, name, real, (did, doubt, why) in told if (name == "saved" or cut < since) and not held(real, did, doubt)]
    assert not wrong, f"homes {seed}:\n" + "\n".join(wrong) + "\n" + json.dumps({"before": before, "after": after, "steps": steps}, indent=1)


# ---- each as small as it gets
def lit(after_: Any, **more: Any) -> dict[str, Any]:
    """Once the door has been opened, and so long after it is dark: that is said."""
    return {"mode": "single", "conditions": [], "triggers": [on_door()], "actions": [{"delay": after_}, {"condition": "state", "entity_id": DARK, "state": "on"}, says("dark")], **more}


def event(name: str = "pressed") -> dict[str, Any]:
    return {"trigger": "event", "event_type": name}


IS_DARK, PRESSED = {"do": "set", "id": DARK, "state": "on", "attrs": {"n": 1}}, {"do": "fire", "event": "pressed"}
SETS = {"action": "input_boolean.turn_on", "target": {"entity_id": FLAG}}
SEES = {"mode": "single", "conditions": [], "triggers": [on_door()], "actions": [{"delay": 90}, {"if": [{"condition": "state", "entity_id": FLAG, "state": "on"}], "then": [{"delay": 60}, says("it was on")], "else": [says("it was off")]}]}
ONCE = [(30.0, door("on")), (240.0, IS_DARK)]
# what is saved, what it is edited to (None: it isn't), what happens, and from when on it is tried. sure: the sandbox can tell what the edited one does
EDITS: dict[str, dict[str, Any]] = {
    "one that is over is in the middle with a longer delay": {"before": [lit(60)], "after": [lit(300)], "steps": ONCE, "cut": 200.1, "sure": True},
    "one that is in the middle goes on for less with a shorter one": {"before": [lit(480)], "after": [lit(300)], "steps": ONCE, "cut": 200.1, "sure": True},
    "... or is over": {"before": [lit(480)], "after": [lit(60)], "steps": [*ONCE, (300.0, door("off")), (310.0, door("on"))], "cut": 200.1, "sure": True},
    "one that had no delay is in the middle of the one it is given": {"before": [lit(0)], "after": [lit(300)], "steps": ONCE, "cut": 200.1, "sure": True},
    "one that nothing started lately is in the middle of nothing": {
        "before": [lit(60)], "after": [lit(100)], "steps": [(30.0, door("on")), (190.0, door("off")), (240.0, IS_DARK), (300.0, door("on"))], "cut": 200.1, "sure": True,
    },
    "what a run is started by is worked out for this one: a trigger it was given": {
        "before": [lit(300, triggers=[on_door("off")])], "after": [lit(300)], "steps": ONCE, "cut": 200.1, "sure": True,
    },
    "a condition it was given is asked as things were then": {
        "before": [lit(60)], "after": [lit(300, conditions=[{"condition": "state", "entity_id": DARK, "state": "on"}])], "steps": [*ONCE, (300.0, door("off")), (310.0, door("on"))], "cut": 280.1, "until": 700, "sure": True,
    },
    "one that waits for its turn": {
        "before": [lit(20, mode="queued", triggers=[on_door(), on_door("off")])], "after": [lit(100, mode="queued", triggers=[on_door(), on_door("off")])],
        "steps": [(30.0, door("on")), (40.0, door("off")), (60.0, IS_DARK)], "cut": 100.1, "sure": True,
    },
    "a script it is to start has been started by now": {
        "before": [{"mode": "single", "conditions": [], "triggers": [on_door()], "actions": [{"delay": 60}, says("done")]}],
        "after": [{"mode": "single", "conditions": [], "triggers": [on_door()], "actions": [{"delay": 60}, {"action": "script.turn_on", "target": {"entity_id": "script.cut"}}, says("done")]}],
        "steps": [(30.0, door("on"))], "cut": 100.1, "sure": True,
    },
    "an event that started the one at home starts the edited one too": {
        "before": [lit(60, triggers=[event()])], "after": [lit(300, triggers=[event()])], "steps": [(30.0, PRESSED), (240.0, IS_DARK)], "cut": 200.1, "sure": True,
    },
    "one that came while the one at home was busy left nothing behind": {
        "before": [lit(300, triggers=[event()])], "after": [lit(100, triggers=[event()])], "steps": [(30.0, PRESSED), (140.0, PRESSED), (150.0, IS_DARK)], "cut": 200.1, "sure": False,
    },
    "... nor did one that its condition was against": {
        "before": [lit(100, triggers=[event()], conditions=[{"condition": "state", "entity_id": DARK, "state": "on"}])], "after": [lit(100, triggers=[event()])],
        "steps": [(140.0, PRESSED), (150.0, IS_DARK)], "cut": 200.1, "sure": False,
    },
    "... nor one that only the edited one listens for": {
        "before": [lit(100)], "after": [lit(100, triggers=[on_door(), event()])], "steps": [(140.0, PRESSED), (150.0, IS_DARK)], "cut": 200.1, "sure": False,
    },
    "that it is running is what another is told of the edited one": {
        "before": [lit(60), {"mode": "single", "conditions": [], "triggers": [on_door("off")], "actions": [{"if": [{"condition": "template", "value_template": "{{ state_attr('automation.cut_0', 'current') > 0 }}"}], "then": [says("busy")], "else": [says("free")]}]}],
        "after": [lit(300), None], "steps": [*ONCE, (260.0, door("off"))], "cut": 200.1, "sure": True,
    },
    "what another automation went by would have been otherwise": {
        "before": [{**lit(0), "actions": [{"delay": 100}, SETS]}, SEES], "after": [{**lit(0), "actions": [SETS, {"delay": 100}]}, SEES], "steps": [(30.0, door("on"))], "cut": 135.1, "sure": False,
    },
    "... and what another does by that is worked out as it does it, and is what a third goes by": {
        "before": [
            {**lit(0), "actions": [{"delay": 100}, SETS]},
            {"mode": "single", "conditions": [], "triggers": [{"trigger": "state", "entity_id": FLAG, "to": "on"}], "actions": [{"action": "input_boolean.turn_on", "target": {"entity_id": "{{ 'input_boolean.' ~ 'go' }}"}}]},
            {**SEES, "actions": [{"delay": 90}, {"if": [{"condition": "state", "entity_id": GO, "state": "on"}], "then": [{"delay": 60}, says("it was on")], "else": [says("it was off")]}]},
        ],
        "after": [{**lit(0), "actions": [SETS, {"delay": 100}]}, None, None], "steps": [(30.0, door("on"))], "cut": 135.1, "sure": False,
    },
    "whether its condition held then isn't known, so nor is what it is in the middle of": {
        "before": [lit(60, mode="restart")], "after": [lit(300, mode="restart", conditions=[{"condition": "template", "value_template": "{{ this.attributes.last_triggered is none }}"}])], "steps": [*ONCE], "cut": 200.1, "sure": False,
    },
}


async def tried(host: Host, homes: tuple[Home, Home], case: dict[str, Any], **more: Any) -> None:
    after = [b if a is None else a for a, b in zip(case["after"], case["before"], strict=True)]
    told = await side_by_side(host, homes, case["before"], after, case["steps"], [case["cut"]], case.get("until", 560), **more)
    for (_, name, real, (did, doubt, why)), sure in zip(told, (True, case["sure"]), strict=True):
        assert held(real, did, doubt), f"{name}: in its own home {real}, in the sandbox {did}, sure until {doubt} ({why})"
        assert (doubt is None) is sure, (name, doubt, why)
    assert told[1][2], "nothing came of the edited one, so nothing was tried"


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("name", list(EDITS))
async def test_what_an_edited_one_is_in_the_middle_of_is_its_own(host: Host, homes: tuple[Home, Home], name: str) -> None:
    await tried(host, homes, EDITS[name])


class Versions:
    """A list of what was changed that has just these (fnlog.py)."""

    def __init__(self, *cfgs: dict[str, Any]) -> None:
        self.cfgs = list(cfgs)

    async def configs(self, eid: str) -> list[dict[str, Any]]:
        return self.cfgs if eid == "automation.cut_0" else []

    async def config_at(self, eid: str, then: float) -> dict[str, Any] | None:
        return next(iter(await self.configs(eid)), None)


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("which", ["the home still has the one it was made with", "the list of changes has it", "nobody has it any more"])
async def test_a_check_kept_before_an_edit_is_of_the_version_it_was_made_with(host: Host, homes: tuple[Home, Home], monkeypatch: pytest.MonkeyPatch, which: str) -> None:
    """It says which that is; and whoever plays it once that is another doesn't take what that was in the middle of for this one's."""
    case, kept = EDITS["one that is over is in the middle with a longer delay"], {}
    first = {"id": "cut_0", "alias": "Cut 0", **case["before"][0]}

    def as_kept(what: dict[str, Any]) -> dict[str, Any]:
        # (what the board keeps with a check: all it was told, and nothing that says that this is the home's own)
        states = {k: {**{x: y for x, y in s.items() if x != "live"}, **kept.get(k, {})} for k, s in what["states"].items()}
        return {**what, "states": states}

    async def looked_up(home: str, sets: dict[str, Any], plays: list[dict[str, Any]]) -> list[dict[str, Any]]:
        live = scenario(case["before"], homes[0].states(), {}, round(homes[0].now(), 3), [], 560)
        await play("h", {"live": live[0]}, [{"set": "live", "steps": live[1]}])
        kept.update(host.past(["live"])["live"])
        assert kept["automation.cut_0"]["of"] == version(first)
        if which != "the home still has the one it was made with":
            monkeypatch.setattr("custom_components.functions_board.asrun.steps_now", lambda hass, eid: {**first, "actions": []} if eid == "automation.cut_0" else None)
            host.asrun._log = lambda: Versions({"actions": []}, first) if "list" in which else Versions()  # noqa: SLF001
        return await play(home, {k: as_kept(s) for k, s in sets.items()}, plays)

    play = host.play
    monkeypatch.setattr(host, "play", looked_up)
    await tried(host, homes, {**case, "sure": which != "nobody has it any more"})


# nobody can say which version the home had (Home Assistant was started since, and the list of changes began later): what is tried, and whether it can be told all the same
UNTOLD: dict[str, dict[str, Any]] = {
    "one that waits for nothing is in the middle of nothing, whichever there was": {"before": [lit(0)], "after": [{**lit(0), "actions": [says("at once")]}], "steps": [(100.0, door("on")), (240.0, door("off")), (250.0, door("on"))], "sure": True},
    "nor is one that nothing started for longer than it takes": {"before": [lit(60)], "after": [lit(40)], "steps": [(30.0, door("on")), (210.0, IS_DARK), (240.0, door("off")), (250.0, door("on"))], "sure": True},
    "one that was started a moment ago may be": {"before": [lit(60)], "after": [lit(300)], "steps": ONCE, "sure": False},
    "... and so may one that listens for what leaves nothing behind": {"before": [lit(100)], "after": [lit(100, triggers=[on_door(), event()])], "steps": [(140.0, PRESSED), (150.0, IS_DARK)], "sure": False},
}

LATER = {"mode": "single", "conditions": [], "triggers": [{"trigger": "state", "entity_id": DARK, "to": "on"}], "actions": [{"delay": 60}, says("later")]}
UNTOLD |= {
    "one that waits for nothing says nothing of another that is over": {"before": [lit(0), LATER], "after": [{**lit(0), "actions": [says("at once")]}, None], "steps": [(30.0, IS_DARK), (180.0, door("on")), (240.0, door("off")), (250.0, door("on"))], "sure": True},
    "... nor is it in the way of one that is known": {
        "before": [lit(0), LATER], "after": [{**lit(0), "actions": [says("at once")]}, {**LATER, "actions": [{"delay": 300}, says("later")]}], "steps": [(150.0, IS_DARK), (180.0, door("on"))], "known": "automation.cut_1", "sure": True,
    },
}


@pytest.mark.freeze_time(T0, auto_tick_seconds=1e-6)
@pytest.mark.parametrize("name", list(UNTOLD))
async def test_where_nobody_knows_which_version_there_was(host: Host, homes: tuple[Home, Home], monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    """(0.39.2) That isn't said to be another version, and is in the way of an answer only where a run of this one may be going."""
    case, gaps, play, at = UNTOLD[name], set(), host.play, host.asrun.at
    monkeypatch.setattr(host.asrun, "at", lambda eid, then: (at if eid == case.get("known") else nobody)(eid, then))
    after = [b if a is None else a for a, b in zip(case["after"], case["before"], strict=True)]

    async def heard(*args: Any) -> list[dict[str, Any]]:
        out = await play(*args)
        gaps.update(e["gap"] for one in out for e in one["log"] if e.get("gap"))
        return out

    monkeypatch.setattr(host, "play", heard)
    told = await side_by_side(host, homes, case["before"], after, case["steps"], [200.1], 560)
    for _, which, real, (did, doubt, why) in told:
        assert held(real, did, doubt), f"{which}: in its own home {real}, in the sandbox {did}, sure until {doubt} ({why})"
    assert (told[1][3][1] is None) is case["sure"], (name, told[1][3])
    assert told[1][2], "nothing came of the edited one, so nothing was tried"
    assert gaps == (set() if case["sure"] else {"untold"})
