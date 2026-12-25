"""An outside recheck of 0.38.0rc2 (C01 to C09), as cases: each says what should happen, fixed in 0.38.0rc3.
`test_disabled_over_enabled` and `test_warn_if_active_write_fails` are its controls: they passed before too."""

import asyncio
import pytest
from homeassistant.helpers import entity_registry as er
from custom_components.functions_board import kept, pause, version_check
from custom_components.functions_board.gateway import Refused
from fb_home import make_home, edit_auto, auto_cfg, soon
from test_entities import _home
from test_switching import _add_auto
from test_rc1_review import A, B, check, service

LIGHT = "light.porch"


async def test_rename_then_reuse(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(LIGHT, new_entity_id="light.original")
    hass.states.async_remove(LIGHT)
    await hass.async_block_till_done()
    other = h.reg.async_get_or_create("light", "demo", "new", suggested_object_id="porch")
    assert other.entity_id == LIGHT and not other.labels
    hass.states.async_set(LIGHT, "off")
    await edit_auto(h, "a1", actions=[])
    try:
        r = await h.switch.apply(h.label, v["id"], attended=False)
    except Refused:
        r = None
    await hass.async_block_till_done()
    assert not auto_cfg(hass, A)["actions"] and h.label not in h.reg.async_get(LIGHT).labels, (
        r and r["ok"],
        auto_cfg(hass, A)["actions"],
        h.reg.async_get(LIGHT).labels,
    )


async def test_rename_without_reuse(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(LIGHT, new_entity_id="light.original")
    hass.states.async_remove(LIGHT)
    await hass.async_block_till_done()
    await edit_auto(h, "a1", actions=[])
    # (0.38.0rc25: refused before anything is done, not begun and stopped at the write)
    with pytest.raises(Refused, match="nothing was changed"):
        await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert LIGHT not in str(auto_cfg(hass, A)["actions"]), auto_cfg(hass, A)["actions"]
    assert [x["name"] for x in h.versions.list(h.label)] == ["Winter"]


async def test_saved_on_restore(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=False)
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    assert h.reader.is_on(B)
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    assert h.kept.get(kid)["on"] is True
    r = await h.switch.restore_kept(kid)
    await hass.async_block_till_done()
    assert h.reader.is_on(B) or (not r["ok"] and h.kept.get(kid)), (r["ok"], h.reader.is_on(B), h.kept.get(kid))


async def test_byte_capacity(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    extra = await _add_auto(h)
    monkeypatch.setattr(kept, "MAX_KEPT_BYTES", 1)
    with pytest.raises(Refused, match="No room"):
        await h.switch.apply(h.label, v["id"], attended=False, extra="delete")
    await hass.async_block_till_done()
    assert hass.states.get(extra)
    assert auto_cfg(hass, A).get("mode") == "queued", auto_cfg(hass, A).get("mode")


async def test_checks_after_review(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    assert h.board.checks.set(h.label, check("First")) is None
    p = await h.switch.plan(h.label, v["id"])
    original = h.gw.config_save

    async def concurrent(*args, **kwargs):
        await original(*args, **kwargs)
        assert h.board.checks.set(h.label, check("Second")) is None

    monkeypatch.setattr(h.gw, "config_save", concurrent)
    r = await h.switch.apply(h.label, v["id"], sig=p["sig"])
    assert h.board.checks.get(h.label) == check("Second"), (r.get("ok"), h.board.checks.get(h.label))


async def test_pause_replacement_again(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    await h.switch.pause(h.label)
    await h.switch.delete_item(A, cause="item", label=h.label)
    await hass.async_block_till_done()
    other = await _add_auto(h, "a9", {"alias": "Porch on", "triggers": [], "actions": []})
    assert other == A
    await h.gw.action("automation", "turn_on", {"entity_id": A})
    paused = await h.switch.pause(h.label)
    assert A in paused["off"]
    r = await h.switch.resume(h.label)
    assert h.reader.is_on(A), r


async def test_dry_run_limit(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await _add_auto(h)
    monkeypatch.setattr(kept, "MAX_KEPT", 0)
    p = await service(hass, not_in_version="delete", dry_run=True)
    with pytest.raises(Refused, match="No room"):
        await service(hass, not_in_version="delete")
    assert p["refused"], (p["would"]["delete"], p["refused"])


async def test_separate_task_launched_during_batch(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    covers = []

    async def record(cause):
        covers.append(cause)

    h.gw.before = record
    release = asyncio.Event()

    async def later():
        await release.wait()
        async with h.gw.batch("snapshot.restore"):
            await h.gw.entity_update(B, {"icon": "mdi:star"})

    async with h.gw.batch("version.restore"):
        task = asyncio.create_task(later())
    release.set()
    await task
    assert h.reg.async_get(B).icon == "mdi:star"
    assert covers == ["version.restore", "snapshot.restore"]


async def test_off_version_over_disabled(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    assert hass.states.get(A) is None
    r = await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert r["ok"] and h.reader.is_on(A) is False, (r["rows"], h.reader.is_on(A))


async def test_dry_run_says_what_the_switch_itself_would_refuse_for(hass, tmp_path, monkeypatch):
    """C08: besides the plan's own reasons, what the switch looks at just before (room for the copies of what goes)."""
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")

    async def full(*_a, **_k):
        return Refused("kept_full", "There is no room for the copies")

    monkeypatch.setattr(h.switch, "preflight", full)
    p = await service(hass, dry_run=True)
    assert "no room for the copies" in p["refused"], p["refused"]


async def test_enabled_over_disabled(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    assert h.reader.is_on(A) is True
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    assert hass.states.get(A) is None
    r = await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert r["ok"] and h.reader.is_on(A) is True, (r["rows"], h.reader.is_on(A), h.reg.async_get(A).disabled_by)


async def test_disabled_over_enabled(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(A, disabled_by=None)
    await hass.services.async_call("automation", "reload", blocking=True)
    await hass.async_block_till_done()
    assert h.reader.is_on(A)
    r = await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert r["ok"] and h.reg.async_get(A).disabled_by == er.RegistryEntryDisabler.USER, r["rows"]


async def test_real_switch_spawned_by_board_event(hass, tmp_path):
    from homeassistant.core import callback
    from homeassistant.helpers.dispatcher import async_dispatcher_connect
    from custom_components.functions_board import changes

    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    covers = []
    original = h.gw.before

    async def record(cause):
        covers.append(cause)
        if original is not None:
            await original(cause)

    h.gw.before = record
    tasks = []
    release = asyncio.Event()

    async def followup():
        await release.wait()
        return await h.switch.go_back(h.label)

    @callback
    def listen(change):
        if change.get("kind") == changes.SAVED and change.get("auto"):
            tasks.append(hass.async_create_task(followup()))

    unsub = async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, listen)
    try:
        result = await h.switch.apply(h.label, v["id"], attended=False)
    finally:
        unsub()
        release.set()
    assert result["ok"] and len(tasks) == 1
    back = await tasks[0]
    assert back["ok"] and auto_cfg(hass, A)["mode"] == "queued"
    assert covers == ["version.restore", "version.restore"], covers


async def test_warn_if_active_write_fails(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    second = await h.switch.save(h.label, "Summer")
    calls = []

    async def fail(*args, **kw):
        calls.append(kw["prev"])
        return None

    monkeypatch.setattr(h.versions, "set_active", fail)
    r = await service(hass)
    assert calls == [second["id"]] and not r["made_active"] and r["warning"], r


# ---------- rc3: more cases for the fixes above


@pytest.mark.parametrize("reuse", [True, False])
async def test_snapshot_rename_then_reuse(hass, tmp_path, reuse):
    """C01, Put back: a light renamed since (its old entity id another light's, or free) is never written over, and
    what names its old entity id isn't put back pointing at the new one or at nothing."""
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    h.reg.async_update_entity(LIGHT, new_entity_id="light.original")
    hass.states.async_remove(LIGHT)
    await hass.async_block_till_done()
    if reuse:
        h.reg.async_get_or_create("light", "demo", "new", suggested_object_id="porch")
        hass.states.async_set(LIGHT, "off")
    await edit_auto(h, "a1", actions=[])
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(sid))
    ticks = _ticks(steps)
    if ticks:
        await pb.apply(sid, ticks)
        await hass.async_block_till_done()
    assert LIGHT not in str(auto_cfg(hass, A)["actions"]), auto_cfg(hass, A)["actions"]
    if reuse:
        assert h.label not in h.reg.async_get(LIGHT).labels


async def test_rename_on_the_board_labels_the_light_where_it_is(hass, tmp_path):
    """C01, on the board: a light renamed since, nothing naming it, rejoins the function under its new entity id; the
    light given its old entity id is left alone, and the read-back asks after the renamed one."""
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a1", actions=[])
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(LIGHT, new_entity_id="light.original", labels=set())
    hass.states.async_remove(LIGHT)
    await hass.async_block_till_done()
    h.reg.async_get_or_create("light", "demo", "new", suggested_object_id="porch")
    hass.states.async_set(LIGHT, "off")
    plan = await h.switch.plan(h.label, v["id"])
    assert LIGHT in plan["taken"] and plan["moved"].get(LIGHT) == "light.original"
    r = await h.switch.apply(h.label, v["id"], sig=plan["sig"])
    assert h.label in h.reg.async_get("light.original").labels and h.label not in h.reg.async_get(LIGHT).labels, r["rows"]


def _late(monkeypatch, hass, eid, seconds):
    """Home Assistant slow to load one entity: no state for it for `seconds` (None: never)."""
    import time as _time

    t0 = _time.monotonic()
    cls = type(hass.states)
    real = cls.get

    def get(self, entity_id):
        if entity_id == eid and (seconds is None or _time.monotonic() < t0 + seconds):
            return None
        return real(self, entity_id)

    monkeypatch.setattr(cls, "get", get)


async def test_a_copy_made_again_waits_for_its_entity_to_load(hass, tmp_path, monkeypatch):
    """C03: made again, its off is set only once Home Assistant has loaded it, and read back; then the copy goes."""
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=True)  # (it comes up on, so its off has to be set)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    calls = []
    original = h.gw.action

    async def action(dom, svc, data=None, context=None, **kw):
        calls.append((svc, hass.states.get(B) is not None))
        return await original(dom, svc, data, context, **kw)

    monkeypatch.setattr(h.gw, "action", action)
    _late(monkeypatch, hass, B, 0.4)
    r = await h.switch.restore_kept(kid)
    assert r["ok"] and h.reader.is_on(B) is False and not h.kept.get(kid), r["rows"]
    assert calls == [("turn_off", True)], calls


async def test_a_helper_made_again_is_given_its_value_once_it_is_loaded(hass, tmp_path, monkeypatch):
    """(0.38.0rc25) C03 for a helper, whose value only the copy knows (an automation is made off, and waited for, by the
    gateway since rc18): set once Home Assistant has loaded it, and the copy kept while it hasn't."""
    h = await make_home(hass, tmp_path)
    eid = "input_number.minutes"
    await h.gw.set_value(eid, 9)
    kid = (await h.switch.delete_item(eid, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    calls = []
    original = h.gw.set_value

    async def set_value(entity_id, value, context=None, **kw):
        calls.append(hass.states.get(eid) is not None)
        return await original(entity_id, value, context, **kw)

    monkeypatch.setattr(h.gw, "set_value", set_value)
    monkeypatch.setattr(version_check, "LAND_SECONDS", 0.2)
    with monkeypatch.context() as never:
        _late(never, hass, eid, None)
        r = await h.switch.restore_kept(kid)
    assert not r["ok"] and calls == [] and h.kept.get(kid) and [x["code"] for x in r["rows"] if x["key"] == "state"] == ["not_ready"], (r["rows"], calls)
    # loaded a moment later: what is left is its value, given once it is there
    monkeypatch.setattr(version_check, "LAND_SECONDS", 5)
    with monkeypatch.context() as slow:
        _late(slow, hass, eid, 0.4)
        r = await h.switch.restore_kept(kid)
    assert r["ok"] and calls == [True] and not h.kept.get(kid) and float(hass.states.get(eid).state) == 9, (r["rows"], calls)


async def test_a_copy_that_was_off_stays_off_when_it_loads_too_late_to_be_told(hass, tmp_path, monkeypatch):
    """(0.38.0rc25) Made again and finished, but not seen loaded within the wait: the copy goes, and how it is to be
    stands by itself. One that was off is off then too, not on as a new one would be."""
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()

    async def timeout(*a):
        return "timeout"

    monkeypatch.setattr(h.switch, "_ready", timeout)
    r = await h.switch.restore_kept(kid)
    assert r["ok"] and [n["why"] for n in r["notes"]] == ["onoff_later"], r
    assert h.board.pause._later is not None  # (it is asked again by itself)
    await hass.async_block_till_done()  # (a look asked for meanwhile waits for the restore to end)
    await soon(h)
    assert h.reader.is_on(B) is False


async def test_a_copy_made_again_that_never_loads_keeps_its_copy(hass, tmp_path, monkeypatch):
    """C03: never loaded within the wait: it isn't given its own config, the copy stays, and trying
    again later does only what's left."""
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=False)  # (saved once: the pretence below would confuse Home Assistant's own reload)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    kid = (await h.switch.delete_item(B, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    monkeypatch.setattr(pause, "BORN_SECONDS", 0.2)
    calls = []
    original = h.gw.action

    async def action(dom, svc, data=None, context=None, **kw):
        calls.append(svc)
        return await original(dom, svc, data, context, **kw)

    monkeypatch.setattr(h.gw, "action", action)
    _late(monkeypatch, hass, B, None)
    r = await h.switch.restore_kept(kid)
    assert not r["ok"] and not calls and h.kept.get(kid) and (await h.gw.config_stored("automation", "a2"))["initial_state"] is False, (r["rows"], calls)
    monkeypatch.undo()
    r = await h.switch.restore_kept(kid)
    assert r["ok"] and h.reader.is_on(B) is False and not h.kept.get(kid), r["rows"]


async def test_room_for_one_of_two_copies(hass, tmp_path, monkeypatch):
    """C05: room for one copy and not two: refused before anything is written."""
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    one = await _add_auto(h, "a3")
    two = await _add_auto(h, "a4", {"alias": "Porch late two", "triggers": [], "actions": []})
    _, _, rec = await h.switch._piece_copy(one, h.reader.ent(one), h.label, "version", "")
    monkeypatch.setattr(kept, "MAX_KEPT_BYTES", h.kept.counts()["bytes"] + kept.KeptItems.size_of(rec) + 64)
    with pytest.raises(Refused, match="No room"):
        await h.switch.apply(h.label, v["id"], attended=False, extra="delete")
    await hass.async_block_till_done()
    assert hass.states.get(one) and hass.states.get(two) and auto_cfg(hass, A).get("mode") == "queued"


async def test_dry_run_no_room_for_the_auto_save(hass, tmp_path, monkeypatch):
    """C08: a function with no room for the automatic save: the dry run says so, and the switch is refused."""
    from custom_components.functions_board import versions as versions_mod

    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    await edit_auto(h, "a1", mode="parallel")
    monkeypatch.setattr(versions_mod, "MAX_AUTO_VERSIONS", 0)
    p = await service(hass, dry_run=True)
    with pytest.raises(Exception, match="Delete one"):
        await service(hass)
    assert p["refused"] and "Delete one" in p["refused"] and auto_cfg(hass, A)["mode"] == "parallel", p["refused"]


async def test_a_plain_member_left_out_is_said(hass, tmp_path, monkeypatch):
    """C01: a plain member the switch couldn't put back in the function is found by the read-back, by who it is."""
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(LIGHT, labels=set())
    original = h.gw.relabel

    async def relabel(kind, rid, add=None, remove=None, **kw):
        if rid == LIGHT:
            return None
        return await original(kind, rid, add=add, remove=remove, **kw)

    monkeypatch.setattr(h.gw, "relabel", relabel)
    plan = await h.switch.plan(h.label, v["id"])
    r = await h.switch.apply(h.label, v["id"], sig=plan["sig"])
    assert not r["ok"] and any(x["code"] == "verify_out" and x["vk"] == LIGHT for x in r["rows"]), r["rows"]
