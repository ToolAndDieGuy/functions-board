"""What started automations and Home Assistant itself keeps nothing of (0.39.0): a message on MQTT, a webhook, a sentence said.

A replay of recorded days (Compare, the sandbox's Replay) has the states from Home Assistant's history and the events from its
recorder (pastevents.py, which hands this out beside them). These three never become an event, so this keeps a record of its own.
Two ways, each the one that changes nothing about how Home Assistant answers them:

- MQTT: it subscribes to the topics the home's automations name, while they are on, so a message is kept whether or not it was one
  that starts something: an edit that asks for another payload can be tried on it. What the broker had kept (retained) is no new
  message and is left out. `by`: the automation that sent it, when one here did (its call of `mqtt.publish`).
- Webhooks, sentences, and a device's MQTT trigger: read from the trace Home Assistant makes of each run, which has what the trigger
  brought, also of a run its conditions stopped. Listening for these directly would answer them: a webhook would work while its
  automation is off, a sentence would be taken from Assist.

Kept in `.storage/functions_board.heard` for KEEP_DAYS at most (Compare goes back no further), and at most so many and so much, the
oldest going first. `since` says from when each automation's are all there, so a gap is never read as silence. An option of the
integration turns it off, which also deletes what was kept. Only administrators can read it; the diagnostics file has counts only.
"""

from __future__ import annotations

import json
import logging
import time
from collections import OrderedDict
from collections.abc import Iterator
from datetime import timedelta
from typing import Any

from homeassistant.const import EVENT_CALL_SERVICE, EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import CALLBACK_TYPE, CoreState, Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.event import async_track_time_interval

from .soon import Soon
from .storage import Kept

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
KEEP_DAYS = 8
# at most this many, this many on one topic (a sensor's topic can say something every second), and this much altogether
MAX_ITEMS = 4000
MAX_TOPIC = 800
MAX_BYTES = 2_000_000
# one message or body longer than this is kept as having been, not what it said
MAX_BODY = 4000
SAVE_AFTER = 60.0
LOOK_AFTER = 5.0
LOOK_MOST = 60.0
# the traces are looked through this often, for the runs conditions stopped (nothing says those happened)
TRACES_EVERY = 30.0
# a message is an automation's own when it called mqtt.publish with it at most this long before
OWN_WITHIN = 10.0
# two automations started by one webhook or sentence are one of it
SAME_WITHIN = 2.0
EVENT_AUTOMATION_TRIGGERED = "automation_triggered"
EVENT_AUTOMATION_RELOADED = "automation_reloaded"
FROM_TRACES = frozenset({"webhook", "conversation"})


def _triggers(config: Any) -> Iterator[tuple[dict[str, Any], bool]]:
    """Every trigger in a config, those a step waits for too: (trigger, is it one of the automation's own)."""

    def lists(v: Any, own: bool) -> Iterator[tuple[dict[str, Any], bool]]:
        for t in v if isinstance(v, list) else [v]:
            if isinstance(t, dict) and t.get("enabled") is not False:
                if "triggers" in t and "trigger" not in t and "platform" not in t:
                    yield from lists(t["triggers"], own)
                else:
                    yield t, own

    def steps(v: Any) -> Iterator[tuple[dict[str, Any], bool]]:
        if isinstance(v, list):
            for x in v:
                yield from steps(x)
        elif isinstance(v, dict):
            if "wait_for_trigger" in v:
                yield from lists(v["wait_for_trigger"], False)
            for x in v.values():
                yield from steps(x)

    if isinstance(config, dict):
        yield from lists(config.get("triggers", config.get("trigger", [])), True)
        yield from steps(config.get("actions", config.get("action", [])))


def _plain(value: Any) -> Any:
    """A body as plain data, or None when it can't be kept (too long, or nothing JSON can hold)."""
    try:
        text = json.dumps(dict(value) if not isinstance(value, dict | list | str | int | float | bool | type(None)) else value)
    except (TypeError, ValueError):
        return None
    return json.loads(text) if len(text) <= MAX_BODY else None


def _matches(flt: str, topic: str) -> bool:
    """Whether a topic is one of a filter's (+ is one level, # the rest)."""
    f, t = flt.split("/"), topic.split("/")
    for i, part in enumerate(f):
        if part == "#":
            return True
        if i >= len(t) or part not in ("+", t[i]):
            return False
    return len(f) == len(t)


class Heard:
    """Keeps what started automations and isn't recorded anywhere."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Nothing read yet."""
        self.hass = hass
        self.store = Kept(hass, "heard", STORAGE_VERSION)
        self.items: list[dict[str, Any]] = []
        # from when all of it is there: "mqtt|<filter>" and "trace|<automation>"
        self.since: dict[str, float] = {}
        self.on = False
        self._bytes = 0
        self._topics: dict[str, set[str]] = {}
        self._subs: dict[str, CALLBACK_TYPE] = {}
        self._traced: dict[str, str] = {}
        self._seen: OrderedDict[str, None] = OrderedDict()
        self._runs: OrderedDict[str, str] = OrderedDict()
        self._sent: list[tuple[float, str, str, str]] = []
        self._unsubs: list[CALLBACK_TYPE] = []
        self._start_unsub: CALLBACK_TYPE | None = None
        self._look = Soon(hass, LOOK_AFTER, LOOK_MOST, self._scan)

    async def async_load(self) -> None:
        """Read what's kept, made sound."""
        raw, now = await self.store.read(), time.time()
        self.items, self.since = [], {}
        if isinstance(raw, dict):
            self.items = [x for x in raw.get("items") or [] if isinstance(x, dict) and isinstance(x.get("t"), int | float) and x.get("k") in ("mqtt", "webhook", "say") and x["t"] <= now + 86400]
            since = raw.get("since")
            self.since = {k: float(v) for k, v in (since if isinstance(since, dict) else {}).items() if isinstance(k, str) and isinstance(v, int | float) and 0 < v <= now + 86400}
        self._bytes = sum(self._size(x) for x in self.items)
        self._trim(now)

    async def async_switch(self, on: bool) -> None:
        """The integration's option: listening, or not at all, with what was kept deleted."""
        self.stop()
        self.on = on
        if on:
            self.start()
        elif self.items or self.since:
            self.items, self.since, self._bytes = [], {}, 0
            await self.store.save_now({"items": [], "since": {}})

    @callback
    def start(self) -> None:
        """Listen, once Home Assistant has started (before that, not every automation is there)."""
        listen = self.hass.bus.async_listen
        self._unsubs += [
            listen(EVENT_AUTOMATION_TRIGGERED, self._on_run),
            listen(EVENT_AUTOMATION_RELOADED, self._look.ask),
            listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._look.ask, event_filter=self._automations),
            listen("state_changed", self._look.ask, event_filter=self._switched),
            listen(EVENT_CALL_SERVICE, self._on_publish, event_filter=self._publishes),
            async_track_time_interval(self.hass, self._read_traces, timedelta(seconds=TRACES_EVERY)),
        ]
        if self.hass.state is CoreState.running:
            self._scan()
            return

        @callback
        def started(_ev: Event) -> None:
            self._start_unsub = None
            self._scan()

        self._start_unsub = self.hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, started)

    @callback
    def stop(self) -> None:
        """Stop listening; what's kept stays."""
        for unsub in [*self._unsubs, *self._subs.values(), *([self._start_unsub] if self._start_unsub else [])]:
            unsub()
        self._unsubs, self._subs, self._start_unsub = [], {}, None
        self._look.cancel()

    @staticmethod
    @callback
    def _automations(data: Any) -> bool:
        return str(data.get("entity_id", "")).startswith("automation.")

    @staticmethod
    @callback
    def _publishes(data: Any) -> bool:
        return data.get("domain") == "mqtt" and data.get("service") == "publish"

    @staticmethod
    @callback
    def _switched(data: Any) -> bool:
        """An automation come, gone, or turned on or off."""
        old, new = data.get("old_state"), data.get("new_state")
        return str(data["entity_id"]).startswith("automation.") and (old is None or new is None or old.state != new.state)

    # ---- what to listen for

    @callback
    def _scan(self, *_: Any) -> None:
        """The topics named by the automations that are on, and the automations whose runs are read."""
        if self.hass.state is not CoreState.running:
            return
        comp, now = self.hass.data.get(DATA_INSTANCES, {}).get("automation"), time.time()
        topics: dict[str, set[str]] = {}
        traced: dict[str, str] = {}
        for ent in list(comp.entities) if comp is not None else []:
            state = self.hass.states.get(ent.entity_id)
            if state is None or state.state != "on":
                continue
            for trig, own in _triggers(getattr(ent, "raw_config", None)):
                kind, topic = trig.get("trigger") or trig.get("platform"), trig.get("topic")
                if kind == "mqtt" and isinstance(topic, str) and topic and "{" not in topic:
                    topics.setdefault(topic, set()).add(ent.entity_id)
                elif own and (kind in FROM_TRACES or (kind == "device" and trig.get("domain") == "mqtt")) and ent.unique_id:
                    traced[ent.entity_id] = f"automation.{ent.unique_id}"
        if "mqtt" not in self.hass.config.components:
            topics = {}
        for gone in [t for t in self._subs if t not in topics]:
            self._subs.pop(gone)()
        for topic in topics:
            if topic not in self._subs:
                # (nothing in it waits: done before the next line)
                self.hass.async_create_task(self._subscribe(topic), f"functions_board hears {topic}", eager_start=True)
        self._topics = {t: who for t, who in topics.items() if t in self._subs}
        # (what was already in the traces when listening began was kept before, or is from before)
        for eid, key in traced.items():
            if self._traced.get(eid) != key:
                self._read_one(eid, key, keep=f"trace|{eid}" in self.since)
        self._traced = traced
        want = {f"mqtt|{t}" for t in self._topics} | {f"trace|{e}" for e in traced}
        if set(self.since) != want:
            self.since = {k: self.since.get(k, now) for k in want}
            self._save()

    async def _subscribe(self, topic: str) -> None:
        # (the one thing of MQTT's this integration may use: to listen. test_privacy.py holds it to that)
        from homeassistant.components.mqtt import async_subscribe  # noqa: PLC0415
        from homeassistant.exceptions import HomeAssistantError  # noqa: PLC0415

        try:
            self._subs[topic] = await async_subscribe(self.hass, topic, self._on_message)
        except HomeAssistantError as err:
            _LOGGER.debug("Not listening on %s: %s", topic, err)

    # ---- heard

    @callback
    def _on_publish(self, event: Event) -> None:
        """An automation's own message, so that it is known when it comes back from the broker."""
        data, who = event.data.get("service_data") or {}, self._runs.get(event.context.id)
        if who is not None:
            self._sent = [*self._sent[-99:], (time.time(), str(data.get("topic")), str(data.get("payload", "")), who)]

    @callback
    def _on_message(self, msg: Any) -> None:
        # (when it came, not when it is this one's turn: an automation it starts may have sent another by then)
        now, payload = time.time() - max(0.0, time.monotonic() - msg.timestamp), msg.payload
        # (two filters can both be this topic's: it is one message)
        if msg.retain or not isinstance(payload, str) or any(x["k"] == "mqtt" and x["topic"] == msg.topic and x.get("payload") == payload and x.get("at") == msg.timestamp for x in self.items[-20:]):
            return
        one: dict[str, Any] = {"t": now, "k": "mqtt", "topic": msg.topic, "at": msg.timestamp}
        one.update({"payload": payload} if len(payload) <= MAX_BODY else {"big": True})
        for i, (t, topic, said, who) in enumerate(self._sent):
            if topic == msg.topic and said == payload and now - t <= OWN_WITHIN:
                one["by"] = who
                del self._sent[i]
                break
        self._add(one)

    @callback
    def _on_run(self, event: Event) -> None:
        eid = event.data.get("entity_id")
        if not isinstance(eid, str):
            return
        self._runs[event.context.id] = eid
        while len(self._runs) > 500:
            self._runs.popitem(last=False)
        if key := self._traced.get(eid):
            self._read_one(eid, key)

    @callback
    def _read_traces(self, *_: Any) -> None:
        for eid, key in self._traced.items():
            self._read_one(eid, key)

    @callback
    def _read_one(self, eid: str, key: str, keep: bool = True) -> None:
        """The runs of one automation not read yet: what each one's trigger brought."""
        from homeassistant.components.trace.const import DATA_TRACE  # noqa: PLC0415

        bucket = (self.hass.data.get(DATA_TRACE) or {}).get(key)
        runs = [t for t in list(getattr(bucket, "runs", {}).values()) if not getattr(t, "not_triggered", False)]
        new = [t for t in runs if t.run_id not in self._seen]
        for trace in new:
            self._seen[trace.run_id] = None
            while len(self._seen) > 5000:
                self._seen.popitem(last=False)
        if not keep or not new:
            return
        since, first = self.since.get(f"trace|{eid}"), None
        for trace in new:
            full = trace.as_extended_dict()
            start = full["timestamp"]["start"]
            when = start.timestamp() if hasattr(start, "timestamp") else None
            # (one restored from before the restart was read before it, or is from before listening)
            if when is None:
                continue
            first = when if first is None else first
            brought = next((el["changed_variables"]["trigger"] for path, els in (full.get("trace") or {}).items() if path.split("/")[0] == "trigger" for el in els if isinstance((el.get("changed_variables") or {}).get("trigger"), dict)), None)
            if brought is not None:
                self._brought(eid, when, brought)
        # every run there was is new: some before them may have gone unread
        if since is not None and first is not None and len(new) == len(runs) and len(runs) >= (getattr(runs[0], "_config", None) or {}).get("trace", {}).get("stored_traces", 5) and first > since:
            self.since[f"trace|{eid}"] = first
            self._save()

    @callback
    def _brought(self, eid: str, when: float, trig: dict[str, Any]) -> None:
        kind = trig.get("platform")
        if kind == "webhook":
            body = _plain(trig.get("json", trig.get("data", {})))
            one = {"t": when, "k": "webhook", "id": str(trig.get("webhook_id")), "data": body, "query": _plain(trig.get("query") or {})}
            if body is None:
                one = {"t": when, "k": "webhook", "id": one["id"], "big": True}
        elif kind == "conversation":
            one = {"t": when, "k": "say", "text": str(trig.get("sentence", ""))[:500]}
        elif isinstance(trig.get("topic"), str) and isinstance(trig.get("payload"), str):
            # a device's own trigger, which is a message on a topic
            if any(_matches(t, trig["topic"]) for t in self._topics):
                return
            one = {"t": when, "k": "mqtt", "topic": trig["topic"], **({"payload": trig["payload"]} if len(trig["payload"]) <= MAX_BODY else {"big": True})}
        else:
            return
        what = {k: v for k, v in one.items() if k != "t"}
        for x in reversed(self.items[-50:]):
            if abs(x["t"] - when) <= SAME_WITHIN and eid not in x.get("who", [eid]) and {k: v for k, v in x.items() if k not in ("t", "who")} == what:
                x["who"].append(eid)
                return
        self._add({**one, "who": [eid]})

    # ---- kept

    @staticmethod
    def _size(one: dict[str, Any]) -> int:
        return len(json.dumps(one))

    @callback
    def _add(self, one: dict[str, Any]) -> None:
        # (traces are read after the fact: in its place by time)
        at = len(self.items)
        while at and self.items[at - 1]["t"] > one["t"]:
            at -= 1
        self.items.insert(at, one)
        self._bytes += self._size(one)
        if one["k"] == "mqtt" and sum(x["k"] == "mqtt" and x["topic"] == one["topic"] for x in self.items) > MAX_TOPIC:
            self._drop(next(i for i, x in enumerate(self.items) if x["k"] == "mqtt" and x["topic"] == one["topic"]))
        self._trim(time.time())
        self._save()

    @callback
    def _drop(self, i: int) -> None:
        """One let go: what it belongs to is all there only from after it."""
        one = self.items.pop(i)
        self._bytes -= self._size(one)
        for key in self.since:
            kind, _, name = key.partition("|")
            if (one["k"] == "mqtt" and kind == "mqtt" and _matches(name, one["topic"])) or name in one.get("who", ()):
                self.since[key] = max(self.since[key], one["t"] + 0.001)

    @callback
    def _trim(self, now: float) -> None:
        while self.items and (self.items[0]["t"] < now - KEEP_DAYS * 86400 or len(self.items) > MAX_ITEMS or self._bytes > MAX_BYTES):
            self._drop(0)

    @callback
    def _save(self) -> None:
        self.store.save(lambda: {"items": self.items, "since": self.since}, SAVE_AFTER)

    # ---- for the board

    def between(self, start: float, end: float, automations: list[str]) -> dict[str, Any]:
        """What was heard in a period that is about these automations: { items, since: { automation: { mqtt, trace } } }
        (since: from when all of that kind is there for it; not there: nobody listens for it)."""
        if not self.on:
            return {"items": [], "since": {}}
        self._read_traces()
        want, since = set(automations), {}
        mine = {t for t, who in self._topics.items() if who & want}
        for eid in want:
            one = {}
            topics = [self.since[f"mqtt|{t}"] for t, who in self._topics.items() if eid in who]
            if topics:
                one["mqtt"] = max(topics)
            if (at := self.since.get(f"trace|{eid}")) is not None:
                one["trace"] = at
            if one:
                since[eid] = one
        items = [{k: v for k, v in x.items() if k not in ("who", "at")} for x in self.items
                 if start <= x["t"] <= end and (want & set(x["who"]) if "who" in x else any(_matches(t, x["topic"]) for t in mine))]
        return {"items": items, "since": since}

    def counts(self) -> dict[str, Any]:
        """For the diagnostics file: how many, never what."""
        kinds = [x["k"] for x in self.items]
        return {"on": self.on, "topics": len(self._subs), "automations": len(self._traced), **{k: kinds.count(k) for k in ("mqtt", "webhook", "say")}}
