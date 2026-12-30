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
import { ATTR_SETUP, ATTR_SKIP, attrStr } from './values.js';

const IDLE = new Set([...ATTR_SKIP, ...ATTR_SETUP, 'finishes_at', 'last_triggered', 'next_event', 'is_closed', 'remaining', 'last_transition']);
// (an attribute → the state in which it can only be 0)
const AGAIN = { brightness: 'off', percentage: 'off', current_position: 'closed' };
const again = (state, k, v) => v === 0 && AGAIN[k] === state;
// whether an attribute says something beside this state
export const tells = (state, k, v) => !IDLE.has(k) && !again(state, k, v);
// (after 0.39.0b15) a light tells one color in many ways, and all of them change together: the one people read says it (its white, where it has
// one; else red, green and blue), and the others say it again. A home's own light says the same as one here now, so both are read so.
// (0.39.0b16, an outside audit, D) That is how an effect is SHOWN, and it was also how two were held to be the same: with red, green and blue first,
// a light all on its white channel and one all on its colors were both "white", and Compare said that nothing differs. The way that tells the most
// is the one shown (with two whites, with one, then the colors alone), and whether two are the same goes by all of it (`all`, effectSig)
const SAME = ['rgbww_color', 'rgbw_color', 'rgb_color', 'hs_color', 'xy_color', 'color_mode'];
const once = (a) => { const by = a.color_temp_kelvin != null ? 'color_temp_kelvin' : SAME.find((k) => a[k] != null); return by && by !== 'color_mode' ? Object.fromEntries(Object.entries(a).filter(([k]) => k === by || !(SAME.includes(k) || k === 'color_temp_kelvin' || k === 'color_temp'))) : a; };
// an entry of the log as what was done to its entity: { state, moved: another state than before, attrs: { name: value } as they are shown,
// all: every one of them that says something }, or null where nothing was
export function effectOf(e) {
  if (!e || e.kind !== 'state' || !EXACT_RE.test(e.key || '')) return null;
  const moved = String(e.from) !== String(e.to), all = Object.fromEntries(Object.entries(e.attrs || {}).filter(([k, v]) => tells(String(e.to), k, v) && !(moved && v == null))), attrs = once(all);
  return moved || (e.from != null && Object.keys(attrs).length) ? { state: String(e.to), moved, attrs, all } : null;
}
// ... as one text: two that are the same did the same (by all of it, never by what is shown of it)
export const effectSig = (f) => { const a = f.all || f.attrs; return f.state + (Object.keys(a).length ? ' ' + canon(a) : ''); };
// (0.39.0b16, an outside audit, C) the calls of a run that left something unknown, and what: Map(the call's place in the log → [{ id, of: [what of
// it] }]). What such a call comes to is known only by what it asks for, so whoever tells two runs apart has to go by that
export function dimBy(log) {
  const at = new Map(log.map((e) => [e.id, e])), out = new Map();
  log.forEach((n) => {
    if (n.kind !== 'note' || !n.vague) return;
    let c = at.get(n.cause);
    for (let i = 0; c && c.kind !== 'call' && i < 4; i++) c = at.get(c.cause);
    if (c && c.kind === 'call') out.set(c.id, (out.get(c.id) || []).concat({ id: n.key, of: n.vague.slice() }));
  });
  return out;
}
// (0.39.0b16, an outside audit, C and D) ALL that came of a run, each thing whole and nothing told in short: what "the same" is said by, and
// nothing else. Everything above tells a run so that it can be read (one way of saying a color, the first one a message is for, what a person
// would notice), and each of those was also what decided whether two runs were the same: what the telling left out was "exactly the same".
// → [{ kind: 'state' | 'call' | 'run' | 'event' | 'mqtt', t, key, what, sig, e: its entry, dim: of a call, what it left unknown }]
//   state: every change the run made (not what the scenario set), with every attribute it came with; call: everything asked of Home Assistant,
//   by whom, of whom (all of them) and with what; run: each run that was taken on, when, how it ended and when (going: those that aren't
//   over. A run that takes longer and does nothing more is another run: in that time the automation is busy, which the next start meets)
export function allOf(log, going = []) {
  const out = [], dim = dimBy(log), put = (kind, t, key, what, e) => out.push(Object.assign({ kind, t, key, what, sig: canon([kind, t, key, what]), e }, kind === 'call' && dim.has(e.id) ? { dim: dim.get(e.id) } : {}));
  log.forEach((e) => {
    // (0.39.0b16) ... and what the scenario itself set, in its place among them: it is the same in both runs, and where it stands is not. A step
    // moved before a wait is done before what the wait is for, at the very same time: left out, two such runs were "exactly the same", and
    // a rule that allows the two not even a moment told them apart
    if (e.kind === 'state') put('state', e.t, e.key, [e.to == null ? null : String(e.to), e.attrs || null], e);
    else if (e.kind === 'call') put('call', e.t, e.key, [e.svc, (e.ents || []).slice().sort(), e.data || null], e);
    else if (e.kind === 'run') { if (e.started != null) put('run', e.started, e.key, [e.outcome || null, e.t], e); }
    else if (e.kind === 'event' || e.kind === 'mqtt') put(e.kind, e.t, e.key || '', [e.text || null, (e.kind === 'mqtt' ? e.payload : e.data) || null], e);
  });
  going.forEach((g) => put('run', g.t, g.key, [g.waiting ? 'waiting' : 'going', null], null));
  return out;
}
// what of all that two runs don't share, by what it is of and when: [{ kind, t, key, saved: [of the one], edited: [of the other] }], first to last
export function allDiff(a, b) {
  // (each as often as it is there: the same thing done twice in one and once in the other is a difference)
  const less = (from, of) => { const n = new Map(); of.forEach((x) => n.set(x.sig, (n.get(x.sig) || 0) + 1)); return from.filter((x) => { const k = n.get(x.sig) || 0; if (k) n.set(x.sig, k - 1); return !k; }); };
  const by = new Map(), at = (x) => { const k = [x.kind, x.t, x.key, x.kind === 'call' ? x.what[0] : ''].join('|'); if (!by.has(k)) by.set(k, { kind: x.kind, t: x.t, key: x.key, saved: [], edited: [] }); return by.get(k); };
  less(a, b).forEach((x) => at(x).saved.push(x)); less(b, a).forEach((x) => at(x).edited.push(x));
  // Membership alone loses the intermediate states a zero-second rule can see.
  // Align occurrences in trace order. A run is logged at completion, not at its start.
  if (!by.size) {
    const i = a.findIndex((x, n) => x.sig !== b[n].sig);
    if (i >= 0) {
      const time = (x) => x.e ? x.e.t : x.t, t = Math.min(time(a[i]), time(b[i]));
      const tick = (list) => list.slice(i).filter((x) => time(x) === t);
      let saved = tick(a), edited = tick(b);
      // Prefer the first different state transition over the call that caused it.
      const states = (list) => list.filter((x) => x.kind === 'state');
      const p = states(saved), q = states(edited), j = p.findIndex((x, n) => q[n] && x.sig !== q[n].sig);
      if (j >= 0) { saved = p.slice(j); edited = q.slice(j); }
      return [{ kind: 'order', t, key: a[i].key, saved, edited }];
    }
  }
  return [...by.values()].sort((p, q) => p.t - q.t);
}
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
// (after 0.39.0b13) what one run did, and no other of the same automation: a run is told by whose it is and what set it going (its trigger, or
// the call of it), which every entry it writes has as its cause. By the time alone, one stopped at once was given what the next one did
export const callsOf = (run, log) => log.filter((e) => e.kind === 'call' && e.key === run.key && e.cause === run.cause);
// (0.39.0b13) how the runs that were taken on ended, for a check they fail: { part: one was stopped on its way, did: [{ how it ended, n: how
// many did so with the same first act, svc, ents: that act (null: none of them did anything) }], in the order they began }; null: none was
// taken on. "Its conditions stopped it", which is said of one that never began, read as though nothing had happened. (after 0.39.0b14: each
// run is told, not one for each way of ending: of two that were stopped, one had turned the light on and the other off)
export function endedOf(id, log, going) {
  const over = runsOf(id, log, going).over.slice().sort((a, b) => a.started - b.started), did = new Map();
  over.forEach((e) => { const c = callsOf(e, log)[0], x = { how: e.outcome, svc: c ? c.svc : null, ents: (c && c.ents) || [] }, k = canon(x), d = did.get(k); if (d) d.n++; else did.set(k, Object.assign({ n: 1 }, x)); });
  return over.length ? { part: over.some((e) => e.outcome === 'stopped'), did: [...did.values()] } : null;
}
// ... as what a check can expect of it, by the same account, so that what is offered of a run is true of it: it ran to the end, or it was
// stopped before; null: neither can be said (still going, ended in an error, cancelled)
export function endOf(id, log, going) {
  const r = runsOf(id, log, going);
  return r.finished ? { k: 'ran', id } : r.stopped && !r.still.length ? { k: 'stopped', id } : null;
}

// what each automation and script did in a run, in the order they began: [{ id, t: when it first did (null: not known), n: how many times,
//   at: when each of them began, said: what it sent or asked for that the sandbox only lists (a message's words and whom it is for; 0.39.0b16: and what
//   it asked for where what comes of that isn't known here), as one text, saidAt: when each was,
//   sets: [{ id, path: the states it went through, from the one before, attrs: { name: value } as last set }] }]
export function didBy(eng, going = []) {
  const byId = new Map(eng.log.map((x) => [x.id, x])), by = new Map(), dim = dimBy(eng.log);
  const at = (k, t) => { if (!by.has(k)) by.set(k, { id: k, t, said: [], saidAt: [], sets: new Map() }); return by.get(k); };
  const caller = (e) => { let c = byId.get(e.cause); for (let k = 0; c && k < 50; k++) { if (c.kind === 'call') return c.key; c = byId.get(c.cause); } return null; };
  eng.log.forEach((e) => {
    if (e.by === 'you') return;
    if (e.kind === 'call' || (e.kind === 'run' && (e.outcome !== 'stopped' || e.started != null))) { const d = at(e.key, e.started != null ? e.started : e.t); if (e.kind === 'call' && (e.msg || e.unknown || dim.has(e.id))) { d.said.push([e.svc, e.data || null, (e.ents || []).slice().sort()]); d.saidAt.push(e.t); } return; }
    const f = e.kind === 'state' && !/^(automation|script)\./.test(e.key || '') ? effectOf(e) : null, k = f && caller(e);
    if (!k) return;
    const sets = at(k, e.t).sets, q = sets.get(e.key) || { id: e.key, path: [], attrs: {} };
    if (f.moved) { if (!q.path.length) q.path.push(e.from == null ? null : String(e.from)); q.path.push(f.state); }
    Object.assign(q.attrs, f.attrs);
    sets.set(e.key, q);
  });
  // (0.39.0b16, found by the generated pairs) one that is still at its first wait has begun too
  going.forEach((g) => at(g.key, g.t));
  return [...by.values()].filter((d) => /^(automation|script)\./.test(d.id)).map((d) => { const b = runsOf(d.id, eng.log, going).began; return { id: d.id, t: b.length ? b[0].t : d.t, n: Math.max(1, b.length), at: b.length ? b.map((x) => x.t) : [d.t], said: d.said.length ? canon(d.said) : '', saidAt: d.saidAt, sets: [...d.sets.values()] }; }).sort((p, q) => p.t - q.t);
}
// everything a run touched, as it was at its end: { id: { state, attrs } }
export const endStates = (eng) => Object.fromEntries([...new Set(eng.log.filter((e) => e.kind === 'state' && EXACT_RE.test(e.key || '')).map((e) => e.key))].map((id) => { const v = eng.get(id) || {}; return [id, { state: String(v.state), attrs: v.attributes || {} }]; }));
// (after 0.39.0b13) for how long each thing that changed was in each state, and each value of it: { key: { id, attr, was: as it began, own: the
// function set it (after 0.39.0b14: who set it is one thing, and how long it was so another: a lamp put on by hand was on for "0 s"),
// last: when it last changed, lasting: it isn't as it began at the end, so how long it was so hangs on how long that is, in: { value: { ms: for how long in all, n: how many times it came to it, t: when first, at: [[when, for how long] of each time] } } } }. How a run ends says nothing of this: a lamp
// that was on for an hour and one that was on all day both end off
export function heldIn(eng) {
  const byId = new Map(eng.log.map((x) => [x.id, x])), t0 = eng.t0 == null ? eng.now : eng.t0, lanes = new Map(), mine = new Set();
  const set = (e) => { let c = byId.get(e.cause); for (let k = 0; c && k < 50; k++) { if (c.kind === 'call') return true; c = byId.get(c.cause); } return false; };
  eng.log.forEach((e) => {
    if (e.kind !== 'state' || !EXACT_RE.test(e.key || '') || /^(automation|script)\./.test(e.key)) return;
    const f = effectOf(e), own = !!f && e.by !== 'you' && set(e), to = String(e.to);
    const put = (attr, v, was) => {
      const k = e.key + (attr ? '|' + attr : ''), l = lanes.get(k) || { id: e.key, attr, was, list: [{ t: t0, v: was }] };
      if (l.list[l.list.length - 1].v !== v) l.list.push({ t: e.t, v });
      lanes.set(k, l);
      if (own) mine.add(k);
    };
    if (String(e.from) !== to) put(null, to, e.from == null ? null : String(e.from));
    Object.entries(e.attrs || {}).forEach(([a, v]) => { if (IDLE.has(a)) return; const r = ((eng.real || {})[e.key] || {}).attributes || {}; put(a, v == null || !tells(to, a, v) ? null : attrStr(v), r[a] == null ? null : attrStr(r[a])); });
  });
  return Object.fromEntries([...lanes.keys()].map((k) => {
    const l = lanes.get(k), at = {};
    l.list.forEach((x, i) => { if (x.v == null) return; const o = at[x.v] || (at[x.v] = { ms: 0, n: 0, t: x.t, at: [] }), ms = (l.list[i + 1] ? l.list[i + 1].t : eng.now) - x.t; o.ms += ms; o.at.push([x.t, ms]); if (i) o.n++; });
    return [k, { id: l.id, attr: l.attr, was: l.was, own: mine.has(k), last: l.list[l.list.length - 1].t, lasting: l.list[l.list.length - 1].v !== l.was, in: at }];
  }));
}
// two times that are one: under a second is how long it took to say so
const MOMENT = 1000, apart = (a, b) => Math.abs(a - b) >= MOMENT;
// of one thing in two runs, the state it was in for the most different time (not the one it began in, which is only what is left), or came to at
// another time or another number of times: { id, attr, state, ms, was, t, t0, n, n0, stay: of the one time that began at t it is said for how long }, or null: the same in both. (one of them may not have it)
export function heldDiff(a, b) {
  const p = a || b, none = { ms: 0, n: 0, t: null, at: [] }, all = [...new Set([...Object.keys((a || none).in || {}), ...Object.keys((b || none).in || {})])].filter((v) => v !== p.was);
  const l = all.map((v) => { const x = ((a || {}).in || {})[v] || none, y = ((b || {}).in || {})[v] || none; return { id: p.id, attr: p.attr, state: v, ms: x.ms, was: y.ms, t: x.t, t0: y.t, n: x.n, n0: y.n }; });
  const total = l.filter((x) => apart(x.ms, x.was)).sort((x, y) => Math.abs(y.ms - y.was) - Math.abs(x.ms - x.was))[0] || l.find((x) => x.n !== x.n0);
  if (total) return total;
  // (0.39.0b16, found by the generated pairs) as long in all and as often, and each time held beside the same one of the other: going by the first of
  // them alone, a timer started again at 20 s and one started again at 25 s were one
  for (const x of l) {
    const p = ((a || {}).in || {})[x.state] || none, q = ((b || {}).in || {})[x.state] || none, i = p.at.findIndex(([t, ms], k) => q.at[k] && (apart(t, q.at[k][0]) || apart(ms, q.at[k][1])));
    if (i >= 0) return apart(p.at[i][0], q.at[i][0]) ? Object.assign(x, { t: p.at[i][0], t0: q.at[i][0] }) : Object.assign(x, { t: p.at[i][0], t0: q.at[i][0], ms: p.at[i][1], was: q.at[i][1], stay: true });
  }
  return null;
}
// all of what a scenario came to, as one mark: how it ended (reach.js sigOf), and when and for how long. Two with the same did the same
export const wholeSig = (sc) => canon([Object.entries(sc.held || {}).filter(([, h]) => h.own).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, h]) => [k, Object.entries(h.in).sort(([a], [b]) => (a < b ? -1 : 1)).map(([v, x]) => [v, x.at.map(([t, ms]) => [Math.round((t - sc.t0) / MOMENT), Math.round(ms / MOMENT)])])]),
  sc.did.map((d) => [d.id, (d.at || [d.t]).map((t) => Math.round((t - sc.t0) / MOMENT)), d.said || '', (d.saidAt || []).map((t) => Math.round((t - sc.t0) / MOMENT))]).sort((a, b) => (a[0] < b[0] ? -1 : 1))]);
// one run beside another of the same length (idle: with nothing done), each { out: { states, attrs }, did, end }. real: the states both
// began from → { more, fewer: the pieces that only the one, or only the other, ran, times: [{ id, n, was }] those run another number of
// times, ends: [{ id, attr: of an attribute, state, was (null: it had none), idle: whether the function changes it with nothing done too,
// by: what it was in between, of one that ends as it began }],
//   held: [heldDiff] what ends the same and was so for longer or shorter, or at another time, moved: [{ id, t, was }] the pieces that ran at
//   another time, where nothing of what they set says so, said: [id] those that sent other words, sent: [{ id, t, was }] the same words at
//   another time }. The last four only of two that took as
//   long. (after 0.39.0b13) Without them "goes as a day with nothing done" was said of a lamp on for 17 hours where it is on for one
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
  const told = new Set([...moved, ...back.map((x) => x.id), ...attrs.map((x) => x.id + '|' + x.attr)]), long = a.held && idle.held && a.ms === idle.ms;
  let held = !long ? [] : [...new Set([...Object.keys(a.held), ...Object.keys(idle.held)])].filter((k) => (a.held[k] || {}).own || (idle.held[k] || {}).own).filter((k) => !told.has(k) && !told.has(k.split('|')[0])).map((k) => heldDiff(a.held[k], idle.held[k])).filter(Boolean);
  // (a brightness is there for as long as the light is on: once is enough)
  held = held.filter((x) => !x.attr || !held.some((y) => y.id === x.id && !y.attr));
  const said = new Set([...told, ...held.map((x) => x.id)]), twin = new Map(idle.did.map((d) => [d.id, d])), both = long ? a.did.filter((d) => twin.has(d.id) && twin.get(d.id).n === d.n) : [];
  const runs = both.map((d) => { const w = twin.get(d.id).at || [], i = (d.at || []).findIndex((t, k) => w[k] != null && apart(t, w[k])); return i < 0 || d.sets.concat(twin.get(d.id).sets).some((s) => said.has(s.id)) ? null : { id: d.id, t: d.at[i], was: w[i] }; }).filter(Boolean);
  // (0.39.0b16, found by the generated pairs) a run that waits for something sends its words sooner or later for it, though it began the same
  const sent = both.map((d) => { const w = twin.get(d.id).saidAt || [], i = (d.saidAt || []).findIndex((t, k) => w[k] != null && apart(t, w[k])); return i < 0 || (d.said || '') !== (twin.get(d.id).said || '') || runs.some((x) => x.id === d.id) ? null : { id: d.id, t: d.saidAt[i], was: w[i] }; }).filter(Boolean);
  return {
    held, moved: runs, sent, said: both.filter((d) => (d.said || '') !== (twin.get(d.id).said || '')).map((d) => d.id),
    more: [...A.keys()].filter((k) => !B.has(k)), fewer: [...B.keys()].filter((k) => !A.has(k)),
    times: [...A].filter(([k, n]) => B.has(k) && B.get(k) !== n).map(([id, n]) => ({ id, n, was: B.get(id) })),
    ends: moved.map((id) => ({ id, state: at(a, id).state, was: at(idle, id).state, idle: changes.has(id) })).concat(back, attrs),
  };
}
