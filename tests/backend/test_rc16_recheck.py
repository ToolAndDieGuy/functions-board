"""(0.38.0rc17) The outside recheck of 0.38.0rc16 (R16-01 to R16-03): its probes, held to what rc17 does, and the cases
beside them. What is known of one being made has one writer and one way to change: what it needs only grows until it is
given, what is written is what is gone by, and what a kept copy made goes with what it made."""

from __future__ import annotations


import pytest
from pytest_homeassistant.common import flush_store

from custom_components.functions_board import _load_pause, putback, unfinished
from custom_components.functions_board.gateway import Refused

from fb_home import edit_auto, soon
from test_blueprint_versions import _apply
from test_blueprints import settle
from test_entities import _home
from test_putback import _ticks
from test_rc13_recheck import _event_auto, _watch
from test_rc14_recheck import _gone, _restore, _second_save_fails
from test_rc15_recheck import _moved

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


async def test_its_config_alone_put_back_it_still_waits_for_its_label(hass, tmp_path, monkeypatch):
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    row = await _put_back(h, "automation")
    assert row["state"] == "not" and "it is made for Porch, and doesn't have that label yet" in row["why"]
    await h.switch.pause(h.label, hold="another")
    await h.switch.resume(h.other)
    await _again(h)
    await h.switch.resume(h.label)
    await soon(h)
    assert "on" not in h.states and not h.seen and h.board.pause.unfinished(h.reg.async_get(B))
    row = await _put_back(h, "entity")
    assert row["state"] == "done" and not h.reader.is_on(B)
    row = await _put_back(h, "automation")
    assert row["state"] == "done" and not row["why"] and h.reader.is_on(B) and not h.reader.notes()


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
    # (saved while it is off and not finished, so that is what that version has: on and off as it is, made active, too)
    snap = (await h.board.versions.async_get(h.other, vid))["snapshot"]
    assert snap["items"][B]["on"] is False and unfinished.read(snap["items"][B]["cfg"])
    snap["items"][B]["on"] = True
    dry = await _apply_to(h, h.other, vid, dry_run=True)
    assert dry["would"]["turn_on"] == []
    # here it is one that has it whole, and on
    snap["items"][B]["cfg"] = {k: v for k, v in snap["items"][B]["cfg"].items() if k not in ("description", "initial_state")}
    dry = await _apply_to(h, h.other, vid, dry_run=True)
    assert dry["refused"] is None and dry["would"]["turn_on"] == ["Porch off"]
    assert (await _apply_to(h, h.other, vid))["made_active"]
    await soon(h)
    assert h.reader.is_on(B) and not h.reader.notes()


async def _apply_to(h, label, vid, **kw):
    from test_entities import _call  # noqa: PLC0415
    return await _call(h.hass, "functions_board", "make_version_active", {"function": label, "version": vid, **kw}, response=True)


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
    await _again(h)
    assert h.reader.is_on(B) and not h.reader.notes()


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
    [listed] = [k for k in h.switch.copies() if k["id"] == kid]
    assert listed["part"]
    h.reg.async_update_entity(B, new_entity_id="automation.renamed")
    await h.gw._view_call("automation", "DELETE", "a2")
    await settle(hass)
    [listed] = [k for k in h.switch.copies() if k["id"] == kid]
    assert not listed["part"]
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


