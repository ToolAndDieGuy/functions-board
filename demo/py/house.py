"""The demo's Home Assistant: its real core, with the recorder and this repository's integration, in one thread and on no network.

Used twice. In the visitor's page (page.py), where there are no threads; and by past.py as the demo is built, on a clock that runs ahead, to live
the two weeks before the visit. Home Assistant's files are as published: what a home has that a page hasn't (a thread for the recorder, a web server
that listens) is stood in for here, from outside."""

from __future__ import annotations

import asyncio
from collections import deque
import concurrent.futures
import json
import logging
import mimetypes
from pathlib import Path
import threading
from types import SimpleNamespace
from typing import Any
from unittest import mock

from homeassistant.util import async_ as ha_async


def _now(loop: Any, call: Any, *args: Any) -> concurrent.futures.Future[Any]:
    """Asked of the loop by another thread, in a home. Here whoever asks is on it."""
    done: concurrent.futures.Future[Any] = concurrent.futures.Future()
    try:
        done.set_result(call(*args))
    except Exception as err:  # noqa: BLE001 - whoever asked is told
        done.set_exception(err)
    return done


ha_async.run_callback_threadsafe = _now  # type: ignore[assignment]  # (before whatever takes it by name)

# ruff: noqa: E402
from aiohttp import web
from aiohttp.http import HttpVersion11, RawRequestMessage
from aiohttp.streams import StreamReader
from multidict import CIMultiDict, CIMultiDictProxy
from yarl import URL

from homeassistant import bootstrap, config as conf_util, core, loader
from homeassistant.auth.const import GROUP_ID_ADMIN
from homeassistant.components import homeassistant as ha_component, http
from homeassistant.components.recorder import core as recorder_core
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.http import WebSocketAdapter
from homeassistant.helpers import system_info
from homeassistant.helpers.json import json_bytes

DOMAIN = "functions_board"
# set up in every home by itself, and of no use in this one: media, speech and pictures, and what looks after a machine or an account
LEFT_OUT = frozenset(
    """ai_task analytics application_credentials assist_satellite backup camera conversation geo_location hardware image image_processing infrared
    lawn_mower marketplace media_player network notify radio_frequency remote siren stt system_health timer_list tts update vacuum wake_word water_heater
    weather""".split()
)
_LOGGER = logging.getLogger("demo")


class _Here(deque[Any]):
    """The recorder's queue, emptied on the loop as soon as there is room, where a home has a thread for it."""

    def __init__(self) -> None:
        super().__init__()
        self.to: Any = None
        self.asked = False

    def put(self, task: Any) -> None:
        self.append(task)
        if self.to is not None and not self.asked:
            self.asked = True
            self.to.hass.loop.call_soon(self._empty)

    put_nowait = put

    def get_nowait(self) -> Any:
        return self.popleft()

    def empty(self) -> bool:
        return not self

    def qsize(self) -> int:
        return len(self)

    def _empty(self) -> None:
        self.asked = False
        while self:
            self.to._guarded_process_one_task_or_event_or_recover(self.popleft())  # noqa: SLF001
            if self.to.stop_requested:
                self.to._shutdown()  # noqa: SLF001
                self.clear()


def one_thread() -> None:
    """Once, before a home is made."""
    bootstrap.DEFAULT_INTEGRATIONS = {*bootstrap.DEFAULT_INTEGRATIONS} - LEFT_OUT  # type: ignore[misc]
    recorder = recorder_core.Recorder
    recorder_core.queue = SimpleNamespace(SimpleQueue=_Here, Empty=IndexError)  # type: ignore[assignment]

    def start(self: Any) -> None:
        self.is_running = True
        self._run()

    def first(self: Any) -> None:
        self.stop_requested = False
        q = self._queue
        tasks = [q.popleft() for _ in range(len(q))]
        self._pre_process_startup_events(tasks)
        for t in tasks:
            self._guarded_process_one_task_or_event_or_recover(t)
        self._processed_startup_batch = True
        q.to = self

    recorder.start = start  # type: ignore[method-assign]
    recorder._run_event_loop = first  # type: ignore[method-assign]  # noqa: SLF001
    recorder._wait_startup_or_shutdown = lambda _: None  # type: ignore[method-assign,assignment]  # noqa: SLF001
    recorder.join = lambda *_: None  # type: ignore[method-assign,assignment]

    # (long-term statistics are for the energy dashboard, and nothing here reads them)
    recorder.async_periodic_statistics = lambda _: None  # type: ignore[method-assign,assignment]
    recorder._schedule_compile_missing_statistics = lambda _: None  # type: ignore[method-assign,assignment]  # noqa: SLF001

    async def nothing(*_: Any, **__: Any) -> None:
        return None

    # (it would say in Repairs that this way to install Home Assistant, on 32 bits too, is no longer supported)
    async def about(hass: core.HomeAssistant) -> dict[str, Any]:
        return {**await system_info.async_get_system_info(hass), "installation_type": "Home Assistant in a web page"}

    ha_component.async_get_system_info = about  # type: ignore[attr-defined]
    ha_component._is_32_bit = lambda: False  # type: ignore[attr-defined]  # noqa: SLF001
    http.HomeAssistantHTTP.async_bind = nothing  # type: ignore[method-assign,assignment]
    http.HomeAssistantHTTP.start = nothing  # type: ignore[method-assign,assignment]


# Material Design Icons' puzzle (Apache License 2.0), which Home Assistant has for an integration too
PIECE = b'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#7a8a94" d="M20.5,11H19V7C19,5.89 18.1,5 17,5H13V3.5A2.5,2.5 0 0,0 10.5,1A2.5,2.5 0 0,0 8,3.5V5H4A2,2 0 0,0 2,7V10.8H3.5C5,10.8 6.2,12 6.2,13.5C6.2,15 5,16.2 3.5,16.2H2V20A2,2 0 0,0 4,22H7.8V20.5C7.8,19 9,17.8 10.5,17.8C12,17.8 13.2,19 13.2,20.5V22H17A2,2 0 0,0 19,20V16H20.5A2.5,2.5 0 0,0 23,13.5A2.5,2.5 0 0,0 20.5,11Z"/></svg>'''


class House:
    """The home, and the ways into it: a page's connection (connect) and its requests (fetch)."""

    def __init__(self, folder: str) -> None:
        self.dir = Path(folder)
        self.hass: core.HomeAssistant = None  # type: ignore[assignment]

    async def start(self) -> None:
        loop = asyncio.get_running_loop()
        loop.__dict__["_thread_id"] = threading.get_ident()
        hass = self.hass = core.HomeAssistant(str(self.dir))
        hass.config.skip_pip = True
        hass.config.safe_mode = False
        loader.async_setup(hass)
        conf = await conf_util.async_hass_config_yaml(hass)
        if await bootstrap.async_from_config_dict(conf, hass) is None:
            raise RuntimeError("Home Assistant's core didn't start")
        if not hass.config_entries.async_entries(DOMAIN):
            flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"}, data={})
            if flow["type"].value == "form":
                await hass.config_entries.flow.async_configure(flow["flow_id"], {})
        await hass.async_start()
        owner = next((u for u in await hass.auth.async_get_users() if u.name == "Visitor"), None) or await hass.auth.async_create_user("Visitor", group_ids=[GROUP_ID_ADMIN])
        self.owner = owner
        self.refresh = await hass.auth.async_create_refresh_token(owner, "http://demo/")

    def connect(self, send: Any) -> Any:
        """A page's websocket, from where it has signed in on: what it says goes to the answer's take(), what it is told comes to send(text)."""
        adapter = WebSocketAdapter(_LOGGER, {"connid": "demo"})

        def out(message: Any) -> None:
            send(message.decode() if isinstance(message, bytes) else message if isinstance(message, str) else json_bytes(message).decode())

        conn = ActiveConnection(adapter, self.hass, out, self.owner, self.refresh, "127.0.0.1")

        def take(text: str) -> None:
            said = json.loads(text)
            for m in said if isinstance(said, list) else [said]:
                conn.async_handle(m)

        return take, conn.async_handle_close

    async def fetch(self, method: str, path: str, body: bytes | None = None, headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], bytes]:
        """A request, answered by Home Assistant's own web application."""
        if path.startswith("/api/brands/") and "/functions_board/" not in path:
            return 200, {"Content-Type": "image/svg+xml"}, PIECE  # (the makers' pictures are on a server of their own)
        app = self.hass.http.app
        app.freeze()
        given = CIMultiDict({"Host": "demo", "Content-Type": "application/json", **(headers or {}), "Authorization": f"Bearer {self.hass.auth.async_create_access_token(self.refresh)}"})
        payload = StreamReader(mock.Mock(_reading_paused=False), limit=2**24, loop=self.hass.loop)
        payload.feed_data(body or b"")
        payload.feed_eof()
        raw = tuple((k.encode(), v.encode()) for k, v in given.items())
        message = RawRequestMessage(method.upper(), path, HttpVersion11, CIMultiDictProxy(given), raw, False, None, False, False, URL(path))
        protocol = mock.Mock(max_field_size=8190, max_line_length=8190, max_headers=128, peername=("127.0.0.1", 1), ssl_context=None)
        protocol.transport.get_extra_info = lambda key, default=None: ("127.0.0.1", 1) if key == "peername" else default
        request = web.Request(message, payload, protocol, mock.Mock(), mock.Mock(), self.hass.loop, client_max_size=2**24)
        try:
            answer = await app._handle(request)  # noqa: SLF001
        except web.HTTPException as err:
            answer = err
        except ConnectionResetError:
            return 500, {}, b""
        kept = {k: v for k, v in answer.headers.items() if k.lower() in ("content-type", "location", "cache-control")}
        if isinstance(answer, web.FileResponse):
            at = Path(answer._path)  # noqa: SLF001
            kept.setdefault("Content-Type", mimetypes.guess_type(at.name)[0] or "application/octet-stream")
            return answer.status, kept, at.read_bytes()
        out = answer.body if isinstance(answer, web.Response) else b""
        if out is not None and not isinstance(out, bytes):
            out = bytes(getattr(out, "_value", b""))
        return answer.status, kept, out or b""

    async def ask(self, type_: str, **more: Any) -> Any:
        """One command, as a page asks it."""
        done = asyncio.get_running_loop().create_future()
        take, close = self.connect(lambda text: done.done() or done.set_result(json.loads(text)))
        take(json.dumps({"id": 1, "type": type_, **more}))
        got = await done
        close()
        if not got["success"]:
            raise RuntimeError(f"{type_}: {got['error']}")
        return got["result"]


