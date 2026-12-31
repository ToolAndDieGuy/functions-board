"""Real Home Assistant cores for the board's tests, one at a time in this process (the test system's trial).

A core is Home Assistant's own code, set up by its own bootstrap on a folder of its own, with the integration from this
repo on it and no frontend page. The first start loads the modules (about two seconds); each after is about half a second,
so every test gets a new one and nothing is ever put back.

One JSON object a line on stdin, one on stdout: {"id", "do", ...} → {"id", "ok", "result" | "error"}.
  open    {files, entities, demo}  a folder written from `files`, a core started on it → {url, token, user}
  settle  {}                       everything set off so far is done, the engine's work included
  act     {domain, service, data}  an action nobody signed in asked for (an automation would)
  state   {entity_id, state, attributes}   a plain entity's state, as its device would report it
  fail    {point, how, times}      Home Assistant goes wrong at that point so many times (null: from now on). Points: an action
                                   ("automation.turn_on"), "store automation" (or script, scene), "delete automation", "make
                                   label", "delete label", "change entity". How: refuse; lose (done, answered with an error);
                                   ignore (answered as done, not done); hold (stopped there until go)
  go      {point}                  no more of that, and whatever was held there goes on
  write   {file, text}             a file of the home written by hand (its part is reloaded by its own action)
  later   {seconds}                that much time gone by: every timer due by then, run
  record  {}                       Home Assistant's own record of what is on and off written now, as it is every 15 minutes
  restart {cut}                    stopped, and a new core started on the same folder → {token}. cut: the power went, so Home
                                   Assistant's record of what was on and off is the one it last wrote on its own (every 15
                                   minutes), not the one it writes as it stops
  close   {}                       the core stopped, its folder gone
What a person or a page would do goes over the core's own websocket, not through here.
"""

from __future__ import annotations

import asyncio
import functools
import gc
import json
import logging
import os
from pathlib import Path
import shutil
import socket
import sys
import tempfile
import time
import weakref
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from homeassistant import bootstrap, config as conf_util, core, loader  # noqa: E402
from homeassistant.auth.const import GROUP_ID_ADMIN  # noqa: E402
from homeassistant.components.config import view as config_view  # noqa: E402
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError  # noqa: E402
from homeassistant.helpers import entity_registry as er, label_registry as lr, restore_state  # noqa: E402

DOMAIN = "functions_board"
CLIENT = "http://fake.ha/"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Host:
    """The core running now, if any."""

    def __init__(self) -> None:
        self.hass: core.HomeAssistant | None = None
        self.dir: Path | None = None
        self.wrong: dict[str, dict[str, Any]] = {}
        self.held = 0
        self.gone = 0.0
        loop, real = asyncio.get_running_loop(), time.monotonic
        loop.time = lambda: real() + self.gone  # type: ignore[method-assign]
        # (0.39.0b16) One loop here has every core in its turn, and Home Assistant leaves what a core still had to do later (its looks
        # now and then, a write a while after a change) on the loop when it stops: its own process ends there. Here it didn't, so a
        # core that was stopped went on working beside those after it, forty of them in the end, and wrote what it knew into a folder
        # already removed or, after a restart, into the folder of the core that followed. What is put on the loop for later is kept by
        # whom it was for, and taken off when that core stops (`stop`)
        self.due: weakref.WeakSet[asyncio.TimerHandle] = weakref.WeakSet()
        self.was: weakref.WeakSet[asyncio.TimerHandle] = weakref.WeakSet()
        at = loop.call_at

        def call_at(when: float, callback: Any, *args: Any, context: Any = None) -> asyncio.TimerHandle:
            handle = at(when, callback, *args, context=context)
            self.due.add(handle)
            return handle

        loop.call_at = call_at  # type: ignore[method-assign]

    async def stop(self, hass: core.HomeAssistant) -> None:
        """A core stopped, as its process ending stops it: nothing of it is left to happen later."""
        await hass.async_stop(force=True)
        for handle in list(self.due):
            handle.cancel()
            self.was.add(handle)
        self.due.clear()
        # What in this process remembers answers forgets them here too: such a memory holds what it was asked of. The web server's
        # (aiohttp's, of which handlers go with which app) has no limit, since a process has one app, so it held every core a page had
        # asked anything of, with all that core was: the stopped cores of four workers stood at 12 GB on GitHub's machine, which shut
        # down under them three times. Then what the core was is given back now, once nobody here holds it (left to Python, that
        # comes when it comes: its 3.14 collected a little at a time until 3.14.5)
        for memory in [o for o in gc.get_objects() if isinstance(o, functools._lru_cache_wrapper)]:
            memory.cache_clear()
        if self.hass is hass:
            self.hass = None
            del hass
            gc.collect()

    async def cores(self) -> int:
        """How many cores there are in this process: the one in use, and the one Home Assistant itself still points at."""
        gc.collect()
        return sum(1 for o in gc.get_objects() if isinstance(o, core.HomeAssistant))

    async def stopped(self) -> int:
        """How much of the cores that were stopped is still to happen."""
        now = asyncio.get_running_loop().time()
        return sum(1 for handle in self.was if not handle.cancelled() and handle.when() > now)

    async def open(self, files: dict[str, str], entities: dict[str, Any]) -> dict[str, Any]:
        if self.hass is not None:
            await self.close()
        self.dir = Path(tempfile.mkdtemp(prefix="fbcore_"))
        port = self.port = free_port()
        for name, text in files.items():
            path = self.dir / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text.replace("{port}", str(port)))
        (self.dir / "custom_components").mkdir(exist_ok=True)
        (self.dir / "custom_components" / DOMAIN).symlink_to(ROOT / "custom_components" / DOMAIN)
        self.entities = entities
        hass = await self.boot()
        flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"}, data={})
        if flow["type"].value == "form":
            await hass.config_entries.flow.async_configure(flow["flow_id"], {})
        await hass.async_start()
        await hass.async_block_till_done()
        owner = await hass.auth.async_create_user("Test Owner", group_ids=[GROUP_ID_ADMIN])
        refresh = await hass.auth.async_create_refresh_token(owner, CLIENT)
        return {"url": f"http://127.0.0.1:{port}", "token": hass.auth.async_create_access_token(refresh), "user": {"id": owner.id, "name": owner.name}}

    async def boot(self) -> core.HomeAssistant:
        """A core on the folder as it is, its parts set up; not started yet."""
        hass = self.hass = core.HomeAssistant(str(self.dir))
        hass.config.skip_pip = True
        loader.async_setup(hass)
        conf = await conf_util.async_hass_config_yaml(hass)
        if await bootstrap.async_from_config_dict(conf, hass) is None:
            raise RuntimeError("Home Assistant's core didn't start")
        reg = er.async_get(hass)
        for eid, e in self.entities.items():
            dom, name = eid.split(".", 1)
            reg.async_get_or_create(dom, "fbhome", name, suggested_object_id=name, original_name=e.get("name"))
            hass.states.async_set(eid, e["state"], {"friendly_name": e.get("name") or name, **(e.get("attributes") or {})})
        return hass

    async def record(self) -> None:
        await restore_state.async_get(self.hass).async_dump_states()

    async def restart(self, cut: bool = False) -> dict[str, Any]:
        await self.later(5)  # (what is written a moment after a change is written: a cut in that moment is another matter)
        record = self.dir / ".storage" / "core.restore_state"
        was = record.read_bytes() if record.exists() else None
        await self.stop(self.hass)
        if cut:
            record.write_bytes(was) if was is not None else record.unlink(missing_ok=True)
        hass = await self.boot()
        await hass.async_start()
        await hass.async_block_till_done()
        owner = next(u for u in await hass.auth.async_get_users() if u.name == "Test Owner")
        refresh = await hass.auth.async_create_refresh_token(owner, CLIENT)
        return {"token": hass.auth.async_create_access_token(refresh)}

    def going_wrong(self) -> None:
        """Home Assistant's own ways to change things, each looked at first for what a test says goes wrong there (once a
        process, before any core is made: Home Assistant's routes keep the method they were made with)."""

        async def at(point: str, go: Any, refused: Any) -> Any:
            how = self.wrong.get(point)
            if how is None or how["times"] == 0:
                return await go()
            if how["times"] is not None:
                how["times"] -= 1
            if how["how"] == "hold":  # (stopped here until the test says go: what happens in the middle of something)
                self.held += 1
                try:
                    await how["go"].wait()
                finally:
                    self.held -= 1
                return await go()
            if how["how"] == "ignore":  # (answered as done, not done)
                return refused(None)
            if how["how"] == "lose":  # (done, and no answer that says so)
                await go()
            return refused("Not now")

        call = core.ServiceRegistry.async_call

        async def async_call(services: core.ServiceRegistry, domain: str, service: str, *a: Any, **kw: Any) -> Any:
            def refused(why: str | None) -> None:
                if why:
                    raise ServiceValidationError(why)

            return await at(f"{domain}.{service}", lambda: call(services, domain, service, *a, **kw), refused)

        core.ServiceRegistry.async_call = async_call  # type: ignore[method-assign]
        for method in ("post", "delete"):
            edits = getattr(config_view, "EditConfigView", None) or config_view.BaseEditConfigView  # (one class of them all from Home Assistant 2027.1)
            real = getattr(edits, method)

            async def handle(view: Any, request: Any, config_key: str, *, _real: Any = real, _method: str = method) -> Any:
                def refused(why: str | None) -> Any:
                    return view.json_message(why, 400) if why else view.json({"result": "ok"})

                return await at(f"{'store' if _method == 'post' else 'delete'} {view.name.split(':')[2]}", lambda: _real(view, request, config_key), refused)

            setattr(edits, method, handle)
        # (these answer at once, so they can only refuse)
        for cls, method, point in ((lr.LabelRegistry, "async_create", "make label"), (lr.LabelRegistry, "async_delete", "delete label"), (er.EntityRegistry, "async_update_entity", "change entity")):

            def change(reg: Any, *a: Any, _real: Any = getattr(cls, method), _point: str = point, **kw: Any) -> Any:
                how = self.wrong.get(_point)
                if how is not None and how["times"] != 0 and (_point != "change entity" or "labels" in kw or "name" in kw):
                    if how["times"] is not None:
                        how["times"] -= 1
                    raise ValueError("Not now")
                return _real(reg, *a, **kw)

            setattr(cls, method, change)

    async def settle(self) -> bool:
        """Everything set off so far is done. True: something is held on purpose, so only the rest is."""
        for _ in range(3):
            if self.held:
                for _ in range(50):
                    await asyncio.sleep(0)
                return True
            # (a task can set off another; three quiet looks in a row is done)
            await asyncio.wait([look := asyncio.ensure_future(self.hass.async_block_till_done())], timeout=0.05)
            while not look.done():
                if self.held:
                    look.cancel()
                    return True
                await asyncio.wait([look], timeout=0.05)
            await asyncio.sleep(0)
        return False

    async def act(self, domain: str, service: str, data: dict[str, Any] | None = None, target: dict[str, Any] | None = None) -> None:
        await self.hass.services.async_call(domain, service, data or {}, blocking=True, context=core.Context(), target=target)
        await self.settle()

    async def state(self, entity_id: str, state: str, attributes: dict[str, Any] | None = None) -> None:
        old = self.hass.states.get(entity_id)
        self.hass.states.async_set(entity_id, state, {**(old.attributes if old else {}), **(attributes or {})})
        await self.settle()

    async def later(self, seconds: float) -> None:
        # the event loop's own clock moved on: whatever is due by then runs by itself, as if the time had passed
        self.gone += seconds
        await self.settle()

    async def write(self, file: str, text: str) -> None:
        (self.dir / file).write_text(text.replace("{port}", str(self.port)))

    async def fail(self, point: str, how: str, times: int | None = None) -> None:
        self.wrong[point] = {"how": how, "times": times, "go": asyncio.Event()}

    async def go(self, point: str) -> None:
        if how := self.wrong.pop(point, None):
            how["go"].set()

    async def close(self) -> None:
        hass, self.hass = self.hass, None
        for point in list(self.wrong):
            await self.go(point)
        if hass is not None:
            await self.stop(hass)
            del hass  # (held here until now)
            gc.collect()
        if self.dir is not None:
            shutil.rmtree(self.dir, ignore_errors=True)
            self.dir = None


async def main() -> None:
    # what a test asks for goes out by itself; Home Assistant's log goes to stderr, where the bridge keeps it
    out = os.fdopen(os.dup(1), "w")
    os.dup2(2, 1)
    logging.basicConfig(level=logging.WARNING, stream=sys.stderr, format="%(levelname)s %(name)s: %(message)s")
    host, loop = Host(), asyncio.get_running_loop()
    host.going_wrong()
    reader = asyncio.StreamReader(limit=2**26)
    await loop.connect_read_pipe(lambda: asyncio.StreamReaderProtocol(reader), sys.stdin)
    while line := await reader.readline():
        msg = json.loads(line)
        try:
            result = await getattr(host, msg["do"])(**msg.get("with", {}))
            answer = {"id": msg["id"], "ok": True, "result": result}
        except Exception as err:  # noqa: BLE001 - said to the test
            if not isinstance(err, HomeAssistantError):
                logging.getLogger("host").exception("%s failed", msg.get("do"))
            answer = {"id": msg["id"], "ok": False, "error": f"{type(err).__name__}: {err}"}
        out.write(json.dumps(answer) + "\n")
        out.flush()
    await host.close()


if __name__ == "__main__":
    asyncio.run(main())
