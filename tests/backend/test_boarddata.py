"""The board's own data changed in one place (boarddata.py, 0.39.0b9): all of a change or none of it, each part told what it was
read as, how much there can be, and the way back. And how checks came out, kept with what they were run on."""

from __future__ import annotations

import asyncio
from datetime import timedelta
import json
import os
from pathlib import Path
from typing import Any

import pytest
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.functions_board import DATA_KEY
from custom_components.functions_board.bench.marks import mark_of
from custom_components.functions_board.boarddata import change, change_now, layout_mark
from custom_components.functions_board.const import CHECK_ANSWERS
from custom_components.functions_board.prints import mark
from custom_components.functions_board.sources import rule_of
from custom_components.functions_board.storage import WriteFailed

from fb_home import edit_auto
from test_entities import _home


def ck(cid: str, name: str = "", **more: Any) -> dict[str, Any]:
    return {"id": cid, "name": name or cid, "at": 1, "start": {}, "items": [], "answers": [], "steps": [{"op": "next"}], "expect": [{"k": "state", "id": "light.a", "state": "on"}], **more}


def rules(n: int) -> dict[str, Any]:
    return ck("fn-rules", "Rules", expect=[{"k": "atmost", "id": "light.a", "is": "on", "secs": i + 1} for i in range(n)])


@pytest.fixture
async def board(hass: HomeAssistant) -> Any:
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    return hass.data[DATA_KEY]


def add(hass: HomeAssistant, board: Any, label: str, *rows: dict[str, Any]) -> dict[str, Any]:
    res = change(hass, board, [{"op": "check", "label": label, "id": r["id"], "on": None, "to": r} for r in rows])
    assert res["done"], res
    return res


def ids(board: Any, label: str) -> list[str]:
    return [r["id"] for r in board.checks.get(label)]


async def test_one_check_made_changed_and_taken_out_and_each_taken_back(hass: HomeAssistant, board: Any) -> None:
    made = add(hass, board, "garage", ck("a"), ck("b"), ck("c"))
    assert made["checks"]["garage"] == [ck("a"), ck("b"), ck("c")] and set(made["marks"]["garage"]) == {"a", "b", "c"} and made["check_revs"] == {"garage": 1}
    m = board.checks.marks("garage")
    edit = change(hass, board, [{"op": "check", "label": "garage", "id": "b", "on": m["b"], "to": ck("b", "Other")}])
    assert edit["done"] and [r["name"] for r in board.checks.get("garage")] == ["a", "Other", "c"]
    gone = change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": m["a"], "to": None}])
    assert gone["done"] and ids(board, "garage") == ["b", "c"]
    # what each answers with takes it back, to the place it was in; and that answers with what makes it again
    back = change(hass, board, gone["undo"])
    assert back["done"] and ids(board, "garage") == ["a", "b", "c"]
    assert change(hass, board, back["undo"])["done"] and ids(board, "garage") == ["b", "c"]
    assert change(hass, board, edit["undo"])["done"] and [r["name"] for r in board.checks.get("garage")] == ["b", "c"]
    # the first change, taken back after all of it is as it left it again
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": None, "to": ck("a"), "at": 0}])["done"]
    assert change(hass, board, made["undo"])["done"] and ids(board, "garage") == []


async def test_nothing_is_written_over_what_changed_since(hass: HomeAssistant, board: Any) -> None:
    """A2, A4: what a change was read as is named, and another there now is told, with all of the change left undone."""
    add(hass, board, "garage", ck("a"), ck("b"))
    m = board.checks.marks("garage")
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": m["a"], "to": ck("a", "Theirs")}])["done"]
    rev = board.checks.rev("garage")
    res = change(hass, board, [{"op": "check", "label": "garage", "id": "b", "on": m["b"], "to": None}, {"op": "check", "label": "garage", "id": "a", "on": m["a"], "to": ck("a", "Mine")}])
    assert not res["done"] and res["changed"] == [{"op": 1, "label": "garage", "id": "a", "now": ck("a", "Theirs"), "mark": board.checks.marks("garage")["a"]}]
    assert ids(board, "garage") == ["a", "b"] and board.checks.rev("garage") == rev, "none of it"
    # one deleted meanwhile, one made meanwhile
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "x", "on": m["a"], "to": ck("x")}])["changed"][0]["now"] is None
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": None, "to": ck("a", "New")}])["changed"][0]["now"]["name"] == "Theirs"
    # an edit of another check is no reason to refuse
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "b", "on": m["b"], "to": ck("b", "Mine")}])["done"]
    # said by whoever asks that it is to go over it all the same
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": m["a"], "to": ck("a", "Mine")}], force=True)["done"]
    assert [r["name"] for r in board.checks.get("garage")] == ["Mine", "Mine"]


async def test_the_key_order_of_what_was_read_is_no_change(hass: HomeAssistant, board: Any) -> None:
    add(hass, board, "garage", ck("a"))
    was = board.checks.marks("garage")["a"]
    turned = dict(reversed(list(ck("a").items())))
    res = change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": was, "to": turned}])
    assert res["done"] and res["marks"]["garage"]["a"] == was


async def test_as_many_as_there_can_be_and_no_more(hass: HomeAssistant, board: Any) -> None:
    """A1, A8: 49 and one, 50 and one; the rules take no place; and too much is said in numbers, with nothing written."""
    add(hass, board, "garage", *[ck(f"c{i}") for i in range(49)])
    add(hass, board, "garage", ck("c49"))
    add(hass, board, "garage", rules(3))
    assert len(board.checks.get("garage")) == 51 and ids(board, "garage")[0] == "fn-rules", "an older board takes fifty of them: the rules first"
    res = change(hass, board, [{"op": "check", "label": "garage", "id": "c50", "on": None, "to": ck("c50")}])
    assert res == {"done": False, "over": [{"what": "checks", "label": "garage", "n": 51, "most": 50}]}
    assert len(board.checks.get("garage")) == 51
    # 101 rules, and a hundred
    m = board.checks.marks("garage")["fn-rules"]
    res = change(hass, board, [{"op": "check", "label": "garage", "id": "fn-rules", "on": m, "to": rules(101)}])
    assert res["over"] == [{"what": "rules", "label": "garage", "id": "fn-rules", "n": 101, "most": 100}]
    assert change(hass, board, [{"op": "check", "label": "garage", "id": "fn-rules", "on": m, "to": rules(100)}])["done"]
    # too big, one function's
    big = [ck(f"b{i}", start={"light.a": {"state": "on", "attributes": {"x": "y" * 30000}}}) for i in range(40)]
    res = change(hass, board, [{"op": "check", "label": "porch", "id": r["id"], "on": None, "to": r} for r in big])
    assert res["over"][0]["what"] == "checks_bytes" and res["over"][0]["most"] == 1_000_000 and board.checks.get("porch") == []


async def test_two_big_lists_trade_places_and_all_of_them_too_much(hass: HomeAssistant, board: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from custom_components.functions_board import boarddata  # noqa: PLC0415

    monkeypatch.setattr(boarddata, "MAX_CHECKS_BYTES", 800)
    some = [ck(f"c{i}") for i in range(4)]
    assert 400 < boarddata.json_len(some) < 800
    add(hass, board, "a", *some)
    parts = [*[{"op": "check", "label": "a", "id": r["id"], "on": board.checks.marks("a")[r["id"]], "to": None} for r in some], *[{"op": "check", "label": "b", "id": r["id"], "on": None, "to": r} for r in some]]
    assert change(hass, board, parts)["done"] and ids(board, "a") == [] and len(ids(board, "b")) == 4
    res = change(hass, board, [{"op": "check", "label": "a", "id": r["id"], "on": None, "to": r} for r in some])
    assert res["over"][0]["what"] == "all_checks_bytes"
    # what is too much already never stands in the way of less
    monkeypatch.setattr(boarddata, "MAX_CHECKS_BYTES", 10)
    assert change(hass, board, [{"op": "check", "label": "b", "id": "c0", "on": board.checks.marks("b")["c0"], "to": None}])["done"]


async def test_a_check_moves_as_it_is_stored(hass: HomeAssistant, board: Any) -> None:
    """A3: with what the board that asks can't read of it; its id and its name aside."""
    later = ck("k", expect=[{"k": "state", "id": "light.a", "state": "on"}, {"k": "future", "id": "cover.garage_door", "extra": 42}], mood="new")
    only = ck("only", expect=[{"k": "future", "id": "cover.garage_door"}])
    add(hass, board, "filter", later, ck("z"), only)
    add(hass, board, "garage", ck("k", "Here already"))
    m = board.checks.marks("filter")
    res = change(hass, board, [
        {"op": "move", "label": "filter", "id": "k", "on": m["k"], "into": "garage", "as": "k-2", "name": "k (Furnace filter)"},
        {"op": "move", "label": "filter", "id": "only", "on": m["only"], "into": "garage"},
    ])
    assert res["done"] and ids(board, "filter") == ["z"]
    assert board.checks.get("garage")[1:] == [{**later, "id": "k-2", "name": "k (Furnace filter)"}, only]
    assert change(hass, board, res["undo"])["done"]
    assert board.checks.get("filter") == [later, ck("z"), only] and ids(board, "garage") == ["k"]
    # an id that is taken there, or one that isn't here: told, nothing moved
    assert change(hass, board, [{"op": "move", "label": "filter", "id": "k", "on": m["k"], "into": "garage"}])["changed"][0]["now"]["name"] == "Here already"
    assert change(hass, board, [{"op": "move", "label": "filter", "id": "gone", "on": "x", "into": "garage"}])["changed"][0]["now"] is None


async def test_a_layout_by_its_revision_and_by_what_it_holds(hass: HomeAssistant, board: Any) -> None:
    one, two = {"nodes": {"a.b": {"x": 1, "y": 2}}, "view": {"x": 0}}, {"nodes": {"a.b": {"x": 5, "y": 2}}}
    r = change(hass, board, [{"op": "layout", "label": "garage", "on": 0, "to": {**one, "paused": True}}, {"op": "function", "label": "garage", "to": "in"}])
    assert r["done"] and r["revs"] == {"garage": 1} and r["functions"] == ["garage"] and board.data["layouts"]["garage"] == one, "a pause is no layout's"
    assert change(hass, board, [{"op": "layout", "label": "garage", "on": 0, "to": two}])["changed"] == [{"op": 0, "label": "garage", "layout": True, "now": one, "rev": 1}]
    was = change(hass, board, [{"op": "layout", "label": "garage", "on": 1, "to": two}])
    assert was["done"] and was["undo"] == [{"op": "layout", "label": "garage", "set": [{"at": ["nodes", "a.b", "x"], "on": mark(5), "to": 1}]}]
    # where someone was looking moves the revision on, and is no change of what it holds: taken back all the same
    assert change(hass, board, [{"op": "layout", "label": "garage", "on": 2, "to": {**two, "view": {"x": 9}}}])["done"] and board.revs["garage"] == 3
    assert change(hass, board, was["undo"])["done"] and board.data["layouts"]["garage"] == {**one, "view": {"x": 9}}, "where they were looking stays"
    assert "changed" in change(hass, board, was["undo"])
    assert change(hass, board, was["undo"], force=True)["done"]
    # gone, and its count kept (begun again at 0, an old board's would pass for current)
    gone = change(hass, board, [{"op": "layout", "label": "garage", "on": layout_mark(one), "to": None}])
    assert gone["done"] and "garage" not in board.data["layouts"] and board.revs["garage"] == 5
    back = change(hass, board, gone["undo"])
    assert back["done"] and board.data["layouts"]["garage"]["nodes"] == one["nodes"]
    # made again whole, it is taken off again whole, and only as it was left
    assert change(hass, board, [{"op": "layout", "label": "garage", "on": 6, "to": two}])["done"] and "changed" in change(hass, board, back["undo"])
    assert change(hass, board, [{"op": "layout", "label": "garage", "on": 7, "to": one}])["done"] and change(hass, board, back["undo"])["done"]
    for bad in ({"nodes": {"a.b": {"x": "1", "y": 2}}}, {"frames": [{"id": "no good!"}]}, {"nodes": []}):
        assert change(hass, board, [{"op": "layout", "label": "garage", "on": None, "to": bad}])["bad"], bad


async def test_a_layout_taken_back_place_by_place(hass: HomeAssistant, board: Any) -> None:
    """What a change did to a layout is taken back where it is still so; a box moved since is no reason to refuse."""
    was = {"nodes": {"a.old": {"x": 1, "y": 1}, "b.b": {"x": 2, "y": 2}}, "pins": [{"k": "a.old", "sig": "1"}]}
    change(hass, board, [{"op": "layout", "label": "garage", "on": 0, "to": was}])
    r = change(hass, board, [{"op": "layout", "label": "garage", "on": 1, "to": {"nodes": {"a.new": {"x": 1, "y": 1}, "b.b": {"x": 2, "y": 2}}, "pins": [{"k": "a.new", "sig": "1"}]}}])
    assert [x["at"] for x in r["undo"][0]["set"]] == [["nodes", "a.old"], ["nodes", "a.new"], ["pins"]]
    now = board.data["layouts"]["garage"]
    change(hass, board, [{"op": "layout", "label": "garage", "on": 2, "to": {**now, "nodes": {**now["nodes"], "b.b": {"x": 50, "y": 2}}, "dir": "down"}}])
    held = board.data["layouts"]["garage"]
    back = change(hass, board, r["undo"])
    assert back["done"] and board.data["layouts"]["garage"] == {"nodes": {"b.b": {"x": 50, "y": 2}, "a.old": {"x": 1, "y": 1}}, "pins": was["pins"], "dir": "down"}
    assert held["nodes"]["a.new"] == {"x": 1, "y": 1}, "what someone still holds of it isn't changed under them"
    assert change(hass, board, back["undo"])["done"] and board.data["layouts"]["garage"] == held
    # the place itself changed since: told
    change(hass, board, [{"op": "layout", "label": "garage", "on": board.revs["garage"], "to": {**held, "pins": []}}])
    assert change(hass, board, r["undo"])["changed"][0]["at"] == ["pins"]
    for bad in ([{"at": []}], [{"at": ["nodes", 1]}], "x"):
        assert change(hass, board, [{"op": "layout", "label": "garage", "set": bad}])["bad"]


async def test_more_pins_than_a_layout_holds(hass: HomeAssistant, board: Any) -> None:
    pins = [{"k": "automation.a", "sig": str(i)} for i in range(201)]
    res = change(hass, board, [{"op": "layout", "label": "garage", "on": 0, "to": {"nodes": {}, "pins": pins}}])
    assert res["over"] == [{"what": "pins", "label": "garage", "n": 201, "most": 200}]
    assert change(hass, board, [{"op": "layout", "label": "garage", "on": 0, "to": {"nodes": {}, "pins": pins[:200], "panel": {"groups": [{"id": f"g{i}"} for i in range(50)]}}}])["done"]
    res = change(hass, board, [{"op": "layout", "label": "garage", "on": 1, "to": {"nodes": {}, "panel": {"groups": [{"id": f"g{i}"} for i in range(51)]}}}])
    assert res["over"][0]["what"] == "panel.groups"


async def test_the_list_of_functions(hass: HomeAssistant, board: Any) -> None:
    for label in ("a", "b", "c"):
        change(hass, board, [{"op": "function", "label": label, "to": "in"}])
    out = change(hass, board, [{"op": "function", "label": "b", "to": "out"}])
    assert out["functions"] == ["a", "c"] and out["fn_rev"] == board.fn_rev
    rev = board.fn_rev
    # (0.39.0b10: the list was left out, and the board that asked, with a label gone that another board had seen to, couldn't go on)
    again = change(hass, board, [{"op": "function", "label": "b", "to": "out"}])
    assert again["done"] and board.fn_rev == rev, "out already: nothing to save"
    assert again["functions"] == ["a", "c"] and again["fn_rev"] == rev, "... and how the list is"
    assert change(hass, board, out["undo"])["functions"] == ["a", "b", "c"]
    turned = change(hass, board, [{"op": "functions", "to": ["c", "b", "a", "c"], "on": board.fn_rev}])
    assert turned["functions"] == ["c", "b", "a"]
    assert change(hass, board, [{"op": "functions", "to": ["a"], "on": 1}])["changed"][0]["functions"] == ["c", "b", "a"]


async def test_asked_only_how_it_would_go(hass: HomeAssistant, board: Any) -> None:
    told: list[Any] = []
    board.notify = lambda _h, c: told.append(c)
    res = change(hass, board, [{"op": "check", "label": "garage", "id": "a", "on": None, "to": ck("a")}], dry=True)
    assert res["done"] and res["dry"] and board.checks.get("garage") == [] and told == []
    add(hass, board, "garage", ck("a"))
    assert told == [{"what": "checks", "label": "garage", "client": ""}]


async def test_on_the_disk_before_it_is_called_done(hass: HomeAssistant, board: Any, hass_storage: dict[str, Any]) -> None:
    """What can't be written is taken back, both stores of it, and said."""
    add(hass, board, "filter", ck("a"))
    parts = [{"op": "move", "label": "filter", "id": "a", "on": board.checks.marks("filter")["a"], "into": "garage"}, {"op": "function", "label": "garage", "to": "in"}]
    real = board.store.save_now

    async def full(_data: Any) -> None:
        raise WriteFailed("no room")

    board.store.save_now = full
    with pytest.raises(WriteFailed):
        await change_now(hass, board, parts)
    assert ids(board, "filter") == ["a"] and ids(board, "garage") == [] and "garage" not in (board.data.get("functions") or [])
    board.store.save_now = real
    res = await change_now(hass, board, [{**parts[0], "on": board.checks.marks("filter")["a"]}, parts[1]])
    assert res["done"] and [r["id"] for r in hass_storage["functions_board.checks"]["data"]["functions"]["garage"]] == ["a"] and hass_storage["functions_board"]["data"]["functions"] == ["garage"]


async def test_what_is_no_change_is_said(hass: HomeAssistant, board: Any, hass_ws_client: Any) -> None:
    for part, why in (
        ({"op": "sweep", "label": "a"}, "no such change"),
        ({"op": "check", "id": "a", "to": None}, "no function named"),
        ({"op": "check", "label": "a", "id": "no good!", "to": None}, "no check named"),
        ({"op": "check", "label": "a", "id": "b", "on": None, "to": ck("c")}, "another id"),
        ({"op": "check", "label": "a", "id": "b", "on": None, "to": ck("b", steps=[])}, "a step and something to expect"),
        ({"op": "function", "label": "a", "to": "maybe"}, "put in the list"),
        ({"op": "layout", "label": "a", "on": None, "to": "x"}, "an object"),
    ):
        res = change(hass, board, [part])
        assert not res["done"] and why in res["bad"][0]["why"], (part, res)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/change", "parts": [{"op": "checks", "label": "a", "to": []}]})
    assert (await ws.receive_json())["result"] == {"done": False, "bad": [{"op": 0, "why": "no such change"}]}, "a board names what it changes"
    await ws.send_json_auto_id({"type": "functions_board/change", "parts": [{"op": "check", "label": "a", "id": "k", "on": None, "to": ck("k")}], "now": True, "client": "me"})
    r = (await ws.receive_json())["result"]
    assert r["done"] and r["checks"]["a"] == [ck("k")] and r["undo"] == [{"op": "check", "label": "a", "id": "k", "on": r["marks"]["a"]["k"], "to": None, "back": {"op": "check", "label": "a", "id": "k", "on": None, "to": ck("k")}}]
    await ws.send_json_auto_id({"type": "functions_board/checks"})
    assert (await ws.receive_json())["result"]["marks"] == r["marks"]


# ---------- how they came out


async def _ask(ws: Any, kind: str, **data: Any) -> Any:
    await ws.send_json_auto_id({"type": f"functions_board/{kind}", **data})
    r = await ws.receive_json()
    assert r["success"], r
    return r["result"]


def _items(*names: str) -> str:
    """The automations and scripts a run was handed to begin with, as the board marks them."""
    from custom_components.functions_board.prints import canon, short_hash  # noqa: PLC0415

    return short_hash(canon(sorted(names)))


def _set(hass: HomeAssistant, *names: str) -> dict[str, str | None]:
    """What a board's run was given, as it marks it: the configs Home Assistant hands out, each by its fingerprint."""
    from homeassistant.helpers.entity_component import DATA_INSTANCES  # noqa: PLC0415

    from custom_components.functions_board.prints import canon, short_hash  # noqa: PLC0415

    ents = {n: hass.data[DATA_INSTANCES][n.split(".", 1)[0]].get_entity(n) for n in names}
    return {n: short_hash(canon(json.loads(json.dumps(e.raw_config, default=str)))) if e is not None else None for n, e in ents.items()} | {"items": _items(*names)}


async def test_how_checks_came_out_is_kept_with_what_it_is_of(hass: HomeAssistant, tmp_path: Path, hass_ws_client: Any, hass_storage: dict[str, Any]) -> None:
    """A16, N1: one place for every board, and never the answer of a check, a rule or a config that is another now."""
    home = await _home(hass, tmp_path)
    ws, board, label = await hass_ws_client(hass), home.board, home.label
    add(hass, board, label, ck("a", "Comes on"), ck("b", "Goes off"))
    m = board.checks.marks(label)
    own = sorted(board.reader.pieces(label))
    assert len(own) >= 2
    given = {"sets": [_set(hass, *own)], "answers": CHECK_ANSWERS}
    rows = [{"id": "a", "of": m["a"], "how": "ok", "with": 0}, {"id": "b", "of": m["b"], "how": "failed", "why": "it stays on", "with": 0}]
    got = await _ask(ws, "check_results", label=label, rows=rows, **given)
    assert got["took"] == ["a", "b"] and {k: (r["how"], r["current"]) for k, r in got["results"].items()} == {"a": ("ok", True), "b": ("failed", True)} and got["results"]["b"]["why"] == "it stays on"
    assert (await _ask(ws, "checks"))["results"][label]["a"]["current"] is True
    # (0.39.0b16, an outside audit, A) which run is kept is told with it, so a board can tell its own run from one it never heard of. The same
    # run told again is that run still, and no news to the other boards; one that came out otherwise is another, and is
    run = {k: r["run"] for k, r in got["results"].items()}
    heard: list[Any] = []
    real, board.notify = board.notify, lambda h, c: heard.append(c)
    again = await _ask(ws, "check_results", label=label, rows=rows, **given)
    assert all(isinstance(v, str) and v for v in run.values()) and run["a"] != run["b"], "0.39.0b16 the run that is kept has a mark of its own"
    assert again["took"] == ["a", "b"] and {k: r["run"] for k, r in again["results"].items()} == run and not [c for c in heard if c["what"] == "results"], "0.39.0b16 a run told again is no news"
    other = await _ask(ws, "check_results", label=label, rows=[{**rows[0], "how": "failed", "why": "it stays off"}], **given)
    assert other["results"]["a"]["run"] != run["a"] and other["results"]["b"]["run"] == run["b"] and [c["what"] for c in heard if c["what"] == "results"] == ["results"], "0.39.0b16 a run that came out otherwise is another, and the boards hear of it"
    board.notify = real
    assert (await _ask(ws, "check_results", label=label, rows=rows, **given))["results"]["a"]["run"] == run["a"]
    # a check that is another now: told as one from before, and an answer about it as it was isn't taken
    assert change(hass, board, [{"op": "check", "label": label, "id": "a", "on": m["a"], "to": ck("a", "Comes on", at=2)}])["done"]
    now = await _ask(ws, "checks", label=label)
    assert now["results"]["a"]["current"] is False and now["results"]["b"]["current"] is True
    assert (await _ask(ws, "check_results", label=label, rows=[rows[0]], **given))["took"] == []
    # a page of the version before, still open, doesn't say what its runs were given: answered, and what is kept stays
    old = await _ask(ws, "check_results", label=label, rows=[{k: v for k, v in rows[1].items() if k != "with"} | {"how": "ok"}])
    assert old["took"] == [] and (old["results"]["b"]["how"], old["results"]["b"]["current"]) == ("failed", True)
    # a rule more, and what each was held to is another
    assert change(hass, board, [{"op": "check", "label": label, "id": "fn-rules", "on": None, "to": rules(1)}])["done"]
    assert (await _ask(ws, "checks", label=label))["results"]["b"]["current"] is False
    m = board.checks.marks(label)
    rows = [{"id": k, "of": m[k], "how": "ok", "with": 0} for k in ("a", "b")]
    assert (await _ask(ws, "check_results", label=label, rows=rows, **given))["took"] == [], "run without the rule there is now"
    assert (await _ask(ws, "check_results", label=label, rows=rows, rules=m["fn-rules"], **{**given, "answers": 0}))["took"] == [], "by a sandbox that answers otherwise"
    assert (await _ask(ws, "check_results", label=label, rows=rows, rules=m["fn-rules"], **given))["took"] == ["a", "b"]
    # an automation edited: what they ran on is another, once it is looked at
    told: list[Any] = []
    real, board.notify = board.notify, lambda h, c: told.append(c)
    await board.hub.async_look()
    assert all(r["current"] for r in (await _ask(ws, "checks", label=label))["results"].values()) and not [t for t in told if t["what"] == "results"]
    await edit_auto(home, "a1", description="edited")
    await board.hub.async_look()
    assert [t for t in told if t["what"] == "results"] == [{"what": "results", "label": label, "client": ""}]
    assert not any(r["current"] for r in (await _ask(ws, "checks", label=label))["results"].values())
    board.notify = real
    # (0.39.0b11, U01) an answer worked out on what ran before, heard now, is no answer to what runs now, however late it comes: it
    # was kept as one, with the configuration of the moment it was heard
    late = await _ask(ws, "check_results", label=label, rows=rows, rules=m["fn-rules"], **given)
    assert late["took"] == [] and not any(r["current"] for r in late["results"].values())
    # a setting's value is no part of it: a check has its own
    given = {**given, "sets": [_set(hass, *own)]}
    assert (await _ask(ws, "check_results", label=label, rows=rows, rules=m["fn-rules"], **given))["took"] == ["a", "b"]
    await home.gw.set_value("input_number.minutes", 9)
    await hass.async_block_till_done()
    await board.hub.async_look()
    assert all(r["current"] for r in (await _ask(ws, "checks", label=label))["results"].values())
    # one deleted takes its answer with it; the rest is kept across a restart
    assert change(hass, board, [{"op": "check", "label": label, "id": "a", "on": m["a"], "to": None}])["done"]
    await board.checks.save_now()
    assert list(hass_storage["functions_board.checks"]["data"]["results"][label]) == ["b"]
    from custom_components.functions_board.checks import Checks  # noqa: PLC0415

    again = Checks(hass)
    hass_storage["functions_board.checks"]["data"]["results"][label]["ghost"] = {"of": "x", "how": "ok", "at": 1}
    await again.async_load()
    now = await board.reader.given_now({k for s in given["sets"] for k in s})
    assert list(again.results[label]) == ["b"] and again.said(label, now, set(own))["b"]["current"] is True
    # not known yet (Home Assistant starting) isn't "still so", and neither is an answer from before what it was given was kept
    assert again.said(label, None, set(own))["b"]["current"] is None and again.said(label, {}, set(own))["b"]["current"] is None
    old = Checks(hass)
    del hass_storage["functions_board.checks"]["data"]["given"]
    await old.async_load()
    assert old.said(label, now, set(own))["b"]["current"] is None


async def test_two_answers_are_told_apart_by_their_look(hass: HomeAssistant, tmp_path: Path, hass_ws_client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """0.39.0b16 (seen under jitter): each answer that says how checks stand says which look it is of, and a look is one: what Home
    Assistant runs is read and held against the answers with no other look, and no new answer, in between."""
    home = await _home(hass, tmp_path)
    ws, board, label = await hass_ws_client(hass), home.board, home.label
    add(hass, board, label, ck("a", "Comes on"))
    own = sorted(board.reader.pieces(label))
    told = {"label": label, "rows": [{"id": "a", "of": board.checks.marks(label)["a"], "how": "ok", "with": 0}], "sets": [_set(hass, *own)], "answers": CHECK_ANSWERS}
    one, two, three = await _ask(ws, "checks"), await _ask(ws, "check_results", **told), await _ask(ws, "checks", label=label)
    born = {x["look"][0] for x in (one, two, three)}
    assert len(born) == 1 and one["look"][1] < two["look"][1] < three["look"][1]
    # one that reads slowly, and an answer told while it does: the answer is kept after it, in a look of its own
    real, gate, order = board.reader.given_now, asyncio.Event(), []

    async def slow(names: Any) -> Any:
        n = len(order)
        order.append("in")
        now = await real(names)
        if n == 0:
            await gate.wait()
        order.append("out")
        return now

    monkeypatch.setattr(board.reader, "given_now", slow)
    first = hass.async_create_task(board.check_results([label]))
    await asyncio.sleep(0)
    second = hass.async_create_task(board.check_results([label]))
    for _ in range(5):
        await asyncio.sleep(0)
    gate.set()
    await asyncio.gather(first, second)
    assert order == ["in", "out", "in", "out"]
    # started again, its numbers begin again: another start is said, so none of them is taken for an older one
    from custom_components.functions_board.checks import Checks  # noqa: PLC0415

    assert Checks(hass).look()[0] not in born


async def test_an_answer_is_of_everything_its_run_was_given(hass: HomeAssistant, tmp_path: Path, hass_ws_client: Any) -> None:
    """0.39.0b11 (U01): of a script of another function that was called on the way, of a piece the function got since, of a helper's
    rule; and each of them put back as it was makes it an answer again. Nothing else in the home is any part of it."""
    home = await _home(hass, tmp_path)
    ws, board, label = await hass_ws_client(hass), home.board, home.label
    add(hass, board, label, ck("a", "Comes on"))
    for sid in ("elsewhere", "third"):
        await home.gw.config_save("script", sid, {"alias": sid, "sequence": []})
    await hass.async_block_till_done()
    m, own, other, third = board.checks.marks(label), sorted(board.reader.pieces(label)), "script.elsewhere", "script.third"
    rows = [{"id": "a", "of": m["a"], "how": "ok", "with": 0}]
    full = {**_set(hass, *own, other), "items": _items(*own), "rule:binary_sensor.none": None, "script.not_there": None}
    how = lambda: _ask(ws, "checks", label=label)  # noqa: E731
    assert (await _ask(ws, "check_results", label=label, rows=rows, sets=[full], answers=CHECK_ANSWERS))["took"] == ["a"]
    assert (await how())["results"]["a"]["current"] is True
    # short of a piece of the function, or of another one's configuration: no answer about this function
    for wrong in ({k: v for k, v in full.items() if k != own[0]}, {**full, own[0]: "0" * 16}, {**full, other: "0" * 16}, {**full, "rule:binary_sensor.none": "1" * 16}, {**full, "script.not_there": "1" * 16}):
        assert (await _ask(ws, "check_results", label=label, rows=rows, sets=[wrong], answers=CHECK_ANSWERS))["took"] == [], wrong
    assert (await _ask(ws, "check_results", label=label, rows=[{**rows[0], "with": 3}], sets=[full], answers=CHECK_ANSWERS))["took"] == []
    # only the called one changes: it is no answer any more
    told: list[Any] = []
    real, board.notify = board.notify, lambda h, c: told.append(c)
    await board.hub.async_look()
    uid = er.async_get(hass).async_get(other).unique_id
    was = await home.gw.config_stored(other.split(".", 1)[0], uid)
    await home.gw.config_save(other.split(".", 1)[0], uid, {**was, "description": "another"})
    await hass.async_block_till_done()
    assert (await how())["results"]["a"]["current"] is False
    await board.hub.async_look()
    assert {"what": "results", "label": label, "client": ""} in told
    board.notify = real
    # as it was, and it is one again
    await home.gw.config_save(other.split(".", 1)[0], uid, was)
    await hass.async_block_till_done()
    assert (await how())["results"]["a"]["current"] is True
    # a piece the function gets since: the check hasn't been run with it
    er.async_get(hass).async_update_entity(other, labels={label})
    assert (await how())["results"]["a"]["current"] is False, "met on the way before, it is part of the scenario now"
    er.async_get(hass).async_update_entity(other, labels=set())
    assert (await how())["results"]["a"]["current"] is True
    er.async_get(hass).async_update_entity(third, labels={label})
    assert (await how())["results"]["a"]["current"] is False
    er.async_get(hass).async_update_entity(third, labels=set())
    # (0.39.0b12, an outside audit: B01) one that leaves the function is there as it was, and no part of it any more
    er.async_get(hass).async_update_entity(own[0], labels=set())
    assert (await how())["results"]["a"]["current"] is False
    late = await _ask(ws, "check_results", label=label, rows=rows, sets=[full], answers=CHECK_ANSWERS)
    assert late["took"] == [] and late["other"] == ["a"] and late["known"] is True


async def test_an_answer_is_of_what_the_home_adds_to_its_run(hass: HomeAssistant, tmp_path: Path, hass_ws_client: Any) -> None:
    """0.39.0b12 (an outside audit, B02): which automations are on, the home's time zone, and which entity an id of the registry stands
    for. Each is told by its own look, a moment after; and one that can't be told keeps no known difference from being one."""
    home = await _home(hass, tmp_path)
    ws, board, label = await hass_ws_client(hass), home.board, home.label
    add(hass, board, label, ck("a", "Comes on"))
    m, own = board.checks.marks(label), sorted(board.reader.pieces(label))
    auto, reg = next(k for k in own if k.startswith("automation.")), er.async_get(hass)
    plug = reg.async_get_or_create("switch", "demo", "plug", suggested_object_id="plug")
    names = ["zone", f"on:{auto}", "on:automation.none", f"reg:{plug.id}", "reg:nothing"]
    full = {**_set(hass, *own), **(await board.reader.given_now(names))}
    assert set(names) <= set(full) and full["reg:nothing"] is None and full[f"on:{auto}"] == full["on:automation.none"]
    rows = [{"id": "a", "of": m["a"], "how": "ok", "with": 0}]
    assert (await _ask(ws, "check_results", label=label, rows=rows, sets=[full], answers=CHECK_ANSWERS))["took"] == ["a"]
    assert board.checks.lit() == {auto, "automation.none"}

    async def now() -> bool | None:
        return (await _ask(ws, "checks", label=label))["results"]["a"]["current"]

    async def looks() -> bool:
        """Whether every function is looked at a moment from now."""
        await hass.async_block_till_done()
        soon = board.hub._slow is not None and board.hub._slow_due - hass.loop.time() <= 2.0
        await board.hub.async_look()
        if board.hub._slow is not None:
            board.hub._slow()
            board.hub._slow = None
        return soon

    await looks()
    for turn, stands in (("turn_off", False), ("turn_on", True)):
        await hass.services.async_call("automation", turn, {"entity_id": auto}, blocking=True)
        assert await looks() and await now() is stands, turn
    # one no answer is of, or a run of this one: nobody has to look for that
    await hass.services.async_call("automation", "trigger", {"entity_id": auto}, blocking=True)
    assert not await looks() and await now() is True
    was = hass.config.time_zone
    for zone, stands in (("Asia/Tokyo", False), (was, True)):
        await hass.config.async_update(time_zone=zone)
        assert await looks() and await now() is stands, zone
    await hass.config.async_update(location_name="Elsewhere")
    assert not await looks() and await now() is True
    reg.async_update_entity(plug.entity_id, new_entity_id="switch.plug_2")
    assert await now() is False
    reg.async_update_entity("switch.plug_2", new_entity_id="switch.plug")
    assert await now() is True
    # an answer from before it was kept which it was handed can't be told; one known to differ does, whatever else isn't known
    same, needs = board.checks._same, set(own)
    there = await board.reader.given_now(full)
    assert same({k: v for k, v in full.items() if k != "items"}, needs, there) is None and same(full, needs, there) is True
    less = {k: v for k, v in there.items() if k != "zone"}
    assert same(full, needs, less) is None and same({**full, auto: "0" * 16}, needs, less) is False


async def test_a_check_an_older_board_put_aside_is_back_while_there_is_room(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """A board from before 0.39.0b9 takes fifty rows, the rules among them, and puts the last check aside: it is listed again here."""
    from custom_components.functions_board.checks import Checks  # noqa: PLC0415

    key = "functions_board.checks"
    fifty = [ck(f"c{i}") for i in range(50)]

    async def read(functions: list[Any], invalid: list[Any]) -> Any:
        hass_storage[key] = {"version": 1, "minor_version": 1, "key": key, "data": {"functions": {"garage": functions}, "invalid": {"garage": invalid}}}
        ch = Checks(hass)
        await ch.async_load()
        return ch

    ch = await read([rules(1), *fifty[:49]], [fifty[49], {"id": 7}])
    assert [r["id"] for r in ch.get("garage")] == ["fn-rules", *[f"c{i}" for i in range(50)]] and ch.invalid == {"garage": [{"id": 7}]}, "what is no check stays aside"
    # no room, or the same check there already: as it was, and none twice
    ch = await read([rules(1), *fifty], [ck("late")])
    assert len(ch.get("garage")) == 51 and ch.invalid == {"garage": [ck("late")]}
    ch = await read([ck("a")], [ck("a")])
    assert [r["id"] for r in ch.get("garage")] == ["a"] and ch.invalid == {}


# ---------- the pretend integration of the board's own tests answers alike (tests/lib/boarddata.js)

SHARED = Path(__file__).parents[1] / "shared" / "boarddata.json"


def _filled(v: Any, board: Any) -> Any:
    """A case's part with its marks worked out on what is there now."""
    if isinstance(v, dict):
        if "$mark" in v:
            return board.checks.marks(v["$mark"][0]).get(v["$mark"][1])
        if "$layout" in v:
            return layout_mark(board.data["layouts"][v["$layout"]])
        return mark(v["$of"]) if "$of" in v else {k: _filled(x, board) for k, x in v.items()}
    return [_filled(x, board) for x in v] if isinstance(v, list) else v


def _told(answer: dict[str, Any]) -> dict[str, Any]:
    """An answer without the words of what is wrong with a part: which part is enough."""
    return {**answer, **({"bad": [{"op": b["op"]} for b in answer["bad"]]} if "bad" in answer else {})}


@pytest.mark.parametrize("n", range(len(json.loads(SHARED.read_text()))))
async def test_shared_cases(hass: HomeAssistant, board: Any, n: int) -> None:
    """Recorded with FB_RECORD=1; the page's tests play the same on their pretend integration."""
    cases = json.loads(SHARED.read_text())
    case = cases[n]
    start = case["start"]
    board.data = {"functions": start.get("functions", []), "layouts": start.get("layouts", {})}
    board.fn_rev = start.get("fn_rev", 0)
    board.checks.by_label = start.get("checks", {})
    answers: list[dict[str, Any]] = []
    for step in case["steps"]:
        parts = answers[step["undo"]]["undo"] if "undo" in step else _filled(step["parts"], board)
        answers.append(change(hass, board, parts, dry=step.get("dry", False), force=step.get("force", False)))
        got = json.loads(json.dumps(_told(answers[-1])))
        if os.environ.get("FB_RECORD"):
            step["answer"] = got
        else:
            assert got == step["answer"], (case["name"], step)
    if os.environ.get("FB_RECORD"):
        SHARED.write_text(json.dumps(cases, indent=1, ensure_ascii=False) + "\n")


async def test_each_time_an_answer_stops_counting_boards_are_told(hass: HomeAssistant, tmp_path: Path, hass_ws_client: Any) -> None:
    """0.39.0b11: found on a real Home Assistant. What a look saw was held to the look before it alone, not to the answer given in
    between: a second change in a row wasn't told, and open boards went on saying that the check passes."""
    home = await _home(hass, tmp_path)
    ws, board, label = await hass_ws_client(hass), home.board, home.label
    add(hass, board, label, ck("a", "Comes on"))
    m, own = board.checks.marks(label), sorted(board.reader.pieces(label))
    told: list[Any] = []
    board.notify = lambda h, c: told.append(c)

    async def run_it() -> list[str]:
        return (await _ask(ws, "check_results", label=label, rows=[{"id": "a", "of": m["a"], "how": "ok", "with": 0}], sets=[_set(hass, *own)], answers=CHECK_ANSWERS))["took"]

    async def looked() -> int:
        told.clear()
        await board.hub.async_look()
        return len([t for t in told if t["what"] == "results"])

    assert await run_it() == ["a"] and await looked() == 0
    for n in ("one", "two", "three"):
        await edit_auto(home, "a1", description=n)
        assert await looked() == 1, n
        assert await looked() == 0, "and once"
        assert await run_it() == ["a"] and await looked() == 0, "the board that ran it has told the others"
    # a board that was there before anybody had looked (Home Assistant was starting: nothing was known then) is told how it stands
    board.stands.clear()
    assert await looked() == 1 and await looked() == 0


async def test_a_helper_set_up_again_is_told_and_looked_at(hass: HomeAssistant, tmp_path: Path, hass_ws_client: Any) -> None:
    """0.39.0b11: of a helper's settings changed in its form Home Assistant says only that the helper went and came back. An answer of its
    rule stood until something else moved, and a board open meanwhile went on with the old template."""
    home = await _home(hass, tmp_path)
    ws, board, label, warm, rule = await hass_ws_client(hass), home.board, home.label, "binary_sensor.warm", "rule:binary_sensor.warm"
    entry = MockConfigEntry(domain="template", title="Warm", options={"template_type": "binary_sensor", "name": "Warm", "state": "{{ states('input_number.minutes') | float(0) > 3 }}"})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    add(hass, board, label, ck("a", "Comes on"))
    m, own = board.checks.marks(label), sorted(board.reader.pieces(label))
    told: list[Any] = []
    board.notify = lambda h, c: told.append(c)

    async def settle() -> list[Any]:
        """What boards are told, once what came and went has settled (and before the look at each function)."""
        await hass.async_block_till_done()
        out = [t for t in told if t["what"] == "sources"]
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=1.5))
        await hass.async_block_till_done()
        assert not out, "told once it has settled"
        out = [t for t in told if t["what"] == "sources"]
        told.clear()
        return out

    def names() -> dict[str, str | None]:
        return {**_set(hass, *own), rule: mark_of(rule_of(hass, warm))}

    # one nobody asked about, and that nothing goes by, comes and goes: nobody is told
    hass.states.async_set("geo_location.somewhere", "12")
    hass.states.async_remove("geo_location.somewhere")
    assert await settle() == []
    # (with a name out of some template that is no entity's: that was refused for all of them, and an error in the log)
    assert (await _ask(ws, "sources", entity_ids=[warm, "sensor.a__b", "nothing"]))["sources"][warm]["rule"]["kind"] == "template"
    assert board.asked == {warm} and await board.reader.given_now(["rule:nothing", "rule:sensor.a__b"]) == {"rule:nothing": None, "rule:sensor.a__b": None}
    got = await _ask(ws, "check_results", label=label, rows=[{"id": "a", "of": m["a"], "how": "ok", "with": 0}], sets=[names()], answers=CHECK_ANSWERS)
    assert got["took"] == ["a"] and got["results"]["a"]["current"] is True
    await board.hub.async_look()
    told.clear()
    # its state alone says nothing of its rule
    assert hass.states.get(warm).state == "on"
    hass.states.async_set("input_number.minutes", "1")
    assert await settle() == [] and hass.states.get(warm).state == "off"
    # its template changed: told by name, once, and looked at then
    hass.config_entries.async_update_entry(entry, options={**entry.options, "state": "{{ states('input_number.minutes') | float(0) > 5 }}"})
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert await settle() == [{"what": "sources", "ids": [warm], "client": ""}]
    assert board.hub._slow is not None and board.hub._slow_due - hass.loop.time() <= 2.0
    await board.hub.async_look()
    assert [t["what"] for t in told].count("results") == 1 and (await _ask(ws, "checks", label=label))["results"]["a"]["current"] is False
    assert (await _ask(ws, "check_results", label=label, rows=[{"id": "a", "of": m["a"], "how": "ok", "with": 0}], sets=[names()], answers=CHECK_ANSWERS))["took"] == ["a"]
    # not set up (its integration waits for something, MQTT's before it is discovered): that isn't "it has no rule"
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert rule not in (await board.reader.given_now([rule])) and (await _ask(ws, "checks", label=label))["results"]["a"]["current"] is None
    assert [t["ids"] for t in await settle()] == [[warm]]
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert [t["ids"] for t in await settle()] == [[warm]] and (await _ask(ws, "checks", label=label))["results"]["a"]["current"] is True
    # ... after a start too, when no board has asked yet: the answer kept is of its rule
    board.asked.clear()
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert [t["ids"] for t in await settle()] == [[warm]]
    # a piece of a function, of which neither is so: its settings are part of a version
    hass.states.async_set("sensor.other", "1")
    hass.states.async_remove("sensor.other")
    assert await settle() == []
    er.async_get(hass).async_get_or_create("sensor", "demo", "other", suggested_object_id="other")
    er.async_get(hass).async_update_entity("sensor.other", labels={label})
    await hass.async_block_till_done()
    told.clear()
    hass.states.async_set("sensor.other", "1")
    assert [t["ids"] for t in await settle()] == [["sensor.other"]]
    # while Home Assistant starts, everything comes: boards read all of it again by themselves then
    hass.set_state(CoreState.starting)
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert await settle() == []
    hass.set_state(CoreState.running)
    # taken away for good: there is no rule any more
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert (await board.reader.given_now([rule])) == {rule: None} and (await _ask(ws, "checks", label=label))["results"]["a"]["current"] is False


async def test_one_function_that_cant_be_read_keeps_no_other_from_being_looked_at(hass: HomeAssistant, tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    """0.39.0b11: a number longer than 64 bits in one automation (Home Assistant can't send such a configuration to its own editor either)
    ended the look at every function, at that one: those after it had no status and no telling until it was gone."""
    home = await _home(hass, tmp_path)
    board, label = home.board, home.label
    ent = board.reader._running("automation", "automation.porch_on")
    ent.raw_config = {**ent.raw_config, "variables": {"card": 123456789012345678901234567890}}
    now = await board.reader.given_now(["automation.porch_on", "automation.porch_off"])
    assert all(isinstance(now[k], str) for k in ("automation.porch_on", "automation.porch_off"))
    lr.async_get(hass).async_create("Attic")
    board.data = {**board.data, "functions": [label, "attic"]}
    board.hub.refresh()
    assert list(board.hub.views) == [label, "attic"]
    seen: list[str] = []
    real = board.hub._look_slowly

    async def watched(lab: str, reads: Any = None) -> None:
        await real(lab, reads)
        seen.append(lab)

    board.hub._look_slowly = watched
    await board.hub.async_look()
    assert seen == [label, "attic"] and "couldn't be looked at" not in caplog.text

    # whatever else goes wrong with one is said once, and the others are looked at
    async def wrong(lab: str, reads: Any = None) -> None:
        if lab == label:
            raise RuntimeError("something nobody thought of")
        await watched(lab, reads)

    board.hub._look_slowly = wrong
    seen.clear()
    await board.hub.async_look()
    await board.hub.async_look()
    assert seen == ["attic", "attic"] and caplog.text.count(f"The function {label} couldn't be looked at") == 1
    board.hub._look_slowly = watched
    await board.hub.async_look()
    board.hub._look_slowly = wrong
    await board.hub.async_look()
    assert caplog.text.count("couldn't be looked at") == 2, "said again once it had been looked at"

    # and between two of them Home Assistant gets its turn
    order: list[str] = []

    async def quick(lab: str, reads: Any = None) -> None:
        order.append(lab)
        hass.loop.call_soon(order.append, "a turn")

    board.hub._look_slowly = quick
    await board.hub.async_look()
    assert order == [label, "a turn", "attic", "a turn"]


async def test_how_many_places_a_sensor_is_shown_to_is_given(hass: HomeAssistant, tmp_path: Path) -> None:
    """0.39.0b13 (an outside audit, C04): as its settings have it, else as its integration suggests; none is none. A template may ask for a
    state as it is shown, so what came of it is of this too."""
    board, reg = (await _home(hass, tmp_path)).board, er.async_get(hass)
    warm = reg.async_get_or_create("sensor", "test", "warm", suggested_object_id="warm").entity_id
    names = [f"dp:{warm}", "dp:sensor.nobody"]
    assert await board.reader.given_now(names) == dict.fromkeys(names)
    reg.async_update_entity_options(warm, "sensor", {"suggested_display_precision": 1})
    one = (await board.reader.given_now(names))[names[0]]
    reg.async_update_entity_options(warm, "sensor", {"suggested_display_precision": 1, "display_precision": 0})
    none = (await board.reader.given_now(names))[names[0]]
    assert one == mark_of(1) and none == mark_of(0) and one != none
