"""What happens on the bench, written down as it happens (0.39.0b16).

Nothing here works anything out: Home Assistant does what it does, and tells of it by its own traces, its own bus and its own contexts. This
writes one line for each thing, in the order it was, and for each what it came of: a contextvar holds the line being acted on, and Python
hands it on by itself to all that is started from there, a timer set now and due in an hour included.

What is read is written down too, by the state machine itself: of which entity, whether it was still as the home had it, and whether what
was read is something nobody here can know (Dim). So nobody has to think of asking."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Iterator, Mapping
import contextlib
import copy
from contextvars import ContextVar
import json
import logging
import re
from typing import Any

from homeassistant.components.trace.models import ActionTrace
from homeassistant import core
from homeassistant.core import EventBus, ServiceRegistry, State, StateMachine
from homeassistant.exceptions import ConditionError, HomeAssistantError
from homeassistant.helpers.script import _HaltScript, _ScriptRun
from homeassistant.helpers.template import TemplateEnvironment
from homeassistant.helpers.template.extensions.state import StateExtension
from homeassistant.helpers.template.states import TemplateStateBase
from homeassistant.helpers.trace import TraceElement, trace_id_cv, trace_path_get
from jinja2.runtime import Context, missing

from .clock import Clock
from .turns import Telling
from .unsure import CHANGED, DOING, HELD, MORE, NEVER, REPORTED, SOMEONE, TIMES, UPDATED, WHICH, Unsure, Watched, Whose

# the line all that is done now comes of; who does it, where that is the person; and whose triggers are being listened for
CAUSE: ContextVar[int | None] = ContextVar("bench_cause", default=None)
# the automation being started by a call of which nobody knows what it handed over
UNSAID: ContextVar[str | None] = ContextVar("bench_unsaid", default=None)
WHO: ContextVar[str | None] = ContextVar("bench_who", default=None)
# the group that is working out what it comes to from its members, now
READER: ContextVar[str | None] = ContextVar("bench_reader", default=None)
ATTACH: ContextVar[Any] = ContextVar("bench_attach", default=None)
# whose run is calling a script, before the scenario began
CALLER: ContextVar[Any] = ContextVar("bench_caller", default=None)
# nothing goes by what is read now (it is being written down, or handed on)
QUIET: ContextVar[bool] = ContextVar("bench_quiet", default=False)
SCOPE: ContextVar[Any] = ContextVar("bench_scope", default=None)  # the list of steps being gone through: Home Assistant's own run of it

# as many steps as one thing may set off (one the person does, a time that comes) before it is taken to go round for ever; and as many as all that
# comes in one stretch of time may
LIMIT, ALL = 2000, 40000
VARS_MAX = 20000
# Home Assistant's own, which no function goes by unless it names them
OWN_EVENTS = {
    "state_changed", "state_reported", "call_service", "automation_triggered", "script_started", "service_registered", "service_removed",
    "component_loaded", "core_config_updated", "homeassistant_start", "homeassistant_started", "homeassistant_stop", "homeassistant_final_write",
    "homeassistant_close", "automation_reloaded", "scene_reloaded", "logging_changed", "repairs_issue_registry_updated", "entity_registry_updated",
    "device_registry_updated", "area_registry_updated", "floor_registry_updated", "label_registry_updated", "category_registry_updated", "panels_updated",
    "timer.started", "timer.restarted", "timer.cancelled", "timer.finished", "timer.paused", "timer.changed", "counter.changed", "lovelace_updated", "themes_updated",
}
# a condition that is a step of its own, wherever one is asked; what it is made of is told with it
STEP = re.compile(r"^condition/\d+$|/choose/\d+/conditions/\d+$|/if/condition/\d+$|/(while|until)/\d+$")
LOOKED = re.compile(r"/entity_id/(\d+)$")
FIXED = {"friendly_name", "icon", "entity_picture", "device_class", "state_class", "unit_of_measurement", "supported_features", "supported_color_modes", "attribution",
         "options", "min", "max", "step", "min_temp", "max_temp", "min_humidity", "max_humidity", "target_temp_step", "percentage_step", "editable", "id", "assumed_state",
         "min_color_temp_kelvin", "max_color_temp_kelvin", "initial", "pattern", "restore", "has_date", "has_time", "code_format", "code_arm_required"}
# ... those of them that may be too long to have been kept (the rest are a word or a number, and one that isn't there isn't)
LONG = {"options", "entity_picture", "attribution", "pattern"}
LISTS = re.compile(r"(^|_)(modes|list|options|sources)$")


# what reading leaves behind (Record)
EVIDENCE = ("seen", "reads", "absent", "leaned", "unanswered", "since")
# ... and what else a scenario has set off
TRACKS = (*EVIDENCE, "at", "asked", "changed", "coming", "halted", "heard", "hangs", "lines", "reach", "sent", "spent", "steps", "stumbled", "unkept", "unknown")


class Halted(Exception):
    """This has gone round for longer than anything meant to."""


class Ask(Exception):
    """Something only the person can say (a device's own condition): what is asked."""


def who() -> str | None:
    """Who does this: the person, for the first thing they do; what comes of that is nobody's."""
    if (by := WHO.get()) is not None:
        WHO.set(None)
    return by


def covers(key: str, attr: str) -> bool:
    """Is this of an entity ('': its state) among what isn't known of it (key)?"""
    if key == MORE:  # (whoever knows which it had: handed)
        return False
    if key == "*":
        return attr != "" and attr not in FIXED and not LISTS.search(attr)
    return attr.startswith(key[:-1]) if key.endswith("*") else key == attr


def plain(value: Any, depth: int = 0) -> Any:
    """As JSON has it."""
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        return value if value == value and abs(value) != float("inf") else str(value)
    if isinstance(value, State):
        return {"entity_id": value.entity_id, "state": value.state, "attributes": plain(value.attributes, depth + 1), "last_changed": value.last_changed.isoformat(timespec="milliseconds"), "last_updated": value.last_updated.isoformat(timespec="milliseconds")}
    if hasattr(value, "event_type") and hasattr(value, "data"):
        return {"event_type": str(value.event_type), "data": plain(value.data, depth + 1)}
    if depth > 8:
        return str(value)
    if isinstance(value, Mapping):
        return {str(k): plain(v, depth + 1) for k, v in value.items()}
    if isinstance(value, (list, tuple, set, frozenset)):
        return [plain(v, depth + 1) for v in value]
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


class Run:
    """One run of an automation or a script, from when it was taken on."""

    __slots__ = ("acted", "by", "called", "cause", "cut", "error", "key", "names", "noted", "on", "over", "pace", "saw", "stop", "t0", "t1", "taken", "told", "trace", "triggered", "unsaid", "unsure", "vars", "waits", "went", "wrong")

    def __init__(self, key: str, trace: Any, cause: int | None) -> None:
        self.key, self.trace, self.cause, self.t0 = key, trace, cause, Clock.now
        self.t1: float | None = None  # when it was over
        self.told: Any = None  # what everybody was being told of as it began (turns.py)
        self.cut = False  # stopped from outside it, before it was over
        self.unsure: float = 0  # the step at which it last went by what isn't known, before the scenario began (underway.py)
        self.called = False  # ... and it had something done then, which took who knows how long
        self.triggered = self.acted = self.over = self.noted = self.on = self.taken = False
        self.waits: list[tuple[str, float | None, int | None]] = []  # what it waited for: until when, and how long
        self.saw: dict[str, dict[str, Any]] = {}  # a condition → what it looked at of each of its entities
        self.stop: tuple[str, bool] | None = None
        self.wrong: tuple[str, float] | None = None  # the condition last told of that couldn't be worked out: its place, and when
        self.error: BaseException | None = None
        self.vars: Mapping[str, Any] = {}
        # what a call may have handed it that nobody knows of: any name nothing here gives a value, and those its own config gives one, which a
        # call's comes before: name → whether that was noted. (None: all it was handed is known)
        self.unsaid: dict[str, bool] | None = None
        self.names: frozenset[str] | None = None  # ... only these: what else it was handed is told (None: any)
        # before the scenario began: how far it had come at home (underway.py: Pace), and the steps it has been at here: its place, when, and Home Assistant's own of it
        self.pace: Any = None
        self.by: tuple[Run, int, bool] | None = None  # ... and whose run called it, at which of its steps, and whether that waits for it
        self.went: list[tuple[str, float, TraceElement]] = []

    def scope(self) -> Mapping[str, Any]:
        """Its variables where it is now: all of them. (Home Assistant's trace leaves out what a wait came to and what an action answered.)"""
        at = SCOPE.get()
        return at._variables if at is not None and at.of is self else self.vars  # noqa: SLF001


class Record:
    """The lines, and what was gone by."""

    now: Record | None = None

    def __init__(self, full: bool, brief: bool, names: str) -> None:
        # full: with each run's variables; brief: what came of it, for whoever only asks that; names: all the configs as text, to know whether
        # anything names an event
        self.full, self.brief, self.names = full, brief, names
        self.log: list[dict[str, Any]] = []
        self.n = self.steps = 0
        self.root: list[int] = [0]  # a line → the one all of it came of
        self.spent: dict[int, int] = {}  # ... → how many steps that has set off
        self.seen: list[str] = []  # the entities read, in order
        self.at: dict[int, int] = {}  # a condition being asked → how many had been read by then
        self.on = self.halted = False
        self.runs: dict[str, Run] = {}
        self.lines: dict[int, int] = {}  # an event's data (its identity) → its line
        self.reach: dict[str, dict[str, list[bool]]] = {}  # item → the place in its config → [ever true, ever false] ([] of a step reached)
        self.absent: set[str] = set()  # what something read while there was no such entity
        self.reads: dict[str, bool] = {}  # an entity something read → whether it was still as the home had it
        self.changed: set[str] = set()
        self.dim: dict[str, set[str]] = {}  # what isn't known of an entity now
        self.sure: dict[str, set[str]] = {}  # ... but for these, which were set since
        # ... and since when it is so (unsure.py: TIMES) → somewhere from this moment on, or up to it (a number: seconds since 1970), or None: nobody can say
        self.times: dict[str, dict[str, float | None]] = {}
        self.before: tuple[str, Any] | None = None  # the entity that is being set → it as it was, for whoever is handed that
        self.was_dim: dict[str, set[str]] = {}
        self.leaned: dict[str, set[str]] = {}  # ... and something went by
        self.unanswered: set[str] = set()
        self.since: tuple[int, int] | None = None  # ... first after this line, at this moment: what is written down up to there is certain
        self.hangs: dict[str, set[str]] = {}  # an entity being stepped on from what isn't known of it (a toggle) → what isn't: whatever comes of it isn't either
        self.members: dict[str, list[str]] = {}  # a group → those it is worked out from, and from nothing else
        self.took: dict[str, set[str]] = {}  # ... → what it has read of them that isn't known, since it last said what it comes to
        self.coming: dict[str, list[str]] = {}  # what of an entity won't be known once it says what it says next
        self.hung: dict[str, set[str]] = {}  # what it was told by what it says now, and wasn't known before: whether that is a change isn't either
        self.unkept: dict[str, set[str]] = {}  # ... and what of a change that was recorded nobody wrote down: that it was one is known
        self.unknown: dict[str, list[str]] = {}  # ... and what of it wasn't, not told yet
        self.behave: dict[str, tuple[str, int]] = {}  # how a device answers a call: slowly, not at all, by going away
        self.answers: dict[str, Any] = {}  # ... and the answers on their way
        self.heard: set[str] = set()  # the ones something listens to, whose first change this was
        self.asked: set[str] = set()  # the areas, floors, labels and devices a call was for
        self.sent = False  # a message was sent on MQTT
        self.lost: dict[str, str] = {}  # what couldn't be set up here as it is at home, and why
        self.stumbled: list[tuple[str, str]] = []  # what Home Assistant logged as gone wrong in a way it has no word for: a fault of the bench's
        self.items: Mapping[str, Mapping[str, Any]] = {}  # the configs
        self.hears: Any = None  # (entity, what of it) → would anything have started on it?
        self.names_of: dict[str, str] = {}  # what Home Assistant's traces call an item → its entity
        # while what led up to the scenario is played (underway.py): nothing of it is written down, nobody is told what came of it, and what of it went by what
        # isn't known is its own to say
        self.led: Any = None
        self.turns: Any = None  # who is told first (turns.py)

    def start(self) -> None:
        """From here on it is written down."""
        self.log.clear()
        self.seen.clear()
        self.n, self.on, self.since = 0, True, None

    def anew(self) -> None:
        """Something else is done, or let happen: what goes round for ever is told by what comes of this."""
        self.steps, self.halted = 0, False
        self.spent.clear()

    # ---- lines
    def add(self, kind: str, key: str | None, **more: Any) -> int:
        if self.led is not None:
            if more.get("gap"):
                self.led.doubt()
            return 0
        self.n += 1
        e = {"id": self.n, "t": round(Clock.now * 1000), "kind": kind, "key": key, "cause": more.pop("cause", CAUSE.get()) or None}
        e.update((k, v) for k, v in more.items() if v is not None)
        self.log.append(e)
        self.root.append(self.root[e["cause"]] if e["cause"] else self.n)
        return self.n

    def snap(self, variables: Mapping[str, Any]) -> Any:
        """A run's variables as they are now, for whoever looks at the run step by step."""
        if not self.full:
            return None
        token = QUIET.set(True)
        try:
            out = {k: _short(plain(v)) for k, v in dict(variables).items() if k not in ("this", "context")}
        finally:
            QUIET.reset(token)
        return out if len(json.dumps(out)) <= VARS_MAX else {"…": True}

    def run_now(self) -> Run | None:
        at = trace_id_cv.get()
        return self.runs.get(at[1]) if at else None

    def beside(self, run: Run) -> None:
        """Taken on while another run of it is going: it waits its turn, where its mode says so. (Home Assistant's trace doesn't tell.)"""
        if (self.items.get(run.key) or {}).get("mode") == "queued" and any(r.key == run.key and r is not run and r.taken and not r.over for r in self.runs.values()):
            self.add("note", run.key, cause=run.cause, code="queued")

    def step(self, cause: int | None) -> None:
        of = self.root[cause or 0]
        n = self.spent[of] = self.spent.get(of, 0) + 1
        self.steps += 1
        if self.halted or n > LIMIT or self.steps > ALL:
            if not self.halted:
                self.halted = True
                self.add("note", None, cause=None, code="halted", n=n, gap="halted", warn=True)
            raise Halted

    def keep(self) -> dict[str, Any]:
        return {k: copy.deepcopy(getattr(self, k)) if k == "reach" else copy.copy(getattr(self, k)) for k in TRACKS}

    def back(self, kept: Mapping[str, Any]) -> None:
        """As it was then."""
        for k, v in kept.items():
            setattr(self, k, v)

    # ---- what isn't known
    @contextlib.contextmanager
    def aside(self) -> Iterator[Callable[[], bool]]:
        """What is read meanwhile is no part of the scenario: held apart, to say whether any of it isn't known, and let go of."""
        own, unsure = {k: getattr(self, k) for k in EVIDENCE}, False
        for k, v in own.items():
            setattr(self, k, None if k == "since" else type(v)())
        try:
            yield lambda: unsure
        finally:
            unsure = self.since is not None
            for k, v in own.items():
                setattr(self, k, v)

    def lean(self, entity_id: str, attr: str) -> None:
        if not self.on or QUIET.get():
            return
        if self.led is not None:
            self.led.doubt()
            return
        # (a group is no more known than what it is made of: that is said of the group, and it is no doubt until something goes by it)
        if (group := READER.get()) is None or group not in self.members or entity_id == group:
            self.went_by(entity_id, {attr})
            return
        self.took.setdefault(group, set()).add(attr)
        if not self.is_dim(group, attr):
            self.blur(group, [attr], silent=True)

    def worked_out(self, group: str) -> None:
        """A group has said what it comes to: as known as its members are."""
        took = self.took.pop(group, set()) | ({""} if any(self.is_dim(m, "") for m in self.members[group]) else set())
        if took:
            self.blur(group, took, silent=True)
        elif not any(self.dim.get(m) for m in self.members[group]):
            self.dim.pop(group, None)
            self.sure.pop(group, None)

    def went_by(self, entity_id: str, attrs: set[str]) -> None:
        if attrs:
            self.leaned.setdefault(entity_id, set()).update(attrs)
            self.doubt()

    def doubt(self) -> None:
        """Something goes by what isn't known, here for the first time: what comes after this may have come out otherwise."""
        if self.led is not None:
            self.led.doubt()
        elif self.since is None:
            self.since = (self.n, round(Clock.now * 1000))

    def begins(self, entity_id: str, left: Any = (), times: Mapping[str, float | None] | None = None) -> None:
        """How much is known of what it is to begin with. left: what of it whoever sent it couldn't send (MORE: and there may be more to it than anybody
        wrote down). times: those of its times that aren't known, and between which moments each is (its own, and this)."""
        if left:
            self.dim.setdefault(entity_id, set()).update(left)
            self.was_dim.setdefault(entity_id, set()).update(left)
        if times:
            self.times[entity_id] = dict(times)

    def whom(self, entity_id: str, whose: int | None) -> core.Context:
        """Whose doing it was, as much of that as was kept: 1, a person's; 2, of something else, a run's most often; both, or neither. None: nobody says."""
        by = core.Context(user_id=SOMEONE if (whose or 0) & 1 else None, parent_id=SOMEONE if (whose or 0) & 2 else None)
        return self.whose(entity_id, by, DOING if whose is None else {WHICH})

    def whose(self, entity_id: str, context: core.Context, unknown: Any) -> core.Context:
        """Whose doing a state of it was, where some of that isn't known (unsure.py: DOING): whoever goes by it is noted."""
        return Whose.of(context, lambda what: self.lean(entity_id, what), frozenset(unknown)) if unknown or SOMEONE in (context.user_id, context.parent_id) else context

    def handed(self, state: State, *, was: bool = False) -> State:
        """An entity as whoever asks gets it: all of it known, or each reading of what isn't noted. Which of it isn't is so of this state, whatever becomes
        known of the entity after. was: it is what the entity was before a change. (Whether a trigger goes by that is known already: hears.)"""
        eid = state.entity_id
        if type(state) is Unsure or (eid not in self.dim and eid not in self.times and type(state.context) is not Whose):
            return state
        return self.unsure(state, frozenset(self.dim.get(eid, ())), frozenset(self.sure.get(eid, ())), dict(self.times.get(eid, {})), was=was)

    def unsure(self, state: State, keys: frozenset[str], sure: frozenset[str], times: Mapping[str, float | None], *, was: bool = False, other: str | None = None) -> Unsure:
        """One of which these aren't known (but for `sure`), nor these times; of whose state all that is known may be that it wasn't `other`."""
        eid = state.entity_id
        more, has = MORE in keys, state.attributes.keys()

        def note(what: str | None) -> None:
            if not was or self.run_now() is not None:
                for k in keys - {""} if what is None else (what,):
                    self.lean(eid, k)

        def unknown(what: str) -> bool:
            if what in TIMES:
                return what in times and times[what] is None
            return what not in sure and (any(covers(k, what) for k in keys) or (more and what != "" and what not in has and (what not in FIXED or what in LONG)))

        return Unsure.of(state, note, unknown, {k: far for k, far in times.items() if far is not None}, other)

    def is_dim(self, entity_id: str, attr: str) -> bool:
        return attr not in self.sure.get(entity_id, ()) and any(covers(k, attr) for k in self.dim.get(entity_id, ()))

    def blur(self, entity_id: str, keys: Any, *, silent: bool = False) -> None:
        """These of it aren't known from here on: it may have changed, and nothing said so. What would have started on it, had it, is told."""
        keys = [k for k in keys if k]  + ([""] if "" in keys else [])
        if not keys:
            return
        self.sure.get(entity_id, set()).difference_update([a for a in self.sure.get(entity_id, ()) if any(covers(k, a) for k in keys)])
        self.dim.setdefault(entity_id, set()).update(keys)
        self.was_dim.setdefault(entity_id, set()).update(keys)
        self.times.setdefault(entity_id, {}).update(dict.fromkeys(TIMES if "" in keys else (UPDATED, REPORTED), None))
        if not silent:
            self.add("note", entity_id, code="vague", vague=sorted(keys))
        if self.on and self.hears is not None:
            self.went_by(entity_id, self.hears(entity_id, keys))

    def unsaid(self, entity_id: str) -> None:
        """What isn't known of it now, told right after what became of it."""
        if keys := self.unknown.pop(entity_id, None):
            self.add("note", entity_id, code="vague", vague=keys)

    def only(self, entity_id: str, keys: set[str]) -> None:
        """All of it is known now but these."""
        self.sure.pop(entity_id, None)
        self.dim.pop(entity_id, None)
        if keys:
            self.dim[entity_id] = set(keys)
            self.was_dim.setdefault(entity_id, set()).update(keys)

    def clear(self, entity_id: str, attrs: Any) -> None:
        """These of it are known: they were set."""
        if (d := self.dim.get(entity_id)) is None:
            return
        # (whether this is a change at all, for whoever starts on one, hangs on what it was, and that isn't known)
        has = st.attributes if (st := self.hass.states.bare(entity_id)) is not None else {}
        if self.on and self.hears is not None and (hang := [a for a in attrs if self.is_dim(entity_id, a) or (a and MORE in d and a not in has)]):
            self.went_by(entity_id, self.hears(entity_id, hang))
            self.hung.setdefault(entity_id, set()).update(hang)
        self.sure.setdefault(entity_id, set()).update(attrs)
        d.difference_update(attrs)
        if not d:
            del self.dim[entity_id]
            self.sure.pop(entity_id, None)

    def moves(self, entity_id: str, changed: set[str], *, sure: bool = False) -> bool:
        """It is set now, and what of it is another: since when it is so is known from here on. But where that is a change only if it wasn't so before, and
        nobody knows whether it was, it is so since now or since whenever it was before. sure: a change it is. Is it known whether anything of it is another?"""
        hung, times, old = self.hung.pop(entity_id, set()), self.times.setdefault(entity_id, {}), self.hass.states.bare(entity_id)
        hung = set() if sure or old is None else hung
        for k in TIMES:
            new, may = ({""} & x if k == CHANGED else x for x in (changed, hung))
            if k == REPORTED or new - may:
                times.pop(k, None)
            elif may:
                was = getattr(old, k[1:]).timestamp()
                far = times.get(k, was)
                # (it is seen as the one end of that time, and may be as far off as the other)
                times[k] = (NEVER if far is None else min(was, far)) if new else Clock.now if far is not None and far >= was else None
        if not times:
            del self.times[entity_id]
        return not hung or bool(changed - hung)

    def line(self, n: int | None) -> dict[str, Any] | None:
        return self.log[n - 1] if n else None


def _short(value: Any) -> Any:
    if isinstance(value, str):
        return value[:300] + "…" if len(value) > 300 else value
    if isinstance(value, dict):
        return {k: _short(v) for k, v in value.items()}
    return [_short(v) for v in value] if isinstance(value, list) else value


class Blind(Watched):
    """What a service answers that nobody here can know: nothing is in it, and whoever looks is noted."""

    def __init__(self, svc: str) -> None:
        def look(_: str | None) -> None:
            if (rec := Record.now) is not None and rec.on and not QUIET.get():
                rec.unanswered.add(svc)
                rec.doubt()

        super().__init__({}, look)


class Bus(EventBus):
    """Home Assistant's bus, each event of it written down as it is fired, and what comes of one told to have come of it."""

    def async_fire_internal(self, event_type: Any, event_data: Any = None, *args: Any, **kwargs: Any) -> None:
        rec, line = Record.now, None
        if rec is not None and rec.on:
            if event_type in ("automation_triggered", "script_started") and (run := rec.run_now()) is not None:
                run.taken = True
                rec.beside(run)
            if rec.led is not None:
                return
            if event_type == "state_changed":
                rec.turns.changed(event_data["entity_id"])
                line = _changed(rec, event_data)
                if event_data["new_state"] is not None:
                    event_data["new_state"] = rec.handed(event_data["new_state"])
                if event_data["old_state"] is not None and rec.before is not None and rec.before[0] == event_data["entity_id"]:
                    event_data["old_state"] = rec.before[1]
            elif event_type not in OWN_EVENTS or f'"{event_type}"' in rec.names:
                if event_type not in ("state_reported", "call_service"):
                    line = rec.add("event", f"event:{event_type}", text=str(event_type), data=plain(event_data or {}), by=who())
        if line is None:
            super().async_fire_internal(event_type, event_data, *args, **kwargs)
            return
        rec.lines[id(event_data)] = line
        token = CAUSE.set(line)
        try:
            super().async_fire_internal(event_type, event_data, *args, **kwargs)
        finally:
            CAUSE.reset(token)

    def _async_dispatch(self, event_type: Any, event_data: Any, *args: Any) -> None:  # noqa: D102
        # (one that waited its turn is handed out here, from what was being handed out when it was fired: what it starts comes of it)
        rec = Record.now
        line = rec.lines.pop(id(event_data), None) if rec is not None else None
        if line is None:
            super()._async_dispatch(event_type, event_data, *args)
            return
        token, before, rec.turns.now = CAUSE.set(line), rec.turns.now, Telling()
        try:
            super()._async_dispatch(event_type, event_data, *args)
        finally:
            CAUSE.reset(token)
            rec.turns.now = before


def _changed(rec: Record, data: Any) -> int | None:
    entity_id, old, new = data["entity_id"], data["old_state"], data["new_state"]
    domain = entity_id.partition(".")[0]
    rec.changed.add(entity_id)
    if domain == "script" or (domain == "automation" and old is not None and new is not None and old.state == new.state):
        return None  # (that it runs is told by its run)
    was, now = dict(old.attributes) if old else {}, dict(new.attributes) if new else {}
    if domain == "automation":
        was = now = {}
    token = QUIET.set(True)
    try:
        attrs = {k: plain(now.get(k)) for k in {**now, **was} if now.get(k) != was.get(k) or (k in now) != (k in was)}
        line = rec.add("state", entity_id, **{"from": old.state if old else None}, to=new.state if new else None, attrs=attrs or None, by=who(), gone=True if new is None else None)
        rec.unsaid(entity_id)
        return line
    finally:
        QUIET.reset(token)


class States(StateMachine):
    """Home Assistant's states, each reading of them noted. What an entity here says of itself is taken for what became of it, not for how
    it is: the home's own has more to say (its icon, what it can do), and that stands as the home had it."""

    __slots__ = ("by_hand", "listens", "moved", "told", "worked")

    def __init__(self, bus: EventBus, loop: Any) -> None:
        super().__init__(bus, loop)
        self.told: dict[str, tuple[str, dict[str, Any]]] = {}  # what each entity here said of itself last
        self.worked: set[str] = set()  # those worked out from others: what one of these says it is, it is, though it said so before
        self.listens: Any = None  # entity → does anything listen to it?
        self.moved: Any = None  # entity → it has changed (feeds.py)
        self.by_hand = False  # what is set next is all there is to say, whatever the entity here holds

    def put(self, state: State) -> None:
        """As the home has it, said to nobody."""
        self._states[state.entity_id] = state

    def drop(self, entity_id: str) -> None:
        self._states.pop(entity_id, None)

    def _read(self, entity_id: str, state: State | None) -> State | None:
        rec = Record.now
        if rec is None or QUIET.get():
            return state
        if rec.led is not None:
            rec.led.looked(entity_id)
        if not rec.on or rec.led is not None:
            return rec.handed(state) if state is not None else None
        rec.seen.append(entity_id)
        rec.turns.asked(entity_id)
        if state is None:
            rec.absent.add(entity_id)
            rec.doubt()
        rec.reads.setdefault(entity_id, entity_id not in rec.changed)
        return rec.handed(state) if state is not None else None

    def get(self, entity_id: str) -> State | None:
        return self._read(entity_id, super().get(entity_id))

    def bare(self, entity_id: str) -> State | None:
        """As it is, for whoever only writes it down."""
        return self._states_data.get(entity_id)

    def of(self, domain: str) -> list[State]:
        """All of a kind, for whoever only looks."""
        return [st for e, st in list(self._states_data.items()) if e.startswith(domain + ".")]

    def async_all(self, *args: Any) -> list[State]:
        return [self._read(s.entity_id, s) or s for s in super().async_all(*args)]

    def async_set_internal(self, entity_id: str, new_state: str, attributes: Any, *args: Any, **kwargs: Any) -> None:
        attributes, by_hand, self.by_hand, rec = dict(attributes or {}), self.by_hand, False, Record.now
        # (what came of that is in how the scenario begins)
        if rec is not None and rec.led is not None:
            if entity_id in self.told:
                self.told[entity_id] = (new_state, attributes)
            return
        old = self._states_data.get(entity_id)
        was = dict(old.attributes) if old else {}
        if not by_hand and (told := self.told.get(entity_id)) is not None:
            self.told[entity_id] = (new_state, attributes)
            if old is not None:
                attributes = {**{k: v for k, v in was.items() if k not in told[1] or k in attributes}, **{k: v for k, v in attributes.items() if k not in told[1] or told[1][k] != v}}
                if new_state == told[0] and not (entity_id in self.worked and rec is not None and rec.on):
                    new_state = old.state
        if rec is None or not rec.on:
            super().async_set_internal(entity_id, new_state, attributes, *args, **kwargs)
            return
        if entity_id not in rec.changed and self.listens is not None and self.listens(entity_id):
            rec.heard.add(entity_id)
        changed = {k for k in {*was, *attributes} if was.get(k) != attributes.get(k)} | ({""} if old is None or old.state != new_state else set())
        coming, unkept = rec.coming.pop(entity_id, None), rec.unkept.pop(entity_id, None)
        rec.before = (entity_id, rec.handed(old, was=True)) if old is not None else None
        if unkept is not None and old is not None and not changed:
            # (it was written down, so something of it was another, and whoever starts on any change did: Home Assistant is to see one)
            changed = {MORE}
            self._states_data[entity_id] = quietly(lambda: State(entity_id, old.state, {**old.attributes, MORE: None}, old.last_changed, old.last_reported, old.last_updated, old.context, False))
        rec.clear(entity_id, changed)
        # (whose doing it is hangs on that too: said again, a thing goes on as whoever made it so)
        by = None
        if not rec.moves(entity_id, changed, sure=unkept is not None) and len(args) > 1:
            by = quietly(lambda: rec.whose(entity_id, args[1] or core.Context(), DOING))
            args = (args[0], by, *args[2:])
        if entity_id in rec.members and READER.get() == entity_id:
            rec.worked_out(entity_id)
        # (before anyone is told of it: a group that hears of a lamp hears of one nobody knows the state of)
        if (hangs := rec.hangs.get(entity_id)) is not None:
            rec.blur(entity_id, hangs | changed, silent=True)
        if unkept is not None:
            rec.only(entity_id, unkept)
        if coming:
            rec.blur(entity_id, coming, silent=True)
            rec.unknown[entity_id] = sorted(coming)
        # (what starts on it reads for itself)
        token = READER.set(None)
        try:
            super().async_set_internal(entity_id, new_state, attributes, *args, **kwargs)
        finally:
            READER.reset(token)
        if by is not None and not changed:
            old.context = by
        rec.before = None
        rec.unsaid(entity_id)
        if changed and self.moved is not None:
            self.moved(entity_id)


# ---- what Home Assistant's traces tell, as they are made
def _run_of(rec: Record | None) -> Run | None:
    if rec is None or not rec.on or (run := rec.run_now()) is None or getattr(run.trace, "not_triggered", False):
        return None
    return run


def _carried_on(rec: Record, run: Run) -> None:
    """A step went wrong and the run went on: so it was told to."""
    if run.error is not None:
        rec.add("note", run.key, cause=run.cause, code="err_continue", e=said(run.error))
        run.error = None


def said(err: BaseException) -> str:
    return str(err) or type(err).__name__


# what Home Assistant itself gives a run a value for, sooner or later: a call's own is never seen
GIVEN = frozenset({"context", "repeat", "this", "trigger", "wait"})


class Names(Context):
    """A template's names, each looked up in what the run has. One that a call may have given a value, where nobody knows what that call handed over,
    is noted: whatever comes of it here may have come out otherwise."""

    def resolve_or_missing(self, key: str) -> Any:
        value, rec = super().resolve_or_missing(key), Record.now
        if rec is not None and (run := _run_of(rec)) is not None and run.unsaid is not None and key not in GIVEN and (run.names is None or key in run.names) and not run.unsaid.get(key, value is not missing) and not QUIET.get():
            rec.add("note", run.key, cause=run.cause, code="handed", what=key, gap="handed", warn=True)
            run.unsaid[key] = rec.led is None
            rec.doubt()
        return value


class Stumbles(logging.Handler):
    """Home Assistant takes what goes wrong in one entity as that one's own: it logs it and goes on without it. Here that would be a home with a piece
    missing and nothing said, so what it logs with an error it has no word for (anything but a refusal of its own) is kept; and of an entity that isn't
    added, any."""

    def emit(self, record: logging.LogRecord) -> None:
        err = (record.exc_info or (None, None))[1]
        # (_HaltScript is how a run ends itself early. Where it was ended from outside in that very moment there is nobody to take it, and Python says so)
        if err is None or Record.now is None or isinstance(err, _HaltScript) or (isinstance(err, HomeAssistantError) and record.module != "entity_platform"):
            return
        # (a config or an action's data it doesn't take: it has gone from one library for that to another. And the bench's own ways to end a run
        # early, for a question or for good, are no fault)
        refused = any(c.__name__ == "Invalid" for c in type(err).__mro__)
        if not refused and type(err).__module__.rpartition(".")[0] != __name__.rpartition(".")[0]:
            Record.now.stumbled.append((record.getMessage(), f"{type(err).__name__}: {err}"))


def install() -> None:
    """Hang on to Home Assistant's own traces. Once, in the bench's process."""
    begin, name, more, wrong = TraceElement.__init__, TraceElement.set_result, TraceElement.update_result, TraceElement.set_error
    taken, over, snapped = ActionTrace.__init__, ActionTrace.finished, TraceElement.update_variables
    goes, stops, steps = _ScriptRun.async_run, _ScriptRun.async_stop, _ScriptRun._async_step  # noqa: SLF001

    def variables_of(self: TraceElement, variables: Any) -> None:
        """What became of a run's variables at each step is for whoever looks at its trace, which nobody does of one that is only asked what came of it."""
        if (rec := Record.now) is not None and rec.brief and rec.led is None:
            self._variables = {}
        else:
            snapped(self, variables)

    def element(self: TraceElement, variables: Any, path: str) -> None:
        # (it holds each variable against what it was a step before: nothing goes by that)
        quietly(lambda: begin(self, variables, path))
        rec = Record.now
        if (run := _run_of(rec)) is None:
            return
        _carried_on(rec, run)
        rec.step(run.cause)
        if path == "trigger" or path.startswith("trigger/"):
            run.triggered = True
            trigger = dict(variables or {}).get("trigger") or {}
            run.vars = variables
            to = trigger.get("to_state")
            run.cause = rec.add("trigger", run.key, cause=CAUSE.get(), idx=trigger.get("idx"), platform=trigger.get("platform"), event=getattr(trigger.get("event"), "event_type", None), ent=trigger.get("entity_id"), to=quietly(lambda: to.state) if to is not None else None,
                                info=None if rec.brief else quietly(lambda: {k: plain(v) for k, v in trigger.items() if k not in ("from_state", "to_state")}), frm=quietly(lambda: trigger["from_state"].state) if trigger.get("from_state") is not None else None,
                                by=who(), vars=rec.snap({"trigger": trigger}) if rec.full else None)
            if path != "trigger":
                rec.reach.setdefault(run.key, {}).setdefault(path, [False, False])
        else:
            if rec.led is not None and path.startswith(("action/", "sequence/")):
                run.went.append((path, Clock.now, self))
            run.vars = variables or {}
            rec.at[id(self)] = len(rec.seen)
            if not path.startswith("condition"):
                run.acted = run.on = True
                rec.reach.setdefault(run.key, {}).setdefault(path, [False, False])
        CAUSE.set(run.cause)

    def weighed(rec: Record, run: Run, el: TraceElement, ok: bool, **more: Any) -> None:
        """A condition, by how it came out, told once. (One that can't be told, of something that isn't there, stops a run as a false one does.)"""
        if run.wrong == (el.path, Clock.now):
            return
        run.wrong = (el.path, Clock.now) if "wrong" in more else None
        rec.reach.setdefault(run.key, {}).setdefault(el.path, [False, False])[0 if ok else 1] = True
        saw, tell = run.saw.pop(el.path, None), not ok
        # (whoever only asks what came of it goes by that. A line for each was most of a day of an automation that starts every five minutes)
        if rec.brief:
            return
        ents = sorted(set(rec.seen[rec.at.get(id(el), len(rec.seen)):]))
        rec.add("cond", run.key, cause=run.cause, ok=ok, path=el.path, ents=ents, saw=saw if tell else None,
                sts={e: st.state if (st := rec.hass.states.bare(e)) is not None else None for e in ents} if tell else None, vars=rec.snap(run.scope()), **more)

    def told(self: TraceElement, was: dict[str, Any], now: dict[str, Any]) -> None:
        rec = Record.now
        if (run := _run_of(rec)) is None:
            return
        new = {k: v for k, v in now.items() if k not in was}
        if "result" in new and (of := LOOKED.search(self.path)) and "state" in now:
            run.saw.setdefault(self.path[: of.start()], {})[of[1]] = plain(now["state"])
        if "result" in new and (STEP.search(self.path) or (self.path.startswith(("action", "sequence")) and self.path.rpartition("/")[2].isdigit() and "/conditions/" not in _own(self.path) and "choice" not in now)):
            weighed(rec, run, self, bool(new["result"]), was=None if rec.brief else {k: plain(v) for k, v in now.items() if k != "result"} or None)
        if "choice" in new:
            rec.reach.setdefault(run.key, {}).setdefault(f"{self.path}#{new['choice']}", [False, False])
        if "delay" in new and not now.get("done"):
            run.waits.append(("delay", Clock.now + new["delay"], round(new["delay"] * 1000)))
            rec.add("wait", run.key, cause=run.cause, what="delay", ms=round(new["delay"] * 1000))
        if "wait" in new and not now.get("timeout"):
            left = (new["wait"] or {}).get("remaining")
            if not (new["wait"] or {}).get("completed"):
                run.waits.append(("wait", None if left is None else Clock.now + left, None if left is None else round(left * 1000)))
                rec.add("wait", run.key, cause=run.cause, what="wait", path=self.path, ms=None if left is None else round(left * 1000))
        if "stop" in new:
            run.stop = (str(new["stop"] or ""), bool(now.get("error")))
            rec.add("note", run.key, cause=run.cause, code="stop", said=run.stop[0])
        if "event" in new:
            CAUSE.set(rec.add("call", run.key, cause=run.cause, fires=str(new["event"]), ents=[f"event:{new['event']}"]))
        # (a scene as a step of its own is a call too, which Home Assistant's trace has by its name alone)
        params = new.get("params") or ("scene" in new and {"domain": "scene", "service": "turn_on", "service_data": {}, "target": {"entity_id": [new["scene"]]}})
        if isinstance(params, Mapping):
            from .calls import called  # noqa: PLC0415

            CAUSE.set(called(rec, run, params))

    def set_result(self: TraceElement, **kwargs: Any) -> None:
        was = self._result or {}
        name(self, **kwargs)
        told(self, was, self._result or {})

    def update_result(self: TraceElement, **kwargs: Any) -> None:
        was = self._result or {}
        more(self, **kwargs)
        told(self, was, self._result or {})

    def set_error(self: TraceElement, ex: BaseException | None) -> None:
        wrong(self, ex)
        rec = Record.now
        if ex is None or (run := _run_of(rec)) is None:
            return
        if isinstance(ex, ConditionError):  # (Home Assistant logs it, and goes on as with a false one)
            if STEP.search(self.path) or (self.path.startswith(("action", "sequence")) and self.path.rpartition("/")[2].isdigit() and "/conditions/" not in _own(self.path)):
                weighed(rec, run, self, False, wrong=said(ex))
        elif not self.path.startswith("condition"):
            run.error = ex

    def taken_on(self: ActionTrace, item_id: Any, *args: Any, **kwargs: Any) -> None:
        cause = CAUSE.get()
        taken(self, item_id, *args, **kwargs)
        if (rec := Record.now) is not None and rec.on and item_id:
            ATTACH.set(None)
            run = rec.runs[self.run_id] = Run(rec.names_of.get(self.key, self.key), self, cause)
            run.told = rec.turns.now
            if UNSAID.get() == run.key:
                run.unsaid = dict.fromkeys((rec.items.get(run.key) or {}).get("variables") or (), False)
            UNSAID.set(None)
            if rec.led is not None:
                run.by = CALLER.get()
                rec.led.taken_on(run)

    def finished(self: ActionTrace) -> None:
        over(self)
        rec = Record.now
        if rec is not None and (run := rec.runs.get(self.run_id)) is not None and not getattr(self, "not_triggered", False):
            _ended(rec, run, self)

    calls = ServiceRegistry.async_call

    async def call(self: ServiceRegistry, domain: str, service: str, *args: Any, **kwargs: Any) -> Any:
        """While what led up to the scenario is played, only a script does anything: a run may be waiting for it."""
        if (rec := Record.now) is None or rec.led is None:
            return await calls(self, domain, service, *args, **kwargs)
        if domain == "script":
            token = CALLER.set((run, len(run.went), service != "turn_on") if (run := rec.run_now()) is not None else None)
            try:
                return await calls(self, domain, service, *args, **kwargs)
            finally:
                CALLER.reset(token)
        if (run := rec.run_now()) is not None:
            run.called = True
            rec.led.did(run, domain, service, (args[0] if args else kwargs.get("service_data")) or {}, kwargs.get("target") or {})
        return Blind(f"{domain}.{service}") if kwargs.get("return_response") else None

    async def runs(self: _ScriptRun) -> Any:
        self.of = (rec := Record.now) is not None and rec.run_now() or None
        token = SCOPE.set(self)
        try:
            return await goes(self)
        finally:
            SCOPE.reset(token)

    async def step(self: _ScriptRun, log_exceptions: bool) -> None:
        """What takes a run time at home and none here (a speaker that is a second about it) is over when it was over there, where that is told."""
        if (rec := Record.now) is not None and rec.led is not None and (run := rec.run_now()) is not None and run.pace is not None:
            left = run.pace.left(f"{trace_path_get()}/{self._step}", run)
            if left > 0:
                await asyncio.wait([self._stop], timeout=left)
        await steps(self, log_exceptions)

    async def stopped(self: _ScriptRun) -> None:
        """Let go of. (Home Assistant's trace says of one let go of in its last step that it finished.)"""
        if (rec := Record.now) is not None and (run := getattr(self, "of", None)) is not None and self._script.top_level and rec.run_now() is not run:
            run.cut = True
        await stops(self)

    ServiceRegistry.async_call = call  # type: ignore[method-assign]
    _ScriptRun.async_run, _ScriptRun.async_stop, _ScriptRun._async_step = runs, stopped, step  # noqa: SLF001
    TemplateEnvironment.context_class = Names
    # (an entity as a mapping is what the state machine handed out: a template would make one of its own of it, and read all of it for that)
    for of in ("_as_dict", "_as_read_only_dict"):
        setattr(TemplateStateBase, of, property(lambda self, of=of: (self._collect_state(), getattr(self._state, of))[1]))
    is_state = StateExtension.is_state

    def held(self: StateExtension, *args: Any) -> bool:
        token = HELD.set(True)
        try:
            return is_state(self, *args)
        finally:
            HELD.reset(token)

    StateExtension.is_state = held  # type: ignore[method-assign]
    TraceElement.__init__, TraceElement.set_result, TraceElement.update_result, TraceElement.set_error = element, set_result, update_result, set_error
    ActionTrace.__init__, ActionTrace.finished, TraceElement.update_variables = taken_on, finished, variables_of


def _own(path: str) -> str:
    """The part of a step's path after the last list of steps it is in."""
    return re.split(r"/(?:sequence|then|else|default)/", path)[-1]


def quietly(fn: Any) -> Any:
    """Asked without anything going by it."""
    token = QUIET.set(True)
    try:
        return fn()
    finally:
        QUIET.reset(token)


def _ended(rec: Record, run: Run, trace: ActionTrace) -> None:
    how, err = trace._script_execution, trace._error  # noqa: SLF001
    if run.cut and how == "finished" and not run.stop:
        how = "cancelled"
    run.over, run.t1 = True, Clock.now
    if how in ("failed_single", "failed_max_runs", "disallowed_recursion_detected"):
        rec.add("note", run.key, cause=run.cause, code={"failed_single": "single", "failed_max_runs": "max"}.get(how, "recursion"), warn=None if how == "failed_single" else True)
        return
    if rec.halted and how != "finished":
        return
    err = err or (run.error if how in ("aborted", "error") else None)
    why, outcome, by_what = "", "finished", None
    if isinstance(err, Halted):
        return
    if how == "failed_conditions":
        outcome, by_what = "stopped", "cond"
    elif run.stop and (how == "finished" or run.stop[1]):
        outcome, why = "error" if run.stop[1] else "stopped", run.stop[0]
    elif how == "aborted" and isinstance(err, TimeoutError):  # (a wait whose time was up, told not to go on then)
        outcome, by_what = "stopped", "timeout"
    elif err is not None:
        outcome, why = "error", said(err)
    elif how == "aborted":
        outcome, by_what = "stopped", "cond"
    elif how in ("cancelled", None):
        outcome = "cancelled"
        # (let go of for the one that began after it)
        if (rec.items.get(run.key) or {}).get("mode") == "restart" and (by := next((r for r in reversed(rec.runs.values()) if r.key == run.key and r is not run and not r.over), None)):
            rec.add("note", run.key, cause=by.cause, code="restart")
    run.error = None
    rec.add("run", run.key, cause=run.cause, outcome=outcome, why=why, of=by_what, started=round(run.t0 * 1000) if how != "failed_conditions" else None, acted=run.acted or None, vars=rec.snap(run.scope()))
