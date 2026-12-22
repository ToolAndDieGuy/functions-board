"""Snapshots' Put back on the engine (0.38.0, step 2: putback.py), on Home Assistant's own code.

Until 0.38.0 the board planned and carried out a put-back in the browser (frontend/lib/restore.js), held by cases on a
pretend Home Assistant (tests/board/regress: 0.22.0 to 0.37.2, "putting a snapshot back …"). The integration does it
now. The engine's own rules are held in test_engine.py; here what a snapshot adds around them: what was looked over is
what is carried out, a snapshot of now first, each write read back, what is deleted kept first, the board's own data
written by the integration. An invented home (fb_home.py); run from the repo root: sh tests/run.sh --only backend
"""

from __future__ import annotations

from pathlib import Path

import pytest

from homeassistant.core import HomeAssistant

from custom_components.functions_board import putback as pbmod, websocket as wsmod
from custom_components.functions_board.gateway import Refused

from fb_home import auto_cfg, edit_auto, make_home

NEW_AUTO = {"alias": "Porch late", "triggers": [{"trigger": "event", "event_type": "porch_late"}], "actions": []}


@pytest.fixture(autouse=True)
def _quick(monkeypatch: pytest.MonkeyPatch) -> None:
    """Reading back waits a second between looks in a home; not here."""
    monkeypatch.setattr(pbmod, "READ_BACK_SECONDS", 0.01)


async def _snap(home, name: str = "Before") -> str:
    meta, _stored, bad = await wsmod.take_snapshot(home.hass, "Someone", "named", name)
    assert bad is None, bad
    return meta["id"]


def _ticks(steps: list[dict], keys: list[str] | None = None) -> dict[str, str]:
    """What a board sends: the steps ticked (as planned, or these), each with the fingerprint it was shown."""
    return {s["key"]: s["sig"] for s in steps if (s["key"] in keys if keys is not None else s["tick"])}


async def _changed(home) -> None:
    """The home changed since the snapshot: an automation edited, a script deleted, an automation added, a helper's
    settings changed, the scene's labels taken off."""
    await edit_auto(home, "a1", mode="restart", description="edited since")
    await home.gw.config_delete("script", "chime", home.reader.record("script", "script:script.chime", {"dom": "script", "id": "chime", "cfg": {}}, entity_id="script.chime"))
    await home.gw.config_save("automation", "a9", {"id": "a9", **NEW_AUTO})
    await home.gw.helper_update("input_number", home.minutes_id, {"name": "Minutes", "min": 0, "max": 99, "step": 1, "mode": "box"})
    home.reg.async_update_entity("scene.evening", labels=set())
    await home.hass.async_block_till_done()


async def test_a_put_back_is_planned_in_words_and_reads_only(hass: HomeAssistant, tmp_path: Path) -> None:
    """The plan: what changed since and what's gone (ticked), what was added since (not ticked: deleting needs
    someone's say); each step with a fingerprint, a registry entry's settings with it, a config not sent back.
    Planning changes nothing."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    log = len(home.gw.log)
    steps = pbmod.public(await home.board.putback.plan(sid))
    by = {s["key"]: s for s in steps}
    assert (by["automation:automation.porch_on"]["change"], by["automation:automation.porch_on"]["tick"]) == ("changed", True)
    assert (by["script:script.chime"]["change"], by["script:script.chime"]["how"]) == ("gone", "save")
    assert (by["automation:automation.porch_late"]["change"], by["automation:automation.porch_late"]["how"], by["automation:automation.porch_late"]["tick"]) == ("added", "delete", False)
    assert by[f"helper:input_number:{home.minutes_id}"]["how"] == "update"
    scene = by["entity:scene.evening"]
    assert scene["how"] == "registry" and scene["target"]["labels"] == ["porch"] and scene["now"]["labels"] == []
    assert all(len(s["sig"]) > 8 for s in steps) and "target" not in by["automation:automation.porch_on"]
    # helpers before the configs that name them; what was added since last
    keys = [s["key"] for s in steps]
    assert keys.index(f"helper:input_number:{home.minutes_id}") < keys.index("automation:automation.porch_on") < keys.index("automation:automation.porch_late")
    assert len(home.gw.log) == log


async def test_only_what_is_ticked_is_put_back_after_a_snapshot_of_now(hass: HomeAssistant, tmp_path: Path) -> None:
    """Carried out: a snapshot of how things are now is taken first (so a put-back can be put back too), only the
    ticked steps are made, through the gateway, and what was added since and ticked is deleted with a copy kept."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    snaps = wsmod.snapshots_of(hass)
    before = len(await snaps.metas())
    steps = pbmod.public(await home.board.putback.plan(sid))
    # everything ticked to start with, and the automation added since too; the helper's settings left as they are
    ticks = _ticks(steps, [s["key"] for s in steps if s["tick"] and s["kind"] != "helper"] + ["automation:automation.porch_late"])
    res = await home.board.putback.apply(sid, ticks, by="Someone")
    await hass.async_block_till_done()
    assert "stale" not in res and all(r["state"] == "done" for r in res["rows"]), res["rows"]
    assert auto_cfg(hass, "automation.porch_on").get("mode") is None and "description" not in auto_cfg(hass, "automation.porch_on")
    assert (await home.gw.config_stored("script", "chime"))["alias"] == "Chime" and hass.states.get("script.chime") is not None
    assert await home.gw.config_stored("automation", "a9") is None
    assert home.reg.async_get("scene.evening").labels == {"porch"}
    assert home.reader.helper("input_number", home.minutes_id)["max"] == 99.0
    # the snapshot of how things were, before any of it
    metas = await snaps.metas()
    assert len(metas) == before + 1 and (metas[-1]["reason"], metas[-1]["cause"]) == ("write", "snapshot.restore")
    kept = (await snaps.get(metas[-1]["id"]))["items"]
    assert kept["automation:automation.porch_on"]["cfg"]["mode"] == "restart"
    # what was deleted was kept first, and can be made again
    copies = [r for r in home.kept.list() if r["cause"] == "snapshot"]
    assert [r["key"] for r in copies] == ["automation:automation.porch_late"] and copies[0]["by"] == "Someone"
    assert await home.gw.config_stored("automation", "a9") is None


async def test_what_changed_since_it_was_looked_over_changes_nothing(hass: HomeAssistant, tmp_path: Path) -> None:
    """A ticked step that isn't the same when Go is pressed (edited elsewhere since): nothing is written, and the plan
    as it is now comes back for another look. A step the person didn't tick may change meanwhile."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    steps = pbmod.public(await home.board.putback.plan(sid))
    ticks = _ticks(steps, ["automation:automation.porch_on", "script:script.chime"])
    await edit_auto(home, "a1", mode="queued")
    log = len(home.gw.log)
    res = await home.board.putback.apply(sid, ticks)
    assert res["stale"] == ["Porch on"] and len(home.gw.log) == log and auto_cfg(hass, "automation.porch_on")["mode"] == "queued"
    fresh = {s["key"]: s for s in res["steps"]}
    assert fresh["automation:automation.porch_on"]["sig"] != ticks["automation:automation.porch_on"]
    # looked over again: carried out
    await edit_auto(home, "a2", description="not ticked, changed meanwhile")
    res = await home.board.putback.apply(sid, _ticks(res["steps"], ["automation:automation.porch_on", "script:script.chime"]))
    assert "stale" not in res and {r["key"]: r["state"] for r in res["rows"]} == {"script:script.chime": "done", "automation:automation.porch_on": "done"}
    assert auto_cfg(hass, "automation.porch_off")["description"] == "not ticked, changed meanwhile"
    # a step that isn't there now, or one to look at yourself, can't be ticked: an automation whose entity id is
    # another one's by now (deleted, and another made under the same name) is listed to look at, never written
    assert (await home.board.putback.apply(sid, {"automation:automation.nope": "x"}))["stale"] == ["automation:automation.nope"]
    await home.gw.config_delete("automation", "a1", home.reader.record("automation", "automation:automation.porch_on", {"dom": "automation", "id": "a1", "cfg": {}}, entity_id="automation.porch_on"))
    await hass.async_block_till_done()
    await home.gw.config_save("automation", "a7", {"id": "a7", **NEW_AUTO, "alias": "Porch on"})
    await hass.async_block_till_done()
    steps = pbmod.public(await home.board.putback.plan(sid))
    manual = next(s for s in steps if s["key"] == "automation:automation.porch_on")
    assert (manual["how"], manual["why"], manual["tick"]) == ("manual", "reused_id", False)
    log = len(home.gw.log)
    assert (await home.board.putback.apply(sid, {manual["key"]: manual["sig"]}))["stale"] == ["Porch on"] and len(home.gw.log) == log
    assert (await home.gw.config_stored("automation", "a7"))["alias"] == "Porch on"


async def test_a_write_not_kept_as_written_is_not_done(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Home Assistant answering a write is no proof it is there: each config put back is read back, and one that
    isn't as written is not done, and said; one that can't be read back is not known."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    steps = pbmod.public(await home.board.putback.plan(sid))
    save = home.gw.config_save

    async def answered_not_kept(dom, key, cfg, **_k):
        if key == "a1":
            return None
        return await save(dom, key, cfg)

    monkeypatch.setattr(home.gw, "config_save", answered_not_kept)
    res = await home.board.putback.apply(sid, _ticks(steps, ["automation:automation.porch_on", "script:script.chime"]))
    rows = {r["key"]: r for r in res["rows"]}
    assert (rows["automation:automation.porch_on"]["state"], rows["automation:automation.porch_on"]["code"]) == ("not", "read_back")
    assert "isn't as the snapshot has it" in rows["automation:automation.porch_on"]["why"] and rows["script:script.chime"]["state"] == "done"
    monkeypatch.undo()
    monkeypatch.setattr(pbmod, "READ_BACK_SECONDS", 0.01)
    stored = home.reader.stored

    async def unreadable(dom, key):
        if dom == "automation" and key == "a1":
            raise Refused("failed", "no answer")
        return await stored(dom, key)

    steps = pbmod.public(await home.board.putback.plan(sid))
    monkeypatch.setattr(home.reader, "stored", unreadable)
    # (the write goes over what the plan read: read through the same reader, so a1 can't be put back unread either)
    res = await home.board.putback.apply(sid, _ticks(steps, ["automation:automation.porch_on"]))
    assert res["rows"][0]["state"] in ("not", "unknown") and "no answer" in res["rows"][0]["why"]


async def test_what_a_write_goes_over_is_read_again_just_before(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1, a third and a fourth review: 03, moved here with the put-back) Just before each write: is what it
    goes over still what the plan read? A config or helper changed meanwhile is not; one found gone is made again only
    while it is still gone (no config under its id, and no entity made from one); a read that fails throws."""
    home = await make_home(hass, tmp_path)
    pb = home.board.putback
    porch = await home.gw.config_stored("automation", "a1")
    st = {"key": "automation:automation.porch_on", "kind": "automation", "now": {"dom": "automation", "entity_id": "automation.porch_on", "id": "a1", "cfg": porch}}
    assert await pb._still(st) is True
    await edit_auto(home, "a1", mode="queued")
    assert await pb._still(st) is False
    minutes = home.reader.helper("input_number", home.minutes_id)
    hst = {"key": f"helper:input_number:{home.minutes_id}", "kind": "helper", "now": {"dom": "input_number", "id": home.minutes_id, "cfg": minutes}}
    assert await pb._still(hst) is True
    await home.gw.helper_update("input_number", home.minutes_id, {**minutes, "max": 5})
    assert await pb._still(hst) is False
    # found gone: still gone? There's a config under its id again: no
    gone = {"key": "automation:automation.porch_late", "kind": "automation", "now": None, "target": {"dom": "automation", "id": "a9", "cfg": {"id": "a9", **NEW_AUTO}}}
    assert await pb._still(gone) is True
    await home.gw.config_save("automation", "a9", {"id": "a9", **NEW_AUTO})
    await hass.async_block_till_done()
    assert await pb._still(gone) is False
    # no config yet, but an entity made from its id is in the registry: not still gone either
    gone2 = {**gone, "target": {"dom": "automation", "id": "a8", "cfg": {}}}
    assert await pb._still(gone2) is True
    home.reg.async_get_or_create("automation", "automation", "a8", suggested_object_id="a8_left")
    assert await pb._still(gone2) is False
    # a read that fails: not known is not "unchanged"
    from custom_components.functions_board.reader import Unread  # noqa: PLC0415

    async def fails(dom, key):
        raise Unread("no answer")

    home.reader.stored = fails
    with pytest.raises(Unread):
        await pb._still(gone)


async def test_a_look_that_failed_and_then_differs_says_it_differs() -> None:
    """(0.37.1b5, moved here with the read-back) A read that failed and then a config that differs is "differs", and
    sure: it was "couldn't be read", unsure, with the first error."""
    from types import SimpleNamespace  # noqa: PLC0415

    from custom_components.functions_board.reader import Unread  # noqa: PLC0415

    n = 0

    async def stored(dom, key):
        nonlocal n
        n += 1
        if n == 1:
            raise Unread("no answer in 60 s")
        return {"id": "1", "alias": "Something else"}

    pb = pbmod.PutBack(None, lambda: None, None, SimpleNamespace(stored=stored))
    s = {"key": "automation:automation.x", "kind": "automation", "how": "save", "name": "X", "target": {"id": "1", "cfg": {"id": "1", "alias": "As kept"}}}
    res = {"done": [s["key"]], "failed": [], "made": {}, "wrote": {}}
    await pb._read_back([s], res)
    assert res["done"] == [] and res["failed"][0]["unsure"] is False and "no answer" not in res["failed"][0]["error"], res
    # and one that comes right on a later look is done
    n = 0

    async def late(dom, key):
        nonlocal n
        n += 1
        return {"id": "1", "alias": "As kept"} if n > 1 else {"id": "1", "alias": "Not yet"}

    pb.reader = SimpleNamespace(stored=late)
    res = {"done": [s["key"]], "failed": [], "made": {}, "wrote": {}}
    await pb._read_back([s], res)
    assert res["done"] == [s["key"]] and res["failed"] == [] and n == 2


async def test_a_write_written_with_a_labels_new_id_reads_back_as_put_back(hass: HomeAssistant, tmp_path: Path) -> None:
    """(0.37.1, a fourth review: 19, moved here with the put-back) A label made again comes back under a new id when
    it had been renamed (its id isn't its name's): the automation naming it is written with the new id, and read back
    against what was written, not the snapshot's copy, so it is put back, not said to differ."""
    from homeassistant.helpers import label_registry as lr  # noqa: PLC0415

    home = await make_home(hass, tmp_path)
    labels = lr.async_get(hass)
    lid = labels.async_create("Fb spare").label_id
    labels.async_update(lid, name="Spare one")
    cfg = await home.gw.config_stored("automation", "a1")
    await home.gw.config_save("automation", "a1", {**cfg, "actions": [*cfg["actions"], {"action": "light.turn_on", "target": {"label_id": lid}}]})
    await hass.async_block_till_done()
    sid = await _snap(home)
    await home.gw.label_delete(lid, home.reader.record("label", f"label:{lid}", {"name": "Spare one"}, holders=[]))
    await edit_auto(home, "a1", alias="Changed since")
    steps = pbmod.public(await home.board.putback.plan(sid))
    res = await home.board.putback.apply(sid, _ticks(steps, [f"label:{lid}", "automation:automation.porch_on"]))
    # (Home Assistant reloads the automation written a moment after: let it land, or the test can end with its
    # registry save still to come, a timer left behind)
    await hass.async_block_till_done()
    rows = {r["key"]: r for r in res["rows"]}
    new = next(x.label_id for x in labels.async_list_labels() if x.name == "Spare one")
    assert new != lid and (await home.gw.config_stored("automation", "a1"))["actions"][-1]["target"]["label_id"] == new
    assert rows["automation:automation.porch_on"]["state"] == "done" and rows[f"label:{lid}"]["state"] == "done", rows


async def test_the_boards_own_data_is_put_back_by_the_integration(hass: HomeAssistant, tmp_path: Path) -> None:
    """The functions list, the layouts and the saved checks as the snapshot has them, written by the integration,
    their revisions moved on and open boards told."""
    home = await make_home(hass, tmp_path)
    board = home.board
    board.checks.set("porch", [{"id": "c1", "name": "Lights", "steps": [{"t": 0, "set": {"binary_sensor.motion": "on"}}], "expect": [{"t": 1, "entity": "light.porch", "state": "on"}]}], False)
    sid = await _snap(home)
    told: list[dict] = []
    from homeassistant.helpers.dispatcher import async_dispatcher_connect  # noqa: PLC0415

    from custom_components.functions_board.const import SIGNAL_UPDATED  # noqa: PLC0415

    async_dispatcher_connect(hass, SIGNAL_UPDATED, told.append)
    board.data = {**board.data, "functions": [], "layouts": {"porch": {"nodes": {"x": {"x": 1, "y": 1}}}}}
    board.checks.set("porch", [], False)
    rev, fn_rev = board.revs.get("porch", 0), board.fn_rev
    steps = pbmod.public(await board.putback.plan(sid))
    ticks = _ticks(steps, ["board:data", "board:checks"])
    assert set(ticks) == {"board:data", "board:checks"}
    res = await board.putback.apply(sid, ticks)
    await hass.async_block_till_done()
    assert all(r["state"] == "done" for r in res["rows"]), res["rows"]
    assert board.data["functions"] == ["porch"] and board.data["layouts"]["porch"]["nodes"] == {"automation.porch_on": {"x": 10, "y": 20}}
    assert board.revs["porch"] == rev + 1 and board.fn_rev == fn_rev + 1
    assert [c["id"] for c in board.checks.by_label["porch"]] == ["c1"]
    whats = [(t["what"], t.get("label")) for t in told]
    assert ("functions", None) in whats and ("layout", "porch") in whats and ("checks", "porch") in whats and ("putback", None) in whats


async def test_nothing_is_planned_or_changed_on_a_read_that_came_up_short(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """What's there now not read whole: what just didn't come back would look gone, and putting the snapshot back
    would write its old config over the one that's there. Refused, nothing written. And a snapshot that isn't there."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    steps = pbmod.public(await home.board.putback.plan(sid))
    real = type(home.reader).home

    async def short(self):
        items, _ = await real(self)
        return items, ["automation.porch_on"]

    monkeypatch.setattr(type(home.reader), "home", short)
    log = len(home.gw.log)
    for run in (home.board.putback.plan(sid), home.board.putback.apply(sid, _ticks(steps)), home.board.putback.recheck(sid, [])):
        with pytest.raises(Refused) as err:
            await run
        assert err.value.code == "incomplete" and "automation.porch_on" in str(err.value)
    assert len(home.gw.log) == log
    monkeypatch.undo()
    with pytest.raises(Refused) as err:
        await home.board.putback.plan("nope")
    assert err.value.code == "not_found"


async def test_a_result_looked_at_again_reads_only(hass: HomeAssistant, tmp_path: Path) -> None:
    """Check again: planned again against what's there now. A row not done that is as the snapshot has it by now
    is done (checked); one that still differs stays not done."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    rows = [{"key": "automation:automation.porch_on", "name": "Porch on", "state": "not"}, {"key": "script:script.chime", "name": "Chime", "state": "unknown"}]
    await home.gw.config_save("script", "chime", {"alias": "Chime", "sequence": [{"action": "light.toggle", "target": {"entity_id": "light.porch"}}]})
    await hass.async_block_till_done()
    log = len(home.gw.log)
    out = {r["key"]: r for r in await home.board.putback.recheck(sid, rows)}
    assert out["automation:automation.porch_on"]["state"] == "not" and (out["script:script.chime"]["state"], out["script:script.chime"]["checked"]) == ("done", True)
    assert len(home.gw.log) == log


async def test_the_commands_are_an_administrators_and_change_nothing_once_deleted(hass: HomeAssistant, tmp_path: Path, hass_ws_client, hass_read_only_access_token) -> None:
    """Through the websocket: the plan, Go and Check again, as a board asks for them."""
    home = await make_home(hass, tmp_path)
    sid = await _snap(home)
    await _changed(home)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/snapshot_plan", "snapshot_id": sid})
    plan = (await ws.receive_json())["result"]["steps"]
    await ws.send_json_auto_id({"type": "functions_board/snapshot_apply", "snapshot_id": sid, "ticks": _ticks(plan, ["script:script.chime"])})
    res = await ws.receive_json()
    assert res["success"] and res["result"]["rows"][0]["state"] == "done", res
    await ws.send_json_auto_id({"type": "functions_board/snapshot_check", "snapshot_id": sid, "rows": res["result"]["rows"]})
    assert (await ws.receive_json())["success"]
    ro = await hass_ws_client(hass, hass_read_only_access_token)
    for msg in ({"type": "functions_board/snapshot_plan", "snapshot_id": sid}, {"type": "functions_board/snapshot_apply", "snapshot_id": sid, "ticks": {}}, {"type": "functions_board/snapshot_check", "snapshot_id": sid, "rows": []}):
        await ro.send_json_auto_id(msg)
        r = await ro.receive_json()
        assert not r["success"] and r["error"]["code"] == "unauthorized", msg
    home.board.mode = "organise"
    await ws.send_json_auto_id({"type": "functions_board/snapshot_apply", "snapshot_id": sid, "ticks": _ticks(plan, ["automation:automation.porch_on"])})
    r = await ws.receive_json()
    assert not r["success"] and r["error"]["code"] == "not_allowed"
    home.board.removed = True
    await ws.send_json_auto_id({"type": "functions_board/snapshot_apply", "snapshot_id": sid, "ticks": {}})
    r = await ws.receive_json()
    assert not r["success"] and r["error"]["code"] == "not_set_up"
