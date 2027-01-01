"""What was changed about a function, and what its checks said (0.39.0, fnlog.py), on Home Assistant's own code and the home of
fb_home.py ("Porch")."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import label_registry as lr

from custom_components.functions_board import version_check
from custom_components.functions_board.asrun import AsRun, version
from custom_components.functions_board.const import CHECK_ANSWERS
from custom_components.functions_board.fnlog import FunctionLog, differ
from custom_components.functions_board.prints import canon, short_hash
from custom_components.functions_board.reader import steps_now

from fb_home import edit_auto, put_checks
from test_entities import _home, _look


@pytest.fixture(autouse=True)
def _quick_settle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def _ask(ws: Any, kind: str, **more: Any) -> Any:
    await ws.send_json_auto_id({"type": f"functions_board/{kind}", **more})
    while (msg := await ws.receive_json())["type"] == "event":
        pass
    return msg["result"]


async def test_an_edit_is_kept_with_what_was_before_and_after(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await _home(hass, tmp_path)
    ws, label = await hass_ws_client(hass), home.label
    await _look(home)
    assert (await _ask(ws, "log", label=label))["rows"] == []
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    out = await _ask(ws, "log", label=label)
    row = out["rows"][-1]
    assert [r["kind"] for r in out["rows"]] == ["edited"] and row["items"] == ["automation.porch_on"] and abs(row["at"] - time.time()) < 60 and out["days"] == 90
    before, after = (await _ask(ws, "log_change", label=label, row=row["id"]))["items"]["automation.porch_on"]
    assert before["cfg"].get("description", "") != "edited" and after["cfg"]["description"] == "edited"
    # looked at again with nothing changed: nothing more. One that isn't there: said so
    await _look(home)
    assert len((await _ask(ws, "log", label=label))["rows"]) == 1
    assert (await _ask(ws, "log_change", label=label, row="nope"))["items"] is None


async def test_a_version_made_active_and_a_pause_are_in_it(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await _home(hass, tmp_path)
    ws, label = await hass_ws_client(hass), home.label
    await _look(home)
    v = await home.board.switch.save(label, "Good")
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    await home.hub.make_active(label, v["id"], None)
    await _look(home)
    await home.hub.pause(label, True, None)
    await home.hub.pause(label, False, None)
    await _look(home)
    rows = (await _ask(ws, "log", label=label))["rows"]
    kinds = [r["kind"] for r in rows]
    assert [k for k in kinds if k != "version_saved"] == ["edited", "version_made_active", "paused", "resumed"], kinds
    made = next(r for r in rows if r["kind"] == "version_made_active")
    # what the switch changed is told with it, and isn't an edit
    assert made["version"] == "Good" and made["items"] == ["automation.porch_on"]
    assert (await _ask(ws, "log_change", label=label, row=made["id"]))["items"]["automation.porch_on"][0]["cfg"]["description"] == "edited"


async def test_a_look_that_still_reads_it_as_it_ran_before_the_switch_makes_no_edit_of_the_switch(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """Home Assistant loads a saved automation a moment after it says it is saved. A look in that moment reads the function as
    it ran before; the look after it sees it as the switch made it, and that is the switch's doing, not an edit."""
    home = await _home(hass, tmp_path)
    ws, label, hub = await hass_ws_client(hass), home.label, home.board.hub
    await _look(home)
    v = await home.board.switch.save(label, "Good")
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    from homeassistant.helpers.dispatcher import async_dispatcher_connect  # noqa: PLC0415

    from custom_components.functions_board import changes  # noqa: PLC0415

    stale, heard = await home.board.switch.state(label), []
    async_dispatcher_connect(hass, changes.SIGNAL_CHANGE, lambda d: heard.append(d["kind"]))
    await hub.make_active(label, v["id"], None)
    # the look right after: Home Assistant still runs it as it was
    real = home.board.switch.state
    home.board.switch.state = lambda *_a, **_k: _as(stale)
    await _look(home)
    home.board.switch.state = real
    await _look(home)
    await _look(home)
    rows = (await _ask(ws, "log", label=label))["rows"]
    kinds = [r["kind"] for r in rows if r["kind"] != "version_saved"]
    assert kinds == ["edited", "version_made_active"], kinds
    assert next(r for r in rows if r["kind"] == "version_made_active")["items"] == ["automation.porch_on"]
    assert changes.EDITED not in heard and changes.MADE_ACTIVE in heard, heard
    # the switch is done with once its change was seen: an edit after it is an edit
    await edit_auto(home, "a1", description="again")
    await _look(home)
    assert [r["kind"] for r in (await _ask(ws, "log", label=label))["rows"] if r["kind"] != "version_saved"] == ["edited", "version_made_active", "edited"]


async def _as(value: Any) -> Any:
    return value


async def test_a_switch_that_changed_nothing_is_done_with_when_its_time_is_up(hass: HomeAssistant, tmp_path: Path, hass_ws_client, freezer) -> None:
    from custom_components.functions_board.entities import SWITCH_SETTLES  # noqa: PLC0415

    home = await _home(hass, tmp_path)
    ws, label, hub = await hass_ws_client(hass), home.label, home.board.hub
    await _look(home)
    v = await home.board.switch.save(label, "Good")
    await hub.make_active(label, v["id"], None)
    await _look(home)
    assert label in hub._switched  # (nothing moved: it may still be on its way)
    hub._switched[label] -= SWITCH_SETTLES + 1
    await _look(home)
    assert label not in hub._switched
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    assert [r["kind"] for r in (await _ask(ws, "log", label=label))["rows"] if r["kind"] not in ("version_saved", "version_made_active")] == ["edited"]


async def test_checks_are_kept_when_they_say_something_new(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    home = await _home(hass, tmp_path)
    ws, label = await hass_ws_client(hass), home.label
    await _look(home)
    put_checks(home.board, label, [{"id": "c1", "name": "Comes on", "steps": [{"op": "next"}], "expect": [{"k": "state"}]}])
    of = home.board.checks.marks(label)["c1"]
    ok, bad = [{"id": "c1", "of": of, "how": "ok", "with": 0}], [{"id": "c1", "of": of, "how": "failed", "why": "it stays off", "with": 0}]
    reader = home.board.reader

    async def kept(rows: list[dict[str, Any]]) -> int:
        # (run on what there is now)
        await _ask(ws, "check_results", label=label, rows=rows, sets=[{**(await reader.given_now(reader.pieces(label))), "items": short_hash(canon(sorted(reader.pieces(label))))}], answers=CHECK_ANSWERS)
        return len([r for r in (await _ask(ws, "log", label=label))["rows"] if r["kind"] == "checks"])

    assert [await kept(ok), await kept(ok), await kept(bad)] == [1, 1, 2]
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    # the same answer, but of what it is now
    assert await kept(bad) == 3
    rows = (await _ask(ws, "log", label=label))["rows"]
    assert [r["kind"] for r in rows] == ["checks", "checks", "edited", "checks"] and rows[1]["failed"][0]["why"] == "it stays off" and rows[1]["failed"][0]["name"] == "Comes on"


async def test_kept_across_a_restart_for_as_long_as_asked(hass: HomeAssistant, tmp_path: Path, hass_ws_client, hass_storage, freezer) -> None:
    home = await _home(hass, tmp_path)
    ws, label, log = await hass_ws_client(hass), home.label, home.board.log
    await _look(home)
    await edit_auto(home, "a1", description="one")
    await _look(home)
    rid = log.rows[label][-1]["id"]
    for st in (log.store, log._blob(label)):
        await st.save_now({"days": log.days, "functions": log.rows} if st is log.store else {"label": label, **log._held[label]})
    # read again: the same list, the same pieces; and what was changed while it was off is an edit, whose time isn't known
    again = FunctionLog(hass, lambda _label: None)
    await again.async_load()
    assert again.rows == log.rows and (await again.change(label, rid)) == (await log.change(label, rid))
    await edit_auto(home, "a1", description="two")
    now = await home.board.switch.now(label)
    await again.look(label, now["items"], False)
    assert again.rows[label][-1]["kind"] == "edited" and again.rows[label][-1]["code"] == "away" and again.rows[label][-1]["items"] == ["automation.porch_on"]
    await _look(home)
    # a month: what is older goes, with its pieces; none: nothing is kept at all
    assert (await _ask(ws, "log_keep", days=30))["days"] == 30
    freezer.tick(31 * 86400)
    assert (await _ask(ws, "log", label=label))["rows"] == [] and (await log.change(label, rid)) is None
    await _ask(ws, "log_keep", days=0)
    await edit_auto(home, "a1", description="three")
    await _look(home)
    assert (await _ask(ws, "log", label=label))["rows"] == []
    assert log.counts() == {"days": 0, "functions": 1, "rows": 0}


async def test_a_function_whose_label_is_gone_leaves_nothing(hass: HomeAssistant, tmp_path: Path) -> None:
    home = await _home(hass, tmp_path)
    log, label = home.board.log, home.label
    await _look(home)
    await edit_auto(home, "a1", description="edited")
    await _look(home)
    assert log.rows[label]
    lr.async_get(hass).async_delete(label)
    await log.drop_gone()
    assert label not in log.rows and label not in log._held


def test_what_counts_as_changed() -> None:
    a = {"dom": "automation", "cfg": {"x": 1}, "on": True, "value": "1"}
    assert differ({"a": a}, {"a": {**a, "on": False, "value": "2"}}) == {}
    assert differ({"a": a}, {"a": {**a, "cfg": {"x": 2}}, "b": a}) == {"a": [a, {**a, "cfg": {"x": 2}}], "b": [None, a]}


async def test_a_piece_deleted_outside_the_board_is_made_again_from_the_log(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """0.39.0: the log has a deleted piece as it was; the engine makes it again the way it makes anything deleted, from a kept
    copy, and it is in its function again."""
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    home = await _home(hass, tmp_path)
    ws, label, eid = await hass_ws_client(hass), home.label, "automation.porch_on"
    await _look(home)
    was = await home.gw.config_stored("automation", "a1")
    # deleted as Home Assistant's own editor would
    status, _ = await home.gw._view_call("automation", "DELETE", "a1")
    await hass.async_block_till_done()
    assert status == 200 and er.async_get(hass).async_get(eid) is None
    await _look(home)
    row = (await _ask(ws, "log", label=label))["rows"][-1]
    before, after = (await _ask(ws, "log_change", label=label, row=row["id"]))["items"][eid]
    assert row["items"] == [eid] and after is None and before["cfg"]["alias"] == was["alias"]
    # one that is there can't be "made again"; nor one the log doesn't have
    await ws.send_json_auto_id({"type": "functions_board/log_remake", "label": label, "row": row["id"], "entity_id": "automation.porch_off"})
    while (msg := await ws.receive_json())["type"] == "event":
        pass
    assert not msg["success"]
    out = await _ask(ws, "log_remake", label=label, row=row["id"], entity_id=eid)
    await hass.async_block_till_done()
    entry = er.async_get(hass).async_get(out["entity_id"])
    assert out["ok"] and out["entity_id"] == eid and entry is not None and label in entry.labels
    assert (await home.gw.config_stored("automation", "a1"))["alias"] == was["alias"]
    # the copy it was made from is let go once it is back
    assert home.board.kept.list() == []
    # asked again now that it is there: refused before anything is kept (no copy left lying about)
    await ws.send_json_auto_id({"type": "functions_board/log_remake", "label": label, "row": row["id"], "entity_id": eid})
    while (msg := await ws.receive_json())["type"] == "event":
        pass
    assert not msg["success"] and home.board.kept.list() == []


async def test_an_edit_made_by_another_functions_switch_says_by_what(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    """(0.39.0b5) A version made active in one function rewrote a piece this one has too: the edit found here says which
    function's version it was. Without that, the row read like someone's hand in the editor."""
    from custom_components.functions_board import changes

    home = await _home(hass, tmp_path)
    ws, label = await hass_ws_client(hass), home.label
    await _look(home)
    changes.because(hass, label, function="Garden", version="Summer", pieces=["Porch on"])
    await edit_auto(home, "a1", description="by the other")
    await _look(home)
    row = (await _ask(ws, "log", label=label))["rows"][-1]
    assert row["kind"] == "edited" and row["code"] == "by_switch" and row["why"] == "Garden" and row["version"] == "Summer" and row["items"] == ["automation.porch_on"]
    # an edit long after it is an edit of its own
    hass.data[changes.CAUSES][label]["at"] -= changes.CAUSE_FOR + 1
    await edit_auto(home, "a1", description="by a hand")
    await _look(home)
    row = (await _ask(ws, "log", label=label))["rows"][-1]
    assert row["kind"] == "edited" and "code" not in row and "why" not in row


async def test_a_switch_that_rewrote_a_shared_piece_has_it_in_its_row(hass: HomeAssistant, tmp_path: Path, hass_ws_client) -> None:
    from custom_components.functions_board import changes

    home = await _home(hass, tmp_path)
    ws, label = await hass_ws_client(hass), home.label
    changes.said(hass, label, changes.MADE_ACTIVE, version="First", by="automation", also_changed=["Porch on"], also_in=["Garden"])
    changes.said(hass, label, changes.MADE_ACTIVE, version="Second", by="automation")
    await hass.async_block_till_done()
    rows = [r for r in (await _ask(ws, "log", label=label))["rows"] if r["kind"] == "version_made_active"]
    assert rows[0]["code"] == "shared" and rows[0]["why"] == "Porch on; Garden" and "code" not in rows[1] and "why" not in rows[1]


async def test_which_version_the_home_had_at_a_moment(hass: HomeAssistant, tmp_path: Path, freezer) -> None:
    """(0.39.0b16) What an automation was in the middle of is so of the version there was then: Home Assistant says it of the one it runs, for as long as it has
    had that; the list of changes of those before; and where neither does, nobody says one."""
    home = await _home(hass, tmp_path)
    log, eid, asrun = home.board.log, "automation.porch_on", AsRun(hass, lambda: home.board.log)
    await _look(home)
    first, at = steps_now(hass, eid), [time.time()]
    log._held[home.label]["since"] = at[0]
    for mode in ("queued", "parallel"):
        freezer.tick(1000)
        await edit_auto(home, "a1", mode=mode)
        await _look(home)
        at.append(time.time())
    freezer.tick(1000)
    had = [await asrun.at(eid, t) for t in (at[0] + 500, at[1] + 500, at[2] + 500, time.time())]
    modes = [None if cfg is None else cfg.get("mode", "none") for cfg in had]
    assert modes == [first.get("mode", "none"), "queued", "parallel", "parallel"] and first.get("mode") not in ("queued", "parallel")
    # by its mark, which says nothing of its name; the one that is running, and one of those before
    assert (await asrun.of(eid, version({**first, "alias": "Another name"})))["actions"] == first["actions"] and (await asrun.of(eid, version(steps_now(hass, eid))))["mode"] == "parallel"
    # nobody can say: before it was all seen, right before an edit was, one that changed while Home Assistant was off, one in no function, one nobody has
    assert await asrun.at(eid, at[0] - 5) is None and await asrun.at(eid, at[1] - 5) is None and await asrun.of(eid, "0") is None
    assert await log.config_at("automation.elsewhere", at[1] + 500) is None
    log.rows[home.label][-1]["code"] = "away"
    assert await asrun.at(eid, at[1] + 500) is None
    # (one made from a blueprint is in the list as what it was made from: which steps those were then isn't)
    log.rows[home.label][-1]["code"], made = "", {"use_blueprint": {"path": "a.yaml", "input": {}}}
    for one in log._held[home.label]["changes"].values():
        one[eid] = [{**x, "cfg": made} for x in one.get(eid) or ()]
    assert await log.config_at(eid, at[1] + 500) == made and await asrun.at(eid, at[1] + 500) is None
    # (0.39.2) unless it was made from the same then as it is now, of a blueprint that is the same too
    log._held[home.label]["last"][eid] = {**log._held[home.label]["last"][eid], "cfg": made, "bp": "b1"}
    for mark, known in (("b1", True), ("b2", False), (None, False)):
        for one in log._held[home.label]["changes"].values():
            one[eid] = [{**x, "bp": mark} for x in one.get(eid) or ()]
        assert (await asrun.at(eid, at[1] + 500) is not None) is known, mark
    # ... and with no list, only the one that is running
    alone = AsRun(hass)
    assert await alone.at(eid, at[1] + 500) is None and (await alone.at(eid, time.time()))["mode"] == "parallel" and await alone.of(eid, version(first)) is None
    await log.keep(0)
    assert await asrun.at(eid, at[1] + 500) is None
