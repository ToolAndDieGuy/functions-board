// Versions (0.8.0) on the test Home Assistant's garage: save a version, change things, see the difference in a
// version's tab, try it in the sandbox, restore it (Full manager) with what was added since turned off or deleted,
// and a replaced device offered a replacement.  node tests/e2e/versions.test.js
const { BASE, session, ws, svc, fbq, board, ready, until, suite, openFn, reset, importAll } = require('./lib');
const { test } = require('./fixtures');
const { check, done } = suite('versions');
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b), [method, p, body]);
const LEFT = 'automation.garage_left_open', LEFT_ID = '2002';

async function setMode(page, mode) {
  const entries = await ws(page, { type: 'config_entries/get', domain: 'functions_board' });
  const flow = await api(page, 'POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
  await api(page, 'POST', 'config/config_entries/options/flow/' + flow.flow_id, { mode, card: false });
  await until(() => el(page, (b, m) => b._fbMode === m, mode), 8000);
}
const vlist = (page) => el(page, (b) => [...b._$.drawer.querySelectorAll('.vlist .vrow:not(.cur)')].map((r) => ({ id: r.dataset.id, name: r.querySelector('.vh b').textContent, on: r.classList.contains('on'), restore: (r.querySelector('[data-act="ver-restore"]') || { disabled: true }).disabled === false })));
const settled = (page) => until(() => el(page, (b) => (b._model && !b._$.loading.hidden === false) || null), 15000);

test('versions', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1500, height: 900 } });
  // a deleted test item's config is asked for once on purpose (the restore plan), and the YAML helpers' editor routes
  page.allowFail = [/^(automation|script)\/config$/];
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);
  await importAll(page);
  await page.goto(BASE + '/functions');
  await fbq(page, '.page .hcard, .nodes .node').first().waitFor({ timeout: 20000 });
  await openFn(page, /garage/i);
  const label = await el(page, (b) => b._data.ui.current);
  const original = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  // a UI helper in the function, so a helper's settings are kept too
  const helper = await ws(page, { type: 'input_boolean/create', name: 'Garage test switch', icon: 'mdi:toggle-switch' });
  await until(async () => (await ws(page, { type: 'config/entity_registry/list' })).some((e) => e.platform === 'input_boolean' && e.unique_id === helper.id) || null, 8000);
  const hEnt = (await ws(page, { type: 'config/entity_registry/list' })).find((e) => e.platform === 'input_boolean' && e.unique_id === helper.id).entity_id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: hEnt, labels: [label] });
  await until(() => el(page, (b, k) => b._model && b._model.nodes.has(k) || null, hEnt), 10000);

  // the drawer: nothing saved yet
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow.cur').waitFor({ timeout: 10000 });
  check('Versions opens a drawer: what\'s there now, active, not saved yet', /not saved as a version/.test(await fbq(page, '.drawer .vlist .vrow.cur').textContent()) && (await vlist(page)).length === 0);

  // save one
  await fbq(page, '.drawer [data-act="ver-new"]').click();
  await fbq(page, '.modal input[name="vname"]').fill('Original');
  await fbq(page, '.modal textarea[name="vdesc"]').fill('as the test config has it');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await until(async () => (await vlist(page)).length === 1 || null, 10000);
  let L = await vlist(page);
  check('saving keeps it, named, and it\'s marked active (it is what\'s there now)', L[0].name === 'Original' && L[0].on, L);
  const vid = L[0].id;
  const snap = (await ws(page, { type: 'functions_board/version_get', label, version_id: vid })).snapshot;
  check('the snapshot holds the configs, the helper\'s settings, the members and the layout', snap.items[LEFT].cfg.alias === original.alias && snap.items[LEFT].id === LEFT_ID && !snap.items[LEFT].yaml
    && snap.items[hEnt].cfg.name === 'Garage test switch' && snap.members.includes(LEFT) && snap.items['input_boolean.garage_auto_close'].yaml === true && !!snap.layout, Object.keys(snap.items));
  check('0.38.0 ... read by the integration itself: which automations are on, and what the registry keeps of each piece', snap.fmt === 2 && snap.items[LEFT].on === true && !!snap.items[LEFT].reg && Array.isArray(snap.items[LEFT].reg.labels) && !snap.items[LEFT].reg.labels.includes(label), { fmt: snap.fmt, it: snap.items[LEFT] && Object.keys(snap.items[LEFT]) });
  check('organise only: Restore is offered only in Full manager', !L[0].restore);

  // change things in Home Assistant: an automation's config, the helper's name, and a new automation in the function
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { alias: 'Garage: left open (edited)' }));
  await ws(page, { type: 'input_boolean/update', input_boolean_id: helper.id, name: 'Garage test switch 2', icon: 'mdi:toggle-switch' });
  await api(page, 'POST', 'config/automation/config/fbver1', { alias: 'Garage: added later', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door' }], actions: [{ action: 'timer.cancel', target: { entity_id: 'timer.garage_open' } }] });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.garage_added_later']) || null, 10000);
  // (on, whatever Home Assistant remembers of an automation of this id from an earlier run on the same home)
  await svc(page, 'automation', 'turn_on', { entity_id: 'automation.garage_added_later' });
  await until(() => page.evaluate(() => (document.querySelector('home-assistant').hass.states['automation.garage_added_later'] || {}).state === 'on' || null), 10000);
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'automation.garage_added_later', labels: [label] });
  await page.waitForTimeout(1500);
  await el(page, (b) => b._renderVersions());
  await until(async () => (await vlist(page)).every((x) => !x.on) || null, 10000);
  check('once things change, no version is marked active; "Unsaved changes" is, from Original', /Unsaved changes[\s\S]*Original/.test(await fbq(page, '.drawer .vlist .vrow.cur').textContent()));

  // a version's tab
  await fbq(page, `.drawer [data-act="ver-open"][data-id="${vid}"]`).click();
  await until(() => el(page, (b) => (b._ver && b._model && b._$.board.classList.contains('vview')) || null), 15000);
  await page.waitForTimeout(800);
  const tab = await el(page, (b, [k, h]) => ({
    tabs: [...b._$.vtabs.querySelectorAll('.vtab')].map((t) => t.textContent.trim()), banner: (b._$.vtabs.querySelector('.vban') || {}).textContent || '',
    chg: [...b._$.nodes.querySelectorAll('.node.vd-chg')].map((n) => n.dataset.key), added: b._model.nodes.has('automation.garage_added_later'), name: b._model.nodes.get(k).name,
  }), [LEFT, hEnt]);
  check('the version opens in a tab beside "Now" (active), with a banner saying it\'s not active', tab.tabs.length === 2 && /Now/.test(tab.tabs[0]) && /active/.test(tab.tabs[0]) && /Original/.test(tab.tabs[1]) && /not active/.test(tab.banner), tab);
  check('... the boxes changed since are marked, and what was added since isn\'t on it', tab.chg.includes(LEFT) && tab.chg.includes(hEnt) && !tab.added && /Added since: 1/.test(tab.banner), tab);
  check('... its board is drawn from the saved configs', (await el(page, (b, k) => b._fetchConfig(k).then((c) => c.alias), LEFT)) === original.alias);
  await fbq(page, '[data-act="add-menu"]').click();
  check('... and it can\'t be changed: anything that would change something says so', /saved version/.test(await fbq(page, '.toast').textContent()));
  const live = await el(page, (b, l) => JSON.stringify(b._data.layouts[l] || null), label);
  await el(page, (b, k) => { const L = b._layout(b._model.label); L.nodes[k] = { x: 9999, y: 9999 }; b._save(); }, LEFT);
  await page.waitForTimeout(1200);
  check('... moving boxes on it isn\'t saved over the real layout', (await el(page, (b, l) => JSON.stringify(b._data.layouts[l] || null), label)) === live);

  // the sandbox runs the version
  await el(page, (b) => { b._data.ui.sbxIntro = false; });
  await fbq(page, '.vtabs [data-act="ver-sbx-cur"]').click();
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng && b._sbx.eng.items.size > 0) || null), 15000);
  const sb = await el(page, (b, k) => ({ alias: b._sbx.eng.items.get(k).cfg.alias, title: b._$.drawer.querySelector('.dtitle').textContent, added: b._sbx.eng.items.has('automation.garage_added_later') }), LEFT);
  check('Try in sandbox runs the version\'s own configs, not what\'s there now', sb.alias === original.alias && !sb.added && /Original/.test(sb.title), sb);
  await fbq(page, '.drawer [data-act="close"]').click();

  // a link straight to a version (what "open in a new window" opens)
  await page.goto(BASE + `/functions/${encodeURIComponent(label)}?version=${vid}`);
  await ready(page);
  const viaUrl = await until(() => el(page, (b) => (b._ver && b._ver.name) || null), 15000);
  check('a link to a version opens it in its tab (for seeing it beside what\'s there now)', viaUrl === 'Original', viaUrl);
  await fbq(page, '.vtabs .vtab:not(:has(.ib))').first().click().catch(() => el(page, (b) => b._verView(null)));
  await until(() => el(page, (b) => (!b._ver && b._model) || null), 10000);
  check('the Now tab goes back to what\'s there now', await el(page, (b) => !b._$.board.classList.contains('vview') && !location.search));

  // make it active (Full manager): the integration does it, and what the version doesn't have is parked
  const ADDED = 'automation.garage_added_later';
  const regOf = async (id) => (await ws(page, { type: 'config/entity_registry/list' })).find((e) => e.entity_id === id) || null;
  const stateOf = (id) => page.evaluate((k) => (document.querySelector('home-assistant').hass.states[k] || {}).state || null, id);
  const there = (cid) => api(page, 'GET', `config/automation/config/${cid}`).then((c) => c, () => null);
  const makeActive = async (id, before) => {
    await el(page, (b) => b._renderVersions());
    await until(async () => (await vlist(page)).some((x) => x.id === id && x.restore) || null, 10000);
    await fbq(page, `.drawer [data-act="ver-restore"][data-id="${id}"]`).click();
    await fbq(page, '.modal .vrdlg [data-act="ver-restore-go"]').waitFor({ timeout: 15000 });
    const text = await fbq(page, '.modal .vrdlg').textContent();
    if (before) await before();
    await fbq(page, '.modal [data-act="ver-restore-go"]').click();
    await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
    return text;
  };
  await setMode(page, 'full');
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  let picks = null;
  const dlg = await makeActive(vid, async () => { picks = await el(page, (b, k) => { const sel = b._$.modal.querySelector(`select.vextra[data-k="${k}"]`); return sel ? { values: [...sel.options].map((o) => o.value), picked: sel.value } : null; }, ADDED); });
  check('Make active lists what changes: configs and settings back, what is set up in YAML and stays, what was added since', /get their saved configs or settings back/.test(dlg) && /set up in YAML/.test(dlg) && /Garage: added later/.test(dlg), dlg.slice(0, 400));
  check('0.38.0 ... for a piece the version doesn\'t have: park it (picked first), take it out of the function, or delete it', !!picks && JSON.stringify(picks.values) === '["park","leave","delete"]' && picks.picked === 'park', picks);
  // (an automatic save's number is the function's own and never used twice: another suite on this Home Assistant
  // may have used some already)
  const autoN = Number((dlg.match(/it is saved first, as "Auto-save (\d+)"/) || [])[1] || 0), AUTO = `Auto-save ${autoN}, before "Original"`;
  check('0.38.0 ... and what\'s there now, which is no saved version, is saved first by itself, the dialog says under which name', autoN >= 1, dlg.slice(-500));
  const after = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  check('made active: the automation\'s config is back', after.alias === original.alias, after.alias);
  const h2 = (await ws(page, { type: 'input_boolean/list' })).find((x) => x.id === helper.id);
  check('... and the helper\'s settings', h2 && h2.name === 'Garage test switch', h2);
  await until(async () => (await stateOf(ADDED)) === 'off' || null, 10000).catch(() => null);
  const parked = (await ws(page, { type: 'functions_board/parked', label })).parked, reg1 = await regOf(ADDED);
  check('0.38.0 ... what the version doesn\'t have is parked: turned off, out of the function, under the function\'s parking label, and not deleted',
    (await stateOf(ADDED)) === 'off' && parked.length === 1 && parked[0].entity_id === ADDED && !!reg1 && !reg1.labels.includes(label) && reg1.labels.includes(parked[0].parking) && !!(await there('fbver1')), { parked, labels: reg1 && reg1.labels });
  const plab = (await ws(page, { type: 'config/label_registry/list' })).find((l) => parked[0] && l.label_id === parked[0].parking);
  check('0.38.0 ... the parking label is the function\'s own, named for it', !!plab && / \(parked\)$/.test(plab.name), plab);
  await until(async () => (await vlist(page)).length === 2 || null, 10000);
  await until(async () => ((await vlist(page)).find((x) => x.id === vid) || {}).on || null, 10000).catch(() => null);
  L = await vlist(page);
  const autoRow = L.find((x) => x.name === AUTO);
  check('0.38.0 ... what was there before is kept as an automatic save, numbered and named for the version it was saved before', !!autoRow, L);
  check('0.11.3 ... and Original is the active one', L.find((x) => x.id === vid).on, L);
  check('0.38.0 the parked piece is listed with the version that has it (the automatic save), and as not running', parked[0].versions.length === 1 && parked[0].versions[0].id === (autoRow || {}).id && parked[0].running === false, parked);
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._openProblems());
  const prow = await until(() => el(page, (b) => { const r = b._$.drawer.querySelector('.ppark .pkrow'); return r ? r.textContent : null; }), 10000).catch(() => null);
  check('0.38.0 ... and the function\'s Problems shows it under Parked, with the version that has it', /Garage: added later/.test(prow || '') && (prow || '').includes(AUTO), prow);

  // going back: the automatic save has the piece, so it comes out of parking, on again, and the edits are back
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 10000 });
  const dlg2 = await makeActive(autoRow.id);
  check('0.38.0 going back to the automatic save: the dialog says the parked piece comes back into the function, and that what\'s there now is a saved version already',
    /1 comes out of parking, back into the function/.test(dlg2) && /already saved as "Original"/.test(dlg2), dlg2.slice(0, 600));
  await until(async () => (await stateOf(ADDED)) === 'on' || null, 10000).catch(() => null);
  const reg2 = await regOf(ADDED), back1 = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  check('0.38.0 ... and it does: back in the function (its label again, the parking label off), on as that version has it, the edits back',
    !!reg2 && reg2.labels.includes(label) && !reg2.labels.includes(parked[0].parking) && (await stateOf(ADDED)) === 'on' && back1.alias === 'Garage: left open (edited)'
    && ((await ws(page, { type: 'input_boolean/list' })).find((x) => x.id === helper.id) || {}).name === 'Garage test switch 2', { labels: reg2 && reg2.labels, alias: back1.alias });
  await until(async () => ((await vlist(page)).find((x) => x.id === autoRow.id) || {}).on || null, 10000).catch(() => null);
  L = await vlist(page);
  check('0.8.1 ... the automatic save is the active one now, and going back and forth piles up no copies', L.length === 2 && L.find((x) => x.id === autoRow.id).on, L);

  // Original again, this time deleting what it doesn't have: deleted from Home Assistant, with a copy kept to make it
  // again from
  await makeActive(vid, () => fbq(page, `.modal select.vextra[data-k="${ADDED}"]`).selectOption('delete'));
  await until(async () => !(await there('fbver1')) || null, 10000).catch(() => null);
  let kept = (await ws(page, { type: 'functions_board/kept' })).kept;
  check('0.38.0 Delete, chosen for a piece the version doesn\'t have: it is deleted from Home Assistant, and the integration keeps a copy of it first',
    !(await there('fbver1')) && !(await regOf(ADDED)) && kept.length === 1 && kept[0].entity_id === ADDED && kept[0].cause === 'version', kept);
  check('0.8.1 ... what\'s there was a saved version, so no other copy is saved', (await vlist(page)).length === 2, await vlist(page));
  const again = await el(page, (b, id) => b._w.engine('functions_board/kept_restore', { kept_id: id }), kept[0].id);
  const madeAgain = await until(() => there('fbver1'), 10000).catch(() => null);
  await until(async () => (await regOf(ADDED)) || null, 10000).catch(() => null);
  const reg3 = await regOf(ADDED);
  kept = (await ws(page, { type: 'functions_board/kept' })).kept;
  check('0.38.0 ... made again from its copy: the same automation under the same ID and entity ID, in the function as it was, and the copy is let go',
    !!again && again.ok === true && !!madeAgain && madeAgain.alias === 'Garage: added later' && !!reg3 && reg3.labels.includes(label) && kept.length === 0, { again, reg: reg3 && reg3.labels, kept });

  // a version whose steps use a device that is gone by the time it is made active: an MQTT device, discovered, used
  // by a step, then taken away again (its discovery message cleared)
  const DISC = 'homeassistant/switch/fbtest_old_opener/relay/config';
  await svc(page, 'mqtt', 'publish', { topic: DISC, retain: true, payload: JSON.stringify({ name: 'Relay', unique_id: 'fbtest_old_opener_relay', command_topic: 'fbtest/old_opener/set', device: { identifiers: ['fbtest_old_opener'], name: 'Old garage opener', model: 'GD-1', manufacturer: 'Acme' } }) });
  const oldDev = await until(async () => (await ws(page, { type: 'config/device_registry/list' })).find((d) => d.name === 'Old garage opener') || null, 15000);
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { actions: [].concat(original.actions || [], [{ action: 'switch.turn_on', target: { device_id: oldDev.id } }]) }));
  await page.waitForTimeout(1500);
  const dv = await ws(page, { type: 'functions_board/version_save', label, name: 'With an old opener', desc: '' });
  const dsnap = (await ws(page, { type: 'functions_board/version_get', label, version_id: dv.id })).snapshot;
  check('0.38.0 a version keeps the devices its steps use, as the integration read them', !!dsnap.devices[oldDev.id] && dsnap.devices[oldDev.id].name === 'Old garage opener' && dsnap.devices[oldDev.id].manufacturer === 'Acme', dsnap.devices);
  await svc(page, 'mqtt', 'publish', { topic: DISC, retain: true, payload: '' });
  await until(async () => !(await ws(page, { type: 'config/device_registry/list' })).some((d) => d.id === oldDev.id) || null, 15000);
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { alias: 'Garage: left open (edited again)' }));
  await page.waitForTimeout(1500);
  const realDev = (await ws(page, { type: 'config/device_registry/list' })).find((d) => d.name);
  let dd = null;
  await makeActive(dv.id, async () => {
    dd = await el(page, (b) => ({ text: b._$.modal.textContent, pickers: b._$.modal.querySelectorAll('.vdevpick ha-selector, .vdevpick select').length }));
    await el(page, (b, [o, n]) => { b._verPending.devmap[o] = n; }, [oldDev.id, realDev.id]);
  });
  check('a device its steps use that\'s gone: named, with Home Assistant\'s device picker to choose what replaced it', /Old garage opener/.test(dd.text) && /Acme GD-1/.test(dd.text) && dd.pickers === 1, { pickers: dd.pickers, text: dd.text.slice(0, 300) });
  const after2 = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  check('the replaced device\'s step now names the device picked', JSON.stringify(after2.actions).includes(realDev.id) && !JSON.stringify(after2.actions).includes(oldDev.id), after2.actions);
  L = await vlist(page);
  check('0.38.0 ... and what was there (edited again, no saved version) was saved first, as the next automatic save', L.some((x) => x.name === `Auto-save ${autoN + 1}, before "With an old opener"`), L);

  // 0.9.1: what was deleted since the version was saved is made again when it's made active (a mutant in
  // tests/mutants.json found this unchecked)
  await api(page, 'DELETE', `config/automation/config/${LEFT_ID}`);
  await until(async () => (await api(page, 'GET', `config/automation/config/${LEFT_ID}`).then(() => null, () => true)), 10000);
  await makeActive(vid);
  const made = await until(async () => (await api(page, 'GET', `config/automation/config/${LEFT_ID}`).then((c) => c, () => null)), 10000);
  check('0.9.1 an automation deleted since the version was saved is made again by restoring it', !!made && made.alias === original.alias, made);
  const regLeft = await until(() => regOf(LEFT), 10000).catch(() => null);
  check('0.38.0 ... under its entity ID, in the function', !!regLeft && regLeft.labels.includes(label), regLeft && regLeft.labels);

  // rename and delete
  // (0.37.0rc3) rename, download and delete are under the row's menu
  await fbq(page, `.drawer [data-act="ver-more"][data-id="${dv.id}"]`).click();
  await fbq(page, '.menu [data-act="ver-edit"]').click();
  await fbq(page, '.modal input[name="vname"]').fill('Old opener');
  await fbq(page, '.modal [data-act="ver-edit-save"]').click();
  await until(async () => (await vlist(page)).some((x) => x.name === 'Old opener') || null, 8000);
  await fbq(page, `.drawer [data-act="ver-more"][data-id="${dv.id}"]`).click();
  await fbq(page, '.menu [data-act="ver-del"]').click();
  await fbq(page, '.modal [data-act="ver-del-go"]').click();
  await until(async () => !(await vlist(page)).some((x) => x.id === dv.id) || null, 8000);
  check('a version can be renamed and deleted', true);

  // put the test home back
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, original);
  await ws(page, { type: 'input_boolean/delete', input_boolean_id: helper.id }).catch(() => {});
  await api(page, 'DELETE', 'config/automation/config/fbver1').catch(() => {});
  await ws(page, { type: 'functions_board/version_delete', label });
  for (const k of (await ws(page, { type: 'functions_board/kept' })).kept) await ws(page, { type: 'functions_board/kept_drop', kept_id: k.id }).catch(() => {});
  // (the function's parking label is Home Assistant's: taken away again, so the next suite starts without it)
  await ws(page, { type: 'config/label_registry/delete', label_id: parked[0].parking }).catch(() => {});
  await setMode(page, 'organise');
  check('no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});
// 0.11.3 (found on a real home): save a good version, break the function and save that as a throwaway, then go back
// to the good one. The good one becomes active, and the throwaway is still there as it was saved.
test('0.11.3 going back to a good version', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1500, height: 900 } });
  page.allowFail = [/^(automation|script)\/config$/];
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);
  await importAll(page);
  await page.goto(BASE + '/functions');
  await fbq(page, '.page .hcard, .nodes .node').first().waitFor({ timeout: 20000 });
  await openFn(page, /garage/i);
  await setMode(page, 'full');
  const label = await el(page, (b) => b._data.ui.current);
  const original = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow.cur').waitFor({ timeout: 10000 });
  const saveAs = async (name) => {
    const n = (await vlist(page)).length;
    await fbq(page, '.drawer [data-act="ver-new"]').click();
    await fbq(page, '.modal input[name="vname"]').fill(name);
    await fbq(page, '.modal [data-act="ver-save"]').click();
    await until(async () => (await vlist(page)).length === n + 1 || null, 10000);
  };
  await saveAs('Good');
  // break it: the automation's actions gone, as a person might while trying something
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { alias: 'Garage: left open (broken)', actions: [] }));
  await page.waitForTimeout(1500);
  await el(page, (b) => b._renderVersions());
  await saveAs('Throwaway');
  let L = await vlist(page);
  const good = L.find((x) => x.name === 'Good'), bad = L.find((x) => x.name === 'Throwaway');
  check('0.11.3 the throwaway is saved and active, the good one isn\'t', bad.on && !good.on, L);
  // back to the good one
  await fbq(page, `.drawer [data-act="ver-restore"][data-id="${good.id}"]`).click();
  await fbq(page, '.modal [data-act="ver-restore-go"]').waitFor({ timeout: 15000 });
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
  const after = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  check('0.11.3 the function is the good version again', after.alias === original.alias && (after.actions || []).length === (original.actions || []).length, after);
  await page.waitForTimeout(1500);
  await el(page, (b) => b._renderVersions());
  L = await until(async () => { const l = await vlist(page); return l.find((x) => x.name === 'Good' && x.on) ? l : null; }, 10000) || await vlist(page);
  check('0.11.3 ... and it\'s the active one', L.find((x) => x.name === 'Good').on && !L.find((x) => x.name === 'Throwaway').on, L);
  const kept = (await ws(page, { type: 'functions_board/version_get', label, version_id: bad.id })).snapshot.items[LEFT].cfg;
  check('0.11.3 ... and the throwaway is still there as it was saved', L.some((x) => x.id === bad.id) && kept.alias === 'Garage: left open (broken)' && (kept.actions || []).length === 0, kept);
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, original);
  await ws(page, { type: 'functions_board/version_delete', label });
  await setMode(page, 'organise');
  check('no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.38.0rc13) the test home's motion light is made from Home Assistant's own blueprint: a version of it, made active, leaves
// it made from that blueprint, with the inputs the version has; and Home health doesn't call that blueprint unused
test('0.38.0rc13 a version of a blueprint automation', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1500, height: 900 } });
  page.allowFail = [/^(automation|script)\/config$/];
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);
  await importAll(page);
  await page.goto(BASE + '/functions');
  await fbq(page, '.page .hcard, .nodes .node').first().waitFor({ timeout: 20000 });
  await openFn(page, /garage/i);
  const label = await el(page, (b) => b._data.ui.current), BP = 'automation.backyard_motion_light', path = 'config/automation/config/4001';
  await setMode(page, 'full');
  await ws(page, { type: 'config/entity_registry/update', entity_id: BP, labels: [label] });
  const original = await api(page, 'GET', path);
  const inOrder = (x) => JSON.stringify([x.use_blueprint.path, Object.entries(x.use_blueprint.input).sort()]), sameBp = (c) => !!c.use_blueprint && inOrder(c) === inOrder(original);
  const v = await ws(page, { type: 'functions_board/version_save', label, name: 'Blueprint', desc: '' });
  const kept = (await ws(page, { type: 'functions_board/version_get', label, version_id: v.id })).snapshot.items[BP].cfg;
  check('0.38.0rc13 real HA: the version keeps the blueprint and its inputs', sameBp(kept) && !kept.triggers, kept);
  await api(page, 'POST', path, Object.assign({}, original, { use_blueprint: Object.assign({}, original.use_blueprint, { input: Object.assign({}, original.use_blueprint.input, { no_motion_wait: 30 }) }) }));
  await until(async () => { const c = await ws(page, { type: 'automation/config', entity_id: BP }); return JSON.stringify(c.config).includes('"delay":30') || null; }, 10000);
  await svc(page, 'functions_board', 'make_version_active', { function: label, version: v.id });
  const back = await api(page, 'GET', path);
  check('0.38.0rc13 real HA: made active, it is still made from its blueprint, with the inputs the version has', sameBp(back) && !back.triggers && !back.actions, back);
  await el(page, (b) => b._showPage({ page: 'health', parts: ['unused'] }));
  const orph = await until(() => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="orph"]'); return x && !/Looking/.test(x.textContent) ? x.textContent : null; }), 30000).catch(() => null);
  check('0.38.0rc13 real HA: Home health doesn\'t call the blueprint it is made from unused', orph != null && !/Motion-activated Light/.test(orph), orph);
  await api(page, 'POST', path, original);
  await ws(page, { type: 'functions_board/version_delete', label });
  await setMode(page, 'organise');
  check('0.38.0rc13 real HA, a blueprint automation: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});
test.afterAll(() => done());
