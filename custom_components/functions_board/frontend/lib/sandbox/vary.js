// Variations of a saved check (0.39.0b4). A check says what a function does in one scenario. A variation is that scenario with
// one thing of it changed: something it starts from, a value one of its steps sets, how long one of its waits is, or a step
// left out. Tried against the check as it is, with the same expectations, they say how far what the check shows holds: which
// single change makes it come out differently. And a scenario that fails can be shortened to the steps the failure needs.
// Pure: the runs come in. A search over a few dozen scenarios, never a proof.
import { canon, SBX_PRESS } from '../constants.js';
import { CHECK_WAIT_MAX } from './checks.js';
import { isRule } from './rules.js';
import { startIf } from './start.js';

export const VARY_MAX = 60;
const isLogic = (id) => /^(automation|script)\./.test(id);

// c: the check; ins: what its sandbox could set (engine.inputs(): each entity with the values its configs go by); waits: the
// lengths of time its configs name (ms). → { list: [{ key, what, check, apply, pin }], left: how many more there were }
// what: { kind: 'start', id, from, to } | { kind: 'set', i, id, from, to } | { kind: 'wait', i, from, to } | { kind: 'drop', i, step }
// apply(check) → that check with this one thing changed (the step it is about is told by being the same step, so it can be
// applied to the check with other steps left out); pin: that step, which a shortening leaves in
export function checkVariations(c, ins, waits = [], max = VARY_MAX) {
  const out = [], steps = c.steps || [];
  const vals = new Map(((ins && ins.ents) || []).filter((x) => !x.attr).map((x) => [x.id, x.vals.map((v) => v.v).filter((v) => typeof v === 'string' && !v.startsWith(SBX_PRESS))]));
  const alts = (id, now) => (vals.get(id) || []).filter((v) => String(v) !== String(now)).slice(0, 3);
  const put = (what, apply, pin = null) => out.push({ key: canon(what), what, check: apply(c), apply, pin });
  const step = (target, to) => (x) => Object.assign({}, x, { steps: x.steps.map((s) => (s === target ? to : s)).filter(Boolean) });
  // what it starts from (what an automation or a script is isn't a scenario: it is the function)
  Object.entries(c.start || {}).forEach(([id, st]) => {
    if (isLogic(id)) return;
    alts(id, st.state).forEach((to) => put({ kind: 'start', id, from: String(st.state), to }, (x) => Object.assign({}, x, { start: Object.assign({}, x.start, { [id]: startIf(st, to) }) })));
  });
  // each value a step sets
  steps.forEach((s, i) => {
    if (s.op !== 'set' || s.state == null) return;
    alts(s.id, s.state).forEach((to) => put({ kind: 'set', i, id: s.id, from: String(s.state), to }, step(s, Object.assign({}, s, { state: to })), s));
  });
  // each wait: half as long and twice as long, and a second to either side of each time the configs name that is near it
  steps.forEach((s, i) => {
    if (s.op !== 'advance' || !(s.ms > 0)) return;
    const near = waits.filter((w) => w > 1000 && w >= s.ms / 4 && w <= s.ms * 4).flatMap((w) => [w - 1000, w + 1000]);
    [...new Set([...near, Math.round(s.ms / 2), s.ms * 2])].filter((ms) => ms > 0 && ms !== s.ms && ms <= CHECK_WAIT_MAX).slice(0, 4)
      .forEach((to) => put({ kind: 'wait', i, from: s.ms, to }, step(s, Object.assign({}, s, { ms: to })), s));
  });
  // each step left out
  if (steps.length > 1) steps.forEach((s, i) => put({ kind: 'drop', i, step: s }, step(s, null), s));
  return { list: out.slice(0, max), left: Math.max(0, out.length - max) };
}

// (0.39.0b11) what a variation came to. one: its comparison with the check as it is (compare.js cmpPut)
//   rule   it breaks a rule, which is to hold whatever happens: a fault found
//   hangs  what the check expects comes out otherwise. That is what the check is about (no reminder where the door is never
//          opened), and no fault: it was said to be newly broken, like the first
// else what the comparison says of it: cant, fixed, already, same, idle
export const VARY_ORDER = ['rule', 'cant', 'fixed', 'hangs', 'already', 'same', 'idle'];
export function varyOutcome(one) {
  const bad = one.rows.filter((r) => r.outcome === 'broken');
  return bad.some((r) => isRule(r.x)) ? 'rule' : bad.length ? 'hangs' : one.outcome || 'same';
}
// a variation kept as a check of its own expects what comes of it: the check's expectations, each that came out otherwise as it came
// out there; its rules as they are. res: that run's, one for each of expect
export function varyExpect(expect, res) {
  const out = expect.map((x, i) => {
    const r = res && res[i];
    if (isRule(x) || !r || r.says !== 'broken') return x;
    if (x.k === 'state') return r.got == null ? null : Object.assign({}, x, { state: String(r.got) });
    if (x.k === 'attr') return r.got == null || r.got === 'none' ? null : Object.assign({}, x, { state: String(r.got) });
    const got = String(r.got || 'none').split(', ');
    return got.includes('finished') ? { k: 'ran', id: x.id } : got.includes('stopped') ? { k: 'stopped', id: x.id } : got[0] === 'none' ? { k: 'notran', id: x.id } : null;
  }).filter(Boolean);
  return out.length ? out : expect;
}
// (0.39.0b16) what a variation, or the check itself shortened, is kept with, and which of it is broken in the very run it is made of: what it is
// kept for, and no news as it is heard (_checkHeard). was: what the whole check came to, where this is a shorter one of it: what that broke stays
// as it was expected, since that is what is wrong
export function varyKept(expect, res, was = null) {
  const bad = (r, i) => !!r && !!r[i] && r[i].says === 'broken', own = varyExpect(expect, res && res.map((r, i) => (bad(was, i) ? null : r)));
  return { expect: own, broke: expect.filter((x, i) => bad(res, i) && own.includes(x)) };
}

const saysOf = (r, i) => (r && r.res[i] ? r.res[i].says : 'cant'), broken = (r, i) => saysOf(r, i) === 'broken', holds = (r, i) => ['ok', 'idle'].includes(saysOf(r, i));
// A scenario shortened to what a break needs: each step is left out in turn, from the last, and stays out while what is left
// still shows the same thing. run(check) → what runCheck gives; tries: the most runs it may take.
// (0.39.0b11) What couldn't be told of the whole one can't be told of the shortened one either (base: what the whole one came to):
// with the step left out where a sensor drops out, the rule that left open looked kept
const noSurer = (base, r) => !base || base.blind || base.res.every((x, i) => saysOf(base, i) !== 'cant' || saysOf(r, i) === 'cant');
// → { check, runs: how many were tried, cut: how many steps went }
// - a variation that breaks expectation i (v: from checkVariations): what is left must still tell the two apart, holding as
//   it is and breaking with the change. (Only "still breaks" would shorten "the light comes on" to a scenario where nothing
//   happens at all.) Its own step stays
export async function shrinkVariation(c, v, i, run, tries = 30, base = null) {
  let steps = c.steps.slice(), runs = 0;
  for (let j = steps.length - 1; j >= 0 && steps.length > 1 && runs + 2 <= tries; j--) {
    if (steps[j] === v.pin) continue;
    const less = Object.assign({}, c, { steps: steps.filter((_, k) => k !== j) });
    // (what is left with the change must still be a scenario: something done)
    const changed = v.apply(less);
    if (!changed.steps.length) continue;
    runs += 2;
    const was = await run(less), now = await run(changed);
    if (holds(was, i) && broken(now, i) && noSurer(base, now)) steps = less.steps;
  }
  return { check: v.apply(Object.assign({}, c, { steps })), runs, cut: c.steps.length - steps.length };
}
// - a check that breaks a rule as it is (expectation i, a rule broken at some moment): what is left must still break it. A rule
//   says when it comes up, so leaving out what sets it off doesn't count as breaking it
export async function shrinkCheck(c, i, run, tries = 30, base = null) {
  let steps = c.steps.slice(), runs = 0;
  for (let j = steps.length - 1; j >= 0 && steps.length > 1 && runs < tries; j--) {
    const less = steps.filter((_, k) => k !== j);
    runs++;
    const r = await run(Object.assign({}, c, { steps: less }));
    if (broken(r, i) && r.res[i].at != null && noSurer(base, r)) steps = less;
  }
  return { check: Object.assign({}, c, { steps }), runs, cut: c.steps.length - steps.length };
}
