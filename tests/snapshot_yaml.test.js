// The Diagnostics dialog's YAML (0.16.2; 0.16.0's Share as YAML package folded into it): a function's snapshot as
// Home Assistant YAML, its YAML helpers read back from their state, and text YAML would read as another type quoted.
// What's anonymised is the integration's anonymiser's (tests/backend/test_privacy.py).  node --test tests/snapshot_yaml.test.js
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const { snapshotYaml, helperFromState, yScalar } = L;

const snap = {
  members: ['automation.left_open', 'script.close_now', 'input_boolean.away', 'timer.close', 'cover.door'],
  items: {
    'automation.left_open': { dom: 'automation', id: '17', name: 'Left open', cfg: { id: '17', alias: 'Left open', triggers: [{ trigger: 'state', entity_id: 'cover.door', to: 'open', for: '00:10:00' }], actions: [{ action: 'script.close_now' }] } },
    'script.close_now': { dom: 'script', id: 'close_now', name: 'Close now', cfg: { alias: 'Close now', icon: 'mdi:garage', sequence: [{ action: 'cover.close_cover', target: { entity_id: 'cover.door' } }] } },
    'input_boolean.away': { dom: 'input_boolean', id: null, name: 'Away', yaml: true, cfg: helperFromState('input_boolean', { attributes: { friendly_name: 'Away', icon: 'mdi:garage-lock' } }) },
    'timer.close': { dom: 'timer', id: 'close', name: 'Close', cfg: { id: 'close', name: 'Close', duration: '0:15:00' } },
    'automation.bp': { dom: 'automation', id: '18', name: 'From a blueprint', cfg: { id: '18', alias: 'From a blueprint', use_blueprint: { path: 'x.yaml', input: {} }, triggers: [], actions: [] } },
  },
};
const y = snapshotYaml(snap, { name: 'Garage', anonymised: false });
check('0.16.2 diagnostics YAML: automations as a list, scripts and helpers by their ids, in Home Assistant\'s package layout',
  /^automation:\n {2}- id: "17"\n {4}alias: Left open$/m.test(y) && /^script:\n {2}close_now:\n {4}alias: Close now$/m.test(y) && /^timer:\n {2}close:\n {4}name: Close\n {4}duration: "0:15:00"$/m.test(y), y);
check('0.16.2 diagnostics YAML: a helper set up in YAML is there, read back from its state, its icon as it is',
  /^input_boolean:\n {2}away:\n {4}name: Away\n {4}icon: mdi:garage-lock$/m.test(y), y);
check('0.16.2 diagnostics YAML: an automation made from a blueprint is the automation it makes', y.includes('alias: From a blueprint') && !y.includes('use_blueprint'), y);
check('0.16.2 diagnostics YAML: the top says what it is and that it\'s for reading, with the name only when names are real',
  /^# A function from Functions Board .*\n# Function: Garage\n# For reading:/.test(y) && !/Function: /.test(snapshotYaml(snap, { name: 'Garage', anonymised: true })) && /stand-ins/.test(snapshotYaml(snap, { name: 'Garage', anonymised: true })), y.split('\n').slice(0, 4));
check('0.16.2 diagnostics YAML: what it uses but doesn\'t make (cover.door) isn\'t written as its own', !/^cover:/m.test(y));
check('0.16.2 diagnostics YAML: a helper\'s state gives only its settings', JSON.stringify(helperFromState('timer', { attributes: { friendly_name: 'T', duration: '0:05:00', remaining: '0:01:00', restore: true } })) === '{"name":"T","duration":"0:05:00","restore":true}');
// what PyYAML (Home Assistant's loader) reads as a number, a yes or no, a date or a time of day is quoted
const typed = ['07:00:00', '7:30', '12:00', '0:15:00', 'yes', 'On', 'n', '1e3', '0x1F', '017', '1_000', '.5', '+1', '2026-11-28', '~', 'null', 'a:'];
const plain = typed.filter((t) => !/^"/.test(yScalar(t)));
check('0.16.2 YAML: text Home Assistant would read as something else is quoted', plain.length === 0, plain);
check('0.16.2 YAML: ordinary text stays plain', ['open', 'mdi:garage', 'light.kitchen', 'Left open'].every((t) => yScalar(t) === t), ['open', 'mdi:garage'].map(yScalar));
