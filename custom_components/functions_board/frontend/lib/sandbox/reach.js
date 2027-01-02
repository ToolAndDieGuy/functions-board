// The sandbox: Explore (0.39.0). One search (seek.js) with many things to find at once: a way to start each automation and
// script, a way past its conditions, and whatever else it is given to look for (a rule broken, two automations pulling one thing
// two ways). Every scenario the search plays is looked at for all of them, so one scenario can answer several, and what is
// found for one is not looked for again. It begins with each thing done by itself, then each entity taken from one state to
// another (the only way to do something to what is already as a config names it), then several things in a row for each piece
// still not reached, done to what that piece reads. What it finds is cut to the fewest steps. What it doesn't find is said
// as that, with how many scenarios were tried: it is a search, not a proof.
import { ENTITY_RE, EXACT_RE, canon, toList } from '../constants.js';
import { runStep, sbxCoverage, sbxTries, setKey } from './explore.js';
import { durMs, numWhole, sbxOtherOf, sbxStep, sbxTplStates, tzParts, WD } from './values.js';
import { didBy, endOf, endStates, heldIn, leftBy, wholeSig } from './outcome.js';
import { evidenceComplete, evidenceReason, runEvidence } from './known.js';
import { vagueRead } from './engine_vague.js';
import { hearRule, newTally, tally } from './judge.js';
import { sbxGoing } from './rules.js';
import { sbxSeek, sbxSeekOf, seekPlan, seekTrim } from './seek.js';

const DAY = 864e5, AFTER = 60000, RUNS_KEPT = 500, LOOKED = 60, MIXED = 60, SIDE = 6;

// what one scenario came to: which automations and scripts something started, which got past their conditions, what they left
// changed, and what the sandbox couldn't tell
export function reachLook(eng) {
  const byId = new Map(eng.log.map((x) => [x.id, x]));
  const setter = (x) => { let c = byId.get(x.cause); for (let k = 0; c && k < 50; k++) { if (c.kind === 'call') return c.key; c = byId.get(c.cause); } return null; };
  const started = new Map(), ran = new Map(), halted = new Set(), unknown = [], own = [], log = [], put = (m, k, e) => { if (!m.has(k)) m.set(k, { line: e.id, t: e.t }); };
  const going = sbxGoing(eng);
  let last = eng.t0 == null ? eng.now : eng.t0, asked = 0;
  eng.log.forEach((e) => {
    if (e.kind === 'state') {
      const by = e.by === 'you' ? null : setter(e);
      // (what the function set: its state, and the attributes that changed with it (outcome.js). A state left as it was is nothing
      // the function left changed, and nothing to hold it to)
      if (by) { last = e.t; own.push(e); }
      log.push(Object.assign({ id: e.id, t: e.t, key: e.key, from: e.from == null ? null : String(e.from), to: String(e.to), you: e.by === 'you', set: !!by }, e.attrs ? { attrs: e.attrs } : {}));
    } else if (e.by === 'you') return;
    else if (e.kind === 'trigger') { put(started, e.key, e); last = e.t; }
    else if (e.kind === 'run') { put(started, e.key, e); if (e.outcome === 'stopped') halted.add(e.key); else put(ran, e.key, e); last = e.t; }
    else if (e.kind === 'call') {
      put(ran, e.key, e); last = e.t;
      [e.svc, ...(e.ents || [])].forEach((x) => { if (/^script\.[a-z0-9_]+$/.test(String(x))) put(started, x, e); });
      if (e.unknown) unknown.push({ svc: e.svc, by: e.key });
    // (after 0.39.0b16) one that is at a wait is past its conditions, though it has done nothing yet and may go on for days
    } else if (e.kind === 'wait') { put(ran, e.key, e); last = e.t; } else if (e.kind === 'ask') asked++;
  });
  // (0.39.0b16: what of it isn't known here is nothing to hold it to: engine_vague.js)
  const left = leftBy(own, (id) => eng.shown(id)).sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => ({ id: x.id, state: eng.isVague(x.id, '') ? null : x.state, attrs: Object.fromEntries(Object.entries(x.attrs).filter(([k]) => !eng.isVague(x.id, k))) }));
  const out = {
    states: left.filter((x) => x.state != null).map((x) => ({ id: x.id, state: x.state })),
    // the values it set, of what it turned on and of what it left on alike: [{ id, attrs: { name: value } }]
    attrs: left.filter((x) => Object.keys(x.attrs).length).map((x) => ({ id: x.id, attrs: x.attrs })),
    ran: [...ran.keys()].sort(),
    // (0.39.0b12) what a check can expect of each, as a check is held to it: one that did something and was then stopped was offered as one
    // that runs to the end, which the check, played again on just the same, called false
    ends: [...new Set([...ran.keys(), ...halted])].sort().map((id) => endOf(id, eng.log, going)).filter(Boolean).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0)),
  };
  // (that it was stopped as a loop is the log's to say: `halted` is so only until the next thing is done to it)
  // Explore answers prompts with a placeholder. Only a captured answer can settle a check.
  const evidence = runEvidence(eng, { asked: asked ? eng.log.find((e) => e.kind === 'ask').text || '?' : null, name: eng.o.name });
  out.evidence = evidence;
  if (!evidenceComplete(evidence)) out.uncertain = evidenceReason(evidence, eng.o.name);
  return { started, ran, out, unknown, asked, evidence, loop: !!eng.halted || eng.log.some((e) => e.gap === 'halted'), last, log, sc: null };
}

// how far one piece got in it for certain: 2 it ran, 1 it was started, 0 neither, and when. (0.39.0b16) A run went by what isn't known from some line of its log on:
// what is written before that happened all the same. It was held against the whole of it, so an automation that sets a thermostat, whose temperature
// nobody here can know then, was never said to have been started
export function reachedBy(look, id) {
  const { sure } = look.evidence, at = (m) => { const e = m.get(id); return e && (!sure || e.line <= sure.line) ? e : null; }, r = at(look.ran), s = r || at(look.started);
  return { level: r ? 2 : s ? 1 : 0, t: s ? s.t : null };
}

// what a search is about. targets: the automations and scripts to find a way to start; goals: [{ key, kind, goal(eng) → what
// was found or null, sets: states to try besides, x: what it is }]. Of a rule, told: how it fared in all the scenarios (judge.js tally)
export const reachNew = (targets, goals = []) => ({
  tried: 0, ms: 0, singles: null, targets: new Map(targets.map((id) => [id, { id, level: 0, sc: null, conds: new Map() }])),
  goals: goals.map((g) => Object.assign({}, g, { found: null, tried: 0 }, g.kind === 'rule' ? { told: newTally() } : {})), loops: [], incomplete: new Map(), unknown: new Map(), asked: 0, runs: [], outcomes: new Map(), byCombo: new Map(), inert: [], orders: null, idle: new Map(), base: '[]',
});
// how a scenario ended, as one mark: what the function left changed and which of its pieces ran
export const sigOf = (out) => canon([out.states.map((s) => [s.id, s.state]), out.ran, (out.attrs || []).map((a) => [a.id, a.attrs])]);
// one scenario played, taken in: who it reached (and with fewer things done than before), what it found, what it showed
export function reachHarvest(ex, r, o = {}) {
  const eng = r.eng, look = reachLook(eng), acts = r.steps.filter((s) => s.op !== 'advance').length;
  // (fewer things done is better; then fewer steps before the last of them, then less time waited)
  const lastAct = r.steps.reduce((a, s, i) => (s.op !== 'advance' ? i : a), -1);
  const waited = r.steps.slice(0, lastAct + 1).reduce((a, s) => a + (s.op === 'advance' ? s.ms : 0), 0);
  const sc = { steps: r.steps, t0: eng.t0, stop: look.last, lastT: eng.t0 + waited, acts, cost: (acts + (o.inner && r.steps.some((s) => s.op === 'run' && o.inner.has(s.id)) ? 20 : 0)) * 1e9 + (lastAct + 1) * 1e6 + Math.min(999999, Math.round(waited / 1000)), out: look.out, reads: eng.hangsOn, did: didBy(eng, sbxGoing(eng)), end: endStates(eng), held: heldIn(eng), ms: eng.now - eng.t0, sure: look.evidence.sure };
  ex.tried++;
  look.sc = sc;
  if (look.loop) { if (!ex.loops.length) ex.loops.push(sc); else if (sc.cost < ex.loops[0].cost) ex.loops[0] = sc; }
  look.unknown.forEach((u) => { if (!ex.unknown.has(u.svc)) ex.unknown.set(u.svc, { svc: u.svc, by: u.by, sc }); });
  if (look.asked) ex.asked++;
  if (ex.runs.length < RUNS_KEPT) ex.runs.push({ t0: eng.t0, end: eng.now, log: look.log, evidence: look.evidence, vague: eng.wasVague.size ? vagueRead(eng.wasVague) : null });
  // (each rule is asked of every scenario, also of one that couldn't be followed: "no way found to break it" is only as much as was looked at)
  const told = new Map(ex.goals.filter((g) => g.told).map((g) => [g, hearRule(eng, g.x, { evidence: look.evidence })]));
  told.forEach((x, g) => tally(g.told, x));
  // One admission point for positive evidence. Keep an inspectable example per reason. (Of one that can't be gone by to its end, who got where
  // before that is known; any other way there is the better one)
  const whole = evidenceComplete(look.evidence);
  ex.targets.forEach((t) => {
    const { level: lvl, t: at } = reachedBy(look, t.id), cost = sc.cost + (whole ? 0 : 1e15);
    if (lvl > t.level || (lvl && lvl === t.level && cost < t.cost)) { t.level = lvl; t.sc = sc; t.cost = cost; t.at = at; }
  });
  if (!whole) {
    const why = look.out.uncertain, prev = ex.incomplete.get(why);
    if (!prev || sc.cost < prev.cost) ex.incomplete.set(why, sc);
    return look;
  }
  ex.targets.forEach((t) => {
    const lvl = reachedBy(look, t.id).level;
    // started and stopped: which of its conditions said no (one that was true once is not what keeps it from running)
    if (lvl && t.level < 2 && o.cfgOf) sbxCoverage([eng], [{ id: t.id, cfg: o.cfgOf(t.id) }]).forEach((c) => { if (c.kind === 'cond' && /^condition\/\d+$/.test(c.path)) { const m = t.conds.get(c.path) || { t: false, f: false }; m.t = m.t || c.t; m.f = m.f || c.f; t.conds.set(c.path, m); } });
  });
  ex.goals.forEach((g) => {
    if (g.found && g.found.acts <= acts) return;
    const hit = g.goal(eng, told.get(g));
    if (hit) g.found = { steps: seekTrim(r.steps, eng.t0, Math.min(eng.now, Math.max(hit.until || hit.t, hit.t) + AFTER)), hit, acts, at: eng.t0 };
  });
  if (o.shake) {
    const sig = sigOf(look.out), m = ex.outcomes.get(sig) || { n: 0, sc, out: look.out, span: new Map() };
    m.n++; spanOf(m.span, sc); if (sc.cost < m.sc.cost) m.sc = sc;
    ex.outcomes.set(sig, m);
    // the same things set, ending another way: the order or the waits between them made the difference
    const ck = canon(r.steps.filter((s) => s.op === 'set').map((s) => [setKey(s), s.attrs && s.state == null ? canon(s.attrs) : String(s.state)]).sort()), by = ex.byCombo.get(ck) || new Map();
    if (!by.has(sig) || sc.cost < by.get(sig).cost) by.set(sig, sc);
    ex.byCombo.set(ck, by);
  }
  return look;
}
// (after 0.39.0b13) scenarios that end alike are one line, told by one of them; what each has of its own is for how long. For each thing and
// state the least and the most, and in which scenario: span: Map(how long they took → { n: how many, first, by: Map(→ { k, id, attr, state, lo, hi }) }),
// since only those that took as long can be held beside each other
function spanOf(span, sc) {
  const g = span.get(sc.ms) || { n: 0, first: null, by: new Map() }, ms = (k, v) => { const h = sc.held[k]; return (h && h.in[v] && h.in[v].ms) || 0; };
  Object.entries(sc.held).forEach(([k, h]) => Object.keys(h.in).forEach((v) => {
    // (new here: those before had it for no time)
    if (v !== h.was && !g.by.has(k + '|' + v)) { const x = { ms: g.first ? 0 : ms(k, v), sc: g.first || sc }; g.by.set(k + '|' + v, { k, id: h.id, attr: h.attr, state: v, own: false, lo: x, hi: x }); }
    if (h.own && v !== h.was) g.by.get(k + '|' + v).own = true;
  }));
  g.by.forEach((q) => { const x = { ms: ms(q.k, q.state), sc }; if (x.ms < q.lo.ms) q.lo = x; if (x.ms > q.hi.ms) q.hi = x; });
  g.first = g.first || sc; g.n++;
  span.set(sc.ms, g);
}
// the thing whose time varies the most among them, a state before a value of it → { id, attr, state, lo, hi, n: how many took as long, far: the scenario
// furthest from the one they are told by, more: that is the longest }, or null: they all took as long as each other
function widest(m) {
  const g = m.span.get(m.sc.ms), far = (q) => q.hi.ms - q.lo.ms, q = g && [...g.by.values()].filter((x) => x.own && far(x) >= 1000).sort((a, b) => !!a.attr - !!b.attr || far(b) - far(a))[0];
  if (!q) return null;
  const h = m.sc.held[q.k], mine = (h && h.in[q.state] && h.in[q.state].ms) || 0, more = q.hi.ms - mine >= mine - q.lo.ms;
  return { id: q.id, attr: q.attr, state: q.state, lo: q.lo.ms, hi: q.hi.ms, n: g.n, far: (more ? q.hi : q.lo).sc, more };
}
// (0.39.0b16) searches that are nothing to each other go side by side, SIDE of them: each spends its time waiting for the bench, and over a phone's connection most of it. One
// after another they took all the time there was on a big function, and what came last wasn't looked for. What they come to is taken in in the order of the list, whichever
// was over first, so it is what one by one gives. one(x, i, take) → a promise of what it came to: take(f), for what a run tells, done in its turn; over(x, what, i): in its turn too
export async function abreast(list, one, over = () => {}) {
  const held = list.map(() => []), ends = new Map();
  let at = 0, next = 0, failed = null;
  const turn = () => { for (; at < list.length; at++) { held[at].splice(0).forEach((f) => f()); if (!ends.has(at)) return; over(list[at], ends.get(at), at); } };
  const lane = async () => { while (next < list.length && !failed) { const i = next++; try { ends.set(i, await one(list[i], i, (f) => { held[i].push(f); turn(); })); turn(); } catch (e) { failed = failed || { e }; } } };
  await Promise.all(Array.from({ length: Math.min(SIDE, list.length) }, lane));
  if (failed) throw failed.e;
}
const actsOf = (steps) => canon(steps.filter((s) => s.op !== 'advance'));
// what goes on with nothing done (but what every scenario begins with), for as long as each scenario found took: what they are told
// beside. A day of it is played already where each thing was done by itself; any other length is played here
async function reachIdle(mk, ex, base, halt) {
  ex.base = actsOf(base.prefix || []);
  const before = (base.prefix || []).reduce((n, s) => n + (s.op === 'advance' ? s.ms : 0), 0);
  const times = new Set([Math.max(DAY, before + 36e5), ...[...ex.targets.values()].filter((t) => t.sc).map((t) => t.sc.ms), ...[...ex.outcomes.values()].sort((a, b) => b.n - a.n).slice(0, 8).map((m) => m.sc.ms)]);
  await abreast([...times].filter((ms) => !ex.idle.has(ms)), async (ms, k, take) => {
    if (!halt()) await sbxSeek(mk, () => null, Object.assign({}, base, { singles: false, random: false, plans: [ms > DAY && ms - before > 36e5 ? [{ wait: ms - before - 36e5 }] : []], max: 1, budget: 5000, stopped: halt, onRun: (r) => take(() => idleOf(ex, r.eng)) }));
  });
}
const idleOf = (ex, eng) => { const { out } = reachLook(eng); if (evidenceComplete(out.evidence)) ex.idle.set(eng.now - eng.t0, { out, at: eng.t0, did: didBy(eng, sbxGoing(eng)), end: endStates(eng), held: heldIn(eng), ms: eng.now - eng.t0 }); };
// a scenario as it is shown and kept: its steps up to a minute after the last thing the function did (whole: or after the
// last thing done to it, when that is later: a shake's scenario is all of what it set)
// (after 0.39.0b14) ... or all of it, where something the function sets, in it or in a day with nothing done, isn't as it began at the end: how
// long it is so is only shown by playing that long (a lamp said to be on for a day was shown for fifteen hours)
const lasts = (sc, idle) => Object.entries(sc.held || {}).some(([k, h]) => h.lasting && (h.own || !!((idle && idle.held[k]) || {}).own));
// (0.39.0b16, found by the generated pairs) ... and at least until each thing the function sets last changed, whoever it was: a lamp the function
// turned off, and a hand turned on again two minutes later, is said to be off for two minutes
const till = (sc, idle) => Object.entries(sc.held || {}).reduce((t, [k, h]) => (h.own || ((idle && idle.held[k]) || {}).own ? Math.max(t, h.last || 0) : t), sc.stop);
export const reachSteps = (sc, whole, idle) => seekTrim(sc.steps, sc.t0, lasts(sc, idle) ? sc.t0 + sc.ms : Math.max(till(sc, idle), whole ? sc.lastT : 0) + AFTER);

// what a search over these configs tries besides what can be done (seek.js), with what a day alone can't come to: another
// day of the week when one is asked for, and sunrise and sunset when the sun is read
export function reachSeekOf(cfgs, tz, real) {
  const of = sbxSeekOf(cfgs, tz), text = JSON.stringify(cfgs || []), sun = (real || {})['sun.sun'];
  if (/"weekday"/.test(text)) of.waits = of.waits.concat([1, 2, 3, 4, 5, 6].map((d) => d * DAY));
  if (sun && /sun\.sun|"sun"/.test(text)) ['next_rising', 'next_setting'].forEach((k) => { const t = Date.parse((sun.attributes || {})[k]); if (isFinite(t)) of.times = of.times.concat([((t - of.midnight(t)) % DAY + DAY) % DAY]); });
  return of;
}

const innerOf = (eng) => new Set((eng.inputs().runs || []).filter((x) => x.inner).map((x) => x.id));
// (0.39.0b12) what a piece's conditions ask for, done first: the steps that make each so, as far as a config says it outright. An
// automation with four conditions is not come to by chance. get(id) → an entity as it is; when: { now, tz }
export function reachNeeds(cfg, get, when = null) {
  const sets = new Map(), wait = [];
  const set = (id, v, attr) => { if (typeof id === 'string' && EXACT_RE.test(id) && v != null && !/\{[{%]/.test(String(v)) && !sets.has(id + '|' + (attr || ''))) sets.set(id + '|' + (attr || ''), attr ? { op: 'set', id, state: null, attrs: { [attr]: v } } : { op: 'set', id, state: String(v) }); };
  // (0.39.0b13: a limit that is an entity's is that entity's number)
  const limit = (x) => (typeof x === 'string' && EXACT_RE.test(x) ? numWhole((get(x) || {}).state) : numWhole(x));
  const walk = (c, no) => {
    if (typeof c === 'string') { if (!no) sbxTplStates(c).forEach(([id, v]) => set(id, v)); return; }
    if (!c || typeof c !== 'object' || c.enabled === false) return;
    const type = c.condition || (c.and ? 'and' : c.or ? 'or' : c.not ? 'not' : ''), subs = toList(c.conditions != null ? c.conditions : c[type]);
    if (type === 'and') subs.forEach((x) => walk(x, no));
    else if (type === 'or') { if (subs.length) walk(subs[0], no); }
    else if (type === 'not') subs.forEach((x) => walk(x, !no));
    else if (type === 'state') toList(c.entity_id).forEach((id) => { const v = toList(c.state).map(String); set(id, !no ? v[0] : v.includes(String((get(id) || {}).state)) && !c.attribute ? sbxOtherOf(get(id), v[0]) : null, c.attribute); });
    else if (type === 'numeric_state' && !no) toList(c.entity_id).forEach((id) => { const a = limit(c.above), b = limit(c.below), A = a != null, B = b != null; set(id, A && B ? (a + b) / 2 : A ? sbxStep(a, true) : B ? sbxStep(b, false) : null, c.attribute); });
    else if (type === 'template' && !no) sbxTplStates(c.value_template).forEach(([id, v]) => set(id, v));
    else if (type === 'time' && !no) { const m = /^(\d{1,2}):(\d{2})/.exec(String(c.after || '')); if (m) wait.push({ wait: (+m[1] * 60 + +m[2] + 1) * 60000, clock: true });
      const days = toList(c.weekday), wd = when && days.length ? tzParts(when.now, when.tz).wd : -1, k = wd < 0 ? 0 : [0, 1, 2, 3, 4, 5, 6].find((d) => days.includes(WD[(wd + d) % 7]));
      if (k) wait.unshift({ wait: k * DAY }); }
  };
  toList(cfg && (cfg.conditions != null ? cfg.conditions : cfg.condition)).forEach((c) => walk(c, false));
  return [...wait, ...sets.values()];
}
// (0.39.0b12) who starts a script: each piece whose actions call it, with what has to be so on the way there (its own conditions, the
// branch the call is in, the conditions before it). items: Map id → { id, cfg } → [{ id, cfg: the caller's, with all of that as its conditions }]
export function reachCallers(id, items) {
  const out = [], re = new RegExp(id.replace('.', '\\.') + '(?![a-z0-9_])');
  const walk = (list, conds, by) => {
    let so = conds;
    toList(list).forEach((a) => {
      if (typeof a === 'string') { so = so.concat([a]); return; }
      if (!a || typeof a !== 'object' || a.enabled === false) return;
      if (typeof a.condition === 'string' || a.and || a.or || a.not) { so = so.concat([a]); return; }
      if (!re.test(JSON.stringify(a))) return;
      if (a.if) { walk(a.then, so.concat(toList(a.if)), by); walk(a.else, so.concat([{ condition: 'not', conditions: toList(a.if) }]), by); return; }
      if (a.choose) { toList(a.choose).forEach((o) => { if (o) walk(o.sequence, so.concat(toList(o.conditions)), by); }); walk(a.default, so, by); return; }
      if (a.repeat) { walk(a.repeat.sequence, so.concat(toList(a.repeat.while)), by); return; }
      if (a.parallel) { toList(a.parallel).forEach((b) => walk(b && b.sequence !== undefined ? b.sequence : b, so, by)); return; }
      if (a.sequence) { walk(a.sequence, so, by); return; }
      out.push({ id: by.id, cfg: { triggers: by.cfg.triggers != null ? by.cfg.triggers : by.cfg.trigger, conditions: so } });
    });
  };
  items.forEach((it) => { if (it.id !== id && it.cfg && re.test(JSON.stringify(it.cfg))) walk(it.cfg.actions != null ? it.cfg.actions : it.cfg.action != null ? it.cfg.action : it.cfg.sequence, toList(it.cfg.conditions != null ? it.cfg.conditions : it.cfg.condition), it); });
  return out;
}
// the scenarios to look for one piece with, before any made up: what its conditions ask for, then each thing that could start it, from
// another state than that, and for as long as a trigger wants it so
export function reachPlans(cfg, acts, get, when = null) {
  const needs = reachNeeds(cfg, get, when), held = toList(cfg && (cfg.triggers != null ? cfg.triggers : cfg.trigger)).map((t) => durMs(t && t.for)).filter((ms) => ms > 0), gap = { wait: 1000 }, hold = held.length ? [{ wait: Math.max(...held) + 1000 }] : [];
  // (a number is come to from the other value named for it, on the other side of what is looked at; anything else from its other state)
  const flip = (a) => {
    if (a.op !== 'set' || a.state == null || a.attrs) return [];
    const n = String(a.state) !== '' && isFinite(Number(a.state)) ? acts.find((b) => b.op === 'set' && b.id === a.id && b.state !== a.state) : null, v = n ? n.state : sbxOtherOf(get(a.id), String(a.state));
    return v == null ? [] : [Object.assign({}, a, { state: v }), gap];
  };
  const done = new Set(needs.map((s) => (s.op === 'set' ? setKey(s) : '')));
  // what its triggers name comes first
  const trig = JSON.stringify((cfg && (cfg.triggers != null ? cfg.triggers : cfg.trigger)) || []), first = (a) => (a.op !== 'set' || trig.includes(a.id) ? 0 : 1);
  const each = acts.slice().sort((a, b) => first(a) - first(b)).filter((a) => !(a.op === 'set' && done.has(setKey(a)) && needs.some((s) => s.op === 'set' && setKey(s) === setKey(a) && String(s.state) !== String(a.state))));
  return [...(needs.length ? [needs] : []), ...each.map((a) => [...needs.filter((s) => s.op !== 'set' || setKey(s) !== setKey(a)), gap, ...flip(a), a, ...hold])];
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
  // (scripts something here calls: run by hand they are reached too, and any other way there is the better one)
  const inner = innerOf(probe);
  const base = (more) => Object.assign({}, of, { probe, prefix: o.prefix, breathe: o.breathe, seed: (o.seed || 1) + ex.tried, onProgress: () => { if (o.onProgress) o.onProgress(ex); },
    onRun: (r) => reachHarvest(ex, r, { cfgOf, inner }), stopped: done }, more);
  const goalOf = (t, lvl) => (eng) => { const l = reachLook(eng), h = reachedBy(l, t.id), until = evidenceComplete(l.evidence) ? l.last : h.t; return h.level >= lvl ? { t: until, until } : null; };
  const never = () => null, open = () => [...ex.targets.values()].filter((t) => t.level < 2 && (!o.only || t.id === o.only));
  const wanted = () => open().length || ex.goals.some((g) => !g.found);
  // 1. each thing by itself, and a day with nothing done (once: looking again goes on from where it was)
  // They are what everything else builds on, so they have most of the time. (0.39.0b12) They had all the time they took: on a function
  // full of templates, from a phone, that was many minutes with nothing to see. What isn't done in the time is said, and gone on with
  if (!ex.singles || !ex.singles.all) {
    const from = ex.singles ? ex.singles.done : 0;
    ex.singles = { all: false, n: acts.length + 1, done: from };
    const r = await sbxSeek(mk, never, base({ random: false, max: 400, from, budget: budget * 0.7, stopped: halt, onRun: (x) => { if (!ex.singles.done) idleOf(ex, x.eng); ex.singles.done++; reachHarvest(ex, x, { cfgOf, inner }); } }));
    ex.singles = { all: r.all, n: acts.length + 1, done: r.done };
  }
  // 2. from one state to another: what is already as a config names it can only be come to from something else. The ones that
  // end where it is now first, then with the waits the configs name between
  if (wanted() && !done()) {
    const sets = new Map();
    acts.forEach((s) => { if (s.op === 'set' && s.state != null && !s.attrs) { if (!sets.has(s.id)) sets.set(s.id, []); sets.get(s.id).push(s); } });
    const now = (id) => String((probe.shown(id) || {}).state), flips = [], waits = [1000, ...of.waits.filter((w) => w < DAY).slice(0, 2).map((w) => w + 1000)];
    waits.forEach((w, wi) => [true, false].forEach((back) => sets.forEach((l, id) => l.forEach((a) => l.forEach((b) => {
      if (a === b || (String(b.state) === now(id)) !== back || (wi && !back)) return;
      flips.push([a, { wait: w }, b]);
    })))));
    if (flips.length) await sbxSeek(mk, never, base({ singles: false, random: false, plans: flips, max: flips.length, budget: Math.max(1000, left() * 0.4), stopped: () => done() || !wanted() }));
  }
  // 3. each piece still not reached: several things in a row, done to what it reads (and what it found is cut down)
  const reads = (id) => { const text = JSON.stringify(cfgOf(id) || {}), ids = new Set((text.match(ENTITY_RE) || [])), loose = /"(event|device|mqtt|webhook|tag|conversation|calendar|homeassistant)"/.test(text); return (s) => (s.op === 'set' ? ids.has(s.id) : loose); };
  // (looked: so many scenarios were played for it alone, in one go or in several. Until then "no way found" would only say that the time ran
  // out. After 0.39.2: it was twenty, and where Home Assistant answered slowly a piece was called stuck that the fortieth found a way for.
  // none: nothing that starts it or that it asks about can be done here at all, so there was nothing to look with)
  // of n searches side by side the i-th: its share of the time that is left (as many again go on beside it), so many scenarios on their way at once, and chances of its own
  const share = (i, n) => ({ budget: Math.max(1500, left() / (Math.ceil((n - i) / SIDE) + 1)), shrink: 1500, wide: Math.max(SIDE, Math.ceil(24 / n)), seed: seed0 + i });
  const seed0 = (o.seed || 1) + ex.tried, still = ex.singles.all ? open() : [];
  await abreast(still, async (t, i, take) => {
    // (a script goes by what its callers go by, two calls up)
    const by = reachCallers(t.id, probe.items), up = by.concat(by.filter((c) => c.id.startsWith('script.')).flatMap((c) => reachCallers(c.id, probe.items).map((d) => ({ id: d.id, cfg: { triggers: d.cfg.triggers, conditions: d.cfg.conditions.concat(c.cfg.conditions) } }))));
    const all = [reads(t.id), ...up.map((c) => reads(c.id))], only = (s) => all.some((f) => f(s)), n = acts.filter(only).length;
    t.none = !n;
    if (!n || done()) return null;
    const r = await sbxSeek(mk, goalOf(t, 2), base({ only, singles: false, plans: (up.length ? up : [{ id: t.id, cfg: cfgOf(t.id) }]).flatMap((c) => reachPlans(c.cfg, acts.filter(reads(c.id)), (id) => probe.shown(id), { now: probe.now, tz: o.tz })), max: 150, onRun: (x) => take(() => reachHarvest(ex, x, { cfgOf, inner })), ...share(i, still.length) }));
    return r.tried;
  }, (t, tried) => { if (tried) { t.tried = (t.tried || 0) + tried; if (t.tried >= LOOKED) t.looked = true; } });
  // 4. what it was given to find, each with what it is about
  const goals = ex.goals.filter((g) => !g.found);
  await abreast(goals, async (g, i, take) => {
    if (done()) return null;
    return sbxSeek(mk, (eng) => { const hit = g.goal(eng); return hit && evidenceComplete(reachLook(eng).evidence) ? hit : null; }, base({ sets: g.sets, singles: false, max: 300, onRun: (x) => take(() => reachHarvest(ex, x, { cfgOf, inner })), ...share(i, goals.length) }));
  }, (g, r) => {
    if (!r) return;
    g.tried += r.tried;
    if (r.found && (!g.found || r.found.steps.length <= g.found.steps.length)) g.found = { steps: r.found.steps, hit: r.found.hit, acts: r.found.steps.filter((s) => s.op !== 'advance').length, at: r.found.eng.t0 };
  });
  // 5. and with the time that is left, anything at all
  if (wanted() && !done()) await sbxSeek(mk, never, base({ singles: false, max: 2000, budget: left(), stopped: () => done() || !wanted() }));
  // (0.39.0b13) and some more though all is found: the rules it seems to keep (suggest.js) are read from what these show, and one that a
  // single scenario shows isn't offered. They came from the scenarios made up while a piece was still looked for; once every
  // piece was found by the first few, there was nothing to read them from, and none was offered
  const few = MIXED - (ex.tried - ex.singles.done);
  if (few > 0 && ex.singles.all && !o.only && !halt()) await sbxSeek(mk, never, base({ singles: false, max: few, budget: Math.max(1500, Math.min(5000, left())), stopped: halt }));
  // (a script that something here calls, and no scenario got there: run by itself, so that what it does is seen)
  const byHand = (probe.inputs().runs || []).filter((x) => x.inner && open().some((t) => t.id === x.id));
  if (byHand.length && !halt()) await sbxSeek(mk, never, base({ singles: false, random: false, plans: byHand.map((x) => [runStep(x)]), max: byHand.length, budget: 3000, stopped: halt }));
  // a way found by chance is cut down too: played again without each thing, kept when it still reaches the same
  const trim = Date.now() + Math.max(3000, budget * 0.3);
  const long = [...ex.targets.values()].filter((t) => t.sc && t.sc.acts > 1 && !t.sc.cut).map((t) => ({ t, goal: goalOf(t, t.level), plan: seekPlan(reachSteps(t.sc)) }));
  await abreast(long, async ({ goal, plan }, i, take) => {
    if (halt() || Date.now() > trim) return false;
    await sbxSeek(mk, goal, base({ singles: false, random: false, plans: [plan], bare: true, max: 40, budget: 2500, shrink: 1500, stopped: halt, onRun: (x) => take(() => reachHarvest(ex, x, { cfgOf, inner })) }));
    return true;
  }, ({ t }, cut) => { if (cut && t.sc) t.sc.cut = true; });
  // (found only in one that can't be gone by to its end: as much of it as can be, where that has the piece in it, is a scenario to keep)
  const part = [...ex.targets.values()].filter((t) => t.sc && t.sc.out.uncertain && t.at < t.sc.sure.t).map((t) => seekPlan(seekTrim(t.sc.steps, t.sc.t0, Math.min(t.at + AFTER, t.sc.sure.t - 1))));
  if (part.length && !halt()) await sbxSeek(mk, never, base({ singles: false, random: false, plans: part, bare: true, short: true, max: part.length, budget: 3000, stopped: halt }));
  await reachIdle(mk, ex, base({}), halt);
  ex.ms += Date.now() - began;
  return ex;
}

// a shake (shake.js): its scenarios played and taken in like any other, and gathered by how they ended. o.ids: what was
// shaken (setKey). Each of those is then tried for whether it made any difference: a few of the scenarios that set it are played again
// without it, and it is said to have made none only when every one of them ended as before
// (after 0.39.0b13: and went as before: what decided only how long the lamp was on was said to make no difference)
const allOf = (look) => !evidenceComplete(look.evidence) ? null : sigOf(look.out) + wholeSig(look.sc);
export async function sbxShakeRun(mk, ex, plans, o = {}) {
  const began = Date.now(), probe = mk();
  await probe.start();
  const cfgOf = (id) => (probe.items.get(id) || {}).cfg, before = ex.tried, sigs = [], inner = innerOf(probe);
  const of = Object.assign({}, reachSeekOf(o.cfgs || [...probe.items.values()].map((x) => x.cfg), o.tz, probe.real), { probe, prefix: o.prefix, breathe: o.breathe, singles: false, random: false, stopped: o.stopped });
  await sbxSeek(mk, () => null, Object.assign({}, of, { plans, max: plans.length, budget: o.budget || 60000,
    onProgress: () => { if (o.onProgress) o.onProgress(ex); }, onRun: (r) => { sigs.push(allOf(reachHarvest(ex, r, { cfgOf, shake: !o.plain }))); } }));
  const played = ex.tried - before;
  if (o.ids && played >= plans.length) {
    const inert = [];
    await abreast(o.ids, async (id, n, take) => {
      const with1 = plans.map((p, i) => ({ p, i })).filter((x) => x.p.some((s) => s.op === 'set' && setKey(s) === id)), pick = with1.filter((x, j) => j % Math.max(1, Math.floor(with1.length / 6)) === 0).slice(0, 6), got = [];
      if (pick.length < 3) return false;
      await sbxSeek(mk, () => null, Object.assign({}, of, { plans: pick.map((x) => x.p.filter((s) => !(s.op === 'set' && setKey(s) === id))), max: pick.length, budget: 15000, onRun: (r) => take(() => { got.push(allOf(reachHarvest(ex, r, { cfgOf, inner }))); }) }));
      return () => got.length === pick.length && got.every((g, j) => g != null && g === sigs[pick[j].i]);
    }, (id, same) => { if (same && same()) inert.push(id); });
    ex.inert = inert;
    // the same things set, ending two ways: each such pair of scenarios is cut down, one thing at a time left out of both,
    // for as long as the two still end differently. What is left is what the order, or the time between, decides
    const until = Date.now() + (o.reduce || 20000), halt = () => Date.now() > until || (o.stopped && o.stopped());
    const play = async (sc, id) => { let got = null; await sbxSeek(mk, () => null, Object.assign({}, of, { plans: [seekPlan(sc.steps.filter((s) => !(s.op === 'set' && setKey(s) === id)))], bare: true, max: 1, budget: 10000, onRun: (r) => { const l = reachHarvest(ex, r, { cfgOf, inner }); if (evidenceComplete(l.evidence)) got = { sig: sigOf(l.out), sc: l.sc }; } })); return got; };
    const cands = [...ex.byCombo].filter(([, m]) => m.size > 1).map(([ck, m]) => ({ ids: [...new Set(JSON.parse(ck).map((s) => s[0]))], two: [...m.values()].sort((a, b) => a.cost - b.cost).slice(0, 2) })).sort((a, b) => a.ids.length - b.ids.length);
    const found = new Map();
    for (const c of cands.slice(0, 12)) {
      if (halt()) break;
      let [a, b] = c.two, ids = c.ids.slice();
      for (const id of c.ids) {
        if (halt() || ids.length < 2) break;
        const [A, B] = await Promise.all([play(a, id), play(b, id)]);
        if (A && B && A.sig !== B.sig) { a = A.sc; b = B.sc; ids = ids.filter((x) => x !== id); }
      }
      const k = ids.slice().sort().join('|');
      if (!found.has(k) && ![...found.values()].some((f) => f.ids.every((x) => ids.includes(x)))) found.set(k, { ids, a, b });
    }
    ex.orders = { list: [...found.values()], of: cands.length };
  }
  if (!o.plain) await reachIdle(mk, ex, of, () => !!(o.stopped && o.stopped()));
  ex.ms += Date.now() - began;
  return played;
}

// what a search came to, as it is shown: each scenario worth keeping once, with what it reaches
export function reachResult(ex) {
  const scs = new Map(), add = (sc, what, whole) => { const steps = sc.out.uncertain ? sc.steps : reachSteps(sc, whole, ex.idle.get(sc.ms)), k = canon(steps), s = scs.get(k) || { key: k, steps, out: sc.out, at: sc.t0, reads: sc.reads || [], covers: [], did: sc.did, end: sc.end, held: sc.held, ms: sc.ms, idle: ex.idle.get(sc.ms) || null, none: actsOf(sc.steps) === ex.base }; if (what) s.covers.push(what); scs.set(k, s); return s; };
  const pieces = [...ex.targets.values()].map((t) => {
    const s = t.sc ? add(t.sc, t.level === 2 ? t.id : null) : null;
    return { id: t.id, level: t.level, looked: !!t.looked, none: !!t.none, key: s ? s.key : null, tried: ex.tried, never: [...t.conds].filter(([, m]) => m.f && !m.t).map(([p]) => +p.split('/')[1]) };
  });
  // the same things set, ending two ways: the smallest such sets only (a bigger one that has a smaller one in it says nothing new)
  // (what was set and made no difference to how any combination ended is left out of them: it isn't what decided)
  const combos = [...ex.byCombo].map(([ck, m]) => ({ sets: JSON.parse(ck), m })), inert = new Set(ex.inert);
  const ord = combos.filter((c) => c.m.size > 1).map((c) => ({ sets: [...new Set(c.sets.filter((s) => !inert.has(s[0])).map((x) => x.join('=')))], m: c.m })).sort((a, b) => a.sets.length - b.sets.length), least = [];
  ord.forEach((o) => { if (!least.some((k) => k.sets.every((s) => o.sets.includes(s)))) least.push(o); });
  return {
    tried: ex.tried, ms: ex.ms, singles: ex.singles, pieces,
    // (what goes on with nothing done, over the shortest time played: a day)
    idle: [...ex.idle.values()].sort((a, b) => a.ms - b.ms)[0] || null,
    scenarios: [...scs.values()].filter((s) => s.covers.length && !s.out.uncertain),
    all: scs,
    goals: ex.goals.map((g) => ({ key: g.key, kind: g.kind, x: g.x, found: g.found, tried: g.tried, told: g.told || null })),
    incomplete: [...ex.incomplete.values()].map((sc) => add(sc, null)),
    loops: ex.loops.map((sc) => add(sc, null)), unknown: [...ex.unknown.values()].map((u) => ({ svc: u.svc, by: u.by, key: add(u.sc, null).key })), asked: ex.asked,
    outcomes: [...ex.outcomes.values()].sort((a, b) => b.n - a.n).map((m) => { const w = widest(m); return { n: m.n, out: m.out, key: add(m.sc, null, true).key, wide: w && Object.assign({}, w, { far: add(w.far, null, true).key }) }; }),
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
