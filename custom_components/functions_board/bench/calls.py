"""Calls on the bench (0.39.0b16): each told as it is made, and whom it is for as Home Assistant finds them. A service of something that isn't
here (a device's own integration, a message to a phone) is taken, sent nowhere, and what it may have changed isn't known from then on."""

from __future__ import annotations

import re
from typing import Any

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse, valid_entity_id
from homeassistant.helpers import service as service_helper, target as target_helper

from .given import targets as named_targets
from .record import CAUSE, Blind, Record, Run, plain, who
from .things import HELPERS, STEP_IN, STEP_ON

# only send or write down something
MESSAGES = {"notify", "persistent_notification", "tts", "system_log", "logbook", "assist_satellite", "telegram_bot", "mobile_app"}
# change nothing that an entity says
NOTHING = {
    "vacuum.locate", "remote.send_command", "remote.learn_command", "remote.delete_command", "camera.snapshot", "camera.record", "weather.get_forecasts", "calendar.get_events", "todo.get_items", "media_player.browse_media", "media_player.search_media",
    "recorder.purge", "recorder.purge_entities", "recorder.get_statistics", "logger.set_level", "logger.set_default_level", "backup.create", "backup.create_automatic", "hassio.backup_full", "hassio.backup_partial",
    "homeassistant.update_entity", "homeassistant.save_persistent_states", "homeassistant.check_config", "homeassistant.reload_all", "homeassistant.reload_core_config", "homeassistant.reload_config_entry", "homeassistant.reload_custom_templates",
}
# would act on the machine this runs on, were it let
HELD = ("restart", "stop", *(s.partition(".")[2] for s in NOTHING if s.startswith("homeassistant.")))


def targets(hass: HomeAssistant, data: dict[str, Any], expand: bool = True) -> Any:
    return target_helper.async_extract_referenced_entity_ids(hass, target_helper.TargetSelection(data), expand)


def called(rec: Record, run: Run, params: Any) -> int:
    """A run calls this: the line it is told in."""
    dom, svc, data, target = str(params.get("domain")), str(params.get("service")), dict(params.get("service_data") or {}), dict(params.get("target") or {})
    hass, whole = rec.hass, {**data, **target}
    rec.asked.update(named_targets(whole))
    if dom == "script" and svc not in ("turn_on", "turn_off", "toggle", "reload"):
        ents = [rec.script_of(svc)]
    else:
        try:
            got = targets(hass, whole)
            ents = sorted(got.referenced | got.indirectly_referenced)
        except Exception:  # noqa: BLE001 - whom it is for can't be read: Home Assistant refuses it in a moment
            ents = []
        if whole.get("entity_id") == "all":
            ents = sorted(hass.states.async_entity_ids(dom))
        if dom in rec.kinds:
            ents = [e for e in ents if e.partition(".")[0] == dom]
    line = rec.add("call", run.key, cause=run.cause, svc=f"{dom}.{svc}", data=plain(data), ents=ents, by=who(), msg=True if dom in MESSAGES else None, vars=rec.snap(run.scope()))
    # (Home Assistant's own entity services say so themselves, below; its script services don't)
    if dom == "script":
        for e in ents:
            if hass.states.bare(e) is None:
                rec.add("note", e, cause=line, code="pass_gone", absent=True)
    return line


def _named(hass: HomeAssistant, value: Any, out: set[str]) -> set[str]:
    if isinstance(value, str):
        if valid_entity_id(value) and hass.states.bare(value) is not None:
            out.add(value)
    elif isinstance(value, dict):
        for k, v in value.items():
            _named(hass, k, out)
            _named(hass, v, out)
    elif isinstance(value, (list, tuple, set)):
        for v in value:
            _named(hass, v, out)
    return out


def stand_in(hass: HomeAssistant, rec: Record, dom: str, svc: str, response: SupportsResponse = SupportsResponse.OPTIONAL) -> None:
    """A service of the home's that nothing here does."""
    name = f"{dom}.{svc}"

    async def handle(call: ServiceCall) -> Any:
        line = rec.line(CAUSE.get())
        if dom not in MESSAGES and name not in NOTHING and svc != "reload":
            try:
                got = targets(hass, dict(call.data))
                ents = {*got.referenced, *got.indirectly_referenced}
            except Exception:  # noqa: BLE001 - it takes what it is for in a way of its own: whatever it names
                ents = set()
            for e in sorted(ents | _named(hass, dict(call.data), set())):
                if hass.states.bare(e) is not None:
                    rec.blur(e, ["", "*"], silent=True)
            if line is not None:
                line["unknown"] = True
        return Blind(name) if call.return_response else None

    hass.services.async_register(dom, svc, handle, supports_response=response)


def install() -> None:
    """Hang on to how Home Assistant finds whom a call is for, and tells each of them. Once, in the bench's process."""
    resolve, single = service_helper._resolve_entity_service_call_entities, service_helper._handle_single_entity_call  # noqa: SLF001

    async def resolved(hass: HomeAssistant, registered: Any, call: ServiceCall, *args: Any, **kwargs: Any) -> Any:
        rec = Record.now
        out = await resolve(hass, registered, call, *args, **kwargs)
        if rec is not None and rec.on and call.data.get("entity_id") != "all":
            for e in sorted(targets(hass, dict(call.data)).referenced):
                if e.partition(".")[0] == call.domain and not any(x.entity_id == e for x in out or ()):
                    st = hass.states.bare(e)
                    if st is None:
                        rec.add("note", e, code="pass_gone", absent=True)
                    elif st.state == "unavailable":
                        rec.add("note", e, code="pass_unav")
        return out

    async def one(hass: HomeAssistant, entity: Any, func: Any, data: Any) -> Any:
        rec, eid = Record.now, entity.entity_id
        if rec is None or not rec.on:
            return await single(hass, entity, func, data)
        # (what comes of what isn't known isn't known either: a step up from there, a toggle)
        said = dict(data.data) if isinstance(data, ServiceCall) else dict(data)
        name = func if isinstance(func, str) else data.service if isinstance(data, ServiceCall) else ""
        by = STEP_IN & {*said, *(said.get("params") or {})} or STEP_ON.search(name)
        # (a toggle goes by whether it is on, and by nothing else of it)
        dim = set(rec.dim.get(eid, ())) if by and ("toggle" not in name or rec.is_dim(eid, "")) else set()
        before = hass.states.bare(eid)
        out = await single(hass, entity, func, data)
        if dim:
            now = hass.states.bare(eid)
            moved = {k for k in {*before.attributes, *now.attributes} if before.attributes.get(k) != now.attributes.get(k)} if before and now else set()
            rec.blur(eid, dim | moved | ({""} if before and now and before.state != now.state else set()), silent=True)
        elif eid.partition(".")[0] in HELPERS and eid in rec.dim:
            rec.clear(eid, {""})
        return out

    service_helper._resolve_entity_service_call_entities, service_helper._handle_single_entity_call = resolved, one  # noqa: SLF001


WORD = re.compile(r"\b([a-z_][a-z0-9_]*)\.([a-z0-9_]+)\b")
