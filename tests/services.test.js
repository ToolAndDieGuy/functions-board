// What a service call says is read by Home Assistant's own list of what each service takes (lib/sandbox/services.js), and nothing of it is
// passed over in silence: every field of every service the sandbox does makes a difference to what comes of it, or is in LEAVES with why;
// and what the sandbox doesn't do leaves its entity unknown, which nothing that goes by it can pass for (engine_vague.js).
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib/board-lib.js');
const { check } = require('./lib/check.js');
const { SERVICES, LEAVES, sbxEffect, sbxRefuse, sbxNothing, asked, Sandbox, runCheck } = lib;
const T0 = Date.parse('2026-01-12T17:00:00Z'), S = (state, attributes = {}) => ({ state: String(state), attributes, last_changed: new Date(T0 - 1000).toISOString(), last_updated: new Date(T0 - 1000).toISOString() });

// things of each kind that can do all of it, as they may be found
const THINGS = {
  alarm_control_panel: [S('disarmed')], automation: [S('on'), S('off')], button: [S('unknown')], input_button: [S('unknown')],
  climate: [S('heat', { hvac_modes: ['off', 'heat', 'cool'], temperature: 20, target_temp_low: 18, target_temp_high: 25, humidity: 40, fan_mode: 'low', swing_mode: 'off', swing_horizontal_mode: 'off', preset_mode: 'none' }), S('off', { hvac_modes: ['off', 'heat', 'cool'] })],
  counter: [S('4', { step: 1 })], cover: [S('open', { current_position: 100, current_tilt_position: 0 })], valve: [S('open', { current_position: 100 })],
  fan: [S('on', { percentage: 50, percentage_step: 10, preset_mode: null, oscillating: false, direction: 'forward' }), S('off', { percentage: 0, percentage_step: 10, preset_mode: null })],
  humidifier: [S('on', { humidity: 40, mode: 'eco' })], input_boolean: [S('on')], input_datetime: [S('2026-01-01 08:00:00', { has_date: true, has_time: true })], input_number: [S('5.0', { min: 0, max: 100, step: 1 })],
  input_select: [S('c', { options: ['a', 'b', 'c'] }), S('a', { options: ['a', 'b', 'c'] })], select: [S('c', { options: ['a', 'b', 'c'] }), S('a', { options: ['a', 'b', 'c'] })], input_text: [S('x')], text: [S('x')],
  light: [S('on', { supported_color_modes: ['hs', 'rgb', 'rgbw', 'rgbww', 'xy', 'color_temp', 'white'], color_mode: 'hs', brightness: 100, hs_color: [1, 2], effect: 'none', supported_features: 44 }), S('off', { supported_color_modes: ['white', 'brightness'], brightness: null }), S('off', { supported_color_modes: ['hs', 'rgb', 'rgbw', 'rgbww', 'xy', 'color_temp'], brightness: null })],
  lock: [S('locked')], media_player: [S('playing', { volume_level: 0.2, media_title: 'x', source: 'tv', shuffle: false, repeat: 'off' })], number: [S('5')], remote: [S('off', { current_activity: null })],
  siren: [S('off')], switch: [S('off')], vacuum: [S('docked', { fan_speed: 'low' })], water_heater: [S('eco', { temperature: 40, away_mode: 'off' })],
};
// two values of each kind that are taken
const two = ([k, m]) => ({
  any: () => ['x', 'y'], str: () => ['a', 'b'], bool: () => [true, false], is: () => [m.v, m.v], in: () => [m.of[0], m.of[m.of.length - 1]], or: () => [two(m.of[0])[0], two(m.of[m.of.length - 1])[1]],
  int: () => [Math.max((m || {}).lo ?? 1, 7), Math.min((m || {}).hi ?? 63, 63)], float: () => [Math.max((m || {}).lo ?? 1, 0.25), Math.min((m || {}).hi ?? 9, 9)], date: () => ['2026-02-03', '2026-03-04'], time: () => ['07:05:00', '09:10:00'],
  flag: () => [true, false], text: () => ['a', 'b'], map: () => [1, 2].map((n) => Object.fromEntries(((m || {}).has || ['a']).map((x) => [x, n]))), entity: () => ['media_player.b', 'media_player.c'], list: () => [0, 1].map((i) => (m && m.of ? [two(m.of)[i]] : [['a', 'b'][i]])), each: () => [0, 1].map((i) => (m && m.of ? [two(m.of)[i]] : [['a', 'b'][i]])),
  datetime: () => ['2026-02-03 07:05:00', '2026-03-04 09:10:00'], span: () => ['0:00:05', '0:01:00'], seq: () => [0, 1].map((i) => m.of.map((x) => two(x)[i])), tuple: () => [[1, 2], [3, 4]],
}[k]());
const withBoth = (s, l) => [...new Set(l.flatMap((k) => [k, ...(s.both || []).filter((b) => b.includes(k)).flat()]))];
const cx = { iso: 'now', tz: 'UTC' }, comes = (svc, th, d) => { const [dom, s] = svc.split('.'), r = asked(svc, d); return r.bad ? 'bad: ' + r.bad : JSON.stringify(sbxEffect(dom, s, th, r.p, cx)); };
// (these are done by the engine itself, below)
const ENGINE = new Set(['automation.turn_off', 'automation.trigger', 'timer.start', 'timer.change', 'timer.pause', 'timer.cancel', 'timer.finish']);
{
  const idle = [], undone = [], refused = [], stale = new Set(Object.keys(LEAVES));
  for (const [svc, s] of Object.entries(SERVICES)) {
    if (ENGINE.has(svc) || sbxNothing(svc)) continue;
    const dom = svc.split('.')[0], need = Object.assign({}, ...withBoth(s, (s.req || []).concat((s.one || []).map((l) => l[l.length - 1]))).map((k) => ({ [k]: two(s.f[k])[0] })));
    if (THINGS[dom].every((th) => [need, ...Object.keys(s.f).map((k) => Object.assign({}, need, ...withBoth(s, [k]).map((x) => ({ [x]: two(s.f[x])[0] }))))].every((d) => comes(svc, th, d) === 'null'))) { undone.push(svc); continue; }
    for (const [k, kind] of Object.entries(s.f)) {
      const left = LEAVES[k] ? k : LEAVES[`${svc} ${k}`] ? `${svc} ${k}` : null, rest = Object.assign({}, need), clash = (s.only || []).filter((l) => l.includes(k)).flat();
      clash.forEach((x) => { if (x !== k) delete rest[x]; });
      const [x, y] = two(kind), ways = [{ ...rest, [k]: x }, { ...rest, [k]: y }], without = Object.assign({}, rest); delete without[k];
      const bare = (th) => { const a = comes(svc, th, without); return a.startsWith('bad') ? null : a; }, differs = THINGS[dom].some((th) => { const [a, b] = ways.map((d) => comes(svc, th, d)), c = bare(th); return a !== b || (c != null && a !== c); });
      if (ways.some((d) => comes(svc, THINGS[dom][0], d).startsWith('bad'))) refused.push(`${svc} ${k}`);
      if (left && !differs) stale.delete(left);
      if (!differs && !left) idle.push(`${svc} ${k}`);
    }
  }
  check('0.39.0b16 every field of every service the sandbox does makes a difference, or is said to make none and why', idle.length === 0, idle);
  check('0.39.0b16 ... what is said to make none is there and makes none', stale.size === 0 && Object.values(LEAVES).every((w) => w.length > 8), [...stale]);
  check('0.39.0b16 ... and each value this tries is one the service takes', refused.length === 0, refused);
  check('0.39.0b16 of all that Home Assistant\'s own list has, what the sandbox doesn\'t do is this and no more', undone.sort().join() === 'media_player.join,media_player.unjoin,vacuum.send_command', undone);
}
// the list in docs/sandbox.md is the sandbox's own (FB_DOCS=1 node tests/services.test.js writes it)
{
  const file = path.join(__dirname, '..', 'docs', 'sandbox.md'), text = fs.readFileSync(file, 'utf8'), kinds = new Map();
  for (const svc of Object.keys(SERVICES)) { const [dom, s] = svc.split('.'), of = /\.reload$/.test(svc) ? null : ENGINE.has(svc) ? 'does' : sbxNothing(svc) ? 'nothing' : THINGS[dom].some((th) => Object.keys(SERVICES[svc].f).concat('').some((k) => { const r = asked(svc, Object.fromEntries(Object.entries(SERVICES[svc].f).filter(([x]) => x === k || (SERVICES[svc].req || []).includes(x)).map(([x, v]) => [x, two(v)[0]]))); return r.p && sbxEffect(dom, s, th, r.p, cx); })) ? 'does' : 'not'; if (!of) continue; if (!kinds.has(dom)) kinds.set(dom, { does: [], nothing: [], not: [], left: new Set() }); kinds.get(dom)[of].push(s); if (of === 'does') Object.keys(SERVICES[svc].f).forEach((k) => { if (LEAVES[k] || LEAVES[`${svc} ${k}`]) kinds.get(dom).left.add(k); }); }
  const l = (a) => [...a].map((x) => '`' + x + '`').join(', '), rows = [...kinds].map(([dom, k]) => `| \`${dom}\` | ${l(k.does)} | ${[k.nothing.length ? `${l(k.nothing)}: changes nothing it tells` : '', k.not.length ? `${l(k.not)}: not done` : ''].filter(Boolean).join('; ')} | ${l(k.left)} |`);
  const want = ['<!-- actions -->', '| Kind | Done | Listed only | Left out |', '|---|---|---|---|', ...rows, '<!-- /actions -->'].join('\n'), re = /<!-- actions -->[\s\S]*<!-- \/actions -->/;
  if (process.env.FB_DOCS) fs.writeFileSync(file, text.replace(re, want)); else check('0.39.0b16 the documentation lists what the sandbox does, as it is (FB_DOCS=1 writes it)', (re.exec(text) || [''])[0] === want);
}
// how a value is read, by kind, as Home Assistant's validators read it
{
  const v = (svc, d) => { const r = asked(svc, d); return r.bad ? 'no' : JSON.stringify(Object.values(r.p)[0]); };
  const num = ['50', 50.9, true, '50.9', 'x', null, '', 101, -1].map((n) => v('fan.set_percentage', { percentage: n })).join();
  check('0.39.0b16 a whole number is read as Python reads one: a part after the point is cut off a number, and refused in a text', num === '50,50,1,no,no,no,no,no,no', num);
  const flag = ['on', 'Yes', 0, 2, 'off', 'maybe', null].map((n) => v('fan.oscillate', { oscillating: n })).join();
  check('0.39.0b16 ... yes and no in each of the ways it takes', flag === 'true,true,false,true,false,no,no', flag);
  const text = [5, true, null, ['a']].map((n) => v('input_text.set_value', { value: n })).join();
  check('0.39.0b16 ... a text from a number, and none from nothing or a list', text === '"5","True",no,no', text);
  const mode = ['heat', 'off', false, 'Heat'].map((n) => v('climate.set_hvac_mode', { hvac_mode: n })).join();
  check('0.39.0b16 ... one of a list only as it is written (off without quotes is no word)', mode === '"heat","off",no,no', mode);
  const when = [['time', '7:05'], ['time', '25:00'], ['date', '2026-1-2'], ['datetime', '2026-01-02T03:04'], ['datetime', 'soon'], ['timestamp', '12.5']].map(([k, x]) => v('input_datetime.set_datetime', { [k]: x })).join();
  check('0.39.0b16 ... a day and a time', when === '"7:05",no,"2026-1-2","2026-01-02T03:04",no,12.5', when);
  const all = [asked('fan.set_percentage', {}), asked('climate.set_temperature', { hvac_mode: 'heat' }), asked('input_datetime.set_datetime', { date: '2026-01-02', timestamp: 5 }), asked('switch.turn_on', {}, false)].map((r) => r.bad || '').join(' | ');
  check('0.39.0b16 what has to be there, what can\'t be said together, and whom it is for', /no percentage/.test(all) && /temperature \/ target_temp_high/.test(all) && /date \+ timestamp/.test(all) && /nothing to do it to/.test(all), all);
  const say = { media_content_id: 'a', media_content_type: 'b' }, strict = [{ media: say }, { media: { media_content_id: 'a' } }, { media: 'x' }, Object.assign({ extra: { a: 1 } }, say), Object.assign({ extra: 'x' }, say)].map((d) => (asked('media_player.play_media', d).bad ? 'no' : 'yes')).join() + '/' + (asked('climate.set_temperature', { target_temp_high: 25 }).bad ? 'no' : 'yes');
  check('0.39.0b16 ... a map is a map, with what has to be in it, and two that go together are both there', strict === 'yes,no,no,yes,no/no', strict);
  const fine = [21.5, 21.53].map((n) => { const r = sbxEffect('climate', 'set_temperature', S('heat', { temperature: 20 }), { temperature: n }, cx); return r[1].temperature + (r[2].vague.includes('temperature') ? '?' : ''); }).join();
  check('0.39.0b16 a thermostat told finer than a tenth shows tenths, unless it shows it otherwise: that isn\'t known', fine === '21.5,21.5?', fine);
  const odd = asked('fan.turn_on', { percentage: 20, entity_id: 'fan.x', gust: 3 });
  check('0.39.0b16 a field the list doesn\'t have is told apart, and a service it doesn\'t have is not read', odd.odd.join() === 'gust' && odd.p.percentage === 20 && asked('vendor.go', { a: 1 }) === null, odd);
}
// what Home Assistant refuses of a thing that can't be told that
{
  const no = (svc, A, d, st = 'on') => { const [dom, s] = svc.split('.'), r = sbxRefuse(dom, s, S(st, A), d, 'X'); return r ? (r.cfg ? 'stops' : 'no') : 'yes'; };
  const got = [no('climate.set_fan_mode', { fan_modes: ['low'] }, { fan_mode: 'high' }), no('climate.set_fan_mode', { fan_modes: ['low'] }, { fan_mode: 'low' }), no('climate.set_temperature', { min_temp: 10, max_temp: 30 }, { temperature: 31 }),
    no('climate.set_temperature', { supported_features: 2 }, { temperature: 20 }), no('climate.set_temperature', {}, { target_temp_low: 25, target_temp_high: 20 }), no('fan.turn_on', { preset_modes: ['auto'] }, { preset_mode: 'x' }), no('humidifier.set_humidity', { min_humidity: 30 }, { humidity: 20 }),
    no('text.set_value', { min: 2 }, { value: 'a' }), no('text.set_value', { pattern: '[0-9]+' }, { value: '12' }), no('siren.turn_on', { supported_features: 4, available_tones: ['bell'] }, { tone: 'horn' }), no('input_datetime.set_datetime', { has_date: true, has_time: false }, { time: '07:00' }, '2026-01-01'), no('water_heater.set_operation_mode', { operation_list: ['eco'] }, { operation_mode: 'gas' })].join();
  check('0.39.0b16 a mode it hasn\'t, a value past what it allows, and a text that doesn\'t fit are refused, as there', got === 'no,yes,no,no,no,no,no,no,yes,no,stops,no', got);
}
// a run of it
const sw = (id, to) => ({ trigger: 'state', entity_id: id, to }), act = (action, entity_id, data, more) => Object.assign({ action, target: { entity_id } }, data ? { data } : {}, more);
const GO = { 'input_boolean.go': S('off'), 'input_boolean.seen': S('off'), 'automation.a': S('on'), 'automation.b': S('on') }, seen = act('input_boolean.turn_on', 'input_boolean.seen');
const opts = (states, items, more) => Object.assign({ states, items, now: T0, tz: 'UTC', tpl: async () => ({ ok: true, value: true }), resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition', ask: async () => false }, more);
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
    check('0.39.0b16 a field the sandbox doesn\'t know is no pass, and says which', /gust \(fan\.turn_on\)/.test(newer), newer);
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
    check('0.39.0b16 what is set after it is known again', again === 'passes' && !said.isVague('light.x', '') && !said.isVague('light.x', 'brightness') && said.isVague('light.x', 'hs_color'), [again, [...said.vague.keys()]]);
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
    const L = { 'light.x': S('on', { supported_color_modes: ['hs'], color_mode: 'hs', brightness: 50, hs_color: [10, 10] }) }, step = await play(L, [act('light.turn_on', 'light.x', { profile: 'relax' }), act('light.turn_on', 'light.x', { brightness_step: 20 })]), plain = await play(L, [act('light.turn_on', 'light.x', { profile: 'relax' }), act('light.turn_on', 'light.x', { brightness: 20 })]), offOn = await play(L, [act('light.turn_on', 'light.x', { profile: 'relax' }), act('light.turn_off', 'light.x'), act('light.turn_on', 'light.x')]);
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
    const nobody = await play(F, [{ action: 'switch.turn_on' }, seen]), all = await held(F, [act('switch.turn_on', 'all'), seen], SEEN);
    check('0.39.0b16 a call for nobody is refused, and one for all of a kind isn\'t passed over in silence', st(nobody, 'input_boolean.seen') === 'off' && cannot(all), [st(nobody, 'input_boolean.seen'), all]);
    const lost = [await held(F, [act('script.gone'), seen], SEEN), await held(F, [act('script.turn_on', 'script.gone'), seen], SEEN), await held(F, [act('automation.trigger', 'automation.none'), seen], SEEN), await held(F, [act('scene.turn_on', 'scene.z')], [isState('light.y', 'off')]), await held(F, [act('scene.turn_on', 'scene.z'), seen], SEEN)];
    check('0.39.0b16 a script, an automation or a scene that can\'t be read leaves what it would do untold', lost.slice(0, 4).every(cannot) && lost[4] === 'passes', lost);
  }
  // what the engine does itself, and what it hands back
  {
    const F = { 'light.x': S('on', { supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 50 }), 'cover.x': S('open', { current_position: 100, is_closed: false }), 'input_datetime.d': S('2026-01-01 08:00:00', { has_date: true, has_time: true, timestamp: 0 }), 'counter.c': S('0', { step: 1 }) }, st = (e, id) => e.get(id);
    const snap = await play(F, [{ action: 'scene.create', data: { scene_id: 'before', snapshot_entities: ['light.x', 'cover.x'] } }, act('light.turn_off', 'light.x'), act('cover.close_cover', 'cover.x'), act('scene.turn_on', 'scene.before')]);
    check('0.39.0b16 a scene made on the way puts back what it was made of', [st(snap, 'light.x').state, st(snap, 'light.x').attributes.brightness, st(snap, 'cover.x').state].join() === 'on,50,open' && snap.vague.size === 0, [st(snap, 'light.x'), st(snap, 'cover.x').state]);
    const vars = await play(F, [act('automation.trigger', 'automation.b', { variables: { n: 7 } })], { triggers: [], actions: [seen] }), got = (vars.log.find((x) => x.kind === 'call' && x.key === 'automation.b') || {}).vars;
    check('0.39.0b16 what automation.trigger hands on is there in the run', !!got && got.n === 7, got);
    const at = await play(F, [act('input_datetime.set_datetime', 'input_datetime.d', { timestamp: 1767323045 })], null, { tz: 'America/New_York' }), half = await play(F, [act('input_datetime.set_datetime', 'input_datetime.d', { time: '9:30' })]);
    check('0.39.0b16 a date and time helper is set by a moment in the home\'s zone, and keeps its day when only a time is given', st(at, 'input_datetime.d').state === '2026-01-01 22:04:05' && st(at, 'input_datetime.d').attributes.timestamp === 1767323045 && st(half, 'input_datetime.d').state === '2026-01-01 09:30:00', [st(at, 'input_datetime.d'), st(half, 'input_datetime.d').state]);
    const uses = (t) => held(F, [{ action: 'weather.get_forecasts', target: { entity_id: 'weather.x' }, data: { type: 'daily' }, response_variable: 'sky' }, { condition: 'template', value_template: t }, seen], SEEN), sky = [await uses('{{ sky.x > 1 }}'), await uses('{{ 1 > 0 }}')];
    check('0.39.0b16 what a service answers isn\'t known, and what goes by it can\'t be told', /what weather\.get_forecasts answers/.test(sky[0]) && sky[1] === 'passes', sky);
    const back = await play(F, [{ action: 'script.s', response_variable: 'r' }, { if: [{ condition: 'template', value_template: '{{ r.go }}' }], then: [seen] }], null, { fetch: async () => ({ sequence: [{ variables: { out: { go: 5 } } }, { stop: 'done', response_variable: 'out' }] }) }), rv = back.log.filter((x) => x.kind === 'call').pop();
    check('0.39.0b16 ... what a script of yours answers is', !!rv && !!rv.vars && !!rv.vars.r && rv.vars.r.go === 5 && back.unanswered.size === 0, rv && rv.vars);
  }
})();
