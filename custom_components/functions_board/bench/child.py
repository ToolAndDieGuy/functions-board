"""The bench's process (0.39.0b16): asked on its standard input, a line of JSON at a time, and answering on its output. It has no other way in or
out: every kind of socket is taken from it before Home Assistant is imported.

Run by host.py, beside Home Assistant, and only there."""

from __future__ import annotations

import sys
import types

NAME = "functions_bench"  # (what this folder is called here: by the integration's own name, all of the integration would come with it)

if __name__ == "__main__":
    _here = __file__.rpartition("/")[0] or "."
    # (the folder itself is no place to import from: a file here may be called as a library is)
    sys.path[:] = [p for p in sys.path if p not in ("", _here)]
    _pkg = types.ModuleType(NAME)
    _pkg.__path__ = [_here]
    sys.modules[NAME] = _pkg

import contextlib  # noqa: E402
import json  # noqa: E402
import logging  # noqa: E402
import os  # noqa: E402
import traceback  # noqa: E402
from typing import Any  # noqa: E402

from functions_bench import clock  # noqa: E402  (first of all: see there)

LIVE, HOMES, SETS = 4, 3, 60  # how many scenarios stay as they stand, for whoever goes on with one; how many homes; how many sets of configs


def _seal() -> None:
    """No way out of here: whatever an integration's code would try."""
    import socket  # noqa: PLC0415

    def no(*_: object, **__: object) -> None:
        raise OSError("the bench has no network")

    for name in ("connect", "connect_ex", "bind", "sendto"):
        setattr(socket.socket, name, no)
    socket.getaddrinfo = socket.create_connection = no  # type: ignore[assignment]


def _room(d: dict[str, Any], n: int) -> None:
    while len(d) > n:
        d.pop(next(iter(d)))


class Bench:
    """What it was told, and the scenarios that stand."""

    def __init__(self) -> None:
        self.homes: dict[str, Any] = {}
        self.sets: dict[str, tuple[str, dict[str, Any]]] = {}
        self.live: dict[str, Any] = {}
        self.found: dict[str, set[str]] = {}  # configs → what of the home was gone by that they were not sent with, as told already

    def home(self, m: dict[str, Any]) -> Any:
        from functions_bench.home import Home  # noqa: PLC0415

        self.homes.pop(m["key"], None)
        self.homes[m["key"]] = Home(m["spec"])
        _room(self.homes, HOMES)
        return True

    def set(self, m: dict[str, Any]) -> Any:
        """Configs, and what of the home is another for them: what scenarios are played on."""
        self.sets.pop(m["key"], None)
        self.sets[m["key"]] = (m["home"], m["play"])
        self.found[m["key"]] = set()
        _room(self.sets, SETS)
        _room(self.found, SETS)
        return True

    def play(self, m: dict[str, Any]) -> dict[str, Any]:
        """A scenario's steps, from the first: one that stands where they begin goes on from there."""
        from functions_bench.given import given  # noqa: PLC0415
        from functions_bench.play import Scenario  # noqa: PLC0415

        of = self.sets.get(m["set"])
        home = self.homes.get(of[0]) if of else None
        if of is None or home is None:
            return {"gone": True}
        steps, answers, sid = m.get("steps") or [], m.get("answers") or {}, m.get("sid")
        s = self.live.pop(sid, None) if sid else None
        mark = json.dumps([m["set"], answers], sort_keys=True)
        if s is not None and (s.mark != mark or s.done != steps[: len(s.done)]):
            s.end()
            s = None
        try:
            if s is None:
                s = Scenario(home, of[1])
                s.stage.answers, s.mark = answers, mark
                s.begin()
            if m.get("plan") is not None:
                s.follow(m["plan"])
            else:
                s.go(steps[len(s.done):])
            out = s.tell(m.get("have") or 0)
            if m.get("render"):
                out["rendered"] = s.render(m["render"])
            if m.get("given"):
                out["given"] = given(s.stage)
            out["found"] = s.found(self.found[m["set"]])
        except BaseException:
            if s is not None:
                s.end()
            raise
        if sid and out.get("need") is None:
            self.live[sid] = s
            while len(self.live) > LIVE:
                self.live.pop(next(iter(self.live))).end()
        else:
            s.end()
        return out

    def drop(self, m: dict[str, Any]) -> Any:
        if (s := self.live.pop(m.get("sid"), None)) is not None:
            s.end()
        return True


def main() -> None:
    # (Home Assistant goes first)
    with contextlib.suppress(AttributeError, OSError):
        os.nice(10)
    out = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
    os.dup2(2, 1)
    _seal()
    logging.disable(logging.CRITICAL)
    from functions_bench import home  # noqa: PLC0415

    home.install()
    clock.install()
    bench = Bench()
    out.write('{"ready":true}\n')
    for line in sys.stdin:
        m = json.loads(line)
        try:
            got: dict[str, Any] = {"out": getattr(bench, m["op"])(m)}
        except Exception as err:  # noqa: BLE001 - told, and the next one is asked
            got = {"error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-4000:]}
        out.write(json.dumps({"id": m.get("id"), **got}, default=str, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
