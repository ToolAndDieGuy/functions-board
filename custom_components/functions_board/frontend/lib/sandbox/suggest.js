// The sandbox: what Explore offers to keep (0.39.0). A scenario it found, as a saved check: what the function left changed and
// which of its automations ran. And rules the function seems to keep: read from what it did in every scenario tried, offered
// only when none of them breaks it and at least two show it. They are offers: a rule is the person's word for what must hold,
// and what held in so many scenarios is only a good guess at it.
import { evidenceComplete } from './known.js';
import { EXACT_RE, canon } from '../constants.js';
import { cleanRule, ruleLanes, runRule, ruleStates } from './rules.js';
import { attrStr, numWhole } from './values.js';

// out: what a scenario came to (reach.js: { states: [{ id, state }], attrs: [{ id, attrs }], ends: [expectations of its runs] }) → what
// a check of it expects: the state it left something in, and each value it set with it or by itself (a brightness, a fan mode;
// 0.39.0b12: a color too, which is a list of numbers and was left out without a word)
const one = (v) => v != null && attrStr(v).length <= 255;
export const outcomeExpect = (out) => !evidenceComplete(out.evidence) ? [] : [
  ...out.states.map((x) => ({ k: 'state', id: x.id, state: x.state })),
  ...(out.attrs || []).flatMap((a) => Object.entries(a.attrs).filter(([, v]) => one(v)).map(([attr, v]) => ({ k: 'attr', id: a.id, attr, state: attrStr(v) }))),
  ...(out.ends || []),
];

const NICE = [5, 10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 43200, 86400];
const nice = (secs) => NICE.find((n) => n >= secs) || null;
// the same rule but for its time: one the function has is not offered again, and one changed before it was added is still that one
export const ruleSame = (a, b) => canon([a.k, a.id, a.attr || '', a.is, a.other, a.otherAttr || '', a.otherIs]) === canon([b.k, b.id, b.attr || '', b.is, b.other, b.otherAttr || '', b.otherIs]);
const sameRule = ruleSame;

// runs: [{ t0, end, log: [{ id, t, key, from, to, you, set }] }] the changes of state of each scenario (you: the scenario set it;
// set: an automation or script did). real: the states at the start. have: the rules there are already.
// vague(id, attr): was that ever unknown in this scenario? (engine_vague.js: then it shows nothing of it, and a rule about it isn't offered)
// → [{ x: a rule, n: how many scenarios show it, of: how many were looked at, open: in how many of those it couldn't be told to the end }], the likeliest first
export function suggestRules(runs, real, have = [], o = {}) {
  // (a button's state is the moment it was pressed, and an event's the moment it came: nothing a rule can name)
  const ok = (id) => EXACT_RE.test(id) && !/^(automation|script|scene|button|input_button|event)\./.test(id);
  const full = new Map(runs.map((r) => [r, r.log.map((e) => Object.assign({ kind: 'state', key: e.key, to: e.to, t: e.t, id: e.id }, e.attrs ? { attrs: e.attrs } : {}))]));
  const laneOf = (r) => ruleLanes(full.get(r), r.t0, (id) => real[id] || null);
  const cands = new Map(), note = (k, x, d, r) => { const c = cands.get(k) || { x, max: 0, runs: new Set() }; c.max = Math.max(c.max, d); c.runs.add(r); cands.set(k, c); };
  const active = (id, s) => ruleStates(id)[0] === String(s) && s !== 'off';
  const open = new Map(), bound = new Map(), unbound = new Set();
  // (0.39.0b3) a rule is read from what changed: a state that moved, or, with the state left as it was, the attributes that
  // did. A thermostat whose fan was set stays "heat": that isn't the function making it heat (it was offered as "must be heat
  // within 10 s"); its fan mode becoming "on" is. And a measurement at one exact number ("becomes 1,101 ppm", a brightness of
  // 80) is the number the scenario happened to try, not something to make a rule of
  const moved = (e) => e.from == null || String(e.from) !== String(e.to), exact = (v) => numWhole(v) == null;
  // what an entry says changed, as what a rule can name: [{ attr: null | name, to }]
  const dim = (r, id, a) => !!r.vague && r.vague(id, a || '');
  const said = (r, e) => (moved(e) ? (exact(e.to) ? [{ attr: null, to: String(e.to) }] : []) : Object.entries(e.attrs || {}).filter(([, v]) => one(v) && exact(v)).map(([attr, v]) => ({ attr, to: attrStr(v) }))).filter((y) => !dim(r, e.key, y.attr));
  runs.forEach((r, ri) => {
    if (!evidenceComplete(r.evidence)) return;
    const log = r.log;
    log.forEach((e, i) => {
      if (!e.you || !ok(e.key)) return;
      const whens = said(r, e), seen = new Set();
      if (!whens.length) return;
      for (let j = i + 1; j < log.length && log[j].t - e.t <= 600000; j++) {
        const f = log[j];
        // (another thing the scenario did: what follows isn't this one's doing for sure)
        if (f.you) break;
        if (!f.set || f.key === e.key || !ok(f.key)) continue;
        // (each thing of it once: its state, each of its attributes)
        const thens = said(r, f).filter((y) => !seen.has(f.key + '|' + (y.attr || '')));
        thens.forEach((y) => seen.add(f.key + '|' + (y.attr || '')));
        whens.forEach((w) => thens.forEach((y) => {
          const x = Object.assign({ k: 'within', id: f.key, is: y.to, other: e.key, otherIs: w.to }, y.attr ? { attr: y.attr } : {}, w.attr ? { otherAttr: w.attr } : {});
          note(canon(['within', f.key, y.attr, y.to, e.key, w.attr, w.to]), x, (f.t - e.t) / 1000, ri);
          if (!y.attr && !w.attr && active(f.key, f.from) && !dim(r, f.key) && f.t - e.t <= 60000) note(canon(['apart', f.key, f.from, e.key, e.to]), { k: 'apart', id: f.key, is: String(f.from), other: e.key, otherIs: String(e.to) }, (f.t - e.t) / 1000, ri);
        }));
      }
    });
    // how long it stays in the state an automation put it in: the longest of all the times, shown by the scenarios it was seen in (after
    // 0.39.0b13: three times in one day were counted as three scenarios of the one)
    log.forEach((e) => {
      if (!ok(e.key) || !moved(e) || dim(r, e.key)) return;
      const k = e.key + '|' + ri, was = open.get(k);
      if (was) { const b = bound.get(e.key) || { max: 0, runs: new Set(), s: was.s }; b.max = Math.max(b.max, (e.t - was.t) / 1000); b.runs.add(ri); bound.set(e.key, b); open.delete(k); }
      if (e.set && active(e.key, e.to)) open.set(k, { t: e.t, s: String(e.to) });
    });
    open.forEach((v, k) => { if (k.endsWith('|' + ri)) { unbound.add(k.slice(0, k.lastIndexOf('|'))); open.delete(k); } });
  });
  // (0.39.0b16, an outside audit, F) the rule as it is offered, held to every scenario: null where one breaks it or shows nothing of what it is about.
  // A scenario shows it where it came up there and was judged to the end. One that ended while something was still due (or in which it can't be told
  // for another reason) is neither: it was counted as showing it, by what it had done before, and "shown by 2 of 2" was said of two that both ended so.
  // seen: the scenarios in which the function was seen doing it (one where the lamp was on already keeps the rule, and shows nothing of the function)
  const holds = (x, seen) => {
    let n = 0, open = 0;
    for (const [ri, r] of runs.entries()) {
      if (!evidenceComplete(r.evidence)) { open++; continue; }
      if (dim(r, x.id, x.attr) || (x.other && dim(r, x.other, x.otherAttr))) return null;
      const res = runRule(x, laneOf(r), r.end, []);
      if (res.says === 'cant') open++; else if (res.says === 'broken') return null; else if (res.says === 'ok' && seen.has(ri)) n++;
    }
    return n >= (o.least || 2) ? { n, open } : null;
  };
  const out = [];
  // (seen in fewer scenarios than it takes, it can't be shown by enough: that is `holds`' to say, and this only saves holding it to them all)
  cands.forEach((c) => {
    if (c.runs.size < (o.least || 2)) return;
    const secs = c.x.k === 'apart' ? Math.max(5, nice(c.max) || 5) : nice(Math.max(c.max, 10));
    const x = secs == null ? null : cleanRule(Object.assign({}, c.x, { secs }));
    const h = x && !have.some((y) => sameRule(y, x)) ? holds(x, c.runs) : null;
    if (h) out.push({ x, n: h.n, of: runs.length, open: h.open });
  });
  bound.forEach((b, id) => {
    if (unbound.has(id) || b.runs.size < (o.least || 2)) return;
    const secs = nice(b.max * 1.2), x = secs == null ? null : cleanRule({ k: 'atmost', id, is: b.s, secs });
    const h = x && !have.some((y) => sameRule(y, x)) ? holds(x, b.runs) : null;
    if (h) out.push({ x, n: h.n, of: runs.length, open: h.open });
  });
  // one of each pair of entities at most (the answer to something is said once), the most often shown first
  // (0.39.0b8) and those about states before those about an attribute, which are read less easily and meant less often
  const rank = { within: 0, atmost: 1, apart: 2 }, onAttr = (x) => (x.attr || x.otherAttr ? 1 : 0), seenPair = new Set();
  return out.sort((a, b) => onAttr(a.x) - onAttr(b.x) || rank[a.x.k] - rank[b.x.k] || b.n - a.n).filter((s) => { const k = [s.x.k, s.x.id, s.x.attr || '', s.x.other || '', s.x.otherAttr || '', s.x.otherIs || ''].join('|'); if (seenPair.has(k)) return false; seenPair.add(k); return true; }).slice(0, o.max || 8);
}
