"""Z-Wave on the bench (0.39.0b16): a node's values as Home Assistant's integration last had them, and what it does when one is reported: the
entities that show it follow, a scene button is an event, and the triggers on a value are told."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from homeassistant.helpers import target as target_helper
from homeassistant.util import dt as dt_util

from .record import CAUSE, who
from .things import Things

SCENES = {43, 91}  # command classes whose values are only ever said, never held


def whole(v: Any) -> Any:
    """A trigger's setting as its schema has it: a number, else as it is."""
    try:
        return v if isinstance(v, bool) or v is None else int(v)
    except (TypeError, ValueError):
        return v


def value_id(node: Any, cc: Any, endpoint: Any, prop: Any, key: Any) -> str:
    return f"{node}-{cc}-{endpoint or 0}-{prop}" + (f"-{key}" if key not in (None, "") else "")


def _read(v: Any) -> Any:
    """from and to, as the integration's schema reads them: a yes or no, a number, a bitmask, else the words."""
    if not isinstance(v, str):
        return v
    w = v.lower().strip()
    if w in ("true", "yes", "on", "enable"):
        return True
    if w in ("false", "no", "off", "disable"):
        return False
    for read in (int, float, lambda x: int(x, 16)):
        try:
            return read(w)
        except ValueError:
            continue
    return v


def _is(want: Any, label: Any, raw: Any) -> bool:
    if want in (None, "*"):
        return True
    return any(_read(x) in (label, raw) for x in (want if isinstance(want, (list, tuple)) else [want]))


def label_of(v: Mapping[str, Any], raw: Any) -> Any:
    return next((s[1] for s in v.get("states") or () if s[0] == raw or str(s[0]) == str(raw)), raw)


def _nodes(stage: Any) -> dict[str, Any]:
    return stage.given("zwave")


async def attach_device(hass: Any, config: Any, action: Any, trigger_info: Any) -> Any:
    """A Z-Wave device's own trigger, as its integration sets it up: an event for a scene or a notification, a value updated otherwise."""
    from homeassistant.components.homeassistant.triggers import event as event_trigger  # noqa: PLC0415

    kind, data = str(config.get("type") or ""), {"device_id": config["device_id"]}
    put = lambda *keys: data.update({k: config[k] for k in keys if config.get(k) not in (None, "")})  # noqa: E731
    if config.get("command_class") is not None:
        data["command_class"] = whole(config["command_class"])
    if kind.startswith("event.value_notification."):
        put("property", "property_key", "endpoint")
        if config.get("value") is not None:
            data["value_raw"] = whole(config["value"])
        event = "zwave_js_value_notification"
    elif kind == "event.notification.entry_control":
        put("event_type", "data_type")
        event = "zwave_js_notification"
    elif kind == "event.notification.notification":
        put("label", "event_label", "event")
        if config.get("type.") not in (None, ""):
            data["type"] = config["type."]
        event = "zwave_js_notification"
    elif kind.startswith("zwave_js.value_updated."):
        from .triggers import Door  # noqa: PLC0415

        return await Door("zwave_js.value_updated").async_attach_trigger(hass, {**config, "platform": "device", "device_id": [config["device_id"]]}, action, trigger_info)
    else:
        return None
    conf = event_trigger.TRIGGER_SCHEMA({"platform": "event", "event_type": event, "event_data": data})
    return await event_trigger.async_attach_trigger(hass, conf, action, trigger_info, platform_type="device")


def _base(dev: str, z: Mapping[str, Any], v: Mapping[str, Any]) -> dict[str, Any]:
    home = z.get("home_id")
    return {"domain": "zwave_js", "node_id": z.get("node_id"), "home_id": home, "home_id_hex": f"0x{home:08x}" if isinstance(home, int) else None, "endpoint": v.get("endpoint") or 0, "device_id": dev, "command_class": v.get("cc"), "command_class_name": v.get("cc_name")}


def _entity_state(eid: str, v: Mapping[str, Any], raw: Any, key: Any) -> str | None:
    """How the entity that shows it is then, where its platform only shows it."""
    domain = eid.partition(".")[0]
    if domain not in ("binary_sensor", "sensor", "switch", "lock", "select"):
        return None
    if raw is None:
        return "unknown"
    if domain == "binary_sensor":
        return "on" if (whole(raw) == whole(key) if key is not None else bool(raw)) else "off"
    if domain == "switch":
        return "on" if raw else "off"
    if domain == "lock":
        return "unknown" if v.get("cc") == 98 and raw == 254 else "locked" if raw == (255 if v.get("cc") == 98 else 1) else "unlocked"
    return str(label_of(v, raw))


def reported(stage: Any, dev: str, vid: str, raw: Any) -> None:
    """A node reports this value."""
    z = _nodes(stage).get(dev)
    v = next((x for x in (z or {}).get("values") or () if x["id"] == vid), None)
    if v is None:
        return
    rec, hass = stage.rec, stage.hass
    label, scene = label_of(v, raw), v.get("stateful") is False or v.get("cc") in SCENES
    CAUSE.set(rec.add("did", f"device:{dev}", did="zw_sent" if scene else "zw_did", by=who(), dev=dev, value=vid, label=str(label)))
    if scene:
        notified(stage, dev, v, raw)
        return
    prev = stage.zwave.get((dev, vid), v.get("value"))
    stage.zwave[(dev, vid)] = raw
    for eid, key in v.get("entities") or ():
        if hass.states.bare(eid) is None:
            continue
        if (st := _entity_state(eid, v, raw, key)) is None:
            rec.add("note", eid, code="zw_left")
        else:
            Things.take_in(stage, eid, st, None)
    before = label_of(v, prev)
    device = stage.home.registries()["devices"].get(dev)
    name = (device.name_by_user or device.name) if device else dev

    def hit(_: str, t: Any) -> dict[str, Any] | None:
        opts = {**t, **(t.get("options") or {})}
        devs, ents = opts.get("device_id") or [], opts.get("entity_id") or []
        devs, ents = [devs] if isinstance(devs, str) else devs, [ents] if isinstance(ents, str) else ents
        mine = dev in devs or any((e := stage.home.registries()["entities"].get(x)) is not None and e.device_id == dev for x in ents)
        if not mine or value_id(z.get("node_id"), whole(opts.get("command_class")), whole(opts.get("endpoint")), whole(opts.get("property")), whole(opts.get("property_key"))) != vid:
            return None
        if not _is(opts.get("from"), before, prev) or not _is(opts.get("to"), label, raw):
            return None
        return {"platform": t.get("platform") or "zwave_js.value_updated", "device_id": dev, "node_id": z.get("node_id"), "command_class": v.get("cc"), "command_class_name": v.get("cc_name"), "property": v.get("property"), "property_name": v.get("property_name"),
                "endpoint": None if opts.get("endpoint") is None else whole(opts["endpoint"]), "property_key": v.get("property_key"), "property_key_name": v.get("property_key_name"), "previous_value": before, "previous_value_raw": prev,
                "current_value": label, "current_value_raw": raw, "description": f"Z-Wave value {vid} updated on {name}"}

    from .triggers import knock  # noqa: PLC0415

    knock(stage, "zwave_js.value_updated", hit)


def notified(stage: Any, dev: str, v: Mapping[str, Any], raw: Any) -> None:
    """A value that is only said: the event, and the event entity that shows it."""
    z, label = _nodes(stage)[dev], label_of(v, raw)
    stage.hass.bus.async_fire("zwave_js_value_notification", {**_base(dev, z, v), "label": v.get("label"), "property": v.get("property"), "property_name": v.get("property_name"), "property_key": v.get("property_key"), "property_key_name": v.get("property_key_name"), "value": label, "value_raw": raw})
    for eid, _ in v.get("entities") or ():
        if eid.startswith("event.") and stage.hass.states.bare(eid) is not None and raw is not None:
            Things.take_in(stage, eid, dt_util.utcnow().isoformat(timespec="milliseconds"), {"event_type": str(label), "value": raw})


def press(stage: Any, pick: Mapping[str, Any]) -> bool:
    """A scene button, or a notification of one: what the integration says of it."""
    kind, dev = str(pick.get("type") or ""), pick.get("device_id")
    if not kind.startswith("event."):
        return False
    z = _nodes(stage).get(dev) or {}
    if kind.startswith("event.value_notification."):
        v = next((x for x in z.get("values") or () if x.get("cc") == whole(pick.get("command_class")) and (x.get("endpoint") or 0) == (whole(pick.get("endpoint")) or 0) and str(x.get("property")) == str(pick.get("property")) and str(x.get("property_key")) == str(pick.get("property_key"))), None)
        raw = whole(pick.get("value"))
        if v is not None:
            notified(stage, dev, v, raw)
            return True
        data = {k: pick[k] for k in ("property", "property_key", "endpoint") if pick.get(k) is not None}
        if raw is not None:
            data |= {"value": raw, "value_raw": raw}
        event = "zwave_js_value_notification"
    else:
        data = {k: pick[k] for k in ("label", "event_label", "event", "event_type", "data_type") if pick.get(k) not in (None, "")}
        if pick.get("type.") not in (None, ""):
            data["type"] = pick["type."]
        if whole(pick.get("command_class")) == 113:
            data["command_class_name"] = "Notification"
        event = "zwave_js_notification"
    node = {"node_id": z.get("node_id"), "home_id": z.get("home_id"), "endpoint": 0} if z else {}
    stage.hass.bus.async_fire(event, {"domain": "zwave_js", **node, "device_id": dev, **({"command_class": whole(pick["command_class"])} if pick.get("command_class") is not None else {}), **data})
    return True
