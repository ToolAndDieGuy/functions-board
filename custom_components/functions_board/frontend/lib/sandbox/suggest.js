// The sandbox: what Explore offers to keep (0.39.0). A scenario it found, as a saved check: what the function left changed and
// which of its automations ran. And rules the function seems to keep: read from what it did in every scenario tried, offered
// only when none of them breaks it and at least two show it. They are offers: a rule is the person's word for what must hold,
// and what held in so many scenarios is only a good guess at it.
import { EXACT_RE, canon } from '../constants.js';
import { cleanRule, runRule, ruleStates, stateLane } from './rules.js';
import { numWhole } from './values.js';

// out: what a scenario came to (reach.js: { states: [{ id, state }], ran: [ids], stopped: [ids] }) → what a check of it expects
export const outcomeExpect = (out) => [
  ...out.states.map((x) => ({ k: 'state', id: x.id, state: x.state })),
  ...out.ran.map((id) => ({ k: 'ran', id })),
  ...out.stopped.map((id) => ({ k: 'stopped', id })),
];

const NICE = [5, 10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 43200, 86400];
const nice = (secs) => NICE.find((n) => n >= secs) || null;
// the same rule but for its time: one the function has is not offered again, and one changed before it was added is still that one
export const ruleSame = (a, b) => canon([a.k, a.id, a.is, a.other, a.otherIs]) === canon([b.k, b.id, b.is, b.other, b.otherIs]);
const sameRule = ruleSame;

// runs: [{ t0, end, log: [{ id, t, key, from, to, you, set }] }] the changes of state of each scenario (you: the scenario set it;
// set: an automation or script did). real: the states at the start. have: the rules there are already.
// → [{ x: a rule, n: how many scenarios show it, of: how many were looked at }], the likeliest first
export function suggestRules(runs, real, have = [], o = {}) {
  const began = (id) => (real[id] ? String(real[id].state) : null), ok = (id) => EXACT_RE.test(id) && !/^(automation|script)\./.test(id);
  const full = new Map(runs.map((r) => [r, r.log.map((e) => ({ kind: 'state', key: e.key, to: e.to, t: e.t, id: e.id }))]));
  const laneOf = (r) => (id) => stateLane(full.get(r), id, r.t0, began(id));
  const cands = new Map(), note = (k, x, d, r) => { const c = cands.get(k) || { x, max: 0, runs: new Set() }; c.max = Math.max(c.max, d); c.runs.add(r); cands.set(k, c); };
  const active = (id, s) => ruleStates(id)[0] === String(s) && s !== 'off';
  const open = new Map(), bound = new Map(), unbound = new Set();
  // (0.39.0b3) a rule speaks of states, so only a change of state is read into one. A thermostat whose fan was set stays
  // "heat": that isn't the function making it heat (it was offered as "must be heat within 10 s"). And a measurement at one
  // exact number ("becomes 1,101 ppm") is the number the scenario happened to try, not a state to make a rule of
  const moved = (e) => e.from == null || String(e.from) !== String(e.to), exact = (v) => numWhole(v) == null;
  runs.forEach((r, ri) => {
    const log = r.log;
    log.forEach((e, i) => {
      if (!e.you || String(e.from) === String(e.to) || !ok(e.key) || !exact(e.to)) return;
      const seen = new Set();
      for (let j = i + 1; j < log.length && log[j].t - e.t <= 600000; j++) {
        const f = log[j];
        // (another thing the scenario did: what follows isn't this one's doing for sure)
        if (f.you) break;
        if (!f.set || f.key === e.key || !ok(f.key) || seen.has(f.key) || !moved(f) || !exact(f.to)) continue;
        seen.add(f.key);
        note(canon(['within', f.key, f.to, e.key, e.to]), { k: 'within', id: f.key, is: String(f.to), other: e.key, otherIs: String(e.to) }, (f.t - e.t) / 1000, ri);
        if (active(f.key, f.from) && f.t - e.t <= 60000) note(canon(['apart', f.key, f.from, e.key, e.to]), { k: 'apart', id: f.key, is: String(f.from), other: e.key, otherIs: String(e.to) }, (f.t - e.t) / 1000, ri);
      }
    });
    // how long it stays in the state an automation put it in
    log.forEach((e) => {
      if (!ok(e.key) || !moved(e)) return;
      const k = e.key + '|' + ri, was = open.get(k);
      if (was) { const b = bound.get(e.key) || { max: 0, n: 0, s: was.s }; b.max = Math.max(b.max, (e.t - was.t) / 1000); b.n++; bound.set(e.key, b); open.delete(k); }
      if (e.set && active(e.key, e.to)) open.set(k, { t: e.t, s: String(e.to) });
    });
    open.forEach((v, k) => { if (k.endsWith('|' + ri)) { unbound.add(k.slice(0, k.lastIndexOf('|'))); open.delete(k); } });
  });
  const holds = (x) => runs.every((r) => { const res = runRule(x, laneOf(r), r.end, []); return res.ok || res.unsure.length > 0; });
  const out = [];
  cands.forEach((c) => {
    if (c.runs.size < (o.least || 2)) return;
    const secs = c.x.k === 'apart' ? Math.max(5, nice(c.max) || 5) : nice(Math.max(c.max, 10));
    const x = secs == null ? null : cleanRule(Object.assign({}, c.x, { secs }));
    if (x && !have.some((h) => sameRule(h, x)) && holds(x)) out.push({ x, n: c.runs.size, of: runs.length });
  });
  bound.forEach((b, id) => {
    if (unbound.has(id) || b.n < (o.least || 2)) return;
    const secs = nice(b.max * 1.2), x = secs == null ? null : cleanRule({ k: 'atmost', id, is: b.s, secs });
    if (x && !have.some((h) => sameRule(h, x)) && holds(x)) out.push({ x, n: b.n, of: runs.length });
  });
  // one of each pair of entities at most (the answer to something is said once), the most often shown first
  const rank = { within: 0, atmost: 1, apart: 2 }, seenPair = new Set();
  return out.sort((a, b) => rank[a.x.k] - rank[b.x.k] || b.n - a.n).filter((s) => { const k = [s.x.k, s.x.id, s.x.other || '', s.x.otherIs || ''].join('|'); if (seenPair.has(k)) return false; seenPair.add(k); return true; }).slice(0, o.max || 8);
}
