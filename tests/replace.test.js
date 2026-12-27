// Pure replacement engine (0.20.0): lib/replace.js. Run: node --test tests/replace.test.js
const { replaceInText, replaceInConfig, replaceInLayout, replaceInChecks, suggestDeviceMapping, ghostDeviceRefs, suggestReplacements } = require('./lib/board-lib');
const { check } = require('./lib/check');

// 1. replaceInText: boundary safety, templates, comma lists, simultaneous swaps
{
  const r1 = replaceInText('sensor.temp', { 'sensor.temp': 'sensor.temp_new' });
  check('exact entity ID is replaced', r1.value === 'sensor.temp_new' && r1.count === 1, r1);

  const r2 = replaceInText('sensor.temp_2 and sensor.temp and my_sensor.temp', { 'sensor.temp': 'sensor.temp_new' });
  check('prefix/suffix neighbours are not corrupted', r2.value === 'sensor.temp_2 and sensor.temp_new and my_sensor.temp' && r2.count === 1, r2);

  const r3 = replaceInText('light.a,light.b, light.a_2', { 'light.a': 'light.x' });
  check('comma-separated entity IDs are replaced cleanly', r3.value === 'light.x,light.b, light.a_2' && r3.count === 1, r3);

  const tpl = "{{ states('sensor.temp') | float > 20 and is_state('binary_sensor.door', 'on') and states.sensor.temp.state != 'unavailable' }}";
  const r4 = replaceInText(tpl, { 'sensor.temp': 'sensor.new_temp', 'binary_sensor.door': 'binary_sensor.front_door' });
  check('Jinja states(), is_state(), and states.<dom>.<id> are all replaced',
    r4.value === "{{ states('sensor.new_temp') | float > 20 and is_state('binary_sensor.front_door', 'on') and states.sensor.new_temp.state != 'unavailable' }}" && r4.count === 3, r4);

  const r5 = replaceInText("{{ states('light.a') }} {{ states('light.b') }}", { 'light.a': 'light.b', 'light.b': 'light.a' });
  check('simultaneous A <-> B swap does not double-replace', r5.value === "{{ states('light.b') }} {{ states('light.a') }}" && r5.count === 2, r5);

  const r6 = replaceInText('sensor.a_b and sensor.a', { 'sensor.a': 'sensor.x', 'sensor.a_b': 'sensor.y' });
  check('longest key wins when one ID is a prefix of another', r6.value === 'sensor.y and sensor.x' && r6.count === 2, r6);

  const r7 = replaceInText('sensor.same', { 'sensor.same': 'sensor.same' });
  check('self-mapping makes no change', r7.value === 'sensor.same' && r7.count === 0, r7);
}

// 2. replaceInConfig: automations, scripts, device_id, root metadata preservation
{
  const cfg = {
    id: '123456',
    alias: 'Watch sensor.old_temp',
    description: 'Uses sensor.old_temp',
    triggers: [
      { trigger: 'state', entity_id: ['sensor.old_temp', 'sensor.old_temp_2'], to: 'on' },
      { trigger: 'device', device_id: 'dev_old', domain: 'binary_sensor', entity_id: 'binary_sensor.old_motion', type: 'motion' },
    ],
    conditions: [
      { condition: 'template', value_template: "{{ states('sensor.old_temp') | float > 10 }}" },
    ],
    actions: [
      { action: 'light.turn_on', target: { entity_id: 'light.old_lamp', device_id: ['dev_old', 'dev_other'] } },
      { action: 'notify.notify', data: { message: "Value: {{ states.sensor.old_temp.state }}" } },
    ],
  };
  const beforeJson = JSON.stringify(cfg);
  const res = replaceInConfig(cfg, {
    'sensor.old_temp': 'sensor.new_temp',
    'binary_sensor.old_motion': 'binary_sensor.new_motion',
    'light.old_lamp': 'light.new_lamp',
  }, { dev_old: 'dev_new' });

  check('input config is not mutated', JSON.stringify(cfg) === beforeJson);
  check('changed is true with accurate entity and device hit counts', res.changed === true && res.entityHits === 5 && res.deviceHits === 2, res);
  check('root id, alias and description are left untouched',
    res.config.id === '123456' && res.config.alias === 'Watch sensor.old_temp' && res.config.description === 'Uses sensor.old_temp', res.config);
  check('array entity_id replaces exact item without touching neighbour',
    res.config.triggers[0].entity_id[0] === 'sensor.new_temp' && res.config.triggers[0].entity_id[1] === 'sensor.old_temp_2', res.config.triggers[0]);
  check('device trigger updates both device_id and entity_id',
    res.config.triggers[1].device_id === 'dev_new' && res.config.triggers[1].entity_id === 'binary_sensor.new_motion', res.config.triggers[1]);
  check('action target updates device_id array and entity_id',
    res.config.actions[0].target.entity_id === 'light.new_lamp' && res.config.actions[0].target.device_id[0] === 'dev_new' && res.config.actions[0].target.device_id[1] === 'dev_other', res.config.actions[0]);
  check('condition template and action message template updated',
    res.config.conditions[0].value_template.includes('sensor.new_temp') && res.config.actions[1].data.message.includes('states.sensor.new_temp.state'), res.config);
  check('places lists every touched top-level section',
    res.places.includes('triggers') && res.places.includes('conditions') && res.places.includes('actions'), res.places);

  const unchanged = replaceInConfig(cfg, { 'sensor.unrelated': 'sensor.other' }, {});
  check('unrelated mapping reports changed: false', unchanged.changed === false && unchanged.entityHits === 0 && unchanged.deviceHits === 0, unchanged);
}

// 3. replaceInLayout: nodes, builders, tools, dismissed cleanup
{
  const lay = {
    nodes: { 'sensor.old': { x: 100, y: 200 }, 'device:d1': { x: 300, y: 400 }, 'light.keep': { x: 10, y: 20 } },
    builders: { 'automation.a': { when: [{ entity: 'sensor.old' }], then: [{ target: 'light.old' }] } },
    tools: [{ kind: 'set', entity: 'sensor.old', state: 'on' }, { kind: 'call', service: 'light.turn_on', target: { entity_id: 'light.old' } }],
    dismissed: [{ k: 'e_missing|sensor.old', at: 1 }, { k: 'd_missing|device:d1', at: 2 }, { k: 'e_unavail|sensor.other', at: 3 }],
  };
  const r = replaceInLayout(lay, { 'sensor.old': 'sensor.new', 'light.old': 'light.new' }, { d1: 'd2' });
  check('layout node positions move to new entity and device keys',
    r.changed && r.layout.nodes['sensor.new'].x === 100 && !r.layout.nodes['sensor.old'] && r.layout.nodes['device:d2'].x === 300 && !r.layout.nodes['device:d1'], r.layout.nodes);
  check('layout builders update entity references inside specs',
    r.layout.builders['automation.a'].when[0].entity === 'sensor.new' && r.layout.builders['automation.a'].then[0].target === 'light.new', r.layout.builders);
  check('layout tools update saved test actions',
    r.layout.tools[0].entity === 'sensor.new' && r.layout.tools[1].target.entity_id === 'light.new', r.layout.tools);
  check('stale dismissals for replaced entity/device are cleared while unrelated ones remain',
    r.layout.dismissed.length === 1 && r.layout.dismissed[0].k === 'e_unavail|sensor.other', r.layout.dismissed);

  const lay2 = { nodes: { 'sensor.old': { x: 10, y: 20 }, 'sensor.new': { x: 50, y: 60 } } };
  const r2 = replaceInLayout(lay2, { 'sensor.old': 'sensor.new' }, {});
  check('existing target node position is preserved over moved old position',
    r2.layout.nodes['sensor.new'].x === 50 && !r2.layout.nodes['sensor.old'], r2.layout.nodes);
}

// 4. replaceInChecks: start, items, steps, expect
{
  const checks = [
    {
      id: 'c1', name: 'Test 1',
      start: { 'sensor.old': 'off', 'sensor.keep': 'on' },
      items: ['automation.a', 'sensor.old'],
      steps: [{ op: 'set', id: 'sensor.old', state: 'on' }, { op: 'dev', dev: 'd1' }],
      expect: [{ id: 'light.old', state: 'on' }],
    },
  ];
  const r = replaceInChecks(checks, { 'sensor.old': 'sensor.new', 'light.old': 'light.new' }, { d1: 'd2' });
  check('saved checks remap start keys, items, steps and expectations',
    r.changed && r.checks[0].start['sensor.new'] === 'off' && !('sensor.old' in r.checks[0].start)
    && r.checks[0].items.includes('sensor.new') && r.checks[0].steps[0].id === 'sensor.new'
    && r.checks[0].steps[1].dev === 'd2' && r.checks[0].expect[0].id === 'light.new', r.checks[0]);
}

// 4b. (0.39.0b3) what a check expects of an attribute, and a rule about one, are renamed with their entity; two attributes
// of one entity are two questions, not one asked twice
{
  const c = { id: 'c2', name: 'Fan', start: { 'climate.old': 'heat' }, items: [], steps: [{ op: 'set', id: 'binary_sensor.hob', state: 'on' }],
    expect: [{ k: 'attr', id: 'climate.old', attr: 'fan_mode', state: 'on' }, { k: 'attr', id: 'climate.old', attr: 'temperature', state: '21' }, { k: 'within', id: 'climate.old', attr: 'fan_mode', is: 'on', other: 'climate.old', otherIs: 'heat', secs: 10 }] };
  const r = replaceInChecks([c], { 'climate.old': 'climate.new' }, {});
  check('saved checks: attributes expected and a rule about one are renamed with their entity, and two attributes of it aren\'t a clash',
    r.changed && !(r.conflicts || []).length && r.checks[0].expect.every((x) => x.id === 'climate.new') && r.checks[0].expect[2].other === 'climate.new' && r.checks[0].expect[0].attr === 'fan_mode' && r.checks[0].expect[2].attr === 'fan_mode', r);
  const two = replaceInChecks([Object.assign({}, c, { expect: [{ k: 'attr', id: 'climate.old', attr: 'fan_mode', state: 'on' }, { k: 'attr', id: 'climate.new', attr: 'fan_mode', state: 'auto' }] })], { 'climate.old': 'climate.new' }, {});
  check('saved checks: ... while the same attribute expected two ways of what would be one entity is', (two.conflicts || []).length === 1 && !two.changed, two);
}

// 5. suggestDeviceMapping: domain+device_class, sole-domain, token overlap, unmatched
{
  const oldEnts = [
    { entity_id: 'sensor.old_plug_power', device_class: 'power', name: 'Old Plug Power' },
    { entity_id: 'sensor.old_plug_energy', device_class: 'energy', name: 'Old Plug Energy' },
    { entity_id: 'switch.old_plug', device_class: 'outlet', name: 'Old Plug' },
    { entity_id: 'sensor.old_plug_signal', device_class: null, name: 'Old Plug Signal RSSI' },
    { entity_id: 'binary_sensor.old_tamper', device_class: 'tamper', name: 'Tamper' },
  ];
  const newEnts = [
    { entity_id: 'sensor.new_plug_power', device_class: 'power', name: 'New Plug Power' },
    { entity_id: 'sensor.new_plug_energy', device_class: 'energy', name: 'New Plug Energy' },
    { entity_id: 'switch.new_plug_relay', device_class: null, name: 'New Plug Relay' },
    { entity_id: 'sensor.new_plug_rssi', device_class: null, name: 'New Plug RSSI' },
  ];
  const m = suggestDeviceMapping(oldEnts, newEnts);
  const byOld = Object.fromEntries(m.map((x) => [x.oldId, x.newId]));
  check('pass 1 matches unique domain + device_class (power & energy)',
    byOld['sensor.old_plug_power'] === 'sensor.new_plug_power' && byOld['sensor.old_plug_energy'] === 'sensor.new_plug_energy', byOld);
  // (0.36.11, W5) what only pass 1 can do: the entity with the device class claims its twin before an unclassed one,
  // read first and named more alike, takes it by its words (the check above passed with pass 1 switched off)
  const first = Object.fromEntries(suggestDeviceMapping(
    [{ entity_id: 'sensor.old_power_meter_reading', device_class: null, name: 'Power meter reading' }, { entity_id: 'sensor.old_w', device_class: 'power', name: 'W' }],
    [{ entity_id: 'sensor.new_power_meter', device_class: 'power', name: 'Power meter' }]).map((x) => [x.oldId, x.newId]));
  check('pass 1 matches unique domain + device_class before names are compared', first['sensor.old_w'] === 'sensor.new_power_meter' && first['sensor.old_power_meter_reading'] === '', first);
  check('pass 2 matches sole entity in domain (switch)',
    byOld['switch.old_plug'] === 'switch.new_plug_relay', byOld);
  check('pass 3 matches remaining same-domain entities by token overlap (rssi)',
    byOld['sensor.old_plug_signal'] === 'sensor.new_plug_rssi', byOld);
  check('unmatched domain is not auto-mapped and same-domain candidates sort first',
    byOld['binary_sensor.old_tamper'] === '' && m.find((x) => x.oldId === 'binary_sensor.old_tamper').auto === false
    && m.find((x) => x.oldId === 'switch.old_plug').candidates[0].domain === 'switch', m);
}

// 6. Hardened boundaries, 32-hex UUIDs, blueprints, scene keys, keep/paused, press checks, and device_class guards
{
  // Uppercase, foo.states.*, trailing .yaml, and digit-containing domains (alert2.*)
  const bt = replaceInText(
    'FOOsensor.tempBAR foo.states.sensor.temp.state pack/sensor.temp.yaml alert2.boiler states.sensor.temp.state',
    { 'sensor.temp': 'sensor.new_temp', 'alert2.boiler': 'alert2.main_boiler' }
  );
  check('boundary guards skip uppercase, foo.states.*, and .yaml paths while matching alert2.* and states.*',
    bt.count === 2
    && bt.value === 'FOOsensor.tempBAR foo.states.sensor.temp.state pack/sensor.temp.yaml alert2.main_boiler states.sensor.new_temp.state',
    bt);

  // 32-hex UUIDs, scene.apply entity keys, use_blueprint.path skip, device_id-only dm, and unmappedEntities guard
  const uOld = '0123456789abcdef0123456789abcdef', uNew = 'fedcba9876543210fedcba9876543210';
  const uSkip = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const cfg = {
    use_blueprint: { path: 'pack/light.old.yaml', input: { tgt: 'light.old' } },
    triggers: [
      { trigger: 'device', device_id: 'on', domain: 'switch', type: 'turned_on', entity_id: uOld },
      { trigger: 'device', device_id: 'dev_old', domain: 'sensor', type: 'bat', entity_id: uSkip },
    ],
    actions: [
      { action: 'scene.apply', data: { state: 'on', entities: { 'light.old': { state: 'on' } } } },
    ],
  };
  const rc = replaceInConfig(
    cfg,
    { 'light.old': 'light.new' },
    { on: 'dev_two', dev_old: 'dev_new' },
    { regMap: { [uOld]: uNew }, unmappedEntities: [uSkip] }
  );
  check('replaceInConfig remaps 32-hex UUIDs and scene keys, skips blueprint path & non-device_id strings & unmapped device triggers',
    rc.config.use_blueprint.path === 'pack/light.old.yaml'
    && rc.config.use_blueprint.input.tgt === 'light.new'
    && rc.config.triggers[0].device_id === 'dev_two'
    && rc.config.triggers[0].entity_id === uNew
    && rc.config.triggers[1].device_id === 'dev_old'
    && rc.config.actions[0].data.state === 'on'
    && !!rc.config.actions[0].data.entities['light.new']
    && !rc.config.actions[0].data.entities['light.old'],
    rc);

  // replaceInLayout keep
  const rl = replaceInLayout(
    { keep: ['sensor.old', 'device:d1'] },
    { 'sensor.old': 'sensor.new', 'automation.old': 'automation.new' },
    { d1: 'd2' }
  );
  check('replaceInLayout remaps the keep list',
    rl.changed && rl.layout.keep[0] === 'sensor.new' && rl.layout.keep[1] === 'device:d2', rl);

  // replaceInChecks press JSON key, event data, run vars, and start collision
  const rck = replaceInChecks([
    {
      id: 'c2', name: 'Press & data',
      // (0.37.2, N17: a start holding both with different states is a conflict now; the same state is one start)
      start: { 'sensor.old': { state: '2', attributes: {} }, 'sensor.new': { state: '2', attributes: {} } },
      items: ['automation.old', 'automation.new'],
      steps: [
        { op: 'press', key: JSON.stringify({ device_id: 'd1', domain: 'zha', type: 'press' }) },
        { op: 'event', type: 'my_ev', data: { entity_id: 'light.old' } },
        { op: 'run', id: 'script.a', vars: { target: 'light.old' } },
      ],
      expect: [],
    },
  ], { 'sensor.old': 'sensor.new', 'light.old': 'light.new', 'automation.old': 'automation.new' }, { d1: 'd2' });
  check('replaceInChecks updates press JSON key, event data, run vars, and deduplicates items/start (the same start)',
    rck.changed
    && JSON.parse(rck.checks[0].steps[0].key).device_id === 'd2'
    && rck.checks[0].steps[1].data.entity_id === 'light.new'
    && rck.checks[0].steps[2].vars.target === 'light.new'
    && rck.checks[0].start['sensor.new'].state === '2'
    && rck.checks[0].items.length === 1,
    rck.checks[0]);

  // suggestDeviceMapping rejects conflicting device_class in Pass 2 & Pass 3
  const dmConflict = suggestDeviceMapping(
    [{ entity_id: 'sensor.room_voltage', device_class: 'voltage', name: 'Room Sensor' }],
    [{ entity_id: 'sensor.room_energy', device_class: 'energy', name: 'Room Sensor' }]
  );
  check('suggestDeviceMapping refuses to auto-map conflicting device_classes',
    dmConflict[0].newId === '' && dmConflict[0].auto === false, dmConflict);
}


// 0.20.1: the subscript form, a deleted device's references, likely replacements
{
  const t = replaceInText(`{{ states.sensor['temp'].state }} {{ states.sensor["temp"] }} {{ states.sensor['temp_2'] }}`, { 'sensor.temp': 'sensor.temp_new' });
  check('0.20.1 states.sensor[\'temp\'] (either quotes) is replaced, its neighbour left alone',
    t.value === `{{ states.sensor['temp_new'].state }} {{ states.sensor["temp_new"] }} {{ states.sensor['temp_2'] }}` && t.count === 2, t);
  const t2 = replaceInText(`{{ states.sensor['door'] }}`, { 'sensor.door': 'binary_sensor.door' });
  check('0.20.1 ... and across domains it names the new domain', t2.value === `{{ states.binary_sensor['door'] }}`, t2);
  const uuid = '0123456789abcdef0123456789abcdef';
  const g = ghostDeviceRefs([{ triggers: [{ trigger: 'device', device_id: 'D1', domain: 'binary_sensor', entity_id: uuid, type: 'opened' }, { trigger: 'device', device_id: 'D1', domain: 'binary_sensor', entity_id: uuid, type: 'closed' }],
    actions: [{ device_id: 'D1', domain: 'light', entity_id: 'light.x', type: 'turn_on' }, { device_id: 'D2', domain: 'light', entity_id: 'light.y', type: 'turn_on' }] }], 'D1');
  check('0.20.1 ghostDeviceRefs: what configs hold next to a gone device, registry IDs too, with their domain and how often',
    JSON.stringify(g) === JSON.stringify([{ ref: uuid, domain: 'binary_sensor', n: 2 }, { ref: 'light.x', domain: 'light', n: 1 }]), g);
  const s1 = suggestReplacements('sensor.kitchen_temp', [{ entity_id: 'sensor.kitchen_temperature' }, { entity_id: 'binary_sensor.kitchen_temp' }, { entity_id: 'sensor.garage_door' }]);
  check('0.20.1 suggestReplacements: same domain, shared words first (a rename), nothing unrelated', JSON.stringify(s1) === JSON.stringify(['sensor.kitchen_temperature']), s1);
  const cfg = replaceInConfig({ triggers: [{ trigger: 'device', device_id: 'D1', domain: 'binary_sensor', entity_id: uuid, type: 'opened' }] }, { [uuid]: 'fedcba9876543210fedcba9876543210' }, { D1: 'D9' });
  check('0.20.1 a deleted entity\'s registry ID and its gone device both move to the new ones',
    cfg.config.triggers[0].entity_id === 'fedcba9876543210fedcba9876543210' && cfg.config.triggers[0].device_id === 'D9', cfg.config);
}

// 0.36.3 (an audit: identity and references)
{
  const { replaceInConfig: rc, replaceInLayout: rl } = require('./lib/board-lib');
  const { check: ck } = require('./lib/check');
  // D06: a scene's light.a and light.b, a replaced with b: the values differ, so it's a conflict, not one quietly lost
  const r = rc({ entities: { 'light.a': { state: 'on' }, 'light.b': { state: 'off' } } }, { 'light.a': 'light.b' }, {});
  ck('D06 two keys made one with different values: a conflict named, for the review to stop', r.conflicts.length === 1 && r.conflicts[0].key === 'light.b', r.conflicts);
  const same = rc({ entities: { 'light.a': { state: 'on' }, 'light.b': { state: 'on' } } }, { 'light.a': 'light.b' }, {});
  ck('D06 ... alike values: one, no conflict', same.conflicts.length === 0 && Object.keys(same.config.entities).join() === 'light.b', same);
  // D05: Tune's pins (and their identity), the function editor's presets, sections' members and places
  const l = { nodes: { 'light.a': { x: 0, y: 0 } }, pins: [{ k: 'automation.x', sig: 'action|light.turn_on|light.a#data.brightness' }, { k: 'light.a', sig: null }],
    panel: { presets: [{ id: 'p', name: 'Night', vals: [{ k: 'light.a', sig: 'x', v: 1 }] }] },
    frames: [{ id: 's', section: { members: ['light.a', 'light.b'], view: { nodes: { 'light.a': { x: 1, y: 2 } } } } }] };
  const o = rl(l, { 'light.a': 'light.c' }, {});
  ck('D05 pins: what they name and the identity of the step they pin follow the replacement', o.changed && o.layout.pins[1].k === 'light.c' && o.layout.pins[0].sig === 'action|light.turn_on|light.c#data.brightness' && o.layout.pins[0].k === 'automation.x', o.layout.pins);
  ck('D05 presets and sections (members and their own places) too', o.layout.panel.presets[0].vals[0].k === 'light.c' && o.layout.frames[0].section.members.join() === 'light.c,light.b' && 'light.c' in o.layout.frames[0].section.view.nodes, o.layout);
}

// 0.37.2 (N17): a check that already holds the new one isn't made one with two starting states or expectations
{
  const c = { id: 'k1', name: 'Both lights', start: { 'light.a': { state: 'on' }, 'light.b': { state: 'off' } }, items: [], steps: [{ op: 'set', id: 'light.a', state: 'off' }], expect: [{ k: 'state', id: 'light.a', state: 'off' }, { k: 'state', id: 'light.b', state: 'off' }] };
  const r = replaceInChecks([c], { 'light.a': 'light.b' }, {});
  check('N17 a check holding both, with different starting states: left as it is, and named (b\'s start silently won)', r.checks[0] === c && r.conflicts.length === 1 && r.conflicts[0].id === 'k1' && r.conflicts[0].keys.join() === 'light.b' && !r.changed, r);
  const e = { id: 'k2', name: 'Expects', start: {}, items: [], steps: [], expect: [{ k: 'state', id: 'light.a', state: 'on' }, { k: 'state', id: 'light.b', state: 'off' }] };
  const r2 = replaceInChecks([e], { 'light.a': 'light.b' }, {});
  check('N17 ... two expectations of one that would differ: the same', r2.conflicts.length === 1 && r2.checks[0] === e, r2);
  const ok = { id: 'k3', name: 'Only old', start: { 'light.a': { state: 'on' } }, items: [], steps: [], expect: [{ k: 'state', id: 'light.a', state: 'on' }] };
  const r3 = replaceInChecks([ok], { 'light.a': 'light.b' }, {});
  check('N17 ... one holding only the old: rewritten, no conflict', r3.conflicts.length === 0 && r3.changed && 'light.b' in r3.checks[0].start && r3.checks[0].expect[0].id === 'light.b', r3);
  const same = { id: 'k4', name: 'Both the same', start: { 'light.a': { state: 'on' }, 'light.b': { state: 'on' } }, items: [], steps: [], expect: [] };
  check('N17 ... both with the same starting state: no conflict', replaceInChecks([same], { 'light.a': 'light.b' }, {}).conflicts.length === 0);
}
// (0.37.3) every place it is found, and only the places chosen changed (Replace's Choose places)
{
  const cfg = { id: '1', alias: 'Lamp', triggers: [{ trigger: 'state', entity_id: 'light.a' }], actions: [{ action: 'light.turn_on', target: { entity_id: ['light.a', 'light.c'] } },
    { action: 'notify.x', data: { message: 'light.a is on' } }, { action: 'light.turn_on', device_id: 'dev1' }] };
  const all = replaceInConfig(cfg, { 'light.a': 'light.b' }, { dev1: 'dev2' });
  const at = all.hits.map((h) => h.at + ':' + h.kind);
  check('0.37.3 every place is noted, with what it is: an entity, in a list, in text, a device', at.join('|') === ['["triggers",0,"entity_id"]:entity', '["actions",0,"target","entity_id",0]:entity', '["actions",1,"data","message"]:entity', '["actions",2,"device_id"]:device'].join('|'), at);
  const only = new Set([all.hits[1].at, all.hits[3].at]);
  const some = replaceInConfig(cfg, { 'light.a': 'light.b' }, { dev1: 'dev2' }, { only });
  check('0.37.3 only the places chosen are changed: the rest keep the old one', some.config.triggers[0].entity_id === 'light.a' && some.config.actions[0].target.entity_id.join() === 'light.b,light.c'
    && some.config.actions[1].data.message === 'light.a is on' && some.config.actions[2].device_id === 'dev2' && some.entityHits === 1 && some.deviceHits === 1 && some.hits.length === 4, some.config);
  const none = replaceInConfig(cfg, { 'light.a': 'light.b' }, { dev1: 'dev2' }, { only: new Set() });
  check('0.37.3 ... none chosen: nothing changed, the places still noted', !none.changed && JSON.stringify(none.config) === JSON.stringify(cfg) && none.hits.length === 4, none);
  const scene = replaceInConfig({ id: 's', name: 'Eve', entities: { 'light.a': { state: 'on' }, 'light.c': { state: 'off' } } }, { 'light.a': 'light.b' }, {}, { only: new Set() });
  check('0.37.3 ... a scene\'s entity written as a key is a place of its own, left as it is when not chosen', scene.hits.length === 1 && scene.hits[0].kind === 'key' && 'light.a' in scene.config.entities, scene);
}

// 0.37.1, a second review of the release (B4): a change made on what is there now only where it is still as it was
{
  const { mergeOnto, replaceInLayout } = require('./lib/board-lib');
  const before = { nodes: { 'cover.a': { x: 1, y: 1 } }, pins: [] }, after = replaceInLayout(before, { 'cover.a': 'cover.b' }, {}).layout;
  const now = { nodes: { 'cover.b': { x: 1, y: 1 }, 'light.c': { x: 5, y: 5 } }, pins: [], dir: 'down' };
  const undo = mergeOnto(now, after, before);
  check('B4 mergeOnto: undone on what is there now: the box back under its old id, what another board added kept', JSON.stringify(undo.value.nodes) === JSON.stringify({ 'light.c': { x: 5, y: 5 }, 'cover.a': { x: 1, y: 1 } }) && undo.value.dir === 'down' && undo.kept === 0, undo);
  const moved = mergeOnto({ nodes: { 'cover.b': { x: 99, y: 99 } }, pins: [] }, after, before);
  check('B4 mergeOnto: a box moved by another board since is left where it is, and counted', ((moved.value.nodes || {})['cover.b'] || {}).x === 99 && moved.kept === 1, moved);
  const checks = mergeOnto([{ id: 'c1', v: 'b' }, { id: 'c2', v: 'new' }], [{ id: 'c1', v: 'b' }], [{ id: 'c1', v: 'a' }]);
  check('B4 mergeOnto: checks by id: the one changed goes back, one added since by another board stays', JSON.stringify(checks.value) === JSON.stringify([{ id: 'c1', v: 'a' }, { id: 'c2', v: 'new' }]) && checks.kept === 0, checks);
}

// (0.37.1b5) a device replaced: its id where the layout keeps it in a text of its own (a pin's identity, a test
// button's target), and a check whose run expectations of the old and new one differ (ran, didn't run) is said
{
  const L = {
    pins: [{ k: 'automation.a', sig: 'actions|light.turn_on|device:aaa111||||' }, { k: 'automation.a', sig: 'actions|device_id|aaa111,light.a||||' }],
    tools: [{ id: 't1', type: 'inject', title: 'Press', test: { kind: 'press', target: 'device:aaa111' } }],
  };
  const r = replaceInLayout(L, {}, { aaa111: 'bbb222' });
  check('0.37.1b5 a device replaced: its id in a pin\'s identity and a test button\'s target follows it',
    r.changed && r.layout.pins[0].sig === 'actions|light.turn_on|device:bbb222||||' && r.layout.pins[1].sig === 'actions|device_id|bbb222,light.a||||' && r.layout.tools[0].test.target === 'device:bbb222' && L.tools[0].test.target === 'device:aaa111', r.layout);
  const c = { id: 'c1', name: 'Runs', at: 1, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: [{ k: 'ran', id: 'automation.old' }, { k: 'notran', id: 'automation.new' }] };
  const rc = replaceInChecks([c], { 'automation.old': 'automation.new' }, {});
  check('0.37.1b5 a check that expects the old one to run and the new one not to: a conflict, said and left as it is', rc.conflicts.length === 1 && rc.conflicts[0].keys.includes('automation.new') && rc.checks[0] === c, rc.conflicts);
}

// 0.38.0rc21 (an outside bug hunt): in a saved check only an entity's id is replaced
{
  const c = { id: 'c', name: 'c', steps: [{ op: 'set', id: 'sensor.x', attrs: { entity_id: 'light.old' } }, { op: 'webhook', id: 'light.old' }, { op: 'run', id: 'script.old' }], answers: [{ key: 'script.old', text: 'q', value: true }], expect: [{ k: 'state', id: 'light.old', state: 'on' }] };
  const r = replaceInChecks([c], { 'light.old': 'light.new', 'script.old': 'script.new' }, {}).checks[0];
  check('0.38.0rc21 a webhook\'s id that reads like the old entity stays its own', r.steps[1].id === 'light.old' && r.steps[2].id === 'script.new', r.steps);
  check('0.38.0rc21 a set step\'s attributes and a recorded answer follow the replacement', r.steps[0].attrs.entity_id === 'light.new' && r.answers[0].key === 'script.new', r);
}
