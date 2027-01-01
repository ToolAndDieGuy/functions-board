"""A scenario played on the bench (0.39.0b16): what the person does and lets happen, step by step, and how it all stands after.

A scenario is told by its home, its configs and its steps, and by nothing else: played again it is the same, line for line. So nobody keeps
one alive: it is kept while it is asked for again, and made anew from its steps when it isn't there."""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
import contextlib
from functools import partial
import json
import logging
import random
from typing import Any

from homeassistant import core
from homeassistant.core import Context
from homeassistant.exceptions import TemplateError
from homeassistant.helpers import script as script_helper, template
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send_internal
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.entity_platform import DATA_DOMAIN_ENTITIES
from homeassistant.helpers.trace import trace_id_cv
from homeassistant.util import dt as dt_util

from . import calls, feeds, mqtt, triggers, underway, zwave
from .clock import Clock, Loop, chance
from .home import MADE, Home, Stage, let_go
from .record import ATTACH, CAUSE, QUIET, UNSAID, WHO, Record, Run, plain, who
from .things import Things
from .unsure import DOING, MORE, SOMEONE

DAY, HOUR = 864e5, 36e5
ANY = "*"  # (Home Assistant's own word for every run and every step, where a breakpoint is set)


def _list(v: Any) -> list[Any]:
    return [] if v is None else list(v) if isinstance(v, (list, tuple)) else [v]


class Scenario:
    """One stage, and the steps done on it so far."""

    def __init__(self, home: Home, play: Mapping[str, Any]) -> None:
        self.home, self.play = home, play
        self.stage = Stage(home, play)
        self.done: list[Any] = []
        self.paused: dict[int, tuple[str, str] | asyncio.Future[None]] = {}  # a line → what waits there
        self.step_all, self.breaks = False, set()
        self.waited: list[float] | None = None
        self.looks: list[dict[str, Any]] = []

    # ---- each has a loop of its own, so that what one waits for is nothing to another. Whoever asks for it holds the clock
    def _run(self, doing: Any) -> None:
        # what a process has one of is this scenario's while it goes on: the time, the zone it is told in, the home there is, and the chances
        # it takes (a run's id is one of them)
        Clock.now, Record.now = self.clock, self.stage.rec
        random.setstate(self.chance)
        if self.zone is not None:
            dt_util.set_default_time_zone(self.zone)
            core._hass.hass = self.stage.hass  # noqa: SLF001
        try:
            self.loop.run_until_complete(doing)
        finally:
            self.clock, Record.now, self.chance = Clock.now, None, random.getstate()
            self.zone = dt_util.DEFAULT_TIME_ZONE

    def begin(self) -> None:
        self.loop, self.clock, self.chance, self.zone = Loop(), float(self.play["now"]) / 1000, chance(0), None
        dt_util.set_default_time_zone(dt_util.UTC)
        self._run(self._begin())

    async def _begin(self) -> None:
        Clock.starting = True
        try:
            await self.stage.set_up()
            await self.loop.still()
        finally:
            Clock.starting = False
        # (what Home Assistant went on without, setting it up: nothing that would have come of it is known)
        for said, why in self.stage.rec.stumbled:
            eid = next((e for e in sorted(self.stage.began, key=len, reverse=True) if e in said), said)
            if eid not in self.stage.broken:
                self.stage.rec.lost.setdefault(eid, why)
        if hasattr(script_helper, "SCRIPT_BREAKPOINT_HIT"):
            async_dispatcher_connect(self.stage.hass, script_helper.SCRIPT_BREAKPOINT_HIT, self._stopped_at)
        self.stage.rec.start()
        self.stage.feeds.begins()
        await underway.lead_up(self.stage)
        self.stage.turns.begins()
        random.setstate(chance(0))  # (from here on they are the scenario's: how many were taken in setting up is no part of it)

    def end(self) -> None:
        """Let go of it all: what is still under way is stopped where it is."""
        self.stage.rec.on = False
        self._run(self._end())
        self.loop.close()
        let_go()

    async def _end(self) -> None:
        tasks = [t for t in asyncio.all_tasks() if t is not asyncio.current_task()]
        for task in tasks:
            task.cancel()
        for handle in list(self.loop._scheduled):  # noqa: SLF001
            handle.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    # ---- the steps
    def go(self, steps: list[Any]) -> None:
        for step in steps:
            if self.stage.need is not None:
                return
            if step["do"] == "look":
                self._look(step["id"])
            else:
                self._run(self._step(step))
            self.done.append(step)

    def _look(self, eid: str | None) -> None:
        """How it stood between two steps, for whoever decides from that what the next one was to be (compare.js: cmpOwnOut): how much had been written
        down, the time, and one entity. Nothing is done, and nothing of the scenario is another for it."""
        st = self.stage.hass.states.bare(eid) if eid in self.stage.rec.changed else None
        gone = st is None and eid in self.stage.rec.changed
        self.looks.append({"n": len(self.stage.rec.log), "now": round(self.clock * 1000), "state": None if st is None else {"state": st.state, "attributes": plain(st.attributes)}, **({"gone": True} if gone else {})})

    async def _step(self, step: Mapping[str, Any]) -> None:
        self.stage.rec.anew()
        await asyncio.create_task(self._do(step))
        await self.loop.still()

    def follow(self, plan: list[Any]) -> None:
        """A scenario made up: its steps, with waits that go by how things stand by then. How long each was is told, so that it can be played
        again as plain steps."""
        self.waited = []
        t0 = last = round(self.clock * 1000)
        for p in plan:
            now, rec = round(self.clock * 1000), self.stage.rec
            if self.stage.need is not None or rec.halted:
                break
            if "wait" in p:
                ms: float = 0
                if p["wait"] == "next":
                    at = self.next_at()
                    ms = at - now + (p.get("by") or 0) if at is not None and at - now <= DAY else 0
                elif p.get("clock"):
                    day = dt_util.start_of_local_day(dt_util.dt.datetime.fromtimestamp(self.clock, dt_util.DEFAULT_TIME_ZONE)).timestamp() * 1000
                    ms = day + p["wait"] - now
                    ms += 0 if ms > 0 else DAY
                elif p["wait"] == "day":  # on for a day from the start, or an hour past the last thing done
                    ms = max(t0 + DAY, last + HOUR) - now
                else:
                    ms = p["wait"]
                self.waited.append(max(0, ms))
                if ms > 0:
                    self.go([{"do": "advance", "ms": ms}])
            else:
                last = now
                self.go([p])

    async def _do(self, step: Mapping[str, Any]) -> None:
        """One thing done, in a task of its own: what comes of it comes of it."""
        WHO.set("you")
        CAUSE.set(None)
        with contextlib.suppress(asyncio.CancelledError):
            await getattr(self, "do_" + str(step["do"]))(step)

    async def do_advance(self, s: Mapping[str, Any]) -> None:
        WHO.set(None)
        if float(s["ms"]) > 0:
            self.stage.feeds.later()
            self.stage.lead.moves()
        await self.loop.to(Clock.now + max(0, float(s["ms"])) / 1000)

    async def do_until(self, s: Mapping[str, Any]) -> None:
        await self.do_advance({"ms": float(s["at"]) - Clock.now * 1000})

    async def do_next(self, s: Mapping[str, Any]) -> None:
        for _ in range(int(s.get("n") or 1)):
            await self.loop.still()
            at = self.next_at()
            if at is None:
                return
            await self.do_until({"at": at})

    async def do_set(self, s: Mapping[str, Any]) -> None:
        hass, eid = self.stage.hass, s["id"]
        old = hass.states.bare(eid)
        state = s.get("state")
        if s.get("press"):  # (a button's state is when it was pressed)
            state = f"{dt_util.utcnow().isoformat(timespec='milliseconds').removesuffix('+00:00')}Z"
        state = str(old.state if state is None and old else "" if state is None else state)
        attrs, untold = self.stage.home.typed(eid, s.get("attrs") or {}, s.get("kinds"))
        if s.get("whole") and untold:
            self.stage.rec.coming[eid] = sorted(untold)
        if s.get("recorded"):
            # (the recorder wrote down that it was another, and not all that it was: what it is made as is as it was)
            unkept, has = self.stage.said(eid).get("unkept"), self.stage.home.states.get(eid)
            # (none at all, of one that has some: they may have been too many for it to keep any)
            if not s.get("attrs") and any(k not in (unkept or ()) for k in {*(old.attributes if old else ()), *(has.attributes if has else ())}):
                unkept = None
            attrs = {**{k: v for k, v in (old.attributes if old else {}).items() if k in MADE and k in (unkept or ())}, **attrs}
            self.stage.rec.unkept[eid] = {MORE} if unkept is None else {k for k in unkept if k not in attrs}
        # (what is itself worked out from others is so when they are. What was recorded is taken as it was: they have a row of their own)
        if not s.get("whole") and (by := await self.stage.feeds.told(eid, state, attrs)) is not None:
            for e in by:
                await self.do_set({"id": e, "state": state, "attrs": attrs})
            return
        if eid.startswith("schedule.") and old and old.state != state and "next_event" not in attrs:
            attrs["next_event"] = None
            self.stage.rec.coming[eid] = self.stage.feeds.turned(eid)
        if eid.partition(".")[0] in ("person", "device_tracker") and not {"latitude", "in_zones"} & attrs.keys() and not s.get("whole"):
            attrs |= self._where(state)
        if eid.startswith("cover.") and "is_closed" not in attrs and not s.get("whole") and old and "is_closed" in old.attributes and state in ("open", "closed", "opening", "closing"):
            attrs["is_closed"] = state == "closed"
        if not Things.take_in(self.stage, eid, state, attrs, whole=bool(s.get("whole")), whose=s.get("whose")):
            self.stage.rec.add("note", eid, code="already", state=state)
            # (had it been another, this would have been a change)
            if eid not in self.stage.rec.changed and hass.states.listens(eid):
                self.stage.rec.heard.add(eid)

    def _where(self, state: str) -> dict[str, Any]:
        """Somebody said to be in a zone is there: its triggers go by where it is."""
        for st in self.stage.hass.states._states_data.values():  # noqa: SLF001
            if st.domain == "zone" and "latitude" in st.attributes and state == ("home" if st.entity_id == "zone.home" else st.attributes.get("friendly_name") or st.entity_id):
                return {"latitude": st.attributes["latitude"], "longitude": st.attributes["longitude"], "gps_accuracy": 0, "in_zones": [st.entity_id]}
        return {"latitude": None, "longitude": None, "in_zones": []} if state == "not_home" else {}

    async def do_event(self, s: Mapping[str, Any]) -> None:
        self.stage.hass.bus.async_fire(str(s["type"]), dict(s.get("data") or {}))

    async def do_mqtt(self, s: Mapping[str, Any]) -> None:
        payload = s.get("payload")
        if (client := self._client()) is None:
            self.stage.feeds.moved(mqtt.ANY)
            return
        client.say(str(s["topic"]), payload if isinstance(payload, str) else "" if payload is None else json.dumps(payload, separators=(",", ":")))

    def _client(self) -> Any:
        return None if "mqtt" in self.stage.without else mqtt.client(self.stage.hass)

    async def do_run(self, s: Mapping[str, Any]) -> None:
        """An automation or a script run by hand: as if this trigger of it had fired, or with none. vars: what it is handed. unsaid: it may have been
        handed something, and nobody knows what (record.py: Names)."""
        hass, rec, eid = self.stage.hass, self.stage.rec, s["id"]
        ent = (comp.get_entity(eid) if (comp := hass.data[DATA_INSTANCES].get(eid.partition(".")[0])) else None)
        if ent is None or eid in self.stage.broken:
            rec.add("note", eid, code="missing", warn=True, gap="missing", why=self.stage.broken.get(eid) or None)
            return
        by = rec.whose(eid, Context(), DOING)
        if eid.startswith("script."):
            CAUSE.set(rec.add("trigger", eid, by=who()))
            await ent.async_turn_on(variables=dict(s.get("vars") or {}), context=by, wait=False)
            return
        data = self._as_trigger(ent, s.get("trigger"))
        UNSAID.set(eid if s.get("unsaid") else None)
        hass.async_create_task(ent.async_trigger({**(s.get("vars") or {}), "trigger": data}, by, skip_condition=not s.get("conds")), eager_start=True)
        UNSAID.set(None)

    def _as_trigger(self, ent: Any, i: int | None) -> dict[str, Any]:
        """What a trigger tells its automation, for one that didn't fire."""
        confs = ent._trigger_config  # noqa: SLF001
        if i is None or not 0 <= i < len(confs):
            return {"platform": None}
        t, hass = triggers._text(confs[i]), self.stage.hass  # noqa: SLF001
        p = t["platform"]
        out: dict[str, Any] = {"id": str(t.get("id", i)), "idx": str(i), "alias": t.get("alias"), "platform": p}
        ids = [e for e in _list(t.get("entity_id")) if isinstance(e, str)] or (sorted(calls.targets(hass, t["target"]).referenced) if t.get("target") else [])
        if ids and p not in ("calendar",):
            st = hass.states.get(ids[0])
            out |= {"entity_id": ids[0], "from_state": st, "to_state": st}
        at = next((a["entity_id"] if isinstance(a, dict) else a for a in _list(t.get("at"))), None) if p == "time" else None
        if p in ("time", "time_pattern"):
            out |= {"now": dt_util.now(), **({"entity_id": at} if isinstance(at, str) and "." in at else {})}
        elif p == "event":
            out["event"] = _Fired(str(_list(t.get("event_type"))[0]), dict(t.get("event_data") or {}))
        elif p == "mqtt":
            out |= {"topic": t.get("topic"), "payload": str(t.get("payload") if t.get("payload") is not None else ""), "qos": 0}
        elif p in ("homeassistant", "sun", "zone", "calendar"):
            out["event"] = t.get("event") or {"sun": "sunrise", "zone": "enter"}.get(p, "start")
        elif p == "webhook":
            out |= {"webhook_id": t.get("webhook_id"), "json": {}, "data": {}, "query": {}}
        elif p == "tag":
            out["tag_id"] = _list(t.get("tag_id"))[0] if t.get("tag_id") else None
        elif p == "conversation":
            out |= {"sentence": str(_list(t.get("command"))[0] or ""), "slots": {}, "details": {}}
        return out

    # ---- what comes from elsewhere
    def _did(self, key: str, did: str, **more: Any) -> None:
        CAUSE.set(self.stage.rec.add("did", key, did=did, by=who(), **more))

    async def do_ha(self, s: Mapping[str, Any]) -> None:
        event = str(s["event"])
        self._did(f"ha:{event}", "ha", event=event)
        triggers.knock(self.stage, "homeassistant", lambda _, t: {"event": event, "description": f"Home Assistant {event}"} if t.get("event", "start") == event else None)

    async def do_webhook(self, s: Mapping[str, Any]) -> None:
        from homeassistant.components.webhook import async_handle_webhook  # noqa: PLC0415
        from homeassistant.util.aiohttp import MockRequest  # noqa: PLC0415

        body, hook = s.get("body") if isinstance(s.get("body"), dict) else {}, str(s["id"])
        self._did(f"webhook:{hook}", "webhook", hook=hook, data=body)
        req = MockRequest(content=json.dumps(body).encode(), mock_source="bench", method=str(s.get("method") or "POST").upper(), headers={"Content-Type": "application/json"}, query_string="&".join(f"{k}={v}" for k, v in (s.get("query") or {}).items()), remote="127.0.0.1")
        await async_handle_webhook(self.stage.hass, hook, req)

    async def do_tag(self, s: Mapping[str, Any]) -> None:
        self._did(f"tag:{s['tag']}", "tag", tag=s["tag"])
        self.stage.hass.bus.async_fire("tag_scanned", {"tag_id": s["tag"], **({"device_id": s["device"]} if s.get("device") else {})})

    async def do_calendar(self, s: Mapping[str, Any]) -> None:
        eid, event = s["id"], str(s.get("event") or "start")
        now = dt_util.now()
        ev = {"summary": s.get("summary") or "", "start": now.isoformat(), "end": (now + dt_util.dt.timedelta(hours=1)).isoformat(), "all_day": False, "description": "", "location": ""}
        self._did(eid, "calendar", event=event, summary=ev["summary"])
        triggers.knock(self.stage, None, lambda k, t: {"event": event, "calendar_event": ev, "offset": "0:00:00"} if k.partition(".")[0] == "calendar" and eid in (_list(t.get("entity_id")) or _list((t.get("target") or {}).get("entity_id"))) and (t.get("event", "start") if k == "calendar" else {"calendar.event_ended": "end"}.get(k, "start")) == event else None)

    async def do_say(self, s: Mapping[str, Any]) -> None:
        text = str(s["text"])
        self._did("say:", "say", said=text)
        if self.stage.assist is None:
            return
        from homeassistant.components.conversation.models import ConversationInput  # noqa: PLC0415

        known = {"text": text, "context": Context(), "language": self.stage.hass.config.language, "agent_id": "conversation.home_assistant"}
        said = ConversationInput(**{f: known.get(f) for f in ConversationInput.__dataclass_fields__ if f in known or f in ("conversation_id", "device_id", "satellite_id")})
        for tell, result in self.stage.assist.matches(text) if self.stage.assist else ():
            self.stage.hass.async_create_task(tell(said, result), eager_start=True)

    async def do_press(self, s: Mapping[str, Any]) -> None:
        """A device's own button, or anything only its integration sees coming."""
        pick = s["pick"] if isinstance(s.get("pick"), dict) else {}
        dev = pick.get("device_id") if isinstance(pick.get("device_id"), str) else None
        self._did(f"device:{dev}" if dev else "press:", "press", pick=pick)
        if dev and pick.get("domain") == "mqtt" and "mqtt" not in self.stage.without and mqtt.press(self.stage, pick):
            return
        if dev and pick.get("domain") == "zwave_js" and zwave.press(self.stage, pick):
            return
        given = {k: v for k, v in pick.items() if k not in triggers.SAYS}
        triggers.knock(self.stage, None, lambda _, t: {**{k: v for k, v in triggers._bare(t).items() if k not in triggers.SAYS}, **given} if triggers.same_press(t, pick) else None)  # noqa: SLF001

    async def do_zwave(self, s: Mapping[str, Any]) -> None:
        zwave.reported(self.stage, s["dev"], s["id"], s.get("raw"))

    async def do_call(self, s: Mapping[str, Any]) -> None:
        """A service called by the person."""
        hass, rec = self.stage.hass, self.stage.rec
        dom, _, svc = str(s["svc"]).partition(".")
        target = {"entity_id": _list(s.get("ids"))} if s.get("ids") else {}
        CAUSE.set(calls.called(rec, Run(None, None, None), {"domain": dom, "service": svc, "service_data": s.get("data") or {}, "target": target}))
        try:
            await hass.services.async_call(dom, svc, dict(s.get("data") or {}), blocking=False, context=rec.whose(next(iter(_list(s.get("ids"))), str(s["svc"])), Context(user_id=SOMEONE), ()), target=target or None)
        except Exception as err:  # noqa: BLE001 - refused, as at home
            rec.add("note", None, code="refused", e=str(err) or type(err).__name__, warn=True)

    async def do_behave(self, s: Mapping[str, Any]) -> None:
        how = s.get("how")
        if how in (None, "", "ok"):
            self.stage.rec.behave.pop(s["id"], None)
        else:
            self.stage.rec.behave[s["id"]] = (how, max(0, float(s.get("ms") or 0)))

    # ---- one step at a time
    async def do_breaks(self, s: Mapping[str, Any]) -> None:
        self.step_all, self.breaks = bool(s.get("all")), set(s.get("on") or ())
        script_helper.breakpoint_clear_all(self.stage.hass)
        for key, eid in self.stage.keys.items():
            if self.step_all or eid in self.breaks:
                script_helper.breakpoint_set(self.stage.hass, key, ANY, ANY)
        for ent in self._scripted():
            if getattr(ent, "_condition", None) is not None and "async_trigger" not in vars(ent):
                ent.async_trigger = partial(self._before_conditions, ent, ent.async_trigger)

    async def _before_conditions(self, ent: Any, go: Any, variables: dict[str, Any], context: Context | None = None, skip_condition: bool = False) -> Any:
        """Home Assistant stops at a step of a run, never at an automation's own conditions, which it asks all at once: here one can, before them."""
        if not skip_condition and (self.step_all or ent.entity_id in self.breaks):
            rec, on = self.stage.rec, asyncio.get_running_loop().create_future()
            self.paused[rec.add("pause", ent.entity_id, path="condition/0", vars=rec.snap(variables))] = on
            await on
        return await go(variables, context, skip_condition)

    async def do_resume(self, s: Mapping[str, Any]) -> None:
        WHO.set(None)
        for line in ([int(s["line"])] if s.get("line") is not None else list(self.paused)):
            if isinstance(at := self.paused.pop(line, None), asyncio.Future):
                at.set_result(None)
            elif at is not None:
                async_dispatcher_send_internal(self.stage.hass, script_helper.SCRIPT_DEBUG_CONTINUE_STOP.format(*at), "continue")

    def _stopped_at(self, key: str, run_id: str, path: str) -> None:
        rec = self.stage.rec
        run = rec.runs.get(run_id)
        self.paused[rec.add("pause", run.key if run else self.stage.keys.get(key, key), cause=run.cause if run else None, path=path, vars=rec.snap(run.scope()) if run else None)] = (key, run_id)

    _stopped_at._hass_callback = True  # type: ignore[attr-defined]  # noqa: SLF001

    # ---- how it stands
    def _scripted(self) -> list[Any]:
        comps = self.stage.hass.data[DATA_INSTANCES]
        return [e for eid in self.stage.items if (c := comps.get(eid.partition(".")[0])) and (e := c.get_entity(eid)) is not None and eid not in self.stage.broken]

    @staticmethod
    def _held(value: Any) -> int | None:
        return round(value.total_seconds() * 1000) if hasattr(value, "total_seconds") else None

    def next_at(self) -> float | None:
        return min((p["at"] for p in self.pending()), default=None)

    def pending(self) -> list[dict[str, Any]]:
        """What is to come by itself, and whose it is."""
        rec, out = self.stage.rec, []
        answers = {id(h): eid for eid, h in rec.answers.items()}
        for h in self.loop._scheduled:  # noqa: SLF001
            if h.cancelled():
                continue
            at = round(h.when() * 1000)
            if (eid := answers.get(id(h))) is not None:
                out.append({"at": at, "what": "answer", "key": eid})
                continue
            ctx = h._context or {}  # noqa: SLF001
            who, conf = ctx.get(ATTACH) or (None, None)
            if isinstance(who, underway.Maybe) and who.late:
                continue
            run = rec.runs.get(ctx[trace_id_cv][1]) if ctx.get(trace_id_cv) else None
            if conf is not None and not isinstance(who, Run):
                # (a trigger of a class of its own has its settings under options)
                p, conf = conf["platform"], {**conf, **(conf.get("options") or {})}
                what = p if p in ("time", "time_pattern", "sun") else "for"
                ms = self._held(conf.get("for")) if what == "for" else None
                may = {"may": True, "key": who.who} if isinstance(who, underway.Maybe) else {"key": who}
                out.append({"at": at, "what": what, **may, **({"event": conf.get("event"), "offset": bool(conf.get("offset"))} if p == "sun" else {}), **({"ms": ms} if ms is not None else {})})
            elif run is not None and not run.over:
                w = next((w for w in reversed(run.waits) if w[1] is not None and abs(w[1] - h.when()) < 0.01), None)
                if w is not None:
                    out.append({"at": at, "what": w[0], "key": run.key, "ms": w[2]})
        for eid, ent in dict.items(self.stage.hass.data.get(DATA_DOMAIN_ENTITIES, {}).get("timer") or {}):
            if (end := getattr(ent, "_end", None)) is not None and getattr(ent, "_state", None) == "active":
                out.append({"at": round(end.timestamp() * 1000), "what": "timer", "key": eid})
        out += [{"at": round(at * 1000), "what": "turns", "key": eid} for at, eid in self.stage.feeds.next_at()]
        return sorted(out, key=lambda p: p["at"])

    def found(self, told: set[str]) -> dict[str, Any]:
        """What was gone by that whoever asked didn't send: as the home had it, to be held against what they have. Each told once."""
        rec, own, out = self.stage.rec, self.play.get("states") or {}, {}
        for eid in {*rec.reads, *rec.heard, *rec.changed} - told:
            if eid not in own:
                told.add(eid)
                st = None if eid in self.stage.gone else self.home.states.get(eid)
                out[eid] = None if st is None else [st.state, int(st.last_updated.timestamp() * 1000)]
        return out

    def render(self, asked: list[Mapping[str, Any]]) -> list[dict[str, Any]]:
        """Templates as they come out as things stand now, with these variables: a value (unsure: it goes by what isn't known), or why there is none. Asking
        is no part of the scenario: what it read, and the chances it took, are let go of again, and what is done next comes out as though nobody had."""
        out: list[dict[str, Any]] = []
        chances = self.chance

        async def all_of_them() -> None:
            for x in asked:
                wrong: list[str] = []
                try:
                    with self.stage.rec.aside() as gone_by:
                        value = template.Template(str(x["t"]), self.stage.hass).async_render(dict(x.get("v") or {}), log_fn=lambda level, text, wrong=wrong: wrong.append(text) if level > logging.WARNING else None)
                        value = json.loads(json.dumps(value))
                    out.append({"e": wrong[0]} if wrong else {"r": value, **({"unsure": True} if gone_by() else {})})
                except (TypeError, ValueError):
                    out.append({"e": "its value can't be sent"})
                except TemplateError as err:
                    out.append({"e": str(err)})

        self._run(all_of_them())
        self.chance = chances
        return out

    def tell(self, have: int = 0) -> dict[str, Any]:
        stage, rec = self.stage, self.stage.rec
        # (what was written down after something had to be asked is of a run that was let go of there)
        log = rec.log if stage.need is None else rec.log[: stage.need["n"]]
        token = QUIET.set(True)
        try:
            told = lambda st: {"state": st.state, "attributes": plain(st.attributes), "last_changed": st.last_changed.isoformat(timespec="milliseconds"), "last_updated": st.last_updated.isoformat(timespec="milliseconds")}  # noqa: E731
            states = {e: None if (st := stage.hass.states.bare(e)) is None else told(st) for e in sorted(rec.changed)}
            # (one its mode lets wait has been taken on, and has done nothing yet)
            going = [{"key": r.key, "t": round(r.t0 * 1000), **({} if r.on else {"waiting": True})} for r in rec.runs.values() if not r.over and (r.on or r.taken)]
            return {
                "need": stage.need, "log": log[have:], "now": round(Clock.now * 1000), "changed": states, "reads": sorted(e for e, first in rec.reads.items() if first), "heard": sorted(rec.heard), "absent": sorted(rec.absent),
                "dim": {e: [sorted(k), sorted(rec.sure.get(e, ()))] for e, k in rec.dim.items()}, "was_dim": {e: sorted(k) for e, k in rec.was_dim.items()}, "leaned": {e: sorted(k) for e, k in rec.leaned.items()}, "unanswered": sorted(rec.unanswered), "since": rec.since,
                "pending": self.pending(), "paused": sorted(self.paused), "going": going, "halted": rec.halted, "reach": rec.reach, "zwave": [[d, i, v] for (d, i), v in stage.zwave.items()],
                "unfollowed": stage.unfollowed, "broken": stage.broken, "without": stage.without, "worked": {e: told(st) for e, st in stage.worked.items()}, "lost": rec.lost, "waited": self.waited, "looks": self.looks,
                "stumbled": [f"{said} ({why})" for said, why in rec.stumbled],
            }
        finally:
            QUIET.reset(token)


class _Fired:
    """An event as a trigger tells of it, for one nobody fired."""

    def __init__(self, event_type: str, data: dict[str, Any]) -> None:
        self.event_type, self.data = event_type, data
        self.origin, self.time_fired, self.context = "LOCAL", dt_util.utcnow(), Context()

    def as_dict(self) -> dict[str, Any]:
        return {"event_type": self.event_type, "data": self.data}
