"""The Python write gateway (0.38.0): the one place the integration's Python changes Home Assistant.

Until 0.38.0 only the board, in a browser, changed anything (lib/writer.js), and this side kept files and raised
Repairs. The engine that makes a version active, puts a snapshot back and takes a delete back moves here, so it can
run with no browser open; every change it makes goes through this class, as every change the board makes goes
through its Writer. The rules are the Writer's:

- nothing is written once the integration is deleted, or before Home Assistant has started;
- what was asked is kept in `log`, with how it went;
- `before` runs before a change (the snapshot of the whole home, 0.38.0 step 2): once for a batch, else for each.
  Not before an action alone (an automation turned on or off, a helper's value set): a snapshot holds nothing an
  action changes, so one taken for it could put nothing back;
- **what it deletes, it keeps**: a delete is handed what is being deleted, whole (kept.py), and writes that down
  first. With no copy, or no room for one, nothing is deleted.

How it reaches Home Assistant. Actions and the registries are Home Assistant's own Python APIs. A config (an
automation's, a script's, a scene's) and a UI helper's settings have none: Home Assistant offers them only to its
own pages. A helper set up through a form (a template, a group, a threshold) is changed through that form, which
Home Assistant runs in this process (its options flow). So the gateway hands the request to the code those pages reach, inside Home Assistant, with nothing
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
from collections.abc import AsyncIterator, Callable, Iterable
import contextlib
import contextvars
import functools
import json
import time
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.components.http import KEY_AUTHENTICATED, KEY_HASS_USER
from homeassistant.core import Context, CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import (
    area_registry as ar,
    category_registry as cr,
    config_validation as cv,
    device_registry as dr,
    entity_registry as er,
    label_registry as lr,
)
from homeassistant.helpers.json import json_bytes
from homeassistant.util import slugify

from . import unfinished
from .const import DOMAIN, HELPER_COLLECTIONS
from .devices import entries_of
from .prints import same

# what has a config Home Assistant keeps in a file of its own, written through its config view
CONFIG_DOMAINS = frozenset({"automation", "script", "scene"})
LOG_KEPT = 200
# an entity's settings a person gives it, which the gateway writes
ENTITY_FIELDS = frozenset({"name", "icon", "area_id", "labels", "categories", "hidden_by", "disabled_by", "aliases", "new_entity_id"})
# the helpers whose value is a setting a person gives them, and the action that sets it
VALUE_ACTIONS = {
    "input_number": ("set_value", "value"),
    "input_text": ("set_value", "value"),
    "input_select": ("select_option", "option"),
    "input_datetime": ("set_datetime", None),
    "input_boolean": (None, None),
}


class Refused(HomeAssistantError):
    """A change the gateway didn't make, with why as a short code the engine and the board can act on:
    not_set_up, not_started, route_gone, invalid, not_found, failed, no_snapshot (the `before` hook
    couldn't cover the change), not_kept and kept_full (a delete with no copy kept, or no room for one), pages (a
    form with more than one page)."""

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
        """board(): what the integration holds (whether it is set up)."""
        self.hass = hass
        self._board = board
        self.log: deque[dict[str, Any]] = deque(maxlen=LOG_KEPT)
        # (rc4) one piece of the engine's work at a time, whichever function it is for: an automation can ask for a
        # switch while a person puts a snapshot back, and two functions can share a piece
        self._work = asyncio.Lock()
        # before(cause): run before a change is made (the snapshot); what it raises refuses the change
        self.before: Callable[[str], Any] | None = None
        # (rc14) who says whether Home Assistant may load an automation (pause.py: may_load, born, may_enable): asked
        # here, for every config saved and every automation enabled, so nothing new that writes one can forget to
        self.loads: Any = None
        # what keeps what a delete removes (kept.py): add(record) → its id, drop(id)
        self.keeper: Any = None
        # (rc2, R07) how deep in a batch the work asking is: per task (a context variable), so two operations at once
        # are each covered, and only a batch's own nested work shares its snapshot
        # (rc2, R07; rc3, C06) how deep in batches the task asking is: kept with the task that opened them, since a
        # task started inside a batch carries the batch's context with it but is a piece of work of its own
        self._depth: contextvars.ContextVar[tuple[Any, int]] = contextvars.ContextVar(f"functions_board_batch_{id(self)}", default=(None, 0))

    # ---- what may be changed

    def ready(self) -> None:
        """Refuse now what would be refused at the first write: a batch asks before it changes anything."""
        board = self._board()
        if why := board.closed:
            raise Refused("not_set_up", why)
        # (started, not starting: while it starts, what a change would be made on isn't all there yet)
        if self.hass.state is not CoreState.running:
            raise Refused("not_started", "Home Assistant hasn't started yet")

    def lock(self, label: str | None = None) -> asyncio.Lock:
        """One piece of the engine's work at a time (rc4: in the whole home, not only on one function): a switch, a
        snapshot put back, a kept copy made again, a delete, Pause and Resume."""
        return self._work

    async def whole(self, work: Any, name: str) -> Any:
        """(rc4, F3) A piece of work carried out as a task of its own, and waited for: whoever asked being cancelled
        (an automation in mode restart triggered again, a script stopped) doesn't stop it half way. Only Home
        Assistant stopping does."""
        task = self.hass.async_create_task(work, f"functions_board {name}")
        # (nobody left to hear how it ended when whoever asked was stopped: looked at, so Python doesn't log it as lost)
        task.add_done_callback(lambda t: t.cancelled() or t.exception())
        return await asyncio.shield(task)

    def meant(self, entity_id: str, who: tuple[Any, Any] | None) -> None:
        """(rc4) Is what has this entity id who the change is meant for? `who`: its platform and unique id, as they
        were read when the change was decided (None: it has no identity to go by, and only its entity id says).
        Looked at with nothing awaited before the change itself: another thing given the entity id meanwhile, or
        nothing there, refuses it (`moved`)."""
        if who is None:
            return
        entry = er.async_get(self.hass).async_get(entity_id)
        platform, uid = who
        if entry is None or (platform is not None and entry.platform != platform) or str(entry.unique_id) != str(uid):
            raise Refused("moved", f"{entity_id} isn't what it was when this was decided (another thing has that entity id now, or nothing does), so nothing was done to it")

    async def _do(self, kind: str, run: Callable[[], Any], *, cover: bool = True) -> Any:
        """One change: allowed, covered (unless it is one a snapshot holds nothing of), made, and noted either way."""
        entry: dict[str, Any] = {"at": int(time.time() * 1000), "kind": kind, "ok": False}
        self.log.append(entry)
        try:
            self.ready()
            if cover and self._depth_now() == 0 and self.before is not None:
                await self._cover(kind)
                # (again: the hook took a moment, as the Writer's does)
                self.ready()
            out = await run()
        except Refused as err:
            entry["error"] = err.code
            raise
        except Exception as err:
            entry["error"] = "failed"
            raise Refused("failed", str(err)) from err
        entry["ok"] = True
        return out

    async def _cover(self, cause: str) -> None:
        if self.before is None:
            return
        try:
            await self.before(cause)
        except Refused:
            raise
        except Exception as err:
            raise Refused("no_snapshot", str(err) or "No snapshot could be taken first") from err

    def _depth_now(self) -> int:
        """How deep in batches this task is: only the task that opened a batch is inside it."""
        owner, depth = self._depth.get()
        return depth if owner is not None and owner is asyncio.current_task() else 0

    @contextlib.asynccontextmanager
    async def batch(self, cause: str) -> AsyncIterator[None]:
        """Several changes as one piece of work: allowed, and covered by `before` once, before the first is made."""
        self.ready()
        depth = self._depth_now()
        if depth == 0:
            await self._cover(cause)
            self.ready()
        token = self._depth.set((asyncio.current_task(), depth + 1))
        try:
            yield
        finally:
            self._depth.reset(token)

    async def _keep(self, record: dict[str, Any] | None) -> str:
        """What is about to be deleted, written down first; its id in what is kept."""
        if self.keeper is None or not isinstance(record, dict):
            raise Refused("not_kept", "Nothing is deleted without a copy of it kept")
        return await self.keeper.add(record)

    async def _delete(self, kind: str, record: dict[str, Any] | None, run: Callable[[], Any], there: Callable[[], Any] | None = None) -> str:
        """A delete: its copy kept first, and let go again if the delete then isn't made. The copy's id.
        there(): is the thing still there? (rc4, F8) A delete that raised may have gone through all the same (its
        answer lost, the task asking cancelled after the write): the copy is let go only when the thing is seen to
        be there still. Gone, or not known: the copy stays."""

        async def kept_then_deleted() -> str:
            kid = await self._keep(record)
            try:
                await run()
            except asyncio.CancelledError:
                raise  # (not known, and nothing more can be asked now: the copy stays)
            except Exception as err:
                if isinstance(err, Refused) and err.code != "failed":
                    # (refused outright: there was nothing to delete, or it wasn't allowed)
                    await self.keeper.drop(kid)
                    raise
                still = None
                if there is not None:
                    try:
                        got = there()
                        still = bool(await got if hasattr(got, "__await__") else got)
                    except Exception:  # noqa: BLE001 - not known
                        still = None
                if still or (still is None and there is None):
                    await self.keeper.drop(kid)
                raise
            return kid

        return await self._do(kind, kept_then_deleted)

    async def find(self, test: Callable[[er.RegistryEntry], bool], seconds: float = 6.0) -> er.RegistryEntry | None:
        """The registry entry a change made, once Home Assistant has it (None after `seconds`)."""
        reg = er.async_get(self.hass)
        waited = 0.0
        while True:
            for entry in reg.entities.values():
                if test(entry):
                    return entry
            if waited >= seconds:
                return None
            await asyncio.sleep(0.05)
            waited += 0.05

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

    def _view_behind(self, dom: str) -> tuple[asyncio.Lock, Any, Any] | None:
        """What Home Assistant reads and writes its file of these with, from behind its own handler (it holds the view, and the view's own method): the lock it
        does so under, what reads the whole file and what finds one in it. Up to 2026.12 that is the view, from 2027.1 the config editor it is given. None when
        neither has the parts a whole read needs."""
        for cell in getattr(self._view(dom, "GET"), "__closure__", None) or ():
            try:
                held = cell.cell_contents
            except ValueError:
                continue
            view = getattr(held, "__self__", held)
            editor = getattr(view, "editor", None)
            for lock, read, find in ((getattr(view, "mutation_lock", None), getattr(view, "read_config", None), getattr(view, "_get_value", None)), (getattr(editor, "_lock", None), getattr(editor, "_async_read", None), getattr(editor, "_get_value", None))):
                if isinstance(lock, asyncio.Lock) and callable(read) and callable(find):
                    return (lock, read, find) if editor is not None else (lock, functools.partial(read, self.hass), functools.partial(find, self.hass))
        return None

    async def config_stored_many(self, dom: str, keys: list[str]) -> dict[str, dict[str, Any] | None]:
        """Many configs of one domain as Home Assistant's own file holds them (None: not there), from one read of the
        file. Home Assistant's view reads its whole file for every config asked of it, so a snapshot of a home with
        a thousand automations read the file a thousand times; here the view reads it once, under its own lock, and
        finds each as it would. Where the view hasn't these parts any more, each is asked for the usual way."""
        view = self._view_behind(dom)
        if view is None:
            return {k: await self.config_stored(dom, k) for k in keys}
        try:
            lock, read, find = view
            async with lock:
                current = await read()
                found = {k: find(current, k) for k in keys}
            out: dict[str, dict[str, Any] | None] = {}
            for k, v in found.items():
                # (as the view answers: what it would send, read back)
                out[k] = None if v is None else json.loads(json_bytes(v))
                if out[k] is not None and not isinstance(out[k], dict):
                    raise Refused("failed", f"Home Assistant's file holds no config for {dom} {k}")
        except Refused:
            raise
        except (HomeAssistantError, TypeError, ValueError, AttributeError) as err:
            raise Refused("failed", f"The {dom} configs couldn't be read: {err}") from err
        return out

    async def config_save(self, dom: str, key: str, cfg: dict[str, Any], *, joins: Iterable[str] | None = None, off: bool = False, of: str | None = None) -> dict[str, Any] | None:
        """Save a config under its id, as Home Assistant's editor does: checked, written, and that item reloaded.
        joins (rc14): the labels an automation saved with it is about to be given (None: nothing is said of them); off:
        it is to be off; of (rc16): the kept copy it is made from. One a pause holds is never loaded turned on: refused
        where its config says to come on, and one made anew is made off first, with a note that it isn't finished
        (unfinished.py). → (rc18) how one made off is kept now: once it has its labels, `config_finish` is given that,
        and gives it this config. None: it has this config."""
        if dom != "automation" or self.loads is None:
            await self._config_save(dom, key, cfg)
            return None
        self.ready()
        how = await self.loads.may_load(key, cfg, joins, off, of)
        if unfinished.read(cfg) is not None:
            how = "as it is"  # (what it is made from wasn't finished itself: it says so, and is off)
        elif unfinished.read(there := await self.config_stored(dom, key)) is not None:
            return there  # (made off before, and still not finished: as it is till it is)
        self.loads.begun(key)
        if how != "off":
            await self._config_save(dom, key, cfg)
            return None
        first = {**unfinished.marked(cfg, of, joins or ()), "id": str(key)}
        try:
            await self._config_save(dom, key, first)
        except Refused:
            if not same(await self.config_stored(dom, key), first):
                raise
            # (written all the same, though it answered no)
        return first

    async def config_finish(self, dom: str, key: str, cfg: dict[str, Any], first: dict[str, Any], *, joins: Iterable[str] | None = None, off: bool = False) -> None:
        """(rc18) The last step of making one that was made off: its own config, over the one that says it isn't
        finished. Home Assistant keeps it off, as it was. first: how config_save left it; edited since, with that note
        still there or not, the edit stays (rc19). joins None: nothing gave it labels, so it must have those it was made
        for already."""
        if joins is None and (names := self.loads.lacks(key, (unfinished.read(first) or {}).get("needs", []))):
            raise Refused("unfinished", f"It stays off: it is made for {' and '.join(names)}, and doesn't have {'that label' if len(names) == 1 else 'those labels'} yet. Put its settings back too, or turn it on yourself")
        try:
            await self.loads.born(key)
        except Refused as err:
            raise Refused(err.code, f"It was made, turned off, and stays off until it is finished: its own config isn't saved yet. {err}") from err
        # (looked at last, after every wait: what Home Assistant's own editor saved meanwhile isn't written over)
        if not same(await self.config_stored(dom, key), first):
            raise Refused("changed", "It was edited while it was being made again, so that edit was left as it is, and it is off")
        try:
            try:
                await self._config_save(dom, key, cfg)
            except Refused:
                if not same(await self.config_stored(dom, key), {**cfg, "id": str(key)}):
                    raise
        except Refused as err:
            raise Refused(err.code, f"It was made, turned off, and stays off until it is finished: its own config isn't saved yet. {err}") from err
        await self.loads.landed(key)
        self.loads.finished(key, off)

    async def _config_save(self, dom: str, key: str, cfg: dict[str, Any]) -> None:
        async def run() -> None:
            status, data = await self._view_call(dom, "POST", key, cfg)
            if status == 400:
                raise Refused("invalid", str((data or {}).get("message") or "Home Assistant refused the config"))
            if status != 200:
                raise Refused("failed", f"Home Assistant answered {status} for {dom} {key}")

        await self._do(f"{dom}.save", run)

    async def config_delete(self, dom: str, key: str, record: dict[str, Any] | None) -> str:
        """Delete a config Home Assistant's own file holds, `record` (what it is, whole) kept first; the copy's id."""

        async def run() -> None:
            status, data = await self._view_call(dom, "DELETE", key)
            if status in (400, 404):
                raise Refused("not_found", str((data or {}).get("message") or "Home Assistant has no such config"))
            if status != 200:
                raise Refused("failed", f"Home Assistant answered {status} for {dom} {key}")

        async def there() -> bool:
            return (await self.config_stored(dom, key)) is not None

        return await self._delete(f"{dom}.delete", record, run, there)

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

        return await self._do(f"{dom}.create", run)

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

        return await self._do(f"{dom}.update", run)

    async def helper_delete(self, dom: str, item_id: str, record: dict[str, Any] | None) -> str:
        """Delete a helper made in Home Assistant's pages, `record` kept first; the copy's id."""

        async def run() -> None:
            col = self._collection(dom)
            if not any(item.get("id") == item_id for item in col.async_items()):
                raise Refused("not_found", f"No {dom} helper {item_id}")
            await col.async_delete_item(item_id)

        return await self._delete(f"{dom}.delete", record, run, lambda: any(item.get("id") == item_id for item in self._collection(dom).async_items()))

    # ---- helpers set up through a form (a template, a group, a threshold, a utility meter …): their own form

    @staticmethod
    def _fields(schema: Any) -> list[dict[str, Any]]:
        """A form's fields as Home Assistant's own pages are sent them."""
        if schema is None:
            return []
        try:
            import probatio  # noqa: PLC0415 - Home Assistant's own, from 2026.12

            out = probatio.to_field_list(schema, custom_serializer=cv.custom_serializer)
        except ImportError:
            import voluptuous_serialize  # noqa: PLC0415 - Home Assistant's own, before 2026.12

            out = voluptuous_serialize.convert(schema, custom_serializer=cv.custom_serializer)
        return out if isinstance(out, list) else []

    async def entry_form(self, entry_id: str) -> list[dict[str, Any]]:
        """The fields of a form helper's settings form (opened, read and given up; nothing changed)."""
        flows = self.hass.config_entries.options
        if self.hass.config_entries.async_get_entry(entry_id) is None:
            raise Refused("not_found", f"No helper {entry_id}")
        try:
            result = await flows.async_init(entry_id, context={})
        except Exception as err:
            raise Refused("failed", str(err)) from err
        try:
            if result.get("type") is not FlowResultType.FORM:
                raise Refused("pages", "Its settings form has more than one page")
            return self._fields(result.get("data_schema"))
        finally:
            with contextlib.suppress(Exception):
                flows.async_abort(result["flow_id"])

    async def entry_options(self, entry_id: str, answers: Callable[[list[dict[str, Any]]], dict[str, Any]]) -> None:
        """A form helper's settings, saved through its own form: `answers(fields)` gives what to fill in."""

        async def run() -> None:
            flows = self.hass.config_entries.options
            if self.hass.config_entries.async_get_entry(entry_id) is None:
                raise Refused("not_found", f"No helper {entry_id}")
            result = await flows.async_init(entry_id, context={})
            done = False
            try:
                if result.get("type") is not FlowResultType.FORM:
                    raise Refused("pages", "Its settings form has more than one page")
                try:
                    result = await flows.async_configure(result["flow_id"], answers(self._fields(result.get("data_schema"))))
                except Refused:
                    raise
                except Exception as err:
                    raise Refused("invalid", str(err)) from err
                if result.get("type") is not FlowResultType.CREATE_ENTRY:
                    why = result.get("errors") or result.get("reason") or "the form asked for more"
                    raise Refused("invalid", f"Home Assistant didn't take the settings: {why}")
                done = True
            finally:
                if not done:
                    with contextlib.suppress(Exception):
                        flows.async_abort(result["flow_id"])

        await self._do("entry.options", run)

    async def entry_delete(self, entry_id: str, record: dict[str, Any] | None) -> str:
        """Delete a helper set up through a form, `record` kept first; the copy's id."""

        async def run() -> None:
            if self.hass.config_entries.async_get_entry(entry_id) is None:
                raise Refused("not_found", f"No helper {entry_id}")
            await self.hass.config_entries.async_remove(entry_id)

        return await self._delete("entry.delete", record, run, lambda: self.hass.config_entries.async_get_entry(entry_id) is not None)

    # ---- actions and labels: Home Assistant's own Python APIs

    async def action(self, domain: str, service: str, data: dict[str, Any] | None = None, context: Context | None = None, *, who: dict[str, tuple[Any, Any] | None] | None = None) -> None:
        """Call an action (turning automations on or off, a helper's value) and wait for it.
        who (rc4): {entity id: (platform, unique id)} for each entity it is for, checked just before the call
        (`meant`); an entity id with None has no identity to go by."""

        async def run() -> None:
            ids = (data or {}).get("entity_id")
            for eid in [ids] if isinstance(ids, str) else list(ids or ()):
                if who is not None and eid in who:
                    self.meant(eid, who[eid])
            await self.hass.services.async_call(domain, service, dict(data or {}), blocking=True, context=context)

        # (not covered alone: which automations are on, and a helper's value, are in no snapshot)
        await self._do(f"{domain}.{service}", run, cover=False)

    def _labels_there(self, new: Any, old: Any = ()) -> None:
        """(rc24, found by the weekly run on the oldest Home Assistant supported) A label newly given is one Home
        Assistant has. From 2026.12 its registries refuse one it doesn't have; before that they took any text, so a
        label deleted a moment ago went back on as an id that names nothing. Refused here the way they refuse it."""
        labels = lr.async_get(self.hass)
        gone = sorted(x for x in set(new or ()) - set(old or ()) if labels.async_get_label(x) is None)
        if gone:
            raise ValueError(f"No label {', '.join(gone)}")

    async def relabel(self, kind: str, item_id: str, add: set[str] | None = None, remove: set[str] | None = None, *, who: tuple[Any, Any] | None = None) -> set[str]:
        """Add labels to an entity or a device and take others off, on what it has now; the labels it has after.
        who (rc4): an entity's platform and unique id, checked just before (`meant`)."""

        async def run() -> set[str]:
            if kind == "entity":
                self.meant(item_id, who)
                reg = er.async_get(self.hass)
                if (entry := reg.async_get(item_id)) is None:
                    raise Refused("not_found", f"No entity {item_id}")
                labels = (set(entry.labels) | (add or set())) - (remove or set())
                self._labels_there(labels, entry.labels)
                if labels != set(entry.labels):
                    reg.async_update_entity(item_id, labels=labels)
                return labels
            if kind == "device":
                devs = dr.async_get(self.hass)
                if (dev := devs.async_get(item_id)) is None:
                    raise Refused("not_found", f"No device {item_id}")
                labels = (set(dev.labels) | (add or set())) - (remove or set())
                self._labels_there(labels, dev.labels)
                if labels != set(dev.labels):
                    devs.async_update_device(item_id, labels=labels)
                return labels
            raise Refused("invalid", f"No labels on a {kind}")

        return await self._do(f"{kind}.labels", run)

    # ---- the registries: an entity's settings, labels and categories themselves

    async def entity_update(self, entity_id: str, fields: dict[str, Any], *, who: tuple[Any, Any] | None = None) -> str:
        """An entity's own settings (ENTITY_FIELDS), each as given; the entity id it has after.
        who (rc4): its platform and unique id, checked just before (`meant`)."""
        bad = set(fields) - ENTITY_FIELDS
        if bad:
            raise Refused("invalid", f"Not an entity setting: {', '.join(sorted(bad))}")

        async def run() -> str:
            self.meant(entity_id, who)
            reg = er.async_get(self.hass)
            if (entry := reg.async_get(entity_id)) is None:
                raise Refused("not_found", f"No entity {entity_id}")
            if self.loads is not None and "disabled_by" in fields and not fields["disabled_by"]:
                self.loads.may_enable(entry)
            kw: dict[str, Any] = {}
            for name, value in fields.items():
                if name == "labels":
                    kw[name] = set(value or ())
                    self._labels_there(kw[name], entry.labels)
                elif name == "categories":
                    # (as Home Assistant's own command: a scope named with None is taken off, the others stay)
                    cats = dict(entry.categories)
                    for scope, cid in (value or {}).items():
                        if cid is None:
                            cats.pop(scope, None)
                        else:
                            cats[scope] = cid
                    kw[name] = cats
                elif name == "hidden_by":
                    kw[name] = er.RegistryEntryHider(value) if value else None
                elif name == "disabled_by":
                    kw[name] = er.RegistryEntryDisabler(value) if value else None
                elif name == "aliases":
                    # (the name Home Assistant works out itself, where the entity keeps it among them, stays)
                    kw[name] = [a for a in entry.aliases if not isinstance(a, str)] + [str(a) for a in (value or ()) if a]
                else:
                    kw[name] = value
            try:
                return reg.async_update_entity(entity_id, **kw).entity_id
            except Exception as err:
                raise Refused("invalid", str(err)) from err

        return await self._do("entity.update", run)

    async def registry_labels(self, kind: str, item_id: str, labels: set[str]) -> None:
        """A device's or an area's labels, as given."""

        async def run() -> None:
            try:
                if kind == "device":
                    dev = dr.async_get(self.hass).async_get(item_id)
                    self._labels_there(labels, dev.labels if dev else ())
                    dr.async_get(self.hass).async_update_device(item_id, labels=set(labels))
                elif kind == "area":
                    area = ar.async_get(self.hass).async_get_area(item_id)
                    self._labels_there(labels, area.labels if area else ())
                    ar.async_get(self.hass).async_update(item_id, labels=set(labels))
                else:
                    raise Refused("invalid", f"No labels on a {kind}")
            except Refused:
                raise
            except Exception as err:
                raise Refused("not_found" if isinstance(err, KeyError) else "invalid", str(err)) from err

        await self._do(f"{kind}.labels", run)

    async def label_create(self, fields: dict[str, Any], as_id: str | None = None) -> str:
        """A label made; its id.

        as_id (0.39.0b9): the id it had, for one made again. Home Assistant makes a label's id from the name it is made with,
        so one renamed since it was first made came back under another id, and what the board keeps by it (its versions) stayed
        behind: it is made under its id, and named at once. Where that id can't be had, it gets one from its name."""

        async def run() -> str:
            reg = lr.async_get(self.hass)
            name = str(fields.get("name") or "")
            first = as_id if as_id and slugify(as_id) == as_id != slugify(name) and reg.async_get_label(as_id) is None and reg.async_get_label_by_name(as_id) is None and reg.async_get_label_by_name(name) is None else None
            try:
                made = reg.async_create(first or name, icon=fields.get("icon"), color=fields.get("color"), description=fields.get("description")).label_id
                if first:
                    reg.async_update(made, name=name)
                return made
            except Exception as err:
                raise Refused("invalid", str(err)) from err

        return await self._do("label.create", run)

    async def label_update(self, label_id: str, fields: dict[str, Any]) -> None:
        """A label's name, icon, color and description."""

        async def run() -> None:
            reg = lr.async_get(self.hass)
            if reg.async_get_label(label_id) is None:
                raise Refused("not_found", f"No label {label_id}")
            try:
                reg.async_update(label_id, **{k: fields.get(k) for k in ("name", "icon", "color", "description") if k in fields})
            except Exception as err:
                raise Refused("invalid", str(err)) from err

        await self._do("label.update", run)

    async def label_delete(self, label_id: str, record: dict[str, Any] | None) -> str:
        """A label deleted (Home Assistant takes it off whatever has it), `record` kept first; the copy's id."""

        async def run() -> None:
            reg = lr.async_get(self.hass)
            if reg.async_get_label(label_id) is None:
                raise Refused("not_found", f"No label {label_id}")
            reg.async_delete(label_id)

        return await self._delete("label.delete", record, run, lambda: lr.async_get(self.hass).async_get_label(label_id) is not None)

    async def category_create(self, scope: str, fields: dict[str, Any]) -> str:
        """A category made in a scope; its id."""

        async def run() -> str:
            try:
                return cr.async_get(self.hass).async_create(scope=scope, name=str(fields.get("name") or ""), icon=fields.get("icon")).category_id
            except Exception as err:
                raise Refused("invalid", str(err)) from err

        return await self._do("category.create", run)

    async def category_update(self, scope: str, category_id: str, fields: dict[str, Any]) -> None:
        """A category's name and icon."""

        async def run() -> None:
            try:
                cr.async_get(self.hass).async_update(scope=scope, category_id=category_id, **{k: fields.get(k) for k in ("name", "icon") if k in fields})
            except Exception as err:
                raise Refused("not_found" if isinstance(err, KeyError) else "invalid", str(err)) from err

        await self._do("category.update", run)

    async def category_delete(self, scope: str, category_id: str, record: dict[str, Any] | None) -> str:
        """A category deleted, `record` kept first; the copy's id."""

        async def run() -> None:
            try:
                cr.async_get(self.hass).async_delete(scope=scope, category_id=category_id)
            except Exception as err:
                raise Refused("not_found" if isinstance(err, KeyError) else "invalid", str(err)) from err

        return await self._delete("category.delete", record, run, lambda: category_id in (cr.async_get(self.hass).categories.get(scope) or {}))

    # ---- a setting's value

    async def set_value(self, entity_id: str, value: Any, context: Context | None = None, *, who: tuple[Any, Any] | None = None) -> None:
        """A number, text, dropdown, toggle or date helper's value, through its own action (who: see `meant`)."""
        dom = entity_id.split(".", 1)[0]
        if dom not in VALUE_ACTIONS:
            raise Refused("invalid", f"{dom} has no value to set")
        service, field = VALUE_ACTIONS[dom]
        data: dict[str, Any] = {"entity_id": entity_id}
        if dom == "input_boolean":
            service = "turn_on" if value in (True, "on") else "turn_off"
        elif dom == "input_datetime":
            text = str(value)
            data["datetime" if " " in text else "time" if ":" in text else "date"] = text
        else:
            data[field] = value
        await self.action(dom, service, data, context, who={entity_id: who})


    # ---- (0.38.0, step 3) the integration's own devices: one per function, and the board's

    def _own(self, kind: str, run: Callable[[], Any]) -> Any:
        """A change to what the integration itself shows in Home Assistant (its own devices): no mode and no
        snapshot, since it is nobody's configuration; noted like any other."""
        entry: dict[str, Any] = {"at": int(time.time() * 1000), "kind": kind, "ok": False}
        self.log.append(entry)
        try:
            out = run()
        except Exception as err:
            entry["error"] = "failed"
            raise Refused("failed", str(err)) from err
        entry["ok"] = True
        return out

    def own_device_name(self, device_id: str, name: str) -> None:
        """A function's device named as the function is now (renamed, or a Node-RED hybrid now or no longer). The
        name the integration gives it only: one a person gave it in Home Assistant stays theirs."""
        self._own("device.name", lambda: dr.async_get(self.hass).async_update_device(device_id, name=name))

    def own_entry_move(self, entry: Any, options: dict[str, Any], minor_version: int) -> None:
        """(0.38.0rc25) The integration's own entry moved on to a newer form of its options."""
        self._own("entry.move", lambda: self.hass.config_entries.async_update_entry(entry, options=options, minor_version=minor_version))

    def own_entity_drop(self, domain: str, unique_id: str) -> None:
        """(0.38.0rc25) An entity the integration doesn't make any more, taken out of the registry (it would stay,
        listed as no longer provided)."""

        def run() -> None:
            reg = er.async_get(self.hass)
            if (eid := reg.async_get_entity_id(domain, DOMAIN, unique_id)) is not None:
                reg.async_remove(eid)

        self._own("entity.drop", run)

    def own_devices_drop(self, entry_id: str, device_ids: list[str]) -> None:
        """The integration's devices taken off (a function that isn't one any more), with their entities: a device of the integration's own belongs to its entry
        alone, so it is removed whole (Home Assistant removes its entities with it). (rc2: taking the entry off it,
        as before, is going away in Home Assistant 2027.8)"""

        def run() -> None:
            reg = dr.async_get(self.hass)
            for did in device_ids:
                dev = reg.async_get(did)
                if dev is not None and set(entries_of(dev)) <= {entry_id}:
                    reg.async_remove_device(did)

        self._own("device.drop", run)
