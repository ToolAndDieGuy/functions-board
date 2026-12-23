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

import re
from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv, label_registry as lr

from .const import DOMAIN, EXTRA_CHOICES, MAX_VERSION_TEXT
from .entities import FN_PREFIX, asker, failed_text, go_back_function, pause_function, snapshot

MAKE_ACTIVE = "make_version_active"
SAVE = "save_version"
SNAPSHOT = "take_snapshot"
PAUSE = "pause"
RESUME = "resume"
GO_BACK = "go_back"

TEXT = vol.All(cv.string, vol.Length(max=MAX_VERSION_TEXT))
TARGET_KEYS = ("entity_id", "device_id", "area_id", "floor_id", "label_id")
MAKE_ACTIVE_SCHEMA = vol.Schema(
    {
        # (rc22) the function: the form's target (its Version entity, whose options the form lists as the versions
        # to choose from; or its device), or as ever its label's id or its name
        vol.Optional("function"): cv.string,
        **{vol.Optional(k): vol.All(cv.ensure_list, [cv.string]) for k in TARGET_KEYS},
        vol.Required("version"): cv.string,
        # ("as_set", the form's own first choice: the function's own setting, as when it is left out)
        vol.Optional("not_in_version"): vol.In((*EXTRA_CHOICES, "as_set")),
        vol.Optional("on_off_only", default=False): cv.boolean,
        vol.Optional("dry_run", default=False): cv.boolean,
    }
)
SAVE_SCHEMA = vol.Schema({vol.Optional("function"): cv.string, **{vol.Optional(k): vol.All(cv.ensure_list, [cv.string]) for k in TARGET_KEYS}, vol.Required("name"): vol.All(cv.string, vol.Length(min=1, max=100)), vol.Optional("description", default=""): TEXT})
# (rc8, R7-06) Pause and Resume take who holds the pause: an automation's own id (the blueprints give theirs)
HOLD_SCHEMA = vol.Schema({vol.Optional("function"): cv.string, **{vol.Optional(k): vol.All(cv.ensure_list, [cv.string]) for k in TARGET_KEYS}, vol.Optional("hold"): vol.All(cv.string, vol.Length(min=1, max=200), vol.Match(r"^[^@]", msg="A hold can't start with @"))})
GO_BACK_SCHEMA = vol.Schema({vol.Optional("function"): cv.string, **{vol.Optional(k): vol.All(cv.ensure_list, [cv.string]) for k in TARGET_KEYS}, vol.Optional("dry_run", default=False): cv.boolean})
SNAPSHOT_SCHEMA = vol.Schema({vol.Optional("name", default=""): vol.All(cv.string, vol.Length(max=100)), vol.Optional("description", default=""): TEXT})


def _board(hass: HomeAssistant) -> Any:
    from . import DATA_KEY  # noqa: PLC0415 - avoids an import cycle

    board = hass.data[DATA_KEY]
    if why := board.closed or (None if board.switch is not None else "Functions Board isn't set up"):
        raise HomeAssistantError(why)
    return board


ID_SHAPE = re.compile(r"[a-z0-9_]+")
VERSION_ID_SHAPE = re.compile(r"[0-9a-f]{32}")


def function_of(hass: HomeAssistant, board: Any, asked: str, *, also: list[str] | None = None) -> str:
    """A function, by its label's id or its name (any case). In this order: (rc8, R7-01) a label's id is that label
    and nothing else, a function on the board or refused (the label picker, the actions' and the blueprints', gives
    ids, and a function hidden from the board keeps its label); (rc9, R8-03) text written as an id is (lowercase
    letters, digits and underscores) is only ever an id, so a label deleted since is refused too, never read as the
    name of another function named after it; any other text is a name, of one function on the board.
    also (rc14): labels taken for functions besides: Resume takes one hidden from the board while it is paused."""
    labels = lr.async_get(hass)
    # (rc13, an audit: A10) a label deleted in Home Assistant stays on the board's list until a board is opened: it is no
    # function any more (a version of it was saved, empty, and one made active changed configs before it failed)
    fns = [f for f in dict.fromkeys([*board.reader.functions(), *(also or [])]) if labels.async_get_label(f) is not None]
    want = asked.strip()
    if want in fns:
        return want
    if (lab := labels.async_get_label(want)) is not None:
        raise ServiceValidationError(f'The label "{lab.name}" (id {want}) isn\'t a function on the board: nothing was changed')
    named = [f for f in fns if (lab := labels.async_get_label(f)) is not None and lab.name.strip().casefold() == want.casefold()]
    if ID_SHAPE.fullmatch(want):
        hint = f' The function named "{name_of(labels, named[0])}" has the id {named[0]}.' if named else ""
        raise ServiceValidationError(f'No function has the label id "{want}" (it may have been deleted): nothing was changed.{hint}')
    hits = named
    if len(hits) == 1:
        return hits[0]
    if hits:
        said = ", ".join(f'{name_of(labels, f)} (id {f})' for f in hits)
        raise ServiceValidationError(f'"{asked}" could be more than one function: {said}. Give the id of the one you mean')
    raise ServiceValidationError(f'There is no function "{asked}"')


def on_and_off(board: Any, label: str, w: dict[str, Any], ons: dict[str, bool], again: list[dict[str, Any]] | None = None, called: dict[str, str] | None = None, finishes: list[str] | None = None) -> dict[str, Any]:
    """(rc11) A dry run's on and off, from the plan the switch is carried out with (pause.preview): what would be
    turned on and off now, what would wait for this function's Resume, and what another function's pause holds.
    ons: {entity id as it is now: on}; again: what would be made again (nothing is there yet: switching.would_decide).
    called (rc16): what to call each, by its entity id now: one of two of a name has its entity id beside it."""
    pv = board.pause.preview(label, ons, attended=False, finishes=finishes or ())

    def name(x: str) -> str:
        return (called or {}).get(x) or board.reader.name_of(x)

    far = pv["elsewhere"]
    new = again or []
    wait = [x for x in new if x["on"] and label in x["held_by"]]
    away = [x for x in new if x["on"] and x["held_by"] and label not in x["held_by"]]
    out = {
        **w,
        "turn_on": [name(x) for x in pv["turn_on"]] + [x["name"] for x in new if x["on"] and not x["held_by"]],
        "turn_off": [name(x) for x in pv["turn_off"]] + [x["name"] for x in new if not x["on"]],
        "held_elsewhere": [{"name": name(x), "entity_id": x, "function": board.reader.name_of_label(f)} for x, f in far.items()]
        + [{"name": x["name"], "entity_id": x["entity_id"], "function": board.reader.name_of_label(x["held_by"][0])} for x in away],
    }
    if pv["paused_by"]:
        mine = [x for x in pv["waits"] if x not in far]
        out.update(wait_for_resume=[name(x) for x in mine] + [x["name"] for x in wait], wait_for_resume_ids=[*mine, *(x["entity_id"] for x in wait)], paused_by=board.switch.hold_names(pv["paused_by"]))
    return out


def name_of(labels: Any, label: str) -> str:
    lab = labels.async_get_label(label)
    return lab.name if lab is not None else label


def version_of(board: Any, label: str, asked: str) -> dict[str, Any]:
    """A saved version of a function, by its id or its name (any case). (rc8) A version's id is that version,
    whatever another is named; (rc9, R8-03) text written as a version id is is only ever an id, so one deleted is
    refused, never taken for a version named so."""
    vs = board.versions.list(label)
    want = asked.strip()
    if (one := next((v for v in vs if v["id"] == want), None)) is not None:
        return one
    if VERSION_ID_SHAPE.fullmatch(want.lower()):
        raise ServiceValidationError(f'This function has no version with the id "{want}" (it may have been deleted): nothing was changed')
    hits = [v for v in vs if str(v.get("name") or "").strip().casefold() == want.casefold()]
    if len(hits) == 1:
        return hits[0]
    if hits:
        raise ServiceValidationError(f'Two versions are named "{asked}": give its id instead (the function\'s Version entity shows it as version_id)')
    raise ServiceValidationError(f'This function has no version "{asked}"')


def _eid(x: Any) -> str | None:
    """What the engine says it parked or deleted, as an entity id."""
    k = x.get("k") if isinstance(x, dict) else x
    return k if isinstance(k, str) and "." in k and not k.startswith("device:") else None


WOULD_KEYS = ("write", "make_again", "put_back_in", "turn_on", "wait_for_resume", "turn_off", "set_values", "registry_settings", "not_in_version", "park", "take_out", "delete", "only_leaves", "set_up_in_yaml", "on_for_a_moment")


def would(plan: dict[str, Any], called: dict[str, str], extra: str | None = None, brief: list[str] | None = None) -> dict[str, Any]:
    """What a switch would do, by name. What the version doesn't have is split as it would be carried out (rc2,
    R13): by the choice asked (else the function's own), what can't come back whole from a copy parked instead of
    deleted, what isn't an automation, script, scene or helper only leaving, and what is shared only leaving.
    called: what to call each piece; brief (rc15): what the version has off and comes on first for a moment, or may."""

    def say(keys: Any) -> list[str]:
        return [called.get(k) or str(plan["names"].get(k, k)) for k in keys]

    default = extra if extra in EXTRA_CHOICES else plan["extra_default"]
    split: dict[str, list[str]] = {"park": [], "leave": [], "delete": []}
    for k in plan["added"]:
        act = default if plan["kinds"].get(k) == "logic" else "leave"
        if act == "delete" and "delete" not in (plan["allowed"].get(k) or ()):
            act = "park"
        split[act].append(k)
    return {
        "write": say(plan["write"]),
        "make_again": say(plan["recreate"]),
        "put_back_in": say([*plan["rejoin"], *plan["unpark"]]),
        "turn_on": say(plan["on"]),
        "wait_for_resume": [],
        "turn_off": say(plan["off"]),
        "set_values": say(plan["values"]),
        "registry_settings": say(plan["reg"]),
        "not_in_version": say(plan["added"]),
        "park": say(split["park"]),
        "take_out": say(split["leave"]),
        "delete": say(split["delete"]),
        "only_leaves": say([x["k"] for x in plan["shared"]]),
        "set_up_in_yaml": say(plan["yaml"]),
        # (rc15) their own config says to come on whenever Home Assistant loads them, and this has it loaded
        "on_for_a_moment": brief or [],
    }


async def _make_active(call: ServiceCall) -> ServiceResponse:
    hass, data = call.hass, call.data
    board = _board(hass)
    # (rc4) asked while Home Assistant starts (an automation triggered by its start): once it has started
    await board.switch.started()
    await asker(hass, call.context)  # (rc13, an audit: M14) who may, before anything is said of what there is
    label, picked = asked_function(hass, board, data)
    version = None
    if picked:
        # what the form lists is the Version entity's options: each is the version it stands for there (of two kept
        # under one name, the one whose id's start it shows)
        view = board.hub.views.get(label) if board.hub is not None else None
        vid = (view.options if view is not None else {}).get(data["version"].strip())
        version = next((v for v in board.versions.list(label) if v["id"] == vid), None) if vid else None
    return await _switch_to(call, board, label, version or version_of(board, label, data["version"]), data)


def asked_function(hass: HomeAssistant, board: Any, data: Any, *, also: list[str] | None = None) -> tuple[str, bool]:
    """(rc23) The function an action is for, and whether it was picked as the action's target (one of its entities, or
    its device) or given as `function` (its label's id, or its name). Every action that takes a function reads it here."""
    label = targeted(hass, board, data, also)
    if label is None:
        if not data.get("function"):
            raise ServiceValidationError("Which function? Pick one of its entities (or its device), or give the function")
        return function_of(hass, board, data["function"], also=also), False
    if data.get("function") and function_of(hass, board, data["function"], also=also) != label:
        raise ServiceValidationError("The function given and the one picked are two different functions: give one of them")
    return label, True


def targeted(hass: HomeAssistant, board: Any, data: Any, also: list[str] | None = None) -> str | None:
    """(rc22) The function an action's target stands for: a function's own entity (its Version, or any other of its
    device's) or its device. None: no target. Anything else (an area, a label, two functions, something that isn't a
    function's) is refused: a version is one function's."""
    from homeassistant.helpers import device_registry as dr, entity_registry as er  # noqa: PLC0415

    if not any(data.get(k) for k in TARGET_KEYS):
        return None
    if any(data.get(k) for k in ("area_id", "floor_id", "label_id")):
        raise ServiceValidationError("Pick one function's Version entity (or its device), not an area, a floor or a label")
    ents, devs, found = er.async_get(hass), dr.async_get(hass), set()
    for eid in data.get("entity_id") or []:
        e = ents.async_get(eid)
        dev = devs.async_get(e.device_id) if e is not None and e.platform == DOMAIN and e.device_id else None
        found.add(_fn_of_device(dev))
    for did in data.get("device_id") or []:
        found.add(_fn_of_device(devs.async_get(did)))
    if None in found or len(found) != 1:
        raise ServiceValidationError("Pick one function's Version entity (or its device): what was picked isn't one function's")
    label = found.pop()
    if label not in board.reader.functions() and label not in (also or ()):
        raise ServiceValidationError("That function isn't on the board any more: nothing was changed")
    return label


def _fn_of_device(dev: Any) -> str | None:
    for dom, ident in (dev.identifiers if dev is not None else ()):
        if dom == DOMAIN and ident.startswith(FN_PREFIX):
            return ident[len(FN_PREFIX):]
    return None


async def _switch_to(call: ServiceCall, board: Any, label: str, version: dict[str, Any], data: Any) -> dict[str, Any]:
    """A version made active, or what that would do (dry_run): make_version_active's, and go_back's dry run."""
    hass = call.hass
    # (rc5, A1) which function and which version it took the words for, by id and by name, in every answer
    which = {"function": label, "function_name": name_of(lr.async_get(hass), label), "version": version["name"], "version_id": version["id"]}
    if data["dry_run"]:
        # (rc4, D08) who asks, as the switch itself would be told: a kept copy holds their name, so its size does too
        by = await asker(hass, call.context)
        if data["on_off_only"]:
            # (rc2, R13) what on and off only would do: the same selection it is carried out with
            sel = await board.switch.onoff_plan(label, version["id"])
            # (rc16: those it leaves alone count for which names are two's)
            called = board.switch.callings({**{x: board.reader.name_of(x) for x in sel["want"]}, **{x["k"]: x["name"] for x in sel["skipped"] if x["at"] not in sel["want"]}})
            names = lambda ids: [called[x] for x in ids]  # noqa: E731
            return {
                **which,
                # (the same shape as a whole switch's: nothing written, parked or deleted)
                "would": on_and_off(board, label, {**{k: [] for k in WOULD_KEYS}, "turn_on": names(sel["on"]), "turn_off": names(sel["off"]),
                                         "left_alone": [{"name": called.get(x["at"]) or called.get(x["k"]) or x["name"], "why": x["why"]} for x in sel["skipped"]]}, dict(sel["want"]), None, called),
                "auto_save": None,
                "refused": None,
            }
        plan = await board.switch.plan(label, version["id"])
        # (rc3, C08) what the switch itself would refuse for besides the plan's own: the mode, and room for the
        # automatic save and for the copies of what it would delete
        no = await board.switch.preflight(label, plan, extra=data.get("not_in_version"), by=by, attended=False)
        ons, again, finishes = await board.switch.would_decide(label, plan)
        brief = (await board.switch.load_risks(label, plan, False))["brief"]
        called = board.switch.callings(plan["names"], plan.get("moved"))
        refused = [board.switch.refusal_text(plan, plan["refuse"])] if plan["refuse"] else []
        if no is not None:
            refused.append(str(no))
        return {
            **which,
            "would": on_and_off(board, label, would(plan, called, data.get("not_in_version"), brief), ons, again, called, finishes),
            "auto_save": f'Auto-save {plan["auto_n"]}, before "{version["name"]}"' if plan.get("auto_n") else None,
            "refused": "; ".join(refused) or None,
            "nodered_flows": ((plan.get("warn") or {}).get("nodered") or {}).get("flows") or [],
            "blueprints_changed": (plan.get("warn") or {}).get("blueprints") or [],
        }
    by = await asker(hass, call.context)
    res = await board.switch.apply(label, version["id"], attended=False, by=by, context=call.context, extra=data.get("not_in_version"), onoff_only=data["on_off_only"])
    if not res.get("ok"):
        raise HomeAssistantError(failed_text(res))
    return {
        **which,
        # (rc2, R03) only a whole switch makes a version active; on and off only says what it switched and left
        "made_active": bool(res.get("active")),
        "on_off_only": bool(res.get("onoff_only")),
        **_waits(board, label, res),
        "left_alone": [{"name": x["name"], "why": x["why"]} for x in res.get("skipped") or []],
        "warning": res.get("warning"),
        # (rc2, R14) by entity id: the engine's own rows carry more (a name, the kept copy) for the board
        "parked": [_eid(x) for x in res.get("parked") or [] if _eid(x)],
        "deleted": [_eid(x) for x in res.get("deleted") or [] if _eid(x)],
        "nodered_flows": ((res.get("warn") or {}).get("nodered") or {}).get("flows") or [],
    }


async def _save(call: ServiceCall) -> ServiceResponse:
    hass, data = call.hass, call.data
    board = _board(hass)
    await board.switch.started()
    by = await asker(hass, call.context)
    label, _ = asked_function(hass, board, data)
    # (rc4) a name a version of this function has already is refused here: an automation that makes a version active
    # by its name would find two, and the Version entity's option for the first would mean the other once it is deleted
    if any(str(v.get("name") or "").casefold() == data["name"].strip().casefold() for v in board.versions.list(label)):
        raise ServiceValidationError(f'This function has a version named "{data["name"]}" already: give this one another name, or delete that one first')
    version = await board.switch.save(label, data["name"], data["description"], by)
    return {"function": label, "function_name": name_of(lr.async_get(hass), label), "version_id": version["id"], "name": version["name"]}


async def _snapshot(call: ServiceCall) -> ServiceResponse:
    await _board(call.hass).switch.started()
    return await snapshot(call.hass, call.context, call.data["name"], call.data["description"])


def _which(hass: HomeAssistant, label: str) -> dict[str, Any]:
    return {"function": label, "function_name": name_of(lr.async_get(hass), label)}


async def _pause(call: ServiceCall) -> ServiceResponse:
    """The board's Pause, as the Pause switch turned on (and with the entities turned off too)."""
    board = _board(call.hass)
    label, _ = asked_function(call.hass, board, call.data)
    res = await pause_function(call.hass, board, label, True, call.context, call.data.get("hold"))
    return {**_which(call.hass, label), "turned_off": res["done"], "paused": res["held"], "paused_count": len(res["held"]), "held_by": res["held_by"], "let_go": res["let_go"]}


async def _resume(call: ServiceCall) -> ServiceResponse:
    """The board's Resume: what Pause holds is turned back on. With nothing held, nothing happens."""
    board = _board(call.hass)
    # (rc14) one hidden from the board since it was paused too: its hold goes on, so it can be let go of
    label, _ = asked_function(call.hass, board, call.data, also=board.pause.held())
    res = await pause_function(call.hass, board, label, False, call.context, call.data.get("hold"))
    return {**_which(call.hass, label), "turned_on": res["done"], "still_paused": [*res["held"], *res["waiting"]], "paused_count": len(res["held"]), "held_by": res["held_by"], "let_go": res["let_go"]}


async def _go_back(call: ServiceCall) -> ServiceResponse:
    """What the function was before its last switch, made active again, as the Go back button; or what that would do."""
    hass, data = call.hass, call.data
    board = _board(hass)
    await board.switch.started()
    await asker(hass, call.context)  # (who may, before anything is said of the function)
    label, _ = asked_function(hass, board, data)
    prev = board.versions.fn_of(label).get("prev")
    version = next((v for v in board.versions.list(label) if v["id"] == prev), None) if prev else None
    if version is None:
        raise ServiceValidationError("There is nothing to go back to: no version was made active here yet, or the one before it was deleted")
    if data["dry_run"]:
        return await _switch_to(call, board, label, version, {"dry_run": True, "on_off_only": False})
    res = await go_back_function(hass, board, label, call.context)
    return {
        **_which(hass, label), "version": version["name"], "version_id": version["id"],
        "made_active": bool(res.get("active")),
        **_waits(board, label, res),
        "parked": [_eid(x) for x in res.get("parked") or [] if _eid(x)],
        "deleted": [_eid(x) for x in res.get("deleted") or [] if _eid(x)],
        "nodered_flows": ((res.get("warn") or {}).get("nodered") or {}).get("flows") or [],
    }


def _waits(board: Any, label: str, res: dict[str, Any]) -> dict[str, Any]:
    """(rc10) Applied, and what waits: for the Resume of this function's pause (paused_by), or of another's."""
    return {
        "waiting_for_resume": [x for x in res.get("waits") or [] if x not in (res.get("elsewhere") or {})],
        "paused_by": board.switch.hold_names(board.switch.holds(label)),
        "held_elsewhere": [{"entity_id": x, "function": f} for x, f in (res.get("elsewhere") or {}).items()],
    }


def async_register(hass: HomeAssistant) -> None:
    """The actions, registered once with the integration."""
    hass.services.async_register(DOMAIN, MAKE_ACTIVE, _make_active, schema=MAKE_ACTIVE_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, SAVE, _save, schema=SAVE_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, SNAPSHOT, _snapshot, schema=SNAPSHOT_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, PAUSE, _pause, schema=HOLD_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, RESUME, _resume, schema=HOLD_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, GO_BACK, _go_back, schema=GO_BACK_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
