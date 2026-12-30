"""What started automations and Home Assistant keeps nothing of (0.39.0, heard.py), on Home Assistant's own core: messages on MQTT,
webhooks and sentences, heard without changing how Home Assistant answers them."""

from __future__ import annotations

from datetime import UTC, datetime
import time
from types import SimpleNamespace

import pytest
from homeassistant.components.trace.const import DATA_TRACE
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry, async_fire_mqtt_message

from custom_components.functions_board import heard as heard_mod
from custom_components.functions_board.traces import kept_of, runs_of

DOMAIN = "functions_board"
AUTOS = [
    {"id": "h_btn", "alias": "Button", "triggers": [{"trigger": "mqtt", "topic": "z/+/action", "payload": "single"}], "actions": [{"action": "mqtt.publish", "data": {"topic": "z/lamp/action", "payload": "told"}}]},
    {"id": "h_wait", "alias": "Waits", "triggers": [{"trigger": "event", "event_type": "never"}], "actions": [{"wait_for_trigger": [{"trigger": "mqtt", "topic": "w/done"}]}]},
    {"id": "h_hook", "alias": "Hook", "triggers": [{"trigger": "webhook", "webhook_id": "hook-a", "local_only": False}], "actions": []},
    {"id": "h_shut", "alias": "Shut", "triggers": [{"trigger": "webhook", "webhook_id": "hook-a", "local_only": False}], "conditions": [{"condition": "template", "value_template": "{{ false }}"}], "actions": []},
    {"id": "h_say", "alias": "Say", "triggers": [{"trigger": "conversation", "command": "good night [house]"}], "actions": []},
]


@pytest.fixture
def expected_lingering_timers() -> bool:
    """MQTT's client keeps a periodic timer of its own while it's set up."""
    return True


async def _home(hass: HomeAssistant, mqtt: bool = True, **options) -> tuple[heard_mod.Heard, MockConfigEntry]:
    for comp in ("http", "homeassistant", "conversation", "webhook"):
        assert await async_setup_component(hass, comp, {})
    assert await async_setup_component(hass, "automation", {"automation": [a for a in AUTOS if mqtt or a["id"] not in ("h_btn", "h_wait")]})
    entry = MockConfigEntry(domain=DOMAIN, data={}, options=options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return next(v for v in hass.data.values() if hasattr(v, "heard") and hasattr(v, "tplwatch")).heard, entry


def _ask(h: heard_mod.Heard, *who: str) -> dict:
    return h.between(time.time() - 600, time.time() + 5, [f"automation.{w}" for w in who])


async def test_messages_on_the_topics_automations_name(hass: HomeAssistant, mock_hass_config: None, mqtt_mock_entry) -> None:
    await mqtt_mock_entry()
    h, _ = await _home(hass)
    async_fire_mqtt_message(hass, "z/desk/action", "single")
    async_fire_mqtt_message(hass, "z/desk/action", "double")
    async_fire_mqtt_message(hass, "z/desk/action", "kept", retain=True)
    async_fire_mqtt_message(hass, "z/desk/other", "single")
    async_fire_mqtt_message(hass, "z/desk/action", "x" * 5000)
    async_fire_mqtt_message(hass, "w/done", "yes")
    await hass.async_block_till_done()
    got = _ask(h, "button")
    # one that starts nothing is kept too, what the broker had kept isn't, and one too long is there without its words
    assert [(x["topic"], x.get("payload"), x.get("big")) for x in got["items"] if "by" not in x] == [("z/desk/action", "single", None), ("z/desk/action", "double", None), ("z/desk/action", None, True)]
    assert got["since"]["automation.button"]["mqtt"] <= time.time()
    assert [x["topic"] for x in _ask(h, "waits")["items"]] == ["w/done"]


async def test_an_automations_own_message_is_known(hass: HomeAssistant, mock_hass_config: None, mqtt_mock_entry) -> None:
    await mqtt_mock_entry()
    h, _ = await _home(hass)
    async_fire_mqtt_message(hass, "z/desk/action", "single")
    await hass.async_block_till_done()
    # (the broker hands its own message back; the same one again is somebody else's)
    async_fire_mqtt_message(hass, "z/lamp/action", "told")
    assert [x.get("by") for x in _ask(h, "button")["items"]] == [None, "automation.button", None]


async def test_a_webhook_once_for_all_it_starts_and_when_conditions_stop_it(hass: HomeAssistant, hass_client_no_auth) -> None:
    h, _ = await _home(hass, mqtt=False)
    client = await hass_client_no_auth()
    assert (await client.post("/api/webhook/hook-a?who=me", json={"n": [1, 2]})).status == 200
    await hass.async_block_till_done()
    want = {"k": "webhook", "id": "hook-a", "data": {"n": [1, 2]}, "query": {"who": "me"}}
    for who in ("hook", "shut"):
        got = _ask(h, who)["items"]
        # (0.39.0b11) and whose run brought it, of those asked about: a neighbour's isn't taken for one's own
        assert [{k: v for k, v in x.items() if k not in ("t", "n")} for x in got] == [{**want, "who": [f"automation.{who}"]}], who
    # (0.39.0b12, an outside audit: B13) the same one thing by its number, whoever asks about it; another that reads the same is another
    one = [x["n"] for x in _ask(h, "hook")["items"]]
    assert one == [x["n"] for x in _ask(h, "shut")["items"]] and len(one) == 1
    h._add({**h.items[0], "k": "webhook"})
    assert [x["n"] for x in _ask(h, "hook")["items"]] == [*one, one[0] + 1]
    h._drop(1)
    await client.post("/api/webhook/hook-a", data={"a": "b"})
    await hass.async_block_till_done()
    assert [x["data"] for x in _ask(h, "hook", "shut")["items"]] == [{"n": [1, 2]}, {"a": "b"}]


async def test_listening_answers_nothing(hass: HomeAssistant, hass_client_no_auth) -> None:
    """An automation turned off: its webhook and its sentence are Home Assistant's to refuse, as without this."""
    h, _ = await _home(hass, mqtt=False)
    say = {"text": "good night house", "language": "en"}
    first = await hass.services.async_call("conversation", "process", say, blocking=True, return_response=True)
    await hass.async_block_till_done()
    assert [x["text"] for x in _ask(h, "say")["items"]] == ["good night house"]
    for who in ("automation.hook", "automation.shut", "automation.say"):
        await hass.services.async_call("automation", "turn_off", {"entity_id": who}, blocking=True)
    h._scan()
    assert "webhook_triggers" not in hass.data or "hook-a" not in hass.data["webhook_triggers"]
    again = await hass.services.async_call("conversation", "process", say, blocking=True, return_response=True)
    assert first["response"]["response_type"] == "action_done"
    assert again["response"]["response_type"] == "error"
    assert _ask(h, "say", "hook")["since"] == {}


async def test_a_run_by_hand_is_no_webhook_and_a_gap_is_said(hass: HomeAssistant, hass_client_no_auth) -> None:
    h, _ = await _home(hass, mqtt=False)
    await hass.services.async_call("automation", "trigger", {"entity_id": "automation.hook"}, blocking=True)
    await hass.async_block_till_done()
    assert _ask(h, "hook")["items"] == []
    began = _ask(h, "shut")["since"]["automation.shut"]["trace"]
    client = await hass_client_no_auth()
    # six stopped by conditions between two looks, and Home Assistant keeps five: from the oldest there on, it is all there
    for i in range(6):
        await client.post("/api/webhook/hook-a", json={"i": i})
    await hass.async_block_till_done()
    got = _ask(h, "shut")
    assert got["since"]["automation.shut"]["trace"] > began
    assert [x["data"]["i"] for x in got["items"]] == [1, 2, 3, 4, 5]


async def test_runs_kept_by_how_they_ended_are_all_read_in_their_order_and_a_gap_is_one_kinds(hass: HomeAssistant) -> None:
    """0.39.0b16: from Home Assistant 2027.1 the runs of an automation are kept so many of each kind (still going, finished, stopped, failed), where they were one list. None was
    found there, so nothing of what started a run was kept. Each kind has its own gap: one that is full of runs not read yet may have let some go."""
    h, _ = await _home(hass, mqtt=False)
    now, unread = time.time(), "automation.shut"

    def run(n: int, *, no: bool = False) -> SimpleNamespace:
        at = datetime.fromtimestamp(now + n, UTC)
        return SimpleNamespace(run_id=f"r{n}", not_triggered=no, _config={"trace": {"stored_traces": 2}}, as_short_dict=lambda: {"timestamp": {"start": at}},
                               as_extended_dict=lambda: {"trace": {"trigger/0": [{"changed_variables": {"trigger": {"platform": "webhook", "webhook_id": "hook-a", "json": {"n": n}}}}]}})

    kinds = {"running": [run(5)], "not_triggered": [run(1, no=True)], "finished": [run(2), run(4)], "aborted": [run(3)]}
    uid = er.async_get(hass).async_get(unread).unique_id
    hass.data[DATA_TRACE][f"automation.{uid}"] = SimpleNamespace(buckets={k: {t.run_id: t for t in v} for k, v in kinds.items()})
    assert [t.run_id for t in runs_of(hass, uid)] == ["r2", "r3", "r4", "r5"] and [len(x) for x in kept_of(hass, uid)] == [1, 2, 1]
    assert runs_of(hass, "nobody") == [] and runs_of(hass, None) == []
    h.since[f"trace|{unread}"] = now - 9
    h._read_one(unread, f"automation.{uid}")
    assert h.since[f"trace|{unread}"] == pytest.approx(now + 2, rel=0, abs=0.01)
    # ... and of one kind that is full, one read before and one that wasn't: nothing went by unread
    kinds["finished"] = [run(4), run(6)]
    hass.data[DATA_TRACE][f"automation.{uid}"] = SimpleNamespace(buckets={k: {t.run_id: t for t in v} for k, v in kinds.items()})
    h._read_one(unread, f"automation.{uid}")
    assert h.since[f"trace|{unread}"] == pytest.approx(now + 2, rel=0, abs=0.01) and "r6" in h._seen
    del hass.data[DATA_TRACE][f"automation.{uid}"]  # (Home Assistant writes them down as it stops)


async def test_limits_and_the_option(hass: HomeAssistant, mock_hass_config: None, mqtt_mock_entry, monkeypatch) -> None:
    monkeypatch.setattr(heard_mod, "MAX_TOPIC", 3)
    await mqtt_mock_entry()
    h, entry = await _home(hass)
    before = _ask(h, "button")["since"]["automation.button"]["mqtt"]
    for i in range(5):
        async_fire_mqtt_message(hass, "z/desk/action", f"m{i}")
    got = _ask(h, "button")
    assert [x["payload"] for x in got["items"]] == ["m2", "m3", "m4"]
    # what is said to be all there begins after what was let go
    assert got["since"]["automation.button"]["mqtt"] >= before
    assert h.counts()["mqtt"] == 3
    hass.config_entries.async_update_entry(entry, options={"hear": False})
    await hass.async_block_till_done()
    assert h.items == [] and _ask(h, "button") == {"items": [], "since": {}}
    async_fire_mqtt_message(hass, "z/desk/action", "single")
    assert h.items == []


async def test_what_is_kept_is_there_after_a_restart(hass: HomeAssistant, hass_storage, mock_hass_config: None, mqtt_mock_entry) -> None:
    now = time.time()
    hass_storage["functions_board.heard"] = {"version": 1, "key": "functions_board.heard", "data": {
        "items": [{"t": now - 20 * 86400, "k": "mqtt", "topic": "z/a/action", "payload": "old"}, {"t": now - 60, "k": "mqtt", "topic": "z/a/action", "payload": "single"}, "junk", {"t": "x"}],
        "since": {"mqtt|z/+/action": now - 7 * 86400, "mqtt|gone": now - 90}}}
    await mqtt_mock_entry()
    h, _ = await _home(hass)
    got = _ask(h, "button")
    assert [x["payload"] for x in got["items"]] == ["single"]
    assert got["since"]["automation.button"]["mqtt"] == pytest.approx(now - 7 * 86400, rel=0, abs=5)
    assert "mqtt|gone" not in h.since
