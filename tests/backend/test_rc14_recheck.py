"""(0.38.0rc15) The outside recheck of 0.38.0rc14 (R14-01 to R14-05): its probes, held to what rc15 does, and the cases
beside them. One rule says how an automation about to be saved is loaded (pause.loading): the gateway, a switch's
refusals and its dry run ask it, and it knows whose one made again will be: Home Assistant gives it back its labels."""

from __future__ import annotations

from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
import pytest

from custom_components.functions_board import SIGNAL_UPDATED, putback
from custom_components.functions_board.gateway import Refused

from fb_home import edit_auto, soon, waiting
from test_blueprint_versions import _apply
from test_blueprints import settle
from test_entities import _home, _look
from test_putback import _snap, _ticks
from test_rc13_recheck import _event_auto, _exterior, _watch

A, B = "automation.porch_on", "automation.porch_off"


async def _restore(h, source, item):
    if source == "kept":
        return await h.switch.restore_kept(item)
    if source == "snapshot":
        steps = putback.public(await h.board.putback.plan(item))
        return await h.board.putback.apply(item, _ticks(steps, [s["key"] for s in steps if B in s["key"]]))
    return await _apply(h, item)


def _second_save_fails(h, m, *, written=False):
    """Home Assistant refuses the second save of a2 (written: it kept it all the same). What each save said to start as."""
    real, saves = h.gw._config_save, []

    async def save(dom, key, cfg):
        if str(key) == "a2":
            saves.append(cfg.get("initial_state"))
            if len(saves) == 2:
                if written:
                    await real(dom, key, cfg)
                raise Refused("failed", "The second save failed")
        return await real(dom, key, cfg)

    m.setattr(h.gw, "_config_save", save)
    return saves


async def _gone(h, label=None):
    kid = (await h.switch.delete_item(B, cause="item", label=label or h.label))["kept"]
    await settle(h.hass)
    return kid


# ---------- R14-01: whose it is, as Home Assistant remembers it


@pytest.mark.parametrize("initial", [None, True])
async def test_a_config_put_back_without_its_settings_never_comes_on_held(hass, tmp_path, initial):
    h = await _home(hass, tmp_path)
    await _event_auto(h, **({} if initial is None else {"initial_state": initial}))
    sid = await _snap(h)
    await _gone(h)
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    steps = putback.public(await h.board.putback.plan(sid))
    [row] = (await h.board.putback.apply(sid, _ticks(steps, [f"automation:{B}"])))["rows"]
    await settle(hass)
    await soon(h)
    assert not seen and "on" not in states
    if initial:
        assert row["state"] == "not" and "resume Porch first" in row["why"] and h.reg.async_get(B) is None
        return
    assert row["state"] == "done" and B in waiting(h) and "initial_state" not in await h.gw.config_stored("automation", "a2")
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)


@pytest.mark.parametrize("initial", [None, True])
async def test_a_version_makes_one_that_another_paused_function_had(hass, tmp_path, initial):
    h = await _home(hass, tmp_path)
    await _event_auto(h, **({} if initial is None else {"initial_state": initial}))
    vid = (await h.switch.save(h.label, "Day"))["id"]
    other = await _exterior(h)
    await _gone(h, other)
    await h.switch.pause(other, hold="maintenance")
    states, seen = _watch(hass, B)
    dry = await _apply(h, vid, dry_run=True)
    if initial:
        assert "resume Exterior first" in dry["refused"]
        with pytest.raises(HomeAssistantError, match="resume Exterior first"):
            await _apply(h, vid)
        assert h.reg.async_get(B) is None
    else:
        w = dry["would"]
        assert dry["refused"] is None and w["turn_on"] == [] and [(x["entity_id"], x["function"]) for x in w["held_elsewhere"]] == [(B, "Exterior")]
        r = await _apply(h, vid)
        assert [x["entity_id"] for x in r["held_elsewhere"]] == [B]
        assert h.reg.async_get(B).labels == {h.label, other}
    await settle(hass)
    await soon(h)
    assert not seen and "on" not in states and h.switch.holds(other) == ["maintenance"]


async def test_one_that_took_the_entity_id_is_not_who_had_it(hass, tmp_path):
    """What Home Assistant remembers goes by who it was: another given its entity id is made as it comes, and is on."""
    h = await _home(hass, tmp_path)
    await _gone(h)
    await h.switch.pause(h.label, hold="maintenance")
    cfg = {"id": "new", "alias": "Porch off", "triggers": [], "actions": []}
    assert h.board.pause.loading("new", {**cfg, "initial_state": True})["how"] == "as it is"
    assert h.board.pause.loading("a2", {**cfg, "initial_state": True})["held_by"] == [h.label]
    await h.gw.config_save("automation", "new", cfg)
    await settle(hass)
    await soon(h)
    e = h.reg.async_get(B)
    assert e.unique_id == "new" and h.reader.is_on(B), "held by nothing: on, as a new one is"


async def test_what_cannot_be_told_is_anyones(hass, tmp_path, monkeypatch):
    """A Home Assistant that no longer says what it remembers: what would come on is refused, the rest is made off."""
    h = await _home(hass, tmp_path)
    await h.switch.pause(h.label, hold="maintenance")
    with monkeypatch.context() as m:
        m.setattr(er.async_get(hass), "deleted_entities", None)
        assert h.reader.remembered("automation", "gone") is None
        assert h.board.pause.loading("gone", {"initial_state": True}) == {"how": "refused", "why": "initial_state", "held_by": [h.label], "brief": False}
        assert h.board.pause.loading("gone", {})["how"] == "off"
    await h.switch.resume(h.label)
    assert h.board.pause.loading("gone", {"initial_state": True})["how"] == "as it is"


async def test_one_remembered_disabled_is_made_as_it_is(hass, tmp_path):
    h = await _home(hass, tmp_path)
    h.reg.async_update_entity(B, disabled_by=er.RegistryEntryDisabler.USER)
    await settle(hass)
    h.reg.async_remove(B)
    await h.switch.pause(h.label)
    assert h.reader.remembered("automation", "a2") == ({h.label}, True)
    assert h.board.pause.loading("a2", {"initial_state": True})["how"] == "as it is"


@pytest.mark.parametrize("on", [True, False])
async def test_one_no_pause_holds_is_made_as_home_assistant_would(hass, tmp_path, on):
    """What isn't held after all is on or off as it was when it was deleted, as without any pause."""
    h = await _home(hass, tmp_path)
    other = await _exterior(h)
    sid = await _snap(h)
    if not on:
        await h.gw.action("automation", "turn_off", {"entity_id": B})
    await _gone(h, other)
    await h.switch.pause(h.label, hold="maintenance")
    steps = putback.public(await h.board.putback.plan(sid))
    [row] = (await h.board.putback.apply(sid, _ticks(steps, [f"automation:{B}"])))["rows"]
    await settle(hass)
    await soon(h)
    assert row["state"] == "done", row
    assert h.reader.is_on(B) is on and not h.board.pause.want(h.reg.async_get(B).id)


# ---------- R14-02: made, and its own config not saved yet


@pytest.mark.parametrize("written", [False, True])
@pytest.mark.parametrize("source", ["kept", "snapshot", "version"])
async def test_a_second_save_that_fails_is_finished_by_trying_again(hass, tmp_path, monkeypatch, source, written):
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    sid = await _snap(h)
    vid = (await h.switch.save(h.label, "Day"))["id"]
    kid = await _gone(h)
    item = {"kept": kid, "snapshot": sid, "version": vid}[source]
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    with monkeypatch.context() as m:
        saves = _second_save_fails(h, m, written=written)
        if written:  # (rc18: said to have failed, and kept all the same: looked at, so it is done)
            await _restore(h, source, item)
        elif source == "version":
            with pytest.raises(HomeAssistantError, match="its own config isn't saved yet"):
                await _restore(h, source, item)
        else:
            rows = (await _restore(h, source, item))["rows"]
            assert "its own config isn't saved yet" in "".join(r["why"] for r in rows)
    assert saves == [False, None]
    await settle(hass)
    if source == "kept":
        assert bool(h.kept.get(kid)) is not written and [k["part"] for k in h.switch.copies()] == ([] if written else [True])
    if not written:
        await _restore(h, source, item)
    await settle(hass)
    await soon(h)
    assert "initial_state" not in await h.gw.config_stored("automation", "a2")
    assert not seen and "on" not in states and h.label in h.reg.async_get(B).labels
    if source != "kept":
        return
    assert h.kept.get(kid) is None
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)
    await edit_auto(h, "a2", mode="queued")
    await settle(hass)
    assert h.reader.is_on(B), "an edit since loads it as it was"


async def test_a_copy_half_made_gets_its_settings_too(hass, tmp_path, monkeypatch):
    """... those Home Assistant had forgotten and refuses to set at first, and it is renamed meanwhile."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    er.async_get(hass).deleted_entities.clear()
    await h.switch.pause(h.label, hold="maintenance")
    with monkeypatch.context() as m:

        async def refuse(*_a, **_k):
            raise Refused("failed", "Not now")

        m.setattr(h.gw, "entity_update", refuse)
        r = await h.switch.restore_kept(kid)
        assert r["ok"] is False and "its settings weren't put back yet" in r["rows"][0]["why"]
    [eid] = [e.entity_id for e in h.reg.entities.values() if e.unique_id == "a2" and e.platform == "automation"]
    assert h.label not in h.reg.async_get(eid).labels
    h.reg.async_update_entity(eid, new_entity_id="automation.renamed")
    await settle(hass)
    r = await h.switch.restore_kept(kid)
    await soon(h)
    assert r["ok"] and r["entity_id"] == "automation.renamed" and h.kept.get(kid) is None
    assert h.label in h.reg.async_get("automation.renamed").labels and h.reader.is_on("automation.renamed") is False
    assert "initial_state" not in await h.gw.config_stored("automation", "a2")


async def test_a_copy_half_made_never_goes_over_an_edit(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    await h.switch.pause(h.label, hold="maintenance")
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        await h.switch.restore_kept(kid)
    await edit_auto(h, "a2", mode="queued")
    with pytest.raises(Refused, match="its config was changed since"):
        await h.switch.restore_kept(kid)
    assert h.kept.get(kid) is not None and (await h.gw.config_stored("automation", "a2"))["mode"] == "queued"


# ---------- R14-03: two of one name


@pytest.mark.parametrize("risky", ["a1", "a2"])
async def test_two_of_one_name_are_two(hass, tmp_path, risky):
    h = await _home(hass, tmp_path)
    await edit_auto(h, risky, initial_state=True)
    for eid in (A, B):
        h.reg.async_update_entity(eid, name="Patio")
    await h.gw.action("automation", "turn_off", {"entity_id": A if risky == "a2" else B})
    await _look(h)
    vid = (await h.switch.save(h.label, "Day"))["id"]
    for eid in (A, B):
        await h.switch.delete_item(eid, cause="item", label=h.label)
    await settle(hass)
    dry = await _apply(h, vid, dry_run=True)
    on, off = (A, B) if risky == "a1" else (B, A)
    assert dry["refused"] is None and dry["would"]["turn_on"] == [f"Patio ({on})"] and dry["would"]["turn_off"] == [f"Patio ({off})"]
    await h.switch.pause(h.label, hold="maintenance")
    dry = await _apply(h, vid, dry_run=True)
    assert dry["refused"].startswith(f"Patio ({on}) would come on")
    assert dry["would"]["turn_on"] == [] and dry["would"]["wait_for_resume_ids"] == [on]
    with pytest.raises(HomeAssistantError, match="nothing was changed"):
        await _apply(h, vid)
    assert h.reg.async_get(A) is None and h.reg.async_get(B) is None


# ---------- R14-04: off in the version, and its own config says to come on


async def test_a_dry_run_says_what_comes_on_for_a_moment(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _event_auto(h, initial_state=True)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    vid = (await h.switch.save(h.label, "Night"))["id"]
    assert (await _apply(h, vid, dry_run=True))["would"]["on_for_a_moment"] == [], "nothing to save, so nothing is loaded"
    await _gone(h)
    name = "Porch off"
    assert (await _apply(h, vid, dry_run=True))["would"]["on_for_a_moment"] == [name]
    r = await _apply(h, vid)
    await settle(hass)
    assert r["made_active"] and not h.reader.is_on(B)


# ---------- R14-05: asked for, and not switched


async def test_the_pause_switch_says_what_was_not_switched(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    eid = next(e.entity_id for e in h.reg.entities.values() if e.domain == "switch" and e.unique_id.endswith("pause"))

    def said():
        h.hub.refresh()
        return hass.states.get(eid).attributes["not_switched"]

    await h.switch.pause(h.label)
    assert said() == []
    real = h.gw.action

    async def refuse(dom, svc, data, *a, **k):
        if svc == "turn_on" and B in data["entity_id"]:
            raise Refused("failed", "Not now")
        return await real(dom, svc, data, *a, **k)

    told = []
    async_dispatcher_connect(hass, SIGNAL_UPDATED, callback(lambda change: told.append(change)))
    with monkeypatch.context() as m:
        m.setattr(h.gw, "action", refuse)
        await h.switch.resume(h.label)
        assert said() == [{"entity_id": B, "to": "on", "why": "Not now", "again": True}]
        told.clear()
        await soon(h)
        assert said() == [{"entity_id": B, "to": "on", "why": "Not now", "again": False}] and {"what": "pause"} in told
    await h.switch.resume(h.label)
    assert h.reader.is_on(B) and said() == []
