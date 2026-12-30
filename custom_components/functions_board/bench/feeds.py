"""What follows something else on the bench (0.39.0b16): the sun, zones, scenes, groups, and the helpers worked out from other entities. Each is
Home Assistant's own, set up from what the home's one is made of, and goes on from how the home had it."""

from __future__ import annotations

from collections.abc import Mapping
import logging
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_component import DATA_INSTANCES, EntityComponent
from homeassistant.setup import async_setup_component

from .mqtt import as_shown
from .record import Record
from .things import _tells

_LOG = logging.getLogger(__name__)
# worked out from other entities, as an integration's own platform
PLATFORMS = {"min_max": "sensor", "threshold": "binary_sensor", "group": None}


def _made_of(eid: str, rule: Mapping[str, Any]) -> tuple[str, dict[str, Any]] | None:
    """How Home Assistant is told of this one: its integration, and its part of the configuration."""
    domain, _, name = eid.partition(".")
    kind = rule.get("kind")
    if kind == "template" and rule.get("state") is not None:
        return "template", {**(rule.get("on") or {}), domain: [{"name": name, **{k: v for k, v in rule.items() if k not in ("kind", "on")}}]}
    if kind == "min_max":
        return domain, {"platform": "min_max", "name": name, "type": rule.get("type", "max"), "round_digits": int(rule.get("round", 2)), "entity_ids": [str(e) for e in rule.get("entities") or ()]}
    if kind == "threshold":
        return domain, {"platform": "threshold", "name": name, "entity_id": rule["entity"], "hysteresis": float(rule.get("hysteresis") or 0), **{k: float(rule[k]) for k in ("lower", "upper") if rule.get(k) is not None}}
    if kind == "group" and domain in ("binary_sensor", "light", "switch"):
        return domain, {"platform": "group", "name": name, "entities": [str(e) for e in rule.get("entities") or ()], "all": bool(rule.get("all"))}
    return None


class Feeds:
    """The ones of a home, and which of them a stage has."""

    def __init__(self, stage: Any) -> None:
        self.stage, self.rules = stage, {}
        self.confs: dict[str, list[dict[str, Any]]] = {}
        for eid, d in (stage.play.get("derived") or {}).items():
            rule = (d or {}).get("rule")
            if rule and (made := _made_of(eid, rule)) is not None:
                self.rules[eid] = rule
                self.confs.setdefault(made[0], []).append(made[1])
        self.kept: dict[str, er.RegistryEntry] = {}

    def clear(self) -> None:
        """Out of the way while they are made: each is made under the id it has at home."""
        reg = er.async_get(self.stage.hass).entities
        for eid in self.rules:
            if (old := reg.get(eid)) is not None:
                self.kept[eid] = old
                del reg[eid]
            self.stage.hass.states.drop(eid)

    def back(self) -> None:
        reg = er.async_get(self.stage.hass).entities
        for eid, old in self.kept.items():
            if eid in reg:
                del reg[eid]
            reg[eid] = old
            if (ent := self._entity(eid)) is not None:
                as_shown(ent, old)
                ent.async_write_ha_state()
        # (a scenario that says what its states are, a check, says it of what a helper goes by, not of the helper: that begins as it is worked
        # out from them, not as the home has it now. One that something starts stays what it was made then)
        own = self.stage.play.get("own")
        here = [eid for eid, rule in self.rules.items() if own is None or eid in own or rule.get("on")]
        self.stage.worked_out(eid for eid in self.rules if eid not in here)
        self.stage._as_it_was(here)  # noqa: SLF001
        states = self.stage.hass.states
        states.worked.update(self.rules)
        for eid, rule in self.rules.items():
            # (one that only changes some way past its limit goes on from the side the home had it on)
            if rule["kind"] == "threshold" and (st := self.stage.began.get(eid)) is not None and (ent := self._entity(eid)) is not None:
                ent._attr_is_on = {"on": True, "off": False}.get(st.state)  # noqa: SLF001
                ent._state_position = st.attributes.get("position", ent._state_position)  # noqa: SLF001
                states.told[eid] = _tells(ent)

    def _entity(self, eid: str) -> Any:
        comp = self.stage.hass.data[DATA_INSTANCES].get(eid.partition(".")[0])
        return comp.get_entity(eid) if comp else None

    def follow(self, entity_id: str, keys: list[str]) -> None:
        """One worked out from what isn't known is no more known than that is."""
        rec: Record = self.stage.rec
        for eid, rule in self.rules.items():
            if eid == entity_id or rec.is_dim(eid, ""):
                continue
            if rule["kind"] == "template":
                was, rec.leaned = (rec.leaned, rec.since), {}
                try:
                    ent = self._entity(eid)
                    for t in (getattr(ent, "_template_attrs", None) or {}) if ent else {}:
                        t.async_render_to_info(getattr(ent, "_run_variables", lambda: {})() if callable(getattr(ent, "_run_variables", None)) else {})
                    by = entity_id in rec.leaned
                except Exception:  # noqa: BLE001 - one that can't be worked out isn't known
                    by = True
                finally:
                    rec.leaned, rec.since = was
            else:
                by = "" in keys and entity_id in [str(rule.get("entity")), *map(str, rule.get("entities") or ())]
            if by:
                rec.blur(eid, ["", "*"], silent=True)
        # (a group.* of the home's is its members')
        if "" in keys:
            for st in self.stage.hass.states.of("group"):
                if entity_id in (st.attributes.get("entity_id") or ()) and st.entity_id != entity_id and not rec.is_dim(st.entity_id, ""):
                    rec.blur(st.entity_id, [""], silent=True)


async def outside(stage: Any, named: set[str]) -> None:
    """What of the home is there without being asked for."""
    hass: HomeAssistant = stage.hass
    if "sun" in named and "sun.sun" in stage.text:
        from homeassistant.components.sun.entity import Sun  # noqa: PLC0415

        hass.states.drop("sun.sun")
        await EntityComponent(_LOG, "sun", hass).async_add_entities([Sun(hass)])
        stage._as_it_was(["sun.sun"])  # noqa: SLF001
    if "persistent_notification" in named:
        await async_setup_component(hass, "persistent_notification", {})
    # (whether the configs name one or not: a check may be of a group's state, and so may what is shown)
    await _groups(stage)
    if "scene" in named:
        await _scenes(stage)
    if '"conversation"' in stage.text:
        _assist(stage)


async def _groups(stage: Any) -> None:
    ids = [e for e in stage.began if e.startswith("group.") and stage.began[e].attributes.get("entity_id")]
    confs = {e.partition(".")[2]: {"name": e.partition(".")[2], "entities": list(stage.began[e].attributes["entity_id"])} for e in ids}
    if confs:
        await stage._made("group", confs, ids)  # noqa: SLF001
        stage.hass.states.worked.update(ids)


async def _scenes(stage: Any) -> None:
    """The home's scenes: those whose contents are known are Home Assistant's own; what another holds may be anything once it is on."""
    from homeassistant.components.scene import Scene  # noqa: PLC0415

    hass, scenes = stage.hass, {**stage.home.scenes, **(stage.play.get("scenes") or {})}
    ids = [e for e in stage.began if e.startswith("scene.")]
    known = [e for e in ids if isinstance(scenes.get(e), Mapping) and isinstance(scenes[e].get("entities"), Mapping)]
    reg = er.async_get(hass).entities
    kept = {e: reg[e] for e in ids if e in reg}
    for e in ids:
        hass.states.drop(e)
        if e in kept:
            del reg[e]
    conf = [{"name": e.partition(".")[2], "entities": scenes[e]["entities"]} for e in known]
    if not await async_setup_component(hass, "scene", {"scene": [{"platform": "homeassistant", "states": conf}]}):
        raise RuntimeError("scene could not be set up")

    class Unread(Scene):
        def __init__(self, eid: str) -> None:
            self.entity_id = eid

        async def async_activate(self, **_: Any) -> None:
            from .record import CAUSE  # noqa: PLC0415

            rec, holds = stage.rec, stage.began[self.entity_id].attributes.get("entity_id") or ()
            line = rec.line(CAUSE.get())
            if line is not None:
                line["unknown"] = True
                if not holds:
                    line["gap"] = "action"
            for x in holds:
                if hass.states.bare(x) is not None:
                    rec.blur(x, ["", "*"], silent=True)

    await hass.data[DATA_INSTANCES]["scene"].async_add_entities([Unread(e) for e in ids if e not in known])
    for e, old in kept.items():
        if e in reg:
            del reg[e]
        reg[e] = old
    stage._as_it_was(ids)  # noqa: SLF001


class Sentences:
    """What Assist listens for, matched by the same library, with the same settings."""

    def __init__(self) -> None:
        self.said: dict[int, tuple[list[str], Any]] = {}
        self.n = 0

    def register_trigger(self, *args: Any, sentences: Any = None, trigger_callback: Any = None, **_: Any) -> Any:
        if args and hasattr(args[0], "sentences"):
            sentences, trigger_callback = args[0].sentences, args[0].callback
        self.n += 1
        n = self.n
        self.said[n] = (list(sentences), trigger_callback)
        return lambda: self.said.pop(n, None)

    def matches(self, text: str) -> list[tuple[Any, Any]]:
        from hassil.expression import ListReference  # noqa: PLC0415
        from hassil.intents import Intents, WildcardSlotList  # noqa: PLC0415
        from hassil.recognize import recognize_all  # noqa: PLC0415

        if not self.said:
            return []
        intents = Intents.from_dict({"language": "en", "intents": {str(k): {"data": [{"sentences": v[0]}]} for k, v in self.said.items()}})
        names: set[str] = set()

        def walk(x: Any) -> None:
            if isinstance(x, ListReference):
                names.add(x.slot_name)
            for y in getattr(x, "items", None) or ([x.expression] if hasattr(x, "expression") else []):
                walk(y)

        for it in intents.intents.values():
            for d in it.data:
                for s in d.sentences:
                    walk(s)
        for name in names:
            intents.slot_lists[name] = WildcardSlotList(name)
        out: dict[str, Any] = {}
        for r in recognize_all(text, intents):
            out.setdefault(r.intent.name, r)
        return [(self.said[int(k)][1], r) for k, r in out.items()]


def _assist(stage: Any) -> None:
    from homeassistant.components.conversation import trigger as talk  # noqa: PLC0415

    talk.get_agent_manager = lambda hass: hass.data["bench"].assist
    stage.assist = Sentences()
