"""The bench's process (0.39.0b16): asked on its standard input, a line of JSON at a time, and answering on its output. It has no other way in or
out: every kind of socket is taken from it before Home Assistant is imported.

Run by host.py, beside Home Assistant, and only there."""

from __future__ import annotations

import sys

if __name__ == "__main__":
    sys.path.insert(0, sys.argv[1])

import asyncio  # noqa: E402
import json  # noqa: E402
import logging  # noqa: E402
import os  # noqa: E402
import traceback  # noqa: E402

from functions_bench import clock  # noqa: E402  (the clock first: see there)

_OUT = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
os.dup2(2, 1)
KEEP = 4  # scenarios kept as they stand, for whoever goes on with one
HOMES = 3


def _seal() -> None:
    """No way out of here: whatever an integration's code would try."""
    import socket  # noqa: PLC0415

    def no(*_: object, **__: object) -> None:
        raise OSError("the bench has no network")

    socket.socket.connect = no  # type: ignore[method-assign,assignment]
    socket.socket.connect_ex = no  # type: ignore[method-assign,assignment]
    socket.socket.bind = no  # type: ignore[method-assign,assignment]
    socket.getaddrinfo = no  # type: ignore[assignment]
    socket.create_connection = no  # type: ignore[assignment]


class Bench:
    def __init__(self) -> None:
        self.homes: dict[str, object] = {}
        self.live: dict[str, object] = {}

    async def home(self, m: dict) -> dict:
        from functions_bench.home import Home  # noqa: PLC0415

        self.homes[m["id"]] = Home(m["spec"])
        while len(self.homes) > HOMES:
            self.homes.pop(next(iter(self.homes)))
        return {"ok": True}

    async def play(self, m: dict) -> dict:
        """A scenario's steps, from the first: one that stands where they begin goes on from there."""
        from functions_bench.play import Scenario  # noqa: PLC0415

        home = self.homes.get(m["home"])
        if home is None:
            return {"lost": "home"}
        steps, answers, sid = m.get("steps") or [], m.get("answers") or {}, m.get("sid")
        s = self.live.pop(sid, None) if sid else None
        mark = json.dumps([m["home"], m.get("play"), answers], sort_keys=True)
        if s is not None and (s.mark != mark or s.done != steps[: len(s.done)]):
            await s.end()
            s = None
        if s is None:
            # (one at a time holds the stage: the clock is everybody's)
            s = Scenario(home, m["play"])
            s.stage.answers, s.mark = answers, mark
            await s.begin()
        else:
            clock.Clock.now = s.clock
        await s.go(steps[len(s.done):])
        out = s.tell(m.get("have") or 0)
        if sid and "need" not in out:
            s.clock = clock.Clock.now
            self.live[sid] = s
            while len(self.live) > KEEP:
                await self.live.pop(next(iter(self.live))).end()
        else:
            await s.end()
        return out

    async def drop(self, m: dict) -> dict:
        if (s := self.live.pop(m.get("sid"), None)) is not None:
            await s.end()
        return {"ok": True}


async def _serve(bench: Bench, lines: asyncio.Queue) -> None:
    while (line := await lines.get()) is not None:
        m = json.loads(line)
        try:
            out = await getattr(bench, m["op"])(m)
        except Exception as err:  # noqa: BLE001 - told, and the next one is asked
            out = {"error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-4000:]}
        _OUT.write(json.dumps({"id": m.get("id"), "out": out}, default=str, separators=(",", ":")) + "\n")


def main() -> None:
    _seal()
    logging.disable(logging.CRITICAL)
    from functions_bench import home  # noqa: PLC0415

    home.install()
    clock.install()
    bench = Bench()
    for line in sys.stdin:
        loop = bench.loop if hasattr(bench, "loop") else None
        if loop is None:
            loop = bench.loop = clock.Loop()
            asyncio.set_event_loop(loop)
        m = json.loads(line)
        try:
            out = loop.run_until_complete(getattr(bench, m["op"])(m))
        except Exception as err:  # noqa: BLE001 - told, and the next one is asked
            out = {"error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-4000:]}
        _OUT.write(json.dumps({"id": m.get("id"), "out": out}, default=str, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
