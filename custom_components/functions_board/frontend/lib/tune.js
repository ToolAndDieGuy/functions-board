// The Tune panel's config editing (0.24.0): what in an automation's or script's stored config is worth tuning, and an
// edit made in place, value by value, at a known path. Lossless by design: the stored config is never rebuilt from a
// model of the board's own. A step or key this doesn't know passes through untouched (the same object), and a value
// set back to what it was is the original again, so a config with nothing changed saves exactly as it was read.
// Not here on purpose: adding, moving or deleting steps, and raw YAML. Home Assistant's editor does those.
import { canon, trigFlat } from './constants.js';
import { T } from './i18n.js';
import { settingOf } from './setting.js';

export const TUNE_MODES = ['single', 'restart', 'queued', 'parallel'];
export const isTpl = (v) => typeof v === 'string' && /\{\{|\{%/.test(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// ---- paths
export function tuneGet(obj, path) {
  let o = obj;
  for (const k of path) { if (o == null || typeof o !== 'object') return undefined; o = o[k]; }
  return o;
}
// a copy with only the value at path changed (every branch off the path is the same object); v undefined: the key goes
export function tuneSet(obj, path, v) {
  if (!path.length) return v;
  const [k, ...rest] = path;
  const here = obj == null ? (typeof k === 'number' ? [] : {}) : obj;
  const copy = Array.isArray(here) ? here.slice() : Object.assign({}, here);
  const next = rest.length ? tuneSet(here[k], rest, v) : v;
  if (next === undefined && !Array.isArray(copy)) delete copy[k]; else copy[k] = next;
  return copy;
}
// set a value, but one set back to what base had is base's own (its form and key order), and a value that's the
// default where base had none takes no key
export function tunePut(draft, base, path, v, dflt) {
  const was = tuneGet(base, path);
  if (was !== undefined && canon(was) === canon(v)) return tuneSet(draft, path, was);
  if (was === undefined && dflt !== undefined && canon(v) === canon(dflt)) return tuneSet(draft, path, undefined);
  return tuneSet(draft, path, v);
}
// the paths where two configs differ (a value, a key added or gone; a list of another length is one change)
export function tuneEdits(a, b, path = [], out = []) {
  if (a === b) return out;
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) { a.forEach((x, i) => tuneEdits(x, b[i], path.concat(i), out)); return out; }
  if (isObj(a) && isObj(b)) {
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach((k) => tuneEdits(a[k], b[k], path.concat(k), out));
    return out;
  }
  if (canon(a) !== canon(b)) out.push(path);
  return out;
}
export const pathKey = (p) => JSON.stringify(p);

// ---- durations, as Home Assistant takes them: seconds, "HH:MM", "HH:MM:SS", or { days, hours, minutes, seconds,
// milliseconds }. null for a template or anything else (shown, not tuned)
const UNITS = [['days', 86400000], ['hours', 3600000], ['minutes', 60000], ['seconds', 1000], ['milliseconds', 1]];
const UNIT = Object.fromEntries(UNITS);
export function durSecs(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^\d+(\.\d+)?$/.test(s)) return +s;
    const m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
    return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (m[3] ? +m[3] : 0) : null;
  }
  if (isObj(v)) {
    const ks = Object.keys(v);
    if (!ks.length || ks.some((k) => !UNIT[k] || typeof v[k] !== 'number' || !Number.isFinite(v[k]) || v[k] < 0)) return null;
    return ks.reduce((t, k) => t + v[k] * UNIT[k], 0) / 1000;
  }
  return null;
}
// seconds written the way like was: a number stays a number, "00:05:00" stays a string of that form, a mapping keeps
// its keys (adding a smaller one only when the value needs it: 5 min 30 s in { minutes: 5 } is { minutes: 5, seconds: 30 })
export function durLike(secs, like) {
  const ms = Math.round(secs * 1000);
  if (typeof like === 'number') return ms / 1000;
  if (typeof like === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(like)) return String(ms / 1000);
  if (typeof like === 'string') {
    const parts = like.trim().split(':'), w = Math.max(2, parts[0].length);
    // (0.36.5, D11) a part of a second is kept (Home Assistant reads "00:00:00.5"), never rounded to a whole one
    const h = Math.floor(ms / 3600000), mi = Math.floor((ms % 3600000) / 60000), sms = ms % 60000, se = Math.floor(sms / 1000), frac = sms % 1000;
    const p2 = (n) => String(n).padStart(2, '0'), sec = p2(se) + (frac ? '.' + String(frac).padStart(3, '0').replace(/0+$/, '') : '');
    return parts.length === 2 && !sms ? `${String(h).padStart(w, '0')}:${p2(mi)}` : `${String(h).padStart(w, '0')}:${p2(mi)}:${sec}`;
  }
  const on = new Set(isObj(like) ? Object.keys(like).filter((k) => UNIT[k]) : []);
  if (!on.size) ['hours', 'minutes', 'seconds'].forEach((k) => on.add(k));
  // the smallest unit in use must divide the value; add smaller ones until it does
  for (;;) {
    const small = UNITS.filter(([k]) => on.has(k)).pop()[0];
    if (small === 'milliseconds' || ms % UNIT[small] === 0) break;
    on.add(UNITS[UNITS.findIndex(([k]) => k === small) + 1][0]);
  }
  const out = {};
  let rest = ms;
  // in the order like had them, then the added ones from largest
  const keys = UNITS.map(([k]) => k).filter((k) => on.has(k));
  keys.forEach((k) => { const q = Math.floor(rest / UNIT[k]); out[k] = q; rest -= q * UNIT[k]; });
  const order = (isObj(like) ? Object.keys(like).filter((k) => on.has(k)) : []).concat(keys.filter((k) => !(isObj(like) && k in like)));
  return Object.fromEntries(order.map((k) => [k, out[k]]));
}
export function durParts(secs) {
  const s = Math.round(secs);
  return { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

// ---- what's worth tuning
// A step is { path, sec: trigger | condition | action, depth, node, toggle (an object step can be switched off),
// on, fields: [{ path, kind, key, value, dflt? }], tpls: [{ path, key, template }] }; a heading is { head, depth, n? }
const TIME_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;
const DATA_TARGETS = ['entity_id', 'device_id', 'area_id', 'floor_id', 'label_id'];
// a step's identity for a pin (0.24.0): its id or alias where it has one, else what kind of step it is and what it acts
// on; never its place in a list or its values, so a pin survives steps added or moved and values changed
const STEP_KINDS = ['delay', 'wait_template', 'wait_for_trigger', 'if', 'choose', 'repeat', 'parallel', 'sequence', 'event', 'stop', 'variables', 'scene', 'device_id'];
// (0.37.3, N36) what a step acts on is its entities and devices, and its areas, floors and labels: two steps alike but
// for the area they turn on are two steps, each its own to pin. A pin made before (without them) is carried over to
// the step it still stands for alone (tuneCarry); LEGACY is how a step was known then.
let LEGACY = false;
const WHERE = [['device_id', 'device:'], ['area_id', 'area:'], ['floor_id', 'floor:'], ['label_id', 'label:']];
const ents = (n) => [...toL(n.entity_id), ...toL(n.target && n.target.entity_id), ...toL(n.data && n.data.entity_id), ...toL(n.device_id)]
  .concat(LEGACY ? [] : WHERE.flatMap(([k, tag]) => [n.target, n.data].concat(k === 'device_id' ? [] : [n]).flatMap((o) => (isObj(o) ? toL(o[k]) : []).filter((x) => typeof x === 'string').map((x) => tag + x))))
  .filter((x) => typeof x === 'string').sort().join(',');
const toL = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
export function stepIdent(node, sec) {
  if (typeof node === 'string') return sec + ':template';
  if (!isObj(node)) return sec + ':?';
  if (node.id != null && sec === 'trigger') return 'id=' + node.id;
  if (typeof node.alias === 'string' && node.alias) return 'alias=' + node.alias;
  const kind = node.trigger || node.platform || (sec !== 'action' && node.condition) || node.action || node.service || STEP_KINDS.find((k) => k in node) || (node.condition && 'condition:' + node.condition) || '?';
  return [sec, kind, ents(node), node.event_type || '', (sec === 'trigger' ? trigFlat(node) : node).topic || '', node.event || '', node.at && typeof node.at === 'string' && !/^\d/.test(node.at) ? node.at : ''].join('|');
}
function step(path, sec, depth, node, psig) {
  const o = isObj(node);
  return { path, sec, depth, node, toggle: o, on: !o || node.enabled !== false, fields: [], tpls: [], sig: (psig ? psig + '>' : '') + stepIdent(node, sec) };
}
function add(r, node, key, kind, path = r.path) {
  if (!isObj(node) || !(key in node)) return;
  const v = node[key], p = path.concat(key), sig = r.sig + '#' + p.slice(r.path.length).filter((x) => typeof x === 'string').join('.');
  const push = (f) => r.fields.push(Object.assign(f, { sig }));
  // a setting (0.32.0): a helper the value is read from, named or through the board's template; its control is the
  // helper's own value (changed live), and its pin is the same as the fixed value's was
  if (kind === 'duration' || kind === 'number' || kind === 'time') {
    const set = settingOf(key, v);
    if (set) { push({ path: p, kind: 'setting', key, value: v, set, of: kind }); return; }
  }
  if (isTpl(v)) { r.tpls.push({ path: p, key, template: v }); return; }
  if (kind === 'duration') { if (durSecs(v) != null) push({ path: p, kind, key, value: v }); return; }
  if (kind === 'number') { if (typeof v === 'number') push({ path: p, kind, key, value: v }); return; }
  // an action's data: a number, or (0.37.0) a text such as a message or an option; never what it acts on
  if (kind === 'data') {
    if (typeof v === 'number') push({ path: p, kind: 'number', key, value: v });
    else if (typeof v === 'string' && !DATA_TARGETS.includes(key)) push({ path: p, kind: 'text', key, value: v });
    return;
  }
  if (kind === 'time') { if (typeof v === 'string' && TIME_RE.test(v)) push({ path: p, kind, key, value: v }); return; }
  // a state value: a word or a number (a list or none, any state, is said, not tuned)
  if (typeof v === 'string') push({ path: p, kind: 'text', key, value: v });
  else if (typeof v === 'number') push({ path: p, kind: 'number', key, value: v });
}
// a list, or one item written without one
function each(c, path, fn) {
  if (Array.isArray(c)) c.forEach((x, i) => fn(x, path.concat(i)));
  else if (c != null) fn(c, path);
}
function trigs(c, path, depth, out, psig = '') {
  each(c, path, (t, p) => {
    const r = step(p, 'trigger', depth, t, psig);
    out.push(r);
    if (!isObj(t)) return;
    const kind = t.trigger || t.platform;
    add(r, t, 'for', 'duration');
    if (kind === 'numeric_state') { add(r, t, 'above', 'number'); add(r, t, 'below', 'number'); add(r, t, 'value_template'); }
    if (kind === 'state') { add(r, t, 'from', 'state'); add(r, t, 'to', 'state'); }
    if (kind === 'time') add(r, t, 'at', 'time');
    if (kind === 'sun') add(r, t, 'offset', 'state');
    if (kind === 'template') add(r, t, 'value_template');
  });
}
function condFields(r, c) {
  const kind = c.condition;
  add(r, c, 'for', 'duration');
  if (kind === 'state') add(r, c, 'state', 'state');
  if (kind === 'numeric_state') { add(r, c, 'above', 'number'); add(r, c, 'below', 'number'); add(r, c, 'value_template'); }
  if (kind === 'time') { add(r, c, 'after', 'time'); add(r, c, 'before', 'time'); }
  if (kind === 'template') add(r, c, 'value_template');
}
function conds(c, path, depth, out, psig = '') {
  each(c, path, (x, p) => {
    const r = step(p, 'condition', depth, x, psig);
    out.push(r);
    if (typeof x === 'string') { if (isTpl(x)) r.tpls.push({ path: p, key: 'value_template', template: x }); return; }
    if (!isObj(x)) return;
    condFields(r, x);
    // and / or / not, written out or as shorthand ({ and: [...] })
    if (['and', 'or', 'not'].includes(x.condition)) conds(x.conditions, p.concat('conditions'), depth + 1, out, r.sig);
    else ['and', 'or', 'not'].forEach((k) => { if (k in x && !x.condition) conds(x[k], p.concat(k), depth + 1, out, r.sig + '/' + k); });
  });
}
function acts(c, path, depth, out, psig = '') {
  each(c, path, (a, p) => {
    const r = step(p, 'action', depth, a, psig);
    const q = r.sig;
    out.push(r);
    if (!isObj(a)) return;
    if (typeof a.action === 'string' || typeof a.service === 'string') {
      const d = a.data;
      if (isObj(d)) {
        const n = r.fields.length;
        Object.keys(d).forEach((k) => add(r, d, k, 'data', p.concat('data')));
        // labelled with the service's own field names (Home Assistant's services list)
        r.fields.slice(n).forEach((f) => { f.svc = a.action || a.service; });
      }
    }
    add(r, a, 'delay', 'duration');
    if ('wait_template' in a) { add(r, a, 'wait_template'); add(r, a, 'timeout', 'duration'); }
    if ('wait_for_trigger' in a) { add(r, a, 'timeout', 'duration'); trigs(a.wait_for_trigger, p.concat('wait_for_trigger'), depth + 1, out, q + '/wait'); }
    if ('condition' in a && !('action' in a)) condFields(r, a);
    if ('if' in a) {
      out.push({ head: 'if', depth: depth + 1 }); conds(a.if, p.concat('if'), depth + 1, out, q + '/if');
      out.push({ head: 'then', depth: depth + 1 }); acts(a.then, p.concat('then'), depth + 1, out, q + '/then');
      if ('else' in a) { out.push({ head: 'else', depth: depth + 1 }); acts(a.else, p.concat('else'), depth + 1, out, q + '/else'); }
    }
    if ('choose' in a) {
      each(a.choose, p.concat('choose'), (o, op) => {
        out.push({ head: 'option', depth: depth + 1, n: (typeof op[op.length - 1] === 'number' ? op[op.length - 1] : 0) + 1 });
        const os = q + '/option' + (typeof op[op.length - 1] === 'number' ? op[op.length - 1] : 0);
        if (isObj(o)) { conds(o.conditions, op.concat('conditions'), depth + 1, out, os); acts(o.sequence, op.concat('sequence'), depth + 1, out, os); }
      });
      if ('default' in a) { out.push({ head: 'default', depth: depth + 1 }); acts(a.default, p.concat('default'), depth + 1, out, q + '/default'); }
    }
    if (isObj(a.repeat)) {
      const rp = a.repeat, rq = p.concat('repeat');
      add(r, rp, 'count', 'number', rq);
      if ('while' in rp) { out.push({ head: 'while', depth: depth + 1 }); conds(rp.while, rq.concat('while'), depth + 1, out, q + '/while'); }
      if ('until' in rp) { out.push({ head: 'until', depth: depth + 1 }); conds(rp.until, rq.concat('until'), depth + 1, out, q + '/until'); }
      out.push({ head: 'repeat', depth: depth + 1 }); acts(rp.sequence, rq.concat('sequence'), depth + 1, out, q + '/repeat');
    }
    if ('parallel' in a) { out.push({ head: 'parallel', depth: depth + 1 }); acts(a.parallel, p.concat('parallel'), depth + 1, out, q + '/parallel'); }
    if ('sequence' in a && !('action' in a)) acts(a.sequence, p.concat('sequence'), depth + 1, out, q + '/seq');
  });
}
// the top level keys an automation's parts are under (triggers or the older trigger, and so on)
const at = (cfg, a, b) => (a in cfg ? a : b in cfg ? b : a);
// o.legacy: the steps as they were known before 0.37.3 (what they act on without areas, floors and labels: tuneCarry)
export function tuneSteps(cfg, dom, o) {
  const was = LEGACY;
  LEGACY = !!(o && o.legacy);
  try { return stepsOf(cfg, dom); } finally { LEGACY = was; }
}
function stepsOf(cfg, dom) {
  const out = { bp: false, settings: [], groups: [] };
  if (!isObj(cfg)) return out;
  const set = { path: [], fields: [] };
  if (typeof cfg.alias === 'string') set.fields.push({ path: ['alias'], kind: 'alias', key: 'alias', value: cfg.alias, sig: 'set#alias' });
  set.fields.push({ path: ['description'], kind: 'desc', key: 'description', value: typeof cfg.description === 'string' ? cfg.description : '', dflt: '', sig: 'set#description' });
  if (isObj(cfg.use_blueprint)) { out.bp = true; out.settings = set.fields; return out; }
  set.fields.push({ path: ['mode'], kind: 'mode', key: 'mode', value: TUNE_MODES.includes(cfg.mode) ? cfg.mode : 'single', dflt: 'single', sig: 'set#mode' });
  // how many runs at once: what it has, or (0.37.0) Home Assistant's 10 where the mode takes one and none is written
  if (typeof cfg.max === 'number') set.fields.push({ path: ['max'], kind: 'number', key: 'max', value: cfg.max, sig: 'set#max' });
  else if (cfg.max === undefined && (cfg.mode === 'queued' || cfg.mode === 'parallel')) set.fields.push({ path: ['max'], kind: 'number', key: 'max', value: 10, dflt: 10, sig: 'set#max' });
  // a script's icon (0.37.0), with Home Assistant's own icon picker
  if (dom === 'script' && (cfg.icon === undefined || typeof cfg.icon === 'string')) set.fields.push({ path: ['icon'], kind: 'bp', key: 'icon', value: cfg.icon, selector: { icon: {} }, dflt: '', sig: 'set#icon' });
  out.settings = set.fields;
  if (dom === 'script') {
    const a = []; acts(cfg.sequence, ['sequence'], 0, a);
    out.groups.push({ sec: 'actions', key: 'sequence', rows: a });
    return unique(out);
  }
  const t = [], c = [], a = [];
  const tk = at(cfg, 'triggers', 'trigger'), ck = at(cfg, 'conditions', 'condition'), ak = at(cfg, 'actions', 'action');
  trigs(cfg[tk], [tk], 0, t); conds(cfg[ck], [ck], 0, c); acts(cfg[ak], [ak], 0, a);
  out.groups.push({ sec: 'triggers', key: tk, rows: t }, { sec: 'conditions', key: ck, rows: c }, { sec: 'actions', key: ak, rows: a });
  return unique(out);
}
// (0.37.3, N36) pins made before a step's areas, floors and labels were part of what it is: each that no step or value
// has now, but that exactly one had as it was known then, moves to what that one is now. → [[was, now], ...]
export function tuneCarry(cfg, dom, sigs) {
  const all = (st) => {
    const m = new Map();
    st.groups.forEach((g) => g.rows.forEach((r) => { if (r.head) return; if (r.sig) m.set('r' + pathKey(r.path), r.sig); r.fields.forEach((f) => { if (f.sig) m.set('f' + pathKey(f.path), f.sig); }); }));
    return m;
  };
  if (!isObj(cfg) || !Array.isArray(sigs) || !sigs.length) return [];
  const now = all(tuneSteps(cfg, dom)), was = all(tuneSteps(cfg, dom, { legacy: true })), have = new Set(now.values()), out = [];
  sigs.forEach((sig) => {
    if (typeof sig !== 'string' || have.has(sig) || out.some(([a]) => a === sig)) return;
    const at = [...was].filter(([, s]) => s === sig);
    const to = at.length === 1 ? now.get(at[0][0]) : null;
    if (to && to !== sig) out.push([sig, to]);
  });
  return out;
}
// (0.37.3, N19, N39) a step's identity changed in Edit: its pins, its values' pins and what presets hold of them follow
// it. pairs: [[from, to], ...] in the order they happened (back: undone, last first). exact: only a sig that is one
// (tuneCarry's, each found on its own); else the step's own and everything under it (its values '#', steps '>' and
// branches '/').
export function sigMoved(sig, pairs, o) {
  if (typeof sig !== 'string' || !Array.isArray(pairs)) return sig;
  const list = o && o.back ? pairs.slice().reverse().map(([a, b]) => [b, a]) : pairs;
  let s = sig;
  list.forEach(([from, to]) => {
    if (s === from) s = to;
    else if (!(o && o.exact) && ['#', '>', '/'].some((x) => s.startsWith(from + x))) s = to + s.slice(from.length);
  });
  return s;
}
// two values with the same identity (two steps alike, with no id or alias) can't be pinned: a pin would land on either
function unique(out) {
  const all = tuneFields(out), n = new Map();
  all.forEach((f) => n.set(f.sig, (n.get(f.sig) || 0) + 1));
  all.forEach((f) => { if (n.get(f.sig) > 1) f.sig = null; });
  return out;
}
// every value's field in one list
export function tuneFields(st) {
  const all = st.settings.slice();
  st.groups.forEach((g) => g.rows.forEach((r) => { if (!r.head) all.push(...r.fields); }));
  return all;
}
// a step switched on or off: off is enabled: false; back on, the key goes unless base had one
// (switched back to how base had it, the step is base's own again: its keys in their order)
export function tuneToggle(draft, base, path, on) {
  const p = path.concat('enabled'), was = tuneGet(base, p);
  const next = on ? tuneSet(draft, p, was === undefined || was === false ? undefined : was) : tuneSet(draft, p, false);
  const b = tuneGet(base, path);
  return b !== undefined && canon(tuneGet(next, path)) === canon(b) ? tuneSet(draft, path, b) : next;
}

// ---- a blueprint automation's inputs, with the blueprint's own selectors (blueprint/list's metadata). An input in a
// section (input: { a_section: { input: { … } } }) is listed with the rest.
export function tuneBpFields(cfg, meta) {
  const bp = isObj(cfg) && isObj(cfg.use_blueprint) ? cfg.use_blueprint : null;
  if (!bp) return [];
  const have = isObj(bp.input) ? bp.input : {};
  const defs = [];
  const walk = (inp) => Object.entries(isObj(inp) ? inp : {}).forEach(([k, x]) => {
    if (isObj(x) && isObj(x.input) && !x.selector) walk(x.input);
    else defs.push([k, isObj(x) ? x : {}]);
  });
  walk(meta && meta.input);
  const seen = new Set(defs.map(([k]) => k));
  // inputs it has that the blueprint no longer names still show (as text), never dropped
  Object.keys(have).forEach((k) => { if (!seen.has(k)) defs.push([k, {}]); });
  return defs.map(([k, x]) => ({ path: ['use_blueprint', 'input', k], kind: 'bp', key: k, sig: 'bp#' + k, name: x.name || k, desc: x.description || '',
    selector: isObj(x.selector) ? x.selector : null, value: k in have ? have[k] : x.default, dflt: x.default }));
}

// ---- a UI helper's settings (0.24.0): what Home Assistant's own helper dialog sets, per kind, as Tune fields. The
// item is the helper's stored settings (<domain>/list); saving sends it whole through <domain>/update.
export const HELPER_TUNE = {
  input_number: [['min', 'number'], ['max', 'number'], ['step', 'number'], ['mode', 'choice', ['slider', 'box']], ['unit_of_measurement', 'text']],
  input_text: [['min', 'number'], ['max', 'number'], ['pattern', 'text'], ['mode', 'choice', ['text', 'password']]],
  input_select: [['options', 'lines']],
  input_datetime: [['has_date', 'bool'], ['has_time', 'bool']],
  counter: [['initial', 'number'], ['step', 'number'], ['minimum', 'number'], ['maximum', 'number'], ['restore', 'bool']],
  timer: [['duration', 'duration'], ['restore', 'bool']],
};
export function tuneHelperFields(dom, item) {
  if (!HELPER_TUNE[dom] || !isObj(item)) return [];
  const out = [{ path: ['name'], kind: 'alias', key: 'name', value: typeof item.name === 'string' ? item.name : '', sig: 'h#name' }];
  HELPER_TUNE[dom].forEach(([key, kind, opts]) => {
    const v = item[key];
    // what the helper has, or what Home Assistant would use (a value it doesn't have yet is still offered)
    if (kind === 'duration' && v != null && durSecs(v) == null) return;
    out.push({ path: [key], kind, key, value: v, opts, sig: 'h#' + key, dflt: kind === 'bool' ? false : undefined });
  });
  // its icon (0.37.0), with Home Assistant's own icon picker
  if (item.icon === undefined || item.icon === null || typeof item.icon === 'string') out.push({ path: ['icon'], kind: 'bp', key: 'icon', value: item.icon || undefined, selector: { icon: {} }, dflt: '', sig: 'h#icon' });
  return out;
}
// the state attributes a helper's settings show as (what the sandbox reads)
export function helperAttrs(dom, item) {
  const a = {};
  (HELPER_TUNE[dom] || []).forEach(([key, kind]) => {
    if (item[key] === undefined) return;
    if (kind === 'duration') { const p = durParts(durSecs(item[key]) || 0); a.duration = `${p.h}:${String(p.m).padStart(2, '0')}:${String(p.s).padStart(2, '0')}`; }
    else a[key] = item[key];
  });
  return a;
}
// a pin's identity checked against what's there now: the fields by identity (ambiguous ones are left out)
export function pinIndex(fields) {
  const m = new Map();
  fields.forEach((f) => { if (f.sig) m.set(f.sig, f); });
  return m;
}

// ---- the function's panel (0.31.0): groups, linked values and presets over the pins. All of it is the board's own
// layout data (layout.pins and layout.panel); what it saves into Home Assistant is plain values in plain configs.
// What a value is, for linking and presets: two values link only when they're the same kind (a choice with the same
// choices); null when it can't be linked (a name, a description, a list of lines, a blueprint input with no simple selector)
export function tuneKindOf(f) {
  if (!f) return null;
  if (['duration', 'number', 'time', 'text', 'mode', 'bool'].includes(f.kind)) return f.kind;
  if (f.kind === 'choice') return 'choice:' + (f.opts || []).join('|');
  if (f.kind !== 'bp' || !isObj(f.selector)) return null;
  const k = Object.keys(f.selector)[0], s = f.selector[k];
  if (k === 'number') return 'number';
  if (k === 'boolean') return 'bool';
  if (k === 'text' && !(isObj(s) && s.multiline)) return 'text';
  if (k === 'select' && isObj(s) && Array.isArray(s.options) && !s.multiple) return 'choice:' + s.options.map((o) => (isObj(o) ? o.value : o)).join('|');
  return null;
}
const base = (kind) => String(kind || '').split(':')[0];
// a value in one form whatever way it's written: a duration in seconds, a time as HH:MM:SS, a number as a number
export function tuneNorm(kind, v) {
  const k = base(kind);
  if (v === undefined || v === null) return v;
  if (k === 'duration') { const s = durSecs(v); return s == null ? v : s; }
  if (k === 'time' && typeof v === 'string' && TIME_RE.test(v)) { const [h, m, s] = v.split(':'); return [h, m, s || '00'].map((x) => x.padStart(2, '0')).join(':'); }
  if (k === 'number' && typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v)) return +v;
  return v;
}
export const tuneSame = (kind, a, b) => canon(tuneNorm(kind, a)) === canon(tuneNorm(kind, b));
// a normalized value written the way was is: a duration in its form, a time with or without seconds as it was
export function tuneLike(kind, norm, was) {
  const k = base(kind);
  if (k === 'duration' && typeof norm === 'number') return durLike(norm, was === undefined ? 0 : was);
  if (k === 'time' && typeof norm === 'string' && typeof was === 'string' && TIME_RE.test(was)) {
    let s = norm;
    if (/^\d{1,2}:\d{2}$/.test(was) && s.endsWith(':00')) s = s.slice(0, -3);
    if (/^\d:/.test(was)) s = s.replace(/^0(\d):/, '$1:');
    return s;
  }
  return norm;
}
// the panel's groups in order, each with its pins in the pins' order; pins in no group (or one that's gone) after them,
// under one heading (other: true) when there are groups, else a heading per component, as the panel was before groups
export function panelBuckets(pins, groups) {
  const gs = Array.isArray(groups) ? groups : [], ids = new Set(gs.map((g) => g.id));
  const out = gs.map((g) => ({ id: g.id, name: g.name, pins: [] })), at = new Map(out.map((b) => [b.id, b]));
  const loose = [];
  (pins || []).forEach((p) => { if (p.g && ids.has(p.g)) at.get(p.g).pins.push(p); else loose.push(p); });
  if (!loose.length) return out;
  if (gs.length) { out.push({ id: '', other: true, pins: loose }); return out; }
  const byK = new Map();
  loose.forEach((p) => { if (!byK.has(p.k)) { const b = { id: '@' + p.k, k: p.k, pins: [] }; byK.set(p.k, b); out.push(b); } byK.get(p.k).pins.push(p); });
  return out;
}
// linked pins: link id → its pins, in the pins' order (a link with one pin left is no link)
export function linkSets(pins) {
  const m = new Map();
  (pins || []).forEach((p) => { if (p.link) { if (!m.has(p.link)) m.set(p.link, []); m.get(p.link).push(p); } });
  [...m].forEach(([id, ps]) => { if (ps.length < 2) m.delete(id); });
  return m;
}
// a preset matches when every value it has that's still pinned is what valueOf says now (at least one is)
// valueOf(k, sig) → { kind, v } or null (not pinned any more, or not read)
export function presetMatch(preset, valueOf) {
  let any = false;
  for (const x of (preset && preset.vals) || []) {
    const now = valueOf(x.k, x.sig);
    if (!now) continue;
    any = true;
    if (!tuneSame(now.kind, now.v, x.v)) return false;
  }
  return any;
}
const PID = /^[A-Za-z0-9_-]{1,64}$/, isId = (v) => typeof v === 'string' && PID.test(v);
const pname = (s) => (typeof s === 'string' ? s.trim().slice(0, 60) : '');
// layout.panel, kept only as it can be
export function cleanPanel(src) {
  if (!isObj(src)) return null;
  const groups = (Array.isArray(src.groups) ? src.groups : []).filter((g) => isObj(g) && isId(g.id)).slice(0, 50)
    .map((g) => ({ id: String(g.id), name: pname(g.name) }));
  const val = (v) => typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || (typeof v === 'string' && v.length <= 1000);
  const presets = (Array.isArray(src.presets) ? src.presets : []).filter((p) => isObj(p) && isId(p.id)).slice(0, 30)
    .map((p) => ({ id: String(p.id), name: pname(p.name), vals: (Array.isArray(p.vals) ? p.vals : [])
      .filter((x) => isObj(x) && typeof x.k === 'string' && x.k.length < 300 && typeof x.sig === 'string' && x.sig.length < 1000 && val(x.v)).slice(0, 200)
      .map((x) => ({ k: x.k, sig: x.sig, v: x.v })) }));
  if (!groups.length && !presets.length) return null;
  const out = {};
  if (groups.length) out.groups = groups;
  if (presets.length) out.presets = presets;
  return out;
}
// a pin kept only as it can be (its group and link ids too; a link with one pin left goes)
export function cleanPins(src) {
  const pins = (Array.isArray(src) ? src : []).filter((p) => p && typeof p.k === 'string' && p.k.length < 300 && typeof p.sig === 'string' && p.sig.length < 1000).slice(0, 200).map((p) => {
    const o = { k: p.k, sig: p.sig };
    if (typeof p.name === 'string' && p.name.trim()) o.name = p.name.trim().slice(0, 60);
    if (isId(p.g)) o.g = p.g;
    if (isId(p.link)) o.link = p.link;
    return o;
  });
  const sets = linkSets(pins);
  pins.forEach((p) => { if (p.link && !sets.has(p.link)) delete p.link; });
  return pins;
}

// ---- sentences with knobs (0.37.0, the Tune rework): what Tune offers, in what order, with what unit, and a step
// said as a sentence with a place for each of its values

// What Tune offers without being asked: numbers and times (a duration, a threshold, a time of day, a level), and a
// setting, which is one of those read from a helper. The rest (the state a trigger waits for, a text, a name, the run
// mode) is there to be added from "not listed".
export const tuneOffered = (f) => !!f && ['duration', 'number', 'time', 'setting'].includes(f.kind);

// How likely a value is the one a person came to change, most likely first: how long (a delay, "for", a wait's
// limit), a threshold, a time of day, a level (brightness, temperature, volume, position, a helper's value), then
// every other number (a fade, a color temperature, a count).
export const TUNE_RANKS = ['long', 'threshold', 'clock', 'level', 'other'];
const LEVEL_RE = /^(brightness|brightness_pct|brightness_step|brightness_step_pct|temperature|target_temp_high|target_temp_low|humidity|volume_level|position|tilt_position|percentage|value|speed|level)$/;
export function tuneRank(f) {
  const kind = f.kind === 'setting' ? f.of : f.kind, k = f.key;
  if (kind === 'duration' && k !== 'transition') return 'long';
  if (k === 'above' || k === 'below') return 'threshold';
  if (kind === 'time') return 'clock';
  if (kind === 'number' && LEVEL_RE.test(k)) return 'level';
  return 'other';
}
// a component's main values: of the steps switched on, what Tune offers, the likeliest first, n at most, each with
// the step it is in ({ f, r }). Among the times, what it does comes first (how long a light stays on, a wait's
// limit), then what starts it (a trigger's "for"), then what it checks; otherwise the automation's own order.
const inActs = (r) => /^(actions?|sequence)$/.test(String(r.path && r.path[0]));
export function tuneMain(rows, n = 4) {
  const all = [];
  (rows || []).forEach((r) => { if (!r.head && r.on !== false) (r.fields || []).forEach((f) => { if (tuneOffered(f)) all.push({ f, r }); }); });
  const where = (x) => (tuneRank(x.f) !== 'long' ? 0 : inActs(x.r) ? 0 : x.r.sec === 'trigger' ? 1 : 2);
  return all.map((x, i) => [TUNE_RANKS.indexOf(tuneRank(x.f)), where(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, n).map((x) => x[3]);
}

// The unit said after a value, where it is known: the sensor's own on a threshold (unitOf(entity id), unless the
// threshold is on an attribute, a template or several things), % on what is a percentage, s on a fade, K on a color
// temperature.
export function tuneUnit(f, node, unitOf) {
  const k = f.key;
  if (k === 'above' || k === 'below') return node && typeof node.entity_id === 'string' && !node.attribute && !node.value_template ? (unitOf && unitOf(node.entity_id)) || '' : '';
  if (/_pct$/.test(k) || ['percentage', 'position', 'tilt_position', 'humidity'].includes(k)) return '%';
  if (k === 'transition') return 's';
  if (/kelvin$/.test(k)) return 'K';
  return '';
}

// A duration as one number and a unit, when it has that form (3 min, 5 s, 90 s, 2 h: most do): { u: h | m | s, n }.
// One that needs two units (an hour and a second) has none: null, and is shown as hours, minutes and seconds.
export function durOne(secs) {
  if (typeof secs !== 'number' || !Number.isFinite(secs) || secs < 0) return null;
  if (!Number.isInteger(secs)) return secs < 60 ? { u: 's', n: secs } : null;
  if (secs > 0 && secs % 3600 === 0) return { u: 'h', n: secs / 3600 };
  if (secs > 0 && secs % 60 === 0) return { u: 'm', n: secs / 60 };
  return secs < 3600 ? { u: 's', n: secs } : null;
}
export const DUR_UNIT = { h: 3600, m: 60, s: 1 };

// A step as a sentence with a place for each value Tune shows in it: text with TUNE_SLOT<i>TUNE_SLOT where
// r.fields[i]'s control goes ("Porch motion has been off for \u00010\u0001"). shown(f): whether a value is shown
// (offered, or added from "not listed"). o: { say(r): the step's own sentence, name(entity id), label(f): a value's
// name in words, text(f): a value that isn't shown, in words }. The steps people tune most have sentences of their
// own, used when one of their values is shown (the others are said in words: "Between [5:30 PM] and 23:30"); any
// other is the step's sentence with its values after it, each under its name. A step the person named (an alias)
// keeps its name.
export const TUNE_SLOT = '\u0001';
const one = (v) => (typeof v === 'string' ? v : Array.isArray(v) && v.length === 1 && typeof v[0] === 'string' ? v[0] : null);
export function tuneLine(r, shown, o) {
  const node = r.node, fs = r.fields || [], used = new Set();
  let knobs = 0;
  // a value's place: its control when it's shown, else its words; null when the step has no such value
  const val = (key) => {
    const i = fs.findIndex((f) => f.key === key);
    if (i < 0) return null;
    if (!shown(fs[i])) return o.text ? o.text(fs[i]) : String(fs[i].value);
    used.add(i); knobs++;
    return TUNE_SLOT + i + TUNE_SLOT;
  };
  const has = (key) => fs.some((f) => f.key === key && shown(f));
  const names = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string').map(o.name).join(', ');
  // a sentence of its own only when it holds a control: otherwise the step's own words stand
  const own = (make) => { const was = new Set(used), n = knobs, s = make(); if (s != null && knobs > n) return s; used.clear(); was.forEach((x) => used.add(x)); knobs = n; return null; };
  let s = null, forSaid = false;
  if (isObj(node) && !(r.sec === 'action' && node.alias)) {
    const cond = r.sec === 'condition' || (r.sec === 'action' && 'condition' in node && !('action' in node));
    const kind = r.sec === 'trigger' ? (node.trigger || node.platform) : cond ? node.condition : null;
    if (kind === 'numeric_state' && node.entity_id && !node.attribute) {
      s = own(() => {
        const a = val('above'), b = val('below'), name = names(node.entity_id);
        if (!a && !b) return null;
        return cond ? (a && b ? T('tl_c_between', { name, a, b }) : a ? T('tl_c_above', { name, a }) : T('tl_c_below', { name, b }))
          : (a && b ? T('tl_t_between', { name, a, b }) : a ? T('tl_t_above', { name, a }) : T('tl_t_below', { name, b }));
      });
    } else if (kind === 'state' && node.entity_id && (has('to') || has('from') || has('state'))) {
      // a state shown as a value (added from "not listed"): "changes to [on]", "is [on]"
      const name = names(node.entity_id);
      s = own(() => {
        if (cond) { const st = val('state'); return st ? T('tl_c_state', { name, state: st }) : null; }
        const from = val('from'), to = val('to');
        return from && to ? T('tl_t_from_to', { name, from, to }) : to ? T('tl_t_to', { name, to }) : from ? T('tl_t_from', { name, from }) : null;
      });
    } else if (kind === 'state' && node.entity_id && has('for')) {
      // "has been off for 3 min", when the state is one word
      const key = cond ? 'state' : 'to', st = one(node[key]);
      if (st != null && !(key === 'to' && node.from != null)) { s = T('tl_state_for', { name: names(node.entity_id), state: st, f: val('for') }); forSaid = true; }
    } else if (kind === 'time' && !cond) {
      s = own(() => { const at = val('at'); return at ? T('tl_t_at', { at }) : null; });
    } else if (kind === 'time') {
      s = own(() => {
        const a = val('after'), b = val('before'), w = a && b ? T('tl_c_window', { a, b }) : a ? T('tl_c_after', { a }) : b ? T('tl_c_before', { b }) : null;
        const days = (Array.isArray(node.weekday) ? node.weekday : node.weekday != null ? [node.weekday] : []).filter((d) => typeof d === 'string').join(', ');
        return w && days ? T('tl_c_days', { s: w, days }) : w;
      });
    }
    if (s == null && r.sec === 'action' && !cond) {
      if ('delay' in node) s = own(() => { const d = val('delay'); return d ? T('tl_a_delay', { d }) : null; });
      else if ('wait_for_trigger' in node) {
        const t = has('timeout') ? val('timeout') : null, n = Array.isArray(node.wait_for_trigger) ? node.wait_for_trigger.length : 1;
        s = n === 1 ? (t ? T('tl_a_wait_one_max', { t }) : T('tl_a_wait_one')) : (t ? T('tl_a_wait_any_max', { t }) : T('tl_a_wait_any'));
      } else if ('wait_template' in node) s = own(() => { const t = val('timeout'); return t ? T('tl_a_wait_tpl_max', { t }) : null; });
      else if (isObj(node.repeat) && 'count' in node.repeat) s = own(() => { const n = val('count'); return n ? T('tl_a_repeat', { n }) : null; });
    }
  }
  if (s == null) s = o.say(r);
  // "for": how long it must have been so, said with the step (in words when it isn't shown)
  if (!forSaid && fs.some((f) => f.key === 'for')) s = T('tl_for', { s, f: val('for') });
  // every other value shown: after the sentence, each under its own name (a fade is "over 2 s")
  fs.forEach((x, i) => {
    if (used.has(i) || !shown(x)) return;
    const v = TUNE_SLOT + i + TUNE_SLOT;
    s += x.key === 'transition' ? T('tl_over', { v }) : T('tl_more', { label: o.label(x), v });
  });
  return s;
}
// a line's text and places in order: [{ text } | { i }]
export function tuneLineParts(line) {
  return String(line).split(TUNE_SLOT).map((x, i) => (i % 2 ? { i: +x } : { text: x })).filter((x) => 'i' in x || x.text);
}
