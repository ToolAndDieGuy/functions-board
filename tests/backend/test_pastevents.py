"""The events the recorder kept (0.39.0, pastevents.py), on Home Assistant's own recorder: what was fired, what fired it, and
what the recorder's settings leave out."""

from __future__ import annotations

import asyncio
import time

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.components.recorder.common import async_wait_recording_done

DOMAIN = "functions_board"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(request: pytest.FixtureRequest) -> None:
    """The recorder is made before Home Assistant is (its own rule), so before what the others here need."""
    if "recorder_mock" in request.fixturenames:
        request.getfixturevalue("recorder_mock")
    request.getfixturevalue("enable_custom_integrations")


async def _home(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "automation", {"automation": [
        {"id": "pe_press", "alias": "On the press", "triggers": [{"trigger": "event", "event_type": "remote_pressed", "event_data": {"button": "a"}}],
         "actions": [{"event": "lamp_told", "event_data": {"to": "on"}}]},
        {"id": "pe_other", "alias": "Another", "triggers": [{"trigger": "event", "event_type": "never"}], "actions": []},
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
    assert [(s["id"], s["source"]) for s in res["starts"]] == [("automation.on_the_press", "")] and abs(res["starts"][0]["t"] - time.time()) < 60
    # an event the automation fired itself is known as its own when heard too
    board.heard.since["event|never"] = time.time() - 120
    board.heard._evsubs["lamp_told"] = hass.bus.async_listen("lamp_told", board.heard._on_event)
    hass.bus.async_fire("remote_pressed", {"button": "a"})
    await hass.async_block_till_done()
    assert [(x["type"], x.get("by")) for x in board.heard.items if x["k"] == "event"][-2:] == [("remote_pressed", None), ("lamp_told", "automation.on_the_press")]
    # what is asked of an automation's messages never has an event in it
    assert board.heard.between(time.time() - 600, time.time() + 5, ["automation.on_the_press"])["items"] == []
