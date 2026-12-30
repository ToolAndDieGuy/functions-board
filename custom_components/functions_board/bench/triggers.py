"""What starts things on the bench (0.39.0b16). Home Assistant's own triggers and conditions, wherever they go by its states, its events and the
time; a door the person knocks on, for what only comes from elsewhere: a remote's button, a calendar, Home Assistant starting.

A door holds what Home Assistant handed it to call, as the integration's own would, and calls it when the person says it happened. Which one a
trigger gets is read from the integration's manifest, so a kind of trigger Home Assistant adds is its own here without a word."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from functools import partial
import itertools
import json
from typing import Any

from homeassistant.components import automation, device_automation
from homeassistant.core import Context, Event, HassJob, HomeAssistant, State, callback, is_callback
from homeassistant.exceptions import HomeAssistantError, TemplateError
from homeassistant.helpers import condition, config_validation as cv, event, script, target as target_helper, trigger
from homeassistant.helpers.template import Template, render_complex, result_as_boolean
from homeassistant.helpers.trace import trace_id_cv
from homeassistant.loader import async_get_integration

from .clock import Clock
from .record import ATTACH, CAUSE, QUIET, Ask, Record, covers
from .unsure import CHANGED, UPDATED, Unsure

# what goes by nothing but Home Assistant's own states, events and time
OWN_TYPES = {"entity", "system", "helper", "service"}
# ... and these, whose integration wants more than is here, and whose trigger doesn't (what they are on is in feeds.py and mqtt.py)
OWN_TOO = {"conversation", "mqtt", "webhook"}
# ... but not these: what they go by isn't here
DOORS = {"calendar", "todo"}
_N = itertools.count(1)
NOBODY_KNOWS = "…"
# what an integration's own device trigger says of itself, and not of what sets it off
SAYS = {"trigger", "platform", "id", "enabled", "for", "variables", "metadata", "alias"}


async def is_own(hass: HomeAssistant, domain: str) -> bool:
    if domain in OWN_TOO:
        return True
    if domain in DOORS:
        return False
    try:
        it = await async_get_integration(hass, domain)
    except Exception:  # noqa: BLE001 - one of the home's own, which isn't here
        return False
    if not it.is_built_in or it.integration_type not in OWN_TYPES:
        return False
    if it.requirements and it.integration_type == "entity":
        # (a kind of entity goes by its states, whatever its integration wants for the rest: a voice satellite. Where that isn't installed it can't be loaded)
        try:
            await it.async_get_platforms(it.platforms_exists(("trigger", "condition")))
        except ImportError:
            return False
        return True
    return not it.requirements


class Attached:
    """A trigger platform of Home Assistant's, and whose trigger is being listened for told to all it sets up."""

    def __init__(self, platform: Any, kind: str) -> None:
        self._platform, self._kind = platform, kind

    def __getattr__(self, name: str) -> Any:
        return getattr(self._platform, name)

    async def async_attach_trigger(self, hass: HomeAssistant, config: Any, action: Any, trigger_info: Any) -> Any:
        ATTACH.set((ATTACH.get() or (None, None))[:1] + (config,))
        return await self._platform.async_attach_trigger(hass, config, action, trigger_info)


class Door:
    """A trigger of something that isn't here."""

    TRIGGER_SCHEMA = staticmethod(cv.TRIGGER_BASE_SCHEMA.extend({str: object}))

    def __init__(self, kind: str) -> None:
        self.kind = kind

    async def async_attach_trigger(self, hass: HomeAssistant, config: Any, action: Any, trigger_info: Any) -> Callable[[], None]:
        doors, n = hass.data["bench"].doors, next(_N)
        doors[n] = (self.kind, config, HassJob(action), trigger_info["trigger_data"])
        who = (ATTACH.get() or (None,))[0]
        if self.kind not in ("homeassistant", "calendar", "device") and isinstance(who, str):
            hass.data["bench"].unfollowed.setdefault(who, []).append(self.kind)
        return lambda: doors.pop(n, None)


class HomeDoor(Door):
    """Home Assistant starting, or stopping: here it does neither."""

    async def async_validate_trigger_config(self, hass: HomeAssistant, config: Any) -> Any:
        return await _LEGACY_HOME(hass, config)


class NoDevice:
    """A device's own trigger, condition or action, of an integration that isn't here."""

    TRIGGER_SCHEMA = staticmethod(device_automation.DEVICE_TRIGGER_BASE_SCHEMA.extend({str: object}))
    CONDITION_SCHEMA = staticmethod(cv.DEVICE_CONDITION_BASE_SCHEMA.extend({str: object}))
    ACTION_SCHEMA = staticmethod(cv.DEVICE_ACTION_BASE_SCHEMA.extend({str: object}))

    def __init__(self, domain: str) -> None:
        self.domain = domain

    async def async_attach_trigger(self, hass: HomeAssistant, config: Any, action: Any, trigger_info: Any) -> Any:
        from . import mqtt, zwave  # noqa: PLC0415

        attach = {"mqtt": mqtt.attach_device, "zwave_js": zwave.attach_device}.get(self.domain)
        if attach is not None and (got := await attach(hass, config, action, trigger_info)) is not None:
            return got
        return await Door("device").async_attach_trigger(hass, config, action, trigger_info)

    def async_condition_from_config(self, hass: HomeAssistant, config: Any) -> Callable[..., bool]:
        def ask(_: Any, variables: Any = None) -> bool:
            return hass.data["bench"].ask("cond", _bare(config))

        return ask

    async def async_call_action_from_config(self, hass: HomeAssistant, config: Any, variables: Any, context: Any) -> None:
        rec, run = Record.now, Record.now.run_now() if Record.now else None
        if rec is not None:
            line = rec.add("call", run.key if run else None, cause=run.cause if run else CAUSE.get(), dev=_bare(config), ents=[f"device:{config['device_id']}"], unknown=True, gap="action")
            for e in target_helper.async_extract_referenced_entity_ids(hass, target_helper.TargetSelection({"device_id": [config["device_id"]]})).indirectly_referenced:
                if hass.states.bare(e) is not None:
                    token = CAUSE.set(line)
                    rec.blur(e, ["", "*"], silent=True)
                    CAUSE.reset(token)


class NoCondition:
    """A condition of an integration that isn't here: the person says."""

    CONDITION_SCHEMA = staticmethod(cv.CONDITION_BASE_SCHEMA_ANY if hasattr(cv, "CONDITION_BASE_SCHEMA_ANY") else lambda c: c)

    def __init__(self, domain: str) -> None:
        self.domain = domain

    async def async_get_conditions(self, hass: HomeAssistant) -> Any:
        class Asked(condition.Condition):
            _conf: Any = None

            @classmethod
            async def async_validate_complete_config(cls, hass: HomeAssistant, complete_config: Any) -> Any:
                return {**complete_config, "options": dict(complete_config)}

            @classmethod
            async def async_validate_config(cls, hass: HomeAssistant, config: Any) -> Any:
                return config

            def __init__(self, hass: HomeAssistant, config: Any) -> None:
                super().__init__(hass, config)
                self._conf = config.options

            def _async_check(self, *_: Any, **__: Any) -> bool:
                return hass.data["bench"].ask("cond", _bare(self._conf))

        class Any_(dict):
            def get(self, key: Any, default: Any = None) -> Any:
                return Asked

            __getitem__ = get

        return Any_()


def _bare(config: Any) -> Any:
    from .record import plain  # noqa: PLC0415

    return plain(_text(config))


def _text(value: Any) -> Any:
    """A config as it was written, its templates as text."""
    if isinstance(value, Template):
        return value.template
    if isinstance(value, Mapping):
        return {str(k): _text(v) for k, v in value.items()}
    return [_text(v) for v in value] if isinstance(value, (list, tuple, set)) else value


_LEGACY_HOME: Any = None


def install() -> None:
    """In place of how Home Assistant finds what a trigger is. Once, in the bench's process."""
    global _LEGACY_HOME  # noqa: PLW0603
    from homeassistant.components.homeassistant import trigger as home_trigger  # noqa: PLC0415

    _LEGACY_HOME = home_trigger.async_validate_trigger_config
    own_trigger, own_condition, own_device = trigger._async_get_trigger_platform, condition._async_get_condition_platform, device_automation.async_get_device_automation_platform  # noqa: SLF001
    begin, attach_cls, wait_for = trigger.async_initialize_triggers, trigger._async_attach_trigger_cls, event.async_track_template  # noqa: SLF001

    async def trigger_platform(hass: HomeAssistant, key: str) -> Any:
        domain, _, name = key.partition(".")
        if not name and domain == "homeassistant":
            return domain, HomeDoor(domain)
        if domain != "zwave_js" and domain not in trigger._PLATFORM_ALIASES and not await is_own(hass, domain):  # noqa: SLF001
            return domain, Door(key)
        if domain == "zwave_js":
            return domain, Door(key)
        domain, platform = await own_trigger(hass, key)
        return domain, Attached(platform, key)

    async def condition_platform(hass: HomeAssistant, key: str) -> Any:
        domain = key.partition(".")[0]
        if domain not in condition._PLATFORM_ALIASES and not await is_own(hass, domain):  # noqa: SLF001
            return domain, NoCondition(domain)
        return await own_condition(hass, key)

    async def device_platform(hass: HomeAssistant, domain: str, kind: Any) -> Any:
        if domain not in ("mqtt",) and await is_own(hass, domain):
            return await own_device(hass, domain, kind)
        return NoDevice(domain)

    async def listen(hass: HomeAssistant, trigger_config: Any, action: Any, domain: str, name: str, log_cb: Any, *args: Any, **kwargs: Any) -> Any:
        stage, rec = hass.data.get("bench"), Record.now
        run = rec.run_now() if rec is not None and rec.on else None
        ent = getattr(getattr(action, "func", action), "__self__", None)
        who = run if run is not None else getattr(ent, "entity_id", None)
        if stage is not None and run is None and who is None:
            who = stage.keys.get(f"{domain}.{name}")
        token = ATTACH.set((who, None))
        try:
            remove = await begin(hass, trigger_config, action, domain, name, log_cb, *args, **kwargs)
        finally:
            ATTACH.reset(token)
        if remove is None or stage is None:
            return remove
        variables = args[1] if len(args) > 1 else kwargs.get("variables")
        n = next(_N)
        on = stage.listening[n] = [(conf, variables) for conf in trigger_config if conf.get("enabled", True) is not False]
        if run is None and isinstance(who, str):
            stage.held += [(who, conf, variables) for conf, variables in on if _for(conf)]

        def off() -> None:
            stage.listening.pop(n, None)
            remove()

        return off

    async def attach(hass: HomeAssistant, cls: Any, key: str, conf: Any, *args: Any) -> Any:
        hass.data["bench"].classes[key] = cls
        ATTACH.set((ATTACH.get() or (None, None))[:1] + (conf,))
        return await attach_cls(hass, cls, key, conf, *args)

    def wait(hass: HomeAssistant, template: Any, action: Any, variables: Any = None) -> Any:
        remove, stage = wait_for(hass, template, action, variables), hass.data.get("bench")
        if stage is None:
            return remove
        n = next(_N)
        stage.listening[n] = [({"platform": "template", "value_template": template}, variables)]

        def off() -> None:
            stage.listening.pop(n, None)
            remove()

        return off

    trigger._async_get_trigger_platform, condition._async_get_condition_platform, trigger._async_attach_trigger_cls = trigger_platform, condition_platform, attach  # noqa: SLF001
    _whose()
    for mod in (trigger, script, automation, getattr(automation, "entity", None)):
        if hasattr(mod, "async_initialize_triggers"):
            mod.async_initialize_triggers = listen
    script.async_track_template = wait
    device_automation.async_get_device_automation_platform = device_platform
    for name in ("helpers", "trigger", "condition", "action"):
        mod = __import__(f"homeassistant.components.device_automation.{name}", fromlist=["_"])
        if hasattr(mod, "async_get_device_automation_platform"):
            mod.async_get_device_automation_platform = device_platform
    _any_device()


def _whose() -> None:
    """What a trigger is told of is done in its own name, not in that of whatever made the change: a time it then waits out is its own."""

    def mine(action: Any) -> Any:
        at = ATTACH.get()
        if at is None or not is_callback(action):
            return action

        @callback
        def told(*args: Any) -> Any:
            a, b = ATTACH.set(at), trace_id_cv.set(None)
            try:
                return action(*args)
            finally:
                trace_id_cv.reset(b)
                ATTACH.reset(a)

        return told

    track, begin = event._async_track_state_change_event, event.TrackTemplateResultInfo.__init__  # noqa: SLF001

    def tracked(hass: HomeAssistant, ids: Any, action: Any, job_type: Any) -> Any:
        told, at, stage = mine(action), ATTACH.get(), hass.data.get("bench")
        if stage is not None and Clock.starting and at is not None and at[1] is not None and _for(at[1]):
            stage.told[id(at[1])] = (list(ids), told)
        return track(hass, ids, told, job_type)

    event._async_track_state_change_event = tracked  # noqa: SLF001
    event.TrackTemplateResultInfo.__init__ = lambda self, hass, templates, action, *args, **kwargs: begin(self, hass, templates, mine(action), *args, **kwargs)


def _any_device() -> None:
    """A device's own trigger is taken for an integration that isn't here: Home Assistant asks for its config entry first, and here there is
    none."""
    from homeassistant.components.device_automation import helpers  # noqa: PLC0415

    own = helpers.async_validate_device_automation_config
    kinds = {device_automation.DeviceAutomationType.TRIGGER: "TRIGGER_SCHEMA", device_automation.DeviceAutomationType.CONDITION: "CONDITION_SCHEMA", device_automation.DeviceAutomationType.ACTION: "ACTION_SCHEMA"}

    async def validate(hass: HomeAssistant, config: Any, schema: Any, kind: Any) -> Any:
        domain = config.get("domain")
        if isinstance(domain, str) and (domain in ("mqtt",) or not await is_own(hass, domain)):
            return getattr(NoDevice, kinds[kind])(schema(config))
        return await own(hass, config, schema, kind)

    for name in ("helpers", "trigger", "condition", "action"):
        mod = __import__(f"homeassistant.components.device_automation.{name}", fromlist=["_"])
        if hasattr(mod, "async_validate_device_automation_config"):
            mod.async_validate_device_automation_config = validate


# ---- what was counting already
def _for(conf: Mapping[str, Any]) -> Any:
    """For how long it has to have been so. (One with a class of its own has its settings under options.)"""
    return conf.get("for") or (conf.get("options") or {}).get("for")


def _period(hass: HomeAssistant, conf: Mapping[str, Any], variables: Any) -> float:
    """... in seconds, as Home Assistant works it out; 0: it can't be."""
    try:
        return float(cv.positive_time_period(render_complex(_for(conf), dict(variables or {}))).total_seconds())
    except Exception:  # noqa: BLE001 - a template that goes by what the trigger will say: it says so when it does
        return 0


def counting(stage: Any) -> None:
    """A trigger that waits for something to have been so for a while may have been waiting when the scenario begins: a door open since three minutes, one
    that is told of after five. Home Assistant's own trigger is told of the change as it was then, and counts on from there. That takes since when it was
    so, and what it was before where the trigger asks for that; where these aren't known it doesn't count, and whoever looks is told that it may at home."""
    hass, rec, now, loop = stage.hass, stage.rec, Clock.now, stage.hass.loop

    def later(at: float, who: str, conf: Any, eid: str, so: Callable[[], bool], doubt: bool) -> None:
        def due() -> None:
            if quietly(so):
                rec.add("note", who, cause=None, code="counting", ent=eid, sec=round(quietly(lambda: _period(hass, conf, None))) or None)
                if doubt:
                    rec.went_by(eid, {CHANGED})

        loop.call_at(at, due)

    for who, conf, variables in stage.held:
        kind, (ids, told) = conf["platform"], stage.told.get(id(conf), ((), None))
        if (for_ := quietly(lambda conf=conf, variables=variables: _period(hass, conf, variables))) <= 0:
            continue
        if kind == "template":
            so, ago, eid = _so_template(hass, conf, variables, now)
            if ago < for_ and quietly(so):
                later(now + 0.001, who, conf, eid or who, so, False)
            continue
        for eid in ids:
            if (st := hass.states.bare(eid)) is None:
                continue
            opts, times = {**conf, **(conf.get("options") or {})}, rec.times.get(eid, {})
            # (a number has been in its range for as long as it has been this one, and maybe longer)
            whole = kind == "state" and not opts.get("attribute")
            ago = 0.0 if (CHANGED if whole else UPDATED) in times else now - (st.last_changed if whole else st.last_updated).timestamp()
            same = lambda eid=eid, was=st: (at := hass.states.bare(eid)) is not None and at.state == was.state and at.last_changed == was.last_changed  # noqa: E731
            if ago >= for_:
                continue
            if kind == "numeric_state":
                so = partial(_so_number, hass, conf, variables, eid)
                if quietly(so):
                    later(now + 0.001, who, conf, eid, so, False)
                continue
            exact = whole and CHANGED not in times and all(conf.get(k) is None for k in ("from", "not_from"))
            # it is told of the change as when it was, and all it does then is count. (What it was then is nobody's to know: a run that goes by it is noted)
            Clock.now, counts = now - ago, False

            def note(_: str | None, eid: str = eid) -> None:
                if counts:
                    rec.lean(eid, CHANGED)

            try:
                n = {id(h) for h in loop._scheduled}  # noqa: SLF001
                for was in _before(st, conf):
                    ev = Event("state_changed", {"entity_id": eid, "old_state": Unsure.of(was, note, lambda _: True), "new_state": st}, time_fired_timestamp=Clock.now, context=st.context)
                    # (as itself: what comes of it, once it is time, is read as anything is)
                    told(ev)
                    if made := [h for h in loop._scheduled if id(h) not in n and not h.cancelled()]:  # noqa: SLF001
                        break
            finally:
                Clock.now, counts = now, True
            if not made:
                continue
            hass.states.get(eid)  # (it hangs on this one, and on what says for how long)
            _period(hass, conf, variables)
            if not exact:
                for h in made:
                    h.cancel()
                known = whole and CHANGED not in times
                later(now - ago + for_ if known else now + 0.001, who, conf, eid, same, known)


def quietly(do: Callable[[], Any]) -> Any:
    """Asked without anything going by it."""
    token = QUIET.set(True)
    try:
        return do()
    finally:
        QUIET.reset(token)


def _before(st: State, conf: Mapping[str, Any]) -> list[State]:
    """What it may have been before it was this, as one that nobody knows: any the trigger takes for another. Its own name for that is no state's."""
    was = lambda state, attrs=None: State(st.entity_id, state, attrs or {}, validate_entity_id=False)  # noqa: E731
    if conf["platform"] == "state":
        named = conf.get("from")
        attr = conf.get("attribute")
        value = (named[0] if isinstance(named, list) else named) if named not in (None, "*") else NOBODY_KNOWS
        return [was(st.state, {attr: value}) if attr else was(value)]
    far = [{k: v for k in st.attributes} for v in (None, -1e9, 1e9)]
    return [was(NOBODY_KNOWS), was("-1000000000"), was("1000000000"), *(was(st.state, a) for a in far)]


def _so_number(hass: HomeAssistant, conf: Mapping[str, Any], variables: Any, eid: str) -> bool:
    try:
        return bool(condition.async_numeric_state(hass, eid, conf.get("below"), conf.get("above"), conf.get("value_template"), {**dict(variables or {}), "trigger": {"platform": "numeric_state", "entity_id": eid}}, conf.get("attribute")))
    except HomeAssistantError:
        return False


def _so_template(hass: HomeAssistant, conf: Mapping[str, Any], variables: Any, now: float) -> tuple[Callable[[], bool], float, str | None]:
    """Whether it comes out true; for how long nothing it reads has been another; and which of those was last."""
    tpl = conf["value_template"]

    def so() -> bool:
        try:
            return bool(result_as_boolean(tpl.async_render(variables)))
        except TemplateError:
            return False

    info = quietly(lambda: tpl.async_render_to_info(variables))
    if info.all_states or info.all_states_lifecycle or info.domains or info.domains_lifecycle or info.has_time:
        return so, 0, next(iter(sorted(info.entities)), None)
    last = max(((0.0 if UPDATED in Record.now.times.get(e, {}) else st.last_updated.timestamp() - now, e) for e in info.entities if (st := hass.states.bare(e)) is not None), default=(-float("inf"), None))
    return so, -last[0], last[1]


# ---- the person at a door
def knock(stage: Any, kind: str | None, hit: Callable[[str, Any], Any]) -> int:
    """This happened: every trigger it is one for is told, with what `hit` gives (None: not this one)."""
    n = 0
    for what, conf, job, data in list(stage.doors.values()):
        if kind is not None and what != kind:
            continue
        if (gives := hit(what, conf)) is None:
            continue
        n += 1
        stage.hass.async_run_hass_job(job, {"trigger": {**data, "platform": conf.get("platform", what), **gives}}, Context())
    return n


def same_press(conf: Any, pick: Mapping[str, Any]) -> bool:
    """Is what was pressed what this waits for? Each setting the trigger has is the pressed one's; one it doesn't have is any."""
    own = {k: v for k, v in _bare(conf).items() if k not in SAYS}
    if conf.get("platform") != "device":
        return own == {k: v for k, v in pick.items() if k not in SAYS}
    return all(k in pick and (_like(v) == _like(pick[k])) for k, v in own.items())


def _like(value: Any) -> str:
    return json.dumps(value, sort_keys=True, default=str) if isinstance(value, (dict, list)) else str(value).lower() if isinstance(value, bool) else str(value)


# ---- who listens
def listens(hass: HomeAssistant, entity_id: str) -> bool:
    data = hass.data.get(event._TRACK_STATE_CHANGE_DATA)  # noqa: SLF001
    return bool(data and data.callbacks.get(entity_id))


def _hears_template(hass: HomeAssistant, tpl: Any, variables: Any, entity_id: str) -> None:
    """Rendered as it would be were it told: what of it isn't known, and the template reads, is noted by the reading (record.py)."""
    try:
        t = tpl if isinstance(tpl, Template) else Template(str(tpl), hass)
        t.async_render_to_info(variables)
    except Exception:  # noqa: BLE001 - one that can't be rendered now waits for nothing
        return


def hears(stage: Any, entity_id: str, keys: list[str]) -> set[str]:
    """Of these parts of it, the ones something would have started on, or gone on by, had it been told."""
    hass, out, domain = stage.hass, set(), entity_id.partition(".")[0]
    hit = lambda attr: {k for k in keys if covers(k, attr)}  # noqa: E731
    for confs in list(stage.listening.values()):
        for conf, variables in confs:
            kind = conf["platform"]
            named = conf.get("entity_id") or ()
            named = [named] if isinstance(named, str) else named
            if kind == "template":
                _hears_template(hass, conf["value_template"], variables, entity_id)
            elif kind in stage.classes:
                spec = (getattr(stage.classes[kind], "_domain_specs", None) or {}).get(domain)
                if (sel := conf.get("target")) and entity_id in target_helper.async_extract_referenced_entity_ids(hass, target_helper.TargetSelection(sel)).referenced | target_helper.async_extract_referenced_entity_ids(hass, target_helper.TargetSelection(sel)).indirectly_referenced:
                    out |= hit(spec.value_source or "") if spec is not None else set(keys)
            elif entity_id not in named:
                continue
            elif kind == "numeric_state" and conf.get("value_template"):
                _hears_template(hass, conf["value_template"], {**dict(variables or {}), "state": hass.states.get(entity_id)}, entity_id)
            elif kind == "state" and not any(k in conf and conf[k] is not None for k in ("from", "to", "not_from", "not_to", "attribute")):
                out |= set(keys)
            else:
                out |= hit(str(conf["attribute"]) if kind in ("state", "numeric_state") and conf.get("attribute") else "")
    stage.follows(entity_id, keys)
    return out


def ask(stage: Any, kind: str, what: Any) -> bool:
    """Something only the person can say. Answered already, or everything stops here until it is."""
    key = f"{kind}:{json.dumps(what, sort_keys=True, default=str)}"
    n = stage.asked[key] = stage.asked.get(key, 0) + 1
    if (at := f"{key}#{n}") in stage.answers:
        rec, run = Record.now, Record.now.run_now()
        rec.add("ask", run.key if run else None, cause=run.cause if run else None, what=what, of=kind, answer=stage.answers[at])
        return bool(stage.answers[at])
    raise Ask(at, kind, what)
