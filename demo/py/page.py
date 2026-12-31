"""The demo's home in the visitor's page: Home Assistant's core and the board's integration, in a web worker (demo/web/core.js).

The home was lived in as the demo was built (past.py). Here what was kept of it is moved to the visitor's own days and clock (`settle`), Home
Assistant is started on it (house.py), and the day goes on from there as it was going to (life.py). Nothing leaves the page, and a visit leaves
nothing behind. The sandbox's process is a second web worker (demo/web/bench.js, bench.py): its lines go there and come back as they are."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import datetime as dt
import json
import logging
from pathlib import Path
import re
import sqlite3
import time
from typing import Any

import house
import life

from homeassistant.components.recorder import util as recorder_util

DAY = 86400
logging.basicConfig(level=logging.ERROR, format="%(name)s: %(message)s")  # (in the browser's console)
# as a page's Python has it: the versions since have mended nothing the recorder goes by
recorder_util.MIN_VERSION_SQLITE = recorder_util._simple_version("3.39.0")  # noqa: SLF001


class Loop(asyncio.SelectorEventLoop):
    """asyncio's own, run a turn at a time whenever the page's worker has one for it: a web worker that waits hears nothing."""

    def __init__(self, later: Callable[[float], None]) -> None:
        super().__init__()
        self.later, self.turning, self.called = later, False, float("inf")

    def run_in_executor(self, _executor: object, func: Callable[..., Any], *args: Any) -> asyncio.Future[Any]:
        """Done here and now: there are no threads."""
        done = self.create_future()
        try:
            done.set_result(func(*args))
        except Exception as err:  # noqa: BLE001 - whoever waits for it is told
            done.set_exception(err)
        return done

    def _call_soon(self, *args: Any) -> asyncio.Handle:
        handle = super()._call_soon(*args)  # type: ignore[misc]
        self.wake(0.0)
        return handle

    def call_at(self, when: float, *args: Any, **more: Any) -> asyncio.TimerHandle:
        handle = super().call_at(when, *args, **more)
        self.wake(max(0.0, when - self.time()))
        return handle

    def wake(self, after: float) -> None:
        """A turn, so many seconds from now, unless there is one before that."""
        if not self.turning and self.time() + after < self.called:
            self.called = self.time() + after
            self.later(after * 1000)

    def turn(self) -> None:
        """All there is to do now, for a moment at most: then whoever waits with a question has a turn first."""
        self.called, self.turning = float("inf"), True
        asyncio._set_running_loop(self)  # noqa: SLF001
        until = time.monotonic() + 0.05
        try:
            while self._ready or (self._scheduled and self._scheduled[0]._when <= self.time()):  # type: ignore[attr-defined]  # noqa: SLF001
                self._run_once()  # type: ignore[attr-defined]
                if time.monotonic() > until:
                    break
        finally:
            asyncio._set_running_loop(None)  # noqa: SLF001
            self.turning = False
        if self._ready:  # type: ignore[attr-defined]
            self.wake(0.0)
        elif self._scheduled:  # type: ignore[attr-defined]
            self.wake(max(0.0, self._scheduled[0]._when - self.time()))  # type: ignore[attr-defined]  # noqa: SLF001


# a time as it is written: with +00:00 or Z it is the world's, and without it the home's own
_WRITTEN = re.compile(r"\b(20\d\d-\d\d-\d\d)(?:([T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(\+00:00|Z)?)?(?![\d-])")


class Moved:
    """Every time kept of the past, as it is in the visitor's days: so many days on, at the same hour of their clock."""

    def __init__(self, days: int, east: float, first: float, end: float) -> None:
        self.days, self.by = dt.timedelta(days=days), dt.timedelta(days=days, seconds=-east)
        self.secs = self.by.total_seconds()
        self.first, self.end = first - DAY, end + 2 * DAY
        self._known: dict[str, str] = {}

    def text(self, s: str) -> str:
        return _WRITTEN.sub(self._one, s) if "20" in s else s

    def _one(self, m: re.Match[str]) -> str:
        said = m[0]
        if (now := self._known.get(said)) is None:
            try:
                if m[3]:
                    at = dt.datetime.fromisoformat(said) + self.by
                    now = at.isoformat() if self.first < at.timestamp() - self.secs < self.end else said
                else:
                    day = dt.date.fromisoformat(m[1])
                    at_ = dt.datetime.combine(day, dt.time(12), dt.UTC).timestamp()
                    now = (day + self.days).isoformat() + (m[2] or "") if self.first < at_ < self.end else said
            except ValueError:
                now = said
            self._known[said] = now
        return now

    def all(self, x: Any) -> Any:
        """The same of all there is in a file."""
        if isinstance(x, str):
            return self.text(x)
        if isinstance(x, (int, float)) and not isinstance(x, bool):
            if self.first < x < self.end:
                return x + self.secs if isinstance(x, float) else int(x + self.secs)
            if self.first < x / 1000 < self.end:
                return x + self.secs * 1000 if isinstance(x, float) else int(x + self.secs * 1000)
            return x
        if isinstance(x, list):
            return [self.all(v) for v in x]
        if isinstance(x, dict):
            return {self.text(k): self.all(v) for k, v in x.items()}
        return x


def hour_of(now: dt.datetime) -> str:
    """Which of the hours put aside a visit at this moment of the visitor's starts from."""
    return f"{now.weekday()}-{now.hour}"


def settle(folder: Path, now: dt.datetime) -> None:
    """The past, which is of nobody's days, moved to those before this visit, and what comes after it left out."""
    past = json.loads((folder / "past.json").read_text())
    east = now.utcoffset().total_seconds()  # type: ignore[union-attr]
    # (the week put aside ends at past["end"]: which of its hours this one is)
    cut = past["end"] - (7 - now.weekday()) * DAY + now.hour * 3600
    here = now.replace(minute=0, second=0, microsecond=0).timestamp()
    days = round((here + east - cut) / DAY)
    moved = Moved(days, east, past["end"] - past["days"] * DAY, past["end"])
    for f in (folder / ".storage").iterdir():
        if f.name not in ("auth", "auth_provider.homeassistant"):
            f.write_text(json.dumps(moved.all(json.loads(f.read_text()))))
    db = sqlite3.connect(folder / "home-assistant_v2.db")
    db.execute("pragma journal_mode=off")
    db.execute("pragma synchronous=off")
    db.execute("delete from states where last_updated_ts > ?", (cut,))
    db.execute("delete from events where time_fired_ts > ?", (cut,))
    db.execute("update states set last_updated_ts = last_updated_ts + :by, last_changed_ts = last_changed_ts + :by, last_reported_ts = last_reported_ts + :by", {"by": moved.secs})
    db.execute("update events set time_fired_ts = time_fired_ts + ?", (moved.secs,))
    for table, column in (("states", "state"), ("state_attributes", "shared_attrs"), ("event_data", "shared_data")):
        old = db.execute(f"select rowid, {column} from {table} where {column} glob '*20[0-9][0-9]-[01][0-9]-*'").fetchall()
        db.executemany(f"update {table} set {column} = ? where rowid = ?", [(moved.text(text), row) for row, text in old])
    for run, start, end in db.execute("select run_id, start, end from recorder_runs").fetchall():
        said = [None if t is None else (dt.datetime.fromisoformat(t) + moved.by).isoformat(" ") for t in (start, end)]
        db.execute("update recorder_runs set start = ?, end = ?, closed_incorrect = 0 where run_id = ?", (said[0], said[1] and min(said[1], dt.datetime.fromtimestamp(here, dt.UTC).strftime("%Y-%m-%d %H:%M:%S.000000")), run))
    db.commit()
    db.close()
    # where the visitor is, as near as their clock says: the sun rises and sets by it
    said = (folder / "configuration.yaml").read_text()
    zone = getattr(now.tzinfo, "key", "UTC")
    (folder / "configuration.yaml").write_text(said.replace("longitude: 0", f"longitude: {round(east / 240, 2)}").replace("time_zone: UTC", f"time_zone: {zone}"))


def beside(post: Callable[[str], None], again: Callable[[], None]) -> Callable[[str], None]:
    """The sandbox's process is another web worker: what is sent to one goes to post, and what it says comes in by what this gives."""
    from custom_components.functions_board.bench import host  # noqa: PLC0415

    waiting: list[asyncio.Future[Any]] = []

    class Beside(host._Worker):  # noqa: SLF001
        async def _start(self) -> None:
            if self.closed:
                raise host.Closed
            self.proc, self.has = SimpleProc(), set()  # type: ignore[assignment]
            await self._said('{"id":null,"op":"new"}', host.READY)

        async def _said(self, message: str, limit: float) -> Any:
            answer: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
            waiting.append(answer)
            post(message)
            try:
                return await asyncio.wait_for(answer, limit)
            except BaseException as err:  # (what comes would be taken for the answer to the next)
                waiting.clear()
                self.end()
                again()
                if isinstance(err, TimeoutError):
                    raise host.BenchError(f"no answer in {round(limit)} seconds") from err
                raise

        async def ask(self, message: bytes, limit: float = host.LIMIT) -> Any:
            if self.proc is None:
                await self._start()
            got = await self._said(message.decode(), limit)
            if "error" in got:
                raise host.BenchError(got["error"])
            return got["out"]

        async def gone(self) -> int | None:
            self.end()
            return None

        def end(self) -> None:
            self.proc, self.has = None, set()

    class SimpleProc:
        returncode = None

    host._Worker = Beside  # type: ignore[misc]  # noqa: SLF001
    made = host.Host.__init__

    def one(self: Any, *args: Any, **more: Any) -> None:
        made(self, *args, **more)
        self.most = 1

    host.Host.__init__ = one  # type: ignore[method-assign]

    def said(line: str) -> None:
        if waiting:
            waiting.pop(0).set_result(json.loads(line))

    return said


class Page:
    """What the worker calls (demo/web/core.js)."""

    def __init__(self, folder: str, later: Callable[[float], None], tell: Callable[..., None], post: Callable[[str], None], again: Callable[[], None]) -> None:
        self.folder, self.tell = Path(folder), tell
        self.loop = Loop(later)
        self.post, self.again = post, again
        self.pages: dict[int, Any] = {}
        self.home = house.House(folder)
        self.bench: Callable[[str], None] = lambda _: None

    def start(self) -> None:
        self.loop.create_task(self._start())

    async def _start(self) -> None:
        try:
            import sys  # noqa: PLC0415

            sys.path.insert(0, str(self.folder))
            import custom_components.functions_board as board  # noqa: PLC0415

            # (the page's files are the website's own, already as the integration would make them)
            board._frontend_snapshot = lambda *_: ("demo", board.FRONTEND_DIR)  # noqa: SLF001
            self.bench = beside(self.post, self.again)
            await self.home.start()
        except Exception as err:  # noqa: BLE001 - said on the page
            import traceback  # noqa: PLC0415

            self.tell("failed", f"{type(err).__name__}: {err}\n{traceback.format_exc()[-3000:]}")
            return
        self.tell("ready", "")
        await self._live()

    async def _live(self) -> None:
        """The day goes on: what would happen in the house from now, when it would."""
        hass = self.home.hass
        while True:
            now = dt.datetime.now().astimezone(dt_zone(hass))
            midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
            for at, action, entity, data in life.day(now.toordinal(), now.weekday(), now.month):
                wait = midnight.timestamp() + at - time.time()
                if wait < 0:
                    continue
                await asyncio.sleep(wait)
                domain, name = action.split(".")
                await hass.services.async_call(domain, name, {**data, "entity_id": entity}, blocking=False)
            await asyncio.sleep(max(1.0, midnight.timestamp() + DAY - time.time()))

    def connect(self, n: int) -> None:
        self.pages[n] = self.home.connect(lambda text: self.tell("said", text, n))

    def take(self, n: int, text: str) -> None:
        if n in self.pages:
            self.loop.call_soon(self.pages[n][0], text)

    def close(self, n: int) -> None:
        if (page := self.pages.pop(n, None)) is not None:
            self.loop.call_soon(page[1])

    def fetch(self, n: int, method: str, path: str, body: Any, headers: str) -> None:
        given = bytes(body.to_py() if hasattr(body, "to_py") else body)

        async def answer() -> None:
            try:
                status, kept, out = await self.home.fetch(method, path, given, json.loads(headers))
            except Exception as err:  # noqa: BLE001 - as a server would
                status, kept, out = 500, {"Content-Type": "text/plain"}, f"{type(err).__name__}: {err}".encode()
            self.tell("answer", out, n, status, json.dumps(kept))

        self.loop.create_task(answer())


def dt_zone(hass: Any) -> dt.tzinfo:
    from homeassistant.util import dt as dt_util  # noqa: PLC0415

    return dt_util.get_default_time_zone()
