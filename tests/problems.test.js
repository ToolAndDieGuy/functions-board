// The problems check (0.9.0): findProblems() on analyze()'s refs. Run: node --test tests/problems.test.js
const fs = require('fs');
const path = require('path');

const { analyze, findProblems, findQuietAutomations, findContestedOutputs, findOrphanHelpers, splitDismissed, probKey, markProblems, cleanLayout } = require('./lib/board-lib');

const { check } = require('./lib/check');

// a small home: what exists, as Home Assistant would say
const states = {
  'cover.garage_door': { state: 'closed' }, 'timer.garage_open': { state: 'idle' }, 'input_boolean.auto_close': { state: 'on' },
  'sensor.flaky': { state: 'unavailable' }, 'automation.left_open': { state: 'on' }, 'automation.night': { state: 'off' },
  'script.close_garage': { state: 'off' }, 'automation.broken': { state: 'unavailable' }, 'light.porch': { state: 'off' },
};
const ents = { 'sensor.orphan': {}, 'switch.old_plug': { disabled_by: 'user' }, 'cover.garage_door': {}, 'light.porch': {} };
const devs = { d1: {}, d2: { disabled_by: 'user' } };
const services = { cover: ['close_cover', 'open_cover'], light: ['turn_on', 'turn_off'], script: ['turn_on', 'close_garage'], timer: ['start', 'cancel'], notify: ['notify'], automation: ['turn_on', 'turn_off'] };
const ctx = (over = {}) => Object.assign({
  state: (id) => states[id], ent: (id) => ents[id], dev: (id) => devs[id],
  area: (id) => (id === 'garage' ? {} : undefined), floor: () => undefined, label: (id) => (id === 'outside' ? {} : undefined),
  service: (d, s) => !!(services[d] && services[d].includes(s)), paused: false,
}, over);
const item = (key, cfg) => ({ key, refs: analyze(cfg, key.startsWith('script.'), (x) => (states[x] || ents[x] ? x : null)).refs });
const kinds = (ps) => ps.map((p) => `${p.sev} ${p.kind} ${p.ref}`).sort();

// 1. a healthy function has no problems
const ok = [item('automation.left_open', { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: '00:15:00' }], conditions: [{ condition: 'state', entity_id: 'input_boolean.auto_close', state: 'on' }], actions: [{ action: 'script.close_garage' }, { action: 'timer.start', target: { entity_id: 'timer.garage_open' } }] })];
check('a function whose references all exist has no problems', findProblems(ok, ['automation.left_open', 'cover.garage_door'], ctx()).length === 0, kinds(findProblems(ok, ['automation.left_open'], ctx())));

// 2. references that aren't there
const bad = [item('automation.left_open', {
  triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }, { trigger: 'state', entity_id: 'sensor.orphan' }],
  conditions: [{ condition: 'state', entity_id: 'sensor.flaky', state: 'on' }],
  actions: [
    { action: 'light.turn_on', target: { entity_id: 'switch.old_plug', area_id: 'attic', label_id: 'outside' } },
    { action: 'notify.mobile_app_old_phone', data: { message: 'x' } },
    { device_id: 'gone', domain: 'cover', type: 'close' },
    { action: 'cover.close_cover', target: { device_id: 'd2' } },
    { action: 'script.missing_script' },
    { action: '{{ "light.turn_" ~ x }}', target: { entity_id: 'light.porch' } },
  ],
})];
const ps = findProblems(bad, ['automation.left_open'], ctx());
const got = kinds(ps);
check('a renamed or removed entity is an error', got.includes('error e_missing cover.garage_door_old'), got);
check('an entity its integration no longer provides is an error', got.includes('error e_notloaded sensor.orphan'), got);
check('an unavailable entity is a warning', got.includes('warn e_unavail sensor.flaky'), got);
check('a disabled entity is a warning', got.includes('warn e_disabled switch.old_plug'), got);
check('an area that\'s gone is an error; a label that exists isn\'t', got.includes('error t_missing area:attic') && !got.some((g) => /label:outside/.test(g)), got);
check('a service that doesn\'t exist is an error', got.includes('error s_missing notify.mobile_app_old_phone'), got);
check('a device that\'s gone is an error, a disabled one a warning', got.includes('error d_missing device:gone') && got.includes('warn d_disabled device:d2'), got);
check('a script that doesn\'t exist is an error (as an entity and as a service)', got.includes('error e_missing script.missing_script') && got.includes('error s_missing script.missing_script'), got);
check('a templated service isn\'t judged', !got.some((g) => /turn_/.test(g) && /s_missing/.test(g)), got);
check('errors come first', ps.findIndex((p) => p.sev === 'warn') > ps.findIndex((p) => p.sev === 'error') && ps.slice(0, ps.findIndex((p) => p.sev === 'warn')).every((p) => p.sev === 'error'), ps.map((p) => p.sev));
check('each problem says what it\'s in', ps.every((p) => p.by.length === 1 && p.by[0] === 'automation.left_open'), ps.map((p) => p.by));

// 3. one thing, used twice: one problem, both users named
const two = [item('automation.a', { triggers: [{ trigger: 'state', entity_id: 'cover.gone' }], actions: [] }), item('automation.b', { triggers: [], actions: [{ action: 'cover.open_cover', target: { entity_id: 'cover.gone' } }] })];
const p2 = findProblems(two, [], ctx());
check('the same missing thing in two automations is one problem naming both', p2.length === 1 && p2[0].by.length === 2, p2);

// 4. the function's own pieces
const mem = ['automation.left_open', 'automation.night', 'automation.broken', 'script.close_garage', 'sensor.flaky', 'switch.old_plug', 'device:d2'];
const own = kinds(findProblems([], mem, ctx()));
check('an automation that couldn\'t be set up (config error) is an error', own.includes('error m_broken automation.broken'), own);
check('an automation that\'s off is a warning', own.includes('warn m_off automation.night'), own);
check('... unless the function is paused (the board turned it off)', !kinds(findProblems([], mem, ctx({ paused: true }))).some((g) => /m_off/.test(g)));
check('an unavailable or disabled piece, and a disabled device, are warnings', own.includes('warn e_unavail sensor.flaky') && own.includes('warn e_disabled switch.old_plug') && own.includes('warn d_disabled device:d2'), own);
check('a script that\'s simply not running isn\'t a problem', !own.some((g) => /script\.close_garage/.test(g)), own);

// 5. not judged: events, MQTT topics, notification buttons, templates naming unknown things
const quiet = [item('automation.q', { triggers: [{ trigger: 'event', event_type: 'my_event' }, { trigger: 'mqtt', topic: 'home/x' }], conditions: [{ condition: 'template', value_template: "{{ states('sensor.not_a_thing') }}" }], actions: [{ event: 'done' }] })];
check('events, MQTT topics and unknown names inside templates aren\'t judged', findProblems(quiet, [], ctx()).length === 0, kinds(findProblems(quiet, [], ctx())));

// 6. dismissing (0.9.0): a problem is known by what's wrong and with what; it's forgotten a day after it's gone
{
  const A = { sev: 'error', kind: 'e_missing', ref: 'cover.gone', by: ['automation.a'] }, B = { sev: 'warn', kind: 'e_unavail', ref: 'sensor.flaky', by: ['automation.a'] };
  const C = { sev: 'error', kind: 'c_failed', ref: 'check:x1', by: [] };
  const day = 24 * 3600 * 1000, t0 = 1e12;
  let r = splitDismissed([A, B], [{ k: probKey(A), at: t0 }], t0);
  check('a dismissed problem is hidden and the rest shown', r.shown.length === 1 && r.shown[0] === B && r.hidden.length === 1 && r.hidden[0] === A && !r.changed, r);
  check('the same problem used by another automation too stays dismissed', splitDismissed([Object.assign({}, A, { by: ['automation.a', 'automation.b'] })], [{ k: probKey(A), at: t0 }], t0).shown.length === 0);
  check('a different problem with the same thing isn\'t (missing, then unavailable)', splitDismissed([Object.assign({}, A, { kind: 'e_unavail', sev: 'warn' })], [{ k: probKey(A), at: t0 }], t0).shown.length === 1);
  r = splitDismissed([B], [{ k: probKey(A), at: t0 }], t0 + 5);
  check('once its problem is gone, the dismissal notes since when', r.changed && r.dismissed.length === 1 && r.dismissed[0].gone === t0 + 5, r.dismissed);
  const goneD = r.dismissed;
  r = splitDismissed([A, B], goneD, t0 + 3600e3);
  check('back within a day: still dismissed, and no longer marked gone', r.hidden.length === 1 && r.changed && !r.dismissed[0].gone, r.dismissed);
  r = splitDismissed([B], goneD, t0 + 5 + day - 1);
  check('gone for less than a day: kept', r.dismissed.length === 1 && !r.changed, r.dismissed);
  r = splitDismissed([B], goneD, t0 + 5 + day + 1);
  check('gone for more than a day: forgotten', r.dismissed.length === 0 && r.changed, r.dismissed);
  check('... so if it comes back after that, it shows again', splitDismissed([A, B], r.dismissed, t0 + 2 * day).shown.length === 2);
  r = splitDismissed([A], [{ k: probKey(C), at: t0 }], t0, (k) => !k.startsWith('c_'));
  check('a list that doesn\'t cover checks leaves a check\'s dismissal alone', !r.changed && r.dismissed.length === 1 && !r.dismissed[0].gone, r.dismissed);
  const nodes = new Map([['automation.a', {}], ['cover.gone', {}], ['sensor.flaky', {}]]), edges = [{ from: 'cover.gone', to: 'automation.a' }, { from: 'sensor.flaky', to: 'automation.a' }];
  markProblems(nodes, edges, [B]);
  check('marks come only from what\'s shown: a dismissed missing thing marks no box or arrow', nodes.get('cover.gone').prob === null && nodes.get('sensor.flaky').prob === 'warn' && nodes.get('automation.a').prob === 'warn' && !edges[0].prob, [...nodes].map(([k, n]) => k + ':' + n.prob));
  const L = cleanLayout({ dismissed: [{ k: probKey(A), at: t0, gone: t0 + 1, extra: '<x>' }, { k: 5 }, null, { k: 'x'.repeat(500) }] });
  check('the layout keeps dismissals as what, when and since when gone, nothing else', JSON.stringify(L.dismissed) === JSON.stringify([{ k: probKey(A), at: t0, gone: t0 + 1 }]), L.dismissed);
  // 0.11.1 ignored for good: shown nowhere, never forgotten
  const ever = [{ k: probKey(A), at: t0, ever: true }];
  r = splitDismissed([A, B], ever, t0);
  check('0.11.1 ignored for good: neither shown nor among the dismissed', r.shown.length === 1 && r.shown[0] === B && r.hidden.length === 0 && r.ignored.length === 1 && r.ignored[0] === A, r);
  r = splitDismissed([B], ever, t0 + 1);
  check('0.11.1 ... gone: not marked gone', !r.changed && !r.dismissed[0].gone, r.dismissed);
  r = splitDismissed([B], [{ k: probKey(A), at: t0, ever: true, gone: t0 }], t0 + 10 * day);
  check('0.11.1 ... and never forgotten', r.dismissed.length === 1 && r.dismissed[0].ever, r.dismissed);
  check('0.11.1 the layout keeps ignored for good', JSON.stringify(cleanLayout({ dismissed: ever }).dismissed) === JSON.stringify(ever));
}
{
  // 0.11.1 a state trigger that starts both ways: From lists two or more states, no To
  const { bothWays } = require('./lib/board-lib');
  const W = (t) => bothWays({ triggers: [Object.assign({ trigger: 'state', entity_id: 'binary_sensor.stove' }, t)] });
  check('0.11.1 from [off, on], no To: both ways', JSON.stringify(W({ from: ['off', 'on'] })) === JSON.stringify([{ ents: ['binary_sensor.stove'], from: ['off', 'on'] }]), W({ from: ['off', 'on'] }));
  check('0.11.1 to: null (any state change) is still no To', W({ from: ['off', 'on'], to: null }).length === 1);
  check('0.11.1 not when it has a To, a Not to, an attribute, one From state, no From, a template, or is disabled',
    [{ from: ['off', 'on'], to: 'on' }, { from: ['off', 'on'], not_to: 'unavailable' }, { from: ['off', 'on'], attribute: 'x' }, { from: 'off' }, {}, { from: ['{{ a }}', 'on'] }, { from: ['off', 'on'], enabled: false }].every((t) => W(t).length === 0));
  check('0.11.1 platform: state (the old key) too', bothWays({ trigger: [{ platform: 'state', entity_id: 'light.x', from: ['on', 'off'] }] }).length === 1);
  const it = [Object.assign(item('automation.stove', { triggers: [{ trigger: 'state', entity_id: 'light.porch', from: ['off', 'on'] }], actions: [] }), { both: W({ from: ['off', 'on'] }) })];
  const pb = findProblems(it, ['automation.stove'], ctx());
  check('0.11.1 findProblems: one warning on the automation, with what and from which states', pb.length === 1 && pb[0].sev === 'warn' && pb[0].kind === 't_both' && pb[0].ref === 'automation.stove' && pb[0].from.join() === 'off,on' && pb[0].ents[0] === 'binary_sensor.stove', pb);
}
{
  // 0.13.2: a missing targetless service (s_missing) marks its svc: box and the arrow pointing into it
  const nodes = new Map([['automation.a', {}], ['svc:notify.old_phone', {}], ['light.ok', {}]]);
  const edges = [{ from: 'automation.a', to: 'svc:notify.old_phone' }, { from: 'automation.a', to: 'light.ok' }];
  markProblems(nodes, edges, [{ sev: 'error', kind: 's_missing', ref: 'notify.old_phone', by: ['automation.a'] }]);
  check('0.13.2 markProblems marks missing targetless service box and its arrow', nodes.get('svc:notify.old_phone').prob === 'error' && nodes.get('automation.a').prob === 'error' && edges[0].prob === true && edges[1].prob === false, { nodes: [...nodes], edges });
}
{
  // 0.16.0: quiet / never-fired automations (kept separate from broken-wiring errors)
  const now = Date.parse('2026-11-27T12:00:00Z');
  const qStates = {
    'automation.never_fired': { state: 'on', attributes: { last_triggered: null } },
    'automation.old_60d': { state: 'on', attributes: { last_triggered: '2026-09-20T12:00:00Z' } },
    'automation.old_400d': { state: 'on', attributes: { last_triggered: '2025-10-01T12:00:00Z' } },
    'automation.recent': { state: 'on', attributes: { last_triggered: '2026-11-26T12:00:00Z' } },
    'automation.disabled_off': { state: 'off', attributes: { last_triggered: null } },
    'automation.broken_unav': { state: 'unavailable', attributes: { last_triggered: null } },
  };
  const qCtx = { state: (id) => qStates[id], ent: () => null };
  const qMem = Object.keys(qStates);
  const r30 = findQuietAutomations(qMem, qCtx, { days: 30, now });
  check('0.16.0 30d threshold returns never, 400d, and 60d (skips recent, off, unavailable)',
    JSON.stringify(r30.shown.map((x) => x.id)) === JSON.stringify(['automation.never_fired', 'automation.old_400d', 'automation.old_60d']),
    r30.shown);
  const r90 = findQuietAutomations(qMem, qCtx, { days: 90, now });
  check('0.16.0 90d threshold excludes 60d',
    JSON.stringify(r90.shown.map((x) => x.id)) === JSON.stringify(['automation.never_fired', 'automation.old_400d']),
    r90.shown);
  const rNever = findQuietAutomations(qMem, qCtx, { days: 0, now });
  check('0.16.0 Never threshold returns only never-fired automations',
    JSON.stringify(rNever.shown.map((x) => x.id)) === JSON.stringify(['automation.never_fired']),
    rNever.shown);
  const rDis = findQuietAutomations(qMem, qCtx, { days: 30, now, dismissed: [{ k: 'q|automation.old_60d', at: now }] });
  check('0.16.0 dismissed quiet automation moves to hidden',
    rDis.shown.length === 2 && rDis.hidden.length === 1 && rDis.hidden[0].id === 'automation.old_60d',
    rDis);
  const rIgn = findQuietAutomations(qMem, qCtx, { days: 30, now, dismissed: [{ k: 'q|automation.old_60d', at: now }, { k: 'q|automation.old_400d', at: now, ever: true }] });
  check('0.18.3 quiet automations separate plain dismissed (hidden) from ignored for good (ignored)',
    rIgn.shown.length === 1 && rIgn.hidden.length === 1 && rIgn.hidden[0].id === 'automation.old_60d' && rIgn.ignored.length === 1 && rIgn.ignored[0].id === 'automation.old_400d',
    rIgn);
  // 0.16.2: one that has never run counts only once it has been there the whole window (30 days for "only never run")
  const made = (d) => ({ created_at: (now - d * 86400000) / 1000 });
  const nStates = { 'automation.new_2d': { state: 'on', attributes: { last_triggered: null } }, 'automation.made_45d': { state: 'on', attributes: { last_triggered: null } }, 'automation.made_100d': { state: 'on', attributes: { last_triggered: null } } };
  const nReg = { 'automation.new_2d': made(2), 'automation.made_45d': made(45), 'automation.made_100d': made(100) };
  const nCtx = { state: (id) => nStates[id], ent: (id) => nReg[id] };
  const ids = (r) => r.shown.map((x) => x.id).sort().join();
  check('0.16.2 a never-run automation is quiet only once it has been there the whole window: none made 2 days ago, 45 days ago only for 30',
    ids(findQuietAutomations(Object.keys(nStates), nCtx, { days: 30, now })) === 'automation.made_100d,automation.made_45d'
    && ids(findQuietAutomations(Object.keys(nStates), nCtx, { days: 90, now })) === 'automation.made_100d'
    && ids(findQuietAutomations(Object.keys(nStates), nCtx, { days: 0, now })) === 'automation.made_100d,automation.made_45d');

  // 0.20.0: deleted 32-hex entity UUIDs are reported as e_missing, and unhtml decodes escaped entities without double-escaping
  const goneUuid = 'deadbeefdeadbeefdeadbeefdeadbeef';
  const uuidProbs = findProblems(
    [{ key: 'automation.a', refs: [{ ref: goneUuid, role: 'trigger' }] }],
    ['automation.a'],
    { state: () => null, ent: () => null, dev: () => ({}), area: () => ({}), floor: () => ({}), label: () => ({}), service: () => true }
  );
  check('0.20.0 findProblems reports deleted 32-hex entity UUIDs as e_missing',
    uuidProbs.some((p) => p.kind === 'e_missing' && p.ref === goneUuid), uuidProbs);

  // 0.24.0: findContestedOutputs detects opposite commands with overlapping triggers, skips mutually exclusive triggers and disabled automations
  const cfgOn = { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.motion', to: 'on' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.hall' } }] };
  const cfgOff = { triggers: [{ trigger: 'time', at: '22:00:00' }], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.hall' } }] };
  const conflicts = (a, b) => findContestedOutputs([a, b].map((cfg, i) => ({
    key: 'automation.coop_' + i, cfg, refs: analyze(cfg, false, () => true).refs,
  }))).length;
  const scheduled = (cfg, at) => ({ ...cfg, triggers: [{ trigger: 'time', at }] });
  const gated = (cfg, state) => ({ ...cfg, conditions: [{ condition: 'state', entity_id: 'sun.sun', state }] });
  check('Coop light on and off at separate times or guarded by opposite sun states',
    !conflicts(scheduled(cfgOn, '6:00'), scheduled(cfgOff, '20:00:00'))
    && conflicts(scheduled(cfgOn, '6:00'), scheduled(cfgOff, '06:00:00')) === 1
    && !conflicts(gated(cfgOn, 'above_horizon'), gated(cfgOff, 'below_horizon'))
    && conflicts(gated(cfgOn, 'above_horizon'), gated(cfgOff, '{{ state }}')) === 1);
  const contestHit = findContestedOutputs([
    { key: 'automation.hall_motion', cfg: cfgOn, refs: analyze(cfgOn, false, () => true).refs, off: false },
    { key: 'automation.hall_bedtime', cfg: cfgOff, refs: analyze(cfgOff, false, () => true).refs, off: false },
  ]);
  check('0.24.0 findContestedOutputs flags opposite commands with overlapping triggers',
    contestHit.length === 1 && contestHit[0].kind === 'e_contest' && contestHit[0].sev === 'warn'
    && contestHit[0].ref === 'light.hall' && contestHit[0].by.length === 2
    && contestHit[0].cmds.includes('turn_on') && contestHit[0].cmds.includes('turn_off'), contestHit);

  // Mutually exclusive state triggers on the same entity (like open vs closed) are NOT flagged
  const cfgOpen = { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'timer.start', target: { entity_id: 'timer.garage_open' } }] };
  const cfgClose = { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'closed' }], actions: [{ action: 'timer.cancel', target: { entity_id: 'timer.garage_open' } }] };
  const contestExcl = findContestedOutputs([
    { key: 'automation.start_timer', cfg: cfgOpen, refs: analyze(cfgOpen, false, () => true).refs, off: false },
    { key: 'automation.cancel_timer', cfg: cfgClose, refs: analyze(cfgClose, false, () => true).refs, off: false },
  ]);
  check('0.24.0 findContestedOutputs skips mutually exclusive state triggers on same entity',
    contestExcl.length === 0, contestExcl);

  // Disabled automations are ignored
  const contestOff = findContestedOutputs([
    { key: 'automation.hall_motion', cfg: cfgOn, refs: analyze(cfgOn, false, () => true).refs, off: false },
    { key: 'automation.hall_bedtime', cfg: cfgOff, refs: analyze(cfgOff, false, () => true).refs, off: true },
  ]);
  check('0.24.0 findContestedOutputs ignores disabled automations', contestOff.length === 0, contestOff);

  // Different concrete setpoints on the same action verb are flagged
  const cfgWarm = { triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ action: 'climate.set_temperature', target: { entity_id: 'climate.living' }, data: { temperature: 20 } }] };
  const cfgCool = { triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ action: 'climate.set_temperature', target: { entity_id: 'climate.living' }, data: { temperature: 16 } }] };
  const contestTemp = findContestedOutputs([
    { key: 'automation.warm', cfg: cfgWarm, refs: analyze(cfgWarm, false, () => true).refs, off: false },
    { key: 'automation.cool', cfg: cfgCool, refs: analyze(cfgCool, false, () => true).refs, off: false },
  ]);
  check('0.24.0 findContestedOutputs flags conflicting setpoints',
    contestTemp.length === 1 && contestTemp[0].ref === 'climate.living'
    && contestTemp[0].cmds.includes('set_temperature(20)') && contestTemp[0].cmds.includes('set_temperature(16)'), contestTemp);

  // findOrphanHelpers excludes used helpers and separates o| dismissed & ever ignored
  const orph = findOrphanHelpers(
    [
      { id: 'input_boolean.used_one', name: 'Used', labels: ['garage'] },
      { id: 'input_boolean.unused_a', name: 'Alpha', labels: ['garage'] },
      { id: 'input_number.unused_b', name: 'Beta', labels: ['garage'] },
      { id: 'timer.unused_c', name: 'Gamma', labels: [] },
    ],
    new Set(['input_boolean.used_one']),
    { dismissed: [{ k: 'o|input_number.unused_b', at: 1 }, { k: 'o|timer.unused_c', at: 1, ever: true }] }
  );
  check('0.24.0 findOrphanHelpers excludes used helpers and separates dismissed and ignored',
    orph.shown.length === 1 && orph.shown[0].id === 'input_boolean.unused_a'
    && orph.hidden.length === 1 && orph.hidden[0].id === 'input_number.unused_b'
    && orph.ignored.length === 1 && orph.ignored[0].id === 'timer.unused_c', orph);
}


