"""(0.38.0rc16) The outside recheck of 0.38.0rc15 (R15-01 to R15-05): its probes, held to what rc16 does, and the cases
beside them. An automation made again off is known as unfinished (pause.py, `making`) from before the first write until
it has its own config and the labels it was made for: it stays off till then, whatever fails and whoever holds what, and
which kept copy it came from is written down, never guessed from what it looks like."""

from __future__ import annotations

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import area_registry as ar, category_registry as cr, entity_registry as er, label_registry as lr
import pytest
from pytest_homeassistant.common import flush_store

from custom_components.functions_board import pause, putback
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.storage import WriteFailed

from fb_home import edit_auto, soon, waiting
from test_blueprint_versions import _apply
from test_blueprints import settle
from test_entities import _home, _look
from test_putback import _snap, _ticks
from test_rc13_recheck import _event_auto, _exterior, _watch
from test_rc14_recheck import _gone, _restore, _second_save_fails

A, B = "automation.porch_on", "automation.porch_off"


def _refuse_label(h, m, label):
    """Home Assistant refuses to give B this label, whichever way it is asked."""
    update, relabel = h.gw.entity_update, h.gw.relabel

    async def upd(eid, fields, *a, **kw):
        if eid == B and label in fields.get("labels", []):
            raise Refused("failed", "Not that label")
        return await update(eid, fields, *a, **kw)

    async def rel(kind, eid, *a, **kw):
        if eid == B and label in kw.get("add", []):
            raise Refused("failed", "Not that label")
        return await relabel(kind, eid, *a, **kw)

    m.setattr(h.gw, "entity_update", upd)
    m.setattr(h.gw, "relabel", rel)


async def _said(h, source, item):
    """Restored, and what was said of it."""
    try:
        r = await _restore(h, source, item)
        return "; ".join(x["why"] for x in r.get("rows", []))
    except HomeAssistantError as err:
        return str(err)


# ---------- R15-01: a restore that fails part way leaves it off, in whatever function it is by then


async def _moved(hass, tmp_path, monkeypatch, source, step):
    """Saved in Porch, moved to Exterior and deleted there; Porch paused; put back, and one step refused."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    item = {"snapshot": await _snap(h), "version": (await h.switch.save(h.label, "Day"))["id"]}.get(source)
    other = await _exterior(h)
    kid = await _gone(h, other if source != "kept" else h.label)
    await h.switch.pause(h.label, hold="maintenance")
    h.item, h.other, h.kid = item or kid, other, kid
    h.states, h.seen = _watch(hass, B)
    with monkeypatch.context() as m:
        if step == "write":
            _second_save_fails(h, m)
        else:
            _refuse_label(h, m, h.label)
        h.said = await _said(h, source, h.item)
    await settle(hass)
    await soon(h)
    return h


@pytest.mark.parametrize("step", ["write", "label"])
@pytest.mark.parametrize("source", ["snapshot", "version"])
async def test_what_fails_part_way_stays_off(hass, tmp_path, monkeypatch, source, step):
    h = await _moved(hass, tmp_path, monkeypatch, source, step)
    assert "stays off until it is finished" in h.said
    assert "on" not in h.states and not h.seen and h.reg.async_get(B).labels == {h.other}
    # nothing else that happens finishes it: another function's pause, its own Resume, a restart
    await h.switch.pause(h.other, hold="x")
    await h.switch.resume(h.other, hold="x")
    await h.switch.resume(h.label, hold="maintenance")
    p = h.board.pause
    await flush_store(p.store.store)
    await p.async_load()
    await soon(h)
    assert "on" not in h.states and p.unfinished(h.reg.async_get(B))
    # trying again does what's left, and with nothing holding it any more it comes on
    await _restore(h, source, h.item)
    await settle(hass)
    await soon(h)
    assert h.reader.is_on(B) and h.label in h.reg.async_get(B).labels and p.data["making"] == {} == p.data["wants"]


async def test_tried_again_during_the_pause_it_waits_for_the_end(hass, tmp_path, monkeypatch):
    h = await _moved(hass, tmp_path, monkeypatch, "version", "label")
    await _restore(h, "version", h.item)
    await settle(hass)
    await soon(h)
    assert "on" not in h.states and B in waiting(h) and h.board.pause.data["making"] == {}
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)


async def test_a_label_put_on_by_hand_finishes_it(hass, tmp_path, monkeypatch):
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    await h.switch.resume(h.label, hold="maintenance")
    await soon(h)
    assert not h.reader.is_on(B)
    h.reg.async_update_entity(B, labels={h.label})
    await settle(hass)
    await soon(h)
    assert h.reader.is_on(B)


async def test_a_label_deleted_is_needed_no_more(hass, tmp_path, monkeypatch):
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    lr.async_get(hass).async_delete(h.label)
    await settle(hass)
    await soon(h)
    assert h.reader.is_on(B) and h.board.pause.data["making"] == {}


@pytest.mark.parametrize("how", ["hand", "board"])
async def test_a_person_turns_an_unfinished_one_on(hass, tmp_path, monkeypatch, how):
    h = await _moved(hass, tmp_path, monkeypatch, "version", "label")
    if how == "hand":
        await hass.services.async_call("automation", "turn_on", {"entity_id": B}, blocking=True)
    else:
        assert not (await h.switch.board_onoff(h.other, "all"))["not"]
    await settle(hass)
    await soon(h)
    assert h.reader.is_on(B)


async def test_home_assistant_does_not_turn_an_unfinished_one_on(hass, tmp_path, monkeypatch):
    """A version asked for by Home Assistant that has it on: said as not done, with why, and off."""
    h = await _moved(hass, tmp_path, monkeypatch, "snapshot", "label")
    dec = await h.board.pause.decided(h.other, {B: True}, attended=False)
    assert dec["failed"] == [B] and "stays off until it is finished" in dec["why"] and not h.reader.is_on(B)
    view = h.board.pause.unswitched(h.other)
    assert [(x["entity_id"], x["to"], x["again"]) for x in view] == [(B, "on", False)] and "stays off" in view[0]["why"]


async def test_one_that_is_there_is_not_turned_on_where_its_label_failed(hass, tmp_path, monkeypatch):
    """Not made again, only put back in the function: a version that has it on leaves it off all the same."""
    h = await _home(hass, tmp_path)
    vid = (await h.switch.save(h.label, "Day"))["id"]
    await _exterior(h)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    await h.switch.pause(h.label, hold="maintenance")
    with monkeypatch.context() as m:
        _refuse_label(h, m, h.label)
        with pytest.raises(HomeAssistantError, match="Not that label"):
            await _apply(h, vid)
    await soon(h)
    assert not h.reader.is_on(B)


@pytest.mark.parametrize("written", [False, True])
@pytest.mark.parametrize("source", ["kept", "version", "snapshot"])
async def test_forgotten_and_cut_short_it_stays_off(hass, tmp_path, monkeypatch, source, written):
    """Home Assistant doesn't remember whose it was, and the second save fails."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    sid, vid = await _snap(h), (await h.switch.save(h.label, "Day"))["id"]
    kid = await _gone(h)
    item = {"kept": kid, "snapshot": sid, "version": vid}[source]
    h.reg.deleted_entities.clear()
    await h.switch.pause(h.label, hold="maintenance")
    states, seen = _watch(hass, B)
    with monkeypatch.context() as m:
        _second_save_fails(h, m, written=written)
        await _said(h, source, item)
    await settle(hass)
    await soon(h)
    assert "on" not in states and not seen and h.board.pause.unfinished(h.reg.async_get(B))
    await _restore(h, source, item)
    await settle(hass)
    await soon(h)
    assert "on" not in states and h.label in h.reg.async_get(B).labels and h.board.pause.data["making"] == {}
    await h.switch.resume(h.label, hold="maintenance")
    assert h.reader.is_on(B)


async def test_one_with_a_borrowed_config_stays_off_though_nothing_holds_it(hass, tmp_path, monkeypatch):
    """Its config alone was put back, so no label is waited for; its own one still isn't saved when the pause ends."""
    h = await _home(hass, tmp_path)
    sid = await _snap(h)
    await _gone(h)
    await h.switch.pause(h.label)
    key = f"automation:{B}"
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        [row] = (await h.board.putback.apply(sid, _ticks(putback.public(await h.board.putback.plan(sid)), [key])))["rows"]
    assert row["state"] == "not"
    await h.switch.resume(h.label)
    await soon(h)
    assert not h.reader.is_on(B)
    [row] = (await h.board.putback.apply(sid, _ticks(putback.public(await h.board.putback.plan(sid)), [key])))["rows"]
    await settle(hass)
    await soon(h)
    assert row["state"] == "done" and h.reader.is_on(B)


async def test_what_is_being_made_is_on_the_disk_before_it_is_made(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    await h.switch.pause(h.label)
    with monkeypatch.context() as m:

        async def full(_data):
            raise WriteFailed("no room")

        m.setattr(h.board.pause.store, "save_now", full)
        r = await h.switch.restore_kept(kid)
        assert not r["ok"] and "nothing was made" in r["rows"][0]["why"]
    assert await h.gw.config_stored("automation", "a2") is None and h.board.pause.data["making"] == {} and h.kept.get(kid)
    # refused at the first write: nothing is there, so nothing is unfinished
    with monkeypatch.context() as m:

        async def refuse(*_a):
            raise Refused("invalid", "Not like that")

        m.setattr(h.gw, "_config_save", refuse)
        assert not (await h.switch.restore_kept(kid))["ok"]
    assert h.board.pause.data["making"] == {}
    assert (await h.switch.restore_kept(kid))["ok"]


async def test_one_not_loaded_in_time_is_not_given_its_own_config(hass, tmp_path, monkeypatch):
    """Home Assistant would make it from that one, on: it is finished by trying again."""
    h = await _home(hass, tmp_path)
    kid = await _gone(h)
    await h.switch.pause(h.label)
    with monkeypatch.context() as m:
        m.setattr(pause, "BORN_SECONDS", 0)
        r = await h.switch.restore_kept(kid)
    assert not r["ok"] and "hadn't loaded it yet" in r["rows"][0]["why"] and (await h.gw.config_stored("automation", "a2"))["initial_state"] is False
    await settle(hass)
    assert (await h.switch.restore_kept(kid))["ok"] and "initial_state" not in await h.gw.config_stored("automation", "a2")


# ---------- R15-02: whose it is


async def test_a_copy_never_goes_over_what_a_version_made(hass, tmp_path):
    """The same automation, off by its own config: not a copy half made, whatever it looks like."""
    h = await _home(hass, tmp_path)
    await _event_auto(h)
    cfg = await h.gw.config_stored("automation", "a2")
    await edit_auto(h, "a2", initial_state=False)
    await settle(hass)
    vid = (await h.switch.save(h.label, "Night"))["id"]
    await h.gw._config_save("automation", "a2", cfg)
    await settle(hass)
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    kid = await _gone(h)
    assert (await _apply(h, vid))["made_active"]
    await settle(hass)
    states, seen = _watch(hass, B)
    with pytest.raises(Refused, match="Something is there under its id again"):
        await h.switch.restore_kept(kid)
    await soon(h)
    assert not states and not seen and h.kept.get(kid) and (await h.gw.config_stored("automation", "a2"))["initial_state"] is False


@pytest.mark.parametrize("noted", [True, False])
async def test_one_half_made_then_deleted_and_made_by_someone_else(hass, tmp_path, monkeypatch, noted):
    h = await _home(hass, tmp_path)
    cfg = await h.gw.config_stored("automation", "a2")
    kid = await _gone(h)
    await h.switch.pause(h.label)
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        assert not (await h.switch.restore_kept(kid))["ok"]
    assert h.board.pause.made_from("a2") == kid
    if not noted:
        await h.kept.note(kid, made=None)
    await h.gw._view_call("automation", "DELETE", "a2")
    await settle(hass)
    assert h.board.pause.data["making"] == {}
    await h.gw._config_save("automation", "a2", {**cfg, "initial_state": False})
    await settle(hass)
    with pytest.raises(Refused) as err:
        await h.switch.restore_kept(kid)
    # (rc17: what the copy had made is gone, noted or not, so this is another's)
    assert err.value.code == "taken" and h.kept.get(kid)
    assert (await h.gw.config_stored("automation", "a2"))["initial_state"] is False


# ---------- R15-03: what someone changed on it since


@pytest.mark.parametrize("field", ["name", "icon", "area_id", "labels", "categories", None])
async def test_trying_again_keeps_what_was_changed_since(hass, tmp_path, monkeypatch, field):
    h = await _home(hass, tmp_path)
    attic, cellar = (ar.async_get(hass).async_create(n).id for n in ("Attic", "Cellar"))
    red, blue = (cr.async_get(hass).async_create(scope="automation", name=n).category_id for n in ("Red", "Blue"))
    extra, mine = (lr.async_get(hass).async_create(n).label_id for n in ("Extra", "Mine"))
    saved = {"name": "Lights out", "icon": "mdi:lamp", "area_id": attic, "labels": {h.label, extra}, "categories": {"automation": red}}
    h.reg.async_update_entity(B, **saved)
    kid = await _gone(h)
    h.reg.deleted_entities.clear()
    await h.switch.pause(h.label)
    with monkeypatch.context() as m:
        _second_save_fails(h, m)
        await h.switch.restore_kept(kid)
    [eid] = [e.entity_id for e in h.reg.entities.values() if e.platform == "automation" and e.unique_id == "a2"]
    theirs = {"name": "User change", "icon": "mdi:car", "area_id": cellar, "labels": {mine}, "categories": {"automation": blue}}
    if field:
        h.reg.async_update_entity(eid, **{field: theirs[field]})
    r = await h.switch.restore_kept(kid)
    e = h.reg.async_get(r["entity_id"])
    want = {**saved, **({field: theirs[field] | ({h.label, extra} if field == "labels" else set())} if field == "labels" else {field: theirs[field]} if field else {})}
    assert r["ok"] and {f: getattr(e, f) for f in saved} == want and h.kept.get(kid) is None
    assert [n["fields"] for n in r["notes"] if n["why"] == "kept_theirs"] == ([[field]] if field else [])


# ---------- R15-04: on for a moment as it is enabled again


@pytest.mark.parametrize(("initial", "says"), [(True, True), (None, True), (False, False)])
async def test_one_enabled_again_that_comes_on_first_is_said(hass, tmp_path, initial, says):
    h = await _home(hass, tmp_path)
    await _event_auto(h, **({} if initial is None else {"initial_state": initial}))
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    vid = (await h.switch.save(h.label, "Night"))["id"]
    h.reg.async_update_entity(B, disabled_by=er.RegistryEntryDisabler.USER)
    await settle(hass)
    states, _seen = _watch(hass, B)
    dry = await _apply(h, vid, dry_run=True)
    plan = await h.switch.reviewed(h.label, await h.switch.plan(h.label, vid))
    assert bool(dry["would"]["on_for_a_moment"]) is says and bool(plan["warn"]["brief"]) is says
    assert (await _apply(h, vid))["made_active"]
    await settle(hass)
    await soon(h)
    assert not h.reader.is_on(B) and (says or "on" not in states)


# ---------- R15-05: which of two of one name


@pytest.mark.parametrize("only", [True, False])
async def test_live_ones_of_one_name_are_told_apart(hass, tmp_path, only):
    h = await _home(hass, tmp_path)
    for eid in (A, B):
        h.reg.async_update_entity(eid, name="Patio")
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    await _look(h)
    vid = (await h.switch.save(h.label, "Day"))["id"]
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    h.reg.async_update_entity(A, new_entity_id="automation.renamed")
    await _look(h)
    w = (await _apply(h, vid, dry_run=True, on_off_only=only))["would"]
    assert w["turn_on"] == ["Patio (automation.renamed)"] and w["turn_off"] == [f"Patio ({B})"]


async def test_one_there_and_one_gone_of_one_name(hass, tmp_path):
    h = await _home(hass, tmp_path)
    for eid in (A, B):
        h.reg.async_update_entity(eid, name="Patio")
    await _look(h)
    vid = (await h.switch.save(h.label, "Day"))["id"]
    await _gone(h)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    w = (await _apply(h, vid, dry_run=True))["would"]
    assert w["make_again"] == [f"Patio ({B})"] and sorted(w["turn_on"]) == [f"Patio ({B})", f"Patio ({A})"]
    w = (await _apply(h, vid, dry_run=True, on_off_only=True))["would"]
    assert w["turn_on"] == [f"Patio ({A})"] and w["left_alone"] == [{"name": f"Patio ({B})", "why": "missing"}]


# ---------- what the random suite found on the way


async def test_undo_leaves_one_deleted_and_made_again_since(hass, tmp_path):
    """What was decided of one that is gone was of that one: made again, an Undo from before doesn't turn it on."""
    h = await _home(hass, tmp_path)
    sid = await _snap(h)
    r = await h.switch.board_onoff(h.label, "version", vid=(await _night(h))["id"])
    assert not h.reader.is_on(B)
    await _gone(h)
    steps = putback.public(await h.board.putback.plan(sid))
    await h.board.putback.apply(sid, _ticks(steps, [s["key"] for s in steps if B in s["key"]]))
    await settle(hass)
    assert h.reader.is_on(B) is False, "as it was when it was deleted"
    await h.switch.board_onoff_back(r["op"], "undo")
    await soon(h)
    assert h.reader.is_on(A) and not h.reader.is_on(B)


async def _night(h):
    for on in ("turn_off", "turn_on"):
        await h.gw.action("automation", on, {"entity_id": [A, B]})
        if on == "turn_off":
            v = await h.switch.save(h.label, "Night")
    return v


async def test_one_renamed_with_the_config_it_runs_is_no_risk(hass, tmp_path):
    """Home Assistant loads nothing when what is saved is what it runs: a switch isn't refused for it."""
    h = await _home(hass, tmp_path)
    await _event_auto(h, initial_state=True)
    vid = (await h.switch.save(h.label, "Day"))["id"]
    h.reg.async_update_entity(B, new_entity_id="automation.renamed")
    await settle(hass)
    await h.switch.pause(h.label)
    states, seen = _watch(hass, "automation.renamed")
    assert (await _apply(h, vid, dry_run=True))["refused"] is None
    assert (await _apply(h, vid))["made_active"]
    await settle(hass)
    await soon(h)
    assert "on" not in states and not seen
    # one word of it other, and Home Assistant would load it
    cfg = await h.gw.config_stored("automation", "a2")
    assert h.board.pause.loading("a2", cfg)["how"] == "as it is"
    assert h.board.pause.loading("a2", {**cfg, "description": "x"})["how"] == "refused"
