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
// tplCompile(spec) → { state, availability, type: 'number' | 'bool' | 'text', spec }
//
// Every template it makes renders in any home without an error or a warning, of its type (tests/tpl/test_blocks.py
// holds that to Home Assistant's core): a number that can't be told is none (the entity's unknown), never a made-up
// 0, unless the spec says 0; a list of names is cut to the 255 characters a state can hold.

const ID_RE = /^[a-z_]+\.[a-z0-9_]+$/;
const KEY_RE = /^[a-z0-9_]+$/i;
const DOMAIN_RE = /^[a-z_]+$/;
const BY = new Set(['entities', 'entity', 'area', 'floor', 'label', 'device', 'integration', 'domain', 'group']);
const COMBINE = new Set(['count', 'any', 'all', 'none', 'names', 'sum', 'average', 'median', 'min', 'max', 'value', 'words']);
const NUMBERS = new Set(['sum', 'average', 'median', 'min', 'max', 'value']);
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
  else if (by === 'entity' || by === 'group') src.id = ID_RE.test(String(src0.id || '')) ? String(src0.id) : '';
  else if (by === 'domain') src.domain = DOMAIN_RE.test(String(src0.domain || '')) ? String(src0.domain) : 'light';
  else src.id = String(src0.id == null ? '' : src0.id).slice(0, 120);
  let combine = COMBINE.has(s.combine) ? s.combine : 'count';
  if (by === 'entity') combine = combine === 'words' ? 'words' : 'value';
  else if (combine === 'value' || combine === 'words') combine = 'count';
  const out = { src, combine };
  if (by !== 'entity') {
    const only = s.only && typeof s.only === 'object' ? s.only : {};
    const o = {};
    if (by !== 'domain' && DOMAIN_RE.test(String(only.domain || ''))) o.domain = String(only.domain);
    if (KEY_RE.test(String(only.dc || ''))) o.dc = String(only.dc);
    if (Object.keys(o).length) out.only = o;
  }
  if (STATES.has(combine)) {
    const st = [...new Set((Array.isArray(s.state) ? s.state : [s.state]).map((x) => String(x == null ? '' : x).trim()).filter(Boolean))].slice(0, 10);
    out.state = st.length ? st : ['on'];
  }
  if (NUMBERS.has(combine) && s.round !== null && s.round !== '' && Number.isInteger(+s.round) && +s.round >= 0 && +s.round <= 6) out.round = +s.round;
  if ((NUMBERS.has(combine) || combine === 'count') && s.cmp && OPS[s.cmp.op] && s.cmp.value !== null && s.cmp.value !== '' && Number.isFinite(+s.cmp.value)) {
    out.cmp = { op: s.cmp.op, value: +s.cmp.value };
    // a count over 0 is "any", a count of 0 is "none": one spec for one template
    if (combine === 'count' && out.cmp.value === 0 && (out.cmp.op === 'gt' || out.cmp.op === 'eq')) {
      out.combine = out.cmp.op === 'gt' ? 'any' : 'none';
      delete out.cmp;
    }
  }
  let missing = MISSING.includes(s.missing) ? s.missing : (combine === 'value' ? 'unavailable' : 'skip');
  if (combine === 'value' && missing === 'skip') missing = 'unavailable';
  if (!NUMBERS.has(combine) && missing === 'zero') missing = 'skip';
  out.missing = missing;
  if (combine === 'names' && typeof s.empty === 'string' && s.empty.trim()) out.empty = s.empty.trim().slice(0, 120);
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
    case 'count': state = `${set} | ${stateTest(s.state, true)} | list | count`; type = 'number'; break;
    case 'any': state = `${set} | ${stateTest(s.state, true)} | list | count > 0`; type = 'bool'; break;
    case 'none': state = `${set} | ${stateTest(s.state, true)} | list | count == 0`; type = 'bool'; break;
    case 'all': {
      const skip = s.missing === 'skip' ? ` | rejectattr('state', 'in', ${qList(NO_VALUE)})` : '';
      state = `${set}${skip} | ${stateTest(s.state, false)} | list | count == 0`;
      type = 'bool';
      break;
    }
    case 'names': {
      const names = `${set} | ${stateTest(s.state, true)} | map(attribute='name') | sort | join(', ') | ${NAMES_CUT}`;
      state = s.empty ? `(${names}) or ${q(s.empty)}` : names;
      type = 'text';
      break;
    }
    case 'value': state = `states(${q(s.src.id)}) | float(${zero ? '0' : 'none'})`; type = 'number'; break;
    case 'words': {
      // a state: Home Assistant's dict lookup; a number: which band it falls in, said as text
      type = 'text';
      if (s.words) state = `{${s.words.map(([k, v]) => `${q(k)}: ${q(v)}`).join(', ')}}.get(states(${q(s.src.id)}), ${q(s.other)})`;
      else {
        const chain = s.bands.map(([lim, t]) => `${q(t)} if ${VAR} < ${num(lim)} else `).join('');
        const availability = s.missing === 'unavailable' ? `{{ has_value(${q(s.src.id)}) }}` : null;
        return { state: `{% set ${VAR} = states(${q(s.src.id)}) | float(none) %}{{ ${q(s.other)} if ${VAR} is none else ${chain}${q(s.top)} }}`, availability, type, spec: s };
      }
      break;
    }
    default: {
      // a number from every member; those that aren't one are left out (or count as 0)
      const vals = zero ? `${set} | map(attribute='state') | map('float', 0)` : `${set} | map(attribute='state') | map('float', none) | reject('none')`;
      state = `${vals} | list | ${AGG[s.combine]}`;
      type = 'number';
    }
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
      ? `{{ has_value(${q(s.src.id)}) }}`
      : `{{ ${set} | selectattr('state', 'in', ${qList(NO_VALUE)}) | list | count == 0 }}`;
  }
  return { state: text, availability, type, spec: s };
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
// the spec compiles to the same template, so editing it in the blocks changes only what the person changes
export function tplDecompile(stateParsed, availParsed) {
  const s = readState(stateParsed);
  if (!s) return null;
  // what can't be told: the availability the spec makes, or none at all
  const avail = availParsed ? tplCompile({ ...s, missing: 'unavailable' }).availability : null;
  if (availParsed) {
    if (!avail || !sameTree(availParsed, avail, s)) return null;
    if (s.missing === 'skip' && s.combine === 'all') return null;  // all, skipping, has no availability
    if (s.missing === 'zero') return null;
    s.missing = 'unavailable';
  } else if (s.missing === 'unavailable' && (s.combine === 'value' || s.combine === 'all')) return null;
  if (s.combine === 'words' && s.missing === 'unavailable' && !availParsed) return null;
  const clean = tplCleanSpec(s);
  return canon(clean) === canon(s) ? clean : null;
}
// an availability tree is the one the spec makes: has_value(id), or none of the set unavailable or unknown
function sameTree(parsed, _text, s) {
  const b = bodyOf(parsed);
  if (!b || b.set) return false;
  if (s.src.by === 'entity') {
    const c = globalCall(b.expr);
    return !!c && c.name === 'has_value' && same(c.args, [s.src.id]) && !Object.keys(c.kw).length;
  }
  const c = cmpOf(b.expr);
  if (!c || c.op !== 'eq' || c.value !== 0) return false;
  const ch = chainOf(c.expr);
  const set = ch && readSet(ch);
  if (!set || canon(set.src) !== canon(s.src) || canon(set.only) !== canon(s.only || null)) return false;
  const rest = ch.fs.slice(set.i);
  return rest.length === 3 && isF(rest[0], 'selectattr', ['state', 'in', NO_VALUE]) && isF(rest[1], 'list') && isF(rest[2], 'count');
}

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
  if (s.combine === 'words') return 'words';
  if (['any', 'all', 'none'].includes(s.combine)) return 'yesno';
  if (s.combine === 'count') return 'count';
  if (s.cmp) return 'above';
  return s.combine === 'value' ? 'value' : 'number';
}
