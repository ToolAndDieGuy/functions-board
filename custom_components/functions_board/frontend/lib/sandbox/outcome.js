// The sandbox: what a run did (0.39.0b11), told in one place for everyone who asks: Compare (did the two versions do the same?),
// Explore and Shake it (how did a scenario end?), and what is offered to be expected when a check is saved. Each had an idea of its
// own, and all three passed over the same thing: a light turned on at 40 and one turned on at 220 were both just "on".
//  - What is done to an entity is its state and what of its attributes changed with it, together.
//  - Not every attribute says something of that: its name, its picture and how it was set up don't, nor does a time that only
//    says when; and one that goes because the state did (a light's brightness as it turns off) is no more than that state. Nor is
//    one that only says the state again (a closed cover's position of 0, how much of a running timer is left): kept with a check,
//    "ends closed", "position ends 0" and "is closed ends true" are one thing said three times. (0.39.0b12) Only where the state
//    leaves no other value: a blind at 45 % is "open" too, so 100 beside "open" says something, and so does a setpoint of 0 beside "off".
//  - A scenario is told by what goes differently in it than with nothing done (outcomeDiff): a function does most of what it does on
//    any day, and listed in full, ten scenarios read alike.
//  - (0.39.0b12) What came of an automation's or a script's runs (runsOf): one account of when each was taken on and how each ended, for
//    a check's "runs", a rule's count, what Explore and the sandbox offer to expect, and the comparison with the recorder.
import { EXACT_RE, canon } from '../constants.js';
import { ATTR_SETUP, ATTR_SKIP } from './values.js';

const IDLE = new Set([...ATTR_SKIP, ...ATTR_SETUP, 'finishes_at', 'last_triggered', 'next_event', 'is_closed', 'remaining', 'last_transition']);
// (an attribute → the state in which it can only be 0)
const AGAIN = { brightness: 'off', percentage: 'off', current_position: 'closed' };
const again = (state, k, v) => v === 0 && AGAIN[k] === state;
// whether an attribute says something beside this state
export const tells = (state, k, v) => !IDLE.has(k) && !again(state, k, v);
// an entry of the log as what was done to its entity: { state, moved: another state than before, attrs: { name: value } }, or null
// where nothing was
export function effectOf(e) {
  if (!e || e.kind !== 'state' || !EXACT_RE.test(e.key || '')) return null;
  const moved = String(e.from) !== String(e.to), attrs = Object.fromEntries(Object.entries(e.attrs || {}).filter(([k, v]) => tells(String(e.to), k, v) && !(moved && v == null)));
  return moved || (e.from != null && Object.keys(attrs).length) ? { state: String(e.to), moved, attrs } : null;
}
// ... as one text: two that are the same did the same
export const effectSig = (f) => f.state + (Object.keys(f.attrs).length ? ' ' + canon(f.attrs) : '');
// what of these entries is left at the end, by entity: [{ id, state: as it ended (null: its state was left as it was), attrs: { name:
// value }, of those it changed }]. entries: the log's that count (the function's own, not what was set by hand); get(id) → it now
export function leftBy(entries, get) {
  const by = new Map();
  entries.forEach((e) => {
    const f = /^(automation|script)\./.test(e.key || '') ? null : effectOf(e);
    if (!f) return;
    const q = by.get(e.key) || { moved: false, attrs: new Set() };
    q.moved = q.moved || f.moved; Object.keys(f.attrs).forEach((a) => q.attrs.add(a));
    by.set(e.key, q);
  });
  return [...by].map(([id, q]) => { const v = get(id) || {}, A = v.attributes || {}; return { id, state: q.moved ? String(v.state) : null, attrs: Object.fromEntries([...q.attrs].filter((a) => A[a] != null && tells(String(v.state), a, A[a])).map((a) => [a, A[a]])) }; })
    .filter((x) => x.state != null || Object.keys(x.attrs).length);
}

// (0.39.0b12) what came of one automation's or script's runs. log: the sandbox's; going: those that aren't over (sbxGoing) →
//   { began: [{ t }] each run that was taken on, by when it was: its conditions let it, and its mode. One waiting its turn is taken on (Home
//       Assistant counts it from then on), and so is one that a stop step, an error or a restart ended on its way: what it did by then
//       was done. One restarted before its first step did nothing, and isn't,
//     over: those of them that ended, still: those that didn't, ends: how each run that ended did, in order (finished, stopped, error,
//       cancelled; one its conditions stopped at the start among them), finished, stopped: how many }
export function runsOf(id, log, going = []) {
  const all = log.filter((e) => e.kind === 'run' && e.key === id), still = going.filter((g) => g.key === id), n = (how) => all.filter((e) => e.outcome === how).length;
  const over = all.filter((e) => e.started != null && (e.outcome !== 'cancelled' || e.acted));
  return { began: over.map((e) => ({ t: e.started })).concat(still.map((g) => ({ t: g.t }))).sort((p, q) => p.t - q.t), over, still, ends: all.map((e) => e.outcome), finished: n('finished'), stopped: n('stopped') };
}
// (0.39.0b13) one that was taken on and stopped on its way, for a check it fails: { part: it was, did: the first thing it had done, { svc,
// ents } or null }. "Its conditions stopped it", which is said of one that never began, read as though nothing had happened
export function cutOf(id, log, going) {
  const cut = runsOf(id, log, going).over.find((e) => e.outcome === 'stopped'), call = cut && log.find((e) => e.kind === 'call' && e.key === id && e.t >= cut.started);
  return cut ? { part: true, did: call ? { svc: call.svc, ents: call.ents || [] } : null } : null;
}
// ... as what a check can expect of it, by the same account, so that what is offered of a run is true of it: it ran to the end, or it was
// stopped before; null: neither can be said (still going, ended in an error, cancelled)
export function endOf(id, log, going) {
  const r = runsOf(id, log, going);
  return r.finished ? { k: 'ran', id } : r.stopped && !r.still.length ? { k: 'stopped', id } : null;
}

// what each automation and script did in a run, in the order they began: [{ id, t: when it first did (null: not known), n: how many times,
//   sets: [{ id, path: the states it went through, from the one before, attrs: { name: value } as last set }] }]
export function didBy(eng, going = []) {
  const byId = new Map(eng.log.map((x) => [x.id, x])), by = new Map();
  const at = (k, t) => { if (!by.has(k)) by.set(k, { id: k, t, sets: new Map() }); return by.get(k); };
  const caller = (e) => { let c = byId.get(e.cause); for (let k = 0; c && k < 50; k++) { if (c.kind === 'call') return c.key; c = byId.get(c.cause); } return null; };
  eng.log.forEach((e) => {
    if (e.by === 'you') return;
    if (e.kind === 'call' || (e.kind === 'run' && e.outcome !== 'stopped')) { at(e.key, e.started != null ? e.started : e.t); return; }
    const f = e.kind === 'state' && !/^(automation|script)\./.test(e.key || '') ? effectOf(e) : null, k = f && caller(e);
    if (!k) return;
    const sets = at(k, e.t).sets, q = sets.get(e.key) || { id: e.key, path: [], attrs: {} };
    if (f.moved) { if (!q.path.length) q.path.push(e.from == null ? null : String(e.from)); q.path.push(f.state); }
    Object.assign(q.attrs, f.attrs);
    sets.set(e.key, q);
  });
  return [...by.values()].filter((d) => /^(automation|script)\./.test(d.id)).map((d) => { const b = runsOf(d.id, eng.log, going).began; return { id: d.id, t: b.length ? b[0].t : d.t, n: Math.max(1, b.length), sets: [...d.sets.values()] }; }).sort((p, q) => p.t - q.t);
}
// everything a run touched, as it was at its end: { id: { state, attrs } }
export const endStates = (eng) => Object.fromEntries([...new Set(eng.log.filter((e) => e.kind === 'state' && EXACT_RE.test(e.key || '')).map((e) => e.key))].map((id) => { const v = eng.get(id) || {}; return [id, { state: String(v.state), attrs: v.attributes || {} }]; }));
// one run beside another of the same length (idle: with nothing done), each { out: { states, attrs }, did, end }. real: the states both
// began from → { more, fewer: the pieces that only the one, or only the other, ran, times: [{ id, n, was }] those run another number of
// times, ends: [{ id, attr: of an attribute, state, was (null: it had none), idle: whether the function changes it with nothing done too,
// by: what it was in between, of one that ends as it began }] }
export function outcomeDiff(a, idle, real = {}) {
  const at = (r, id) => r.end[id] || (real[id] ? { state: String(real[id].state), attrs: real[id].attributes || {} } : { state: '', attrs: {} });
  const A = new Map(a.did.map((d) => [d.id, d.n])), B = new Map(idle.did.map((d) => [d.id, d.n])), changes = new Set(idle.out.states.map((s) => s.id));
  const ids = [...new Set([...a.out.states, ...idle.out.states].map((s) => s.id))], moved = ids.filter((id) => at(a, id).state !== at(idle, id).state);
  // (what it changed and put back, where the other never touches it: a light that came on and went off again did something)
  const back = ids.filter((id) => !changes.has(id) && !moved.includes(id)).map((id) => ({ id, state: at(a, id).state, was: at(a, id).state, idle: false, by: a.did.flatMap((d) => d.sets.filter((s) => s.id === id).flatMap((s) => s.path)).find((v) => v != null && v !== at(a, id).state) })).filter((x) => x.by != null);
  // (an attribute the function set in either is held beside the other's as a state is)
  const names = new Map(), own = new Map(idle.out.attrs.map((x) => [x.id, x.attrs]));
  [...a.out.attrs, ...idle.out.attrs].forEach((x) => names.set(x.id, new Set([...(names.get(x.id) || []), ...Object.keys(x.attrs)])));
  const attrs = [...names].flatMap(([id, l]) => {
    const p = at(a, id), q = at(idle, id);
    return [...l].filter((k) => p.attrs[k] != null && tells(p.state, k, p.attrs[k]) && canon(p.attrs[k]) !== canon(q.attrs[k] == null ? null : q.attrs[k]))
      .map((k) => ({ id, attr: k, state: p.attrs[k], was: q.attrs[k] == null ? null : q.attrs[k], idle: k in (own.get(id) || {}) }));
  });
  return {
    more: [...A.keys()].filter((k) => !B.has(k)), fewer: [...B.keys()].filter((k) => !A.has(k)),
    times: [...A].filter(([k, n]) => B.has(k) && B.get(k) !== n).map(([id, n]) => ({ id, n, was: B.get(id) })),
    ends: moved.map((id) => ({ id, state: at(a, id).state, was: at(idle, id).state, idle: changes.has(id) })).concat(back, attrs),
  };
}
