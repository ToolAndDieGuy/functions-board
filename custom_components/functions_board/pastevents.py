"""The events Home Assistant recorded (0.39.0): a button's press, a tag scanned, a notification answered.

Home Assistant's history gives states only, so a replay of it had no presses in it. The recorder keeps every event as well,
with what it carried and what led to it (unless its settings leave that kind out); nothing in Home Assistant hands them
out, so they are read here, from the recorder's own tables, through its own session and in its own thread.

It reads only: the kinds asked for, in the period asked for, at most `limit` of them. With them:

- `by`: the automation or script whose run fired it, told by their shared context. A replay leaves out what the function's
  own automations fire: they fire it again themselves;
- `starts`: when each automation asked about was started, and by what, in Home Assistant's words. Some of what starts one is
  never an event (a message on MQTT, a webhook, a sentence said): there, that it started is all there is.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

MAX_EVENTS = 5000
MAX_STARTS = 20000
# one event's data longer than this isn't handed over: said (`big`), not cut
MAX_DATA = 20000
STARTED = ("automation_triggered", "script_started")


class NoRecorder(Exception):
    """The recorder isn't set up, or isn't running."""


def _rows(session: Any, types: tuple[str, ...], start: float, end: float, limit: int) -> list[Any]:
    from homeassistant.components.recorder.db_schema import EventData, Events, EventTypes  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    return list(
        session.execute(
            select(Events.time_fired_ts, EventTypes.event_type, EventData.shared_data, Events.context_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .outerjoin(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type.in_(types), Events.time_fired_ts >= start, Events.time_fired_ts <= end)
            .order_by(Events.time_fired_ts, Events.event_id)
            .limit(limit)
        )
    )


def _data(text: str | None) -> dict[str, Any] | None:
    """An event's data ({} when it had none), or None for what can't be handed over."""
    if not text:
        return {}
    if len(text) > MAX_DATA:
        return None
    try:
        data = json.loads(text)
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def up_to(rows: list[Any], limit: int, when: Any) -> tuple[list[Any], float | None]:
    """(0.39.0b11) The first `limit` rows of a list in the order of time, and up to when nothing is missing from it (None: nothing
    is missing at all): just before the first one left out. Those of its moment go with it: which of them were kept is chance."""
    if len(rows) <= limit:
        return rows, None
    until = when(rows[limit]) - 0.001
    return [r for r in rows[:limit] if when(r) <= until], until


def _read(hass: HomeAssistant, types: tuple[str, ...], automations: frozenset[str], start: float, end: float, limit: int) -> dict[str, Any]:
    from homeassistant.helpers.recorder import session_scope  # noqa: PLC0415

    with session_scope(hass=hass, read_only=True) as session:
        # (a run a little before the period can have fired something in it)
        runs = _rows(session, STARTED, start - 3600, end, MAX_STARTS + 1)
        got, short = up_to(_rows(session, types, start, end, limit + 1) if types else [], limit, lambda r: r[0])
        runs, late = up_to(runs, MAX_STARTS, lambda r: r[0])
        until = min((x for x in (short, late) if x is not None), default=None)
        by: dict[bytes, str] = {}
        starts: list[dict[str, Any]] = []
        for ts, _kind, text, ctx in runs:
            data = _data(text) or {}
            eid = data.get("entity_id")
            if not isinstance(eid, str):
                continue
            # (the automation that began it: a script it calls shares its context and comes after)
            if ctx is not None:
                by.setdefault(ctx, eid)
            if eid in automations and ts >= start:
                starts.append({"t": ts, "id": eid, "source": str(data.get("source") or "")})
        events: list[dict[str, Any]] = []
        for ts, kind, text, ctx in got:
            data = _data(text)
            one: dict[str, Any] = {"t": ts, "type": kind, "data": data or {}}
            if data is None:
                one["big"] = True
            if ctx is not None and ctx in by:
                one["by"] = by[ctx]
            events.append(one)
        return {"events": events, "starts": starts, "until": until}


async def async_past_events(
    hass: HomeAssistant, types: list[str], automations: list[str], start: float, end: float, limit: int = MAX_EVENTS
) -> dict[str, Any]:
    """What the recorder has: { events, starts, until: up to when all of it is there (None: to the end), left_out: the kinds asked for that its settings leave out, unread: its
    tables couldn't be read (they are Home Assistant's own, and may be another shape in another version) }."""
    if "recorder" not in hass.config.components:
        raise NoRecorder
    from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

    instance = get_instance(hass)
    left_out = {str(t) for t in instance.exclude_event_types}
    want = tuple(sorted({t for t in types if t not in left_out and t not in STARTED}))
    try:
        out = await instance.async_add_executor_job(_read, hass, want, frozenset(automations), start, end, min(limit, MAX_EVENTS))
    except Exception as err:  # noqa: BLE001 (whatever another version's tables make of it: said, never raised)
        _LOGGER.warning("The recorder's events couldn't be read: %s", err)
        return {"events": [], "starts": [], "until": None, "unread": True, "left_out": sorted(t for t in {*types, STARTED[0]} if t in left_out)}
    # (starts left out by its settings: what isn't recorded isn't "never started")
    return {**out, "left_out": sorted(t for t in {*types, STARTED[0]} if t in left_out)}
