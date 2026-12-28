// The sandbox: Explore (0.39.0). One search (seek.js) with many things to find at once: a way to start each automation and
// script, a way past its conditions, and whatever else it is given to look for (a rule broken, two automations pulling one thing
// two ways). Every scenario the search plays is looked at for all of them, so one scenario can answer several, and what is
// found for one is not looked for again. It begins with each thing done by itself, then each entity taken from one state to
// another (the only way to do something to what is already as a config names it), then several things in a row for each piece
// still not reached, done to what that piece reads. What it finds is cut to the fewest steps. What it doesn't find is said
// as that, with how many scenarios were tried: it is a search, not a proof.
import { ENTITY_RE, EXACT_RE, canon } from '../constants.js';
import { sbxCoverage, sbxTries, setKey } from './explore.js';
import { leftBy } from './outcome.js';
import { sbxSeek, sbxSeekOf, seekPlan, seekTrim } from './seek.js';

const DAY = 864e5, AFTER = 60000, RUNS_KEPT = 500;

// what one scenario came to: which automations and scripts something started, which got past their conditions, what they left
// changed, and what the sandbox couldn't tell
export function reachLook(eng) {
  const byId = new Map(eng.log.map((x) => [x.id, x]));
  const setter = (x) => { let c = byId.get(x.cause); for (let k = 0; c && k < 50; k++) { if (c.kind === 'call') return c.key; c = byId.get(c.cause); } return null; };
  const started = new Set(), ran = new Set(), halted = new Set(), unknown = [], own = [], log = [];
  let last = eng.t0 == null ? eng.now : eng.t0, asked = 0;
  eng.log.forEach((e) => {
    if (e.kind === 'state') {
      const by = e.by === 'you' ? null : setter(e);
      // (what the function set: its state, and the attributes that changed with it (outcome.js). A state left as it was is nothing
      // the function left changed, and nothing to hold it to)
      if (by) { last = e.t; own.push(e); }
      log.push(Object.assign({ id: e.id, t: e.t, key: e.key, from: e.from == null ? null : String(e.from), to: String(e.to), you: e.by === 'you', set: !!by }, e.attrs ? { attrs: e.attrs } : {}));
    } else if (e.by === 'you') return;
    else if (e.kind === 'trigger') { started.add(e.key); last = e.t; }
    else if (e.kind === 'run') { started.add(e.key); (e.outcome === 'stopped' ? halted : ran).add(e.key); last = e.t; }
    else if (e.kind === 'call') {
      ran.add(e.key); last = e.t;
      [e.svc, ...(e.ents || [])].forEach((x) => { if (/^script\.[a-z0-9_]+$/.test(String(x))) started.add(x); });
      if (e.unknown) unknown.push({ svc: e.svc, by: e.key });
    } else if (e.kind === 'ask') asked++;
  });
  const left = leftBy(own, (id) => eng.get(id)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const out = {
    states: left.filter((x) => x.state != null).map((x) => ({ id: x.id, state: x.state })),
    // the values it set, of what it turned on and of what it left on alike: [{ id, attrs: { name: value } }]
    attrs: left.filter((x) => Object.keys(x.attrs).length).map((x) => ({ id: x.id, attrs: x.attrs })),
    ran: [...ran].sort(), stopped: [...halted].filter((k) => !ran.has(k)).sort(),
  };
  return { started, ran, out, unknown, asked, loop: !!eng.halted, last, log, sc: null };
}

// what a search is about. targets: the automations and scripts to find a way to start; goals: [{ key, kind, goal(eng) → what
// was found or null, sets: states to try besides, x: what it is }]
export const reachNew = (targets, goals = []) => ({
  tried: 0, ms: 0, singles: null, targets: new Map(targets.map((id) => [id, { id, level: 0, sc: null, conds: new Map() }])),
  goals: goals.map((g) => Object.assign({}, g, { found: null, tried: 0 })), loops: [], unknown: new Map(), asked: 0, runs: [], outcomes: new Map(), byCombo: new Map(), inert: [], orders: null,
});
// how a scenario ended, as one mark: what the function left changed and which of its pieces ran
export const sigOf = (out) => canon([out.states.map((s) => [s.id, s.state]), out.ran, (out.attrs || []).map((a) => [a.id, a.attrs])]);
// one scenario played, taken in: who it reached (and with fewer things done than before), what it found, what it showed
export function reachHarvest(ex, r, o = {}) {
  const eng = r.eng, look = reachLook(eng), acts = r.steps.filter((s) => s.op !== 'advance').length;
  // (fewer things done is better; then fewer steps before the last of them, then less time waited)
  const lastAct = r.steps.reduce((a, s, i) => (s.op !== 'advance' ? i : a), -1);
  const waited = r.steps.slice(0, lastAct + 1).reduce((a, s) => a + (s.op === 'advance' ? s.ms : 0), 0);
  const sc = { steps: r.steps, t0: eng.t0, stop: look.last, lastT: eng.t0 + waited, acts, cost: acts * 1e9 + (lastAct + 1) * 1e6 + Math.min(999999, Math.round(waited / 1000)), out: look.out, reads: [...eng.reads] };
  ex.tried++;
  ex.targets.forEach((t) => {
    const lvl = look.ran.has(t.id) ? 2 : look.started.has(t.id) ? 1 : 0;
    if (lvl > t.level || (lvl && lvl === t.level && sc.cost < t.sc.cost)) { t.level = lvl; t.sc = sc; }
    // started and stopped: which of its conditions said no (one that was true once is not what keeps it from running)
    if (lvl && t.level < 2 && o.cfgOf) sbxCoverage([eng], [{ id: t.id, cfg: o.cfgOf(t.id) }]).forEach((c) => { if (c.kind === 'cond' && /^c\/\d+$/.test(c.path)) { const m = t.conds.get(c.path) || { t: false, f: false }; m.t = m.t || c.t; m.f = m.f || c.f; t.conds.set(c.path, m); } });
  });
  ex.goals.forEach((g) => {
    if (g.found && g.found.acts <= acts) return;
    const hit = g.goal(eng);
    if (hit) g.found = { steps: seekTrim(r.steps, eng.t0, Math.min(eng.now, Math.max(hit.until || hit.t, hit.t) + AFTER)), hit, acts, at: eng.t0 };
  });
  look.sc = sc;
  if (look.loop) { if (!ex.loops.length) ex.loops.push(sc); else if (sc.cost < ex.loops[0].cost) ex.loops[0] = sc; }
  look.unknown.forEach((u) => { if (!ex.unknown.has(u.svc)) ex.unknown.set(u.svc, { svc: u.svc, by: u.by, sc }); });
  if (look.asked) ex.asked++;
  if (ex.runs.length < RUNS_KEPT) ex.runs.push({ t0: eng.t0, end: eng.now, log: look.log });
  if (o.shake) {
    const sig = sigOf(look.out), m = ex.outcomes.get(sig) || { n: 0, sc, out: look.out };
    m.n++; if (sc.cost < m.sc.cost) m.sc = sc;
    ex.outcomes.set(sig, m);
    // the same things set, ending another way: the order or the waits between them made the difference
    const ck = canon(r.steps.filter((s) => s.op === 'set').map((s) => [setKey(s), s.attrs && s.state == null ? canon(s.attrs) : String(s.state)]).sort()), by = ex.byCombo.get(ck) || new Map();
    if (!by.has(sig) || sc.cost < by.get(sig).cost) by.set(sig, sc);
    ex.byCombo.set(ck, by);
  }
  return look;
}
// a scenario as it is shown and kept: its steps up to a minute after the last thing the function did (whole: or after the
// last thing done to it, when that is later: a shake's scenario is all of what it set)
export const reachSteps = (sc, whole) => seekTrim(sc.steps, sc.t0, (whole ? Math.max(sc.stop, sc.lastT) : sc.stop) + AFTER);

// what a search over these configs tries besides what can be done (seek.js), with what a day alone can't come to: another
// day of the week when one is asked for, and sunrise and sunset when the sun is read
export function reachSeekOf(cfgs, tz, real) {
  const of = sbxSeekOf(cfgs, tz), text = JSON.stringify(cfgs || []), sun = (real || {})['sun.sun'];
  if (/"weekday"/.test(text)) of.waits = of.waits.concat([1, 2, 3, 4, 5, 6].map((d) => d * DAY));
  if (sun && /sun\.sun|"sun"/.test(text)) ['next_rising', 'next_setting'].forEach((k) => { const t = Date.parse((sun.attributes || {})[k]); if (isFinite(t)) of.times = of.times.concat([((t - of.midnight(t)) % DAY + DAY) % DAY]); });
  return of;
}

// mk() → a new engine, not started. ex: reachNew(), added to (so looking again goes on from what is known).
// o: { budget: ms, seed, cfgs, tz, real, prefix: steps every scenario begins with, only: one target to look for, stopped(),
//      onProgress(ex), breathe(), seen: what the entities were lately }
export async function sbxReach(mk, ex, o = {}) {
  const began = Date.now(), budget = o.budget || 15000, left = () => until - Date.now();
  let until = began + budget;
  const halt = () => !!(o.stopped && o.stopped()), done = () => halt() || left() <= 0;
  const probe = mk();
  await probe.start();
  const cfgOf = (id) => (probe.items.get(id) || {}).cfg, acts = sbxTries(probe.inputs()).slice(1).map((x) => x.step);
  const of = reachSeekOf(o.cfgs || [...probe.items.values()].map((x) => x.cfg), o.tz, probe.real);
  const base = (more) => Object.assign({}, of, { prefix: o.prefix, breathe: o.breathe, seed: (o.seed || 1) + ex.tried, onProgress: () => { if (o.onProgress) o.onProgress(ex); },
    onRun: (r) => reachHarvest(ex, r, { cfgOf }), stopped: done }, more);
  const never = () => null, open = () => [...ex.targets.values()].filter((t) => t.level < 2 && (!o.only || t.id === o.only));
  const wanted = () => open().length || ex.goals.some((g) => !g.found);
  // 1. each thing by itself, and a day with nothing done (once: looking again doesn't do these again)
  // They are what everything else builds on, so they are all done however long that takes (until it is stopped), and the
  // rest still gets half the time it was given
  if (!ex.singles || !ex.singles.all) {
    const r = await sbxSeek(mk, never, base({ random: false, max: 400, budget: 15 * 60000, stopped: halt }));
    ex.singles = { all: r.all, n: acts.length + 1 };
    until = Math.max(until, Date.now() + budget / 2);
  }
  // 2. from one state to another: what is already as a config names it can only be come to from something else. The ones that
  // end where it is now first, then with the waits the configs name between
  if (wanted() && !done()) {
    const sets = new Map();
    acts.forEach((s) => { if (s.op === 'set' && s.state != null && !s.attrs) { if (!sets.has(s.id)) sets.set(s.id, []); sets.get(s.id).push(s); } });
    const now = (id) => String((probe.get(id) || {}).state), flips = [], waits = [1000, ...of.waits.filter((w) => w < DAY).slice(0, 2).map((w) => w + 1000)];
    waits.forEach((w, wi) => [true, false].forEach((back) => sets.forEach((l, id) => l.forEach((a) => l.forEach((b) => {
      if (a === b || (String(b.state) === now(id)) !== back || (wi && !back)) return;
      flips.push([a, { wait: w }, b]);
    })))));
    if (flips.length) await sbxSeek(mk, never, base({ singles: false, random: false, plans: flips, max: flips.length, budget: Math.max(1000, left() * 0.4), stopped: () => done() || !wanted() }));
  }
  // 3. each piece still not reached: several things in a row, done to what it reads (and what it found is cut down)
  const reads = (id) => { const text = JSON.stringify(cfgOf(id) || {}), ids = new Set((text.match(ENTITY_RE) || [])), loose = /"(event|device|mqtt|webhook|tag|conversation|calendar|homeassistant)"/.test(text); return (s) => (s.op === 'set' ? ids.has(s.id) : loose); };
  for (const t of open()) {
    if (done()) break;
    const only = reads(t.id), n = acts.filter(only).length;
    if (!n) continue;
    const goal = (eng) => { const l = reachLook(eng); return l.ran.has(t.id) ? { t: l.last, until: l.last } : null; };
    const r = await sbxSeek(mk, goal, base({ only, singles: false, max: 150, budget: Math.max(1500, left() / (open().length + 1)), shrink: 1500 }));
    t.tried = (t.tried || 0) + r.tried;
  }
  // 4. what it was given to find, each with what it is about
  for (const g of ex.goals) {
    if (done() || g.found) continue;
    const r = await sbxSeek(mk, g.goal, base({ sets: g.sets, singles: false, max: 300, budget: Math.max(1500, left() / (ex.goals.filter((x) => !x.found).length + 1)), shrink: 1500 }));
    g.tried += r.tried;
    if (r.found && (!g.found || r.found.steps.length <= g.found.steps.length)) g.found = { steps: r.found.steps, hit: r.found.hit, acts: r.found.steps.filter((s) => s.op !== 'advance').length, at: r.found.eng.t0 };
  }
  // 5. and with the time that is left, anything at all
  if (wanted() && !done()) await sbxSeek(mk, never, base({ singles: false, max: 2000, budget: left(), stopped: () => done() || !wanted() }));
  // a way found by chance is cut down too: played again without each thing, kept when it still reaches the same
  for (const t of ex.targets.values()) {
    if (halt() || !t.sc || t.sc.acts < 2 || t.sc.cut) continue;
    const lvl = t.level, goal = (eng) => { const l = reachLook(eng); return (lvl === 2 ? l.ran : l.started).has(t.id) ? { t: l.last, until: l.last } : null; };
    await sbxSeek(mk, goal, base({ singles: false, random: false, plans: [seekPlan(reachSteps(t.sc))], bare: true, max: 40, budget: 2500, shrink: 1500, stopped: halt }));
    if (t.sc) t.sc.cut = true;
  }
  ex.ms += Date.now() - began;
  return ex;
}

// a shake (shake.js): its scenarios played and taken in like any other, and gathered by how they ended. o.ids: what was
// shaken (setKey). Each of those is then tried for whether it made any difference: a few of the scenarios that set it are played again
// without it, and it is said to have made none only when every one of them ended as before
export async function sbxShakeRun(mk, ex, plans, o = {}) {
  const began = Date.now(), probe = mk();
  await probe.start();
  const cfgOf = (id) => (probe.items.get(id) || {}).cfg, before = ex.tried, sigs = [];
  const of = Object.assign({}, reachSeekOf(o.cfgs || [...probe.items.values()].map((x) => x.cfg), o.tz, probe.real), { prefix: o.prefix, breathe: o.breathe, singles: false, random: false, stopped: o.stopped });
  await sbxSeek(mk, () => null, Object.assign({}, of, { plans, max: plans.length, budget: o.budget || 60000,
    onProgress: () => { if (o.onProgress) o.onProgress(ex); }, onRun: (r) => { sigs.push(sigOf(reachHarvest(ex, r, { cfgOf, shake: !o.plain }).out)); } }));
  const played = ex.tried - before;
  if (o.ids && played >= plans.length) {
    const inert = [];
    for (const id of o.ids) {
      const with1 = plans.map((p, i) => ({ p, i })).filter((x) => x.p.some((s) => s.op === 'set' && setKey(s) === id)), pick = with1.filter((x, j) => j % Math.max(1, Math.floor(with1.length / 6)) === 0).slice(0, 6), got = [];
      if (pick.length < 3) continue;
      await sbxSeek(mk, () => null, Object.assign({}, of, { plans: pick.map((x) => x.p.filter((s) => !(s.op === 'set' && setKey(s) === id))), max: pick.length, budget: 15000, onRun: (r) => { got.push(sigOf(reachHarvest(ex, r, { cfgOf }).out)); } }));
      if (got.length === pick.length && got.every((g, j) => g === sigs[pick[j].i])) inert.push(id);
    }
    ex.inert = inert;
    // the same things set, ending two ways: each such pair of scenarios is cut down, one thing at a time left out of both,
    // for as long as the two still end differently. What is left is what the order, or the time between, decides
    const until = Date.now() + (o.reduce || 20000), halt = () => Date.now() > until || (o.stopped && o.stopped());
    const play = async (sc, id) => { let got = null; await sbxSeek(mk, () => null, Object.assign({}, of, { plans: [seekPlan(sc.steps.filter((s) => !(s.op === 'set' && setKey(s) === id)))], bare: true, max: 1, budget: 10000, onRun: (r) => { const l = reachHarvest(ex, r, { cfgOf }); got = { sig: sigOf(l.out), sc: l.sc }; } })); return got; };
    const cands = [...ex.byCombo].filter(([, m]) => m.size > 1).map(([ck, m]) => ({ ids: [...new Set(JSON.parse(ck).map((s) => s[0]))], two: [...m.values()].sort((a, b) => a.cost - b.cost).slice(0, 2) })).sort((a, b) => a.ids.length - b.ids.length);
    const found = new Map();
    for (const c of cands.slice(0, 12)) {
      if (halt()) break;
      let [a, b] = c.two, ids = c.ids.slice();
      for (const id of c.ids) {
        if (halt() || ids.length < 2) break;
        const A = await play(a, id), B = A && await play(b, id);
        if (A && B && A.sig !== B.sig) { a = A.sc; b = B.sc; ids = ids.filter((x) => x !== id); }
      }
      const k = ids.slice().sort().join('|');
      if (!found.has(k) && ![...found.values()].some((f) => f.ids.every((x) => ids.includes(x)))) found.set(k, { ids, a, b });
    }
    ex.orders = { list: [...found.values()], of: cands.length };
  }
  ex.ms += Date.now() - began;
  return played;
}

// what a search came to, as it is shown: each scenario worth keeping once, with what it reaches
export function reachResult(ex) {
  const scs = new Map(), add = (sc, what, whole) => { const steps = reachSteps(sc, whole), k = canon(steps), s = scs.get(k) || { key: k, steps, out: sc.out, at: sc.t0, reads: sc.reads || [], covers: [] }; if (what) s.covers.push(what); scs.set(k, s); return s; };
  const pieces = [...ex.targets.values()].map((t) => {
    const s = t.sc ? add(t.sc, t.level === 2 ? t.id : null) : null;
    return { id: t.id, level: t.level, key: s ? s.key : null, tried: ex.tried, never: [...t.conds].filter(([, m]) => m.f && !m.t).map(([p]) => +p.slice(2)) };
  });
  // the same things set, ending two ways: the smallest such sets only (a bigger one that has a smaller one in it says nothing new)
  // (what was set and made no difference to how any combination ended is left out of them: it isn't what decided)
  const combos = [...ex.byCombo].map(([ck, m]) => ({ sets: JSON.parse(ck), m })), inert = new Set(ex.inert);
  const ord = combos.filter((c) => c.m.size > 1).map((c) => ({ sets: [...new Set(c.sets.filter((s) => !inert.has(s[0])).map((x) => x.join('=')))], m: c.m })).sort((a, b) => a.sets.length - b.sets.length), least = [];
  ord.forEach((o) => { if (!least.some((k) => k.sets.every((s) => o.sets.includes(s)))) least.push(o); });
  return {
    tried: ex.tried, ms: ex.ms, singles: ex.singles, pieces,
    scenarios: [...scs.values()].filter((s) => s.covers.length),
    all: scs,
    goals: ex.goals.map((g) => ({ key: g.key, kind: g.kind, x: g.x, found: g.found, tried: g.tried })),
    loops: ex.loops.map((sc) => add(sc, null)), unknown: [...ex.unknown.values()].map((u) => ({ svc: u.svc, by: u.by, key: add(u.sc, null).key })), asked: ex.asked,
    outcomes: [...ex.outcomes.values()].sort((a, b) => b.n - a.n).map((m) => ({ n: m.n, out: m.out, key: add(m.sc, null, true).key })),
    orders: ex.orders ? ex.orders.list.map((f) => [f.a, f.b].map((sc) => ({ key: add(sc, null, true).key, out: sc.out }))) : least.map(({ m }) => [...m.values()].sort((a, b) => a.cost - b.cost).slice(0, 2).map((sc) => ({ key: add(sc, null, true).key, out: sc.out }))),
    ordersIn: ex.orders ? Math.max(0, ex.orders.of - ex.orders.list.length) : ord.length - least.length, inert: [...inert],
  };
}
// (0.39.0b11) the scenarios in the order they are worth keeping, where a function has saved checks already: first the fewest that
// between them run what none of those checks runs, each with which pieces it adds; then the others, which add none. pieces: the
// function's own; had: a Set of those its checks run. → [{ s, adds }]
export function reachFirst(scenarios, pieces, had) {
  const left = scenarios.slice(), out = [], open = new Set(pieces.filter((k) => !had.has(k) && scenarios.some((s) => s.out.ran.includes(k))));
  while (open.size) {
    const best = left.map((s) => ({ s, adds: [...open].filter((k) => s.out.ran.includes(k)) })).reduce((a, b) => (b.adds.length > a.adds.length ? b : a));
    best.adds.forEach((k) => open.delete(k));
    left.splice(left.indexOf(best.s), 1);
    out.push(best);
  }
  return out.concat(left.map((s) => ({ s, adds: [] })));
}
// the things a search can do, by itself (what the screen says it will try)
export const reachActs = (ins) => sbxTries(ins).slice(1).map((x) => x.step);
