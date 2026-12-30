"""Whoever keeps the bench (0.39.0b16): starts its processes when a scenario is to be played, hands each what it needs, and ends them.

    home   as Home Assistant has it when a board first names it, put together once (home_of.py), and again once its settings, its registries
           or its services are others: nobody has to say so, and nothing is played on a home that was
    sets   the configs of a scenario, and what of the home the board has otherwise, sent by the board
    plays  a scenario's steps, answered by what came of it (play.py)

A process here is this Home Assistant's own Python with this Home Assistant's own packages, and with nothing of what is set for Home Assistant
itself (its environment holds keys). It is given a line at a time and has so long for it: one that doesn't answer is ended, and whoever asked
is told. None of what it is sent is written down anywhere."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Callable, Mapping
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
from homeassistant.util.json import json_loads
import orjson

from .home_of import home_of

_LOGGER = logging.getLogger(__name__)

SOURCE = Path(__file__).parent
HOMES, SETS, SIDS = 3, 60, 64
READY, LIMIT, IDLE = 60, 45, 900  # seconds: to start, for one scenario, and with nothing asked before it is ended
WAIT = 5  # ... and for a process that was ended to be gone
LINE = 256 * 1024 * 1024
MOST = 4
MAX_PLAYS = 64  # in one message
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


class Host:
    """What every board asks of the bench. All its processes are in `workers`, from before they are started until they are gone; an idle one is ended and
    started again when asked (end), and one that is closed starts none, whatever was under way (close)."""

    def __init__(self, hass: HomeAssistant, source: Path = SOURCE) -> None:
        self.hass, self.source = hass, source
        # each as it is said to a process, under a name nothing else had: one that was put together again is another
        self.homes: OrderedDict[str, tuple[str, bytes]] = OrderedDict()
        self.sets: OrderedDict[str, tuple[tuple[str, bytes], tuple[str, bytes]]] = OrderedDict()  # its home, and it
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

    def _name(self) -> str:
        self.n += 1
        return str(self.n)

    async def play(self, home: str, sets: Mapping[str, Any], plays: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Each scenario's outcome; {"gone"}: its set isn't here any more, and is to be sent again; {"error"}: there is none, and why."""
        if home not in self.homes:
            name = self._name()
            self.homes[home] = (name, self._home(name))
        self.homes.move_to_end(home)
        _keep(self.homes, HOMES)
        for key, what in sets.items():
            name = self._name()
            self.sets[key] = (self.homes[home], (name, json_bytes({"op": "set", "key": name, "home": self.homes[home][0], "play": what})))
            self.sets.move_to_end(key)
        _keep(self.sets, SETS)
        return await asyncio.gather(*(self._one(p) for p in plays))

    def _for(self, sid: str | None, key: str) -> _Worker:
        """Where a scenario is played: where it stands, or else where there is the least to do."""
        if sid and sid in self.at and (w := self.at[sid][0]).proc is not None:
            return w
        w = min(self.workers, key=lambda x: (x.waiting, key not in x.has), default=None)
        if w is None or (w.waiting > 1 and len(self.workers) < self.most):
            w = _Worker(self.source)
            self.workers.append(w)
        return w

    async def _one(self, play: dict[str, Any]) -> dict[str, Any]:
        if self.closed:
            return {"error": str(Closed())}
        if (of := self.sets.get(play["set"])) is None:
            return {"gone": True}
        key, sid = of[1][0], play.get("sid")
        w = self._for(sid, key)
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
