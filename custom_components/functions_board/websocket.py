"""Websocket commands of the Functions Board. All of them are for administrators only."""

from __future__ import annotations

import functools
import time
from typing import TYPE_CHECKING, Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant, callback, valid_entity_id
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send

from . import boarddata, changes, tplparse, ws_engine
from .bench.host import MAX_PLAYS
from .boarddata import json_len, layout_problem
from .checks import HOW, RULES_ID
from .const import (
    MAX_CLIENT_LEN,
    MAX_DATA_BYTES,
    MAX_GIVEN,
    MAX_LABEL_LEN,
    MAX_LAYOUT_BYTES,
    MAX_SNAP_KEEP,
    MAX_SOURCES,
    MAX_VERSION_BYTES,
    MAX_VERSION_TEXT,
    MIN_SNAP_KEEP,
    SIGNAL_UPDATED,
)
from .diagnostics import async_build as async_build_diagnostics
from .fnlog import DAYS as LOG_DAYS
from .gateway import Refused
from .nodered import clean_groups
from .pastevents import MAX_EVENTS, NoRecorder, async_past_events, async_whose, up_to
from .reader import Unread
from .setaside import LEVELS, MAX_NOTE
from .snapshots import Snapshots
from .sources import async_sources, rule_with, topic_devices
from .storage import WriteFailed
from .versions import meta as version_meta
from .zwave import zwave_values

if TYPE_CHECKING:
    from . import BoardData
    from .checks import Checks
    from .versions import Versions

CLIENT = vol.All(str, vol.Length(max=MAX_CLIENT_LEN))
LABEL = vol.All(str, vol.Length(min=1, max=MAX_LABEL_LEN))


def async_register(hass: HomeAssistant) -> None:
    """Register the commands."""
    for handler in (
        ws_get,
        ws_set,
        ws_change,
        ws_set_functions,
        ws_set_layout,
        ws_subscribe,
        ws_sources,
        ws_helper_with,
        ws_zwave_values,
        ws_nodered,
        ws_nodered_keep,
        ws_checks,
        ws_set_checks,
        ws_versions,
        ws_version_get,
        ws_version_edit,
        ws_version_delete,
        ws_snapshot_take,
        ws_snapshots,
        ws_snapshot_get,
        ws_snapshot_delete,
        ws_snapshot_settings,
        ws_snapshot_current,
        ws_diagnostics,
        ws_template_parse,
        ws_bench,
        ws_template_env,
        ws_template_watch,
        ws_aside,
        ws_undeployed,
        ws_undeployed_set,
        ws_past_events,
        ws_early,
        ws_activity,
        ws_log,
        ws_log_change,
        ws_check_results,
        ws_log_keep,
        ws_set_aside,
        ws_template_watch_marks,
    ):
        websocket_api.async_register_command(hass, _while_set_up(handler) if handler in _CHANGES else handler)
    # (0.38.0) the engine's own: a function read, saved, planned and made active by the integration (ws_engine.py)
    ws_engine.async_register(hass)


def _while_set_up(handler: Any) -> Any:
    """(0.37.1b4) A command that changes what the integration keeps, refused once the integration is deleted (until
    it's added again): a page left open can't write its data back (or, deleted with its data, make it again)."""

    @functools.wraps(handler)
    def wrapped(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> Any:
        if why := _board(hass).closed:
            connection.send_error(msg["id"], "not_set_up", why)
            return None
        return handler(hass, connection, msg)

    return wrapped


def _board(hass: HomeAssistant) -> BoardData:
    from . import DATA_KEY  # noqa: PLC0415 - avoids an import cycle

    return hass.data[DATA_KEY]


@websocket_api.websocket_command({vol.Required("type"): "functions_board/get"})
@websocket_api.require_admin
@callback
def ws_get(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """The shared functions list and layouts, each layout's revision, whether the integration is set up, and (0.36.9) the integration's version,
    so a page older than it can say to reload."""
    board = _board(hass)
    connection.send_result(
        msg["id"],
        {
            "data": board.data,
            "revs": board.revs,
            # (0.38.0rc25) turned off in Home Assistant, or deleted: the board shows, and changes nothing
            "set_up": board.closed is None,
            "fn_rev": board.fn_rev,
            "version": board.version,
            # (0.38.0) every function's parking label: {parking label id: the function's label}
            "parking": board.versions.parking() if board.versions else {},
            # (0.38.0) when each function last changed (ms), for Home's order by it
            "changed": board.hub.changed_at() if board.hub is not None else {},
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/set",
        vol.Required("data"): dict,
        vol.Optional("if_empty"): bool,
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_set(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Replace the whole store. Used once, to move per-user data from the dashboard-card version."""
    # (rc21) ... and only into a store with no functions list yet when asked so: a second person's first visit, having
    # read the store empty a moment before, wrote their own over the board the first had just moved in
    def taken() -> bool:
        return bool(msg.get("if_empty")) and isinstance(_board(hass).data.get("functions"), list)

    if taken():
        connection.send_result(msg["id"], {"taken": True})
        return
    data = dict(msg["data"])
    data.pop("revs", None)
    data.pop("fn_rev", None)
    size = json_len(data)
    if size is None:
        connection.send_error(msg["id"], "invalid_format", "Board data is not valid JSON")
        return
    if size > MAX_DATA_BYTES:
        connection.send_error(msg["id"], "too_large", "Board data is larger than 2 MB")
        return
    # (rc13, an audit: A08) a list of functions and an object of layouts, or neither: kept as anything else (null, say),
    # every snapshot of the home failed on it, and with it every change the engine is asked for
    if "functions" in data and not isinstance(data["functions"], list):
        connection.send_error(msg["id"], "invalid_format", "Functions must be a list")
        return
    raw_layouts = data.get("layouts")
    if "layouts" in data:
        if not isinstance(raw_layouts, dict):
            connection.send_error(msg["id"], "invalid_format", "Layouts must be an object")
            return
        for label, layout in raw_layouts.items():
            if not isinstance(label, str) or not label or len(label) > MAX_LABEL_LEN or not isinstance(layout, dict):
                connection.send_error(msg["id"], "invalid_format", "Layout not stored: bad layout entry")
                return
            if problem := layout_problem(layout) or ("too_large" if (json_len(layout) or 0) > MAX_LAYOUT_BYTES else None):
                code = "too_large" if problem == "too_large" else "invalid_format"
                connection.send_error(msg["id"], code, f"Layout not stored: {problem}")
                return
    board = _board(hass)
    if board.checks is not None and isinstance(raw_layouts, dict):
        # (0.37.1, a third review: 10) written to the checks' own file before they leave the layouts
        await board.checks.async_migrate_from_layouts(raw_layouts)
        if board.closed:
            # (rc13, an audit: M09) deleted while that was written: nothing is written back
            connection.send_error(msg["id"], "not_set_up", "Functions Board isn't set up")
            return
    if taken():
        connection.send_result(msg["id"], {"taken": True})
        return
    boarddata.fill(hass, board, data, client=msg.get("client", ""))
    connection.send_result(msg["id"])


# ---- (0.39.0b9) the one way a board changes the data it keeps here (boarddata.py): its saved checks and rules, its layouts,
# its list of functions
_PARTS = vol.All([dict], vol.Length(min=1, max=1000))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/change",
        vol.Required("parts"): _PARTS,
        vol.Optional("dry"): bool,
        vol.Optional("force"): bool,
        vol.Optional("now"): bool,
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_change(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Change the board's own data: every part of it, or nothing with why not (boarddata.change).

    dry: say how it would go. force: over what is there now. now: on the disk before the answer."""
    board, parts, client = _board(hass), msg["parts"], msg.get("client", "")
    # (all of a function's checks at once is the engine's: a board names what it changes)
    if any(p.get("op") == "checks" for p in parts):
        connection.send_result(msg["id"], {"done": False, "bad": [{"op": i, "why": "no such change"} for i, p in enumerate(parts) if p.get("op") == "checks"]})
        return
    if msg.get("now") and not msg.get("dry"):
        try:
            res = await boarddata.change_now(hass, board, parts, client=client, force=msg.get("force", False))
        except WriteFailed as err:
            connection.send_error(msg["id"], "write_failed", str(err))
            return
    else:
        res = boarddata.change(hass, board, parts, client=client, dry=msg.get("dry", False), force=msg.get("force", False))
    connection.send_result(msg["id"], res)


def _refused(res: dict[str, Any]) -> tuple[str, str]:
    """Why a change wasn't made, as the commands from before 0.39.0b9 say it: a code and a sentence."""
    code = "invalid_format" if not res.get("over") else "full" if res["over"][0]["what"] == "all_checks_bytes" else "too_large"
    return code, f"Not stored: {boarddata.why_not(res)}"


# (0.39.0b9: set_functions, set_layout and set_checks are for a page still open from before it, which writes whole lists)
@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/set_functions",
        vol.Required("functions"): vol.All(cv.ensure_list, [LABEL]),
        vol.Optional("rev"): vol.All(int, vol.Range(min=0)),
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@callback
def ws_set_functions(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Store which labels are functions, in list order.

    With rev (0.36.5), the write only lands if nobody saved the list since that revision; otherwise the reply is
    {"conflict": true} with the stored list and revision, and the board puts its changes on it and writes again.
    """
    board = _board(hass)
    res = boarddata.change(hass, board, [{"op": "functions", "to": msg["functions"], "on": msg.get("rev")}], client=msg.get("client", ""))
    if res["done"]:
        connection.send_result(msg["id"], {"rev": board.fn_rev})
    elif res.get("changed"):
        connection.send_result(msg["id"], {"conflict": True, "rev": board.fn_rev, "functions": list(board.data.get("functions") or [])})
    else:
        connection.send_error(msg["id"], *_refused(res))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/set_layout",
        vol.Required("label"): LABEL,
        vol.Required("layout"): vol.Any(None, dict),
        vol.Optional("rev"): vol.Any(None, vol.All(int, vol.Range(min=0))),
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@callback
def ws_set_layout(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Store one function's layout (None deletes it).

    With rev, the write only lands if nobody saved this layout since that revision;
    otherwise the reply is {"conflict": true} with the stored layout and revision.
    """
    board, label = _board(hass), msg["label"]
    on = {"on": msg["rev"]} if msg.get("rev") is not None else {}
    res = boarddata.change(hass, board, [{"op": "layout", "label": label, "to": msg["layout"], **on}], client=msg.get("client", ""))
    if res["done"]:
        connection.send_result(msg["id"], {"rev": board.revs.get(label, 0)})
    elif gone := res.get("changed"):
        connection.send_result(msg["id"], {"conflict": True, "rev": gone[0]["rev"], "layout": gone[0]["now"]})
    else:
        connection.send_error(msg["id"], *_refused(res))


@websocket_api.websocket_command({vol.Required("type"): "functions_board/subscribe"})
@websocket_api.require_admin
@callback
def ws_subscribe(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Send a message per change: what changed, which label, and the sending board's client id."""

    @callback
    def forward(change: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], change))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(
        hass, SIGNAL_UPDATED, forward
    )
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/sources",
        # (0.39.0b11) names, checked one by one: one that is no entity's isn't a reason to say nothing of the others
        vol.Required("entity_ids"): vol.All(cv.ensure_list, [str], vol.Length(max=MAX_SOURCES)),
        vol.Optional("include_templates", default=False): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_sources(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """What each derived helper reads: template entities and helpers set up in the UI. And of an MQTT topic (`mqtt:<topic>`), its device."""
    # (0.37.1, N51) with the entities that couldn't be looked into, so "nothing found" isn't taken for "reads nothing"
    unread: set[str] = set()
    ids = [e for e in msg["entity_ids"] if valid_entity_id(e)]
    if (board := _board(hass)) is not None:
        board.asked.update(ids)
    sources = await async_sources(
        hass, ids, include_templates=bool(msg.get("include_templates")), unread=unread
    )
    devices = topic_devices(hass, [e[5:] for e in msg["entity_ids"] if e.startswith("mqtt:")])
    sources |= {f"mqtt:{topic}": {"device": device} for topic, device in devices.items()}
    connection.send_result(msg["id"], {"sources": sources, "unread": sorted(unread)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/helper_with",
        vol.Required("entity_id"): vol.All(str, vol.Length(max=255)),
        vol.Required("values"): dict,
        vol.Required("fields"): vol.All([vol.All(str, vol.Length(max=100))], vol.Length(max=200)),
    }
)
@websocket_api.require_admin
@callback
def ws_helper_with(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """(0.39.2) A helper as it is saved and as an edit that isn't would make it, for the sandbox and Compare. Nothing is changed."""
    connection.send_result(msg["id"], {"helper": rule_with(hass, msg["entity_id"], msg["values"], msg["fields"])})


@websocket_api.websocket_command(
    {vol.Required("type"): "functions_board/zwave_values", vol.Required("device_id"): vol.All(str, vol.Length(max=64))}
)
@websocket_api.require_admin
@callback
def ws_zwave_values(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """A Z-Wave device's values (0.13.0): {node_id, home_id, values}, or None when it isn't a loaded Z-Wave device."""
    connection.send_result(msg["id"], zwave_values(hass, msg["device_id"]))


@websocket_api.websocket_command({vol.Required("type"): "functions_board/nodered"})
@websocket_api.require_admin
@callback
def ws_nodered(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """The Node-RED flow groups last read by any board, with when ({at, slug, groups}), or None."""
    board = _board(hass)
    connection.send_result(msg["id"], {"kept": board.nodered.kept if board.nodered else None})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/nodered_keep",
        vol.Required("slug"): vol.All(str, vol.Length(max=100)),
        vol.Required("groups"): list,
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@callback
def ws_nodered_keep(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Keep the flow groups a board just read, for every board."""
    board = _board(hass)
    groups = clean_groups(msg["groups"])
    if groups is None or board.nodered is None:
        connection.send_error(msg["id"], "invalid_format", "Not flow groups")
        return
    if problem := board.nodered.keep(msg["slug"], groups):
        connection.send_error(msg["id"], problem, "Flow groups larger than 1 MB")
        return
    board.notify(hass, {"what": "nodered", "client": msg.get("client", "")})
    connection.send_result(msg["id"])


# ---- saved sandbox checks (checks.py): kept out of the 200 KB layout store
def _checks_or_error(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg_id: int) -> Checks | None:
    board = _board(hass)
    if board.checks is None:
        connection.send_error(msg_id, "not_ready", "Checks aren't loaded")
    return board.checks


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/checks",
        vol.Optional("label"): LABEL,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_checks(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Saved sandbox checks: one function's list (with label) or every function's map. (0.39.0b9) Each with its mark, which a
    change to it names, and how it came out when it was last run."""
    if (ch := _checks_or_error(hass, connection, msg["id"])) is None:
        return
    board = _board(hass)
    if "label" in msg:
        label = msg["label"]
        results = (await board.check_results([label])).get(label, {})
        connection.send_result(msg["id"], {"now": time.time(), "checks": ch.get(label), "rev": ch.rev(label), "marks": ch.marks(label), "results": results, "look": ch.look()})
    else:
        results = await board.check_results(ch.results)
        connection.send_result(msg["id"], {"now": time.time(), "checks": dict(ch.by_label), "revs": dict(ch.revs), "marks": {lab: ch.marks(lab) for lab in ch.by_label}, "results": results, "look": ch.look()})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/set_checks",
        vol.Required("label"): LABEL,
        vol.Required("checks"): list,
        vol.Optional("rev"): vol.All(int, vol.Range(min=0)),
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@callback
def ws_set_checks(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Replace one function's saved sandbox checks.

    With rev (0.36.5), the write only lands if nobody saved this function's checks since that revision; otherwise the
    reply is {"conflict": true} with the stored checks and revision, and the board puts its changes on them, check by
    check, and writes again.
    """
    if (ch := _checks_or_error(hass, connection, msg["id"])) is None:
        return
    label = msg["label"]
    res = boarddata.change(hass, _board(hass), [{"op": "checks", "label": label, "to": msg["checks"], "on": msg.get("rev")}], client=msg.get("client", ""))
    if res["done"]:
        connection.send_result(msg["id"], {"rev": ch.rev(label)})
    elif res.get("changed"):
        connection.send_result(msg["id"], {"conflict": True, "rev": ch.rev(label), "checks": ch.get(label)})
    else:
        connection.send_error(msg["id"], *_refused(res))


# ---- saved versions of a function (versions.py). The board makes the snapshot from Home Assistant's own APIs and
# restores through them; these commands only keep, list and hand back what it saved.
VTEXT = vol.All(str, vol.Length(max=MAX_VERSION_TEXT))
VID = vol.All(str, vol.Match(r"^[0-9a-f]{32}$"))


def _versions_or_error(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg_id: int) -> Versions | None:
    board = _board(hass)
    if board.versions is None:
        connection.send_error(msg_id, "not_ready", "Versions aren't loaded")
    return board.versions


def _user_name(connection: websocket_api.ActiveConnection) -> str:
    user = connection.user
    return user.name if user and user.name else ""


@websocket_api.websocket_command({vol.Required("type"): "functions_board/versions", vol.Optional("label"): LABEL})
@websocket_api.require_admin
@callback
def ws_versions(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """A function's saved versions, oldest first, without their snapshots, and the one it was last made from.

    With no label (0.37.1, a third review: 15): every label that has a saved version, so "only in this version" can
    look through all of them, not only the functions the board lists.
    """
    if (vs := _versions_or_error(hass, connection, msg["id"])) is None:
        return
    if "label" not in msg:
        connection.send_result(msg["id"], {"labels": vs.labels()})
        return
    # (0.38.0) fn: what is kept for the function besides (its parking label, what to do with what a version doesn't
    # have, what it was before its last switch)
    connection.send_result(msg["id"], {"versions": vs.list(msg["label"]), "active": vs.active.get(msg["label"]), "fn": vs.fn_of(msg["label"])})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/version_get", vol.Required("label"): LABEL, vol.Required("version_id"): VID})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_version_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """One saved version, with its snapshot (loaded on demand from its function's blob store)."""
    if (vs := _versions_or_error(hass, connection, msg["id"])) is None:
        return
    if (v := await vs.async_get(msg["label"], msg["version_id"])) is None:
        connection.send_error(msg["id"], "not_found", "No such version")
        return
    connection.send_result(msg["id"], v)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/version_edit",
        vol.Required("label"): LABEL,
        vol.Required("version_id"): VID,
        vol.Optional("name"): vol.All(str, vol.Length(min=1, max=100)),
        vol.Optional("desc"): VTEXT,
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_version_edit(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Rename a version or change its description."""
    if (vs := _versions_or_error(hass, connection, msg["id"])) is None:
        return
    if (v := await vs.edit(msg["label"], msg["version_id"], msg.get("name"), msg.get("desc"))) is None:
        connection.send_error(msg["id"], "not_found", "No such version")
        return
    if v == "write_failed":
        connection.send_error(msg["id"], "write_failed", "The change couldn't be written to the disk: the version is as it was")
        return
    if v == "name_like_id":
        connection.send_error(msg["id"], "name_like_id", "A version can't be named with 32 letters and digits the way a version's id is written: give it another name")
        return
    if v == "name_taken":
        connection.send_error(msg["id"], "name_taken", f'This function has a version named "{str(msg.get("name")).strip()}" already: give this one another name')
        return
    if v == "no_name":
        connection.send_error(msg["id"], "no_name", "A version needs a name")
        return
    _board(hass).notify(hass, {"what": "versions", "label": msg["label"], "client": msg.get("client", "")})
    connection.send_result(msg["id"], version_meta(v))


PRINT = vol.All(str, vol.Length(max=64))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/version_delete",
        vol.Required("label"): LABEL,
        vol.Optional("version_id"): VID,
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_version_delete(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Delete one saved version, or (no version_id) every version of a function."""
    if (vs := _versions_or_error(hass, connection, msg["id"])) is None:
        return
    was = vs.list(msg["label"])
    gone = await vs.remove(msg["label"], msg.get("version_id"))
    if gone is None:
        connection.send_error(msg["id"], "write_failed", "The change couldn't be written to the disk: nothing was deleted")
        return
    if not gone and msg.get("version_id"):
        connection.send_error(msg["id"], "not_found", "No such version")
        return
    _board(hass).notify(hass, {"what": "versions", "label": msg["label"], "client": msg.get("client", "")})
    # (0.38.0, step 3) said for Home Assistant: the function's Changes event
    if gone:
        vid = msg.get("version_id")
        changes.said(hass, msg["label"], changes.DELETED, by=_user_name(connection) or None,
                     version=next((v["name"] for v in was if v["id"] == vid), None) if vid else None, count=None if vid else len(was))
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/diagnostics",
        # no default: the person chooses anonymised or real names every time
        vol.Required("anonymise"): bool,
        vol.Optional("label"): LABEL,
        vol.Optional("snapshot"): dict,
        vol.Optional("version_ids"): vol.All([VID], vol.Length(max=50)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_diagnostics(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The diagnostics file the board's dialog downloads; it goes to the person, nowhere else."""
    if ("snapshot" in msg or "version_ids" in msg) and "label" not in msg:
        connection.send_error(msg["id"], "invalid_format", "A snapshot or versions need the function's label")
        return
    if "snapshot" in msg:
        ssize = json_len(msg["snapshot"])
        if ssize is None:
            connection.send_error(msg["id"], "invalid_format", "Snapshot is not valid JSON")
            return
        if ssize > MAX_VERSION_BYTES:
            connection.send_error(msg["id"], "too_large", "A snapshot can be at most 2.5 MB")
            return
    connection.send_result(
        msg["id"],
        await async_build_diagnostics(
            hass,
            anonymise=msg["anonymise"],
            label=msg.get("label"),
            snapshot=msg.get("snapshot"),
            version_ids=msg.get("version_ids"),
        ),
    )


# Template Studio (0.17.0): a template read by Home Assistant's own Jinja (the studio never parses Jinja itself),
# and what this Home Assistant's templates have. Read only: nothing is rendered or changed.
@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/template_parse",
        vol.Required("template"): vol.All(str, vol.Length(max=tplparse.MAX_SOURCE)),
    }
)
@websocket_api.require_admin
@callback
def ws_template_parse(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The template's tree, each part with the place of its text, or the error Home Assistant reports."""
    env, _ = tplparse.environments(hass, _board(hass).tpl_envs)
    connection.send_result(msg["id"], tplparse.parse(env, msg["template"]))


@websocket_api.websocket_command({vol.Required("type"): "functions_board/template_env"})
@websocket_api.require_admin
@callback
def ws_template_env(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Every global, filter and test this Home Assistant's templates have, and which a limited template may use."""
    env, limited = tplparse.environments(hass, _board(hass).tpl_envs)
    connection.send_result(msg["id"], tplparse.environment(hass, env, limited))


# the sandbox (0.39.0b16, bench/host.py): scenarios played on Home Assistant's own core, in a process of its own. Read only: the home is read
@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/bench",
        vol.Required("home"): vol.All(str, vol.Length(min=1, max=64)),
        vol.Optional("sets", default=dict): {vol.All(str, vol.Length(min=1, max=64)): dict},
        vol.Required("plays"): vol.All([vol.Schema({vol.Required("set"): str}, extra=vol.ALLOW_EXTRA)], vol.Length(max=MAX_PLAYS)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_bench(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """What came of each scenario: {plays: [an outcome, or {gone}, or {error}], past: {a set sent: what led up to it}}."""
    if (bench := _board(hass).bench) is None:
        connection.send_error(msg["id"], "not_set_up", "Functions Board is turned off in Home Assistant")
        return
    connection.send_result(msg["id"], {"plays": await bench.play(msg["home"], msg["sets"], msg["plays"]), "past": bench.past(msg["sets"])})


# ---------- snapshots of the whole home (0.22.0, snapshots.py) ----------
SNAP_TEXT = vol.All(str, vol.Length(max=MAX_VERSION_TEXT))
SNAP_ID = vol.All(str, vol.Length(min=1, max=40))
SNAP_WHY = {
    "too_large": "A snapshot can't be that large",
    "too_many": "At most 25 named snapshots are kept — delete one to make room",
    "named_full": "Named snapshots are at their space limit — delete one to make room",
    "full": "Snapshots are full — delete one to make room",
    "bad_reason": "Unknown reason",
    "bad_policy": "Keep count must be a whole number from 1 to 100",
    "write_failed": "The snapshot couldn't be written to Home Assistant's storage (is the disk full?), so it isn't kept",
    "not_written": "That couldn't be written to Home Assistant's storage (is the disk full?): nothing was deleted or changed",
}


def _keep_count(val: Any) -> int:
    if isinstance(val, bool) or not isinstance(val, int) or not (MIN_SNAP_KEEP <= val <= MAX_SNAP_KEEP):
        raise vol.Invalid(f"Keep count must be a whole number from {MIN_SNAP_KEEP} to {MAX_SNAP_KEEP}")
    return val


def snapshots_of(hass: HomeAssistant) -> Snapshots:
    """The snapshot store, made when it is first asked for."""
    board = _board(hass)
    if board.snapshots is None:
        board.snapshots = Snapshots(hass)
    return board.snapshots


async def _home_now(hass: HomeAssistant) -> tuple[dict[str, Any] | None, tuple[str, str] | None]:
    """The whole home as a snapshot keeps it, read now by the integration itself (reader.py): (items, None), or
    (None, (code, why)) when it can't be read whole. One missing a piece is not a snapshot of the home: it could never
    put that piece back, so it must not stand for the change that touches it."""
    try:
        items, missed = await _board(hass).reader.home()
    except Refused as err:
        return None, (err.code, str(err))
    except Unread as err:
        # (rc13, an audit: M08) while Home Assistant is starting, say: refused with why, not an unknown error
        return None, ("unreadable", str(err))
    if missed:
        some = ", ".join(missed[:3]) + (", …" if len(missed) > 3 else "")
        return None, ("incomplete", f"{len(missed)} item{'' if len(missed) == 1 else 's'} couldn't be read from Home Assistant just now ({some})")
    return items, None


async def take_snapshot(hass: HomeAssistant, by: str, reason: str, name: str = "", desc: str = "", cause: str = "") -> tuple[dict[str, Any] | None, bool, tuple[str, str] | None]:
    """A snapshot of the whole home, read and kept by the integration: (meta, stored, None) or (None, False, (code,
    why)). For a board (its command below), for the write gateway before a batch of the engine's own, and for Home
    Assistant itself (step 3)."""
    items, bad = await _home_now(hass)
    if items is None:
        return None, False, bad
    snaps = snapshots_of(hass)
    meta, stored, why = await snaps.take(by, reason, name, desc, cause, items)
    if stored:
        async_dispatcher_send(hass, changes.SIGNAL_SNAPSHOT)
    if why or meta is None:
        if why == "named_full":
            usage = (await snaps.settings())["usage"]
            mb = usage["named_bytes"] / 1_000_000
            lim = usage["max_named_bytes"] / 1_000_000
            lim_s = str(int(lim)) if lim == int(lim) else f"{lim:.1f}"
            return None, False, ("named_full", f"Named snapshots use {mb:.1f} MB of their {lim_s} MB limit — delete one to make room")
        return None, False, (why or "failed", SNAP_WHY.get(why or "", "Not kept"))
    return meta, stored, None


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/snapshot_take",
        vol.Required("reason"): vol.In(("open", "write", "named")),
        vol.Optional("name", default=""): vol.All(str, vol.Length(max=100)),
        vol.Optional("desc", default=""): SNAP_TEXT,
        vol.Optional("what", default=""): vol.All(str, vol.Length(max=100)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_snapshot_take(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Take a snapshot of the whole home, read by the integration itself (0.38.0: nothing of it comes from the
    browser); an automatic one the same as the newest isn't kept again (stored: false)."""
    meta, stored, bad = await take_snapshot(hass, _user_name(connection), msg["reason"], msg["name"], msg["desc"], msg["what"])
    if bad is not None:
        connection.send_error(msg["id"], bad[0], bad[1])
        return
    connection.send_result(msg["id"], {"snapshot": meta, "stored": stored})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/snapshots"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_snapshots(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Every snapshot kept, oldest first, without its items, along with the retention policy and space use."""
    snaps = snapshots_of(hass)
    connection.send_result(msg["id"], {"snapshots": await snaps.metas(), **(await snaps.settings())})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/snapshot_get", vol.Required("snapshot_id"): SNAP_ID})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_snapshot_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """One snapshot and every item in it."""
    got = await snapshots_of(hass).get(msg["snapshot_id"])
    if got is None:
        connection.send_error(msg["id"], "not_found", "No such snapshot")
        return
    connection.send_result(msg["id"], got)


@websocket_api.websocket_command({vol.Required("type"): "functions_board/snapshot_delete", vol.Required("snapshot_id"): SNAP_ID})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_snapshot_delete(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Delete one snapshot (named or automatic) and any items nothing holds anymore."""
    gone = await snapshots_of(hass).delete(msg["snapshot_id"])
    if gone is None:
        connection.send_error(msg["id"], "not_written", SNAP_WHY["not_written"])
        return
    if not gone:
        connection.send_error(msg["id"], "not_found", "No such snapshot")
        return
    async_dispatcher_send(hass, changes.SIGNAL_SNAPSHOT)
    connection.send_result(msg["id"], {"deleted": msg["snapshot_id"]})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/snapshot_settings",
        vol.Optional("keep_open"): _keep_count,
        vol.Optional("keep_write"): _keep_count,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_snapshot_settings(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Read or update the automatic snapshot retention policy (keep_open, keep_write)."""
    snaps = snapshots_of(hass)
    if "keep_open" not in msg and "keep_write" not in msg:
        connection.send_result(msg["id"], await snaps.settings())
        return
    res, why = await snaps.set_policy(msg.get("keep_open"), msg.get("keep_write"))
    if why or res is None:
        connection.send_error(msg["id"], why or "bad_policy", SNAP_WHY.get(why or "", "Invalid settings"))
        return
    connection.send_result(msg["id"], res)


@websocket_api.websocket_command({vol.Required("type"): "functions_board/snapshot_current"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_snapshot_current(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The whole home as a snapshot would keep it now (nothing is kept): a put-back compares a snapshot with it.
    Refused when anything couldn't be read: what just didn't come back would look gone."""
    items, bad = await _home_now(hass)
    if items is None:
        connection.send_error(msg["id"], bad[0], bad[1])
        return
    connection.send_result(msg["id"], {"items": items})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/template_watch"})
@websocket_api.require_admin
@callback
def ws_template_watch(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """When templates were last true, as far as the integration has listened (tplwatch.py), and what was set aside."""
    watch = _board(hass).tplwatch
    connection.send_result(msg["id"], watch.seen() if watch else {"now": 0, "since": 0, "sensors": {}, "autos": {}, "dismissed": {}})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/template_watch_marks",
        vol.Required("marks"): vol.All({str: vol.All(str, vol.Length(max=32))}, vol.Length(max=10000)),
    }
)
@websocket_api.require_admin
@callback
def ws_template_watch_marks(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """(0.37.2, N32) The template marks the board sees now: an edited one starts its clock again."""
    watch = _board(hass).tplwatch
    if not watch:
        connection.send_error(msg["id"], "not_ready", "Not set up")
        return
    connection.send_result(msg["id"], {"reset": watch.marks(msg["marks"])})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/set_aside",
        vol.Required("key"): vol.All(str, vol.Length(min=1, max=1000)),
        # how (setaside.py): "week", "month", "meant"; left out: bring it back
        vol.Optional("level"): vol.In(LEVELS),
        vol.Optional("sig", default=""): vol.All(str, vol.Length(max=64)),
        vol.Optional("note", default=""): vol.All(str, vol.Length(max=MAX_NOTE)),
        vol.Optional("client", default=""): CLIENT,
    }
)
@websocket_api.require_admin
@callback
def ws_set_aside(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Set something found across the home aside, or bring it back. Shared by every board."""
    board = _board(hass)
    if not board.aside:
        connection.send_error(msg["id"], "not_ready", "Not set up")
        return
    if why := board.aside.put(msg["key"], msg.get("level"), msg["sig"], msg["note"]):
        connection.send_error(msg["id"], why, "That can't be set aside")
        return
    board.notify(hass, {"what": "aside", "client": msg["client"]})
    # (0.37.1b5) with Home Assistant's clock: the board puts the times on its own
    connection.send_result(msg["id"], board.aside.answer())


@websocket_api.websocket_command({vol.Required("type"): "functions_board/undeployed"})
@websocket_api.require_admin
@callback
def ws_undeployed(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """(0.39.2) What is edited on the board and not deployed yet (undeployed.py)."""
    edits = _board(hass).undeployed
    connection.send_result(msg["id"], {"items": edits.items if edits else {}})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/undeployed_set",
        vol.Required("entity_id"): cv.entity_id,
        # what it is now, or null: deployed, or discarded
        vol.Required("draft"): vol.Any(None, dict),
        # the count it was read with (null: there was none)
        vol.Required("on"): vol.Any(None, int),
        vol.Optional("client", default=""): CLIENT,
    }
)
@websocket_api.require_admin
@callback
def ws_undeployed_set(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Keep an edit that isn't deployed, or let go of it. Nothing of Home Assistant's changes."""
    board = _board(hass)
    if not board.undeployed:
        connection.send_error(msg["id"], "not_ready", "Not set up")
        return
    out = board.undeployed.put(msg["entity_id"], msg["draft"], msg["on"])
    if out["done"]:
        board.notify(hass, {"what": "undeployed", "client": msg["client"]})
    connection.send_result(msg["id"], out)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/past_events",
        vol.Required("start"): vol.Coerce(float),
        vol.Required("end"): vol.Coerce(float),
        vol.Optional("event_types", default=list): vol.All([vol.All(str, vol.Length(min=1, max=64))], vol.Length(max=100)),
        vol.Optional("automations", default=list): vol.All([vol.All(str, vol.Match(r"^automation\.[a-z0-9_]+\Z"))], vol.Length(max=500)),
        # (0.39.0b16) the entities whose changes are asked about: whose doing each was
        vol.Optional("entities", default=list): vol.All([vol.All(str, vol.Match(r"^[a-z0-9_]+\.[a-z0-9_]+\Z"))], vol.Length(max=300)),
        vol.Optional("limit", default=MAX_EVENTS): vol.All(int, vol.Range(min=1, max=MAX_EVENTS)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_past_events(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The events the recorder kept, of the kinds asked for (pastevents.py). It only reads."""
    from .tplwatch import RUNS  # noqa: PLC0415 - avoids an import cycle

    # (0.39.0) an event the integration heard itself for all of the period is its own to tell (heard.py); the recorder's
    # tables are asked only for the rest, and for when automations started
    board = _board(hass)
    heard, start, end = board.heard, msg["start"], msg["end"]
    own, whole = heard.events(msg["event_types"], start, end) if heard else ([], set())
    try:
        out = await async_past_events(hass, [t for t in msg["event_types"] if t not in whole], msg["automations"], start, end, msg["limit"])
    except NoRecorder:
        if not whole:
            connection.send_error(msg["id"], "no_recorder", "The recorder isn't set up")
            return
        out = {"events": [], "starts": [], "until": None, "unread": True, "left_out": []}
    # (0.39.0b11) up to when nothing is missing, said after all of it is together: the limit cuts what both have, and the end that
    # is gone was no part of what was said to be cut
    out["events"], short = up_to(sorted([*out["events"], *own], key=lambda e: e["t"]), msg["limit"], lambda e: e["t"])
    out["until"] = min((x for x in (out["until"], short) if x is not None), default=None)
    if out.pop("unread", False):
        # what only the recorder could have told isn't known for this period: said as left out, never as "nothing happened".
        # When automations started is in the integration's own record of runs
        out["left_out"] = sorted({*out["left_out"], *(t for t in msg["event_types"] if t not in whole)})
        watch, asked = board.tplwatch, set(msg["automations"])
        # (its runs, a hundred of each automation at most: one that ran more often than that has earlier ones nobody can tell)
        if any(len(runs) >= RUNS and runs[0][0] > start for eid, runs in (watch.early()["runs"] if watch else {}).items() if eid in asked):
            out["left_out"] = sorted({*out["left_out"], "automation_triggered"})
        out["starts"] = sorted(({"t": r[0], "id": eid, "source": "", "unattributed": True} for eid, runs in (watch.early()["runs"] if watch else {}).items() if eid in asked for r in runs if start <= r[0] <= end), key=lambda x: x["t"])
    out["heard"] = heard.between(msg["start"], msg["end"], msg["automations"]) if heard else {"items": [], "since": {}}
    out["whose"] = await async_whose(hass, msg["entities"], start, end)
    connection.send_result(msg["id"], out)


_LABEL = vol.All(str, vol.Length(min=1, max=255))
_CHECK_ROWS = vol.All(
    [{vol.Required("id"): vol.All(str, vol.Length(max=64)), vol.Required("of"): vol.All(str, vol.Length(max=64)), vol.Required("how"): vol.In(HOW), vol.Optional("why"): vol.All(str, vol.Length(max=2000)), vol.Optional("with", default=0): vol.All(int, vol.Range(min=0))}],
    vol.Length(min=1, max=100),
)
# (0.39.0b11) what those runs were given: each thing by name, with its fingerprint (None: there was none)
_GIVEN = vol.All([vol.All({vol.All(str, vol.Length(max=300)): vol.Any(None, vol.All(str, vol.Length(max=64)))}, vol.Length(max=MAX_GIVEN))], vol.Length(max=100))


@websocket_api.websocket_command({vol.Required("type"): "functions_board/log", vol.Required("label"): _LABEL})
@websocket_api.require_admin
@callback
def ws_log(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """What was changed about a function, and what its checks said (fnlog.py)."""
    log = _board(hass).log
    connection.send_result(msg["id"], log.answer(msg["label"]) if log else {"now": time.time(), "days": 0, "rows": []})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/log_change", vol.Required("label"): _LABEL, vol.Required("row"): vol.All(str, vol.Length(max=32))})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_log_change(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """One change: each piece as it was before and after. items is null when it isn't kept."""
    log = _board(hass).log
    connection.send_result(msg["id"], {"items": await log.change(msg["label"], msg["row"]) if log else None})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "functions_board/check_results",
        vol.Required("label"): _LABEL,
        vol.Required("rows"): _CHECK_ROWS,
        # (a page from before the update, still open, says neither: that is an answer nobody can hold against anything, and no error)
        vol.Optional("sets", default=list): _GIVEN,
        vol.Optional("answers", default=0): int,
        vol.Optional("rules"): vol.Any(None, vol.All(str, vol.Length(max=64))),
        vol.Optional("client"): CLIENT,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_check_results(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """How a function's checks came out in a board's sandbox (0.39.0b9): kept beside the checks, for every board, each with
    what it was run on (`of` and `rules`: the marks the board had them by; `sets`, 0.39.0b11: what each run was given, row by row by
    its place, `with`); and in the function's list of changes when it says something new. One of anything that is another now is
    left out, however late it comes: what was kept meanwhile stays."""
    if (ch := _checks_or_error(hass, connection, msg["id"])) is None:
        return
    board, label = _board(hass), msg["label"]
    async with ch.looking:
        members = board.reader.pieces(label) if board.reader else set()
        now = await board.reader.given_now({k for one in msg["sets"] for k in one} | members | ch.names(label)) if board.reader else None
        # (0.39.0b16) a board tells every run of its own, also one that came out as it is kept already: the answer says which of the kept
        # runs it is, and what the board shows goes by that. Such a telling changes nothing for the others, and they aren't told of it
        had = {cid: (r["run"], r["current"]) for cid, r in ch.said(label, now, members).items()}
        took, other = ch.ran(label, msg["rows"], msg.get("rules"), msg["sets"], msg["answers"], now, members, HA_VERSION)
        ch.looked()
        said, look = ch.said(label, now, members), ch.look()
        news = any(had.get(r["id"]) != (said[r["id"]]["run"], said[r["id"]]["current"]) for r in took if r["id"] in said)
    if took:
        names = {r["id"]: str(r.get("name") or "")[:200] for r in ch.get(label)}
        # (the list says how all of them stand, once each has been run as it is now)
        if board.log is not None and all(cid in said and said[cid]["current"] for cid in names if cid != RULES_ID):
            board.log.checks(label, {how: [{"id": cid, "name": names[cid], **({"why": r["why"]} if r.get("why") else {})} for cid, r in said.items() if r["how"] == how] for how in HOW})
        board.note_stands(label, said)
        if news:
            board.notify(hass, {"what": "results", "label": label, "client": msg.get("client", "")})
    # (known: whether anything could be compared; not while Home Assistant starts, and then what wasn't taken may be right all the same.
    # other, 0.39.0b12: what is known to be of something that is another now, which is no answer on the board that ran it either)
    connection.send_result(msg["id"], {"now": time.time(), "known": now is not None, "took": [r["id"] for r in took], "other": other, "results": said, "look": look})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/log_keep", vol.Required("days"): vol.In(LOG_DAYS)})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_log_keep(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """How long it is kept (days), for every function. 0 keeps nothing."""
    log = _board(hass).log
    if log is None:
        connection.send_error(msg["id"], "not_ready", "Not set up")
        return
    await log.keep(msg["days"])
    connection.send_result(msg["id"], {"days": log.days})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/early"})
@websocket_api.require_admin
@callback
def ws_early(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """What is not as usual about each automation, and the runs it is judged by (tplwatch.py, early.py)."""
    watch = _board(hass).tplwatch
    connection.send_result(msg["id"], watch.early() if watch else {"now": time.time(), "since": time.time(), "found": [], "failed": {}, "runs": {}})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/activity", vol.Optional("ids"): vol.All([cv.entity_id], vol.Length(max=2000))})
@websocket_api.require_admin
@callback
def ws_activity(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Each automation's days: how often it ran, failed and was stopped by a condition, and for how long it ran (days.py)."""
    watch = _board(hass).tplwatch
    connection.send_result(msg["id"], watch.activity(msg.get("ids")) if watch else {"now": time.time(), "today": "", "since": time.time(), "days": {}})


@websocket_api.websocket_command({vol.Required("type"): "functions_board/aside"})
@websocket_api.require_admin
@callback
def ws_aside(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """What was set aside across the home (setaside.py)."""
    aside = _board(hass).aside
    connection.send_result(msg["id"], aside.answer() if aside else {"now": time.time(), "items": {}})


# (0.37.1b4) the commands that change what the integration keeps (see _while_set_up)
_CHANGES = frozenset(
    (
        ws_set,
        ws_change,
        ws_set_functions,
        ws_set_layout,
        ws_nodered_keep,
        ws_set_checks,
        ws_check_results,
        ws_log_keep,
        ws_version_edit,
        ws_version_delete,
        ws_snapshot_take,
        ws_snapshot_delete,
        ws_snapshot_settings,
        ws_set_aside,
        ws_undeployed_set,
        ws_template_watch_marks,
    )
)
