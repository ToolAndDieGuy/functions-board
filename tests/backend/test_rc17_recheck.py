"""0.38.0rc17, its recheck, and rc18's answer to it: an automation made again only in part says so itself (a note in its
own config), and nothing beside it is kept of it. Whatever else is made under its id, or gets its entity id, has no note,
so no kept copy and no want of before is ever taken for it, whether or not anyone was there to hear it change."""

from __future__ import annotations

import attr
from homeassistant.helpers import entity_registry as er
import pytest

from custom_components.functions_board import unfinished
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.pause import _clean
from fb_home import soon
from test_blueprint_versions import _apply
from test_blueprints import settle
from test_entities import _home
from test_rc13_recheck import _event_auto, _watch
from test_rc14_recheck import _gone, _second_save_fails
from test_rc15_recheck import _moved

B = "automation.porch_off"


async def _part(h, monkeypatch, **cfg):
    """A version that has it off, and a copy of it on, made again only in part. → (its config, the version, the copy)"""
    await _event_auto(h, **cfg)
    own = await h.gw.config_stored("automation", "a2")
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    vid = (await h.switch.save(h.label, "Night"))["id"]
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    kid = await _gone(h)
    await h.switch.pause(h.label, hold="m")
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        assert not (await h.switch.restore_kept(kid))["ok"]
    await settle(h.hass)
    await soon(h)
    assert [k["part"] for k in h.switch.copies() if k["id"] == kid] == [True] and not h.reader.is_on(B)
    return own, vid, kid


# ---------- another one under its id


@pytest.mark.parametrize("recycled", [False, True])
@pytest.mark.parametrize("away", [False, True])
async def test_a_copy_never_claims_another_made_since(hass, tmp_path, monkeypatch, away, recycled):
    """R17-02, R17-03: also with the integration turned off meanwhile, and with an entity id another one had before."""
    h = await _home(hass, tmp_path)
    if recycled:
        await h.gw._config_save("automation", "older", {"alias": "Recycled", "triggers": [], "actions": []})
        await settle(hass)
        await h.gw._view_call("automation", "DELETE", "older")
        await settle(hass)
    _own, vid, kid = await _part(h, monkeypatch)
    if recycled:
        h.reg.async_update_entity(B, new_entity_id="automation.recycled")
        await settle(hass)
    if away:
        assert await hass.config_entries.async_unload(h.entry.entry_id)
        await settle(hass)
    await h.gw._view_call("automation", "DELETE", "a2")
    await settle(hass)
    if away:
        assert await hass.config_entries.async_setup(h.entry.entry_id)
        await settle(hass)
    assert not any(k["part"] for k in h.switch.copies())
    await h.switch.resume(h.label, hold="m")
    await _apply(h, vid)
    await settle(hass)
    await soon(h)
    eid = h.reg.async_get_entity_id("automation", "automation", "a2")
    states, seen = _watch(hass, eid)
    with pytest.raises(Refused, match="Something is there under its id again"):
        await h.switch.restore_kept(kid)
    await soon(h)
    assert not states and not seen and not h.reader.is_on(eid) and h.kept.get(kid)


@pytest.mark.parametrize("away", [False, True])
async def test_what_was_wanted_of_it_is_nothing_to_another(hass, tmp_path, monkeypatch, away):
    """R17-01: its pause over and it still not finished; deleted, and another made and turned off, unheard."""
    h = await _home(hass, tmp_path)
    own, _vid, _kid = await _part(h, monkeypatch)
    await h.switch.resume(h.label, hold="m")
    await soon(h)
    assert not h.reader.is_on(B) and not h.board.pause.data["wants"], "nothing is wanted of it that could be left over"
    if away:
        assert await hass.config_entries.async_unload(h.entry.entry_id)
        await settle(hass)
    await h.gw._view_call("automation", "DELETE", "a2")
    await settle(hass)
    await h.gw._view_call("automation", "POST", "a2", {**own, "alias": "Another"})
    await settle(hass)
    eid = h.reg.async_get_entity_id("automation", "automation", "a2")
    await hass.services.async_call("automation", "turn_off", {"entity_id": eid}, blocking=True)
    states, seen = _watch(hass, eid)
    if away:
        assert await hass.config_entries.async_setup(h.entry.entry_id)
        await settle(hass)
    await soon(h)
    assert not h.reader.is_on(eid) and "on" not in states and not seen


# ---------- the note


def test_the_note() -> None:
    cfg = {"alias": "x", "description": "Mine", "initial_state": True}
    m = unfinished.marked(cfg, "a" * 32, ["porch", "attic", "porch"])
    assert m["initial_state"] is False and m["description"].startswith("Mine\n\nFunctions Board is making") and cfg["description"] == "Mine"
    assert unfinished.read(m) == {"of": "a" * 32, "needs": ["porch", "attic"]}
    assert unfinished.read(unfinished.marked({"alias": "x"}, None, [])) == {"of": None, "needs": []}
    assert unfinished.read(cfg) is None and unfinished.read({"description": 3}) is None and unfinished.read(None) is None


async def test_it_says_so_in_home_assistant_and_no_more_once_finished(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    own, _vid, kid = await _part(h, monkeypatch, description="Mine")
    there = await h.gw.config_stored("automation", "a2")
    assert there["description"].startswith("Mine\n\n") and "hasn't finished, so it stays off" in there["description"]
    assert unfinished.read(there) == {"of": kid, "needs": [h.label]}
    assert (await h.switch.restore_kept(kid))["ok"]
    assert await h.gw.config_stored("automation", "a2") == own
    await h.switch.resume(h.label, hold="m")
    assert h.reader.is_on(B)


async def test_a_copy_of_one_not_finished_is_no_more_finished(hass, tmp_path, monkeypatch):
    """Deleted while unfinished: made again from that copy it is what it was, off, and the first copy finishes it."""
    h = await _home(hass, tmp_path)
    own, _vid, kid = await _part(h, monkeypatch)
    second = await _gone(h)
    assert not any(k["part"] for k in h.switch.copies())
    assert (await h.switch.restore_kept(second))["ok"] and h.kept.get(second) is None
    await h.switch.resume(h.label, hold="m")
    await settle(hass)
    await soon(h)
    assert not h.reader.is_on(B) and h.board.pause.unfinished(h.reg.async_get(B))
    assert (await h.switch.restore_kept(kid))["ok"] and h.reader.is_on(B)
    assert await h.gw.config_stored("automation", "a2") == own


async def test_one_not_finished_and_turned_on_by_hand_is_finished_on(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    _own, _vid, kid = await _part(h, monkeypatch)
    await hass.services.async_call("automation", "turn_on", {"entity_id": B}, blocking=True)
    await soon(h)
    assert h.reader.is_on(B)
    assert (await h.switch.restore_kept(kid))["ok"]
    await settle(hass)
    await soon(h)
    assert h.reader.is_on(B) and not h.reader.notes()


async def test_turned_on_by_hand_then_off_it_is_unfinished_again(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await _part(h, monkeypatch)
    await h.switch.resume(h.label, hold="m")
    for on in (True, False):
        await hass.services.async_call("automation", "turn_on" if on else "turn_off", {"entity_id": B}, blocking=True)
        await soon(h)
        assert h.reader.is_on(B) is on and h.board.pause.unfinished(h.reg.async_get(B)) is not on
    assert h.board.pause.data["exempt"] == []


async def test_a_persons_word_does_not_go_over_another_functions_pause(hass, tmp_path, monkeypatch):
    """Turn on asked in Exterior; Porch, which it is in too, is paused."""
    h = await _moved(hass, tmp_path, monkeypatch, "version", "label")
    h.reg.async_update_entity(B, labels={h.label, h.other})
    await settle(hass)
    assert (await h.switch.board_onoff(h.other, "all"))["not"]
    await soon(h)
    assert not h.reader.is_on(B) and "on" not in h.states


@pytest.mark.parametrize("on", [True, False])
async def test_one_disabled_is_finished_too(hass, tmp_path, on):
    """Home Assistant remembers it was switched off in its settings, so never loads it: nothing to wait for."""
    h = await _home(hass, tmp_path)
    cfg = await h.gw.config_stored("automation", "a2")
    if not on:
        await h.gw.action("automation", "turn_off", {"entity_id": B})
    kid = await _gone(h)
    for k, e in list(h.reg.deleted_entities.items()):
        if e.unique_id == "a2":
            h.reg.deleted_entities[k] = attr.evolve(e, disabled_by=er.RegistryEntryDisabler.USER)
    r = await h.switch.restore_kept(kid)
    assert h.reg.async_get(B).disabled_by and await h.gw.config_stored("automation", "a2") == cfg, r


async def test_changed_while_it_is_being_finished_it_is_left(hass, tmp_path, monkeypatch):
    """Someone took the note out between the two saves: theirs stays."""
    h = await _home(hass, tmp_path)
    cfg = await h.gw.config_stored("automation", "a2")
    kid = await _gone(h)
    real = h.gw.config_finish

    async def finish(dom, key, own, first, **kw):
        await h.gw._config_save(dom, key, {**cfg, "mode": "queued"})
        return await real(dom, key, own, first, **kw)

    monkeypatch.setattr(h.gw, "config_finish", finish)
    r = await h.switch.restore_kept(kid)
    assert not r["ok"] and "edited while it was being made again" in r["rows"][0]["why"] and h.kept.get(kid)
    assert (await h.gw.config_stored("automation", "a2"))["mode"] == "queued"


async def test_a_record_of_before_is_dropped(hass, tmp_path):
    h = await _home(hass, tmp_path)
    assert "making" not in _clean({"holds": {}, "wants": {}, "exempt": [], "making": {"a2": {"on": True}}})


async def test_one_no_pause_holds_is_finished_by_its_copy(hass, tmp_path, monkeypatch):
    """Nothing is paused and it was on: made off first all the same, or what is left of it couldn't be told from
    another automation under its id."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    with monkeypatch.context() as m:

        async def refuse(*_a, **_k):
            raise Refused("failed", "Not now")

        m.setattr(h.gw, "entity_update", refuse)
        assert not (await h.switch.restore_kept(kid))["ok"]
    await soon(h)
    assert not h.reader.is_on(B)
    assert (await h.switch.restore_kept(kid))["ok"] and h.reader.is_on(B) and h.kept.get(kid) is None


async def test_loaded_later_than_waited_for_it_still_comes_on(hass, tmp_path, monkeypatch):
    """Home Assistant hasn't loaded its own config within the wait: known to be finished, so it isn't held off."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)

    async def at_once(_key):
        return None

    monkeypatch.setattr(h.board.pause, "landed", at_once)
    await h.switch.restore_kept(kid)
    await settle(hass)
    await soon(h)
    assert h.reader.is_on(B) and not h.reader.notes() and not h.board.pause._whole


async def test_what_a_hand_wanted_of_it_goes_with_the_next_pause(hass, tmp_path, monkeypatch):
    """On by hand during the pause, and paused again: off, and nothing is wanted of it that could outlive it."""
    h = await _home(hass, tmp_path)
    await _part(h, monkeypatch)
    await hass.services.async_call("automation", "turn_on", {"entity_id": B}, blocking=True)
    await soon(h)
    rid = h.reg.async_get(B).id
    assert h.board.pause.data["wants"][rid] == {"on": True}
    await h.switch.pause(h.label, hold="again")
    assert not h.reader.is_on(B) and rid not in h.board.pause.data["wants"] and not h.board.pause.data["exempt"]


async def test_a_reading_waits_for_one_being_loaded_again(hass, tmp_path, monkeypatch):
    """Home Assistant takes an automation off and puts it back each time it is saved: read in that moment, it isn't
    "not loaded"."""
    h = await _home(hass, tmp_path)
    real, asked = h.reader.live_config, []

    def live(dom, eid):
        if eid == B and len(asked) < 3:
            asked.append(eid)
            return None
        return real(dom, eid)

    monkeypatch.setattr(h.reader, "live_config", live)
    assert B in (await h.switch.now(h.label))["items"] and len(asked) == 3
