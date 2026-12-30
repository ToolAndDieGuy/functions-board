// What Home Assistant's own actions do to what is there, and what nobody can know of it (0.39.0b16): an action of a thing's maker, a field a
// stand-in doesn't have, a light coming on as it was the last time. What isn't known then is noted as it is read, by whoever reads it (a
// condition, a trigger, a template, a helper, a rule), and nothing that goes by it passes. On Home Assistant's own core (tests/lib/bench.js).
'use strict';
const lib = require('./lib/board-lib.js');
const { check } = require('./lib/check.js');
const { benched } = require('./lib/bench.js');
const { Sandbox, runCheck } = lib;
const T0 = Date.parse('2026-01-12T17:00:00Z'), S = (state, attributes = {}) => ({ state: String(state), attributes, last_changed: new Date(T0 - 1000).toISOString(), last_updated: new Date(T0 - 1000).toISOString() });

// a run of it
const sw = (id, to) => ({ trigger: 'state', entity_id: id, to }), act = (action, entity_id, data, more) => Object.assign({ action, target: { entity_id } }, data ? { data } : {}, more);
const GO = { 'input_boolean.go': S('off'), 'input_boolean.seen': S('off'), 'automation.a': S('on'), 'automation.b': S('on') }, seen = act('input_boolean.turn_on', 'input_boolean.seen');
const opts = (states, items, more) => benched(Object.assign({ states, items, now: T0, tz: 'UTC', resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition', ask: async () => false }, more));
const autos = (acts, b) => [{ id: 'automation.a', cfg: { triggers: [sw('input_boolean.go', 'on')], actions: acts } }].concat(b ? [{ id: 'automation.b', cfg: b }] : []);
const play = async (states, acts, b, more) => { const e = new Sandbox(opts(Object.assign({}, GO, states), autos(acts, b), more)); await e.start(); await e.userSet('input_boolean.go', 'on'); return e; };
// a check of it: 'passes', 'fails', or why it can't be told
const held = async (states, acts, expect, b, more) => {
  const start = Object.assign({}, GO, states), r = await runCheck({ id: 'c', name: 'c', at: T0, items: ['automation.a'].concat(b ? ['automation.b'] : []), start, steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }], answers: [], expect }, opts(start, autos(acts, b), more));
  return r.unsure ? String(r.unsure) : r.ok ? 'passes' : 'fails: ' + JSON.stringify(r.res.map((x) => x.got));
};
const isState = (id, state) => ({ k: 'state', id, state }), isAttr = (id, attr, state) => ({ k: 'attr', id, attr, state }), SEEN = [isState('input_boolean.seen', 'on')], cannot = (r) => /isn't known|doesn't know|doesn't follow|neither in the check/.test(r);
(async () => {
  {
    const F = { 'fan.x': S('off', { percentage: 0 }), 'climate.x': S('heat', { hvac_modes: ['off', 'heat'], temperature: 20, humidity: 40 }), 'vendor_thing.x': S('ready', { level: 3 }), 'light.x': S('off', { supported_color_modes: ['brightness'], brightness: null }) };
    const newer = await held(F, [act('fan.turn_on', 'fan.x', { percentage: 40, gust: 3 }), seen], SEEN), bad = await held(F, [act('climate.set_temperature', 'climate.x', { temperature: 'warm' }), seen], SEEN), stopsNot = await held(F, [act('climate.set_temperature', 'climate.x', { temperature: 'warm' }, { continue_on_error: true }), seen], SEEN);
    check('0.39.0b16 a field the action doesn\'t have is refused, as at home', newer.startsWith('fails'), newer);
    check('0.39.0b16 a temperature that is no number stops the run there, whatever the action carries on from', bad.startsWith('fails') && stopsNot.startsWith('fails'), [bad, stopsNot]);
    const hum = await held(F, [act('climate.set_humidity', 'climate.x', { humidity: 55 })], [isAttr('climate.x', 'humidity', '55')]);
    check('0.39.0b16 a thermostat\'s humidity is set', hum === 'passes', hum);
    // a service it doesn't know: whatever goes by what it may have changed can't be told, and nothing else is touched by it
    const go = act('vendor_thing.boost', 'vendor_thing.x'), direct = await held(F, [go], [isState('vendor_thing.x', 'ready')]), attr = await held(F, [go], [isAttr('vendor_thing.x', 'level', '3')]), other = await held(F, [go, seen], SEEN);
    check('0.39.0b16 what an unknown action may have changed can\'t be told, its state or an attribute, and what doesn\'t go by it can', cannot(direct) && cannot(attr) && other === 'passes', [direct, attr, other]);
    const cond = await held(F, [go, { condition: 'state', entity_id: 'vendor_thing.x', state: 'ready' }, seen], SEEN), heard = await held(F, [go], [{ k: 'notran', id: 'automation.b' }], { triggers: [sw('vendor_thing.x', 'busy')], actions: [seen] }), deaf = await held(F, [go], [{ k: 'notran', id: 'automation.b' }], { triggers: [sw('light.x', 'on')], actions: [seen] });
    check('0.39.0b16 ... a condition on it, and an automation that listens for it, neither', cannot(cond) && cannot(heard) && deaf === 'passes', [cond, heard, deaf]);
    const tpl = (t) => held(F, [go, { condition: 'template', value_template: t }, seen], SEEN), reads = [await tpl("{{ is_state('vendor_thing.x', 'ready') }}"), await tpl("{{ state_attr('vendor_thing.x', 'level') == 3 }}"), await tpl("{{ is_state('light.x', 'off') }}")];
    check('0.39.0b16 ... nor a template that reads it', cannot(reads[0]) && cannot(reads[1]) && reads[2] === 'passes', reads);
    const rule = await held(F, [go, act('light.turn_on', 'light.x')], [{ k: 'atmost', id: 'vendor_thing.x', is: 'busy', secs: 5 }]);
    check('0.39.0b16 ... nor a rule about it, which is held to all of the run', cannot(rule), rule);
    const again = await held(F, [go, act('light.turn_on', 'light.x'), seen], [isState('light.x', 'on')]), said = await play(F, [act('vendor.sync', 'light.x'), act('light.turn_on', 'light.x', { brightness: 9 })]);
    check('0.39.0b16 what is set after it is known again', again === 'passes' && !said.isVague('light.x', '') && !said.isVague('light.x', 'brightness') && said.isVague('light.x', 'hs_color'), [again, Object.keys(said.dim)]);
    const inData = await held(F, [{ action: 'vendor.link', data: { others: ['light.x'] } }], [isState('light.x', 'off')]);
    check('0.39.0b16 ... also what it only names in its data', cannot(inData), inData);
  }
  // what comes of what isn't known
  {
    const F = { 'climate.x': S('off', { hvac_modes: ['off', 'heat', 'cool'] }), 'switch.x': S('off'), 'sensor.n': S('5'), 'group.g': S('off', { entity_id: ['switch.x'] }), 'binary_sensor.t': S('off') };
    const mid = (more) => held(F, [act('vendor.go', 'switch.x'), act('switch.toggle', 'switch.x')].concat(more), [isState('switch.x', 'on')]), tog = await mid([]), set = await mid([act('switch.turn_on', 'switch.x')]);
    check('0.39.0b16 a toggle of what isn\'t known isn\'t known, and turning it on is', cannot(tog) && set === 'passes', [tog, set]);
    const on = await held(F, [act('climate.turn_on', 'climate.x')], [isState('climate.x', 'heat')]), only = await held(Object.assign({}, F, { 'climate.x': S('off', { hvac_modes: ['off', 'heat'] }) }), [act('climate.turn_on', 'climate.x')], [isState('climate.x', 'heat')]);
    check('0.39.0b16 a thermostat turned on is what it chooses, unless it has only one way to be', cannot(on) && only === 'passes', [on, only]);
    const follow = { derived: { 'group.g': { rule: { kind: 'group', entities: ['switch.x'], all: false }, reads: ['switch.x'] } } }, g = await held(F, [act('vendor.go', 'switch.x')], [isState('group.g', 'off')], null, follow), clean = await held(F, [act('vendor.go', 'switch.x'), act('switch.turn_on', 'switch.x')], [isState('group.g', 'on')], null, follow), moved = await held(F, [act('vendor.go', 'switch.x'), act('switch.toggle', 'switch.x')], [isState('group.g', 'on')], null, follow);
    check('0.39.0b16 a helper worked out from it is no more known than it is, and is again when it is', cannot(g) && cannot(moved) && clean === 'passes', [g, moved, clean]);
    const L = { 'light.x': S('on', { supported_color_modes: ['hs'], color_mode: 'hs', brightness: 50, hs_color: [10, 10] }) }, step = await play(L, [act('vendor.mood', 'light.x', { mood: 'relax' }), act('light.turn_on', 'light.x', { brightness_step: 20 })]), plain = await play(L, [act('vendor.mood', 'light.x', { mood: 'relax' }), act('light.turn_on', 'light.x', { brightness: 20 })]), offOn = await play(L, [act('vendor.mood', 'light.x', { mood: 'relax' }), act('light.turn_off', 'light.x'), act('light.turn_on', 'light.x')]);
    check('0.39.0b16 a step up from a brightness that isn\'t known isn\'t known, one that is given is, and it comes back on as unknown as it went off', step.isVague('light.x', 'brightness') && !plain.isVague('light.x', 'brightness') && offOn.isVague('light.x', 'brightness'), [step, plain, offOn].map((e) => e.isVague('light.x', 'brightness')));
    // read before it was known, and known now: who read it went by what wasn't
    const was = await held({ 'switch.x': S('off'), 'automation.b': S('off') }, [act('vendor.go', 'switch.x'), act('automation.turn_on', 'automation.b'), act('switch.turn_on', 'switch.x')], [{ k: 'notran', id: 'automation.b' }], { triggers: [{ trigger: 'state', entity_id: 'switch.x', from: 'off', to: 'on' }], actions: [seen] });
    check('0.39.0b16 ... and a trigger from "off" to "on" can\'t be told where it wasn\'t known to be off', cannot(was), was);
  }
  // whom a call is for
  {
    const F = { 'cover.x': S('closed', { current_position: 0, is_closed: true }), 'lock.x': S('locked'), 'switch.x': S('off'), 'switch.gone': S('unavailable'), 'light.y': S('off'), 'group.g': S('off', { entity_id: ['switch.x', 'light.y'] }), 'fan.x': S('off', { supported_features: 32 }), 'fan.y': S('off', { supported_features: 49, percentage: 0 }), 'script.s': S('off'), 'scene.z': S('unknown', { entity_id: ['light.y'] }) };
    const st = (e, id) => (e.get(id) || {}).state, one = await play(F, [act('homeassistant.turn_on', ['cover.x', 'lock.x', 'switch.x'])]);
    check('0.39.0b16 homeassistant.turn_on does nothing to a cover or a lock, which have no such service, and turns on what does', [st(one, 'cover.x'), st(one, 'lock.x'), st(one, 'switch.x')].join() === 'closed,locked,on', [st(one, 'cover.x'), st(one, 'lock.x'), st(one, 'switch.x')]);
    const tog = await play(F, [act('homeassistant.toggle', 'cover.x')]), grp = await play(F, [act('light.turn_on', 'group.g')]), grpAll = await play(F, [act('homeassistant.turn_on', 'group.g')]);
    check('0.39.0b16 ... it toggles a cover; a group is its members, each kind told what it is', st(tog, 'cover.x') === 'open' && [st(grp, 'switch.x'), st(grp, 'light.y'), st(grpAll, 'switch.x'), st(grpAll, 'light.y')].join() === 'off,on,on,on', [st(tog, 'cover.x'), st(grp, 'switch.x'), st(grp, 'light.y'), st(grpAll, 'switch.x')]);
    const gone = await play(F, [act('switch.turn_on', 'switch.gone'), seen]), none = await held(F, [act('switch.turn_on', 'switch.none')], [isState('input_boolean.seen', 'off')]);
    check('0.39.0b16 one that is unavailable is passed over, and one that isn\'t there leaves what was to come of it untold', st(gone, 'switch.gone') === 'unavailable' && st(gone, 'input_boolean.seen') === 'on' && /neither in the check/.test(none), [st(gone, 'switch.gone'), none]);
    const speed = act('fan.set_percentage', 'fan.x', { percentage: 40 }), named = await play(F, [speed, seen]), on = await play(F, [Object.assign({ continue_on_error: true }, speed), seen]), area = await play(F, [{ action: 'fan.set_percentage', target: { area_id: 'hall' }, data: { percentage: 40 } }, seen], null, { resolve: () => ['fan.x', 'fan.y'] });
    check('0.39.0b16 a fan with no speeds told one stops the run where it was named, unless it carries on, and is passed over as one of an area', [st(named, 'input_boolean.seen'), st(on, 'input_boolean.seen'), st(area, 'input_boolean.seen'), st(area, 'fan.x'), st(area, 'fan.y')].join() === 'off,on,on,off,on', [st(named, 'input_boolean.seen'), st(on, 'input_boolean.seen'), st(area, 'fan.x'), st(area, 'fan.y')]);
    const nobody = await play(F, [{ action: 'switch.turn_on' }, seen]), all = await play(Object.assign({}, F, { 'switch.other': S('off') }), [act('switch.turn_on', 'all'), seen]);
    check('0.39.0b16 a call for nobody is refused, and one for all of a kind is for every one of the home\'s, named or not', st(nobody, 'input_boolean.seen') === 'off' && [st(all, 'switch.x'), st(all, 'switch.other'), st(all, 'input_boolean.seen')].join() === 'on,on,on', [st(nobody, 'input_boolean.seen'), st(all, 'switch.x'), st(all, 'switch.other')]);
    const lost = [await held(F, [act('script.gone'), seen], SEEN), await held(F, [act('script.turn_on', 'script.gone'), seen], SEEN), await held(F, [act('automation.trigger', 'automation.none'), seen], SEEN), await held(F, [act('scene.turn_on', 'scene.z')], [isState('light.y', 'off')]), await held(F, [act('scene.turn_on', 'scene.z'), seen], SEEN)];
    check('0.39.0b16 a script, an automation or a scene that can\'t be read leaves what it would do untold', lost.slice(0, 4).every(cannot) && lost[4] === 'passes', lost);
  }
  // what the engine does itself, and what it hands back
  {
    const F = { 'light.x': S('on', { supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 50 }), 'cover.x': S('open', { current_position: 100, is_closed: false }), 'input_datetime.d': S('2026-01-01 08:00:00', { has_date: true, has_time: true, timestamp: 0 }), 'counter.c': S('0', { step: 1 }) }, st = (e, id) => e.get(id);
    const snap = await play(F, [{ action: 'scene.create', data: { scene_id: 'before', snapshot_entities: ['light.x', 'cover.x'] } }, act('light.turn_off', 'light.x'), act('cover.close_cover', 'cover.x'), act('scene.turn_on', 'scene.before')]);
    check('0.39.0b16 a scene made on the way puts back what it was made of', [st(snap, 'light.x').state, st(snap, 'light.x').attributes.brightness, st(snap, 'cover.x').state].join() === 'on,50,open' && !Object.keys(snap.dim).length, [st(snap, 'light.x'), st(snap, 'cover.x').state]);
    const vars = await play(F, [act('automation.trigger', 'automation.b', { variables: { n: 7 } })], { triggers: [], actions: [seen] }, { full: true }), got = (vars.log.find((x) => x.kind === 'call' && x.key === 'automation.b') || {}).vars;
    check('0.39.0b16 what automation.trigger hands on is there in the run', !!got && got.n === 7, got);
    const at = await play(F, [act('input_datetime.set_datetime', 'input_datetime.d', { timestamp: 1767323045 })], null, { tz: 'America/New_York' }), half = await play(F, [act('input_datetime.set_datetime', 'input_datetime.d', { time: '9:30' })]);
    check('0.39.0b16 a date and time helper is set by a moment in the home\'s zone, and keeps its day when only a time is given', st(at, 'input_datetime.d').state === '2026-01-01 22:04:05' && st(at, 'input_datetime.d').attributes.timestamp === 1767323045 && st(half, 'input_datetime.d').state === '2026-01-01 09:30:00', [st(at, 'input_datetime.d'), st(half, 'input_datetime.d').state]);
    const uses = (t) => held(F, [{ action: 'weather.get_forecasts', target: { entity_id: 'weather.x' }, data: { type: 'daily' }, response_variable: 'sky' }, { condition: 'template', value_template: t }, seen], SEEN), sky = [await uses('{{ sky.x > 1 }}'), await uses('{{ 1 > 0 }}')];
    check('0.39.0b16 what a service answers isn\'t known, and what goes by it can\'t be told', /what weather\.get_forecasts answers/.test(sky[0]) && sky[1] === 'passes', sky);
    const back = await play(F, [{ action: 'script.s', response_variable: 'r' }, { if: [{ condition: 'template', value_template: '{{ r.go == 5 }}' }], then: [seen] }], null, { full: true, fetch: async () => ({ sequence: [{ variables: { out: { go: 5 } } }, { stop: 'done', response_variable: 'out' }] }) }), rv = back.log.filter((x) => x.kind === 'call').pop();
    check('0.39.0b16 ... what a script of yours answers is', !!rv && !!rv.vars && !!rv.vars.r && rv.vars.r.go === 5 && back.unanswered.size === 0, rv && rv.vars);
  }
})();
