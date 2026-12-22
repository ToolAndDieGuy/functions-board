"""0.38.0rc18, its recheck: an edit made while an automation is being made again stays, and what a deletion ends is over on
the disk too."""

from __future__ import annotations

import pytest
from pytest_homeassistant.common import flush_store

from custom_components.functions_board.gateway import Refused
from fb_home import soon
from test_blueprints import settle
from test_entities import _home
from test_rc13_recheck import _event_auto, _watch
from test_rc14_recheck import _gone

B = "automation.porch_off"


@pytest.mark.parametrize("note", ["kept", "taken out"])
async def test_an_edit_while_it_is_made_again_stays(hass, tmp_path, monkeypatch, note):
    """R18-03: saved in Home Assistant's own editor while the board waits for it to load, its note left in or not."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    kid = await _gone(h)
    born = h.board.pause.born

    async def edited(key):
        cfg = await h.gw.config_stored("automation", key)
        if note != "kept":
            cfg.pop("description")
        await h.gw._view_call("automation", "POST", key, {**cfg, "mode": "queued", "alias": "Mine"})
        await settle(hass)
        await born(key)

    monkeypatch.setattr(h.board.pause, "born", edited)
    states, seen = _watch(hass, B)
    r = await h.switch.restore_kept(kid)
    await settle(hass)
    await soon(h)
    assert not r["ok"] and "that edit was left as it is, and it is off" in r["rows"][0]["why"]
    cfg = await h.gw.config_stored("automation", "a2")
    assert (cfg["mode"], cfg["alias"]) == ("queued", "Mine") and h.kept.get(kid) and "on" not in states and not seen


async def test_what_a_deletion_ends_is_over_on_the_disk(hass, tmp_path, monkeypatch):
    """R18-01: asked again to come on, then deleted, with nothing else waiting: a restart doesn't find it again."""
    h = await _home(hass, tmp_path)
    p, real, kid = h.board.pause, h.gw.action, await _gone(h)

    async def refuse(dom, svc, *a, **k):
        if svc == "turn_on":
            raise Refused("failed", "Not now")
        return await real(dom, svc, *a, **k)

    monkeypatch.setattr(h.gw, "action", refuse)
    assert (await h.switch.restore_kept(kid))["ok"]
    await flush_store(p.store.store)
    await p.async_load()
    assert p.data["wants"] == {h.reg.async_get(B).id: {"on": True}}
    await h.gw._view_call("automation", "DELETE", "a2")
    await settle(hass)
    await flush_store(p.store.store)
    await p.async_load()
    assert p.data["wants"] == {}


async def test_all_made_and_seen_late_it_is_asked_again_and_the_copy_goes(hass, tmp_path, monkeypatch):
    """Its own config is saved, so the copy could only say that something is there under its id."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)

    async def late(*_a):
        return "timeout"

    monkeypatch.setattr(h.switch, "_ready", late)
    r = await h.switch.restore_kept(kid)
    await settle(hass)
    await soon(h)
    assert r["ok"] and [n["why"] for n in r["notes"]] == ["onoff_later"] and h.kept.get(kid) is None and h.reader.is_on(B)
