"""What a derived helper reads, so the board can draw arrows into it.

Home Assistant doesn't expose a template entity's config to the frontend, and search/related doesn't
link a helper to its sources, so the integration answers this from inside:

- Template entities (YAML or UI): the entities and domains the entity's templates listen to right now.
  That comes from a private attribute, read defensively: a Home Assistant release that moves it makes
  the answer empty, never an error.
- Trigger-based template entities (template: - triggers: ...): every existing entity ID named in their
  triggers, conditions, actions and their own templates (from the coordinator's config, also private).
- Helpers set up in the UI (min/max, threshold, derivative, utility meter, statistics, group and so on):
  every string in the config entry's options that is an existing entity ID.

Each answer may also carry `rule`, how the helper's state follows what it reads, so that the sandbox has Home Assistant make the same helper there
(0.11.2; bench/feeds.py): how a template entity is set up, and what starts one that something starts; a min/max sensor's type, rounding and
entities; a threshold sensor's entity, limits and hysteresis; a group's members; a schedule's week, the times of a time of day, a person's
trackers. Read from the live entity's private attributes as above. A helper made in the UI whose settings are all there is to it (a switch shown as
a light, a generic thermostat, any template entity) is handed over as its config entry (0.39.0b16).

What works out its value from what has been (statistics, a derivative, a utility meter), and any helper this doesn't know, has a rule too:
`follows`, what it goes by. Nobody here can say what it comes to once that changes, and the sandbox says so.

MQTT entities (0.11.3) read topics, not entities: their answer is the topics, and their settings as Home Assistant holds them: the sandbox's own
makes the same entity of them (bench/mqtt.py), so its MQTT messages move them. Asked the other way round (0.39.1, `topic_devices`): the device a
topic is one of, so that its box can be called by it.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import time, timedelta
from enum import Enum
import re
from typing import Any

from homeassistant.core import HomeAssistant, split_entity_id, valid_entity_id
from homeassistant.exceptions import TemplateError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.script_variables import ScriptVariables
from homeassistant.helpers.template import Template, is_template_string
from homeassistant.loader import async_get_integrations, async_get_loaded_integration


# (0.37.1, N51) What couldn't be looked into while answering: an entity whose internals raised, or a template entity
# without the attribute its listeners are read from (a Home Assistant release that moved it). The answer for such
# an entity is "nothing found", which is not the same as "reads nothing": the board is told which, so it calls
# nothing unused, and deletes nothing as unshared, on a guess. Set only while async_sources fills its answer (that
# part has no await, so two calls can't share it).
_UNREAD: set[str] | None = None


def _note(entity_id: str) -> None:
    if _UNREAD is not None:
        _UNREAD.add(entity_id)


async def async_sources(
    hass: HomeAssistant,
    entity_ids: Iterable[str],
    *,
    include_templates: bool = False,
    unread: set[str] | None = None,
) -> dict[str, Any]:
    """Map each entity to what it reads; entities with nothing found are left out.

    unread: a set the caller hands in, filled with the entities that couldn't be looked into.
    """
    global _UNREAD  # noqa: PLW0603 - a collector for one synchronous pass, see above
    reg = er.async_get(hass)
    comps = hass.data.get(DATA_INSTANCES, {})
    ids = list(entity_ids)
    entries = {}
    reg_entries = {}
    for entity_id in ids:
        entry = reg.async_get(entity_id)
        if entry:
            reg_entries[entity_id] = entry
        if entry and entry.config_entry_id:
            if config_entry := hass.config_entries.async_get_entry(entry.config_entry_id):
                entries[entity_id] = config_entry
    helper_domains = await _helper_domains(hass, {e.domain for e in entries.values()})
    out: dict[str, Any] = {}
    _UNREAD = unread
    try:
        _fill(hass, reg, comps, ids, entries, reg_entries, helper_domains, include_templates, out)
    finally:
        _UNREAD = None
    return out


def rule_of(hass: HomeAssistant, entity_id: str) -> dict[str, Any] | None:
    """(0.39.0b11) The rule one entity is worked out by, as `async_sources` hands it over (None: there is none): what the board's
    sandbox works a helper out with, so an answer of it can be held against the rule there is now."""
    if not valid_entity_id(entity_id):
        return None
    comps = hass.data.get(DATA_INSTANCES, {})
    mqtt = _mqtt(comps, entity_id)
    return mqtt.get("rule") if mqtt is not None else _rule(hass, comps, entity_id)


def _fill(  # noqa: PLR0913
    hass: HomeAssistant,
    reg: er.EntityRegistry,
    comps: dict[str, Any],
    ids: list[str],
    entries: dict[str, Any],
    reg_entries: dict[str, Any],
    helper_domains: set[str],
    include_templates: bool,
    out: dict[str, Any],
) -> None:
    for entity_id in ids:
        if (mqtt := _mqtt(comps, entity_id)) is not None:
            out[entity_id] = mqtt
            continue
        found = _template_listeners(comps, entity_id)
        if found is None:
            found = _trigger_template(hass, reg, comps, entity_id)
        if (
            found is None
            and entity_id in entries
            and entries[entity_id].domain in helper_domains
            and not (entries[entity_id].domain == "utility_meter" and entity_id.startswith("select."))
        ):
            cfg_entry = entries[entity_id]
            found = _options_entities(hass, reg, entity_id, {**cfg_entry.data, **cfg_entry.options})
        tpls = _template_sources(comps, entity_id, entries.get(entity_id), reg_entries.get(entity_id)) if include_templates else None
        rule = _rule(hass, comps, entity_id)
        if not (found and (found["entities"] or found["domains"] or found["all"])):
            found = _live_entities(hass, reg, comps, entity_id, rule) or found
        if not found and (rule or tpls):
            how = "template" if tpls or rule["kind"] in ("template", "templated") else "helper"
            found = {"entities": [], "domains": [], "all": False, "how": how}
        if found and (found["entities"] or found["domains"] or found["all"] or rule or tpls):
            if rule:
                found["rule"] = rule
            if tpls:
                found["templates"] = tpls
            out[entity_id] = found


_EXTRA_KEYS = (
    "options", "level", "position",
    "temperature", "humidity", "temperature_unit", "forecast_daily", "forecast_hourly",
    "verify_ssl", "event_types", "code_format", "code_arm_required", "fan_speed", "fan_speeds",
)


def _dur_str(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "template") and isinstance(getattr(value, "template", None), str):
        return value.template
    if isinstance(value, timedelta):
        total = max(0, int(value.total_seconds()))
        return f"{total // 3600:02d}:{(total % 3600) // 60:02d}:{total % 60:02d}"
    if isinstance(value, dict):
        total = max(0, int(value.get("hours", 0)) * 3600 + int(value.get("minutes", 0)) * 60 + int(value.get("seconds", 0)))
        return f"{total // 3600:02d}:{(total % 3600) // 60:02d}:{total % 60:02d}"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        total = max(0, int(value))
        return f"{total // 3600:02d}:{(total % 3600) // 60:02d}:{total % 60:02d}"
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def _json_safe(value: Any, depth: int = 0) -> Any:
    if depth > 40:
        return None
    if hasattr(value, "template") and isinstance(getattr(value, "template", None), str):
        return value.template
    if isinstance(value, ScriptVariables):
        value = value.as_dict()
    if isinstance(value, timedelta):
        return _dur_str(value)
    if isinstance(value, Enum):
        return value.name if value.value is None else value.value
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, time):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): _json_safe(v, depth + 1) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v, depth + 1) for v in value]
    return str(value)


def _template_sources(
    comps: dict[str, Any], entity_id: str, config_entry: Any | None = None, reg_entry: Any | None = None
) -> dict[str, Any] | None:
    """Source Jinja templates and metadata on a template entity (for Template Studio inspection), read defensively."""
    domain = split_entity_id(entity_id)[0]
    comp = comps.get(domain)
    if comp is None:
        return None
    try:
        entity = comp.get_entity(entity_id)
        if entity is None:
            return None
        module = type(entity).__module__
        if not module.startswith("homeassistant.components.template."):
            return None
        option = getattr(entity, "_state_option", None)
        config = getattr(entity, "_config", None)
        if not isinstance(config, dict):
            return None
        tpls: dict[str, Any] = {}
        state_key = option if option and config.get(option) is not None else next(
            (k for k in ("state", "value_template", "url", "condition", "event_type") if config.get(k) is not None),
            None,
        )
        if state_key and (st_tpl := _tpl(config.get(state_key))):
            tpls["state"] = st_tpl
        if avail_tpl := _tpl(config.get("availability")):
            tpls["availability"] = avail_tpl
        if icon_tpl := _tpl(config.get("icon")):
            tpls["icon"] = icon_tpl
        attrs_raw = config.get("attributes")
        if isinstance(attrs_raw, dict):
            attrs = {str(k): t for k, v in attrs_raw.items() if (t := _tpl(v))}
            if attrs:
                tpls["attributes"] = attrs
        for dk in ("delay_on", "delay_off", "auto_off"):
            if (dval := _dur_str(config.get(dk))) is not None:
                tpls[dk] = dval
        extras: dict[str, Any] = {}
        for ek in _EXTRA_KEYS:
            if ek in config and config[ek] is not None:
                raw_val = config[ek]
                if ek == "code_format" and isinstance(raw_val, Enum):
                    extras[ek] = raw_val.name
                elif (tval := _tpl(raw_val)) is not None:
                    extras[ek] = tval
                else:
                    extras[ek] = _json_safe(raw_val)
        if extras:
            tpls["extras"] = extras
        if config.get("press") is not None and not tpls.get("state"):
            tpls["action_only"] = True
        if not tpls:
            return None
        uid = (getattr(reg_entry, "unique_id", None) if reg_entry is not None else None) or getattr(entity, "unique_id", None)
        if isinstance(uid, str) and uid:
            tpls["unique_id"] = uid
        coordinator = getattr(entity, "coordinator", None)
        if coordinator is not None:
            tpls["triggered"] = True
            ccfg = getattr(coordinator, "config", None)
            if isinstance(ccfg, dict) and (raw_trigs := ccfg.get("triggers") or ccfg.get("trigger")):
                tpls["triggers"] = _json_safe(raw_trigs if isinstance(raw_trigs, list) else [raw_trigs])
        if config_entry is not None and getattr(config_entry, "domain", None) == "template":
            tpls["ui"] = True
            tpls["entry_id"] = config_entry.entry_id
        return tpls
    except Exception:  # noqa: BLE001 - private attributes: empty beats a failed request
        _note(entity_id)
        return None


_TEMPLATE_KEYS = ("availability", "attributes", "delay_on", "delay_off", "auto_off", "device_class", "state_class", "unit_of_measurement", "variables")
# (what it is called and where it belongs is the registry's to say)
_TEMPLATE_NOT = {"name", "unique_id", "default_entity_id", "object_id", "device_id", "entity_category", "raw_configs", "raw_blueprint_inputs", "platform"}
_TRIGGER_KEYS = ("triggers", "conditions", "actions", "variables")


def _written(config: dict[str, Any], keys: Iterable[str]) -> dict[str, Any]:
    """These settings, as they would be written."""
    out = {}
    for k in keys:
        if (v := config.get(k)) is not None and v not in ({}, []):
            out[k] = _json_safe(v)
    return out


def _template_rule(domain: str, option: str, config: dict[str, Any], on: dict[str, Any]) -> dict[str, Any] | None:
    """A template sensor as it is set up; on: what starts it, where something does."""
    if domain not in ("sensor", "binary_sensor") or (state := _tpl(config.get(option))) is None:
        return None
    return {"kind": "template", "state": state, **_written(config, _TEMPLATE_KEYS), **({"on": started} if (started := _written(on, _TRIGGER_KEYS)) else {})}


# a helper made in the UI that Home Assistant makes the same of from its settings alone; True: it has something of its own besides (what it was
# told), and goes on from how the home had it
ENTRIES = {"switch_as_x": False, "mold_indicator": False, "template": False, "group": False, "generic_thermostat": True, "generic_hygrostat": True}
# ... and one of these written in YAML: each of its settings, and where the entity holds it
_YAML = {
    "generic_thermostat": {
        "heater": "heater_entity_id", "target_sensor": "sensor_entity_id", "ac_mode": "ac_mode", "min_temp": "_min_temp", "max_temp": "_max_temp",
        "min_cycle_duration": "min_cycle_duration", "max_cycle_duration": "max_cycle_duration", "cycle_cooldown": "cycle_cooldown", "cold_tolerance": "_cold_tolerance",
        "hot_tolerance": "_hot_tolerance", "keep_alive": "_keep_alive", "precision": "_temp_precision", "target_temp_step": "_temp_target_temperature_step",
    },
    "generic_hygrostat": {
        "humidifier": "_switch_entity_id", "target_sensor": "_sensor_entity_id", "device_class": "_device_class", "min_humidity": "_min_humidity", "max_humidity": "_max_humidity",
        "min_cycle_duration": "_min_cycle_duration", "dry_tolerance": "_dry_tolerance", "wet_tolerance": "_wet_tolerance", "keep_alive": "_keep_alive", "away_humidity": "_away_humidity",
        "away_fixed": "_away_fixed", "sensor_stale_duration": "_sensor_stale_duration",
    },
    "mold_indicator": {"calibration_factor": "_calib_factor"},
}
# (these are helpers, and go by nothing but what is done to them)
ALONE = {"counter", "input_boolean", "input_button", "input_datetime", "input_number", "input_select", "input_text", "timer", "manual"}
# worked out anew as time goes by, whatever happens; or at the time one of their attributes names
BY_CLOCK = {"history_stats": True, "random": True, "otp": True, "utility_meter": "next_reset"}
# a group's settings, as its class holds them
_GROUP = {"binary_sensor", "light", "switch", "cover", "fan", "lock", "media_player", "valve", "event", "button", "sensor"}


def _rule(hass: HomeAssistant, comps: dict[str, Any], entity_id: str) -> dict[str, Any] | None:
    """How the helper's state follows what it goes by, for the sandbox; None for what goes by nothing of the home's."""
    domain = split_entity_id(entity_id)[0]
    comp = comps.get(domain)
    if comp is None or domain in ("automation", "script", "scene", "group", "zone"):  # (these the sandbox has of its own)
        return None
    try:
        entity = comp.get_entity(entity_id)
        if entity is None:
            return None
        return _made_from(domain, entity) or _from_entry(hass, entity) or _from_yaml(entity) or _follows(hass, domain, entity)
    except Exception:  # noqa: BLE001 - private attributes: no rule beats a failed request
        _note(entity_id)
        return None


def _made_from(domain: str, entity: Any) -> dict[str, Any] | None:  # noqa: PLR0911
    """What Home Assistant can be told to make the same of, whether it was made in YAML or in the UI."""
    _, _, module = type(entity).__module__.partition("homeassistant.components.")
    if module.startswith("template."):
        option, config = getattr(entity, "_state_option", None), getattr(entity, "_config", None)
        on = getattr(getattr(entity, "coordinator", None), "config", None)
        if not isinstance(config, dict):
            return None
        if domain in ("sensor", "binary_sensor"):  # (the board shows these, and edits them)
            if getattr(entity, "coordinator", None) is None:
                return _template_rule(domain, option, config, {}) if option else None
            return _template_rule(domain, option or "state", config, on) if isinstance(on, dict) else None
        started = _written(on, _TRIGGER_KEYS) if isinstance(on, dict) else {}
        # (with no template for its state it is as it was last told to be)
        keeps = bool(getattr(entity, "_attr_assumed_state", option is not None and config.get(option) is None))
        return {"kind": "templated", "with": {k: _json_safe(v) for k, v in config.items() if v is not None and k not in _TEMPLATE_NOT}, "keeps": keeps, **({"on": started} if started else {})}
    if module == "min_max.sensor":
        return {
            "kind": "min_max",
            "type": str(entity._sensor_type),  # noqa: SLF001
            "round": int(entity._round_digits),  # noqa: SLF001
            "entities": list(entity._entity_ids),  # noqa: SLF001
        }
    if module == "threshold.binary_sensor":
        return {
            "kind": "threshold",
            "entity": str(entity._entity_id),  # noqa: SLF001
            "lower": getattr(entity, "_threshold_lower", None),
            "upper": getattr(entity, "_threshold_upper", None),
            "hysteresis": float(entity._hysteresis),  # noqa: SLF001
        }
    if module == "tod.binary_sensor":
        return {"kind": "tod", **{k: _json_safe(getattr(entity, f"_{k}")) for k in ("after", "before")}, **{k: getattr(entity, f"_{k}").total_seconds() for k in ("after_offset", "before_offset")}}
    if domain == "schedule" and module.startswith("schedule"):
        return {"kind": "schedule", "week": {day: [{**_json_safe(b), "to": "24:00:00" if b["to"] == time.max else b["to"].isoformat()} for b in blocks] for day, blocks in entity.get_schedule().items() if blocks}}
    if domain == "person" and module.startswith("person"):
        config = entity._config  # noqa: SLF001
        return {"kind": "person", "id": str(config["id"]), "entities": list(config.get("device_trackers") or [])}
    of, _, kind = module.partition(".")
    if of == "group" and kind == domain and kind in _GROUP:
        rule: dict[str, Any] = {"kind": "group", "entities": list(getattr(entity, "_entity_ids", None) or entity._entities)}  # noqa: SLF001
        if kind == "sensor":
            return rule | _group_sensor(entity)
        return {**rule, "all": entity.mode is all} if kind in ("binary_sensor", "light", "switch") else rule
    return None


def _group_sensor(entity: Any) -> dict[str, Any]:
    held = {"type": entity._sensor_type, "ignore_non_numeric": bool(entity._ignore_non_numeric)}  # noqa: SLF001
    for k in ("unit_of_measurement", "state_class", "device_class"):
        if (v := getattr(entity, f"_configured_{k}")) is not None:
            held[k] = _json_safe(v)
    return held


def _from_entry(hass: HomeAssistant, entity: Any) -> dict[str, Any] | None:
    """A helper made in the UI, as its config entry has it."""
    entry = getattr(getattr(entity, "platform", None), "config_entry", None)
    if entry is None or entry.domain not in ENTRIES:
        return None
    options = _json_safe(dict(entry.options))
    found = _named_entities(hass, er.async_get(hass), entity.entity_id, options, True)
    return {"kind": "entry", "domain": entry.domain, "id": entry.entry_id, "title": entry.title, "version": [entry.version, entry.minor_version], "options": options, "entities": sorted(found), "keeps": ENTRIES[entry.domain]}


def _from_yaml(entity: Any) -> dict[str, Any] | None:
    """The same, written in YAML: Home Assistant keeps nothing of that but the entity itself."""
    platform = getattr(getattr(entity, "platform", None), "platform_name", None)
    if platform not in _YAML or getattr(entity.platform, "config_entry", None) is not None:
        return None
    held = {k: getattr(entity, a, None) for k, a in _YAML[platform].items()}
    if platform == "generic_thermostat":
        held |= {f"{k}_temp": v for k, v in (getattr(entity, "_presets", None) or {}).items()}
    if platform == "mold_indicator":
        held |= getattr(entity, "_entities", None) or {}
    held = {k: v.total_seconds() if isinstance(v, timedelta) else _json_safe(v) for k, v in held.items() if v is not None}
    return {"kind": "platform", "domain": platform, "with": held, "entities": sorted({v for v in held.values() if isinstance(v, str) and valid_entity_id(v)}), "keeps": ENTRIES[platform]}


def _follows(hass: HomeAssistant, domain: str, entity: Any) -> dict[str, Any] | None:
    """One worked out from others in a way that isn't in its settings: what it goes by, and whether time alone moves it."""
    platform = getattr(getattr(entity, "platform", None), "platform_name", None)
    if platform is None or platform in ALONE:
        return None
    of = async_get_loaded_integration(hass, platform)
    if of.integration_type != "helper" and not (of.iot_class == "calculated" and domain in ("sensor", "binary_sensor", "media_player") and platform not in ("demo", "kitchen_sink", "backup", "energy", "sun")):
        return None
    entry = getattr(entity.platform, "config_entry", None)
    options = {**entry.data, **entry.options} if entry is not None else {}
    held = [v for v in vars(entity).values() if isinstance(v, (str, list, tuple, set, frozenset))]
    found = sorted(_named_entities(hass, er.async_get(hass), entity.entity_id, [options, *held], False))
    clock = BY_CLOCK.get(platform) or any(options.get(k) for k in ("max_age", "max_sub_interval")) or bool(getattr(entity, "_samples_max_age", None) or getattr(entity, "_max_sub_interval", None)) or not found
    return {"kind": "follows", "by": platform, "entities": found, "keeps": True, **({"clock": clock} if clock else {})}


# (0.39.2) A helper whose settings are edited and not saved yet can be tried where Home Assistant makes the same of it from its settings alone
TRIED = {*ENTRIES, "min_max", "threshold"}
# (what a form left empty is saved as, where that isn't left out)
_EMPTY: dict[str, dict[str, Any]] = {"threshold": {"lower": None, "upper": None}}


def rule_with(hass: HomeAssistant, entity_id: str, values: dict[str, Any], fields: Iterable[str]) -> dict[str, Any] | None:
    """(0.39.2) A helper made in the UI as it is saved, and as it would be with these values in its options form: { saved, edited }, each as
    `async_sources` hands one over ({ rule, entities, domains, all }). None: it can't be made from its settings.

    fields: what the form asks, one in a section as section.field. One it has no value for is taken out, as Home Assistant does; an option the
    form doesn't ask stays."""
    reg = er.async_get(hass)
    entry = reg.async_get(entity_id)
    conf = hass.config_entries.async_get_entry(entry.config_entry_id) if entry is not None and entry.config_entry_id else None
    if conf is None or conf.domain not in TRIED:
        return None
    # (one that was told something, a thermostat's mode or a switch with no template for its state, goes on from how the home has it)
    keeps = bool((rule_of(hass, entity_id) or {}).get("keeps", ENTRIES.get(conf.domain, False)))
    asked, now = set(fields), dict(conf.options)
    # (0.39.3) from its version 3 on (Home Assistant 2027.1) a template helper keeps what is in a section of its form beside the rest
    if conf.domain == "template" and conf.version >= 3:
        sections = {name.partition(".")[0] for name in asked if "." in name}
        asked |= {name.partition(".")[2] for name in asked if "." in name}
        values = {k: v for k, v in values.items() if k not in sections} | {k: v for s in sections for k, v in (values.get(s) or {}).items()}

    def of(options: dict[str, Any]) -> dict[str, Any]:
        plain = _json_safe(options)
        reads = _template_reads(hass, entity_id, plain) if conf.domain == "template" else {"entities": [], "domains": [], "all": False}
        found = sorted({*reads["entities"], *_named_entities(hass, reg, entity_id, plain, True)})
        rule = {"kind": "entry", "domain": conf.domain, "id": conf.entry_id, "title": conf.title, "version": [conf.version, conf.minor_version], "options": plain, "entities": found, "keeps": keeps}
        return {**reads, "entities": found, "rule": rule}

    return {"saved": of(now), "edited": of({**_EMPTY.get(conf.domain, {}), **{k: v for k, v in now.items() if k not in asked}, **values})}


def _template_reads(hass: HomeAssistant, entity_id: str, options: Any) -> dict[str, Any]:
    """What the templates in these settings listen to, as things are now: Home Assistant's own answer."""
    entities: set[str] = set()
    domains: set[str] = set()
    every = False

    def walk(value: Any) -> None:
        nonlocal every
        if isinstance(value, dict):
            for v in value.values():
                walk(v)
        elif isinstance(value, list):
            for v in value:
                walk(v)
        elif isinstance(value, str) and is_template_string(value):
            try:
                info = Template(value, hass).async_render_to_info({"this": hass.states.get(entity_id)})
            except TemplateError:  # (it isn't one: Home Assistant says so on the bench, and the helper isn't known there)
                return
            entities.update(info.entities)
            domains.update(info.domains, info.domains_lifecycle)
            every = every or info.all_states or info.all_states_lifecycle

    walk(options)
    return {"entities": sorted(entities - {entity_id}), "domains": sorted(domains), "all": bool(every)}


def _tpl(value: Any) -> str | None:
    text = getattr(value, "template", value)
    return text if isinstance(text, str) else None


_MQTT_NOT = ("device", "origin", "unique_id", "name", "default_entity_id", "object_id", "icon", "entity_picture", "discovery_data", "enabled_by_default", "entity_category", "components", "platform")


def _held(v: Any) -> Any:
    """A setting as Home Assistant holds it, for bench/mqtt.py to make the same of."""
    if isinstance(getattr(v, "template", None), str):
        return {"~": "template", "v": v.template}
    if isinstance(v, timedelta):
        return {"~": "seconds", "v": v.total_seconds()}
    if isinstance(v, (set, frozenset)):
        return {"~": "set", "v": sorted((_held(x) for x in v), key=str)}
    if isinstance(v, Enum):
        return {"~": "enum", "of": f"{type(v).__module__}.{type(v).__qualname__}", "v": v.value}
    if isinstance(v, dict):
        return {str(k): _held(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_held(x) for x in v]
    return v if v is None or isinstance(v, (str, int, float, bool)) else str(v)


def _mqtt_config(entity: Any) -> dict[str, Any] | None:
    """An MQTT entity's settings; None for one that isn't MQTT's."""
    config = getattr(entity, "_config", None)
    return config if type(entity).__module__.startswith("homeassistant.components.mqtt.") and isinstance(config, dict) else None


def topic_devices(hass: HomeAssistant, topics: Iterable[str]) -> dict[str, str]:
    """(0.39.1) The device each of these MQTT topics is one of: what its entities read or are told on, or a button of it is said on. Left out: one
    no device has, and one that several share. Availability doesn't count: it is mostly the bridge's, whoever follows it."""
    want, found = set(topics), {}
    if not want:
        return {}
    reg = er.async_get(hass)
    for comp in list(hass.data.get(DATA_INSTANCES, {}).values()):
        for entity in list(comp.entities):
            if (config := _mqtt_config(entity)) is None or (entry := reg.async_get(entity.entity_id)) is None or entry.device_id is None:
                continue
            for key, topic in config.items():
                if (key == "topic" or key.endswith("_topic")) and key != "availability_topic" and isinstance(topic, str) and topic in want:
                    found.setdefault(topic, set()).add(entry.device_id)
    for one in list((getattr(hass.data.get("mqtt"), "device_triggers", None) or {}).values()):
        if (topic := getattr(one, "topic", None)) in want and isinstance(getattr(one, "device_id", None), str):
            found.setdefault(topic, set()).add(one.device_id)
    return {topic: next(iter(devices)) for topic, devices in found.items() if len(devices) == 1}


def _mqtt(comps: dict[str, Any], entity_id: str) -> dict[str, Any] | None:
    """An MQTT entity's topics and the rule its state follows them by; None for an entity that isn't MQTT's."""
    domain = split_entity_id(entity_id)[0]
    comp = comps.get(domain)
    if comp is None:
        return None
    try:
        config = _mqtt_config(comp.get_entity(entity_id))
        if config is None:
            return None
        # what it reads (the board draws an arrow from each topic's box)
        topics = {str(config[k]) for k in ("state_topic", "position_topic", "json_attributes_topic", "availability_topic") if config.get(k)}
        topics |= {str(a["topic"]) for a in config.get("availability") or []}
        # ... and its settings: what follows from a message is Home Assistant's own MQTT to say (bench/mqtt.py). As it holds them, and not as they
        # were written: what it filled in isn't always something it would take (a valve's payloads)
        rule = {"kind": "mqtt", "domain": domain, "held": {str(k): _held(v) for k, v in config.items() if k not in _MQTT_NOT}}
        return {"entities": [], "domains": [], "all": False, "how": "mqtt", "topics": sorted(topics), "rule": rule}
    except Exception:  # noqa: BLE001 - private attributes: no rule beats a failed request
        _note(entity_id)
        return None


async def _helper_domains(hass: HomeAssistant, domains: set[str]) -> set[str]:
    """The domains among these whose integration is a helper."""
    if not domains:
        return set()
    integrations = await async_get_integrations(hass, domains)
    return {
        domain
        for domain, integration in integrations.items()
        if not isinstance(integration, Exception) and integration.integration_type == "helper"
    }


def _template_listeners(comps: dict[str, Any], entity_id: str) -> dict[str, Any] | None:
    comp = comps.get(split_entity_id(entity_id)[0])
    if comp is None:
        return None
    try:
        entity = comp.get_entity(entity_id)
        info = getattr(entity, "_template_result_info", None)
        if info is None:
            # a template entity that isn't trigger-based keeps what it listens to there: not there, it wasn't read
            if (
                entity is not None
                and type(entity).__module__.startswith("homeassistant.components.template.")
                and getattr(entity, "coordinator", None) is None
            ):
                _note(entity_id)
            return None
        listeners = info.listeners
        return {
            "entities": sorted(e for e in listeners.get("entities", ()) if e != entity_id),
            "domains": sorted(listeners.get("domains", ())),
            "all": bool(listeners.get("all")),
            "how": "template",
        }
    except Exception:  # noqa: BLE001 - a private attribute: an empty answer beats a failed request
        _note(entity_id)
        return None


_ENTITY_IN_TEXT = re.compile(r"\b(?=[0-9_]*[a-z])[a-z0-9_]+\.[a-z0-9_]+\b")
_STATES_IN_TEXT = re.compile(r"\bstates\.((?=[0-9_]*[a-z])[a-z0-9_]+\.[a-z0-9_]+)\b")


def _named_entities(
    hass: HomeAssistant, reg: er.EntityRegistry, entity_id: str, value: Any, scan_text: bool
) -> set[str]:
    """Existing entity IDs in a config: plain strings, registry UUIDs, comma lists, and (scan_text) inside templates."""
    found: set[str] = set()

    def keep(part: str) -> None:
        part = part.strip()
        if not part:
            return
        resolved = er.async_resolve_entity_id(reg, part) or (part if valid_entity_id(part) else None)
        if (
            resolved is not None
            and resolved != entity_id
            and valid_entity_id(resolved)
            and (hass.states.get(resolved) is not None or reg.async_get(resolved) is not None)
        ):
            found.add(resolved)

    def walk(item: Any, depth: int = 0) -> None:
        if depth > 12:
            return
        if hasattr(item, "template") and isinstance(getattr(item, "template", None), str):
            item = item.template  # a Template object: its source text
        if isinstance(item, str):
            for part in (item, *item.split(",")):
                keep(part)
            if scan_text:
                for match in _STATES_IN_TEXT.findall(item):
                    keep(match)
                for match in _ENTITY_IN_TEXT.findall(item):
                    keep(match)
        elif isinstance(item, dict):
            for sub in item.values():
                walk(sub, depth + 1)
        elif isinstance(item, list | tuple | set):
            for sub in item:
                walk(sub, depth + 1)

    walk(value)
    return found


def _options_entities(
    hass: HomeAssistant, reg: er.EntityRegistry, entity_id: str, options: Any
) -> dict[str, Any]:
    found = _named_entities(hass, reg, entity_id, dict(options), False)
    return {"entities": sorted(found), "domains": [], "all": False, "how": "options"}


def _live_entities(
    hass: HomeAssistant, reg: er.EntityRegistry, comps: dict[str, Any], entity_id: str, rule: dict[str, Any] | None
) -> dict[str, Any] | None:
    """Sources read from the live entity when there is no config entry (YAML helpers)."""
    raw: list[Any] = []
    if rule:
        if "entities" in rule:
            raw.append(rule["entities"])
        if "entity" in rule:
            raw.append(rule["entity"])
    comp = comps.get(split_entity_id(entity_id)[0])
    if comp is not None:
        try:
            entity = comp.get_entity(entity_id)
            if entity is not None:
                if isinstance(src_id := getattr(entity, "_sensor_source_id", None), str):
                    raw.append(src_id)
                elif type(entity).__module__.startswith("homeassistant.components.group.") and (
                    member_ids := getattr(entity, "_entity_ids", None)
                ):
                    raw.append(member_ids)
        except Exception:  # noqa: BLE001 - private attributes: empty beats a failed request
            _note(entity_id)
    if not raw:
        return None
    ents = _named_entities(hass, reg, entity_id, raw, False)
    if not ents:
        return None
    return {"entities": sorted(ents), "domains": [], "all": False, "how": "helper"}


def _trigger_template(
    hass: HomeAssistant, reg: er.EntityRegistry, comps: dict[str, Any], entity_id: str
) -> dict[str, Any] | None:
    comp = comps.get(split_entity_id(entity_id)[0])
    if comp is None:
        return None
    try:
        entity = comp.get_entity(entity_id)
        coordinator = getattr(entity, "coordinator", None)
        config = getattr(coordinator, "config", None)
        if not isinstance(config, dict) or not (config.get("trigger") or config.get("triggers")):
            return None
        parts = [config.get(k) for k in ("trigger", "triggers", "condition", "conditions", "action", "actions")]
        parts.append(getattr(entity, "_config", None))
        found = _named_entities(hass, reg, entity_id, parts, True)
        return {"entities": sorted(found), "domains": [], "all": False, "how": "triggers"}
    except Exception:  # noqa: BLE001 - private attributes: an empty answer beats a failed request
        _note(entity_id)
        return None
