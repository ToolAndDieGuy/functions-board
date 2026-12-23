"""Who uses what, and who changes what (0.38.0, uses.py). The engine's own index is held to the board's uses engine
(frontend/lib/uses.js) by tests/shared/uses.json: for every entity, whoever the board names, the engine names too.
It may be more cautious (it reads a template's states.x['y'] form, which the board doesn't), never less."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component

from custom_components.functions_board.uses import build_uses, read_uses

HOMES = json.loads((Path(__file__).parents[1] / "shared" / "uses.json").read_text(encoding="utf-8"))["homes"]


def test_never_less_cautious_than_the_board() -> None:
    """Every user the board's engine names for an entity is one the engine names."""
    missing = []
    n = 0
    for home in HOMES:
        idx = build_uses(home["data"])
        for target, users in home["expect"].items():
            mine = {f"{u['kind']}|{u['who']}" for u in idx.of(target)}
            n += len(users)
            if not set(users) <= mine:
                missing.append((home["name"], target, sorted(set(users) - mine)))
    assert not missing, missing
    assert n > 25


def test_more_cautious_where_the_board_reads_less() -> None:
    idx = build_uses(HOMES[0]["data"])
    # a template's subscript form names the helper
    assert [u["who"] for u in idx.of("input_number.level")] == ["automation.door_left_open"]
    # through what it was reached is said, and its own user is left out when asked
    door = idx.of("cover.garage_door")
    assert {"who": "script.relay_pulse", "kind": "logic", "via": ["device:dev1", "label:doors"]} in door
    assert all(u["who"] != "script.relay_pulse" for u in idx.of("cover.garage_door", skip=["script.relay_pulse"]))
    assert idx.complete and idx.of("light.nothing_names") == []


def test_who_changes_it() -> None:
    """An action on it by name, through where it is, a scene holding it, a flow changing or calling it; never one
    that only reads it."""
    a = build_uses(HOMES[0]["data"])
    assert [c["who"] for c in a.changed_by("input_boolean.guest_mode")] == ["script.lists"]
    assert [c["who"] for c in a.changed_by("light.garage")] == ["automation.garage_lights", "script.lists"]
    assert [c["who"] for c in a.changed_by("switch.dev1_relay")] == ["automation.garage_lights", "script.relay_pulse"]
    assert a.changed_by("sensor.garage_temp") == [{"who": "automation.garage_lights", "kind": "logic"}]  # (in the area acted on)
    assert a.changed_by("input_number.level") == []  # only read, in a template
    b = build_uses(HOMES[1]["data"])
    assert [c["who"] for c in b.changed_by("input_number.count")] == ["automation.night"]  # (set inside a choose)
    assert b.changed_by("input_number.cold") == [] and b.changed_by("input_datetime.bedtime") == []
    assert b.changed_by("input_number.scene_set") == [{"who": "scene.movie", "kind": "group"}]
    assert b.changed_by("input_number.flow_sets") == [{"who": "nr:g1", "kind": "nodered"}]
    assert b.changed_by("input_number.flow_reads") == []
    assert b.changed_by("light.hall") == [{"who": "scene.movie", "kind": "group"}]  # (a group holding it changes nothing)


def test_a_target_worked_out_as_it_runs_may_change_anything_of_its_kind() -> None:
    data = {
        "known": ["input_number.a", "input_text.b", "light.c", "input_number.d"],
        "logic": [
            {"id": "script.loose", "cfg": {"sequence": [{"action": "input_number.set_value", "target": {"entity_id": "{{ which }}"}, "data": {"value": 1}}]}},
            {"id": "script.any", "cfg": {"sequence": [{"if": [{"condition": "template", "value_template": "{{ true }}"}], "then": [{"action": "homeassistant.turn_off", "data": {"entity_id": "{{ x }}"}}]}]}},
            {"id": "script.named", "cfg": {"sequence": [{"repeat": {"count": 2, "sequence": [{"service": "{{ svc }}", "entity_id": "light.c"}]}}]}},
            {"id": "script.scene", "cfg": {"sequence": [{"action": "scene.apply", "data": {"entities": {"input_number.d": 5}}}]}},
            {"id": "script.dev", "cfg": {"sequence": [{"device_id": "x", "domain": "light", "type": "turn_on", "entity_id": "light.c"}]}},
        ],
    }
    idx = build_uses(data)
    who = lambda t: [c["who"] for c in idx.changed_by(t)]  # noqa: E731
    assert who("input_number.a") == ["script.any", "script.loose", "script.named"]
    assert who("input_text.b") == ["script.any", "script.named"]
    assert who("light.c") == ["script.any", "script.dev", "script.named"]
    assert who("input_number.d") == ["script.any", "script.loose", "script.named", "script.scene"]


def test_what_could_not_be_read_is_said() -> None:
    idx = build_uses({"logic": [{"id": "automation.x", "cfg": None}, {"id": "automation.y", "cfg": {"actions": []}}], "unread": ["nodered"]})
    assert not idx.complete and idx.unread == ["automation.x", "nodered"]
    assert not build_uses({"logic": [{"id": "automation.x", "cfg": None}]}).complete and build_uses({"logic": [{"id": "automation.y", "cfg": {}}]}).complete


async def test_read_from_home_assistant(hass: HomeAssistant) -> None:
    """The whole home read in place: configs as Home Assistant holds them, what it says each refers to, scenes,
    groups and the flows last read."""
    hass.states.async_set("light.kitchen", "off")
    hass.states.async_set("input_number.level", "5")
    hass.states.async_set("group.all", "off", {"entity_id": ["light.kitchen"]})
    assert await async_setup_component(
        hass,
        "automation",
        {"automation": [{"id": "a1", "alias": "Dim", "triggers": [{"trigger": "state", "entity_id": "light.kitchen"}],
                         "actions": [{"action": "input_number.set_value", "target": {"entity_id": "input_number.level"}, "data": {"value": "{{ states('light.kitchen') | length }}"}}]}]},
    )
    assert await async_setup_component(hass, "script", {"script": {"hello": {"sequence": [{"action": "light.toggle", "target": {"entity_id": "light.kitchen"}}]}}})
    await hass.async_block_till_done()
    idx = await read_uses(hass, lambda: {"groups": [{"id": "g", "name": "G", "trig": [], "read": ["input_number.level"], "change": [], "calls": []}]})
    assert idx.complete, idx.unread
    assert [u["who"] for u in idx.of("light.kitchen")] == ["automation.dim", "script.hello", "group.all"]
    assert [u["kind"] + "|" + u["who"] for u in idx.of("input_number.level")] == ["logic|automation.dim", "nodered|nr:g"]
    assert [c["who"] for c in idx.changed_by("input_number.level")] == ["automation.dim"]
    assert [c["who"] for c in idx.changed_by("light.kitchen")] == ["script.hello"]
    assert er.async_get(hass).async_get("automation.dim") is not None
