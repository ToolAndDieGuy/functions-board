// Home health (0.25.0, lib/health.js): conflicts between automations, helpers nothing uses, configuration and runs.
// Automations are read by analyze() as the board reads them.
const { analyze, buildUses, findConflicts, causesOf, intentOf, findOrphans, findConfigIssues, findRunIssues, BUSY_RUNS } = require('./lib/board-lib');
const { check } = require('./lib/check');

const known = (x) => x;
const auto = (id, cfg) => ({ id, cfg, refs: analyze(cfg, false, known).refs });
const st = (entity_id, to) => ({ trigger: 'state', entity_id, ...(to ? { to } : {}) });
const act = (action, entity_id, data) => ({ action, target: { entity_id }, ...(data ? { data } : {}) });

// ---- conflicts
{
  const usual = [
    auto('automation.lights_on', { triggers: [st('binary_sensor.motion', 'on')], actions: [act('light.turn_on', 'light.hall')] }),
    auto('automation.lights_off', { triggers: [st('binary_sensor.motion', 'off')], actions: [act('light.turn_off', 'light.hall')] }),
  ];
  check('on and off from different causes (motion on, motion off) is the usual pattern, not a conflict', findConflicts(usual).length === 0, findConflicts(usual));
  const clash = usual.concat([auto('automation.night_mode', { triggers: [st('binary_sensor.motion', 'on')], conditions: [], actions: [act('light.turn_off', 'light.hall')] })]);
  const c = findConflicts(clash);
  check('opposite commands from the same cause are a conflict', c.length === 1 && c[0].entity === 'light.hall' && c[0].how === 'opposite' && c[0].cause === 'binary_sensor.motion' && c[0].to.join() === 'on', c);
  check('... each side with its action', c[0] && [c[0].a.who, c[0].b.who].sort().join() === 'automation.lights_on,automation.night_mode' && [c[0].a.svc, c[0].b.svc].sort().join() === 'turn_off,turn_on', c);
  const any = [
    auto('automation.a', { triggers: [st('sensor.door')], actions: [act('cover.open_cover', 'cover.gate')] }),
    auto('automation.b', { triggers: [st('sensor.door', 'closed')], actions: [act('cover.close_cover', 'cover.gate')] }),
  ];
  check('a trigger on any change overlaps one on a state of the same entity', findConflicts(any).length === 1, findConflicts(any));
  const vals = [
    auto('automation.warm', { triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [act('climate.set_temperature', 'climate.living', { temperature: 21 })] }),
    auto('automation.cool', { triggers: [{ trigger: 'time', at: '07:00' }], actions: [act('climate.set_temperature', 'climate.living', { temperature: 18 })] }),
    auto('automation.same', { triggers: [{ trigger: 'time', at: '07:00' }], actions: [act('climate.set_temperature', 'climate.living', { temperature: 21 })] }),
  ];
  const v = findConflicts(vals);
  check('different values at the same time are a conflict (07:00 and 07:00:00 are the same time)', v.length === 2 && v.every((x) => x.how === 'values' && x.cause === 'time@07:00'), v);
  check('... the same value twice isn\'t', !v.some((x) => [x.a.who, x.b.who].sort().join() === 'automation.same,automation.warm'), v);
  const tpl = [
    auto('automation.t1', { triggers: [st('sensor.x', 'on')], actions: [act('input_number.set_value', 'input_number.n', { value: '{{ 3 }}' })] }),
    auto('automation.t2', { triggers: [st('sensor.x', 'on')], actions: [act('input_number.set_value', 'input_number.n', { value: 5 })] }),
    auto('automation.t3', { triggers: [st('sensor.x', 'on')], actions: [act('light.toggle', 'light.n')] }),
    auto('automation.t4', { triggers: [st('sensor.x', 'on')], actions: [act('light.turn_on', 'light.n')] }),
  ];
  check('a value from a template, or a toggle, isn\'t compared', findConflicts(tpl).length === 0, findConflicts(tpl));
  const self = [auto('automation.pulse', { triggers: [st('sensor.x', 'on')], actions: [act('switch.turn_on', 'switch.r'), { delay: 1 }, act('switch.turn_off', 'switch.r')] })];
  check('one automation turning something on then off (a pulse) isn\'t a conflict with itself', findConflicts(self).length === 0, null);
  const area = [
    auto('automation.all_off', { triggers: [st('input_boolean.away', 'on')], actions: [{ action: 'light.turn_off', target: { area_id: 'garage' } }] }),
    auto('automation.welcome', { triggers: [st('input_boolean.away', 'on')], actions: [act('light.turn_on', 'light.garage')] }),
  ];
  const ar = findConflicts(area, (r) => (r.ref === 'area:garage' ? ['light.garage'] : []));
  check('through an area target too, named as the entity', ar.length === 1 && ar[0].entity === 'light.garage', ar);
  const scripts = [{ id: 'script.s', cfg: { sequence: [act('light.turn_off', 'light.hall')] }, refs: analyze({ sequence: [act('light.turn_off', 'light.hall')] }, true, known).refs }, usual[0]];
  check('scripts have no causes of their own: left out', findConflicts(scripts).length === 0, null);
  check('locks, covers, alarms: their opposites', ['lock|unlock', 'open_cover|close_cover', 'alarm_arm_away|alarm_disarm'].every((p) => {
    const [x, y] = p.split('|'), d = x.startsWith('alarm') ? 'alarm_control_panel' : x.endsWith('cover') ? 'cover' : 'lock';
    return findConflicts([auto('automation.x', { triggers: [st('sensor.q', 'on')], actions: [act(d + '.' + x, d + '.e')] }), auto('automation.y', { triggers: [st('sensor.q', 'on')], actions: [act(d + '.' + y, d + '.e')] })]).length === 1;
  }), null);
  check('intentOf: neither side nor a value for anything else', intentOf({ role: 'action', svc: 'notify' }) === null && intentOf({ role: 'trigger', svc: 'turn_on' }) === null, null);
  check('causesOf: an event, by its type', causesOf(analyze({ triggers: [{ trigger: 'event', event_type: 'door_bell' }] }, false, known).refs).some((c) => c.key === 'event:door_bell'), null);
}

// ---- helpers nothing uses
{
  const uses = buildUses({
    logic: [auto('automation.a', { triggers: [st('input_boolean.used_in_trigger', 'on')], actions: [] })],
    dashboards: [{ id: 'default', title: 'Home', cfg: { cards: [{ entity: 'input_number.on_a_dashboard' }] } }],
    sources: { 'sensor.t': { entities: ['input_text.read_by_template'] } },
    known,
  });
  const o = findOrphans(['input_boolean.used_in_trigger', 'input_number.on_a_dashboard', 'input_text.read_by_template', 'timer.forgotten', 'counter.also_forgotten'], uses);
  check('helpers nothing uses: those named nowhere the board looked, sorted', o.join() === 'counter.also_forgotten,timer.forgotten', o);
}

// ---- configuration
{
  const c = findConfigIssues([
    { id: 'automation.broken', name: 'Broken', state: 'unavailable', hasId: true },
    { id: 'automation.yaml_no_id', name: 'Old one', state: 'on', hasId: false },
    { id: 'automation.fine', name: 'Porch light', state: 'on', hasId: true },
    { id: 'automation.fine_2', name: 'porch light ', state: 'off', hasId: true },
    { id: 'script.porch_light', name: 'Porch Light', state: 'off', hasId: true },
  ]);
  check('an automation Home Assistant couldn\'t load', c.some((x) => x.kind === 'not_loaded' && x.id === 'automation.broken'), c);
  check('... one without an id (not said again for one that didn\'t load)', c.some((x) => x.kind === 'no_id' && x.id === 'automation.yaml_no_id') && c.filter((x) => x.id === 'automation.broken').length === 1, c);
  check('automations and scripts sharing a name (case and spaces aside), together', c.some((x) => x.kind === 'same_name' && x.ids.join() === 'automation.fine,automation.fine_2,script.porch_light'), c);
  check('nothing else', c.length === 3, c);
}

// ---- runs
{
  const t = (item, start, exec, extra) => Object.assign({ item_id: item, run_id: item + start, timestamp: { start: '2026-12-12T10:' + start + 'Z', finish: null }, script_execution: exec, state: 'stopped' }, extra || {});
  const idOf = (i) => ({ a: 'automation.a', b: 'automation.b', c: 'automation.c', d: 'automation.d' })[i] || null;
  const traces = [
    t('a', '00:00', 'finished'), t('a', '05:00', 'error', { error: 'Entity not found' }),
    t('b', '00:00', 'error', { error: 'old' }), t('b', '01:00', 'finished'),
    t('c', '00:00', 'finished'), t('c', '00:10', 'failed_single'), t('c', '00:20', 'failed_single'), t('c', '00:30', 'finished'), t('c', '00:40', 'finished'),
    t('d', '00:00', 'finished'), t('d', '03:00', 'finished'), t('d', '06:00', 'finished'), t('d', '09:00', 'finished'), t('d', '12:00', 'finished'),
    t('zz', '00:00', 'error'),
  ];
  const r = findRunIssues(traces, idOf);
  check('the newest run ended in an error, with what it said', r.some((x) => x.kind === 'error' && x.id === 'automation.a' && x.msg === 'Entity not found'), r);
  check('... an older error that a later run got past isn\'t one', !r.some((x) => x.id === 'automation.b'), r);
  check('runs skipped because it was still running (its mode)', r.some((x) => x.kind === 'skipped' && x.id === 'automation.c' && x.n === 2 && x.of === 5), r);
  check(`${BUSY_RUNS} kept runs within a minute: busy, with how many and how fast`, r.some((x) => x.kind === 'busy' && x.id === 'automation.c' && x.n === 5 && x.secs === 40), r);
  check('... spread over minutes isn\'t', !r.some((x) => x.id === 'automation.d'), r);
  check('a trace of something that isn\'t an automation here is left out', !r.some((x) => !x.id), r);
  check('errors first', r[0].kind === 'error', r.map((x) => x.kind));
}
