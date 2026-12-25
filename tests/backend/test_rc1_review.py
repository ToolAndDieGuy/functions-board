"""An outside review of 0.38.0rc1 (R01 to R16), as cases: each says what should happen, fixed in 0.38.0rc2. The
review's own module, with two cases tightened and two added (at the end) where a mutant showed a fix untested.
`test_undo_hidden` is its control: it passed before the fixes too."""

import asyncio
import pytest
from homeassistant.helpers import device_registry as dr
from pytest_homeassistant.common import MockConfigEntry
from custom_components.functions_board import kept, version_check
from custom_components.functions_board.gateway import Refused
from fb_home import make_home, edit_auto, auto_cfg, waiting, soon
from test_entities import _home, _call, _look, _heard
from test_switching import _add_auto

A = "automation.porch_on"
B = "automation.porch_off"
REQ = {"function": "Porch", "version": "Winter"}


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def service(hass, **kw):
    return await _call(hass, "functions_board", "make_version_active", {**REQ, **kw}, response=True)


async def test_return_to_manual_off(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    winter = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    assert h.reader.is_on(B) is False
    result = await h.switch.apply(h.label, winter["id"], attended=False)
    assert result["ok"] and h.reader.is_on(B)
    assert (await h.switch.go_back(h.label))["ok"]
    assert auto_cfg(hass, A)["mode"] == "queued"
    assert h.reader.is_on(B) is False, result["back"]


def check(name):
    return [{"id": "c", "name": name, "steps": [{"op": "wait"}], "expect": [{"k": "state"}]}]


async def test_review_rechecks_saved_checks(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    assert h.board.checks.set(h.label, check("First")) is None
    p = await h.switch.plan(h.label, v["id"])
    assert h.board.checks.set(h.label, check("Second")) is None
    r = await h.switch.apply(h.label, v["id"], sig=p["sig"])
    assert "replanned" in r and h.board.checks.get(h.label) == check("Second"), (
        r.get("ok"),
        h.board.checks.get(h.label),
        r.get("back"),
    )


async def test_resume_does_not_reactivate_removed_member(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, "switch", "turn_on", {"entity_id": "switch.porch_pause"})
    assert not h.reader.is_on(A)
    h.reg.async_update_entity(A, labels=set())
    await _look(h)
    # (rc11, choice 5) one taken out of the function is no longer held: it goes back to what was wanted of it then,
    # and Resume has nothing to do with it
    await soon(h)
    assert h.reader.is_on(A) and not h.reader.is_on(B)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    await _call(hass, "switch", "turn_off", {"entity_id": "switch.porch_pause"})
    assert h.reader.is_on(B)
    assert h.reader.is_on(A) is False


async def test_delete_response(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    extra = await _add_auto(h)
    result = await service(hass, not_in_version="delete")
    assert hass.states.get(extra) is None
    assert extra in [x["entity_id"] for x in h.kept.list(h.label)]
    assert result["deleted"] == [extra], result


async def test_on_off_preview(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    dry = await service(hass, dry_run=True, on_off_only=True)
    await service(hass, on_off_only=True)
    assert h.reader.is_on(B) and auto_cfg(hass, A)["mode"] == "queued"
    assert not dry["would"]["write"] and not dry["auto_save"], (dry["would"]["write"], dry["auto_save"])


async def test_on_off_parked(hass, tmp_path):
    h = await _home(hass, tmp_path)
    base = await h.switch.save(h.label, "Base")
    extra = await _add_auto(h)
    await h.switch.save(h.label, "Winter")
    r = await h.switch.apply(h.label, base["id"], attended=False)
    assert extra in r["parked"] and not h.reader.is_on(extra)
    await service(hass, on_off_only=True)
    assert h.label not in h.reg.async_get(extra).labels
    assert h.reader.is_on(extra) is False, h.reg.async_get(extra).labels


async def test_on_off_alert_missing(hass, tmp_path):
    h = await _home(hass, tmp_path)
    extra = await _add_auto(h)
    await h.gw.action("automation", "turn_off", {"entity_id": extra})
    await h.switch.save(h.label, "Winter")
    await h.switch.delete_item(extra, cause="review", label=h.label)
    await hass.async_block_till_done()
    result = await service(hass, on_off_only=True)
    assert hass.states.get(extra) is None
    assert not result["made_active"], result


async def test_independent_batches(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    covers = []

    async def record(cause):
        covers.append(cause)

    h.gw.before = record
    entered, release = asyncio.Event(), asyncio.Event()

    async def first():
        async with h.gw.batch("version.restore"):
            entered.set()
            await release.wait()

    async def other():
        await entered.wait()
        async with h.gw.batch("snapshot.restore"):
            await h.gw.entity_update(B, {"icon": "mdi:star"})

    task = asyncio.create_task(first())
    try:
        await asyncio.create_task(other())
    finally:
        release.set()
        await task
    assert h.reg.async_get(B).icon == "mdi:star"
    assert covers == ["version.restore", "snapshot.restore"]


async def test_kept_capacity(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    extra = await _add_auto(h)
    monkeypatch.setattr(kept, "MAX_KEPT", 0)
    with pytest.raises(Refused, match="No room"):
        await h.switch.apply(h.label, v["id"], attended=False, extra="delete")
    await hass.async_block_till_done()
    assert hass.states.get(extra)
    assert auto_cfg(hass, A).get("mode") == "queued"


async def device_case(hass, tmp_path, edited):
    h = await make_home(hass, tmp_path)
    entry = MockConfigEntry(domain="demo")
    entry.add_to_hass(hass)
    devs = dr.async_get(hass)
    old, new = [
        devs.async_get_or_create(config_entry_id=entry.entry_id, identifiers={("demo", k)}, name=k)
        for k in ("old", "new")
    ]
    await edit_auto(h, "a1", variables={"device_id": old.id})
    v = await h.switch.save(h.label, "Winter")
    if edited:
        await edit_auto(h, "a1", variables={"device_id": "none"})
    devs.async_remove_device(old.id)
    p = await h.switch.plan(h.label, v["id"])
    assert p["missing"] == [old.id]
    r = await h.switch.apply(h.label, v["id"], sig=p["sig"], devmap={old.id: new.id})
    return h, v, r, new


async def test_replace_without_unrelated_edit(hass, tmp_path):
    h, v, r, new = await device_case(hass, tmp_path, False)
    assert r["ok"] and auto_cfg(hass, A)["variables"]["device_id"] == new.id, (
        r["rows"],
        auto_cfg(hass, A)["variables"],
    )


async def test_replace_once(hass, tmp_path):
    h, v, r, new = await device_case(hass, tmp_path, True)
    assert r["ok"] and auto_cfg(hass, A)["variables"]["device_id"] == new.id
    again = await h.switch.plan(h.label, v["id"])
    assert not again["refuse"], again["refuse"]


async def test_keep_partial_restore(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=True)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    assert h.kept.get(kid)["on"] is False
    original = h.gw.action

    async def refuse(dom, svc, *args, **kw):
        if (dom, svc) == ("automation", "turn_off"):
            raise Refused("failed", "test refusal during restore")
        return await original(dom, svc, *args, **kw)

    monkeypatch.setattr(h.gw, "action", refuse)
    r = await h.switch.restore_kept(kid)
    await hass.async_block_till_done()
    # (rc18) all of it is made, so the copy has nothing left to give: that it is off is asked again by itself, and said
    assert r["ok"] and [n["why"] for n in r["notes"]] == ["onoff_later"] and h.reader.is_on(B)
    assert [(x["entity_id"], x["to"], x["again"]) for x in h.board.pause.unswitched(h.label)] == [(B, "off", True)]
    monkeypatch.setattr(h.gw, "action", original)
    for t in h.board.pause._tries.values():
        t["due"] = 0
    await h.board.pause._reconcile_alone()
    assert not h.reader.is_on(B)


async def test_last_label_restore(hass, tmp_path):
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    h.reg.async_update_entity("light.porch", labels=set())
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(sid))
    ticks = _ticks(steps, ["entity:light.porch"])
    assert ticks
    r = await pb.apply(sid, ticks)
    assert h.label in h.reg.async_get("light.porch").labels, r


async def test_empty_checks_restore(hass, tmp_path):
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    assert h.board.checks.set(h.label, check("Later")) is None
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(sid))
    ticks = _ticks(steps, ["board:checks"])
    assert ticks, steps
    await pb.apply(sid, ticks)
    assert not h.board.checks.get(h.label)


async def test_auto_save_context(hass, tmp_path):
    from homeassistant.core import Context

    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await _look(h)
    heard = _heard(hass)
    await service(hass)
    auto = next(ctx for kind, attr, ctx in heard if kind == "version_saved" and attr.get("auto"))
    with pytest.raises(Refused, match="set off"):
        await h.switch.apply(
            h.label, h.versions.active[h.label]["id"], attended=False, context=Context(parent_id=auto.id)
        )


async def test_disabled_capture(hass, tmp_path):
    from homeassistant.helpers.entity_registry import RegistryEntryDisabler

    h = await make_home(hass, tmp_path)
    h.reg.async_update_entity(A, disabled_by=RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    assert hass.states.get(A) is None
    v = await h.switch.save(h.label, "Winter")
    snap = (await h.versions.async_get(h.label, v["id"]))["snapshot"]
    assert A in snap["members"]
    assert A in snap["items"] and snap["items"][A]["reg"]["disabled_by"] == "user", list(snap["items"])
    # (rc2: with its config, read from its file, so making the version active can write it back)
    assert snap["items"][A].get("cfg") and not snap["items"][A].get("yaml"), snap["items"][A]


async def test_reused_plain_member(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_remove("light.porch")
    hass.states.async_remove("light.porch")
    await hass.async_block_till_done()
    e = h.reg.async_get_or_create("light", "demo", "different", suggested_object_id="porch")
    assert e.entity_id == "light.porch" and h.label not in e.labels
    hass.states.async_set("light.porch", "off")
    await edit_auto(h, "a1", actions=[])
    # (rc2: from Home Assistant the switch is refused, naming why, and nothing is changed)
    with pytest.raises(Refused, match="another thing's now"):
        await h.switch.apply(h.label, v["id"], attended=False)
    # (and reviewed on the board: the light is left out, and the automation naming it is held, not written)
    plan = await h.switch.plan(h.label, v["id"])
    assert "light.porch" in plan["taken"] and "automation.porch_on" in plan["held"]
    await h.switch.apply(h.label, v["id"], sig=plan["sig"])
    assert h.label not in h.reg.async_get("light.porch").labels and not auto_cfg(hass, A)["actions"], (
        h.reg.async_get("light.porch").labels,
        auto_cfg(hass, A)["actions"],
    )


async def test_go_back_availability(hass, tmp_path):
    h = await _home(hass, tmp_path)
    first = await h.switch.save(h.label, "First")
    await edit_auto(h, "a1", mode="queued")
    second = await h.switch.save(h.label, "Second")
    await h.switch.apply(h.label, first["id"], attended=False)
    assert h.versions.fn_of(h.label)["prev"] == second["id"]
    assert await h.versions.remove(h.label, second["id"])
    # (rc2: the version Go back would go to is let go with it)
    assert "prev" not in h.versions.fn_of(h.label)
    await _look(h)
    assert hass.states.get("button.porch_go_back").state == "unavailable"


async def test_failed_previous_pointer(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    first = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")

    async def fail(label, **changes):
        assert "prev" in changes
        return False

    monkeypatch.setattr(h.versions, "set_fn", fail)
    r = await service(hass)
    assert not r["made_active"] or r.get("warning") or h.versions.fn_of(h.label).get("prev"), r


async def test_auto_save_target_retention(hass, tmp_path, monkeypatch):
    from custom_components.functions_board import versions

    h = await make_home(hass, tmp_path)
    first = await h.switch.save(h.label, "Winter")
    # (rc20: automatic saves have a limit of their own; one of them here, so the only one is the destination)
    monkeypatch.setattr(versions, "MAX_AUTO_VERSIONS", 1)
    await edit_auto(h, "a1", mode="queued")
    r = await h.switch.apply(h.label, first["id"], attended=False)
    prev = r["back"]["id"]
    assert r["ok"] and r["back"]["auto"]
    await edit_auto(h, "a1", mode="restart")
    # (rc2: no room but the destination itself: refused before anything is written, the home and the destination
    # as they were)
    with pytest.raises(Refused, match="Delete one"):
        await h.switch.go_back(h.label)
    assert auto_cfg(hass, A)["mode"] == "restart" and await h.versions.async_get(h.label, prev)
    # (0.38.0rc25) ... and the list itself keeps it, whoever asks for the save: the refusal above is a look before
    # the switch, and an automatic save can take the last room between the two
    with pytest.raises(Refused) as err:
        await h.switch.save(h.label, "Auto-save", auto=True, keep={prev})
    assert err.value.code == "too_many" and await h.versions.async_get(h.label, prev)


async def test_resume_reused_id(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, "switch", "turn_on", {"entity_id": "switch.porch_pause"})
    await h.switch.delete_item(A, cause="item", label=h.label)
    await hass.async_block_till_done()
    other = await _add_auto(h, "a9", {"alias": "Porch on", "triggers": [], "actions": []}, label=False)
    assert other == A and h.reg.async_get(A).unique_id == "a9"
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    await _look(h)
    assert h.reader.is_on(A) is False
    await _call(hass, "switch", "turn_off", {"entity_id": "switch.porch_pause"})
    assert h.reader.is_on(A) is False, h.reg.async_get(A).unique_id


async def test_helper_restore_refusal(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    eid = "input_number.minutes"
    kid = (await h.switch.delete_item(eid, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    assert h.kept.get(kid)["state"]["state"] == "7.0"

    async def refuse(*args, **kw):
        raise Refused("failed", "test refusal setting helper")

    monkeypatch.setattr(h.gw, "set_value", refuse)
    r = await h.switch.restore_kept(kid)
    await hass.async_block_till_done()
    assert not r["ok"] and h.kept.get(kid), (r["ok"], h.kept.get(kid), h.reader.value(eid))


async def test_snapshot_reused_plain(hass, tmp_path):
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    h.reg.async_remove("light.porch")
    hass.states.async_remove("light.porch")
    await hass.async_block_till_done()
    e = h.reg.async_get_or_create("light", "demo", "different", suggested_object_id="porch")
    assert e.entity_id == "light.porch" and not e.labels
    hass.states.async_set("light.porch", "off")
    await edit_auto(h, "a1", actions=[])
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(sid))
    # (0.38.0rc25: said in the plan, by hand and not ticked; offered, it was refused only as it was written)
    step = next(s for s in steps if s["key"] == f"automation:{A}")
    assert (step["how"], step["why"], step["tick"]) == ("manual", "needs_id", False), step
    ticks = _ticks(steps)
    if ticks:
        await pb.apply(sid, ticks)
        await hass.async_block_till_done()
    assert not auto_cfg(hass, A)["actions"], auto_cfg(hass, A)["actions"]


async def test_undo_hidden(hass, tmp_path):
    from homeassistant.helpers.entity_registry import RegistryEntryHider

    h = await make_home(hass, tmp_path)
    h.reg.async_update_entity(B, hidden_by=RegistryEntryHider.USER, aliases={"Porch lights out"})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    rec = h.kept.get(kid)["entity"]
    assert rec["hidden_by"] == "user" and "Porch lights out" in rec["aliases"]
    result = await h.switch.restore_kept(kid)
    await hass.async_block_till_done()
    e = h.reader.ent(B)
    assert e["hidden_by"] == "user" and "Porch lights out" in e["aliases"], (
        result["ok"],
        e["hidden_by"],
        e["aliases"],
    )


async def test_paused_unavailable(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, "switch", "turn_on", {"entity_id": "switch.porch_pause"})
    assert A in waiting(h, h.label)
    hass.states.async_set(A, "unavailable")
    result = await h.switch.resume(h.label)
    # (rc8, R7-07: said as waiting, apart from what was asked and didn't switch)
    assert A in result["waiting"] and A not in result["not"] and h.switch.holds(h.label) == [], result
    # (rc11) nothing is held for it: back, it goes to what is wanted by itself
    await soon(h)
    assert h.board.pause._later is None
    hass.states.async_set(A, "off")
    await soon(h)
    assert h.reader.is_on(A)


# ---------- rc2: more cases for the fixes above


async def test_resume_reused_id_given_the_label(hass, tmp_path):
    """R02: another automation under a paused one's entity id, given the function's label, is still not turned on."""
    h = await _home(hass, tmp_path)
    await _call(hass, "switch", "turn_on", {"entity_id": "switch.porch_pause"})
    await h.switch.delete_item(A, cause="item", label=h.label)
    await hass.async_block_till_done()
    other = await _add_auto(h, "a9", {"alias": "Porch on", "triggers": [], "actions": []})
    assert other == A and h.label in h.reg.async_get(A).labels
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    await _look(h)
    await _call(hass, "switch", "turn_off", {"entity_id": "switch.porch_pause"})
    assert h.reader.is_on(A) is False and h.reader.is_on(B)


async def test_changed_checks_saved_before_a_switch(hass, tmp_path):
    """R05: saved checks changed since the version made active are saved first, so Go back brings them back."""
    h = await make_home(hass, tmp_path)
    winter = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    assert h.board.checks.set(h.label, check("Later")) is None
    p = await h.switch.plan(h.label, winter["id"])
    assert not p["recovers"] and p["auto_n"]
    r = await h.switch.apply(h.label, winter["id"], sig=p["sig"])
    assert r["ok"] and r.get("back"), r.get("back")
    back = await h.versions.async_get(h.label, r["back"]["id"])
    assert back["snapshot"]["checks"] == check("Later")
