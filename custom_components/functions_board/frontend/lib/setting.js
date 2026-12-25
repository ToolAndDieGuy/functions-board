// Make this a setting (0.32.0): a fixed value in an automation or script moved into a helper of its own, which the
// automation reads. Only where Home Assistant takes a helper (its own schemas, 2026.12):
//   - named directly: a numeric_state's above / below (an input_number), a time trigger's at and a time condition's
//     after / before (an input_datetime);
//   - read through a template: a duration (a trigger's or condition's for, a delay, a wait's timeout), a repeat's count,
//     a number in an action's data. The template falls back to the old value when the helper can't be read, so the
//     automation goes on as it was.
// A state trigger's to / from can't read a helper (Home Assistant takes no template there), and a blueprint's inputs
// are its author's: neither is offered. What's saved is plain Home Assistant config; the helper is an ordinary one.
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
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

const DUR_KEYS = new Set(['for', 'delay', 'timeout']);
const NUM_DIRECT = new Set(['above', 'below']);
const TIME_KEYS = new Set(['at', 'after', 'before']);
const EID = (dom) => new RegExp(`^${dom}\\.[a-z0-9_]+$`);
// the template the board writes (and reads back): states('input_number.x') | float(5) * 60, | float(30), | int(3)
const TPL = /^\{\{\s*states\(\s*'(input_number\.[a-z0-9_]+)'\s*\)\s*\|\s*(float|int)\(\s*(-?\d+(?:\.\d+)?)\s*\)\s*(\*\s*60\s*)?\}\}$/;
const fmt = (n) => String(+(+n).toFixed(6));

// what a value can become: { dom: input_number | input_datetime, as: min | s | int | num | time, direct } or null
// (f: a Tune field: kind, key, value, svc when it's in an action's data)
export function settingPlan(f) {
  if (!f || f.kind === 'setting') return null;
  if (f.kind === 'duration' && DUR_KEYS.has(f.key)) {
    const s = durSecs(f.value);
    if (s == null) return null;
    return { dom: 'input_number', as: s >= 60 && s % 60 === 0 ? 'min' : 's', direct: false };
  }
  if (f.kind === 'number' && typeof f.value === 'number') {
    if (NUM_DIRECT.has(f.key) && !f.svc) return { dom: 'input_number', as: 'num', direct: true };
    if (f.key === 'count' && !f.svc) return { dom: 'input_number', as: 'int', direct: false };
    if (f.svc) return { dom: 'input_number', as: Number.isInteger(f.value) ? 'int' : 'num', direct: false };
  }
  if (f.kind === 'time' && TIME_KEYS.has(f.key)) return { dom: 'input_datetime', as: 'time', direct: true };
  return null;
}
// the value as the helper holds it: a duration in its unit (minutes or seconds), a time as HH:MM:SS
export function settingValue(plan, v) {
  if (plan.as === 'min') return durSecs(v) / 60;
  if (plan.as === 's') return durSecs(v);
  if (plan.as === 'time') { const [h, m, s] = String(v).split(':'); return [h, m, s || '00'].map((x) => x.padStart(2, '0')).join(':'); }
  return +v;
}
// what goes into the automation in the value's place
export function settingRef(plan, eid, v) {
  if (plan.direct) return eid;
  const hv = settingValue(plan, v);
  if (plan.as === 'min') return `{{ states('${eid}') | float(${fmt(hv)}) * 60 }}`;
  if (plan.as === 'int') return `{{ states('${eid}') | int(${Math.round(hv)}) }}`;
  return `{{ states('${eid}') | float(${fmt(hv)}) }}`;
}
// a value that's a setting already (made by the board, or a helper named where Home Assistant takes one):
// { eid, dom, as, direct, fb } or null (key: the value's key; dur: it's where a duration goes)
export function settingOf(key, v) {
  if (typeof v !== 'string') return null;
  if (NUM_DIRECT.has(key) && EID('input_number').test(v)) return { eid: v, dom: 'input_number', as: 'num', direct: true };
  if (TIME_KEYS.has(key) && EID('input_datetime').test(v)) return { eid: v, dom: 'input_datetime', as: 'time', direct: true };
  const m = TPL.exec(v.trim());
  if (!m) return null;
  const dur = DUR_KEYS.has(key);
  if (m[4] && !dur) return null;
  const as = m[4] ? 'min' : dur ? 's' : m[2] === 'int' ? 'int' : 'num';
  return { eid: m[1], dom: 'input_number', as, direct: false, fb: +m[3] };
}
// a round number at least x: 1, 2 or 5 times a power of ten
function nice(x) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(x, 1))));
  return [1, 2, 5, 10].map((k) => k * p).find((n) => n >= x);
}
// the helper's settings for a value: a name, and for a number its range, step and unit (all changeable before it's made)
export function settingHelper(plan, v, name) {
  if (plan.dom === 'input_datetime') return { name, has_date: false, has_time: true, icon: 'mdi:clock-outline' };
  const hv = settingValue(plan, v);
  // (0.36.5, D11) a number, or a duration with a part of a second, keeps its decimals in the helper's step
  const dec = plan.as === 'num' || plan.as === 's' || plan.as === 'min' ? (String(hv).split('.')[1] || '').length : 0;
  const step = dec ? +Math.pow(10, -Math.min(dec, 3)).toFixed(Math.min(dec, 3)) : 1;
  const top = nice(Math.max(Math.abs(hv) * 2, plan.as === 'min' ? 60 : plan.as === 's' ? 120 : 10));
  const out = { name, min: hv < 0 ? -top : 0, max: top, step, mode: 'slider', icon: plan.as === 'min' || plan.as === 's' ? 'mdi:timer-outline' : 'mdi:tune-variant' };
  if (plan.as === 'min') out.unit_of_measurement = 'min';
  if (plan.as === 's') out.unit_of_measurement = 's';
  return out;
}
// Make it fixed again: the helper's value (its state, or the fallback when it can't be read) back as a fixed value,
// written as Home Assistant's editor writes one (a duration as HH:MM:SS)
export function settingFixed(set, state) {
  const ok = state != null && state !== '' && state !== 'unknown' && state !== 'unavailable';
  // (0.38.0rc20) a helper with a date too: its time of day is what a time trigger or condition can be fixed to
  if (set.as === 'time') { const t = ok && /^(?:\d{4}-\d\d-\d\d[ T])?(\d{1,2}:\d{2}(:\d{2})?)$/.exec(state); return t ? settingValue(set, t[1]) : null; }
  const n = ok && Number.isFinite(+state) ? +state : set.fb;
  if (n == null || !Number.isFinite(n)) return null;
  if (set.as === 'min') return durLike(Math.round(n * 60000) / 1000, '00:00:00');
  if (set.as === 's') return durLike(Math.round(n * 1000) / 1000, '00:00:00');
  if (set.as === 'int') return Math.round(n);
  return n;
}
// (0.38.0rc20) an input_datetime's control and value, by what the helper holds (its state's attributes has_date and
// has_time): a time of day, a date, or both. Every one was shown as a time of day: one with a date showed blank and
// couldn't be set (Home Assistant refuses a time alone for it).
// dtInput(state) → { type: 'time' | 'date' | 'datetime-local', value } for the field; dtValue(type, v) → the value as
// Home Assistant keeps it ('07:30:00', '2026-01-31', '2026-01-31 07:30:00')
export function dtInput(st) {
  const a = (st && st.attributes) || {}, s = st && typeof st.state === 'string' && !/^(unknown|unavailable)$/.test(st.state) ? st.state : '';
  if (a.has_date && a.has_time !== false) return { type: 'datetime-local', value: s.replace(' ', 'T') };
  if (a.has_date) return { type: 'date', value: s };
  return { type: 'time', value: s };
}
export function dtValue(type, v) {
  const s = String(v == null ? '' : v).trim();
  if (type === 'date') return s;
  const secs = (t) => (/^\d{1,2}:\d{2}$/.test(t) ? t + ':00' : t);
  if (type === 'datetime-local') { const m = /^(\d{4}-\d\d-\d\d)[T ](.+)$/.exec(s); return m ? m[1] + ' ' + secs(m[2]) : s; }
  return secs(s);
}
// a helper's object id from its name, as Home Assistant makes it (for the sandbox's preview, before it exists)
export function settingSlug(name) {
  return String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'setting';
}
