"""The put-back engine (0.38.0, engine.py): what was kept against what is there now as steps, carried out through a
pretend gateway. It is the board's restore engine (frontend/lib/restore.js, 0.22.0 to 0.37.2) moved into the
integration; these are its cases (tests/restore.test.js), carried over with it. On Home Assistant's own code the
engine is held by test_switching.py and test_putback.py."""

from __future__ import annotations

from typing import Any

import pytest

from custom_components.functions_board import engine
from custom_components.functions_board.gateway import Refused

A1 = {"dom": "automation", "entity_id": "automation.night", "id": "100", "cfg": {"id": "100", "alias": "Night", "triggers": [], "actions": [{"action": "light.turn_off", "target": {"entity_id": "light.hall"}}]}}
H1 = {"dom": "input_boolean", "id": "guest", "cfg": {"name": "Guest"}}
E_H1 = {"entity_id": "input_boolean.guest", "platform": "input_boolean", "unique_id": "guest", "name": None, "icon": None, "area_id": None, "labels": [], "categories": {}}
E_A1 = {"entity_id": "automation.night", "platform": "automation", "unique_id": "100", "name": None, "icon": None, "area_id": None, "labels": ["garage"], "categories": {}}
LAB = {"name": "Garage", "icon": None, "color": None, "description": None}


class Entry:
    """A registry entry as the gateway's find hands one out."""

    def __init__(self, entity_id: str, platform: str, unique_id: str) -> None:
        self.entity_id, self.platform, self.unique_id = entity_id, platform, unique_id
        self.domain = entity_id.split(".", 1)[0]


class Pretend:
    """A gateway that notes what it was asked, and can be told to refuse."""

    def __init__(self, refuse: dict[str, str] | None = None, found: dict[str, Entry] | None = None, taken: set[str] | None = None) -> None:
        self.calls: list[tuple] = []
        self.refuse = refuse or {}
        self.found = found or {}
        self.taken = taken or set()
        self.n = 0

    def _do(self, *call: Any) -> None:
        self.calls.append(call)
        key = f"{call[0]}:{call[1]}" if len(call) > 1 else call[0]
        code = self.refuse.get(key) or self.refuse.get(call[0])
        if code:
            raise Refused(code, f"refused: {key}")

    async def label_create(self, fields: dict) -> str:
        self._do("label_create", fields["name"])
        self.n += 1
        return f"new_label_{self.n}"

    async def label_update(self, lid: str, fields: dict) -> None:
        self._do("label_update", lid, fields)

    async def label_delete(self, lid: str, record: Any) -> str:
        self._do("label_delete", lid, record)
        return "kept-" + lid

    async def category_create(self, scope: str, fields: dict) -> str:
        self._do("category_create", scope, fields)
        return "new_cat"

    async def category_update(self, scope: str, cid: str, fields: dict) -> None:
        self._do("category_update", scope, cid, fields)

    async def category_delete(self, scope: str, cid: str, record: Any) -> str:
        self._do("category_delete", scope, cid, record)
        return "kept-cat"

    async def config_save(self, dom: str, key: str, cfg: dict, *, joins: object = (), off: bool = False, **_k: object) -> None:
        self._do("config_save", f"{dom}.{key}", cfg)

    async def config_delete(self, dom: str, key: str, record: Any) -> str:
        self._do("config_delete", f"{dom}.{key}", record)
        return f"kept-{key}"

    async def helper_update(self, dom: str, hid: str, cfg: dict) -> dict:
        self._do("helper_update", f"{dom}.{hid}", cfg)
        return {"id": hid, **cfg}

    async def helper_create(self, dom: str, cfg: dict) -> dict:
        self._do("helper_create", dom, cfg)
        return {"id": "made_" + str(cfg.get("name", "")).lower(), **cfg}

    async def helper_delete(self, dom: str, hid: str, record: Any) -> str:
        self._do("helper_delete", f"{dom}.{hid}", record)
        return "kept-" + hid

    async def entry_options(self, entry_id: str, answers: Any) -> None:
        self._do("entry_options", entry_id, answers([{"name": "state"}, {"name": "name"}]))

    async def entry_delete(self, entry_id: str, record: Any) -> str:
        self._do("entry_delete", entry_id, record)
        return "kept-entry"

    async def entity_update(self, entity_id: str, fields: dict, who=None) -> str:
        if fields.get("new_entity_id") in self.taken:
            self.calls.append(("entity_update_refused", entity_id, fields))
            raise Refused("invalid", "entity id taken")
        self._do("entity_update", entity_id, fields)
        return fields.get("new_entity_id") or entity_id

    async def registry_labels(self, kind: str, item_id: str, labels: set) -> None:
        self._do("registry_labels", f"{kind}.{item_id}", sorted(labels))

    async def find(self, test: Any, seconds: float = 6.0) -> Entry | None:
        return next((e for e in self.found.values() if test(e)), None)

    def of(self, name: str) -> list[tuple]:
        return [c for c in self.calls if c[0] == name]


def _steps(target: dict, now: dict, **kw: Any) -> dict[str, dict]:
    return {s["key"]: s for s in engine.plan(target, now, **kw)}


def _tick(steps: list[dict], *keys: str) -> list[dict]:
    return [{**s, "tick": True} if s["key"] in keys else s for s in steps]


# ---------- the plan


def test_what_changed_and_what_is_gone_is_ticked_what_was_added_is_not() -> None:
    target = {"automation:automation.night": A1, "helper:input_boolean:guest": H1, "label:garage": LAB, "entry:e1": {"options": {"state": "a"}}, "entry:e2": {"options": {}}}
    now = {
        "automation:automation.night": {**A1, "cfg": {**A1["cfg"], "mode": "queued"}},
        "automation:automation.new": {"dom": "automation", "entity_id": "automation.new", "id": "900", "cfg": {"alias": "New"}},
        "entry:e1": {"options": {"state": "b"}},
        "label:added": {"name": "Added"},
    }
    st = _steps(target, now)
    assert (st["automation:automation.night"]["change"], st["automation:automation.night"]["how"], st["automation:automation.night"]["tick"]) == ("changed", "save", True)
    assert (st["helper:input_boolean:guest"]["change"], st["helper:input_boolean:guest"]["how"]) == ("gone", "make")
    assert (st["automation:automation.new"]["change"], st["automation:automation.new"]["how"], st["automation:automation.new"]["tick"]) == ("added", "delete", False)
    assert (st["label:garage"]["how"], st["label:added"]["how"], st["label:added"]["tick"]) == ("make", "delete", False)
    # a form helper's settings go back through its form; one gone can't be made again here
    assert st["entry:e1"]["how"] == "options" and (st["entry:e2"]["how"], st["entry:e2"]["why"], st["entry:e2"]["tick"]) == ("manual", "entry_gone", False)
    assert st["automation:automation.night"]["name"] == "Night" and st["helper:input_boolean:guest"]["name"] == "Guest"
    # the same is no step at all
    assert engine.plan({"automation:automation.night": A1}, {"automation:automation.night": {**A1, "cfg": dict(reversed(list(A1["cfg"].items())))}}) == []


def test_the_order_helpers_before_what_names_them_what_was_added_last() -> None:
    target = {"board:data": {"functions": ["garage"], "layouts": {}}, "entity:automation.night": E_A1, "automation:automation.night": A1, "helper:input_boolean:guest": H1, "label:garage": LAB, "category:automation:c1": {"name": "C"}}
    now = {"automation:automation.x": {"dom": "automation", "entity_id": "automation.x", "id": "9", "cfg": {}}, "label:extra": {"name": "Extra"}}
    kinds = [(s["kind"], s["change"]) for s in engine.plan(target, now)]
    assert kinds == [("label", "gone"), ("category", "gone"), ("helper", "gone"), ("automation", "gone"), ("entity", "gone"), ("board", "gone"), ("automation", "added"), ("label", "added")]


def test_registry_settings_and_what_only_has_labels() -> None:
    dev = {"labels": ["garage"], "name_by_user": "Opener", "area_id": "a"}
    st = _steps({"entity:automation.night": E_A1, "device:d1": dev, "device:d2": dev, "area:a1": {"labels": ["garage"]}},
                {"entity:automation.night": {**E_A1, "icon": "mdi:x"}, "device:d2": {**dev, "name_by_user": "Renamed"}, "entity:light.hall": {"entity_id": "light.hall", "platform": "demo", "unique_id": "h", "labels": ["new"], "categories": {}}})
    assert st["entity:automation.night"]["how"] == "registry" and st["entity:automation.night"]["change"] == "changed"
    # a device with no label now isn't in what's read of now: it is there, with none (changed, not gone)
    assert st["device:d1"]["change"] == "changed" and "device:d2" not in st and st["area:a1"]["change"] == "changed"
    # labelled since: offered, unticked
    assert (st["entity:light.hall"]["change"], st["entity:light.hall"]["tick"]) == ("added", False)


def test_renamed_since_is_the_same_item_where_it_is() -> None:
    """(0.22.2) The same config id under another entity id: changed where it is, never one gone and one added."""
    now = {"automation:automation.night_renamed": {**A1, "entity_id": "automation.night_renamed", "cfg": {**A1["cfg"], "mode": "queued"}}, "entity:automation.night_renamed": {**E_A1, "entity_id": "automation.night_renamed", "labels": []}}
    st = _steps({"automation:automation.night": A1, "entity:automation.night": E_A1}, now)
    assert set(st) == {"automation:automation.night", "entity:automation.night"}
    assert st["automation:automation.night"]["change"] == "changed" and st["automation:automation.night"]["now"]["entity_id"] == "automation.night_renamed"


def test_an_entity_id_another_thing_has_now_is_never_written_on() -> None:
    """(0.36.3, D03; 0.37.1, N06) Listed to look at, unticked; a sensor and a binary sensor of one integration with
    one unique id are two things."""
    other = {**E_A1, "unique_id": "555"}
    st = _steps({"entity:automation.night": E_A1, "automation:automation.night": A1}, {"entity:automation.night": other, "automation:automation.night": {**A1, "id": "555"}})
    assert all((s["how"], s["why"], s["tick"]) == ("manual", "reused_id", False) for s in st.values()) and len(st) == 2
    sensor = {"entity_id": "sensor.power", "platform": "acme", "unique_id": "p1", "labels": ["x"], "categories": {}}
    st = _steps({"entity:sensor.power": sensor}, {"entity:binary_sensor.power": {**sensor, "entity_id": "binary_sensor.power"}})
    assert st["entity:sensor.power"]["change"] == "gone" and st["entity:binary_sensor.power"]["change"] == "added"


def test_what_names_a_helper_being_put_back_needs_it() -> None:
    """(0.37.1, N49) A config naming a helper made again or updated needs that step; the helper comes first."""
    uses = {**A1, "cfg": {**A1["cfg"], "conditions": [{"condition": "template", "value_template": "{{ is_state('input_boolean.guest', 'on') }}"}]}}
    plain = {"dom": "script", "entity_id": "script.other", "id": "other", "cfg": {"sequence": [{"action": "light.toggle", "target": {"entity_id": "input_boolean.guest_2"}}]}}
    steps = engine.plan({"automation:automation.night": uses, "script:script.other": plain, "helper:input_boolean:guest": H1, "entity:input_boolean.guest": E_H1}, {})
    by = {s["key"]: s for s in steps}
    assert by["automation:automation.night"]["needs"] == ["helper:input_boolean:guest"] and "needs" not in by["script:script.other"]
    assert [s["key"] for s in steps].index("helper:input_boolean:guest") < [s["key"] for s in steps].index("automation:automation.night")
    assert by["helper:input_boolean:guest"]["entity"] == "input_boolean.guest"


def test_an_entity_id_that_is_not_the_kept_things_any_more_holds_what_names_it() -> None:
    """(0.37.1, B3) Another thing at its old id, or it has another id now: a config naming the old id would point at
    the other thing, or at nothing. Listed to look at, never saved."""
    uses = {**A1, "cfg": {**A1["cfg"], "conditions": [{"condition": "state", "entity_id": "input_boolean.guest", "state": "on"}]}}
    alike = {"dom": "script", "entity_id": "script.alike", "id": "alike", "cfg": {"sequence": [{"action": "x.y", "target": {"entity_id": "input_boolean.guest_room"}}]}}
    target = {"automation:automation.night": uses, "script:script.alike": alike, "helper:input_boolean:guest": H1, "entity:input_boolean.guest": E_H1}
    # the helper is gone and another thing has its entity id
    now = {"entity:input_boolean.guest": {**E_H1, "platform": "other", "unique_id": "x"}}
    st = _steps(target, now)
    assert st["helper:input_boolean:guest"]["idTaken"] == "input_boolean.guest"
    assert (st["automation:automation.night"]["how"], st["automation:automation.night"]["why"], st["automation:automation.night"]["ids"]) == ("manual", "needs_id", ["input_boolean.guest"])
    assert st["script:script.alike"]["how"] == "save"
    # renamed since, nothing at its old id (the whole registry says where it is)
    ents = [{**E_H1, "entity_id": "input_boolean.guest_new"}]
    st = _steps({**target, "helper:input_boolean:guest": H1}, {"helper:input_boolean:guest": H1}, ents=ents)
    assert st["automation:automation.night"]["why"] == "needs_id"
    # gone, with nothing at its id: what names it is put back as it was
    st = _steps(target, {}, ents=[])
    assert st["automation:automation.night"]["how"] == "save" and st["automation:automation.night"]["needs"] == ["helper:input_boolean:guest"]


def test_a_label_being_made_again_is_needed_by_what_names_it() -> None:
    """(0.37.1, N07, R12) A config not otherwise changed that names the label is a step of its own; the board's own
    data keyed by it needs it."""
    names = {**A1, "cfg": {**A1["cfg"], "actions": [{"action": "light.turn_off", "target": {"label_id": ["garage"]}}]}}
    board = {"functions": ["garage"], "layouts": {"garage": {"nodes": {}}}}
    target = {"label:garage": LAB, "automation:automation.night": names, "entity:automation.night": E_A1, "board:data": board}
    st = _steps(target, {"automation:automation.night": names, "entity:automation.night": {**E_A1, "labels": []}, "board:data": board})
    assert (st["automation:automation.night"]["how"], st["automation:automation.night"]["needs"], st["automation:automation.night"]["labelIds"]) == ("relabel", ["label:garage"], ["garage"])
    assert st["entity:automation.night"]["labelNeeds"] == ["label:garage"]
    assert (st["board:data"]["how"], st["board:data"]["needs"]) == ("relabel", ["label:garage"])
    assert engine.labels_named({"a": [{"target": {"label_id": "x"}}, {"label_id": ["y", "x", 3]}]}) == ["x", "y"]


def test_one_of_the_kept_items_is_never_offered_to_delete_as_something_added() -> None:
    """(0.37.1, a third review: 17) The same identity under another entity id, its old id another's now."""
    target = {"automation:automation.night": A1}
    now = {"automation:automation.night": {**A1, "id": "900"}, "automation:automation.night_2": {**A1, "entity_id": "automation.night_2"}}
    st = _steps(target, now)
    assert (st["automation:automation.night_2"]["how"], st["automation:automation.night_2"]["why"], st["automation:automation.night_2"]["tick"]) == ("manual", "renamed_since", False)


# ---------- carrying it out


async def test_only_what_is_ticked_through_the_gateway() -> None:
    target = {"automation:automation.night": A1, "helper:input_boolean:guest": H1, "helper:input_number:n": {"dom": "input_number", "id": "n", "cfg": {"name": "N"}}}
    now = {"helper:input_number:n": {"dom": "input_number", "id": "n", "cfg": {"name": "Old"}}, "script:script.extra": {"dom": "script", "entity_id": "script.extra", "id": "extra", "cfg": {}}}
    gw = Pretend(found={"x": Entry("input_boolean.guest", "input_boolean", "made_guest")})
    steps = engine.plan(target, now)
    res = await engine.apply(steps, gw)
    assert [c[:2] for c in gw.calls] == [("helper_create", "input_boolean"), ("helper_update", "input_number.n"), ("config_save", "automation.100")]
    assert res["done"] == ["helper:input_boolean:guest", "helper:input_number:n", "automation:automation.night"] and res["failed"] == [] and res["made"] == {"input_boolean:guest": "made_guest"}
    assert res["wrote"]["automation:automation.night"] == A1["cfg"]
    # ticked, what was added since is deleted, with what it is handed over to be kept first
    gw = Pretend()
    res = await engine.apply(_tick(steps, "script:script.extra"), gw, engine.Context(record=lambda s: {"kind": s["kind"], "key": s["key"], "item": s["now"]}))
    deleted = gw.of("config_delete")
    assert len(deleted) == 1 and deleted[0][1] == "script.extra" and deleted[0][2]["key"] == "script:script.extra" and res["kept"] == {"script:script.extra": "kept-extra"}


async def test_a_helper_made_again_gets_its_entity_id_back_before_anything_names_it() -> None:
    uses = {**A1, "cfg": {**A1["cfg"], "conditions": [{"condition": "state", "entity_id": "input_boolean.guest", "state": "on"}]}}
    target = {"automation:automation.night": uses, "helper:input_boolean:guest": H1, "entity:input_boolean.guest": {**E_H1, "icon": "mdi:account", "labels": ["garage"]}}
    gw = Pretend(found={"x": Entry("input_boolean.guest_2", "input_boolean", "made_guest")})
    res = await engine.apply(engine.plan(target, {}), gw)
    names = [c[0] for c in gw.calls]
    assert names == ["helper_create", "entity_update", "config_save", "entity_update"]
    assert gw.calls[1][1:] == ("input_boolean.guest_2", {"new_entity_id": "input_boolean.guest"})
    # its settings go back on the entity id it was given back
    assert gw.calls[3][1] == "input_boolean.guest" and gw.calls[3][2]["icon"] == "mdi:account" and gw.calls[3][2]["labels"] == ["garage"] and "new_entity_id" not in gw.calls[3][2]
    assert res["failed"] == [] and res["held"] == []


async def test_its_entity_id_taken_by_the_time_it_is_given_back_holds_what_names_it() -> None:
    """(0.37.1, N49) It keeps the id it was given, and the config naming the old one isn't saved pointing at the
    other thing."""
    uses = {**A1, "cfg": {**A1["cfg"], "conditions": [{"condition": "state", "entity_id": "input_boolean.guest", "state": "on"}]}}
    gw = Pretend(found={"x": Entry("input_boolean.guest_2", "input_boolean", "made_guest")}, taken={"input_boolean.guest"})
    steps = engine.plan({"automation:automation.night": uses, "helper:input_boolean:guest": H1, "entity:input_boolean.guest": E_H1}, {})
    res = await engine.apply(steps, gw)
    assert gw.of("config_save") == [] and res["held"] == [{"key": "automation:automation.night", "name": "Night", "needs": ["helper:input_boolean:guest"]}]
    assert [(n["why"], n["id"], n["now"]) for n in res["notes"]] == [("id_taken", "input_boolean.guest", "input_boolean.guest_2")]
    rows = {r["key"]: r for r in engine.result(steps, res)}
    assert rows["automation:automation.night"]["state"] == "held" and rows["automation:automation.night"]["needs"] == ["Guest"]
    # made, but its entity wasn't there in time: what names it waits too, and the row says why
    gw = Pretend()
    res = await engine.apply(steps, gw)
    assert gw.of("config_save") == [] and [n["why"] for n in res["notes"]] == ["entity_late"]


async def test_one_step_failing_does_not_stop_the_rest_and_what_needs_it_is_held() -> None:
    uses = {**A1, "cfg": {**A1["cfg"], "conditions": [{"condition": "state", "entity_id": "input_boolean.guest", "state": "on"}]}}
    other = {"dom": "script", "entity_id": "script.other", "id": "other", "cfg": {"sequence": []}}
    gw = Pretend(refuse={"helper_create": "invalid"})
    steps = engine.plan({"automation:automation.night": uses, "script:script.other": other, "helper:input_boolean:guest": H1, "entity:input_boolean.guest": E_H1}, {})
    res = await engine.apply(steps, gw)
    assert [f["key"] for f in res["failed"]] == ["helper:input_boolean:guest"] and res["failed"][0]["code"] == "invalid"
    assert [h["key"] for h in res["held"]] == ["automation:automation.night"] and [c[1] for c in gw.of("config_save")] == ["script.other"]
    assert res["skipped"] == ["entity:input_boolean.guest"]  # (nothing there to put its settings on)
    rows = {r["key"]: r["state"] for r in engine.result(steps, res)}
    assert rows == {"helper:input_boolean:guest": "not", "automation:automation.night": "held", "script:script.other": "done", "entity:input_boolean.guest": "skipped"}


async def test_no_snapshot_or_not_allowed_stops_the_batch() -> None:
    for code in ("no_snapshot", "not_allowed", "kept_full"):
        gw = Pretend(refuse={"helper_create": code})
        with pytest.raises(Refused) as err:
            await engine.apply(engine.plan({"helper:input_boolean:guest": H1, "automation:automation.night": A1}, {}), gw)
        assert err.value.code == code and gw.of("config_save") == []


async def test_each_write_only_over_what_the_plan_read() -> None:
    """(0.37.1, N38; a fourth review: 03) Changed since: not written, said why. One found gone and made again by
    someone else meanwhile is left too."""
    target = {"automation:automation.night": A1, "script:script.a": {"dom": "script", "entity_id": "script.a", "id": "a", "cfg": {"sequence": []}}, "scene:scene.gone": {"dom": "scene", "entity_id": "scene.gone", "id": "g", "cfg": {"name": "G"}}}
    now = {"automation:automation.night": {**A1, "cfg": {"alias": "Edited"}}, "script:script.a": {"dom": "script", "entity_id": "script.a", "id": "a", "cfg": {"sequence": [1]}}}
    asked = []

    async def still(step: dict) -> bool:
        asked.append(step["key"])
        return step["key"] == "script:script.a"

    gw = Pretend()
    res = await engine.apply(engine.plan(target, now), gw, engine.Context(still=still))
    assert asked == ["automation:automation.night", "script:script.a", "scene:scene.gone"] and [c[1] for c in gw.of("config_save")] == ["script.a"]
    assert {f["key"]: f["code"] for f in res["failed"]} == {"automation:automation.night": "stale", "scene:scene.gone": "taken"}


async def test_a_label_back_under_a_new_id_goes_wherever_it_was_named() -> None:
    """(0.36.3, D04; 0.37.1, N07, N08, R12)"""
    names = {**A1, "cfg": {**A1["cfg"], "actions": [{"action": "light.turn_off", "target": {"label_id": ["garage", "other"]}}, {"action": "x.y", "data": {"message": "{{ label_entities('garage') }}"}}]}}
    unchanged = {"dom": "script", "entity_id": "script.keeps", "id": "keeps", "cfg": {"sequence": [{"action": "light.toggle", "target": {"label_id": "garage"}}]}}
    board = {"functions": ["garage", "attic"], "layouts": {"garage": {"nodes": {}}}}
    target = {"label:garage": LAB, "automation:automation.night": names, "script:script.keeps": unchanged, "entity:automation.night": E_A1, "device:d1": {"labels": ["garage"]}, "board:data": board, "board:checks": {"garage": [{"id": "c"}]}}
    now = {"script:script.keeps": unchanged, "entity:automation.night": {**E_A1, "labels": []}, "board:data": {"functions": [], "layouts": {}}}
    got: dict[str, Any] = {}

    async def set_board(data: dict) -> None:
        got["board"] = data

    async def set_checks(data: dict) -> None:
        got["checks"] = data

    async def read_config(kind: str, key: str) -> dict:
        return unchanged["cfg"]

    gw = Pretend()
    steps = engine.plan(target, now)
    res = await engine.apply(steps, gw, engine.Context(set_board=set_board, set_checks=set_checks, read_config=read_config))
    saved = {c[1]: c[2] for c in gw.of("config_save")}
    assert saved["automation.100"]["actions"][0]["target"]["label_id"] == ["new_label_1", "other"]
    assert saved["script.keeps"]["sequence"][0]["target"]["label_id"] == "new_label_1"
    # a template quoting the old id is said, not rewritten
    assert "garage" in saved["automation.100"]["actions"][1]["data"]["message"] and {"key": "automation:automation.night", "name": "Night", "why": "label_template", "labels": ["garage"]} in res["notes"]
    assert gw.of("entity_update")[0][2]["labels"] == ["new_label_1"] and gw.of("registry_labels")[0][1:] == ("device.d1", ["new_label_1"])
    assert got["board"] == {"functions": ["new_label_1", "attic"], "layouts": {"new_label_1": {"nodes": {}}}} and got["checks"] == {"new_label_1": [{"id": "c"}]}
    assert res["failed"] == [] and res["held"] == []
    # the label not made: nothing is saved naming a label that isn't there, and it is put on nothing
    gw = Pretend(refuse={"label_create": "invalid"})
    res = await engine.apply(steps, gw, engine.Context(set_board=set_board, set_checks=set_checks, read_config=read_config))
    assert gw.of("config_save") == [] and sorted(h["key"] for h in res["held"]) == ["automation:automation.night", "board:checks", "board:data", "script:script.keeps"]
    assert all("labels" not in c[2] for c in gw.of("entity_update")) and gw.of("registry_labels") == []
    assert [n["why"] for n in res["notes"] if n["key"] in ("entity:automation.night", "device:d1")] == ["labels_held", "labels_held"]
    # left unticked, it holds what names it just the same
    gw = Pretend()
    res = await engine.apply([{**s, "tick": False} if s["key"] == "label:garage" else s for s in steps], gw)
    assert gw.of("config_save") == [] and gw.of("label_create") == []


async def test_registry_settings_go_where_the_thing_is_now() -> None:
    # a category taken off is named with None; labelled since, ticked: only its labels and categories go
    was = {**E_A1, "categories": {}, "icon": "mdi:a"}
    now = {**E_A1, "entity_id": "automation.night_renamed", "categories": {"automation": "c9"}, "labels": ["garage", "extra"]}
    steps = engine.plan({"entity:automation.night": was}, {"entity:automation.night_renamed": now, "entity:light.hall": {"entity_id": "light.hall", "platform": "demo", "unique_id": "h", "labels": ["new"], "categories": {"x": "y"}, "icon": "mdi:keep"}})
    gw = Pretend()
    await engine.apply(_tick(steps, "entity:light.hall"), gw)
    calls = {c[1]: c[2] for c in gw.of("entity_update")}
    assert calls["automation.night_renamed"] == {"icon": "mdi:a", "labels": ["garage"], "categories": {"automation": None}}
    assert calls["light.hall"] == {"labels": [], "categories": {"x": None}}
    # a scene gone and saved again gets its settings back, on the entity id it has now, with its old one back
    scene = {"dom": "scene", "entity_id": "scene.movie", "id": "m1", "cfg": {"name": "Movie", "entities": {}}}
    ent = {"entity_id": "scene.movie", "platform": "homeassistant", "unique_id": "m1", "name": "Film", "icon": None, "area_id": None, "labels": [], "categories": {}}
    gw = Pretend(found={"x": Entry("scene.movie_2", "homeassistant", "m1")})
    res = await engine.apply(engine.plan({"scene:scene.movie": scene, "entity:scene.movie": ent}, {}), gw)
    assert gw.of("entity_update")[0][1:] == ("scene.movie_2", {"name": "Film", "icon": None, "area_id": None, "labels": [], "categories": {}, "new_entity_id": "scene.movie"}) and res["skipped"] == []
    # taken since by another: its settings go on under the id it has now
    gw = Pretend(found={"x": Entry("scene.movie_2", "homeassistant", "m1")}, taken={"scene.movie"})
    await engine.apply(engine.plan({"scene:scene.movie": scene, "entity:scene.movie": ent}, {}), gw)
    assert gw.of("entity_update")[0][1] == "scene.movie_2" and "new_entity_id" not in gw.of("entity_update")[0][2]


async def test_a_form_helper_is_answered_with_its_forms_own_fields() -> None:
    """(0.36.8, C01) What Home Assistant keeps with the settings (a template's template_type) isn't a field, and the
    form refuses it; a folded section's fields go under the section's name; none empty."""
    gw = Pretend()
    await engine.apply(engine.plan({"entry:e1": {"options": {"template_type": "sensor", "state": "{{ 1 }}", "name": "T", "unit": None}}}, {"entry:e1": {"options": {"state": "{{ 2 }}"}}}), gw)
    assert gw.of("entry_options")[0][2] == {"state": "{{ 1 }}", "name": "T"}
    schema = [{"name": "entities"}, {"name": "hide_members"}, {"name": "advanced_options", "type": "expandable", "schema": [{"name": "availability"}, {"name": "icon"}]}, {"name": "upper"}]
    assert engine.entry_answers(schema, {"group_type": "light", "entities": ["a"], "hide_members": False, "advanced_options": {"availability": "{{ true }}"}, "icon": "mdi:x", "upper": None}) == {
        "entities": ["a"], "hide_members": False, "advanced_options": {"availability": "{{ true }}", "icon": "mdi:x"}}
    assert engine.entry_answers(None, None) == {}


def test_what_it_came_to_and_looked_at_again() -> None:
    steps = engine.plan({"automation:automation.night": A1, "helper:input_boolean:guest": H1, "script:script.x": {"dom": "script", "entity_id": "script.x", "id": "x", "cfg": {}}}, {})
    res = {"done": ["automation:automation.night"], "failed": [{"key": "helper:input_boolean:guest", "name": "Guest", "error": "no", "unsure": False, "code": "invalid"}, {"key": "script:script.x", "name": "x", "error": "", "unsure": True, "code": None}]}
    rows = engine.result(steps, res)
    assert {r["key"]: (r["state"], r["why"]) for r in rows} == {"automation:automation.night": ("done", ""), "helper:input_boolean:guest": ("not", "no"), "script:script.x": ("unknown", "")}
    # read again: what the same target planned against now no longer lists is done; what it lists is not
    again = engine.recheck(rows, [s for s in steps if s["key"] == "helper:input_boolean:guest"])
    assert {r["key"]: (r["state"], r.get("checked")) for r in again} == {"automation:automation.night": ("done", None), "helper:input_boolean:guest": ("not", True), "script:script.x": ("done", True)}
    # what a reviewed plan expected to find, against what is there now
    now = {"automation:automation.night": {**A1, "cfg": {"alias": "x"}}}
    reviewed = engine.plan({"automation:automation.night": A1}, now)
    assert engine.stale(reviewed, now) == [] and engine.stale(reviewed, {"automation:automation.night": {**A1, "cfg": {"alias": "y"}}}) == ["automation:automation.night"]
