"""0.38.0rc6: what the integration shows in Home Assistant, tidied; the engine's log in the diagnostics file."""

import json

import pytest
from homeassistant.const import EntityCategory

from custom_components.functions_board import diagnostics, switching
from fb_home import edit_auto
from test_entities import _home, _look

LABEL_CANARY = "Porch"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


async def test_parked_is_a_diagnostic(hass, tmp_path):
    h = await _home(hass, tmp_path)
    assert h.reg.async_get("sensor.porch_parked").entity_category is EntityCategory.DIAGNOSTIC
    # the rest stay where they are
    for eid in ("sensor.porch_status", "select.porch_version", "switch.porch_pause", "binary_sensor.porch_problem"):
        assert h.reg.async_get(eid).entity_category is None, eid


async def test_the_engines_log_is_in_the_diagnostics_file_and_says_no_names(hass, tmp_path):
    h = await _home(hass, tmp_path)
    winter = await h.switch.save(h.label, "Winter of the canary")
    await edit_auto(h, "a1", mode="queued")
    assert (await h.switch.apply(h.label, winter["id"], attended=False, by="Ada Canary"))["ok"]
    await _look(h)
    plain = await diagnostics.async_build(hass, anonymise=False)
    eng = plain["engine"]
    assert eng["log"] and all(set(e) <= {"at", "kind", "level", "ok", "error"} for e in eng["log"])
    assert any(e["kind"] == "automation.save" and e["ok"] for e in eng["log"]), [e["kind"] for e in eng["log"]]
    assert eng["switches"][h.label]["ok"] is True and eng["switches"][h.label]["active"] is True
    assert set(eng["switches"][h.label]) <= {"at", "ok", "active", "onoff_only", "failed"}
    # anonymised: the function's label stands in for itself, and nothing of the version or who asked is in it
    anon = await diagnostics.async_build(hass, anonymise=True)
    text = json.dumps(anon["engine"])
    assert h.label not in anon["engine"]["switches"] and len(anon["engine"]["switches"]) == 1
    for canary in ("canary", "Ada", LABEL_CANARY, h.label):
        assert canary not in text, canary
