// The sandbox: what a scenario starts from (0.39.0b16, an outside review of the rebuilt sandbox). One form of it, for whoever makes one (a run
// kept as a check, a stretch of recorded history) and whoever plays one (Checks, Compare, Show, Try variations):
//   { entity: { state, attributes, age, still, left } }
//   age, still   for how long its state had been this when the scenario began, and for how long nothing of it had been another (ms). Said of the
//                scenario's start and not as a time of day, so a scenario tried at another hour is still the same one. Not there: nobody wrote it
//                down. It has been so since the scenario began at the latest, and that is all that is known: "on for ten minutes" can't be told
//                of it before ten minutes of the scenario have gone by
//   left         the names of attributes it had that weren't kept: they were too long
// What isn't known isn't left out without a word: it goes to the bench as not known (asBegun: late, left), where whoever goes by it is noted
// (bench/unsure.py). Each of these was lost somewhere on its way: a check gave everything the age of the check, history gave a state recorded
// from before its start the age of that start, and a forecast of 900 characters was a sensor with no forecast.
import { EXACT_RE, canon } from '../constants.js';
import { START_ATTR, START_BYTES, START_MAX, START_SET_UP } from '../limits.js';

const ms = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : null);
// from when until `at`. (Later than that: it became so after the scenario began, so this isn't since when it was so then)
const before = (at, x) => { const t = typeof x === 'number' ? x : Date.parse(x); return Number.isFinite(t) && t <= at ? Math.round(at - t) : null; };
const sizeOf = (x) => { try { const j = JSON.stringify(x); return j == null ? Infinity : j.length; } catch (e) { return Infinity; } };
const names = (l) => [...new Set((Array.isArray(l) ? l : []).filter((n) => typeof n === 'string' && n && n.length <= 200))].sort();

// what one of these is set up with, which its state says beside what it is: how long a timer runs, what a select can be. Home Assistant goes by
// it for whatever it is told to do
export const setUp = (id) => ({ timer: 'duration', select: 'options', input_select: 'options' })[id.split('.')[0]];

// one entity as it was at a moment, from Home Assistant's own state of it (at: that moment), or from one of these. (late, left: it has been on the
// bench as one of these before)
export function startOf(s, at) {
  const own = s.last_changed == null, age = s.late ? null : own ? ms(s.age) : before(at, s.last_changed), still = s.late ? null : own ? ms(s.still) : before(at, s.last_updated || s.last_changed), left = names(s.left);
  return Object.assign({ state: String(s.state), attributes: Object.assign({}, s.attributes) }, age == null ? {} : { age, still: still == null ? age : Math.min(age, still) }, left.length ? { left } : {});
}
// ... as it is kept: each attribute there is room for, and the names of those there isn't. need: something went by it, so what is long is kept too
export function startKept(id, s, need, at) {
  const of = startOf(s, at), left = names(of.left), attributes = {}, own = setUp(id);
  let room = START_BYTES;
  Object.entries(of.attributes).map(([k, v]) => [k, v, sizeOf(v) + k.length]).sort((a, b) => a[2] - b[2]).forEach(([k, v, n]) => {
    if (n <= room && (n <= START_ATTR || need || (k === own && n <= START_SET_UP))) { attributes[k] = v; room -= n; } else left.push(k);
  });
  // (in the order they were in, whichever were looked at first)
  of.attributes = Object.fromEntries(Object.keys(of.attributes).filter((k) => k in attributes).map((k) => [k, attributes[k]]));
  delete of.left;
  return Object.assign(of, left.length ? { left: names(left) } : {});
}
// for how long it had been so at a moment, from since when the recorder has it so (w: [changed, updated], in seconds; pastevents.py: before). Home
// Assistant's own history gives a state from before a period the time that period begins, whenever it was
export const agesOf = (w, at) => (w && w[0] * 1000 <= at + 1 ? { age: Math.max(0, at - w[0] * 1000), still: Math.max(0, at - w[1] * 1000) } : {});
// one with something of it another, by whoever makes it so (a saved version has an automation off; a state turned the other way): since when, nobody says
export function startWith(s, o) {
  const out = Object.assign(startOf(s), o);
  if (String(o.state != null ? o.state : s.state) !== String(s.state)) { delete out.age; delete out.still; }
  return out;
}
// one that was stored, or comes from elsewhere: all of it is known to this board. (Home Assistant's own state as it hands it out, in a check
// written by hand or a very old one, is no part of a newer board's: what isn't gone by of it says nothing of the scenario)
const PARTS = new Set(['state', 'attributes', 'age', 'still', 'left', 'entity_id', 'last_changed', 'last_updated', 'last_reported', 'context']);
export const startKnown = (s) => Object.keys(s).every((k) => PARTS.has(k)) && (s.left == null || (Array.isArray(s.left) && s.left.every((n) => typeof n === 'string')));

// What a check starts from, by one rule for every way one is made (0.39.0b9; a new one, one recorded again, what Explore or Try variations
// found): what its first recording had, never swapped for what the home is now; what this run started from; what is needed to say anything of
// it (what the run read, what its expectations and the function's rules name); and, while there is room, the rest of the function's pieces. (A
// rule's entity was left out, so every such check asked to be recorded again, for ever; and one recorded again lost a state it had, of a piece
// no longer on the board.)
// states: the home's as the run started, at: when that was; had, rec: { id: one of these }; need, more: ids
// → { start, unknown: the ones needed that nothing knows }
export function checkStart(states, { at, had = {}, rec = {}, need = [], more = [] } = {}) {
  const start = {}, unknown = [], asked = new Set(need);
  const keep = (k, v) => { if (EXACT_RE.test(k) && !start[k] && v) start[k] = startKept(k, v, asked.has(k), at); };
  // (what a recording began with was kept before anyone knew what it would go by: what was too long then is taken from the home as it was)
  const whole = (k, v) => (v.left && states[k] && String(states[k].state) === String(v.state) ? states[k] : v);
  Object.entries(had).forEach(([k, v]) => keep(k, v));
  Object.entries(rec).forEach(([k, v]) => { if (asked.has(k)) keep(k, whole(k, v)); });
  asked.forEach((k) => { if (states[k]) keep(k, states[k]); else if (EXACT_RE.test(k) && !start[k]) unknown.push(k); });
  Object.entries(rec).concat(more.map((k) => [k, states[k]])).forEach(([k, v]) => { if (Object.keys(start).length < START_MAX) keep(k, v); });
  return { start, unknown };
}

// (0.39.0b16) One kept by an earlier version has neither since when it was so nor what was left out of it, and doesn't say so: what goes by either
// can't be told, until the check is recorded again. Then it takes both from the home, where that has it in the same state now; and is taken as
// having just become so where it hasn't, as every one of them was before → { start, filled: [ids] }
export const startOld = (s) => !!s && ms(s.age) == null && !s.left;
export function startAgain(start, states, now) {
  const filled = Object.keys(start || {}).filter((k) => startOld(start[k]));
  return { start: Object.assign({}, start, Object.fromEntries(filled.map((k) => {
    const s = start[k], live = states[k], of = live && String(live.state) === String(s.state) ? startOf(live, now) : null;
    return [k, Object.assign({}, of || s, { attributes: Object.assign({}, of && of.attributes, s.attributes) }, of && of.age != null ? {} : { age: 0, still: 0 })];
  }))), filled };
}

// one of these as the state of an entity a scenario that begins at `at` is played on. live: the home's own now, for one from before (startOld): an
// attribute the home's has and it hasn't may have been left out of it
export function asBegun(id, s, at, live) {
  const age = ms(s.age), known = age != null, iso = (t) => new Date(t).toISOString();
  const left = names((s.left || []).concat(startOld(s) && live ? Object.keys(live.attributes || {}).filter((k) => !(k in (s.attributes || {}))) : []));
  return Object.assign({ entity_id: id, state: String(s.state), attributes: Object.assign({}, s.attributes), last_changed: iso(known ? at - age : at), last_updated: iso(known ? at - (ms(s.still) == null ? age : Math.min(age, ms(s.still))) : at) },
    known ? {} : { late: true }, left.length ? { left } : {});
}
// all of them on top of the home's states → { states, lent: [ids that go by the home's own now for what they are set up with, which wasn't kept] }
export function begun(states, start, at) {
  const out = Object.assign({}, states), lent = [];
  Object.entries(start || {}).forEach(([k, s]) => {
    const live = states[k], b = asBegun(k, s, at, live), own = setUp(k), here = own && ((live || {}).attributes || {})[own];
    if (here != null && b.attributes[own] == null) {
      b.attributes[own] = here; lent.push(k);
      if (b.left) b.left = b.left.filter((n) => n !== own);
    }
    out[k] = b;
  });
  return { states: out, lent };
}
