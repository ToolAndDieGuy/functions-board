"""The events the recorder kept (0.39.0, pastevents.py), on Home Assistant's own recorder: what was fired, what fired it, and
what the recorder's settings leave out."""

from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import pytest
from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers.recorder import get_instance
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from homeassistant.util.ulid import ulid_at_time
from custom_components.functions_board.pastevents import async_led
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.components.recorder.common import async_wait_recording_done

DOMAIN = "functions_board"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(request: pytest.FixtureRequest) -> None:
    """The recorder is made before Home Assistant is (its own rule), so before what the others here need."""
    if "recorder_mock" in request.fixturenames:
        request.getfixturevalue("recorder_mock")
    request.getfixturevalue("enable_custom_integrations")


CALL = {"action": "automation.trigger", "target": {"entity_id": "automation.another"}}


async def _home(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "automation", {"automation": [
        {"id": "pe_press", "alias": "On the press", "triggers": [{"trigger": "event", "event_type": "remote_pressed", "event_data": {"button": "a"}}],
         "actions": [{"event": "lamp_told", "event_data": {"to": "on"}}]},
        {"id": "pe_caller", "alias": "Caller", "triggers": [{"trigger": "event", "event_type": "invoke"}],
         "actions": [{"action": "automation.trigger", "target": {"entity_id": "automation.another"}}]},
        {"id": "pe_other", "alias": "Another", "triggers": [{"trigger": "event", "event_type": "never"}], "actions": []},
        # (calls made through a script, and by a run that began long before: test_a_call_is_told_by_all_it_came_through)
        {"id": "pe_through", "alias": "Through", "triggers": [{"trigger": "event", "event_type": "through"}], "actions": [{"action": "script.calls"}]},
        {"id": "pe_slow", "alias": "Slow", "triggers": [{"trigger": "event", "event_type": "slow"}],
         "actions": [{"wait_for_trigger": [{"trigger": "event", "event_type": "go_on"}]}, CALL]},
    ]})
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def _ask(ws, **more) -> dict:
    await ws.send_json_auto_id({"type": "functions_board/past_events", "start": time.time() - 60, "end": time.time() + 5, **more})
    return await ws.receive_json()


async def test_what_was_fired_and_by_whom(recorder_mock, hass: HomeAssistant, hass_ws_client) -> None:
    await _home(hass)
    for data in ({"button": "a", "n": [1, {"x": None}]}, {"button": "b"}, {}):
        hass.bus.async_fire("remote_pressed", data)
        await hass.async_block_till_done()
    hass.bus.async_fire("not_asked_for", {"secret": 1})
    hass.bus.async_fire("remote_pressed", {"long": "x" * 25000})
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    res = (await _ask(ws, event_types=["remote_pressed", "lamp_told"], automations=["automation.on_the_press", "automation.another"]))["result"]
    got = [(e["type"], e["data"], e.get("by")) for e in res["events"] if not e.get("big")]
    assert got == [
        ("remote_pressed", {"button": "a", "n": [1, {"x": None}]}, None),
        ("lamp_told", {"to": "on"}, "automation.on_the_press"),
        ("remote_pressed", {"button": "b"}, None),
        ("remote_pressed", {}, None),
    ]
    # one too big to hand over is there, and says so
    assert [e["data"] for e in res["events"] if e.get("big")] == [{}]
    # when an automation started, in Home Assistant's words, and nothing of one that never did
    assert [(s["id"], s["source"]) for s in res["starts"]] == [("automation.on_the_press", "event 'remote_pressed'")]
    assert abs(res["starts"][0]["t"] - time.time()) < 60 and res["until"] is None and res["left_out"] == []


async def test_a_limit_is_said_and_a_period_is_kept_to(recorder_mock, hass: HomeAssistant, hass_ws_client) -> None:
    await _home(hass)
    for i in range(4):
        hass.bus.async_fire("remote_pressed", {"n": i})
        await asyncio.sleep(0.01)
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    res = (await _ask(ws, event_types=["remote_pressed"], limit=3))["result"]
    # (0.39.0b11) up to just before the first that is missing: nothing before that is
    assert [e["data"]["n"] for e in res["events"]] == [0, 1, 2] and res["events"][-1]["t"] <= res["until"] < time.time()
    assert (await _ask(ws, event_types=["remote_pressed"], limit=4))["result"]["until"] is None
    res = (await _ask(ws, event_types=["remote_pressed"], start=time.time() - 600, end=time.time() - 300))["result"]
    assert res["events"] == [] and res["until"] is None


async def test_where_what_is_told_stops_is_said_once_it_is_all_together(recorder_mock, hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """0.39.0b11 (U07): the recorder's events and those the integration heard are cut together, so where that is, is said after:
    the last of them went missing under an answer that said it was whole. And of several at one moment, none or all."""
    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415
    from custom_components.functions_board.pastevents import up_to  # noqa: PLC0415

    await _home(hass)
    for i in range(3):
        hass.bus.async_fire("remote_pressed", {"n": i})
        await asyncio.sleep(0.01)
    await async_wait_recording_done(hass)
    later = time.time() + 1
    heard = [{"t": later + i, "type": "own_event", "data": {"n": 10 + i}} for i in range(3)]
    monkeypatch.setattr(hass.data[DATA_KEY].heard, "events", lambda types, start, end: (heard if "own_event" in types else [], {"own_event"}))
    ws = await hass_ws_client(hass)
    ask = {"event_types": ["remote_pressed", "own_event"], "end": later + 60}
    whole = (await _ask(ws, **ask, limit=6))["result"]
    assert [e["data"]["n"] for e in whole["events"]] == [0, 1, 2, 10, 11, 12] and whole["until"] is None
    short = (await _ask(ws, **ask, limit=4))["result"]
    assert [e["data"]["n"] for e in short["events"]] == [0, 1, 2, 10] and later < short["until"] < later + 1

    def at(*times: float) -> list[tuple[float]]:
        return [(t,) for t in times]

    assert up_to(at(1, 2, 3), 3, lambda r: r[0]) == (at(1, 2, 3), None)
    kept, until = up_to(at(1, 2, 2, 2, 3), 3, lambda r: r[0])
    assert kept == at(1) and 1 < until < 2
    kept, until = up_to(at(5, 5, 5), 2, lambda r: r[0])
    assert kept == [] and until < 5


@pytest.mark.parametrize("recorder_config", [{"exclude": {"event_types": ["remote_pressed"]}}])
async def test_what_the_recorder_leaves_out_is_said(recorder_mock, hass: HomeAssistant, hass_ws_client) -> None:
    await _home(hass)
    hass.bus.async_fire("remote_pressed", {"button": "a"})
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    res = (await _ask(ws, event_types=["remote_pressed", "tag_scanned"]))["result"]
    assert res["events"] == [] and res["left_out"] == ["remote_pressed"]


async def test_without_a_recorder(hass: HomeAssistant, hass_ws_client) -> None:
    await _home(hass)
    res = await _ask(await hass_ws_client(hass), event_types=["remote_pressed"])
    assert not res["success"] and res["error"]["code"] == "no_recorder"


async def test_what_was_heard_needs_no_recorder_and_tables_that_cant_be_read_are_said(recorder_mock, hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    """0.39.0: an event an automation names is kept by the integration itself (heard.py); the recorder's own tables, which may be
    another shape in another Home Assistant, are asked only for the rest. When they can't be read, what only they could tell is
    said as left out, and when automations started comes from the integration's record of runs."""
    from custom_components.functions_board import pastevents  # noqa: PLC0415

    await _home(hass)
    board = hass.data[DOMAIN]
    board.tplwatch._scan()
    assert {"event|remote_pressed", "event|never"} <= set(board.heard.since) and "event|lamp_told" not in board.heard.since
    # (listening for longer than the period asked about)
    board.heard.since["event|remote_pressed"] = time.time() - 120
    asked: list[tuple[str, ...]] = []
    real = pastevents._read
    monkeypatch.setattr(pastevents, "_read", lambda hass_, types, *a: asked.append(types) or real(hass_, types, *a))
    for data in ({"button": "a"}, {"long": "x" * 25000}):
        hass.bus.async_fire("remote_pressed", data)
        await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    want = {"event_types": ["remote_pressed", "lamp_told"], "automations": ["automation.on_the_press"]}
    res = (await _ask(ws, **want))["result"]
    # the recorder wasn't asked for what was heard; both tellings are one list, in order, each as the recorder would hand it
    assert asked == [("lamp_told",)]
    assert [(e["type"], e.get("data"), e.get("by"), e.get("big")) for e in res["events"]] == [
        ("remote_pressed", {"button": "a"}, None, None), ("lamp_told", {"to": "on"}, "automation.on_the_press", None), ("remote_pressed", {}, None, True)]
    assert res["left_out"] == [] and "unread" not in res

    def broken(*_a):
        raise RuntimeError("no such column")

    monkeypatch.setattr(pastevents, "_read", broken)
    res = (await _ask(ws, **want))["result"]
    assert [e["type"] for e in res["events"]] == ["remote_pressed", "remote_pressed"] and res["left_out"] == ["lamp_told"] and "unread" not in res
    assert res["starts"][0]["unattributed"] is True
    assert [(s["id"], s["source"]) for s in res["starts"]] == [("automation.on_the_press", "")] and abs(res["starts"][0]["t"] - time.time()) < 60
    # an event the automation fired itself is known as its own when heard too
    board.heard.since["event|never"] = time.time() - 120
    board.heard._evsubs["lamp_told"] = hass.bus.async_listen("lamp_told", board.heard._on_event)
    hass.bus.async_fire("remote_pressed", {"button": "a"})
    await hass.async_block_till_done()
    assert [(x["type"], x.get("by")) for x in board.heard.items if x["k"] == "event"][-2:] == [("remote_pressed", None), ("lamp_told", "automation.on_the_press")]
    # what is asked of an automation's messages never has an event in it
    assert board.heard.between(time.time() - 600, time.time() + 5, ["automation.on_the_press"])["items"] == []


async def test_whose_each_recorded_change_was(recorder_mock, hass: HomeAssistant, hass_ws_client, hass_admin_user) -> None:
    """0.39.0b16: Home Assistant keeps the context each state was made in, so whose doing it was is read and not worked out: an automation's
    run (what the device says just after it was told as well), a person's, or nobody it knows of. And its times are the history's own."""
    from homeassistant.core import Context  # noqa: PLC0415

    boolean, start = "input_boolean.lamp", time.time()
    assert await async_setup_component(hass, "history", {})
    assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"lamp": {}, "door": {}}})
    assert await async_setup_component(hass, "script", {"script": {"lamp_off": {"sequence": [{"action": "input_boolean.turn_off", "target": {"entity_id": boolean}}]}}})
    assert await async_setup_component(hass, "automation", {"automation": [
        {"id": "wh", "alias": "Lamp on", "triggers": [{"trigger": "state", "entity_id": "input_boolean.door", "to": "on"}], "actions": [{"action": "input_boolean.turn_on", "target": {"entity_id": boolean}}]},
        {"id": "wh2", "alias": "Lamp off later", "triggers": [{"trigger": "event", "event_type": "bedtime"}], "actions": [{"action": "script.lamp_off"}]},
    ]})
    await _home(hass)

    async def call(what: str, entity: str) -> None:
        await hass.services.async_call("input_boolean", what, {"entity_id": entity}, blocking=True, context=Context(user_id=hass_admin_user.id))
        await hass.async_block_till_done()

    await call("turn_on", "input_boolean.door")  # a person's, and the lamp is the automation's
    await call("turn_off", boolean)  # a person's own
    await call("turn_on", boolean)
    hass.bus.async_fire("bedtime")  # an automation's, through a script
    await hass.async_block_till_done()
    hass.states.async_set(boolean, "on")  # by itself: nobody's that is known
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    whose = (await _ask(ws, entities=[boolean, "input_boolean.door", "input_boolean.gone"], start=start - 5))["result"]["whose"]
    # (what it began as, and what became so by itself, are there with nobody. And how it came about: 1 is a person's, 2 comes of something else)
    assert [(x[1], x[3]) for x in whose[boolean]] == [(None, 0), ("automation.lamp_on", 2), ("user", 1), ("user", 1), ("automation.lamp_off_later", 2), (None, 0)]
    assert [x[1] for x in whose["input_boolean.door"]] == [None, "user"] and set(whose) == {boolean, "input_boolean.door"}
    # when its run began, and no more of a person than that it was one
    assert abs(whose[boolean][1][2] - whose[boolean][1][0]) < 5 and whose[boolean][2][2] is None
    assert hass_admin_user.id not in str(whose)
    await ws.send_json_auto_id({"type": "history/history_during_period", "start_time": datetime.fromtimestamp(start - 5, UTC).isoformat(), "entity_ids": [boolean], "significant_changes_only": False, "minimal_response": False})
    times = {row["lu"] for row in (await ws.receive_json())["result"][boolean]}
    assert {x[0] for x in whose[boolean]} <= times and len(times) == 6
    assert (await _ask(ws, entities=[]))["result"]["whose"] == {}


async def test_whose_it_was_is_not_known_where_the_tables_cant_be_read(recorder_mock, hass: HomeAssistant, hass_ws_client, monkeypatch) -> None:
    from custom_components.functions_board import pastevents  # noqa: PLC0415

    await _home(hass)

    def broken(*_a):
        raise RuntimeError("no such column")

    monkeypatch.setattr(pastevents, "_whose", broken)
    res = await _ask(await hass_ws_client(hass), entities=["input_boolean.lamp"], event_types=["remote_pressed"])
    assert res["success"] and res["result"]["whose"] == {} and res["result"]["left_out"] == []


async def test_what_a_call_handed_over(recorder_mock, hass: HomeAssistant, hass_ws_client) -> None:
    """0.39.0b16: a start by a call is told with what the call handed over, from the call itself: its variables, and whether the conditions were to be asked.
    Where that can't be told (the call is too big for the recorder, or names an area and another says otherwise) it isn't said."""
    from homeassistant.core import Context  # noqa: PLC0415
    from homeassistant.helpers import entity_registry as er, label_registry as lr  # noqa: PLC0415

    await _home(hass)
    eid, other = "automation.another", "automation.on_the_press"
    er.async_get(hass).async_update_entity(eid, labels={lr.async_get(hass).async_create("Night").label_id})

    async def trigger(data: dict, ctx: Context | None = None) -> None:
        await hass.services.async_call("automation", "trigger", data, blocking=True, context=ctx or Context())
        await hass.async_block_till_done()

    await trigger({"entity_id": eid, "variables": {"room": "hall"}})
    await trigger({"entity_id": [other, eid], "skip_condition": False})
    await trigger({"entity_id": eid, "variables": {"long": "x" * 40000}})
    await trigger({"label_id": "night", "variables": {"room": "attic"}})
    # (in one context, as of one run: each start is the last call's that was made by then; and by a label, whichever it was)
    one = Context()
    await trigger({"entity_id": eid, "variables": {"n": 1}}, one)
    await trigger({"entity_id": other}, one)
    await trigger({"entity_id": eid, "variables": {"n": 2}}, one)
    two = Context()
    await trigger({"label_id": "night", "variables": {"n": 3}}, two)
    await trigger({"entity_id": eid, "variables": {"n": 4}}, two)
    hass.bus.async_fire("invoke")
    await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    starts = (await _ask(await hass_ws_client(hass), event_types=[], automations=[eid]))["result"]["starts"]
    assert [r.get("call") for r in starts] == [
        {"vars": {"room": "hall"}, "conds": False}, {"vars": {}, "conds": True}, None, {"vars": {"room": "attic"}, "conds": False},
        {"vars": {"n": 1}, "conds": False}, {"vars": {"n": 2}, "conds": False}, {"vars": {"n": 3}, "conds": False}, None, {"vars": {}, "conds": False},
    ]
    assert "call" not in starts[2]


async def test_what_led_up_to_a_moment(recorder_mock, hass: HomeAssistant, freezer) -> None:
    """0.39.0b16 (an outside review): of a moment that has been, what the states of then don't say: since when each had been so and when it last said it, whose
    doing it was, what it was before, which attributes nobody wrote down, and when an automation or a script was started. What the recorder can't tell is told as that."""
    began = datetime.now(UTC).replace(microsecond=0) - timedelta(hours=2)
    freezer.move_to(began)
    await _home(hass)
    someone, start = Context(user_id="a" * 32), began.timestamp()

    async def said(at: float, eid: str, state: str, attrs: dict | None = None, by: Context | None = None) -> None:
        freezer.move_to(began + timedelta(seconds=at))
        hass.states.async_set(eid, state, attrs or {}, context=by)
        await hass.async_block_till_done()
        await async_wait_recording_done(hass)

    await said(0, "sensor.a", "1", {"x": "y" * 20000})  # (more than the recorder keeps of a state's attributes)
    await said(600, "sensor.a", "1", {"x": 1}, someone)
    await said(700, "sensor.a", "1", {"x": 1})  # (the same again)
    await said(900, "sensor.b", "5")
    await said(1000, "sensor.b", "6", {}, Context(parent_id="01KDQ4TNN0000000000000000A"))
    await said(1100, "sensor.b", "7")
    freezer.move_to(began + timedelta(seconds=1150))
    await hass.services.async_call("automation", "trigger", {"entity_id": "automation.another"}, blocking=True)
    await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    await said(1800, "sensor.a", "2")
    await said(1900, "sensor.late", "1")
    freezer.move_to(began + timedelta(hours=2))

    # as a day of the past begins: whichever each was by then
    ids = ["sensor.a", "sensor.b", "sensor.late", "sensor.gone", "automation.another"]
    led = await async_led(hass, dict.fromkeys(ids), ["automation.another"], start + 1200, 1200)
    assert set(led) == {"sensor.a", "sensor.b", "automation.another"}
    a, b, auto = led["sensor.a"], led["sensor.b"], led["automation.another"]
    assert (a["state"], a["last_changed"], a["last_updated"], a["last_reported"], a["whose"]) == ("1", start, start + 600, start + 700, 1)
    assert a["was"] == [[1200000, "1", False, 1200000, 0, 1200000]] and a["unkept"] == led["sensor.b"]["unkept"]
    assert [(r[0], r[1] and r[1][:3], r[4]) for r in b["was"]] == [(200000, "6", 2), (300000, "5", 0)]
    # (nothing came after it, so nobody wrote down when it last said that)
    assert b["last_changed"] == start + 1100 and "last_reported" not in b
    assert [len(r) for r in b["was"]] == [6, 6] and auto["ran"] == [[50000, None]]
    # of one Home Assistant still has just so: only what it was before, and only where that one is written down
    led = await async_led(hass, {"sensor.a": start + 1800, "sensor.b": start + 1050}, (), start + 1810, 60)
    assert set(led) == {"sensor.a"} and "state" not in led["sensor.a"] and [r[:3] for r in led["sensor.a"]["was"]] == [[1210000, "1", {"x": 1}]]
    # nothing before it is asked for: nothing before it is told
    assert "was" not in (await async_led(hass, {"sensor.a": None}, (), start + 1200, 0))["sensor.a"]
    # what the recorder has been told and hasn't written down yet is waited for
    told = hass.loop.create_future()
    with patch.object(type(get_instance(hass)), "async_get_commit_future", lambda self: told):
        # (0.39.3: not of a moment long ago, which is all there: a day compared asks this dozens of times, and each waited for the recorder's next turn)
        past = hass.async_create_task(async_led(hass, {"sensor.b": None}, (), start + 1200, 0))
        for _ in range(100):  # (and so no limit on it would ever be up)
            if past.done():
                break
            await hass.loop.run_in_executor(None, time.sleep, 0.05)
        was = past.done()
        if not was:
            told.set_result(None)
        assert was and "sensor.b" in await past
        asks = hass.async_create_task(async_led(hass, {"sensor.b": None}, (), start + 7190, 0))
        await hass.loop.run_in_executor(None, time.sleep, 0.3)  # (the loop's own clock stands still here)
        assert not asks.done()
        told.set_result(None)
        assert "sensor.b" in await asks
    # one that is gone: nobody can say which of its attributes weren't written down
    hass.states.async_remove("sensor.a")
    await hass.async_block_till_done()
    assert "unkept" not in (await async_led(hass, {"sensor.a": None}, (), start + 1200, 1200))["sensor.a"]


async def test_distinct_calls_and_parent(recorder_mock, hass: HomeAssistant, hass_ws_client) -> None:
    """Only the nested call has a recorded parent, even when all three arrive together."""
    await _home(hass)
    eid = "automation.another"
    for _ in range(2):
        await hass.services.async_call("automation", "trigger", {"entity_id": eid}, blocking=True)
    hass.bus.async_fire("invoke")
    await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    res = (await _ask(await hass_ws_client(hass), event_types=[], automations=[eid]))["result"]
    assert [(r["source"], r.get("caller")) for r in res["starts"]] == [("", None), ("", None), ("", "automation.caller")]


async def test_a_call_is_told_by_all_it_came_through(recorder_mock, hass: HomeAssistant, hass_ws_client, freezer) -> None:
    """(0.39.0b16) A start made by a call: a script somebody started is its caller; an automation's run that went through a script
    names both, in turn; and a run that began hours before the period is found by its own context, and said to be from before."""
    eid = "automation.another"
    assert await async_setup_component(hass, "script", {"script": {"calls": {"sequence": [CALL]}}})
    await _home(hass)
    now = dt_util.utcnow()
    freezer.move_to(now - timedelta(hours=3))
    hass.bus.async_fire("slow")
    # (its run waits from here on, so there is nothing to wait out: only to let it begin, and listen)
    for _ in range(50):
        await asyncio.sleep(0)
    assert hass.states.get("automation.slow").attributes["current"] == 1
    freezer.move_to(now)
    hass.bus.async_fire("go_on")
    await hass.async_block_till_done()
    await hass.services.async_call("script", "calls", blocking=True)
    hass.bus.async_fire("through")
    await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/past_events", "start": now.timestamp() - 60, "end": now.timestamp() + 5, "event_types": [], "automations": [eid]})
    res = (await ws.receive_json())["result"]
    assert [(r.get("caller"), r.get("via"), r.get("before", False)) for r in res["starts"]] == [
        ("automation.slow", ["automation.slow"], True),
        ("script.calls", ["script.calls"], False),
        ("automation.through", ["automation.through", "script.calls"], False),
    ]


@pytest.mark.parametrize("scripted", [False, True], ids=["direct", "scripted"])
@pytest.mark.parametrize("ago", [0.5, 30, 180], ids=["inside", "in the hour before", "hours before"])
async def test_a_call_is_told_by_its_whole_run_however_long_ago_it_began(recorder_mock, hass: HomeAssistant, hass_ws_client, freezer, scripted: bool, ago: float) -> None:
    """(0.39.0b16, an outside audit, 2) An automation's run that waited, and then made the call itself or through a script: it is the caller
    however long ago it began. The script's own start, a moment before the call, hid it: what had begun lately was all that was looked at.
    A script that begins in the same run after the call has no part in it; a script somebody started is its own caller still."""
    eid, last = "automation.another", {"action": "script.after"}
    assert await async_setup_component(hass, "script", {"script": {"calls": {"sequence": [CALL]}, "after": {"sequence": []}}})
    await _home(hass)
    assert await async_setup_component(hass, "input_boolean", {"input_boolean": {"lamp": {}}})
    waits = {"wait_for_trigger": [{"trigger": "event", "event_type": "go_on"}]}
    cfg = {"id": "pe_long", "alias": "Long", "triggers": [{"trigger": "event", "event_type": "long"}],
           "actions": [waits, {"action": "script.calls"} if scripted else CALL, last, {"event": "told"}, {"action": "input_boolean.turn_on", "target": {"entity_id": "input_boolean.lamp"}}]}
    with patch("homeassistant.config.async_hass_config_yaml", return_value={"automation": [cfg, {"id": "pe_other", "alias": "Another", "triggers": [{"trigger": "event", "event_type": "never"}], "actions": []}]}):
        await hass.services.async_call("automation", "reload", blocking=True)
    now = dt_util.utcnow()
    freezer.move_to(now - timedelta(minutes=ago))
    hass.bus.async_fire("long")
    for _ in range(50):
        await asyncio.sleep(0)
    assert hass.states.get("automation.long").attributes["current"] == 1
    freezer.move_to(now)
    hass.bus.async_fire("go_on")
    await hass.async_block_till_done()
    await hass.services.async_call("script", "calls", blocking=True)
    await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/past_events", "start": now.timestamp() - 60, "end": now.timestamp() + 5, "event_types": ["told"], "automations": [eid], "entities": ["input_boolean.lamp"]})
    res = (await ws.receive_json())["result"]
    long = ["automation.long", "script.calls"] if scripted else ["automation.long"]
    assert [(r.get("caller"), r.get("via"), r.get("before", False), r.get("lost", False)) for r in res["starts"]] == [
        ("automation.long", long, ago > 1, False),
        ("script.calls", ["script.calls"], False, False),
    ]
    # (what the same run fired and changed is told by the same answer)
    assert [(e.get("by"), e.get("lost", False)) for e in res["events"]] == [("automation.long", False)]
    assert [w[1] for w in res["whose"]["input_boolean.lamp"] if w[1]] == ["automation.long"]


async def test_whose_call_it_was_isnt_known_once_the_recorder_cleaned_it_away(recorder_mock, hass: HomeAssistant, hass_ws_client) -> None:
    """(0.39.0b16) The run that made the call began before all the recorder still has: the script in it isn't said to have begun it."""
    eid = "automation.another"
    assert await async_setup_component(hass, "script", {"script": {"calls": {"sequence": [CALL, {"event": "told"}]}}})
    await _home(hass)
    now = dt_util.utcnow()
    old = Context(id=ulid_at_time((now - timedelta(days=12)).timestamp()))
    await hass.services.async_call("script", "calls", blocking=True, context=old)
    await hass.services.async_call("script", "calls", blocking=True)
    await hass.async_block_till_done()
    await async_wait_recording_done(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/past_events", "start": now.timestamp() - 60, "end": now.timestamp() + 5, "event_types": ["told"], "automations": [eid]})
    res = (await ws.receive_json())["result"]
    assert [r.get("lost", False) for r in res["starts"]] == [True, False]
    assert [e.get("lost", False) for e in res["events"]] == [True, False]
