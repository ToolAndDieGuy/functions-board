// The sandbox: shaking a function (0.39.0). Everything it reads that was seen to change lately is a variable, with the states it
// was seen in. A combination gives each a state; it is come to from the home as it is now by setting each one that differs, in
// an order and with waits between that are drawn from a seed, so the same shake is the same again. Every combination is tried
// when there are few enough; otherwise enough of them that every two states of every two variables meet at least once, and
// then more drawn at random. What it tried of the whole is always said: this is a search, never a proof.
import { SBX_PRESS } from '../constants.js';
import { setKey, setStep } from './explore.js';
import { attrStr } from './values.js';

const known = (s) => s != null && s !== '' && s !== 'unknown' && s !== 'unavailable';
const isNum = (s) => known(s) && isFinite(Number(s));

// hist: Home Assistant's history ({ entity: [{ s, a }] }, oldest first); ins: what the sandbox could set (engine.inputs()): states,
// and attributes something goes by → { vars: [{ id, attr, vals: [states], made: those of them nobody saw, changes: how often it
// changed, numeric }] for what changed, the most changed first, left: the names (setKey) of what else did }. A number takes the values
// its configs name that lie in what it was (0.39.0b11: said to be named, not seen, where it never was just that), with its least and
// most; anything else the states it was most in
export function shakeVars(hist, ins, o = {}) {
  const maxVals = o.vals || 5, maxVars = o.vars || 14, out = [];
  ((ins && ins.ents) || []).forEach((x) => {
    let A = {};
    // (a row without attributes has those of the one before)
    const rows = ((hist || {})[x.id] || []).map((r) => { if (r == null) return null; if (r.a && typeof r.a === 'object') A = r.a; const v = x.attr ? attrStr(A[x.attr]) : r.s != null ? r.s : r.state; return v == null ? null : String(v); }).filter(known);
    let changes = 0;
    const count = new Map();
    rows.forEach((s, i) => { count.set(s, (count.get(s) || 0) + 1); if (i && s !== rows[i - 1]) changes++; });
    // (0.39.0b12) one that didn't change in that time, and that the configs name in other states: what is rarely another (away, a holiday,
    // summer) is what nobody has seen mixed with the rest. It comes after what did change
    if (count.size < 2) {
      if (!o.named || x.id.startsWith('timer.')) return;  // (a timer moves by the clock: it isn't put in a state)
      const was = [...count.keys()], names = x.vals.map((v) => String(v.v)).filter((v) => known(v) && !v.startsWith(SBX_PRESS)), all = [...new Set([...was, ...names])].slice(0, maxVals);
      if (all.length > 1) out.push(Object.assign({ id: x.id }, x.attr ? { attr: x.attr } : {}, { vals: all, made: all.filter((v) => !was.includes(v)), changes: 0, numeric: all.every(isNum) }));
      return;
    }
    const numeric = [...count.keys()].filter(isNum).length > count.size / 2;
    let vals;
    if (numeric) {
      const nums = [...count.keys()].filter(isNum).map(Number), lo = Math.min(...nums), hi = Math.max(...nums);
      const named = x.vals.map((v) => v.v).filter((v) => isNum(v) && Number(v) >= lo && Number(v) <= hi);
      vals = [...new Set([String(lo), ...named, String(hi)])];
      if (vals.length > maxVals) vals = [vals[0], ...vals.slice(1, -1).slice(0, maxVals - 2), vals[vals.length - 1]];
    } else vals = [...count].sort((a, b) => b[1] - a[1]).slice(0, maxVals).map(([s]) => s);
    const seen = numeric ? new Set([...count.keys()].filter(isNum).map(Number)) : null;
    if (vals.length > 1) out.push(Object.assign({ id: x.id }, x.attr ? { attr: x.attr } : {}, { vals, made: seen ? vals.filter((v) => !seen.has(Number(v))) : [], changes, numeric }));
  });
  out.sort((a, b) => b.changes - a.changes || setKey(a).localeCompare(setKey(b)));
  return { vars: out.slice(0, maxVars), left: out.slice(maxVars).map(setKey) };
}
// how many combinations there are (a number past what can be counted exactly is Infinity)
export const shakeTotal = (vars) => { const n = vars.reduce((a, v) => a * v.vals.length, 1); return n > Number.MAX_SAFE_INTEGER ? Infinity : n; };
// the combinations to try, each [index of each variable's state]: { total, combos, whole: every one is here, pairs: every
// two states of every two variables meet in one of them }
export function shakeCombos(vars, max, rnd) {
  const total = shakeTotal(vars), n = vars.length, combos = [], seen = new Set();
  const push = (c) => { const k = c.join(); if (seen.has(k)) return false; seen.add(k); combos.push(c); return true; };
  if (!n) return { total: 0, combos, whole: true, pairs: true };
  if (total <= max) {
    for (let i = 0; i < total; i++) { const c = []; let r = i; for (let v = n - 1; v >= 0; v--) { const m = vars[v].vals.length; c[v] = r % m; r = Math.floor(r / m); } push(c); }
    return { total, combos, whole: true, pairs: true };
  }
  // every pair of states of every pair of variables, covered greedily: each new one takes in as many still missing as it can
  const need = new Set(), key = (i, a, j, b) => i + ':' + a + '|' + j + ':' + b;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let a = 0; a < vars[i].vals.length; a++) for (let b = 0; b < vars[j].vals.length; b++) need.add(key(i, a, j, b));
  const pick = (l) => l[Math.floor(rnd() * l.length)];
  while (need.size && combos.length < max) {
    const [p, q] = pick([...need].slice(0, 50)).split('|').map((x) => x.split(':').map(Number)), c = new Array(n).fill(-1);
    c[p[0]] = p[1]; c[q[0]] = q[1];
    const order = [...Array(n).keys()].filter((i) => c[i] < 0).sort(() => rnd() - 0.5);
    order.forEach((i) => {
      let best = [0], gain = -1;
      for (let a = 0; a < vars[i].vals.length; a++) {
        let g = 0;
        for (let j = 0; j < n; j++) if (c[j] >= 0 && j !== i && need.has(i < j ? key(i, a, j, c[j]) : key(j, c[j], i, a))) g++;
        if (g > gain) { gain = g; best = [a]; } else if (g === gain) best.push(a);
      }
      c[i] = pick(best);
    });
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) need.delete(key(i, c[i], j, c[j]));
    push(c);
  }
  const pairs = !need.size;
  for (let k = 0; combos.length < max && k < max * 4; k++) push(vars.map((v) => Math.floor(rnd() * v.vals.length)));
  return { total, combos, whole: false, pairs };
}
// a combination as a scenario for the search (seek.js): each variable that isn't in its state already is set to it, in an order
// and with waits drawn from rnd. now(id, attr) → what it is at the start; waits: lengths of time the configs name (ms)
export function shakePlan(vars, combo, now, rnd, waits = []) {
  const sets = vars.map((v, i) => ({ v, to: v.vals[combo[i]] })).filter((x) => String(now(x.v.id, x.v.attr)) !== String(x.to)).map((x) => setStep(x.v, x.to));
  for (let i = sets.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [sets[i], sets[j]] = [sets[j], sets[i]]; }
  const gaps = [0, 0, 1000, 1000, ...waits.slice(0, 4).map((w) => w + 1000)], plan = [];
  sets.forEach((s, i) => { if (i) { const x = rnd(), w = x < 0.2 ? 'next' : gaps[Math.floor(rnd() * gaps.length)]; if (w) plan.push({ wait: w }); } plan.push(s); });
  return plan;
}
// every scenario of a shake: each combination once, then again in other orders while there is room → { plans, of: which
// combination each is of, now: the combinations that are how things are already (nothing is set for one) }
export function shakePlans(vars, combos, now, rnd, waits, max) {
  const plans = [], of = [], as = new Set(), seen = new Set();
  for (let round = 0, added = 1; round < 4 && added && plans.length < max; round++) {
    added = 0;
    for (let i = 0; i < combos.length && plans.length < max; i++) {
      const p = shakePlan(vars, combos[i], now, rnd, waits), k = JSON.stringify(p);
      if (!p.length) { as.add(i); continue; }
      if (seen.has(k)) continue;
      seen.add(k); plans.push(p); of.push(i); added++;
    }
  }
  return { plans, of, now: [...as] };
}
// (0.39.0b11) what a shake came to: of what there was to try, what was played (played: how many of its scenarios, in their order; it
// may have been stopped). → { seqs: scenarios played, combos: how many combinations they were of, with the one that is how things are
// already, total, whole: that is every one, pairs: every two states of every two variables met in one of them, orders: the most ways
// one combination was gone through }. Counted from what was played: a round of the search is no order of every combination
export function shakeCover(vars, combos, pl, played) {
  const n = new Map(), met = new Set(), total = shakeTotal(vars);
  pl.of.slice(0, played).forEach((i) => n.set(i, (n.get(i) || 0) + 1));
  const did = [...new Set([...n.keys(), ...pl.now])];
  did.forEach((i) => { const c = combos[i]; for (let a = 0; a < c.length; a++) for (let b = a + 1; b < c.length; b++) met.add(`${a}:${c[a]}|${b}:${c[b]}`); });
  let want = 0;
  for (let a = 0; a < vars.length; a++) for (let b = a + 1; b < vars.length; b++) want += vars[a].vals.length * vars[b].vals.length;
  return { seqs: Math.min(played, pl.plans.length), combos: did.length, total, whole: did.length === total, pairs: met.size === want, orders: Math.max(0, ...n.values()) };
}
