// Pure library tests for lib/tune.js (0.24.0): lossless round-trip across real configs,
// single-path in-place edits, duration parsing/formatting, blueprint inputs, and !input expansion.
const fs = require('fs');
const path = require('path');
const { check, test } = require('./lib/check');
const assert = require('node:assert');
const {
  Sandbox, canon, expandBlueprint, formatDurBack, getAt, parseDur, pathKey,
  tuneApply, tuneBlueprintInputs, tuneInspect,
} = require('./lib/board-lib');

const GARAGE = JSON.parse(fs.readFileSync(path.join(__dirname, 'board', 'garage.json'), 'utf8'));

// 1. Duration parsing and round-trip formatting
{
  check('Fractional durations stay in the native editor without rounding',
    parseDur(0.75) === null && parseDur('1.01') === null && parseDur({ minutes: 2, milliseconds: 500 }) === null
    && parseDur({ milliseconds: 2000 }).s === 2);
  const dObj = parseDur({ minutes: 5 });
  check('parseDur parses object duration', dObj && dObj.h === 0 && dObj.m === 5 && dObj.s === 0 && dObj.kind === 'object', dObj);
  const dHms = parseDur('01:15:30');
  check('parseDur parses HH:MM:SS string', dHms && dHms.h === 1 && dHms.m === 15 && dHms.s === 30 && dHms.kind === 'hms', dHms);
  const dNum = parseDur(90);
  check('parseDur parses numeric seconds', dNum && dNum.h === 0 && dNum.m === 1 && dNum.s === 30 && dNum.kind === 'number', dNum);
  check('parseDur ignores template durations', parseDur('{{ states("input_number.wait") }}') === null && parseDur({ minutes: '{{ x }}' }) === null);

  check('formatDurBack keeps object shape', canon(formatDurBack({ h: 0, m: 10, s: 0 }, { minutes: 5 })) === canon({ minutes: 10 }));
  check('formatDurBack adds hours when needed on object shape', canon(formatDurBack({ h: 1, m: 5, s: 0 }, { minutes: 5 })) === canon({ hours: 1, minutes: 5 }));
  check('formatDurBack keeps HH:MM:SS string shape', formatDurBack({ h: 0, m: 10, s: 5 }, '00:05:00') === '00:10:05');
  check('formatDurBack keeps numeric seconds shape', formatDurBack({ h: 0, m: 2, s: 15 }, 60) === 135);
}

// 2. Lossless round-trip across every garage.json automation & script + tricky config shapes
{
  const corpus = [
    ...Object.values(GARAGE.autos || {}),
    ...Object.values(GARAGE.scripts || {}),
    // single-object trigger/condition/action + unknown fields + templates + nested choose/if/repeat/parallel
    {
      id: 'tricky1',
      alias: 'Tricky automation',
      description: 'Keep everything intact',
      mode: 'queued',
      max: 5,
      max_exceeded: 'silent',
      trace: { stored_traces: 10 },
      trigger: { trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: { minutes: 5 }, custom_key: { nested: [1, 2] } },
      condition: { condition: 'numeric_state', entity_id: 'sensor.temp', above: 20, below: 30 },
      action: [
        {
          if: [{ condition: 'state', entity_id: 'input_boolean.auto', state: 'on' }],
          then: [
            { delay: '00:02:00' },
            { action: 'light.turn_on', target: { entity_id: 'light.garage' }, data: { brightness_pct: 80, effect: 'none' } },
          ],
          else: [{ wait_template: '{{ is_state("light.garage", "off") }}', timeout: 30, continue_on_timeout: false }],
        },
        {
          choose: [{
            conditions: ['{{ states("sensor.temp") | float > 25 }}'],
            sequence: [{ repeat: { count: 3, sequence: [{ action: 'switch.toggle', target: { entity_id: 'switch.fan' } }] } }],
          }],
          default: [{ event: 'custom_ev', event_data: { k: 'v' } }],
        },
        { unknown_future_step: { foo: 'bar' } },
      ],
    },
    // blueprint stored config
    {
      id: 'bp1',
      alias: 'Hall motion light',
      use_blueprint: {
        path: 'homeassistant/motion_light.yaml',
        input: { motion_entity: 'binary_sensor.hall_motion', light_target: { entity_id: 'light.hall' }, no_motion_wait: 120 },
      },
    },
  ];
  const bad = corpus.filter((cfg) => canon(tuneApply(cfg, {})) !== canon(cfg));
  check('tuneApply(cfg, {}) is strictly lossless across all corpus configs', corpus.length >= 6 && bad.length === 0, bad.map((x) => x.alias || x.id));

  // Mutating returned clone never touches original
  const tricky = corpus[corpus.length - 2];
  const patched = tuneApply(tricky, [{ path: ['trigger', 'for'], value: { minutes: 10 } }]);
  check('tuneApply does not mutate original config', tricky.trigger.for.minutes === 5 && patched.trigger.for.minutes === 10);
  // Only the edited path differs; unknown keys stay untouched
  const reverted = tuneApply(patched, [{ path: ['trigger', 'for'], value: { minutes: 5 } }]);
  check('reverting the single edited path reproduces exact original (unknown keys preserved)',
    canon(reverted) === canon(tricky) && patched.trace.stored_traces === 10 && patched.trigger.custom_key.nested[1] === 2 && patched.action[2].unknown_future_step.foo === 'bar');
}

// 3. tuneInspect finds tunable fields, templates, broken refs, single-object paths, and step enable toggles
{
  const cfg = {
    id: 'a1',
    alias: 'Door watcher',
    mode: 'single',
    triggers: [
      { trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: { minutes: 5 } },
      { trigger: 'numeric_state', entity_id: 'sensor.temp', above: 25 },
      { trigger: 'template', value_template: '{{ is_state("binary_sensor.motion", "on") }}' },
    ],
    conditions: [
      { condition: 'state', entity_id: 'input_boolean.auto_close', state: 'on', enabled: false },
    ],
    actions: [
      { delay: '00:01:00' },
      { action: 'light.turn_on', target: { entity_id: 'light.gone_bulb' }, data: { brightness_pct: 75 } },
      {
        if: [{ condition: 'state', entity_id: 'light.garage', state: 'off' }],
        then: [{ wait_for_trigger: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'closed' }], timeout: 60 }],
      },
    ],
  };
  const view = tuneInspect(cfg, { nameOf: (x) => (x === 'cover.garage_door' ? 'Garage door' : x), brokenSet: new Set(['light.gone_bulb']) });
  const trig0 = view.steps.find((s) => s.id === pathKey(['triggers', 0]));
  const trig2 = view.steps.find((s) => s.id === pathKey(['triggers', 2]));
  const cond0 = view.steps.find((s) => s.id === pathKey(['conditions', 0]));
  const act0 = view.steps.find((s) => s.id === pathKey(['actions', 0]));
  const act1 = view.steps.find((s) => s.id === pathKey(['actions', 1]));
  const nestedWait = view.steps.find((s) => s.id === pathKey(['actions', 2, 'then', 0]));

  check('tuneInspect extracts trigger summary with duration and for field',
    !!trig0 && /Garage door/.test(trig0.summary) && /5 min/.test(trig0.summary)
    && trig0.fields.some((f) => f.key === 'for' && f.kind === 'duration' && f.value.m === 5), trig0);
  check('tuneInspect collects templates on template step without leaking to other steps',
    !!trig2 && trig2.templates.length === 1 && trig0.templates.length === 0, { t2: trig2 && trig2.templates, t0: trig0 && trig0.templates });
  check('tuneInspect marks disabled steps and broken entity refs',
    !!cond0 && cond0.enabled === false && !!act1 && act1.brokenRefs.includes('light.gone_bulb')
    && act1.fields.some((f) => f.key === 'brightness_pct' && f.value === 75), { cond0, act1 });
  check('tuneInspect finds delay and nested wait_for_trigger timeout',
    !!act0 && act0.fields.some((f) => f.key === 'delay' && f.value.m === 1)
    && !!nestedWait && nestedWait.depth === 1 && nestedWait.fields.some((f) => f.key === 'timeout' && f.value.m === 1), { act0, nestedWait });

  // Applying step disable + duration change + re-enabling cond0 by deleting enabled
  const edited = tuneApply(cfg, [
    { path: ['triggers', 0, 'for'], value: formatDurBack({ h: 0, m: 12, s: 0 }, cfg.triggers[0].for) },
    { path: ['conditions', 0, 'enabled'], del: true },
    { path: ['actions', 0, 'enabled'], value: false },
    { path: ['mode'], value: 'restart' },
  ]);
  check('tuneApply patches duration, mode, enable delete, and disable cleanly',
    edited.triggers[0].for.minutes === 12
    && !('enabled' in edited.conditions[0])
    && edited.actions[0].enabled === false
    && edited.mode === 'restart'
    && canon(edited.actions[1]) === canon(cfg.actions[1]), edited);
}

// 4. Blueprint inputs (including collapsible sections) & !input expansion + Sandbox execution
test('blueprint inputs, !input expansion, and Sandbox execution', async () => {
  const bpMeta = {
    name: 'Motion-activated Light',
    domain: 'automation',
    input: {
      motion_entity: { name: 'Motion Sensor', selector: { entity: { domain: 'binary_sensor' } } },
      light_target: { name: 'Light', selector: { target: { entity: { domain: 'light' } } } },
      timing: {
        name: 'Timing',
        collapsed: true,
        input: {
          no_motion_wait: { name: 'Wait time', default: 120, selector: { number: { min: 0, max: 3600 } } },
        },
      },
    },
  };
  const storedInput = { motion_entity: 'binary_sensor.hall_motion', light_target: { entity_id: 'light.hall' }, extra_key: 'keep_me' };
  const inputs = tuneBlueprintInputs(bpMeta, storedInput);
  assert.ok(
    inputs.length === 4
    && inputs[2].key === 'no_motion_wait' && inputs[2].section === 'Timing' && inputs[2].value === 120 && inputs[2].hasDefault
    && inputs[3].key === 'extra_key' && inputs[3].value === 'keep_me',
    JSON.stringify(inputs),
  );

  const rawBp = {
    blueprint: bpMeta,
    mode: 'restart',
    triggers: [{ trigger: 'state', entity_id: { '!input': 'motion_entity' }, to: 'on' }],
    actions: [
      { action: 'light.turn_on', target: '!input light_target' },
      { wait_for_trigger: [{ trigger: 'state', entity_id: '!input motion_entity', from: 'on', to: 'off' }] },
      { delay: { '!input': 'no_motion_wait' } },
      { action: 'light.turn_off', target: { '!input': 'light_target' } },
    ],
  };
  const expanded = expandBlueprint(rawBp, { motion_entity: 'binary_sensor.hall_motion', light_target: { entity_id: 'light.hall' }, no_motion_wait: 30 });
  assert.ok(
    expanded
    && !('blueprint' in expanded)
    && expanded.triggers[0].entity_id === 'binary_sensor.hall_motion'
    && expanded.actions[0].target.entity_id === 'light.hall'
    && expanded.actions[1].wait_for_trigger[0].entity_id === 'binary_sensor.hall_motion'
    && expanded.actions[2].delay === 30,
    JSON.stringify(expanded),
  );

  const expandedDef = expandBlueprint(rawBp, { motion_entity: 'binary_sensor.hall_motion', light_target: { entity_id: 'light.hall' } });
  assert.strictEqual(expandedDef.actions[2].delay, 120);

  // Verify the expanded blueprint runs end-to-end in the Sandbox with the edited wait time (30s)
  const now = Date.parse('2026-06-01T12:00:00Z');
  const states = {
    'binary_sensor.hall_motion': { entity_id: 'binary_sensor.hall_motion', state: 'off', attributes: {}, last_changed: new Date(now).toISOString(), last_updated: new Date(now).toISOString() },
    'light.hall': { entity_id: 'light.hall', state: 'off', attributes: {}, last_changed: new Date(now).toISOString(), last_updated: new Date(now).toISOString() },
    'automation.hall_motion': { entity_id: 'automation.hall_motion', state: 'on', attributes: { friendly_name: 'Hall motion' }, last_changed: new Date(now).toISOString(), last_updated: new Date(now).toISOString() },
  };
  const eng = new Sandbox({ states, items: [{ id: 'automation.hall_motion', cfg: expanded }], now });
  await eng.start();
  await eng.setState('binary_sensor.hall_motion', 'on');
  assert.strictEqual(eng.get('light.hall').state, 'on');
  await eng.setState('binary_sensor.hall_motion', 'off');
  await eng.advance(10000);
  assert.strictEqual(eng.get('light.hall').state, 'on');
  await eng.advance(25000);
  assert.strictEqual(eng.get('light.hall').state, 'off');

  assert.strictEqual(getAt(expanded, ['actions', 0, 'target', 'entity_id']), 'light.hall');
  assert.strictEqual(getAt(expanded, ['nope', 'x']), undefined);
});

{
  const { tunePinIndex, tuneInspect } = require('./lib/board-lib');
  const pins = (actions) => tunePinIndex({ actions }, tuneInspect({ actions }), []);
  const a = { alias: 'First', delay: '00:01:00' }, b = { alias: 'Second', delay: '00:02:00' };
  const before = [...pins([a, b]).values()];
  const after = [...pins([b, { ...a, delay: '00:03:00' }]).values()];
  check('Pin identities follow moved named steps and tolerate a value change', before.length === 2 && before[0] === after[1] && before[1] === after[0]);
  check('Ambiguous or replaced parameters cannot inherit a pin by index', !pins([a, a]).size && ![...pins([b]).values()].includes(before[0]));
}

{
  const { tunePinIndex, tuneInspect } = require('./lib/board-lib');
  const pins = (path) => {
    const cfg = { use_blueprint: { path, input: {} } };
    return tunePinIndex(cfg, tuneInspect(cfg), [{ key: 'delay', selector: { number: {} } }]);
  };
  const id = JSON.stringify(['use_blueprint', 'one.yaml', 'delay']);
  check('A blueprint pin belongs to one blueprint and named input', pins('one.yaml').has(id) && !pins('two.yaml').has(id));
}
