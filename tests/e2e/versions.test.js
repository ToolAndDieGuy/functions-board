// Versions (0.8.0) on the test Home Assistant's garage: save a version, change things, see the difference in a
// version's tab, try it in the sandbox, restore it (Full manager) with what was added since turned off or deleted,
// and a replaced device offered a replacement.  node tests/e2e/versions.test.js
const { chromium, BASE, session, ws, svc, fbq, board, ready, until, suite, openFn, reset, importAll } = require('./lib');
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
  check('organise only: Restore is offered only in Full manager', !L[0].restore);

  // change things in Home Assistant: an automation's config, the helper's name, and a new automation in the function
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { alias: 'Garage: left open (edited)' }));
  await ws(page, { type: 'input_boolean/update', input_boolean_id: helper.id, name: 'Garage test switch 2', icon: 'mdi:toggle-switch' });
  await api(page, 'POST', 'config/automation/config/fbver1', { alias: 'Garage: added later', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door' }], actions: [{ action: 'timer.cancel', target: { entity_id: 'timer.garage_open' } }] });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.garage_added_later']) || null, 10000);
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

  // restore (Full manager): what was added since is turned off this time
  await setMode(page, 'full');
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await until(async () => (await vlist(page)).some((x) => x.id === vid && x.restore) || null, 10000);
  await fbq(page, `.drawer [data-act="ver-restore"][data-id="${vid}"]`).click();
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const dlg = await fbq(page, '.modal .vrdlg').textContent();
  check('Restore lists what changes: configs and settings back, YAML ones that can\'t, what was added since', /get their saved configs or settings back/.test(dlg) && /defined in YAML/.test(dlg) && /Garage: added later/.test(dlg), dlg.slice(0, 400));
  const extraOpts = await el(page, (b) => { const s = b._$.modal.querySelector('select.vextra[data-k="automation.garage_added_later"]'); return s ? [...s.options].map((o) => o.value) : []; });
  check('... and offers turning off, removing from function (leaving on), or deleting per added item', JSON.stringify(extraOpts) === '["off","leave","delete"]', extraOpts);
  const bk = await el(page, (b) => { const c = b._$.modal.querySelector('input[name="vbackup"]'); return { there: !!c, ticked: !!c && c.checked, label: c ? c.parentNode.textContent : '', hint: c ? c.parentNode.nextElementSibling.textContent : '' }; });
  check('0.11.3 saving what\'s there now first is ticked when it isn\'t saved anywhere (it can be unticked)', bk.there && bk.ticked && /Before making … active/.test(bk.label), bk);
  check('0.8.1 ... and the dialog says what\'s there now isn\'t saved anywhere (it was edited since)', /isn.t saved as a version/.test(bk.hint), bk.hint);
  await fbq(page, '.modal input[name="vbackup"]').check();
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
  const after = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  check('restored: the automation\'s config is back', after.alias === original.alias, after.alias);
  const h2 = (await ws(page, { type: 'input_boolean/list' })).find((x) => x.id === helper.id);
  check('... and the helper\'s settings', h2 && h2.name === 'Garage test switch', h2);
  const off = await until(() => page.evaluate(() => (document.querySelector('home-assistant').hass.states['automation.garage_added_later'] || {}).state === 'off' || null), 10000);
  check('... what was added since is turned off, not deleted', !!off);
  await until(async () => (await vlist(page)).length === 2 || null, 10000);
  // (Original is marked active once what was put back reads back so, a few seconds after the dialog closes)
  await until(async () => ((await vlist(page)).find((x) => x.id === vid) || {}).on || null, 10000).catch(() => null);
  L = await vlist(page);
  check('... with the box ticked, what was there before is saved first', L.some((x) => /Before making "Original" active/.test(x.name)), L);
  check('0.11.3 ... and Original is the active one, though what was added since is only turned off', L.find((x) => x.id === vid).on, L);

  // again, deleting what was added since; and a version whose steps use a device that's gone
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { alias: 'Garage: left open (edited again)' }));
  const ghostDev = 'f'.repeat(32), withDev = JSON.parse(JSON.stringify(snap));
  withDev.items[LEFT].cfg.actions = [].concat(withDev.items[LEFT].cfg.actions || [], [{ device_id: ghostDev, domain: 'cover', entity_id: 'cover.garage_door', type: 'close' }]);
  withDev.devices = { [ghostDev]: { name: 'Old garage opener', model: 'GD-1', manufacturer: 'Acme' } };
  const dv = await ws(page, { type: 'functions_board/version_save', label, name: 'With an old opener', snapshot: withDev });
  await el(page, (b) => b._renderVersions());
  await until(async () => (await vlist(page)).some((x) => x.id === dv.id) || null, 10000);
  await fbq(page, `.drawer [data-act="ver-restore"][data-id="${dv.id}"]`).click();
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const dd = await el(page, (b) => ({ text: b._$.modal.textContent, pickers: b._$.modal.querySelectorAll('.vdevpick ha-selector, .vdevpick select').length }));
  check('a device its steps use that\'s gone: named, with Home Assistant\'s device picker to choose what replaced it', /Old garage opener/.test(dd.text) && /Acme GD-1/.test(dd.text) && dd.pickers === 1, dd);
  // pick a real device as the replacement: the restored step points at it
  const realDev = (await ws(page, { type: 'config/device_registry/list' })).find((d) => d.name);
  await el(page, (b, [o, n]) => { b._verPending.devmap[o] = n; }, [ghostDev, realDev.id]);
  await fbq(page, '.modal select.vextra[data-k="automation.garage_added_later"]').selectOption('delete');
  // what's there now (edited again) isn't saved anywhere, so saving it first is ticked; unticked, nothing is saved
  await fbq(page, '.modal input[name="vbackup"]').uncheck();
  const n0 = (await vlist(page)).length;
  // 0.16.2: deleting with nothing to undo to is refused, saying why; turned off instead, it goes ahead
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(async () => /can only be undone/.test(await el(page, (b) => (b._$.modal.querySelector('.aval') || {}).textContent || '')) || null, 8000).catch(() => null);
  const stillThere = await api(page, 'GET', 'config/automation/config/fbver1').then(() => true, () => false);
  check('0.16.2 deleting what was added since, with nothing saved to undo to, is refused and deletes nothing', stillThere);
  await fbq(page, '.modal select.vextra[data-k="automation.garage_added_later"]').selectOption('off');
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
  await el(page, (b) => b._renderVersions());
  await page.waitForTimeout(1500);
  check('0.8.1 with the box unticked, making a version active saves no extra copy', (await vlist(page)).length === n0, await vlist(page));
  const after2 = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);
  check('the replaced device\'s step now names the device picked', JSON.stringify(after2.actions).includes(realDev.id) && !JSON.stringify(after2.actions).includes(ghostDev), after2.actions);
  const kept = await api(page, 'GET', 'config/automation/config/fbver1').then(() => true, () => false);
  check('... and what was added since is only turned off, as chosen then', kept);

  // toggling back: restoring "Original" again makes the function exactly that version, and it's marked active
  await el(page, (b) => b._renderVersions());
  await until(async () => (await vlist(page)).some((x) => x.id === vid && x.restore) || null, 10000);
  await fbq(page, `.drawer [data-act="ver-restore"][data-id="${vid}"]`).click();
  await fbq(page, '.modal [data-act="ver-restore-go"]').waitFor({ timeout: 15000 });
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
  await el(page, (b) => b._renderVersions());
  const back = await until(async () => ((await vlist(page)).find((x) => x.id === vid) || {}).on || null, 15000);
  check('switching back to a version: once the function is exactly it again, it\'s the active one', !!back, await vlist(page));
  check('0.8.1 ... and switching back and forth piles up no copies', (await vlist(page)).length === n0, await vlist(page));
  // what's there now is a saved version: the dialog says so (no backup needed)
  const bef = (await vlist(page)).find((x) => /Before making/.test(x.name));
  await fbq(page, `.drawer [data-act="ver-restore"][data-id="${bef.id}"]`).click();
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const hint2 = await fbq(page, '.modal .vrdlg').textContent();
  check('0.8.1 when what\'s there now is already a saved version, the dialog names it', /already saved as "Original"/.test(hint2), hint2);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();

  // 0.9.1: what was deleted since the version was saved is made again when it's restored (a mutant in
  // tests/mutants.json found this unchecked)
  await api(page, 'DELETE', `config/automation/config/${LEFT_ID}`);
  await until(async () => (await api(page, 'GET', `config/automation/config/${LEFT_ID}`).then(() => null, () => true)), 10000);
  // (0.10.0: no wait here for the board to reload its registries: the restore plan asks for them when it's made)
  await el(page, (b) => b._renderVersions());
  await until(async () => (await vlist(page)).some((x) => x.id === vid && x.restore) || null, 10000);
  await fbq(page, `.drawer [data-act="ver-restore"][data-id="${vid}"]`).click();
  await fbq(page, '.modal [data-act="ver-restore-go"]').waitFor({ timeout: 15000 });
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
  const made = await until(async () => (await api(page, 'GET', `config/automation/config/${LEFT_ID}`).then((c) => c, () => null)), 10000);
  check('0.9.1 an automation deleted since the version was saved is made again by restoring it', !!made && made.alias === original.alias, made);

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
test.afterAll(() => done());
