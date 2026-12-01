// Pure replacement engine (0.20.0): lib/replace.js. Run: node --test tests/replace.test.js
const { replaceInText, replaceInConfig, replaceInLayout, replaceInChecks, suggestDeviceMapping } = require('./lib/board-lib');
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
  check('pass 2 matches sole entity in domain (switch)',
    byOld['switch.old_plug'] === 'switch.new_plug_relay', byOld);
  check('pass 3 matches remaining same-domain entities by token overlap (rssi)',
    byOld['sensor.old_plug_signal'] === 'sensor.new_plug_rssi', byOld);
  check('unmatched domain is not auto-mapped and same-domain candidates sort first',
    byOld['binary_sensor.old_tamper'] === '' && m.find((x) => x.oldId === 'binary_sensor.old_tamper').auto === false
    && m.find((x) => x.oldId === 'switch.old_plug').candidates[0].domain === 'switch', m);
}
