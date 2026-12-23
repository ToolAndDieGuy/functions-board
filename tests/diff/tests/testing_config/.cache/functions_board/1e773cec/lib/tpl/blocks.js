// Template Studio (0.17.0, phase 2): the blocks a template is built from, and the one Jinja each set of them makes.
// A spec says, in the person's terms, what the template is about; tplCompile writes it as Home Assistant's own idioms,
// always the same way, so tplDecompile can read it back from the tree Home Assistant's Jinja makes of it. Anything
// the blocks don't make is explained as Jinja (explain.js): the blocks needn't cover every template for the studio to.
//
// spec = {
//   src:     { by: 'entities', ids: [..] } | { by: 'entity', id, attr?, path?, json? }
//            | { by: 'area'|'floor'|'label'|'device'|'integration', id | ids: [..] }
//            | { by: 'domain', domain | domains: [..] } | { by: 'group', id | ids: [..] }
//   only:    { domain?, domains?, dc?, dcs? }     narrowing a set by domain(s) and/or device class(es)
//   exclude: [entity_id, …]                       entities to omit from a set
//   attr:    string                               attribute to filter or aggregate across a set
//   neg:     boolean                              invert state match on sets (entities NOT in state)
//   state:   ['on', …]                            which of them count (count, any, all, none, names)
//   combine: 'count' | 'any' | 'all' | 'none' | 'names' | 'sum' | 'average' | 'median' | 'min' | 'max' | 'value'
//   pick:    'min' | 'max'                        names: return the single entity with the lowest/highest numeric value
//   sortBy:  'asc' | 'desc'                       names: sort listed names by numeric value instead of name
//   round:   n                                    decimals, for numbers
//   cmp:     { op: 'gt'|'ge'|'lt'|'le'|'eq'|'ne', value }   a number (or duration) made yes or no
//   mathOp:  'sub' | 'abs_diff' | 'add' | 'mul' | 'div' | 'pct'   diff: two-entity arithmetic (div/pct guard b != 0)
//   missing: 'skip' | 'unavailable' | 'zero'      what to do with what can't be told (unavailable, unknown)
//   empty:   text                                 names, when there are none
//   words:   [[state, text], …]                   words: one entity's state said in words
//   bands:   [[below, text], …]                   words: a number said in words, by where it falls (ascending)
//   top:     text                                 words: above the last band
//   other:   text                                 words: any other state, or a number that can't be told
// }
//   attr:    (src.attr) one entity's attribute instead of its state; src.path/src.json traverse nested/JSON data
//   scale:   { mul, add }                         value & numeric aggregates: converted (°C to °F is ×1.8 +32)
//   num:     { op, value }                        count, names: those whose number is below (or above…) a line
//   unit:    'min' | 'h' | 'd'                    since, until
//   dir:     'until' | 'since'                    until: time to a date, or time since it (timeOnly: today_at)
//   from, to, days, months, weekend               window: fixed 'HH:MM' or dynamic { by: 'entity'|'sun' } bounds,
//            weekdays (0 = Monday), optional months [1..12], optional separate weekend { from, to } schedule
//   op:      'and' | 'or'                         logic: src { by: 'conds', conds: [([entity, state] | { kind:
//            'state'|'num'|'attr'|'cmp2'|'window'|'group', … }), …] }
//   (message: src { by: 'message', parts: [{ text } | { id, attr?, path?, json? }] })
//   sun:     { event }                            the next sunrise, sunset…
//   offset:  seconds, + after, - before           sun, until, since (as a time), remember (the time): the time moved
//   out:     'time' | 'clock' | 'clock12' | 'custom' | 'relative' | 'count'   (fmt: custom strftime string)
//   remember: src entity, mode ('remember'|'daily_min'|'daily_max'|'counter'), to, from, for, reset ('midnight'),
//            keep 'time' | 'value' (of: another entity), triggers: […], outKind ('sensor'|'binary_sensor'),
//            extraAttrs: [[k, tpl], …]. Home Assistant makes trigger-based helpers only from YAML (yaml: true).
// More goals: since (how long it's been in a state), until (a date's countdown), window (a time of day), text (a state
// or attribute as it is), diff (two-entity math), logic (multi-condition), message (a sentence).
// tplCompile(spec) → { state, availability, type: 'number' | 'bool' | 'text' | 'timestamp', spec }
//
// Every template it makes renders in any home without an error or a warning, of its type (tests/tpl/test_blocks.py
// holds that to Home Assistant's core): a number that can't be told is none (the entity's unknown), never a made-up
// 0, unless the spec says 0; a list of names is cut to the 255 characters a state can hold.

const ID_RE = /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/;
const KEY_RE = /^[a-z0-9_]+$/i;
const DOMAIN_RE = /^[a-z_][a-z0-9_]*$/;
const BY = new Set(['entities', 'entity', 'area', 'floor', 'label', 'device', 'integration', 'domain', 'group', 'clock', 'conds', 'message', 'sun']);
const COMBINE = new Set(['count', 'any', 'all', 'none', 'names', 'sum', 'average', 'median', 'min', 'max', 'value', 'words', 'since', 'until', 'window', 'text', 'diff', 'logic', 'message', 'sun', 'remember']);
// what each source can be made into, the first being what it starts as
const FOR_SRC = { entity: ['value', 'words', 'since', 'until', 'text', 'remember'], clock: ['window'], conds: ['logic'], message: ['message'], sun: ['sun'] };
const SUN_EVENTS = ['next_rising', 'next_setting', 'next_dawn', 'next_dusk', 'next_noon', 'next_midnight'];
// (0.37.0) an attribute's name is whatever the integration called it ("Battery Level", "last-seen"): any text on one
// line but a dot, which Jinja's attribute paths split on (selectattr('attributes.x'))
const ATTR_RE = /^(?=.*\S)[^.\n\r\t]{1,80}$/;
// (0.37.0) a key in a path may have a hyphen or a space ("last-seen", "air quality"); dots and brackets divide it
const PATH_RE = /^[^\n\r\t'"\\{}%]{1,120}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HMS_RE = /^\d{1,3}:[0-5]\d:[0-5]\d$/;
const UNIT_S = { min: 60, h: 3600, d: 86400 };
// how far a time can be moved: a year, in seconds (sun events repeat daily, so sun offsets must stay under 24 hours)
export const OFFSET_MAX = 366 * 86400;
export const SUN_OFFSET_MAX = 86400 - 1;
const OUTS = ['time', 'clock', 'clock12', 'custom', 'relative', 'count'];
const MATH_OPS = ['sub', 'abs_diff', 'add', 'mul', 'div', 'pct'];
const REM_MODES = ['remember', 'daily_min', 'daily_max', 'counter', 'custom'];
// an offset as it's typed: hours:minutes:seconds, hours:minutes, or minutes alone; seconds, or null when it can't be read
export function tplReadOffset(t, opt) {
  const max = opt && typeof opt === 'object' && opt.max != null ? opt.max : OFFSET_MAX;
  const x = String(t == null ? '' : t).trim();
  if (!x) return 0;
  const m = x.match(/^(\d{1,4}):([0-5]?\d)(?::([0-5]?\d))?$/);
  const sec = m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : /^\d+(\.\d+)?$/.test(x) ? Math.round(+x * 60) : null;
  return sec !== null && sec <= max ? sec : null;
}
// seconds as hours:minutes:seconds (no sign)
export function tplOffsetText(sec) {
  const a = Math.abs(Math.round(+sec || 0)), p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(a / 3600)}:${p(Math.floor((a % 3600) / 60))}:${p(a % 60)}`;
}
const NUMBERS = new Set(['sum', 'average', 'median', 'min', 'max', 'value', 'diff']);
const STATES = new Set(['count', 'any', 'all', 'none', 'names']);
const OPS = { gt: '>', ge: '>=', lt: '<', le: '<=', eq: '==', ne: '!=' };
const JINJA_OPS = { gt: 'gt', gteq: 'ge', lt: 'lt', lteq: 'le', eq: 'eq', ne: 'ne' };
const MISSING = ['skip', 'unavailable', 'zero'];
const NO_VALUE = ['unavailable', 'unknown'];
const FN_BY = { area_entities: 'area', floor_entities: 'floor', label_entities: 'label', device_entities: 'device', integration_entities: 'integration' };
const BY_FN = Object.fromEntries(Object.entries(FN_BY).map(([k, v]) => [v, k]));
const AGG = { sum: 'sum', average: 'average(default=none)', median: 'median(default=none)', min: 'min | default(none)', max: 'max | default(none)' };
const NAMES_CUT = "truncate(255, true, '…', 0)";
const VAR = 'value';

// a string as Jinja writes it: in single quotes, with \ and ' escaped
const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const qList = (xs) => '[' + xs.map(q).join(', ') + ']';
const num = (v) => String(+v);

// clean one condition item (flat [id, state] tuple, rich condition object, or nested group)
function cleanCond(c, depth = 0) {
  if (Array.isArray(c)) {
    const id = String(c[0] || ''), st = String(c[1] == null ? '' : c[1]).trim().slice(0, 60);
    return ID_RE.test(id) && st ? [id, st] : null;
  }
  if (!c || typeof c !== 'object') return null;
  const k = c.kind || 'state';
  if (k === 'group' && depth < 2) {
    const items = (Array.isArray(c.items) ? c.items : []).map((x) => cleanCond(x, depth + 1)).filter(Boolean).slice(0, 10);
    return items.length ? { kind: 'group', op: c.op === 'or' ? 'or' : 'and', items } : null;
  }
  if (k === 'state') {
    const id = String(c.id || ''), st = String(c.state == null ? '' : c.state).trim().slice(0, 60);
    if (!ID_RE.test(id) || !st) return null;
    return c.not ? { kind: 'state', id, state: st, not: true } : [id, st];
  }
  if (k === 'num') {
    const id = String(c.id || '');
    if (!ID_RE.test(id) || !OPS[c.op] || c.value === '' || c.value === null || !Number.isFinite(+c.value)) return null;
    const out = { kind: 'num', id, op: c.op, value: +c.value };
    if (ATTR_RE.test(String(c.attr || ''))) out.attr = String(c.attr);
    return out;
  }
  if (k === 'attr') {
    const id = String(c.id || ''), attr = String(c.attr || ''), val = String(c.value == null ? '' : c.value).trim().slice(0, 60);
    if (!ID_RE.test(id) || !ATTR_RE.test(attr) || !val) return null;
    const out = { kind: 'attr', id, attr, value: val };
    if (c.not) out.not = true;
    return out;
  }
  if (k === 'cmp2') {
    const a = String(c.a || ''), b = String(c.b || '');
    if (!ID_RE.test(a) || !ID_RE.test(b) || !OPS[c.op]) return null;
    const out = { kind: 'cmp2', a, op: c.op, b };
    if (ATTR_RE.test(String(c.aAttr || ''))) out.aAttr = String(c.aAttr);
    if (ATTR_RE.test(String(c.bAttr || ''))) out.bAttr = String(c.bAttr);
    return out;
  }
  if (k === 'window') {
    const from = HHMM.test(String(c.from)) ? String(c.from) : '22:00';
    const to = HHMM.test(String(c.to)) ? String(c.to) : '06:00';
    const out = { kind: 'window', from, to };
    const days = [...new Set((Array.isArray(c.days) ? c.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (days.length && days.length < 7) out.days = days;
    return out;
  }
  return null;
}

// clean a time window bound: fixed 'HH:MM', entity id, or sun event
function cleanBound(v, fallback) {
  if (typeof v === 'string' && HHMM.test(v)) return v;
  if (v && typeof v === 'object') {
    if (v.by === 'entity') return { by: 'entity', id: ID_RE.test(String(v.id || '')) ? String(v.id) : '' };
    if (v.by === 'sun' && SUN_EVENTS.includes(v.event)) return { by: 'sun', event: v.event };
  }
  return fallback;
}

const TP_HOUR_RE = /^(?:\*|\/(?:[1-9]|1\d|2[0-3])|(?:[01]?\d|2[0-3]))$/;
const TP_MIN_RE = /^(?:\*|\/(?:[1-9]|[1-5]\d)|[0-5]?\d)$/;

// clean a custom trigger for YAML trigger-based templates
export function tplCleanTrigger(t) {
  if (!t || typeof t !== 'object') return null;
  const kind = t.trigger || t.platform || 'state';
  if (kind === 'state' && ID_RE.test(String(t.entity_id || ''))) {
    const out = { trigger: 'state', entity_id: String(t.entity_id) };
    if (typeof t.to === 'string' && t.to.trim()) out.to = t.to.trim().slice(0, 60);
    else if (t.to === null) out.to = null;
    if (typeof t.from === 'string' && t.from.trim()) out.from = t.from.trim().slice(0, 60);
    if (typeof t.for === 'string' && HMS_RE.test(t.for.trim())) out.for = t.for.trim();
    if (typeof t.id === 'string' && KEY_RE.test(t.id)) out.id = t.id.slice(0, 40);
    return out;
  }
  if (kind === 'numeric_state' && ID_RE.test(String(t.entity_id || ''))) {
    const out = { trigger: 'numeric_state', entity_id: String(t.entity_id) };
    if (t.above !== '' && t.above != null && Number.isFinite(+t.above)) out.above = +t.above;
    if (t.below !== '' && t.below != null && Number.isFinite(+t.below)) out.below = +t.below;
    if (out.above === undefined && out.below === undefined) return null;
    if (typeof t.for === 'string' && HMS_RE.test(t.for.trim())) out.for = t.for.trim();
    if (typeof t.id === 'string' && KEY_RE.test(t.id)) out.id = t.id.slice(0, 40);
    return out;
  }
  if (kind === 'time' && (HHMM.test(String(t.at || '')) || HMS_RE.test(String(t.at || '')) || ID_RE.test(String(t.at || '')))) {
    const at = HHMM.test(String(t.at)) ? String(t.at) + ':00' : String(t.at);
    const out = { trigger: 'time', at };
    if (typeof t.id === 'string' && KEY_RE.test(t.id)) out.id = t.id.slice(0, 40);
    return out;
  }
  if (kind === 'time_pattern') {
    const out = { trigger: 'time_pattern' };
    ['hours', 'minutes', 'seconds'].forEach((k) => {
      if (typeof t[k] !== 'string') return;
      const v = t[k].trim();
      if ((k === 'hours' ? TP_HOUR_RE : TP_MIN_RE).test(v)) out[k] = v;
    });
    if (Object.keys(out).length === 1) return null;
    if (typeof t.id === 'string' && KEY_RE.test(t.id)) out.id = t.id.slice(0, 40);
    return out;
  }
  if (kind === 'event' && typeof t.event_type === 'string' && /^[a-z0-9_.-]+$/i.test(t.event_type.trim())) {
    const out = { trigger: 'event', event_type: t.event_type.trim().slice(0, 80) };
    if (typeof t.id === 'string' && KEY_RE.test(t.id)) out.id = t.id.slice(0, 40);
    return out;
  }
  if (kind === 'webhook' && typeof t.webhook_id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(t.webhook_id.trim())) {
    const out = { trigger: 'webhook', webhook_id: t.webhook_id.trim() };
    if (typeof t.id === 'string' && KEY_RE.test(t.id)) out.id = t.id.slice(0, 40);
    return out;
  }
  return null;
}

// what a spec may hold, cleaned: anything else is dropped, so a stored spec can't make a broken template
export function tplCleanSpec(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const src0 = s.src && typeof s.src === 'object' ? s.src : {};
  const by = BY.has(src0.by) ? src0.by : 'entities';
  const src = { by };
  if (by === 'entities') {
    src.ids = [...new Set((Array.isArray(src0.ids) ? src0.ids : []).map(String).filter((x) => ID_RE.test(x)))].slice(0, 100);
    if (Array.isArray(src0.attrs) && src0.attrs.length === 2) {
      const attrs = src0.attrs.map((a) => (ATTR_RE.test(String(a || '')) ? String(a) : ''));
      if (attrs.some(Boolean)) src.attrs = attrs;
    }
  } else if (by === 'entity' || by === 'group') {
    if (by === 'group' && Array.isArray(src0.ids) && src0.ids.length > 1) {
      const gids = [...new Set(src0.ids.map(String).filter((x) => ID_RE.test(x)))].slice(0, 20);
      if (gids.length > 1) src.ids = gids;
      else src.id = gids[0] || '';
    } else {
      src.id = ID_RE.test(String(src0.id || '')) ? String(src0.id) : '';
    }
    if (by === 'entity') {
      if (ATTR_RE.test(String(src0.attr || ''))) src.attr = String(src0.attr);
      if (typeof src0.path === 'string' && PATH_RE.test(src0.path.trim())) src.path = src0.path.trim().slice(0, 120);
      if (src0.json) src.json = true;
    }
  } else if (by === 'clock') { /* the time of day */ }
  else if (by === 'conds') {
    const seen = new Set();
    src.conds = (Array.isArray(src0.conds) ? src0.conds : []).map((c) => cleanCond(c)).filter(Boolean)
      .filter((c) => { const k = JSON.stringify(c); return !seen.has(k) && seen.add(k); }).slice(0, 12);
  } else if (by === 'message') {
    src.parts = (Array.isArray(src0.parts) ? src0.parts : []).map((p) => {
      if (p && typeof p.text === 'string' && p.text) return { text: p.text.slice(0, 200) };
      if (p && ID_RE.test(String(p.id || ''))) {
        const part = { id: String(p.id) };
        if (ATTR_RE.test(String(p.attr || ''))) part.attr = String(p.attr);
        if (typeof p.path === 'string' && PATH_RE.test(p.path.trim())) part.path = p.path.trim().slice(0, 120);
        if (p.json) part.json = true;
        return part;
      }
      return null;
    }).filter(Boolean).slice(0, 20);
  } else if (by === 'domain') {
    const doms = Array.isArray(src0.domains) ? [...new Set(src0.domains.map(String).filter((d) => DOMAIN_RE.test(d)))].slice(0, 10) : [];
    if (doms.length > 1) src.domains = doms;
    else src.domain = DOMAIN_RE.test(String(doms[0] || src0.domain || '')) ? String(doms[0] || src0.domain) : 'light';
  } else {
    const mids = Array.isArray(src0.ids) ? [...new Set(src0.ids.map((x) => String(x == null ? '' : x).slice(0, 120)).filter(Boolean))].slice(0, 10) : [];
    if (mids.length > 1) src.ids = mids;
    else src.id = String(mids[0] || (src0.id == null ? '' : src0.id)).slice(0, 120);
  }
  let combine = COMBINE.has(s.combine) ? s.combine : 'count';
  if (FOR_SRC[by]) { if (!FOR_SRC[by].includes(combine)) combine = FOR_SRC[by][0]; }
  else if (combine === 'diff') { if (by !== 'entities' || src.ids.length !== 2) combine = 'average'; }
  else if (!['count', 'any', 'all', 'none', 'names', 'sum', 'average', 'median', 'min', 'max'].includes(combine)) combine = 'count';
  const out = { src, combine };
  if (!FOR_SRC[by]) {
    const only = s.only && typeof s.only === 'object' ? s.only : {};
    const o = {};
    if (by !== 'domain') {
      const doms = Array.isArray(only.domains) ? [...new Set(only.domains.map(String).filter((d) => DOMAIN_RE.test(d)))].slice(0, 10) : [];
      if (doms.length > 1) o.domains = doms;
      else if (DOMAIN_RE.test(String(doms[0] || only.domain || ''))) o.domain = String(doms[0] || only.domain);
    }
    const dcs = Array.isArray(only.dcs) ? [...new Set(only.dcs.map(String).filter((d) => KEY_RE.test(d)))].slice(0, 10) : [];
    if (dcs.length > 1) o.dcs = dcs;
    else if (KEY_RE.test(String(dcs[0] || only.dc || ''))) o.dc = String(dcs[0] || only.dc);
    if (Object.keys(o).length) out.only = o;
    if (Array.isArray(s.exclude)) {
      const ex = [...new Set(s.exclude.map(String).filter((x) => ID_RE.test(x)))].slice(0, 50);
      if (ex.length) out.exclude = ex;
    }
    if (combine !== 'diff' && ATTR_RE.test(String(s.attr || ''))) out.attr = String(s.attr);
  }
  if (combine === 'diff' && MATH_OPS.includes(s.mathOp) && s.mathOp !== 'sub') out.mathOp = s.mathOp;
  const okNum = (c) => c && OPS[c.op] && c.value !== null && c.value !== '' && Number.isFinite(+c.value);
  if ((combine === 'count' || combine === 'names') && okNum(s.num)) out.num = { op: s.num.op, value: +s.num.value };
  if (STATES.has(combine) && !out.num) {
    const st = [...new Set((Array.isArray(s.state) ? s.state : [s.state]).map((x) => String(x == null ? '' : x).trim()).filter(Boolean))].slice(0, 10);
    out.state = st.length ? st : ['on'];
    if (s.neg && combine !== 'all') out.neg = true;
  }
  if (combine === 'names') {
    if (s.sortBy === 'asc' || s.sortBy === 'desc') {
      out.sortBy = s.sortBy;
      delete out.state;
      delete out.neg;
    }
    if (s.pick === 'min' || s.pick === 'max') {
      out.pick = s.pick;
      delete out.state;
      delete out.neg;
    }
  }
  if (combine === 'since') {
    const st = [...new Set((Array.isArray(s.state) ? s.state : s.state ? [s.state] : []).map((x) => String(x == null ? '' : x).trim()).filter(Boolean))].slice(0, 10);
    if (st.length) out.state = st;
  }
  if (NUMBERS.has(combine) && s.scale && (Number.isFinite(+s.scale.mul) || Number.isFinite(+s.scale.add))) {
    const mul = Number.isFinite(+s.scale.mul) && s.scale.mul !== '' && s.scale.mul !== null ? +s.scale.mul : 1;
    const add = Number.isFinite(+s.scale.add) && s.scale.add !== '' && s.scale.add !== null ? +s.scale.add : 0;
    if (mul !== 1 || add !== 0) out.scale = { mul, add };
  }
  if (['sun', 'until', 'since'].includes(combine)) {
    out.out = OUTS.includes(s.out) ? s.out : (combine === 'sun' ? 'time' : 'count');
    if (out.out === 'custom') out.fmt = typeof s.fmt === 'string' && s.fmt.trim() ? s.fmt.trim().slice(0, 40) : '%Y-%m-%d %H:%M';
  }
  if (combine === 'until' && s.timeOnly) out.timeOnly = true;
  const counts = out.out === undefined || out.out === 'count';
  if ((NUMBERS.has(combine) || ['since', 'until', 'diff', 'sun'].includes(combine)) && counts && s.round !== null && s.round !== '' && Number.isInteger(+s.round) && +s.round >= 0 && +s.round <= 6) out.round = +s.round;
  if (counts && (combine === 'since' || combine === 'sun') && out.round === undefined) out.round = 0;
  if (counts && combine === 'until' && out.round === undefined) out.round = 1;
  if (counts && ['since', 'until', 'sun'].includes(combine)) out.unit = UNIT_S[s.unit] ? s.unit : (combine === 'until' ? 'd' : 'min');
  if (counts && combine === 'until') out.dir = s.dir === 'since' ? 'since' : 'until';
  if (combine === 'window') {
    out.from = cleanBound(s.from, '22:00');
    out.to = cleanBound(s.to, '06:00');
    const days = [...new Set((Array.isArray(s.days) ? s.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (days.length && days.length < 7) out.days = days;
    if (s.weekend && typeof s.weekend === 'object') {
      out.weekend = { from: cleanBound(s.weekend.from, '23:00'), to: cleanBound(s.weekend.to, '08:00') };
      delete out.days;
    }
    const months = [...new Set((Array.isArray(s.months) ? s.months : []).map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b);
    if (months.length && months.length < 12) out.months = months;
  }
  if (combine === 'logic') out.op = s.op === 'or' ? 'or' : 'and';
  if (combine === 'sun') {
    out.event = SUN_EVENTS.includes(s.event) ? s.event : 'next_setting';
  }
  if (combine === 'remember') {
    const mode = REM_MODES.includes(s.mode) ? s.mode : 'remember';
    if (mode !== 'remember') out.mode = mode;
    const to = String(s.to == null ? '' : s.to).trim().slice(0, 60);
    if (to) out.to = to;
    const from = String(s.from == null ? '' : s.from).trim().slice(0, 60);
    if (from) out.from = from;
    if (typeof s.for === 'string' && HMS_RE.test(s.for.trim())) out.for = s.for.trim();
    if (s.reset === 'midnight') out.reset = 'midnight';
    if (s.outKind === 'binary_sensor') out.outKind = 'binary_sensor';
    if (Array.isArray(s.triggers)) {
      const trs = s.triggers.map(tplCleanTrigger).filter(Boolean).slice(0, 10);
      if (trs.length) out.triggers = trs;
    }
    if (Array.isArray(s.extraAttrs)) {
      const ea = s.extraAttrs.filter((x) => Array.isArray(x) && ATTR_RE.test(String(x[0] || '')) && typeof x[1] === 'string' && x[1].trim())
        .map(([k, v]) => [String(k), v.trim().slice(0, 400)]).slice(0, 10);
      if (ea.length) out.extraAttrs = ea;
    }
    out.keep = s.keep === 'value' && ID_RE.test(String(s.of || '')) ? 'value' : 'time';
    if (out.keep === 'value') out.of = String(s.of);
  }
  // a time moved: the sun's, a date's, when it changed (given as a time), when it happened
  if (['sun', 'until'].includes(combine) || (combine === 'since' && !counts) || (combine === 'remember' && !out.mode && out.keep === 'time')) {
    const off = Math.round(+s.offset), max = combine === 'sun' ? SUN_OFFSET_MAX : OFFSET_MAX;
    if (Number.isFinite(off) && off && Math.abs(off) <= max) out.offset = off;
  }
  const canCmp = NUMBERS.has(combine) || combine === 'count' || ((combine === 'since' || combine === 'until') && counts);
  if (canCmp && s.cmp && OPS[s.cmp.op] && s.cmp.value !== null && s.cmp.value !== '' && Number.isFinite(+s.cmp.value)) {
    out.cmp = { op: s.cmp.op, value: +s.cmp.value };
    // a count over 0 is "any", a count of 0 is "none": one spec for one template (state counts only, not numeric thresholds or negated/attribute counts)
    if (combine === 'count' && !out.num && !out.neg && !out.attr && out.cmp.value === 0 && (out.cmp.op === 'gt' || out.cmp.op === 'eq')) {
      out.combine = out.cmp.op === 'gt' ? 'any' : 'none';
      delete out.cmp;
    }
  }
  let missing = MISSING.includes(s.missing) ? s.missing : (combine === 'value' ? 'unavailable' : 'skip');
  if (['window', 'logic', 'message', 'sun', 'remember'].includes(combine)) missing = 'skip';
  if (['since', 'until', 'text', 'diff'].includes(combine) && missing === 'zero') missing = 'skip';
  if (combine === 'value' && missing === 'skip') missing = 'unavailable';
  if (!NUMBERS.has(combine) && missing === 'zero') missing = 'skip';
  out.missing = missing;
  if (combine === 'names' && typeof s.empty === 'string' && s.empty.trim()) out.empty = s.empty.trim().slice(0, 120);
  if (combine === 'text') out.other = typeof s.other === 'string' && s.other.trim() ? s.other.trim().slice(0, 120) : 'Unknown';
  if (combine === 'words') {
    const txt = (x, d) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 120) : d);
    const seen = new Set();
    const bands = (Array.isArray(s.bands) ? s.bands : []).filter((b) => Array.isArray(b) && b[0] !== '' && b[0] !== null && Number.isFinite(+b[0]))
      .map((b) => [+b[0], txt(b[1], String(+b[0]))]).sort((a, b) => a[0] - b[0]).filter((b) => !seen.has(b[0]) && seen.add(b[0])).slice(0, 10);
    if (bands.length) { out.bands = bands; out.top = txt(s.top, 'High'); }
    else {
      const ws = new Set();
      const words = (Array.isArray(s.words) ? s.words : []).filter((w) => Array.isArray(w) && String(w[0] == null ? '' : w[0]).trim())
        .map((w) => [String(w[0]).trim().slice(0, 60), txt(w[1], String(w[0]).trim())]).filter((w) => !ws.has(w[0]) && ws.add(w[0])).slice(0, 20);
      out.words = words.length ? words : [['on', 'On'], ['off', 'Off']];
    }
    out.other = txt(s.other, 'Unknown');
  }
  return out;
}

// the set's state objects
function setExpr(s) {
  const { src } = s;
  let e;
  if (src.by === 'entities') e = `expand(${qList(src.ids)})`;
  else if (src.by === 'group') e = src.ids ? `expand(${qList(src.ids)})` : `expand(${q(src.id)})`;
  else if (src.by === 'domain') e = src.domains ? `(${src.domains.map((d) => `states.${d} | list`).join(' + ')})` : `states.${src.domain}`;
  else e = src.ids ? `expand(${src.ids.map((id) => `${BY_FN[src.by]}(${q(id)})`).join(' + ')})` : `expand(${BY_FN[src.by]}(${q(src.id)}))`;
  if (s.only && s.only.domains) e += ` | selectattr('domain', 'in', ${qList(s.only.domains)})`;
  else if (s.only && s.only.domain) e += ` | selectattr('domain', 'eq', ${q(s.only.domain)})`;
  if (s.only && s.only.dcs) e += ` | selectattr('attributes.device_class', 'in', ${qList(s.only.dcs)})`;
  else if (s.only && s.only.dc) e += ` | selectattr('attributes.device_class', 'eq', ${q(s.only.dc)})`;
  if (s.exclude && s.exclude.length) {
    e += s.exclude.length === 1
      ? ` | rejectattr('entity_id', 'eq', ${q(s.exclude[0])})`
      : ` | rejectattr('entity_id', 'in', ${qList(s.exclude)})`;
  }
  return e;
}
const attrKey = (s) => (s.attr ? `attributes.${s.attr}` : 'state');
const stateTest = (st, keep, field = 'state') => (st.length === 1
  ? `${keep ? 'selectattr' : 'rejectattr'}(${q(field)}, 'eq', ${q(st[0])})`
  : `${keep ? 'selectattr' : 'rejectattr'}(${q(field)}, 'in', ${qList(st)})`);
// safe path traversal preamble for nested/JSON single-entity reads
function parsePathSegs(path) {
  const segs = [];
  for (const m of String(path || '').matchAll(/([^.\[\]]+)|\[(\d+)\]/g)) {
    if (m[2] !== undefined) segs.push(+m[2]);
    else if (/^\d+$/.test(m[1])) segs.push(+m[1]);
    else if (m[1].trim()) segs.push(m[1].trim());
  }
  return segs;
}
function entPreamble(src, varName = '_src') {
  if (!src || (!src.path && !src.json)) return { pre: '', expr: entBase(src) };
  const base = src.attr ? `state_attr(${q(src.id)}, ${q(src.attr)})` : `states(${q(src.id)})`;
  let pre = `{% set ${varName} = ${base} %}`;
  if (src.json) pre += `{% set ${varName} = (${varName} | from_json(none)) if ${varName} is string else ${varName} %}`;
  for (const seg of parsePathSegs(src.path)) {
    if (typeof seg === 'number') {
      pre += `{% set ${varName} = ${varName}[${seg}] if ${varName} is sequence and ${varName} is not string and (${varName} | length) > ${seg} else none %}`;
    } else {
      pre += `{% set ${varName} = ${varName}.get(${q(seg)}) if ${varName} is mapping else none %}`;
    }
  }
  return { pre, expr: varName };
}
// whether the number can be none: a value that can't be told, or an average, median, lowest or highest of nothing
const maybeNone = (s) => (s.combine === 'value' ? s.missing !== 'zero' : s.combine !== 'sum');

export function tplCompile(raw) {
  const s = tplCleanSpec(raw);
  const set = s.src.by === 'entity' ? null : setExpr(s);
  const zero = s.missing === 'zero';
  const field = attrKey(s);
  const definedGuard = s.attr ? ` | selectattr(${q(field)}, 'defined')` : '';
  const ep = s.src.by === 'entity' ? entPreamble(s.src) : { pre: '', expr: '' };
  let state, type;
  switch (s.combine) {
    case 'count':
      if (s.num) state = `${set}${definedGuard} | map(attribute=${q(field)}) | map('float', none) | reject('none') | select(${q(NUM_TEST[s.num.op])}, ${num(s.num.value)}) | list | count`;
      else {
        const skipBad = s.neg && !s.attr && s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
        state = `${set}${definedGuard}${skipBad} | ${stateTest(s.state, !s.neg, field)} | list | count`;
      }
      type = 'number';
      break;
    case 'any': {
      const skipBad = s.neg && !s.attr && s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
      state = `${set}${definedGuard}${skipBad} | ${stateTest(s.state, !s.neg, field)} | list | count > 0`;
      type = 'bool';
      break;
    }
    case 'none': {
      const skipBad = s.neg && !s.attr && s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
      state = `${set}${definedGuard}${skipBad} | ${stateTest(s.state, !s.neg, field)} | list | count == 0`;
      type = 'bool';
      break;
    }
    case 'all': {
      const skip = !s.attr && s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
      state = `${set}${definedGuard}${skip} | ${stateTest(s.state, false, field)} | list | count == 0`;
      type = 'bool';
      break;
    }
    case 'names': {
      if (s.pick || s.sortBy) return compileNamesRanked(s, set);
      if (s.num) return compileNamesNum(s, set);
      const skipBad = s.neg && !s.attr && s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
      const names = `${set}${definedGuard}${skipBad} | ${stateTest(s.state, !s.neg, field)} | map(attribute='name') | sort | join(', ') | ${NAMES_CUT}`;
      state = s.empty ? `(${names}) or ${q(s.empty)}` : names;
      type = 'text';
      break;
    }
    case 'value': state = `${ep.expr} | float(${zero ? '0' : 'none'})`; type = 'number'; break;
    case 'words': {
      // a state: Home Assistant's dict lookup; a number: which band it falls in, said as text
      type = 'text';
      if (s.words) {
        state = `{${s.words.map(([k, v]) => `${q(k)}: ${q(v)}`).join(', ')}}.get(${ep.expr}, ${q(s.other)})`;
        if (ep.pre) return { state: `${ep.pre}{{ ${state} }}`, availability: entAvail(s), type, spec: s };
      } else {
        const chain = s.bands.map(([lim, t]) => `${q(t)} if ${VAR} < ${num(lim)} else `).join('');
        return { state: `${ep.pre}{% set ${VAR} = ${ep.expr} | float(none) %}{{ ${q(s.other)} if ${VAR} is none else ${chain}${q(s.top)} }}`, availability: entAvail(s), type, spec: s };
      }
      break;
    }
    case 'since': case 'until': case 'window': case 'text': case 'diff': case 'logic': case 'message': case 'sun': case 'remember': return compileMore(s);
    default: {
      // a number from every member; those that aren't one are left out (or count as 0)
      const vals = zero ? `${set}${definedGuard} | map(attribute=${q(field)}) | map('float', 0)` : `${set}${definedGuard} | map(attribute=${q(field)}) | map('float', none) | reject('none')`;
      state = `${vals} | list | ${AGG[s.combine]}`;
      type = 'number';
    }
  }
  const avail = s.missing === 'unavailable'
    ? (s.src.by === 'entity' ? entAvail(s) : `{{ ${set} | selectattr('state', 'in', ${qList(NO_VALUE)}) | list | count == 0 }}`)
    : null;
  if (s.scale) {
    // converted: done to the number when there is one (and optionally compared to a threshold)
    const r = s.round !== undefined ? ` | round(${s.round})` : '';
    const ex = `${VAR}${s.scale.mul !== 1 ? ` * ${num(s.scale.mul)}` : ''}${s.scale.add ? ` ${s.scale.add < 0 ? '-' : '+'} ${num(Math.abs(s.scale.add))}` : ''}`;
    const scaled = `(${ex})${r}`;
    const canBeNone = maybeNone(s);
    if (s.cmp) {
      const c = `${OPS[s.cmp.op]} ${num(s.cmp.value)}`;
      const st2 = canBeNone
        ? `${ep.pre}{% set ${VAR} = ${state} %}{{ ${VAR} is not none and (${scaled}) ${c} }}`
        : `${ep.pre}{% set ${VAR} = ${state} %}{{ (${scaled}) ${c} }}`;
      return { state: st2, availability: avail, type: 'bool', spec: s };
    }
    const st2 = !canBeNone
      ? `${ep.pre}{% set ${VAR} = ${state} %}{{ ${scaled} }}`
      : `${ep.pre}{% set ${VAR} = ${state} %}{{ ${scaled} if ${VAR} is not none else none }}`;
    return { state: st2, availability: avail, type, spec: s };
  }
  const none = type === 'number' && s.combine !== 'count' && maybeNone(s);
  if (type === 'number' && s.round !== undefined) state += none ? ` | round(${s.round}, default=none)` : ` | round(${s.round})`;
  let text = `${ep.pre}{{ ${state} }}`;
  if (s.cmp) {
    const c = `${OPS[s.cmp.op]} ${num(s.cmp.value)}`;
    // a number that can be none is compared only when it's there (none > 1 is an error)
    text = none ? `${ep.pre}{% set ${VAR} = ${state} %}{{ ${VAR} is not none and ${VAR} ${c} }}` : `${ep.pre}{{ ${state} ${c} }}`;
    type = 'bool';
  }
  return { state: text, availability: avail, type, spec: s };
}

// one entity's value: its state, or an attribute; and whether it can be told
const entBase = (src) => (src.attr ? `state_attr(${q(src.id)}, ${q(src.attr)})` : `states(${q(src.id)})`);
function entAvail(s) {
  if (s.missing !== 'unavailable') return null;
  return s.src.attr ? `{{ state_attr(${q(s.src.id)}, ${q(s.src.attr)}) is not none }}` : `{{ has_value(${q(s.src.id)}) }}`;
}
const NUM_TEST = { gt: 'gt', ge: 'ge', lt: 'lt', le: 'le', eq: 'eq', ne: 'ne' };
const NAMES_VAR = 'found';
// the names of those whose number is below (or above…) a line: a loop, as Home Assistant's templates do it
function compileNamesNum(s, set) {
  const c = `${OPS[s.num.op]} ${num(s.num.value)}`;
  const rawVal = s.attr ? `e.attributes.get(${q(s.attr)})` : 'e.state';
  const names = `${NAMES_VAR}.names | sort | join(', ') | ${NAMES_CUT}`;
  const out = s.empty ? `(${names}) or ${q(s.empty)}` : names;
  return {
    state: `{% set ${NAMES_VAR} = namespace(names=[]) %}{% for e in ${set} if ${rawVal} | float(none) is not none and ${rawVal} | float(none) ${c} %}{% set ${NAMES_VAR}.names = ${NAMES_VAR}.names + [e.name] %}{% endfor %}{{ ${out} }}`,
    availability: s.missing === 'unavailable' ? `{{ ${set} | selectattr('state', 'in', ${qList(NO_VALUE)}) | list | count == 0 }}` : null,
    type: 'text',
    spec: s,
  };
}
// names ranked by numeric value (sort lowest/highest first, or pick the single min/max winner)
function compileNamesRanked(s, set) {
  const rawVal = s.attr ? `e.attributes.get(${q(s.attr)})` : 'e.state';
  const guard = s.num ? `${rawVal} | float(none) is not none and ${rawVal} | float(none) ${OPS[s.num.op]} ${num(s.num.value)}` : `${rawVal} | float(none) is not none`;
  const rev = s.pick === 'max' || (!s.pick && s.sortBy === 'desc');
  const sorted = `${NAMES_VAR}.items | sort(attribute=0${rev ? ', reverse=true' : ''}) | map(attribute=1)`;
  const expr = s.pick
    ? `${sorted} | first | default(${q(s.empty || '')}) | ${NAMES_CUT}`
    : (s.empty ? `(${sorted} | join(', ') | ${NAMES_CUT}) or ${q(s.empty)}` : `${sorted} | join(', ') | ${NAMES_CUT}`);
  return {
    state: `{% set ${NAMES_VAR} = namespace(items=[]) %}{% for e in ${set} if ${guard} %}{% set ${NAMES_VAR}.items = ${NAMES_VAR}.items + [[${rawVal} | float(0), e.name]] %}{% endfor %}{{ ${expr} }}`,
    availability: s.missing === 'unavailable' ? `{{ ${set} | selectattr('state', 'in', ${qList(NO_VALUE)}) | list | count == 0 }}` : null,
    type: 'text',
    spec: s,
  };
}
// a length of time as Jinja writes it: timedelta(hours=16), timedelta(minutes=30)
function td(off) {
  const a = Math.abs(off), h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), sec = a % 60;
  const kw = [h && `hours=${h}`, m && `minutes=${m}`, sec && `seconds=${sec}`].filter(Boolean).join(', ');
  return `timedelta(${kw})`;
}
// a time moved by an offset, as a person writes it: + timedelta(hours=16), - timedelta(minutes=30)
function shift(t, off) {
  if (!off) return t;
  return `(${t} ${off < 0 ? '-' : '+'} ${td(off)})`;
}
// a time (in value) given out as a timestamp (ISO, in Home Assistant's own zone), clock, custom format, or relative duration
function timeOut(s, at, set, availability, relFn = 'time_until') {
  let shown, type = 'text';
  if (s.out === 'clock') shown = `${at}.strftime('%H:%M')`;
  else if (s.out === 'clock12') shown = `${at}.strftime('%I:%M %p')`;
  else if (s.out === 'custom') shown = `${at}.strftime(${q(s.fmt || '%Y-%m-%d %H:%M')})`;
  else if (s.out === 'relative') shown = `${relFn}(${at}, 1)`;
  else { shown = `${at}.isoformat()`; type = 'timestamp'; }
  return { state: `${set}{{ ${shown} if ${VAR} is not none else none }}`, availability, type, spec: s };
}
const TIME_STR_RE = q('^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?$');
// compile a single window (fixed HH:MM, entity time, or sun event) with optional weekday list
function windowPart(from, to, days, pfx = '_w') {
  const isFixed = typeof from === 'string' && typeof to === 'string';
  if (isFixed && from === to) return { pre: '', expr: 'false' };
  const ds = days && days.length && days.length < 7 ? `[${days.join(', ')}]` : null;
  if (isFixed) {
    const a = `today_at(${q(from)})`, b = `today_at(${q(to)})`;
    if (from < to) {
      const time = `${a} <= now() < ${b}`;
      return { pre: '', expr: ds ? `${time} and now().weekday() in ${ds}` : time };
    }
    return {
      pre: '',
      expr: ds
        ? `(now() >= ${a} and now().weekday() in ${ds}) or (now() < ${b} and (now().weekday() - 1) % 7 in ${ds})`
        : `(now() >= ${a} or now() < ${b})`,
    };
  }
  const fv = pfx + 'f', tv = pfx + 't';
  const boundExpr = (b, v) => {
    if (typeof b === 'string') return `{% set ${v} = today_at(${q(b)}) %}`;
    if (b.by === 'sun') return `{% set ${v}_d = as_datetime(state_attr('sun.sun', ${q(b.event)}), none) %}{% set ${v} = today_at((${v}_d | as_local).strftime('%H:%M')) if ${v}_d is not none else none %}`;
    if (!b.id) return `{% set ${v} = none %}`;
    return `{% set ${v}_s = states(${q(b.id)}) %}{% set ${v}_d = as_datetime(${v}_s, none) %}{% set ${v} = today_at((${v}_d | as_local).strftime('%H:%M:%S')) if ${v}_d is not none else (today_at(${v}_s) if ${v}_s is match(${TIME_STR_RE}) else none) %}`;
  };
  const pre = boundExpr(from, fv) + boundExpr(to, tv);
  const daySame = ds ? ` and now().weekday() in ${ds}` : '';
  const overExpr = ds
    ? `((now() >= ${fv} and now().weekday() in ${ds}) or (now() < ${tv} and (now().weekday() - 1) % 7 in ${ds}))`
    : `(now() >= ${fv} or now() < ${tv})`;
  const expr = `${fv} is not none and ${tv} is not none and ${fv} != ${tv} and ((${fv} <= now() < ${tv}${daySame}) if ${fv} < ${tv} else ${overExpr})`;
  return { pre, expr };
}
// compile a condition item (tuple, rich condition object, or nested group)
function compileCondItem(c) {
  if (Array.isArray(c)) return `is_state(${q(c[0])}, ${q(c[1])})`;
  if (c.kind === 'group') {
    const parts = c.items.map(compileCondItem);
    return parts.length ? `(${parts.join(` ${c.op} `)})` : 'false';
  }
  if (c.kind === 'state') return `${c.not ? 'not ' : ''}is_state(${q(c.id)}, ${q(c.state)})`;
  if (c.kind === 'num') {
    const base = c.attr ? `state_attr(${q(c.id)}, ${q(c.attr)})` : `states(${q(c.id)})`;
    return `(${base} | float(none) is not none and ${base} | float(none) ${OPS[c.op]} ${num(c.value)})`;
  }
  if (c.kind === 'attr') {
    const raw = c.value;
    const val = raw === 'true' ? 'true' : raw === 'false' ? 'false' : /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw) ? raw : q(raw);
    return `${c.not ? 'not ' : ''}is_state_attr(${q(c.id)}, ${q(c.attr)}, ${val})`;
  }
  if (c.kind === 'cmp2') {
    const a = c.aAttr ? `state_attr(${q(c.a)}, ${q(c.aAttr)})` : `states(${q(c.a)})`;
    const b = c.bAttr ? `state_attr(${q(c.b)}, ${q(c.bAttr)})` : `states(${q(c.b)})`;
    return `(${a} | float(none) is not none and ${b} | float(none) is not none and (${a} | float(none)) ${OPS[c.op]} (${b} | float(none)))`;
  }
  if (c.kind === 'window') {
    const w = windowPart(c.from, c.to, c.days);
    return `(${w.expr})`;
  }
  return 'false';
}
function compileMore(s) {
  const r = (n) => (n !== undefined ? ` | round(${n})` : '');
  const ep = s.src.by === 'entity' ? entPreamble(s.src) : { pre: '', expr: '' };
  switch (s.combine) {
    case 'since': {
      // the time it changed to what it is now (when it's in one of those states), until now
      const st = s.state ? ` | ${stateTest(s.state, true)}` : '';
      const set = `{% set ${VAR} = expand(${q(s.src.id)})${st} | map(attribute='last_changed') | first | default(none) %}`;
      if (s.out !== 'count') return timeOut(s, shift(`(${VAR} | as_local)`, s.offset), set, entAvail(s), 'time_since');
      const dur = `((now() - ${VAR}).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)}`;
      if (s.cmp) {
        const state = `${set}{{ ${VAR} is not none and (${dur}) ${OPS[s.cmp.op]} ${num(s.cmp.value)} }}`;
        return { state, availability: entAvail(s), type: 'bool', spec: s };
      }
      const state = `${set}{{ ${dur} if ${VAR} is not none else 0 }}`;
      return { state, availability: entAvail(s), type: 'number', spec: s };
    }
    case 'until': {
      // time-only helpers (time.* or time-only input_datetime) use today_at(); timestamps use as_datetime()
      const set = s.timeOnly
        ? `${ep.pre}{% set _ts = ${ep.expr} %}{% set _td = as_datetime(_ts, none) if _ts is string else none %}{% set ${VAR} = today_at((_td | as_local).strftime('%H:%M:%S')) if _td is not none else (today_at(_ts) if _ts is string and _ts is match(${TIME_STR_RE}) else none) %}`
        : `${ep.pre}{% set ${VAR} = as_datetime(${ep.expr}, none) %}`;
      const at = shift(s.timeOnly ? VAR : `(${VAR} | as_local)`, s.offset);
      if (s.out !== 'count') return timeOut(s, at, set, entAvail(s), s.dir === 'since' ? 'time_since' : 'time_until');
      const diff = s.dir === 'since' ? `now() - ${at}` : `${at} - now()`;
      const dur = `((${diff}).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)}`;
      if (s.cmp) {
        const state = `${set}{{ ${VAR} is not none and (${dur}) ${OPS[s.cmp.op]} ${num(s.cmp.value)} }}`;
        return { state, availability: entAvail(s), type: 'bool', spec: s };
      }
      const state = `${set}{{ ${dur} if ${VAR} is not none else none }}`;
      return { state, availability: entAvail(s), type: 'number', spec: s };
    }
    case 'window': {
      const mGuard = s.months ? ` and now().month in [${s.months.join(', ')}]` : '';
      if (s.weekend) {
        const wd = windowPart(s.from, s.to, [0, 1, 2, 3, 4], '_w');
        const we = windowPart(s.weekend.from, s.weekend.to, [5, 6], '_e');
        const body = `((${wd.expr}) or (${we.expr}))${mGuard}`;
        return { state: `${wd.pre}${we.pre}{{ ${body} }}`, availability: null, type: 'bool', spec: s };
      }
      const w = windowPart(s.from, s.to, s.days);
      const expr = mGuard ? `(${w.expr})${mGuard}` : w.expr;
      return { state: `${w.pre}{{ ${expr} }}`, availability: null, type: 'bool', spec: s };
    }
    case 'text': {
      const told = s.src.path || s.src.json ? `${ep.expr} is not none` : (s.src.attr ? `${entBase(s.src)} is not none` : `has_value(${q(s.src.id)})`);
      return { state: `${ep.pre}{{ ${ep.expr} if ${told} else ${q(s.other)} }}`, availability: entAvail(s), type: 'text', spec: s };
    }
    case 'diff': {
      const [a, b] = s.src.ids, attrs = s.src.attrs || ['', ''];
      const aRead = attrs[0] ? `state_attr(${q(a)}, ${q(attrs[0])})` : `states(${q(a)})`;
      const bRead = attrs[1] ? `state_attr(${q(b)}, ${q(attrs[1])})` : `states(${q(b)})`;
      const aAv = attrs[0] ? `state_attr(${q(a)}, ${q(attrs[0])}) is not none` : `has_value(${q(a)})`;
      const bAv = attrs[1] ? `state_attr(${q(b)}, ${q(attrs[1])}) is not none` : `has_value(${q(b)})`;
      const avail = s.missing === 'unavailable' ? `{{ ${aAv} and ${bAv} }}` : null;
      const op = s.mathOp || 'sub';
      const nz = op === 'div' || op === 'pct' ? ' and b != 0' : '';
      const rawExpr = op === 'abs_diff' ? '(a - b) | abs'
        : op === 'add' ? '(a + b)'
        : op === 'mul' ? '(a * b)'
        : op === 'div' ? '(a / b)'
        : op === 'pct' ? '((a / b) * 100)'
        : '(a - b)';
      const ex = s.scale
        ? `((${rawExpr})${s.scale.mul !== 1 ? ` * ${num(s.scale.mul)}` : ''}${s.scale.add ? ` ${s.scale.add < 0 ? '-' : '+'} ${num(Math.abs(s.scale.add))}` : ''})`
        : rawExpr;
      const pre = `{% set a = ${aRead} | float(none) %}{% set b = ${bRead} | float(none) %}`;
      if (s.cmp) {
        const state = `${pre}{{ a is not none and b is not none${nz} and ${ex} ${OPS[s.cmp.op]} ${num(s.cmp.value)} }}`;
        return { state, availability: avail, type: 'bool', spec: s };
      }
      const state = `${pre}{{ ${ex}${r(s.round)} if a is not none and b is not none${nz} else none }}`;
      return { state, availability: avail, type: 'number', spec: s };
    }
    case 'logic': {
      const parts = s.src.conds.map(compileCondItem);
      return { state: `{{ ${parts.length ? parts.join(` ${s.op} `) : 'false'} }}`, availability: null, type: 'bool', spec: s };
    }
    case 'sun': {
      // a time, as Home Assistant's timestamp sensors give it (ISO, in its own time zone), a time of day, or how long until it
      const set = `{% set ${VAR} = as_datetime(state_attr('sun.sun', ${q(s.event)}), none) %}`;
      if (s.offset > 0) {
        // after an event: sun.sun jumps to tomorrow's the moment today's passes, so check yesterday's + offset first
        const d = td(s.offset);
        const set2 = `${set}{% set prev = (${VAR} | as_local) - timedelta(days=1) + ${d} if ${VAR} is not none else none %}`;
        const at = `(prev if now() <= prev + timedelta(minutes=1) else (${VAR} | as_local) + ${d})`;
        if (s.out !== 'count') return timeOut(s, at, set2, null, 'time_until');
        return { state: `${set2}{{ ((${at} - now()).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)} if ${VAR} is not none else none }}`, availability: null, type: 'number', spec: s };
      }
      const at = shift(`(${VAR} | as_local)`, s.offset);
      if (s.out !== 'count') return timeOut(s, at, set, null, 'time_until');
      return { state: `${set}{{ ((${at} - now()).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)} if ${VAR} is not none else none }}`, availability: null, type: 'number', spec: s };
    }
    case 'remember': {
      // trigger-based template: remember time/value, daily min/max, running counter, or custom triggers
      const mode = s.mode || 'remember';
      const baseTrig = { trigger: 'state', entity_id: s.src.id, to: s.to || null };
      if (s.from) baseTrig.from = s.from;
      if (s.for) baseTrig.for = s.for;
      if (mode === 'daily_min' || mode === 'daily_max') {
        const cmp = mode === 'daily_min' ? '<' : '>';
        const triggers = [{ trigger: 'time', at: '00:00:00', id: 'reset' }, { trigger: 'state', entity_id: s.src.id }];
        const state = `{% set v = states(${q(s.src.id)}) | float(none) %}{% set cur = this.state | float(none) %}{{ v if trigger.id == 'reset' or cur is none else (v if v is not none and v ${cmp} cur else cur) }}`;
        return { state, availability: null, type: 'number', triggers, trigger: triggers[0], yaml: true, outKind: 'sensor', extraAttrs: s.extraAttrs, spec: s };
      }
      if (mode === 'counter') {
        const triggers = s.reset === 'midnight' ? [{ trigger: 'time', at: '00:00:00', id: 'reset' }, baseTrig] : [baseTrig];
        const state = s.reset === 'midnight'
          ? `{{ 0 if trigger.id == 'reset' else (this.state | int(0)) + 1 }}`
          : `{{ (this.state | int(0)) + 1 }}`;
        return { state, availability: null, type: 'number', triggers, trigger: triggers[0], yaml: true, outKind: 'sensor', extraAttrs: s.extraAttrs, spec: s };
      }
      const triggers = mode === 'custom'
        ? (s.triggers && s.triggers.length ? s.triggers : (s.src.id ? [baseTrig] : []))
        : (s.src.id ? [baseTrig, ...(s.triggers || [])] : (s.triggers || []));
      const state = s.keep === 'value' ? `{{ states(${q(s.of)}) }}` : `{{ ${shift('now()', s.offset)}.isoformat() }}`;
      const outKind = s.keep === 'value' && s.outKind === 'binary_sensor' ? 'binary_sensor' : 'sensor';
      const type = outKind === 'binary_sensor' ? 'bool' : (s.keep === 'value' ? 'text' : 'timestamp');
      return { state, availability: null, type, trigger: triggers[0], triggers: triggers.length > 1 ? triggers : undefined, yaml: true, outKind, extraAttrs: s.extraAttrs, spec: s };
    }
    case 'message': {
      let pre = '';
      const parts = s.src.parts.map((p, idx) => {
        if (p.text !== undefined) return q(p.text);
        if (p.path || p.json) {
          const ep2 = entPreamble(p, `_m${idx}`);
          pre += ep2.pre;
          return ep2.expr;
        }
        return entBase(p);
      });
      return { state: `${pre}{{ ${parts.length ? parts.join(' ~ ') : "''"} }}`, availability: null, type: 'text', spec: s };
    }
    default: return null;
  }
}

// ---- reading a spec back from Home Assistant's tree of a template (template_parse) ----

const BAD = Symbol('not a constant');
// a node's value when it is a constant (a string, number, yes/no, none, or a list of them)
function lit(n) {
  if (!n) return BAD;
  if (n.t === 'Const') return n.value === undefined ? BAD : n.value;
  if (n.t === 'Neg' && n.node && n.node.t === 'Const' && typeof n.node.value === 'number') return -n.node.value;
  if (n.t === 'List') {
    const xs = (n.items || []).map(lit);
    return xs.includes(BAD) ? BAD : xs;
  }
  return BAD;
}
// a filter, test or call with constant arguments only: { name, args, kw }
function callOf(n, name) {
  if (!n || n.dyn_args || n.dyn_kwargs) return null;
  const args = (n.args || []).map(lit);
  if (args.includes(BAD)) return null;
  const kw = {};
  for (const k of n.kwargs || []) {
    const v = lit(k.value);
    if (v === BAD) return null;
    kw[k.key] = v;
  }
  return { name, args, kw };
}
// a call of a global by name
const globalCall = (n) => (n && n.t === 'Call' && n.node && n.node.t === 'Name' ? callOf(n, n.node.name) : null);
// an expression's filters, in order, on what they start from
function chainOf(n) {
  const fs = [];
  while (n && n.t === 'Filter') {
    const c = callOf(n, n.name);
    if (!c) return null;
    fs.unshift(c);
    n = n.node;
  }
  return n ? { base: n, fs } : null;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isF = (f, name, args = [], kw = {}) => !!f && f.name === name && same(f.args, args) && same(f.kw, kw);
// stable text of a value, keys sorted, to compare specs
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
    : JSON.stringify(v));

// a set: what it starts from and the narrowing filters; i is the first filter after them
function readSet(ch) {
  const b = ch.base;
  let src = null;
  if (b.t === 'Getattr' && b.node && b.node.t === 'Name' && b.node.name === 'states' && DOMAIN_RE.test(String(b.attr))) src = { by: 'domain', domain: b.attr };
  const ex = globalCall(b);
  if (ex && ex.name === 'expand' && ex.args.length === 1 && !Object.keys(ex.kw).length) {
    const a = ex.args[0];
    if (Array.isArray(a) && a.every((x) => typeof x === 'string')) src = { by: 'entities', ids: a };
    else if (typeof a === 'string') src = { by: 'group', id: a };
  } else if (b.t === 'Call' && b.node && b.node.t === 'Name' && b.node.name === 'expand' && (b.args || []).length === 1
    && !(b.kwargs || []).length && !b.dyn_args && !b.dyn_kwargs) {
    const fn = globalCall(b.args[0]);
    if (fn && FN_BY[fn.name] && fn.args.length === 1 && typeof fn.args[0] === 'string' && !Object.keys(fn.kw).length) src = { by: FN_BY[fn.name], id: fn.args[0] };
  }
  if (!src) return null;
  let i = 0;
  const only = {};
  if (isF(ch.fs[i], 'selectattr', ['domain', 'eq', ch.fs[i] && ch.fs[i].args[2]]) && typeof ch.fs[i].args[2] === 'string') { only.domain = ch.fs[i].args[2]; i++; }
  if (isF(ch.fs[i], 'selectattr', ['attributes.device_class', 'eq', ch.fs[i] && ch.fs[i].args[2]]) && typeof ch.fs[i].args[2] === 'string') { only.dc = ch.fs[i].args[2]; i++; }
  return { src, only: Object.keys(only).length ? only : null, i };
}
// (0.37.0rc3) a set read by an attribute: selectattr('attributes.x', 'defined') first, then everything on that field
function takeAttr(rest) {
  const f = rest[0];
  if (f && f.name === 'selectattr' && !Object.keys(f.kw).length && f.args.length === 2 && f.args[1] === 'defined' && typeof f.args[0] === 'string' && f.args[0].startsWith('attributes.') && f.args[0].length > 11) {
    return { attr: f.args[0].slice(11), field: f.args[0], rest: rest.slice(1) };
  }
  return { field: 'state', rest };
}
// selectattr('state', 'eq', x) or selectattr('state', 'in', [..]) (or rejectattr): the states it names
function readStates(f, name, field = 'state') {
  if (!f || f.name !== name || Object.keys(f.kw).length || f.args.length !== 3 || f.args[0] !== field) return null;
  if (f.args[1] === 'eq' && typeof f.args[2] === 'string') return [f.args[2]];
  if (f.args[1] === 'in' && Array.isArray(f.args[2]) && f.args[2].length && f.args[2].every((x) => typeof x === 'string')) return f.args[2];
  return null;
}
// the output of a template made of one expression (whitespace around it aside), or of one set and one expression
function bodyOf(parsed) {
  if (!parsed || !parsed.ok || !parsed.tree || parsed.tree.t !== 'Template') return null;
  const blank = (n) => n.t === 'Output' && (n.nodes || []).every((x) => x.t === 'TemplateData' && !String(x.data).trim());
  const body = (parsed.tree.body || []).filter((n) => !blank(n));
  const exprs = (o) => (o.nodes || []).filter((x) => !(x.t === 'TemplateData' && !String(x.data).trim()));
  if (body.length === 1 && body[0].t === 'Output' && exprs(body[0]).length === 1) return { expr: exprs(body[0])[0] };
  if (body.length === 2 && body[0].t === 'Assign' && body[0].target && body[0].target.t === 'Name' && body[1].t === 'Output' && exprs(body[1]).length === 1) {
    return { set: body[0].target.name, value: body[0].node, expr: exprs(body[1])[0] };
  }
  return null;
}
const cmpOf = (n) => (n && n.t === 'Compare' && (n.ops || []).length === 1 && JINJA_OPS[n.ops[0].op] && typeof lit(n.ops[0].expr) === 'number'
  ? { expr: n.expr, op: JINJA_OPS[n.ops[0].op], value: lit(n.ops[0].expr) } : null);

// the number part of a spec (count, a number from a set, one value), with its rounding
function readNumber(n) {
  const ch = chainOf(n);
  if (!ch) return null;
  const fs = [...ch.fs];
  let round;
  const last = fs[fs.length - 1];
  if (last && last.name === 'round' && last.args.length === 1 && Number.isInteger(last.args[0])) {
    if (same(last.kw, {})) round = { n: last.args[0], none: false };
    else if (same(last.kw, { default: null })) round = { n: last.args[0], none: true };
    if (round) fs.pop();
  }
  const withRound = (s, none) => {
    if (!round) return s;
    if (round.none !== none) return null;
    return { ...s, round: round.n };
  };
  // one entity's value
  const st = globalCall(ch.base);
  if (st && st.name === 'states' && st.args.length === 1 && typeof st.args[0] === 'string' && !Object.keys(st.kw).length) {
    if (fs.length !== 1 || fs[0].name !== 'float' || fs[0].args.length !== 1 || Object.keys(fs[0].kw).length) return null;
    const d = fs[0].args[0];
    if (d !== null && d !== 0) return null;
    return withRound({ src: { by: 'entity', id: st.args[0] }, combine: 'value', missing: d === 0 ? 'zero' : 'unavailable' }, d !== 0);
  }
  const set = readSet({ base: ch.base, fs });
  if (!set) return null;
  const ta = takeAttr(fs.slice(set.i)), rest = ta.rest;
  const base = { src: set.src };
  if (set.only) base.only = set.only;
  if (ta.attr) base.attr = ta.attr;
  // a count
  const sel = readStates(rest[0], 'selectattr', ta.field);
  if (sel && rest.length === 3 && isF(rest[1], 'list') && isF(rest[2], 'count')) {
    return round ? null : { ...base, state: sel, combine: 'count', missing: 'skip' };
  }
  // a number from every member
  if (!isF(rest[0], 'map', [], { attribute: ta.field })) return null;
  let i = 1;
  let missing;
  if (isF(rest[1], 'map', ['float', null]) && isF(rest[2], 'reject', ['none'])) { missing = 'skip'; i = 3; }
  else if (isF(rest[1], 'map', ['float', 0])) { missing = 'zero'; i = 2; }
  else return null;
  if (!isF(rest[i], 'list')) return null;
  const agg = rest.slice(i + 1);
  let combine = null;
  if (agg.length === 1 && isF(agg[0], 'sum')) combine = 'sum';
  else if (agg.length === 1 && isF(agg[0], 'average', [], { default: null })) combine = 'average';
  else if (agg.length === 1 && isF(agg[0], 'median', [], { default: null })) combine = 'median';
  else if (agg.length === 2 && (isF(agg[0], 'min') || isF(agg[0], 'max')) && isF(agg[1], 'default', [null])) combine = agg[0].name;
  if (!combine) return null;
  return withRound({ ...base, combine, missing }, combine !== 'sum');
}

// what a template's state reads as a spec, before what can't be told is settled by its availability
function readState(parsed) {
  const b = bodyOf(parsed);
  if (!b) return null;
  if (b.set) {
    const bands = readBands(b);
    if (bands) return bands;
    // {% set value = <number> %}{{ value is not none and value > 1 }}
    const e = b.expr;
    if (b.set !== VAR || e.t !== 'And' || !e.left || e.left.t !== 'Not' || !e.left.node || e.left.node.t !== 'Test') return null;
    const t = e.left.node;
    if (t.name !== 'none' || (t.args || []).length || (t.kwargs || []).length || !t.node || t.node.t !== 'Name' || t.node.name !== VAR) return null;
    const c = cmpOf(e.right);
    if (!c || !c.expr || c.expr.t !== 'Name' || c.expr.name !== VAR) return null;
    const s = readNumber(b.value);
    if (!s || s.combine === 'count' || !maybeNone(s)) return null;
    return { ...s, cmp: { op: c.op, value: c.value } };
  }
  const e = b.expr;
  const words = readWords(e);
  if (words) return words;
  // names, and the text for none
  let namesExpr = e;
  let empty;
  if (e.t === 'Or' && typeof lit(e.right) === 'string') { namesExpr = e.left; empty = lit(e.right); }
  const nc = chainOf(namesExpr);
  if (nc) {
    const set = readSet(nc);
    if (set) {
      const ta = takeAttr(nc.fs.slice(set.i)), rest = ta.rest;
      const sel = readStates(rest[0], 'selectattr', ta.field);
      if (sel && rest.length === 5 && isF(rest[1], 'map', [], { attribute: 'name' }) && isF(rest[2], 'sort') && isF(rest[3], 'join', [', '])
        && isF(rest[4], 'truncate', [255, true, '…', 0])) {
        const s = { src: set.src };
        if (set.only) s.only = set.only;
        if (ta.attr) s.attr = ta.attr;
        Object.assign(s, { state: sel, combine: 'names', missing: 'skip' });
        if (empty !== undefined) s.empty = empty;
        return s;
      }
    }
  }
  if (empty !== undefined) return null;
  const c = cmpOf(e);
  if (c) {
    // any, none, all: a count compared with 0
    const ch = chainOf(c.expr);
    const set = ch && readSet(ch);
    if (set) {
      const ta = takeAttr(ch.fs.slice(set.i)), rest = ta.rest;
      const s = { src: set.src };
      if (set.only) s.only = set.only;
      if (ta.attr) s.attr = ta.attr;
      const tail = rest.length >= 3 && isF(rest[rest.length - 2], 'list') && isF(rest[rest.length - 1], 'count');
      const sel = tail && rest.length === 3 && readStates(rest[0], 'selectattr', ta.field);
      if (sel && c.value === 0 && c.op === 'gt') return { ...s, state: sel, combine: 'any', missing: 'skip' };
      if (sel && c.value === 0 && c.op === 'eq') return { ...s, state: sel, combine: 'none', missing: 'skip' };
      if (tail && c.value === 0 && c.op === 'eq') {
        if (rest.length === 3 && readStates(rest[0], 'rejectattr', ta.field)) return { ...s, state: readStates(rest[0], 'rejectattr', ta.field), combine: 'all', missing: 'unavailable' };
        if (rest.length === 4 && isF(rest[0], 'rejectattr', ['state', 'in', NO_VALUE]) && readStates(rest[1], 'rejectattr')) {
          return { ...s, state: readStates(rest[1], 'rejectattr'), combine: 'all', missing: 'skip' };
        }
      }
    }
    // a number compared, where it can't be none
    const n = readNumber(c.expr);
    if (n && (n.combine === 'count' || !maybeNone(n))) return { ...n, cmp: { op: c.op, value: c.value } };
    return null;
  }
  return readNumber(e);
}

// {'on': 'Open', …}.get(states('x'), 'Unknown')
function readWords(e) {
  if (!e || e.t !== 'Call' || !e.node || e.node.t !== 'Getattr' || e.node.attr !== 'get' || !e.node.node || e.node.node.t !== 'Dict') return null;
  if ((e.args || []).length !== 2 || (e.kwargs || []).length || e.dyn_args || e.dyn_kwargs) return null;
  const st = globalCall(e.args[0]), other = lit(e.args[1]);
  if (!st || st.name !== 'states' || st.args.length !== 1 || typeof st.args[0] !== 'string' || Object.keys(st.kw).length || typeof other !== 'string') return null;
  const words = [];
  for (const p of e.node.node.items || []) {
    const k = lit(p.key), v = lit(p.value);
    if (typeof k !== 'string' || typeof v !== 'string') return null;
    words.push([k, v]);
  }
  return { src: { by: 'entity', id: st.args[0] }, combine: 'words', missing: 'skip', words, other };
}
// {% set value = states('x') | float(none) %}{{ 'Unknown' if value is none else 'Low' if value < 20 else 'High' }}
function readBands(b) {
  if (b.set !== VAR) return null;
  const ch = chainOf(b.value), st = ch && globalCall(ch.base);
  if (!st || st.name !== 'states' || st.args.length !== 1 || typeof st.args[0] !== 'string' || ch.fs.length !== 1 || !isF(ch.fs[0], 'float', [null])) return null;
  let e = b.expr;
  if (!e || e.t !== 'CondExpr' || !e.test || e.test.t !== 'Test' || e.test.name !== 'none' || !e.test.node || e.test.node.name !== VAR || (e.test.args || []).length) return null;
  const other = lit(e.expr1);
  if (typeof other !== 'string') return null;
  e = e.expr2;
  const bands = [];
  while (e && e.t === 'CondExpr') {
    const c = cmpOf(e.test), t = lit(e.expr1);
    if (!c || c.op !== 'lt' || !c.expr || c.expr.t !== 'Name' || c.expr.name !== VAR || typeof t !== 'string') return null;
    bands.push([c.value, t]);
    e = e.expr2;
  }
  const top = lit(e);
  if (!bands.length || typeof top !== 'string') return null;
  return { src: { by: 'entity', id: st.args[0] }, combine: 'words', missing: 'skip', bands, top, other };
}

// (0.37.0rc3) a path into one entity's value: {% set _src = states('x') %} and a step for each part of the path (and
// one for JSON). What is left reads as if _src were the value itself; the path is put back on what it reads as.
const SRC_VAR = '_src';
function unpath(parsed) {
  const body = parsed.tree && parsed.tree.t === 'Template' ? parsed.tree.body || [] : [];
  const mine = (n) => n && n.t === 'Assign' && n.target && n.target.t === 'Name' && n.target.name === SRC_VAR;
  const pre = body.filter(mine);
  if (pre.length < 2 || !entOf(pre[0].node)) return null;
  let json = false;
  const segs = [];
  pre.slice(1).forEach((a) => {
    let got = null;
    walk(a.node, (n) => {
      if (got) return;
      if (n.t === 'Filter' && n.name === 'from_json') got = { json: true };
      else if (n.t === 'Call' && n.node && n.node.t === 'Getattr' && n.node.attr === 'get' && (n.args || []).length === 1 && typeof lit(n.args[0]) === 'string') got = { seg: lit(n.args[0]) };
      else if (n.t === 'Getitem' && Number.isInteger(lit(n.arg))) got = { seg: lit(n.arg) };
    });
    if (got && got.json) json = true; else if (got) segs.push(got.seg);
  });
  const path = segs.map((x, i) => (typeof x === 'number' ? `[${x}]` : (i ? '.' : '') + x)).join('');
  const put = (n) => (Array.isArray(n) ? n.map(put) : n && typeof n === 'object' ? (n.t === 'Name' && n.name === SRC_VAR ? pre[0].node : Object.fromEntries(Object.entries(n).map(([k, v]) => [k, put(v)]))) : n);
  return { parsed: { ...parsed, tree: { ...parsed.tree, body: body.filter((n) => !mine(n)).map(put) } }, path, json };
}

// the spec a template was made from (its state, and its availability or null), or null when the blocks don't make it:
// the spec compiles to the same template (the same text, spaces aside), so editing it in the blocks changes only what
// the person changes. What the tree says gives the candidates; the compiled text decides.
export function tplDecompile(stateParsed, availParsed) {
  if (!stateParsed || !stateParsed.ok) return null;
  if (availParsed && !availParsed.ok) return null;
  const found = [];
  const s = readState(stateParsed);
  if (s) MISSING.forEach((m) => found.push({ ...s, missing: m }));
  found.push(...moreCandidates(stateParsed));
  const up = unpath(stateParsed);
  if (up) {
    const onPath = (c) => (c && c.src && c.src.by === 'entity' ? { ...c, src: Object.assign({}, c.src, up.path ? { path: up.path } : {}, up.json ? { json: true } : {}) } : null);
    const s2 = readState(up.parsed);
    if (s2) MISSING.forEach((m) => found.push(onPath({ ...s2, missing: m })));
    found.push(...moreCandidates(up.parsed).map(onPath));
  }
  const want = norm(stateParsed.source), wantA = availParsed ? norm(availParsed.source) : null;
  for (const c of found) {
    if (!c) continue;
    const clean = tplCleanSpec(c);
    const made = tplCompile(clean);
    if (norm(made.state) === want && (made.availability ? norm(made.availability) : null) === wantA) return clean;
  }
  return null;
}
// a template's text with its spaces made one (outside quotes), for comparing what the blocks write with what's there
export function norm(t) {
  const s = String(t == null ? '' : t);
  let out = '', quote = null, sp = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { out += ch; if (ch === '\\') { out += s[++i] || ''; } else if (ch === quote) quote = null; continue; }
    if (/\s/.test(ch)) { sp = true; continue; }
    if (sp && out && !/[([{]$/.test(out) && !/[)\]},]/.test(ch)) out += ' ';
    sp = false;
    if (ch === '"' || ch === "'") quote = ch;
    out += ch;
  }
  return out.trim();
}

// ---- candidates for the goals that are more than one expression: read from the tree, settled by compiling them
function walk(n, fn) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { n.forEach((x) => walk(x, fn)); return; }
  if (n.t) fn(n);
  Object.keys(n).forEach((k) => { if (k !== 's' && k !== 't' && k !== 'l') walk(n[k], fn); });
}
// one entity's value in a tree: states('x') or state_attr('x', 'a')
function entOf(n) {
  const c = globalCall(n);
  if (!c || Object.keys(c.kw).length) return null;
  if (c.name === 'states' && c.args.length === 1 && typeof c.args[0] === 'string') return { by: 'entity', id: c.args[0] };
  if (c.name === 'state_attr' && c.args.length === 2 && c.args.every((x) => typeof x === 'string')) return { by: 'entity', id: c.args[0], attr: c.args[1] };
  return null;
}
const ROUNDS = [undefined, 0, 1, 2, 3, 4, 5, 6];
function moreCandidates(parsed) {
  const tree = parsed.tree, out = [];
  const nodes = [];
  walk(tree, (n) => nodes.push(n));
  const ents = nodes.map(entOf).filter(Boolean);
  const consts = nodes.filter((n) => n.t === 'Const').map((n) => n.value);
  const nums = consts.filter((v) => typeof v === 'number');
  const negs = nodes.filter((n) => n.t === 'Neg').map(lit).filter((v) => typeof v === 'number');
  const allNums = [...nums, ...negs];
  const strs = consts.filter((v) => typeof v === 'string');
  const each = (base, keys, fn) => {
    // every combination of the listed choices
    const go = (i, acc) => { if (i === keys.length) { fn({ ...base, ...acc }); return; } keys[i][1].forEach((v) => go(i + 1, { ...acc, [keys[i][0]]: v })); };
    go(0, {});
  };
  const pushAll = (base, keys) => each(base, keys, (c) => out.push(c));
  // a time moved: timedelta(hours=…, minutes=…, seconds=…), either way
  const offs = [undefined, ...nodes.map(globalCall).filter((c) => c && c.name === 'timedelta' && !c.args.length).flatMap((c) => {
    const v = ['days', 'hours', 'minutes', 'seconds'].reduce((a, k, i) => a + (+c.kw[k] || 0) * [86400, 3600, 60, 1][i], 0);
    return Number.isInteger(v) && v ? [v, -v] : [];
  })];
  const asTime = [['out', ['time', 'clock']], ['offset', offs]];
  // a sun time (first: it reads as one of sun.sun's attributes too)
  const sunAttr = nodes.map(entOf).find((e) => e && e.id === 'sun.sun' && e.attr);
  if (sunAttr) {
    pushAll({ src: { by: 'sun' }, combine: 'sun', event: sunAttr.attr }, asTime);
    pushAll({ src: { by: 'sun' }, combine: 'sun', event: sunAttr.attr, out: 'count' }, [['unit', ['min', 'h', 'd']], ['round', ROUNDS], ['offset', offs]]);
  }
  // an entity's value, with its attribute: value (scaled or compared), words, text, until
  ents.forEach((src) => {
    pushAll({ src, combine: 'value' }, [['missing', ['unavailable', 'zero']], ['round', ROUNDS]]);
    allNums.forEach((v) => OP_KEYS.forEach((op) => out.push({ src, combine: 'value', missing: 'unavailable', cmp: { op, value: v } }, { src, combine: 'value', missing: 'zero', cmp: { op, value: v } })));
    const m = String(parsed.source).match(/\(value \* (-?[\d.e+]+)(?: ([+-]) ([\d.e+]+))?\)|\(value ([+-]) ([\d.e+]+)\)/);
    if (m) {
      const scale = m[1] !== undefined ? { mul: +m[1], add: m[2] ? (m[2] === '-' ? -m[3] : +m[3]) : 0 } : { mul: 1, add: m[4] === '-' ? -m[5] : +m[5] };
      pushAll({ src, combine: 'value', scale }, [['missing', ['unavailable', 'zero', 'skip']], ['round', ROUNDS]]);
    }
    strs.forEach((other) => pushAll({ src, combine: 'text', other }, [['missing', ['skip', 'unavailable']]]));
    pushAll({ src, combine: 'until' }, [['dir', ['until', 'since']], ['unit', ['d', 'h', 'min']], ['round', ROUNDS], ['missing', ['skip', 'unavailable']], ['offset', offs]]);
    pushAll({ src, combine: 'until' }, [...asTime, ['missing', ['skip', 'unavailable']]]);
    const w = nodes.find((n) => n.t === 'Dict') ? readWords(nodes.find((n) => n.t === 'Call' && n.node && n.node.t === 'Getattr' && n.node.attr === 'get')) : null;
    if (w) pushAll({ ...w, src }, [['missing', ['skip', 'unavailable']]]);
  });
  // how long since: expand('x') | selectattr(state) | map(attribute='last_changed') | first
  nodes.filter((n) => n.t === 'Assign').forEach((a) => {
    const ch = chainOf(a.node), ex = ch && globalCall(ch.base);
    if (ex && ex.name === 'expand' && typeof ex.args[0] === 'string') {
      const st = readStates(ch.fs[0], 'selectattr');
      pushAll({ src: { by: 'entity', id: ex.args[0] }, combine: 'since', state: st || [] }, [['unit', ['min', 'h', 'd']], ['round', ROUNDS], ['missing', ['skip', 'unavailable']]]);
      pushAll({ src: { by: 'entity', id: ex.args[0] }, combine: 'since', state: st || [] }, [...asTime, ['missing', ['skip', 'unavailable']]]);
    }
    const ts = globalCall(a.node);
    if (ts && ts.name === 'as_datetime' && a.node.args && entOf(a.node.args[0])) {
      pushAll({ src: entOf(a.node.args[0]), combine: 'until' }, [['dir', ['until', 'since']], ['unit', ['d', 'h', 'min']], ['round', ROUNDS], ['missing', ['skip', 'unavailable']], ['offset', offs]]);
      pushAll({ src: entOf(a.node.args[0]), combine: 'until' }, [...asTime, ['missing', ['skip', 'unavailable']]]);
    }
  });
  // one less another
  const two = nodes.filter((n) => n.t === 'Assign' && n.target && (n.target.name === 'a' || n.target.name === 'b')).map((n) => chainOf(n.node)).map((ch) => ch && entOf(ch.base)).filter(Boolean);
  if (two.length === 2) {
    const ids = two.map((x) => x.id);
    pushAll({ src: { by: 'entities', ids }, combine: 'diff' }, [['round', ROUNDS], ['missing', ['skip', 'unavailable']]]);
    allNums.forEach((v) => OP_KEYS.forEach((op) => ['skip', 'unavailable'].forEach((missing) => out.push({ src: { by: 'entities', ids }, combine: 'diff', cmp: { op, value: v }, missing }))));
  }
  // a time of day
  const times = nodes.filter((n) => n.t === 'Call' && n.node && n.node.name === 'today_at').map((n) => lit((n.args || [])[0])).filter((v) => typeof v === 'string');
  if (times.length === 2) {
    const days = nodes.filter((n) => n.t === 'List').map(lit).find((v) => Array.isArray(v) && v.every((d) => Number.isInteger(d)));
    [[times[0], times[1]], [times[1], times[0]]].forEach(([from, to]) => out.push({ src: { by: 'clock' }, combine: 'window', from, to, days: days || [] }));
  }
  // several states at once
  const conds = nodes.filter((n) => n.t === 'Call' && n.node && n.node.name === 'is_state').map((n) => (n.args || []).map(lit)).filter((a) => a.length === 2 && a.every((x) => typeof x === 'string'));
  if (conds.length) ['and', 'or'].forEach((op) => out.push({ src: { by: 'conds', conds }, combine: 'logic', op }));
  // (0.37.0rc3) ... and the other things it can ask: is not, an attribute's value, and a group in brackets
  const b0 = bodyOf(parsed);
  if (b0 && !b0.set) {
    const one = (n) => {
      const not = n && n.t === 'Not', x = not ? n.node : n, c = x && x.t === 'Call' && x.node && x.node.t === 'Name' ? x : null;
      if (!c || (c.kwargs || []).length || c.dyn_args || c.dyn_kwargs) return null;
      const a = (c.args || []).map(lit);
      if (c.node.name === 'is_state' && a.length === 2 && a.every((v) => typeof v === 'string')) return not ? { kind: 'state', id: a[0], state: a[1], not: true } : [a[0], a[1]];
      if (c.node.name === 'is_state_attr' && a.length === 3 && typeof a[0] === 'string' && typeof a[1] === 'string' && ['string', 'number', 'boolean'].includes(typeof a[2])) return Object.assign({ kind: 'attr', id: a[0], attr: a[1], value: String(a[2]) }, not ? { not: true } : {});
      return null;
    };
    const flat = (n, t) => (n && n.t === t ? [...flat(n.left, t), ...flat(n.right, t)] : [n]);
    const items = (n, t, depth) => {
      const got = flat(n, t).map((x) => (x && (x.t === 'And' || x.t === 'Or') ? (depth < 2 ? (() => { const inner = items(x, x.t, depth + 1); return inner ? { kind: 'group', op: x.t === 'Or' ? 'or' : 'and', items: inner } : null; })() : null) : one(x)));
      return got.every(Boolean) ? got : null;
    };
    const e = b0.expr, top = e.t === 'And' || e.t === 'Or' ? e.t : null, list = items(e, top || 'And', 0);
    if (list) (top ? [top === 'Or' ? 'or' : 'and'] : ['and', 'or']).forEach((op) => out.push({ src: { by: 'conds', conds: list }, combine: 'logic', op }));
  }
  // a sentence: texts and values joined with ~
  const b = bodyOf(parsed);
  if (b && !b.set && (b.expr.t === 'Concat' || entOf(b.expr) || b.expr.t === 'Const')) {
    const parts = (b.expr.t === 'Concat' ? b.expr.nodes : [b.expr]).map((n) => (n.t === 'Const' && typeof n.value === 'string' ? { text: n.value } : entOf(n)));
    if (parts.every(Boolean)) out.push({ src: { by: 'message', parts: parts.map((p) => (p.by ? (p.attr ? { id: p.id, attr: p.attr } : { id: p.id }) : p)) }, combine: 'message' });
  }
  // those below a line: their names (a loop) or how many (select)
  nodes.filter((n) => n.t === 'For').forEach((f) => {
    const ch = chainOf(f.iter), set = ch && readSet(ch);
    if (!set) return;
    const base = { src: set.src, only: set.only || undefined, combine: 'names' };
    allNums.forEach((v) => OP_KEYS.forEach((op) => {
      out.push({ ...base, num: { op, value: v }, missing: 'skip' }, { ...base, num: { op, value: v }, missing: 'unavailable' });
      strs.forEach((empty) => out.push({ ...base, num: { op, value: v }, missing: 'skip', empty }, { ...base, num: { op, value: v }, missing: 'unavailable', empty }));
    }));
  });
  if (b && !b.set) {
    const c = cmpOf(b.expr);
    const ch = chainOf(c ? c.expr : b.expr), set = ch && readSet(ch);
    const sel = ch && ch.fs.find((f) => f.name === 'select' && f.args.length === 2 && NUM_TEST[f.args[0]] && typeof f.args[1] === 'number');
    if (set && sel) ['skip', 'unavailable'].forEach((m) => out.push(Object.assign({ src: set.src, only: set.only || undefined, combine: 'count', num: { op: sel.args[0], value: sel.args[1] }, missing: m }, c ? { cmp: { op: c.op, value: c.value } } : {})));
  }
  return out;
}
const OP_KEYS = Object.keys(OPS);

// the set a spec reads (its state objects, narrowed as it says, or not), as Jinja; null for one entity
export function tplSetOf(raw, narrowed = true) {
  const s = tplCleanSpec(raw);
  if (s.src.by === 'entity') return null;
  return setExpr(narrowed ? s : { ...s, only: undefined });
}
// what a spec is for, in the studio's goals
export function tplGoalOf(raw) {
  const s = tplCleanSpec(raw);
  if (s.combine === 'names') return 'names';
  if (s.combine === 'words' || s.combine === 'text') return 'words';
  if (['since', 'until', 'window', 'logic', 'message', 'sun', 'remember'].includes(s.combine)) return s.combine;
  if (s.combine === 'diff') return s.cmp ? 'above' : 'number';
  if (['any', 'all', 'none'].includes(s.combine)) return 'yesno';
  if (s.combine === 'count') return 'count';
  if (s.cmp) return 'above';
  return s.combine === 'value' ? 'value' : 'number';
}
