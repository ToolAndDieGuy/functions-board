// Why did this happen (0.26.0, lib/cause.js): a change followed back through the logbook's origins and the kept
// traces. The rows have the shape a real Home Assistant gives (read from the test home: tests/e2e/tools.test.js holds
// the board to it there).
const { causeChain, originOf, sourceEntity, WHY_DEPTH } = require('./lib/board-lib');
const { check } = require('./lib/check');

const T0 = 1797137295; // seconds, as the logbook's `when`
const user = 'u123';
// a pretend logbook and trace store
const home = (rows, traces = {}) => ({
  rows: async (ent, from, to) => rows.filter((r) => r.entity_id === ent && r.when * 1000 >= from && r.when * 1000 <= to),
  trace: async (ref) => traces[ref.run_id] || null,
});
const st = (entity_id, state, when, origin) => Object.assign({ entity_id, state, when }, origin || {});
const run = (entity_id, item_id, run_id, when, source, origin, domain = 'automation') => Object.assign({ entity_id, item_id, run_id, when, source, domain, name: entity_id, message: 'triggered by ' + source }, origin || {});
const byRun = (key, name, source) => ({ context_event_type: 'automation_triggered', context_entity_id: key, context_name: name, context_source: source, context_domain: 'automation' });
const byUser = (svc) => ({ context_event_type: 'call_service', context_user_id: user, context_domain: svc.split('.')[0], context_service: svc.split('.')[1] });
const trace = (entity, to) => ({ trace: { 'trigger/0': [{ changed_variables: { trigger: { platform: 'state', entity_id: entity, to_state: { state: to } } } }] } });

// the chain the test home made: a person turns the motion on, an automation turns the lamp on, another starts a script
// that turns the fan on
const CHAIN = [
  st('input_boolean.motion', 'on', T0 + 0.8503, byUser('input_boolean.turn_on')),
  run('automation.lamp_follows_motion', 'a1', 'ra', T0 + 0.8505, 'state of input_boolean.motion', byUser('input_boolean.turn_on')),
  st('input_boolean.lamp', 'on', T0 + 0.8507, byRun('automation.lamp_follows_motion', 'Lamp follows motion', 'state of input_boolean.motion')),
  run('automation.fan_follows_lamp', 'a2', 'rb', T0 + 0.8510, 'state of input_boolean.lamp', byRun('automation.lamp_follows_motion', 'Lamp follows motion', 'state of input_boolean.motion')),
  run('script.fan_on', 'fan_on', 'rs', T0 + 0.8512, undefined, byRun('automation.fan_follows_lamp', 'Fan follows lamp', 'state of input_boolean.lamp'), 'script'),
  st('input_boolean.fan', 'on', T0 + 0.8513, byRun('automation.fan_follows_lamp', 'Fan follows lamp', 'state of input_boolean.lamp')),
];
const kinds = (c) => c.map((s) => s.kind + (s.key ? ':' + s.key : '')).join(' ← ');

(async () => {
  {
    const fan = CHAIN[5], c = await causeChain({ kind: 'state', key: fan.entity_id, row: fan }, home(CHAIN, { rb: trace('input_boolean.lamp', 'on'), ra: trace('input_boolean.motion', 'on') }));
    check('a change, back to a person: fan ← its run ← the lamp ← its run ← the motion ← the person who turned it on',
      kinds(c) === 'state:input_boolean.fan ← run:automation.fan_follows_lamp ← state:input_boolean.lamp ← run:automation.lamp_follows_motion ← state:input_boolean.motion ← user', kinds(c));
    check('... each run with its own run (for its trace), kept, and what its trace says triggered it', c[1].run.run_id === 'rb' && c[1].kept && !!c[1].trig && c[1].trig.entity === 'input_boolean.lamp' && c[1].trig.to === 'on', c[1]);
    check('... the person, with the action they called', c[5].user === user && c[5].svc === 'input_boolean.turn_on', c[5]);
    check('... times in ms, the change\'s state', c[0].t === Math.round(fan.when * 1000) && c[0].state === 'on', c[0]);
  }
  {
    const fan = CHAIN[5], c = await causeChain({ kind: 'state', key: fan.entity_id, row: fan }, home(CHAIN));
    check('traces no longer kept: the same chain from the runs\' sources, each run said not kept', kinds(c).startsWith('state:input_boolean.fan ← run:automation.fan_follows_lamp ← state:input_boolean.lamp') && c.filter((s) => s.kind === 'run').every((s) => !s.kept && s.run), kinds(c));
  }
  {
    const s = CHAIN[4], c = await causeChain({ kind: 'run', key: 'script.fan_on', row: s }, home(CHAIN));
    check('a script\'s run (no source of its own): up to the run that started it, and on', kinds(c).startsWith('run:script.fan_on ← run:automation.fan_follows_lamp ← state:input_boolean.lamp'), kinds(c));
  }
  {
    const r = st('light.porch', 'on', T0, {}), c = await causeChain({ kind: 'state', key: 'light.porch', row: r }, home([r]));
    check('no origin: its device or integration (a wall switch, a sensor)', kinds(c) === 'state:light.porch ← device:light.porch', kinds(c));
  }
  {
    const rows = [run('automation.night', 'n1', 'rn', T0, 'time', {}), st('light.porch', 'off', T0 + 0.1, byRun('automation.night', 'Night', 'time'))];
    const c = await causeChain({ kind: 'state', key: 'light.porch', row: rows[1] }, home(rows));
    check('a run started by a time: its source ends the chain', kinds(c) === 'state:light.porch ← run:automation.night ← trigger' && c[2].source === 'time', kinds(c));
  }
  {
    const rows = [run('automation.later', 'l1', 'rl0', T0 - 900, 'state of binary_sensor.door', {}), run('automation.later', 'l1', 'rl1', T0 - 300, 'state of binary_sensor.door', {}),
      st('binary_sensor.door', 'off', T0 - 300.01, {}), run('automation.later', 'l1', 'rl2', T0 + 0.8, 'state of binary_sensor.door', {}),
      st('light.hall', 'off', T0, byRun('automation.later', 'Later', 'state of binary_sensor.door'))];
    const c = await causeChain({ kind: 'state', key: 'light.hall', row: rows[4] }, home(rows));
    check('a run with a delay: its latest run before the change (not one after, not an older one)', c[1].run && c[1].run.run_id === 'rl1', c[1]);
    check('... and the change just before that run started it', c[2] && c[2].key === 'binary_sensor.door' && c[2].state === 'off', kinds(c));
  }
  {
    const r = st('light.hall', 'on', T0, byRun('automation.gone', 'Gone', 'state of binary_sensor.hall'));
    const rows = [r, st('binary_sensor.hall', 'on', T0 - 1, {})];
    const c = await causeChain({ kind: 'state', key: 'light.hall', row: r }, home(rows));
    check('the run older than the logbook keeps: named, with no time, and its source still followed', c[1].kind === 'run' && c[1].t === null && c[2].key === 'binary_sensor.hall' && c[3].kind === 'device', kinds(c));
    const c2 = await causeChain({ kind: 'state', key: 'light.hall', row: r }, home([r]));
    check('... with nothing earlier at all: it says so', kinds(c2) === 'state:light.hall ← run:automation.gone ← gone:automation.gone', kinds(c2));
  }
  {
    const r = st('light.hall', 'on', T0, { context_event_type: 'zha_event' });
    check('an event as origin ends it', kinds(await causeChain({ kind: 'state', key: 'light.hall', row: r }, home([r]))) === 'state:light.hall ← event', null);
    const a = st('light.hall', 'on', T0, { context_event_type: 'call_service', context_domain: 'light', context_service: 'turn_on' });
    const ca = await causeChain({ kind: 'state', key: 'light.hall', row: a }, home([a]));
    check('an action call with no person (an integration, a script outside Home Assistant)', ca[1].kind === 'action' && ca[1].svc === 'light.turn_on', ca);
  }
  {
    // two automations setting each other off, over and over: it stops
    const rows = [];
    for (let i = 0; i < 30; i++) {
      const a = i % 2 ? 'automation.b' : 'automation.a', other = i % 2 ? 'input_boolean.x' : 'input_boolean.y', mine = i % 2 ? 'input_boolean.y' : 'input_boolean.x';
      rows.push(run(a, a, 'r' + i, T0 + i, 'state of ' + other, {}));
      rows.push(st(mine, i % 4 < 2 ? 'on' : 'off', T0 + i + 0.1, byRun(a, a, 'state of ' + other)));
    }
    const last = rows[rows.length - 1], c = await causeChain({ kind: 'state', key: last.entity_id, row: last }, home(rows));
    check(`a long chain stops after ${WHY_DEPTH} steps and says there's more`, c.length === WHY_DEPTH + 1 && c[c.length - 1].kind === 'more', c.length);
  }
  check('sourceEntity: state of, numeric state of; nothing for time or an event', sourceEntity('state of light.x') === 'light.x' && sourceEntity('numeric state of sensor.t_1') === 'sensor.t_1' && sourceEntity('time') === null && sourceEntity("event 'x'") === null && sourceEntity(undefined) === null, null);
  check('originOf: a script\'s start is a run too', originOf({ context_event_type: 'script_started', context_entity_id: 'script.s' }).kind === 'run', null);
  // 0.36.5 (D21) a change at 10 s, the lamp's automation run at 9 s and again at 10.4 s: the cause is the run at 9 s
  {
    const rows = [
      run('automation.lamp_follows_motion', 'a1', 'early', T0 + 9, 'state of input_boolean.motion', byUser('input_boolean.turn_on')),
      st('input_boolean.lamp', 'on', T0 + 10, byRun('automation.lamp_follows_motion', 'Lamp follows motion', 'state of input_boolean.motion')),
      run('automation.lamp_follows_motion', 'a1', 'later', T0 + 10.4, 'state of input_boolean.motion', byUser('input_boolean.turn_on')),
    ];
    const c = await causeChain({ kind: 'state', key: 'input_boolean.lamp', row: rows[1] }, home(rows));
    const r = c.find((x) => x.kind === 'run');
    const only = [rows[1], run('automation.lamp_follows_motion', 'a1', 'much_later', T0 + 10.7, 'state of input_boolean.motion', byUser('input_boolean.turn_on'))];
    const c2 = await causeChain({ kind: 'state', key: 'input_boolean.lamp', row: only[0] }, home(only));
    check('D21 ... a run only well after the change (0.7 s, past the half second two writes of a moment can be apart) isn\'t its cause', !c2.some((x) => x.kind === 'run' && x.row && x.row.run_id === 'much_later'), c2.map((x) => x.kind + ':' + (x.row && x.row.run_id)));
    check('D21 the run at or before the change is its cause, not a later run of the same automation', r && r.row && r.row.run_id === 'early', c.map((x) => x.kind + ':' + (x.row && x.row.run_id)));
  }
})();
