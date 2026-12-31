// The reference home: one invented household, large and awkward on purpose, made by this file every time the same way.
// It is the board's final stress test: every kind of trigger, condition and action Home Assistant has, every kind of helper,
// functions that share settings and scripts, a function far too big for a page, and faults put in on purpose. Nothing in it is
// anyone's home: every name is made up here. refHome(o) → { pkg: a Home Assistant package (plain data: written out as JSON,
// which is YAML), functions: [{ name, items: [[domain, unique id]] }], counts, uses: { triggers, conditions, actions } }.
// o.rooms: how many rooms the lighting has (12); o.bench: whether the trigger bench is there (true).
const ETRIG = (() => {
  // the triggers Home Assistant gives each kind of entity ("light.turned_on"), as the sandbox's own table has them
  const fs = require('fs'), path = require('path');
  const s = fs.readFileSync(path.join(__dirname, '../../custom_components/functions_board/frontend/lib/sandbox/devices.js'), 'utf8');
  const m = /\/\* SBX_ETRIG:start \*\/(\{[\s\S]*?\})\/\* SBX_ETRIG:end \*\//.exec(s);
  return m ? JSON.parse(m[1]) : {};
})();

const BENCH = (() => { try { return require('./bench.json'); } catch (e) { return {}; } })();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const tgt = (entity_id) => ({ entity_id });
const act = (action, entity_id, data) => Object.assign({ action }, entity_id ? { target: tgt(entity_id) } : {}, data ? { data } : {});
const st = (entity_id, more) => Object.assign({ trigger: 'state', entity_id }, more);
const is = (entity_id, state, more) => Object.assign({ condition: 'state', entity_id, state }, more);

function refHome(o = {}) {
  const rooms = o.rooms == null ? 12 : o.rooms, bench = o.bench !== false;
  const pkg = { input_boolean: {}, input_number: {}, input_select: {}, input_text: {}, input_datetime: {}, input_button: {}, counter: {}, timer: {}, schedule: {},
    template: [], automation: [], script: {}, scene: [], group: {}, zone: [], sensor: [], binary_sensor: [], light: [], climate: [], alarm_control_panel: [], utility_meter: {} };
  const tpl = { light: [], switch: [], cover: [], fan: [], lock: [], binary_sensor: [], sensor: [], button: [] };
  const fns = new Map();
  let fn = null;
  const into = (name) => { fn = name; if (!fns.has(name)) fns.set(name, []); };
  const own = (domain, uid) => { fns.get(fn).push([domain, uid]); };

  /* ---------- helpers */
  const flag = (key, name, icon) => { pkg.input_boolean['ref_' + key] = Object.assign({ name: 'Ref ' + name }, icon ? { icon } : {}); own('input_boolean', 'ref_' + key); return 'input_boolean.ref_' + key; };
  const num = (key, name, min, max, initial, unit, step = 1) => { pkg.input_number['ref_' + key] = Object.assign({ name: 'Ref ' + name, min, max, step, initial, mode: 'box' }, unit ? { unit_of_measurement: unit } : {}); own('input_number', 'ref_' + key); return 'input_number.ref_' + key; };
  const pick = (key, name, options) => { pkg.input_select['ref_' + key] = { name: 'Ref ' + name, options, initial: options[0] }; own('input_select', 'ref_' + key); return 'input_select.ref_' + key; };
  const text = (key, name) => { pkg.input_text['ref_' + key] = { name: 'Ref ' + name, max: 200 }; own('input_text', 'ref_' + key); return 'input_text.ref_' + key; };
  const clock = (key, name, initial) => { pkg.input_datetime['ref_' + key] = { name: 'Ref ' + name, has_time: true, has_date: false, initial }; own('input_datetime', 'ref_' + key); return 'input_datetime.ref_' + key; };
  const button = (key, name) => { pkg.input_button['ref_' + key] = { name: 'Ref ' + name }; own('input_button', 'ref_' + key); return 'input_button.ref_' + key; };
  const count = (key, name, more) => { pkg.counter['ref_' + key] = Object.assign({ name: 'Ref ' + name, initial: 0, step: 1 }, more); own('counter', 'ref_' + key); return 'counter.ref_' + key; };
  const timer = (key, name, duration) => { pkg.timer['ref_' + key] = { name: 'Ref ' + name, duration }; own('timer', 'ref_' + key); return 'timer.ref_' + key; };
  const sched = (key, name, days) => { pkg.schedule['ref_' + key] = Object.assign({ name: 'Ref ' + name }, days); own('schedule', 'ref_' + key); return 'schedule.ref_' + key; };

  /* ---------- devices: template entities over helpers, so every one can be commanded and read with no hardware */
  const back = (key) => { pkg.input_boolean['ref_' + key + '_on'] = { name: 'Ref ' + key.replace(/_/g, ' ') + ' (state)' }; return 'input_boolean.ref_' + key + '_on'; };
  const onoff = (b) => ({ on: [act('input_boolean.turn_on', b)], off: [act('input_boolean.turn_off', b)] });
  const isOn = (b) => `{{ is_state('${b}', 'on') }}`;
  const light = (name) => { const k = slug(name), b = back(k), lv = 'input_number.ref_' + k + '_level', x = onoff(b);
    pkg.input_number['ref_' + k + '_level'] = { name: 'Ref ' + name + ' (level)', min: 0, max: 255, step: 1, initial: 255, mode: 'box' };
    tpl.light.push({ name: 'Ref ' + name, unique_id: 'ref_' + k, state: isOn(b), level: `{{ states('${lv}') | int(255) }}`, turn_on: x.on, turn_off: x.off, set_level: [act('input_number.set_value', lv, { value: '{{ brightness }}' }), ...x.on] });
    own('light', 'ref_' + k); return 'light.ref_' + k; };
  const sw = (name, icon) => { const k = slug(name), b = back(k), x = onoff(b); tpl.switch.push(Object.assign({ name: 'Ref ' + name, unique_id: 'ref_' + k, state: isOn(b), turn_on: x.on, turn_off: x.off }, icon ? { icon } : {})); own('switch', 'ref_' + k); return 'switch.ref_' + k; };
  const cover = (name, device_class) => { const k = slug(name), b = back(k), x = onoff(b); tpl.cover.push({ name: 'Ref ' + name, unique_id: 'ref_' + k, device_class, state: `{{ 'open' if is_state('${b}', 'on') else 'closed' }}`, open_cover: x.on, close_cover: x.off }); own('cover', 'ref_' + k); return 'cover.ref_' + k; };
  const fan = (name) => { const k = slug(name), b = back(k), x = onoff(b); tpl.fan.push({ name: 'Ref ' + name, unique_id: 'ref_' + k, state: isOn(b), turn_on: x.on, turn_off: x.off }); own('fan', 'ref_' + k); return 'fan.ref_' + k; };
  const lock = (name) => { const k = slug(name), b = back(k), x = onoff(b); tpl.lock.push({ name: 'Ref ' + name, unique_id: 'ref_' + k, state: isOn(b), lock: x.on, unlock: x.off }); own('lock', 'ref_' + k); return 'lock.ref_' + k; };
  const bin = (name, device_class) => { const k = slug(name), b = back(k); tpl.binary_sensor.push({ name: 'Ref ' + name, unique_id: 'ref_' + k, device_class, state: isOn(b) }); own('binary_sensor', 'ref_' + k); return 'binary_sensor.ref_' + k; };
  const meter = (name, unit, device_class, initial, min = -50, max = 100000) => { const k = slug(name);
    pkg.input_number['ref_' + k + '_value'] = { name: 'Ref ' + name + ' (value)', min, max, step: 0.1, initial, mode: 'box' };
    tpl.sensor.push(Object.assign({ name: 'Ref ' + name, unique_id: 'ref_' + k, state: `{{ states('input_number.ref_${k}_value') }}`, state_class: 'measurement' }, unit ? { unit_of_measurement: unit } : {}, device_class ? { device_class } : {}));
    own('sensor', 'ref_' + k); return 'sensor.ref_' + k; };

  /* ---------- automations, scripts, scenes */
  const uses = { triggers: new Set(), conditions: new Set(), actions: new Set() };
  const note = (cfg) => {
    const walk = (x, role) => {
      if (Array.isArray(x)) { x.forEach((y) => walk(y, role)); return; }
      if (!x || typeof x !== 'object') return;
      if (role === 'trigger' && x.trigger) uses.triggers.add(x.trigger);
      if (role === 'condition' && x.condition) uses.conditions.add(x.condition);
      if (role === 'action') {
        ['delay', 'wait_template', 'wait_for_trigger', 'event', 'choose', 'if', 'repeat', 'parallel', 'sequence', 'variables', 'stop', 'set_conversation_response', 'scene', 'condition'].forEach((k) => { if (k in x) uses.actions.add(k); });
        if (x.action) uses.actions.add('action');
        if (x.response_variable) uses.actions.add('response_variable');
        if (x.continue_on_error) uses.actions.add('continue_on_error');
        if (x.enabled === false) uses.actions.add('enabled: false');
        if (x.repeat) Object.keys(x.repeat).filter((k) => k !== 'sequence').forEach((k) => uses.actions.add('repeat.' + k));
        if (x.wait_for_trigger) walk(x.wait_for_trigger, 'trigger');
        if ('condition' in x) walk(x, 'condition');
      }
      ['conditions', 'if', 'while', 'until'].forEach((k) => { if (x[k] && role !== 'trigger') walk(x[k], 'condition'); });
      ['then', 'else', 'sequence', 'default', 'parallel', 'actions'].forEach((k) => { if (x[k]) walk(x[k], 'action'); });
      if (x.choose) [].concat(x.choose).forEach((c) => { walk(c.conditions, 'condition'); walk(c.sequence, 'action'); });
      if (x.repeat) { walk(x.repeat.sequence, 'action'); walk(x.repeat.while, 'condition'); walk(x.repeat.until, 'condition'); }
    };
    walk(cfg.triggers, 'trigger'); walk(cfg.conditions, 'condition'); walk(cfg.actions || cfg.sequence, 'action');
    if (cfg.mode) uses.actions.add('mode: ' + cfg.mode);
    if (cfg.use_blueprint) uses.actions.add('use_blueprint');
  };
  const auto = (name, cfg) => { const id = 'ref_' + slug(fn) + '_' + slug(name); const c = Object.assign({ id, alias: `Ref ${fn}: ${name}`, description: '' }, cfg.use_blueprint ? {} : { mode: 'single' }, cfg); note(c); pkg.automation.push(c); own('automation', id); return id; };
  const script = (key, name, cfg) => { const c = Object.assign({ alias: 'Ref ' + name, mode: 'single' }, cfg); note(c); pkg.script['ref_' + key] = c; own('script', 'ref_' + key); return 'script.ref_' + key; };
  const scene = (key, name, entities) => { pkg.scene.push({ id: 'ref_' + key, name: 'Ref ' + name, entities }); own('scene', 'ref_' + key); return 'scene.ref_' + slug(name); };

  /* ================= shared settings: what several functions go by ================= */
  into('Shared settings');
  const VAC = flag('vacation', 'Vacation', 'mdi:airplane'), AWAY = flag('away', 'Away', 'mdi:home-export-outline'), GUEST = flag('guests', 'Guests staying', 'mdi:account-multiple');
  const SEASON = pick('season', 'Season', ['winter', 'spring', 'summer', 'autumn']);
  const QUIET_FROM = clock('quiet_from', 'Quiet hours from', '22:00:00'), QUIET_TO = clock('quiet_to', 'Quiet hours to', '07:00:00');
  const NOTE = text('last_note', 'Last note');
  auto('season by the calendar', { triggers: [{ trigger: 'time', at: '00:05:00' }, { trigger: 'homeassistant', event: 'start' }],
    actions: [{ variables: { m: '{{ now().month }}' } }, act('input_select.select_option', SEASON, { option: "{{ 'winter' if m in [12, 1, 2] else 'spring' if m in [3, 4, 5] else 'summer' if m in [6, 7, 8] else 'autumn' }}" })] });
  auto('vacation ends guests', { triggers: [st(VAC, { to: 'on' })], conditions: [is(GUEST, 'on')], actions: [act('input_boolean.turn_off', GUEST)] });

  /* ================= notifications: one script everything says things through ================= */
  into('Notifications');
  const SENT = count('notes_sent', 'Notes sent');
  const NOTIFY = script('notify', 'notify the household', { mode: 'queued', max: 10, fields: { title: { description: 'What it is about', example: 'Garage' }, message: { description: 'What to say', example: 'The door is open' }, level: { description: 'quiet, normal or loud', example: 'normal' } },
    sequence: [
      { variables: { loud: "{{ level | default('normal') == 'loud' }}" } },
      { if: [{ condition: 'or', conditions: [{ condition: 'template', value_template: '{{ loud }}' }, { condition: 'not', conditions: [{ condition: 'time', after: QUIET_FROM, before: QUIET_TO }] }] }],
        then: [act('persistent_notification.create', null, { title: "{{ title | default('Home') }}", message: '{{ message }}', notification_id: "ref_{{ title | default('home') | slugify }}" }), act('counter.increment', SENT), act('input_text.set_value', NOTE, { value: '{{ message | truncate(190) }}' })],
        else: [act('input_text.set_value', NOTE, { value: 'held for the morning: {{ message | truncate(160) }}' })] },
    ] });
  script('notify_twice', 'say it until it is read', { mode: 'restart', fields: { message: { description: 'What to say' } },
    sequence: [{ repeat: { count: 2, sequence: [act(NOTIFY, null, { title: 'Again', message: '{{ message }}', level: 'normal' }), { delay: { minutes: 10 } }] } }] });
  auto('morning catch-up', { triggers: [{ trigger: 'time', at: QUIET_TO }], conditions: [{ condition: 'template', value_template: `{{ states('${NOTE}').startswith('held') }}` }],
    actions: [act(NOTIFY, null, { title: 'Overnight', message: `{{ states('${NOTE}') }}`, level: 'normal' })] });
  auto('a note was dismissed', { triggers: [{ trigger: 'persistent_notification', update_type: ['removed'] }], actions: [act('counter.decrement', SENT)], mode: 'queued' });
  const say = (title, message, level = 'normal') => act(NOTIFY, null, { title, message, level });

  /* ================= presence: who is home, which sets Away for everything else ================= */
  into('Presence');
  pkg.zone.push({ name: 'Ref work', latitude: 42.61, longitude: -85.31, radius: 200, icon: 'mdi:briefcase' });
  const P1 = flag('alex_home', 'Alex is home'), P2 = flag('sam_home', 'Sam is home');
  const ANY = bin('anyone home', 'occupancy');
  pkg.input_boolean.ref_anyone_home_on = { name: 'Ref anyone home (state)' };
  auto('someone is home', { mode: 'restart', triggers: [st([P1, P2, GUEST], { to: 'on' })], actions: [act('input_boolean.turn_on', 'input_boolean.ref_anyone_home_on'), act('input_boolean.turn_off', AWAY)] });
  auto('everyone left', { triggers: [{ trigger: 'template', value_template: `{{ is_state('${P1}', 'off') and is_state('${P2}', 'off') and is_state('${GUEST}', 'off') }}`, for: { minutes: 10 } }],
    actions: [act('input_boolean.turn_off', 'input_boolean.ref_anyone_home_on'), act('input_boolean.turn_on', AWAY), say('Presence', 'Everyone has left.', 'quiet')] });
  auto('at work', { triggers: [{ trigger: 'zone', entity_id: 'person.ref_alex', zone: 'zone.ref_work', event: 'enter' }], conditions: [{ condition: 'zone', entity_id: 'person.ref_alex', zone: 'zone.ref_work' }], actions: [act('input_boolean.turn_off', P1)] });
  auto('left work', { triggers: [{ trigger: 'zone', entity_id: 'person.ref_alex', zone: 'zone.ref_work', event: 'leave' }], conditions: [{ condition: 'time', weekday: ['mon', 'tue', 'wed', 'thu', 'fri'] }], actions: [say('Presence', 'Alex is on the way home.', 'quiet')] });
  auto('long away is a vacation', { triggers: [st(AWAY, { to: 'on', for: { hours: 36 } })], conditions: [is(VAC, 'off')], actions: [act('input_boolean.turn_on', VAC)] });

  /* ================= chicken coop ================= */
  into('Chicken coop');
  const COOP = light('coop light'), DOOR = cover('coop door', 'door'), WATER = sw('coop water heater', 'mdi:water-thermometer');
  const COOP_T = meter('coop temperature', '°C', 'temperature', 8), EGGS = count('eggs', 'Eggs today'), EGG = button('egg', 'Collected an egg');
  const UP = clock('coop_light_at', 'Coop light at', '05:30:00'), MANUAL = flag('coop_manual', 'Coop light by hand'), HOLD = timer('coop_hold', 'Coop light hold', '02:00:00');
  auto('morning light', { triggers: [{ trigger: 'time', at: UP }], conditions: [is(VAC, 'off'), is(MANUAL, 'off'), { condition: 'sun', before: 'sunrise' }], actions: [act('light.turn_on', COOP, { brightness_pct: 60 })] });
  auto('evening light off', { triggers: [{ trigger: 'time', at: '20:00:00' }], conditions: [is(MANUAL, 'off')], actions: [act('light.turn_off', COOP)] });
  auto('door opens at sunrise', { triggers: [{ trigger: 'sun', event: 'sunrise', offset: '00:15:00' }], conditions: [{ condition: 'numeric_state', entity_id: COOP_T, above: -15 }], actions: [act('cover.open_cover', DOOR)] });
  auto('door closes after sunset', { triggers: [{ trigger: 'sun', event: 'sunset', offset: '00:30:00' }], actions: [act('cover.close_cover', DOOR), { wait_template: `{{ is_state('${DOOR}', 'closed') }}`, timeout: { minutes: 2 }, continue_on_timeout: true },
    { if: [{ condition: 'template', value_template: '{{ not wait.completed }}' }], then: [say('Coop', 'The door did not close.', 'loud')] }] });
  auto('water heater in the cold', { mode: 'restart', triggers: [{ trigger: 'numeric_state', entity_id: COOP_T, below: 1, for: { minutes: 5 } }, { trigger: 'numeric_state', entity_id: COOP_T, above: 4, for: { minutes: 5 }, id: 'warm' }],
    actions: [{ choose: [{ conditions: [{ condition: 'trigger', id: 'warm' }], sequence: [act('switch.turn_off', WATER)] }], default: [act('switch.turn_on', WATER)] }] });
  auto('light by hand holds', { mode: 'restart', triggers: [st(MANUAL, { to: 'on' })], actions: [act('timer.start', HOLD), act('light.turn_on', COOP)] });
  auto('hold is over', { triggers: [{ trigger: 'event', event_type: 'timer.finished', event_data: { entity_id: HOLD } }], actions: [act('input_boolean.turn_off', MANUAL), act('light.turn_off', COOP)] });
  auto('an egg', { mode: 'queued', triggers: [st(EGG)], actions: [act('counter.increment', EGGS)] });
  auto('eggs start over', { triggers: [{ trigger: 'time', at: '00:00:00' }], actions: [act('counter.reset', EGGS)] });

  /* ================= garage ================= */
  into('Garage');
  const GAR = cover('garage door', 'garage'), BEAM = bin('garage beam', 'safety'), GTIMER = timer('garage_open', 'Garage open', '00:10:00'), AUTOCLOSE = flag('garage_auto_close', 'Garage closes by itself');
  const CLOSE = script('garage_close', 'close the garage', { mode: 'single', fields: { why: { description: 'Why it is closed', example: 'left open' } },
    sequence: [{ condition: 'state', entity_id: BEAM, state: 'off' }, act('cover.close_cover', GAR), { wait_for_trigger: [st(GAR, { to: 'closed' })], timeout: { seconds: 45 }, continue_on_timeout: false }, say('Garage', "Closed: {{ why | default('asked') }}.", 'quiet')] });
  auto('opened starts the timer', { mode: 'restart', triggers: [st(GAR, { to: 'open' })], actions: [act('timer.start', GTIMER)] });
  auto('closed stops the timer', { triggers: [st(GAR, { to: 'closed' })], actions: [act('timer.cancel', GTIMER)] });
  auto('left open', { triggers: [{ trigger: 'event', event_type: 'timer.finished', event_data: { entity_id: GTIMER } }], conditions: [is(GAR, 'open')],
    actions: [{ if: [is(AUTOCLOSE, 'on')], then: [act(CLOSE, null, { why: 'left open' })], else: [say('Garage', 'The door has been open for ten minutes.')] }] });
  auto('closes when everyone leaves', { triggers: [st(AWAY, { to: 'on' })], conditions: [is(GAR, 'open')], actions: [act(CLOSE, null, { why: 'nobody home' })] });
  auto('blocked while closing', { triggers: [st(BEAM, { to: 'on' })], conditions: [{ condition: 'state', entity_id: GAR, state: 'closing' }], actions: [act('cover.stop_cover', GAR), say('Garage', 'Something is in the doorway.', 'loud')] });
  auto('answer from the phone', { triggers: [{ trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'REF_CLOSE_GARAGE' } }], actions: [act(CLOSE, null, { why: 'asked from a phone' })] });

  /* ================= irrigation ================= */
  into('Irrigation');
  const ZONES = ['beds', 'lawn', 'orchard'].map((z) => sw('valve ' + z, 'mdi:sprinkler'));
  const MOIST = meter('soil moisture', '%', 'moisture', 35, 0, 100), RAIN = bin('rain', 'moisture'), WSCHED = sched('watering', 'Watering days', { monday: [{ from: '06:00:00', to: '06:45:00' }], thursday: [{ from: '06:00:00', to: '06:45:00' }], saturday: [{ from: '06:30:00', to: '07:00:00' }] });
  const MINS = num('water_minutes', 'Minutes a zone', 1, 60, 12, 'min'), WUSED = count('waterings', 'Waterings this season');
  auto('water on its days', { mode: 'single', triggers: [st(WSCHED, { to: 'on' })],
    conditions: [{ condition: 'numeric_state', entity_id: MOIST, below: 45 }, is(RAIN, 'off'), is(SEASON, ['spring', 'summer', 'autumn']), { condition: 'template', value_template: `{{ states('${MOIST}') not in ['unknown', 'unavailable'] }}` }],
    actions: [{ repeat: { for_each: ZONES, sequence: [act('switch.turn_on', '{{ repeat.item }}'), { delay: { minutes: `{{ states('${MINS}') | int(10) }}` } }, act('switch.turn_off', '{{ repeat.item }}')] } }, act('counter.increment', WUSED)] });
  auto('rain stops it', { triggers: [st(RAIN, { to: 'on' })], actions: [act('switch.turn_off', ZONES), act('automation.turn_off', 'automation.ref_irrigation_water_on_its_days', { stop_actions: true }), { delay: { seconds: 5 } }, act('automation.turn_on', 'automation.ref_irrigation_water_on_its_days')] });
  auto('never two at once', { mode: 'queued', triggers: [st(ZONES, { to: 'on' })], actions: [{ variables: { others: `{{ ${JSON.stringify(ZONES)} | reject('eq', trigger.entity_id) | list }}` } }, act('switch.turn_off', '{{ others }}')] });
  auto('too dry', { triggers: [{ trigger: 'numeric_state', entity_id: MOIST, below: 15, for: { hours: 6 } }], conditions: [is(VAC, 'off')], actions: [say('Garden', 'The soil has been very dry for six hours.')] });
  auto('season over', { triggers: [st(SEASON, { to: 'winter' })], actions: [act('switch.turn_off', ZONES), act('counter.reset', WUSED)] });

  /* ================= climate ================= */
  into('Climate');
  const IN_T = meter('inside temperature', '°C', 'temperature', 20), OUT_T = meter('outside temperature', '°C', 'temperature', 5), HEATER = sw('heater'), COOLER = sw('cooler'), WINDOW = bin('window', 'window'), CFAN = fan('ceiling fan');
  pkg.climate.push({ platform: 'generic_thermostat', name: 'Ref house', unique_id: 'ref_house', heater: HEATER, target_sensor: IN_T, min_temp: 5, max_temp: 30, target_temp: 20, cold_tolerance: 0.5, hot_tolerance: 0.5, away_temp: 15 });
  own('climate', 'ref_house');
  const HOUSE = 'climate.ref_house', COMFORT = num('comfort', 'Comfort temperature', 15, 26, 20.5, '°C', 0.5), MODE = pick('heating_mode', 'Heating', ['auto', 'eco', 'off']);
  pkg.binary_sensor.push({ platform: 'threshold', name: 'Ref it is cold out', entity_id: OUT_T, lower: 2, hysteresis: 0.5 }, { platform: 'trend', sensors: { ref_warming_up: { entity_id: IN_T, friendly_name: 'Ref warming up', sample_duration: 1800, max_samples: 10, min_gradient: 0.0005 } } },
    { platform: 'tod', name: 'Ref night', after: '22:00', before: '06:00' });
  pkg.sensor.push({ platform: 'min_max', name: 'Ref temperature spread', type: 'range', entity_ids: [IN_T, OUT_T] }, { platform: 'statistics', name: 'Ref inside mean', entity_id: IN_T, state_characteristic: 'mean', max_age: { hours: 6 } });
  auto('setback when away', { triggers: [st(AWAY)], actions: [{ choose: [{ conditions: [is(AWAY, 'on')], sequence: [act('climate.set_preset_mode', HOUSE, { preset_mode: 'away' })] }], default: [act('climate.set_preset_mode', HOUSE, { preset_mode: 'none' }), act('climate.set_temperature', HOUSE, { temperature: `{{ states('${COMFORT}') | float(20) }}` })] }] });
  auto('comfort changed', { mode: 'restart', triggers: [st(COMFORT)], conditions: [is(AWAY, 'off'), { condition: 'not', conditions: [is(MODE, 'off')] }], actions: [act('climate.set_temperature', HOUSE, { temperature: '{{ trigger.to_state.state | float(20) }}' })] });
  auto('mode chosen', { triggers: [st(MODE)], actions: [{ choose: [{ conditions: [is(MODE, 'off')], sequence: [act('climate.set_hvac_mode', HOUSE, { hvac_mode: 'off' })] }, { conditions: [is(MODE, 'eco')], sequence: [act('climate.set_hvac_mode', HOUSE, { hvac_mode: 'heat' }), act('climate.set_temperature', HOUSE, { temperature: 17 })] }],
    default: [act('climate.set_hvac_mode', HOUSE, { hvac_mode: 'heat' })] }] });
  auto('window open pauses heat', { triggers: [st(WINDOW, { to: 'on', for: { minutes: 2 } })], conditions: [{ condition: 'state', entity_id: HOUSE, state: 'heat' }], actions: [act('climate.turn_off', HOUSE), { wait_for_trigger: [st(WINDOW, { to: 'off', for: { seconds: 30 } })], timeout: { hours: 3 } }, act('climate.turn_on', HOUSE)] });
  auto('never heat and cool', { triggers: [st(COOLER, { to: 'on' })], conditions: [is(HEATER, 'on')], actions: [act('switch.turn_off', COOLER), say('Climate', 'Cooling was asked for while heating.', 'quiet')] });
  auto('cooling in summer', { triggers: [{ trigger: 'numeric_state', entity_id: IN_T, above: 26, for: { minutes: 10 } }], conditions: [is(SEASON, 'summer'), is(HEATER, 'off'), is(WINDOW, 'off')], actions: [act('switch.turn_on', COOLER), act('fan.turn_on', CFAN)] });
  auto('cool enough', { triggers: [{ trigger: 'numeric_state', entity_id: IN_T, below: 24 }], conditions: [is(COOLER, 'on')], actions: [act('switch.turn_off', COOLER), act('fan.turn_off', CFAN)] });
  auto('a look every half hour', { triggers: [{ trigger: 'time_pattern', minutes: '/30' }], conditions: [{ condition: 'template', value_template: `{{ states('${IN_T}') in ['unknown', 'unavailable'] }}` }], actions: [say('Climate', 'The inside temperature is not being read.')] });
  auto('frost guard', { triggers: [st('binary_sensor.ref_it_is_cold_out', { to: 'on' })], conditions: [is(MODE, 'off')], actions: [act('input_select.select_option', MODE, { option: 'eco' })] });

  /* ================= security ================= */
  into('Security');
  pkg.alarm_control_panel.push({ platform: 'manual', name: 'Ref alarm', unique_id: 'ref_alarm', code_arm_required: false, arming_time: 30, delay_time: 20, trigger_time: 120 });
  own('alarm_control_panel', 'ref_alarm');
  const ALARM = 'alarm_control_panel.ref_alarm', SIREN = sw('siren', 'mdi:bullhorn'), FRONT = lock('front door'), FDOOR = bin('front door open', 'door'), HALL = bin('entry motion', 'motion'), PORCH = light('porch light');
  auto('arm when everyone leaves', { triggers: [st(AWAY, { to: 'on' })], conditions: [{ condition: 'state', entity_id: ALARM, state: 'disarmed' }], actions: [act('lock.lock', FRONT), act('alarm_control_panel.alarm_arm_away', ALARM)] });
  auto('disarm on arrival', { triggers: [st(AWAY, { to: 'off' })], actions: [act('alarm_control_panel.alarm_disarm', ALARM)] });
  auto('arm at night', { triggers: [st('binary_sensor.ref_night', { to: 'on' })], conditions: [is(AWAY, 'off'), is(GUEST, 'off')], actions: [act('alarm_control_panel.alarm_arm_night', ALARM), act('lock.lock', FRONT)] });
  auto('motion while armed', { triggers: [st([HALL, FDOOR], { to: 'on' })], conditions: [{ condition: 'state', entity_id: ALARM, state: ['armed_away', 'armed_night'] }], actions: [act('alarm_control_panel.alarm_trigger', ALARM)] });
  auto('alarm goes off', { triggers: [st(ALARM, { to: 'triggered' })], actions: [{ parallel: [act('switch.turn_on', SIREN), act('light.turn_on', PORCH, { brightness_pct: 100 }), say('Alarm', 'The alarm has gone off.', 'loud'), { event: 'ref_alarm_went_off', event_data: { at: '{{ now().isoformat() }}' } }] }] });
  auto('alarm quiet again', { triggers: [st(ALARM, { from: 'triggered' })], actions: [act('switch.turn_off', SIREN)] });
  auto('a tag at the door', { triggers: [{ trigger: 'tag', tag_id: 'ref-front-door' }], actions: [act('alarm_control_panel.alarm_disarm', ALARM), act('lock.unlock', FRONT)] });
  auto('door left unlocked', { triggers: [st(FRONT, { to: 'unlocked', for: { minutes: 15 } })], conditions: [is(FDOOR, 'off')], actions: [act('lock.lock', FRONT)] });
  auto('porch light for a visitor', { mode: 'restart', triggers: [st(FDOOR, { to: 'on' })], conditions: [{ condition: 'sun', after: 'sunset', after_offset: '-00:20:00' }], actions: [act('light.turn_on', PORCH), { delay: { minutes: 5 } }, act('light.turn_off', PORCH)] });

  /* ================= energy ================= */
  into('Energy');
  const PRICE = meter('power price', 'USD/kWh', null, 0.14, 0, 5), LOAD = meter('house load', 'W', 'power', 600, 0, 30000), CHARGER = sw('car charger', 'mdi:ev-station'), BOILER = sw('water boiler'), CHEAP = num('cheap_below', 'Cheap below', 0, 1, 0.1, 'USD/kWh', 0.01);
  pkg.sensor.push({ platform: 'integration', source: LOAD, name: 'Ref energy used', unit_prefix: 'k', round: 2, max_sub_interval: { minutes: 5 } }, { platform: 'derivative', source: LOAD, name: 'Ref load change', time_window: '00:05:00' });
  pkg.utility_meter.ref_energy_daily = { source: 'sensor.ref_energy_used', cycle: 'daily', name: 'Ref energy today' };
  auto('charge when it is cheap', { triggers: [{ trigger: 'numeric_state', entity_id: PRICE, below: CHEAP }], conditions: [is(AWAY, 'off'), { condition: 'numeric_state', entity_id: LOAD, below: 6000 }], actions: [act('switch.turn_on', CHARGER)] });
  auto('stop when it is dear', { triggers: [{ trigger: 'numeric_state', entity_id: PRICE, above: CHEAP, for: { minutes: 3 } }], actions: [act('switch.turn_off', [CHARGER, BOILER])] });
  auto('boiler at night', { triggers: [{ trigger: 'time', at: '02:00:00' }], conditions: [{ condition: 'template', value_template: `{{ states('${PRICE}') | float(1) < 0.2 }}` }], actions: [act('switch.turn_on', BOILER), { delay: { hours: 2 } }, act('switch.turn_off', BOILER)] });
  auto('too much at once', { mode: 'single', max_exceeded: 'silent', triggers: [{ trigger: 'numeric_state', entity_id: LOAD, above: 9000, for: { seconds: 30 } }], actions: [{ sequence: [act('switch.turn_off', CHARGER), { stop: 'The charger was shed.' }] }] });
  auto('price not known', { triggers: [st(PRICE, { to: ['unknown', 'unavailable'], for: { minutes: 30 } })], actions: [act('switch.turn_off', CHARGER), say('Energy', 'No power price for half an hour: charging stopped.')] });
  auto('after a restart', { triggers: [{ trigger: 'homeassistant', event: 'start' }], actions: [{ delay: { seconds: 20 } }, { if: [{ condition: 'numeric_state', entity_id: PRICE, above: CHEAP }], then: [act('switch.turn_off', CHARGER)] }] });
  auto('before shutting down', { triggers: [{ trigger: 'homeassistant', event: 'shutdown' }], actions: [act('switch.turn_off', BOILER)] });

  /* ================= water safety ================= */
  into('Water safety');
  const MAIN = sw('main valve', 'mdi:pipe-valve'), LEAKS = ['kitchen', 'bath', 'basement'].map((r) => bin('leak ' + r, 'moisture')), LEAKN = count('leaks', 'Leaks seen');
  pkg.group.ref_leaks = { name: 'Ref any leak', entities: LEAKS };
  auto('a leak shuts the water', { mode: 'single', triggers: [st(LEAKS, { to: 'on' })], actions: [act('switch.turn_off', MAIN), act('counter.increment', LEAKN), say('Water', '{{ trigger.to_state.name }} is wet: the main valve was shut.', 'loud')] });
  auto('all dry again', { triggers: [st('group.ref_leaks', { to: 'off', for: { hours: 1 } })], actions: [say('Water', 'Everything has been dry for an hour. The main valve is still shut.')] });
  auto('a sensor over the air', { triggers: [{ trigger: 'mqtt', topic: 'ref/water/+/alarm', payload: 'wet' }], actions: [act('switch.turn_off', MAIN), say('Water', 'A leak was reported on {{ trigger.topic }}.', 'loud')] });
  auto('the plumber calls in', { triggers: [{ trigger: 'webhook', webhook_id: 'ref-water-service', allowed_methods: ['POST'], local_only: true }], actions: [act('input_text.set_value', NOTE, { value: "Plumber: {{ trigger.json.note | default('no note') }}" })] });
  auto('a valve reports a press', { triggers: [{ trigger: 'event', event_type: 'zwave_js_value_notification', event_data: { property: 'scene', value: 'KeyPressed' } }], conditions: [is(MAIN, 'off')], actions: [act('switch.turn_on', MAIN)] });
  auto('monthly valve turn', { triggers: [{ trigger: 'time', at: '11:00:00' }], conditions: [{ condition: 'template', value_template: '{{ now().day == 1 }}' }, { condition: 'and', conditions: [is(AWAY, 'off'), { condition: 'state', entity_id: 'group.ref_leaks', state: 'off' }] }],
    actions: [act('switch.turn_off', MAIN), { delay: { seconds: 20 } }, act('switch.turn_on', MAIN)] });

  /* ================= appliances ================= */
  into('Appliances');
  const WASH_W = meter('washer power', 'W', 'power', 2, 0, 4000), WASHING = flag('washing', 'Washer is running'), CYCLES = count('wash_cycles', 'Wash cycles'), DRY = sw('dryer');
  auto('washer started', { triggers: [{ trigger: 'numeric_state', entity_id: WASH_W, above: 20, for: { minutes: 1 } }], conditions: [is(WASHING, 'off')], actions: [act('input_boolean.turn_on', WASHING)] });
  auto('washer done', { triggers: [{ trigger: 'numeric_state', entity_id: WASH_W, below: 5, for: { minutes: 3 } }], conditions: [is(WASHING, 'on')], actions: [act('input_boolean.turn_off', WASHING), act('counter.increment', CYCLES), act('script.ref_notify_twice', null, { message: 'The washing is done.' })] });
  auto('dryer not at night', { triggers: [st(DRY, { to: 'on' })], conditions: [{ condition: 'time', after: '23:00:00', before: '06:00:00' }, is(GUEST, 'on')], actions: [act('switch.turn_off', DRY)] });
  auto('dryer off when away', { triggers: [st(AWAY, { to: 'on', for: { minutes: 30 } })], actions: [act('switch.turn_off', DRY)] });

  /* ================= routines: scripts that run scripts, scenes, a sentence, the calendar ================= */
  into('Routines');
  const BED = light('bedroom lamp'), KIT = light('kitchen light'), BLIND = cover('bedroom blind', 'blind');
  scene('evening', 'evening', { [KIT]: { state: 'on', brightness: 120 }, [BED]: { state: 'on', brightness: 60 }, [PORCH]: 'on' });
  scene('all_off', 'all off', { [KIT]: 'off', [BED]: 'off', [COOP]: 'off' });
  const DOWN = script('wind_down', 'wind down', { sequence: [{ scene: 'scene.ref_evening' }, act('cover.close_cover', BLIND), { delay: { minutes: 20 } }, act('light.turn_off', KIT)] });
  script('good_night', 'good night', { mode: 'restart', sequence: [act(DOWN), { parallel: [act('lock.lock', FRONT), act('scene.turn_on', 'scene.ref_all_off'), { sequence: [{ condition: 'state', entity_id: GAR, state: 'open' }, act(CLOSE, null, { why: 'good night' })] }] }] });
  script('good_morning', 'good morning', { variables: { cold: `{{ states('${OUT_T}') | float(10) < 3 }}` }, sequence: [act('cover.open_cover', BLIND), act('light.turn_on', KIT, { brightness_pct: 80 }), { action: 'calendar.get_events', target: tgt('calendar.calendar_1'), data: { duration: { hours: 24 } }, response_variable: 'agenda' }, { if: [{ condition: 'template', value_template: '{{ cold }}' }], then: [say('Morning', 'It is below three degrees outside.', 'quiet')] }] });
  auto('good night by voice', { triggers: [{ trigger: 'conversation', command: ['good night', 'we are going to bed'] }], actions: [act('script.ref_good_night'), { set_conversation_response: 'Good night.' }] });
  auto('bedtime', { triggers: [{ trigger: 'time', at: '22:30:00' }], conditions: [is(AWAY, 'off'), { condition: 'state', entity_id: KIT, state: 'on' }], actions: [act(DOWN)] });
  auto('wake with the calendar', { triggers: [{ trigger: 'calendar', entity_id: 'calendar.calendar_1', event: 'start', offset: '-00:30:00' }], conditions: [is(VAC, 'off')], actions: [act('script.ref_good_morning')] });
  auto('blind with the sun', { triggers: [{ trigger: 'numeric_state', entity_id: 'sun.sun', attribute: 'elevation', above: 8 }], conditions: [is(AWAY, 'off'), { condition: 'time', after: '07:00:00' }], actions: [act('cover.open_cover', BLIND)] });
  auto('an action that is turned off', { triggers: [st(BED, { to: 'on', for: { hours: 3 } })], actions: [{ action: 'light.turn_off', target: tgt(BED), enabled: false }, act('light.turn_on', BED, { brightness_pct: 20 }), { action: 'cover.close_cover', target: tgt(BLIND), continue_on_error: true }] });

  /* ================= lighting: a room at a time, as many rooms as asked for ================= */
  into('Lighting');
  const LUX = meter('daylight', 'lx', 'illuminance', 300, 0, 100000), DIM = num('night_level', 'Night level', 1, 100, 15, '%');
  const ROOMS = ['hall', 'kitchen', 'living room', 'dining room', 'office', 'bedroom', 'kids room', 'bathroom', 'laundry', 'basement', 'stairs', 'pantry', 'workshop', 'attic', 'guest room', 'mud room', 'closet', 'den', 'sun room', 'landing'].slice(0, rooms);
  const lamps = [];
  ROOMS.forEach((room, i) => {
    const L = light(room + ' ceiling'), M = bin(room + ' motion', 'motion');
    lamps.push(L);
    // every third room by Home Assistant's own blueprint, the rest written out
    if (i % 3 === 2) auto(`${room} light by blueprint`, { use_blueprint: { path: 'homeassistant/motion_light.yaml', input: { motion_entity: M, light_target: tgt(L), no_motion_wait: 120 + i * 10 } } });
    else auto(`${room} light with motion`, { mode: 'restart', triggers: [st(M, { to: 'on' })], conditions: [{ condition: 'numeric_state', entity_id: LUX, below: 120 }],
      actions: [act('light.turn_on', L, { brightness_pct: `{{ states('${DIM}') | int(15) if is_state('binary_sensor.ref_night', 'on') else 100 }}` }), { wait_for_trigger: [st(M, { to: 'off', for: { minutes: 2 + (i % 4) } })] }, act('light.turn_off', L)] });
    auto(`${room} off when away`, { triggers: [st(AWAY, { to: 'on' })], conditions: [{ condition: 'state', entity_id: L, state: 'on' }], actions: [act('light.turn_off', L)] });
  });
  pkg.light.push({ platform: 'group', name: 'Ref all ceilings', unique_id: 'ref_all_ceilings', entities: lamps });
  own('light', 'ref_all_ceilings');
  auto('everything off at dawn', { triggers: [{ trigger: 'numeric_state', entity_id: LUX, above: 400, for: { minutes: 10 } }], actions: [act('light.turn_off', 'light.ref_all_ceilings')] });
  auto('a lamp was turned on', { mode: 'parallel', max: 20, triggers: [{ trigger: 'light.turned_on', target: tgt(lamps.slice(0, 6)) }], conditions: [is(VAC, 'on')], actions: [say('Lights', '{{ trigger.entity_id }} was turned on during the vacation.', 'loud')] });

  /* ================= maintenance ================= */
  into('Maintenance');
  const FILTER = count('filter_days', 'Filter days left', { initial: 90, minimum: 0 }), CHANGED = button('filter_changed', 'Filter changed'), TASKS = text('task', 'Next task');
  auto('a day passes', { triggers: [{ trigger: 'time', at: '03:00:00' }], actions: [act('counter.decrement', FILTER)] });
  auto('filter is due', { triggers: [{ trigger: 'numeric_state', entity_id: FILTER, below: 1 }], actions: [act('input_text.set_value', TASKS, { value: 'Change the furnace filter' }), say('Maintenance', 'The furnace filter is due.')] });
  auto('filter was changed', { triggers: [st(CHANGED)], actions: [act('counter.reset', FILTER), act('input_text.set_value', TASKS, { value: '' })] });
  auto('remind until done', { triggers: [{ trigger: 'time', at: '18:00:00' }], conditions: [{ condition: 'template', value_template: `{{ states('${TASKS}') | length > 0 }}` }],
    actions: [{ repeat: { until: [{ condition: 'template', value_template: `{{ states('${TASKS}') | length == 0 or repeat.index >= 3 }}` }], sequence: [say('Maintenance', `{{ states('${TASKS}') }}`), { delay: { hours: 1 } }] } }] });
  auto('smoke test of the siren', { triggers: [{ trigger: 'time', at: '12:00:00' }], conditions: [{ condition: 'time', weekday: ['sat'] }, { condition: 'template', value_template: '{{ now().day <= 7 }}' }, is(AWAY, 'off')],
    actions: [{ repeat: { while: [{ condition: 'template', value_template: '{{ repeat.index <= 2 }}' }], sequence: [act('switch.turn_on', SIREN), { delay: { seconds: 2 } }, act('switch.turn_off', SIREN), { delay: { seconds: 2 } }] } }] });

  /* ================= what Node-RED goes by: helpers a flow reads and sets (the flow itself is the test's to deploy) ================= */
  into('Hot water loop');
  const LOOP = sw('recirculation pump'), LOOP_MAX = num('loop_max_per_day', 'Loop runs a day at most', 1, 40, 8), LOOP_N = count('loop_runs', 'Loop runs today'), LOOP_ASK = button('loop_now', 'Hot water now');
  auto('count a run', { mode: 'queued', triggers: [st(LOOP, { to: 'on' })], actions: [act('counter.increment', LOOP_N)] });
  auto('runs start over', { triggers: [{ trigger: 'time', at: '00:00:00' }], actions: [act('counter.reset', LOOP_N)] });
  auto('asked by hand', { triggers: [st(LOOP_ASK)], conditions: [{ condition: 'template', value_template: `{{ states('${LOOP_N}') | int(0) < states('${LOOP_MAX}') | int(8) }}` }], actions: [act('switch.turn_on', LOOP), { delay: { minutes: 4 } }, act('switch.turn_off', LOOP)] });

  /* ================= the trigger bench: one automation for every trigger Home Assistant gives a kind of entity ================= */
  if (bench) {
    into('Trigger bench');
    const SEEN = count('bench_seen', 'Bench: triggers seen');
    const ANYL = light('bench lamp'), ANYS = sw('bench switch'), ANYC = cover('bench cover', 'shade'), ANYK = lock('bench lock'), ANYF = fan('bench fan'), ANYB = bin('bench sensor', 'motion'), ANYM = meter('bench meter', 'ppm', 'carbon_dioxide', 400);
    const of = { light: ANYL, switch: ANYS, cover: ANYC, lock: ANYK, fan: ANYF, binary_sensor: ANYB, sensor: ANYM, climate: HOUSE, alarm_control_panel: ALARM, person: 'person.ref_alex', input_boolean: VAC, counter: SEEN, timer: HOLD, schedule: WSCHED, input_button: EGG, sun: 'sun.sun' };
    Object.keys(ETRIG).sort().forEach((name) => {
      const e = ETRIG[name], doms = Object.keys(e.d || {}), dom = doms.find((d) => of[d]) || name.split('.')[0];
      // (what each takes beside its target is asked of Home Assistant itself: gen_bench.js writes bench.json)
      const b = BENCH[name] || {}, cfg = Object.assign({ trigger: name }, b.target === false ? {} : { target: tgt(of[dom] || ANYM) }, b.options ? { options: b.options } : {});
      auto(name.replace('.', ' '), { mode: 'queued', triggers: [cfg], actions: [act('counter.increment', SEEN)] });
    });
  }

  /* ================= faults, put in on purpose: what Home health and Problems must find ================= */
  into('Faults');
  const FL = light('fault lamp'), FM = bin('fault motion', 'motion'), UNUSED = flag('nobody_reads_me', 'Nobody reads me');
  auto('on with motion', { triggers: [st(FM, { to: 'on' })], actions: [act('light.turn_on', FL)] });
  auto('off with the same motion', { triggers: [st(FM, { to: 'on' })], actions: [{ delay: { seconds: 3 } }, act('light.turn_off', FL)] });
  auto('a state it is never in', { triggers: [st(DOOR, { to: 'opened' })], actions: [act('light.turn_on', FL)] });
  auto('something that is gone', { triggers: [st('binary_sensor.ref_was_removed', { to: 'on' })], actions: [act('light.turn_on', 'light.ref_never_was')] });
  auto('a script that is gone', { triggers: [st(FM, { to: 'off', for: { minutes: 1 } })], actions: [act('script.ref_no_such_script')] });
  void UNUSED;

  pkg.person = [{ name: 'Ref Alex', id: 'ref_alex' }, { name: 'Ref Sam', id: 'ref_sam' }];
  // (what a sentence, a tag and a webhook need set up)
  pkg.conversation = { intents: {} }; pkg.tag = { x: 0 }; delete pkg.tag;
  pkg.template = Object.keys(tpl).filter((k) => tpl[k].length).map((k) => ({ [k]: tpl[k] }));
  pkg.template.push({ triggers: [{ trigger: 'time_pattern', hours: '/1' }, { trigger: 'homeassistant', event: 'start' }], sensor: [{ name: 'Ref hours awake', unique_id: 'ref_hours_awake', state: '{{ now().hour }}' }] });
  Object.keys(pkg).forEach((k) => { const v = pkg[k]; if (v == null || (Array.isArray(v) ? !v.length : typeof v === 'object' && !Object.keys(v).length)) delete pkg[k]; });
  const n = (k) => (Array.isArray(pkg[k]) ? pkg[k].length : Object.keys(pkg[k] || {}).length);
  const helpers = ['input_boolean', 'input_number', 'input_select', 'input_text', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule'].reduce((a, k) => a + n(k), 0);
  return { pkg, functions: [...fns].map(([name, items]) => ({ name: 'Ref ' + name, items })), counts: { functions: fns.size, automations: n('automation'), scripts: n('script'), scenes: n('scene'), helpers, devices: Object.values(tpl).reduce((a, l) => a + l.length, 0) },
    uses: { triggers: [...uses.triggers].sort(), conditions: [...uses.conditions].sort(), actions: [...uses.actions].sort() } };
}

module.exports = { refHome, ETRIG };
