// Edit's evidence (lib/evidence.js): a trigger or condition on one entity, as it is written now, held against that entity's
// recorded history: how often it happened, how often it lasted the wait, how much of the time it was true.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');

const H = 3600e3, M = 60e3, T0 = Date.UTC(2026, 2, 1), T1 = T0 + 7 * 24 * H;
const at = (ms) => (T0 + ms) / 1000;
// a door: open three times (4 min, 12 min, 40 min), the first of them already open when the days begin
const door = [{ s: 'on', lu: at(-H) }, { s: 'off', lu: at(4 * M) }, { s: 'on', lu: at(2 * H) }, { s: 'off', lu: at(2 * H + 12 * M) }, { s: 'unavailable', lu: at(3 * H) }, { s: 'off', lu: at(3 * H + M) },
  { s: 'on', lu: at(5 * H) }, { s: 'off', lu: at(5 * H + 40 * M) }];
// a temperature: 18 → 22 → 19 → 25 → 20, an hour each, and nothing after
const temp = [18, 22, 19, 25, 20].map((s, i) => ({ s: String(s), lu: at(i * H), a: { humidity: 40 + i } }));

const spec = (n, sec) => L.evSpec(n, sec);
check('evidence: the past can speak to a state or a number of one entity written as fixed values, and to nothing else',
  !!spec({ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }, 'trigger') && !!spec({ platform: 'numeric_state', entity_id: ['sensor.t'], above: 20 }, 'trigger') && !!spec({ condition: 'state', entity_id: 'binary_sensor.door', state: 'on' }, 'condition')
  && !spec({ trigger: 'state', entity_id: ['a.b', 'c.d'], to: 'on' }, 'trigger') && !spec({ trigger: 'numeric_state', entity_id: 'sensor.t', above: 'input_number.x' }, 'trigger') && !spec({ trigger: 'numeric_state', entity_id: 'sensor.t', value_template: '{{ 1 }}', above: 2 }, 'trigger')
  && !spec({ trigger: 'time', at: '07:00' }, 'trigger') && !spec({ trigger: 'state', entity_id: 'a.b', to: 'on', for: '{{ 5 }}' }, 'trigger') && !spec({ action: 'light.turn_on' }, 'action') && !spec('{{ true }}', 'condition') && !spec({ trigger: 'numeric_state', entity_id: 'sensor.t' }, 'trigger'));
check('evidence: ... and the entities a config\'s steps need the history of, each once', L.evEnts([{ node: { trigger: 'state', entity_id: 'b.b', to: 'on' }, sec: 'trigger' }, { node: { condition: 'state', entity_id: 'a.a', state: 'on' }, sec: 'condition' }, { node: { trigger: 'state', entity_id: 'b.b', to: 'off' }, sec: 'trigger' }, { node: { trigger: 'state', entity_id: 'c.c' }, sec: 'trigger' }, { node: { delay: 5 }, sec: 'action' }]).join() === 'a.a,b.b');

const open = (f) => L.evidenceOf(Object.assign({ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }, f), 'trigger', door, T0, T1);
const o0 = open({});
check('evidence: a trigger happened as often as it came to be so within the days: what it already was at their start didn\'t begin there', o0 && o0.all === 2 && o0.n === 2 && o0.forMs === 0, o0);
const o5 = open({ for: '00:05:00' }), o15 = open({ for: { minutes: 15 } }), o60 = open({ for: 3600 });
check('evidence: with a wait, how often it lasted that long: as the wait grows, fewer do, down to none', o5.all === 2 && o5.n === 2 && o15.n === 1 && o60.n === 0 && o60.all === 2, [o5, o15, o60]);
check('evidence: ... and the longest it was so, of any time', o60.longest === 40 * M && o5.longest === 40 * M, o60);
const fromOff = open({ from: 'off' }), fromGone = open({ from: 'unavailable' });
check('evidence: a trigger that asks what it was before counts only what came from that', fromOff.all === 2 && fromGone.all === 0, [fromOff, fromGone]);
check('evidence: a state trigger that names no state is left alone: it starts at every change, of an attribute too', L.evSpec({ trigger: 'state', entity_id: 'binary_sensor.door' }, 'trigger') === null && L.evSpec({ trigger: 'state', entity_id: 'binary_sensor.door', for: 60 }, 'trigger') === null);

const cond = (f) => L.evidenceOf(Object.assign({ condition: 'state', entity_id: 'binary_sensor.door', state: 'on' }, f), 'condition', door, T0, T1);
const c0 = cond({}), c30 = cond({ for: '00:30:00' });
check('evidence: a condition is true a share of the time', Math.abs(c0.share - (56 * M) / (7 * 24 * H)) < 1e-9, c0);
check('evidence: ... with a wait, only once it has lasted that long', Math.abs(c30.share - (10 * M) / (7 * 24 * H)) < 1e-9, c30);
check('evidence: a condition on several states is true in any of them', Math.abs(cond({ state: ['on', 'off'] }).share - (7 * 24 * H - M) / (7 * 24 * H)) < 1e-9, cond({ state: ['on', 'off'] }));

const num = (f, sec = 'trigger') => L.evidenceOf(Object.assign(sec === 'trigger' ? { trigger: 'numeric_state' } : { condition: 'numeric_state' }, { entity_id: 'sensor.t' }, f), sec, temp, T0, T0 + 5 * H);
const n20 = num({ above: 20 }), n23 = num({ above: 23 }), n30 = num({ above: 30 }), band = num({ above: 18.5, below: 21 });
check('evidence: a number above a threshold happened each time it crossed it', n20.all === 2 && n23.all === 1 && n30.all === 0, [n20, n23, n30]);
check('evidence: ... the least and the most it was are said, whatever the threshold', n30.lo === 18 && n30.hi === 25 && n20.numeric === true, n30);
check('evidence: a band is entered from either side', band.all === 2, band);
check('evidence: at the threshold itself is not above it', num({ above: 22 }).all === 1 && num({ below: 18 }).all === 0, [num({ above: 22 }), num({ below: 18 })]);
const nc = num({ above: 20 }, 'condition');
check('evidence: a number as a condition is true a share of the time', Math.abs(nc.share - 2 / 5) < 1e-9, nc);
const hum = num({ attribute: 'humidity', above: 42 });
check('evidence: an attribute is read from the rows\' attributes', hum.all === 1 && hum.lo === 40 && hum.hi === 44, hum);
const gap = L.evidenceOf({ trigger: 'numeric_state', entity_id: 'sensor.t', above: 20 }, 'trigger', [{ s: '25', lu: at(0) }, { s: 'unavailable', lu: at(H) }, { s: '25', lu: at(2 * H) }, { s: 'x', lu: at(3 * H) }], T0, T0 + 4 * H);
check('evidence: unavailable, or no number at all, is not above anything, and isn\'t the least it was', gap.all === 1 && gap.lo === 25 && gap.hi === 25, gap);

const late = L.evidenceOf({ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on' }, 'trigger', [{ s: 'off', lu: at(5 * 24 * H) }, { s: 'on', lu: at(6 * 24 * H) }], T0, T1);
check('evidence: recorded only from later on: the days are the days it is known for', Math.round(late.days) === 2 && late.all === 1 && late.from === T0 + 5 * 24 * H, late);
check('evidence: nothing recorded, or a step the past can\'t speak to, is no evidence', L.evidenceOf({ trigger: 'state', entity_id: 'a.b', to: 'on' }, 'trigger', [], T0, T1) === null && L.evidenceOf({ trigger: 'state', entity_id: 'a.b', to: 'on' }, 'trigger', undefined, T0, T1) === null && L.evidenceOf({ trigger: 'time', at: '07:00' }, 'trigger', door, T0, T1) === null);
const still = L.evidenceOf({ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', for: '01:00:00' }, 'trigger', [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(H) }], T0, T0 + 3 * H);
check('evidence: one that is still so lasts until now', still.all === 1 && still.n === 1 && still.longest === 2 * H, still);
const before = L.evidenceOf({ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', for: '00:30:00' }, 'trigger', [{ s: 'on', lu: at(-H) }, { s: 'off', lu: at(3 * H) }, { s: 'on', lu: at(4 * H) }, { s: 'off', lu: at(4 * H + M) }], T0, T1);
check('evidence: the longest it was so counts what was already so when the days began, from their start', before.all === 1 && before.n === 0 && before.longest === 3 * H, before);

// ---- how often each condition stopped its automation, from the integration's own record of stops (0.39.0)
{
  const S = (t, step) => [(T0 + t) / 1000, step];
  const stops = [S(-H, 'condition/0'), S(H, 'condition/0'), S(2 * H, 'condition/1'), S(3 * H, 'condition/1/conditions/0'), S(4 * H, 'condition/0'), S(5 * H, null), S(6 * H, 'action/0'), 'x', [NaN, 'condition/0']];
  const b = L.stopsBy(stops, T0, null);
  check('stops: each top-level condition with how often it stopped its automation in the time looked at', b.all === 6 && b.by[0] === 2 && b.from === T0, b);
  check('stops: ... a condition inside another counts for the one it is in', b.by[1] === 2, b);
  check('stops: ... a stop at a step that isn\'t a condition, or at none that is known, is counted apart', b.other === 2 && Object.keys(b.by).join() === '0,1', b);
  const e = L.stopsBy(stops, T0, (T0 + 2.5 * H) / 1000);
  check('stops: nothing from before its configuration last changed counts: a step\'s place was another\'s then', e.from === T0 + 2.5 * H && e.all === 4 && e.by[0] === 1 && e.by[1] === 1, e);
  check('stops: none kept is none', L.stopsBy(undefined, T0, null).all === 0 && L.stopsBy([], T0, 5).all === 0);
}
