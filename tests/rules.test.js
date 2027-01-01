// What a saved check can hold its run to (lib/sandbox/rules.js: every kind of rule), the search for a scenario that breaks one
// (lib/sandbox/seek.js), and a conflict looked into (lib/conflict.js). The rule "never together" has its own checks beside the
// comparison (tests/compare.test.js); what the sandbox itself does is held to Home Assistant's in tests/diff.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const { benched } = require('./lib/bench');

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
const opts = (states, items) => benched({ states, items, now: T0, tz: TZ, resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition', ask: () => Promise.resolve(false) });
const autoOn = (items) => Object.fromEntries(items.map((x) => [x.id, S('on')]));
const chk = (states, items, steps, expect) => L.runCheck(L.cleanCheck({ id: 'c1', name: 'c', at: T0, items: items.map((x) => x.id), start: states, steps, answers: [], expect }), opts(Object.assign(autoOn(items), states), items));
const seek = (states, items, goal, more = {}, o = opts(Object.assign(autoOn(items), states), items)) => L.sbxSeek(() => new L.Sandbox(o), goal, Object.assign({ max: 400, budget: 20000 }, L.sbxSeekOf(items.map((x) => x.cfg), TZ), more));

(async () => {
  // ---- what is kept of a rule
  const keep = (x) => JSON.stringify(L.cleanRule(x));
  check('rules: each kind is kept with its own parts and no others', keep({ k: 'atmost', id: PUMP, is: 'on', secs: 57600.4, other: AWAY, x: 1 }) === JSON.stringify({ k: 'atmost', id: PUMP, is: 'on', secs: 57600 })
    && keep({ k: 'within', id: PUMP, is: 'on', other: WATER, otherIs: 'on' }) === JSON.stringify({ k: 'within', id: PUMP, is: 'on', other: WATER, otherIs: 'on', secs: 10 })
    && keep({ k: 'hold', id: PUMP, is: 'on', other: AWAY }) === JSON.stringify({ k: 'hold', id: PUMP, other: AWAY, otherIs: 'on' }), [keep({ k: 'atmost', id: PUMP, is: 'on', secs: 57600.4 })]);
  check('rules: how many times is of a run, a message or a state, exactly when it doesn\'t say', keep({ k: 'times', id: 'automation.a', is: 'on', n: 2 }) === JSON.stringify({ k: 'times', id: 'automation.a', how: 'eq', n: 2 }) && keep({ k: 'times', id: PUMP, how: 'most' }) === JSON.stringify({ k: 'times', id: PUMP, is: 'on', how: 'most', n: 1 }), keep({ k: 'times', id: PUMP, how: 'most' }));
  check('rules: a kind it doesn\'t know, a missing half, less than none or no number at all isn\'t a rule', [{ k: 'never', id: PUMP }, { k: 'within', id: PUMP, is: 'on' }, { k: 'hold', id: PUMP, other: PUMP }, { k: 'atmost', id: PUMP, secs: -1 }, { k: 'times', id: PUMP, n: 'x' }, { k: 'toString', id: PUMP }].every((x) => L.cleanRule(x) === null));

  // (0.39.0b4) what this board keeps of a check, read again as something stored: every part it writes is one it knows
  {
    const X = 'light.x', steps = [{ op: 'set', id: X, state: 'on', attrs: { brightness: 80 }, whole: true }, { op: 'event', type: 'e', data: { a: 1 } }, { op: 'mqtt', topic: 't', payload: 'p' }, { op: 'run', id: 'script.s', conds: true, ti: 0, vars: { a: 1 } },
      { op: 'advance', ms: 500 }, { op: 'next' }, { op: 'press', key: 'k' }, { op: 'ha', event: 'start' }, { op: 'webhook', id: 'w', method: 'POST', data: { a: 1 }, query: { q: '1' } }, { op: 'tag', tag: 't', device: 'd' },
      { op: 'calendar', id: 'calendar.c', event: 'start', summary: 's' }, { op: 'say', text: 'hi' }, { op: 'behave', id: X, how: 'slow', ms: 100 }, { op: 'zwave', dev: 'd', id: 'v', value: 1 }];
    const expect = [{ k: 'state', id: X, state: 'on' }, { k: 'attr', id: X, attr: 'brightness', state: '80' }, { k: 'ran', id: 'automation.a' }, { k: 'stopped', id: 'automation.a' }, { k: 'notran', id: 'automation.a' },
      { k: 'apart', id: X, attr: 'effect', is: 'a', other: AWAY, otherAttr: 'mode', otherIs: 'b', secs: 5 }, { k: 'atmost', id: X, is: 'on', secs: 60 }, { k: 'within', id: X, is: 'on', other: MOTION, otherIs: 'on', secs: 10 },
      { k: 'times', id: 'automation.a', how: 'most', n: 2 }, { k: 'times', id: X, is: 'on', how: 'eq', n: 1 }, { k: 'hold', id: X, attr: 'effect', other: AWAY, otherIs: 'on' }];
    const mine = L.cleanCheck({ id: 'all', name: 'all', at: T0, start: {}, items: [], answers: [], steps, expect }), back = L.cleanCheck(JSON.parse(JSON.stringify(mine)), { stored: true });
    check('stored: every step and expectation this board keeps reads back the same as something stored', !!mine && !mine.cut && mine.steps.length === 14 && mine.expect.length === 11 && JSON.stringify(back) === JSON.stringify(mine), [mine && mine.cut, back && back.cut]);
    const with1 = (list, i) => list.map((x, j) => (j === i ? Object.assign({}, x, { of_later: 1 }) : x));
    const lostS = steps.map((_, i) => L.cleanCheck({ id: 'a', name: 'a', at: T0, steps: with1(mine.steps, i), expect: mine.expect }, { stored: true })), lostX = expect.map((_, i) => L.cleanCheck({ id: 'a', name: 'a', at: T0, steps: mine.steps, expect: with1(mine.expect, i) }, { stored: true }));
    check('stored: a step of any kind with a part this board doesn\'t know is left out, and the check marked', lostS.every((c) => c.steps.length === 13 && c.cut.join() === 'unknown'), lostS.map((c) => [c.steps.length, c.cut]));
    check('stored: ... an expectation of any kind too, a rule\'s like any other', lostX.every((c) => c.expect.length === 10 && c.cut.join() === 'unknown') && L.expKnown(mine.expect[5]) && !L.expKnown(Object.assign({ unless: AWAY }, mine.expect[6])) && !L.stepKnown({ op: 'set', id: X, state: 'on', after: 1 }), lostX.map((c) => [c.expect.length, c.cut]));
    const here = L.cleanCheck({ id: 'a', name: 'a', at: T0, steps: with1(mine.steps, 0), expect: with1(mine.expect, 6) });
    check('stored: ... what is made here is cleaned of it instead: a draft may carry what its kind has no use for', !here.cut && JSON.stringify(here.steps) === JSON.stringify(mine.steps) && JSON.stringify(here.expect) === JSON.stringify(mine.expect), here.cut);
  }

  // ---- (0.39.0b4) variations of a check: one thing changed each time, and a break shortened to what it needs
  {
    const AUTO = 'automation.x', vals = (id, ...v) => ({ id, attr: null, vals: v.map((x) => ({ v: x })) });
    const ins = { ents: [vals(MOTION, 'on', 'off'), vals(AWAY, 'on', 'off'), vals(AUTO, 'on', 'off'), { id: PUMP, attr: 'mode', vals: [{ v: 'eco' }] }] };
    const c = { id: 'v', name: 'v', at: T0, items: [AUTO], answers: [], start: { [MOTION]: S('off'), [AWAY]: S('off'), [AUTO]: S('on') }, steps: [set(MOTION, 'on'), wait(20000), set(AWAY, 'on')], expect: [{ k: 'state', id: PUMP, state: 'on' }] };
    const got = L.checkVariations(c, ins, [30000, 500, 400000]), says = got.list.map((x) => { const w = x.what; return w.kind === 'start' ? `start ${w.id}=${w.to}` : w.kind === 'set' ? `set${w.i} ${w.to}` : w.kind === 'wait' ? `wait${w.i} ${w.to}` : `drop${w.i}`; });
    check('vary: what it starts from the other way, never what an automation is, and never the value it has', says.filter((x) => /^start/.test(x)).join() === `start ${MOTION}=on,start ${AWAY}=on`, says);
    check('vary: each value a step sets, another way, with that step alone changed', says.filter((x) => /^set/.test(x)).join() === 'set0 off,set2 off' && got.list.find((x) => x.what.kind === 'set' && x.what.i === 2).check.steps.map((q) => q.state || q.ms).join() === 'on,20000,off', says);
    check('vary: each wait a second to either side of a time the configs name near it, then half and twice', says.filter((x) => /^wait/.test(x)).join() === 'wait1 29000,wait1 31000,wait1 10000,wait1 40000', says);
    check('vary: each step left out once, and the check it came from is as it was', says.filter((x) => /^drop/.test(x)).join() === 'drop0,drop1,drop2' && got.list.find((x) => x.what.kind === 'drop' && x.what.i === 1).check.steps.length === 2 && c.steps.length === 3 && c.start[AWAY].state === 'off' && got.left === 0, says);
    const few = L.checkVariations(c, ins, [30000], 4);
    check('vary: no more than it may try, and how many more there were is said', few.list.length === 4 && few.left === got.list.length - 4 && new Set(got.list.map((x) => x.key)).size === got.list.length, [few.list.length, few.left]);
    // a real one: the pump comes on 30 s after high water, unless away is on
    const pump3 = [auto('slow', { triggers: [on(WATER, 'on')], conditions: [{ condition: 'state', entity_id: AWAY, state: 'off' }], actions: [{ delay: 30 }, { action: 'switch.turn_on', target: { entity_id: PUMP } }] })];
    const st3 = { [WATER]: S('off'), [PUMP]: S('off'), [AWAY]: S('off'), [MOTION]: S('off') }, o3 = opts(Object.assign(autoOn(pump3), st3), pump3), go = (x) => L.runCheck(x, o3);
    const c3 = L.cleanCheck({ id: 'p', name: 'p', at: T0, items: ['automation.slow'], answers: [], start: st3, steps: [set(MOTION, 'on'), wait(1000), set(WATER, 'on'), wait(31000), set(MOTION, 'off')], expect: [{ k: 'state', id: PUMP, state: 'on' }] });
    const base3 = await go(c3), v3 = L.checkVariations(c3, base3.eng.inputs(), L.sbxWaitsIn(pump3.map((x) => x.cfg)));
    const away = v3.list.find((x) => x.what.kind === 'start' && x.what.id === AWAY), ra = away && await go(away.check);
    // (0.39.0b11) what one came to: a rule broken is a fault, what the check expects coming out otherwise is what it hangs on; and what
    // it expects when it is kept
    {
      const st = { k: 'state', id: HEAT, state: 'on' }, rl = { k: 'atmost', id: HEAT, is: 'on', secs: 5 }, O = (...l) => L.varyOutcome({ outcome: 'broken', rows: l.map(([x, outcome]) => ({ x, outcome })) });
      check('vary: a rule broken is a fault; what the check expects coming out otherwise is what it hangs on', O([st, 'broken'], [rl, 'same']) === 'hangs' && O([st, 'broken'], [rl, 'broken']) === 'rule' && O([st, 'same'], [rl, 'broken']) === 'rule' && L.varyOutcome({ outcome: 'fixed', rows: [{ x: st, outcome: 'fixed' }] }) === 'fixed', [O([st, 'broken']), O([rl, 'broken'])]);
      const E = (x, res) => JSON.stringify(L.varyExpect([x], [res])[0]), bad = (got) => ({ ok: false, got, says: 'broken' });
      const kept = [E(st, bad('off')), E({ k: 'attr', id: HEAT, attr: 'brightness', state: '40' }, bad('220')), E({ k: 'ran', id: 'automation.a' }, bad('none')), E({ k: 'ran', id: 'automation.a' }, bad('stopped')), E({ k: 'notran', id: 'automation.a' }, bad('stopped, finished')), E(rl, { ok: false, at: 1, says: 'broken' }), E(st, { ok: false, got: 'off', unsure: [{ id: HEAT }], says: 'cant' })];
      check('vary: kept, it expects what came of it there; a rule stays a rule, and what couldn\'t be told stays as it was', kept.join('|') === [{ k: 'state', id: HEAT, state: 'off' }, { k: 'attr', id: HEAT, attr: 'brightness', state: '220' }, { k: 'notran', id: 'automation.a' }, { k: 'stopped', id: 'automation.a' }, { k: 'ran', id: 'automation.a' }, rl, st].map((x) => JSON.stringify(x)).join('|'), kept);
      const at = [bad('off'), { ok: false, at: 1, says: 'broken' }], k1 = L.varyKept([st, rl], at), k2 = L.varyKept([st, rl], at, [bad('off'), null]);
      check('0.39.0b16 vary: kept, it says what it is kept for: what is broken in the very run it is made of; and of the check itself shortened, what was wrong with that stays as it was expected', JSON.stringify([k1.expect, k1.broke]) === JSON.stringify([[Object.assign({}, st, { state: 'off' }), rl], [rl]]) && JSON.stringify([k2.expect, k2.broke]) === JSON.stringify([[st, rl], [st, rl]]), [k1, k2]);
    }
    check('vary: from a run\'s own sandbox: what its conditions ask about is something it starts from, and that way round breaks it', base3.ok && !!away && away.what.to === 'on' && ra.res[0].ok === false, v3.list.map((x) => x.what));
    const sh = await L.shrinkVariation(c3, away, 0, go);
    check('shrink: a variation that breaks is shortened to the steps that still tell the two apart', sh.cut === 3 && sh.check.steps.map((q) => q.op + (q.id || q.ms)).join() === `set${WATER},advance31000` && sh.check.start[AWAY].state === 'on' && sh.runs <= 30, sh);
    const dropW = v3.list.find((x) => x.what.kind === 'drop' && x.what.i === 2), shd = await L.shrinkVariation(c3, dropW, 0, go);
    check('shrink: ... with the step the variation is about left in the check it is held up to, so leaving it out is still the change', shd.check.steps.every((q) => q.id !== WATER) && shd.check.steps.length === 1 && shd.cut === 3, shd);
    const few2 = await L.shrinkVariation(c3, away, 0, go, 3);
    check('shrink: ... no more runs than it may take', few2.runs <= 3 && few2.cut <= 1, few2);
    // a check that breaks a rule as it is: what is left must still break it
    const rule3 = L.cleanCheck(Object.assign({}, c3, { expect: [{ k: 'atmost', id: PUMP, is: 'on', secs: 0 }] })), rr = await go(rule3), shr = await L.shrinkCheck(rule3, 0, go);
    check('shrink: a check that breaks a rule as it is, shortened to the steps that still break it', rr.res[0].ok === false && shr.cut === 3 && shr.check.steps.length === 2, [rr.res, shr]);
    const end3 = L.cleanCheck(Object.assign({}, c3, { expect: [{ k: 'state', id: PUMP, state: 'off' }] })), she = await L.shrinkCheck(end3, 0, go);
    check('shrink: ... what is only expected at the end has no moment it broke at: nothing is left out for it', she.cut === 0, she);
  }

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

  // (0.39.0b11, U05) asked where nobody saw: it matters where the answer wasn't there in time
  const gapW = lane([0, 'off'], [10, 'on'], [15, 'unavailable'], [50, 'off']), five = Object.assign({}, soon, { secs: 5 });
  const hid = run(five, { [PUMP]: lane([0, 'off'], [10, 'on'], [15, 'off']), [WATER]: gapW });
  check('within: high water unseen for longer than the time allowed, with the pump off: it could have been asked and never answered', !hid.ok && hid.at === null && hid.asked === 1 && hid.unsure.length === 1 && hid.unsure[0].id === WATER && hid.unsure[0].from === 15000 && hid.unsure[0].until === 50000, hid);
  check('within: ... with the pump on all through it, or on again within that time of any moment of it, nothing could have been missed', run(five, { [PUMP]: lane([0, 'on']), [WATER]: gapW }).ok && run(Object.assign({}, soon, { secs: 40 }), { [PUMP]: lane([0, 'off'], [10, 'on'], [15, 'off'], [55, 'on']), [WATER]: gapW }).ok && !run(Object.assign({}, soon, { secs: 39 }), { [PUMP]: lane([0, 'off'], [10, 'on'], [15, 'off'], [55, 'on']), [WATER]: gapW }).ok);
  check('within: ... one seen to be broken stays broken, whatever wasn\'t seen after it', run(five, { [PUMP]: lane([0, 'off']), [WATER]: gapW }).at === 10000);
  check('within: gone and back in the same moment hides nothing, and neither does something the rule isn\'t about', run(five, { [PUMP]: lane([0, 'off'], [10, 'on'], [15, 'off']), [WATER]: lane([0, 'off'], [10, 'on'], [15, 'unavailable'], [15, 'off']) }).ok && run(five, { [PUMP]: lane([0, 'off'], [10, 'on'], [15, 'off']), [WATER]: lane([0, 'off'], [10, 'on'], [15, 'off']), 'sensor.other': lane([0, 'unavailable']) }).ok);
  // ---- how many times
  const runs = (...o) => o.map((outcome, i) => ({ id: i + 1, t: (i + 1) * 1000, kind: 'run', key: 'automation.a', outcome, started: outcome === 'stopped' ? undefined : (i + 1) * 1000, acted: outcome !== 'stopped' && outcome !== 'cancelled' }));
  const times = (n, how, log, id = 'automation.a') => run({ k: 'times', id, how, n }, {}, 100, log);
  check('times: a run its conditions stopped or its mode didn\'t start isn\'t one; one that failed is', times(1, 'eq', runs('stopped', 'finished', 'cancelled')).ok && times(1, 'eq', runs('finished', 'error')).count === 2 && !times(1, 'eq', runs('finished', 'error')).ok);
  // (0.39.0b11, U04) one that began its steps counts however it ended: stopped by a restart of its own, or by a stop step
  const cutRun = { id: 9, t: 9000, kind: 'run', key: 'automation.a', outcome: 'cancelled', started: 8000, acted: true }, stopStep = { id: 10, t: 9500, kind: 'run', key: 'automation.a', outcome: 'stopped', started: 9400, acted: true };
  check('times: one stopped on its way, by a restart or a stop step, had begun and counts, and how many were cut short is said', times(2, 'eq', [cutRun, stopStep]).ok && times(2, 'eq', [cutRun, stopStep]).cancelled === 1 && !times(1, 'eq', [cutRun, ...runs('finished')]).ok, times(2, 'eq', [cutRun, stopStep]));
  check('times: one too many is broken at that one; too few, at the end', times(1, 'most', runs('finished', 'finished', 'finished')).at === 2000 && times(2, 'least', runs('finished')).few === true && times(2, 'least', runs('finished')).at === 100000 && times(0, 'eq', []).ok);
  // (0.39.0b11, U05) a stretch nobody saw can hide any number of them, however short: "at most" can't be told over one
  const became = (n, how, l) => run({ k: 'times', id: PUMP, is: 'on', how, n }, { [PUMP]: l }), hour = lane([0, 'off'], [10, 'unavailable'], [90, 'off']);
  check('times: unseen for a while: not at most once, not exactly none; at least that many stands once it was seen', !became(1, 'most', hour).ok && became(1, 'most', hour).unsure[0].until === 90000 && !became(0, 'eq', hour).ok && became(1, 'least', lane([0, 'off'], [5, 'on'], [9, 'off'], [10, 'unavailable'], [90, 'off'])).ok && !became(1, 'least', hour).ok && became(1, 'least', hour).unsure.length === 1, became(1, 'most', hour));
  check('times: off before it and on after it is once at least; from nothing known, it may have been so all along', became(1, 'least', lane([0, 'off'], [10, 'unavailable'], [20, 'on'])).ok && became(1, 'least', lane([0, 'off'], [10, 'unavailable'], [20, 'on'])).count === 1 && !became(1, 'least', lane([0, 'unavailable'], [20, 'on'])).ok);
  check('times: seen too often is broken, whatever else wasn\'t seen; gone and back in the same moment hides nothing', became(1, 'most', lane([0, 'off'], [5, 'on'], [6, 'off'], [7, 'on'], [10, 'unavailable'], [90, 'off'])).at === 7000 && became(1, 'most', lane([0, 'off'], [5, 'on'], [6, 'unavailable'], [6, 'off'])).ok);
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
  // (0.39.0b11) a pump restarts while a sensor drops out: two starts, one of them stopped by the other, and an answer nobody can know.
  // That it ran twice is known, and is what the check fails on, wherever it stands among what is expected; what the flow did is not known,
  // and stays so however the scenario is shortened
  {
    const DRY = 'binary_sensor.dry', FLOW = 'binary_sensor.flow', RP = 'automation.pump', SW = 'switch.water';
    const pump = [{ id: RP, cfg: { alias: 'Pump', mode: 'restart', triggers: [{ trigger: 'state', entity_id: DRY, to: 'on' }], conditions: [], actions: [{ action: 'switch.turn_on', target: { entity_id: SW } }, { delay: '00:10:00' }, { action: 'switch.turn_off', target: { entity_id: SW } }] } }];
    const st = { [DRY]: S('off'), [FLOW]: S('off'), [SW]: S('off') }, o4 = opts(Object.assign(autoOn(pump), st), pump), go = (x) => L.runCheck(x, o4);
    const steps = [wait(1000), set(DRY, 'on'), wait(5000), set(FLOW, 'unavailable'), wait(55000), set(DRY, 'off'), wait(10000), set(DRY, 'on'), wait(60000), set(FLOW, 'on'), wait(12e5)];
    const c4 = L.cleanCheck({ id: 'c4', name: 'Pump', at: T0, items: [RP], start: st, steps, answers: [], expect: [{ k: 'within', id: FLOW, is: 'on', other: SW, otherIs: 'on', secs: 30 }, { k: 'times', id: RP, how: 'eq', n: 1 }] });
    const told = (r) => ({ ok: r.ok, unsure: r.unsure, on: L.firstBad(r.res), flow: (r.res[0].unsure || []).map((x) => x.id).join(), starts: r.res[1].count, stopped: r.res[1].cancelled });
    const whole = await go(c4), short = await L.shrinkCheck(c4, 1, go, 30, whole), again = await go(short.check), W = told(whole), G = told(again);
    check('a pump that restarts while a sensor drops out fails on its two starts, though the rule before it can\'t be told', !W.ok && !W.unsure && W.on === 1 && W.flow === FLOW && W.starts === 2 && W.stopped === 1, W);
    check('... why the other can\'t be told is said, from when to when', L.cantSay(whole.res[0].unsure, { name: () => 'the flow', tz: TZ }) === 'what the flow was isn\'t known from 07:00:06 to 07:02:11, and a rule could have been broken then.', L.cantSay(whole.res[0].unsure, { name: () => 'the flow', tz: TZ }));
    // (the wait is needed for this one to break, so what is left goes on long enough for the other rule: without the step where the sensor
    // drops out, that one would be known to break)
    const c5 = L.cleanCheck({ id: 'c5', name: 'Pump', at: T0, items: [RP], start: st, steps: [set(FLOW, 'unavailable'), set(DRY, 'on'), wait(60000)], answers: [], expect: [{ k: 'within', id: FLOW, is: 'on', other: SW, otherIs: 'on', secs: 10 }, { k: 'atmost', id: SW, is: 'on', secs: 30 }] });
    const w5 = await go(c5), s5 = await L.shrinkCheck(c5, 1, go, 30, w5), free = await L.shrinkCheck(c5, 1, go, 30);
    check('shrink: a step that makes something unknown stays, though the rule breaks without it: the shortened one is no surer than the whole', s5.check.steps.length === 3 && !!(w5.res[0].unsure || []).length && free.check.steps.length === 2, { s5: s5.check.steps, free: free.check.steps });
    check('... shortened, both are as they were: two starts, and what the flow did not known', short.cut >= 4 && !G.ok && !G.unsure && G.on === 1 && G.flow === FLOW && G.starts === 2, { cut: short.cut, steps: short.check.steps, G });
  }
  const lone = await L.runCheck(L.cleanCheck({ id: 'c2', name: 'c', at: T0, items: ['automation.pump'], start: { [WATER]: S('off') }, steps: [set(WATER, 'on'), wait(60000)], answers: [], expect: [most] }), opts(Object.assign(autoOn(pump), dry), pump));
  check('a check: a rule of one entity the check left out is unsure too', !lone.ok && /pump/.test(lone.unsure || ''), lone.unsure);
  const moved = L.replaceInChecks([{ id: 'c1', name: 'c', at: T0, start: {}, items: [], steps: [], answers: [], expect: [soon, alone] }], { [WATER]: 'binary_sensor.sump', [AWAY]: 'input_boolean.out' });
  check('Replace follows both halves of every kind', JSON.stringify(moved).includes('binary_sensor.sump') && JSON.stringify(moved).includes('input_boolean.out') && !JSON.stringify(moved).includes(WATER), moved);

  // ---- looking for a way to break one
  const den = [auto('on', { triggers: [on(MOTION, 'on')], conditions: [], actions: [light('turn_on')] }), auto('off', { triggers: [on(MOTION, 'off', { for: { minutes: 5 } }), on(AWAY, 'on')], actions: [light('turn_off')] })];
  const home = { [HEAT]: S('off'), [MOTION]: S('off'), [AWAY]: S('off') }, together = L.cleanRule({ k: 'apart', id: HEAT, is: 'on', other: AWAY, otherIs: 'on', secs: 5 });
  // (every scenario it tried, not only what it ended with: two searches by chance end with the same now and then)
  const all = async () => { const seen = [], x = await seek(home, den, L.seekRule(together), { onRun: (r) => seen.push(JSON.stringify(r.steps)) }); return Object.assign(x, { seen: seen.slice(0, x.tried) }); };
  const f = await all(), again = await all(), did = (x) => x.found.steps.filter((s) => s.op !== 'advance').map((s) => s.id + '=' + s.state).join();
  check('seek: a way to break a rule no single thing breaks, cut to what it takes, in the order it takes', did(f) === `${AWAY}=on,${MOTION}=on` && f.all, f.found && f.found.steps);
  check('seek: the same search finds the same thing', JSON.stringify(f.found.steps) === JSON.stringify(again.found.steps) && f.tried === again.tried && f.seen.length === f.tried && f.seen.join() === again.seen.join(), [f.tried, again.tried]);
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

  const by = (who) => ({ context_event_type: 'automation_triggered', context_entity_id: who, context_source: 'state of ' + MOTION }), rowOf = (t, state, who) => Object.assign({ when: t, entity_id: HEAT, state }, who ? by(who) : {});
  const past = [rowOf(100, 'on', 'automation.evening'), rowOf(102.5, 'off', 'automation.night'), rowOf(200, 'on', 'automation.evening'), rowOf(300, 'off', 'automation.night'), rowOf(400, 'on', 'automation.evening'), rowOf(401, 'off'), rowOf(500, 'off', 'automation.night'), rowOf(501, 'on', 'automation.evening'), rowOf(502, 'off', 'automation.other')];
  const seen = L.conflictSeen(cf, past);
  check('conflict: seen in the logbook where each of the two undid the other within a minute, newest first; a person or another in between isn\'t it', seen.length === 2 && seen[0].t === 500000 && seen[0].first.who === 'automation.night' && seen[1].t === 100000 && seen[1].gap === 2500 && seen[1].then.state === 'off', seen);
  check('conflict: a value kept beside the state can\'t be seen there', L.conflictRecorded(cf) && L.conflictRecorded({ how: 'values', a: { svc: 'select_option' } }) && !L.conflictRecorded({ how: 'values', a: { svc: 'set_temperature' } }));
  check('conflict: seen here is surer than made to happen, and that than only possible', L.conflictLevel({ seen: [1], hit: {} }) === 'seen' && L.conflictLevel({ seen: [], hit: {} }) === 'sandbox' && L.conflictLevel({ seen: [] }) === 'maybe' && L.conflictLevel(null) === 'maybe');
  const aside = (x) => ({ [L.conflictKey(cf)]: Object.assign({ level: 'meant', sig: L.conflictSig(cf) }, x) });
  check('conflict: meant holds for these two, this thing and this cause; another cause or another command is another question', !!L.conflictMeant(cf, aside()) && !L.conflictMeant(cf, aside({ sig: 'x' })) && !L.conflictMeant(Object.assign({}, cf, { to: ['off'] }), aside()) && !L.conflictMeant(Object.assign({}, cf, { a: { who: 'automation.evening', svc: 'toggle' } }), aside()) && !L.conflictMeant(cf, null));
  // (0.39.0b4) what they start from is told by what the registry knows it as: called something else, it is the same question
  {
    const reg = { [MOTION]: 'r1', 'binary_sensor.hall': 'r1', 'binary_sensor.door': 'r2' }, idOf = (e) => reg[e] || null;
    const said = { [L.conflictKey(cf)]: { level: 'meant', sig: L.conflictSig(cf, idOf) } }, before = { [L.conflictKey(cf)]: { level: 'meant', sig: L.conflictSig(cf) } };
    const renamed = Object.assign({}, cf, { cause: 'binary_sensor.hall' }), other = Object.assign({}, cf, { cause: 'binary_sensor.door' }), again = Object.assign({}, cf, { cause: 'binary_sensor.motion2' });
    check('conflict: said to be intended, it holds when what they start from is renamed', !!L.conflictMeant(cf, said, idOf) && !!L.conflictMeant(renamed, said, idOf), [L.conflictSig(cf, idOf), L.conflictSig(renamed, idOf)]);
    check('conflict: ... another thing they start from is another question, in the registry or not', !L.conflictMeant(other, said, idOf) && !L.conflictMeant(again, said, idOf) && L.conflictSig(again, idOf) === L.conflictSig(again));
    check('conflict: one said before 0.39.0b4, by its entity ID, holds while that is what it was', !!L.conflictMeant(cf, before, idOf) && !L.conflictMeant(renamed, before, idOf) && !L.conflictMeant(other, before, idOf));
    const two = (k1, k2) => Object.assign({}, cf, { causes: [{ key: k1, to: ['on'] }, { key: k2, to: [] }] });
    check('conflict: ... each of several they start from, the same way', L.conflictSig(two(MOTION, 'binary_sensor.door'), idOf) === L.conflictSig(two('binary_sensor.hall', 'binary_sensor.door'), idOf) && L.conflictSig(two(MOTION, 'binary_sensor.door'), idOf) !== L.conflictSig(two(MOTION, 'binary_sensor.door')));
  }
  const vals = { entity: 'input_number.x', a: { who: 'automation.a', svc: 'set_value', value: '20' }, b: { who: 'automation.b', svc: 'set_value', value: '25' }, cause: MOTION, to: ['on'], how: 'values' };
  const sv = (v) => ({ action: 'input_number.set_value', target: { entity_id: 'input_number.x' }, data: { value: v } }), num = { [MOTION]: S('off'), 'input_number.x': S('10', { min: 0, max: 100 }) };
  const hv = await seek(num, [auto('a', { triggers: [on(MOTION, 'on')], actions: [sv(20)] }), auto('b', { triggers: [on(MOTION, 'on')], actions: [sv(25)] })], L.conflictGoal(vals), { max: 30 });
  // (0.39.0b11) what set each off, and the two endings, each as what a check would expect
  {
    const H = h1.found.hit, ends = L.conflictEnds(cf, H), num2 = hv.found && L.conflictEnds(vals, hv.found.hit), E = JSON.stringify;
    check('conflict: each of the two commands says what set it off, as a shared cause is written', E(H.first.trig) === E({ key: MOTION, to: ['on'] }) && E(H.then.trig) === E({ key: MOTION, to: ['on'] }) && H.mid === 'on', H);
    check('conflict: the two endings are what a check of it would expect, for the one that is to win', E(ends) === E([{ who: 'automation.evening', x: { k: 'state', id: cf.entity, state: 'on' } }, { who: H.then.who, x: { k: 'state', id: cf.entity, state: 'off' } }]) && !!num2 && num2.map((x) => parseFloat(x.x.state)).join() === '20,25', { ends, num2 });
    const heat = { entity: 'climate.a', how: 'values', a: { who: 'automation.a', svc: 'set_temperature', value: 19 }, b: { who: 'automation.b', svc: 'set_temperature', value: 21 } }, two2 = { first: { who: 'automation.b' }, then: { who: 'automation.a' }, mid: 'heat', left: 'heat' };
    check('conflict: ... a value beside the state by that value, and none where nothing tells the two apart', E(L.conflictEnds(heat, two2)) === E([{ who: 'automation.b', x: { k: 'attr', id: 'climate.a', attr: 'temperature', state: '21' } }, { who: 'automation.a', x: { k: 'attr', id: 'climate.a', attr: 'temperature', state: '19' } }]) && L.conflictEnds(cf, Object.assign({}, H, { mid: 'off' })).length === 0 && L.conflictEnds(cf, Object.assign({}, H, { mid: null })).length === 0, L.conflictEnds(heat, two2));
  }
  check('conflict: two values: by each one\'s own value', !!hv.found && parseFloat(hv.found.hit.left) === 25, hv.found && hv.found.hit);
  // ---- (0.39.0b3) what an answer rests on: how often the rule came up; never is "didn't come up", and no pass
  {
    const none = run(soon, { [PUMP]: lane([0, 'off']), [WATER]: lane([0, 'off']) });
    check('rests: a rule nothing asked anything of didn\'t come up: nothing broken, nothing shown', none.ok && none.idle === true && none.asked === 0 && none.at === null, none);
    const two = run(soon, { [PUMP]: lane([0, 'off'], [12, 'on'], [14, 'off'], [43, 'on'], [55, 'off']), [WATER]: lane([0, 'off'], [10, 'on'], [15, 'off'], [20, 'on'], [50, 'off'], [60, 'on']) });
    check('rests: asked three times: every one is told, in order, with when it was answered', two.asked === 3 && !two.idle && JSON.stringify(two.each) === JSON.stringify([{ at: 10000, ok: true, to: 12000 }, { at: 20000, ok: false, to: 43000 }, { at: 60000, ok: false, to: null }]) && two.n === 2 && two.at === 20000, two);
    const held = run(soon, { [PUMP]: lane([0, 'on']), [WATER]: wa });
    check('rests: answered already when it was asked counts as asked, and met at that moment', held.ok && held.asked === 1 && held.idle === false && held.each[0].to === 20000, held);
    const m = { k: 'atmost', id: PUMP, is: 'on', secs: 10 }, ap = { k: 'apart', id: PUMP, is: 'on', other: WATER, otherIs: 'on', secs: 5 };
    check('rests: not for too long comes up each time it is so', run(m, { [PUMP]: lane([0, 'off']) }).idle === true && run(m, { [PUMP]: lane([0, 'off'], [5, 'on'], [8, 'off'], [20, 'on'], [22, 'off']) }).asked === 2 && run(m, { [PUMP]: lane([0, 'off'], [5, 'on'], [8, 'off']) }).idle === false);
    check('rests: never together comes up each time the other is so, whatever the first did', run(ap, { [PUMP]: lane([0, 'off'], [5, 'on'], [6, 'off']), [WATER]: lane([0, 'off']) }).idle === true && run(ap, { [PUMP]: lane([0, 'off']), [WATER]: lane([0, 'off'], [5, 'on'], [9, 'off']) }).asked === 1);
    check('rests: left alone comes up while the other is so', run({ k: 'hold', id: HEAT, other: AWAY, otherIs: 'on' }, { [AWAY]: lane([0, 'off']) }).idle === true && run({ k: 'hold', id: HEAT, other: AWAY, otherIs: 'on' }, { [AWAY]: lane([0, 'off'], [10, 'on']) }).asked === 1);
    const blind = run(m, { [PUMP]: lane([0, 'off'], [5, 'unavailable'], [40, 'off']) }), broke = run(m, { [PUMP]: lane([0, 'off'], [5, 'on'], [30, 'off']) });
    check('rests: what is broken or can\'t be told is never "didn\'t come up"', blind.idle === false && !blind.ok && broke.idle === false);
    check('rests: how many times has no such thing: none is a count like any other', run({ k: 'times', id: PUMP, is: 'on', how: 'most', n: 1 }, { [PUMP]: lane([0, 'off']) }).idle === undefined);
    // in a check: nothing it expects came up is no pass, and says so; one thing that did is enough
    const dry2 = { [PUMP]: S('off'), [WATER]: S('off') }, pump2 = [auto('pump', { triggers: [on(WATER, 'on')], actions: [{ action: 'switch.turn_on', target: { entity_id: PUMP } }] })];
    const c0 = await chk(dry2, pump2, [wait(11000)], [soon]);
    check('a check: with no high water at all, "the pump within 10 s of high water" is no pass: nothing it expects came up', !c0.ok && c0.idle === true && /nothing it expects came up/.test(c0.unsure || '') && c0.res[0].ok && c0.res[0].idle, [c0.ok, c0.unsure]);
    const c1 = await chk(dry2, pump2, [wait(11000)], [{ k: 'state', id: PUMP, state: 'off' }, soon]);
    check('a check: ... with an end it does expect, it passes on that, and the rule is still said not to have come up', c1.ok && !c1.idle && !c1.unsure && c1.res[1].idle === true, [c1.ok, c1.res]);
    const c2 = await chk(dry2, pump2, [set(WATER, 'on'), wait(11000)], [soon]);
    check('a check: ... and with high water, it came up once and held', c2.ok && !c2.idle && c2.res[0].asked === 1 && c2.res[0].each[0].ok, c2.res);
    // (0.39.0b11, U05) what wasn't known, and from when to when, in the check's own answer
    const cu = await chk({ [PUMP]: S('off'), [WATER]: S('off') }, pump2, [wait(5000), set(WATER, 'unavailable'), wait(35000), set(WATER, 'off'), wait(1000)], [soon]);
    check('a check says from when to when something it goes by wasn\'t known', !cu.ok && /isn't known from \d\d:00:05 to \d\d:00:40, and a rule could have been broken then\.$/.test(cu.unsure || ''), cu.unsure);
    // runs: one that has begun counts though it isn't over; one that ended in an error is said
    const slow = [auto('slow', { triggers: [on(WATER, 'on')], actions: [{ delay: 30 }, { action: 'switch.turn_on', target: { entity_id: PUMP } }] })];
    const one = { k: 'times', id: 'automation.slow', how: 'eq', n: 1 }, zero = { k: 'times', id: 'automation.slow', how: 'eq', n: 0 };
    const p1 = await chk(dry2, slow, [set(WATER, 'on'), wait(5000)], [one]), p0 = await chk(dry2, slow, [set(WATER, 'on'), wait(5000)], [zero]), f1 = await chk(dry2, slow, [set(WATER, 'on'), wait(31000)], [one]);
    check('times: a run that has begun and isn\'t over when the check ends is one that ran: exactly once holds, not even once is broken', p1.ok && p1.res[0].count === 1 && p1.res[0].going === 1 && !p0.ok && p0.res[0].count === 1 && p0.res[0].at === T0, [p1.res, p0.res]);
    check('times: ... over by the end, it is the same one, and none is still going', f1.ok && f1.res[0].count === 1 && f1.res[0].going === 0, f1.res);
    const q = [auto('slow', { mode: 'queued', triggers: [on(WATER, 'on')], actions: [{ delay: 30 }] })];
    const q2 = await chk(dry2, q, [set(WATER, 'on'), wait(1000), set(WATER, 'off'), wait(1000), set(WATER, 'on'), wait(3000)], [{ k: 'times', id: 'automation.slow', how: 'eq', n: 2 }]);
    check('times: one waiting its turn behind another (queued) has been set off too, since it was; it is told apart from the one that runs', q2.ok && q2.res[0].count === 2 && q2.res[0].going === 1 && q2.res[0].waiting === 1, q2.res);
    const q1 = await chk(dry2, q, [set(WATER, 'on'), wait(1000), set(WATER, 'off'), wait(1000), set(WATER, 'on'), wait(3000)], [one]);
    check('times: ... as one too many it is said when it was set off', !q1.ok && q1.res[0].at === T0 + 2000, q1.res);
    // (0.39.0b11, U04) restarted after its first step it ran twice, whatever became of the first; held against what it really did
    const again = (mode, acts, steps) => chk(dry2, [auto('slow', { mode, triggers: [on(WATER, 'on')], actions: acts })], steps, [one]), tog = { action: 'switch.toggle', target: { entity_id: PUMP } }, did = (r) => r.log.filter((e) => e.kind === 'call').length;
    const twiceOn = [set(WATER, 'on'), wait(1000), set(WATER, 'off'), set(WATER, 'on'), wait(40000)], rs = await again('restart', [tog, { delay: 30 }], twiceOn), sg = await again('single', [tog, { delay: 30 }], twiceOn), st1 = await again('single', [tog, { stop: 'done' }], [set(WATER, 'on'), wait(1000)]);
    check('times: in restart mode, cut short after it did something: two runs and two commands, so not exactly once', !rs.ok && rs.res[0].count === 2 && rs.res[0].cancelled === 1 && did(rs) === 2, [rs.res, did(rs)]);
    check('times: ... in single mode the second never starts: one run, one command; and one that ends in a stop step ran', sg.ok && sg.res[0].count === 1 && did(sg) === 1 && st1.ok && st1.res[0].count === 1, [sg.res, st1.res]);
    const put2 = await chk(dry2, [auto('slow', { mode: 'restart', triggers: [on(WATER, 'on'), { trigger: 'state', entity_id: WATER, to: 'on' }], actions: [tog, { delay: 30 }] })], twiceOn, [one]), ended = put2.log.filter((e) => e.kind === 'run');
    check('times: ... one put off again by the next trigger of the same change, before its first step, did nothing and is none', ended.some((e) => e.outcome === 'cancelled' && !e.acted) && put2.res[0].count === ended.filter((e) => e.acted).length && did(put2) === put2.res[0].count, [ended.map((e) => [e.outcome, e.acted]), put2.res, did(put2)]);
    const said = L.cmpEffects ? rs.log.filter((e) => e.kind === 'run').map((e) => [e.outcome, e.acted]) : [];
    check('times: ... the log says of each whether it got as far as a step', JSON.stringify(said) === '[["cancelled",true],["finished",true]]', said);
    const bad = [auto('slow', { triggers: [on(WATER, 'on')], actions: [{ stop: 'broken', error: true }] })];
    const e1 = await chk(dry2, bad, [set(WATER, 'on'), wait(1000)], [one]);
    check('times: a run that ended in an error ran, and that it did is told with the count', e1.ok && e1.res[0].count === 1 && e1.res[0].errors === 1, e1.res);
    // (0.39.0b4) what a check expects of a run, with that run not over as it ends: not known yet, whichever it expects
    {
      const five = [set(WATER, 'on'), wait(5000)], whole = [set(WATER, 'on'), wait(31000)], of = (k) => [{ k, id: 'automation.slow' }];
      const cut = { ran: await chk(dry2, slow, five, of('ran')), stopped: await chk(dry2, slow, five, of('stopped')), notran: await chk(dry2, slow, five, of('notran')) };
      const end = { ran: await chk(dry2, slow, whole, of('ran')), stopped: await chk(dry2, slow, whole, of('stopped')), notran: await chk(dry2, slow, whole, of('notran')) };
      const open = (r) => !r.ok && !!r.unsure && r.res[0].unsure.length === 1 && r.res[0].unsure[0].going === true && r.res[0].unsure[0].from === T0;
      check('going: to run to the end or to be stopped, with its run not over when the check ends: neither is told; that it doesn\'t run is false (0.39.0b12: it began)', open(cut.ran) && open(cut.stopped) && !cut.notran.ok && !cut.notran.unsure, [cut.ran.res, cut.stopped.res, cut.notran.res]);
      check('going: ... what it got says it is running, not that there was none', cut.ran.res[0].got === 'running' && cut.notran.res[0].got === 'running', cut.ran.res);
      check('going: ... and why is said by its name: it was still running', /^automation\.slow was still running when it ended/.test(cut.stopped.unsure) && !/a rule allows/.test(cut.stopped.unsure), cut.stopped.unsure);
      check('going: over by the end, each says what it is with no doubt', end.ran.ok && !end.ran.unsure && !end.stopped.ok && !end.stopped.unsure && !end.notran.ok && !end.notran.unsure, [end.ran, end.stopped, end.notran].map((r) => [r.ok, r.unsure]));
      const st5 = await chk(dry2, slow, five, [{ k: 'state', id: PUMP, state: 'off' }]);
      check('going: what something is as the check ends is that, run over or not; the runs not over come with the result', st5.ok && !st5.unsure && JSON.stringify(st5.going) === JSON.stringify([{ key: 'automation.slow', t: T0 }]) && end.ran.going.length === 0, [st5.ok, st5.going]);
      const twice = await chk(dry2, [auto('slow', { mode: 'parallel', triggers: [on(WATER, 'on')], actions: [{ delay: 30 }] })], [set(WATER, 'on'), wait(31000), set(WATER, 'off'), set(WATER, 'on'), wait(5000)], of('ran'));
      check('going: one that ran to the end is settled, whatever else of it is still going', twice.ok && !twice.unsure && twice.going.length === 1, [twice.ok, twice.unsure, twice.going]);
    }
    check('times: the runs still going of a sandbox, each with when it began', JSON.stringify(L.sbxGoing(p1.eng)) === JSON.stringify([{ key: 'automation.slow', t: T0 }]) && L.sbxGoing(f1.eng).length === 0 && L.sbxGoing(null).length === 0, L.sbxGoing(p1.eng));
  }
  // ---- (0.39.0b3) a conflict is the two pulling it two ways from what they share; close together from starts they don't share is no more than that
  {
    const DOOR = 'binary_sensor.door', lit = { [HEAT]: S('off'), [MOTION]: S('off'), [DOOR]: S('off') };
    // both start at ten, where a condition keeps them apart; one also starts when the motion begins, the other when it ends
    const A = auto('a', { triggers: [{ trigger: 'time', at: '22:00:00' }, on(MOTION, 'on')], conditions: [{ condition: 'state', entity_id: DOOR, state: 'off' }], actions: [light('turn_on')] });
    const B = auto('b', { triggers: [{ id: 't', trigger: 'time', at: '22:00:00' }, Object.assign({ id: 'm' }, on(MOTION, 'off'))], conditions: [{ condition: 'or', conditions: [{ condition: 'trigger', id: 'm' }, { condition: 'state', entity_id: DOOR, state: 'on' }] }], actions: [light('turn_off')] });
    const refs = (x) => L.analyze(x.cfg, false, () => true).refs, found = L.findConflicts([A, B].map((x) => ({ id: x.id, cfg: x.cfg, refs: refs(x) })), () => []), c2 = found[0];
    const eng = new L.Sandbox(opts(Object.assign(autoOn([A, B]), lit), [A, B]));
    await eng.start(); await eng.userSet(MOTION, 'on'); await eng.advance(10000); await eng.userSet(MOTION, 'off'); await eng.advance(1000);
    const near = L.conflictNear(c2)(eng);
    check('conflict: on when the motion begins and off when it ends is the order of things: not the conflict, though the two do share ten o\'clock', found.length === 1 && c2.cause === 'time@22:00:00' && L.conflictGoal(c2)(eng) === null, [found, eng.log.filter((e) => e.kind === 'call').map((e) => e.svc)]);
    check('conflict: ... it is two telling it close together, said apart: who, how much later, and not from one occurrence', !!near && near.first.who === 'automation.a' && near.then.who === 'automation.b' && near.until - near.t === 10000 && near.same === false, near);
    const none = await seek(lit, [A, B], L.conflictGoal(c2), { max: 300 });
    check('conflict: ... and looked for, nothing makes the two do it from what they share: the condition keeps them apart there', none.found === null && none.tried > 5, none.tried);
    const both = auto('b', { triggers: [{ trigger: 'time', at: '22:00:00' }], actions: [light('turn_off')] }), c3 = L.findConflicts([A, both].map((x) => ({ id: x.id, cfg: x.cfg, refs: refs(x) })), () => [])[0];
    const ten = await seek(lit, [A, both], L.conflictGoal(c3), { max: 300 });
    check('conflict: with nothing keeping them apart at ten, that is found, and it is one occurrence that set both off', !!ten.found && ten.found.hit.same === true, ten.found && ten.found.hit);
    // another time of one's own isn't the time they share: on at half a minute to, off on the minute (kept apart there by the door)
    const A2 = auto('a', { triggers: [{ trigger: 'time', at: '07:01:00' }, { trigger: 'time', at: '07:00:30' }], conditions: [{ condition: 'state', entity_id: DOOR, state: 'off' }], actions: [light('turn_on')] });
    const B2 = auto('b', { triggers: [{ trigger: 'time', at: '07:01:00' }], conditions: [{ condition: 'state', entity_id: DOOR, state: 'on' }], actions: [light('turn_off')] });
    const c4 = L.findConflicts([A2, B2].map((x) => ({ id: x.id, cfg: x.cfg, refs: refs(x) })), () => [])[0], e2 = new L.Sandbox(opts(Object.assign(autoOn([A2, B2]), lit), [A2, B2]));
    await e2.start(); await e2.advance(40000); await e2.userSet(DOOR, 'on'); await e2.advance(30000);
    check('conflict: a time of one\'s own isn\'t the time they share', !!c4 && c4.cause === 'time@07:01:00' && e2.log.filter((e) => e.kind === 'call').length === 2 && L.conflictGoal(c4)(e2) === null && !!L.conflictNear(c4)(e2), e2.log.filter((e) => e.kind === 'call').map((e) => [e.t - T0, e.svc]));
    // an event the two share, come twice: on at the first, off at the second (the door keeps them apart each time)
    const ring = { trigger: 'event', event_type: 'bell' }, A3 = auto('a', Object.assign({}, A2.cfg, { triggers: [ring] })), B3 = auto('b', Object.assign({}, B2.cfg, { triggers: [ring] }));
    const c5 = L.findConflicts([A3, B3].map((x) => ({ id: x.id, cfg: x.cfg, refs: refs(x) })), () => [])[0], e3 = new L.Sandbox(opts(Object.assign(autoOn([A3, B3]), lit), [A3, B3], { brief: true }));
    await e3.start(); await e3.userEvent('bell', {}); await e3.advance(5000); await e3.userSet(DOOR, 'on'); await e3.userEvent('bell', {}); await e3.settle();
    const h5 = c5 && L.conflictGoal(c5)(e3), n4 = L.conflictNear(c4)(e2), K = JSON.stringify;
    check('0.39.0b16 conflict: an event they share, come twice, is what they share, and each says what set it off: an event by its name, a time by the clock', !!h5 && h5.same === false && K(h5.first.trig) === K({ key: 'event:bell', to: null }) && K(h5.then.trig) === K(h5.first.trig) && !!n4 && K([n4.first.trig, n4.then.trig]) === K([{ key: 'time@07:00:30', to: null }, { key: 'time@07:01:00', to: null }]), [c5, h5, n4]);
    // the first check's "started again in between": two occurrences of what they share, each setting both off
    check('conflict: two occurrences of what they share (a second motion while the first one\'s turning off is still to come) is the conflict, though not one occurrence', !!twice.found && twice.found.hit.same === false);
    // the logbook
    const src = (who, source) => ({ context_event_type: 'automation_triggered', context_entity_id: who, context_source: source }), st2 = (t, state, who, source) => Object.assign({ when: t, entity_id: HEAT, state }, src(who, source));
    const began = (t, who, source) => ({ when: t, entity_id: who, name: who, message: 'triggered by ' + source, source });
    const ev = 'automation.evening', ni = 'automation.night', mot = 'state of ' + MOTION;
    const p1 = L.conflictPast(cf, [st2(100, 'on', ev, mot), st2(110, 'off', ni, 'state of binary_sensor.other')]);
    check('conflict, logbook: one set off by what they share and the other by something else, ten seconds apart: close together, not seen', p1.seen.length === 0 && p1.near.length === 1 && p1.near[0].gap === 10000 && L.conflictLevel({ seen: p1.seen }) === 'maybe', p1);
    const p2 = L.conflictPast(cf, [Object.assign({ when: 100, entity_id: HEAT, state: 'on' }, { context_event_type: 'automation_triggered', context_entity_id: ev }), Object.assign({ when: 101, entity_id: HEAT, state: 'off' }, { context_event_type: 'automation_triggered', context_entity_id: ni })]);
    check('conflict, logbook: where it doesn\'t say what set them off, nothing is said of that: close together only', p2.seen.length === 0 && p2.near.length === 1, p2);
    const p3 = L.conflictPast(cf, [began(99, ev, mot), began(99.4, ni, mot), Object.assign({ when: 100, entity_id: HEAT, state: 'on' }, { context_event_type: 'automation_triggered', context_entity_id: ev }), Object.assign({ when: 103, entity_id: HEAT, state: 'off' }, { context_event_type: 'automation_triggered', context_entity_id: ni })]);
    check('conflict, logbook: the automations\' own rows say when and by what each was set off: together, by the same thing, it is seen, as one occurrence', p3.seen.length === 1 && p3.seen[0].same === true && p3.near.length === 0, p3);
    const p4 = L.conflictPast(cf, [began(40, ni, mot), began(99, ev, mot), st2(100, 'on', ev, mot), st2(103, 'off', ni, mot)]);
    check('conflict, logbook: each set off by what they share, a minute apart: seen, as two occurrences of it', p4.seen.length === 1 && p4.seen[0].same === false, p4);
    // (0.39.0b11, U06) what a change's own row says of its run goes before an earlier start of that automation
    const p5 = L.conflictPast(cf, [began(1, ev, mot), began(2, ni, mot), st2(100, 'on', ev, 'state of binary_sensor.a'), st2(101, 'off', ni, 'state of binary_sensor.b')]);
    check('conflict, logbook: what each change\'s own row says set it off goes before an earlier start by what they share, and is told', p5.seen.length === 0 && p5.near.length === 1 && p5.near[0].first.by === 'state of binary_sensor.a' && p5.near[0].then.by === 'state of binary_sensor.b', p5);
    const p6 = L.conflictPast(cf, [began(10, ev, mot), began(50, ev, 'state of binary_sensor.door'), began(10.1, ni, mot), st2(100, 'on', ev, mot), st2(101, 'off', ni, mot)]);
    check('conflict, logbook: a real one long after what set it off (a wait in both) is still that one, whatever else set one of them off since', p6.seen.length === 1 && p6.seen[0].same === true, p6);
    const p7 = L.conflictPast(cf, [began(10, ev, mot), began(11.5, ev, mot), began(11.6, ni, mot), st2(12, 'on', ev, mot), st2(13, 'off', ni, mot)]), p8 = L.conflictPast(cf, [began(10, ev, mot), began(11.5, ev, mot), began(11.6, ni, mot), st2(10.2, 'on', ev, mot), st2(13, 'off', ni, mot)]);
    check('conflict, logbook: of two occurrences close together, one start stands for one', p7.seen[0].same === true && p8.seen[0].same === false, [p7, p8]);
    const bell = Object.assign({}, cf, { cause: 'event:door_bell', to: [] });
    check('conflict, logbook: an event whose name only begins like what they share isn\'t it', L.conflictPast(bell, [st2(100, 'on', ev, "event 'door_bell_test'"), st2(101, 'off', ni, "event 'door_bell'")]).seen.length === 0);
    const sim = Object.assign({}, cf, { cause: 'sensor.temp', to: [] });
    check('conflict, logbook: a source that only begins like what they share isn\'t it', L.conflictPast(sim, [st2(100, 'on', ev, 'state of sensor.temp_outside'), st2(101, 'off', ni, 'state of sensor.temp_outside')]).seen.length === 0 && L.conflictPast(sim, [st2(100, 'on', ev, 'numeric state of sensor.temp'), st2(101, 'off', ni, 'state of sensor.temp')]).seen.length === 1);
    const tc = Object.assign({}, cf, { cause: 'time@22:00:00', to: [] }), at10 = Date.parse('2026-01-13T03:00:00Z') / 1000;
    const tp = (t0) => L.conflictPast(tc, [began(t0, ev, 'time'), began(t0 + 0.2, ni, 'time'), st2(t0 + 1, 'on', ev, 'time'), st2(t0 + 2, 'off', ni, 'time')], TZ);
    const tq = L.conflictPast(tc, [began(at10 - 3600, ev, 'time'), began(at10, ni, 'time'), st2(at10 - 3600 + 1, 'on', ev, 'time'), st2(at10 - 3600 + 30, 'off', 'automation.other', 'time'), st2(at10 + 1, 'on', ev, 'time'), st2(at10 + 2, 'off', ni, 'time')], TZ);
    check('conflict, logbook: a shared time is told by the home\'s clock: both at ten is seen; one set off at nine isn\'t that', tp(at10).seen.length === 1 && tq.seen.length === 0 && tq.near.length === 1, [tp(at10), tq]);
    check('conflict, logbook: an event they share is told by its name', L.conflictPast(Object.assign({}, cf, { cause: 'event:door_bell', to: [] }), [st2(100, 'on', ev, "event 'door_bell'"), st2(101, 'off', ni, "event 'door_bell'")]).seen.length === 1 && L.conflictPast(Object.assign({}, cf, { cause: 'event:door_bell', to: [] }), [st2(100, 'on', ev, "event 'other'"), st2(101, 'off', ni, "event 'door_bell'")]).seen.length === 0);
    // every shared start of a pair, and a word said of the pair
    const P1 = auto('p', { triggers: [{ trigger: 'time', at: '22:00:00' }, on(DOOR, 'on')], actions: [light('turn_on')] }), Q1 = auto('q', { triggers: [{ trigger: 'time', at: '22:00:00' }, on(DOOR, 'on')], actions: [light('turn_off')] });
    const f2 = L.findConflicts([P1, Q1].map((x) => ({ id: x.id, cfg: x.cfg, refs: refs(x) })), () => []);
    check('conflict: two that share two starts are one conflict that names both', f2.length === 1 && f2[0].causes.map((x) => x.key).sort().join() === `${DOOR},time@22:00:00` && f2[0].causes.some((x) => x.key === f2[0].cause), f2);
    const P2 = auto('p', Object.assign({}, P1.cfg, { triggers: [on(DOOR, 'on')] })), Q2 = auto('q', Object.assign({}, Q1.cfg, { triggers: [on(DOOR, 'on')] })), f1 = L.findConflicts([P2, Q2].map((x) => ({ id: x.id, cfg: x.cfg, refs: refs(x) })), () => []);
    const said = { [L.conflictKey(f1[0])]: { level: 'meant', sig: L.conflictSig(f1[0]) } };
    check('conflict: said to be intended while they shared one start, it is asked again once they share another too', !!L.conflictMeant(f1[0], said) && L.conflictKey(f1[0]) === L.conflictKey(f2[0]) && !L.conflictMeant(f2[0], said), [L.conflictSig(f1[0]), L.conflictSig(f2[0])]);
    check('conflict: ... and a word said before a pair\'s starts were all kept is still that word (one start: as it was written then)', L.conflictSig(f1[0]) === L.conflictSig(Object.assign({}, f1[0], { causes: undefined })));
  }
  // ---- (0.39.0b3) a number as it is typed into a form: taken as it is, or said to be wrong; never made into another
  {
    const n = (raw, o) => L.typedNumber(raw, o), j = JSON.stringify;
    check('typed number: whole seconds, minutes and hours come to seconds', j([n('10'), n('5', { unit: 60 }), n('2', { unit: 3600 }), n('0')]) === j([{ v: 10 }, { v: 300 }, { v: 7200 }, { v: 0 }]), [n('10'), n('5', { unit: 60 }), n('2', { unit: 3600 }), n('0')]);
    check('typed number: less than a second isn\'t made into none, nor 1.5 into 2', n('0.4').bad === 'part' && n('1.5').bad === 'part', [n('0.4'), n('1.5')]);
    check('typed number: half a minute is 30 s; a part of a minute that isn\'t whole seconds is said', n('0.5', { unit: 60 }).v === 30 && n('0.001', { unit: 60 }).bad === 'part' && n(' 1.50 ', { unit: 60 }).v === 90, [n('0.5', { unit: 60 }), n('0.001', { unit: 60 })]);
    check('typed number: nothing typed, what is no number and less than none are each said, not swapped for the value before', n('').bad === 'empty' && n(null).bad === 'empty' && n('abc').bad === 'nan' && n('-1').bad === 'neg', [n(''), n(null), n('abc'), n('-1')]);
    check('typed number: more than the most is said, not cut to the most', n('32', { unit: 86400, max: L.ruleMax('secs') }).bad === 'max' && n('31', { unit: 86400, max: L.ruleMax('secs') }).v === 31 * 86400 && n('10001', { max: L.ruleMax('n') }).bad === 'max' && n('10000', { max: L.ruleMax('n') }).v === 10000, [n('32', { unit: 86400, max: L.ruleMax('secs') }), n('10001', { max: L.ruleMax('n') })]);
    check('typed number: a wait is told to the thousandth of a second, no finer', n('0.5', { unit: 1000 }).v === 500 && n('0.0004', { unit: 1000 }).bad === 'part' && n('367', { unit: 86400000, max: L.CHECK_WAIT_MAX }).bad === 'max', [n('0.5', { unit: 1000 }), n('0.0004', { unit: 1000 })]);
    check('typed number: the most a form takes is the most a rule is kept with', L.cleanRule({ k: 'atmost', id: PUMP, is: 'on', secs: L.ruleMax('secs') + 5 }).secs === L.ruleMax('secs') && L.cleanRule({ k: 'times', id: 'automation.a', how: 'eq', n: L.ruleMax('n') + 5 }).n === L.ruleMax('n'));
  }

  // ---- (0.39.0b3) a rule about an attribute: a thermostat's fan mode, where the state (heat) says nothing of what was done
  {
    const ZONE = 'climate.zone', HOB = 'binary_sensor.hob', fan = (m) => ({ action: 'climate.set_fan_mode', target: { entity_id: ZONE }, data: { fan_mode: m } });
    const keepA = (x) => JSON.stringify(L.cleanRule(x)), within = { k: 'within', id: ZONE, attr: 'fan_mode', is: 'on', other: HOB, otherIs: 'on', secs: 10 };
    check('attr: a rule keeps the attribute it is about beside the entity, on either half', keepA(within) === JSON.stringify({ k: 'within', id: ZONE, attr: 'fan_mode', is: 'on', other: HOB, otherIs: 'on', secs: 10 })
      && keepA({ k: 'apart', id: PUMP, is: 'on', other: ZONE, otherAttr: 'preset_mode', otherIs: 'away' }) === JSON.stringify({ k: 'apart', id: PUMP, is: 'on', other: ZONE, otherAttr: 'preset_mode', otherIs: 'away', secs: 5 }), [keepA(within)]);
    check('attr: a number is kept as the number it is (21.0 is 21), so what is typed and what it holds can be the same', L.cleanRule({ k: 'atmost', id: ZONE, attr: 'temperature', is: '21.0', secs: 60 }).is === '21' && L.attrStr(21) === '21' && L.attrStr('21.50') === '21.5' && L.attrStr(true) === 'true' && L.attrStr('auto') === 'auto' && L.attrStr(null) === null);
    check('attr: one entity can be both halves when they are two things of it; a run or a message has no attributes', !!L.cleanRule({ k: 'within', id: ZONE, attr: 'fan_mode', is: 'on', other: ZONE, otherIs: 'heat' }) && !L.cleanRule({ k: 'within', id: ZONE, attr: 'fan_mode', is: 'on', other: ZONE, otherAttr: 'fan_mode', otherIs: 'auto' })
      && !('attr' in L.cleanRule({ k: 'times', id: 'automation.a', attr: 'x', n: 1 })) && !('attr' in L.cleanRule({ k: 'atmost', id: PUMP, attr: '', is: 'on' })));
    // lanes: of the attribute, from what the log says changed
    const log = [{ kind: 'state', id: 1, t: 1000, key: HOB, from: 'off', to: 'on' }, { kind: 'state', id: 2, t: 2000, key: ZONE, from: 'heat', to: 'heat', attrs: { fan_mode: 'on' } }, { kind: 'state', id: 3, t: 3000, key: ZONE, from: 'heat', to: 'off', attrs: { hvac_action: 'off' } }, { kind: 'state', id: 4, t: 9000, key: ZONE, from: 'off', to: 'off', attrs: { fan_mode: 'auto' } }];
    const start = { [ZONE]: S('heat', { fan_mode: 'auto' }), [HOB]: S('off') }, lanes = L.ruleLanes(log, 0, (id) => start[id] || null), says = (l) => l.map((x) => `${x.t / 1000}:${x.s}`).join();
    check('attr: an attribute\'s lane starts from what it was and has each change of it, and only of it', says(lanes(ZONE, 'fan_mode')) === '0:auto,2:on,9:auto' && says(lanes(ZONE, null)) === '0:heat,3:off' && says(lanes(ZONE, 'swing_mode')) === '0:null', [says(lanes(ZONE, 'fan_mode')), says(lanes(ZONE, null))]);
    const r1 = L.runRule(L.cleanRule(within), lanes, 20000, log), r2 = L.runRule(L.cleanRule(Object.assign({}, within, { secs: 0 })), lanes, 20000, log), r3 = L.runRule(L.cleanRule(Object.assign({}, within, { is: 'low' })), lanes, 20000, log);
    check('attr: held on the attribute: on within 10 s of the hob coming on holds, at once doesn\'t, a mode it never took never came', r1.ok && r1.asked === 1 && !r2.ok && r2.at === 1000 && r2.to === 2000 && !r3.ok && r3.never === true, [r1, r2, r3]);
    const r4 = L.runRule(L.cleanRule({ k: 'atmost', id: ZONE, attr: 'fan_mode', is: 'on', secs: 5 }), lanes, 20000, log), r5 = L.runRule(L.cleanRule({ k: 'times', id: ZONE, attr: 'fan_mode', is: 'on', how: 'eq', n: 1 }), lanes, 20000, log);
    check('attr: for too long and how many times count the attribute\'s own stretches and changes', !r4.ok && r4.at === 2000 && r4.to === 9000 && r5.ok && r5.count === 1, [r4, r5]);
    const r6 = L.runRule(L.cleanRule({ k: 'within', id: ZONE, attr: 'swing_mode', is: 'on', other: HOB, otherIs: 'on', secs: 10 }), lanes, 20000, log);
    check('attr: an attribute the run never had isn\'t known: it can\'t be told, and which attribute is said', !r6.ok && r6.at === null && r6.unsure.length === 1 && r6.unsure[0].id === ZONE && r6.unsure[0].attr === 'swing_mode', r6);
    const hold = (attr) => L.runRule(L.cleanRule(Object.assign({ k: 'hold', id: ZONE, other: HOB, otherIs: 'on' }, attr ? { attr } : {})), lanes, 20000, log);
    check('attr: left alone is of the attribute too: its fan mode changed while the hob was on, and became on', !hold('fan_mode').ok && hold('fan_mode').became === 'on' && hold('fan_mode').n === 2 && hold('swing_mode').ok && !hold(null).ok && hold(null).became === 'off', [hold('fan_mode'), hold(null)]);
    // on a run of the sandbox: a check with the rule, and with the attribute expected at its end
    const items = [auto('hob_on', { triggers: [on(HOB, 'on')], actions: [fan('on')] })], st = { [HOB]: S('off'), [ZONE]: S('heat', { fan_mode: 'auto', fan_modes: ['auto', 'on', 'low'] }) };
    const c1 = await chk(st, items, [set(HOB, 'on'), wait(5000)], [within, { k: 'attr', id: ZONE, attr: 'fan_mode', state: 'on' }, { k: 'attr', id: ZONE, attr: 'fan_mode', state: 'low' }, { k: 'attr', id: ZONE, attr: 'swing_mode', state: 'on' }, { k: 'state', id: ZONE, state: 'heat' }]);
    check('attr: in a check: the rule holds as the automation sets the fan, and the attribute is expected at its end', c1.res[0].ok && c1.res[0].asked === 1 && c1.res[1].ok && c1.res[1].got === 'on' && !c1.res[2].ok && c1.res[2].got === 'on' && !c1.res[3].ok && c1.res[3].got === 'none' && c1.res[4].ok, c1.res);
    const c2 = await chk(st, [auto('hob_on', { triggers: [on(HOB, 'on')], actions: [fan('low')] })], [set(HOB, 'on'), wait(15000)], [within, { k: 'attr', id: ZONE, attr: 'fan_mode', state: 'on' }]);
    check('attr: ... and with the automation setting another mode both say so: the rule from when, the end with what it was', !c2.ok && !c2.res[0].ok && c2.res[0].never === true && !c2.res[1].ok && c2.res[1].got === 'low', c2.res);
    const kept = L.cleanCheck({ id: 'k', name: 'k', at: T0, items: [], start: st, steps: [set(HOB, 'on')], answers: [], expect: [{ k: 'attr', id: ZONE, attr: 'temperature', state: '21.0' }, { k: 'attr', id: ZONE, state: 'x' }] });
    check('attr: an expectation of an attribute is kept with its attribute and its value as that value is; one naming none is not known', JSON.stringify(kept.expect) === JSON.stringify([{ k: 'attr', id: ZONE, attr: 'temperature', state: '21' }]) && kept.cut.join() === 'unknown', kept);
    // what Explore tries for a rule that starts from an attribute, and the values an attribute can take
    const sets = L.seekSets(L.cleanRule({ k: 'within', id: PUMP, is: 'on', other: ZONE, otherAttr: 'fan_mode', otherIs: 'low' }), st);
    check('attr: to break a rule that starts from an attribute, the search sets it to that value and to another it can take', JSON.stringify(sets) === JSON.stringify([{ id: ZONE, state: null, attrs: { fan_mode: 'low' } }, { id: ZONE, state: null, attrs: { fan_mode: 'auto' } }]), sets);
    const av = L.attrValues(st[ZONE], 'fan_mode', ['low', 'high']), ab = L.attrValues(S('on', { boost: false }), 'boost'), an = L.attrValues(S('on', { brightness: 80 }), 'brightness', [120]);
    check('attr: the values offered: what the entity says it can be, the one it is first; yes and no; else only what was seen', av.fixed && av.vals.join() === 'auto,on,low,high' && ab.fixed && ab.vals.join() === 'false,true' && !an.fixed && an.vals.join() === '80,120', [av, ab, an]);
    check('attr: the attributes offered are those that say one thing of it, not its name, how it was set up, or the lists of what it can be', L.attrsOffered(S('heat', { friendly_name: 'Zone', fan_mode: 'auto', fan_modes: ['auto', 'on'], temperature: 21, icon: 'mdi:x', supported_features: 3, preset_mode: null, min_temp: 7, unit_of_measurement: '°C' })).join() === 'fan_mode,temperature' && L.attrsOffered(S('on', { friendly_name: 'Away', editable: true })).length === 0);
    check('attr: a value set back on an entity is of the kind it holds: a number, yes or no, or the word', L.attrLike('21', 20.5) === 21 && L.attrLike('true', false) === true && L.attrLike('on', 'auto') === 'on');
  }
  // ---- 0.39.0b12, an outside audit: what a run did, and what is known of it
  {
    // (B06) every attribute that changed is in the log, whatever order they come in
    const TH = 'climate.study', st = { [TH]: S('heat', { fan_mode: 'low' }) }, high = [{ k: 'atmost', id: TH, attr: 'fan_mode', is: 'high', secs: 5 }, { k: 'attr', id: TH, attr: 'fan_mode', state: 'high' }];
    const many = (n, last) => { const o = last ? {} : { fan_mode: 'high' }; for (let i = 0; i < n; i++) o['x' + i] = i; return last ? Object.assign(o, { fan_mode: 'high' }) : o; };
    const got = [];
    for (const n of [11, 12, 13, 20]) for (const last of [true, false]) { const r = await chk(st, [], [wait(1000), { op: 'set', id: TH, state: 'heat', attrs: many(n, last), whole: true }, wait(60000)], high); got.push([r.ok, r.res[0].ok, r.res[0].at - T0, r.res[1].ok].join()); }
    check('0.39.0b12 (B06) a rule about an attribute is held to it, however many others changed with it and in whatever order', got.every((x) => x === 'false,false,1000,true'), got);
    const gone = await chk({ [TH]: S('heat', Object.assign(many(14), { fan_mode: 'high' })) }, [], [wait(1000), { op: 'set', id: TH, state: 'heat', attrs: {}, whole: true }, wait(60000)], [high[0]]);
    check('0.39.0b12 (B06) ... the last of many that goes is seen to go', gone.log.some((e) => e.kind === 'state' && e.attrs && e.attrs.fan_mode === null), [gone.ok, gone.unsure]);
    // (B14) while the thermostat is unavailable, what its fan was last isn't what it is
    const rules = [{ k: 'times', id: TH, attr: 'fan_mode', is: 'high', how: 'most', n: 0 }, { k: 'atmost', id: TH, attr: 'fan_mode', is: 'high', secs: 5 }];
    const out = { state: { op: 'set', id: TH, state: 'unavailable' }, whole: { op: 'set', id: TH, state: 'unavailable', attrs: { fan_mode: 'low' }, whole: true }, empty: { op: 'set', id: TH, state: 'unavailable', attrs: {}, whole: true } }, back = { op: 'set', id: TH, state: 'heat', attrs: { fan_mode: 'low' }, whole: true };
    const blind = {};
    for (const [k, s] of Object.entries(out)) { const r = await chk(st, [], [wait(1000), s, wait(60000), back, wait(1000)], rules); blind[k] = [r.ok, ...r.res.map((x) => (x.unsure || []).map((u) => [u.id, u.attr, (u.from - T0) / 1000, (u.until - T0) / 1000].join()).join(';'))].join('|'); }
    check('0.39.0b12 (B14) an attribute of something unavailable isn\'t known, whether its last value is still there or not: which, and from when until when', new Set(Object.values(blind)).size === 1 && blind.state === `false|${TH},fan_mode,1,61|${TH},fan_mode,1,61`, blind);
    const first = await chk({ [TH]: S('unavailable', { fan_mode: 'low' }) }, [], [wait(20000), back, wait(1000)], rules), ends = await chk(st, [], [wait(1000), out.state, wait(1000)], [{ k: 'attr', id: TH, attr: 'fan_mode', state: 'low' }]);
    check('0.39.0b12 (B14) ... from the start, too; and nor is how it ends', !first.ok && first.res[1].unsure.length === 1 && !ends.ok && !!ends.unsure && ends.res[0].unsure[0].from === T0 + 1000, [first.res, ends.res]);
    const seen = await chk(st, [], [wait(1000), { op: 'set', id: TH, state: 'heat', attrs: { fan_mode: 'high' } }, wait(9000), { op: 'set', id: TH, state: 'heat', attrs: { fan_mode: 'low' } }, wait(1000), out.state, wait(60000)], rules);
    check('0.39.0b12 (B14) ... and what was seen broken before that is broken all the same', !seen.ok && !seen.unsure && seen.res[1].at === T0 + 1000 && seen.res[1].to === T0 + 10000, seen.res);
    // (B07) one account of a run: a pump turned on, and the run ended by a stop step
    const dry = { [MOTION]: S('off'), [PUMP]: S('off') }, id = 'automation.pump', turn = { action: 'switch.toggle', target: { entity_id: PUMP } }, go = [set(MOTION, 'on'), wait(1000)];
    const pump = (actions, more) => [auto('pump', Object.assign({ triggers: [on(MOTION, 'on')], actions }, more))], of = (...ks) => ks.map((k) => (k === 'once' ? { k: 'times', id, how: 'eq', n: 1 } : k === 'never' ? { k: 'times', id, how: 'most', n: 0 } : { k, id }));
    const table = {};
    const cases = { finished: [turn], stopped: [turn, { stop: 'Done' }], 'stopped first': [{ stop: 'Done' }, turn], error: [turn, { stop: 'No', error: true }], going: [turn, { delay: 30 }], condition: [turn, { condition: 'state', entity_id: MOTION, state: 'off' }] };
    for (const [k, a] of Object.entries(cases)) { const r = await chk(dry, pump(a), go, of('once', 'never', 'ran', 'stopped', 'notran')); table[k] = r.res.map((x) => (x.unsure && x.unsure.length ? '?' : x.ok ? 'y' : 'n')).join(''); }
    const cut = (await chk(dry, pump(cases.stopped), go, of('notran', 'ran'))).res, held = (await chk(dry, pump([turn], { conditions: [{ condition: 'state', entity_id: PUMP, state: 'on' }] }), go, of('ran'))).res[0], none = (await chk(dry, pump(cases['stopped first']), go, of('notran'))).res[0];
    check('0.39.0b13 one that was stopped on its way says that it had started, and what it did first; one its conditions stopped doesn\'t', cut.every((x) => !x.ok && x.part && x.did[0].how === 'stopped' && x.did[0].svc === 'switch.toggle' && x.did[0].ents.join() === PUMP) && !held.part && none.part && none.did[0].svc === null, [cut, held, none]);
    // (after 0.39.0b13, an outside audit, D03) what a run did is its own, not what the next one of the same automation did
    {
      const GO = 'input_boolean.go', st = { [GO]: S('on'), [MOTION]: S('off'), [PUMP]: S('off') }, gate = { condition: 'state', entity_id: GO, state: 'off' }, trig = [on(MOTION, 'on')], say = (x) => [x.part, ...['stopped', 'finished'].map((k) => { const d = x.did.find((y) => y.how === k); return d ? d.svc || 'nothing' : '-'; })].join();
      const two = (gap) => [set(MOTION, 'on'), ...(gap ? [wait(gap)] : []), set(GO, 'off'), set(MOTION, 'off'), set(MOTION, 'on'), wait(1000)], own = {};
      for (const gap of [5000, 0]) own[gap] = say((await chk(st, pump([gate, turn], { triggers: trig }), two(gap), of('notran'))).res[0]);
      check('0.39.0b14 (D03) one stopped before it did anything isn\'t given what the next run did, five seconds later or in the same moment', Object.values(own).every((x) => x === 'true,nothing,switch.toggle'), own);
      // (after 0.39.0b14, an outside audit, E05) two that ended the same way are two all the same
      const both = pump([{ if: [{ condition: 'state', entity_id: MOTION, state: 'on' }], then: [{ action: 'switch.turn_on', target: { entity_id: PUMP } }], else: [{ action: 'switch.turn_off', target: { entity_id: PUMP } }] }, { stop: 'Done' }], { triggers: [{ trigger: 'state', entity_id: MOTION }] });
      const twice = (await chk(st, both, [set(MOTION, 'on'), wait(5000), set(MOTION, 'off'), wait(1000)], of('notran'))).res[0], four = (await chk(st, both, [set(MOTION, 'on'), wait(5000), set(MOTION, 'off'), wait(1000), set(MOTION, 'on'), wait(5000), set(MOTION, 'off'), wait(1000)], of('notran'))).res[0], tell = (x) => x.did.map((d) => [d.how, d.svc, d.n].join(':')).join(' ');
      check('0.39.0b15 (E05) two that were stopped each keep what they did first, in their order; those that did the same are counted', tell(twice) === 'stopped:switch.turn_on:1 stopped:switch.turn_off:1' && tell(four) === 'stopped:switch.turn_on:2 stopped:switch.turn_off:2', [twice, four]);
      // (the first is still waiting when the second does something, and is stopped after it)
      const par = pump([{ if: [{ condition: 'state', entity_id: GO, state: 'on' }], then: [{ delay: 10 }, { stop: 'Late' }] }, turn], { mode: 'parallel', triggers: trig });
      const over = say((await chk(st, par, [set(MOTION, 'on'), wait(1000), set(GO, 'off'), set(MOTION, 'off'), set(MOTION, 'on'), wait(20000)], of('notran'))).res[0]);
      check('0.39.0b14 (D03) ... nor of two that go on side by side', over === 'true,nothing,switch.toggle', over);
    }
    const shut = await chk(dry, pump([turn], { conditions: [{ condition: 'state', entity_id: PUMP, state: 'on' }] }), go, of('once', 'never', 'ran', 'stopped', 'notran'));
    check('0.39.0b12 (B07) ran once, never ran, runs to the end, is stopped, doesn\'t run: said alike of a run that finished, was stopped (by a step, at once, by a condition), ended in an error, is still going', JSON.stringify(table) === JSON.stringify({ finished: 'ynynn', stopped: 'ynnyn', 'stopped first': 'ynnyn', error: 'ynnnn', going: 'yn??n', condition: 'ynnyn' }), table);
    check('0.39.0b12 (B07) ... and one its conditions didn\'t let start never ran', shut.res.map((x) => (x.ok ? 'y' : 'n')).join('') === 'nynyy', shut.res);
    const redo = await chk(dry, pump([turn, { delay: 30 }], { mode: 'restart' }), [set(MOTION, 'on'), wait(1000), set(MOTION, 'off'), set(MOTION, 'on'), wait(40000)], [{ k: 'times', id, how: 'eq', n: 2 }, { k: 'notran', id }]);
    check('0.39.0b12 (B07) ... and one restarted on its way did run', redo.res[0].ok && !redo.res[1].ok, redo.res);
    // (B08) a run that waits its turn was taken when it joined the queue: where a count breaks doesn't move with how long the scenario is
    const queued = pump([turn, { delay: 30 }], { mode: 'queued', max: 2 }), at = {};
    for (const s of [2, 40, 70]) { const r = await chk(dry, queued, [set(MOTION, 'on'), wait(1000), set(MOTION, 'off'), set(MOTION, 'on'), wait((s - 1) * 1000)], [{ k: 'times', id, how: 'most', n: 1 }]); at[s] = [r.res[0].count, (r.res[0].at - T0) / 1000].join(); }
    check('0.39.0b12 (B08) a queued run too many is one too many from when it was queued, waiting, running or over', JSON.stringify(at) === '{"2":"2,1","40":"2,1","70":"2,1"}', at);
    const third = await chk(dry, queued, [set(MOTION, 'on'), wait(1000), set(MOTION, 'off'), set(MOTION, 'on'), set(MOTION, 'off'), set(MOTION, 'on'), wait(90000)], [{ k: 'times', id, how: 'eq', n: 2 }]);
    check('0.39.0b12 (B08) ... and one the queue had no room for is none', third.ok, third.res);
  }
  // (B12) what the logbook proves of two automations that undid each other
  {
    const ev = 'automation.evening', ni = 'automation.night', ms = Date.parse('2026-01-13T02:00:00Z') / 1000, cf = (cause) => ({ entity: HEAT, a: { who: ev, svc: 'turn_on' }, b: { who: ni, svc: 'turn_off' }, cause, to: [], how: 'opposite' });
    const row = (t, state, who, source) => ({ when: t, entity_id: HEAT, state, context_event_type: 'automation_triggered', context_entity_id: who, context_source: source }), began = (t, who, source) => ({ when: t, entity_id: who, name: who, message: 'triggered by ' + source, source });
    const n = (c, rows) => { const p = L.conflictPast(cf(c), rows, TZ); return [p.seen.length, p.near.length].join(); }, two = (src, a = ms, b = ms + 1) => [row(a, 'on', ev, src), row(b, 'off', ni, src)];
    const bare = n('time@22:00:00', two('time')), other = n('time@22:00:00', [began(ms - 1, ev, 'time'), began(ms - 0.1, ni, 'time'), ...two('time')]), right = n('time@21:00:00', [began(ms, ev, 'time'), began(ms + 0.2, ni, 'time'), ...two('time', ms + 0.1, ms + 1)]);
    const late = n('time@21:00:00', [began(ms, ev, 'time'), began(ms + 0.2, ni, 'time'), ...two('time', ms + 0.1, ms + 40)]);
    check('0.39.0b12 (B12) "time" in the logbook is the time they share only where a start says so: with no start, or at another time, it is one after the other', bare === '0,1' && other === '0,1' && right === '1,0' && late === '1,0', { bare, other, right, late });
    check('0.39.0b12 (B12) ... and an event is the one of just that name, large and small letters too', n('event:door_bell', [row(ms, 'on', ev, "event 'DOOR_BELL'"), row(ms + 1, 'off', ni, "event 'door_bell'")]) === '0,1' && n('event:door_bell', two("event 'door_bell'")) === '1,0' && n('event:DOOR_BELL', two("Event 'DOOR_BELL'")) === '1,0');
  }
})();
