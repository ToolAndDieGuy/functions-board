// Plain-English version diffs (0.16.0). Run: node --test tests/ver_diff.test.js
const { condSummary, VER_DOMAINS, VER_OK_ACTS, diffConfigs, diffSnapshots, fmtDiffDur } = require('./lib/board-lib');
const { check } = require('./lib/check');

// 1. Duration formatting
check('fmtDiffDur formats HH:MM:SS, objects, and numbers cleanly',
  fmtDiffDur('00:15:00') === '15 min'
  && fmtDiffDur({ minutes: 10 }) === '10 min'
  && fmtDiffDur({ hours: 1, minutes: 30 }) === '1 h 30 min'
  && fmtDiffDur(45) === '45 s',
  [fmtDiffDur('00:15:00'), fmtDiffDur({ minutes: 10 }), fmtDiffDur({ hours: 1, minutes: 30 }), fmtDiffDur(45)]);

// 2. Identical configs produce no diffs (even with reordered keys)
const baseAuto = {
  alias: 'Garage Light',
  mode: 'single',
  triggers: [{ trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on', for: '00:10:00' }],
  conditions: [{ condition: 'time', after: '22:00:00', before: '06:00:00' }],
  actions: [{ delay: '00:10:00' }, { action: 'light.turn_on', target: { entity_id: 'light.garage' }, data: { brightness: 120 } }],
};
check('identical configs produce empty diff', diffConfigs(baseAuto, JSON.parse(JSON.stringify(baseAuto)), 'automation').length === 0);

// 3. Delay & trigger `for:` wait changes produce plain-English sentences
const changedAuto = {
  alias: 'Garage Light',
  mode: 'restart',
  triggers: [
    { trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on', for: '00:15:00' },
    { trigger: 'time', at: '07:00:00' },
  ],
  conditions: [{ condition: 'time', after: '21:00:00', before: '06:00:00' }],
  actions: [
    { delay: '00:15:00' },
    { action: 'light.turn_on', target: { entity_id: 'light.garage' }, data: { brightness: 220 } },
    { action: 'notify.mobile_app', data: { message: 'Done' } },
  ],
};
const lines = diffConfigs(baseAuto, changedAuto, 'automation');
const texts = lines.map((l) => l.text);
check('reports run mode change in plain English', texts.some((t) => /Run mode changed from single to restart/i.test(t)), texts);
check('reports wait duration change ("Waits 15 min instead of 10 min")', texts.some((t) => /Waits 15 min instead of 10 min/i.test(t)), texts);
check('reports added time trigger', lines.some((l) => l.kind === 'added' && l.area === 'trigger' && /07:00:00/.test(l.text)), lines);
check('reports time window condition change: what it is now, and what it was', texts.some((t) => /^A condition is now: the time is after 21:00:00 and before 06:00:00 \(it was: the time is after 22:00:00 and before 06:00:00\)$/.test(t)), texts);
check('reports action parameter change (brightness 120 -> 220), the new value first', texts.some((t) => /^light\.turn_on on light\.garage: brightness is 220 instead of 120$/.test(t)), texts);
check('0.16.2 a trigger\'s "for" changed says which trigger, and its new and old lengths', texts.includes('binary_sensor.motion turns on: now needs it to last 15 min instead of 10 min'), texts);
const named = diffConfigs(baseAuto, Object.assign({}, baseAuto, { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.motion', to: 'off', for: '00:10:00' }] }), 'automation', { name: (k) => (k === 'binary_sensor.motion' ? 'Garage motion' : k) }).map((l) => l.text);
check('0.16.2 a changed trigger says what it is now and what it was, by name', JSON.stringify(named) === JSON.stringify(['A trigger is now: Garage motion turns off (it was: Garage motion turns on)']), named);
const step = diffConfigs({ alias: 'S', sequence: [{ wait_for_trigger: [], timeout: '00:05:00' }, { choose: [{ conditions: [] }, { conditions: [] }] }] }, { alias: 'S', sequence: [{ wait_for_trigger: [], timeout: '00:10:00' }, { choose: [{ conditions: [] }, { conditions: [1] }] }] }, 'script').map((l) => l.text);
check('0.16.2 a step\'s words start with a capital, and a choice counts its options', JSON.stringify(step) === JSON.stringify(['Wait for a trigger: gives up after 10 min instead of 5 min', 'A choice of 2 options, option 2: Added condition: a condition']), step);
check('reports added action', lines.some((l) => l.kind === 'added' && l.area === 'action' && /notify\.mobile_app/.test(l.text)), lines);

// 4. Helper diffs (input_select options, timer duration, input_number range)
const selDiff = diffConfigs({ name: 'Mode', options: ['Home', 'Away'] }, { name: 'Mode', options: ['Home', 'Vacation'] }, 'input_select');
check('helper option additions and removals are listed plainly',
  selDiff.some((l) => l.kind === 'added' && /Vacation/.test(l.text))
  && selDiff.some((l) => l.kind === 'removed' && /Away/.test(l.text)),
  selDiff);

const timerDiff = diffConfigs({ name: 'Fan timer', duration: '00:05:00' }, { name: 'Fan timer', duration: '00:20:00' }, 'timer');
check('timer duration change reads plainly', timerDiff.some((l) => /Waits 20 min instead of 5 min/i.test(l.text)), timerDiff);

// 5. Full snapshot diff: added member, removed member, changed item, layout change
const snapA = {
  members: ['automation.a', 'input_boolean.old'],
  items: {
    'automation.a': { dom: 'automation', name: 'A', cfg: baseAuto },
    'input_boolean.old': { dom: 'input_boolean', name: 'Old Flag', cfg: { name: 'Old Flag' } },
  },
  layout: { nodes: { 'automation.a': { x: 0, y: 0 } } },
};
const snapB = {
  members: ['automation.a', 'script.new_one'],
  items: {
    'automation.a': { dom: 'automation', name: 'A', cfg: changedAuto },
    'script.new_one': { dom: 'script', name: 'New Script', cfg: { alias: 'New Script', sequence: [] } },
  },
  layout: { nodes: { 'automation.a': { x: 100, y: 50 } } },
};
const sd = diffSnapshots(snapA, snapB);
check('diffSnapshots detects added, removed, changed items and layout change',
  sd.items.some((x) => x.key === 'script.new_one' && x.status === 'added')
  && sd.items.some((x) => x.key === 'input_boolean.old' && x.status === 'removed')
  && sd.items.some((x) => x.key === 'automation.a' && x.status === 'changed' && x.lines.length >= 4)
  && sd.layoutChanged === true,
  sd);

// (0.38.0rc13) one made from a blueprint: its inputs, one line each; made from one on one side only, that alone
{
  const bp = (path, input) => ({ id: '1', alias: 'Porch', use_blueprint: { path, input } });
  const lines = (a, b) => diffConfigs(a, b, 'automation').map((l) => l.text);
  const inp = lines(bp('a/motion.yaml', { wait: 120, light: 'light.a' }), bp('a/motion.yaml', { wait: 60, light: 'light.a' }));
  check('0.38.0rc13 a blueprint automation: the input that changed is named, with both values', inp.length === 1 && /Wait/.test(inp[0]) && /120/.test(inp[0]) && /60/.test(inp[0]), inp);
  const other = lines(bp('a/motion.yaml', {}), bp('b/other.yaml', {}));
  check('0.38.0rc13 ... another blueprint is said by both names', other.length === 1 && /b\/other\.yaml/.test(other[0]) && /a\/motion\.yaml/.test(other[0]), other);
  const own = { id: '1', alias: 'Porch', triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ delay: 5 }] };
  const gone = lines(bp('a/motion.yaml', {}), own), now = lines(own, bp('a/motion.yaml', {}));
  check('0.38.0rc13 ... a blueprint on one side only is one line saying so, not every step as new', gone.length === 1 && /Steps of its own/.test(gone[0]) && now.length === 1 && /^Made from the blueprint a\/motion\.yaml/.test(now[0]), [gone, now]);
}

// 0.16.2 a sun trigger's offset written as a mapping or in seconds reads as a duration, not "[object Object]"
{
  const sunA = { alias: 'Porch', triggers: [{ trigger: 'sun', event: 'sunset', offset: { minutes: -30 } }], actions: [] };
  const sunB = { alias: 'Porch', triggers: [{ trigger: 'sun', event: 'sunset', offset: { minutes: -45 } }], actions: [] };
  const sunC = { alias: 'Porch', triggers: [{ trigger: 'sun', event: 'sunrise', offset: 900 }], actions: [] };
  const t1 = diffConfigs(sunA, sunB, 'automation').map((l) => l.text).join(' | ');
  const t2 = diffConfigs(sunA, sunC, 'automation').map((l) => l.text).join(' | ');
  check('0.16.2 a sun offset as a mapping or seconds reads as a duration', /-45 min/.test(t1) && /-30 min/.test(t1) && /\+15 min/.test(t2) && !/object/.test(t1 + t2), [t1, t2]);
}

// an MQTT trigger as Home Assistant's editor writes it since 2026.12 (its topic under options) is the same trigger
{
  const a = { triggers: [{ trigger: 'mqtt', topic: 'home/gate' }], actions: [] }, b = { triggers: [{ trigger: 'mqtt', options: { topic: 'home/gate' } }, { trigger: 'mqtt', options: { topic: 'home/door' } }], actions: [] };
  const d = diffConfigs(a, b, 'automation');
  check('an MQTT trigger rewritten with its topic under options is the same trigger (said as updated, not removed and added), and one added is named by its topic', d.filter((x) => x.kind === 'added').length === 1 && /home\/door/.test(d.find((x) => x.kind === 'added').text) && !d.some((x) => x.kind === 'removed'), d);
}
// (0.37.0) which automations are on is part of a version
{
  const cfg = { alias: 'Gate', triggers: [], actions: [] };
  const it = (on) => ({ members: ['automation.gate'], items: { 'automation.gate': Object.assign({ dom: 'automation', id: 'g', name: 'Gate', cfg }, on === undefined ? {} : { on }) } });
  const off = diffSnapshots(it(true), it(false)), on = diffSnapshots(it(false), it(true));
  check('0.37.0 an automation on in one version and off in the other is said, by itself (its config the same)', off.items.length === 1 && off.items[0].lines.length === 1 && off.items[0].lines[0].text === 'Turned off' && on.items[0].lines[0].text === 'Turned on', { off, on });
  check('0.37.0 ... and nothing is said where a version doesn\'t say (one saved before versions kept it)', diffSnapshots(it(undefined), it(false)).items.length === 0 && diffSnapshots(it(true), it(true)).items.length === 0);
}
// (0.38.0) what a version keeps besides configs: a setting's value, what the registry keeps of a piece, scenes, and
// the saved checks; each said only where both sides say
{
  const reg = (more) => Object.assign({ name: null, icon: null, area_id: null, categories: {}, labels: [], hidden_by: null, disabled_by: null, aliases: [] }, more);
  const snap = (item, more) => Object.assign({ fmt: 2, members: ['input_number.limit'], items: { 'input_number.limit': Object.assign({ dom: 'input_number', id: 'limit', name: 'Limit', cfg: { name: 'Limit', min: 0, max: 10 } }, item) } }, more);
  const texts = (d) => d.items.flatMap((x) => x.lines.map((l) => l.area + ': ' + l.text));
  const v = diffSnapshots(snap({ value: '3' }), snap({ value: '7' }));
  check('0.38.0 a setting whose value differs is said with both values (to the newer, from the older), and one a side doesn\'t keep says nothing',
    JSON.stringify(texts(v)) === JSON.stringify(['value: Its value is 7 instead of 3']) && diffSnapshots(snap({}), snap({ value: '7' })).items.length === 0 && diffSnapshots(snap({ value: 7 }), snap({ value: '7' })).items.length === 0, texts(v));
  const r = diffSnapshots(snap({ reg: reg({ name: 'Old', labels: ['a', 'b'], aliases: ['x'] }) }), snap({ reg: reg({ name: 'New', icon: 'mdi:star', area_id: 'kitchen', labels: ['b', 'a', 'c'], hidden_by: 'user', categories: { helpers: 'c1' } }) }));
  check('0.38.0 what the registry keeps of a piece is said a setting a line: its name, icon, area, category, other labels (in any order), voice names, hidden',
    JSON.stringify(texts(r)) === JSON.stringify(['reg: Renamed from "Old" to "New"', 'reg: Its icon changed', 'reg: In another area', 'reg: Filed under another category', 'reg: Its other labels changed', 'reg: Its voice names changed', 'reg: Hidden']), texts(r));
  check('0.38.0 ... nothing where it is the same, or where a version from before doesn\'t keep it', diffSnapshots(snap({ reg: reg({ labels: ['a', 'b'] }) }), snap({ reg: reg({ labels: ['b', 'a'] }) })).items.length === 0 && diffSnapshots(snap({}), snap({ reg: reg({ name: 'New' }) })).items.length === 0);
  const sc = (entities, name) => ({ fmt: 2, members: ['scene.evening'], items: { 'scene.evening': { dom: 'scene', id: 's1', name: 'Evening', cfg: { id: 's1', name: name || 'Evening', entities } } } });
  const s = diffSnapshots(sc({ 'light.a': { state: 'on' }, 'light.b': { state: 'on', brightness: 100 } }), sc({ 'light.b': { state: 'on', brightness: 200 }, 'light.c': { state: 'off' } }, 'Late evening'), { name: (k) => ({ 'light.a': 'Lamp A', 'light.b': 'Lamp B', 'light.c': 'Lamp C' }[k] || k) });
  check('0.38.0 a scene is compared by what it sets: an entity it no longer sets, one it sets differently, one it now sets too, and its name',
    JSON.stringify(texts(s)) === JSON.stringify(['alias: Renamed from "Evening" to "Late evening"', 'action: No longer sets Lamp A', 'action: Sets Lamp B differently', 'action: Now also sets Lamp C']), texts(s));
  const c1 = [{ id: 'c1', name: 'Opens', steps: [{ a: 1 }] }];
  check('0.38.0 saved checks that differ are said (by themselves: no piece changed), only where both versions keep them',
    diffSnapshots(snap({}, { checks: c1 }), snap({}, { checks: [] })).checksChanged === true && diffSnapshots(snap({}, { checks: c1 }), snap({}, { checks: c1 })).checksChanged === false && diffSnapshots(snap({}), snap({}, { checks: c1 })).checksChanged === false);
}
// (0.38.0rc13) an audit's: nothing said to have changed that didn't
{
  const auto = (more) => Object.assign({ alias: 'Gate', triggers: [], actions: [] }, more), said = (a, b) => diffConfigs(a, b, 'automation').map((l) => l.text);
  check('0.38.0rc13 how many runs at once, written out as what it is when not written, is no change', said(auto({ mode: 'queued' }), auto({ mode: 'queued', max: 10 })).length === 0 && said(auto({ mode: 'queued' }), auto({ mode: 'queued', max: 5 })).length === 1 && said(auto({ mode: 'queued' }), auto({ mode: 'queued', max: 10, alias: 'Other' })).length === 1);
  const act = (data) => auto({ actions: [{ action: 'light.turn_on', target: { entity_id: 'light.a' }, data }] }), t = said(act('{{ dict(brightness=10) }}'), act('{{ dict(brightness=20) }}'));
  check('0.38.0rc13 an action whose data is one template is said as a template that changed, not a letter a line', t.length === 1 && /template/i.test(t[0]), t);
  const lay = (layout) => ({ fmt: 2, members: [], items: {}, layout });
  check('0.38.0rc13 a layout with only what is empty, the direction it has anyway or a pause more is the same layout', diffSnapshots(lay({ nodes: { a: { x: 1 } } }), lay({ nodes: { a: { x: 1 } }, frames: [], dir: 'right', paused: ['automation.a'], holds: ['x'], group: null })).layoutChanged === false
    && diffSnapshots(lay(null), lay({ frames: [] })).layoutChanged === false && diffSnapshots(lay({ nodes: { a: { x: 1 } } }), lay({ nodes: { a: { x: 2 } } })).layoutChanged === true && diffSnapshots(lay({}), lay({ dir: 'down' })).layoutChanged === true);
  const shared = require('./shared/layout.json').cases, off = shared.filter((c) => diffSnapshots(lay(c.was), lay(c.now)).layoutChanged === c.same).map((c) => c.name);
  check('0.38.0rc13 two layouts are the same to the board when they are to the integration (tests/shared/layout.json)', shared.length > 5 && !off.length, off);
  check('0.38.0rc13 on a saved version\'s tab the way out of YAML and the Blueprints page open; nothing that changes the function does', ['yaml-move', 'yaml-copy', 'yaml-make', 'bp-open'].every((a) => VER_OK_ACTS.test(a)) && !['remove', 'pause', 'frame', 'on-all'].some((a) => VER_OK_ACTS.test(a)));
  check('0.38.0rc13 a scene only a deleted version had is among what may go with it', VER_DOMAINS.has('scene'));
}

// 0.38.0rc21 (an outside bug hunt): the same steps in another order is said, beside a rename too; durations to the ms
{
  const on = { action: 'light.turn_on', target: { entity_id: 'light.porch' } }, off = Object.assign({}, on, { action: 'light.turn_off' });
  const said = (a, b) => diffConfigs(a, b, 'automation').map((x) => x.text);
  const both = said({ alias: 'A', actions: [on, off] }, { alias: 'B', actions: [off, on] });
  check('0.38.0rc21 steps in another order are said, beside a rename too (a rename hid it)', both.length === 2 && both.some((t) => /another order/.test(t)) && said({ actions: [on, off] }, { actions: [off, on] }).join() === both.find((t) => /another order/.test(t)), both);
  check('0.38.0rc21 ... and a step put between two others is no reorder', !said({ actions: [on, off] }, { actions: [on, { delay: 1 }, off] }).some((t) => /another order/.test(t)));
  const ms = said({ actions: [{ delay: { milliseconds: 250 } }] }, { actions: [{ delay: { milliseconds: 900 } }] });
  check('0.38.0rc21 a wait of milliseconds is said in milliseconds ("0 s instead of 0 s")', ms.length === 1 && /900 ms/.test(ms[0]) && /250 ms/.test(ms[0]) && fmtDiffDur(1.5) === '1 s 500 ms' && fmtDiffDur(0) === '0 s' && fmtDiffDur('00:15:00') === '15 min', ms);
}

// (0.39.0b8) what a step goes by is named: a helper that holds the time or the limit, by its name rather than its ID
{
  const { trigSummary, condSummary } = require('./lib/board-lib');
  const nm = (id) => ({ 'input_datetime.wake_up': 'Wake-up time', 'input_number.low': 'Low limit', 'sensor.t': 'Temperature' }[id] || id);
  const said = [trigSummary({ trigger: 'time', at: 'input_datetime.wake_up' }, nm), trigSummary({ trigger: 'time', at: ['06:30:00', { entity_id: 'input_datetime.wake_up', offset: '-00:10:00' }] }, nm),
    trigSummary({ trigger: 'numeric_state', entity_id: 'sensor.t', below: 'input_number.low' }, nm), condSummary({ condition: 'numeric_state', entity_id: 'sensor.t', above: 'input_number.low', below: 30 }, nm), condSummary({ condition: 'time', after: 'input_datetime.wake_up', before: '22:00:00' }, nm)];
  check('0.39.0b8 a time or a limit kept in a helper is said by the helper\'s name', said.every((t) => !/input_(datetime|number)\./.test(t)) && /Wake-up time/.test(said[0]) && /06:30:00, Wake-up time \(/.test(said[1]) && /Low limit/.test(said[2]) && /Low limit/.test(said[3]) && /after Wake-up time and before 22:00:00/.test(said[4]), said);
}

// 0.39.0b10: what changed inside a step that holds others, or in a group of conditions, is said ("Changed action: a choice of 2 options" was
// all there was, whatever had changed)
{
  const NAMES = { 'climate.hvac': 'Hvac', 'light.a': 'Lamp', 'cover.door': 'Door', 'binary_sensor.m': 'Motion' }, name = (k) => NAMES[k] || k;
  const is = (s, e = 'climate.hvac') => ({ condition: 'state', entity_id: e, state: s }), on = { action: 'light.turn_on', target: { entity_id: 'light.a' } }, off = { action: 'light.turn_off', target: { entity_id: 'light.a' } }, wait = (n) => ({ delay: { minutes: n } });
  const steps = (a, b) => diffConfigs({ alias: 'S', sequence: a }, { alias: 'S', sequence: b }, 'script', { name }).map((l) => l.text);
  const conds = (a, b) => diffConfigs({ alias: 'S', conditions: a }, { alias: 'S', conditions: b }, 'automation', { name }).map((l) => l.text);
  const eq = (got, want) => JSON.stringify(got) === JSON.stringify(want);
  const iff = [steps([{ if: [is('off')], then: [on, wait(10)] }], [{ if: [is('heat')], then: [on, wait(5)], else: [off] }])];
  check('0.39.0b10 in an if-then: its condition, its steps and its else, each a line', eq(iff[0], ['An if-then: A condition is now: Hvac is heat (it was: Hvac is off)', 'An if-then: Waits 5 min instead of 10 min', 'An if-then, else: Added action: light.turn_off on Lamp']), iff[0]);
  const opt = (c, ...s) => ({ conditions: [is(c)], sequence: s }), ch = (o, d) => [Object.assign({ choose: o }, d ? { default: d } : {})];
  const choose = [steps(ch([opt('off', on), opt('on', wait(1))]), ch([opt('off', on), opt('on', wait(3))], [off])), steps(ch([opt('off', on)]), ch([opt('heat', off), opt('off', on)])), steps(ch([opt('off', on), opt('heat', off)]), ch([opt('heat', off), opt('off', on)])), steps(ch([opt('off', on)]), ch([opt('heat', off), opt('off', on, wait(2))])), steps(ch([opt('off', on), opt('heat', off)]), ch([opt('off', on)]))];
  check('0.39.0b10 in a choice: which option, and what when none fits; one put before the others is one more, not every one changed; their order', eq(choose, [['A choice of 2 options, option 2: Waits 3 min instead of 1 min', 'A choice of 2 options, when none fits: Added action: light.turn_off on Lamp'], ['A choice of 2 options: Added option: If Hvac is heat: light.turn_off on Lamp'], ['A choice of 2 options: Its options are in another order'], ['A choice of 2 options, option 2: Added action: wait 2 min', 'A choice of 2 options: Added option: If Hvac is heat: light.turn_off on Lamp'], ['A choice of 1 option: Removed option: If Hvac is heat: light.turn_off on Lamp']]), choose);
  const rest = [steps([{ repeat: { count: 3, sequence: [wait(1)] } }], [{ repeat: { count: 5, sequence: [wait(2)] } }]), steps([{ repeat: { count: 3, sequence: [on] } }], [{ repeat: { while: [is('off')], sequence: [on] } }]),
    steps([{ parallel: [on, [off, wait(1)]] }], [{ parallel: [on, [off, wait(9)]] }]), steps([{ wait_for_trigger: [{ trigger: 'state', entity_id: 'binary_sensor.m', to: 'on' }] }], [{ wait_for_trigger: [{ trigger: 'state', entity_id: 'binary_sensor.m', to: 'off' }] }]),
    steps(ch([opt('off', { if: [is('open', 'cover.door')], then: [wait(1)] })]), ch([opt('off', { if: [is('open', 'cover.door')], then: [wait(7)] })]))];
  check('0.39.0b10 ... in a repeat, steps side by side, a wait\'s trigger, and a step in a step in a step', eq(rest, [['A repeat: Repeats 5 times instead of 3', 'A repeat: Waits 2 min instead of 1 min'], ['A repeat: How often it repeats is decided another way', 'A repeat: Added condition: Hvac is off'], ['Steps run side by side: Waits 9 min instead of 1 min'], ['Wait for a trigger: A trigger is now: Motion turns off (it was: Motion turns on)'], ['A choice of 1 option, option 1: Waits 7 min instead of 1 min']]), rest);
  const grp = (k, ...l) => [{ condition: k, conditions: l }];
  const groups = [conds(grp('not', is('off')), grp('not', is('heat'))), conds(grp('or', is('off')), grp('or', is('off'), is('on', 'light.a'))), conds([{ or: [is('off'), is('on', 'light.a')] }], [{ or: [is('off')] }]), conds([], grp('not', is('off'))), conds(grp('and', is('off'), is('on', 'light.a')), grp('or', is('off'), is('on', 'light.a')))];
  check('0.39.0b10 in a group of conditions: the one that changed, or was added or taken out, and what the group asks; a group is said by what is in it', eq(groups, [['A condition is now: Hvac is heat (it was: Hvac is off)'], ['Added to a group of conditions (one is enough): Lamp is on'], ['Removed from a group of conditions (one is enough): Lamp is on'], ['Added condition: not (Hvac is off)'], ['Added condition: Hvac is off or Lamp is on', 'Removed condition: Hvac is off and Lamp is on']]), groups);
  const deep = condSummary({ and: [{ or: [is('off'), is('on', 'light.a')] }, is('open', 'cover.door')] }, name), many = condSummary({ condition: 'or', conditions: [1, 2, 3, 4].map(() => is('off')) }, name);
  check('0.39.0b10 ... one group in another is in brackets, and more than three are counted', deep === '(Hvac is off or Lamp is on) and Door is open' && many === 'any of 4 conditions', [deep, many]);
  const named = [steps([on], [Object.assign({ alias: 'Lamp on' }, on)]), steps([Object.assign({ alias: 'Lamp on' }, on)], [on]), steps([is('off'), on], [is('heat'), on]), conds(['{{ 1 }}'], ['{{ 2 }}'])];
  check('0.39.0b10 a step given a name is the same step; a condition among the steps is a condition; a template in its short form is one that changed', eq(named, [['light.turn_on on Lamp is now called "Lamp on"'], ['light.turn_on on Lamp is no longer called "Lamp on"'], ['A condition is now: Hvac is heat (it was: Hvac is off)'], ['The template of a condition changed: a template is true']]), named);
  // (a step said by what is in it, for a box's Overview)
  const { stepLines, actSummary } = require('./lib/board-lib');
  const say = (x) => { const s = actSummary(x, name); return s.charAt(0).toUpperCase() + s.slice(1); }, lines = (x) => stepLines(x, name, say), Off = (x) => Object.assign({ enabled: false }, x);
  const held = [lines({ if: [is('off'), { or: [is('on', 'light.a'), is('open', 'cover.door')] }], then: [wait(1), wait(2), wait(3)], else: [wait(4)] }), lines({ if: ['off', 'heat', 'cool', 'dry'].map((s) => is(s)), then: [] }), lines({ if: [is('off'), Off(is('heat'))], then: [Off(wait(1)), wait(2)] }),
    lines({ choose: [opt('off', wait(1)), opt('heat', wait(2)), Object.assign(opt('dry', wait(3)), { alias: 'Damp' }), Off(opt('cool', wait(4)))], default: [wait(5)] })];
  check('0.39.0b10 an if-then and a choice in lines: when, what, and what otherwise; an option by its name; what is switched off is left out', eq(held, [['If Hvac is off and (Lamp is on or Door is open): wait 1 min, wait 2 min, 1 more step', 'Otherwise: wait 4 min'], ['If Hvac is off, Hvac is heat and 2 more: nothing'], ['If Hvac is off: wait 2 min'],
    ['If Hvac is off: wait 1 min', 'Otherwise, if Hvac is heat: wait 2 min', 'Damp: wait 3 min', 'Otherwise: wait 5 min']]), held);
  const open = { trigger: 'state', entity_id: 'cover.door', to: 'open' }, more = [{ repeat: { count: 3, sequence: [wait(1)] } }, { repeat: { for_each: ['a', 'b'], sequence: [wait(1)] } }, { repeat: { while: [is('off')], sequence: [wait(1)] } }, { repeat: { until: [is('off')], sequence: [wait(1)] } }, { parallel: [wait(1), { sequence: [wait(2)] }] },
    { sequence: [wait(1), wait(2)] }, { wait_for_trigger: [open, Off(open)], timeout: '00:05:00' }, { wait_for_trigger: open }, '{{ 1 }}', { alias: 'When dark', if: [is('off')], then: [wait(1)] }, { if: [is('off')], then: [Object.assign({ alias: 'Alice\'s lamp' }, on)] }].map(lines);
  check('0.39.0b10 ... a repeat, steps side by side, a wait, a template alone; a step somebody named is its name, as they wrote it', eq(more, [['3 times: wait 1 min'], ['For each of a, b: wait 1 min'], ['While Hvac is off: wait 1 min'], ['Until Hvac is off: wait 1 min'], ['At once: wait 1 min, wait 2 min'],
    ['Wait 1 min', 'Wait 2 min'], ['Wait for: Door turns open (at most 5 min)'], ['Wait for: Door turns open'], ['Check that a template is true'], ['When dark'], ['If Hvac is off: Alice\'s lamp']]), more);
  const whole = [steps([on], [on, { if: [is('off')], then: [off], else: [wait(1)] }]), steps([on, { wait_for_trigger: open }], [on]), steps([on], [on, { choose: ['off', 'heat', 'cool', 'dry'].map((s) => opt(s, wait(1))) }]), steps([on], [on, off])];
  check('0.39.0b10 a step added or taken out is said by what is in it, three lines at most', eq(whole, [['Added action: If Hvac is off: light.turn_off on Lamp. Otherwise: wait 1 min'], ['Removed action: Wait for: Door turns open'], ['Added action: If Hvac is off: wait 1 min. Otherwise, if Hvac is heat: wait 1 min. Otherwise, if Hvac is cool: wait 1 min. And 1 more'],
    ['Added action: light.turn_off on Lamp']]), whole);
  let odd = null;
  try { odd = [null, 5, { choose: null }, { choose: [null, {}] }, { repeat: null }, { repeat: {} }, { if: 'x' }, { parallel: [null, [null]] }, { sequence: 'y' }, { wait_for_trigger: [null] }].map(lines).filter((l) => l.length && l.every((t) => typeof t === 'string' && t)).length; } catch (e) { odd = String(e); }
  check('0.39.0b10 ... and one written wrongly still has its line', odd === 10, odd);
  try { odd = steps([{ choose: 'x' }, { repeat: null }, { if: 'x', then: null }, null, 5], [{ choose: null }, { repeat: { sequence: 'y' } }, { if: 'y', then: 'z' }, undefined, 6]).length; } catch (e) { odd = String(e); }
  check('0.39.0b10 ... and steps written wrongly stop nothing', typeof odd === 'number' && odd > 0, odd);
}

// (0.39.2) two long templates that part late read the same when both were cut at the end
{
  const t = (h) => `{% set value = as_datetime(state_attr('sun.sun', 'next_setting')) %}\n{{ value - timedelta(hours=${h}) }}`, said = diffConfigs({ state: t(16) }, { state: t(17) }, 'helper', {}).map((x) => x.text);
  check('0.39.2 a long template changed near its end: what is said has the part that is another', said.length === 1 && /hours=16/.test(said[0]) && /hours=17/.test(said[0]) && said[0].length < 120, said);
  const short = diffConfigs({ state: 'a' }, { state: 'b' }, 'helper', {}).map((x) => x.text), grown = diffConfigs({ state: t(16) }, { state: t(16) + ' or something' }, 'helper', {}).map((x) => x.text);
  check('0.39.2 ... short ones are told whole, and one that only goes on has what was added', /changed from a to b$/.test(short[0]) && /or something/.test(grown[0]), [short, grown]);
}
