"""(0.38.0rc17) The outside recheck of 0.38.0rc16 (R16-01 to R16-03): its probes, held to what rc17 does, and the cases
beside them. What is known of one being made has one writer and one way to change: what it needs only grows until it is
given, what is written is what is gone by, and what a kept copy made goes with what it made."""

from __future__ import annotations

import asyncio

from homeassistant.exceptions import HomeAssistantError
import pytest
from pytest_homeassistant.common import flush_store

from custom_components.functions_board import _load_pause, putback
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.kept import KeptItems
from custom_components.functions_board.storage import WriteFailed

from fb_home import edit_auto, soon, waiting
from test_blueprint_versions import _apply
from test_blueprints import settle
from test_entities import _home
from test_putback import _snap, _ticks
from test_rc13_recheck import _event_auto, _watch
from test_rc14_recheck import _gone, _restore, _second_save_fails
from test_rc15_recheck import _moved, _refuse_label

B = "automation.porch_off"


async def _put_back(h, kind):
    """One row of the snapshot. → it"""
    steps = putback.public(await h.board.putback.plan(h.item))
    [row] = (await h.board.putback.apply(h.item, _ticks(steps, [f"{kind}:{B}"])))["rows"]
    await settle(h.hass)
    await soon(h)
    return row


async def _again(h):
    """From what is on the disk, its own writes done (nothing written for the test's sake)."""
    p = h.board.pause
    await flush_store(p.store.store)
    await _load_pause(h.hass, h.board)
    await p._reconcile_alone()
    await settle(h.hass)


# ---------- R16-01: a step that says nothing of its labels frees nothing


@pytest.mark.parametrize("first", ["write", "label"])
async def test_its_config_alone_put_back_it_still_waits_for_its_label(hass, tmp_path, monkeypatch, first):
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", first)
    if first == "label":
        await edit_auto(h, "a2", mode="queued")  # (so that there is a config to put back)
        await settle(hass)
    row = await _put_back(h, "automation")
    assert row["state"] == "done" and "it doesn't have the label Porch" in row["why"]
    await h.switch.pause(h.label, hold="another")
    await h.switch.resume(h.other)
    await _again(h)
    await h.switch.resume(h.label)
    await soon(h)
    assert "on" not in h.states and not h.seen and h.board.pause.unfinished(h.reg.async_get(B))
    row = await _put_back(h, "entity")
    assert row["state"] == "done" and not row["why"] and h.reader.is_on(B) and h.board.pause.data["making"] == {}


@pytest.mark.parametrize("written", [False, True])
async def test_a_retry_that_fails_frees_nothing(hass, tmp_path, monkeypatch, written):
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    await edit_auto(h, "a2", mode="queued")
    await settle(hass)
    real = h.gw._config_save

    async def refuse(dom, key, cfg):
        if written:
            await real(dom, key, cfg)
        raise Refused("failed", "Not now")

    with monkeypatch.context() as m:
        m.setattr(h.gw, "_config_save", refuse)
        assert (await _put_back(h, "automation"))["state"] == "not"
    await h.switch.pause(h.label, hold="inspection")
    await soon(h)
    assert "on" not in h.states and not h.seen


async def test_a_config_that_says_to_come_on_is_refused_for_the_function_it_waits_for(hass, tmp_path, monkeypatch):
    """It isn't in Porch yet, and Porch is paused: its config alone could turn it on."""
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    p = h.board.pause
    assert p.loading("a2", {"initial_state": True})["held_by"] == [h.label]
    assert p.loading("a2", {"initial_state": True}, [h.other])["how"] == "as it is", "made over for another function"


async def test_whoever_has_all_of_it_finishes_it(hass, tmp_path, monkeypatch):
    """Made for Porch and left without its label; a version of Exterior, which it is in, has it: finished, as that has it."""
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    vid = (await h.switch.save(h.other, "Out"))["id"]
    # (saved while it is off, so off is what that version has; here it is one that has it on)
    snap = (await h.board.versions.async_get(h.other, vid))["snapshot"]
    assert snap["items"][B]["on"] is False
    snap["items"][B]["on"] = True
    dry = await _apply_to(h, h.other, vid, dry_run=True)
    assert dry["refused"] is None and dry["would"]["turn_on"] == ["Porch off"]
    assert (await _apply_to(h, h.other, vid))["made_active"]
    await soon(h)
    assert h.reader.is_on(B) and h.board.pause.data["making"] == {}


async def _apply_to(h, label, vid, **kw):
    from test_entities import _call  # noqa: PLC0415
    return await _call(h.hass, "functions_board", "make_version_active", {"function": label, "version": vid, **kw}, response=True)


async def test_a_second_function_it_could_not_be_put_in_is_waited_for_too(hass, tmp_path, monkeypatch):
    """Left without Porch's label, then a version of Exterior made while it is in neither: it needs both."""
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    vid = (await h.switch.save(h.other, "Out"))["id"]
    h.reg.async_update_entity(B, labels=set())
    await settle(hass)
    with monkeypatch.context() as m:
        _refuse_label(h, m, h.other)
        with pytest.raises(HomeAssistantError, match="Exterior"):
            await _apply_to(h, h.other, vid)
    await h.switch.resume(h.label)
    h.reg.async_update_entity(B, labels={h.label})
    await settle(hass)
    await soon(h)
    assert h.board.pause.data["making"]["a2"]["needs"] == [h.label, h.other] and h.board.pause.unfinished(h.reg.async_get(B))
    h.reg.async_update_entity(B, labels={h.label, h.other})
    await settle(hass)
    await soon(h)
    assert h.board.pause.data["making"] == {}


async def test_given_the_labels_it_is_to_have_it_waits_for_no_other(hass, tmp_path, monkeypatch):
    """Made for Porch, and its settings put back from a snapshot that has it in Exterior: that is whose it is."""
    h = await _moved(hass, tmp_path, monkeypatch, "version", "label")
    p = h.board.pause
    h.reg.async_update_entity(B, labels={h.other})
    h.item = await _snap(h)
    h.reg.async_update_entity(B, name="Other name")
    await settle(hass)
    assert p.unfinished(h.reg.async_get(B))
    row = await _put_back(h, "entity")
    assert row["state"] == "done" and p.data["making"] == {} and h.reader.is_on(B)


async def test_a_function_it_could_not_be_put_in_is_waited_for_though_its_config_is_as_saved(hass, tmp_path, monkeypatch):
    """No config to save, so nothing else notes the label it was to have."""
    h = await _moved(hass, tmp_path, monkeypatch, "version", "label")
    p = h.board.pause
    p.data["making"]["a2"]["needs"] = ["gone"]
    p.data["making"]["a2"]["staged"] = True
    with monkeypatch.context() as m:
        _refuse_label(h, m, h.label)
        with pytest.raises(HomeAssistantError, match="Not that label"):
            await _apply(h, h.item)
    assert h.label in p.data["making"]["a2"]["needs"]


# ---------- R16-02: what is on the disk is what is so


@pytest.mark.parametrize("source", ["kept", "version"])
async def test_one_restored_off_then_turned_on_is_on_after_a_restart(hass, tmp_path, source):
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    vid = (await h.switch.save(h.label, "Night"))["id"]
    kid = await _gone(h)
    await _restore(h, source, kid if source == "kept" else vid)
    await settle(hass)
    await soon(h)
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    await settle(hass)
    await asyncio.sleep(0.05)  # (finished is written at once, not a second later)
    assert h.board.pause.store.store._data is None, "nothing is left to be written"
    await _again(h)
    assert h.reader.is_on(B) and h.board.pause.data["making"] == {}


async def test_nothing_made_leaves_nothing_on_the_disk(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    await h.switch.pause(h.label, hold="m")
    with monkeypatch.context() as m:

        async def refuse(*_a):
            raise Refused("invalid", "Not like that")

        m.setattr(h.gw, "_config_save", refuse)
        assert not (await h.switch.restore_kept(kid))["ok"]
    await flush_store(h.board.pause.store.store)
    await _load_pause(hass, h.board)
    assert h.board.pause.data["making"] == {} and h.switch.holds(h.label) == ["m"]


async def test_the_write_ahead_is_what_is_gone_by(hass, tmp_path):
    """Back to just how things were before it: a change all the same, and written."""
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await p.begin("zz", [], off=False, of=None)
    p.not_made("zz")
    assert p.store.store._data is not None
    await flush_store(p.store.store)
    await p.async_load()
    assert p.data["making"] == {}


async def test_a_save_that_could_not_be_noted_is_written_by_the_next(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await flush_store(p.store.store)
    before = p._kept
    with monkeypatch.context() as m:

        async def full(_data):
            raise WriteFailed("no room")

        m.setattr(p.store, "save_now", full)
        with pytest.raises(Refused):
            await p.begin("zz", [], off=False, of=None)
    assert p.data["making"] == {} and p._kept != before
    p._save()
    assert p._kept == before and p.store.store._data is not None, "what the disk has can't be told, so it is written"


async def test_one_begun_that_is_not_there_is_let_go(hass, tmp_path, monkeypatch):
    """Stopped before its first write, or deleted while nobody listened."""
    h = await _home(hass, tmp_path)
    p = h.board.pause
    await p.begin("never", [h.label], off=False, of="k")
    await p._reconcile_alone()
    assert p.data["making"] == {}
    # one whose config is there and that isn't loaded yet is still being made
    await p.begin("a9", [], off=False, of="k")

    async def stored(_dom, _key):
        return {"alias": "x"}

    monkeypatch.setattr(h.gw, "config_stored", stored)
    await p._reconcile_alone()
    assert list(p.data["making"]) == ["a9"]


# ---------- R16-03: what a copy made goes with it


@pytest.mark.parametrize("by", ["version", "hand"])
async def test_an_old_copy_never_claims_the_one_made_after(hass, tmp_path, monkeypatch, by):
    """The very same automation, made again by someone else after what the copy had half made was deleted."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    cfg = await h.gw.config_stored("automation", "a2")
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    vid = (await h.switch.save(h.label, "Night"))["id"]
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    kid = await _gone(h)
    await h.switch.pause(h.label, hold="maintenance")
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        assert not (await h.switch.restore_kept(kid))["ok"]
    [listed] = [k for k in h.kept.list() if k["id"] == kid]
    assert listed["part"]
    h.reg.async_update_entity(B, new_entity_id="automation.renamed")
    await h.gw._view_call("automation", "DELETE", "a2")
    await settle(hass)
    [listed] = [k for k in h.kept.list() if k["id"] == kid]
    assert not listed["part"]
    again = KeptItems(hass)  # (and on the disk)
    await again.async_load()
    assert again.get(kid)["made"] is None
    await h.switch.resume(h.label, hold="maintenance")
    if by == "version":
        await _apply(h, vid)
    else:
        await h.gw._config_save("automation", "a2", cfg)
        await settle(hass)
        await h.gw.action("automation", "turn_off", {"entity_id": h.reg.async_get_entity_id("automation", "automation", "a2")})
    await settle(hass)
    await soon(h)
    eid = h.reg.async_get_entity_id("automation", "automation", "a2")
    states, seen = _watch(hass, eid)
    with pytest.raises(Refused, match="Something is there under its id again"):
        await h.switch.restore_kept(kid)
    await soon(h)
    assert not h.reader.is_on(eid) and not states and not seen and h.kept.get(kid)


async def test_a_copy_whose_state_alone_failed_is_still_finished(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    real = h.gw.action
    await h.gw.action("automation", "turn_off", {"entity_id": "automation.porch_on"})

    async def refuse(dom, svc, data, *a, **k):
        if B in data["entity_id"]:
            raise Refused("failed", "Not now")
        return await real(dom, svc, data, *a, **k)

    rec = h.kept.get(kid)
    rec["on"] = False
    with monkeypatch.context() as m:
        m.setattr(h.gw, "action", refuse)
        await h.gw._config_save("automation", "other", {"alias": "Other", "triggers": [], "actions": []})
        await settle(hass)
        m.setattr(h.switch.pauses, "loading", lambda *_a, **_k: {"how": "as it is", "why": None, "held_by": [], "brief": False})
        assert not (await h.switch.restore_kept(kid))["ok"]
    # another one deleted meanwhile is nothing to it
    await h.gw._view_call("automation", "DELETE", "other")
    await settle(hass)
    assert h.kept.get(kid)["made"]["unique_id"] == "a2"
    assert (await h.switch.restore_kept(kid))["ok"] and not h.reader.is_on(B)


async def test_what_nobody_knows_to_be_the_copys_is_not_gone_over(hass, tmp_path, monkeypatch):
    """Deleted and made by someone else while the integration wasn't there to hear it: off by its own config, and not
    known to be half made by this copy."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    await h.switch.pause(h.label)
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        assert not (await h.switch.restore_kept(kid))["ok"]
    h.board.pause.not_made("a2")
    with pytest.raises(Refused, match="its config was changed since"):
        await h.switch.restore_kept(kid)
    assert h.kept.get(kid) and (await h.gw.config_stored("automation", "a2"))["initial_state"] is False
