"""How far a run had come, read from Home Assistant's own trace of it (traces.py: went), for the sandbox to go on from there. What the sandbox then makes of it is
tried on whole histories, in test_cut.py."""

from __future__ import annotations

import asyncio
import datetime as dt
from typing import Any

from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_mock_service

from custom_components.functions_board.bench.marks import mark_vars
from custom_components.functions_board.traces import went

WAITS = {"wait_for_trigger": [{"trigger": "event", "event_type": "over"}]}
SCRIPTS: dict[str, dict[str, Any]] = {
    "plain": {"sequence": [{"action": "test.said"}, WAITS, {"action": "test.said"}]},
    "own": {"sequence": [{"variables": {"room": "attic", "n": "{{ n | default(0) + 1 }}"}}, WAITS]},
    "round": {"sequence": [{"action": "test.said"}, {"repeat": {"count": 2, "sequence": [WAITS]}}]},
}


async def _still() -> None:
    """(Home Assistant's own way to wait until nothing goes on would wait for the scripts, and those wait for this test.)"""
    for _ in range(50):
        await asyncio.sleep(0)


async def test_how_far_a_run_had_come_is_read_from_its_trace(hass: HomeAssistant, freezer) -> None:
    freezer.move_to("2026-01-12 17:00:00+00:00")
    async_mock_service(hass, "test", "said")
    assert await async_setup_component(hass, "trace", {})
    assert await async_setup_component(hass, "script", {"script": SCRIPTS})
    began = dt_util.utcnow().timestamp()
    for name in SCRIPTS:
        await hass.services.async_call("script", "turn_on", {"entity_id": f"script.{name}", "variables": {"room": "hall", "far": [1, 2.5], "when": dt_util.utcnow()}}, context=Context())
    await _still()
    now = began + 60
    freezer.move_to(dt.datetime.fromtimestamp(now, dt.UTC))

    plain = went(hass, "script.plain", began, now)
    assert plain["vars"] == {"room": "hall", "far": [1, 2.5]} and plain["names"] == ["when"], plain  # (a time isn't written down as one: that there was one is known)
    assert [(p, round(ago)) for p, ago, _ in plain["steps"]] == [("sequence/0", 60000), ("sequence/1", 60000)], plain
    assert plain["steps"][0][2] and plain["steps"][1][2] is None, "what comes of the step it is at isn't known yet"

    own = went(hass, "script.own", began, now)
    assert "room" not in own["vars"] and own["names"] == ["n", "room", "when"], "what its first step gives a value too may have been handed another"

    assert "steps" not in went(hass, "script.round", began, now), "of one that goes round a trace has only the last time"

    # a moment before it was read, another run, one that has no trace, or none of its name
    assert went(hass, "script.plain", began, began - 1) in (None, {"vars": {}, "names": []}) and went(hass, "script.plain", began - 5, now) is None
    assert went(hass, "script.gone", began, now) is None and went(hass, "input_boolean.x", began, now) is None
    er.async_get(hass).async_update_entity("script.plain", new_entity_id="script.renamed")
    await _still()
    assert went(hass, "script.renamed", began, now)["vars"] == plain["vars"]
    hass.bus.async_fire("over")
    await _still()
    over = went(hass, "script.renamed", began, now)
    assert over["steps"][:1] == plain["steps"][:1], "what it did later is no part of how it was at that moment"


def test_what_became_of_a_runs_variables_leaves_out_what_is_told_by_itself() -> None:
    assert mark_vars({"a": 1, "this": {"x": 1}, "context": Context()}) == mark_vars({"a": 1}) != mark_vars({"a": 2})
    assert mark_vars({"wait": {"completed": True, "remaining": 3.2, "trigger": None}}) == mark_vars({"wait": {"completed": True, "remaining": 9.9, "trigger": None}}) != mark_vars({"wait": {"completed": False, "remaining": 0, "trigger": None}})
