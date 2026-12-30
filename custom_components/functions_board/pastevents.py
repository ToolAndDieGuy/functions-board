"""The events Home Assistant recorded (0.39.0): a button's press, a tag scanned, a notification answered.

Home Assistant's history gives states only, so a replay of it had no presses in it. The recorder keeps every event as well,
with what it carried and what led to it (unless its settings leave that kind out); nothing in Home Assistant hands them
out, so they are read here, from the recorder's own tables, through its own session and in its own thread.

It reads only: the kinds asked for, in the period asked for, at most `limit` of them. With them:

- `by`: the automation or script whose run fired it, told by their shared context. A replay leaves out what the function's
  own automations fire: they fire it again themselves;
- `starts`: when each automation asked about was started, and by what, in Home Assistant's words. Some of what starts one is
  never an event (a message on MQTT, a webhook, a sentence said): there, that it started is all there is. (0.39.0b16) One started
  by a call names nothing; whose run made the call is told with it (`caller`, `via`, `before`), by the context its own came from;
- `whose` (0.39.0b16): of the entities asked about, whose each change was. Home Assistant keeps with every state the context it was
  made in: that of an automation's or script's run (also for what a device reports within five seconds of being told), or of a
  person's own doing. A change with neither (a wall switch, a device that reports later) isn't in the answer: nobody recorded whose
  it was. Never which person: only that it was one.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

MAX_EVENTS = 5000
MAX_STARTS = 20000
MAX_CHANGES = 50000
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
            select(Events.time_fired_ts, EventTypes.event_type, EventData.shared_data, Events.context_id_bin, Events.context_parent_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .outerjoin(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type.in_(types), Events.time_fired_ts >= start, Events.time_fired_ts <= end)
            .order_by(Events.time_fired_ts, Events.event_id)
            .limit(limit)
        )
    )


def _called(row: dict[str, Any], began: list[tuple[float, str]], start: float) -> None:
    """Says of a start made by a call whose run made it: `began` is all that began in that run's context, in turn."""
    row["caller"] = began[0][1]
    row["via"] = list(dict.fromkeys(eid for _, eid in began))
    if began[0][0] < start:
        row["before"] = True


def _began(session: Any, contexts: tuple[bytes, ...], before: float) -> dict[bytes, list[tuple[float, str]]]:
    """The automations and scripts that began in these contexts earlier than `before`: { context: [(when, who), …] }."""
    from homeassistant.components.recorder.db_schema import EventData, Events, EventTypes  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    out: dict[bytes, list[tuple[float, str]]] = {}
    for i in range(0, len(contexts), 500):
        rows = session.execute(
            select(Events.time_fired_ts, EventData.shared_data, Events.context_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .outerjoin(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type.in_(STARTED), Events.context_id_bin.in_(contexts[i : i + 500]), Events.time_fired_ts < before)
            .order_by(Events.time_fired_ts, Events.event_id)
        )
        for ts, text, ctx in rows:
            eid = (_data(text) or {}).get("entity_id")
            if isinstance(eid, str):
                out.setdefault(ctx, []).append((ts, eid))
    return out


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
        # (0.39.0b16) all that began in a run's context, in turn: the automation, then each script it went through
        chain: dict[bytes, list[tuple[float, str]]] = {}
        far: list[tuple[dict[str, Any], bytes]] = []
        for ts, _kind, text, ctx, parent in runs:
            data = _data(text) or {}
            eid = data.get("entity_id")
            if not isinstance(eid, str):
                continue
            # (the automation that began it: a script it calls shares its context and comes after)
            if ctx is not None:
                by.setdefault(ctx, eid)
                chain.setdefault(ctx, []).append((ts, eid))
            if eid in automations and ts >= start:
                row = {"t": ts, "id": eid, "source": str(data.get("source") or "")}
                # (0.39.0b16, an outside review) one that names nothing that set it off was started by a call. Whose run made the call is the
                # context its own came from: resolved here (no context id of the recorder's leaves Home Assistant). `caller`: who began that
                # run; `via`: all that had begun in it by then, in turn (the call was made by one of them: which, nothing records); `before`:
                # that run began before the period. A call nobody's run made (a person's, another program's) has none of these
                if not row["source"] and parent is not None:
                    if parent in chain:
                        _called(row, chain[parent], start)
                    else:
                        far.append((row, parent))
                starts.append(row)
        # (a run that began more than the hour before: looked for by its own context, however long ago)
        if far:
            old = _began(session, tuple({p for _, p in far}), start - 3600)
            for row, parent in far:
                if parent in old:
                    _called(row, old[parent], start)
        events: list[dict[str, Any]] = []
        for ts, kind, text, ctx, _parent in got:
            data = _data(text)
            one: dict[str, Any] = {"t": ts, "type": kind, "data": data or {}}
            if data is None:
                one["big"] = True
            if ctx is not None and ctx in by:
                one["by"] = by[ctx]
            events.append(one)
        return {"events": events, "starts": starts, "until": until}


def _whose(hass: HomeAssistant, entities: tuple[str, ...], start: float, end: float) -> dict[str, list[list[Any]]]:
    """(0.39.0b16) Whose each change of these was: { entity: [[when, by, the start of its run], …] }, by: an automation or script, or "user". When is
    the recorder's own time of the change, as its history gives it, so the two are matched exactly. One it says nothing of isn't there."""
    from homeassistant.components.recorder.db_schema import EventData, Events, EventTypes, States, StatesMeta  # noqa: PLC0415
    from homeassistant.helpers.recorder import session_scope  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    of = (StatesMeta.entity_id.in_(entities), States.last_updated_ts >= start, States.last_updated_ts <= end)
    with session_scope(hass=hass, read_only=True) as session:
        rows = session.execute(
            select(States.last_updated_ts, StatesMeta.entity_id, States.context_id_bin, States.context_user_id_bin.is_not(None))
            .join(StatesMeta, States.metadata_id == StatesMeta.metadata_id)
            .where(*of)
            .order_by(States.last_updated_ts)
            .limit(MAX_CHANGES)
        ).all()
        # (the runs those contexts are of, whenever they began: asked for by the context, so one that waited for hours is known as well)
        runs = session.execute(
            select(Events.time_fired_ts, EventData.shared_data, Events.context_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .join(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type.in_(STARTED), Events.context_id_bin.in_(select(States.context_id_bin).join(StatesMeta, States.metadata_id == StatesMeta.metadata_id).where(*of)))
            .order_by(Events.time_fired_ts, Events.event_id)
        ).all()
    by: dict[bytes, tuple[str, float]] = {}
    for ts, text, ctx in runs:
        eid = (_data(text) or {}).get("entity_id")
        # (the automation that began it: a script it calls shares its context and comes after)
        if isinstance(eid, str):
            by.setdefault(ctx, (eid, ts))
    out: dict[str, list[list[Any]]] = {}
    for ts, eid, ctx, person in rows:
        if ctx in by:
            out.setdefault(eid, []).append([ts, *by[ctx]])
        elif person:
            out.setdefault(eid, []).append([ts, "user", None])
    return out


async def async_whose(hass: HomeAssistant, entities: list[str], start: float, end: float) -> dict[str, list[list[Any]]]:
    """Whose the recorded changes were (_whose), or nothing where nobody can say."""
    if not entities or "recorder" not in hass.config.components:
        return {}
    from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

    try:
        return await get_instance(hass).async_add_executor_job(_whose, hass, tuple(entities), start, end)
    except Exception as err:  # noqa: BLE001 (as below: another version's tables)
        _LOGGER.warning("Whose the recorded changes were couldn't be read: %s", err)
        return {}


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
