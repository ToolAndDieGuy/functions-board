import { TPL_RE, toList } from './constants.js';

// Home health (0.25.0): what's worth a look across the home, from what the board read. Pure: everything comes in.
// Every finding is "worth a look", never an error, and never says something is safe to remove.

// ---- conflicts: two automations that start from the same thing and command the same entity opposite ways
// (on and off, open and close, lock and unlock, arm and disarm) or to different values. Two automations turning a light
// on and off from different causes (motion on, motion off) is the usual pattern, so a conflict needs a cause they
// share: the same entity changing to the same state (or any change), the same event, or the same time.
const OPPOSITE = [
  [['turn_on'], ['turn_off']],
  [['open_cover', 'open_valve'], ['close_cover', 'close_valve']],
  [['lock'], ['unlock']],
  [['alarm_arm_away', 'alarm_arm_home', 'alarm_arm_night', 'alarm_arm_vacation', 'alarm_arm_custom_bypass'], ['alarm_disarm']],
];
const SIDE = new Map();
OPPOSITE.forEach(([a, b], i) => { a.forEach((s) => SIDE.set(s, [i, 1])); b.forEach((s) => SIDE.set(s, [i, -1])); });
// services that set a value, and where the value is
export const VALUE_SVC = { set_value: 'value', set_temperature: 'temperature', select_option: 'option', set_cover_position: 'position', set_percentage: 'percentage', set_hvac_mode: 'hvac_mode', set_preset_mode: 'preset_mode' };

// what an action does to an entity: { side: [pair, +1|-1] } or { value } or null (toggle, a template, anything else)
export function intentOf(r) {
  if (r.role !== 'action' || !r.svc) return null;
  if (SIDE.has(r.svc)) return { side: SIDE.get(r.svc) };
  const key = VALUE_SVC[r.svc];
  if (!key) return null;
  const data = (r.act && (r.act.data || r.act.service_data)) || {};
  const v = data[key];
  if (v == null || typeof v === 'object' || (typeof v === 'string' && TPL_RE.test(v))) return null;
  return { value: String(v) };
}

// what an automation starts from: [{ key, to }] (to: a Set of states, or null for any change)
export function causesOf(refs, cfg) {
  const out = [];
  (refs || []).forEach((r) => {
    if (r.role !== 'trigger') return;
    const to = r.tf && Array.isArray(r.tf.to) && r.tf.to.length ? new Set(r.tf.to.map(String)) : null;
    out.push({ key: r.ref, to });
  });
  toList(cfg && (cfg.triggers || cfg.trigger)).forEach((t) => {
    if (!t || (t.trigger || t.platform) !== 'time') return;
    toList(t.at).forEach((at) => { if (typeof at === 'string' && /^\d{1,2}:\d{2}/.test(at)) out.push({ key: 'time@' + at.slice(0, 5).padStart(5, '0'), to: null }); });
  });
  return out;
}
const overlap = (a, b) => a.key === b.key && (!a.to || !b.to || [...a.to].some((x) => b.to.has(x)));

// logic: [{ id, refs, cfg }] (automations; scripts have no triggers of their own and are left out); reached(ref) → the
// entities an action reaches past its own name. → [{ entity, a, b, cause, to, how: 'opposite' | 'values' }], each pair
// of automations once per entity, a and b as { who, svc, value }
export function findConflicts(logic, reached) {
  const autos = (logic || []).filter((x) => x.id.startsWith('automation.'));
  const causes = new Map(autos.map((x) => [x.id, causesOf(x.refs, x.cfg)]));
  const byEnt = new Map();
  autos.forEach((x) => (x.refs || []).forEach((r) => {
    const it = intentOf(r);
    if (!it) return;
    const ents = [r.ref].concat(reached ? reached(r) || [] : []).filter((e) => !/^(area|floor|label|device):/.test(e));
    ents.forEach((e) => {
      if (!byEnt.has(e)) byEnt.set(e, []);
      byEnt.get(e).push(Object.assign({ who: x.id, svc: r.svc }, it));
    });
  }));
  const out = [];
  byEnt.forEach((list, entity) => {
    const seen = new Set();
    list.forEach((a) => list.forEach((b) => {
      if (a.who >= b.who) return;
      const opposite = a.side && b.side && a.side[0] === b.side[0] && a.side[1] !== b.side[1];
      const values = a.value != null && b.value != null && a.svc === b.svc && a.value !== b.value;
      if (!opposite && !values) return;
      const pk = a.who + '|' + b.who;
      if (seen.has(pk)) return;
      let shared = null;
      (causes.get(a.who) || []).some((ca) => (causes.get(b.who) || []).some((cb) => (overlap(ca, cb) ? (shared = { key: ca.key, to: ca.to && cb.to ? [...ca.to].filter((s) => cb.to.has(s)) : [...(ca.to || cb.to || [])] }) : false)));
      if (!shared) return;
      seen.add(pk);
      out.push({ entity, a: { who: a.who, svc: a.svc, value: a.value }, b: { who: b.who, svc: b.svc, value: b.value }, cause: shared.key, to: shared.to, how: opposite ? 'opposite' : 'values' });
    }));
  });
  return out.sort((x, y) => (x.entity < y.entity ? -1 : x.entity > y.entity ? 1 : 0));
}

// conflicts as a function's problems (worth a look): the entity, the two automations, what they share
export function conflictProblems(conflicts) {
  return (conflicts || []).map((c) => ({ kind: 'x_conflict', ref: c.entity, by: [c.a.who, c.b.who], sev: 'warn', conf: c }));
}

// ---- helpers nothing uses: UI helpers no automation, script, helper, group, scene, Node-RED flow or dashboard the
// board looked through names. A person may still use one by hand, or another integration may: the words say so.
export const ORPHAN_DOMAINS = new Set(['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule']);
export function findOrphans(helpers, uses) {
  return (helpers || []).filter((id) => !uses.used(id)).sort();
}

// ---- configuration: automations Home Assistant couldn't load (their config has an error), ones set up in YAML without
// an id (no traces are kept, and they can't be edited in the UI), and automations or scripts sharing a name.
// items: [{ id, name, state, hasId }]
export function findConfigIssues(items) {
  const out = [];
  const autos = (items || []).filter((x) => x.id.startsWith('automation.'));
  autos.forEach((x) => {
    if (x.state === 'unavailable') out.push({ kind: 'not_loaded', id: x.id });
    else if (!x.hasId) out.push({ kind: 'no_id', id: x.id });
  });
  const byName = new Map();
  (items || []).forEach((x) => {
    const k = String(x.name || '').trim().toLowerCase();
    if (!k) return;
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(x.id);
  });
  byName.forEach((ids) => { if (ids.length > 1) out.push({ kind: 'same_name', id: ids.slice().sort()[0], ids: ids.slice().sort() }); });
  return out;
}

// ---- runs, from the traces Home Assistant keeps (trace/list; the last few runs of each automation): the newest run
// ended in an error; runs skipped because it was still running (its mode); or its kept runs all started within a minute.
// traces: trace/list's summaries; idOf(item_id) → the automation's entity id (null: not one of them)
export const BUSY_RUNS = 5, BUSY_SECS = 60;
export function findRunIssues(traces, idOf) {
  const by = new Map();
  (traces || []).forEach((t) => {
    const id = t && idOf(t.item_id);
    if (!id || !t.timestamp || !t.timestamp.start) return;
    if (!by.has(id)) by.set(id, []);
    by.get(id).push(t);
  });
  const out = [];
  by.forEach((runs, id) => {
    runs.sort((a, b) => Date.parse(b.timestamp.start) - Date.parse(a.timestamp.start));
    const last = runs[0];
    if (last.script_execution === 'error' || (last.error && last.state === 'stopped')) out.push({ kind: 'error', id, at: last.timestamp.start, msg: last.error || '' });
    const skipped = runs.filter((r) => r.script_execution === 'failed_single' || r.script_execution === 'failed_max_runs').length;
    if (skipped) out.push({ kind: 'skipped', id, n: skipped, of: runs.length });
    if (runs.length >= BUSY_RUNS) {
      const secs = (Date.parse(last.timestamp.start) - Date.parse(runs[runs.length - 1].timestamp.start)) / 1000;
      if (secs <= BUSY_SECS) out.push({ kind: 'busy', id, n: runs.length, secs: Math.max(1, Math.round(secs)), at: last.timestamp.start });
    }
  });
  const rank = { error: 0, skipped: 1, busy: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.id < b.id ? -1 : 1));
}
