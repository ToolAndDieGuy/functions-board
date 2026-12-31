"""The engine's fingerprints (0.38.0, prints.py) held to the board's own (frontend/lib/constants.js: canon, verPrint,
verBehaves) by tests/shared/prints.json, whose answers the board's code gave."""

from __future__ import annotations

import json
from pathlib import Path

from custom_components.functions_board.prints import (
    as_saved,
    canon,
    device_ids_in,
    js_keys,
    js_number,
    same,
    short_hash,
    swap_devices,
    ver_behaves,
    ver_print,
)

CASES = json.loads((Path(__file__).parents[1] / "shared" / "prints.json").read_text(encoding="utf-8"))


def test_canon_writes_every_value_as_the_board_does() -> None:
    wrong = [(c["v"], canon(c["v"]), c["expect"]) for c in CASES["canon"] if canon(c["v"]) != c["expect"]]
    assert not wrong, wrong
    assert len(CASES["canon"]) > 25


def test_numbers_as_javascript_prints_them() -> None:
    """A config read inside Home Assistant has 1.0 where the board, reading JSON, had 1: both are one number."""
    for n, text in (
        (1.0, "1"), (100.0, "100"), (-0.0, "0"), (0.1 + 0.2, "0.30000000000000004"), (1e21, "1e+21"), (1e-7, "1e-7"),
        (123456.789, "123456.789"), (2.0**53, "9007199254740992"), (1e20, "100000000000000000000"), (0.000001, "0.000001"),
        (-2.5e-9, "-2.5e-9"), (float("nan"), "null"), (float("inf"), "null"), (True, "true"), (7, "7"), (1.5e300, "1.5e+300"),
    ):
        assert js_number(n) == text, (n, js_number(n), text)
    assert canon({"for": {"minutes": 1.0}, "pct": 55.5}) == '{"for":{"minutes":1},"pct":55.5}'


def test_keys_in_javascripts_order() -> None:
    """Keys that are array indexes come first, by number; the rest by their UTF-16 code units."""
    assert js_keys(["b", "10", "9", "01", "a", "4294967295", "😀", "é", "Z"]) == ["9", "10", "01", "4294967295", "Z", "a", "b", "é", "😀"]
    assert canon({"b": 1, "a": {"d": 1, "c": 2}}) == '{"a":{"c":2,"d":1},"b":1}'
    assert same({"a": 1, "b": [1, {"x": 1, "y": 2}]}, {"b": [1, {"y": 2, "x": 1}], "a": 1.0})
    assert not same({"a": [1, 2]}, {"a": [2, 1]})


def test_a_function_fingerprint_is_the_boards() -> None:
    wrong = [(c["snap"], ver_print(c["snap"]), c["expect"]) for c in CASES["prints"] if ver_print(c["snap"]) != c["expect"]]
    assert not wrong, wrong
    # which automations are on, the layout and the devices are not in it; a step changed is
    a, b, c = (CASES["prints"][i]["expect"] for i in (2, 3, 4))
    assert a != b and b == c


def test_a_fingerprint_of_everything_a_version_keeps_now() -> None:
    """fmt 2: the same over scenes and form helpers too, each setting's value and each piece's registry settings."""
    base = {
        "members": ["automation.a", "scene.s", "input_number.n"],
        "items": {
            "automation.a": {"dom": "automation", "id": "1", "cfg": {"alias": "A"}, "on": True, "reg": {"icon": "mdi:a"}},
            "scene.s": {"dom": "scene", "id": "s1", "cfg": {"name": "S", "entities": {}}},
            "input_number.n": {"dom": "input_number", "id": "n", "cfg": {"name": "N"}, "value": "5.0"},
        },
    }
    p = ver_print(base, 2)
    assert p.startswith("2") and p != ver_print(base, 1)

    def changed(path: list[str], value: object) -> dict:
        out = json.loads(json.dumps(base))
        at = out
        for k in path[:-1]:
            at = at[k]
        at[path[-1]] = value
        return out

    assert ver_print(changed(["items", "scene.s", "cfg"], {"name": "S2", "entities": {}}), 2) != p
    assert ver_print(changed(["items", "input_number.n", "value"], "6.0"), 2) != p
    assert ver_print(changed(["items", "automation.a", "reg"], {"icon": "mdi:b"}), 2) != p
    assert ver_print(changed(["items", "automation.a", "on"], False), 2) == p
    # ... and as a version from before would have it, the scene and what it didn't keep are not in it
    assert ver_print(changed(["items", "scene.s", "cfg"], {"name": "S2", "entities": {}}), 1) == ver_print(base, 1)
    assert ver_print(changed(["items", "input_number.n", "value"], "6.0"), 1) == ver_print(base, 1)
    entry = changed(["items", "sensor.t"], {"dom": "sensor", "kind": "entry", "cfg": {"state": "{{ 1 }}"}})
    assert ver_print(entry, 1) == ver_print(base, 1) and ver_print(entry, 2) != p


def test_what_makes_it_behave_is_the_boards() -> None:
    wrong = [(c["cfg"], ver_behaves(c["cfg"]), c["expect"]) for c in CASES["behaves"] if ver_behaves(c["cfg"]) != c["expect"]]
    assert not wrong, wrong


def test_as_saved() -> None:
    want = {"id": "1", "alias": "A", "triggers": [{"trigger": "time", "at": "07:00:00"}], "actions": [{"delay": 1}]}
    assert as_saved({**want, "id": "other", "description": ""}, want, "automation")
    assert as_saved({"alias": "A", "trigger": {"trigger": "time", "at": "07:00:00"}, "action": {"delay": 1.0}, "mode": "single"}, {"alias": "A", "trigger": {"trigger": "time", "at": "07:00:00"}, "action": {"delay": 1}}, "automation")
    assert not as_saved({**want, "alias": "B"}, want, "automation")
    assert not as_saved({**want, "conditions": [{"condition": "state"}]}, want, "automation")
    assert as_saved({"name": "N", "min": 0, "extra": 1}, {"name": "N", "min": 0}, "input_number")
    assert not as_saved(None, want, "automation") and not as_saved({"name": "M"}, {"name": "N"}, "input_number")


def test_devices_in_a_config() -> None:
    old, new = "a" * 32, "b" * 32
    cfg = {"triggers": [{"device_id": old, "x": {"device_id": [old, "c" * 32, "not-a-device"]}}], "actions": [{"target": {"device_id": "short"}}]}
    assert device_ids_in(cfg) == {old, "c" * 32}
    swapped = swap_devices(cfg, {old: new})
    assert device_ids_in(swapped) == {new, "c" * 32} and device_ids_in(cfg) == {old, "c" * 32}
    assert swap_devices(cfg, {}) is cfg


def test_short_hash_counts_as_javascript_does() -> None:
    assert short_hash("😀").endswith("2") and short_hash("") == "811c9dc5010001930"
    assert len(CASES["marks"]) >= 6 and not [c for c in CASES["marks"] if short_hash(c["text"]) != c["expect"]]
