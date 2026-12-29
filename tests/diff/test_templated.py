"""The sandbox against Home Assistant's own core where there are templates (0.39.0b12).

tests/diff/templated.js holds the scenarios. The sandbox plays one first (tests/diff/sandbox.js --piped), asking this Home Assistant for its
templates the way a board does (render.py), while everything of the scenario is something else in it: what a template reads can only be the sandbox's. Then
the same happens here, and after every step the two agree. Until this nothing compared had a template, and three things about them were
wrong for as long as there has been a sandbox: variables that go by one another, a caller's values, and select('is_state', ...).
"""

from __future__ import annotations

import json
import subprocess

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from custom_components.functions_board.render import Renderer

from test_diff import ROOT, _run_core, _same, _say

SCENARIOS = json.loads(subprocess.run(["node", "-p", "JSON.stringify(require('./tests/diff/templated.js'))"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)


async def _sandbox(hass: HomeAssistant, i: int) -> dict:
    one = Renderer(hass)
    with subprocess.Popen(["node", str(ROOT / "tests" / "diff" / "sandbox.js"), "--piped", str(i)], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as p:
        for line in p.stdout:
            got = json.loads(line)
            if "done" in got:
                return got
            m = got["ask"]
            p.stdin.write(json.dumps({"rows": await one.render(m["before"], m["templates"], m["items"])}) + "\n")
            p.stdin.flush()
    raise AssertionError("the sandbox came to no end")


@pytest.mark.parametrize("i", range(len(SCENARIOS)), ids=[s["name"].replace(" ", "_") for s in SCENARIOS])
async def test_templated(hass: HomeAssistant, freezer, mock_hass_config: None, mqtt_mock_entry, i: int) -> None:
    """The sandbox does what Home Assistant does, step by step."""
    sc = SCENARIOS[i]
    await hass.config.async_set_time_zone("America/New_York")
    # (0.39.0b13) how many places Home Assistant shows of a sensor, as its settings have it
    reg = er.async_get(hass)
    for eid, places in sc.get("dp", {}).items():
        dom, obj = eid.split(".", 1)
        assert reg.async_get_or_create(dom, "test", obj, suggested_object_id=obj).entity_id == eid
        reg.async_update_entity_options(eid, "sensor", {"display_precision": places})
    # (the home has the scenario's entities, each as something else: whatever reads the home itself comes to something wrong)
    for eid in sc["states"]:
        hass.states.async_set(eid, "elsewhere", {"friendly_name": "elsewhere"})
    got = await _sandbox(hass, i)
    for eid in sc["states"]:
        hass.states.async_remove(eid)
    await hass.async_block_till_done()
    core = await _run_core(hass, freezer, mqtt_mock_entry, sc, got["start"], got["tz"])
    for n, (step, a, b) in enumerate(zip(sc["steps"], got["done"], core, strict=True)):
        # (a script called by name: Home Assistant's call names no entity, and the sandbox says the script)
        mine = [c.split(" ")[0] + " " if c.startswith("script.") else c for c in a["calls"]]
        assert mine == b["calls"], f"step {n + 1} ({_say(step)}): calls: sandbox {a['calls']}, Home Assistant {b['calls']}"
        bad = [f"{k}: sandbox {a['states'].get(k)!r}, Home Assistant {v!r}" for k, v in b["states"].items() if not _same(a["states"].get(k), v)]
        assert not bad, f"step {n + 1} ({_say(step)}): " + "; ".join(bad)
    # and something came of it, or there was nothing to compare
    assert any(b["calls"] for b in core)
