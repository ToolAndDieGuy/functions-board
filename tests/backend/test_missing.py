"""0.16.2: a Repair for a function whose automations or scripts use something Home Assistant no longer has.

What each uses is what Home Assistant works out for it; an automation turned off isn't checked (it may be off on
purpose); the Repair follows changes and goes away once nothing is missing.
"""

from __future__ import annotations

from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er, issue_registry as ir, label_registry as lr
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

DOMAIN = "functions_board"


async def _settle(hass: HomeAssistant) -> None:
    # (0.38.0, step 3: a function's entities appearing are a change the look waits for too, so twice)
    for _ in range(2):
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=11))
        await hass.async_block_till_done()


def _issue(hass: HomeAssistant, label: str):
    return ir.async_get(hass).async_get_issue(DOMAIN, "missing_refs_" + label)


async def test_missing_refs_repair(hass: HomeAssistant) -> None:
    hass.states.async_set("light.there", "off")
    hass.states.async_set("binary_sensor.door", "off")
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "automation", {"automation": [
        {"id": "a1", "alias": "Porch on", "triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}],
         "actions": [{"action": "light.turn_on", "target": {"entity_id": ["light.there", "light.gone"]}}]},
        {"id": "a2", "alias": "Hall off", "triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "off"}],
         "actions": [{"action": "light.turn_off", "target": {"entity_id": "light.hall_gone"}}]},
        {"id": "a3", "alias": "Elsewhere", "triggers": [{"trigger": "state", "entity_id": "binary_sensor.door", "to": "on"}],
         "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.not_in_the_function"}}]},
    ]})
    assert await async_setup_component(hass, "script", {"script": {"s1": {"alias": "Night", "sequence": [
        {"action": "light.turn_off", "target": {"device_id": "no_such_device", "area_id": "no_such_area"}},
        {"action": "light.turn_off", "target": {"entity_id": "light.disabled_one"}},
    ]}}})
    await hass.async_block_till_done()
    ents = er.async_get(hass)
    # in the registry but disabled (no state): not missing
    ents.async_get_or_create("light", "demo", "dis1", suggested_object_id="disabled_one", disabled_by=er.RegistryEntryDisabler.USER)
    label = lr.async_get(hass).async_create("Porch").label_id
    for eid in ("automation.porch_on", "automation.hall_off", "script.s1"):
        ents.async_update_entity(eid, labels={label})

    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    hass.data[DATA_KEY].data["functions"] = [label]
    await _settle(hass)

    issue = _issue(hass, label)
    assert issue is not None and issue.translation_key == "missing_refs" and not issue.is_fixable
    items = issue.translation_placeholders["items"]
    assert issue.translation_placeholders["function"] == "Porch"
    assert "- Porch on: entity `light.gone`" in items and "- Hall off: entity `light.hall_gone`" in items
    assert "device `no_such_device`" in items and "area `no_such_area`" in items
    for fine in ("light.there", "binary_sensor.door", "light.disabled_one", "light.not_in_the_function"):
        assert fine not in items

    # one dismissed on the board (or ignored for good) isn't raised here either
    hass.data[DATA_KEY].data["layouts"] = {label: {"dismissed": [{"k": "d_missing|device:no_such_device", "at": 1}, {"k": "t_missing|area:no_such_area", "ever": True}]}}
    hass.data[DATA_KEY].notify(hass, {"what": "layout", "label": label})
    await _settle(hass)
    items = _issue(hass, label).translation_placeholders["items"]
    assert "no_such_device" not in items and "no_such_area" not in items and "light.gone" in items

    # an automation turned off isn't checked
    await hass.services.async_call("automation", "turn_off", {"entity_id": "automation.hall_off"}, blocking=True)
    await _settle(hass)
    assert "light.hall_gone" not in _issue(hass, label).translation_placeholders["items"]

    # what was missing comes back: once nothing is, the Repair goes
    hass.states.async_set("light.gone", "off")
    await _settle(hass)
    assert _issue(hass, label) is None
    # brought back on the board: raised again; and a label that's no longer a function has none
    hass.data[DATA_KEY].data["layouts"] = {}
    hass.data[DATA_KEY].notify(hass, {"what": "layout", "label": label})
    await _settle(hass)
    assert "device `no_such_device`" in _issue(hass, label).translation_placeholders["items"]
    hass.data[DATA_KEY].data["functions"] = []
    hass.data[DATA_KEY].notify(hass, {"what": "functions"})
    await _settle(hass)
    assert _issue(hass, label) is None

    # unloading takes its Repairs away
    hass.data[DATA_KEY].data["functions"] = [label]
    hass.data[DATA_KEY].notify(hass, {"what": "functions"})
    await _settle(hass)
    assert _issue(hass, label) is not None

    # 0.18.3: an expired dismissal (gone > 24h ago, not ignored for good) no longer suppresses the Repair
    hass.data[DATA_KEY].data["layouts"] = {label: {"dismissed": [{"k": "d_missing|device:no_such_device", "at": 1, "gone": 2}]}}
    hass.data[DATA_KEY].notify(hass, {"what": "layout", "label": label})
    await _settle(hass)
    assert "device `no_such_device`" in _issue(hass, label).translation_placeholders["items"]

    # 0.18.3: script.reload service call triggers a re-check (HA doesn't fire a script_reloaded event)
    hass.data[DATA_KEY].data["layouts"] = {label: {"dismissed": [{"k": "d_missing|device:no_such_device", "ever": True}, {"k": "t_missing|area:no_such_area", "ever": True}]}}
    hass.bus.async_fire("call_service", {"domain": "script", "service": "reload", "service_data": {}})
    await _settle(hass)
    assert _issue(hass, label) is None

    hass.data[DATA_KEY].data["layouts"] = {}
    hass.data[DATA_KEY].notify(hass, {"what": "layout", "label": label})
    await _settle(hass)
    assert _issue(hass, label) is not None
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert _issue(hass, label) is None


async def test_missing_ignores_all_none_and_malformed_functions(hass: HomeAssistant) -> None:
    """0.20.0 entity_id: all / none and non-string legacy function entries do not raise Repairs or crash."""
    from custom_components.functions_board.missing import missing_by_function

    res = missing_by_function(hass, [{"odd": 1}, "", 42], "not_a_dict")  # type: ignore[arg-type]
    assert res == {}


async def _home_with(hass: HomeAssistant, scripts: dict) -> dict[str, str]:
    """Scripts, each in a function of its own: { script: its function's label }."""
    hass.states.async_set("light.there", "off")
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "script", {"script": scripts})
    await hass.async_block_till_done()
    ents, labels, out = er.async_get(hass), lr.async_get(hass), {}
    for key in scripts:
        out[key] = labels.async_create(key).label_id
        ents.async_update_entity(f"script.{key}", labels={out[key]})
    return out


NIGHT = {"alias": "Night", "sequence": [{"action": "light.turn_off", "target": {"entity_id": ["light.there", "light.gone"]}}]}


async def test_missing_with_templates_in_a_target_list(hass: HomeAssistant) -> None:
    """0.39.0b7: a target that lists templates. Home Assistant hands back the Template objects among the ids: the look
    stopped there, for every function, and nothing missing was said any more."""
    from custom_components.functions_board.missing import missing_by_function  # noqa: PLC0415
    from custom_components.functions_board.uses import read_uses, refs_of  # noqa: PLC0415

    def off(**target):
        return {"action": "light.turn_off", "target": target}

    fns = await _home_with(hass, {
        "two": {"alias": "Two", "sequence": [off(entity_id=["{{ 'light.' ~ a }}", "{{ 'light.' ~ b }}"])]},
        "mixed": {"alias": "Mixed", "sequence": [off(entity_id=["{{ 'light.' ~ a }}", "light.there", "light.lost"])]},
        "device": {"alias": "Device", "sequence": [off(device_id=["{{ a }}"])]},
        "places": {"alias": "Places", "sequence": [off(area_id=["{{ a }}"], floor_id=["{{ a }}"], label_id=["{{ a }}"])]},
        "alone": {"alias": "Alone", "sequence": [off(entity_id="{{ 'light.' ~ a }}")]},
        "night": NIGHT,
    })
    # what a template will name isn't known until it runs, so it isn't missing; what is written beside it still is, and
    # the functions after it are looked at too
    unread: set[str] = set()
    assert missing_by_function(hass, list(fns.values()), None, unread) == {
        fns["mixed"]: [("script.mixed", "entity", "light.lost")], fns["night"]: [("script.night", "entity", "light.gone")]}
    assert unread == set()
    # the one reader both the look and the index of who uses what go through
    refs, whole = refs_of(hass.data["entity_components"]["script"].get_entity("script.mixed"))
    assert whole and refs["entity"] == ["light.lost", "light.there"]
    assert [u["who"] for u in (await read_uses(hass)).of("light.lost")] == ["script.mixed"]


async def test_one_that_cant_be_read_doesnt_stop_the_others(hass: HomeAssistant, caplog) -> None:
    """0.39.0b7: Home Assistant raising for one script leaves that one out, said once in the log, and finds the rest."""
    from unittest.mock import patch  # noqa: PLC0415

    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    fns = await _home_with(hass, {"bad": {"alias": "Bad", "sequence": [{"action": "light.turn_on", "target": {"entity_id": "light.lost"}}]}, "night": NIGHT})
    ent = hass.data["entity_components"]["script"].get_entity("script.bad")
    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    board = hass.data[DATA_KEY]
    board.data["functions"] = list(fns.values())

    was = type(ent).referenced_entities

    def read(self):
        if self is ent:
            raise TypeError("no")
        return was.__get__(self)

    with patch.object(type(ent), "referenced_entities", property(read)):
        board.missing._check()
        board.missing._check()
    assert board.missing.found == {fns["night"]: [("script.night", "entity", "light.gone")]}
    assert caplog.text.count("What script.bad refers to couldn't be read in full") == 1


async def test_a_look_that_fails_says_nothing_is_known(hass: HomeAssistant) -> None:
    """0.39.0b7: found is None until a look has finished, and again when one fails: "0" was said for a day by a look that
    never got to its end."""
    from unittest.mock import patch  # noqa: PLC0415

    import pytest  # noqa: PLC0415

    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    fns = await _home_with(hass, {"night": NIGHT})
    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    board = hass.data[DATA_KEY]
    board.data["functions"] = list(fns.values())
    assert board.missing.found is None
    board.missing._check()
    assert list(board.missing.found) == [fns["night"]]
    with patch("custom_components.functions_board.missing.missing_by_function", side_effect=RuntimeError("x")), pytest.raises(RuntimeError):
        board.missing._check()
    assert board.missing.found is None
