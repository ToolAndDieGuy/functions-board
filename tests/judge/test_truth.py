"""What Home Assistant itself does in the contest's cases: the judge's record.

Each run of cases.js (one home, one time for the first automation, one day) goes on Home Assistant's own core, with its real
automations, a real light entity and a frozen clock moved a minute at a time from 04:50 to 20:05. Every state change of the
light and of Vacation is written down in the order Home Assistant made them, with the automation behind it (its run and the
change have the same context). The clock is still between two minutes, so two
changes at one time are as close as they can be: no time at all.

    FB_JUDGE_RECORD=1 venv314/bin/python -m pytest -p no:cacheprovider tests/judge     # write truth.json
    FB_JUDGE_RECORD=sealed venv314/bin/python -m pytest -p no:cacheprovider tests/judge   # only the sealed cases' record
    venv314/bin/python -m pytest -p no:cacheprovider tests/judge                       # hold truth.json to this Home Assistant
"""

from __future__ import annotations

from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import subprocess
from zoneinfo import ZoneInfo

import pytest
from homeassistant.components.automation import EVENT_AUTOMATION_TRIGGERED
from homeassistant.components.light import ColorMode, LightEntity
from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import HomeAssistant, callback
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import async_fire_time_changed, setup_test_component_platform

HERE = Path(__file__).resolve().parent
TRUTH = HERE / "truth.json"
SEALED = HERE / "sealed" / "truth.json"
CASES = json.loads(subprocess.run(["node", str(HERE / "cases.js")], check=True, capture_output=True, text=True).stdout)


class Den(LightEntity):
    """A light that does what it is told at once."""

    _attr_name = "Den"
    _attr_unique_id = "judge_den"
    _attr_should_poll = False
    _attr_color_mode = ColorMode.ONOFF
    _attr_supported_color_modes = {ColorMode.ONOFF}
    _attr_is_on = False

    async def async_turn_on(self, **kwargs) -> None:
        self._attr_is_on = True
        self.async_write_ha_state()

    async def async_turn_off(self, **kwargs) -> None:
        self._attr_is_on = False
        self.async_write_ha_state()


@pytest.mark.parametrize("key", list(CASES["runs"]))
async def test_truth(hass: HomeAssistant, freezer, key: str) -> None:
    """Home Assistant does in this run what truth.json says."""
    run, zone = CASES["runs"][key], ZoneInfo(CASES["zone"])
    at = lambda hm: datetime.fromisoformat(f"{CASES['day']}T{hm}:00").replace(tzinfo=zone)  # noqa: E731
    await hass.config.async_set_time_zone(CASES["zone"])
    freezer.move_to(at(CASES["start"]))
    assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"vacation": {"initial": run["day"]["vacation"] == "on"}}})
    setup_test_component_platform(hass, "light", [Den()])
    assert await async_setup_component(hass, "light", {"light": {"platform": "test"}})
    assert await async_setup_component(hass, "automation", {"automation": [{"id": k, **v} for k, v in run["automations"].items()]})
    await hass.async_block_till_done()
    assert hass.states.get(CASES["light"]).state == "off"
    seen: list[list[str]] = []
    ran: dict[str, str] = {}

    def heard(ev) -> None:
        d = ev.data
        if d["entity_id"] in (CASES["light"], CASES["vacation"]) and d["old_state"] and d["new_state"] and d["old_state"].state != d["new_state"].state:
            seen.append([ev.time_fired.astimezone(zone).strftime("%H:%M:%S"), d["entity_id"], d["new_state"].state, ran.get(d["new_state"].context.id)])

    def started(ev) -> None:
        ran[ev.context.id] = ev.data["entity_id"]

    hass.bus.async_listen(EVENT_AUTOMATION_TRIGGERED, callback(started))
    hass.bus.async_listen(EVENT_STATE_CHANGED, callback(heard))
    changes, now, end = dict(map(tuple, run["day"]["changes"])), at(CASES["start"]), at(CASES["end"])
    while now < end:
        now += timedelta(minutes=1)
        freezer.move_to(now)
        async_fire_time_changed(hass, now)
        await hass.async_block_till_done()
        if to := changes.get(now.strftime("%H:%M")):
            await hass.services.async_call("input_boolean", f"turn_{to}", {"entity_id": CASES["vacation"]}, blocking=True)
            await hass.async_block_till_done()
    got = {"changes": seen, "end": hass.states.get(CASES["light"]).state}
    file = SEALED if run["sealed"] else TRUTH
    kept = json.loads(file.read_text()) if file.exists() else {}
    if os.environ.get("FB_JUDGE_RECORD") in ("1", "sealed" if run["sealed"] else "1"):
        kept[key] = got
        mine = [k for k, v in CASES["runs"].items() if v["sealed"] == run["sealed"]]
        file.write_text("{\n" + ",\n".join(f" {json.dumps(k)}: {json.dumps(kept[k])}" for k in sorted(kept) if k in mine) + "\n}\n")
    assert kept.get(key) == got
