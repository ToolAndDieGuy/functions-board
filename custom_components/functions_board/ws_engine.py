"""The engine's commands for the board (0.38.0): a function read as a version, saved, planned, made active, checked;
what is parked and what is kept.

The board used to read, plan and write all of this itself and only hand the integration snapshots to keep. Now it
asks: the integration reads the function (reader.py), plans and carries out (switching.py, engine.py), and every change
is made by the write gateway (gateway.py). What a person reviews is the plan these commands hand out; carrying it out
takes the plan's `sig` back, so anything changed since the review changes nothing and hands back the new plan.

Every command is an administrator's. Those that change anything are refused once the integration is deleted
(`not_set_up`), and say why in a short code the board words (`Refused.code`).
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from .const import EXTRA_CHOICES, MAX_CLIENT_LEN, MAX_LABEL_LEN, MAX_VERSION_TEXT
from . import putback
from .gateway import Refused
from .reader import Unread

LABEL = vol.All(str, vol.Length(min=1, max=MAX_LABEL_LEN))
CLIENT = vol.All(str, vol.Length(max=MAX_CLIENT_LEN))
VTEXT = vol.All(str, vol.Length(max=MAX_VERSION_TEXT))
VID = vol.All(str, vol.Match(r"^[0-9a-f]{32}$"))
ENTITY = vol.All(str, vol.Length(min=3, max=300))
CHOICES = vol.Schema({ENTITY: vol.In(EXTRA_CHOICES)})
DEVMAP = vol.Schema({vol.All(str, vol.Length(max=64)): vol.All(str, vol.Length(max=64))})
# the boxes on the asking board: what "the same layout" is judged on (a place left over from a box that is gone
# doesn't count)
KEYS = vol.All([vol.All(str, vol.Length(max=300))], vol.Length(max=5000))


def _keys(msg: dict[str, Any]) -> set[str] | None:
    return set(msg["keys"]) if "keys" in msg else None


def _board(hass: HomeAssistant) -> Any:
    from . import DATA_KEY  # noqa: PLC0415 - avoids an import cycle

    return hass.data[DATA_KEY]


def _by(connection: websocket_api.ActiveConnection) -> str:
    user = connection.user
    return user.name if user and user.name else ""


def engine_command(schema: dict[Any, Any], *, changes: bool = False) -> Any:
    """A command of the engine's: an administrator's, answered with what the handler returns, a refusal as its code.
    changes: refused once the integration is deleted."""

    def deco(func: Any) -> Any:
        @websocket_api.websocket_command(schema)
        @websocket_api.require_admin
        @websocket_api.async_response
        async def handler(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
            board = _board(hass)
            if changes and (why := board.closed):
                connection.send_error(msg["id"], "not_set_up", why)
                return
            if board.switch is None or board.versions is None:
                connection.send_error(msg["id"], "not_ready", "Versions aren't loaded")
                return
            try:
                result = await func(hass, connection, msg, board)
            except Refused as err:
                connection.send_error(msg["id"], err.code, str(err))
                return
            except Unread as err:
                # (rc4, F9) something couldn't be read: a refusal the board can show, like any other
                connection.send_error(msg["id"], "unreadable", str(err))
                return
            connection.send_result(msg["id"], result)

        return handler

    return deco


@engine_command({vol.Required("type"): "functions_board/version_now", vol.Required("label"): LABEL, vol.Optional("keys"): KEYS})
async def ws_version_now(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """The function as it is now, as a version would keep it, with its fingerprint in each format of version; and
    which saved version it is: `active` (wiring and layout the same), `wiring` (only its wiring), `made` (the one it
    was last saved as or made from), each an id or None."""
    snap = await board.switch.now(msg["label"])
    res = await board.switch.resolve(msg["label"], snap, _keys(msg))
    return {
        "snapshot": snap,
        "prints": res["prints"],
        "versions": res["versions"],
        "made": res["made"],
        "active": res["active"]["id"] if res["active"] else None,
        "wiring": res["wiring"]["id"] if res["wiring"] else None,
        "fn": board.versions.fn_of(msg["label"]),
    }


@engine_command(
    {vol.Required("type"): "functions_board/version_save", vol.Required("label"): LABEL, vol.Required("name"): vol.All(str, vol.Length(min=1, max=100)), vol.Optional("desc", default=""): VTEXT, vol.Optional("client"): CLIENT},
    changes=True,
)
async def ws_version_save(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Save the function as it is now as a new version: read by the integration, kept, and what it is made from."""
    return await board.switch.save(msg["label"], msg["name"], msg["desc"], _by(connection))


@engine_command(
    {
        vol.Required("type"): "functions_board/version_overwrite",
        vol.Required("label"): LABEL,
        vol.Required("version_id"): VID,
        vol.Optional("desc"): VTEXT,
        vol.Optional("expect_at"): vol.All(int, vol.Range(min=0)),
        vol.Optional("client"): CLIENT,
    },
    changes=True,
)
async def ws_version_overwrite(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Save the function as it is now over a version, on purpose (refused when someone saved over it since)."""
    return await board.switch.save_over(msg["label"], msg["version_id"], _by(connection), msg.get("desc"), msg.get("expect_at"))


@engine_command({vol.Required("type"): "functions_board/version_plan", vol.Required("label"): LABEL, vol.Required("version_id"): VID, vol.Optional("keys"): KEYS})
async def ws_version_plan(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """What making a version active would do, from what is there now (nothing is changed)."""
    plan = await board.switch.plan(msg["label"], msg["version_id"], keys=_keys(msg))
    return await board.switch.reviewed(msg["label"], plan)


@engine_command(
    {
        vol.Required("type"): "functions_board/version_apply",
        vol.Required("label"): LABEL,
        vol.Required("version_id"): VID,
        vol.Required("sig"): vol.All(str, vol.Length(max=64)),
        vol.Optional("choices", default=dict): CHOICES,
        vol.Optional("devmap", default=dict): DEVMAP,
        vol.Optional("keys"): KEYS,
        vol.Optional("client"): CLIENT,
    },
    changes=True,
)
async def ws_version_apply(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Make a version active, as reviewed: `sig` is the plan the person saw. Changed since: nothing is written and
    the new plan comes back ({"replanned": plan})."""
    return await board.switch.apply(
        msg["label"], msg["version_id"], sig=msg["sig"], choices=msg["choices"], devmap=msg["devmap"], attended=True, by=_by(connection), context=connection.context(msg), keys=_keys(msg)
    )


@engine_command(
    {
        vol.Required("type"): "functions_board/version_check",
        vol.Required("label"): LABEL,
        vol.Required("version_id"): VID,
        vol.Required("rows"): [dict],
        vol.Optional("skip", default=dict): dict,
        vol.Optional("devmap", default=dict): DEVMAP,
        vol.Optional("ids", default=dict): {str: str},
    }
)
async def ws_version_check(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """A result's rows looked at again, by reading only."""
    return {"rows": await board.switch.recheck(msg["label"], msg["version_id"], msg["rows"], msg["skip"], msg["devmap"], msg["ids"])}


@engine_command({vol.Required("type"): "functions_board/version_settings", vol.Required("label"): LABEL, vol.Required("extra"): vol.In(EXTRA_CHOICES), vol.Optional("client"): CLIENT}, changes=True)
async def ws_version_settings(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """What is done with what a version doesn't have, when nobody is asked: parked, taken out, or deleted."""
    if not await board.versions.set_fn(msg["label"], extra=msg["extra"]):
        raise Refused("write_failed", "The setting couldn't be written")
    board.notify(hass, {"what": "versions", "label": msg["label"], "client": msg.get("client", "")})
    return {"fn": board.versions.fn_of(msg["label"])}


@engine_command(
    {
        vol.Required("type"): "functions_board/item_delete",
        vol.Required("entity_id"): ENTITY,
        vol.Required("cause"): vol.In(("item", "function", "version_delete")),
        vol.Optional("label"): LABEL,
        vol.Optional("client"): CLIENT,
    },
    changes=True,
)
async def ws_item_delete(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """(0.38.0, step 2) Delete an automation, script, scene or helper, a copy kept first: the board's Delete, whose
    Undo makes it again from the copy (kept_restore). `cause`: one item, with its function, or with a saved version."""
    return await board.switch.delete_item(msg["entity_id"], cause=msg["cause"], label=msg.get("label"), by=_by(connection))


# ---- (0.38.0, step 2) Snapshots' Put back on the engine (putback.py): planned, carried out and looked at again by the
# integration; the board shows the steps and sends back the ones ticked, each with the fingerprint it was shown

SNAP_ID = vol.All(str, vol.Length(min=1, max=64))
TICKS = vol.All({vol.All(str, vol.Length(min=1, max=400)): vol.All(str, vol.Length(max=64))}, vol.Length(max=20000))


@engine_command({vol.Required("type"): "functions_board/snapshot_plan", vol.Required("snapshot_id"): SNAP_ID})
async def ws_snapshot_plan(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """The steps from now to a snapshot, in words the board shows: what changed since, what's gone, what was added
    since, what to look at yourself. Reads only."""
    return {"steps": putback.public(await board.putback.plan(msg["snapshot_id"]))}


@engine_command(
    {vol.Required("type"): "functions_board/snapshot_apply", vol.Required("snapshot_id"): SNAP_ID, vol.Required("ticks"): TICKS, vol.Optional("client"): CLIENT},
    changes=True,
)
async def ws_snapshot_apply(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Put back the ticked steps, as looked over. One changed since: nothing is written, and the plan now comes back
    ({"stale": [names], "steps": …})."""
    return await board.putback.apply(msg["snapshot_id"], msg["ticks"], by=_by(connection))


@engine_command({vol.Required("type"): "functions_board/snapshot_check", vol.Required("snapshot_id"): SNAP_ID, vol.Required("rows"): [dict]})
async def ws_snapshot_check(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """A put-back's result looked at again, by reading only."""
    return {"rows": await board.putback.recheck(msg["snapshot_id"], msg["rows"])}


@engine_command({vol.Required("type"): "functions_board/parked", vol.Optional("label"): LABEL})
async def ws_parked(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Every parked piece (of one function, or of all): which versions hold it, and whether it is running anyway."""
    return {"parked": await board.switch.parked(msg.get("label")), "parking": board.versions.parking()}


@engine_command({vol.Required("type"): "functions_board/parked_back", vol.Required("label"): LABEL, vol.Required("entity_id"): ENTITY, vol.Optional("client"): CLIENT}, changes=True)
async def ws_parked_back(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Put a parked piece back in its function."""
    await board.switch.unpark(msg["label"], msg["entity_id"])
    return {"ok": True}


@engine_command({vol.Required("type"): "functions_board/parked_delete", vol.Required("label"): LABEL, vol.Required("entity_id"): ENTITY, vol.Optional("client"): CLIENT}, changes=True)
async def ws_parked_delete(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Delete a parked piece from Home Assistant, a copy of it kept first."""
    out = await board.switch.delete_parked(msg["label"], msg["entity_id"], by=_by(connection))
    board.notify(hass, {"what": "parking", "label": msg["label"], "client": msg.get("client", "")})
    return out


@engine_command(
    {vol.Required("type"): "functions_board/log_remake", vol.Required("label"): LABEL, vol.Required("row"): vol.All(str, vol.Length(max=32)), vol.Required("entity_id"): ENTITY, vol.Optional("client"): CLIENT},
    changes=True,
)
async def ws_log_remake(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """(0.39.0) A piece deleted outside the board, made again from what the function's change log kept of it."""
    return await board.switch.remake_logged(msg["label"], msg["row"], msg["entity_id"], by=_by(connection))


@engine_command({vol.Required("type"): "functions_board/kept", vol.Optional("label"): LABEL})
async def ws_kept(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """What the engine deleted and kept: the list, and how much room is left."""
    return {"kept": board.switch.copies(msg.get("label")), "room": board.kept.room()}


@engine_command({vol.Required("type"): "functions_board/kept_get", vol.Required("kept_id"): VID})
async def ws_kept_get(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """One kept copy, whole."""
    if (rec := board.kept.get(msg["kept_id"])) is None:
        raise Refused("not_found", "No such copy")
    return rec


@engine_command({vol.Required("type"): "functions_board/kept_drop", vol.Required("kept_id"): VID, vol.Optional("client"): CLIENT}, changes=True)
async def ws_kept_drop(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Throw a kept copy away, for good."""
    if not await board.kept.drop(msg["kept_id"]):
        raise Refused("not_found", "No such copy")
    board.notify(hass, {"what": "kept", "client": msg.get("client", "")})
    return {"ok": True}


# labels and categories made again under new ids: {old id: new id}
IDS = vol.All({vol.All(str, vol.Length(max=255)): vol.All(str, vol.Length(max=255))}, vol.Length(max=200))


@engine_command({vol.Required("type"): "functions_board/kept_restore", vol.Required("kept_id"): VID, vol.Optional("ids", default=dict): IDS, vol.Optional("client"): CLIENT}, changes=True)
async def ws_kept_restore(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Make again what was deleted, from its kept copy: its config or settings, its registry settings and labels, its
    value, and (an automation) whether it was on. `ids`: labels and categories made again under new ids since."""
    out = await board.switch.restore_kept(msg["kept_id"], by=_by(connection), context=connection.context(msg), ids=msg["ids"])
    board.notify(hass, {"what": "kept", "client": msg.get("client", "")})
    return out


@engine_command({vol.Required("type"): "functions_board/yaml_copy", vol.Optional("label"): LABEL, vol.Required("entity_id"): ENTITY, vol.Optional("client"): CLIENT}, changes=True)
async def ws_yaml_copy(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Keep a copy of an automation or a script set up in YAML, to move it into Home Assistant's own storage: nothing
    in Home Assistant is changed (the person takes it out of their YAML; functions_board/kept_restore then makes it
    again from the copy, under the same id)."""
    return await board.switch.yaml_copy(msg.get("label"), msg["entity_id"], by=_by(connection))


OP = vol.All(str, vol.Length(min=1, max=64))


@engine_command(
    {
        vol.Required("type"): "functions_board/fn_onoff",
        vol.Required("label"): LABEL,
        vol.Required("what"): vol.In(("pause", "resume", "all", "version")),
        vol.Optional("version_id"): VID,
        vol.Optional("client"): CLIENT,
    },
    changes=True,
)
async def ws_fn_onoff(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """(rc7) The board's Pause, Resume, all on and "as a version has them", by the engine; what it did is kept so the
    board's Undo can ask for it to be taken back."""
    return await board.switch.board_onoff(msg["label"], msg["what"], vid=msg.get("version_id"), by=_by(connection), context=connection.context(msg))


@engine_command({vol.Required("type"): "functions_board/fn_onoff_check", vol.Required("op"): OP, vol.Required("dir"): vol.In(("undo", "redo"))})
async def ws_fn_onoff_check(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Whether everything an operation switched is still as it left it (undo) or found it (redo). Nothing changes."""
    return board.switch.board_onoff_check(msg["op"], msg["dir"])


@engine_command({vol.Required("type"): "functions_board/fn_onoff_back", vol.Required("op"): OP, vol.Required("dir"): vol.In(("undo", "redo"))}, changes=True)
async def ws_fn_onoff_back(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """An operation taken back, or done again: only what is still as it left it, each the same automation."""
    return await board.switch.board_onoff_back(msg["op"], msg["dir"], by=_by(connection), context=connection.context(msg))


# ---- (0.39.0b9) functions merged into one of them (merging.py)
FUNCTIONS = vol.All([LABEL], vol.Length(min=1, max=100))
WAY = vol.In(("undo", "redo"))


@engine_command({vol.Required("type"): "functions_board/fn_merge_plan", vol.Required("into"): LABEL, vol.Required("from"): FUNCTIONS})
async def ws_fn_merge_plan(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """What merging these functions into one comes to: what comes, what can't, what doesn't fit, what stands in the way."""
    return await board.switch.merge_plan(msg["into"], msg["from"])


@engine_command({vol.Required("type"): "functions_board/fn_merge", vol.Required("into"): LABEL, vol.Required("from"): FUNCTIONS, vol.Required("sig"): vol.All(str, vol.Length(max=64)), vol.Optional("client"): CLIENT}, changes=True)
async def ws_fn_merge(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Merge them as reviewed (the plan's sig). Anything another since: nothing changed, and the plan as it is now."""
    return await board.switch.merge(msg["into"], msg["from"], msg["sig"], by=_by(connection), context=connection.context(msg))


@engine_command({vol.Required("type"): "functions_board/fn_merge_check", vol.Required("op"): OP, vol.Required("dir"): WAY})
async def ws_fn_merge_check(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """Whether everything is still as a merge left it (undo), or as its Undo did (redo). Nothing changes."""
    return board.switch.merge_check(msg["op"], msg["dir"])


@engine_command({vol.Required("type"): "functions_board/fn_merge_back", vol.Required("op"): OP, vol.Required("dir"): WAY, vol.Optional("force"): bool}, changes=True)
async def ws_fn_merge_back(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """A merge taken back, or made again."""
    return await board.switch.merge_back(msg["op"], msg["dir"], force=msg.get("force", False), by=_by(connection), context=connection.context(msg))


@engine_command({vol.Required("type"): "functions_board/pause_state"})
async def ws_pause_state(hass: HomeAssistant, connection: Any, msg: dict[str, Any], board: Any) -> dict[str, Any]:
    """(rc11) Every function's pause, as the integration keeps it (pause.py): whether it is paused, who holds it (by
    key and in words), what waits for its Resume, and for each automation the paused functions that hold it. The
    board asks again when told that it changed ({what: "pause"})."""
    state = board.pause.state()
    return {"functions": {f: {**v, "held_by": board.switch.hold_names(v["holds"])} for f, v in state.items()}}


COMMANDS = (
    ws_pause_state,
    ws_fn_onoff,
    ws_fn_onoff_check,
    ws_fn_onoff_back,
    ws_fn_merge_plan,
    ws_fn_merge,
    ws_fn_merge_check,
    ws_fn_merge_back,
    ws_version_now,
    ws_version_save,
    ws_version_overwrite,
    ws_version_plan,
    ws_version_apply,
    ws_version_check,
    ws_version_settings,
    ws_parked,
    ws_parked_back,
    ws_parked_delete,
    ws_kept,
    ws_kept_get,
    ws_kept_drop,
    ws_kept_restore,
    ws_yaml_copy,
    ws_item_delete,
    ws_log_remake,
    ws_snapshot_plan,
    ws_snapshot_apply,
    ws_snapshot_check,
)


def async_register(hass: HomeAssistant) -> None:
    """Register the engine's commands."""
    for handler in COMMANDS:
        websocket_api.async_register_command(hass, handler)

