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
const typed = ['07:00:00', '7:30', '12:00', '0:15:00', 'yes', 'On', '1e3', '0x1F', '017', '1_000', '.5', '+1', '2026-11-28', '~', 'null', 'a:'];
const plain = typed.filter((t) => !/^"/.test(yScalar(t)));
check('0.16.2 YAML: text Home Assistant would read as something else is quoted', plain.length === 0, plain);
check('0.16.2 YAML: ordinary text stays plain', ['open', 'mdi:garage', 'light.kitchen', 'Left open'].every((t) => yScalar(t) === t), ['open', 'mdi:garage'].map(yScalar));

// 0.22.0: a snapshot of the whole home as YAML, in Home Assistant's package layout
{
  const { homeYaml } = require('./lib/board-lib');
  const y = homeYaml({
    'automation:automation.garage_left_open': { dom: 'automation', entity_id: 'automation.garage_left_open', id: '1001', cfg: { id: '1001', alias: 'Garage left open' } },
    'script:script.morning': { dom: 'script', entity_id: 'script.morning', id: 'morning', cfg: { alias: 'Morning', sequence: [] } },
    'scene:scene.evening': { dom: 'scene', entity_id: 'scene.evening', id: 'evening', cfg: { id: 'evening', name: 'Evening', entities: {} } },
    'helper:input_boolean:guest_mode': { dom: 'input_boolean', id: 'guest_mode', cfg: { name: 'Guest mode' } },
    'entry:e1': { domain: 'template', title: 'Door open', options: {} },
    'label:garage': { name: 'Garage' },
  }, { when: 'Dec 6, 2026' });
  check('homeYaml: automations and scenes as lists, scripts and helpers by their ids', /^automation:\n  - id: "?1001"?\n    alias: Garage left open/m.test(y) && /^script:\n  morning:\n    alias: Morning/m.test(y) && /^scene:\n  - id: evening/m.test(y) && /^input_boolean:\n  guest_mode:\n    name: Guest mode/m.test(y), y);
  check('homeYaml: says when, that it\'s for reading, and names the helpers set up through a form; labels have no YAML', /^# Taken Dec 6, 2026$/m.test(y) && /^# For reading and keeping/m.test(y) && /^# Helpers set up through a form .*: Door open \(template\)$/m.test(y) && !/Garage$/m.test(y.replace(/Garage left open/g, '')), y);
}

// 0.36.6 (D36) a blueprint automation Home Assistant couldn't fill in stays its blueprint; a name with a line break
// can't end the comment it's in
{
  const { snapshotYaml: sy } = require('./lib/board-lib');
  const bp = { members: ['automation.bp'], items: { 'automation.bp': { dom: 'automation', id: 'b1', cfg: { id: 'b1', alias: 'From a blueprint', use_blueprint: { path: 'motion.yaml', input: { light: 'light.a' } } } } } };
  const out = sy(bp, { name: 'Two\nlines: true', anonymised: false });
  check('0.36.6 (D36) an unfilled blueprint automation keeps its blueprint and inputs', /use_blueprint:\n\s+path: motion\.yaml/.test(out), out);
  check('0.36.6 (D36) every line of a comment starts with #', out.split('\n').slice(0, 3).every((l) => l.startsWith('# ')) && /^# lines: true$/m.test(out), out.split('\n').slice(0, 4));
  const filled = { members: ['automation.bp'], items: { 'automation.bp': { dom: 'automation', id: 'b1', cfg: { id: 'b1', alias: 'F', use_blueprint: { path: 'motion.yaml' }, triggers: [], actions: [] } } } };
  check('0.36.6 ... a filled-in one is shown as what it makes, as before', !/use_blueprint/.test(sy(filled, {})), sy(filled, {}));
}

// (0.38.0) a function as the integration reads it now: a scene as scenes.yaml has it, a helper set up through a form
// named in a comment (it has no YAML), never written as if its form's answers were YAML
{
  const { snapshotYaml: sy } = require('./lib/board-lib');
  const out = sy({ fmt: 2, members: ['scene.evening', 'binary_sensor.door_open', 'input_boolean.guest'], items: {
    'scene.evening': { dom: 'scene', id: 'evening', name: 'Evening', cfg: { id: 'evening', name: 'Evening', entities: { 'light.porch': { state: 'on' } } }, reg: { name: null } },
    'binary_sensor.door_open': { dom: 'binary_sensor', id: 'u1', name: 'Door open', kind: 'entry', platform: 'template', entry: { id: 'e1', domain: 'template', title: 'Door open' }, cfg: { template_type: 'binary_sensor', state: '{{ true }}' } },
    'input_boolean.guest': { dom: 'input_boolean', id: 'guest', name: 'Guest', cfg: { id: 'guest', name: 'Guest' }, value: 'on', reg: { name: null } },
  } }, {});
  check('0.38.0 a scene is written as Home Assistant\'s scenes.yaml has it (a list, with its id and what it sets)', /^scene:\n  - id: evening\n    name: Evening\n    entities:\n      light\.porch:\n        state: "?on"?/m.test(out), out);
  check('0.38.0 a helper set up through a form is named in a comment and has no YAML; a UI helper is as before; a value and registry settings are no YAML', /^# Helpers set up through a form \(no YAML of their own\): Door open \(template\)$/m.test(out) && !/template_type|binary_sensor:/.test(out) && /^input_boolean:\n  guest:\n    name: Guest$/m.test(out) && !/value|reg:/.test(out), out);
}

// 0.38.0rc21: a text that reads as a binary number is quoted, and a number with an exponent keeps its point
{
  const { toYaml: ty } = require('./lib/board-lib');
  const y = ty({ a: '0b101', b: 1e-7, c: 5, d: 'x' });
  check('0.38.0rc21 "0b101" stays text and 1e-7 stays a number when PyYAML reads the preview', y === 'a: "0b101"\nb: 1.0e-7\nc: 5\nd: x', y);
}
