// What a saved check can hold its run to (lib/sandbox/rules.js: every kind of rule), the search for a scenario that breaks one
// (lib/sandbox/seek.js), and a conflict looked into (lib/conflict.js). The rule "never together" has its own checks beside the
// comparison (tests/compare.test.js); what the sandbox itself does is held to Home Assistant's in tests/diff.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');

const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-01-12T00:00:00Z', last_updated: '2026-01-12T00:00:00Z' });
const TZ = 'America/New_York', T0 = Date.parse('2026-01-12T12:00:00Z');
const PUMP = 'switch.pump', WATER = 'binary_sensor.high_water', HEAT = 'light.den', AWAY = 'input_boolean.away', MOTION = 'binary_sensor.motion';
// lanes: seconds → states; a run's log for the kinds that count
const lane = (...xs) => xs.map(([t, s], i) => ({ t: t * 1000, s, lid: i ? t * 10 + i : null }));
const run = (x, lanes, end = 100, log = []) => L.runRule(L.cleanRule(x), (id) => lanes[id] || lane([0, null]), end * 1000, log);
const auto = (id, cfg) => ({ id: 'automation.' + id, cfg });
const set = (id, state) => ({ op: 'set', id, state }), wait = (ms) => ({ op: 'advance', ms });
const light = (svc, id = HEAT) => ({ action: `light.${svc}`, target: { entity_id: id } });
const on = (id, to, more) => Object.assign({ trigger: 'state', entity_id: id, to }, more);
const opts = (states, items) => ({ states, items, now: T0, tz: TZ, tpl: async () => ({ ok: false, err: 'none here' }), resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition', ask: () => Promise.resolve(false) });
const autoOn = (items) => Object.fromEntries(items.map((x) => [x.id, S('on')]));
const chk = (states, items, steps, expect) => L.runCheck(L.cleanCheck({ id: 'c1', name: 'c', at: T0, items: items.map((x) => x.id), start: states, steps, answers: [], expect }), opts(Object.assign(autoOn(items), states), items));
const seek = (states, items, goal, more = {}) => L.sbxSeek(() => new L.Sandbox(opts(Object.assign(autoOn(items), states), items)), goal, Object.assign({ max: 400, budget: 20000 }, L.sbxSeekOf(items.map((x) => x.cfg), TZ), more));

(async () => {
  // ---- what is kept of a rule
  const keep = (x) => JSON.stringify(L.cleanRule(x));
  check('rules: each kind is kept with its own parts and no others', keep({ k: 'atmost', id: PUMP, is: 'on', secs: 57600.4, other: AWAY, x: 1 }) === JSON.stringify({ k: 'atmost', id: PUMP, is: 'on', secs: 57600 })
    && keep({ k: 'within', id: PUMP, is: 'on', other: WATER, otherIs: 'on' }) === JSON.stringify({ k: 'within', id: PUMP, is: 'on', other: WATER, otherIs: 'on', secs: 10 })
    && keep({ k: 'hold', id: PUMP, is: 'on', other: AWAY }) === JSON.stringify({ k: 'hold', id: PUMP, other: AWAY, otherIs: 'on' }), [keep({ k: 'atmost', id: PUMP, is: 'on', secs: 57600.4 })]);
  check('rules: how many times is of a run, a message or a state, exactly when it doesn\'t say', keep({ k: 'times', id: 'automation.a', is: 'on', n: 2 }) === JSON.stringify({ k: 'times', id: 'automation.a', how: 'eq', n: 2 }) && keep({ k: 'times', id: PUMP, how: 'most' }) === JSON.stringify({ k: 'times', id: PUMP, is: 'on', how: 'most', n: 1 }), keep({ k: 'times', id: PUMP, how: 'most' }));
  check('rules: a kind it doesn\'t know, a missing half, less than none or no number at all isn\'t a rule', [{ k: 'never', id: PUMP }, { k: 'within', id: PUMP, is: 'on' }, { k: 'hold', id: PUMP, other: PUMP }, { k: 'atmost', id: PUMP, secs: -1 }, { k: 'times', id: PUMP, n: 'x' }, { k: 'toString', id: PUMP }].every((x) => L.cleanRule(x) === null));

  // ---- not for too long
  const most = { k: 'atmost', id: PUMP, is: 'on', secs: 10 };
  check('at most: exactly its time is allowed, a moment more isn\'t, from when it began; short times aren\'t added up', run(most, { [PUMP]: lane([0, 'off'], [5, 'on'], [15, 'off'], [16, 'on'], [20, 'off']) }).ok && run(most, { [PUMP]: lane([0, 'off'], [5, 'on'], [15.001, 'off']) }).at === 5000);
  check('at most: still on at the end counts for as long as it has been', run(most, { [PUMP]: lane([0, 'off'], [90, 'on']) }).ok && run(most, { [PUMP]: lane([0, 'off'], [89, 'on']) }).at === 89000);
  const un = run(most, { [PUMP]: lane([0, 'off'], [5, 'unavailable'], [20, 'off']) });
  check('at most: unavailable for longer than that could have been on: not a pass, and said from when until when', !un.ok && un.at === null && un.unsure[0].id === PUMP && un.unsure[0].from === 5000 && un.unsure[0].until === 20000, un);

  // ---- in time
  const soon = { k: 'within', id: PUMP, is: 'on', other: WATER, otherIs: 'on', secs: 10 };
  const wa = lane([0, 'off'], [20, 'on'], [60, 'off']);
  check('within: on time, right on it, on already, or only for a moment: it held', [lane([0, 'off'], [25, 'on']), lane([0, 'off'], [30, 'on']), lane([0, 'on']), lane([0, 'off'], [21, 'on'], [22, 'off'])].every((p) => run(soon, { [PUMP]: p, [WATER]: wa }).ok));
  const late = run(soon, { [PUMP]: lane([0, 'off'], [31, 'on']), [WATER]: wa }), never = run(soon, { [PUMP]: lane([0, 'off']), [WATER]: wa });
  check('within: late is broken, from when it was due until it came; never is broken to the end', !late.ok && late.at === 20000 && late.to === 31000 && !late.never && !never.ok && never.never === true && never.to === 100000, [late, never]);
  check('within: on before and off again just before it was due isn\'t on', !run(soon, { [PUMP]: lane([0, 'on'], [19, 'off']), [WATER]: wa }).ok);
  const cut = run(soon, { [PUMP]: lane([0, 'off']), [WATER]: lane([0, 'off'], [95, 'on']) });
  check('within: the run over before the time is up can\'t be told, and why is marked', !cut.ok && cut.at === null && cut.unsure[0].short === true, cut);
  const back = run(soon, { [PUMP]: lane([0, 'off']), [WATER]: lane([0, 'unavailable'], [20, 'on']) });
  check('within: high water back from unavailable may have been high before: can\'t be told', !back.ok && back.at === null && back.unsure[0].id === WATER, back);

  // ---- how many times
  const runs = (...o) => o.map((outcome, i) => ({ id: i + 1, t: (i + 1) * 1000, kind: 'run', key: 'automation.a', outcome }));
  const times = (n, how, log, id = 'automation.a') => run({ k: 'times', id, how, n }, {}, 100, log);
  check('times: a run its conditions stopped or its mode didn\'t start isn\'t one; one that failed is', times(1, 'eq', runs('stopped', 'finished', 'cancelled')).ok && times(1, 'eq', runs('finished', 'error')).count === 2 && !times(1, 'eq', runs('finished', 'error')).ok);
  check('times: one too many is broken at that one; too few, at the end', times(1, 'most', runs('finished', 'finished', 'finished')).at === 2000 && times(2, 'least', runs('finished')).few === true && times(2, 'least', runs('finished')).at === 100000 && times(0, 'eq', []).ok);
  const call = (svc, ents) => ({ id: 1, t: 1000, kind: 'call', key: 'automation.a', svc, ents });
  check('times: a message is counted by its action or by the entity it is sent to', times(1, 'eq', [call('notify.phone', [])], 'notify.phone').ok && times(1, 'eq', [call('notify.send_message', ['notify.phone'])], 'notify.phone').ok && !times(1, 'eq', [call('notify.other', [])], 'notify.phone').ok);
  const opens = { k: 'times', id: PUMP, is: 'on', how: 'eq', n: 1 };
  check('times: a state counts each time it comes to it, not that it begins with it', run(opens, { [PUMP]: lane([0, 'on'], [5, 'off'], [9, 'on']) }).ok && run(opens, { [PUMP]: lane([0, 'off'], [5, 'on'], [6, 'off'], [9, 'on']) }).at === 9000);
  check('times: back from unavailable to it may have been it all along: can\'t be told', run(opens, { [PUMP]: lane([0, 'off'], [5, 'unavailable'], [9, 'on']) }).unsure.length === 1);

  // ---- left alone
  const alone = { k: 'hold', id: HEAT, other: AWAY, otherIs: 'on' }, st = (id, t, from, to, by) => ({ id, t: t * 1000, kind: 'state', key: HEAT, from, to, by });
  const aw = { [AWAY]: [{ t: 0, s: 'off', lid: null }, { t: 10000, s: 'on', lid: 5 }] };
  check('hold: changed while it is so is broken, with what it became; changed before, by you, or to what it was isn\'t', run(alone, aw, 100, [st(9, 20, 'on', 'off')]).became === 'off' && [st(2, 5, 'on', 'off'), st(9, 20, 'on', 'off', 'you'), st(9, 20, 'on', 'on')].every((e) => run(alone, aw, 100, [e]).ok));
  check('hold: in the same moment, what came first decides', run(alone, aw, 100, [st(4, 10, 'on', 'off')]).ok && !run(alone, aw, 100, [st(6, 10, 'on', 'off')]).ok);

  // ---- in a check, on the engine
  const pump = [auto('pump', { triggers: [on(WATER, 'on', { for: { seconds: 8 } })], actions: [{ action: 'switch.turn_on', target: { entity_id: PUMP } }] })], dry = { [PUMP]: S('off'), [WATER]: S('off') };
  const w1 = await chk(dry, pump, [set(WATER, 'on'), wait(60000)], [soon]), w2 = await chk(dry, pump, [set(WATER, 'on'), wait(60000)], [Object.assign({}, soon, { secs: 7 })]), w3 = await chk(dry, pump, [set(WATER, 'on'), wait(5000)], [soon]);
  check('a check: the pump starts eight seconds after high water: within 10 passes, within 7 doesn\'t', w1.ok && !w2.ok && w2.res[0].to - w2.res[0].at === 8000 && !w2.unsure, [w1, w2.res]);
  check('a check: over before the time is up: unsure, and it says to let it run on', !w3.ok && /run on for longer/.test(w3.unsure || ''), w3.unsure);
  const r1 = await chk(dry, pump, [set(WATER, 'on'), wait(60000)], [{ k: 'times', id: 'automation.pump', how: 'eq', n: 1 }]), r2 = await chk(dry, pump, [set(WATER, 'on'), wait(60000)], [{ k: 'times', id: 'automation.gone', how: 'most', n: 1 }]);
  check('a check: how many times it ran; one the sandbox doesn\'t hold is unsure, not none', r1.ok && r1.res[0].count === 1 && !r2.ok && !!r2.unsure, [r1.res, r2.unsure]);
  const lone = await L.runCheck(L.cleanCheck({ id: 'c2', name: 'c', at: T0, items: ['automation.pump'], start: { [WATER]: S('off') }, steps: [set(WATER, 'on'), wait(60000)], answers: [], expect: [most] }), opts(Object.assign(autoOn(pump), dry), pump));
  check('a check: a rule of one entity the check left out is unsure too', !lone.ok && /pump/.test(lone.unsure || ''), lone.unsure);
  const moved = L.replaceInChecks([{ id: 'c1', name: 'c', at: T0, start: {}, items: [], steps: [], answers: [], expect: [soon, alone] }], { [WATER]: 'binary_sensor.sump', [AWAY]: 'input_boolean.out' });
  check('Replace follows both halves of every kind', JSON.stringify(moved).includes('binary_sensor.sump') && JSON.stringify(moved).includes('input_boolean.out') && !JSON.stringify(moved).includes(WATER), moved);

  // ---- looking for a way to break one
  const den = [auto('on', { triggers: [on(MOTION, 'on')], conditions: [], actions: [light('turn_on')] }), auto('off', { triggers: [on(MOTION, 'off', { for: { minutes: 5 } }), on(AWAY, 'on')], actions: [light('turn_off')] })];
  const home = { [HEAT]: S('off'), [MOTION]: S('off'), [AWAY]: S('off') }, together = L.cleanRule({ k: 'apart', id: HEAT, is: 'on', other: AWAY, otherIs: 'on', secs: 5 });
  const f = await seek(home, den, L.seekRule(together)), again = await seek(home, den, L.seekRule(together)), did = (x) => x.found.steps.filter((s) => s.op !== 'advance').map((s) => s.id + '=' + s.state).join();
  check('seek: a way to break a rule no single thing breaks, cut to what it takes, in the order it takes', did(f) === `${AWAY}=on,${MOTION}=on` && f.all, f.found && f.found.steps);
  check('seek: the same search finds the same thing', JSON.stringify(f.found.steps) === JSON.stringify(again.found.steps) && f.tried === again.tried);
  const saved = await chk(home, den, f.found.steps, [together]);
  check('seek: what it found, kept as a check, fails by that rule at that moment', !saved.ok && !saved.unsure && saved.res[0].at === f.found.hit.t, saved);
  const sound = den.concat([]); sound[0] = auto('on', Object.assign({}, den[0].cfg, { conditions: [{ condition: 'state', entity_id: AWAY, state: 'off' }] }));
  const n = await seek(home, sound, L.seekRule(together), { max: 300 });
  check('seek: with the condition that keeps them apart there is no such way, and it says how many it tried', n.found === null && n.tried === 300, n);
  const quick = await seek(home, den, L.seekRule(L.cleanRule({ k: 'times', id: 'automation.off', how: 'most', n: 1 })));
  check('seek: waits as long as the configs do (a for: of five minutes) before going on', !!quick.found && quick.found.hit.r.count === 2, quick.found && quick.found.steps);
  const blindTo = [den[0]], other = await seek(home, blindTo, L.seekRule(together), { sets: L.seekSets(together, home) }), miss = await seek(home, blindTo, L.seekRule(together), { max: 60 });
  check('seek: a rule\'s other half is tried though no config reads it', !!other.found && did(other).includes(AWAY + '=on') && miss.found === null, [other.found && other.found.steps, miss.tried]);
  let calls = 0;
  const stop = await seek(home, sound, L.seekRule(together), { stopped: () => ++calls > 2 });
  check('seek: stopped, it says it didn\'t get through everything', stop.found === null && stop.all === false && stop.tried < 10, stop);
  const clock = [auto('late', { triggers: [{ trigger: 'time', at: '22:00:00' }], conditions: [{ condition: 'state', entity_id: AWAY, state: 'on' }], actions: [light('turn_on')] })];
  const c1 = await seek(home, clock, L.seekRule(L.cleanRule({ k: 'atmost', id: HEAT, is: 'on', secs: 60 })));
  check('seek: a time of day is come to by itself', !!c1.found && did(c1) === `${AWAY}=on`, c1.found);
  const short = [auto('late', { triggers: [on(MOTION, 'on')], conditions: [{ condition: 'time', after: '22:00:00', before: '22:05:00' }], actions: [light('turn_on')] })];
  const c2 = await seek(home, short, L.seekRule(L.cleanRule({ k: 'atmost', id: HEAT, is: 'on', secs: 60 })));
  check('seek: something done at a time of day the configs name: a condition of five minutes is met', !!c2.found && did(c2) === `${MOTION}=on`, [c2.tried, c2.found && c2.found.steps]);
  check('seek: the waits and times written in configs', L.sbxWaitsIn([{ a: [{ delay: '00:00:30' }, { for: { minutes: 5 } }, { timeout: 7 }, { delay: '{{ x }}' }] }]).join() === '7000,30000,300000' && L.sbxTimesIn([{ at: '07:30', b: '23:59:30', c: '99:99' }]).join() === '27000000,86370000');

  // ---- a conflict looked into
  const two = (cond, delay) => [auto('evening', { triggers: [on(MOTION, 'on')], actions: [light('turn_on')] }), auto('night', { triggers: [on(MOTION, 'on')], conditions: cond, actions: (delay ? [{ delay }] : []).concat(light('turn_off')) })];
  const cf = { entity: HEAT, a: { who: 'automation.evening', svc: 'turn_on' }, b: { who: 'automation.night', svc: 'turn_off' }, cause: MOTION, to: ['on'], how: 'opposite' };
  const away = [{ condition: 'state', entity_id: AWAY, state: 'on' }];
  const h1 = await seek(home, two(away, 3), L.conflictGoal(cf));
  check('conflict: made to happen when both can: who did it first, how much later the other, and how it is left', !!h1.found && did(h1) === `${AWAY}=on,${MOTION}=on` && h1.found.hit.first.who === 'automation.evening' && h1.found.hit.then.t - h1.found.hit.first.t === 3000 && h1.found.hit.left === 'off' && h1.found.hit.was === 'off', h1.found && h1.found.hit);
  const apart = two(away); apart[0].cfg.conditions = [{ condition: 'state', entity_id: AWAY, state: 'off' }];
  check('conflict: kept apart by their conditions, it can\'t be made to happen', (await seek(home, apart, L.conflictGoal(cf), { max: 300 })).found === null);
  // (one start alone: with motion going off and on again the second start's turning on does come within a minute of the first's
  // turning off, which is a conflict and is found)
  const slow = two([], 90), once = new L.Sandbox(opts(Object.assign(autoOn(slow), home), slow));
  await once.start(); await once.userSet(MOTION, 'on'); await once.advance(600000);
  const twice = await seek(home, slow, L.conflictGoal(cf), { max: 200 });
  check('conflict: more than a minute apart is just the next thing to happen', L.conflictGoal(cf)(once) === null && once.log.filter((e) => e.kind === 'call').length === 2, once.log.filter((e) => e.kind === 'call').map((e) => e.t));
  check('conflict: ... but started again in between, the two do meet, and that is found', !!twice.found && did(twice).split(',').filter((x) => x === MOTION + '=on').length === 2, twice.found && twice.found.steps);
  const third = two(away).slice(0, 1).concat(auto('other', { triggers: [on(MOTION, 'on')], actions: [light('turn_off')] }), auto('night', { triggers: [on(MOTION, 'on')], conditions: [{ condition: 'or', conditions: [] }], actions: [light('turn_off')] }));
  check('conflict: a third automation that undoes it isn\'t the other of the two', (await seek(home, third, L.conflictGoal(cf), { max: 60 })).found === null);
  const lit = Object.assign({}, home, { [HEAT]: S('on') });
  check('conflict: one of them changing nothing is a conflict all the same: it was told to', !!(await seek(lit, two([]), L.conflictGoal(cf), { max: 30 })).found);

  const by = (who) => ({ context_event_type: 'automation_triggered', context_entity_id: who }), rowOf = (t, state, who) => Object.assign({ when: t, entity_id: HEAT, state }, who ? by(who) : {});
  const past = [rowOf(100, 'on', 'automation.evening'), rowOf(102.5, 'off', 'automation.night'), rowOf(200, 'on', 'automation.evening'), rowOf(300, 'off', 'automation.night'), rowOf(400, 'on', 'automation.evening'), rowOf(401, 'off'), rowOf(500, 'off', 'automation.night'), rowOf(501, 'on', 'automation.evening'), rowOf(502, 'off', 'automation.other')];
  const seen = L.conflictSeen(cf, past);
  check('conflict: seen in the logbook where each of the two undid the other within a minute, newest first; a person or another in between isn\'t it', seen.length === 2 && seen[0].t === 500000 && seen[0].first.who === 'automation.night' && seen[1].t === 100000 && seen[1].gap === 2500 && seen[1].then.state === 'off', seen);
  check('conflict: a value kept beside the state can\'t be seen there', L.conflictRecorded(cf) && L.conflictRecorded({ how: 'values', a: { svc: 'select_option' } }) && !L.conflictRecorded({ how: 'values', a: { svc: 'set_temperature' } }));
  check('conflict: seen here is surer than made to happen, and that than only possible', L.conflictLevel({ seen: [1], hit: {} }) === 'seen' && L.conflictLevel({ seen: [], hit: {} }) === 'sandbox' && L.conflictLevel({ seen: [] }) === 'maybe' && L.conflictLevel(null) === 'maybe');
  const aside = (x) => ({ [L.conflictKey(cf)]: Object.assign({ level: 'meant', sig: L.conflictSig(cf) }, x) });
  check('conflict: meant holds for these two, this thing and this cause; another cause or another command is another question', !!L.conflictMeant(cf, aside()) && !L.conflictMeant(cf, aside({ sig: 'x' })) && !L.conflictMeant(Object.assign({}, cf, { to: ['off'] }), aside()) && !L.conflictMeant(Object.assign({}, cf, { a: { who: 'automation.evening', svc: 'toggle' } }), aside()) && !L.conflictMeant(cf, null));
  const vals = { entity: 'input_number.x', a: { who: 'automation.a', svc: 'set_value', value: '20' }, b: { who: 'automation.b', svc: 'set_value', value: '25' }, cause: MOTION, to: ['on'], how: 'values' };
  const sv = (v) => ({ action: 'input_number.set_value', target: { entity_id: 'input_number.x' }, data: { value: v } }), num = { [MOTION]: S('off'), 'input_number.x': S('10', { min: 0, max: 100 }) };
  const hv = await seek(num, [auto('a', { triggers: [on(MOTION, 'on')], actions: [sv(20)] }), auto('b', { triggers: [on(MOTION, 'on')], actions: [sv(25)] })], L.conflictGoal(vals), { max: 30 });
  check('conflict: two values: by each one\'s own value', !!hv.found && parseFloat(hv.found.hit.left) === 25, hv.found && hv.found.hit);
})();
