// The demo's home, as a Home Assistant folder: node demo/home.js <config dir>
// It is the reference household (tests/reference/home.js) as somebody would have it at home: the same functions, automations and helpers, under
// names a visitor can read; its automations, scripts and helpers made in Home Assistant's own editors, so the board can change all of them; and its
// devices real ones (devices/home_devices) with areas, where the reference home has template entities. Left out: the trigger bench, which tests the
// sandbox and is nobody's function, and what listens to MQTT or to a spoken sentence, which has nobody to hear here.
const fs = require('fs');
const path = require('path');
const { refHome } = require('../tests/reference/home');

const STORED = ['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule'];
const FUNCTION_ICONS = { 'Shared settings': 'mdi:tune', Notifications: 'mdi:bell-outline', Presence: 'mdi:account-group', 'Chicken coop': 'mdi:barn', Garage: 'mdi:garage', Irrigation: 'mdi:sprinkler-variant', Climate: 'mdi:thermostat', Security: 'mdi:shield-home', Energy: 'mdi:lightning-bolt', 'Water safety': 'mdi:water-alert', Appliances: 'mdi:washing-machine', Routines: 'mdi:weather-night', Lighting: 'mdi:lightbulb-group', Maintenance: 'mdi:wrench', 'Hot water loop': 'mdi:pipe', 'Spare room': 'mdi:bed-empty' };
// the reference home's faults are there to be found, and are named for it. Here each is something that happens in a home
const SAID = [
  ['Faults: a state it is never in', 'Spare room: lamp when the coop opens'], ['Faults: something that is gone', 'Spare room: wardrobe light'], ['Faults: a script that is gone', 'Spare room: say goodbye'],
  ['Faults: on with motion', 'Spare room: lamp on with motion'], ['Faults: off with the same motion', 'Spare room: lamp off'], ['Faults', 'Spare room'], ['fault lamp', 'spare room lamp'], ['fault motion', 'spare room motion'],
  ['fault_lamp', 'spare_room_lamp'], ['fault_motion', 'spare_room_motion'], ['Nobody reads me', 'Old vacation switch'], ['nobody_reads_me', 'old_vacation'], ['was_removed', 'wardrobe_door'], ['never_was', 'wardrobe'], ['no_such_script', 'say_goodbye'],
  ['an action that is turned off', 'bedroom lamp left on'], ['calendar.calendar_1', 'calendar.household'], ['input_boolean.ref_anyone_home_on', 'input_boolean.ref_anyone_home'], ['REF_CLOSE_GARAGE', 'CLOSE_GARAGE'],
];
const AREAS = [[/coop|egg/, 'Chicken coop'], [/garage/, 'Garage'], [/valve_(beds|lawn|orchard)|soil|^rain$/, 'Garden'], [/spare_room/, 'Spare room'], [/living_room/, 'Living room'], [/dining/, 'Dining room'], [/kids/, 'Kids room'], [/office/, 'Office'], [/bedroom/, 'Bedroom'],
  [/kitchen/, 'Kitchen'], [/bath/, 'Bathroom'], [/laundry|washer|dryer/, 'Laundry'], [/basement|heater|cooler|boiler|main_valve|recirculation|house_load|power_price/, 'Basement'], [/stairs/, 'Stairs'], [/pantry/, 'Pantry'], [/porch|front_door|outside|daylight|car_charger/, 'Outside'], [/./, 'Hall']];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const plain = (x) => { let s = JSON.stringify(x); SAID.forEach(([a, b]) => { s = s.split(a).join(b); }); return JSON.parse(s.replace(/\bRef /g, '').replace(/ref_/g, '').replace(/ref-/g, '').replace(/ref\//g, '')); };

function demoHome() {
  const { pkg, functions } = plain((({ pkg, functions }) => ({ pkg, functions }))(refHome({ bench: false })));
  // its devices: each template entity over helpers of its own is one device here, and those helpers are gone
  const devices = [], yamlTpl = [], helperOf = (dom, id) => pkg[dom] && pkg[dom][id];
  for (const part of pkg.template) {
    const kind = Object.keys(part)[0];
    if (part.triggers) { yamlTpl.push(part); continue; }
    for (const e of part[kind]) {
      const key = e.unique_id, d = { kind, key, name: cap(e.name) };
      if (key === 'anyone_home') continue;   // (it is a toggle of the presence function here)
      d.area = AREAS.find(([re]) => re.test(key))[1];
      for (const k of ['icon', 'device_class']) if (e[k]) d[k] = e[k];
      if (e.unit_of_measurement) d.unit = e.unit_of_measurement;
      if (kind === 'sensor') { d.initial = helperOf('input_number', key + '_value').initial; delete pkg.input_number[key + '_value']; }
      delete pkg.input_boolean[key + '_on'];
      if (kind === 'light') delete pkg.input_number[key + '_level'];
      devices.push(d);
    }
  }
  delete pkg.input_boolean.anyone_home_on;
  pkg.input_boolean.anyone_home = { name: 'Anyone home', icon: 'mdi:home-account' };
  // Alex's and Sam's phones aren't in the demo: a person here is a toggle, and the zone triggers wait for a phone that never comes
  const automations = pkg.automation.filter((a) => !/"trigger":"(mqtt|conversation)"/.test(JSON.stringify(a.triggers || ''))).map((a) => ({ ...a, id: slug(a.alias) }));
  const idOf = Object.fromEntries(pkg.automation.map((a) => [a.id, slug(a.alias)])), have = new Set(automations.map((a) => a.id));
  const files = { 'devices.json': devices, 'automations.yaml': automations, 'scripts.yaml': Object.fromEntries(Object.entries(pkg.script).map(([k, x]) => [k, { ...x, alias: cap(x.alias) }])), 'scenes.yaml': pkg.scene.map((x) => ({ ...x, name: cap(x.name) })) };
  for (const dom of STORED) {
    const items = Object.entries(pkg[dom] || {}).map(([id, h]) => { const o = { id, ...h, name: cap(h.name) }; if (dom !== 'counter' && dom !== 'input_number') delete o.initial; if (dom === 'timer') o.restore = true; if (dom === 'counter') Object.assign(o, { minimum: null, maximum: null }, o, { restore: true }); if (dom === 'input_text') Object.assign(o, { min: 0, mode: 'text' }); if (dom === 'input_number') delete o.initial; return o; });
    if (items.length) files['.storage/' + dom] = { version: 1, minor_version: dom === 'input_select' ? 2 : 1, key: dom, data: { items } };
  }
  files['.storage/onboarding'] = { version: 4, minor_version: 1, key: 'onboarding', data: { done: ['user', 'core_config', 'analytics', 'integration'] } };
  files['.storage/person'] = { version: 2, minor_version: 1, key: 'person', data: { items: pkg.person.map((p) => ({ id: p.id, name: p.name, user_id: null, device_trackers: [] })) } };
  // what the board never writes stays in YAML, as at many homes
  const yaml = { template: yamlTpl };
  for (const k of ['group', 'zone', 'sensor', 'light', 'climate', 'alarm_control_panel', 'utility_meter']) if (pkg[k]) yaml[k] = pkg[k];
  yaml.binary_sensor = pkg.binary_sensor.filter((x) => x.platform !== 'trend');
  const named = (x) => { if (Array.isArray(x)) x.forEach(named); else if (x && typeof x === 'object') { if (typeof x.name === 'string') x.name = cap(x.name); Object.values(x).forEach(named); } };
  named(yaml);
  files['packages/house.yaml'] = yaml;
  const fns = functions.map((f) => ({ name: f.name, icon: FUNCTION_ICONS[f.name], items: f.items.map(([dom, id]) => [dom, dom === 'automation' ? idOf[id] : id]).filter(([dom, id]) => (dom !== 'automation' || have.has(id)) && !(dom === 'binary_sensor' && id === 'anyone_home') && !(dom === 'input_boolean' && !pkg.input_boolean[id])) }));
  fns.find((f) => f.name === 'Presence').items.push(['input_boolean', 'anyone_home']);
  files['functions.json'] = fns;
  files['configuration.yaml'] = ['homeassistant:', '  name: Demo home', '  unit_system: metric', '  latitude: 42', '  longitude: 0', '  elevation: 250', '  time_zone: UTC', '  country: US', '  packages: !include_dir_named packages', 'frontend:', 'config:', 'websocket_api:', 'history:', 'logbook:', 'trace:', 'search:', 'sun:', 'person:', 'tag:', 'webhook:', 'blueprint:',
    'recorder:', '  commit_interval: 1', '  purge_keep_days: 60', 'automation: !include automations.yaml', 'script: !include scripts.yaml', 'scene: !include scenes.yaml', ...STORED.map((d) => d + ':'), 'home_devices:', ''].join('\n');
  return { files, counts: { functions: fns.length, automations: automations.length, scripts: Object.keys(pkg.script).length, scenes: pkg.scene.length, helpers: STORED.reduce((n, d) => n + Object.keys(pkg[d] || {}).length, 0), devices: devices.length } };
}

function write(dir) {
  const { files, counts } = demoHome();
  for (const [name, v] of Object.entries(files)) {
    const f = path.join(dir, name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v, null, 1) + '\n');
  }
  return counts;
}
module.exports = { demoHome, write };
if (require.main === module) console.log('the demo home:', JSON.stringify(write(process.argv[2])));
