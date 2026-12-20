"""The Python write gateway (0.38.0): the one place the integration's Python changes Home Assistant.

Until 0.38.0 only the board, in a browser, changed anything (lib/writer.js), and this side kept files and raised
Repairs. The engine that makes a version active, puts a snapshot back and takes a delete back moves here, so it can
run with no browser open; every change it makes goes through this class, as every change the board makes goes
through its Writer. The rules are the Writer's:

- the mode decides what may change: `organise` (Organize only) is labels and turning automations on and off;
  `full` (Full manager) is everything else;
- nothing is written once the integration is deleted, or before Home Assistant has started;
- what was asked is kept in `log`, with how it went.

How it reaches Home Assistant. Actions and the registries are Home Assistant's own Python APIs. A config (an
automation's, a script's, a scene's) and a UI helper's settings have none: Home Assistant offers them only to its
own pages. So the gateway hands the request to the code those pages reach, inside Home Assistant, with nothing
sent over the network:

- a config goes to Home Assistant's own config view (the one behind /api/config/<domain>/config/<id>), found among
  the routes it registered. Home Assistant checks the config, takes its lock, rewrites its file and reloads that one
  item, exactly as for its editor;
- a UI helper goes to its domain's own collection (what <domain>/create, /update and /delete act on), found through
  the list command Home Assistant registered. The collection checks the settings as its form does.

Both lean on parts of Home Assistant it doesn't promise to keep. tests/backend/test_gateway.py runs each against
Home Assistant's own code on every push (and weekly against its beta), and a route that isn't found is refused
(`route_gone`): nothing is guessed, and nothing is written some other way.
"""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
import json
import time
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.components.http import KEY_AUTHENTICATED, KEY_HASS_USER
from homeassistant.core import Context, CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.json import json_bytes

from .const import HELPER_COLLECTIONS, MODE_FULL

# what has a config Home Assistant keeps in a file of its own, written through its config view
CONFIG_DOMAINS = frozenset({"automation", "script", "scene"})
# the actions Organize only allows (the Writer's ORGANISE_SVC)
ORGANISE_ACTIONS = frozenset({"automation.turn_on", "automation.turn_off"})
LOG_KEPT = 200


class Refused(HomeAssistantError):
    """A change the gateway didn't make, with why as a short code the engine and the board can act on:
    not_set_up, not_started, not_allowed, route_gone, invalid, not_found, failed."""

    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code


class _Inside(dict):
    """The request Home Assistant's own config view is handed when the gateway calls it: what the view reads of a
    request, and nothing else. It never leaves this process. The view asks for an administrator; the integration's
    own engine stands as one here, since who may ask the engine for anything was decided before it was asked."""

    class _Asker:
        is_admin = True
        id = None

    def __init__(self, hass: HomeAssistant, method: str, dom: str, key: str, body: Any) -> None:
        super().__init__()
        self.app = hass.http.app
        self.method = method
        self.path = f"/api/config/{dom}/config/{key}"
        self.remote = "functions_board"
        self.match_info = {"config_key": key}
        self._body = body
        self[KEY_HASS_USER] = self._Asker()
        self[KEY_AUTHENTICATED] = True

    async def json(self) -> Any:
        """The config, as a browser would have sent it: plain data, a copy of the caller's."""
        if self._body is None:
            raise ValueError("no body")
        return json.loads(json_bytes(self._body))


class Gateway:
    """Every change the integration's Python makes to Home Assistant."""

    def __init__(self, hass: HomeAssistant, board: Callable[[], Any]) -> None:
        """board(): what the integration holds (its mode, and whether it was deleted)."""
        self.hass = hass
        self._board = board
        self.log: deque[dict[str, Any]] = deque(maxlen=LOG_KEPT)
        self._locks: dict[str, asyncio.Lock] = {}

    # ---- what may be changed

    def can(self, level: str) -> bool:
        """Does the mode allow a change of this level?"""
        return level == "organise" or self._board().mode == MODE_FULL

    def ready(self, level: str = "full") -> None:
        """Refuse now what would be refused at the first write: a batch asks before it changes anything."""
        board = self._board()
        if board.removed:
            raise Refused("not_set_up", "Functions Board isn't set up")
        # (started, not starting: while it starts, what a change would be made on isn't all there yet)
        if self.hass.state is not CoreState.running:
            raise Refused("not_started", "Home Assistant hasn't started yet")
        if not self.can(level):
            raise Refused("not_allowed", "Full manager is needed for this")

    def lock(self, label: str) -> asyncio.Lock:
        """One piece of work at a time on a function."""
        if (lock := self._locks.get(label)) is None:
            lock = self._locks[label] = asyncio.Lock()
        return lock

    async def _do(self, kind: str, level: str, run: Callable[[], Any]) -> Any:
        """One change: allowed, made, and noted either way."""
        entry: dict[str, Any] = {"at": int(time.time() * 1000), "kind": kind, "level": level, "ok": False}
        self.log.append(entry)
        try:
            self.ready(level)
            out = await run()
        except Refused as err:
            entry["error"] = err.code
            raise
        except Exception as err:
            entry["error"] = "failed"
            raise Refused("failed", str(err)) from err
        entry["ok"] = True
        return out

    # ---- configs: an automation's, a script's, a scene's, through Home Assistant's own config view

    def _view(self, dom: str, method: str) -> Callable[[Any], Any]:
        """Home Assistant's own handler for a config of this domain, as it registered it."""
        if dom not in CONFIG_DOMAINS:
            raise Refused("invalid", f"No config to write for {dom}")
        http = getattr(self.hass, "http", None)
        app = getattr(http, "app", None)
        if app is not None:
            want = f"/api/config/{dom}/config/{{config_key}}"
            for resource in app.router.resources():
                if resource.canonical != want:
                    continue
                for route in resource:
                    if route.method == method:
                        return route.handler
        raise Refused("route_gone", f"Home Assistant's {dom} config view wasn't found")

    async def _view_call(self, dom: str, method: str, key: str, body: Any = None) -> tuple[int, Any]:
        handler = self._view(dom, method)
        try:
            resp = await handler(_Inside(self.hass, method, dom, key, body))
        except Refused:
            raise
        except HomeAssistantError as err:
            raise Refused("failed", str(err)) from err
        except Exception as err:
            # (the web framework's own refusals are exceptions with a status: not signed in, a bad request)
            status = getattr(err, "status", None)
            if isinstance(status, int):
                raise Refused("route_gone" if status in (401, 403) else "invalid", str(err)) from err
            raise
        text = getattr(resp, "text", None)
        try:
            data = json.loads(text) if text else None
        except ValueError:
            data = None
        return resp.status, data

    async def config_stored(self, dom: str, key: str) -> dict[str, Any] | None:
        """A config as Home Assistant's own file holds it, or None when it isn't there (set up in YAML by hand, or
        not at all). A read: allowed in any mode."""
        status, data = await self._view_call(dom, "GET", key)
        if status == 404:
            return None
        if status != 200 or not isinstance(data, dict):
            raise Refused("failed", f"Home Assistant answered {status} for {dom} {key}")
        return data

    async def config_save(self, dom: str, key: str, cfg: dict[str, Any]) -> None:
        """Save a config under its id, as Home Assistant's editor does: checked, written, and that item reloaded."""

        async def run() -> None:
            status, data = await self._view_call(dom, "POST", key, cfg)
            if status == 400:
                raise Refused("invalid", str((data or {}).get("message") or "Home Assistant refused the config"))
            if status != 200:
                raise Refused("failed", f"Home Assistant answered {status} for {dom} {key}")

        await self._do(f"{dom}.save", "full", run)

    async def config_delete(self, dom: str, key: str) -> None:
        """Delete a config Home Assistant's own file holds."""

        async def run() -> None:
            status, data = await self._view_call(dom, "DELETE", key)
            if status in (400, 404):
                raise Refused("not_found", str((data or {}).get("message") or "Home Assistant has no such config"))
            if status != 200:
                raise Refused("failed", f"Home Assistant answered {status} for {dom} {key}")

        await self._do(f"{dom}.delete", "full", run)

    # ---- UI helpers (number, text, dropdown, toggle, date and time, button, counter, timer, schedule)

    def _collection(self, dom: str) -> Any:
        """A helper domain's own collection, reached through the list command Home Assistant registered for it."""
        if dom not in HELPER_COLLECTIONS:
            raise Refused("invalid", f"{dom} isn't a helper made in Home Assistant's own pages")
        entry = (self.hass.data.get(websocket_api.DOMAIN) or {}).get(f"{dom}/list")
        handler = entry[0] if entry else None
        while handler is not None and not hasattr(handler, "__self__") and hasattr(handler, "__wrapped__"):
            handler = handler.__wrapped__
        col = getattr(getattr(handler, "__self__", None), "storage_collection", None)
        if col is None or not all(hasattr(col, m) for m in ("async_items", "async_create_item", "async_update_item", "async_delete_item")):
            raise Refused("route_gone", f"Home Assistant's {dom} helpers weren't found")
        return col

    def helper_list(self, dom: str) -> list[dict[str, Any]]:
        """Every helper of a domain made in Home Assistant's pages, each with its `id` and settings (a copy)."""
        return [dict(item) for item in self._collection(dom).async_items()]

    async def helper_create(self, dom: str, settings: dict[str, Any]) -> dict[str, Any]:
        """Make a helper; what Home Assistant kept, with the id it gave it."""

        async def run() -> dict[str, Any]:
            col = self._collection(dom)
            try:
                return dict(await col.async_create_item(dict(settings)))
            except Refused:
                raise
            except Exception as err:
                raise Refused("invalid", str(err)) from err

        return await self._do(f"{dom}.create", "full", run)

    async def helper_update(self, dom: str, item_id: str, settings: dict[str, Any]) -> dict[str, Any]:
        """A helper's settings, whole, as Home Assistant's own form sends them."""

        async def run() -> dict[str, Any]:
            col = self._collection(dom)
            if not any(item.get("id") == item_id for item in col.async_items()):
                raise Refused("not_found", f"No {dom} helper {item_id}")
            try:
                return dict(await col.async_update_item(item_id, {k: v for k, v in settings.items() if k != "id"}))
            except Refused:
                raise
            except Exception as err:
                raise Refused("invalid", str(err)) from err

        return await self._do(f"{dom}.update", "full", run)

    async def helper_delete(self, dom: str, item_id: str) -> None:
        """Delete a helper made in Home Assistant's pages."""

        async def run() -> None:
            col = self._collection(dom)
            if not any(item.get("id") == item_id for item in col.async_items()):
                raise Refused("not_found", f"No {dom} helper {item_id}")
            await col.async_delete_item(item_id)

        await self._do(f"{dom}.delete", "full", run)

    # ---- actions and labels: Home Assistant's own Python APIs

    async def action(self, domain: str, service: str, data: dict[str, Any] | None = None, context: Context | None = None) -> None:
        """Call an action (turning automations on or off, a helper's value) and wait for it."""
        level = "organise" if f"{domain}.{service}" in ORGANISE_ACTIONS else "full"

        async def run() -> None:
            await self.hass.services.async_call(domain, service, dict(data or {}), blocking=True, context=context)

        await self._do(f"{domain}.{service}", level, run)

    async def relabel(self, kind: str, item_id: str, add: set[str] | None = None, remove: set[str] | None = None) -> set[str]:
        """Add labels to an entity or a device and take others off, on what it has now; the labels it has after."""

        async def run() -> set[str]:
            if kind == "entity":
                reg = er.async_get(self.hass)
                if (entry := reg.async_get(item_id)) is None:
                    raise Refused("not_found", f"No entity {item_id}")
                labels = (set(entry.labels) | (add or set())) - (remove or set())
                if labels != set(entry.labels):
                    reg.async_update_entity(item_id, labels=labels)
                return labels
            if kind == "device":
                devs = dr.async_get(self.hass)
                if (dev := devs.async_get(item_id)) is None:
                    raise Refused("not_found", f"No device {item_id}")
                labels = (set(dev.labels) | (add or set())) - (remove or set())
                if labels != set(dev.labels):
                    devs.async_update_device(item_id, labels=labels)
                return labels
            raise Refused("invalid", f"No labels on a {kind}")

        return await self._do(f"{kind}.labels", "organise", run)
