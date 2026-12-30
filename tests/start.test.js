// What a scenario starts from (0.39.0b16, lib/sandbox/start.js): one form of it, whoever makes it (a run kept as a check, recorded history) and
// whoever plays it (Checks, Compare, Show). Nothing of it is lost on the way in without a word: since when each thing had been so, an attribute too
// long to keep, what a call handed over, a trigger that was counting already. On Home Assistant's own core (tests/lib/bench.js).
'use strict';
const L = require('./lib/board-lib.js');
const { check } = require('./lib/check.js');
const { benched, haHas } = require('./lib/bench.js');
const T0 = Date.parse('2026-01-12T17:00:00Z'), J = JSON.stringify, iso = (t) => new Date(t).toISOString();
// ago: seconds before T0 its state became so (null: nobody says); still: ... and anything of it was last another
const S = (state, ago = 9e5, attributes = {}, still = ago) => Object.assign({ state: String(state), attributes }, ago == null ? {} : { last_changed: iso(T0 - ago * 1000), last_updated: iso(T0 - still * 1000) });
const opts = (states, items, more) => benched(Object.assign({ states, items, now: T0, tz: 'UTC', resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition' }, more));
const GO = { trigger: 'event', event_type: 'go' }, ON = { action: 'switch.turn_on', target: { entity_id: 'switch.h' } }, A = 'automation.a';
const auto = (conditions, actions = [ON], triggers = [GO]) => [{ id: A, cfg: { triggers, conditions, actions } }], base = { [A]: S('on'), 'switch.h': S('off') };
const isOn = [{ k: 'state', id: 'switch.h', state: 'on' }];
// kept as the page keeps it: made from the run, stored as text, and read back
const kept = (states, need, more) => L.cleanCheck(JSON.parse(J(L.cleanCheck(Object.assign({ id: 'c1', name: 'c', at: T0, start: L.checkStart(states, { at: T0, need }).start, items: [A], steps: [{ op: 'event', type: 'go' }], answers: [], expect: isOn }, more)))), { stored: true });
const says = async (c, o) => { const r = await L.runCheck(c, o); return r.says + (r.gaps.length ? ' ' + r.gaps.map((g) => g.why).join() : ''); };

(async () => {
  // ---- the form
  {
    const { startOf, startKept, startWith, startKnown, startAgain, asBegun, agesOf, checkStart } = L, a = startOf(S('on', 60, { x: 1 }, 20), T0);
    check('0.39.0b16 start: for how long it had been so, and for how long nothing of it had been another, said of the start and not as a time of day', J(a) === '{"state":"on","attributes":{"x":1},"age":60000,"still":20000}', a);
    check('0.39.0b16 start: since when nobody knows, or a time after the start: it isn\'t said, and so isn\'t known', !('age' in startOf(S('on', null), T0)) && !('age' in startOf(S('on', -5), T0)) && !('age' in startOf(Object.assign(S('on', 60), { late: true }), T0)));
    check('0.39.0b16 start: one of these stays as it is, whenever it is asked', J(startOf(a, T0 + 5e6)) === J(a) && J(startOf(JSON.parse(J(a)), 0)) === J(a));
    const big = 'x'.repeat(900), huge = 'x'.repeat(40000), of = S('1', 60, { big, unit: 'W', huge });
    const some = startKept('sensor.f', of, false, T0), need = startKept('sensor.f', of, true, T0);
    check('0.39.0b16 start: a long attribute is kept where something goes by the entity, and named where it isn\'t kept', J(Object.keys(some.attributes)) === '["unit"]' && J(some.left) === '["big","huge"]' && J(Object.keys(need.attributes)) === '["big","unit"]' && J(need.left) === '["huge"]', [some.left, need.left]);
    check('0.39.0b16 start: ... what a select or a timer is set up with is kept whoever goes by it', (startKept('select.m', S('a', 60, { options: Array.from({ length: 90 }, (_, i) => 'mode ' + i) }), false, T0).attributes.options || []).length === 90);
    check('0.39.0b16 start: turned the other way it is of no known age; with an attribute of another it is as old as it was', !('age' in startWith(a, { state: 'off' })) && startWith(a, { state: 'on', attributes: {} }).age === 60000);
    const read = (x) => (L.cleanCheck({ id: 'c', at: T0, start: { 'light.a': x }, steps: [{ op: 'next' }], expect: isOn }, { stored: true }).cut || []).join();
    check('0.39.0b16 start: a part this board doesn\'t know is noticed, and a stored check that has one can\'t pass here', startKnown(a) && !startKnown(Object.assign({ whence: 1 }, a)) && read(a) === '' && read(Object.assign({ whence: 1 }, a)) === 'unknown', [read(a), read(Object.assign({ whence: 1 }, a))]);
    const b = asBegun('light.a', a, 5e12), late = asBegun('light.a', { state: 'on', attributes: {} }, 5e12, { attributes: { effect: 'x' } });
    check('0.39.0b16 start: played, it has been so since that long before, whatever the hour; one from before says that it isn\'t known, and what the home\'s has that it may have had', Date.parse(b.last_changed) === 5e12 - 60000 && Date.parse(b.last_updated) === 5e12 - 20000 && !b.late && late.late === true && J(late.left) === '["effect"]', [b, late]);
    check('0.39.0b16 start: from the recorder, since when it had been so when a period began', J(agesOf([(T0 - 60000) / 1000, (T0 - 20000) / 1000], T0)) === '{"age":60000,"still":20000}' && J(agesOf(null, T0)) === '{}' && J(agesOf([T0 / 1000 + 9, T0 / 1000 + 9], T0)) === '{}');
    const again = startAgain({ 'light.a': { state: 'on', attributes: { x: 1 } }, 'light.b': { state: 'on', attributes: {} }, 'light.c': a }, { 'light.a': S('on', 60, { x: 2, y: 3 }), 'light.b': S('off', 60) }, T0);
    check('0.39.0b16 start: one from before, recorded again: what it had stays, and what it didn\'t say is the home\'s where that is in the same state', J(again.filled) === '["light.a","light.b"]' && J(again.start['light.a']) === '{"state":"on","attributes":{"x":1,"y":3},"age":60000,"still":60000}' && again.start['light.b'].age === 0 && again.start['light.c'].age === 60000, again);
    const st = checkStart({ 'light.a': S('on', 60), 'light.b': S('on', 60) }, { at: T0, had: { 'light.a': { state: 'off', attributes: {}, age: 5 } }, need: ['light.a', 'light.b', 'light.gone'] });
    check('0.39.0b16 start: what its first recording had is never swapped for what the home is now, and one needed that nothing knows is named', st.start['light.a'].state === 'off' && st.start['light.b'].age === 60000 && J(st.unknown) === '["light.gone"]', st);
  }

  // ---- an answer is the same, live and as a check of it
  const both = async (name, conds, states, want = 'on', wantCheck = want === 'on' ? 'pass' : 'fail') => {
    const st = Object.assign({}, base, states), o = opts(st, auto(conds)), e = new L.Sandbox(o);
    await e.start(); await e.userEvent('go', {}); await e.settle();
    const c = await says(kept(st, Object.keys(st)), o), later = await says(kept(st, Object.keys(st)), opts(st, auto(conds), { now: T0 + 86400000 * 40 }));
    check('0.39.0b16 start: ' + name, e.get('switch.h').state === want && c === wantCheck && later === c, [e.get('switch.h').state, c, later]);
  };
  const W = 'binary_sensor.w', forS = (n) => ({ condition: 'state', entity_id: W, state: 'on', for: { seconds: n } }), secs = (n) => `{{ (now() - states.${W}.last_changed).total_seconds() > ${n} }}`;
  await both('on since a minute is on for thirty seconds: in the sandbox, in a check of it, and forty days later', [forS(30)], { [W]: S('on', 60) });
  await both('... and not for two minutes', [forS(120)], { [W]: S('on', 60) }, 'off');
  await both('... asked by a template too', [secs(30)], { [W]: S('on', 60) });
  await both('... and since when anything of it was last another is held apart from that', [`{{ (now() - states.${W}.last_updated).total_seconds() < 30 and (now() - states.${W}.last_changed).total_seconds() > 30 }}`], { [W]: S('on', 60, { a: 1 }, 10) });
  await both('a forecast of a few thousand characters that a condition goes by is in the check', ["{{ (state_attr('sensor.f', 'forecast') or []) | length > 10 }}"], { 'sensor.f': S('1', 60, { forecast: Array.from({ length: 120 }, (_, i) => ({ t: i, rain: 5, wind: 'from the west' })) }) });
  await both('... and one too long to keep is said to be missing: that isn\'t a sensor without a forecast', ["{{ (state_attr('sensor.f', 'forecast') or []) | length > 10 }}"], { 'sensor.f': S('1', 60, { forecast: Array.from({ length: 1200 }, (_, i) => ({ t: i, rain: 5, wind: 'from the west' })) }) }, 'on', 'cant vague');
  await both('... nor does one that asks whether it has one get an answer', ["{{ 'forecast' not in states.sensor.f.attributes }}"], { 'sensor.f': S('1', 60, { forecast: 'x'.repeat(40000) }) }, 'off', 'cant vague');
  {
    const st = Object.assign({}, base, { [W]: S('on', 60) }), c = kept(st, Object.keys(st)), old = Object.assign({}, c, { start: Object.fromEntries(Object.entries(c.start).map(([k, s]) => [k, { state: s.state, attributes: s.attributes }])) });
    check('0.39.0b16 start: a check from before that goes by since when can\'t tell, and one that doesn\'t passes as it did', await says(old, opts(st, auto([secs(30)]))) === 'cant unsaid' && await says(old, opts(st, auto([{ condition: 'state', entity_id: W, state: 'on' }]))) === 'pass');
    const r = [await L.cmpRun(c, opts(st, auto([])), { items: auto([forS(30)]) }), await L.cmpRun(c, opts(st, auto([])), { items: auto([forS(120)]) })];
    check('0.39.0b16 start: Compare plays both versions from it: an edit of 30 seconds to two minutes is told apart', r[0].eng.get('switch.h').state === 'on' && r[1].eng.get('switch.h').state === 'off', r.map((x) => x.eng.get('switch.h').state));
    const H = L.sbxHistory({ [W]: [{ s: 'on', a: {}, lu: T0 / 1000 }] }, { inputs: [W], outputs: [], autos: [A], from: T0, to: T0 + 6e5, events: [], starts: [], whose: {}, before: { [W]: [T0 / 1000 - 3600, T0 / 1000 - 3600] } });
    check('0.39.0b16 start: a stretch of history starts with things as old as the recorder has them, not as old as the stretch', H.start[W].age === 3600000 && L.sbxHistory({ [W]: [{ s: 'on', a: {}, lu: T0 / 1000 }] }, { inputs: [W], outputs: [], autos: [A], from: T0, to: T0 + 6e5, events: [], starts: [], whose: {} }).start[W].age === undefined, H.start);
  }

  // ---- what a call handed over
  {
    const cfg = [{ id: A, cfg: { variables: { room: 'none' }, triggers: [GO], conditions: [], actions: [{ condition: 'template', value_template: "{{ room == 'hall' }}" }, ON] } }], past = (call) => ({ events: [], starts: [Object.assign({ t: T0 / 1000 + 5, id: A, source: '' }, call ? { call } : {})], heard: { items: [], since: {} } });
    const run = async (call, items = cfg) => {
      const s = L.pastStep(L.sbxPast(past(call), L.sbxHears(items), items).starts[0]), st = Object.assign({}, base);
      return [s, await says(kept(st, Object.keys(st), { steps: [s] }), opts(st, items))];
    };
    const [hall, attic, none, plain] = [await run({ vars: { room: 'hall' }, conds: false }), await run({ vars: { room: 'attic' }, conds: false }), await run(null), await run(null, auto([]))];
    check('0.39.0b16 start: a recorded call with variables is played with them, before those of the automation\'s own', J(hall[0].vars) === '{"room":"hall"}' && hall[1] === 'pass' && attic[1] === 'fail', [hall, attic]);
    check('0.39.0b16 start: ... one of which nobody knows what it handed over isn\'t taken for one with nothing: what may have been part of it can\'t be told', none[0].unsaid === true && none[1] === 'cant handed' && plain[0].unsaid === true && plain[1] === 'pass', [none, plain]);
    const loose = await run(null, [{ id: A, cfg: { triggers: [GO], conditions: [], actions: [{ choose: [{ conditions: '{{ scene is defined }}', sequence: [] }], default: [ON] }] } }]), its = await run(null, [{ id: A, cfg: { triggers: [GO], conditions: [], actions: [{ variables: { x: 1 } }, { condition: 'template', value_template: '{{ x == 1 and trigger.platform is none and this.state == "on" }}' }, ON] } }]);
    check('0.39.0b16 start: ... a name nothing gives a value is one of these too; one the run gives itself, or Home Assistant does, isn\'t', loose[1] === 'cant handed' && its[1] === 'pass', [loose[1], its[1]]);
    const off = Object.assign({}, base, { [W]: S('off', 60) }), asked = async (conds) => says(kept(off, Object.keys(off), { steps: [L.pastStep(L.sbxPast(past({ vars: {}, conds }), L.sbxHears(cfg), auto([forS(1)])).starts[0])] }), opts(off, auto([forS(1)])));
    check('0.39.0b16 start: ... and its conditions are asked where the call said so', await asked(true) === 'fail' && await asked(false) === 'pass');
  }

  // ---- a trigger that was counting already
  {
    const D = 'binary_sensor.d', open = { trigger: 'state', entity_id: D, to: 'on', for: { minutes: 5 } }, was = { variables: { was: '{{ trigger.from_state.state }}' } }, tell = (e) => e.log.filter((x) => x.kind === 'trigger' || x.code === 'counting').map((x) => `${x.kind === 'trigger' ? 'starts' : 'may'} at ${Math.round((x.t - T0) / 1000)}`).join();
    const go = async (states, trigger, steps = [], actions = [ON]) => { const e = new L.Sandbox(opts(Object.assign({}, base, states), auto([], actions, [trigger]))); await e.start(); for (const [at, s] of steps) { await e.advance(at); await e.userSet(D, s); } await e.advance(400000); await e.settle(); return e; };
    const d = (ago, s = 'on', still) => ({ [D]: S(s, ago, {}, still) }), said = async (...x) => tell(await go(...x));
    const got = { three: await said(d(180), open), ten: await said(d(600), open), unknown: await said(d(null), open), shut: await said(d(180, 'off'), open), closed: await said(d(180), open, [[60000, 'off']]), any: await said(d(180), { trigger: 'state', entity_id: D, for: '00:05:00' }), tpl: await said(Object.assign(d(180), { 'input_number.m': S(5) }), Object.assign({}, open, { for: { minutes: "{{ states('input_number.m') | int }}" } })) };
    check('0.39.0b16 start: "open for five minutes", three minutes in: two minutes later it starts, as it would at home', got.three === 'starts at 120' && got.any === 'starts at 120' && got.tpl === 'starts at 120', got);
    check('0.39.0b16 start: ... open for ten it has started already, shut or shut again it doesn\'t, and open since nobody knows when is said', got.ten === '' && got.shut === '' && got.closed === '' && got.unknown === 'may at 0', got);
    const from = await go(d(180), Object.assign({ from: 'off' }, open)), read = await go(d(180), open, [], [was, ON]), not = await go(d(180), open);
    check('0.39.0b16 start: ... what it was before nobody knows: a trigger that asks for it, or a run that goes by it, can\'t be told; and one that doesn\'t can', tell(from) === 'may at 120' && J([...from.leaned.keys()]) === `["${D}"]` && J([...read.leaned.keys()]) === `["${D}"]` && !not.leaned.size, [tell(from), [...from.leaned], [...read.leaned], [...not.leaned]]);
    const N = 'sensor.n', num = { trigger: 'numeric_state', entity_id: N, above: 25, for: '00:05:00' }, tp = { trigger: 'template', value_template: `{{ is_state('${D}', 'on') }}`, for: '00:05:00' };
    const may = [await said({ [N]: S(30, 60) }, num), await said(d(180), tp), await said({ 'climate.c': S('heat', 600, { hvac_action: 'heating' }, 60) }, { trigger: 'state', entity_id: 'climate.c', attribute: 'hvac_action', to: 'heating', for: '00:05:00' })];
    const no = [await said({ [N]: S(20, 60) }, num), await said({ [N]: S(30, 600) }, num), await said(d(600), tp), await said(d(60, 'off'), tp), await said({ 'climate.c': S('heat', 600, { hvac_action: 'heating' }) }, { trigger: 'state', entity_id: 'climate.c', attribute: 'hvac_action', to: 'heating', for: '00:05:00' })];
    check('0.39.0b16 start: ... a number in its range, a template or an attribute: since when isn\'t known, so it may be counting, and that is said; where it has been so for longer than it asks, or isn\'t so, nothing is', may.every((x) => x === 'may at 0') && no.every((x) => x === ''), [may, no]);
    if (haHas('light/trigger.py', 'turned_on')) {
      const lit = { trigger: 'light.turned_on', target: { entity_id: 'light.b' }, options: { for: '00:05:00' } };
      check('0.39.0b16 start: ... the same of a trigger that names what happened', await said({ 'light.b': S('on', 180) }, lit) === 'may at 0' && await said({ 'light.b': S('on', 600) }, lit) === '' && await said({ 'light.b': S('off', 60) }, lit) === '');
    }
    check('0.39.0b16 start: ... and it is said in words', /may be waiting already at home: binary_sensor\.d is as its trigger wants it, and that has to last 5:00/.test((await go(d(null), open)).log.map((x) => x.text || '').join('\n')));
  }

  // ---- what comes of what isn't known isn't known
  {
    const items = [{ id: A, cfg: { triggers: [GO], actions: [{ action: 'vendor.go', target: { entity_id: 'switch.x' } }, { action: 'switch.toggle', target: { entity_id: 'switch.x' } }] } }], st = Object.assign({}, base, { 'switch.x': S('off'), 'group.g': S('off', 9e5, { entity_id: ['switch.x'] }) });
    const o = opts(st, items, { derived: { 'group.g': { rule: { kind: 'group', entities: ['switch.x'], all: false }, reads: ['switch.x'] } } }), c = (id) => kept(st, Object.keys(st), { expect: [{ k: 'state', id, state: 'on' }] });
    check('0.39.0b16 start: a switch toggled from what nobody knows, and a group it is in, aren\'t known either', await says(c('switch.x'), o) === 'cant vague' && await says(c('group.g'), o) === 'cant vague');
    const chance = [{ id: A, cfg: { triggers: [GO], actions: [{ event: 'drawn', event_data: { n: '{{ range(0, 90000) | random }}' } }] } }], draw = async (asks) => {
      const e = new L.Sandbox(opts(Object.assign({ [W]: S('on', null) }, base), chance)); await e.start();
      const got = asks ? [await e.render('{{ range(0, 90000) | random }}'), await e.render('{{ 1 + n }}', { n: 1 }), await e.render(`{{ states.${W}.last_changed }}`)] : [];
      await e.userEvent('go', {}); await e.settle();
      return { n: e.log.find((x) => x.kind === 'event' && x.key === 'event:drawn').data.n, leaned: e.leaned.size, reads: e.hangsOn.includes(W), got };
    };
    const [a, b] = [await draw(false), await draw(true)];
    check('0.39.0b16 start: a template asked of a scenario is no part of it: the chances it takes, and what it reads, change nothing after', Number.isInteger(a.n) && a.n === b.n && b.leaned === 0 && !b.reads && b.got[1].value === 2 && !b.got[1].unsure, [a, b]);
    check('0.39.0b16 start: ... and its own answer says where it goes by what isn\'t known', b.got[2].ok && b.got[2].unsure === true && !b.got[0].unsure, b.got);
  }
})();
