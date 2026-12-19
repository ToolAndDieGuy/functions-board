// The restore engine (0.22.0, lib/restore.js): a snapshot against what's there now, planned in steps a person can
// check, carried out through the write gateway. Run: node --test tests/restore.test.js
const { restorePlan, restoreApply, restoreResult, restoreRecheck, labelsNamed, canon, entryAnswers } = require('./lib/board-lib');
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
  // (0.37.1: its entity id at once, before the configs that name it are saved; its settings with the other settings)
  const renamed = got('registry', (c) => c[1] === 'entity' && c[3].entity_id === 'input_boolean.guest_mode_2')[0], settings = got('registry', (c) => c[1] === 'entity' && c[3].entity_id === 'input_boolean.guest_mode')[0];
  const at = (f) => w.calls.findIndex(f);
  check('apply: a helper made again (with a new id) gets its entity id and settings back', renamed && renamed[3].new_entity_id === 'input_boolean.guest_mode' && settings && !('new_entity_id' in settings[3]) && settings[3].name === 'Guests' && settings[3].labels.join() === 'garage_2', { renamed, settings });
  check('apply (0.37.1): helpers are made, and have their entity ids back, before any config is saved', at((c) => c[0] === 'helper' && c[2] === 'create') < at((c) => c[0] === 'saveConfig') && at((c) => c[0] === 'registry' && c[3].new_entity_id) < at((c) => c[0] === 'saveConfig'), w.calls.map((c) => c.slice(0, 3).join(' ')));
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
  check('apply: an entity id taken since by another: its settings go back on under the id it has now', r.failed.length === 0 && calls.length === 2 && calls[0].new_entity_id === 'input_boolean.guest_mode' && calls[1].entity_id === 'input_boolean.guest_mode_2' && !('new_entity_id' in calls[1]) && calls[1].name === 'Guests', { r, calls });
  check('apply (0.37.1): ... and it is said: the helper came back under another entity id', r.notes.length === 1 && r.notes[0].why === 'id_taken' && r.notes[0].id === 'input_boolean.guest_mode' && r.notes[0].now === 'input_boolean.guest_mode_2', r.notes);
})();
// (0.37.3) an automation made again comes back under the entity id Home Assistant gives it; its own is asked back with
// its settings, and when that id was taken in the meantime the settings still go back on, under the id it has now
(async () => {
  const target = { 'automation:automation.door': { dom: 'automation', entity_id: 'automation.door', id: '3003', cfg: { id: '3003', alias: 'Door' } },
    'entity:automation.door': { entity_id: 'automation.door', platform: 'automation', unique_id: '3003', name: 'Front door', icon: null, area_id: null, labels: [], categories: {} } };
  const calls = [];
  const w = {
    saveConfig: () => Promise.resolve({}),
    find: (t) => Promise.resolve([{ entity_id: 'automation.door_2', platform: 'automation', unique_id: '3003' }].find(t) || null),
    registry: (reg, op, data, o) => { calls.push(Object.assign({}, data)); return data.new_entity_id ? (o && 'fallback' in o ? Promise.resolve(o.fallback) : Promise.reject(new Error('taken'))) : Promise.resolve({}); },
  };
  const r = await restoreApply(restorePlan(target, {}), w);
  check('apply (0.37.3): an automation made again whose entity id was taken meanwhile: its settings go back on under the id it has now', r.failed.length === 0 && calls.length === 2 && calls[0].new_entity_id === 'automation.door' && calls[1].entity_id === 'automation.door_2' && !('new_entity_id' in calls[1]) && calls[1].name === 'Front door', { r, calls });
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

// 0.37.1 (N06): the domain is part of who an entity is. A sensor and a binary sensor of one integration with one
// unique id are two things: the one gone isn't taken for the other under a new name.
(() => {
  const reg = (id, extra) => Object.assign({ entity_id: id, platform: 'acme', unique_id: 'p1', name: null, icon: null, area_id: null, labels: [], categories: {} }, extra);
  const target = { 'entity:sensor.power': reg('sensor.power', { labels: ['garage'] }) };
  const now = { 'entity:binary_sensor.power_ok': reg('binary_sensor.power_ok') };
  const plan = restorePlan(target, now), gone = plan.find((s) => s.key === 'entity:sensor.power');
  check('N06 a binary sensor with the sensor\'s platform and unique id isn\'t the sensor renamed: the sensor is gone', !!gone && gone.change === 'gone' && !gone.now && !plan.some((s) => s.key === 'entity:sensor.power' && s.change === 'changed'), plan.map((s) => [s.key, s.change]));
  const plan2 = restorePlan(target, { 'entity:sensor.power_w': reg('sensor.power_w') });
  check('N06 ... while the sensor under a new entity id is the sensor, changed where it is', plan2.length === 1 && plan2[0].key === 'entity:sensor.power' && plan2[0].change === 'changed' && plan2[0].now.entity_id === 'sensor.power_w', plan2.map((s) => [s.key, s.change]));
})();

// 0.37.1 (N49, N08): what a config names is put back before it, and a config isn't saved naming what couldn't be.
(async () => {
  const auto = (id, cfg) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: Object.assign({ id, alias: id, triggers: [] }, cfg) });
  const helper = { dom: 'input_boolean', id: 'guest', cfg: { name: 'Guest' } };
  const hreg = { entity_id: 'input_boolean.guest', platform: 'input_boolean', unique_id: 'guest', name: null, icon: null, area_id: null, labels: [], categories: {} };
  const target = {
    'helper:input_boolean:guest': helper, 'entity:input_boolean.guest': hreg,
    'automation:automation.uses': auto('uses', { actions: [{ action: 'light.turn_on', target: { entity_id: 'light.a' } }], conditions: [{ condition: 'state', entity_id: 'input_boolean.guest', state: 'on' }] }),
    'automation:automation.tpl': auto('tpl', { actions: [{ delay: "{{ 5 if is_state('input_boolean.guest', 'on') else 1 }}" }] }),
    'automation:automation.other': auto('other', { actions: [{ action: 'light.turn_on', target: { entity_id: 'light.b' } }] }),
  };
  const now = { 'automation:automation.uses': auto('uses', { actions: [] }), 'automation:automation.tpl': auto('tpl', { actions: [] }), 'automation:automation.other': auto('other', { actions: [] }) };
  const plan = restorePlan(target, now), by = (k) => plan.find((s) => s.key === k);
  check('N49 the plan: a config that names a helper being made again needs it (by a field or a template); one that doesn\'t, doesn\'t', canon(by('automation:automation.uses').needs) === canon(['helper:input_boolean:guest']) && canon(by('automation:automation.tpl').needs) === canon(['helper:input_boolean:guest']) && !by('automation:automation.other').needs, plan.map((s) => [s.key, s.needs]));
  check('N49 the plan: the helper comes before the configs', plan.findIndex((s) => s.kind === 'helper') < plan.findIndex((s) => s.kind === 'automation'), plan.map((s) => s.key));
  // the helper can't be made: what names it is left, the rest is put back
  const w = pretendWriter({ fail: (op) => op === 'helper' });
  const r = await restoreApply(plan, w);
  check('N49 the helper not made: the configs that name it are not saved, and said with what they need; the one that doesn\'t is', r.held.map((h) => h.key).sort().join() === 'automation:automation.tpl,automation:automation.uses' && r.held[0].needs.join() === 'helper:input_boolean:guest' && w.calls.filter((c) => c[0] === 'saveConfig').map((c) => c[2]).join() === 'other', { held: r.held, calls: w.calls.map((c) => c.slice(0, 3)) });
  const rows = restoreResult(plan, r), held = rows.find((x) => x.key === 'automation:automation.uses');
  check('N49 ... in the result they are left (held), naming what they wait for by its name', held.state === 'held' && held.needs.join() === 'Guest' && rows.find((x) => x.key === 'helper:input_boolean:guest').state === 'not', rows);
  // made, but its entity id is another's by then: the same
  const w2 = pretendWriter();
  w2.registry = (reg, op, data, o) => { w2.calls.push(['registry', reg, op, data]); return data.new_entity_id ? Promise.resolve(o && 'fallback' in o ? o.fallback : {}) : Promise.resolve({}); };
  w2.find = (t) => Promise.resolve([{ entity_id: 'input_boolean.guest_2', platform: 'input_boolean', unique_id: 'guest_mode_2' }].find(t) || null);
  const r2 = await restoreApply(restorePlan(target, now), w2);
  check('N49 the helper made but its entity id refused (taken): what names the old id is not saved pointing at what has it now', r2.held.length === 2 && r2.notes.some((n) => n.why === 'id_taken' && n.now === 'input_boolean.guest_2') && w2.calls.filter((c) => c[0] === 'saveConfig').map((c) => c[2]).join() === 'other', { held: r2.held, notes: r2.notes });
  // known when the plan is made: another thing has the helper's entity id now
  const now3 = Object.assign({}, now, { 'entity:input_boolean.guest': Object.assign({}, hreg, { platform: 'template', unique_id: 'zzz' }) });
  const plan3 = restorePlan(target, now3), u3 = plan3.find((s) => s.key === 'automation:automation.uses'), o3 = plan3.find((s) => s.key === 'automation:automation.other');
  check('N49 its entity id already another thing\'s when the plan is made: the configs naming it are listed to look at, not ticked; the rest are', u3.how === 'manual' && u3.why === 'needs_id' && u3.tick === false && u3.ids.join() === 'input_boolean.guest' && o3.how === 'save' && o3.tick === true && plan3.find((s) => s.kind === 'helper').idTaken === 'input_boolean.guest', plan3.map((s) => [s.key, s.how, s.why]));
})();

(async () => {
  const auto = (id, cfg) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: Object.assign({ id, alias: id, triggers: [] }, cfg) });
  const byLabel = (extra) => auto('labelled', Object.assign({ actions: [{ action: 'light.turn_off', target: { label_id: ['garage', 'other'] } }] }, extra));
  const same = auto('quiet', { actions: [{ action: 'light.turn_on', target: { label_id: 'garage' } }], description: 'not changed since' });
  const ent = { entity_id: 'light.a', platform: 'hue', unique_id: 'a', name: null, icon: null, area_id: null, labels: ['garage', 'other'], categories: {} };
  const target = { 'label:garage': { name: 'Garage' }, 'label:other': { name: 'Other' }, 'automation:automation.labelled': byLabel(), 'automation:automation.quiet': same, 'entity:light.a': ent };
  const now = { 'label:other': { name: 'Other' }, 'automation:automation.labelled': byLabel({ description: 'edited' }), 'automation:automation.quiet': same, 'entity:light.a': Object.assign({}, ent, { labels: ['other'] }) };
  check('labelsNamed: where Home Assistant types a label, one or a list', labelsNamed(byLabel().cfg).sort().join() === 'garage,other' && labelsNamed(same.cfg).join() === 'garage' && labelsNamed({ a: 'garage' }).length === 0);
  const plan = restorePlan(target, now), quiet = plan.find((s) => s.key === 'automation:automation.quiet');
  check('N07 the plan lists up front a config not otherwise changed that names a label being made again', !!quiet && quiet.how === 'relabel' && quiet.tick === true && quiet.needs.join() === 'label:garage' && quiet.labelIds.join() === 'garage' && plan.find((s) => s.key === 'automation:automation.labelled').needs.join() === 'label:garage', plan.map((s) => [s.key, s.how, s.needs]));
  // the label comes back under a new id: the unchanged config gets it, in that field only, on what is there now
  const w = pretendWriter();
  const fresh = Object.assign({}, same.cfg, { description: 'edited a moment ago, elsewhere' });
  const r = await restoreApply(plan, w, { readConfig: async () => fresh });
  const saved = w.calls.find((c) => c[0] === 'saveConfig' && c[2] === 'quiet');
  check('N07 the label back under a new id: the config gets it where it names the label, on a fresh read, and nothing else of it is touched', !!saved && saved[3].actions[0].target.label_id === 'garage_2' && saved[3].description === 'edited a moment ago, elsewhere' && r.done.includes('automation:automation.quiet'), saved);
  // under the same id: nothing is written for it
  const w0 = pretendWriter();
  const reg0 = w0.registry;
  w0.registry = (reg, op, data) => (reg === 'label' && op === 'create' ? (w0.calls.push(['registry', reg, op, data]), Promise.resolve({ label_id: 'garage' })) : reg0(reg, op, data));
  let reads = 0;
  const r0 = await restoreApply(restorePlan(target, now), w0, { readConfig: async () => { reads++; return same.cfg; } });
  check('N07 the label back under its own id: the unchanged config is not read or written at all', reads === 0 && !w0.calls.some((c) => c[0] === 'saveConfig' && c[2] === 'quiet') && r0.done.includes('automation:automation.quiet'), { reads, calls: w0.calls.map((c) => c.slice(0, 3)) });
  // (N08) the label can't be made: nothing is saved naming it, and it is put on nothing
  const w8 = pretendWriter({ fail: (op, a) => op === 'registry' && a[0] === 'label' && a[1] === 'create' });
  const r8 = await restoreApply(restorePlan(target, now), w8, { readConfig: async () => same.cfg });
  const entCall = w8.calls.find((c) => c[0] === 'registry' && c[1] === 'entity');
  check('N08 the label not made: the configs that name it are not saved with a label that isn\'t there, and are said', r8.held.map((h) => h.key).sort().join() === 'automation:automation.labelled,automation:automation.quiet' && !w8.calls.some((c) => c[0] === 'saveConfig'), { held: r8.held, calls: w8.calls.map((c) => c.slice(0, 3)) });
  check('N08 ... and the label is put on nothing (the entity keeps the labels that are there)', !entCall || !(entCall[3].labels || []).includes('garage'), entCall);
  // a step handed over without its dependencies worked out still gets no label that wasn't made
  const bare = restorePlan(target, now).map((s) => { const c = Object.assign({}, s); delete c.labelNeeds; return c; });
  const w8b = pretendWriter({ fail: (op, a) => op === 'registry' && a[0] === 'label' && a[1] === 'create' });
  await restoreApply(bare, w8b, { readConfig: async () => same.cfg });
  const entBare = w8b.calls.find((c) => c[0] === 'registry' && c[1] === 'entity');
  check('N08 ... and a step without its dependencies still gets no label that wasn\'t made', !entBare || !(entBare[3].labels || []).includes('garage'), entBare);
})();

// 0.37.1 (N38): a write is made only over what the plan read. ctx.still(step) says whether it still is.
(async () => {
  const auto = (id, alias) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: { id, alias, triggers: [], actions: [] } });
  const target = { 'automation:automation.a': auto('a', 'A then'), 'automation:automation.b': auto('b', 'B then'), 'automation:automation.new': auto('new', 'Made again') };
  const now = { 'automation:automation.a': auto('a', 'A now'), 'automation:automation.b': auto('b', 'B now') };
  const w = pretendWriter(), asked = [];
  const r = await restoreApply(restorePlan(target, now), w, { still: async (s) => { asked.push(s.key); return s.key !== 'automation:automation.b'; } });
  const saved = w.calls.filter((c) => c[0] === 'saveConfig').map((c) => c[2]).sort().join();
  check('N38 a config changed since the plan read it is not written over: the others are, and it is said why', saved === 'a,new' && r.failed.length === 1 && r.failed[0].key === 'automation:automation.b' && r.failed[0].code === 'stale' && r.failed[0].unsure === false, { saved, failed: r.failed });
  // (0.37.1, a fourth review: 03) one made again is asked too: whether it is gone still
  check('N38 ... asked of each config it writes, one made again too (whether it is gone still)', asked.sort().join() === 'automation:automation.a,automation:automation.b,automation:automation.new', asked);
  {
    const w2 = pretendWriter();
    const r2 = await restoreApply(restorePlan(target, now), w2, { still: async (s) => s.key !== 'automation:automation.new' });
    const saved2 = w2.calls.filter((c) => c[0] === 'saveConfig').map((c) => c[2]).sort().join();
    check('0.37.1 a fourth review (03): one made again by someone else meanwhile is not saved over: taken, and the others are', saved2 === 'a,b' && r2.failed.length === 1 && r2.failed[0].key === 'automation:automation.new' && r2.failed[0].code === 'taken', { saved2, failed: r2.failed });
  }
})();

// 0.37.1, a review of the release (R5, R12, R4): what a step needs must be put back, positively, before it is done
// (a prerequisite left unticked isn't "not failed"); the board's own data keyed by a label made again under a new id
// follows it; and a row read again is done only when the plan no longer lists it at all.
(async () => {
  const auto = (id, cfg) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: Object.assign({ id, alias: id, triggers: [] }, cfg) });
  const target = { 'label:garage': { name: 'Garage' }, 'automation:automation.uses': auto('uses', { actions: [{ action: 'light.turn_on', target: { label_id: 'garage' } }] }) };
  const now = { 'automation:automation.uses': auto('uses', { actions: [], description: 'edited' }) };
  const plan = restorePlan(target, now);
  const w = pretendWriter();
  const r = await restoreApply(plan.filter((s) => s.kind !== 'label'), w, {});
  check('R5 a label left unticked holds the config that names it: not saved naming a label that isn\'t there (it was saved)', !w.calls.some((c) => c[0] === 'saveConfig') && r.held.map((h) => h.key).join() === 'automation:automation.uses' && r.held[0].needs.join() === 'label:garage', { held: r.held, calls: w.calls.map((c) => c.slice(0, 3)) });
  const w2 = pretendWriter();
  await restoreApply(plan, w2, {});
  const saved = w2.calls.find((c) => c[0] === 'saveConfig');
  check('R5 ... ticked and made: saved, with the label\'s new id', !!saved && saved[3].actions[0].target.label_id === 'garage_2', w2.calls.map((c) => c.slice(0, 3)));
})();
(async () => {
  const data = { functions: ['garage', 'other'], layouts: { garage: { nodes: { a: { x: 1, y: 2 } } }, other: {} } }, checks = { garage: [{ id: 'c1' }] };
  const target = { 'label:garage': { name: 'Garage' }, 'board:data': data, 'board:checks': checks };
  const now = { 'board:data': data, 'board:checks': checks };
  const plan = restorePlan(target, now), by = Object.fromEntries(plan.map((s) => [s.key, s]));
  check('R12 the board\'s own data, the same now, keyed by a label made again: a step for each that follows the label (it had none)', !!by['board:data'] && by['board:data'].how === 'relabel' && by['board:data'].needs.join() === 'label:garage' && !!by['board:checks'] && by['board:checks'].how === 'relabel', plan.map((s) => [s.key, s.how, s.needs]));
  const moved = [];
  const r = await restoreApply(plan, pretendWriter(), { relabelBoard: async (map, which) => { moved.push([which, map]); return { collisions: which === 'checks' ? ['garage'] : [] }; } });
  check('R12 ... the label back under a new id: the board\'s data and checks move to it', canon(moved.slice().sort()) === canon([['checks', { garage: 'garage_2' }], ['data', { garage: 'garage_2' }]]) && r.done.includes('board:data') && r.done.includes('board:checks'), moved);
  check('R12 ... one whose new key the board already has is left, and said', r.notes.some((n) => n.key === 'board:checks' && n.why === 'board_taken' && n.id === 'garage'), r.notes);
  // under its own id: nothing to move
  const w0 = pretendWriter(), reg0 = w0.registry, moved0 = [];
  w0.registry = (reg, op, d) => (reg === 'label' && op === 'create' ? (w0.calls.push(['registry', reg, op, d]), Promise.resolve({ label_id: 'garage' })) : reg0(reg, op, d));
  await restoreApply(restorePlan(target, now), w0, { relabelBoard: async (map, which) => { moved0.push([which, map]); return {}; } });
  check('R12 ... back under its own id: nothing is moved', moved0.length === 0, moved0);
  // not made: the board's data (to put back, or to move) is held, never written under the old key
  const sets = [];
  const changed = restorePlan(target, { 'board:data': { functions: [], layouts: {} }, 'board:checks': checks });
  const r8 = await restoreApply(changed, pretendWriter({ fail: (op, a) => op === 'registry' && a[0] === 'label' && a[1] === 'create' }), { setBoard: async (d) => sets.push(d), relabelBoard: async (map, which) => { sets.push([which, map]); return {}; } });
  check('R12 ... the label not made: the board\'s data isn\'t put back under the old key, and is held', sets.length === 0 && r8.held.map((h) => h.key).sort().join() === 'board:checks,board:data', { sets, held: r8.held });
})();
(() => {
  // a config held (it named a helper not made); read again, the plan lists it to look at by hand: it isn't done
  const cfgOf = (id, alias, extra) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: Object.assign({ id, alias, triggers: [], actions: [] }, extra) });
  const rows = [{ key: 'automation:automation.a', name: 'a', kind: 'automation', state: 'held', why: '', needs: ['Guest'] }, { key: 'automation:automation.b', name: 'b', kind: 'automation', state: 'not', why: 'x' }];
  const plan = [{ key: 'automation:automation.a', kind: 'automation', how: 'manual', why: 'needs_id', tick: false }, { key: 'automation:automation.b', kind: 'automation', how: 'manual', why: 'reused_id', tick: false }];
  const again = restoreRecheck(rows, plan);
  check('R4 read again, a row the plan still lists, to look at by hand, isn\'t done (it was called done)', again.every((r) => r.state !== 'done'), again);
  void cfgOf;
})();
(async () => {
  // a helper made again whose entity id is taken by the time it is given back: what names it is held, though the
  // helper itself was made (it is done, under another id)
  const target = {
    'helper:input_boolean:guest_mode': { dom: 'input_boolean', id: 'guest_mode', entity_id: 'input_boolean.guest_mode', cfg: { name: 'Guest mode' } },
    'automation:automation.uses': { dom: 'automation', entity_id: 'automation.uses', id: 'uses', cfg: { id: 'uses', alias: 'uses', triggers: [], conditions: [{ condition: 'state', entity_id: 'input_boolean.guest_mode', state: 'on' }], actions: [] } },
  };
  const w = pretendWriter({ answer: (op, a) => (op === 'registry' && a[0] === 'entity' && a[2] && a[2].new_entity_id ? false : {}) });
  const r = await restoreApply(restorePlan(target, {}), w, {});
  check('N49 a helper made, its entity id taken by the time it is given back: what names it is held (it was saved, pointing at the other thing)', r.done.includes('helper:input_boolean:guest_mode') && r.held.map((h) => h.key).join() === 'automation:automation.uses' && !w.calls.some((c) => c[0] === 'saveConfig'), { done: r.done, held: r.held, calls: w.calls.map((c) => c.slice(0, 3)) });
})();

// 0.37.1, a second review of the release (B3, H4): an entity renamed since, its old id another thing's or nobody's,
// holds the configs naming the old id whether or not anything is made again; a helper refused its update holds what
// names it; the board's data moved to a label's new id never drops what already has that id; an entity's labels need
// the labels made again among them.
(async () => {
  const auto = (id, cond) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: { id, alias: id, triggers: [], conditions: [cond], actions: [] } });
  const perm = { entity_id: 'input_boolean.permission', platform: 'input_boolean', unique_id: 'perm', name: null, icon: null, area_id: null, labels: [], categories: {} };
  const holder = Object.assign({}, perm, { unique_id: 'other' });
  const target = {
    'entity:input_boolean.permission': perm,
    'automation:automation.direct': auto('direct', { condition: 'state', entity_id: 'input_boolean.permission', state: 'on' }),
    'automation:automation.single': auto('single', { condition: 'template', value_template: "{{ states.input_boolean['permission'].state == 'on' }}" }),
    'automation:automation.double': auto('double', { condition: 'template', value_template: '{{ states.input_boolean["permission"].state == "on" }}' }),
    'automation:automation.alike': auto('alike', { condition: 'state', entity_id: 'input_boolean.permission_2', state: 'on' }),
  };
  const now = Object.assign({ 'entity:input_boolean.permission': holder }, Object.fromEntries(['direct', 'single', 'double', 'alike'].map((k) => ['automation:automation.' + k, Object.assign({}, target['automation:automation.' + k], { cfg: Object.assign({}, target['automation:automation.' + k].cfg, { description: 'edited' }) })])));
  const ents = [Object.assign({}, perm, { entity_id: 'input_boolean.permission_moved' }), holder];
  const plan = restorePlan(target, now, { ents }), by = Object.fromEntries(plan.map((s) => [s.key, s]));
  const held = ['direct', 'single', 'double'].map((k) => by['automation:automation.' + k]);
  check('B3 an entity renamed since, another thing at its old id: every config naming the old id is held, in a field, in a template with either quotes (it was saved, pointing at the other thing)', held.every((s) => s.how === 'manual' && s.why === 'needs_id' && !s.tick && s.ids.join() === 'input_boolean.permission'), held.map((s) => [s.key, s.how, s.ids]));
  check('B3 ... one naming an id only alike is put back', by['automation:automation.alike'].how === 'save' && by['automation:automation.alike'].tick, by['automation:automation.alike']);
  const free = restorePlan(target, Object.assign({}, now, { 'entity:input_boolean.permission': undefined }), { ents: [ents[0]] });
  check('B3 ... renamed since with nothing at its old id: held too (it would point at nothing)', free.find((s) => s.key === 'automation:automation.direct').how === 'manual', free.map((s) => [s.key, s.how]));
  const gone = restorePlan(target, Object.assign({}, now, { 'entity:input_boolean.permission': undefined }), { ents: [] });
  check('B3 ... gone, with nothing at its id: what names it is put back as it was', gone.find((s) => s.key === 'automation:automation.direct').how === 'save', gone.map((s) => [s.key, s.how]));
})();
(async () => {
  // a helper whose update is refused holds what names it; another config is saved
  const h = { dom: 'input_boolean', id: 'guest', entity_id: 'input_boolean.guest', cfg: { name: 'Guest' } };
  const auto = (id, ent) => ({ dom: 'automation', entity_id: 'automation.' + id, id, cfg: { id, alias: id, triggers: [], conditions: ent ? [{ condition: 'state', entity_id: ent, state: 'on' }] : [], actions: [] } });
  const target = { 'helper:input_boolean:guest': h, 'automation:automation.uses': auto('uses', 'input_boolean.guest'), 'automation:automation.other': auto('other') };
  const now = { 'helper:input_boolean:guest': Object.assign({}, h, { cfg: { name: 'Guest, renamed' } }), 'automation:automation.uses': Object.assign(auto('uses', 'input_boolean.guest'), { cfg: Object.assign(auto('uses', 'input_boolean.guest').cfg, { description: 'edited' }) }), 'automation:automation.other': Object.assign(auto('other'), { cfg: Object.assign(auto('other').cfg, { description: 'edited' }) }) };
  const w = pretendWriter({ fail: (op, a) => op === 'helper' && a[1] === 'update' });
  const r = await restoreApply(restorePlan(target, now), w, {});
  check('B3 a helper refused its update: what names it isn\'t saved (it was, running against the helper as it is), and the rest is', r.held.map((x) => x.key).join() === 'automation:automation.uses' && w.calls.filter((c) => c[0] === 'saveConfig').map((c) => c[2]).join() === 'other', { held: r.held, calls: w.calls.map((c) => c.slice(0, 3)) });
})();
(async () => {
  // the board's data, changed, with a layout and checks already under the label's new id: nothing dropped
  const target = { 'label:a': { name: 'A' }, 'board:data': { functions: ['a', 'b'], layouts: { a: { nodes: { x: 1 } }, b: { nodes: { y: 2 } } } }, 'board:checks': { a: [{ id: 'c1' }], b: [{ id: 'c2' }] } };
  const now = { 'board:data': { functions: [], layouts: {} }, 'board:checks': {} };
  const w = pretendWriter({ answer: (op, a) => (op === 'registry' && a[0] === 'label' ? { label_id: 'b' } : {}) });
  w.registry = (reg, op, data) => (w.calls.push(['registry', reg, op, data]), Promise.resolve(reg === 'label' && op === 'create' ? { label_id: 'b' } : {}));
  let board = null, checks = null;
  const r = await restoreApply(restorePlan(target, now), w, { setBoard: async (d) => { board = d; }, setChecks: async (d) => { checks = d; } });
  check('H4 a label back under an id the board\'s data already has: both kept where they are (one was dropped), and said', board && board.layouts.a && board.layouts.b && board.layouts.b.nodes.y === 2 && checks && checks.a && checks.b && checks.b[0].id === 'c2' && r.notes.filter((n) => n.why === 'board_taken').length === 2, { board, checks, notes: r.notes });
})();
(async () => {
  // an entity's labels with a label not made again (left unticked): its labels are left, its other settings go back
  const ent = { entity_id: 'light.a', platform: 'hue', unique_id: 'a', name: 'Lamp', icon: null, area_id: null, labels: ['gone'], categories: {} };
  const target = { 'label:gone': { name: 'Gone' }, 'entity:light.a': ent };
  const now = { 'entity:light.a': Object.assign({}, ent, { name: 'Lamp, renamed', labels: [] }) };
  const plan = restorePlan(target, now), w = pretendWriter();
  const r = await restoreApply(plan.filter((s) => s.kind !== 'label'), w, {});
  const upd = w.calls.find((c) => c[0] === 'registry' && c[1] === 'entity');
  check('H4 an entity\'s label not made again: its labels are left (they were set to a label that isn\'t there), its name goes back, and it is said', !!upd && !('labels' in upd[3]) && upd[3].name === 'Lamp' && r.notes.some((n) => n.why === 'labels_held' && n.id === 'gone'), { upd, notes: r.notes });
})();
(async () => {
  // (0.37.1, a third review: 04) a helper renamed since, a consumer naming its old entity id: whether the old id is
  // still there is asked of what's there now as read, with or without the helper's row in the snapshot of now
  const old = { entity_id: 'input_boolean.before', unique_id: 'guest', platform: 'input_boolean', labels: [] };
  const cur = Object.assign({}, old, { entity_id: 'input_boolean.after' });
  const k = 'automation:automation.run';
  const consumer = (id) => ({ id: '3', entity_id: 'automation.run', cfg: { alias: 'test', actions: [{ action: 'input_boolean.turn_on', target: { entity_id: id } }] } });
  const target = { ['entity:' + old.entity_id]: old, [k]: consumer(old.entity_id) };
  const shapes = {
    'with the row': { ['entity:' + cur.entity_id]: cur, [k]: consumer(cur.entity_id) },
    'without it': { [k]: consumer(cur.entity_id) },
    'its old id another\'s': { ['entity:' + old.entity_id]: { entity_id: old.entity_id, unique_id: 'other', platform: 'input_boolean', labels: [] }, ['entity:' + cur.entity_id]: cur, [k]: consumer(cur.entity_id) },
  };
  const out = {};
  for (const [name, live] of Object.entries(shapes)) {
    const w = pretendWriter();
    const plan = restorePlan(target, live, { ents: [cur] });
    await restoreApply(plan, w, {});
    const s = plan.find((x) => x.key === k);
    out[name] = { how: s && s.how, why: s && s.why, saved: w.calls.filter((c) => c[0] === 'saveConfig').length };
  }
  check('0.37.1 a third review: a consumer naming a helper\'s old entity id is never saved with it, whatever the snapshot of now holds', Object.values(out).every((x) => x.how === 'manual' && x.why === 'needs_id' && x.saved === 0), out);
})();
(() => {
  // (0.37.1, a third review: 17) the snapshot's own item under another entity id is never an extra to delete
  const a = { id: 'a', entity_id: 'automation.old', cfg: { alias: 'A' } }, b = { id: 'b', entity_id: 'automation.old', cfg: { alias: 'B' } };
  const at = (x, eid) => Object.assign({}, x, { entity_id: eid });
  const del = (p, key) => p.some((s) => s.key === key && s.how === 'delete');
  const reused = restorePlan({ 'automation:automation.old': a }, { 'automation:automation.old': b, 'automation:automation.new': at(a, 'automation.new') });
  const moved = reused.find((s) => s.key === 'automation:automation.new');
  // a rename chain: a moved to b's old id, b to a new one
  const c = { id: 'c', entity_id: 'automation.two', cfg: { alias: 'C' } };
  const chain = restorePlan({ 'automation:automation.old': a, 'automation:automation.two': c }, { 'automation:automation.two': at(a, 'automation.two'), 'automation:automation.three': at(c, 'automation.three') });
  // a swap: each has the other's entity id
  const swap = restorePlan({ 'automation:automation.old': a, 'automation:automation.two': c }, { 'automation:automation.old': at(c, 'automation.old'), 'automation:automation.two': at(a, 'automation.two') });
  // an entity's registry entry too
  const e = { entity_id: 'light.a', platform: 'hue', unique_id: 'a', labels: ['x'] };
  const ents = restorePlan({ 'entity:light.a': e }, { 'entity:light.a': { entity_id: 'light.a', platform: 'hue', unique_id: 'z', labels: [] }, 'entity:light.b': Object.assign({}, e, { entity_id: 'light.b', labels: ['x', 'y'] }) });
  check('0.37.1 a third review: an item matched by who it is is never offered to delete as something added (renamed with its old id reused, a rename chain, a swap, an entity)',
    !del(reused, 'automation:automation.new') && moved && moved.how === 'manual' && moved.why === 'renamed_since' && moved.tick === false
    && !del(chain, 'automation:automation.three') && !swap.some((s) => s.how === 'delete')
    && !ents.some((s) => s.key === 'entity:light.b' && s.change === 'added' && s.how !== 'manual'),
    { reused: reused.map((s) => [s.key, s.how, s.why]), chain: chain.map((s) => [s.key, s.how, s.why]), swap: swap.map((s) => [s.key, s.how]), ents: ents.map((s) => [s.key, s.change, s.how]) });
})();

// (0.37.1b5) a helper made again whose entity hasn't appeared when it is looked for: it is made (done), what names it
// waits (held), and its row says why, so the two don't read as a contradiction
(async () => {
  const target = { 'helper:input_boolean:guest_mode': { dom: 'input_boolean', id: 'guest_mode', cfg: { name: 'Guest mode' } }, 'entity:input_boolean.guest_mode': { entity_id: 'input_boolean.guest_mode', platform: 'input_boolean', unique_id: 'guest_mode', name: null, icon: null, area_id: null, labels: [], categories: {} } };
  const w = { helper: () => Promise.resolve({ id: 'guest_mode_2' }), find: () => Promise.resolve(null), registry: () => Promise.resolve({}) };
  const plan = restorePlan(target, {});
  const r = await restoreApply(plan, w);
  const rows = restoreResult(plan, r), row = rows.find((x) => x.key === 'helper:input_boolean:guest_mode');
  check('0.37.1b5 a helper made again whose entity hasn\'t appeared yet: done, and its row says what names it waited', row && row.state === 'done' && row.note === 'entity_late' && row.id === 'input_boolean.guest_mode', { row, notes: r.notes });
})();
