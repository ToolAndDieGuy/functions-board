"""Home Assistant's actions for the board (0.38.0, step 3): make a version active, save one, take a snapshot.

They are there whether or not the entities are (the integration's options), for scripts and automations, and answer
with what they did (a response). Administrators and automations may call them, as the entities' own versions of the
same. Everything goes through the engine (switching.py) and the write gateway.

`functions_board.make_version_active` takes a function and a version by name or id, what to do with what the version
doesn't have (else the function's own setting: park, unless set otherwise on the board), only which automations are
on (as the version has them, allowed in Organize only), and a dry run that answers what it would do and changes
nothing. A switch from here is whole or refused.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv, label_registry as lr

from .const import DOMAIN, EXTRA_CHOICES, MAX_VERSION_TEXT
from .entities import asker, failed_text, snapshot

MAKE_ACTIVE = "make_version_active"
SAVE = "save_version"
SNAPSHOT = "take_snapshot"

TEXT = vol.All(cv.string, vol.Length(max=MAX_VERSION_TEXT))
MAKE_ACTIVE_SCHEMA = vol.Schema(
    {
        vol.Required("function"): cv.string,
        vol.Required("version"): cv.string,
        vol.Optional("not_in_version"): vol.In(EXTRA_CHOICES),
        vol.Optional("on_off_only", default=False): cv.boolean,
        vol.Optional("dry_run", default=False): cv.boolean,
    }
)
SAVE_SCHEMA = vol.Schema({vol.Required("function"): cv.string, vol.Required("name"): vol.All(cv.string, vol.Length(min=1, max=100)), vol.Optional("description", default=""): TEXT})
SNAPSHOT_SCHEMA = vol.Schema({vol.Optional("name", default=""): vol.All(cv.string, vol.Length(max=100)), vol.Optional("description", default=""): TEXT})


def _board(hass: HomeAssistant) -> Any:
    from . import DATA_KEY  # noqa: PLC0415 - avoids an import cycle

    board = hass.data[DATA_KEY]
    if board.removed or board.switch is None:
        raise HomeAssistantError("Functions Board isn't set up")
    return board


def function_of(hass: HomeAssistant, board: Any, asked: str) -> str:
    """A function, by its label's id or its name (any case)."""
    fns = board.reader.functions()
    if asked in fns:
        return asked
    labels = lr.async_get(hass)
    hits = [f for f in fns if (lab := labels.async_get_label(f)) is not None and lab.name.casefold() == asked.strip().casefold()]
    if len(hits) == 1:
        return hits[0]
    if hits:
        raise ServiceValidationError(f'Two functions are named "{asked}": give its label\'s id instead')
    raise ServiceValidationError(f'There is no function "{asked}"')


def version_of(board: Any, label: str, asked: str) -> dict[str, Any]:
    """A saved version of a function, by its id or its name (any case)."""
    vs = board.versions.list(label)
    if hit := next((v for v in vs if v["id"] == asked), None):
        return hit
    hits = [v for v in vs if str(v.get("name") or "").casefold() == asked.strip().casefold()]
    if len(hits) == 1:
        return hits[0]
    if hits:
        raise ServiceValidationError(f'Two versions are named "{asked}": give its id instead (the function\'s Version entity shows it as version_id)')
    raise ServiceValidationError(f'This function has no version "{asked}"')


def would(plan: dict[str, Any]) -> dict[str, list[str]]:
    """What a switch would do, by name."""
    names = plan["names"]

    def say(keys: Any) -> list[str]:
        return [str(names.get(k, k)) for k in keys]

    return {
        "write": say(plan["write"]),
        "make_again": say(plan["recreate"]),
        "put_back_in": say([*plan["rejoin"], *plan["unpark"]]),
        "turn_on": say(plan["on"]),
        "turn_off": say(plan["off"]),
        "set_values": say(plan["values"]),
        "registry_settings": say(plan["reg"]),
        "not_in_version": say(plan["added"]),
        "only_leaves": say([x["k"] for x in plan["shared"]]),
        "set_up_in_yaml": say(plan["yaml"]),
    }


async def _make_active(call: ServiceCall) -> ServiceResponse:
    hass, data = call.hass, call.data
    board = _board(hass)
    label = function_of(hass, board, data["function"])
    version = version_of(board, label, data["version"])
    if data["dry_run"]:
        await asker(hass, call.context)
        plan = await board.switch.plan(label, version["id"])
        return {
            "function": label,
            "version": version["name"],
            "would": would(plan),
            "auto_save": f'Auto-save {plan["auto_n"]}, before "{version["name"]}"' if plan.get("auto_n") else None,
            "refused": board.switch.refusal_text(plan, plan["refuse"]) if plan["refuse"] else None,
            "nodered_flows": ((plan.get("warn") or {}).get("nodered") or {}).get("flows") or [],
            "blueprints_changed": (plan.get("warn") or {}).get("blueprints") or [],
        }
    by = await asker(hass, call.context)
    res = await board.switch.apply(label, version["id"], attended=False, by=by, context=call.context, extra=data.get("not_in_version"), onoff_only=data["on_off_only"])
    if not res.get("ok"):
        raise HomeAssistantError(failed_text(res))
    return {
        "function": label,
        "version": version["name"],
        "made_active": bool(res.get("active")) or bool(res.get("onoff_only")),
        "on_off_only": bool(res.get("onoff_only")),
        "parked": [x for x in res.get("parked") or [] if isinstance(x, str)],
        "deleted": [x for x in res.get("deleted") or [] if isinstance(x, str)],
        "nodered_flows": ((res.get("warn") or {}).get("nodered") or {}).get("flows") or [],
    }


async def _save(call: ServiceCall) -> ServiceResponse:
    hass, data = call.hass, call.data
    board = _board(hass)
    label = function_of(hass, board, data["function"])
    by = await asker(hass, call.context)
    version = await board.switch.save(label, data["name"], data["description"], by)
    return {"function": label, "version_id": version["id"], "name": version["name"]}


async def _snapshot(call: ServiceCall) -> ServiceResponse:
    _board(call.hass)
    return await snapshot(call.hass, call.context, call.data["name"], call.data["description"])


def async_register(hass: HomeAssistant) -> None:
    """The actions, registered once with the integration."""
    hass.services.async_register(DOMAIN, MAKE_ACTIVE, _make_active, schema=MAKE_ACTIVE_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, SAVE, _save, schema=SAVE_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, SNAPSHOT, _snapshot, schema=SNAPSHOT_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
