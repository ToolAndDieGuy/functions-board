// The sandbox: the engine's limits, its clock (times of day in Home Assistant's time zone, durations), and values as Home
// Assistant (Python) reads, compares, rounds and prints them.
import { ENTITY_RE, EXACT_RE, canon, toList } from '../constants.js';
import { FIXED_STATES } from '../states.js';

// the loop's next turn: everything ready now goes as far as it goes first, as with a timer of 0, with no least wait
let chan = null;
const turns = [];
export function sbxTurn() {
  return new Promise((r) => {
    if (typeof setImmediate === 'function') { setImmediate(r); return; }
    if (!chan) { chan = new MessageChannel(); chan.port1.onmessage = () => { const next = turns.shift(); if (next) next(); }; }
    turns.push(r);
    chan.port2.postMessage(0);
  });
}
export const SBX_LIMIT = 2000;  // steps one change may cause before the sandbox calls it a loop and stops
export const SBX_CANCEL = { cancel: true };
export const SBX_STOP = { stop: true };
// turns of Home Assistant's loop a nested script that awaited takes to hand its end back (_nest)
export const NEST_TURNS = 3;
// and a parallel step's branches, two more (the branch's own task, then the gather: _act1)
export const PAR_TURNS = 2;
// and an MQTT publish, waiting for the broker's answer: more than a branch's three, fewer than two branches' six (#128)
export const PUB_TURNS = 4;
export const SBX_COND_FAIL = { condFail: true };
export const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function tzParts(ms, tz) {
  const f = tzParts.f || (tzParts.f = new Map());
  let fmt = f.get(tz || '');
  if (!fmt) {
    const o = { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' };
    try { fmt = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz || undefined }, o)); } catch (e) { fmt = new Intl.DateTimeFormat('en-US', o); }
    f.set(tz || '', fmt);
  }
  const p = {};
  fmt.formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, wd: WD.indexOf(String(p.weekday).toLowerCase().slice(0, 3)) };
}
// the moment a time of day ([h, m, s]) falls on, on the same local date as ms
export function localAt(ms, hms, tz) {
  const p = tzParts(ms, tz), wall = Date.UTC(p.y, p.mo - 1, p.d, hms[0], hms[1], hms[2] || 0);
  let t = wall;
  for (let i = 0; i < 3; i++) { const q = tzParts(t, tz); t = wall - (Date.UTC(q.y, q.mo - 1, q.d, q.h, q.mi, q.s) - t); }
  return t;
}
// (rc21) the moment a wall-clock date and time of day is, in the home's zone (a day past the month's end is the next
// month's), and the next time a time of day comes round after a moment: the first of the local days around it whose
// time (moved by off) is later. A day was taken for 24 hours: on the day the clocks go back, 00:10 asked at 00:30 gave
// 00:10 of that same day, already gone, and a time trigger set for it fired until the sandbox stopped it; on the day
// they go forward, 08:00 asked at night gave the day after's
export function localOn(y, mo, d, hms, tz) {
  const wall = Date.UTC(y, mo - 1, d, hms[0], hms[1], hms[2] || 0);
  let t = wall;
  for (let i = 0; i < 3; i++) { const q = tzParts(t, tz); t = wall - (Date.UTC(q.y, q.mo - 1, q.d, q.h, q.mi, q.s) - t); }
  return t;
}
export function nextLocal(from, hms, tz, off) {
  const p = tzParts(from, tz);
  // (a time the clocks go back through comes twice that night, an hour apart, and Home Assistant's time trigger
  // fires at both: found by the differential suite)
  const wall = (t) => { const q = tzParts(t, tz); return [q.y, q.mo, q.d, q.h, q.mi, q.s].join(); };
  for (let k = -3; k <= 4; k++) {
    const t = localOn(p.y, p.mo, p.d + k, hms, tz), same = wall(t);
    const both = [t - 3600000, t, t + 3600000].filter((x) => wall(x) === same);
    for (const x of both) if (x + (off || 0) > from) return x + (off || 0);
  }
  return null;
}
export const tzOffset = (ms, tz) => { const q = tzParts(ms, tz); return Date.UTC(q.y, q.mo - 1, q.d, q.h, q.mi, q.s) - Math.floor(ms / 1000) * 1000; };
// (rc21) a number as Home Assistant's numeric_state reads one (Python's float of the whole value): "22 °C" is no
// number. Read by its leading digits, it was 22, and crossed a threshold of 20 that Home Assistant never sees crossed
// (0.39.0b3) an attribute and a value of it, as Home Assistant words them ("Fan mode", "On"). st: the entity's state object
// (none: the attribute's own name and the value as it is)
export function attrName(hass, st, a) {
  try { if (st && hass && hass.formatEntityAttributeName) return hass.formatEntityAttributeName(st, a) || a.replace(/_/g, ' '); } catch (e) { /* its own name */ }
  return a.replace(/_/g, ' ');
}
export function attrValText(hass, st, a, v) {
  const plain = v == null ? '–' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  try { if (st && v != null && hass && hass.formatEntityAttributeValue) return hass.formatEntityAttributeValue(st, a, v) || plain; } catch (e) { /* the value as it is */ }
  return plain;
}
// attributes of an entity, named and valued so: "Fan mode → On". attrs: { name: value }
export const attrsText = (hass, st, attrs, sep = ' → ') => Object.entries(attrs || {}).map(([a, v]) => `${attrName(hass, st, a)}${sep}${attrValText(hass, st, a, v)}`).join(', ');
// an attribute's value as a rule or a check names it, so that what is typed and what an entity holds are told to be the same:
// a number as itself (21.0 is 21, typed or held), true and false, text as it is. null: it has none
export function attrStr(v) {
  if (v == null) return null;
  if (typeof v === 'object') return canon(v);
  const t = String(v);
  return typeof v !== 'boolean' && t.trim() !== '' && Number.isFinite(Number(t)) ? String(Number(t)) : t;
}
// ... and back to what the entity holds, for setting it: a number where it holds one, true or false where it holds that
export function attrLike(text, held) {
  if (typeof held === 'number' && String(text).trim() !== '' && Number.isFinite(Number(text))) return Number(text);
  if (typeof held === 'boolean') return String(text) === 'true';
  return text;
}
// the attributes of an entity that a rule, a check or the sandbox can name: those that say something of it in one value
// (not its name, its picture, or the lists of what it can be set to)
export const ATTR_SKIP = ['friendly_name', 'icon', 'entity_picture', 'supported_features', 'attribution'];
// ... nor how it was set up, which doesn't change as it does (a helper's limits, a sensor's unit)
export const ATTR_SETUP = ['editable', 'device_class', 'unit_of_measurement', 'state_class', 'restored', 'id', 'min', 'max', 'step', 'mode', 'initial', 'pattern', 'has_date', 'has_time', 'assumed_state', 'min_temp', 'max_temp', 'target_temp_step', 'min_humidity', 'max_humidity', 'min_mireds', 'max_mireds', 'min_color_temp_kelvin', 'max_color_temp_kelvin'];
export const attrsOffered = (st) => Object.entries((st && st.attributes) || {}).filter(([a, v]) => !ATTR_SKIP.includes(a) && !ATTR_SETUP.includes(a) && v != null && typeof v !== 'object').map(([a]) => a).sort();
// the values an attribute can take, the one it has first: { vals, fixed }. fixed: the entity says which there are (its
// fan_modes for fan_mode, its effect_list for effect, yes and no for one it holds as that); else only those seen
const ATTR_LISTS = { color_mode: 'supported_color_modes', current_activity: 'activity_list' };
const ATTR_KNOWN = { hvac_action: ['off', 'preheating', 'heating', 'cooling', 'drying', 'fan', 'idle', 'defrosting'] };
export function attrValues(st, attr, seen = []) {
  const a = (st && st.attributes) || {}, list = [ATTR_LISTS[attr], attr + 's', attr + '_list'].filter(Boolean).map((k) => a[k]).find(Array.isArray) || ATTR_KNOWN[attr] || (typeof a[attr] === 'boolean' ? ['true', 'false'] : null);
  return { fixed: !!list, vals: [...new Set([attrStr(a[attr]), ...(list || []).map(attrStr), ...seen.map(attrStr)].filter((v) => v != null && v !== ''))] };
}
// whether a state trigger answers a change of what it looks at, from ov to nv (the state, or its attribute): as Home Assistant
// decides it. fresh: there was nothing before (the entity is new). One rule for the sandbox and for what Edit says of the past days
const inList = (v, l) => toList(l).map(String).includes(String(v));
export const stateWanted = (t, v) => !(t.to != null && !inList(v, t.to)) && !(t.not_to != null && inList(v, t.not_to));
export function stateAnswers(t, ov, nv, fresh) {
  const any = t.from === undefined && t.to === undefined && t.not_from === undefined && t.not_to === undefined && t.attribute == null;
  if (!any && !fresh && canon(ov) === canon(nv)) return false;
  return !(t.from != null && !inList(ov, t.from)) && !(t.not_from != null && inList(ov, t.not_from)) && stateWanted(t, nv);
}
// a recorded change that left the state as it was and changed attributes (a thermostat's fan mode, a light's brightness)
export const attrOnly = (e) => !!(e && e.attrs && e.from != null && String(e.from) === String(e.to));
export function numWhole(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const t = String(v == null ? '' : v).trim().replace(/(\d)_(?=\d)/g, '$1');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  const n = parseFloat(t);
  return isFinite(n) ? n : null;
}
// (0.39.0b13) a number taken through steps, one after the other, as Home Assistant takes it from one unit to another ([['-', 32], ['/', 1.8]]):
// in its order, and none put together, since 122 °F is 50 °C to the last digit only that way. And back again
export const numSteps = (n, steps) => steps.reduce((x, [op, k]) => (op === '+' ? x + k : op === '-' ? x - k : op === '*' ? x * k : op === '/' ? x / k : k / x), n);
export const numBack = (n, steps) => steps.reduceRight((x, [op, k]) => (op === '+' ? x - k : op === '-' ? x + k : op === '*' ? x / k : op === '/' ? x * k : k / x), n);
export function parseHMS(v) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v == null ? '' : v).trim());
  return m ? [+m[1], +m[2], +(m[3] || 0)] : null;
}
// a duration as Home Assistant reads it: seconds, "HH:MM:SS(.ms)", "HH:MM", or { days, hours, minutes, seconds, milliseconds }
export function durMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && isFinite(v)) return v * 1000;
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s) * 1000;
    const m = /^(-)?(\d+):(\d{1,2})(?::(\d{1,2})(\.\d+)?)?$/.exec(s);
    if (!m) return null;
    const ms = ((+m[2] * 60 + +m[3]) * 60 + +(m[4] || 0) + parseFloat(m[5] || 0)) * 1000;
    return m[1] ? -ms : ms;
  }
  if (typeof v === 'object' && !Array.isArray(v)) {
    const DUR_KEYS = ['days', 'hours', 'minutes', 'seconds', 'milliseconds'];
    const ks = Object.keys(v);
    if (!ks.length || !ks.every((k) => DUR_KEYS.includes(k))) return null;
    const mult = { days: 86400000, hours: 3600000, minutes: 60000, seconds: 1000, milliseconds: 1 };
    let total = 0;
    for (const k of ks) {
      const x = v[k];
      if (x == null || x === '') continue;
      if (typeof x === 'boolean' || (typeof x !== 'number' && !/^\s*-?\d+(\.\d+)?\s*$/.test(String(x)))) return null;
      const num = Number(x);
      if (!isFinite(num)) return null;
      total += num * mult[k];
    }
    return total;
  }
  return null;
}
export const fmtDur = (ms) => {
  const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};
export const fmtDurLong = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000)), d = Math.floor(s / 86400);
  if (!d) return fmtDur(s * 1000);
  const h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${d}d ${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
};
// a template's result as a condition reads it (Home Assistant's result_as_boolean)
export function asBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return ['1', 'true', 'yes', 'on', 'enable'].includes(v.trim().toLowerCase());
  return false;
}
// part of an event's data matching what a trigger asks for
export function subsetOf(want, got) {
  if (want == null) return true;
  if (typeof want !== 'object' || Array.isArray(want)) return canon(want) === canon(got) || String(want) === String(got);
  if (!got || typeof got !== 'object') return false;
  return Object.entries(want).every(([k, v]) => subsetOf(v, got[k]));
}
export const PYNUM_RE = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/;
// Python's round(x, d): the float's exact value rounded, an exact tie to even (multiplying by 10^d first would make
// ties of numbers that aren't: 4.45 is 4.4500000000000002, which rounds to 4.5); and a float as Home Assistant writes
// it in a state (20.0, 21.5)
export function pyRound(x, d) {
  const s = Math.abs(x).toFixed(Math.min(100, d + 25)), i = s.indexOf('.');
  if (/^50*$/.test(s.slice(i + 1 + d))) {
    const cut = Number(s.slice(0, i + 1 + d)), last = Number(d === 0 ? s[i - 1] : s[i + d]);
    return Math.sign(x) * (last % 2 ? Number((cut + Math.pow(10, -d)).toFixed(d)) : cut);
  }
  return Number(x.toFixed(d));
}
// (0.39.0b16, found by the generated calls) to fifteen digits, as it writes them: 0.7 and 0.1 are 0.8
export function pyFloat(v) {
  const n = Number(v.toPrecision(15)), e = n === 0 ? 0 : Math.floor(Math.log10(Math.abs(n)));
  if (e < -4 || e >= 15) { const [m, x] = n.toExponential().split('e'); return `${m}e${x[0]}${x.slice(1).padStart(2, '0')}`; }
  return Object.is(n, -0) ? '-0.0' : Number.isInteger(n) ? n.toFixed(1) : String(n);
}
// Python's str.isnumeric (digits only), int() and float() of a payload, and how Home Assistant writes the number
export const pyNumber = (p) => {
  const t = String(p).replace(/_/g, '').trim();
  if (/^[+-]?(inf(inity)?|nan)$/i.test(t)) return null;
  return PYNUM_RE.test(t) ? Number(t) : null;
};
// Python's ==, for what a Z-Wave value can be: True is 1, 1 is 1.0, a number is never the same as text
export const sbxPyEq = (a, b) => { const n = (x) => (typeof x === 'boolean' ? +x : x); const x = n(a), y = n(b); return typeof x === typeof y && x === y; };
// a choice picked on the Press row: a number-like value as a number, as the automation editor stores it
export const sbxNum = (v) => (typeof v === 'string' && /^-?\d+$/.test(v) ? +v : v);
// is this Home Assistant version at least `want` ("2026.12")? Not known: yes (the newest rules)
export function haAtLeast(v, want) {
  if (!v) return true;
  const a = String(v).split('.').map((x) => parseInt(x, 10) || 0), b = String(want).split('.').map(Number);
  for (let i = 0; i < b.length; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  return true;
}
// the entities a condition reads, for drawing it on the board
export const sbxReads = (c) => {
  const out = new Set();
  const walk = (v, k) => {
    if (typeof v === 'string') { if (k === 'entity_id' && EXACT_RE.test(v)) out.add(v); else (v.match(ENTITY_RE) || []).forEach((x) => out.add(x)); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([kk, x]) => { if (kk !== 'alias') walk(x, kk); });
  };
  walk(c, '');
  return [...out].slice(0, 8);
};
// (0.39.0) what an entity is when it isn't the state a config names: for the kinds with two states that matter. The sun and
// timers move by the clock, and an automation or script is turned on or off, not set
const SBX_PAIR = { cover: ['open', 'closed'], valve: ['open', 'closed'], lock: ['locked', 'unlocked'], person: ['home', 'not_home'], device_tracker: ['home', 'not_home'] };
export const sbxPairOf = (id) => { const d = String(id).split('.')[0], f = FIXED_STATES[d]; return SBX_PAIR[d] || (f && f.length === 2 && !/^(sun|automation|script)$/.test(d) ? f.slice().reverse() : null); };
// (0.39.0b12) what a state's other one is, for the kinds that aren't always one of two (a group is on or off, or home or away)
const SBX_OTHER = { on: 'off', off: 'on', home: 'not_home', not_home: 'home', open: 'closed', closed: 'open', locked: 'unlocked', unlocked: 'locked' };
// another state it can be in than this one: its own list first (a select's options, a thermostat's modes), then the other of two, then
// what it is now
export const sbxOtherOf = (st, v) => {
  const A = (st && st.attributes) || {}, own = [A.options, A.hvac_modes].find((l) => Array.isArray(l) && l.length > 1);
  const x = own ? own.find((o) => String(o) !== v) : SBX_OTHER[v] || (st && ![v, 'unknown', 'unavailable'].includes(String(st.state)) ? st.state : null);
  return x == null ? null : String(x);
};
// what a script asks for when it is called, as somebody might give it: its own example or default, else something of the kind
export const sbxFieldsOf = (cfg) => {
  const out = {};
  Object.entries((cfg && cfg.fields) || {}).slice(0, 20).forEach(([k, f]) => {
    if (!f || typeof f !== 'object') return;
    const s = f.selector || {}, o = s.select && (s.select.options || [])[0], n = s.number || {};
    const v = f.default ?? f.example ?? (o != null ? (o.value ?? o) : s.number !== undefined ? Number(n.min ?? 1) : s.boolean !== undefined ? true : s.text !== undefined || !f.selector ? 'test' : null);
    if (v != null) out[k] = v;
  });
  return out;
};
// for something looked at for any change: the states to change it to. A number, a step up and one down (as far as it goes)
export const sbxAnyOf = (st) => {
  const A = (st && st.attributes) || {}, v = st ? String(st.state) : '', n = Number(v);
  if (Array.isArray(A.options)) return A.options.map(String).slice(0, 8);
  if (v === '' || !isFinite(n)) return SBX_OTHER[v] ? [SBX_OTHER[v], v] : [];
  const by = Number(A.step) > 0 ? Number(A.step) : 1, d = Math.max(...[v, String(by)].map((x) => (x.split('.')[1] || '').length));
  return [n + by, n - by].filter((x) => !(x > Number(A.max ?? A.maximum ?? Infinity)) && !(x < Number(A.min ?? A.minimum ?? -Infinity))).map((x) => x.toFixed(d));
};
// the numbers a template compares with (a default given to float() or int() isn't one), and the states it asks an entity for
export const sbxTplNums = (tpl) => [...new Set((String(tpl || '').replace(/\b(?:float|int|round)\(\s*-?\d+(?:\.\d+)?\s*\)/g, '').match(/(?<![\w.'"\[])-?\d+(?:\.\d+)?(?![\w'"\]])/g) || []))].slice(0, 6);
export const sbxTplStates = (tpl) => {
  const out = [], t = String(tpl || '');
  for (const m of t.matchAll(/is_state\(\s*['"]([a-z0-9_]+\.[a-z0-9_]+)['"]\s*,\s*['"]([^'"]{1,60})['"]\s*\)/g)) out.push([m[1], m[2]]);
  for (const m of t.matchAll(/states\(\s*['"]([a-z0-9_]+\.[a-z0-9_]+)['"]\s*\)\s*[=!]=\s*['"]([^'"]{1,60})['"]/g)) out.push([m[1], m[2]]);
  for (const m of t.matchAll(/states\.([a-z0-9_]+\.[a-z0-9_]+)\.state\s*[=!]=\s*['"]([^'"]{1,60})['"]/g)) out.push([m[1], m[2]]);
  return out;
};
