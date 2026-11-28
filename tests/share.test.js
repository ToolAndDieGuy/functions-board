// Share and import a function as a Home Assistant package (0.16.0; rebuilt in 0.16.2): lib/share.js on an invented
// home. What's personal is swapped and listed, what isn't is kept, the person's own stand-ins win, nothing personal
// leaks (canaries), and a package read back gives the same pieces, placed in a home by what the person picked.
// Run: node --test tests/share.test.js
const L = require('./lib/board-lib');
const Y = require('./board/mini-yaml');
const { check } = require('./lib/check');

const { exportPackage, readPackage, placeItem, helperCreate, helperFromState, pkgCandidates, scanIds, pkgRefs, swapIds } = L;

// an invented home: a person, her phone, a zone, the home's own name, and what a forum post shouldn't carry
const home = {
  entities: [
    { entity_id: 'cover.garage_door', name: 'Garage door', device_class: 'garage' },
    { entity_id: 'binary_sensor.garage_motion', name: 'Garage motion', device_class: 'motion' },
    { entity_id: 'sensor.wren_s_pixel_battery_level', name: 'Wren\'s Pixel Battery level', device_class: 'battery' },
    { entity_id: 'person.wren_halloway', name: 'Wren Halloway' },
    { entity_id: 'zone.grans_cottage', name: 'Gran\'s cottage' },
    { entity_id: 'light.wrens_room_lamp', name: 'Lamp' },
    { entity_id: 'input_boolean.garage_away', name: 'Garage away' },
    { entity_id: 'timer.garage_close', name: 'Garage close' },
  ],
  devices: [{ id: 'dev0123456789abcdef0123456789ab', name: 'Wren\'s Pixel', phone: true }, { id: 'devfedcba98765432100123456789ab', name: 'Garage opener', phone: false }],
  areas: [{ id: 'garage', name: 'Garage' }, { id: 'wrens_room', name: 'Wren\'s room' }],
  floors: [], labels: [],
  people: ['Wren Halloway'],
  places: ['Gran\'s cottage', 'Halloway Farm'],
};
const CANARIES = ['Wren', 'wren', 'Halloway', 'halloway', 'Gran', 'grans', 'wren@canary-example.test', '192.168.77.42', 'AA:BB:CC:11:22:33',
  '+1-555-867-5309', 'tok99887766554433221100abcdz', 'https://canary.example.test/hook', 'dev0123456789abcdef0123456789ab', 'Halloway Farm'];

const pkg = {
  name: 'Garage at Halloway Farm',
  automations: [{
    entity_id: 'automation.garage_left_open',
    cfg: {
      id: '1700000001234',
      alias: 'Garage left open',
      description: 'Tells Wren when the garage is open, unless she\'s at Gran\'s cottage; mail wren@canary-example.test or call +1-555-867-5309.',
      mode: 'restart',
      triggers: [
        { trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: { minutes: 10 }, id: 'open' },
        { trigger: 'zone', entity_id: 'person.wren_halloway', zone: 'zone.grans_cottage', event: 'enter' },
        { trigger: 'mqtt', topic: 'zigbee2mqtt/Wren\'s Pixel/set', payload: 'on' },
        { trigger: 'device', device_id: 'dev0123456789abcdef0123456789ab', domain: 'mobile_app', type: 'charging' },
      ],
      conditions: [
        { condition: 'state', entity_id: 'input_boolean.garage_away', state: 'off' },
        { condition: 'template', value_template: "{{ states('sensor.wren_s_pixel_battery_level') | int(0) > 20 and is_state('binary_sensor.garage_motion', 'off') }}" },
      ],
      actions: [
        { action: 'notify.mobile_app_wren_s_pixel', data: { title: 'Garage', message: 'Wren, the garage is open. Camera: https://canary.example.test/hook at 192.168.77.42 (AA:BB:CC:11:22:33)' } },
        { action: 'timer.start', target: { entity_id: 'timer.garage_close' } },
        { action: 'light.turn_on', target: { area_id: 'wrens_room', entity_id: 'light.wrens_room_lamp' }, data: { brightness_pct: 40 } },
        { action: 'script.garage_close_now', data: { token: 'tok99887766554433221100abcdz' } },
        { action: 'scene.turn_on', target: { entity_id: 'scene.garage_bright' } },
      ],
    },
  }],
  scripts: [{ entity_id: 'script.garage_close_now', cfg: { alias: 'Close the garage now', icon: 'mdi:garage', sequence: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] } }],
  scenes: [{ entity_id: 'scene.garage_bright', cfg: { id: '1700000005555', name: 'Garage bright', icon: 'mdi:lightbulb-on', entities: { 'light.wrens_room_lamp': { state: 'on', brightness: 255 } }, metadata: { 'light.wrens_room_lamp': { entity_only: true } } } }],
  helpers: [
    // set up in YAML: read back from its state (0.16.0 left it out, and the package's automation still used it)
    { entity_id: 'input_boolean.garage_away', dom: 'input_boolean', cfg: helperFromState('input_boolean', { attributes: { friendly_name: 'Garage away', icon: 'mdi:garage-open' } }) },
    { entity_id: 'timer.garage_close', dom: 'timer', cfg: helperFromState('timer', { attributes: { friendly_name: 'Garage close', duration: '0:05:00', restore: true, remaining: '0:05:00' } }) },
  ],
  templates: [{ entity_id: 'binary_sensor.garage_busy', dom: 'binary_sensor', name: 'Garage busy', state: "{{ is_state('binary_sensor.garage_motion', 'on') or is_state('cover.garage_door', 'opening') }}", icon: 'mdi:garage-alert', device_class: 'occupancy' }],
  left: [{ entity_id: 'sensor.wren_s_pixel_battery_level', why: 'made by an integration' }],
  notes: [],
  home,
};

const anon = exportPackage(pkg);
const leaks = CANARIES.filter((c) => anon.yaml.includes(c));
check('0.16.2 share: nothing personal leaks with names swapped (people, places, phones, the home\'s name, mail, phone numbers, links, addresses, tokens, device ids)', leaks.length === 0, leaks);
check('0.16.2 share: what isn\'t personal keeps its id (cover.garage_door, binary_sensor.garage_motion, timer.garage_close)',
  /entity_id: cover\.garage_door/.test(anon.yaml) && anon.yaml.includes('binary_sensor.garage_motion') && /timer:\n {2}garage_close:/.test(anon.yaml), anon.yaml.slice(0, 600));
check('0.16.2 share: icons are kept as they are (0.16.0 made mdi:function_1 of them)', ['mdi:garage', 'mdi:garage-open', 'mdi:lightbulb-on', 'mdi:garage-alert'].every((i) => anon.yaml.includes('icon: ' + i)), anon.yaml.match(/icon: \S+/g));
check('0.16.2 share: a helper set up in YAML goes in the package, read back from its state (name, icon, its settings)',
  /input_boolean:\n {2}garage_away:\n {4}name: Garage away\n {4}icon: mdi:garage-open/.test(anon.yaml) && /timer:\n {2}garage_close:\n {4}name: Garage close\n {4}duration: "0:05:00"\n {4}restore: true/.test(anon.yaml) && !/remaining/.test(anon.yaml), anon.yaml.match(/(input_boolean|timer):[\s\S]{0,120}/g));
check('0.16.2 share: the file says names were swapped, and never that it\'s safe (0.16.0 said "anonymized — safe to share")',
  /Personal names in it were swapped for stand-ins\./.test(anon.yaml) && !/safe/i.test(anon.yaml), anon.yaml.split('\n').filter((l) => l.startsWith('#')).slice(0, 12));
const row = (from) => anon.swaps.find((r) => r.from === from) || {};
check('0.16.2 share: each personal id becomes a stand-in that says what it is, listed with why',
  row('person.wren_halloway').to === 'person.person_1' && row('person.wren_halloway').why === 'person'
  && row('zone.grans_cottage').to === 'zone.place_1' && row('zone.grans_cottage').why === 'place'
  && row('notify.mobile_app_wren_s_pixel').to === 'notify.mobile_app_phone_1' && row('notify.mobile_app_wren_s_pixel').why === 'phone'
  && row('sensor.wren_s_pixel_battery_level').to === 'sensor.phone_1_battery_level' && row('light.wrens_room_lamp').to === 'light.person_1_room_lamp'
  && row('wrens_room').to === 'person_1_room' && row('dev0123456789abcdef0123456789ab').to === 'device_1',
  anon.swaps.map((r) => `${r.from} -> ${r.to} (${r.why})`));
check('0.16.2 share: what isn\'t personal is listed too, kept as it is (so the person can see it, and change it)',
  row('cover.garage_door').to === 'cover.garage_door' && row('cover.garage_door').hint === 'cover, garage' && row('garage').to === undefined && row('binary_sensor.garage_motion').hint === 'binary sensor, motion',
  anon.swaps.filter((r) => r.to === r.from).map((r) => r.from));
check('0.16.2 share: the words swapped in text are listed (whole names first, a possessive too)',
  anon.swaps.some((r) => r.kind === 'word' && r.from === 'Wren' && r.to === 'Person 1') && anon.swaps.some((r) => r.kind === 'word' && r.from === 'Wren\'s Pixel' && r.to === 'Phone 1')
  && /message: "Person 1, the garage is open\. Camera: \[link\] at \[ip\] \(\[mac\]\)"/.test(anon.yaml) && anon.yaml.includes('topic: zigbee2mqtt/Phone 1/set'),
  anon.swaps.filter((r) => r.kind === 'word'));
check('0.16.2 share: a template\'s ids are swapped inside it, and a scene\'s entities by key',
  anon.yaml.includes("states('sensor.phone_1_battery_level')") && /entities:\n {6}light\.person_1_room_lamp:/.test(anon.yaml) && /metadata:\n {6}light\.person_1_room_lamp:/.test(anon.yaml), anon.yaml.match(/(entities|metadata):\n.*/g));

// the person's own stand-ins win, everywhere; one that can't be (another kind of id) is flagged and not used
const mine = exportPackage(pkg, { swaps: { 'cover.garage_door': 'cover.big_door', 'person.wren_halloway': 'light.nope', 'word:Wren': 'Sam' } });
check('0.16.2 share: an id the person typed is used everywhere, templates and the header included',
  !mine.yaml.includes('cover.garage_door') && (mine.yaml.match(/cover\.big_door/g) || []).length >= 4 && /#\s+cover\.big_door\s+\(cover, garage\)/.test(mine.yaml), (mine.yaml.match(/cover\.\w+/g) || []));
check('0.16.2 share: one that isn\'t an id of the same kind is flagged, and the board\'s stand-in stays',
  mine.bad.includes('person.wren_halloway') && mine.yaml.includes('person.person_1') && !mine.yaml.includes('light.nope'), mine.bad);
check('0.16.2 share: a word the person typed replaces the board\'s', /message: "Sam, the garage is open/.test(mine.yaml), mine.yaml.match(/message: .*/));

// unticked: as it is in the home, every name and id
const real = exportPackage(pkg, { anonymize: false });
check('0.16.2 share: with names not swapped, it\'s as it is in the home', ['person.wren_halloway', 'notify.mobile_app_wren_s_pixel', 'Wren, the garage is open', 'dev0123456789abcdef0123456789ab', 'Garage at Halloway Farm'].every((x) => real.yaml.includes(x)) && real.swaps.every((r) => r.to === r.from), real.swaps.filter((r) => r.to !== r.from));

// the file reads back as the same pieces
const data = Y.parse(anon.yaml);
const back = readPackage(data, anon.yaml);
const kinds = back.items.map((x) => `${x.kind}:${x.id}`).sort();
check('0.16.2 import: a shared package reads back as what it makes, by the ids it has in the file',
  JSON.stringify(kinds) === JSON.stringify(['automation:automation.garage_left_open', 'helper:input_boolean.garage_away', 'helper:timer.garage_close', 'scene:scene.garage_bright', 'script:script.garage_close_now', 'template:binary_sensor.garage_busy']) && back.name === 'Garage at Place 2',
  { kinds, name: back.name });
check('0.16.2 import: ... and what it uses from a home, with the hints the file gives',
  JSON.stringify(back.uses.map((u) => u.id)) === JSON.stringify(['binary_sensor.garage_motion', 'cover.garage_door', 'light.person_1_room_lamp', 'person.person_1', 'sensor.phone_1_battery_level', 'zone.place_1'])
  && back.uses.find((u) => u.id === 'cover.garage_door').hint === 'cover, garage' && JSON.stringify(back.notify) === '["notify.mobile_app_phone_1"]' && JSON.stringify(back.devices) === '["device_1"]' && JSON.stringify(back.areas) === '["person_1_room"]',
  back.uses);
// placed in a home: what it uses swapped for the home's own, what it makes for the ids it got
const auto = back.items.find((x) => x.kind === 'automation');
const placed = placeItem(auto, { 'cover.garage_door': 'cover.shed_door', 'sensor.phone_1_battery_level': 'sensor.my_phone_battery', 'script.garage_close_now': 'script.garage_close_now_2', 'notify.mobile_app_phone_1': 'notify.mobile_app_my_phone', person_1_room: 'office' });
check('0.16.2 import: placing an item swaps every id it names, inside templates too, and leaves the package alone',
  placed.triggers[0].entity_id === 'cover.shed_door' && placed.conditions[1].value_template.includes("states('sensor.my_phone_battery')") && placed.actions[3].action === 'script.garage_close_now_2'
  && placed.actions[0].action === 'notify.mobile_app_my_phone' && placed.actions[2].target.area_id === 'office' && auto.cfg.triggers[0].entity_id === 'cover.garage_door',
  placed);
const scene = placeItem(back.items.find((x) => x.kind === 'scene'), { 'light.person_1_room_lamp': 'light.desk' });
check('0.16.2 import: a scene\'s entities are placed by key', JSON.stringify(Object.keys(scene.entities)) === '["light.desk"]' && JSON.stringify(Object.keys(scene.metadata)) === '["light.desk"]', scene);
const tpl = back.items.find((x) => x.kind === 'template');
check('0.16.2 import: a template helper keeps its id (default_entity_id), its state template and its settings', tpl.cfg.default_entity_id === 'binary_sensor.garage_busy' && tpl.cfg.device_class === 'occupancy' && /is_state\('cover\.garage_door', 'opening'\)/.test(tpl.cfg.state), tpl.cfg);

// what the board doesn't make is named, with why
const odd = readPackage(Y.parse(`automation:
  - alias: From a blueprint
    use_blueprint:
      path: someone/motion.yaml
      input: {}
script:
  Bad Key:
    sequence: []
template:
  - triggers:
      - trigger: time_pattern
        minutes: /5
    sensor:
      - name: Every five
        state: "{{ now() }}"
  - switch:
      - name: A switch
        state: "{{ true }}"
mqtt:
  sensor:
    - state_topic: a/b
`), '');
check('0.16.2 import: what it can\'t make is listed with why (a bad script key, a template with triggers, a template switch, another integration\'s YAML); a blueprint is noted',
  odd.items.length === 1 && odd.items[0].needs === 'someone/motion.yaml' && odd.skipped.length === 4 && odd.skipped.some((x) => x.what === 'script.Bad Key') && odd.skipped.some((x) => x.what === 'mqtt'),
  { items: odd.items, skipped: odd.skipped });
check('0.16.2 import: something that isn\'t a package is named as that', readPackage(['a', 'b'], '').skipped.length === 1 && readPackage(null, '').items.length === 0);
const plain = readPackage(Y.parse('automation:\n  - alias: Hall light\n    triggers: []\n    actions:\n      - action: light.turn_on\n        target:\n          entity_id: light.hall\n'), '');
check('0.16.2 import: a package written by hand (no board line): ids from names, a default name', plain.items[0].id === 'automation.hall_light' && plain.uses[0].id === 'light.hall' && plain.name === 'Shared function', plain);

// a helper is made with only what its <domain>/create takes, and with what it must have
const hc = helperCreate('input_number', 'garage_level', { icon: 'mdi:gauge', step: 2, remaining: 3, editable: true });
check('0.16.2 import: a helper\'s create message has only its fields, a name and the ones it needs (input_number min and max)',
  JSON.stringify(hc) === JSON.stringify({ type: 'input_number/create', icon: 'mdi:gauge', step: 2, name: 'Garage level', min: 0, max: 100 }), hc);
check('0.16.2 import: a schedule keeps its days', JSON.stringify(helperCreate('schedule', 's', { name: 'S', monday: [{ from: '07:00:00', to: '08:00:00' }] })) === JSON.stringify({ type: 'schedule/create', name: 'S', monday: [{ from: '07:00:00', to: '08:00:00' }] }));

// the pieces
const found = []; scanIds("{{ states.sensor.a.state }} {{ is_state('light.b', 'on') }} xlight.c", null, (id) => found.push(id));
check('0.16.2 share: ids are found inside templates, not "states.sensor" or a part of a longer name', JSON.stringify(found) === '["sensor.a","light.b"]', found);
const refs = pkgRefs([{ action: 'script.turn_on', target: { entity_id: 'script.x' } }, { action: 'script.y' }, { action: 'notify.send_message', target: { entity_id: 'notify.z' } }, { action: 'notify.mobile_app_p' }], null, null);
check('0.16.2 share: a script run by its own action is used; a notify action is its own kind; Home Assistant\'s own actions aren\'t',
  JSON.stringify([...refs.ents].sort()) === '["notify.z","script.x","script.y"]' && JSON.stringify([...refs.notify]) === '["notify.mobile_app_p"]', { ents: [...refs.ents], notify: [...refs.notify] });
check('0.16.2 share: ids are swapped as whole ids only', swapIds('sensor.a sensor.ab', new Map([['sensor.a', 'sensor.z']]), 'value_template') === 'sensor.z sensor.ab');
const cands = pkgCandidates({ dom: 'binary_sensor', hint: 'binary sensor, motion' }, { 'binary_sensor.a_door': { attributes: { device_class: 'door' } }, 'binary_sensor.z_motion': { attributes: { device_class: 'motion' } }, 'light.x': { attributes: {} } });
check('0.16.2 import: the home\'s candidates are of the same kind, the device class the hint names first', JSON.stringify(cands) === '["binary_sensor.z_motion","binary_sensor.a_door"]', cands);
// YAML would read these as something else: they're quoted
const tricky = ['07:00:00', '7:30', '12:00', 'yes', 'On', '1e3', '0x1F', '017', '1_000', '.5', '2026-11-28', 'a:', '~', 'n', '+1'];
const rt = Y.parse(L.toYaml({ v: tricky }));
check('0.16.2 share: text YAML would read as a number, a yes or no, a date or a time is quoted, so it reads back as text', JSON.stringify(rt.v) === JSON.stringify(tricky), rt.v);
