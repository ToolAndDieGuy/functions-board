// Trouble seen early (0.39.0): each automation held to its own usual, never to a number that fits none. What is not as usual
// (blocked: the same condition stops it every time; stopped: quiet for far longer than its own rhythm; slower: its last run
// took far longer than its own do) is judged in the integration (early.py), so it is known with no board open and a
// function's entity says it; the board reads that answer (functions_board/early). Here is only what a page adds to it: one
// run of History's beside that automation's others, and which finding a word ("that's intended") is about. Pure.
import { pairUp } from './pairs.js';

// slower: so many earlier runs to go by, so many times their middle one, and so much longer at least (early.py's)
const SLOW_RUNS = 8, SLOW_TIMES = 3, SLOW_MIN = 30;
const middle = (xs) => { const s = xs.slice().sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

// one run beside the others of the same automation ([{ t (ms), secs }]): { usual (seconds) } when it took far longer than
// they do, else null
export function slowRun(runs, t, secs) {
  const one = { t }, own = pairUp([one], runs || [], 1000).get(one), others = (runs || []).filter((r) => r !== own && r.secs != null && r.secs >= 0).map((r) => r.secs);
  if (secs == null || others.length < SLOW_RUNS) return null;
  const usual = middle(others);
  return secs > SLOW_TIMES * Math.max(usual, 1) && secs > 1.5 * Math.max(...others) && secs - usual >= SLOW_MIN ? { usual } : null;
}

// the integration's answer as the page uses it: its times in this page's clock, in milliseconds (skew: how far the page's
// clock is ahead of Home Assistant's)
export function earlyIn(got, now) {
  const skew = got && got.now ? now - got.now * 1000 : 0, ms = (t) => (t == null ? null : t * 1000 + skew), x1000 = (d) => (d == null ? null : d * 1000);
  return {
    found: ((got && got.found) || []).map((f) => Object.assign({}, f, { since: ms(f.since), made: ms(f.made), at: ms(f.at), edited: ms(f.edited), t: ms(f.t), every: x1000(f.every), long: x1000(f.long) })),
    failed: new Map(Object.entries((got && got.failed) || {}).map(([id, x]) => [id, { edited: ms(x.edited) }])),
    runs: new Map(Object.entries((got && got.runs) || {}).map(([id, rs]) => [id, rs.map(([t, secs, how]) => ({ t: ms(t), secs: secs == null ? null : secs, how: how || null }))])),
  };
}

// what a word about it is about: another is another question (sig: the integration's mark of this quiet, or of its configuration)
export const earlyKey = (f) => f.kind + '|' + f.id;
export const earlyMeant = (f, aside) => { const r = (aside || {})[earlyKey(f)]; return r && r.level === 'meant' && r.sig === f.sig ? r : null; };

// ---- (0.39.0b4) one thing behind several. An automation that starts from, or asks about, something that is unavailable or
// gone has that as a likely reason for not being as usual; several that go by the same such thing likely have one reason.
// What it goes by that isn't there: refs (analyze()'s) → [{ ent, how: starts | asks, gone: it has no state at all, since (ms) }]
const EID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
export function earlyDead(refs, stateOf) {
  const out = new Map();
  (refs || []).forEach((r) => {
    if (r.off || (r.role !== 'trigger' && r.role !== 'condition') || !EID.test(r.ref || '')) return;
    const st = stateOf(r.ref);
    if (st && st.state !== 'unavailable') return;
    if (!out.has(r.ref) || r.role === 'trigger') out.set(r.ref, { ent: r.ref, how: r.role === 'trigger' ? 'starts' : 'asks', gone: !st, since: st ? Date.parse(st.last_changed) || null : null });
  });
  return [...out.values()].sort((a, b) => (a.how === b.how ? (a.ent < b.ent ? -1 : 1) : a.how === 'starts' ? -1 : 1));
}
// list: [{ f, dead }] what isn't as usual, in its order → { groups: [{ ent, gone, since, of: [those that go by it] }], rest }.
// A group is two or more under one such thing; the thing behind the most first, and each automation under one only
export function sharedCauses(list) {
  const by = new Map();
  list.forEach((x) => (x.dead || []).forEach((d) => { if (!by.has(d.ent)) by.set(d.ent, { ent: d.ent, gone: d.gone, since: d.since, of: [] }); by.get(d.ent).of.push(x); }));
  const groups = [], taken = new Set();
  [...by.values()].sort((a, b) => b.of.length - a.of.length || (a.ent < b.ent ? -1 : 1)).forEach((g) => {
    const of = g.of.filter((x) => !taken.has(x));
    if (of.length < 2) return;
    of.forEach((x) => taken.add(x));
    groups.push({ ent: g.ent, gone: g.gone, since: g.since, of });
  });
  return { groups, rest: list.filter((x) => !taken.has(x)) };
}
