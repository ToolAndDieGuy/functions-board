"""A second review of 0.38.0rc3 (F1 to F9, and what it read without running), as cases: each says what should
happen, fixed in 0.38.0rc4. The outside recheck of the same release is test_rc3_recheck.py."""

import asyncio
import time

import pytest
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import label_registry as lr

import fb_home
from custom_components.functions_board import version_apply, version_check, websocket
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.prints import ver_print
from custom_components.functions_board.reader import Unread
from fb_home import auto_cfg, edit_auto, make_home
from test_entities import _call, _heard, _home, _look
from test_rc1_review import A, B, service

LIGHT = "light.porch"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def replace_light(h):
    """The light renamed, and another light given its entity id."""
    h.reg.async_update_entity(LIGHT, new_entity_id="light.original")
    h.hass.states.async_remove(LIGHT)
    await h.hass.async_block_till_done()
    other = h.reg.async_get_or_create("light", "demo", "new", suggested_object_id="porch")
    assert other.entity_id == LIGHT
    h.hass.states.async_set(LIGHT, "off")


# ---------- F1: the slow look reads each of Home Assistant's files once


async def test_the_slow_look_reads_each_file_once(hass, tmp_path, monkeypatch):
    autos, fns = 60, 6
    extra = "".join(
        f"- id: x{i}\n  alias: Extra {i}\n  triggers:\n    - trigger: event\n      event_type: e{i}\n  actions:\n    - action: light.turn_on\n      target:\n        entity_id: light.porch\n" for i in range(autos)
    )
    monkeypatch.setattr(fb_home, "AUTOS", fb_home.AUTOS + extra)
    h = await _home(hass, tmp_path)
    labels = lr.async_get(hass)
    made = []
    for f in range(fns):
        lid = labels.async_create(f"Fn {f}").label_id
        made.append(lid)
        for i in range(f * 10, (f + 1) * 10):
            h.reg.async_update_entity(f"automation.extra_{i}", labels={lid})
    h.board.data = {**h.board.data, "functions": [h.label, *made]}
    await hass.async_block_till_done()
    h.hub.refresh()
    h.hub.stop()  # (no look of its own while this one is counted)
    await hass.async_block_till_done()
    h.hub._stopped = False  # (0.38.0rc25: stopped, the look gave up after its first function and counted that one)
    counts = {"file": 0, "uses": 0}
    view = h.gw._view_behind("automation")
    read = view.read_config

    async def count_read(hass_):
        counts["file"] += 1
        return await read(hass_)

    monkeypatch.setattr(view, "read_config", count_read)
    real_uses = h.reader.uses

    async def count_uses():
        counts["uses"] += 1
        return await real_uses()

    monkeypatch.setattr(h.reader, "uses", count_uses)
    looked = []
    real_state = h.switch.state

    async def state(label, reads=None):
        looked.append(label)
        return await real_state(label, reads)

    monkeypatch.setattr(h.switch, "state", state)
    await h.hub.async_look()
    assert len(looked) == fns + 1 and counts == {"file": 1, "uses": 1}, (looked, counts)
    # ... and one function read for the board reads it once too, not once per automation
    counts.update(file=0, uses=0)
    snap = await h.switch.now(made[0])
    assert counts == {"file": 1, "uses": 1} and len(snap["items"]) == 10 and all(not it["yaml"] for it in snap["items"].values()), counts


# ---------- F2: the loop guard, a script's own second switch, and a loop by way of something else


async def test_a_script_makes_one_version_active_and_then_another(hass, tmp_path, monkeypatch):
    monkeypatch.setattr(fb_home, "SCRIPTS", fb_home.SCRIPTS + """
party:
  alias: Party for a while
  sequence:
    - action: functions_board.make_version_active
      data:
        function: Porch
        version: Party
    - delay:
        milliseconds: 50
    - action: functions_board.make_version_active
      data:
        function: Porch
        version: Everyday
""")
    h = await _home(hass, tmp_path)
    every = await h.switch.save(h.label, "Everyday")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Party")
    await edit_auto(h, "a1", mode="single")
    await h.switch.save_over(h.label, every["id"])
    await hass.services.async_call("script", "party", blocking=True)
    await hass.async_block_till_done()
    assert h.versions.active[h.label]["id"] == every["id"] and auto_cfg(hass, A).get("mode") == "single"


async def test_a_switch_started_by_the_askers_own_change_is_still_refused(hass, tmp_path):
    """What Home Assistant writes in the asker's context (the Version select's state) starts an automation whose
    context is that one's child: refused, as before. The asker's own next action isn't."""
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    asker = Context()
    await _call(hass, "functions_board", "make_version_active", {"function": "Porch", "version": "Winter"}, context=asker)
    with pytest.raises(HomeAssistantError, match="set off"):
        await _call(hass, "functions_board", "make_version_active", {"function": "Porch", "version": "Summer"}, context=Context(parent_id=asker.id))
    await _call(hass, "functions_board", "make_version_active", {"function": "Porch", "version": "Summer"}, context=asker)
    assert auto_cfg(hass, A).get("mode") == "queued"


async def test_a_loop_by_way_of_something_else_is_stopped_by_how_often(hass, tmp_path, monkeypatch):
    monkeypatch.setattr(version_apply, "RATE_MAX", 3)
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    for i in range(3):  # each asked by something with no tie to the last switch (two steps away from it)
        await service(hass, version="Winter" if i % 2 == 0 else "Summer")
    with pytest.raises(HomeAssistantError, match="within a minute"):
        await service(hass, version="Summer")
    # a person at the board is never counted
    plan = await h.switch.plan(h.label, h.versions.list(h.label)[1]["id"])
    assert (await h.switch.apply(h.label, plan["version"]["id"], sig=plan["sig"]))["ok"]


# ---------- F3: whoever asked being cancelled doesn't leave a switch half made


async def test_a_switch_whose_asker_is_cancelled_is_carried_out_whole(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await edit_auto(h, "a2", mode="queued")
    await _look(h)
    heard = _heard(hass)
    wrote = asyncio.Event()
    go_on = asyncio.Event()
    real = h.gw.config_save
    n = []

    async def save(dom, key, cfg, **k):
        await real(dom, key, cfg, **k)
        n.append(key)
        if len(n) == 1:
            wrote.set()
            await go_on.wait()

    monkeypatch.setattr(h.gw, "config_save", save)
    task = hass.async_create_task(hass.services.async_call("functions_board", "make_version_active", {"function": "Porch", "version": "Winter"}, blocking=True, context=Context(), return_response=True))
    await wrote.wait()
    task.cancel()  # an automation in mode restart triggered again, a script stopped
    with pytest.raises(asyncio.CancelledError):
        await task
    go_on.set()
    for _ in range(200):
        if h.switch.last.get(h.label):
            break
        await asyncio.sleep(0.02)
    await hass.async_block_till_done()
    assert sorted(n) == ["a1", "a2"] and auto_cfg(hass, A).get("mode") is None and auto_cfg(hass, B).get("mode") is None
    assert h.switch.last[h.label]["ok"] and "version_made_active" in [k for k, _a, _c in heard]


# ---------- F4: switching by automation doesn't push out the snapshots taken before a person's own edits


async def test_switching_back_and_forth_keeps_two_snapshots_not_twenty(hass, tmp_path, monkeypatch):
    monkeypatch.setattr(version_apply, "RATE_MAX", 1000)
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    await edit_auto(h, "a2", mode="queued")
    meta, stored, bad = await websocket.take_snapshot(hass, "Sam", "write", cause="automation.save")  # before a person's own edit
    assert stored and bad is None
    await edit_auto(h, "a2", mode="single")
    snaps = websocket.snapshots_of(hass)
    for i in range(24):
        await service(hass, version="Winter" if i % 2 == 0 else "Summer")
    metas = await snaps.metas()
    assert any(m["id"] == meta["id"] for m in metas) and len([m for m in metas if m.get("cause") == "version.restore"]) <= 2, [m.get("cause") for m in metas]


# ---------- F5: after a switch that failed part way, Go back is the way back


async def test_go_back_after_a_switch_that_failed_part_way(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.gw.set_value("input_number.minutes", 9)
    await _look(h)
    real = h.gw.set_value

    async def refuse(*a, **k):
        raise Refused("failed", "test refusal")

    monkeypatch.setattr(h.gw, "set_value", refuse)
    with pytest.raises(HomeAssistantError, match='Go back returns to "Auto-save 1'):
        await service(hass)
    monkeypatch.setattr(h.gw, "set_value", real)
    await _look(h)
    assert hass.states.get("button.porch_go_back").state != "unavailable" and auto_cfg(hass, A).get("mode") is None
    await _call(hass, "button", "press", {"entity_id": "button.porch_go_back"})
    assert auto_cfg(hass, A).get("mode") == "queued" and hass.states.get("input_number.minutes").state == "9.0"


# ---------- F6: a version saved before identities were kept gets them, once


async def test_a_version_from_before_is_given_identities(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    now = await h.switch.now(h.label)
    old = {"members": now["members"], "items": {k: {x: it[x] for x in ("dom", "id", "name", "cfg", "yaml", "on") if x in it} for k, it in now["items"].items() if it["dom"] != "scene"}, "layout": now["layout"]}
    version, problem = await h.versions.add(h.label, "Old", "", "", old, False, ver_print(old, 1), make_active=True)
    assert problem is None
    assert await h.switch.stamp() == 1 and await h.switch.stamp() == 0  # (as the integration does once Home Assistant has started)
    snap = (await h.versions.async_get(h.label, version["id"]))["snapshot"]
    assert snap["idents"][LIGHT] == {"platform": "demo", "id": "porch"} and snap["idents_at"] and h.versions.list(h.label)[0]["print"] == ver_print(old, 1)
    await replace_light(h)
    await edit_auto(h, "a1", actions=[])
    with pytest.raises(Refused, match="another thing's now"):
        await h.switch.apply(h.label, version["id"], attended=False)
    assert not auto_cfg(hass, A)["actions"] and h.label not in h.reg.async_get(LIGHT).labels


async def test_a_version_from_before_is_given_identities_when_first_planned(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    now = await h.switch.now(h.label)
    old = {"members": now["members"], "items": {k: {x: it[x] for x in ("dom", "id", "name", "cfg", "yaml", "on") if x in it} for k, it in now["items"].items() if it["dom"] != "scene"}}
    version, _ = await h.versions.add(h.label, "Old", "", "", old, False, ver_print(old, 1), make_active=True)
    await h.switch.plan(h.label, version["id"])
    assert LIGHT in (await h.versions.async_get(h.label, version["id"]))["snapshot"]["idents"]


# ---------- F7: the quick look is never put off for ever


async def test_the_quick_look_runs_while_things_keep_changing(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    await _look(h)
    await asyncio.sleep(2.2)  # (the looks set off by setting up are done)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    for i in range(6):  # some script changing state every 0.5 s: never a quiet second
        hass.states.async_set("script.chime", "on" if i % 2 else "off", {"n": i})
        await asyncio.sleep(0.5)
    assert hass.states.get("sensor.porch_status").state == "partly_on"


# ---------- F8: a delete whose outcome isn't known keeps its copy


async def test_a_delete_that_went_through_and_raised_keeps_its_copy(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    real = h.gw._view_call

    async def lost(dom, method, key, body=None):
        out = await real(dom, method, key, body)
        if method == "DELETE":
            raise TimeoutError("the answer never came")
        return out

    monkeypatch.setattr(h.gw, "_view_call", lost)
    with pytest.raises(Refused):
        await h.switch.delete_item(B, cause="item", label=h.label)
    monkeypatch.undo()
    await hass.async_block_till_done()
    assert await h.reader.stored("automation", "a2") is None and [r["entity_id"] for r in h.kept.list()] == [B]
    # ... and one that raised with the thing still there lets its copy go, as before
    real = h.gw._view_call

    async def refused(dom, method, key, body=None):
        if method == "DELETE":
            raise TimeoutError("never asked")
        return await real(dom, method, key, body)

    monkeypatch.setattr(h.gw, "_view_call", refused)
    with pytest.raises(Refused):
        await h.switch.delete_item(A, cause="item", label=h.label)
    assert [r["entity_id"] for r in h.kept.list()] == [B]


# ---------- F9: a read that fails inside an engine command is a refusal the board can show


async def test_an_engine_command_answers_unreadable(hass, tmp_path, monkeypatch, hass_ws_client):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    client = await hass_ws_client(hass)

    async def bad(*a, **k):
        raise Unread("the file couldn't be read")

    monkeypatch.setattr(h.reader, "stored", bad)
    await client.send_json({"id": 5, "type": "functions_board/version_check", "label": h.label, "version_id": v["id"], "rows": [{"vk": "scene.evening", "state": "not"}]})
    msg = await client.receive_json()
    assert not msg["success"] and msg["error"]["code"] == "unreadable", msg


# ---------- read, not run: each made a case


async def test_a_label_made_again_goes_back_only_on_who_had_it(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    lid = lr.async_get(hass).async_create("Spare").label_id
    h.reg.async_update_entity(LIGHT, labels={h.label, lid})
    h.reg.async_update_entity(A, labels={h.label, lid})
    kid = await h.gw.label_delete(lid, h.reader.record("label", f"label:{lid}", {"name": "Spare"}, holders=h.reader.holders("label", lid)))
    assert h.kept.get(kid)["holders_who"][LIGHT] == {"platform": "demo", "id": "porch"}
    await replace_light(h)
    r = await h.switch.restore_kept(kid)
    new = r["label_id"]
    assert new not in h.reg.async_get(LIGHT).labels and new in h.reg.async_get(A).labels and r["left"] == [LIGHT]


async def test_put_back_gives_registry_settings_only_to_who_they_were_kept_for(hass, tmp_path, monkeypatch):
    """A light's label is put back after the configs: another light given its entity id while they were written
    gets none of it."""
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    h.reg.async_update_entity(LIGHT, labels=set())
    await edit_auto(h, "a2", mode="queued")
    real = h.gw.config_save
    swapped = []

    async def save(dom, key, cfg, **k):
        await real(dom, key, cfg, **k)
        if not swapped:
            swapped.append(True)
            await replace_light(h)

    monkeypatch.setattr(h.gw, "config_save", save)
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(sid))
    r = await pb.apply(sid, _ticks(steps, ["automation:automation.porch_off", f"entity:{LIGHT}"]))
    rows = {x["key"]: x for x in r["rows"]}
    assert swapped and h.label not in h.reg.async_get(LIGHT).labels and rows[f"entity:{LIGHT}"]["state"] != "done", rows


async def test_one_piece_of_the_engines_work_at_a_time_in_the_whole_home(hass, tmp_path):
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    await edit_auto(h, "a1", mode="queued")
    pb = h.board.putback
    ticks = _ticks(pbmod.public(await pb.plan(sid)))
    async with h.gw.lock("some other function"):
        task = hass.async_create_task(pb.apply(sid, ticks))
        await asyncio.sleep(0.2)
        assert not task.done() and auto_cfg(hass, A).get("mode") == "queued"
    await task
    # (what was written is what Home Assistant runs a moment after: its reload of the automation lands by itself)
    await hass.async_block_till_done()
    assert auto_cfg(hass, A).get("mode") is None


async def test_asked_while_home_assistant_starts_it_waits_for_it(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    hass.set_state(CoreState.starting)
    task = hass.async_create_task(service(hass))
    await asyncio.sleep(0.2)
    assert not task.done() and auto_cfg(hass, A).get("mode") == "queued"
    hass.set_state(CoreState.running)
    hass.bus.async_fire(EVENT_HOMEASSISTANT_STARTED)
    assert (await task)["made_active"] and auto_cfg(hass, A).get("mode") is None


async def test_save_version_refuses_a_name_the_function_has(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, "functions_board", "save_version", {"function": "Porch", "name": "Winter"})
    with pytest.raises(HomeAssistantError, match="already"):
        await _call(hass, "functions_board", "save_version", {"function": "Porch", "name": "winter "})
    assert [v["name"] for v in h.versions.list(h.label)] == ["Winter"]


def test_what_a_config_names_however_a_template_writes_it():
    from custom_components.functions_board.identity import ids_named, names_id

    cfg = {"a": "{{ states.light.gate.state }} {{ states.light['hall'].state }} {{ states('light.porch') }} {{ is_state(\"light.den\", 'on') }}", "entities": {"light.key": "on"}, "t": ["light.listed"]}
    got = ids_named(cfg)
    for eid in ("light.gate", "light.hall", "light.porch", "light.den", "light.key", "light.listed"):
        assert eid in got and names_id(cfg, eid), eid
    assert "light.gat" not in got and "light.porch_2" not in ids_named("light.porch_2x")


async def test_put_back_holds_a_config_whose_light_moved_while_it_ran(hass, tmp_path, monkeypatch):
    """Both automations name the light. It is replaced while the first is written: the second isn't written (its
    steps would act on the other light), and says so."""
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    await edit_auto(h, "a1", mode="queued")
    await edit_auto(h, "a2", mode="queued")
    real = h.gw.config_save
    wrote = []

    async def save(dom, key, cfg, **k):
        await real(dom, key, cfg, **k)
        wrote.append(key)
        if len(wrote) == 1:
            await replace_light(h)

    monkeypatch.setattr(h.gw, "config_save", save)
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(sid))
    r = await pb.apply(sid, _ticks(steps, [f"automation:{A}", f"automation:{B}"]))
    rows = {x["key"]: x["state"] for x in r["rows"]}
    assert len(wrote) == 1 and sorted(auto_cfg(hass, x).get("mode") or "" for x in (A, B)) == ["", "queued"], (wrote, rows)
    assert sorted(rows.values()) != ["done", "done"], rows


async def test_an_automation_not_loaded_in_time_after_its_config_is_written_is_not_switched(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    asked = []

    async def never(eid, uid, dom):
        asked.append(eid)
        return "timeout"

    monkeypatch.setattr(h.switch, "_ready", never)
    plan = await h.switch.plan(h.label, v["id"])
    r = await h.switch.apply(h.label, v["id"], sig=plan["sig"])
    await hass.async_block_till_done()
    assert asked == [A] and not r["ok"] and h.reader.is_on(A) is False, (asked, r["ok"], r.get("failed"))
    assert auto_cfg(hass, A).get("mode") is None  # (its config was written; only its switch was left)


async def test_a_put_back_plan_holds_a_config_that_names_a_light_with_no_labels_that_moved(hass, tmp_path):
    """The review says so before anything is ticked: the step is to look at, not one to put back."""
    from test_putback import _snap, pbmod

    h = await make_home(hass, tmp_path)
    h.reg.async_update_entity(LIGHT, labels=set())  # (nothing of the light is kept but who it is, as the configs name it)
    sid = await _snap(h)
    await edit_auto(h, "a1", mode="queued")
    await replace_light(h)
    steps = {s["key"]: s for s in pbmod.public(await h.board.putback.plan(sid))}
    assert f"entity:{LIGHT}" not in steps and steps[f"automation:{A}"]["how"] == "manual" and not steps[f"automation:{A}"]["tick"], steps[f"automation:{A}"]
