// Template Studio (0.17.0, phase 2): the blocks a template is built from, and the one Jinja each set of them makes.
// A spec says, in the person's terms, what the template is about; tplCompile writes it as Home Assistant's own idioms,
// always the same way, so tplDecompile can read it back from the tree Home Assistant's Jinja makes of it. Anything
// the blocks don't make is explained as Jinja (explain.js): the blocks needn't cover every template for the studio to.
//
// spec = {
//   src:     { by: 'entities', ids: [..] } | { by: 'entity', id } | { by: 'area'|'floor'|'label'|'device'|'integration', id }
//            | { by: 'domain', domain } | { by: 'group', id }
//   only:    { domain, dc }                       narrowing a set: one domain, one device class (either or both)
//   state:   ['on', …]                            which of them count (count, any, all, none, names)
//   combine: 'count' | 'any' | 'all' | 'none' | 'names' | 'sum' | 'average' | 'median' | 'min' | 'max' | 'value'
//   round:   n                                    decimals, for numbers
//   cmp:     { op: 'gt'|'ge'|'lt'|'le'|'eq'|'ne', value }   a number made yes or no
//   missing: 'skip' | 'unavailable' | 'zero'      what to do with what can't be told (unavailable, unknown)
//   empty:   text                                 names, when there are none
//   words:   [[state, text], …]                   words: one entity's state said in words
//   bands:   [[below, text], …]                   words: a number said in words, by where it falls (ascending)
//   top:     text                                 words: above the last band
//   other:   text                                 words: any other state, or a number that can't be told
// }
//   attr:    (src.attr) one entity's attribute instead of its state (value, above, words, text, until)
//   scale:   { mul, add }                         value: converted (°C to °F is ×1.8 +32)
//   num:     { op, value }                        count, names: those whose number is below (or above…) a line
//   unit:    'min' | 'h' | 'd'                    since, until
//   dir:     'until' | 'since'                    until: time to a date, or time since it
//   from, to, days                               window: between two times of day, on those weekdays (0 = Monday)
//   op:      'and' | 'or'                         logic: src { by: 'conds', conds: [[entity, state], …] }
//   (message: src { by: 'message', parts: [{ text } | { id, attr }] })
//   sun:     { event }                            the next sunrise, sunset…
//   offset:  seconds, + after, - before          sun, until, since (as a time), remember (the time): the time moved
//   out:     'time' | 'clock' | 'count'          sun, until, since: a time (ISO timestamp), a time of day (16:45),
//            or how long until (since) it, a number in unit (sun counts in minutes unless told)
//   remember: src entity, to (a state, or any change), keep 'time' | 'value' (of: another entity): a helper that
//            keeps what it saw when that happened. Home Assistant makes that only from YAML (a trigger-based
//            template): the compile gives the trigger too, and yaml: true.
// More goals: since (how long it's been in a state), until (a date's countdown), window (a time of day), text (a state
// or attribute as it is), diff (one sensor less another), logic (several states at once), message (a sentence).
// tplCompile(spec) → { state, availability, type: 'number' | 'bool' | 'text', spec }
//
// Every template it makes renders in any home without an error or a warning, of its type (tests/tpl/test_blocks.py
// holds that to Home Assistant's core): a number that can't be told is none (the entity's unknown), never a made-up
// 0, unless the spec says 0; a list of names is cut to the 255 characters a state can hold.

const ID_RE = /^[a-z_]+\.[a-z0-9_]+$/;
const KEY_RE = /^[a-z0-9_]+$/i;
const DOMAIN_RE = /^[a-z_]+$/;
const BY = new Set(['entities', 'entity', 'area', 'floor', 'label', 'device', 'integration', 'domain', 'group', 'clock', 'conds', 'message', 'sun']);
const COMBINE = new Set(['count', 'any', 'all', 'none', 'names', 'sum', 'average', 'median', 'min', 'max', 'value', 'words', 'since', 'until', 'window', 'text', 'diff', 'logic', 'message', 'sun', 'remember']);
// what each source can be made into, the first being what it starts as
const FOR_SRC = { entity: ['value', 'words', 'since', 'until', 'text', 'remember'], clock: ['window'], conds: ['logic'], message: ['message'], sun: ['sun'] };
const SUN_EVENTS = ['next_rising', 'next_setting', 'next_dawn', 'next_dusk', 'next_noon', 'next_midnight'];
const ATTR_RE = /^[A-Za-z0-9_]+$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const UNIT_S = { min: 60, h: 3600, d: 86400 };
// how far a time can be moved: a year, in seconds (sun events repeat daily, so sun offsets must stay under 24 hours)
export const OFFSET_MAX = 366 * 86400;
export const SUN_OFFSET_MAX = 86400 - 1;
const OUTS = ['time', 'clock', 'count'];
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

// what a spec may hold, cleaned: anything else is dropped, so a stored spec can't make a broken template
export function tplCleanSpec(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const src0 = s.src && typeof s.src === 'object' ? s.src : {};
  const by = BY.has(src0.by) ? src0.by : 'entities';
  const src = { by };
  if (by === 'entities') src.ids = [...new Set((Array.isArray(src0.ids) ? src0.ids : []).map(String).filter((x) => ID_RE.test(x)))].slice(0, 100);
  else if (by === 'entity' || by === 'group') {
    src.id = ID_RE.test(String(src0.id || '')) ? String(src0.id) : '';
    if (by === 'entity' && ATTR_RE.test(String(src0.attr || ''))) src.attr = String(src0.attr);
  } else if (by === 'clock') { /* the time of day */ }
  else if (by === 'conds') {
    const seen = new Set();
    src.conds = (Array.isArray(src0.conds) ? src0.conds : []).filter((c) => Array.isArray(c) && ID_RE.test(String(c[0])) && String(c[1] == null ? '' : c[1]).trim())
      .map((c) => [String(c[0]), String(c[1]).trim().slice(0, 60)]).filter((c) => !seen.has(c.join('=')) && seen.add(c.join('='))).slice(0, 10);
  } else if (by === 'message') {
    src.parts = (Array.isArray(src0.parts) ? src0.parts : []).map((p) => {
      if (p && typeof p.text === 'string' && p.text) return { text: p.text.slice(0, 200) };
      if (p && ID_RE.test(String(p.id || ''))) return ATTR_RE.test(String(p.attr || '')) ? { id: String(p.id), attr: String(p.attr) } : { id: String(p.id) };
      return null;
    }).filter(Boolean).slice(0, 20);
  }
  else if (by === 'domain') src.domain = DOMAIN_RE.test(String(src0.domain || '')) ? String(src0.domain) : 'light';
  else src.id = String(src0.id == null ? '' : src0.id).slice(0, 120);
  let combine = COMBINE.has(s.combine) ? s.combine : 'count';
  if (FOR_SRC[by]) { if (!FOR_SRC[by].includes(combine)) combine = FOR_SRC[by][0]; }
  else if (combine === 'diff') { if (by !== 'entities' || src.ids.length !== 2) combine = 'average'; }
  else if (!['count', 'any', 'all', 'none', 'names', 'sum', 'average', 'median', 'min', 'max'].includes(combine)) combine = 'count';
  const out = { src, combine };
  if (!FOR_SRC[by]) {
    const only = s.only && typeof s.only === 'object' ? s.only : {};
    const o = {};
    if (by !== 'domain' && DOMAIN_RE.test(String(only.domain || ''))) o.domain = String(only.domain);
    if (KEY_RE.test(String(only.dc || ''))) o.dc = String(only.dc);
    if (Object.keys(o).length) out.only = o;
  }
  const okNum = (c) => c && OPS[c.op] && c.value !== null && c.value !== '' && Number.isFinite(+c.value);
  if ((combine === 'count' || combine === 'names') && okNum(s.num)) out.num = { op: s.num.op, value: +s.num.value };
  if (STATES.has(combine) && !out.num) {
    const st = [...new Set((Array.isArray(s.state) ? s.state : [s.state]).map((x) => String(x == null ? '' : x).trim()).filter(Boolean))].slice(0, 10);
    out.state = st.length ? st : ['on'];
  }
  if (combine === 'since') {
    const st = [...new Set((Array.isArray(s.state) ? s.state : s.state ? [s.state] : []).map((x) => String(x == null ? '' : x).trim()).filter(Boolean))].slice(0, 10);
    if (st.length) out.state = st;
  }
  if (combine === 'value' && s.scale && (Number.isFinite(+s.scale.mul) || Number.isFinite(+s.scale.add))) {
    const mul = Number.isFinite(+s.scale.mul) && s.scale.mul !== '' && s.scale.mul !== null ? +s.scale.mul : 1;
    const add = Number.isFinite(+s.scale.add) && s.scale.add !== '' && s.scale.add !== null ? +s.scale.add : 0;
    if (mul !== 1 || add !== 0) out.scale = { mul, add };
  }
  if (['sun', 'until', 'since'].includes(combine)) out.out = OUTS.includes(s.out) ? s.out : (combine === 'sun' ? 'time' : 'count');
  const counts = out.out === undefined || out.out === 'count';
  if ((NUMBERS.has(combine) || ['since', 'until', 'diff', 'sun'].includes(combine)) && counts && s.round !== null && s.round !== '' && Number.isInteger(+s.round) && +s.round >= 0 && +s.round <= 6) out.round = +s.round;
  if (counts && (combine === 'since' || combine === 'sun') && out.round === undefined) out.round = 0;
  if (counts && combine === 'until' && out.round === undefined) out.round = 1;
  if (counts && ['since', 'until', 'sun'].includes(combine)) out.unit = UNIT_S[s.unit] ? s.unit : (combine === 'until' ? 'd' : 'min');
  if (counts && combine === 'until') out.dir = s.dir === 'since' ? 'since' : 'until';
  if (combine === 'window') {
    out.from = HHMM.test(String(s.from)) ? String(s.from) : '22:00';
    out.to = HHMM.test(String(s.to)) ? String(s.to) : '06:00';
    const days = [...new Set((Array.isArray(s.days) ? s.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (days.length && days.length < 7) out.days = days;
  }
  if (combine === 'logic') out.op = s.op === 'or' ? 'or' : 'and';
  if (combine === 'sun') {
    out.event = SUN_EVENTS.includes(s.event) ? s.event : 'next_setting';
  }
  if (combine === 'remember') {
    const to = String(s.to == null ? '' : s.to).trim().slice(0, 60);
    if (to) out.to = to;
    out.keep = s.keep === 'value' && ID_RE.test(String(s.of || '')) ? 'value' : 'time';
    if (out.keep === 'value') out.of = String(s.of);
  }
  // a time moved: the sun's, a date's, when it changed (given as a time), when it happened
  if (['sun', 'until'].includes(combine) || (combine === 'since' && !counts) || (combine === 'remember' && out.keep === 'time')) {
    const off = Math.round(+s.offset), max = combine === 'sun' ? SUN_OFFSET_MAX : OFFSET_MAX;
    if (Number.isFinite(off) && off && Math.abs(off) <= max) out.offset = off;
  }
  if ((NUMBERS.has(combine) || combine === 'count') && !out.scale && s.cmp && OPS[s.cmp.op] && s.cmp.value !== null && s.cmp.value !== '' && Number.isFinite(+s.cmp.value)) {
    out.cmp = { op: s.cmp.op, value: +s.cmp.value };
    // a count over 0 is "any", a count of 0 is "none": one spec for one template (state counts only, not numeric thresholds)
    if (combine === 'count' && !out.num && out.cmp.value === 0 && (out.cmp.op === 'gt' || out.cmp.op === 'eq')) {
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
  else if (src.by === 'group') e = `expand(${q(src.id)})`;
  else if (src.by === 'domain') e = `states.${src.domain}`;
  else e = `expand(${BY_FN[src.by]}(${q(src.id)}))`;
  if (s.only && s.only.domain) e += ` | selectattr('domain', 'eq', ${q(s.only.domain)})`;
  if (s.only && s.only.dc) e += ` | selectattr('attributes.device_class', 'eq', ${q(s.only.dc)})`;
  return e;
}
const stateTest = (st, keep) => (st.length === 1
  ? `${keep ? 'selectattr' : 'rejectattr'}('state', 'eq', ${q(st[0])})`
  : `${keep ? 'selectattr' : 'rejectattr'}('state', 'in', ${qList(st)})`);
// whether the number can be none: a value that can't be told, or an average, median, lowest or highest of nothing
const maybeNone = (s) => (s.combine === 'value' ? s.missing !== 'zero' : s.combine !== 'sum');

export function tplCompile(raw) {
  const s = tplCleanSpec(raw);
  const set = s.src.by === 'entity' ? null : setExpr(s);
  const zero = s.missing === 'zero';
  let state, type;
  switch (s.combine) {
    case 'count':
      state = s.num ? `${set} | map(attribute='state') | map('float', none) | reject('none') | select(${q(NUM_TEST[s.num.op])}, ${num(s.num.value)}) | list | count` : `${set} | ${stateTest(s.state, true)} | list | count`;
      type = 'number';
      break;
    case 'any': state = `${set} | ${stateTest(s.state, true)} | list | count > 0`; type = 'bool'; break;
    case 'none': state = `${set} | ${stateTest(s.state, true)} | list | count == 0`; type = 'bool'; break;
    case 'all': {
      const skip = s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
      state = `${set}${skip} | ${stateTest(s.state, false)} | list | count == 0`;
      type = 'bool';
      break;
    }
    case 'names': {
      if (s.num) return compileNamesNum(s, set);
      const names = `${set} | ${stateTest(s.state, true)} | map(attribute='name') | sort | join(', ') | ${NAMES_CUT}`;
      state = s.empty ? `(${names}) or ${q(s.empty)}` : names;
      type = 'text';
      break;
    }
    case 'value': state = `${entBase(s.src)} | float(${zero ? '0' : 'none'})`; type = 'number'; break;
    case 'words': {
      // a state: Home Assistant's dict lookup; a number: which band it falls in, said as text
      type = 'text';
      if (s.words) state = `{${s.words.map(([k, v]) => `${q(k)}: ${q(v)}`).join(', ')}}.get(${entBase(s.src)}, ${q(s.other)})`;
      else {
        const chain = s.bands.map(([lim, t]) => `${q(t)} if ${VAR} < ${num(lim)} else `).join('');
        return { state: `{% set ${VAR} = ${entBase(s.src)} | float(none) %}{{ ${q(s.other)} if ${VAR} is none else ${chain}${q(s.top)} }}`, availability: entAvail(s), type, spec: s };
      }
      break;
    }
    case 'since': case 'until': case 'window': case 'text': case 'diff': case 'logic': case 'message': case 'sun': case 'remember': return compileMore(s);
    default: {
      // a number from every member; those that aren't one are left out (or count as 0)
      const vals = zero ? `${set} | map(attribute='state') | map('float', 0)` : `${set} | map(attribute='state') | map('float', none) | reject('none')`;
      state = `${vals} | list | ${AGG[s.combine]}`;
      type = 'number';
    }
  }
  if (s.scale) {
    // converted: done to the number when there is one
    const r = s.round !== undefined ? ` | round(${s.round})` : '';
    const ex = `${VAR}${s.scale.mul !== 1 ? ` * ${num(s.scale.mul)}` : ''}${s.scale.add ? ` ${s.scale.add < 0 ? '-' : '+'} ${num(Math.abs(s.scale.add))}` : ''}`;
    const st2 = zero ? `{% set ${VAR} = ${state} %}{{ (${ex})${r} }}` : `{% set ${VAR} = ${state} %}{{ (${ex})${r} if ${VAR} is not none else none }}`;
    return { state: st2, availability: s.missing === 'unavailable' ? entAvail(s) : null, type, spec: s };
  }
  const none = type === 'number' && s.combine !== 'count' && maybeNone(s);
  if (type === 'number' && s.round !== undefined) state += none ? ` | round(${s.round}, default=none)` : ` | round(${s.round})`;
  let text = `{{ ${state} }}`;
  if (s.cmp) {
    const c = `${OPS[s.cmp.op]} ${num(s.cmp.value)}`;
    // a number that can be none is compared only when it's there (none > 1 is an error)
    text = none ? `{% set ${VAR} = ${state} %}{{ ${VAR} is not none and ${VAR} ${c} }}` : `{{ ${state} ${c} }}`;
    type = 'bool';
  }
  let availability = null;
  if (s.missing === 'unavailable') {
    availability = s.src.by === 'entity'
      ? entAvail(s)
      : `{{ ${set} | selectattr('state', 'in', ${qList(NO_VALUE)}) | list | count == 0 }}`;
  }
  return { state: text, availability, type, spec: s };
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
  const names = `${NAMES_VAR}.names | sort | join(', ') | ${NAMES_CUT}`;
  const out = s.empty ? `(${names}) or ${q(s.empty)}` : names;
  return {
    state: `{% set ${NAMES_VAR} = namespace(names=[]) %}{% for e in ${set} if e.state | float(none) is not none and e.state | float(none) ${c} %}{% set ${NAMES_VAR}.names = ${NAMES_VAR}.names + [e.name] %}{% endfor %}{{ ${out} }}`,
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
// a time (in value) given out as a timestamp (ISO, in Home Assistant's own zone) or a time of day
function timeOut(s, at, set, availability) {
  const shown = s.out === 'clock' ? `${at}.strftime('%H:%M')` : `${at}.isoformat()`;
  return { state: `${set}{{ ${shown} if ${VAR} is not none else none }}`, availability, type: s.out === 'clock' ? 'text' : 'timestamp', spec: s };
}
function compileMore(s) {
  const r = (n) => (n !== undefined ? ` | round(${n})` : '');
  switch (s.combine) {
    case 'since': {
      // the time it changed to what it is now (when it's in one of those states), until now
      const st = s.state ? ` | ${stateTest(s.state, true)}` : '';
      const set = `{% set ${VAR} = expand(${q(s.src.id)})${st} | map(attribute='last_changed') | first | default(none) %}`;
      if (s.out !== 'count') return timeOut(s, shift(`(${VAR} | as_local)`, s.offset), set, entAvail(s));
      const state = `${set}{{ ((now() - ${VAR}).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)} if ${VAR} is not none else 0 }}`;
      return { state, availability: entAvail(s), type: 'number', spec: s };
    }
    case 'until': {
      // as_local reads a time with no zone in Home Assistant's own (a calendar's start_time has none)
      const at = shift(`(${VAR} | as_local)`, s.offset), set = `{% set ${VAR} = as_datetime(${entBase(s.src)}, none) %}`;
      if (s.out !== 'count') return timeOut(s, at, set, entAvail(s));
      const diff = s.dir === 'since' ? `now() - ${at}` : `${at} - now()`;
      const state = `${set}{{ ((${diff}).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)} if ${VAR} is not none else none }}`;
      return { state, availability: entAvail(s), type: 'number', spec: s };
    }
    case 'window': {
      if (s.from === s.to) return { state: '{{ false }}', availability: null, type: 'bool', spec: s };
      const a = `today_at(${q(s.from)})`, b = `today_at(${q(s.to)})`;
      const ds = s.days ? `[${s.days.join(', ')}]` : null;
      let state;
      if (s.from < s.to) {
        const time = `${a} <= now() < ${b}`;
        state = ds ? `{{ ${time} and now().weekday() in ${ds} }}` : `{{ ${time} }}`;
      } else {
        // overnight with weekdays: after start on a picked day, or before end the morning after a picked day
        state = ds
          ? `{{ (now() >= ${a} and now().weekday() in ${ds}) or (now() < ${b} and (now().weekday() - 1) % 7 in ${ds}) }}`
          : `{{ (now() >= ${a} or now() < ${b}) }}`;
      }
      return { state, availability: null, type: 'bool', spec: s };
    }
    case 'text': {
      const told = s.src.attr ? `${entBase(s.src)} is not none` : `has_value(${q(s.src.id)})`;
      return { state: `{{ ${entBase(s.src)} if ${told} else ${q(s.other)} }}`, availability: entAvail(s), type: 'text', spec: s };
    }
    case 'diff': {
      const [a, b] = s.src.ids;
      const avail = s.missing === 'unavailable' ? `{{ has_value(${q(a)}) and has_value(${q(b)}) }}` : null;
      if (s.cmp) {
        const state = `{% set a = states(${q(a)}) | float(none) %}{% set b = states(${q(b)}) | float(none) %}{{ a is not none and b is not none and (a - b) ${OPS[s.cmp.op]} ${num(s.cmp.value)} }}`;
        return { state, availability: avail, type: 'bool', spec: s };
      }
      const state = `{% set a = states(${q(a)}) | float(none) %}{% set b = states(${q(b)}) | float(none) %}{{ (a - b)${r(s.round)} if a is not none and b is not none else none }}`;
      return { state, availability: avail, type: 'number', spec: s };
    }
    case 'logic': {
      const parts = s.src.conds.map(([id, st]) => `is_state(${q(id)}, ${q(st)})`);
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
        if (s.out !== 'count') return timeOut(s, at, set2, null);
        return { state: `${set2}{{ ((${at} - now()).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)} if ${VAR} is not none else none }}`, availability: null, type: 'number', spec: s };
      }
      const at = shift(`(${VAR} | as_local)`, s.offset);
      if (s.out !== 'count') return timeOut(s, at, set, null);
      return { state: `${set}{{ ((${at} - now()).total_seconds() / ${UNIT_S[s.unit]})${r(s.round)} if ${VAR} is not none else none }}`, availability: null, type: 'number', spec: s };
    }
    case 'remember': {
      // a trigger-based template: the state is worked out only when the trigger fires (to: null watches state changes only)
      const trigger = { trigger: 'state', entity_id: s.src.id, to: s.to || null };
      const state = s.keep === 'value' ? `{{ states(${q(s.of)}) }}` : `{{ ${shift('now()', s.offset)}.isoformat() }}`;
      return { state, availability: null, type: s.keep === 'value' ? 'text' : 'timestamp', trigger, yaml: true, spec: s };
    }
    case 'message': {
      const parts = s.src.parts.map((p) => (p.text !== undefined ? q(p.text) : entBase(p)));
      return { state: `{{ ${parts.length ? parts.join(' ~ ') : "''"} }}`, availability: null, type: 'text', spec: s };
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
// selectattr('state', 'eq', x) or selectattr('state', 'in', [..]) (or rejectattr): the states it names
function readStates(f, name) {
  if (!f || f.name !== name || Object.keys(f.kw).length || f.args.length !== 3 || f.args[0] !== 'state') return null;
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
  const rest = fs.slice(set.i);
  const base = { src: set.src };
  if (set.only) base.only = set.only;
  // a count
  const sel = readStates(rest[0], 'selectattr');
  if (sel && rest.length === 3 && isF(rest[1], 'list') && isF(rest[2], 'count')) {
    return round ? null : { ...base, state: sel, combine: 'count', missing: 'skip' };
  }
  // a number from every member
  if (!isF(rest[0], 'map', [], { attribute: 'state' })) return null;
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
      const rest = nc.fs.slice(set.i);
      const sel = readStates(rest[0], 'selectattr');
      if (sel && rest.length === 5 && isF(rest[1], 'map', [], { attribute: 'name' }) && isF(rest[2], 'sort') && isF(rest[3], 'join', [', '])
        && isF(rest[4], 'truncate', [255, true, '…', 0])) {
        const s = { src: set.src };
        if (set.only) s.only = set.only;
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
      const rest = ch.fs.slice(set.i);
      const s = { src: set.src };
      if (set.only) s.only = set.only;
      const tail = rest.length >= 3 && isF(rest[rest.length - 2], 'list') && isF(rest[rest.length - 1], 'count');
      const sel = tail && rest.length === 3 && readStates(rest[0], 'selectattr');
      if (sel && c.value === 0 && c.op === 'gt') return { ...s, state: sel, combine: 'any', missing: 'skip' };
      if (sel && c.value === 0 && c.op === 'eq') return { ...s, state: sel, combine: 'none', missing: 'skip' };
      if (tail && c.value === 0 && c.op === 'eq') {
        if (rest.length === 3 && readStates(rest[0], 'rejectattr')) return { ...s, state: readStates(rest[0], 'rejectattr'), combine: 'all', missing: 'unavailable' };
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
  const want = norm(stateParsed.source), wantA = availParsed ? norm(availParsed.source) : null;
  for (const c of found) {
    const clean = tplCleanSpec(c);
    const made = tplCompile(clean);
    if (norm(made.state) === want && (made.availability ? norm(made.availability) : null) === wantA) return clean;
  }
  return null;
}
// a template's text with its spaces made one (outside quotes), for comparing what the blocks write with what's there
export function norm(t) {
  let out = '', quote = null, sp = false;
  for (let i = 0; i < String(t).length; i++) {
    const ch = t[i];
    if (quote) { out += ch; if (ch === '\\') { out += t[++i] || ''; } else if (ch === quote) quote = null; continue; }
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
