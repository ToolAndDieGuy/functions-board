// The reference home (tests/reference/home.js): that it is made the same every time, that it is as large as it says, and that it
// has every kind of trigger, condition and action in it. What the board makes of it on a real Home Assistant is
// tests/e2e/reference.test.js (sh tests/run.sh --ref, the weekly run).
const { check } = require('./lib/check');
const { refHome, ETRIG } = require('./reference/home');
const BENCH = require('./reference/bench.json');

const h = refHome(), again = refHome();
check('reference: made the same every time', JSON.stringify(h) === JSON.stringify(again));
check('reference: a whole household: its functions, automations, scripts, helpers and devices', h.counts.functions >= 17 && h.counts.automations >= 260 && h.counts.scripts >= 6 && h.counts.helpers >= 110 && h.counts.devices >= 60, h.counts);
const ids = h.pkg.automation.map((a) => a.id);
check('reference: every automation has an id of its own and a name that says whose it is', new Set(ids).size === ids.length && h.pkg.automation.every((a) => /^ref_/.test(a.id) && /^Ref [A-Z][^:]+: ./.test(a.alias)), ids.filter((x, i) => ids.indexOf(x) !== i));
check('reference: every function has pieces, and every piece is of one function', h.functions.every((f) => f.items.length > 1) && (() => { const all = h.functions.flatMap((f) => f.items.map((x) => x.join('|'))); return new Set(all).size === all.length; })(), h.functions.map((f) => [f.name, f.items.length]));
// every kind of thing Home Assistant has: what is left out is left out by name, with why
const TRIGGERS = ['state', 'numeric_state', 'time', 'time_pattern', 'sun', 'template', 'event', 'homeassistant', 'zone', 'mqtt', 'webhook', 'tag', 'calendar', 'conversation', 'persistent_notification'];
// (device: its ids exist only once a device does; geo_location: it needs a feed from outside. Neither can be written in a file)
const CONDITIONS = ['state', 'numeric_state', 'time', 'sun', 'template', 'zone', 'trigger', 'and', 'or', 'not'];
const ACTIONS = ['action', 'delay', 'wait_template', 'wait_for_trigger', 'event', 'choose', 'if', 'repeat', 'repeat.count', 'repeat.for_each', 'repeat.while', 'repeat.until', 'parallel', 'sequence', 'variables', 'stop', 'set_conversation_response', 'scene', 'condition',
  'response_variable', 'continue_on_error', 'enabled: false', 'mode: single', 'mode: restart', 'mode: queued', 'mode: parallel', 'use_blueprint'];
const lack = (want, have) => want.filter((x) => !have.includes(x));
check('reference: every kind of trigger an automation can be written with', lack(TRIGGERS, h.uses.triggers).length === 0, lack(TRIGGERS, h.uses.triggers));
check('reference: ... and every trigger Home Assistant gives a kind of entity, one automation each', lack(Object.keys(ETRIG), h.uses.triggers).length === 0 && Object.keys(ETRIG).length > 150, lack(Object.keys(ETRIG), h.uses.triggers).slice(0, 8));
check('reference: every kind of condition', lack(CONDITIONS, h.uses.conditions).length === 0, lack(CONDITIONS, h.uses.conditions));
check('reference: every kind of action, every run mode, and a blueprint', lack(ACTIONS, h.uses.actions).length === 0, lack(ACTIONS, h.uses.actions));
const KINDS = ['input_boolean', 'input_number', 'input_select', 'input_text', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule', 'template', 'script', 'scene', 'group', 'zone', 'person', 'sensor', 'binary_sensor', 'light', 'climate', 'alarm_control_panel', 'utility_meter'];
check('reference: every kind of helper, and what is worked out from others (a threshold, a trend, a mean, a meter)', lack(KINDS, Object.keys(h.pkg)).length === 0 && ['threshold', 'trend', 'tod'].every((p) => h.pkg.binary_sensor.some((x) => x.platform === p)) && ['min_max', 'statistics', 'integration', 'derivative'].every((p) => h.pkg.sensor.some((x) => x.platform === p)), lack(KINDS, Object.keys(h.pkg)));
// what each entity trigger takes was asked of Home Assistant (gen_bench.js): one that needs a number has its threshold
const numeric = Object.keys(ETRIG).filter((k) => /^num_/.test(ETRIG[k].k)), bare = numeric.filter((k) => !(BENCH[k] && BENCH[k].options && BENCH[k].options.threshold));
check('reference: every trigger that goes by a number has the threshold Home Assistant asks for (bench.json; made again by gen_bench.js when Home Assistant has more)', bare.length === 0 && Object.keys(BENCH).every((k) => ETRIG[k]), bare.slice(0, 8));
// nothing of anyone's home: every name is made here
const text = JSON.stringify(h.pkg);
check('reference: every entity and name in it is its own ("ref_", "Ref ")', h.pkg.automation.every((a) => /^Ref /.test(a.alias)) && Object.keys(h.pkg.input_boolean).every((k) => /^ref_/.test(k)) && !/192\.168|@[a-z0-9-]+\.(com|net|org)/i.test(text));
const big = refHome({ rooms: 20 }), small = refHome({ rooms: 2, bench: false });
check('reference: as many rooms as asked for, and with or without the bench', big.counts.automations > h.counts.automations && small.counts.automations < 120 && small.counts.functions === h.counts.functions - 1, [big.counts.automations, small.counts.automations]);
// what it took, one run beside another (tests/reference/trend.js: said in the weekly run's summary)
const { slower, figures } = require('./reference/trend');
const run = (ms, more = {}) => ({ at: 'x', open: { 'Ref A': { cold: ms, warm: 20 }, 'Ref B': { cold: 80, warm: 20 } }, whole: Object.assign({ scan: 300, health: 900, map: 100 }, more), sandbox: { 'Ref A': { ms: 5000 } } });
check('trend: every figure of a run, by name', Object.keys(figures(run(100))).join() === 'open Ref A,open again Ref A,open Ref B,open again Ref B,scan,health,map,explore Ref A');
check('trend: slower is half as long again and a tenth of a second more, the worst first; less than either is as it was', JSON.stringify(slower(run(100), run(260, { scan: 440, map: 190, health: 2000 })).map((x) => [x.name, x.was, x.now])) === JSON.stringify([['health', 900, 2000], ['open Ref A', 100, 260]]), slower(run(100), run(260, { scan: 440, map: 190, health: 2000 })));
check('trend: a figure only one of the two has says nothing', slower({ open: {} }, run(100)).length === 0 && slower(null, run(100)).length === 0);
