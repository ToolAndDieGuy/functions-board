// Home health (0.25.0, lib/health.js): conflicts between automations, helpers nothing uses, configuration and runs.
// Automations are read by analyze() as the board reads them.
const lib = require('./lib/board-lib');
const { analyze, buildUses, findConflicts, causesOf, intentOf, findOrphans, findConfigIssues, findRunIssues, BUSY_RUNS } = lib;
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
  check('different values at the same time are a conflict (07:00 and 07:00:00 are the same time)', v.length === 2 && v.every((x) => x.how === 'values' && x.cause === 'time@07:00:00'), v);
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

// ---- (0.34.0) what can't work as written, what reads something that's gone, blueprints nothing uses
{
  const { findLogicIssues, findGoneReads, findUnusedBlueprints, FIXED_STATES } = lib;
  const S = (entity_id, state, attributes) => ({ entity_id, state, attributes: attributes || {} });
  const st = { 'cover.garage': S('cover.garage', 'closed'), 'input_select.mode': S('input_select.mode', 'Home', { options: ['Home', 'Away'] }),
    'binary_sensor.door': S('binary_sensor.door', 'off'), 'sensor.t': S('sensor.t', '5'), 'media_player.tv': S('media_player.tv', 'standby') };
  const ctx = { state: (id) => st[id] || null };
  const run = (cfg, id = 'automation.a') => findLogicIssues([{ id, cfg }], ctx);
  const never = run({ triggers: [{ trigger: 'state', entity_id: 'cover.garage', to: 'opened' }, { trigger: 'state', entity_id: 'input_select.mode', to: 'away' }],
    conditions: [{ condition: 'state', entity_id: 'binary_sensor.door', state: 'On' }] });
  check('FIXED_STATES comes from Home Assistant\'s enums (a cover is closed, closing, open or opening; a light on or off)', FIXED_STATES.cover.join() === 'closed,closing,open,opening' && FIXED_STATES.light.join() === 'off,on', FIXED_STATES.cover);
  check('a state a cover is never in, with the one it likely meant ("opened": "open")', never.some((x) => x.kind === 'never_state' && x.ent === 'cover.garage' && x.value === 'opened' && x.near === 'open' && x.at === 'trigger'), never);
  check('... an option a select doesn\'t have now, the same but for case ("away": "Away")', never.some((x) => x.ent === 'input_select.mode' && x.near === 'Away' && x.opts), never);
  check('... a condition\'s state differing only in case ("On": "on")', never.some((x) => x.ent === 'binary_sensor.door' && x.near === 'on' && x.at === 'condition'), never);
  const fine = run({ triggers: [{ trigger: 'state', entity_id: 'sensor.t', to: 'anything' }, { trigger: 'state', entity_id: 'cover.garage', to: null }, { trigger: 'state', entity_id: 'cover.garage', attribute: 'current_position', to: 50 },
    { trigger: 'state', entity_id: 'cover.garage', to: ['open', 'unavailable'] }, { trigger: 'state', entity_id: 'media_player.tv', to: 'standby' }, { trigger: 'state', entity_id: 'input_select.mode', to: 'input_select.other' }],
    conditions: [{ condition: 'state', entity_id: 'cover.gone', state: 'opened' }, { condition: 'state', entity_id: 'binary_sensor.door', state: "{{ 'on' }}" }] });
  check('... none for a sensor (any state), any change, an attribute, unavailable, the state it\'s in now, a helper\'s state, an entity that\'s gone (that\'s Problems\'), or a template', fine.length === 0, fine);
  const kinds = run({ actions: [{ action: 'input_number.set_value', target: { entity_id: 'number.level' }, data: { value: 2 } }, { action: 'light.turn_on', target: { entity_id: ['light.a', 'group.all', 'switch.fan'] } }] });
  check('an action handed another kind of entity (input_number.set_value on a number, light.turn_on on a switch)', kinds.length === 2 && kinds.every((x) => x.kind === 'wrong_kind') && kinds.some((x) => x.ent === 'number.level') && kinds.some((x) => x.ent === 'switch.fan'), kinds);
  const own = run({ actions: [{ action: 'script.flash', data: { entity_id: 'light.a' } }, { action: 'tts.google_translate_say', data: { entity_id: 'media_player.k' } }, { action: 'homeassistant.turn_on', target: { entity_id: 'switch.x' } },
    { action: 'notify.mobile_app_phone', data: { message: 'x' } }, { action: 'script.turn_on', target: { entity_id: 'script.flash' } }, { action: 'light.turn_on', target: { entity_id: '{{ x }}' } }] });
  check('... none for a script\'s own fields, a legacy say action, homeassistant\'s actions, a notify action, script.turn_on, or a template', own.length === 0, own);
  const ids = run({ triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'on', id: 'opened' }, { trigger: 'time', at: '07:00' }],
    conditions: [{ condition: 'trigger', id: ['opened', '1'] }], actions: [{ if: [{ condition: 'trigger', id: 'closed' }], then: [] }] });
  check('a condition for a trigger ID none of the triggers has (a trigger with no id has its place: "1")', ids.length === 1 && ids[0].kind === 'trigger_id' && ids[0].tid === 'closed' && ids[0].at === 'action', ids);
  check('... a script has no triggers of its own: not checked', run({ sequence: [{ condition: 'trigger', id: 'x' }] }, 'script.s').length === 0, null);
  check('a blueprint automation is its blueprint\'s: not checked', run({ use_blueprint: { path: 'x.yaml', input: { to: 'opened' } } }).length === 0, null);
  const states = { 'group.g': S('group.g', 'on', { entity_id: ['light.a', 'light.gone'] }), 'scene.s': S('scene.s', 'x', { entity_id: ['light.a'] }), 'light.a': S('light.a', 'on') };
  const gone = findGoneReads({ states, sources: { 'sensor.m': { entities: ['sensor.x', 'light.a'] } }, dashboards: [{ id: 'd', path: 'dash-d', title: 'D', cfg: {} }], dashIds: () => ['light.a', 'sensor.old'] }, (x) => !!states[x]);
  check('what reads something that\'s gone: a helper\'s source, a group\'s member, a dashboard\'s card; a scene with all its members there isn\'t', gone.map((x) => x.kind + ':' + x.gone.join()).join('|') === 'helper:sensor.x|group:light.gone|dashboard:sensor.old', gone);
  // (0.39.0b11) an entity that's gone is one row, however many name it
  {
    const miss = (ref, ...by) => ({ kind: 'e_missing', ref, by }), at = { 'automation.a': ['f1'], 'automation.c': ['f1'], 'automation.d': ['f2'] };
    const once = lib.goneOnce({
      missing: [miss('light.gone', 'automation.a', 'script.b'), miss('sensor.once', 'automation.a'), miss('sensor.same', 'automation.a', 'automation.c'), miss('sensor.fine', 'automation.a', 'automation.d'), miss('sensor.loose', 'script.b', 'script.e'), { kind: 'e_disabled', ref: 'sensor.off', by: ['automation.a', 'automation.d'] }],
      gone: gone.concat([{ kind: 'dashboard', who: 'dash:d2', title: 'D2', path: 'd-2', gone: ['sensor.x', 'sensor.lone'] }]),
      broken: [miss('light.gone', 'script.b'), miss('sensor.loose', 'script.b', 'script.e'), { kind: 's_missing', ref: 'light.gone', by: ['script.b'] }],
    }, (who, p) => (p.ref === 'sensor.fine' && who === 'automation.d' ? [] : at[who] || ['']));
    check('0.39.0b11 an entity that is gone and that is named in two places or more is one row with all that name it, the most first; one named in one place alone, in one function by two, only turned off, or said to be fine in all but one, isn\'t',
      once.lost.map((x) => x.id + ':' + x.by.map((y) => y.who).join('+')).join(' ') === 'light.gone:automation.a+script.b+group.g sensor.x:sensor.m+dash:d2', once.lost);
    check('0.39.0b11 ... and it is taken out of theirs: a group that misses only that has no row, a dashboard keeps what it alone misses, Configuration what those in no function alone name', once.gone.map((x) => x.who + ':' + x.gone.join()).join(' ') === 'dash:d:sensor.old dash:d2:sensor.lone' && once.broken.map((p) => p.kind + ':' + p.ref).join(' ') === 'e_missing:sensor.loose s_missing:light.gone', once);
    check('0.39.0b11 ... the way to each is kept: a dashboard with its path', JSON.stringify(once.lost[1].by[1]) === JSON.stringify({ who: 'dash:d2', kind: 'dashboard', title: 'D2', path: 'd-2' }), once.lost[1]);
  }
  const bp = findUnusedBlueprints({ automation: { 'a.yaml': { metadata: { name: 'A' } }, 'b.yaml': { metadata: { name: 'B' } }, 'bad.yaml': { error: 'x' } }, script: { 's.yaml': { metadata: { name: 'S' } } } }, [{ id: 'automation.x', cfg: { use_blueprint: { path: 'a.yaml' } } }, null]);
  check('blueprints nothing uses (one that can\'t be read left out)', bp.map((x) => x.dom + ':' + x.path).join() === 'automation:b.yaml,script:s.yaml', bp);
}

// ---- (0.35.0) an attribute an entity hasn't had in the recorder's history
{
  const { attrRefs, attrSeen, findAttrIssues, COMMON_ATTRS, DOMAIN_ATTRS, UNRECORDED_ATTRS } = lib;
  check('the attribute lists come from Home Assistant\'s code (friendly_name for any entity, brightness for a light, a light\'s effect_list kept out of the recorder)',
    COMMON_ATTRS.includes('friendly_name') && DOMAIN_ATTRS.light.includes('brightness') && UNRECORDED_ATTRS.includes('effect_list') && !UNRECORDED_ATTRS.includes('*'), null);
  const refs = attrRefs([{ id: 'automation.a', cfg: {
    triggers: [{ trigger: 'numeric_state', entity_id: ['sensor.t', 'sensor.u'], attribute: 'batery', above: 5 }, { trigger: 'state', entity_id: 'sensor.t', attribute: '{{ x }}' }],
    conditions: [{ condition: 'template', value_template: "{{ state_attr('sensor.t', 'unit') and is_state_attr(\"sensor.t\", 'mode', 1) and 'sensor.t' | state_attr('zone') }}" }],
    actions: [{ wait_template: '{{ states.sensor.t.attributes.level > 1 and states.sensor.t.attributes["max"] and states.sensor.t.attributes.get("y") }}' }] } },
    { id: 'automation.bp', cfg: { use_blueprint: { path: 'x', input: { a: "{{ state_attr('sensor.t', 'q') }}" } } } }]);
  const sig = refs.map((r) => r.at + ':' + r.ent + '.' + r.attr).sort().join(' ');
  check('what reads an attribute: a trigger\'s and a condition\'s attribute, state_attr, is_state_attr, the filter, states.<id>.attributes (not .get, not a template attribute, not a blueprint\'s inputs)',
    sig === 'action:sensor.t.level action:sensor.t.max condition:sensor.t.mode condition:sensor.t.unit condition:sensor.t.zone trigger:sensor.t.batery trigger:sensor.u.batery', sig);
  const t = 1700000000;
  const seen = attrSeen({
    'sensor.t': [{ s: '1', a: { battery: 3, unit_of_measurement: 'C' }, lu: t }, { s: '2', lu: t + 60 }],
    'sensor.u': [{ s: '1', a: {}, lu: t }, { s: '2', a: {}, lu: t + 60 }],
    'light.k': [{ s: 'off', a: { friendly_name: 'K' }, lu: t }, { s: 'on', a: { brightness: 3 }, lu: t + 9 }],
    'switch.s': [{ s: 'off', a: { friendly_name: 'S', x: 1 }, lu: t }],
  });
  check('history read: what it had, the states it was in, rows that carried attributes, from when', seen['sensor.t'].attrs.has('battery') && seen['sensor.t'].states.size === 2 && seen['sensor.u'].withAttrs === 0 && seen['light.k'].from === t * 1000, seen);
  const S = { 'sensor.t': { state: '2', attributes: { battery: 4, mode: 'a' } }, 'sensor.u': { state: '2', attributes: {} }, 'light.k': { state: 'on', attributes: {} }, 'switch.s': { state: 'off', attributes: {} }, 'sensor.v': { state: '1', attributes: {} } };
  const run = (list) => findAttrIssues(list.map(([ent, attr]) => ({ id: 'automation.a', at: 'trigger', ent, attr })), seen, { state: (id) => S[id] || null });
  const got = run([['sensor.t', 'batery'], ['light.k', 'brightnes'], ['sensor.t', 'zzz']]);
  check('an attribute never had: the one likely meant ("batery": "battery", "brightnes": "brightness"), what it has had, nothing for one far from any',
    got.length === 3 && got.find((x) => x.attr === 'batery').near === 'battery' && got.find((x) => x.attr === 'brightnes').near === 'brightness' && got.find((x) => x.attr === 'zzz').near === null
      && got.find((x) => x.attr === 'batery').has.join() === 'battery,mode,unit_of_measurement', got);
  const none = run([['sensor.t', 'battery'], ['sensor.t', 'mode'], ['sensor.t', 'friendly_name'], ['light.k', 'transition'], ['light.k', 'effect_list'], ['sensor.u', 'x'], ['switch.s', 'y'], ['sensor.v', 'x'], ['sensor.gone', 'x']]);
  check('... none for one it has had or has now, any entity\'s, its kind\'s own, one kept out of the recorder, one recorded without attributes, one in one state all along, one with no history, one that\'s gone', none.length === 0, none);
}

// ---- 0.36.4 (an independent bug hunt and audit: health that tells the truth)
{
  const { timeKey, findUnusedBlueprints, findLogicIssues, attrRefs, inputsOnly } = lib;
  check('B10 one time however it\'s written: 7:30, 07:30 and 07:30:00 alike', ['7:30', '07:30', '07:30:00', ' 7:30:00'].every((t) => timeKey(t) === 'time@07:30:00'), ['7:30', '07:30:00'].map(timeKey));
  check('B10 ... seconds count: 07:30:45 isn\'t 07:30', timeKey('07:30:45') === 'time@07:30:45', null);
  check('B10 ... an entity\'s time or nonsense isn\'t a time', [timeKey('input_datetime.wake'), timeKey('25:00'), timeKey('7:3'), timeKey('7:30:00x'), timeKey(null)].every((x) => x === null), null);
  const bp = findUnusedBlueprints({ automation: { 'shared.yaml': { metadata: { name: 'A' } } }, script: { 'shared.yaml': { metadata: { name: 'S' } } } }, [{ id: 'automation.x', cfg: { use_blueprint: { path: 'shared.yaml' } } }]);
  check('D13 an automation using its blueprint doesn\'t count for the script blueprint at the same path', bp.map((x) => x.dom + ':' + x.path).join() === 'script:shared.yaml', bp);
  const filled = { alias: 'From a blueprint', use_blueprint: { path: 'p.yaml', input: {} }, triggers: [{ trigger: 'state', entity_id: 'binary_sensor.door', to: 'opne' }], actions: [] };
  const states = { 'binary_sensor.door': { state: 'off', attributes: {} } };
  check('B09 a blueprint automation filled in is read like any other: a state it\'s never in found', findLogicIssues([{ id: 'automation.bp', cfg: filled }], { state: (id) => states[id] || null }).length === 1 && !inputsOnly(filled), null);
  check('B09 ... and its attributes too', attrRefs([{ id: 'automation.bp', cfg: Object.assign({}, filled, { conditions: [{ condition: 'state', entity_id: 'light.a', attribute: 'brightnes', state: '1' }] }) }]).length === 1, null);
  check('B09 ... one Home Assistant couldn\'t fill in (only its inputs) isn\'t read', inputsOnly({ use_blueprint: { path: 'p.yaml' }, alias: 'x' }) && findLogicIssues([{ id: 'automation.bp', cfg: { use_blueprint: { path: 'p.yaml', input: { to: 'opne' } } } }], { state: () => null }).length === 0, null);
}

// (0.37.0) how many each of Home health's sections has to say: the page's tabs and Home's card count with it
{
  const { healthCounts, HEALTH_TABS, HEALTH_ADDR, healthTabOf } = require('./lib/board-lib');
  const res = { conflicts: [1, 2], logicIssues: [1], attr: null, tpl: null, gone: [1, 2, 3], orphans: [1], blueprints: [1, 2], config: [1], broken: [1, 2], runs: [] };
  const n = healthCounts(res);
  check('0.37.0 counts: one per tab, in the tabs\' order', JSON.stringify(Object.keys(n).slice(0, 8)) === JSON.stringify(HEALTH_TABS) && HEALTH_TABS.length === 8, Object.keys(n));
  check('0.37.0 counts: the templates not true in a while are also counted by themselves, for Home before the traps are read (null until read)',
    n.truth === null && healthCounts(Object.assign({}, res, { truth: { list: [1, 2] } })).truth === 2 && healthCounts(Object.assign({}, res, { truth: { list: [1, 2] } })).tpl === null
    && healthCounts(Object.assign({}, res, { tpl: { list: [1] }, truth: { list: [1, 2] } })).tpl === 3, n);
  check('0.37.0 counts: conflicts, what\'s gone, runs as listed; helpers with blueprints; configuration with broken references', n.conf === 2 && n.gone === 3 && n.runs === 0 && n.orph === 3 && n.cfg === 3, n);
  check('0.37.0 counts: templates not read yet are not counted (null, never 0)', n.tpl === null && healthCounts(Object.assign({}, res, { tpl: { list: [] } })).tpl === 0 && healthCounts(Object.assign({}, res, { tpl: { list: [1, 2] } })).tpl === 2, n);
  check('0.39.0b11 counts: an entity that is gone and that several name counts once, beside what one alone misses', healthCounts({ gone: [1], lost: [1, 2] }).gone === 3, null);
  check('0.37.0 counts: the attribute findings join what can\'t work as written once the history is read', n.logic === 1 && healthCounts(Object.assign({}, res, { attr: { list: [1, 2] } })).logic === 3, n);
  check('0.37.0 addresses: every section has a word of its own, read back to its section; a word no section has is none (the first with something to say shows)',
    HEALTH_TABS.every((k) => /^[a-z]+$/.test(HEALTH_ADDR[k]) && healthTabOf(HEALTH_ADDR[k]) === k) && new Set(HEALTH_TABS.map((k) => HEALTH_ADDR[k])).size === 8
    && HEALTH_ADDR.conf === 'conflicts' && HEALTH_ADDR.tpl === 'templates' && healthTabOf('orph') === null && healthTabOf(undefined) === null && healthTabOf(false) === null, HEALTH_ADDR);
  check('0.37.0 counts: nothing looked at is zeros, and templates still not counted', JSON.stringify(healthCounts(null)) === JSON.stringify({ conf: 0, logic: 0, tpl: null, gone: 0, orph: 0, cfg: 0, runs: 0, park: null, truth: null, cfgIdle: 0 }), healthCounts(null));
  // (0.38.0) parked pieces worth a look: no saved version has it, or an automation that is on while parked
  const { parkedFlag } = require('./lib/board-lib');
  const parked = [{ entity_id: 'automation.a', versions: [{ id: 'v' }], running: false }, { entity_id: 'automation.b', versions: [], running: false }, { entity_id: 'automation.c', versions: [{ id: 'v' }], running: true }, { entity_id: 'script.d' }];
  check('0.38.0 a parked piece is worth a look when no saved version has it (nothing will put it back) or it is on while parked; one a version has, off, isn\'t',
    JSON.stringify(parked.map(parkedFlag)) === JSON.stringify([null, 'orphan', 'running', 'orphan']) && parkedFlag(null) === null, parked.map(parkedFlag));
  check('0.38.0 counts: Parked and kept has its own tab and address; it counts the pieces worth a look, and not read yet is not counted (null, never 0)',
    HEALTH_ADDR.park === 'parked' && healthTabOf('parked') === 'park' && n.park === null && healthCounts(Object.assign({}, res, { parked: { parked, kept: [{}, {}] } })).park === 3 && healthCounts(Object.assign({}, res, { parked: { parked: [], kept: [] } })).park === 0, n);
}

// (0.37.1, a third review: 28) a trigger, step, branch or sequence turned off (enabled: false) does nothing: no conflict
{
  const on = { id: 'automation.coop_on', cfg: { triggers: [{ trigger: 'time', at: '10:00:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }] } };
  const mk = (cfg) => [on, { id: 'automation.coop_off', cfg }].map((x) => Object.assign({}, x, { refs: analyze(x.cfg, false, (e) => e).refs }));
  const off = (o) => findConflicts(mk(o), null).filter((c) => c.entity === 'light.porch');
  const trig = { trigger: 'time', at: '10:00:00' }, act = { action: 'light.turn_off', target: { entity_id: 'light.porch' } };
  const both = off({ triggers: [Object.assign({ enabled: false }, trig)], actions: [Object.assign({ enabled: false }, act)] });
  const trigOnly = off({ triggers: [Object.assign({ enabled: false }, trig)], actions: [act] });
  const actOnly = off({ triggers: [trig], actions: [Object.assign({ enabled: false }, act)] });
  const parent = off({ triggers: [trig], actions: [{ enabled: false, sequence: [act] }] });
  const branch = off({ triggers: [trig], actions: [{ choose: [{ conditions: [], sequence: [Object.assign({ enabled: false }, act)] }] }] });
  const live = off({ triggers: [trig], actions: [act] });
  const apart = off({ triggers: [{ trigger: 'time', at: '11:00:00' }], actions: [act] });
  check('0.37.1 a third review (28): turned off (trigger and step, the trigger, the step, a sequence holding it, a branch\'s step) is no conflict; both on is; different times aren\'t',
    !both.length && !trigOnly.length && !actOnly.length && !parent.length && !branch.length && live.length === 1 && live[0].how === 'opposite' && !apart.length, { both, trigOnly, actOnly, parent, branch, live, apart });
  const refs = analyze({ triggers: [trig], actions: [Object.assign({ enabled: false }, act)] }, false, (e) => e).refs;
  check('0.37.1 a third review (28): ... what a step turned off names is still read (deleting it still matters), marked off', refs.some((r) => r.ref === 'light.porch' && r.off === true), refs);
}

// ---- 0.38.0rc20 (an outside audit): busy is the newest five runs within a minute, however many traces are kept
{
  const t = (secsAgo) => ({ item_id: 'burst', domain: 'automation', state: 'stopped', script_execution: 'finished', timestamp: { start: new Date(1e12 - secsAgo * 1000).toISOString() } });
  const runs = [0, 2, 4, 6, 8].map(t).concat([86400, 90000, 172800].map(t));
  const got = findRunIssues(runs, (x) => 'automation.' + x).filter((x) => x.kind === 'busy');
  check('0.38.0rc20 five runs in ten seconds are busy with older traces kept too (measured to the oldest kept, it never was)', got.length === 1 && got[0].n === 5 && got[0].secs <= 10, got);
}

// 0.38.0rc21 (an outside bug hunt): two triggers that no one moment can start both of share no cause; a time in a group does
{
  const { analyze: an, findConflicts: fc } = require('./lib/board-lib');
  const n = (pair) => fc(pair.map((trigger, i) => { const cfg = { triggers: [trigger], actions: [{ action: 'light.turn_' + (i ? 'on' : 'off'), target: { entity_id: 'light.porch' } }] }; return { id: 'automation.x' + i, cfg, refs: an(cfg, false, (x) => x).refs }; })).length;
  const T6 = (more) => Object.assign({ trigger: 'time', at: '06:00:00' }, more), N = (more) => Object.assign({ trigger: 'numeric_state', entity_id: 'sensor.lux' }, more), E = (data) => Object.assign({ trigger: 'event', event_type: 'timer.finished' }, data ? { event_data: data } : {});
  const got = [n([T6({ weekday: ['mon'] }), T6({ weekday: ['sun'] })]), n([N({ below: 10 }), N({ above: 50 })]), n([E({ entity_id: 'timer.a' }), E({ entity_id: 'timer.b' })])];
  check('0.38.0rc21 days that share none, bounds that can\'t both hold, an event told apart by its data: no conflict', got.join() === '0,0,0', got);
  const still = [n([T6({ weekday: ['mon', 'sun'] }), T6({ weekday: ['sun'] })]), n([N({ below: 60 }), N({ above: 50 })]), n([E(), E({ entity_id: 'timer.b' })]), n([N({ below: '{{ 1 }}' }), N({ above: 50 })])];
  check('0.38.0rc21 ... a shared day, bounds that overlap, one with no filter, a bound that is a template: still one', still.join() === '1,1,1,1', still);
  check('0.38.0rc21 a time trigger inside a group is a cause like any other', n([{ triggers: [T6()] }, T6()]) === 1);
}

// 0.39.0b7: Home health's tabs, those with something in them first
{
  const { healthOrder, HEALTH_TABS } = require('./lib/board-lib');
  const o = healthOrder({ conf: 0, logic: 2, tpl: null, gone: 0, orph: 0, cfg: 1, runs: 0, park: null });
  check('0.39.0b7 the tabs with something in them come first, each group in its usual order, none left out', o.join() === 'logic,cfg,conf,tpl,gone,orph,runs,park' && healthOrder(null).join() === HEALTH_TABS.join(), o);
}

// (0.39.0b8) what Home counts as worth a look: the page's counts, less what is no fault and only a text editor can end
{
  const { healthCounts, healthLook, lastFailed, foundKey, setFound, foundDismissed } = require('./lib/board-lib');
  const n = healthCounts({ config: [{ kind: 'no_id', id: 'automation.y' }, { kind: 'same_name', id: 'automation.a', ids: ['automation.a', 'automation.b'] }], broken: [], runs: [] });
  check('0.39.0b8 an automation in YAML without an id is counted on the page and not on Home', n.cfg === 2 && n.cfgIdle === 1 && healthLook(n, 'cfg') === 1, n);
  check('0.39.0b8 ... every other section counts the same on both, and one not read yet is still not a number', healthLook({ conf: 3, tpl: null, cfg: null }, 'conf') === 3 && healthLook({ conf: 3, tpl: null, cfg: null }, 'tpl') === null && healthLook({ cfg: null }, 'cfg') === null);
  check('0.39.0b8 whose last run failed: the runs that ended in an error, not those skipped or too fast', lastFailed({ runs: [{ kind: 'error', id: 'automation.a' }, { kind: 'skipped', id: 'automation.b' }, { kind: 'busy', id: 'automation.c' }] }).join() === 'automation.a' && lastFailed(null).length === 0);

  // dismissing a row: every list of the page, by whose it is and what was found, until that is another thing
  const rows = {
    logicIssues: [{ kind: 'never_state', id: 'automation.a', at: 'trigger', ent: 'light.x', value: 'opn' }, { kind: 'never_state', id: 'automation.a', at: 'trigger', ent: 'light.y', value: 'opn' }],
    gone: [{ kind: 'dashboard', path: 'my-home', title: 'My home', gone: ['light.b', 'light.a'] }, { kind: 'group', who: 'group.g', gone: ['light.a'] }],
    orphans: ['input_boolean.a', 'input_boolean.b'], blueprints: [{ dom: 'automation', path: 'me/Some Thing.yaml', name: 'Some thing' }],
    config: [{ kind: 'no_id', id: 'automation.y' }], broken: [{ kind: 'gone', ref: 'light.z', by: ['automation.q', 'automation.r'] }],
    runs: [{ kind: 'error', id: 'automation.a', at: '2026-01-01T00:00:00Z' }, { kind: 'skipped', id: 'automation.a', n: 2, of: 5 }],
  };
  const res = () => Object.assign(JSON.parse(JSON.stringify(rows)), { tpl: { list: [{ id: 'automation.a', path: ['conditions', 0], template: '{{ 1 }}', traps: [{ id: 't1' }] }] }, attr: { list: [{ kind: 'unknown_attr', id: 'automation.a', at: 'condition', ent: 'light.x', attr: 'brite' }] } });
  const LISTS = ['logicIssues', 'attr', 'tpl', 'gone', 'orphans', 'blueprints', 'config', 'broken', 'runs'], of = (r, l) => (l === 'tpl' || l === 'attr' ? r[l].list : r[l]);
  const r0 = res(), keys = LISTS.flatMap((l) => of(r0, l).map((x) => foundKey(l, x).key));
  // (setaside.py's own shape: a kind, a mark, and one entity)
  check('0.39.0b8 every row has a key of its own that the integration keeps, one for each thing found', keys.every((k) => /^found:[a-z0-9]{1,16}\|[a-z0-9_]+\.[a-z0-9_]+$/.test(k)) && new Set(keys).size === keys.length && keys.length === 13, keys);
  const word = (l, x) => { const k = foundKey(l, x); return { [k.key]: { level: 'meant', sig: k.sig } }; };
  const bad = LISTS.filter((l) => { const r = res(), x = of(r, l)[0], had = of(r, l).length, a = word(l, x); setFound(r, a); const out = of(r, l).length === had - 1 && foundDismissed(r, l).length === 1; setFound(r, a); const twice = of(r, l).length === had - 1; setFound(r, {}); return !out || !twice || of(r, l).length !== had || foundDismissed(r, l).length || JSON.stringify(of(r, l)[0]) !== JSON.stringify(x); });
  check('0.39.0b8 a row dismissed leaves its list and its count, and brought back it is where it was: in every list', !bad.length, bad);
  const again = (l, change) => { const r = res(), a = word(l, of(r, l)[0]); change(of(r, l)[0]); setFound(r, a); return foundDismissed(r, l).length === 0; };
  check('0.39.0b8 ... and is listed again once it is another thing: a later run that failed, one more entity gone, an edited template', again('runs', (x) => { x.at = '2026-01-02T00:00:00Z'; }) && again('gone', (x) => { x.gone.push('light.c'); }) && again('tpl', (x) => { x.template = '{{ 2 }}'; }));
  // (0.39.0b9) skipped runs, or too many at once: how many isn't another thing, until it is clearly worse
  const more = (n0, n1) => { const at = (n) => { const r = res(); r.runs[1].kind = 'skipped'; r.runs[1].n = n; return r; }, r = at(n1); setFound(r, word('runs', at(n0).runs[1])); return foundDismissed(r, 'runs').length === 0; };
  check('0.39.0b9 runs skipped and dismissed: listed again at twice as many and three more, not before, and not when there are fewer', !more(1, 3) && more(1, 4) && !more(2, 4) && more(2, 5) && !more(4, 7) && more(4, 8) && !more(4, 1), [more(1, 3), more(1, 4), more(2, 4), more(2, 5), more(4, 7), more(4, 8)]);
  const old = res(); setFound(old, { [foundKey('runs', old.runs[1]).key]: { level: 'meant', sig: '' } });
  check('0.39.0b9 ... one dismissed before it was said of how many stays dismissed', foundDismissed(old, 'runs').length === 1);
  const r1 = res(); setFound(r1, word('attr', r1.attr.list[0])); r1.attr = res().attr; setFound(r1, {});
  const r2 = res(); setFound(r2, word('runs', r2.runs[0])); r2.runs = [res().runs[1]]; setFound(r2, {});
  check('0.39.0b8 ... a list read anew starts again: nothing of the one before is in it', r1.attr.list.length === 1 && foundDismissed(r1, 'attr').length === 0 && r2.runs.length === 1 && r2.runs[0].kind === 'skipped', [r1.attr, r2.runs]);
}
// 0.39.0b9 a section that couldn't look at all there is isn't one with nothing in it
{
  const { healthMissed, healthOrder, healthCounts, HEALTH_TABS } = require('./lib/board-lib');
  const all = { logic: 4, read: 4, helpers: true, helpersMissed: false, srcUnread: 0, dashMissed: 0, complete: true };
  const res = (o = {}, looked = {}) => Object.assign({ conflicts: [], orphans: [], config: [], broken: [], runs: [], early: [], logicIssues: [], gone: [], blueprints: [], bpMissed: 0, runsMissed: false, earlyMissed: false,
    tpl: { list: [], missed: 0, capped: 0 }, attr: { list: [], missed: 0, capped: 0 }, truth: { list: [], missed: 0 }, parked: { parked: [], kept: [] }, looked: Object.assign({}, all, looked) }, o);
  const of = (r) => Object.keys(healthMissed(r)).join();
  check('0.39.0b9 everything read: no section missed anything', of(res()) === '', of(res()));
  check('0.39.0b9 each thing that couldn\'t be read is its own section\'s: traces, what is as usual, a template, an attribute, a blueprint, a dashboard, what a helper reads, what is parked',
    of(res({ runsMissed: true })) === 'runs' && of(res({ earlyMissed: true })) === 'runs' && of(res({ tpl: { list: [], missed: 1 } })) === 'tpl' && of(res({ truth: { list: [], missed: 2 } })) === 'tpl' && of(res({ attr: { list: [], missed: 1 } })) === 'logic'
    && of(res({ bpMissed: 1 })) === 'orph' && of(res({}, { dashMissed: 1, complete: false })) === 'gone,orph' && of(res({}, { srcUnread: 1, complete: false })) === 'gone,orph' && of(res({ parked: null })) === 'park');
  check('0.39.0b9 ... and an automation whose configuration couldn\'t be read is every section\'s that goes through them', of(res({}, { read: 3, complete: false })) === 'conf,logic,tpl,gone,orph,cfg', of(res({}, { read: 3, complete: false })));
  check('0.39.0b9 ... what is still being read isn\'t missed', of(res({ tpl: null, attr: null, truth: null })) === '');
  const r = res({ runsMissed: true, gone: [1, 2] }), order = healthOrder(healthCounts(r), healthMissed(r));
  check('0.39.0b9 the order: what has something, then what couldn\'t be read, then the rest', order.slice(0, 2).join() === 'gone,runs' && order.length === HEALTH_TABS.length, order);
}
