// One check per fixed bug and per new board behaviour, on the real test Home Assistant.
// Run apitest.py first (tokens). node regress.test.js [filter]   (filter: run only cases whose name matches)
const path = require('path');
const { chromium, BASE, SHOTS, session, ws, svc, states, ready, fbq, board, barAct, barItem, panelFor, until, suite, reset, importAll, openFn, sleep } = require('./lib');
const { test: pwTest } = require('./fixtures');
const test = (name, fn) => (only && !only.test(name) ? pwTest.skip(name, () => {}) : pwTest(name, fn));
const { check, done } = suite('regress');
// FB_ONLY=<pattern> runs only the parts whose names match (Playwright's --grep picks whole tests)
const only = process.env.FB_ONLY ? new RegExp(process.env.FB_ONLY, 'i') : null;
const { routeCheck } = require('./routecheck');
const { hopCheck } = require('./hopcheck');
const GARAGE = ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer'];

// a fresh owner board with every detected group imported; returns { ctx, page }
async function imported(browser, opts) {
  const s = await session(browser, 'owner', opts);
  await s.page.goto(BASE + '/');
  await ready(s.page);
  await reset(s.page);
  await importAll(s.page);
  return s;
}
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
// (0.37.0) on the real Home Assistant the studio's pickers and editors are Home Assistant's own elements: a test that
// isn't about them answers through the board, as their value-changed does
const pickOne = (page, id) => el(page, (b, v) => b._twChange({ name: 'tw_pick_one', value: v }), id);
const typeTpl = (page, name, text) => el(page, (b, [n, t]) => b._twChange({ name: n, value: t }), [name, text]);
// Replace looks by itself once both are picked (0.21.0: no Preview button): wait until it has
const repScanned = (page) => until(() => board(page).evaluate((b) => (b._rep && b._rep.plan && !b._rep.scanning) || null), 15000);
const store = async (page) => (await ws(page, { type: 'functions_board/get' })).data;
const regEntry = (page, id) => ws(page, { type: 'config/entity_registry/get', entity_id: id });
// the registry entry once the entity exists (asking for a missing one would count as a websocket error)
const regWhenThere = async (page, id) => ((await page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], id)) ? regEntry(page, id).catch(() => null) : null);
const hasLabel = async (page, id, label) => { const r = await regWhenThere(page, id); return !!r && (r.labels || []).includes(label); };
const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b).catch((e) => { throw new Error(m + ' ' + p + ': ' + JSON.stringify(e)); }), [method, p, body]);


test('1.2 leaving the page on a phone stops the board', async ({ browser }) => {
  // its own function to look at (it used to rely on the case before it leaving one open)
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await page.waitForTimeout(1500);
  const before = await el(page, (b) => {
    window.__fb = b; window.__fitsDetached = 0;
    const P = Object.getPrototypeOf(b), orig = P._fit;
    P._fit = function () { if (!this.isConnected) window.__fitsDetached++; return orig.apply(this, arguments); };
    return b._compact;
  });
  await page.evaluate(() => { history.pushState(null, '', '/config/info'); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } })); });
  await page.waitForTimeout(5000);
  const r = await page.evaluate(() => ({ connected: window.__fb.isConnected, compact: window.__fb._compact, detached: window.__fitsDetached }));
  check('1.2 no fit() calls on the detached board', !r.connected && r.detached === 0, r);
  check('1.2 compact mode unchanged after leaving', r.compact === before, r);
  await ctx.close();
});

test('3.1 import skips a piece without a unique ID and still finishes', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner');
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);
  await svc(page, 'automation', 'reload');
  await page.goto(BASE + '/functions');
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const g = await el(page, (b) => { const c = b._mgr.cands.find((x) => x.members.includes('automation.garage_restart_timer_when_reopened')); return c && { name: c.name, i: b._mgr.cands.indexOf(c), kept: c.keep.has('automation.garage_restart_timer_when_reopened'), n: c.members.length }; });
  check('3.1 the id-less automation is in the Garage group but not ticked', g && !g.kept, g);
  if (g) {
    await fbq(page, `.page [data-act="mgr-expand"][data-ci="${g.i}"]`).click();
    const row = await fbq(page, '.page .mrow.nolab').first().innerText().catch(() => '');
    check('3.1 the row says why it cannot be added', /no unique ID/.test(row), row);
  }
  await fbq(page, '.page [data-act="mgr-selall"]').click();
  await fbq(page, '.page [data-act="mgr-import-sel"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.length >= 3), 15000);
  await page.waitForTimeout(500);
  const toast = await fbq(page, '.toast').innerText().catch(() => '');
  const fns = await el(page, (b) => b._data.functions.map((l) => b._fnName(l)));
  check('3.1 every group is on the board', fns.some((n) => /garage/i.test(n)) && fns.length >= 3, fns);
  check('3.1 one toast, no failure', /Imported/.test(toast) && !/Could not|failed/.test(toast), toast);
  const lab = (await ws(page, { type: 'config/label_registry/list' })).find((l) => /garage/i.test(l.name));
  const ents = await ws(page, { type: 'config/entity_registry/list' });
  check('3.1 the labellable garage pieces carry the label', ents.filter((e) => (e.labels || []).includes(lab.label_id)).length === g.n - 1, ents.filter((e) => (e.labels || []).includes(lab.label_id)).map((e) => e.entity_id));
  check('3.1 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('1.7 a running script keeps its box layout', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await svc(page, 'script', 'reload');
  await until(async () => (await ws(page, { type: 'config/entity_registry/get', entity_id: 'script.slow_demo' }).catch(() => null)), 8000);
  const lid = await openFn(page, /garage/i);
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'script.slow_demo', labels: [lid] });
  await until(() => el(page, (b) => b._model && b._model.nodes.has('script.slow_demo')), 8000);
  await page.waitForTimeout(500);
  await svc(page, 'script', 'turn_on', {}, { entity_id: 'script.slow_demo' });
  await until(() => el(page, (b) => { const n = b.shadowRoot.querySelector('.node[data-key="script.slow_demo"]'); return n && n.classList.contains('running'); }), 6000);
  const r = await el(page, (b) => { const n = b.shadowRoot.querySelector('.node[data-key="script.slow_demo"]'); const cs = getComputedStyle(n); return { cls: n.className, display: cs.display, w: n.getBoundingClientRect().width / b._view.k, bg: cs.backgroundColor }; });
  check('1.7 box marked running', /\brunning\b/.test(r.cls) && !/\brun\b/.test(r.cls), r.cls);
  check('1.7 box stays a flex box of its own width with a background', r.display === 'flex' && Math.abs(r.w - 240) < 2 && r.bg !== 'rgba(0, 0, 0, 0)', r);
  await page.screenshot({ path: path.join(SHOTS, 'r-running.png') });
  await svc(page, 'script', 'turn_off', {}, { entity_id: 'script.slow_demo' });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'script.slow_demo', labels: [] });
  await ctx.close();
});

test('1.8 Existing adds to the function on screen', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const a = await openFn(page, /filter/i);
  await el(page, (b) => b._openManager('detect'));     // the manager opened on function A...
  await page.waitForTimeout(800);
  await el(page, (b) => b._pageToBoard());
  const b = await openFn(page, /garage/i);                           // ...then the user moves to B
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="add-existing"]').click();
  await fbq(page, '.page .search').fill('vacation');
  await page.waitForTimeout(400);
  await fbq(page, '.page [data-pick="input_boolean.vacation_mode"]').check();
  const btn = await fbq(page, '.page [data-act="mgr-pick-add"]').innerText();
  check('1.8 the Add button names the target function', /Add 1 item to Garage/i.test(btn), btn);
  await fbq(page, '.page [data-act="mgr-pick-add"]').click();
  await page.waitForTimeout(1500);
  const e = await regEntry(page, 'input_boolean.vacation_mode');
  check('1.8 the item gets B\'s label, not A\'s', e.labels.includes(b) && !e.labels.includes(a), e.labels);
  check('1.8 B stays open', (await el(page, (x) => x._data.ui.current)) === b);
  await fbq(page, '[data-act="undo"]').click();
  await page.waitForTimeout(1200);
  check('1.8 Undo takes the label off again', !(await regEntry(page, 'input_boolean.vacation_mode')).labels.includes(b));
  check('1.8 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('1.9 an item made in the drawer keeps its label after the editor saves', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await el(page, (b) => b._create('automation'));
  const id = 'fbtest' + Date.now();
  await api(page, 'POST', 'config/automation/config/' + id, { alias: 'Garage: test capture', triggers: [{ trigger: 'state', entity_id: 'input_boolean.garage_auto_close', to: 'on' }], actions: [{ action: 'persistent_notification.create', data: { message: 'x' } }] });
  const ent = 'automation.garage_test_capture';
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], ent), 8000);
  await until(async () => ((await regEntry(page, ent)).labels || []).includes(lid), 8000);
  // what Home Assistant's editor does right after saving a new automation: write the save dialog's fields
  await ws(page, { type: 'config/entity_registry/update', entity_id: ent, labels: [], categories: { automation: null }, area_id: null });
  await page.waitForTimeout(2500);
  const e = await regEntry(page, ent);
  check('1.9 label put back after the save dialog wiped it', (e.labels || []).includes(lid), e.labels);
  const L = (await store(page)).layouts[lid] || {};
  check('1.9 category put back when the dialog left it empty', !L.categories || !L.categories.automation || (e.categories || {}).automation === L.categories.automation, [e.categories, L.categories]);
  await until(() => el(page, (b, k) => b._model && b._model.nodes.has(k), ent), 6000);
  check('1.9 new box on the board', await el(page, (b, k) => b._model.nodes.has(k), ent));
  await fbq(page, '.drawer [data-act="close"]').click();
  await api(page, 'DELETE', 'config/automation/config/' + id);
  check('1.9 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('1.10 saving an automation redraws its arrows', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const id = '2003', ent = 'automation.garage_closed_stop_timer';
  const orig = await api(page, 'GET', 'config/automation/config/' + id);
  const has = () => el(page, (b, k) => b._model.edges.some((e) => e.from === k && e.to === 'input_boolean.garage_auto_close'), ent);
  check('1.10 no arrow to start with', !(await has()));
  const cfg = JSON.parse(JSON.stringify(orig));
  cfg.actions = cfg.actions.concat([{ action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.garage_auto_close' } }]);
  const t0 = Date.now();
  await api(page, 'POST', 'config/automation/config/' + id, cfg);
  const ok = await until(has, 4000, 100);
  check('1.10 new arrow appears without reloading the page', ok, Date.now() - t0 + ' ms');
  check('1.10 within 2 seconds', ok && Date.now() - t0 < 2500, Date.now() - t0 + ' ms');
  await api(page, 'POST', 'config/automation/config/' + id, orig);
  check('1.10 arrow goes when the change is undone', await until(async () => !(await has()), 4000));
  check('1.10 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('1.11 hiding is not deleting, and the name check brings it back', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const L0 = (await store(page)).layouts[lid];
  await ws(page, { type: 'functions_board/set', data: Object.assign(await store(page), { layouts: Object.assign((await store(page)).layouts, { [lid]: Object.assign(L0 || {}, { nodes: { 'automation.garage_left_open': { x: 777, y: 55 } } }) }) }) });
  await page.reload();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 20000 });
  await openFn(page, /garage/i);
  await fbq(page, '.title [data-act="fn-menu"]').click();
  const hide = fbq(page, '.menu [data-act="fnm-hide"]');
  check('1.11 the menu says Hide from board, apart from Delete', /Hide from board/.test(await hide.innerText()) && (await fbq(page, '.menu [data-act="fnm-del"]').count()) === 1);
  await hide.click();
  await page.waitForTimeout(800);
  const fns = await el(page, (b) => b._data.functions);
  check('1.11 hidden from the list, label kept', !fns.includes(lid) && (await ws(page, { type: 'config/label_registry/list' })).some((l) => l.label_id === lid));
  await fbq(page, '.list [data-act="newfn"]').click();
  await fbq(page, '.modal input[name=name]').fill('garage');
  await fbq(page, '.modal [data-act="modal-save"]').click();
  await page.waitForTimeout(400);
  const clash = await fbq(page, '.modal .clash').innerText().catch(() => '');
  check('1.11 a taken name is explained', /already exists/.test(clash) && /Put it back/.test(clash), clash);
  await fbq(page, '.modal [data-act="fn-restore"]').click();
  await page.waitForTimeout(1500);
  const back = await el(page, (b) => ({ fns: b._data.functions, cur: b._data.ui.current, x: (b._model && b._model.nodes.get('automation.garage_left_open') || {}).x }));
  check('1.11 Put it back restores the function with its layout', back.fns.includes(lid) && back.cur === lid && back.x === 777, back);
  check('1.11 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});


test('8.1 Helper offers the types and opens the create dialog directly', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="new-helper"]').click();
  const items = await page.locator('functions-board .menu .mi').allInnerTexts();
  check('8.1 menu lists the helper types and Scene', ['Toggle', 'Number', 'Counter', 'Timer', 'Schedule', 'Scene'].every((t) => items.includes(t)), items);
  await fbq(page, '.menu [data-act="mk-more"]').click();
  await until(async () => (await page.locator('functions-board .menu .mi').count()) > 3, 6000);
  const more = await page.locator('functions-board .menu .mi').allInnerTexts();
  check('8.1 More lists helpers from integrations', more.some((t) => /Template/.test(t)) && more.some((t) => /Group/.test(t)), more.slice(0, 12));
  await fbq(page, '.menu [data-act="mk-back"]').click();
  await fbq(page, '.menu [data-domain="input_boolean"]').click();
  const src = await fbq(page, '.drawer iframe').getAttribute('src');
  check('8.1 Toggle opens /config/helpers/add?domain=input_boolean', /\/config\/helpers\/add\?domain=input_boolean$/.test(src), src);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(SHOTS, 'r-helper-toggle.png') });
  const dlg = await page.frameLocator('functions-board .drawer iframe').locator('dialog-helper-detail').count().catch(() => -1);
  check('8.1 the helper create dialog is open in the drawer', dlg > 0, dlg);
  await fbq(page, '.drawer [data-act="close"]').click();
  check('8.1 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});



test('8.2 delete an item, a function, and a function with its items; undo each', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // a helper made in the UI, used by an automation outside the function
  const h = await ws(page, { type: 'input_boolean/create', name: 'FB test toggle', icon: 'mdi:flask' });
  const hid = 'input_boolean.fb_test_toggle';
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], hid), 6000);
  await ws(page, { type: 'config/entity_registry/update', entity_id: hid, labels: [garage], area_id: 'kitchen' }).catch(() => ws(page, { type: 'config/entity_registry/update', entity_id: hid, labels: [garage] }));
  const aid = 'fbdel' + Date.now();
  await api(page, 'POST', 'config/automation/config/' + aid, { alias: 'FB uses the toggle', triggers: [{ trigger: 'state', entity_id: hid, to: 'on' }], actions: [] });
  await until(() => el(page, (b, k) => b._model && b._model.nodes.has(k), hid), 8000);
  await el(page, (b, k) => b._select(k), hid);
  await barAct(page, 'delete');
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const txt = await fbq(page, '.modal').innerText();
  check('8.2 a helper that automations use names them first', /These use it, and will refer to something that's gone:\s*Not in any function: FB uses the toggle \(automation\)/.test(txt), txt);
  check('8.2 says Undo brings it back', /Undo brings it back/.test(txt), txt);
  await fbq(page, '.modal [data-act="del-go"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await until(() => page.evaluate((k) => !document.querySelector('home-assistant').hass.states[k], hid), 6000);
  check('8.2 the helper is gone', !(await page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], hid)));
  await fbq(page, '[data-act="undo"]').click();
  await until(() => hasLabel(page, hid, garage), 10000);
  const back = await regWhenThere(page, hid);
  check('8.2 Undo brings the helper back with its label and icon', back && back.labels.includes(garage) && (await ws(page, { type: 'input_boolean/list' })).some((x) => x.name === 'FB test toggle' && x.icon === 'mdi:flask'), back);
  // (0.37.1, a sixth review: 11) on the real one, nobody changing it: Redo deletes it again without asking (what Undo
  // sent reads back as Home Assistant keeps it), and Undo brings it back again
  const redoBack = async (k, what) => {
    await fbq(page, '[data-act="redo"]').click();
    await until(() => page.evaluate((x) => !document.querySelector('home-assistant').hass.states[x] || null, k), 10000).catch(() => {});
    const gone2 = await page.evaluate((x) => !document.querySelector('home-assistant').hass.states[x], k);
    check(`0.37.1 a sixth review (11): on the real one, nobody changing ${what}, Redo deletes it again without asking`, gone2, await el(page, (b) => b._$.toast.textContent));
    await fbq(page, '[data-act="undo"]').click();
    await until(() => hasLabel(page, k, garage), 10000);
  };
  await redoBack(hid, 'the helper');

  // an automation in automations.yaml
  const aent = 'automation.fb_uses_the_toggle';
  await ws(page, { type: 'config/entity_registry/update', entity_id: aent, labels: [garage] });
  await until(() => el(page, (b, k) => b._model && b._model.nodes.has(k), aent), 8000);
  await el(page, (b, k) => b._select(k), aent);
  await barAct(page, 'delete');
  await fbq(page, '.modal [data-act="del-go"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await until(() => page.evaluate((k) => !document.querySelector('home-assistant').hass.states[k], aent), 6000);
  let gone = true; try { await api(page, 'GET', 'config/automation/config/' + aid); gone = false; } catch (e) { gone = true; }
  check('8.2 the automation is gone from automations.yaml', gone);
  await fbq(page, '[data-act="undo"]').click();
  await until(() => hasLabel(page, aent, garage), 10000);
  const cfg = await api(page, 'GET', 'config/automation/config/' + aid).catch(() => null);
  check('8.2 Undo writes the automation back, same id, same entity, labelled', cfg && cfg.alias === 'FB uses the toggle' && ((await regEntry(page, aent)).labels || []).includes(garage));
  await redoBack(aent, 'the automation');

  // delete the Morning function, items stay; undo
  const morning = await openFn(page, /morning/i);
  const mItems = (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => (e.labels || []).includes(morning)).map((e) => e.entity_id);
  await fbq(page, '.title [data-act="fn-menu"]').click();
  await fbq(page, '.menu [data-act="fnm-del"]').click();
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const t2 = await fbq(page, '.modal').innerText();
  check('8.2 Delete function says the items stay', /items themselves stay/.test(t2), t2);
  // 0.16.2: and it's Morning it would delete (a rebuild of Garage asked for during the Undo above opened Garage again)
  const delWhat = await el(page, (b) => b._pendingDelete && b._pendingDelete.label);
  check('8.2 the delete is for the function that was opened (Morning), not the one before it', delWhat === morning, { delWhat, morning });
  await fbq(page, '.modal [data-act="del-go"]').click();
  await until(async () => !(await ws(page, { type: 'config/label_registry/list' })).some((l) => l.label_id === morning), 6000);
  await until(() => el(page, (b, l) => !b._data.functions.includes(l), morning), 4000);
  const fns = await el(page, (b) => b._data.functions);
  const stillThere = await page.evaluate((ids) => ids.filter((k) => !document.querySelector('home-assistant').hass.states[k]), mItems);
  check('8.2 the label and the function are gone; the items still exist', !fns.includes(morning) && stillThere.length === 0, { fns, morning, missing: stillThere });
  await fbq(page, '[data-act="undo"]').click();
  await until(async () => (await ws(page, { type: 'config/label_registry/list' })).some((l) => /morning/i.test(l.name)), 8000);
  await page.waitForTimeout(1500);
  const nl = (await ws(page, { type: 'config/label_registry/list' })).find((l) => /morning/i.test(l.name));
  const relabelled = (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => (e.labels || []).includes(nl.label_id)).map((e) => e.entity_id).sort();
  check('8.2 Undo recreates the label, relabels the same items and puts it back on the board', JSON.stringify(relabelled) === JSON.stringify(mItems.sort()) && (await el(page, (b) => b._data.functions)).includes(nl.label_id), [mItems, relabelled]);

  // a temporary function with a UI helper and an automation: delete with its items; undo
  const tl = await ws(page, { type: 'config/label_registry/create', name: 'FB temp', icon: 'mdi:flask' });
  await ws(page, { type: 'input_number/create', name: 'FB temp level', min: 0, max: 10, step: 1, mode: 'slider' });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['input_number.fb_temp_level']), 6000);
  const tid = 'fbtemp' + Date.now();
  await api(page, 'POST', 'config/automation/config/' + tid, { alias: 'FB temp rule', triggers: [{ trigger: 'state', entity_id: 'input_number.fb_temp_level' }], actions: [] });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.fb_temp_rule']), 6000);
  for (const id of ['input_number.fb_temp_level', 'automation.fb_temp_rule', 'input_boolean.garage_auto_close']) {
    const r = await regEntry(page, id); await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: (r.labels || []).concat([tl.label_id]) });
  }
  await el(page, (b, l) => { b._data.functions.push(l); b._save(); return b._open(l); }, tl.label_id);
  await page.waitForTimeout(1500);
  await fbq(page, '.title [data-act="fn-menu"]').click();
  await fbq(page, '.menu [data-act="fnm-delall"]').click();
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const t3 = await fbq(page, '.modal').innerText();
  check("8.2 a YAML helper is listed but can't be deleted", /Garage auto-close[\s\S]*defined in YAML/.test(t3), t3);
  await fbq(page, '.modal [data-act="del-go"]').click();
  await until(() => page.evaluate(() => !document.querySelector('home-assistant').hass.states['automation.fb_temp_rule'] && !document.querySelector('home-assistant').hass.states['input_number.fb_temp_level']), 8000);
  const yamlLeft = await regEntry(page, 'input_boolean.garage_auto_close');
  check('8.2 function and its items deleted; the YAML helper stays, without the label', !(await page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.fb_temp_rule'])) && !(yamlLeft.labels || []).includes(tl.label_id) && (yamlLeft.labels || []).includes(garage), yamlLeft.labels);
  await fbq(page, '[data-act="undo"]').click();
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.fb_temp_rule'] && !!document.querySelector('home-assistant').hass.states['input_number.fb_temp_level']), 12000);
  await page.waitForTimeout(1500);
  const tl2 = (await ws(page, { type: 'config/label_registry/list' })).find((l) => l.name === 'FB temp');
  const inTemp = tl2 ? (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => (e.labels || []).includes(tl2.label_id)).map((e) => e.entity_id).sort() : [];
  check('8.2 Undo brings back the function, its items and their labels', JSON.stringify(inTemp) === JSON.stringify(['automation.fb_temp_rule', 'input_boolean.garage_auto_close', 'input_number.fb_temp_level']), inTemp);
  // clean up
  for (const [dom, id] of [['automation', tid], ['automation', aid]]) await api(page, 'DELETE', `config/${dom}/config/${id}`).catch(() => {});
  for (const dom of ['input_boolean', 'input_number']) for (const x of await ws(page, { type: dom + '/list' })) if (/^FB /.test(x.name)) await ws(page, { type: dom + '/delete', [dom + '_id']: x.id });
  check('8.2 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('Phase 2: area targets, purpose-specific triggers, helper inputs, scenes', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  for (const a of await ws(page, { type: 'config/area_registry/list' })) if (a.name === 'FB nursery') await ws(page, { type: 'config/area_registry/delete', area_id: a.area_id });
  const area = await ws(page, { type: 'config/area_registry/create', name: 'FB nursery' });
  // Home Assistant puts entities that have no name of their own in an area through their device
  const devOf = async (id) => (await regEntry(page, id)).device_id;
  const devs = [];
  for (const id of ['light.bed_light', 'light.ceiling_lights', 'binary_sensor.movement_backyard']) { const d = await devOf(id); devs.push(d); await ws(page, { type: 'config/device_registry/update', device_id: d, area_id: area.area_id }); }
  const aid = 'fbarea' + Date.now();
  await api(page, 'POST', 'config/automation/config/' + aid, { alias: 'FB nursery: motion light', triggers: [{ trigger: 'motion.detected', target: { area_id: area.area_id } }], actions: [{ action: 'light.turn_on', target: { area_id: area.area_id } }] });
  const ent = 'automation.fb_nursery_motion_light';
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], ent), 8000);
  const sid = 'fbscene' + Date.now();
  await api(page, 'POST', 'config/scene/config/' + sid, { name: 'FB nursery night', entities: { 'light.bed_light': { state: 'on', brightness: 30 } } });
  const scene = 'scene.fb_nursery_night';
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], scene), 8000);
  const lab = await ws(page, { type: 'config/label_registry/create', name: 'FB nursery fn' });
  for (const id of [ent, 'light.bed_light', scene]) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [lab.label_id] });
  await el(page, (b, l) => { b._data.functions.push(l); b._save(); return b._open(l); }, lab.label_id);
  await until(() => el(page, (b, k) => b._model && b._model.nodes.has(k), 'area:' + area.area_id), 10000);
  const m = await el(page, (b) => ({ nodes: [...b._model.nodes.values()].map((n) => [n.key, n.kind, n.name]), edges: b._model.edges.map((e) => [e.from, e.role, e.to, e.loop, e.via]) }));
  const has = (f, r, t) => m.edges.some((e) => e[0] === f && e[1] === r && e[2] === t);
  const A = 'area:' + area.area_id;
  check('2.2 one box for the area target, with a count', m.nodes.some((n) => n[0] === A && /FB nursery \(3\)/.test(n[2])), m.nodes);
  check('2.2 the action goes to the area box', has(ent, 'action', A), m.edges);
  check('2.2 the trigger comes from the area box', has(A, 'trigger', ent), m.edges);
  check('2.2 and to the member light it covers', has(ent, 'action', 'light.bed_light') && m.edges.find((e) => e[2] === 'light.bed_light' && e[0] === ent)[4] === A, m.edges);
  check('2.2 no bare light.turn_on action box', !m.nodes.some((n) => n[0] === 'svc:light.turn_on'), m.nodes);
  check('2.1 motion.detected then turn on lights: no loop', !m.edges.some((e) => e[3]), m.edges.filter((e) => e[3]));
  // 0.11.1: a scene draws no arrows to what it sets; its box says how many
  check('2.4 the scene draws no arrow to its member light', !has(scene, 'action', 'light.bed_light') && m.nodes.some((n) => n[0] === 'light.bed_light'), m.edges);
  check('2.4 ... and says it sets one entity', /sets 1 entity/.test(await el(page, (b, k) => b._status(b._model.nodes.get(k)).text, scene)));
  const filt = await el(page, (b, k) => b._targetEntities(k, { role: 'trigger', kind: 'motion.detected' }), A);
  check('2.2 a motion trigger on the area covers only its motion sensors', JSON.stringify(filt) === '["binary_sensor.movement_backyard"]', filt);
  // a template sensor's inputs
  const ff = await openFn(page, /filter/i);
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'sensor.furnace_filter_status', labels: [ff] });
  await until(() => el(page, (b) => b._model && b._model.edges.some((e) => e.role === 'source' && e.to === 'sensor.furnace_filter_status')), 10000);
  const src = await el(page, (b) => b._model.edges.filter((e) => e.role === 'source' && e.to === 'sensor.furnace_filter_status').map((e) => e.from).sort());
  check('2.3 the template sensor shows what it reads', JSON.stringify(src) === '["counter.filter_countdown","input_boolean.filter_due"]', src);
  await page.screenshot({ path: path.join(SHOTS, 'r-phase2-filter.png') });
  // clean up
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'sensor.furnace_filter_status', labels: [] });
  await api(page, 'DELETE', 'config/automation/config/' + aid).catch(() => {});
  await api(page, 'DELETE', 'config/scene/config/' + sid).catch(() => {});
  for (const id of ['light.bed_light', 'light.ceiling_lights', 'binary_sensor.movement_backyard']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [] });
  for (const d of devs) await ws(page, { type: 'config/device_registry/update', device_id: d, area_id: null });
  await ws(page, { type: 'config/area_registry/delete', area_id: area.area_id });
  check('Phase 2 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('3.2 leftovers and coverage; 3.3 device chains (0.11.0: a name that says the system joins them)', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner');
  await page.goto(BASE + '/'); await ready(page); await reset(page);
  await page.goto(BASE + '/functions');
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const intro = await fbq(page, '.page .mintro').innerText();
  check('3.2 coverage line', /\d+ of \d+ automations and \d+ of \d+ scripts are in a group or a function/.test(intro), intro);
  await fbq(page, '.page [data-act="mgr-left"]').click();
  const left = await page.locator('functions-board .page .lrow2').allInnerTexts();
  check('3.2 the lone automation is listed (the kitchen speaker is Morning\'s, by its name, since 0.11.0)', left.some((t) => /Backyard motion light/.test(t)) && !left.some((t) => /kitchen speaker/i.test(t)), left);
  // 0.11.0: no device checkbox; "Morning: …" says both are one system (a device alone is an offer to merge, on the fake)
  const g0 = await el(page, (b) => b._mgr.cands.find((c) => c.members.includes('automation.morning_lights_and_blinds')).members);
  check('3.3 the speaker automation is in the Morning group: both names say Morning', g0.includes('automation.morning_kitchen_speaker_on_with_the_lights'), g0);
  check('3.3 no device checkbox any more', !(await fbq(page, '.page [data-mdev]').count()));
  // import everything, then add the blueprint automation from the leftovers in two clicks
  await fbq(page, '.page [data-act="mgr-selall"]').click();
  await fbq(page, '.page [data-act="mgr-import-sel"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.length >= 3), 15000);
  await page.waitForTimeout(800);
  // (0.37.0: the first import done, the manager's page was left for the first function: open it again)
  await el(page, (b) => b._openManager('detect'));
  await fbq(page, '.page .mintro').waitFor({ timeout: 15000 });
  if (!(await fbq(page, '.page .lrow2').count())) await fbq(page, '.page [data-act="mgr-left"]').click();
  const row = page.locator('functions-board .page .lrow2', { hasText: 'Backyard motion light' });
  await row.locator('[data-act="left-add"]').click();
  await fbq(page, '.menu [data-act="left-to"]').first().click();
  await page.waitForTimeout(1200);
  const e = await regEntry(page, 'automation.backyard_motion_light');
  check('3.2 Add to puts it in a function in two clicks', (e.labels || []).length === 1, e.labels);
  check('3.2 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('4.2 each function has an address; Back and reload work', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  await page.waitForTimeout(400);
  const m = (await ws(page, { type: 'config/label_registry/list' })).find((l) => /morning/i.test(l.name)).label_id;
  await fbq(page, `.list .fn[data-fn="${m}"]`).click();
  await until(() => page.evaluate(() => location.pathname), 3000);
  await page.waitForTimeout(800);
  check('4.2 the address names the open function', (await page.evaluate(() => location.pathname)) === '/functions/' + m, await page.evaluate(() => location.pathname));
  await page.goBack();
  await until(() => el(page, (b, x) => b._data.ui.current === x, g), 5000);
  check('4.2 Back opens the previous function', (await el(page, (b) => b._data.ui.current)) === g && (await page.evaluate(() => location.pathname)) === '/functions/' + g);
  await page.reload();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 20000 });
  check('4.2 reloading keeps the function', (await el(page, (b) => b._data.ui.current)) === g && (await page.evaluate(() => location.pathname)) === '/functions/' + g);
  await page.goto(BASE + '/functions/no_such_function');
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  check('4.2 an unknown address falls back, with a note', /no function/i.test(await fbq(page, '.toast').innerText().catch(() => '')) && (await page.evaluate(() => location.pathname)) !== '/functions/no_such_function');
  check('4.2 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('4.9 the board follows the user\'s language, English where a text is missing', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  const boxes = await fbq(page, '.node').count();
  const pick = (lang) => page.evaluate((l) => document.querySelector('home-assistant')
    .dispatchEvent(new CustomEvent('hass-language-select', { detail: l, bubbles: true, composed: true })), lang);
  const tool = (act) => fbq(page, `[data-act="${act}"] span`).first().textContent();
  // a partial Dutch table, added the way a translator tries one from the browser console
  await page.evaluate(() => {
    customElements.get('functions-board').STR.nl = {
      add_menu: 'Toevoegen', undo: 'Ongedaan maken', n_automations: { one: '{n} automatisering', other: '{n} automatiseringen' },
    };
  });
  await pick('nl');
  // (0.18.0: Add and Layout are the toolbar's words)
  await until(async () => (await tool('add-menu')) === 'Toevoegen', 8000);
  check('4.9 the toolbar is in the new language', (await tool('add-menu')) === 'Toevoegen', await tool('add-menu'));
  check('4.9 a text the language leaves out stays English', (await tool('layout-menu')) === 'Layout', await tool('layout-menu'));
  check('4.9 tooltips too', (await fbq(page, '[data-act="undo"]').getAttribute('title')) === 'Ongedaan maken');
  const row = await fbq(page, `.fn[data-fn="${g}"]`).innerText();
  check('4.9 counts take the language\'s plural forms', /\d+ automatisering(en)?\b/.test(row), row);
  await until(async () => (await fbq(page, '.node').count()) === boxes, 8000);
  check('4.9 the same function opens again, with every box', (await el(page, (b) => b._data.ui.current)) === g && (await fbq(page, '.node').count()) === boxes,
    [await el(page, (b) => b._data.ui.current), boxes, await fbq(page, '.node').count()]);
  await pick('en');
  await until(async () => (await tool('add-menu')) === 'Add', 8000);
  check('4.9 and back to English', (await tool('add-menu')) === 'Add');
  check('4.9 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('Edit on a helper opens its settings; without an ID, it says why not', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  const mine = async () => (await ws(page, { type: 'input_boolean/list' })).filter((x) => x.name === 'FB edit toggle');
  for (const x of await mine()) await ws(page, { type: 'input_boolean/delete', input_boolean_id: x.id });
  const h = await ws(page, { type: 'input_boolean/create', name: 'FB edit toggle' });
  const hid = 'input_boolean.' + h.id;
  try {
    await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], hid), 6000);
    await ws(page, { type: 'config/entity_registry/update', entity_id: hid, labels: [g] });
    await until(() => el(page, (b, k) => b._model && b._model.nodes.has(k), hid), 8000);
    // Home Assistant's more-info dialog, and the view it shows
    const dialog = () => page.evaluate(() => {
      const q = [document];
      while (q.length) { const r = q.shift(); const d = r.querySelector && r.querySelector('ha-more-info-dialog'); if (d) return d._open ? { view: d._currView, entity: d._entityId } : null; (r.querySelectorAll ? [...r.querySelectorAll('*')] : []).forEach((x) => x.shadowRoot && q.push(x.shadowRoot)); }
      return null;
    });
    const closeDialog = async () => {
      await page.evaluate(() => {
        const q = [document];
        while (q.length) { const r = q.shift(); const d = r.querySelector && r.querySelector('ha-more-info-dialog'); if (d) { d.closeDialog(); return; } (r.querySelectorAll ? [...r.querySelectorAll('*')] : []).forEach((x) => x.shadowRoot && q.push(x.shadowRoot)); }
      });
      await until(async () => !(await dialog()), 4000);
    };
    await el(page, (b, k) => b._select(k), hid);
    // (0.37.0: a box's actions are in its panel: Edit first, Details in More)
    await panelFor(page);
    const bar = await page.locator('functions-board .drawer .iacts button').allInnerTexts();
    check('a helper\'s panel has Edit first, and Details in More', bar[0] === 'Edit' && (await barItem(page, 'open')).count === 1, bar);
    await fbq(page, '.drawer .iacts [data-act="edit"]').click();
    await until(async () => ((await dialog()) || {}).view === 'settings', 6000);
    check('Edit opens the helper\'s settings', JSON.stringify(await dialog()) === JSON.stringify({ view: 'settings', entity: hid }), await dialog());
    await closeDialog();
    await el(page, (b, k) => b._centerOn(k), hid);
    await page.waitForTimeout(300);
    await fbq(page, `.node[data-key="${hid}"]`).dblclick();
    await until(async () => ((await dialog()) || {}).view === 'settings', 6000);
    check('double-click edits it too', ((await dialog()) || {}).view === 'settings', await dialog());
    await closeDialog();
    // without a registry entry (set up in YAML without a unique ID) there are no settings to change
    await el(page, (b, k) => { b._entMap.delete(k); b._select(k); }, hid);
    await panelFor(page);
    const ed = fbq(page, '.drawer .iacts [data-act="edit"]');
    check('without an ID, Edit is off and says why', (await ed.isDisabled()) && /YAML/.test(await ed.getAttribute('title')), await ed.getAttribute('title'));
    check('no errors', page.logs.length === 0, page.logs);
  } finally {
    for (const x of await mine()) await ws(page, { type: 'input_boolean/delete', input_boolean_id: x.id });
    await ctx.close();
  }
});



test('9.5 a notification\'s buttons are wired to the automations that answer them', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  const s1 = 'fbnote' + Date.now(), s2 = s1 + 'b';
  await api(page, 'POST', 'config/automation/config/' + s1, { alias: 'FB garage: ask to close', triggers: [{ trigger: 'state', entity_id: 'timer.garage_open', to: 'idle' }],
    actions: [{ action: 'notify.mobile_app_test_phone', data: { message: 'The garage is open', data: { actions: [{ action: 'FB_CLOSE_GARAGE', title: 'Close it' }, { action: 'FB_IGNORE', title: 'Leave it' }] } } }] });
  await api(page, 'POST', 'config/automation/config/' + s2, { alias: 'FB garage: close from the phone', triggers: [{ trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'FB_CLOSE_GARAGE' } }],
    actions: [{ action: 'script.close_garage' }] });
  const a1 = 'automation.fb_garage_ask_to_close', a2 = 'automation.fb_garage_close_from_the_phone';
  await until(() => page.evaluate(([x, y]) => !!document.querySelector('home-assistant').hass.states[x] && !!document.querySelector('home-assistant').hass.states[y], [a1, a2]), 8000);
  for (const id of [a1, a2]) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [g] });
  await until(() => el(page, (b) => b._model && b._model.nodes.has('nact:FB_CLOSE_GARAGE') && b._model.edges.some((e) => e.from === 'nact:FB_CLOSE_GARAGE')), 10000);
  const m = await el(page, (b) => ({ btn: (b._model.nodes.get('nact:FB_CLOSE_GARAGE') || {}).name, edges: b._model.edges.map((e) => [e.from, e.to, e.loop]) }));
  const has = (f, t) => m.edges.some((e) => e[0] === f && e[1] === t);
  check('9.5 the notification is a box with one output per button', has(a1, 'svc:notify.mobile_app_test_phone') && has('svc:notify.mobile_app_test_phone', 'nact:FB_CLOSE_GARAGE') && has('svc:notify.mobile_app_test_phone', 'nact:FB_IGNORE'), m.edges);
  check('9.5 the button is named by its title', m.btn === 'Button: Close it', m.btn);
  check('9.5 the button is wired to the automation that answers it', has('nact:FB_CLOSE_GARAGE', a2) && !m.edges.some((e) => e[0] === 'event:mobile_app_notification_action'), m.edges);
  await api(page, 'DELETE', 'config/automation/config/' + s1);
  await api(page, 'DELETE', 'config/automation/config/' + s2);
  check('9.5 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.5.4 phone app: editors open full screen, and what is created there joins the function', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  // the phone app is told apart by its own sign-in (hass.auth.external); that can't be faked here without
  // confusing Home Assistant's frontend, so the board is told it's in the app
  await el(page, (b) => { b._inApp = () => true; });
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k), true), GARAGE[1]);
  await until(() => page.evaluate(() => location.pathname.startsWith('/config/automation/edit/')), 8000);
  const r1 = await page.evaluate(() => location.pathname);
  check('0.5.4 Edit leaves the board for the automation editor', r1.startsWith('/config/automation/edit/'), r1);
  // the editor's own back arrow (not only the phone's Back) returns to the board
  await page.locator('ha-automation-editor ha-icon-button-arrow-prev').first().click();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 15000 });
  check('0.5.4 the editor\'s back arrow returns to the function', await page.evaluate((p) => location.pathname === p, '/functions/' + g), await page.evaluate(() => location.pathname));
  await el(page, (b, k) => { b._inApp = () => true; b._openItem(b._model.nodes.get(k), true); }, GARAGE[1]);
  await until(() => page.evaluate(() => location.pathname.startsWith('/config/automation/edit/')), 8000);
  await page.goBack();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 15000 });
  check('0.5.4 Back returns to the function', await page.evaluate((p) => location.pathname === p, '/functions/' + g), await page.evaluate(() => location.pathname));
  check('0.5.4 no drawer frame was opened', (await fbq(page, '.drawer iframe').count()) === 0);
  // create: the board goes, the automation is saved meanwhile, and on Back it gets the function's label
  await el(page, (b) => { b._inApp = () => true; b._create('automation'); });
  await until(() => page.evaluate(() => location.pathname === '/config/automation/edit/new'), 8000);
  const pend = await page.evaluate(() => JSON.parse(sessionStorage.getItem('functions_board_capture') || 'null'));
  check('0.5.4 Create remembers what it is for', pend && pend.label === g && pend.kind === 'automation' && pend.since > 0, pend);
  const sid = 'fbapp' + Date.now(), aid = 'automation.fb_made_in_the_app';
  await api(page, 'POST', 'config/automation/config/' + sid, { alias: 'FB made in the app', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], aid), 8000);
  await page.goBack();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 15000 });
  check('0.5.4 the automation made in the editor joins the function', await until(() => hasLabel(page, aid, g), 8000), await regWhenThere(page, aid));
  check('0.5.4 the pending create is used up', !(await page.evaluate(() => sessionStorage.getItem('functions_board_capture'))));
  // an old item is never picked up: a second Back-and-return with nothing new labels nothing else
  const before = (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => (e.labels || []).includes(g)).length;
  await el(page, (b) => { b._inApp = () => true; b._create('script'); });
  await until(() => page.evaluate(() => location.pathname === '/config/script/edit/new'), 8000);
  await page.goBack();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(2000);
  const after = (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => (e.labels || []).includes(g)).length;
  check('0.5.4 nothing is labelled when nothing was made', after === before, { before, after });
  await api(page, 'DELETE', 'config/automation/config/' + sid);
  check('0.5.4 phone app: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.5.4 back from an editor: the board draws from what it had, then catches up', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  await page.waitForTimeout(1000);
  await el(page, (b, k) => { b._inApp = () => true; b._openItem(b._model.nodes.get(k), true); }, GARAGE[1]);
  await page.locator('ha-automation-editor ha-icon-button-arrow-prev').first().waitFor({ timeout: 15000 });
  // renamed while the board is away: the warm board can't know until it checks again
  await ws(page, { type: 'config/entity_registry/update', entity_id: GARAGE[2], name: 'FB renamed while away' });
  await page.waitForTimeout(500);
  const sent0 = page.sent.length;
  await page.locator('ha-automation-editor ha-icon-button-arrow-prev').first().click();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 15000 });
  const before = page.sent.slice(sent0).map((m) => m.type);
  check('0.5.4 the board draws without fetching the registries again', !before.includes('config/entity_registry/list'), before);
  const named = await until(() => el(page, (b, k) => { const n = b._model && b._model.nodes.get(k); return n && n.name === 'FB renamed while away'; }, GARAGE[2]), 6000);
  check('0.5.4 a change made while away shows up a moment later', named, await el(page, (b, k) => (b._model.nodes.get(k) || {}).name, GARAGE[2]));
  check('0.5.4 it is still the same function', await page.evaluate((p) => location.pathname === p, '/functions/' + g));
  await ws(page, { type: 'config/entity_registry/update', entity_id: GARAGE[2], name: null });
  check('0.5.4 warm return: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});




test('0.7.1 sandbox flow view: closing the sandbox mid-flow leaves nothing behind; a debugger run lights as before', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._data.ui.sbxIntro = false; });
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await el(page, (b) => b._sbxDo((e) => e.userSet('cover.garage_door', 'open')));
  const mid = await until(() => el(page, (b) => (b._flow && b._$.litbar.classList.contains('flowbar') && b._$.flow.querySelector('.fnum') ? true : null)), 6000);
  check('0.7.1 a change in the sandbox starts its flow on the board', !!mid);
  await fbq(page, '.drawer [data-act="close"]').click();
  await page.waitForTimeout(1200);
  const after = await el(page, (b) => ({ flow: !!b._flow, lit: !!b._lit, layer: b._$.flow.children.length + b._$.flowx.children.length, bar: b._$.litbar.hidden, cls: b._$.litbar.classList.contains('flowbar'), dots: b._$.edges.querySelectorAll('circle.fdot, g.cres.sbxc').length }));
  check('0.7.1 closing the sandbox mid-flow: no flow, no temporary boxes, numbers or dots left, the bar gone', !after.flow && !after.lit && after.layer === 0 && after.bar && !after.cls && after.dots === 0, after);
  // the debugger's own chain still uses the plain bar
  await el(page, (b) => b._lightSteps([{ kind: 'state', key: 'cover.garage_door', state: 'open' }, { kind: 'run', key: 'automation.garage_start_open_timer' }], null));
  const plain = await el(page, (b) => ({ shown: !b._$.litbar.hidden, cls: b._$.litbar.classList.contains('flowbar'), steps: b._$.litbar.querySelectorAll('.lstep').length, replay: !!b._$.litbar.querySelector('[data-act="lit-replay"]') }));
  check('0.7.1 ... and a debugger chain afterwards lights with its own bar (Replay, no step controls)', plain.shown && !plain.cls && plain.steps === 2 && plain.replay, plain);
});





test('0.9.0 saved checks: a sandbox run kept with what should come of it, replayed after every change', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const DOOR = 'cover.garage_door', AUTO = 'input_boolean.garage_auto_close';
  const script0 = await api(page, 'GET', 'config/script/config/close_garage');
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const idle = () => until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 20000);
  check('0.9.0 Save as a check waits until something\'s been done in the sandbox', await el(page, (b) => b._$.drawer.querySelector('[data-act="chk-save"]').disabled));
  for (const [ent, val] of [[AUTO, 'on'], [DOOR, 'open']]) {
    await fbq(page, '.drawer .sbent').selectOption(ent);
    await fbq(page, '.drawer .sbval-sel').selectOption(val);
    await fbq(page, '.drawer [data-act="sbx-set"]').click();
    await idle();
  }
  await fbq(page, '.drawer [data-act="sbx-next"]').click();
  await idle();
  check('0.9.0 the sandbox ran it: the door closed there', (await el(page, (b, k) => b._sbx.eng.get(k).state, DOOR)) === 'closed');
  await fbq(page, '.drawer .sbrec [data-act="chk-save"]').click();
  await fbq(page, '.modal .ckdlg').waitFor({ timeout: 5000 });
  const dlg = await el(page, (b) => ({ steps: [...b._$.modal.querySelectorAll('.cksteps li')].map((l) => l.textContent), x: [...b._$.modal.querySelectorAll('input[name="ckx"]')].map((c) => [c.parentNode.textContent, c.checked]) }));
  check('0.9.0 the dialog lists the steps you took', dlg.steps.length === 3 && /Set .*Auto.*on/i.test(dlg.steps[0]) && /Set Garage Door to open/.test(dlg.steps[1]) && /Clock to what/.test(dlg.steps[2]), dlg.steps);
  check('0.9.0 ... and suggests what came of it, ticked: the door ends closed, what ran ran', dlg.x.some(([t, on]) => /Garage Door ends closed/.test(t) && on) && dlg.x.some(([t, on]) => /Garage: left open runs to the end/.test(t) && on) && dlg.x.some(([t, on]) => /Close garage runs to the end/.test(t) && on), dlg.x);
  await fbq(page, '.modal input[name="ckname"]').fill('Left open: closes itself');
  await fbq(page, '.modal [data-act="chk-save-go"]').click();
  const saved = await until(async () => { const r = await ws(page, { type: 'functions_board/checks', label: lid }); return r && (r.checks || []).length ? r.checks : null; }, 8000);
  check('0.9.0 it\'s kept in the function\'s checks store (shared, synced, separate from layout)', !!saved && saved[0].name === 'Left open: closes itself' && saved[0].steps.length === 3 && saved[0].start[DOOR].state === 'closed' && !((await store(page)).layouts[lid] || {}).checks, saved && saved[0]);
  const pass = await until(() => el(page, (b) => { const r = b.shadowRoot.querySelector('.sbchk .ckr'); return r && (r.classList.contains('ck-ok') || r.classList.contains('ck-bad')) ? r.className.replace('ck-', '') : null; }), 20000);
  check('0.9.0 it runs straight away and passes', /ok/.test(pass || ''), pass);
  // someone breaks the script: the check fails, and the function shows it as a problem
  await api(page, 'POST', 'config/script/config/close_garage', Object.assign({}, script0, { sequence: script0.sequence.filter((x) => x.action !== 'cover.close_cover') }));
  await el(page, (b) => b._configChanged());
  const fail = await until(() => el(page, (b) => (b._model && (b._model.problems || []).find((p) => p.kind === 'c_failed')) || null), 25000);
  check('0.9.0 after an edit that stops it working, the check fails as a problem, saying what it got', !!fail && /Left open: closes itself/.test(fail.name) && /Garage Door should end closed; it ended open/.test(fail.detail), fail);
  check('0.9.0 ... counted in the header', /problem/.test(await el(page, (b) => (b.shadowRoot.querySelector('.pchip') || {}).textContent || '')));
  // fixed: it passes again
  await api(page, 'POST', 'config/script/config/close_garage', script0);
  await el(page, (b) => b._configChanged());
  const ok2 = await until(() => el(page, (b) => (b._model && !(b._model.problems || []).some((p) => /^c_/.test(p.kind)) && b._checkResOf(b._data.ui.current).size && [...b._checkResOf(b._data.ui.current).values()].every((r) => r.ok)) || null), 25000);
  check('0.9.0 put right, it passes again and the problem goes', !!ok2);
  // replay: its own states and steps, played in the sandbox
  await el(page, (b) => b._closeDrawer());
  await el(page, (b, id) => b._checkReplay(id), saved[0].id);
  const rep = await until(() => el(page, (b, k) => (b._sbx && !b._sbx.busy && b._sbx.rec.steps.length === 3 ? b._sbx.eng.get(k).state : null), DOOR), 30000);
  check('0.9.0 Replay plays it in the sandbox from its own states: the door ends closed again', rep === 'closed', rep);
  await el(page, (b) => b._closeDrawer());
  page.allowFail = [/^automation\/config$/, /^script\/config$/];
  check('0.9.0 saved checks: no errors', page.logs.length === 0, page.logs);
});



pwTest.afterAll(() => done());

// 0.17.0 Template Studio's explainer on the real Home Assistant: every step's value is Home Assistant's own, and so is
// when the template updates; a trap's fix gives a template that renders
test('0.17.0 Explain a template: each step\'s value and when it updates, from Home Assistant; a fixed trap renders', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const tpl = require('../tpl/corpus.json').home_filter_status;
  await el(page, (b, t) => b._txOpen({ template: t }), tpl);
  await until(() => el(page, (b) => (b._tx && b._tx.listeners && b._tx.now && Object.keys(b._tx.values).length >= 3) || null), 15000);
  const got = await el(page, (b) => {
    const s = b._tx;
    const by = (code) => { const st = (function find(list) { for (const x of list) { if (x.code === code) return x; const y = find(x.children || []); if (y) return y; } return null; })(s.ex.steps); return st && s.values[st.id]; };
    return { counter: by("states('counter.filter_countdown')"), due: by("is_state('input_boolean.filter_due', 'on')"), now: s.now, listeners: s.listeners, shown: [...b._$.modal.querySelectorAll('.txval')].map((x) => x.textContent) };
  });
  const st = await page.evaluate(() => document.querySelector('home-assistant').hass.states);
  check('0.17.0 Explain on the real Home Assistant: a step\'s value is the state Home Assistant has, a test\'s is true or false',
    got.counter && got.counter.type === 'str' && got.counter.text === st['counter.filter_countdown'].state && got.due && got.due.type === 'bool', got);
  check('0.17.0 ... and it updates when the counter or the boolean changes (Home Assistant\'s own listeners)',
    got.listeners && (got.listeners.entities || []).includes('counter.filter_countdown') && (got.listeners.entities || []).includes('input_boolean.filter_due') && !got.listeners.all, got.listeners);
  check('0.17.0 ... the whole template\'s value is shown, and the values are on the screen', got.now && got.now.result != null && !got.now.error && got.shown.length >= 3, got);
  // a trap on the real Home Assistant: as written it stops with an error; fixed, it renders
  const bad = "{{ states('counter.filter_countdown') > 20 }}";
  await el(page, (b, t) => { b._txEditorSet(b._$.modal.querySelector('.txedbox'), t); b._txInput({ name: 'txtpl', value: t }); }, bad);
  await until(() => el(page, (b) => (b._tx && b._tx.traps.some((t) => t.id === 'text_vs_number') && b._tx.now) || null), 15000);
  const before = await el(page, (b) => b._tx.now);
  await fbq(page, '.modal .txtrap.error [data-act="tx-fix"]').first().click();
  await until(() => el(page, (b) => (b._tx && b._tx.now && !b._tx.traps.some((t) => t.id === 'text_vs_number')) || null), 15000);
  const after = await el(page, (b) => ({ now: b._tx.now, text: b._tx.text }));
  check('0.17.0 Explain: a text compared with a number stops Home Assistant\'s render; fixed, it renders true or false',
    !!before.error && after.text === "{{ states('counter.filter_countdown') | float(0) > 20 }}" && !after.now.error && typeof after.now.result === 'boolean', { before, after });
  await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });
  await ctx.close();
});

async function pickEnt(page, name, val) {
  await until(() => el(page, (b, n) => !!b._$.page.querySelector(`.twdlg .twesel[data-tw-ent="${n}"] ha-selector, .twdlg input[name="${n}"]`) || null, name), 10000);
  const usedSel = await el(page, (b, [n, v]) => {
    const s = b._$.page.querySelector(`.twdlg .twesel[data-tw-ent="${n}"] ha-selector`);
    if (!s) return false;
    s.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true }));
    return true;
  }, [name, val]);
  if (!usedSel) await fbq(page, `.twdlg input[name="${name}"]`).fill(val);
  return usedSel;
}

test('0.17.0 Template Studio: a switch you control and a number you set, through Home Assistant\'s flow, doing what they were told', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await svc(page, 'input_boolean', 'turn_off', { entity_id: 'input_boolean.filter_due' });
  // a switch: on while the filter is due; switching it turns the flag on or off
  await el(page, (b) => b._twOpen({ goal: 'logic' }));
  const mountedSel = await until(() => el(page, (b) => {
    const s = b._$.page.querySelector('.twdlg .twesel[data-tw-ent="tw_cid_0"] ha-selector');
    return s && s.selector && 'entity' in s.selector ? true : null;
  }), 10000);
  check('0.19.2 Template Studio entity fields mount Home Assistant\'s built-in ha-selector entity picker', mountedSel === true, mountedSel);
  await pickEnt(page, 'tw_cid_0', 'input_boolean.filter_due');
  await typeTpl(page, 'tw_cst_0', 'on');
  await fbq(page, '.twdlg [data-act="tw-kind"][data-v="switch"]').click();
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio filter switch');
  await pickEnt(page, 'tw_aid_turn_on', 'input_boolean.filter_due');
  await pickEnt(page, 'tw_aid_turn_off', 'input_boolean.filter_due');
  const acts = await el(page, (b) => b._tsw.acts);
  check('0.17.0 Template Studio controls: an action\'s service is guessed from what its entity offers (turn_on, turn_off)', acts.turn_on.service === 'turn_on' && acts.turn_off.service === 'turn_off', acts);
  await until(() => el(page, (b) => (b._tsw.preview && b._tsw.preview) || null), 15000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  const sid = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^switch\.studio_filter_switch/.test(k)) || null), 20000);
  await svc(page, 'switch', 'turn_on', { entity_id: sid });
  await until(async () => (await states(page, ['input_boolean.filter_due']))['input_boolean.filter_due'] === 'on' || null, 10000);
  await until(async () => (await states(page, [sid]))[sid] === 'on' || null, 10000);
  check('0.17.0 ... Home Assistant makes the switch through its flow; switching it on does what it was told, and its state follows', true);
  const back = await el(page, async (b, i) => (await b._twFromHelper({ key: i, name: 'x' })) && { kind: b._tsw.kind, acts: b._tsw.acts }, sid);
  check('0.17.0 ... reopened in the studio as a switch, its actions read back from its own form', back && back.kind === 'switch' && back.acts.turn_off && back.acts.turn_off.id === 'input_boolean.filter_due', back);
  await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });
  // a number you can set: the counter's value; setting it sets the counter
  await el(page, (b) => b._twOpen({ goal: 'value' }));
  await pickOne(page, 'counter.filter_countdown');
  await fbq(page, '.twdlg [data-act="tw-kind"][data-v="number"]').click();
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio filter days');
  await fbq(page, '.twdlg input[name="tw_nmax"]').fill('90');
  await pickEnt(page, 'tw_aid_set_value', 'counter.filter_countdown');
  await page.waitForTimeout(400);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  const nid = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^number\.studio_filter_days/.test(k)) || null), 20000);
  await svc(page, 'number', 'set_value', { entity_id: nid, value: 42 });
  await until(async () => (await states(page, ['counter.filter_countdown']))['counter.filter_countdown'] === '42' || null, 10000);
  const attrs = await page.evaluate((i) => document.querySelector('home-assistant').hass.states[i].attributes, nid);
  check('0.17.0 ... a number you set: setting it to 42 sets the counter to 42, within the range it was given', attrs.max === 90 && attrs.min === 0, attrs);
  await ctx.close();
});

test('0.17.0 Template Studio: a helper only YAML makes is pasted, reloaded and found, and remembers what happened', async ({ browser }) => {
  const fs = require('fs');
  const file = path.join(process.env.FB_HA_CONFIG, 'packages', 'fb_studio.yaml');
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  try {
    await svc(page, 'input_boolean', 'turn_off', { entity_id: 'input_boolean.filter_due' });
    await el(page, (b) => b._twOpen({ goal: 'remember' }));
    await pickOne(page, 'input_boolean.filter_due');
    await fbq(page, '.twdlg [data-act="tw-rem-to"][data-v="on"]').click();
    await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio filter last due');
    const yaml = await el(page, (b) => b._twYamlText());
    check('0.17.0 Template Studio YAML-only: no helper flow for it, only YAML and Reload and find it', /triggers:/.test(yaml) && /Reload/.test(await fbq(page, '.twdlg [data-act="tw-save"]').textContent()), yaml);
    // before it's pasted: not found, and it says so
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    await until(() => el(page, (b) => (b._tsw && !b._tsw.busy && b._tsw.err) || null), 20000);
    check('0.17.0 ... not pasted yet: Home Assistant reloads, nothing has its unique_id, and the studio says so', /Not there yet/.test(await el(page, (b) => b._tsw.err)));
    fs.writeFileSync(file, yaml);
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    await until(() => el(page, (b) => !b._tsw || null), 20000);
    const ents = await ws(page, { type: 'config/entity_registry/list' });
    const made = ents.find((e) => e.platform === 'template' && /^fb_/.test(e.unique_id || '') && /studio_filter_last_due/.test(e.entity_id));
    check('0.17.0 ... pasted: found by its unique_id after the reload, and added to the function', !!made && (made.labels || []).includes(label), made);
    await svc(page, 'input_boolean', 'turn_on', { entity_id: 'input_boolean.filter_due' });
    const when = await until(async () => { const v = (await states(page, [made.entity_id]))[made.entity_id]; return v && !['unknown', 'unavailable'].includes(v) ? v : null; }, 10000);
    check('0.17.0 ... and it remembers: when the filter came due, as a time', !Number.isNaN(Date.parse(when)) && Math.abs(Date.now() - Date.parse(when)) < 60000, when);
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    await svc(page, 'template', 'reload', {}).catch(() => {});
    await ctx.close();
  }
});

test('0.17.0 Template Studio: a yes or no goes straight into an automation as a condition, through Home Assistant\'s config API, and undo takes it out', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const auto = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const tried = () => until(() => el(page, (b) => { const c = b._$.drawer.querySelector('.cmp'); return (c && c.dataset.phase !== 'run') || null; }), 30000);
  const before = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.twdlg [data-act="tw-goal"][data-goal="yesno"]').click();
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="domain"]').click();
  await fbq(page, '.twdlg select[name="tw_src_id"]').selectOption('light');
  await fbq(page, '.twdlg [data-act="tw-dest"][data-v="automation"]').click();
  await fbq(page, '.twdlg select[name="tw_auto"]').selectOption(auto);
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Any light on');
  const made = await el(page, (b) => b._twMade().state);
  await fbq(page, '.twdlg [data-act="tw-see"]').click();
  // (0.39.2) an automation of this function: what changes is shown, and it is as it was until Deploy
  await tried();
  const held = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
  check('0.39.2 ... held until Deploy: the automation is as it was', JSON.stringify(held) === JSON.stringify(before), held);
  await fbq(page, '.cmpf [data-act="tune-keep"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await until(async () => JSON.stringify((await ws(page, { type: 'automation/config', entity_id: auto })).config) !== JSON.stringify(before) || null, 15000);
  const after = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
  const conds = after.conditions || after.condition;
  const last = Array.isArray(conds) ? conds[conds.length - 1] : conds;
  check('0.17.0 Template Studio into an automation: the template is its last condition, named, the rest as it was',
    last && last.condition === 'template' && last.value_template === made && last.alias === 'Any light on' && JSON.stringify(after.triggers || after.trigger) === JSON.stringify(before.triggers || before.trigger), after);
  await el(page, (b) => b._undo());
  await until(async () => JSON.stringify(((await ws(page, { type: 'automation/config', entity_id: auto })).config.conditions || []).slice(-1)[0] || null) !== JSON.stringify(last) || null, 15000);
  check('0.17.0 ... and undo puts the automation back as it was', JSON.stringify((await ws(page, { type: 'automation/config', entity_id: auto })).config) === JSON.stringify(before));
  // a number goes in as a variable its actions read
  await el(page, (b) => b._twOpen({ goal: 'count' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="domain"]').click();
  await fbq(page, '.twdlg select[name="tw_src_id"]').selectOption('light');
  await fbq(page, '.twdlg [data-act="tw-dest"][data-v="automation"]').click();
  await fbq(page, '.twdlg select[name="tw_auto"]').selectOption(auto);
  await fbq(page, '.twdlg [data-act="tw-as"][data-v="variable"]').click();
  await fbq(page, '.twdlg input[name="tw_var"]').fill('lights_on');
  const made2 = await el(page, (b) => b._twMade().state);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await until(async () => ((await ws(page, { type: 'automation/config', entity_id: auto })).config.variables || {}).lights_on || null, 15000);
  const withVar = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
  check('0.17.0 Template Studio into an automation: a number as a variable its actions read, the rest as it was',
    withVar.variables.lights_on === made2 && JSON.stringify(withVar.actions || withVar.action) === JSON.stringify(before.actions || before.action), withVar);
  await el(page, (b) => b._undo());
  await until(async () => !((await ws(page, { type: 'automation/config', entity_id: auto })).config.variables || {}).lights_on || null, 15000);
  await ctx.close();
});

test('0.17.0 Template Studio: goals first, Home Assistant\'s value as it\'s built, saved through its own helper flow and reopened in the studio', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  const st = await page.evaluate(() => document.querySelector('home-assistant').hass.states);
  const num = Object.values(st).find((x) => x.entity_id.startsWith('sensor.') && Number.isFinite(+x.state) && x.attributes.unit_of_measurement);
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.twdlg [data-act="tw-goal"][data-goal="above"]').click();
  await pickOne(page, num.entity_id);
  await fbq(page, '.twdlg input[name="tw_val"]').fill(String(+num.state - 1));
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio regress above');
  await until(() => el(page, (b) => (b._tsw && b._tsw.live && b._tsw.live.state && b._tsw.live.avail && b._tsw.live) || null), 15000);
  const live = await el(page, (b) => b._tsw.live);
  check('0.17.0 Template Studio: Home Assistant renders what the studio writes as it\'s built: above the line (its value now less 1), and available',
    live.state.result === true && live.avail.result === true, live);
  await until(() => el(page, (b) => (b._tsw && b._tsw.preview && b._tsw.preview) || null), 15000);
  const preview = await el(page, (b) => b._tsw.preview);
  // the preview's flow (a user's flow isn't in Home Assistant's progress list: ask for it by its id)
  const pflow = await el(page, (b) => b._tsw.pflow && b._tsw.pflow.id);
  const flowOpen = async () => api(page, 'GET', 'config/config_entries/flow/' + pflow).then(() => true, () => false);
  check('0.17.0 ... and Home Assistant previews the helper it would make (template/start_preview): on, on a flow of its own', preview.state === 'on' && !!pflow && (await flowOpen()), preview);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(async () => (await page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /studio_regress_above/.test(k)))) || null, 20000);
  const entries = await ws(page, { type: 'config_entries/get', domain: 'template' });
  const entry = entries.find((x) => x.title === 'Studio regress above');
  const opt = await api(page, 'POST', 'config/config_entries/options/flow', { handler: entry.entry_id });
  const field = (n) => opt.data_schema.find((f) => f.name === n);
  const adv = field('additional_options');
  const avail = adv && adv.schema.find((f) => f.name === 'availability');
  check('0.17.0 ... saved through Home Assistant\'s template helper flow, the availability in its own section',
    /value is not none and value > /.test(field('state').description.suggested_value) && avail && avail.description.suggested_value === `{{ has_value('${num.entity_id}') }}`, opt.data_schema);
  const id = await page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /studio_regress_above/.test(k)));
  const ents = await ws(page, { type: 'config/entity_registry/get', entity_id: id });
  check('0.17.0 ... into the open function, its spec kept to reopen it', (ents.labels || []).includes(label) && (await el(page, (b, [l, i]) => (b._layout(l).builders || {})[i] && b._layout(l).builders[i].kind, [label, id])) === 'blocks', ents.labels);
  const back = await el(page, async (b, i) => (await b._twFromHelper({ key: i, name: 'x' })) && b._tsw.spec, id);
  check('0.17.0 ... and reopened in the studio from Home Assistant\'s tree of its templates', back && back.src.id === num.entity_id && back.cmp && back.cmp.op === 'gt' && back.missing === 'unavailable', back);
  await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });
  check('0.17.0 ... the preview\'s flow is given up when the studio saves', !(await flowOpen()));
  await ctx.close();
});

test('0.19.0 Template Studio: select, button, light brightness and cover position saved through Home Assistant\'s flow and read back', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const madeSel = await ws(page, { type: 'input_select/create', name: 'Studio mode target', options: ['Home', 'Away', 'Night'] });
  const targetSel = 'input_select.' + madeSel.id;
  try {
    await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], targetSel), 10000);
    // 1. Select template helper with options + select_option
    await el(page, (b) => b._twOpen({ goal: 'words' }));
    await pickOne(page, targetSel);
    await fbq(page, '.twdlg [data-act="tw-wmode"][data-v="text"]').click();
    await fbq(page, '.twdlg [data-act="tw-kind"][data-v="select"]').click();
    await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio house mode');
    await fbq(page, '.twdlg input[name="tw_ex_options"]').fill("{{ ['Home', 'Away', 'Night'] }}");
    await pickEnt(page, 'tw_aid_select_option', targetSel);
    await page.waitForTimeout(300);
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    const selId = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^select\.studio_house_mode/.test(k)) || null), 20000);
    await svc(page, 'select', 'select_option', { entity_id: selId, option: 'Away' });
    const selMoved = await until(async () => (await states(page, [targetSel]))[targetSel] === 'Away' || null, 10000);
    const selReflected = await until(async () => (await states(page, [selId]))[selId] === 'Away' || null, 10000);
    const selAttrs = await page.evaluate((i) => document.querySelector('home-assistant').hass.states[i].attributes, selId);
    const selBack = await el(page, async (b, i) => (await b._twFromHelper({ key: i, name: 'x' })) && { kind: b._tsw.kind, extra: b._tsw.extra, acts: b._tsw.acts }, selId);
    check('0.19.0 select helper saves options & select_option, runs in HA, and reopens with them read back',
      selMoved === true && selReflected === true && Array.isArray(selAttrs.options) && selAttrs.options.includes('Away')
      && selBack && selBack.kind === 'select' && /Home/.test(selBack.extra.options || '') && selBack.acts.select_option && selBack.acts.select_option.id === targetSel,
      { selMoved, selReflected, selAttrs, selBack });
    await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });

    // 2. Light template helper with level (brightness) + set_level
    await svc(page, 'light', 'turn_on', { entity_id: 'light.bed_light', brightness: 120 });
    await until(() => page.evaluate(() => (document.querySelector('home-assistant').hass.states['light.bed_light']?.attributes.brightness) === 120 || null), 10000);
    await el(page, (b) => b._twOpen({ goal: 'logic' }));
    await pickEnt(page, 'tw_cid_0', 'light.bed_light');
    await typeTpl(page, 'tw_cst_0', 'on');
    await fbq(page, '.twdlg [data-act="tw-kind"][data-v="light"]').click();
    await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio dim lamp');
    await fbq(page, '.twdlg input[name="tw_ex_level"]').fill("{{ state_attr('light.bed_light', 'brightness') | int(0) }}");
    await pickEnt(page, 'tw_aid_turn_on', 'light.bed_light');
    await pickEnt(page, 'tw_aid_turn_off', 'light.bed_light');
    await pickEnt(page, 'tw_aid_set_level', 'light.bed_light');
    await page.waitForTimeout(300);
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    const lightId = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^light\.studio_dim_lamp/.test(k)) || null), 20000);
    const lightInit = await until(() => page.evaluate((i) => document.querySelector('home-assistant').hass.states[i]?.attributes.brightness === 120 || null, lightId), 10000);
    await svc(page, 'light', 'turn_on', { entity_id: lightId, brightness: 200 });
    const lightSetTarget = await until(() => page.evaluate(() => document.querySelector('home-assistant').hass.states['light.bed_light']?.attributes.brightness === 200 || null), 10000);
    const lightSetSelf = await until(() => page.evaluate((i) => document.querySelector('home-assistant').hass.states[i]?.attributes.brightness === 200 || null, lightId), 10000);
    const lightBack = await el(page, async (b, i) => (await b._twFromHelper({ key: i, name: 'x' })) && { kind: b._tsw.kind, extra: b._tsw.extra, acts: b._tsw.acts }, lightId);
    check('0.19.0 light helper saves level & set_level to HA, reflects and changes brightness, and reopens with level read back',
      lightInit === true && lightSetTarget === true && lightSetSelf === true
      && lightBack && lightBack.kind === 'light' && /brightness/.test(lightBack.extra.level || '') && lightBack.acts.set_level && lightBack.acts.set_level.id === 'light.bed_light',
      { lightInit, lightSetTarget, lightSetSelf, lightBack });
    await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });

    // 3. Cover template helper with position + set_cover_position
    const covTarget = await page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => k.startsWith('cover.') && document.querySelector('home-assistant').hass.states[k].attributes.current_position != null) || null);
    check('0.19.0 test Home Assistant has a position-capable cover', !!covTarget, covTarget);
    if (covTarget) {
      const p0 = await page.evaluate((k) => document.querySelector('home-assistant').hass.states[k].attributes.current_position, covTarget);
      await el(page, (b) => b._twOpen({ goal: 'logic' }));
      await pickEnt(page, 'tw_cid_0', covTarget);
      await typeTpl(page, 'tw_cst_0', 'open');
      await fbq(page, '.twdlg [data-act="tw-kind"][data-v="cover"]').click();
      await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio shade');
      await fbq(page, '.twdlg input[name="tw_ex_position"]').fill(`{{ state_attr('${covTarget}', 'current_position') | int(0) }}`);
      await pickEnt(page, 'tw_aid_open_cover', covTarget);
      await pickEnt(page, 'tw_aid_close_cover', covTarget);
      await pickEnt(page, 'tw_aid_set_cover_position', covTarget);
      await page.waitForTimeout(300);
      await fbq(page, '.twdlg [data-act="tw-save"]').click();
      const covId = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^cover\.studio_shade/.test(k)) || null), 20000);
      const covInit = await until(() => page.evaluate(([i, p]) => document.querySelector('home-assistant').hass.states[i]?.attributes.current_position === p || null, [covId, p0]), 10000);
      const wantPos = p0 === 50 ? 25 : 50;
      await svc(page, 'cover', 'set_cover_position', { entity_id: covId, position: wantPos });
      const covMoved = await until(() => page.evaluate(([k, p]) => document.querySelector('home-assistant').hass.states[k]?.attributes.current_position !== p || null, [covTarget, p0]), 10000);
      const covBack = await el(page, async (b, i) => (await b._twFromHelper({ key: i, name: 'x' })) && { kind: b._tsw.kind, extra: b._tsw.extra }, covId);
      check('0.19.0 cover helper saves position & set_cover_position to HA, reports current_position, and reopens with position read back',
        covInit === true && covMoved === true && covBack && covBack.kind === 'cover' && /current_position/.test(covBack.extra.position || ''),
        { covInit, covMoved, covBack });
      await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });
    }

    // 4. Button template helper with press action
    await svc(page, 'input_boolean', 'turn_off', { entity_id: 'input_boolean.filter_due' });
    await el(page, (b) => b._twOpen({ custom: true }));
    await fbq(page, '.twdlg [data-act="tw-ctype"][data-v="action"]').click();
    await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio ping button');
    await pickEnt(page, 'tw_aid_press', 'input_boolean.filter_due');
    await page.waitForTimeout(300);
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    const btnId = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^button\.studio_ping_button/.test(k)) || null), 20000);
    await svc(page, 'button', 'press', { entity_id: btnId });
    const btnRan = await until(async () => (await states(page, ['input_boolean.filter_due']))['input_boolean.filter_due'] === 'on' || null, 10000);
    check('0.19.0 button helper saves press action to HA and pressing it runs the target action', !!btnId && btnRan === true, { btnId, btnRan });

    // 5. Binary sensor with delay_on & delay_off saved through HA's template config flow and read back
    await el(page, (b) => b._twOpen({ goal: 'logic' }));
    await pickEnt(page, 'tw_cid_0', 'input_boolean.filter_due');
    await typeTpl(page, 'tw_cst_0', 'on');
    await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio steady filter');
    await fbq(page, '.twdlg [data-key="tw-bs-timing"] > summary').click();
    await fbq(page, '.twdlg input[name="tw_delay_on"]').fill('00:00:15');
    await fbq(page, '.twdlg input[name="tw_delay_off"]').fill('00:01:00');
    await page.waitForTimeout(300);
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    const bsId = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^binary_sensor\.studio_steady_filter/.test(k)) || null), 20000);
    const bsBack = bsId && await el(page, async (b, i) => (await b._twFromHelper({ key: i, name: 'x' })) && { delayOn: b._tsw.delayOn, delayOff: b._tsw.delayOff }, bsId);
    check('0.19.0 binary_sensor saves delay_on and delay_off to HA additional_options and reads them back',
      !!bsId && bsBack && bsBack.delayOn === '00:00:15' && bsBack.delayOff === '00:01:00', { bsId, bsBack });
    await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });

    // 6. "Other" entity type (event) saved through HA's template config flow and read back
    await el(page, (b) => b._twOpen({ custom: true }));
    await typeTpl(page, 'tw_cstate', "{{ 'single' if is_state('input_boolean.filter_due', 'on') else 'double' }}");
    await fbq(page, '.twdlg [data-key="tw-other"] > summary').click();
    await fbq(page, '.twdlg [data-act="tw-kind"][data-v="event"]').click();
    await fbq(page, '.twdlg input[name="tw_name"]').fill('Studio ring event');
    await fbq(page, '.twdlg input[name="tw_ex_event_types"]').fill("{{ ['single', 'double'] }}");
    await page.waitForTimeout(300);
    await fbq(page, '.twdlg [data-act="tw-save"]').click();
    const evId = await until(() => page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).find((k) => /^event\.studio_ring_event/.test(k)) || null), 20000);
    const evAttrs = evId && await page.evaluate((i) => document.querySelector('home-assistant').hass.states[i].attributes, evId);
    check('0.19.0 Other entity type (event) saves through HA template flow with event_types',
      !!evId && evAttrs && Array.isArray(evAttrs.event_types) && evAttrs.event_types.includes('single'), { evId, evAttrs });

    // 7. Existing YAML template helper (sensor.furnace_filter_status) reopens in YAML edit mode with its exact unique_id
    const yamlBack = await el(page, async (b) => (await b._twFromHelper({ key: 'sensor.furnace_filter_status', name: 'Furnace filter status' })) && {
      yamlEdit: b._tsw.yamlEdit, uid: b._tsw.uid, yaml: b._twYamlText(),
    });
    check('0.19.0 existing YAML template helper reopens in Studio in YAML edit mode preserving its unique_id',
      yamlBack && yamlBack.yamlEdit === true && yamlBack.uid === 'furnace_filter_status' && yamlBack.yaml.includes('unique_id: furnace_filter_status'), yamlBack);
    await el(page, (b) => { b._closeModal(); if (b._page && b._page.page === 'studio') b._pageToBoard(); });
  } finally {
    await ws(page, { type: 'input_select/delete', input_select_id: madeSel.id }).catch(() => {});
    await ctx.close();
  }
});

test('0.20.0 Replace entity / device: native ha-selector mounts, rewrites a real automation in Home Assistant, and Undo puts it back', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const madeBool = await ws(page, { type: 'input_boolean/create', name: 'Replace Target Flag' });
  const newEnt = 'input_boolean.' + madeBool.id;
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], newEnt), 6000);
  try {
    // Pick a UI automation in Garage and note an entity it references (input_boolean.auto_close)
    const auto = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
    const before = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
    const oldEnt = 'cover.garage_door';

    await el(page, (b, o) => b._repOpen({ from: o, scope: 'fn' }), oldEnt);
    const mountedEnt = await until(() => el(page, (b) => {
      const s = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_to_ent"] ha-selector');
      return s && s.selector && 'entity' in s.selector ? true : null;
    }), 10000);
    check('0.20.0 Replace dialog mounts Home Assistant\'s native ha-selector entity picker', mountedEnt === true, mountedEnt);

    // Switch briefly to Device mode to verify ha-selector device picker also mounts
    await fbq(page, '.repdlg [data-act="rep-mode"][data-v="device"]').click();
    const mountedDev = await until(() => el(page, (b) => {
      const s = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_from_dev"] ha-selector');
      return s && s.selector && 'device' in s.selector ? true : null;
    }), 10000);
    check('0.20.0 Device mode mounts Home Assistant\'s native ha-selector device picker', mountedDev === true, mountedDev);

    // Back to Entity mode, pick target via ha-selector value-changed, scan, apply, and verify live HA config + Undo
    await fbq(page, '.repdlg [data-act="rep-mode"][data-v="entity"]').click();
    await el(page, (b, [o, n]) => {
      const s1 = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_from_ent"] ha-selector');
      const s2 = b._$.page.querySelector('.repdlg .repesel[data-rep-sel="rep_to_ent"] ha-selector');
      if (s1) s1.dispatchEvent(new CustomEvent('value-changed', { detail: { value: o }, bubbles: true, composed: true }));
      if (s2) s2.dispatchEvent(new CustomEvent('value-changed', { detail: { value: n }, bubbles: true, composed: true }));
    }, [oldEnt, newEnt]);
    await repScanned(page);
    await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 15000);
    const hitAuto = await el(page, (b, a) => b._rep.plan.items.some((x) => x.id === a), auto);
    check('0.20.0 Dry-run scan finds the live automation referencing cover.garage_door', hitAuto === true, hitAuto);

    await fbq(page, '.repdlg [data-act="rep-apply"]').click();
    await until(() => el(page, (b) => (!b._page || b._page.page !== 'replace') || null), 15000);
    const updated = await until(async () => {
      const c = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
      return JSON.stringify(c).includes(newEnt) ? c : null;
    }, 15000);
    check('0.20.0 Apply rewrites the live automation in Home Assistant with the replacement entity ID', !!updated && !JSON.stringify(updated).includes(`"${oldEnt}"`), updated);

    await el(page, (b) => b._undo());
    const restored = await until(async () => {
      const c = (await ws(page, { type: 'automation/config', entity_id: auto })).config;
      return JSON.stringify(c) === JSON.stringify(before) ? c : null;
    }, 15000);
    check('0.20.0 Undo restores the live automation in Home Assistant to its exact prior config', !!restored, restored);
  } finally {
    await ws(page, { type: 'input_boolean/delete', input_boolean_id: madeBool.id }).catch(() => {});
    await ctx.close();
  }
});

test('0.20.1 Restoring a version keeps an automation renamed since under its new entity ID (other things may use it by now)', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  const OLD = GARAGE[1], NEW = 'automation.garage_left_open_renamed';
  const before = (await ws(page, { type: 'automation/config', entity_id: OLD })).config;
  // a version saved now, then the automation renamed in Home Assistant and its alias changed
  const vid = (await ws(page, { type: 'functions_board/version_save', label, name: 'Before rename', desc: '' })).id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: OLD, new_entity_id: NEW });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k] || null, NEW), 10000);
  await api(page, 'POST', `config/automation/config/${before.id}`, Object.assign({}, before, { alias: 'Renamed and edited' }));
  await el(page, async (b, l) => { b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries(); await b._open(l, true); }, label);
  // restore it
  await el(page, (b, id) => { b._verRestore(id); return true; }, vid);
  await fbq(page, '.modal [data-act="ver-restore-go"]').waitFor({ timeout: 15000 });
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000);
  const after = await api(page, 'GET', `config/automation/config/${before.id}`);
  const ids = await page.evaluate(([a, b]) => { const s = document.querySelector('home-assistant').hass.states; return { old: !!s[a], new: !!s[b] }; }, [OLD, NEW]);
  check('0.20.1 restored: the saved config is back, and the automation keeps the entity ID it was renamed to', after.alias === before.alias && ids.new && !ids.old, { alias: after.alias, ids });
  check('0.20.1 ... and it is still in the function', await hasLabel(page, NEW, label));
  await ctx.close();
});

// 0.37.1 (N01), on the real one: an automation renamed since, whose old entity id another automation has by now. The
// saved config goes to the automation it was saved from (by its id), and the other one is not written over.
test('0.37.1 Restoring a version never writes over another automation that has a saved one\'s old entity ID', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  const OLD = GARAGE[1], NEW = 'automation.garage_left_open_moved';
  const before = (await ws(page, { type: 'automation/config', entity_id: OLD })).config;
  const vid = (await ws(page, { type: 'functions_board/version_save', label, name: 'Before', desc: '' })).id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: OLD, new_entity_id: NEW });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k] || null, NEW), 10000);
  await api(page, 'POST', `config/automation/config/${before.id}`, Object.assign({}, before, { alias: 'Moved and edited' }));
  // another automation, made since, that Home Assistant gives the old entity id (it names entities by their alias)
  const oid = 'fbother' + Date.now(), other = { alias: before.alias, description: 'another one', triggers: [{ trigger: 'time', at: '03:00:00' }], conditions: [], actions: [{ delay: 1 }] };
  await api(page, 'POST', `config/automation/config/${oid}`, other);
  const got = await until(() => page.evaluate(([k, id]) => { const s = document.querySelector('home-assistant').hass.states[k]; return s && s.attributes.id === id ? true : null; }, [OLD, oid]), 10000).catch(() => null);
  check('0.37.1 (Home Assistant gave the new automation the old entity ID)', got === true);
  const reg = await regEntry(page, OLD);
  await ws(page, { type: 'config/entity_registry/update', entity_id: OLD, labels: [...new Set([...((reg && reg.labels) || []), label])] });
  await el(page, async (b, l) => { b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries(); await b._open(l, true); }, label);
  const who = await el(page, async (b, [l, id, k]) => { const v = await b._verGet(l, id); return b._identOf(k, v.snapshot.items[k]); }, [label, vid, OLD]);
  check('0.37.1 the saved automation is found by its id, under the entity ID it has now', who.state === 'renamed' && who.id === NEW && who.holder === OLD, who);
  await el(page, (b, id) => { b._verRestore(id); return true; }, vid);
  await fbq(page, '.modal [data-act="ver-restore-go"]').waitFor({ timeout: 15000 }).catch(() => {});
  await fbq(page, `.modal select.vextra[data-k="${OLD}"]`).selectOption('leave').catch(() => {});
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => el(page, (b) => b._$.modal.hidden || null), 30000).catch(() => {});
  const mine = await api(page, 'GET', `config/automation/config/${before.id}`), theirs = await api(page, 'GET', `config/automation/config/${oid}`);
  check('0.37.1 the other automation is as it was: not written over', theirs.description === 'another one' && theirs.triggers[0].at === '03:00:00' && theirs.actions.length === 1, theirs);
  check('0.37.1 ... and the saved config is back on the automation it was saved from', mine.alias === before.alias && JSON.stringify(mine.triggers) === JSON.stringify(before.triggers), { alias: mine.alias });
  await ctx.close();
});

// 0.32.0: Make this a setting on the real Home Assistant. A trigger's for (read through the board's template), a
// numeric_state condition's above and a time condition's after (each naming its helper) made settings: Home Assistant
// takes every config as written, and the automation runs on the helpers' values, changed live from Tune
test('0.32.0 Make this a setting: Home Assistant takes the configs, and runs on the helpers\' values', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const mk = async (type, name, more) => { const r = await ws(page, Object.assign({ type: type + '/create', name }, more || {})); return type + '.' + r.id; };
  const IN = await mk('input_boolean', 'Setting In'), OUT = await mk('input_boolean', 'Setting Out');
  const LEVEL = await mk('input_number', 'Setting Level', { min: 0, max: 100, step: 1 });
  await svc(page, 'input_number', 'set_value', { entity_id: LEVEL, value: 70 });
  const id = 'fbset' + Date.now(), A = 'automation.setting_test';
  await api(page, 'POST', 'config/automation/config/' + id, { alias: 'Setting test',
    triggers: [{ trigger: 'state', entity_id: IN, to: 'on', for: '00:00:30' }],
    conditions: [{ condition: 'numeric_state', entity_id: LEVEL, above: 50 }, { condition: 'time', after: '00:00:00' }],
    actions: [{ action: 'input_boolean.turn_on', target: { entity_id: OUT } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], A), 8000);
  const reg = await regEntry(page, A);
  await ws(page, { type: 'config/entity_registry/update', entity_id: A, labels: [...new Set([...(reg.labels || []), lid])] });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, A), 10000);
  // its three values pinned, then each made a setting from the function's Tune
  await el(page, async (b, a) => {
    const t = await b._tuneItem(b._model.nodes.get(a)), fs = b._tuneModel(t).fields;
    b._layout(b._model.label).pins = ['#for', '#above', '#after'].map((x) => ({ k: a, sig: fs.find((y) => y.f.sig && y.f.sig.endsWith(x)).f.sig }));
  }, A);
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  for (let i = 0; i < 3; i++) {
    // (0.37.0) Make this a setting is in a step's menu: the first step of this automation's that still offers it
    await until(() => el(page, (b, a) => {
      if (!b._dw.is('tune') || b._tune.mk) return null;
      for (const x of b._$.drawer.querySelectorAll(`.tune [data-act="tune-step"][data-k="${a}"]`)) {
        x.click();
        const it = b._menuEl && b._menuEl.querySelector('[data-act="tune-mkset"]');
        if (it) { it.click(); return true; }
        b._closeMenu();
      }
      return null;
    }, A), 15000);
    await until(() => el(page, (b) => (b._tune.mk && !b._$.drawer.querySelector('[data-act="tune-mk-ok"]').disabled) || null), 8000);
    await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
    await until(() => el(page, (b, n) => (!b._tune.mk && b._$.drawer.querySelectorAll('.tune .tset').length === n) || null, i + 1), 20000);
  }
  const cfg = await api(page, 'GET', 'config/automation/config/' + id);
  const forRef = cfg.triggers[0].for, above = cfg.conditions[0].above, after = cfg.conditions[1].after;
  const FOR = (/states\('(input_number\.[a-z0-9_]+)'\)/.exec(forRef) || [])[1];
  check('0.32.0 real HA: the for reads its helper through the board\'s template (in seconds, the old value to fall back on); above and after name theirs',
    !!FOR && forRef === `{{ states('${FOR}') | float(30) }}` && /^input_number\./.test(above) && /^input_datetime\./.test(after), cfg);
  const st0 = await states(page, [A, FOR, above, after]);
  check('0.32.0 real HA: Home Assistant took the config (the automation is on, not unavailable), and the helpers hold the values (30 s, 50, 00:00:00)',
    st0[A] === 'on' && +st0[FOR] === 30 && +st0[above] === 50 && st0[after] === '00:00:00', st0);
  const labels = (await regEntry(page, FOR)).labels || [];
  check('0.32.0 real HA: a helper made is labelled with the function', labels.includes(lid), labels);
  // live: for 1 s, and the automation turns the output on 1 s after the input
  const live = async (eid, v) => {
    await board(page).evaluate((b, [e, x]) => { const i = b._$.drawer.querySelector(`.tlive[data-eid="${e}"]`); i.value = String(x); i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }, [eid, v]);
    await until(async () => (+(await states(page, [eid]))[eid] === v) || null, 8000);
  };
  await live(FOR, 1);
  await svc(page, 'input_boolean', 'turn_on', { entity_id: IN });
  const on = await until(async () => ((await states(page, [OUT]))[OUT] === 'on') || null, 8000).catch(() => null);
  check('0.32.0 real HA: the trigger waits the helper\'s value, changed live from Tune (1 s, not 30)', !!on, await states(page, [IN, OUT, FOR]));
  // the threshold raised to 90 (the level is 70): the condition no longer passes
  await svc(page, 'input_boolean', 'turn_off', { entity_id: [IN, OUT] });
  await live(above, 90);
  await svc(page, 'input_boolean', 'turn_on', { entity_id: IN });
  await sleep(2500);
  check('0.32.0 real HA: the condition reads its threshold from the helper (90 now, the level 70: the output stays off)', (await states(page, [OUT]))[OUT] === 'off', await states(page, [IN, OUT, above]));
  check('0.32.0 real HA: no errors', page.logs.length === 0, page.logs);
  await api(page, 'DELETE', 'config/automation/config/' + id);
  await ctx.close();
});

// 0.37.0: templates not true in a while, on the real Home Assistant. A template binary sensor made through its setup
// and an automation with a template trigger: the integration notes both, keeps when the sensor turned on and when the
// template trigger started the automation, and Home health lists neither as quiet (they were just true); the run's
// source is what Home Assistant itself writes ("… via template").
// 0.39.0b3 Home Assistant's phone app draws edge to edge and hands the page its safe areas (--app-safe-area-inset-*);
// Home Assistant's frontend pads a custom panel by them. The board has to be as tall as what is left, or the page scrolls and
// takes the board's header off the top. This holds the board to what the frontend really does: if Home Assistant stops padding
// the panel (or pads it another way), this fails and the board's height rule is looked at again
test('0.39.0 In the phone app\'s safe areas, on Home Assistant\'s own frontend: the page is no taller than the screen', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 412, height: 860 } });
  await page.goto(BASE + '/functions');
  await ready(page);
  await fbq(page, '.board').waitFor({ timeout: 20000 });
  const fit = () => board(page).evaluate((b) => { const q = b.shadowRoot.querySelector('.board').getBoundingClientRect(), host = b.parentElement || b.getRootNode().host, cs = getComputedStyle(host);
    return { vh: window.innerHeight, page: document.documentElement.scrollHeight, board: [Math.round(q.top), Math.round(q.bottom)], pad: [cs.paddingTop, cs.paddingBottom], host: host.tagName.toLowerCase() }; });
  const f0 = await fit();
  await page.evaluate(() => { const h = document.documentElement; h.style.setProperty('--app-safe-area-inset-top', '40px'); h.style.setProperty('--app-safe-area-inset-bottom', '24px'); });
  await page.waitForTimeout(800);
  const f1 = await fit();
  check('0.39.0 Home Assistant pads a custom panel by the safe areas its app hands it (what the board\'s height goes by)', f0.pad.join() === '0px,0px' && f1.pad.join() === '40px,24px', { f0, f1 });
  check('0.39.0 ... and the board is as tall as what is left: the page is no taller than the screen', f0.page === f0.vh && f1.page === f1.vh && f1.board.join() === `40,${f1.vh - 24}`, { f0, f1 });
  await ctx.close();
});

test('0.37.0 Templates not true in a while: the integration hears a real template sensor turn on and a real template trigger fire', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const SRC = 'input_boolean.vacation_mode';
  await svc(page, 'input_boolean', 'turn_off', {}, { entity_id: SRC });
  // (names of this attempt's own: a second attempt must not read what the first left in the integration)
  const id = 'fb37_tw_' + Date.now().toString(36);
  const f0 = await api(page, 'POST', 'config/config_entries/flow', { handler: 'template' });
  const f1 = await api(page, 'POST', `config/config_entries/flow/${f0.flow_id}`, { next_step_id: 'binary_sensor' });
  await api(page, 'POST', `config/config_entries/flow/${f1.flow_id}`, { name: 'Away ' + id, state: `{{ is_state('${SRC}', 'on') }}` });
  await api(page, 'POST', 'config/automation/config/' + id, { alias: 'When away ' + id, triggers: [{ trigger: 'template', value_template: `{{ is_state('${SRC}', 'on') }}` }], actions: [] });
  const SENSOR = 'binary_sensor.away_' + id, AUTO = 'automation.when_away_' + id;
  await until(() => page.evaluate(([a, b]) => { const s = document.querySelector('home-assistant').hass.states; return (s[a] && s[b]) || null; }, [SENSOR, AUTO]), 20000);
  const watch = () => ws(page, { type: 'functions_board/template_watch' });
  // noted a moment after they appear (the integration looks ten seconds after something changes), not true yet
  const noted = await until(async () => { const w = await watch(); return w.sensors[SENSOR] && w.autos[AUTO] ? w : null; }, 30000).catch(() => null);
  check('0.37.0 real HA: the integration notes a new template binary sensor and a new automation, with when it first saw each',
    !!noted && noted.sensors[SENSOR].first > 0 && noted.sensors[SENSOR].on === null && noted.autos[AUTO].first > 0 && noted.autos[AUTO].fired === null, noted && { s: noted.sensors[SENSOR], a: noted.autos[AUTO] });
  check('0.37.0 real HA: ... and only template binary sensors: not an MQTT one, not a template sensor of another kind', !!noted && !Object.keys(noted.sensors).some((k) => /mailbox|furnace_filter_status/.test(k)), noted && Object.keys(noted.sensors));
  // the template turns true: the sensor's time and the automation's are kept
  await svc(page, 'input_boolean', 'turn_on', {}, { entity_id: SRC });
  const heard = await until(async () => { const w = await watch(); return w.sensors[SENSOR].on && w.autos[AUTO].fired ? w : null; }, 15000).catch(() => null);
  check('0.37.0 real HA: when the template turns true, the sensor\'s turning on and the automation\'s start by its template trigger are both kept',
    !!heard && heard.sensors[SENSOR].on >= heard.sensors[SENSOR].first && heard.autos[AUTO].fired >= heard.autos[AUTO].first && heard.now >= heard.autos[AUTO].fired, heard && { s: heard.sensors[SENSOR], a: heard.autos[AUTO] });
  // what Home Assistant itself writes for that run: the source the board reads from the logbook
  // (the recorder writes every few seconds: the row is there a moment after the run)
  const via = (rows) => rows.some((r) => r.entity_id === AUTO && typeof r.source === 'string' && / via template$/.test(r.source));
  const rows = (await until(async () => { const r = await ws(page, { type: 'logbook/get_events', start_time: new Date(Date.now() - 600000).toISOString(), entity_ids: [AUTO] }); return via(r) ? r : null; }, 30000, 500))
    || await ws(page, { type: 'logbook/get_events', start_time: new Date(Date.now() - 600000).toISOString(), entity_ids: [AUTO] });
  check('0.37.0 real HA: the run\'s source in the logbook ends "via template", as the board reads it', via(rows), rows.map((r) => r.source));
  // Home health reads it all and lists neither (both were just true)
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const truth = await until(() => el(page, (b) => (b._hh && b._hh.res && b._hh.res.truth) || null), 60000).catch(() => null);
  check('0.37.0 real HA: Home health reads what the integration kept and the recorder\'s week, and lists neither as not true in a while',
    !!truth && !truth.off && truth.n >= 2 && !truth.list.some((x) => x.id === SENSOR || x.id === AUTO), truth && { n: truth.n, list: truth.list.map((x) => x.id), missed: truth.missed });
  check('0.37.0 real HA: no errors', page.logs.length === 0, page.logs);
  await svc(page, 'input_boolean', 'turn_off', {}, { entity_id: SRC });
  await api(page, 'DELETE', 'config/automation/config/' + id);
  await ctx.close();
});


// (0.37.0, the rebuild's fifth phase) the board's worker on a real Home Assistant: served by the integration beside
// the rest of the board, it starts, and the layout and routes it gives are the page's own. The test home's functions
// are small, so the worker is forced on for this one.
test('0.37.0 Off the page: Home Assistant serves the board\'s worker, and its layout and routes are the page\'s own', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await el(page, (b) => b._olSet('board'));
  const warns = [];
  page.on('console', (m) => { if (m.type() === 'warning' && /layout worker/.test(m.text())) warns.push(m.text()); });
  const snap = () => el(page, (b) => ({ pos: [...b._model.nodes.values()].map((n) => [n.key, n.x, n.y]).sort((a, c) => a[0].localeCompare(c[0])), routes: b._ortho ? b._ortho.ids.map((id, i) => [id, b._ortho.routes[i]]).sort((a, c) => a[0].localeCompare(c[0])) : null }));
  const own = await snap();
  const usual = await el(page, (b) => ({ worker: !!b._off._w, broken: b._off.broken }));
  check('0.37.0 real HA: a usual function makes no worker', !usual.worker && !usual.broken, usual);
  const far = await el(page, async (b, label) => {
    b._offMode = 'always'; b._lays.clear(); b._ways.clear();
    const asked = []; const run = b._off.run.bind(b._off); b._off.run = (kind, job, o) => { asked.push(kind); return run(kind, job, o); };
    await b._open(label, true);
    await new Promise((r) => { const c = () => (b._routeWant || b._layFlight.size ? setTimeout(c, 10) : r()); c(); });
    return { asked, worker: !!b._off._w, broken: b._off.broken, mode: b._offMode };
  }, garage);
  check('0.37.0 real HA: the worker starts from the integration\'s own static path and is asked the layout and the routes', far.worker && !far.broken && far.mode === 'always' && far.asked.includes('lay') && far.asked.includes('route') && warns.length === 0, { far, warns });
  const got = await snap();
  check('0.37.0 real HA: the layout and the routes it gives are the page\'s own', JSON.stringify(got.pos) === JSON.stringify(own.pos) && JSON.stringify(got.routes) === JSON.stringify(own.routes) && got.routes.length > 0, { pos: got.pos.length, routes: got.routes && got.routes.length });
  check('0.37.0 real HA: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0b9) Edit: a step opens as Home Assistant's own editor, in place. What the board assumes of that editor is held
// here on the real one: it loads with its labels, opening changes nothing (for every step in the differential corpus),
// an edit made in it comes back as a step Home Assistant takes, and the automation saved from it runs.
const deepAll = (root, sel, acc = [], n = 0) => { if (!root || n > 12) return acc; for (const x of root.querySelectorAll('*')) { if (x.matches(sel)) acc.push(x); if (x.shadowRoot) deepAll(x.shadowRoot, sel, acc, n + 1); } return acc; };
test('0.37.0 Edit: Home Assistant\'s own editor for a step, on the real one: its labels, opening changes nothing, an edit made there is saved and the automation runs on it', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const mk = async (type, name, more) => { const r = await ws(page, Object.assign({ type: type + '/create', name }, more || {})); return type + '.' + r.id; };
  const IN = await mk('input_boolean', 'Edit In'), OUT = await mk('input_boolean', 'Edit Out'), OTHER = await mk('input_boolean', 'Edit Other');
  const id = 'fbed' + Date.now(), A = 'automation.edit_test', TPL = '{{ true }}';
  // (a helper made again under a name it had before starts as it was left: off, whatever an earlier run did)
  await svc(page, 'input_boolean', 'turn_off', { entity_id: [IN, OUT, OTHER] });
  await until(async () => { const st = await states(page, [IN, OUT]); return st[IN] === 'off' && st[OUT] === 'off' ? true : null; }, 8000);
  const CFG = { alias: 'Edit test', triggers: [{ trigger: 'state', entity_id: IN, to: 'on' }], conditions: [TPL], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: OUT } }, { delay: '00:00:01' }] };
  await api(page, 'POST', 'config/automation/config/' + id, CFG);
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], A), 8000);
  const reg = await regEntry(page, A);
  await ws(page, { type: 'config/entity_registry/update', entity_id: A, labels: [...new Set([...(reg.labels || []), lid])] });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, A), 10000);
  await el(page, (b, k) => { b._select(k); return b._openTune(b._model.nodes.get(k)); }, A);
  await fbq(page, '.drawer .tune .taddbox ha-selector').first().waitFor({ state: 'attached', timeout: 20000 });
  const adds = await until(() => el(page, (b) => { const t = [...b._$.drawer.querySelectorAll('.tune .taddbox')].map((x) => x.textContent + [...(x.firstElementChild.shadowRoot ? x.firstElementChild.shadowRoot.querySelectorAll('*') : [])].length); return t.length === 3 ? t.length : null; }), 8000).catch(() => null);
  const addWords = await page.evaluate((fn) => { const deepAll = eval(fn), all = deepAll; const fb = all(document.querySelector('home-assistant').shadowRoot, 'functions-board')[0]; return [...fb._$.drawer.querySelectorAll('.tune .taddbox')].map((x) => all(x.firstElementChild.shadowRoot, 'ha-button').map((y) => y.textContent.trim()).filter(Boolean).join()); }, '(' + deepAll.toString() + ')');
  check('0.37.0 real HA: under When, Only if and Then is Home Assistant\'s own Add, in its own words', adds === 3 && /trigger/i.test(addWords[0]) && /condition/i.test(addWords[1]) && /action/i.test(addWords[2]), addWords);
  // every step opened
  await el(page, (b) => { [...b._$.drawer.querySelectorAll('.tune .tline [data-act="tune-st-open"]')].forEach((x) => { b._tuneOpen(x.dataset.k).add(x.dataset.p); }); b._tuneDraw(); });
  await fbq(page, '.drawer .tune .tstepbox ha-selector').first().waitFor({ state: 'attached', timeout: 20000 });
  const rows = await until(() => page.evaluate((fn) => { const deepAll = eval(fn), all = deepAll; const fb = all(document.querySelector('home-assistant').shadowRoot, 'functions-board')[0]; const boxes = [...fb._$.drawer.querySelectorAll('.tune .tstepbox')]; const r = boxes.map((x) => { const p = all(x.firstElementChild.shadowRoot || x, 'ha-expansion-panel')[0]; return p ? { open: !!p.expanded, text: all(x.firstElementChild.shadowRoot, 'ha-automation-trigger-editor, ha-automation-condition-editor, ha-automation-action-editor').length } : null; }); window.__fbRows = r; return r.length === 4 && r.every((y) => y && y.open && y.text > 0) ? r : null; }, '(' + deepAll.toString() + ')'), 20000).catch(() => null);
  check('0.37.0 real HA: each step opened is Home Assistant\'s own row for it, opened for you, with its editor inside', !!rows && rows.length === 4, rows || await page.evaluate(() => window.__fbRows));
  const labels = await page.evaluate((fn) => { const deepAll = eval(fn), all = deepAll; const fb = all(document.querySelector('home-assistant').shadowRoot, 'functions-board')[0]; const box = fb._$.drawer.querySelector('.tune .tstepbox'); const txt = []; const walk = (root) => { for (const n of root.childNodes) { if (n.nodeType === 3 && n.textContent.trim()) txt.push(n.textContent.trim()); else if (n.nodeType === 1 && n.localName !== 'style') { if (n.shadowRoot) walk(n.shadowRoot); walk(n); } } }; walk(box.firstElementChild.shadowRoot); return txt.join(' | ').slice(0, 1500); }, '(' + deepAll.toString() + ')');
  check('0.37.0 real HA: its fields are labelled in Home Assistant\'s own words (the board loaded them)', /Entity/.test(labels) && /For/.test(labels) && !/ui\.panel\.config/.test(labels), labels);
  await sleep(1500);
  const quiet = await el(page, (b, k) => { const t = b._tuneItemOf(k); return { same: t.draft === t.base, foot: b._$.drawer.querySelector('.tfoot').textContent }; }, A);
  check('0.37.0 real HA: opening every step changed nothing (the bare template condition included)', quiet.same && /Nothing changed yet/.test(quiet.foot), quiet);
  // an edit made in Home Assistant's editor: the trigger's entity picked through... its own state control ("Is not" on To)
  const box0 = fbq(page, '.drawer .tune .tstepbox').first();
  await box0.getByText('Is not').nth(1).click();
  const d1 = await until(() => el(page, (b, k) => { const t = b._tuneItemOf(k), x = (t.draft.triggers || [])[0]; return t.draft !== t.base ? { trig: x, cond: t.draft.conditions[0], acts: t.draft.actions === t.base.actions, foot: b._$.drawer.querySelector('.tfoot').textContent } : null; }, A), 8000).catch(() => null);
  check('0.37.0 real HA: an edit made in it comes back as that one step, changed as Home Assistant writes it; the steps not touched are the very objects read', !!d1 && Array.isArray(d1.trig.not_to) && d1.trig.not_to[0] === 'on' && d1.trig.to === undefined && d1.cond === TPL && d1.acts && /1 change|2 changes/.test(d1.foot), d1);
  const ok = d1 ? await ws(page, { type: 'validate_config', triggers: [d1.trig] }) : null;
  check('0.37.0 real HA: Home Assistant takes the step as it came back', !!ok && ok.triggers.valid === true, ok);
  // saved through the board's one way to change things, and it runs on what was saved
  await fbq(page, '.drawer [data-act="tune-keep"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), A);
  const stored = await until(async () => { const c = await api(page, 'GET', 'config/automation/config/' + id); return c.triggers[0].not_to ? c : null; }, 10000).catch(() => api(page, 'GET', 'config/automation/config/' + id));
  await sleep(800);
  check('0.37.0 real HA: saved, Home Assistant has the step as edited and the rest exactly as it was written (the bare template still bare)', !!stored && JSON.stringify(stored.triggers[0].not_to) === '["on"]' && stored.conditions[0] === TPL && JSON.stringify(stored.actions) === JSON.stringify(CFG.actions), stored);
  await svc(page, 'input_boolean', 'turn_on', { entity_id: IN });
  await sleep(1200);
  const s1 = (await states(page, [OUT]))[OUT];
  await svc(page, 'input_boolean', 'turn_off', { entity_id: IN });
  const s2 = await until(async () => ((await states(page, [OUT]))[OUT] === 'on' ? 'on' : null), 8000).catch(() => null);
  check('0.37.0 real HA: the automation runs on it: turning on no longer starts it ("is not on"), turning off does', s1 === 'off' && s2 === 'on', { s1, s2 });
  await el(page, (b) => b._undo());
  const back = await until(async () => { const c = await api(page, 'GET', 'config/automation/config/' + id); return c.triggers[0].to === 'on' ? c : null; }, 8000).catch(() => null);
  check('0.37.0 real HA: Undo puts the automation back as it was written', !!back && JSON.stringify(back.triggers) === JSON.stringify(CFG.triggers), back);

  // what the board assumes of the editor, for every step in the differential corpus: handed a step and left alone, it
  // says nothing back, or only what the board knows to be no edit (the same step; a bare template written out)
  const corpus = require('../diff/corpus');
  const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
  const seen = new Set(), steps = [];
  for (const sc of corpus) for (const cfg of Object.values(sc.automations || {})) for (const [sec, v] of [['trigger', cfg.triggers || cfg.trigger], ['condition', cfg.conditions || cfg.condition], ['action', cfg.actions || cfg.action || cfg.sequence]]) for (const x of list(v)) { const k = sec + JSON.stringify(x); if (!seen.has(k)) { seen.add(k); steps.push([sec, x]); } }
  const said = await el(page, async (b, steps) => {
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;overflow:auto;opacity:0;pointer-events:none';
    b.shadowRoot.appendChild(host);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
    for (let i = 0; i < steps.length; i += 40) {
      host.innerHTML = '';
      steps.slice(i, i + 40).forEach(([sec, v], j) => { const e = document.createElement('ha-selector'); e.hass = b._hass; e.selector = { [sec]: {} }; e.value = [v]; e.addEventListener('value-changed', (ev) => { ev.stopPropagation(); out.push({ i: i + j, now: JSON.parse(JSON.stringify(ev.detail.value)) }); }); host.appendChild(e); });
      await wait(2500);
    }
    host.remove();
    return out;
  }, steps);
  const { stepSame } = require('../lib/board-lib');
  const edits = said.filter((x) => !stepSame({ s: [steps[x.i][1]] }, ['s', 0], x.now)).map((x) => ({ was: steps[x.i][1], now: x.now }));
  // The editor's own housekeeping when it opens a step, as known on 2026.12: an MQTT trigger's topic moved under
  // options, and an action given its fields' defaults (data: { stop_actions: true }). The board takes nothing the
  // editor says before someone has touched the step (the board suite holds that), so neither is an edit; anything
  // else coming back unasked would be news, and fails here
  const mqtt = (e) => e.was && e.was.trigger === 'mqtt' && e.now.length === 1 && e.now[0].options && e.now[0].options.topic === e.was.topic;
  const dflt = (e) => e.was && typeof e.was.action === 'string' && e.now.length === 1 && e.now[0].action === e.was.action && JSON.stringify(e.now[0].target) === JSON.stringify(e.was.target) && Object.keys(e.now[0]).every((k) => k === 'data' || JSON.stringify(e.now[0][k]) === JSON.stringify(e.was[k])) && Object.entries(e.was.data || {}).every(([k, v]) => JSON.stringify(e.now[0].data[k]) === JSON.stringify(v));
  const news = edits.filter((e) => !mqtt(e) && !dflt(e));
  check(`0.37.0 real HA: every step of the differential corpus (${steps.length}) handed to Home Assistant's editor and left alone says nothing back but its known housekeeping (an MQTT topic moved under options, an action given its defaults)`, steps.length > 100 && news.length === 0, news.slice(0, 5));
  check('0.37.0 real HA Edit: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0b10) Edit, the rest, on the real Home Assistant: a helper set up through a form in Settings is edited in Home
// Assistant's own options form for it (labelled in its words, changed through its own field, saved by answering its
// options flow, Undo); a blueprint automation says what it does and Take control makes it an automation of its own.
test('0.37.0 Edit, the rest, on the real one: a setup-flow helper in Home Assistant\'s own options form; a blueprint\'s What it does and Take control', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const label = async (id) => { const reg = await regEntry(page, id); await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [...new Set([...(reg.labels || []), lid])] }); await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, id), 10000); };
  // a min/max helper, made as Settings makes one
  const nums = await page.evaluate(() => Object.values(document.querySelector('home-assistant').hass.states).filter((s) => s.entity_id.startsWith('sensor.') && isFinite(parseFloat(s.state))).map((s) => s.entity_id).slice(0, 2));
  const f0 = await api(page, 'POST', 'config/config_entries/flow', { handler: 'min_max', show_advanced_options: false });
  const made = await api(page, 'POST', 'config/config_entries/flow/' + f0.flow_id, { name: 'Edit warmest', entity_ids: nums, type: 'max', round_digits: 2 });
  const entry = made.result.entry_id, G = 'sensor.edit_warmest';
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], G), 10000);
  await label(G);
  await el(page, (b, k) => { b._select(k); return b._openTune(b._model.nodes.get(k)); }, G);
  await fbq(page, '.drawer .tune .tformbox ha-form').first().waitFor({ state: 'attached', timeout: 20000 });
  await sleep(2000);
  const words = await page.evaluate((fn) => { const deepAll = eval(fn); const fb = deepAll(document.querySelector('home-assistant').shadowRoot, 'functions-board')[0]; const box = fb._$.drawer.querySelector('.tune .tformbox'); const txt = []; const walk = (root) => { for (const n of root.childNodes) { if (n.nodeType === 3 && n.textContent.trim()) txt.push(n.textContent.trim()); else if (n.nodeType === 1 && n.localName !== 'style') { if (n.shadowRoot) walk(n.shadowRoot); walk(n); } } }; walk(box.firstElementChild.shadowRoot); const t = fb._tuneItemOf(fb._tune.cur.items[0].key); return { text: txt.join(' | ').slice(0, 800), names: (t.schema || []).map((x) => x.name), kind: t.kind, same: t.draft === t.base, base: t.base, foot: fb._$.drawer.querySelector('.tfoot').textContent }; }, '(' + deepAll.toString() + ')');
  check('0.37.0 real HA: a min/max helper\'s Edit is Home Assistant\'s own options form: its fields, labelled in Home Assistant\'s own words (not by their keys)', words.kind === 'entry' && words.names.includes('round_digits') && words.names.includes('type') && words.text.length > 20 && !/round_digits|entity_ids/.test(words.text), words);
  check('0.37.0 real HA: opening the form changed nothing, and it holds what the helper has', words.same && words.base.type === 'max' && +words.base.round_digits === 2 && /Nothing changed yet/.test(words.foot), words);
  // a change made in the form itself: the precision, typed into its own number field
  const num = fbq(page, '.drawer .tune .tformbox').locator('input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]').last();
  await num.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('0');
  await page.keyboard.press('Tab');
  const d1 = await until(() => el(page, (b, k) => { const t = b._tuneItemOf(k); return t.draft !== t.base ? { draft: t.draft, foot: b._$.drawer.querySelector('.tfoot').textContent } : null; }, G), 8000).catch(() => null);
  check('0.37.0 real HA: a change typed into the form\'s own field is the unsaved change', !!d1 && +d1.draft.round_digits === 0 && d1.draft.type === 'max' && /1 change/.test(d1.foot), d1);
  await fbq(page, '.drawer [data-act="tune-keep"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), G);
  const read = () => el(page, (b, e) => b._w.flowRead(e, { optional: 'read by the test', fallback: null }).then((r) => r && r.values), entry);
  const s1 = await until(async () => { const v = await read(); return v && +v.round_digits === 0 ? v : null; }, 10000).catch(() => null);
  check('0.37.0 real HA: Save answers the helper\'s options form: Home Assistant has the new precision, the rest as it was', !!s1 && s1.type === 'max' && JSON.stringify(s1.entity_ids) === JSON.stringify(nums), s1);
  await sleep(800);
  await el(page, (b) => b._undo());
  const s2 = await until(async () => { const v = await read(); return v && +v.round_digits === 2 ? v : null; }, 10000).catch(() => null);
  check('0.37.0 real HA: Undo answers it with what it had', !!s2, s2);

  // a blueprint automation: what it does, as Home Assistant fills its blueprint in; Take control
  const BP = 'automation.backyard_motion_light', bid = '4001';
  const before = await api(page, 'GET', 'config/automation/config/' + bid);
  await label(BP);
  await el(page, (b, k) => { b._select(k); return b._openTune(b._model.nodes.get(k)); }, BP);
  const does = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.tune .tbpd'); const l = s ? [...s.querySelectorAll('.tline .tlt')].map((x) => x.textContent) : []; return l.length ? l : null; }), 15000).catch(() => null);
  check('0.37.0 real HA: a blueprint automation says what it does, from Home Assistant\'s own filling in of its blueprint', !!before.use_blueprint && !!does && does.length >= 2, { does, bp: before.use_blueprint && before.use_blueprint.path });
  await fbq(page, '.drawer .tune [data-act="tune-bp-ask"]').click();
  await fbq(page, '.drawer .tune [data-act="tune-bp-take"]').click();
  const own = await until(async () => { const c = await api(page, 'GET', 'config/automation/config/' + bid); return c.use_blueprint ? null : c; }, 10000).catch(() => null);
  const ok = own ? await ws(page, { type: 'validate_config', triggers: own.triggers || own.trigger, actions: own.actions || own.action }) : null;
  const st = (await states(page, [BP]))[BP];
  check('0.37.0 real HA: Take control saves it as an automation of its own that Home Assistant takes and loads: its steps, its name, no blueprint', !!own && (own.alias === before.alias) && !!(own.triggers || own.trigger) && !!(own.actions || own.action) && !!ok && ok.triggers.valid && ok.actions.valid && (st === 'on' || st === 'off'), { own, ok, st });
  const steps = await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelectorAll('.tune .tgrp .tline [data-act="tune-st-open"]').length) || null), 10000).catch(() => null);
  check('0.37.0 real HA: ... and its Edit then has its steps to open and change', steps >= 2, steps);
  await sleep(800);
  await el(page, (b) => b._undo());
  const back = await until(async () => { const c = await api(page, 'GET', 'config/automation/config/' + bid); return c.use_blueprint ? c : null; }, 10000).catch(() => null);
  check('0.37.0 real HA: Undo puts the blueprint back, with its inputs', !!back && JSON.stringify(back.use_blueprint) === JSON.stringify(before.use_blueprint), back);
  check('0.37.0 real HA Edit, the rest: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 Template Studio on the real one: Home Assistant\'s own editor and pickers, Explain beside Custom Jinja, a run\'s values, What if', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const haIn = (sel) => el(page, (b, s) => { const box = b._$.page.querySelector(s) || b._$.modal.querySelector(s); return !!(box && box.firstElementChild && box.firstElementChild.tagName === 'HA-SELECTOR'); }, sel);
  // ---- Custom Jinja: Home Assistant's template editor, with what Explain says of it beside it
  // (the light off, so its colour temperature is none whatever an earlier test left it as)
  await svc(page, 'light', 'turn_off', { entity_id: 'light.bed_light' });
  await until(() => page.evaluate(() => { const st = document.querySelector('home-assistant').hass.states['light.bed_light']; return (st && st.state === 'off' && st.attributes.color_temp_kelvin == null) || null; }), 10000).catch(() => null);
  await el(page, (b) => b._twOpen({ custom: true, customState: "{{ state_attr('light.bed_light', 'color_temp_kelvin') / 100 > 20 }}" }));
  await until(() => haIn('.twdlg .selbox[data-tw-sel="tw_cstate"]').then((x) => x || null), 20000).catch(() => null);
  await until(() => el(page, (b) => (b._$.page.querySelector('.twdlg .txin [data-act="tw-fix"]') && b._$.page.querySelector('.twdlg .txin .txsteps li')) || null), 15000).catch(() => null);
  const c0 = await el(page, (b) => { const p = b._$.page; return { sum: (p.querySelector('.txin .txsum') || {}).textContent || '', traps: [...p.querySelectorAll('.txin .txtrap')].map((x) => x.textContent), type: b._tsw.customType, live: b._tsw.live && b._tsw.live.state }; });
  check('0.37.0 (rc2) real HA: Custom Jinja is Home Assistant\'s own template editor, with the sentence, the steps and the traps of Explain beside it',
    (await haIn('.twdlg .selbox[data-tw-sel="tw_cstate"]')) && /divided by 100/.test(c0.sum) && c0.traps.some((t) => /gives none while/.test(t)), c0);
  await fbq(page, '.twdlg .txin [data-act="tw-fix"]').first().click();
  await until(() => el(page, (b) => (b._tsw.live && b._tsw.live.state && !b._tsw.live.state.error && /float\(0\)/.test(b._tsw.customState)) || null), 15000).catch(() => null);
  const c1 = await el(page, (b) => ({ state: b._tsw.customState, type: b._tsw.customType, live: b._tsw.live && b._tsw.live.state, traps: b._$.page.querySelectorAll('.txin .txtrap').length }));
  check('0.37.0 (rc2) real HA: an attribute in a sum stops Home Assistant while the attribute is none; its fix renders, and the result type follows what it gives (on or off)',
    !!(c0.live && c0.live.error) && c1.state === "{{ state_attr('light.bed_light', 'color_temp_kelvin') | float(0) / 100 > 20 }}" && c1.live && c1.live.result === false && c1.type === 'bool' && c1.traps === 0, { c0: c0.live, c1 });
  // typed into Home Assistant's editor
  await fbq(page, '.twdlg .selbox[data-tw-sel="tw_cstate"]').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type("{{ states('counter.filter_countdown') | float(0) + 1 }}");
  await until(() => el(page, (b) => (b._tsw.live && b._tsw.live.state && typeof b._tsw.live.state.result === 'number' && b._tsw.customType === 'number') || null), 15000).catch(() => null);
  const c2 = await el(page, (b) => ({ state: b._tsw.customState, type: b._tsw.customType, live: b._tsw.live && b._tsw.live.state }));
  check('0.37.0 (rc2) real HA: what is typed into Home Assistant\'s editor is the template, rendered as it changes (a number now)',
    c2.state === "{{ states('counter.filter_countdown') | float(0) + 1 }}" && c2.type === 'number' && typeof c2.live.result === 'number', c2);
  // What if: each entity it reads as unavailable, worked out by Home Assistant
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .txin [data-act="tx-wi-open"]') || null), 10000).catch(() => null);
  await fbq(page, '.twdlg .txin [data-act="tx-wi-open"]').click();
  await fbq(page, '.twdlg .txin [data-act="tx-wi-run"]').click();
  const wi = await until(() => el(page, (b) => { const r = b._tsw.cx && b._tsw.cx.wi && b._tsw.cx.wi.rows; return r && r.length && r.every((x) => x.res) ? r : null; }), 15000).catch(() => null);
  check('0.37.0 (rc2) real HA: What if gives the result with what it reads unavailable (0 + 1 here), nothing in the home changed',
    !!wi && wi.length === 1 && wi[0].id === 'counter.filter_countdown' && wi[0].res.ok && wi[0].res.value === 1 && (await states(page, ['counter.filter_countdown']))['counter.filter_countdown'] !== 'unavailable', wi);
  // back to the questions: this isn't a template they make, so it stays
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await sleep(1500);
  check('0.37.0 (rc2) real HA: a template the questions don\'t make is kept under Custom Jinja, and says so', /float\(0\) \+ 1/.test(await el(page, (b) => b._tsw.customState)) && /still under Custom Jinja/.test(await el(page, (b) => (b._$.toast || {}).textContent || '')));

  // ---- the questions: Home Assistant's pickers, and the helper it has for this
  await el(page, (b) => b._twOpen({ goal: 'number' }));
  await el(page, (b) => b._twBy('entities'));
  await until(() => haIn('.twdlg .selbox[data-tw-sel="tw_pick_many"]').then((x) => x || null), 15000).catch(() => null);
  const picker = await haIn('.twdlg .selbox[data-tw-sel="tw_pick_many"]');
  await el(page, (b) => b._twChange({ name: 'tw_pick_many', value: ['counter.filter_countdown', 'input_number.garage_minutes'] }));
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .twbetter') || null), 8000).catch(() => null);
  const better = await el(page, (b) => { const x = b._$.page.querySelector('.twdlg .twbetter [data-act="tw-better"]'); return { v: x && x.dataset.v, chips: b._$.page.querySelectorAll('.twdlg [data-act="tw-ent"]').length, made: b._twMade() && b._twMade().state }; });
  check('0.37.0 (rc2) real HA: entities are picked in Home Assistant\'s own picker; a number from several sensors says Home Assistant has a helper for it',
    picker && better.chips === 0 && better.v === 'min_max' && /average/.test(better.made || ''), better);
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  // ---- Explain: what only a run gives, from the automation's last run
  const AID = 'fb37_trig', AK = 'automation.fb37_trig';
  await api(page, 'POST', 'config/automation/config/' + AID, { id: AID, alias: 'FB37 trig', triggers: [{ trigger: 'state', entity_id: 'input_boolean.garage_auto_close' }], actions: [{ action: 'persistent_notification.create', data: { message: "{{ trigger.to_state.state }} and {{ states('counter.filter_countdown') | float(0) + 1 }}" } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], AK), 10000);
  const reg = await regEntry(page, AK);
  await ws(page, { type: 'config/entity_registry/update', entity_id: AK, labels: [...new Set([...(reg.labels || []), lid])] });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, AK), 15000);
  const was = (await states(page, ['input_boolean.garage_auto_close']))['input_boolean.garage_auto_close'];
  await svc(page, 'input_boolean', 'toggle', { entity_id: 'input_boolean.garage_auto_close' });
  await until(() => ws(page, { type: 'trace/list', domain: 'automation', item_id: AID }).then((l) => (l && l.length) || null), 10000);
  await el(page, (b, k) => b._txFromBox(k), AK);
  await until(() => el(page, (b) => (b._tx && b._tx.now && b._tx.ex) || null), 15000);
  const x0 = await el(page, (b) => ({ needs: b._tx.ex.needs, now: b._tx.now, said: (b._$.modal.querySelector('.txnow') || {}).textContent || '', bad: !!b._$.modal.querySelector('.txnow.txbadv'), ed: !!b._$.modal.querySelector('.txedbox ha-selector') }));
  check('0.37.0 (rc2) real HA: a template that reads trigger says it has a value only while it runs (no red error), in Home Assistant\'s editor',
    JSON.stringify(x0.needs) === '["trigger"]' && !!x0.now.error && /only while it runs/.test(x0.said) && !x0.bad && x0.ed, x0);
  await fbq(page, '.txdlg [data-act="tx-vars-run"]').click();
  const x1 = await until(() => el(page, (b) => (b._tx.vars && b._tx.now && !b._tx.now.error ? { now: b._tx.now.result, note: b._tx.varsNote, vals: Object.values(b._tx.values).map((v) => v.text) } : null)), 15000).catch(() => null);
  // (the counter as it is now: an earlier test may have counted it down)
  const to = was === 'on' ? 'off' : 'on', count = Number((await states(page, ['counter.filter_countdown']))['counter.filter_countdown']);
  // (0.37.2, N48: the note says they are the values as the run ended)
  check('0.37.0 (rc2) real HA: Use its last run gives it that run\'s trigger: the whole template and each step have their values',
    !!x1 && x1.now === `${to} and ${(count + 1).toFixed(1)}` && /Using the values its run at .+ ended with/.test(x1.note) && x1.vals.includes(to), { x1, to, count });
  await el(page, (b) => b._closeModal());
  await svc(page, 'input_boolean', 'turn_' + was, { entity_id: 'input_boolean.garage_auto_close' });
  check('0.37.0 (rc2) real HA Template Studio: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});
