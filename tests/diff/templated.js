// The differential test's scenarios with templates in them (0.39.0b12): written as corpus.js's are, with scripts besides
// (scripts: { name: config }; step: { run: 'script.x', data? }). The sandbox asks Home Assistant for each template, as it does in a
// home (test_templated.py renders them); then the same happens in Home Assistant itself.
const B = { 'input_boolean.x': ['off'], 'input_boolean.y': ['off'], 'input_boolean.z': ['off'], 'counter.c': ['0'], 'input_number.n': ['0', { min: 0, max: 100 }] };
const st = (x) => Object.assign({}, B, x || {});
const on = (id) => ({ action: 'input_boolean.turn_on', target: { entity_id: id } });
const inc = (id = 'counter.c') => ({ action: 'counter.increment', target: { entity_id: id } });
const num = (tpl) => ({ action: 'input_number.set_value', target: { entity_id: 'input_number.n' }, data: { value: tpl } });
const S = (entity_id, more) => Object.assign({ trigger: 'state', entity_id }, more);
const GO = [S('binary_sensor.go', { to: 'on' })], go = { set: 'binary_sensor.go', to: 'on' }, back = { set: 'binary_sensor.go', to: 'off' };
const g = (x) => st(Object.assign({ 'binary_sensor.go': ['off'] }, x));
const mode = (t, opt) => [{ trigger: t, target: { entity_id: t.split('.')[0] + '.t' }, options: opt }];

module.exports = [
  { name: 'a script\'s variables see those before them', states: st(), automations: {}, scripts: { s: { variables: { a: 2, b: '{{ a + 3 }}', c: '{{ a * b }}' }, sequence: [num('{{ c }}')] } }, steps: [{ run: 'script.s' }] },
  { name: 'what a script is called with stays, and its own variables go by it', states: st(), automations: {}, scripts: { s: { variables: { a: 2, b: '{{ a + 3 }}' }, sequence: [num('{{ a * 10 + b }}')] } }, steps: [{ run: 'script.s', data: { a: 4 } }, { run: 'script.s' }] },
  { name: 'a script called by another, with a value worked out', states: g(), automations: { a: { triggers: GO, variables: { half: '{{ 40 / 2 }}' }, actions: [{ action: 'script.s', data: { a: '{{ half | int }}' } }] } },
    scripts: { s: { variables: { a: 1, b: '{{ a + 1 }}' }, sequence: [num('{{ b }}')] } }, steps: [go] },
  { name: 'an automation\'s variables see its trigger and one another', states: g({ 'sensor.t': ['20'] }), automations: { a: { triggers: [S('sensor.t')], variables: { was: '{{ trigger.from_state.state | float }}', by: '{{ (trigger.to_state.state | float - was) | round(1) }}' }, conditions: ['{{ by > 1 }}'], actions: [num('{{ by }}'), inc()] } },
    steps: [{ set: 'sensor.t', to: '20.5' }, { set: 'sensor.t', to: '23' }, { set: 'sensor.t', to: '22' }] },
  { name: 'a variables step sets what was there, and goes by what it sets', states: g(), automations: { a: { triggers: GO, variables: { a: 1 }, actions: [{ variables: { a: '{{ a + 1 }}', b: '{{ a * 5 }}' } }, num('{{ a + b }}')] } }, steps: [go] },
  { name: 'variables that are lists and mappings', states: g(), automations: { a: { triggers: GO, variables: { k: 3, m: { x: '{{ k }}', l: ['{{ k + 1 }}', 2] }, s: '{{ m.x + m.l | sum }}' }, actions: [num('{{ s }}')] } }, steps: [go] },
  { name: 'how many of a list are on', states: st({ 'binary_sensor.a': ['off'], 'binary_sensor.b': ['off'], 'binary_sensor.d': ['on'] }),
    automations: { a: { triggers: [{ trigger: 'template', value_template: "{{ ['binary_sensor.a', 'binary_sensor.b', 'binary_sensor.d'] | select('is_state', 'on') | list | count >= 2 }}" }], actions: [inc(), num("{{ ['binary_sensor.a', 'binary_sensor.b'] | map('states') | select('eq', 'on') | list | count }}")] } },
    steps: [{ set: 'binary_sensor.a', to: 'on' }, { set: 'binary_sensor.b', to: 'on' }, { set: 'binary_sensor.d', to: 'off' }, { set: 'binary_sensor.a', to: 'off' }, { set: 'binary_sensor.d', to: 'on' }] },
  { name: 'a domain gone through', states: st({ 'light.a': ['off', { friendly_name: 'A' }], 'light.b': ['on', { friendly_name: 'B' }] }), automations: { a: { triggers: [S('light.a')], actions: [num("{{ states.light | selectattr('state', 'eq', 'on') | list | count }}")] } }, steps: [{ set: 'light.a', to: 'on' }, { set: 'light.a', to: 'off' }] },
  { name: 'the right branch by a template, asked again as things change', states: g({ 'sensor.t': ['5'] }), automations: { a: { mode: 'restart', triggers: GO, actions: [{ choose: [{ conditions: "{{ states('sensor.t') | float(0) > 20 }}", sequence: [on('input_boolean.x')] }, { conditions: "{{ states('sensor.t') | float(0) > 10 }}", sequence: [on('input_boolean.y')] }], default: [on('input_boolean.z')] }] } },
    steps: [go, back, { set: 'sensor.t', to: '15' }, go, back, { set: 'sensor.t', to: '25' }, go] },
  { name: 'so many times, with the number of the time', states: g({ 'sensor.t': ['3'] }), automations: { a: { triggers: GO, actions: [{ repeat: { count: "{{ states('sensor.t') | int }}", sequence: [num('{{ repeat.index * 10 }}'), inc()] } }] } }, steps: [go] },
  { name: 'for each of a list worked out', states: g(), automations: { a: { triggers: GO, actions: [{ repeat: { for_each: '{{ [1, 4, 9] }}', sequence: [num('{{ repeat.item + 1 }}')] } }] } }, steps: [go] },
  { name: 'a wait for a template, and how it ended', states: g({ 'sensor.t': ['5'] }), automations: { a: { triggers: GO, actions: [{ wait_template: "{{ states('sensor.t') | int > 10 }}", timeout: { seconds: 20 } }, num('{{ 100 if wait.completed else 1 }}')] } }, steps: [go, { wait: 5 }, { set: 'sensor.t', to: '12' }, back, { set: 'sensor.t', to: '1' }, go, { wait: 25 }] },
  { name: 'a wait and a time as long as a template says', states: g({ 'sensor.t': ['7'], 'binary_sensor.m': ['off'] }), automations: { a: { triggers: GO, actions: [{ delay: { seconds: "{{ states('sensor.t') | int }}" } }, inc()] }, b: { triggers: [S('binary_sensor.m', { to: 'on', for: { seconds: "{{ states('sensor.t') | int + 2 }}" } })], actions: [on('input_boolean.x')] } },
    steps: [go, { set: 'binary_sensor.m', to: 'on' }, { wait: 6 }, { wait: 2 }, { wait: 2 }] },
  { name: 'by the hour', states: g(), automations: { a: { triggers: GO, conditions: ["{{ now().hour >= 20 and now() < today_at('20:01') }}"], actions: [num('{{ now().minute }}'), inc()] } }, steps: [go, back, { wait: 70 }, go] },
  { name: 'a thermostat put in a mode picked in the trigger', states: st({ 'climate.t': ['off', { hvac_modes: ['off', 'heat', 'cool', 'auto'] }] }), automations: { a: { triggers: mode('climate.hvac_mode_changed', { hvac_mode: ['heat', 'cool'] }), actions: [inc()] } }, steps: [{ set: 'climate.t', to: 'heat' }, { set: 'climate.t', to: 'cool' }, { set: 'climate.t', to: 'auto' }, { set: 'climate.t', to: 'cool' }] },
  { name: 'a humidifier put in a mode picked in the trigger', states: st({ 'humidifier.t': ['on', { mode: 'eco', supported_features: 1 }] }), automations: { a: { triggers: mode('humidifier.mode_changed', { mode: ['auto'] }), actions: [inc()] } }, steps: [{ set: 'humidifier.t', to: 'on', attrs: { mode: 'auto' } }, { set: 'humidifier.t', to: 'on', attrs: { mode: 'eco' } }, { set: 'humidifier.t', to: 'on', attrs: { mode: 'auto' } }] },
  { name: 'a water heater put in a mode picked in the trigger', states: st({ 'water_heater.t': ['off', { operation_list: ['off', 'eco', 'gas'], supported_features: 2 }] }), automations: { a: { triggers: mode('water_heater.operation_mode_changed', { operation_mode: ['eco'] }), actions: [inc()] } }, steps: [{ set: 'water_heater.t', to: 'eco' }, { set: 'water_heater.t', to: 'gas' }, { set: 'water_heater.t', to: 'eco' }] },
];
