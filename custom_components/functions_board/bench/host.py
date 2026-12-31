"""Whoever keeps the bench (0.39.0b16): starts its processes when a scenario is to be played, hands each what it needs, and ends them.

    home   as Home Assistant has it when a board first names it, put together once (home_of.py), and again once its settings, its registries
           or its services are others: nobody has to say so, and nothing is played on a home that was
    sets   the configs of a scenario, and what of the home the board has otherwise, sent by the board
    plays  a scenario's steps, answered by what came of it (play.py)
    past   what led up to a scenario, of what is as Home Assistant has it or had it then (Lead): looked up here, for whoever asks for one, and
           told to the board with the answer, which keeps it with a check. No screen has to think of it, so none can forget to. It is of the
           version of each automation the home had (asrun.py): one that is played as another, an edit, is given a past of its own (drafts.py)

A process here is this Home Assistant's own Python with this Home Assistant's own packages, and with nothing of what is set for Home Assistant
itself (its environment holds keys). It is given a line at a time and has so long for it: one that doesn't answer is ended, and whoever asked
is told. None of what it is sent is written down anywhere."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Callable, Iterable, Mapping
import contextlib
import hashlib
import logging
import os
from pathlib import Path
import shutil
import signal
import sys
from typing import Any

from homeassistant.const import EVENT_CORE_CONFIG_UPDATE, EVENT_HOMEASSISTANT_STOP, EVENT_SERVICE_REGISTERED, EVENT_SERVICE_REMOVED
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er, floor_registry as fr, label_registry as lr
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.json import json_bytes, json_encoder_default
from homeassistant.util import dt as dt_util
from homeassistant.util.json import json_loads
import orjson

from ..asrun import AsRun, version
from ..pastevents import SAME, async_led
from ..traces import went
from .home_of import home_of, kinds_of

_LOGGER = logging.getLogger(__name__)

SOURCE = Path(__file__).parent
HOMES, SETS, SIDS = 3, 60, 64
READY, LIMIT, IDLE = 60, 45, 900  # seconds: to start, for one scenario, and with nothing asked before it is ended
WAIT = 5  # ... and for a process that was ended to be gone
LINE = 256 * 1024 * 1024
MOST = 4
MAX_PLAYS = 64  # in one message
BACK = 3600  # what led up to it is looked up this far at least (seconds)
LOOKS = 5  # how often a scenario's lead-up is asked what it goes by: what is looked up last may be what it goes by next
# what a home is made of besides its states, which each board says of its own
MOVED = (
    EVENT_CORE_CONFIG_UPDATE, EVENT_SERVICE_REGISTERED, EVENT_SERVICE_REMOVED, ar.EVENT_AREA_REGISTRY_UPDATED, dr.EVENT_DEVICE_REGISTRY_UPDATED, er.EVENT_ENTITY_REGISTRY_UPDATED,
    fr.EVENT_FLOOR_REGISTRY_UPDATED, lr.EVENT_LABEL_REGISTRY_UPDATED,
)
ENV = ("PATH", "LANG", "LC_ALL", "LC_CTYPE", "HOME", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT", "LD_LIBRARY_PATH", "LD_PRELOAD", "VIRTUAL_ENV")


class BenchError(Exception):
    """There is no answer, and why."""


class Ended(BenchError):
    """Its process ended by itself."""


class Closed(BenchError):
    """Whoever kept it has ended it, and starts no other."""

    def __init__(self) -> None:
        super().__init__("the sandbox was closed")


def copied(cache: Path) -> Path:
    """The bench as this run of the integration has it: an update writes over the files here before Home Assistant is restarted."""
    files = {p.name: p.read_bytes() for p in sorted(SOURCE.glob("*.py"))}
    digest = hashlib.sha256(b"\0".join(k.encode() + b"\0" + v for k, v in files.items())).hexdigest()[:8]
    dest = cache / f"bench-{digest}"
    if not dest.is_dir():
        part = cache / f"bench-{digest}.part"
        shutil.rmtree(part, ignore_errors=True)
        part.mkdir(parents=True)
        for name, body in files.items():
            (part / name).write_bytes(body)
        part.replace(dest)
    for old in cache.glob("bench-*"):
        if old != dest:
            shutil.rmtree(old, ignore_errors=True)
    return dest


def how_many() -> int:
    """How many processes side by side: one core is left to Home Assistant, and each takes some 200 MB."""
    try:
        room = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") // (2 * 1024**3)
    except (AttributeError, ValueError, OSError):
        room = MOST
    return max(1, min(MOST, (os.cpu_count() or 2) - 1, room))


def _somehow(value: Any) -> Any:
    try:
        return json_encoder_default(value)
    except TypeError:
        return str(value)


def _keep(d: OrderedDict[str, Any], n: int) -> None:
    while len(d) > n:
        d.popitem(last=False)


class _Worker:
    """One process: asked one thing at a time. It is started here and nowhere else, and never once this is closed: whoever was waiting for its answer, or for
    its turn, is told so, and what was being started then is ended as it comes."""

    def __init__(self, source: Path) -> None:
        self.source = source
        self.lock = asyncio.Lock()
        self.proc: asyncio.subprocess.Process | None = None
        self.waiting = 0
        self.closed = False
        self.has: set[str] = set()

    async def _start(self) -> None:
        if self.closed:
            raise Closed
        env = {k: v for k in ENV if (v := os.environ.get(k))}
        env["PYTHONPATH"] = os.pathsep.join(p for p in sys.path if p)
        # (Home Assistant takes the entities of an area in the order a set has them, which is another in every process unless it is said)
        env["PYTHONHASHSEED"] = "0"
        self.has = set()
        proc = await asyncio.create_subprocess_exec(
            sys.executable, "-B", str(self.source / "child.py"), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, env=env, limit=LINE,
            start_new_session=True,  # (a scenario is played in a copy of the process: they are ended together)
        )
        self.proc = proc
        # (closed while it was being started: nobody else knows of it)
        if self.closed:
            await self.gone()
            raise Closed
        await self._line(READY)

    async def _line(self, limit: float) -> Any:
        assert self.proc is not None and self.proc.stdout is not None
        try:
            line = await asyncio.wait_for(self.proc.stdout.readline(), limit)
        except TimeoutError as err:
            self.end()
            raise BenchError(f"no answer in {round(limit)} seconds") from err
        except ValueError as err:
            self.end()
            raise BenchError("its answer is too long") from err
        except BaseException:  # (whoever asked has gone: what comes would be taken for the answer to the next)
            self.end()
            raise
        if not line:
            raise await self._ended()
        return json_loads(line)

    async def _ended(self) -> BenchError:
        """It ended: closed, or by itself, and then with what, for whoever has to find out why (-9: the machine had no memory left for it)."""
        how = await self.gone()
        return Closed() if self.closed else Ended("its process ended" if how is None else f"its process ended ({how})")

    async def gone(self) -> int | None:
        """Ended, and seen to have: with what."""
        proc = self.proc
        self.end()
        with contextlib.suppress(TimeoutError):
            return await asyncio.wait_for(proc.wait(), WAIT) if proc is not None else None
        return None

    async def close(self) -> None:
        """For good."""
        self.closed = True
        await self.gone()

    async def ask(self, message: bytes, limit: float = LIMIT) -> Any:
        """A line sent, and the one that answers it."""
        if self.proc is None:
            await self._start()
        assert self.proc is not None and self.proc.stdin is not None
        try:
            self.proc.stdin.write(message + b"\n")
            await self.proc.stdin.drain()
        except OSError as err:
            raise await self._ended() from err
        got = await self._line(limit)
        if "error" in got:
            _LOGGER.debug("The bench: %s\n%s", got["error"], got.get("trace"))
            raise BenchError(got["error"])
        return got["out"]

    def end(self) -> None:
        proc, self.proc, self.has = self.proc, None, set()
        if proc is not None and proc.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(proc.pid, signal.SIGKILL)


class Lead:
    """A set of configs as a board sent it, on its home; and what led up to its start.

    A state says how a thing is. That it had been something else three minutes before, that an automation is in the middle of its delay, when a sensor last said
    the same again, are in none. Home Assistant knows some of it (since when, whose doing, when last heard of), its recorder most of the rest, and the bench says
    what of it a scenario goes by (underway.py). So it is asked, and looked up, and asked again with that, until there is nothing more it wants: before the
    first scenario on this set is played, and once for all of them.

    What an automation was in the middle of is so of the version the home had. Where the set has another, how long ago that matters is asked of the bench as well,
    and where it does, what the home's own version did is played first: the other's past is held to it (drafts.py)."""

    def __init__(self, host: Host, home: tuple[str, bytes], what: dict[str, Any]) -> None:
        self.host, self.home, self.what = host, home, what
        self.past: dict[str, dict[str, Any]] = {k: dict(v) for k, v in (what.pop("past", None) or {}).items()}
        for k in ("drafted", "asis", "athome"):  # (these are this one's to say)
            what.pop(k, None)
        self._looks: asyncio.Task[None] | None = None
        self._named()

    def _named(self) -> None:
        self.told = self._as(self.what)

    def _as(self, what: Mapping[str, Any]) -> tuple[str, bytes]:
        name = self.host.name()
        return name, json_bytes({"op": "set", "key": name, "home": self.home[0], "play": {**what, "past": self.past}})

    async def ready(self) -> None:
        if self._looks is None:
            self._looks = self.host.hass.async_create_task(self._look(), "functions_board: what led up to a scenario")
        # (whoever asked may be gone before it is done: the others go by it too)
        await asyncio.shield(self._looks)

    async def _look(self) -> None:
        now, states = float(self.what["now"]) / 1000, self.what.get("states") or {}
        # (one as it was recorded, told by its state alone)
        recorded = [k for k, s in states.items() if s and s.get("recorded") and k not in self.past]
        for eid, had in (await async_led(self.host.hass, dict.fromkeys(recorded), [k for k in recorded if k.startswith(("automation.", "script."))], now, 0)).items():
            if had.pop("state", None) == states[eid].get("state"):
                self.past[eid] = self._ran(eid, had, now)
        for eid, s in states.items():
            if s and s.get("live") and eid not in self.past and (told := self._now(eid, s, now)):
                self.past[eid] = told
        had = await self._other_than(states, now)
        if had:
            self.what["drafted"] = had
        self._named()
        looked: dict[str, int] = {}
        try:
            wants = await self._led(self.what, states, now, looked)
            if wants.get("home") and all(had.values()):
                items = self.what["items"]
                asis = {**self.what, "asis": True, "items": [{**x, "cfg": had.get(x["id"], x["cfg"])} for x in items], "drafted": {x["id"]: x["cfg"] for x in items if x["id"] in had}}
                self.what["athome"] = (await self._led(asis, states, now, looked)).get("did")
                self._named()
                await self._led(self.what, states, now, looked)
        except BenchError:  # (whoever plays it is told)
            return

    async def _other_than(self, states: Mapping[str, Any], now: float) -> dict[str, Any]:
        """Those that weren't this version then → the one the home had (None: nobody knows it). And of each, which one its state is of, for whoever keeps that."""
        out = {}
        for eid, cfg in ((x["id"], x["cfg"]) for x in self.what.get("items") or () if isinstance(x.get("cfg"), dict)):
            s = states.get(eid)
            if not s:
                continue
            if s.get("live") or eid in self.past:
                was = await self.host.asrun.at(eid, now)
                if was is not None:
                    self.past.setdefault(eid, {})["of"] = version(was)
            elif isinstance(s.get("of"), str):
                was = cfg if s["of"] == version(cfg) else await self.host.asrun.of(eid, s["of"])
            else:
                continue  # (made up, or kept by an earlier version: it is taken at its word)
            if was is None or version(was) != version(cfg):
                out[eid] = was
        return out

    async def _led(self, what: Mapping[str, Any], states: Mapping[str, Any], now: float, looked: dict[str, int]) -> dict[str, Any]:
        """Asked what it goes by, and told, until there is nothing more of it → what it said last."""
        wants: dict[str, Any] = {}
        for n in range(LOOKS):
            wants = await self.host.lead(self, self.told if what is self.what else self._as(what))
            back = wants.get("back") or 0
            asked = {k: at for k in wants.get("ids") or () if looked.get(k, -1) < back and (at := self._as_home_had_it(k, states, now)) is not None}
            if not asked or n == LOOKS - 1:
                break
            looked |= dict.fromkeys(asked, back)
            # (further back than this asks for: an edit of it may wait for longer, and a check of it is played again when the recorder has let go of that)
            found = await async_led(self.host.hass, asked, [k for k in wants["runs"] if k in asked], now, max(back / 1000, BACK))
            if not found:
                break
            for eid, had in found.items():
                self.past[eid] = {**self.past.get(eid, {}), **self._ran(eid, had, now)}
            self._named()
        return wants

    def _ran(self, eid: str, had: dict[str, Any], now: float) -> dict[str, Any]:
        """... and of each run the recorder has the start of, how far it had come, where Home Assistant has a trace of it (traces.py)."""
        if had.get("ran"):
            had["ran"] = [[*row[:2], *([told] if (told := went(self.host.hass, eid, now - row[0] / 1000, now)) else [])] for row in had["ran"]]
        return had

    def _now(self, eid: str, s: Mapping[str, Any], now: float) -> dict[str, Any]:
        """Of one that is still as the board has it, what the board hasn't: when it last said so, and what its attributes are."""
        if (st := self.host.hass.states.get(eid)) is None or st.state != s.get("state") or abs(st.last_updated_timestamp - _seconds(s.get("last_updated"))) > SAME:
            return {}
        out: dict[str, Any] = {"last_reported": st.last_reported_timestamp} if st.last_reported_timestamp <= now else {}
        return {**out, "kinds": kinds} if (kinds := kinds_of(st.attributes)) else out

    def _as_home_had_it(self, eid: str, states: Mapping[str, Any], now: float) -> float | None:
        """When one that Home Assistant had just so was last another. None: it isn't one of those."""
        if (s := states.get(eid)) is not None:
            if s.get("was") is not None or not (s.get("live") or eid in self.past):
                return None
            at = _seconds(self.past.get(eid, {}).get("last_updated") or s.get("last_updated"))
        elif eid in states or (st := self.host.hass.states.get(eid)) is None:
            return None
        else:
            at = st.last_updated_timestamp
        return at if 0 < at <= now else None


def _seconds(value: Any) -> float:
    if isinstance(value, (int, float)):
        return float(value)
    when = dt_util.parse_datetime(value) if isinstance(value, str) else None
    return when.timestamp() if when is not None else 0.0


class Host:
    """What every board asks of the bench. All its processes are in `workers`, from before they are started until they are gone; an idle one is ended and
    started again when asked (end), and one that is closed starts none, whatever was under way (close)."""

    def __init__(self, hass: HomeAssistant, source: Path = SOURCE, asrun: AsRun | None = None) -> None:
        self.hass, self.source, self.asrun = hass, source, asrun or AsRun(hass)
        # each as it is said to a process, under a name nothing else had: one that was put together again is another
        self.homes: OrderedDict[str, tuple[str, bytes]] = OrderedDict()
        self.sets: OrderedDict[str, Lead] = OrderedDict()
        self.n = 0
        self.closed = False
        self.at: OrderedDict[str, tuple[_Worker, str]] = OrderedDict()  # a scenario someone goes on with → the process it stands in, and on which set
        self.workers: list[_Worker] = []
        self.most = how_many()
        self.told: dict[str, Any] = {"played": 0, "slowest_ms": 0, "no_answer": {}}  # since Home Assistant started, for the diagnostics
        self._later: CALLBACK_TYPE | None = None
        self._stop: Callable[[], None] | None = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, self._stopping)
        self._off = [hass.bus.async_listen(event, self._moved) for event in MOVED]

    @callback
    def _moved(self, _: Event) -> None:
        """The home is another: whatever is asked from here on is of it as it is now."""
        self.homes.clear()
        self.sets.clear()

    def _home(self, name: str) -> bytes:
        """The home as it is sent. One thing in it that can't be written down (an integration's own object, as an attribute) isn't the end of the rest."""
        told = {"op": "home", "key": name}
        try:
            return json_bytes({**told, "spec": home_of(self.hass)})
        except (TypeError, ValueError):
            return orjson.dumps({**told, "spec": home_of(self.hass, careful=True)}, default=_somehow, option=orjson.OPT_NON_STR_KEYS)

    def name(self) -> str:
        self.n += 1
        return str(self.n)

    async def play(self, home: str, sets: Mapping[str, Any], plays: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Each scenario's outcome; {"gone"}: its set isn't here any more, and is to be sent again; {"error"}: there is none, and why."""
        if home not in self.homes:
            name = self.name()
            self.homes[home] = (name, self._home(name))
        self.homes.move_to_end(home)
        _keep(self.homes, HOMES)
        for key, what in sets.items():
            self.sets[key] = Lead(self, self.homes[home], dict(what))
            self.sets.move_to_end(key)
        _keep(self.sets, SETS)
        return await asyncio.gather(*(self._one(p) for p in plays))

    @callback
    def past(self, sets: Iterable[str]) -> dict[str, Any]:
        """Of each of these, what was looked up of what led up to it, for the board to keep."""
        return {key: of.past for key in sets if (of := self.sets.get(key)) is not None and of.past}

    async def lead(self, of: Lead, told: tuple[str, bytes]) -> dict[str, Any]:
        """What of the time before it a scenario on this set goes by."""
        w = self._for(None, told[0])
        w.waiting += 1
        self._busy()
        try:
            async with w.lock:
                for name, what in (of.home, told):
                    if name not in w.has:
                        await w.ask(what)
                        w.has.add(name)
                out: dict[str, Any] = await w.ask(json_bytes({"op": "lead", "key": told[0]}))
                return out
        except OSError as err:
            raise BenchError(str(err)) from err
        finally:
            w.waiting -= 1

    def _for(self, sid: str | None, key: str) -> _Worker:
        """Where a scenario is played: where it stands, or else where there is the least to do. (Nowhere, once it is closed: whoever is given one starts it.)"""
        if self.closed:
            raise Closed
        if sid and sid in self.at and (w := self.at[sid][0]).proc is not None:
            return w
        w = min(self.workers, key=lambda x: (x.waiting, key not in x.has), default=None)
        if w is None or (w.waiting > 1 and len(self.workers) < self.most):
            w = _Worker(self.source)
            self.workers.append(w)
        return w

    async def _one(self, play: dict[str, Any]) -> dict[str, Any]:
        if (lead := self.sets.get(play["set"])) is None:
            return {"error": str(Closed())} if self.closed else {"gone": True}
        await lead.ready()
        of = (lead.home, lead.told)
        key, sid = of[1][0], play.get("sid")
        try:
            w = self._for(sid, key)
        except Closed as err:
            return {"error": str(err)}
        # (one gone on with that stood on another set is played from its start, and told from its start)
        anew = bool(sid and sid in self.at and self.at[sid][1] != key and play.get("have"))
        if sid:
            self.at[sid] = (w, key)
            self.at.move_to_end(sid)
            _keep(self.at, SIDS)
        w.waiting += 1
        self._busy()
        began = self.hass.loop.time()
        try:
            async with w.lock:
                message = json_bytes({"op": "play", **play, "set": key, **({"have": 0} if anew else {})})
                for again in (False, True):
                    try:
                        for name, told in of:
                            if name not in w.has:
                                await w.ask(told)
                                w.has.add(name)
                        out = await w.ask(message)
                    except Ended as err:
                        # (it may have ended long before this was asked of it: once more, in a new one)
                        if again:
                            raise
                        self._no(str(err))
                        continue
                    # (it has let go of one longest unused: said again, once)
                    if not out.get("gone") or again:
                        return {**out, "anew": True} if anew else out
                    w.has -= {of[0][0], key}
        except BenchError as err:
            return self._no(str(err))
        except OSError as err:
            return self._no(f"its process can't be started: {err}")
        finally:
            w.waiting -= 1
            self.told["played"] += 1
            self.told["slowest_ms"] = max(self.told["slowest_ms"], round((self.hass.loop.time() - began) * 1000))
        return {"gone": True}

    def _no(self, why: str) -> dict[str, Any]:
        # (what it says of a scenario of its own can name what is in the home: that it said something is all that is counted)
        kind = why if why.startswith(("no answer in ", "its process ", "its answer ")) else "it failed"
        self.told["no_answer"][kind] = self.told["no_answer"].get(kind, 0) + 1
        return {"error": why}

    @callback
    def counts(self) -> dict[str, Any]:
        """How it went since Home Assistant started: numbers, and nothing of what was played."""
        return {**self.told, "processes": sum(w.proc is not None for w in self.workers), "at_most": self.most}

    @callback
    def _busy(self) -> None:
        if self._later is not None:
            self._later()
        self._later = None if self.closed else async_call_later(self.hass, IDLE, self._idle)

    @callback
    def _idle(self, *_: Any) -> None:
        self._later = None
        if any(w.waiting for w in self.workers):
            self._busy()
            return
        self.end()

    async def _stopping(self, _: Event) -> None:
        self._stop = None
        await self.close()

    @callback
    def end(self) -> None:
        """Its processes, until someone asks again. (Asked only while nobody waits for one: _idle.)"""
        for w in self.workers:
            w.end()
        self.workers, self.at = [], OrderedDict()

    async def close(self) -> None:
        """For good: none is started from here on, and when this is done none is left."""
        self.closed = True
        for off in (self._later, self._stop, *self._off):
            if off is not None:
                off()
        self._later, self._stop, self._off = None, None, []
        self.homes.clear()
        self.sets.clear()
        await asyncio.gather(*(w.close() for w in self.workers))
        self.workers, self.at = [], OrderedDict()
