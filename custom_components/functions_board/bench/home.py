"""A home on the bench (0.39.0b16): a Home Assistant of its own, made of what the real one says of itself, and nothing of the real one in it.

It is Home Assistant's own core: its bus, its states, its triggers, conditions, scripts, templates and services, its automations and helpers.
What is made up is the outside of it: the devices (things.py), the services of what isn't here (calls.py), the things that only come from
elsewhere (triggers.py). It keeps nothing on the disk, opens no connection and is thrown away after."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Collection, Iterable, Mapping
import contextlib
import dataclasses
import datetime as dt
from functools import _lru_cache_wrapper
import json
import sys
import tempfile
from types import SimpleNamespace
from typing import Any

import attr
from homeassistant import config_entries, core, loader
from homeassistant.components import blueprint, light
from homeassistant.const import ATTR_RESTORED, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Context, CoreState, HomeAssistant, State
from homeassistant.helpers import area_registry as ar, category_registry as cr, condition, device_registry as dr, entity, entity_registry as er, floor_registry as fr, issue_registry as ir, label_registry as lr, restore_state, script, storage, translation, trigger
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.entity_platform import DATA_DOMAIN_ENTITIES
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util, slugify, unit_system
from lru import LRU

from . import calls, feeds, mqtt, record, triggers, turns, unsure
from .clock import Clock
from .marks import is_setup, may_be_more
from .record import Bus, Record, States
from .things import HELPERS, KINDS, Things, _tells
from .turns import Turns
from .unsure import CHANGED, MORE, NEVER, SOMEONE, TIMES, UPDATED

EPOCH = dt.datetime(1970, 1, 1, tzinfo=dt.UTC)
# what Home Assistant sets up with an automation or without which it doesn't run
CORE = ("homeassistant",)


async def _nothing(*_: Any, **__: Any) -> None:
    return None


def install() -> None:
    """What of Home Assistant is another here. Once, in the bench's process."""
    core.EventBus, core.StateMachine = Bus, States
    storage.Store.async_load = _nothing
    storage.Store.async_save = _nothing
    storage.Store.async_delay_save = lambda *_, **__: None
    # (the examples it puts in a new home's folder)
    for cls in {getattr(blueprint, "DomainBlueprints", None), getattr(getattr(blueprint, "models", None), "DomainBlueprints", None)} - {None}:
        cls.async_populate = _nothing
    restore_state.RestoreEntity.async_get_last_state = _last_state
    restore_state.RestoreEntity.async_get_last_extra_data = _nothing
    # (a script let go of tidies up after itself, whenever Python gets to it: in the middle of another scenario, of one that has ended. There is nothing to tidy)
    with contextlib.suppress(AttributeError):
        del script.Script.__del__
    record.install()
    unsure.install()
    calls.install()
    feeds.install()
    triggers.install()
    turns.install()


_KEEPS: list[Any] = []
_LOOKED: set[str] = set()


def let_go() -> None:
    """Home Assistant keeps the last states its templates read, and what it worked out for a home, for as long as its process goes: there it has one home. Here
    each scenario is one, and all of it would stay (an outside review of the rebuilt sandbox): what a cache has of a home goes with that."""
    for name in [n for n in sys.modules if n.startswith("homeassistant.") and n not in _LOOKED]:
        _LOOKED.add(name)
        for of in list(vars(sys.modules[name]).values()):
            if isinstance(of, LRU):
                _KEEPS.append(of.clear)
            elif isinstance(of, _lru_cache_wrapper) and (code := getattr(of.__wrapped__, "__code__", None)) is not None and "hass" in code.co_varnames[: code.co_argcount]:
                _KEEPS.append(of.cache_clear)
    for clear in _KEEPS:
        clear()


async def _last_state(self: Any) -> State | None:
    was = self.hass.states.bare(self.entity_id) or self.hass.data["bench"].began.get(self.entity_id)
    # (a check that doesn't say how one was: it begins as a new one does. A thermostat told that it was "unknown" isn't set up at all)
    if was is None or was.state in (STATE_UNKNOWN, STATE_UNAVAILABLE):
        return None
    # (what Home Assistant kept of it, it kept as text: when an automation last ran is a time in its state, and read back it isn't one yet)
    return State.from_dict(json.loads(was.as_dict_json))


def _when(value: Any) -> dt.datetime | None:
    """A time, however it is said."""
    if isinstance(value, (int, float)):
        return dt.datetime.fromtimestamp(value, dt.UTC)
    return dt_util.parse_datetime(value) if isinstance(value, str) else value


# an attribute that is no text, no number and no list of them, from what it was written down as (home_of.py)
TYPES = {"datetime": dt_util.parse_datetime, "date": dt_util.parse_date, "time": dt_util.parse_time, "timedelta": lambda v: dt.timedelta(seconds=float(v)), "set": set, "tuple": tuple}


# ... and what Home Assistant's own are, whatever they are now (one that has never run has no time it last did)
OWN = {"automation": {"last_triggered": "datetime"}, "script": {"last_triggered": "datetime"}, "light": dict.fromkeys(("hs_color", "rgb_color", "xy_color"), "tuple")}


def as_it_is(attrs: Mapping[str, Any], kinds: Mapping[str, str] | None) -> Mapping[str, Any]:
    if not kinds:
        return attrs
    out = dict(attrs)
    for k in out.keys() & kinds.keys():
        with contextlib.suppress(KeyError, TypeError, ValueError):
            if (made := TYPES[kinds[k]](out[k])) is not None:
                out[k] = made
    return out


def state_of(entity_id: str, s: Mapping[str, Any], now: dt.datetime | None = None, kinds: Mapping[str, str] | None = None) -> State:
    """One as it was handed over. now: when the scenario begins, for one it brings itself (begins_as): what it says of no time is so by then."""
    changed = _when(s.get("last_changed")) or now or EPOCH
    updated = _when(s.get("last_updated")) or changed
    return State(entity_id, str(s.get("state", "")), as_it_is(s.get("attributes") or {}, kinds), changed, _when(s.get("last_reported")) or updated, updated, _by(s), False)


def _by(s: Mapping[str, Any]) -> Context:
    """Whose doing it was, as the home has it."""
    c = s.get("context") or {}
    return Context(id=c.get("id"), user_id=c.get("user_id"), parent_id=c.get("parent_id"))


def begins_as(rec: Record, home: Home, entity_id: str, s: Mapping[str, Any], now: dt.datetime) -> State:
    """One that a scenario brings itself, and how much of it is known: each part it doesn't say is noted when it is gone by. A time it doesn't say is between two it does: it was last updated since it became so, and last heard of since then."""
    times: dict[str, float | None] = {}
    low, told, at = NEVER, {}, now.timestamp()
    for name in TIMES:
        when = None if s.get("late") else _when(s.get(name[1:]))
        if when is not None and when <= now:
            low = max(low, when.timestamp())
            told[name[1:]] = dt.datetime.fromtimestamp(low, dt.UTC) if low > when.timestamp() else when
        else:
            # (as the latest of the two for one that was so by then, as the earliest for the others: a home most often says a thing once)
            told[name[1:]] = now if low == NEVER else dt.datetime.fromtimestamp(low, dt.UTC)
            times[name] = NEVER if low == NEVER else at
    if told[CHANGED[1:]] > told[UPDATED[1:]]:
        told[CHANGED[1:]] = told[UPDATED[1:]]
    attrs, untold = home.typed(entity_id, s.get("attributes") or {}, s.get("kinds"))
    # (what there was to it and nobody wrote down: whoever kept it, the recorder, or the home itself)
    left = {*(s.get("left") or ()), *((s.get("unkept") or ()) if s.get("recorded") else ()), *home.left.get(entity_id, ())}
    if (ran := s.get("ran")) and "last_triggered" in left:
        attrs["last_triggered"] = dt.datetime.fromtimestamp(at - ran[0][0] / 1000, dt.UTC)
    attrs = {**home.made(entity_id, left), **attrs}
    st = state_of(entity_id, {**s, **told, "attributes": attrs}, now)
    more = s.get("more") or (s.get("recorded") and s.get("unkept") is None)
    rec.begins(entity_id, {*home.untold(entity_id, st.state, left, attrs), *untold, *([MORE] if more else ())}, times)
    if not isinstance(s.get("context"), Mapping):
        st.context = rec.whom(entity_id, s.get("whose"))
    return st


def _filled(cls: type, known: Mapping[str, Any]) -> Any:
    """An entry of one of Home Assistant's registries: what is known of it, and nothing said where nothing is. (Which parts one has differs
    from one version to the next.)"""
    out: dict[str, Any] = {}
    if dataclasses.is_dataclass(cls):
        fields = [(f.name, f.init, f.default is dataclasses.MISSING and f.default_factory is dataclasses.MISSING) for f in dataclasses.fields(cls)]
    else:
        fields = [(f.name, f.init, f.default is attr.NOTHING) for f in attr.fields(cls)]
    for name, init, needed in fields:
        arg = name.lstrip("_") if not dataclasses.is_dataclass(cls) else name
        if not init:
            continue
        if name in known:
            out[arg] = known[name]
        elif needed:
            out[arg] = set() if name in ("labels", "aliases", "config_entries", "connections", "identifiers") else {} if name in ("options", "categories", "config_entries_subentries") else EPOCH if name.endswith("_at") else [] if name.startswith("aliases") else None
    return cls(**out)


def _of(reg: Any, *names: str) -> Any:
    """What a registry holds its entries in: what it was called at first, where a later version keeps that name for something else."""
    return next(v for n in names if (v := getattr(reg, n, None)) is not None)


class _Auth:
    """Who may do what: whoever tries something here is who they are at home, and may."""

    def __init__(self) -> None:
        self.user = SimpleNamespace(id=SOMEONE, is_admin=True, is_active=True, is_owner=True)

    async def async_get_user(self, _: str) -> Any:
        return self.user


class _Shut:
    """Home Assistant's web server, as a kind of thing asks for it to be reached by: here nobody comes in."""

    def __getattr__(self, _: str) -> Any:
        return lambda *_, **__: None


class Home:
    """A home as it was handed over, read once and used for every scenario tried in it."""

    def __init__(self, spec: Mapping[str, Any]) -> None:
        self.spec = spec
        self.config = spec.get("config") or {}
        self.states = {k: state_of(k, v, kinds=v.get("kinds")) for k, v in (spec.get("states") or {}).items()}
        self.kinds: dict[str, dict[str, str]] = {k: v["kinds"] for k, v in (spec.get("states") or {}).items() if v.get("kinds")}
        # (what of it couldn't be written down, by the home itself or by whoever kept it: home_of.py, the page's start.js)
        self.left = {k: [*(v.get("left") or ()), *(a for a, kind in (v.get("kinds") or {}).items() if kind not in TYPES)] for k, v in (spec.get("states") or {}).items() if v.get("kinds") or v.get("left")}
        self.services: dict[str, dict[str, Any]] = spec.get("services") or {}
        self.scenes: dict[str, Any] = dict(spec.get("scenes") or {})
        self.profiles: list[list[Any]] = spec.get("profiles") or []
        self._regs: dict[str, Any] | None = None

    def typed(self, entity_id: str, attrs: Mapping[str, Any], kinds: Mapping[str, str] | None = None) -> tuple[dict[str, Any], set[str]]:
        """Attributes as they were written down, made what they were; and those of which nobody says what that is. kinds: as told with them, by whoever had
        the thing itself. Else it is what the home says of it now."""
        kinds, has = {**OWN.get(entity_id.partition(".")[0], {}), **self.kinds.get(entity_id, {}), **(kinds or {})}, ((self.spec.get("states") or {}).get(entity_id) or {}).get("attributes") or {}
        return dict(as_it_is(attrs, kinds)), {k for k, v in attrs.items() if may_be_more(v) and k not in kinds and not isinstance(has.get(k), (str, list))}

    def made(self, entity_id: str, left: Collection[str], old: Mapping[str, Any] | None = None) -> dict[str, Any]:
        """What one is set up with, of what was left out of a telling of it (left): that is as it was a moment ago (old), else as the home has it now, its
        own state or its registry entry. It doesn't change by itself. (0.39.3) One rule for how one begins and for every recorded change after that: as it began
        there was one list of such attributes, and later on another, and both were shorter than what Home Assistant leaves out. A counter stepped
        down came to nobody knew what, since who its data is from, which it says nothing of, isn't recorded; a select lost its options with its first recorded change."""
        caps = (self.registries()["entities"][entity_id].capabilities if entity_id in self.registries()["entities"] else None) or {}
        has = {**caps, **(self.states[entity_id].attributes if entity_id in self.states else {}), **(old or {})}
        return {k: v for k, v in has.items() if k in left and (k in caps or is_setup(k))}

    def untold(self, entity_id: str, state: str, left: Collection[str], attrs: Mapping[str, Any]) -> set[str]:
        """... and what of it nobody can say then. The recorder leaves some out of everything, whether it has them or not: what the home's own isn't set up with it wasn't
        then either, and only one that is waiting for its integration says that it was put back (restored)."""
        here = entity_id in self.states
        return {k for k in left if k not in attrs and not (here and is_setup(k)) and not (k == ATTR_RESTORED and state != STATE_UNAVAILABLE)}

    def registries(self) -> dict[str, Any]:
        if self._regs is None:
            reg = self.spec.get("reg") or {}
            areas, floors, labels, devices, entities = ({} for _ in range(5))
            for a in reg.get("areas") or ():
                areas[a["area_id"]] = _filled(ar.AreaEntry, {"id": a["area_id"], "name": a.get("name") or a["area_id"], "floor_id": a.get("floor_id"), "labels": set(a.get("labels") or ()), "aliases": set(a.get("aliases") or ())})
            for f in reg.get("floors") or ():
                floors[f["floor_id"]] = _filled(fr.FloorEntry, {"floor_id": f["floor_id"], "name": f.get("name") or f["floor_id"], "level": f.get("level"), "aliases": set(f.get("aliases") or ())})
            for x in reg.get("labels") or ():
                labels[x["label_id"]] = _filled(lr.LabelEntry, {"label_id": x["label_id"], "name": x.get("name") or x["label_id"]})
            for d in reg.get("devices") or ():
                devices[d["id"]] = _filled(dr.DeviceEntry, {"id": d["id"], "area_id": d.get("area_id"), "name": d.get("name"), "name_by_user": d.get("name_by_user"), "labels": set(d.get("labels") or ()), "manufacturer": d.get("manufacturer"), "model": d.get("model"), "sw_version": d.get("sw_version"),
                                                            "identifiers": {tuple(i) for i in d.get("identifiers") or ()}, "connections": {tuple(i) for i in d.get("connections") or ()}, "via_device_id": d.get("via_device_id")})
            for e in reg.get("entities") or ():
                entities[e["entity_id"]] = self.entry(e)
            self._regs = {"areas": areas, "floors": floors, "labels": labels, "devices": devices, "entities": entities}
        return self._regs

    @staticmethod
    def entry(e: Mapping[str, Any]) -> er.RegistryEntry:
        eid = e["entity_id"]
        return _filled(er.RegistryEntry, {"entity_id": eid, "id": e.get("id") or f"bench{eid}", "unique_id": str(e.get("unique_id") or eid), "platform": e.get("platform") or "bench", "device_id": e.get("device_id"), "area_id": e.get("area_id"), "labels": set(e.get("labels") or ()),
                                             "name": e.get("name"), "original_name": e.get("original_name"), "device_class": e.get("device_class"), "original_device_class": e.get("original_device_class"), "capabilities": e.get("capabilities"), "supported_features": e.get("supported_features") or 0,
                                             "hidden_by": er.RegistryEntryHider.USER if e.get("hidden_by") else None, "disabled_by": er.RegistryEntryDisabler.USER if e.get("disabled_by") else None, "translation_key": e.get("translation_key"), "options": e.get("options") or {}, "config_entry_id": None})


class Stage:
    """One Home Assistant made of a home, with these automations and scripts in it: what a scenario is played on."""

    def __init__(self, home: Home, play: Mapping[str, Any]) -> None:
        self.home, self.play = home, play
        self.items: dict[str, dict[str, Any]] = {x["id"]: x["cfg"] for x in play.get("items") or () if isinstance(x.get("cfg"), dict)}
        self.gone = frozenset(play.get("gone") or ())  # what the home has and this is tried without: one that is to be deleted (0.39.2)
        self.text = ""
        self.hass: HomeAssistant = None  # type: ignore[assignment]
        self.unfollowed: dict[str, list[str]] = {}  # an automation → its triggers that nothing here can start
        self.broken: dict[str, str] = {}  # an item → why Home Assistant doesn't take it
        self.worked: dict[str, State] = {}  # what began otherwise than it was sent: a helper, worked out from what it goes by
        self.without: dict[str, str] = {}  # a kind of thing → why Home Assistant couldn't set it up here: what is done to one isn't known
        self.keys: dict[str, str] = {}  # what Home Assistant's traces call an item → its entity
        self.doors: dict[int, tuple[str, Any, Any, Any]] = {}  # the triggers only the person can set off (triggers.py)
        self.listening: dict[int, list[tuple[Any, Any]]] = {}  # the triggers there are, and the waits
        self.armed: dict[str, Any] = {}  # an automation → its triggers, to be set up again (underway.py)
        self.follows_of: dict[int, set[str]] = {}  # a trigger's config (its identity) → the entities it listens to
        self.messaged: dict[str, Any] = {}  # the entities made of messages (mqtt.py)
        self.lead: Any = None  # what led up to the scenario (underway.py)
        self.classes: dict[str, type] = {}  # a kind of trigger → its class
        self.assist: Any = None  # what Assist listens for (feeds.py)
        self.buttons: list[tuple[Any, Any, Any]] = []  # the devices' buttons that are messages on MQTT (mqtt.py)
        self.zwave: dict[tuple[str, str], Any] = {}  # a Z-Wave device's value → what it was last reported as
        self.answers: dict[str, bool] = {}  # what the person said, by what was asked
        self.asked: dict[str, int] = {}
        self.need: dict[str, Any] | None = None  # what they have to say before this goes on
        self._with_called()
        self.text = json.dumps([*self.items.values(), play.get("derived") or {}], default=str)
        self.rec = Record(bool(play.get("full")), bool(play.get("brief")), self.text)
        self.feeds = feeds.Feeds(self)
        self.turns = self.rec.turns = Turns(self)

    def _with_called(self) -> None:
        """The scripts these run, and those they run: a function's automation often runs one of another's."""
        more = {k: v for k, v in {**(self.home.spec.get("scripts") or {}), **(self.play.get("scripts") or {})}.items() if k not in self.gone}
        todo = [json.dumps(c, default=str) for c in (*self.items.values(), self.play.get("derived") or {})]
        while todo:
            for m in calls.WORD.finditer(todo.pop()):
                if m[1] == "script" and (eid := m[0]) in more and eid not in self.items:
                    self.items[eid] = more[eid]
                    todo.append(json.dumps(more[eid], default=str))

    def at(self, when: float, do: Any) -> None:
        """At that time of the scenario's, if it gets there."""
        if when > Clock.now:
            asyncio.get_running_loop().call_at(when, do)

    def said(self, entity_id: str) -> dict[str, Any]:
        """All that was handed over of how one began: by the board, and with it what Home Assistant's recorder had of what led up to that (host.py)."""
        return {**((self.play.get("states") or {}).get(entity_id) or {}), **((self.play.get("past") or {}).get(entity_id) or {})}

    def given(self, what: str) -> Any:
        """What is known of the home for these configs (what a device sends, how a Z-Wave node stands): as they say, or the home."""
        return self.play.get(what) or self.home.spec.get(what) or {}

    def follows(self, entity_id: str, keys: list[str]) -> None:
        self.feeds.follow(entity_id, keys)

    def ask(self, kind: str, what: Any) -> bool:
        if self.rec.led is not None:
            self.rec.led.doubt()
            return False
        try:
            return triggers.ask(self, kind, what)
        except record.Ask as q:
            run = self.rec.run_now()
            self.need = self.need or {"at": q.args[0], "kind": q.args[1], "what": q.args[2], "key": run.key if run else None, "cause": run.cause if run else None, "n": self.rec.n}
            raise

    # ---- the core of it
    async def _core(self) -> None:
        c = self.home.config
        self.hass = hass = HomeAssistant(c.get("folder") or tempfile.gettempdir())
        hass.data["bench"] = self
        hass.data[loader.DATA_CUSTOM_COMPONENTS] = {}
        conf = hass.config
        if c.get("time_zone"):
            await conf.async_set_time_zone(c["time_zone"])
        conf.units = unit_system.US_CUSTOMARY_SYSTEM if c.get("unit_system") == "us_customary" else unit_system.METRIC_SYSTEM
        for k in ("latitude", "longitude", "elevation", "radius", "location_name", "country", "currency", "language", "internal_url", "external_url"):
            if c.get(k) is not None:
                setattr(conf, k, c[k])
        conf.skip_pip = True
        hass.http = _Shut()  # type: ignore[assignment]
        hass.auth = _Auth()  # type: ignore[assignment]
        conf.components.add("http")
        hass.config_entries = config_entries.ConfigEntries(hass, {"_": "_"})
        hass.config_entries._initialized.set()  # noqa: SLF001
        entity.async_setup(hass)
        loader.async_setup(hass)
        await condition.async_setup(hass)
        await trigger.async_setup(hass)
        hass.data[translation.TRANSLATION_FLATTEN_CACHE] = translation._TranslationCache(hass)  # noqa: SLF001
        dr.async_setup(hass)
        for reg in (ar, cr, dr, er, fr, ir, lr, restore_state):
            await reg.async_load(hass)
        # (what a home should see to is said to nobody here, and is about a setup there isn't: 2027.1 wants to know whose, or doesn't add the entity it is about)
        ir.async_get(hass).async_get_or_create = lambda *_, **__: None
        hass.set_state(CoreState.running)

    def _registries(self) -> None:
        hass, regs = self.hass, self.home.registries()
        for of, reg, more in (("areas", ar.async_get(hass).areas, None), ("floors", fr.async_get(hass).floors, None), ("labels", lr.async_get(hass).labels, None), ("devices", _of(dr.async_get(hass), "_devices", "devices"), None), ("entities", er.async_get(hass).entities, self._own_entries())):
            for k, v in {**regs[of], **(more or {})}.items():
                if k not in self.gone:
                    reg[k] = v

    def _own_entries(self) -> dict[str, er.RegistryEntry]:
        """The automations and scripts by the ids of these configs, so that each has the entity it has at home."""
        out, have, ids = {}, self.home.registries()["entities"], set()
        for eid, cfg in self.items.items():
            domain, _, name = eid.partition(".")
            old = have.get(eid)
            uid = str(cfg["id"]) if domain == "automation" and cfg.get("id") not in (None, "") else old.unique_id if old is not None and domain == "script" else name
            while (domain, uid) in ids:
                uid += "_"
            ids.add((domain, uid))
            self.keys[f"{domain}.{uid}"] = eid
            known = {"entity_id": eid, "unique_id": uid, "platform": domain}
            if old is not None:
                known |= {"id": old.id, "area_id": old.area_id, "device_id": old.device_id, "labels": old.labels}
            out[eid] = Home.entry(known)
        return out

    def _states(self) -> None:
        """How everything is to begin with, and how much of that is known."""
        states, now, own = self.hass.states, dt_util.utcnow(), {k: v and self.said(k) for k, v in (self.play.get("states") or {}).items()}
        for k, st in self.home.states.items():
            if k not in self.gone:
                states.put(st)
        for k, left in self.home.left.items():
            if k not in own and k not in self.gone:
                self.rec.begins(k, left)
        for k, v in own.items():
            if v is None:
                states.drop(k)
            else:
                states.put(begins_as(self.rec, self.home, k, v, now))
        self.began = dict(states._states_data)  # noqa: SLF001

    # ---- what these configs need of it
    def _domains(self) -> set[str]:
        """The kinds of thing they name, call or start on; all there are, where one is found out only as it runs."""
        named = {m[1] for m in calls.WORD.finditer(self.text)}
        if '"homeassistant.' in self.text or "area_id" in self.text or "label_id" in self.text or "floor_id" in self.text or "device_id" in self.text or '"{{' in self.text or '"{%' in self.text or self.home.scenes or self.play.get("scenes"):
            named |= {k.partition(".")[0] for k in self.began}
        return named

    async def set_up(self) -> None:
        """All of it, up to the moment before anything happens."""
        await self._core()
        hass, rec = self.hass, self.rec
        self._registries()
        self._states()
        rec.names_of, rec.items = self.keys, self.items
        rec.hass, rec.script_of, rec.kinds = hass, lambda name: self.keys.get(f"script.{name}", f"script.{name}"), {*KINDS, *HELPERS, "timer", "scene"}
        await async_setup_component(hass, "homeassistant", {})
        for svc in calls.HELD:
            calls.stand_in(hass, rec, "homeassistant", svc)
        named = self._domains()
        things = hass.data.setdefault(DATA_DOMAIN_ENTITIES, {})
        confs = self.feeds.confs
        await feeds.sky(self, named)
        if named & {"zone", "person", "device_tracker"}:
            await self.part("zone", feeds.zones(self), feeds.where(self))
        self.feeds.clear()
        # (each is handed all of it, as at home: one that wants another, a thermostat its switches, has that set up with what there is of it)
        kinds, told = sorted((named & {*KINDS, *HELPERS}) | (confs.keys() - {"template"})), {k: v for k, v in confs.items() if k != "template"}
        lazy = [domain for domain in kinds if domain in KINDS or domain in HELPERS]
        things.update({domain: Things(hass, domain) for domain in lazy})
        for domain in kinds:
            if not await self._kind(domain, told):
                things.pop(domain, None)
            elif domain in lazy:
                things[domain].platform = hass.data[DATA_INSTANCES][domain]._platforms[domain]  # noqa: SLF001
        # (the home's own light profiles; Home Assistant's come with it)
        if (own := self.home.profiles) and (all_ := hass.data.get("light_profiles")) is not None:
            all_.data = {x[0]: light.Profile(*x) for x in own}
        if "template" in confs:
            await self._kind("template", {"template": confs["template"]})
        await self.feeds.made()
        await hass.loop.still()
        self.feeds.back()
        # (one that is running ends by itself)
        if "timer" in things:
            for eid in hass.states.async_entity_ids("timer"):
                if hass.states.bare(eid).state == "active":
                    things["timer"].make(eid)
        await feeds.outside(self, named)
        if "mqtt" in named or '"mqtt"' in self.text or any(((d or {}).get("rule") or {}).get("kind") == "mqtt" for d in (self.play.get("derived") or {}).values()):
            await self.part("mqtt", mqtt.set_up(self), {e: {"entities": [mqtt.ANY]} for e, d in (self.play.get("derived") or {}).items() if ((d or {}).get("rule") or {}).get("kind") == "mqtt"})
        await self._scripts()
        await self._automations()
        self._stand_ins()
        rec.hears = lambda entity_id, keys: triggers.hears(self, entity_id, keys)
        hass.states.moved = self.feeds.moved
        hass.states.listens = lambda entity_id: triggers.listens(hass, entity_id)

    async def part(self, what: str, made: Awaitable[None], goes: Mapping[str, Mapping[str, Any]]) -> None:
        """A part of the home, set up. Where the Home Assistant installed does something of it another way than this knows, that isn't the end of the
        scenario: it is said, what was to follow is as the home has it, and isn't known once what it goes by has moved (goes: what each goes by)."""
        try:
            await made
        except Exception as err:  # noqa: BLE001
            self.without[what] = f"{type(err).__name__}: {err}"
            for eid, by in goes.items():
                if self.hass.states.bare(eid) is None and eid in self.began:
                    self.hass.states.put(self.began[eid])
                self.feeds.goes_by(eid, by)

    async def _kind(self, domain: str, config: dict[str, Any]) -> bool:
        why = ""
        try:
            if await async_setup_component(self.hass, domain, config):
                return True
        except Exception as err:  # noqa: BLE001 (whatever a version of it stumbles over here: the rest is played without it)
            why = f"{type(err).__name__}: {err}"
        self.without[domain] = why
        return False

    def worked_out(self, ids: Iterable[str]) -> None:
        """These begin as Home Assistant has just made them here."""
        states = self.hass.states
        for eid in ids:
            if (now := states.bare(eid)) is None:
                continue
            states.told[eid] = (now.state, dict(now.attributes))
            was = self.began.get(eid)
            st = State(eid, now.state, {**(was.attributes if was is not None else {}), **now.attributes}, now.last_changed, now.last_reported, now.last_updated, now.context, False)
            states.put(st)
            self.began[eid] = self.worked[eid] = st

    def _as_it_was(self, ids: Iterable[str]) -> None:
        """What Home Assistant has just set up says how it is; how the home had it stands."""
        states = self.hass.states
        for eid in ids:
            st, now = self.began.get(eid), states.bare(eid)
            if now is None:
                continue
            states.told[eid] = (now.state, dict(now.attributes))
            if st is not None:
                states.put(st)

    async def _made(self, domain: str, config: Any, ids: Iterable[str]) -> None:
        ids = list(ids)
        for eid in ids:
            self.hass.states.drop(eid)
        # (which of these it has is asked when it is done: _taken)
        if not await async_setup_component(self.hass, domain, {domain: config}) and domain not in ("automation", "script"):
            raise RuntimeError(f"{domain} could not be set up")
        self._as_it_was(ids)
        for eid in ids:
            if self.hass.states.bare(eid) is None and eid in self.began:
                self.hass.states.put(self.began[eid])

    async def _scripts(self) -> None:
        cfgs = {}
        for eid, cfg in self.items.items():
            if eid.startswith("script."):
                key = next(k for k, v in self.keys.items() if v == eid and k.startswith("script.")).partition(".")[2]
                cfgs[slugify(key)] = {k: v for k, v in cfg.items() if k != "id"}
                self.keys.setdefault(f"script.{slugify(key)}", eid)
        if cfgs or "script" in self._domains():
            await self._made("script", cfgs, [e for e in self.items if e.startswith("script.")])
            self._taken("script")

    async def _automations(self) -> None:
        autos = [(eid, cfg) for eid, cfg in self.items.items() if eid.startswith("automation.")]
        # (whichever has been on for longest is told of things first)
        if all((st := self.began.get(eid)) is not None and CHANGED not in self.rec.times.get(eid, {}) for eid, _ in autos):
            autos.sort(key=lambda x: self.began[x[0]].last_changed)
        uid = {v: k.partition(".")[2] for k, v in self.keys.items() if k.startswith("automation.")}
        # (one that was off is off, whatever its config says of a start; and one whose alias another has is told apart by its id)
        cfgs = [{"alias": eid.partition(".")[2], **{k: v for k, v in cfg.items() if k != "initial_state"}, "id": uid[eid]} for eid, cfg in autos]
        await self._made("automation", cfgs, [eid for eid, _ in autos])
        self._taken("automation")

    def _taken(self, domain: str) -> None:
        """Which of them Home Assistant has, now that it was given them, and why it hasn't the others."""
        comp = self.hass.data[DATA_INSTANCES].get(domain)
        for eid in self.items:
            if not eid.startswith(domain + "."):
                continue
            ent = comp.get_entity(eid) if comp else None
            if ent is None:
                self.broken[eid] = next((why for said, why in self.rec.stumbled if eid in said), "")
            elif type(ent).__name__.startswith("Unavailable"):
                self.broken[eid] = str(getattr(ent, "_validation_error", "") or "")
            if eid in self.broken:
                self.unfollowed.setdefault(eid, [])

    def _stand_ins(self) -> None:
        services = self.hass.services
        for dom, all_ in self.home.services.items():
            for svc in all_:
                if not services.has_service(dom, svc) and f"{dom}.{svc}" not in self.gone:
                    calls.stand_in(self.hass, self.rec, dom, svc)
        # (one that would read the home's files again)
        for dom, all_ in services.async_services_internal().items():
            if "reload" in all_:
                calls.stand_in(self.hass, self.rec, dom, "reload")

    def tells(self, eid: str) -> None:
        ent = self.hass.data[DATA_INSTANCES].get(eid.partition(".")[0])
        if ent is not None and (e := ent.get_entity(eid)) is not None:
            self.hass.states.told[eid] = _tells(e)
