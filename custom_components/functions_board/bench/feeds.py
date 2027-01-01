"""What follows something else on the bench (0.39.0b16): the sun, zones, scenes, groups, people, and the helpers worked out from other entities or
from the clock. Each is Home Assistant's own, set up from what the home's one is made of (sources.py, `rule`), and goes on from how the home had it.

What can't be made here, since what it comes to hangs on what has been (statistics, a utility meter), isn't known any more once what it goes by has
changed. No helper stands still while what it follows moves, and is answered for as if it were so."""

from __future__ import annotations

from collections.abc import Mapping
from inspect import signature
import logging
from types import MappingProxyType
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_component import DATA_INSTANCES, EntityComponent
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

from .mqtt import as_shown
from .record import QUIET, READER, Record
from .things import _tells
from .unsure import NEVER, TIMES

_LOG = logging.getLogger(__name__)
# a thermostat made of a switch and a sensor: what it does to the switch is its doing
DRIVES = ("generic_thermostat", "generic_hygrostat")
# what makes a thing that passes on what it is told so, by the state it is to have
SAYS = {
    "on": "async_turn_on", "off": "async_turn_off", "locked": "async_lock", "unlocked": "async_unlock",
    "cover": {"open": "async_open_cover", "closed": "async_close_cover"}, "valve": {"open": "async_open_valve", "closed": "async_close_valve"},
}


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
    if kind == "platform":
        return domain, {"platform": rule["domain"], "name": name, **rule["with"]}
    if kind == "templated":
        return "template", {**(rule.get("on") or {}), domain: [{**rule["with"], "name": name}]}
    if kind == "group":
        return domain, {"platform": "group", "name": name, **{k: v for k, v in rule.items() if k != "kind"}}
    if kind == "tod":
        return domain, {"platform": "tod", "name": name, **{k: v for k, v in rule.items() if k != "kind"}}
    if kind == "schedule":
        return domain, {name: {"name": name, **rule["week"]}}
    if kind == "person":
        return domain, {"id": rule["id"], "name": name, "device_trackers": [str(e) for e in rule.get("entities") or ()]}
    return None


def _entry(rule: Mapping[str, Any]) -> ConfigEntry:
    """A helper's config entry, as the home has it."""
    version, minor = rule["version"]
    known = {
        "domain": rule["domain"], "entry_id": rule["id"], "title": rule["title"], "version": version, "minor_version": minor, "options": rule["options"],
        "data": {}, "source": "user", "unique_id": None, "discovery_keys": MappingProxyType({}), "subentries_data": (),
    }
    return ConfigEntry(**{k: v for k, v in known.items() if k in signature(ConfigEntry.__init__).parameters})


class Feeds:
    """The ones of a home, and which of them a stage has."""

    def __init__(self, stage: Any) -> None:
        self.stage, self.rules, self.entries, self.loose = stage, {}, {}, {}
        self.confs: dict[str, Any] = {}
        self.goes: dict[str, set[str]] = {}  # what one that can't be made here goes by → those that do
        self.clocked: list[str] = []  # ... and those that move as time does
        self.going: set[str] = set()
        self.known: set[str] = set()  # those that begin as they are said to be, not as they are worked out here
        self.of = {eid: (d or {}).get("reads") or () for eid, d in (stage.play.get("derived") or {}).items()}
        for eid, d in (stage.play.get("derived") or {}).items():
            rule = (d or {}).get("rule")
            if not rule or rule.get("kind") == "mqtt" or eid.startswith("group."):  # (each has a place of its own: mqtt.py, _groups)
                continue
            if rule["kind"] == "entry":
                self.rules[eid] = self.entries[eid] = rule
            elif (made := _made_of(eid, rule)) is not None:
                self.rules[eid] = rule
                if rule["kind"] == "schedule":
                    self.confs.setdefault(made[0], {}).update(made[1])
                else:
                    self.confs.setdefault(made[0], []).append(made[1])
            else:
                self.loose[eid] = rule
        self.kept: dict[str, er.RegistryEntry] = {}

    def goes_by(self, eid: str, rule: Mapping[str, Any]) -> None:
        """One that isn't made here: what it comes to isn't known, once what it goes by is another."""
        by = {str(e) for e in (rule.get("entities") or self.of.get(eid) or ())} - {eid}
        for e in by:
            self.goes.setdefault(e, set()).add(eid)
        if rule.get("by") in DRIVES:
            for e in by:
                if not e.startswith("sensor."):
                    self.goes.setdefault(eid, set()).add(e)
        clock = rule.get("clock")
        if clock is True:
            self.clocked.append(eid)
        elif clock and (st := self.stage.began.get(eid)) is not None and (at := dt_util.parse_datetime(str(st.attributes.get(clock)))) is not None:
            self.stage.at(at.timestamp(), lambda: self._gone(eid))

    def _gone(self, eid: str) -> None:
        # (two may go by each other: a thermostat by its heater, and the heater by it)
        if eid not in self.going:
            self.going.add(eid)
            self.stage.rec.blur(eid, ["", "*"], silent=True)
            self.going.discard(eid)

    def moved(self, entity_id: str) -> None:
        """It has changed."""
        for eid in sorted(self.goes.get(entity_id, ())):
            self._gone(eid)

    def later(self) -> None:
        """Time goes on."""
        for eid in self.clocked:
            self._gone(eid)

    def clear(self) -> None:
        """Out of the way while they are made: each is made under the id it has at home."""
        hass = self.stage.hass
        reg = er.async_get(hass).entities
        for eid, rule in self.rules.items():
            old = reg.get(eid)
            # (one of a config entry's is found by that)
            if old is not None and eid not in self.entries:
                self.kept[eid] = old
                del reg[eid]
            hass.states.drop(eid)

    async def made(self) -> None:
        """Those of a config entry, by Home Assistant's own way with one."""
        entries = self.stage.hass.config_entries
        for eid, rule in self.entries.items():
            try:
                entry = _entry(rule)
                entries._entries[entry.entry_id] = entry  # noqa: SLF001
                await entries.async_setup(entry.entry_id)
            except Exception:  # noqa: BLE001 (it is one that isn't made here, then)
                _LOG.debug("%s", eid, exc_info=True)

    def back(self) -> None:
        reg = er.async_get(self.stage.hass).entities
        for eid, old in self.kept.items():
            if eid in reg:
                del reg[eid]
            reg[eid] = old
            if (ent := self._entity(eid)) is not None:
                as_shown(ent, old)
                ent.async_write_ha_state()
        # (one that Home Assistant couldn't make here is as the home has it, until what it goes by changes)
        for eid in [e for e in self.rules if self._entity(e) is None]:
            rule = self.rules.pop(eid)
            self.stage.hass.states.drop(eid)
            if (st := self.stage.began.get(eid)) is not None:
                self.stage.hass.states.put(st)
            self.loose[eid] = {"by": rule.get("domain"), "entities": rule.get("entities") or ([rule["entity"]] if rule.get("entity") else None)}
        for eid, rule in self.loose.items():
            self.goes_by(eid, rule)
        # (a scenario that says what its states are, a check, says it of what a helper goes by, not of the helper: that begins as it is worked
        # out from them, not as the home has it now. One that something starts stays what it was made then, and one with something of its own is
        # as it was)
        # (0.39.2) nor does one tried with settings that aren't saved begin as the home has it: that is what the saved ones came to
        own, anew = self.stage.play.get("own"), set(self.stage.play.get("anew") or ())
        here = [eid for eid, rule in self.rules.items() if (own is None or eid in own) and eid not in anew or rule.get("on") or rule.get("keeps")]
        self.known = set(here)
        self.stage.worked_out(eid for eid in self.rules if eid not in here)
        self.stage._as_it_was(here)  # noqa: SLF001
        states = self.stage.hass.states
        states.worked.update(self.rules)
        self.stage.rec.members.update({eid: [str(e) for e in rule["entities"]] for eid, rule in self.rules.items() if rule["kind"] == "group"})
        for eid, rule in self.rules.items():
            # (one that only changes some way past its limit goes on from the side the home had it on)
            if rule["kind"] == "threshold" and (st := self.stage.began.get(eid)) is not None and (ent := self._entity(eid)) is not None:
                ent._attr_is_on = {"on": True, "off": False}.get(st.state)  # noqa: SLF001
                ent._state_position = st.attributes.get("position", ent._state_position)  # noqa: SLF001
                states.told[eid] = _tells(ent)

    def begins(self) -> None:
        """What was worked out from what isn't known to begin with isn't either. (What the home says one is, it is.)"""
        states, rec = self.stage.hass.states, self.stage.rec
        for eid, keys in list(rec.dim.items()):
            if any(e != eid and e not in self.known for e in self.rules):
                self.follow(eid, sorted(keys), known=self.known)
        # (one worked out here says so since it was made: for how long it had been so isn't known)
        for eid in self.rules.keys() - self.known:
            if states.bare(eid) is not None:
                rec.begins(eid, times=dict.fromkeys(TIMES, NEVER))

    def _entity(self, eid: str) -> Any:
        comp = self.stage.hass.data[DATA_INSTANCES].get(eid.partition(".")[0])
        return comp.get_entity(eid) if comp else None

    def next_at(self) -> list[tuple[float, str]]:
        """When one that goes by the clock turns next, of those something waits for."""
        out, states = [], self.stage.hass.states
        for eid, rule in self.rules.items():
            if (key := {"schedule": "next_event", "tod": "next_update"}.get(rule["kind"])) and states.listens(eid):
                at = states.told.get(eid, ("", {}))[1].get(key)
                at = dt_util.parse_datetime(at) if isinstance(at, str) else at
                if at is not None:
                    out.append((at.timestamp(), eid))
        return out

    def turned(self, eid: str) -> list[str]:
        """A schedule the person turns, and not its week: what of it nobody can say then. Its next turn is another, though, and that is all a trigger of
        its own asks."""
        from homeassistant.components.schedule import trigger as week  # noqa: PLC0415

        cls = getattr(week, "ScheduleBackToBackTrigger", None)
        if cls is not None and not hasattr(cls, "bench"):
            asks, cls.bench = cls.is_valid_transition, True

            def another(*args: Any) -> bool:
                token = QUIET.set(True)
                try:
                    return bool(asks(*args))
                finally:
                    QUIET.reset(token)

            cls.is_valid_transition = another
        return ["next_event", *sorted({k for blocks in (self.rules.get(eid, {}).get("week") or {}).values() for b in blocks for k in b.get("data") or {}})]

    async def told(self, eid: str, state: str, attrs: Mapping[str, Any]) -> list[str] | None:
        """The person says one is so. A group is so when its members are, one that stands for a switch when the switch is, and a thermostat is told: what
        there is to be set in its place (None: it is just so)."""
        rule = self.rules.get(eid)
        if rule is None or (ent := self._entity(eid)) is None:
            return None
        kind, domain = rule["kind"], eid.partition(".")[0]
        if kind == "group" and domain not in ("sensor", "event", "button"):
            return [e for e in map(str, rule["entities"]) if self.stage.hass.states.bare(e) is not None]
        if kind not in ("entry", "platform"):
            return None
        if rule["domain"] == "switch_as_x":
            does = (SAYS.get(domain) or SAYS).get(state)
        elif rule["domain"] == "generic_hygrostat":
            does = SAYS.get(state)
            if attrs.get("humidity") is not None:
                await ent.async_set_humidity(attrs["humidity"])
        elif rule["domain"] == "generic_thermostat":
            does = None
            if attrs.get("preset_mode") is not None:
                await ent.async_set_preset_mode(attrs["preset_mode"])
            if attrs.get("temperature") is not None:
                await ent.async_set_temperature(temperature=attrs["temperature"])
            if state in ent.hvac_modes:
                await ent.async_set_hvac_mode(state)
                return []
        else:
            return None
        if does is None:
            return None
        await getattr(ent, does)()
        return []

    def follow(self, entity_id: str, keys: list[str], *, known: set[str] | None = None) -> None:
        """One worked out from what isn't known is no more known than that is. known: to begin with, these are."""
        rec: Record = self.stage.rec
        if known is None:
            self.moved(entity_id)
        for eid, rule in self.rules.items():
            if eid == entity_id or rec.is_dim(eid, "") or eid in (known or ()):
                continue
            ent = self._entity(eid)
            if tpls := getattr(ent, "_template_attrs", None):
                was, rec.leaned = (rec.leaned, rec.since), {}
                try:
                    for t in tpls:
                        t.async_render_to_info(getattr(ent, "_run_variables", lambda: {})() if callable(getattr(ent, "_run_variables", None)) else {})
                    by = entity_id in rec.leaned
                except Exception:  # noqa: BLE001 - one that can't be worked out isn't known
                    by = True
                finally:
                    rec.leaned, rec.since = was
            else:
                by = rule["kind"] not in ("template", "templated") and "" in keys and entity_id in [str(rule.get("entity")), *map(str, rule.get("entities") or ())]
            if by:
                self._gone(eid)
        if known is not None:
            return
        states = self.stage.hass.states
        # (a group.* of the home's is its members', and how many are in a zone is where they are)
        if "" in keys:
            for st in states.of("group"):
                if entity_id in (st.attributes.get("entity_id") or ()) and st.entity_id != entity_id and not rec.is_dim(st.entity_id, ""):
                    rec.blur(st.entity_id, [""], silent=True)
        if entity_id.partition(".")[0] in ("person", "device_tracker"):
            for st in states.of("zone"):
                if not rec.is_dim(st.entity_id, ""):
                    rec.blur(st.entity_id, ["", "persons", "device_trackers"], silent=True)


def where(stage: Any) -> dict[str, dict[str, Any]]:
    """What each zone goes by: who is in it."""
    who = [e for e in stage.began if e.startswith(("person.", "device_tracker."))]
    return {e: {"entities": who} for e in stage.began if e.startswith("zone.") and who}


async def outside(stage: Any, named: set[str]) -> None:
    """What of the home is there without being asked for."""
    if "persistent_notification" in named:
        await async_setup_component(stage.hass, "persistent_notification", {})
    # (whether the configs name one or not: a check may be of a group's state, and so may what is shown)
    await stage.part("group", _groups(stage), {e: {"entities": st.attributes["entity_id"]} for e, st in stage.began.items() if e.startswith("group.") and st.attributes.get("entity_id")})
    if "scene" in named:
        await stage.part("scene", _scenes(stage), _held(stage))
    if '"conversation"' in stage.text:
        await stage.part("conversation", _assist(stage), {})


def _held(stage: Any) -> dict[str, dict[str, Any]]:
    """What each thing a scene sets goes by: the scenes that do. (And the scenes themselves, which nothing moves.)"""
    out: dict[str, dict[str, Any]] = {}
    scenes = {**stage.home.scenes, **(stage.play.get("scenes") or {})}
    for e, st in stage.began.items():
        if e.startswith("scene."):
            out.setdefault(e, {"entities": []})
            for x in {*((scenes.get(e) or {}).get("entities") or ()), *(st.attributes.get("entity_id") or ())}:
                out.setdefault(x, {"entities": []})["entities"].append(e)
    return out


async def sky(stage: Any, named: set[str]) -> None:
    """The sun, before whatever is worked out from it."""
    if "sun" in named and "sun.sun" in stage.text:
        await stage.part("sun", _sun(stage), {"sun.sun": {"clock": True}})


async def _sun(stage: Any) -> None:
    from homeassistant.components.sun.entity import Sun  # noqa: PLC0415

    stage.hass.states.drop("sun.sun")
    sun = Sun(stage.hass)
    # (it says each change of its own when it comes. Asked every 15 seconds besides, it has nothing to be asked for and says the same again: of a day that
    # was most of what a scenario took)
    sun._attr_should_poll = False  # noqa: SLF001
    await EntityComponent(_LOG, "sun", stage.hass).async_add_entities([sun])
    # (0.39.2) when it next rises or sets, and the rest of what it says, follows from the time and the place: what of that a scenario doesn't say (the recorder
    # never has it) is as Home Assistant works it out here. Only what it says itself stands
    now, was = stage.hass.states.bare("sun.sun"), stage.began.get("sun.sun")
    if now is not None and was is not None and (dim := stage.rec.dim.get("sun.sun")):
        stage.began["sun.sun"] = State("sun.sun", was.state, {**now.attributes, **was.attributes}, was.last_changed, was.last_reported, was.last_updated, was.context, False)
        # (all there is to one is what Home Assistant's own has; but for its state, where nobody knows that)
        stage.rec.dim["sun.sun"] = dim & {""}
        if not stage.rec.dim["sun.sun"]:
            del stage.rec.dim["sun.sun"]
    stage._as_it_was(["sun.sun"])  # noqa: SLF001


async def _groups(stage: Any) -> None:
    ids = [e for e in stage.began if e.startswith("group.") and stage.began[e].attributes.get("entity_id")]
    confs = {e.partition(".")[2]: {"name": e.partition(".")[2], "entities": list(stage.began[e].attributes["entity_id"])} for e in ids}
    if confs:
        await stage._made("group", confs, ids)  # noqa: SLF001
        stage.hass.states.worked.update(ids)
        stage.rec.members.update({f"group.{k}": [str(e) for e in v["entities"]] for k, v in confs.items()})


def install() -> None:
    """Hang on to a group working out what it comes to (record.py: READER). Once, in the bench's process."""
    from homeassistant.components.group.entity import Group, GroupEntity  # noqa: PLC0415

    hears, says = Group._async_state_changed_listener, GroupEntity.async_defer_or_update_ha_state  # noqa: SLF001

    async def heard(self: Group, *args: Any, **kwargs: Any) -> None:
        token = READER.set(self.entity_id)
        try:
            await hears(self, *args, **kwargs)
        finally:
            READER.reset(token)

    def said(self: GroupEntity) -> None:
        token = READER.set(self.entity_id)
        try:
            says(self)
        finally:
            READER.reset(token)

    Group._async_state_changed_listener, GroupEntity.async_defer_or_update_ha_state = heard, said  # type: ignore[method-assign]  # noqa: SLF001


async def zones(stage: Any) -> None:
    """The home's zones: each counts who is in it. (Before the people are: a person wants zones, and would have them set up empty.)"""
    hass, reg = stage.hass, er.async_get(stage.hass).entities
    ids = [e for e, st in stage.began.items() if e.startswith("zone.") and "latitude" in st.attributes and "longitude" in st.attributes]
    kept = {e: reg.pop(e) for e in ids if e in reg}
    confs = [
        {"name": e.partition(".")[2], **{k: a[k] for k in ("latitude", "longitude", "radius", "passive") if a.get(k) is not None}}
        for e in ids if e != "zone.home" for a in [stage.began[e].attributes]
    ]
    await stage._made("zone", confs, ids)  # noqa: SLF001
    for e, old in kept.items():
        reg.pop(e, None)
        reg[e] = old
    hass.states.worked.update(ids)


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


async def _assist(stage: Any) -> None:
    from homeassistant.components.conversation import trigger as talk  # noqa: PLC0415

    talk.get_agent_manager = lambda hass: hass.data["bench"].assist
    stage.assist = Sentences()
