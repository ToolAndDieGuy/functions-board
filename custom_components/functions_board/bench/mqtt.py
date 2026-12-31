"""MQTT on the bench (0.39.0b16): Home Assistant's own client, triggers and entities, on a broker that hands each message straight back. Nothing is
connected to; a message is what the person sent, or what a run published."""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
import datetime as dt
from functools import partial
from importlib import import_module
import json
import logging
from types import SimpleNamespace
from typing import Any

from homeassistant.core import Context, HassJob
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import EntityPlatform
from homeassistant.helpers.template import Template

from .clock import Clock
from .record import CAUSE, Record, who

_LOG = logging.getLogger(__name__)
ANY = "mqtt:"  # any message at all: what an entity goes by where its topics aren't followed
_KINDS: dict[str, tuple[Any, Any, Any]] = {}  # a domain → its MQTT entity's class, schema, and classes by schema


def _broker(hass: Any) -> Any:
    from homeassistant.components.mqtt.client import MQTT  # noqa: PLC0415

    class Broker(MQTT):
        def _async_queue_subscriptions(self, *_: Any, **__: Any) -> None:
            """(there is nobody to tell)"""

        async def async_publish(self, topic: str, payload: Any, qos: int = 0, retain: bool = False, **_: Any) -> None:
            # (it comes back from the broker after a while, however short: whatever was at hand is done first)
            line, raw = self.told(topic, payload)
            token = CAUSE.set(line)
            try:
                hass.loop.call_soon(self.hand, topic, raw)
            finally:
                CAUSE.reset(token)
            # (and what published it goes on once the broker has answered)
            for _i in range(3):
                await asyncio.sleep(0)

        def say(self, topic: str, payload: Any) -> None:
            """A message comes in."""
            line, raw = self.told(topic, payload)
            token = CAUSE.set(line)
            try:
                self.hand(topic, raw)
            finally:
                CAUSE.reset(token)

        def told(self, topic: str, payload: Any) -> tuple[int | None, bytes]:
            rec = Record.now
            raw = payload if isinstance(payload, bytes) else b"" if payload is None else str(payload).encode()
            line = rec.add("mqtt", f"mqtt:{topic}", text=topic, payload=raw.decode("utf-8", "replace"), by=who()) if rec is not None and rec.on else None
            if rec is not None and rec.on:
                rec.sent = True
            return line, raw

        def hand(self, topic: str, raw: bytes) -> None:
            self._async_mqtt_on_message(None, None, SimpleNamespace(topic=topic, payload=raw, qos=0, retain=False, timestamp=Clock.now, mid=0, properties=SimpleNamespace(), _topic=topic.encode()))

    return Broker


def client(hass: Any) -> Any:
    from homeassistant.components.mqtt.models import DATA_MQTT  # noqa: PLC0415

    return hass.data[DATA_MQTT].client


async def set_up(stage: Any) -> None:
    """The broker, and the entities of the home that go by their topics."""
    from homeassistant.components.mqtt.models import DATA_MQTT, MqttData  # noqa: PLC0415
    from homeassistant.components.mqtt.services import async_setup_services  # noqa: PLC0415

    hass = stage.hass
    entry = SimpleNamespace(entry_id="bench", subentries={}, data={}, options={}, async_create_task=lambda _h, target, *_, **__: hass.async_create_task(target), async_on_unload=lambda *_: None, state=None, domain="mqtt")
    broker = _broker(hass)(hass, entry, {"protocol": "3.1.1"})
    broker.connected = broker.client_initialized = True
    data = MqttData(client=broker, config=[])
    broker._mqtt_data = data  # noqa: SLF001
    hass.data[DATA_MQTT] = data
    async_setup_services(hass)
    by_domain: dict[str, list[tuple[str, Mapping[str, Any]]]] = {}
    for eid, d in (stage.play.get("derived") or {}).items():
        rule = (d or {}).get("rule") or {}
        if rule.get("kind") == "mqtt":
            by_domain.setdefault(eid.partition(".")[0], []).append((eid, rule))
    for domain, all_ in by_domain.items():
        await _entities(stage, entry, domain, all_)


async def _kind(hass: Any, entry: Any, domain: str) -> tuple[Any, Any, Any]:
    """What Home Assistant makes an MQTT entity of this kind from."""
    if domain not in _KINDS:
        mod = import_module(f"homeassistant.components.mqtt.{domain}")
        got: list[Any] = []
        own, mod.async_setup_entity_entry_helper = mod.async_setup_entity_entry_helper, lambda *a, **_: got.append(a)
        try:
            await mod.async_setup_entry(hass, entry, lambda *_: None)
        finally:
            mod.async_setup_entity_entry_helper = own
        a = got[0]
        _KINDS[domain] = (a[2], a[6], a[7] if len(a) > 7 else None)
    return _KINDS[domain]


def _back(v: Any, hass: Any) -> Any:
    """A setting as Home Assistant holds it (sources.py, _held)."""
    if isinstance(v, Mapping):
        kind = v.get("~")
        if kind == "template":
            return Template(v["v"], hass)
        if kind == "seconds":
            return dt.timedelta(seconds=v["v"])
        if kind == "enum":
            # (Home Assistant asks which of them it is, not how it is written)
            mod, _, name = str(v["of"]).rpartition(".")
            return getattr(import_module(mod), name)(v["v"]) if mod.startswith("homeassistant.") else v["v"]
        if kind == "set":
            return {_back(x, hass) for x in v["v"]}
        return {k: _back(x, hass) for k, x in v.items()}
    return [_back(x, hass) for x in v] if isinstance(v, list) else v


def as_shown(ent: Any, entry: er.RegistryEntry) -> None:
    """An entity by what the home's registry says of it: the unit it is shown in, what kind of thing it is."""
    ent.registry_entry = entry
    if hasattr(ent, "async_registry_entry_updated"):
        ent.async_registry_entry_updated()


async def _entities(stage: Any, entry: Any, domain: str, all_: list[tuple[str, Mapping[str, Any]]]) -> None:
    hass, states, reg = stage.hass, stage.hass.states, er.async_get(stage.hass).entities
    cls, schema, by = await _kind(hass, entry, domain)
    things = hass.data["domain_platform_entities_bench"] = {}
    platform = EntityPlatform(hass=hass, logger=_LOG, domain=domain, platform_name="mqtt", platform=None, scan_interval=dt.timedelta(days=1), entity_namespace=None)
    platform.config_entry = None
    platform.async_prepare()
    platform.domain_entities = things  # (apart: a call on it goes to its stand-in, which is what the device behind it is)
    for eid, rule in all_:
        try:
            # (as it is held at home; or as somebody wrote it)
            conf = _back(rule["held"], hass) if "held" in rule else schema(dict(rule["config"]))
        except Exception as err:  # noqa: BLE001 - one this Home Assistant doesn't take: it stays as it is, and is said
            stage.rec.lost.setdefault(eid, str(err))
            continue
        ent = (by[conf["schema"]] if by else cls)(hass, {**conf, "unique_id": None}, entry, None)
        ent.entity_id, old = eid, reg.pop(eid, None) if hasattr(reg, "pop") else None
        home = stage.began.get(eid)
        states.drop(eid)
        await platform.async_add_entities([ent])
        if old is not None:
            reg[eid] = old
        if ent.hass is None:
            # (it isn't there, and Home Assistant went on without it. Why, it logged: record.py, Stumbles)
            stage.rec.lost.setdefault(eid, next((why for said, why in stage.rec.stumbled if eid in said), ""))
            if home is not None:
                states.put(home)
            continue
        stage.messaged[eid] = ent
        if old is not None:
            as_shown(ent, old)
        now = states.bare(eid)
        mine: dict[str, Any] = {eid: (now.state, dict(now.attributes)) if now else ("unknown", {})}
        if home is not None:
            states.put(home)
            # (it was heard from: its last message about that is not here)
            up = home.state != "unavailable"
            if hasattr(ent, "_available"):
                ent._available = {t: up for t in getattr(ent, "_avail_topics", {})}  # noqa: SLF001
                ent._available_latest = up  # noqa: SLF001
        ent.async_write_ha_state = partial(_apart, stage, eid, mine, ent.async_write_ha_state)
        # (what it says of itself from here on is held to what it says now)
        st = ent._async_calculate_state()  # noqa: SLF001
        mine[eid] = (st.state, dict(st.attributes))


def _apart(stage: Any, eid: str, mine: dict[str, Any], write: Any) -> None:
    """Its own account of itself, kept apart from its stand-in's."""
    told = stage.hass.states.told
    was = told.get(eid)
    told[eid] = mine[eid]
    try:
        write()
    finally:
        mine[eid] = told[eid]
        if was is None:
            del told[eid]
        else:
            told[eid] = was


def _of(config: Mapping[str, Any], defs: Any) -> Mapping[str, Any] | None:
    known = [d for d in defs or () if d and d.get("topic")]
    return next((d for d in known if config.get("discovery_id") is not None and d.get("discovery_id") == config["discovery_id"]), None) or next((d for d in known if all(str(d.get(k)) == str(config.get(k)) for k in ("device_id", "type", "subtype"))), None)


async def attach_device(hass: Any, config: Any, action: Any, trigger_info: Any) -> Any:
    """A device's button that is a message on MQTT: that message's trigger, as Home Assistant makes it."""
    d = _of(config, hass.data["bench"].given("mqtt"))
    if d is None:
        return None
    from homeassistant.components.mqtt import trigger as mqtt_trigger  # noqa: PLC0415

    hass.data["bench"].buttons.append((config, action, trigger_info))
    conf = {"platform": "mqtt", "topic": d["topic"], "encoding": "utf-8", "qos": 0, **{k: d[k] for k in ("payload", "value_template") if d.get(k)}}
    return await mqtt_trigger.async_attach_trigger(hass, mqtt_trigger.TRIGGER_SCHEMA(conf), action, trigger_info)


def press(stage: Any, pick: Mapping[str, Any]) -> bool:
    """That button pressed: its message sent."""
    d = _of(pick, stage.given("mqtt"))
    if d is None:
        return False
    said = payload_for(d.get("payload"), d.get("value_template"))
    if said is None:
        # (its template does more than read a value: which message is read so can't be told. It is sent as it is, and what waits for that
        # button is told all the same)
        said = str(d.get("payload") or "")
        stage.rec.add("note", None, code="press_as_is", topic=d["topic"], payload=said, warn=True)
        before = len(stage.rec.runs)
        client(stage.hass).say(d["topic"], said)
        if len(stage.rec.runs) == before:
            for config, action, info in stage.buttons:
                if _of(config, [d]) is not None:
                    stage.hass.async_run_hass_job(HassJob(action), {"trigger": {**info["trigger_data"], "platform": "mqtt", "topic": d["topic"], "payload": said, "qos": 0, "description": f"mqtt topic {d['topic']}"}}, Context())
        return True
    client(stage.hass).say(d["topic"], said)
    return True


def payload_for(payload: Any, template: Any) -> str | None:
    """The message that is read as this payload: {{ value_json.action }} → {"action": payload}; None: only its template knows."""
    import re  # noqa: PLC0415

    p = "" if payload is None else str(payload)
    if not template or re.match(r"^\s*\{\{\s*value\s*\}\}\s*$", str(template)):
        return p
    m = re.match(r"^\s*\{\{\s*value_json((?:\s*\.\s*[A-Za-z_]\w*|\s*\[\s*(?:'[^']*'|\"[^\"]*\")\s*\])+)\s*\}\}\s*$", str(template or ""))
    if not m:
        return None
    out: Any = p
    for k in reversed([a or b or c for a, b, c in re.findall(r"\.\s*([A-Za-z_]\w*)|\[\s*(?:'([^']*)'|\"([^\"]*)\")\s*\]", m[1])]):
        out = {k: out}
    return json.dumps(out, separators=(",", ":"))
