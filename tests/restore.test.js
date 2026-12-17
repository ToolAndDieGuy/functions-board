// The restore engine (0.22.0, lib/restore.js): a snapshot against what's there now, planned in steps a person can
// check, carried out through the write gateway. Run: node --test tests/restore.test.js
const { restorePlan, restoreApply, restoreResult, restoreRecheck, canon, entryAnswers } = require('./lib/board-lib');
const { check } = require('./lib/check');

const A = (alias, id = '1001') => ({ dom: 'automation', entity_id: 'automation.garage_left_open', id, cfg: { id, alias } });
const target = {
  'label:garage': { name: 'Garage', icon: 'mdi:garage', color: null, description: null },
  'category:automation:c1': { name: 'Garage', icon: null },
  'automation:automation.garage_left_open': A('Garage left open'),
  'script:script.morning': { dom: 'script', entity_id: 'script.morning', id: 'morning', cfg: { alias: 'Morning', sequence: [] } },
  'helper:input_boolean:guest_mode': { dom: 'input_boolean', id: 'guest_mode', cfg: { name: 'Guest mode' } },
  'helper:counter:visits': { dom: 'counter', id: 'visits', cfg: { name: 'Visits', step: 1 } },
  'entry:e1': { domain: 'template', title: 'Door open', options: { state: '{{ 1 }}' } },
  'entry:e2': { domain: 'group', title: 'Doors', options: { entities: [] } },
  'entity:automation.garage_left_open': { entity_id: 'automation.garage_left_open', platform: 'automation', unique_id: '1001', name: null, icon: null, area_id: null, labels: ['garage'], categories: { automation: 'c1' } },
  'entity:input_boolean.guest_mode': { entity_id: 'input_boolean.guest_mode', platform: 'input_boolean', unique_id: 'guest_mode', name: 'Guests', icon: null, area_id: null, labels: ['garage'], categories: {} },
  'board:data': { functions: ['garage'], layouts: { garage: { nodes: {} } } },
  'board:checks': {},
};
const now = {
  'automation:automation.garage_left_open': A('Renamed in the editor'),
  'automation:automation.added_since': { dom: 'automation', entity_id: 'automation.added_since', id: '2002', cfg: { id: '2002', alias: 'Added since' } },
  'helper:counter:visits': { dom: 'counter', id: 'visits', cfg: { name: 'Visits', step: 2 } },
  'entry:e1': { domain: 'template', title: 'Door open', options: { state: '{{ 2 }}' } },
  'label:extra': { name: 'Extra' },
  'entity:automation.garage_left_open': { entity_id: 'automation.garage_left_open', platform: 'automation', unique_id: '1001', name: null, icon: null, area_id: null, labels: ['extra'], categories: { automation: 'c9', script: 'c3' } },
  'entity:light.kitchen': { entity_id: 'light.kitchen', platform: 'hue', unique_id: 'k', name: 'Kitchen', icon: null, area_id: 'kitchen', labels: ['extra'], categories: {} },
  'board:data': { functions: [], layouts: {} },
  'board:checks': {},
};

// the write gateway, kept in hand: what it was asked, answered as Home Assistant would
function pretendWriter(o = {}) {
  const calls = [];
  const rec = (op, ...a) => { calls.push([op, ...a]); if (o.fail && o.fail(op, a)) return Promise.reject(new Error('refused')); return Promise.resolve(o.answer ? o.answer(op, a) : {}); };
  return {
    calls,
    registry: (reg, op, data) => rec('registry', reg, op, data).then((r) => (reg === 'label' && op === 'create' ? { label_id: 'garage_2' } : reg === 'category' && op === 'create' ? { category_id: 'c1_2' } : r)),
    saveConfig: (dom, id, cfg) => rec('saveConfig', dom, id, cfg),
    deleteConfig: (dom, id) => rec('deleteConfig', dom, id),
    helper: (dom, op, data) => rec('helper', dom, op, data).then(() => (op === 'create' ? { id: 'guest_mode_2' } : {})),
    flowWrite: (id, body) => rec('flowWrite', id, body),
    deleteEntry: (id) => rec('deleteEntry', id),
    find: (test) => Promise.resolve([{ entity_id: 'input_boolean.guest_mode_2', platform: 'input_boolean', unique_id: 'guest_mode_2' }].find(test) || null),
  };
}

(async () => {
  check('canon: the same value whatever order its keys came in', canon({ b: 1, a: [{ d: 2, c: 3 }] }) === canon({ a: [{ c: 3, d: 2 }], b: 1 }) && canon({ a: 1 }) !== canon({ a: 2 }), null);

  const plan = restorePlan(target, now);
  const by = Object.fromEntries(plan.map((s) => [s.key, s]));
  const say = (k) => by[k] && `${by[k].change}/${by[k].how}/${by[k].tick ? 'ticked' : 'not'}`;
  check('plan: a config changed since is saved back, ticked', say('automation:automation.garage_left_open') === 'changed/save/ticked', say('automation:automation.garage_left_open'));
  check('plan: a config gone is saved again, ticked', say('script:script.morning') === 'gone/save/ticked', say('script:script.morning'));
  check('plan: a config added since is deleted only if ticked, and isn\'t to start with', say('automation:automation.added_since') === 'added/delete/not', say('automation:automation.added_since'));
  check('plan: a helper changed is updated, one gone is made again', say('helper:counter:visits') === 'changed/update/ticked' && say('helper:input_boolean:guest_mode') === 'gone/make/ticked', [say('helper:counter:visits'), say('helper:input_boolean:guest_mode')]);
  check('plan: a setup-flow helper\'s settings are put back; one gone is left for the person, in words', say('entry:e1') === 'changed/options/ticked' && say('entry:e2') === 'gone/manual/not' && by['entry:e2'].why === 'entry_gone', [say('entry:e1'), say('entry:e2')]);
  check('plan: a label gone is made again; one added since isn\'t deleted to start with', say('label:garage') === 'gone/make/ticked' && say('label:extra') === 'added/delete/not', [say('label:garage'), say('label:extra')]);
  check('plan: registry settings that changed, an entity gone (its settings once it\'s made again) and one labelled since (not ticked)', say('entity:automation.garage_left_open') === 'changed/registry/ticked' && say('entity:input_boolean.guest_mode') === 'gone/registry/ticked' && say('entity:light.kitchen') === 'added/registry/not', [say('entity:automation.garage_left_open'), say('entity:input_boolean.guest_mode'), say('entity:light.kitchen')]);
  check('plan: the board\'s data changed; unchanged checks aren\'t a step', say('board:data') === 'changed/board/ticked' && !by['board:checks'], Object.keys(by));
  const order = plan.map((s) => s.kind);
  check('plan: labels and categories first, then configs and helpers, the registries, the board; what was added since last', order[0] === 'label' && order.indexOf('entity') > order.indexOf('helper') && order.indexOf('board') > order.indexOf('entity') && plan[plan.length - 1].key === 'label:extra', plan.map((s) => s.key));
  check('plan: each step has a name for people', by['automation:automation.garage_left_open'].name === 'Garage left open' && by['helper:counter:visits'].name === 'Visits' && by['entry:e1'].name === 'Door open', null);

  // carried out
  const w = pretendWriter();
  const board = {};
  const r = await restoreApply(plan, w, { setBoard: (d) => { board.data = d; } });
  const got = (op, pred) => w.calls.filter((c) => c[0] === op && (!pred || pred(c)));
  check('apply: nothing that wasn\'t ticked is done', !got('deleteConfig').length && !got('registry', (c) => c[2] === 'delete').length && !got('registry', (c) => c[3].entity_id === 'light.kitchen').length, w.calls);
  check('apply: a label made again; its new id is what the entities and the board are given', got('registry', (c) => c[1] === 'label' && c[2] === 'create').length === 1
    && got('registry', (c) => c[1] === 'entity' && c[3].entity_id === 'automation.garage_left_open')[0][3].labels.join() === 'garage_2' && board.data.functions.join() === 'garage_2' && 'garage_2' in board.data.layouts, { calls: w.calls, board });
  const ent = got('registry', (c) => c[1] === 'entity' && c[3].entity_id === 'automation.garage_left_open')[0][3];
  check('apply: a category taken off is named with null; one made again by its new id', ent.categories.script === null && ent.categories.automation === 'c1_2', ent.categories);
  check('apply: configs and helpers saved, updated and made through the gateway', got('saveConfig').map((c) => c[1] + ':' + c[2]).sort().join() === 'automation:1001,script:morning' && got('helper', (c) => c[2] === 'update')[0][3].counter_id === 'visits' && got('helper', (c) => c[2] === 'create').length === 1 && got('flowWrite')[0][1] === 'e1', w.calls);
  const renamed = got('registry', (c) => c[1] === 'entity' && c[3].entity_id === 'input_boolean.guest_mode_2')[0];
  check('apply: a helper made again (with a new id) gets its entity id and settings back', renamed && renamed[3].new_entity_id === 'input_boolean.guest_mode' && renamed[3].name === 'Guests' && renamed[3].labels.join() === 'garage_2', renamed);
  check('apply: everything ticked done, nothing failed', r.failed.length === 0 && r.done.length === plan.filter((s) => s.tick).length, r);

  // ticked by the person: what was added since goes; a failure doesn't stop the rest
  const plan2 = restorePlan(target, now).map((s) => Object.assign(s, { tick: s.how !== 'manual' }));
  const w2 = pretendWriter({ fail: (op, a) => op === 'saveConfig' && a[0] === 'script' });
  const r2 = await restoreApply(plan2, w2, {});
  check('apply: ticked, what was added since is deleted, and an entity labelled since loses only its labels', w2.calls.some((c) => c[0] === 'deleteConfig' && c[2] === '2002') && w2.calls.some((c) => c[0] === 'registry' && c[1] === 'label' && c[2] === 'delete' && c[3].label_id === 'extra')
    && canon(w2.calls.find((c) => c[0] === 'registry' && c[3].entity_id === 'light.kitchen')[3]) === canon({ entity_id: 'light.kitchen', labels: [] }), w2.calls.filter((c) => c[0] !== 'saveConfig'));
  check('apply: one step failing is reported in words, and the rest are done', r2.failed.length === 1 && r2.failed[0].key === 'script:script.morning' && r2.failed[0].error === 'refused' && r2.done.length === plan2.filter((s) => s.tick && s.how !== 'manual').length - 1, r2.failed);
})();

// 0.22.0: an entity id taken since by another: the settings go back on under the id it has now
(async () => {
  const target = { 'helper:input_boolean:guest_mode': { dom: 'input_boolean', id: 'guest_mode', cfg: { name: 'Guest mode' } }, 'entity:input_boolean.guest_mode': { entity_id: 'input_boolean.guest_mode', platform: 'input_boolean', unique_id: 'guest_mode', name: 'Guests', icon: null, area_id: null, labels: [], categories: {} } };
  const calls = [];
  const w = {
    helper: () => Promise.resolve({ id: 'guest_mode_2' }),
    find: (t) => Promise.resolve([{ entity_id: 'input_boolean.guest_mode_2', platform: 'input_boolean', unique_id: 'guest_mode_2' }].find(t) || null),
    registry: (reg, op, data, o) => { calls.push(Object.assign({}, data)); return data.new_entity_id ? (o && 'fallback' in o ? Promise.resolve(o.fallback) : Promise.reject(new Error('taken'))) : Promise.resolve({}); },
  };
  const r = await restoreApply(restorePlan(target, {}), w);
  check('apply: an entity id taken since by another: its settings go back on under the id it has now', r.failed.length === 0 && calls.length === 2 && calls[1].entity_id === 'input_boolean.guest_mode_2' && !('new_entity_id' in calls[1]) && calls[1].name === 'Guests', { r, calls });
})();

// 0.22.2: a scene made in the UI is registered by the 'homeassistant' platform: gone and saved again, its registry
// settings go back on (they were skipped, as if it were a helper nothing had made again)
(async () => {
  const target = {
    'scene:scene.evening': { dom: 'scene', entity_id: 'scene.evening', id: 'ev1', cfg: { id: 'ev1', name: 'Evening', entities: {} } },
    'entity:scene.evening': { entity_id: 'scene.evening', platform: 'homeassistant', unique_id: 'ev1', name: null, icon: null, area_id: 'lounge', labels: ['garage'], categories: {} },
  };
  const w = pretendWriter();
  w.find = (test) => Promise.resolve([{ entity_id: 'scene.evening', platform: 'homeassistant', unique_id: 'ev1' }].find(test) || null);
  const r = await restoreApply(restorePlan(target, {}), w);
  const reg = w.calls.find((c) => c[0] === 'registry' && c[1] === 'entity');
  check('apply: a scene gone and saved again gets its registry settings back', r.skipped.length === 0 && !!reg && reg[3].entity_id === 'scene.evening' && reg[3].area_id === 'lounge' && reg[3].labels.join() === 'garage', { r, calls: w.calls });
})();

// 0.22.2: renamed since (the same config id, another entity id) is one item that changed, not one gone and one added
(async () => {
  const cfg = (alias) => ({ id: '123', alias });
  const target = {
    'automation:automation.old': { dom: 'automation', entity_id: 'automation.old', id: '123', cfg: cfg('Old') },
    'entity:automation.old': { entity_id: 'automation.old', platform: 'automation', unique_id: '123', name: null, icon: null, area_id: null, labels: ['garage'], categories: {} },
  };
  const now = {
    'automation:automation.new': { dom: 'automation', entity_id: 'automation.new', id: '123', cfg: cfg('New') },
    'entity:automation.new': { entity_id: 'automation.new', platform: 'automation', unique_id: '123', name: null, icon: null, area_id: null, labels: [], categories: {} },
  };
  const plan = restorePlan(target, now);
  const say = plan.map((s) => s.key + '=' + s.change).sort().join();
  check('plan: renamed since, it\'s one item changed: no "gone" and no "added since" for it', say === 'automation:automation.old=changed,entity:automation.old=changed', say);
  const w = pretendWriter();
  await restoreApply(plan.map((s) => Object.assign(s, { tick: true })), w);
  const reg = w.calls.find((c) => c[0] === 'registry' && c[1] === 'entity');
  check('apply: its config is saved under its id, never deleted, and its settings go on the entity id it has now', w.calls.some((c) => c[0] === 'saveConfig' && c[2] === '123') && !w.calls.some((c) => c[0] === 'deleteConfig') && reg && reg[3].entity_id === 'automation.new' && !('new_entity_id' in reg[3]) && reg[3].labels.join() === 'garage', w.calls);
})();

// 0.22.2: no snapshot (or a write not allowed in this mode): the batch stops, and nothing after it is done
(async () => {
  const w = pretendWriter({ fail: () => true });
  const orig = w.saveConfig;
  w.saveConfig = (...a) => orig(...a).catch(() => { throw Object.assign(new Error('no snapshot'), { code: 'no_snapshot' }); });
  const t = { 'automation:automation.a': A('A', '1'), 'automation:automation.b': Object.assign(A('B', '2'), { entity_id: 'automation.b' }) };
  let e = null;
  try { await restoreApply(restorePlan(t, {}), w); } catch (x) { e = x; }
  check('apply: a write refused for no snapshot stops the batch: it\'s thrown, and nothing after it is tried', e && e.code === 'no_snapshot' && w.calls.length === 1, { e: e && e.code, calls: w.calls.length });
})();

// 0.36.3 (an audit: identity and references)
(async () => {
  const { restoreStale, relabelConfig } = require('./lib/board-lib');
  // D03: an entity id used since by another entity (another integration and unique id): its old settings aren't put on it
  const old = { entity_id: 'light.kitchen', platform: 'mqtt', unique_id: 'old', name: null, icon: null, area_id: null, labels: ['old'], categories: {} };
  const cur = { entity_id: 'light.kitchen', platform: 'hue', unique_id: 'new', name: null, icon: null, area_id: null, labels: ['new'], categories: {} };
  const p = restorePlan({ 'entity:light.kitchen': old }, { 'entity:light.kitchen': cur });
  check('D03 an entity id another entity uses now: listed for the person, unticked, never written', p.length === 1 && p[0].how === 'manual' && p[0].why === 'reused_id' && !p[0].tick, p);
  const pc = restorePlan({ 'automation:automation.a': A('A', '1') }, { 'automation:automation.a': A('B', '2') });
  check('D03 ... an automation\'s entity id used by another automation (another id) too', pc.length === 1 && pc[0].why === 'reused_id' && !pc[0].tick, pc);
  // D04: a label made again under a new id: the configs restored with it target the new id; a template quoting it is said
  const t = { 'label:old': { name: 'Old' }, 'automation:automation.a': { dom: 'automation', entity_id: 'automation.a', id: '1', cfg: { id: '1', actions: [{ action: 'light.turn_on', target: { label_id: 'old' } }, { action: 'light.turn_off', target: { label_id: ['old', 'keep'] } }, { if: [{ condition: 'template', value_template: "{{ label_entities('old') | count > 0 }}" }] }] } } };
  const w = pretendWriter();
  w.registry = async (reg, op, data) => { w.calls.push(['registry', reg, op, data]); return op === 'create' ? { label_id: 'old_2' } : {}; };
  const res = await restoreApply(restorePlan(t, {}), w);
  const saved = w.calls.find((c) => c[0] === 'saveConfig');
  const acts = saved && saved[3].actions;
  check('D04 a label made again (new id): the restored automation\'s targets name the new id', acts && acts[0].target.label_id === 'old_2' && acts[1].target.label_id.join() === 'old_2,keep', acts);
  check('D04 ... a template quoting the old id isn\'t rewritten, and is said', acts && /label_entities\('old'\)/.test(acts[2].if[0].value_template) && res.notes.length === 1 && res.notes[0].why === 'label_template', res.notes);
  check('D04 ... nothing to map: the config is as it was', relabelConfig({ a: { label_id: 'x' } }, { x: 'x' }).cfg.a.label_id === 'x', null);
  // D37: a reviewed plan whose item changed since the review isn't carried out
  const t2 = { 'automation:automation.a': A('Snap', '1') }, now = { 'automation:automation.a': A('Reviewed', '1') };
  const plan = restorePlan(t2, now);
  check('D37 unchanged since the review: nothing stale', restoreStale(plan, now).length === 0, null);
  check('D37 edited since the review: that step is stale', restoreStale(plan, { 'automation:automation.a': A('Edited since', '1') }).join() === 'automation:automation.a', null);
  // 0.36.6 (D19) a device labelled in the snapshot, its label taken off since and renamed in Home Assistant: only its
  // labels come back (it isn't "gone", and its new name stays)
  {
    const t3 = { 'device:d1': { labels: ['fn'], name_by_user: 'Old name', area_id: 'garage' } };
    const plan = restorePlan(t3, {});
    check('D19 a device with no label now is changed (its labels), not gone', plan.length === 1 && plan[0].change === 'changed' && plan[0].tick, plan);
    const w = pretendWriter();
    await restoreApply(plan, w);
    const call = w.calls.find((c) => c[0] === 'registry');
    check('D19 ... and only its labels are written: its name and area as they are now', call && JSON.stringify(call[3]) === JSON.stringify({ device_id: 'd1', labels: ['fn'] }), call);
    const same = restorePlan({ 'device:d1': { labels: ['fn'], name_by_user: 'Old' } }, { 'device:d1': { labels: ['fn'], name_by_user: 'Renamed since' } });
    check('D19 ... a device renamed since but labelled the same: nothing to put back', same.length === 0, same);
  }
  // ---- 0.36.8 (C01) a setup-flow helper's settings put back through its form's own fields
  {
    const t = { 'entry:e1': { domain: 'template', title: 'Door', options: { template_type: 'sensor', name: 'Door', state: '{{ 1 }}', unit_of_measurement: 'W', advanced_options: { availability: '{{ true }}' } } } };
    const n = { 'entry:e1': { domain: 'template', title: 'Door', options: { template_type: 'sensor', name: 'Door', state: '{{ 2 }}', unit_of_measurement: 'W', device_class: 'power' } } };
    const w = pretendWriter();
    await restoreApply(restorePlan(t, n), w, {});
    const call = w.calls.find((c) => c[0] === 'flowWrite');
    const form = [{ name: 'state' }, { name: 'unit_of_measurement' }, { name: 'device_class' }, { name: 'state_class' }, { name: 'device_id' }, { name: 'advanced_options', type: 'expandable', schema: [{ name: 'availability' }] }];
    const ans = call && (typeof call[2] === 'function' ? call[2](form) : call[2]);
    check('0.36.8 (C01) a template helper is answered with its form\'s fields only: no template_type or name; its folded section under its own name; a field empty then left out (cleared)',
      JSON.stringify(ans) === JSON.stringify({ state: '{{ 1 }}', unit_of_measurement: 'W', advanced_options: { availability: '{{ true }}' } }), ans);
    const grp = entryAnswers([{ name: 'entities' }, { name: 'hide_members' }, { name: 'all' }], { group_type: 'binary_sensor', name: 'Doors', entities: ['binary_sensor.a'], hide_members: false, all: true });
    const thr = entryAnswers([{ name: 'hysteresis' }, { name: 'lower' }, { name: 'upper' }, { name: 'entity_id' }], { name: 'Hot', entity_id: 'sensor.t', lower: null, upper: 25, hysteresis: 1 });
    const old = entryAnswers([{ name: 'state' }, { name: 'advanced_options', type: 'expandable', schema: [{ name: 'availability' }] }], { state: '{{ 1 }}', availability: '{{ x }}' });
    check('0.36.8 (C01) a group without its group_type (false kept); a threshold without its empty limit; an older entry\'s setting found for its section',
      JSON.stringify(grp) === '{"entities":["binary_sensor.a"],"hide_members":false,"all":true}' && JSON.stringify(thr) === '{"hysteresis":1,"upper":25,"entity_id":"sensor.t"}'
      && JSON.stringify(old) === '{"state":"{{ 1 }}","advanced_options":{"availability":"{{ x }}"}}', { grp, thr, old });
  }
})();

// 0.36.12: what's put back is what was saved, problems and all. A config that named an entity that's gone (then or
// now) is written exactly as it was kept; it's Problems that says so afterwards, not the restore that leaves it out.
(async () => {
  const cfg = { id: 'b1', alias: 'Broken then', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.gone_long_ago', to: 'on' }], actions: [{ action: 'nothing.at_all', target: { entity_id: 'light.never_was' } }] };
  const target = { 'automation:automation.broken_then': { dom: 'automation', entity_id: 'automation.broken_then', id: 'b1', cfg } };
  const now = { 'automation:automation.broken_then': { dom: 'automation', entity_id: 'automation.broken_then', id: 'b1', cfg: { id: 'b1', alias: 'Mended since', triggers: [], actions: [] } } };
  const plan = restorePlan(target, now), w = pretendWriter();
  const r = await restoreApply(plan, w);
  const saved = w.calls.find((c) => c[0] === 'saveConfig');
  check('apply: a config kept with problems (an entity and an action that don\'t exist) is ticked and put back exactly as kept', plan.length === 1 && plan[0].tick && r.failed.length === 0 && !!saved && JSON.stringify(saved[3]) === JSON.stringify(cfg), { plan, r, calls: w.calls });
})();

// 0.37.1: what a restore came to, a row for each thing asked: done, not done (refused), not known (no answer came),
// and the rows sorted again from a read of what is there now.
(async () => {
  const cfgOf = (id, alias) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: { id, alias, triggers: [], actions: [] } });
  const target = { 'automation:automation.a': cfgOf('a', 'A then'), 'automation:automation.b': cfgOf('b', 'B then'), 'automation:automation.c': cfgOf('c', 'C then') };
  const now = { 'automation:automation.a': cfgOf('a', 'A now'), 'automation:automation.b': cfgOf('b', 'B now'), 'automation:automation.c': cfgOf('c', 'C now') };
  const plan = restorePlan(target, now);
  const w = pretendWriter();
  const save = w.saveConfig;
  w.saveConfig = (dom, id, cfg) => (id === 'b' ? Promise.reject(Object.assign(new Error('Message malformed'), { code: 'invalid_format' })) : id === 'c' ? Promise.reject(Object.assign(new Error('no answer'), { code: 'timeout' })) : save(dom, id, cfg));
  const res = await restoreApply(plan, w);
  const rows = restoreResult(plan, res), by = Object.fromEntries(rows.map((r) => [r.key.split('.')[1], r]));
  check('result: a row for each thing asked: done, not done with what Home Assistant said, and not known when no answer came', rows.length === 3 && by.a.state === 'done' && by.b.state === 'not' && /malformed/.test(by.b.why) && by.c.state === 'unknown', rows);
  // read again: c was in fact made, b still isn't
  const again = restoreRecheck(rows, restorePlan(target, Object.assign({}, now, { 'automation:automation.a': target['automation:automation.a'], 'automation:automation.c': target['automation:automation.c'] })));
  const by2 = Object.fromEntries(again.map((r) => [r.key.split('.')[1], r]));
  check('result: read again, what was not known is known (made: done), and what still differs is not done', by2.c.state === 'done' && by2.c.checked === true && by2.b.state === 'not' && by2.a.state === 'done' && !by2.a.checked, again);
  const none = restoreRecheck(rows, restorePlan(target, now));
  check('result: read again with nothing made, what was not known is not done', none.find((r) => /\.c$/.test(r.key)).state === 'not' && none.find((r) => /\.a$/.test(r.key)).state === 'done', none);
})();
