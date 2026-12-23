"""Snapshots handed to the versions store as a board handed them before 0.38.0 (test scaffolding).

Until 0.38.0 a board made a version's snapshot and sent it with functions_board/version_save, version_overwrite and
version_active, so the store's own tests (test_versions.py, test_upgrade.py, test_remove.py, test_websocket.py,
test_privacy.py) feed it snapshots of their own making through those commands. The integration reads a function
itself now and those commands take no snapshot. The store's rules are the same, and so are its tests: here the three
commands take a snapshot again, in the tests only, and hand it to the store's own methods exactly as the removed
handlers did. A message without a snapshot goes to the integration's real command.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from custom_components.functions_board import DATA_KEY, ws_engine
from custom_components.functions_board.versions import meta

TEXT = {
    "invalid_format": "The snapshot isn't in a form versions keep",
    "too_large": "A snapshot can be at most 2.5 MB",
    "too_many": "A function can keep at most 30 saved versions (automatic saves aside): delete one, or save over one",
    "full": "Versions can take at most 20 MB in all",
    "write_failed": "The version couldn't be written to the disk, so it isn't kept",
    "not_found": "No such version",
    "stale": "Someone saved over this version since you opened it: nothing was written over theirs",
}


def _by(connection: websocket_api.ActiveConnection) -> str:
    return connection.user.name if connection.user and connection.user.name else ""


def _refused(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> bool:
    if hass.data[DATA_KEY].removed:
        connection.send_error(msg["id"], "not_set_up", "Functions Board isn't set up")
        return True
    return False


ANY = object
@websocket_api.websocket_command(
    {vol.Required("type"): "functions_board/version_save", vol.Required("label"): str, vol.Required("name"): vol.All(str, vol.Length(min=1, max=100)),
     vol.Optional("desc"): vol.All(str, vol.Length(max=2000)), vol.Optional("snapshot"): ANY, vol.Optional("auto"): bool, vol.Optional("print"): vol.All(str, vol.Length(max=64)), vol.Optional("client"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def save(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """A snapshot of a test's own making kept as a new version; with none, the integration's own save."""
    if "snapshot" not in msg:
        await ws_engine.ws_version_save(hass, connection, {"desc": "", **msg})
        return
    if _refused(hass, connection, msg):
        return
    if not isinstance(msg["snapshot"], dict):
        connection.send_error(msg["id"], "invalid_format", "not a valid option at 'snapshot': a snapshot is an object")
        return
    auto = bool(msg.get("auto", False))
    version, problem = await hass.data[DATA_KEY].versions.add(msg["label"], msg["name"], msg.get("desc", ""), _by(connection), msg["snapshot"], auto, msg.get("print", ""), make_active=not auto)
    if problem or version is None:
        connection.send_error(msg["id"], problem or "failed", TEXT.get(problem or "", "Not saved"))
        return
    hass.data[DATA_KEY].notify(hass, {"what": "versions", "label": msg["label"], "client": msg.get("client", "")})
    connection.send_result(msg["id"], meta(version))


@websocket_api.websocket_command(
    {vol.Required("type"): "functions_board/version_overwrite", vol.Required("label"): str, vol.Required("version_id"): vol.Match(r"^[0-9a-f]{32}$"),
     vol.Optional("desc"): vol.All(str, vol.Length(max=2000)), vol.Optional("snapshot"): ANY, vol.Optional("print"): vol.All(str, vol.Length(max=64)), vol.Optional("expect_at"): int, vol.Optional("client"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def overwrite(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """A snapshot of a test's own making saved over a version; with none, the integration's own Save over."""
    if "snapshot" not in msg:
        await ws_engine.ws_version_overwrite(hass, connection, msg)
        return
    if _refused(hass, connection, msg):
        return
    v, problem = await hass.data[DATA_KEY].versions.overwrite(msg["label"], msg["version_id"], _by(connection), msg["snapshot"], msg.get("print", ""), desc=msg.get("desc"), expect_at=msg.get("expect_at"), active=True)
    if problem or v is None:
        connection.send_error(msg["id"], problem or "failed", TEXT.get(problem or "", "Not saved"))
        return
    hass.data[DATA_KEY].notify(hass, {"what": "versions", "label": msg["label"], "client": msg.get("client", "")})
    connection.send_result(msg["id"], {**meta(v), **({"pending": True} if v.get("pending") else {})})


@websocket_api.websocket_command(
    {vol.Required("type"): "functions_board/version_active", vol.Required("label"): str, vol.Optional("version_id"): vol.Any(None, vol.Match(r"^[0-9a-f]{32}$")), vol.Optional("print"): vol.All(str, vol.Length(max=64)), vol.Optional("client"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def active(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Which version the function was last made from, noted as the engine notes it after a switch."""
    if _refused(hass, connection, msg):
        return
    ok = await hass.data[DATA_KEY].versions.set_active(msg["label"], msg.get("version_id"), msg.get("print", ""))
    if ok is None:
        connection.send_error(msg["id"], "write_failed", "It couldn't be written to the disk")
        return
    if not ok:
        connection.send_error(msg["id"], "not_found", "No such version")
        return
    hass.data[DATA_KEY].notify(hass, {"what": "versions", "label": msg["label"], "client": msg.get("client", "")})
    connection.send_result(msg["id"])


def register(hass: HomeAssistant) -> None:
    """The three commands, over the integration's own of the same names."""
    for handler in (save, overwrite, active):
        websocket_api.async_register_command(hass, handler)
