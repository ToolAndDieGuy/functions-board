"""Functions Board.

A sidebar page with one whiteboard per "function": the automations, scripts,
helpers and devices that make one job work, grouped by a Home Assistant label
and wired together from their own configs.

The integration serves the page, adds it to the sidebar (administrators only)
and stores the functions list and layouts so every administrator sees the same
boards. What the page changes in Home Assistant goes through Home Assistant's
own APIs, after showing what changes, with a snapshot taken first and Undo.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
import gzip
import hashlib
from pathlib import Path
import shutil
import logging
from typing import Any

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import config_validation as cv, issue_registry as ir
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration
from homeassistant.util.hass_dict import HassKey

from . import joined, services, websocket
from .asrun import AsRun
from .bench.host import Host, copied as bench_copied
from .entities import BOARD_DEVICE, PLATFORMS, Hub
from .checks import Checks
from .gateway import Gateway, Refused
from .kept import KeptItems
from .missing import MissingRefs
from .nodered import NodeRedKept
from .reader import Reader
from .snapshots import Snapshots
from .pause import Pause
from .storage import Kept, remove_all
from .putback import PutBack
from .switching import Switch
from .fnlog import FunctionLog
from .heard import Heard
from .setaside import SetAside
from .tplwatch import TemplateWatch
from .undeployed import Undeployed
from .versions import Versions
from .const import (
    BOARD_FILE,
    CARD_LOADER_FILE,
    CONF_CARD,
    CONF_HEAR,
    CONF_ON_DELETE,
    GONE_OPTIONS,
    DOMAIN,
    ON_DELETE_DELETE,
    ON_DELETE_KEEP,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL,
    SIGNAL_UPDATED,
    STATIC_URL,
    STATIC_V_URL,
    STORAGE_MINOR_VERSION,
    STORAGE_VERSION,
    WEBCOMPONENT,
)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

FRONTEND_DIR = Path(__file__).parent / "frontend"
# the files given a gzipped copy in the cache folder (0.37.1b3)
COMPRESS = (".js", ".css", ".json", ".svg", ".map")


async def _migrate_board(old_major_version: int, old_minor_version: int, old_data: Any) -> dict[str, Any]:
    """The board's store, version 1.2: a revision number per layout; the rest of the data is unchanged."""
    data = dict(old_data or {})
    if old_minor_version < 2 and not isinstance(data.get("revs"), dict):
        data["revs"] = {}
    return data


@dataclass
class BoardData:
    """What the integration keeps in memory.

    data is exactly what the boards store (functions list, layouts); revs counts
    the saves of each layout so two boards can't silently overwrite each other.
    The revisions are saved inside the store under "revs", which v0.3 boards
    ignore and drop, so a downgrade keeps working (revisions restart at 0).
    """

    store: Kept
    data: dict[str, Any] = field(default_factory=dict)
    revs: dict[str, int] = field(default_factory=dict)
    static: bool = False
    static_digest: str | None = None
    # the digests this run serves, each from its own copy of the frontend (0.16.2): see _frontend_snapshot
    static_digests: set[str] = field(default_factory=set)
    module_url: str | None = None
    card_loader_url: str | None = None
    extra_js: str | None = None
    nodered: NodeRedKept | None = None
    missing: MissingRefs | None = None
    # Home Assistant's own template environments, normal and limited, for Template Studio (tplparse.environments)
    tpl_envs: dict[str, Any] = field(default_factory=dict)
    # (0.39.0b16) the sandbox: Home Assistant's own core in a process of its own, started when first asked (bench/host.py)
    bench: Host | None = None
    versions: Versions | None = None
    snapshots: Snapshots | None = None
    checks: Checks | None = None
    # (0.37.0) when templates were last true: template binary sensors turning on, automations started by a template trigger
    tplwatch: TemplateWatch | None = None
    # (0.39.0b11) how each function's kept answers stood (each check: still of how things are) when open boards were last told: by its
    # hub's look, or by a board that ran them (note_stands). What isn't as it was told then is told
    stands: dict[str, dict[str, bool | None]] = field(default_factory=dict)
    # (0.39.0b11) the entities boards asked about, what they go by (functions_board/sources): a board is told when one is set up again
    asked: set[str] = field(default_factory=set)
    # (0.39.0) what people set aside across the home (setaside.py): the one list of it
    aside: SetAside | None = None
    # (0.39.2) what is edited on the board and not deployed yet (undeployed.py)
    undeployed: Undeployed | None = None
    # (0.39.0) what was changed about each function, and what its checks said (fnlog.py)
    log: FunctionLog | None = None
    heard: Heard | None = None
    # (0.37.1b4) the integration was deleted (and not added again since): the commands that change its data refuse
    removed: bool = False
    # (rc14, the maintainer's choice) the integration was turned off (unloaded, not deleted): nobody listens, so nothing
    # is changed either
    off: bool = False
    # (0.36.5) saves of the functions list, so a board writing from an older read is told and puts its changes on
    # what's stored. (0.37.1, N42) kept in the store with the list it counts ("fn_rev"), as each layout's is with its
    # layout: in memory only, it started again at 0 with every restart, and a board from before the restart whose old
    # count happened to equal the new one wrote over what another had saved since. A function's checks keep theirs
    # with the checks (checks.py).
    fn_rev: int = 0
    # (0.36.9, S1) the integration's version this run serves, so a page left open from before an update can tell
    version: str | None = None
    # (0.38.0) the Python write gateway: the one place this side changes Home Assistant (gateway.py)
    gateway: Gateway | None = None
    # (0.38.0) what the engine deletes, it keeps (kept.py); the strict reader (reader.py); versions on the engine (switching.py)
    kept: KeptItems | None = None
    reader: Reader | None = None
    switch: Switch | None = None
    pause: Pause | None = None
    # (0.38.0) Snapshots' Put back, on the engine (putback.py)
    putback: PutBack | None = None
    # (0.38.0, step 3) the functions as Home Assistant's devices and entities (entities.py), while the options have them
    hub: Hub | None = None

    @property
    def closed(self) -> str | None:
        """Why nothing may be changed now (deleted, or turned off), or None: the one place every way in asks."""
        return "Functions Board isn't set up" if self.removed else "Functions Board is turned off in Home Assistant: nothing was changed" if self.off else None

    async def check_results(self, labels: Iterable[str]) -> dict[str, dict[str, dict[str, Any]]]:
        """(0.39.0b11) How each of these functions' saved checks came out when it was last run, each held against what Home Assistant
        runs now (checks.said): one place for whoever tells it."""
        ch, reader = self.checks, self.reader
        if ch is None or reader is None:
            return {}
        async with ch.looking:  # (0.39.0b16: whoever tells this tells with it which look it was, ch.look)
            members = {lab: reader.pieces(lab) for lab in list(labels) if ch.results.get(lab)}
            now = await reader.given_now({k for lab, own in members.items() for k in own | ch.names(lab)}) if members else {}
            ch.looked()
            return {lab: ch.said(lab, now, own) for lab, own in members.items()}

    def note_stands(self, label: str, said: dict[str, dict[str, Any]] | None) -> bool:
        """How a function's kept answers stand now, noted. True when boards have it another way; the first time, always: one that opened
        while Home Assistant was starting had no answer to any of it, and what it ran itself wasn't taken."""
        if self.checks is None or not self.checks.get(label):
            self.stands.pop(label, None)
            return False
        was, now = self.stands.get(label), {cid: r["current"] for cid, r in (said or {}).items()}
        self.stands[label] = now
        return was is None or any(now[cid] != was.get(cid, now[cid]) for cid in now)

    def stored(self) -> dict[str, Any]:
        """The store's contents."""
        return {**self.data, "revs": self.revs, "fn_rev": self.fn_rev}

    def save(self) -> None:
        """Write to disk shortly, batching quick changes."""
        self.store.save(self.stored)

    def notify(self, hass: HomeAssistant, change: dict[str, Any]) -> None:
        """Tell open boards what changed (functions_board/subscribe)."""
        async_dispatcher_send(hass, SIGNAL_UPDATED, change)


_LOGGER = logging.getLogger(__name__)


class _Keeper:
    """What is kept of what the engine deletes, as the gateway and the engine reach it: the store the integration
    holds now (it is read again when the integration is deleted with its data)."""

    def __init__(self, board: BoardData) -> None:
        self._board = board

    def __getattr__(self, name: str) -> Any:
        return getattr(self._board.kept, name)


DATA_KEY: HassKey[BoardData] = HassKey(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Load the shared board data and register the websocket commands."""
    hass.data[DATA_KEY] = board = BoardData(store=_board_store(hass))
    await _load(hass, board)
    board.gateway = gateway = Gateway(hass, lambda: board)
    # (what the gateway deletes, it keeps: whichever store is there now, also after the data was deleted and read again)
    gateway.keeper = _Keeper(board)

    # (0.38.0, step 2) a change the engine makes is covered by a snapshot of the whole home, read and kept by the
    # integration itself (once for a batch): what Home Assistant asks for with no board open can be put back like
    # anything else. One that can't be taken refuses the change, as on the board.
    async def _cover(cause: str) -> None:
        _meta, _stored, bad = await websocket.take_snapshot(hass, "Functions Board", "write", cause=str(cause)[:100])
        if bad is not None:
            raise Refused("no_snapshot", f"A snapshot of how things are couldn't be taken first, so nothing was changed: {bad[1]}")

    gateway.before = _cover
    board.reader = reader = Reader(hass, lambda: board, gateway)
    board.switch = Switch(hass, lambda: board, gateway, reader, _Keeper(board))
    # (rc11) the pause facts and their reconciler; the engine asks it
    board.pause = board.switch.pauses
    await _load_pause(hass, board)
    board.putback = PutBack(hass, lambda: board, gateway, reader)

    # (rc4, F6) versions saved before identities were kept get them once, when Home Assistant has started (not
    # before: not everything is in the registry yet)
    async def _stamp(_event: Any = None) -> None:
        try:
            if board.switch is not None and board.versions is not None and not board.removed:
                await board.switch.stamp()
        except Exception as err:  # noqa: BLE001 - they are stamped when first planned, then
            _LOGGER.debug("Functions Board: older versions weren't given identities yet: %s", err)

    if hass.state is CoreState.running:
        hass.async_create_task(_stamp(), "functions_board stamp versions")
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _stamp)
    _clear_old_repairs(hass)
    websocket.async_register(hass)
    # (0.38.0, step 3) make a version active, save one, take a snapshot: for scripts and automations
    services.async_register(hass)
    return True


def _board_store(hass: HomeAssistant) -> Kept:
    return Kept(hass, "", STORAGE_VERSION, minor_version=STORAGE_MINOR_VERSION, migrate=_migrate_board)


async def _load(hass: HomeAssistant, board: BoardData) -> None:
    """Everything the integration keeps, read from its stores: when it starts, and again (empty) once deleted with
    its data (0.37.1b4), so the integration added back before a restart starts afresh."""
    raw = await board.store.read() or {}
    if not isinstance(raw, dict):
        raw = {}
    revs = raw.pop("revs", None)
    fn_rev = raw.pop("fn_rev", 0)
    board.data = raw
    board.fn_rev = fn_rev if isinstance(fn_rev, int) and not isinstance(fn_rev, bool) and fn_rev >= 0 else 0
    board.revs = {
        k: v
        for k, v in (revs if isinstance(revs, dict) else {}).items()
        if isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and v >= 0
    }
    board.nodered = kept = NodeRedKept(hass)
    await kept.async_load()
    board.versions = versions = Versions(hass)
    await versions.async_load()
    board.checks = checks = Checks(hass)
    await checks.async_load()
    if await checks.async_migrate_from_layouts(board.data.get("layouts")):
        board.save()
    board.log = log = FunctionLog(hass, lambda label: board.notify(hass, {"what": "log", "label": label, "client": ""}))
    await log.async_load()
    board.aside = aside = SetAside(hass)
    await aside.async_load()
    board.undeployed = edits = Undeployed(hass, lambda: board.notify(hass, {"what": "undeployed", "client": ""}))
    await edits.async_load()
    board.tplwatch = watch = TemplateWatch(hass, aside)
    await watch.async_load()
    board.heard = heard = Heard(hass)
    await heard.async_load()
    # (0.39.0) one listener for an automation's start (tplwatch.py); what else goes by it is told there
    watch.on_run.append(heard.ran)
    board.snapshots = None
    board.kept = kept_items = KeptItems(hass)
    await kept_items.async_load()
    await _load_pause(hass, board)


async def _load_pause(hass: HomeAssistant, board: BoardData) -> None:
    """(rc11) The pause facts, read; a pause kept the old way (in a function's layout) is carried over once. Called
    when everything is read (once the engine is there) and when the engine is first made."""
    if board.pause is None:
        return
    await board.pause.async_load()
    if board.pause.carry_over(board.data.get("layouts")):
        board.pause._save()  # noqa: SLF001
        board.save()


def _frontend_snapshot(cache: Path, keep: set[str]) -> tuple[str, Path]:
    """Copy every file under frontend/ to Home Assistant's cache folder, under the first 8 hex digits of their SHA-256.

    The modules are served under /functions_board_static_v/<digest>/ (disjoint from the unversioned
    /functions_board_static fallback so aiohttp route order never shadows it), so every relative import resolves
    under the same versioned prefix and a browser may cache them for good. They're served from this copy, not from
    frontend/ (0.16.2): after HACS replaces the files and before the restart, a page still asking for the old digest
    gets the old files, all of them, never old ones it cached beside new ones read under the old address.
    The cache folder isn't in backups and can be rebuilt; copies this run doesn't serve are removed.
    """
    h = hashlib.sha256()
    files: dict[str, bytes] = {}
    for path in sorted(p for p in FRONTEND_DIR.rglob("*") if p.is_file() and "__pycache__" not in p.parts):
        rel = path.relative_to(FRONTEND_DIR).as_posix()
        files[rel] = path.read_bytes()
        h.update(rel.encode("utf-8"))
        h.update(b"\0")
        h.update(files[rel])
        h.update(b"\0")
    # (after 0.38.2) the page and its worker each go out as one file, everything they import in it (joined.py); how they are
    # joined is part of what is served, so it is in the digest too
    h.update(Path(joined.__file__).read_bytes())
    try:
        files.update(joined.joined(files))
    except joined.MissingFile as err:
        # (0.39.0b11) one that isn't there is missing however they are served
        _LOGGER.error("Functions Board isn't installed whole, so its page can't open (%s). Download it again (in HACS: Functions Board > Redownload), then restart Home Assistant", err)
    except joined.JoinError as err:
        _LOGGER.warning("The page's files are served one by one, which is slower to open the first time: %s", err)
    digest = h.hexdigest()[:8]
    dest = cache / digest
    if not dest.is_dir():
        # written beside it and renamed: a copy under its digest is always whole
        part = cache / f"{digest}.part"
        shutil.rmtree(part, ignore_errors=True)
        for rel, body in files.items():
            (part / rel).parent.mkdir(parents=True, exist_ok=True)
            (part / rel).write_bytes(body)
        part.replace(dest)
    # (0.37.1b3) a gzipped copy beside each, which Home Assistant's server sends a browser that accepts it: the page's
    # modules are a third the size to download (2.9 MB as they are). Made where missing, so a copy from before has them
    # too; each written beside and moved into place, so one is never served half written
    for rel, body in files.items():
        gz = dest / f"{rel}.gz"
        if rel.endswith(COMPRESS) and not gz.is_file():
            tmp = dest / f"{rel}.gz.part"
            tmp.write_bytes(gzip.compress(body, 9, mtime=0))
            tmp.replace(gz)
    for old in cache.iterdir():
        if old.name not in keep | {digest} and not old.name.startswith("bench-"):
            shutil.rmtree(old, ignore_errors=True)
    return digest, dest


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Serve the page and add it to the sidebar."""
    board = hass.data[DATA_KEY]
    board.removed = board.off = False
    version = str((await async_get_integration(hass, DOMAIN)).version)
    board.version = version
    cache = Path(hass.config.cache_path(DOMAIN))
    digest, copy = await hass.async_add_executor_job(_frontend_snapshot, cache, set(board.static_digests))
    if digest not in board.static_digests:
        # versioned prefix carries the combined content hash: browsers may cache every module indefinitely
        await hass.http.async_register_static_paths([StaticPathConfig(f"{STATIC_V_URL}/{digest}", str(copy), True)])
        board.static_digests.add(digest)
    board.static_digest = digest
    if board.bench is None:
        board.bench = Host(hass, await hass.async_add_executor_job(bench_copied, cache), AsRun(hass, lambda: board.log))
    if not board.static:
        # backwards-compatible unversioned path for manual dashboard resources (no immutable caching)
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), False)]
        )
        board.static = True
    board.module_url = f"{STATIC_V_URL}/{digest}/{BOARD_FILE}"
    board.card_loader_url = f"{STATIC_V_URL}/{digest}/{CARD_LOADER_FILE}"
    frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=WEBCOMPONENT,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=board.module_url,
        require_admin=True,
        config={"version": version},
    )
    _apply_card(hass, board, bool(entry.options.get(CONF_CARD)))
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    # a Repair for a function whose automations or scripts use something that's gone (0.16.2)
    if board.missing:
        board.missing.stop()
    board.missing = MissingRefs(hass, lambda: board.data)
    board.missing.start()
    # when templates are true, kept from now on (0.37.0): it listens only while the integration is set up
    if board.tplwatch:
        board.tplwatch.stop()
        board.tplwatch.start()
    if board.aside:
        board.aside.start()
    if board.undeployed:
        board.undeployed.start()
    if board.log:
        board.log.stop()
        board.log.start()
        await board.log.drop_gone()
    if board.heard:
        await board.heard.async_switch(entry.options.get(CONF_HEAR, True))
    # (0.38.0) a function renamed has its parking label follow
    if board.switch:
        board.switch.start()
    if board.pause:
        board.pause.start()
    # (0.38.0, step 3) each function as a device with its entities, and the board's own
    board.hub = hub = Hub(hass, lambda: board, entry)
    await hub.async_start()
    # (0.39.0) what is not as usual is an entity of each function: looked at again each hour and when a run ends
    if board.tplwatch:
        board.tplwatch.on_look = hub.soon
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    # (a page left open while it was turned off: it may change things again)
    board.notify(hass, {"what": "set_up", "on": True, "client": ""})
    return True


async def async_migrate_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """(0.38.0rc25) The options that are gone are taken out of what is kept, and the sensor that showed one of them out
    of the entity registry. (An older version finds neither, and goes by its defaults.)"""
    if entry.version > 1:
        return False
    if entry.minor_version < 2:
        gateway = hass.data[DATA_KEY].gateway
        gateway.own_entry_move(entry, {k: v for k, v in entry.options.items() if k not in GONE_OPTIONS}, 2)
        gateway.own_entity_drop("sensor", f"{BOARD_DEVICE}_mode")
    return True


def _apply_card(hass: HomeAssistant, board: BoardData, on: bool) -> None:
    """Load the tiny lazy card loader on dashboards (custom:functions-board) without loading the full board for non-admins."""
    if on and board.extra_js and board.extra_js != board.card_loader_url:
        frontend.remove_extra_js_url(hass, board.extra_js)
        board.extra_js = None
    if on and not board.extra_js and board.card_loader_url:
        frontend.add_extra_js_url(hass, board.card_loader_url)
        board.extra_js = board.card_loader_url
    elif not on and board.extra_js:
        frontend.remove_extra_js_url(hass, board.extra_js)
        board.extra_js = None


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Apply new options in place (no reload, so open boards keep their state)."""
    board = hass.data[DATA_KEY]
    _apply_card(hass, board, bool(entry.options.get(CONF_CARD)))
    if board.heard and board.heard.on != entry.options.get(CONF_HEAR, True):
        await board.heard.async_switch(entry.options.get(CONF_HEAR, True))


def _clear_old_repairs(hass: HomeAssistant) -> None:
    """0.16.0 ran saved checks in a simulator of its own and raised a Repair for each it judged failed; it was wrong
    for common automations (run modes, repeat, a delay inside a choose), so it is gone (0.16.1) and so are its Repairs."""
    reg = ir.async_get(hass)
    for domain, issue_id in list(reg.issues):
        if domain == DOMAIN and issue_id.startswith("check_failed_"):
            ir.async_delete_issue(hass, DOMAIN, issue_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Take the page out of the sidebar, and the entities away."""
    board = hass.data[DATA_KEY]
    if board.hub is not None:
        if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
            return False
        board.hub.stop()
        board.hub = None
        if board.tplwatch:
            board.tplwatch.on_look = None
    frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
    _apply_card(hass, board, False)
    if board.missing:
        board.missing.stop()
        board.missing = None
    if board.tplwatch:
        board.tplwatch.stop()
    if board.aside:
        board.aside.stop()
    if board.undeployed:
        board.undeployed.stop()
    if board.log:
        board.log.stop()
    if board.heard:
        board.heard.stop()
    bench, board.bench = board.bench, None
    if board.switch:
        board.switch.stop()
    if board.pause:
        board.pause.stop()
    board.off = True
    # (a page left open: it changes nothing till the integration is set up again)
    board.notify(hass, {"what": "set_up", "on": False, "client": ""})
    # (last, since it waits for the sandbox's processes to be gone: whoever asks meanwhile finds all of it off)
    if bench is not None:
        await bench.close()
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """(0.37.1b4) The integration deleted: its own data goes too when its options say so ("Delete it"; kept by
    default). The board's commands that change its data refuse from now on (until it's added again), so a page left
    open writes nothing back; the copy of the page's files goes, and what's held in memory starts afresh."""
    board = hass.data[DATA_KEY]
    board.removed = True
    if entry.options.get(CONF_ON_DELETE, ON_DELETE_KEEP) != ON_DELETE_DELETE or hass.config_entries.async_entries(DOMAIN):
        return
    names = ["", "checks", "nodered", "snapshots", "snapshots.items", "tplwatch", "setaside", "undeployed", "log", "heard", "kept"]
    names += board.versions.store_names() if board.versions else ["versions"]
    names.append("pause")
    gone = await remove_all(hass, names)
    await hass.async_add_executor_job(shutil.rmtree, hass.config.cache_path(DOMAIN), True)
    # (rc13, an audit: A01) a store of its own again, like every other: the one removed writes nothing any more, so with
    # the integration added back before a restart, everything saved on the board was held in memory only and gone at the
    # next restart. And nothing of what the engine did before is remembered
    board.store = _board_store(hass)
    await _load(hass, board)
    if board.switch is not None:
        board.switch.forget()
    if board.gateway is not None:
        board.gateway.log.clear()
    _LOGGER.info("Functions Board deleted, with its data: %s", ", ".join(gone))
