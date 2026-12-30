// The sandbox: what a service call says, read as Home Assistant reads it before anything is done (0.39.0b16). One reader for every service:
// what each takes is Home Assistant's own list (services.js, written by scripts/gen_sandbox_services.py), so nothing of a call is ever passed
// over in silence. A value of the wrong kind, a field that has to be there, two that can't be said together: refused, as there. A field the
// list doesn't have: said to be one the sandbox doesn't know.
import { T } from '../i18n.js';
import { SERVICES } from './services.js';
import { durMs, pyNumber } from './values.js';

// who a call is for, and what a script notes beside it
const WHO = ['entity_id', 'device_id', 'area_id', 'floor_id', 'label_id'], ASIDE = new Set([...WHO, 'exclude', 'metadata']);
const ENTITY = /^(?!_)(?!.*__)[\da-z_]+(?<!_)\.(?!_)[\da-z_]+(?<!_)$/, NO = Symbol('not a value it takes');
// Python's float() and int() of a value (int: a number has its part after the point cut off; a text must be whole)
const real = (v) => (typeof v === 'boolean' ? +v : typeof v === 'number' ? v : typeof v === 'string' ? pyNumber(v) : null);
const num = (v) => { const n = real(v); return n == null || !Number.isFinite(n) ? NO : n; };
const int = (v) => { const n = num(v); return n === NO || (typeof v === 'string' && !/^\s*[-+]?\d+(_\d+)*\s*$/.test(v)) ? NO : Math.trunc(n); };
const held = (n, m) => (n === NO ? NO : m && m.clamp ? Math.max(m.lo, Math.min(m.hi, n)) : m && ((m.lo != null && n < m.lo) || (m.hi != null && n > m.hi)) ? NO : n);
const fits = (re) => (v) => (typeof v === 'string' && re.test(v.trim()) ? v : NO);
const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [...v] : null);
const several = (l, m) => { if (!Array.isArray(l) || (m && ((m.min != null && l.length < m.min) || (m.max != null && l.length > m.max)))) return NO; const out = m && m.of ? l.map((x) => read(m.of, x)) : l; return out.includes(NO) ? NO : out; };
const READ = {
  any: (v) => v,
  // (what is no text is written as Python writes it)
  str: (v) => (v == null || typeof v === 'object' ? NO : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v)),
  bool: (v) => { if (typeof v === 'number') return v !== 0; const t = typeof v === 'string' ? v.toLowerCase().trim() : v; return t === true || ['1', 'true', 'yes', 'on', 'enable'].includes(t) ? true : t === false || ['0', 'false', 'no', 'off', 'disable'].includes(t) ? false : NO; },
  // (these take nothing that only reads as one)
  flag: (v) => (typeof v === 'boolean' ? v : NO),
  text: (v) => (typeof v === 'string' ? v : NO),
  entity: (v) => { const t = READ.str(v); return t !== NO && ENTITY.test(t.toLowerCase()) ? t.toLowerCase() : NO; },
  map: (v, m) => (v && typeof v === 'object' && !Array.isArray(v) && !((m || {}).has || []).some((k) => v[k] == null) ? v : NO),
  list: several,
  each: (v, m) => several(v == null ? [] : Array.isArray(v) ? v : [v], m),
  int: (v, m) => held(int(v), m),
  float: (v, m) => held(num(v), m),
  in: (v, m) => (typeof v === 'string' && m.of.includes(v) ? v : NO),
  is: (v, m) => (v === m.v ? v : NO),
  or: (v, m) => { for (const k of m.of) { const x = read(k, v); if (x !== NO) return x; } return NO; },
  seq: (v, m) => { const l = list(v); if (!l || l.length !== m.of.length) return NO; const out = l.map((x, i) => read(m.of[i], x)); return out.includes(NO) ? NO : out; },
  tuple: (v) => list(v) || NO,
  date: fits(/^\d{4}-\d{1,2}-\d{1,2}$/),
  time: fits(/^([01]?\d|2[0-3]):[0-5]?\d(:[0-5]?\d(\.\d{1,6})?)?$/),
  datetime: fits(/^\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{1,2}(:\d{1,2}(\.\d{1,6}\d*)?)?\s*(Z|[+-]\d{2}(:?\d{2})?)?$/i),
  span: (v) => (durMs(v) == null ? NO : v),
};
const read = ([kind, more], v) => READ[kind](v, more);
const shown = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v));

/* svc: 'fan.turn_on'; d: its data, templates worked out; target: whether the call says who it is for (undefined: not looked at).
   → { p: each of its fields, as a value; odd: the fields it has that the list doesn't }, or { bad: what Home Assistant refuses, in words };
   null: a service the list doesn't have */
export function asked(svc, d, target) {
  const S = Object.prototype.hasOwnProperty.call(SERVICES, svc) ? SERVICES[svc] : null, p = {}, odd = [];
  if (!S) return null;
  const at = d && typeof d === 'object' && !Array.isArray(d) ? d : {}, has = (k) => k in at;
  for (const k of Object.keys(at)) {
    if (ASIDE.has(k)) continue;
    if (!Object.prototype.hasOwnProperty.call(S.f, k)) { odd.push(k); continue; }
    const v = read(S.f[k], at[k]);
    if (v === NO) return { bad: `${k}: ${shown(at[k])}` };
    p[k] = v;
  }
  const none = (S.req || []).find((k) => !has(k));
  if (none) return { bad: T('sbx_ref_missing', { what: none }) };
  const one = (S.one || []).find((l) => !l.some(has)), two = (S.only || []).map((l) => l.filter(has)).find((l) => l.length > 1);
  if (one && !odd.length) return { bad: T('sbx_ref_missing', { what: one.join(' / ') }) };
  if (two) return { bad: two.join(' + ') };
  const lone = (S.both || []).map((l) => [l.filter(has), l.find((k) => !has(k))]).find(([a, k]) => a.length && k);
  if (lone) return { bad: T('sbx_ref_missing', { what: lone[1] }) };
  if (S.who && target === false) return { bad: T('sbx_ref_who') };
  return { p, odd };
}
// does a call say who it is for? (a list that came to nothing says it too)
export const saysWho = (...at) => at.some((o) => o && typeof o === 'object' && WHO.some((k) => o[k] != null));
// can this entity do that? What it can is a number of its own (supported_features); one that doesn't say, may
export function cant(svc, A) {
  const S = SERVICES[svc], f = A && A.supported_features;
  return !!(S && S.needs) && typeof f === 'number' && !S.needs.some((n) => (f & n) === n);
}
