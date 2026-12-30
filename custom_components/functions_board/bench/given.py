"""What an answer of the sandbox rests on (0.39.0b16): each thing a scenario was given, under a name, told by whoever ran it.

    <automation or script>     its config
    <scene>                    what it sets
    rule:<entity>              how a helper is worked out
    items                      which automations and scripts there were to begin with
    on:<automation>            whether it was on, where the scenario doesn't say
    target:<kind>:<id>         the entities an area, a floor, a label or a device stands for
    reg:<id>                   which entity an id of the registry stands for
    dp:<entity>                to how many places its number is shown, where a template asks for it as shown
    zone                       where the home is and what it measures in
    registry                   the registries, all of them: a template reads what it likes of them

The integration holds each against how Home Assistant has it now (reader.py, given_now): once one is another, the answer is of something else.
What is said of each here is what is held against there, by these same functions."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.target import TargetSelection, async_extract_referenced_entity_ids

from .marks import mark_of

KINDS = ("area", "floor", "label", "device")
WHERE = ("time_zone", "latitude", "longitude", "elevation")
ID = re.compile(r"\b[0-9a-f]{32}\b")
SHOWN = re.compile(r"with_unit|rounded")
ASKS = re.compile(r"\b(?:areas?|floors?|labels?|devices?|integration|config_entry|is_device|is_hidden|entity_name|expand|closest)_?\w*\s*(?:\(|\||\}|%)|\|\s*(?:area|floor|label|device|expand|closest|is_hidden|is_device|entity_name)")


def held_by(hass: HomeAssistant, kind: str, ref: str) -> list[str] | None:
    """The entities an area, a floor, a label or a device stands for in a target."""
    if kind == "device":
        return sorted(e.entity_id for e in er.async_entries_for_device(er.async_get(hass), ref, include_disabled_entities=True))
    if kind not in KINDS:
        return None
    found = async_extract_referenced_entity_ids(hass, TargetSelection({f"{kind}_id": [ref]}), expand_group=False)
    return sorted(found.referenced | found.indirectly_referenced)


def entity_of(hass: HomeAssistant, ref: str) -> str | None:
    entry = er.async_get(hass).entities.get_entry(ref)
    return entry.entity_id if entry is not None else None


def places(hass: HomeAssistant, entity_id: str) -> int | None:
    entry = er.async_get(hass).async_get(entity_id)
    shown = (entry.options.get("sensor") or {}) if entry is not None else {}
    own = shown.get("display_precision")
    return own if own is not None else shown.get("suggested_display_precision")


def where(hass: HomeAssistant) -> list[Any]:
    return [*(getattr(hass.config, k) for k in WHERE), hass.config.units.temperature_unit]


def targets(value: Any) -> Iterator[str]:
    """Every area, floor, label and device a config names, as "area:<id>"."""
    if isinstance(value, Mapping):
        for k, v in value.items():
            if isinstance(k, str) and k.endswith("_id") and k[:-3] in KINDS:
                yield from (f"{k[:-3]}:{x}" for x in ([v] if isinstance(v, str) else v if isinstance(v, (list, tuple)) else ()) if isinstance(x, str) and "{" not in x)
            yield from targets(v)
    elif isinstance(value, (list, tuple)):
        for v in value:
            yield from targets(v)


def given(stage: Any) -> dict[str, str | None]:
    """Of one scenario, once it has been played: each thing's mark, None where there was none."""
    hass, rec, play = stage.hass, stage.rec, stage.play
    began, own = {x["id"]: x.get("cfg") for x in play.get("items") or ()}, set(play.get("own") or ())
    ids = sorted({*began, *(play.get("ids") or ())})
    out: dict[str, Any] = {"items": ids, "zone": where(hass), **dict.fromkeys(ids), **began}
    out |= {**(play.get("scripts") or {}), **(play.get("scenes") or {})}
    for i in ids:
        if i.startswith("automation.") and i not in own:
            st = stage.began.get(i)
            out[f"on:{i}"] = st is None or st.state != "off"
    for eid, d in (play.get("derived") or {}).items():
        # (what a message on MQTT makes of an entity is part of a scenario one was sent in, and of no other)
        if (rule := (d or {}).get("rule")) and (rule.get("kind") != "mqtt" or rec.sent):
            out[f"rule:{eid}"] = rule
    configs = [*began.values(), *(play.get("scripts") or {}).values()]
    for ref in {*targets(configs), *rec.asked}:
        out[f"target:{ref}"] = held_by(hass, *ref.split(":", 1))
    devices = stage.home.registries()["devices"]
    for ref in set(ID.findall(stage.text)):
        if ref not in devices:
            out[f"reg:{ref}"] = entity_of(hass, ref)
    if SHOWN.search(stage.text):
        out |= {f"dp:{e}": places(hass, e) for e in rec.reads}
    marks = {k: mark_of(v) for k, v in out.items()}
    if ASKS.search(stage.text):
        marks["registry"] = stage.home.spec.get("mark")
    return marks
