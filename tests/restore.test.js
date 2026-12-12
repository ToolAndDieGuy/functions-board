// The restore engine (0.22.0, lib/restore.js): a snapshot against what's there now, planned in steps a person can
// check, carried out through the write gateway. Run: node --test tests/restore.test.js
const { restorePlan, restoreApply, restoreScope, canon } = require('./lib/board-lib');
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

// 0.24.0: restoreScope filters a whole-home plan down to one function's items, layout, and checks
(async () => {
  const t = {
    'label:garage': { name: 'Garage' },
    'label:morning': { name: 'Morning' },
    'automation:automation.g1': { dom: 'automation', entity_id: 'automation.g1', id: 'g1', cfg: { id: 'g1', alias: 'G1 old' } },
    'automation:automation.m1': { dom: 'automation', entity_id: 'automation.m1', id: 'm1', cfg: { id: 'm1', alias: 'M1 old' } },
    'helper:input_boolean:gb': { dom: 'input_boolean', id: 'gb', cfg: { name: 'GB old' } },
    'helper:input_boolean:mb': { dom: 'input_boolean', id: 'mb', cfg: { name: 'MB old' } },
    'entity:automation.g1': { entity_id: 'automation.g1', platform: 'automation', unique_id: 'g1', labels: ['garage'], categories: {} },
    'entity:automation.m1': { entity_id: 'automation.m1', platform: 'automation', unique_id: 'm1', labels: ['morning'], categories: {} },
    'entity:input_boolean.gb': { entity_id: 'input_boolean.gb', platform: 'input_boolean', unique_id: 'gb', labels: ['garage'], categories: {} },
    'entity:input_boolean.mb': { entity_id: 'input_boolean.mb', platform: 'input_boolean', unique_id: 'mb', labels: ['morning'], categories: {} },
    'board:data': { functions: ['garage', 'morning'], layouts: { garage: { nodes: { a: { x: 1, y: 1 } } }, morning: { nodes: { b: { x: 2, y: 2 } } } } },
    'board:checks': { garage: [{ id: 'c1' }], morning: [{ id: 'c2' }] },
  };
  const n = Object.assign(JSON.parse(JSON.stringify(t)), {
    'automation:automation.g1': { dom: 'automation', entity_id: 'automation.g1', id: 'g1', cfg: { id: 'g1', alias: 'G1 new' } },
    'automation:automation.m1': { dom: 'automation', entity_id: 'automation.m1', id: 'm1', cfg: { id: 'm1', alias: 'M1 new' } },
    'helper:input_boolean:gb': { dom: 'input_boolean', id: 'gb', cfg: { name: 'GB new' } },
    'helper:input_boolean:mb': { dom: 'input_boolean', id: 'mb', cfg: { name: 'MB new' } },
    'board:data': { functions: ['garage', 'morning'], layouts: { garage: { nodes: { a: { x: 1, y: 1 } } }, morning: { nodes: { b: { x: 99, y: 99 } } } } },
    'board:checks': { garage: [{ id: 'c1' }], morning: [] },
  });
  const plan = restorePlan(t, n);
  const shared = restoreScope(plan, t, n, 'garage', { ents: [
    { entity_id: 'input_boolean.gb', platform: 'input_boolean', unique_id: 'gb', labels: ['garage', 'morning'] },
    { entity_id: 'automation.g1', labels: ['garage', 'morning'] },
  ] });
  check('Shared helper and automation are opt-in only in this function',
    shared.length === 2 && shared.every((s) => !s.tick && s.shared.includes('morning')) && plan.every((s) => s.tick), shared);
  const gOnly = restoreScope(plan, t, n, 'garage').map((s) => s.key).sort();
  const mOnly = restoreScope(plan, t, n, 'morning').map((s) => s.key).sort();
  check('0.24.0 restoreScope: includes only this function\'s items and skips board:data/checks when only another function changed',
    gOnly.join() === 'automation:automation.g1,helper:input_boolean:gb'
    && mOnly.join() === 'automation:automation.m1,board:checks,board:data,helper:input_boolean:mb', { gOnly, mOnly });
})();

(async () => {
  const t = {
    'entity:light.a': { entity_id: 'light.a', labels: ['garage', 'old'], name: 'Earlier' },
    'entity:light.b': { entity_id: 'light.b', labels: ['garage'], platform: 'lamp', unique_id: '42' },
    'board:data': { functions: ['morning'], layouts: { morning: { notes: ['other'] } } },
    'board:checks': { morning: [{ id: 'other' }] },
  };
  const n = {
    'entity:light.a': { entity_id: 'light.a', labels: ['morning'], name: 'Later' },
    'board:data': { functions: ['garage', 'morning'], layouts: { garage: {}, morning: {} } },
    'board:checks': { garage: [{ id: 'a' }] },
  };
  const plan = restorePlan(t, n);
  const scoped = restoreScope(plan, t, n, 'garage', { ents: [{ ...t['entity:light.b'], labels: [], name: 'Keep' }] });
  const byKey = Object.fromEntries(scoped.map((s) => [s.key, s]));
  check('A function absent in the snapshot is never removed by default', byKey['board:data'].removes && !byKey['board:data'].tick);
  check('Only this function can enter the scoped board documents', scoped.filter((s) => s.kind === 'board').every((s) => !JSON.stringify(s).includes('morning')));
  const w = pretendWriter();
  byKey['entity:light.a'].tick = true;
  await restoreApply(scoped, w);
  const messages = w.calls.filter(([op]) => op === 'registry').map((c) => c[3]);
  check('Opting in still retains other memberships, including labels added since the snapshot', messages.some((m) => m.entity_id === 'light.a' && m.labels.join() === 'garage,morning'), messages);
  check('Removing the last label from a live light can be undone without renaming it', messages.some((m) => m.entity_id === 'light.b' && m.labels.join() === 'garage' && !('name' in m)), messages);
  check('Scope projection leaves the original and whole-home plan intact', t['entity:light.a'].labels.join() === 'garage,old' && plan.find((s) => s.key === 'board:data').tick);
})();
