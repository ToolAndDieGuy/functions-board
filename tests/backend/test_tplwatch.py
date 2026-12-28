"""0.37.0: when templates were last true, kept by the integration (tplwatch.py).

A template binary sensor turning on and an automation started by a template trigger are what it listens for; it
keeps when, and when it first saw each, in its own store; it changes nothing in Home Assistant. The diagnostics file
says how many it watches, never which.
"""

from __future__ import annotations

import time

from datetime import timedelta
import json
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

DOMAIN = "functions_board"


async def _settle(hass: HomeAssistant, seconds: int = 11) -> None:
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=seconds))
    await hass.async_block_till_done()


async def _home(hass: HomeAssistant) -> None:
    hass.states.async_set("input_boolean.door", "off")
    hass.states.async_set("sensor.temp", "18")
    # a binary sensor that is no template's: never watched
    hass.states.async_set("binary_sensor.plain", "off")
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "template", {"template": [
        {"binary_sensor": [
            {"name": "Door open", "unique_id": "tw_door", "state": "{{ is_state('input_boolean.door', 'on') }}"},
            {"name": "No id", "state": "{{ states('sensor.temp') | float(0) > 30 }}"},
        ]},
        {"sensor": [{"name": "Not a binary", "state": "{{ states('sensor.temp') }}"}]},
    ]})
    assert await async_setup_component(hass, "automation", {"automation": [
        {"id": "tw_hot", "alias": "When hot", "triggers": [{"trigger": "template", "value_template": "{{ states('sensor.temp') | float(0) > 25 }}"}], "actions": []},
        {"id": "tw_state", "alias": "On the door", "triggers": [{"trigger": "state", "entity_id": "input_boolean.door", "to": "on"}], "actions": []},
    ]})
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    await _settle(hass)


def _watch(hass: HomeAssistant):
    return hass.data[DOMAIN].tplwatch


def _aside(hass: HomeAssistant):
    return hass.data[DOMAIN].aside


async def test_watches_template_binary_sensors_and_template_triggers(hass: HomeAssistant, hass_ws_client) -> None:
    await _home(hass)
    seen = _watch(hass).seen()
    # every template binary sensor (with a unique id or without), no other binary sensor or template entity
    assert set(seen["sensors"]) == {"binary_sensor.door_open", "binary_sensor.no_id"}
    assert all(v["on"] is None and v["first"] > 0 for v in seen["sensors"].values())
    # every automation, none fired yet
    assert set(seen["autos"]) == {"automation.when_hot", "automation.on_the_door"}
    assert all(v["fired"] is None for v in seen["autos"].values())
    assert seen["since"] > 0 and seen["now"] >= seen["since"] and seen["dismissed"] == {}

    # the sensor turns on: when is kept; turning off changes nothing
    hass.states.async_set("input_boolean.door", "on")
    await hass.async_block_till_done()
    on = _watch(hass).seen()["sensors"]["binary_sensor.door_open"]["on"]
    assert on is not None and on >= seen["since"]
    hass.states.async_set("input_boolean.door", "off")
    await hass.async_block_till_done()
    assert _watch(hass).seen()["sensors"]["binary_sensor.door_open"]["on"] == on
    assert _watch(hass).seen()["sensors"]["binary_sensor.no_id"]["on"] is None
    hass.states.async_set("binary_sensor.plain", "on")
    await hass.async_block_till_done()
    assert "binary_sensor.plain" not in _watch(hass).seen()["sensors"]
    # (the state trigger's automation ran, but not from a template: not counted)
    assert _watch(hass).seen()["autos"]["automation.on_the_door"]["fired"] is None

    # the template trigger fires: the automation's time is kept; the sensor with no unique id turns on too
    hass.states.async_set("sensor.temp", "31")
    await hass.async_block_till_done()
    now = _watch(hass).seen()
    assert now["autos"]["automation.when_hot"]["fired"] is not None
    assert now["sensors"]["binary_sensor.no_id"]["on"] is not None

    # the board reads it over the websocket (admins only)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/template_watch"})
    res = (await ws.receive_json())["result"]
    assert set(res) == {"now", "since", "beat", "gaps", "sensors", "autos", "dismissed"} and res["autos"]["automation.when_hot"]["fired"] is not None


async def test_a_sensor_on_when_first_seen_counts_as_true_and_gone_ones_are_let_go(hass: HomeAssistant) -> None:
    hass.states.async_set("input_boolean.door", "on")
    await _home(hass)
    hass.states.async_set("input_boolean.door", "on")
    await hass.async_block_till_done()
    assert _watch(hass).seen()["sensors"]["binary_sensor.door_open"]["on"] is not None
    # an automation that's gone (not in the registry, no state) is let go at the next look; one made since is noted
    hass.states.async_set("automation.passing", "on")
    hass.bus.async_fire("automation_reloaded")
    await hass.async_block_till_done()
    await _settle(hass)
    assert "automation.passing" in _watch(hass).seen()["autos"]
    hass.states.async_remove("automation.passing")
    hass.bus.async_fire("automation_reloaded")
    await hass.async_block_till_done()
    await _settle(hass)
    assert "automation.passing" not in _watch(hass).seen()["autos"]
    assert "automation.when_hot" in _watch(hass).seen()["autos"]


async def test_one_removed_is_let_go_at_once_and_one_renamed_keeps_its_times(hass: HomeAssistant) -> None:
    """Deleted and made again under the same entity ID within the ten seconds before the next look, a sensor or an
    automation is a new one: nothing of the old one's times is kept (a real-HA test's second attempt read the first's)."""
    from homeassistant.helpers import entity_registry as er

    await _home(hass)
    hass.states.async_set("input_boolean.door", "on")
    hass.states.async_set("sensor.temp", "40")
    await hass.async_block_till_done()
    seen = _watch(hass).seen()
    assert seen["sensors"]["binary_sensor.door_open"]["on"] is not None
    assert seen["autos"]["automation.when_hot"]["fired"] is not None
    reg = er.async_get(hass)
    # renamed: what was kept goes with it (since when it has been watched, above all)
    first = seen["sensors"]["binary_sensor.door_open"]["first"]
    reg.async_update_entity("binary_sensor.door_open", new_entity_id="binary_sensor.door_ajar")
    await hass.async_block_till_done()
    seen = _watch(hass).seen()
    assert "binary_sensor.door_open" not in seen["sensors"]
    assert seen["sensors"]["binary_sensor.door_ajar"]["on"] is not None
    assert seen["sensors"]["binary_sensor.door_ajar"]["first"] == first
    # removed: let go before any look (no time has passed)
    reg.async_remove("binary_sensor.door_ajar")
    reg.async_remove("automation.when_hot")
    await hass.async_block_till_done()
    seen = _watch(hass).seen()
    assert "binary_sensor.door_ajar" not in seen["sensors"]
    assert "automation.when_hot" not in seen["autos"]
    assert "automation.on_the_door" in seen["autos"]


async def test_dismissals_are_kept_shared_and_validated(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token) -> None:
    await _home(hass)
    ws = await hass_ws_client(hass)
    heard = []
    await ws.send_json_auto_id({"type": "functions_board/subscribe"})
    assert (await ws.receive_json())["success"]

    await ws.send_json_auto_id({"type": "functions_board/set_aside", "key": "sensor|binary_sensor.door_open", "level": "week", "sig": "abc", "client": "c1"})
    for _ in range(2):
        msg = await ws.receive_json()
        if msg["type"] == "event":
            heard.append(msg["event"])
        else:
            assert msg["success"] and msg["result"]["items"]["sensor|binary_sensor.door_open"]["level"] == "week"
            # (0.37.1b5) with Home Assistant's clock, as template_watch answers, so the board puts the time on its own
            assert isinstance(msg["result"].get("now"), float) and abs(msg["result"]["now"] - time.time()) < 60
    # every board is told (with who did it), so another board shows it dismissed too
    assert heard == [{"what": "aside", "client": "c1"}]
    kept = _watch(hass).seen()["dismissed"]["sensor|binary_sensor.door_open"]
    assert kept["level"] == "week" and kept["sig"] == "abc" and kept["at"] > 0

    # at a month it's dismissed again, with the template it was dismissed for
    await ws.send_json_auto_id({"type": "functions_board/set_aside", "key": "sensor|binary_sensor.door_open", "level": "month", "sig": "def"})
    msgs = [await ws.receive_json(), await ws.receive_json()]
    assert _watch(hass).seen()["dismissed"]["sensor|binary_sensor.door_open"]["level"] == "month"
    # brought back: no level
    await ws.send_json_auto_id({"type": "functions_board/set_aside", "key": "sensor|binary_sensor.door_open"})
    msgs = [await ws.receive_json(), await ws.receive_json()]
    assert any(m.get("success") for m in msgs) and _watch(hass).seen()["dismissed"] == {}

    # what isn't a key of its own kind, or a level it has, is refused
    # (0.39.0) one that Explore found no way to start: said to be intended, for one entity, and taken back
    async def answer(msg):
        await ws.send_json_auto_id(msg)
        while True:
            got = await ws.receive_json()
            if got["type"] != "event":
                return got

    kept = (await answer({"type": "functions_board/set_aside", "key": "nostart|automation.when_hot", "level": "meant", "sig": "s1"}))["result"]["items"]
    assert kept["nostart|automation.when_hot"]["level"] == "meant" and kept["nostart|automation.when_hot"]["sig"] == "s1"
    assert (await answer({"type": "functions_board/set_aside", "key": "nostart|automation.when_hot|automation.other", "level": "meant"}))["success"] is False
    assert (await answer({"type": "functions_board/set_aside", "key": "nostart|automation.when_hot", "level": "week"}))["success"] is False
    assert "nostart|automation.when_hot" not in (await answer({"type": "functions_board/set_aside", "key": "nostart|automation.when_hot"}))["result"]["items"]
    await ws.send_json_auto_id({"type": "functions_board/set_aside", "key": "nonsense", "level": "week"})
    res = await ws.receive_json()
    assert not res["success"] and res["error"]["code"] == "bad_key"
    await ws.send_json_auto_id({"type": "functions_board/set_aside", "key": "trigger|automation.when_hot", "level": "year"})
    assert not (await ws.receive_json())["success"]

    # not without an admin login
    ro = await hass_ws_client(hass, hass_read_only_access_token)
    for msg in ({"type": "functions_board/template_watch"}, {"type": "functions_board/set_aside", "key": "trigger|automation.when_hot", "level": "week"}):
        await ro.send_json_auto_id(msg)
        res = await ro.receive_json()
        assert not res["success"] and res["error"]["code"] == "unauthorized"
    assert _watch(hass).seen()["dismissed"] == {}


async def test_kept_across_a_restart_and_only_in_its_own_store(hass: HomeAssistant, hass_storage) -> None:
    await _home(hass)
    hass.states.async_set("sensor.temp", "31")
    await hass.async_block_till_done()
    assert _aside(hass).put("trigger|automation.when_hot", "month", "s1") is None
    # written a while after it changes, not at each change
    assert "functions_board.tplwatch" not in hass_storage
    await _settle(hass, 31)
    stored = hass_storage["functions_board.tplwatch"]["data"]
    assert stored["autos"]["automation.when_hot"]["fired"] is not None
    assert hass_storage["functions_board.setaside"]["data"]["items"]["trigger|automation.when_hot"]["level"] == "month"
    since = stored["since"]

    # read again as a restart reads it: the same facts, the same start; what's damaged is left out
    from custom_components.functions_board.tplwatch import TemplateWatch, _clean  # noqa: PLC0415

    from custom_components.functions_board.setaside import SetAside, clean  # noqa: PLC0415

    aside = SetAside(hass)
    await aside.async_load()
    assert aside.items == _aside(hass).items
    again = TemplateWatch(hass, aside)
    await again.async_load()
    assert again.data["since"] == since and again.data["autos"]["automation.when_hot"]["fired"] == stored["autos"]["automation.when_hot"]["fired"]
    cleaned = _clean({"since": "x", "sensors": {"binary_sensor.a": {"first": 5, "on": "never"}, 7: {}, "binary_sensor.b": {"on": 5}}, "autos": []}, 100.0)
    assert cleaned["since"] == 100.0 and cleaned["sensors"] == {"binary_sensor.a": {"first": 5.0, "on": None}} and cleaned["autos"] == {}
    kept = clean({"bad": {"level": "week"}, "sensor|binary_sensor.a": {"level": "nope"}, "trigger|automation.a": {"level": "week", "sig": 3}, "conflict|light.a|automation.a": {"level": "meant"}, "sensor|binary_sensor.b": {"level": "meant"}}, 100.0)
    assert list(kept) == ["trigger|automation.a"] and kept["trigger|automation.a"]["sig"] == "3"


async def test_what_the_template_watch_kept_is_taken_over_once(hass: HomeAssistant, hass_storage) -> None:
    """0.39.0: dismissals of templates move into the home's one list; one brought back since isn't set aside again."""
    old = {"level": "month", "sig": "a:b", "at": 1700000000.0}
    hass_storage["functions_board.tplwatch"] = {"version": 1, "minor_version": 1, "key": "functions_board.tplwatch", "data": {"since": 1.0, "sensors": {}, "autos": {}, "dismissed": {"trigger|automation.when_hot": old, "nonsense": {"level": "week"}}}}
    await _home(hass)
    assert _aside(hass).items == {"trigger|automation.when_hot": old} and _watch(hass).seen()["dismissed"] == {"trigger|automation.when_hot": old}
    assert _aside(hass).put("trigger|automation.when_hot", None) is None
    await _settle(hass, 31)
    from custom_components.functions_board.setaside import SetAside  # noqa: PLC0415

    again = SetAside(hass)
    await again.async_load()
    assert again.items == {} and not again._new
    again.take({"trigger|automation.when_hot": old})
    assert again.items == {}


async def test_a_dismissed_row_of_home_health_is_kept_and_follows_its_entity(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """0.39.0b8: any row of Home health's own lists: more than one of an entity, each with a mark of what was found; what
    has no entity (a blueprint, a dashboard) by a name shaped like one."""
    from homeassistant.const import EVENT_HOMEASSISTANT_FINAL_WRITE  # noqa: PLC0415
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    from custom_components.functions_board.setaside import SetAside, parts  # noqa: PLC0415

    await _home(hass)
    aside, ws = _aside(hass), await hass_ws_client(hass)

    async def put(key: str, **more) -> dict:
        await ws.send_json_auto_id({"type": "functions_board/set_aside", "key": key, **more})
        return await ws.receive_json()

    reg = er.async_get(hass)
    ent = reg.async_get_or_create("automation", "automation", "row", suggested_object_id="row").entity_id
    for key in (f"found:abc12|{ent}", f"found:zz9|{ent}", "found:abc12|blueprint.me_some_thing_yaml"):
        assert (await put(key, level="meant", sig="1:2"))["success"]
    assert len(aside.items) == 3 and aside.items[f"found:zz9|{ent}"]["sig"] == "1:2" and set(aside.of("found")) == set(aside.items) and not aside.of("conflict")
    # a kind that has a mark needs one, and one that hasn't takes none; nor another level, nor two entities
    for bad in (f"found|{ent}", f"found:|{ent}", f"found:NO|{ent}", f"found:{'a' * 17}|{ent}", f"quiet:abc|{ent}", f"found:abc|{ent}|{ent}"):
        assert parts(bad) is None and (await put(bad, level="meant"))["error"]["code"] == "bad_key"
    assert (await put(f"found:abc12|{ent}", level="week"))["error"]["code"] == "bad_level"
    reg.async_update_entity(ent, new_entity_id="automation.row_two")
    await hass.async_block_till_done()
    assert set(aside.items) == {"found:abc12|automation.row_two", "found:zz9|automation.row_two", "found:abc12|blueprint.me_some_thing_yaml"}
    # read again as a restart reads it (written as Home Assistant stops)
    hass.bus.async_fire(EVENT_HOMEASSISTANT_FINAL_WRITE)
    await hass.async_block_till_done()
    again = SetAside(hass)
    await again.async_load()
    assert again.items == aside.items
    # brought back, and gone with its entity
    assert (await put("found:zz9|automation.row_two"))["success"] and "found:zz9|automation.row_two" not in aside.items
    reg.async_remove("automation.row_two")
    await hass.async_block_till_done()
    assert set(aside.items) == {"found:abc12|blueprint.me_some_thing_yaml"}


async def test_what_is_meant_follows_every_entity_it_names(hass: HomeAssistant) -> None:
    """0.39.0: two automations that pull one thing two ways on purpose: three entities in one key."""
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    await _home(hass)
    a, key = _aside(hass), "conflict|binary_sensor.door_open|automation.on_the_door|automation.when_hot"
    assert a.put(key, "week") == "bad_level" and a.put("conflict|binary_sensor.door_open|automation.when_hot", "meant") == "bad_key"
    assert a.put(key, "meant", "s1", "  the last one wins  ") is None and a.items[key]["note"] == "the last one wins"
    reg = er.async_get(hass)
    reg.async_update_entity("automation.when_hot", new_entity_id="automation.too_hot")
    await hass.async_block_till_done()
    moved = "conflict|binary_sensor.door_open|automation.on_the_door|automation.too_hot"
    assert list(a.items) == [moved] and a.items[moved]["sig"] == "s1"
    reg.async_remove("binary_sensor.door_open")
    await hass.async_block_till_done()
    assert a.items == {}


async def test_what_a_later_version_set_aside_is_kept(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """0.39.0b9: going back a version and forward again loses nothing. A kind, a level or a shape this version doesn't know is written
    back as it was, follows its entity, and is never answered as one of its own."""
    from homeassistant.const import EVENT_HOMEASSISTANT_FINAL_WRITE  # noqa: PLC0415
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    from custom_components.functions_board.setaside import SetAside, later  # noqa: PLC0415

    new = {"nextkind:m1|automation.when_hot": {"level": "meant", "sig": "s", "at": 5.0, "more": {"a": [1]}}, "quiet|automation.on_the_door": {"level": "season", "at": 5.0}}
    hass_storage["functions_board.setaside"] = {"version": 1, "minor_version": 1, "key": "functions_board.setaside", "data": {"items": {**new, "found:abc|automation.when_hot": {"level": "meant", "sig": "x", "at": 5.0}, "not a key": {"level": "meant"}, "x|" + "y" * 300: {"level": "meant"}}}}
    await _home(hass)
    a = _aside(hass)
    assert list(a.items) == ["found:abc|automation.when_hot"] and a.later == new and set(a.answer()["items"]) == {"found:abc|automation.when_hot"}
    # something else is set aside, and an entity it names is renamed: both are still there, as they were
    assert a.put("quiet|automation.when_hot", "meant") is None
    er.async_get(hass).async_update_entity("automation.when_hot", new_entity_id="automation.too_hot")
    await hass.async_block_till_done()
    hass.bus.async_fire(EVENT_HOMEASSISTANT_FINAL_WRITE)
    await hass.async_block_till_done()
    kept = hass_storage["functions_board.setaside"]["data"]["items"]
    assert kept["nextkind:m1|automation.too_hot"] == new["nextkind:m1|automation.when_hot"] and kept["quiet|automation.on_the_door"] == new["quiet|automation.on_the_door"] and len(kept) == 4
    # its entity gone, it goes with it, as everything here does
    er.async_get(hass).async_remove("automation.too_hot")
    await hass.async_block_till_done()
    assert list(a.later) == ["quiet|automation.on_the_door"] and a.items == {}
    again = SetAside(hass)
    assert later({"x|a.b": {"level": 3}, "big|a.b": {"level": "meant", "note": "n" * 3000}}) == {} and again.later == {}


async def test_nothing_is_let_go_while_home_assistant_is_starting(hass: HomeAssistant) -> None:
    """0.37.0rc3: one set up in YAML without an ID has no registry entry; before its integration has loaded it has no
    state either. A look made then (ten seconds after a registry event from an integration that loaded early) let go of
    it, and of the times kept for it."""
    from homeassistant.const import EVENT_HOMEASSISTANT_STARTED  # noqa: PLC0415
    from homeassistant.core import CoreState  # noqa: PLC0415
    from homeassistant.helpers import entity_registry as er  # noqa: PLC0415

    from custom_components.functions_board.setaside import SetAside  # noqa: PLC0415
    from custom_components.functions_board.tplwatch import TemplateWatch  # noqa: PLC0415

    hass.set_state(CoreState.starting)
    watch = TemplateWatch(hass, hass.data[DOMAIN].aside if DOMAIN in hass.data else SetAside(hass))
    watch.data["autos"]["automation.no_id"] = {"first": 1000.0, "fired": 2000.0}
    watch.data["sensors"]["binary_sensor.no_id"] = {"first": 1000.0, "on": 2000.0}
    watch.start()
    # an integration that loads early registers an entity, and automations reload: neither brings a look yet
    er.async_get(hass).async_get_or_create("binary_sensor", "early", "one")
    hass.bus.async_fire("automation_reloaded")
    await hass.async_block_till_done()
    await _settle(hass)
    assert watch.data["autos"]["automation.no_id"]["fired"] == 2000.0 and watch.data["sensors"]["binary_sensor.no_id"]["on"] == 2000.0
    # started, with the automation there and the sensor gone for good: the look keeps the one and lets the other go
    hass.states.async_set("automation.no_id", "on")
    hass.set_state(CoreState.running)
    hass.bus.async_fire(EVENT_HOMEASSISTANT_STARTED)
    await hass.async_block_till_done()
    await _settle(hass)
    assert watch.data["autos"]["automation.no_id"] == {"first": 1000.0, "fired": 2000.0}
    assert "binary_sensor.no_id" not in watch.data["sensors"]
    watch.stop()


async def test_diagnostics_say_how_many_never_which(hass: HomeAssistant, hass_ws_client) -> None:
    await _home(hass)
    _aside(hass).put("sensor|binary_sensor.door_open", "week", "canary-sig-5521")
    ws = await hass_ws_client(hass)
    for anonymise in (True, False):
        await ws.send_json_auto_id({"type": "functions_board/diagnostics", "anonymise": anonymise})
        out = (await ws.receive_json())["result"]
        tw = out["template_watch"]
        assert tw["sensors"] == 2 and tw["automations"] == 2 and tw["dismissed"] == 1 and set(tw) == {"since", "sensors", "automations", "dismissed"}
        assert out["set_aside"] == {"sensor": 1, "trigger": 0, "conflict": 0, "blocked": 0, "stopped": 0, "slower": 0, "busier": 0, "quiet": 0, "nostart": 0, "found": 0}
        assert "canary-sig-5521" not in json.dumps(out) and "door_open" not in json.dumps(tw)


async def test_stops_listening_when_unloaded(hass: HomeAssistant) -> None:
    await _home(hass)
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    before = json.dumps(_watch(hass).seen()["sensors"], sort_keys=True)
    hass.states.async_set("input_boolean.door", "on")
    hass.states.async_set("sensor.temp", "40")
    await hass.async_block_till_done()
    assert json.dumps(_watch(hass).seen()["sensors"], sort_keys=True) == before
    assert _watch(hass).seen()["autos"]["automation.when_hot"]["fired"] is None


async def test_when_a_sensor_stopped_being_true_is_kept(hass: HomeAssistant) -> None:
    """(0.37.2, N31) "Last true" is when it went off, not when it came on: on for weeks and off a week ago is a week."""
    import time as _t

    await _home(hass)
    hass.states.async_set("input_boolean.door", "on")
    await hass.async_block_till_done()
    rec = _watch(hass).seen()["sensors"]["binary_sensor.door_open"]
    assert rec["on"] is not None and rec.get("off") is None
    went_on = rec["on"]
    hass.states.async_set("input_boolean.door", "off")
    await hass.async_block_till_done()
    rec = _watch(hass).seen()["sensors"]["binary_sensor.door_open"]
    assert rec["on"] == went_on and rec["off"] is not None and rec["off"] >= went_on
    # on when listening stopped, off when it started again: it went off in between (at the latest, then)
    w = _watch(hass)
    w.data["sensors"]["binary_sensor.door_open"].update({"on": _t.time() - 100, "off": _t.time() - 200})
    w._scan()  # noqa: SLF001
    assert w.data["sensors"]["binary_sensor.door_open"]["off"] >= _t.time() - 5


async def test_what_was_not_listened_to_is_a_gap(hass: HomeAssistant, hass_storage) -> None:
    """(0.37.2, N15) A heartbeat while it listens; a silence longer than two beats (Home Assistant down, the
    integration not set up) is a stretch nobody was listening, kept as a gap, and a short restart isn't one."""
    import time as _t

    from custom_components.functions_board.tplwatch import BEAT, TemplateWatch, _clean  # noqa: PLC0415

    await _home(hass)
    w = _watch(hass)
    assert w.data["beat"] is not None and w.data["gaps"] == []
    # stopped (unloaded) and started again at once: no gap; then a long silence before starting: one gap
    w.stop()
    w.start()
    assert w.data["gaps"] == []
    w.stop()
    w.data["beat"] = _t.time() - 5 * BEAT
    w.start()
    assert len(w.data["gaps"]) == 1 and w.data["gaps"][0][1] - w.data["gaps"][0][0] > 4 * BEAT
    # the heartbeat goes on by itself
    w.data["beat"] = 1.0
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=BEAT + 1))
    await hass.async_block_till_done()
    assert w.data["beat"] > _t.time() - 60
    # read back as a restart reads it, gaps too (bad ones left out); one after a long downtime
    cleaned = _clean({"since": 5, "beat": 50, "gaps": [[10, 20], [30, 25], "x", [1, "y"]]}, 100.0)
    assert cleaned["beat"] == 50.0 and cleaned["gaps"] == [[10.0, 20.0]]
    await _settle(hass, 31)
    hass_storage["functions_board.tplwatch"]["data"]["beat"] = _t.time() - 10 * BEAT
    from custom_components.functions_board.setaside import SetAside, clean  # noqa: PLC0415

    aside = SetAside(hass)
    await aside.async_load()
    assert aside.items == _aside(hass).items
    again = TemplateWatch(hass, aside)
    await again.async_load()
    again.start()
    assert len(again.data["gaps"]) >= 1 and again.data["gaps"][-1][0] < _t.time() - 9 * BEAT
    again.stop()


async def test_an_edited_template_or_an_automation_on_again_starts_its_clock_again(hass: HomeAssistant, hass_ws_client) -> None:
    """(0.37.2, N32) The board hands the template marks it sees; one that differs from the mark kept starts the item's
    clock again (the first mark starts nothing). (0.38.0rc20) An automation turned off and on again starts no clock
    again: the stretch it was off is kept, and counts as unwatched for it."""
    await _home(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/template_watch_marks", "marks": {"sensor|binary_sensor.door_open": "abc:1", "trigger|automation.when_hot": "def:2", "bad": "x:1", "sensor|binary_sensor.nope": "a:1"}})
    res = (await ws.receive_json())["result"]
    seen = _watch(hass).seen()
    assert res["reset"] == {} and seen["sensors"]["binary_sensor.door_open"]["sig"] == "abc:1" and "reset" not in seen["sensors"]["binary_sensor.door_open"]
    await ws.send_json_auto_id({"type": "functions_board/template_watch_marks", "marks": {"sensor|binary_sensor.door_open": "abc:1", "trigger|automation.when_hot": "zzz:9"}})
    res = (await ws.receive_json())["result"]
    seen = _watch(hass).seen()
    assert list(res["reset"]) == ["trigger|automation.when_hot"] and seen["autos"]["automation.when_hot"]["reset"] is not None
    assert "reset" not in seen["sensors"]["binary_sensor.door_open"]
    # turned off, then on again
    hass.states.async_set("automation.on_the_door", "off")
    await hass.async_block_till_done()
    rec = _watch(hass).seen()["autos"]["automation.on_the_door"]
    assert "reset" not in rec and rec["off_at"] and "offs" not in rec
    hass.states.async_set("automation.on_the_door", "on")
    await hass.async_block_till_done()
    rec = _watch(hass).seen()["autos"]["automation.on_the_door"]
    assert "reset" not in rec and "off_at" not in rec and len(rec["offs"]) == 1 and rec["offs"][0][0] <= rec["offs"][0][1]


async def test_a_dismissal_goes_with_its_entity(hass: HomeAssistant) -> None:
    """(0.37.2, N28) Removed, its dismissal goes (another made under the id later starts fresh); renamed, it moves."""
    from homeassistant.helpers import entity_registry as er

    await _home(hass)
    w = _watch(hass)
    a = _aside(hass)
    assert a.put("sensor|binary_sensor.door_open", "month", "s1") is None
    assert a.put("trigger|automation.when_hot", "week", "s2") is None
    reg = er.async_get(hass)
    reg.async_update_entity("binary_sensor.door_open", new_entity_id="binary_sensor.door_ajar")
    await hass.async_block_till_done()
    assert "sensor|binary_sensor.door_open" not in a.items and w.seen()["dismissed"]["sensor|binary_sensor.door_ajar"]["sig"] == "s1"
    reg.async_remove("automation.when_hot")
    await hass.async_block_till_done()
    assert "trigger|automation.when_hot" not in a.items


async def test_an_automations_own_rhythm(hass: HomeAssistant, freezer) -> None:
    """0.39.0: when each automation ran and how long it took, kept to the last hundred; when it was last changed."""
    from custom_components.functions_board.tplwatch import RUNS, _clean  # noqa: PLC0415

    await _home(hass)
    w, eid = _watch(hass), "automation.on_the_door"
    rec = lambda: w.data["autos"][eid]  # noqa: E731
    assert "runs" not in rec() and len(rec()["cfg"]) == 16 and "edited" not in rec()
    hass.states.async_set("input_boolean.door", "on")
    await hass.async_block_till_done()
    assert len(rec()["runs"]) == 1 and rec()["runs"][0][1] == 0.0
    # one that takes a while, as Home Assistant tells it: its count of runs going up, and back to none
    st = hass.states.get(eid)
    hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
    hass.states.async_set(eid, "on", {**st.attributes, "current": 1})
    await hass.async_block_till_done()
    assert rec()["runs"][-1][1] is None
    freezer.tick(90)
    hass.states.async_set(eid, "on", {**st.attributes, "current": 0})
    await hass.async_block_till_done()
    assert rec()["runs"][-1][1] == 90.0
    # two at once can't be told apart
    for _ in range(2):
        hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
    hass.states.async_set(eid, "on", {**st.attributes, "current": 2})
    hass.states.async_set(eid, "on", {**st.attributes, "current": 0})
    await hass.async_block_till_done()
    assert [r[1] for r in rec()["runs"][-2:]] == [-1, -1]
    for _ in range(RUNS + 5):
        hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
    await hass.async_block_till_done()
    assert len(rec()["runs"]) == RUNS
    # what the templates' part is asked for doesn't carry it
    assert not {"runs", "cfg", "edited"} & set(w.seen()["autos"][eid])
    # its configuration another: noted when it is next looked at
    w.data["autos"][eid]["cfg"] = "0" * 16
    w._scan()
    assert abs(rec()["edited"] - time.time()) < 5 and rec()["cfg"] != "0" * 16
    # read back as stored; what's damaged is left out
    back = _clean({"autos": {eid: {**w.data["autos"][eid], "runs": [[5, 1.5], ["x", 1], [6, "y"], [7]]}, "automation.b": {"first": 5, "cfg": "zz", "edited": "x"}}}, time.time())["autos"]
    assert back[eid]["runs"] == [[5.0, 1.5], [6.0, None]] and back[eid]["cfg"] == rec()["cfg"] and set(back["automation.b"]) == {"first", "fired"}


async def test_each_automations_days(hass: HomeAssistant, freezer) -> None:
    """0.39.0: a row a day for each automation: how often it ran, how long that took, how many runs failed, and how often a
    condition stopped it (from the traces kept, so at least that many). Today is what its function's entities show."""
    from custom_components.functions_board.tplwatch import STOPS_LOOK, _clean  # noqa: PLC0415

    await _home(hass)
    w, eid = _watch(hass), "automation.on_the_door"
    rec, day = (lambda: w.data["autos"][eid]), w._day(time.time())  # noqa: E731
    assert "days" not in rec() and w.today([eid]) == {"ran": 0, "failed": 0, "secs": 0.0, "stopped": 0, "more": False}
    st = hass.states.get(eid)
    # a run that takes a while, and ends in an error as its trace says
    hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
    hass.states.async_set(eid, "on", {**st.attributes, "current": 1})
    await hass.async_block_till_done()
    assert rec()["days"] == {day: [1, 0, 0.0, 0, 0]}
    began = time.time()
    freezer.tick(30)
    w._traces = lambda _e: [{"start": began, "end": time.time(), "exec": "error", "step": "action/0", "error": "x"}]
    hass.states.async_set(eid, "on", {**st.attributes, "current": 0})
    await hass.async_block_till_done()
    assert rec()["days"] == {day: [1, 1, 30.0, 0, 0]}
    # one that went well, with no trace of it (yet): by when it was over
    w._traces = lambda _e: []
    hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
    hass.states.async_set(eid, "on", {**st.attributes, "current": 1})
    await hass.async_block_till_done()
    freezer.tick(2)
    hass.states.async_set(eid, "on", {**st.attributes, "current": 0})
    await hass.async_block_till_done()
    assert rec()["days"] == {day: [2, 1, 32.0, 0, 0]}
    # stops by a condition: nothing tells of them, so they are counted from the traces when those are looked at, each once
    now = time.time()
    w._traces = lambda _e: [{"start": now - 5, "end": now - 5, "exec": "failed_conditions", "step": "condition/0", "error": None}, {"start": now - 9, "end": now - 9, "exec": "failed_conditions", "step": "condition/0", "error": None}, {"start": now - 2, "end": now, "exec": "finished", "step": "action/0", "error": None}]
    w._count_stops(eid, rec())
    w._count_stops(eid, rec())
    assert rec()["days"][day] == [2, 1, 32.0, 2, 0] and rec()["stop_seen"] == now - 5
    # each is kept, oldest first, with the step it stopped at: Home Assistant's five traces are soon gone
    assert rec()["stops"] == [[now - 9, "condition/0"], [now - 5, "condition/0"]]
    assert w.today([eid, "automation.none"]) == {"ran": 2, "failed": 1, "secs": 32.0, "stopped": 2, "more": False}
    # the look each minute counts them too, for every automation
    w._traces = lambda _e: [{"start": now - 1, "end": now - 1, "exec": "failed_conditions", "step": "condition/1/conditions/0", "error": None}]
    w._stops_on()
    assert rec()["days"][day][3] == 3 and rec()["stops"][-1] == [now - 1, "condition/1/conditions/0"]
    assert STOPS_LOOK <= 60
    # (0.39.0b11, U12) more of them than are kept: since when they are all there is kept with them, handed on, and read back; as many
    # as there can be from before that was kept are taken to have had earlier ones
    held = list(rec()["stops"])
    rec()["stops"] = [[now - 9000 + i, "condition/0"] for i in range(299)] + [[now - 2, "condition/1"]]
    rec()["stop_seen"] = now - 2
    w._count_stops(eid, rec())
    assert rec()["stops_cut"] == now - 9000 and w.activity([eid])["stops_cut"] == {eid: now - 9000} and "stops_cut" not in w.activity() and "stops_cut" not in w.seen()["autos"][eid]
    assert _clean({"autos": {eid: rec()}}, time.time())["autos"][eid]["stops_cut"] == now - 9000
    old = _clean({"autos": {eid: {k: v for k, v in rec().items() if k != "stops_cut"}}}, time.time())["autos"][eid]
    assert old["stops_cut"] == old["stops"][0][0]
    rec().pop("stops_cut")
    rec()["stops"], rec()["days"][day][3] = held, 3
    # what the board asks for: every automation's days, or these automations', with the home's own date
    got = w.activity()
    assert got["today"] == day and got["days"][eid] == rec()["days"] and w.activity(["automation.none"])["days"] == {} and w.activity([eid])["days"] == {eid: rec()["days"]}
    # asked for an automation: its stops one by one too (not for the whole home: that is the days' job), and not in what is seen
    assert "stops" not in got and w.activity([eid])["stops"] == {eid: rec()["stops"]} and w.activity(["automation.none"])["stops"] == {}
    assert "stops" not in w.seen()["autos"][eid]
    # another day is another row, and today starts from nothing
    freezer.tick(86400)
    assert w.today([eid])["ran"] == 0
    hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
    await hass.async_block_till_done()
    assert len(rec()["days"]) == 2 and w.today([eid])["ran"] == 1
    # read back as stored; what's damaged is left out
    back = _clean({"autos": {eid: {**rec(), "days": {**rec()["days"], "bad": [1, 0, 0, 0, 0]}, "stop_seen": "x", "stops": [*rec()["stops"], ["x", 1]]}}}, time.time())["autos"][eid]
    assert back["days"] == rec()["days"] and "stop_seen" not in back and back["stops"] == rec()["stops"]


async def test_two_runs_close_together_keep_their_own_ends(hass: HomeAssistant, freezer) -> None:
    """0.39.0b11 (U10): a trace is of one run. Two runs a moment apart, one of them failed, are one failure: whichever trace comes
    first, however often they are looked at, after a restart (nothing names the runs then), and on the day each began. Before,
    both were given how the first trace within two seconds ended."""
    from homeassistant.core import Context  # noqa: PLC0415

    await _home(hass)
    w, eid = _watch(hass), "automation.on_the_door"
    st = hass.states.get(eid)

    async def two(apart: float, *, late: bool, named: bool, turned: bool) -> tuple[list, dict]:
        rec = w.data["autos"][eid]
        for k in ("runs", "days", "stops"):
            rec.pop(k, None)
        w._names.clear()
        w._early = None
        kept: list[dict] = []
        w._traces = lambda _e: list(kept)
        ended = []
        for how in ("finished", "error"):
            ctx = Context()
            hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"}, context=ctx)
            hass.states.async_set(eid, "on", {**st.attributes, "mode": "single", "current": 1})
            await hass.async_block_till_done()
            ended.append({"start": time.time() - 0.004, "end": time.time() + 0.246, "exec": how, "step": "action/0", "error": None, "name": ctx.id if named else None})
            if not late:
                kept[:] = sorted(ended, key=lambda t: t["start"] if turned else -t["start"])
            freezer.tick(0.25)
            hass.states.async_set(eid, "on", {**st.attributes, "mode": "single", "current": 0})
            await hass.async_block_till_done()
            freezer.tick(apart - 0.25)
        if not named:
            w._names.clear()
        kept[:] = sorted(ended, key=lambda t: t["start"] if turned else -t["start"])
        for _look in (1, 2):
            w._early = None
            got = w.early()
        assert [r[2] for r in got["runs"][eid]] == [r[2] for r in rec["runs"]]
        return [r[2] for r in rec["runs"]], w.today([eid])

    for apart in (0.4, 1.5, 1.95, 2.6):
        for late in (False, True):
            for named in (True, False):
                for turned in (False, True):
                    hows, today = await two(apart, late=late, named=named, turned=turned)
                    assert hows == ["finished", "error"], (apart, late, named, turned)
                    assert (today["ran"], today["failed"], today["secs"]) == (2, 1, 0.4 if not late else today["secs"]), (apart, late, named, turned, today)
    # over midnight: each on the day it began
    freezer.move_to("2026-06-02 06:59:59+00:00")  # (23:59:59 the day before in the test home's Los Angeles)
    hows, today = await two(1.5, late=True, named=True, turned=False)
    days = w.data["autos"][eid]["days"]
    assert hows == ["finished", "error"] and [d[:2] for d in days.values()] == [[1, 0], [1, 1]] and list(days) == ["2026-06-01", "2026-06-02"]
    # a trace nobody heard a run of (from before anybody listened) is a run of its own, and one still going has no end yet
    freezer.tick(10)
    now = time.time()
    w._traces = lambda _e: [{"start": now, "end": None, "exec": None, "step": "action/0", "error": None}, {"start": now - 900, "end": now - 890, "exec": "finished", "step": "action/0", "error": None}]
    w._early = None
    assert w.early()["runs"][eid][0] == [now - 900, 10.0, "finished"] and w.early()["runs"][eid][-1] == [now, None]


async def test_the_days_before_are_the_calendars(hass: HomeAssistant, freezer) -> None:
    """0.39.0b11 (U11): the days an automation is held up to are the home's dates, each once, over both changes of the clocks: 24 hours
    before half past midnight on the day after the clocks went forward is the day before yesterday."""
    from custom_components.functions_board import early  # noqa: PLC0415

    await hass.config.async_set_time_zone("America/New_York")
    await _home(hass)
    w, eid = _watch(hass), "automation.on_the_door"
    given: list[dict] = []
    was = early.early_of
    try:
        early.early_of = lambda x, now: given.append(x) or was(x, now)
        for when, dates, first in (("2026-03-09 04:30:00+00:00", ["2026-03-09", "2026-03-08", "2026-03-07"], 23), ("2026-11-02 05:30:00+00:00", ["2026-11-02", "2026-11-01", "2026-10-31"], 25)):
            freezer.move_to(when)
            given.clear()
            w._early = None
            w.early()
            days = next(x for x in given if x["id"] == eid)["daykeys"]
            assert [d[0] for d in days[:3]] == dates and len({d[0] for d in days}) == len(days) == 17
            assert (days[1][2] - days[1][1]) / 3600 == first and days[0][2] == time.time() and all(a[1] == b[2] for a, b in zip(days, days[1:], strict=False))
    finally:
        early.early_of = was


async def test_one_its_mode_does_not_let_start_is_no_run(hass: HomeAssistant) -> None:
    """0.39.0b11: Home Assistant says "triggered" of an automation in single mode that is running already, and starts nothing:
    counted as a run it made a light with a wait in it run "forty times today"."""
    await _home(hass)
    w, eid = _watch(hass), "automation.on_the_door"
    st = hass.states.get(eid)
    for mode, going, counts in (({"mode": "single"}, 0, True), ({"mode": "single"}, 1, False), ({"mode": "restart"}, 1, True), ({"mode": "queued", "max": 10}, 3, True), ({"mode": "parallel", "max": 2}, 2, False)):
        w.data["autos"][eid].pop("runs", None)
        w.data["autos"][eid].pop("days", None)
        hass.states.async_set(eid, "on", {**{k: v for k, v in st.attributes.items() if k != "max"}, **mode, "current": going})
        await hass.async_block_till_done()
        w.data["autos"][eid].pop("runs", None)
        hass.bus.async_fire("automation_triggered", {"entity_id": eid, "name": "x", "source": "x"})
        await hass.async_block_till_done()
        assert (len(w.data["autos"][eid].get("runs", [])), w.today([eid])["ran"]) == ((1, 1) if counts else (0, 0)), (mode, going)


def test_two_tellings_are_paired_one_to_one() -> None:
    """0.39.0b11 (pairs.py; the page's twin is held to the same cases in tests/pairs.test.js)."""
    import json  # noqa: PLC0415
    from pathlib import Path  # noqa: PLC0415

    from custom_components.functions_board.pairs import pair_up  # noqa: PLC0415

    cases = json.loads((Path(__file__).parents[1] / "shared" / "pairs.json").read_text(encoding="utf-8"))
    assert len(cases) >= 8
    for c in cases:
        assert {str(k): v for k, v in pair_up([tuple(x) for x in c["these"]], [tuple(x) for x in c["those"]], c["near"]).items()} == c["pairs"], c["what"]


async def test_what_is_not_as_usual_is_judged_here(hass: HomeAssistant) -> None:
    """0.39.0: the integration says what is not as usual (early.py), whether or not a board is open; a word that it is intended
    takes it off what a function's entity counts, until it runs and stops again."""
    await _home(hass)
    w, eid, now, day = _watch(hass), "automation.on_the_door", time.time(), 86400.0
    assert w.early()["found"] == [] and w.unusual([eid]) == []
    # it ran each day for eight days, and not for four
    w.data["autos"][eid]["runs"] = [[now - 4 * day - (7 - i) * day, 2.0, "finished"] for i in range(8)]
    w._early = None
    got = w.early()
    assert [(f["kind"], f["id"]) for f in got["found"]] == [("stopped", eid)] and got["found"][0]["sig"] == str(round(now - 4 * day))
    assert got["runs"][eid][-1] == [now - 4 * day, 2.0, "finished"] and w.unusual([eid])[0]["kind"] == "stopped" and w.unusual(["automation.other"]) == []
    # kept a minute: asked again at once, it is the same answer
    assert w.early() is got
    # said to be intended: not counted, though still found
    assert w.aside.put(f"stopped|{eid}", "meant", got["found"][0]["sig"]) is None
    assert w.unusual([eid]) == [] and len(w.early()["found"]) == 1
    # another quiet is another question
    w.data["autos"][eid]["runs"] = [[t - day / 2, s, h] for t, s, h in w.data["autos"][eid]["runs"]]
    w._early = None
    assert w.unusual([eid])[0]["sig"] != got["found"][0]["sig"]
    # a stretch nobody listened in says nothing
    w.data["gaps"] = [[now - 3 * day, now - 2 * day]]
    w._early = None
    assert w.early()["found"] == []
