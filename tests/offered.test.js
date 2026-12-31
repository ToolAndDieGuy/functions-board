// What the sandbox offers to be done is what Home Assistant starts on (0.39.0b16). Whether a trigger fires is Home Assistant's to say, on the bench; but
// what could be done to start it (the choices beside a thing, a button, a message; what Explore tries; when a time comes next) the board reads from
// the config itself. So each kind it reads is a claim here: of what it offers, something starts the automation, once Home Assistant is asked.
'use strict';
const L = require('./lib/board-lib.js');
const { check } = require('./lib/check.js');
const { benched, haHas } = require('./lib/bench.js');
const J = JSON.stringify, T0 = Date.parse('2026-01-12T17:00:00Z'), A = 'automation.a', iso = (t) => new Date(t).toISOString();
const S = (state, attributes = {}, now = T0) => ({ state: String(state), attributes, last_changed: iso(now - 36e5), last_updated: iso(now - 36e5) });
const make = (triggers, states, more) => new L.Sandbox(benched(Object.assign({ states, items: [{ id: A, cfg: { triggers, actions: [{ delay: 1 }] } }], now: T0, tz: 'America/New_York', resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition' }, more)));
const began = (e) => e.log.filter((x) => x.kind === 'trigger' && x.key === A);
// each thing offered, done by itself in a scenario of its own → those that start it
async function answers(triggers, states, more, own = []) {
  const e = make(triggers, states, more); await e.start();
  const tries = L.sbxTries(e.inputs()).map((x) => x.step).filter((s) => s.op !== 'advance').concat(own);
  return Promise.all(tries.map(async (s) => { const x = make(triggers, states, more); await x.start(); await L.sbxDoStep(x, s); await x.settle(); return began(x).length ? s : null; })).then((l) => ({ hit: l.filter(Boolean), of: tries }));
}
const light = { 'light.a': S('off', { supported_color_modes: ['brightness'], color_mode: null, brightness: null }) }, lit = { 'light.a': S('on', { supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 90 }) };
const REG = 'a'.repeat(32);  // (an entity's own id in the registry)
const dev = (more) => Object.assign({ trigger: 'device', device_id: 'rm', domain: 'mqtt', type: 'button_short_press', subtype: 'on' }, more);
const defs = [{ device_id: 'rm', type: 'button_short_press', subtype: 'on', discovery_id: 'rm on', topic: 'fb/rm', payload: 'on_single', value_template: '' }, { device_id: 'rm', type: 'button_short_press', subtype: 'off', discovery_id: 'rm off', topic: 'fb/rm/off', payload: 'off_single', value_template: '' }];
(async () => {
  const CASES = [
    ['a person coming home', [{ trigger: 'zone', entity_id: 'person.a', zone: 'zone.home', event: 'enter' }], { 'person.a': S('not_home', { in_zones: [] }), 'zone.home': S('0', { friendly_name: 'My house', latitude: 40.7, longitude: -74, radius: 100 }) }, {}, (s) => s.id === 'person.a' && s.state === 'home'],
    ['a device\'s own trigger, its entity named by the registry', [{ trigger: 'device', domain: 'light', type: 'turned_on', device_id: 'd', entity_id: REG }], light, { entityOf: (x) => (x === REG ? 'light.a' : null) }, (s) => s.id === 'light.a' && s.state === 'on'],
    ['a message, its topic and payload under options', [{ trigger: 'mqtt', options: { topic: 'fb/x', payload: 'go' } }], {}, {}, (s) => s.op === 'mqtt' && s.topic === 'fb/x' && s.payload === 'go'],
    ['a light\'s brightness, in percent', [{ trigger: 'light.brightness_crossed_threshold', target: { entity_id: 'light.a' }, options: { threshold: { type: 'above', value: { number: 80 } } } }], lit, {}, (s) => s.id === 'light.a' && s.attrs && s.attrs.brightness > 204],
  ];
  if (haHas('sun/trigger.py', 'elevation_crossed_threshold')) CASES.push(['how high the sun is', [{ trigger: 'sun.elevation_crossed_threshold', options: { threshold: { type: 'above', value: { number: 40 } } } }], { 'sun.sun': S('above_horizon', { elevation: 10, azimuth: 180 }) }, {}, (s) => s.id === 'sun.sun' && s.attrs && s.attrs.elevation > 40]);
  for (const [name, t, states, more, want] of CASES) { const r = await answers(t, states, more); check('0.39.0b16 offered: ' + name + ': what starts it is among what can be done', r.hit.some(want), r); }

  // a device's button that is a message on MQTT: the message is among what can be sent, whichever way Home Assistant finds it
  for (const [name, t, topic] of [['by its type', dev(), 'fb/rm'], ['by its discovery id, its name since changed', dev({ subtype: 'off_was', discovery_id: 'rm off' }), 'fb/rm/off']]) {
    const e = make([t], {}, { devMqtt: defs }), [m] = e._trigs(e.items.get(A)), r = await answers([t], {}, { devMqtt: defs }, m.topic ? [{ op: 'mqtt', topic: m.topic, payload: L.sbxPayloadFor(m) }] : []);
    check('0.39.0b16 offered: a remote\'s button found ' + name + ': pressing it starts it, and so does the message it sends', m.topic === topic && ['press', 'mqtt'].every((op) => r.hit.some((s) => s.op === op)), [m, r]);
  }
  // (Unreleased) a message read out of JSON by a value_template, as Zigbee2MQTT's buttons are: Explore passed over every one with a payload. The
  // message each is said to wait for is among what can be done, and is the one Home Assistant starts on, for the trigger and the device's button alike
  {
    const ACT = '{"action":"down_double"}', READS = [["{{ value_json.action }}", 'down_double', ACT], ["{{ value_json.action | default('') }}", 'down_double', ACT], ["{{- value_json['action']|d('none', true)|string -}}", 'down_double', ACT],
      ["{{ value_json.get('action', '') | lower | trim }}", 'down_double', ACT], ['{{ value_json.a["b c"].d | int(0) }}', '12', '{"a":{"b c":{"d":"12"}}}'], ['{{ value | upper }}', 'ON', 'ON'], [undefined, 'go', 'go']];
    for (const [value_template, payload, says] of READS) {
      const t = { trigger: 'mqtt', topic: 'fb/sw', payload, ...(value_template && { value_template }) }, r = await answers([t], {}, {}), said = L.sbxPayloadFor(t);
      check('offered: a message read by ' + (value_template || 'nothing') + ' is among what can be done, and starts it', said === says && r.hit.some((s) => s.op === 'mqtt' && s.payload === says), [said, r]);
    }
    const d = [{ device_id: 'rm', type: 'button_short_press', subtype: 'on', discovery_id: 'rm on', topic: 'fb/rm', payload: 'on_single', value_template: "{{ value_json.action | default('') }}" }], e = make([dev()], {}, { devMqtt: d });
    await e.start(); await L.sbxDoStep(e, { op: 'press', key: e.inputs().presses[0].key }); await e.settle();
    const sent = e.log.filter((x) => x.kind === 'mqtt').map((x) => x.payload);
    check('offered: a device\'s button sends that same message, and starts it', began(e).length === 1 && J(sent) === J(['{"action":"on_single"}']) && !e.log.some((x) => x.code === 'press_as_is'), [sent, e.log]);
    const CANT = [["{{ 'on' if value_json.n > 3 else 'off' }}", 'on'], ['{{ value_json.a | lower }}', 'ON'], ['{{ value_json.a | tojson }}', 'x'], ['{{ value_json }}', 'x'], ["{{ value_json.a | default('x', true) }}", ''], ['{{ value_json.a }}!', 'x']];
    const guessed = CANT.filter(([value_template, payload]) => { const t = { trigger: 'mqtt', topic: 'fb/sw', payload, value_template }; return L.sbxPayloadFor(t) !== null || make([t], {}).inputs().mqtt.length; });
    check('offered: a message only its template knows is not guessed at', guessed.length === 0, guessed);
  }
  // one a later Home Assistant brought is no such trigger on an older one
  {
    const t = [{ trigger: 'button.held', target: { entity_id: 'event.b' } }], st = { 'event.b': S('unknown', { device_class: 'button', event_types: ['long_press'] }) }, has = (v) => make(t, st, { haVersion: v }).inputs().ents.some((x) => x.id === 'event.b');
    check('0.39.0b16 offered: a trigger of 2026.12 isn\'t read as one on 2026.11', has('2026.12.1') && !has('2026.11.3'));
  }

  // when a time comes next is when Home Assistant starts on it: on an ordinary day, and over the hours the clocks skip and go through twice
  {
    const at = (s) => Date.parse(s), DAYS = [['an ordinary day', at('2026-01-12T17:00:00Z'), '13:30:00'], ['tomorrow\'s', at('2026-01-12T19:00:00Z'), '13:30:00'], ['before the hour that is skipped', at('2026-03-08T05:30:00Z'), '03:30:00'],
      ['before the hour that comes twice', at('2026-11-01T04:30:00Z'), '01:30:00'], ['between the two', at('2026-11-01T05:40:00Z'), '01:30:00'], ['after both', at('2026-11-01T06:40:00Z'), '01:30:00']], off = [];
    for (const [name, now, hms] of DAYS) {
      const e = make([{ trigger: 'time', at: hms }], { 'light.a': S('off', {}, now) }, { now }); await e.start();
      const says = e._timeAt(hms, now); await e.advance(26 * 36e5); await e.settle();
      const t = (began(e)[0] || {}).t; if (Math.abs(t - says) > 1500 || !says) off.push([name, iso(says || 0), t && iso(t)]);
    }
    check('0.39.0b16 offered: when a time comes next is when Home Assistant starts on it, on the nights the clocks change too', off.length === 0, off);
  }
  // which changes a state trigger answers (what the past days show beside a step goes by it) is Home Assistant's own answer
  {
    const V = ['a', 'b', 'c'], T = [{}, { to: 'b' }, { from: 'a' }, { from: 'a', to: ['b', 'c'] }, { not_from: 'a' }, { not_from: ['a', 'b'], to: 'c' }, { not_to: 'b' }, { from: 'c', not_to: ['a'] }], off = [];
    await Promise.all(T.flatMap((t) => V.flatMap((from) => V.filter((to) => to !== from).map(async (to) => {
      const x = make([Object.assign({ trigger: 'state', entity_id: 'sensor.m' }, t)], { 'sensor.m': S(from) }); await x.start(); await x.userSet('sensor.m', to); await x.settle();
      if (!!began(x).length !== L.stateAnswers(t, from, to)) off.push([t, from, to]);
    }))));
    check('0.39.0b16 offered: which changes a state trigger answers is as Home Assistant has it', off.length === 0, off);
  }
  // a device trigger is the button pressed only with every setting its own; and a Z-Wave value is named as its device names it
  {
    const held = { trigger: 'device', domain: 'zwave_js', device_id: 'kp', type: 'event.value_notification.central_scene', value: 2 };
    check('0.39.0b16 offered: a button held isn\'t the button pressed; one that asks for no value is either', L.sbxPressHits(held, Object.assign({}, held, { value: '2' })) && !L.sbxPressHits(held, Object.assign({}, held, { value: 0 })) && L.sbxPressHits(Object.assign({}, held, { value: undefined }), held) === false);
    check('0.39.0b16 offered: a Z-Wave value that is true is the one its device names 1', L.sbxZwLabel({ states: [[0, 'Closed'], [1, 'Open']] }, true) === 'Open' && L.sbxZwLabel({ states: [[0, 'Closed']] }, 7) === 7);
  }
})();
