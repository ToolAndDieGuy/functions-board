"""Functions merged into one of them by the engine (merging.py, 0.39.0b9), on Home Assistant's own registries: the porch of
fb_home.py, and a furnace filter beside it with a device and an area of its own."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr, label_registry as lr

from custom_components.functions_board import merging, version_check
from custom_components.functions_board.boarddata import change
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.prints import mark

from fb_home import edit_auto, put_checks, put_layout
from test_boarddata import ck, rules
from test_entities import _home, _look

FILTER = "furnace_filter"


@pytest.fixture(autouse=True)
def _quick_settle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def two(hass: HomeAssistant, tmp_path: Path) -> SimpleNamespace:
    """The porch, and a second function: a light, a switch both have, a device, an area."""
    h = await _home(hass, tmp_path)
    lab = lr.async_get(hass).async_create("Furnace filter", icon="mdi:air-filter", color="teal", description="Every three months")
    assert lab.label_id == FILTER
    h.reg.async_get_or_create("light", "demo", "filter", suggested_object_id="filter")
    h.reg.async_update_entity("light.filter", labels={FILTER})
    h.reg.async_update_entity("binary_sensor.motion", labels={h.label, FILTER})
    devs = dr.async_get(hass)
    h.device = devs.async_get_or_create(config_entry_id=h.board.hub.entry.entry_id, identifiers={("demo", "fan")}, name="Fan").id
    devs.async_update_device(h.device, labels={FILTER})
    h.area = ar.async_get(hass).async_create("Basement", labels={FILTER}).id
    assert change(hass, h.board, [{"op": "function", "label": FILTER, "to": "in"}])["done"]
    await hass.async_block_till_done()
    return h


def as_it_is(h: SimpleNamespace) -> dict[str, Any]:
    """Everything a merge touches, by what it holds."""
    b = h.board
    return {
        "functions": list(b.data["functions"]), "layouts": {k: {x: v for x, v in lay.items() if x != "view"} for k, lay in b.data["layouts"].items()},
        "checks": {k: v for k, v in b.checks.by_label.items() if v},
        "labels": {x.label_id: (x.name, x.icon, x.color, x.description) for x in lr.async_get(h.hass).async_list_labels()},
        "ents": {e.entity_id: sorted(e.labels) for e in h.reg.entities.values() if e.labels},
        "devs": sorted(dr.async_get(h.hass).async_get(h.device).labels), "area": sorted(ar.async_get(h.hass).async_get_area(h.area).labels),
    }


async def go(h: SimpleNamespace, into: str | None = None, others: list[str] | None = None) -> dict[str, Any]:
    into, others = into or h.label, others or [FILTER]
    plan = await h.switch.merge_plan(into, others)
    assert plan["can"], plan
    return await h.switch.merge(into, others, plan["sig"])


async def test_one_stays_and_all_of_the_other_comes_with_it(hass: HomeAssistant, tmp_path: Path) -> None:
    h = await two(hass, tmp_path)
    put_checks(h.board, h.label, [ck("a", "Comes on"), rules(2)])
    # (one a board from a later version made: this one can't read all of it)
    later = ck("a", "Comes on", expect=[{"k": "state", "id": "light.a", "state": "on"}, {"k": "future", "id": "light.a", "extra": 42}], mood=1)
    put_checks(h.board, FILTER, [later, ck("z", "Reminds"), {**rules(3), "expect": rules(3)["expect"][1:]}])
    put_layout(h.board, h.label, {"nodes": {"x.y": {"x": 1, "y": 2}}, "pins": [{"k": "automation.porch_on", "sig": "s", "g": "g1"}], "panel": {"groups": [{"id": "g1", "name": "Mine"}]}, "dismissed": [{"k": "q|a", "at": 1}]})
    put_layout(h.board, FILTER, {
        "nodes": {"light.filter": {"x": 5, "y": 5}}, "frames": [{"id": "f1"}], "notes": [{"id": "n1", "text": "Buy filters"}, {"id": "n2", "text": " "}], "tools": [{"id": "t1"}],
        "pins": [{"k": "automation.porch_on", "sig": "s", "name": "Twice"}, {"k": "input_number.a", "sig": "1", "link": "L"}, {"k": "input_number.b", "sig": "2", "link": "L", "g": "old"}],
        "panel": {"groups": [{"id": "old", "name": "Theirs"}], "presets": [{"id": "p1"}]}, "dismissed": [{"k": "q|a", "at": 9}, {"k": "q|b", "at": 9}], "builders": {"script.chime": {"kind": "notify"}},
    })
    was = as_it_is(h)
    plan = await h.switch.merge_plan(h.label, [FILTER, FILTER, h.label])
    one = plan["from"][0]
    assert plan["can"] and plan["over"] == [] and len(plan["from"]) == 1 and one["pieces"] == 3 and one["name"] == "Furnace filter"
    assert one["came"] == {"checks": 2, "rules": 1, "pins": 2, "dismissed": 1, "recipes": 1} and one["left"] == {"frames": 1, "notes": 1, "presets": 1, "buttons": 1, "versions": 0}
    assert (one["paused"], one["parked"], one["named"], one["used"], plan["unread"]) == (False, [], [], [], [])
    res = await h.switch.merge(h.label, [FILTER], plan["sig"], by="Someone")
    now = as_it_is(h)
    assert now["functions"] == [h.label] and FILTER not in now["labels"] and FILTER not in now["layouts"] and list(now["checks"]) == [h.label]
    assert now["ents"]["light.filter"] == [h.label] and now["devs"] == [h.label] and now["area"] == [], "its area isn't a piece: it loses the label only"
    got = {r["id"]: r for r in now["checks"][h.label]}
    assert list(got) == ["a", "fn-rules", "a-2", "z"] and got["a-2"] == {**later, "id": "a-2", "name": "Comes on (Furnace filter)"} and got["z"]["name"] == "Reminds"
    assert [x["secs"] for x in got["fn-rules"]["expect"]] == [1, 2, 3], "one said twice is there once"
    lay = now["layouts"][h.label]
    new = lay["panel"]["groups"][1]
    assert new["name"] == "Furnace filter" and [(p["k"], p.get("g")) for p in lay["pins"]] == [("automation.porch_on", "g1"), ("input_number.a", new["id"]), ("input_number.b", new["id"])]
    assert lay["pins"][1]["link"] == lay["pins"][2]["link"], "one adjustment still moves both"
    assert lay["dismissed"] == [{"k": "q|a", "at": 1}, {"k": "q|b", "at": 9}] and lay["builders"] == {"script.chime": {"kind": "notify"}} and lay["nodes"] == {"x.y": {"x": 1, "y": 2}}
    # in the function's own list, and no edit of its own beside it
    await _look(h)
    rows = h.board.log.rows[h.label]
    assert [(r["kind"], r["version"], r["count"], r["by"]) for r in rows] == [("merged", "Furnace filter", 3, "Someone")]
    # taken back: every bit as it was, under the same label
    assert h.switch.merge_check(res["op"], "undo") == {"changed": []}
    assert (await h.switch.merge_back(res["op"], "undo"))["labels"] == [FILTER]
    assert as_it_is(h) == was and h.board.kept.items == []
    assert h.switch.merge_check(res["op"], "redo") == {"changed": []}
    await h.switch.merge_back(res["op"], "redo")
    assert as_it_is(h) == now
    await h.switch.merge_back(res["op"], "undo")
    assert as_it_is(h) == was
    with pytest.raises(Refused):
        await h.switch.merge_back(res["op"], "undo")


async def test_what_does_not_fit_is_said_and_nothing_is_done(hass: HomeAssistant, tmp_path: Path) -> None:
    """A1, A8: too many checks, rules, pins together, each in numbers; a full list with room for one more goes through."""
    h = await two(hass, tmp_path)
    put_checks(h.board, h.label, [ck(f"a{i}") for i in range(26)])
    put_checks(h.board, FILTER, [ck(f"b{i}") for i in range(25)])
    was = as_it_is(h)
    plan = await h.switch.merge_plan(h.label, [FILTER])
    assert not plan["can"] and plan["over"] == [{"what": "checks", "label": h.label, "n": 51, "most": 50}]
    with pytest.raises(Refused):
        await h.switch.merge(h.label, [FILTER], plan["sig"])
    assert as_it_is(h) == was
    put_checks(h.board, FILTER, [ck(f"b{i}") for i in range(24)] + [rules(60)])
    put_checks(h.board, h.label, [ck(f"a{i}") for i in range(26)] + [{**rules(200), "expect": rules(200)["expect"][100:141]}])
    assert (await h.switch.merge_plan(h.label, [FILTER]))["over"] == [{"what": "rules", "label": h.label, "id": "fn-rules", "n": 101, "most": 100}]
    put_checks(h.board, h.label, [ck(f"a{i}") for i in range(26)] + [{**rules(200), "expect": rules(200)["expect"][100:140]}])
    await go(h)
    assert len(h.board.checks.get(h.label)) == 51 and len(next(r for r in h.board.checks.get(h.label) if r["id"] == "fn-rules")["expect"]) == 100
    put_layout(h.board, h.label, {"nodes": {}, "pins": [{"k": "a.b", "sig": str(i)} for i in range(198)]})


async def test_names_and_ids_as_long_as_there_can_be(hass: HomeAssistant, tmp_path: Path) -> None:
    h = await two(hass, tmp_path)
    long_id, long_name = "i" * 64, "n" * 160
    put_checks(h.board, h.label, [ck(long_id, long_name)])
    put_checks(h.board, FILTER, [ck(long_id, long_name)])
    await go(h)
    a, b = h.board.checks.get(h.label)
    assert len(b["id"]) == 64 and b["id"] != a["id"] and len(b["name"]) <= 160 and b["name"].endswith(" (Furnace filter)")


async def test_what_was_changed_since_the_review_is_reviewed_again(hass: HomeAssistant, tmp_path: Path) -> None:
    h = await two(hass, tmp_path)
    plan = await h.switch.merge_plan(h.label, [FILTER])
    put_checks(h.board, FILTER, [ck("late")])
    res = await h.switch.merge(h.label, [FILTER], plan["sig"])
    assert res["replanned"]["from"][0]["came"]["checks"] == 1 and FILTER in h.board.data["functions"]
    # a piece added since is another merge too
    h.reg.async_update_entity("script.chime", labels={h.label, FILTER})
    assert "replanned" in await h.switch.merge(h.label, [FILTER], res["replanned"]["sig"])
    with pytest.raises(Refused):
        await h.switch.merge_plan(h.label, ["nowhere"])


async def test_what_stands_in_the_way(hass: HomeAssistant, tmp_path: Path) -> None:
    """A7: known here, never read across: paused, parked, or its label named by an automation."""
    h = await two(hass, tmp_path)
    await h.switch.board_onoff(h.label, "pause")
    # the paused one can stay; it can't go
    assert (await h.switch.merge_plan(h.label, [FILTER]))["can"]
    plan = await h.switch.merge_plan(FILTER, [h.label])
    assert plan["from"][0]["paused"] and not plan["can"]
    await h.switch.board_onoff(h.label, "resume")
    # a piece parked for it: it would be left behind in no function
    lid = await h.switch.parking_label(h.label, create=True)
    h.reg.async_update_entity("script.chime", labels={lid})
    plan = await h.switch.merge_plan(FILTER, [h.label])
    assert plan["from"][0]["parked"] == ["Chime"] and not plan["can"]
    with pytest.raises(Refused):
        await h.switch.merge(FILTER, [h.label], plan["sig"])
    # an action on everything with the label
    await edit_auto(h, "a1", actions=[{"action": "light.turn_on", "target": {"label_id": FILTER}}])
    plan = await h.switch.merge_plan(h.label, [FILTER])
    assert plan["from"][0]["named"] == ["Porch on"] and not plan["can"]


async def test_undo_never_takes_what_came_after(hass: HomeAssistant, tmp_path: Path) -> None:
    """A2: a check added since stays and is no reason to refuse; one edited, or a layout changed since, is told first."""
    h = await two(hass, tmp_path)
    put_checks(h.board, h.label, [ck("mine")])
    put_checks(h.board, FILTER, [ck("theirs")])
    res = await go(h)
    assert change(hass, h.board, [{"op": "check", "label": h.label, "id": "new_remote", "on": None, "to": ck("new_remote")}])["done"]
    # ... nor is a box the board gave a place
    assert change(hass, h.board, [{"op": "layout", "label": h.label, "set": [{"at": ["nodes", "light.filter"], "on": None, "to": {"x": 7, "y": 7}}]}])["done"]
    assert h.switch.merge_check(res["op"], "undo")["changed"] == []
    await h.switch.merge_back(res["op"], "undo")
    assert [r["id"] for r in h.board.checks.get(h.label)] == ["mine", "new_remote"] and [r["id"] for r in h.board.checks.get(FILTER)] == ["theirs"]
    await h.switch.merge_back(res["op"], "redo")
    edited = ck("theirs", "Edited since")
    assert change(hass, h.board, [{"op": "check", "label": h.label, "id": "theirs", "on": h.board.checks.marks(h.label)["theirs"], "to": edited}])["done"]
    was = as_it_is(h)
    assert h.switch.merge_check(res["op"], "undo")["changed"] == ["Porch"]
    with pytest.raises(Refused):
        await h.switch.merge_back(res["op"], "undo")
    assert as_it_is(h) == was
    # all the same: what was edited goes back as it is now
    await h.switch.merge_back(res["op"], "undo", force=True)
    assert h.board.checks.get(FILTER) == [edited] and FILTER in h.board.data["functions"] and lr.async_get(hass).async_get_label(FILTER).name == "Furnace filter"


async def test_stopped_anywhere_it_is_as_it_was(hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    h = await two(hass, tmp_path)
    put_checks(h.board, h.label, [ck("mine")])
    put_checks(h.board, FILTER, [ck("theirs")])
    was, plan = as_it_is(h), await h.switch.merge_plan(h.label, [FILTER])

    async def stopped(*_a: Any, **_k: Any) -> Any:
        raise Refused("failed", "not now")

    for name in ("_merge_change", "label_delete", "relabel"):
        with monkeypatch.context() as mp:
            if name == "relabel":
                real, n = h.gw.relabel, []

                async def second(*a: Any, _real: Any = real, _n: list[int] = n, **k: Any) -> Any:
                    _n.append(1)
                    if len(_n) == 2:
                        raise Refused("failed", "not now")
                    return await _real(*a, **k)

                mp.setattr(h.gw, name, second)
            else:
                mp.setattr(h.switch if name == "_merge_change" else h.gw, name, stopped)
            with pytest.raises(Refused):
                await h.switch.merge(h.label, [FILTER], plan["sig"])
        assert as_it_is(h) == was, name
    # and taken back in vain (the disk is full by then): said, and kept in its list
    with monkeypatch.context() as mp:
        mp.setattr(h.gw, "label_delete", stopped)
        real_change, n = h.switch._merge_change, []

        async def once(parts: Any) -> Any:
            n.append(1)
            if len(n) == 2:
                raise Refused("write_failed", "no room")
            return await real_change(parts)

        mp.setattr(h.switch, "_merge_change", once)
        with pytest.raises(Refused) as err:
            await h.switch.merge(h.label, [FILTER], plan["sig"])
        assert err.value.code == "merge_part"
    row = h.board.log.rows[h.label][-1]
    assert row["kind"] == "merged" and row["code"] == "stopped" and "no room" in row["why"]
    assert sorted(r["id"] for rows in h.board.checks.by_label.values() for r in rows) == ["mine", "theirs"], "every check is in one place"


async def test_a_label_renamed_since_comes_back_under_its_own_id(hass: HomeAssistant, tmp_path: Path) -> None:
    """Its versions are kept by that id: under another they'd have stayed behind."""
    h = await two(hass, tmp_path)
    lr.async_get(hass).async_update(FILTER, name="Air")
    await h.switch.save(FILTER, "Winter")
    res = await go(h)
    assert res["plan"]["from"][0]["left"]["versions"] == 1
    await h.switch.merge_back(res["op"], "undo")
    lab = lr.async_get(hass).async_get_label(FILTER)
    assert lab.name == "Air" and lab.normalized_name == "air" and [v["name"] for v in h.versions.list(FILTER)] == ["Winter"]
    # its name taken since: told before anything is done
    await h.switch.merge_back(res["op"], "redo")
    lr.async_get(hass).async_create("Air")
    assert h.switch.merge_check(res["op"], "undo")["changed"] == ["Air"]


def test_pins_moved_together_stay_together() -> None:
    n = iter(range(9))
    fresh = lambda: f"new{next(n)}"  # noqa: E731
    theirs = [{"k": "a", "sig": "1", "link": "L"}, {"k": "b", "sig": "1", "link": "L"}, {"k": "c", "sig": "1"}]
    out, came = merging.merge_pins([], theirs, "g", fresh)
    assert came == 3 and out[0]["link"] == out[1]["link"] == "new0" and "link" not in out[2] and all(p["g"] == "g" for p in out)
    # one of them is pinned here already, alone: it takes the link; with a link of its own: the others take that
    here = [{"k": "a", "sig": "1", "g": "x"}]
    out, came = merging.merge_pins(here, theirs, "g", fresh)
    assert came == 2 and out[0] == {"k": "a", "sig": "1", "g": "x", "link": "new1"} and out[1]["link"] == "new1"
    assert here == [{"k": "a", "sig": "1", "g": "x"}], "and so is what was here: the caller still has it as it was"
    out, came = merging.merge_pins([{"k": "a", "sig": "1", "link": "M"}, {"k": "z", "sig": "1", "link": "M"}], theirs, "g", fresh)
    assert came == 2 and [p.get("link") for p in out] == ["M", "M", "M", None]
    assert mark(theirs[0]) == mark({"link": "L", "sig": "1", "k": "a"}), "what came in is left as it was"
