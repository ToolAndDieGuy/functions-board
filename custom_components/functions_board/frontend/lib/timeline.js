// The timeline (0.37.0, the rebuild's third phase): one model for every list of what happened: History's rows (the
// logbook, the traces and the stored runs), a Why? chain and the sandbox's log. Pure. A row is
// { id, t, kind, key, tone, cause, from }:
//   kind   state | run | call | event | test | cond | wait | note | user | edit | check | other (TL_KINDS; 0.39.0: a change to the
//          function itself, and what its checks said)
//   key    the piece it is about (a box's key), or null
//   tone   '' | 'ok' | 'err' | 'warn' (aborted, timed out, a warning) | 'run' (going: started, still running, paused) |
//          'muted' (didn't fire, was skipped, stopped)
//   cause  the id of the row that led to it, when its source says so (the sandbox does), else null
//   from   the source's own entry, for the words (each view writes its own sentences)
import { pairUp } from './pairs.js';
import { srcKey } from './wiring.js';

export const TL_KINDS = ['state', 'run', 'call', 'event', 'test', 'cond', 'wait', 'note', 'user', 'edit', 'check', 'other'];
// the tabs over a timeline, and the kinds each keeps (null: every kind); a note is kept by every tab
export const TL_FILTERS = { all: null, run: ['run'], state: ['state'], call: ['call', 'event'], test: ['test'] };

const errOf = (r) => !!(r && (r.error || r.err || r.script_execution === 'error' || r.exec === 'error'));
const WARN = new Set(['aborted', 'timeout', 'failed_wait']);
// how a run ended, from Home Assistant's own word for it (script_execution; the debugger keeps it as exec). One a condition
// stopped is what somebody asking "why didn't it?" came for: a line like any other, not the faintest (0.39.0b8)
// ('gone': it ran, and how it ended isn't known any more)
const endOf = (r) => { const x = r && (r.script_execution || r.exec); return errOf(r) ? 'err' : !x || x === 'finished' || x === 'gone' ? 'ok' : WARN.has(x) ? 'warn' : x === 'failed_conditions' ? '' : 'muted'; };

// ---- each source's entries as rows

// a row of the debugger (ui/debug.js: state, run, call, log, test, watch, note)
const DBG_KIND = { state: 'state', log: 'state', run: 'run', call: 'call', test: 'test', watch: 'test', note: 'note', edit: 'edit', check: 'check' };
export function tlFromDebug(e) {
  const kind = DBG_KIND[e.kind] || 'other';
  const tone = kind === 'check' ? (e.row.failed.length ? 'err' : e.row.unsure.length ? 'warn' : 'ok') : kind === 'edit' ? (e.row.kind === 'switch_failed' ? 'err' : '') : e.slow && endOf(e) === 'ok' ? 'warn' : kind !== 'run' ? '' : e.nt ? 'muted' : !e.exec && e.state === 'running' ? 'run' : endOf(e);
  return { id: e.id, t: e.t || 0, kind, key: e.key || null, tone, cause: null, from: e };
}
// an entry of the sandbox's log (lib/sandbox/engine.js: its cause is the entry that led to it). What you did there is a
// person's doing; a trigger is a run starting and a run its end; a question waits for you. The tone is the color the
// sandbox gives the row: going (a start, a pause), failed (a check not met, a run that ended in an error), a warning
// (a warned note, an action it doesn't know, a question) and muted (a run stopped or cancelled).
const SBX_KIND = { state: 'state', trigger: 'run', run: 'run', call: 'call', did: 'user', event: 'event', mqtt: 'event', cond: 'cond', pause: 'wait', wait: 'wait', delay: 'wait', ask: 'wait', note: 'note' };
const sbxTone = (e) => {
  switch (e.kind) {
    case 'trigger': case 'pause': return 'run';
    case 'cond': return e.ok ? 'ok' : 'err';
    case 'call': return e.unknown && !e.msg ? 'warn' : '';
    case 'run': return e.outcome === 'error' ? 'err' : !e.outcome || e.outcome === 'finished' ? 'ok' : 'muted';
    case 'ask': return 'warn';
    case 'state': case 'did': case 'event': case 'mqtt': return '';
    default: return e.warn ? 'warn' : '';
  }
};
export function tlFromSandbox(e) {
  return { id: e.id, t: e.t || 0, kind: SBX_KIND[e.kind] || 'other', key: e.key || null, tone: sbxTone(e), cause: e.cause != null ? e.cause : null, from: e };
}
// a step of a Why? chain (lib/cause.js, newest first: each step's cause is the one after it)
const CZ_KIND = { state: 'state', run: 'run', user: 'user', action: 'call', device: 'other', event: 'event', trigger: 'other', gone: 'note', more: 'note' };
export function tlFromCause(steps) {
  return (steps || []).map((s, i, all) => ({ id: 'cz:' + i, t: s.t || 0, kind: CZ_KIND[s.kind] || 'other', key: s.key || null, tone: '', cause: i + 1 < all.length ? 'cz:' + (i + 1) : null, from: s }));
}

// ---- the tabs

export function tlFilter(rows, tab) {
  const kinds = TL_FILTERS[tab] || null;
  return (rows || []).filter((r) => !kinds || r.kind === 'note' || kinds.includes(r.kind));
}
// how many rows each tab keeps (a note counts in none)
export function tlCounts(rows) {
  const out = {}, real = (rows || []).filter((r) => r.kind !== 'note');
  Object.entries(TL_FILTERS).forEach(([tab, kinds]) => { out[tab] = real.filter((r) => !kinds || kinds.includes(r.kind)).length; });
  return out;
}

// ---- what led to a row

// By the rows' own cause ids (the sandbox's log, a Why? chain): oldest first, ending with the row asked for. A cause
// that isn't there, or a loop, ends it; at most `max` rows.
export function tlChain(rows, id, max = 12) {
  const by = new Map((rows || []).map((r) => [r.id, r])), out = [], seen = new Set();
  let cur = by.get(id);
  while (cur && !seen.has(cur.id) && out.length < max) { out.unshift(cur); seen.add(cur.id); cur = cur.cause != null ? by.get(cur.cause) : null; }
  return out;
}

// By what the debugger's entries say of themselves (they carry no cause ids: the logbook gives each row only its
// origin). entries: the debugger's own, in time order. The chain that led to e0, oldest first:
//  - a change or a call made by an automation or script: that one's latest run before it (within ten minutes)
//  - a run: the change, test or call on what triggered it (its source), within a minute before
//  - a change a person made: the test or call on it, within five seconds before
// An entry is used once; a note is never a step; at most 12 steps back. (0.37.2) steps.guess: the ids of steps found
// only a moment after what they led to (see last()), said as "probably".
export function tlDebugChain(entries, e0) {
  const list = entries || [], steps = [e0], seen = new Set([e0.id]);
  // (0.37.2, N33) the newest at or before what it led to; only when there is none, one logged up to 150 ms after it
  // (two sources' times can disagree by that much), and that step is a guess: steps.guess holds its id
  const guess = [];
  const last = (pred, before, within) => {
    let after = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const x = list[i];
      if (x === before || seen.has(x.id) || x.kind === 'note') continue;
      if (x.t > before.t) { if (!after && x.t <= before.t + 150 && pred(x)) after = x; continue; }
      if (before.t - x.t > (within || 600000)) break;
      if (pred(x)) return x;
    }
    if (after) guess.push(after.id);
    return after;
  };
  let cur = e0;
  for (let n = 0; n < 12 && cur; n++) {
    let prev = null;
    if (cur.by && (cur.by.kind === 'auto' || cur.by.kind === 'script') && cur.by.key && cur.by.key !== cur.key) prev = last((x) => x.kind === 'run' && x.key === cur.by.key, cur);
    if (!prev && cur.kind === 'run') { const src = srcKey(cur.src); if (src) prev = last((x) => (x.kind === 'state' || x.kind === 'test' || x.kind === 'call') && x.key === src, cur, 60000); }
    if (!prev && cur.kind === 'state' && cur.by && cur.by.kind === 'user') prev = last((x) => (x.kind === 'test' || x.kind === 'call') && (x.key === cur.key || (x.ents || []).includes(cur.key)), cur, 5000);
    if (!prev) break;
    steps.unshift(prev); seen.add(prev.id); cur = prev;
  }
  steps.guess = guess;
  return steps;
}

// ---- what a chain lights on the board

// steps: rows or entries with a key, oldest first. has(key): is it a box on the board. edges: the board's arrows
// ({ id, from, to }). Returns the boxes in the order they light (one after another: the same box twice in a row is
// one) and, for each move from one to the next, the arrow between them, either way round (null when none is drawn).
export function tlLit(steps, has, edges) {
  const keys = [], es = [];
  (steps || []).forEach((s) => { if (s && s.key && has(s.key) && keys[keys.length - 1] !== s.key) keys.push(s.key); });
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i], e = (edges || []).find((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a));
    es.push(e ? e.id : null);
  }
  return { keys, edges: es };
}
// what is lit once `at` of its boxes are (1 … keys.length): those boxes, the arrows between them, and the newest as
// "now". At the end a run's own path (run: { keys, edges }, what its trace says it reached) lights with it.
export function tlLitAt(lit, at, run) {
  const n = Math.max(lit.keys.length, 1), i = Math.max(1, Math.min(at, n));
  const keys = new Set(lit.keys.slice(0, i)), edges = new Set(lit.edges.slice(0, i - 1).filter(Boolean));
  if (i >= lit.keys.length && run) { (run.keys || []).forEach((k) => keys.add(k)); (run.edges || []).forEach((x) => edges.add(x)); }
  return { at: i, of: n, keys, edges, now: lit.keys[i - 1] || null, done: i >= lit.keys.length };
}

// ---- stepping through a list

// ids: the rows that can be picked, in the list's order. cur: the one picked (or null). dir: first | back | forward |
// last. Returns { id, n, of } (n counted from 1; id null when the list is empty). Stepping stops at the ends.
export function tlStep(ids, cur, dir) {
  const list = ids || [], of = list.length;
  if (!of) return { id: null, n: 0, of: 0 };
  const at = list.indexOf(cur);
  const i = dir === 'first' ? 0 : dir === 'last' ? of - 1 : dir === 'back' ? (at < 0 ? of - 1 : Math.max(0, at - 1)) : dir === 'forward' ? (at < 0 ? 0 : Math.min(of - 1, at + 1)) : Math.max(0, at);
  return { id: list[i], n: i + 1, of };
}

// ---- the latest events (0.39.0b7): Home Assistant's recorder keeps what happened, for ten days unless told otherwise, so
// History keeps nothing of its own. It reads backwards from now, a longer stretch each time, until it has enough: a busy
// function's hundred are in the last hour, and a quiet one's cost next to nothing to look for over a month.
export const HIST_LATEST = 100;
export const HIST_SPANS = [1, 6, 24, 72, 240, 720];  // hours
// where to read from next, everything since `from` having been read (null: as far back as it looks)
export function histOlder(now, from) {
  const at = HIST_SPANS.map((h) => now - h * 36e5).find((t) => t < from - 60000);
  return at == null ? null : at;
}
// how the runs of one automation ended whose traces Home Assistant no longer keeps (five an automation), from the runs the
// integration keeps. entries: every run of it in the list ([{ t }], those with a trace too: each stands for one of the kept) →
// Map(entry → { exec, secs }); 'gone' when nobody knows
export function runsEnded(entries, kept) {
  const of = pairUp(entries || [], kept || [], 2000);
  return new Map((entries || []).map((e) => { const r = of.get(e); return [e, { exec: (r && r.how) || 'gone', secs: r && r.secs != null ? r.secs : null }]; }));
}
// the times a condition stopped an automation, as the integration keeps them ([[when, step]]), that no run of the list
// ([{ t, exec }]: its traces) says already: [{ t, step }], oldest first. A run that got past its conditions says nothing of a stop
// just before it. Those from before it was last changed are of other conditions.
export function stopsUnsaid(stops, entries, edited) {
  const all = (Array.isArray(stops) ? stops : []).filter((x) => Array.isArray(x) && typeof x[0] === 'number').map(([at, step]) => ({ t: Math.round(at * 1000), step: edited && at < edited ? null : step }));
  const said = pairUp(all, entries || [], 1500, { same: (x, e) => !e.exec || e.exec === 'failed_conditions' });
  return all.filter((x) => !said.has(x)).sort((a, b) => a.t - b.t);
}
