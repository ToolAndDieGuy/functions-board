// A conflict looked into (0.39.0): two automations that start from one thing and command another two ways (lib/health.js
// finds them, by reading the configs) may never do both at once: a condition may keep them apart. What says more than reading:
// whether it can be made to happen in the sandbox, and whether it has happened here. Pure: what is read comes in.
import { originOf } from './cause.js';
import { pairUp } from './pairs.js';
import { cmpBy } from './sandbox/compare.js';
import { seekLanes } from './sandbox/seek.js';
import { tplSig } from './tpltrue.js';
import { tzParts } from './sandbox/values.js';

// two commands this close together (ms) pull it two ways; further apart, the later one is just the next thing to happen
export const CONF_NEAR = 60000;
export const conflictKey = (c) => ['conflict', c.entity, c.a.who, c.b.who].join('|');
// what a word about it is about: what each does to it, and what they both start from: every such thing (0.39.0b3: a pair
// can share more than one, and a word said of one isn't said of another that comes later). Another of either is another question
// (0.39.0b4) idOf(entity) → what Home Assistant's registry knows it by, whatever it is called (none: its entity ID). A cause
// is told by that, so the word said of it holds when the thing they start from is renamed; its key follows a rename of the
// other three by itself (setaside.py)
const causeSig = (c, idOf) => (c.causes && c.causes.length > 1 ? [c.causes.map((x) => [idOf(x.key), (x.to || []).slice().sort()]).sort((p, q) => (p[0] < q[0] ? -1 : 1))] : [idOf(c.cause), (c.to || []).slice().sort()]);
const asIs = (k) => k;
export const conflictSig = (c, idOf) => { const of = idOf || asIs; return tplSig(JSON.stringify([...causeSig(c, (k) => of(k) || k), c.a.svc, c.a.value == null ? null : c.a.value, c.b.svc, c.b.value == null ? null : c.b.value])); };
// aside: { key: { level, sig, at, note } } → what was said of this conflict as it is now, or null
// (one said before 0.39.0b4 was said of its causes by their entity IDs: it holds as long as those are what they were)
export const conflictMeant = (c, aside, idOf) => { const r = (aside || {})[conflictKey(c)]; return r && r.level === 'meant' && (r.sig === conflictSig(c, idOf) || r.sig === conflictSig(c)) ? r : null; };

// ---- what set a run off, against what the two share (0.39.0b3)
// A conflict is the two pulling it two ways **from what they share**: each of the two commands comes of a run that one of
// their shared causes set off (the same change, or one occurrence of it each: the light turned on at a second motion while the
// first motion's turning off is still to come is the two fighting over it), or the very same occurrence set both off. Two that
// tell it close together from starts they don't share (one at the motion, the other at ten) are the ordinary order of things,
// or at most a lead: said apart, as "close together", and never as "it happens".
const causesIn = (c) => (c.causes && c.causes.length ? c.causes : [{ key: c.cause, to: c.to || [] }]);
const hms = (ms, tz) => { const q = tzParts(ms, tz); return [q.h, q.mi, q.s].map((x) => String(x).padStart(2, '0')).join(':'); };
// a trigger as the sandbox logged it firing, against one shared cause. (0.39.0b16: by what every line of one says, whatever the run was asked
// to tell. It was read from the run's variables, which a search doesn't ask for: what a time or an event set off was then nobody's)
const firedBy = (e, k, tz) => {
  const key = String(k.key || '');
  if (key.startsWith('time@')) return e.platform === 'time' && hms(e.t, tz) === key.slice(5);
  if (key.startsWith('event:')) return e.platform === 'event' && e.event === key.slice(6);
  return e.ent === key && (!(k.to || []).length || e.to == null || k.to.map(String).includes(String(e.to)));
};

// ... and as one is written
const trigOf = (e, tz) => {
  if (e.platform === 'time') return { key: 'time@' + hms(e.t, tz), to: null };
  if (e.platform === 'event' && e.event) return { key: 'event:' + e.event, to: null };
  return e.ent ? { key: e.ent, to: e.to == null ? null : [String(e.to)] } : null;
};
// in a run of the sandbox: each time one of the two told it → [{ who, t, lid, from, shared, trig }], in order. from: the one
// occurrence its run came of (cmpBy); shared: one of the shared causes set that run off; trig (0.39.0b11): what did, as a
// shared cause is written ({ key, to }), or null
const VALUE = ['value', 'temperature', 'option', 'position', 'percentage', 'hvac_mode', 'preset_mode'];
function toldIn(c, eng) {
  const told = [], at = new Map(eng.log.map((e) => [e.id, e])), tz = eng.tz || (eng.o && eng.o.tz) || 'UTC';
  eng.log.forEach((e) => {
    if (e.kind !== 'call' || !(e.ents || []).includes(c.entity)) return;
    const svc = String(e.svc || '').split('.')[1], d = e.data || {}, of = (x) => svc === x.svc && (x.value == null || VALUE.some((k) => d[k] != null && String(d[k]) === String(x.value)));
    if (!of(c.a) && !of(c.b)) return;
    const { root, from, trig } = cmpBy(eng.log, e.id), tg = trig != null ? at.get(trig) : null;
    if ((root === c.a.who && of(c.a)) || (root === c.b.who && of(c.b))) told.push({ who: root, t: e.t, lid: e.id, from, shared: !!tg && causesIn(c).some((k) => firedBy(tg, k, tz)), trig: tg ? trigOf(tg, tz) : null });
  });
  return told;
}
// → { t, until, first, then: { who, t }, mid, left: what it was after the first of them, and what it was left as, was: what it was
// before, same: one occurrence set both off }
const hitOf = (c, eng, told, i, first) => {
  const then = told[i], lane = seekLanes(eng)(c.entity), at = (lid) => lane.filter((s) => s.lid == null || s.lid < lid).pop().s;
  const next = told[i + 1], end = lane.filter((s) => s.t <= then.t && (s.lid == null || !next || s.lid < next.lid)).pop();
  return { t: first.t, until: then.t, first, then, was: at(first.lid), mid: at(then.lid), left: end ? end.s : null, same: first.from != null && first.from === then.from };
};
const ours = (x, y) => (x.from != null && x.from === y.from) || (x.shared && y.shared);
const pairIn = (c, eng, want) => {
  const told = toldIn(c, eng);
  for (let i = 1; i < told.length; i++) {
    const then = told[i], first = told.slice(0, i).reverse().find((x) => x.who !== then.who && then.t - x.t <= CONF_NEAR && ours(x, then) === want);
    if (first) return hitOf(c, eng, told, i, first);
  }
  return null;
};
// both told it within CONF_NEAR of each other, from what they share: the conflict
export const conflictGoal = (c) => (eng) => pairIn(c, eng, true);
// ... from starts they don't share: close together, and no more than that
export const conflictNear = (c) => (eng) => pairIn(c, eng, false);

// whether the logbook could show it: it keeps states, and a value kept only as an attribute (a thermostat's target) isn't one
const STATE_VALUE = new Set(['set_value', 'select_option', 'set_hvac_mode']);
export const conflictRecorded = (c) => c.how === 'opposite' || STATE_VALUE.has(c.a.svc);
// how close together (ms) two automations must have been set off to have been set off by one occurrence
export const CONF_SAME = 2000;
// what Home Assistant's logbook says set an automation off ("state of binary_sensor.motion", "time", "event 'door_bell'"),
// against one shared cause. at: when it was set off (ms), tz: the home's time zone (a time is told by the clock)
const saidBy = (source, k, at, tz) => {
  const said = String(source || ''), src = said.toLowerCase(), key = String(k.key || '');
  if (!src) return false;
  // (0.39.0b12) "time" alone names no time: with no start to go by, or no zone to read its clock in, nothing says that it was this one
  if (key.startsWith('time@')) return /^time\b/.test(src) && !/pattern/.test(src) && at != null && !!tz && (Math.abs(secsOf(hms(at, tz)) - secsOf(key.slice(5))) <= CONF_SAME / 1000);
  // (its whole name, as it is written: a "door_bell_test" is no "door_bell", and neither is a "DOOR_BELL")
  if (key.startsWith('event:')) return said.replace(/^event/i, 'event') === `event '${key.slice(6)}'`;
  return new RegExp('(^|[^a-z0-9_.])' + key.toLowerCase().replace(/[.]/g, '\\.') + '($|[^a-z0-9_.])').test(src);
};
// (0.39.0b12) two set off by "time" within a moment of each other were set off by the clock, which is one thing for all of a home: it is no
// more than that unless the time is the one the two share
const CLOCK = /^time\b/i;
const secsOf = (t) => { const [h, m, s] = t.split(':').map(Number); return h * 3600 + m * 60 + s; };
// in the logbook's rows of the entity and of the two automations: each time one of the two changed it and the other changed
// it to something else within CONF_NEAR → { seen, near }, each [{ t, first: { who, state }, then: { who, state }, gap }],
// newest first. seen (0.39.0b3): from what they share: the logbook says a shared cause set each of the two off (the
// automation's own row, or what the change's row says of it), or both were set off within CONF_SAME by the same thing.
// near: the rest, which is one after the other and proves nothing shared; where the logbook doesn't say what set one off,
// nothing can be said of it. (0.39.0b11) What a change's own row says set its run off is that run's (they share a context): it goes
// before any start of that automation from earlier on, which may have been another run. first and then say what set each off, as
// the logbook has it (by: '' where it doesn't say)
export function conflictPast(c, rows, tz) {
  const by = (r) => { const o = originOf(r); return o.kind === 'run' && (o.key === c.a.who || o.key === c.b.who) ? { who: o.key, source: o.source || '' } : null; };
  const all = (rows || []).filter(Boolean), ms = (r) => Math.round(+r.when * 1000);
  // when each automation was set off, and by what, oldest first
  const starts = new Map([c.a.who, c.b.who].map((w) => [w, all.filter((r) => r.entity_id === w && r.state == null && r.source != null).map((r) => ({ t: ms(r), source: String(r.source) })).sort((x, y) => x.t - y.t)]));
  const startOf = (x) => { const l = (starts.get(x.who) || []).filter((s) => s.t <= x.t + 500 && (!x.source || s.source === x.source)); return l.pop() || (x.source ? { t: null, source: x.source } : null); };
  // the starts of the two that one occurrence set off: by the same thing at the same time, one of the one's for one of the other's
  const ones = pairUp(starts.get(c.a.who), starts.get(c.b.who), CONF_SAME, { same: (p, q) => p.source === q.source }), oneOf = (p, q) => !!p && !!q && (ones.get(p) === q || ones.get(q) === p);
  const list = all.filter((r) => r.state != null && (r.entity_id == null || r.entity_id === c.entity)).map((r) => { const o = by(r); return { t: ms(r), who: o && o.who, source: o && o.source, state: String(r.state) }; }).sort((x, y) => x.t - y.t);
  const shared = (s) => !!s && causesIn(c).some((k) => saidBy(s.source, k, s.t, tz));
  const seen = [], near = [];
  for (let i = 1; i < list.length; i++) {
    const y = list[i], x = list[i - 1];
    if (!(y.who && x.who && x.who !== y.who && x.state !== y.state && y.t - x.t <= CONF_NEAR)) continue;
    const sx = startOf(x), sy = startOf(y), one = oneOf(sx, sy) && (!CLOCK.test(sx.source) || (shared(sx) && shared(sy))), side = (z, s) => ({ who: z.who, state: z.state, by: s ? s.source : '' });
    (one || (shared(sx) && shared(sy)) ? seen : near).push({ t: x.t, first: side(x, sx), then: side(y, sy), gap: y.t - x.t, same: one });
    i++;
  }
  return { seen: seen.reverse(), near: near.reverse() };
}
export const conflictSeen = (c, rows, tz) => conflictPast(c, rows, tz).seen;
// (0.39.0b11) the two endings of one that was made to happen, each as what a check would expect: [{ who, x }], whoever told it first
// first; [] where nothing tells them apart (the state is the same after both). hit: conflictGoal's
const VALUE_ATTR = { set_temperature: 'temperature', set_cover_position: 'current_position', set_valve_position: 'current_position', set_percentage: 'percentage', set_preset_mode: 'preset_mode' };
export function conflictEnds(c, hit) {
  const of = (who) => (who === c.a.who ? c.a : c.b), attr = c.how === 'values' && !conflictRecorded(c) ? VALUE_ATTR[c.a.svc] : null;
  if (c.how === 'values' && !conflictRecorded(c) && !attr) return [];
  const ends = [[hit.first.who, hit.mid], [hit.then.who, hit.left]].map(([who, s]) => ({ who, x: attr ? { k: 'attr', id: c.entity, attr, state: String(of(who).value) } : { k: 'state', id: c.entity, state: s == null ? null : String(s) } }));
  return ends.some((e) => e.x.state == null) || ends[0].x.state === ends[1].x.state ? [] : ends;
}
// how sure it is: seen here, made to happen in the sandbox, or only possible
export const conflictLevel = (r) => (r && r.seen && r.seen.length ? 'seen' : r && r.hit ? 'sandbox' : 'maybe');
