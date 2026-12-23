"""Who a saved thing is (0.38.0, identity.py): held to the board's own rule (frontend/lib/identity.js) by one file of
cases, tests/shared/identity.json, which tests/identity.test.js reads too. The answers in it are the board's."""

from __future__ import annotations

import json
from pathlib import Path

from custom_components.functions_board.identity import (
    domain_of,
    identify,
    is_identity,
    live_id,
    names_id,
    platform_of,
    same_identity,
)

CASES = json.loads((Path(__file__).parents[1] / "shared" / "identity.json").read_text(encoding="utf-8"))


def _has(entity_id: str) -> bool:
    return entity_id in CASES["has"]


def test_identify_answers_as_the_board_does() -> None:
    """Every case: the same state, the same entity id now, the same holder (and the same ids when ambiguous)."""
    wrong = []
    for case in CASES["identify"]:
        got = identify(case["saved"], CASES["ents"], _has)
        if got != case["expect"]:
            wrong.append((case["saved"], got, case["expect"]))
    assert not wrong, wrong
    states = {c["expect"]["state"] for c in CASES["identify"]}
    assert states == {"same", "renamed", "reused", "missing", "ambiguous", "byname"}, states


def test_live_id_only_when_it_is_known_to_be_the_same_thing() -> None:
    wrong = [
        (c["saved"], live_id(c["saved"], CASES["ents"], _has), c["live"])
        for c in CASES["identify"]
        if live_id(c["saved"], CASES["ents"], _has) != c["live"]
    ]
    assert not wrong, wrong
    assert any(c["live"] is None for c in CASES["identify"]) and any(c["live"] for c in CASES["identify"])


def test_names_id_answers_as_the_board_does() -> None:
    """A whole id, in a template, in the subscript form, as a key; never part of a longer id."""
    wrong = []
    for case in CASES["names"]:
        cfg = case["cfg"] if "cfg" in case else CASES["cfg"]
        if names_id(cfg, case["id"]) != case["expect"]:
            wrong.append((case["id"], case.get("cfg", "(the config)"), case["expect"]))
    assert not wrong, wrong
    assert {c["expect"] for c in CASES["names"]} == {True, False}


def test_the_small_rules() -> None:
    assert platform_of("scene") == "homeassistant" and platform_of("automation") == "automation"
    assert domain_of("light.kitchen") == "light" and domain_of(None) == "" and domain_of("nodot") == "nodot"
    ents = CASES["ents"]
    assert [e["entity_id"] for e in same_identity(ents, "sensor", "acme", "p1")] == ["sensor.power"]
    assert len(same_identity(ents, "switch", "acme", "tw")) == 2
    assert same_identity(ents, "script", "script", None) == [] and same_identity(None, "a", "a", "1") == []
    assert is_identity({"entity_id": "counter.visits", "platform": "counter", "unique_id": 7}, "counter", "counter", "7")
    assert not is_identity({"entity_id": "counter.visits", "platform": "other", "unique_id": 7}, "counter", "counter", "7")
    assert identify({"key": "automation.x", "id": "1"}, None, None)["state"] == "missing"
