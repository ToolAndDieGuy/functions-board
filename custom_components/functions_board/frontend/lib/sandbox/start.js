// The sandbox: what a scenario starts from (0.39.0b16, two outside reviews of the rebuilt sandbox). One form of it, for whoever makes one (a run
// kept as a check, a stretch of recorded history) and whoever plays one (Checks, Compare, Show, Try variations). All that a state of Home
// Assistant is has its place here, and so has what isn't in a state: what led up to it. Each is there because it is known; what isn't there isn't:
//   { entity: { state, attributes, all, left, age, still, seen, whose, was, unkept, ran, kinds } }
//   all          these are all the attributes it had, but for those in left. Not there: it may have had others
//   left         the names of attributes it had that weren't kept: they were too long, or the recorder leaves them out
//   age, still, seen   for how long its state had been this when the scenario began, for how long nothing of it had been another, and how long
//                before it was last heard of (ms). Said of the scenario's start and not as a time of day, so a scenario tried at another hour is
//                still the same one. Not there: it has been so since the scenario began at the latest, and that is all there is to say
//   whose        whose doing it was: 1 a person's, 2 what something else led to (a run, most often), 3 both, 0 neither. Never which person
//   was, unkept, ran   what it was before, which of its attributes the recorder leaves out, and when it was started (pastevents.py async_led, which
//                looked it up; bench/underway.py, which plays it: a door open for three of the five minutes, a run in the middle of its delay)
//   kinds        what an attribute is that a text or a list doesn't say (a time, a color)
//   of           of an automation or a script: the version of it this is all of (asrun.py). Played as another, what that one was in the middle of is worked out
// What isn't known goes to the bench as not known (asBegun), where whoever goes by it is noted (bench/unsure.py), so nothing here is made up for it.
// Two reviews found eleven parts of a state that were lost on the way, each in another place, and each time the sandbox went on as if there
// were nothing to know. tests/backend/test_start.py asks Home Assistant what a state has, and holds this form to having a place for all of it.
import { EXACT_RE } from '../constants.js';
import { START_ATTR, START_BYTES, START_MAX, START_RAN, START_SET_UP, START_WAS } from '../limits.js';

const ms = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : null);
// from when until `at`. (Later than that: it became so after the scenario began, so this isn't since when it was so then)
const before = (at, x) => { const t = typeof x === 'number' ? x : Date.parse(x); return Number.isFinite(t) && t <= at ? Math.round(at - t) : null; };
const sizeOf = (x) => { try { const j = JSON.stringify(x); return j == null ? Infinity : j.length; } catch (e) { return Infinity; } };
const LONG = 200, strs = (l) => (Array.isArray(l) ? l : []).filter((n) => typeof n === 'string' && n);
const names = (l) => [...new Set(strs(l).filter((n) => n.length <= LONG))].sort();
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

// what one of these is set up with, which its state says beside what it is: how long a timer runs, what a select can be. Home Assistant goes by
// it for whatever it is told to do
export const setUp = (id) => ({ timer: 'duration', select: 'options', input_select: 'options' })[id.split('.')[0]];

// what led up to it, as far as each row of it can be read and there is room, the last first: what comes after that isn't known either
const num = (x) => typeof x === 'number' && Number.isFinite(x), flags = (x) => (Number.isInteger(x) && x >= 0 && x <= 3 ? x : null);
const wasOf = (l) => { let n = START_WAS; const i = l.findIndex((r) => (n -= sizeOf(r)) < 0 || !(Array.isArray(r) && r.length === 6 && num(r[0]) && (r[1] == null || typeof r[1] === 'string') && (r[2] == null || r[2] === false || isObj(r[2])) && (r[3] == null || num(r[3])) && (r[4] == null || flags(r[4]) != null) && (r[5] == null || num(r[5])))); return i < 0 ? l : l.slice(0, i); };
// (after 0.39.0b16) how far that run had come: what it was handed, and its steps (traces.py: went). All of it or none: a part of it would be another run
const toldOf = (x) => (isObj(x) && sizeOf(x) <= START_RAN && (x.vars == null || isObj(x.vars)) && (x.names == null || (Array.isArray(x.names) && x.names.every((n) => typeof n === 'string')))
  && (x.steps == null || (Array.isArray(x.steps) && x.steps.every((s) => Array.isArray(s) && s.length === 3 && typeof s[0] === 'string' && num(s[1]) && (s[2] == null || typeof s[2] === 'string')))) ? [some({ vars: x.vars, names: x.names, steps: x.steps })] : []);
const ranOf = (l) => l.filter((r) => Array.isArray(r) && num(r[0]) && (r[1] == null || typeof r[1] === 'string')).map((r) => [r[0], r[1] == null ? null : r[1].slice(0, 300), ...toldOf(r[2])]);
const byWhom = (s) => (isObj(s.context) ? (s.context.user_id ? 1 : 0) + (s.context.parent_id ? 2 : 0) : flags(s.whose));

// one entity as it was at a moment (at), from its state as Home Assistant has it or as it goes to the bench (asBegun), or from one of these
export function startOf(s, at) {
  const own = s.last_changed == null && !s.recorded, since = (k, t) => (s.late ? null : own ? ms(s[k]) : before(at, s[t]));
  const attributes = Object.assign({}, s.attributes), age = since('age', 'last_changed'), still = since('still', 'last_updated'), seen = since('seen', 'last_reported');
  // (it was last another since it became so, and last heard of since then)
  const least = (...l) => Math.min(...l.filter((x) => x != null));
  const kept = (s.recorded ? strs(s.unkept) : []).concat(strs(s.left)).filter((k) => !(k in attributes)), all = (own ? s.all === true : s.recorded ? Array.isArray(s.unkept) : !s.more) && !kept.some((k) => k.length > LONG);
  const left = names(kept), kinds = isObj(s.kinds) ? Object.fromEntries(Object.entries(s.kinds).filter(([k, v]) => k in attributes && typeof v === 'string' && v.length < 40)) : {};
  return Object.assign({ state: String(s.state), attributes }, all ? { all } : {}, left.length ? { left } : {},
    some({ age, still: still == null ? null : least(age, still), seen: seen == null ? null : least(age, still, seen), whose: s.late ? null : byWhom(s) }),
    Array.isArray(s.was) ? { was: wasOf(s.was) } : {}, Array.isArray(s.was) && Array.isArray(s.unkept) ? { unkept: names(s.unkept) } : {}, Array.isArray(s.ran) ? { ran: ranOf(s.ran) } : {}, typeof s.of === 'string' && s.of.length < 40 ? { of: s.of } : {}, Object.keys(kinds).length ? { kinds } : {});
}
// ... as it is kept: each attribute there is room for, and the names of those there isn't. need: something went by it, so what is long is kept too
export function startKept(id, s, need, at) {
  const of = startOf(s, at), left = strs(of.left), attributes = {}, own = setUp(id);
  let room = START_BYTES;
  Object.entries(of.attributes).map(([k, v]) => [k, v, sizeOf(v) + k.length]).sort((a, b) => a[2] - b[2]).forEach(([k, v, n]) => {
    if (n <= room && (n <= START_ATTR || need || (k === own && n <= START_SET_UP))) { attributes[k] = v; room -= n; } else left.push(k);
  });
  // (in the order they were in, whichever were looked at first)
  of.attributes = Object.fromEntries(Object.keys(of.attributes).filter((k) => k in attributes).map((k) => [k, attributes[k]]));
  if (left.length) of.left = names(left);
  // (a name too long to keep: there was more to it, and nobody can say what)
  if (left.some((k) => k.length > LONG)) delete of.all;
  return of;
}
// one that is made up from another: with this of it another. What had led up to the other didn't lead up to this one; and since when it is in another
// state, and whose doing that was, nobody can say
export function startWith(s, o) {
  const out = Object.assign(startOf(s), o);
  ['was', 'unkept', 'ran'].concat(String(out.state) !== String(s.state) ? ['age', 'still', 'seen', 'whose'] : []).forEach((k) => { delete out[k]; });
  return out;
}
// ... "what if this had been that": in this state instead, for as long as it was in the other
export const startIf = (s, state) => Object.assign(startWith(startOf(s), {}), { state: String(state) });
// ... an automation or a script put there, turned on or off as the scenario begins, by whoever asks: it is in the middle of nothing, and has listened for nothing yet
export const startNew = (s, state) => ({ state, attributes: Object.assign({}, s.attributes, { current: 0 }), all: true, age: 0, still: 0, seen: 0, whose: 1 });
// (after 0.39.0b16) How things are, with nothing under way: as Home Assistant has them right after it started. For whoever asks what a function can do, and not what
// comes of a thing done now (Explore, a conflict looked for): a script that was in the middle of a run as the search began, of another function even, left every scenario
// of it one that couldn't be told. The values stay as they are: automations have listened for nothing yet, scripts aren't running, no timer runs.
// ids: the automations and scripts played → { states, rested: [those that were in the middle of something] }
export function startRest(states, ids, at) {
  const out = Object.assign({}, states), rested = [], mine = new Set(ids);
  Object.keys(states).forEach((id) => {
    const s = states[id], kind = id.split('.')[0], a = (s && s.attributes) || {};
    if (!s || !['automation', 'script', 'timer'].includes(kind)) return;
    const busy = kind === 'automation' ? a.current > 0 : kind === 'script' ? s.state === 'on' : s.state === 'active';
    if (busy) rested.push(id);
    if (!busy && !mine.has(id)) return;
    const { all, left } = startOf(s, at), attributes = Object.assign({}, a, kind === 'timer' ? {} : { current: 0 });
    if (kind === 'timer') ['remaining', 'finishes_at'].forEach((k) => { delete attributes[k]; });
    out[id] = asBegun(id, Object.assign({ state: kind === 'automation' ? s.state : kind === 'script' && s.state === 'on' ? 'off' : kind === 'timer' ? 'idle' : s.state, attributes, age: 0, still: 0, seen: 0, whose: 0 }, all ? { all } : {}, left ? { left } : {}), at);
  });
  return { states: out, rested };
}
// one that was stored, or comes from elsewhere: all of it is known to this board. (Home Assistant's own state as it hands it out, in a check
// written by hand or a very old one, is no part of a newer board's: what isn't gone by of it says nothing of the scenario)
const PARTS = new Set(['state', 'attributes', 'all', 'left', 'age', 'still', 'seen', 'whose', 'was', 'unkept', 'ran', 'kinds', 'of', 'entity_id', 'last_changed', 'last_updated', 'last_reported', 'context']);
export const startKnown = (s) => Object.keys(s).every((k) => PARTS.has(k)) && ['left', 'was', 'unkept', 'ran'].every((k) => s[k] == null || Array.isArray(s[k]));

// What a check starts from, by one rule for every way one is made (0.39.0b9; a new one, one recorded again, what Explore or Try variations
// found): what its first recording had, never swapped for what the home is now; what is needed to say anything of it (what the run read, what
// its expectations and the function's rules name); and, while there is room, the rest of the function's pieces. (A rule's entity was left out, so
// every such check asked to be recorded again, for ever; and one recorded again lost a state it had, of a piece no longer on the board.)
// states: what this run started from, with what was looked up of it (engine.js: real), at: when that was; had: { id: one of these }; need, more: ids
// → { start, unknown: the ones needed that nothing knows }
export function checkStart(states, { at, had = {}, need = [], more = [] } = {}) {
  const start = {}, unknown = [], asked = new Set(need);
  const keep = (k, v) => { if (EXACT_RE.test(k) && !start[k] && v) start[k] = startKept(k, v, asked.has(k), at); };
  Object.entries(had).forEach(([k, v]) => keep(k, v));
  asked.forEach((k) => { if (states[k]) keep(k, states[k]); else if (EXACT_RE.test(k) && !start[k]) unknown.push(k); });
  more.forEach((k) => { if (Object.keys(start).length < START_MAX) keep(k, states[k]); });
  return { start, unknown };
}

// (0.39.0b16) One kept by an earlier version has its state and some of its attributes, and doesn't say what else there was to it, nor since when it was so:
// what goes by any of that can't be told, until the check is recorded again. Then the home says it, where that has it in the same state now; where it
// hasn't, it is taken as having just become so. That is told to whoever records it → { start, filled: [ids] }
export const startOld = (s) => !!s && !s.recorded && s.all !== true && ms(s.age) == null;
export function startAgain(start, states, now) {
  const filled = Object.keys(start || {}).filter((k) => startOld(start[k]));
  return { start: Object.assign({}, start, Object.fromEntries(filled.map((k) => {
    const s = start[k], live = states[k], same = live && String(live.state) === String(s.state), attributes = Object.assign({}, live && live.attributes, s.attributes);
    return [k, Object.assign(same ? startWith(startOf(live, now), { attributes }) : { state: String(s.state), attributes, age: 0, still: 0, seen: 0, whose: 0 }, { all: true })];
  }))), filled };
}

// one of these as the state of an entity a scenario that begins at `at` is played on: each part of it that isn't known isn't there, and more says that
// it may have had other attributes
export function asBegun(id, s, at) {
  const of = startOf(s, at), iso = (x) => (x == null ? null : new Date(at - x).toISOString()), { state, attributes, all, age, still, seen, left, ...rest } = of;
  // (one as the recorder has it: since when and the rest of it is asked there, as the scenario is played)
  if (s.recorded) return { entity_id: id, state, attributes, recorded: true };
  return Object.assign({ entity_id: id, state, attributes }, some({ last_changed: iso(age), last_updated: iso(still), last_reported: iso(seen) }), left ? { left } : {}, all ? {} : { more: true }, rest);
}
// all of them on top of the home's states → { states, lent: [ids that go by the home's own now for what they are set up with, which a check didn't keep] }. items: the
// automations and scripts of it. One that it says nothing of is on or off as the home has it now; what that is in the middle of here and now is nothing to it
export function begun(states, start, at, items = []) {
  const out = Object.assign({}, states), lent = [];
  items.forEach((id) => { if (out[id]) out[id] = Object.assign({}, out[id], { late: true }); });
  Object.entries(start || {}).forEach(([k, s]) => {
    const live = states[k], b = asBegun(k, s, at), own = setUp(k), here = own && ((live || {}).attributes || {})[own];
    if (here != null && b.attributes[own] == null) {
      b.attributes[own] = here;
      // (after 0.39.2: what one is set up with is no part of a recorded day. Home Assistant never records a select's options, and such a day is played in the home as it
      // is set up now, its automations and helpers too)
      if (!s.recorded) lent.push(k);
      if (b.left) b.left = b.left.filter((n) => n !== own);
    }
    out[k] = b;
  });
  return { states: out, lent };
}
// what was looked up of how one of the home's began (bench/host.py), put to it. (Its times come in seconds, as Home Assistant counts them)
export function startLed(s, led) {
  const { last_changed, last_updated, last_reported, ...rest } = led, iso = (t) => (t == null ? null : new Date(t * 1000).toISOString());
  return Object.assign({}, s, some({ last_changed: iso(last_changed), last_updated: iso(last_updated), last_reported: iso(last_reported) }), rest);
}
