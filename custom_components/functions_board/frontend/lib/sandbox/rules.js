// The sandbox: a rule a saved check holds its run to, all the way through and not only at its end: one thing must not be so
// while another is, for longer than a while. An expectation of a check like the others (checks.js runs it):
//   { k: 'apart', id, is, other, otherIs, secs }   "Den light must not be on while Vacation is on, for longer than 5 s"
//  - Broken from the moment the two came together, once that has lasted longer than secs: exactly secs is allowed.
//  - Each time together is by itself: short ones aren't added up.
//  - With 0, any time together breaks it, one that begins and ends in the same moment too.
//  - One still going on at the end counts for as long as it has lasted.
//  - A state that isn't known (not recorded, unknown, unavailable) could have been the one: where that would break the rule
//    it can't be told, never a pass.
import { EXACT_RE } from '../constants.js';
import { FIXED_STATES } from '../states.js';

export const RULE_SECS = 5;
const RULE_MAX = 31 * 86400;
const known = (s) => s != null && s !== 'unknown' && s !== 'unavailable';

// a rule as it is kept, or null for what isn't one
export function cleanRule(x) {
  if (!x || x.k !== 'apart') return null;
  const id = (v) => typeof v === 'string' && v.length < 300 && EXACT_RE.test(v), st = (v) => (v == null ? 'on' : String(v));
  const is = st(x.is), otherIs = st(x.otherIs), secs = x.secs == null ? RULE_SECS : +x.secs;
  if (!id(x.id) || !id(x.other) || x.id === x.other || !is || !otherIs || is.length > 255 || otherIs.length > 255 || !Number.isFinite(secs) || secs < 0) return null;
  return { k: 'apart', id: x.id, is, other: x.other, otherIs, secs: Math.min(RULE_MAX, Math.round(secs)) };
}

// what an entity did in a run, as [{ t, s, lid }]: what it was at the start (null: not known), then each change of its state.
// Changes of one moment are all there, in the order they happened
export function stateLane(log, id, at, first) {
  const out = [{ t: at, s: first == null ? null : String(first), lid: null }];
  log.forEach((e) => { if (e.kind === 'state' && e.key === id && String(e.to) !== out[out.length - 1].s) out.push({ t: e.t, s: String(e.to), lid: e.id }); });
  return out;
}

// the stretches where both are so, over two lanes read in the order of the log: [{ from, to, sure }]. sure: known all through
// (two that touch, one sure and one not, are both given: the longer one that may have been is a stretch of its own)
function stretches(a, b, is, otherIs, end) {
  const evs = [...a.slice(1).map((x) => [x, 0]), ...b.slice(1).map((x) => [x, 1])].sort((x, y) => x[0].t - y[0].t || x[0].lid - y[0].lid);
  const now = [a[0].s, b[0].s], want = [is, otherIs], sure = [], may = [];
  let s0 = null, m0 = null;
  const look = (t) => {
    const yes = now.every((s, i) => s === want[i]), could = now.every((s, i) => s === want[i] || !known(s));
    if (yes && s0 == null) s0 = t; else if (!yes && s0 != null) { sure.push({ from: s0, to: t }); s0 = null; }
    if (could && m0 == null) m0 = t; else if (!could && m0 != null) { may.push({ from: m0, to: t }); m0 = null; }
  };
  look(a[0].t);
  evs.forEach(([x, i]) => { now[i] = x.s; look(x.t); });
  if (s0 != null) sure.push({ from: s0, to: end });
  if (m0 != null) may.push({ from: m0, to: end });
  return { sure, may };
}

// a rule over a run. laneOf(id) → its lane; end: when the run was over. Returns { ok, at, to: the first time it was broken;
// n: how many times; unsure: [{ id, from, until }] what isn't known and could have broken it, from and until when (until null:
// to the end) }
export function runRule(x, laneOf, end) {
  const a = laneOf(x.id), b = laneOf(x.other), long = (s) => s.to - s.from > x.secs * 1000 || x.secs === 0;
  const { sure, may } = stretches(a, b, x.is, x.otherIs, end), bad = sure.filter(long);
  if (bad.length) return { ok: false, at: bad[0].from, to: bad[0].to, n: bad.length, unsure: [] };
  const maybe = may.filter(long), unsure = [];
  [[x.id, a], [x.other, b]].forEach(([id, lane]) => {
    const over = (s, j, m) => { const e = lane[j + 1] ? lane[j + 1].t : end; return (s.t < m.to && e > m.from) || (m.from === m.to && s.t <= m.from && e >= m.from); };
    const i = lane.findIndex((s, j) => !known(s.s) && maybe.some((m) => over(s, j, m)));
    if (i >= 0) unsure.push({ id, from: lane[i].t, until: (lane.slice(i).find((s) => known(s.s)) || { t: null }).t });
  });
  return { ok: !maybe.length, at: null, to: null, n: 0, unsure };
}

// the states a rule can name for an entity, the likeliest first: what Home Assistant holds it to, else those given (what it
// was, what the steps set)
const LIKELY = ['on', 'unlocked', 'open', 'home', 'playing', 'heat', 'cleaning', 'triggered', 'armed_away', 'active'];
export function ruleStates(id, seen) {
  const dom = String(id || '').split('.')[0], all = [...new Set([...(dom === 'person' || dom === 'device_tracker' ? ['home', 'not_home'] : FIXED_STATES[dom] || []), ...(seen || []).filter(known).map(String)])];
  const first = LIKELY.find((s) => all.includes(s));
  return first ? [first, ...all.filter((s) => s !== first)] : all.length ? all : ['on', 'off'];
}
