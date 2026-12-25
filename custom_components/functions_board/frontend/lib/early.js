// Trouble seen early (0.39.0): each automation held to its own usual, never to a number that fits none. Pure.
//   blocked  something keeps setting it off, and the same condition has stopped it every time for a week or more
//   stopped  it ran in a rhythm of its own, and has been quiet for far longer than it ever was in between; or for clearly longer,
//            when it was changed in that quiet (edited says when)
//   slower   its last run took much longer than its own runs do. One that always takes long is as usual
// Each is worth a look, never an error. A stretch when it was turned off, or when nobody was listening, isn't its doing: nothing
// is said over one.
//
// item: { id, on, runs: [{ t, secs (null: not known or going) }], going: a run is going now, last: when it last ran (ms, null
//   never), made: when it was made (ms) or null, edited (ms or null), blind: [[from, to]] stretches off or unwatched,
//   traces: [{ start (ms), exec, step, error }] newest first }

const DAY = 864e5;
export const EARLY_WEEK = 7 * DAY;
// a rhythm: so many runs, over so many days
const RUNS_MIN = 6, SPAN_MIN = 3 * DAY;
// slower: so many earlier runs to go by, so many times their middle one, and so much longer at least
const SLOW_RUNS = 8, SLOW_TIMES = 3, SLOW_MIN = 30;

const middle = (xs) => { const s = xs.slice().sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
const meets = (list, from, to) => (list || []).some(([a, b]) => a < to && b > from);
// the runs of one automation as told by several, in order, each once (two within a second are one: told twice)
export function earlyRuns(...lists) {
  const all = lists.flat().filter((r) => r && Number.isFinite(r.t)).sort((a, b) => a.t - b.t), out = [];
  all.forEach((r) => { const p = out[out.length - 1]; if (p && r.t - p.t < 1000) { if (p.secs == null && r.secs != null) p.secs = r.secs; } else out.push({ t: r.t, secs: r.secs == null ? null : r.secs }); });
  return out;
}

export function earlyOf(x, now) {
  if (!x.on) return null;
  const tr = x.traces || [], shut = tr.filter((t) => t.exec === 'failed_conditions');
  // ---- nothing gets through
  if (tr.length >= 3 && shut.length === tr.length) {
    const since = x.last != null ? x.last : x.made, usual = longest(x.runs);
    if (since != null && now - since >= EARLY_WEEK && (usual == null || now - since > 2 * usual) && now - tr[0].start < EARLY_WEEK) {
      const steps = [...new Set(tr.map((t) => t.step || ''))];
      return { kind: 'blocked', id: x.id, since: x.last, made: x.last == null ? since : null, step: steps.length === 1 ? steps[0] : null, at: tr[0].start, edited: after(x.edited, x.last, now) };
    }
  }
  // ---- gone quiet
  const runs = x.runs || [], last = Math.max(x.last || 0, runs.length ? runs[runs.length - 1].t : 0);
  if (runs.length >= RUNS_MIN && last - runs[0].t >= SPAN_MIN && !x.going) {
    const long = longest(runs), quiet = now - last, edited = after(x.edited, last, now);
    if (!meets(x.blind, last, now) && (edited ? quiet > Math.max(1.5 * long, DAY / 2) : quiet > Math.max(3 * long, 2 * DAY))) return { kind: 'stopped', id: x.id, since: last, every: middle(gaps(runs)), long, edited };
  }
  // ---- slower than itself
  const done = runs.filter((r) => r.secs != null && r.secs >= 0), lastRun = runs[runs.length - 1], going = x.going && lastRun && lastRun.secs == null;
  const secs = going ? (now - lastRun.t) / 1000 : done.length ? done[done.length - 1].secs : null, before = (going ? done : done.slice(0, -1)).map((r) => r.secs);
  if (secs != null && before.length >= SLOW_RUNS && (going || done[done.length - 1] === lastRun)) {
    const usual = middle(before);
    if (secs > SLOW_TIMES * Math.max(usual, 1) && secs > 1.5 * Math.max(...before) && secs - usual >= SLOW_MIN) return { kind: 'slower', id: x.id, t: lastRun.t, secs: Math.round(secs), usual: Math.round(usual * 10) / 10, most: Math.max(...before), n: before.length, going: !!going, edited: after(x.edited, runs[Math.max(0, runs.length - 2)].t, now) };
  }
  return null;
}
// one run beside the others of the same automation: { usual (seconds) } when it took far longer than they do, else null
export function slowRun(runs, t, secs) {
  const others = (runs || []).filter((r) => Math.abs(r.t - t) >= 1000 && r.secs != null && r.secs >= 0).map((r) => r.secs);
  if (secs == null || others.length < SLOW_RUNS) return null;
  const usual = middle(others);
  return secs > SLOW_TIMES * Math.max(usual, 1) && secs > 1.5 * Math.max(...others) && secs - usual >= SLOW_MIN ? { usual } : null;
}
const gaps = (runs) => runs.slice(1).map((r, i) => r.t - runs[i].t);
const longest = (runs) => (runs && runs.length > 1 ? Math.max(...gaps(runs)) : null);
// it was changed in that stretch: when, else null
const after = (edited, from, to) => (edited != null && edited >= (from || 0) && edited <= to ? edited : null);

// its last run failed and it was changed shortly before: { edited } when every run since the change failed and the one before
// didn't, else null
export function failedSince(x) {
  const tr = x.traces || [], bad = (t) => t.exec === 'error' || !!t.error;
  if (x.edited == null || !tr.length || !bad(tr[0])) return null;
  const since = tr.filter((t) => t.start >= x.edited - 1000), was = tr.filter((t) => t.start < x.edited - 1000);
  return since.length && since.every(bad) && was.length && !bad(was[0]) ? { edited: x.edited } : null;
}

// what a word about it is about: another is another question. cfg: its configuration's mark
export const earlyKey = (f) => f.kind + '|' + f.id;
export const earlySig = (f, cfg) => (f.kind === 'stopped' ? String(Math.round(f.since / 1000)) : cfg || '');
export const earlyMeant = (f, cfg, aside) => { const r = (aside || {})[earlyKey(f)]; return r && r.level === 'meant' && r.sig === earlySig(f, cfg) ? r : null; };
