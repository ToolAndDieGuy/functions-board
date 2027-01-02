// What Home Assistant's own actions do to what is there, and what nobody can know of it (0.39.0b16): an action of a thing's maker, a field a
// stand-in doesn't have, a light coming on as it was the last time. What isn't known then is noted as it is read, by whoever reads it (a
// condition, a trigger, a template, a helper, a rule), and nothing that goes by it passes. On Home Assistant's own core (tests/lib/bench.js).
'use strict';
const lib = require('./lib/board-lib.js');
const { check } = require('./lib/check.js');
const { benched, haHas } = require('./lib/bench.js');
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
  const start = Object.assign({}, GO, states), r = await runCheck({ id: 'c', name: 'c', at: T0, items: ['automation.a'].concat(b ? ['automation.b'] : []), start: Object.fromEntries(Object.entries(start).map(([k, s]) => [k, lib.startOf(s, T0)])), steps: [{ op: 'set', id: 'input_boolean.go', state: 'on' }], answers: [], expect }, opts(start, autos(acts, b), more));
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
    const part = (x) => held(F, [act('vendor.sync', 'light.x'), act('light.turn_on', 'light.x', { brightness: 9 })], [x]), told = [await part(isAttr('light.x', 'brightness', '9')), await part(isAttr('light.x', 'hs_color', '30, 20'))];
    check('0.39.0b16 ... and a check that names an attribute goes by that one: known where it was set, not where it wasn\'t', told[0] === 'passes' && cannot(told[1]), told);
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
    const made = async (of, rule) => held({ [of]: S(of.startsWith('sensor.') ? '10' : 'off'), 'binary_sensor.w': S('off') }, [act('vendor.go', of)], [isState('binary_sensor.w', 'off')], null, { derived: { 'binary_sensor.w': { reads: [of], rule } } });
    const by = [await made('sensor.t', { kind: 'threshold', entity: 'sensor.t', lower: null, upper: 25, hysteresis: 0 }), await made('binary_sensor.m', { kind: 'group', entities: ['binary_sensor.m'], all: false }), await made('sensor.t', { kind: 'template', state: "{{ states('sensor.t') | float(0) > 25 }}" })];
    check('0.39.0b16 ... whichever kind of helper it is', by.every(cannot), by);
    const L = { 'light.x': S('on', { supported_color_modes: ['hs'], color_mode: 'hs', brightness: 50, hs_color: [10, 10] }) }, step = await play(L, [act('vendor.mood', 'light.x', { mood: 'relax' }), act('light.turn_on', 'light.x', { brightness_step: 20 })]), plain = await play(L, [act('vendor.mood', 'light.x', { mood: 'relax' }), act('light.turn_on', 'light.x', { brightness: 20 })]), offOn = await play(L, [act('vendor.mood', 'light.x', { mood: 'relax' }), act('light.turn_off', 'light.x'), act('light.turn_on', 'light.x')]);
    check('0.39.0b16 a step up from a brightness that isn\'t known isn\'t known, one that is given is, and it comes back on as unknown as it went off', step.isVague('light.x', 'brightness') && !plain.isVague('light.x', 'brightness') && offOn.isVague('light.x', 'brightness'), [step, plain, offOn].map((e) => e.isVague('light.x', 'brightness')));
    // read before it was known, and known now: who read it went by what wasn't
    const was = await held({ 'switch.x': S('off'), 'automation.b': S('off') }, [act('vendor.go', 'switch.x'), act('automation.turn_on', 'automation.b'), act('switch.turn_on', 'switch.x')], [{ k: 'notran', id: 'automation.b' }], { triggers: [{ trigger: 'state', entity_id: 'switch.x', from: 'off', to: 'on' }], actions: [seen] });
    check('0.39.0b16 ... and a trigger from "off" to "on" can\'t be told where it wasn\'t known to be off', cannot(was), was);
  }
  // what each kind of device settles by itself once it is told something: told → what it is then, what of it isn't known, what is
  {
    const T = [
      ['fan', 'off', { percentage: 0, preset_mode: null, preset_modes: ['auto'], supported_features: 57 }, 'turn_on', null, 'on', 'percentage,preset_mode', ''],
      ['fan', 'off', { percentage: 0, preset_mode: null, preset_modes: ['auto'], supported_features: 57 }, 'turn_on', { percentage: 40 }, 'on', '', 'percentage'],
      ['fan', 'on', { percentage: 40, preset_mode: 'auto', preset_modes: ['auto'], supported_features: 57 }, 'set_percentage', { percentage: 60 }, 'on', 'preset_mode', 'percentage'],
      ['climate', 'off', { hvac_modes: ['off', 'heat'], hvac_action: 'off', temperature: 20, supported_features: 401 }, 'set_hvac_mode', { hvac_mode: 'heat' }, 'heat', 'hvac_action', 'temperature'],
      ['climate', 'heat', { hvac_modes: ['off', 'heat'], hvac_action: 'heating', temperature: 20, supported_features: 401 }, 'set_hvac_mode', { hvac_mode: 'off' }, 'off', '', 'hvac_action'],
      ['climate', 'heat', { hvac_modes: ['off', 'heat'], preset_mode: 'home', preset_modes: ['home', 'away'], temperature: 20, supported_features: 401 }, 'set_preset_mode', { preset_mode: 'away' }, 'heat', 'temperature', 'preset_mode'],
      ['cover', 'opening', { current_position: 40, supported_features: 15 }, 'stop_cover', null, 'open', 'current_position', ''],
      ['cover', 'open', { current_position: 40, supported_features: 15 }, 'stop_cover', null, 'open', '', 'current_position'],
      ['valve', 'opening', { current_position: 40, supported_features: 15 }, 'stop_valve', null, 'open', 'current_position', ''],
      ['media_player', 'playing', { volume_level: 0.4, volume_step: 0.1, supported_features: 1476 }, 'volume_up', null, 'playing', 'volume_level', 'media_title'],
      ['media_player', 'off', { supported_features: 22461 }, 'turn_on', null, 'on', '', 'state'],
      ['humidifier', 'off', { humidity: 40, mode: 'eco', available_modes: ['eco', 'baby'], supported_features: 1 }, 'set_mode', { mode: 'baby' }, 'off', 'humidity', 'mode'],
      ['siren', 'off', { supported_features: 31 }, 'turn_on', { duration: 5 }, null, 'state', ''],
      ['siren', 'off', { supported_features: 31 }, 'turn_on', null, 'on', '', 'state'],
      ['vacuum', 'docked', { fan_speed: 'low', supported_features: 13308 }, 'send_command', { command: 'dance' }, null, 'state,fan_speed', ''],
      ['lawn_mower', 'mowing', { supported_features: 7 }, 'dock', null, null, 'state', ''],
      ['water_heater', 'eco', { operation_list: ['off', 'eco'], operation_mode: 'eco', supported_features: 11 }, 'turn_off', null, 'off', '', 'state'],
      ['water_heater', 'off', { operation_list: ['off', 'eco'], operation_mode: 'off', supported_features: 11 }, 'turn_on', null, null, 'state', ''],
      ['lock', 'locked', { supported_features: 1 }, 'open', null, 'open', '', 'state'],
    ];
    const got = await Promise.all(T.map(async ([dom, state, attrs, svc, data, to, vague, known]) => {
      const id = `${dom}.x`, e = await play({ [id]: S(state, attrs) }, [act(`${dom}.${svc}`, id, data)]), is = (k) => e.isVague(id, k === 'state' ? '' : k), of = (l) => l.split(',').filter(Boolean);
      const now = (e.get(id) || {}).state;
      return (to == null || now === to) && of(vague).every(is) && !of(known).some(is) && !e.log.some((x) => x.kind === 'run' && x.outcome === 'error') ? null : [`${id} ${svc}`, now, of(vague).filter((k) => !is(k)), of(known).filter(is), e.dim[id] || null, (e.log.find((x) => x.outcome === 'error') || {}).why];
    }));
    check('0.39.0b16 what each kind of device settles by itself, once told something, isn\'t known, and what it was told is', got.every((x) => x === null), got.filter(Boolean));
    // it answers late, not at all, or goes away (chosen for it): on its way until then
    const how = async (id, state, attrs, svc, b, ms) => { const e = new Sandbox(opts(Object.assign({}, GO, { [id]: S(state, attrs) }), autos([act(svc, id)]))); await e.start(); await e.setBehave(id, b, ms); await e.userSet('input_boolean.go', 'on'); const at = e.get(id).state; await e.advance(60000); return `${at},${e.get(id).state}`; };
    const late = [await how('cover.x', 'closed', { current_position: 0, supported_features: 15 }, 'cover.open_cover', 'slow', 20000), await how('switch.x', 'off', {}, 'switch.turn_on', 'slow', 20000), await how('switch.x', 'off', {}, 'switch.turn_on', 'fails'), await how('lock.x', 'unlocked', {}, 'lock.lock', 'fails'), await how('switch.x', 'off', {}, 'switch.turn_on', 'unavailable')];
    check('0.39.0b16 ... one that answers late is on its way until then, one that doesn\'t stays as it was, a lock jams, and one that goes away is gone', late.join(' ') === 'opening,open off,on off,off jammed,jammed unavailable,unavailable', late);
  }
  // whom a call is for
  {
    const F = { 'cover.x': S('closed', { current_position: 0, is_closed: true }), 'lock.x': S('locked'), 'switch.x': S('off'), 'switch.gone': S('unavailable'), 'light.y': S('off'), 'group.g': S('off', { entity_id: ['switch.x', 'light.y'] }), 'fan.x': S('off', { supported_features: 32 }), 'fan.y': S('off', { supported_features: 49, percentage: 0 }), 'script.s': S('off'), 'scene.z': S('unknown', { entity_id: ['light.y'] }) };
    const st = (e, id) => (e.get(id) || {}).state, one = await play(F, [act('homeassistant.turn_on', ['cover.x', 'lock.x', 'switch.x'])]);
    check('0.39.0b16 homeassistant.turn_on does nothing to a cover or a lock, which have no such service, and turns on what does', [st(one, 'cover.x'), st(one, 'lock.x'), st(one, 'switch.x')].join() === 'closed,locked,on', [st(one, 'cover.x'), st(one, 'lock.x'), st(one, 'switch.x')]);
    const tog = await play(F, [act('homeassistant.toggle', 'cover.x')]), grp = await play(F, [act('light.turn_on', 'group.g')]), grpAll = await play(F, [act('homeassistant.turn_on', 'group.g')]);
    check('0.39.0b16 ... it toggles a cover; a group is its members, each kind told what it is', st(tog, 'cover.x') === 'open' && [st(grp, 'switch.x'), st(grp, 'light.y'), st(grpAll, 'switch.x'), st(grpAll, 'light.y')].join() === 'off,on,on,on', [st(tog, 'cover.x'), st(grp, 'switch.x'), st(grp, 'light.y'), st(grpAll, 'switch.x')]);
    const gone = await play(F, [act('switch.turn_on', 'switch.gone'), seen]), none = await held(F, [act('switch.turn_on', 'switch.none')], [isState('switch.none', 'on')]), past = await held(F, [act('switch.turn_on', 'switch.none'), seen], SEEN);
    check('0.39.0b16 one that is unavailable is passed over, and one that isn\'t there leaves what was to come of it untold, and nothing else', st(gone, 'switch.gone') === 'unavailable' && st(gone, 'input_boolean.seen') === 'on' && /neither in the check/.test(none) && past === 'passes', [st(gone, 'switch.gone'), none, past]);
    const speed = act('fan.set_percentage', 'fan.x', { percentage: 40 }), named = await play(F, [speed, seen]), on = await play(F, [Object.assign({ continue_on_error: true }, speed), seen]), area = await play(F, [{ action: 'fan.set_percentage', target: { area_id: 'hall' }, data: { percentage: 40 } }, seen], null, { resolve: () => ['fan.x', 'fan.y'] });
    check('0.39.0b16 a fan with no speeds told one stops the run where it was named, unless it carries on, and is passed over as one of an area', [st(named, 'input_boolean.seen'), st(on, 'input_boolean.seen'), st(area, 'input_boolean.seen'), st(area, 'fan.x'), st(area, 'fan.y')].join() === 'off,on,on,off,on', [st(named, 'input_boolean.seen'), st(on, 'input_boolean.seen'), st(area, 'fan.x'), st(area, 'fan.y')]);
    const nobody = await play(F, [{ action: 'switch.turn_on' }, seen]), all = await play(Object.assign({}, F, { 'switch.other': S('off') }), [act('switch.turn_on', 'all'), seen]);
    check('0.39.0b16 a call for nobody is refused, and one for all of a kind is for every one of the home\'s, named or not', st(nobody, 'input_boolean.seen') === 'off' && [st(all, 'switch.x'), st(all, 'switch.other'), st(all, 'input_boolean.seen')].join() === 'on,on,on', [st(nobody, 'input_boolean.seen'), st(all, 'switch.x'), st(all, 'switch.other')]);
    const nowhere = await held(F, [{ condition: 'template', value_template: "{{ states('sensor.nowhere') != 'on' }}" }, seen], SEEN);
    check('0.39.0b16 what a template reads that is nowhere is named, and nothing that went by it passes', /sensor\.nowhere/.test(nowhere) && cannot(nowhere), nowhere);
    const lost = [await held(F, [act('script.gone'), seen], SEEN), await held(F, [act('script.turn_on', 'script.gone'), seen], SEEN), await held(F, [act('automation.trigger', 'automation.none'), seen], SEEN), await held(F, [act('scene.turn_on', 'scene.z')], [isState('light.y', 'off')]), await held(F, [act('scene.turn_on', 'scene.z'), seen], SEEN)];
    check('0.39.0b16 a script, an automation or a scene that can\'t be read leaves what it would do untold', lost.slice(0, 4).every(cannot) && lost[4] === 'passes', lost);
    // (they are in the home, and nobody could read them, or they are another function's: what is known of them is only whether they are on)
    const G = Object.assign({}, F, { 'script.far': S('off'), 'automation.far': S('on'), 'automation.near': S('on') }), far = await play(G, [act('automation.turn_off', 'automation.far'), act('automation.toggle', 'automation.near'), act('script.far'), seen]);
    const told = [await held(G, [act('script.far'), seen], SEEN), await held(G, [act('script.turn_on', 'script.far'), seen], SEEN), await held(G, [act('automation.trigger', 'automation.far'), seen], SEEN), await held(G, [act('automation.turn_off', 'automation.far'), seen], SEEN)];
    check('0.39.0b16 an automation of the home that isn\'t played here is off once it is turned off, and a script that isn\'t stops nothing', [st(far, 'automation.far'), st(far, 'automation.near'), st(far, 'input_boolean.seen')].join() === 'off,off,on', [st(far, 'automation.far'), st(far, 'automation.near'), st(far, 'input_boolean.seen')]);
    check('0.39.0b16 ... what one of them would do that is started can\'t be told', told.slice(0, 3).every((x) => /it can't say what it does/.test(x)) && told[3] === 'passes', told);
  }
  // what the engine does itself, and what it hands back
  {
    const F = { 'light.x': S('on', { supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 50 }), 'cover.x': S('open', { current_position: 100, is_closed: false }), 'input_datetime.d': S('2026-01-01 08:00:00', { has_date: true, has_time: true, timestamp: 0 }), 'counter.c': S('0', { step: 1 }) }, st = (e, id) => e.get(id);
    const snap = await play(F, [{ action: 'scene.create', data: { scene_id: 'before', snapshot_entities: ['light.x', 'cover.x'] } }, act('light.turn_off', 'light.x'), act('cover.close_cover', 'cover.x'), act('scene.turn_on', 'scene.before')]);
    check('0.39.0b16 a scene made on the way puts back what it was made of', [st(snap, 'light.x').state, st(snap, 'light.x').attributes.brightness, st(snap, 'cover.x').state].join() === 'on,50,open' && !Object.keys(snap.dim).length, [st(snap, 'light.x'), st(snap, 'cover.x').state]);
    // run by hand or by another automation, it is Home Assistant that says what the trigger was: none, so no id is met, whatever it is called
    const ids = ['manual', 'trigger', 'undefined', 'null', 'None', 'automation'], pick = { triggers: ids.map((id) => ({ trigger: 'event', event_type: 'go_' + id, id })), actions: [{ choose: [{ conditions: [{ condition: 'trigger', id: ids }], sequence: [act('input_boolean.turn_off', 'light.x')].concat(seen) }], default: [act('light.turn_off', 'light.x')] }] };
    const by = async (go) => { const e = new Sandbox(opts(Object.assign({}, GO, F), autos([act('automation.trigger', 'automation.b')], pick))); await e.start(); await go(e); return `${st(e, 'light.x').state},${st(e, 'input_boolean.seen').state}`; };
    const forced = [await by((e) => e.userRun('automation.b', false)), await by((e) => e.userSet('input_boolean.go', 'on')), await by((e) => e.userCall('automation.trigger', { skip_condition: false }, ['automation.b']))], real = [await by((e) => e.userEvent('go_manual')), await by((e) => e.userRun('automation.b', true, 0))];
    check('0.39.0b16 a run nobody triggered meets no trigger id, one that a trigger started or stands for does', forced.every((x) => x === 'off,off') && real.every((x) => x === 'on,on'), [forced, real]);
    // a helper somebody sets by hand goes on from there: a counter counts from it, a timer said to be idle never ends
    const hand = new Sandbox(opts(Object.assign({}, GO, { 'counter.c': S(2, { step: 1 }), 'timer.t': S('active', { duration: '0:05:00', finishes_at: new Date(T0 + 300000).toISOString() }) }), autos([act('counter.increment', 'counter.c')], { triggers: [{ trigger: 'event', event_type: 'timer.finished' }], actions: [seen] })));
    await hand.start(); const due = hand.pending().length; await hand.userSet('input_boolean.go', 'on'); await hand.userSet('counter.c', '7'); await hand.userSet('timer.t', 'idle'); await hand.userSet('input_boolean.go', 'off'); await hand.userSet('input_boolean.go', 'on'); await hand.advance(600000);
    check('0.39.0b16 a helper set by hand goes on from what it was set to', due === 1 && [st(hand, 'counter.c').state, st(hand, 'timer.t').state, st(hand, 'input_boolean.seen').state].join() === '8,idle,off', [due, st(hand, 'counter.c'), st(hand, 'timer.t'), st(hand, 'input_boolean.seen')]);
    // started over while it was in its last step: the first run didn't get to its end, whatever Home Assistant's trace calls it
    const over = new Sandbox(opts(Object.assign({}, GO), [{ id: 'automation.a', cfg: { mode: 'restart', triggers: [sw('input_boolean.go', 'on')], actions: [{ delay: { minutes: 5 } }] } }])); await over.start();
    for (const to of ['on', 'off', 'on']) await over.userSet('input_boolean.go', to); await over.advance(600000);
    const ends = over.log.filter((x) => x.kind === 'run').map((x) => x.outcome).join();
    check('0.39.0b16 a run started over in its last step is told as cancelled, and the one after it as finished', ends === 'cancelled,finished' && over.log.some((x) => x.kind === 'note' && x.code === 'restart'), ends);
    // what a run waits for is named among what is to come, and what it hangs on is asked of what isn't known, though it isn't told a thing
    const waits = await play({ 'light.x': S('on') }, [{ delay: { minutes: 5 } }]), next = waits.pending();
    check('0.39.0b16 what a run waits for is among what is to come', next.length === 1 && next[0].key === 'automation.a' && next[0].at === T0 + 300000, next);
    const onIt = await held({ 'vendor_thing.x': S('ready') }, [{ wait_template: "{{ is_state('vendor_thing.x', 'done') }}" }, seen], [isState('input_boolean.seen', 'off')], { triggers: [sw('input_boolean.go', 'on')], actions: [act('vendor.run', 'vendor_thing.x')] });
    const later = await held({ 'vendor_thing.x': S('ready') }, [{ wait_template: "{{ is_state('vendor_thing.x', 'done') }}" }, seen], [isState('input_boolean.seen', 'off')], { triggers: [], actions: [] });
    check('0.39.0b16 a run that waits for something whose state isn\'t known any more can\'t be told', cannot(onIt) && later === 'passes', [onIt, later]);
    const own = async (then) => { const e = await play({ 'light.x': S('on', { supported_color_modes: ['onoff'], color_mode: 'onoff' }) }, [then, { condition: 'state', entity_id: 'light.x', state: 'on' }, seen], null, { resolve: (t) => (t === 'device:d1' ? ['light.x'] : []) }); return [st(e, 'input_boolean.seen').state, [...e.leaned.keys()].join()].join(); };
    const theirs = [await own({ device_id: 'd1', domain: 'mystery', type: 'beep' }), await own({ variables: { n: 1 } })];
    check('0.39.0b16 what an integration\'s own action did to its device isn\'t known, and who goes by it is noted', theirs[0] === 'on,light.x' && theirs[1] === 'on,', theirs);
    // a threshold that changes only some way past its limit goes on from the side the home had it on
    const hot = async (was, to) => { const e = await play({ 'sensor.t': S('25.4'), 'binary_sensor.hot': S(was) }, [], null, { derived: { 'binary_sensor.hot': { reads: ['sensor.t'], rule: { kind: 'threshold', entity: 'sensor.t', lower: null, upper: 25, hysteresis: 1 } } } }); await e.userSet('sensor.t', to); return st(e, 'binary_sensor.hot').state; };
    const sides = [await hot('on', '25.2'), await hot('off', '25.2'), await hot('on', '23')].join();
    check('0.39.0b16 a threshold stays on the side the home had it on until it is well past its limit', sides === 'on,off,off', sides);
    // ... and one the home had otherwise than it works out here is what it works out as soon as what it goes by moves, whether a config names it or not
    const warm = async (rule, was, id = 'binary_sensor.w') => { const e = await play({ 'input_boolean.m': S('off'), 'binary_sensor.m': S('off'), [id]: S(was, rule ? {} : { entity_id: ['input_boolean.m', 'binary_sensor.m'] }) }, [], null, rule ? { derived: { [id]: { reads: ['binary_sensor.m'], rule } } } : {}); const first = st(e, id).state; await e.userSet('binary_sensor.m', 'unknown'); await e.userSet('binary_sensor.m', 'off'); return `${first}>${st(e, id).state}`; };
    const as = [await warm({ kind: 'group', entities: ['binary_sensor.m'], all: false }, 'on'), await warm(null, 'on', 'group.g')].join();
    check('0.39.0b16 a helper goes by what it works out, whatever the home had it at', as === 'on>off,on>off', as);
    const off = await play({ 'automation.b': S('off') }, [], { initial_state: true, triggers: [sw('input_boolean.go', 'on')], actions: [seen] }), on = await play({}, [], { initial_state: false, triggers: [sw('input_boolean.go', 'on')], actions: [seen] });
    check('0.39.0b16 an automation is on or off as the home has it, whatever its config says of a start', st(off, 'input_boolean.seen').state === 'off' && st(on, 'input_boolean.seen').state === 'on', [st(off, 'input_boolean.seen').state, st(on, 'input_boolean.seen').state]);
    // what goes wrong is said, where the run goes on and where a condition can't be worked out
    const wrong = await play({ 'input_select.s': S('a', { options: ['a', 'b'] }) }, [act('input_select.select_option', 'input_select.s', { option: 'z' }, { continue_on_error: true }), { condition: 'numeric_state', entity_id: 'sensor.none', above: 3 }, seen]);
    const said = wrong.log.filter((x) => x.code === 'err_continue' || (x.kind === 'cond' && x.wrong)).map((x) => x.kind + (x.wrong ? ':' + x.wrong : '')).join();
    check('0.39.0b16 a step that went wrong and was told to go on is said, and so is a condition that couldn\'t be worked out', /^note,cond:.*sensor\.none/.test(said), wrong.log.map((x) => [x.kind, x.code, x.wrong, x.text]));
    // what comes of nothing is said: something set to what it was, and something told what it can't take now
    const same = await play({ 'light.x': S('unavailable'), 'input_boolean.z': S('on') }, [act('light.turn_on', 'light.x')]); await same.userSet('input_boolean.z', 'on');
    const codes = same.log.filter((x) => x.kind === 'note').map((x) => `${x.code} ${x.key}`).join();
    check('0.39.0b16 something unavailable is passed over, something set to what it was stays, and both are said', codes === 'pass_unav light.x,already input_boolean.z', codes);
    // the chances a scenario takes are its own: the same ones whether it is played alone or by turns with another
    const dice = async (x) => { const e = new Sandbox(opts(Object.assign({}, GO, { 'input_number.n': S('0', { min: 0, max: 1e6, step: 1, mode: 'box' }) }), autos([act('input_number.set_value', 'input_number.n', { value: '{{ range(100000) | random }}' })]).concat(x))); await e.start(); return e; };
    const roll = async (e) => { await e.userSet('input_boolean.go', 'on'); await e.userSet('input_boolean.go', 'off'); return st(e, 'input_number.n').state; }, one = await dice([]), two = await dice([{ id: 'automation.b', cfg: { triggers: [{ trigger: 'time', at: '03:00:00' }], actions: [] } }]);
    const byTurns = [await roll(one), await roll(two), await roll(one), await roll(two)], alone = await dice([]), by1 = [await roll(alone), await roll(alone)];
    check('0.39.0b16 the chances a scenario takes are the same alone and by turns with another', by1[0] !== by1[1] && byTurns.join() === [by1[0], by1[0], by1[1], by1[1]].join(), [by1, byTurns]);
    // a message Home Assistant's connection takes no more than 4 MB of: what is asked at once goes in as many as it takes, and one scenario that is more isn't sent
    const asks = [], much = new lib.Bench({ ask: async (m) => { asks.push(m); return { plays: m.plays.map((p) => (m.sets[p.set] ? { of: p.n, log: [], found: {} } : { gone: true })) }; } });
    const setOf = (n) => much.set({}, () => ({ items: [{ id: 'automation.x', cfg: 'é'.repeat(n) }], scripts: {}, scenes: {}, derived: {}, states: {} }));
    const heavy = [setOf(600000), setOf(600000), setOf(600000)], turn = () => Promise.all(heavy.concat(heavy[2]).map((x, i) => much.play(x, { n: i })).concat(much.play(setOf(2100000), { n: 9 }).then(() => 'played', (e) => e.message)));
    const came = await turn(), n1 = asks.length, again = await turn(); // (the second time the sets were told already, and have been let go of there)
    const sizes = asks.map((m) => Buffer.byteLength(JSON.stringify(m))), went = [n1, asks.length].join();
    check('0.39.0b16 what is asked of the sandbox at once goes in messages Home Assistant takes, and one that is too much is said to be', sizes.every((x) => x < 4e6) && went === '2,5' && [came, again].every((c) => c.slice(0, 4).map((x) => x.of).join() === '0,1,2,3' && /4\.2 MB/.test(c[4])), [sizes, went, came, again]);
    const vars = await play(F, [act('automation.trigger', 'automation.b', { variables: { n: 7 } })], { triggers: [], actions: [seen] }, { full: true }), got = (vars.log.find((x) => x.kind === 'call' && x.key === 'automation.b') || {}).vars;
    check('0.39.0b16 what automation.trigger hands on is there in the run', !!got && got.n === 7, got);
    const at = await play(F, [act('input_datetime.set_datetime', 'input_datetime.d', { timestamp: 1767323045 })], null, { tz: 'America/New_York' }), half = await play(F, [act('input_datetime.set_datetime', 'input_datetime.d', { time: '9:30' })]);
    check('0.39.0b16 a date and time helper is set by a moment in the home\'s zone, and keeps its day when only a time is given', st(at, 'input_datetime.d').state === '2026-01-01 22:04:05' && st(at, 'input_datetime.d').attributes.timestamp === 1767323045 && st(half, 'input_datetime.d').state === '2026-01-01 09:30:00', [st(at, 'input_datetime.d'), st(half, 'input_datetime.d').state]);
    const uses = (t) => held(F, [{ action: 'weather.get_forecasts', target: { entity_id: 'weather.x' }, data: { type: 'daily' }, response_variable: 'sky' }, { condition: 'template', value_template: t }, seen], SEEN), sky = [await uses('{{ sky.x > 1 }}'), await uses('{{ 1 > 0 }}')];
    check('0.39.0b16 what a service answers isn\'t known, and what goes by it can\'t be told', /what weather\.get_forecasts answers/.test(sky[0]) && sky[1] === 'passes', sky);
    const back = await play(F, [{ action: 'script.s', response_variable: 'r' }, { if: [{ condition: 'template', value_template: '{{ r.go == 5 }}' }], then: [seen] }], null, { full: true, fetch: async () => ({ sequence: [{ variables: { out: { go: 5 } } }, { stop: 'done', response_variable: 'out' }] }) }), rv = back.log.filter((x) => x.kind === 'call').pop();
    check('0.39.0b16 ... what a script of yours answers is', !!rv && !!rv.vars && !!rv.vars.r && rv.vars.r.go === 5 && back.unanswered.size === 0, rv && rv.vars);
  }
  // what follows something else, or the clock (bench/feeds.py; each held to Home Assistant's own in tests/backend/test_bench.py)
  {
    // every trigger of a kind of thing's own: whoever starts on one is started here too (a voice satellite's weren't: its integration wants more than is here)
    const st = (e, id) => e.get(id) || {}, kinds = lib.SBX_ETRIG, keys = Object.keys(kinds).filter((k) => haHas(k.split('.')[0] + '/trigger.py')), all = keys.map((k, i) => ({ id: 'automation.t' + i, cfg: { triggers: [{ trigger: k, target: { entity_id: Object.keys(kinds[k].d || { x: 1 })[0] + '.x' } }], actions: [] } }));
    const any = new Sandbox(opts(Object.fromEntries(all.map((x) => [x.id, S('on')])), all)); await any.start();
    // (one it doesn't take without its settings isn't this test's)
    const not = [...any.unfollowed].map((x) => (typeof x === 'string' ? x : x[0])).filter((id) => !(id in any.broken)).map((id) => keys[+id.slice(12)]);
    check('0.39.0b16 every trigger Home Assistant has for a kind of thing is followed', !not.length && keys.some((k) => k.startsWith('assist_satellite.')) && Object.keys(any.broken).length < keys.length / 2, not);
    // Home Assistant goes on without an entity it stumbled over: one that ran before is there as any is, and a stumble is said
    const at = Object.assign(S('on', { last_triggered: '2026-01-11T07:00:00+00:00', mode: 'single', current: 0 }), { kinds: { last_triggered: 'datetime' } }), was = "{{ state_attr('automation.a', 'last_triggered').day == 12 and state_attr('script.s', 'last_triggered').day == 11 }}";
    const ran = { 'automation.a': at, 'script.s': Object.assign({}, at, { state: 'off' }), 'switch.h': S('off') }, ranBoth = autos([{ if: was, then: [{ action: 'script.s' }] }]).concat({ id: 'script.s', cfg: { sequence: [{ action: 'switch.turn_on', target: { entity_id: 'switch.h' } }] } });
    const again = await play(ran, [], null, { items: ranBoth });
    check('0.39.0b16 what ran before is set up in the sandbox as what never did, and when that was is a time', st(again, 'switch.h').state === 'on' && !Object.keys(again.broken).length, [again.broken, again.log.map((x) => [x.kind, x.key, x.ok, x.text])]);
    let fell = ''; try { await play({ 'automation.a': S('on', { last_triggered: [1] }) }, []); } catch (e) { fell = String(e && e.message || e); }
    check('0.39.0b16 ... and one that Home Assistant stumbled over, and went on without, is never passed over here', /automation\.a .*TypeError/.test(fell), fell);
    const scene = await play({ 'light.x': S('off'), 'scene.dusk': S('unknown') }, [{ scene: 'scene.dusk' }], null, { scene: async () => ({ entities: { 'light.x': 'on' } }) }), told = scene.log.find((x) => x.kind === 'call');
    check('0.39.0b16 a scene a run turns on by its own step is on the Timeline as any action is', !!told && told.svc === 'scene.turn_on' && (told.ents || []).join() === 'scene.dusk' && st(scene, 'light.x').state === 'on', scene.log.map((x) => [x.kind, x.svc, x.ents]));
    // a thermostat made of a switch and a sensor has a mode of its own: a check that doesn't say it goes by the home's, and that can't be told
    const den = { kind: 'entry', domain: 'generic_thermostat', id: 'den', title: 'Den', version: [1, 1], options: { name: 'Den', heater: 'switch.h', target_sensor: 'sensor.den', ac_mode: false, cold_tolerance: 0.3, hot_tolerance: 0.3 }, entities: ['switch.h', 'sensor.den'], keeps: true };
    const F = { 'switch.h': S('off'), 'sensor.den': S('18') }, T = { 'climate.den': S('heat', { hvac_modes: ['heat', 'off'], temperature: 20, min_temp: 7, max_temp: 35, supported_features: 385 }) }, derived = { 'climate.den': { rule: den, reads: den.entities } };
    const by = { triggers: [sw('switch.h', 'on')], actions: [seen] };
    const start = Object.assign({}, GO, F), items = [{ id: 'automation.b', cfg: by }], chk = (more) => ({ id: 'c', name: 'c', at: T0, items: ['automation.b'], start: Object.assign({}, start, more), steps: [{ op: 'set', id: 'sensor.den', state: '17' }], answers: [], expect: SEEN });
    const says = await runCheck(chk(T), opts(Object.assign({}, start, T), items, { derived })), silent = await runCheck(chk({}), opts(Object.assign({}, start, T), items, { derived }));
    check('0.39.0b16 a generic thermostat sees to its heater, and a check that doesn\'t say how it was set can\'t be told', says.ok && !says.unsure && /climate\.den/.test(String(silent.unsure)) && silent.log.some((x) => x.kind === 'state' && x.key === 'switch.h' && x.to === 'on'), [says, silent.unsure]);
    // what begins by itself is told as it begins: which helpers follow, and which are worked out from the past
    const used = { kind: 'follows', by: 'utility_meter', entities: ['sensor.den'], keeps: true }, week = { kind: 'schedule', week: { monday: [{ from: '17:30:00', to: '18:00:00' }], tuesday: [{ from: '07:00:00', to: '08:00:00' }] } };
    const both = await play({ 'sensor.den': S('18'), 'sensor.used': S('4'), 'schedule.w': S('off') }, [{ wait_for_trigger: [sw('schedule.w', 'on')] }, seen], null, { derived: { 'sensor.used': { rule: used, reads: used.entities }, 'schedule.w': { rule: week, reads: [] } } });
    const lines = both.log.filter((x) => x.kind === 'note').map((x) => x.text), next = both.pending();
    check('0.39.0b16 the sandbox says which helpers follow and which it can only take as they are, and when a schedule turns', lines.some((x) => /follow .*schedule\.w\.$/.test(x)) && lines.some((x) => /worked out from what has been: sensor\.used\./.test(x)) && next.length === 1 && next[0].at === T0 + 1800000 && /schedule\.w turns/.test(next[0].label), [lines, next]);
    await both.userSet('sensor.den', '19');
    check('0.39.0b16 ... and once what it follows has changed it isn\'t known', both.isVague('sensor.used', '') && !both.isVague('schedule.w', ''), Object.keys(both.dim));
  }
})();
