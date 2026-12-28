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

// ---- (0.39.0b11, U09) by the trigger's own rules: each held against the sandbox playing the same history to an automation with that
// trigger, which starts it as often as is said (or as often as it lasted the wait)
const at0 = Date.UTC(2026, 2, 1, 12), rowsOf = (l) => l.map(([t, s, a]) => Object.assign({ s, lu: at0 / 1000 + t }, a ? { a } : {}));
async function fires(node, l, end) {
  const id = node.entity_id, st = (s, a) => ({ state: s, attributes: a || {} }), auto = 'automation.x', states = { [id]: st(l[0][1], l[0][2]), [auto]: st('on') };
  const eng = new L.Sandbox({ states, items: [{ id: auto, cfg: { alias: 'x', mode: 'parallel', max: 50, triggers: [node], actions: [] } }], now: at0 + l[0][0] * 1000, tz: 'UTC', tpl: async () => ({ ok: false }), resolve: () => [], fetch: async () => null, name: (x) => x });
  await eng.start();
  for (const [t, s, a] of l.slice(1)) { const ms = at0 + t * 1000 - eng.now; if (ms > 0) await eng.advance(ms); await L.sbxDoStep(eng, { op: 'set', id, state: s, attrs: a || {}, whole: true }); }
  await eng.advance(at0 + end * 1000 - eng.now);
  return eng.log.filter((e) => e.kind === 'trigger').length;
}
const X = 'binary_sensor.x', K = 'climate.x', N = 'sensor.x', onoff = [[0, 'off'], [10, 'on'], [20, 'off'], [30, 'unavailable'], [40, 'on'], [50, 'off'], [60, 'on']], modes = [[0, 'idle'], [10, 'heat'], [70, 'cool'], [130, 'idle'], [200, 'heat'], [290, 'idle']];
const nums = [[0, '18'], [10, '22'], [20, '19'], [30, 'unavailable'], [40, '25'], [50, 'x'], [60, '26'], [70, '17'], [80, '21']];
const CASES = [
  ['it starts', { trigger: 'state', entity_id: X, to: 'on' }, onoff, 3], ['what it was before that is left out', { trigger: 'state', entity_id: X, to: 'on', not_from: 'off' }, onoff, 1], ['... all of them', { trigger: 'state', entity_id: X, to: 'on', not_from: ['off', 'unavailable'] }, onoff, 0],
  ['only where it comes from', { trigger: 'state', entity_id: X, from: 'on' }, onoff, 2], ['what it becomes is left out', { trigger: 'state', entity_id: X, not_to: ['off', 'unavailable'] }, onoff, 3],
  ['two states it can become, one after the other: each is its own', { trigger: 'state', entity_id: K, to: ['heat', 'cool'] }, modes, 3], ['... and the wait begins again between them', { trigger: 'state', entity_id: K, to: ['heat', 'cool'], for: { seconds: 90 } }, modes, 1], ['... a minute each lasts a minute', { trigger: 'state', entity_id: K, to: ['heat', 'cool'], for: 60 }, modes, 3],
  ['a number, by way of unavailable and of what is no number', { trigger: 'numeric_state', entity_id: N, above: 20 }, nums, 3], ['... and staying there', { trigger: 'numeric_state', entity_id: N, above: 20, for: 9 }, nums, 3], ['... for longer', { trigger: 'numeric_state', entity_id: N, above: 20, for: 15 }, nums, 1],
  ['an attribute', { trigger: 'state', entity_id: K, attribute: 'fan', to: 'high' }, [[0, 'heat', { fan: 'low' }], [10, 'heat', { fan: 'high' }], [20, 'cool', { fan: 'high' }], [30, 'cool', { fan: 'low' }], [40, 'cool', { fan: 'high' }]], 2],
];
(async () => {
  for (const [what, node, l, want] of CASES) {
    const e = L.evidenceOf(node, 'trigger', rowsOf(l), at0, at0 + 400e3), said = e && (e.forMs ? e.n : e.all), did = await fires(node, l, 400);
    check(`evidence, as the sandbox starts it: ${what}`, said === want && did === want, { said, did, want });
  }
  const q = L.evidenceOf({ trigger: 'numeric_state', entity_id: N, above: 20 }, 'trigger', rowsOf([[0, 'unavailable'], [50, 'unknown']]), at0, at0 + 100e3), w = L.evidenceOf({ trigger: 'numeric_state', entity_id: N, above: 20 }, 'trigger', rowsOf([[0, '10'], [50, '12']]), at0, at0 + 100e3);
  check('evidence: no number in all that time is nothing to go by; a week of numbers below it is "never"', q.none === true && q.all === 0 && w.none === false && w.all === 0 && w.blind === 0, [q, w]);
  const half = L.evidenceOf({ condition: 'state', entity_id: X, state: 'on' }, 'condition', rowsOf([[0, 'on'], [40, 'unavailable'], [80, 'off']]), at0, at0 + 100e3);
  check('evidence: for how long it wasn\'t known is said beside how much of the time it was true', half.blind === 40e3 && Math.abs(half.share - 0.4) < 1e-9 && half.none === false, half);
  const cw = (f) => L.evidenceOf(Object.assign({ condition: 'state', entity_id: K, state: ['heat', 'cool'] }, f), 'condition', rowsOf(modes), at0, at0 + 400e3);
  check('evidence: a condition with a wait: since when it is so begins again at each change of its state', Math.abs(cw({}).share - 210 / 400) < 1e-9 && Math.abs(cw({ for: 50 }).share - 60 / 400) < 1e-9, [cw({}).share, cw({ for: 50 }).share]);
  check('evidence: a trigger that says only what it comes from, or what it isn\'t to become, is something the past can speak to', !!L.evSpec({ trigger: 'state', entity_id: X, from: 'on' }, 'trigger') && !!L.evSpec({ trigger: 'state', entity_id: X, not_to: 'off' }, 'trigger'));
})();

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
  // (0.39.0b11, U12) earlier ones that aren't kept: it counts from where they are all there, and says that it does
  const cut = L.stopsBy(stops, T0, null, (T0 + H) / 1000), was = L.stopsBy(stops, T0, (T0 + 3.5 * H) / 1000, (T0 + H) / 1000), long = L.stopsBy(stops, T0, null, (T0 - 2 * H) / 1000);
  check('stops: with earlier ones let go, only from then on are they counted, and it is said', cut.cut === true && cut.from > T0 + H && cut.from < T0 + 2 * H && cut.all === 5 && cut.by[0] === 1, cut);
  check('stops: ... let go before the time looked at, or before it was last changed, that is no matter', was.cut === false && was.from === T0 + 3.5 * H && long.cut === false && long.all === 6, [was, long]);
  check('stops: none kept is none', L.stopsBy(undefined, T0, null).all === 0 && L.stopsBy([], T0, 5).all === 0);
}
