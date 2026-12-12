// The Tune panel's config editing (0.24.0): what in an automation's or script's stored config is worth tuning, and an
// edit made in place, value by value, at a known path. Lossless by design: the stored config is never rebuilt from a
// model of the board's own. A step or key this doesn't know passes through untouched (the same object), and a value
// set back to what it was is the original again, so a config with nothing changed saves exactly as it was read.
// Not here on purpose: adding, moving or deleting steps, and raw YAML. Home Assistant's editor does those.
import { canon } from './constants.js';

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
    const s = Math.round(ms / 1000), h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
    const p2 = (n) => String(n).padStart(2, '0');
    return parts.length === 2 && !se ? `${String(h).padStart(w, '0')}:${p2(mi)}` : `${String(h).padStart(w, '0')}:${p2(mi)}:${p2(se)}`;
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
function step(path, sec, depth, node) {
  const o = isObj(node);
  return { path, sec, depth, node, toggle: o, on: !o || node.enabled !== false, fields: [], tpls: [] };
}
function add(r, node, key, kind, path = r.path) {
  if (!isObj(node) || !(key in node)) return;
  const v = node[key], p = path.concat(key);
  if (isTpl(v)) { r.tpls.push({ path: p, key, template: v }); return; }
  if (kind === 'duration') { if (durSecs(v) != null) r.fields.push({ path: p, kind, key, value: v }); return; }
  if (kind === 'number') { if (typeof v === 'number') r.fields.push({ path: p, kind, key, value: v }); return; }
  if (kind === 'time') { if (typeof v === 'string' && TIME_RE.test(v)) r.fields.push({ path: p, kind, key, value: v }); return; }
  // a state value: a word or a number (a list or none, any state, is said, not tuned)
  if (typeof v === 'string') r.fields.push({ path: p, kind: 'text', key, value: v });
  else if (typeof v === 'number') r.fields.push({ path: p, kind: 'number', key, value: v });
}
// a list, or one item written without one
function each(c, path, fn) {
  if (Array.isArray(c)) c.forEach((x, i) => fn(x, path.concat(i)));
  else if (c != null) fn(c, path);
}
function trigs(c, path, depth, out) {
  each(c, path, (t, p) => {
    const r = step(p, 'trigger', depth, t);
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
function conds(c, path, depth, out) {
  each(c, path, (x, p) => {
    const r = step(p, 'condition', depth, x);
    out.push(r);
    if (typeof x === 'string') { if (isTpl(x)) r.tpls.push({ path: p, key: 'value_template', template: x }); return; }
    if (!isObj(x)) return;
    condFields(r, x);
    // and / or / not, written out or as shorthand ({ and: [...] })
    if (['and', 'or', 'not'].includes(x.condition)) conds(x.conditions, p.concat('conditions'), depth + 1, out);
    else ['and', 'or', 'not'].forEach((k) => { if (k in x && !x.condition) conds(x[k], p.concat(k), depth + 1, out); });
  });
}
function acts(c, path, depth, out) {
  each(c, path, (a, p) => {
    const r = step(p, 'action', depth, a);
    out.push(r);
    if (!isObj(a)) return;
    if (typeof a.action === 'string' || typeof a.service === 'string') {
      const d = a.data;
      if (isObj(d)) {
        const n = r.fields.length;
        Object.keys(d).forEach((k) => add(r, d, k, 'number', p.concat('data')));
        // labelled with the service's own field names (Home Assistant's services list)
        r.fields.slice(n).forEach((f) => { f.svc = a.action || a.service; });
      }
    }
    add(r, a, 'delay', 'duration');
    if ('wait_template' in a) { add(r, a, 'wait_template'); add(r, a, 'timeout', 'duration'); }
    if ('wait_for_trigger' in a) { add(r, a, 'timeout', 'duration'); trigs(a.wait_for_trigger, p.concat('wait_for_trigger'), depth + 1, out); }
    if ('condition' in a && !('action' in a)) condFields(r, a);
    if ('if' in a) {
      out.push({ head: 'if', depth: depth + 1 }); conds(a.if, p.concat('if'), depth + 1, out);
      out.push({ head: 'then', depth: depth + 1 }); acts(a.then, p.concat('then'), depth + 1, out);
      if ('else' in a) { out.push({ head: 'else', depth: depth + 1 }); acts(a.else, p.concat('else'), depth + 1, out); }
    }
    if ('choose' in a) {
      each(a.choose, p.concat('choose'), (o, op) => {
        out.push({ head: 'option', depth: depth + 1, n: (typeof op[op.length - 1] === 'number' ? op[op.length - 1] : 0) + 1 });
        if (isObj(o)) { conds(o.conditions, op.concat('conditions'), depth + 1, out); acts(o.sequence, op.concat('sequence'), depth + 1, out); }
      });
      if ('default' in a) { out.push({ head: 'default', depth: depth + 1 }); acts(a.default, p.concat('default'), depth + 1, out); }
    }
    if (isObj(a.repeat)) {
      const rp = a.repeat, q = p.concat('repeat');
      add(r, rp, 'count', 'number', q);
      if ('while' in rp) { out.push({ head: 'while', depth: depth + 1 }); conds(rp.while, q.concat('while'), depth + 1, out); }
      if ('until' in rp) { out.push({ head: 'until', depth: depth + 1 }); conds(rp.until, q.concat('until'), depth + 1, out); }
      out.push({ head: 'repeat', depth: depth + 1 }); acts(rp.sequence, q.concat('sequence'), depth + 1, out);
    }
    if ('parallel' in a) { out.push({ head: 'parallel', depth: depth + 1 }); acts(a.parallel, p.concat('parallel'), depth + 1, out); }
    if ('sequence' in a && !('action' in a)) acts(a.sequence, p.concat('sequence'), depth + 1, out);
  });
}
// the top level keys an automation's parts are under (triggers or the older trigger, and so on)
const at = (cfg, a, b) => (a in cfg ? a : b in cfg ? b : a);
export function tuneSteps(cfg, dom) {
  const out = { bp: false, settings: [], groups: [] };
  if (!isObj(cfg)) return out;
  const set = { path: [], fields: [] };
  if (typeof cfg.alias === 'string') set.fields.push({ path: ['alias'], kind: 'alias', key: 'alias', value: cfg.alias });
  set.fields.push({ path: ['description'], kind: 'desc', key: 'description', value: typeof cfg.description === 'string' ? cfg.description : '', dflt: '' });
  if (isObj(cfg.use_blueprint)) { out.bp = true; out.settings = set.fields; return out; }
  set.fields.push({ path: ['mode'], kind: 'mode', key: 'mode', value: TUNE_MODES.includes(cfg.mode) ? cfg.mode : 'single', dflt: 'single' });
  if (typeof cfg.max === 'number') set.fields.push({ path: ['max'], kind: 'number', key: 'max', value: cfg.max });
  out.settings = set.fields;
  if (dom === 'script') {
    const a = []; acts(cfg.sequence, ['sequence'], 0, a);
    out.groups.push({ sec: 'actions', key: 'sequence', rows: a });
    return out;
  }
  const t = [], c = [], a = [];
  const tk = at(cfg, 'triggers', 'trigger'), ck = at(cfg, 'conditions', 'condition'), ak = at(cfg, 'actions', 'action');
  trigs(cfg[tk], [tk], 0, t); conds(cfg[ck], [ck], 0, c); acts(cfg[ak], [ak], 0, a);
  out.groups.push({ sec: 'triggers', key: tk, rows: t }, { sec: 'conditions', key: ck, rows: c }, { sec: 'actions', key: ak, rows: a });
  return out;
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
  return defs.map(([k, x]) => ({ path: ['use_blueprint', 'input', k], kind: 'bp', key: k, name: x.name || k, desc: x.description || '',
    selector: isObj(x.selector) ? x.selector : null, value: k in have ? have[k] : x.default, dflt: x.default }));
}
