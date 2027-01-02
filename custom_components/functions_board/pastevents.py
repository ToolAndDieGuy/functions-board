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
- `whose` (0.39.0b16): of the entities asked about, whose each change was. Home Assistant keeps with every state the context it was
  made in: that of an automation's or script's run (also for what a device reports within five seconds of being told), or of a
  person's own doing. A change with neither (a wall switch, a device that reports later) is there with nobody: it isn't recorded whose
  it was. Never which person: only that it was one.

And for a scenario of the sandbox, which begins with things as they were at a moment (0.39.0b16, an outside review), what a state doesn't say of that moment:

- since when each had been so, and when it last said so. (Home Assistant's history gives that state the time the period begins, whenever it was);
- whose doing it was, and which of its attributes the recorder doesn't keep;
- what it was before, as far back as is asked (`was`), and when an automation or script was started (`ran`): what was under way by then is in
  none of the states of that moment. The sandbox plays it (bench/underway.py), and asks for just what that goes by (bench/host.py).

(0.39.0b16) Whose run something was is one question, "whose run was this context?", and one place answers it (`_Runs`), from all that began in that
context, whenever that was. That was asked in three ways, one of them of what had begun up to an hour before the period: a script that ran a
moment ago hid the automation that had called it hours earlier, though the recorder had both.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable
import contextlib
import json
import logging
from typing import Any

from homeassistant.const import MATCH_ALL
from homeassistant.core import HomeAssistant, callback
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)

MAX_EVENTS = 5000
MAX_STARTS = 20000
MAX_CHANGES = 50000
# one event's data longer than this isn't handed over: said (`big`), not cut
MAX_DATA = 20000
# how long is waited for the recorder to write down what it has been told (seconds: it does so every few)
COMMIT = 10
# ... and how long ago a moment is for all that was before it to have been (seconds)
COMMITTED = 120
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
    """(0.39.0b16) Whose each change of these was: { entity: [[when, by, the start of its run, how], …] }, by: an automation or script, "user", or None (it
    says nothing of whose), how: _flags. When is the recorder's own time of the change, as its history gives it, so the two are matched exactly."""
    from homeassistant.components.recorder.db_schema import States, StatesMeta  # noqa: PLC0415
    from homeassistant.helpers.recorder import session_scope  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    of = (StatesMeta.entity_id.in_(entities), States.last_updated_ts >= start, States.last_updated_ts <= end)
    with session_scope(hass=hass, read_only=True) as session:
        rows = session.execute(
            select(States.last_updated_ts, StatesMeta.entity_id, States.context_id_bin, States.context_user_id_bin, States.context_parent_id_bin)
            .join(StatesMeta, States.metadata_id == StatesMeta.metadata_id)
            .where(*of)
            .order_by(States.last_updated_ts)
            .limit(MAX_CHANGES)
        ).all()
        # (the runs those contexts are of, whenever they began: asked for by the context, so one that waited for hours is known as well)
        whose = _Runs(session, select(States.context_id_bin).join(StatesMeta, States.metadata_id == StatesMeta.metadata_id).where(*of))
    out: dict[str, list[list[Any]]] = {}
    for ts, eid, ctx, person, parent in rows:
        chain = whose.upto(ctx)
        # (what its run began with may be gone from the recorder: whose it was is as little known as where nobody recorded it. The automation that
        # began it, else: a script it calls shares its context and comes after)
        lost = whose.lost(ctx, chain)
        by = [None, None] if lost else [chain[0][2], chain[0][0]] if chain else ["user" if person is not None else None, None]
        out.setdefault(eid, []).append([ts, *by, _flags(person, parent)])
    return out


# of one entity, and of one automation or script: more than these aren't handed on, and the last of them says since when they are all there were
MAX_WAS, MAX_RAN = 300, 20
# a moment as the recorder has it and as Home Assistant says it are the same one, this far apart (seconds)
SAME = 0.002


def _flags(user: Any, parent: Any) -> int:
    """Whose doing it was: 1, a person's; 2, of something else, a run's most often. Never which."""
    return (1 if user is not None else 0) + (2 if parent is not None else 0)


def _was(session: Any, num: int, at: float | None, now: float, back: float) -> tuple[list[Any], list[float | None]] | None:
    """An entity's row for the state it had then (at: when that was last another; None: whichever it was by `now`), those before it as far as `back`, and the one
    before that, the last first; and when it last said each of them. None: the recorder hasn't that one, so nor does it say what was before."""
    from homeassistant.components.recorder.db_schema import StateAttributes, States  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    upto = now if at is None else at + SAME
    rows = session.execute(
        select(States.state, States.last_updated_ts, States.last_changed_ts, States.last_reported_ts, States.context_user_id_bin, States.context_parent_id_bin, StateAttributes.shared_attrs, States.state_id, States.old_state_id)
        .outerjoin(StateAttributes, States.attributes_id == StateAttributes.attributes_id)
        .where(States.metadata_id == num, States.last_updated_ts <= upto)
        .order_by(States.last_updated_ts.desc())
        .limit(MAX_WAS + 1 if back else 1)
    ).all()
    if not rows or rows[0][1] is None or (at is not None and abs(rows[0][1] - at) > SAME):
        return None
    kept = [rows[0]]
    for row in rows[1:] if back else ():
        kept.append(row)
        if row[1] <= now - back:
            break
    # (when it last said so is written down as another comes after it, where that isn't when it first did. Not where Home Assistant was started again in between)
    after = session.execute(select(States.old_state_id).where(States.metadata_id == num, States.last_updated_ts > upto).order_by(States.last_updated_ts).limit(1)).first()
    before = [after[0] if after else None, *(row[8] for row in kept)]
    return kept, [row[3] or (row[1] if row[7] == then else None) for row, then in zip(kept, before, strict=False)]


def _ran(session: Any, entity_id: str, now: float) -> list[list[Any]]:
    """The last times it was started, the last first, and by what: [[so long before, in Home Assistant's words, or None], …]."""
    from homeassistant.components.recorder.db_schema import EventData, Events, EventTypes  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    rows = session.execute(
        select(Events.time_fired_ts, EventData.shared_data)
        .join(EventTypes, Events.event_type_id == EventTypes.event_type_id)
        .join(EventData, Events.data_id == EventData.data_id)
        .where(EventTypes.event_type == ("script_started" if entity_id.startswith("script.") else "automation_triggered"), Events.time_fired_ts <= now, EventData.shared_data.contains(f'"{entity_id}"'))
        .order_by(Events.time_fired_ts.desc())
        .limit(MAX_RAN * 2)
    ).all()
    out = [[round((now - ts) * 1000, 3), str(data["source"]) if data.get("source") else None] for ts, text in rows if (data := _data(text) or {}).get("entity_id") == entity_id]
    return out[:MAX_RAN]


def _led(hass: HomeAssistant, asked: dict[str, float | None], runs: tuple[str, ...], now: float, back: float) -> dict[str, dict[str, Any]]:
    """What led up to a moment (above): of each entity asked about, by when it was last another then, or None for whichever it was. runs: of these, when they
    were started as well. One the recorder says nothing of isn't there."""
    from homeassistant.components.recorder.db_schema import StatesMeta  # noqa: PLC0415
    from homeassistant.helpers.recorder import session_scope  # noqa: PLC0415
    from sqlalchemy import select  # noqa: PLC0415

    out: dict[str, dict[str, Any]] = {}
    ids = list(asked)

    def ago(ts: float) -> float:
        # (to a millionth of a second: of two things within one thousandth, one was first)
        return round((now - ts) * 1000, 3)

    with session_scope(hass=hass, read_only=True) as session:
        nums = {eid: num for some in (ids[i : i + 500] for i in range(0, len(ids), 500)) for num, eid in session.execute(select(StatesMeta.metadata_id, StatesMeta.entity_id).where(StatesMeta.entity_id.in_(some)))}
        for eid, at in asked.items():
            one: dict[str, Any] = {}
            if eid in nums and (got := _was(session, nums[eid], at, now, back)) is not None:
                rows, heard = got
                if at is None:
                    state, updated, changed, _, user, parent, *_ = rows[0]
                    one = {"state": state, "last_changed": changed or updated, "last_updated": updated, "whose": _flags(user, parent)}
                    if heard[0] is not None and heard[0] <= now:
                        one["last_reported"] = heard[0]
                one["bare"] = not _data(rows[0][6])
                if back:
                    # (the recorder writes when its state became so only where that was before; and of a state too long for it, none of its attributes)
                    one["was"] = [
                        [ago(r[1]), r[0], None if r[0] is None else (a if (a := _data(r[6])) else False), ago(r[2] or r[1]), _flags(r[4], r[5]), None if last is None else ago(last)]
                        for r, last in zip(rows[1:], heard[1:], strict=True)
                    ]
            if eid in runs:
                one["ran"] = _ran(session, eid, now)
            if one:
                out[eid] = one
    return out


@callback
def unkept(hass: HomeAssistant, entity_id: str) -> list[str] | None:
    """The attributes of this one that the recorder leaves out. None: that can't be told."""
    from homeassistant.components.recorder.const import ALL_DOMAIN_EXCLUDE_ATTRS  # noqa: PLC0415

    if (st := hass.states.get(entity_id)) is None:
        return None
    left = (st.state_info or {}).get("unrecorded_attributes") or frozenset()
    return None if MATCH_ALL in left else sorted({*left, *ALL_DOMAIN_EXCLUDE_ATTRS})


async def async_led(hass: HomeAssistant, asked: dict[str, float | None], runs: Iterable[str], now: float, back: float) -> dict[str, dict[str, Any]]:
    """What led up to a moment (_led), or nothing where nobody can say."""
    if not asked or "recorder" not in hass.config.components:
        return {}
    from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

    # (what is another since a moment ago may be on its way to the recorder still. (0.39.3) Of a moment long ago all there is is there: in a home where something is always
    # being written this waited for the next time the recorder does, up to five seconds, for every question about a day, and a day is asked about dozens of times)
    if now > dt_util.utcnow().timestamp() - max(COMMITTED, 2 * get_instance(hass).commit_interval) and (waits := get_instance(hass).async_get_commit_future()) is not None:
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(asyncio.shield(waits), COMMIT)
    out = await _asked(hass, _led, asked, tuple(runs), now, back, what="What led up to a moment")
    for eid, one in out.items():
        # (of one whose attributes were too many for it all together, the recorder keeps none, and what it has then looks like one that has none: which of
        # the two it was can't be told of one that has some now)
        bare = one.pop("bare", False)
        if "was" in one or "last_updated" in one:
            left = unkept(hass, eid)
            if left is not None and not (bare and hass.states.get(eid).attributes.keys() - set(left)):
                one["unkept"] = left
    return out


async def _asked(hass: HomeAssistant, read: Any, entities: Any, *more: Any, what: str) -> dict[str, Any]:
    if not entities or "recorder" not in hass.config.components:
        return {}
    from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

    try:
        out: dict[str, Any] = await get_instance(hass).async_add_executor_job(read, hass, entities, *more)
    except Exception as err:  # noqa: BLE001 (as below: another version's tables)
        _LOGGER.warning("%s couldn't be read: %s", what, err)
        return {}
    return out


async def async_whose(hass: HomeAssistant, entities: list[str], start: float, end: float) -> dict[str, list[list[Any]]]:
    """Whose the recorded changes were (_whose), or nothing where nobody can say."""
    return await _asked(hass, _whose, tuple(entities), start, end, what="Whose the recorded changes were")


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
