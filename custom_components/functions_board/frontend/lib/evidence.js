// Edit: what the past days show for a step (0.39.0). A trigger or condition on one entity's state or number is held against
// that entity's recorded history as the step is written now, so a wait or a threshold being changed says at once what it
// would have meant: how often it happened, how often it lasted long enough, how much of the time it was true. It is about
// that one step alone (what else the automation asks is the sandbox's to say), and about the days recorded, never a promise.
import { histT } from './sandbox/replay.js';
import { canon } from './constants.js';
import { durMs, numWhole, stateAnswers, stateWanted } from './sandbox/values.js';

const one = (v) => (typeof v === 'string' ? v : Array.isArray(v) && v.length === 1 && typeof v[0] === 'string' ? v[0] : null);
const list = (v) => (v == null ? null : (Array.isArray(v) ? v : [v]).map(String));
const num = (v) => (typeof v === 'number' && isFinite(v));
const GONE = new Set(['unknown', 'unavailable', '']);

// what of a step the past can speak to → { ent, attr, numeric, as: 'trigger' | 'condition', forMs } or null: a state or a
// number of one entity, written as fixed values (a template, a helper read for the value, or several entities is left alone)
export function evSpec(node, sec) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
  const kind = sec === 'trigger' ? node.trigger || node.platform : sec === 'condition' ? node.condition : null;
  if (kind !== 'numeric_state' && kind !== 'state') return null;
  const ent = one(node.entity_id);
  if (!ent || node.value_template != null || (node.attribute != null && typeof node.attribute !== 'string')) return null;
  if (kind === 'numeric_state') {
    if ((node.above != null && !num(node.above)) || (node.below != null && !num(node.below)) || (node.above == null && node.below == null)) return null;
  // (a state trigger that names no state starts at every change, of an attribute too: not something the rows can count)
  } else if (sec === 'condition' ? node.state == null : [node.to, node.from, node.not_to, node.not_from].every((x) => x == null)) return null;
  const forMs = node.for == null ? 0 : durMs(node.for);
  if (forMs == null || forMs < 0) return null;
  return { ent, attr: node.attribute || null, numeric: kind === 'numeric_state', as: sec, forMs };
}
// the entities the steps of a config's rows would need the history of (rows: tuneSteps' rows)
export const evEnts = (rows) => [...new Set((rows || []).map((r) => evSpec(r.node, r.sec)).filter(Boolean).map((s) => s.ent))].sort();

// rows: the recorder's for the step's entity (history/history_during_period, compressed: { s, a, lu | lc }), oldest first;
// from, to: the time asked for (ms). → null (nothing to go on), or { as, numeric, forMs, from: since when it is known (ms),
// days, all: how often it came to be so, n: how often of those it lasted the wait (all, with no wait), longest (ms, of any
// time it was so), share: of the time it was true, the wait taken off (0..1), lo, hi: the least and most the number was,
// blind: for how long (ms) of that time what it was isn't known (unavailable, or no number), none: it never was known }
// (0.39.0b11) By the trigger's own rules, the sandbox's (stateAnswers), so what it leaves out isn't counted; and a wait begins again
// at every change of what it looks at, as Home Assistant's does: heating for a minute and then cooling for one isn't two of either
export function evidenceOf(node, sec, rows, from, to) {
  const sp = evSpec(node, sec);
  if (!sp || !Array.isArray(rows) || !(to > from)) return null;
  const pts = rows.filter(Boolean).map((r) => ({ t: Math.max(from, histT(r)), v: sp.attr ? (r.a || {})[sp.attr] : r.s })).filter((p) => p.t <= to).sort((a, b) => a.t - b.t);
  if (!pts.length) return null;
  const gone = (v) => v == null || GONE.has(String(v)), numOf = (v) => (gone(v) ? null : numWhole(v)), trig = sec === 'trigger';
  const inside = (n) => (node.above == null || n > node.above) && (node.below == null || n < node.below), any = list(node.state) || [];
  const spans = [];
  let cur = null, lo = null, hi = null, known = 0, armed = false;
  const close = (t) => { if (cur) { cur.end = t; spans.push(cur); cur = null; } };
  pts.forEach((p, i) => {
    const prev = i ? pts[i - 1].v : null, n = sp.numeric ? numOf(p.v) : null, next = pts[i + 1] ? pts[i + 1].t : to;
    if (sp.numeric ? n != null : !gone(p.v)) known += next - p.t;
    if (n != null) { lo = lo == null ? n : Math.min(lo, n); hi = hi == null ? n : Math.max(hi, n); }
    if (sp.numeric) {
      // (it starts something when it comes in from outside, or from nothing known; what isn't a number at all isn't outside)
      const is = n != null && inside(n);
      if (!is) { close(p.t); if (n != null || gone(p.v)) armed = true; return; }
      if (!cur) { cur = { t: p.t, came: i > 0 && armed }; armed = false; }
      return;
    }
    const same = i > 0 && canon(prev) === canon(p.v), is = trig ? stateWanted(node, p.v) : any.includes(String(p.v));
    if (same) return;
    // (a condition with no wait is as true in the one state it names as in the other)
    if (is && cur && !trig && !sp.forMs) return;
    close(p.t);
    if (is) cur = { t: p.t, came: i > 0 && (!trig || stateAnswers(node, prev, p.v)) };
  });
  close(to);
  const len = (s) => s.end - s.t, came = spans.filter((s) => s.came), span = to - pts[0].t;
  return {
    as: sp.as, numeric: sp.numeric, forMs: sp.forMs, from: pts[0].t, days: span / 864e5,
    all: came.length, n: came.filter((s) => len(s) >= sp.forMs).length,
    longest: spans.reduce((m, s) => Math.max(m, len(s)), 0),
    share: span > 0 ? Math.min(1, spans.reduce((a, s) => a + Math.max(0, len(s) - sp.forMs), 0) / span) : 0,
    lo, hi, blind: span - known, none: known === 0,
  };
}

// How often each of an automation's conditions stopped it (0.39.0). stops: its stops as the integration keeps them, one by one
// ([[when (s), the step it stopped at]], oldest first: days.py); from: the start of the time looked at (ms); edited: when its
// configuration last changed (s): a step's place is that of the configuration it ran with, so nothing before that counts; cut
// (0.39.0b11): when the last one that isn't kept any more was (s; a few hundred are): only from then on are they all there.
// → { from: since when these count (ms), cut: they count from there because earlier ones aren't kept, all, by: { the place of the top-level condition: how often }, other: stopped at a step
//     that isn't one of them }. A condition inside another counts for the one it is in.
export function stopsBy(stops, from, edited, cut) {
  const since = Math.max(from || 0, edited ? edited * 1000 : 0), gone = cut ? cut * 1000 + 1 : 0, start = Math.max(since, gone), by = {};
  let all = 0, other = 0;
  (Array.isArray(stops) ? stops : []).forEach((x) => {
    if (!Array.isArray(x) || !(x[0] * 1000 >= start)) return;
    all++;
    const m = typeof x[1] === 'string' && /^condition\/(\d+)(\/|$)/.exec(x[1]);
    if (m) by[+m[1]] = (by[+m[1]] || 0) + 1; else other++;
  });
  return { from: start, cut: gone > since, all, by, other };
}
