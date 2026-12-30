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
  `lost`: something of that run may have been cleaned away by the recorder since, so whose it was isn't known. `call`: what the call handed
  over, its variables and whether the conditions were to be asked, from the call itself, which the recorder keeps as well; not there: it
  isn't known, and nobody may take it for a call that handed over nothing;
- `before`: since when each entity asked about had been as it was when the period began. Home Assistant's history gives that state the time
  the period begins, whenever it was;
- `whose` (0.39.0b16): of the entities asked about, whose each change was. Home Assistant keeps with every state the context it was
  made in: that of an automation's or script's run (also for what a device reports within five seconds of being told), or of a
  person's own doing. A change with neither (a wall switch, a device that reports later) isn't in the answer: nobody recorded whose
  it was. Never which person: only that it was one.

(0.39.0b16) All three are one question, "whose run was this context?", and one place answers it (`_Runs`), from all that began in that
context, whenever that was. It was asked in three ways, one of them of what had begun up to an hour before the period: a script that ran a
moment ago hid the automation that had called it hours earlier, though the recorder had both.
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
            select(Events.time_fired_ts, Events.event_id, EventTypes.event_type, EventData.shared_data, Events.context_id_bin, Events.context_parent_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .outerjoin(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type.in_(types), Events.time_fired_ts >= start, Events.time_fired_ts <= end)
            .order_by(Events.time_fired_ts, Events.event_id)
            .limit(limit)
        )
    )


def _chains(session: Any, of: Any) -> dict[bytes, list[tuple[float, int, str]]]:
    """All that began in these contexts, each in turn, whenever it was: { context: [(when, the event's number, who), …] }: the automation,
    then each script its run went through (a script it calls shares its context). of: the contexts, or a query for them."""
    from homeassistant.components.recorder.db_schema import EventData, Events, EventTypes  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    asked = [list(of)[i : i + 500] for i in range(0, len(of), 500)] if isinstance(of, set) else [of]
    out: dict[bytes, list[tuple[float, int, str]]] = {}
    for some in asked:
        rows = session.execute(
            select(Events.time_fired_ts, Events.event_id, EventData.shared_data, Events.context_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .outerjoin(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type.in_(STARTED), Events.context_id_bin.in_(some))
            .order_by(Events.time_fired_ts, Events.event_id)
        )
        for ts, num, text, ctx in rows:
            eid = (_data(text) or {}).get("entity_id")
            if isinstance(eid, str):
                out.setdefault(ctx, []).append((ts, num, eid))
    return out


def _calls(session: Any, of: set[bytes]) -> dict[bytes, list[tuple[float, int, dict[str, Any] | None]]]:
    """The calls of automation.trigger made in these contexts, in turn: { context: [(when, the event's number, what it was called with, or None for
    one that can't be read), …] }."""
    from homeassistant.components.recorder.db_schema import EventData, Events, EventTypes  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    out: dict[bytes, list[tuple[float, int, dict[str, Any] | None]]] = {}
    for some in ([*of][i : i + 500] for i in range(0, len(of), 500)):
        for ts, num, text, ctx in session.execute(
            select(Events.time_fired_ts, Events.event_id, EventData.shared_data, Events.context_id_bin)
            .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
            .outerjoin(EventData, Events.data_id == EventData.data_id)
            .where(EventTypes.event_type == "call_service", Events.context_id_bin.in_(some))
            .order_by(Events.time_fired_ts, Events.event_id)
        ):
            data = _data(text)
            # (one too big for the recorder is written down as nothing at all)
            if not data or "domain" not in data:
                out.setdefault(ctx, []).append((ts, num, None))
            elif data.get("domain") == "automation" and data.get("service") == "trigger":
                out.setdefault(ctx, []).append((ts, num, data.get("service_data") if isinstance(data.get("service_data"), dict) else {}))
    return out


def _handed(calls: list[tuple[float, int, dict[str, Any] | None]], entity_id: str, ts: float, num: int) -> dict[str, Any] | None:
    """What the call that started this automation handed over: { vars, conds: the conditions were to be asked }, or None where it can't be told which of
    the calls made in that context it was, and they don't all say the same."""

    def names(data: dict[str, Any]) -> bool | None:
        """Is it for this one? None: for an area, a label or all of them, so it may be."""
        ids = data.get("entity_id")
        ids = [ids] if isinstance(ids, str) else ids if isinstance(ids, list) else []
        return True if entity_id in ids else None if "all" in ids or any(data.get(f"{k}_id") for k in ("area", "floor", "label", "device")) else False

    made = [data for at, n, data in calls if (at, n) < (ts, num) and (data is None or names(data) is not False)]
    if not made or None in made:
        return None
    told = [{"vars": data.get("variables") if isinstance(data.get("variables"), dict) else {}, "conds": data.get("skip_condition") is False} for data in made if data is not None]
    # (one run may start it twice, each time with something else: the last one made by then is this one, where every one of them names it)
    return told[-1] if all(names(data) for data in made if data is not None) or all(x == told[0] for x in told) else None


class _Runs:
    """Whose run a context was, out of what the recorder still has."""

    def __init__(self, session: Any, of: Any) -> None:
        from homeassistant.components.recorder.db_schema import Events  # noqa: PLC0415
        from sqlalchemy import func, select  # noqa: PLC0415

        self._all = _chains(session, of)
        self._first: float = session.execute(select(func.min(Events.time_fired_ts))).scalar() or 0.0

    def upto(self, ctx: bytes | None, ts: float | None = None, num: int = 0) -> list[tuple[float, int, str]]:
        """What had begun in it, in turn. ts, num: by the time of this event, in the recorder's own order."""
        chain = self._all.get(ctx, []) if ctx is not None else []
        return chain if ts is None else [x for x in chain if (x[0], x[1]) < (ts, num)]

    def lost(self, ctx: bytes | None, chain: list[tuple[float, int, str]]) -> bool:
        """Whether what it began with may be missing from the recorder.

        One that begins with an automation is all there. Of any other the context says when it was made (the first six bytes of its id): made
        before the oldest event there is, what it began with may have been cleaned away."""
        return ctx is not None and not (chain and chain[0][2].startswith("automation.")) and int.from_bytes(ctx[:6]) / 1000 < self._first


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


def _read(
    hass: HomeAssistant, types: tuple[str, ...], automations: frozenset[str], start: float, end: float, limit: int, left_out: frozenset[str]
) -> dict[str, Any]:
    from homeassistant.helpers.recorder import session_scope  # noqa: PLC0415

    with session_scope(hass=hass, read_only=True) as session:
        runs, late = up_to(_rows(session, STARTED, start, end, MAX_STARTS + 1), MAX_STARTS, lambda r: r[0])
        got, short = up_to(_rows(session, types, start, end, limit + 1) if types else [], limit, lambda r: r[0])
        until = min((x for x in (short, late) if x is not None), default=None)
        began = [(ts, num, data, parent) for ts, num, _kind, text, _ctx, parent in runs if (data := _data(text) or {}).get("entity_id") in automations]
        whose = _Runs(session, {p for _, _, data, p in began if p is not None and not data.get("source")} | {r[4] for r in got if r[4] is not None})
        calls = _calls(session, {p for _, _, data, p in began if p is not None and not data.get("source")})
        starts: list[dict[str, Any]] = []
        for ts, num, data, parent in began:
            row = {"t": ts, "id": data["entity_id"], "source": str(data.get("source") or "")}
            if not row["source"] and (call := _handed(calls.get(parent, []), row["id"], ts, num)) is not None:
                row["call"] = call
            # (0.39.0b16, an outside review) one that names nothing that set it off was started by a call. Whose run made the call is the
            # context its own came from: resolved here (no context id of the recorder's leaves Home Assistant). `caller`: who began that
            # run; `via`: all that had begun in it by then, in turn (the call was made by one of them: which, nothing records); `before`:
            # that run began before the period. A call nobody's run made (a person's, another program's) has none of these
            if not row["source"]:
                chain = whose.upto(parent, ts, num)
                if chain:
                    row |= {"caller": chain[0][2], "via": list(dict.fromkeys(x[2] for x in chain))}
                    if chain[0][0] < start:
                        row["before"] = True
                # (a recorder told to leave the scripts' starts out: which of them the run went through isn't known)
                if whose.lost(parent, chain) or (chain and "script_started" in left_out):
                    row["lost"] = True
            starts.append(row)
        events: list[dict[str, Any]] = []
        for ts, _num, kind, text, ctx, _parent in got:
            data = _data(text)
            one: dict[str, Any] = {"t": ts, "type": kind, "data": data or {}}
            if data is None:
                one["big"] = True
            # (the automation that began it: a script it calls shares its context and comes after)
            chain = whose.upto(ctx)
            if chain:
                one["by"] = chain[0][2]
            if whose.lost(ctx, chain):
                one["lost"] = True
            events.append(one)
        return {"events": events, "starts": starts, "until": until}


def _whose(hass: HomeAssistant, entities: tuple[str, ...], start: float, end: float) -> dict[str, list[list[Any]]]:
    """(0.39.0b16) Whose each change of these was: { entity: [[when, by, the start of its run], …] }, by: an automation or script, or "user". When is
    the recorder's own time of the change, as its history gives it, so the two are matched exactly. One it says nothing of isn't there."""
    from homeassistant.components.recorder.db_schema import States, StatesMeta  # noqa: PLC0415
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
        whose = _Runs(session, select(States.context_id_bin).join(StatesMeta, States.metadata_id == StatesMeta.metadata_id).where(*of))
    out: dict[str, list[list[Any]]] = {}
    for ts, eid, ctx, person in rows:
        chain = whose.upto(ctx)
        # (what its run began with may be gone from the recorder: it isn't in the answer, as any whose nobody recorded)
        if whose.lost(ctx, chain):
            continue
        # (the automation that began it: a script it calls shares its context and comes after)
        if chain:
            out.setdefault(eid, []).append([ts, chain[0][2], chain[0][0]])
        elif person:
            out.setdefault(eid, []).append([ts, "user", None])
    return out


def _before(hass: HomeAssistant, entities: tuple[str, ...], start: float) -> dict[str, list[float]]:
    """Since when each of these had been as it was at that time: { entity: [when its state became so, when anything of it was last another] }. One with
    nothing recorded by then isn't there."""
    from homeassistant.components.recorder.db_schema import States, StatesMeta  # noqa: PLC0415
    from homeassistant.helpers.recorder import session_scope  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    out: dict[str, list[float]] = {}
    with session_scope(hass=hass, read_only=True) as session:
        for num, eid in session.execute(select(StatesMeta.metadata_id, StatesMeta.entity_id).where(StatesMeta.entity_id.in_(entities))).all():
            row = session.execute(
                select(States.last_changed_ts, States.last_updated_ts).where(States.metadata_id == num, States.last_updated_ts <= start).order_by(States.last_updated_ts.desc()).limit(1)
            ).first()
            # (the recorder writes when its state became so only where that was before)
            if row is not None and row[1] is not None:
                out[eid] = [row[0] or row[1], row[1]]
    return out


async def async_before(hass: HomeAssistant, entities: list[str], start: float) -> dict[str, list[float]]:
    """Since when they had been so (_before), or nothing where nobody can say."""
    return await _asked(hass, _before, entities, start, what="Since when things had been as they were")


async def _asked(hass: HomeAssistant, read: Any, entities: list[str], *when: float, what: str) -> dict[str, Any]:
    if not entities or "recorder" not in hass.config.components:
        return {}
    from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

    try:
        out: dict[str, Any] = await get_instance(hass).async_add_executor_job(read, hass, tuple(entities), *when)
    except Exception as err:  # noqa: BLE001 (as below: another version's tables)
        _LOGGER.warning("%s couldn't be read: %s", what, err)
        return {}
    return out


async def async_whose(hass: HomeAssistant, entities: list[str], start: float, end: float) -> dict[str, list[list[Any]]]:
    """Whose the recorded changes were (_whose), or nothing where nobody can say."""
    return await _asked(hass, _whose, entities, start, end, what="Whose the recorded changes were")


async def async_past_events(
    hass: HomeAssistant, types: list[str], automations: list[str], start: float, end: float, limit: int = MAX_EVENTS
) -> dict[str, Any]:
    """What the recorder has: { events, starts, until: up to when all of it is there (None: to the end), left_out: the kinds asked for that its settings leave out, unread: its
    tables couldn't be read (they are Home Assistant's own, and may be another shape in another version) }."""
    if "recorder" not in hass.config.components:
        raise NoRecorder
    from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

    instance = get_instance(hass)
    left_out = frozenset(str(t) for t in instance.exclude_event_types)
    want = tuple(sorted({t for t in types if t not in left_out and t not in STARTED}))
    try:
        out = await instance.async_add_executor_job(_read, hass, want, frozenset(automations), start, end, min(limit, MAX_EVENTS), left_out)
    except Exception as err:  # noqa: BLE001 (whatever another version's tables make of it: said, never raised)
        _LOGGER.warning("The recorder's events couldn't be read: %s", err)
        return {"events": [], "starts": [], "until": None, "unread": True, "left_out": sorted(t for t in {*types, STARTED[0]} if t in left_out)}
    # (starts left out by its settings: what isn't recorded isn't "never started")
    return {**out, "left_out": sorted(t for t in {*types, STARTED[0]} if t in left_out)}
