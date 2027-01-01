"""What was under way when a scenario begins (0.39.0b16, an outside review): a trigger that was counting ("open for five minutes", three minutes in),
and a run in the middle of a delay or a wait.

How everything is at a moment doesn't say what is under way then, and what is can't be worked out from it: a door open since three minutes is told of
in two, unless its automation was turned on a minute ago; by how long it waits, and by what else it looks at, as those were when it opened and not as
they are now. So nothing is worked out here. What led up to the scenario is played, by Home Assistant itself, on the same stage: the clock goes back, each
thing is as it was then (Past), and becomes what it became, and those triggers and those runs are told of it. What they are waiting for when the scenario
begins is theirs, and goes on from there. Nobody else hears of any of it, no service is called and nothing is written down: what came of all that then is
in the states the scenario begins with.

What was, isn't always known. As everywhere here, what isn't is handed on as that, and whoever goes by it is noted: a trigger that did may have been
counting, or not. Then it is asked what it would be doing had it been otherwise (Lead.may); and where the scenario goes on past the first moment that it
might have been told of, that is said, and what comes after isn't known (known.js: a gap). Home Assistant gives up a wait that is no longer so here as it does
anywhere: one that came to nothing by then is no doubt."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable, Iterator, Mapping
from contextlib import contextmanager
import datetime as dt
import itertools
import json
import re
from typing import Any

from homeassistant.core import Context, Event, State
from homeassistant.helpers import config_validation as cv, event
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.template import Template, render_complex, result_as_boolean

from .clock import Clock
from .drafts import WATCHES, Drafts
from .marks import mark_of, mark_vars
from .record import ATTACH, UNSAID, Run, quietly
from .turns import goes_by
from .unsure import CHANGED, DOING, MORE, NEVER, REPORTED, UPDATED, Watched, _aloud

# how far back one is looked for that says only as it begins how long it waits
DAY = 86400.0
# a run begins this long after what started it, at most (its conditions are asked in between)
SOON = 2.0
# ... and is this far behind where it is played, at most: its steps take no time here, and what it has others do does at home. What changed within that is
# taken for not known, never for known
STEP, CALL = 0.05, 10.0
# right before a thing became what it is (seconds): it wasn't that then, which is all that is known
JUST = 1e-3
# a state that no entity has
NOBODY_KNOWS = "…"
# what takes a run any time at all
TAKES = ('"delay"', '"wait_template"', '"wait_for_trigger"', '"repeat"', '"script.', '"blueprint"')
_N = itertools.count(1)


def waits(conf: Mapping[str, Any]) -> Any:
    """For how long it has to have been so. (One with a class of its own has its settings under options.)"""
    return conf.get("for") or (conf.get("options") or {}).get("for")


class Maybe:
    """An automation that may have been counting. late: for longer than anybody knows, so it may be over any moment."""

    __slots__ = ("late", "who")

    def __init__(self, who: str, late: bool = False) -> None:
        self.who, self.late = who, late


class Armed:
    """An automation's triggers, as Home Assistant sets them up: any of them, at any time. (Which one it is is told by its place, so the others stay in
    the list, switched off.)"""

    def __init__(self, confs: list[Any], variables: Any, action: Any, begin: Callable[[list[Any], Any, Any], Awaitable[Any]]) -> None:
        self.confs, self.variables, self.action, self._begin = confs, variables, action, begin
        self.on: list[tuple[list[Any], Callable[[], None]]] = []  # those that are on, and what lets go of them

    def which(self, asked: Callable[[Any], bool]) -> list[Any]:
        return [c for c in self.confs if c.get("enabled", True) is not False and asked(c)]

    async def attach(self, whose: Any, asked: Callable[[Any], bool], action: Any = None, as_if: Any = None) -> Callable[[], None]:
        """as_if: this one in its place."""
        if not self.which(asked):
            return lambda: None
        return await self._begin(whose, [(as_if or c) if asked(c) else {**c, "enabled": False} for c in self.confs], action or self.action) or (lambda: None)


    async def begin(self, who: str, *, apart: bool = False) -> None:
        """All of them, one after the other as they are written: of two that go off at one moment, the first is told first. apart: any of them may be set up again."""
        all_ = self.which(lambda _: True)
        for some in [[c] for c in all_] if apart or any(waits(c) for c in all_) else [all_]:
            self.on.append((some, await self._some(who, some)))

    async def anew(self, who: str, asked: Callable[[Any], bool], in_place: Callable[[], Any]) -> None:
        """Those of them set up again, each where it was."""
        for n, (some, off) in enumerate(self.on):
            if any(asked(c) for c in some):
                with in_place():
                    off()
                    self.on[n] = some, await self._some(who, some)

    async def _some(self, who: str, some: list[Any]) -> Callable[[], None]:
        return await self.attach(who, lambda c: any(c is x for x in some))

    def end(self) -> None:
        for _, off in self.on:
            off()


class Version:
    """An entity as it was from a moment on. at: since when just so (None: nobody knows). since: ... its state. what: None, where there was no such thing."""

    __slots__ = ("at", "heard", "since", "untold", "what", "whose")

    def __init__(self, at: float | None, since: float | None, what: State | None, *, whose: int | None = None, untold: Iterable[str] | None = (), heard: float | None = None) -> None:
        # (untold: those of its attributes of which it isn't known what they were. None: nobody wrote any down)
        # heard: when it last said so
        self.at, self.since, self.what, self.whose, self.untold, self.heard = at, since, what, whose, untold, heard


class Past:
    """How everything was before the scenario began, as far as that is known: what each thing's own times say, and what the recorder had of it.

    was       what it was before, the last first, and nothing is left out up to the last of them: [so long before the scenario it became so (ms), its state (None:
              there was no such thing), its attributes (None: as in the one above; False: nobody wrote them down), since when it had that state, whose doing it was,
              when it last said it was so (None: that isn't known)]
    unkept    which of its attributes the recorder leaves out. (Not there: that isn't known)"""

    def __init__(self, stage: Any, now: float) -> None:
        self.stage, self.rec, self.now = stage, stage.rec, now
        self.began: dict[str, State] = dict(stage.hass.states._states_data)  # noqa: SLF001
        self._all: dict[str, list[Version]] = {}
        self.instead: dict[str, list[tuple[float, State]]] = {}  # taken to have been so up to then, where nobody knows (Lead.may)

    def versions(self, eid: str) -> list[Version]:
        """The last first."""
        if (out := self._all.get(eid)) is not None:
            return out
        out = self._all[eid] = []
        if (st := self.began.get(eid)) is None:
            return out
        times, spec = self.rec.times.get(eid, {}), self.stage.said(eid)
        at = None if UPDATED in times else st.last_updated.timestamp()
        out.append(Version(at, None if CHANGED in times else st.last_changed.timestamp(), st, heard=None if REPORTED in times else st.last_reported.timestamp()))
        a: Mapping[str, Any] | bool = False
        untold: set[str] = set()
        for ago, state, attrs, ago_changed, whose, ago_heard in spec.get("was") or ():
            then = self.now - ago / 1000
            if attrs is not None:
                a, untold = self.stage.home.typed(eid, attrs, spec.get("kinds")) if attrs else (attrs, set())
            if at is not None and then < at:
                since = None if ago_changed is None else self.now - ago_changed / 1000
                out.append(Version(then, since, None if state is None else State(eid, state, a or {}, _time(since or then), _time(then), _time(then), Context(), False), whose=whose, untold=None if a is False else untold, heard=None if ago_heard is None else self.now - ago_heard / 1000))
        return out

    def known(self, eid: str) -> tuple[float, float]:
        """Since when what its state was is known, and what else it was."""
        if not (vs := self.versions(eid)):
            return NEVER, NEVER
        at = self.now if vs[-1].at is None else vs[-1].at
        return at if vs[-1].since is None else min(at, vs[-1].since), at

    def moments(self, eid: str) -> set[float]:
        """When it became something else."""
        vs = self.versions(eid)
        return {self.now if v.at is None else v.at for v in vs} | ({vs[-1].since} if vs and vs[-1].since is not None else set()) | {t for t, _ in self.instead.get(eid, ())}

    def heard(self, eid: str) -> set[float]:
        """When it last said each of them."""
        return {v.heard for v in self.versions(eid) if v.heard is not None and v.at is not None and v.heard > v.at}

    def at(self, eid: str, t: float) -> State | None:
        """As it was then."""
        for until, st in self.instead.get(eid, ()):
            if t < until:
                return st
        vs, after = self.versions(eid), self.now
        for v in vs:
            if v.at is not None and v.at <= t:
                return self._row(eid, v, t, after)
            after = after if v.at is None else v.at
        if not vs or t >= self.now:
            return self.began.get(eid)
        v = vs[-1]
        # (there was no such thing by then, or before that nobody knows)
        last = v.what or State(eid, NOBODY_KNOWS, {}, validate_entity_id=False)
        if v.since is None or v.what is None:
            return self._seen(last, {"", "*", MORE}, {k: None for k in (CHANGED, UPDATED, REPORTED)})
        if t >= v.since:
            st = State(eid, last.state, last.attributes, _time(v.since), _time(v.since), _time(v.since), Context(), False)
            return self._seen(st, {"*", MORE}, {UPDATED: after, REPORTED: after})
        # (it wasn't that right before it became so. Earlier it may have been, and something else in between)
        just = v.since - t < JUST
        return self._seen(State(eid, NOBODY_KNOWS, last.attributes, validate_entity_id=False), {"*", MORE} if just else {"", "*", MORE}, {k: None for k in (CHANGED, UPDATED, REPORTED)}, last.state if just else None)

    def _row(self, eid: str, v: Version, t: float, after: float) -> State | None:
        """One that the recorder had: all of it that it keeps. (It said so again after that moment, or may have: that is between the two)"""
        if (st := v.what) is None or v.at is None:
            return st
        last, own = v.heard is not None and v.heard <= t and v.heard, self.versions(eid)[0] is v
        if own and last:
            return st
        heard: dict[str, float | None] = {} if last else {REPORTED: after if v.heard is None else v.heard}
        st = quietly(lambda: State(eid, st.state, st.attributes, st.last_changed, _time(last or v.at), st.last_updated, st.context, False))
        if own:
            return self.rec.unsure(st, frozenset(self.rec.dim.get(eid, ())), frozenset(self.rec.sure.get(eid, ())), {**self.rec.times.get(eid, {}), **heard})
        left = None if v.untold is None else self.stage.said(eid).get("unkept")
        return self._seen(st, {MORE} if left is None else {*left, *(v.untold or ())}, {**heard, **({CHANGED: NEVER} if v.since is None else {})}, whose=v.whose)

    def _seen(self, st: State, keys: set[str], times: dict[str, float | None], other: str | None = None, whose: int | None = None) -> State:
        st.context = self.rec.whom(st.entity_id, whose)
        return self.rec.unsure(st, frozenset(keys), frozenset(), times, other=other)


def _time(t: float) -> dt.datetime:
    return dt.datetime.fromtimestamp(t, dt.UTC)


class Pace:
    """How far one run had come at home as the scenario begins, as Home Assistant's trace of it has that (traces.py: went). It is played all the same, for what it is
    waiting for has to be waited for here: each step begins when it did there; and as it is then known which way it went, and what became of its variables, what
    nobody knows that it went by on the way there makes no difference any more."""

    def __init__(self, told: Mapping[str, Any], now: float) -> None:
        self.vars, self.names = told.get("vars"), frozenset(told.get("names") or ())
        self.steps = [(path, now - ago / 1000, mark) for path, ago, mark in told["steps"]] if told.get("steps") else None

    def left(self, path: str, run: Run) -> float:
        """How long until it is at that step."""
        nth, there = sum(p == path for p, _, _ in run.went), [at for p, at, _ in self.steps or () if p == path]
        return there[nth] - Clock.now if nth < len(there) else 0

    def is_there(self, run: Run) -> bool:
        """Is it where it was at home? The same steps in the same order, and the last begun when it was."""
        if self.vars and run.went and any(k in (had := run.went[0][2]._variables) and mark_of(had[k]) != mark_of(v) for k, v in self.vars.items()):  # noqa: SLF001
            return False
        return self.steps is None or ([p for p, _, _ in self.steps] == [p for p, _, _ in run.went] and abs(self.steps[-1][1] - run.went[-1][1]) <= SOON)

    def settles(self, run: Run) -> bool:
        """Is what it went by of no matter by now? It was read before the step it is at, and all its variables came to what they came to at home."""
        return bool(self.steps) and run.unsure < len(run.went) and self.is_there(run) and all(quietly(lambda el=el: mark_vars(el._variables)) == mark for (_, _, mark), (_, _, el) in zip(self.steps, run.went, strict=True) if mark is not None or not f"{run.went[-1][0]}/".startswith(f"{el.path}/"))  # noqa: SLF001


class Lead:
    """What led up to one scenario, played."""

    def __init__(self, stage: Any) -> None:
        self.stage, self.rec, self.hass, self.loop, self.now = stage, stage.rec, stage.hass, stage.hass.loop, Clock.now
        self.past = Past(stage, self.now)
        self.unsure: set[tuple[Any, int]] = set()  # whose trigger went by what isn't known, and which
        self.drafts: Any = None  # those that were another version at home (drafts.py)
        self.home: dict[int, Any] = {}  # those who hear of nothing here
        self.fired: dict[str, list[tuple[float, dict[str, Any], Any]]] = {}  # an automation → when a trigger of it fired, and what it said
        self.read: set[str] = set()  # what of the home anything went by
        # an item → how many of it were running (None: nobody knows), and of each when it began, by what, and how far it had come (None: that isn't told)
        self.runs: dict[str, tuple[int | None, list[tuple[float, str | None, Any]]]] = {}
        # the triggers that may have been counting for longer than anybody knows: whose, and is it so still?
        self.late: list[tuple[str, Callable[[], bool]]] = []
        self.bad: list[str] = []  # those in the middle of something nobody here can go on with
        self.first = self.now  # from when on any of it was played
        self.follows: set[str] = set()  # what those that were played listen to
        self.guessed: bool | None = None  # while one helper is played (None: none is): has it gone by what isn't known?

    # ---- what was read of what isn't known (record.py)
    def doubt(self) -> None:
        if self.guessed is not None:
            self.guessed = True
            return
        run, at = self.rec.run_now(), ATTACH.get()
        if run is None and at is not None and isinstance(at[0], Run):
            run = at[0]
        if run is not None:
            self.doubted(run)
        elif at is not None and at[1] is not None:
            self.unsure.add((at[0], id(at[1])))

    @staticmethod
    def doubted(run: Run, waiting: bool = False) -> None:
        """At which step it was: what it goes by at the last of them is nothing anybody has seen it get past. waiting: whether it is still at that one is all it was about."""
        run.unsure = max(run.unsure, 1, len(run.went)) if not waiting else max(run.unsure, len(run.went) - 0.5, 0.5)

    def listens(self, run: Run, conf: Mapping[str, Any], ids: Iterable[str]) -> None:
        """One waits for something: it may have come while nobody knows how that was."""
        by_state = conf.get("platform") == "state" and not conf.get("attribute") and any(conf.get(k) is not None for k in ("from", "not_from", "to", "not_to"))
        if any(Clock.now < self.past.known(eid)[0 if by_state else 1] for eid in ids if self.past.began.get(eid) is not None):
            self.doubted(run, waiting=True)

    def shared(self) -> None:
        """A script goes on for whoever started it last, or for whoever was first: a call of it took as long as it did here only where nobody else started it
        meanwhile. Those that are over by now aren't played; when it was last started, and who may have been at it, is told by the home."""
        calls = [r for r in self.rec.runs.values() if r.key.startswith("script.") and self.stage.items[r.key].get("mode") != "parallel"]
        for r in calls:
            run, at, held = r.by or (None, 0, False)
            own, near = [x for x in calls if x.key == r.key], CALL if run is not None and run.called and not (run.pace is not None and run.pace.steps) else STEP
            end = self.now if r.t1 is None else r.t1
            by_others = any((x.by or (None,))[0] is not run and any(abs(x.t0 - t) <= near for t in (r.t0, end)) for x in own)
            if run is not None and (run.key not in self.drafts.ids or self.drafts.asis):
                last = quietly(lambda key=r.key: self.past.began[key].attributes.get("last_triggered"))
                last = quietly(lambda last=last: cv.datetime(last)) if isinstance(last, str) else last
                if not isinstance(last, dt.datetime) or self.rec.is_dim(r.key, "last_triggered"):
                    by_others = True
                else:
                    # (it wasn't started then after all, or once more before it was over, and by nobody here)
                    by_others |= (last := last.timestamp()) < r.t0 - SOON or (last <= end + near and all(abs(last - x.t0) > SOON for x in own))
            if by_others or (run is not None and any(self.at_it(eid, r.key, r.t0 - near, end + near) for eid in self.stage.items if eid not in (run.key, r.key))):
                self.doubted(r)
                if run is not None and held:
                    run.unsure = max(run.unsure, 1, at)

    def at_it(self, eid: str, script: str, since: float, until: float) -> bool:
        """May this one have started that script between these two, and be over by now? (One that is still going is played.)"""
        if eid in self.runs or eid in self.drafts.ids or (st := self.past.began.get(eid)) is None or not re.search(rf"\b{re.escape(script)}\b", json.dumps(self.stage.items[eid], default=str)):
            return False
        last = quietly(lambda: st.attributes.get("last_triggered"))
        last = quietly(lambda: cv.datetime(last)) if isinstance(last, str) else last
        if last is None and not self.rec.is_dim(eid, "last_triggered"):
            return False
        # (an automation says anew how many of it are running as each of them ends)
        ended = NEVER if UPDATED in self.rec.times.get(eid, {}) else st.last_updated.timestamp()
        return (not isinstance(last, dt.datetime) or last.timestamp() <= until) and (ended == NEVER or ended >= since)

    def taken_on(self, run: Run) -> None:
        """One begins: which of those at home it is, where that is told."""
        if self.drafts is not None and (run.key not in self.drafts.ids or self.drafts.asis):
            near = [told for at, told in self.told_of(run.key) if abs(at - Clock.now) <= SOON]
            run.pace = near[0] if len(near) == 1 else None
            if run.unsaid is not None and run.pace is not None and run.pace.vars is not None:
                run.unsaid, run.names = {}, run.pace.names

    def told_of(self, eid: str) -> list[tuple[float, Pace]]:
        """Those of its runs of which Home Assistant has a trace: when they began, and how far they had come."""
        return [(self.now - row[0] / 1000, Pace(row[2], self.now)) for row in self.stage.said(eid).get("ran") or () if len(row) > 2]

    def unsure_of(self, run: Run) -> bool:
        return bool(run.unsure) and not (run.pace is not None and run.pace.settles(run))

    def did(self, run: Run, *what: Any) -> None:
        if self.drafts is not None:
            self.drafts.did(run, *what)

    def looked(self, eid: str) -> None:
        """Somebody goes by how it was. A run that did may have got there a little later, and seen what came next."""
        self.read.add(eid)
        run = self.rec.run_now()
        if self.drafts is not None and run is not None and run.key in self.drafts.ids:
            self.drafts.saw.add(eid)
        # (how it is itself, each run takes with it as it begins)
        if run is not None and run.key != eid:
            until = Clock.now + (CALL if run.called and not (run.pace is not None and run.pace.steps) else STEP)
            if any(Clock.now < t <= until and t < self.now for t in self.past.moments(eid)):
                self.doubt()

    # ---- what there may be
    def since(self, who: str) -> float | None:
        """Since when its triggers have been listened for (NEVER: nobody knows; None: they weren't)."""
        st = self.past.began.get(who)
        if st is None or st.state != "on":
            return None
        at = NEVER if CHANGED in self.rec.times.get(who, {}) else st.last_changed.timestamp()
        return at if at < self.now - 1e-3 else None

    def running(self, eid: str) -> tuple[int | None, list[tuple[float, str | None, Any]]] | None:
        """How many of it were, and what is known of when they began. None: none was."""
        st = self.past.began.get(eid)
        if st is None or eid in self.stage.broken:
            return None
        n = st.attributes.get("current")
        if self.rec.is_dim(eid, "current") or (n is None and MORE in self.rec.dim.get(eid, ())):
            n = None
        elif not n and not (n is None and eid.startswith("script.") and st.state == "on"):
            return None
        if n is None and not self.takes(eid):
            return None
        if (ran := self.stage.said(eid).get("ran")) is not None:
            # (one that goes on with one run at a time goes on with the last)
            one = (self.stage.items[eid].get("mode") or "single") in ("single", "restart")
            return n, [(self.now - row[0] / 1000, row[1], Pace(row[2], self.now) if len(row) > 2 else None) for row in (ran[:1] if one else ran)]
        last = st.attributes.get("last_triggered")
        last = quietly(lambda: cv.datetime(last)) if isinstance(last, str) else last
        if n == 1 and isinstance(last, dt.datetime):
            return n, [(last.timestamp(), None, None)]
        return n, []

    def takes(self, eid: str) -> bool:
        """Can it be in the middle of anything? One with no step that waits is over as it begins."""
        text = json.dumps(self.stage.items[eid], default=str)
        return any(x in text for x in TAKES)

    def period(self, conf: Mapping[str, Any], variables: Any) -> float:
        """For how long it waits, in seconds, as it would now. (0: that can't be said before it does.)"""
        try:
            return float(quietly(lambda: cv.positive_time_period(render_complex(waits(conf), dict(variables or {})))).total_seconds())
        except Exception:  # noqa: BLE001 - a template that goes by what the trigger will say
            return 0

    def far(self, armed: Armed, confs: list[Any]) -> float:
        """How long before it goes off one of these may have begun to count."""
        return max(max(p, DAY) if not (p := self.period(c, armed.variables)) or _worked_out(waits(c)) else p for c in confs)

    def asks(self) -> dict[str, Any]:
        """What of the time before it went by, for whoever can look that up: the entities, the runs, and how far back (ms)."""
        runs, ids, drafts = self.runs.keys() | self.drafts.ids, self.read | self.follows, self.drafts
        return {
            "ids": sorted((ids | runs) - {"bench.nothing"}), "runs": sorted(runs), "back": round((self.now - self.first) * 1000),
            **({"did": drafts.told()} if drafts.asis else {"home": True} if drafts.asks() else {}),
        }

    # ---- all of it
    async def go(self) -> None:
        # (there from here on, so that whoever listens now is told apart from it)
        event.async_track_state_change_event(self.hass, ["bench.nothing"], lambda _: None)
        await self.helpers()
        self.drafts = drafts = Drafts(self)
        rec, kept, held = self.rec, self.rec.keep(), {}
        for who, armed in self.stage.armed.items():
            if (on := self.since(who)) is None:
                continue
            confs, far = armed.which(waits), lambda confs, armed=armed: self.far(armed, confs) if confs else 0
            if who in drafts.ids:
                held[who] = armed, drafts.begins(who, on, far(confs)), lambda c: waits(c) or drafts.hears(c)
            elif confs:
                held[who] = armed, max(on, self.now - 1 - far(confs)), waits
        # (and what one that takes its time starts on: an edit of it is told of that, and a check of it is played again after one)
        for who, armed in self.stage.armed.items():
            for conf in armed.which(lambda c, who=who: (who in held and held[who][2](c)) or (self.takes(who) and drafts.hears(c))):
                self.follows |= self.stage.follows_of.get(id(conf), set())
        self.runs = {eid: r for eid in self.stage.items if eid not in drafts.ids | drafts.idle and (r := self.running(eid)) is not None}
        if not held and not self.runs and not drafts.ids:
            return
        rec.led = self
        try:
            await self.played(held)
            for who, (armed, on, _) in held.items():
                for conf in armed.which(waits):
                    if self.since(who) == NEVER or (who, id(conf)) in self.unsure or _worked_out(waits(conf)):
                        await self.may(who, armed, conf, on)
            await self.reconcile()
        finally:
            rec.led = None
            rec.back(kept)
        self.told()

    async def played(self, held: Mapping[str, tuple[Armed, float, Callable[[Any], bool]]]) -> None:
        """The triggers that wait and the runs that were going, all together."""
        plan: list[tuple[float, Callable[[], Any]]] = self.drafts.starts()
        for who, (armed, on, asked) in held.items():

            async def again(who: str = who, armed: Armed = armed, asked: Callable[[Any], bool] = asked) -> None:
                await armed.anew(who, asked, self.in_place)

            plan.append((on, again))
        ents = {}
        for eid, (_, starts) in self.runs.items():
            for at, source, pace in starts:
                plan += self.begun(eid, at, source, pace)
        for who in {*held, *self.runs}:
            if who.startswith("automation.") and who not in self.drafts.ids and (ent := self.entity(who)) is not None:
                ents[who] = ent

                async def fired(variables: dict[str, Any], context: Any = None, skip_condition: bool = False, who: str = who) -> None:
                    self.fired.setdefault(who, []).append((Clock.now, variables, context))

                ent.async_trigger = fired
        try:
            await self.through(plan)
        finally:
            for ent in ents.values():
                del ent.async_trigger

    def entity(self, eid: str) -> Any:
        comp = self.hass.data[DATA_INSTANCES].get(eid.partition(".")[0])
        return comp.get_entity(eid) if comp else None

    def begun(self, eid: str, at: float, source: str | None, pace: Pace | None = None) -> list[tuple[float, Callable[[], Any]]]:
        """One of its runs, begun then: by the trigger that did it, where that can be told."""
        ent, off, over = self.entity(eid), [], []
        if ent is None:
            return []
        armed, there = self.stage.armed.get(eid), self.since(eid) or self.now

        async def heard(*args: Any, **kwargs: Any) -> Any:
            # (0.39.2) until its run has begun. A state trigger without from or to counts anew for each attribute that changes, and lets go of the last count only: the
            # others go on once it is taken away, and started the automation of the scenario once more
            return None if over else await armed.action(*args, **kwargs)

        async def listen(asked: list[Any]) -> None:
            off.append(await armed.attach(Maybe(eid), lambda c: any(c is x for x in asked), heard))
            self.follows |= {e for c in asked for e in self.stage.follows_of.get(id(c), ())}

        plan = []
        if armed is not None and there < at:
            at_once = armed.which(lambda c: not waits(c) and (c["platform"] in WATCHES or c["platform"] in self.stage.classes))
            plan.append((at - SOON, lambda: listen(at_once)))
            if after := armed.which(waits):
                plan.append((max(there, at - SOON - self.far(armed, after)), lambda: listen(after)))

        def go() -> None:
            for x in off:
                x()
            over.append(True)
            by = self.rec.whose(eid, Context(), DOING)
            if eid.startswith("script."):
                # (one that a run of ours has just called is there already)
                if not any(r.key == eid and at - SOON <= r.t0 for r in self.rec.runs.values()):
                    UNSAID.set(eid)
                    self.hass.async_create_task(ent.async_turn_on(variables=dict((pace and pace.vars) or {}), context=by, wait=False), eager_start=True)
                    UNSAID.set(None)
                return
            # (one that is counting for the scenario too is told of twice)
            fired = list({(round(x[0], 2), quietly(lambda x=x: x[1]["trigger"].get("idx"))): x for x in self.fired.get(eid, ()) if x[0] >= at - SOON and (source is None or quietly(lambda x=x: x[1]["trigger"].get("description")) == source)}.values())
            variables, context = fired[0][1:] if len(fired) == 1 else ({"trigger": self.untold(eid)}, by)
            UNSAID.set(eid if len(fired) != 1 and not source else None)
            self.hass.async_create_task(type(ent).async_trigger(ent, variables, context, skip_condition=True), eager_start=True)
            UNSAID.set(None)

        return [*plan, (at, go)]

    def untold(self, eid: str) -> Any:
        """What started it, where nobody knows. (Home Assistant looks for its place in the list before the run has begun, which nothing goes by.)"""

        def look(_: str | None) -> None:
            if _aloud() or ((run := self.rec.run_now()) is not None and run.acted):
                self.rec.lean(eid, "@trigger")

        return Watched({"platform": None}, look)

    # ---- helpers that wait by themselves
    async def helpers(self) -> None:
        """On once a door has been open for a minute; off thirty seconds after the last movement. One of which it can't be told whether it is waiting, and
        until when, isn't known from here on."""
        feeds = self.stage.feeds
        for eid in list(feeds.rules):
            ent = feeds._entity(eid)  # noqa: SLF001
            if hasattr(ent, "_delay_cancel") and not await (self.delayed(eid, ent) if hasattr(ent, "_async_template_startup") else self.started(eid, ent)):
                feeds._gone(eid)  # noqa: SLF001
        for eid, ent in self.stage.messaged.items():
            # (a message that changes nothing makes it wait anew, and nothing says when there was one)
            if (ent._config or {}).get("off_delay") is not None and (st := self.past.began.get(eid)) is not None and st.state == "on":  # noqa: SLF001
                feeds._gone(eid)  # noqa: SLF001

    async def started(self, eid: str, ent: Any) -> bool:
        """One that something starts: it said how it was as it was last started."""
        st, conf = self.past.began.get(eid), ent._config  # noqa: SLF001
        on = st is not None and st.state == "on"
        spans = [conf.get(k) for k, may in (("delay_on", not on), ("delay_off", on), ("auto_off", on)) if may and conf.get(k) is not None]
        if not spans or st is None:
            return True
        if any(_worked_out(x) for x in spans) or REPORTED in self.rec.times.get(eid, {}):
            return False
        return st.last_reported.timestamp() + max(cv.positive_time_period(x).total_seconds() for x in spans) < self.now

    async def delayed(self, eid: str, ent: Any) -> bool:
        """One that goes by how things are, once they have been so for a while."""
        spans = [x.total_seconds() for x in (ent._delay_on, ent._delay_off) if isinstance(x, dt.timedelta)]  # noqa: SLF001
        if not spans:
            return True
        st, said = self.past.began.get(eid), eid in self.stage.feeds.known
        is_on = {"on": True, "off": False}.get(st.state) if st is not None else None
        begin, before = self.now - max(spans) - 1, [True, False]
        if said and CHANGED not in self.rec.times.get(eid, {}):
            begin, before = max(begin, st.last_changed.timestamp()), [is_on]
        read, self.read = self.read, set()
        ends = [await self.since_then(ent, begin, was) for was in before]
        # (what it went by isn't known for all of that time. It is as it is, though, where it would be so by now whatever it was when that began)
        if any(guessed for _, guessed, _ in ends) and (known := [k for e in self.read for k in self.past.known(e) if begin < k < self.now]):
            # (from right before that: what it wasn't then is known. A wait that begins as that changes is known too; one that was there already began who knows when)
            at = max(known)
            ends = [await self.since_then(ent, at - JUST * 0.9, was) for was in (True, False)]
            ends = [(is_so, guessed or (due is not None and not any(abs(due - x - at) < JUST * 0.4 for x in spans)), due and round(due, 2)) for is_so, guessed, due in ends]
            if any(guessed for _, guessed, _ in ends):
                ends = [await self.since_then(ent, at, was) for was in (True, False)]
                ends = [(is_so, guessed or due is not None, due) for is_so, guessed, due in ends]
        read |= self.read
        self.read = read
        is_so, guessed, _ = ends[-1]
        if len({(so, by, due and round(due, 2)) for so, by, due in ends}) == 1 and not guessed and (is_so is is_on or not said):
            if not said and is_so is not is_on:
                st = quietly(lambda: State(eid, "on" if is_so else "off", st.attributes, st.last_changed, st.last_reported, st.last_updated, st.context, False))
                self.hass.states.put(st)
                self.past.began[eid] = self.stage.began[eid] = self.stage.worked[eid] = st
            return True
        if ent._delay_cancel:  # noqa: SLF001
            ent._delay_cancel()  # noqa: SLF001
            ent._delay_cancel = None  # noqa: SLF001
        ent._attr_is_on = is_on  # noqa: SLF001
        return False

    async def since_then(self, ent: Any, begin: float, was: bool | None) -> tuple[bool | None, bool, float | None]:
        """It has been there since then, and was this: how it is as the scenario begins, whether it went by what isn't known, and until when it waits."""
        there = {id(h) for h in self.loop._scheduled}  # noqa: SLF001

        def start() -> None:
            ent._attr_is_on = was  # noqa: SLF001
            ent._async_template_startup(None)  # noqa: SLF001

        kept, self.rec.led, self.guessed = self.rec.keep(), self, False
        try:
            with self.in_place():
                self.let_go(ent)
                await self.through([(begin, start)])
            return ent._attr_is_on, self.guessed, min((h.when() for h in self.loop._scheduled if not h.cancelled() and id(h) not in there), default=None)  # noqa: SLF001
        finally:
            self.rec.led, self.guessed = None, None
            self.rec.back(kept)

    @staticmethod
    def let_go(ent: Any) -> None:
        ent._async_remove_template_result_info()  # noqa: SLF001
        if ent._delay_cancel:  # noqa: SLF001
            ent._delay_cancel()  # noqa: SLF001
            ent._delay_cancel = None  # noqa: SLF001

    @contextmanager
    def in_place(self) -> Iterator[None]:
        """Whoever listened first is told first: a helper is on by the time an automation that starts on the same door asks. What is set up again here was there all
        along, and is told where it was."""
        was = {eid: list(jobs) for eid, jobs in self._told().items()}
        yield
        for eid, jobs in self._told().items():
            before, now = was.get(eid, []), {id(job) for job in jobs}
            there = {id(job) for job in before}
            if (at := next((i for i, job in enumerate(before) if id(job) not in now), None)) is not None:
                at = sum(id(job) in now for job in before[:at])
                stay = [job for job in jobs if id(job) in there]
                jobs[:] = [*stay[:at], *(job for job in jobs if id(job) not in there), *stay[at:]]

    def _told(self) -> dict[str, list[Any]]:
        """An entity → who is told of it, in turn: Home Assistant's own lists."""
        return self.hass.data[event._TRACK_STATE_CHANGE_DATA].callbacks  # noqa: SLF001

    # ---- the clock put back
    async def through(self, plan: Iterable[tuple[float, Callable[[], Any]]], only: set[str] | None = None) -> None:
        """From the first of these until the scenario begins: each done at its time, and everything (only: these) as it was, and told to those who weren't
        there before."""
        states, past = self.hass.states, self.past
        self.home = {id(job): job for job in self._jobs(None)}
        plan = sorted(plan, key=lambda x: x[0])
        begin = min((t for t, _ in plan), default=self.now)
        self.first = min(self.first, begin)
        moved = [e for e, st in past.began.items() if (only is None or e in only) and (e in self.rec.times or e in past.instead or st.last_reported.timestamp() > begin)]
        steps = [(t, 1, n, do) for n, (t, do) in enumerate(plan)]
        for eid in moved:
            steps += [(t, 0, next(_N), lambda eid=eid, t=t: self.becomes(eid, t)) for t in past.moments(eid) if begin < t <= self.now]
            # (said again, it is what it was: nobody is told, and it has been heard of)
            steps += [(t, 0, next(_N), lambda eid=eid, t=t: self._put(eid, past.at(eid, t))) for t in past.heard(eid) - past.moments(eid) if begin < t < self.now]
        starting, Clock.starting = Clock.starting, False
        try:
            Clock.now = begin
            for eid in moved:
                self._put(eid, past.at(eid, begin))
            for t, _, _, do in sorted(steps, key=lambda x: x[:3]):
                await self.loop.to(t)
                if (doing := do()) is not None:
                    await doing
                await self.loop.still()
            await self.loop.to(self.now)
        finally:
            Clock.now, Clock.starting = self.now, starting
            for eid in moved:
                states.put(past.began[eid])

    def _put(self, eid: str, st: State | None) -> None:
        if st is None:
            self.hass.states.drop(eid)
        else:
            self.hass.states.put(st)

    def _jobs(self, eid: str | None) -> list[Any]:
        """Who listens to it (None: to anything): Home Assistant's own lists."""
        return [*(job for e, jobs in list(self._told().items()) if eid in (None, e) for job in jobs), *(x[0] for x in self.hass.bus._listeners.get("state_changed", ()))]  # noqa: SLF001

    def becomes(self, eid: str, t: float) -> None:
        old, new = self.past.at(eid, t - 1e-6), self.past.at(eid, t)
        self._put(eid, new)
        told = [job for job in self._jobs(eid) if id(job) not in self.home]
        if told:
            self.read.add(eid)
        ev = Event("state_changed", {"entity_id": eid, "old_state": old and self.rec.handed(old), "new_state": new and self.rec.handed(new)}, time_fired_timestamp=t, context=(new or old).context if new or old else None)
        # (nobody knows when that was, but that it was by now: who begins to wait by it, or no longer does, may have done so at any time before)
        some_time = t >= self.now and any(v.at is None for v in self.past.versions(eid))
        waits_ = {id(h): at for *at, h in self.pending()} if some_time else {}
        for job in told:
            self.hass.async_run_hass_job(job, ev)
        if some_time:
            now = {id(h): at for *at, h in self.pending()}
            self.unsure |= {(who, id(conf)) for h in waits_.keys() ^ now.keys() for who, conf in ({**waits_, **now}[h],)}

    # ---- one that went by what isn't known
    async def may(self, who: str, armed: Armed, conf: Any, on: float) -> None:
        """Whether it may be counting, and by when at the earliest that would be over: as Home Assistant has it, had what isn't known been this or that."""
        read, open_ = (who, id(conf)) in self.unsure, _worked_out(waits(conf))
        waiting, worlds = [h[2] for h in self.pending() if h[0] == who and h[1] is conf], []
        late: bool | dict[str, Any] = False
        if read and conf["platform"] == "template":
            late = self.true(conf, armed.variables)
        elif read or open_:
            late, worlds = await self.otherwise(who, armed, conf, on, read, open_)
        # (nobody knows whether anyone was listening by then, but for that it is as it would be)
        if late or read or self.since(who) == NEVER:
            for handle in waiting:
                handle.cancel()
        if late is not False:
            await self.any_moment(who, armed, conf, on, late)
        elif read or self.since(who) == NEVER:
            for instead in [*([{}] if waiting else []), *worlds]:
                await self.world(who, armed, conf, on, instead, keep=True)

    async def any_moment(self, who: str, armed: Armed, conf: Any, on: float, late: bool | dict[str, Any]) -> None:
        """It may be counting for longer than anybody knows, and then that may be over as soon as any time goes by. Not where what is done before that ends it (a
        door shut again at the very start): Home Assistant says so of one that would be counting for years. late: had it been this; or true: it can't be asked."""
        me = Maybe(who, late=True)
        if isinstance(late, dict):
            on = max(self.since(who), min(on, *(rows[-1][0] - 3 for rows in late.values()))) if late else on
            late = await self.world(who, armed, conf, on, late, keep=True, as_if=_for(conf, 3650 * DAY), me=me) is None
        # (what it was waiting for as the scenario begins. A door shut and opened again before any time goes by waits anew, and that is no doubt)
        then = [h for whose, _, h in self.pending() if whose is me]

        def still() -> bool:
            if late:
                return conf["platform"] != "template" or self.true(conf, armed.variables)
            is_so = any(not h.cancelled() for h in then)
            for whose, _, h in self.pending():
                if whose is me:
                    h.cancel()
            return is_so

        self.late.append((who, still))

    def moves(self) -> None:
        """Time is about to go by, for the first time or again."""
        late, self.late = self.late, []
        for who in dict.fromkeys([who for who, still in late if still()]):
            self.counted(who)

    async def otherwise(self, who: str, armed: Armed, conf: Any, on: float, read: bool, open_: bool) -> tuple[bool | dict[str, Any], list[Any]]:
        """With each thing it listens to another before it is known what it was: may it have been counting for nobody knows how long (had it been this; or
        true: it can't be asked); and if not, those with which it is, since a moment that is known."""
        worlds, there = [], self.since(who)
        # (for how long it waits isn't known either: then it is only asked whether it may be waiting at all)
        ages = _for(conf, 3650 * DAY) if read and open_ else None
        if ages and await self.world(who, armed, conf, on, as_if=ages) is not None:
            return {}, []
        for eid in sorted(self.stage.follows_of.get(id(conf), ())):
            if self.past.began.get(eid) is None:
                continue
            if read and (self.vague(eid, conf) or self.beside(eid, conf)):
                return True, []
            state, all_ = self.past.known(eid)
            # (one that names no state starts on any change of it)
            any_ = conf["platform"] == "state" and not conf.get("attribute") and all(conf.get(k) is None for k in ("from", "not_from", "to", "not_to"))
            goes = any_ or conf["platform"] in self.stage.classes or conf.get("attribute") or conf.get("value_template")
            # (its state, before that is known; and what else it was, before that is)
            for known, by_state in ((state, True), *([(all_, False)] if goes else [])):
                # (known for as long as it was listened to, or as far back as was looked)
                if known <= there or (known <= on and not open_) or (known > on and not read):
                    continue
                known, exact = max(known, on), known < self.now and known in self.past.moments(eid)
                st = quietly(lambda eid=eid, known=known: State(eid, str((x := self.past.at(eid, known) or self.past.began[eid]).state), dict(x.attributes), validate_entity_id=False))
                # (where nobody knows since when it had that state, it may have had it before that too)
                was = _may_have_been(st, conf, by_state, self.stage.classes.get(conf["platform"])) + ([st] if by_state and self.past.versions(eid)[-1].since is None else [])
                for then in was:
                    due = await self.world(who, armed, conf, max(there, min(on, known - 3)), {eid: [(known, then)]}, as_if=ages)
                    if due is not None and (ages or not exact):
                        return {eid: [(known, then)]}, []
                    # ... and so for who knows how long: then it may be over any moment
                    for first in was:
                        if first is not then and (at := await self.world(who, armed, conf, max(there, min(on, known - 3)), {eid: [(known - 1, first), (known, then)]}, as_if=ages)) is not None and (due is None or at < due - 0.5):
                            return {eid: [(known - 1, first), (known, then)]}, []
                    if due is not None:
                        worlds.append({eid: [(known, then)]})
        return False, worlds

    async def world(self, who: str, armed: Armed, conf: Any, on: float, instead: dict[str, list[tuple[float, State]]] | None = None, *, keep: bool = False, as_if: Any = None, me: Maybe | None = None) -> float | None:
        """The same again for this one trigger (as_if: this in its place), with these taken to have been otherwise. When is what it is counting over, if it is? keep:
        then it goes on, and is told of when it is over, in place of the automation."""
        me, off, due = me or Maybe(who), [], []

        async def over(*_: Any, **__: Any) -> None:
            # (what it starts on after that is its automation's own to say)
            if self.rec.led is None and any(abs(Clock.now - at) < 0.01 for at in due):
                self.counted(who)

        async def listen() -> None:
            off.append(await armed.attach(me, lambda c: c is conf, over, _open(as_if or conf)))

        self.past.instead = instead or {}
        try:
            await self.through([(on, listen)], self.read | self.past.instead.keys() | self.stage.follows_of.get(id(conf), set()))
        finally:
            self.past.instead = {}
        due += sorted(h[2].when() for h in self.pending() if h[0] is me)
        if not due or not keep:
            for x in off:
                x()
        return due[0] if due else None

    def pending(self) -> list[tuple[Any, Any, Any]]:
        return [(*at, h) for h in self.loop._scheduled if not h.cancelled() and (at := (h._context or {}).get(ATTACH)) is not None]  # noqa: SLF001

    def true(self, conf: Any, variables: Any) -> bool:
        """Is it so now, or may it be, for all that is known?"""
        self.guessed = False
        try:
            return bool(result_as_boolean(conf["value_template"].async_render(variables))) or self.guessed
        except Exception:  # noqa: BLE001 - one that can't be worked out isn't true
            return self.guessed
        finally:
            self.guessed = None

    def vague(self, eid: str, conf: Any) -> bool:
        """Isn't it known how what it goes by of this one is now?"""
        if not (dim := self.rec.dim.get(eid)):
            return False
        if attr := conf.get("attribute"):
            return self.rec.is_dim(eid, attr) or (MORE in dim and attr not in self.past.began[eid].attributes)
        return "" in dim or bool(conf.get("value_template")) or conf["platform"] in self.stage.classes

    def beside(self, eid: str, conf: Any) -> bool:
        """Does it work out its number from others too? (What those may have been is no question that can be put to it.)"""
        return isinstance(tpl := conf.get("value_template"), Template) and conf["platform"] == "numeric_state" and any(x != eid for x in set().union(*goes_by(tpl)))

    def counted(self, who: str) -> None:
        """It may have been counting, and that would be over now."""
        self.rec.add("note", who, cause=None, code="counting", gap="waiting", warn=True)
        self.rec.doubt()

    # ---- the runs
    async def reconcile(self) -> None:
        """Those that are going now are the ones that were at home; or it isn't known what those do from here on."""
        self.shared()
        rec, bad = self.rec, {eid for eid, (_, starts) in self.runs.items() if not starts and self.stage.said(eid).get("ran") is None} | self.drafts.settle()
        while True:
            going: dict[str, list[Run]] = {}
            for r in rec.runs.values():
                if r.taken and not r.over:
                    going.setdefault(r.key, []).append(r)
            out = {eid for eid, rs in going.items() if (eid not in self.runs and eid not in self.drafts.ids) or eid in bad}
            for eid, (n, starts) in self.runs.items():
                rs = going.get(eid, [])
                unsure = any(self.unsure_of(r) for r in (rs if n is not None else rec.runs.values()) if r.key == eid)
                if (n is not None and len(rs) != n) or (unsure and (rs or self.takes(eid))) or any(r.pace is not None and not r.pace.is_there(r) for r in rs) or not self.fits(eid):
                    bad.add(eid)
                    out |= {eid} & going.keys()
            if not out:
                break
            for eid in sorted(out):
                ent = self.entity(eid)
                await (ent.action_script if eid.startswith("automation.") else ent.script).async_stop()
                for r in going[eid]:
                    r.over = True
            await self.loop.still()
        self.bad = sorted(bad)

    def fits(self, eid: str) -> bool:
        """An automation says anew how many of it are running as one begins, and as one ends: the last time it did is told by the home; and a script has been on since
        the first of those that came one after the other. (Of one that waited for its turn nobody says when that came.)"""
        times, runs, queued = self.rec.times.get(eid, {}), [r for r in self.rec.runs.values() if r.key == eid], self.stage.items[eid].get("mode") == "queued"
        if eid.startswith("script."):
            return not queued or (CHANGED not in times and any(abs(r.t0 - self.past.began[eid].last_changed.timestamp()) <= SOON for r in runs))
        if UPDATED in times:
            return not queued
        # (a run that called something may have ended later at home, for as long as that took. None began later for it)
        last, moments = self.past.began[eid].last_updated.timestamp(), [m for r in runs for m in ((r.t0, SOON), *([(r.t1, CALL if r.called else SOON)] if r.t1 else []))]
        return any(abs(last - at) <= by for at, by in moments) and all(at <= last + by for at, by in moments)

    def told(self) -> None:
        """The scenario begins: what goes on from before, and what of that isn't known."""
        rec = self.rec
        rec.runs = {k: r for k, r in rec.runs.items() if r.taken and not r.over}
        for r in rec.runs.values():
            r.cause = rec.add("note", r.key, cause=None, code="underway", began=round(r.t0 * 1000))
        if not self.drafts.ids & {*self.bad}:
            self.drafts.differ()
        for eid in self.bad:
            why = self.drafts.why(eid)
            rec.add("note", eid, cause=None, code=why, gap=why, warn=True)
            rec.doubt()


def _for(conf: Mapping[str, Any], seconds: float) -> dict[str, Any]:
    """The same, but that it waits for this long."""
    told = {"for": dt.timedelta(seconds=seconds)}
    return {**conf, **told} if conf.get("for") else {**conf, "options": {**conf["options"], **told}}


def _open(conf: Mapping[str, Any]) -> Mapping[str, Any]:
    """The same, but that a number it works out from what nobody knows (NOBODY_KNOWS) is out of its bounds. What a template would make of it can't be found by
    trying some: there is always another."""
    if conf["platform"] != "numeric_state" or not isinstance(tpl := conf.get("value_template"), Template):
        return conf
    out = -1e9 if conf.get("above") is not None else 1e9
    return {**conf, "value_template": Template(f"{{% if state.state == '{NOBODY_KNOWS}' or '{NOBODY_KNOWS}' in state.attributes %}}{out}{{% else %}}{tpl.template}{{% endif %}}", tpl.hass)}


def _worked_out(value: Any) -> bool:
    """Is it said by a template?"""
    if isinstance(value, Mapping):
        return any(_worked_out(v) for v in value.values())
    return isinstance(value, Template) or (isinstance(value, str) and "{" in value)


def ask_openly(cls: Any) -> None:
    """A trigger with a class of its own says itself whether it goes off as this becomes that. From what nobody knows, it may."""
    asks = getattr(cls, "is_valid_transition", None)
    if asks is None or getattr(asks, "open", False):
        return

    def may(self: Any, was: State, now: State) -> bool:
        return quietly(lambda: was.state == NOBODY_KNOWS or NOBODY_KNOWS in was.attributes) or bool(asks(self, was, now))

    may.open = True  # type: ignore[attr-defined]
    cls.is_valid_transition = may


def _may_have_been(st: State, conf: Mapping[str, Any], by_state: bool, cls: Any = None) -> list[State]:
    """What it may have been before it was this: any that this trigger may take for another. By its state, or by the rest of it."""
    if (conf["platform"] == "numeric_state" and conf.get("value_template")) or getattr(getattr(cls, "is_valid_transition", None), "open", False):
        # (anything that its template makes a number out of bounds of, or that it goes off from: _open, ask_openly)
        return [State(st.entity_id, NOBODY_KNOWS, st.attributes, validate_entity_id=False)] if by_state else [State(st.entity_id, st.state, {**st.attributes, NOBODY_KNOWS: ""}, validate_entity_id=False)]
    if conf["platform"] == "state":
        # (one of each kind there is: by which of what it names it is, and one that it doesn't name. Two of each: it may be the one that it is now)
        kinds: dict[tuple[bool, ...], list[Any]] = {}
        named = [v if isinstance(v, (list, tuple, set)) else [v] for k in ("from", "not_from", "to", "not_to") if (v := conf.get(k)) is not None]
        for x in (NOBODY_KNOWS, "off", "on", *(v for vs in named for v in vs)):
            if len(of := kinds.setdefault(tuple(x in vs for vs in named), [])) < 2 and not any(type(x) is type(y) and x == y for y in of):
                of.append(x)
        some = [x for of in kinds.values() for x in of]
        if by_state:
            return [State(st.entity_id, x, st.attributes, validate_entity_id=False) for x in some if isinstance(x, str) and x != st.state]
        return [State(st.entity_id, st.state, {k: v for k in (*st.attributes, NOBODY_KNOWS)}, validate_entity_id=False) for v in (None, *some)]
    # (what is left is a number with bounds, or a device that became this or that: beyond either bound, and something else)
    if by_state:
        return [State(st.entity_id, x, st.attributes, validate_entity_id=False) for x in (NOBODY_KNOWS, "-1000000000", "1000000000") if x != st.state]
    return [State(st.entity_id, st.state, dict.fromkeys((*st.attributes, NOBODY_KNOWS), v), validate_entity_id=False) for v in (None, -1e9, 1e9)]


async def lead_up(stage: Any) -> None:
    """Before the first step of a scenario."""
    stage.lead = Lead(stage)
    await stage.lead.go()
