// Template Studio (0.17.0): any template explained, step by step, from the tree Home Assistant's own Jinja makes of it
// (functions_board/template_parse). Nothing here parses Jinja: every step is a part of that tree, with the place of
// its text, so its value can be rendered by Home Assistant on its own (probe.js) and a fix can change only its text.
//
// tplExplain(parsed, { nameOf }) → { ok, error, summary, steps }. A step: { id, kind, text, code, span, anchor,
// probe, run, children }. text is plain words (the view escapes it); code is the step's own text in the template;
// probe says its value can be shown (it's not inside a loop or macro, and needs nothing known only when it runs);
// run says it needs what's known only when it runs (trigger, this, value …); anchor is where, in the template, the
// statements before it end, so its value is taken after them.

import { P, T } from '../i18n.js';
import { TPL_CATALOG } from './catalog.js';
import { tplWord } from './words.js';

const ENTITY_RE = /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/;
const SHORT = 115;
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EXPAND_BY = {
  area_entities: (name) => T('tpl_expand_area', { name }),
  floor_entities: (name) => T('tpl_expand_floor', { name }),
  label_entities: (name) => T('tpl_expand_label', { name }),
  device_entities: (name) => T('tpl_expand_device', { name }),
  integration_entities: (name) => T('tpl_expand_integration', { name }),
};
function fmtDays(xs) {
  const s = [...new Set(xs)].sort((a, b) => a - b);
  if (s.join(',') === '0,1,2,3,4') return T('tpl_days_weekdays');
  if (s.join(',') === '5,6') return T('tpl_days_weekend');
  return s.map((d) => DAY_SHORT[d] || String(d)).join(', ');
}
function fmtMonths(xs) {
  return [...new Set(xs)].sort((a, b) => a - b).map((m) => MONTH_SHORT[m - 1] || String(m)).join(', ');
}
function fmtTimedelta(n) {
  const parts = [];
  const units = [['days', 'day', 'days'], ['hours', 'hour', 'hours'], ['minutes', 'minute', 'minutes'], ['seconds', 'second', 'seconds']];
  const kw = Object.fromEntries((n.kwargs || []).map((k) => [k.key, k.value]));
  for (const [k, s1, s2] of units) {
    const v = kw[k];
    if (v && v.t === 'Const' && typeof v.value === 'number' && v.value) parts.push(`${v.value} ${Math.abs(v.value) === 1 ? s1 : s2}`);
  }
  return parts.length ? parts.join(', ') : null;
}
// what's known only when the template runs, by where it's used
const RUN_VAR = {
  trigger: () => T('tpl_v_trigger'),
  this: () => T('tpl_v_this'),
  value: () => T('tpl_v_value'),
  value_json: () => T('tpl_v_value_json'),
  wait: () => T('tpl_v_wait'),
  repeat: () => T('tpl_v_repeat'),
  context: () => T('tpl_v_context'),
};
const STATE_ATTR = {
  state: (w) => T('tpl_a_state', { what: w }),
  attributes: (w) => T('tpl_a_attributes', { what: w }),
  last_changed: (w) => T('tpl_a_last_changed', { what: w }),
  last_updated: (w) => T('tpl_a_last_updated', { what: w }),
  last_reported: (w) => T('tpl_a_last_reported', { what: w }),
  name: (w) => T('tpl_a_name', { what: w }),
  entity_id: (w) => T('tpl_a_entity_id', { what: w }),
  domain: (w) => T('tpl_a_domain', { what: w }),
  object_id: (w) => T('tpl_a_object_id', { what: w }),
};
const TRIGGER_ATTR = {
  to_state: () => T('tpl_t_to_state'),
  from_state: () => T('tpl_t_from_state'),
  entity_id: () => T('tpl_t_entity_id'),
  id: () => T('tpl_t_id'),
  platform: () => T('tpl_t_platform'),
  for: () => T('tpl_t_for'),
  event: () => T('tpl_t_event'),
  payload: () => T('tpl_t_payload'),
  payload_json: () => T('tpl_t_payload_json'),
  topic: () => T('tpl_t_topic'),
  now: () => T('tpl_t_now'),
};
const LOOP_ATTR = {
  index: () => T('tpl_l_index'),
  index0: () => T('tpl_l_index0'),
  first: () => T('tpl_l_first'),
  last: () => T('tpl_l_last'),
  length: () => T('tpl_l_length'),
  revindex: () => T('tpl_l_revindex'),
  previtem: () => T('tpl_l_previtem'),
  nextitem: () => T('tpl_l_nextitem'),
};
// "x is not none" and the like, in their own words
const NOT_TEST = {
  none: () => T('tpl_nt_none'), defined: () => T('tpl_nt_defined'), undefined: () => T('tpl_nt_undefined'), number: () => T('tpl_nt_number'),
  string: () => T('tpl_nt_string'), true: () => T('tpl_nt_true'), false: () => T('tpl_nt_false'), in: () => T('tpl_nt_in'),
  has_value: () => T('tpl_nt_has_value'), is_state: () => T('tpl_nt_is_state'), is_number: () => T('tpl_nt_number'), eq: () => T('tpl_c_ne'), '==': () => T('tpl_c_ne'),
};
const CMP = {
  eq: () => T('tpl_c_eq'), ne: () => T('tpl_c_ne'), gt: () => T('tpl_c_gt'), gteq: () => T('tpl_c_gteq'),
  lt: () => T('tpl_c_lt'), lteq: () => T('tpl_c_lteq'), in: () => T('tpl_c_in'), notin: () => T('tpl_c_notin'),
};
const BIN = {
  Add: (a, b) => T('tpl_add', { a, b }), Sub: (a, b) => T('tpl_sub', { a, b }), Mul: (a, b) => T('tpl_mul', { a, b }),
  Div: (a, b) => T('tpl_div', { a, b }), FloorDiv: (a, b) => T('tpl_floordiv', { a, b }), Mod: (a, b) => T('tpl_mod', { a, b }),
  Pow: (a, b) => T('tpl_pow', { a, b }),
};
// what a statement or a part that holds others makes of its insides: a new scope, whose names the values can't see
const SCOPES = new Set(['For', 'Macro', 'CallBlock', 'FilterBlock', 'With', 'Scope', 'AssignBlock', 'OverlayScope']);

const kids = (n) => {
  const out = [];
  for (const [k, v] of Object.entries(n)) {
    if (k === 't' || k === 'l' || k === 's') continue;
    if (Array.isArray(v)) v.forEach((x) => { if (x && typeof x === 'object' && x.t) out.push(x); });
    else if (v && typeof v === 'object' && v.t) out.push(v);
  }
  return out;
};
const quote = (s) => '“' + (s.length > 60 ? s.slice(0, 57) + '…' : s) + '”';

export function tplExplain(parsed, opts) {
  const o = opts || {};
  if (!parsed || !parsed.ok) return { ok: false, error: parsed && parsed.error, steps: [], summary: '' };
  const src = parsed.source || '';
  const tags = parsed.tags || [];
  const nameOf = typeof o.nameOf === 'function' ? o.nameOf : () => null;
  // (0.37.0) names given a value for this look (a run's trigger, values typed in): a step that reads only those has a value
  const have = new Set(o.have || []);
  let count = 0;
  const known = new Map(); // a top-level name set so far → whether its value is known before the template runs
  const ent = (id) => { const n = nameOf(id); return n && n !== id ? `${n} (${id})` : id; };
  const text = (n) => (n && n.s ? src.slice(n.s[0], n.s[1]) : '');
  const tagAt = (pos) => { for (const t of tags) if (t[0] <= pos && pos < t[1]) return t[0]; return pos; };
  const isConst = (n, type) => n && n.t === 'Const' && (!type || typeof n.value === type);
  const strArg = (n) => (isConst(n, 'string') ? n.value : null);

  // the names a part reads that the statements before it haven't set: what's known only when it runs, or unknown
  function free(n, bound) {
    const out = new Set();
    (function walk(x) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (x.t === 'Name' && x.ctx === 'load' && !(bound && bound.has(x.name))) out.add(x.name);
      kids(x).forEach(walk);
    })(n);
    return out;
  }
  const isGlobal = (name) => !!(TPL_CATALOG.globals[name]);

  // ---- short phrases for parts, used inside the text of the step that holds them. A part that says whether something
  // is so reads as a clause after "if", "when" and "and" ("the door is on"), and as "whether …" where a value is meant
  const CLAUSE_FN = new Set(['is_state', 'has_value', 'is_state_attr']);
  function isClause(n) {
    if (!n) return false;
    if (n.t === 'Test' || n.t === 'Compare') return true;
    if (n.t === 'Getattr' && (n.attr === 'first' || n.attr === 'last') && n.node && n.node.t === 'Name' && n.node.name === 'loop') return true;
    if (n.t === 'Not') return isClause(n.node) || n.node.t === 'Test';
    if (n.t === 'And' || n.t === 'Or') return isClause(n.left) && isClause(n.right);
    if (n.t === 'Call' && n.node && n.node.t === 'Name' && CLAUSE_FN.has(n.node.name) && strArg((n.args || [])[0]) && (n.node.name !== 'is_state_attr' || strArg((n.args || [])[1]) !== null)) return true;
    if (n.t === 'Call' && n.node && n.node.t === 'Getattr' && (n.node.attr === 'startswith' || n.node.attr === 'endswith') && strArg((n.args || [])[0]) !== null) return true;
    return false;
  }
  function phrase(n, cx, asClause) {
    if (!n) return '';
    if (isClause(n)) {
      const c = clausePhrase(n, cx);
      return asClause ? c : T('tpl_whether', { what: c });
    }
    switch (n.t) {
      case 'Const':
        if (typeof n.value === 'string') return quote(n.value);
        if (n.value === true) return T('tpl_true');
        if (n.value === false) return T('tpl_false');
        if (n.value === null) return T('tpl_none');
        return String(typeof n.value === 'object' ? (n.value.big || n.value.float || n.value.repr) : n.value);
      case 'Name': {
        if (cx.locals.has(n.name)) return T('tpl_var_local', { name: n.name });
        if (known.has(n.name)) return T('tpl_var_set', { name: n.name });
        if (n.name === 'loop') return T('tpl_v_loop');
        if (RUN_VAR[n.name]) return RUN_VAR[n.name]();
        if (isGlobal(n.name)) return T('tpl_global', { name: n.name, words: tplWord('globals', n.name) });
        return T('tpl_var', { name: n.name });
      }
      case 'Getattr': return attrPhrase(n, cx);
      case 'Getitem': return itemPhrase(n, cx);
      case 'Call': return callPhrase(n, cx);
      // in brackets, so what a filter applies to shows ("divided by (2, then rounded)")
      case 'Filter': return T('tpl_paren', { what: filterChain(n, cx).map((x) => x.text).join(T('tpl_then_sep')) });
      case 'Not': return T('tpl_not', { a: inline(n.node, cx) });
      case 'And': return T('tpl_and', { a: inline(n.left, cx), b: inline(n.right, cx) });
      case 'Or': return T('tpl_or', { a: inline(n.left, cx), b: inline(n.right, cx) });
      case 'CondExpr': {
        // the test gets a step of its own (when it's more than a name), so its value shows
        const test = cx.sub && n.test && n.test.t !== 'Const' && n.test.t !== 'Name' ? T('tpl_ref_test', { i: ownStep(n.test, cx).mark }) : cond(n.test, cx);
        // a branch's steps are reached only when the test says so: their values are rendered only then
        const t = text(n.test), and = (g) => (cx.guard ? `(${cx.guard}) and (${g})` : g);
        const yes = t ? Object.assign({}, cx, { guard: and(`(${t})`) }) : cx, no = t ? Object.assign({}, cx, { guard: and(`not (${t})`) }) : cx;
        return n.expr2
          ? T('tpl_cond', { a: inline(n.expr1, yes), test, b: inline(n.expr2, no) })
          : T('tpl_cond_none', { a: inline(n.expr1, yes), test });
      }
      case 'Neg': return T('tpl_neg', { a: inline(n.node, cx) });
      case 'Pos': return inline(n.node, cx);
      case 'Concat': return T('tpl_concat', { items: (n.nodes || []).map((x) => inline(x, cx)).join(', ') });
      case 'List': case 'Tuple':
        return (n.items || []).length ? T('tpl_list', { items: n.items.map((x) => inline(x, cx)).join(', ') }) : T('tpl_list_empty');
      case 'Dict':
        return (n.items || []).length ? T('tpl_dict', { items: n.items.map((p) => `${inline(p.key, cx)} → ${inline(p.value, cx)}`).join(', ') }) : T('tpl_dict_empty');
      default:
        if (BIN[n.t]) return BIN[n.t](inline(n.left, cx), inline(n.right, cx));
        return T('tpl_part', { kind: n.t });
    }
  }

  // what a part says, as a clause: the test of an if, a for or a choice
  const cond = (n, cx) => (isClause(n) ? inline(n, cx, true) : inline(n, cx));
  function clausePhrase(n, cx) {
    switch (n.t) {
      case 'Test': return testPhrase(n, cx);
      case 'Getattr': return n.attr === 'first' ? T('tpl_lc_first') : T('tpl_lc_last');
      case 'Not':
        if (n.node && n.node.t === 'Getattr' && isClause(n.node)) return n.node.attr === 'first' ? T('tpl_lc_not_first') : T('tpl_lc_not_last');
        if (n.node && n.node.t === 'Call' && n.node.node && n.node.node.t === 'Name' && isClause(n.node)) {
          const a = n.node.args || [], s0 = strArg(a[0]);
          if (n.node.node.name === 'is_state' && a[1] && (a[1].t === 'List' || a[1].t === 'Tuple') && (a[1].items || []).length) return T('tpl_is_state_none_of', { name: ent(s0), states: a[1].items.map((x) => inline(x, cx)).join(', ') });
          if (n.node.node.name === 'is_state') return T('tpl_is_not_state', { name: ent(s0), state: a[1] ? inline(a[1], cx) : '' });
          if (n.node.node.name === 'has_value') return T('tpl_has_no_value', { name: ent(s0) });
        }
        if (n.node && n.node.t === 'Test' && NOT_TEST[n.node.name]) {
          const args = (n.node.args || []).map((x) => inline(x, cx)).join(', ');
          const w = NOT_TEST[n.node.name]();
          return T('tpl_test', { what: inline(n.node.node, cx), test: args ? `${w} ${args}` : w });
        }
        if (n.node && n.node.t === 'Test') return T('tpl_test_not', { what: inline(n.node.node, cx), test: testWords(n.node, cx) });
        return T('tpl_not_so', { a: inline(n.node, cx, true) });
      case 'Compare': {
        // idiomatic weekday / yesterday / month list checks
        if ((n.ops || []).length === 1 && n.ops[0].op === 'in' && n.ops[0].expr && n.ops[0].expr.t === 'List') {
          const vals = (n.ops[0].expr.items || []).map((x) => (x.t === 'Const' && typeof x.value === 'number' ? x.value : null));
          if (vals.length && vals.every((v) => v !== null)) {
            const le = n.expr;
            const isNowCall = (x) => x && x.t === 'Call' && x.node && x.node.t === 'Name' && x.node.name === 'now' && !(x.args || []).length;
            const isWeekdayCall = (x) => x && x.t === 'Call' && x.node && x.node.t === 'Getattr' && x.node.attr === 'weekday' && isNowCall(x.node.node);
            if (isWeekdayCall(le) && vals.every((v) => v >= 0 && v <= 6)) return T('tpl_weekday_in', { days: fmtDays(vals) });
            if (le && le.t === 'Mod' && le.right && le.right.t === 'Const' && le.right.value === 7 && le.left && le.left.t === 'Sub' && isWeekdayCall(le.left.left) && le.left.right && le.left.right.t === 'Const' && le.left.right.value === 1 && vals.every((v) => v >= 0 && v <= 6)) {
              return T('tpl_yday_in', { days: fmtDays(vals) });
            }
            if (le && le.t === 'Getattr' && le.attr === 'month' && isNowCall(le.node) && vals.every((v) => v >= 1 && v <= 12)) {
              return T('tpl_month_in', { months: fmtMonths(vals) });
            }
          }
        }
        let left = inline(n.expr, cx);
        const parts = [];
        for (const op of n.ops || []) {
          const right = inline(op.expr, cx);
          parts.push(T('tpl_compare', { a: left, op: (CMP[op.op] || (() => op.op))(), b: right }));
          left = right;
        }
        return parts.join(T('tpl_and_sep'));
      }
      case 'And': return T('tpl_and', { a: inline(n.left, cx, true), b: inline(n.right, cx, true) });
      case 'Or': return T('tpl_or', { a: inline(n.left, cx, true), b: inline(n.right, cx, true) });
      default: return callPhrase(n, cx);
    }
  }

  // a step of its own for a part, under the step being made
  function ownStep(n, cx) {
    const st = makeStep(n, cx, cx.depth + 1);
    cx.sub.push(st);
    return st;
  }

  // a part's phrase in its holder's text, or a mark pointing to a step of its own under it when it's long
  function inline(n, cx, asClause) {
    if (!n) return '';
    const p = phrase(n, Object.assign({}, cx, { sub: null }), asClause);
    if (p.length <= SHORT || !cx.sub || n.t === 'Const' || n.t === 'Name') return p;
    const st = makeStep(n, cx, cx.depth + 1);
    cx.sub.push(st);
    return T('tpl_ref', { i: st.mark });
  }

  // states.light.porch: the entity it is
  const stateObj = (b) => (b && b.t === 'Getattr' && b.node && b.node.t === 'Getattr' && b.node.node && b.node.node.t === 'Name' && b.node.node.name === 'states' ? ent(b.node.attr + '.' + b.attr) : null);
  const trig = (b, attr) => b && b.t === 'Getattr' && b.attr === attr && b.node && b.node.t === 'Name' && b.node.name === 'trigger';
  function attrPhrase(n, cx) {
    const base = n.node;
    if (n.attr === 'state' && trig(base, 'to_state')) return T('tpl_t_new');
    if (n.attr === 'state' && trig(base, 'from_state')) return T('tpl_t_old');
    if (STATE_ATTR[n.attr] && stateObj(base)) return STATE_ATTR[n.attr](stateObj(base));
    if (base && base.t === 'Getattr' && base.attr === 'attributes' && stateObj(base.node)) return T('tpl_a_attr', { attr: n.attr, what: stateObj(base.node) });
    // states.light.porch, states.light
    if (base && base.t === 'Getattr' && base.node && base.node.t === 'Name' && base.node.name === 'states') {
      return T('tpl_state_obj', { name: ent(base.attr + '.' + n.attr) });
    }
    if (base && base.t === 'Name' && base.name === 'states') return T('tpl_domain_states', { domain: n.attr });
    if (base && base.t === 'Name' && base.name === 'trigger' && TRIGGER_ATTR[n.attr]) return TRIGGER_ATTR[n.attr]();
    if (base && base.t === 'Name' && base.name === 'loop' && LOOP_ATTR[n.attr]) return LOOP_ATTR[n.attr]();
    const what = inline(base, cx);
    if (STATE_ATTR[n.attr]) return STATE_ATTR[n.attr](what);
    if (base && base.t === 'Getattr' && base.attr === 'attributes') return T('tpl_a_attr', { attr: n.attr, what: inline(base.node, cx) });
    return T('tpl_attr', { attr: n.attr, what });
  }

  function itemPhrase(n, cx) {
    const arg = n.arg;
    const what = inline(n.node, cx);
    if (arg && arg.t === 'Slice') {
      const step = arg.step;
      if (!arg.start && !arg.stop && ((step && step.t === 'Neg' && step.node && step.node.t === 'Const' && step.node.value === 1) || (step && step.t === 'Const' && step.value === -1))) {
        return T('tpl_slice_rev', { what });
      }
      const a = arg.start ? inline(arg.start, cx) : T('tpl_slice_start');
      const b = arg.stop ? inline(arg.stop, cx) : T('tpl_slice_end');
      if (step) return T('tpl_slice_step', { a, b, step: inline(step, cx), what });
      return T('tpl_slice', { a, b, what });
    }
    if (isConst(arg, 'number')) {
      if (arg.value === 0) return T('tpl_item_first', { what });
      if (arg.value === -1) return T('tpl_item_last', { what });
      return T('tpl_item_n', { i: arg.value >= 0 ? arg.value + 1 : arg.value, what });
    }
    if (isConst(arg, 'string')) {
      if (n.node && n.node.t === 'Getattr' && n.node.attr === 'attributes') return T('tpl_a_attr', { attr: arg.value, what: stateObj(n.node.node) || inline(n.node.node, cx) });
      return T('tpl_attr', { attr: arg.value, what });
    }
    return T('tpl_m_lookup', { key: inline(arg, cx), what });
  }

  const argsOf = (n, cx) => (n.args || []).map((a) => inline(a, cx)).concat((n.kwargs || []).map((k) => `${k.key}=${inline(k.value, cx)}`)).join(', ');

  function callPhrase(n, cx) {
    const fn = n.node;
    const a = n.args || [];
    if (fn && fn.t === 'Name' && !cx.locals.has(fn.name) && !known.has(fn.name)) {
      const s0 = strArg(a[0]);
      switch (fn.name) {
        case 'states': if (s0 && ENTITY_RE.test(s0)) return T('tpl_states', { name: ent(s0) }); break;
        case 'is_state':
          // (0.37.0) a list of states: any one of them
          if (s0 && a[1] && (a[1].t === 'List' || a[1].t === 'Tuple') && (a[1].items || []).length) return T('tpl_is_state_one_of', { name: ent(s0), states: a[1].items.map((x) => inline(x, cx)).join(', ') });
          if (s0) return T('tpl_is_state', { name: ent(s0), state: a[1] ? inline(a[1], cx) : '' });
          break;
        case 'state_attr': if (s0 && strArg(a[1])) return T('tpl_state_attr', { attr: strArg(a[1]), name: ent(s0) }); break;
        case 'is_state_attr': if (s0 && strArg(a[1])) return T('tpl_is_state_attr', { attr: strArg(a[1]), name: ent(s0), value: a[2] ? inline(a[2], cx) : '' }); break;
        case 'has_value': if (s0) return T('tpl_has_value', { name: ent(s0) }); break;
        case 'now': if (!a.length) return T('tpl_now'); break;
        case 'utcnow': if (!a.length) return T('tpl_utcnow'); break;
        case 'today_at': return T('tpl_today_at', { time: a[0] ? inline(a[0], cx) : '00:00' });
        case 'expand': {
          if (a.length === 1 && a[0] && a[0].t === 'Call' && a[0].node && a[0].node.t === 'Name' && EXPAND_BY[a[0].node.name]) {
            const inner = a[0].args && a[0].args[0];
            if (inner) return EXPAND_BY[a[0].node.name](inline(inner, cx));
          }
          const oneId = a.length === 1
            ? (s0 || (a[0] && a[0].t === 'List' && (a[0].items || []).length === 1 ? strArg(a[0].items[0]) : null))
            : null;
          if (oneId && ENTITY_RE.test(oneId) && !oneId.startsWith('group.')) {
            return T('tpl_expand_one', { name: ent(oneId) });
          }
          if (a.length === 1) return T('tpl_expand_of', { what: inline(a[0], cx) });
          break;
        }
        case 'area_entities': case 'floor_entities': case 'label_entities': case 'device_entities': case 'integration_entities':
          if (a[0]) return EXPAND_BY[fn.name](inline(a[0], cx));
          break;
        case 'as_datetime':
          if (a[0]) return a[1] ? T('tpl_as_datetime_or', { what: inline(a[0], cx), d: inline(a[1], cx) }) : T('tpl_as_datetime', { what: inline(a[0], cx) });
          break;
        case 'as_local':
          if (a[0]) return T('tpl_as_local_fn', { what: inline(a[0], cx) });
          break;
        case 'timedelta': {
          const dur = fmtTimedelta(n);
          if (dur) return T('tpl_timedelta', { dur });
          break;
        }
        case 'time_since': if (a[0]) return T('tpl_time_since_fn', { what: inline(a[0], cx) }); break;
        case 'time_until': if (a[0]) return T('tpl_time_until_fn', { what: inline(a[0], cx) }); break;
        case 'relative_time': if (a[0]) return T('tpl_relative_time_fn', { what: inline(a[0], cx) }); break;
        case 'namespace': return T('tpl_namespace', { items: argsOf(n, cx) || T('tpl_nothing') });
        case 'range': return T('tpl_range', { args: argsOf(n, cx) });
        default: break;
      }
      if (TPL_CATALOG.globals[fn.name]) {
        // (0.37.0) a function inside another's brackets is said by its name alone: its words would land mid-sentence
        const args = argsOf(n, Object.assign({}, cx, { inFn: true }));
        if (cx.inFn) return `${fn.name}(${args})`;
        return args ? T('tpl_fn_of', { fn: fn.name, args, words: tplWord('globals', fn.name) }) : T('tpl_fn', { fn: fn.name, words: tplWord('globals', fn.name) });
      }
      return T('tpl_call', { fn: fn.name, args: argsOf(n, cx) });
    }
    // a method of what's before the dot: now().strftime('%H:%M'), ns.update(c=1), 'a,b'.split(',')
    if (fn && fn.t === 'Getattr') {
      if (fn.attr === 'weekday' && fn.node && fn.node.t === 'Call' && fn.node.node && fn.node.node.t === 'Name' && fn.node.node.name === 'now' && !a.length) {
        return T('tpl_weekday');
      }
      const what = inline(fn.node, cx);
      const s0 = strArg(a[0]);
      switch (fn.attr) {
        case 'strftime': if (s0 !== null) return T('tpl_m_strftime', { what, fmt: s0 }); break;
        case 'replace': if (s0 !== null && strArg(a[1]) !== null) return T('tpl_m_replace', { what, a: quote(s0), b: quote(strArg(a[1])) }); break;
        case 'split': return s0 !== null ? T('tpl_m_split', { what, sep: quote(s0) }) : T('tpl_m_split_ws', { what });
        case 'lower': case 'upper': case 'title': case 'capitalize': case 'strip':
          return T('tpl_m_text', { what, how: tplWord('filters', fn.attr === 'strip' ? 'trim' : fn.attr) });
        case 'startswith': if (s0 !== null) return T('tpl_m_startswith', { what, x: quote(s0) }); break;
        case 'endswith': if (s0 !== null) return T('tpl_m_endswith', { what, x: quote(s0) }); break;
        case 'get':
          if (!a[0]) break;
          if (strArg(a[0]) !== null) return a[1] ? T('tpl_m_get_or', { key: strArg(a[0]), what, d: inline(a[1], cx) }) : T('tpl_m_get', { key: strArg(a[0]), what });
          return a[1] ? T('tpl_m_lookup_or', { key: inline(a[0], cx), what, d: inline(a[1], cx) }) : T('tpl_m_lookup', { key: inline(a[0], cx), what });
        case 'items': return T('tpl_m_items', { what });
        case 'keys': return T('tpl_m_keys', { what });
        case 'values': return T('tpl_m_values', { what });
        case 'update': return T('tpl_m_update', { what, items: argsOf(n, cx) });
        case 'append': if (a[0]) return T('tpl_m_append', { what, x: inline(a[0], cx) }); break;
        case 'isoformat': return T('tpl_m_isoformat', { what });
        case 'timestamp': return T('tpl_m_timestamp', { what });
        case 'total_seconds': return T('tpl_m_total_seconds', { what });
        case 'date': return T('tpl_m_date', { what });
        case 'time': return T('tpl_m_time', { what });
        default: break;
      }
      return T('tpl_method', { m: fn.attr, what, args: argsOf(n, cx) });
    }
    return T('tpl_call_of', { what: inline(fn, cx), args: argsOf(n, cx) });
  }

  // what a test says, with what it's given: "has the state given: “on”", "is more than 3"
  function testWords(n, cx) {
    const w = tplWord('tests', n.name) || n.name;
    const args = (n.args || []).map((x) => inline(x, cx)).join(', ');
    return args ? `${w} ${args}` : w;
  }
  const testPhrase = (n, cx) => T('tpl_test', { what: inline(n.node, cx), test: testWords(n, cx) });

  // a filter in words, given what it's applied to: the common ones in their own words, the rest from the catalogue
  function filterWords(f, cx) {
    const a = f.args || [];
    const kw = Object.fromEntries((f.kwargs || []).map((k) => [k.key, k.value]));
    const s0 = strArg(a[0]);
    switch (f.name) {
      case 'float': case 'int': {
        const d = a[0] || kw.default;
        const kind = f.name === 'int' ? T('tpl_whole_number') : T('tpl_a_number');
        return d ? T('tpl_f_number', { kind, d: inline(d, cx) }) : T('tpl_f_number_nodefault', { kind });
      }
      case 'round': {
        const p = a[0] || kw.precision;
        const m = strArg(a[1] || kw.method);
        const dir = m === 'ceil' ? T('tpl_round_up') : m === 'floor' ? T('tpl_round_down') : null;
        if (dir) {
          if (!p || (isConst(p, 'number') && p.value === 0)) return T('tpl_f_round_dir0', { dir });
          return T('tpl_f_round_dir', { dir, n: inline(p, cx) });
        }
        if (!p || (isConst(p, 'number') && p.value === 0)) return T('tpl_f_round0');
        if (isConst(p, 'number')) return P('tpl_f_round_n', p.value);
        return T('tpl_f_round', { n: inline(p, cx) });
      }
      case 'default': case 'd': {
        const empty = (a[1] && a[1].t === 'Const' && a[1].value === true) || (kw.boolean && kw.boolean.t === 'Const' && kw.boolean.value === true);
        return empty ? T('tpl_f_default_empty', { x: a[0] ? inline(a[0], cx) : quote('') }) : T('tpl_f_default', { x: a[0] ? inline(a[0], cx) : quote('') });
      }
      case 'select': case 'reject': {
        if (s0 === null) return f.name === 'select' ? T('tpl_f_select_true') : T('tpl_f_reject_true');
        const test = tplWord('tests', s0) || s0;
        const rest = a.slice(1).map((x) => inline(x, cx)).join(', ');
        const tw = rest ? `${test} ${rest}` : test;
        return f.name === 'select' ? T('tpl_f_select', { test: tw }) : T('tpl_f_reject', { test: tw });
      }
      case 'selectattr': case 'rejectattr': {
        if (s0 === null) break;
        const t1 = strArg(a[1]);
        const test = t1 === null ? T('tpl_is_true') : (tplWord('tests', t1) || t1);
        const rest = a.slice(2).map((x) => inline(x, cx)).join(', ');
        const tw = rest ? `${test} ${rest}` : test;
        return f.name === 'selectattr' ? T('tpl_f_selectattr', { attr: s0, test: tw }) : T('tpl_f_rejectattr', { attr: s0, test: tw });
      }
      case 'map':
        if (kw.attribute && isConst(kw.attribute, 'string')) return T('tpl_f_map_attr', { attr: kw.attribute.value });
        if ((s0 === 'float' || s0 === 'int') && (a[1] || kw.default)) {
          const kind = s0 === 'int' ? T('tpl_whole_number') : T('tpl_a_number');
          return T('tpl_f_map_num', { kind, d: inline(a[1] || kw.default, cx) });
        }
        if (s0 !== null) return T('tpl_f_map', { f: s0 });
        break;
      case 'join': return T('tpl_f_join', { sep: a[0] ? (s0 !== null ? quote(s0) : inline(a[0], cx)) : quote('') });
      case 'count': case 'length': return T('tpl_f_count');
      case 'list': return T('tpl_f_list');
      case 'as_local': return T('tpl_f_as_local');
      case 'as_datetime': return T('tpl_f_as_datetime');
      case 'average': {
        const d = a[0] || kw.default;
        return d ? T('tpl_f_average_d', { d: inline(d, cx) }) : T('tpl_f_average');
      }
      case 'median': return T('tpl_f_median');
      case 'min': return T('tpl_f_min');
      case 'max': return T('tpl_f_max');
      case 'sum': return T('tpl_f_sum');
      case 'sort': {
        const rev = (kw.reverse && kw.reverse.t === 'Const' && kw.reverse.value === true) || (a[0] && a[0].t === 'Const' && a[0].value === true);
        const att = kw.attribute && isConst(kw.attribute, 'string') ? kw.attribute.value : null;
        if (att) return rev ? T('tpl_f_sort_attr_rev', { attr: att }) : T('tpl_f_sort_attr', { attr: att });
        return rev ? T('tpl_f_sort_rev') : T('tpl_f_sort');
      }
      case 'first': return T('tpl_f_first');
      case 'last': return T('tpl_f_last');
      case 'abs': return T('tpl_f_abs');
      case 'truncate': return T('tpl_f_truncate', { n: a[0] ? inline(a[0], cx) : '255' });
      case 'from_json': return T('tpl_f_from_json');
      case 'to_json': case 'tojson': return T('tpl_f_to_json');
      case 'bool': return T('tpl_f_bool');
      case 'string': return T('tpl_f_string');
      case 'lower': return T('tpl_f_lower');
      case 'upper': return T('tpl_f_upper');
      case 'title': return T('tpl_f_title');
      case 'trim': return T('tpl_f_trim');
      case 'replace': if (s0 !== null && strArg(a[1]) !== null) return T('tpl_f_replace', { a: quote(s0), b: quote(strArg(a[1])) }); break;
      case 'timestamp_custom': {
        if (s0 !== null) {
          const loc = a[1] || kw.local;
          const isUtc = loc && loc.t === 'Const' && loc.value === false;
          return isUtc ? T('tpl_f_timestamp_custom_utc', { fmt: s0 }) : T('tpl_f_timestamp_custom', { fmt: s0 });
        }
        break;
      }
      case 'iif': {
        const c3 = a[2] || kw.if_none;
        if (c3) return T('tpl_f_iif3', { a: a[0] ? inline(a[0], cx) : T('tpl_true'), b: a[1] ? inline(a[1], cx) : T('tpl_false'), c: inline(c3, cx) });
        return T('tpl_f_iif', { a: a[0] ? inline(a[0], cx) : T('tpl_true'), b: a[1] ? inline(a[1], cx) : T('tpl_false') });
      }
      default: break;
    }
    const words = tplWord('filters', f.name);
    const args = argsOf(f, cx);
    if (!words) return T('tpl_f_unknown', { f: f.name, args });
    return args ? T('tpl_f_of', { f: f.name, args, words }) : T('tpl_f', { f: f.name, words });
  }

  // a | f | g, from the inside out: what it starts with, then each filter, each with its own value
  function unwindFilter(n) {
    const chain = [];
    let x = n;
    while (x && x.t === 'Filter' && x.node) { chain.unshift(x); x = x.node; }
    const orphan = !!(x && x.t === 'Filter' && !x.node);
    const out = [{ node: x, own: x, code: text(x) || (orphan ? '| ' + x.name : ''), isFilter: orphan }];
    let prevEnd = x && x.s ? x.s[1] : null;
    chain.forEach((f) => {
      const raw = f.s && prevEnd !== null ? src.slice(prevEnd, f.s[1]).trim() : '| ' + f.name;
      const pipe = raw.indexOf('|');
      const code = pipe >= 0 ? raw.slice(pipe) : raw;
      out.push({ node: f, own: f, code, isFilter: true });
      prevEnd = f.s ? f.s[1] : prevEnd;
    });
    return out;
  }
  function filterChain(n, cx) {
    return unwindFilter(n).map((it) => Object.assign(it, { text: it.isFilter ? filterWords(it.own, cx) : phrase(it.own, cx) }));
  }

  // ---- steps
  function probeable(n, cx) {
    if (!n || !n.s || cx.local) return { probe: false, run: false };
    if (cx.branchVars && cx.branchVars.size) {
      const used = free(n, null);
      for (const name of cx.branchVars) if (used.has(name)) return { probe: false, run: false };
    }
    const names = free(n, cx.locals);
    let run = false, unknown = false;
    names.forEach((name) => {
      if (known.has(name)) { if (!known.get(name)) run = true; return; }
      if (have.has(name)) return;
      if (RUN_VAR[name]) { run = true; return; }
      if (!isGlobal(name)) unknown = true;
    });
    return { probe: !run && !unknown, run };
  }

  function fillExpr(st, n, cx, asClause) {
    const p = probeable(n, cx);
    st.probe = p.probe;
    st.run = p.run;
    if (n.t === 'Filter') {
      st.kind = 'chain';
      const items = unwindFilter(n);
      st.text = P('tpl_chain', items.length - 1);
      items.forEach((c, i) => {
        const q = probeable(c.node, cx);
        const sub = Object.assign(makeLeaf(c.node, cx, st.depth + 1), {
          kind: i ? 'then' : 'start', code: c.code, probe: q.probe, run: q.run,
        });
        const childCx = Object.assign({}, cx, { sub: sub.children, depth: st.depth + 1 });
        const what = c.isFilter ? filterWords(c.own, childCx) : phrase(c.own, childCx);
        sub.what = what;
        sub.text = i ? T('tpl_then', { what }) : T('tpl_start', { what });
        if (c.isFilter) {
          const w = tplWord('filters', c.own.name);
          if (w) sub.hint = `${c.own.name}: ${w}`;
        } else if (c.own && c.own.t === 'Call' && c.own.node && c.own.node.t === 'Name') {
          const w = tplWord('globals', c.own.node.name);
          if (w) sub.hint = `${c.own.node.name}(): ${w}`;
        }
        st.children.push(sub);
      });
      return { chain: true, text: st.text };
    }
    const sub = [];
    st.text = phrase(n, Object.assign({}, cx, { sub, depth: st.depth }), asClause);
    st.children = sub;
    return { chain: false, text: st.text };
  }
  function makeStep(n, cx, depth, asClause) {
    const st = { id: 's' + (++count), mark: count, kind: 'expr', depth, text: '', code: text(n), span: n.s || null, anchor: cx.anchor, guard: cx.guard || null, children: [] };
    fillExpr(st, n, cx, asClause);
    return st;
  }
  // a step of its own for a part, without looking into it again (its insides are said in its text)
  function makeLeaf(n, cx, depth) {
    return { id: 's' + (++count), mark: count, kind: 'expr', depth, text: '', code: text(n), span: n.s || null, anchor: cx.anchor, guard: cx.guard || null, children: [] };
  }

  const targetNames = (t) => {
    if (!t || typeof t !== 'object') return [];
    if (t.t === 'Name') return [t.name];
    if (Array.isArray(t.items)) return t.items.flatMap(targetNames);
    return [];
  };
  const targetLabel = (t) => {
    if (!t) return '';
    if (t.t === 'Name') return t.name;
    if (t.t === 'NSRef') return `${t.name}.${t.attr}`;
    const s = text(t);
    return s || targetNames(t).join(', ');
  };

  function stmt(n, cx, depth) {
    const at = (x) => (cx.top ? tagAt(x && x.s ? x.s[0] : (n.s ? n.s[0] : 0)) : cx.anchor);
    switch (n.t) {
      case 'Output': {
        const out = [];
        (n.nodes || []).forEach((x) => {
          if (x.t === 'TemplateData') {
            if (x.data.trim()) out.push({ id: 's' + (++count), mark: count, kind: 'text', depth, text: T('tpl_writes_text', { text: quote(x.data.trim()) }), code: text(x), span: x.s || null, children: [] });
            return;
          }
          const c = Object.assign({}, cx, { anchor: at(x) });
          const st = makeStep(x, c, depth);
          st.what = st.kind === 'chain' ? st.children.map((ch) => ch.what).join(T('tpl_then_sep')) : st.text;
          st.whole = st.kind === 'chain' ? st.what : phrase(x, Object.assign({}, c, { sub: null }));
          st.text = T('tpl_writes', { what: st.kind === 'chain' ? T('tpl_this_value') : st.text });
          st.writes = true;
          if (st.kind !== 'chain') st.kind = 'write';
          out.push(st);
        });
        return out;
      }
      case 'Assign': {
        const c = Object.assign({}, cx, { anchor: at(n) });
        const st = makeStep(n.node, c, depth);
        const name = targetLabel(n.target);
        st.text = T('tpl_set', { name, what: st.kind === 'chain' ? T('tpl_this_value') : st.text });
        st.kind = st.kind === 'chain' ? 'chain' : 'set';
        const tNames = targetNames(n.target);
        if (tNames.length) {
          const ok = !probeable(n.node, c).run;
          tNames.forEach((nm) => {
            if (!cx.local && !cx.inBranch) known.set(nm, ok);
            else { cx.locals.add(nm); if (cx.branchVars) cx.branchVars.add(nm); }
          });
        } else if (n.target && n.target.t === 'NSRef' && n.target.name && cx.branchVars) {
          cx.branchVars.add(n.target.name);
        }
        return [st];
      }
      case 'If': {
        const c = Object.assign({}, cx, { anchor: at(n) });
        const andG = (base, g) => (base ? `(${base}) and (${g})` : g);
        const st = { id: 's' + (++count), mark: count, kind: 'if', depth, text: '', code: text(n.test), span: n.test && n.test.s, anchor: c.anchor, guard: cx.guard || null, probe: false, run: false, children: [] };
        const head = fillExpr(st, n.test, c, isClause(n.test));
        st.kind = 'if';
        st.text = T('tpl_if', { what: head.chain ? T('tpl_this_value') : head.text });
        const t0 = text(n.test);
        const bodyG = t0 ? andG(cx.guard, `(${t0})`) : cx.guard;
        let neg = t0 ? andG(cx.guard, `not (${t0})`) : cx.guard;
        const bodyInner = Object.assign({}, cx, { top: false, anchor: c.anchor, guard: bodyG, locals: new Set(cx.locals), branchVars: new Set(cx.branchVars || []), inBranch: true });
        st.children = st.children.concat((n.body || []).flatMap((x) => stmt(x, bodyInner, depth + 1)));
        const out = [st];
        (n.elif_ || []).forEach((e) => {
          const ec = Object.assign({}, c, { guard: neg || null });
          const es = { id: 's' + (++count), mark: count, kind: 'elif', depth, text: '', code: text(e.test), span: e.test && e.test.s, anchor: c.anchor, guard: neg || null, probe: false, run: false, children: [] };
          const eh = fillExpr(es, e.test, ec, isClause(e.test));
          es.kind = 'elif';
          es.text = T('tpl_elif', { what: eh.chain ? T('tpl_this_value') : eh.text });
          const te = text(e.test);
          const eg = te ? andG(neg, `(${te})`) : neg;
          if (te) neg = andG(neg, `not (${te})`);
          const eInner = Object.assign({}, cx, { top: false, anchor: c.anchor, guard: eg, locals: new Set(cx.locals), branchVars: new Set(cx.branchVars || []), inBranch: true });
          es.children = es.children.concat((e.body || []).flatMap((x) => stmt(x, eInner, depth + 1)));
          out.push(es);
        });
        if ((n.else_ || []).length) {
          const elInner = Object.assign({}, cx, { top: false, anchor: c.anchor, guard: neg, locals: new Set(cx.locals), branchVars: new Set(cx.branchVars || []), inBranch: true });
          out.push({ id: 's' + (++count), mark: count, kind: 'else', depth, text: T('tpl_else'), code: '', span: null, children: n.else_.flatMap((x) => stmt(x, elInner, depth + 1)) });
        }
        return out;
      }
      case 'For': {
        const c = Object.assign({}, cx, { anchor: at(n) });
        const names = targetNames(n.target);
        const locals = new Set([...cx.locals, ...names, 'loop']);
        const inner = Object.assign({}, cx, { top: false, local: true, locals, branchVars: new Set(cx.branchVars || []), inBranch: true, anchor: c.anchor });
        const st = { id: 's' + (++count), mark: count, kind: 'for', depth, text: '', code: text(n.iter), span: n.iter && n.iter.s, anchor: c.anchor, guard: cx.guard || null, probe: false, run: false, children: [] };
        const head = fillExpr(st, n.iter, c, false);
        st.kind = 'for';
        const what = head.chain ? T('tpl_this_value') : head.text;
        const test = n.test ? phrase(n.test, Object.assign({}, inner, { sub: null }), true) : null;
        st.text = test ? T('tpl_for_if', { name: names.join(', '), what, test }) : T('tpl_for', { name: names.join(', '), what });
        st.children = st.children.concat((n.body || []).flatMap((x) => stmt(x, inner, depth + 1)));
        const out = [st];
        if ((n.else_ || []).length) {
          const iterTxt = !n.test ? text(n.iter) : '';
          const elseG = iterTxt ? ((cx.guard ? `(${cx.guard}) and ` : '') + `((${iterTxt}) | list | count == 0)`) : cx.guard;
          const elInner = Object.assign({}, cx, {
            top: false, anchor: c.anchor, local: cx.local || !!n.test || !iterTxt, guard: elseG,
            locals: new Set(cx.locals), branchVars: new Set(cx.branchVars || []), inBranch: true,
          });
          out.push({ id: 's' + (++count), mark: count, kind: 'else', depth, text: T('tpl_for_else'), code: '', span: null, children: n.else_.flatMap((x) => stmt(x, elInner, depth + 1)) });
        }
        return out;
      }
      case 'ExprStmt': {
        const st = makeStep(n.node, Object.assign({}, cx, { anchor: at(n) }), depth);
        st.text = T('tpl_do', { what: st.kind === 'chain' ? T('tpl_this_value') : st.text });
        st.kind = st.kind === 'chain' ? 'chain' : 'do';
        st.probe = false; // what it does is change something: shown, not rendered on its own
        return [st];
      }
      case 'Macro': {
        const args = (n.args || []).map((x) => x.name);
        const inner = Object.assign({}, cx, { top: false, local: true, locals: new Set([...cx.locals, ...args, 'caller', 'varargs', 'kwargs']) });
        return [{ id: 's' + (++count), mark: count, kind: 'macro', depth, text: T('tpl_macro', { name: n.name, args: args.join(', ') }), code: '', span: null, children: (n.body || []).flatMap((x) => stmt(x, inner, depth + 1)) }];
      }
      case 'AssignBlock': {
        const name = targetLabel(n.target);
        targetNames(n.target).forEach((nm) => {
          if (!cx.local && !cx.inBranch) known.set(nm, false);
          else { cx.locals.add(nm); if (cx.branchVars) cx.branchVars.add(nm); }
        });
        const inner = Object.assign({}, cx, { top: false, local: true });
        return [{ id: 's' + (++count), mark: count, kind: 'set', depth, text: T('tpl_set_block', { name }), code: '', span: null, children: (n.body || []).flatMap((x) => stmt(x, inner, depth + 1)) }];
      }
      case 'Continue': return [{ id: 's' + (++count), mark: count, kind: 'flow', depth, text: T('tpl_continue'), code: '', span: null, children: [] }];
      case 'Break': return [{ id: 's' + (++count), mark: count, kind: 'flow', depth, text: T('tpl_break'), code: '', span: null, children: [] }];
      case 'FromImport':
        (n.names || []).forEach((x) => {
          const nm = Array.isArray(x) ? x[1] || x[0] : x;
          if (nm) { if (!cx.local && !cx.inBranch) known.set(nm, false); else cx.locals.add(nm); }
        });
        return [{ id: 's' + (++count), mark: count, kind: 'import', depth, text: T('tpl_import', { file: text(n.template) || (n.template && n.template.value) || '' }), code: '', span: null, children: [] }];
      case 'Import':
        if (n.target) { if (!cx.local && !cx.inBranch) known.set(n.target, false); else cx.locals.add(n.target); }
        return [{ id: 's' + (++count), mark: count, kind: 'import', depth, text: T('tpl_import', { file: text(n.template) || (n.template && n.template.value) || '' }), code: '', span: null, children: [] }];
      default: {
        const inner = Object.assign({}, cx, { top: false, local: SCOPES.has(n.t) || cx.local });
        const body = Array.isArray(n.body) ? n.body.flatMap((x) => stmt(x, inner, depth + 1)) : [];
        return [{ id: 's' + (++count), mark: count, kind: 'other', depth, text: T('tpl_part', { kind: n.t }), code: '', span: n.s || null, children: body }];
      }
    }
  }

  const root = parsed.tree;
  const cx = { top: true, local: false, locals: new Set(), anchor: 0, depth: 0 };
  const steps = (root.body || []).flatMap((n) => stmt(n, cx, 0));
  // (0.37.0) what it reads that only a run gives it (trigger, this, value …), and names nothing in it sets (a script's
  // fields, an automation's variables): Explain asks for those
  const made = new Set();
  (function sets(x) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(sets); return; }
    if (x.t === 'Name' && x.ctx !== 'load') made.add(x.name);
    if (x.t === 'Macro') { made.add(x.name); (x.args || []).forEach((a) => made.add(a.name)); }
    kids(x).forEach(sets);
  })(parsed.tree);
  const needs = [...free(parsed.tree, null)].filter((n) => !made.has(n) && (RUN_VAR[n] || !isGlobal(n)) && !['loop', 'caller', 'varargs', 'kwargs', 'true', 'false', 'none', 'True', 'False', 'None'].includes(n));
  return { ok: true, steps, summary: summarize(root, steps), sets: [...known.keys()], needs };
}

// one sentence for the whole template: what it gives
function summarize(root, steps) {
  const all = tplSteps(steps);
  const writes = all.filter((s) => s.writes || s.kind === 'text');
  const top = (root.body || []).map((n) => n.t);
  if (steps.length === 1 && steps[0].writes) {
    const what = steps[0].whole || steps[0].what;
    return what.length <= 220 ? T('tpl_sum_one', { what }) : T('tpl_sum_long');
  }
  if (top.includes('If')) return T('tpl_sum_choice');
  if (top.includes('For')) {
    const hasNs = top.includes('Assign') && steps.some((s) => s.writes);
    return hasNs ? T('tpl_sum_ns_loop') : T('tpl_sum_loop');
  }
  if (!writes.length) return T('tpl_sum_nothing');
  // assignments followed by a single output: summarize what the output produces
  const topWrites = steps.filter((s) => s.writes);
  if (topWrites.length === 1 && top.every((t) => t === 'Assign' || t === 'Output')) {
    const what = topWrites[0].whole || topWrites[0].what;
    if (what && what.length <= 220) return T('tpl_sum_one', { what });
    return T('tpl_sum_long');
  }
  return P('tpl_sum_mixed', steps.filter((s) => s.writes || s.kind === 'text').length);
}

// every step, depth first (the view's order)
export function tplSteps(steps) {
  const out = [];
  (function walk(list) { (list || []).forEach((s) => { out.push(s); walk(s.children); }); })(steps);
  return out;
}
