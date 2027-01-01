// What a scenario starts from (0.39.0b16, lib/sandbox/start.js): one form of it, whoever makes it (a run kept as a check, recorded history) and
// whoever plays it (Checks, Compare, Show). The rule it is held to, an outside review's: where two histories the home may have had become the same
// saved scenario and answer a question differently, either the scenario keeps what tells them apart, or the question gets no answer. So most of this
// is pairs of histories that differ in one thing, each kept the way the page keeps one, and held to the verdict: not to a note beside it.
// What Home Assistant did is known here by how its own triggers are written; tests/backend/test_cut.py asks the same of whole histories, played on it.
'use strict';
const L = require('./lib/board-lib.js');
const { check } = require('./lib/check.js');
const { benched, haHas } = require('./lib/bench.js');
const SHARED = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'shared', 'start.json'), 'utf8')).cases;
const T0 = Date.parse('2026-01-12T17:00:00Z'), J = JSON.stringify, iso = (t) => new Date(t).toISOString(), LONG = 9e5, DAY = 86400000;
// ago: seconds before T0 its state became so (null: nobody says); still: ... and anything of it was last another; seen: ... and it was last heard of
const S = (state, ago = LONG, attributes = {}, still = ago, seen = still, whose = 0) => Object.assign({ state: String(state), attributes, whose }, ago == null ? {} : { last_changed: iso(T0 - ago * 1000), last_updated: iso(T0 - still * 1000), last_reported: iso(T0 - seen * 1000) });
// what an entity was before it was that, the last first: [seconds before T0, state, attributes, whose]. (As the integration looks it up: pastevents.py)
const was = (...rows) => ({ was: rows.map(([ago, s, a = {}, whose = 0]) => [ago * 1000, s, a, ago * 1000, whose, ago * 1000]), unkept: [] });
const opts = (states, items, more, led = {}) => { const o = Object.assign({ states, items, now: T0, tz: 'UTC', resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition' }, more); return benched(o, { led }); };
const GO = { trigger: 'event', event_type: 'go' }, ON = { action: 'switch.turn_on', target: { entity_id: 'switch.h' } }, A = 'automation.a', go = { op: 'event', type: 'go' }, wait = (s) => ({ op: 'advance', ms: s * 1000 });
const auto = (conditions, actions = [ON], triggers = [GO]) => [{ id: A, cfg: { triggers, conditions, actions } }], base = { [A]: S('on'), 'switch.h': S('off') };
const is = (state, id = 'switch.h') => [{ k: 'state', id, state }];
// kept as the page keeps it: what the run started from, stored as text, and read back
const kept = (real, need, more, at = T0) => L.cleanCheck(JSON.parse(J(L.cleanCheck(Object.assign({ id: 'c1', name: 'c', at, start: L.checkStart(real, { at, need }).start, items: [A], steps: [go], answers: [], expect: is('on') }, more)))), { stored: true });
const says = async (c, o) => { const r = await L.runCheck(c, o); return r.says + (r.gaps.length ? ' ' + r.gaps.map((g) => g.why).join() : ''); };
// played from the home as it is, and kept from that → { e: the run, c: the check, live: how the switch ends }
const lived = async (states, items, steps, { led = {}, expect = is('on'), without = [], more = {} } = {}) => {
  const all = Object.assign({}, base, states), e = new L.Sandbox(opts(all, items, more, led));
  await e.start(); for (const s of steps) await L.sbxDoStep(e, s); await e.settle();
  const c = kept(e.real, Object.keys(all), { steps, expect });
  without.forEach((k) => { Object.values(c.start).forEach((s) => { delete s[k]; }); });
  return { e, c, all, live: e.get('switch.h').state };
};

(async () => {
  // ---- the form
  {
    const { startOf, startKept, startWith, startIf, startNew, startKnown, startAgain, asBegun, begun, checkStart, startLed } = L, a = startOf(S('on', 60, { x: 1 }, 20, 5, 1), T0);
    check('0.39.0b16 start: for how long it had been so, nothing of it had been another, and it hadn\'t been heard of, said of the start and not as a time of day; and whose doing it was', J(a) === '{"state":"on","attributes":{"x":1},"all":true,"age":60000,"still":20000,"seen":5000,"whose":1}', a);
    const none = startOf(Object.assign(S('on', null), { whose: null }), T0), after = startOf(S('on', -5), T0), late = startOf(Object.assign(S('on', 60), { late: true }), T0);
    check('0.39.0b16 start: since when nobody knows, or a time after the start: it isn\'t said, and so isn\'t known', [none, after, late].every((x) => !('age' in x) && !('still' in x) && !('seen' in x)) && !('whose' in none) && !('whose' in late), [none, after, late]);
    check('0.39.0b16 start: each of the times is there by itself, and none is older than what it follows from', J(startOf({ state: 'on', attributes: {}, last_changed: iso(T0 - 6e4) }, T0)) === '{"state":"on","attributes":{},"all":true,"age":60000}' && startOf(Object.assign(S('on', 60), { last_updated: iso(T0 - 9e4), last_reported: iso(T0 - 9e4) }), T0).seen === 60000);
    check('0.39.0b16 start: one of these stays as it is, whenever it is asked', J(startOf(a, T0 + 5e6)) === J(a) && J(startOf(JSON.parse(J(a)), 0)) === J(a));
    const who = (context) => startOf(Object.assign(S('on'), { whose: undefined, context }), T0).whose;
    check('0.39.0b16 start: whose doing it was is kept as what it was, never as who', who({ id: '1', user_id: 'f00', parent_id: null }) === 1 && who({ id: '1', user_id: null, parent_id: 'x' }) === 2 && who({ id: '1', user_id: null, parent_id: null }) === 0 && !J(startOf(Object.assign(S('on'), { context: { user_id: 'f00' } }), T0)).includes('f00'));
    const big = 'x'.repeat(900), huge = 'x'.repeat(40000), of = S('1', 60, { big, unit: 'W', huge });
    const some = startKept('sensor.f', of, false, T0), need = startKept('sensor.f', of, true, T0);
    check('0.39.0b16 start: a long attribute is kept where something goes by the entity, and named where it isn\'t kept', J(Object.keys(some.attributes)) === '["unit"]' && J(some.left) === '["big","huge"]' && J(Object.keys(need.attributes)) === '["big","unit"]' && J(need.left) === '["huge"]' && some.all && need.all, [some.left, need.left]);
    const deep = startKept('sensor.f', S('1', 60, { ['n'.repeat(300)]: huge, unit: 'W' }), true, T0);
    check('0.39.0b16 start: ... and one whose name is too long to keep as well leaves it said that these aren\'t all', !deep.all && !deep.left.length && deep.attributes.unit === 'W', deep);
    check('0.39.0b16 start: ... what a select or a timer is set up with is kept whoever goes by it', (startKept('select.m', S('a', 60, { options: Array.from({ length: 90 }, (_, i) => 'mode ' + i) }), false, T0).attributes.options || []).length === 90);
    const door = startOf(Object.assign(S('on', 60), was([600, 'off']), { ran: [[5000, 'state of x']] }), T0), off = startWith(door, { state: 'off' }), more = startWith(door, { attributes: { x: 2 } });
    check('0.39.0b16 start: made another, what led up to it is no longer its own; in another state, nor is since when and whose doing', ['was', 'ran', 'unkept', 'age', 'still', 'seen', 'whose'].every((k) => k in door && !(k in off)) && more.age === 60000 && !('was' in more) && startIf(door, 'off').age === 60000 && !('was' in startIf(door, 'off')), [off, more]);
    check('0.39.0b16 start: ... one put there by whoever asks is in the middle of nothing, since now', J(startNew(S('off', 60, { current: 2, mode: 'single' }), 'on')) === '{"state":"on","attributes":{"current":0,"mode":"single"},"all":true,"age":0,"still":0,"seen":0,"whose":1}');
    // (0.39.0b16, an outside review) that one was running is so of the version there was: whichever way it goes, it goes along
    const ver = startOf(startLed(S('on', 60), { was: [], unkept: [], ran: [[5000, 'state of x']], of: 'ab12' }), T0);
    check('0.39.0b16 start: which version of an automation it is all of goes with it, into a check, out of one, and with another state', ver.of === 'ab12' && startKept(A, ver, true, T0).of === 'ab12' && asBegun(A, ver, 5e12).of === 'ab12' && startKnown(ver) && startWith(ver, { state: 'off' }).of === 'ab12' && startAgain({ [A]: ver }, { [A]: S('on') }, T0).start[A].of === 'ab12', ver);
    check('0.39.0b16 start: ... one put there by whoever asks is of none, and what can\'t be a mark isn\'t one', !('of' in startNew(ver, 'on')) && !('of' in startOf(Object.assign({}, ver, { of: 'x'.repeat(99) }), T0)) && !('of' in startOf(Object.assign({}, ver, { of: 5 }), T0)));
    const say = (code, more) => L.evidenceReason({ asked: null, gaps: [{ why: code, id: A, ...more }] }, (id) => 'N ' + id);
    check('0.39.0b16 start: ... that it was another version, or that two things come in one moment, is said in words of its own', say('edited').includes('N ' + A) && /isn.t the one the home had/.test(say('edited')) && /which version/i.test(say('untold')) && say('untold').includes('"N ' + A + '"') && /N light\.a/.test(say('order', { what: 'light.a' })) && say('edited') !== say('midrun'), [say('edited'), say('order', { what: 'light.a' })]);
    const read = (x) => (L.cleanCheck({ id: 'c', at: T0, start: { 'light.a': x }, steps: [{ op: 'next' }], expect: is('on') }, { stored: true }).cut || []).join();
    check('0.39.0b16 start: a part this board doesn\'t know is noticed, and a stored check that has one can\'t pass here', startKnown(a) && startKnown(door) && !startKnown(Object.assign({ whence: 1 }, a)) && read(door) === '' && read(Object.assign({ whence: 1 }, a)) === 'unknown' && read(Object.assign({}, door, { was: 'x' })) === 'unknown');
    const rows = startOf(Object.assign({}, door, { was: door.was.concat([['x'], door.was[0]]) }), T0), many = startOf(Object.assign({}, door, { was: Array.from({ length: 900 }, () => door.was[0]) }), T0);
    check('0.39.0b16 start: what led up to it is read as far as each row can be, and as there is room for', rows.was.length === 1 && many.was.length > 100 && many.was.length < 900 && J(startOf(many, T0)) === J(many), [rows.was, many.was.length]);
    const wide = L.cleanCheck({ id: 'c', at: T0, start: { 'light.a': Object.assign({}, a, { attributes: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['k' + i, 'v'.repeat(900)])) }) }, steps: [{ op: 'next' }], expect: is('on') }, { stored: true }).start['light.a'];
    check('0.39.0b16 start: ... a stored one with more than there is room for says that these aren\'t all', !wide.all && Object.keys(wide.attributes).length < 60, Object.keys(wide.attributes).length);
    const vary = L.checkVariations({ id: 'c', at: T0, start: { 'input_boolean.a': startOf(Object.assign(S('on', 60), was([600, 'off'])), T0) }, items: [A], steps: [go], answers: [], expect: is('on') }, { ents: [{ id: 'input_boolean.a', vals: [{ v: 'on' }, { v: 'off' }] }] }).list.find((v) => v.what.kind === 'start');
    const varied = vary && vary.check;
    check('0.39.0b16 start: ... a variation of what a thing was is for as long as it was the other, and nothing led up to it', !!varied && varied.start['input_boolean.a'].state === 'off' && varied.start['input_boolean.a'].age === 60000 && !('was' in varied.start['input_boolean.a']), [vary, varied]);
    const b = asBegun('light.a', a, 5e12), old = asBegun('light.a', { state: 'on', attributes: {} }, 5e12), rec = asBegun('light.a', { state: 'on', attributes: { x: 1 }, recorded: true }, 5e12);
    check('0.39.0b16 start: played, it has been so since that long before, whatever the hour; what isn\'t known of it isn\'t there; and one from the recorder is asked of there', Date.parse(b.last_changed) === 5e12 - 60000 && Date.parse(b.last_updated) === 5e12 - 20000 && Date.parse(b.last_reported) === 5e12 - 5000 && b.whose === 1 && !b.more && J(old) === '{"entity_id":"light.a","state":"on","attributes":{},"more":true}' && rec.recorded === true && !('last_changed' in rec) && L.startOld({ state: 'on', attributes: {} }) && !L.startOld({ state: 'on', attributes: {}, recorded: true }), [b, old, rec]);
    const there = begun({ [A]: S('off', 60), 'script.s': S('on', 5), 'select.m': S('a', 60, { options: ['a', 'b'] }) }, { [A]: a, 'select.m': { state: 'a', attributes: {}, all: true, left: ['options'], age: 5 } }, T0, [A, 'script.s']);
    check('0.39.0b16 start: ... a piece the scenario says nothing of is on or off as the home has it, and in the middle of nothing that is known', there.states['script.s'].late === true && !there.states[A].late && there.states[A].state === 'on' && J(there.states['select.m'].attributes) === '{"options":["a","b"]}' && !(there.states['select.m'].left || []).length && J(there.lent) === '["select.m"]', there);
    const again = startAgain({ 'light.a': { state: 'on', attributes: { x: 1 } }, 'light.b': { state: 'on', attributes: {} }, 'light.c': a }, { 'light.a': S('on', 60, { x: 2, y: 3 }), 'light.b': S('off', 60) }, T0);
    check('0.39.0b16 start: one from before, recorded again: what it had stays, and what it didn\'t say is the home\'s where that is in the same state', J(again.filled) === '["light.a","light.b"]' && J(again.start['light.a'].attributes) === '{"x":1,"y":3}' && again.start['light.a'].age === 60000 && again.start['light.b'].age === 0 && again.start['light.c'].age === 60000 && Object.values(again.start).every((s) => s.all), again);
    const st = checkStart({ 'light.a': S('on', 60), 'light.b': S('on', 60) }, { at: T0, had: { 'light.a': { state: 'off', attributes: {}, age: 5 } }, need: ['light.a', 'light.b', 'light.gone'] });
    check('0.39.0b16 start: what its first recording had is never swapped for what the home is now, and one needed that nothing knows is named', st.start['light.a'].state === 'off' && st.start['light.b'].age === 60000 && J(st.unknown) === '["light.gone"]', st);
    const led = startOf(startLed(S('on', 60), { last_reported: (T0 - 1000) / 1000, whose: 3, was: [[6e4, 'off', {}, 6e4, 0, 6e4]], unkept: ['z'] }), T0);
    check('0.39.0b16 start: what the integration looked up of it is part of it from then on', led.seen === 1000 && led.whose === 3 && led.was.length === 1 && J(led.unkept) === '["z"]' && led.age === 60000, led);
  }

  // ---- an answer is the same, live and as a check of it
  const both = async (name, conds, states, want = 'on', wantCheck = want === 'on' ? 'pass' : 'fail') => {
    const { all, c, live } = await lived(states, auto(conds), [go]), now = await says(c, opts(all, auto(conds))), later = await says(c, opts(all, auto(conds), { now: T0 + DAY * 40 }));
    check('0.39.0b16 start: ' + name, live === want && now === wantCheck && later === now, [live, now, later]);
  };
  const W = 'binary_sensor.w', forS = (n) => ({ condition: 'state', entity_id: W, state: 'on', for: { seconds: n } }), secs = (n) => `{{ (now() - states.${W}.last_changed).total_seconds() > ${n} }}`;
  await both('on since a minute is on for thirty seconds: in the sandbox, in a check of it, and forty days later', [forS(30)], { [W]: S('on', 60) });
  await both('... and not for two minutes', [forS(120)], { [W]: S('on', 60) }, 'off');
  await both('... asked by a template too', [secs(30)], { [W]: S('on', 60) });
  await both('... and since when anything of it was last another is held apart from that', [`{{ (now() - states.${W}.last_updated).total_seconds() < 30 and (now() - states.${W}.last_changed).total_seconds() > 30 }}`], { [W]: S('on', 60, { a: 1 }, 10) });
  await both('... and when it was last heard of from both', [`{{ (now() - states.${W}.last_reported).total_seconds() < 5 and (now() - states.${W}.last_updated).total_seconds() > 5 }}`], { [W]: S('on', 60, { a: 1 }, 10, 2) });
  await both('... a sensor that hasn\'t said anything for an hour is one here too', [`{{ now() - states.${W}.last_reported > timedelta(minutes=30) }}`], { [W]: S('on', 3600) });
  await both('... a person\'s doing is a person\'s', [`{{ states.${W}.context.user_id is not none }}`], { [W]: S('on', 60, {}, 60, 60, 1) });
  await both('... and nobody\'s is nobody\'s', [`{{ states.${W}.context.user_id is none and states.${W}.context.parent_id is none }}`], { [W]: S('on', 60) });
  await both('... which person, nobody here knows', [`{{ states.${W}.context.user_id == 'f00' }}`], { [W]: S('on', 60, {}, 60, 60, 1) }, 'off', 'cant vague');
  await both('a forecast of a few thousand characters that a condition goes by is in the check', ["{{ (state_attr('sensor.f', 'forecast') or []) | length > 10 }}"], { 'sensor.f': S('1', 60, { forecast: Array.from({ length: 120 }, (_, i) => ({ t: i, rain: 5, wind: 'from the west' })) }) });
  await both('... and one too long to keep is said to be missing: that isn\'t a sensor without a forecast', ["{{ (state_attr('sensor.f', 'forecast') or []) | length > 10 }}"], { 'sensor.f': S('1', 60, { forecast: Array.from({ length: 1200 }, (_, i) => ({ t: i, rain: 5, wind: 'from the west' })) }) }, 'on', 'cant vague');
  await both('... nor does one that asks whether it has one get an answer', ["{{ 'forecast' not in states.sensor.f.attributes }}"], { 'sensor.f': S('1', 60, { forecast: 'x'.repeat(40000) }) }, 'off', 'cant vague');
  const LN = 'n'.repeat(250);
  await both('... nor, where not even its name was kept, one that asks for it, or counts what there is', [`{{ state_attr('sensor.f', '${LN}') is none }}`], { 'sensor.f': S('1', 60, { [LN]: 'x'.repeat(40000) }) }, 'off', 'cant vague');
  await both('... (all of them)', ['{{ states.sensor.f.attributes | length == 0 }}'], { 'sensor.f': S('1', 60, { [LN]: 'x'.repeat(40000) }) }, 'off', 'cant vague');
  await both('... and what goes by its state alone does', ["{{ states('sensor.f') == '1' }}"], { 'sensor.f': S('1', 60, { [LN]: 'x'.repeat(40000) }) });

  // ---- a check from before: it says nothing of what it left out
  {
    const st = Object.assign({}, base, { [W]: S('on', 60, { a: 1 }) }), c = kept(st, Object.keys(st)), old = Object.assign({}, c, { start: Object.fromEntries(Object.entries(c.start).map(([k, s]) => [k, { state: s.state, attributes: s.attributes }])) });
    const asked = async (cond, states = st) => says(old, opts(states, auto([cond])));
    const got = { since: await asked(secs(30)), state: await asked({ condition: 'state', entity_id: W, state: 'on' }), has: await asked(`{{ state_attr('${W}', 'a') == 1 }}`), hasnt: await asked(`{{ state_attr('${W}', 'extra') is none }}`), all: await asked(`{{ 'extra' not in states.${W}.attributes }}`) };
    check('0.39.0b16 start: a check from before that goes by since when can\'t tell, and one that doesn\'t passes as it did', got.since === 'cant unsaid' && got.state === 'pass' && got.has === 'pass', got);
    // (what may have been left out was what the home has today: one that has gone since was taken for one it never had)
    check('0.39.0b16 start: ... nor can one that goes by an attribute it doesn\'t have, whatever the home has of it today', got.hasnt === 'cant unsaid' && got.all === 'cant unsaid' && await asked(`{{ state_attr('${W}', 'extra') is none }}`, Object.assign({}, st, { [W]: S('on', 60, { extra: 5 }) })) === 'cant unsaid', got);
    const r = [await L.cmpRun(c, opts(st, auto([])), { items: auto([forS(30)]) }), await L.cmpRun(c, opts(st, auto([])), { items: auto([forS(120)]) })];
    check('0.39.0b16 start: Compare plays both versions from it: an edit of 30 seconds to two minutes is told apart', r[0].eng.get('switch.h').state === 'on' && r[1].eng.get('switch.h').state === 'off', r.map((x) => x.eng.get('switch.h').state));
    const h = (scripts) => L.sbxHistory({ [W]: [{ s: 'on', a: { x: 1 }, lu: T0 / 1000 }, { s: 'off', lu: T0 / 1000 + 60 }], [A]: [{ s: 'on', a: {}, lu: T0 / 1000 }], 'script.s': [{ s: 'on', a: {}, lu: T0 / 1000 }] }, { inputs: [W], outputs: [], autos: [A], scripts, from: T0, to: T0 + 6e5, events: [], starts: [], whose: { [W]: [[T0 / 1000 + 60, 'user', null, 1]] } });
    check('0.39.0b16 start: a stretch of history starts with things as the recorder has them, and is asked there since when; its changes say whose doing each was', h().start[W].recorded === true && !('age' in h().start[W]) && !h().start['script.s'] && (h(['script.s']).start['script.s'] || {}).recorded && J(h().steps[1]) === J({ op: 'set', id: W, state: 'off', attrs: { x: 1 }, whole: true, who: { by: 'user', run: null }, whose: 1 }), h().steps);
  }

  // ---- a wait that may have been running (the sixth review, 1 and 2)
  const N = 'sensor.n', D = 'binary_sensor.d', C = 'climate.c';
  {
    // each: what it is as the scenario starts, the trigger, and two histories of it: in the first it starts within three minutes, in the second it doesn't
    const num = { trigger: 'numeric_state', entity_id: N, above: 25, for: '00:05:00' }, tpl = { trigger: 'template', value_template: `{{ states('${N}') | float > 25 }}`, for: '00:05:00' };
    const heats = { trigger: 'state', entity_id: C, attribute: 'hvac_action', to: 'heating', for: '00:05:00' }, open = { trigger: 'state', entity_id: D, to: 'on', for: '00:05:00' };
    const pairs = [
      ['a number that came into its range three minutes before', num, { [N]: S(30, 180) }, { [N]: was([LONG, '20']) }, { [N]: was([LONG, '26']) }],
      ['a template that came true', tpl, { [N]: S(30, 180) }, { [N]: was([LONG, '20']) }, { [N]: was([LONG, '26']) }],
      ['an attribute that became so', heats, { [C]: S('heat', LONG, { hvac_action: 'heating', t: 2 }, 180) }, { [C]: was([LONG, 'heat', { hvac_action: 'idle', t: 2 }]) }, { [C]: was([LONG, 'heat', { hvac_action: 'heating', t: 1 }]) }],
      ['a door that hadn\'t been there before', Object.assign({ from: 'off' }, open), { [D]: S('on', 180) }, { [D]: was([LONG, 'off']) }, { [D]: was([LONG, 'unavailable']) }],
    ];
    for (const [name, trigger, states, yes, no] of pairs) {
      const items = auto([], [ON], [trigger]), of = async (led, without) => { const x = await lived(states, items, [wait(180)], { led, expect: is('off'), without }); return [x.live, await says(x.c, opts(x.all, items))]; };
      const [a, b, lost, same] = [await of(yes), await of(no), await of(yes, ['was']), await of(no, ['was'])];
      check('0.39.0b16 start: ' + name + ': whether it starts two minutes later is told by what it was before, in the sandbox and in a check of it', J(a) === '["on","fail"]' && J(b) === '["off","pass"]', [a, b]);
      check('0.39.0b16 start: ... and where that is gone, the check can\'t tell, whichever of the two it was: it says a wait may be running', lost[1] === 'cant waiting' && same[1] === 'cant waiting', [lost, same]);
    }
    // nothing is said to be unknown where it can't matter
    const plain = async (states, trigger, steps, expect = is('off'), led = {}, without = ['was']) => { const items = auto([], [ON], [trigger]), x = await lived(states, items, steps, { led, expect, without }); return says(x.c, opts(x.all, items)); };
    const fine = {
      door: await plain({ [D]: S('on', 180) }, open, [wait(180)], is('on')), early: await plain({ [D]: S('on', 180) }, open, [wait(100)]), long: await plain({ [D]: S('on', 600) }, open, [wait(180)]),
      out: await plain({ [N]: S(20, 180) }, num, [wait(180)]), over: await plain({ [N]: S(30, 600) }, num, [wait(180)]), just: await plain({ [N]: S(30, 180), [A]: S('on', 60) }, num, [wait(180)]),
      stopped: await plain({ [N]: S(30, 180) }, num, [{ op: 'set', id: N, state: '20' }, wait(180)]), anew: await plain({ [D]: S('on', null) }, open, [{ op: 'set', id: D, state: 'off' }, { op: 'set', id: D, state: 'on' }, wait(180)]), off: await plain({ [N]: S(30, 180), [A]: S('off', 60) }, num, [wait(180)]),
    };
    check('0.39.0b16 start: ... a five-minute door wait still works by its state alone, and a wait that was over, was cut off in time, began anew, or couldn\'t have begun leaves the verdict be', Object.values(fine).every((x) => x === 'pass'), fine);
    // (one the check says nothing of is told as the home has it, and the answer can't be gone by: what led up to today isn't the check's)
    const alien = await L.runCheck(kept(base, Object.keys(base), { steps: [wait(180)] }), opts(Object.assign({ [D]: S('on', 180) }, base), auto([], [ON], [open]), {}, { [D]: was([LONG, 'off']) }));
    check('0.39.0b16 start: ... and nothing is looked up for a check: it says itself what it starts from', !!alien.eng.real[D] && !('was' in alien.eng.real[D]), alien.eng.real[D]);
    const nobody = await lived({ [D]: S('on', null) }, auto([], [ON], [open]), [wait(180)], { expect: is('off') }), text = (await L.runCheck(nobody.c, opts(nobody.all, auto([], [ON], [open])))).unsure;
    check('0.39.0b16 start: ... open since nobody knows when can\'t be told either, and it is said in words which wait it is', /automation\.a/.test(text) && /wait/.test(text) && nobody.e.log.some((x) => x.code === 'counting' && /automation\.a/.test(x.text)), [text, nobody.e.log.map((x) => x.text)]);
    if (haHas('light/trigger.py', 'turned_on')) {
      const lit = { trigger: 'light.turned_on', target: { entity_id: 'light.b' }, options: { for: '00:05:00' } }, of = async (led, without) => { const items = auto([], [ON], [lit]), x = await lived({ 'light.b': S('on', 180) }, items, [wait(180)], { led, expect: is('off'), without }); return says(x.c, opts(x.all, items)); };
      check('0.39.0b16 start: ... the same of a trigger that names what happened', await of({ 'light.b': was([LONG, 'off']) }) === 'fail' && /^(fail|cant waiting)$/.test(await of({}, ['was'])), [await of({ 'light.b': was([LONG, 'off']) }), await of({}, ['was'])]);
    }
    if (haHas('media_player/trigger.py', 'paused_playing')) {
      const M = 'media_player.m', items = auto([], [ON], [{ trigger: 'media_player.paused_playing', target: { entity_id: M }, options: { for: '00:05:00' } }]);
      const of = async (before, without) => { const x = await lived({ [M]: S('paused', 180) }, items, [wait(180)], { led: { [M]: was([LONG, before]) }, expect: is('off'), without }); return says(x.c, opts(x.all, items)); };
      const said = [await of('playing'), await of('idle'), await of('playing', ['was'])];
      check('0.39.0b16 start: ... it is asked itself what it goes off from: a player paused since it played waits, one that didn\'t play doesn\'t, and where nobody knows which, that is said', said.join('; ') === 'fail; pass; cant waiting', said);
    }

    // what a wait that is running goes by is what it was when it began
    const run = async (states, items, led, expect, without) => { const x = await lived(states, items, [wait(180)], { led, expect, without }); return [x.live, await says(x.c, opts(x.all, items))].join(); };
    const x1 = auto(['{{ trigger.to_state.attributes.x == 1 }}'], [ON], [open]), door = { [D]: S('on', 180, { x: 0 }, 60) }, wasOne = { [D]: was([180, 'on', { x: 1 }], [LONG, 'off']) }, wasNone = { [D]: was([180, 'on', { x: 0 }], [LONG, 'off']) };
    const opened = [await run(door, x1, wasOne, is('on')), await run(door, x1, wasNone, is('on')), await run(door, x1, wasOne, is('on'), ['was'])];
    check('0.39.0b16 start: a door that opened with an attribute it hasn\'t now: its run is handed it as it opened, not as it is', opened.join('; ') === 'on,pass; off,fail; on,cant vague', opened);
    const M = 'input_number.m', five = { [D]: was([LONG, 'off']), [M]: was([LONG, '5']) }, now1 = { [D]: S('on', 180), [M]: S(1, 60) }, ten = { [D]: was([LONG, 'off']), [M]: was([LONG, '10']) };
    const min = { trigger: 'state', entity_id: D, to: 'on', for: { minutes: `{{ states('${M}') | int }}` } }, minutes = auto([], [ON], [min]), set = { [D]: S('on', 180), [M]: S(10, 60) };
    const waits = [await run(set, minutes, five, is('on')), await run(set, minutes, ten, is('on')), await run(set, minutes, five, is('on'), ['was']), await run(now1, minutes, five, is('on'))];
    check('0.39.0b16 start: ... how long it waits was settled as it opened, by what the setting was then', waits.join('; ') === 'on,pass; off,fail; on,cant waiting; on,pass', waits);
    const three = { [D]: S('on', 180), [A]: S('on', 60, {}, 60, 60, 1) }, turned = [await run(three, auto([], [ON], [open]), { [D]: was([LONG, 'off']) }, is('off')), await run(Object.assign({}, three, { [A]: S('on', 240) }), auto([], [ON], [open]), { [D]: was([LONG, 'off']) }, is('off')), await run(Object.assign({}, three, { [A]: S('on', null) }), auto([], [ON], [open]), {}, is('off'))];
    check('0.39.0b16 start: ... and an automation turned on after it opened doesn\'t wait for it; one on since nobody knows when may', turned.join('; ') === 'off,pass; on,fail; off,cant waiting', turned);
  }

  // ---- ... and every screen that says something of a run says the same of it
  {
    const num = (mins) => auto([], [ON], [{ trigger: 'numeric_state', entity_id: N, above: 25, for: { minutes: mins } }]), states = { [N]: S(30, 180) }, dark = L.cleanRule({ k: 'atmost', id: 'switch.h', is: 'on', secs: 30 });
    const put = async (led, without) => {
      const x = await lived(states, num(10), [wait(180)], { led, expect: is('off').concat(dark), without }), o = opts(x.all, num(10)), a = await L.cmpRun(x.c, o, { items: num(10) }), b = await L.cmpRun(x.c, o, { items: num(5) });
      const five = opts(x.all, num(5)), e = new L.Sandbox(Object.assign({}, five, { states: L.begun(x.all, x.c.start, T0).states, own: Object.keys(x.c.start) }));
      await e.start(); await e.advance(180000); await e.settle();
      const judge = new L.Judge({ rules: () => ({ list: [dark], cut: [] }), mark: () => 'm', read: async (label, checks) => ({ items: checks.map(() => num(5)), ids: checks.map(() => []), of: async () => five }) });
      const heard = await (await judge.open('f', [Object.assign({}, x.c, { expect: is('off') })])).hear(0);
      return { compare: L.cmpPut(x.c, a, b).rows.map((r) => r.outcome).join(), check: heard.rows.map((r) => r.says).join(), keep: L.asKept(heard).cant == null ? L.asKept(heard).own.length + L.asKept(heard).rules.length : 'cant', explore: L.hearRule(e, dark).says };
    };
    const [crossed, above, lost] = [await put({ [N]: was([LONG, '20']) }), await put({ [N]: was([LONG, '26']) }), await put({}, ['was'])];
    check('0.39.0b16 start: ten minutes edited to five, of a number above its limit since three: where it had come from below, Compare says newly broken, a check fails, Keep says so and Explore calls the rule broken', J(crossed) === '{"compare":"broken,broken","check":"broken,broken","keep":2,"explore":"broken"}', crossed);
    check('0.39.0b16 start: ... where it had been above it all along, it still passes, everywhere', J(above) === '{"compare":"same,idle","check":"ok,idle","keep":0,"explore":"idle"}', above);
    check('0.39.0b16 start: ... and where nobody knows which, none of them says either', J(lost) === '{"compare":"cant,cant","check":"cant,cant","keep":"cant","explore":"cant"}', lost);
  }

  // ---- a run in the middle as the scenario starts
  {
    const items = [{ id: A, cfg: { triggers: [{ trigger: 'state', entity_id: D, to: 'on' }], conditions: [], actions: [{ delay: '00:05:00' }, ON] } }], states = { [D]: S('on', 180), [A]: S('on', LONG, { current: 1, mode: 'single', last_triggered: iso(T0 - 180000) }, 180) };
    const led = { [D]: was([LONG, 'off']), [A]: Object.assign(was([LONG, 'on', { current: 0, mode: 'single' }]), { ran: [[180000, 'state of ' + D]] }) };
    const x = await lived(states, items, [wait(180)], { led }), lost = await lived(states, items, [wait(180)], { led, without: ['was', 'ran'] });
    check('0.39.0b16 start: a run in the middle of its delay goes on: what it does two minutes later is done, in the sandbox and in a check of it', x.live === 'on' && await says(x.c, opts(x.all, items)) === 'pass', [x.live, await says(x.c, opts(x.all, items))]);
    const none = Object.assign({}, lost.c, { start: Object.assign({}, lost.c.start, { [A]: Object.assign({}, lost.c.start[A], { attributes: {}, left: ['current', 'last_triggered'] }) }) }), got = [await says(lost.c, opts(lost.all, items)), await says(none, opts(lost.all, items))];
    check('0.39.0b16 start: ... its own state says that it is going, and since when; where not even that was kept, it can\'t be told', got.join('; ') === 'pass; cant midrun', got);
    // (what it had done by then is in how things are: played again on the way there, a counter would be one ahead)
    const K = 'counter.k', up = { action: 'counter.increment', target: { entity_id: K } }, count = [{ id: A, cfg: Object.assign({}, items[0].cfg, { actions: [up, { delay: '00:05:00' }, up] }) }];
    const y = await lived(Object.assign({ [K]: S('5', 180, { initial: 0, step: 1 }) }, states), count, [wait(180)], { led, expect: is('6', K) });
    check('0.39.0b16 start: ... and what it had done before the scenario began isn\'t done once more', y.e.shown(K).state === '6' && await says(y.c, opts(y.all, count)) === 'pass', y.e.shown(K).state);
  }

  // ---- a helper that waits by itself: on once the door has been open for five minutes
  {
    const H = 'binary_sensor.held', derived = { [H]: { reads: [D], rule: { kind: 'template', state: `{{ is_state('${D}', 'on') }}`, delay_on: '00:05:00' } } };
    const of = async (states, led = {}, without = []) => { const x = await lived(states, auto([]), [wait(180)], { more: { derived }, led, expect: is('on', H), without }); return [x.e.shown(H).state, await says(x.c, opts(x.all, auto([]), { derived }))].join(); };
    const three = { [D]: S('on', 180), [H]: S('off', 800) }, got = [await of(three), await of({ [D]: S('on', 60), [H]: S('off', 800) }), await of({ [D]: S('on', 600), [H]: S('on', 300) })];
    check('0.39.0b16 start: a helper that waits by itself goes on waiting: three minutes into its five it is over in two, one minute in it isn\'t', got.join('; ') === 'on,pass; off,fail; on,pass', got);
    const nobody = await of(Object.assign({}, three, { [D]: S('on', null) }), {}, ['was']);
    check('0.39.0b16 start: ... and where nobody knows since when the door has been open, nor is it known how the helper ends', /,cant vague$/.test(nobody), nobody);
  }

  // ---- what led up to it, as the integration looks it up on a real home (tests/shared/start.json, held to that by tests/backend/test_start.py): taken in by the page,
  // kept with a check, and played again, it comes to what it came to there
  for (const { name, auto: cfg, begins, states, led, on, lost } of SHARED) {
    const at = (ms) => T0 - ms, B = 'automation.cut_0', F = 'input_boolean.flag', back = (s) => Object.assign({}, s, s.attributes.last_triggered ? { attributes: Object.assign({}, s.attributes, { last_triggered: iso(at(s.attributes.last_triggered)) }) } : {}, { last_changed: iso(at(s.last_changed)), last_updated: iso(at(s.last_updated)) });
    const all = Object.fromEntries(Object.entries(states).map(([k, s]) => [k, back(s)])), past = Object.fromEntries(Object.entries(led).map(([k, x]) => [k, Object.assign({}, x, { last_reported: at(x.last_reported) / 1000 })])), items = [{ id: B, cfg }];
    const e = new L.Sandbox(opts(all, items, {}, past)), steps = (begins ? [{ op: 'set', id: 'input_boolean.go', state: 'on' }] : []).concat(wait(180));
    await e.start(); for (const s of steps) await L.sbxDoStep(e, s); await e.settle();
    const c = kept(e.real, Object.keys(all), { steps, items: [B], expect: is('on', F) }), bare = JSON.parse(J(c));
    Object.values(bare.start).forEach((s) => { ['was', 'unkept', 'ran', 'seen'].forEach((k) => { delete s[k]; }); });
    const got = [e.get(F).state, await says(c, opts(all, items)), await says(bare, opts(all, items))];
    check(`0.39.0b16 start: as at home, and as a check of it, with what led up to it and without: ${name}`, got.join('; ') === `${on ? 'on; pass' : 'off; fail'}; ${lost}`, got);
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

  // ---- with nothing under way (Explore, a conflict looked for)
  {
    const at = T0, st = { [A]: S('on', 60, { current: 1, last_triggered: iso(T0 - 5000) }), 'automation.off': S('off', 60, { current: 0 }), 'script.s': S('on', 5, { current: 1 }), 'script.other': S('off', 5), 'timer.t': S('active', 5, { duration: '0:01:00', remaining: '0:00:55', finishes_at: iso(T0 + 55000) }), 'switch.h': S('on', 60) };
    const { states: r, rested } = L.startRest(st, [A, 'automation.off', 'script.s'], at), of = (id) => L.startOf(r[id], at);
    check('0.39.0b17 start: with nothing under way, what was running isn\'t, no timer runs, and an automation has listened for nothing yet', r['script.s'].state === 'off' && r['script.s'].attributes.current === 0 && r[A].state === 'on' && r[A].attributes.current === 0 && of(A).age === 0 && r['timer.t'].state === 'idle' && !('finishes_at' in r['timer.t'].attributes) && r['timer.t'].attributes.duration === '0:01:00', r);
    check('0.39.0b17 start: ... one that is off stays off, every value stays as the home has it, and what was in the middle of something is named', r['automation.off'].state === 'off' && r['switch.h'] === st['switch.h'] && r['script.other'] === st['script.other'] && J(rested) === J([A, 'script.s', 'timer.t']) && st['script.s'].state === 'on', { r, rested });
  }

  // ---- how far a run had come, as the integration read it from Home Assistant's trace
  {
    const told = { vars: { room: 'hall' }, names: ['when'], steps: [['sequence/0', 5000, 'ab'], ['sequence/1', 4000, null]] }, back = (x) => (L.startKept('script.s', Object.assign(S('on'), { was: [], unkept: [], ran: [[5000, null, x]] }), true, T0).ran || [])[0];
    check('0.39.0b17 start: how far a run had come is kept with it, all of it', J(back(told)) === J([5000, null, told]), back(told));
    const bad = [Object.assign({}, told, { steps: [['sequence/0', 'x', null]] }), Object.assign({}, told, { vars: [1] }), Object.assign({}, told, { names: [1] }), Object.assign({}, told, { vars: { room: 'x'.repeat(9000) } }), 'x'].map(back);
    check('0.39.0b17 start: ... or none of it, where part of it can\'t be read or there is no room: the run is still told of', bad.every((x) => J(x) === '[5000,null]'), bad);
  }

  // ---- a change as it was recorded: whose doing it was, and what of it the recorder doesn't have
  {
    const manual = auto(['{{ trigger.to_state.context.user_id is not none }}'], [ON], [{ trigger: 'state', entity_id: D }]), st = Object.assign({}, base, { [D]: S('off') }), step = (more) => Object.assign({ op: 'set', id: D, state: 'on', attrs: {}, whole: true }, more);
    const of = async (items, s, start = st) => says(kept(start, Object.keys(start), { steps: [s] }), opts(st, items));
    const got = [await of(manual, step({ whose: 1 })), await of(manual, step({ whose: 0 })), await of(manual, step({})), await of(auto([], [ON], [{ trigger: 'state', entity_id: D }]), step({}))];
    check('0.39.0b16 start: a recorded change by a person is one, by nobody is none, and of one that says neither it can\'t be told; and that is nothing to whoever doesn\'t ask', got.join('; ') === 'pass; fail; cant vague; pass', got);
    const list = auto(["{{ state_attr('" + D + "', 'route') is none }}"], [ON], [{ trigger: 'state', entity_id: D }]), had = (unkept) => Object.assign({}, st, { [D]: Object.assign(S('off'), { was: [], unkept }) });
    const kinds = [await of(list, step({ whose: 0 }), had([])), await of(list, step({ whose: 0 }), had(['route'])), await of(list, step({ whose: 0 }))];
    check('0.39.0b16 start: ... an attribute the recorder leaves out isn\'t one it hadn\'t, and where it isn\'t known what that is, any may be', kinds.join('; ') === 'pass; cant vague; cant vague', kinds);
  }

  // ---- what comes of what isn't known isn't known
  {
    const items = [{ id: A, cfg: { triggers: [GO], actions: [{ action: 'vendor.go', target: { entity_id: 'switch.x' } }, { action: 'switch.toggle', target: { entity_id: 'switch.x' } }] } }], st = Object.assign({}, base, { 'switch.x': S('off'), 'group.g': S('off', LONG, { entity_id: ['switch.x'] }) });
    const o = opts(st, items, { derived: { 'group.g': { rule: { kind: 'group', entities: ['switch.x'], all: false }, reads: ['switch.x'] } } }), c = (id) => kept(st, Object.keys(st), { expect: is('on', id) });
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
