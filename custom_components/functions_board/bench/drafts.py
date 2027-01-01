"""An automation or a script that was another version at home (0.39.0b16, an outside review): an edit that is tried, or a check made before one.

That one of it is running, since when, and that the last is over, is so of the version the home had. A run that would be over by now with a delay of a minute is in
the middle of one of five. So none of it is taken over: Home Assistant is given the other version as it was given the home's, everything it listens to
becomes what it became, and it starts, waits and ends by itself. What it is in the middle of as the scenario begins is its own.

The same is done with the version the home had (`asis`: host.py asks for it), for two things. It has to come to what the home says it came to, each start of
it when it was: where it doesn't, something started or held it that nobody here knows of, and then nobody knows what the other would have done either. And what
the two have done by then is held against each other: a light that one of them has turned off and the other hasn't is, for the other, not as the home has it.

Those that run one of these, and those that these run, are in it with them: how long the one takes is how long the other does."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
import datetime as dt
import json
from typing import Any

from homeassistant.core import Context, State
from homeassistant.helpers import config_validation as cv

from . import calls
from .clock import Clock
from .record import UNSAID, Run, plain, quietly
from .unsure import CHANGED, DOING, NEVER, TIMES

DAY = 86400.0
# a start is the same one when it is this near, and a run may be this long about what it has others do
SOON, CALL = 2.0, 10.0
# so many starts are all that is told of an item (pastevents.py, MAX_RAN)
STARTS = 20
# what a start is said to have come from (Home Assistant's own words) that is told of nowhere but in the moment
ELSEWHERE = ("event '", "mqtt topic ", "webhook", "Tag scanned", "Home Assistant st")
# what goes by the home's states and the time, and so can be played again. (What comes from elsewhere left nothing behind)
WATCHES = {"state", "numeric_state", "template", "time", "time_pattern", "sun", "zone"}


def _seconds(value: Any) -> float:
    """As long as it says, or a day where it only says so as it begins."""
    try:
        return min(DAY, cv.positive_time_period(value).total_seconds())
    except Exception:  # noqa: BLE001 - a template, or parts that are
        return DAY


def longest(steps: Iterable[Any], of: Callable[[str], float]) -> float:
    """For how long a run of these steps may be going, at most (a day: for as long as you like). of: ... one of a script's."""
    return min(DAY, sum(_step(s, of) for s in steps if isinstance(s, Mapping) and s.get("enabled") is not False))


def _step(s: Mapping[str, Any], of: Callable[[str], float]) -> float:
    if "delay" in s:
        return _seconds(s["delay"])
    if "wait_template" in s or "wait_for_trigger" in s:
        return _seconds(s["timeout"]) if s.get("timeout") is not None else DAY
    if "repeat" in s:
        r = s["repeat"]
        once = longest(r.get("sequence") or (), of)
        n = r["count"] if isinstance(r.get("count"), int) else len(r["for_each"]) if isinstance(r.get("for_each"), list) else DAY
        return once and n * once
    if "choose" in s or "if" in s or "parallel" in s:
        ways = [*(x.get("sequence") or () for x in (*(s.get("choose") or ()), *(s.get("parallel") or ()))), *(s.get(k) or () for k in ("default", "then", "else"))]
        return max((longest(x, of) for x in ways), default=0.0)
    if "sequence" in s:
        return longest(s["sequence"], of)
    name = s.get("action") or s.get("service")
    if name is not None and not isinstance(name, str):  # (which it is is worked out as it is called)
        return DAY
    dom, _, svc = (name or "").partition(".")
    return of(name) if dom == "script" and svc not in ("turn_on", "turn_off", "toggle", "reload") else 0.0


class Drafts:
    """Those of a scenario's items that were another version at home, with those that go with them. (None, most often.)"""

    def __init__(self, lead: Any) -> None:
        self.lead, self.stage, self.now = lead, lead.stage, lead.now
        play = self.stage.play
        self.other: dict[str, Any] = play.get("drafted") or {}  # each that was another version → that one's config (None: nobody can say which it was)
        self.asis, self.athome = bool(play.get("asis")), play.get("athome")
        self.acts: list[tuple[float, str, str, list[str]]] = []  # what they have had done: when, what, whole, and to which entities
        self.outside: dict[str, list[tuple[float, str | None]]] = {}  # the starts of theirs that nothing here accounts for
        self.saw: set[str] = set()  # what they went by
        self._other: set[str] | None = None
        self.ran: list[Run] | None = None  # their runs, once all that is played
        self.lost = False  # one of them was started by something nobody can play again
        # (0.39.2) of these nobody knows which version there was: Home Assistant was started since, and the list of changes doesn't go back so far. It may well
        # have been this one. idle: ... and a run of this one is over as it begins, so it is in the middle of nothing, whichever that was
        self.untold = {eid for eid, cfg in self.other.items() if not cfg and eid in self.stage.items}
        self.idle = {eid for eid in self.untold if not self._long(self._steps(eid))}
        self.ids = self._with() if self.other else set()
        self.idle -= self.ids
        self.spans = {eid: self._span(eid) for eid in self.ids}
        # (one that has a script started is over before that is)
        self.window = min(DAY, max((s for e, s in self.spans.items() if e.startswith("automation.")), default=0.0) + sum(s for e, s in self.spans.items() if e.startswith("script.")))
        if not self.window:
            self.ids, self.spans = set(), {}

    def _with(self) -> set[str]:
        text = {eid: json.dumps([cfg, self.other.get(eid)], default=str) for eid, cfg in self.stage.items.items()}
        runs = {eid: {m[0] for m in calls.WORD.finditer(t) if m[1] == "script" and m[0] in text and m[0] != eid} for eid, t in text.items()}
        out: set[str] = {e for e in self.other if e in text and e not in self.idle}
        while more := {x for e, by in runs.items() for x in (by if e in out else {e} if by & out else ())} - out:
            out |= more
        return out - self.stage.broken.keys()

    def _span(self, eid: str) -> float:
        """How long ago one of its runs may have begun that is going still, in either version: with those that wait for their turn. (Where nobody knows the one the
        home had, in this one: it was a day, and an automation that only turns something off was in the middle of a run for a day after it had started.)"""
        cfg = self.stage.items[eid]
        long = max(self._long(self._steps(eid)), self._long(self._as_steps(self.other[eid])) if self.other.get(eid) else 0.0)
        return min(DAY, long * (int(cfg.get("max") or 10) if cfg.get("mode") == "queued" else 1) + CALL) if long else 0.0

    def _long(self, steps: Any, within: tuple[str, ...] = ()) -> float:
        def of(eid: str) -> float:
            if eid in within or eid not in self.stage.items:
                return DAY
            both = [self._steps(eid), *([self._as_steps(self.other[eid])] if self.other.get(eid) else [])]
            return max(self._long(x, (*within, eid)) for x in both)

        return DAY if steps is None else longest(steps, of)

    def _steps(self, eid: str) -> Any:
        ent = self.lead.entity(eid)
        return getattr(getattr(ent, "action_script", None) or getattr(ent, "script", None), "sequence", None)

    @staticmethod
    def _as_steps(cfg: Mapping[str, Any]) -> Any:
        try:
            return cv.SCRIPT_SCHEMA(cfg.get("actions") or cfg.get("action") or cfg.get("sequence") or [])
        except Exception:  # noqa: BLE001 - one that Home Assistant wouldn't take
            return None

    # ---- what is played of them
    def hears(self, conf: Mapping[str, Any]) -> bool:
        """Does this trigger go by the home's states or the time, so that it can be told of them again?"""
        return conf["platform"] in WATCHES or conf["platform"] in self.stage.classes

    def _elsewhere(self, cfg: Mapping[str, Any] | None) -> list[Any]:
        """Those of its triggers that go by something else: an event, a message, a device."""
        out, todo = [], [cfg.get("triggers", cfg.get("trigger")) if cfg else None]
        while todo:
            t = todo.pop()
            if isinstance(t, list):
                todo += t
            elif isinstance(t, Mapping):
                if "triggers" in t:
                    todo.append(t["triggers"])
                elif t.get("enabled") is not False and (kind := t.get("trigger") or t.get("platform")) not in WATCHES and kind not in self.stage.classes:
                    out.append(t)
        return out

    def _unheard(self, eid: str) -> bool:
        """What the version the home had made nothing of left nothing behind, and this one may have made something of it: something that isn't told of
        again, where this one listens to other of those or asks something else of them, or where that one was busy and this one wasn't."""
        cfg, other = self.stage.items[eid], self.other.get(eid) or self.stage.items[eid]
        if eid.startswith("automation."):
            mine, theirs = self._elsewhere(cfg), self._elsewhere(other)
            if not mine and not theirs:
                return False
            if mine and eid in self.untold:  # (which of them that one made something of, nobody can say)
                return True
            asks = [[c.get(k) for k in ("conditions", "condition", "trigger_variables", "variables")] for c in (cfg, other)]
            if mine != theirs or (asks[0] != asks[1] and any(asks[1][:2])):
                return True
        if (other.get("mode") or "single") == "restart":
            return False
        went = sorted((r.t0, r.t1 if r.over else self.now) for r in self._runs(eid))
        for since, until in (self.athome or {}).get("went", {}).get(eid, ()):
            at = since
            for a, b in went:
                if a <= at + SOON:
                    at = max(at, b)
            if at < until - SOON and self._late(until):
                return True
        return False

    def begins(self, eid: str, since: float, far: float) -> float:
        """From when on it is told: a run that isn't there may have kept one of it from starting, so it begins well before the first that may be going still."""
        one_after_another = (self.stage.items[eid].get("mode") or "single") in ("single", "queued")
        return max(since, self.now - 1 - min(max(DAY, self.window), self.window * (4 if one_after_another else 1)) - far)

    def starts(self) -> list[tuple[float, Callable[[], Any]]]:
        """Those of its starts that were made from elsewhere: by a call, by an event nothing is left of. When they were is told; and of the version the home didn't
        have, those that it had but that nothing here started."""
        plan = []
        for eid in self.ids:
            rows = self._rows(eid) if self.asis else [(at, source) for at, source in ((self.athome or {}).get("outside") or {}).get(eid, ())]
            plan += [(at, lambda eid=eid, at=at, source=source: self._start(eid, at, source)) for at, source in rows or ()]
        return plan

    def _start(self, eid: str, at: float, source: str | None) -> None:
        rec, ent = self.stage.rec, self.lead.entity(eid)
        if ent is None or (self.asis and any(abs(r.t0 - at) <= SOON for r in self._runs(eid))):
            return
        if self.asis:
            # (by one of those that were told of it here: that one should have started it, and didn't)
            here = eid.startswith("automation.") and (self.stage.said(eid).get("ran") is None or (source is not None and not (self._elsewhere(self.stage.items[eid]) and source.startswith(ELSEWHERE))))
            self.lost = self.lost or here
            self.outside.setdefault(eid, []).append((at, source))
        by = rec.whose(eid, Context(), DOING)
        # (what the home's version was handed is told of that one)
        told = next((p.vars for t, p in self.lead.told_of(eid) if abs(t - at) < 0.01 and p.vars), {}) if self.asis else {}
        UNSAID.set(eid)
        if eid.startswith("script."):
            self.stage.hass.async_create_task(ent.async_turn_on(variables=dict(told), context=by, wait=False), eager_start=True)
        else:
            self.stage.hass.async_create_task(ent.async_trigger({"trigger": self.lead.untold(eid)}, by, skip_condition=self.asis or source is None), eager_start=True)
        UNSAID.set(None)

    def did(self, run: Run, dom: str, svc: str, data: Mapping[str, Any], target: Mapping[str, Any]) -> None:
        """One of them calls this, before the scenario begins: done to nobody, and kept."""
        if run.key not in self.ids or dom in calls.MESSAGES or f"{dom}.{svc}" in calls.NOTHING:
            return
        whole = {**data, **target}
        self.acts.append((Clock.now, f"{dom}.{svc}", json.dumps(plain(whole), sort_keys=True, default=str), sorted(self._reached(whole))))

    def _reached(self, whole: Mapping[str, Any]) -> set[str]:
        """The entities a call is for, whichever way it names them."""
        hass = self.stage.hass
        try:
            got = calls.targets(hass, whole)
            ents = {*got.referenced, *got.indirectly_referenced}
        except Exception:  # noqa: BLE001 - it takes what it is for in a way of its own
            ents = set()
        ents |= calls._named(hass, whole, set())  # noqa: SLF001
        return ents | {e for s in ents if s.startswith("scene.") for e in _set_by(self.stage, s)}

    def _does(self, eid: str) -> set[str]:
        """What another of these may do something to, by its steps."""
        cfg, out = self.stage.items[eid], {eid}
        todo = [cfg.get(k) for k in ("actions", "action", "sequence")]
        while todo:
            s = todo.pop()
            if isinstance(s, list):
                todo += s
            elif isinstance(s, Mapping):
                if isinstance(name := s.get("action") or s.get("service"), str) or s.keys() & {"device_id", "scene"}:
                    whole = {**_flat(s.get("data")), **_flat(s.get("target")), **{k: s[k] for k in ("entity_id", "device_id") if k in s}, **({"entity_id": s["scene"]} if "scene" in s else {})}
                    if "{" in f"{name}{[whole.get(k) for k in ('entity_id', 'device_id', 'area_id', 'floor_id', 'label_id')]}" or not all(isinstance(s.get(k) or {}, Mapping) for k in ("data", "target")):
                        return {*self.stage.hass.states._states_data}  # noqa: SLF001 - (worked out as it is called: it may be any)
                    out |= self._reached(whole) | {m[0] for m in calls.WORD.finditer(json.dumps([name, whole], default=str))}
                else:
                    todo += [x for x in s.values() if isinstance(x, list | Mapping)]
        return out

    # ---- what came of it
    def _runs(self, eid: str) -> list[Run]:
        return [r for r in (self.stage.rec.runs.values() if self.ran is None else self.ran) if r.key == eid and r.taken]

    def _late(self, at: float) -> bool:
        return at >= self.now - self.window

    def _rows(self, eid: str) -> list[tuple[float, str | None]] | None:
        """When the home had it started, as far back as that matters. None: nobody can say."""
        st = self.lead.past.began.get(eid)
        if eid.startswith("automation.") and st is not None and st.state == "off" and CHANGED not in self.stage.rec.times.get(eid, {}) and not self._late(st.last_changed.timestamp()):
            return []  # (turned off, those it has are ended)
        if (ran := self.stage.said(eid).get("ran")) is not None:
            out = [(self.now - row[0] / 1000, row[1]) for row in ran if self._late(self.now - row[0] / 1000)]
            return None if len(out) >= STARTS else out
        if st is None or self.stage.rec.is_dim(eid, "last_triggered"):
            return None
        last = st.attributes.get("last_triggered")
        last = quietly(lambda: cv.datetime(last)) if isinstance(last, str) else last
        return [(last.timestamp(), None)] if isinstance(last, dt.datetime) and self._late(last.timestamp()) else []

    def _doubtful(self, eid: str) -> bool:
        """Did one of its runs, or whether there was one, go by what isn't known?"""
        lead, runs = self.lead, self._runs(eid)
        # (one that a condition stopped was none, unless that one went by what isn't known)
        if self.lost or any(lead.unsure_of(r) and r.key == eid and (not r.over or self._late(r.t1 or r.t0)) for r in self.ran or self.stage.rec.runs.values()) or any(who == eid for who, _ in lead.unsure):
            return True
        since = lead.since(eid)
        if eid.startswith("automation.") and since == NEVER and any(self._late(r.t0) for r in runs):
            return True
        if self.asis or eid not in lead.stage.armed or (self.stage.items[eid].get("mode") or "single") in ("restart", "parallel"):
            return False
        # (one that was going before all this may have kept the first of these from starting, and that one the next: known from where there was none for long enough)
        begun = self.begins(eid, -DAY if since is None else since, 0)
        times = sorted({begun, *(r.t0 for r in runs if r.t0 >= begun), self.now})
        return begun != since and len(times) > 2 and all(b - a < self.spans[eid] for a, b in zip(times, times[1:], strict=False))

    def quiet(self) -> bool:
        """Nothing of either version can be going, nor has either done a thing lately."""
        return all(self._still(eid) for eid in self.ids)

    def _still(self, eid: str) -> bool:
        return self._rows(eid) == [] and not any(self._late(r.t0) or not r.over for r in self._runs(eid)) and not self._doubtful(eid) and not self._unheard(eid)

    def asks(self) -> bool:
        """Does it hang on what the version the home had did by then? (Of those nobody knows that of, there is nothing to ask.)"""
        return bool(self.ids - self.untold) and not self.quiet()

    def told(self) -> dict[str, Any]:
        """Of the version the home had: what it did, and whether that is what the home says of it."""
        sure = True
        for eid in self.ids:
            rows, runs = self._rows(eid), [r.t0 for r in self._runs(eid) if self._late(r.t0)]
            if rows is None or len(rows) != len(runs) or any(abs(a - b) > SOON for (a, _), b in zip(sorted(rows), sorted(runs), strict=True)) or self._doubtful(eid):
                sure = False
            n = None if self.stage.rec.is_dim(eid, "current") else self.lead.past.began[eid].attributes.get("current") if eid in self.lead.past.began else None
            sure = sure and (n is None or n == sum(not r.over for r in self._runs(eid)))
        return {"sure": sure, "acts": [a for a in self.acts if self._late(a[0])], "outside": self.outside,
                "went": {eid: [(r.t0, r.t1 if r.over else self.now) for r in self._runs(eid)] for eid in self.ids}}

    def settle(self) -> set[str]:
        """The scenario begins → those that may be in the middle of a run nobody can say anything of."""
        self.ran = [r for r in self.stage.rec.runs.values() if r.key in self.ids]
        if not self.ids or self.asis or self.quiet():
            return set()
        follows = {e for eid in self.ids if eid in self.stage.armed for c in self.stage.armed[eid].confs for e in self.stage.follows_of.get(id(c), ())}
        if not (self.athome or {}).get("sure") or any(not self._still(eid) for eid in self.ids & self.untold) or any(self._doubtful(eid) or self._unheard(eid) for eid in self.ids) or self.apart() & (self.saw | follows):
            return {eid for eid in self.ids if self.spans[eid] and (self._rows(eid) != [] or self._runs(eid) or self._doubtful(eid) or self._unheard(eid))} or set(self.ids)
        # (what goes by any of that did something else too, and may be in the middle of it)
        return {eid for eid in self.stage.items.keys() - self.ids if self.lead.takes(eid) and (self._names(eid) | {eid}) & self.apart()}

    def why(self, eid: str) -> str:
        """What it is not known for, of one that may be in the middle of a run."""
        return "untold" if eid in self.untold and eid in self.ids else "edited" if eid in self.other and eid in self.ids else "midrun"

    def _names(self, eid: str) -> set[str]:
        return {m[0] for m in calls.WORD.finditer(json.dumps(self.stage.items[eid], default=str))}

    def apart(self) -> set[str]:
        """What one of the two has had something else done to than the other, or at another time; and what others that go by any of that may have done."""
        if self._other is not None:
            return self._other

        def done(acts: Iterable[Any]) -> dict[str, list[tuple[float, Any]]]:
            out: dict[str, list[tuple[float, Any]]] = {}
            for at, what, whole, ents in acts:
                for e in ents if self._late(at) else ():
                    out.setdefault(e, []).append((at, [what, whole]))
            return out

        mine, theirs = done(self.acts), done((self.athome or {}).get("acts") or ())
        out = {e for e in mine.keys() | theirs.keys() if len(a := mine.get(e, [])) != len(b := theirs.get(e, [])) or any(x[1] != y[1] or abs(x[0] - y[0]) > SOON for x, y in zip(a, b, strict=True))}
        others = {eid: (self._names(eid) | {eid}, self._does(eid)) for eid in self.stage.items.keys() - self.ids} if out else {}
        while more := {e for names, does in others.values() if names & out for e in does if self.stage.hass.states.bare(e) is not None} - out:
            out |= more
        self._other = out
        return out

    def differ(self) -> None:
        """What one of the two has had done by now and the other hasn't: how that is isn't known here. And of each of these it is told how many runs it has, not the home's."""
        if not self.ids or self.asis or self.quiet():
            return
        rec, feeds = self.stage.rec, self.stage.feeds
        for eid in sorted(self.apart()):
            if self.stage.hass.states.bare(eid) is not None:
                rec.sure.pop(eid, None)
                rec.begins(eid, {"", "*"}, dict.fromkeys(TIMES))
                feeds.follow(eid, ["", "*"])
        for eid in self.ids:
            runs, st = self._runs(eid), self.stage.hass.states.bare(eid)
            going, late = sum(not r.over for r in runs), [r.t0 for r in runs if self._late(r.t0)]
            if st is None or not (late or self._rows(eid)):
                continue
            attrs = {**st.attributes, "current": going, **({"last_triggered": dt.datetime.fromtimestamp(max(late), dt.UTC)} if late else {})}
            state = st.state if eid.startswith("automation.") else "on" if going else "off"
            self.stage.hass.states.put(State(eid, state, attrs, st.last_changed, st.last_reported, st.last_updated, st.context, False))
            rec.clear(eid, {"current", *(["last_triggered"] if late else [])})
            rec.begins(eid, () if late else ("last_triggered",), dict.fromkeys(TIMES if state != st.state else TIMES[1:]))


def _flat(value: Any) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}


def _set_by(stage: Any, scene: str) -> set[str]:
    """The entities a scene of the home's sets."""
    st = stage.began.get(scene)
    cfg = (stage.play.get("scenes") or {}).get(scene) or stage.home.scenes.get(scene) or {}
    of = cfg.get("entities") if isinstance(cfg, Mapping) else None
    said = st.attributes.get("entity_id") if st is not None else None
    return {str(e) for e in (*(of or ()), *(said if isinstance(said, (list, tuple, set)) else ()))}
