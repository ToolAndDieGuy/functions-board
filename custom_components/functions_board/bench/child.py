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

from collections.abc import Hashable, Iterable, Mapping, Sequence, Set  # noqa: E402
import contextlib  # noqa: E402
import datetime as dt  # noqa: E402
import gc  # noqa: E402
import json  # noqa: E402
import logging  # noqa: E402
import os  # noqa: E402
import signal  # noqa: E402
import traceback  # noqa: E402
from typing import Any  # noqa: E402

from functions_bench import clock  # noqa: E402  (first of all: see there)

# how many scenarios stay as they stand, for whoever goes on with one; how many homes; how many sets of configs; and how many of these stand set up
LIVE, HOMES, SETS, READY = 4, 3, 60, 4
PLAIN = ("", 0, 0.5, True, None, b"", (), [], {}, set(), dt.datetime.min, dt.timedelta(0))


def _seal() -> None:
    """No way out of here: whatever an integration's code would try."""
    import socket  # noqa: PLC0415

    def no(*_: object, **__: object) -> None:
        raise OSError("the bench has no network")

    for name in ("connect", "connect_ex", "bind", "sendto", "sendmsg"):
        setattr(socket.socket, name, no)
    socket.getaddrinfo = socket.create_connection = no  # type: ignore[assignment]


class PlayError(Exception):
    """What a scenario played apart ended on: in its own words, and where."""


def _room(d: dict[str, Any], n: int) -> None:
    while len(d) > n:
        d.pop(next(iter(d)))


class Bench:
    """What it was told, and the scenarios that stand."""

    def __init__(self) -> None:
        self.homes: dict[str, Any] = {}
        self.sets: dict[str, tuple[str, dict[str, Any]]] = {}
        self.live: dict[str, Any] = {}
        self.ready: dict[str, Any] = {}  # a set → a scenario on it with nothing done yet
        # the sets played on before. The first scenario on one is played here, and what Python and Home Assistant work out once is worked out for
        # all the copies after it
        self.again: set[str] = set()
        self.found: dict[str, set[str]] = {}  # configs → what of the home was gone by that they were not sent with, as told already

    def home(self, m: dict[str, Any]) -> Any:
        from functions_bench.home import Home  # noqa: PLC0415

        self.homes.pop(m["key"], None)
        self.homes[m["key"]] = Home(m["spec"])
        for key in [k for k in self.ready if self.sets[k][0] == m["key"]]:
            self.ready.pop(key).end()
        _room(self.homes, HOMES)
        return True

    def set(self, m: dict[str, Any]) -> Any:
        """Configs, and what of the home is another for them: what scenarios are played on."""
        key = m["key"]
        if (old := self.ready.pop(key, None)) is not None:
            old.end()
        self.sets.pop(key, None)
        self.sets[key] = (m["home"], m["play"])
        self.found[key] = set()
        _room(self.sets, SETS)
        _room(self.found, SETS)
        for gone in [k for k in self.ready if k not in self.sets]:
            self.ready.pop(gone).end()
        self.again &= self.sets.keys()
        return True

    def _fresh(self, key: str, *, keep: bool) -> Any:
        """A scenario on this set with nothing done yet. Setting one up takes many times what playing it does, so it is kept, to be copied."""
        from functions_bench.play import Scenario  # noqa: PLC0415

        if (s := self.ready.pop(key, None)) is not None:
            if keep:
                self.ready[key] = s
            return s
        s = Scenario(self.homes[self.sets[key][0]], self.sets[key][1])
        try:
            s.begin()
        except BaseException:
            s.end()
            raise
        if keep:
            self.ready[key] = s
            while len(self.ready) > READY:
                self.ready.pop(next(iter(self.ready))).end()
            # (what kind of thing a plain value is, asked at every step: Python works it out once for each, and a copy knows what is known here)
            for kind in (Mapping, Sequence, Set, Iterable, Hashable):
                for value in PLAIN:
                    isinstance(value, kind)
            # (what is there by now is there for good: nothing goes through it again, here or in a copy)
            gc.collect()
            gc.freeze()
        return s

    def play(self, m: dict[str, Any]) -> dict[str, Any]:
        """A scenario's steps, from the first: one that stands where they begin goes on from there."""
        of = self.sets.get(m["set"])
        if of is None or of[0] not in self.homes:
            return {"gone": True}
        if (sid := m.get("sid")) is None and m["set"] in self.again and hasattr(os, "fork"):
            return self._apart(m)
        self.again.add(m["set"])
        steps, answers = m.get("steps") or [], m.get("answers") or {}
        s = self.live.pop(sid, None) if sid else None
        mark = json.dumps([m["set"], answers], sort_keys=True)
        if s is not None and (s.mark != mark or s.done != steps[: len(s.done)]):
            s.end()
            s = None
        if s is None:
            s = self._fresh(m["set"], keep=False)
            s.mark = mark
        try:
            out = self._played(s, m)
        except BaseException:
            s.end()
            raise
        if sid and out.get("need") is None:
            self.live[sid] = s
            while len(self.live) > LIVE:
                self.live.pop(next(iter(self.live))).end()
        else:
            s.end()
        return out

    def _played(self, s: Any, m: dict[str, Any]) -> dict[str, Any]:
        from functions_bench.given import given  # noqa: PLC0415

        s.stage.answers = m.get("answers") or {}
        if m.get("plan") is not None:
            s.follow(m["plan"])
        else:
            s.go((m.get("steps") or [])[len(s.done) :])
        out: dict[str, Any] = s.tell(m.get("have") or 0)
        if m.get("render"):
            out["rendered"] = s.render(m["render"])
        if m.get("given"):
            out["given"] = given(s.stage)
        out["found"] = s.found(self.found[m["set"]])
        return out

    def _apart(self, m: dict[str, Any]) -> dict[str, Any]:
        """One played once and told: in a copy of this process as it stands, which ends with it. So none finds anything of the one before."""
        s = self._fresh(m["set"], keep=True)
        source, sink = os.pipe()
        if os.fork() == 0:
            try:
                os.close(source)
                try:
                    got = {"out": self._played(s, m)}
                except Exception as err:  # noqa: BLE001 - told, as any is
                    got = {"error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-4000:]}
                with os.fdopen(sink, "wb") as f:
                    f.write(json.dumps(got, default=str, separators=(",", ":")).encode())
            finally:
                os._exit(0)
        os.close(sink)
        with os.fdopen(source, "rb") as f:
            said = f.read()
        if not said:
            raise ChildProcessError("the scenario's process ended")
        got = json.loads(said)
        if "error" in got:
            raise PlayError(got["error"], got["trace"])
        out: dict[str, Any] = got["out"]
        self.found[m["set"]].update(out["found"])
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
    if hasattr(signal, "SIGCHLD"):  # (nobody waits for a copy to have ended)
        signal.signal(signal.SIGCHLD, signal.SIG_IGN)
    _seal()
    # (what Home Assistant logs is nobody's to read here, but for what went wrong)
    logging.disable(logging.WARNING)
    from functions_bench import home, record  # noqa: PLC0415

    logging.getLogger().handlers = [record.Stumbles()]
    home.install()
    clock.install()
    bench = Bench()
    out.write('{"ready":true}\n')
    for line in sys.stdin:
        m = json.loads(line)
        try:
            got: dict[str, Any] = {"out": getattr(bench, m["op"])(m)}
        except PlayError as err:
            got = {"error": err.args[0], "trace": err.args[1]}
        except Exception as err:  # noqa: BLE001 - told, and the next one is asked
            got = {"error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-4000:]}
        out.write(json.dumps({"id": m.get("id"), **got}, default=str, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
