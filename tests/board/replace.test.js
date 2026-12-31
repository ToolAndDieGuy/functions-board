// Replace an entity or a device, everywhere or in one function.
const { test } = require('./fixtures');
const { ws, fbq, until, suite, openFn, toTool } = require('./helpers');
const { answer } = require('./answers');
const { imported, el, stepNamed, toastSaid, repScanned, shown, addPiece, rows, repNew, said } = require('./common');
const { check, done } = suite('board-replace');

test('0.20.1 Replace as a person would: broken entities first, likely replacements, scenes, helpers, a removed device, dashboards listed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  const DEL = 'aaaabbbbccccddddeeeeffff00001111';
  const reg = (entity_id, more) => fake.entities.set(entity_id, Object.assign({ entity_id, unique_id: entity_id, platform: 'demo', name: null, original_name: entity_id, labels: [], categories: {}, area_id: null,
    device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'r_' + entity_id.replace(/\W/g, '_'), has_entity_name: false, options: {}, config_entry_id: null,
    translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 }, more || {}));
  // a renamed sensor (the old ID used, gone), its new ID; a deleted entity known only by its registry ID, on a removed device
  reg('sensor.kitchen_temperature', { id: 'bbbbccccddddeeeeffff000011112222', device_id: 'dev_new_motion' });
  await fake.setState('sensor.kitchen_temperature', '21', { friendly_name: 'Kitchen temperature' });
  reg('binary_sensor.hall_motion_2', { id: 'ccccddddeeeeffff0000111122223333', device_id: 'dev_new_motion' });
  await fake.setState('binary_sensor.hall_motion_2', 'off', { friendly_name: 'Hall motion 2', device_class: 'motion' });
  fake.devices.push({ id: 'dev_new_motion', name: 'New hall sensor', name_by_user: null, labels: [], area_id: null, disabled_by: null });
  fake.autos[cfgId].triggers.push({ trigger: 'numeric_state', entity_id: 'sensor.kitchen_temp', above: 25 });
  fake.autos[cfgId].triggers.push({ trigger: 'device', device_id: 'dev_dead_motion', domain: 'binary_sensor', entity_id: DEL, type: 'motion' });
  delete fake.autoByEntity[autoKey];
  // a scene made in the editor, and one in YAML, both setting the old sensor's light... and a group helper set up in Settings
  reg('scene.evening', { labels: [garage], platform: 'homeassistant' });
  fake.sceneCfgs = { sc1: { id: 'sc1', name: 'Evening', entities: { 'sensor.kitchen_temp': { state: '20' }, 'light.bed_light': { state: 'on' } } } };
  await fake.setState('scene.evening', 'unknown', { friendly_name: 'Evening', id: 'sc1', entity_id: ['sensor.kitchen_temp', 'light.bed_light'] });
  reg('scene.yaml_night', { labels: [garage], platform: 'homeassistant' });
  await fake.setState('scene.yaml_night', 'unknown', { friendly_name: 'YAML night', entity_id: ['sensor.kitchen_temp'] });
  fake.helperEntries.push({ entry_id: 'grp1', domain: 'group', title: 'Warm rooms', options: { group_type: 'sensor', entities: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'max' } });
  reg('sensor.warm_rooms', { platform: 'group', config_entry_id: 'grp1', labels: [garage] });
  await fake.setState('sensor.warm_rooms', '21', { friendly_name: 'Warm rooms' });
  // a dashboard with a card on the old sensor
  fake.dashboards = [{ url_path: 'dashboard-kitchen', title: 'Kitchen', mode: 'storage' }];
  fake.dashCfgs = { 'dashboard-kitchen': { views: [{ cards: [{ type: 'entity', entity: 'sensor.kitchen_temp' }] }] } };
  await el(page, async (b, l) => { b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries(); await b._open(l, true); }, garage);

  // 1. broken first: the missing sensor and the deleted entity, each with where it's used, at the top of the Old pick
  await el(page, (b) => b._repOpen({}));
  await until(() => el(page, (b) => (b._rep && b._rep.broken && b._rep.broken.length) || null), 8000);
  const broken = await el(page, (b) => b._rep.broken.map((x) => [x.ref, x.kind]));
  const rows = await el(page, (b) => [...b._$.page.querySelectorAll('.repbroken [data-act="rep-broken"]')].map((x) => x.dataset.v));
  check('0.20.1 Replace lists what\'s broken first: the missing sensor and the deleted entity (by its registry ID), with buttons to pick them',
    broken.some(([r, k]) => r === 'sensor.kitchen_temp' && k === 'missing') && broken.some(([r, k]) => r === DEL && k === 'deleted') && rows.includes('sensor.kitchen_temp') && rows.includes(DEL), { broken, rows });
  // 2. picking the missing one: the rename it most likely was is offered
  await fbq(page, '.repbroken [data-act="rep-broken"][data-v="sensor.kitchen_temp"]').click();
  const sugg = await el(page, (b) => [...b._$.page.querySelectorAll('[data-act="rep-sugg"]')].map((x) => x.dataset.v));
  check('0.20.1 ... picking the missing sensor offers its likely rename to replace it with', sugg[0] === 'sensor.kitchen_temperature', sugg);
  await fbq(page, '[data-act="rep-sugg"][data-v="sensor.kitchen_temperature"]').click();
  await fbq(page, '.repdlg [data-act="rep-scope"][data-v="home"]').click();
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 10000);
  const plan = await el(page, (b) => ({ items: b._rep.plan.items.map((x) => [x.kind, x.id]), manual: b._rep.plan.manual.map((x) => [x.kind, x.id, x.reason]) }));
  check('0.20.1 Replace finds the automation, the editor\'s scene and the group helper to update; the YAML scene and the dashboard card to change by hand',
    plan.items.some(([k, id]) => k === 'automation' && id === autoKey) && plan.items.some(([k, id]) => k === 'scene' && id === 'scene.evening') && plan.items.some(([k, id]) => k === 'helper' && id === 'sensor.warm_rooms')
    && plan.manual.some(([k, id]) => k === 'scene' && id === 'scene.yaml_night') && plan.manual.some(([k, id, why]) => k === 'dashboard' && why === 'dashboard'), plan);
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000);
  check('0.20.1 ... applied: the scene and the group now use the new sensor', JSON.stringify(fake.sceneCfgs.sc1).includes('sensor.kitchen_temperature') && !JSON.stringify(fake.sceneCfgs.sc1).includes('kitchen_temp"')
    && fake.helperEntries.find((e) => e.entry_id === 'grp1').options.entities.includes('sensor.kitchen_temperature'), { scene: fake.sceneCfgs.sc1, grp: fake.helperEntries.find((e) => e.entry_id === 'grp1').options });
  check('0.20.1 ... and the dashboard is left as it was (the board never writes dashboards)', JSON.stringify(fake.dashCfgs).includes('sensor.kitchen_temp"'));

  // 3. a dead device removed, a new one paired: the rows come from what the automation holds next to the old device
  await el(page, (b) => b._repOpen({ mode: 'device', from: 'dev_dead_motion' }));
  await el(page, (b) => b._repPick('rep_to_dev', 'dev_new_motion'));
  await until(() => el(page, (b) => (b._rep && b._rep.devRows.length) || null), 8000);
  const ghost = await el(page, (b) => b._rep.devRows.map((x) => [x.oldId, x.newId]));
  check('0.20.1 Device mode on a removed device: the deleted entity\'s registry ID becomes a row, mapped to the new device\'s motion sensor', JSON.stringify(ghost) === JSON.stringify([[DEL, 'binary_sensor.hall_motion_2']]), ghost);
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan && b._rep.plan.items.length) || null), 10000);
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000);
  const dt = fake.autos[cfgId].triggers.find((t) => t.trigger === 'device');
  check('0.20.1 ... applied: the device trigger names the new device and the new sensor\'s registry ID, as Home Assistant\'s editor would', dt.device_id === 'dev_new_motion' && dt.entity_id === 'ccccddddeeeeffff0000111122223333', dt);
  check('0.20.1 Replace as a person would: no errors, nothing unknown asked', page.logs.length === 0 && fake.unknown.length === 0, { logs: page.logs, unknown: fake.unknown });
  await ctx.close();
});

test('0.20.0 Replace entity: scope toggle, dry-run preview, YAML notice, apply across HA/layout/checks/labels, Undo, and ha-selector', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);

  // Add a target replacement entity, a second function with an automation also referencing cover.garage_door,
  // a YAML-only automation referencing cover.garage_door, and a UI template helper referencing cover.garage_door
  await fake.setState('cover.garage_door_new', 'closed', { friendly_name: 'Garage Door New' });
  fake.entities.set('cover.garage_door_new', {
    entity_id: 'cover.garage_door_new', unique_id: 'garage_door_new', platform: 'demo', name: null, original_name: 'Garage Door New',
    labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null,
    id: 'ent_garage_new', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000,
  });

  // Second UI automation outside the Garage function
  fake.autos.other_auto = {
    id: 'other_auto', alias: 'Outside Garage Watch',
    triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }],
    conditions: [], actions: [],
  };
  await fake._automationSaved('other_auto');

  // YAML-only automation inside Garage (autoByEntity present, NOT in fake.autos)
  fake.autoByEntity['automation.garage_yaml_watch'] = {
    alias: 'Garage YAML Watch',
    triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }],
    conditions: [], actions: [],
  };
  fake.entities.set('automation.garage_yaml_watch', {
    entity_id: 'automation.garage_yaml_watch', unique_id: 'garage_yaml_watch', platform: 'automation', name: null, original_name: 'Garage YAML Watch',
    labels: [garage], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null,
    id: 'ent_yaml_watch', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000,
  });
  await fake.setState('automation.garage_yaml_watch', 'on', { friendly_name: 'Garage YAML Watch' });

  // UI template helper inside Garage referencing cover.garage_door
  const tplEntryId = 'tplentry_garage_status';
  fake.helperEntries.push({
    entry_id: tplEntryId, domain: 'template', title: 'Garage Status Helper',
    options: { template_type: 'binary_sensor', state: "{{ is_state('cover.garage_door', 'open') }}" },
  });
  fake.entities.set('binary_sensor.garage_status_helper', {
    entity_id: 'binary_sensor.garage_status_helper', unique_id: tplEntryId, platform: 'template', name: null, original_name: 'Garage Status Helper',
    labels: [garage], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null,
    id: 'ent_tpl_status', has_entity_name: false, options: {}, config_entry_id: tplEntryId, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000,
  });
  fake.sources['binary_sensor.garage_status_helper'] = {
    entities: ['cover.garage_door'], domains: [], all: false, how: 'template',
    rule: { kind: 'template', state: "{{ is_state('cover.garage_door', 'open') }}" },
    templates: { state: "{{ is_state('cover.garage_door', 'open') }}", ui: true, entry_id: tplEntryId },
  };
  await fake.setState('binary_sensor.garage_status_helper', 'off', { friendly_name: 'Garage Status Helper' });

  // Label cover.garage_door with garage so label migration is exercised too
  const oldDoor = fake.entities.get('cover.garage_door');
  if (oldDoor && !(oldDoor.labels || []).includes(garage)) oldDoor.labels = (oldDoor.labels || []).concat([garage]);

  // Give Garage a saved check and a layout node position for cover.garage_door
  const chkSpec = [{
    id: 'chk_rep_1', name: 'Door opens', at: 1, answers: [],
    start: { 'cover.garage_door': { state: 'closed', attributes: {} } },
    items: ['automation.garage_left_open'],
    steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }],
    expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }],
  }];
  fake.checks[garage] = JSON.parse(JSON.stringify(chkSpec));
  await el(page, async (b, [l, c]) => {
    b._store.changed('reg');
    b._store.changed('cfg:');
    await b._loadRegistries();
    await b._open(l, true);
    b._layout(l).nodes['cover.garage_door'] = { x: 123, y: 456 };
    await fbSeed(b, l, c);
  }, [garage, chkSpec]);

  // 1. Open from sidebar Tools: ha-selector mounts
  await toTool(page, 'rep-open');
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  const selCheck = await el(page, (b) => {
    if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {});
    b._repDraw();
    const s1 = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_from_ent"] ha-selector');
    const s2 = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_to_ent"] ha-selector');
    if (!s1 || !s2) return { ok: false };
    const initFromInc = s1.selector && s1.selector.entity && s1.selector.entity.include_entities;
    const initToInc = s2.selector && s2.selector.entity && s2.selector.entity.include_entities;
    // 0.21.0: typing an ID is a text button under the picker (it was a checkbox)
    const chkRow = !!b._$.page.querySelector('.repdlg .reppick [data-act="rep-manual"]');
    s1.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'cover.garage_door' }, bubbles: true, composed: true }));
    s2.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'cover.garage_door_new' }, bubbles: true, composed: true }));
    b._repDraw();
    const s1After = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_from_ent"] ha-selector');
    return {
      ok: true,
      entitySel: !!(s1.selector && 'entity' in s1.selector),
      fnDefault: Array.isArray(initFromInc) && initFromInc.includes('cover.garage_door') && !initToInc,
      chkRow,
      kept: s1 === s1After,
      from: b._rep.fromEnt,
      to: b._rep.toEnt,
    };
  });
  check('0.20.0 Replace dialog mounts ha-selector, defaults Old entity to function entities, offers typing an ID, and preserves pickers across redraws',
    selCheck.ok && selCheck.entitySel && selCheck.fnDefault && selCheck.chkRow && selCheck.kept && selCheck.from === 'cover.garage_door' && selCheck.to === 'cover.garage_door_new', selCheck);

  // Toggle Old entity pool to All entities and verify include_entities clears on the live selector
  await fbq(page, '.repdlg [data-act="rep-pool"][data-which="from"][data-v="all"]').click();
  const afterAll = await el(page, (b) => {
    const s1 = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_from_ent"] ha-selector');
    return s1 && s1.selector && s1.selector.entity ? !('include_entities' in s1.selector.entity) : false;
  });
  check('0.20.0 Toggling Old entity pool to All entities removes include_entities filter from ha-selector', afterAll === true, afterAll);

  // Scan in Current function scope: finds Garage items + YAML warning, excludes outside automation
  await repScanned(page);
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 8000);
  const fnPlan = await el(page, (b) => ({
    items: b._rep.plan.items.map((x) => x.id),
    manual: b._rep.plan.manual.map((x) => x.id),
    layouts: b._rep.plan.layouts.length,
    checks: b._rep.plan.checks.length,
    labels: b._rep.plan.labels.length,
    applyDisabled: b._$.page.querySelector('[data-act="rep-apply"]').disabled,
  }));
  check('0.20.0 Current function scope finds UI automations + template helper + layout + check + label, flags YAML, excludes outside automation, and offers Apply',
    fnPlan.items.includes('binary_sensor.garage_status_helper') && fnPlan.items.some((id) => id.startsWith('automation.'))
    && !fnPlan.items.includes('automation.outside_garage_watch') && fnPlan.manual.includes('automation.garage_yaml_watch')
    && fnPlan.layouts === 1 && fnPlan.checks === 1 && fnPlan.labels === 1 && fnPlan.applyDisabled === false, fnPlan);

  // Switch to Whole home scope: outside automation is now included
  await fbq(page, '.repdlg [data-act="rep-scope"][data-v="home"]').click();
  await repScanned(page);
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 8000);
  const homeIds = await el(page, (b) => b._rep.plan.items.map((x) => x.id));
  check('0.20.0 Whole home scope includes automations outside the current function', homeIds.includes('automation.outside_garage_watch'), homeIds);

  // Switch back to Current function, then Apply
  await el(page, (b) => b._pageToBoard());
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door', scope: 'fn' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 8000);
  const firstAutoId = await el(page, (b) => b._rep.plan.items.find((x) => x.kind === 'automation').cfgId);
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000);

  const afterApply = await el(page, (b, l) => ({
    nodeMoved: !!(b._layout(l).nodes['cover.garage_door_new'] && !b._layout(l).nodes['cover.garage_door']),
    checkMoved: (b._checksOf(l)[0] && b._checksOf(l)[0].steps[0].id) === 'cover.garage_door_new',
    newHasLabel: ((b._entMap.get('cover.garage_door_new') || {}).labels || []).includes(l),
  }), garage);
  const autoHasNew = JSON.stringify(fake.autos[firstAutoId]).includes('cover.garage_door_new') && !JSON.stringify(fake.autos[firstAutoId]).includes('"cover.garage_door"');
  const outsideUntouched = JSON.stringify(fake.autos.other_auto).includes('cover.garage_door') && !JSON.stringify(fake.autos.other_auto).includes('cover.garage_door_new');
  const tplHasNew = fake.helperEntries.find((e) => e.entry_id === tplEntryId).options.state.includes('cover.garage_door_new');
  check('0.20.0 Apply rewrites UI automation, UI template helper, layout, saved check, and function label without touching outside scope',
    afterApply.nodeMoved && afterApply.checkMoved && afterApply.newHasLabel && autoHasNew && outsideUntouched && tplHasNew,
    { afterApply, autoHasNew, outsideUntouched, tplHasNew });

  // Undo reverses every single change atomically
  await el(page, (b) => b._undo());
  await until(() => JSON.stringify(fake.autos[firstAutoId]).includes('"cover.garage_door"') || null, 10000);
  const afterUndo = await el(page, (b, l) => ({
    nodeRestored: !!(b._layout(l).nodes['cover.garage_door'] && !b._layout(l).nodes['cover.garage_door_new']),
    checkRestored: (b._checksOf(l)[0] && b._checksOf(l)[0].steps[0].id) === 'cover.garage_door',
    newUnlabelled: !((b._entMap.get('cover.garage_door_new') || {}).labels || []).includes(l),
  }), garage);
  // (0.22.0: '…_new' contains the old id too: the check is that the new one is gone)
  const tplRestored = !fake.helperEntries.find((e) => e.entry_id === tplEntryId).options.state.includes('cover.garage_door_new');
  const autoRestored = !JSON.stringify(fake.autos[firstAutoId]).includes('cover.garage_door_new');
  check('0.20.0 Undo reverses automation, template helper, layout, saved check, and label changes',
    afterUndo.nodeRestored && afterUndo.checkRestored && afterUndo.newUnlabelled && tplRestored && autoRestored, { afterUndo, tplRestored, autoRestored });

  check('0.20.0 Replace entity: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.20.0 Replace device & broken-entity suggestions: Problems drawer, Impact drawer, Device auto-mapping, and mobile layout', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);

  // 1. Create a broken (missing) entity reference inside a Garage automation so Problems drawer flags e_missing with Replace…
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  fake.autos[cfgId].triggers.push({ trigger: 'state', entity_id: 'sensor.dead_old_sensor', to: 'on' });
  delete fake.autoByEntity[autoKey];
  await el(page, async (b, l) => { b._store.changed('cfg:'); await b._open(l, true); }, garage);

  await fbq(page, '.pchip').waitFor({ timeout: 8000 });
  await fbq(page, '.pchip').click();
  // (no Replace… button is the check failing, not the test stopping before it)
  const hasRep = await fbq(page, '.drawer [data-act="prob-replace"][data-ref="sensor.dead_old_sensor"]').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  if (hasRep) { await fbq(page, '.drawer [data-act="prob-replace"][data-ref="sensor.dead_old_sensor"]').click(); await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 }).catch(() => null); }
  const fromMissing = await el(page, (b) => (b._rep ? { fromEnt: b._rep.fromEnt, manualFrom: b._rep.manualFrom, mode: b._rep.mode } : {}));
  check('0.20.0 Problems drawer shows Replace… on missing entity and pre-fills manual-ID mode with that missing ID',
    fromMissing.mode === 'entity' && fromMissing.fromEnt === 'sensor.dead_old_sensor' && fromMissing.manualFrom === true, fromMissing);
  await el(page, (b) => b._pageToBoard());

  // 2. Impact drawer exposes Replace… chip pre-filled with the inspected entity
  await el(page, (b) => b._openImpact('cover.garage_door'));
  await fbq(page, '.drawer [data-act="imp-replace"][data-ref="cover.garage_door"]').waitFor({ timeout: 8000 });
  await fbq(page, '.drawer [data-act="imp-replace"][data-ref="cover.garage_door"]').click();
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  check('0.20.0 Impact drawer Replace… pre-fills the inspected entity', (await el(page, (b) => b._rep && b._rep.fromEnt)) === 'cover.garage_door');
  await el(page, (b) => b._pageToBoard());

  // 3. Device mode: two devices with matching entities + automation referencing device_id & entity_id
  fake.devices.push(
    { id: 'dev_plug_old', name: 'Old Smart Plug', name_by_user: null, labels: [garage], area_id: null, disabled_by: null },
    { id: 'dev_plug_new', name: 'New Smart Plug', name_by_user: null, labels: [], area_id: null, disabled_by: null },
  );
  const addEnt = (entity_id, device_id, name, device_class) => {
    fake.entities.set(entity_id, {
      entity_id, unique_id: entity_id, platform: 'demo', name: null, original_name: name, device_class,
      labels: device_id === 'dev_plug_old' ? [garage] : [], categories: {}, area_id: null, device_id, disabled_by: null, hidden_by: null,
      entity_category: null, icon: null, id: 'id_' + entity_id, has_entity_name: false, options: {}, config_entry_id: null, translation_key: null,
      created_at: Date.now() / 1000, modified_at: Date.now() / 1000,
    });
  };
  addEnt('switch.old_plug', 'dev_plug_old', 'Old Plug', 'outlet');
  addEnt('sensor.old_plug_power', 'dev_plug_old', 'Old Plug Power', 'power');
  addEnt('switch.new_plug', 'dev_plug_new', 'New Plug', 'outlet');
  addEnt('sensor.new_plug_power', 'dev_plug_new', 'New Plug Power', 'power');
  await fake.setState('switch.old_plug', 'off', { friendly_name: 'Old Plug' });
  await fake.setState('sensor.old_plug_power', '12', { friendly_name: 'Old Plug Power', device_class: 'power' });
  await fake.setState('switch.new_plug', 'off', { friendly_name: 'New Plug' });
  await fake.setState('sensor.new_plug_power', '0', { friendly_name: 'New Plug Power', device_class: 'power' });

  fake.autos[cfgId].actions.push({ action: 'switch.turn_on', target: { device_id: 'dev_plug_old', entity_id: 'switch.old_plug' } });
  await el(page, async (b, l) => { b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries(); await b._open(l, true); }, garage);

  await el(page, (b) => b._repOpen({ mode: 'device', from: 'dev_plug_old' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  const devMount = await el(page, (b) => {
    if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {});
    b._repDraw();
    const s = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_to_dev"] ha-selector');
    if (s) s.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'dev_plug_new' }, bubbles: true, composed: true }));
    else b._repPick('rep_to_dev', 'dev_plug_new');
    return { isDevSel: !!(s && s.selector && 'device' in s.selector), rows: b._rep.devRows.map((x) => [x.oldId, x.newId]) };
  });
  check('0.20.0 Device mode mounts ha-selector ({ device: {} }) and auto-maps both switch and power sensor',
    devMount.isDevSel && devMount.rows.some(([o, n]) => o === 'switch.old_plug' && n === 'switch.new_plug')
    && devMount.rows.some(([o, n]) => o === 'sensor.old_plug_power' && n === 'sensor.new_plug_power'), devMount);

  await repScanned(page);
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 8000);
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000);
  const autoAfterDev = JSON.stringify(fake.autos[cfgId]);
  check('0.20.0 Device replace swaps both device_id and mapped entity_id in automation config',
    autoAfterDev.includes('dev_plug_new') && !autoAfterDev.includes('dev_plug_old') && autoAfterDev.includes('switch.new_plug'), autoAfterDev);

  // 4. Phone viewport (412x860): Replace dialog stacks cleanly with no horizontal overflow
  await page.setViewportSize({ width: 412, height: 860 });
  // (narrow once the board has measured itself)
  await until(() => el(page, (b) => b._compact || null), 5000);
  await el(page, (b) => b._repOpen({ mode: 'device', from: 'dev_plug_new' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  const mob = await el(page, (b) => {
    const dlg = b._$.page.querySelector('.repdlg');
    return { overflow: dlg.scrollWidth - dlg.clientWidth, w: Math.round(dlg.getBoundingClientRect().width) };
  });
  check('0.20.0 phone viewport: Replace dialog fits cleanly with no horizontal overflow', mob.overflow <= 2 && mob.w <= 412, mob);
  await el(page, (b) => b._pageToBoard());
  // 5. _renderRaw drops its subscription only once when an error event arrives before subscribeMessage resolves
  const unsubOnce = await el(page, async (b) => {
    let unsubs = 0;
    const orig = b._haConn.subscribeMessage;
    b._haConn.subscribeMessage = (cb) => new Promise((resolve) => {
      Promise.resolve().then(() => {
        cb({ error: 'TemplateSyntaxError', level: 'ERROR' });
        setTimeout(() => resolve(() => { unsubs++; }), 10);
      });
    });
    try {
      await b._renderRaw('{{ bad', {}).catch(() => null);
      await new Promise((r) => setTimeout(r, 40));
      return unsubs;
    } finally {
      b._haConn.subscribeMessage = orig;
    }
  });
  check('0.20.0 _renderRaw unsubscribes at most once when error event precedes subscribe result', unsubOnce === 1, unsubOnce);
  check('0.20.0 Replace device & suggestions: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Replace on the shared dialog, in the order of the job: what's being replaced (what's broken first), what replaces
// it, where, what changes. It looks by itself (no Preview button); the one primary says how many places, and is off with
// its reason until there's something to replace.
test('0.21.0 Replace: the job in order, one primary that says why it is off, no Preview button', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._repOpen({}));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  const first = await el(page, (b) => {
    const d = b._$.page.querySelector('.repdlg'), go = d.querySelector('[data-act="rep-apply"]');
    return {
      sections: [...d.querySelectorAll('.repbody > .fbsec > h4')].map((h) => h.textContent),
      mode: d.querySelector('.repmode [role="radiogroup"] [aria-checked="true"]').textContent,
      preview: !!d.querySelector('[data-act="rep-scan"]'), off: go.disabled, why: d.querySelector('#fbdlgwhy').textContent,
      // (0.39.0b10) what the list to pick from shows is named as that: its two choices read like where the replacing is done
      pool: [...d.querySelectorAll('.replab')].map((x) => x.textContent + ' ' + [...x.nextElementSibling.querySelectorAll('[role="radio"]')].map((y) => y.textContent).join(' / ')),
    };
  });
  check('0.21.0 Replace: the sections in the order of the job (What changes only once both are picked), Entity chosen, no Preview button',
    first.sections.join('|') === "What's being replaced|Replace with|Where to replace it" && first.mode === 'Entity' && !first.preview, first);
  check('0.39.0b10 Replace: what the list to pick from shows is said to be about the list, not about where it is replaced', first.pool.length === 1 && /^In the list: /.test(first.pool[0]), first.pool);
  check('0.21.0 Replace: Replace is off and says why until both are picked', first.off && /Pick both/.test(first.why), first);
  await el(page, (b) => { b._repPick('rep_from_ent', 'cover.garage_door'); b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const order = await el(page, (b) => [...b._$.page.querySelectorAll('.repbody > .fbsec > h4')].map((h) => h.textContent).join('|'));
  check('0.21.0 Replace: What changes comes last, once both are picked', order === "What's being replaced|Replace with|Where to replace it|What changes", order);
  const after = await el(page, (b) => {
    const d = b._$.page.querySelector('.repdlg'), go = d.querySelector('[data-act="rep-apply"]');
    return { off: go.disabled, text: go.textContent, why: d.querySelector('#fbdlgwhy').textContent, pair: (d.querySelector('.reppair') || {}).textContent || '', rows: d.querySelectorAll('.repsec label.fbrow input[name="rep_item_chk"]').length };
  });
  check('0.21.0 Replace: once it has looked, the one primary says how many places, the pair is shown, each place a row with its tick',
    !after.off && /^Replace in \d+ places?$/.test(after.text) && after.why === '' && after.rows > 0 && /^\s*cover\.garage_door\s+cover\.garage_door_new\s*$/.test(after.pair), after);
  await el(page, (b) => b._$.page.querySelectorAll('input[name="rep_item_chk"]').forEach((i) => { if (i.checked) i.click(); }));
  const none = await el(page, (b) => ({ off: b._$.page.querySelector('[data-act="rep-apply"]').disabled, why: b._$.page.querySelector('#fbdlgwhy').textContent }));
  check('0.21.0 Replace: nothing ticked, Replace is off and says so', none.off && /Tick at least one/.test(none.why), none);
  check('0.21.0 Replace: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.3 Replace: what changed since the scan isn\'t written over, two made one is left to the person, and a partial Make active isn\'t marked active', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  // the automation turns the bed light on; a scene in the editor sets both lights, differently (D06)
  fake.autos[cfgId].actions.push({ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } });
  delete fake.autoByEntity[autoKey];
  fake.entities.set('scene.both_lights', { entity_id: 'scene.both_lights', id: 'r_both', unique_id: 'both', platform: 'homeassistant', labels: [garage], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Both lights', icon: null, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.sceneCfgs = { both: { id: 'both', name: 'Both lights', entities: { 'light.bed_light': { state: 'on' }, 'light.ceiling_lights': { state: 'off' } } } };
  await fake.setState('scene.both_lights', 'unknown', { friendly_name: 'Both lights', id: 'both', entity_id: ['light.bed_light', 'light.ceiling_lights'] });
  // and another automation using the bed light, which nothing changes after the scan
  await addPiece(page, fake, 'automation.fb_other_bed', { alias: 'Other bed light', triggers: [{ trigger: 'time', at: '05:00:00' }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] });
  await el(page, async (b, l) => { b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries(); await b._open(l, true); }, garage);
  await el(page, (b, l) => { b._data.layouts[l].nodes['light.bed_light'] = { x: 40, y: 40 }; b._save(); }, garage);
  const layBefore = await el(page, (b, l) => JSON.stringify(b._data.layouts[l].nodes), garage);

  await el(page, (b) => b._repOpen({ from: 'light.bed_light' }));
  await el(page, (b) => b._repPick('rep_to_ent', 'light.ceiling_lights'));
  await fbq(page, '.repdlg [data-act="rep-scope"][data-v="home"]').click();
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 10000);
  const plan = await el(page, (b) => ({ items: b._rep.plan.items.map((x) => x.id), manual: b._rep.plan.manual.map((x) => [x.id, x.reason]), lay: b._rep.plan.layouts.length }));
  check('0.36.3 (D06) a scene that would set one light two ways is listed to change by hand, not written', plan.manual.some(([id, why]) => id === 'scene.both_lights' && why === 'conflict') && !plan.items.includes('scene.both_lights')
    && /would become one/.test(await el(page, (b) => b._$.page.textContent)), plan);
  // edited in Home Assistant's editor after the scan (D07)
  fake.autos[cfgId].alias = 'Edited elsewhere';
  page.allowFail = [/./];
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  // (0.36.12) through the one way to change things: one item changed since the scan, and nothing at all is changed
  await until(() => el(page, (b) => (b._rep && !b._rep.busy && b._rep.err) || null), 10000);
  check('0.36.3 (D07) the automation changed since the scan is left as it is now: not written over with what the scan made',
    fake.autos[cfgId].alias === 'Edited elsewhere' && JSON.stringify(fake.autos[cfgId]).includes('light.bed_light'), fake.autos[cfgId]);
  const layAfter = await el(page, (b, l) => JSON.stringify(b._data.layouts[l].nodes), garage);
  check('0.36.3 ... and with it not changed, the function\'s layout still names the bed light', plan.lay > 0 && layAfter === layBefore && layAfter.includes('light.bed_light'), { lay: plan.lay, layBefore, layAfter });
  const said = await el(page, (b) => ({ open: !!(b._page && b._page.page === 'replace'), text: b._$.page.textContent.replace(/\s+/g, ' '), steps: b._hist ? b._hist.length : null }));
  check('0.36.12 Replace: with one item changed since the scan nothing is changed, the other automation neither, and the dialog stays open saying to scan again',
    !JSON.stringify(fake.autos.fbfb_other_bed).includes('light.ceiling_lights') && said.open && /changed somewhere else since the scan/.test(said.text) && /Scan again/.test(said.text), { other: fake.autos.fbfb_other_bed, said: said.text.slice(-300) });
  check('0.36.3 ... the scene too, untouched', fake.sceneCfgs.both.entities['light.bed_light'].state === 'on');
  // scanned again, it is built on the edit and everything goes
  await el(page, (b) => { b._store.changed('cfg:'); return b._repScan(); });
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan && !b._rep.err) || null), 10000);
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000);
  check('0.36.12 ... scanned again, both automations are changed, the edit made elsewhere kept',
    fake.autos[cfgId].alias === 'Edited elsewhere' && !JSON.stringify(fake.autos[cfgId]).includes('light.bed_light') && JSON.stringify(fake.autos.fbfb_other_bed).includes('light.ceiling_lights'), [fake.autos[cfgId], fake.autos.fbfb_other_bed]);
  await el(page, (b) => b._undo());
  await fake.idle(400);
  check('0.36.12 ... and Undo puts both back in one step',
    JSON.stringify(fake.autos[cfgId]).includes('light.bed_light') && !JSON.stringify(fake.autos.fbfb_other_bed).includes('light.ceiling_lights') && fake.autos[cfgId].alias === 'Edited elsewhere', [fake.autos[cfgId], fake.autos.fbfb_other_bed]);

  // a write Home Assistant refuses stops the rest: the board's layout and checks stay with the old entity
  const layMid = await el(page, (b, l) => JSON.stringify(b._data.layouts[l].nodes), garage);
  const api0 = fake.api.bind(fake);
  fake.api = async (method, p, body) => { if (method === 'POST' && p === 'config/automation/config/fbfb_other_bed') throw Object.assign(new Error('Refused'), { code: 'home_assistant_error' }); return api0(method, p, body); };
  await el(page, (b) => { b._store.changed('cfg:'); b._repOpen({ from: 'light.bed_light' }); });
  await el(page, (b) => b._repPick('rep_to_ent', 'light.ceiling_lights'));
  await fbq(page, '.repdlg [data-act="rep-scope"][data-v="home"]').click();
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan && b._rep.plan.items.length >= 2) || null), 10000);
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000);
  await fake.idle(400);
  fake.api = api0;
  const layFail = await el(page, (b, l) => JSON.stringify(b._data.layouts[l].nodes), garage);
  check('0.36.12 ... a write refused by Home Assistant: that automation is as it was, and the function\'s layout still names the bed light',
    !JSON.stringify(fake.autos.fbfb_other_bed).includes('light.ceiling_lights') && layFail === layMid && layFail.includes('light.bed_light'), { layMid, layFail });
  await el(page, (b) => b._undo());
  await fake.idle(400);

  check('0.36.3 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Put back bunches rows alike under one tick and says what changed; Replace in one function names what is left outside it; a function\'s label has no merge picker', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // a label there before the snapshot; since it, six pieces given it (alike)
  const lbl = (await ws(page, { type: 'config/label_registry/create', name: 'Audit since' })).label_id;
  await until(() => el(page, (b, l) => b._labelMap.has(l) || null, lbl), 10000);
  fake.snapEntities = true;
  await el(page, async (b) => { await b._snaps.take('named', { name: 'Before' }); });
  const id = fake.snaps[fake.snaps.length - 1].meta.id;
  const six = [...fake.entities.keys()].filter((k) => /^(automation|script|input_boolean|input_number|input_select|timer|counter)\./.test(k) && !(fake.entities.get(k).labels || []).includes(lbl)).slice(0, 6);
  for (const k of six) await ws(page, { type: 'config/entity_registry/update', entity_id: k, labels: (fake.entities.get(k).labels || []).concat([lbl]) });
  await el(page, (b) => b._loadRegistries());
  // (the plan: a step for each, as the integration has one for a label it was given since)
  const step = answer('snapshot_plan').steps.find((s) => s.kind === 'entity' && s.how === 'registry');
  fake.answers = { 'functions_board/snapshot_plan': { steps: six.map((k) => Object.assign({}, step, { key: 'entity:' + k, name: k, target: Object.assign({}, step.target, { entity_id: k, labels: [] }), now: Object.assign({}, step.now, { entity_id: k, labels: [lbl] }) })) } };
  await el(page, (b) => b._snapOpen());
  await fbq(page, `.snapdlg [data-act="snap-plan"][data-id="${id}"]`).click();
  await fbq(page, '.snapdlg .snaptick').first().waitFor({ timeout: 10000 });
  const grp = await el(page, (b) => { const g = b._$.page.querySelector('.snapdlg .snapgrp'); return g ? { head: g.querySelector('summary').textContent.replace(/\s+/g, ' ').trim(), n: g.querySelectorAll('.fbrow').length, all: g.querySelector('.snapgt').checked, first: g.querySelector('.fbrow .fbrt').textContent, sub: g.querySelector('.fbrow .fbrs').textContent } : null; });
  check('0.37.0 five or more rows alike are one line, with one tick for them all', !!grp && grp.n === six.length && grp.all && new RegExp(six.length + ' ').test(grp.head), { grp, six });
  check('0.37.0 ... each names the piece with its id, and says what changed (its labels)', !!grp && /\(.+\..+\)/.test(grp.first) && /its labels/.test(grp.head + grp.sub), grp);
  await fbq(page, '.snapdlg .snapgrp .snapgt').uncheck();
  const unt = await el(page, (b) => [...b._$.page.querySelectorAll('.snapdlg .snapgrp .fbrow .snaptick')].filter((x) => x.checked).length);
  check('0.37.0 ... and the one tick unticks them all', unt === 0, unt);
  // Replace kept to one function: what uses it outside is named, with the way to the whole home
  await fake.setState('cover.garage_door_new', 'closed', { friendly_name: 'Garage Door New' });
  fake.entities.set('cover.garage_door_new', { entity_id: 'cover.garage_door_new', unique_id: 'garage_door_new', platform: 'demo', name: null, original_name: 'Garage Door New', labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'ent_garage_new', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  fake.autos.other_auto = { id: 'other_auto', alias: 'Outside Garage Watch', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [] };
  await fake._automationSaved('other_auto');
  await el(page, async (b, l) => { b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries(); await b._open(l, true); }, garage);
  await el(page, (b) => { b._repOpen({ from: 'cover.garage_door', scope: 'fn' }); b._rep.toEnt = 'cover.garage_door_new'; return b._repScan(); });
  const out = await until(() => el(page, (b) => { const n = b._$.page.querySelector('.repout'); return n ? { text: n.textContent.replace(/\s+/g, ' ').trim(), scope: b._rep.scope } : null; }), 10000).catch(() => null);
  check('0.37.0 Replace in one function says what uses it outside, by name, and that it keeps the old one', !!out && out.scope === 'fn' && /Outside Garage Watch/.test(out.text) && /still use the old one/.test(out.text), out);
  await fbq(page, '.page .repout [data-act="rep-scope-home"]').click();
  const home = await until(() => el(page, (b) => (b._rep.scope === 'home' && b._rep.plan && !b._rep.scanning ? { n: b._rep.plan.items.length, out: (b._rep.plan.outside || []).length, has: b._rep.plan.items.some((x) => x.id === 'automation.outside_garage_watch'), note: !!b._$.page.querySelector('.repout') } : null)), 10000).catch(() => null);
  check('0.37.0 ... and "Replace in the whole home instead" takes it in', !!home && home.has && home.out === 0 && !home.note, home);
  // Labels: a function's label is never merged away, so there is nothing to pick; the way to Home Assistant's page is on the list
  await el(page, (b) => b._lmOpen());
  const ha = await until(() => el(page, (b) => !!b._$.page.querySelector('.vnote [data-act="lm-ha"]') || null), 8000).catch(() => false);
  check('0.37.0 Labels: Home Assistant\'s Labels page is a link at the top of the list', ha === true, ha);
  await el(page, (b, l) => b._lmGo('merge', l), garage);
  const pick = await until(() => el(page, (b) => { const x = b._$.page.querySelector('.lminto'); return x ? { off: x.disabled } : null; }), 8000).catch(() => null);
  check('0.37.0 Labels: a function\'s label has no merge picker to use', !!pick && pick.off, pick);
  check('0.37.0 nothing unknown asked (put back, replace, labels)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (put back, replace, labels)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1 Replace: what couldn\'t be read is listed by hand as that, never passed over or called YAML; every helper is asked about, past 500', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/automation\/config/, /automation\/config/, /functions_board\/sources/];
  await repNew(fake);
  // 600 YAML template helpers, the last of which reads the garage door; and one the integration couldn't look into
  for (let i = 0; i < 600; i++) {
    const id = 'sensor.fb_tpl_' + i;
    fake.entities.set(id, { entity_id: id, unique_id: 'tpl' + i, platform: 'template', name: null, original_name: 'Tpl ' + i, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'fbtpl' + i, has_entity_name: false, options: {}, config_entry_id: null, translation_key: null });
    fake.states.set(id, { entity_id: id, state: '1', attributes: { friendly_name: 'Tpl ' + i }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: 'c' + i } });
  }
  fake.sources['sensor.fb_tpl_599'] = { entities: ['cover.garage_door'], domains: [], all: false, how: 'template' };
  fake.sourcesUnread = ['sensor.fb_tpl_7'];
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  // one automation that names the door can't be read (its stored config, after the scan has its live one)
  const LEFT = 'automation.garage_left_open', aid = fake.states.get(LEFT).attributes.id;
  fake.faults = [{ how: 'dropped', on: (kind, m) => kind === 'api' && m.method === 'GET' && m.path === `config/automation/config/${aid}` }];
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door', scope: 'home' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const plan = await el(page, (b) => ({ items: b._rep.plan.items.map((x) => x.id), manual: b._rep.plan.manual.map((x) => [x.id, x.reason]) }));
  const why = (id) => (plan.manual.find((x) => x[0] === id) || [])[1];
  check('0.37.1 an automation whose stored config couldn\'t be read: listed by hand as not read (it was "defined in YAML")', why(LEFT) === 'unread' && !plan.items.includes(LEFT), plan);
  check('0.37.1 a helper past the first 500 that reads it is found (only the first 500 were asked)', why('sensor.fb_tpl_599') === 'yaml', plan.manual.filter((x) => /fb_tpl/.test(x[0])));
  check('0.37.1 a helper the integration couldn\'t look into is listed as not read', why('sensor.fb_tpl_7') === 'unread', plan.manual.filter((x) => /fb_tpl/.test(x[0])));
  const text = await el(page, (b) => b._$.page.querySelector('.repdlg').innerText);
  check('0.37.1 ... said in words', /couldn.t be read just now/.test(text), text.slice(0, 400));
  fake.faults = [];
  check('0.37.1 nothing unknown asked (Replace, not all read)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.1 a snapshot of now before Replace, said with its time', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await repNew(fake);
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  const takes = () => fake.calls.filter((c) => c.kind === 'ws' && c.type === 'functions_board/snapshot_take').map((c) => c.msg.what || c.msg.reason);
  const toast = () => el(page, (b) => (b.shadowRoot.querySelector('.toast:not([hidden])') || {}).textContent || '');
  // an edit first: the session's first snapshot is taken for it
  await el(page, async (b) => { const r = b._rec(); const id = b._hass.states['automation.garage_left_open'].attributes.id; const c = await b._api('GET', `config/automation/config/${id}`); await r.saveConfig('automation', id, Object.assign({}, c, { description: 'first edit' }), { on: c }); b._keep(r, { label: null, text: 'first edit' }); });
  await fake.idle(300);
  const n0 = takes().length;
  // Replace: its review says one is taken; Replace takes one of now (the edit since is in it), and says when
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door', scope: 'fn' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const note = await el(page, (b) => !!b._$.page.querySelector('.repdlg .snapfirst'));
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 10000).catch(() => {});
  // (the message comes once what Replace wrote has been read again: under jitter after the page has gone)
  const t1 = (await toastSaid(page, /A snapshot from .+ holds how things were/)) || await toast();
  check('0.37.1 Replace: the review says a snapshot is taken first; one of now is taken (the session\'s first no longer stood for it), and the message says when', note && takes().length === n0 + 1 && takes().pop() === 'replace' && /A snapshot from .+ holds how things were/.test(t1), { takes: takes(), t1 });
  check('0.37.1 nothing unknown asked (recovery points)', fake.unknown.length === 0, fake.unknown);
  check('0.37.1 no errors (recovery points)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1 no snapshot of now can be taken: Replace changes nothing, and says why', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/snapshot/];
  await openFn(page, /garage/i);
  await repNew(fake);
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door', scope: 'fn' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  fake.faults = [{ how: 'refuse', message: 'the store is full', on: (kind, m) => kind === 'ws' && m.type === 'functions_board/snapshot_take' }];
  const posts = () => fake.calls.filter((c) => c.kind === 'api' && c.method === 'POST').length, n = posts();
  await fbq(page, '.repdlg [data-act="rep-apply"]').click();
  const err = await until(() => el(page, (b) => (b._rep && b._rep.err) || null), 10000).catch(() => '');
  check('0.37.1 no snapshot could be taken: nothing written, and it says so', posts() === n && /snapshot/.test(err || ''), { err, wrote: posts() - n });
  fake.faults = [];
  await ctx.close();
});

// 0.37.1, a second review of the release (B4): Replace's change to the board's own layouts and checks is worked out
// on them as they are when it writes, and its Undo takes back only what is still as it left it: a box moved and a
// check added by another board while the configs were being written are kept.
test('0.37.1 Replace: another board\'s change to the layout and checks while it writes is kept, by the write and by its Undo', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await repNew(fake);
  const chk = (id, name) => ({ id, name, at: Date.now() - 864e5, start: { 'cover.garage_door': { state: 'open', attributes: {} } }, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }] });
  await el(page, async (b, [l, c]) => { b._layout(l).nodes['cover.garage_door'] = { x: 1, y: 1 }; b._save(); await fbSeed(b, l, [c]); }, [lid, chk('k1', 'First')]);
  await el(page, (b) => b._repOpen({}));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_from_ent', 'cover.garage_door'); b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  // the first config write held on its way; meanwhile another board moves the box and adds a check (taken in here)
  let open;
  fake.saveGate = new Promise((r) => { open = r; });
  await fbq(page, '.page [data-act="rep-apply"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => (fake.calls.some((c) => c.kind === 'api' && c.method === 'POST' && /config\/(automation|script)\/config\//.test(c.path)) ? true : null), 15000).catch(() => {});
  // (each saved as a box moved is: put in memory alone, whether it was there to keep hung on something else waiting to be written)
  await el(page, async (b, [l, c]) => { b._layout(l).nodes['cover.garage_door'] = { x: 99, y: 99 }; b._save(); await fbSeed(b, l, b._checksOf(l).concat([c])); }, [lid, chk('k2', 'Second')]);
  open(); fake.saveGate = null;
  await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 20000).catch(() => {});
  await fake.idle(400);
  const state = () => el(page, (b, l) => ({ nodes: Object.fromEntries(Object.entries(b._layout(l).nodes || {}).filter(([k]) => /garage_door/.test(k))), checks: b._checksOf(l).map((c) => c.id + ':' + Object.keys(c.start).join()) }), lid);
  const s1 = await state();
  check('0.37.1 Replace written while another board moved the box and added a check: both kept, with the new one in them (the scan\'s copies were written over them)', JSON.stringify(s1.nodes) === JSON.stringify({ 'cover.garage_door_new': { x: 99, y: 99 } }) && s1.checks.join() === 'k1:cover.garage_door_new,k2:cover.garage_door_new', s1);
  // another board adds a third check; then Undo: what Replace did is taken back, the third check stays
  await el(page, async (b, [l, c]) => { b._layout(l).nodes['automation.garage_left_open'] = { x: 7, y: 7 }; b._save(); await fbSeed(b, l, b._checksOf(l).concat([Object.assign(c, { start: { 'light.bed_light': { state: 'on', attributes: {} } }, expect: [{ k: 'state', id: 'light.bed_light', state: 'on' }] })])); }, [lid, chk('k3', 'Third')]);
  await el(page, (b) => b._undo());
  await until(async () => ((await state()).nodes['cover.garage_door'] ? true : null), 10000).catch(() => {});
  const s2 = await state();
  const lamp = await el(page, (b, l) => JSON.stringify(b._layout(l).nodes['automation.garage_left_open'] || null), lid);
  check('0.37.1 ... its Undo takes back only what it did: the box back under the old one where it was moved to, the checks back, a box moved and a check added since kept (it put the scan\'s old copies back)', JSON.stringify(s2.nodes) === JSON.stringify({ 'cover.garage_door': { x: 99, y: 99 } }) && s2.checks.join() === 'k1:cover.garage_door,k2:cover.garage_door,k3:light.bed_light' && lamp === JSON.stringify({ x: 7, y: 7 }), { s2, lamp });
  check('0.37.1 nothing unknown asked (Replace, another board meanwhile)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// 0.37.1, a review of the release (R9): some places only can make two keys one that every place didn't (a scene's two
// entities, one renamed to the other, their values no longer alike). Such a choice isn't taken, and nothing is written.
test('0.37.1 Replace: places chosen that would make two entries one are refused, in the dialog and before any write', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_rp2', UID = 'fbfb_rp2';
  await repNew(fake);
  await addPiece(page, fake, K, { alias: 'Scene told', mode: 'single', triggers: [{ trigger: 'time', at: '06:00:00' }], conditions: [],
    actions: [{ action: 'scene.apply', data: { entities: { 'cover.garage_door': { state: 'open', note: 'cover.garage_door' }, 'cover.garage_door_new': { state: 'open', note: 'cover.garage_door_new' } } } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  await el(page, (b) => b._repOpen({}));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_from_ent', 'cover.garage_door'); b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const listed = await el(page, (b, k) => !!b._rep.plan.items.find((it) => it.id === k), K);
  check('0.37.1 (every place: the two entries come out alike, so it is one to change)', listed, await el(page, (b) => b._rep.plan.manual.map((x) => [x.id, x.reason])));
  await fbq(page, '.page [data-act="rep-places"]').click();
  await fbq(page, '.modal .repplaces').waitFor({ timeout: 5000 });
  // the key renamed, its note left naming the old one
  await el(page, (b, k) => { [...b._$.modal.querySelectorAll(`input[name="rep_place"][data-id="${k}"]`)].filter((i) => /"note"/.test(i.dataset.at) && /garage_door"/.test(i.dataset.at)).forEach((i) => i.click()); }, K);
  await fbq(page, '.modal [data-act="rep-pl-done"]').click();
  const st = await el(page, (b) => ({ open: !b._$.modal.hidden, said: (b._$.modal.querySelector('.repplaces .dval') || {}).textContent || '', only: b._rep.plan.only.size }));
  check('0.37.1 a choice of places that makes two entries one isn\'t taken: the dialog stays and says which (it was taken, and the write lost one)', st.open && st.only === 0 && /two entries one/.test(st.said) && /Scene told/.test(st.said) && /cover\.garage_door_new/.test(st.said), st);
  await fbq(page, '.modal .dft [data-act="modal-cancel"]').click();
  // a choice handed over some other way: Replace works it out again before writing, and writes nothing
  await el(page, (b, k) => { const it = b._rep.plan.items.find((x) => x.id === k); b._rep.plan.only.set(k, new Set(it.hits.filter((h) => !(h.path.includes('note') && h.path.includes('cover.garage_door'))).map((h) => h.at))); }, K);
  const n = fake.calls.length, before = JSON.stringify(fake.autos[UID]);
  await fbq(page, '.page [data-act="rep-apply"]').click({ timeout: 5000 }).catch(() => {});
  const err = await until(() => el(page, (b) => (b._rep && b._rep.err) || null), 8000).catch(() => '');
  check('0.37.1 ... and Apply works the choice out again: two entries made one, nothing is written', /two entries one/.test(err || '') && JSON.stringify(fake.autos[UID]) === before && !fake.calls.slice(n).some((c) => (c.kind === 'api' && c.method !== 'GET') || c.type === 'functions_board/snapshot_take'), { err, calls: fake.calls.slice(n).map((c) => c.type || c.method + ' ' + c.path) });
  check('0.37.1 nothing unknown asked (two entries made one)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// 0.37.3: Replace in part. Every place is changed by default; Choose places… lists each place an item uses the old
// one, to leave some naming it. In part, the board's layouts and checks keep the old one, and its label stays
test('0.37.3 Replace: Choose places lists every place, a place left out keeps the old one, and in part the board keeps it too', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_rp', UID = 'fbfb_rp';
  await fake.setState('cover.garage_door_new', 'closed', { friendly_name: 'Garage Door New' });
  fake.entities.set('cover.garage_door_new', { entity_id: 'cover.garage_door_new', unique_id: 'garage_door_new', platform: 'demo', name: null, original_name: 'Garage Door New',
    labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null,
    id: 'ent_garage_new', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  await addPiece(page, fake, K, { alias: 'Door told', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [],
    actions: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }, { action: 'notify.notify', data: { message: 'cover.garage_door is open' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  // the old one's box kept where it is (a place of its own in the layout)
  const lay0 = await el(page, (b, l) => { const L = b._layout(l); L.nodes = Object.assign({}, L.nodes, { 'cover.garage_door': { x: 40, y: 40 } }); b._save(); return JSON.stringify(b._liveLayout(l).nodes || {}); }, lid);
  await el(page, (b) => b._repOpen({}));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_from_ent', 'cover.garage_door'); b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const pre = await el(page, (b) => ({ btn: !!b._$.page.querySelector('.repsec [data-act="rep-places"]'), note: (b._$.page.querySelector('.repplacesb') || {}).textContent || '' }));
  check('0.37.3 Replace: every place is changed by default, and Choose places… is there to keep the old one in some', pre.btn && /Every place is changed/.test(pre.note), pre);
  await fbq(page, '.page [data-act="rep-places"]').click();
  await fbq(page, '.modal .repplaces').waitFor({ timeout: 5000 });
  const rows = () => el(page, (b, k) => [...b._$.modal.querySelectorAll(`input[name="rep_place"][data-id="${k}"]`)].map((i) => { const r = i.closest('.fbrow'); return { at: i.dataset.at, on: i.checked, text: r.textContent.replace(/\s+/g, ' ').trim() }; }), K);
  const r0 = await rows();
  check('0.37.3 Choose places lists each place the item uses it, ticked, in words: the step and what of it',
    r0.length === 3 && r0.every((x) => x.on) && /Its entity.*Trigger 1/.test(r0[0].text) && /Its entity.*Action 1: Close cover Garage Door/.test(r0[1].text) && /In message.*Action 2/.test(r0[2].text), r0);
  // the trigger and the message keep the old one
  await el(page, (b, k) => { [...b._$.modal.querySelectorAll(`input[name="rep_place"][data-id="${k}"]`)].filter((i) => !/"target"/.test(i.dataset.at)).forEach((i) => i.click()); }, K);
  const said = await el(page, (b) => (b._$.modal.querySelector('.dval') || {}).textContent || '');
  check('0.37.3 ... unticked places are counted as it goes', /places ticked/.test(said) && (await rows()).filter((x) => x.on).length === 1, said);
  // Cancel leaves it as it was; Done takes it in
  await fbq(page, '.modal .dft [data-act="modal-cancel"]').click();
  check('0.37.3 ... Cancel leaves the choice as it was (every place)', await el(page, (b) => b._$.modal.hidden && b._rep.plan.only.size === 0));
  await fbq(page, '.page [data-act="rep-places"]').click();
  await fbq(page, '.modal .repplaces').waitFor({ timeout: 5000 });
  await el(page, (b, k) => { [...b._$.modal.querySelectorAll(`input[name="rep_place"][data-id="${k}"]`)].filter((i) => !/"target"/.test(i.dataset.at)).forEach((i) => i.click()); }, K);
  await fbq(page, '.modal [data-act="rep-pl-done"]').click();
  const rv = await el(page, (b, k) => ({ shut: b._$.modal.hidden, row: ([...b._$.page.querySelectorAll('.repsec .fbrow')].find((r) => r.textContent.includes(k)) || {}).textContent || '', note: (b._$.page.querySelector('.repplacesb') || {}).textContent || '',
    board: [...b._$.page.querySelectorAll('.repsec .hint')].map((x) => x.textContent).join(' '), unl: (b._$.page.querySelector('input[name="rep_unlabel_old"]') || {}).disabled, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act }), K);
  check('0.37.3 ... Done: the item says how many of its places, the list says it is in part, and the focus is back on Choose places', rv.shut && /1 of 3 places/.test(rv.row) && /In part/.test(rv.note) && rv.focus === 'rep-places', rv);
  check('0.37.3 ... in part, the board\'s layouts and checks are said to keep the old one, and its label stays', /keep the old one/.test(rv.board) && rv.unl !== false, rv);
  await fbq(page, '.page [data-act="rep-apply"]').click();
  const got = await until(() => ((fake.autos[UID].actions[0].target.entity_id === 'cover.garage_door_new') ? fake.autos[UID] : null), 8000).catch(() => fake.autos[UID]);
  check('0.37.3 Replace in part: the place chosen has the new one, the places left out keep the old one', got.actions[0].target.entity_id === 'cover.garage_door_new' && got.triggers[0].entity_id === 'cover.garage_door' && got.actions[1].data.message === 'cover.garage_door is open', got);
  // (once all of it is done: the layout is moved after the configs)
  await stepNamed(page, /Replace/);
  const lay1 = await el(page, (b, l) => JSON.stringify(b._liveLayout(l).nodes || {}), lid);
  check('0.37.3 ... and the function\'s layout keeps the old one\'s box where it was', lay1 === lay0 && /cover\.garage_door"/.test(lay1), { lay0: lay0.length, lay1: lay1.length });
  await el(page, (b) => b._undo());
  const back = await until(() => (fake.autos[UID].actions[0].target.entity_id === 'cover.garage_door' ? true : null), 8000).catch(() => false);
  check('0.37.3 ... Undo puts it back', back, fake.autos[UID].actions[0]);
  check('0.37.3 Replace in part: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  check('0.37.3 Replace in part: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1b5 Replace: in part, the old one\'s labels are no work; Node-RED read for the scan', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const s0 = fake.calls.filter((c) => c.type === 'functions_board/snapshot_take').length;
  const r = await el(page, async (b) => {
    // a plan with only a label to take off the old one, in part: nothing to do, no snapshot, no "0 places"
    const n0 = b._undoStack.length;
    b._rep = Object.assign(b._repState({}), { plan: { items: [], layouts: [], checks: [], labels: [{ label: 'x', addNew: false, delOld: true }], manual: [] }, includeLabels: true, unlabelOld: true, skip: new Set() });
    const was = b._repInPart; b._repInPart = () => true;
    await b._repApply();
    b._repInPart = was;
    const part = { steps: b._undoStack.length - n0 };
    b._rep = null;
    return part;
  });
  const snaps = fake.calls.filter((c) => c.type === 'functions_board/snapshot_take').length - s0;
  check('0.37.1b5 Replace in part with only the old one\'s labels ticked: nothing is done (a snapshot was taken and "0 places" said)', r.steps === 0 && snaps === 0, { r, snaps });
  await ctx.close();
});

// (0.37.1b5's Put back read-back case is the integration's since 0.38.0: tests/backend/test_putback.py)
test('0.37.1b5 Replace opened before any function: Node-RED is read for the scan', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.setState('cover.garage_door_new', 'closed', { friendly_name: 'Garage Door New' });
  fake.entities.set('cover.garage_door_new', { entity_id: 'cover.garage_door_new', unique_id: 'garage_door_new', platform: 'demo', name: null, original_name: 'Garage Door New',
    labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'ent_garage_new2', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  await el(page, (b) => {
    b._data.ui.nodered = true; b._nrCache = null;
    b._nodered = async () => ({ at: Date.now(), groups: [{ id: 'g1', name: 'Garage flow', trig: ['cover.garage_door'], read: [], change: [], calls: [] }] });
    b._store.changed('reg');
    return b._loadRegistries();
  });
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door', scope: 'home' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const nr = await el(page, (b) => b._rep.plan.manual.filter((x) => x.kind === 'nodered').map((x) => x.name));
  check('0.37.1b5 Replace with the Node-RED switch on and its flows not read yet: they are read, and a flow naming the old one is listed to change by hand', nr.includes('Garage flow'), nr);
  await ctx.close();
});

test('0.37.1 a third review: Replace of only the board\'s own layout is a step of its own, and its Undo is that step', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await repNew(fake);
  const ran = [];
  await page.exposeFunction('__fbRan', (x) => { ran.push(x); });
  await el(page, (b, l) => {
    b._history({ label: null, text: 'Unrelated', undo: async () => { window.__fbRan('undo unrelated'); }, redo: async () => {} });
    const L = b._layout(l); L.keep = (L.keep || []).concat(['sensor.fb_lost_name']); b._save();
  }, lid);
  await el(page, (b) => b._repOpen({}));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_from_ent', 'sensor.fb_lost_name'); b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  await fbq(page, '.page [data-act="rep-apply"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => el(page, (b, l) => ((b._layout(l).keep || []).includes('cover.garage_door_new') ? true : null), lid), 15000).catch(() => {});
  // (0.38.0rc24) Replace's own message, not the import's still showing: it comes once the board is drawn again
  await toastSaid(page, /Updated 1 item/);
  const st = await el(page, (b) => ({ top: (b._undoStack[b._undoStack.length - 1] || {}).text, n: b._undoStack.length, btn: !!(b._$.toast.querySelector('button')), toast: b._$.toast.textContent }));
  check('0.37.1 a third review (02): Replace of only a layout is a step of its own on top (none was kept)', /Replace/.test(st.top || '') && st.btn, st);
  await el(page, (b) => { const x = b._$.toast.querySelector('button'); if (x) x.click(); });
  const back = await until(() => el(page, (b, l) => (!(b._layout(l).keep || []).includes('cover.garage_door_new') ? (b._layout(l).keep || []) : null), lid), 10000).catch(() => null);
  const left = await el(page, (b) => b._undoStack.map((s) => s.text));
  check('0.37.1 a third review (02): ... the message\'s Undo takes back the Replace, and the unrelated change is untouched (it was undone instead)', !!back && back.includes('sensor.fb_lost_name') && !ran.includes('undo unrelated') && left[left.length - 1] === 'Unrelated', { back, ran, left, st, toast: await el(page, (b) => b._$.toast.textContent) });
  // a message's Undo bound to a step no longer on top does nothing, and says so
  const r2 = await el(page, async (b) => { const step = b._undoStack[b._undoStack.length - 1]; b._history({ label: null, text: 'Newer', undo: async () => { window.__fbRan('undo newer'); }, redo: async () => {} }); await b._undoThis(step); return { stack: b._undoStack.map((s) => s.text), toast: b._$.toast.textContent }; });
  check('0.37.1 a third review (02): ... a message\'s Undo for a step that isn\'t the last change undoes nothing, and says so', r2.stack.slice(-2).join() === 'Unrelated,Newer' && !ran.length && /isn't the last change/.test(r2.toast), r2);
  await ctx.close();
});

test('0.37.1 a third review: Replace says what it couldn\'t look through: a scene\'s config, the list of dashboards', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/scene\/config/, /lovelace\/dashboards\/list/];
  await repNew(fake);
  // a scene made in the editor, whose config read fails; and the list of dashboards refused
  await fake.setState('scene.fb_evening', 'unknown', { friendly_name: 'Evening', id: 'fbscene1', entity_id: ['cover.garage_door'] });
  fake.sceneCfgs = { fbscene1: { id: 'fbscene1', name: 'Evening', entities: { 'cover.garage_door': { state: 'closed' } } } };
  fake.faults = [{ how: 'dropped', on: (k, m) => k === 'api' && m.method === 'GET' && m.path === 'config/scene/config/fbscene1' }, { how: 'refuse', on: (k, m) => k === 'ws' && m.type === 'lovelace/dashboards/list' }];
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door', scope: 'home' }));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const man = await el(page, (b) => (b._rep.plan.manual || []).map((x) => [x.kind, x.id, x.reason]));
  const lookedDefault = fake.calls.some((c) => c.kind === 'ws' && c.type === 'lovelace/config' && (c.msg.url_path == null));
  check('0.37.1 a third review (29): a scene whose config couldn\'t be read is listed as not read (it was taken for YAML, or passed over), and so is the list of dashboards; the default dashboard is still looked through',
    man.some(([k, id, why]) => k === 'scene' && id === 'scene.fb_evening' && why === 'unread') && man.some(([k, id, why]) => k === 'dashboard' && id === 'dash:list' && why === 'unread') && lookedDefault, { man, lookedDefault });
  await ctx.close();
});

test.afterAll(() => done());
