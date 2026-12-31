import { TPL_RE, toList, trigList } from './constants.js';
import { tplSig } from './tpltrue.js';
import { FIXED_STATES } from './states.js';
import { COMMON_ATTRS, DOMAIN_ATTRS, UNRECORDED_ATTRS } from './attrs.js';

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
  // (0.37.1, a third review: 28) a step turned off (or under one) does nothing: no conflict
  if (r.role !== 'action' || !r.svc || r.off) return null;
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
    if (r.role !== 'trigger' || r.off) return;
    const to = r.tf && Array.isArray(r.tf.to) && r.tf.to.length ? new Set(r.tf.to.map(String)) : null;
    out.push({ key: r.ref, to, trig: r.trig || null });
  });
  // (rc21) every time trigger, one inside a group too
  trigList(toList(cfg && (cfg.triggers || cfg.trigger))).forEach((t) => {
    if (t.enabled === false || (t.trigger || t.platform) !== 'time') return;
    toList(t.at).forEach((at) => { const k = timeKey(at); if (k) out.push({ key: k, to: null, trig: t }); });
  });
  return out;
}
// (rc21) two triggers on one cause that no single moment can start both of: a time on days that share none, a number
// below one bound and above a higher one, an event told apart by a plain value in its data. Only what is written out
// plainly on both: a template, or anything else that can't be read, may well be both
const numOf = (v) => (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) ? +v : null);
export function neverBoth(a, b) {
  if (!a || !b) return false;
  const pa = a.trigger || a.platform, pb = b.trigger || b.platform;
  if (pa !== pb) return false;
  if (pa === 'time') {
    const da = toList(a.weekday).map(String), db = toList(b.weekday).map(String);
    return da.length > 0 && db.length > 0 && !da.some((d) => db.includes(d));
  }
  if (pa === 'numeric_state') {
    if ((a.attribute || '') !== (b.attribute || '') || a.value_template || b.value_template) return false;
    const lo = (t) => (t.above == null ? -Infinity : numOf(t.above)), hi = (t) => (t.below == null ? Infinity : numOf(t.below));
    if ([lo(a), hi(a), lo(b), hi(b)].some((x) => x == null)) return false;
    return Math.max(lo(a), lo(b)) >= Math.min(hi(a), hi(b));
  }
  if (pa === 'event') {
    const da = a.event_data, db = b.event_data, plain = (v) => (typeof v === 'string' && !TPL_RE.test(v)) || typeof v === 'number' || typeof v === 'boolean';
    if (!da || !db || typeof da !== 'object' || typeof db !== 'object') return false;
    return Object.keys(da).some((k) => k in db && plain(da[k]) && plain(db[k]) && da[k] !== db[k]);
  }
  return false;
}
// (0.36.4, B10) a time as Home Assistant reads it (H:MM or H:MM:SS, its own cv.time), to the second: 7:30 and 07:30:00
// are one time, 07:30:00 and 07:30:45 two. An entity's time (at: input_datetime.x) or anything else isn't one
export function timeKey(at) {
  const m = typeof at === 'string' && /^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(at);
  if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) return null;
  return 'time@' + [m[1], m[2], m[3] || '0'].map((x) => String(+x).padStart(2, '0')).join(':');
}
// (0.36.4, B09) a blueprint's automation or script as only its inputs (Home Assistant couldn't fill it in): nothing to
// read. One the board read filled in (blueprint/substitute) is read like any other
export const inputsOnly = (cfg) => !!(cfg && cfg.use_blueprint) && !['triggers', 'trigger', 'actions', 'action', 'sequence', 'conditions', 'condition'].some((k) => k in cfg);
const overlap = (a, b) => a.key === b.key && (!a.to || !b.to || [...a.to].some((x) => b.to.has(x))) && !neverBoth(a.trig, b.trig);

// logic: [{ id, refs, cfg }] (automations; scripts have no triggers of their own and are left out); reached(ref) → the
// entities an action reaches past its own name. → [{ entity, a, b, cause, to, causes, how: 'opposite' | 'values' }], each pair
// of automations once per entity, a and b as { who, svc, value }. causes (0.39.0b3): everything the two both start from
// ([{ key, to }]); cause and to are the first of them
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
      // (every one: a word said of the pair is said of what they share now, and another shared start later is another question)
      const all = [];
      (causes.get(a.who) || []).forEach((ca) => (causes.get(b.who) || []).forEach((cb) => { if (overlap(ca, cb) && !all.some((x) => x.key === ca.key)) all.push({ key: ca.key, to: ca.to && cb.to ? [...ca.to].filter((s) => cb.to.has(s)) : [...(ca.to || cb.to || [])] }); }));
      if (!all.length) return;
      const shared = all[0];
      seen.add(pk);
      out.push({ entity, a: { who: a.who, svc: a.svc, value: a.value }, b: { who: b.who, svc: b.svc, value: b.value }, cause: shared.key, to: shared.to, causes: all, how: opposite ? 'opposite' : 'values' });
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
export const BUSY_RUNS = 5;
export const BUSY_SECS = 60;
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
      // (0.38.0rc20) the newest BUSY_RUNS of them: measured to the oldest run kept, an automation keeping more traces
      // than that never looked busy
      const secs = (Date.parse(last.timestamp.start) - Date.parse(runs[BUSY_RUNS - 1].timestamp.start)) / 1000;
      const n = runs.filter((r) => (Date.parse(last.timestamp.start) - Date.parse(r.timestamp.start)) / 1000 <= BUSY_SECS).length;
      if (secs <= BUSY_SECS) out.push({ kind: 'busy', id, n, secs: Math.max(1, Math.round(secs)), at: last.timestamp.start });
    }
  });
  const rank = { error: 0, skipped: 1, busy: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.id < b.id ? -1 : 1));
}

// ---- (0.34.0) what an automation or script asks of the home that can't happen, read from its config alone:
//   trigger_id  a condition looking for a trigger id none of the automation's triggers has (it can never match);
//   wrong_kind  an action of one kind handed an entity of another (input_number.set_value on a number entity does
//               nothing, and the automation carries on as if it had);
//   never_state a trigger or condition waiting for a state the entity is never in, where Home Assistant keeps its
//               states to a fixed set (FIXED_STATES, generated from its own enums) or the entity lists its options.
// items: [{ id, cfg }]; ctx: { state(id) → Home Assistant's state object or null }
// Each finding: { kind, id (the automation or script), at (where, in words of the config: 'triggers', 'actions' …),
// plus trigger_id: tid; wrong_kind: action, ent; never_state: ent, value, near (the state it likely meant), opts }
const EID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const INPUT_EID = /^input_(select|text|number|boolean|datetime)\.[a-z0-9_]+$/;
// the kinds of entity an action of that kind acts on (its domain is the entity's): Home Assistant's entity domains
// with actions of their own. An action of any other domain (homeassistant.turn_on, an integration's own) can take any.
export const ENTITY_ACTION_DOMAINS = new Set(['alarm_control_panel', 'automation', 'button', 'calendar', 'camera', 'climate',
  'counter', 'cover', 'date', 'datetime', 'event', 'fan', 'humidifier', 'image', 'input_boolean', 'input_button',
  'input_datetime', 'input_number', 'input_select', 'input_text', 'lawn_mower', 'light', 'lock', 'media_player', 'notify',
  'number', 'remote', 'scene', 'schedule', 'script', 'select', 'siren', 'switch', 'text', 'time', 'timer', 'todo', 'tts',
  'update', 'vacuum', 'valve', 'water_heater', 'weather']);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
// where a finding is: the part of the config it's under (a wait's triggers count as an action's)
const PLACE = { triggers: 'trigger', trigger: 'trigger', conditions: 'condition', condition: 'condition', actions: 'action', action: 'action', sequence: 'action', wait_for_trigger: 'action' };
const literalIds = (v) => list(v).filter((x) => typeof x === 'string' && EID.test(x));
export function findLogicIssues(items, ctx) {
  const out = [], seen = new Set();
  const push = (f) => { const k = JSON.stringify(f); if (!seen.has(k)) { seen.add(k); out.push(f); } };
  (items || []).forEach(({ id, cfg }) => {
    if (!cfg || typeof cfg !== 'object' || inputsOnly(cfg)) return;
    const auto = id.startsWith('automation.');
    const trigs = list(cfg.triggers || cfg.trigger);
    // a trigger's id is its own, or its place in the list ("0", "1" …) when it has none
    const tids = new Set(trigs.map((t, i) => (t && typeof t === 'object' && t.id != null ? String(t.id) : String(i))));
    (function walk(v, at, inTrig) {
      if (Array.isArray(v)) { v.forEach((x) => walk(x, at, inTrig)); return; }
      if (!v || typeof v !== 'object') return;
      // a trigger condition: only an automation's triggers have ids
      if (auto && v.condition === 'trigger' && v.id != null) {
        list(v.id).forEach((t) => { if ((typeof t === 'string' || typeof t === 'number') && !TPL_RE.test(String(t)) && !tids.has(String(t))) push({ kind: 'trigger_id', id, at, tid: String(t) }); });
      }
      // an action handed an entity of another kind (a group's members are found by Home Assistant: left alone)
      const svc = typeof v.action === 'string' ? v.action : typeof v.service === 'string' ? v.service : null;
      if (svc && !TPL_RE.test(svc) && svc.includes('.')) {
        const dom = svc.slice(0, svc.indexOf('.')), name = svc.slice(svc.indexOf('.') + 1);
        // a script called by name takes its own fields (an entity_id among them is the script's, not a target), a
        // legacy notify or text-to-speech action its own data: only their entity actions are held to their kind
        const own = (dom === 'script' && !['turn_on', 'turn_off', 'toggle'].includes(name)) || (dom === 'notify' && name !== 'send_message')
          || (dom === 'tts' && !['speak', 'clear_cache'].includes(name));
        if (ENTITY_ACTION_DOMAINS.has(dom) && !own) {
          const ents = [...literalIds(v.target && v.target.entity_id), ...literalIds(v.data && v.data.entity_id), ...literalIds(v.entity_id)];
          ents.forEach((e) => { const d = e.split('.')[0]; if (d !== dom && d !== 'group') push({ kind: 'wrong_kind', id, at, action: svc, ent: e }); });
        }
      }
      // a state trigger's to / from, a state condition's state: a state the entity is never in
      const isTrig = inTrig && (v.trigger === 'state' || v.platform === 'state');
      const isCond = v.condition === 'state';
      if ((isTrig || isCond) && v.attribute == null) {
        const vals = isTrig ? [...list(v.to), ...list(v.from)] : list(v.state);
        literalIds(v.entity_id).forEach((e) => {
          const st = ctx.state(e), dom = e.split('.')[0], opts = st && st.attributes && Array.isArray(st.attributes.options) ? st.attributes.options.map(String) : null;
          const fixed = FIXED_STATES[dom] || opts;
          if (!fixed || !st) return;
          const ok = new Set([...fixed, st.state, 'unavailable', 'unknown']);
          vals.forEach((x) => {
            if (x == null || typeof x === 'object') return;
            const s = String(x);
            if (TPL_RE.test(s) || INPUT_EID.test(s) || ok.has(s)) return;
            // the state it likely meant: the same but for case or spaces, else one it starts with or that starts with it
            const low = s.toLowerCase().trim().replace(/[\s-]+/g, '_'), all = [...ok];
            const near = all.find((o) => o.toLowerCase() === low) || (low.length >= 3 ? all.find((o) => o.length >= 3 && (low.startsWith(o.toLowerCase()) || o.toLowerCase().startsWith(low))) : null) || null;
            push({ kind: 'never_state', id, at, ent: e, value: s, near, opts: !FIXED_STATES[dom] });
          });
        });
      }
      Object.entries(v).forEach(([k, x]) => walk(x, PLACE[k] || at, inTrig || k === 'triggers' || k === 'trigger' || k === 'wait_for_trigger'));
    })(cfg, 'action', false);
  });
  const rank = { never_state: 0, wrong_kind: 1, trigger_id: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// ---- (0.34.0) what reads something that's gone: a group's or a scene's members (their state's entity_id), a helper's
// sources (functions_board/sources), a dashboard's cards. exists(id) → the entity is in Home Assistant (a state or a
// registry entry); dashIds(cfg) → the entity ids a dashboard's config names
// → [{ kind: group | scene | helper | dashboard, who, title?, gone: [ids] }]
export function findGoneReads(o, exists) {
  const out = [];
  const gone = (ids) => [...new Set(ids)].filter((x) => typeof x === 'string' && EID.test(x) && !exists(x)).sort();
  Object.values(o.states || {}).forEach((st) => {
    const id = st.entity_id, dom = id.split('.')[0];
    if (dom !== 'group' && dom !== 'scene' && !(o.isGroup && o.isGroup(id))) return;
    const g = gone(list(st.attributes && st.attributes.entity_id));
    if (g.length) out.push({ kind: dom === 'scene' ? 'scene' : 'group', who: id, gone: g });
  });
  Object.entries(o.sources || {}).forEach(([hid, src]) => {
    const g = gone((src && src.entities) || []);
    if (g.length) out.push({ kind: 'helper', who: hid, gone: g });
  });
  (o.dashboards || []).forEach((d) => {
    const g = gone(o.dashIds ? o.dashIds(d.cfg) : []);
    if (g.length) out.push({ kind: 'dashboard', who: 'dash:' + (d.id || 'default'), path: d.path, title: d.title || '', gone: g });
  });
  const rank = { helper: 0, group: 1, scene: 2, dashboard: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.who < b.who ? -1 : 1));
}

// (0.39.0b11) An entity that is gone is one row, however many name it: it is one thing to put right for all of them. One named in two
// places or more is a row of its own, with all that name it, the most first (lost), and is taken out of theirs (gone, broken). A place
// is a function, the automations and scripts in none, and each helper, group, scene and dashboard by itself; what one place alone
// names is told there: in that function's Problems, under Configuration (broken), or beside the group or dashboard (gone).
// missing: findProblems' of every automation and script; gone: findGoneReads'; broken: findProblems' of those in no function.
// placesOf(who, p) → the places one of them is in; none: said there to be fine, and it isn't among those that name it
// → { lost: [{ id, by: [{ who, kind: logic | helper | group | scene | dashboard, title, path }] }], gone, broken }
export function goneOnce({ missing = [], gone = [], broken = [] }, placesOf) {
  const by = new Map(), add = (id, x, places) => { const e = by.get(id) || { l: [], at: new Set() }; if (!e.l.some((y) => y.who === x.who)) e.l.push(x); places.forEach((p) => e.at.add(p)); by.set(id, e); };
  missing.filter((p) => p.kind === 'e_missing').forEach((p) => p.by.forEach((who) => { const at = placesOf(who, p); if (at.length) add(p.ref, { who, kind: 'logic' }, at); }));
  gone.forEach((r) => r.gone.forEach((id) => add(id, { who: r.who, kind: r.kind, title: r.title || '', path: r.path }, [r.who])));
  const lost = [...by].filter(([, e]) => e.at.size > 1).map(([id, e]) => ({ id, by: e.l })).sort((a, b) => b.by.length - a.by.length || (a.id < b.id ? -1 : 1));
  const told = new Set(lost.map((x) => x.id));
  return { lost, broken: broken.filter((p) => p.kind !== 'e_missing' || !told.has(p.ref)),
    gone: gone.map((r) => Object.assign({}, r, { gone: r.gone.filter((id) => !told.has(id)) })).filter((r) => r.gone.length) };
}

// ---- (0.34.0) blueprints nothing uses: each one's path, against the automations' and scripts' use_blueprint
// (0.38.0rc13) which only a config as it was written has: Home Assistant answers automation/config with the blueprint
// filled in, so those left here are asked of Home Assistant itself (search/related, ui/health.js)
// bps: { automation: { path: meta }, script: { path: meta } } (blueprint/list); cfgs: every config read
// items: [{ id, cfg }]. (0.36.4, D13) by domain and path: an automation blueprint and a script blueprint can share a path
export function findUnusedBlueprints(bps, items) {
  const used = new Set((items || []).filter((x) => x && x.id && x.cfg && x.cfg.use_blueprint && x.cfg.use_blueprint.path).map((x) => x.id.split('.')[0] + '|' + x.cfg.use_blueprint.path));
  const out = [];
  ['automation', 'script'].forEach((dom) => Object.entries((bps && bps[dom]) || {}).forEach(([path, b]) => {
    if (!used.has(dom + '|' + path) && !(b && b.error)) out.push({ dom, path, name: (b && b.metadata && b.metadata.name) || path });
  }));
  return out.sort((a, b) => (a.dom + a.path < b.dom + b.path ? -1 : 1));
}

// ---- (0.35.0) an attribute an entity never has: a state or numeric_state trigger's or condition's `attribute`, and a
// template's state_attr / is_state_attr / states.<id>.attributes.<name>, held to what the recorder's history shows the
// entity had (and what it has now). Never reported: an attribute Home Assistant itself names for any entity or for that
// kind (one may show only in some states: a light's brightness while it's on), one some entity keeps out of the
// recorder (lib/attrs.js, generated from Home Assistant's code), an entity with no history, one recorded without its
// attributes, or one that stayed in one state the whole time (an attribute of another state can't have shown).
const ATTR_TPL = [
  /\b(?:is_)?state_attr\(\s*(['"])([a-z0-9_]+\.[a-z0-9_]+)\1\s*,\s*(['"])([^'"{}]+)\3/g,
  /(['"])([a-z0-9_]+\.[a-z0-9_]+)\1\s*\|\s*(?:is_)?state_attr\(\s*(['"])([^'"{}]+)\3/g,
];
const ATTR_DOT = /\bstates\.([a-z0-9_]+)\.([a-z0-9_]+)\.attributes(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([^'"]+)['"]\s*\])/g;
// → [{ id, at, ent, attr }]
export function attrRefs(items) {
  const out = [], seen = new Set();
  const push = (r) => { const k = r.id + '|' + r.ent + '|' + r.attr + '|' + r.at; if (!seen.has(k)) { seen.add(k); out.push(r); } };
  (items || []).forEach(({ id, cfg }) => {
    if (!cfg || typeof cfg !== 'object' || inputsOnly(cfg)) return;
    (function walk(v, at, inTrig) {
      if (typeof v === 'string') {
        if (!TPL_RE.test(v)) return;
        ATTR_TPL.forEach((re) => { re.lastIndex = 0; let m; while ((m = re.exec(v))) push({ id, at, ent: m[2], attr: m[4] }); });
        ATTR_DOT.lastIndex = 0;
        let m;
        while ((m = ATTR_DOT.exec(v))) { const a = m[3] || m[4]; if (a && !['get', 'items', 'keys', 'values'].includes(a)) push({ id, at, ent: m[1] + '.' + m[2], attr: a }); }
        return;
      }
      if (Array.isArray(v)) { v.forEach((x) => walk(x, at, inTrig)); return; }
      if (!v || typeof v !== 'object') return;
      const kind = inTrig ? (v.trigger || v.platform) : v.condition;
      if ((kind === 'state' || kind === 'numeric_state') && typeof v.attribute === 'string' && !TPL_RE.test(v.attribute)) {
        literalIds(v.entity_id).forEach((e) => push({ id, at, ent: e, attr: v.attribute }));
      }
      Object.entries(v).forEach(([k, x]) => walk(x, PLACE[k] || at, inTrig || k === 'triggers' || k === 'trigger' || k === 'wait_for_trigger'));
    })(cfg, 'action', false);
  });
  return out;
}

// the recorder's history (history/history_during_period with attributes, compressed rows: s, a, lu/lc) → per entity
// { attrs: Set, states: Set, rows, withAttrs (rows that carried attributes), from (ms, its first row) }
export function attrSeen(hist) {
  const out = {};
  Object.entries(hist || {}).forEach(([id, rows]) => {
    if (!Array.isArray(rows)) return;
    const h = { attrs: new Set(), states: new Set(), rows: 0, withAttrs: 0, from: null };
    rows.forEach((r) => {
      if (!r) return;
      h.rows++;
      if (r.s != null) h.states.add(String(r.s));
      const t = (r.lu != null ? r.lu : r.lc);
      if (t != null && (h.from == null || t * 1000 < h.from)) h.from = Math.round(t * 1000);
      if (r.a && typeof r.a === 'object') { const ks = Object.keys(r.a); if (ks.length) h.withAttrs++; ks.forEach((k) => h.attrs.add(k)); }
    });
    out[id] = h;
  });
  return out;
}

const COMMON = new Set(COMMON_ATTRS), UNREC = new Set(UNRECORDED_ATTRS);
const DOMAIN = Object.fromEntries(Object.entries(DOMAIN_ATTRS).map(([d, l]) => [d, new Set(l)]));
// a small edit distance, for the attribute it likely meant
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// refs: attrRefs(); seen: attrSeen(); ctx: { state(id) } → [{ kind: 'unknown_attr', id, at, ent, attr, near, has: [names], from }]
export function findAttrIssues(refs, seen, ctx) {
  const out = [];
  (refs || []).forEach((r) => {
    const st = ctx.state(r.ent), h = seen && seen[r.ent];
    if (!st || !h || !h.rows || !h.withAttrs) return;
    const dom = r.ent.split('.')[0], known = DOMAIN[dom] || new Set();
    if (COMMON.has(r.attr) || known.has(r.attr) || UNREC.has(r.attr)) return;
    const has = new Set([...h.attrs, ...Object.keys(st.attributes || {})]);
    if (has.has(r.attr)) return;
    const states = new Set([...h.states, String(st.state)]);
    states.delete('unavailable'); states.delete('unknown');
    if (states.size < 2) return;
    const cand = [...new Set([...has, ...known])], low = r.attr.toLowerCase().replace(/[\s-]+/g, '_');
    const near = cand.find((c) => c.toLowerCase() === low)
      || (low.length >= 4 ? cand.map((c) => [c, lev(low, c.toLowerCase())]).filter(([, n]) => n <= 2).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([c]) => c)[0] : null)
      || (low.length >= 4 ? cand.find((c) => c.length >= 4 && (c.startsWith(low) || low.startsWith(c))) : null) || null;
    out.push({ kind: 'unknown_attr', id: r.id, at: r.at, ent: r.ent, attr: r.attr, near, has: [...has].filter((x) => x !== 'friendly_name').sort(), from: h.from });
  });
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.ent < b.ent ? -1 : a.ent > b.ent ? 1 : a.attr < b.attr ? -1 : 1));
}

// (0.37.0) Home health's sections in the order of its tabs, and how many each has to say, from one look's results
// (`res`, as ui/health.js keeps it). `tpl` is null until the templates have been read (slow: only on the page), and
// `logic` counts the attribute findings only once the history has been read. Home's card and the page's tabs both
// count with this, so they can't disagree.
export const HEALTH_TABS = ['conf', 'logic', 'tpl', 'gone', 'orph', 'cfg', 'runs', 'park'];
// each section's word in the page's address (/-/health/conflicts): what a link or a bookmark carries, so never renamed
export const HEALTH_ADDR = { conf: 'conflicts', logic: 'steps', tpl: 'templates', gone: 'gone', orph: 'unused', cfg: 'configuration', runs: 'runs', park: 'parked' };
// (0.38.0) a parked piece worth a look: no saved version has it (nothing will put it back), or it is an automation
// that is on (parked means off: someone turned it on, and it runs outside any function)
export const parkedFlag = (p) => (!p ? null : !(p.versions || []).length ? 'orphan' : p.running ? 'running' : null);
// (0.39.0b7) the order they show in: those with something in them first, then (0.39.0b9) those that couldn't look at all there is
// (miss: healthMissed), each in its usual order
export const healthOrder = (n, miss = {}) => { const at = (k) => (n && n[k] > 0 ? 0 : miss[k] ? 1 : 2); return HEALTH_TABS.slice().sort((a, b) => at(a) - at(b)); };
export const healthTabOf = (word) => HEALTH_TABS.find((k) => HEALTH_ADDR[k] === word) || null;
export function healthCounts(res) {
  const r = res || {}, len = (x) => (Array.isArray(x) ? x.length : 0);
  return {
    conf: len(r.conflicts),
    logic: len(r.logicIssues) + (r.attr ? len(r.attr.list) : 0),
    tpl: r.tpl ? len(r.tpl.list) + (r.truth ? len(r.truth.list) : 0) : null,
    gone: len(r.gone) + len(r.lost),
    orph: len(r.orphans) + len(r.blueprints),
    cfg: len(r.config) + len(r.broken),
    runs: len(r.runs) + len(r.early),
    // (0.38.0) parked pieces worth a look; not read yet is not counted (null, never 0)
    park: r.parked ? len((r.parked.parked || []).filter((p) => parkedFlag(p))) : null,
    // (0.37.0) templates not true in a while, alone: Home's light look counts these before the traps are read
    truth: r.truth ? len(r.truth.list) : null,
    // (0.39.0b8) of cfg, the ones that are no fault and that only a text editor can end (an automation written in YAML
    // without an id): listed and counted on the page, and left out of what Home says is worth a look (healthLook)
    cfgIdle: Array.isArray(r.config) ? r.config.filter((x) => x.kind === 'no_id').length : 0,
  };
}
// (0.39.0b9) which of the sections couldn't look at all there is: { section: true }. One that found nothing says so only of what was
// read, and one that wasn't read at all is never "nothing found". (One still being read is null in healthCounts, and not here.)
export function healthMissed(res) {
  const r = res || {}, k = r.looked || {}, logic = k.read < k.logic, t = r.tpl, w = r.truth, out = {
    conf: logic,
    logic: logic || !!(r.attr && (r.attr.missed || r.attr.capped)),
    tpl: logic || !!(t && (t.missed || t.capped)) || !!(w && w.missed),
    // (0.39.0b12: what automations and scripts name is in it since 0.39.0b11)
    gone: logic || !!k.helpersMissed || k.srcUnread > 0 || k.dashMissed > 0,
    orph: k.complete === false || r.bpMissed > 0,
    cfg: logic,
    runs: !!r.runsMissed || !!r.earlyMissed,
    park: r.parked === null,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}
// what of a section Home counts as worth a look (null: not looked at yet)
export const healthLook = (n, k) => (k === 'cfg' && n.cfg != null ? n.cfg - (n.cfgIdle || 0) : n[k]);
// the automations whose last run failed, as Home health lists them: Home's cards go by the same list
export const lastFailed = (res) => ((res && res.runs) || []).filter((x) => x.kind === 'error').map((x) => x.id);

// ---- (0.39.0b8) dismissing one. Every row of Home health's own lists can be dismissed, as a function's problems can: kept by the
// integration for every board (setaside.py: kind "found"), by whose it is and a mark of what was found; `sig` is what may change of
// it, and once that is another it is listed again (a run that failed again, a dashboard that lost one more). Conflicts, templates
// not true in a while and automations that aren't as usual have words of their own for it, kept in the same place.
// FOUND[list](x) → [the entity it is of (or a name shaped like one: a dashboard, a blueprint), [what was found], what may change]
// (0.39.0b9) ... or, where what changes is only how many there are of it, { n }: listed again once it is clearly worse, twice as many
// and at least WORSE more. Runs skipped, or that came too fast, stayed dismissed however bad they got
const WORSE = 3;
const covers = (kept, now) => { const [a, b] = [kept, now].map((s) => /^n(\d+)$/.exec(s)); return b ? !a || +b[1] < 2 * +a[1] || +b[1] < +a[1] + WORSE : kept === now; };
const named = (kind, s) => kind + '.' + (String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_') || '_').slice(0, 80);
const FOUND = {
  logicIssues: (x) => [x.id, [x.kind, x.at, x.ent, x.value, x.action, x.tid]],
  attr: (x) => [x.id, [x.kind, x.at, x.ent, x.attr]],
  tpl: (x) => [x.id, ['trap', x.path], [x.template, x.traps.map((t) => t.id)]],
  gone: (x) => [x.kind === 'dashboard' ? named('dashboard', x.path || x.title) : x.who, ['gone', x.kind, x.kind === 'dashboard' ? x.path || x.title : ''], x.gone.slice().sort()],
  lost: (x) => [x.id, ['lost'], x.by.map((y) => y.who).sort()],
  orphans: (id) => [id, ['unused']],
  blueprints: (b) => [named('blueprint', b.path), ['unused', b.dom, b.path]],
  config: (x) => [x.id, [x.kind], x.ids || ''],
  broken: (p) => [p.by[0], ['broken', p.kind, p.ref], p.by],
  runs: (x) => [x.id, ['run', x.kind], x.kind === 'error' ? x.at : { n: x.n }],
};
export function foundKey(list, x) {
  const [ent, what, may] = FOUND[list](x);
  return { key: `found:${tplSig(JSON.stringify([list, ...what])).replace(':', '')}|${ent}`, sig: !may ? '' : may.n != null ? 'n' + may.n : tplSig(JSON.stringify(may)) };
}
// Those dismissed (aside: { key: { level, sig } }, as the integration keeps them) taken out of every list, and back where they
// were when they no longer are: done again whenever either changes. foundDismissed(res, list): those taken out of one. (Beside
// each list, on what holds it: { all, shown, dis }; a list read anew is another array, and starts again.)
const holder = (res, list) => (list === 'tpl' || list === 'attr' ? [res[list], 'list'] : [res, list]);
export function setFound(res, aside) {
  const is = (list, x) => { const { key, sig } = foundKey(list, x), r = (aside || {})[key]; return !!r && r.level === 'meant' && covers(r.sig || '', sig); };
  Object.keys(FOUND).forEach((list) => {
    const [host, at] = holder(res, list);
    if (!host || !Array.isArray(host[at])) return;
    const by = host.found || (host.found = {}), was = by[at], all = was && was.shown === host[at] ? was.all : host[at];
    by[at] = { all, shown: all.filter((x) => !is(list, x)), dis: all.filter((x) => is(list, x)) };
    host[at] = by[at].shown;
  });
  return res;
}
export function foundDismissed(res, list) { const [host, at] = holder(res, list); return (host && host.found && host.found[at] && host.found[at].dis) || []; }
