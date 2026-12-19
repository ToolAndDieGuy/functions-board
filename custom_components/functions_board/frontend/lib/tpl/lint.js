// Template Studio (0.17.0): the traps people fall into with Home Assistant's templates, found in the tree Home
// Assistant's own Jinja makes of the template (never by searching its text), each with what happens and, where there's
// one, a fix: edits to the template's own text at the places the parser gave (tplFix), so nothing else in it changes.
// tests/tpl/test_traps.py proves each in Home Assistant's core: the template as it was does what the trap says, and
// fixed it doesn't.
//
// tplTraps(parsed, { env, limited, exists }) → [{ id, sev: 'error' | 'warn' | 'note', span, text, fix: { label, edits } }]
//   env: what this Home Assistant's templates have (functions_board/template_env), else the catalogue
//   limited: the template is a limited one (a trigger's variables …): what it may not use is an error
//   exists(entity_id): whether the entity is there, for the ones the template names

import { T } from '../i18n.js';
import { TPL_CATALOG } from './catalog.js';

const ENTITY_RE = /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/;
const GENERATORS = new Set(['select', 'reject', 'selectattr', 'rejectattr', 'map']);
const ROUNDISH = new Set(['round']);
const ARITH = new Set(['Add', 'Sub', 'Mul', 'Div', 'FloorDiv', 'Mod', 'Pow']);
const MATH_OPS = new Set(['Add', 'Sub', 'Mul', 'Div', 'FloorDiv', 'Mod', 'Pow']);
const ORDER_OPS = new Set(['gt', 'gteq', 'lt', 'lteq']);
const MUTATORS = new Set(['update', 'append', 'extend', 'pop', 'insert', 'remove', 'clear', 'setdefault']);
const ENTITY_FN = new Set(['states', 'is_state', 'state_attr', 'is_state_attr', 'has_value', 'state_translated', 'state_attr_translated']);
const RUN_NAMES = new Set(['trigger', 'this', 'value', 'value_json', 'wait', 'repeat', 'context', 'loop', 'caller', 'varargs', 'kwargs']);

const kidsOf = (n) => {
  const out = [];
  for (const [k, v] of Object.entries(n || {})) {
    if (k === 't' || k === 'l' || k === 's') continue;
    if (Array.isArray(v)) v.forEach((x) => { if (x && typeof x === 'object' && x.t) out.push(x); });
    else if (v && typeof v === 'object' && v.t) out.push(v);
  }
  return out;
};
const isConst = (n, type) => n && n.t === 'Const' && (!type || typeof n.value === type);
const strArg = (n) => (isConst(n, 'string') ? n.value : null);

// the text with the edits made (each { from, to, text }; they don't overlap)
export function tplFix(source, edits) {
  return (edits || []).slice().sort((a, b) => b.from - a.from || b.to - a.to)
    .reduce((s, e) => s.slice(0, e.from) + e.text + s.slice(e.to), source);
}

export function tplTraps(parsed, opts) {
  const o = opts || {};
  if (!parsed || !parsed.ok || !parsed.tree) return [];
  const src = parsed.source;
  const tags = parsed.tags || [];
  const env = o.env || TPL_CATALOG;
  const has = (kind, name) => !!(env[kind] && env[kind][name]);
  const out = [];
  const text = (n) => (n && n.s ? src.slice(n.s[0], n.s[1]) : '');
  const add = (t) => { if (!out.some((x) => x.id === t.id && x.span && t.span && x.span[0] === t.span[0])) out.push(t); };
  const defined = new Set(); // names the template sets, loops over or takes as a macro's arguments
  const addTarget = (t) => {
    if (!t || typeof t !== 'object') return;
    if (t.t === 'Name') defined.add(t.name);
    else if (Array.isArray(t.items)) t.items.forEach(addTarget);
  };
  (function names(n) {
    if (!n || typeof n !== 'object') return;
    if ((n.t === 'Assign' || n.t === 'AssignBlock' || n.t === 'For') && n.target) addTarget(n.target);
    if (n.t === 'With') (n.targets || []).forEach(addTarget);
    if (n.t === 'Macro') { defined.add(n.name); (n.args || []).forEach((a) => defined.add(a.name)); }
    if (n.t === 'FromImport') (n.names || []).forEach((x) => defined.add(Array.isArray(x) ? x[1] || x[0] : x));
    if (n.t === 'Import' && n.target) defined.add(n.target);
    kidsOf(n).forEach(names);
  })(parsed.tree);

  // what reads a state as text: states('x'), states.d.o.state, trigger.to_state.state, an attribute (any type)
  const readsText = (n) => {
    if (!n) return false;
    if (n.t === 'Call' && n.node && n.node.t === 'Name' && n.node.name === 'states') return true;
    if (n.t === 'Getattr' && n.attr === 'state') return true;
    return false;
  };
  const readsAny = (n) => {
    let found = false;
    (function walk(x) {
      if (!x || found) return;
      if (readsText(x)) found = true;
      if (x.t === 'Call' && x.node && x.node.t === 'Name' && (x.node.name === 'state_attr' || x.node.name === 'states')) found = true;
      if (x.t === 'Name' && (x.name === 'value' || x.name === 'value_json' || x.name === 'trigger')) found = true;
      kidsOf(x).forEach(walk);
    })(n);
    return found;
  };
  const tagOf = (pos) => tags.find((t) => t[0] <= pos && pos < t[1]) || null;

  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    kidsOf(n).forEach(walk);

    // 1. a filter that binds tighter than the sum: (a + b) / 2 | round(1) rounds the 2
    if (ARITH.has(n.t) && n.right && n.right.t === 'Filter' && n.s) {
      let base = n.right;
      const filters = [];
      while (base && base.t === 'Filter') { filters.unshift(base.name); base = base.node; }
      if (base && base.s && (base.t === 'Const' || base.t === 'Name') && filters.some((f) => ROUNDISH.has(f))) {
        add({
          id: 'filter_binds', sev: 'warn', span: n.s,
          text: T('tpl_trap_filter_binds', { f: filters.join(' | '), x: text(base) }),
          fix: { label: T('tpl_fix_filter_binds'), edits: [{ from: n.s[0], to: n.s[0], text: '(' }, { from: base.s[1], to: base.s[1], text: ')' }] },
        });
      }
    }

    // 2. float or int with no default, on something that can be unavailable
    if (n.t === 'Filter' && (n.name === 'float' || n.name === 'int') && !(n.args || []).length && !(n.kwargs || []).some((k) => k.key === 'default') && readsAny(n.node) && n.s) {
      const start = n.node && n.node.s ? n.node.s[1] : n.s[0];
      const own = src.slice(start, n.s[1]);
      const pipe = own.indexOf('|');
      const paren = pipe >= 0 ? own.indexOf('(', pipe) : own.indexOf('(');
      const hasKw = (n.kwargs || []).length > 0;
      const edits = paren >= 0 && own.trimEnd().endsWith(')')
        ? [{ from: start + paren + 1, to: start + paren + 1, text: hasKw ? '0, ' : '0' }]
        : [{ from: n.s[1], to: n.s[1], text: '(0)' }];
      add({ id: 'no_default', sev: 'warn', span: n.s, text: T('tpl_trap_no_default', { f: n.name }), fix: { label: T('tpl_fix_no_default', { f: n.name }), edits } });
    }
    if (n.t === 'Call' && n.node && n.node.t === 'Name' && (n.node.name === 'float' || n.node.name === 'int') && !defined.has(n.node.name)
      && (n.args || []).length === 1 && !(n.kwargs || []).length && readsAny(n.args[0]) && n.s && n.args[0].s) {
      const close = src.lastIndexOf(')', n.s[1] - 1);
      const pos = close >= n.args[0].s[1] ? close : n.args[0].s[1];
      add({ id: 'no_default', sev: 'warn', span: n.s, text: T('tpl_trap_no_default', { f: n.node.name }), fix: { label: T('tpl_fix_no_default', { f: n.node.name }), edits: [{ from: pos, to: pos, text: ', 0' }] } });
    }

    // 3. a state (text) compared with a number: an error for more or less, never true for equal
    const isNumLit = (x) => isConst(x, 'number') || (x && (x.t === 'Neg' || x.t === 'Pos') && isConst(x.node, 'number'));
    if (n.t === 'Compare' && n.expr) {
      let left = n.expr;
      (n.ops || []).forEach((op) => {
        const right = op.expr;
        [[left, right], [right, left]].forEach(([st, num]) => {
          if (!readsText(st) || !isNumLit(num) || !st.s) return;
          const order = ORDER_OPS.has(op.op);
          if (!order && op.op !== 'eq' && op.op !== 'ne') return;
          add({
            id: order ? 'text_vs_number' : 'text_eq_number', sev: order ? 'error' : 'warn', span: st.s,
            text: order ? T('tpl_trap_text_vs_number', { x: text(st) }) : T('tpl_trap_text_eq_number', { x: text(st), n: text(num) }),
            fix: { label: T('tpl_fix_as_number'), edits: [{ from: st.s[1], to: st.s[1], text: ' | float(0)' }] },
          });
        });
        left = right;
      });
    }

    // 3b (0.34.0). a state (text) in arithmetic with a number: +, - and / stop the template; * repeats the text
    // ("3" * 2 is "33")
    if (MATH_OPS.has(n.t) && n.left && n.right) {
      [[n.left, n.right], [n.right, n.left]].forEach(([st, num]) => {
        if (!readsText(st) || !isNumLit(num) || !st.s) return;
        add({ id: 'text_math', sev: 'error', span: st.s, text: T('tpl_trap_text_math', { x: text(st) }),
          fix: { label: T('tpl_fix_as_number'), edits: [{ from: st.s[1], to: st.s[1], text: ' | float(0)' }] } });
      });
    }

    // 3c (0.37.0). an attribute in arithmetic, or compared with a number: state_attr gives none while the entity is
    // off or hasn't the attribute (a light's brightness), and none stops the template
    const readsAttr = (x) => !!x && x.t === 'Call' && x.node && x.node.t === 'Name' && x.node.name === 'state_attr' && !defined.has('state_attr');
    const asNumber = (st) => ({ label: T('tpl_fix_as_number'), edits: [{ from: st.s[1], to: st.s[1], text: ' | float(0)' }] });
    if (MATH_OPS.has(n.t) && n.left && n.right) {
      [[n.left, n.right], [n.right, n.left]].forEach(([st, other]) => {
        if (!readsAttr(st) || !st.s || isConst(other, 'string')) return;
        add({ id: 'attr_math', sev: 'warn', span: st.s, text: T('tpl_trap_attr_math', { x: text(st) }), fix: asNumber(st) });
      });
    }
    if (n.t === 'Compare' && n.expr) {
      let left = n.expr;
      (n.ops || []).forEach((op) => {
        const right = op.expr;
        [[left, right], [right, left]].forEach(([st, num]) => {
          if (!readsAttr(st) || !isNumLit(num) || !st.s || !ORDER_OPS.has(op.op)) return;
          add({ id: 'attr_math', sev: 'warn', span: st.s, text: T('tpl_trap_attr_math', { x: text(st) }), fix: asNumber(st) });
        });
        left = right;
      });
    }
    // 3d (0.37.0). default() after state_attr: default stands in only for what isn't defined, and none is defined
    if (n.t === 'Filter' && (n.name === 'default' || n.name === 'd') && readsAttr(n.node) && (n.args || []).length === 1 && !(n.kwargs || []).length && n.s && n.args[0].s) {
      add({ id: 'default_none', sev: 'warn', span: n.s, text: T('tpl_trap_default_none'), fix: { label: T('tpl_fix_default_none'), edits: [{ from: n.args[0].s[1], to: n.args[0].s[1], text: ', true' }] } });
    }
    // 3e (0.37.0). map('float') or map('int') with no default: the first member with no value stops the template
    if (n.t === 'Filter' && n.name === 'map' && (n.args || []).length === 1 && !(n.kwargs || []).length && n.s && n.args[0].s
      && (strArg(n.args[0]) === 'float' || strArg(n.args[0]) === 'int')) {
      add({ id: 'map_default', sev: 'warn', span: n.s, text: T('tpl_trap_map_default', { f: strArg(n.args[0]) }), fix: { label: T('tpl_fix_map_default', { f: strArg(n.args[0]) }), edits: [{ from: n.args[0].s[1], to: n.args[0].s[1], text: ', 0' }] } });
    }
    // 3f (0.37.0). last_changed and last_updated start again when Home Assistant restarts
    if (n.t === 'Getattr' && (n.attr === 'last_changed' || n.attr === 'last_updated') && n.s) {
      add({ id: 'last_changed', sev: 'note', span: n.s, text: T('tpl_trap_last_changed', { a: n.attr }), fix: null });
    }

    // 4. states.light.porch.state: an error while the entity isn't there (at start-up); states('light.porch') isn't
    if (n.t === 'Getattr' && n.s && n.node && n.node.t === 'Getattr' && n.node.node && n.node.node.t === 'Getattr'
      && n.node.node.node && n.node.node.node.t === 'Name' && n.node.node.node.name === 'states') {
      const id = n.node.node.attr + '.' + n.node.attr;
      if (n.attr === 'state') {
        add({ id: 'states_dot', sev: 'warn', span: n.s, text: T('tpl_trap_states_dot', { id }), fix: { label: T('tpl_fix_states_dot', { id }), edits: [{ from: n.s[0], to: n.s[1], text: `states('${id}')` }] } });
      }
    }
    if (n.t === 'Getattr' && n.s && n.node && n.node.t === 'Getattr' && n.node.attr === 'attributes' && n.node.node && n.node.node.t === 'Getattr'
      && n.node.node.node && n.node.node.node.t === 'Getattr' && n.node.node.node.node && n.node.node.node.node.t === 'Name' && n.node.node.node.node.name === 'states') {
      const id = n.node.node.node.attr + '.' + n.node.node.attr;
      add({ id: 'states_dot', sev: 'warn', span: n.s, text: T('tpl_trap_states_dot_attr', { id }), fix: { label: T('tpl_fix_state_attr', { id, attr: n.attr }), edits: [{ from: n.s[0], to: n.s[1], text: `state_attr('${id}', '${n.attr}')` }] } });
    }

    // 5. a filtered list counted, or picked from, before it's made a list: an error
    const gen = (x) => x && x.t === 'Filter' && GENERATORS.has(x.name);
    if (n.t === 'Filter' && (n.name === 'count' || n.name === 'length' || n.name === 'last') && gen(n.node) && n.node.s) {
      add({ id: 'not_a_list', sev: 'error', span: n.s, text: T('tpl_trap_not_a_list', { f: n.name }), fix: { label: T('tpl_fix_not_a_list'), edits: [{ from: n.node.s[1], to: n.node.s[1], text: ' | list' }] } });
    }
    if (n.t === 'Getitem' && gen(n.node) && n.node.s && isConst(n.arg, 'number')) {
      add({ id: 'not_a_list', sev: 'error', span: n.s, text: T('tpl_trap_not_a_list_item'), fix: { label: T('tpl_fix_not_a_list'), edits: [{ from: n.node.s[0], to: n.node.s[0], text: '(' }, { from: n.node.s[1], to: n.node.s[1], text: ' | list)' }] } });
    }

    // 6. every state read: Home Assistant renders it again at most once a minute
    const allStates = (x) => x && x.t === 'Name' && x.name === 'states' && x.ctx === 'load';
    if ((n.t === 'For' && allStates(n.iter)) || (n.t === 'Filter' && allStates(n.node)) || (n.t === 'Call' && n.node && n.node.t === 'Name' && n.node.name === 'expand' && (n.args || []).some(allStates))) {
      add({ id: 'all_states', sev: 'note', span: n.t === 'For' ? n.iter.s : n.s, text: T('tpl_trap_all_states'), fix: null });
    }

    // 7. what this Home Assistant hasn't: a function, filter or test of another name (or a newer Home Assistant)
    if (n.t === 'Call' && n.node && n.node.t === 'Name' && !defined.has(n.node.name) && !RUN_NAMES.has(n.node.name) && !has('globals', n.node.name) && n.s) {
      add({ id: 'unknown', sev: 'error', span: n.node.s || n.s, text: T('tpl_trap_unknown_fn', { name: n.node.name }), fix: null });
    }
    if (n.t === 'Filter' && n.name && !has('filters', n.name) && n.s) add({ id: 'unknown', sev: 'error', span: n.s, text: T('tpl_trap_unknown_filter', { name: n.name }), fix: null });
    if (n.t === 'Test' && n.name && !has('tests', n.name) && n.s) add({ id: 'unknown', sev: 'error', span: n.s, text: T('tpl_trap_unknown_test', { name: n.name }), fix: null });

    // 8. a limited template (a trigger's variables, some integrations' fields) may use only some of them
    if (o.limited) {
      const lim = (kind, name) => env[kind] && env[kind][name] && env[kind][name].limited === false;
      if (n.t === 'Call' && n.node && n.node.t === 'Name' && lim('globals', n.node.name)) add({ id: 'limited', sev: 'error', span: n.s, text: T('tpl_trap_limited', { name: n.node.name }), fix: null });
      if (n.t === 'Filter' && lim('filters', n.name)) add({ id: 'limited', sev: 'error', span: n.s, text: T('tpl_trap_limited', { name: n.name }), fix: null });
      // (0.37.1b5) and a test ("is is_state …"), as Home Assistant's limited environment has them too
      if (n.t === 'Test' && lim('tests', n.name)) add({ id: 'limited', sev: 'error', span: n.s, text: T('tpl_trap_limited', { name: n.name }), fix: null });
      if (n.t === 'Name' && n.ctx === 'load' && n.name === 'states' && lim('globals', 'states')) add({ id: 'limited', sev: 'error', span: n.s, text: T('tpl_trap_limited', { name: 'states' }), fix: null });
    }

    // 9. changing a list or mapping: Home Assistant's templates can't; a namespace's names can be set
    if (n.t === 'Call' && n.node && n.node.t === 'Getattr' && MUTATORS.has(n.node.attr) && n.s) {
      let fix = null;
      // {% do ns.update(c=…) %} → {% set ns.c = … %}
      const tag = tagOf(n.s[0]);
      const kw = n.kwargs || [];
      if (n.node.attr === 'update' && tag && kw.length === 1 && !(n.args || []).length && n.node.node && n.node.node.t === 'Name' && kw[0].value && kw[0].value.s) {
        const inner = src.slice(tag[0], n.s[0]);
        const m = /^\{%-?\s*(do\s+)$/.exec(inner);
        if (m) {
          const from = tag[0] + inner.length - m[1].length;
          fix = { label: T('tpl_fix_ns_set'), edits: [{ from, to: n.s[1], text: `set ${n.node.node.name}.${kw[0].key} = ${src.slice(kw[0].value.s[0], kw[0].value.s[1])}` }] };
        }
      }
      add({ id: 'immutable', sev: 'error', span: n.s, text: T('tpl_trap_immutable', { m: n.node.attr }), fix });
    }

    // 10. an entity it names that isn't in Home Assistant
    if (o.exists && n.t === 'Call' && n.node && n.node.t === 'Name' && ENTITY_FN.has(n.node.name)) {
      const id = strArg((n.args || [])[0]);
      if (id && ENTITY_RE.test(id) && !o.exists(id)) add({ id: 'no_entity', sev: 'warn', span: n.args[0].s || n.s, text: T('tpl_trap_no_entity', { id }), fix: null });
    }
  })(parsed.tree);

  const rank = { error: 0, warn: 1, note: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev] || (a.span ? a.span[0] : 0) - (b.span ? b.span[0] : 0));
}
