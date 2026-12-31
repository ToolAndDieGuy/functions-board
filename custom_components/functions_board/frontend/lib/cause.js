import { trigVar } from './wiring.js';

// Why did this happen (0.26.0): a change followed back through what caused it, from Home Assistant's logbook, with
// the traces it still keeps where they add the path. Pure: what it reads comes through `ask`.
//
// What the logbook gives (read from a real Home Assistant, tests/e2e/tools.test.js holds it to that):
// - a state change's row has no context id of its own, only its ORIGIN: context_event_type (automation_triggered,
//   script_started, call_service, another event or none), context_entity_id and context_name (the automation or script
//   whose run made it), context_source (what triggered that run), context_user_id (a person), context_domain and
//   context_service (the action a person called);
// - an automation's or script's run row (domain automation | script, with run_id and item_id) has its source ("state
//   of binary_sensor.motion", "time", "event 'x'"; a script: "started") and its own origin the same way.
// So: a change ← the run that made it (that automation's latest run at or before the change) ← what triggered the run
// (the trace's trigger when kept, else its source) ← that entity's change just before ← … until a person, a device,
// a time or an event. Each link is one read.

export const WHY_DEPTH = 10;
// how far back a cause is looked for: a run that made a change (an automation with a delay can take a while), the
// change that started a run (it's within a moment)
export const WHY_RUN_BACK = 24 * 3600 * 1000;
export const WHY_TRIG_BACK = 120 * 1000;

const ENT = /^(?:numeric )?state of ([a-z_]+\.[a-z0-9_]+)/;
// the entity a run's source names ("state of light.x", "numeric state of sensor.y"), or null
export function sourceEntity(source) {
  const m = ENT.exec(String(source || ''));
  return m ? m[1] : null;
}
const ms = (row) => Math.round((+row.when || 0) * 1000);
export const isRunRow = (row) => !!(row && row.run_id && (row.domain === 'automation' || row.domain === 'script'));

// whether Home Assistant's logbook keeps an entity's changes at all: a counter's, and a sensor's that is a measurement, it doesn't
export const inLogbook = (id, attrs) => { const d = String(id).split('.')[0], a = attrs || {}; return !(d === 'counter' || d === 'proximity' || (d === 'sensor' && !!(a.unit_of_measurement || a.state_class))); };
// the same state: as the logbook has it and as a trace does (21.0 is 21)
export const sameValue = (a, b) => String(a) === String(b) || (String(a).trim() !== '' && Number(a) === Number(b));
// the logbook's changes (or runs) of one entity, newest first. at (ms): only those up to that moment, for "why was it so then": one a
// second later is no answer to it (0.39.0b9)
export const causeRows = (rows, { logic = false, at = null } = {}) => (rows || []).filter((r) => (logic ? isRunRow(r) : r.state != null && !isRunRow(r)) && (at == null || Math.floor(r.when * 1000) <= at)).sort((a, b) => b.when - a.when);

// what a row's origin says made it: { kind: run | user | action | event | device, key, name, source, user, svc, event }
export function originOf(row) {
  const et = row && row.context_event_type;
  if ((et === 'automation_triggered' || et === 'script_started') && row.context_entity_id) {
    return { kind: 'run', key: row.context_entity_id, name: row.context_name || '', source: row.context_source || '' };
  }
  if (et === 'call_service' || (row && row.context_service)) {
    const svc = row.context_domain && row.context_service ? row.context_domain + '.' + row.context_service : '';
    return row.context_user_id ? { kind: 'user', user: row.context_user_id, svc } : { kind: 'action', svc };
  }
  if (row && row.context_user_id) return { kind: 'user', user: row.context_user_id, svc: '' };
  if (et) return { kind: 'event', event: et };
  return { kind: 'device' };
}

// the latest row of `rows` at or before `t` (ms), allowing `slack` ms for rows written in the same moment
// (0.36.5, D21) one at or before `t` first; only with none, the earliest within the slack after (two writes of one
// moment can be logged a little out of order), so a later run of the same automation is never taken for the cause
function latest(rows, t, pred, slack = 500) {
  let best = null, after = null;
  (rows || []).forEach((r) => {
    if (!pred(r)) return;
    const at = ms(r);
    if (at <= t) { if (!best || at >= ms(best)) best = r; }
    else if (at <= t + slack && (!after || at < ms(after))) after = r;
  });
  return best || after;
}

// The chain of causes of a change or a run, newest first.
// start: { kind: 'state', key, row } (a change's logbook row) or { kind: 'run', key, row } (a run's row)
// ask.rows(entityId, from, to) → that entity's logbook rows in [from, to] (ms)
// ask.trace({ domain, item_id, run_id }) → the trace if Home Assistant still keeps it, else null
// → [{ kind: 'state', key, t, state, row } | { kind: 'run', key, t, run, source, kept, trig, row } | an end:
//    { kind: 'user', user, svc } | { kind: 'action', svc } | { kind: 'event', event } | { kind: 'device', key } |
//    { kind: 'trigger', source } (a time or an event started the run) | { kind: 'gone', key } (the logbook has
//    nothing earlier) | { kind: 'more' } (it goes further back than WHY_DEPTH steps)]
export async function causeChain(start, ask) {
  const out = [], seen = new Set();
  let cur = start;
  for (let depth = 0; cur; depth++) {
    if (depth >= WHY_DEPTH) { out.push({ kind: 'more' }); break; }
    const id = cur.kind + '|' + cur.key + '|' + (cur.row ? cur.row.when : '');
    if (seen.has(id)) break;
    seen.add(id);
    const row = cur.row, t = ms(row);
    if (cur.kind === 'state') {
      out.push({ kind: 'state', key: cur.key, t, state: row.state, row });
      const o = originOf(row);
      if (o.kind !== 'run') { out.push(o.kind === 'device' ? { kind: 'device', key: cur.key } : o); break; }
      const runs = await ask.rows(o.key, t - WHY_RUN_BACK, t + 1000);
      const run = latest(runs, t, isRunRow);
      if (run) { cur = { kind: 'run', key: o.key, row: run }; continue; }
      // the run is older than the logbook goes back: say what it was, and what its origin says started it
      out.push({ kind: 'run', key: o.key, t: null, run: null, source: o.source, kept: false, trig: null });
      const src = sourceEntity(o.source);
      const prev = src ? latest(await ask.rows(src, t - WHY_RUN_BACK, t + 1000), t, (r) => r.state != null && !isRunRow(r)) : null;
      if (prev) { cur = { kind: 'state', key: src, row: prev }; continue; }
      out.push({ kind: 'gone', key: o.key });
      break;
    }
    // a run: its trace (when kept) says exactly what triggered it; else its source
    const ref = { domain: row.domain, item_id: row.item_id, run_id: row.run_id };
    const tr = ask.trace ? await ask.trace(ref) : null;
    const tv = tr && trigVar(tr);
    const trigEnt = (tv && typeof tv.entity_id === 'string' && tv.entity_id) || sourceEntity(row.source);
    out.push({ kind: 'run', key: cur.key, t, run: ref, source: row.source || '', kept: !!tr, trig: tv ? { entity: tv.entity_id || null, to: tv.to_state ? tv.to_state.state : null } : null, row });
    const o = originOf(row);
    if (trigEnt) {
      const prev = latest(await ask.rows(trigEnt, t - WHY_TRIG_BACK, t + 1000), t, (r) => r.state != null && !isRunRow(r), 50);
      if (prev) { cur = { kind: 'state', key: trigEnt, row: prev }; continue; }
    }
    // a script started by a run, or a run whose trigger the logbook didn't keep: its origin
    if (o.kind === 'run' && o.key !== cur.key) {
      const runs = await ask.rows(o.key, t - WHY_RUN_BACK, t + 1000);
      const up = latest(runs, t, isRunRow);
      if (up) { cur = { kind: 'run', key: o.key, row: up }; continue; }
    }
    if (o.kind === 'user' || o.kind === 'action' || (o.kind === 'event' && !trigEnt)) { out.push(o); break; }
    out.push(trigEnt ? { kind: 'gone', key: trigEnt } : { kind: 'trigger', source: row.source || '' });
    break;
  }
  return out;
}

