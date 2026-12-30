"""Whoever keeps the bench (0.39.0b16): starts its processes when a scenario is to be played, hands each what it needs, and ends them.

    home   as Home Assistant has it when a board first names it, put together once (home_of.py)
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

from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.json import json_bytes
from homeassistant.util.json import json_loads

from .home_of import home_of

_LOGGER = logging.getLogger(__name__)

SOURCE = Path(__file__).parent
HOMES, SETS, SIDS = 3, 60, 64
READY, LIMIT, IDLE = 60, 45, 900  # seconds: to start, for one scenario, and with nothing asked before it is ended
LINE = 256 * 1024 * 1024
MOST = 4
MAX_PLAYS = 64  # in one message
ENV = ("PATH", "LANG", "LC_ALL", "LC_CTYPE", "HOME", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT", "LD_LIBRARY_PATH", "LD_PRELOAD", "VIRTUAL_ENV")


class BenchError(Exception):
    """There is no answer, and why."""


class Ended(BenchError):
    """Its process ended by itself."""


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


def _keep(d: OrderedDict[str, Any], n: int) -> None:
    while len(d) > n:
        d.popitem(last=False)


class _Worker:
    """One process: asked one thing at a time."""

    def __init__(self, source: Path) -> None:
        self.source = source
        self.lock = asyncio.Lock()
        self.proc: asyncio.subprocess.Process | None = None
        self.waiting = self.n = 0
        self.has: set[str] = set()

    async def _start(self) -> None:
        env = {k: v for k in ENV if (v := os.environ.get(k))}
        env["PYTHONPATH"] = os.pathsep.join(p for p in sys.path if p)
        # (Home Assistant takes the entities of an area in the order a set has them, which is another in every process unless it is said)
        env["PYTHONHASHSEED"] = "0"
        self.has = set()
        self.proc = await asyncio.create_subprocess_exec(
            sys.executable, str(self.source / "child.py"), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, env=env, limit=LINE,
            start_new_session=True,  # (a scenario is played in a copy of the process: they are ended together)
        )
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
            raise Ended(await self._gone())
        return json_loads(line)

    async def _gone(self) -> str:
        """It ended by itself: with what, for whoever has to find out why (-9: the machine had no memory left for it)."""
        proc = self.proc
        self.end()
        with contextlib.suppress(TimeoutError):
            return f"its process ended ({await asyncio.wait_for(proc.wait(), 2)})" if proc is not None else "its process ended"
        return "its process ended"

    async def ask(self, message: bytes, limit: float = LIMIT) -> Any:
        """A line sent, and the one that answers it."""
        if self.proc is None:
            await self._start()
        assert self.proc is not None and self.proc.stdin is not None
        try:
            self.proc.stdin.write(message + b"\n")
            await self.proc.stdin.drain()
        except OSError as err:
            raise Ended(await self._gone()) from err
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
    """What every board asks of the bench."""

    def __init__(self, hass: HomeAssistant, source: Path = SOURCE) -> None:
        self.hass, self.source = hass, source
        self.homes: OrderedDict[str, bytes] = OrderedDict()
        self.sets: OrderedDict[str, tuple[str, bytes]] = OrderedDict()
        self.at: OrderedDict[str, _Worker] = OrderedDict()  # a scenario someone goes on with → the process it stands in
        self.workers: list[_Worker] = []
        self.most = how_many()
        self.told: dict[str, Any] = {"played": 0, "slowest_ms": 0, "no_answer": {}}  # since Home Assistant started, for the diagnostics
        self._later: CALLBACK_TYPE | None = None
        self._stop: Callable[[], None] | None = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, self._stopping)

    async def play(self, home: str, sets: Mapping[str, Any], plays: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Each scenario's outcome; {"gone"}: its set isn't here any more, and is to be sent again; {"error"}: there is none, and why."""
        if home not in self.homes:
            self.homes[home] = json_bytes({"op": "home", "key": home, "spec": home_of(self.hass)})
        self.homes.move_to_end(home)
        _keep(self.homes, HOMES)
        for key, what in sets.items():
            self.sets[key] = (home, json_bytes({"op": "set", "key": key, "home": home, "play": what}))
            self.sets.move_to_end(key)
        _keep(self.sets, SETS)
        return await asyncio.gather(*(self._one(p) for p in plays))

    def _for(self, sid: str | None, key: str) -> _Worker:
        """Where a scenario is played: where it stands, or else where there is the least to do."""
        if sid and (w := self.at.get(sid)) is not None and w.proc is not None:
            self.at.move_to_end(sid)
            return w
        w = min(self.workers, key=lambda x: (x.waiting, key not in x.has), default=None)
        if w is None or (w.waiting > 1 and len(self.workers) < self.most):
            w = _Worker(self.source)
            self.workers.append(w)
        if sid:
            self.at[sid] = w
            _keep(self.at, SIDS)
        return w

    async def _one(self, play: dict[str, Any]) -> dict[str, Any]:
        key = play["set"]
        if (of := self.sets.get(key)) is None or (home := self.homes.get(of[0])) is None:
            return {"gone": True}
        w = self._for(play.get("sid"), key)
        w.waiting += 1
        self._busy()
        began = self.hass.loop.time()
        try:
            async with w.lock:
                message = json_bytes({"op": "play", **play})
                for again in (False, True):
                    try:
                        if of[0] not in w.has:
                            await w.ask(home)
                            w.has.add(of[0])
                        if key not in w.has:
                            await w.ask(of[1])
                            w.has.add(key)
                        out = await w.ask(message)
                    except Ended as err:
                        # (it may have ended long before this was asked of it: once more, in a new one)
                        if again:
                            raise
                        self._no(str(err))
                        continue
                    # (it has let go of one longest unused: said again, once)
                    if not out.get("gone") or again:
                        return out
                    w.has -= {of[0], key}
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
        self._later = async_call_later(self.hass, IDLE, self._idle)

    @callback
    def _idle(self, *_: Any) -> None:
        self._later = None
        if any(w.waiting for w in self.workers):
            self._busy()
            return
        self.end()

    @callback
    def _stopping(self, _: Event) -> None:
        self._stop = None
        self.close()

    @callback
    def end(self) -> None:
        """Its processes, until someone asks again."""
        for w in self.workers:
            w.end()
        self.workers, self.at = [], OrderedDict()

    @callback
    def close(self) -> None:
        """For good."""
        self.end()
        self.homes.clear()
        self.sets.clear()
        for off in (self._later, self._stop):
            if off is not None:
                off()
        self._later = self._stop = None
