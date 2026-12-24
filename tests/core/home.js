// A home for a test, written as data (the test system's trial): what its Home Assistant is started on. Every automation,
// script and helper is what Home Assistant's own editors would have stored, so the board can change all of it. JSON is
// YAML, so the files are JSON.
//
// yaml: more lines of configuration.yaml, for what is only ever set up there.
//
//   home({ automations: { left_open: { alias, triggers, … } }, scripts, helpers, entities, functions: { Garage: [ids] } })
//
// Nothing in a home here is from a real one.
const assert = require('node:assert');

const STORED = ['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'counter', 'timer'];

function home({ automations = {}, scripts = {}, scenes = [], helpers = {}, entities = {}, functions = {}, yaml = [] } = {}) {
  const files = {
    'configuration.yaml': ['homeassistant:', '  time_zone: America/New_York', 'http:', '  server_host: 127.0.0.1', '  server_port: {port}', 'config:', 'frontend:', 'trace:', 'search:',
      'automation: !include automations.yaml', 'script: !include scripts.yaml', 'scene: !include scenes.yaml', ...STORED.map((d) => d + ':'), ...yaml, ''].join('\n'),
    'automations.yaml': JSON.stringify(Object.entries(automations).map(([id, a]) => ({ id, ...a }))),
    'scripts.yaml': JSON.stringify(scripts),
    'scenes.yaml': JSON.stringify(scenes),
  };
  for (const dom of STORED) {
    const items = Object.entries(helpers).filter(([id]) => id.startsWith(dom + '.')).map(([id, h]) => ({ id: id.slice(dom.length + 1), ...h }));
    if (items.length) files['.storage/' + dom] = JSON.stringify({ version: 1, minor_version: 1, key: dom, data: { items } });
  }
  return { files, entities, functions };
}

// a garage door left open: three automations, a script, a timer, a toggle
const garage = (more = {}) => home({
  automations: {
    start_timer: { alias: 'Garage: start open timer', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'timer.start', target: { entity_id: 'timer.garage_open' } }] },
    left_open: { alias: 'Garage: left open', triggers: [{ trigger: 'event', event_type: 'timer.finished', event_data: { entity_id: 'timer.garage_open' } }],
      conditions: [{ condition: 'state', entity_id: 'input_boolean.garage_auto_close', state: 'on' }], actions: [{ action: 'script.close_garage' }] },
    stop_timer: { alias: 'Garage: closed, stop timer', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'closed' }], actions: [{ action: 'timer.cancel', target: { entity_id: 'timer.garage_open' } }] },
    ...(more.automations || {}),
  },
  scripts: { close_garage: { alias: 'Close garage', sequence: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] }, ...(more.scripts || {}) },
  helpers: { 'timer.garage_open': { name: 'Garage open', duration: '0:15:00', restore: false }, 'input_boolean.garage_auto_close': { name: 'Garage auto close' }, ...(more.helpers || {}) },
  entities: { 'cover.garage_door': { state: 'closed', name: 'Garage door' }, ...(more.entities || {}) },
  yaml: more.yaml,
  functions: { Garage: ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer', 'script.close_garage', 'timer.garage_open', 'input_boolean.garage_auto_close', ...(more.garage || [])], ...(more.functions || {}) },
});

const same = (a, b) => { try { assert.deepStrictEqual(a, b); return true; } catch (e) { return false; } };
// two things alike, in full; and what differs between two pictures of a home, for a failed check to say
const diff = (a, b) => Object.keys(a).filter((k) => !same(a[k], b[k])).map((k) => { const ks = Array.isArray(a[k]) ? null : [...new Set([...Object.keys(a[k]), ...Object.keys(b[k])])].filter((x) => !same(a[k][x], b[k][x])); return ks ? ks.map((x) => [k, x, a[k][x], b[k][x]]) : [k, a[k], b[k]]; });
module.exports = { home, garage, same, diff };
