// The sandbox: what really happened, from history: replayed, and compared with what the sandbox did.
import { REPLAY_MAX } from '../limits.js';
import { runsOf } from './outcome.js';
import { pastStep } from './past.js';
// ---- replay from history (0.11.2): Home Assistant's history (history/history_during_period, compressed rows: s
// the state, a its attributes, lu and lc the times in seconds) made into what the sandbox needs. o: { inputs (read
// by the function: their real changes are replayed), outputs (only changed by it: compared), autos (its automations:
// their runs, from last_triggered, compared), from, to (ms), max (changes at most) }. Returns the states at the start,
// the steps (time passing, then each input's change, in order), what the outputs and automations really did, how
// many changes there were and whether they were cut at max.
// (0.37.2) Only what the recorder shows is used, and what it doesn't show is said:
//  - N10: a state at the start is a row at or before the start (include_start_time_state gives one). One whose first
//    row is later wasn't recorded then: it starts unknown, and that row is a change like the others (it was made the
//    start, which invented an earlier state and dropped the change);
//  - N11: each change is the whole state as recorded (whole: its attributes replace the ones before, so one removed
//    is gone);
//  - N12: what has no rows at all is "not recorded" (known), never compared as the same; and a replay cut at max is
//    compared only up to where it was cut.
// (0.39.0) o.events, o.starts: what isn't a state (lib/sandbox/past.js), in its place among the changes; o.short: only part of
// them could be read, so it stops there (ms).
// known: { id: 'yes' | 'late' (not at the start) | 'none' (no rows) }; at: when a cut replay stops.
export const histT = (r) => Math.round(((r.lu != null ? r.lu : r.lc) || 0) * 1000);
export function sbxHistory(hist, o) {
  const start = {}, changes = [], real = {}, runs = {}, known = {}, max = o.max || REPLAY_MAX;
  const rows = (id) => (Array.isArray(hist && hist[id]) ? hist[id] : []);
  // each row's state with the attributes as they stand (a row without "a" keeps the last; "a": {} is none)
  const walk = (id, each) => { let A = {}; rows(id).forEach((r, i) => { if (r.a && typeof r.a === 'object') A = r.a; each({ t: histT(r), lu: r.lu, lc: r.lc != null ? r.lc * 1000 : histT(r), state: String(r.s), attributes: Object.assign({}, A) }, i); }); };
  // (0.39.0b16) whose doing a change was, as Home Assistant recorded it (o.whose: { entity: [[when, by, the start of its run, how], …] }, pastevents.py):
  // the row of that very time, by the recorder's own number. Not there: it says nothing of it
  const by = new Map(Object.entries(o.whose || {}).map(([id, l]) => [id, new Map(l.map((w) => [w[0], w]))]));
  const whose = (x) => { const w = by.has(x.id) && by.get(x.id).get(x.lu); return !w ? {} : Object.assign(w[1] == null ? {} : { who: { by: w[1], run: w[2] == null ? null : w[2] * 1000 } }, w[3] == null ? {} : { whose: w[3] }); };
  const ins = new Set(o.inputs || []), outs = new Set(o.outputs || []);
  // the start: a row at or before it (Home Assistant writes the start's row at the start; a millisecond's slack for
  // its time in seconds). (0.37.1, a fourth review: 26) A row later than that, even within the first second, is a
  // change of the period, and the start isn't known (a second's slack took a change at +0.5 s for the start)
  const at0 = (x) => x.t <= o.from + 1;
  [...ins, ...(o.outputs || []), ...(o.autos || [])].forEach((id) => {
    const r = rows(id);
    known[id] = !r.length ? 'none' : at0({ t: histT(r[0]) }) ? 'yes' : 'late';
    walk(id, (x, i) => { if (i === 0 && at0(x)) start[id] = { state: x.state, attributes: x.attributes, recorded: true }; });
    // not recorded at the start: unknown then, not borrowed from now (an input's later rows are its changes). (0.37.1, a
    // third review: 27) an output too: a toggle or a count from it went from how it is today
    if (known[id] !== 'yes' && (ins.has(id) || outs.has(id))) start[id] = { state: 'unknown', attributes: {} };
  });
  (o.scripts || []).forEach((id) => walk(id, (x, i) => { if (i === 0 && at0(x) && !start[id]) start[id] = { state: x.state, attributes: x.attributes, recorded: true }; }));
  ins.forEach((id) => walk(id, (x, i) => { if ((i > 0 || !at0(x)) && x.t > o.from && x.t <= o.to) changes.push(Object.assign({ id }, x)); }));
  const end = o.short != null ? Math.min(o.to, o.short) : o.to;
  [...(o.events || []), ...(o.starts || []).map((x) => Object.assign({ start: x.id }, x))].forEach((x) => { if (x.t > o.from && x.t <= o.to) changes.push({ t: x.t, step: pastStep(x), start: x.start }); });
  if (end < o.to) changes.splice(0, changes.length, ...changes.filter((x) => x.t <= end));
  changes.sort((a, b) => a.t - b.t);
  // (0.39.0b12) what is played: as many as it can take, and all of the last moment: what happened together isn't taken apart
  let most = Math.min(max, changes.length);
  while (most && most < changes.length && changes[most].t === changes[most - 1].t) most++;
  const over = changes.length > most, cut = over || end < o.to, steps = [], play = changes.slice(0, most);
  // (0.37.2, N12) a cut replay is compared only as far as it went
  const until = over ? play[most - 1].t : end;
  (o.outputs || []).forEach((id) => {
    const out = [];
    walk(id, (x, i) => { if ((i > 0 || !at0(x)) && x.t > o.from && x.t <= until && (!out.length || out[out.length - 1].s !== x.state)) out.push({ t: x.t, s: x.state }); });
    real[id] = out;
  });
  (o.autos || []).forEach((id) => {
    const out = [];
    let last = null;
    // (0.37.1, a third review: 26) the first row is the run before the period only when it is at its start: a later first
    // row whose last run falls inside the period is a run of the period (it was taken as the start, and the run lost)
    // (0.37.1, a fourth review: 26) told by the run's own time: a last_triggered inside the period is a run of it,
    // whichever row carries it; one before it is the run before; the same time again is the same run
    walk(id, (x) => { const lt = x.attributes.last_triggered; if (lt && lt !== last) { const t = Date.parse(lt); if (t > o.from && t <= until) out.push({ t }); } last = lt; });
    runs[id] = out;
  });
  let tAt = o.from;
  play.forEach((x) => {
    if (x.t > tAt) steps.push({ op: 'advance', ms: x.t - tAt });
    tAt = Math.max(tAt, x.t);
    steps.push(x.step || Object.assign({ op: 'set', id: x.id, state: x.state, attrs: x.attributes, whole: true }, whose(x)));
  });
  if (!over && until > tAt) steps.push({ op: 'advance', ms: until - tAt });
  // (0.39.0b11) what the record has of each input, for whoever wants to know what the replay went by: { id, known, first: when its
  // record begins (ms; null: it has none), n: how many of its changes were played }; and of each automation how many of its starts were
  // taken as recorded: { id, n }
  const played = new Map(), begun = new Map();
  play.forEach((x) => { const [m, k] = x.start ? [begun, x.start] : [played, x.id]; if (k) m.set(k, (m.get(k) || 0) + 1); });
  const cover = [...ins].map((id) => ({ id, known: known[id], first: rows(id).length ? histT(rows(id)[0]) : null, n: played.get(id) || 0 })), startsOf = [...begun].map(([id, n]) => ({ id, n }));
  // (n: how many were played, starts: how many of those are starts taken as recorded)
  return { start, steps, real, runs, known, n: play.length, starts: startsOf.reduce((n, x) => n + x.n, 0), cut, until, cover, startsOf };
}
// what the sandbox did against what the home did: per output, its states in order (each within slack ms of the
// real one); per automation, its runs. [{ id, kind: 'state' | 'runs', real, here, same, first: the first that
// differs }]. (0.37.2, N12) One the recorder has nothing on is { recorded: false, same: null }: not known, never "the
// same"; what the sandbox did after a cut replay stopped isn't compared.
export function sbxCompare(h, log, slack) {
  const sl = slack == null ? 60e3 : slack, out = [], until = h.until == null ? Infinity : h.until;
  const near = (a, b) => Math.abs(a - b) <= sl;
  const none = (id) => h.known && h.known[id] === 'none';
  // (0.37.1, a third review: 26) recorded only from later on: what came before isn't known, so agreeing so far is not
  // "the same" (recorded: 'partly', same: null); a difference is still one
  const part = (id, x) => (h.known && h.known[id] === 'late' && x.same ? Object.assign(x, { same: null, recorded: 'partly' }) : x);
  Object.entries(h.real).forEach(([id, real]) => {
    if (none(id)) { out.push({ id, kind: 'state', real, here: [], same: null, recorded: false, first: null }); return; }
    const here = [];
    log.filter((e) => e.kind === 'state' && e.key === id && e.by !== 'you' && (e.t == null || e.t <= until)).forEach((e) => { if (!here.length || here[here.length - 1].s !== String(e.to)) here.push({ t: e.t, s: String(e.to) }); });
    let first = null;
    for (let i = 0; i < Math.max(real.length, here.length) && !first; i++) if (!real[i] || !here[i] || real[i].s !== here[i].s || !near(real[i].t, here[i].t)) first = { i, real: real[i] || null, here: here[i] || null };
    out.push(part(id, { id, kind: 'state', real, here, same: !first, first }));
  });
  Object.entries(h.runs).forEach(([id, real]) => {
    if (none(id)) { out.push({ id, kind: 'runs', real, here: [], same: null, recorded: false, first: null }); return; }
    const here = runsOf(id, log).began.filter((x) => x.t <= until);
    let first = null;
    for (let i = 0; i < Math.max(real.length, here.length) && !first; i++) if (!real[i] || !here[i] || !near(real[i].t, here[i].t)) first = { i, real: real[i] || null, here: here[i] || null };
    out.push(part(id, { id, kind: 'runs', real, here, same: !first, first }));
  });
  return out;
}
