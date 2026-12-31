"""The bench's clock (0.39.0b16): a loop on which time stands still while anything is left to do, and then is the next timer's.

Imported before anything of Home Assistant, in the bench's own process and nowhere else: it takes the place of the process's clock, which
Home Assistant asks (time.time, time.monotonic, dt_util.utcnow) for all it does. So a day goes by in as long as its work takes, in the order
it would, and the same scenario comes out the same every time."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import datetime as dt
import heapq
import random
import time
from typing import Any

if __name__ != "functions_bench.clock":  # (the name it has there: child.py)
    raise ImportError("the bench's clock takes the place of the whole process's: it is for the bench's own process and no other")

real = time.perf_counter
# a timer is reached a hair after it is due, as in a home: a door open for five minutes has been so for more than five by the time anyone asks
HAIR = 2e-6


def reached(when: float) -> float:
    """What time it is once a timer goes off. The hair is of the moment and not of the timer: a run that waits ten times, each wait counted from
    the end of the one before, isn't ten hairs late (and so not over yet when a scenario looks, on the very second it should be)."""
    on = round(when, 3)
    return round((on if abs(when - on) < HAIR * 1.25 else when) + HAIR, 6)


class Clock:
    """What time it is here, in seconds since 1970."""

    starting = False  # a home is being set up: nothing has happened in it yet
    now = 0.0


time.time = lambda: Clock.now
time.monotonic = lambda: Clock.now

from homeassistant.util import dt as dt_util  # noqa: E402  (before whatever takes these by name)

dt_util.utcnow = lambda: dt.datetime.fromtimestamp(Clock.now, dt.UTC)
dt_util.now = lambda time_zone=None: dt.datetime.fromtimestamp(Clock.now, time_zone or dt_util.DEFAULT_TIME_ZONE)


class Timer(asyncio.TimerHandle):
    """Of two for one moment, the one that was set first is first. In a home, where time goes on while things are done, that one is due a little earlier: a door
    that has been open for a minute, and a run that has waited one since the door opened."""

    __slots__ = ("n",)

    def __lt__(self, other: Any) -> bool:
        return (self._when, self.n) < (other._when, other.n)

    def __le__(self, other: Any) -> bool:
        return self is other or self < other


class Loop(asyncio.SelectorEventLoop):
    """asyncio's own, but for how it waits."""

    until: float | None = None
    arrived: asyncio.Future[None] | None = None
    timers = 0

    def __init__(self, *args: Any) -> None:
        super().__init__(*args)
        # (seconds since 1970 as a float are a quarter of a millionth of a second apart: as near as that, it is time)
        self._clock_resolution = HAIR / 2

    def time(self) -> float:
        return Clock.now

    def next_at(self) -> float | None:
        """When the next timer is due."""
        while self._scheduled and self._scheduled[0]._cancelled:
            handle = heapq.heappop(self._scheduled)
            handle._scheduled = False
            self._timer_cancelled_count -= 1
        return self._scheduled[0]._when if self._scheduled else None

    def call_at(self, when: float, callback: Callable[..., Any], *args: Any, context: Any = None) -> asyncio.TimerHandle:
        """asyncio's own, with whose turn it is of those that are due together."""
        timer = Timer(round(when, 6), callback, args, self, context)
        timer.n = self.timers = self.timers + 1
        heapq.heappush(self._scheduled, timer)
        timer._scheduled = True
        return timer

    def run_in_executor(self, executor: object, func: Callable[..., Any], *args: Any) -> asyncio.Future[Any]:
        """Done here and now: a thread would be done some time, and here nothing waits for one."""
        done = self.create_future()
        try:
            done.set_result(func(*args))
        except Exception as err:  # noqa: BLE001 - whoever waits for it is told
            done.set_exception(err)
        return done

    def _run_once(self) -> None:
        if not self._ready and self.arrived is not None:
            when = self.next_at()
            if self.until is None or when is None or when > self.until + 2 * HAIR:
                # nothing left to do before the moment asked for (or at all, now)
                if self.until is not None:
                    Clock.now = max(Clock.now, self.until)
                arrived, self.arrived = self.arrived, None
                if not arrived.done():
                    arrived.set_result(None)
            else:
                Clock.now = max(Clock.now, reached(when))
        super()._run_once()

    async def still(self) -> None:
        """Until all there is to do now is done."""
        self.until, self.arrived = None, self.create_future()
        await self.arrived

    async def to(self, when: float) -> None:
        """On to that time, doing all that is due on the way."""
        self.until, self.arrived = when, self.create_future()
        try:
            await self.arrived
        finally:
            self.until = None


def install() -> None:
    """Home Assistant's own ways of asking the time, once it is imported."""
    from homeassistant.helpers import event  # noqa: PLC0415

    event.time_tracker_utcnow = dt_util.utcnow
    event.time_tracker_timestamp = lambda: Clock.now
    # a time trigger goes off a random part of a second after its time, so that a home's don't all go off at once. Here they do, at the time
    # they name, so that two versions of a function are told apart by what they do and not by chance
    for name in ("RANDOM_MICROSECOND_MIN", "RANDOM_MICROSECOND_MAX"):
        if hasattr(event, name):
            setattr(event, name, 0)
    # what a trigger names is to come: one for the very second a scenario starts in has been, as it has in a home that was running before
    following = event._TrackUTCTimeChange._calculate_next  # noqa: SLF001
    event._TrackUTCTimeChange._calculate_next = lambda self, now: following(self, now + dt.timedelta(seconds=1) if Clock.starting else now)  # noqa: SLF001


def chance(n: int) -> object:
    """The same chances every time: a template's random number is one of them."""
    return random.Random(n).getstate()
