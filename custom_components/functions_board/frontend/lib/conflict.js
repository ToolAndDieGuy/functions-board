// A conflict looked into (0.39.0): two automations that start from one thing and command another two ways (lib/health.js
// finds them, by reading the configs) may never do both at once: a condition may keep them apart. What says more than reading:
// whether it can be made to happen in the sandbox, and whether it has happened here. Pure: what is read comes in.
import { originOf } from './cause.js';
import { cmpBy } from './sandbox/compare.js';
import { seekLanes } from './sandbox/seek.js';
import { tplSig } from './tpltrue.js';

// two commands this close together (ms) pull it two ways; further apart, the later one is just the next thing to happen
export const CONF_NEAR = 60000;
export const conflictKey = (c) => ['conflict', c.entity, c.a.who, c.b.who].join('|');
// what a word about it is about: what each does to it, and the cause they share. Another of either is another question
export const conflictSig = (c) => tplSig(JSON.stringify([c.cause, (c.to || []).slice().sort(), c.a.svc, c.a.value == null ? null : c.a.value, c.b.svc, c.b.value == null ? null : c.b.value]));
// aside: { key: { level, sig, at, note } } → what was said of this conflict as it is now, or null
export const conflictMeant = (c, aside) => { const r = (aside || {})[conflictKey(c)]; return r && r.level === 'meant' && r.sig === conflictSig(c) ? r : null; };

// in a run of the sandbox: both told it, within CONF_NEAR of each other → { t, until, first, then: { who, t }, left: what it was
// left as, was: what it was before } or null
const VALUE = ['value', 'temperature', 'option', 'position', 'percentage', 'hvac_mode', 'preset_mode'];
export const conflictGoal = (c) => (eng) => {
  const told = [];
  eng.log.forEach((e) => {
    if (e.kind !== 'call' || !(e.ents || []).includes(c.entity)) return;
    const svc = String(e.svc || '').split('.')[1], d = e.data || {}, of = (x) => svc === x.svc && (x.value == null || VALUE.some((k) => d[k] != null && String(d[k]) === String(x.value)));
    if (!of(c.a) && !of(c.b)) return;
    const { root } = cmpBy(eng.log, e.id);
    if ((root === c.a.who && of(c.a)) || (root === c.b.who && of(c.b))) told.push({ who: root, t: e.t, lid: e.id });
  });
  for (let i = 1; i < told.length; i++) {
    const then = told[i], first = told.slice(0, i).reverse().find((x) => x.who !== then.who);
    if (!first || then.t - first.t > CONF_NEAR) continue;
    const lane = seekLanes(eng)(c.entity), at = (lid) => lane.filter((s) => s.lid == null || s.lid < lid).pop().s;
    const next = told[i + 1], end = lane.filter((s) => s.t <= then.t && (s.lid == null || !next || s.lid < next.lid)).pop();
    return { t: first.t, until: then.t, first, then, was: at(first.lid), left: end ? end.s : null };
  }
  return null;
};

// whether the logbook could show it: it keeps states, and a value kept only as an attribute (a thermostat's target) isn't one
const STATE_VALUE = new Set(['set_value', 'select_option', 'set_hvac_mode']);
export const conflictRecorded = (c) => c.how === 'opposite' || STATE_VALUE.has(c.a.svc);
// in the logbook's rows of the entity: each time one of the two changed it and the other changed it to something else within
// CONF_NEAR → [{ t, first: { who, state }, then: { who, state }, gap }], newest first
export function conflictSeen(c, rows) {
  const by = (r) => { const o = originOf(r); return o.kind === 'run' && (o.key === c.a.who || o.key === c.b.who) ? o.key : null; };
  const list = (rows || []).filter((r) => r && r.state != null && (r.entity_id == null || r.entity_id === c.entity)).map((r) => ({ t: Math.round(+r.when * 1000), who: by(r), state: String(r.state) })).sort((x, y) => x.t - y.t);
  const out = [];
  for (let i = 1; i < list.length; i++) {
    const y = list[i], x = list[i - 1];
    if (y.who && x.who && x.who !== y.who && x.state !== y.state && y.t - x.t <= CONF_NEAR) { out.push({ t: x.t, first: { who: x.who, state: x.state }, then: { who: y.who, state: y.state }, gap: y.t - x.t }); i++; }
  }
  return out.reverse();
}
// how sure it is: seen here, made to happen in the sandbox, or only possible
export const conflictLevel = (r) => (r && r.seen && r.seen.length ? 'seen' : r && r.hit ? 'sandbox' : 'maybe');
