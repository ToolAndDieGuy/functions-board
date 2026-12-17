// Regress cases on the fake Home Assistant (layer 3): one per fixed bug or new behaviour, named by the version it
// shipped in, for what needs no real Home Assistant (moved here from tests/e2e/regress.test.js in 0.9.1; the ones that
// do need it stay there). FB_ONLY=<pattern> runs only the cases whose names match.
const path = require('path');
const { chromium, BASE, SHOTS, session, ws, svc, states, ready, fbq, board, barAct, barItem, panelFor, moreMenu, until, suite, reset, importAll, openFn, sleep } = require('./helpers');
const { test: pwTest } = require('./fixtures');
const only = process.env.FB_ONLY ? new RegExp(process.env.FB_ONLY, 'i') : null;
const test = (name, fn) => (only && !only.test(name) ? pwTest.skip(name, () => {}) : pwTest(name, fn));
const { check, done } = suite('board-regress');
const { routeCheck } = require('../e2e/routecheck');
const { hopCheck } = require('../e2e/hopcheck');
const { checkDialog } = require('./dialogcheck');
const GARAGE = ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer'];

async function imported(browser, opts) {
  const s = await session(browser, 'owner', opts);
  await importAll(s.page);
  return s;
}
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
// (0.37.0) a narrow board opens on the list: a test about the canvas there asks for the board, as a person would
const onBoard = (page) => el(page, (b) => b._olSet('board'));
// (0.36.11) a person presses Undo after the board says a change is done, never before it has heard the answer: a test
// waits the same way (the newest undo step named so; the toast saying so; the state the board holds), not for the
// fake Home Assistant to have the change, which under jitter is earlier
const stepNamed = (page, re, ms = 10000) => until(() => el(page, (b, src) => { const st = b._undoStack[b._undoStack.length - 1]; return st && new RegExp(src).test(st.text || '') ? st.text : null; }, re.source), ms).catch(() => null);
const toastSaid = (page, re, ms = 10000) => until(() => el(page, (b, src) => (!b._$.toast.hidden && new RegExp(src, 'i').test(b._$.toast.textContent) ? b._$.toast.textContent : null), re.source), ms).catch(() => null);
const holds = (page, id, state, ms = 10000) => until(() => el(page, (b, [i, v]) => ((b._hass.states[i] || {}).state === v) || null, [id, state]), ms).catch(() => null);
// Replace looks by itself once both are picked (0.21.0: no Preview button): wait until it has
const repScanned = (page) => until(() => board(page).evaluate((b) => (b._rep && b._rep.plan && !b._rep.scanning) || null), 15000);
const store = async (page) => (await ws(page, { type: 'functions_board/get' })).data;
const regEntry = (page, id) => ws(page, { type: 'config/entity_registry/get', entity_id: id });
const regWhenThere = async (page, id) => ((await page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], id)) ? regEntry(page, id).catch(() => null) : null);
const hasLabel = async (page, id, label) => { const r = await regWhenThere(page, id); return !!r && (r.labels || []).includes(label); };
// Tune (0.37.0): a step's menu (its ⋮), then the item in it; a step's line by its path
const tline = (p) => `.drawer .tune .tline[data-key='${JSON.stringify(p)}']`;
const stepAct = async (page, p, act, more = '') => {
  await el(page, (b, sel) => { const x = b._$.drawer.querySelector(sel + ' [data-act="tune-step"]'); if (x) x.click(); }, tline(p));
  await until(() => el(page, (b, a) => !!(b._menuEl && b._menuEl.querySelector(a)) || null, `[data-act="${act}"]${more}`), 3000);
  await el(page, (b, a) => b._menuEl.querySelector(a).click(), `[data-act="${act}"]${more}`);
};
const stepMenu = async (page, p) => {
  await el(page, (b, sel) => { const x = b._$.drawer.querySelector(sel + ' [data-act="tune-step"]'); if (x) x.click(); }, tline(p));
  const items = await el(page, (b) => (b._menuEl ? [...b._menuEl.querySelectorAll('[data-act]')].map((x) => ({ act: x.dataset.act, text: x.textContent, off: x.disabled })) : []));
  await el(page, (b) => b._closeMenu());
  return items;
};
const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b).catch((e) => { throw new Error(m + ' ' + p + ': ' + JSON.stringify(e)); }), [method, p, body]);

test('0.20.1 Import → Pick items: the list scrolls inside its box, and the hint below it is never covered', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await el(page, (b) => b._openManager('detect'));
  await fbq(page, '.page [data-act="mgr-tab"][data-v="pick"]').click();
  await until(() => el(page, (b) => b._$.page.querySelectorAll('.picks label.pick').length > 20 || null), 10000);
  for (const [w, h, what] of [[1400, 860, 'desktop'], [412, 860, 'phone']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const g = await el(page, (b) => {
      const p = b._$.page.querySelector('.picks'), hint = b._$.page.querySelector('.mbody .hint'), r = p.getBoundingClientRect();
      return { overflow: getComputedStyle(p).overflowY, scrolls: p.scrollHeight > p.clientHeight + 1, boxBottom: Math.round(r.bottom), hintTop: Math.round(hint.getBoundingClientRect().top), h: Math.round(r.height) };
    });
    check(`0.20.1 Pick items (${what}): the list is its own scroller, at least 200 px tall, ending above the hint`,
      g.overflow === 'auto' && g.scrolls && g.h >= 200 && g.hintTop >= g.boxBottom, g);
  }
  await ctx.close();
});

test('0.20.1 Explain a template: from Template Studio (it left the sidebar\'s Tools)', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  check('0.20.1 the sidebar\'s Tools no longer list Explain a template', (await fbq(page, '.list [data-act="tx-open"]').count()) === 0);
  await fbq(page, '.lnav [data-act="tw-open"]').click();
  await fbq(page, '.page .twdlg [data-act="tw-explain-any"]').click();
  await fbq(page, '.modal .txdlg textarea[name="txtpl"]').waitFor({ timeout: 8000 });
  check('0.20.1 Template Studio\'s Explain a template opens Explain, empty, asking for a template', (await el(page, (b) => !!b._tx && b._tx.text === '')), await el(page, (b) => ({ tx: !!b._tx, tsw: !!b._tsw })));
  // (0.37.0) Explain is a dialog over the studio's page: the studio stays as it was under it, and closing Explain is the studio again
  await fbq(page, '.modal .txdlg [data-act="modal-cancel"]').first().click();
  check('0.37.0 Explain opened from the studio leaves the studio as it was under it: closed, the studio is there still', (await el(page, (b) => !b._tx && !!b._tsw && !!b._$.page.querySelector('.twdlg') && b._$.modal.hidden && b._page && b._page.page === 'studio')), await el(page, (b) => ({ tx: !!b._tx, tsw: !!b._tsw, pg: b._page })));
  check('0.20.1 Explain from the studio: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.20.1 Replace as a person would: broken entities first, likely replacements, scenes, helpers, a removed device, dashboards listed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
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

test('1.1 Resume leaves off what was off before Pause', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: GARAGE });
  await svc(page, 'automation', 'turn_off', {}, { entity_id: GARAGE[2] });
  await page.waitForTimeout(1500);
  const pause = fbq(page, '[data-act="pause"]');
  // (0.37.0) with one off already and no version that says so, the function is partly on: Pause is among the choices
  await pause.click();
  await fbq(page, '.menu [data-act="on-pause"]').click();
  await until(async () => Object.values(await states(page, GARAGE)).every((x) => x === 'off'), 5000);
  await until(async () => ((await store(page)).layouts[lid] || {}).paused, 4000);
  const L = (await store(page)).layouts[lid];
  check('1.1 Pause saves the list of what was on', L && JSON.stringify((L.paused || []).sort()) === JSON.stringify(GARAGE.slice(0, 2).sort()), L && L.paused);
  // (the button follows the states, which the board takes in once a second)
  await until(async () => /Resume/.test(await pause.textContent()) || null, 5000).catch(() => null);
  check('1.1 button says Resume while paused', /Resume/.test(await pause.textContent()), await pause.textContent());
  await svc(page, 'automation', 'turn_on', {}, { entity_id: GARAGE[0] });  // someone turns one back on by hand
  await page.waitForTimeout(1500);
  // (0.37.0) Resume stands for the Pause as it left things: with one of those on again, the function is partly on, and
  // what Pause turned off and is still off is one of the choices
  check('1.1 one switched back on by hand: no longer Resume, but Partly on', /Partly on/.test(await pause.textContent()), await pause.textContent());
  await pause.click();
  await fbq(page, '.menu [data-act="on-back"]').click();
  await page.waitForTimeout(2500);
  const st = await states(page, GARAGE);
  check('1.1 Resume turns on only those it turned off', st[GARAGE[0]] === 'on' && st[GARAGE[1]] === 'on' && st[GARAGE[2]] === 'off', st);
  check('1.1 paused list cleared after Resume', !((await store(page)).layouts[lid] || {}).paused);
  await fbq(page, '[data-act="undo"]').click();
  await until(async () => (await states(page, GARAGE))[GARAGE[1]] === 'off', 5000);
  await until(async () => ((await store(page)).layouts[lid] || {}).paused, 4000);
  check('1.1 Undo of Resume pauses again', (await states(page, GARAGE))[GARAGE[1]] === 'off' && !!((await store(page)).layouts[lid] || {}).paused);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: GARAGE });
  check('1.1 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('4.1 Fit shows everything on a second press; the action bar stays on screen', async ({ browser }) => {
  const { ctx, page } = await imported(browser, { viewport: { width: 760, height: 560 } });
  await openFn(page, /morning/i);
  await onBoard(page);
  await el(page, (b) => { b._view.k = 1; b._fit(); });
  const k1 = await el(page, (b) => b._view.k);
  await fbq(page, '[data-act="fit"]').click();
  const k2 = await el(page, (b) => b._view.k);
  await fbq(page, '[data-act="fit"]').click();
  const k3 = await el(page, (b) => b._view.k);
  check('4.1 readable fit, then everything, then readable again', k1 >= 0.6 && k2 < k1 && k2 >= 0.25 && Math.abs(k3 - k1) < 0.01, [k1, k2, k3]);
  const r = await el(page, (b) => {
    const keys = [...b._els.keys()], vp = b._$.vp.getBoundingClientRect();
    const far = keys.map((k) => [k, b._els.get(k).getBoundingClientRect()]).sort((x, y) => y[1].right - x[1].right)[0][0];
    b._view.x += vp.width - (b._model.nodes.get(far).x * b._view.k + b._view.x) - 30; b._applyView();
    b._select(far);
    b._inspShow();
    const acts = b._$.drawer.querySelector('.iacts').getBoundingClientRect(), dr = b._$.drawer.getBoundingClientRect();
    return { float: !!b.shadowRoot.querySelector('.nodebar'), in: acts.left >= dr.left && acts.right <= dr.right + 1 && acts.width > 0 };
  });
  check('4.1 (0.37.0) a box by the board\'s edge has no floating bar to clamp: its actions are in the panel', !r.float && r.in, r);
  await ctx.close();
});

test('8.3 undo and redo for moves and frames', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const key = 'automation.garage_left_open';
  const box = await fbq(page, `.node[data-key="${key}"]`).boundingBox();
  const x0 = await el(page, (b, k) => b._model.nodes.get(k).x, key);
  await page.mouse.move(box.x + 40, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 80, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(300);
  const x1 = await el(page, (b, k) => b._model.nodes.get(k).x, key);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  const x2 = await el(page, (b, k) => b._model.nodes.get(k).x, key);
  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(500);
  const x3 = await el(page, (b, k) => b._model.nodes.get(k).x, key);
  check('8.3 move, undo, redo', x1 > x0 && x2 === x0 && x3 === x1, [x0, x1, x2, x3]);
  await fbq(page, '[data-act="layout-menu"]').click(); await fbq(page, '.menu [data-act="frame"]').click();
  await page.waitForTimeout(200);
  await fbq(page, '[data-act="undo"]').click();
  await page.waitForTimeout(500);
  check('8.3 undo a new frame', (await fbq(page, '.frames .frame').count()) === 0);
  await page.waitForTimeout(1200);
  const L = (await store(page)).layouts[lid];
  check('8.3 undone state saved', L && L.frames.length === 0 && L.nodes[key] && L.nodes[key].x === x1, L);
  check('8.3 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// switch the integration between Organize only and Full manager through its options flow
async function setMode(page, mode) {
  const entries = await ws(page, { type: 'config_entries/get', domain: 'functions_board' });
  const flow = await api(page, 'POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
  await api(page, 'POST', 'config/config_entries/options/flow/' + flow.flow_id, { mode, card: false });
  await until(() => el(page, (b, m) => b._fbMode === m, mode), 8000);
}

test('4.4 find anything; 4.6 unwired pieces explained', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  await fbq(page, '.lfind .find').fill('closed stop');
  await page.waitForTimeout(400);
  const res = await page.locator('functions-board .fres').allInnerTexts();
  check('4.4 results show where an item lives', res.length >= 1 && /Garage/.test(res[0]), res);
  await openFn(page, /morning/i);
  await fbq(page, '.lfind .find').fill('closed stop');
  await page.waitForTimeout(300);
  await fbq(page, '.fres .fgo').first().click();
  await until(() => el(page, (b) => b._sel === 'automation.garage_closed_stop_timer'), 6000);
  check('4.4 choosing a result opens its function and selects the box', (await el(page, (b) => [b._data.ui.current, b._sel])).join() === g + ',automation.garage_closed_stop_timer');
  await fbq(page, '[data-act="find-x"]').click();
  // a helper nothing uses
  await ws(page, { type: 'input_boolean/create', name: 'FB lonely toggle' });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['input_boolean.fb_lonely_toggle']), 6000);
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'input_boolean.fb_lonely_toggle', labels: [g] });
  await until(() => el(page, (b) => b._model && b._model.nodes.has('input_boolean.fb_lonely_toggle')), 8000);
  await page.waitForTimeout(500);
  const u = await el(page, (b) => ({ unref: b._model.nodes.get('input_boolean.fb_lonely_toggle').unref, badge: !!b.shadowRoot.querySelector('.node[data-key="input_boolean.fb_lonely_toggle"] .unref'), heads: (b._heads || []).map((h) => h.text), wired: b._model.nodes.get('input_boolean.garage_auto_close').unref }));
  check('4.6 an unused helper says nothing refers to it', u.unref === true && u.badge, u);
  check('4.6 a used helper does not', u.wired === false, u);
  check('4.6 unwired boxes sit under a heading per kind', u.heads.some((h) => /Helpers with no arrows/.test(h)), u.heads);
  await page.screenshot({ path: path.join(SHOTS, 'r-unwired.png') });
  for (const x of await ws(page, { type: 'input_boolean/list' })) if (/^FB /.test(x.name)) await ws(page, { type: 'input_boolean/delete', input_boolean_id: x.id });
  check('4.4/4.6 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('Phase 7: highlight modes, filters, nearest sides, new boxes by their neighbour', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  const lit = () => el(page, (b) => [...b._els.keys()].filter((k) => !b._els.get(k).classList.contains('dim')).sort());
  await el(page, (b) => b._select('automation.garage_left_open'));
  const chain = await lit();
  await fbq(page, '[data-act="layout-menu"]').click(); await fbq(page, '.menu [data-act="hl"]').click();
  await fbq(page, '.menu [data-act="hl-mode"][data-mode="off"]').click();
  const off = await lit();
  check('7.1 Off lights only the selected box', off.length === 1 && off[0] === 'automation.garage_left_open', off);
  await fbq(page, '.menu [data-act="hl-mode"][data-mode="down"]').click();
  await fbq(page, '.menu [data-act="hl-depth"][data-depth="1"]').click();
  const down1 = await lit();
  check('7.1 Downstream, 1 arrow: the box and what it runs', down1.includes('script.close_garage') && !down1.includes('timer.garage_open') && down1.length < chain.length, down1);
  await page.keyboard.press('Escape');
  await el(page, (b) => b._select('automation.garage_left_open'));
  await page.keyboard.press('2');
  const hl = await el(page, (b) => b._data.ui.hl);
  check('7.1 number keys set the reach', hl.depth === 2 && hl.mode === 'down', hl);
  await el(page, (b) => b._setHl({ mode: 'chain', depth: 0 }));
  // 7.2 filters
  await fbq(page, '[data-act="layout-menu"]').click(); await fbq(page, '.menu [data-act="hl"]').click();
  await fbq(page, '.menu [data-act="hl-flt"][data-key="trigger"]').click();
  await fbq(page, '.menu [data-act="hl-flt"][data-key="condition"]').click();
  const noTrig = await el(page, (b) => ({ drawn: [...b.shadowRoot.querySelectorAll('.edges path.e')].map((p) => p.getAttribute('class')), hid: [...b.shadowRoot.querySelectorAll('.node .hid')].map((x) => x.closest('.node').dataset.key) }));
  check('7.2 hidden arrow types are not drawn', noTrig.drawn.length > 0 && !noTrig.drawn.some((c) => /role-trigger/.test(c)), noTrig.drawn);
  check('7.2 a box whose arrows are all hidden says so', noTrig.hid.includes('input_boolean.garage_auto_close'), noTrig.hid);
  await page.waitForTimeout(1200);
  const saved = await ws(page, { type: 'frontend/get_user_data', key: 'functions_board_ui' });
  check('7.2 filters are kept per function in your view settings', saved.value.ui.filters && saved.value.ui.filters[g] && saved.value.ui.filters[g].trigger === false, saved.value.ui.filters);
  await fbq(page, '.menu [data-act="hl-flt"][data-key="trigger"]').click();
  await fbq(page, '.menu [data-act="hl-flt"][data-key="condition"]').click();
  await page.keyboard.press('Escape');
  // 7.3 drag the script to the left of the automation that runs it: the arrow flips to the facing sides
  const src = 'automation.garage_left_open', dst = 'script.close_garage';
  // (both on screen, with room on the left)
  await el(page, (b, k) => { const n = b._model.nodes.get(k); b._view = { k: 0.6, x: 650 - n.x * 0.6, y: 420 - n.y * 0.6 }; b._applyView(); }, src);
  await page.waitForTimeout(300);
  const sb = await fbq(page, `.node[data-key="${src}"]`).boundingBox(), db = await fbq(page, `.node[data-key="${dst}"]`).boundingBox();
  await page.mouse.move(db.x + 30, db.y + 20); await page.mouse.down();
  await page.mouse.move(sb.x - db.width - 120, sb.y + 20, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const arrow = (a) => el(page, (b, a) => {
    const n1 = b._model.nodes.get(a[0]), n2 = b._model.nodes.get(a[1]);
    const p = b.shadowRoot.querySelector(`.edges path[data-edge="${a[0]}>${a[1]}"]`);
    const L = p.getTotalLength(), pts = [];
    for (let i = 1; i < 40; i++) { const q = p.getPointAtLength((L * i) / 40); pts.push([q.x, q.y]); }
    const inBox = (q, n) => q[0] > n.x + 3 && q[0] < n.x + n.w - 3 && q[1] > n.y + 3 && q[1] < n.y + n.h - 3;
    const s0 = p.getPointAtLength(0), s1 = p.getPointAtLength(L);
    return { startX: s0.x, srcX: n1.x, srcR: n1.x + n1.w, endX: s1.x, dstX: n2.x, crosses: pts.filter((q) => inBox(q, n1) || inBox(q, n2)).length, left: n2.x + n2.w < n1.x };
  }, a);
  // square-cornered arrows always read left to right: out of the right side, round, into the left side
  let geo = await arrow([src, dst]);
  check('7.3 after the swap the arrow still leaves the right side and goes round', geo.left && Math.abs(geo.startX - geo.srcR) < 4 && geo.endX < geo.dstX + 2, geo);
  check('7.3 no part of it runs through either box', geo.crosses === 0, geo);
  // curved arrows (the Arrows menu's style) take the facing sides
  await fbq(page, '[data-act="layout-menu"]').click(); await fbq(page, '.menu [data-act="hl"]').click();
  await fbq(page, '.menu [data-act="hl-curved"]').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  geo = await arrow([src, dst]);
  // (the boxes not moved by hand are laid out again for the other style, so which side faces the other may change)
  check('7.3 curved, the arrow leaves the side facing its target', Math.abs(geo.startX - (geo.left ? geo.srcX : geo.srcR)) < 4, geo);
  check('7.3 curved, no part of it runs through either box', geo.crosses === 0, geo);
  await fbq(page, '[data-act="layout-menu"]').click(); await fbq(page, '.menu [data-act="hl"]').click();
  await fbq(page, '.menu [data-act="hl-curved"]').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+z');
  // 7.4 a box new to an arranged function goes next to its neighbour
  // Auto-arrange is one click (it can be undone)
  await fbq(page, '[data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="arr-go"]').click();
  await page.waitForTimeout(500);
  await el(page, (b) => { const L = b._layout(b._model.label); b._model.nodes.forEach((n, k) => { if (n.kind === 'member') L.nodes[k] = { x: n.x, y: n.y }; }); b._save(); });
  await page.waitForTimeout(900);
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'cover.garage_door', labels: [g] }).catch(() => {});
  const r = await until(() => el(page, (b) => { const n = b._model && b._model.nodes.get('cover.garage_door'); return n && n.kind === 'member' ? n : null; }), 8000);
  const nb = await el(page, (b) => { const a = b._model.nodes.get('automation.garage_start_open_timer'); return { x: a.x, y: a.y }; });
  check('7.4 the new member sits next to what it triggers, not below everything', r && Math.abs(r.y - nb.y) < 250 && Math.abs(r.x - nb.x) < 500, { r, nb });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'cover.garage_door', labels: [] }).catch(() => {});
  await page.screenshot({ path: path.join(SHOTS, 'r-phase7.png') });
  check('Phase 7 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.5.4 touch: a box moves only after a hold; a quick swipe pans', async ({ browser }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await onBoard(page);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (x, y, dx, hold) => {
    await touch('touchStart', x, y);
    if (hold) await page.waitForTimeout(hold);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', x + dx * i / 6, y); await page.waitForTimeout(16); }
    await touch('touchEnd');
    await page.waitForTimeout(400);
  };
  const key = GARAGE[1];
  const where = () => el(page, (b, k) => { const n = b._model.nodes.get(k), r = b._els.get(k).getBoundingClientRect(); return { x: n.x, y: n.y, cx: r.left + r.width / 2, cy: r.top + r.height / 2, vx: b._view.x, w: r.width }; }, key);
  await el(page, (b, k) => { b._listOpen = false; b._renderList(); b._centerOn(k); }, key);
  await page.waitForTimeout(500);
  let p = await where();
  await swipe(p.cx, p.cy, -60, 0);
  let q = await where();
  check('0.5.4 a quick swipe that starts on a box pans the board', q.x === p.x && q.y === p.y && Math.abs((q.vx - p.vx) + 60) < 6, { p, q });
  p = q;
  await touch('touchStart', p.cx, p.cy);
  await page.waitForTimeout(1200);
  check('0.5.4 a held box shows it is picked up', await el(page, (b, k) => b._els.get(k).classList.contains('lifted'), key));
  for (let i = 1; i <= 6; i++) { await touch('touchMove', p.cx + 10 * i, p.cy); await page.waitForTimeout(16); }
  await touch('touchEnd');
  await page.waitForTimeout(400);
  q = await where();
  const k = await el(page, (b) => b._view.k);
  check('0.5.4 after the hold the box moves with the finger', Math.abs(q.x - p.x - 60 / k) < 3 && q.vx === p.vx, { p, q, k });
  check('0.5.4 the lift ends with the drag', !(await el(page, (b, k) => b._els.get(k).classList.contains('lifted'), key)));
  const L = await el(page, (b, k) => (b._layout(b._model.label).nodes || {})[k], key);
  check('0.5.4 the move is saved', L && L.x === q.x, L);
  p = q;
  await touch('touchStart', p.cx + 60, p.cy);
  await touch('touchEnd');
  await page.waitForTimeout(400);
  check('0.5.4 a tap still selects the box', (await el(page, (b) => b._sel)) === key, await el(page, (b) => b._sel));
  check('0.5.4 touch: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.6.0 square-cornered arrows: never alongside each other, colours by meaning, Auto-arrange, separate chains packed', async ({ browser }) => {
  const { page } = await imported(browser);
  // every imported function, laid out automatically: no two arrows run closer than 16 px, and none crosses a box
  const fns = await el(page, (b) => (b._data.functions || []).slice());
  const bad = [];
  for (const id of fns) {
    await el(page, (b, id) => b._open(id), id);
    await page.waitForTimeout(700);
    const r = await el(page, (b) => { b._layout(b._model.label).nodes = {}; b._place(); b._render(); return null; }).then(() => board(page).evaluate(routeCheck, { min: 16 }));
    const h = await board(page).evaluate(hopCheck);
    if (r.error || r.close || r.through || h.error || h.missed) bad.push({ id, r, h });
  }
  check('0.6.0 in every function no two arrows run within 16 px of each other or through a box, and every crossing hops', fns.length > 0 && !bad.length, bad);
  await openFn(page, /garage/i);
  // colour by meaning: what sets things off, what they change
  const col = await el(page, (b) => {
    const get = (role) => { const p = b.shadowRoot.querySelector(`.edges path.e.role-${role}`); return p && getComputedStyle(p).stroke; };
    const root = getComputedStyle(b._$.board);
    return { trig: get('trigger'), act: get('action'), want: [root.getPropertyValue('--fb-trig').trim(), root.getPropertyValue('--fb-act').trim()] };
  });
  const rgb = (h) => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
  check('0.6.0 trigger arrows are orange and action arrows blue', col.trig === rgb(col.want[0]) && col.act === rgb(col.want[1]), col);
  // Auto-arrange: one click lays out boxes you moved, and Undo puts them back
  const key = GARAGE[1];
  const box = await fbq(page, `.node[data-key="${key}"]`).boundingBox();
  await page.mouse.move(box.x + 30, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 260, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const moved = await el(page, (b, k) => ({ x: b._model.nodes.get(k).x, y: b._model.nodes.get(k).y }), key);
  await fbq(page, '[data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="arr-go"]').click();
  await page.waitForTimeout(500);
  const after = await el(page, (b, k) => ({ x: b._model.nodes.get(k).x, y: b._model.nodes.get(k).y, saved: Object.keys(b._layout(b._model.label).nodes || {}).length }), key);
  check('0.6.0 Auto-arrange (from its menu) lays the moved box out again', (after.x !== moved.x || after.y !== moved.y) && after.saved === 0, { moved, after });
  check('0.6.0 Auto-arrange asks nothing', !(await fbq(page, '[data-act="layout-menu"][data-confirm]').count()));
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  const back = await el(page, (b, k) => ({ x: b._model.nodes.get(k).x, y: b._model.nodes.get(k).y }), key);
  check('0.6.0 Undo puts your arrangement back', back.x === moved.x && back.y === moved.y, { moved, back });
  check('0.6.0 moving one box by hand keeps the others where they were', await el(page, (b) => [...b._visibleKeys()].filter((k) => !k.startsWith('tool:')).every((k) => b._layout(b._model.label).nodes[k])));
  // Keep in place: a kept box stays where you put it through Auto-arrange; the rest is laid out clear of it
  const kk = GARAGE[0];
  await el(page, (b, k) => b._select(k), kk);
  await barAct(page, 'keep');
  await page.waitForTimeout(300);
  check('0.6.0 a kept box shows a pin', await fbq(page, `.node[data-key="${kk}"] .kept`).count() === 1);
  const kb = await fbq(page, `.node[data-key="${kk}"]`).boundingBox();
  await page.mouse.move(kb.x + 30, kb.y + 20); await page.mouse.down();
  await page.mouse.move(kb.x + 30, kb.y - 220, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const kept = await el(page, (b, k) => ({ x: b._model.nodes.get(k).x, y: b._model.nodes.get(k).y }), kk);
  await fbq(page, '[data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="arr-go"]').click();
  await page.waitForTimeout(600);
  const ka = await el(page, (b, k) => {
    const n = b._model.nodes.get(k), others = [...b._visibleKeys()].filter((o) => o !== k && !o.startsWith('tool:')).map((o) => b._model.nodes.get(o));
    return { x: n.x, y: n.y, overlap: others.filter((o) => o.x < n.x + n.w && o.x + o.w > n.x && o.y < n.y + n.h && o.y + o.h > n.y).map((o) => o.key), saved: Object.keys(b._layout(b._model.label).nodes) };
  }, kk);
  check('0.6.0 Auto-arrange leaves a kept box where it is and moves only the rest', ka.x === kept.x && ka.y === kept.y && ka.saved.length === 1 && ka.saved[0] === kk, { kept, ka });
  check('0.6.0 nothing is laid out on top of a kept box', !ka.overlap.length, ka.overlap);
  check('0.6.0 the rest still keeps its arrows 16 px apart', ((r) => !r.close && !r.through)(await board(page).evaluate(routeCheck, { min: 16 })));
  await el(page, (b, k) => b._select(k), kk);
  await barAct(page, 'keep');
  await page.waitForTimeout(300);
  check('0.6.0 Let Auto-arrange move it takes the pin off', await fbq(page, `.node[data-key="${kk}"] .kept`).count() === 0 && !(await el(page, (b) => (b._layout(b._model.label).keep || []).length)));
  // each box has three points a side; arrows leave and enter at them
  const pts = await el(page, (b) => {
    const R = b._ortho, ys = (k) => { const n = b._model.nodes.get(k), st = Math.min(18, (n.h - 16) / 2); return [n.y + n.h / 2 - st, n.y + n.h / 2, n.y + n.h / 2 + st]; };
    const off = [];
    R.routes.forEach((p, i) => {
      const [f, t] = R.boxes[i], a = b._model.nodes.get(f), z = p[p.length - 1];
      if (Math.abs(p[0][0] - (a.x + a.w)) < 1 && !(R.owners[i] || [])[0] && !ys(f).some((y) => Math.abs(y - p[0][1]) < 0.6)) off.push(R.ids[i] + ' start');
      if (!(R.owners[i] || [])[1] && Math.abs(z[0] - b._model.nodes.get(t).x) < 3 && !ys(t).some((y) => Math.abs(y - z[1]) < 0.6)) off.push(R.ids[i] + ' end');
    });
    return { dots: b.shadowRoot.querySelectorAll('.node[data-key="automation.garage_left_open"] .port').length, off };
  });
  check('0.6.0 a box shows three points on each side', pts.dots === 6, pts.dots);
  check('0.6.0 arrows leave and enter boxes at those points', !pts.off.length, pts.off);
  // in Full manager, dragging from a right-hand point draws an arrow out of the box, from a left-hand one into it
  await setMode(page, 'full');
  await el(page, (b) => { b.__ld = []; b._linkDialog = (f, t) => { b.__ld.push([f, t]); }; b._select(null); b._fit(); });
  await page.waitForTimeout(500);
  const drag = async (fromSel, toKey) => {
    const p = await fbq(page, fromSel).boundingBox(), t = await fbq(page, `.node[data-key="${toKey}"]`).boundingBox();
    await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2); await page.mouse.down();
    await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(300);
  };
  await drag('.node[data-key="input_boolean.garage_auto_close"] .port.pr >> nth=1', GARAGE[1]);
  await drag(`.node[data-key="${GARAGE[1]}"] .port.pl >> nth=0`, 'input_boolean.garage_auto_close');
  const ld = await el(page, (b) => b.__ld);
  check('0.6.0 drag from a box\'s right-hand point to another box: an arrow out of it', ld[0] && ld[0][0] === 'input_boolean.garage_auto_close' && ld[0][1] === GARAGE[1], ld);
  check('0.6.0 drag from a left-hand point: an arrow into it, from the box dropped on', ld[1] && ld[1][0] === 'input_boolean.garage_auto_close' && ld[1][1] === GARAGE[1], ld);
  await setMode(page, 'organise');
  // separate chains are each laid out on their own and packed together, not spread through one set of columns
  const pk = await el(page, (b) => {
    const mk = (key, kind) => ({ key, kind, domain: key.split('.')[0], name: key, icon: 'mdi:circle', badges: new Set(), w: kind === 'outside' ? 204 : 240, h: kind === 'outside' ? 40 : 62, x: 0, y: 0 });
    const keys = ['input_boolean.a1', 'automation.a2', 'light.a3', 'light.a4', 'input_boolean.b1', 'automation.b2', 'switch.b3', 'automation.c1'];
    const nodes = new Map(keys.map((k) => [k, mk(k, k.startsWith('light') || k.startsWith('switch') ? 'outside' : 'member')]));
    const E = [['input_boolean.a1', 'automation.a2', 'trigger'], ['automation.a2', 'light.a3', 'action'], ['automation.a2', 'light.a4', 'action'],
      ['input_boolean.b1', 'automation.b2', 'trigger'], ['automation.b2', 'switch.b3', 'action']].map(([from, to, role]) => ({ id: from + '>' + to, from, to, role, svcs: new Set(), tfs: [], anyTrig: true }));
    b._model = { label: 'fbx-pack', nodes, edges: E };
    b._layout('fbx-pack').nodes = {};
    b._place(); b._render();
    const ext = (ks) => { const ns = ks.map((k) => nodes.get(k)); return { x0: Math.min(...ns.map((n) => n.x)), y0: Math.min(...ns.map((n) => n.y)), x1: Math.max(...ns.map((n) => n.x + n.w)), y1: Math.max(...ns.map((n) => n.y + n.h)) }; };
    return { a: ext(keys.slice(0, 4)), b: ext(keys.slice(4, 7)), c: ext(['automation.c1']) };
  });
  // five arrows out of one box: they share its three points (0.7.2: no letters or colours, a plain dot at branches)
  const tg = await el(page, (b) => {
    const mk = (key, kind) => ({ key, kind, domain: key.split('.')[0], name: key, icon: 'mdi:circle', badges: new Set(), w: kind === 'outside' ? 204 : 240, h: kind === 'outside' ? 40 : 62, x: 0, y: 0 });
    const ls = [1, 2, 3, 4, 5].map((i) => 'light.l' + i), keys = ['automation.all_off', ...ls];
    const nodes = new Map(keys.map((k) => [k, mk(k, k.startsWith('light') ? 'outside' : 'member')]));
    b._model = { label: 'fbx-tags', nodes, edges: ls.map((t) => ({ id: 'automation.all_off>' + t, from: 'automation.all_off', to: t, role: 'action', svcs: new Set(), tfs: [], anyTrig: true })) };
    b._layout('fbx-tags').nodes = {};
    // (0.28.0: five boxes wired alike are a bundle; these are about a shared line, so not bundled)
    b._setFlt('fbx-tags', 'bundles', false);
    b._place(); b._render();
    return { letters: b.shadowRoot.querySelectorAll('.edges g.bch, .edges text.bl').length, colours: b.shadowRoot.querySelectorAll('.node .port.tagd, .edges circle.jd[style*="fill"]').length,
      joins: b.shadowRoot.querySelectorAll('.edges circle.jd').length, bus: b._ortho.owners.filter((o) => (o || []).some(Boolean)).length };
  });
  check('0.7.2 shared lines carry no letters or colours: a plain dot where an arrow branches off', tg.bus >= 4 && tg.letters === 0 && tg.colours === 0 && tg.joins >= 2, tg);
  const apart = (p, q) => p.x1 + 40 <= q.x0 || q.x1 + 40 <= p.x0 || p.y1 + 40 <= q.y0 || q.y1 + 40 <= p.y0;
  check('0.6.0 two separate chains sit apart as blocks', apart(pk.a, pk.b), pk);
  check('0.6.0 a chain packs beside or under the bigger one, without a column gap between its boxes', pk.b.x1 - pk.b.x0 < 900, pk);
  check('0.6.0 a box with no arrows goes under the chains', pk.c.y0 >= Math.max(pk.a.y1, pk.b.y1), pk);
  check('0.6.0 no errors', page.logs.length === 0, page.logs);
});

test('0.7.0 top to bottom: every function laid out turned, arrows still apart and hopping, ports on top and bottom, Undo', async ({ browser }) => {
  const { page } = await imported(browser);
  const fns = await el(page, (b) => (b._data.functions || []).slice());
  const bad = [];
  for (const id of fns) {
    await el(page, (b, id) => b._open(id), id);
    await page.waitForTimeout(700);
    await el(page, (b) => { const L = b._layout(b._model.label); L.dir = 'down'; L.nodes = {}; b._place(); b._render(); });
    const r = await board(page).evaluate(routeCheck, { min: 16 }), h = await board(page).evaluate(hopCheck);
    // the flow runs down: an arrow's start is above its end, more often than not (back runs go up)
    const down = await el(page, (b) => { const ps = [...b.shadowRoot.querySelectorAll('.edges g > path.e')]; return { n: ps.length, flipped: !!b.shadowRoot.querySelector('.edges g[transform="matrix(0 1 1 0 0 0)"]') }; });
    if (r.error || r.close || r.through || h.error || h.missed || !down.flipped || !down.n) bad.push({ id, r, h, down });
    await el(page, (b) => { const L = b._layout(b._model.label); delete L.dir; L.nodes = {}; b._place(); b._render(); });
  }
  check('0.7.0 top to bottom, in every function no two arrows run within 16 px or through a box, and every crossing hops', fns.length > 0 && !bad.length, bad);

  await openFn(page, /garage/i);
  const G = 'automation.garage_start_open_timer';
  // keep one box in place, then switch from the Auto-arrange menu
  await el(page, (b, k) => { b._select(k); }, G);
  await barAct(page, 'keep');
  await page.waitForTimeout(200);
  const keptBefore = await el(page, (b) => (b._layout(b._model.label).keep || []).length);
  await fbq(page, '[data-act="layout-menu"]').click();
  const items = await fbq(page, '.menu .mi').allTextContents();
  check('0.7.0 the Auto-arrange button offers Auto-arrange and the two directions', items.join('|').includes('Auto-arrange') && items.some((t) => /top to bottom/.test(t)) && items.some((t) => /left to right/.test(t)), items);
  await fbq(page, '.menu [data-act="arr-dir"][data-dir="down"]').click();
  await page.waitForTimeout(600);
  const v = await el(page, (b) => {
    const L = b._layout(b._model.label), m = b._model;
    const ord = (a, c) => { const x = m.nodes.get(a), y = m.nodes.get(c); return x && y ? { dy: y.y - x.y, dx: Math.abs(y.x - x.x) } : null; };
    const p = b._els.get('automation.garage_start_open_timer').querySelector('.port.pr');
    const pr = p && getComputedStyle(p), nb = b._els.get('automation.garage_start_open_timer').getBoundingClientRect(), pb = p && p.getBoundingClientRect();
    return { dir: L.dir, keep: (L.keep || []).length, vert: b._$.board.classList.contains('vert'), chain: ord('cover.garage_door', 'automation.garage_start_open_timer'),
      outPort: pb ? { atBottom: Math.abs(pb.top + pb.height / 2 - nb.bottom) < 3, inside: pb.left > nb.left && pb.right < nb.right } : null };
  });
  check('0.7.0 switching to top to bottom is saved, and lets go of the boxes kept in place', keptBefore === 1 && v.dir === 'down' && v.keep === 0 && v.vert, { keptBefore, v });
  check('0.7.0 what sets something off sits above it', v.chain && v.chain.dy > 0, v.chain);
  check('0.7.0 arrows leave a box by its bottom edge', v.outPort && v.outPort.atBottom && v.outPort.inside, v.outPort);
  check('0.7.0 it says the kept box was let go, with Undo', /let go/.test(await fbq(page, '.toast').textContent()));
  const rc = await board(page).evaluate(routeCheck, { min: 16 });
  check('0.7.0 the garage, top to bottom: arrows apart, none through a box', !rc.close && !rc.through, rc);
  // a box dragged and Auto-arrange again keep the direction
  await fbq(page, '[data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="arr-go"]').click();
  await page.waitForTimeout(400);
  check('0.7.0 Auto-arrange keeps the direction', await el(page, (b) => b._vert()));
  // Undo (Auto-arrange straight after the switch changed nothing, so it left no step): back to left to right,
  // with the box kept in place again
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  const u = await el(page, (b) => { const L = b._layout(b._model.label); return { dir: L.dir || 'right', keep: (L.keep || []).length, vert: b._$.board.classList.contains('vert'), ports: !!b.shadowRoot.querySelector('.node .port.pl[style*="top"]') }; });
  check('0.7.0 Undo puts the direction back, and the kept box', u.dir === 'right' && u.keep === 1 && !u.vert && u.ports, u);
  check('0.7.0 no errors', page.logs.length === 0, page.logs);
});

test('0.7.2 shared lines: point at a box to trace its arrow, select it to keep it traced, top to bottom', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const ls = [1, 2, 3, 4, 5].map((i) => 'light.l' + i);
  const build = (dir) => el(page, (b, [ls, dir]) => {
    const mk = (key, kind) => ({ key, kind, domain: key.split('.')[0], name: key, icon: 'mdi:circle', badges: new Set(), w: kind === 'outside' ? 204 : 240, h: kind === 'outside' ? 40 : 62, x: 0, y: 0 });
    const keys = ['automation.all_off', ...ls], nodes = new Map(keys.map((k) => [k, mk(k, k.startsWith('light') ? 'outside' : 'member')]));
    b._model = { label: 'fbx-trace', nodes, edges: ls.map((t) => ({ id: 'automation.all_off>' + t, from: 'automation.all_off', to: t, role: 'action', svcs: new Set(), tfs: [], anyTrig: true })) };
    const L = b._layout('fbx-trace'); L.nodes = {}; if (dir) L.dir = dir; else delete L.dir;
    b._setFlt('fbx-trace', 'bundles', false);
    b._data.ui.legend = false; b._renderLegend && b._renderLegend();
    b._place(); b._render(); b._fit();
  }, [ls, dir]);
  const state = () => el(page, (b) => ({ trc: b._$.edges.querySelectorAll('path.trc').length, dim: b._$.edges.querySelectorAll('path.e.trdim').length,
    hi: [...b._$.edges.querySelectorAll('path.trc')].length, keep: !!b._traceKeep, tracing: b._$.board.classList.contains('tracing') }));
  const centre = (k) => el(page, (b, k) => { const r = b._els.get(k).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, k);
  await build(null);
  await page.waitForTimeout(400);
  // the lights whose arrows are on the shared line (one may have a point of its own)
  const onBus = () => el(page, (b) => b._ortho.ids.filter((id, i) => (b._ortho.owners[i] || []).some(Boolean)).map((id) => id.split('>')[1]));
  const bus = await onBus(), L1 = bus[1], L2 = bus[2], L3 = bus[0];
  check('0.7.2 (the five arrows share a line)', bus.length >= 4, bus);
  const [x, y] = await centre(L1);
  await page.mouse.move(x, y);
  await page.waitForTimeout(150);
  const hov = await state();
  check('0.7.2 pointing at a box draws its arrow through the shared line on top, and fades the others on it', hov.trc === 1 && hov.dim >= 1 && hov.tracing, hov);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(150);
  const off = await state();
  check('0.7.2 ... and moving off it puts the line back', off.trc === 0 && off.dim === 0 && !off.tracing, off);
  const src = await el(page, (b) => b._busEdgesOf('automation.all_off').size);
  check('0.7.2 pointing at the box the line starts from traces all of its arrows on it', src === bus.length, [src, bus]);
  await el(page, (b, k) => b._select(k), L2);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(150);
  const kept = await state();
  check('0.7.2 selecting a box keeps its arrow traced (how a touch screen traces it)', kept.trc === 1 && kept.keep && kept.dim >= 1, kept);
  await el(page, (b) => b._select(null));
  const cleared = await state();
  check('0.7.2 ... and selecting nothing lets go', cleared.trc === 0 && !cleared.keep, cleared);
  // top to bottom: the traced copy is drawn inside the turned group, on its arrow
  await build('down');
  await page.waitForTimeout(400);
  const V3 = (await onBus())[0];
  await el(page, (b, k) => b._setTrace(b._busEdgesOf(k)), V3);
  const v = await el(page, (b) => {
    const trc = b._$.edges.querySelector('path.trc');
    return { turned: !!trc && trc.parentNode.getAttribute('transform') === 'matrix(0 1 1 0 0 0)' };
  });
  check('0.7.2 top to bottom: the trace follows the turned arrows', v.turned, v);
  await el(page, (b) => b._setTrace(null));
  check('0.7.2 no errors', page.logs.length === 0, page.logs);
});

test('0.8.1 the Key: "simulated state" is on the same line as its mark', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._data.ui.legend = true; b._renderLegend(); });
  await page.waitForTimeout(300);
  const k = await el(page, (b) => {
    const mark = b.shadowRoot.querySelector('.legend .sw.dashed2'), text = mark && mark.nextSibling;
    if (!mark || !text) return null;
    const r = document.createRange(); r.selectNodeContents(text);
    const m = mark.getBoundingClientRect(), t = r.getBoundingClientRect();
    return { mark: [m.left, m.top, m.bottom], text: [t.left, t.top, t.bottom], words: text.textContent };
  });
  check('0.8.1 the simulated-state mark sits just before its words, on their line', !!k && k.text[0] - k.mark[0] < 60 && k.text[0] > k.mark[0] && Math.abs((k.mark[1] + k.mark[2]) / 2 - (k.text[1] + k.text[2]) / 2) < 10, k);
  check('0.8.1 no errors', page.logs.length === 0, page.logs);
});

test('0.9.0 problems: what an automation points at that isn\'t there, on the list, the header, the boxes, the arrows and the drawer', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const ID = 'fbprob1', KEY = 'automation.garage_points_at_gone_things';
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage: points at gone things', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [{ action: 'notify.mobile_app_gone_phone', data: { message: 'x' } }, { action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  // on (Home Assistant restores the last state of an automation with this ID, from an earlier run)
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  const probs = () => el(page, (b) => ((b._model && b._model.problems) || []).map((p) => `${p.sev} ${p.kind} ${p.ref}`).sort());
  const got = await until(async () => { const p = await probs(); return p.length >= 2 ? p : null; }, 15000);
  check('0.9.0 a renamed or removed entity it triggers on, and an action that doesn\'t exist, are found', JSON.stringify(got) === JSON.stringify(['error e_missing cover.garage_door_old', 'error s_missing notify.mobile_app_gone_phone']), got);
  const ui = await until(() => el(page, (b, [k, l]) => {
    const r = b.shadowRoot, chip = r.querySelector('.pchip'), badge = r.querySelector(`.fn[data-fn="${l}"] .pbadge`);
    const box = r.querySelector(`.node[data-key="cover.garage_door_old"] ha-icon.prob`), auto = r.querySelector(`.node[data-key="${k}"] ha-icon.prob`);
    const arrow = [...r.querySelectorAll('path.e.prob')].map((p) => p.dataset.edge);
    return chip && badge ? { chip: chip.textContent.trim(), chipErr: chip.classList.contains('p-error'), badge: badge.querySelector('[aria-hidden="true"]').textContent, badgeErr: badge.classList.contains('p-error'), box: box && box.classList.contains('p-error') ? box.title : null, auto: !!auto, arrow } : null;
  }, [KEY, lid]), 10000);
  check('0.9.0 the header says how many, in red', !!ui && ui.chip === '2 problems' && ui.chipErr, ui);
  check('0.9.0 ... and so does the function in the list', !!ui && ui.badge === '2' && ui.badgeErr, ui);
  check('0.9.0 the missing thing\'s box is marked, saying what\'s wrong', !!ui && /doesn.t exist: renamed or removed\?/.test(ui.box || ''), ui && ui.box);
  check('0.9.0 ... the automation pointing at it too, and the arrow between them is marked', !!ui && ui.auto && ui.arrow.some((e) => e === `cover.garage_door_old>${KEY}`), ui);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const dr = await el(page, (b) => [...b._$.drawer.querySelectorAll('.prow')].map((r) => ({ cls: r.className, text: r.querySelector('.ptxt').textContent, by: (r.querySelector('.pby') || {}).textContent || '', edit: !!r.querySelector('[data-act="prob-open"]') || ((b._probMore && b._probMore.get((r.querySelector('[data-k]') || { dataset: {} }).dataset.k)) || []).some((x) => x.act === 'prob-open') })));
  check('0.9.0 the Problems drawer lists each, what it\'s in, with a way to edit it (in sight or in its ⋯ menu, 0.21.0)', dr.length === 2 && dr.every((r) => /p-error/.test(r.cls) && /Garage: points at gone things/.test(r.by) && r.edit) && /notify\.mobile_app_gone_phone doesn.t exist/.test(dr.map((r) => r.text).join(' ')), dr);
  // 0.21.0: Show is in the row's ⋯ menu when the row has a fix in sight (Replace…)
  await fbq(page, '.drawer .prow [data-act="prob-more"][data-k="e_missing|cover.garage_door_old"]').click();
  await fbq(page, '.menu [data-act="prob-go"][data-key="cover.garage_door_old"]').click();
  check('0.9.0 Show selects the thing on the board', (await el(page, (b) => b._sel)) === 'cover.garage_door_old');
  // turned off: a warning too (amber, may be on purpose)
  await svc(page, 'automation', 'turn_off', {}, { entity_id: KEY });
  await el(page, (b) => b._open(b._data.ui.current, true));
  const w = await until(async () => { const p = await probs(); return p.includes(`warn m_off ${KEY}`) ? p : null; }, 10000);
  check('0.9.0 an automation that\'s off is a warning', !!w && w.length === 3, w);
  // fixed: gone again (the board may still ask once for the deleted automation's config)
  page.allowFail = [/^automation\/config$/];
  await api(page, 'DELETE', `config/automation/config/${ID}`);
  await until(() => page.evaluate((k) => !document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await el(page, (b) => { b._configChanged(); return b._open(b._data.ui.current, true); });
  const clean = await until(() => el(page, (b, l) => (!(b._model.problems || []).length && !b.shadowRoot.querySelector('.pchip') && !b.shadowRoot.querySelector(`.fn[data-fn="${l}"] .pbadge`)) || null, lid), 10000);
  check('0.9.0 once it\'s fixed, the marks, the count and the badge go', !!clean);
  check('0.9.0 problems: no errors', page.logs.length === 0, page.logs);
});

test('0.9.0 dismissing problems: out of the count, the list and the board, under Dismissed, back on request, forgotten a day after it\'s fixed', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const ID = 'fbdis1', KEY = 'automation.garage_dismiss_these';
  const MISS = 'e_missing|cover.garage_door_old', SVC = 's_missing|notify.mobile_app_gone_phone';
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage: dismiss these', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [{ action: 'notify.mobile_app_gone_phone', data: { message: 'x' } }, { action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  // what the person sees: the header's chip and Dismissed button, the list's badge, the marks on the board
  const seen = () => el(page, (b, [l, k]) => {
    const r = b.shadowRoot, chip = r.querySelector('.pchip'), dis = r.querySelector('.pdchip'), badge = r.querySelector(`.fn[data-fn="${l}"] .pbadge`);
    return {
      n: ((b._model && b._model.problems) || []).length, chip: chip ? chip.textContent.trim() : null, dis: dis ? dis.textContent.trim() : null,
      badge: badge ? badge.querySelector('[aria-hidden="true"]').textContent : null,
      box: !!r.querySelector('.node[data-key="cover.garage_door_old"] ha-icon.prob'), arrow: [...r.querySelectorAll('path.e.prob')].some((p) => p.dataset.edge === `cover.garage_door_old>${k}`),
      rows: [...b._$.drawer.querySelectorAll('.prow')].length,
    };
  }, [lid, KEY]);
  const stored = async () => ((await store(page)).layouts[lid] || {}).dismissed || [];
  const two = await until(async () => { const v = await seen(); return v.n === 2 && v.badge === '2' ? v : null; }, 15000);
  check('0.9.0 two problems to start with: "2 problems", badge 2, nothing dismissed', !!two && two.chip === '2 problems' && !two.dis, two);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const btn = await el(page, (b, k) => { const x = b._$.drawer.querySelector(`[data-act="pdis"][data-k="${k}"]`); return x && x.getAttribute('aria-label'); }, SVC);
  check('0.9.0 each problem has a Dismiss button that says which one', /^Dismiss: The action notify\.mobile_app_gone_phone doesn.t exist/.test(btn || ''), btn);
  await fbq(page, `.drawer [data-act="pdis"][data-k="${SVC}"]`).click();
  const one = await until(async () => { const v = await seen(); return v.n === 1 ? v : null; }, 5000);
  check('0.9.0 two problems, one dismissed: the chip stays, says 1, and Dismissed appears', !!one && one.chip === '1 problem' && one.dis === '1 dismissed', one);
  check('0.9.0 ... the list\'s badge counts down to 1', !!one && one.badge === '1', one);
  check('0.9.0 ... and the drawer lists the one left, with a way to the dismissed one', !!one && one.rows === 1 && (await el(page, (b) => !!b._$.drawer.querySelector('.pother [data-act="pdis-list"]'))), one);
  const st1 = await until(async () => { const d = await stored(); return d.length ? d : null; }, 5000);
  check('0.9.0 the dismissal is kept with the function (shared, synced): what, and when', !!st1 && st1.length === 1 && st1[0].k === SVC && st1[0].at > 0 && !st1[0].gone, st1);
  // the toast's Undo brings it straight back
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click();
  const undone = await until(async () => { const v = await seen(); return v.n === 2 ? v : null; }, 5000);
  check('0.9.0 Undo on the toast brings it back', !!undone && undone.chip === '2 problems' && !undone.dis && undone.badge === '2', undone);
  await fbq(page, `.drawer [data-act="pdis"][data-k="${SVC}"]`).click();
  await until(async () => (await seen()).n === 1 || null, 5000);
  await fbq(page, `.drawer [data-act="pdis"][data-k="${MISS}"]`).click();
  const none = await until(async () => { const v = await seen(); return v.n === 0 ? v : null; }, 5000);
  check('0.9.0 the only problem left, dismissed: the chip goes, Dismissed stays (2)', !!none && !none.chip && none.dis === '2 dismissed', none);
  check('0.9.0 ... the badge next to the function\'s name goes', !!none && !none.badge, none);
  check('0.9.0 ... and so do the marks on the box and the arrow', !!none && !none.box && !none.arrow, none);
  // the Dismissed menu: what's there, and Bring back
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.pdchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const menu = await el(page, (b) => ({ title: b._$.drawer.querySelector('.dtitle').textContent, rows: [...b._$.drawer.querySelectorAll('.prow')].map((r) => r.querySelector('.ptxt').textContent), back: b._$.drawer.querySelectorAll('[data-act="pdis-back"]').length, dis: b._$.drawer.querySelectorAll('[data-act="pdis"]').length }));
  check('0.9.0 Dismissed opens the dismissed ones, each with Bring back', /^Dismissed: /.test(menu.title) && menu.rows.length === 2 && menu.back === 2 && menu.dis === 0, menu);
  await fbq(page, `.drawer [data-act="pdis-back"][data-k="${MISS}"]`).click();
  const back = await until(async () => { const v = await seen(); return v.n === 1 ? v : null; }, 5000);
  check('0.9.0 Bring back: it counts again, on the chip, the badge and the board', !!back && back.chip === '1 problem' && back.dis === '1 dismissed' && back.badge === '1' && back.box, back);
  // a fresh page: still dismissed
  await page.reload();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 20000 });
  const again = await until(async () => { const v = await seen(); return v.n === 1 && v.dis ? v : null; }, 15000);
  check('0.9.0 after a reload, what was dismissed still is', !!again && again.chip === '1 problem' && again.dis === '1 dismissed', again);
  // fixed: the dismissal notes since when, and is forgotten a day later
  page.allowFail = [/^automation\/config$/];
  await api(page, 'DELETE', `config/automation/config/${ID}`);
  await until(() => page.evaluate((k) => !document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await el(page, (b) => { b._configChanged(); return b._open(b._data.ui.current, true); });
  const gone = await until(async () => { const d = await stored(); return d.length && d[0].gone ? d : null; }, 10000);
  check('0.9.0 once the problem is fixed, the dismissal notes when it went', !!gone && gone.length === 1 && gone[0].k === SVC, gone);
  check('0.9.0 ... and nothing shows: no chip, no Dismissed, no badge', !!(await until(async () => { const v = await seen(); return !v.chip && !v.dis && !v.badge ? v : null; }, 5000)));
  await el(page, (b, l) => { b._data.layouts[l].dismissed[0].gone -= 25 * 3600 * 1000; return b._open(b._data.ui.current, true); }, lid);
  const forgot = await until(async () => { const d = await stored(); return d.length === 0 ? true : null; }, 10000);
  check('0.9.0 a day after it\'s fixed the dismissal is forgotten (so if it breaks again, it shows)', !!forgot);
  check('0.9.0 dismissing: no errors', page.logs.length === 0, page.logs);
});

test('0.9.1 focus goes back to what opened a dialog or the drawer, even when the board redrew it meanwhile', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const focused = () => el(page, (b) => { const a = b.shadowRoot.activeElement; return a ? (a.dataset.act || a.className || a.tagName) : null; });
  await fbq(page, '.lfoot [data-act="about"]').focus();
  await page.keyboard.press('Enter');
  await fbq(page, '.modal .dlg').waitFor({ timeout: 5000 });
  // the list is drawn anew while the dialog is open (a count changed): the About button is a new element
  await el(page, (b) => b._renderList());
  await page.keyboard.press('Escape');
  const back = await until(async () => { const f = await focused(); return f === 'about' ? f : null; }, 3000);
  check('0.9.1 a dialog gives focus back to its button, though the list was redrawn while it was open', back === 'about', await focused());
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').focus();
  await page.keyboard.press('Enter');
  await fbq(page, '.drawer .dhead').waitFor({ timeout: 5000 }); await page.waitForTimeout(200);
  await el(page, (b) => b._renderHeader());
  await page.keyboard.press('Escape');
  const back2 = await until(async () => { const f = await focused(); return f === 'lens' ? f : null; }, 3000);
  check('0.9.1 ... and so does the drawer, though the toolbar was redrawn', back2 === 'lens' && await el(page, (b) => b.shadowRoot.activeElement.dataset.v === 'history'), await focused());
  check('0.9.1 focus back: no errors', page.logs.length === 0, page.logs);
});

test('0.9.1 a layout another board saved meanwhile, unheard of: the save meets the conflict and takes that layout', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const label = await el(page, (b) => b._model.label);
  // this board's first save, so the store has its layout at a revision this board knows
  await el(page, (b) => { const L = b._data.layouts[b._model.label]; L.notes = (L.notes || []).concat([{ id: 'n1', text: 'mine', x: 0, y: 0 }]); b._save(); });
  await until(() => ((fake.store.data.layouts || {})[label] || { notes: [] }).notes.some((n) => n.text === 'mine') || null, 8000);
  // another board saves it, and word of that doesn't reach this one (lost, or still on its way)
  const other = JSON.parse(JSON.stringify(fake.store.data.layouts[label]));
  other.notes = [{ id: 'n2', text: 'from the other board', x: 40, y: 40 }];
  fake.store.data = Object.assign({}, fake.store.data, { layouts: Object.assign({}, fake.store.data.layouts, { [label]: other }) });
  fake.store.revs = Object.assign({}, fake.store.revs, { [label]: (fake.store.revs[label] || 0) + 1 });
  // this board then changes it too: its save carries the old revision
  await el(page, (b) => { const L = b._data.layouts[b._model.label]; L.notes = (L.notes || []).concat([{ id: 'n3', text: 'mine too', x: 80, y: 0 }]); b._save(); });
  const took = await until(() => el(page, (b, l) => ((b._data.layouts[l] || {}).notes || []).some((n) => n.text === 'from the other board') || null, label), 8000);
  const kept = (fake.store.data.layouts[label].notes || []).map((n) => n.text);
  check('0.9.1 a save at a stale revision is refused, and this board takes the other board\'s layout', !!took && kept.join() === 'from the other board', { kept, mine: await el(page, (b, l) => (b._data.layouts[l].notes || []).map((n) => n.text), label) });
  check('0.9.1 ... and says it was rearranged on another board', /another board/.test(await fbq(page, '.toast').textContent().catch(() => '')));
  check('0.9.1 conflict: no errors', page.logs.length === 0, page.logs);
});

test('0.9.1 a simulated state stays marked when Home Assistant\'s word of it comes after its answer', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const DOOR = 'cover.garage_door';
  // the answer to setting the state comes first, the state event 300 ms later (on a busy Home Assistant)
  fake.stateLag = 300;
  // (0.22.0: a test step changes Home Assistant, so the write gateway takes it only in Full manager mode, as the
  // board's own button does)
  await el(page, (b, k) => { b._fbMode = 'full'; return b._execTest({ kind: 'state', target: k, state: 'open' }); }, DOOR);
  const mark = () => el(page, (b, k) => { const n = b._els.get(k); return !!n && n.classList.contains('sim'); }, DOOR);
  const shown = await until(async () => (await mark()) || null, 3000);
  await sleep(800);
  check('0.9.1 a simulated state is marked, though Home Assistant\'s state event came after its answer', !!shown && await mark());
  await fake.setState(DOOR, 'closed');
  check('0.9.1 ... and the mark goes when the device reports', await until(async () => !(await mark()) || null, 3000));
  check('0.9.1 simulated: no errors', page.logs.length === 0, page.logs);
});

test('0.9.1 an arrow\'s choices come in the same order every time, whatever order Home Assistant lists them in', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const k = 'input_boolean.garage_auto_close';
  const order = async (list) => {
    fake.answers = { get_triggers_for_target: list, get_conditions_for_target: list.map((t) => t.replace('turned_', 'is_')) };
    return el(page, (b, k) => b._linkChoices({ kinds: ['trigger', 'condition'], other: k }).then((cs) => cs.map((c) => c.item.trigger || c.item.condition)), k);
  };
  const a = await order(['switch.turned_on', 'switch.turned_off']), b = await order(['switch.turned_off', 'switch.turned_on']);
  fake.answers = null;
  check('0.9.1 an arrow\'s choices come in one order, whatever order Home Assistant lists them in (they were in its order, which changes)', JSON.stringify(a) === JSON.stringify(b) && a.length >= 4, { a, b });
});

test('0.9.2 a board started on another board\'s registries keeps a function made elsewhere since', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  // this board closes (you go to another page in Home Assistant); its registries stay for the next board in this tab
  await page.evaluate(() => { document.querySelector('functions-board').remove(); });
  // meanwhile another admin, on another device, makes a function: a new label, on the list, with a layout
  const lid = 'fb_elsewhere';
  fake.labels.push({ label_id: lid, name: 'Made elsewhere', icon: 'mdi:star', color: null, description: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  const layout = { nodes: { 'automation.garage_left_open': { x: 10, y: 20 } }, notes: [{ id: 'n1', text: 'from the other board', x: 0, y: 0 }] };
  fake.store.data = Object.assign({}, fake.store.data, { functions: fake.store.data.functions.concat([lid]), layouts: Object.assign({}, fake.store.data.layouts, { [lid]: layout }) });
  fake.store.revs = Object.assign({}, fake.store.revs, { [lid]: 1 });
  // you come back to the board within a few minutes: a new board element in the same tab
  await page.evaluate(() => window.__fbAttach());
  await until(() => el(page, (b) => !!(b._data && !b._booting) || null), 10000);
  await fake.idle(800);
  const kept = fake.store.data.layouts[lid], listed = fake.store.data.functions.includes(lid);
  check('0.9.2 the other board\'s function and its layout are still in the store', !!kept && listed && JSON.stringify(kept) === JSON.stringify(layout), { listed, kept });
  check('0.9.2 ... and this board shows it', await until(() => el(page, (b, l) => b._data.functions.includes(l) || null, lid), 5000), await el(page, (b) => b._data.functions));
  // (0.37.0rc3: the order that rule is for today) another board's save arrives before this board has heard of the new
  // label: its registries are older than the board data, and nothing is taken off the list on their word
  const lid2 = 'fb_elsewhere_two';
  fake.store.data = Object.assign({}, fake.store.data, { functions: fake.store.data.functions.concat([lid2]), layouts: Object.assign({}, fake.store.data.layouts, { [lid2]: layout }) });
  fake.store.revs = Object.assign({}, fake.store.revs, { [lid2]: 1 });
  const early = await el(page, async (b, l) => { await b._onShared({ what: 'all' }); b._index(); return { listed: b._data.functions.includes(l), gone: !!(b._data.layouts[l] || {}).gone, newer: b._store.newer('reg', 'data') }; }, lid2);
  await fake.idle(600);
  check('0.9.2 a function saved elsewhere whose label this board hasn\'t heard of yet stays on the list, unmarked (registries older than the board data decide nothing)',
    early.listed && !early.gone && !early.newer && fake.store.data.functions.includes(lid2) && !(fake.store.data.layouts[lid2] || {}).gone, { early, stored: fake.store.data.layouts[lid2] });
  check('0.9.2 warm registries: no errors', page.logs.length === 0, page.logs);
});

test('0.9.1 a focused box keeps focus when the board is drawn again around it', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  // a box, focused from the keyboard (as roving focus does), then the board drawn anew (a state or a config
  // changed): every box is a new element, and focus must land on the same box again, not on the page
  const key = await el(page, (b) => { const n = [...b._els.values()][1]; n.focus(); return n.dataset.key; });
  await el(page, (b) => b._render());
  const now = await el(page, (b) => { const a = b.shadowRoot.activeElement; return a && a.classList.contains('node') ? a.dataset.key : (a ? a.tagName : null); });
  check('0.9.1 a focused box keeps focus when the board is drawn again', !!key && now === key, { key, now });
  check('0.9.1 redraw focus: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 the same board taken off the page and put back carries on', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const DOOR = 'cover.garage_door';
  // (the door is outside the function: its state is in its box's title)
  const sub = () => el(page, (b, k) => { const n = b._els.get(k); return n ? n.getAttribute('title') : null; }, DOOR);
  // taken off (its clock stops) and the same element put back, as a dashboard does with a card it moves
  await page.evaluate(() => { const b = document.querySelector('functions-board'), p = b.parentNode; b.remove(); window.__fbBack = () => p.appendChild(b); });
  await sleep(300);
  await page.evaluate(() => window.__fbBack());
  await fake.idle(400);
  const was = await sub();
  await fake.setState(DOOR, was && /· open/i.test(was) ? 'closed' : 'open');
  const want = was && /· open/i.test(was) ? /· closed/i : /· open/i;
  const now = await until(async () => { const t = await sub(); return t && want.test(t) ? t : null; }, 5000);
  check('0.10.0 put back, the board still shows what Home Assistant changes (its clock runs again)', !!now, { was, now: await sub() });
  check('0.10.0 put back: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 a call that fails is reported: in the Diagnostics file, anonymised or not', async ({ browser, fake }) => {
  const fs = require('fs');
  // the board's first read of this user's data fails (it carries on without it, as before)
  let failed = 0;
  fake.answers = { 'frontend/get_user_data': (m) => { if (m.key === 'functions_board' && !failed++) throw Object.assign(new Error('planted: light.someones_lamp is gone'), { code: 'planted_failure' }); return { value: null }; } };
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const file = async (anon) => {
    await fbq(page, '[data-act="about"]').first().click();
    await fbq(page, '.modal [data-act="diag"]').click();
    await fbq(page, '.modal .dlg.diag').waitFor({ timeout: 8000 });
    await fbq(page, `.modal input[name="${anon ? 'danon' : 'dreal'}"]`).check();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), fbq(page, '.modal [data-act="diag-go"]').click()]);
    const text = fs.readFileSync(await dl.path(), 'utf8');
    return { text, json: JSON.parse(text) };
  };
  const anon = await file(true);
  const e = (anon.json.board_errors || []).find((x) => x.code === 'planted_failure');
  check('0.10.0 a failed call is in the Diagnostics file: the kind of call, its type, its code', failed === 1 && !!e && e.kind === 'ws' && e.type === 'frontend/get_user_data', anon.json.board_errors);
  check('0.10.0 ... anonymised, without the failure\'s message (it can name things in a home)', !/someones_lamp/.test(anon.text));
  const real = await file(false);
  check('0.10.0 ... with real names, with its message', /light\.someones_lamp is gone/.test(real.text));
  // (the planted failure is reported, as it should be: nothing else is)
  const other = page.logs.filter((l) => !/frontend\/get_user_data failed \(planted_failure\)/.test(l));
  check('0.10.0 failure reported: no errors', other.length === 0 && other.length < page.logs.length, page.logs);
});

test('0.10.0 a config read before a save isn\'t taken for the saved one', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const K = 'automation.garage_left_open', id = fake.states.get(K).attributes.id;
  // the next read of its config answers what was there when it was asked, but slowly: the save lands meanwhile
  let hold = true;
  fake.answers = { 'automation/config': async (m) => {
    const a = fake.answers; fake.answers = null;
    const then = await fake.ws(m);
    fake.answers = a;
    if (hold && m.entity_id === K) { hold = false; await sleep(800); }
    return then;
  } };
  await el(page, (b, k) => { b._store.changed('cfg:'); window.__fbRead = b._fetchConfig(k); }, K);
  await sleep(100);
  fake.autos[id] = Object.assign({}, fake.autos[id] || {}, { alias: 'Garage: saved since' });
  delete fake.autoByEntity[K];
  await fake._automationSaved(id);
  const old = await el(page, () => window.__fbRead.then((c) => c && c.alias));
  const now = await el(page, (b, k) => b._fetchConfig(k).then((c) => c && c.alias), K);
  // (0.36.5, D14: a read made stale while it was in flight is read again, so what's asked as of now is as of now)
  check('0.36.5 (D14) a read asked before a save that lands meanwhile is read again: it answers what\'s there now', old === 'Garage: saved since', old);
  check('0.10.0 ... but isn\'t kept as the current config: the next read has the saved one', now === 'Garage: saved since', { old, now });
  check('0.10.0 config before a save: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 a restore planned just after an automation was deleted makes it again', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.garage_left_open', id = fake.states.get(K).attributes.id;
  await el(page, async (b, l) => { window.__fbSnap = await b._verSnapshot(l); }, lid);
  // deleted, and the plan made at once: before the board has heard of it, or reloaded its registries
  await fake.api('DELETE', 'config/automation/config/' + id);
  const plan = await el(page, (b, l) => b._verPlan(l, window.__fbSnap), lid);
  check('0.10.0 the plan made right after the delete makes the automation again (not "the same")', plan.recreate.includes(K) && !plan.same.includes(K), plan);
  check('0.10.0 restore plan: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 an automation turned off after the board was built becomes a warning without opening it again', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const K = 'automation.garage_left_open';
  const off = () => el(page, (b, k) => (b._model.problems || []).some((p) => p.kind === 'm_off' && p.ref === k), K);
  check('0.10.0 on to start with: no warning', !(await off()));
  // turned off elsewhere, with Home Assistant's word of it coming late (as on a busy one)
  await fake.setState(K, 'off', undefined, 400);
  const w = await until(async () => (await off()) || null, 8000);
  check('0.10.0 turned off, its warning shows, with no reopening', !!w);
  check('0.10.0 turned off later: no errors', page.logs.length === 0, page.logs);
});

// what Home Assistant changed while the board wasn't listening: an automation's config saved (no reload event
// reaches the board), and a function made on another board (no store message reaches it)
async function missWhileAway(page, fake) {
  const K = 'automation.garage_left_open', cfg = fake.autoByEntity[K];
  // (said plainly when the fake isn't as this needs it: the config it reads, the list the board has saved)
  if (!cfg || !Array.isArray(cfg.triggers) || !Array.isArray(fake.store.data.functions)) throw new Error('missWhileAway: ' + JSON.stringify({ cfg: cfg ? Object.keys(cfg) : null, store: Object.keys(fake.store.data || {}) }));
  fake.autoByEntity[K] = Object.assign({}, cfg, { triggers: cfg.triggers.concat([{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }]) });
  const lid = 'fb_while_away';
  fake.labels.push({ label_id: lid, name: 'Made while away', icon: 'mdi:star', color: null, description: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  fake.store.data = Object.assign({}, fake.store.data, { functions: fake.store.data.functions.concat([lid]) });
  return { K, lid };
}
// whether the board shows both: the new trigger's arrow, and the function on its list
const sawBoth = (page, K, lid) => el(page, (b, [k, l]) => (b._model && b._model.edges.some((e) => e.from === 'binary_sensor.movement_backyard' && e.to === k) && b._data.functions.includes(l)) || null, [K, lid]);
const shown = (page, K) => el(page, (b, k) => ({ fns: b._data.functions, trig: b._model && b._model.edges.filter((e) => e.to === k).map((e) => e.from) }), K);

test('0.10.0 a board put back on the page catches up with what changed while it was away', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  // taken off (a dashboard keeps its card while you're on another page), and put back later: the same element
  await page.evaluate(() => { const b = document.querySelector('functions-board'), p = b.parentNode; b.remove(); window.__fbBack = () => p.appendChild(b); });
  await fake.idle(300);
  const { K, lid } = await missWhileAway(page, fake);
  await page.evaluate(() => window.__fbBack());
  const ok = await until(() => sawBoth(page, K, lid), 8000);
  check('0.10.0 put back: the board shows the config saved and the function made while it was away', !!ok, await shown(page, K));
  check('0.10.0 caught up on its return: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 when the connection comes back, the board catches up with what it missed', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  // the connection lost (Home Assistant restarting, say): its changes meanwhile never reach the board
  const { K, lid } = await missWhileAway(page, fake);
  await fake.idle(300);
  const before = await sawBoth(page, K, lid);
  await page.evaluate(() => window.__fbReconnect());
  const ok = await until(() => sawBoth(page, K, lid), 8000);
  check('0.10.0 connection back: the board shows the config saved and the function made while it was down', !before && !!ok, { before, now: await shown(page, K) });
  check('0.10.0 caught up after the connection came back: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 a change saved while the board is off the page is written', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await fake.idle(300);
  await page.evaluate(() => { const b = document.querySelector('functions-board'), p = b.parentNode; b.remove(); window.__fbOff = b; window.__fbBack = () => { p.appendChild(b); window.__fbOff = null; }; });
  // (as when a load the board started before it left drops a gone layout, and saves)
  await page.evaluate((l) => { const b = window.__fbOff; b._layout(l).notes.push({ id: 'offpage', text: 'saved off the page', x: 0, y: 0 }); b._save(); }, lid);
  const written = await until(() => (((fake.store.data.layouts || {})[lid] || {}).notes || []).some((n) => n.id === 'offpage') || null, 5000);
  check('0.10.0 off the page, a save is written at once (its clock is stopped)', !!written, (fake.store.data.layouts || {})[lid]);
  await page.evaluate(() => window.__fbBack());
  check('0.10.0 saved off the page: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 an automation in the registry that isn\'t loaded: no config asked, no failure reported', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  // left over in the registry (its YAML gone): no state, no config; Home Assistant answers not_found for it
  const X = 'automation.fb_left_over';
  fake.entities.set(X, { entity_id: X, id: 'fbleftover01', platform: 'automation', unique_id: 'fbleftover', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Left over', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  const n0 = fake.calls.length;
  await el(page, (b) => { b._store.changed('reg'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, X), 8000);
  await el(page, (b) => b._scanProblems());
  await fake.idle(400);
  const asked = fake.calls.slice(n0).filter((c) => c.type === 'automation/config' && c.msg.entity_id === X).length;
  const errs = await el(page, (b) => b._ha.errors.map((e) => e.what + ' ' + e.code));
  check('0.10.0 not loaded: its box is on the board, and its config isn\'t asked for', asked === 0, { asked });
  check('0.10.0 not loaded: no failure reported for it', errs.length === 0, errs);
  check('0.10.0 not loaded: no errors', page.logs.length === 0, page.logs);
});

// 0.11.3 versions: make active, Save and Save as copy (found on a real home: going back to a good version from a
// throwaway left the good one not active)
test('0.11.3 versions: a version is made active, never overwritten but by Save; unsaved changes; Save as copy', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const LEFT = 'automation.garage_left_open', aid = fake.states.get(LEFT).attributes.id, orig = JSON.parse(JSON.stringify(fake.autos[aid]));
  const setAlias = async (alias, extra) => { fake.autos[aid] = Object.assign({}, fake.autos[aid], { alias }, extra || {}); if (fake.autoByEntity[LEFT]) fake.autoByEntity[LEFT] = Object.assign({}, fake.autoByEntity[LEFT], { alias }, extra || {}); await el(page, (b) => b._store.changed('cfg:')); };
  const rows = () => el(page, async (b) => { await b._renderVersions(); return [...b._$.drawer.querySelectorAll('.vlist .vrow')].map((r) => ({ id: r.dataset.id || null, name: r.querySelector('.vh b').textContent, on: r.classList.contains('on'), top: r.classList.contains('top'), save: !!r.querySelector('[data-act="ver-over"]') })); });
  const snapOf = async (id) => (await ws(page, { type: 'functions_board/version_get', label: garage, version_id: id })).snapshot.items[LEFT].cfg;
  const newVersion = async (name) => {
    await fbq(page, '.drawer [data-act="ver-new"]').first().click();
    await fbq(page, '.modal input[name="vname"]').fill(name);
    await fbq(page, '.modal [data-act="ver-save"]').click();
    await until(async () => (await rows()).some((r) => r.name === name) || null, 8000);
  };
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 10000 });
  await newVersion('Good');
  await setAlias('Garage: left open (broken)', { actions: [] });
  let R = await rows();
  check('0.11.3 a change shows "Unsaved changes" at the top, with Save (over Good) and Save as copy', R[0].top && R[0].on && R[0].id === null && /Unsaved/.test(R[0].name) && R[0].save && !R.find((r) => r.name === 'Good').on, R);
  await newVersion('Throwaway');
  R = await rows();
  check('0.11.3 Save as copy makes a new version, pinned at the top as the active one, with Save and Save as copy on it', R[0].name === 'Throwaway' && R[0].top && R[0].on && R[0].save
    && !(await fbq(page, '.drawer .vrow.top [data-act="ver-restore"]').count()) && (await fbq(page, '.drawer .vrow.top [data-act="ver-new"]').count()) === 1, R);
  // only the layout changed (no wiring): that's a change too (0.11.3), Save over Throwaway keeps the layout in it
  const thr = R[0].id;
  await el(page, (b, l) => { b._data.layouts[l].dir = 'down'; b._save(); }, garage);
  R = await rows();
  check('0.11.3 only the layout changed: Unsaved changes, the same as Throwaway but for the layout, with Save', R[0].id === null && R[0].save && /Throwaway/.test(await fbq(page, '.drawer .vrow.top .vm').textContent()) && /layout/.test(await fbq(page, '.drawer .vrow.top .vm').textContent()) && !R.find((r) => r.id === thr).on, R);
  await fbq(page, '.drawer .vrow.top [data-act="ver-over"]').click();
  await fbq(page, '.modal [data-act="ver-over-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 8000);
  const throwLayout = (await ws(page, { type: 'functions_board/version_get', label: garage, version_id: thr })).snapshot.layout;
  R = await rows();
  check('0.11.3 ... Save puts the layout in the version, and it\'s the active one again', !!throwLayout && throwLayout.dir === 'down' && R[0].id === thr && R[0].on, throwLayout && throwLayout.dir);
  // a position left over from a box that's gone isn't a change
  await el(page, (b, l) => { b._data.layouts[l].nodes['automation.gone_long_ago'] = { x: 5, y: 5 }; b._save(); }, garage);
  R = await rows();
  check('0.11.3 ... a position left over from a box that\'s gone isn\'t a change', R[0].id === thr && R[0].on, R);
  const good = R.find((r) => r.name === 'Good'), bad = R.find((r) => r.name === 'Throwaway');
  // back to Good, with Home Assistant writing the config back a little differently from how it was saved (as it
  // does: a field it adds), so what's there after isn't byte for byte the version
  const saved = fake._automationSaved.bind(fake);
  fake._automationSaved = async (id) => { fake.autos[id] = Object.assign({ description: 'as Home Assistant writes it' }, fake.autos[id]); return saved(id); };
  await el(page, (b, id) => b._verRestore(id), good.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const dlg = await fbq(page, '.modal .vrdlg').innerText();
  check('0.11.3 making Good active: the dialog says what\'s there now is saved as the throwaway, so nothing needs saving', /already saved as "Throwaway"/.test(dlg) && !(await fbq(page, '.modal input[name="vbackup"]').count()), dlg.slice(0, 300));
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000);
  await fake.idle(400);
  R = await rows();
  check('0.11.3 ... Good is active, pinned at the top', R[0].id === good.id && R[0].on && R[0].top && !R.find((r) => r.id === bad.id).on, R);
  check('0.11.3 ... though Home Assistant wrote it back with a field more', fake.autos[aid].description === 'as Home Assistant writes it');
  check('0.11.3 ... and the throwaway is still there as it was saved', (await snapOf(bad.id)).alias === 'Garage: left open (broken)' && (await snapOf(good.id)).alias === orig.alias);
  fake._automationSaved = saved;
  // a real change, then Save over Good
  await setAlias('Garage: left open (better)');
  R = await rows();
  check('0.11.3 a change after making Good active: "Unsaved changes", and Save is over Good', R[0].id === null && R[0].save && /Good/.test(await fbq(page, '.drawer .vrow.top .vm').textContent()), R);
  await fbq(page, '.drawer [data-act="ver-over"]').click();
  const over = await fbq(page, '.modal .dlg').innerText();
  check('0.11.3 Save asks first, naming the version it replaces, and offers Save as copy instead', /Save over "Good"\?/.test(over) && /Save as copy/.test(over), over);
  await fbq(page, '.modal [data-act="ver-over-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 8000);
  R = await rows();
  check('0.11.3 ... Good now holds the change and is active; the throwaway is untouched', R[0].id === good.id && R[0].on && (await snapOf(good.id)).alias === 'Garage: left open (better)' && (await snapOf(bad.id)).alias === 'Garage: left open (broken)', R);
  // unsaved changes, then make the throwaway active: saving them first is ticked
  await setAlias('Garage: left open (unsaved)');
  await el(page, (b, id) => b._verRestore(id), bad.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  check('0.11.3 making another version active with unsaved changes: saving them first is ticked', await fbq(page, '.modal input[name="vbackup"]').isChecked());
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000);
  await fake.idle(400);
  R = await rows();
  const kept = R.find((r) => /Before making "Throwaway" active/.test(r.name));
  check('0.11.3 ... they\'re kept as a new version, and the throwaway is active', R[0].id === bad.id && R[0].on && !!kept && (await snapOf(kept.id)).alias === 'Garage: left open (unsaved)', R);
  check('0.11.3 versions: no errors', page.logs.length === 0, page.logs);
});

// an automation or script added to the fake Home Assistant, as its editor would make it
async function addPiece(page, fake, id, config, labels = []) {
  const [dom, oid] = id.split('.'), uid = 'fb' + oid;
  fake.entities.set(id, { entity_id: id, id: 'fbid' + oid, platform: dom, unique_id: dom === 'automation' ? uid : oid, labels: labels.slice(), area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: config.alias, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  if (dom === 'automation') { fake.autos[uid] = Object.assign({ id: uid }, config); await fake.setState(id, 'on', { friendly_name: config.alias, id: uid, last_triggered: null, mode: 'single', current: 0 }); }
  else { fake.scripts[oid] = config; await fake.setState(id, 'off', { friendly_name: config.alias, last_triggered: null, mode: 'single', current: 0 }); }
  await el(page, (b) => b._store.changed('reg'));
}
const rows = (page) => el(page, (b) => b._mgr.cands.map((c) => ({ name: c.name, key: c.key, members: c.members, parts: c.parts.length, offers: c.offers.length, fn: c.fn })));
const rowWith = async (page, id) => (await rows(page)).find((c) => c.members.includes(id));
const card = (page, r) => fbq(page, `.page .cand[data-key="${r.key}"]`);
async function openImport(page) {
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
}

test('0.11.0 the import offers to merge groups that may be one system, says why, and separates them again', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  // a bedtime system that also switches the garage's left-open alert on and off
  await addPiece(page, fake, 'automation.fb_bedtime_lights_out', { alias: 'Bedtime: lights out', triggers: [{ trigger: 'time', at: '22:30:00' }], conditions: [], actions: [
    { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }, { action: 'lock.lock', target: { entity_id: 'lock.front_door' } },
    { action: 'automation.turn_on', target: { entity_id: 'automation.garage_left_open' } }] });
  await addPiece(page, fake, 'automation.fb_bedtime_lamp', { alias: 'Bedtime: bedside glow', triggers: [{ trigger: 'state', entity_id: 'light.bed_light', to: 'off' }], conditions: [],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.ceiling_lights' }, data: { brightness_pct: 5 } }] });
  await holds(page, 'automation.fb_bedtime_lamp', 'on');
  await openImport(page);
  const bed = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 Bedtime is a group of its own', bed && bed.members.includes('automation.fb_bedtime_lamp') && !bed.members.includes('automation.garage_left_open'), bed);
  const offer = bed && (await card(page, bed).locator('.coffer').count()) ? await card(page, bed).locator('.coffer').innerText() : '';
  check('0.11.0 it offers to merge with the garage, and says why', /Merge with Garage/.test(offer) && /Bedtime: lights out turns Garage: left open on and off/.test(offer), offer);
  if (!offer) return;
  await card(page, bed).locator('[data-act="mgr-merge"]').click();
  const m = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 merged: one group with both, named after both', m.parts === 2 && m.members.includes('automation.garage_left_open') && m.name === 'Garage & Bedtime', m);
  const made = (await card(page, m).locator('.cmade').count()) ? await card(page, m).locator('.cmade').innerText() : '';
  check('0.11.0 merged: it says what it\'s made from', /Made from/.test(made) && /Garage/.test(made) && /Bedtime/.test(made) && /Separate/.test(made), made);
  check('0.11.0 merged: focus is on the merged group', await el(page, (b, k) => { const a = b.shadowRoot.activeElement; return !!(a && a.closest(`.cand[data-key="${k}"]`)); }, m.key));
  if (!/Separate/.test(made)) return;
  await card(page, m).locator('[data-act="mgr-split"]').click();
  const apart = (await rows(page)).filter((c) => c.members.includes('automation.fb_bedtime_lights_out') || c.members.includes('automation.garage_left_open'));
  check('0.11.0 Separate: the two groups again', apart.length === 2 && apart.every((c) => c.parts === 1), apart);
  // Merge into…: any other group
  const b2 = await rowWith(page, 'automation.fb_bedtime_lights_out');
  await card(page, b2).locator('[data-act="mgr-merge-menu"]').click();
  const items = await page.locator('functions-board .menu [data-act="mgr-merge-to"]').allInnerTexts();
  check('0.11.0 Merge into lists the other groups', items.some((t) => /Morning/.test(t)) && items.some((t) => /Garage/.test(t)) && !items.some((t) => /Bedtime/.test(t)), items);
  await page.locator('functions-board .menu [data-act="mgr-merge-to"]', { hasText: 'Morning' }).click();
  const bm = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 Merge into: Bedtime and Morning are one group', bm.parts === 2 && bm.members.includes('automation.morning_lights_and_blinds'), bm);
  if (bm.parts !== 2) return;
  await card(page, bm).locator('[data-act="mgr-split"]').click();
  // merged with the garage again, renamed, ticked kept through it, imported as one function
  const b3 = await rowWith(page, 'automation.fb_bedtime_lights_out');
  await card(page, b3).locator('[data-act="mgr-expand"]').click();
  await card(page, b3).locator('input[data-id="automation.fb_bedtime_lamp"]').uncheck();
  await card(page, b3).locator('[data-act="mgr-merge"]').click();
  const m2 = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 a piece unticked stays unticked when its group is merged', !(await card(page, m2).locator('input[data-id="automation.fb_bedtime_lamp"]').isChecked()));
  await card(page, m2).locator('input.cname').fill('Evening');
  await card(page, m2).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.some((l) => b._fnName(l) === 'Evening')), 15000);
  await fake.idle(400);
  const lid = await el(page, (b) => b._data.functions.find((l) => b._fnName(l) === 'Evening'));
  check('0.11.0 the merged group is one function with both systems in it', !!lid && await hasLabel(page, 'automation.fb_bedtime_lights_out', lid) && await hasLabel(page, 'automation.garage_left_open', lid), lid);
  check('0.11.0 ... without the piece left unticked', !!lid && !(await hasLabel(page, 'automation.fb_bedtime_lamp', lid)));
  const done = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 imported: it can\'t be separated any more', done && done.fn === lid && !(await card(page, done).locator('[data-act="mgr-split"]').count()), done);
  check('0.11.0 merging: no errors', page.logs.length === 0, page.logs);
});

test('0.11.0 a category over two groups is an offer to merge them; one over a single group still brings in what\'s filed there', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  fake.categories.automation = [{ category_id: 'CATDAILY', name: 'Daily', icon: 'mdi:calendar' }, { category_id: 'CATUPKEEP', name: 'Upkeep', icon: 'mdi:wrench' }];
  const file = (id, cid) => { fake.entities.get(id).categories = { automation: cid }; };
  file('automation.garage_left_open', 'CATDAILY'); file('automation.morning_lights_and_blinds', 'CATDAILY');
  ['automation.furnace_filter_count_down_daily', 'automation.furnace_filter_due_alert', 'automation.backyard_motion_light'].forEach((id) => file(id, 'CATUPKEEP'));
  await el(page, (b) => b._store.changed('reg'));
  await openImport(page);
  const g = await rowWith(page, 'automation.garage_left_open');
  const offer = g && (await card(page, g).locator('.coffer').count()) ? await card(page, g).locator('.coffer').innerText() : '';
  check('0.11.0 the garage and the morning are filed under one category: an offer to merge them', /Merge with Morning/.test(offer) && /Filed under Daily/.test(offer) && !g.members.includes('automation.morning_lights_and_blinds'), { offer, g });
  if (!offer) return;
  await card(page, g).locator('[data-act="mgr-merge"]').click();
  const m = await rowWith(page, 'automation.garage_left_open');
  check('0.11.0 merged by their category, it\'s named after it', m && m.parts === 2 && m.name === 'Daily' && m.members.includes('automation.morning_lights_and_blinds'), m);
  const u = await rowWith(page, 'automation.furnace_filter_due_alert');
  const src = u ? await card(page, u).locator('.csrc').last().innerText() : '';
  check('0.11.0 a category over one group brings in what else is filed there, named after it', u && u.name === 'Upkeep' && u.members.includes('automation.backyard_motion_light') && /category \+ wiring/.test(src), { u, src });
  check('0.11.0 categories: no errors', page.logs.length === 0, page.logs);
});

test('0.11.0 the import reads Node-RED flows while the board does: a flow\'s scripts are one group, the flow listed; a disabled tab is marked on its box', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  await addPiece(page, fake, 'script.fb_pond_fill_on', { alias: 'Pond fill on', sequence: [{ action: 'switch.turn_on', target: { entity_id: 'switch.decorative_lights' } }] });
  await addPiece(page, fake, 'script.fb_pond_fill_off', { alias: 'Pond fill off', sequence: [{ action: 'switch.turn_off', target: { entity_id: 'switch.decorative_lights' } }] });
  const nrGroup = { id: 't1:a1', tab: 't1', tabLabel: 'Pond flows', name: 'Pond level', size: 5, trig: ['binary_sensor.basement_floor_wet'], read: [], change: [], calls: ['script.fb_pond_fill_on', 'script.fb_pond_fill_off'], events: [], off: true };
  await openImport(page);
  check('0.11.0 Node-RED off: the scripts no flow of Home Assistant\'s runs are in no group', !(await rowWith(page, 'script.fb_pond_fill_on')));
  // the board reads Node-RED (its switch on), and a flow runs both scripts
  await el(page, (b, g) => { b._data.ui.nodered = true; b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [g] }; }, nrGroup);
  await fbq(page, '.page [data-act="mgr-rescan"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const r = await rowWith(page, 'script.fb_pond_fill_on');
  check('0.11.0 Node-RED on: the two scripts the flow runs are one group', r && r.members.includes('script.fb_pond_fill_off') && !r.members.some((x) => x.startsWith('nr:')), r);
  if (!r) return;
  await card(page, r).locator('[data-act="mgr-expand"]').click();
  const flow = (await card(page, r).locator('.mrow2').count()) ? await card(page, r).locator('.mrow2').innerText() : '';
  check('0.11.0 the flow is listed with the group, and its tab is disabled', /Pond level/.test(flow) && /Pond flows, which is disabled/.test(flow), flow);
  await card(page, r).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.length >= 1), 15000);
  await el(page, (b) => b._pageToBoard());
  await fake.idle(400);
  const box = await until(() => el(page, (b) => {
    const n = b._model && b._model.nodes.get('nr:t1:a1'), d = b.shadowRoot.querySelector('.node[data-key="nr:t1:a1"]');
    return n && d ? { text: b._status(n).text, off: d.classList.contains('off') } : null;
  }), 8000);
  check('0.11.0 the flow\'s box says its tab is disabled, and is drawn off', box && /its tab is disabled/.test(box.text) && box.off, box);
  check('0.11.0 Node-RED in the import: no errors', page.logs.length === 0, page.logs);
});

test('0.11.0 deleting a function and its items never deletes what\'s shared: it stays, in its other functions', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const furnace = await openFn(page, /furnace/i), garage = await el(page, (b) => b._data.functions.find((l) => /garage/i.test(b._fnName(l))));
  // in the furnace function: its due alert is also in the garage function; its reset script is run by an automation
  // outside it; a third automation of it is read by a template helper outside it; its count-down is its own
  const DUE = 'automation.furnace_filter_due_alert', DOWN = 'automation.furnace_filter_count_down_daily', RESET = 'script.filter_reset', CHECK = 'automation.fb_filter_monthly_check';
  const lab = async (id, labels) => ws(page, { type: 'config/entity_registry/update', entity_id: id, labels });
  await lab(DUE, [furnace, garage]);
  await addPiece(page, fake, 'automation.fb_reset_on_button', { alias: 'Reset the filter from the button', triggers: [{ trigger: 'state', entity_id: 'button.push' }], conditions: [], actions: [{ action: 'script.filter_reset' }] });
  await addPiece(page, fake, CHECK, { alias: 'Furnace filter: monthly check', triggers: [{ trigger: 'time', at: '09:00:00' }], conditions: [], actions: [] });
  await lab(CHECK, [furnace]);
  fake.entities.set('sensor.fb_filter_report', { entity_id: 'sensor.fb_filter_report', id: 'fbidreport', platform: 'template', unique_id: 'fbreport', labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Filter report', icon: null, has_entity_name: false, entity_category: null, options: {} });
  fake.sources['sensor.fb_filter_report'] = { entities: [CHECK] };
  // a group outside holds one piece; a Node-RED flow runs another; a meter helper of the function was set up with a
  // sensor that isn't in it (deleting the helper would delete both)
  const WEEKLY = 'automation.fb_filter_weekly', SAY = 'script.fb_filter_say', PEAK = 'sensor.fb_filter_peak', OFF = 'sensor.fb_filter_offpeak';
  await addPiece(page, fake, WEEKLY, { alias: 'Furnace filter: weekly look', triggers: [{ trigger: 'time', at: '10:00:00' }], conditions: [], actions: [] });
  await addPiece(page, fake, SAY, { alias: 'Furnace filter: say it', sequence: [] });
  await lab(WEEKLY, [furnace]); await lab(SAY, [furnace]);
  await fake.setState('group.fb_upkeep', 'on', { friendly_name: 'Upkeep rules', entity_id: [WEEKLY] });
  await el(page, (b, s) => { b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [{ id: 't1:a1', tab: 't1', tabLabel: 'Upkeep flows', name: 'Filter talk', size: 3, trig: [], read: [], change: [], calls: [s], events: [], off: false }] }; }, SAY);
  fake.helperEntries = [{ entry_id: 'fbmeter1', domain: 'utility_meter', title: 'Filter meter' }];
  for (const [id, nm] of [[PEAK, 'Filter meter peak'], [OFF, 'Filter meter off-peak']]) {
    fake.entities.set(id, { entity_id: id, id: 'fbid' + nm.length + id.length, platform: 'utility_meter', unique_id: id, labels: id === PEAK ? [furnace] : [], categories: {}, area_id: null, device_id: null, config_entry_id: 'fbmeter1', disabled_by: null, hidden_by: null, name: null, original_name: nm, icon: null, has_entity_name: false, entity_category: null, options: {} });
    await fake.setState(id, '0', { friendly_name: nm });
  }
  await el(page, (b) => b._store.changed('reg'));
  await fake.idle(400);
  await fbq(page, '.title [data-act="fn-menu"]').click();
  await fbq(page, '.menu [data-act="fnm-delall"]').click();
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const rows = await page.locator('functions-board .modal .drow').evaluateAll((els) => els.map((x) => ({ text: x.innerText, on: x.querySelector('input').checked, off: x.querySelector('input').disabled })));
  const row = (re) => rows.find((r) => re.test(r.text)) || {};
  check('0.11.0 a piece also in another function stays, and says why', /stays: it's also in Garage/.test(row(/Furnace filter: due alert/).text) && row(/Furnace filter: due alert/).off && !row(/Furnace filter: due alert/).on, rows);
  check('0.11.0 a script run from outside the function stays, and says by what', /stays: used outside this function by Reset the filter from the button/.test(row(/Furnace filter: reset/).text) && row(/Furnace filter: reset/).off, rows);
  check('0.11.0 a piece a helper outside reads stays', /stays: used outside this function by Filter report/.test(row(/monthly check/).text) && row(/monthly check/).off, rows);
  check('0.11.0 a piece a group outside holds stays', /stays: used outside this function by Upkeep rules/.test(row(/weekly look/).text) && row(/weekly look/).off, rows);
  check('0.11.0 a script a Node-RED flow runs stays', /stays: used outside this function by Filter talk \(Node-RED\)/.test(row(/say it/).text) && row(/say it/).off, rows);
  check('0.11.0 a helper set up with something outside the function stays', /stays: deleting it would also delete Filter meter off-peak/.test(row(/Filter meter peak/).text) && row(/Filter meter peak/).off, rows);
  check('0.11.0 a piece nothing else has is ticked to go', row(/count down daily/).on && !row(/count down daily/).off, rows);
  const note = await fbq(page, '.modal').innerText();
  check('0.11.0 the dialog says what\'s shared is never deleted', /What's shared is never deleted/.test(note), note);
  // even ticked by hand, a shared piece isn't deleted
  await page.locator('functions-board .modal .drow', { hasText: 'due alert' }).locator('input').evaluate((x) => { x.disabled = false; x.checked = true; });
  await fbq(page, '.modal [data-act="del-go"]').click();
  await until(() => el(page, (b, l) => !b._data.functions.includes(l), furnace), 8000);
  await fake.idle(400);
  const there = (id) => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], id);
  check('0.11.0 the function\'s own piece is deleted', !(await there(DOWN)));
  const kept = {}; for (const id of [DUE, RESET, CHECK, WEEKLY, SAY, PEAK]) kept[id] = await there(id);
  check('0.11.0 every shared piece is still there', Object.values(kept).every(Boolean) && fake.helperEntries.length === 1, kept);
  check('0.11.0 ... and still in its other function', await hasLabel(page, DUE, garage) && !(await hasLabel(page, DUE, furnace)));
  check('0.11.0 deleting with what\'s shared: no errors', page.logs.length === 0, page.logs);
});

test('0.11.0 restoring a version never turns off or deletes what was added since and is shared: it only leaves the function', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i), morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
  // a version of the garage, saved before anything was added
  const snap = await el(page, (b, l) => b._verSnapshot(l), garage);
  const v = await ws(page, { type: 'functions_board/version_save', label: garage, name: 'Before', snapshot: snap });
  // added since: an automation also in the morning function, a script an automation outside runs, one of its own
  const SH = 'automation.fb_garage_and_morning', RUN = 'script.fb_garage_chime', OWN = 'automation.fb_garage_only';
  await addPiece(page, fake, SH, { alias: 'Garage and morning light', triggers: [{ trigger: 'time', at: '06:00:00' }], conditions: [], actions: [] });
  await addPiece(page, fake, RUN, { alias: 'Garage chime', sequence: [] });
  await addPiece(page, fake, OWN, { alias: 'Garage only check', triggers: [{ trigger: 'time', at: '07:00:00' }], conditions: [], actions: [] });
  await addPiece(page, fake, 'automation.fb_chime_at_noon', { alias: 'Chime at noon', triggers: [{ trigger: 'time', at: '12:00:00' }], conditions: [], actions: [{ action: 'script.fb_garage_chime' }] });
  for (const [id, labels] of [[SH, [garage, morning]], [RUN, [garage]], [OWN, [garage]]]) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels });
  // changed since, so restore writes them back: one also in the morning function, a script an automation outside
  // runs, and one only the garage's
  const LEFT = 'automation.garage_left_open', STOP = 'automation.garage_closed_stop_timer', aid = (k) => fake.states.get(k).attributes.id;
  const edit = (k, alias) => { fake.autos[aid(k)] = Object.assign({}, fake.autos[aid(k)], { alias }); if (fake.autoByEntity[k]) fake.autoByEntity[k] = Object.assign({}, fake.autoByEntity[k], { alias }); };
  edit(LEFT, 'Garage: left open (edited)'); edit(STOP, 'Garage: closed, stop timer (edited)');
  fake.scripts.close_garage = Object.assign({}, fake.scripts.close_garage, { alias: 'Close garage (edited)' });
  await addPiece(page, fake, 'automation.fb_close_at_night', { alias: 'Close at night', triggers: [{ trigger: 'time', at: '23:00:00' }], conditions: [], actions: [{ action: 'script.close_garage' }] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: LEFT, labels: [garage, morning] });
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); });
  await fake.idle(400);
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const text = await fbq(page, '.modal .vrdlg').innerText();
  check('0.11.0 restore: what\'s shared is listed apart, only taken out of the function, with why', /only taken out of this function \(never turned off or deleted\)/.test(text)
    && /Garage and morning light \(stays: it's also in Morning\)/.test(text) && /Garage chime \(stays: used outside this function by Chime at noon\)/.test(text), text);
  const sharedLine = (text.match(/Shared with another function[^\n]*/) || [''])[0];
  check('0.11.0 restore: what\'s only the function\'s is offered per-item actions, not listed as shared', !/Garage only check/.test(sharedLine) && /Garage only check/.test(text) && (await fbq(page, `.modal select.vextra[data-k="${OWN}"]`).count()) === 1, text);
  const warn = (await fbq(page, '.modal .vwshared').count()) ? await fbq(page, '.modal .vwshared').innerText() : '';
  check('0.11.0 restore warns that what it writes back changes in the other function too', /making this version active changes them there too/.test(warn) && /Garage: left open \(also in Morning\)/.test(warn), warn);
  check('0.11.0 ... and where something outside uses it', /Close garage \(used outside this function by Close at night\)/.test(warn), warn);
  check('0.11.0 ... but not for what only this function has (written back all the same)', !/stop timer/.test(warn) && /stop timer/.test(text), { warn, text });
  await fbq(page, `.modal select.vextra[data-k="${OWN}"]`).selectOption('delete');
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000);
  await fake.idle(500);
  const st = (id) => page.evaluate((k) => { const s = document.querySelector('home-assistant').hass.states[k]; return s ? s.state : null; }, id);
  check('0.11.0 restore: the function\'s own piece added since is deleted', (await st(OWN)) === null);
  check('0.11.0 restore: the shared automation is still there, still on, still in its other function, out of this one', (await st(SH)) === 'on' && await hasLabel(page, SH, morning) && !(await hasLabel(page, SH, garage)), { state: await st(SH) });
  check('0.11.0 restore: the script used outside is still there, out of this function', (await st(RUN)) !== null && !(await hasLabel(page, RUN, garage)));
  check('0.11.0 restoring with what\'s shared: no errors', page.logs.length === 0, page.logs);
});

// an automation or script added to the fake Home Assistant, as its editor would make it
async function addAuto(page, fake, id, config) {
  const oid = id.split('.')[1], uid = 'fb' + oid;
  fake.entities.set(id, { entity_id: id, id: 'fbid' + oid, platform: 'automation', unique_id: uid, labels: [], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: config.alias, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autos[uid] = Object.assign({ id: uid }, config);
  await fake.setState(id, 'on', { friendly_name: config.alias, id: uid, last_triggered: null, mode: 'single', current: 0 });
}

test('0.11.1 a scene or group draws no arrows to what it sets or holds, only into what triggers on it or reads it', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const SC = 'scene.fb_sleep', GR = 'group.fb_morning_lights', HLP = 'sensor.fb_sleep_since';
  const members = ['light.bed_light', 'light.ceiling_lights', 'light.kitchen_lights', 'light.office_rgbw_lights', 'cover.living_room_window', 'lock.front_door'];
  await fake.setState(SC, '2026-11-20T03:00:00+00:00', { friendly_name: 'Sleep', entity_id: members });
  await fake.setState(GR, 'on', { friendly_name: 'Morning lights', entity_id: ['light.kitchen_lights', 'light.bed_light'] });
  await addAuto(page, fake, 'automation.fb_sleep_at_night', { alias: 'Morning: sleep scene at night', triggers: [{ trigger: 'time', at: '22:30:00' }], conditions: [], actions: [{ action: 'scene.turn_on', target: { entity_id: SC } }, { action: 'homeassistant.turn_on', target: { entity_id: GR } }] });
  await addAuto(page, fake, 'automation.fb_after_sleep', { alias: 'Morning: after the sleep scene', triggers: [{ trigger: 'state', entity_id: SC }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.office_rgbw_lights' } }] });
  fake.entities.set(HLP, { entity_id: HLP, id: 'fbidsince', platform: 'template', unique_id: 'fbsince', labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Sleep since', icon: null, has_entity_name: false, entity_category: null, options: {} });
  await fake.setState(HLP, '3', { friendly_name: 'Sleep since' });
  fake.sources[HLP] = { entities: [SC] };
  const morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
  for (const id of ['automation.fb_sleep_at_night', 'automation.fb_after_sleep', HLP]) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [morning] });
  await el(page, (b) => b._store.changed('reg'));
  await openFn(page, /morning/i);
  await until(() => el(page, (b, [sc, l]) => { if (b._model && b._model.nodes.get(sc) && b._model.edges.some((e) => e.from === sc && e.role === 'source')) return true; b._open(l, true); return null; }, [SC, morning]), 12000, 700);
  const m = await el(page, (b, [sc, gr]) => ({ from: b._model.edges.filter((e) => e.from === sc).map((e) => e.role + ':' + e.to).sort(), group: b._model.edges.filter((e) => e.from === gr).map((e) => e.to).sort(),
    status: b._status(b._model.nodes.get(sc)).text, gstatus: b._status(b._model.nodes.get(gr)).text, groupWant: ['light.bed_light', 'light.kitchen_lights'].filter((x) => b._model.nodes.has(x)), onBoard: ['light.kitchen_lights', 'cover.living_room_window', 'light.office_rgbw_lights'].filter((x) => b._model.nodes.has(x)) }), [SC, GR]);
  check('0.11.1 the scene\'s members that are on the board are there (so arrows could have been drawn)', m.onBoard.length === 3, m);
  check('0.11.1 a scene draws no arrow to anything it sets', !m.from.some((x) => /^action:/.test(x) && members.includes(x.slice(7))), m.from);
  check('0.11.1 ... only into what triggers on it and what reads it', JSON.stringify(m.from) === JSON.stringify(['source:' + HLP, 'trigger:automation.fb_after_sleep']), m.from);
  check('0.11.1 its box says how many it sets', /sets 6 entities/.test(m.status), m.status);
  check('0.11.1 a group draws no arrow to its members either, those on the board included', m.groupWant.length > 0 && m.group.length === 0, m);
  check('0.11.1 its box says how many members it has', /2 members/.test(m.gstatus), m.gstatus);
  check('0.11.1 scenes: no errors', page.logs.length === 0, page.logs);
});

test('0.11.1 a loop through a scene is still found, with no arrow to what the scene sets', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const SC = 'scene.fb_evening', A = 'automation.fb_evening_again';
  await fake.setState(SC, '2026-11-20T03:00:00+00:00', { friendly_name: 'Evening', entity_id: ['light.kitchen_lights', 'light.bed_light'] });
  await addAuto(page, fake, A, { alias: 'Morning: evening scene when the kitchen lights come on', triggers: [{ trigger: 'state', entity_id: 'light.kitchen_lights', to: 'on' }], conditions: [], actions: [{ action: 'scene.turn_on', target: { entity_id: SC } }] });
  const morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
  await ws(page, { type: 'config/entity_registry/update', entity_id: A, labels: [morning] });
  await el(page, (b) => b._store.changed('reg'));
  await openFn(page, /morning/i);
  await until(() => el(page, (b, [a, l]) => { if (b._model && b._model.nodes.has(a) && b._model.nodes.has('light.kitchen_lights')) return true; b._open(l, true); return null; }, [A, morning]), 12000, 700);
  const m = await el(page, (b, [a, sc]) => ({ loops: b._model.edges.filter((e) => e.loop).map((e) => e.from + '>' + e.to).sort(), fromScene: b._model.edges.filter((e) => e.from === sc).map((e) => e.to) }), [A, SC]);
  check('0.11.1 the scene draws no arrow to the light it sets', !m.fromScene.includes('light.kitchen_lights'), m);
  check('0.11.1 ... and the loop through it is still marked', m.loops.includes(A + '>' + SC) && m.loops.includes('light.kitchen_lights>' + A), m);
  check('0.11.1 scene loop: no errors', page.logs.length === 0, page.logs);
});

test('0.11.1 the sandbox finds the device box of what an action on a device changes, not a box "not on this board", and says over it what was called', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const dev = await el(page, (b) => b._ents.find((e) => e.entity_id === 'climate.heatpump').device_id);
  // a second climate entity on the device (a second zone): an action on the device reaches both, and the step is still one arrow
  fake.entities.set('climate.fb_heatpump_zone2', { entity_id: 'climate.fb_heatpump_zone2', id: 'fbidhpz2', platform: 'demo', unique_id: 'fbhpz2', labels: [], categories: {}, area_id: null, device_id: dev, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'HeatPump zone 2', icon: null, has_entity_name: false, entity_category: null, options: {} });
  await fake.setState('climate.fb_heatpump_zone2', 'heat', { friendly_name: 'HeatPump zone 2', hvac_modes: ['off', 'heat'] });
  await addAuto(page, fake, 'automation.fb_heat_off_open', { alias: 'Garage open: heat pump off', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ action: 'climate.set_hvac_mode', target: { device_id: dev }, data: { hvac_mode: 'off' } }] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'automation.fb_heat_off_open', labels: [garage] });
  await el(page, (b) => b._store.changed('reg'));
  const D = 'device:' + dev;
  await until(() => el(page, (b, [d, l]) => { if (b._model && b._model.nodes.has(d)) return true; b._open(l, true); return null; }, [D, garage]), 12000, 700);
  check('0.11.1 the device is a box on the board and its entity is not', await el(page, (b, d) => b._model.nodes.has(d) && !b._model.nodes.has('climate.heatpump'), D));
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.eng.log.some((e) => e.kind === 'call' && e.key === 'automation.fb_heat_off_open')) || null), 15000);
  const f = await el(page, (b, d) => {
    const a = b._sbx.eng.log.find((e) => e.kind === 'call' && e.key === 'automation.fb_heat_off_open'), act = b._sbx.acts.find((x) => a.id >= x.a && a.id <= x.b);
    const fl = b._flowBuild(act);
    return { ghosts: [...fl.ghosts.keys()], links: fl.steps.flatMap((s) => s.links.map((l) => l.a + '>' + l.b)), boxes: fl.steps.filter((s) => s.e.kind === 'state' && s.e.key === 'climate.heatpump').map((s) => s.box) };
  }, D);
  check('0.11.1 no temporary box for the device\'s entity', !f.ghosts.includes('~climate.heatpump'), f);
  check('0.11.1 the action goes from the automation to the device box, once', f.links.filter((x) => x === 'automation.fb_heat_off_open>' + D).length === 1, f);
  check('0.11.1 ... and the entity\'s change shows on the device box', f.boxes.length > 0 && f.boxes.every((x) => x === D), f);
  // the call's step, and each entity's change: in words over the device box
  const say = async (re) => el(page, (b, [d, src]) => {
    const i = b._flow.steps.findIndex((s) => new RegExp(src).test(b._flowText(s.e)) && (s.box === d || s.links.some((l) => l.b === d)));
    if (i < 0) return { i };
    b._flowGo(i, false);
    return { i, says: [...b.shadowRoot.querySelectorAll('.flow .fsay')].map((x) => [x.dataset.key, x.textContent]) };
  }, [D, re.source]);
  await el(page, (b) => { b._clock.cancel('lit'); });
  const call = await say(/set_hvac_mode/);
  check('0.11.1 over the device box: the call, to which of its entities, with what', JSON.stringify(call.says) === JSON.stringify([[D, 'climate.set_hvac_mode → HeatPump, HeatPump zone 2 (hvac_mode: off)']]), call);
  const ch = await say(/HeatPump zone 2 →/);
  check('0.11.1 ... and on a change, which entity changed to what', ch.says && ch.says.length === 1 && ch.says[0][0] === D && /^HeatPump zone 2 → /i.test(ch.says[0][1]), ch);
  // a step after the call that says nothing over the device box: the call's words are still there, not marked
  const later = await el(page, (b, d) => {
    const c = b._flow.steps.findIndex((s) => s.e.kind === 'call' && b._flowSays(s).length), i = b._flow.steps.findIndex((s, j) => j > c && !b._flowSays(s).length);
    if (i < 0) return { i };
    b._flowGo(i, false);
    return { i, says: [...b.shadowRoot.querySelectorAll('.flow .fsay')].map((x) => [x.dataset.key, x.classList.contains('now'), x.textContent]) };
  }, D);
  check('0.11.1 the words stay over the box after their step, unmarked, until a later step there says more', later.i > 0 && later.says.length === 1 && later.says[0][0] === D && later.says[0][1] === false, later);
  // playing: each step's wait, up to the first with words over a box (played at once, not waited for)
  const waits = await el(page, (b) => {
    const got = [], after = b._clock.after.bind(b._clock), at = b._flow.steps.findIndex((s) => b._flowSays(s).length);
    b._clock.after = (name, ms, fn) => { if (name !== 'lit') return after(name, ms, fn); got.push([b._flow.at, ms]); if (b._flow.at < at) fn(); return null; };
    try { b._flowPlay(); } finally { b._clock.after = after; }
    return { at, got };
  });
  const wSay = waits.got.find(([i]) => i === waits.at), wRest = waits.got.filter(([i]) => i !== waits.at);
  check('0.11.1 playing: the step with words over a box waits long enough to read them (2 s or more), the others under 1 s', waits.at >= 0 && !!wSay && wSay[1] >= 2000 && wRest.length > 0 && wRest.every(([, ms]) => ms < 1000), waits);
  const own = await el(page, (b) => { const i = b._flow.steps.findIndex((s) => s.e.kind === 'trigger'); b._flowGo(i, false); return b.shadowRoot.querySelectorAll('.flow .fsay').length; });
  check('0.11.1 ... and nothing over a box that is what the step reached', own === 0, own);
  check('0.11.1 sandbox device: no errors', page.logs.length === 0, page.logs);
});

test('0.11.1 a trigger that starts both ways: a problem, said in the sandbox with Dismiss; any problem can be ignored for good', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const A = 'automation.fb_door_moved', K = 't_both|' + A;
  await addAuto(page, fake, A, { alias: 'Garage: door moved', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', from: ['closed', 'open'] }], conditions: [], actions: [] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: A, labels: [garage] });
  await el(page, (b) => b._store.changed('reg'));
  const probs = () => el(page, (b) => ({ shown: (b._model.problems || []).map((p) => p.kind + '|' + p.ref), dis: (b._model.dismissed || []).map((p) => p.kind + '|' + p.ref), ign: (b._model.ignored || []).map((p) => p.kind + '|' + p.ref) }));
  await until(() => el(page, (b, [k, l]) => { if (b._model && (b._model.problems || []).some((p) => p.kind + '|' + p.ref === k)) return true; b._open(l, true); return null; }, [K, garage]), 12000, 700);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const row = await el(page, (b, k) => { const r = b._$.drawer.querySelector(`[data-k="${k}"]`).closest('.prow'); return { text: r.querySelector('.ptxt').textContent, acts: [...r.querySelectorAll('[data-act]')].map((x) => x.dataset.act).concat(((b._probMore && b._probMore.get(k)) || []).map((x) => x.act)) }; }, K);
  check('0.11.1 a state trigger with From [closed, open] and no To is a warning that says why', /Garage: door moved \(automation\.fb_door_moved\) starts both ways: its trigger on Garage Door lists closed, open under From and has no To/.test(row.text), row);
  check('0.11.1 ... with Dismiss and Ignore for good (in sight or in its ⋯ menu, 0.21.0)', row.acts.includes('pdis') && row.acts.includes('pdis-ever'), row);
  // the sandbox says it when it happens, with Dismiss
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const setDoor = async (v) => {
    await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
    await fbq(page, '.drawer .sbval-sel').selectOption(v);
    await fbq(page, '.drawer [data-act="sbx-set"]').click();
    await until(() => el(page, (b, x) => (b._sbx && !b._sbx.busy && b._sbx.eng.get('cover.garage_door').state === x) || null, v), 10000);
  };
  await setDoor('open');
  const note = await until(() => el(page, (b, k) => { const x = b._$.drawer.querySelector(`.sbtl [data-act="sbx-pdis"][data-k="${k}"]`); return x ? x.closest('.dbrow').textContent : null; }, K), 5000);
  check('0.11.1 the sandbox says it started on a change into a From state, with Dismiss', /door moved started on Garage Door changing to open\. Its trigger lists open under From/.test(note || ''), note);
  await fbq(page, `.drawer [data-act="sbx-pdis"][data-k="${K}"]`).click();
  const p1 = await until(async () => { const v = await probs(); return v.dis.includes(K) ? v : null; }, 5000);
  check('0.11.1 Dismiss in the sandbox: the problem goes under Dismissed', !!p1 && !p1.shown.includes(K), p1);
  check('0.11.1 ... and the note isn\'t shown any more', !(await el(page, (b, k) => !!b._$.drawer.querySelector(`.sbtl [data-k="${k}"]`), K)));
  await setDoor('closed');
  const again = await el(page, (b) => ({ fired: b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === 'automation.fb_door_moved').length, notes: b._$.drawer.querySelectorAll('.sbtl [data-act="sbx-pdis"]').length }));
  check('0.11.1 ... nor said again when it fires again', again.fired === 2 && again.notes === 0, again);
  await el(page, (b) => b._closeDrawer());
  // ignore for good, from the dismissed list
  await fbq(page, '.pdchip').click();
  await fbq(page, `.drawer [data-act="prob-more"][data-k="${K}"]`).click();
  await fbq(page, '.menu [data-act="pdis-ever"]').click();  // 0.21.0: Ignore for good is in the row's ⋯ menu
  const p2 = await until(async () => { const v = await probs(); return v.ign.includes(K) ? v : null; }, 5000);
  check('0.11.1 Ignore for good: neither a problem nor dismissed', !!p2 && !p2.shown.includes(K) && !p2.dis.includes(K), p2);
  const kept = await until(async () => { const d = ((await store(page)).layouts[garage] || {}).dismissed || []; const x = d.find((y) => y.k === K); return x && x.ever ? x : null; }, 5000);
  check('0.11.1 ... kept with the function as ignored for good', !!kept, kept);
  await el(page, (b) => b._openProblems());
  const foot = await el(page, (b) => { const x = b._$.drawer.querySelector('.pother .pever'); return x ? x.textContent : null; });
  check('0.11.1 the problems drawer says how many are ignored for good, with a way back', /1 ignored for good · Bring them back as dismissed/.test(foot || ''), foot);
  // fixed and a day on: an ignored one isn't forgotten, as a dismissal would be
  await el(page, (b, [l, k]) => { const d = b._data.layouts[l].dismissed.find((x) => x.k === k); d.gone = Date.now() - 30 * 3600 * 1000; }, [garage, K]);
  fake.autos.fbfb_door_moved.triggers = [{ trigger: 'state', entity_id: 'cover.garage_door', from: 'closed', to: 'open' }];
  await el(page, (b, l) => { b._configChanged(); return b._open(l, true); }, garage);
  const still = await until(async () => { const d = ((await store(page)).layouts[garage] || {}).dismissed || []; const v = await probs(); return !v.ign.includes(K) && !v.shown.includes(K) ? d : null; }, 10000);
  check('0.11.1 ... and when the problem goes, it stays ignored for good (never forgotten)', !!still && still.some((x) => x.k === K && x.ever), still);
  // back as dismissed
  fake.autos.fbfb_door_moved.triggers = [{ trigger: 'state', entity_id: 'cover.garage_door', from: ['closed', 'open'] }];
  await el(page, (b, l) => { b._configChanged(); return b._open(l, true); }, garage);
  await until(async () => (await probs()).ign.includes(K) || null, 10000);
  await el(page, (b) => b._openProblems());
  await fbq(page, '.drawer [data-act="pdis-unever"]').click();
  const p3 = await until(async () => { const v = await probs(); return v.dis.includes(K) ? v : null; }, 5000);
  check('0.11.1 Bring them back as dismissed: under Dismissed again', !!p3 && !p3.ign.includes(K), p3);
  // the toast's Undo after Ignore for good puts it back where it was
  await fbq(page, '.pdchip').click();
  await fbq(page, `.drawer [data-act="prob-more"][data-k="${K}"]`).click();
  await fbq(page, '.menu [data-act="pdis-ever"]').click();  // 0.21.0: Ignore for good is in the row's ⋯ menu
  await until(async () => (await probs()).ign.includes(K) || null, 5000);
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click();
  const p4 = await until(async () => { const v = await probs(); return v.dis.includes(K) ? v : null; }, 5000);
  check('0.11.1 Undo after Ignore for good: dismissed again, as it was', !!p4 && !p4.ign.includes(K), p4);
  check('0.11.1 both ways and ignoring: no errors', page.logs.length === 0, page.logs);
});

test('0.11.1 the sandbox: what the automations read, with values either side of a threshold, attributes, presses, the other triggers, script fields and the clock', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const ent = (id, extra) => Object.assign({ entity_id: id, id: 'fbid' + id.replace(/\W/g, ''), platform: 'demo', unique_id: 'u' + id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id, icon: null, has_entity_name: false, entity_category: null, options: {} }, extra || {});
  fake.entities.set('sensor.fb_co2', ent('sensor.fb_co2'));
  await fake.setState('sensor.fb_co2', '760', { friendly_name: 'Garage CO2', device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' });
  const zha = { trigger: 'device', device_id: 'fbzha1', domain: 'zha', type: 'remote_button_short_press', subtype: 'turn_on' };
  const autos = {
    'automation.fb_co2_high': { alias: 'Garage: CO2 high', triggers: [{ trigger: 'air_quality.co2_crossed_threshold', target: { entity_id: 'sensor.fb_co2' }, options: { behavior: 'each', threshold: { type: 'above', value: { active_choice: 'number', number: 1100 } } } }], actions: [] },
    'automation.fb_dim': { alias: 'Garage: light dimmed', triggers: [{ trigger: 'light.brightness_crossed_threshold', target: { entity_id: 'light.garage_light' }, options: { threshold: { type: 'below', value: { number: 50 } } } }], actions: [] },
    'automation.fb_remote': { alias: 'Garage: remote button', triggers: [zha], actions: [] },
    'automation.fb_boot': { alias: 'Garage: after a restart', triggers: [{ trigger: 'homeassistant', event: 'start' }, { trigger: 'webhook', webhook_id: 'fb-garage', allowed_methods: ['POST'] }, { trigger: 'tag', tag_id: 'fb-tag' }, { trigger: 'conversation', command: ['open the garage [door]'] }], actions: [] },
  };
  for (const [id, cfg] of Object.entries(autos)) { await addAuto(page, fake, id, Object.assign({ conditions: [] }, cfg)); await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] }); }
  if (!fake.states.has('light.garage_light')) { fake.entities.set('light.garage_light', ent('light.garage_light')); await fake.setState('light.garage_light', 'on', { friendly_name: 'Garage light', brightness: 180 }); }
  await fake.setState('light.garage_light', 'on', Object.assign({}, (fake.states.get('light.garage_light') || {}).attributes, { brightness: 180 }));
  fake.scripts.fb_open_to = { alias: 'Open the garage to', fields: { height: { example: 50, selector: { number: {} } } }, sequence: [{ action: 'cover.set_cover_position', target: { entity_id: 'cover.garage_door' }, data: { position: '{{ height }}' } }] };
  fake.entities.set('script.fb_open_to', ent('script.fb_open_to', { platform: 'script', unique_id: 'fb_open_to' }));
  await fake.setState('script.fb_open_to', 'off', { friendly_name: 'Open the garage to' });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'script.fb_open_to', labels: [garage] });
  await el(page, (b) => b._store.changed('reg'));
  await until(() => el(page, (b, l) => { if (b._model && b._model.nodes.has('automation.fb_boot') && b._model.nodes.has('automation.fb_co2_high') && b._model.nodes.has('script.fb_open_to')) return true; b._open(l, true); return null; }, garage), 15000, 700);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  // Set: grouped, the CO2 sensor among what the automations read, with 1101 picked
  const co2 = await D((b) => {
    const r = b._$.drawer, sel = r.querySelector('.sbent');
    sel.value = 'sensor.fb_co2'; sel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    const v = r.querySelector('.sbval-sel');
    const at = r.querySelector('.sbattr');
    return { group: sel.querySelector('option[value="sensor.fb_co2"]').parentNode.label, picked: v.value, opts: [...v.options].map((o) => o.textContent), attr: at.hidden, attrs: [...at.options].map((o) => o.value), groups: at.querySelectorAll('optgroup').length };
  });
  check('0.11.1 Set: the CO2 sensor is under "Read by the automations"', co2.group === 'Read by the automations', co2);
  check('0.11.1 ... its values say why: 1101 above 1100 (picked) and 1100 at it', co2.picked === '1101' && co2.opts.includes('1101 · above 1100: Garage: CO2 high') && co2.opts.includes('1100 · at 1100, not past it: Garage: CO2 high'), co2);
  check('0.11.2 ... its attribute choice has its other attributes (none of them read, so no groups)', co2.attr === false && co2.groups === 0 && co2.attrs.join() === ',device_class,unit_of_measurement', co2);
  const fired = (k) => D((b, x) => b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === x).length, k);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle();
  check('0.11.1 Set 1101: the CO2 trigger fires', (await fired('automation.fb_co2_high')) === 1);
  // an attribute: brightness
  const br = await D((b) => {
    const r = b._$.drawer, sel = r.querySelector('.sbent');
    sel.value = 'light.garage_light'; sel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    const at = r.querySelector('.sbattr'), opts = [...at.options].map((o) => o.value);
    at.value = 'brightness'; at.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    return { hidden: at.hidden, opts, vals: [...r.querySelector('.sbval-sel').options].map((o) => o.value), picked: r.querySelector('.sbval-sel').value };
  });
  check('0.11.1 an attribute a trigger reads (brightness) can be picked beside the state', !br.hidden && br.opts.join() === ',brightness', br);
  check('0.11.1 ... with 49 (below 50) picked', br.picked === '49' && br.vals.includes('50'), br);
  await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle();
  check('0.11.1 Set brightness 49: the light keeps its state, the attribute changes, the trigger fires', (await D((b) => [b._sbx.eng.get('light.garage_light').state, b._sbx.eng.get('light.garage_light').attributes.brightness])).join() === 'on,49' && (await fired('automation.fb_dim')) === 1);
  // a ZHA button, Home Assistant starting, a webhook, a tag, a sentence
  const rows = await D((b) => [...b._$.drawer.querySelectorAll('.sbctl .sbl')].map((x) => x.textContent));
  check('0.11.1 rows for a device\'s button, the webhook, the tag, Assist and HA, as the function has them', ['Press', 'Webhook', 'Tag', 'Assist', 'HA'].every((x) => rows.includes(x)) && !rows.includes('Calendar'), rows);
  const press = await D((b) => [...b._$.drawer.querySelector('.sbpress').options].map((o) => o.textContent));
  check('0.11.1 the button is named by its type and subtype', press.length === 1 && /remote button short press · turn on/.test(press[0]), press);
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  await fbq(page, '.drawer [data-act="sbx-ha"]').click(); await settle();
  await fbq(page, '.drawer [data-act="sbx-hook"]').click(); await settle();
  await fbq(page, '.drawer [data-act="sbx-tag"]').click(); await settle();
  check('0.11.1 pressing it, HA starting, the webhook and the tag each fire theirs', (await fired('automation.fb_remote')) === 1 && (await fired('automation.fb_boot')) === 3);
  await fbq(page, '.drawer .sbsay-sel').selectOption({ index: 0 }); await fbq(page, '.drawer [data-act="sbx-say"]').click(); await settle();
  check('0.11.1 ... and saying its sentence fires the conversation trigger', (await fired('automation.fb_boot')) === 4);
  // a script's fields
  const vars = await D((b) => { const r = b._$.drawer, run = r.querySelector('.sbrun'); run.value = 'script.fb_open_to'; run.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return { hidden: r.querySelector('.sbvarsw').hidden, v: r.querySelector('.sbvars-sel').value }; });
  check('0.11.1 Run a script with fields: its examples to start from', !vars.hidden && vars.v === '{"height":50}', vars);
  // the clock: the day and time, Advance by (1 min picked), what's due as buttons, Jump to
  const t0 = await D((b) => ({ now: b._sbx.eng.now, head: b._$.drawer.querySelector('.sbclock').textContent, adv: b._$.drawer.querySelector('.sbadv-sel').value, jump: [...b._$.drawer.querySelector('.sbjump-sel').options].map((o) => o.textContent) }));
  check('0.11.1 the clock shows the day, the date and the time to the second', /\d{2}:\d{2}:\d{2}$/.test(t0.head) && /,/.test(t0.head), t0.head);
  check('0.11.1 Advance by: 1 min picked; Jump to: midnight among the times', t0.adv === '60000' && t0.jump.some((x) => /Midnight/.test(x)), t0);
  await fbq(page, '.drawer [data-act="sbx-advby"]').click(); await settle();
  check('0.11.1 Advance runs the clock 1 minute', (await D((b) => b._sbx.eng.now)) - t0.now === 60000);
  const mid = await D((b) => { const s = b._$.drawer.querySelector('.sbjump-sel'), o = [...s.options].find((x) => /Midnight/.test(x.textContent)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return +o.value; });
  await fbq(page, '.drawer [data-act="sbx-jump"]').click(); await settle();
  check('0.11.1 Jump to midnight', (await D((b) => b._sbx.eng.now)) === mid);
  await D((b) => { const s = b._$.drawer.querySelector('.sbjump-sel'); s.value = '\u0001other'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); b._$.drawer.querySelector('input.sbjump').value = '+90 min'; });
  const before = await D((b) => b._sbx.eng.now);
  await fbq(page, '.drawer [data-act="sbx-jump"]').click(); await settle();
  check('0.11.1 Jump to, typed: +90 min', (await D((b) => b._sbx.eng.now)) - before === 90 * 60000);
  check('0.11.1 the new sandbox controls: no errors', page.logs.length === 0, page.logs);
});

test('0.11.2 the sandbox: summaries, variables, undo and again, states, step-through, breakpoints, how a device answers, what if, the clock at speed, the explorer and coverage', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const open = async () => { await D((b) => { const s = b._$.drawer.querySelector('.sbent'); s.value = 'cover.garage_door'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); const v = b._$.drawer.querySelector('.sbval-sel'); v.value = 'open'; v.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }); await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle(); };
  await open();
  // a sentence of what came of it, before its rows
  const sum = await D((b) => { const x = b._$.drawer.querySelector('.sbtl .sbsum'); return x ? x.textContent : null; });
  check('0.11.2 each thing you do starts with a sentence of what came of it', /Started 2 automations: Garage: start open timer/.test(sum || '') && /changed Garage open timer → active/.test(sum || '') && /next: .*at/.test(sum || ''), sum);
  // variables at a row
  const vars = await D((b) => { const row = [...b._$.drawer.querySelectorAll('.sbtl .dbrow.k-call')][0]; row.click(); const p = b._$.drawer.querySelector('.sbvp'); return { hidden: p.hidden, text: p.textContent }; });
  check('0.11.2 picking a row shows its variables: the trigger that started the run', !vars.hidden && /"to_state"/.test(vars.text) && /"open"/.test(vars.text), vars);
  // Again, and Undo
  const again = await D((b) => [...b._$.drawer.querySelectorAll('.sbrec [data-act="sbx-again"]')].map((x) => x.textContent));
  check('0.11.2 Again lists what you did', again.length === 1 && /Garage Door/.test(again[0]), again);
  await fbq(page, '.drawer [data-act="sbx-undo"]').click(); await settle();
  const undone = await D((b) => ({ st: b._sbx.eng.get('cover.garage_door').state, steps: b._sbx.rec.steps.length, rows: b._sbx.eng.log.length }));
  check('0.11.2 Undo: back to the start, the door as it was, no steps kept', undone.st !== 'open' && undone.steps === 0, undone);
  await open();
  await fbq(page, '.drawer [data-act="sbx-again"]').click(); await settle();
  check('0.11.2 Again with nothing to change says so (the door is already open)', (await D((b) => b._sbx.eng.log.some((e) => e.kind === 'note' && /already/.test(e.text)))));
  // the flow bar: back to before this
  await D((b) => b._sbxRewind(0)); await settle();
  await open();
  check('0.11.2 the flow bar offers Back to before this', await D((b) => !!b._$.litbar.querySelector('[data-act="flow-undo"]')));
  await D((b) => b._$.litbar.querySelector('[data-act="flow-undo"]').click()); await settle();
  check('0.11.2 ... which undoes it', (await D((b) => b._sbx.rec.steps.length)) === 0);
  // the states tab
  await open();
  await fbq(page, '.drawer .sbtabs [data-tab="st"]').click();
  const sts = await D((b) => { const r = b._$.drawer.querySelector('.sbst'); const rows = [...r.querySelectorAll('.sbsr')]; return { hidden: r.hidden, changed: rows.filter((x) => x.classList.contains('ch')).map((x) => x.dataset.key), first: rows.slice(0, rows.filter((x) => x.classList.contains('ch')).length).every((x) => x.classList.contains('ch')), all: rows.length }; });
  check('0.11.2 States: every entity, the ones changed in the sandbox marked and first', !sts.hidden && sts.first && sts.changed.includes('cover.garage_door') && sts.changed.includes('timer.garage_open') && sts.all > sts.changed.length, sts);
  await D((b) => { const x = b._$.drawer.querySelector('.sbst [data-act="sbx-st-reset"][data-k="cover.garage_door"]'); x.click(); }); await settle();
  check('0.11.2 Put back: the door as it is in your home', await D((b) => b._sbx.eng.get('cover.garage_door').state === b._sbx.eng.real['cover.garage_door'].state));
  await fbq(page, '.drawer .sbtabs [data-tab="tl"]').click();
  // step-through
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { const c = b._$.drawer.querySelector('.sbstep'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await open();
  const p1 = await D((b) => ({ n: b._sbx.eng.paused.size, q: b._$.drawer.querySelector('.sbask .sbpause') ? b._$.drawer.querySelector('.sbask .sbpause').textContent : null, timer: b._sbx.eng.get('timer.garage_open').state }));
  check('0.11.2 Step through: both runs pause before their action, each shown with Step and Continue', p1.n === 2 && /Paused before: timer.start/.test(p1.q || '') && p1.timer !== 'active', p1);
  await fbq(page, '.drawer .sbpause [data-act="sbx-stepone"]').first().click();
  await until(() => D((b) => (b._sbx.eng.get('timer.garage_open').state === 'active' && b._sbx.eng.paused.size === 1) || null), 5000);
  check('0.11.2 Step: one goes on (the timer starts), the other still waits', true);
  await fbq(page, '.drawer [data-act="sbx-continue"]').first().click(); await settle();
  check('0.11.2 Continue: none waits', (await D((b) => b._sbx.eng.paused.size)) === 0);
  await D((b) => { const c = b._$.drawer.querySelector('.sbstep'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  // a breakpoint on one automation, from its box
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { b._sel = 'automation.garage_start_open_timer'; b._renderNodebar(); });
  await D((b) => b._$.drawer.querySelector('.ibarh [data-act="sbx-break"]').click());
  await open();
  check('0.11.2 Pause here on a box: that automation pauses', (await D((b) => [b._sbx.eng.paused.size, b._sbx.eng.breaks.has('automation.garage_start_open_timer')])).join() === '1,true');
  await fbq(page, '.drawer [data-act="sbx-continue"]').click(); await settle();
  await D((b) => { b._sbx.eng.breaks.clear(); });
  // how a device answers
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { const r = b._$.drawer; r.querySelector('.sbdev').value = 'cover.garage_door'; r.querySelector('.sbhow').value = 'slow'; });
  await fbq(page, '.drawer [data-act="sbx-behave"]').click();
  await D((b) => b._sbxStep({ op: 'run', id: 'script.close_garage', conds: true, ti: null })); await settle();
  const slow = await D((b) => ({ st: b._sbx.eng.get('cover.garage_door').state, due: b._sbx.eng.pending().map((x) => x.label), rec: b._sbx.rec.steps.map((x) => x.op) }));
  check('0.11.2 a door set to answer slowly is closing first, its end due, and the set-up kept as a step', /clos/.test(slow.st) && slow.due.some((x) => /Garage Door answers/.test(x)) && slow.rec[0] === 'behave', slow);
  // what if
  await D((b) => b._sbxRewind(0)); await settle();
  await D((b) => { const s = b._$.drawer.querySelector('.sbwhat'); s.value = 'cut'; });
  await fbq(page, '.drawer [data-act="sbx-whatif"]').click(); await settle();
  const cut = await D((b) => ({ door: b._sbx.eng.get('cover.garage_door').state, back: [...b._$.drawer.querySelector('.sbwhat').options].some((o) => o.value === 'back') }));
  check('0.11.2 What if a power cut: what the automations read goes unavailable, and The power comes back is offered', cut.door === 'unavailable' && cut.back, cut);
  await D((b) => { const s = b._$.drawer.querySelector('.sbwhat'); s.value = 'back'; });
  await fbq(page, '.drawer [data-act="sbx-whatif"]').click(); await settle();
  check('0.11.2 ... and back', await D((b) => b._sbx.eng.get('cover.garage_door').state !== 'unavailable'));
  // the clock at speed
  const t0 = await D((b) => b._sbx.eng.now);
  await D((b) => { const s = b._$.drawer.querySelector('.sbspeed'); s.value = '60'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await page.waitForTimeout(2300);
  await D((b) => { const s = b._$.drawer.querySelector('.sbspeed'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await settle();
  const ran = (await D((b) => b._sbx.eng.now)) - t0;
  check('0.11.2 the clock at 60×: a minute a second', ran >= 60000 && ran <= 180000 && (await D((b) => b._sbx.rec.steps.filter((x) => x.op === 'advance').length)) === 1, ran);
  // the explorer
  await D((b) => b._sbxRewind(0)); await settle();
  await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
  await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
  await until(() => D((b) => (b._sbx.ex && !b._sbx.ex.running) || null), 60000);
  const ex = await D((b) => ({ runs: b._sbx.ex.runs.length, text: b._$.drawer.querySelector('.sbex').textContent, opened: b._sbx.ex.runs.find((r) => r.step.id === 'cover.garage_door' && r.step.state === 'open') }));
  check('0.11.2 Explore: each thing tried from the start, opening the door among them, starting the timer', ex.runs > 3 && !!ex.opened && ex.opened.started.includes('automation.garage_start_open_timer'), ex);
  const i = await D((b) => b._sbx.ex.runs.findIndex((r) => r.step.id === 'cover.garage_door' && r.step.state === 'open'));
  await D((b, n) => b._$.drawer.querySelector(`.sbex [data-act="sbx-ex-show"][data-i="${n}"]`).click(), i);
  await until(() => D((b) => (b._sbx.tab === 'tl' && !b._sbx.busy && b._sbx.rec.steps.length >= 1) || null), 15000);
  check('0.11.2 ... Show plays one in the sandbox: the door open, and the clock run on as it went', await D((b) => b._sbx.rec.steps[0].id === 'cover.garage_door' && b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === 'automation.garage_left_open')));
  // coverage: what you did here
  await fbq(page, '.drawer .sbtabs [data-tab="cov"]').click();
  await D((b) => { const c = b._$.drawer.querySelector('.sbcovmine'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="sbx-cov-run"]').click();
  await until(() => D((b) => (b._sbx.cov && !b._sbx.cov.running) || null), 15000);
  const cov = await D((b) => { const r = b._$.drawer.querySelector('.sbcov'); return { sum: r.querySelector('p b') ? r.querySelector('p b').textContent : '', started: [...r.querySelectorAll('.sbcv[data-key="automation.garage_start_open_timer"] li')].map((x) => x.className), uncov: [...b._$.board.querySelectorAll('.node.uncov')].map((x) => x.dataset.key) }; });
  check('0.11.2 Coverage: what you did reaches the open-timer automation fully', cov.started.length > 0 && cov.started.every((c) => c === 'cv-ok') && /reached fully/.test(cov.sum), cov);
  check('0.11.2 ... and nothing on the board is marked unreached that was reached', !cov.uncov.includes('automation.garage_start_open_timer'), cov.uncov);
  check('0.11.2 the sandbox\'s new tools: no errors', page.logs.length === 0, page.logs);
});

pwTest.afterAll(() => done());

test('0.11.2 the sandbox: a helper follows what it reads, by the rule functions_board/sources gives', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // a threshold helper in the garage function, on a sensor the garage reads; the integration says how it follows it
  const HOT = 'binary_sensor.fb_garage_hot', T = 'sensor.fb_garage_temp';
  for (const [id, platform, st] of [[HOT, 'threshold', 'off'], [T, 'template', '20']]) {
    fake.entities.set(id, { entity_id: id, id: 'fbid' + id.length + platform, platform, unique_id: id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id === HOT ? 'Garage hot' : 'Garage temperature', icon: null, has_entity_name: false, entity_category: null, options: {} });
    await fake.setState(id, st, { friendly_name: id === HOT ? 'Garage hot' : 'Garage temperature' });
  }
  fake.sources[HOT] = { entities: [T], domains: [], all: false, how: 'options', rule: { kind: 'threshold', entity: T, lower: null, upper: 25, hysteresis: 1 } };
  await ws(page, { type: 'config/entity_registry/update', entity_id: HOT, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, h) => !!(b._model && b._model.nodes.has(h) && b._src.get(h)) || null, HOT), 10000);
  // a config changed just now: the board let go of what helpers read, and the sandbox starts before it asks again
  await el(page, (b) => { b._src = new Map(); });
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const said = await el(page, (b) => b._sbx.eng.log.filter((e) => e.kind === 'note').map((e) => e.text).join(' | '));
  check('0.11.2 the sandbox says which helpers follow what they read', /follow what they read here.*Garage hot/.test(said), said);
  await el(page, (b, t) => b._sbx.eng.userSet(t, '26.5'), T);
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const got = await el(page, (b, h) => ({ st: b._sbx.eng.get(h).state, row: (b._sbx.eng.log.find((e) => e.kind === 'state' && e.key === h) || {}).follows, real: b._hass.states[h].state }), HOT);
  check('0.11.2 a threshold helper turns on when its sensor passes the limit and the hysteresis, here only', got.st === 'on' && got.real === 'off' && got.row === T, got);
  await el(page, (b) => b._renderSbx());
  const text = await fbq(page, '.drawer .sbtl').innerText();
  check('0.11.2 ... and its row says what it follows', /Garage hot → on[\s\S]*follows Garage temperature/.test(text), text.slice(0, 600));
});

test('0.11.2 a saved check replays a helper that follows what it reads', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const HOT = 'binary_sensor.fb_garage_hot', T = 'sensor.fb_garage_temp';
  for (const [id, platform, st] of [[HOT, 'threshold', 'off'], [T, 'template', '20']]) {
    fake.entities.set(id, { entity_id: id, id: 'fbid' + id.length + platform, platform, unique_id: id, labels: [], categories: {}, area_id: null, device_id: null, config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: id, icon: null, has_entity_name: false, entity_category: null, options: {} });
    await fake.setState(id, st, {});
  }
  fake.sources[HOT] = { entities: [T], domains: [], all: false, how: 'options', rule: { kind: 'threshold', entity: T, lower: null, upper: 25, hysteresis: 1 } };
  await ws(page, { type: 'config/entity_registry/update', entity_id: HOT, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, h) => !!(b._model && b._model.nodes.has(h)) || null, HOT), 10000);
  const res = await el(page, async (b, a) => {
    b._src = new Map();  // as after a config change: the replay asks for the rules itself
    const L = b._layout(a.garage);
    // (as a check saved from a run has it since 0.37.2: what it starts from captured, the function's pieces and the sun)
    L.checks = [{ id: 'fbhot1', name: 'Hot when warm', at: Date.now(), start: b._checkStart(b._hass.states, ['sun.sun']), items: [], steps: [{ op: 'set', id: a.T, state: '26.5' }], answers: [], expect: [{ k: 'state', id: a.HOT, state: 'on' }] }];
    await b._runChecks(a.garage, null, true);
    const r = b._checkRes.get(a.garage).res.get('fbhot1');
    return { ok: r.ok, got: r.res.map((x) => x.got) };
  }, { garage, T, HOT });
  check('0.11.2 a saved check replays a threshold helper following its sensor', res.ok && res.got[0] === 'on', res);
});

test('0.11.2 the sandbox, whole home: the automations outside the function that its changes reach run too', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  // outside the garage function: one the door reaches, one that reaches, and one nothing in it reaches
  await fake.setState('input_boolean.fb_porch', 'off', { friendly_name: 'Porch light on' });
  await fake.setState('input_boolean.fb_porch2', 'off', { friendly_name: 'Porch counted' });
  await fake.setState('input_boolean.fb_far', 'off', { friendly_name: 'Far away' });
  await addPiece(page, fake, 'automation.fb_porch_door', { alias: 'Porch with the garage door', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_porch' } }] });
  await addPiece(page, fake, 'automation.fb_porch_next', { alias: 'After the porch', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'input_boolean.fb_porch', to: 'on' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_porch2' } }] });
  // one that starts from what the function only reads, never changes or fires itself (the timer's finished event)
  await fake.setState('input_boolean.fb_timer_note', 'off', { friendly_name: 'Timer noted' });
  await addPiece(page, fake, 'automation.fb_timer_note', { alias: 'Note the timer', mode: 'single', triggers: [{ trigger: 'event', event_type: 'timer.finished' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_timer_note' } }] });
  await addPiece(page, fake, 'automation.fb_far', { alias: 'Far away', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'input_boolean.fb_far', to: 'on' }], conditions: [], actions: [{ action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.fb_far' } }] });
  await fake.idle(400);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  // the intro offers it
  check('0.11.2 the sandbox\'s intro offers whole home', await fbq(page, '.modal input[name="sbxwhole"]').count() === 1);
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  check('0.11.2 off by default: only the function\'s own run', (await D((b) => b._sbx.outside.size)) === 0);
  await D((b) => { const c = b._$.drawer.querySelector('.sbwhole'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await until(() => D((b) => (b._sbx && b._sbx.outside.size) || null), 10000);
  await settle();
  const got = await D((b) => ({ out: [...b._sbx.outside].sort(), kept: b._data.ui.sbxWhole, note: b._sbx.eng.log.filter((e) => e.kind === 'note').map((e) => e.text).join(' | '), row: b._$.drawer.querySelector('.sbctl').innerText }));
  check('0.11.2 whole home takes the automations the door reaches, and the ones those reach, not the rest', got.out.join() === 'automation.fb_porch_door,automation.fb_porch_next,automation.fb_timer_note', got.out);
  check('0.11.2 ... including one that starts from what the function only reads (an event it listens to)', got.out.includes('automation.fb_timer_note'), got.out);
  check('0.11.2 ... says so when it starts, and in its row; the choice is kept with your display settings', /Whole home: 3 automations outside this function run too.*Porch with the garage door/.test(got.note) && /3 automations outside/.test(got.row) && got.kept === true, got);
  const open = async () => { await D((b) => { const s = b._$.drawer.querySelector('.sbent'); s.value = 'cover.garage_door'; s.dispatchEvent(new Event('change', { bubbles: true, composed: true })); const v = b._$.drawer.querySelector('.sbval-sel'); v.value = 'open'; v.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }); await fbq(page, '.drawer [data-act="sbx-set"]').click(); await settle(); };
  await open();
  const after = await D((b) => ({ p: b._sbx.eng.get('input_boolean.fb_porch').state, p2: b._sbx.eng.get('input_boolean.fb_porch2').state, real: b._hass.states['input_boolean.fb_porch'].state,
    ghosts: [...b._$.flow.querySelectorAll('.ghost')].map((x) => x.textContent), cov: (() => { b._sbx.cov = { running: false, n: 0, engs: [] }; b._sbx.covMine = true; const l = b._sbxCovList(); return l.length > 0 && l.every((x) => !/fb_porch/.test(x.id)); })() }));
  check('0.11.2 opening the door runs both outside automations, in the sandbox only', after.p === 'on' && after.p2 === 'on' && after.real === 'off', after);
  check('0.11.2 ... shown beside the board as not on it, and left out of the function\'s coverage', after.ghosts.some((t) => /Porch with the garage door/.test(t)) && after.cov, after);
  // a check saved in whole home replays the outside automations it had
  const rec = await D((b) => b._sbx.rec.items.filter((k) => /fb_porch/.test(k)).sort());
  check('0.11.2 what you did keeps the outside automations that took part, for a saved check', rec.join() === 'automation.fb_porch_door,automation.fb_porch_next', rec);
  await D((b) => { const c = b._$.drawer.querySelector('.sbwhole'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await until(() => D((b) => (b._sbx && b._sbx.outside.size === 0 && !b._data.ui.sbxWhole) || null), 10000);
  check('0.11.2 turning it off starts again with the function alone', true);
});

test('0.11.2 saved checks: edit one (name, step order and values, what it expects), share it as text, import one', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const D = (fn, arg) => el(page, fn, arg);
  await D((b, label) => {
    b._layout(label).checks = [{ id: 'fbck1', name: 'Door left open', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'] }, items: [], answers: [],
      steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }],
      expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }, { k: 'ran', id: 'automation.garage_start_open_timer' }] }];
  }, garage);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  // (0.37.0: the sandbox's checks are a tab of their own; a check's Edit, Share and Delete are in its menu)
  const chkMenu = async (act) => { await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click(); await fbq(page, '.drawer .sbchk [data-act="chk-more"]').first().click(); await fbq(page, `.menu [data-act="${act}"]`).click(); };
  await chkMenu('chk-edit');
  // the set step up, its value changed; the time step's seconds changed; one expectation out, one added
  await fbq(page, '.modal [data-act="chk-st-up"][data-i="1"]').click();
  const first = await fbq(page, '.modal .cked li >> nth=0').innerText();
  check('0.11.2 Earlier moves a step up', /Garage Door/.test(first), first);
  await D((b) => { const m = b._$.modal; const v = (sel, x) => { const i = m.querySelector(sel); if (i) i.value = x; }; v('input[data-ckst="0"]', 'opening'); v('input[data-ckst="1"]', '120'); });
  await fbq(page, '.modal [data-act="chk-x-del"][data-i="1"]').click();
  await D((b) => { const m = b._$.modal; m.querySelector('select[name="ckxk"]').value = 'state'; m.querySelector('select[name="ckxid"]').value = 'cover.garage_door'; m.querySelector('input[name="ckxs"]').value = 'opening'; });
  await fbq(page, '.modal [data-act="chk-x-add"]').click();
  // adding a run expectation on something that doesn't run says so
  await D((b) => { const m = b._$.modal; m.querySelector('select[name="ckxk"]').value = 'ran'; m.querySelector('select[name="ckxid"]').value = 'cover.garage_door'; });
  await fbq(page, '.modal [data-act="chk-x-add"]').click();
  const said = await fbq(page, '.modal .dval').innerText();
  check('0.11.2 an expectation that something runs needs an automation or a script', /Only an automation or a script runs/.test(said), said);
  // typed last, so only saving reads it
  await fbq(page, '.modal .ckdlg input[name="ckname"]').fill('Door open, timer on');
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  const c = await D((b, label) => JSON.parse(JSON.stringify(b._checksOf(label)[0])), garage);
  check('0.11.2 editing keeps the check (same id) with the new name, step order and values, and expectations', c.id === 'fbck1' && c.name === 'Door open, timer on'
    && c.steps[0].op === 'set' && c.steps[0].state === 'opening' && c.steps[1].op === 'advance' && c.steps[1].ms === 120000
    && c.expect.length === 2 && c.expect[0].k === 'state' && c.expect[0].id === 'timer.garage_open' && c.expect[1].id === 'cover.garage_door' && c.expect[1].state === 'opening', c);
  // share: the check as text, without its id
  await chkMenu('chk-export');
  const text = await fbq(page, '.modal textarea.ckjson').inputValue();
  const o = JSON.parse(text);
  check('0.11.2 Share gives the check as text, marked as one, without its id', o.functions_board_check === 1 && !('id' in o) && o.name === 'Door open, timer on' && o.steps.length === 2, o);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // import: what was shared comes back as a new check; something else doesn't
  await fbq(page, '.drawer .sbchk [data-act="chk-import"]').click();
  await fbq(page, '.modal textarea.ckjson').fill('{"name": "not one"}');
  await fbq(page, '.modal [data-act="chk-import-go"]').click();
  const bad = await fbq(page, '.modal .dval').innerText();
  check('0.11.2 Import refuses text that isn\'t a shared check', /isn't a check copied with Share/.test(bad), bad);
  await fbq(page, '.modal textarea.ckjson').fill(text.replace('Door open, timer on', 'From a friend'));
  await fbq(page, '.modal [data-act="chk-import-go"]').click();
  const list = await D((b, label) => b._checksOf(label).map((x) => ({ id: x.id, name: x.name, steps: x.steps.length })), garage);
  check('0.11.2 ... and adds a shared one as a new check with its own id', list.length === 2 && list[1].name === 'From a friend' && list[1].id !== 'fbck1' && list[1].steps === 2, list);
  const rows = await fbq(page, '.drawer .sbchk').innerText();
  check('0.11.2 ... listed with the others', /From a friend/.test(rows) && /Door open, timer on/.test(rows), rows);
});

test('0.11.2 the sandbox: replay a period from history, and how it compares with what really happened', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const iso = (ms) => new Date(ms).toISOString();
  let asked = null;
  // the door opened an hour in; the open timer's automation ran then; the closed one ran at two hours in, which the
  // sandbox can't (nothing closes the door here)
  fake.history = (from, to, ids) => {
    asked = asked || [];
    asked.push(ids);
    const H = 3600e3;
    return {
      'cover.garage_door': [{ s: 'closed', a: { friendly_name: 'Garage Door' }, lu: from / 1000 }, { s: 'open', lu: (from + H) / 1000 }],
      'automation.garage_start_open_timer': [{ s: 'on', a: { last_triggered: iso(from - 24 * H) }, lu: from / 1000 }, { s: 'on', a: { last_triggered: iso(from + H) }, lu: (from + H) / 1000 }],
      'automation.garage_closed_stop_timer': [{ s: 'on', a: { last_triggered: iso(from - 24 * H) }, lu: from / 1000 }, { s: 'on', a: { last_triggered: iso(from + 2 * H) }, lu: (from + 2 * H) / 1000 }],
    };
  };
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbhist').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  await D((b) => { const s = b._$.drawer.querySelector('.sbhist'); s.value = 'h6'; });
  const t0 = Date.now();
  await fbq(page, '.drawer [data-act="sbx-history"]').click();
  await until(() => D((b) => (b._sbx && b._sbx.hist && !b._sbx.busy) || null), 20000);
  const r = await D((b) => ({ at: b._sbx.rec.at, steps: b._sbx.rec.steps, door: b._sbx.eng.get('cover.garage_door').state, real: b._hass.states['cover.garage_door'].state,
    pane: (b._$.drawer.querySelector('.sbhp') || {}).innerText || '', cmp: b._sbx.hist.cmp.map((x) => [x.id, x.same]) }));
  check('0.11.2 a replay asks Home Assistant\'s history for what the function reads and its automations', !!asked && asked.flat().includes('cover.garage_door') && asked.flat().includes('automation.garage_start_open_timer'), asked);
  check('0.11.2 ... starts from the home six hours ago and replays the door opening, in the sandbox only', Math.abs(r.at - (t0 - 6 * 3600e3)) < 120e3 && r.steps.some((x) => x.op === 'set' && x.id === 'cover.garage_door' && x.state === 'open') && r.door === 'open' && r.real !== 'open', r);
  check('0.11.2 ... says how many real changes it replayed, and over what time', /Replayed 1 real change from/.test(r.pane), r.pane);
  check('0.11.2 ... the open timer\'s automation ran when it did in your home', r.cmp.some(([id, same]) => id === 'automation.garage_start_open_timer' && same) && /The same as in your home:.*Garage: start open timer/.test(r.pane), r);
  check('0.11.2 ... and the one that ran in your home but not here is listed, with when', r.cmp.some(([id, same]) => id === 'automation.garage_closed_stop_timer' && !same) && /Garage: closed, stop timer ran 1× in your home and 0× here/.test(r.pane), r.pane);
  // what was replayed can be kept as a check
  check('0.11.2 ... and can be saved as a check (Save as a check is on)', await D((b) => !b._$.drawer.querySelector('[data-act="chk-save"]').disabled));
});

test('0.11.2 the sandbox: a notification\'s buttons to press, and the messages Zigbee2MQTT and Frigate send', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // in the garage: a notification with a button, the automation that answers it, a Zigbee2MQTT button and Frigate
  await addPiece(page, fake, 'automation.fb_ask_close', { alias: 'Ask to close', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [],
    actions: [{ action: 'notify.mobile_app_phone', data: { message: 'The garage is open', data: { actions: [{ action: 'FB_CLOSE_GARAGE', title: 'Close it' }, { action: 'URI', title: 'Open the app', uri: '/lovelace' }] } } }] });
  await addPiece(page, fake, 'automation.fb_on_close', { alias: 'Close when asked', mode: 'single', triggers: [{ trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'FB_CLOSE_GARAGE' } }], conditions: [], actions: [{ action: 'script.close_garage' }] });
  await addPiece(page, fake, 'automation.fb_z2m', { alias: 'Garage button', mode: 'single', triggers: [{ trigger: 'mqtt', topic: 'zigbee2mqtt/garage_button', payload: 'single', value_template: '{{ value_json.action }}' }], conditions: [], actions: [{ action: 'script.close_garage' }] });
  await addPiece(page, fake, 'automation.fb_frigate', { alias: 'Someone at the garage', mode: 'single', triggers: [{ trigger: 'mqtt', topic: 'frigate/events' }], conditions: [], actions: [] });
  for (const id of ['automation.fb_ask_close', 'automation.fb_on_close', 'automation.fb_z2m', 'automation.fb_frigate']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_on_close')) || null), 10000);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const opts = await D((b) => [...(b._$.drawer.querySelector('.sbnact') || { options: [] }).options].map((o) => [o.value, o.textContent]));
  check('0.11.2 the Notification row lists the buttons the function would put on one (not a link button)', opts.length === 1 && opts[0][0] === 'FB_CLOSE_GARAGE' && /Close it/.test(opts[0][1]), opts);
  // the door open in the sandbox, then the button pressed: the answering automation closes it
  await D((b) => b._sbx.eng.userSet('cover.garage_door', 'open')); await settle();
  await fbq(page, '.drawer [data-act="sbx-nact"]').click(); await settle();
  const after = await D((b) => ({ door: b._sbx.eng.get('cover.garage_door').state, ran: b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === 'automation.fb_on_close'), step: b._sbx.rec.steps[b._sbx.rec.steps.length - 1] }));
  check('0.11.2 pressing it fires the phone\'s event: the automation answering it runs and closes the door', after.ran && /clos/.test(after.door) && after.step.op === 'event' && after.step.type === 'mobile_app_notification_action' && after.step.data.action === 'FB_CLOSE_GARAGE', after);
  // the MQTT row: Zigbee2MQTT's action as the JSON it sends; Frigate's events
  const pays = async (topic) => D((b, t) => { const d = b._$.drawer; const f = d.querySelector('.sbtop-sel'); if (f) { f.value = t; f.dispatchEvent(new Event('change', { bubbles: true, composed: true })); } b._sbxPayloads(); return [...d.querySelector('.sbpay-sel').options].map((o) => [o.value, o.textContent]); }, topic);
  const z = await pays('zigbee2mqtt/garage_button');
  check('0.11.2 a Zigbee2MQTT button\'s action is suggested as the JSON it sends', z.some(([v]) => v === '{"action":"single"}'), z);
  const fr = await pays('frigate/events');
  check('0.11.2 Frigate\'s events are suggested: a person, a car, gone', fr.filter(([, l]) => /What it sends/.test(l)).length === 3 && fr.some(([v]) => /"label":"person"/.test(v)), fr);
});

test('0.11.3 an MQTT entity on the board follows its topic: an arrow from the topic\'s box, which a publish points to', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const LOCK = 'lock.shed_lock', TOPIC = 'fbtest/shed/lock';
  // what functions_board/sources says for the test home's MQTT lock (its state topic, as configuration.yaml has it)
  fake.sources[LOCK] = { entities: [], domains: [], all: false, how: 'mqtt', topics: [TOPIC], rule: { kind: 'mqtt', domain: 'lock', state: { topic: TOPIC, how: 'map', map: { LOCKED: 'locked', UNLOCKED: 'unlocked', None: 'unknown' }, blank: 'skip' } } };
  await addPiece(page, fake, 'automation.fb_shed_says', { alias: 'Shed: say it is locked', mode: 'single', triggers: [{ trigger: 'time', at: '22:00:00' }], conditions: [], actions: [{ action: 'mqtt.publish', data: { topic: TOPIC, payload: 'LOCKED' } }] });
  await addPiece(page, fake, 'automation.fb_shed_locked', { alias: 'Shed: when it locks', mode: 'single', triggers: [{ trigger: 'state', entity_id: LOCK, to: 'locked' }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] });
  for (const id of ['automation.fb_shed_says', 'automation.fb_shed_locked']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, a) => (b._model && b._model.nodes.has(a.LOCK) && b._model.edges.some((e) => e.from === 'mqtt:' + a.TOPIC && e.to === a.LOCK)) || null, { LOCK, TOPIC }), 10000);
  const m = await el(page, (b, a) => ({
    member: b._model.nodes.get(a.LOCK).kind, asked: b._src.has(a.LOCK), light: b._src.has('light.bed_light'),
    pub: b._model.edges.filter((e) => e.from === 'automation.fb_shed_says').map((e) => e.role + ':' + e.to),
    into: b._model.edges.filter((e) => e.to === a.LOCK).map((e) => e.role + ':' + e.from).sort(),
  }), { LOCK, TOPIC });
  check('0.11.3 the MQTT lock isn\'t a member, and the board asked what it follows (and not for a plain light)', m.member !== 'member' && m.asked && !m.light, m);
  check('0.11.3 the publish is an arrow to the topic\'s box, not to an mqtt.publish action box', m.pub.length === 1 && m.pub[0] === 'action:mqtt:' + TOPIC, m.pub);
  check('0.11.3 the topic\'s box has an arrow into the lock that follows it', m.into.includes('source:mqtt:' + TOPIC), m.into);
  check('0.11.3 the MQTT chain: no errors', page.logs.length === 0, page.logs);
});

test('0.11.3 the notification builder: a script made from what\'s picked, opened in it again, tried in the sandbox, undone; edited by hand it opens in Home Assistant\'s editor', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const KEY = 'script.garage_left_open_2', OID = 'garage_left_open_2';
  fake.states.delete(KEY);
  // (0.18.0: the recipes are in the toolbar's Add menu)
  await fbq(page, '.tools [data-act="add-menu"]').click();
  const rcp = fbq(page, '.menu [data-act="recipes"]');
  const hasRcp = (await rcp.count()) > 0 && /recipe/i.test(await rcp.innerText());
  check('0.11.3 the toolbar has a Recipes menu', hasRcp);
  if (!hasRcp) return;
  await rcp.click();
  const menu = await fbq(page, '.menu').innerText();
  check('0.11.3 ... with Notification in it', /Notification/.test(menu), menu);
  await fbq(page, '.menu [data-act="nb-new"]').click();
  await fbq(page, '.modal .nbdlg').waitFor({ timeout: 5000 });
  const dlg = await fbq(page, '.modal .nbdlg').innerText();
  check('0.11.3 the builder lists the person with their phone, the phone (Android), speakers and text-to-speech', /Test Owner/.test(dlg) && /Test phone/i.test(dlg) && /Android/.test(dlg) && !!(await fbq(page, '.modal select[name="nbtts"] option[value="tts.google_translate_en_com"]').count()), dlg.slice(0, 600));
  // nothing picked: it says what's missing
  await fbq(page, '.modal [data-act="nb-save"]').click();
  check('0.11.3 Save asks for a name first', /Give it a name/.test(await fbq(page, '.modal .aval').innerText()));
  await fbq(page, '.modal input[name="nbname"]').fill('Garage left open 2');
  await fbq(page, '.modal textarea[name="nbmsg"]').fill('The garage is still open');
  await fbq(page, '.modal [data-act="nb-save"]').click();
  check('0.11.3 ... and who gets it', /Pick who gets it/.test(await fbq(page, '.modal .aval').innerText()));
  await fbq(page, '.modal input[name="nbp"][value="person.test_owner"]').check();
  await fbq(page, '.modal select[name="nblevel"]').selectOption('time');
  await fbq(page, '.modal [data-act="nb-add-btn"]').click();
  await fbq(page, '.modal input[name="nbbt"]').fill('Close it');
  await fbq(page, '.modal select[data-nbact="b0"]').selectOption('run:script.close_garage');
  check('0.11.3 a button added keeps what was typed above it', (await fbq(page, '.modal textarea[name="nbmsg"]').inputValue()) === 'The garage is still open' && await fbq(page, '.modal input[name="nbp"][value="person.test_owner"]').isChecked());
  await fbq(page, '.modal input[name="nbwait"]').fill('20');
  await fbq(page, '.modal [data-act="nb-save"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 15000);
  const cfg = fake.scripts[OID];
  check('0.11.3 Save writes an ordinary script: to the phone, time-sensitive, a button of the run\'s own, waiting 20 minutes, then closing the garage',
    !!cfg && cfg.alias === 'Garage left open 2' && cfg.mode === 'parallel' && cfg.sequence[1].action === 'notify.mobile_app_test_phone' && cfg.sequence[1].data.data.priority === 'high'
    && cfg.sequence[1].data.data.actions[0].action === '{{ fb_id }}_1' && cfg.sequence[2].timeout.minutes === 20 && cfg.sequence[cfg.sequence.length - 1].choose[0].sequence[0].action === 'script.close_garage'
    && /notification builder/.test(cfg.description), cfg);
  await until(async () => (await hasLabel(page, KEY, garage)) || null, 10000);
  check('0.11.3 ... in the function', await hasLabel(page, KEY, garage));
  const L = await until(async () => { const x = (await store(page)).layouts[garage]; return x && x.builders ? x : null; }, 8000) || {};
  check('0.11.3 ... and what was picked is kept in its layout', !!(L.builders && L.builders[KEY] && L.builders[KEY].spec.buttons[0].title === 'Close it' && L.builders[KEY].spec.people[0].id === 'person.test_owner'), L.builders);
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, KEY), 10000);
  // Edit on its box: the builder again, with what was picked
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), KEY);
  const reopened = await fbq(page, '.modal .nbdlg').waitFor({ timeout: 5000 }).then(() => true, () => false);
  check('0.11.3 Edit on its box opens the builder with what was picked', reopened && (await fbq(page, '.modal input[name="nbname"]').inputValue()) === 'Garage left open 2' && (await fbq(page, '.modal input[name="nbbt"]').inputValue()) === 'Close it'
    && (await fbq(page, '.modal select[data-nbact="b0"]').inputValue()) === 'run:script.close_garage' && (await fbq(page, '.modal select[name="nblevel"]').inputValue()) === 'time');
  // tried in the sandbox, not saved: it runs there (its templates are the real Home Assistant's to render: the fake
  // has none, so the sandbox asks; tests/e2e/builder.test.js presses its button)
  await fbq(page, '.modal [data-act="nb-try"]').click();
  const ran = await until(() => el(page, (b, k) => (b._sbxOn() && b._sbx.opts.items.some((x) => x.id === k) && b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === k)) || null, KEY), 15000);
  check('0.11.3 Try in sandbox runs it there, as it is in the builder', !!ran && await el(page, (b, k) => JSON.stringify(b._sbx.opts.items.find((x) => x.id === k).cfg.sequence[1].data.data.actions) === JSON.stringify([{ action: '{{ fb_id }}_1', title: 'Close it' }]), KEY));
  const tst = await el(page, (b) => b._$.toast.textContent);
  check('0.11.3 ... and says how to get back to the builder', /Back to the builder/.test(tst), tst);
  check('0.11.3 ... and nothing was sent for real', !fake.calls.some((c) => (c.kind === 'svc' && c.domain === 'notify') || (c.kind === 'ws' && c.type === 'call_service' && c.msg.domain === 'notify')));
  await el(page, (b) => b._closeDrawer());
  // a change saved, then undone
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), KEY);
  await fbq(page, '.modal .nbdlg').waitFor({ timeout: 5000 });
  await fbq(page, '.modal textarea[name="nbmsg"]').fill('Changed message');
  await fbq(page, '.modal [data-act="nb-save"]').click();
  await until(() => (fake.scripts[OID].sequence[1].data.message === 'Changed message') || null, 10000);
  check('0.11.3 a change saved writes over the same script', Object.keys(fake.scripts).filter((k) => k.startsWith('garage_left_open_2')).length === 1);
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click();
  await until(() => (fake.scripts[OID].sequence[1].data.message === 'The garage is still open') || null, 10000);
  await until(() => el(page, (b) => (!b._undoBusy && b._redoStack.length > 0) || null), 10000);
  check('0.11.3 ... and Undo puts the script back as it was', fake.scripts[OID].sequence[1].data.message === 'The garage is still open');
  // edited by hand: Home Assistant's editor, with a word why
  fake.scripts[OID] = Object.assign({}, fake.scripts[OID], { sequence: fake.scripts[OID].sequence.concat([{ delay: 5 }]) });
  await el(page, (b) => b._store.changed('cfg:'));
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), KEY);
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'frame' && b._dw.state.url) || null), 8000);
  check('0.11.3 edited by hand, it opens in Home Assistant\'s editor and says why', await el(page, (b) => b._$.modal.hidden && /\/config\/script\/edit\//.test(b._dw.state.url)) && /Edited by hand/.test(await fbq(page, '.toast').innerText()));
  // Organize only: the builder opens, Save doesn't
  fake.store.mode = 'organise';
  await fake.notifyStore({ what: 'mode', mode: 'organise', client: '' });
  await until(() => el(page, (b) => !b._full() || null), 5000);
  await el(page, (b) => b._bldNew());
  check('0.11.3 in Organize only mode the builder can\'t save', await fbq(page, '.modal [data-act="nb-save"]').isDisabled());
});

test('0.11.3 versions: Save is there when no version is noted as the one made (saved before the board noted it), and the open drawer follows a change', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const LEFT = 'automation.garage_left_open', aid = fake.states.get(LEFT).attributes.id;
  const rows = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.vlist .vrow')].map((r) => ({ id: r.dataset.id || null, name: r.querySelector('.vh b').textContent, on: r.classList.contains('on'), save: !!r.querySelector('[data-act="ver-over"]') })));
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 10000 });
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Old');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await until(async () => (await rows()).some((r) => r.name === 'Old' && r.on) || null, 8000);
  // as for versions saved before the board noted which one is active
  delete fake.vactive[garage];
  // a change saved in Home Assistant, the drawer open: it follows, without being opened again
  await api(page, 'POST', `config/automation/config/${aid}`, Object.assign({}, fake.autos[aid], { alias: 'Garage: left open (rewired)' }));
  const R = await until(async () => { const r = await rows(); return r[0] && r[0].id === null ? r : null; }, 10000) || await rows();
  check('0.11.3 the open Versions drawer follows a change saved in Home Assistant: Unsaved changes', R[0] && R[0].id === null && /Unsaved/.test(R[0].name), R);
  check('0.11.3 ... and Save is there, over the newest version (none was noted as the one made)', R[0] && R[0].save && /Old/.test(await fbq(page, '.drawer .vrow.top .vm').textContent()), R);
});

test('0.11.3 versions: deleting one offers to delete what only it has from Home Assistant, unticked', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const OID = 'fb_only_in_a_version', KEY = 'script.' + OID;
  const rows = () => el(page, async (b) => { await b._renderVersions(); return [...b._$.drawer.querySelectorAll('.vlist .vrow')].map((r) => ({ id: r.dataset.id || null, name: r.querySelector('.vh b').textContent })); });
  const label = async (on) => {
    await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: on ? [garage] : [] });
    await until(() => el(page, (b, a) => (!!(b._model && b._model.nodes.has(a[0])) === a[1]) || null, [KEY, on]), 10000);
  };
  const saveAs = async (name) => {
    await fbq(page, '.drawer [data-act="ver-new"]').first().click();
    await fbq(page, '.modal input[name="vname"]').fill(name);
    await fbq(page, '.modal [data-act="ver-save"]').click();
    await until(async () => (await rows()).some((r) => r.name === name) || null, 8000);
  };
  const delDialog = async (name) => {
    const v = (await rows()).find((r) => r.name === name);
    await el(page, (b, id) => b._verDelDlg(id), v.id);
    await fbq(page, '.modal [data-act="ver-del-go"]').waitFor({ timeout: 10000 });
    return fbq(page, '.modal .dlg').innerText();
  };
  await api(page, 'POST', `config/script/config/${OID}`, { alias: 'Only in a version', sequence: [{ delay: 1 }] });
  await until(() => el(page, (b, k) => !!b._entMap.get(k) || null, KEY), 10000);
  await label(true);
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 10000 });
  await saveAs('With it');
  await label(false);
  let txt = await delDialog('With it');
  const n = await fbq(page, '.modal [data-vdel]').count();
  check('0.11.3 deleting a version lists what only it has: the script taken out of the function, not what a function still has', n === 1 && /Only in a version/.test(txt) && !/Garage: left open/.test(txt), txt);
  check('0.11.3 ... unticked', !(await fbq(page, '.modal [data-vdel]').isChecked()));
  await fbq(page, '.modal [data-act="ver-del-go"]').click();
  await until(async () => !(await rows()).some((r) => r.name === 'With it') || null, 8000);
  check('0.11.3 ... unticked, nothing more is deleted: the script is still there', !!fake.scripts[OID]);
  // again, ticked this time
  await label(true);
  await saveAs('With it again');
  await label(false);
  await delDialog('With it again');
  await fbq(page, '.modal [data-vdel]').check();
  await fbq(page, '.modal [data-act="ver-del-go"]').click();
  await until(() => (!fake.scripts[OID]) || null, 10000);
  check('0.11.3 ... ticked, it\'s deleted from Home Assistant with the version', !fake.scripts[OID] && !(await rows()).some((r) => r.name === 'With it again'));
  // something a function has, or another version, isn't offered
  await saveAs('Plain');
  txt = await delDialog('Plain');
  check('0.11.3 a version whose pieces are all in a function: nothing offered', (await fbq(page, '.modal [data-vdel]').count()) === 0, txt);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
});

test('0.13.0 the sandbox\'s Press row: every trigger of the function\'s devices, with its choices; an MQTT one sent as its message', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // the test home's Hall remote (MQTT) and scene keypad (Z-Wave), as recorded (tests/board/capture.js: devTrig)
  const remote = fake.devices.find((d) => d.name === 'Hall remote').id, keypad = fake.devices.find((d) => d.name === 'Scene keypad').id;
  const scene2 = { trigger: 'device', device_id: keypad, domain: 'zwave_js', type: 'event.value_notification.central_scene', property: 'scene', property_key: '002', endpoint: 0, command_class: 91, subtype: 'Endpoint 0 Scene 002' };
  await addPiece(page, fake, 'automation.fb_remote_on', { alias: 'Garage: remote on', mode: 'single', triggers: [{ trigger: 'device', domain: 'mqtt', device_id: remote, type: 'button_short_press', subtype: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] });
  await addPiece(page, fake, 'automation.fb_keypad_held', { alias: 'Garage: keypad 2 held', mode: 'single', triggers: [Object.assign({ value: 2 }, scene2)], conditions: [], actions: [{ action: 'input_boolean.toggle', target: { entity_id: 'input_boolean.vacation_mode' } }] });
  for (const id of ['automation.fb_remote_on', 'automation.fb_keypad_held']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_remote_on') && b._model.nodes.has('automation.fb_keypad_held')) || null), 10000);
  fake.calls.length = 0;
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbpress').waitFor({ timeout: 10000 });
  const asked = fake.calls.filter((c) => /^(device_automation|mqtt\/device)/.test(c.type)).map((c) => c.type + ':' + (c.msg.device_id || (c.msg.trigger || {}).device_id));
  check('0.13.0 the board asks for the devices\' triggers, their choices, and the MQTT one\'s discovery configs', asked.includes('device_automation/trigger/list:' + remote) && asked.includes('device_automation/trigger/list:' + keypad)
    && asked.some((x) => x === 'device_automation/trigger/capabilities:' + keypad) && asked.includes('mqtt/device/debug_info:' + remote) && !asked.includes('mqtt/device/debug_info:' + keypad), asked);
  const groups = await fbq(page, '.drawer .sbpress').evaluate((s) => [...s.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
  check('0.13.0 the Press row: what the automations use, then the devices\' other triggers', groups.length === 2 && groups[0][1].includes('Hall remote: button short press · on') && groups[0][1].includes('Scene keypad: central scene · Endpoint 0 Scene 002 · KeyHeldDown')
    && groups[1][1].includes('Scene keypad: central scene · Endpoint 0 Scene 003') && groups[1][1].includes('Hall remote: button long press · off'), groups);
  check('0.13.0 a trigger the automations use has no choices left to pick', await fbq(page, '.drawer .sbpressx').evaluate((x) => x.hidden));
  await fbq(page, '.drawer .sbpress').selectOption({ label: 'Scene keypad: central scene · Endpoint 0 Scene 002' }, { timeout: 5000 });
  check('0.13.0 one of the device\'s own: its choices beside it', (await fbq(page, '.drawer .sbpressx select option').allTextContents()).join() === 'KeyPressed,KeyReleased,KeyHeldDown,KeyPressed2x,KeyPressed3x');
  const settle = () => until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 10000);
  const ran = (id) => el(page, (b, k) => b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === k).length, id);
  await fbq(page, '.drawer .sbpressx select').selectOption({ label: 'KeyReleased' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  check('0.13.0 released: the automation waiting for held doesn\'t start', (await ran('automation.fb_keypad_held')) === 0);
  await fbq(page, '.drawer .sbpressx select').selectOption({ label: 'KeyHeldDown' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  check('0.13.0 held: it starts, and the step is kept with the choice for a check', (await ran('automation.fb_keypad_held')) === 1 && await el(page, (b) => JSON.parse(b._sbx.rec.steps[b._sbx.rec.steps.length - 1].key).value === 2));
  await fbq(page, '.drawer .sbpress').selectOption({ label: 'Hall remote: button short press · on' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-press"]').click(); await settle();
  const m = await el(page, (b) => b._sbx.eng.log.filter((e) => e.kind === 'mqtt').map((e) => e.text + ' ' + e.payload));
  check('0.13.0 the remote\'s button: sent as its discovered message, which starts the automation on it', JSON.stringify(m) === '["fbtest/hall_remote/action on_single"]' && (await ran('automation.fb_remote_on')) === 1, m);
  check('0.13.0 the Press row: no errors, and nothing sent that changes anything', page.logs.length === 0 && !fake.calls.some((c) => c.kind === 'svc' || /^(call_service|fire_event|execute_script)$/.test(c.type)), page.logs);
});

test('0.13.0 the sandbox\'s Z-Wave row: a value the automations listen for, reported with one of its states; what shows it follows', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // the test home's Z-Wave lock, as recorded (tests/board/capture.js: zwave)
  const lock = fake.devices.find((d) => d.name === 'Front door lock').id, LOCK = 'lock.entry_front_door_lock', JAM = 'binary_sensor.entry_front_door_lock_lock_jammed';
  await addPiece(page, fake, 'automation.fb_lock_secured', { alias: 'Garage: lock secured', mode: 'single', triggers: [{ trigger: 'zwave_js.value_updated', device_id: lock, command_class: 98, property: 'currentMode', to: 'Secured' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] });
  await addPiece(page, fake, 'automation.fb_lock_jammed', { alias: 'Garage: lock jammed', mode: 'single', triggers: [{ trigger: 'state', entity_id: JAM, to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.porch_light' } }] });
  for (const id of ['automation.fb_lock_secured', 'automation.fb_lock_jammed']) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_lock_secured') && b._model.nodes.has('automation.fb_lock_jammed')) || null), 10000);
  fake.calls.length = 0;
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  check('0.13.0 the board asks for the lock\'s values', fake.calls.some((c) => c.type === 'functions_board/zwave_values' && c.msg.device_id === lock));
  const row = (await fbq(page, '.drawer .sbzw').count()) > 0;
  const groups = !row ? [] : await fbq(page, '.drawer .sbzw').evaluate((s) => [...s.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
  check('0.13.0 the Z-Wave row: the value the automation listens for first, then the device\'s others', row && groups.length === 2 && JSON.stringify(groups[0][1]) === JSON.stringify(['Front door lock: Current lock mode · Door Lock']) && groups[1][1].includes('Front door lock: Lock state · Notification'), groups);
  if (!row) return;
  const vals = await fbq(page, '.drawer .sbzwv-sel option').allTextContents();
  check('0.13.0 ... with its states to report, the one it has now marked', vals.includes('Secured') && vals.some((x) => /Unsecured/.test(x) && /now/i.test(x)), vals);
  const settle = () => until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 10000);
  await fbq(page, '.drawer .sbzwv-sel').selectOption({ label: 'Secured' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-zw"]').click(); await settle();
  const r = await el(page, (b, a) => ({ lock: b._sbx.eng.get(a.LOCK).state, ran: b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === 'automation.fb_lock_secured').length, step: b._sbx.rec.steps[b._sbx.rec.steps.length - 1] }), { LOCK });
  check('0.13.0 Secured reported: the automation on it starts, the lock is locked, and the step is kept for a check', r.ran === 1 && r.lock === 'locked' && r.step.op === 'zwave' && r.step.value === 255, r);
  await fbq(page, '.drawer .sbzw').selectOption({ label: 'Front door lock: Lock state · Notification' }, { timeout: 5000 });
  await fbq(page, '.drawer .sbzwv-sel').selectOption({ label: 'Lock jammed' }, { timeout: 5000 });
  await fbq(page, '.drawer [data-act="sbx-zw"]').click(); await settle();
  const j = await el(page, (b, a) => ({ jam: b._sbx.eng.get(a.JAM).state, ran: b._sbx.eng.log.some((e) => e.kind === 'trigger' && e.key === 'automation.fb_lock_jammed'), ev: b._sbx.eng.log.filter((e) => e.kind === 'event').map((e) => e.text) }), { JAM });
  check('0.13.0 Lock jammed reported: its binary sensor on, and the automation on that starts (a state: no Notification event, as in Z-Wave JS)', j.jam === 'on' && j.ran && !j.ev.includes('zwave_js_notification'), j);
  check('0.13.0 the Z-Wave row: no errors, and nothing sent that changes anything', page.logs.length === 0 && !fake.calls.some((c) => c.kind === 'svc' || /^(call_service|fire_event|execute_script)$/.test(c.type)), page.logs);
});

test('0.13.0 touch: a box lifts at a phone\'s long-press (half a second, or when the phone says so) and buzzes as Home Assistant does', async ({ browser }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await onBoard(page);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const key = GARAGE[1];
  const where = () => el(page, (b, k) => { const n = b._model.nodes.get(k), r = b._els.get(k).getBoundingClientRect(); return { x: n.x, y: n.y, cx: r.left + r.width / 2, cy: r.top + r.height / 2, vx: b._view.x }; }, key);
  const lifted = () => el(page, (b, k) => b._els.get(k).classList.contains('lifted'), key);
  // Home Assistant's frontend turns a 'haptic' event into the companion app's buzz: count them
  await page.evaluate(() => { window.__fbHaptic = []; window.addEventListener('haptic', (e) => window.__fbHaptic.push(e.detail)); });
  await el(page, (b, k) => { b._listOpen = false; b._renderList(); b._centerOn(k); }, key);
  await page.waitForTimeout(500);
  let p = await where();
  await touch('touchStart', p.cx, p.cy);
  await page.waitForTimeout(350);
  check('0.13.0 not lifted before a long-press', !(await lifted()));
  await page.waitForTimeout(300);
  check('0.13.0 lifted after half a second held, as a phone\'s own long-press', await lifted());
  check('0.13.0 ... with one buzz, as Home Assistant\'s buttons make it (its haptic event)', JSON.stringify(await page.evaluate(() => window.__fbHaptic)) === '["medium"]', await page.evaluate(() => window.__fbHaptic));
  for (let i = 1; i <= 6; i++) { await touch('touchMove', p.cx + 10 * i, p.cy); await page.waitForTimeout(16); }
  await touch('touchEnd');
  await page.waitForTimeout(400);
  let q = await where();
  const k = await el(page, (b) => b._view.k);
  check('0.13.0 ... and then the box moves with the finger, the board stays', Math.abs(q.x - p.x - 60 / k) < 3 && q.vx === p.vx, { p, q, k });
  // the phone's long-press (its contextmenu) before half a second: lifted then, and the phone's menu kept shut
  p = q;
  await page.evaluate(() => { window.__fbHaptic = []; });
  await touch('touchStart', p.cx, p.cy);
  await page.waitForTimeout(150);
  const shut = await el(page, (b, k) => { const ev = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); b._els.get(k).dispatchEvent(ev); return ev.defaultPrevented; }, key);
  check('0.13.0 the phone\'s long-press lifts the box at that moment, its own menu kept shut', shut && (await lifted()) && (await page.evaluate(() => window.__fbHaptic.length)) === 1);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', p.cx, p.cy + 10 * i); await page.waitForTimeout(16); }
  await touch('touchEnd');
  await page.waitForTimeout(400);
  q = await where();
  check('0.13.0 ... and it moves', Math.abs(q.y - p.y - 60 / k) < 3 && q.vx === p.vx, { p, q });
  check('0.13.0 touch hold: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.13.1 the sandbox\'s controls in sections under headers, each folded away and kept so', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  const secs = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.sbctl .sbsec')].map((s) => {
    const h = s.querySelector('.sbsech button');
    return { k: h.dataset.k, head: h.textContent.trim(), open: h.getAttribute('aria-expanded'), hidden: s.querySelector('.sbsecb').hidden, rows: [...s.querySelectorAll('.sbl')].map((x) => x.textContent), off: h.disabled };
  }));
  let s = await secs();
  check('0.13.1 five sections, each under its header', s.map((x) => x.head).join('|') === 'Change something|Send an event|Run and replay|Time|Settings', s);
  const rows = Object.fromEntries(s.map((x) => [x.k, x.rows.join(',')]));
  check('0.13.1 ... each holding its own rows', rows.change === 'Set' && rows.events === 'Event' && rows.run === 'Run,What if,Replay' && rows.time === 'Clock,Jump to' && rows.setup === 'Device,Home,Edit,Debug', rows);
  check('0.13.1 ... all open at first', s.every((x) => x.open === 'true' && !x.hidden), s);
  const runs = await el(page, (b) => [...b._$.drawer.querySelector('.sbrun').options].map((o) => o.value));
  await fbq(page, '.drawer .sbrun').selectOption(runs[runs.length - 1]);
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  s = await secs();
  const run = s.find((x) => x.k === 'run');
  check('0.13.1 its header folds a section away (said to a screen reader too)', run.open === 'false' && run.hidden && s.filter((x) => x.k !== 'run').every((x) => !x.hidden), s);
  check('0.13.1 ... kept with your own display settings', JSON.stringify(await el(page, (b) => b._data.ui.sbxShut)) === '["run"]');
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  check('0.13.1 ... opened again, the pick in it as it was', (await el(page, (b) => [b._$.drawer.querySelector('#sbsecb-run').hidden, b._$.drawer.querySelector('.sbrun').value, b._data.ui.sbxShut])).join() === [false, runs[runs.length - 1], undefined].join());
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  await el(page, (b) => { b._renderSbxCtl(); b._sbx.busy = true; b._renderSbx(); });
  s = await secs();
  check('0.13.1 ... still folded when the controls are drawn again', s.find((x) => x.k === 'run').hidden, s);
  check('0.13.1 the headers still work while a run is busy', s.every((x) => !x.off), s);
  await el(page, (b) => { b._sbx.busy = false; b._renderSbx(); });
  await fbq(page, '.drawer .sbsech [data-k="run"]').click();
  s = await secs();
  check('0.13.1 ... and opens again', !s.find((x) => x.k === 'run').hidden && (await el(page, (b) => b._data.ui.sbxShut)) === undefined, s);
  check('0.13.1 sandbox sections: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.13.2 audit fixes: durations, drawer back/focus, check steps, s_missing, renamed scripts/helpers, history banner, debugger, builder', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);

  // 1 & 4 & 11 & Issue #72: durations, zwave/behave step text, history banner clearing, _sbxOn guard
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await until(() => el(page, (b) => (b._sbx && b._sbx.eng && !b._sbx.busy) || null), 15000);
  const sbxRes = await el(page, (b) => {
    const advTxt = b._chkStepText({ op: 'advance', ms: 900000 });
    const zwTxt = b._chkStepText({ op: 'zwave', dev: 'd1', id: '2-98-0-currentMode', value: 255 });
    const behTxt = b._chkStepText({ op: 'behave', id: 'light.porch_light', how: 'slow', ms: 5000 });
    b._sbx.eng.now += 900000;
    b._renderSbx();
    const clkTitle = b._$.drawer.querySelector('.sbclock').title;
    const jumpLabels = [...b._$.drawer.querySelectorAll('.sbjump-sel option')].map((o) => o.textContent);
    // Issue #72 jitter guard: _sbxOn() must be false when eng is not ready yet
    const realEng = b._sbx.eng;
    b._sbx.eng = null;
    const onWithoutEng = b._sbxOn();
    b._sbx.eng = realEng;
    // history banner cleared on manual step
    b._sbx.hist = { kind: 'h6', from: 0, to: 1, n: 0, cut: false, inputs: 0, cmp: [] };
    return { advTxt, zwTxt, behTxt, clkTitle, jumpLabels, onWithoutEng };
  });
  check('0.13.2 durations render as M:SS (not wall-clock AM/PM) in check steps, clock tooltip, and Jump to',
    /15:00/.test(sbxRes.advTxt) && !/\b(?:AM|PM)\b/i.test(sbxRes.advTxt)
    && /15:00/.test(sbxRes.clkTitle) && !/\b(?:AM|PM)\b/i.test(sbxRes.clkTitle)
    && sbxRes.jumpLabels.some((l) => /\bin (?:\d+d )?\d+:\d\d(?::\d\d)?\b/.test(l)) && !sbxRes.jumpLabels.some((l) => /\b(?:AM|PM)\b/i.test(l)), sbxRes);
  check('0.13.2 _chkStepText handles zwave and behave steps instead of falling through',
    /Z-Wave/.test(sbxRes.zwTxt) && !/due/.test(sbxRes.zwTxt)
    && /slow/.test(sbxRes.behTxt) && !/due/.test(sbxRes.behTxt), sbxRes);
  check('0.13.2 _sbxOn is false until sandbox engine is initialized', sbxRes.onWithoutEng === false);
  await el(page, (b) => b._sbxDo(async () => {}));
  check('0.13.2 manual sandbox step clears stale history replay banner', await el(page, (b) => b._sbx.hist === null));
  await el(page, (b) => { b._sbx.hist = { kind: 'h6', from: 0, to: 1, n: 0, cut: false, inputs: 0, cmp: [] }; return b._sbxRewind(0); });
  check('0.13.2 sandbox rewind clears stale history replay banner', await el(page, (b) => b._sbx.hist === null));
  await fbq(page, '.drawer [data-act="close"]').click();

  // 3: _drawerBack vs _drawerFocusBack collision (Trace Back button & focus restoration)
  const dbgBtn = fbq(page, '.tools [data-act="lens"][data-v="history"]');
  await dbgBtn.focus();
  await dbgBtn.click();
  await fbq(page, '.drawer .dbg').waitFor({ timeout: 10000 });
  await el(page, (b) => {
    b._litRun = { e: { key: 'automation.garage_auto_close', run: { domain: 'automation', item_id: 'garage_auto_close', run_id: 'r1' } }, tr: null };
    b._openLitTrace();
  });
  check('0.13.2 Trace opened from Debug has a way back (0.37.0: the frame says so itself) while keeping _drawerFocusBack as DOM element',
    await el(page, (b) => b._dw.state.mode === 'frame' && b._dw.state.back === true && b._lensOf() === 'history' && b._drawerFocusBack instanceof Element));
  await fbq(page, '.drawer [data-act="back"]').click();
  check('0.13.2 Trace Back button returns to Debug drawer', await el(page, (b) => b._dw.state && b._dw.state.mode === 'debug'));
  await fbq(page, '.drawer [data-act="close"]').click();
  check('0.13.2 closing drawer restores focus to the button that opened it',
    await el(page, (b) => b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset && b.shadowRoot.activeElement.dataset.act === 'lens' && b.shadowRoot.activeElement.dataset.v === 'history'));

  // 11: _dbgCall accepts floor_id/label_id and keeps rapid same-second live repeat calls
  await dbgBtn.click();
  await fbq(page, '.drawer .dbg').waitFor({ timeout: 10000 });
  const dbgCount = await el(page, (b) => {
    b._model.nodes.set('floor:first', { key: 'floor:first', kind: 'outside', name: 'First' });
    b._model.nodes.set('label:night', { key: 'label:night', kind: 'outside', name: 'Night' });
    const now = Date.now() / 1000;
    const targetEnt = [...b._dbg.ents][0];
    b._dbgCall({ domain: 'light', service: 'turn_on', service_data: { floor_id: 'first' }, context_id: 'c_fl', when: now }, true);
    b._dbgCall({ domain: 'light', service: 'turn_on', service_data: { label_id: 'night' }, context_id: 'c_lb', when: now }, true);
    b._dbgCall({ domain: 'cover', service: 'toggle', service_data: { entity_id: targetEnt }, context_id: 'c_rep', when: now }, true);
    b._dbgCall({ domain: 'cover', service: 'toggle', service_data: { entity_id: targetEnt }, context_id: 'c_rep', when: now }, true);
    return {
      fl: b._dbg.entries.some((e) => e.ctx === 'c_fl'),
      lb: b._dbg.entries.some((e) => e.ctx === 'c_lb'),
      rep: b._dbg.entries.filter((e) => e.ctx === 'c_rep').length,
    };
  });
  check('0.13.2 debugger captures floor_id/label_id calls and both rapid same-second live repeat calls',
    dbgCount.fl && dbgCount.lb && dbgCount.rep === 2, dbgCount);
  await fbq(page, '.drawer [data-act="close"]').click();

  // 6: missing targetless service (s_missing) shows Show button in Problems drawer and marks box + arrow
  await addPiece(page, fake, 'automation.fb_missing_svc', {
    alias: 'Garage: broken notify', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }],
    conditions: [],
    actions: [{ action: 'notify.mobile_app_gone_phone', data: { message: 'hi' } }],
  });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'automation.fb_missing_svc', labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('svc:notify.mobile_app_gone_phone')) || null), 10000);
  const svcMarked = await el(page, (b) => {
    const n = b._model.nodes.get('svc:notify.mobile_app_gone_phone');
    const e = b._model.edges.find((x) => x.to === 'svc:notify.mobile_app_gone_phone');
    return { nodeProb: n && n.prob, edgeProb: e && e.prob };
  });
  check('0.13.2 missing targetless service marks svc box and arrow on the board', svcMarked.nodeProb === 'error' && svcMarked.edgeProb === true, svcMarked);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 10000 });
  const hasShow = await el(page, (b) => !!b._$.drawer.querySelector('.probs [data-act="prob-go"][data-key="svc:notify.mobile_app_gone_phone"]')
    || [...(b._probMore || new Map()).values()].some((xs) => xs.some((x) => x.act === 'prob-go' && x.data.key === 'svc:notify.mobile_app_gone_phone')));
  check('0.13.2 Problems drawer has Show button targeting svc: box for s_missing (in sight or in its ⋯ menu, 0.21.0)', hasShow);
  await fbq(page, '.drawer [data-act="close"]').click();

  // 12: Notification Builder skips disabled script IDs in _entMap and rejects blank button titles
  const bldCheck = await el(page, (b) => {
    b._entMap.set('script.garage_alert', { entity_id: 'script.garage_alert', disabled_by: 'user' });
    const nextId = b._bldNewId('Garage Alert');
    b._entMap.delete('script.garage_alert');
    const whyBlank = b._bldWhy(
      { message: 'Open', phones: [{ svc: 'mobile_app_p', os: 'ios', name: 'P' }], people: [], speakers: [], tts: null, buttons: [] },
      'Alert',
      { buttons: [{ title: '   ', then: [] }] },
    );
    return { nextId, whyBlank };
  });
  check('0.13.2 builder skips disabled script IDs and validates blank button titles',
    bldCheck.nextId === 'garage_alert_2' && /label|blank/i.test(bldCheck.whyBlank || ''), bldCheck);

  // 7: _verSnapshot uses reg.unique_id for renamed scripts
  // (the script planted here is one Home Assistant doesn't have: a background read of the function's members that
  // starts while it's planted and asks after it's taken away is told so, which is this test's doing, not the board's)
  page.allowFail = (page.allowFail || []).concat([/script\/config failed \(not_found\)/]);
  const renamedSnap = await el(page, async (b) => {
    const k = 'script.renamed_alias';
    b._ents.push({ entity_id: k, unique_id: 'orig_script_uid', platform: 'script', labels: [b._data.ui.current] });
    b._entMap.set(k, b._ents[b._ents.length - 1]);
    const origWs = b._ws.bind(b), origApi = b._api.bind(b);
    let apiPath = null;
    b._ws = async (msg, o) => (msg.type === 'script/config' && msg.entity_id === k ? { config: { alias: 'Renamed', sequence: [] } } : origWs(msg, o));
    b._api = async (m, p, body, o) => { if (p.startsWith('config/script/config/')) { apiPath = p; return { alias: 'Renamed', sequence: [] }; } return origApi(m, p, body, o); };
    try {
      const snap = await b._verSnapshot(b._data.ui.current);
      return { id: snap.items[k] && snap.items[k].id, yaml: snap.items[k] && snap.items[k].yaml, apiPath };
    } finally {
      b._ws = origWs; b._api = origApi;
      b._ents.pop(); b._entMap.delete(k);
    }
  });
  check('0.13.2 _verSnapshot resolves renamed script via registry unique_id',
    renamedSnap.id === 'orig_script_uid' && renamedSnap.yaml === false && renamedSnap.apiPath === 'config/script/config/orig_script_uid', renamedSnap);

  // Phase 2 (HACS review hardening): version diff, plan, and restore enforce VER_DOMAINS / VER_HELPERS allowlist
  const allowRes = await el(page, async (b) => {
    const label = b._data.ui.current;
    const rogueSnap = {
      fmt: 1,
      members: ['cloud.evil', 'config/auth.evil'],
      items: {
        'cloud.evil': { dom: 'cloud', id: '1', name: 'Evil cloud', cfg: { x: 1 } },
        'config/auth.evil': { dom: 'config/auth', id: '2', name: 'Evil auth', cfg: { y: 2 } },
      },
      devices: {},
      layout: null,
    };
    const sent = [];
    const origWs = b._ws.bind(b);
    // (0.37.0rc3: in Full manager, or the restore stops at the mode and this proves nothing about the allowlist)
    const mode0 = b._fbMode; b._fbMode = 'full';
    b._ws = async (msg, o) => {
      if (msg && /^(cloud|config\/auth)\//.test(msg.type || '')) { sent.push(msg.type); return null; }
      if (msg && msg.type === 'functions_board/version_active' && msg.version_id === '0'.repeat(32)) return null;
      // (0.37.1: Go reads the version again and plans again; the rogue one is "stored", so that is got past)
      if (msg && msg.type === 'functions_board/version_get' && msg.version_id === '0'.repeat(32)) return { id: '0'.repeat(32), name: 'Rogue', snapshot: rogueSnap };
      return origWs(msg, o);
    };
    try {
      const diff = await b._verDiff(label, rogueSnap);
      const plan = await b._verPlan(label, rogueSnap);
      // Even if a caller bypasses _verPlan and passes a rogue item directly to _verRestoreGo, it must never send WS
      // (0.37.1: the plan as made, so that planning again at Go finds nothing changed, with the rogue items put in its lists)
      const rogue = Object.assign(await b._verPlan(label, rogueSnap), { write: ['cloud.evil'], recreate: ['config/auth.evil'] });
      b._verPending = { label, v: { id: '0'.repeat(32), name: 'Rogue', snapshot: rogueSnap }, plan: rogue, devmap: {}, savedAs: (await b._verResolve(label)).active };
      b._$.modal.innerHTML = '<div class="dlg"><div class="aval"></div><button data-act="ver-restore-go">Go</button></div>';
      await b._verRestoreGo();
      return { sent, planWrite: plan.write.length, planRecreate: plan.recreate.length, diffChanged: diff.changed.size, went: !b._verPending };
    } finally {
      b._ws = origWs; b._fbMode = mode0;
      b._verPending = null;
      // (0.37.1: what it couldn't do is listed in a dialog now)
      b._closeModal();
    }
  });
  check('0.13.3 version restore domain allowlist blocks non-allowlisted WS commands in diff, plan, and restore',
    allowRes.sent.length === 0 && allowRes.went && allowRes.planWrite === 0 && allowRes.planRecreate === 0 && allowRes.diffChanged === 0, allowRes);

  // Phase 2: saved checks are persisted via functions_board/set_checks, never inside functions_board/set_layout
  const chkSep = await el(page, async (b) => {
    const label = b._data.ui.current;
    b._setChecks(label, [{ id: 'sep1', name: 'Separate check', at: Date.now(), start: {}, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'ran', id: 'automation.garage_left_open' }] }]);
    b._save();
    await b._flushSave();
    await b._saveChain;
    // Move a box and save layout: layout write must NOT contain checks
    b._layout(label).nodes['cover.garage_door'] = { x: 123, y: 456 };
    b._save();
    await b._flushSave();
    await b._saveChain;
    return { sepChecks: b._sync.sepChecks, hasInChecks: b._checksOf(label).length === 1, hasInLayout: 'checks' in b._layout(label) };
  });
  const fakeChk = fake.checks[garage] || [];
  const fakeLay = (fake.store.data.layouts || {})[garage] || {};
  check('0.13.3 saved checks are stored via functions_board/set_checks and excluded from set_layout payloads',
    chkSep.sepChecks && chkSep.hasInChecks && !chkSep.hasInLayout && fakeChk.length === 1 && fakeChk[0].id === 'sep1' && !('checks' in fakeLay),
    { chkSep, fakeChk, hasLayChecks: 'checks' in fakeLay });

  // Phase 2/3: deleting a function cleans up its decoupled checks, Undo restores them, and About dialog opens at top
  await fbq(page, '[data-act="about"]').first().click();
  await page.waitForTimeout(120);
  const aboutTop = await el(page, (b) => {
    const dlg = b._$.modal.querySelector('.dlg.about');
    const top = dlg ? dlg.scrollTop : -1;
    b._closeModal();
    return top;
  });
  check('0.13.3 opening tall About dialog keeps scroll at top (preventScroll on initial button focus)', aboutTop === 0, aboutTop);

  const delUndoChecks = await el(page, async (b) => {
    const prevMode = b._fbMode;
    b._fbMode = 'full';
    try {
      const label = b._data.ui.current;
      await b._deleteFnDialog(label, false);
      await b._deleteGo();
      await b._flushSave();
      await b._saveChain;
      const afterDel = (b._data.checks || {})[label] || [];
      await b._undo();
      await b._flushSave();
      await b._saveChain;
      const restoredLabel = b._data.ui.current;
      const afterUndo = b._checksOf(restoredLabel);
      return { afterDelLen: afterDel.length, afterUndoLen: afterUndo.length, id: afterUndo[0] && afterUndo[0].id };
    } finally {
      b._fbMode = prevMode;
    }
  });
  check('0.13.3 deleting a function removes its decoupled checks and Undo restores them',
    delUndoChecks.afterDelLen === 0 && delUndoChecks.afterUndoLen === 1 && delUndoChecks.id === 'sep1', delUndoChecks);

  const stOf0 = (pg, id) => pg.evaluate((k) => { const x = document.querySelector('home-assistant').hass.states[k]; return x ? x.state : null; }, id);
  // 0.14.0: per-item restore choices for items added since the saved version (turn off / leave on & unlabel / delete)
  const garageNow = await el(page, (b) => b._data.ui.current);
  const baseSnap = await el(page, (b, l) => b._verSnapshot(l), garageNow);
  const baseVer = await ws(page, { type: 'functions_board/version_save', label: garageNow, name: 'Before per-item additions', desc: '', snapshot: baseSnap });
  const A_OFF = 'automation.fb_peritem_off', A_LEAVE = 'automation.fb_peritem_leave', A_DEL = 'automation.fb_peritem_del', S_LEAVE = 'script.fb_peritem_leave';
  await addPiece(page, fake, A_OFF, { alias: 'Added: turn off', triggers: [{ trigger: 'time', at: '01:00:00' }], conditions: [], actions: [] }, [garageNow]);
  await addPiece(page, fake, A_LEAVE, { alias: 'Added: leave on', triggers: [{ trigger: 'time', at: '02:00:00' }], conditions: [], actions: [] }, [garageNow]);
  await addPiece(page, fake, A_DEL, { alias: 'Added: delete me', triggers: [{ trigger: 'time', at: '03:00:00' }], conditions: [], actions: [] }, [garageNow]);
  await addPiece(page, fake, S_LEAVE, { alias: 'Added script: leave', sequence: [] }, [garageNow]);
  // 0.16.2: a script and a helper set up in YAML, added since: Delete leaves them, saying why
  const S_YAML = 'script.fb_peritem_yaml', H_YAML = 'input_boolean.fb_peritem_yaml';
  for (const [id, name] of [[S_YAML, 'Added YAML script'], [H_YAML, 'Added YAML toggle']]) {
    const [dom, oid] = id.split('.');
    fake.entities.set(id, { entity_id: id, id: 'fbid' + oid + dom, platform: dom, unique_id: oid, labels: [garageNow], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: name, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
    await fake.setState(id, 'off', { friendly_name: name });
  }
  fake.scriptByEntity = { [S_YAML]: { alias: 'Added YAML script', sequence: [] } };
  await el(page, (b) => { b._fbMode = 'full'; b._store.changed('reg'); b._store.changed('cfg:'); });
  await fake.idle(400);
  await el(page, (b, id) => b._verRestore(id), baseVer.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  // (0.36.11) the dialog is there before what was added since has been read: its selectors come with that
  await until(() => el(page, (b, k) => !!b._$.modal.querySelector(`select.vextra[data-k="${k}"]`) || null, A_OFF), 15000).catch(() => null);
  const optCheck = await el(page, (b, [aOff, aLeave, aDel, sLeave]) => {
    const vals = (k) => { const s = b._$.modal.querySelector(`select.vextra[data-k="${k}"]`); return s ? [...s.options].map((o) => o.value) : null; };
    return { aOff: vals(aOff), aLeave: vals(aLeave), aDel: vals(aDel), sLeave: vals(sLeave) };
  }, [A_OFF, A_LEAVE, A_DEL, S_LEAVE]);
  check('0.14.0 version restore offers per-item selectors with off/leave/delete for automations and leave/delete for scripts',
    JSON.stringify(optCheck.aOff) === '["off","leave","delete"]'
    && JSON.stringify(optCheck.aLeave) === '["off","leave","delete"]'
    && JSON.stringify(optCheck.aDel) === '["off","leave","delete"]'
    && JSON.stringify(optCheck.sLeave) === '["leave","delete"]', optCheck);
  await fbq(page, `.modal select.vextra[data-k="${A_OFF}"]`).selectOption('off');
  await fbq(page, `.modal select.vextra[data-k="${A_LEAVE}"]`).selectOption('leave');
  await fbq(page, `.modal select.vextra[data-k="${A_DEL}"]`).selectOption('delete');
  await fbq(page, `.modal select.vextra[data-k="${S_LEAVE}"]`).selectOption('leave');
  await fbq(page, `.modal select.vextra[data-k="${S_YAML}"]`).selectOption('delete');
  await fbq(page, `.modal select.vextra[data-k="${H_YAML}"]`).selectOption('delete');
  await el(page, (b) => { const t = b._toast.bind(b); window.__fbToasts = []; b._toast = (x, a) => { window.__fbToasts.push(x); return t(x, a); }; });
  // 0.16.2: deleting needs a way back: without a version of what's there now it's refused, saying why
  await fbq(page, '.modal input[name="vbackup"]').uncheck();
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(async () => /can only be undone/.test(await el(page, (b) => (b._$.modal.querySelector('.aval') || {}).textContent || '')) || null, 5000).catch(() => null);
  check('0.16.2 version restore: deleting without saving what\'s there now first is refused, saying why', (await stOf0(page, A_DEL)) === 'on' && /tick the box to save one first/.test(await el(page, (b) => (b._$.modal.querySelector('.aval') || {}).textContent || '')));
  // (with the guard broken the first Go went ahead: there's no dialog left to go on with)
  if (await fbq(page, '.modal .vrdlg').count()) {
    await fbq(page, '.modal input[name="vbackup"]').check({ timeout: 5000 });
    await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 });
  }
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000);
  await fake.idle(500);
  const restoredToast = (await page.evaluate(() => window.__fbToasts || [])).join(' | ');
  const stOf = (id) => page.evaluate((k) => { const s = document.querySelector('home-assistant').hass.states[k]; return s ? s.state : null; }, id);
  const perRes = {
    offState: await stOf(A_OFF),
    leaveState: await stOf(A_LEAVE),
    leaveLabeled: await hasLabel(page, A_LEAVE, garageNow),
    delState: await stOf(A_DEL),
    scriptState: await stOf(S_LEAVE),
    scriptLabeled: await hasLabel(page, S_LEAVE, garageNow),
  };
  check('0.14.0 version restore applies per-item choices: off turns off, leave removes from function while leaving on, delete deletes',
    perRes.offState === 'off'
    && perRes.leaveState === 'on' && !perRes.leaveLabeled
    && perRes.delState === null
    && perRes.scriptState !== null && !perRes.scriptLabeled, perRes);
  check('0.16.2 version restore: Delete on a script or helper set up in YAML leaves it as it is, and says so',
    (await stOf(S_YAML)) !== null && (await stOf(H_YAML)) !== null && /Added YAML script is set up in YAML[^;]*left as it is/.test(restoredToast) && /Added YAML toggle is set up in YAML[^;]*left as it is/.test(restoredToast), restoredToast);

  check('0.13.2 audit fixes: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.17.0 Recipes gallery: Template Studio\'s goals and the automation recipes; the studio saves through HA\'s flow and reopens its helper', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="recipes"]').click();
  await fbq(page, '.menu [data-act="rcp-gallery"]').click();
  await fbq(page, '.modal .rcpdlg').waitFor({ timeout: 8000 });
  const totalCards = await fbq(page, '.modal .rcpcard').count();
  await fbq(page, '.modal [data-act="rcp-cat"][data-v="template"]').click();
  const tplCards = await fbq(page, '.modal .rcpcard').count();
  check('0.17.0 Recipes gallery: the studio\'s 14 goals, the notification builder and 2 automations', totalCards === 17 && tplCards === 14, { totalCards, tplCards });
  // a goal card opens the studio on that goal
  await fbq(page, '.modal .rcpcard[data-kind="yesno"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  check('0.17.0 a goal card opens the studio on its goal; in Organize only, Save is off', (await el(page, (b) => b._tsw.goal)) === 'yesno' && (await fbq(page, '.twdlg [data-act="tw-save"]').isDisabled()));
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  fake.store.mode = 'full';
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._fbMode === 'full' || null), 5000);
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await fbq(page, '.twdlg [data-act="tw-state"][data-st="on"]').click();
  await fbq(page, '.twdlg [data-act="tw-missing"][data-m="unavailable"]').click();
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Garage anything open');
  const made = await el(page, (b) => b._twMade());
  check('0.17.0 the studio writes the blocks\' template as it\'s answered (any of them open, unavailable when it can\'t be told)',
    made.state === "{{ expand(['cover.garage_door']) | selectattr('state', 'eq', 'open') | list | count > 0 }}" && /has_value|selectattr\('state', 'in'/.test(made.availability), made);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const createdId = 'binary_sensor.garage_anything_open';
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, createdId), 15000);
  const saved = await el(page, (b, [l, k]) => (b._data.layouts[l].builders || {})[k], [garage, createdId]);
  // given up as the studio closes, which can land a moment after the helper shows on a busy machine: a leak never clears
  await until(() => Object.keys(fake._tplFlows || {}).length === 0 || null, 5000);
  check('0.17.0 the preview\'s template helper flow is given up once it saves (none left open)', Object.keys(fake._tplFlows || {}).length === 0, Object.keys(fake._tplFlows || {}));
  check('0.17.0 saved through the template helper flow (availability in its section), into the function, its spec kept',
    !!saved && saved.kind === 'blocks' && fake.sources[createdId].templates.availability === made.availability, { saved, src: fake.sources[createdId] });
  // Edit reopens it in the studio, read back from Home Assistant's parse of its templates
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k)), createdId);
  await until(() => el(page, (b) => (b._tsw && b._tsw.key && b._tsw) || null), 8000);
  const back = await el(page, (b) => ({ key: b._tsw.key, entryId: b._tsw.entryId, spec: b._tsw.spec, save: b._$.page.querySelector('[data-act="tw-save"]').textContent }));
  check('0.17.0 Edit reopens the helper in the studio, as the same spec, to update it', back.key === createdId && !!back.entryId && back.spec.combine === 'any' && back.spec.missing === 'unavailable' && /Update/.test(back.save), back);
  // (0.36.12) its settings changed in Home Assistant's own dialog while the studio is open: Update saves nothing over them
  const tplEntry = fake.helperEntries.find((e) => e.entry_id === back.entryId);
  const wasState = tplEntry.options.state;
  tplEntry.options.device_class = 'door';
  page.allowFail = [/./];
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => (!b._tsw || (!b._tsw.busy && b._tsw.err)) || null), 10000);
  const stale = await el(page, (b) => ({ err: (b._tsw && b._tsw.err) || '', open: !!b._tsw && !b._$.page.hidden }));
  check('0.36.12 Template Studio: a helper whose settings changed elsewhere since it was opened isn\'t saved over, and the studio says so',
    stale.open && /changed somewhere else since this opened/.test(stale.err) && tplEntry.options.device_class === 'door' && tplEntry.options.state === wasState, stale);
  page.allowFail = null;
  if (stale.open) await el(page, (b) => { if (b._page) b._pageToBoard(); });
  // opened again, it is built on what's there now, and Update saves
  await el(page, (b, k) => { b._tsw = null; return b._openItem(b._model.nodes.get(k)); }, createdId);
  await until(() => el(page, (b) => (b._tsw && b._tsw.key && b._tsw.on) || null), 8000);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  check('0.36.12 ... opened again on what is there now, Update saves, the change made elsewhere kept', (await el(page, (b) => !b._tsw)) && tplEntry.options.device_class === 'door' && tplEntry.options.state === wasState, tplEntry.options);
  // edited by hand: Edit opens Home Assistant's own editor, not the studio
  fake.sources[createdId].templates.state = require('../tpl/corpus.json').hand_garage;
  fake.sources[createdId].rule.state = require('../tpl/corpus.json').hand_garage;
  await el(page, (b, k) => { b._tsw = null; return b._openItem(b._model.nodes.get(k)); }, createdId);
  await page.waitForTimeout(800);
  check('0.17.0 edited by hand, it isn\'t opened in the studio (its own editor instead)', (await el(page, (b) => !b._tsw)) === true);

  // the automation recipe still makes an automation
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="recipes"]').click();
  await fbq(page, '.menu [data-act="ar-new"][data-kind="auto_motion_light"]').click();
  await fbq(page, '.modal .ardlg').waitFor({ timeout: 8000 });
  await fbq(page, '.modal input[name="arname"]').fill('Garage motion light');
  await fbq(page, '.modal input[name="ar_sens"]').first().check();
  await fbq(page, '.modal input[name="ar_lights"]').first().check();
  await fbq(page, '.modal [data-act="ar-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const madeAuto = await until(() => el(page, (b, l) => Object.keys(b._data.layouts[l].builders || {}).find((k) => k.startsWith('automation.')) || null, garage), 10000);
  check('0.15.0 Automation Recipe creates standard HA automation and records builder spec', !!madeAuto, madeAuto);
  await ctx.close();
});

test('0.16.0 Board Intelligence: Never-Fired Automations, Impact Inspector, Plain-English Version Diffs, and Share YAML Export', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  fake.store.mode = 'full';
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._fbMode === 'full' || null), 5000);
  const garage = await openFn(page, /garage/i);

  // 1. Never-Fired / Quiet Automations: set one automation never-triggered and verify quiet chip + Problems drawer section
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await fake.age(autoKey, 120);
  await fake.setState(autoKey, 'on', { last_triggered: null });
  await el(page, (b) => b._open(b._data.ui.current, true));
  await fbq(page, '.pqchip').waitFor({ timeout: 8000 });
  const qChip = await fbq(page, '.pqchip').innerText();
  const hasRedBadge = await fbq(page, '.pchip.p-error').count();
  await fbq(page, '.pqchip').click();
  await fbq(page, '.drawer .pquiet .pqrow').first().waitFor({ timeout: 5000 });
  const qRows30 = await fbq(page, '.drawer .pquiet .pqrow').count();
  await fbq(page, '.drawer .pquiet [data-act="pquiet-days"][data-v="0"]').click();
  const qRowsNever = await fbq(page, '.drawer .pquiet .pqrow').count();
  check('0.16.0 Quiet automations chip & drawer section work and stay separate from red error badge',
    /quiet/i.test(qChip) && hasRedBadge === 0 && qRows30 >= 1 && qRowsNever >= 1,
    { qChip, hasRedBadge, qRows30, qRowsNever });
  await el(page, (b) => b._closeDrawer());

  // 2. Impact / "Where is this used?" Inspector from box nodebar
  await el(page, (b) => b._select('cover.garage_door'));
  await barAct(page, 'impact');
  await fbq(page, '.drawer .impact .imp-row').first().waitFor({ timeout: 8000 });
  const impText = await fbq(page, '.drawer .impact').innerText();
  check('0.16.0 Impact Inspector lists functions and automations referencing cover.garage_door with roles',
    /Where is/i.test(await fbq(page, '.drawer .dtitle').innerText()) && /Garage/i.test(impText) && /trigger|action|condition/i.test(impText),
    impText.slice(0, 220));
  await el(page, (b) => b._closeDrawer());

  // 3. Plain-English Version Diffs: save version v1, modify automation delay/mode, open Compare & Restore dialogs
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Baseline v1');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-compare"]').first().waitFor({ timeout: 8000 });
  // Mutate the live automation config in fake HA
  const liveCfg = await el(page, (b, k) => b._fetchConfig(k), autoKey);
  const edited = JSON.parse(JSON.stringify(liveCfg));
  edited.mode = edited.mode === 'restart' ? 'single' : 'restart';
  edited.actions = (edited.actions || edited.action || []).concat([{ delay: '00:15:00' }]);
  fake.autoByEntity[autoKey] = edited;
  await el(page, (b) => b._store.changed('cfg:'));
  await fbq(page, '.drawer [data-act="ver-compare"]').first().click();
  await fbq(page, '.modal .vcdlg .vdiff-item').first().waitFor({ timeout: 8000 });
  const cmpText = await fbq(page, '.modal .vcdlg').innerText();
  check('0.16.0 Plain-English Version Diffs show human-readable mode & action changes in Compare dialog',
    /Run mode changed/i.test(cmpText) && /wait 15 min/i.test(cmpText),
    cmpText.slice(0, 260));
  // 0.16.2: it reads from the version to now, so what was added since shows as added, and the mode as it went
  const wasMode = liveCfg.mode || 'single';
  check('0.16.2 Compare says what changed since the version: the wait added since is "Added", the mode from what it was to what it is',
    /Added action:[^\n]*wait 15 min/i.test(cmpText) && !/Removed action/i.test(cmpText) && new RegExp(`Run mode changed from ${wasMode} to ${edited.mode}`, 'i').test(cmpText),
    cmpText.slice(0, 300));
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await el(page, (b) => b._closeDrawer());

  check('0.16.0 Board Intelligence: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.1 Turn off on a quiet automation can be undone: it turns it back on', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const key = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await fake.age(key, 120);
  await fake.setState(key, 'on', { last_triggered: null });
  await el(page, (b) => b._open(b._data.ui.current, true));
  await fbq(page, '.pqchip').waitFor({ timeout: 8000 });
  await fbq(page, '.pqchip').click();
  await fbq(page, `.drawer .pquiet [data-act="pquiet-off"][data-key="${key}"]`).click();
  await until(() => fake.calls.some((c) => c.kind === 'svc' && c.domain === 'automation' && c.service === 'turn_off') || null, 5000);
  const top = await stepNamed(page, /^Turn off /);
  check('0.22.2 a quiet automation\'s Turn off is an undo step (checked first, in the toolbar\'s Undo too)', /^Turn off /.test(top || ''), top);
  await holds(page, key, 'off');
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click({ timeout: 10000 }).catch(() => {});
  const on = await until(() => fake.calls.find((c) => c.kind === 'svc' && c.domain === 'automation' && c.service === 'turn_on') || null, 10000).catch(() => null);
  check('0.16.1 Turn off on a quiet automation: its message has Undo, which turns that automation back on', !!on && [].concat(on.target.entity_id).join() === key, on);  // (0.22.0: the recorder names them as a list)
  check('0.16.1 quiet Undo: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 the automation recipes ask what fits: states that mean "left" for the picked entity, motion and light sensors only', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  const open = async (kind) => { await el(page, (b, k) => b._arNew(k), kind); await fbq(page, '.modal .ardlg').waitFor({ timeout: 5000 }); };
  const opts = (name) => el(page, (b, n) => [...b._$.modal.querySelectorAll(`[name="${n}"] option, input[name="${n}"]`)].map((o) => o.value), name);
  await open('auto_left_open');
  const pick = async (id) => { await fbq(page, '.modal select[name="ar_ent"]').selectOption(id, { timeout: 5000 }); await page.waitForTimeout(150); };
  check('0.16.2 left open: nothing to pick a state for until an entity is picked', await el(page, (b) => b._$.modal.querySelector('select[name="ar_state"]').disabled));
  await pick('lock.front_door');
  const lockSt = await opts('ar_state');
  await pick('cover.garage_door');
  const coverSt = await opts('ar_state'), coverPicked = await el(page, (b) => b._$.modal.querySelector('select[name="ar_state"]').value);
  check('0.16.2 left open: a lock is watched for unlocked, a cover for open, and the state follows the entity picked', lockSt[0] === 'unlocked' && coverSt.join() === 'open,closed' && coverPicked === 'open', [lockSt, coverSt, coverPicked]);
  const conds = await opts('ar_cond');
  check('0.16.2 left open: "only while this is on" offers things that are on or off, not people', !conds.some((k) => k.startsWith('person.')) && conds.includes('input_boolean.vacation_mode'), conds);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await open('auto_motion_light');
  const sens = await opts('ar_sens'), lux = (await opts('ar_lux')).filter(Boolean);
  check('0.16.2 motion light: only motion, occupancy and presence sensors are offered (no leak, mailbox, jam or battery sensors)',
    sens.includes('binary_sensor.hall_hall_multisensor_motion_detection') && sens.includes('binary_sensor.workshop_workshop_climate_occupancy')
    && !sens.some((k) => /floor_wet|mailbox|jammed|battery|tamper/.test(k)) && !sens.some((k) => !k.startsWith('binary_sensor.')), sens);
  check('0.16.2 motion light: the light-level choices are light sensors (a multisensor\'s illuminance in %), not every sensor', lux.join() === 'sensor.hall_hall_multisensor_illuminance', lux);
  check('0.16.2 recipes ask what fits: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});


test('0.16.2 Diagnostics as YAML: the function\'s automations, scripts and helpers (YAML ones from their state), nothing else', async ({ browser, fake }) => {
  const fs = require('fs');
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '[data-act="about"]').first().click({ timeout: 5000 });
  await fbq(page, '.modal [data-act="diag"]').click({ timeout: 5000 });
  await fbq(page, '.modal .dlg.diag').waitFor({ timeout: 8000 });
  await fbq(page, '.modal input[name="dyaml"]').check({ timeout: 5000 });
  check('0.16.2 Diagnostics: YAML hides what only the JSON file holds, and says so', await el(page, (b) => [...b._$.modal.querySelectorAll('.dincl')].every((x) => x.hidden) && !b._$.modal.querySelector('.dyamlnote').hidden));
  await fbq(page, '.modal input[name="dreal"]').check({ timeout: 5000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), fbq(page, '.modal [data-act="diag-go"]').click({ timeout: 5000 })]);
  const y = fs.readFileSync(await dl.path(), 'utf8');
  check('0.16.2 Diagnostics: a .yaml file', /\.yaml$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  check('0.16.2 Diagnostics YAML: the garage\'s three automations and its script',
    (y.match(/^ {2}- id: /gm) || []).length === 3 && /alias: "Garage: left open"/.test(y) && /^script:\n {2}close_garage:/m.test(y), y.slice(0, 400));
  check('0.16.2 Diagnostics YAML: its helpers set up in YAML, read back from their state, icons as they are',
    /^input_boolean:\n {2}garage_auto_close:\n {4}name: Garage auto-close\n {4}icon: mdi:garage-lock$/m.test(y) && /^timer:\n {2}garage_open:\n {4}name: Garage open timer\n {4}duration: "0:15:00"$/m.test(y), y.match(/^(input_boolean|timer):[\s\S]{0,90}/gm));
  check('0.16.2 Diagnostics YAML: none of the JSON file\'s parts', !/board_errors|layouts|"about"/.test(y) && /^# Function: Garage$/m.test(y), y.split('\n').slice(0, 4));
  check('0.16.2 Diagnostics as YAML: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 the sandbox closed while it still reads leaves no mark on the board; opened again, the new one is the one that opens', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // what the sandbox reads (its devices' triggers) answers when the test says, as on a slow home
  await el(page, (b) => { const o = b._devTrigs.bind(b); window.__fbHold = []; window.__fbDevTrigs = b._devTrigs; b._devTrigs = (ids) => new Promise((r) => window.__fbHold.push(r)).then(() => o(ids)); });
  await el(page, (b) => { b._openSandbox(); });
  await until(() => page.evaluate(() => window.__fbHold.length === 1 || null), 8000);
  await el(page, (b) => b._closeDrawer());
  await page.evaluate(() => window.__fbHold.shift()());
  await page.waitForTimeout(500);
  const left = await el(page, (b) => ({ cls: b._$.board.classList.contains('sbx'), pill: !b._$.sbxpill.hidden, sbx: !!b._sbx }));
  check('0.16.2 the sandbox closed while it still reads: no sandbox mark is left on the board', !left.cls && !left.pill && !left.sbx, left);
  // opened, closed and opened again while the first still reads; the second answers first
  await el(page, (b) => { b._openSandbox(); });
  await until(() => page.evaluate(() => window.__fbHold.length === 1 || null), 8000);
  await el(page, (b) => { b._closeDrawer(); b._openSandbox(); });
  await until(() => page.evaluate(() => window.__fbHold.length === 2 || null), 8000);
  await page.evaluate(() => window.__fbHold.pop()());
  await until(() => el(page, (b) => (b._sbxOn() ? true : null)), 8000);
  await el(page, (b) => { window.__fbSecond = b._sbx; });
  await page.evaluate(() => window.__fbHold.shift()());
  await page.waitForTimeout(500);
  const now = await el(page, (b) => ({ same: b._sbx === window.__fbSecond, on: b._sbxOn(), pill: !b._$.sbxpill.hidden }));
  check('0.16.2 ... opened again while the first still reads: the second is the sandbox that opens, and it stays', now.same && now.on && now.pill, now);
  await el(page, (b) => { b._devTrigs = window.__fbDevTrigs; b._closeDrawer(); });
  check('0.16.2 the sandbox closed while it reads: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 Where used lists what uses an item through its area, floor, label or device, and says through what', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const DOOR = 'cover.garage_door', DEV = (fake.entities.get(DOOR) || {}).device_id;
  // three automations outside the function that never name the door: one closes every cover in an area, one turns off
  // what has a label, one closes its device's cover; and one on another device that it doesn't reach
  fake.answers = { extract_from_target: (m) => {
    const t = m.target || {};
    const ents = (t.area_id || []).includes('fb_workshop') ? [DOOR, 'light.bed_light'] : (t.label_id || []).includes('fb_night') ? [DOOR] : [];
    return { referenced_entities: ents, referenced_devices: [], referenced_areas: [], missing_devices: [], missing_areas: [], missing_floors: [], missing_labels: [] };
  } };
  await addPiece(page, fake, 'automation.fb_close_workshop', { alias: 'Close the workshop', triggers: [{ trigger: 'time', at: '22:00:00' }], conditions: [], actions: [{ action: 'cover.close_cover', target: { area_id: 'fb_workshop' } }] });
  await addPiece(page, fake, 'automation.fb_night_off', { alias: 'Night: everything off', triggers: [{ trigger: 'time', at: '23:00:00' }], conditions: [], actions: [{ action: 'homeassistant.turn_off', target: { label_id: 'fb_night' } }] });
  await addPiece(page, fake, 'automation.fb_close_device', { alias: 'Close by the device', triggers: [{ trigger: 'time', at: '23:30:00' }], conditions: [], actions: [{ action: 'cover.close_cover', target: { device_id: DEV } }] });
  await addPiece(page, fake, 'automation.fb_lights_in_workshop', { alias: 'Workshop lights off', triggers: [{ trigger: 'time', at: '23:45:00' }], conditions: [], actions: [{ action: 'light.turn_off', target: { area_id: 'fb_workshop' } }] });
  await el(page, (b) => b._store.changed('cfg:'));
  await until(() => el(page, (b) => ['automation.fb_close_workshop', 'automation.fb_night_off', 'automation.fb_close_device', 'automation.fb_lights_in_workshop'].every((k) => b._hass.states[k]) || null), 8000);
  await el(page, (b, k) => b._openImpact(k), DOOR);
  await fbq(page, '.drawer .impact .imp-row').first().waitFor({ timeout: 8000 });
  const rows = await el(page, (b) => [...b.shadowRoot.querySelectorAll('.drawer .impact .imp-row')].map((r) => r.innerText.replace(/\s+/g, ' ')));
  const row = (name) => rows.find((r) => r.includes(name)) || '';
  check('0.16.2 Where used: an automation acting on the area the door is in is listed, through that area',
    /action/.test(row('Close the workshop')) && /through the fb_workshop area/.test(row('Close the workshop')), rows);
  check('0.16.2 Where used: ... and one through a label, and one through its device', /through the fb_night label/.test(row('Night: everything off')) && /through its device, Garage Door/.test(row('Close by the device')), rows);
  check('0.16.2 Where used: ... but not one whose area target can\'t reach a cover (light.turn_off)', !row('Workshop lights off'), rows);
  // deleting the function: the door stays, used by what reaches it through its area, label or device
  const why = await el(page, async (b, d) => {
    const mine = [...b._model.nodes.keys()].filter((k) => !k.startsWith('device:'));
    // (0.27.0: through the uses engine, as deleting reads it)
    const read = await b._impactRead(), imp = b._impactFor(read, [d], new Set(mine));
    return { who: imp.keep.filter((u) => u.kind === 'logic').map((u) => u.who).sort(), why: b._sharedWhy({ id: d }, b._data.ui.current, mine, imp) };
  }, DOOR);
  check('0.16.2 deleting a function: what uses an item through its area, label or device counts, and it stays (not the light-only one)',
    JSON.stringify(why.who) === '["automation.fb_close_device","automation.fb_close_workshop","automation.fb_night_off"]' && /Close/.test(why.why || ''), why);
  fake.answers = null;
  await el(page, (b) => b._closeDrawer());
  check('0.16.2 Where used through areas: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 a recipe tried in the sandbox never stands in for an automation of the same name; a saved one is found by its id, never its name', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  // an automation already called "Motion light", in the function
  await addPiece(page, fake, 'automation.motion_light', { alias: 'Motion light', triggers: [{ trigger: 'time', at: '05:00:00' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.motion_light')) || null), 8000);
  await el(page, (b) => b._arNew('auto_motion_light'));
  await fbq(page, '.modal .ardlg input[name="ar_sens"]').first().check();
  await fbq(page, '.modal .ardlg input[name="ar_lights"]').first().check();
  await fbq(page, '.modal [data-act="ar-try"]').click();
  await until(() => el(page, (b) => (b._sbxOn() ? true : null)), 10000);
  const items = await el(page, (b) => b._sbx.opts.items.filter((x) => x.id.startsWith('automation.motion_light')).map((x) => ({ id: x.id, alias: x.cfg && x.cfg.alias, recipe: !!(x.cfg && x.cfg.actions && x.cfg.actions[0] && x.cfg.actions[0].variables && x.cfg.actions[0].variables.fb_mine) })));
  const mine = items.find((x) => x.id === 'automation.motion_light'), tried = items.find((x) => x.id !== 'automation.motion_light');
  check('0.16.2 a recipe tried under a name that\'s taken runs beside that automation in the sandbox, not in its place',
    items.length === 2 && mine && !mine.recipe && tried && tried.recipe && tried.id === 'automation.motion_light_2', items);
  await el(page, (b) => b._closeDrawer());
  // the automation a recipe saved, known to the registry by its id before Home Assistant has its state
  fake.entities.set('automation.fb_recipe_saved', { entity_id: 'automation.fb_recipe_saved', id: 'fbidrcp', platform: 'automation', unique_id: 'fb-rcp-oid', labels: [], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Motion light', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  const found = await el(page, async (b) => {
    const p = b._clock.pause;
    b._clock.pause = () => Promise.resolve();
    try { return [await b._arFind('fb-rcp-oid'), await b._arFind('fb-rcp-nothing')]; } finally { b._clock.pause = p; }
  });
  check('0.16.2 a saved recipe is found by its id (the registry, before its state), and nothing is found for an id no automation has',
    found[0] === 'automation.fb_recipe_saved' && found[1] === null, found);
  check('0.16.2 recipes and names: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.2 a rebuild asked for just before the person goes to another function never brings the first one back', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const other = await el(page, (b, g) => b._data.functions.find((l) => l !== g), garage);
  // a box's problems changed: the board asks to build the function again in a moment; the person goes elsewhere first
  await el(page, (b, o) => { b._model.probSig = 'changed'; b._refreshStates(); b._open(o); }, other);
  await page.waitForTimeout(1500);
  const at = await el(page, (b) => ({ cur: b._data.ui.current, model: b._model && b._model.label, menu: (b._$.title.querySelector('[data-act="fn-menu"]') || {}).dataset }));
  check('0.16.2 the function the person went to stays open, and its title\'s menu is for it', at.cur === other && at.model === other && at.menu && at.menu.label === other, { other, at });
  check('0.16.2 rebuilds and moving on: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.17.0 Template Studio: any template explained, as Home Assistant's own Jinja reads it (the fake answers its
// parses as Home Assistant made them for tests/tpl/corpus.json; it renders no template, so the values here are
// the real Home Assistant's to show: tests/e2e)
test('0.17.0 Explain a template: pasted or from a box, step by step as Home Assistant reads it, with its traps and their fixes', async ({ browser, fake }) => {
  const C = require('../tpl/corpus.json');
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await el(page, (b) => b._txOpen({}));
  await fbq(page, '.modal .txdlg').waitFor({ timeout: 5000 });
  check('0.17.0 Explain: opened empty, it asks for a template (and reads nothing yet)', /Paste a template/.test(await fbq(page, '.modal .txright').innerText()));
  await fbq(page, '.modal textarea[name="txtpl"]').fill(C.count_on);
  await until(() => el(page, (b) => (b._tx && b._tx.ex && b._tx.ex.ok) || null), 8000);
  const view = await el(page, (b) => ({ sum: (b._$.modal.querySelector('.txsum') || {}).textContent, steps: [...b._$.modal.querySelectorAll('.txstep .txtext')].map((x) => x.textContent), marks: b._$.modal.querySelectorAll('.txstep .txmark').length }));
  check('0.17.0 Explain: pasted, it says what the template gives, and every step in Home Assistant\'s reading of it',
    view.sum === 'Writes text made of 4 parts.' && view.steps.includes('then keeping each one that has the state “on”') && view.steps.includes('Writes n (set above)') && view.marks >= 6, view);
  // a trap, and its fix: the template changes where the trap is, and it's read again
  await fbq(page, '.modal textarea[name="txtpl"]').fill(C.trap_not_a_list);
  await until(() => el(page, (b) => (b._tx && b._tx.traps.some((t) => t.id === 'not_a_list')) || null), 8000);
  const trap = await fbq(page, '.modal .txtrap.error').first().innerText();
  await fbq(page, '.modal .txtrap.error [data-act="tx-fix"]').first().click();
  const fixed = await fbq(page, '.modal textarea[name="txtpl"]').inputValue();
  await until(() => el(page, (b, f) => (b._tx && b._tx.parsed && b._tx.parsed.source === f) || null, fixed), 8000);
  const after = await el(page, (b) => b._tx.traps.map((t) => t.id));
  check('0.17.0 Explain: a trap says what happens, and its fix changes only that part of the template',
    /needs a list/.test(trap) && fixed === C.fixed_not_a_list && !after.includes('not_a_list'), { trap, fixed, after });
  // from a box: an automation's templates, one tab each, named by where they are
  await addPiece(page, fake, 'automation.fb_tpl_auto', { alias: 'Template auto', triggers: [{ trigger: 'template', value_template: C.compare_chain }], conditions: [],
    actions: [{ action: 'persistent_notification.create', data: { message: C.home_filter_status } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_tpl_auto')) || null), 8000);
  await el(page, (b) => b._closeModal());
  // (under jitter the box's config can come late: ask again until the dialog is up, as a person would click again)
  await until(() => el(page, (b) => { if (b._$.modal.querySelectorAll('.txdlg .txsrc [data-act="tx-src"]').length === 2) return true; if (!b._$.modal.querySelector('.txdlg')) b._txFromBox('automation.fb_tpl_auto'); return null; }), 20000, 1000);
  const tabs = await el(page, (b) => [...b._$.modal.querySelectorAll('.txsrc [data-act="tx-src"]')].map((x) => x.textContent));
  check('0.17.0 Explain on a box: each of an automation\'s templates is a tab, named by where it is', JSON.stringify(tabs) === JSON.stringify(['Trigger 1 › value_template', 'Action 1 › data › message']), tabs);
  // (looked at in the same turn as the click, before Home Assistant could answer for the new tab)
  const stale = await el(page, (b) => { b._$.modal.querySelector('[data-act="tx-src"][data-v="1"]').click(); const tx = b._tx; return !!(tx && tx.ex && tx.parsed && tx.parsed.source !== tx.text); });
  check('0.20.1 Explain on a box: the tab picked never shows the other tab\'s explanation while it\'s read', !stale);
  await until(() => el(page, (b) => (b._tx && b._tx.idx === 1 && b._tx.ex && b._tx.ex.ok) || null), 15000);
  const sum = await fbq(page, '.modal .txsum').innerText();
  check('0.17.0 Explain on a box: the other tab explains that template', /Writes text made of/.test(sum), sum);
  check('0.17.0 Explain: nothing asked that Home Assistant\'s parse of the corpus doesn\'t answer, and no errors', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.18.0 layout: one toolbar row (Add, Undo, Redo, Layout, the inspect tools, Pause), Tools in the list, the mode shown, the Key closed and left out of the fit, a narrow board', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await page.setViewportSize({ width: 1400, height: 900 });
  // before any function is open: the studio and Explain are in the list's Tools
  await el(page, (b) => { b._data.ui.current = null; b._renderList(); });
  const tools = (await fbq(page, '.lnav').innerText()) + '\n' + (await fbq(page, '.lfoot').innerText());
  // (0.20.1: Explain a template moved into Template Studio, Replace entity / device joined in 0.20.0)
  // (0.37.0: the tools are the column's navigation, above the functions; Help and diagnostics stays at the foot)
  // (0.37.0, step 5: Import left the column: Home's "Sort them into functions" and a function's Add menu open it)
  check('0.18.0 Tools in the list: Template Studio, Replace entity / device, Help and diagnostics (Import has left it)', /Template Studio/.test(tools) && /Replace entity/.test(tools) && !/Explain a template/.test(tools) && !/Import/.test(tools) && /Help and diagnostics/.test(tools), tools);
  check('0.18.0 ... and the list\'s header has only New (0.37.0: the import is Sort into functions, among the pages above it)', (await fbq(page, '.lhead [data-act="import"]').count()) === 0 && (await fbq(page, '.lnav [data-act="import"]').count()) === 1 && (await fbq(page, '.lhead [data-act="newfn"]').count()) === 1);
  await fbq(page, '.lnav [data-act="tw-open"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  check('0.18.0 the studio opens with no function open, its helper going into none until one is chosen', (await el(page, (b) => b._tsw && b._tsw.fn)) === '');
  await el(page, (b) => b._leavePage());
  const garage = await openFn(page, /garage/i);
  await page.waitForTimeout(600);
  // the toolbar
  const acts = await fbq(page, '.tools').evaluate((t) => [...t.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => (b.dataset.act === 'lens' ? 'lens:' + b.dataset.v : b.dataset.act)));
  const bar = await fbq(page, '.bar').evaluate((b) => b.getBoundingClientRect().height);
  // (0.24.0: Tune joined, after Runs)
  check('0.18.0 the toolbar: Add, Undo, Redo, Layout, the lenses (0.37.0: Now, History, Sandbox, Versions), Tune, Pause, on one row at 1400 px',
    JSON.stringify(acts) === JSON.stringify(['add-menu', 'undo', 'redo', 'layout-menu', 'lens:now', 'lens:history', 'lens:sandbox', 'lens:versions', 'fn-tune', 'pause']) && bar < 64, { acts, bar });
  await fbq(page, '.tools [data-act="add-menu"]').click();
  const add = await fbq(page, '.menu').evaluate((m) => [...m.querySelectorAll('[data-act]')].map((b) => b.dataset.act));
  check('0.18.0 Add: automation, script, helper, template helper, what you have, a recipe', JSON.stringify(add) === JSON.stringify(['new-automation', 'new-script', 'new-helper', 'tw-open', 'add-existing', 'recipes']), add);
  await fbq(page, '.menu [data-act="new-helper"]').click();
  check('0.18.0 ... Helper… opens its own menu from the Add button', (await fbq(page, '.menu').count()) === 1 && (await el(page, (b) => b._menuAnchor && b._menuAnchor.dataset.act)) === 'add-menu');
  await page.keyboard.press('Escape');
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  const lay = await fbq(page, '.menu').evaluate((m) => [...m.querySelectorAll('[data-act]')].map((b) => b.dataset.act));
  // (0.24.0: then Show, what the board shows, moved out of the Key)
  check('0.18.0 Layout: frame, note, auto-arrange, which way it flows, arrows, then Show', JSON.stringify(lay) === JSON.stringify(['frame', 'note', 'arr-go', 'arr-dir', 'arr-dir', 'hl', 'show-tog', 'show-tog', 'show-tog', 'show-tog', 'show-tog', 'nr-tog']), lay);
  await page.keyboard.press('Escape');
  // the mode
  check('0.18.0 Organize only is shown beside the title', /Organize only/.test(await fbq(page, '.title .modechip').innerText()));
  await fbq(page, '.title [data-act="mode-info"]').click();
  await fbq(page, '.modal [data-act="mode-go"]').click();
  check('0.18.0 ... and leads to the integration\'s options, where Full manager is chosen', await page.evaluate(() => location.pathname) === '/config/integrations/integration/functions_board');
  await page.evaluate((l) => { history.pushState(null, '', '/functions/' + l); }, garage);
  // the Key: closed on a new board; open, the function is fitted beside it
  check('0.18.0 the Key starts closed', (await fbq(page, '.legend .lg').count()) === 0);
  await fbq(page, '[data-act="legend"]').click();
  await el(page, (b) => b._fit());
  await page.waitForTimeout(300);
  const under = await page.evaluate(() => {
    const r = document.querySelector('functions-board').shadowRoot, lg = r.querySelector('.legend').getBoundingClientRect();
    return [...r.querySelectorAll('.nodes .node')].filter((n) => { const b = n.getBoundingClientRect(); return b.left < lg.right && b.right > lg.left && b.top < lg.bottom && b.bottom > lg.top; }).length;
  });
  check('0.18.0 ... and with it open, Fit leaves the function beside it, no box under it', under === 0, under);
  await fbq(page, '[data-act="legend"]').click();
  // a narrow board: the list is a drawer that closes on a pick, the toolbar a bar along the bottom
  await page.setViewportSize({ width: 900, height: 800 });
  await page.waitForTimeout(800);
  await fbq(page, '.list [data-fn]').last().dispatchEvent('click');
  await page.waitForTimeout(500);
  const narrow = await page.evaluate(() => {
    const r = document.querySelector('functions-board').shadowRoot, t = r.querySelector('.tools').getBoundingClientRect(), bd = r.querySelector('.board').getBoundingClientRect();
    return { nolist: r.querySelector('.board').classList.contains('nolist'), bottom: Math.round(bd.bottom - t.bottom), h: Math.round(t.height) };
  });
  check('0.18.0 below 1000 px of board: picking a function closes the list, and the toolbar sits along the bottom on one row', narrow.nolist && narrow.bottom <= 1 && narrow.h < 60, narrow);
  await ctx.close();
});

test('0.18.1 phone: the bottom bar\'s menus open above it, and a panel ends above the bar instead of under it', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  const box = (sel) => page.evaluate((s) => { const e = document.querySelector('functions-board').shadowRoot.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; }, sel);
  for (const act of ['layout-menu', 'add-menu']) {
    await fbq(page, `.tools [data-act="${act}"]`).click();
    const [m, t, b] = [await box('.menu'), await box('.tools'), await box('.board')];
    check(`0.18.1 ${act}: its menu opens above the bottom bar, all of it on the board`, !!m && m.bottom <= t.top && m.top >= b.top && m.right <= b.right, { m, t, b });
    await page.keyboard.press('Escape');
  }
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="hl"]').click();
  check('0.18.1 ... and so does a menu it opens (Arrows…)', !!(await box('.menu')) && (await box('.menu')).bottom <= (await box('.tools')).top);
  await page.keyboard.press('Escape');
  // a phone's gesture bar makes the bar taller (its safe area): the board makes room for all of it
  await el(page, (b) => { b._$.tools.style.paddingBottom = '40px'; b._barRoom(); });
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer').waitFor({ timeout: 8000 });
  const [d, t] = [await box('.drawer'), await box('.tools')];
  check('0.18.1 a panel (History) ends above the bottom bar, however tall the phone makes it, so its last lines can be read', d.bottom <= t.top + 1, { d, t });
  await ctx.close();
});

test('0.18.2 Template Studio: a time offset typed as hours:minutes:seconds (16 hours), given as a time, a time of day or a count', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._twOpen({ goal: 'sun' }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  const tpl = () => el(page, (b) => b._twMade().state);
  const off = fbq(page, '.twdlg input[name="tw_off"]');
  check('0.18.2 the sun goal starts half an hour before sunset, shown as hours:minutes:seconds', (await off.inputValue()) === '0:30:00' && /- timedelta\(minutes=30\)/.test(await tpl()), await off.inputValue());
  await fbq(page, '.twdlg select[name="tw_off_dir"]').selectOption('after');
  await off.fill('16:00:00');
  check('0.18.2 ... 16:00:00 after sunset: sixteen hours, kept as typed', /\+ timedelta\(hours=16\)\)\.isoformat\(\)/.test(await tpl()) && (await off.inputValue()) === '16:00:00', await tpl());
  await off.fill('960');
  check('0.18.2 ... 960 (minutes alone) is the same sixteen hours (it used to be dropped past 720)', /\+ timedelta\(hours=16\)/.test(await tpl()) && (await el(page, (b) => b._tsw.spec.offset)) === 57600);
  await off.fill('16:xx');
  check('0.18.2 ... what can\'t be read says so, and the template keeps the last time that could', /isn't a time to move by/.test(await fbq(page, '.twdlg').innerText())
    && (await off.getAttribute('aria-invalid')) === 'true' && (await off.inputValue()) === '16:xx' && /timedelta\(hours=16\)/.test(await tpl()));
  await off.fill('1:30:15');
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="clock"]').click();
  check('0.18.2 ... given as a time of day (text)', /\+ timedelta\(hours=1, minutes=30, seconds=15\)\)\.strftime\('%H:%M'\)/.test(await tpl()) && (await el(page, (b) => b._twMade().type)) === 'text', await tpl());
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="count"]').click();
  check('0.18.2 ... or how long until it, a number with a unit and rounding', (await el(page, (b) => b._twMade().type)) === 'number' && /total_seconds\(\) \/ 60\)/.test(await tpl())
    && (await fbq(page, '.twdlg [data-act="tw-unit"]').count()) === 3 && (await fbq(page, '.twdlg select[name="tw_round"]').count()) === 1, await tpl());
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="time"]').click();
  check('0.18.2 ... and back to a time (ISO), saved as a timestamp sensor, the offset still there', (await el(page, (b) => b._twMade().type)) === 'timestamp' && /timedelta\(hours=1, minutes=30, seconds=15\)\)\.isoformat\(\)/.test(await tpl())
    && (await el(page, (b) => b._twHelper().flow.device_class)) === 'timestamp' && /ISO timestamp/.test(await fbq(page, '.twdlg').innerText()));
  // how long since a door opened, given as a time 16 hours later: for a time trigger
  await el(page, (b) => b._twGoal('since'));
  await el(page, (b) => b._twEnt('cover.garage_door', true));
  check('0.18.2 how long: a count by default, with no offset to type', (await el(page, (b) => b._twMade().type)) === 'number' && (await fbq(page, '.twdlg input[name="tw_off"]').count()) === 0);
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="time"]').click();
  await fbq(page, '.twdlg select[name="tw_off_dir"]').selectOption('after');
  await fbq(page, '.twdlg input[name="tw_off"]').fill('16:00:00');
  check('0.18.2 ... given as the time it changed, 16 hours on', /\| as_local\) \+ timedelta\(hours=16\)\)\.isoformat\(\)/.test(await tpl()), await tpl());
  await ctx.close();
});

test('0.18.2 Template Studio closed (as a save closes it) while its preview\'s flow is still being started: that flow is given up once it\'s made', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  fake.store.mode = 'full';
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._fbMode === 'full' || null), 5000);
  let release;
  fake.tplFlowGate = new Promise((r) => { release = r; });
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  // the preview is asking Home Assistant for a flow, and waiting
  const asking = await until(() => el(page, (b) => (b._tsw && b._tsw.plock && !b._tsw.pflow) || null), 30000);
  // (0.36.11) the flow's request has reached Home Assistant (it waits there, at the gate) before the studio closes: with
  // answers coming late the lock is set a moment before the request is on its way
  const asked = await until(() => fake.calls.some((c) => c.kind === 'api' && c.method === 'POST' && /config_entries\/flow$/.test(c.path)) || null, 15000).catch(() => null);
  void asked;
  // the studio closes as a save closes it: the dialog goes, then the studio's state
  await el(page, (b) => { b._closeModal(); b._tsw = null; });
  release();
  await until(() => (fake.tplFlowsMade && !Object.keys(fake._tplFlows || {}).length) || null, 15000).catch(() => null);
  check('0.18.2 a preview flow still being started when the studio closes is given up once Home Assistant makes it (none left open)',
    !!asking && fake.tplFlowsMade === 1 && Object.keys(fake._tplFlows || {}).length === 0, [fake.tplFlowsMade, Object.keys(fake._tplFlows || {})]);
  await ctx.close();
});

test('0.18.3 phone Pause confirm stays visible; saved version allows Layout (Arrows) and HA menu', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await page.setViewportSize({ width: 390, height: 844 });
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="pause"]').waitFor({ timeout: 8000 });
  await fbq(page, '.tools [data-act="pause"]').click();
  const confirmVis = await el(page, (b) => {
    const btn = b._$.tools.querySelector('[data-act="pause"]');
    const sp = btn && btn.querySelector('span');
    return { confirm: !!(btn && btn.dataset.confirm), text: sp ? sp.textContent : '', disp: sp ? getComputedStyle(sp).display : '' };
  });
  check('0.18.3 Pause confirmation text stays visible at phone width (not hidden by .sec span rule)',
    confirmVis.confirm && confirmVis.text.length > 0 && confirmVis.disp !== 'none', confirmVis);

  // Save a version, open it, and verify Layout (Arrows) + phone HA menu work without the read-only toast
  await el(page, (b) => b._openVersions());
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Phone v1');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-open"]').first().waitFor({ timeout: 8000 });
  await fbq(page, '.drawer [data-act="ver-open"]').first().click();
  // (0.37.0rc3) on a phone the panel covers the board: "Show on the board" closes it, so the board asked for is shown
  const shown = await until(() => el(page, (b) => (b._ver && !b._dw.state && getComputedStyle(b._$.vtabs).display !== 'none' && !!b._$.vtabs.querySelector('.vban')) || null), 8000).catch(() => null);
  check('0.37.0 on a phone, Show on the board closes the Versions panel: the version\'s board and its banner are what\'s shown', shown === true, await el(page, (b) => ({ ver: !!b._ver, dw: b._dw.state && b._dw.state.mode, vt: getComputedStyle(b._$.vtabs).display })));
  if (!shown) await el(page, (b) => b._closeDrawer());
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="hl"]').waitFor({ timeout: 2000 }).catch(() => {});
  const layItems = await el(page, (b) => b._menuEl ? [...b._menuEl.querySelectorAll('[data-act]')].map((x) => x.dataset.act) : []);
  check('0.18.3 saved version allows Layout menu (showing Arrows only, read-only)', JSON.stringify(layItems) === JSON.stringify(['hl']), layItems);
  if (layItems.includes('hl')) {
    await fbq(page, '.menu [data-act="hl"]').click();
    await fbq(page, '.menu [data-act^="hl-"]').first().waitFor({ timeout: 5000 });
  }
  const hamFired = await el(page, (b) => {
    let seen = false;
    b.addEventListener('hass-toggle-menu', () => { seen = true; }, { once: true });
    b.shadowRoot.querySelector('[data-act="hamenu"]').click();
    return seen;
  });
  check('0.18.3 saved version allows phone HA hamburger menu (hamenu)', hamFired);
  check('0.18.3 phone & version actions: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.18.3 quiet automation dismissals show under Dismissed, restore cleanly, and do not expire on reopen', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const key = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await fake.age(key, 120);
  await fake.setState(key, 'on', { last_triggered: null });
  await el(page, (b, l) => b._open(l, true), garage);
  await fbq(page, '.pqchip').waitFor({ timeout: 8000 });
  await fbq(page, '.pqchip').click();
  await fbq(page, `.drawer .pquiet [data-act="pdis"][data-k="q|${key}"]`).click();
  // Reopen the function and confirm board-core _buildModel did not stamp `gone` onto q| dismissal
  await el(page, (b, l) => b._open(l, true), garage);
  const disEntry = await el(page, (b, [l, k]) => (b._data.layouts[l].dismissed || []).find((d) => d.k === 'q|' + k), [garage, key]);
  check('0.18.3 quiet dismissal is not stamped gone on reopen', !!disEntry && !disEntry.gone, disEntry);
  // Dismissed chip shows it and opens it under Dismissed with Bring back
  await fbq(page, '.pdchip').waitFor({ timeout: 5000 });
  await fbq(page, '.pdchip').click();
  await fbq(page, `.drawer .pquiet [data-act="pdis-back"][data-k="q|${key}"]`).waitFor({ timeout: 5000 });
  await fbq(page, `.drawer .pquiet [data-act="pdis-back"][data-k="q|${key}"]`).click();
  await fbq(page, '.pqchip').waitFor({ timeout: 5000 });
  check('0.18.3 quiet dismissal restored via Dismissed view', await fbq(page, '.pqchip').isVisible());
  check('0.18.3 quiet dismissals: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.18.3 version restore writes back removed-and-edited automation and marks pre-restore backup auto: true', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await el(page, (b) => b._openVersions());
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Before removal');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-open"]').first().waitFor({ timeout: 8000 });

  // Remove the automation from the function AND edit its live config in HA
  const origCfg = JSON.parse(JSON.stringify(fake.autoByEntity[autoKey]));
  const edited = JSON.parse(JSON.stringify(origCfg));
  edited.mode = origCfg.mode === 'restart' ? 'single' : 'restart';
  fake.autoByEntity[autoKey] = edited;
  const ent = fake.entities.get(autoKey);
  ent.labels = (ent.labels || []).filter((l) => l !== garage);
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); });
  await el(page, (b, l) => b._open(l, true), garage);

  await el(page, (b) => b._openVersions());
  await fbq(page, '.drawer [data-act="ver-restore"]').first().click();
  await fbq(page, '.modal [data-act="ver-restore-go"]').waitFor({ timeout: 8000 });
  const plan = await el(page, (b) => b._verPending && b._verPending.plan);
  check('0.18.3 removed-and-edited automation lands in plan.write (and plan.rejoin), not plan.same',
    plan && plan.write.includes(autoKey) && plan.rejoin.includes(autoKey) && !plan.same.includes(autoKey), plan);
  fake.calls.length = 0;
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 10000);
  const saveCall = fake.calls.find((c) => c.kind === 'ws' && c.type === 'functions_board/version_save');
  check('0.18.3 pre-restore backup sends auto: true', !!saveCall && saveCall.msg.auto === true, saveCall && saveCall.msg);
  const putCall = fake.calls.find((c) => c.kind === 'api' && c.method === 'POST' && /config\/automation\/config\//.test(c.path));
  check('0.18.3 removed-and-edited automation config is written back to v1 mode', !!putCall && putCall.body && putCall.body.mode === origCfg.mode, putCall);
  check('0.18.3 version restore: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.18.3 Template Studio edge cases: next_midnight, goal reset of dc, remember clears preview, window from==to, closed Explain stays closed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);

  // 1. Reopening sun helper with next_midnight does not crash; >= 24h sun offset shows inline alert
  await el(page, (b) => b._twOpen({ spec: { src: { by: 'sun' }, combine: 'sun', event: 'next_midnight', offset: -600 } }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 5000 });
  check('0.18.3 next_midnight renders without crashing', /Solar midnight/i.test(await fbq(page, '.twdlg').innerText()));
  await fbq(page, '.page .twdlg input[name="tw_off"]').fill('24:00:00');
  await fbq(page, '.page .twdlg input[name="tw_off"]').blur();
  const sunOverMsg = await fbq(page, '.page .twdlg .txbadv[role="alert"]').innerText();
  check('0.18.3 sun offset >= 24 h shows inline alert explaining the 24-hour cap', /under 24 hours/i.test(sunOverMsg), sunOverMsg);

  // 2. Switching goal resets incompatible device_class (tw.dc)
  await el(page, (b) => { b._twGoal('yesno'); b._tsw.dc = 'door'; b._twGoal('number'); });
  check('0.18.3 changing goal resets tw.dc so binary device_class does not leak to sensor', (await el(page, (b) => b._tsw.dc)) === '');

  // 3. Switching to remember clears stale preview from previous goal
  await el(page, (b) => { b._tsw.preview = { state: '3', attributes: {} }; b._twGoal('remember'); b._twEnt('cover.garage_door', true); });
  await until(() => el(page, (b) => (b._tsw && b._tsw.preview === null) || null), 5000);
  check('0.18.3 switching to YAML-only remember clears stale live preview', (await el(page, (b) => b._tsw.preview)) === null);

  // 4. Window with from === to disables Save and shows validation alert
  await el(page, (b) => { b._twGoal('window'); b._twSet((s) => { s.from = '22:00'; s.to = '22:00'; }); });
  check('0.18.3 window from === to disables Save and shows error',
    (await fbq(page, '.twdlg [data-act="tw-save"]').isDisabled()) && /must be different/i.test(await fbq(page, '.twdlg').innerText()));
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  // 5. Closing Explain modal while _twRead is in flight does NOT reopen the modal
  const res = await el(page, async (b) => {
    let release;
    const orig = b._twRead;
    b._twRead = () => new Promise((r) => { release = () => r({ src: { by: 'sun' }, combine: 'sun' }); });
    const k = 'sensor.test_tpl';
    b._model.nodes.set(k, { key: k, name: 'Test Tpl', domain: 'sensor' });
    const origWs = b._ws;
    b._ws = async (msg, opt) => (msg.type === 'functions_board/sources' ? { sources: { [k]: { templates: { state: "{{ states('sensor.kitchen_temp') | float(0) | round(1) }}" } } } } : origWs.call(b, msg, opt));
    const p = b._txFromBox(k);
    await new Promise((r) => setTimeout(r, 20));
    b._closeModal();
    release();
    await p;
    b._twRead = orig; b._ws = origWs;
    return { hidden: b._$.modal.hidden, tx: b._tx };
  });
  check('0.18.3 closing Explain while _twRead is in flight keeps modal closed', res.hidden === true && res.tx === null, res);
  check('0.18.3 Template Studio edge cases: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.0 Template Studio: Custom Jinja mode, Guided->Custom->Explain->Back round-trip, Scripts, Try in Sandbox, and UX polish', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);

  // 1. Custom Jinja mode: switch tab, edit state/avail; icon field appears only for YAML helpers (not UI helpers)
  const sampleTpl = "{{ states('sensor.kitchen_temp') | float(0) | round(1) }}";
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="custom"]').click();
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 5000 });
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(sampleTpl);
  await fbq(page, '.twdlg input[name="tw_cavail"]').fill("{{ has_value('sensor.kitchen_temp') }}");
  const iconHiddenForUi = (await fbq(page, '.twdlg input[name="tw_cicon"]').count()) === 0;
  await fbq(page, '.twdlg input[name="tw_cyaml"]').check();
  await fbq(page, '.twdlg input[name="tw_cicon"]').waitFor({ timeout: 5000 });
  await fbq(page, '.twdlg input[name="tw_cicon"]').fill('mdi:thermometer');
  const custYaml = await el(page, (b) => b._twYamlText());
  check('0.19.0 Custom Jinja mode hides icon for UI helpers and compiles state, availability, and icon into YAML',
    iconHiddenForUi && custYaml.includes("states('sensor.kitchen_temp')") && custYaml.includes("has_value('sensor.kitchen_temp')") && custYaml.includes('icon: "mdi:thermometer"'), { iconHiddenForUi, custYaml });
  await fbq(page, '.twdlg input[name="tw_cyaml"]').uncheck();

  // 2. Explain from Studio has persistent Back-to-builder button & step span highlighting (tx-hi)
  await fbq(page, '.twdlg [data-act="tw-explain"]').click();
  await fbq(page, '.txdlg [data-act="tx-hi"]').first().waitFor({ timeout: 5000 });
  await fbq(page, '.txdlg [data-act="tx-hi"]').first().click();
  const selLen = await el(page, (b) => { const ed = b._$.modal.querySelector('textarea[name="txtpl"]'); return ed ? ed.selectionEnd - ed.selectionStart : 0; });
  check('0.19.0 Explain highlights clicked step span in template editor', selLen > 0, selLen);
  const hasBack = await fbq(page, '.txdlg [data-act="tx-back"]').isVisible();
  if (hasBack) {
    await fbq(page, '.txdlg [data-act="tx-back"]').click();
    await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 5000 });
  }
  const backVal = hasBack ? await fbq(page, '.twdlg textarea[name="tw_cstate"]').inputValue() : '';
  check('0.19.0 Back to builder returns directly to Studio with Custom Jinja state preserved',
    hasBack && backVal.includes('sensor.kitchen_temp'));
  if (!hasBack) await el(page, (b) => b._twOpen({}));

  // 3. Guided Builder new paths: logic sub-group, two-entity math + swap, names min winner, script destination, Try in Sandbox
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await el(page, (b) => b._twGoal('logic'));
  await fbq(page, '.twdlg [data-act="tw-grp-add"]').click();
  check('0.19.0 logic builder renders nested sub-group UI', await fbq(page, '.twdlg .twgrp').isVisible());

  await el(page, (b) => {
    b._twGoal('number');
    b._twSet((s) => { s.src = { by: 'entities', ids: ['sensor.a', 'sensor.b'] }; s.combine = 'diff'; s.mathOp = 'pct'; });
  });
  await fbq(page, '.twdlg [data-act="tw-swap"]').waitFor({ timeout: 5000 });
  await fbq(page, '.twdlg [data-act="tw-swap"]').click();
  const swapped = await el(page, (b) => b._tsw.spec.src.ids);
  check('0.19.0 two-entity math shows Swap A/B and swaps entity order', JSON.stringify(swapped) === JSON.stringify(['sensor.b', 'sensor.a']), swapped);

  // Destination lists scripts alongside automations
  await el(page, (b) => { b._twSet((s) => { s.src = { by: 'entity', id: 'cover.garage_door' }; s.combine = 'text'; }); b._tsw.dest = 'automation'; b._twDraw(); });
  const hasScript = await el(page, (b) => [...b._$.page.querySelectorAll('select[name="tw_auto"] option')].some((o) => o.value.startsWith('script.')));
  check('0.19.0 automation/script destination lists scripts alongside automations', hasScript);

  // Try in Sandbox injects draft template into existing Sandbox (single simulation engine)
  await el(page, (b) => { b._tsw.dest = 'helper'; b._tsw.name = 'Draft Door Check'; b._twDraw(); });
  await fbq(page, '.twdlg [data-act="tw-sandbox"]').click();
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng && b._sbx.opts.derived['sensor.draft_door_check']) || null), 10000);
  check('0.19.0 Try in Sandbox launches existing Sandbox with draft template helper injected as derived rule',
    await el(page, (b) => !!(b._sbx.opts.derived['sensor.draft_door_check'] && b._sbx.opts.derived['sensor.draft_door_check'].rule.kind === 'template')));
  await fbq(page, '.drawer [data-act="close"]').click();

  // 4. Function menu has role="menu" / role="menuitem"
  await fbq(page, '.title [data-act="fn-menu"]').click();
  const menuMeta = await el(page, (b) => ({
    role: b._menuEl && b._menuEl.getAttribute('role'),
    itemRole: b._menuEl && b._menuEl.querySelector('.mi') && b._menuEl.querySelector('.mi').getAttribute('role'),
  }));
  check('0.19.0 function menu exposes menu ARIA roles',
    menuMeta.role === 'menu' && menuMeta.itemRole === 'menuitem', menuMeta);
  check('0.19.0 Template Studio & UX polish: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.0 phone: Sandbox with every section expanded and overflowing panels (Runs, Debug, Versions, Problems) scroll above the bottom bar', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await page.setViewportSize({ width: 412, height: 860 });
  await page.waitForTimeout(800);

  // 1. Sandbox: open and expand every control section
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await el(page, (b) => {
    b._$.drawer.querySelectorAll('.sbsech button[aria-expanded="false"]').forEach((btn) => btn.click());
  });
  await page.waitForTimeout(200);
  const sbxInfo = await el(page, (b) => {
    const d = b._$.drawer, t = b._$.tools, ctl = d.querySelector('.sbctl'), dbg = d.querySelector('.dbg');
    const dr = d.getBoundingClientRect(), tr = t.getBoundingClientRect();
    const visibleChildren = [...dbg.children].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0);
    const lastBottom = visibleChildren.length ? Math.max(...visibleChildren.map((c) => c.getBoundingClientRect().bottom)) : 0;
    const beforeScroll = ctl.scrollTop;
    ctl.scrollTop = 120;
    const afterScroll = ctl.scrollTop;
    ctl.scrollTop = 0;
    return {
      drawerBottom: Math.round(dr.bottom), toolsTop: Math.round(tr.top), lastBottom: Math.round(lastBottom),
      scrollH: ctl.scrollHeight, clientH: ctl.clientHeight, beforeScroll, afterScroll,
      overflowY: getComputedStyle(ctl).overflowY, drawerOverflow: getComputedStyle(d).overflow,
    };
  });
  check('0.19.0 phone Sandbox: with every section expanded, controls scroll and the last element stays above the bottom bar',
    sbxInfo.drawerBottom <= sbxInfo.toolsTop + 1 && sbxInfo.lastBottom <= sbxInfo.toolsTop + 1
    && sbxInfo.scrollH > sbxInfo.clientH && sbxInfo.afterScroll > sbxInfo.beforeScroll
    && sbxInfo.drawerOverflow === 'hidden', sbxInfo);
  await fbq(page, '.drawer [data-act="close"]').click();

  // 2. Runs, Debug, Versions, Problems with overflowing content all scroll inside the drawer above the bottom bar
  const checkPanel = async (openFnCall, scrollerSel) => el(page, (b, [sel]) => {
    const d = b._$.drawer, t = b._$.tools, sc = d.querySelector(sel);
    if (!sc) return { missing: sel };
    const filler = document.createElement('div');
    filler.style.cssText = 'height:1800px;flex:none';
    filler.className = 'fb-test-filler';
    sc.appendChild(filler);
    const dr = d.getBoundingClientRect(), tr = t.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    sc.scrollTop = 120;
    const moved = sc.scrollTop;
    filler.remove();
    return { drawerBottom: Math.round(dr.bottom), toolsTop: Math.round(tr.top), scBottom: Math.round(sr.bottom), moved };
  }, [scrollerSel]);

  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer .dtl').waitFor({ timeout: 5000 });
  const dbgInfo = await checkPanel(null, '.dtl');
  check('0.19.0 phone History panel scrolls above the bottom bar when overflowing',
    dbgInfo.drawerBottom <= dbgInfo.toolsTop + 1 && dbgInfo.scBottom <= dbgInfo.toolsTop + 1 && dbgInfo.moved > 0, dbgInfo);

  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vers').waitFor({ timeout: 5000 });
  const verInfo = await checkPanel(null, '.vers');
  check('0.19.0 phone Versions panel scrolls above the bottom bar when overflowing',
    verInfo.drawerBottom <= verInfo.toolsTop + 1 && verInfo.scBottom <= verInfo.toolsTop + 1 && verInfo.moved > 0, verInfo);

  await el(page, (b) => b._openProblems(b._data.ui.current));
  await fbq(page, '.drawer .probs').waitFor({ timeout: 5000 });
  const probInfo = await checkPanel(null, '.probs');
  check('0.19.0 phone Problems panel scrolls above the bottom bar when overflowing',
    probInfo.drawerBottom <= probInfo.toolsTop + 1 && probInfo.scBottom <= probInfo.toolsTop + 1 && probInfo.moved > 0, probInfo);

  check('0.19.0 phone panels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.0 Template Studio: binary sensor debounce, Save-as-YAML toggle, YAML helper reopen preserving unique_id, and Other entity types', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);

  // 1. Guided binary_sensor: delay_on / delay_off, Save as YAML toggle unlocks auto_off + icon + attributes
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="domain"]').click();
  await fbq(page, '.twdlg select[name="tw_src_id"]').selectOption('light');
  await fbq(page, '.twdlg [data-key="tw-bs-timing"] > summary').click();
  await el(page, (b) => b._twDraw());
  const stayedOpen = await el(page, (b) => !!b._$.page.querySelector('[data-key="tw-bs-timing"]').open);
  check('0.19.0 Studio details panels stay open across live preview redraws', stayedOpen, stayedOpen);
  await fbq(page, '.twdlg input[name="tw_delay_on"]').fill('15');
  await fbq(page, '.twdlg input[name="tw_delay_off"]').fill('00:01:00');
  const beforeYaml = await el(page, (b) => ({ autoOffInputs: b._$.page.querySelectorAll('input[name="tw_auto_off"]').length, flow: b._twHelper().flow }));
  await fbq(page, '.twdlg input[name="tw_use_yaml"]').check();
  await fbq(page, '.twdlg input[name="tw_icon"]').fill('mdi:lightbulb-group');
  const afterYaml = await el(page, (b) => ({
    autoOffOnStateYaml: b._$.page.querySelectorAll('input[name="tw_auto_off"]').length,
    yaml: b._twYamlText(),
    saveText: b._$.page.querySelector('[data-act="tw-save"]').textContent,
  }));
  check('0.19.0 binary_sensor delay_on/delay_off flow + Save-as-YAML unlocks icon (and keeps auto_off trigger-only)',
    beforeYaml.autoOffInputs === 0 && afterYaml.autoOffOnStateYaml === 0
    && beforeYaml.flow.delay_on && beforeYaml.flow.delay_on.seconds === 15 && beforeYaml.flow.delay_off.minutes === 1
    && afterYaml.yaml.includes('delay_on: "00:00:15"') && afterYaml.yaml.includes('icon: "mdi:lightbulb-group"')
    && /Reload/.test(afterYaml.saveText), { beforeYaml, afterYaml });
  await fbq(page, '.twdlg input[name="tw_use_yaml"]').uncheck();

  // 2. "Other entity types" menu exposes alarm, vacuum, weather, image, event with dedicated forms
  await fbq(page, '.twdlg [data-key="tw-other"] > summary').click();
  await fbq(page, '.twdlg [data-act="tw-kind"][data-v="weather"]').click();
  await fbq(page, '.twdlg input[name="tw_ex_temperature"]').fill("{{ states('sensor.t') | float(0) }}");
  await fbq(page, '.twdlg input[name="tw_ex_humidity"]').fill("{{ states('sensor.h') | float(0) }}");
  const wxHelper = await el(page, (b) => b._twHelper());
  check('0.19.0 Other entity types menu builds Weather helper with dedicated temperature & humidity fields',
    wxHelper && wxHelper.domain === 'weather' && wxHelper.missing.length === 0 && wxHelper.yaml.includes('temperature:') && wxHelper.yaml.includes('humidity:'), wxHelper);
  await el(page, (b) => b._closeModal());

  // 3. Reopening a YAML template helper via _twFromHelper preserves unique_id and opens in YAML edit mode (no duplicate UI helper)
  const corpusTpl = require('../tpl/corpus.json').home_filter_status;
  const yamlEdit = await el(page, async (b, tpl) => {
    const k = 'binary_sensor.yaml_motion_guard';
    b._hass.states[k] = { entity_id: k, state: 'off', attributes: { friendly_name: 'YAML Motion Guard' } };
    b._entMap.set(k, { entity_id: k, platform: 'template', unique_id: 'fb_existing_yaml_uid', config_entry_id: null });
    const origWs = b._ws;
    b._ws = async (msg, opt) => (msg.type === 'functions_board/sources'
      ? { sources: { [k]: { templates: { state: tpl, icon: 'mdi:motion-sensor', unique_id: 'fb_existing_yaml_uid', delay_on: '00:00:10', auto_off: '00:03:00', attributes: { note: "{{ 'hi' }}" } } } } }
      : origWs.call(b, msg, opt));
    const ok = await b._twFromHelper({ key: k, name: 'YAML Motion Guard' });
    b._ws = origWs;
    return ok && {
      yamlEdit: b._tsw.yamlEdit,
      uid: b._tsw.uid,
      delayOn: b._tsw.delayOn,
      autoOff: b._tsw.autoOff,
      yaml: b._twYamlText(),
      saveBtn: b._$.page.querySelector('[data-act="tw-save"]').textContent,
    };
  }, corpusTpl);
  check('0.19.0 reopening a YAML helper preserves unique_id, timing, icon, attributes and uses Reload & verify (no duplicate UI helper)',
    yamlEdit && yamlEdit.yamlEdit === true && yamlEdit.uid === 'fb_existing_yaml_uid'
    && yamlEdit.delayOn === '00:00:10' && yamlEdit.autoOff === '00:03:00'
    && yamlEdit.yaml.includes('unique_id: fb_existing_yaml_uid') && yamlEdit.yaml.includes('icon: "mdi:motion-sensor"')
    && /Reload/.test(yamlEdit.saveBtn), yamlEdit);
  await el(page, (b) => b._closeModal());
  check('0.19.0 timing, YAML edit and Other types: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.1 phone (412x860): Template Studio and Explain stack cleanly without steps overlapping the template preview', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await page.setViewportSize({ width: 412, height: 860 });
  await openFn(page, /garage/i);

  // 1. Template Studio across all 14 guided goals + Custom Jinja on 412x860 phone
  const goalIds = ['count', 'yesno', 'names', 'number', 'value', 'above', 'words', 'since', 'until', 'window', 'logic', 'message', 'sun', 'remember'];
  const badGoals = [];
  for (const g of goalIds) {
    await el(page, (b, id) => b._twOpen({ goal: id }), g);
    await fbq(page, '.twdlg .twgrid').waitFor({ timeout: 5000 });
    const info = await el(page, (b) => {
      const dlg = b._$.page.querySelector('.twdlg');
      const grid = dlg.querySelector('.twgrid');
      const out = dlg.querySelector('.twout');
      const tpl = dlg.querySelector('.twtplbox');
      const last = out.lastElementChild;
      const outR = out.getBoundingClientRect(), lastR = last ? last.getBoundingClientRect() : outR, tplR = tpl.getBoundingClientRect();
      return {
        outBottom: Math.round(outR.bottom),
        lastStepBottom: Math.round(lastR.bottom),
        tplTop: Math.round(tplR.top),
        hasTpl: !!tpl.firstElementChild,
        horizOverflow: Math.round(grid.scrollWidth - grid.clientWidth),
        dlgW: Math.round(dlg.getBoundingClientRect().width),
      };
    });
    if ((info.hasTpl && (info.lastStepBottom > info.tplTop + 1 || info.outBottom > info.tplTop + 1)) || info.horizOverflow > 2 || info.dlgW > 414) {
      badGoals.push({ goal: g, info });
    }
    await el(page, (b) => b._closeModal());
  }
  // Custom Jinja mode with template filled
  const C = require('../tpl/corpus.json');
  await el(page, (b, tpl) => b._twOpen({ custom: true, customState: tpl }), C.count_on);
  await fbq(page, '.twdlg .twtplbox .tspane').waitFor({ timeout: 5000 });
  const custInfo = await el(page, (b) => {
    const dlg = b._$.page.querySelector('.twdlg');
    const grid = dlg.querySelector('.twgrid');
    const out = dlg.querySelector('.twout');
    const tpl = dlg.querySelector('.twtplbox');
    const last = out.lastElementChild;
    const outR = out.getBoundingClientRect(), lastR = last.getBoundingClientRect(), tplR = tpl.getBoundingClientRect();
    // (0.37.0: the studio is a page; on a phone the page scrolls, not a grid inside a dialog)
    const sc = b._$.page, before = sc.scrollTop;
    sc.scrollTop = 400;
    return {
      outBottom: Math.round(outR.bottom),
      lastStepBottom: Math.round(lastR.bottom),
      tplTop: Math.round(tplR.top),
      horizOverflow: Math.round(grid.scrollWidth - grid.clientWidth),
      dlgW: Math.round(dlg.getBoundingClientRect().width),
      moved: sc.scrollTop - before,
    };
  });
  if (custInfo.lastStepBottom > custInfo.tplTop + 1 || custInfo.outBottom > custInfo.tplTop + 1 || custInfo.horizOverflow > 2 || custInfo.dlgW > 414 || custInfo.moved <= 0) {
    badGoals.push({ goal: 'custom', info: custInfo });
  }
  await el(page, (b) => b._closeModal());
  check('0.19.1 phone Template Studio: all 14 guided goals and Custom Jinja stack without overlap or horizontal overflow',
    badGoals.length === 0, badGoals);

  // Also explicitly verify scrolling on Offset from sunrise or sunset (matches mobile viewport report)
  await el(page, (b) => b._twOpen({ goal: 'sun' }));
  await fbq(page, '.twdlg .twtplbox .tspane').waitFor({ timeout: 5000 });
  const tw = await el(page, (b) => {
    const grid = b._$.page.querySelector('.twgrid');
    const now = b._$.page.querySelector('.twnowbox');
    const out = b._$.page.querySelector('.twout');
    const tpl = b._$.page.querySelector('.twtplbox');
    const lastStep = out.lastElementChild;
    const outR = out.getBoundingClientRect(), lastR = lastStep.getBoundingClientRect(), tplR = tpl.getBoundingClientRect();
    // (0.37.0: the studio is a page; on a phone the page scrolls, not a grid inside a dialog)
    const sc = b._$.page, before = sc.scrollTop;
    sc.scrollTop = 400;
    const moved = sc.scrollTop - before;
    return {
      outBottom: Math.round(outR.bottom),
      lastStepBottom: Math.round(lastR.bottom),
      tplTop: Math.round(tplR.top),
      nowBg: getComputedStyle(now).backgroundColor,
      overflows: sc.scrollHeight > sc.clientHeight,
      moved,
    };
  });
  check('0.19.1 phone Template Studio: steps end strictly above the template preview box (no overlap) and the dialog scrolls',
    tw.lastStepBottom <= tw.tplTop + 1 && tw.outBottom <= tw.tplTop + 1 && tw.overflows && tw.moved > 0, tw);
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  // 2. Explain a template on phone with a multi-step template
  await el(page, (b) => b._txOpen({}));
  await fbq(page, '.modal textarea[name="txtpl"]').fill(C.count_on);
  await until(() => el(page, (b) => (b._tx && b._tx.ex && b._tx.ex.ok) || null), 8000);
  const tx = await el(page, (b) => {
    const grid = b._$.modal.querySelector('.txgrid');
    // (0.37.0 rc2) on a phone the four parts are one column in this order: the template, what it gives, the traps, the steps
    const q = (c) => b._$.modal.querySelector(c).getBoundingClientRect();
    const ed = q('.txedwrap'), sum = q('.txsumbox'), traps = q('.txtraps'), steps = q('.txstepbox');
    return { leftBottom: Math.round(ed.bottom), lLastBottom: Math.round(ed.bottom), rightTop: Math.round(sum.top), order: ed.bottom <= sum.top + 1 && sum.bottom <= traps.top + 1 && traps.bottom <= steps.top + 1, scrollH: grid.scrollHeight, clientH: grid.clientHeight };
  });
  check('0.19.1 phone Explain: editor pane ends strictly above the explanation pane (no overlap)',
    tx.lLastBottom <= tx.rightTop + 1 && tx.leftBottom <= tx.rightTop + 1 && tx.order, tx);
  await el(page, (b) => b._closeModal());
  check('0.19.1 phone Studio and Explain: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.2 Studio polish: How long defaults to entity state, Explain formats TemplateState, and entity pickers mount ha-selector without datalist', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);

  // 1. How long (since): picking a cover defaults state to its current state (e.g. open/closed), never "on"
  await fake.setState('cover.garage_door', 'open', { friendly_name: 'Garage Door' });
  // (under jitter the change reaches the board late: pick once it has, as a person would see it)
  await until(() => el(page, (b) => (b._hass.states['cover.garage_door'] || {}).state === 'open' || null), 10000);
  await el(page, (b) => b._twOpen({ goal: 'since' }));
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  const sinceState = await el(page, (b) => ({ state: b._tsw.spec.state, tpl: b._twMade().state }));
  check('0.19.2 How long defaults to the picked entity\'s current state instead of "on"',
    JSON.stringify(sinceState.state) === '["open"]' && sinceState.tpl.includes("selectattr('state', 'eq', 'open')"), sinceState);
  await el(page, (b) => b._closeModal());

  // 2. Explain formats raw TemplateState values into short "Friendly Name (state)" text
  const txVals = await el(page, (b) => ({
    single: b._txValue({ type: 'TemplateState', text: 'cover.garage_door = open' }),
    rawList: b._txValue({ type: 'list', text: '[<template TemplateState(<state cover.garage_door=open; current_position=100, friendly_name=Garage Door @ 2026-12-01T10:00:00+00:00>)>]' }),
    multi: b._txValue({ type: 'list', text: '[<template TemplateState(<state cover.garage_door=open; friendly_name=Garage Door>)>, <template TemplateState(<state light.bed_light=off; friendly_name=Bed Light>)>]' }),
  }));
  check('0.19.2 Explain formats TemplateState values cleanly as "Name (state)" instead of raw repr',
    txVals.single === 'Garage Door (open)' && txVals.rawList === 'Garage Door (open)'
    && /Garage Door \(open\), .* \(off\)/.test(txVals.multi) && !/TemplateState/.test(txVals.rawList), txVals);

  // 3. Entity pickers in Studio never use broken <datalist id="tw_ids"> and mount ha-selector when defined (surviving redraws)
  await el(page, (b) => b._twOpen({ goal: 'logic' }));
  const noDatalist = await el(page, (b) => ({
    datalists: b._$.page.querySelectorAll('datalist').length,
    listAttrs: b._$.page.querySelectorAll('[list]').length,
    slots: b._$.page.querySelectorAll('.selbox.twesel[data-tw-ent]').length,
  }));
  check('0.19.2 Template Studio uses .twesel selector slots with no broken datalist inputs',
    noDatalist.datalists === 0 && noDatalist.listAttrs === 0 && noDatalist.slots >= 1, noDatalist);
  const selMounted = await el(page, (b) => {
    if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {});
    b._twDraw();
    const s1 = b._$.page.querySelector('.twdlg .twesel[data-tw-ent="tw_cid_0"] ha-selector');
    if (!s1) return { mounted: false };
    s1.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'cover.garage_door' }, bubbles: true, composed: true }));
    b._twDraw();
    const s2 = b._$.page.querySelector('.twdlg .twesel[data-tw-ent="tw_cid_0"] ha-selector');
    return { mounted: true, isEntity: !!(s1.selector && 'entity' in s1.selector), keptAcrossDraw: s1 === s2, val: b._tsw.crows[0].id };
  });
  check('0.19.2 Studio mounts ha-selector ({ entity: {} }), handles value-changed, and preserves it across redraws',
    selMounted.mounted && selMounted.isEntity && selMounted.keptAcrossDraw && selMounted.val === 'cover.garage_door', selMounted);
  await el(page, (b) => b._closeModal());
  check('0.19.2 Studio polish: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.20.0 Replace entity: scope toggle, dry-run preview, YAML notice, Organize-only guard, apply across HA/layout/checks/labels, Undo, and ha-selector', async ({ browser, fake }) => {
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
    id: 'chk_rep_1', name: 'Door opens',
    start: { 'cover.garage_door': 'closed' },
    items: ['automation.garage_left_open'],
    steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }],
    expect: [{ id: 'cover.garage_door', state: 'open' }],
  }];
  fake.checks[garage] = JSON.parse(JSON.stringify(chkSpec));
  await el(page, async (b, [l, c]) => {
    b._store.changed('reg');
    b._store.changed('cfg:');
    await b._loadRegistries();
    await b._open(l, true);
    b._layout(l).nodes['cover.garage_door'] = { x: 123, y: 456 };
    b._setChecks(l, c);
  }, [garage, chkSpec]);

  // 1. Open from sidebar Tools in Organize-only mode: ha-selector mounts, Apply is disabled
  await fbq(page, '.lnav [data-act="rep-open"]').click();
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
  check('0.20.0 Current function scope finds UI automations + template helper + layout + check + label, flags YAML, excludes outside automation, and disables Apply in Organize-only mode',
    fnPlan.items.includes('binary_sensor.garage_status_helper') && fnPlan.items.some((id) => id.startsWith('automation.'))
    && !fnPlan.items.includes('automation.outside_garage_watch') && fnPlan.manual.includes('automation.garage_yaml_watch')
    && fnPlan.layouts === 1 && fnPlan.checks === 1 && fnPlan.labels === 1 && fnPlan.applyDisabled === true, fnPlan);

  // Switch to Whole home scope: outside automation is now included
  await fbq(page, '.repdlg [data-act="rep-scope"][data-v="home"]').click();
  await repScanned(page);
  await until(() => el(page, (b) => (b._rep && !b._rep.scanning && b._rep.plan) || null), 8000);
  const homeIds = await el(page, (b) => b._rep.plan.items.map((x) => x.id));
  check('0.20.0 Whole home scope includes automations outside the current function', homeIds.includes('automation.outside_garage_watch'), homeIds);

  // Switch back to Current function and enable Full manager mode, then Apply
  await el(page, (b) => b._pageToBoard());
  await setMode(page, 'full');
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
  await setMode(page, 'full');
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

// 0.21.0 the toolbar keeps its words: people learn the board by them. Wide, every button has its word beside the
// icon; when the board is narrower Undo and Redo shorten to their icons first; on a phone the words sit under the
// icons, as in a tab bar, and every button fits without scrolling.
test('0.21.0 the toolbar keeps its words at every width', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const look = () => el(page, (b) => {
    // (0.37.0) a lens is named by what it shows: lens:history
    const sel = (a) => (a.startsWith('lens:') ? `[data-act="lens"][data-v="${a.slice(5)}"]` : `[data-act="${a}"]`);
    const t = b._$.tools, shown = (a) => { const s = t.querySelector(sel(a) + ' span'); return !!s && getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().width > 0; };
    const top = (a) => { const x = b._$.urtop.querySelector(`[data-act="${a}"]`); return !!x && x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().bottom <= b._$.title.parentElement.getBoundingClientRect().bottom + 1 && x.getBoundingClientRect().right <= b._$.board.clientWidth; };
    return { acts: Object.fromEntries(['add-menu', 'undo', 'redo', 'layout-menu', 'lens:now', 'lens:history', 'lens:sandbox', 'lens:versions', 'fn-tune'].map((a) => [a, shown(a)])), over: t.scrollWidth - t.clientWidth, compact: b._$.board.classList.contains('compact'), top: top('undo') && top('redo') };
  });
  const all = (l, but = []) => Object.entries(l.acts).every(([a, v]) => v === !but.includes(a));
  await page.setViewportSize({ width: 1600, height: 860 });
  await page.waitForTimeout(300);
  const wide = await look();
  check('0.21.0 wide: every toolbar button shows its word, Undo and Redo too', !wide.compact && all(wide), wide);
  await page.setViewportSize({ width: 1150, height: 860 });
  await page.waitForTimeout(300);
  const mid = await look();
  check('0.21.0 narrower: only Undo and Redo shorten to their icons', !mid.compact && all(mid, ['undo', 'redo']), mid);
  for (const w of [412, 360]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(300);
    const ph = await look();
    // (0.24.0: Undo and Redo moved to the top beside the name, so the bar has room for Tune)
    check(`0.21.0 phone (${w} px): the words sit under the icons, Undo and Redo as icons, nothing scrolled out of sight`, ph.compact && all(ph, ['undo', 'redo']) && ph.over <= 0, ph);
    check(`0.24.0 phone (${w} px): Undo and Redo at the top with the function's name (0.37.0: on a line under it when there's no room beside it), inside the screen`, ph.top, ph);
  }
  await fbq(page, '.tools [data-act="pause"]').click();
  const ask = await el(page, (b) => { const t = b._$.tools, p = t.querySelector('[data-act="pause"]'), r = p.getBoundingClientRect(), tr = t.getBoundingClientRect();
    return { confirm: !!p.dataset.confirm, over: t.scrollWidth - t.clientWidth, inside: r.left >= tr.left && r.right <= tr.right, wide: r.width / tr.width }; });
  check('0.21.0 phone: Pause\'s question covers the bottom bar, all of it in sight', ask.confirm && ask.over <= 0 && ask.inside && ask.wide > 0.9, ask);
  await page.setViewportSize({ width: 1600, height: 860 });
  await page.waitForTimeout(300);
  const back = await el(page, (b) => [...b._$.tools.querySelectorAll('button')].map((x) => x.dataset.act).slice(0, 4).join(',') + '|' + b._$.urtop.children.length);
  check('0.24.0 ... and wide again, Undo and Redo are back in the toolbar after Add', back === 'add-menu,undo,redo,layout-menu|0', back);
  check('0.21.0 toolbar words: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Replace on the shared dialog, in the order of the job: what's being replaced (what's broken first), what replaces
// it, where, what changes. It looks by itself (no Preview button); the one primary says how many places, and is off with
// its reason until there's something to replace.
test('0.21.0 Replace: the job in order, one primary that says why it is off, no Preview button', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._full() || null), 5000);
  await el(page, (b) => b._repOpen({}));
  await fbq(page, '.page .repdlg').waitFor({ timeout: 5000 });
  const first = await el(page, (b) => {
    const d = b._$.page.querySelector('.repdlg'), go = d.querySelector('[data-act="rep-apply"]');
    return {
      sections: [...d.querySelectorAll('.repbody > .fbsec > h4')].map((h) => h.textContent),
      mode: d.querySelector('.repmode [role="radiogroup"] [aria-checked="true"]').textContent,
      preview: !!d.querySelector('[data-act="rep-scan"]'), off: go.disabled, why: d.querySelector('#fbdlgwhy').textContent,
    };
  });
  check('0.21.0 Replace: the sections in the order of the job (What changes only once both are picked), Entity chosen, no Preview button',
    first.sections.join('|') === "What's being replaced|Replace with|Where" && first.mode === 'Entity' && !first.preview, first);
  check('0.21.0 Replace: Replace is off and says why until both are picked', first.off && /Pick both/.test(first.why), first);
  await el(page, (b) => { b._repPick('rep_from_ent', 'cover.garage_door'); b._repPick('rep_to_ent', 'cover.garage_door_new'); });
  await repScanned(page);
  const order = await el(page, (b) => [...b._$.page.querySelectorAll('.repbody > .fbsec > h4')].map((h) => h.textContent).join('|'));
  check('0.21.0 Replace: What changes comes last, once both are picked', order === "What's being replaced|Replace with|Where|What changes", order);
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

// 0.21.0 a name already used says so inside the dialog: on the shared dialog the note had nowhere to go (it went before
// a .btns footer that isn't there any more), so saving a new function under a used name seemed to do nothing
test('0.21.0 a new function under a name already used says so, in the dialog', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._fnModal(null));
  await fbq(page, '.modal input[name="name"]').fill('Garage');
  await fbq(page, '.modal [data-act="modal-save"]').click();
  await fbq(page, '.modal .clash').waitFor({ timeout: 5000 }).catch(() => {});
  const c = await el(page, (b) => { const x = b._$.modal.querySelector('.clash'); return x ? { inBody: !!x.closest('.dbd'), text: x.textContent, go: !!x.querySelector('.fbb[data-act="fn-goto"]'), prim: b._$.modal.querySelectorAll('.fbb-primary').length } : null; });
  check('0.21.0 the used name is said in the dialog\'s body, with the way to it, and still one primary', !!c && c.inBody && /already a function/.test(c.text) && c.go && c.prim === 1, c);
  check('0.21.0 name used: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Template Studio on the shared dialog: Guided or Custom is a segmented control, the questions are sections (no
// numbered circles), Copy YAML sits with the template it copies, the footer has two text buttons on the left and one
// primary that says why it's off
test('0.21.0 Template Studio: segmented mode, questions as sections, one primary with its reason', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._full() || null), 5000);
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 5000 });
  const look = () => el(page, (b) => {
    const d = b._$.page.querySelector('.twdlg'), go = d.querySelector('[data-act="tw-save"]');
    return {
      mode: (d.querySelector('.twmodebar [role="radiogroup"] [aria-checked="true"]') || {}).textContent,
      left: [...d.querySelectorAll('.dftl [data-act]')].map((x) => x.dataset.act),
      yamlInPane: !!d.querySelector('.twtplbox [data-act="tw-yaml"]'), yamlInFoot: !!d.querySelector('.dft [data-act="tw-yaml"]'),
      circles: d.querySelectorAll('.twnum').length, steps: [...d.querySelectorAll('.twout > li.fbsec > h4.twq')].length,
      off: go.disabled, why: (d.querySelector('#fbdlgwhy') || {}).textContent,
    };
  });
  const a = await look();
  check('0.21.0 Template Studio: Guided chosen in a segmented control; the questions are sections, no numbered circles', a.mode === 'Guided builder' && a.circles === 0 && a.steps >= 1, a);
  check('0.21.0 Template Studio: Explain and Try in sandbox on the footer\'s left; nothing made yet, Save is off and says why', a.left.join() === 'tw-explain,tw-sandbox' && a.off && /Answer the questions/.test(a.why), a);
  await el(page, (b) => b._twClosed());
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await until(() => el(page, (b) => (b._twMade && b._twMade()) || null), 8000);
  await page.waitForTimeout(300);
  const c = await look();
  check('0.21.0 Template Studio: once made, Copy YAML is with the template (not the footer) and Save says nothing against it', c.yamlInPane && !c.yamlInFoot && !c.off && c.why === '', c);
  check('0.21.0 Template Studio: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Explain on the shared dialog: it changes nothing, so in Organize only it has no primary, only Close and Copy;
// in Full manager its one primary edits the template (as Jinja here); a box's templates are tabs
test('0.21.0 Explain: no primary in Organize only, one that edits it in Full manager', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const foot = () => el(page, (b) => { const d = b._$.modal.querySelector('.txdlg'); return { prim: [...d.querySelectorAll('.fbb-primary')].map((x) => x.dataset.act), left: [...d.querySelectorAll('.dftl [data-act]')].map((x) => x.dataset.act), close: !!d.querySelector('.dftr [data-act="modal-cancel"]') }; });
  await el(page, (b) => b._txOpen({}));
  await fbq(page, '.modal .txdlg').waitFor({ timeout: 5000 });
  const org = await foot();
  check('0.21.0 Explain: no primary in Organize only, only Close and Copy the template', org.prim.length === 0 && org.left.join() === 'tx-copy' && org.close, org);
  await el(page, (b) => b._closeModal());
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._full() || null), 5000);
  await el(page, (b) => b._txOpen({}));
  const full = await foot();
  check('0.21.0 Explain: in Full manager its one primary edits it as Jinja', full.prim.join() === 'tx-custom' && full.left.join() === 'tx-copy', full);
  check('0.21.0 Explain: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Import on the shared dialog: its three views are tabs, the footer's one primary counts what it will import and
// says why it's off, and the rows' own Import buttons aren't primaries
test('0.21.0 Import: tabs, one primary that counts and says why it is off', async ({ browser }) => {
  const { ctx, page } = await session(browser);
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const look = () => el(page, (b) => {
    const d = b._$.page.querySelector('.mgr'), go = d.querySelector('.dft [data-act="mgr-import-sel"]');
    return { tabs: [...d.querySelectorAll('.fbtabs [role="tab"]')].map((x) => x.textContent + (x.getAttribute('aria-selected') === 'true' ? '*' : '')),
      prim: d.querySelectorAll('.fbb-primary, button.primary').length, off: go.disabled, text: go.textContent, why: (d.querySelector('#fbdlgwhy') || {}).textContent || '' };
  });
  const a = await look();
  check('0.21.0 Import: Detected functions, Labels and Pick items are tabs, the first chosen', a.tabs.join('|') === 'Detected functions*|Labels|Pick items', a);
  check('0.21.0 Import: nothing ticked, its one primary is off and says why', a.prim === 1 && a.off && /Tick the functions/.test(a.why), a);
  await fbq(page, '.page input[data-csel]').first().check();
  const b = await look();
  check('0.21.0 Import: one ticked, the primary says how many', b.prim === 1 && !b.off && b.text === 'Import 1 function' && b.why === '', b);
  check('0.21.0 Import: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 a problem is a row: what's wrong and where, two actions in sight (its fix, Dismiss) and the rest in its ⋯
// menu, which closes when one is picked
test('0.21.0 Problems: two actions in sight, the rest in a ⋯ menu that closes once one is picked', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  page.allowFail = [/^trace\/get$/];
  const ID = 'fbprob21', KEY = 'automation.garage_points_at_gone_21';
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage: points at gone 21', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  await until(() => el(page, (b) => ((b._model && b._model.problems) || []).some((p) => p.kind === 'e_missing') || null), 15000);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const r = await el(page, (b) => { const x = b._$.drawer.querySelector('.prow'); return { inSight: [...x.querySelectorAll('.fbra > .fbb:not(.fbb-icon)')].map((y) => y.dataset.act), more: !!x.querySelector('.fbra > [data-act="prob-more"][aria-label]'), k: (x.querySelector('[data-act="prob-more"]') || { dataset: {} }).dataset.k }; });
  check('0.21.0 Problems: a missing entity\'s row has Replace… and Dismiss in sight, and a named ⋯', r.inSight.join() === 'prob-replace,pdis' && r.more, r);
  if (!r.more) { await ctx.close(); return; }
  await fbq(page, `.drawer [data-act="prob-more"][data-k="${r.k}"]`).click();
  const items = await el(page, (b) => [...b._menuEl.querySelectorAll('[data-act]')].map((y) => y.dataset.act));
  check('0.21.0 Problems: its ⋯ menu has Show, Edit and Ignore for good', items.includes('prob-go') && items.includes('prob-open') && items.includes('pdis-ever'), items);
  await fbq(page, '.menu [data-act="prob-go"]').click();
  const after = await el(page, (b) => ({ menu: !!b._menuEl, sel: b._sel }));
  check('0.21.0 Problems: picking Show from the menu shows it and closes the menu', !after.menu && after.sel === 'cover.garage_door_old', after);
  check('0.21.0 Problems rows: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 the sandbox's controls on the scale: section titles in sentence case (not small caps), each control's label
// above it, its actions buttons (not chips); the controls take half the drawer at most, so the timeline keeps room
test('0.21.0 Sandbox controls: sentence-case sections, labels above, buttons, half the drawer at most', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbsec').first().waitFor({ timeout: 8000 });
  const c = await el(page, (b) => {
    const d = b._$.drawer, h = d.querySelector('.sbsech button'), l = d.querySelector('.sbctl .sbl'), row = l.parentElement, ctl = d.querySelector('.sbctl');
    const sel = row.querySelector('select, input');
    return { transform: getComputedStyle(h).textTransform, head: h.textContent.trim(), labelAbove: l.getBoundingClientRect().bottom <= sel.getBoundingClientRect().top + 1,
      chips: ctl.querySelectorAll('button.chip').length, goes: ctl.querySelectorAll('button.fbb.sbgo').length, half: ctl.getBoundingClientRect().height <= d.getBoundingClientRect().height / 2 + 1 };
  });
  check('0.21.0 Sandbox controls: section titles in sentence case, labels above their controls', c.transform === 'none' && c.head === 'Change something' && c.labelAbove, c);
  check('0.21.0 Sandbox controls: their actions are buttons, not chips, and they take half the drawer at most', c.chips === 0 && c.goes >= 3 && c.half, c);
  check('0.21.0 Sandbox controls: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 the builders on the shared dialog: Try in sandbox on the footer's left, Save the one primary, which in
// Organize only is off and says why; the recipe gallery's kinds are a segmented control
test('0.21.0 Builders: Try in sandbox on the left, Save says why it is off in Organize only', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  for (const [name, fn] of [['notification', (b) => b._bldNew()], ['recipe', (b) => b._arNew('auto_left_open')]]) {
    await el(page, (b) => b._closeModal());
    await el(page, fn);
    const f = await el(page, (b) => { const d = b._$.modal.querySelector('.nbdlg'); const go = d.querySelector('.fbb-primary'); return { left: [...d.querySelectorAll('.dftl [data-act]')].map((x) => x.dataset.act), go: go && go.dataset.act, off: go && go.disabled, why: (d.querySelector('#fbdlgwhy') || {}).textContent || '' }; });
    check(`0.21.0 Builders (${name}): Try in sandbox on the left, Save the one primary, off in Organize only with its reason`, /-try$/.test(f.left.join()) && /-save$/.test(f.go) && f.off && /Full manager/i.test(f.why), f);
  }
  await el(page, (b) => { b._closeModal(); b._rcpGallery(); });
  const g = await el(page, (b) => [...b._$.modal.querySelectorAll('.rcpdlg .fbseg [role="radio"]')].map((x) => x.dataset.v + (x.getAttribute('aria-checked') === 'true' ? '*' : '')));
  check('0.21.0 Builders: the recipe gallery\'s kinds are a segmented control, All chosen', g[0] === 'all*' && g.length >= 3, g);
  check('0.21.0 Builders: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 the drawers: their header's buttons are named icon buttons, and Debug's All / Changes / Runs are tabs with
// their counts, the arrow keys moving between them
test('0.21.0 Drawers: named header buttons, Debug\'s filters are tabs', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer .dflt [role="tab"]').first().waitFor({ timeout: 8000 });
  const d = await el(page, (b) => { const x = b._$.drawer; return { named: [...x.querySelectorAll('.dhead .fbb-icon')].map((y) => y.getAttribute('aria-label')), tabs: [...x.querySelectorAll('.dflt [role="tab"]')].map((y) => y.dataset.v + (y.getAttribute('aria-selected') === 'true' ? '*' : '')) }; });
  check('0.21.0 Drawers: the header\'s buttons are named icon buttons, Close among them', d.named.length >= 2 && d.named.every(Boolean) && d.named.includes('Close'), d);
  check('0.21.0 Drawers: Debug\'s filters are tabs, All chosen', d.tabs.length >= 3 && d.tabs[0] === 'all*', d);
  await fbq(page, '.drawer .dflt [role="tab"][data-v="all"]').focus();
  await page.keyboard.press('ArrowRight');
  const after = await el(page, (b) => ({ flt: b._dbgFlt, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.v }));
  check('0.21.0 Drawers: the arrow key picks the next filter and keeps the focus on it', after.flt === after.focus && after.flt !== 'all', after);
  check('0.21.0 Drawers: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.0 the write gateway: every change to Home Assistant goes through this._w. The board's own calls only ask (a
// change handed to them is refused before it's sent), Organize only mode lets through labels and pausing only, and
// what the board's buttons do still works through it
test('0.22.0 Write gateway: changes only through it, the mode checked there', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  fake.calls.length = 0;
  const past = await el(page, async (b) => {
    const out = [];
    for (const go of [() => b._ws({ type: 'config/label_registry/create', name: 'Sneaky' }), () => b._api('POST', 'config/automation/config/x1', { alias: 'x' }), () => b._api('DELETE', 'config/config_entries/entry/e1')]) {
      try { await go(); out.push('sent'); } catch (e) { out.push(e.code); }
    }
    return out;
  });
  check('0.22.0 a change handed to the board\'s own calls is refused, not sent', past.join() === 'not_through_gateway,not_through_gateway,not_through_gateway' && !fake.calls.some((c) => /label_registry\/create/.test(c.type || '') || (c.kind === 'api' && c.method !== 'GET')), { past, calls: fake.calls.map((c) => c.type || c.path) });
  const read = await el(page, async (b) => Array.isArray(await b._ws({ type: 'config/label_registry/list' })));
  check('0.22.0 ... a question still goes', read);
  const org = await el(page, async (b) => {
    b._fbMode = 'organise';
    const out = {};
    try { await b._w.saveConfig('automation', 'x1', { alias: 'x' }); out.save = 'sent'; } catch (e) { out.save = e.code; }
    try { await b._w.registry('entity', 'update', { entity_id: 'cover.garage_door', name: 'Renamed' }); out.rename = 'sent'; } catch (e) { out.rename = e.code; }
    try { await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' }); out.pause = 'sent'; } catch (e) { out.pause = e.code; }
    out.log = b._w.log.slice(-3).map((x) => x.kind + ':' + x.ok);
    out.imported = b._w.log.length > 3 && b._w.log.slice(0, -3).every((x) => x.ok && x.level === 'organise');
    return out;
  });
  check('0.22.0 Organize only: a config or a rename is refused, pausing goes', org.save === 'not_allowed' && org.rename === 'not_allowed' && org.pause === 'sent', org);
  check('0.22.0 ... and the gateway\'s log says what it did and refused', org.log.join() === 'automation.save:false,entity.update:false,automation.turn_off:true', org.log);
check('0.22.0 ... the import before it went through the gateway too, as Organize only changes (labels and categories)', org.imported, org);
  check('0.22.0 ... nothing refused reached Home Assistant', !fake.calls.some((c) => (c.kind === 'api' && c.method === 'POST') || (c.type === 'config/entity_registry/update')), fake.calls.map((c) => c.type || c.path));
  await ctx.close();
});

// 0.22.0 an error shown in words: when Versions can't read a function's versions, its list says why (0.22.0's first
// change turned esc((…) || e) into a call to nothing, so the error threw instead of showing)
test('0.22.0 Versions: an error reading the list is shown in words', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const shown = await el(page, async (b) => {
    b._verResolve = async () => { throw new Error('the versions could not be read'); };
    await b._openVersions();
    const x = b._$.drawer.querySelector('.vlist .lgerr');
    return x ? x.textContent : null;
  });
  check('0.22.0 Versions: the list shows the error\'s own words', shown === 'the versions could not be read', shown);
  await ctx.close();
});

// 0.22.0 snapshots of the whole home: one a few seconds after the board opens, one before the first write of a
// session (the write waits for it), none for the writes after; a write whose snapshot can't be taken isn't sent
test('0.22.0 Snapshots: on opening, before the first write, and no write without one', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  // the import was the session's first write: a snapshot was taken before it, with what the board reads
  const first = (fake.snaps || [])[0];
  check('0.22.0 the import\'s first write waited for a snapshot, named by it', !!first && first.meta.reason === 'write' && first.meta.cause === 'label.create', (fake.snaps || []).map((x) => x.meta));
  check('0.22.0 ... with the automations\' and scripts\' configs (the test home\'s helpers are YAML: none made in the UI)', !!first && Object.keys(first.items).some((k) => k.startsWith('automation:automation.garage')) && Object.keys(first.items).some((k) => k.startsWith('script:')) && first.items['automation:automation.garage_left_open'].cfg.alias, first && Object.keys(first.items));
  // (0.22.1: the snapshot on opening is that one: none is asked again once the timer comes)
  const opened = await el(page, async (b) => { await b._snaps.opened(); return true; });
  check('0.22.1 a first write before the snapshot on opening: none is asked on opening after it', opened && !(fake.snapAsked || []).includes('open'), { asked: fake.snapAsked, kept: fake.snaps.map((x) => x.meta.reason) });
  fake.calls.length = 0;
  await el(page, async (b) => {
    b._fbMode = 'full';
    await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' });
    await b._w.service('automation', 'turn_on', {}, { entity_id: 'automation.garage_left_open' });
  });
  const order = fake.calls.filter((c) => c.type === 'functions_board/snapshot_take' || c.kind === 'svc').map((c) => c.type ? 'snapshot:' + c.msg.reason : c.service);
  check('0.22.0 the session\'s later writes don\'t take another snapshot', order.join() === 'turn_off,turn_on', order);
  // a new session (the board put back on the page) whose snapshot can't be taken: its first write isn't sent
  fake.snapFail = true;
  fake.calls.length = 0;
  const r = await el(page, async (b) => {
    b._snaps._first = null;
    try { await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' }); return 'sent'; } catch (e) { return e.code + ': ' + e.message; }
  });
  check('0.22.0 a write whose snapshot can\'t be taken isn\'t sent, and says why', /^no_snapshot: a snapshot could not be taken before changing anything: Snapshots are full/.test(r) && !fake.calls.some((c) => c.kind === 'svc'), { r, calls: fake.calls.map((c) => c.type || c.service) });
  fake.snapFail = false;
  await ctx.close();
});

// 0.22.0 putting a snapshot back: the Snapshots dialog lists them; Put back… compares one with how things are now,
// in words, ticks what changed since and leaves what was added since unticked; Put back takes a snapshot of now first,
// then changes only what's ticked, through the write gateway
test('0.22.0 Snapshots: put one back, only what\'s ticked', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, async (b) => { b._fbMode = 'full'; await b._snaps.take('named', { name: 'Before' }); });
  const id = fake.snaps[fake.snaps.length - 1].meta.id;
  const AID = Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || ''));
  const was = fake.autos[AID].alias;
  // since: one automation renamed, one added
  await el(page, async (b, aid) => {
    const cfg = Object.assign({}, await b._api('GET', `config/automation/config/${aid}`), { alias: 'Renamed since' });
    await b._w.saveConfig('automation', aid, cfg);
    await b._w.saveConfig('automation', 'added_since_1', { id: 'added_since_1', alias: 'Added since', triggers: [], actions: [] });
  }, AID);
  await el(page, (b) => b._snapOpen());
  await fbq(page, `.snapdlg [data-act="snap-plan"][data-id="${id}"]`).click();
  await fbq(page, '.snapdlg .snaptick').first().waitFor({ timeout: 10000 });
  const rows = await el(page, (b) => [...b._$.page.querySelectorAll('.snapdlg .fbrow')].map((r) => ({ t: r.querySelector('.fbrt').textContent, s: r.querySelector('.fbrs').textContent, on: !!(r.querySelector('.snaptick') || {}).checked })));
  const renamed = rows.find((r) => /Renamed since|left open/i.test(r.t)), added = rows.find((r) => /Added since/.test(r.t));
  check('0.22.0 the plan says, in words, what changed since (ticked) and what was added since (not ticked)', renamed && renamed.on && /changed since/.test(renamed.s) && added && !added.on && /delete it/.test(added.s), rows);
  const before = (fake.snaps || []).length;
  await fbq(page, '.snapdlg [data-act="snap-go"]').click();
  await until(async () => (fake.autos[AID].alias === was) || null, 10000);
  check('0.22.0 Put back: the automation is as it was, and what was added since is still there', fake.autos[AID].alias === was && !!fake.autos.added_since_1, { alias: fake.autos[AID].alias, added: !!fake.autos.added_since_1 });
  check('0.22.0 ... a snapshot of how things were was taken first', fake.snaps.length === before + 1 && fake.snaps[fake.snaps.length - 1].meta.cause === 'restore', fake.snaps.map((x) => x.meta));
  check('0.22.0 Put back: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.0 a deleted item's Undo goes through the restore engine: the automation is saved again under its id, and its
// registry settings (labels, the function's among them) come back with it
test('0.22.0 Undo of a delete: through the restore engine, labels and all', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const r = await el(page, async (b, label) => {
    b._fbMode = 'full';
    const eid = b._ents.find((e) => e.entity_id.startsWith('automation.') && (e.labels || []).includes(label)).entity_id;
    const p = await b._howDelete(eid);
    await b._runItemDelete({ plan: [p], label });
    return { eid, cid: p.cid, labels: p.reg.labels };
  }, lid);
  check('0.22.0 the automation is deleted', !fake.autos[r.cid], r);
  await el(page, (b) => b._undo());
  await until(async () => (fake.autos[r.cid] && fake.entities.get(r.eid)) || null, 10000);
  const e = fake.entities.get(r.eid);
  check('0.22.0 Undo: saved again under its id, with its entity id and labels', !!fake.autos[r.cid] && !!e && (e.labels || []).includes(lid) && r.labels.every((l) => (e.labels || []).includes(l)), { auto: !!fake.autos[r.cid], e });
  check('0.22.0 Undo of a delete: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.0 undo made by the gateway: an undo step from a recorder checks first that what it changed is still as it
// left it; changed elsewhere since, Undo says so and leaves it alone (Undo anyway is the person's to choose)
test('0.22.0 Recorded undo: changed elsewhere since, Undo says so and changes nothing', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await el(page, async (b, label) => {
    b._fbMode = 'full';
    const rec = b._rec();
    await rec.registry('label', 'update', { label_id: label, name: 'Garage renamed' });
    b._history(rec.step({ label, text: 'rename' }));
  }, lid);
  fake.labels.find((l) => l.label_id === lid).name = 'Renamed in Home Assistant';
  await el(page, (b) => b._undo());
  const toast = await el(page, (b) => b._$.toast && b._$.toast.textContent);
  check('0.22.0 Undo is told it changed since, and the label keeps the name it was given elsewhere', /changed since|somewhere else/i.test(toast || '') && fake.labels.find((l) => l.label_id === lid).name === 'Renamed in Home Assistant', { toast, name: fake.labels.find((l) => l.label_id === lid).name });
  fake.labels.find((l) => l.label_id === lid).name = 'Garage renamed';
  await el(page, (b) => b._undo());
  await until(async () => (fake.labels.find((l) => l.label_id === lid).name !== 'Garage renamed') || null, 5000);
  check('0.22.0 ... as the step left it, Undo puts the name back', fake.labels.find((l) => l.label_id === lid).name !== 'Garage renamed', fake.labels.find((l) => l.label_id === lid));
  await ctx.close();
});

// 0.22.0 a layout step is a recorder's note: moved somewhere else since (another board), Undo says so and leaves it
test('0.22.0 Recorded layout undo: moved elsewhere since, Undo says so', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, async (b) => {
    const label = b._data.ui.current, k = Object.keys(b._layout(label).nodes)[0];
    const before = b._snap(label);
    b._layout(label).nodes[k] = { x: 999, y: 999 };
    b._layoutStep(label, before, 'move');
    b._layout(label).nodes[k] = { x: 5, y: 5 };   // as another board's change, taken in
    await b._undo();
    const kept = JSON.stringify(b._layout(label).nodes[k]);
    const toast = b._$.toast && b._$.toast.textContent;
    b._layout(label).nodes[k] = { x: 999, y: 999 };   // as the step left it
    await b._undo();
    return { kept, toast, undone: JSON.stringify(b._layout(label).nodes[k]), was: JSON.stringify(JSON.parse(before).nodes[k]) };
  });
  check('0.22.0 layout Undo: moved elsewhere since, it says so and the box stays where the other board put it', /changed since/i.test(r.toast || '') && r.kept === JSON.stringify({ x: 5, y: 5 }), r);
  check('0.22.0 ... as the step left it, Undo puts the box back', r.undone === r.was, r);
  await ctx.close();
});

// 0.22.1 the first write of a session waited for a snapshot of the whole home with nothing on screen to say so: on a
// real home, Create in New function did nothing for several seconds. Now a button whose action is being carried out
// says it's busy and takes no second click, and the board says it's taking a snapshot while a write waits for one
test('0.22.1 the first write: Create says it\'s busy while the snapshot is taken, and makes one function', async ({ browser, fake }) => {
  let go;
  fake.snapGate = new Promise((r) => { go = r; });
  const { ctx, page } = await session(browser);
  await el(page, (b) => b._fnModal(null));
  await fbq(page, '.modal input[name="name"]').fill('Slow one');
  await fbq(page, '.modal [data-act="modal-save"]').click();
  await until(async () => ((fake.snapAsked || []).length) || null, 5000);
  await sleep(500);
  const mid = await el(page, (b) => {
    const btn = b._$.modal.querySelector('[data-act="modal-save"]');
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));   // a second click while it's busy
    return { busy: btn.getAttribute('aria-busy'), off: btn.disabled, toast: b._$.toast.hidden ? '' : b._$.toast.textContent };
  });
  check('0.22.1 while the snapshot is taken, Create is busy and off', mid.busy === 'true' && mid.off, mid);
  check('0.22.1 ... and the board says it\'s taking a snapshot before the first change', /Taking a snapshot of your home/.test(mid.toast), mid);
  go();
  await until(async () => fake.labels.some((l) => l.name === 'Slow one') || null, 10000);
  await fake.idle(500);
  const after = await el(page, (b) => ({ modal: !b._$.modal.hidden, toast: b._$.toast.hidden ? '' : b._$.toast.textContent }));
  check('0.22.1 ... then one function is made, however many clicks', fake.labels.filter((l) => l.name === 'Slow one').length === 1 && !after.modal, { labels: fake.labels.map((l) => l.name), after });
  check('0.22.1 ... and the snapshot note is gone', !/Taking a snapshot/.test(after.toast), after);
  check('0.22.1 slow first write: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.1 the snapshot taken on opening the board stands for the first write when nothing was heard to change since:
// the first write doesn't wait for a second one
test('0.22.1 the snapshot on opening stands for the first write', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const opened = await until(async () => ((fake.snapAsked || []).includes('open')) || null, 12000);
  check('0.22.0 a snapshot is asked for a few seconds after the board opens', !!opened, fake.snapAsked);
  await el(page, async (b) => { await b._snaps.opened(); });
  await el(page, (b) => b._fnModal(null));
  await fbq(page, '.modal input[name="name"]').fill('After opening');
  await fbq(page, '.modal [data-act="modal-save"]').click();
  await until(async () => fake.labels.some((l) => l.name === 'After opening') || null, 10000);
  check('0.22.1 the first write used the snapshot on opening: no other was asked', (fake.snapAsked || []).join() === 'open', fake.snapAsked);
  // a change heard since (another board or Home Assistant's editor): a new session's first write takes its own
  fake.snapAsked = [];
  await el(page, async (b) => { b._snaps._first = null; b._snaps.heard(); await b._w.registry('label', 'create', { name: 'Second' }); });
  check('0.22.1 ... with a change heard since, the first write takes its own', (fake.snapAsked || []).join() === 'write', fake.snapAsked);
  await ctx.close();
});

// 0.22.1 Detected functions can add a row's pieces to the function that's open, rather than make a new one; one undo
// step takes them back out
test('0.22.1 Import: a detected group added to the open function', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const lid = await el(page, async (b) => { const st = await b._createFn({ name: 'Target', icon: 'mdi:target' }); await b._loadRegistries(); await b._open(st.lid); return st.lid; });
  await el(page, (b) => b._openManager('detect'));
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const title = await el(page, (b) => { const x = b._$.page.querySelector('[data-act="mgr-to-open"]'); return x && x.getAttribute('title'); });
  check('0.22.1 each detected row offers to add its pieces to the open function, by name', /Add these pieces to Target/.test(title || ''), title);
  const ids = await el(page, (b) => { const c = b._mgr.cands[0]; return c.members.filter((id) => c.keep.has(id) && b._canLabel(id)); });
  if (title) await fbq(page, '.page [data-act="mgr-to-open"]').first().click();
  await until(async () => (await el(page, (b) => !b._mgr.busy)) || null, 10000);
  const labelled = await el(page, (b, a) => a.ids.filter((id) => ((b._entMap.get(id) || {}).labels || []).includes(a.lid)), { ids, lid });
  check('0.22.1 its pieces have the open function\'s label', ids.length > 0 && labelled.length === ids.length, { ids, labelled });
  // (the labels' news can come after the answers: the rows follow it)
  const row = await until(() => el(page, (b, l) => b._mgr.cands.some((c) => c.fn === l) || null, lid), 10000).catch(() => null);
  check('0.22.1 ... and the row is the open function now', row, null);
  await el(page, (b) => b._undo());
  await fake.idle(500);
  const left = await el(page, async (b, a) => { await b._loadRegistries(); return a.ids.filter((id) => ((b._entMap.get(id) || {}).labels || []).includes(a.lid)); }, { ids, lid });
  check('0.22.1 ... one Undo takes them back out', left.length === 0, left);
  check('0.22.1 add to the open function: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.2 a second Undo while the first was still checking Home Assistant took the same step again and dropped the one
// under it: Undo is busy from its first await
test('0.22.2 two Undos at once take back two steps, each once', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, async (b) => {
    const log = [];
    const mk = (name) => ({ text: name, label: b._data.ui.current, check: async () => { await new Promise((ok) => setTimeout(ok, 150)); return true; }, undo: async () => { log.push('undo ' + name); }, redo: async () => { log.push('redo ' + name); } });
    b._undoStack = [mk('A'), mk('B')]; b._redoStack = [];
    await Promise.all([b._undo(), b._undo()]);
    const afterBoth = { undo: b._undoStack.map((x) => x.text), redo: b._redoStack.map((x) => x.text) };
    await b._undo();
    return { log, afterBoth, undo: b._undoStack.map((x) => x.text), redo: b._redoStack.map((x) => x.text) };
  });
  check('0.22.2 a second Undo while one runs does nothing: B undone once, A still there', r.afterBoth.undo.join() === 'A' && r.afterBoth.redo.join() === 'B', r);
  check('0.22.2 ... and the next Undo takes A back', r.log.join() === 'undo B,undo A' && r.undo.length === 0 && r.redo.join() === 'B,A', r);
  check('0.22.2 two Undos: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.2 an Undo refused for no snapshot changed nothing: the step stays, to try again
test('0.22.2 an Undo refused for no snapshot keeps its step', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  fake.snapFail = true;
  const r = await el(page, async (b) => {
    const st = { text: 'x', label: b._data.ui.current, undo: async () => { await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' }); }, redo: async () => {} };
    b._snaps._first = null; b._snaps._opened = null; b._snaps._failed = null;
    b._undoStack = [st]; b._redoStack = [];
    await b._undo();
    return { undo: b._undoStack.length, redo: b._redoStack.length, toast: b._$.toast.textContent };
  });
  fake.snapFail = false;
  check('0.22.2 Undo refused for no snapshot: the step is still there to try again, and the board says why', r.undo === 1 && r.redo === 0 && /snapshot could not be taken/.test(r.toast), r);
  await ctx.close();
});

// 0.22.2 a box's on/off switch: a refusal (here, no snapshot) is said, not lost
test('0.22.2 an automation switched on or off from its box: a refusal is said', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  fake.snapFail = true;
  const toast = await el(page, async (b) => {
    b._snaps._first = null; b._snaps._opened = null; b._snaps._failed = null;
    b._sel = [...b._model.nodes.keys()].find((k) => k.startsWith('automation.'));
    await b._nodeAction('toggle');
    return b._$.toast.hidden ? '' : b._$.toast.textContent;
  });
  fake.snapFail = false;
  check('0.22.2 the switch\'s refusal is said in a toast', /Could not turn .* on or off: a snapshot could not be taken/.test(toast), toast);
  check('0.22.2 switch refused: no unhandled errors', !page.logs.some((l) => /Unhandled|Uncaught/i.test(l)), page.logs);
  await ctx.close();
});

// 0.22.2 Put back… whose snapshot of now fails after the dialog was closed: said in a toast, no error thrown
test('0.22.2 Put back: a failure after the dialog was closed is said, not thrown', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  await el(page, async (b) => { b._fbMode = 'full'; await b._snaps.take('named', { name: 'Before' }); });
  const id = fake.snaps[fake.snaps.length - 1].meta.id;
  await el(page, async (b, aid) => { const cfg = Object.assign({}, await b._api('GET', `config/automation/config/${aid}`), { alias: 'Renamed since' }); await b._w.saveConfig('automation', aid, cfg); }, Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || '')));
  await el(page, (b) => b._snapOpen());
  await fbq(page, `.snapdlg [data-act="snap-plan"][data-id="${id}"]`).click();
  await fbq(page, '.snapdlg .snaptick').first().waitFor({ timeout: 10000 });
  let go;
  fake.snapGate = new Promise((ok) => { go = ok; });
  fake.snapFail = true;
  await el(page, (b) => { b._$.toast.hidden = true; });   // (not the import's toast, if it's still up)
  await fbq(page, '.snapdlg [data-act="snap-go"]').click();
  await el(page, (b) => b._pageToBoard());   // (0.37.0: the page left, as the dialog was closed)
  go();
  const toast = await until(async () => { const t = await el(page, (b) => (b._$.toast.hidden ? '' : b._$.toast.textContent)); return /Could not put/.test(t) ? t : null; }, 15000).catch(() => '');
  fake.snapFail = false; fake.snapGate = null;
  check('0.22.2 the failure is said in a toast', /Could not put the snapshot back/.test(toast || ''), toast);
  check('0.22.2 ... and nothing was thrown', !page.logs.some((l) => /TypeError|Unhandled|Uncaught/i.test(l)), page.logs);
  await ctx.close();
});

// 0.23.0 snapshots: three separate groups (Named, Before a change, On opening), Download as YAML in the row's ⋯
// menu, Delete on every row with a confirmation naming it, Retention settings with immediate pruning after
// confirmation, and refusal messages pointing to Delete
test('0.23.0 Snapshots (laid out again in 0.23.1): three groups, Delete asked in its row, how many to keep in the group, refusal pointing to Delete', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  // populate snapshots across all three categories: 1 named, 3 write, 3 open (each distinct so none dedupe)
  const now = Date.now() / 1000;
  fake.snaps = [
    { meta: { id: 'so1', at: now - 600, reason: 'open', name: '', desc: '', by: 'Test', print: 'o1', count: 2, kinds: {}, cause: '' }, items: { 'label:a': { name: 'A' } }, print: 'o1' },
    { meta: { id: 'so2', at: now - 500, reason: 'open', name: '', desc: '', by: 'Test', print: 'o2', count: 2, kinds: {}, cause: '' }, items: { 'label:b': { name: 'B' } }, print: 'o2' },
    { meta: { id: 'so3', at: now - 400, reason: 'open', name: '', desc: '', by: 'Test', print: 'o3', count: 2, kinds: {}, cause: '' }, items: { 'label:c': { name: 'C' } }, print: 'o3' },
    { meta: { id: 'sw1', at: now - 300, reason: 'write', name: '', desc: '', by: 'Test', print: 'w1', count: 2, kinds: {}, cause: 'label.create' }, items: { 'label:d': { name: 'D' } }, print: 'w1' },
    { meta: { id: 'sw2', at: now - 200, reason: 'write', name: '', desc: '', by: 'Test', print: 'w2', count: 2, kinds: {}, cause: 'automation.save' }, items: { 'label:e': { name: 'E' } }, print: 'w2' },
    { meta: { id: 'sn1', at: now - 100, reason: 'named', name: 'Before rewiring', desc: '', by: 'Test', print: 'n1', count: 3, kinds: {}, cause: '' }, items: { 'label:f': { name: 'F' } }, print: 'n1' },
  ];
  await el(page, (b) => b._snapOpen());
  await fbq(page, '.snapdlg .snaplist section.snapgrp').first().waitFor({ timeout: 8000 });
  const groups = await el(page, (b) => [...b._$.page.querySelectorAll('.snaplist > section.snapgrp')].map((s) => ({
    key: s.dataset.key, head: s.querySelector('h4').textContent, rows: [...s.querySelectorAll('.fbrow')].map((r) => r.dataset.key),
  })));
  check('0.23.0 Snapshots dialog shows three separate groups in order: Named, Before a change, On opening',
    groups.map((g) => g.key).join() === 'named,write,open' && groups[0].rows.join() === 'sn1'
    && groups[1].rows.join() === 'sw2,sw1' && groups[2].rows.join() === 'so3,so2,so1', groups);
  // 0.23.1: what an automatic snapshot came before, in words (never the gateway's code)
  const subs = await el(page, (b) => [...b._$.page.querySelectorAll('.snaplist section[data-key="write"] .fbrs')].map((x) => x.textContent));
  check('0.23.1 Before a change rows say what they came before in words, not internal codes',
    subs.some((t) => /Before saving an automation/.test(t)) && subs.some((t) => /Before making a label/.test(t)) && !subs.some((t) => /\w\.\w/.test(t.split('·')[0])), subs);
  // 0.23.1: each row: Put back… and a quiet delete icon; the red is only on the confirm
  const rowActs = await el(page, (b) => [...b._$.page.querySelectorAll('.fbrow[data-key="sn1"] [data-act]')].map((x) => x.dataset.act + ':' + [...x.classList].filter((c) => /fbb-/.test(c)).join('/')));
  check('0.23.1 a row has Put back… and a delete icon (not a red button)', rowActs.join() === 'snap-plan:fbb-text,snap-del:fbb-icon', rowActs);

  // Delete: asked in the row itself, naming it and saying it can't be undone; nothing goes before confirming
  await fbq(page, '.snapdlg [data-act="snap-del"][data-id="sn1"]').click();
  const ask = await el(page, (b) => { const r = b._$.page.querySelector('.fbrow.snapdel'); return r ? { key: r.dataset.key, text: r.textContent, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act } : null; });
  check('0.23.0 Delete opens a confirmation that names the snapshot and says it can\'t be undone',
    ask && ask.key === 'sn1' && /Before rewiring/.test(ask.text) && /can't be undone/i.test(ask.text) && ask.focus === 'snap-del-go', ask);
  check('0.23.0 ... nothing is deleted before confirming', fake.snaps.some((x) => x.meta.id === 'sn1'));
  await fbq(page, '.snapdlg [data-act="snap-del-no"]').click();
  check('0.23.1 ... Cancel puts the row back as it was', (await fbq(page, '.snapdlg .fbrow.snapdel').count()) === 0 && fake.snaps.some((x) => x.meta.id === 'sn1'));
  await fbq(page, '.snapdlg [data-act="snap-del"][data-id="sn1"]').click();
  await fbq(page, '.snapdlg [data-act="snap-del-go"]').click();
  await until(async () => !fake.snaps.some((x) => x.meta.id === 'sn1') || null, 5000);
  await fbq(page, '.snapdlg .snaplist section[data-key="named"]').waitFor({ timeout: 5000 });
  await until(async () => ((await fbq(page, '.snapdlg .fbrow[data-key="sn1"]').count()) === 0) || null, 10000).catch(() => null);
  check('0.23.0 ... confirming deletes the snapshot and refreshes the list',
    !fake.snaps.some((x) => x.meta.id === 'sn1') && (await fbq(page, '.snapdlg .fbrow[data-key="sn1"]').count()) === 0);

  // how many to keep: in the group's heading; a smaller number asks first, saying how many go
  const sel = '.snapdlg section[data-key="open"] .snapkeep select';
  check('0.23.0 Retention: the group offers 1 to 100, and nothing below 1', await el(page, (b) => [...b._$.page.querySelector('section[data-key="open"] .snapkeep select').options].every((o) => +o.value >= 1 && +o.value <= 100)));
  await fbq(page, sel).selectOption('1');
  const retAsk = await el(page, (b) => { const a = b._$.page.querySelector('section[data-key="open"] .snapask'); return a ? a.textContent : ''; });
  check('0.23.0 Retention settings: first Save asks to confirm the prune count before deleting anything',
    /deletes the 2 oldest snapshots taken on opening/.test(retAsk) && /Delete 2/.test(retAsk) && fake.snaps.filter((x) => x.meta.reason === 'open').length === 3, { retAsk });
  await fbq(page, '.snapdlg [data-act="snap-ret-go"]').click();
  await until(async () => (fake.snapPolicy && fake.snapPolicy.keep_open === 1) || null, 5000);
  await fbq(page, '.snapdlg .snaplist section[data-key="open"]').waitFor({ timeout: 8000 });
  const afterRet = { openIds: fake.snaps.filter((x) => x.meta.reason === 'open').map((x) => x.meta.id), policy: fake.snapPolicy, shown: await el(page, (b) => b._$.page.querySelector('section[data-key="open"] .snapkeep select').value) };
  check('0.23.0 Retention settings: confirming prunes oldest On opening snapshots at once and updates the policy',
    afterRet.openIds.join() === 'so3' && afterRet.policy.keep_open === 1 && afterRet.shown === '1', afterRet);
  await fbq(page, '.snapdlg section[data-key="write"] .snapkeep select').selectOption('30');
  await until(async () => (fake.snapPolicy && fake.snapPolicy.keep_write === 30) || null, 5000);
  check('0.23.1 a larger number is kept at once, with nothing to ask', fake.snapPolicy.keep_write === 30 && fake.snaps.filter((x) => x.meta.reason === 'write').length === 2, fake.snapPolicy);

  // Refusal when at named cap or named space limit points to Delete in the dialog
  fake.snapFail = 'named_full';
  await fbq(page, '.snapdlg .snapname').fill('One too many');
  await fbq(page, '.snapdlg [data-act="snap-take"]').click();
  await fbq(page, '.snapdlg .lgerr').waitFor({ timeout: 5000 });
  const errMsg = await fbq(page, '.snapdlg .lgerr').innerText();
  fake.snapFail = false;
  check('0.23.0 Take a snapshot refused at named space limit shows MB and points to Delete', /MB/.test(errMsg) && /delete one/i.test(errMsg), errMsg);
  // 0.23.1: Download as YAML is in the Put back view
  await fbq(page, '.snapdlg [data-act="snap-plan"][data-id="sw2"]').click();
  await fbq(page, '.snapdlg [data-act="snap-yaml"]').waitFor({ timeout: 5000 });
  check('0.23.1 Download as YAML is in a snapshot\'s Put back view', (await fbq(page, '.snapdlg [data-act="snap-yaml"][data-id="sw2"]').count()) === 1);

  await el(page, (b) => b._closeModal());
  check('0.23.0 Snapshots retention & delete: no unhandled errors', !page.logs.some((l) => /TypeError|Unhandled|Uncaught/i.test(l)), page.logs);
  await ctx.close();
});

// 0.23.0 (1b): frames resizable once placed over boxes — selected frame raises only its 8 fixed-size handles and
// floating toolbar above .nodes (body stays under .nodes so clicks inside still hit boxes); select by title or
// border without moving contents; Move frame alone button + Alt-drag; keyboard resize with Undo
test('0.23.0 Frames: resize over boxes from every handle, fixed size at zoom, move alone (button and Alt), keyboard resize', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  // zoom to 1 so screen pixels match world pixels for easy geometry verification, and pick boxes inside the viewport
  await el(page, (b) => { b._view = { x: 80, y: 120, k: 1 }; b._applyView(); });

  // place a frame via Layout → Frame: immediately selected with 8 handles and floating toolbar above .nodes
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="frame"]').click();
  const placed = await el(page, (b, l) => {
    const f = b._layout(l).frames[0];
    return {
      f: f && { id: f.id, x: f.x, y: f.y, w: f.w, h: f.h },
      selFrame: b._selFrame,
      handles: [...b._$.frameov.querySelectorAll('.fh')].map((x) => x.dataset.dir),
      barVisible: !b._$.framebar.hidden,
    };
  }, lid);
  check('0.23.0 Placing a frame selects it with all 8 resize handles and floating bar',
    !!placed.f && placed.selFrame === placed.f.id && placed.handles.length === 8 && placed.barVisible, placed);

  // position the frame cleanly in the viewport and place boxes directly over its se corner, nw corner, and inside it
  const boxKeys = await el(page, (b, l) => {
    const L = b._layout(l), f = L.frames[0];
    f.x = 220; f.y = 140; f.w = 420; f.h = 260;
    const keys = [...b._visibleKeys()];
    const put = (k, x, y) => { const n = b._model.nodes.get(k); n.x = x; n.y = y; L.nodes[k] = { x, y }; const nel = b._els.get(k); if (nel) { nel.style.left = x + 'px'; nel.style.top = y + 'px'; } };
    // box 0 sits directly over the SE corner (640, 400); box 1 directly over NW corner (220, 140); box 2 squarely inside
    if (keys[0]) put(keys[0], f.x + f.w - 40, f.y + f.h - 30);
    if (keys[1]) put(keys[1], f.x - 40, f.y - 20);
    if (keys[2]) put(keys[2], f.x + 120, f.y + 90);
    b._renderFrames(); b._drawEdges(); b._positionFrame();
    return keys.slice(0, 3);
  }, lid);

  const getGeom = () => el(page, (b, [l, ks]) => {
    const f = b._layout(l).frames[0];
    const boxes = ks.map((k) => { const n = b._model.nodes.get(k); return { k, x: n.x, y: n.y }; });
    return { f: f && { id: f.id, x: f.x, y: f.y, w: f.w, h: f.h, title: f.title }, boxes, sel: b._sel, selFrame: b._selFrame, alone: b._frameAlone };
  }, [lid, boxKeys]);

  const dragHandle = async (dir, dx, dy) => {
    const pt = await el(page, (b, d) => {
      const h = b._$.frameov.querySelector(`.fh[data-dir="${d}"]`);
      if (!h || h.hidden) return null;
      const r = h.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, dir);
    if (!pt) return false;
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.down();
    await page.mouse.move(pt.x + dx, pt.y + dy, { steps: 6 });
    await page.mouse.up();
    return true;
  };

  const beforeResize = await getGeom();
  // drag SE handle (covered by box 0!) outward by (+40, +30)
  const hitSe = await dragHandle('se', 40, 30);
  const afterSe = await getGeom();
  check('0.23.0 SE handle over a box resizes the frame without moving any box',
    hitSe && afterSe.f.w === beforeResize.f.w + 40 && afterSe.f.h === beforeResize.f.h + 30
    && afterSe.f.x === beforeResize.f.x && afterSe.f.y === beforeResize.f.y
    && JSON.stringify(afterSe.boxes) === JSON.stringify(beforeResize.boxes), { beforeResize, afterSe });

  // drag NW handle (covered by box 1!) by (-30, -20): moves x/y left/up and grows w/h, pinning right/bottom edges
  const hitNw = await dragHandle('nw', -30, -20);
  const afterNw = await getGeom();
  check('0.23.0 NW handle over a box moves top-left edge and keeps bottom-right pinned',
    hitNw && afterNw.f.x === afterSe.f.x - 30 && afterNw.f.y === afterSe.f.y - 20
    && afterNw.f.w === afterSe.f.w + 30 && afterNw.f.h === afterSe.f.h + 20
    && JSON.stringify(afterNw.boxes) === JSON.stringify(beforeResize.boxes), { afterSe, afterNw });

  // test the remaining 6 handles (ne, sw, n, s, e, w)
  const six = [['ne', 20, -10], ['sw', -20, 10], ['n', 0, -15], ['s', 0, 15], ['e', 25, 0], ['w', -25, 0]];
  let sixOk = true;
  const sixLog = [];
  for (const [dir, dx, dy] of six) {
    const g0 = await getGeom();
    const ok = await dragHandle(dir, dx, dy);
    const g1 = await getGeom();
    const ex = dir.includes('w') ? g0.f.x + dx : g0.f.x;
    const ey = dir.includes('n') ? g0.f.y + dy : g0.f.y;
    const ew = dir.includes('e') ? g0.f.w + dx : dir.includes('w') ? g0.f.w - dx : g0.f.w;
    const eh = dir.includes('s') ? g0.f.h + dy : dir.includes('n') ? g0.f.h - dy : g0.f.h;
    const pass = ok && g1.f.x === ex && g1.f.y === ey && g1.f.w === ew && g1.f.h === eh;
    if (!pass) sixOk = false;
    sixLog.push({ dir, pass, got: g1.f, want: { x: ex, y: ey, w: ew, h: eh } });
  }
  check('0.23.0 All remaining 6 handles (ne, sw, n, s, e, w) resize their exact edges', sixOk, sixLog);

  // handle hit target stays fixed screen size at both zoomed-out (k=0.4) and zoomed-in (k=1.5)
  const sizes = {};
  for (const k of [0.4, 1.5]) {
    sizes[k] = await el(page, (b, z) => {
      b._view = { x: 180, y: 180, k: z }; b._applyView();
      const h = b._$.frameov.querySelector('.fh[data-dir="se"]');
      if (!h) return { w: 0, h: 0 };
      const r = h.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    }, k);
  }
  check('0.23.0 Resize handle screen size stays fixed at 24x24 across zoom 0.4x and 1.5x',
    sizes[0.4].w === 24 && sizes[0.4].h === 24 && sizes[1.5].w === 24 && sizes[1.5].h === 24, sizes);
  await el(page, (b) => { b._view = { x: 80, y: 120, k: 1 }; b._applyView(); });

  // clicking a box inside the selected frame still selects that box (body stays below .nodes) and deselects the frame
  const insidePt = await el(page, (b, k) => {
    const r = b._els.get(k).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, boxKeys[2]);
  await page.mouse.click(insidePt.x, insidePt.y);
  const afterInsideClick = await getGeom();
  check('0.23.0 Clicking a box inside a selected frame selects the box and hides the frame overlay',
    afterInsideClick.sel === boxKeys[2] && afterInsideClick.selFrame === null
    && await el(page, (b) => b._$.frameov.hidden && b._$.framebar.hidden), afterInsideClick);

  // clicking the unselected frame's bottom border selects the frame without moving any boxes
  const borderPt = await el(page, (b, l) => {
    const f = b._layout(l).frames[0], r = b._$.vp.getBoundingClientRect(), v = b._view;
    return { x: r.left + (f.x + f.w / 2) * v.k + v.x, y: r.top + (f.y + f.h) * v.k + v.y };
  }, lid);
  const beforeBorder = await getGeom();
  await page.mouse.click(borderPt.x, borderPt.y);
  const afterBorder = await getGeom();
  check('0.23.0 Clicking an unselected frame border selects the frame without moving contents',
    afterBorder.selFrame === beforeBorder.f.id && afterBorder.sel === null
    && JSON.stringify(afterBorder.boxes) === JSON.stringify(beforeBorder.boxes)
    && afterBorder.f.x === beforeBorder.f.x && afterBorder.f.y === beforeBorder.f.y, { beforeBorder, afterBorder });

  // clicking an unselected frame's title bar (.fhead) also selects it without moving contents
  await page.mouse.click(insidePt.x, insidePt.y);
  const headPt = await el(page, (b) => {
    const r = b.shadowRoot.querySelector('.frame .fhead').getBoundingClientRect();
    const y = r.top + r.height / 2;
    for (let x = r.left + 20; x < r.right - 36; x += 20) {
      const h = b.shadowRoot.elementFromPoint(x, y);
      if (h && h.closest && h.closest('.fhead')) return { x, y };
    }
    return { x: r.left + r.width / 2, y };
  });
  const beforeHead = await getGeom();
  await page.mouse.click(headPt.x, headPt.y);
  const afterHead = await getGeom();
  check('0.23.0 Clicking an unselected frame title selects the frame without moving contents',
    afterHead.selFrame === beforeHead.f.id && afterHead.sel === null
    && JSON.stringify(afterHead.boxes) === JSON.stringify(beforeHead.boxes)
    && afterHead.f.x === beforeHead.f.x && afterHead.f.y === beforeHead.f.y, { headPt, beforeHead, afterHead });

  if (!afterHead.selFrame) await el(page, (b, id) => b._selectFrame(id), beforeBorder.f.id);

  // helper to drag the selected frame via .fbdrag
  const dragBar = async (dx, dy) => {
    const pt = await el(page, (b) => {
      const r = b._$.framebar.querySelector('.fbdrag').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.down();
    await page.mouse.move(pt.x + dx, pt.y + dy, { steps: 6 });
    await page.mouse.up();
  };

  // Move frame alone button: toggles on, moves frame without moving box inside
  await fbq(page, '.framebar [data-act="frame-alone"]').click();
  const alonePressed = await fbq(page, '.framebar [data-act="frame-alone"]').getAttribute('aria-pressed');
  const beforeAlone = await getGeom();
  await dragBar(50, 30);
  const afterAlone = await getGeom();
  check('0.23.0 Move frame alone button moves the frame while boxes inside stay put',
    alonePressed === 'true' && afterAlone.f.x === beforeAlone.f.x + 50 && afterAlone.f.y === beforeAlone.f.y + 30
    && afterAlone.boxes[2].x === beforeAlone.boxes[2].x && afterAlone.boxes[2].y === beforeAlone.boxes[2].y,
    { alonePressed, beforeAlone, afterAlone });

  // toggle Move frame alone back off, then Alt-drag moves frame alone
  await fbq(page, '.framebar [data-act="frame-alone"]').click();
  const beforeAlt = await getGeom();
  await page.keyboard.down('Alt');
  await dragBar(-30, -20);
  await page.keyboard.up('Alt');
  const afterAlt = await getGeom();
  check('0.23.0 Alt-drag moves the frame alone even when the toggle is off',
    !afterAlt.alone && afterAlt.f.x === beforeAlt.f.x - 30 && afterAlt.f.y === beforeAlt.f.y - 20
    && afterAlt.boxes[2].x === beforeAlt.boxes[2].x && afterAlt.boxes[2].y === beforeAlt.boxes[2].y,
    { beforeAlt, afterAlt });

  // normal drag (toggle off, no Alt) moves the frame and box inside together
  const beforeWith = await getGeom();
  await dragBar(40, 20);
  const afterWith = await getGeom();
  check('0.23.0 Normal drag moves the frame and boxes inside together',
    afterWith.f.x === beforeWith.f.x + 40 && afterWith.f.y === beforeWith.f.y + 20
    && afterWith.boxes[2].x === beforeWith.boxes[2].x + 40 && afterWith.boxes[2].y === beforeWith.boxes[2].y + 20,
    { beforeWith, afterWith });

  // keyboard resize: Shift+Arrow widens/tallens, Undo restores; focused .fh-w + ArrowLeft expands left edge; Escape deselects
  const beforeKey = await getGeom();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  const afterShift = await getGeom();
  check('0.23.0 Keyboard Shift+Arrow resizes the selected frame',
    afterShift.f.w === beforeKey.f.w + 20 && afterShift.f.h === beforeKey.f.h + 20, { beforeKey, afterShift });
  await el(page, (b) => b._undo());
  const afterUndo = await getGeom();
  check('0.23.0 Undo restores the frame size after keyboard resize',
    afterUndo.f.w === beforeKey.f.w + 20 && afterUndo.f.h === beforeKey.f.h, { beforeKey, afterUndo });
  await el(page, (b) => { const h = b._$.frameov.querySelector('.fh[data-dir="w"]'); if (h) h.focus(); });
  await page.keyboard.press('ArrowLeft');
  const afterHandleKey = await getGeom();
  check('0.23.0 Arrow key on a focused resize handle moves that edge',
    afterHandleKey.f.x === afterUndo.f.x - 20 && afterHandleKey.f.w === afterUndo.f.w + 20, { afterUndo, afterHandleKey });

  // rename via framebar button: Escape cancels, Enter commits
  await fbq(page, '.framebar [data-act="frame-rename"]').click();
  await fbq(page, '.framebar input.ftin').fill('Discarded title');
  await page.keyboard.press('Escape');
  await el(page, (b) => new Promise((r) => setTimeout(r, 40)));
  const afterEscRename = await getGeom();
  await fbq(page, '.framebar [data-act="frame-rename"]').click();
  await fbq(page, '.framebar input.ftin').fill('Power & Doors');
  await page.keyboard.press('Enter');
  await el(page, (b) => new Promise((r) => setTimeout(r, 40)));
  const afterEnterRename = await getGeom();
  check('0.23.0 Frame rename cancels on Escape and saves on Enter',
    afterEscRename.f.title !== 'Discarded title' && afterEnterRename.f.title === 'Power & Doors',
    { afterEscRename: afterEscRename.f.title, afterEnterRename: afterEnterRename.f.title });

  await page.keyboard.press('Escape');
  check('0.23.0 Escape deselects the frame', (await getGeom()).selFrame === null);
  check('0.23.0 Frames: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.23.0 (1c): Undo for edits made in Home Assistant's editor (automations, scripts, scenes) — opening the editor
// keeps the stored config and starts a Before-a-change snapshot in the background without blocking the drawer;
// several saves in one editor session coalesce into one Recorder note step; Undo restores pre-open config and Redo
// reapplies the latest save; the board's own Writer.saveConfig calls (including Undo/Redo) are ignored; closing a
// non-tab drawer stops watching so later outside edits trigger the changed-since check; newtab keeps watching;
// YAML-only items with no stored config record nothing and report no error
test('0.23.0 Editor undo: automation, script and scene edits, background snapshot, coalescing, Undo/Redo, and ignoring board saves', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);

  const AUTO_K = 'automation.garage_left_open';
  const aid = fake.states.get(AUTO_K).attributes.id;
  const origAuto = JSON.parse(JSON.stringify(fake.autos[aid]));

  // clear any open/first snapshot and block snapshot_take with a gate to prove the editor never waits for it
  let goSnap;
  fake.snapAsked = [];
  fake.snaps = [];
  fake.snapGate = new Promise((r) => { goSnap = r; });
  await el(page, (b) => { b._snaps._first = null; b._snaps._opened = null; b._snaps._failed = null; b._undoStack = []; b._redoStack = []; b._renderUndo(); });

  // 1. Open automation in Home Assistant's editor drawer while snapshot is blocked
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k), true), AUTO_K);
  const drawerOpenNow = await el(page, (b) => !b._$.drawer.hidden && b._dw.state && b._dw.state.mode === 'frame');
  const bgSnapStarted = await until(() => ((fake.snapAsked || []).includes('write')) || null, 4000).catch(() => null);
  check('0.23.0 Editor opens immediately while background snapshot starts without blocking',
    drawerOpenNow && !!bgSnapStarted && (fake.snaps || []).length === 0, { drawerOpenNow, snapAsked: fake.snapAsked, snaps: (fake.snaps || []).length });

  // 2. Two saves in the same editor session while snapshot is STILL blocked -> coalesce into ONE undo step
  const cfg1 = Object.assign({}, origAuto, { alias: 'Garage: editor save 1' });
  const cfg2 = Object.assign({}, origAuto, { alias: 'Garage: editor save 2' });
  await fake.api('POST', 'config/automation/config/' + aid, cfg1);
  await until(() => el(page, (b) => (b._undoStack.length >= 1) || null), 5000).catch(() => null);
  await fake.api('POST', 'config/automation/config/' + aid, cfg2);
  await until(() => el(page, (b, [k, a]) => { const w = b._ew.get(k); return (w && w.last && w.last.alias === a) || null; }, ['automation:' + aid, cfg2.alias]), 5000).catch(() => null);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.chain) await w.chain; }, 'automation:' + aid);
  const afterTwoSaves = await el(page, (b) => ({
    undoLen: b._undoStack.length,
    text: b._undoStack[0] ? b._undoStack[0].text : '',
    redoLen: b._redoStack.length,
  }));
  check('0.23.0 Two saves in one editor session coalesce into one Undo step (even before snapshot finishes)',
    afterTwoSaves.undoLen === 1 && /Edit /.test(afterTwoSaves.text) && afterTwoSaves.redoLen === 0, afterTwoSaves);

  // release snapshot gate and confirm the background Before-a-change snapshot lands
  goSnap();
  fake.snapGate = null;
  const landed = await until(() => (fake.snaps || []).find((x) => x.meta.reason === 'write') || null, 5000).catch(() => null);
  check('0.23.0 Background snapshot lands as Before a change (reason write)',
    !!landed && landed.meta.reason === 'write' && landed.meta.cause === 'automation.edit', landed && landed.meta);

  // 3. Undo restores original pre-open config; Redo reapplies save 2; NEITHER records an extra step while drawer is open
  await el(page, (b) => b._undo());
  await fake.idle(250);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.chain) await w.chain; }, 'automation:' + aid);
  const afterUndo = await el(page, (b) => ({ undoLen: b._undoStack.length, redoLen: b._redoStack.length }));
  check('0.23.0 Undo restores config from before opening and does not re-record itself while drawer is open',
    fake.autos[aid].alias === origAuto.alias && afterUndo.undoLen === 0 && afterUndo.redoLen === 1,
    { alias: fake.autos[aid].alias, want: origAuto.alias, afterUndo });

  await el(page, (b) => b._redo());
  await fake.idle(250);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.chain) await w.chain; }, 'automation:' + aid);
  const afterRedo = await el(page, (b) => ({ undoLen: b._undoStack.length, redoLen: b._redoStack.length }));
  check('0.23.0 Redo reapplies latest editor save and does not re-record itself while drawer is open',
    fake.autos[aid].alias === cfg2.alias && afterRedo.undoLen === 1 && afterRedo.redoLen === 0,
    { alias: fake.autos[aid].alias, want: cfg2.alias, afterRedo });

  // 4. Board's own Writer.saveConfig while watching records NOTHING extra (clear stack first so coalescing can't hide a false record)
  await el(page, (b) => { b._undoStack = []; b._redoStack = []; b._renderUndo(); });
  const cfgBoard = Object.assign({}, origAuto, { alias: 'Garage: saved by board' });
  await el(page, (b, [id, cfg]) => b._w.saveConfig('automation', id, cfg), [aid, cfgBoard]);
  await fake.idle(250);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.chain) await w.chain; }, 'automation:' + aid);
  const undoAfterBoard = await el(page, (b) => b._undoStack.length);
  check('0.23.0 Board\'s own Writer.saveConfig while watching records no extra Undo step',
    undoAfterBoard === 0 && fake.autos[aid].alias === cfgBoard.alias,
    { undoAfterBoard, alias: fake.autos[aid].alias });

  // 5. Save a new editor edit, close drawer, then edit elsewhere -> not recorded and Undo warns changed since
  const cfg3 = Object.assign({}, origAuto, { alias: 'Garage: editor save 3' });
  await fake.api('POST', 'config/automation/config/' + aid, cfg3);
  await until(() => el(page, (b, n) => (b._undoStack.length > n) || null, undoAfterBoard), 5000).catch(() => null);
  await el(page, (b) => b._closeDrawer());
  await until(() => el(page, (b, k) => !b._ew.get(k) || null, 'automation:' + aid), 2000).catch(() => null);
  await fake.idle(200);
  const undoAfterClose = await el(page, (b) => b._undoStack.length);
  const cfgElsewhere = Object.assign({}, origAuto, { alias: 'Garage: edited elsewhere' });
  await fake.api('POST', 'config/automation/config/' + aid, cfgElsewhere);
  await fake.idle(250);
  const undoAfterElsewhere = await el(page, (b) => b._undoStack.length);
  await el(page, (b) => b._undo());
  const warnToast = await el(page, (b) => (b._$.toast.hidden ? '' : b._$.toast.textContent));
  check('0.23.0 Edit made elsewhere after closing drawer is not recorded and Undo warns',
    undoAfterElsewhere === undoAfterClose && /changed since, somewhere else/i.test(warnToast)
    && fake.autos[aid].alias === cfgElsewhere.alias,
    { undoAfterClose, undoAfterElsewhere, warnToast, alias: fake.autos[aid].alias });

  // 6. Script editor (script.reload) while drawer is open
  const SCR_K = 'script.close_garage', soid = 'close_garage';
  const origScr = JSON.parse(JSON.stringify(fake.scripts[soid]));
  await el(page, (b) => { b._undoStack = []; b._redoStack = []; b._renderUndo(); });
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k), true), SCR_K);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.ready) await w.ready; }, 'script:' + soid);
  const scr2 = Object.assign({}, origScr, { alias: 'Close garage edited' });
  await fake.api('POST', 'config/script/config/' + soid, scr2);
  await until(() => el(page, (b) => (b._undoStack.length >= 1) || null), 4000).catch(() => null);
  const scrStack = await el(page, (b) => b._undoStack.length);
  if (scrStack >= 1) await el(page, (b) => b._undo());
  await el(page, (b) => b._closeDrawer());
  check('0.23.0 Script editor edit via script.reload is recorded and undone',
    scrStack === 1 && fake.scripts[soid].alias === origScr.alias, { scrStack, alias: fake.scripts[soid].alias, orig: origScr.alias });

  // 7. Scene editor (scene_reloaded) while drawer is open
  const SC_K = 'scene.garage_evening', scid = 'sc_ev1';
  const origScene = { id: scid, name: 'Garage evening', entities: { 'light.garage': { state: 'on' } } };
  fake.sceneCfgs = Object.assign({}, fake.sceneCfgs || {}, { [scid]: JSON.parse(JSON.stringify(origScene)) });
  fake.entities.set(SC_K, { entity_id: SC_K, id: 'fbsc1', platform: 'homeassistant', unique_id: scid, labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Garage evening', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  await fake.setState(SC_K, 'scening', { id: scid, friendly_name: 'Garage evening', entity_id: ['light.garage'] });
  await el(page, async (b, l) => { b._store.changed('reg'); await b._reload(); await b._open(l, true); b._undoStack = []; b._redoStack = []; b._renderUndo(); }, lid);
  await el(page, (b, k) => b._editItem(b._model.nodes.get(k)), SC_K);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.ready) await w.ready; }, 'scene:' + scid);
  const sc2 = Object.assign({}, origScene, { name: 'Garage evening edited' });
  await fake.api('POST', 'config/scene/config/' + scid, sc2);
  await until(() => el(page, (b) => (b._undoStack.length >= 1) || null), 4000).catch(() => null);
  const scStack = await el(page, (b) => b._undoStack.length);
  if (scStack >= 1) await el(page, (b) => b._undo());
  await el(page, (b) => b._closeDrawer());
  check('0.23.0 Scene editor edit via scene_reloaded is recorded and undone',
    scStack === 1 && fake.sceneCfgs[scid].name === origScene.name, { scStack, name: fake.sceneCfgs[scid].name, orig: origScene.name });

  // 8. Open in a new tab keeps watching even after closing the drawer
  await page.evaluate(() => { window.__fbOrigOpen = window.open; window.open = () => null; });
  await el(page, (b) => { b._undoStack = []; b._redoStack = []; b._renderUndo(); });
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k), true), SCR_K);
  await el(page, async (b, k) => { const w = b._ew.get(k); if (w && w.ready) await w.ready; }, 'script:' + soid);
  await fbq(page, '.drawer [data-act="newtab"]').click();
  await el(page, (b) => b._closeDrawer());
  await fake.api('POST', 'config/script/config/' + soid, Object.assign({}, origScr, { alias: 'Edited in new tab' }));
  await until(() => el(page, (b) => (b._undoStack.length >= 1) || null), 4000).catch(() => null);
  const tabStack = await el(page, (b) => b._undoStack.length);
  await page.evaluate(() => { window.open = window.__fbOrigOpen; });
  check('0.23.0 Open in a new tab keeps watching after drawer closes', tabStack === 1, tabStack);

  // 9. YAML-only automation (has runtime config in autoByEntity, no stored config in autos): records nothing and logs no error
  const YAML_K = 'automation.garage_yaml_only';
  fake.autoByEntity[YAML_K] = { id: 'yaml_only_uid', alias: 'Garage YAML only', triggers: [], conditions: [], actions: [] };
  fake.entities.set(YAML_K, { entity_id: YAML_K, id: 'fbyaml1', platform: 'automation', unique_id: 'yaml_only_uid', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Garage YAML only', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  await fake.setState(YAML_K, 'on', { id: 'yaml_only_uid', friendly_name: 'Garage YAML only' });
  await el(page, async (b, l) => { b._store.changed('reg'); await b._reload(); await b._open(l, true); }, lid);
  const errsBeforeYaml = await el(page, (b) => b._ha.errors.length);
  await el(page, (b, k) => b._openItem(b._model.nodes.get(k), true), YAML_K);
  await fake.idle(250);
  const yamlRes = await el(page, (b) => ({ watching: !!b._ew.get('automation:yaml_only_uid'), errs: b._ha.errors.length }));
  await el(page, (b) => b._closeDrawer());
  check('0.23.0 YAML-only item has no stored config: nothing watched, no error reported',
    !yamlRes.watching && yamlRes.errs === errsBeforeYaml, { errsBeforeYaml, yamlRes });

  check('0.23.0 Editor undo: no unknown calls and no errors', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

// 0.23.1 Arrange knew nothing of frames: every box was laid out again as if there were none, so framed boxes left
// their frames. Now each frame's boxes are laid out inside it (the frame grows to hold them) and the rest clear of
// the frames; and a frame's bar has Arrange inside, for its boxes alone
test('0.23.1 Arrange keeps framed boxes in their frames; Arrange inside a frame', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // a frame around the two helpers, wherever they are
  const fid = await el(page, (b) => {
    const L = b._layout(b._model.label), ns = ['timer.garage_open', 'input_boolean.garage_auto_close'].map((k) => b._model.nodes.get(k));
    const x0 = Math.min(...ns.map((n) => n.x)) - 30, y0 = Math.min(...ns.map((n) => n.y)) - 60;
    const x1 = Math.max(...ns.map((n) => n.x + n.w)) + 30, y1 = Math.max(...ns.map((n) => n.y + n.h)) + 30;
    // far from where Arrange would put them on its own: ignoring the frame can't look right by chance
    b._freeze(L);
    ns.forEach((n) => { L.nodes[n.key] = { x: n.x + 1500, y: n.y + 900 }; });
    const f = { id: 'fr1', title: 'Helpers', x: x0 + 1500, y: y0 + 900, w: x1 - x0, h: y1 - y0 };
    L.frames.push(f); b._place(); b._render();
    return f.id;
  });
  const where = () => el(page, (b, id) => {
    const L = b._layout(b._model.label), f = L.frames.find((x) => x.id === id);
    const nodes = [...b._model.nodes.values()].filter((n) => !n.key.startsWith('tool:'));
    const centreIn = (n) => n.x + n.w / 2 >= f.x && n.x + n.w / 2 <= f.x + f.w && n.y + n.h / 2 >= f.y && n.y + n.h / 2 <= f.y + f.h;
    const whollyIn = (n) => n.x >= f.x && n.y >= f.y && n.x + n.w <= f.x + f.w && n.y + n.h <= f.y + f.h;
    const touches = (n) => n.x < f.x + f.w && n.x + n.w > f.x && n.y < f.y + f.h && n.y + n.h > f.y;
    return { inside: nodes.filter(centreIn).map((n) => n.key).sort(), whole: nodes.filter(centreIn).every(whollyIn), intruders: nodes.filter((n) => !centreIn(n) && touches(n)).map((n) => n.key), f: { x: f.x, y: f.y, w: f.w, h: f.h } };
  }, fid);
  const before = await where();
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="arr-go"]').click();
  await sleep(500);
  const after = await where();
  check('0.23.1 Arrange: the boxes in a frame stay in it, wholly inside', after.inside.join() === before.inside.join() && after.whole, { before, after });
  check('0.23.1 ... and nothing else is laid out over the frame', after.intruders.length === 0, after);
  // move the frame's boxes apart by hand, then Arrange inside: only they move, back inside, and one Undo puts them back
  const moved = await el(page, (b) => { const L = b._layout(b._model.label); b._freeze(L); L.nodes['timer.garage_open'].x += 900; const o = JSON.stringify(L.nodes['cover.garage_door']); b._place(); b._render(); return o; });
  await el(page, (b, id) => b._selectFrame(id), fid);
  await fbq(page, '.framebar [data-act="frame-arrange"]').click();
  await sleep(300);
  const inside = await where();
  const other = await el(page, (b) => JSON.stringify(b._layout(b._model.label).nodes['cover.garage_door']));
  check('0.23.1 Arrange inside: the frame\'s boxes are laid out inside it again', inside.inside.includes('input_boolean.garage_auto_close') && inside.whole, inside);
  check('0.23.1 ... and nothing outside the frame moves', other === moved, { other, moved });
  const undone = await el(page, (b) => { b._undo(); return b._layout(b._model.label).nodes['timer.garage_open'].x; });
  check('0.23.1 ... one Undo takes it back', undone > inside.f.x + inside.f.w, undone);
  check('0.23.1 Arrange with frames: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// Edit on a box, once the box is on the board (the board may be drawing the function again after a registry change)
const editBox = (page, k) => until(() => el(page, (bb, key) => { const n = bb._model && bb._model.nodes.get(key); if (!n) return null; bb._openTune(n); return true; }, k), 8000);

// 0.24.0 the Tune panel: Edit on an automation opens it (Home Assistant's editor one click away); a duration, a switch
// and a service's number edited in place; Try in sandbox runs the unsaved values and its ← comes back to them; closing
// keeps them (said so); Save writes only what changed (the rest exactly as it was, key order and all), as one undo step;
// Undo puts it back and the panel follows; Organize only can't save; a change made elsewhere meanwhile is never saved over
test('0.24.0 Tune panel: edit in place, Try in sandbox and back, Save and Undo, a change elsewhere, Organize only', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_tune';
  const orig = {
    alias: 'Bed light: motion off', description: 'Off a while after the motion stops.', mode: 'restart',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    conditions: [{ condition: 'state', entity_id: 'cover.garage_door', state: 'closed' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }, { delay: { seconds: 30 } }, { action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 40 } }],
  };
  await addPiece(page, fake, K, JSON.parse(JSON.stringify(orig)), [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  const uid = 'fbfb_tune', stored0 = JSON.stringify(fake.autos[uid]);
  await el(page, (b) => { b._undoStack = []; b._redoStack = []; b._renderUndo(); });

  // the box's bar: Edit (Home Assistant's editor), Tune, Runs, More
  await until(() => el(page, (bb, k) => { if (!bb._model || !bb._model.nodes.has(k)) return null; bb._select(k); return true; }, K), 8000);
  await panelFor(page);
  const barActs = await el(page, (bb) => ({ float: !!bb.shadowRoot.querySelector('.nodebar'), acts: [...bb._$.drawer.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join(), primary: [...bb._$.drawer.querySelectorAll('.iacts .fbb-primary')].map((x) => x.dataset.act).join(), tabs: [...bb._$.drawer.querySelectorAll('.itabs [role="tab"]')].map((x) => x.dataset.v).join() }));
  check('0.24.0 (0.37.0) a box\'s actions are the panel\'s: Open in Home Assistant (no longer the main one: Edit is a tab), the one or two used most, and More; Edit and Runs are its tabs; no bar floats on the box', !barActs.float && /^open,toggle(,test)?,node-more$/.test(barActs.acts) && barActs.primary === '' && barActs.tabs === 'overview,tune,history,uses', barActs);
  await fbq(page, '.drawer .iacts [data-act="open"]').click();
  const edited = await until(() => el(page, (bb) => (bb._dw.is('frame') && bb._dw.state.url) || null), 5000).catch(() => null);
  check('0.24.0 Edit opens Home Assistant\'s editor, as before 0.24.0', /\/config\/automation\/edit\/fbfb_tune/.test(edited || ''), edited);
  await el(page, (bb) => bb._closeDrawer());
  await el(page, (bb, k) => bb._select(k), K);
  await barAct(page, 'tune');
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const first = await el(page, (b) => ({
    title: b._$.drawer.querySelector('.dtitle').textContent, status: (b._$.drawer.querySelector('.dhead .fbtag') || {}).textContent,
    heads: [...b._$.drawer.querySelectorAll('.tune .tgrp h4')].map((h) => h.textContent),
    lines: [...b._$.drawer.querySelectorAll('.tune .tline')].map((x) => [...x.querySelector('.tlt').childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join('')),
    knobs: [...b._$.drawer.querySelectorAll('.tune .tline .tk')].map((x) => x.dataset.fp.split('|')[1]),
    quiet: b._$.drawer.querySelectorAll('.tune .tline.quiet').length, pins: [...b._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const l = x.lastElementChild; return l.matches('.tpin[data-act="tune-pin"]') ? l.getAttribute('aria-pressed') : 'none'; }).join(), inline: b._$.drawer.querySelectorAll('.tune .tline .tlt .tpin').length,
    unit: (b._$.drawer.querySelector('.tune .tline .tnumk .tu') || {}).textContent, lead: (b._$.drawer.querySelector('.tune .tleadl') || {}).textContent,
    save: (b._$.drawer.querySelector('[data-act="tune-save"]') || {}).disabled, why: (b._$.drawer.querySelector('.tfoot .dreason') || {}).textContent,
    old: b._$.drawer.querySelectorAll('.tune .tnav, .tune [data-act="tune-fold"], .tune [data-act="tune-cfg"], .tune [data-act="tune-runs"], .tune [data-act="tune-ha"], .tune .tstep, .tune .fbsw').length,
    frame: !!b._$.drawer.querySelector('iframe'), add: !!b._$.drawer.querySelector('.tune [data-act="tune-add"]'), sets: b._$.drawer.querySelectorAll('.tune .tsets, .tune .tfld').length,
  }));
  // 0.37.0 (the Tune rework): the automation read as sentences, its numbers and times controls in them
  check('0.37.0 Tune reads as what it does: When, Only if and Then, each step a sentence (0.29.0: a list of values under YAML\'s words)',
    first.heads.join('|') === 'When|Only if|Then' && first.lines.length === 5 && first.lines[0] === 'Movement Backyard has been off for []' && /closed/i.test(first.lines[1]) && first.lines[3] === 'Wait []' && /Bed light, brightness pct \[\]$/i.test(first.lines[4]), first);
  // (0.37.0rc2) one pin a line, the last thing on it (a column down the right edge), none inside the sentence
  check('0.37.0 ... a control where each number and time is, in the order it happens, with its unit; every line has one pin, at its right edge; a step with nothing to tune is a quiet line',
    first.knobs.join() === [['triggers', 0, 'for'], ['actions', 1, 'delay'], ['actions', 2, 'data', 'brightness_pct']].map((x) => JSON.stringify(x)).join() && first.pins === 'false,false,false,false,false' && first.inline === 0 && first.quiet === 2 && first.unit === '%', first);
  check('0.37.0 ... its name and status at the top; none of the buttons the panel has already, no folds, no Configure, no step switches; its name, description and run mode under Settings (b10: always there)',
    first.title === 'Bed light: motion off' && first.status === 'On' && first.old === 0 && !first.frame && first.add && first.sets === 4 && /Change a value where it is/.test(first.lead), first);
  check('0.24.0 ... Save is off until something changes, and says why', first.save && /Nothing changed/.test(first.why), first);

  // a duration (the trigger's for), a step switched off (the condition), a service's number (brightness)
  const inp = (pathArr, extra = '') => `.tune [data-p='${JSON.stringify(pathArr)}']${extra}`;
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const dur0 = await el(page, (bb, sel) => { const g = bb._$.drawer.querySelector(sel).closest('.tdur'), n = g.querySelector('[data-u="n"]'), u = g.querySelector('[data-u="unit"]'); return { one: g.classList.contains('tdone'), n: n && n.value, unit: u && u.value, boxes: g.querySelectorAll('input').length }; }, inp(['triggers', 0, 'for']));
  check('0.37.0 a duration is one number and its unit (0.24.0: always hours, minutes and seconds)', dur0.one && dur0.n === '5' && dur0.unit === 'm' && dur0.boxes === 1 && await put(inp(['triggers', 0, 'for'], '[data-u="n"]'), '10'), dur0);
  const cm = await stepMenu(page, ['conditions', 0]);
  check('0.37.0 a step is switched off from its own menu (0.24.0: a switch on every step)', cm.filter((x) => x.act === 'tune-on').length === 1 && /Switch this step off/.test(cm.find((x) => x.act === 'tune-on').text), cm);
  await stepAct(page, ['conditions', 0], 'tune-on');
  await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].draft.conditions[0].enabled === false) || null), 3000);
  check('0.24.0 a service\'s number is tuned in place', await put(inp(['actions', 2, 'data', 'brightness_pct']), '60'), null);
  const mid = await el(page, (bb) => ({ draft: bb._tune.cur.items[0].draft, count: (bb._$.drawer.querySelector('.tfoot .tcount') || {}).textContent, save: bb._$.drawer.querySelector('[data-act="tune-save"]').disabled, ed: bb._$.drawer.querySelectorAll('.tune .tk.ed').length, off: bb._$.drawer.querySelectorAll('.tune .tline.off').length, tag: (bb._$.drawer.querySelector('.tune .tline.off .fbtag') || {}).textContent, menu: null }));
  mid.menu = await stepMenu(page, ['conditions', 0]);
  check('0.24.0 ... each written the way it was (a "HH:MM:SS" duration stays one), the switch as enabled: false', mid.draft.triggers[0].for === '00:10:00' && mid.draft.conditions[0].enabled === false && mid.draft.actions[2].data.brightness_pct === 60, mid.draft);
  check('0.24.0 ... the count of changes, Save on, what\'s edited marked, the step off said Off with the way to switch it on again', /3 changes/.test(mid.count) && !mid.save && mid.ed === 2 && mid.off === 1 && mid.tag === 'Off' && /Switch this step on/.test((mid.menu.find((x) => x.act === 'tune-on') || {}).text), mid);

  // Try in sandbox: the unsaved values run; ← comes back with them
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const sb = await el(page, (bb, k) => { const it = bb._sbx.eng.items.get(k); return { cfg: it && it.cfg, back: !!bb._$.drawer.querySelector('.dhead [data-act="tune-back"]'), toast: bb._$.toast.hidden ? '' : bb._$.toast.textContent }; }, K);
  check('0.24.0 Try in sandbox runs the unsaved values in place of the saved config', sb.cfg && sb.cfg.triggers[0].for === '00:10:00' && sb.cfg.conditions[0].enabled === false && sb.cfg.id === uid, sb.cfg);
  check('0.24.0 ... with a way back to the changes, and no "not saved" toast for its own sandbox', sb.back && !/aren't saved/.test(sb.toast), sb);
  await fbq(page, '.drawer [data-act="tune-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tdur')) || null), 8000);
  const back = await el(page, (bb) => ({ draft: bb._tune.cur.items[0].draft, count: (bb._$.drawer.querySelector('.tfoot .tcount') || {}).textContent, m: bb._$.drawer.querySelector('.tune .tdur [data-u="n"]').value }));
  check('0.24.0 ... ← brings the panel back with the changes as they were', back.draft.triggers[0].for === '00:10:00' && /3 changes/.test(back.count) && back.m === '10', back);

  // closed with changes: kept, and said so; opened again, they're there
  await fbq(page, '.drawer .dhead [data-act="close"]').click();
  const kept = await el(page, (bb, k) => ({ toast: bb._$.toast.hidden ? '' : bb._$.toast.textContent, has: bb._tune.drafts.has(k) }), K);
  check('0.24.0 closing with unsaved changes keeps them, and says so with a way back', /aren't saved yet/.test(kept.toast) && /Open/.test(kept.toast) && kept.has, kept);
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].draft) || null), 8000);
  check('0.24.0 ... opened again, the changes are there', await el(page, (bb) => bb._tune.cur.items[0].draft.triggers[0].for === '00:10:00'), null);

  // Save: only what changed, as one undo step
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => (fake.autos[uid].triggers[0].for === '00:10:00') || null, 8000);
  const want = JSON.parse(stored0); want.triggers[0].for = '00:10:00'; want.conditions[0].enabled = false; want.actions[2].data.brightness_pct = 60;
  check('0.24.0 Save writes what changed and everything else exactly as it was read (keys, their order, the mapping delay)', JSON.stringify(fake.autos[uid]) === JSON.stringify(want), fake.autos[uid]);
  const after = await until(() => el(page, (bb) => (bb._undoStack.length && !bb._tune.drafts.size && { top: bb._undoStack[bb._undoStack.length - 1].text, n: bb._undoStack.length, save: bb._$.drawer.querySelector('[data-act="tune-save"]').disabled }) || null), 5000);
  check('0.24.0 ... one undo step, named for it; the panel shows no changes now', !!after && after.n === 1 && /Edit Bed light: motion off/.test(after.top) && after.save, after);
  await el(page, (bb) => bb._undo());
  await until(() => (JSON.stringify(fake.autos[uid]) === stored0) || null, 8000);
  check('0.24.0 Undo puts the saved config back exactly', JSON.stringify(fake.autos[uid]) === stored0, fake.autos[uid]);
  await fake.emit('automation_reloaded', {});
  const followed = await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].base.triggers[0].for === '00:05:00' && bb._$.drawer.querySelector('.tune .tdur [data-u="n"]').value === '5') || null), 6000).catch(() => null);
  check('0.24.0 ... and the panel follows what\'s stored', !!followed, await el(page, (bb) => bb._tune.cur && bb._tune.cur.items[0].base.triggers[0]));

  // a change made elsewhere while changes are pending: never saved over
  await put(inp(['actions', 1, 'delay'], '[data-u="n"]'), '45');
  await api(page, 'POST', 'config/automation/config/' + uid, Object.assign({}, JSON.parse(stored0), { alias: 'Bed light: changed elsewhere' }));
  await fake.emit('automation_reloaded', {});
  const stale = await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].stale && { note: (bb._$.drawer.querySelector('.tune .twarn') || {}).textContent, save: bb._$.drawer.querySelector('[data-act="tune-save"]').disabled }) || null), 6000).catch(() => null);
  check('0.24.0 changed somewhere else since: said so, and Save is off', !!stale && /changed somewhere else/i.test(stale.note) && stale.save, stale);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  const fresh = await until(() => el(page, (bb) => (bb._tune.cur && !bb._tune.cur.items[0].stale && bb._tune.cur.items[0].base.alias === 'Bed light: changed elsewhere' && bb._tune.cur.items[0].base) || null), 6000).catch(() => null);
  check('0.24.0 ... Discard shows what\'s stored now', !!fresh, fresh);
  check('0.24.0 ... nothing was saved over it', fake.autos[uid].alias === 'Bed light: changed elsewhere' && fake.autos[uid].actions[1].delay.seconds === 30, fake.autos[uid]);
  // and one changed elsewhere with nothing heard of it (no reload event): Save looks before it writes
  await put(inp(['actions', 1, 'delay'], '[data-u="n"]'), '50');
  fake.autos[uid] = Object.assign({}, JSON.parse(JSON.stringify(fake.autos[uid])), { alias: 'Bed light: changed unheard' });
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  const unheard = await until(() => el(page, (bb) => (bb._tune.cur && bb._tune.cur.items[0].stale) || null), 6000).catch(() => null);
  check('0.24.0 ... Save reads what\'s stored first: changed with nothing heard, it isn\'t saved over either', !!unheard && fake.autos[uid].alias === 'Bed light: changed unheard' && fake.autos[uid].actions[1].delay.seconds === 30, fake.autos[uid]);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  await until(() => el(page, (bb) => (bb._tune.cur && !bb._tune.cur.items[0].stale && bb._tune.cur.items[0].base.alias === 'Bed light: changed unheard') || null), 6000).catch(() => null);

  // Organize only: tune and try, not save
  await el(page, (bb) => { bb._fbMode = 'organise'; });
  await put(inp(['triggers', 0, 'for'], '[data-u="n"]'), '7');
  const org = await el(page, (bb) => ({ save: bb._$.drawer.querySelector('[data-act="tune-save"]').disabled, why: (bb._$.drawer.querySelector('.tfoot .dreason') || {}).textContent, tryOn: !!bb._$.drawer.querySelector('[data-act="tune-try"]') }));
  check('0.24.0 Organize only: Try in sandbox still there, Save off with the reason', org.save && /Full manager/.test(org.why) && org.tryOn, org);
  await el(page, (bb) => { bb._fbMode = 'full'; bb._tuneDiscard(); });

  // Edit, the panel's own (0.37.0: Tune has no second one): the editor in the drawer; nothing pending, no toast
  await fbq(page, '.drawer .iacts [data-act="open"]').click();
  const ha = await until(() => el(page, (bb) => (bb._dw.is('frame') && { url: bb._dw.state.url, toast: bb._$.toast.hidden ? '' : bb._$.toast.textContent }) || null), 5000);
  check('0.24.0 (0.37.0) Edit from Tune opens Home Assistant\'s editor in the drawer, watched for Undo', /\/config\/automation\/edit\/fbfb_tune/.test(ha.url) && !/aren't saved/.test(ha.toast) && !!(await el(page, (bb) => !!bb._ew.get('automation:fbfb_tune'))), ha);
  // 0.24.0's drawer service: Problems opened over the editor ends its watch (it stayed on before)
  await el(page, (bb) => bb._openProblems());
  await until(() => el(page, (bb) => !bb._ew.get('automation:fbfb_tune') || null), 4000).catch(() => null);
  check('0.24.0 the drawer service: opening Problems over Home Assistant\'s editor ends the editor\'s watch', await el(page, (bb) => bb._dw.is('problems') && !bb._ew.get('automation:fbfb_tune')), null);
  check('0.24.0 Tune panel: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.24.0 a blueprint automation is tuned by its inputs (the blueprint's own selectors), tried in the sandbox with Home
// Assistant filling the blueprint in, saved as inputs; one set up in YAML is shown and can't be changed
test('0.24.0 Tune panel: a blueprint\'s inputs, and one set up in YAML', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const BP = 'automation.backyard_motion_light';
  const e = fake.entities.get(BP); e.labels = (e.labels || []).concat(lid);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, BP), 8000);
  const asked = [];
  fake.bpSubstitute = (m) => { asked.push(m); return { substituted_config: { triggers: [{ trigger: 'state', entity_id: m.input.motion_entity, from: 'off', to: 'on' }], actions: [{ action: 'light.turn_on', target: m.input.light_target }, { delay: m.input.no_motion_wait }], mode: 'restart' } }; };
  await editBox(page, BP);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tbpf')) || null), 8000);
  const v = await el(page, (bb) => ({ note: (bb._$.drawer.querySelector('.tune .tnote') || {}).textContent, labels: [...bb._$.drawer.querySelectorAll('.tune .town .tbpf .fbl')].map((x) => x.textContent), pins: bb._$.drawer.querySelectorAll('.tune .town .tbpf [data-act="tune-pin"]').length,
    lines: bb._$.drawer.querySelectorAll('.tune .tline, .tune .tgrp').length, own: bb._$.drawer.querySelectorAll('.tune .tgrp, .tune .tline [data-act="tune-st-open"], .tune .taddbox').length, sets: bb._$.drawer.querySelectorAll('.tune .tsets').length, add: !!bb._$.drawer.querySelector('.tune [data-act="tune-add"]') }));
  check('0.24.0 (0.37.0) a blueprint automation shows its inputs (named by the blueprint), a pin on each; its name and description under Settings; no steps of its own to change',
    /Motion-activated Light/.test(v.note) && v.labels.includes('Wait time') && v.pins === v.labels.length && v.own === 0 && v.sets === 1 && !v.add, v);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector(`.tune [data-p='${JSON.stringify(['use_blueprint', 'input', 'no_motion_wait'])}']`); const t = bb._tuneItemOf(i.dataset.k); bb._tuneSet(t, bb._tuneFieldOf(t, i.dataset.p), 300); });
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const sb = await el(page, (bb, k) => { const it = bb._sbx.eng.items.get(k); return it && it.cfg; }, BP);
  check('0.24.0 Try in sandbox: Home Assistant fills the blueprint in with the unsaved inputs, and that runs', asked.length && asked[asked.length - 1].input.no_motion_wait === 300 && sb && sb.actions[1].delay === 300 && sb.id === '4001', { asked, sb });
  await fbq(page, '.drawer [data-act="tune-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].bp) || null), 8000);
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => (fake.autos['4001'].use_blueprint.input.no_motion_wait === 300) || null, 8000);
  check('0.24.0 ... Save writes the input, the blueprint and its other inputs untouched', fake.autos['4001'].use_blueprint.path === 'homeassistant/motion_light.yaml' && fake.autos['4001'].use_blueprint.input.motion_entity === 'binary_sensor.movement_backyard', fake.autos['4001']);

  // one set up in YAML: shown, not changeable, nothing to try
  const Y = 'automation.fb_tune_yaml';
  fake.entities.set(Y, { entity_id: Y, id: 'fbidtuneyaml', platform: 'automation', unique_id: 'tune_yaml_uid', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'YAML light', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autoByEntity[Y] = { id: 'tune_yaml_uid', alias: 'YAML light', triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] };
  await fake.setState(Y, 'on', { friendly_name: 'YAML light', id: 'tune_yaml_uid', last_triggered: null, mode: 'single', current: 0 });
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, Y), 8000);
  await editBox(page, Y);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].ro && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const y = await el(page, (bb) => ({ cfg: bb._$.drawer.querySelectorAll('.tune [data-act="tune-pin"], .tune [data-act="tune-add"], .tune [data-act="tune-step"]').length, knobs: bb._$.drawer.querySelectorAll('.tune .tline .tk').length, status: (bb._$.drawer.querySelector('.dhead .fbtag') || {}).textContent, note: (bb._$.drawer.querySelector('.tune .tnote') || {}).textContent, save: bb._$.drawer.querySelector('[data-act="tune-save"]').disabled, why: (bb._$.drawer.querySelector('.tfoot .dreason') || {}).textContent, tryOn: !!bb._$.drawer.querySelector('[data-act="tune-try"]'), off: [...bb._$.drawer.querySelectorAll('.tune input, .tune select')].every((x) => x.disabled) }));
  check('0.24.0 one set up in YAML is shown, said so, every field off, no Try, Save off with the reason', /Set up in YAML/.test(y.note) && y.save && /YAML/.test(y.why) && !y.tryOn && y.off && y.knobs === 1, y);
  check('0.29.0 (0.37.0) ... marked Read only, with no pins, nothing to add and no step to switch', y.status === 'Read only' && y.cfg === 0, y);
  check('0.24.0 blueprint and YAML: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.24.0 the box's More menu (what's used less often, for what the box is); Tune on a UI helper (its settings); pins
// shared by the function, which follow a step by what it is; the function's Tune: pinned values from several parts,
// reviewed in words, tried together in the sandbox, saved as one Undo step
test('0.24.0 Tune: More menu, a helper\'s settings, pins and the function\'s Tune', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_tune2', uid = 'fbfb_tune2';
  await addPiece(page, fake, K, { alias: 'Hall motion off', mode: 'restart',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 40 } }] }, [lid]);
  const made = await fake._helper('timer', 'create', { name: 'Tune timer', duration: '00:05:00', restore: false });
  const TM = 'timer.' + made.id;
  fake.entities.get(TM).labels = [lid];
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, [a, b]) => (bb._model && bb._model.nodes.has(a) && bb._model.nodes.has(b)) || null, [K, TM]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });

  // More: the rest, for what the box is
  await el(page, (bb, k) => bb._select(k), K);
  await moreMenu(page);
  const menu = await el(page, (bb) => [...bb._$.board.querySelectorAll('.menu [data-act], .menu .msep')].map((x) => x.dataset.act || '|'));
  check('0.24.0 More on an automation: traces, then watch, Replace, then keep and remove, then delete, in groups (0.37.0: Where used is its Uses tab, Turn off a button)',
    ['trace', 'watch', 'rep-box', 'keep', 'remove', 'delete'].every((a) => menu.includes(a)) && menu.filter((x) => x === '|').length >= 3 && !menu.includes('ts-inspect') && !menu.includes('tune') && !menu.includes('impact') && !menu.includes('toggle') && menu[0] !== '|' && menu[menu.length - 1] !== '|', menu);
  await page.keyboard.press('Escape');
  await el(page, (bb, k) => bb._select(k), TM);
  await panelFor(page);
  const tbar = await el(page, (bb) => ({ acts: [...bb._$.drawer.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join(), tabs: [...bb._$.drawer.querySelectorAll('.itabs [role="tab"]')].map((x) => x.dataset.v).join() }));
  await moreMenu(page);
  const tmenu = await el(page, (bb) => [...bb._$.board.querySelectorAll('.menu [data-act]')].map((x) => x.dataset.act));
  await page.keyboard.press('Escape');
  check('0.24.0 (0.37.0) a UI helper\'s panel: Edit (its settings) first and More; Tune and History are tabs; Home Assistant\'s own history is in More', /^edit(,test)?,node-more$/.test(tbar.acts) && tbar.tabs === 'overview,tune,history,uses' && tmenu.includes('history'), { tbar, tmenu });
  await el(page, (bb, k) => bb._select(k), K);
  await barAct(page, 'runs-item');
  const runs = await until(() => el(page, (bb) => (bb._dw.is('debug') && bb._dbg && bb._dbg.only && bb._$.drawer.querySelector('.donly').textContent && { key: bb._dbg.only, tab: bb._dbgFlt, only: bb._$.drawer.querySelector('.donly').textContent }) || null), 8000);
  check('0.24.0 Runs on an automation\'s bar lists its own runs (0.37.0: History, narrowed to it, on its Runs)', runs.key === K && runs.tab === 'run' && /Hall motion off/.test(runs.only), runs);

  // Tune on the helper: its settings, the duration in its own form, tried in the sandbox, saved and undone
  await el(page, (bb, k) => bb._select(k), TM);
  await barAct(page, 'tune');
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tdur')) || null), 8000);
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const inp = (k, p, extra = '') => `.tune [data-k="${k}"][data-p='${JSON.stringify(p)}']${extra}`;
  await put(inp(TM, ['duration'], '[data-u="n"]'), '10');
  const hd = await el(page, (bb) => bb._tune.cur.items[0].draft);
  check('0.24.0 a helper\'s duration is tuned, written as it was ("00:10:00")', hd.duration === '00:10:00' && hd.name === 'Tune timer', hd);
  const hv = await el(page, (bb) => ({ rows: [...bb._$.drawer.querySelectorAll('.tune .town .tfld')].map((x) => x.dataset.fp.split('|')[1]), cfg: !!bb._$.drawer.querySelector('[data-act="tune-cfg"]'), pins: bb._$.drawer.querySelectorAll('.tune .town [data-act="tune-pin"]').length }));
  check('0.37.0 a helper\'s Tune is its settings, a pin on each (b10: its name and its icon among them); no Configure screen', hv.rows.join() === '["name"],["duration"],["restore"],["icon"]' && hv.pins === 4 && !hv.cfg, hv);
  await fbq(page, `.drawer .tune [data-act="tune-pin"][data-k="${TM}"][data-sig="h#duration"]`).click();
  const pinned1 = await el(page, (bb, k) => { const x = bb._$.drawer.querySelector(`.tune [data-act="tune-pin"][data-k="${k}"][data-sig="h#duration"]`); return { pressed: x.getAttribute('aria-pressed'), on: x.classList.contains('on'), focus: bb.shadowRoot.activeElement === x, draft: bb._tune.cur.items[0].draft.duration }; }, TM);
  check('0.37.0 a pin is pressed where the value is: it says so, keeps the focus, and what was typed stays', pinned1.pressed === 'true' && pinned1.on && pinned1.focus && pinned1.draft === '00:10:00', pinned1);
  check('0.24.0 a value pinned is kept in the function\'s layout (shared), and undoable', await el(page, (bb, [l, k]) => (bb._layout(l).pins || []).some((p) => p.k === k && p.sig === 'h#duration') && /Pin a step or a value/.test(bb._undoStack[bb._undoStack.length - 1].text), [lid, TM]), null);
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const sbt = await el(page, (bb, k) => (bb._sbx.eng.get(k) || {}).attributes, TM);
  check('0.24.0 Try in sandbox runs the helper with its unsaved settings', sbt && sbt.duration === '0:10:00', sbt);
  await fbq(page, '.drawer [data-act="tune-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].draft.duration === '00:10:00') || null), 8000);
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  const item = () => (fake.helperLists.timer || []).find((x) => x.id === made.id);
  await until(() => (item().duration === '00:10:00') || null, 6000);
  check('0.24.0 Save updates the helper through Home Assistant\'s own helper update, its other settings as they were', item().duration === '00:10:00' && item().restore === false && item().name === 'Tune timer', item());
  await stepNamed(page, /^Tune Tune timer/);
  await el(page, (bb) => bb._undo());
  await until(() => (item().duration === '00:05:00') || null, 6000);
  check('0.24.0 ... and Undo puts it back', item().duration === '00:05:00', item());

  // pins in the automation, then the function's Tune with both parts
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const sigs = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline [data-act="tune-pin"]')].map((b) => b.dataset.sig));
  const forSig = sigs.find((x) => /#for$/.test(x)), briSig = sigs.find((x) => /#data\.brightness_pct$/.test(x));
  check('0.24.0 a value\'s pin names its step by what it is, not where it is or its value', !!forSig && !!briSig && !/\d+>|"0"|00:05/.test(forSig) && /binary_sensor\.movement_backyard/.test(forSig), sigs);
  await fbq(page, `.drawer [data-act="tune-pin"][data-sig="${forSig}"]`).click();
  await fbq(page, `.drawer [data-act="tune-pin"][data-sig="${briSig}"]`).click();
  await el(page, (bb) => bb._closeDrawer());
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelectorAll('.tune .tfn').length === 2) || null), 8000);
  const fnv = await el(page, (bb) => ({ secs: [...bb._$.drawer.querySelectorAll('.tune .tfn h4')].map((h) => h.textContent), fields: bb._$.drawer.querySelectorAll('.tune .tfn .tfld, .tune .tfn .tvc').length, lines: [...bb._$.drawer.querySelectorAll('.tune .tfn .tvc .tlt')].map((x) => [...x.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join('')),
    pins: [...bb._$.drawer.querySelectorAll('.tune .tfn [data-act="tune-pin"]')].map((x) => x.getAttribute('aria-pressed')).join(), sup: bb._$.drawer.querySelectorAll('.tune .tsup').length, open: [...bb._$.drawer.querySelectorAll('.tune .tfn [data-act="tune-open"]')].map((x) => x.textContent).join('|') }));
  check('0.24.0 (0.37.0) Tune in the toolbar: the function\'s pinned values, a section per part with the way to all its values, each value in its step\'s sentence with its pin pressed', fnv.secs.join('|') === 'Tune timer|Hall motion off' && fnv.fields === 3
    && fnv.lines.join('|') === 'Movement Backyard has been off for []|Turn on Bed Light, brightness pct []' && fnv.pins === 'true,true,true' && fnv.sup === 0 && fnv.open === 'All of it|All of it', fnv);
  await put(inp(K, ['triggers', 0, 'for'], '[data-u="n"]'), '15');
  await put(inp(TM, ['duration'], '[data-u="n"]'), '20');
  await fbq(page, '.drawer [data-act="tune-review"]').click();
  const rev = await el(page, (bb) => ({ n: bb._$.drawer.querySelector('[data-act="tune-review"]').textContent, items: [...bb._$.drawer.querySelectorAll('.trev li')].map((x) => x.textContent) }));
  check('0.24.0 Review: what changes, in words, before saving', /2 changes/.test(rev.n) && rev.items.some((x) => /Hall motion off: .*For: 5 min → 15 min/.test(x)) && rev.items.some((x) => /Tune timer: Duration: 5 min → 20 min/.test(x)), rev);
  await fbq(page, '.drawer [data-act="tune-try"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('sandbox') && bb._sbx && bb._sbx.eng) || null), 10000);
  const both = await el(page, (bb, [a, b]) => ({ cfg: (bb._sbx.eng.items.get(a) || {}).cfg, t: (bb._sbx.eng.get(b) || {}).attributes, back: !!bb._$.drawer.querySelector('[data-act="tune-back"]') }), [K, TM]);
  check('0.24.0 ... tried together in the sandbox', both.cfg && both.cfg.triggers[0].for === '00:15:00' && both.t && both.t.duration === '0:20:00' && both.back, both);
  await fbq(page, '.drawer [data-act="tune-back"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._tune.cur && bb._tune.cur.items.filter((t) => bb._tuneDirty(t)).length === 2) || null), 8000);
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => (fake.autos[uid].triggers[0].for === '00:15:00' && item().duration === '00:20:00') || null, 8000);
  const st1 = await until(() => el(page, (bb) => (bb._undoStack.length && /Edit 2 parts of Garage/.test(bb._undoStack[bb._undoStack.length - 1].text) && bb._undoStack[bb._undoStack.length - 1].text) || null), 5000).catch(() => null);
  check('0.24.0 ... saved together, as one Undo step', !!st1 && fake.autos[uid].triggers[0].for === '00:15:00' && item().duration === '00:20:00', { st1, a: fake.autos[uid].triggers[0], t: item() });
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos[uid].triggers[0].for === '00:05:00' && item().duration === '00:05:00') || null, 8000);
  check('0.24.0 ... and one Undo takes both back', fake.autos[uid].triggers[0].for === '00:05:00' && item().duration === '00:05:00', null);

  // the step moves and its value changes elsewhere: its pin still finds it
  fake.autos[uid] = Object.assign({}, fake.autos[uid], { triggers: [{ trigger: 'time', at: '23:00:00' }, Object.assign({}, fake.autos[uid].triggers[0], { for: '00:07:00' })] });
  await fake.emit('automation_reloaded', {});
  await el(page, (bb) => { bb._closeDrawer(); bb._store.changed('cfg:'); });
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelectorAll('.tune .tfn').length === 2) || null), 8000);
  const moved = await el(page, (bb, k) => { const i = bb._$.drawer.querySelector(`.tune [data-k="${k}"][data-u="n"]`); return { p: i && i.dataset.p, m: i && i.value, gone: bb._$.drawer.querySelectorAll('.tune .fbrow').length }; }, K);
  check('0.24.0 a pin follows its step when another is added before it and its value changes', moved.p === JSON.stringify(['triggers', 1, 'for']) && moved.m === '7' && moved.gone === 0, moved);
  check('0.24.0 Tune with helpers, pins and the function\'s panel: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.23.2 found in a real home: a click on the board's empty space closes the drawer (not Home Assistant's editor, a
// sandbox or the debugger, which would lose what the board can't keep); Open Node-RED opens the app's page at the
// address Home Assistant's frontend has now (/app/<slug>; /hassio/ingress/<slug> was a 404); an On opening snapshot of
// an unchanged home isn't kept again but is marked checked, and the Snapshots dialog says so
test('0.23.2 click away closes the drawer; Node-RED\'s page; an unchanged snapshot marked checked', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const clickEmpty = async () => {
    const vp = await fbq(page, '.vp').boundingBox();
    // a corner of the board well away from the boxes (they're fitted in the middle)
    await page.mouse.click(vp.x + 12, vp.y + vp.height - 12);
  };
  await el(page, (bb) => bb._openProblems());
  await until(() => el(page, (bb) => bb._dw.is('problems') || null), 4000);
  await el(page, (bb) => { bb._view.x += 4000; bb._applyView && bb._applyView(); });
  await clickEmpty();
  check('0.23.2 a click on the board\'s empty space closes the drawer', await until(() => el(page, (bb) => !bb._dw.state || null), 3000).catch(() => false), null);
  await el(page, (bb) => bb._openDrawer('/config/automation/edit/1001', 'Editor'));
  await clickEmpty();
  await page.waitForTimeout(300);
  check('0.23.2 ... but not Home Assistant\'s editor (its unsaved edits are its own)', await el(page, (bb) => bb._dw.is('frame')), null);
  await el(page, (bb) => bb._closeDrawer());
  const nr = await el(page, (bb) => { const was = bb._hass.panels; const a = (bb._hass.panels = Object.assign({}, was, { app: { component_name: 'app' } }), bb._nrPage('a0d7b954_nodered')); bb._hass.panels = Object.assign({}, was); delete bb._hass.panels.app; const b = bb._nrPage('a0d7b954_nodered'); bb._hass.panels = was; return [a, b]; });
  check('0.23.2 Open Node-RED goes to the app\'s page where Home Assistant\'s frontend has it now, the old address on an older one', nr[0] === '/app/a0d7b954_nodered' && nr[1] === '/hassio/ingress/a0d7b954_nodered', nr);
  // two On opening snapshots of the same home: the second isn't kept, the first is marked checked and the dialog says so
  const a = await el(page, (bb) => bb._snaps.take('open'));
  fake.snaps.find((x) => x.meta.id === a.snapshot.id).meta.at -= 3 * 86400;  // taken days ago
  const two = { a, b: await el(page, (bb) => bb._snaps.take('open')) };
  check('0.23.2 an On opening snapshot of an unchanged home isn\'t kept twice, but is marked checked', two.a.stored && !two.b.stored && two.b.snapshot.id === two.a.snapshot.id && two.b.snapshot.checked >= two.a.snapshot.at, two);
  await el(page, (bb) => bb._snapOpen());
  const rowText = await until(() => el(page, (bb, id) => { const r = bb._$.page.querySelector(`.snapdlg [data-key="${id}"]`); return (r && r.textContent) || null; }, two.a.snapshot.id), 5000).catch(() => '');
  check('0.23.2 ... and the Snapshots dialog says it was checked, unchanged', /nothing had changed by/.test(rowText || ''), rowText);
  check('0.23.2 click away, Node-RED, checked: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.24.0 the Key only explains the board's marks; what it shows (outside items, suggestions, Node-RED flows) is in
// Layout → Show, as switches in the menu; Node-RED switched on and not read says why at once, with the way in
test('0.25.0 Home health: check every function, conflicts, helpers nothing uses, configuration and runs', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // two automations that start from the same motion and pull one lamp two ways; a usual pair (on, then off later)
  const st = (entity_id, to) => ({ trigger: 'state', entity_id, to });
  const lamp = (svc) => ({ action: 'light.' + svc, target: { entity_id: 'light.hh_lamp' } });
  fake.autos.hh_on = { alias: 'HH lamp on', triggers: [st('binary_sensor.hh_motion', 'on')], actions: [lamp('turn_on')] };
  fake.autos.hh_night = { alias: 'HH night', triggers: [st('binary_sensor.hh_motion', 'on')], actions: [lamp('turn_off')] };
  fake.autos.hh_off = { alias: 'HH lamp off', triggers: [st('binary_sensor.hh_motion', 'off')], actions: [lamp('turn_off')] };
  for (const id of ['hh_on', 'hh_night', 'hh_off']) await fake._automationSaved(id);
  await fake.setState('light.hh_lamp', 'off', { friendly_name: 'HH lamp' });
  await fake.setState('binary_sensor.hh_motion', 'off', { friendly_name: 'HH motion' });
  // a helper nothing uses, one only a dashboard shows
  await fake.setState('input_boolean.hh_forgotten', 'off', { friendly_name: 'HH forgotten' });
  await fake.setState('input_boolean.hh_on_dash', 'off', { friendly_name: 'HH on a dashboard' });
  fake.dashCfgs = { '': { views: [{ cards: [{ type: 'tile', entity: 'input_boolean.hh_on_dash' }] }] } };
  // an automation set up in YAML without an id, and one whose last kept run ended in an error
  await fake.setState('automation.hh_yaml', 'on', { friendly_name: 'HH from YAML' });
  fake.autoByEntity['automation.hh_yaml'] = { alias: 'HH from YAML', triggers: [], actions: [] };
  const t = (start, exec, error) => ({ domain: 'automation', item_id: 'hh_off', run_id: start, state: 'stopped', script_execution: exec, timestamp: { start, finish: start }, ...(error ? { error } : {}) });
  fake.traces = [t('2026-12-12T10:00:00Z', 'finished'), t('2026-12-12T11:00:00Z', 'error', 'Light not reachable')];
  // the garage has two saved checks: one passes, one doesn't (each with the sun it reads captured, as a check saved
  // from a run has since 0.37.2: what it didn't capture makes it unsure)
  await el(page, (b, label) => b._setChecks(label, [
    { id: 'hhok', name: 'Door left open starts the timer', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'] }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] },
    { id: 'hhbad', name: 'Expects the wrong thing', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'] }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] },
  ]), garage);
  await el(page, (b) => b._renderList());
  // (answers and events can come late: the board has heard of everything above before Home health reads it)
  await until(() => el(page, (b) => ['automation.hh_lamp_on', 'automation.hh_night', 'automation.hh_lamp_off', 'automation.hh_yaml', 'input_boolean.hh_forgotten', 'input_boolean.hh_on_dash', 'light.hh_lamp'].every((k) => b._hass.states[k]) && ['automation.hh_lamp_on', 'automation.hh_night', 'automation.hh_lamp_off'].every((k) => b._entMap.has(k)) || null), 20000);

  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const conf = await text('conf');
  check('0.25.0 Home health: two automations starting from the same motion and pulling the lamp two ways are a conflict', /HH lamp \(light\.hh_lamp\) may be pulled two ways/.test(conf) && /HH lamp on turns it on/.test(conf) && /HH night turns it off/.test(conf) && /HH motion changes to/.test(conf), conf);
  check('0.25.0 ... the usual on and off from different causes isn\'t', !/HH lamp off/.test(conf), conf);
  const orph = await text('orph');
  check('0.25.0 a helper nothing uses is listed, saying what was looked through', /HH forgotten/.test(orph) && /dashboard/.test(orph) && /You may still use one by hand/.test(orph), orph);
  check('0.25.0 ... one a dashboard shows isn\'t', !/HH on a dashboard/.test(orph), orph);
  check('0.25.0 ... and nothing in it says safe to remove', !/safe to remove/i.test(orph), orph);
  const cfg = await text('cfg');
  check('0.25.0 configuration: an automation set up in YAML without an id', /HH from YAML is set up in YAML without an id/.test(cfg), cfg);
  const runs = await text('runs');
  check('0.25.0 runs: the last kept run ended in an error, with what it said', /HH lamp off's last run ended in an error: Light not reachable/.test(runs), runs);

  // check every function: progress, then the function that needs a look
  check('0.25.0 Check every function: offered for the functions with saved checks', /Check 1 function/.test(await text('run')), await text('run'));
  await fbq(page, '.page [data-act="hh-run"]').click();
  await until(() => el(page, (b) => (b._hh && b._hh.run && b._hh.run.end) || null), 20000);
  const run = await text('run');
  check('0.25.0 ... the garage needs a look: one check failed', /1 function needs a look/.test(run) && /Garage/.test(run) && /1 check failed/.test(run), run);
  check('0.25.0 ... the run is kept with the Home Assistant version it ran on', await el(page, (b) => !!(b._data.ui.healthRun && b._data.ui.healthRun.ha && b._data.ui.healthRun.failed === 1)));
  check('0.25.0 ... and the failure is on the garage\'s Problems too', await el(page, (b, l) => b._checkProblems(l).some((p) => p.kind === 'c_failed'), garage));
  await fbq(page, '.page [data-act="hh-fn"]').click();
  check('0.25.0 ... its Problems open from there', await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'problems') || null), 5000).catch(() => false));

  // (0.37.0) Home says it too: the garage's card first with its check to look at, and Home health's counts as ways in
  check('0.37.0 the run keeps how each function did, for its card on Home', await el(page, (b, l) => { const f = (b._data.ui.healthRun.fns || {})[l]; return !!f && f.failed === 1 && f.unsure === 0; }, garage));
  check('0.37.0 leaving the page for the function ended its look', await el(page, (b) => !b._hh && !b._page));
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home' && b._$.page.querySelector('.hlook')) || null), 5000);
  const hm = await el(page, (b) => { const c = b._$.page.querySelector('.hcard'); return { first: c.querySelector('.hcn').textContent, tag: (c.querySelector('.fbtag') || {}).textContent, foot: c.querySelector('.hcf').textContent,
    look: b._$.page.querySelector('.hlook').textContent.replace(/\s+/g, ' '), tags: [...b._$.page.querySelectorAll('.hlook .hlk')].map((x) => [x.dataset.v, x.textContent]) }; });
  check('0.37.0 Home: the function whose check failed is first, tagged (a failed check is one of its problems), its checks not called passed', /Garage/.test(hm.first) && hm.tag === '1 problem' && /saved checks?$/.test(hm.foot), hm);
  check('0.37.0 the last run\'s time is said as a time of this year (it read milliseconds as seconds: the year 58924)', /Last checked/.test(hm.look) && !/\d{5}/.test(hm.look), hm.look);
  check('0.37.0 Home: Worth a look has Home health\'s counts from the look just made, each a way into its section, and the last run',
    hm.tags.some(([k, t]) => k === 'conf' && /^\d+ conflicts?$/.test(t)) && /1 function had a check fail/.test(hm.look) && !/counted once Home health has been opened/.test(hm.look), hm);
  await fbq(page, '.page .hlook .hlk[data-v="runs"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'health' && b._hh && b._hh.res) || null), 20000);
  const tab = await el(page, (b) => ({ at: location.pathname, sel: (b._$.page.querySelector('.hhtabs [aria-selected="true"]') || {}).dataset, shown: [...b._$.page.querySelectorAll('.hhpanel:not([hidden])')].map((x) => x.dataset.key),
    title: b._$.title.textContent.trim(), tabs: b._$.page.querySelectorAll('.hhtabs [role="tab"]').length, pick: !!b._$.page.querySelector('.hhsel') }));
  check('0.37.0 a count on Home opens Home health on that section: its address, its tab chosen, only its section in sight',
    tab.at === '/functions/-/health/runs' && tab.sel && tab.sel.v === 'runs' && tab.shown.join() === 'runs' && tab.title === 'Home health' && tab.tabs === 7 && tab.pick, tab);
  const hist = await page.evaluate(() => history.length);
  await fbq(page, '.page .hhtabs [data-v="orph"]').click();
  await until(() => el(page, (b) => (b._page.parts[0] === 'unused') || null), 5000);
  const tab2 = await el(page, (b) => ({ at: location.pathname, shown: [...b._$.page.querySelectorAll('.hhpanel:not([hidden])')].map((x) => x.dataset.key), kept: !!(b._hh && b._hh.res) }));
  check('0.37.0 a section\'s address is a word, not the board\'s own short name for it', tab2.at === '/functions/-/health/unused' && !/orph/.test(tab2.at), tab2.at);
  check('0.37.0 another tab is another address in the same place in history, with the look kept (nothing read again)',
    tab2.at === '/functions/-/health/unused' && tab2.shown.join() === 'orph' && tab2.kept && (await page.evaluate(() => history.length)) === hist, { tab2, hist });
  await page.goBack();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 8000);
  check('0.37.0 Back from Home health is Home, and its look is let go', await el(page, (b) => !b._hh && location.pathname === '/functions'));
  await openFn(page, /garage/i);

  // Home Assistant updated since: the Tools button says so
  check('0.25.0 the Tools button is quiet while the version is the same', await el(page, (b) => !b._$.list.querySelector('[data-act="hh-open"].hhstale')));
  await el(page, (b) => { b._data.ui.healthRun.ha = '2020.1.0'; b._renderList(); });
  check('0.25.0 ... and marked, saying why, once Home Assistant was updated', await el(page, (b) => { const x = b._$.list.querySelector('[data-act="hh-open"].hhstale'); return !!x && /updated/.test(x.textContent + x.title); }));
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  check('0.25.0 ... and the dialog says from what to what', /updated from 2020.1.0 to/.test(await text('run')), await text('run'));
  // Cancel stops after the function in hand (the other functions get a check each, so there's more to do)
  await el(page, (b, g) => b._data.functions.filter((l) => l !== g).forEach((l) => b._setChecks(l, [{ id: 'hhmore', name: 'Time passes', at: Date.now(), start: {}, items: [], answers: [], steps: [{ op: 'advance', ms: 1000 }], expect: [] }])), garage);
  await el(page, (b) => { b._hhRun(); b._hhRunStop(); });
  await until(() => el(page, (b) => (b._hh && b._hh.run && b._hh.run.end) || null), 20000);
  check('0.25.0 Cancel stops after the function in hand, and says so', /Cancelled after/.test(await text('run')) && await el(page, (b) => b._data.ui.healthRun.ha === '2020.1.0'), await text('run'));
  // a conflict row's other side is in its ⋮, above the dialog; choosing it opens Home Assistant's editor
  await fbq(page, '.page .fbsec[data-key="conf"] [data-act="hh-more"]').click();
  await fbq(page, '.menu [data-act="hh-edit"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => (b._$.modal.hidden && b._dw.state && b._dw.state.mode === 'frame') || null), 5000);
  const opened = await el(page, (b) => (b._dw.state && b._dw.state.url) || JSON.stringify({ hidden: b._$.modal.hidden, st: b._dw.state, menu: !!b._menuEl }));
  check('0.25.0 a row\'s ⋮ opens above the dialog, and Edit there opens Home Assistant\'s editor for that side', /\/config\/automation\/edit\/hh_night$/.test(String(opened)), opened);
  // (0.37.0rc3: Home health is a page now, so the rule for a menu opened from a dialog is asked of a dialog)
  const over = await el(page, (b) => { const m = b._$.modal, was = [m.hidden, m.innerHTML]; m.hidden = false; m.innerHTML = '<div class="dlg"><button class="x">x</button></div>'; b._menu(m.querySelector('.x'), [{ act: 'close', text: 'x' }]);
    const r = { z: +getComputedStyle(b._menuEl).zIndex, zm: +getComputedStyle(m).zIndex }; b._closeMenu(); m.innerHTML = was[1]; m.hidden = was[0]; return r; });
  check('0.25.0 a menu opened from inside a dialog is drawn above it', over.z > over.zm, over);
  check('0.25.0 Home health: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.25.0 Problems: a conflict inside the function is worth a look there, with Edit for each side', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const door = (svc) => ({ action: 'cover.' + svc, target: { entity_id: 'cover.garage_door' } });
  fake.autos.hh_open = { alias: 'HH open on arrival', triggers: [{ trigger: 'state', entity_id: 'person.hh', to: 'home' }], actions: [door('open_cover')] };
  fake.autos.hh_close = { alias: 'HH close on arrival', triggers: [{ trigger: 'state', entity_id: 'person.hh', to: 'home' }], actions: [door('close_cover')] };
  for (const id of ['hh_open', 'hh_close']) await fake._automationSaved(id);
  await fake.setState('person.hh', 'away', { friendly_name: 'HH person' });
  const ids = ['automation.hh_open_on_arrival', 'automation.hh_close_on_arrival'];
  for (const id of ids) {
    const e = fake.entities.get(id);
    e.labels = (e.labels || []).concat([garage]);
  }
  await fake.emit('entity_registry_updated', { action: 'update', entity_id: ids[0], changes: { labels: [] } });
  await until(() => el(page, (b) => ((b._model && b._model.problems) || []).some((p) => p.kind === 'x_conflict') || null), 15000);
  const p = (await el(page, (b) => b._model.problems.find((x) => x.kind === 'x_conflict'))) || { by: [] };
  check('0.25.0 Problems: the conflict is the door\'s, by both automations, worth a look (not an error)', p.ref === 'cover.garage_door' && p.by.length === 2 && p.sev === 'warn', p);
  await el(page, (b) => b._openProblems());
  await fbq(page, '.drawer .probs').waitFor();
  const row = await el(page, (b) => [...b._$.drawer.querySelectorAll('.prow')].map((x) => x.textContent.replace(/\s+/g, ' ')).find((x) => /pulled two ways/.test(x)) || '');
  check('0.25.0 ... in words, with what both start from', /Garage Door \(cover\.garage_door\) may be pulled two ways/i.test(row) && /opens it/.test(row) && /closes it/.test(row) && /HH person changes to/.test(row), row);
  check('0.25.0 ... and Problems links to Home health', await el(page, (b) => !!b._$.drawer.querySelector('[data-act="hh-open"]')));
  // Where used looks through dashboards too (0.25.0, the uses engine)
  fake.dashboards = [{ url_path: 'dashboard-wall', title: 'Wall tablet', mode: 'storage' }];
  fake.dashCfgs = { 'dashboard-wall': { views: [{ cards: [{ type: 'tile', entity: 'cover.garage_door' }] }] } };
  await el(page, (b) => b._openImpact('cover.garage_door'));
  await until(() => el(page, (b) => b._$.drawer.querySelector('[data-act="impact-dash"]') || null), 8000);
  const imp = await el(page, (b) => ({ text: b._$.drawer.textContent.replace(/\s+/g, ' '), path: (b._$.drawer.querySelector('[data-act="impact-dash"]') || {}).dataset }));
  check('0.25.0 Where used lists the dashboards that show it, to open', /Dashboards \(1\)/.test(imp.text) && /Wall tablet/.test(imp.text) && imp.path && imp.path.path === 'dashboard-wall', imp);
  check('0.25.0 ... no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.27.0 Impact Preview: deleting an item lists what uses it; deleting a function asks about what only a dashboard shows; Tune\'s Review says what else uses a change', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const TIMER = 'timer.garage_open';
  // a helper made in the UI, in the garage, that only a dashboard shows
  const made = await fake._helper('input_boolean', 'create', { name: 'Shown only' });
  const AUTO = 'input_boolean.' + made.id;
  fake.entities.get(AUTO).labels = [garage];
  await el(page, (bb) => { bb._store.changed('reg'); return bb._reload(); });
  fake.dashboards = [{ url_path: 'dashboard-wall', title: 'Wall tablet', mode: 'storage' }];
  fake.dashCfgs = { 'dashboard-wall': { views: [{ cards: [{ type: 'tile', entity: TIMER }, { type: 'tile', entity: AUTO }] }] } };
  // deleting one item: everything that uses it, by function, the dashboard too
  await el(page, (b, k) => b._deleteItemDialog(k), TIMER);
  await until(() => el(page, (b) => !!b._$.modal.querySelector('.impprev') || null), 10000);
  const imp = await el(page, (b) => ((b._$.modal.querySelector('.impprev') || {}).textContent || '').replace(/\s+/g, ' '));
  check('0.27.0 deleting an item set up in YAML: the board can\'t, and says what will refer to something that\'s gone once it is deleted there', /When you delete it there, these will refer to something that's gone/.test(imp), imp);
  check('0.27.0 ... by the function each is in: the garage\'s automations, said as automations', /In Garage: /.test(imp) && /Garage: start open timer \(automation\)/.test(imp) && /Garage: left open \(automation\)/.test(imp), imp);
  check('0.27.0 ... and the dashboard that shows it', /Wall tablet \(dashboard\)/.test(imp), imp);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // deleting the function with its items: what only a dashboard shows is unticked, saying which; the rest goes
  await fbq(page, '.title [data-act="fn-menu"]').click();
  await fbq(page, '.menu [data-act="fnm-delall"]').click();
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const rows = await page.locator('functions-board .modal .drow').evaluateAll((els) => els.map((x) => ({ text: x.innerText.replace(/\s+/g, ' '), on: x.querySelector('input').checked, off: x.querySelector('input').disabled })));
  const row = (re) => rows.find((r) => re.test(r.text)) || {};
  check('0.27.0 deleting a function: a piece only a dashboard shows is left unticked, saying which, and can be ticked', /shown on the Wall tablet dashboard: left unticked, tick it to delete it anyway/.test(row(/Shown only/).text || '') && row(/Shown only/).on === false && row(/Shown only/).off === false, rows);
  check('0.27.0 ... one nothing outside uses is ticked to go, as before', row(/Garage: closed, stop timer/).on === true, rows);
  await fbq(page, '.modal [data-act="del-go"]').click();
  await fbq(page, '.modal [data-act="del-go"]').click().catch(() => {});
  await until(() => el(page, (b) => b._$.modal.hidden || null), 10000);
  await fake.idle(400);
  check('0.27.0 ... left unticked, it stays in Home Assistant', fake.states.has(AUTO), null);
  check('0.27.0 Impact Preview, deleting: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.27.0 Tune\'s Review says what else uses what\'s changed', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const made = await fake._helper('timer', 'create', { name: 'Impact timer', duration: '00:05:00', restore: false });
  const TM = 'timer.' + made.id;
  await addPiece(page, fake, 'automation.fb_impact_user', { alias: 'Starts the impact timer', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ action: 'timer.start', target: { entity_id: TM } }] });
  const lid = await el(page, (b) => b._data.ui.current);
  fake.entities.get(TM).labels = [lid];
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, TM), 8000);
  await el(page, (bb, k) => bb._openTune(bb._model.nodes.get(k)), TM);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tdur')) || null), 8000);
  await el(page, (bb, k) => { const i = bb._$.drawer.querySelector(`.tune [data-k="${k}"][data-p='["duration"]'][data-u="n"]`); i.focus(); i.value = '10'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }, TM);
  await fbq(page, '.drawer [data-act="tune-review"]').click();
  const line = await until(() => el(page, (bb) => { const x = bb._$.drawer.querySelector('.trev .trimp'); return x ? x.textContent.replace(/\s+/g, ' ') : null; }), 8000);
  check('0.27.0 Tune\'s Review: a helper changed, and what else uses it', /Impact timer is also used by Starts the impact timer/.test(String(line)), line);
  check('0.27.0 Tune\'s Review: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.26.0 Why? on a box: its changes, and what caused one, back to a person, with the run\'s trace', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = Date.now() / 1000, owner = fake.owner().id;
  const byRun = (key, name, source) => ({ context_event_type: 'automation_triggered', context_entity_id: key, context_name: name, context_source: source, context_domain: 'automation' });
  const byYou = { context_event_type: 'call_service', context_user_id: owner, context_domain: 'cover', context_service: 'open_cover' };
  fake.logbook = [
    { entity_id: 'timer.garage_open', state: 'idle', when: now - 3600 },
    { entity_id: 'cover.garage_door', state: 'open', when: now - 120, ...byYou },
    { entity_id: 'automation.garage_start_open_timer', name: 'Garage: start open timer', domain: 'automation', item_id: '2001', run_id: 'gr1', source: 'state of cover.garage_door', message: 'triggered by state of cover.garage_door', context_id: 'C1', when: now - 119.99, ...byYou },
    { entity_id: 'timer.garage_open', state: 'active', when: now - 119.98, ...byRun('automation.garage_start_open_timer', 'Garage: start open timer', 'state of cover.garage_door') },
  ];
  fake.traceDetails = { gr1: { trace: { 'trigger/0': [{ changed_variables: { trigger: { platform: 'state', entity_id: 'cover.garage_door', to_state: { state: 'open' } } } }] } } };
  await fake.setState('timer.garage_open', 'active');
  await el(page, (b) => b._select('timer.garage_open'));
  check('0.26.0 Why? is in a box\'s More', (await barItem(page, 'cause')).count === 1);
  await barAct(page, 'cause');
  await until(() => el(page, (b) => (b._cz && b._cz.chain) || null), 8000);
  const text = () => el(page, (b) => b._$.drawer.textContent.replace(/\s+/g, ' '));
  const t1 = await text();
  check('0.26.0 Why? from More opens in the drawer, titled with what it is now', await el(page, (b) => b._dw.state.mode === 'cause') && /Why Garage open timer is active/i.test(t1), t1);
  check('0.26.0 ... its changes in the last 24 hours, newest first, the newest picked', await el(page, (b) => b._cz.list.length === 2 && b._cz.at === 0 && b._cz.list[0].state === 'active'), null);
  check('0.26.0 ... what caused it, newest first: the timer, the run, the door, the person', /Garage open timer changed to active/.test(t1) && /Garage: start open timer ran/.test(t1) && /started by Garage Door changing to open/.test(t1) && /Garage Door changed to open/.test(t1) && /You did it, with cover\.open_cover/.test(t1), t1);
  check('0.26.0 ... in that order', await el(page, (b) => b._cz.chain.map((x) => x.kind).join() === 'state,run,state,user'), await el(page, (b) => b._cz.chain.map((x) => x.kind).join()));
  // the chain on the board
  await fbq(page, '.drawer [data-act="cause-light"]').click();
  check('0.26.0 Light it up: the door, the run and the timer lit on the board', await until(() => el(page, (b) => (b._lit && ['cover.garage_door', 'automation.garage_start_open_timer', 'timer.garage_open'].every((k) => b._lit.keys.has(k))) || null), 5000).catch(() => false));
  // the older change: its device did it
  await fbq(page, '.drawer [data-act="cause-pick"][data-i="1"]').click();
  await until(() => el(page, (b) => (b._cz.at === 1 && b._cz.chain) || null), 5000);
  check('0.37.0 picking another change takes what the last chain lit off the board', await el(page, (b) => !b._lit && b._$.litbar.hidden));
  check('0.26.0 picking an older change explains that one: its own device or integration', /Garage open timer's own device or integration/.test(await text()), await text());
  await fbq(page, '.drawer [data-act="cause-pick"][data-i="0"]').click();
  await until(() => el(page, (b) => (b._cz.at === 0 && b._cz.chain) || null), 5000);
  // (0.37.0) the chain is a timeline: it opens on the change asked about, the last of its steps in time
  const stepAt = () => el(page, (b) => ({ step: b._cz.step, pos: b._$.drawer.querySelector('.tlbar .tlpos').textContent.replace(/\s+/g, ' ').trim(), on: [...b._$.drawer.querySelectorAll('.czchain .dbrow.on')].map((x) => x.dataset.i).join(),
    off: [...b._$.drawer.querySelectorAll('.tlbar button:disabled')].map((x) => x.dataset.act).join(), acts: [...b._$.drawer.querySelectorAll('.czchain .czacts [data-act]')].map((x) => x.dataset.act).join(),
    lit: b._lit ? [...b._lit.keys].sort().join() : '', now: b._lit ? b._lit.now : '', focus: (b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act) || '' }));
  const s0 = await stepAt();
  check('0.37.0 Why? is a timeline: its steps are the timeline\'s rows, the change asked about picked, step 4 of 4', await el(page, (b) => b._$.drawer.querySelectorAll('.czchain .dbrow[data-act="cause-step"]').length === 4 && [...b._$.drawer.querySelectorAll('.czchain .dbrow')].map((x) => x.className.match(/k-(\w+)/)[1]).join() === 'state,run,state,user')
    && s0.step === 0 && s0.on === '0' && /^Step 4 of 4/.test(s0.pos), s0);
  check('0.37.0 ... at the newest step there is no stepping forward, and picking it lit nothing by itself', s0.off === 'tl-fwd,tl-last' && s0.lit === '', s0);
  check('0.37.0 ... a step has no time when the logbook gave it none (the person), and the rest have theirs', await el(page, (b) => [...b._$.drawer.querySelectorAll('.czchain .dbrow .rt')].map((x) => (x.textContent.trim() ? 't' : '-')).join('') === 'ttt-'));
  // a step back: the run that changed it; the board shows that moment
  await fbq(page, '.drawer .tlbar [data-act="tl-back"]').click();
  const s1 = await stepAt();
  check('0.37.0 Step back goes to what caused it: the run, step 3 of 4, what it can open under it', s1.step === 1 && s1.on === '1' && /^Step 3 of 4/.test(s1.pos) && s1.acts === 'cause-trace,cause-go' && s1.off === '', s1);
  check('0.37.0 ... the board lights what led to that step, the step itself as now, and nothing after it', s1.lit === 'automation.garage_start_open_timer,cover.garage_door' && s1.now === 'automation.garage_start_open_timer', s1);
  check('0.37.0 ... said with its number for a screen reader', await el(page, (b) => /Step 3 of 4: Garage: start open timer ran/.test(b._$.drawer.querySelector('.tlbar .tlpos').textContent)));
  await fbq(page, '.drawer .tlbar [data-act="tl-first"]').click();
  const s2 = await stepAt();
  check('0.37.0 First step is where it began: the person, step 1 of 4; nothing of it is a box, so nothing stays lit', s2.step === 3 && /^Step 1 of 4/.test(s2.pos) && s2.off === 'tl-first,tl-back' && s2.lit === '', s2);
  check('0.37.0 ... the focus stays on the bar, on the button that leads away from that end', s2.focus === 'tl-fwd', s2);
  await fbq(page, '.drawer .tlbar [data-act="tl-fwd"]').click();
  const s3 = await stepAt();
  check('0.37.0 Step forward from there: the door\'s change, lit alone as now', s3.step === 2 && s3.lit === 'cover.garage_door' && s3.now === 'cover.garage_door' && s3.focus === 'tl-fwd', s3);
  await fbq(page, '.drawer .tlbar [data-act="tl-last"]').click();
  const s4 = await stepAt();
  check('0.37.0 Last step: the change asked about, everything that led to it lit', s4.step === 0 && s4.lit === 'automation.garage_start_open_timer,cover.garage_door,timer.garage_open' && s4.now === 'timer.garage_open' && s4.focus === 'tl-back', s4);
  // a row picked by hand is the same step
  await fbq(page, '.drawer .czchain [data-act="cause-step"][data-i="1"]').click();
  const s5 = await stepAt();
  check('0.37.0 a step picked in the list is the same as stepping to it', s5.step === 1 && /^Step 3 of 4/.test(s5.pos) && s5.now === 'automation.garage_start_open_timer', s5);
  // in the list view, the rows that led to the moment are marked and the rest fade
  await el(page, (b) => b._olSet('list'));
  const marks = await el(page, (b) => { const of = (c) => [...b._$.outline.querySelectorAll('.olrow.' + c)].map((x) => x.dataset.key).sort().join(); return { lit: of('lit'), now: of('now'), unlit: b._$.outline.querySelectorAll('.olrow.unlit').length, all: b._$.outline.querySelectorAll('.olrow').length, cur: [...b._$.outline.querySelectorAll('.olrow[aria-current="step"]')].map((x) => x.dataset.key).join() }; });
  check('0.37.0 in the list, the rows that led to the moment are marked, the step itself as now, and the rest fade', marks.lit === 'automation.garage_start_open_timer,cover.garage_door' && marks.now === 'automation.garage_start_open_timer' && marks.cur === marks.now && marks.unlit === marks.all - 2 && marks.all > 3, marks);
  await fbq(page, '.litbar [data-act="lit-clear"]').click();
  check('0.37.0 ... and cleared, no row is marked or faded', await el(page, (b) => !b._lit && b._$.outline.querySelectorAll('.olrow.lit, .olrow.unlit, .olrow.now, .olrow[aria-current]').length === 0));
  await el(page, (b) => b._olSet('board'));
  // the run's trace, at that run
  await fbq(page, '.drawer [data-act="cause-trace"]').click();
  const url = await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'frame' && b._dw.state.url) || null), 5000);
  check('0.26.0 a run\'s trace opens at that very run', /\/config\/automation\/trace\/2001\?run_id=gr1$/.test(String(url)), url);
  // an automation's box: what started its run
  await el(page, (b) => b._select('automation.garage_start_open_timer'));
  await barAct(page, 'cause');
  await until(() => el(page, (b) => (b._cz && b._cz.logic && b._cz.chain) || null), 8000);
  check('0.26.0 What started it? on an automation: its runs, and the chain from its run', /What started Garage: start open timer/.test(await text()) && await el(page, (b) => b._cz.chain.map((x) => x.kind).join() === 'run,state,user'), await text());
  // its trace gone: still named, said not kept
  fake.traceDetails = {};
  await el(page, (b) => b._causePick(0));
  await until(() => el(page, (b) => (b._cz.chain && !b._cz.busy) || null), 5000);
  check('0.26.0 ... a trace no longer kept: the run is still there, said so, from its source', /its trace isn't kept any more/.test(await text()) && await el(page, (b) => b._cz.chain[1] && b._cz.chain[1].key === 'cover.garage_door'), await text());
  // (0.37.0) on a phone the drawer covers the board: what is lit waits under it, and is there when it closes
  await el(page, (b) => b._openCause('timer.garage_open'));
  await until(() => el(page, (b) => (b._cz && !b._cz.logic && b._cz.chain && !b._cz.busy) || null), 8000);
  await fbq(page, '.drawer .tlbar [data-act="tl-back"]').click();
  await page.setViewportSize({ width: 412, height: 860 });
  await until(() => el(page, (b) => b._compact && b._$.litbar.classList.contains('covered')), 5000);
  const ph = await el(page, (b) => ({ lit: !!b._lit, hidden: b._$.litbar.hidden, shown: b._$.litbar.offsetHeight > 0, steps: b._$.drawer.querySelectorAll('.czchain .dbrow').length }));
  check('0.37.0 on a phone, where the drawer leaves no board, the bar of what is lit waits under the drawer', ph.lit && !ph.hidden && !ph.shown && ph.steps === 4, ph);
  await el(page, (b) => b._closeDrawer());
  const pc = await until(() => el(page, (b) => (b._$.litbar.offsetHeight > 0 ? { h: b._$.litbar.offsetHeight, list: b._olOn(), pad: parseFloat(b._$.outline.style.paddingBottom) || 0, lit: b._$.outline.querySelectorAll('.olrow.lit').length } : null)), 5000).catch(() => null);
  check('0.37.0 ... the drawer closed, it is there over the list, which leaves room for it under its last row', !!pc && pc.list && pc.pad >= pc.h && pc.lit === 2, pc);
  await el(page, (b) => b._clearLit());
  check('0.37.0 ... and cleared, the list takes the room back', await el(page, (b) => b._$.outline.style.paddingBottom === ''));
  check('0.26.0 Why?: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.26.0 the debugger reads as far back as picked: 15 minutes to 24 hours, kept for next time', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer .dback [data-act="dbg-back"]').first().waitFor();
  const backAsked = () => { const xs = [...fake.subs.values()].filter((v) => v.msg.type === 'logbook/event_stream'); const x = xs[xs.length - 1]; return x ? Math.round((Date.now() - Date.parse(x.msg.start_time)) / 60000) : null; };
  const on = () => el(page, (b) => (b._$.drawer.querySelector('.dback [aria-checked="true"]') || {}).textContent || '');
  check('0.26.0 the debugger starts 15 minutes back, said in its choice', (await on()) === '15 min' && Math.abs(backAsked() - 15) <= 1, { on: await on(), back: backAsked() });
  await fbq(page, '.drawer .dback [data-act="dbg-back"][data-v="1440"]').click();
  await until(() => el(page, (b) => (b._dbg && b._dbg.back === 1440 * 60000 && b._dbg.rec) || null), 5000);
  await page.waitForTimeout(300);
  check('0.26.0 ... 24 hours picked: the logbook is read from 24 hours back', (await on()) === '24 hours' && Math.abs(backAsked() - 1440) <= 1, { on: await on(), back: backAsked() });
  check('0.26.0 ... and kept for next time (per person)', await el(page, (b) => b._data.ui.dbgBack === 1440));
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer .dback [data-act="dbg-back"]').first().waitFor();
  check('0.26.0 ... the debugger opened again reads 24 hours back', (await on()) === '24 hours', await on());
  check('0.26.0 the debugger\'s reach: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.25.0 the sandbox never shows the board\'s live condition marks, even before they\'re cleared', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const e = await el(page, (b) => { const x = b._model.edges.find((y) => y.conds && y.conds.length); return x && x.id; });
  await el(page, (b, id) => { b._cond = new Map([[id, { ok: true, items: [] }]]); b._drawEdges(); }, e);
  check('0.25.0 outside the sandbox, a live condition mark is drawn', await el(page, (b) => b.shadowRoot.querySelectorAll('g.cres:not(.sbxc)').length > 0));
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => b._sbxOn() || null), 8000);
  await el(page, (b, id) => { b._cond = new Map([[id, { ok: true, items: [] }]]); b._drawEdges(); }, e);
  check('0.25.0 ... in the sandbox, none, even with results still held', await el(page, (b) => b.shadowRoot.querySelectorAll('g.cres:not(.sbxc)').length === 0));
  check('0.25.0 ... no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.24.0 the box\'s bar: a helper with nothing to change keeps Edit, off with the reason, and Details in More', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const hid = 'input_boolean.garage_auto_close';
  await el(page, (bb, k) => bb._select(k), hid);
  const on = await barItem(page, 'edit');
  check('0.24.0 a UI helper: Edit on its bar, on', on.count === 1 && !on.disabled, on);
  // set up in YAML without a unique ID: no registry entry, no settings to change
  await el(page, (bb, k) => { bb._entMap.delete(k); bb._select(null); bb._select(k); }, hid);
  const off = await barItem(page, 'edit');
  const why = await el(page, (bb) => { const x = bb._$.drawer.querySelector('.iacts [data-act="edit"]'); return x && x.getAttribute('title'); });
  check('0.24.0 ... without an ID, Edit stays on its bar, off, and says why', off.count === 1 && off.disabled && /YAML/.test(why || ''), { off, why });
  check('0.24.0 ... and Details is in More', (await barItem(page, 'open')).count === 1);
  check('0.24.0 ... no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.24.0 Layout → Show: what the board shows, out of the Key', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (bb) => { bb._data.ui.legend = true; bb._renderLegend(); });
  check('0.24.0 the Key has no switches any more', await el(page, (bb) => bb._$.legend.querySelectorAll('input').length === 0 && !!bb._$.legend.querySelector('.lgn')), null);
  await fbq(page, '[data-act="layout-menu"]').click();
  const items = await el(page, (bb) => [...bb._$.board.querySelectorAll('.menu [role="menuitemcheckbox"]')].map((x) => [x.dataset.act, x.dataset.tog || '', x.getAttribute('aria-checked')]));
  check('0.24.0 Layout → Show: outside items, suggestions, bundles (0.28.0), lookup-table arrows and connectors (0.30.0, off) and Node-RED flows as switches in the menu', JSON.stringify(items) === JSON.stringify([['show-tog', 'outside', 'true'], ['show-tog', 'suggest', 'true'], ['show-tog', 'bundles', 'true'], ['show-tog', 'lookups', 'false'], ['show-tog', 'connectors', 'false'], ['nr-tog', '', 'false']]), items);
  await fbq(page, '.menu [data-act="show-tog"][data-tog="outside"]').click();
  check('0.24.0 ... switching one changes what the board shows (for this function)', await until(() => el(page, (bb) => (bb._flt(bb._model.label).outside === false) || null), 3000).catch(() => false), null);
  await fbq(page, '[data-act="layout-menu"]').click();
  check('0.24.0 ... and the menu shows it switched', await el(page, (bb) => bb._$.board.querySelector('.menu [data-tog="outside"]').getAttribute('aria-checked') === 'false'), null);
  await page.keyboard.press('Escape');
  page.allowFail = [/^supervisor\/api$/];
  await el(page, (bb) => bb._nrSet(true));
  const toast = await until(() => el(page, (bb) => (!bb._$.toast.hidden && bb._$.toast.textContent) || null), 5000).catch(() => '');
  check('0.24.0 Node-RED switched on but not readable: the board says why at once', /Supervisor|no app|Node-RED/i.test(toast || ''), toast);
  await el(page, (bb) => bb._nrSet(false));
  check('0.24.0 Layout → Show: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.28.0 bundles: five settings read by one automation (an invented function in the garage), in a tray with one arrow
test('0.28.0 bundles: boxes wired alike share a tray and one arrow; a member lights it, the tray moves them, one dragged out gets its own; Keep as frame; Show turns it off', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser, { viewport: { width: 1500, height: 900 } });
  const garage = await openFn(page, /garage/i);
  const ids = [];
  for (const nm of ['Flow limit', 'Flow minimum', 'Flow cooldown', 'Flow window', 'Flow margin']) {
    const h = await fake._helper('input_number', 'create', { name: nm, min: 0, max: 100, step: 1 });
    ids.push('input_number.' + h.id);
    fake.entities.get('input_number.' + h.id).labels = [garage];
  }
  await addPiece(page, fake, 'automation.fb_flow', { alias: 'FB flow', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door' }], conditions: [{ condition: 'template', value_template: '{{ ' + ids.map((i) => `states('${i}')`).join(' ~ ') + ' }}' }], actions: [] }, [garage]);
  await fake.idle(400);
  await el(page, (b, l) => b._open(l), garage);
  await until(() => el(page, (b) => (b._trays || []).length || null), 10000);
  await el(page, (b) => b._arrange());
  await fake.idle(300);
  const t = await el(page, (b) => ({ n: b._trays.length, members: b._trays[0].members, title: b.shadowRoot.querySelector('.tray .btitle').textContent, bdl: b.shadowRoot.querySelectorAll('.edges path.e.bdl').length, count: [...b.shadowRoot.querySelectorAll('.edges text.bcount')].map((x) => x.textContent), drawn: b._ortho.ids }));
  check('0.28.0 five settings read by one automation: one tray holding them', t.n === 1 && t.members.length === 5 && ids.every((i) => t.members.includes(i)), t);
  check('0.28.0 ... named for what they share', t.title === '5 read by FB flow', t.title);
  check('0.28.0 ... one arrow for the five, saying how many', t.bdl === 1 && t.count.join() === '5' && !t.drawn.some((id) => ids.some((i) => id === i + '>automation.fb_flow')), t);
  // a member traces and lights the tray's arrow
  const lit = await el(page, (b, k) => { b._setTrace(b._busEdgesOf(k)); const tr = [...(b._trace || [])]; b._setTrace(null); b._select(k); b._drawEdges(); const p = b.shadowRoot.querySelector('.edges path.e.bdl'); return { tr, hi: p && p.classList.contains('hi') }; }, ids[2]);
  check('0.28.0 pointing at a box in the tray traces the tray\'s arrow; selecting it lights the arrow', lit.tr.length === 1 && /^bundle:/.test(lit.tr[0]) && lit.hi, lit);
  await el(page, (b) => b._select(null));
  // the tray's heading moves its boxes together, as one Undo step
  const before = await el(page, (b, ks) => ks.map((k) => [b._model.nodes.get(k).x, b._model.nodes.get(k).y]), ids);
  const hb = await fbq(page, '.tray .bhead').boundingBox();
  await page.mouse.move(hb.x + 20, hb.y + 10); await page.mouse.down();
  await page.mouse.move(hb.x + 120, hb.y + 70, { steps: 8 }); await page.mouse.up();
  const after = await el(page, (b, ks) => ({ pos: ks.map((k) => [b._model.nodes.get(k).x, b._model.nodes.get(k).y]), saved: ks.every((k) => b._layout(b._model.label).nodes[k]), k: b._view.k, trays: b._trays.length }), ids);
  const moved = after.pos.map((p, i) => [p[0] - before[i][0], p[1] - before[i][1]]);
  check('0.28.0 dragging the tray\'s heading moves all its boxes, the same way, and keeps them there', after.saved && moved.every((d) => d[0] > 20 && d[1] > 10 && Math.abs(d[0] - moved[0][0]) < 1 && Math.abs(d[1] - moved[0][1]) < 1), { moved, after });
  await fbq(page, '[data-act="undo"]').first().click();
  await fake.idle(200);
  const back = await el(page, (b, ks) => ks.map((k) => [b._model.nodes.get(k).x, b._model.nodes.get(k).y]), ids);
  check('0.28.0 ... and Undo puts them back', back.every((p, i) => p[0] === before[i][0] && p[1] === before[i][1]), { back, before });
  // one box dragged far away leaves the tray and has its own arrow again
  const out = await el(page, (b, k) => {
    const L = b._layout(b._model.label), n = b._model.nodes.get(k);
    b._freeze(L); n.x += 1500; L.nodes[k] = { x: n.x, y: n.y }; b._render(); b._drawEdges();
    return { members: b._trays[0] && b._trays[0].members.length, own: b._ortho.ids.includes(k + '>automation.fb_flow'), count: [...b.shadowRoot.querySelectorAll('.edges text.bcount')].map((x) => x.textContent).join() };
  }, ids[4]);
  check('0.28.0 a box dragged away from its tray leaves it, with its own arrow; the tray keeps the rest', out.members === 4 && out.own && out.count === '4', out);
  // Keep as frame: a frame of its own where the tray is, the tray drawn as the frame
  await fbq(page, '.tray .bkeep').click();
  const fr = await el(page, (b) => { const L = b._layout(b._model.label); return { frames: L.frames.map((f) => f.title), framed: !!b.shadowRoot.querySelector('.tray.framed'), head: !!b.shadowRoot.querySelector('.tray .bhead') }; });
  check('0.28.0 Keep as frame: a frame named for the tray, the tray drawn as it', fr.frames.includes('4 read by FB flow') && fr.framed && !fr.head, fr);
  // Layout → Show turns bundles off for this function: the arrows are each box's own again
  const show = await el(page, (b) => b._showItems().find((x) => x.data && x.data.tog === 'bundles'));
  check('0.28.0 Layout → Show has the bundles switch, on', !!show && show.checked === true, show);
  await el(page, (b) => b._setShow('bundles', false));
  const off = await el(page, (b, ks) => ({ trays: b.shadowRoot.querySelectorAll('.tray').length, bdl: b.shadowRoot.querySelectorAll('.edges path.e.bdl').length, own: ks.every((k) => b._ortho.ids.includes(k + '>automation.fb_flow')) }), ids);
  check('0.28.0 ... off: no trays, each box its own arrow', off.trays === 0 && off.bdl === 0 && off.own, off);
  await el(page, (b) => b._setShow('bundles', true));
  check('0.28.0 bundles: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// a function shaped like a real one that tangled (two alike units sharing their automations and scripts, arrows
// running back), written as Home Assistant YAML and loaded as it would be: invented names, the real shape
function twinUnits() {
  const U = ['north', 'south'], fn = { input_boolean: {}, input_text: { not_running: { name: 'Not running' } }, input_number: {}, script: {}, automation: [] };
  const unit = (u) => ({ plug: `switch.${u}_plug`, power: `sensor.${u}_power`, pob: `select.${u}_power_on`, off: `number.${u}_off_timer`, on: `number.${u}_on_timer`, run: `binary_sensor.${u}_running`, alarm: `input_boolean.${u}_alarm`, reason: `input_text.${u}_reason`, svc: `input_boolean.${u}_service`, temp: `sensor.${u}_temp`, tst: `sensor.${u}_temp_status` });
  const map = Object.fromEntries(U.map((u) => [u, unit(u)]));
  U.forEach((u) => { fn.input_boolean[u + '_alarm'] = { name: u + ' alarm' }; fn.input_boolean[u + '_service'] = { name: u + ' service' }; fn.input_text[u + '_reason'] = { name: u + ' reason' }; });
  ['power_min', 'no_power_minutes', 'offline_minutes', 'long_run_hours', 'repeat_minutes', 'volume', 'service_hours', 'temp_alarm', 'temp_warn', 'temp_delay', 'temp_stale'].forEach((k) => { fn.input_number[k] = { name: k.replace(/_/g, ' '), min: 0, max: 100, step: 1 }; });
  fn.script.fix_plug = { alias: 'Fix plug', sequence: [{ variables: { fz: map } }, { action: 'switch.turn_on', target: { entity_id: '{{ fz[unit].plug }}' } }] };
  fn.script.send_alert = { alias: 'Send alert', sequence: [{ variables: { fz: map } }, { action: 'input_text.set_value', target: { entity_id: '{{ fz[unit].reason }}' }, data: { value: 'x' } }, { action: 'input_boolean.turn_on', target: { entity_id: '{{ fz[unit].alarm }}' } }, { action: 'notify.phone' }, { action: 'persistent_notification.create', data: { message: 'x' } }] };
  fn.script.announce = { alias: 'Announce', sequence: [{ variables: { vol: "{{ states('input_number.volume') }}" } }, { action: 'media_player.volume_set', target: { entity_id: ['media_player.kitchen', 'media_player.hall'] }, data: { volume_level: '{{ vol }}' } }] };
  fn.script.repeat_alarm = { alias: 'Repeat alarm', sequence: [{ repeat: { while: [{ condition: 'state', entity_id: U.map((u) => map[u].alarm), match: 'any', state: 'on' }], sequence: [{ action: 'script.announce' }, { wait_template: "{{ is_state('input_boolean.north_alarm','off') }}", timeout: { minutes: "{{ states('input_number.repeat_minutes') }}" } }] } }] };
  fn.script.pause_alarms = { alias: 'Pause alarms', sequence: [{ action: 'automation.turn_off', target: { entity_id: 'automation.monitor' } }, { action: 'input_boolean.turn_off', target: { entity_id: U.map((u) => map[u].alarm) } }, { action: 'notify.phone' }] };
  const trig = (ids, extra) => Object.assign({ trigger: 'state', entity_id: ids }, extra || {});
  fn.automation.push({ id: 'monitor', alias: 'Monitor', variables: { fz: map, offline: "{{ states('input_number.offline_minutes') }}", nopower: "{{ states('input_number.no_power_minutes') }}", delay: "{{ states('input_number.temp_delay') }}" },
    triggers: [trig(U.map((u) => map[u].plug), { to: 'off' }), trig(U.map((u) => map[u].pob)), trig(U.flatMap((u) => [map[u].off, map[u].on])), trig(U.map((u) => map[u].svc), { to: 'off' }), trig(U.map((u) => map[u].run), { to: 'on' }),
      ...U.map((u) => ({ trigger: 'numeric_state', entity_id: map[u].power, above: 'input_number.power_min', for: { hours: "{{ states('input_number.long_run_hours') }}" } })),
      ...U.map((u) => trig(map[u].svc, { to: 'on', for: { hours: "{{ states('input_number.service_hours') }}" } })), ...U.map((u) => trig(map[u].tst, { to: 'warning', for: { minutes: "{{ states('input_number.temp_warn') }}" } })),
      ...U.map((u) => ({ trigger: 'template', value_template: `{{ states('${map[u].temp}') | float > states('input_number.temp_alarm') | float or (now() - states.${map[u].temp}.last_reported).seconds > states('input_number.temp_stale') | float }}` }))],
    conditions: [{ condition: 'template', value_template: '{{ true }}' }],
    actions: [{ action: 'script.fix_plug' }, { action: 'script.send_alert' }, { action: 'input_text.set_value', target: { entity_id: '{{ fz[f].reason }}' }, data: { value: 'x' } }, { action: 'notify.phone' }, { action: 'persistent_notification.create', data: { message: 'x' } }] });
  fn.automation.push({ id: 'alarm_handler', alias: 'Alarm handler', triggers: [trig(U.map((u) => map[u].alarm), { to: 'on' }), trig(U.map((u) => map[u].alarm), { to: 'off' }), { trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'ACK' } }],
    actions: [{ action: 'script.turn_on', target: { entity_id: 'script.repeat_alarm' } }, { action: 'persistent_notification.dismiss', data: { notification_id: 'x' } }, ...U.map((u) => ({ action: 'input_text.set_value', target: { entity_id: map[u].reason }, data: { value: '' } })), { action: 'notify.phone' }] });
  fn.automation.push({ id: 'nightly', alias: 'Nightly check', triggers: [{ trigger: 'time_pattern', minutes: '/10' }, trig(U.map((u) => map[u].run), { to: 'off' })],
    actions: [{ action: 'input_text.set_value', target: { entity_id: 'input_text.not_running' }, data: { value: "{{ states('input_text.not_running') }}" } }, { action: 'notify.phone' }, { action: 'automation.turn_off', target: { entity_id: 'automation.monitor' } }] });
  fn.automation.push({ id: 'resume', alias: 'Resume', triggers: [{ trigger: 'time', at: '07:00:00' }, { trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'PAUSE' } }],
    actions: [{ action: 'script.pause_alarms' }, { action: 'automation.turn_on', target: { entity_id: 'automation.monitor' } }, { action: 'notify.phone' }] });
  return fn;
}
test('0.28.0 a function shaped like a real tangle: bundled, laid out both ways with no arrows within 16 px, none through a box, every crossing hops', async ({ browser, fake }) => {
  const { loadFunction } = require('./yamlhome');
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1600, height: 1000 } });
  const label = await loadFunction(fake, twinUnits(), 'Twin units');
  await until(() => el(page, (b) => !!(b._data && !b._booting) || null), 20000);
  await el(page, (b, l) => { b._store.changed('reg'); b._data.functions.push(l); }, label);
  // (the board has read the registries with the new label in them before it opens the function)
  await until(() => el(page, async (b, l) => { if (!b._labelMap.has(l)) await b._loadRegistries(); return b._labelMap.has(l) || null; }, label), 30000);
  await fake.idle(500);
  await el(page, (b, l) => b._open(l), label);
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 40000 });
  await fake.idle(500);
  for (const dir of ['right', 'down']) {
    const res = {};
    for (const on of [false, true]) {
      // (0.37.0: a function this size is laid out off the page: Auto-arrange is done when its promise is, and the
      // arrows when their routes are in)
      const s = await el(page, async (b, [dir, on]) => {
        const L = b._layout(b._model.label);
        if (dir === 'down') L.dir = 'down'; else delete L.dir;
        b._setFlt(b._model.label, 'bundles', on);
        await b._arrange();
        await new Promise((r) => { const c = () => (b._routeWant || b._layFlight.size ? setTimeout(c, 10) : r()); c(); });
        return { trays: (b._trays || []).length, drawn: b._ortho.ids.length, all: b._visEdges().length };
      }, [dir, on]);
      s.r = await board(page).evaluate(routeCheck, { min: 16 });
      s.h = await board(page).evaluate(hopCheck);
      res[on ? 'on' : 'off'] = s;
    }
    const { on, off } = res;
    check(`0.28.0 twin units ${dir}: boxes wired alike in trays, fewer arrows drawn`, on.trays >= 2 && on.drawn < on.all && off.trays === 0, { on: [on.trays, on.drawn, on.all], off: off.trays });
    check(`0.28.0 twin units ${dir}: no arrow through a box`, !on.r.error && on.r.through === 0, on.r);
    // left to right: none closer than 16 px, every crossing hops. Top to bottom one crowded gap is still tight
    // in some shapes (a later pass of the router): no more than without bundles, and a few at most
    if (dir === 'right') check('0.28.0 twin units right: arrows at least 16 px apart, every crossing hops', on.r.close === 0 && on.h.missed === 0, { r: on.r, h: on.h });
    else check('0.28.0 twin units down: bundles leave no more arrows too close than without them, and a few at most', on.r.close <= off.r.close && on.r.close <= 8 && on.h.missed <= 16, { on: [on.r.close, on.h.missed], off: [off.r.close, off.h.missed] });
  }
  check('0.28.0 twin units: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 the Tune rework (after a first evening with it on a phone): a component's Tune reads as what it does, with a
// control in each sentence where a number or a time is, its unit after it, and a pin after each control; a duration is
// one number and its unit; anything else (a state, a text, the name, the run mode) is added from "not listed"; a step's
// menu switches it off, explains its template, makes a value a setting; the function's Tune is never empty: what's
// pinned, then each other part's main values, each with a pin. (0.29.0's Quick Tune: the values worth tuning, the
// folds and a component's Configure screen are gone; a click beside the drawer still keeps unsaved changes)
test('0.37.0 Tune: sentences with knobs, units, one-field durations, not listed, a pin on each value, a step\'s menu, and the function\'s Tune never empty', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_quick', uid = 'fbfb_quick', K2 = 'automation.fb_fan', Y = 'automation.fb_quick_yaml';
  await fake.setState('sensor.fb_lux', '12', { friendly_name: 'Porch brightness', unit_of_measurement: 'lx' });
  await addPiece(page, fake, K, { alias: 'Porch light: dusk', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on', for: '00:00:10' }],
    conditions: [{ condition: 'numeric_state', entity_id: 'sensor.fb_lux', below: 30 }, { condition: 'time', after: '17:30:00', before: '23:30:00' }, { condition: 'template', value_template: '{{ is_state("cover.garage_door", "closed") }}' }],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 30, transition: 2, effect: 'calm' } }, { delay: '00:02:00' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await addPiece(page, fake, K2, { alias: 'Hall fan', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '01:01:01' }], actions: [{ delay: 5 }, { delay: 5 }] }, [lid]);
  fake.entities.set(Y, { entity_id: Y, id: 'fbidquickyaml', platform: 'automation', unique_id: 'quick_yaml_uid', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'YAML morning', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autoByEntity[Y] = { id: 'quick_yaml_uid', alias: 'YAML morning', triggers: [{ trigger: 'time', at: '07:00:00' }], actions: [{ delay: 20 }] };
  await fake.setState(Y, 'on', { friendly_name: 'YAML morning', id: 'quick_yaml_uid', last_triggered: null, mode: 'single', current: 0 });
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, ks) => (bb._model && ks.every((k) => bb._model.nodes.has(k))) || null, [K, K2, Y]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const P = (x) => JSON.stringify(x);
  const lineOf = (p) => el(page, (b, sel) => { const x = b._$.drawer.querySelector(sel); return x ? { text: [...x.querySelector('.tlt').childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join(''), knobs: [...x.querySelectorAll('.tk')].map((k) => k.dataset.fp.split('|')[1]), units: [...x.querySelectorAll('.tu')].map((u) => u.textContent), cls: x.className, more: !!x.querySelector('[data-act="tune-step"]') } : null; }, tline(p));
  const inp = (k, p, extra = '') => `.tune [data-k="${k}"][data-p='${P(p)}']${extra}`;
  const put = (sel, v, ev = 'input') => el(page, (bb, [s, val, e]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event(e, { bubbles: true, composed: true })); return true; }, [sel, v, ev]);
  const draft = (k) => el(page, (bb, key) => bb._tuneItemOf(key).draft, k);
  const pins = () => el(page, (bb, l) => (bb._layout(l).pins || []).map((p) => p.k + '|' + p.sig + (p.name ? '=' + p.name : '')), lid);

  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const L = { trig: await lineOf(['triggers', 0]), below: await lineOf(['conditions', 0]), win: await lineOf(['conditions', 1]), tpl: await lineOf(['conditions', 2]), on: await lineOf(['actions', 0]), wait: await lineOf(['actions', 1]), offl: await lineOf(['actions', 2]) };
  check('0.37.0 each step is a sentence with its values in place: a state that has lasted, a threshold, a window of time, an action with its level and its fade, a wait',
    L.trig.text === 'Movement Backyard has been on for []' && L.below.text === 'Porch brightness is below []' && L.win.text === 'Between [] and []' && /Bed Light, brightness pct \[\], over \[\]$/.test(L.on.text) && L.wait.text === 'Wait []', L);
  check('0.37.0 ... units where they are known: the sensor\'s own on a threshold, % on a percentage, s on a fade', L.below.units.join() === 'lx' && L.on.units.join() === '%,s', [L.below.units, L.on.units]);
  check('0.37.0 ... a step with nothing to tune is a quiet line (a template has its menu, to explain it); a text (the effect) is not offered',
    /quiet/.test(L.tpl.cls) && L.tpl.more && /quiet/.test(L.offl.cls) && L.on.knobs.join() === [P(['actions', 0, 'data', 'brightness_pct']), P(['actions', 0, 'data', 'transition'])].join(), [L.tpl, L.offl, L.on]);
  // (the sensor's box comes once the new automation's config has been read: under jitter that is after the panel)
  await until(() => el(page, (bb) => (bb._model && bb._model.nodes.has('binary_sensor.movement_backyard')) || null), 8000).catch(() => null);
  const hov = await el(page, (bb, sel) => { const x = bb._$.drawer.querySelector(sel); x.querySelector('.tlt').dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true })); return { hk: x.dataset.hk, hov: bb._hov }; }, tline(['triggers', 0]));
  check('0.37.0 pointing at a step lights the box it names on the board', hov.hk === 'binary_sensor.movement_backyard' && hov.hov === hov.hk, hov);
  // (0.37.0rc3) which box a line names is settled when it is pointed at, not when the panel was drawn
  const hov2 = await el(page, (bb, sel) => { const x = bb._$.drawer.querySelector(sel).querySelector('.tlt'), over = () => x.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true }));
    const k = 'binary_sensor.movement_backyard', n = bb._model.nodes.get(k); bb._model.nodes.delete(k); bb._hover(null); over(); const gone = bb._hov; bb._model.nodes.set(k, n); over(); return { gone, back: bb._hov }; }, tline(['triggers', 0]));
  check('0.37.0 ... by what is on the board when it is pointed at (a box not drawn yet lights once it is)', hov2.gone == null && hov2.back === 'binary_sensor.movement_backyard', hov2);
  const tm = await stepMenu(page, ['conditions', 2]), wm = await stepMenu(page, ['actions', 1]);
  // (b9) a step's menu also has what is done to the step itself (edit, pin, move, duplicate, delete): those have their own case
  const own = (m) => m.filter((x) => !/^tune-st-/.test(x.act)).map((x) => x.act).join();
  check('0.37.0 a step\'s menu: switch it off, explain its template; a value that Home Assistant can read from a helper can be made a setting',
    own(tm) === 'tune-on,tune-tpl' && /Explain/.test(tm.find((x) => x.act === 'tune-tpl').text) && own(wm) === 'tune-on,tune-mkset' && /Make .* a setting/.test(wm.find((x) => x.act === 'tune-mkset').text), { tm, wm });

  // a time to the minute, written back with its seconds; a duration's unit changed; hours, minutes and seconds only when it needs them
  const t0 = await el(page, (bb, s) => { const i = bb._$.drawer.querySelector(s); return { v: i.value, step: i.getAttribute('step'), type: i.type }; }, inp(K, ['conditions', 1, 'after']));
  await put(inp(K, ['conditions', 1, 'after']), '18:00');
  check('0.37.0 a time of day is set to the minute (unless it has seconds), and written the way it was', t0.type === 'time' && t0.v === '17:30' && t0.step === null && (await draft(K)).conditions[1].after === '18:00:00', t0);
  await put(inp(K, ['triggers', 0, 'for'], '[data-u="unit"]'), 'm', 'change');
  const d1 = (await draft(K)).triggers[0].for;
  await put(inp(K, ['triggers', 0, 'for'], '[data-u="n"]'), '1.5');
  const d2 = (await draft(K)).triggers[0].for;
  check('0.37.0 a duration\'s unit changed keeps its number (10 s to 10 min); a part of a unit is written out ("00:01:30")', d1 === '00:10:00' && d2 === '00:01:30', [d1, d2]);
  await el(page, (bb) => { bb.shadowRoot.activeElement.blur(); bb._tuneDraw(); });
  const boxes = await el(page, (bb, s) => { const g = bb._$.drawer.querySelector(s); return g ? { one: g.closest('.tdur').classList.contains('tdone'), n: g.value } : null; }, inp(K, ['triggers', 0, 'for'], '[data-u="n"]'));
  check('0.37.0 ... drawn again, 1 min 30 s is 90 s: still one number', boxes && boxes.one && boxes.n === '90', boxes);
  await el(page, (bb) => bb._tuneDiscard());

  // not listed: what else the automation has, a step's values first then its own settings; picked, it's in its place
  await fbq(page, '.drawer .tune [data-act="tune-add"]').click();
  const menu = await el(page, (bb) => ({ title: bb._menuEl.querySelector('.mtitle').textContent, items: [...bb._menuEl.children].slice(1).map((x) => (x.classList.contains('msep') ? '|' : x.textContent)) }));
  check('0.37.0 Add a value not listed: the states and texts in its steps, said by their step (b10: its name, description and run mode are always under Settings)',
    menu.title === 'Add a value not listed…' && menu.items.join(';') === 'Movement Backyard turns on: the state it changes to;Turn on Bed Light: effect', menu);
  await el(page, (bb, p) => bb._menuEl.querySelector(`[data-act="tune-add-val"][data-p='${p}']`).click(), P(['triggers', 0, 'to']));
  const added = await el(page, (bb, s) => { const i = bb._$.drawer.querySelector(s); return i ? { v: i.value, focus: bb.shadowRoot.activeElement === i, text: i.closest('.tk').classList.contains('ttextk') } : null; }, inp(K, ['triggers', 0, 'to']));
  const tl2 = await lineOf(['triggers', 0]);
  check('0.37.0 ... picked, the state is a control in its step, with the focus; the step still reads', added && added.v === 'on' && added.focus && added.text && tl2.knobs.length === 2 && tl2.text === 'Movement Backyard changes to [] for []', { added, tl2 });
  await put(inp(K, ['triggers', 0, 'to']), 'off');
  check('0.37.0 ... and it is changed like any other', (await draft(K)).triggers[0].to === 'off', null);
  await el(page, (bb) => bb._tuneDiscard());
  const sets = await el(page, (bb) => ({ head: (bb._$.drawer.querySelector('.tune .tsets h4') || {}).textContent, rows: [...bb._$.drawer.querySelectorAll('.tune .tsets .tfld')].map((x) => x.dataset.fp.split('|')[1]), pin: bb._$.drawer.querySelectorAll('.tune .tsets [data-act="tune-pin"]').length, after: !!bb._$.drawer.querySelector('.tune .tgrp ~ .tsets') }));
  check('0.37.0 (b10) its name, description and run mode are always under Settings, after its steps, each with a pin of its own', sets.head === 'Settings' && sets.rows.join() === '["alias"],["description"],["mode"]' && sets.pin === 3 && sets.after, sets);
  // the run mode set to queued: how many at once appears (Home Assistant's 10), and written only when it isn't 10
  await el(page, (bb, k) => { const b = [...bb._$.drawer.querySelectorAll('.tune .tsets [data-act="tune-choice"]')].find((x) => x.dataset.v === 'queued'); b.click(); }, K);
  const mx = await el(page, (bb, k) => { const i = bb._$.drawer.querySelector(`.tune .tsets [data-p='["max"]']`); return { v: i && i.value, draft: bb._tuneItemOf(k).draft }; }, K);
  check('0.37.0 (b10) queued or parallel: how many runs at once is there to set, 10 as Home Assistant has it, and no key is written for 10', mx.v === '10' && mx.draft.mode === 'queued' && !('max' in mx.draft), mx);
  await put(inp(K, ['max']), '3');
  check('0.37.0 ... another number is written', (await draft(K)).max === 3, await draft(K));
  await el(page, (bb) => bb._tuneDiscard());
  // a text added from "not listed" and left unpinned (it isn't listed again next time, below)
  await fbq(page, '.drawer .tune [data-act="tune-add"]').click();
  await el(page, (bb, p) => bb._menuEl.querySelector(`[data-act="tune-add-val"][data-p='${p}']`).click(), P(['actions', 0, 'data', 'effect']));

  // a pin on each value: pressed in place, one layout step, the focus kept; a value added and pinned stays shown
  // (0.37.0rc2) a line has one pin, at its right edge: with one value it pins that value; with more (the trigger's
  // For and To here) it opens the list of what the line has to pin
  const pinSel = (k, re) => el(page, (bb, [key, r]) => [...bb._$.drawer.querySelectorAll(`.tune [data-act="tune-pin"][data-k="${key}"]`)].map((b) => b.dataset.sig).concat(...[...bb._$.drawer.querySelectorAll(`.tune [data-act="tune-pins"][data-k="${key}"]`)].map((b) => JSON.parse(b.dataset.s))).find((x) => new RegExp(r).test(x)), [k, re]);
  const pinClick = async (sig) => {
    const direct = await el(page, (bb, x) => { const b = [...bb._$.drawer.querySelectorAll('.tune [data-act="tune-pin"]')].find((y) => y.dataset.sig === x); if (b) { b.click(); return true; } [...bb._$.drawer.querySelectorAll('.tune [data-act="tune-pins"]')].find((y) => JSON.parse(y.dataset.s).includes(x)).click(); return false; }, sig);
    if (!direct) await el(page, (bb, x) => [...bb._menuEl.querySelectorAll('[data-act="tune-st-pin"]')].find((y) => y.dataset.sig === x).click(), sig);
    return direct;
  };
  const dSig = await pinSel(K, '#delay$'), bSig = await pinSel(K, 'brightness_pct$'), toSig = await pinSel(K, '#to$');
  const direct = [await pinClick(dSig), await pinClick(toSig)];
  const p1 = await el(page, (bb, [l, s]) => { const x = [...bb._$.drawer.querySelectorAll('.tune [data-act="tune-pins"]')].find((y) => JSON.parse(y.dataset.s).includes(s)); return { on: x.classList.contains('on'), last: x === x.closest('.tline').lastElementChild, menu: x.getAttribute('aria-haspopup'), label: x.getAttribute('aria-label'), focus: bb.shadowRoot.activeElement === x, n: bb._undoStack.length, step: bb._undoStack[bb._undoStack.length - 1].text, stored: (bb._layout(l).pins || []).map((p) => p.sig) }; }, [lid, toSig]);
  check('0.37.0 a line\'s pin is pressed once something of it is pinned: kept in the function\'s layout, one Undo step each, the focus back on it, named for its step; a line with two values lists them',
    direct.join() === 'true,false' && p1.on && p1.last && p1.menu === 'menu' && p1.focus && p1.n === 2 && /Pin a step or a value/.test(p1.step) && p1.stored.join() === [dSig, toSig].join() && /Movement Backyard turns on/.test(p1.label), { p1, direct });
  await el(page, (bb) => { bb._closeDrawer(); bb._tune.extra.clear(); });
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const again = await el(page, (bb, [a, b]) => ({ to: !!bb._$.drawer.querySelector(a), name: !!bb._$.drawer.querySelector(b), sets: bb._$.drawer.querySelectorAll('.tune .tsets').length }), [inp(K, ['triggers', 0, 'to']), inp(K, ['actions', 0, 'data', 'effect'])]);
  check('0.37.0 a value added and pinned is shown from then on; one added and not pinned is not listed again next time', again.to && !again.name && again.sets === 1, again);
  await pinClick(toSig);
  check('0.37.0 ... pressed again, it is unpinned (and not listed again, unless it was changed)', (await pins()).join() === K + '|' + dSig && !(await el(page, (bb, s) => !!bb._$.drawer.querySelector(s), inp(K, ['triggers', 0, 'to']))), await pins());

  // two steps alike can't be told apart: their pins are off and say why; a long duration keeps its three fields
  await editBox(page, K2);
  await until(() => el(page, (bb, k) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.items[0].key === k && bb._$.drawer.querySelector('.tune .tlines')) || null, K2), 8000);
  const twins = await el(page, (bb) => ({ off: [...bb._$.drawer.querySelectorAll('.tune .tgrp[data-key="actions"] .tpin')].map((x) => x.disabled + ':' + x.getAttribute('aria-label')), three: [...bb._$.drawer.querySelectorAll('.tune .tgrp[data-key="triggers"] .tdur input')].map((x) => x.dataset.u + '=' + x.value).join(), one: !!bb._$.drawer.querySelector('.tune .tgrp[data-key="triggers"] .tdone') }));
  check('0.37.0 two steps alike can\'t be pinned, and say why; a duration that needs them keeps hours, minutes and seconds', twins.off.length === 2 && twins.off.every((x) => /^true:Two steps here are alike/.test(x)) && twins.three === 'h=1,m=1,s=1' && !twins.one, twins);

  // click away: with an unsaved change Tune stays and says why; with none it closes
  const clickEmpty = async () => { await el(page, (bb) => { bb._view.x += 4000; bb._applyView && bb._applyView(); }); const vp = await fbq(page, '.vp').boundingBox(); await page.mouse.click(vp.x + 12, vp.y + vp.height - 12); };
  await put(inp(K2, ['triggers', 0, 'for'], '[data-u="m"]'), '5');
  await clickEmpty();
  await page.waitForTimeout(300);
  const held = await el(page, (bb) => ({ open: bb._dw.is('tune'), toast: bb._$.toast.hidden ? '' : bb._$.toast.textContent }));
  check('0.29.0 a click beside the drawer with an unsaved change: Tune stays open and says why', held.open && /aren't saved/.test(held.toast), held);
  await el(page, (bb) => bb._tuneDiscard());
  await clickEmpty();
  check('0.29.0 ... with nothing unsaved it closes as any drawer does', await until(() => el(page, (bb) => !bb._dw.state || null), 3000).catch(() => false), null);

  // the function's Tune: what's pinned, then each other part's main values; a part set up in YAML has none to change
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  const fnView = () => el(page, (bb) => ({ lead: (bb._$.drawer.querySelector('.tune .tlead') || {}).textContent, sup: [...bb._$.drawer.querySelectorAll('.tune .tsup')].map((x) => x.textContent),
    secs: [...bb._$.drawer.querySelectorAll('.tune .tfn')].map((s) => ({ key: s.dataset.key, part: s.classList.contains('tpart'), name: s.querySelector('h4').textContent, open: (s.querySelector('[data-act="tune-open"]') || {}).textContent,
      lines: [...s.querySelectorAll('.tline')].map((x) => [...x.querySelector('.tlt').childNodes].map((n) => (n.nodeType === 3 ? n.textContent : '[]')).join('')), pins: [...s.querySelectorAll('.tpin')].map((x) => (x.disabled ? 'x' : x.getAttribute('aria-pressed') === 'true' ? '1' : '0')).join('') })) }));
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tune .tfn')) || null), 8000);
  const f1 = await fnView(), s1 = (k) => f1.secs.find((s) => s.key === k);
  check('0.37.0 the function\'s Tune: Pinned (the part it is in, its value in its sentence, the pin pressed), then From the other parts',
    f1.sup.join('|') === 'Pinned|From the other parts' && f1.secs.length === 2 && s1(K) && !s1(K).part && s1(K).lines.join('|') === 'Wait []' && s1(K).pins === '1' && s1(K).open === 'All of it' && /What you pinned/.test(f1.lead), f1);
  check('0.37.0 ... another part\'s main values, each with a pin (two steps alike with none); a part set up in YAML is left to its own Tune',
    s1('part|' + K2) && s1('part|' + K2).name === 'Hall fan' && s1('part|' + K2).lines.join('|') === 'Wait []|Wait []|Movement Backyard has been off for []' && s1('part|' + K2).pins === 'xx0' && !f1.secs.some((s) => /yaml/i.test(s.key)), f1.secs);
  // pinned from there: it joins Pinned, the focus with it
  const fSig = await pinSel(K2, '#for$');
  await fbq(page, `.drawer .tune [data-act="tune-pin"][data-k="${K2}"][data-sig="${fSig}"]`).click();
  const f2 = await fnView(), s2 = (k) => f2.secs.find((s) => s.key === k);
  const foc2 = await el(page, (bb) => { const a = bb.shadowRoot.activeElement; return a && { act: a.dataset.act, sig: a.dataset.sig, pressed: a.getAttribute('aria-pressed') }; });
  check('0.37.0 a value pinned from the function\'s Tune joins Pinned, under its part, the focus on its pin; with every part pinned the two headings go',
    f2.sup.length === 0 && f2.secs.length === 2 && s2(K2) && !s2(K2).part && s2(K2).lines.join('|') === 'Movement Backyard has been off for []' && s2(K2).pins === '1' && foc2 && foc2.sig === fSig && foc2.pressed === 'true', { f2, foc2 });
  // changed here, saved through the same Review and Save
  await put(inp(K, ['actions', 1, 'delay'], '[data-u="n"]'), '4');
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => (fake.autos[uid].actions[1].delay === '00:04:00') || null, 8000);
  check('0.37.0 ... a value changed in the function\'s Tune is saved as ever (written the way it was)', fake.autos[uid].actions[1].delay === '00:04:00' && fake.autos[uid].triggers[0].for === '00:00:10', fake.autos[uid]);

  // Arrange (the function's): a name of its own shown over the sentence; Unpin all, and the function's Tune is still not empty
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tune.tfcfg') || null), 3000);
  const arr = await el(page, (bb) => ({ title: bb._$.drawer.querySelector('.dtitle').textContent, ph: [...bb._$.drawer.querySelectorAll('.tfcfg .tpname')].map((x) => x.placeholder) }));
  check('0.37.0 Arrange names each pinned value by its sentence, what it is now marked in it, not by a YAML word', /^Arrange · /.test(arr.title) && arr.ph.join('|') === 'Wait [4 min]|Movement Backyard has been off for [1 h 1 min 1 s]', arr);
  // Add values: any of a part's values, listed or not, each said by its sentence; pinned without opening the part
  await el(page, (bb, k) => { const i = bb._$.drawer.querySelector('.tfcfg .tpadd'); i.value = k; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }, K);
  const avail = await until(() => el(page, (bb, k) => { const bs = [...bb._$.drawer.querySelectorAll(`.tfcfg [data-act="tune-pin"][data-k="${k}"]`)].filter((b) => /^Pin$/.test(b.textContent.trim())); return bs.length ? bs.map((b) => b.closest('.fbrow').querySelector('.fbrt').textContent) : null; }, K), 8000);
  check('0.37.0 Arrange → Add values lists a part\'s values not pinned yet by their sentences, the value marked (two in one step told apart), those not listed too (a state, its name)',
    avail.includes('Turn on Bed Light, brightness pct [30 %]') && avail.includes('Movement Backyard changes to [on] for 10 s') && avail.includes('Between [17:30] and 23:30') && avail.includes('Between 17:30 and [23:30]') && avail.includes('Name') && !avail.includes('Wait [4 min]'), avail);
  await fbq(page, `.drawer .tfcfg [data-act="tune-pin"][data-k="${K}"][data-sig="${bSig}"]`).click();
  await fbq(page, `.drawer .tfcfg [data-act="tune-up"][data-k="${K}"][data-sig="${bSig}"]`).click();
  const mv = await el(page, (bb, l) => ({ stored: (bb._layout(l).pins || []).map((p) => p.sig), foc: (bb.shadowRoot.activeElement || {}).dataset && { act: bb.shadowRoot.activeElement.dataset.act, sig: bb.shadowRoot.activeElement.dataset.sig }, step: bb._undoStack[bb._undoStack.length - 1].text }), lid);
  check('0.29.0 (0.37.0) Arrange: a pinned value moved up under its heading: the order kept in the function\'s layout, one Undo step, the focus on its other button (it is first now)',
    mv.stored.join() === [bSig, fSig, dSig].join() && /Move a pinned value/.test(mv.step) && mv.foc && mv.foc.act === 'tune-down' && mv.foc.sig === bSig, mv);
  await el(page, (bb, s) => { const i = bb._$.drawer.querySelector(`.tfcfg .tpname[data-sig="${s}"]`); i.value = '  Porch stays lit  '; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }, dSig);
  await fbq(page, '.drawer .dhead [data-act="tune-cfg-back"]').click();
  const f3 = await el(page, (bb, k) => { const s = bb._$.drawer.querySelector(`.tune .tfn[data-key="${k}"]`); return s && { name: (s.querySelector('.tvh .fbl') || {}).textContent, foc: (bb.shadowRoot.activeElement || {}).dataset && bb.shadowRoot.activeElement.dataset.act }; }, K);
  check('0.29.0 (0.37.0) a pinned value named in Arrange shows its name over its sentence; back from Arrange, the focus on Arrange', f3 && f3.name === 'Porch stays lit' && f3.foc === 'tune-cfg', f3);
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  await fbq(page, '.drawer [data-act="tune-cfg-reset"]').click();
  await fbq(page, '.drawer .dhead [data-act="tune-cfg-back"]').click();
  const f4 = await fnView(), s4 = (k) => f4.secs.find((s) => s.key === k);
  check('0.37.0 nothing pinned: the function\'s Tune is each part\'s main values (four at most: what it does, what starts it, a threshold, a time, the rest of a window said in words), and says so',
    (await pins()).length === 0 && f4.sup.join() === 'Suggested' && /Each part's main values/.test(f4.lead) && f4.secs.length === 2 && f4.secs.every((s) => s.part)
    && s4('part|' + K).lines.join('|') === 'Wait []|Movement Backyard has been on for []|Porch brightness is below []|Between [] and 23:30' && s4('part|' + K).pins === '0000', f4);
  // (0.37.0rc2) the suggestions are the board's guess, out of the function's context: they can be hidden, per function
  const sugBtn = () => el(page, (bb) => { const b = bb._$.drawer.querySelector('.tune [data-act="tune-sug"]'); return b ? { text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), focus: bb.shadowRoot.activeElement === b } : null; });
  const sb0 = await sugBtn();
  await fbq(page, '.drawer .tune [data-act="tune-sug"]').click();
  const f5 = await fnView(), sb1 = await sugBtn(), kept = await el(page, (bb, l) => ({ flt: bb._flt(l).tunesug, other: bb._flt('some_other_function').tunesug, find: !!bb._$.drawer.querySelector('.tune .tfindq') }), lid);
  check('0.37.0 Hide suggestions leaves only what is pinned (here nothing, and it says so), with Find still there; kept for this function only, and Show brings them back',
    !!sb0 && sb0.text === 'Hide suggestions' && sb0.pressed === 'false' && f5.secs.length === 0 && /Suggestions hidden: values from 2 other parts/.test(f5.sup.join()) && /Nothing is pinned yet.*suggestions are hidden/.test(f5.lead)
    && sb1.text === 'Show' && sb1.pressed === 'true' && sb1.focus && kept.flt === false && kept.other === true && kept.find, { sb0, sb1, f5, kept });
  await el(page, (bb) => { bb._closeDrawer(); return bb._openFnTune(); });
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tune [data-act="tune-sug"]')) || null), 8000);
  const f6 = await fnView();
  await fbq(page, '.drawer .tune [data-act="tune-sug"]').click();
  const f7 = await fnView();
  check('0.37.0 ... still hidden when the panel is opened again, and back with Show', f6.secs.length === 0 && f7.secs.length === 2 && f7.sup.join() === 'Suggested', { f6, f7 });
  await el(page, (bb) => bb._undo());
  await el(page, (bb) => bb._undo());
  check('0.29.0 Undo takes back Unpin all, then the name', (await pins()).join() === [K + '|' + bSig, K2 + '|' + fSig, K + '|' + dSig].join(), await pins());

  // Organize only: values can be tried, a step switched off, nothing made a setting
  await el(page, (bb) => { bb._fbMode = 'organise'; bb._closeDrawer(); });
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const om = await stepMenu(page, ['actions', 1]);
  check('0.37.0 Organize only: a step\'s menu has no Make this a setting', om.filter((x) => !/^tune-st-/.test(x.act)).map((x) => x.act).join() === 'tune-on', om);
  await el(page, (bb) => { bb._fbMode = 'full'; });
  check('0.37.0 Tune: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 the registry (lib/registry.js): the map of what every part of the board uses of the others is read from the
// code; the trace says the same from the running board. With it on, a tour of the board's views reports each call
// from one part into another in order, and every call a part makes is one the map has; turned off, the methods are
// the board's own again
test('0.37.0 The registry: the trace reports calls between parts in order, and every call a part makes at run time is in the map', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { USES, PARTS, CORE } = require('../../custom_components/functions_board/frontend/lib/registry.js');
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const K = 'automation.garage_left_open';
  const plain = await el(page, (b) => b._openTune === b.constructor.prototype._openTune && !!b.constructor.partOf && b.constructor.partOf.get('_openTune'));
  // Tune opened on a box, traced
  const one = await el(page, async (b, k) => {
    const seen = [], own = b.constructor.prototype._openTune;
    const off = b.constructor.trace((from, to, m) => seen.push(`${from}>${to}.${m}`), b);
    const wrapped = b.constructor.prototype._openTune !== own;
    b._select(k);
    await b._openTune(b._model.nodes.get(k));
    off();
    const n = seen.length;
    b._closeDrawer(); b._select(null);
    return { seen, n, after: seen.length, wrapped, back: b.constructor.prototype._openTune === own };
  }, K);
  const at = (x) => one.seen.indexOf(x);
  check('0.37.0 the board knows which part each method is in', plain === 'tune', plain);
  check('0.37.0 the trace reports each call from one part into another, in order: Tune asks the panel where it is, then for its bar, and core for what it knows',
    at('tune>inspector._inspAt') >= 0 && at('tune>inspector._inspBarHtml') > at('tune>inspector._inspAt') && one.seen.some((x) => /^tune>core\./.test(x)) && one.seen.every((x) => /^[a-z]+>[a-z]+\._\w+$/.test(x) && x.split('>')[0] !== x.split('>')[1].split('.')[0]), one.seen.slice(0, 30));
  check('0.37.0 ... only while it is on: turned off, nothing more is reported and the methods are the board\'s own again', one.wrapped && one.back && one.after === one.n && one.n > 5, { n: one.n, after: one.after, wrapped: one.wrapped, back: one.back });
  // a tour with the trace on: a box's tabs, the function's panel, the lenses, Home and its pages
  let tour = await el(page, async (b, k) => {
    const seen = new Set(), shown = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const off = b.constructor.trace((from, to, m) => seen.add(`${from}>${to}.${m}`), b);
    try {
      b._select(k); b._inspShow(true); await wait(300);
      for (const t of ['tune', 'history', 'uses', 'overview']) { const x = b._$.drawer.querySelector(`[data-act="insp-tab"][data-v="${t}"]`); if (x) { x.click(); await wait(350); } }
      b._closeDrawer(); b._select(null);
      await b._openFnTune(); await wait(200);
      b._openProblems(); await wait(200);
      b._openChecks(); await wait(200);
      b._closeDrawer();
      b._olSet('list'); await wait(200); b._olSet('board'); await wait(200);
      for (const v of ['history', 'versions', 'now']) { b._lensGo(v); await wait(350); }
      for (const pg of ['health', 'labels', 'snapshots']) { b._showPage({ page: pg, parts: [] }); await wait(pg === 'health' ? 500 : 300); shown.push(b._page && b._page.page === pg && !b._$.page.hidden && !!b._$.page.firstElementChild && b._$.title.textContent.trim()); }
    } finally { off(); }
    return { seen: [...seen], shown };
  }, K);
  const pages = tour.shown;
  tour = tour.seen;
  const offered = (p) => (p === 'core' ? CORE.offers : (PARTS[p] || {}).offers) || [];
  const fromParts = tour.filter((x) => !x.startsWith('core>'));
  const unknown = fromParts.filter((x) => { const [from, rest] = x.split('>'), [to, m] = rest.split('.'); return !((USES[from] || {})[to] || []).includes(m) || !offered(to).includes(m); });
  check('0.37.0 every call a part made into another during a tour of the board is in the map (its use logged, the method offered)', fromParts.length > 60 && new Set(fromParts.map((x) => x.split('>')[0])).size >= 8 && unknown.length === 0, { n: fromParts.length, parts: new Set(fromParts.map((x) => x.split('>')[0])).size, unknown: unknown.slice(0, 10) });
  // 0.37.0 (b8) each part plugs itself in: its state, its buttons, its pages. Core names none of them
  const plugged = await el(page, (b) => ({ n: b._plugs().length, parts: b._plugs().every((g) => typeof g.part === 'string'), state: ['_tune', '_probs', '_checkRes', '_watch', '_pick', '_tw', '_monSubs', '_testLog', '_secView', '_dbgSeq'].filter((k) => b[k] === undefined),
    tables: Object.keys(b._actionTables()).join(), mine: typeof b.plug }));
  check('0.37.0 each part plugs itself into the board: its state is made when the board starts, and its buttons\' table is under its own name beside core\'s three',
    plugged.n >= 20 && plugged.parts && plugged.state.length === 0 && /^canvas,drawer,dialogs,/.test(plugged.tables) && /\btune\b/.test(plugged.tables) && /\bfunctions\b/.test(plugged.tables) && plugged.mine === 'undefined', plugged);
  check('0.37.0 ... and its pages: Home health, Labels and Snapshots are found from their parts, each with its title', pages.length === 3 && pages.every((x) => typeof x === 'string' && x.length > 3) && new Set(pages).size === 3, pages);
  check('0.37.0 The registry: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.30.0 lookup-table arrows on demand (Layout → Show, off unless turned on): an arrow that only comes from a script's
// or automation's variables table is drawn for the box selected; the board marks what looks things up and what's
// looked up; Auto-arrange makes no room for them, so a function built on lookup tables gets smaller
test('0.30.0 lookup-table arrows on demand: off as before; on, drawn for the box selected, marked, and the layout smaller', async ({ browser, fake }) => {
  const { loadFunction } = require('./yamlhome');
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1600, height: 1000 } });
  const label = await loadFunction(fake, twinUnits(), 'Twin units');
  await until(() => el(page, (b) => !!(b._data && !b._booting) || null), 20000);
  await el(page, (b, l) => { b._store.changed('reg'); b._data.functions.push(l); }, label);
  // (the board has read the registries with the new label in them before it opens the function)
  await until(() => el(page, async (b, l) => { if (!b._labelMap.has(l)) await b._loadRegistries(); return b._labelMap.has(l) || null; }, label), 30000);
  await fake.idle(500);
  await el(page, (b, l) => b._open(l), label);
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 40000 });
  await fake.idle(500);
  const FIX = 'script.fix_plug', PLUG = 'switch.north_plug';
  const state = () => el(page, (b, [fix, plug]) => {
    const vis = [...b._visibleKeys()].map((k) => b._model.nodes.get(k));
    const x0 = Math.min(...vis.map((n) => n.x)), x1 = Math.max(...vis.map((n) => n.x + n.w)), y0 = Math.min(...vis.map((n) => n.y)), y1 = Math.max(...vis.map((n) => n.y + n.h));
    const drawn = new Set(b._visEdges().map((e) => e.id)), all = b._model.edges.filter((e) => e.lookup);
    return { area: (x1 - x0) * (y1 - y0), lookups: all.length, drawnLookups: all.filter((e) => drawn.has(e.id)).length,
      fixDrawn: drawn.has(plug + '>' + fix), mark: (b._els.get(fix).querySelector('.lku') || {}).textContent || '', by: !!b._els.get(plug).querySelector('.lkby'),
      key: /Looks things up/.test(b._$.legend.textContent), menu: null };
  }, [FIX, PLUG]);
  await el(page, (b) => { b._data.ui.legend = true; b._arrange(); b._renderLegend(); });
  await page.waitForTimeout(300);
  const off = await state();
  check('0.30.0 lookup tables: the arrows from a variables table are known as such, and drawn as before while the setting is off (its default)',
    off.lookups >= 10 && off.fixDrawn && off.drawnLookups === off.lookups && !off.mark && !off.by && !off.key, off);
  await el(page, (b) => { b._closeMenu(); b._setShow('lookups', true); });
  const toast = await el(page, (b) => ({ text: b._$.toast.hidden ? '' : b._$.toast.textContent, btn: [...b._$.toast.querySelectorAll('button')].map((x) => x.textContent).join('|') }));
  check('0.30.0 ... turned on: it says the boxes stay put until Auto-arrange, with Auto-arrange there', /Auto-arrange lays/.test(toast.text) && /Auto-arrange/.test(toast.btn), toast);
  await el(page, (b) => { b._arrange(); b._renderLegend(); });
  await page.waitForTimeout(300);
  const on = await state();
  check('0.30.0 ... on: none drawn, the box that looks things up marked with how many, what it looks up marked, the Key explains it',
    on.drawnLookups === 0 && !on.fixDrawn && /\d+/.test(on.mark) && on.by && on.key, on);
  check('0.30.0 ... and Auto-arrange lays the function out smaller without them', on.area < off.area * 0.9, { on: on.area, off: off.area });
  const kept = await el(page, (b) => { const e = b._model.edges.find((x) => x.id === 'switch.north_plug>automation.monitor'); return { lookup: e && e.lookup, drawn: b._visEdges().some((x) => x.id === 'switch.north_plug>automation.monitor') }; });
  check('0.30.0 ... an arrow also named outside the table (the monitor\'s trigger on a plug it also has in its table) stays drawn', kept.lookup === false && kept.drawn, kept);
  const order = await el(page, (b) => { const m = new Map(), r = (via) => ({ ref: 'switch.a', role: 'condition', svc: '', via }); b._link(m, 'script.x', 'switch.a', r('vars')); b._link(m, 'script.x', 'switch.a', r(null)); const e = m.get('switch.a>script.x'); return e && e.lookup; });
  check('0.30.0 ... whichever comes first: a table first, then the same thing named in a step, stays drawn too', order === false, order);
  const group = await el(page, (b) => b._kindHead('input_number.offline_minutes'));
  check('0.30.0 ... a box only looked up isn\'t called one with no arrows', !/with no arrows/.test(group), group);
  await el(page, (b, k) => b._select(k), FIX);
  const sel = await state();
  check('0.30.0 ... the box selected: its lookup arrows drawn', sel.fixDrawn && sel.drawnLookups > 0, sel);
  await el(page, (b, k) => b._select(k), PLUG);
  const sel2 = await el(page, (b, [fix, plug]) => b._visEdges().some((e) => e.id === plug + '>' + fix), [FIX, PLUG]);
  check('0.30.0 ... and from the other end: a box looked up shows who looks it up', sel2, null);
  await el(page, (b) => b._select(null));
  const spoken = await el(page, (b, k) => b._els.get(k).getAttribute('aria-label') || '', FIX);
  check('0.30.0 ... what a screen reader hears still names everything it reads', /north/i.test(spoken), spoken);
  await el(page, (b) => b._setShow('lookups', false));
  const back = await state();
  check('0.30.0 ... turned off again: drawn as before', back.drawnLookups === back.lookups && !back.mark, back);
  check('0.30.0 lookup tables: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.30.0 connectors (Layout → Show, off unless turned on): an arrow that skips three columns or more, or runs back two
// or more (on the graph, so Auto-arrange lays out without it), or is drawn far against the flow where the boxes are
// now, is marked at both ends instead of drawn across; selecting an end draws it, More goes to the other end, a chain
// lit from a box follows it
test('0.30.0 connectors: off as before; on, long arrows marked at their ends, drawn for the box selected, More goes to the other end', async ({ browser, fake }) => {
  const { loadFunction } = require('./yamlhome');
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1600, height: 1000 } });
  const label = await loadFunction(fake, twinUnits(), 'Twin units');
  await until(() => el(page, (b) => !!(b._data && !b._booting) || null), 20000);
  await el(page, (b, l) => { b._store.changed('reg'); b._data.functions.push(l); }, label);
  // (the board has read the registries with the new label in them before it opens the function)
  await until(() => el(page, async (b, l) => { if (!b._labelMap.has(l)) await b._loadRegistries(); return b._labelMap.has(l) || null; }, label), 30000);
  await fake.idle(500);
  await el(page, (b, l) => b._open(l), label);
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 40000 });
  await fake.idle(500);
  const state = () => el(page, (b) => {
    const vis = [...b._visibleKeys()].map((k) => b._model.nodes.get(k));
    const x0 = Math.min(...vis.map((n) => n.x)), x1 = Math.max(...vis.map((n) => n.x + n.w)), y0 = Math.min(...vis.map((n) => n.y)), y1 = Math.max(...vis.map((n) => n.y + n.h));
    const L = b._longIds(), drawn = new Set(b._visEdges().map((e) => e.id));
    return { area: (x1 - x0) * (y1 - y0), long: [...L], drawnLong: [...L].filter((id) => drawn.has(id)).length,
      outs: [...b._els.values()].filter((x) => x.querySelector('.cxo')).length, ins: [...b._els.values()].filter((x) => x.querySelector('.cxi')).length, key: /Long arrows out of it/.test(b._$.legend.textContent) };
  });
  await el(page, (b) => { b._data.ui.legend = true; b._arrange(); b._renderLegend(); });
  const off = await state();
  check('0.30.0 connectors: the function has long arrows, drawn as before while the setting is off (its default), nothing marked',
    off.long.length > 0 && off.drawnLong === off.long.length && !off.outs && !off.ins && !off.key, off);
  await el(page, (b) => b._setShow('connectors', true));
  const toast = await el(page, (b) => ({ text: b._$.toast.hidden ? '' : b._$.toast.textContent, btn: [...b._$.toast.querySelectorAll('button')].map((x) => x.textContent).join('|') }));
  check('0.30.0 ... turned on: it says so, with Auto-arrange there', /Long arrows now show as marks/.test(toast.text) && /Auto-arrange/.test(toast.btn), toast);
  await el(page, (b) => { b._arrange(); b._renderLegend(); });
  await page.waitForTimeout(300);
  const on = await state();
  check('0.30.0 ... on: no long arrow drawn, their ends marked (out and in), the Key explains the marks', on.drawnLong === 0 && on.outs > 0 && on.ins > 0 && on.key, on);
  check('0.30.0 ... Auto-arrange lays the function out without them, no bigger than before', on.area <= off.area, { on: on.area, off: off.area });
  const rc = await board(page).evaluate(routeCheck, { min: 16 });
  check('0.30.0 ... and the arrows still drawn keep 16 px apart, none through a box', !rc.close && !rc.through, rc);
  const laid = await el(page, (b) => { const L = b._longIds(); return b._visEdges({ layout: true }).filter((e) => L.has(e.id)).length; });
  check('0.30.0 ... Auto-arrange is given none of the long arrows', laid === 0, laid);
  // a box with a long arrow out: selected, that arrow drawn; More lists where it goes; going there selects the other end
  const pick = await el(page, (b) => { const L = b._longIds(), e = b._model.edges.find((x) => L.has(x.id) && b._visibleKeys().has(x.from) && b._visibleKeys().has(x.to) && !x.from.includes(':')); return e && { id: e.id, from: e.from, to: e.to }; });
  await el(page, (b, k) => b._select(k), pick.from);
  const sel = await el(page, (b, id) => b._visEdges().some((e) => e.id === id), pick.id);
  check('0.30.0 ... the box selected: its long arrow drawn', sel, pick);
  const selOff = await el(page, (b, p) => { const hl = b._data.ui.hl; b._data.ui.hl = { mode: 'off' }; b._select(null); b._select(p.from); const r = b._visEdges().some((e) => e.id === p.id); b._data.ui.hl = hl; b._select(null); b._select(p.from); return r; }, pick);
  check('0.30.0 ... also with the Arrows menu lighting nothing around it', selOff, pick);
  const chain = await el(page, (b, p) => {
    const L = b._longIds(), vis = b._visibleKeys(), E = b._model.edges.filter((x) => vis.has(x.from) && vis.has(x.to));
    let r = null;
    // (a chain follows what a box sets off, and what that sets off; a check only one step)
    E.filter((x) => L.has(x.id) && x.role !== 'condition').some((lg) => { const up = E.find((x) => x.to === lg.from && !L.has(x.id) && x.role !== 'condition' && x.from !== lg.to && !x.from.includes(':')); if (up) r = { lg: lg.id, up: up.from }; return !!up; });
    if (!r) return null;
    b._select(r.up);
    r.drawn = b._visEdges().some((e) => e.id === r.lg);
    b._select(p.from);
    return r;
  }, pick);
  check('0.30.0 ... and the chain lit from a box before it follows it too', chain && chain.drawn, chain);
  await moreMenu(page);
  const items = await el(page, (b) => [...b._$.board.querySelectorAll('.menu [data-act="cx-go"]')].map((x) => ({ k: x.dataset.k, t: x.textContent })));
  check('0.30.0 ... More lists where its long arrows go, by name', items.some((x) => x.k === pick.to && /Go to/.test(x.t)), items);
  await fbq(page, `.menu [data-act="cx-go"][data-k="${pick.to}"]`).click();
  const went = await el(page, (b) => ({ sel: b._sel, focus: (b.shadowRoot.activeElement || {}).dataset ? b.shadowRoot.activeElement.dataset.key : null }));
  check('0.30.0 ... Go to selects the box at the other end and gives it the focus', went.sel === pick.to && went.focus === pick.to, went);
  // a box moved by hand far behind what it leads to: that arrow is drawn as a connector too
  await el(page, (b) => b._select(null));
  const moved = await el(page, (b) => {
    const L = b._longIds(), e = b._model.edges.find((x) => !L.has(x.id) && x.role === 'call' && b._visibleKeys().has(x.from) && b._visibleKeys().has(x.to));
    if (!e) return null;
    const a = b._model.nodes.get(e.from), t = b._model.nodes.get(e.to), was = b._cxOf(e.to).length;
    t.x = a.x - 2000; t.y = a.y;
    b._render();
    return { id: e.id, drawn: b._visEdges().some((x) => x.id === e.id), was, now: b._cxOf(e.to).length };
  });
  check('0.30.0 ... an arrow drawn far against the flow (its box moved by hand) is a connector too', moved && !moved.drawn && moved.now > moved.was, moved);
  await el(page, (b) => { b._arrange(); b._setShow('connectors', false); });
  const back = await state();
  check('0.30.0 ... turned off again: drawn as before', back.drawnLong === back.long.length && !back.outs, back);
  check('0.30.0 connectors: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.30.0 sections, built on frames: a frame made a section holds its own list of pieces (shared, undoable, changed
// only by the person); folded (the person's own) it's one box with one arrow to each box outside it, lit with its
// pieces, laid out as one box by Auto-arrange with its pieces moved along; asking for a piece unfolds it; Open shows
// only its pieces and what they're wired to, at places of their own, nothing on the whole board moved
test('0.30.0 sections: make, add and take out, fold, light, Auto-arrange, unfold by asking, open, back, turn back into a frame', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { loadFunction } = require('./yamlhome');
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1600, height: 1000 } });
  const label = await loadFunction(fake, twinUnits(), 'Twin units');
  await until(() => el(page, (b) => !!(b._data && !b._booting) || null), 20000);
  await el(page, (b, l) => { b._store.changed('reg'); b._data.functions.push(l); }, label);
  // (the board has read the registries with the new label in them before it opens the function)
  await until(() => el(page, async (b, l) => { if (!b._labelMap.has(l)) await b._loadRegistries(); return b._labelMap.has(l) || null; }, label), 30000);
  await fake.idle(500);
  await el(page, (b, l) => b._open(l), label);
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 40000 });
  await fake.idle(500);
  const S = ['script.pause_alarms', 'automation.resume', 'script.repeat_alarm', 'script.announce'];
  await el(page, (b) => { b._arrange(); b._undoStack = []; b._redoStack = []; b._renderUndo(); });
  // a frame around one box, made a section from its bar
  await el(page, (b, k) => { const n = b._model.nodes.get(k), L = b._layout(b._model.label); L.frames.push({ id: 'fsec', title: 'Pause and resume', x: n.x - 12, y: n.y - 40, w: n.w + 24, h: n.h + 52 }); b._save(); b._render(); b._selectFrame('fsec'); }, S[0]);
  await fbq(page, '.framebar [data-act="sec-make"]').click();
  const made = await el(page, (b) => { const f = b._layout(b._model.label).frames.find((x) => x.id === 'fsec'); return { members: f.section && f.section.members, step: b._undoStack[b._undoStack.length - 1].text, fold: !!b._$.framebar.querySelector('[data-act="sec-fold"]'), open: !!b._$.framebar.querySelector('[data-act="sec-open"]'), tag: (b._$.frames.querySelector('.frame.sec .sectag') || {}).textContent }; });
  check('0.30.0 sections: Make a section on a frame\'s bar: what\'s inside it is its list, one undo step; Fold and Open on its bar, what it holds on its heading',
    JSON.stringify(made.members) === JSON.stringify([S[0]]) && /Make a section/.test(made.step) && made.fold && made.open && /1 script/.test(made.tag), made);
  // More on a box: Add to section; the rest added the same way
  await el(page, (b, k) => b._select(k), S[1]);
  await moreMenu(page);
  await fbq(page, '.menu [data-act="sec-add"][data-fid="fsec"]').click();
  await el(page, (b, ks) => ks.forEach((k) => b._secAdd(k, 'fsec')), S.slice(2));
  const added = await el(page, (b) => ({ members: b._layout(b._model.label).frames.find((x) => x.id === 'fsec').section.members, toast: b._$.toast.textContent }));
  check('0.30.0 ... More → Add to section puts a box in its list, and says so', JSON.stringify(added.members) === JSON.stringify(S) && /is in Pause and resume now/.test(added.toast), added);
  // a piece dropped outside its section asks, and changes nothing until asked
  const asked = await el(page, (b, k) => { const n = b._model.nodes.get(k), f = b._layout(b._model.label).frames.find((x) => x.id === 'fsec'); const was = { x: n.x, y: n.y }; n.x = f.x + f.w + 3000; b._secAsk(n); const r = { toast: b._$.toast.textContent, still: b._layout(b._model.label).frames.find((x) => x.id === 'fsec').section.members.includes(k), btn: [...b._$.toast.querySelectorAll('button')].map((x) => x.textContent).join('|') }; n.x = was.x; n.y = was.y; return r; }, S[3]);
  check('0.30.0 ... a piece dropped outside its section asks whether to take it out, and stays in it until then', /outside Pause and resume but still one of its pieces/.test(asked.toast) && asked.still && /Take it out/.test(asked.btn), asked);
  // folded: one box, the pieces not drawn, their arrows merged into the box's, the box named with what it holds
  const offs0 = await el(page, (b, ks) => { const f = b._layout(b._model.label).frames.find((x) => x.id === 'fsec'); return ks.map((k) => { const p = b._layout(b._model.label).nodes[k]; return [p.x - f.x, p.y - f.y]; }); }, S);
  await el(page, (b) => b._selectFrame('fsec'));
  await fbq(page, '.framebar [data-act="sec-fold"]').click();
  await page.waitForTimeout(200);
  const folded = await el(page, (b, ks) => ({
    hidden: ks.every((k) => b._els.get(k).classList.contains('infold')), box: !!b._$.frames.querySelector('.frame.folded .secbox'),
    aria: (b._$.frames.querySelector('.frame.folded .secbox') || {}).textContent,
    ids: b._ortho.ids.filter((id) => ks.some((k) => id.split('>').includes(k))).length, toBox: b._ortho.ids.filter((id) => id.includes('sec:fsec')).length,
    unfold: !!b._$.framebar.querySelector('[data-act="sec-unfold"]'), step: b._undoStack.length,
  }), S);
  check('0.30.0 ... Fold: the pieces aren\'t drawn, one box stands for them, named with what it holds, every arrow of theirs drawn to it; Unfold on its bar',
    folded.hidden && folded.box && /^Section Pause and resume, folded: 3 scripts · 1 automation/.test(folded.aria) && folded.ids === 0 && folded.toBox > 0 && folded.unfold, folded);
  check('0.30.0 ... folding is the person\'s own view: no undo step for it', folded.step === 4, folded.step);
  const rc = await board(page).evaluate(routeCheck, { min: 16 });
  check('0.30.0 ... the arrows to it keep 16 px apart and none run through a box', !rc.close && !rc.through, rc);
  // lit with its pieces
  const lit = await el(page, (b) => { b._select('automation.alarm_handler'); const r = b._$.frames.querySelector('.frame.folded').classList.contains('lit'); b._select(null); return r; });
  check('0.30.0 ... lit when a chain lit on the board runs through its pieces', lit, null);
  // Auto-arrange: laid out as one box, its pieces moved with it
  await el(page, (b) => b._arrange());
  const offs1 = await el(page, (b, ks) => { const f = b._layout(b._model.label).frames.find((x) => x.id === 'fsec'); return ks.map((k) => { const p = b._layout(b._model.label).nodes[k]; return [p.x - f.x, p.y - f.y]; }); }, S);
  check('0.30.0 ... Auto-arrange lays it out as one box and moves its pieces with it', JSON.stringify(offs1) === JSON.stringify(offs0), { offs0, offs1 });
  const rc2 = await board(page).evaluate(routeCheck, { min: 16 });
  // (the router's known limit, CLAUDE.md "Connectors": two arrows into one small side can come in 10 px apart; nothing else)
  const end = (id) => id.split('>').pop(), shortSide = (rc2.sample || []).every((x) => end(x.a) === end(x.b) && x.gap >= 9.5);
  check('0.30.0 ... and after it no arrow runs through a box, and none closer than 16 px but two into one small side', !rc2.through && rc2.close <= 2 && shortSide, rc2);
  // the keyboard: the folded box takes the focus; Enter selects it and moves the focus to its bar
  await el(page, (b) => { b._selectFrame(null); b._$.frames.querySelector('.frame.folded .secbox').focus(); });
  await page.keyboard.press('Enter');
  const kb = await el(page, (b) => ({ sel: b._selFrame, focus: (b.shadowRoot.activeElement || {}).closest ? !!b.shadowRoot.activeElement.closest('.framebar') : false }));
  check('0.30.0 ... the folded box takes the focus, and Enter selects it with the focus on its bar', kb.sel === 'fsec' && kb.focus, kb);
  // asking for a piece (search, Problems, Go to) unfolds its section
  await el(page, (b, k) => { b._selectFrame(null); b._select(k); }, S[2]);
  const shown = await el(page, (b, k) => ({ folded: b._secIsFolded('fsec'), sel: b._sel, hidden: b._els.get(k).classList.contains('infold'), toast: b._$.toast.textContent }), S[2]);
  check('0.30.0 ... asking for a piece of a folded section unfolds it, and says so', !shown.folded && shown.sel === S[2] && !shown.hidden && /Unfolded Pause and resume/.test(shown.toast), shown);
  // Open: only its pieces and what they're wired to, at places of their own; nothing on the whole board moves
  const L0 = await el(page, (b) => JSON.stringify(b._layout(b._model.label).nodes));
  await el(page, (b) => { b._select(null); b._selectFrame('fsec'); });
  await fbq(page, '.framebar [data-act="sec-open"]').click();
  await page.waitForTimeout(200);
  const view = await el(page, (b, ks) => {
    const vis = [...b._visibleKeys()], ports = vis.filter((k) => !ks.includes(k));
    const wired = new Set(b._model.edges.filter((e) => ks.includes(e.from) !== ks.includes(e.to) && (ks.includes(e.from) || ks.includes(e.to))).map((e) => (ks.includes(e.from) ? e.to : e.from)));
    return { pieces: ks.every((k) => vis.includes(k)), ports: ports.every((k) => wired.has(k)) && ports.length > 0, marked: ports.every((k) => b._els.get(k).classList.contains('secport')),
      frames: b._$.frames.querySelectorAll('.frame').length, bar: b._$.secbar.hidden ? '' : b._$.secbar.textContent, focus: (b.shadowRoot.activeElement || {}).dataset ? b.shadowRoot.activeElement.dataset.act : null };
  }, S);
  check('0.30.0 ... Open: its pieces, and only the boxes outside it they\'re wired to, marked as such; no frames; a bar back to the function with the focus on it',
    view.pieces && view.ports && view.marked && view.frames === 0 && /Twin units.*Pause and resume/.test(view.bar) && view.focus === 'sec-close', view);
  await el(page, (b) => { b._arrange(); });
  const kept = await el(page, (b, L0) => ({ same: JSON.stringify(b._layout(b._model.label).nodes) === L0, own: Object.keys(b._layout(b._model.label).frames.find((x) => x.id === 'fsec').section.view.nodes).length }), L0);
  check('0.30.0 ... Auto-arrange inside it keeps its own places and moves nothing on the whole board', kept.same && kept.own > 0, kept);
  // a port's More goes to it on the whole board
  const port = await el(page, (b, ks) => [...b._visibleKeys()].find((k) => !ks.includes(k) && !k.includes(':')), S);
  await el(page, (b, k) => b._select(k), port);
  await moreMenu(page);
  await fbq(page, '.menu [data-act="sec-goto"]').click();
  const went = await el(page, () => null).then(() => el(page, (b) => ({ open: b._secViewOn(), sel: b._sel, bar: b._$.secbar.hidden })));
  check('0.30.0 ... a port\'s More shows it on the whole function, selected, with the section closed', !went.open && went.sel === port && went.bar, went);
  const back = await el(page, (b, L0) => JSON.stringify(b._layout(b._model.label).nodes) === L0, L0);
  check('0.30.0 ... and the whole board is as it was', back, null);
  // Turn back into a frame: the list goes, the frame and its boxes stay
  await el(page, (b) => { b._select(null); b._selectFrame('fsec'); });
  await fbq(page, '.framebar [data-act="sec-unmake"]').click();
  const plain = await el(page, (b) => { const f = b._layout(b._model.label).frames.find((x) => x.id === 'fsec'); return { frame: !!f, section: !!(f && f.section) }; });
  check('0.30.0 ... Turn back into a frame: the frame stays, the section goes', plain.frame && !plain.section, plain);
  await el(page, (b) => b._undo());
  check('0.30.0 ... and Undo brings the section back', await el(page, (b) => !!b._layout(b._model.label).frames.find((x) => x.id === 'fsec').section), null);
  check('0.30.0 sections: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.31.0: the function editor. The function's Tune is its control panel: values added from any part in Configure,
// groups of the person's own, linked values (one control setting every place, each written in its own form; out of step
// said, and made the same), presets (saved, applied into the unsaved changes, saved as one step named for the preset)
test('0.31.0 function editor: add values, groups, linked values, presets', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_fe_a', B = 'automation.fb_fe_b';
  await addPiece(page, fake, A, { alias: 'Porch light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await addPiece(page, fake, B, { alias: 'Hall light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off' }],
    actions: [{ delay: { minutes: 3 } }, { action: 'light.turn_off', target: { entity_id: 'light.ceiling_lights' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, [a, b]) => (bb._model && bb._model.nodes.has(a) && bb._model.nodes.has(b)) || null, [A, B]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const dw = (fn, arg) => el(page, fn, arg);
  const change = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.value = val; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const put = (sel, v) => el(page, (bb, [s, val]) => { const i = bb._$.drawer.querySelector(s); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  const lastStep = () => el(page, (bb) => (bb._undoStack[bb._undoStack.length - 1] || {}).text || '');

  // nothing pinned: the panel says so and offers Configure; Add values pins from any part
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tune [data-act="tune-cfg"]')) || null), 8000);
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  for (const [k, re] of [[A, /#for$/], [B, /#delay$/]]) {
    await change('.tfcfg .tpadd', k);
    const sig = await until(() => dw((bb, [kk, r]) => { const b = [...bb._$.drawer.querySelectorAll(`.tfcfg [data-act="tune-pin"][data-k="${kk}"]`)].find((x) => new RegExp(r).test(x.dataset.sig)); return b ? b.dataset.sig : null; }, [k, re.source]), 8000);
    await fbq(page, `.drawer .tfcfg [data-act="tune-pin"][data-k="${k}"][data-sig="${sig}"]`).click();
  }
  const pins0 = await dw((bb, l) => bb._layout(l).pins || [], lid);
  check('0.31.0 Configure → Add values pins values from any part of the function, each a layout step', pins0.length === 2 && pins0[0].k === A && pins0[1].k === B && /Pin a step or a value/.test(await lastStep()), pins0);

  // a group, named, with a value put in it
  await fbq(page, '.drawer [data-act="tune-gadd"]').click();
  const gid = await dw((bb, l) => ((bb._layout(l).panel || {}).groups || [])[0].id, lid);
  await change(`.tfcfg .tgname[data-g="${gid}"]`, 'Evenings');
  await change(`.tfcfg .tpgrp[data-k="${A}"]`, gid);
  const g1 = await dw((bb, l) => ({ panel: bb._layout(l).panel, pins: bb._layout(l).pins }), lid);
  check('0.31.0 a group is added, named, and a value put in it (shared, in the function\'s layout)', g1.panel.groups[0].name === 'Evenings' && g1.pins.find((p) => p.k === A).g === gid && !g1.pins.find((p) => p.k === B).g, g1);
  // linked: B's delay to A's For (same kind: a duration); B joins A's group, one control, one place
  const opts = await dw((bb, k) => [...bb._$.drawer.querySelectorAll(`.tfcfg .tplink[data-k="${k}"] option`)].map((o) => o.value), B);
  await change(`.tfcfg .tplink[data-k="${B}"]`, opts.find((v) => v.startsWith(A + '|')));
  const l1 = await dw((bb, l) => bb._layout(l).pins, lid);
  check('0.31.0 two values of one kind linked: one link id, the joiner in the group of the value it joined', !!l1[0].link && l1[0].link === l1[1].link && l1[1].g === gid && /Link two values/.test(await lastStep()), l1);
  await fbq(page, '.drawer .tfoot [data-act="tune-cfg-back"]').click();

  // the panel: the group's heading, one linked control, Out of step (5 min and 3 min)
  const v1 = await until(() => dw((bb) => { const d = bb._$.drawer; return d.querySelector('.tlink') && { heads: [...d.querySelectorAll('.tune .tfn h4')].map((h) => h.textContent), fields: d.querySelectorAll('.tune .tfn .tfld').length, ctx: d.querySelector('.tlink .tctx').textContent, oos: !!d.querySelector('.tlink.oos .tlinkoff'), vals: [...d.querySelectorAll('.tlinks .tlv')].map((x) => x.textContent) }; }), 8000);
  check('0.31.0 the panel: the group\'s heading, the linked values as one control, said Out of step with each value', v1.heads.join('|') === 'Evenings' && v1.fields === 1 && /Linked: 2 places/.test(v1.ctx) && v1.oos && v1.vals.join('|') === '5 min|3 min', v1);
  await fbq(page, '.drawer [data-act="tune-link-same"]').click();
  const same = await dw((bb, k) => bb._tune.cur.items.find((t) => t.key === k).draft.actions[0].delay, B);
  check('0.31.0 Make them the same: the other place set to the first\'s value, written in its own form', JSON.stringify(same) === '{"minutes":5}', same);
  await put('.tlink [data-u="n"]', '10');
  const both = await dw((bb, [a, b]) => ({ a: bb._tune.cur.items.find((t) => t.key === a).draft.triggers[0].for, b: bb._tune.cur.items.find((t) => t.key === b).draft.actions[0].delay, oos: !!bb._$.drawer.querySelector('.tlink.oos') }), [A, B]);
  check('0.31.0 the linked control sets every place, each as it was written ("00:10:00", { minutes: 10 })', both.a === '00:10:00' && JSON.stringify(both.b) === '{"minutes":10}' && !both.oos, both);

  // a preset of the values shown, then Discard, then Apply: the values back as unsaved changes, saved as one step
  await fbq(page, '.drawer [data-act="tune-pre-new"]').click();
  await until(() => dw((bb) => bb._$.drawer.querySelector('.tprename')), 4000);
  await el(page, (bb) => { bb._$.drawer.querySelector('.tprename').value = 'Long nights'; });
  await page.keyboard.press('Enter');
  const pre = await until(() => dw((bb, l) => ((bb._layout(l).panel || {}).presets || [])[0] || null, lid), 4000);
  check('0.31.0 Save as preset keeps the values shown (each in one form), named, and the chip says it matches', pre.name === 'Long nights' && pre.vals.length === 2 && pre.vals.every((x) => x.v === 600)
    && await dw((bb) => !!bb._$.drawer.querySelector('.tpre.on')), pre);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  check('0.31.0 ... with the values back as they were, it no longer matches', await dw((bb) => !bb._$.drawer.querySelector('.tpre.on') && !!bb._$.drawer.querySelector('.tlink.oos')), null);
  await fbq(page, '.drawer [data-act="tune-pre"]').click();
  await fbq(page, '.menu [data-act="tune-pre-apply"]').click();
  const ap = await dw((bb, [a, b]) => ({ a: bb._tune.cur.items.find((t) => t.key === a).draft.triggers[0].for, b: bb._tune.cur.items.find((t) => t.key === b).draft.actions[0].delay, rev: [...bb._$.drawer.querySelectorAll('.trev li')].map((x) => x.textContent), on: !!bb._$.drawer.querySelector('.tpre.on') }), [A, B]);
  check('0.31.0 Apply puts the preset\'s values in as unsaved changes, each in its place\'s own form, and Review lists them', ap.a === '00:10:00' && JSON.stringify(ap.b) === '{"minutes":10}' && ap.rev.length === 2 && ap.on, ap);
  const ua = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Porch light off'), ub = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Hall light off');
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => (fake.autos[ua].triggers[0].for === '00:10:00' && fake.autos[ub].actions[0].delay.minutes === 10) || null, 8000);
  const st = await until(() => el(page, (bb) => { const t = (bb._undoStack[bb._undoStack.length - 1] || {}).text || ''; return /Apply Long nights to Garage/.test(t) ? t : null; }), 5000).catch(() => null);
  check('0.31.0 ... saved through Home Assistant as one Undo step, named for the preset', !!st && fake.autos[ub].actions[0].delay.minutes === 10 && JSON.stringify(Object.keys(fake.autos[ub].actions[0].delay)) === '["minutes"]', { st, b: fake.autos[ub].actions[0] });
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos[ua].triggers[0].for === '00:05:00' && fake.autos[ub].actions[0].delay.minutes === 3) || null, 8000);
  check('0.31.0 ... and one Undo takes both back', fake.autos[ua].triggers[0].for === '00:05:00' && fake.autos[ub].actions[0].delay.minutes === 3, null);

  // Undo of a panel change: the group's deletion comes back with its values in it
  await fbq(page, '.drawer [data-act="tune-cfg"]').click();
  await fbq(page, `.drawer [data-act="tune-gdel"][data-g="${gid}"]`).click();
  check('0.31.0 a group deleted: its values stay pinned, under Other values', await dw((bb, l) => !(bb._layout(l).panel || {}).groups && bb._layout(l).pins.length === 2 && bb._layout(l).pins.every((p) => !p.g), lid), null);
  await el(page, (bb) => bb._undo());
  check('0.31.0 ... and Undo brings the group back with its values', await dw((bb, [l, g]) => (((bb._layout(l).panel || {}).groups || [])[0] || {}).id === g && bb._layout(l).pins.every((p) => p.g === g), [lid, gid]), null);
  check('0.31.0 function editor: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.32.0: Make this a setting. A linked pair of durations made one helper the automations read (labelled with the
// function, given the value, each place's template falling back to the old value), changed live from Tune (one Undo
// step), Undo taking all of it back, and Make it fixed again writing the helper's value back
test('0.32.0 Make this a setting: a linked pair, live changes, Undo, fixed again', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_set_a', B = 'automation.fb_set_b';
  await addPiece(page, fake, A, { alias: 'Porch light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await addPiece(page, fake, B, { alias: 'Hall light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off' }],
    actions: [{ delay: { minutes: 5 } }, { action: 'light.turn_off', target: { entity_id: 'light.ceiling_lights' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, [a, b]) => (bb._model && bb._model.nodes.has(a) && bb._model.nodes.has(b)) || null, [A, B]), 8000);
  // pinned and linked (the function editor's Configure, 0.31.0, set straight into the layout here)
  const sigs = await el(page, async (bb, [a, b]) => {
    const sig = async (k, re) => { const t = await bb._tuneItem(bb._model.nodes.get(k)); return bb._tuneModel(t).fields.find((x) => new RegExp(re).test(x.f.sig)).f.sig; };
    return [await sig(a, '#for$'), await sig(b, '#delay$')];
  }, [A, B]);
  await el(page, (bb, [l, a, b, s]) => { bb._layout(l).pins = [{ k: a, sig: s[0], link: 'lk' }, { k: b, sig: s[1], link: 'lk' }]; bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); }, [lid, A, B, sigs]);
  const ua = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Porch light off'), ub = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Hall light off');
  const step = () => el(page, (bb) => (bb._undoStack[bb._undoStack.length - 1] || {}).text || '');
  const open = async () => {
    await fbq(page, '.tools [data-act="fn-tune"]').click();
    await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._dw.state.fn && bb._$.drawer.querySelector('.tlink')) || null), 8000);
  };
  await open();

  // Make this a setting, on the linked control: both places, one helper
  await fbq(page, '.drawer .tlink [data-act="tune-mkset"]').click();
  const mk = await until(() => el(page, (bb) => { const d = bb._$.drawer; return d.querySelector('.tmk') && { title: d.querySelector('.dtitle').textContent, places: [...d.querySelectorAll('.tmkl li')].map((x) => x.textContent), name: d.querySelector('.tmkf [data-f="name"]').value, max: d.querySelector('.tmkf [data-f="max"]').value, ok: !d.querySelector('[data-act="tune-mk-ok"]').disabled }; }), 5000);
  check('0.32.0 Make this a setting on a linked control: both places listed, a name from the value, a range holding it', mk.title === 'Make this a setting' && mk.places.length === 2 && /Porch light off/.test(mk.name) && mk.max === '100' && mk.ok, mk);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Lights off after'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  const eid = 'input_number.lights_off_after';
  await until(() => (typeof fake.autos[ub].actions[0].delay === 'string' && /lights_off_after/.test(fake.autos[ub].actions[0].delay)) || null, 8000);
  const made = { a: fake.autos[ua].triggers[0].for, b: fake.autos[ub].actions[0].delay, st: (fake.states.get(eid) || {}).state, unit: ((fake.states.get(eid) || {}).attributes || {}).unit_of_measurement, labels: (fake.entities.get(eid) || {}).labels };
  check('0.32.0 ... one helper made, given the value (5 min), labelled with the function; both places read it with the old value to fall back on',
    made.a === "{{ states('input_number.lights_off_after') | float(5) * 60 }}" && made.b === made.a && made.st === '5.0' && made.unit === 'min' && (made.labels || []).includes(lid), made);
  await stepNamed(page, /Make Lights off after a setting/);
  check('0.32.0 ... one Undo step, named for it', /Make Lights off after a setting/.test(await step()), await step());

  // the panel: the setting's live control (Live, the helper named), changed and let go → set at once, one step
  const live = await until(() => el(page, (bb) => { const i = bb._$.drawer.querySelector('.tlink .tlive'); return i && { v: i.value, live: /Live/.test(bb._$.drawer.querySelector('.tlink .tset').textContent), reads: /Setting: Lights off after/.test(bb._$.drawer.querySelector('.tlink .tset').textContent) }; }), 8000);
  check('0.32.0 the panel shows the setting\'s own value, live, and says what it reads', live.v === '5' && live.live && live.reads, live);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tlink .tlive'); i.value = '10'; i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); });
  await until(() => ((fake.states.get(eid) || {}).state === '10.0') || null, 6000);
  await stepNamed(page, /Set Lights off after to 10/); await holds(page, eid, '10.0');
  check('0.32.0 ... a value let go is set at once through the helper\'s own action, as one Undo step; the automations are unchanged',
    (fake.states.get(eid) || {}).state === '10.0' && /Set Lights off after to 10/.test(await step()) && fake.autos[ua].triggers[0].for === made.a, await step());
  await el(page, (bb) => bb._undo());
  await until(() => ((fake.states.get(eid) || {}).state === '5.0') || null, 6000);
  check('0.32.0 ... Undo sets it back', (fake.states.get(eid) || {}).state === '5.0', null);
  await holds(page, eid, '5.0'); await stepNamed(page, /Make Lights off after a setting/);
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos[ua].triggers[0].for === '00:05:00' && !fake.states.has(eid)) || null, 8000);
  check('0.32.0 Undo of Make this a setting: both places have their values again, written as they were, and the helper is gone',
    fake.autos[ua].triggers[0].for === '00:05:00' && JSON.stringify(fake.autos[ub].actions[0].delay) === '{"minutes":5}' && !fake.states.has(eid), { a: fake.autos[ua].triggers[0], b: fake.autos[ub].actions[0] });

  // again, then Make it fixed again with the helper at 7 min: both places get 00:07:00; nothing else uses it, so its
  // deletion is offered
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tlink [data-act="tune-mkset"]')) || null), 8000);
  await fbq(page, '.drawer .tlink [data-act="tune-mkset"]').click();
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tmk')), 5000);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Lights off after'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  await until(() => (fake.states.get(eid) && /lights_off_after/.test(String(fake.autos[ua].triggers[0].for))) || null, 8000);
  await fake.service('input_number', 'set_value', { entity_id: eid, value: 7 });
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tlink [data-act="tune-unset"]')), 8000);
  await fbq(page, '.drawer .tlink [data-act="tune-unset"]').click();
  await until(() => (fake.autos[ua].triggers[0].for === '00:07:00' && fake.autos[ub].actions[0].delay === '00:07:00') || null, 8000);
  const toast = await until(() => el(page, (bb) => { const t = bb._$.toast || bb.shadowRoot.querySelector('.toast'); return t && /nothing else uses the helper/.test(t.textContent) && t.textContent; }), 8000).catch(() => null);
  check('0.32.0 Make it fixed again: each place gets the helper\'s value back (as Home Assistant\'s editor writes a duration), one step, and deleting the helper is offered as nothing else uses it',
    fake.autos[ua].triggers[0].for === '00:07:00' && fake.autos[ub].actions[0].delay === '00:07:00' && /Make Lights off after fixed again/.test(await step()) && !!toast && /Delete the helper/.test(toast), { toast, s: await step() });
  check('0.32.0 Make this a setting: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.34.0: Home health catches more. What can't work as written
// (a state a cover is never in, an action handed another kind of entity, a trigger ID no trigger has), every template's
// traps (Template Studio's, read by Home Assistant's Jinja; Explain opens on the one found), what reads something that's
// gone (a group's member, a dashboard's card) and a blueprint nothing uses
test('0.34.0 Home health: what can\'t work as written, templates, what reads what\'s gone, unused blueprints', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.setState('sensor.t', '25', { friendly_name: 'T' });
  fake.autos.hg_a = { alias: 'HG door', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'opened', id: 'door' }],
    conditions: [{ condition: 'trigger', id: 'gate' }], actions: [{ action: 'input_number.set_value', target: { entity_id: 'number.hg_level' }, data: { value: 3 } }] };
  fake.autos.hg_t = { alias: 'HG warm', triggers: [{ trigger: 'template', value_template: "{{ states('sensor.t') > 20 }}" }], actions: [] };
  for (const id of ['hg_a', 'hg_t']) await fake._automationSaved(id);
  await fake.setState('group.hg_lights', 'on', { friendly_name: 'HG lights', entity_id: ['light.bed_light', 'light.hg_gone'] });
  fake.dashCfgs = { '': { views: [{ cards: [{ type: 'tile', entity: 'sensor.hg_old_sensor' }, { type: 'tile', entity: 'light.bed_light' }] }] } };
  await until(() => el(page, (b) => (b._hass.states['automation.hg_door'] && b._hass.states['automation.hg_warm'] && b._hass.states['group.hg_lights']) || null), 20000);

  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="logic"]').waitFor({ state: 'attached', timeout: 20000 });
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const logic = await text('logic');
  check('0.34.0 a state a cover is never in, with the one it likely meant', /HG door waits for Garage Door to be "opened": did you mean "open"\?/.test(logic), logic);
  check('0.34.0 ... an action handed another kind of entity', /input_number\.set_value is handed .*a number entity, so it does nothing there/.test(logic), logic);
  check('0.34.0 ... a condition for a trigger ID none of its triggers has', /trigger ID "gate", which none of its triggers has/.test(logic), logic);
  const tpl = await until(async () => { const x = await text('tpl'); return /HG warm/.test(x) ? x : null; }, 20000);
  check('0.34.0 every template read by Home Assistant\'s Jinja: a state compared with a number is found', /HG warm/.test(tpl) && /text/.test(tpl), tpl);
  const gone = await text('gone');
  check('0.34.0 what reads something that\'s gone: a group\'s member, a dashboard\'s card', /The group HG lights has a member that's gone/.test(gone) && /light\.hg_gone/.test(gone) && /shows an entity that's gone/.test(gone) && /sensor\.hg_old_sensor/.test(gone) && !/light\.bed_light/.test(gone), gone);
  const orph = await text('orph');
  check('0.34.0 a blueprint nothing uses is listed with the helpers nothing uses', /blueprint nothing uses/.test(orph), orph);
  // Explain opens on the template found, its trap there
  await el(page, (b) => b._showPage({ page: 'health', parts: ['templates'] }, { replace: true }));
  await fbq(page, '.page .fbsec[data-key="tpl"] [data-act="hh-explain"]').first().click();
  const ex = await until(() => el(page, (b) => (b._tx && b._tx.traps && b._tx.traps.length && b._tx.traps.map((t) => t.id)) || null), 15000).catch(() => null);
  check('0.34.0 Explain opens on the template, with its trap', !!ex && ex.includes('text_vs_number'), ex);
  check('0.34.0 Home health: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.35.0: an attribute an entity hasn't had in the recorder's history (a trigger's and a condition's attribute), with
// the one it likely meant; an attribute it has had, and one Home Assistant names for that kind, aren't reported
test('0.35.0 Home health: an attribute an entity hasn\'t had in the recorder\'s history', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = Date.now() / 1000;
  fake.history = { 'light.bed_light': [{ s: 'off', a: { friendly_name: 'Bed Light' }, lu: now - 5 * 86400 }, { s: 'on', a: { friendly_name: 'Bed Light', brightness: 180, color_mode: 'hs', hg_scene: 'evening' }, lu: now - 3 * 86400 }] };
  fake.autos.hg_attr = { alias: 'HG dim', triggers: [{ trigger: 'numeric_state', entity_id: 'light.bed_light', attribute: 'brightnes', above: 100 }],
    conditions: [{ condition: 'state', entity_id: 'light.bed_light', attribute: 'hg_scene', state: 'evening' }, { condition: 'state', entity_id: 'light.bed_light', attribute: 'transition', state: 'x' },
      { condition: 'state', entity_id: 'light.bed_light', attribute: 'hg_mode', state: 'x' }], actions: [] };
  await fake._automationSaved('hg_attr');
  await until(() => el(page, (b) => b._hass.states['automation.hg_dim'] || null), 20000);
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const text = () => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="logic"]'); return x ? x.textContent.replace(/\s+/g, ' ') : ''; });
  const logic = await until(async () => { const x = await text(); return /HG dim/.test(x) && !/Reading the recorder/.test(x) ? x : null; }, 20000);
  check('0.35.0 an attribute the light hasn\'t had in its history, with the one it likely meant', /HG dim reads Bed Light's "brightnes" attribute, not seen on it in the last \d+ days: did you mean "brightness"\?/.test(logic), logic);
  check('0.35.0 ... one it never had and nothing like it, with what it has had', /"hg_mode" attribute, not seen on it in the last \d+ days of history/.test(logic) && /It has had: brightness, color_mode, [^·]*hg_scene/.test(logic), logic);
  check('0.35.0 ... not one it has had, nor one Home Assistant names for lights (transition)', !/"hg_scene"/.test(logic) && !/"transition"/.test(logic), logic);
  check('0.35.0 Home health attributes: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.36.0: the label manager. Labels alike by name merged (an entity's and an area's label moved, the old label
// deleted), the merge undone in one step (the label made again, under a new id, given back to both), a label taken off
// what has it, a label nothing has deleted, and a function's label never merged away
test('0.36.0 Labels: alike merged and undone, taken off, unused deleted, a function\'s label kept', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const mk = async (name) => (await ws(page, { type: 'config/label_registry/create', name })).label_id;
  const porch = await mk('HG Porch'), dash = await mk('hg-porch'), unused = await mk('HG unused');
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.ceiling_lights', labels: [porch] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.kitchen_lights', labels: [porch] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [dash] });
  await ws(page, { type: 'config/area_registry/update', area_id: 'kitchen', labels: [dash] });
  await until(() => el(page, (b, ids) => ids.every((x) => b._labelMap.has(x)) || null, [porch, dash, unused]), 15000);
  await el(page, (b) => b._loadRegistries());
  await fbq(page, '.lnav [data-act="lm-open"]').click();
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const alike = await until(async () => { const x = await text('alike'); return /hg-porch/.test(x) ? x : null; }, 15000);
  check('0.36.0 labels alike by name, the one with fewer merged into the one with more', /"hg-porch" is alike to "HG Porch"/.test(alike) && /hg-porch: 1 other entity, 1 area · HG Porch: 2 other entities/.test(alike), alike);
  check('0.36.0 a label nothing has is listed', /HG unused/.test(await text('unused')), await text('unused'));
  // merge, from the row
  await fbq(page, `.page .fbsec[data-key="alike"] [data-act="lm-merge"][data-lid="${dash}"]`).click();
  await fbq(page, '.page [data-act="lm-merge-go"]:not([disabled])').click();
  await until(() => (!fake.labels.some((l) => l.label_id === dash) && (fake.entities.get('light.bed_light').labels || []).includes(porch)) || null, 15000);
  check('0.36.0 merged: the entity and the area have the label merged into, the old label deleted',
    (fake.entities.get('light.bed_light').labels || []).join() === porch && fake.areas.find((a) => a.area_id === 'kitchen').labels.join() === porch && !fake.labels.some((l) => l.name === 'hg-porch'),
    { ent: fake.entities.get('light.bed_light').labels, area: fake.areas.find((a) => a.area_id === 'kitchen').labels });
  await until(() => el(page, (b) => { const h = b._$.page.querySelector('.pgh'); return (h && /HG Porch/.test(h.textContent) && /bed_light/.test(b._$.page.textContent)) || null; }), 10000).catch(() => null);
  check('0.36.0 ... then the label merged into is open, with what has it now', /HG Porch/.test(await el(page, (b) => { const h = b._$.page.querySelector('.pgh'); return h ? h.textContent : ''; })) && /bed_light/.test(await el(page, (b) => b._$.page.textContent)), null);
  await el(page, (b) => b._undo());
  const back = await until(() => { const l = fake.labels.find((x) => x.name === 'hg-porch'); return l && (fake.entities.get('light.bed_light').labels || []).includes(l.label_id) ? l : null; }, 15000).catch(() => null);
  check('0.36.0 one Undo: the label made again (its id from its name, so often the same), given back to the entity and the area in place of the other',
    !!back && fake.entities.get('light.bed_light').labels.join() === back.label_id && fake.areas.find((a) => a.area_id === 'kitchen').labels.join() === back.label_id, { back, labels: fake.labels.map((l) => l.name) });
  // take a label off
  await el(page, (b, l) => b._lmGo('one', l), porch);
  await fbq(page, '.page .lmpick[data-id="light.kitchen_lights"]').check();
  await fbq(page, '.page [data-act="lm-off"]:not([disabled])').click();
  await until(() => !(fake.entities.get('light.kitchen_lights').labels || []).includes(porch) || null, 15000);
  check('0.36.0 taken off what was ticked only', (fake.entities.get('light.ceiling_lights').labels || []).includes(porch), fake.entities.get('light.ceiling_lights').labels);
  // delete one nothing has
  await el(page, (b) => b._lmGo('list'));
  await fbq(page, `.page .fbsec[data-key="unused"] [data-act="lm-del"][data-lid="${unused}"]`).click();
  await fbq(page, '.page [data-act="lm-del-go"]:not([disabled])').click();
  await until(() => !fake.labels.some((l) => l.label_id === unused) || null, 15000);
  check('0.36.0 a label nothing has, deleted', !fake.labels.some((l) => l.label_id === unused), null);
  // a function's label can't be merged away
  const fl = await el(page, (b) => b._data.functions[0]);
  // (0.36.11) once the board is done with the delete (it draws the list again when it has heard the answer)
  await until(() => el(page, (b, u) => (b._lm && !b._lm.busy && !b._labelMap.has(u)) || null, unused), 10000).catch(() => null);
  await el(page, (b, l) => b._lmGo('merge', l), fl);
  const off = await until(() => el(page, (b) => { const x = b._$.page.querySelector('[data-act="lm-merge-go"]'); return (!!x && x.disabled && /function's label/.test(b._$.page.textContent)) || null; }), 10000).catch(() => false);
  check('0.36.0 a function\'s label is never merged away', off, null);
  check('0.36.0 Labels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.36.1 (a bug hunt on the label manager): a label an automation targets isn't merged away (B01), a hidden
// function's label is protected (B02), and an area isn't given a function's label (B13)
test('0.36.1 Labels: what refers to a label, a hidden function, an area on a function\'s label', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const mk = async (name) => (await ws(page, { type: 'config/label_registry/create', name })).label_id;
  const old = await mk('HG old'), neu = await mk('HG new'), hid = await mk('HG hidden fn');
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [old] });
  fake.autos.hg_tgt = { alias: 'HG targets', triggers: [{ trigger: 'state', entity_id: 'light.ceiling_lights' }], actions: [{ action: 'light.turn_off', target: { label_id: old } }] };
  await fake._automationSaved('hg_tgt');
  await until(() => el(page, (b, ids) => ids.every((x) => b._labelMap.has(x)) || null, [old, neu, hid]), 15000);
  await el(page, (b) => b._loadRegistries());
  // B01: merge refused while an automation targets the label, and it says which
  await el(page, (b) => b._lmOpen());
  await el(page, (b, a) => b._lmGo('merge', a[0]).then(() => { b._lm.into = a[1]; b._lmDraw(); }), [old, neu]);
  const mtext = await until(async () => { const t = await el(page, (b) => b._$.page.textContent.replace(/\s+/g, ' ')); return /refer/.test(t) && !/Reading what refers/.test(t) ? t : null; }, 20000);
  const off = await el(page, (b) => { const x = b._$.page.querySelector('[data-act="lm-merge-go"]'); return !!x && x.disabled; });
  check('0.36.1 B01 a label an automation refers to: merge refused, the automation named', off && /HG targets/.test(mtext) && /targets it/.test(mtext), mtext);
  const writes = fake.calls ? fake.calls.filter((c) => /label_registry\/delete/.test(c.type || '')).length : 0;
  await el(page, (b) => b._lmMergeGo());
  check('0.36.1 B01 ... and asked anyway, nothing changed', fake.labels.some((l) => l.label_id === old) && (fake.entities.get('light.bed_light').labels || []).join() === old, { labels: fake.labels.map((l) => l.label_id), writes });
  // B02: a hidden function's label (its layout kept) is a function's, not a plain label
  await el(page, (b, l) => { b._data.layouts[l] = { nodes: {} }; }, hid);
  await el(page, (b) => b._lmGo('list'));
  const tagged = await el(page, (b, l) => { const r = b._$.page.querySelector(`[data-key="lbl-${l}"]`); return r ? r.textContent : ''; }, hid);
  const unused = await el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="unused"]'); return x ? x.textContent : ''; });
  await el(page, (b, l) => b._lmGo('merge', l), hid);
  const hidOff = await until(() => el(page, (b) => { const x = b._$.page.querySelector('[data-act="lm-merge-go"]'); return x && x.disabled && /function's label/.test(b._$.page.textContent) ? true : null; }), 15000);
  check('0.36.1 B02 a hidden function\'s label: tagged, not listed as nothing has it, never merged away', /Hidden function/.test(tagged) && !/HG hidden fn/.test(unused) && hidOff, { tagged, unused });
  // B13: an area isn't given a function's label; an entity picked with it is
  const fl = await el(page, (b) => b._data.functions[0]);
  await el(page, (b, l) => { b._lmGo('one', l); b._lm.add = { area_id: ['kitchen'], entity_id: ['light.kitchen_lights'] }; return b._lmAdd(); }, fl);
  await until(() => (fake.entities.get('light.kitchen_lights').labels || []).includes(fl) || null, 15000);
  const said = await el(page, (b) => b._lm.err);
  check('0.36.1 B13 an area isn\'t given a function\'s label (said so), the entity picked with it is', !(fake.areas.find((a) => a.area_id === 'kitchen').labels || []).includes(fl) && /area/.test(said), { said, area: fake.areas.find((a) => a.area_id === 'kitchen').labels });
  check('0.36.1 Labels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.36.2 (a bug hunt on the recovery contract): an Undo whose check can't read is refused, not taken as unchanged
// (D15); an Undo of a recorder's step that stops partway stays, to carry on (B05)
test('0.36.2 an Undo whose check can\'t read is refused; one that stops partway stays', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, async (b) => {
    let undone = 0;
    const st = { text: 'x', label: b._data.ui.current, check: async () => { throw Object.assign(new Error('connection lost'), { code: 3 }); }, undo: async () => { undone++; }, redo: async () => {} };
    b._undoStack = [st]; b._redoStack = [];
    await b._undo();
    const first = { undone, undo: b._undoStack.length, toast: b._$.toast.textContent };
    const st2 = { text: 'y', label: b._data.ui.current, resumable: true, undo: async () => { throw Object.assign(new Error('refused'), { partial: { done: 1, n: 3 } }); }, redo: async () => {} };
    b._undoStack = [st2]; b._redoStack = [];
    await b._undo();
    return { first, second: { undo: b._undoStack.length, redo: b._redoStack.length, toast: b._$.toast.textContent } };
  });
  check('0.36.2 an Undo whose check can\'t read: refused, nothing undone, and it says it couldn\'t tell', r.first.undone === 0 && r.first.undo === 1 && /couldn't be read/.test(r.first.toast), r.first);
  check('0.36.2 an Undo that stops partway: the step stays to carry on, and it says how far it got', r.second.undo === 1 && r.second.redo === 0 && /stopped after 1 of 3/.test(r.second.toast), r.second);
  await ctx.close();
});

test('0.36.3 Replace: what changed since the scan isn\'t written over, two made one is left to the person, and a partial Make active isn\'t marked active', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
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

  // (D18) Make active where a part can't be put back: done, said, and the version isn't marked active
  const snap = await el(page, (b, l) => b._verSnapshot(l), garage);
  const ver = await ws(page, { type: 'functions_board/version_save', label: garage, name: 'Before', desc: '', snapshot: snap });
  fake.autos[cfgId].alias = 'Changed after the version';
  delete fake.vactive[garage];
  const api = fake.api.bind(fake);
  fake.api = async (method, p, body) => { if (method === 'POST' && p === `config/automation/config/${cfgId}`) throw Object.assign(new Error('Refused'), { code: 'home_assistant_error' }); return api(method, p, body); };
  await el(page, (b) => { b._store.changed('cfg:'); const t = b._toast.bind(b); window.__fbToasts = []; b._toast = (x, a) => { window.__fbToasts.push(x); return t(x, a); }; });
  await el(page, (b, id) => b._verRestore(id), ver.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000);
  await fake.idle(400);
  fake.api = api;
  const toasts = await el(page, () => window.__fbToasts);
  check('0.36.3 (D18) a version put back only in part isn\'t marked as the active one, and the toast says so',
    !(fake.vactive && fake.vactive[garage] && fake.vactive[garage].id === ver.id) && toasts.some((t) => /put back in part/.test(t) && /isn.t marked as made from this version/.test(t)), { active: fake.vactive && fake.vactive[garage], toasts });
  check('0.36.3 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.36.4 Home health tells the truth: a check that couldn\'t tell isn\'t a pass, nothing is called unused on a partial read, and the whole home reads what\'s there now', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const open = async () => {
    await el(page, (b) => { b._closeModal(); b._store.changed('cfg:'); });
    await fbq(page, '.lnav [data-act="hh-open"]').click();
    await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  };
  // (B07, D08) a check about an automation that isn't there: it can't tell, so it's never a pass
  await el(page, (b, label) => b._setChecks(label, [
    { id: 'gone1', name: 'The gone one never runs', at: Date.now(), start: {}, items: [], answers: [], steps: [{ op: 'run', id: 'automation.not_there_any_more' }], expect: [{ k: 'notran', id: 'automation.not_there_any_more' }] },
  ]), garage);
  await fake.setState('input_boolean.hh_forgotten', 'off', { friendly_name: 'HH forgotten' });
  await until(() => el(page, (b) => !!b._hass.states['input_boolean.hh_forgotten'] || null), 10000);
  await open();
  await fbq(page, '.page [data-act="hh-run"]').click();
  await until(() => el(page, (b) => (b._hh && b._hh.run && b._hh.run.end) || null), 20000);
  const run = await text('run');
  check('0.36.4 (B07) a function whose check couldn\'t tell needs a look', /1 function needs a look/.test(run) && /1 check couldn.t tell/.test(run), run);
  const kept = await el(page, (b) => b._data.ui.healthRun);
  check('0.36.4 ... and it\'s kept as such: none failed, one unsure', kept && kept.v === 2 && kept.failed === 0 && kept.unsure === 1, kept);
  await open();
  check('0.36.4 ... opened again, it isn\'t "every check passed"', /couldn.t tell/.test(await text('run')) && !/every check passed/.test(await text('run')), await text('run'));
  await el(page, (b) => { b._data.ui.healthRun = { at: Date.now(), ha: b._hass.config.version, n: 1, failed: 0 }; });
  await open();
  check('0.36.4 ... a run kept by an older version, which counted only failures, isn\'t called a pass either', /isn.t known/.test(await text('run')) && !/every check passed/.test(await text('run')), await text('run'));
  check('0.36.4 ... (everything read: the helper nothing uses is listed)', /HH forgotten/.test(await text('orph')), await text('orph'));

  // (B08) one automation's config can't be read: no helper is called unused
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const ws = fake.ws.bind(fake);
  fake.ws = async (m) => { if (m.type === 'automation/config' && m.entity_id === autoKey) throw Object.assign(new Error('Busy'), { code: 'unknown_error' }); return ws(m); };
  page.allowFail = [/automation\/config/];
  await open();
  const orph = await text('orph');
  check('0.36.4 (B08) an automation that couldn\'t be read: no helper is called unused, and it says what couldn\'t be read', !/HH forgotten/.test(orph) && /could be read \(1 automation or script\)/.test(orph), orph);
  fake.ws = ws;

  // (D27) with a version's tab open, the whole home still reads what Home Assistant has now
  const cfgId = fake.states.get(autoKey).attributes.id;
  const got = await el(page, async (b, [k, l]) => {
    b._store.changed('cfg:');
    const old = { alias: 'As the version had it', triggers: [], actions: [] };
    b._ver = { label: l, id: 'v', snap: { items: { [k]: { cfg: old } } }, cfgs: new Map([[k, old]]) };
    const verRead = await b._fetchConfig(k), read = await b._usesRead({});
    b._ver = null;
    return { ver: verRead && verRead.alias, whole: (read.logic.find((x) => x.id === k) || {}).cfg };
  }, [autoKey, garage]);
  check('0.36.4 (D27) a version tab\'s own reads are the version\'s; the whole home\'s are what\'s there now', got.ver === 'As the version had it' && got.whole && got.whole.alias === fake.autos[cfgId].alias, got);
  check('0.36.4 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.36.5 Template Studio replaces the template it was pointed at, found by what it says, never by its number', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  fake.autos[cfgId].actions.push({ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness: '{{ 10 }}' } });
  fake.autos[cfgId].actions.push({ action: 'light.turn_on', target: { entity_id: 'light.ceiling_lights' }, data: { brightness: '{{ 20 }}' } });
  delete fake.autoByEntity[autoKey];
  await el(page, (b) => b._store.changed('cfg:'));
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await el(page, async (b, k) => { const tw = b._tsw; tw.dest = 'automation'; tw.auto = k; tw.as = 'replace'; tw.autoCfg = (await b._twReadAutoCfg(k)).cfg; b._twDraw(); }, autoKey);
  const opts = await el(page, (b) => [...b._$.page.querySelectorAll('select[name="tw_place"] option')].map((o) => [o.value, o.textContent]));
  const pick = opts.find(([, t]) => /\{\{ 20 \}\}/.test(t));
  await fbq(page, '.twdlg select[name="tw_place"]').selectOption(pick[0]);
  // edited elsewhere after picking: an action put first, so every place moves down one
  fake.autos[cfgId].actions.unshift({ action: 'light.turn_on', target: { entity_id: 'light.kitchen_lights' }, data: { brightness: '{{ 30 }}' } });
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 10000);
  const acts = fake.autos[cfgId].actions.map((a) => (a.data || {}).brightness).filter(Boolean);
  check('0.36.5 (D22) moved by an edit since, the template picked ({{ 20 }}) is the one replaced; the one now at its old place is untouched',
    acts.includes('{{ 30 }}') && acts.includes('{{ 10 }}') && !acts.includes('{{ 20 }}') && acts.length === 3, acts);
  check('0.36.5 nothing unknown asked', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.36.9 Labels: merging into a function\'s label leaves areas out, and the dialog says so', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const fl = await el(page, (b) => b._data.functions[0]);
  const from = (await ws(page, { type: 'config/label_registry/create', name: 'HG merge me' })).label_id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [from] });
  await ws(page, { type: 'config/area_registry/update', area_id: 'kitchen', labels: [from] });
  await until(() => el(page, (b, l) => b._labelMap.has(l) || null, from), 15000);
  await el(page, (b) => b._loadRegistries());
  await el(page, (b) => b._lmOpen());
  await el(page, (b, a) => b._lmGo('merge', a[0]).then(() => { b._lm.into = a[1]; b._lmDraw(); }), [from, fl]);
  const said = await until(() => el(page, (b) => { const w = b._$.page.querySelector('.dwarn'); const go = b._$.page.querySelector('[data-act="lm-merge-go"]'); return w && go && !go.disabled ? w.textContent.replace(/\s+/g, ' ') : null; }), 20000);
  check('0.36.9 (C06) into a function\'s label: the merge is allowed, and says the area with the label is left out', /Kitchen/.test(said) && /left out/.test(said), said);
  await fbq(page, '.page [data-act="lm-merge-go"]:not([disabled])').click();
  await until(() => !fake.labels.some((l) => l.label_id === from) || null, 15000);
  const area = fake.areas.find((a) => a.area_id === 'kitchen').labels || [], ent = fake.entities.get('light.bed_light').labels || [];
  check('0.36.9 (C06) merged: the entity has the function\'s label; the area has neither label; the merged label is deleted',
    ent.includes(fl) && !area.includes(fl) && !area.includes(from) && !fake.labels.some((l) => l.label_id === from), { ent, area });
  check('0.36.9 Labels: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.36.11: one way to change things (lib/change.js). The arrow editor, the notification builder and deleting a function
// each skipped a step Tune's save has: saving only over what was read, an id nothing has, an undo step for what was done.
test('0.37.0 the board opens on Home: a card per function, what needs you first; addresses, Back and Forward', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const at = () => page.evaluate(() => location.pathname);
  check('0.37.0 a function\'s address is still its label under the panel\'s (old links keep working)', (await at()) === '/functions/' + garage, await at());
  // the panel opened at its own address: Home
  await page.goto('http://fake.ha/functions');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 8000);
  const home = await el(page, (b) => ({
    shown: !b._$.page.hidden, title: b._$.title.textContent.trim(), cards: [...b._$.page.querySelectorAll('.hcard')].map((c) => c.querySelector('.hcn').textContent),
    n: b._data.functions.length, tools: b._$.tools.hidden, inert: b._$.vp.inert && b._$.drawer.inert, model: !!b._model,
    nav: (b._$.list.querySelector('.lnav [aria-current="page"]') || {}).textContent, cur: b._$.list.querySelectorAll('.fn.cur').length,
  }));
  check('0.37.0 opened at the panel\'s own address, the board shows Home: a card per function, its name in the bar, the function\'s toolbar away',
    home.shown && home.title === 'Home' && home.cards.length === home.n && home.n >= 2 && home.tools, home);
  check('0.37.0 ... Home is the current place in the column, and no function is marked as open', /Home/.test(home.nav || '') && home.cur === 0, home);
  check('0.37.0 ... the canvas under the page can\'t be reached, and no function was read to draw one', home.inert && !home.model, home);
  check('0.37.0 ... the address is the panel\'s own', (await at()) === '/functions', await at());
  // a light look at the whole home for the card, a moment after Home shows: counted, and said to be the light one
  const look = await until(() => el(page, (b) => (b._hhSum && b._$.page.querySelector('.hlook .hlnote') && b._$.page.querySelector('.hlook').textContent.replace(/\s+/g, ' ')) || null), 15000).catch(() => null);
  check('0.37.0 Home looks at the whole home by itself: Worth a look says as of when, and that templates and attributes wait for the page', !!look && /As of/.test(look) && /counted once Home health has been opened/.test(look) && /Open Home health/.test(look), look);
  check('0.37.0 ... and that look made no page, kept no look of the page\'s own, and read no template (not counted, not asked)', (await el(page, (b) => !b._hh && b._hhSum.full === false && b._hhSum.n.tpl === null)) && !fake.calls.some((c) => c.type === 'functions_board/template_parse'), fake.calls.filter((c) => /template/.test(c.type || '')).length);
  // what needs you first: a paused function goes ahead of the quiet ones, wearing its tag
  const last = home.cards[home.cards.length - 1];
  await el(page, (b, name) => { const lid = b._data.functions.find((l) => b._labelMap.get(l).name === name); const auto = b._ents.find((e) => (e.labels || []).includes(lid) && e.entity_id.startsWith('automation.')).entity_id, isOn = b._isOn.bind(b), onOff = b._onOff.bind(b); b._isOn = (id) => id !== auto && isOn(id); b._onOff = (id) => (id === auto ? false : onOff(id)); b._data.layouts[lid] = Object.assign({}, b._data.layouts[lid], { paused: [auto] }); b._renderList(); }, last);
  const first = await el(page, (b) => { const c = b._$.page.querySelector('.hcard'); return { name: c.querySelector('.hcn').textContent, tag: (c.querySelector('.fbtag') || {}).textContent }; });
  check('0.37.0 a paused function\'s card (the board\'s Pause turned its automation off, and it still is) comes first, tagged Paused', first.name === last && first.tag === 'Paused', { first, last });
  // a card opens its function, at its address; Back is Home again, Forward the function
  await fbq(page, `.page .hcard[data-fn="${garage}"]`).click();
  await until(() => el(page, (b, l) => (!b._page && b._model && b._model.label === l) || null, garage), 10000);
  const opened = await el(page, (b) => ({ page: b._$.page.hidden, inert: b._$.vp.inert, tools: b._$.tools.hidden, cur: b._$.list.querySelectorAll('.fn.cur').length }));
  check('0.37.0 a card opens its function: the page gone, the canvas reachable, its address the function\'s', opened.page && !opened.inert && !opened.tools && opened.cur === 1 && (await at()) === '/functions/' + garage, { opened, at: await at() });
  await page.goBack();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home' && !b._$.page.hidden) || null), 8000);
  check('0.37.0 Back from the function is Home', (await at()) === '/functions' && (await el(page, (b) => b._$.page.querySelectorAll('.hcard').length)) === home.n, await at());
  await page.goForward();
  await until(() => el(page, (b, l) => (!b._page && b._data.ui.current === l && b._$.page.hidden) || null, garage), 8000);
  check('0.37.0 ... and Forward the function again', (await at()) === '/functions/' + garage, await at());
  // Home from the column
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  check('0.37.0 Home in the column goes there, and the address follows', (await at()) === '/functions', await at());
  // a function hidden from the column while Home shows: Home stays, a card fewer
  const other = await el(page, (b, l) => b._data.functions.find((x) => x !== l), garage);
  await el(page, (b, l) => b._hideFunction(l), other);
  await until(() => el(page, (b, n) => (b._$.page.querySelectorAll('.hcard').length === n - 1) || null, home.n), 8000).catch(() => null);
  const after = await el(page, (b) => ({ page: b._page && b._page.page, hidden: b._$.page.hidden, cards: b._$.page.querySelectorAll('.hcard').length }));
  check('0.37.0 a function hidden while Home shows leaves Home showing, a card fewer', after.page === 'home' && !after.hidden && after.cards === home.n - 1, after);
  await el(page, (b) => b._undo());
  await until(() => el(page, (b, n) => (b._data.functions.length === n) || null, home.n), 8000).catch(() => null);
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  // an address that names no page: Home, saying so
  await page.evaluate(() => { history.pushState(null, '', '/functions/-/nowhere'); window.dispatchEvent(new CustomEvent('location-changed', { detail: {} })); });
  const lost = await toastSaid(page, /no page "nowhere"/);
  check('0.37.0 an address that names no page of the board\'s is Home, with a word about it, and the address put right', !!lost && (await at()) === '/functions' && (await el(page, (b) => b._page && b._page.page)) === 'home', { lost, at: await at() });
  // a reload at a function's address opens that function, not Home
  await page.goto('http://fake.ha/functions/' + garage);
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  check('0.37.0 opened at a function\'s address, the board shows that function', (await el(page, (b) => ({ p: !!b._page, cur: b._data.ui.current, hidden: b._$.page.hidden }))).cur === garage && !(await el(page, (b) => !!b._page)), await at());
  check('0.37.0 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Labels, Snapshots and Replace are pages: each view an address, Back and Forward, what\'s picked kept, narrow', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  const garage = await openFn(page, /garage/i);
  const at = () => page.evaluate(() => location.pathname);
  const on = (name, n) => until(() => el(page, (b, [nm, k]) => (b._page && b._page.page === nm && (k == null || b._page.parts.length === k)) || null, [name, n == null ? null : n]), 8000).catch(() => null);
  const mk = async (name) => (await ws(page, { type: 'config/label_registry/create', name })).label_id;
  const porch = await mk('HG Porch'), dash = await mk('hg-porch');
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.ceiling_lights', labels: [porch] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'light.bed_light', labels: [dash] });
  await until(() => el(page, (b, ids) => ids.every((x) => b._labelMap.has(x)) || null, [porch, dash]), 15000);
  await el(page, (b) => b._loadRegistries());

  // Labels: the list, a label, its merge, each an address; no dialog
  await fbq(page, '.lnav [data-act="lm-open"]').click();
  await fbq(page, '.page .lmdlg .fbsec[data-key="all"]').waitFor({ timeout: 10000 });
  const lm = await el(page, (b) => ({ modal: b._$.modal.hidden, title: b._$.title.textContent.trim(), nav: (b._$.list.querySelector('.lnav [aria-current="page"]') || {}).textContent, inert: b._$.vp.inert }));
  check('0.37.0 Labels opens as a page at its own address, not a dialog: its name in the bar, its place marked in the column',
    lm.modal && lm.title === 'Labels' && /Labels/.test(lm.nav || '') && lm.inert && (await at()) === '/functions/-/labels', { lm, at: await at() });
  await el(page, (b, l) => b._lmGo('one', l), dash);
  await fbq(page, '.page .lmdlg .lmpick').first().waitFor({ timeout: 8000 });
  check('0.37.0 a label is an address under it, named in a heading on the page', (await at()) === '/functions/-/labels/' + dash && /hg-porch/.test(await fbq(page, '.page .pgh').innerText()), await at());
  await el(page, (b, l) => { b._lmGo('merge', l); }, dash);
  await on('labels', 2);
  check('0.37.0 ... and its merge under that', (await at()) === '/functions/-/labels/' + dash + '/merge', await at());
  await fbq(page, '.page .dft [data-act="modal-cancel"]').click();
  await on('labels', 1);
  check('0.37.0 Cancel in a page\'s foot goes up one view (the label), with nothing closed', (await at()) === '/functions/-/labels/' + dash && (await fbq(page, '.page .lmdlg .lmpick').count()) > 0, await at());
  await page.goBack();
  await on('labels', 2);
  check('0.37.0 Back is the merge again', (await at()) === '/functions/-/labels/' + dash + '/merge' && (await fbq(page, '.page [data-act="lm-merge-go"]').count()) === 1, await at());
  await page.goBack(); await on('labels', 1);
  await page.goBack(); await on('labels', 0);
  check('0.37.0 ... then the label, then the list', (await at()) === '/functions/-/labels' && (await fbq(page, '.page .lmdlg .fbsec[data-key="all"]').count()) === 1, await at());
  // opened at a merge's address (a reload, a link): the view, with what refers to the label read as from the list
  await page.goto('http://fake.ha/functions/-/labels/' + dash + '/merge');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  const mrg = await until(() => el(page, (b) => { const go = b._$.page.querySelector('[data-act="lm-merge-go"]'); return (go && b._lm && b._lm.chk && !b._lm.chk.busy && { view: b._lm.view, lid: b._lm.lid }) || null; }), 20000).catch(() => null);
  check('0.37.0 opened at a merge\'s address, the board shows that merge and has read what refers to the label', !!mrg && mrg.view === 'merge' && mrg.lid === dash, mrg || await el(page, (b) => ({ at: location.pathname, pg: b._page, lm: b._lm && { view: b._lm.view, lid: b._lm.lid, chk: b._lm.chk }, has: [...b._labelMap.keys()], toast: b._$.toast.textContent })));
  // a label that's gone: the list, saying so, the address put right
  await page.evaluate(() => { history.pushState(null, '', '/functions/-/labels/not_a_label'); window.dispatchEvent(new CustomEvent('location-changed', { detail: {} })); });
  const gone = await toastSaid(page, /no label "not_a_label"/);
  check('0.37.0 a label that isn\'t there is the list of labels, with a word about it and the address put right', !!gone && (await at()) === '/functions/-/labels' && (await el(page, (b) => b._lm && b._lm.view)) === 'list', { gone, at: await at() });

  // Snapshots: the list, and putting one back at its id
  await openFn(page, /garage/i);
  await el(page, async (b) => { b._fbMode = 'full'; await b._snaps.take('named', { name: 'Before the change' }); });
  const sid = fake.snaps[fake.snaps.length - 1].meta.id;
  await el(page, async (b, aid) => { const cfg = Object.assign({}, await b._api('GET', `config/automation/config/${aid}`), { alias: 'Renamed since' }); await b._w.saveConfig('automation', aid, cfg); }, Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || '')));
  await fbq(page, '.lnav [data-act="snap-open"]').click();
  await fbq(page, `.page .snapdlg [data-act="snap-plan"][data-id="${sid}"]`).waitFor({ timeout: 10000 });
  check('0.37.0 Snapshots opens as a page at its own address', (await el(page, (b) => b._$.modal.hidden && b._$.title.textContent.trim())) === 'Snapshots' && (await at()) === '/functions/-/snapshots', await at());
  await fbq(page, `.page .snapdlg [data-act="snap-plan"][data-id="${sid}"]`).click();
  await fbq(page, '.page .snapdlg .snaptick').first().waitFor({ timeout: 10000 }).catch(() => null);
  check('0.37.0 putting one back is an address under it, the snapshot named in a heading with what would change listed', (await at()) === '/functions/-/snapshots/' + sid && (await fbq(page, '.page .snaptick').count()) > 0 && /Put back/.test(await fbq(page, '.page .pgh').innerText().catch(() => '')), await at());
  await page.goBack();
  await fbq(page, '.page .snapdlg .snaplist section.snapgrp').first().waitFor({ timeout: 8000 }).catch(() => null);
  check('0.37.0 Back is the list of snapshots', (await at()) === '/functions/-/snapshots' && (await fbq(page, '.page .snaptick').count()) === 0 && (await fbq(page, '.page .snapdlg .snaplist section.snapgrp').count()) > 0, await at());
  await page.goForward();
  await fbq(page, '.page .snapdlg .snaptick').first().waitFor({ timeout: 10000 }).catch(() => null);
  check('0.37.0 Forward makes the plan again', (await at()) === '/functions/-/snapshots/' + sid && (await el(page, (b) => !!(b._snr && b._snr.plan && b._snr.plan.length))), await at());
  // opened at a snapshot's address: its plan, named once the list is read
  await page.goto('http://fake.ha/functions/-/snapshots/' + sid);
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  await fbq(page, '.page .snapdlg .snaptick').first().waitFor({ timeout: 15000 });
  const named = await until(async () => { const t = await fbq(page, '.page .pgh').innerText(); return /today|yesterday|\d/i.test(t) ? t : null; }, 8000).catch(() => null);
  check('0.37.0 opened at a snapshot\'s address, the board shows its plan and says which snapshot', !!named, named);
  await el(page, (b) => { b._fbMode = 'full'; b._snapDraw(); });
  const histBefore = await page.evaluate(() => history.length);
  await fbq(page, '.page .snapdlg [data-act="snap-go"]:not([disabled])').click();
  await until(async () => ((await at()) === '/functions/-/snapshots' && (await fbq(page, '.page .snapdlg .snaplist section.snapgrp').count()) > 0) || null, 15000).catch(() => null);
  check('0.37.0 put back, the page is the list again (its address in the plan\'s place, so Back isn\'t the plan just carried out)',
    (await at()) === '/functions/-/snapshots' && (await el(page, (b) => !!(b._snr && b._snr.view === 'list' && b._snr.list))) && /Renamed since/.test(JSON.stringify(fake.autos)) === false
      && (await page.evaluate(() => history.length)) === histBefore, { at: await at(), histBefore, now: await page.evaluate(() => history.length) });

  // Replace: a page; what's picked is the page's own and stays while it shows
  await openFn(page, /garage/i);
  await el(page, (b) => { b._fbMode = 'full'; });
  await el(page, (b) => b._repOpen({ from: 'cover.garage_door' }));
  await fbq(page, '.page .repdlg .repbody').waitFor({ timeout: 8000 });
  const rep = await el(page, (b) => ({ modal: b._$.modal.hidden, title: b._$.title.textContent.trim(), from: b._rep && b._rep.fromEnt, cancel: b._$.page.querySelectorAll('[data-act="modal-cancel"]').length, go: b._$.page.querySelectorAll('.dft [data-act="rep-apply"]').length }));
  check('0.37.0 Replace opens as a page at its own address with what was asked for picked, one primary in its foot and no Cancel',
    rep.modal && rep.title === 'Replace entity or device' && rep.from === 'cover.garage_door' && rep.cancel === 0 && rep.go === 1 && (await at()) === '/functions/-/replace', { rep, at: await at() });
  await el(page, (b) => { b._$.page.querySelector('.repdlg').dataset.same = '1'; b._renderList(); b._aboutModal(); b._closeModal(); });
  const kept = await el(page, (b) => ({ from: b._rep && b._rep.fromEnt, same: (b._$.page.querySelector('.repdlg') || { dataset: {} }).dataset.same }));
  check('0.37.0 the column drawn again, and a dialog opened and closed over the page, leave what\'s picked and the page as they are', kept.from === 'cover.garage_door' && kept.same === '1', kept);
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await on('home');
  check('0.37.0 leaving the page lets go of what was picked', (await el(page, (b) => b._rep)) === null);
  await page.goBack();
  await fbq(page, '.page .repdlg .repbody').waitFor({ timeout: 8000 });
  check('0.37.0 ... and Back to its address is Replace with nothing picked', (await at()) === '/functions/-/replace' && (await el(page, (b) => b._rep && b._rep.fromEnt)) === '', await at());

  // narrow: each page fits, its foot's button in sight
  await page.setViewportSize({ width: 412, height: 844 });
  const fits = [];
  for (const [name, open, sel] of [
    ['labels', (b) => b._lmOpen(), '.page .lmdlg .fbsec'], ['a label', [(b, l) => b._lmGo('one', l), dash], '.page .lmdlg .lmpick'], ['merge', [(b, l) => { b._lmGo('merge', l); }, dash], '.page [data-act="lm-merge-go"]'],
    ['snapshots', (b) => { b._snapOpen(); }, '.page .snapdlg .snaplist section.snapgrp'], ['replace', (b) => b._repOpen({ from: 'cover.garage_door' }), '.page .repdlg .repbody'],
  ]) {
    if (Array.isArray(open)) await el(page, open[0], open[1]); else await el(page, open);
    await fbq(page, sel).first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(150);
    const m = await el(page, (b) => {
      const pg = b._$.page, r = pg.getBoundingClientRect(), go = pg.querySelector('.dft .fbb-primary');
      const out = [...pg.querySelectorAll('.fbpage *')].filter((x) => { const q = x.getBoundingClientRect(); return q.width > 0 && (q.right > r.right + 1 || q.left < r.left - 1) && !x.closest('.snaplist,.repbody table,[style*="overflow"]'); }).slice(0, 3).map((x) => x.className || x.tagName);
      const g = go && go.getBoundingClientRect();
      return { over: pg.scrollWidth - pg.clientWidth, out, go: !go || (g.bottom <= r.bottom + 1 && g.top >= r.top && g.right <= r.right + 1) };
    });
    fits.push(Object.assign({ name }, m));
  }
  check('0.37.0 at 412 px every one of these pages fits across, with nothing reaching past its edge', fits.every((f) => f.over <= 1 && !f.out.length), fits);
  check('0.37.0 ... and a page\'s primary button stays in sight at its foot', fits.every((f) => f.go), fits);
  // a reload on a page's address opens that page (not Home)
  await page.goto('http://fake.ha/functions/-/health/runs');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  const re = await el(page, (b) => ({ pg: b._page, at: location.pathname }));
  check('0.37.0 a reload on a page\'s address opens that page, at that address', re.pg && re.pg.page === 'health' && re.pg.parts.join() === 'runs' && re.at === '/functions/-/health/runs', re);
  check('0.37.0 nothing unknown asked (pages)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Home: Not in any function yet, a function suggested only by wiring, Add to…, and Sort into functions as a page', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const at = () => page.evaluate(() => location.pathname);
  // a helper of the garage function to wire to, and a helper nothing else uses
  const piece = await el(page, (b, l) => (b._ents.find((e) => (e.labels || []).includes(l) && /^(timer|input_|counter)/.test(e.entity_id)) || {}).entity_id, garage);
  await ws(page, { type: 'input_boolean/create', name: 'FB37 quiet mode' });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['input_boolean.fb37_quiet_mode']), 10000);
  const mkAuto = (id, alias, cfg) => api(page, 'POST', `config/automation/config/${id}`, Object.assign({ alias, triggers: [{ trigger: 'time', at: '03:00:00' }], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.kitchen_lights' } }] }, cfg));
  await mkAuto('fb37wired', 'FB37 follows the garage', { triggers: [{ trigger: 'state', entity_id: piece }], conditions: [{ condition: 'state', entity_id: 'input_boolean.fb37_quiet_mode', state: 'off' }] });
  await mkAuto('fb37alone', 'FB37 on its own', {});
  await mkAuto('fb37name', 'Garage: FB37 only the name', {});
  await until(() => page.evaluate(() => ['automation.fb37_follows_the_garage', 'automation.fb37_on_its_own', 'automation.garage_fb37_only_the_name'].every((k) => document.querySelector('home-assistant').hass.states[k])), 10000);
  await fbq(page, '.lnav [data-act="go-home"]').click();
  const rowsNow = () => el(page, (b) => [...b._$.page.querySelectorAll('.hloose .fbrow')].map((r) => ({ id: r.dataset.key, text: r.textContent.replace(/\s+/g, ' '), acts: [...r.querySelectorAll('[data-act]')].map((x) => x.dataset.act + (x.dataset.label ? ':' + x.dataset.label : '')) })));
  const rows = await until(async () => { const r = await rowsNow(); return r.length >= 3 ? r : null; }, 15000).catch(() => rowsNow());
  const row = (id) => rows.find((r) => r.id === id) || { text: '', acts: [] };
  check('0.37.0 Home lists the automations no function has, a moment after it shows', ['automation.fb37_follows_the_garage', 'automation.fb37_on_its_own', 'automation.garage_fb37_only_the_name'].every((k) => rows.some((r) => r.id === k)), rows.map((r) => r.id));
  const pieceName = await el(page, (b, k) => b._nameOf(k), piece);
  check('0.37.0 one wired to a piece of a function says which piece and how, offers that function, and comes first',
    rows[0] && rows[0].id === 'automation.fb37_follows_the_garage' && row('automation.fb37_follows_the_garage').text.includes('Starts from ' + pieceName + ', in Garage') && row('automation.fb37_follows_the_garage').acts.join() === 'home-add-to:' + garage + ',home-add', rows[0]);
  check('0.37.0 ... and says what goes along with it: the helper only it uses', /with 1 helper or scene only it uses/.test(row('automation.fb37_follows_the_garage').text), row('automation.fb37_follows_the_garage').text);
  check('0.37.0 one wired to no function is offered none: only Add to…', /Not wired to a piece of any function/.test(row('automation.fb37_on_its_own').text) && row('automation.fb37_on_its_own').acts.join() === 'home-add', row('automation.fb37_on_its_own'));
  check('0.37.0 a name like a function\'s suggests nothing', /Not wired/.test(row('automation.garage_fb37_only_the_name').text) && row('automation.garage_fb37_only_the_name').acts.join() === 'home-add', row('automation.garage_fb37_only_the_name'));
  // Add to <the function>: its label on it and on the helper only it uses, one Undo step, in Organize only
  const mode = await el(page, (b) => b._fbMode), steps0 = await el(page, (b) => b._undoStack.length);
  await fbq(page, '.hloose .fbrow[data-key="automation.fb37_follows_the_garage"] [data-act="home-add-to"]').click();
  const said = await toastSaid(page, /Added FB37 follows the garage to Garage/);
  const lab = async (k) => ((await regEntry(page, k)) || {}).labels || [];
  check('0.37.0 Add to Garage puts the function\'s label on it and on the helper only it uses, in Organize only, and says so with Undo',
    mode !== 'full' && (await lab('automation.fb37_follows_the_garage')).includes(garage) && (await lab('input_boolean.fb37_quiet_mode')).includes(garage) && /with 1 helper/.test(said || '') && /Undo/.test(said || ''), { mode, said });
  check('0.37.0 ... as one step, and its row leaves the list at once', (await el(page, (b) => b._undoStack.length)) === steps0 + 1 && !(await rowsNow()).some((r) => r.id === 'automation.fb37_follows_the_garage'), await rowsNow());
  await el(page, (b) => b._undo());
  const back = await until(async () => ((await rowsNow()).some((r) => r.id === 'automation.fb37_follows_the_garage') ? true : null), 15000).catch(() => false);
  check('0.37.0 Undo takes both labels off, and it is listed again without asking', back && !(await lab('automation.fb37_follows_the_garage')).includes(garage) && !(await lab('input_boolean.fb37_quiet_mode')).includes(garage),
    { back, a: await lab('automation.fb37_follows_the_garage'), h: await lab('input_boolean.fb37_quiet_mode'), rows: (await rowsNow()).map((r) => r.id), toast: await el(page, (b) => b._$.toast.textContent) });
  // Add to…: any function, suggestion or not
  await fbq(page, '.hloose .fbrow[data-key="automation.fb37_on_its_own"] [data-act="home-add"]').click();
  const menu = await el(page, (b) => [...b.shadowRoot.querySelectorAll('.menu [data-act="home-add-to"]')].map((x) => x.textContent.trim()));
  const fnNames = await el(page, (b) => b._data.functions.map((l) => b._fnName(l)));
  check('0.37.0 Add to… lists every function', menu.length === fnNames.length && fnNames.every((n) => menu.includes(n)), { menu, fnNames });
  const morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
  await fbq(page, `.menu [data-act="home-add-to"][data-label="${morning}"]`).click();
  await toastSaid(page, /Added FB37 on its own to Morning/);
  check('0.37.0 ... and the one picked gets it', (await lab('automation.fb37_on_its_own')).includes(morning), await lab('automation.fb37_on_its_own'));
  // a new one appears by itself; more than ten are the first ten and Show all
  const n0 = (await rowsNow()).length, N = n0 + 11;
  for (let i = 0; i < 11; i++) await mkAuto('fb37more' + i, 'FB37 more ' + String(i).padStart(2, '0'), {});
  const many = await until(async () => { const n = await el(page, (b) => { const m = b._$.page.querySelector('[data-act="home-loose-all"]'); return m ? { rows: b._$.page.querySelectorAll('.hloose .fbrow').length, more: m.textContent.trim(), head: b._$.page.querySelector('.hloose .hsh').textContent.replace(/\s+/g, ' ') } : null; }); return n && new RegExp('Show all ' + N + '$').test(n.more) ? n : null; }, 20000).catch(() => null);
  check('0.37.0 automations made since appear without asking; more than ten are the first ten and Show all N', !!many && many.rows === 10 && n0 < 10 && new RegExp(N + ' automations and scripts').test(many.head), { many, n0 });
  await fbq(page, '.hloose [data-act="home-loose-all"]').click();
  check('0.37.0 Show all lists them all', (await rowsNow()).length === N, (await rowsNow()).length);
  // (0.37.0rc3) one made while Home is still reading the others is not lost: Home looks again when that read is done
  await el(page, (b) => { const scan = b._scanRoles.bind(b); window.__fbGate = new Promise((r) => { window.__fbOpen = r; });
    b._scanRoles = async (read) => { const out = await scan(read); b._scanRoles = scan; await window.__fbGate; return out; }; b._loose.key = ''; b._loosePrime(); });
  await mkAuto('fb37late', 'FB37 late one', {});
  await until(() => el(page, (b) => b._logicIds().includes('automation.fb37_late_one') || null), 10000).catch(() => null);
  await el(page, () => window.__fbOpen());
  const late = await until(async () => ((await rowsNow()).length === N + 1 ? true : null), 15000).catch(() => null);
  check('0.37.0 an automation made while Home was reading the rest is listed once that read is done (Home looks again)', late === true, (await rowsNow()).length);
  // Sort them into functions: the import manager as a page, its tabs as addresses
  await fbq(page, '.hloose [data-act="home-sort"]').click();
  await fbq(page, '.page .mgr .mbody .cand').first().waitFor({ timeout: 20000 });
  const mg = await el(page, (b) => ({ modal: b._$.modal.hidden, title: b._$.title.textContent.trim(), heads: [...b._$.page.querySelectorAll('.mgr .mgh')].map((h) => h.dataset.k), close: b._$.page.querySelectorAll('.mgr [data-act="modal-cancel"]').length, nav: b._$.list.querySelectorAll('.lnav [data-act="import"]').length }));
  check('0.37.0 Sort them into functions opens the import manager as a page at its own address, with no Close; the column has it too, as a page', mg.modal && mg.title === 'Sort into functions' && mg.close === 0 && mg.nav === 1 && (await at()) === '/functions/-/sort', { mg, at: await at() });
  check('0.37.0 its groups are under headings: what\'s on the board apart from the rest', mg.heads.includes('done') && mg.heads.join() === ['wired', 'new', 'done'].filter((k) => mg.heads.includes(k)).join(), mg.heads);
  const hist = await page.evaluate(() => history.length);
  await fbq(page, '.page .mgr [data-act="mgr-tab"][data-v="labels"]').click();
  await until(async () => ((await at()) === '/functions/-/sort/labels') || null, 5000).catch(() => null);
  check('0.37.0 a tab is an address in the same place in history', (await at()) === '/functions/-/sort/labels' && (await page.evaluate(() => history.length)) === hist && (await el(page, (b) => b._mgr.tab)) === 'labels', await at());
  // asked for another tab while it shows (as a function's Add menu asks for Pick items): that tab is drawn
  await el(page, (b, l) => b._openManager('pick', l), garage);
  check('0.37.0 asked for Pick items while it shows, the page draws that tab', (await at()) === '/functions/-/sort/pick' && (await fbq(page, '.page .mgr .picks').count()) === 1, await at());
  await page.goBack();
  await until(async () => ((await at()) === '/functions/-/sort/labels') || null, 5000).catch(() => null);
  await page.goBack();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 8000).catch(() => null);
  check('0.37.0 Back from it is Home', (await at()) === '/functions' && (await el(page, (b) => b._page && b._page.page)) === 'home', await at());
  // Pick items from a function's Add menu: the page's Pick items tab, and adding lands on that function
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="add-existing"]').click();
  await until(() => el(page, (b) => b._$.page.querySelectorAll('.picks label.pick').length > 5 || null), 10000);
  check('0.37.0 Add existing items from a function opens the Pick items tab at its address', (await at()) === '/functions/-/sort/pick' && (await el(page, (b) => b._mgr.target)) === garage, await at());
  await fbq(page, '.page .picks input[data-pick="automation.fb37_more_00"]').check().catch(() => null);
  await fbq(page, '.page [data-act="mgr-pick-add"]:not([disabled])').click();
  await until(() => el(page, (b, l) => (!b._page && b._data.ui.current === l && !!b._model && b._model.nodes.has('automation.fb37_more_00')) || null, garage), 10000).catch(() => null);
  check('0.37.0 ... and adding goes back to that function\'s board, with the piece on it', (await at()) === '/functions/' + garage && (await lab('automation.fb37_more_00')).includes(garage) && (await el(page, (b) => !!b._model && b._model.nodes.has('automation.fb37_more_00'))), await at());
  // a narrow board: one row that opens the list; every function's card (b8: the page scrolls, nothing behind a button)
  await el(page, (b) => { for (let i = 0; i < 3; i++) b._data.functions.push(b._labels.find((l) => !b._data.functions.includes(l.label_id)) ? b._labels.find((l) => !b._data.functions.includes(l.label_id)).label_id : null); b._data.functions = b._data.functions.filter(Boolean); });
  for (const n of ['FB37 A', 'FB37 B', 'FB37 C']) await ws(page, { type: 'config/label_registry/create', name: n });
  await until(() => el(page, (b) => b._labels.filter((l) => /^FB37 /.test(l.name)).length === 3 || null), 10000);
  await el(page, (b) => { b._labels.filter((l) => /^FB37 /.test(l.name)).forEach((l) => { if (!b._data.functions.includes(l.label_id)) b._data.functions.push(l.label_id); }); });
  await page.setViewportSize({ width: 412, height: 844 });
  await el(page, (b) => b._showPage({ page: 'home', parts: [] }));
  const ph = await until(() => el(page, (b) => { const o = b._$.page.querySelector('[data-act="home-loose-open"]'); const pg = b._$.page, last = [...pg.querySelectorAll('.hcard')].pop(); return o ? { cards: pg.querySelectorAll('.hcard').length, more: pg.querySelectorAll('.hsec .hlfoot button, [data-act="home-fns-all"]').length - pg.querySelectorAll('.hloose .hlfoot button').length, rows: pg.querySelectorAll('.hloose .fbrow').length, n: b._data.functions.length, scrolls: pg.scrollHeight > pg.clientHeight + 40, below: last.getBoundingClientRect().top > pg.getBoundingClientRect().bottom } : null; }), 15000).catch(() => null);
  check('0.37.0 on a narrow board Home shows every function\'s card, with no button to ask for the rest: the page scrolls to them; what no function has is one row that opens the list', !!ph && ph.n > 4 && ph.cards === ph.n && ph.more === 0 && ph.scrolls && ph.below && ph.rows === 0, ph);
  await fbq(page, '.page [data-act="home-loose-open"]').click();
  const ph2 = await el(page, (b) => ({ cards: b._$.page.querySelectorAll('.hcard').length, rows: b._$.page.querySelectorAll('.hloose .fbrow').length, over: b._$.page.scrollWidth - b._$.page.clientWidth }));
  check('0.37.0 ... that list opens in place, and the page still fits across', ph2.cards === ph.n && ph2.rows > 0 && ph2.over <= 1, ph2);
  check('0.37.0 nothing unknown asked (not in any function)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 with no functions yet, the import\'s page is over the welcome: Back shows the welcome again', async ({ browser, fake }) => {
  const s = await session(browser, 'owner');
  const page = s.page;
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const open = await el(page, (b) => ({ pg: b._page && b._page.page, at: location.pathname, inert: b._$.vp.inert }));
  check('0.37.0 from the welcome, Import opens the Sort into functions page at its address', open.pg === 'sort' && open.at === '/functions/-/sort' && open.inert, open);
  await page.goBack();
  await until(() => el(page, (b) => (!b._page) || null), 8000).catch(() => null);
  const back = await el(page, (b) => ({ pg: b._page, hidden: b._$.page.hidden, wel: !!b.shadowRoot.querySelector('.empty.wel [data-act="import"]'), inert: b._$.vp.inert }));
  check('0.37.0 Back from it, with no functions, is the welcome again (there is no Home yet)', back.pg === null && back.hidden && back.wel && !back.inert, back);
  await page.goForward();
  await until(() => el(page, (b) => (b._page && b._page.page === 'sort') || null), 8000).catch(() => null);
  await fbq(page, '.page [data-act="mgr-selall"]').click();
  await fbq(page, '.page [data-act="mgr-import-sel"]').click();
  await until(() => el(page, (b) => (!b._page && b._model && b._data.functions.length >= 3) || null), 20000).catch(() => null);
  const done = await el(page, (b) => ({ pg: b._page, fns: b._data.functions.length, cur: b._data.ui.current, at: location.pathname }));
  check('0.37.0 the first import done, the first function is open at its address', done.pg === null && done.fns >= 3 && done.at === '/functions/' + done.cur, done);
  check('0.37.0 nothing unknown asked (first import)', fake.unknown.length === 0, fake.unknown);
  await s.ctx.close();
});

test('0.37.0 Template Studio is a page: what is being made stays under a dialog and a redraw, its preview goes when it is left', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const C = require('../tpl/corpus.json');
  const garage = await openFn(page, /garage/i);
  const at = () => page.evaluate(() => location.pathname);
  await fbq(page, '.lnav [data-act="tw-open"]').click();
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
  const st = await el(page, (b) => ({ modal: b._$.modal.hidden, title: b._$.title.textContent.trim(), nav: (b._$.list.querySelector('.lnav [aria-current="page"]') || {}).textContent, cancel: b._$.page.querySelectorAll('[data-act="modal-cancel"]').length, save: b._$.page.querySelectorAll('.dft [data-act="tw-save"]').length, fn: b._tsw.fn }));
  check('0.37.0 Template Studio opens as a page at its own address: its name in the bar, its place marked, one primary in its foot and no Close',
    st.modal && st.title === 'Template Studio' && /Template Studio/.test(st.nav || '') && st.cancel === 0 && st.save === 1 && (await at()) === '/functions/-/studio', { st, at: await at() });
  check('0.37.0 ... and what it makes still goes into the function it was opened over', st.fn === garage, st.fn);
  // something being made (a template of its own, in Custom), with its preview's flow open
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="custom"]').click();
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(C.count_on);
  await until(() => el(page, (b) => (b._tsw && b._tsw.live && b._twMade()) || null), 10000);
  await until(() => Object.keys(fake._tplFlows || {}).length > 0 || null, 8000).catch(() => null);
  await el(page, (b) => { b._tsw.mark = 'mine'; b._$.page.querySelector('.twdlg').dataset.same = '1'; b._renderList(); b._aboutModal(); b._closeModal(); });
  const kept = await el(page, (b) => ({ mark: b._tsw && b._tsw.mark, mode: b._tsw && b._tsw.mode, same: (b._$.page.querySelector('.twdlg') || { dataset: {} }).dataset.same, flows: 0 }));
  check('0.37.0 the column drawn again, and a dialog opened and closed over it, leave what is being made and its page as they are',
    kept.mark === 'mine' && kept.mode === 'custom' && kept.same === '1' && Object.keys(fake._tplFlows || {}).length > 0, { kept, flows: Object.keys(fake._tplFlows || {}) });
  // Explain is a dialog over it; Back to the builder is the studio as it was
  await fbq(page, '.twdlg [data-act="tw-explain"]:not([disabled])').click();
  await fbq(page, '.modal .txdlg [data-act="tx-back"]').waitFor({ timeout: 8000 });
  check('0.37.0 Explain opens over the studio, which stays as it was under it', (await el(page, (b) => !!b._tx && b._tsw && b._tsw.mark === 'mine' && !!b._$.page.querySelector('.twdlg') && b._page && b._page.page === 'studio')));
  await fbq(page, '.modal .txdlg [data-act="tx-back"]').click();
  check('0.37.0 Back to the builder closes Explain: the same studio, nothing made again', (await el(page, (b) => !b._tx && b._$.modal.hidden && b._tsw && b._tsw.mark === 'mine' && b._$.page.querySelector('.twdlg').dataset.same === '1')));
  // leaving the page gives up the preview and what was being made; Back to its address is an empty studio
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  await until(() => Object.keys(fake._tplFlows || {}).length === 0 || null, 8000).catch(() => null);
  check('0.37.0 leaving the page gives up its preview\'s flow (rc2: what was being made is kept for coming back to)', (await el(page, (b) => b._tsw)) === null && Object.keys(fake._tplFlows || {}).length === 0, Object.keys(fake._tplFlows || {}));
  await page.goBack();
  await fbq(page, '.page .twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
  check('0.37.0 Back to its address is the studio with what was being made (rc2)', (await at()) === '/functions/-/studio' && (await el(page, (b) => b._tsw && b._tsw.mark === 'mine' && b._tsw.customState)) === C.count_on, await at());
  // the column's Template Studio is the same one while something is kept; Start over (the toast) empties it
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  await fbq(page, '.lnav [data-act="tw-open"]').click();
  await fbq(page, '.page .twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
  const again = await el(page, (b) => b._tsw && b._tsw.mark);
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
  check('0.37.0 (rc2) the column opens the one kept; asked for anew, the studio is empty', again === 'mine' && (await el(page, (b) => b._tsw && !b._tsw.goal && !b._tsw.mark && b._twHeld === null)), again);
  // opened from a function's Recipes: the dialog that asked closes, and Back is that function as it was
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="recipes"]').click();
  await fbq(page, '.menu [data-act="rcp-gallery"]').click();
  await fbq(page, '.modal .rcpcard[data-kind="count"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  check('0.37.0 a goal picked in the Recipes gallery opens the studio\'s page on that goal, the gallery closed', (await el(page, (b) => b._$.modal.hidden && b._tsw.goal === 'count' && b._tsw.fn)) === garage && (await at()) === '/functions/-/studio', await at());
  await page.goBack();
  await until(() => el(page, (b, l) => (!b._page && b._data.ui.current === l && !!b._model) || null, garage), 8000).catch(() => null);
  check('0.37.0 ... and Back is the function it was opened from, its board as it was', (await at()) === '/functions/' + garage && (await el(page, (b) => !b._page && !b._tsw && b._$.page.hidden && !b._$.vp.inert)), await at());
  // saved: back on the board of the function it went into, the helper on it
  await el(page, (b, tpl) => b._twOpen({ custom: true, customState: tpl, name: 'FB37 lights on' }), C.count_on);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 10000).catch(() => null);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => (!b._page && !b._tsw) || null), 15000).catch(() => null);
  const saved = await el(page, (b) => ({ pg: b._page, cur: b._data.ui.current, node: !!(b._model && [...b._model.nodes.keys()].some((k) => /fb37_lights_on/.test(k))) }));
  check('0.37.0 saved, the studio\'s page is left for the board of the function it went into, the new helper on it', saved.pg === null && saved.cur === garage && (await at()) === '/functions/' + garage, { saved, at: await at() });
  // a reload on its address; a narrow board
  await page.goto('http://fake.ha/functions/-/studio');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 10000 });
  check('0.37.0 a reload on its address opens the studio', (await el(page, (b) => b._page && b._page.page)) === 'studio' && (await at()) === '/functions/-/studio', await at());
  await page.setViewportSize({ width: 412, height: 844 });
  await el(page, (b) => { b._twGoal('yesno'); });
  await page.waitForTimeout(400);
  const ph = await el(page, (b) => { const pg = b._$.page, r = pg.getBoundingClientRect(), go = pg.querySelector('.dft [data-act="tw-save"]').getBoundingClientRect(); return { over: pg.scrollWidth - pg.clientWidth, go: go.bottom <= r.bottom + 1 && go.top >= r.top && go.right <= r.right + 1, scrolls: pg.scrollHeight > pg.clientHeight }; });
  check('0.37.0 at 412 px the studio fits across, the page scrolls, and Save stays in sight at its foot', ph.over <= 1 && ph.go && ph.scrolls, ph);
  check('0.37.0 nothing unknown asked (studio)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Templates not true in a while: a week from the recorder, a month from what the integration kept, each with its dismissal', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const C = require('../tpl/corpus.json');
  const now = Date.now() / 1000, DAY = 86400;
  const sensor = async (id, name, state, tpl) => { await fake.setState(id, state, { friendly_name: name }); fake.sources[id] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: tpl } }; };
  await sensor('binary_sensor.fb37_never', 'FB37 never', 'off', C.count_on);
  await sensor('binary_sensor.fb37_busy', 'FB37 busy', 'off', C.count_on);
  await sensor('binary_sensor.fb37_week', 'FB37 week', 'off', C.count_on);
  await sensor('binary_sensor.fb37_new', 'FB37 new', 'off', C.count_on);
  await sensor('binary_sensor.fb37_hist', 'FB37 history', 'off', C.count_on);
  await sensor('binary_sensor.fb37_on_now', 'FB37 on now', 'on', C.count_on);
  await sensor('binary_sensor.fb37_rec', 'FB37 recorded', 'off', C.count_on);
  // (two in the registry since long ago, which the integration has only watched for two days)
  const proto = [...fake.entities.values()].find((e) => e.entity_id.startsWith('input_boolean.')) || [...fake.entities.values()][0];
  for (const id of ['binary_sensor.fb37_new', 'binary_sensor.fb37_rec']) fake.entities.set(id, Object.assign({}, proto, { entity_id: id, id: 'reg_' + id, unique_id: 'u_' + id, platform: 'template', config_entry_id: null, device_id: null, labels: [], categories: {}, name: null, original_name: id, created_at: now - 400 * DAY, modified_at: now - 400 * DAY }));
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  await until(() => el(page, (b) => (b._entMap.get('binary_sensor.fb37_rec') || {}).created_at || null), 10000);
  // an automation only a template starts, and a garage automation given a template trigger beside its own
  fake.autos.fb37_t = { alias: 'FB37 warm', triggers: [{ trigger: 'template', value_template: C.trap_text_vs_number }], actions: [] };
  await fake._automationSaved('fb37_t');
  const gid = Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || ''));
  fake.autos[gid] = Object.assign({}, fake.autos[gid], { triggers: [].concat(fake.autos[gid].triggers || fake.autos[gid].trigger || [], [{ trigger: 'template', value_template: C.trap_text_vs_number }]) });
  await fake._automationSaved(gid);
  const gAuto = await el(page, (b, id) => Object.keys(b._hass.states).find((k) => k.startsWith('automation.') && b._hass.states[k].attributes.id === id), gid);
  await until(() => el(page, (b) => (b._hass.states['automation.fb37_warm'] && b._hass.states['binary_sensor.fb37_on_now']) || null), 15000);
  // what the integration has kept: watching for 40 days; the recorder's week for the one it has watched two days
  fake.tplWatch = { since: now - 40 * DAY, dismissed: {},
    sensors: { 'binary_sensor.fb37_never': { first: now - 40 * DAY, on: null }, 'binary_sensor.fb37_busy': { first: now - 40 * DAY, on: now - 3600 },
      'binary_sensor.fb37_week': { first: now - 40 * DAY, on: now - 8 * DAY }, 'binary_sensor.fb37_new': { first: now - 2 * DAY, on: null },
      'binary_sensor.fb37_hist': { first: now - 40 * DAY, on: null }, 'binary_sensor.fb37_on_now': { first: now - 40 * DAY, on: now - 35 * DAY },
      'binary_sensor.fb37_rec': { first: now - 2 * DAY, on: null } },
    autos: { 'automation.fb37_warm': { first: now - 40 * DAY, fired: null }, [gAuto]: { first: now - 40 * DAY, fired: null } } };
  fake.history = (from, to, ids) => Object.fromEntries(ids.map((id) => [id, id === 'binary_sensor.fb37_hist' ? [{ s: 'off', lu: from / 1000 }, { s: 'on', lu: now - 3 * DAY }, { s: 'off', lu: now - 3 * DAY + 60 }]
    : id === 'binary_sensor.fb37_new' ? [] : [{ s: 'off', lu: from / 1000 }]]));

  // Home's light look counts them by themselves, before the traps are read, and its tag opens the Templates section
  await el(page, (b) => { b._hhSum = null; b._hhTrueKept = null; return b._showPage({ page: 'home', parts: [] }); });
  await el(page, (b) => b._hhPrime());
  const early = (await until(() => el(page, (b) => { const t = b._$.page.querySelector('.hlook [data-act="home-look"][data-v="tpl"]'); return t ? { text: t.textContent, n: b._hhSum.n, kept: b._hhTrueKept ? b._hhTrueKept.list.length : -1 } : null; }), 20000).catch(() => null)) || { text: '', n: {}, kept: -1 };
  check('0.37.0 Home\'s light look counts the templates not true in a while by themselves: the traps aren\'t read yet, and no number stands for them',
    early.n.tpl === null && early.n.truth === early.kept && early.kept >= 3 && early.text === early.kept + ' templates not true in a while', JSON.stringify(early));

  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const sec = () => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="true"]'); return x ? { text: x.textContent.replace(/\s+/g, ' '), rows: [...x.querySelectorAll(':scope > .fbrow')].map((r) => ({ key: r.dataset.key, text: r.textContent.replace(/\s+/g, ' '), acts: [...r.querySelectorAll('[data-act]')].map((a) => a.textContent.trim()) })), dis: [...x.querySelectorAll('.ttdis .fbrow')].map((r) => r.dataset.key) } : null; });
  const first = (await until(async () => { const x = await sec(); return x && x.rows.length ? x : null; }, 25000).catch(() => null)) || await sec();
  const row = (x, id) => x.rows.find((r) => r.key.endsWith(id)) || { text: '', acts: [] };
  const keys = first.rows.map((r) => r.key.replace(/^tt-/, ''));
  check('0.37.0 Home health\'s Templates tab lists the templates not true in a while: sensors not on and automations no template has started, the month ones first',
    keys.length === 5 && keys.slice().sort().join() === ['sensor|binary_sensor.fb37_never', 'sensor|binary_sensor.fb37_week', 'sensor|binary_sensor.fb37_rec', 'trigger|automation.fb37_warm', 'trigger|' + gAuto].sort().join()
    && keys.slice(0, 2).every((k) => /fb37_warm|fb37_never/.test(k)) && keys.slice(2).every((k) => !/fb37_warm|fb37_never/.test(k)), keys);
  check('0.37.0 one the integration has watched for two days is judged by the recorder\'s week: a week, on day one', /FB37 recorded hasn't been on in over a week/.test(row(first, 'fb37_rec').text), row(first, 'fb37_rec'));
  check('0.37.0 ... not one true lately, one on now, nor one the recorder shows was on this week', !keys.some((k) => /fb37_busy|fb37_on_now|fb37_hist/.test(k)), keys);
  check('0.37.0 ... nor one made long ago that neither the integration nor the recorder has watched for a week (nothing can be said yet)', !keys.some((k) => /fb37_new/.test(k)), keys);
  check('0.37.0 a row says what and how long, and when it was last true',
    /FB37 never hasn't been on in over a month/.test(row(first, 'fb37_never').text) && /Not true as far back as Home Assistant has kept/.test(row(first, 'fb37_never').text)
    && /FB37 week hasn't been on in over a week/.test(row(first, 'fb37_week').text) && /Last true 8 d/.test(row(first, 'fb37_week').text)
    && /No template trigger has started FB37 warm in over a month/.test(row(first, 'automation.fb37_warm').text), first.rows.map((r) => r.text));
  check('0.37.0 its Dismiss says what it does: at a week, ask again at a month; at a month, until edited',
    row(first, 'fb37_week').acts.join('|') === 'Explain|Ask again at a month' && row(first, 'fb37_never').acts.join('|') === 'Explain|Dismiss until edited', [row(first, 'fb37_week').acts, row(first, 'fb37_never').acts]);
  const tabN = await el(page, (b) => { const t = b._$.page.querySelector('.hhtabs [data-v="tpl"]'); return t ? t.textContent.replace(/\s+/g, ' ') : ''; });
  // (a wide board shows the tabs alone: the one list to pick from is the narrow board's)
  const pick = await el(page, (b) => ({ tabs: getComputedStyle(b._$.page.querySelector('.hhtabs')).display, pick: getComputedStyle(b._$.page.querySelector('.hhpick')).display }));
  check('0.37.0 on a wide board Home health shows its tabs and not the narrow board\'s list to pick from', pick.tabs !== 'none' && pick.pick === 'none', pick);
  check('0.37.0 ... and the tab counts them with the templates to look at', (await el(page, (b) => b._hh.res.tpl && b._hh.res.truth && (b._hhSum.n.tpl === b._hh.res.tpl.list.length + 5))) === true, tabN);
  // dismissed at a week: kept by the integration at that level, quiet, and said so
  await fbq(page, '.page .hhtabs [data-v="tpl"]').click();
  await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-sensor|binary_sensor.fb37_week"] [data-act="tt-dismiss"]').click();
  await toastSaid(page, /Dismissed FB37 week until it has been a month/);
  const d1 = fake.tplWatch.dismissed['sensor|binary_sensor.fb37_week'], s1 = await sec();
  check('0.37.0 dismissed at a week, it is kept by the integration as a week\'s dismissal, with the template it was for', d1 && d1.level === 'week' && typeof d1.sig === 'string' && d1.sig.length > 3, d1);
  check('0.37.0 ... and it leaves the list for the dismissed ones, saying until when', !s1.rows.some((r) => /fb37_week/.test(r.key)) && s1.dis.join() === 'tt-sensor|binary_sensor.fb37_week' && /1 dismissed/.test(s1.text) && /Dismissed until it has been a month/.test(s1.text), s1);
  // dismissed at a month: until its template is edited
  await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-sensor|binary_sensor.fb37_never"] [data-act="tt-dismiss"]').click();
  await toastSaid(page, /Dismissed FB37 never until its template is edited/);
  check('0.37.0 dismissed at a month, it is kept as a month\'s dismissal', (fake.tplWatch.dismissed['sensor|binary_sensor.fb37_never'] || {}).level === 'month' && (await sec()).dis.length === 2, fake.tplWatch.dismissed);
  // brought back
  await el(page, (b) => { b._$.page.querySelector('.ttdis').open = true; });
  await fbq(page, '.page .ttdis .fbrow[data-key="tt-sensor|binary_sensor.fb37_week"] [data-act="tt-back"]').click();
  await toastSaid(page, /Brought back FB37 week/);
  check('0.37.0 Bring back lets the dismissal go: listed again', !fake.tplWatch.dismissed['sensor|binary_sensor.fb37_week'] && (await sec()).rows.some((r) => /fb37_week/.test(r.key)), await sec());
  // its template edited: the month's dismissal no longer stands
  fake.sources['binary_sensor.fb37_never'].rule.state = C.trap_text_vs_number;
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  // (0.37.2, N32: an edited template's clock starts again, so it isn't listed until it has been quiet a while anew)
  const again = (await until(async () => { const x = await sec(); return x && !x.dis.some((k) => /fb37_never/.test(k)) ? x : null; }, 25000).catch(() => null)) || await sec();
  check('0.37.0 its template edited, the month\'s dismissal no longer stands; and its clock starts again, so it isn\'t listed yet (0.37.2)', !again.dis.some((k) => /fb37_never/.test(k)) && !again.rows.some((r) => /fb37_never/.test(r.key)), again);
  // Explain on a row: its template, in Explain
  await fbq(page, '.page .hhtabs [data-v="tpl"]').click();
  await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-trigger|automation.fb37_warm"] [data-act="tt-explain"]').click();
  await fbq(page, '.modal .txdlg textarea[name="txtpl"]').waitFor({ timeout: 8000 });
  check('0.37.0 Explain on a row opens its template', (await el(page, (b) => b._tx && b._tx.text)) === C.trap_text_vs_number);
  await el(page, (b) => b._closeModal());
  // another board dismisses one: this page follows
  fake.tplWatch.dismissed['trigger|automation.fb37_warm'] = { level: 'month', sig: await el(page, (b) => b._hh.res.truth.list.find((x) => x.id === 'automation.fb37_warm').sig), at: now };
  await fake.notifyStore({ what: 'tplwatch', client: 'another-board' });
  const theirs = (await until(async () => { const x = await sec(); return x && x.dis.some((k) => /fb37_warm/.test(k)) ? x : null; }, 15000).catch(() => null)) || await sec();
  check('0.37.0 a dismissal made on another board shows here without asking', theirs.dis.some((k) => /fb37_warm/.test(k)) && !theirs.rows.some((r) => /fb37_warm/.test(r.key)), theirs);

  // in the function's Problems: its own, worth a look, with the same dismissal; not counted as a problem
  await openFn(page, /garage/i);
  const before = await el(page, (b, l) => JSON.stringify(b._probCount(l)), garage);
  await el(page, (b) => b._openProblems());
  const prob = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.ptrue'); return x ? { text: x.textContent.replace(/\s+/g, ' '), rows: [...x.querySelectorAll('.fbrow')].map((r) => r.dataset.key) } : null; }), 15000).catch(() => null);
  check('0.37.0 the function\'s Problems lists its own templates not true in a while, and only its own', !!prob && prob.rows.join() === 'tt-trigger|' + gAuto && /Not true in a while/.test(prob.text) && /No template trigger has started/.test(prob.text), prob);
  check('0.37.0 ... worth a look, not a problem: the function\'s count is as it was', (await el(page, (b, l) => JSON.stringify(b._probCount(l)), garage)) === before, before);
  await fbq(page, '.drawer .ptrue [data-act="tt-dismiss"]').click();
  await toastSaid(page, /Dismissed .* until/);
  check('0.37.0 ... dismissed there, it is the same shared dismissal, and it leaves the drawer', ['week', 'month'].includes((fake.tplWatch.dismissed['trigger|' + gAuto] || {}).level) && (await el(page, (b) => !b._$.drawer.querySelector('.ptrue'))), fake.tplWatch.dismissed);
  // an automation with another trigger too, run this week: the logbook says whether a template started it
  delete fake.tplWatch.dismissed['trigger|' + gAuto];
  await fake.setState(gAuto, 'on', Object.assign({}, (await el(page, (b, k) => b._hass.states[k].attributes, gAuto)), { last_triggered: new Date((now - DAY) * 1000).toISOString() }));
  fake.logbook = [{ when: now - DAY, entity_id: gAuto, domain: 'automation', name: 'x', source: 'state of cover.garage_door' }];
  // (once the page has the run: under jitter its state comes after the fake's answer, and a look made before it has
  // no run this week to ask the logbook about)
  await until(() => el(page, (b, [k, t]) => (Date.parse((b._hass.states[k].attributes || {}).last_triggered || '') === t) || null, [gAuto, (now - DAY) * 1000]), 10000).catch(() => null);
  await el(page, (b) => { b._hhTrueKept = null; b._hhTruePrime(); });
  const stillQuiet = await until(() => el(page, (b, k) => (b._hhTrueKept && !b._hhTrueBusy && b._hhTrueKept.list.some((x) => x.id === k)) || null, gAuto), 15000).catch(() => false);
  check('0.37.0 an automation that ran this week from another trigger still hasn\'t been started by its template: the logbook is asked, and it stays listed', stillQuiet === true && fake.calls.some((c) => c.type === 'logbook/get_events' && (c.msg.entity_ids || []).includes(gAuto)));
  fake.logbook = [{ when: now - DAY, entity_id: gAuto, domain: 'automation', name: 'x', source: 'sensor.t via template' }];
  await el(page, (b) => { b._hhTrueKept = null; b._hhTruePrime(); });
  const fired = await until(() => el(page, (b, k) => (b._hhTrueKept && !b._hhTrueBusy && !b._hhTrueKept.list.some((x) => x.id === k)) || null, gAuto), 15000).catch(() => false);
  check('0.37.0 ... and one the logbook shows a template started this week isn\'t', fired === true);
  // an integration not yet restarted after the update has no such command: the part says so, nothing fails
  fake.tplWatchOff = true;
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const off = await until(async () => { const x = await sec(); return x && /Restart Home Assistant/.test(x.text) ? x.text : null; }, 25000).catch(() => null);
  check('0.37.0 with an integration from before this (updated, not restarted), the part says to restart, and nothing else fails', !!off && page.logs.length === 0, { off, logs: page.logs });
  check('0.37.0 nothing unknown asked (not true in a while)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 with no functions yet there is no Home: the welcome, as before', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const st = await el(page, (b) => ({ page: !!b._page, hidden: b._$.page.hidden, wel: !!b._$.empty.querySelector('.welcome'), nav: !!b._$.list.querySelector('.lnav [data-act="go-home"]') }));
  check('0.37.0 a board with no functions shows the welcome, not Home, and the column offers no Home', !st.page && st.hidden && st.wel && !st.nav, st);
  check('0.37.0 nothing unknown asked (no functions)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.36.11 the arrow editor saves only over the config it read; changed elsewhere meanwhile, it says so and saves nothing', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  const e = await el(page, (b) => { const x = b._model.edges.find((y) => /^automation\./.test(y.to) && y.role === 'condition' && b._arrowEnds(y)); return x && { id: x.id, ends: b._arrowEnds(x) }; });
  const oid = fake.entities.get(e.ends.owner).unique_id;
  await el(page, (b, id) => { b._arrowRemoveDialog(id); }, e.id);
  await fbq(page, '.modal .arefs').waitFor({ timeout: 8000 });
  // meanwhile the automation gets a description and another action somewhere else
  const cfg = JSON.parse(JSON.stringify(fake.autos[oid]));
  cfg.description = 'edited elsewhere'; cfg.actions = (cfg.actions || []).concat([{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.added_elsewhere' } }]);
  fake.autos[oid] = cfg; await fake._automationSaved(oid);
  const stack = await el(page, (b) => b._undoStack.length);
  await fbq(page, '.modal [data-act="arw-save"]').click();
  const said = await until(() => el(page, (b) => { const v = b._$.modal.querySelector('.aval'); return (v && v.textContent) || null; }), 8000);
  const now = fake.autos[oid];
  check('0.36.11 (J03) an arrow removed over a config changed elsewhere: nothing saved, the other edit kept, said in the dialog, no undo step',
    now.description === 'edited elsewhere' && JSON.stringify(now.actions).includes('added_elsewhere') && /changed somewhere else/.test(said) && (await el(page, (b) => b._undoStack.length)) === stack && (await el(page, (b) => !b._$.modal.hidden)), { said, now });
  // opened again, on the config as it is now: it saves, the other edit still there, one undo step
  await el(page, (b) => b._closeModal());
  await el(page, (b, id) => { b._arrowRemoveDialog(id); }, e.id);
  await fbq(page, '.modal .arefs').waitFor({ timeout: 8000 });
  await fbq(page, '.modal [data-act="arw-save"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 8000);
  const after = fake.autos[oid];
  check('0.36.11 (J03) opened again it saves over the config as it is now: the arrow gone, the other edit still there, one undo step',
    after.description === 'edited elsewhere' && JSON.stringify(after.actions).includes('added_elsewhere') && !JSON.stringify(after.conditions || []).includes(e.ends.other) && (await el(page, (b) => b._undoStack.length)) === stack + 1, after);
  await ctx.close();
});

test('0.36.11 a new notification never takes the id of a script whose entity id was renamed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  // script.close_garage renamed in Home Assistant: its config stays under close_garage (its unique id)
  const old = fake.entities.get('script.close_garage'), st = fake.states.get('script.close_garage'), was = JSON.stringify(fake.scripts.close_garage);
  fake.entities.delete('script.close_garage'); fake.states.delete('script.close_garage');
  old.entity_id = 'script.shut_the_garage'; st.entity_id = 'script.shut_the_garage';
  fake.entities.set(old.entity_id, old); fake.states.set(st.entity_id, st);
  await fake.push(); await fake.emit('entity_registry_updated', { action: 'update', entity_id: 'script.shut_the_garage', old_entity_id: 'script.close_garage', changes: { entity_id: 'script.close_garage' } });
  // (0.36.11, J05) the rename is followed: the board reads the registry again by itself
  const followed = await until(() => el(page, (b) => (!b._entMap.has('script.close_garage') && b._entMap.has('script.shut_the_garage') && b._model && b._model.nodes.has('script.shut_the_garage')) || null), 15000).catch(() => null);
  check('0.36.11 (J05) an entity id renamed in Home Assistant is followed: the box is the renamed one, without another change', !!followed, await el(page, (b) => ({ old: b._entMap.has('script.close_garage'), neu: b._entMap.has('script.shut_the_garage') })));
  const id = await el(page, (b) => b._bldNewId('Close garage'));
  check('0.36.11 (J02) a new script named as the renamed one was gets an id of its own', id === 'close_garage_2', id);
  await el(page, (b) => b._bldNew());
  await fbq(page, '.modal .nbdlg').waitFor({ timeout: 8000 });
  await fbq(page, '.modal input[name="nbname"]').fill('Close garage');
  await fbq(page, '.modal [name="nbmsg"]').fill('Door');
  await fbq(page, '.modal input[name="nbph"]').first().check();
  await fbq(page, '.modal [data-act="nb-save"]').click();
  await until(() => fake.scripts.close_garage_2 || null, 8000);
  check('0.36.11 (J02) saved, it is a script of its own; the renamed script\'s config is as it was', JSON.stringify(fake.scripts.close_garage) === was && /notify/.test(JSON.stringify(fake.scripts.close_garage_2)), Object.keys(fake.scripts));
  // and should an id be in use all the same (made elsewhere in the moment between), the save refuses it
  const r = await el(page, async (b) => { const rec = b._rec(); try { await rec.saveConfig('script', 'close_garage', { alias: 'x', sequence: [] }, { on: null }); return 'saved'; } catch (e) { return e.code; } });
  check('0.36.11 (J02) a new config over an id in use is refused by the recorder (taken)', r === 'taken' && JSON.stringify(fake.scripts.close_garage) === was, r);
  await ctx.close();
});

test('0.36.11 a function deleted with its items, the label\'s delete failing: what was deleted is an undo step, and the message says so', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const lid = await openFn(page, /garage/i);
  page.allowFail = [/config\/label_registry\/delete/];
  const before = [...fake.entities.values()].filter((e) => (e.labels || []).includes(lid)).map((e) => e.entity_id);
  const stack = await el(page, (b) => b._undoStack.length);
  fake.answers = { 'config/label_registry/delete': () => { throw { code: 'unknown_error', message: 'Connection lost' }; } };
  await el(page, (b, l) => { b._deleteFnDialog(l, true); }, lid);
  await until(() => el(page, (b) => { const g = b._$.modal.querySelector('[data-act="del-go"]'); return (g && !g.disabled) || null; }), 15000);
  await el(page, (b) => { window.__said = []; new MutationObserver(() => { if (!b._$.toast.hidden) window.__said.push(b._$.toast.textContent); }).observe(b._$.toast, { childList: true, subtree: true, attributes: true }); });
  const go = fbq(page, '.modal [data-act="del-go"]');
  await go.click(); await sleep(300); if (await go.count()) await go.click().catch(() => {});
  await until(() => el(page, (b) => b._$.modal.hidden || null), 15000);
  const gone = before.filter((id) => !fake.entities.has(id)), said = (await page.evaluate(() => window.__said)).join(' | ');
  const st = await el(page, (b, l) => ({ stack: b._undoStack.length, top: (b._undoStack[b._undoStack.length - 1] || {}).text, listed: b._data.functions.includes(l) }), lid);
  check('0.36.11 (J04) the label\'s delete failed after items were deleted: the function stays, the message says items were deleted, and that is an undo step',
    gone.length >= 3 && st.listed && fake.labels.some((l) => l.label_id === lid) && st.stack === stack + 1 && /deleted, but the function itself could not be/.test(said) && /Undo/.test(said), { gone, st, said });
  fake.answers = {};
  await el(page, (b) => b._undo());
  await until(() => (gone.every((id) => fake.entities.has(id) || [...fake.entities.values()].some((e) => e.entity_id.split('.')[0] === id.split('.')[0] && (e.labels || []).includes(lid))) && [...fake.entities.values()].filter((e) => (e.labels || []).includes(lid)).length >= before.length) || null, 15000).catch(() => null);
  const back = [...fake.entities.values()].filter((e) => (e.labels || []).includes(lid)).map((e) => e.entity_id);
  check('0.36.11 (J04) Undo puts the deleted items back, with the function\'s label', back.length === before.length && Object.keys(fake.autos).length >= 3, { before, back });
  await ctx.close();
});

test('0.36.11 the delete dialog says when it couldn\'t read, and offers to try again; an area renamed is followed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  page.allowFail = [/config\/entity_registry\/list/];
  await page.evaluate(() => { window.__rej = []; window.addEventListener('unhandledrejection', (ev) => window.__rej.push(String((ev.reason && (ev.reason.message || ev.reason.code)) || ev.reason))); });
  fake.answers = { 'config/entity_registry/list': () => { throw { code: 'timeout', message: 'Timed out' }; } };
  await el(page, (b) => { b._store.changed('reg'); });
  await fbq(page, '[data-act="fn-menu"]').first().click();
  await fbq(page, '.menu [data-act="fnm-del"]').click();
  const said = await until(() => el(page, (b) => { const w = b._$.modal.querySelector('.dwarn'); return (w && w.textContent) || null; }), 8000).catch(() => null);
  check('0.36.11 (J06) a read failing while the delete dialog opens: it says it couldn\'t read, with Try again, and nothing is left unhandled',
    /Could not read/.test(said || '') && (await el(page, (b) => !!b._$.modal.querySelector('[data-act="fnm-del"]'))) && (await page.evaluate(() => window.__rej)).length === 0, { said, rej: await page.evaluate(() => window.__rej) });
  fake.answers = {};
  await fbq(page, '.modal [data-act="fnm-del"]').click();
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 15000 });
  check('0.36.11 (J06) Try again reads and shows the dialog', true);
  await el(page, (b) => b._closeModal());
  // (J05) an area renamed in Home Assistant: the registries are read again
  const n0 = fake.calls.filter((c) => c.type === 'config/area_registry/list').length;
  fake.areas[0].name = 'Renamed area';
  await fake.emit('area_registry_updated', { action: 'update', area_id: fake.areas[0].area_id });
  await until(() => el(page, (b, id) => ((b._areaMap.get(id) || {}).name === 'Renamed area') || null, fake.areas[0].area_id), 10000).catch(() => null);
  check('0.36.11 (J05) an area renamed in Home Assistant is followed', (await el(page, (b, id) => (b._areaMap.get(id) || {}).name, fake.areas[0].area_id)) === 'Renamed area' && fake.calls.filter((c) => c.type === 'config/area_registry/list').length > n0);
  await ctx.close();
});

test('0.36.11 Make this a setting: the helper made but its entity not found in time is still an undo step', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const A = 'automation.fb_set7_a';
  await addPiece(page, fake, A, { alias: 'Porch light off', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'off', for: '00:05:00' }],
    actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, a) => (bb._model && bb._model.nodes.has(a)) || null, A), 8000);
  const sig = await el(page, async (bb, a) => { const t = await bb._tuneItem(bb._model.nodes.get(a)); return bb._tuneModel(t).fields.find((x) => /#for$/.test(x.f.sig)).f.sig; }, A);
  await el(page, (bb, [l, a, s]) => { bb._layout(l).pins = [{ k: a, sig: s }]; bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); }, [lid, A, sig]);
  const ua = Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Porch light off');
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tline [data-act="tune-step"]')) || null), 8000);
  await stepAct(page, ['triggers', 0], 'tune-mkset');
  await until(() => el(page, (bb) => bb._$.drawer.querySelector('.tmk')), 5000);
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tmkf [data-f="name"]'); i.value = 'Lost setting'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  // Home Assistant makes the helper, but its registry entry doesn't show in time
  await el(page, (bb) => { bb._w.find = async () => null; });
  const helpers = () => ((fake.helperLists || {}).input_number || []).filter((x) => x.name === 'Lost setting').length;
  await fbq(page, '.drawer [data-act="tune-mk-ok"]').click();
  await until(() => helpers() === 1 || null, 8000);
  await until(() => el(page, (bb) => bb._undoStack.length || null), 8000).catch(() => null);
  const st = await el(page, (bb) => ({ stack: bb._undoStack.length, top: (bb._undoStack[bb._undoStack.length - 1] || {}).text }));
  check('0.36.11 (J07) the helper was made and the automation left alone: that is an undo step', helpers() === 1 && fake.autos[ua].triggers[0].for === '00:05:00' && st.stack === 1 && /Lost setting/.test(st.top || ''), st);
  await el(page, (bb) => bb._undo());
  await until(() => helpers() === 0 || null, 8000).catch(() => null);
  check('0.36.11 (J07) ... and Undo takes the helper back', helpers() === 0, (fake.helperLists || {}).input_number);
  await ctx.close();
});

test('0.36.10 after the connection comes back, the next change takes a snapshot of how things are now', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const takes = () => fake.calls.filter((c) => c.type === 'functions_board/snapshot_take' && c.msg.reason === 'write').length;
  const change = (name) => el(page, (b, n) => b._w.registry('label', 'create', { name: n }), name);
  await change('HG one');
  await change('HG two');
  const before = takes();
  await page.evaluate(() => window.__fbReconnect());
  await sleep(600);
  await change('HG three');
  check('0.36.10 (S2) one snapshot before the session\'s first change, and another before the first change after a reconnect',
    before === 1 && takes() === 2, { before, after: takes() });
  check('0.36.10 nothing unknown asked', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.36.10 a function whose label is deleted in Home Assistant and made again comes back with its layout', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const fl = await openFn(page, /garage/i);
  const name = fake.labels.find((l) => l.label_id === fl).name;
  await el(page, (b) => { const L = b._layout(b._model.label); L.nodes.marker = { x: 4321, y: 8 }; b._save(); });
  await until(() => ((fake.store.data.layouts || {})[fl] || {}).nodes && fake.store.data.layouts[fl].nodes.marker ? true : null, 10000);
  await ws(page, { type: 'config/label_registry/delete', label_id: fl });
  await until(() => el(page, (b, l) => !b._data.functions.includes(l) || null, fl), 10000);
  await until(() => (((fake.store.data.layouts || {})[fl] || {}).gone ? true : null), 10000);
  const kept = fake.store.data.layouts[fl];
  check('0.36.10 (S4) its label deleted elsewhere: the function leaves the list, its layout is kept, marked gone', !!kept && kept.nodes.marker && kept.goneFn === true, kept);
  const again = (await ws(page, { type: 'config/label_registry/create', name })).label_id;
  await until(() => el(page, (b, l) => b._data.functions.includes(l) || null, again), 10000);
  const back = await el(page, (b, l) => b._data.layouts[l], again);
  check('0.36.10 (S4) made again (the same id, from its name): back on the list with its layout, the mark gone',
    again === fl && back && back.nodes.marker && back.nodes.marker.x === 4321 && back.gone === undefined, { again, fl, back });
  check('0.36.10 Labels gone: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.9 a page older than the integration says to reload, and says it again after other messages', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const toast = () => el(page, (b) => (b._$.toast.hidden ? '' : b._$.toast.textContent.replace(/\s+/g, ' ')));
  check('0.36.9 (S1) the same version: nothing said', !/Reload/.test(await toast()), await toast());
  fake.intVersion = '99.0.0';
  await page.evaluate(() => window.__fbReconnect());
  const said = await until(async () => { const t = await toast(); return /99\.0\.0/.test(t) ? t : null; }, 10000);
  check('0.36.9 (S1) updated while the page was open: it says which version is installed and offers Reload', /99\.0\.0/.test(said) && /Reload/.test(said), said);
  await el(page, (b) => b._toast('Something else happened'));
  const back = await until(async () => { const t = await toast(); return /99\.0\.0/.test(t) ? t : null; }, 10000);
  check('0.36.9 (S1) ... another message comes and goes, and it\'s said again', /Reload/.test(back), back);
  check('0.36.9 nothing unknown asked', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.36.8 Home health with Node-RED switched on: its flows read now, and an old or failed read means nothing is called unused', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.setState('input_boolean.nr_only', 'off', { friendly_name: 'Used by a flow only' });
  await until(() => el(page, (b) => !!b._hass.states['input_boolean.nr_only'] || null), 10000);
  const orphans = async () => {
    await el(page, (b) => { b._closeModal(); });
    await fbq(page, '.lnav [data-act="hh-open"]').click();
    await fbq(page, '.page .hhdlg .fbsec[data-key="orph"]').waitFor({ state: 'attached', timeout: 20000 });
    return el(page, (b) => b._$.page.querySelector('.fbsec[data-key="orph"]').textContent.replace(/\s+/g, ' '));
  };
  // Node-RED's own integration isn't set up; the board's switch is on and the app is there, but only an older read is
  // kept (Node-RED not let in just now), from before a flow used the helper
  await el(page, (b) => { b._data.ui.nodered = true; b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', need: true, err: 'as of yesterday', groups: [] }; });
  const old = await orphans();
  check('0.36.8 (C05) with the switch on and only an older read of Node-RED\'s flows, no helper is called unused, and it says to open Node-RED',
    !/Used by a flow only/.test(old) && /open Node-RED once/i.test(old), old);
  // a read just made: what nothing uses is listed
  await el(page, (b) => { b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [] }; });
  const fresh = await orphans();
  check('0.36.8 (C05) with a read just made, a helper nothing uses is listed', /Used by a flow only/.test(fresh), fresh);
  // a read older than a minute is made again for the whole home (the fake has no Supervisor: it answers that)
  await el(page, (b) => { b._nrCache = { at: Date.now() - 120000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [] }; });
  await orphans();
  const again = await el(page, (b) => b._nrCache && b._nrCache.at > Date.now() - 60000);
  check('0.36.8 (C05) a Node-RED read older than a minute is read again for Home health', again, again);
  check('0.36.8 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.36.7 a save that fails is tried again by itself, and at once when the connection comes back', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  page.allowFail = [/functions_board\/set_layout/];
  let refused = 0;
  const refuse = () => { fake.answers = { 'functions_board/set_layout': () => { refused++; throw { code: 'timeout', message: 'no answer' }; } }; };
  const move = (dx) => el(page, (b, dx) => { const L = b._layout(b._model.label), k = [...b._model.nodes.keys()].sort()[0], n = b._model.nodes.get(k), was = L.nodes[k] || { x: n.x, y: n.y }; L.nodes[k] = { x: was.x + dx, y: was.y }; b._save(); return [k, L.nodes[k].x]; }, dx);
  const stored = (k) => { const L = (fake.store.data.layouts || {})[label]; return L && L.nodes && L.nodes[k] ? L.nodes[k].x : null; };
  refuse();
  const [k, x1] = await move(40);
  await until(() => refused >= 1 || null, 10000);
  const said = (await toastSaid(page, /tried again/)) || await el(page, (b) => b._$.toast.textContent);
  fake.answers = {};
  await until(() => stored(k) === x1 || null, 10000);
  check('0.36.7 (C02) a layout save refused is said once and written by itself afterwards, with no other change',
    stored(k) === x1 && /tried again/i.test(said), { stored: stored(k), x1, said });
  refuse(); refused = 0;
  const [, x2] = await move(40);
  await until(() => refused >= 1 || null, 10000);
  await until(() => el(page, (b) => b._savePending || null), 10000).catch(() => null);
  fake.answers = {};
  await page.evaluate(() => window.__fbReconnect());
  const after = await el(page, (b) => b._savePending);
  await until(() => stored(k) === x2 || null, 1500);
  check('0.36.7 (C02) refused again, it\'s written as soon as the connection is back, not at the next pause', stored(k) === x2 && after === false, { stored: stored(k), x2, after });
  check('0.36.7 nothing unknown asked', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.36.6 a delete dialog closed while it reads stays closed; Node-RED\'s flows unread mean nothing is called unused', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  // (D32) the plan is slow; the person closes the dialog and opens Home health meanwhile
  await el(page, (b, k) => {
    const how = b._howDelete.bind(b);
    b._howDelete = async (id) => { await new Promise((r) => setTimeout(r, 600)); return how(id); };
    window.__fbDel = b._deleteItemDialog(k);
  }, autoKey);
  await sleep(100);
  await el(page, (b) => { b._closeModal(); });
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg').waitFor({ timeout: 10000 });
  await el(page, () => window.__fbDel);
  check('0.36.6 (D32) the delete dialog closed while it read isn\'t drawn over the one opened since', await el(page, (b) => !!b._$.page.querySelector('.hhdlg') && !b._$.modal.querySelector('[data-act="del-go"]')), await el(page, (b) => b._$.modal.textContent.slice(0, 200)));
  await el(page, (b) => { b._closeModal(); });

  // (D30) Node-RED's integration is set up, but the board hasn't read its flows: no helper is called unused
  await fake.setState('input_boolean.nr_forgotten', 'off', { friendly_name: 'NR forgotten' });
  await until(() => el(page, (b) => !!b._hass.states['input_boolean.nr_forgotten'] || null), 10000);
  await el(page, (b) => { b._hass.config.components = (b._hass.config.components || []).concat(['nodered']); });
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="orph"]').waitFor({ state: 'attached', timeout: 20000 });
  const orph = await el(page, (b) => b._$.page.querySelector('.fbsec[data-key="orph"]').textContent.replace(/\s+/g, ' '));
  check('0.36.6 (D30) Node-RED\'s flows not read: no helper is called unused, and it says why', !/NR forgotten/.test(orph) && /Node-RED.s flows/.test(orph), orph);
  check('0.36.6 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 The list: a function as rows under what each piece is to it, the box\'s bar in the row, find, order, the keyboard, and a narrow board opening on it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // one of its automations changes a light that isn't there: a problem on that automation
  const gid = Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || ''));
  fake.autos[gid] = Object.assign({}, fake.autos[gid], { actions: [].concat(fake.autos[gid].actions || fake.autos[gid].action || [], [{ action: 'light.turn_on', target: { entity_id: 'light.fb38_gone' } }]) });
  await fake._automationSaved(gid);
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('light.fb38_gone')) || null), 15000);
  const view = () => el(page, (b) => ({ ol: b._$.vp.classList.contains('ol'), hidden: b._$.outline.hidden, inert: b._$.world.inert, sw: (b._$.viewsw.querySelector('[aria-checked="true"]') || {}).dataset, kept: b._data.ui.outline || null, rows: b._$.outline.querySelectorAll('.olrow').length }));
  const v0 = await view();
  check('0.37.0 a wide board opens on the board, as ever, with the switch saying so', !v0.ol && v0.hidden && !v0.inert && v0.sw && v0.sw.v === 'board' && !v0.kept, v0);
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  const v1 = await view();
  const want = await el(page, (b) => [...b._visibleKeys()].filter((k) => !k.startsWith('tool:')).length);
  check('0.37.0 List shows the function as rows, one for every piece on the board; the board is underneath, out of the keyboard\'s reach; the choice is kept for a wide board',
    v1.ol && !v1.hidden && v1.inert && v1.sw.v === 'list' && v1.rows === want && want >= 9 && v1.kept && v1.kept.wide === 'list' && !v1.kept.narrow, { v1, want });
  const secs = await el(page, (b) => [...b._$.outline.querySelectorAll('.olsec')].map((s) => ({ g: s.dataset.key, h: s.querySelector('.olh span').textContent, n: +s.querySelector('.olh .fbn').textContent, rows: [...s.querySelectorAll('.olrow')].map((r) => r.dataset.key) })));
  const sec = (g) => secs.find((s) => s.g === 'g-' + g) || { rows: [] };
  check('0.37.0 the headings in reading order, each with its count', secs.map((s) => s.h).join() === 'Inputs,Logic,In the middle,Outputs,Related' && secs.every((s) => s.n === s.rows.length), secs.map((s) => [s.h, s.n]));
  check('0.37.0 what it only reads is an input; its automations and scripts are the logic; what it changes and reads is in the middle; what it only changes is an output; a related automation is beside it',
    sec('in').rows.includes('input_boolean.garage_auto_close') && GARAGE.every((k) => sec('logic').rows.includes(k)) && sec('logic').rows.includes('script.close_garage')
    && sec('mid').rows.includes('timer.garage_open') && sec('mid').rows.includes('cover.garage_door') && sec('out').rows.includes('light.fb38_gone') && sec('related').rows.some((k) => /restart/.test(k)), secs);
  const same = await el(page, (b) => [...b._$.outline.querySelectorAll('.olrow')].map((r) => { const k = r.dataset.key, box = b._els.get(k), sub = box && box.querySelector('.sub'); return { k, row: r.querySelector('.olsub').textContent, box: sub ? sub.textContent : null, name: r.querySelector('.olname').textContent, bname: box && box.querySelector('.name').textContent, wire: (r.querySelector('.olwire') || {}).textContent || '', conn: b._conn.get(k) || '' }; }));
  check('0.37.0 a row says what its box says: the same name and the same state line (one model: they can\'t disagree)', same.every((x) => x.name === x.bname && (x.box === null || x.row === x.box)) && same.some((x) => /ran/.test(x.row)), same.filter((x) => x.name !== x.bname || (x.box !== null && x.row !== x.box)));
  check('0.37.0 ... and what it is wired to, in the words the board speaks', same.every((x) => (x.conn ? x.wire === x.conn + '.' : x.wire === '')) && same.filter((x) => x.wire).length >= 8, same.map((x) => [x.k, x.wire]));
  const marks = await el(page, (b) => { const r = (k) => b._$.outline.querySelector(`.olrow[data-key="${k}"]`); return { out: [...r('cover.garage_door').querySelectorAll('.oltag')].map((t) => t.textContent), member: [...r('timer.garage_open').querySelectorAll('.oltag')].map((t) => t.textContent),
    prob: (r(Object.keys(b._hass.states).find((k) => /left_open/.test(k))).querySelector('.olprob') || {}).textContent || '', title: b._probTitle(Object.keys(b._hass.states).find((k) => /left_open/.test(k))).split('\n')[0], warn: r('light.fb38_gone').classList.contains('warn') }; });
  check('0.37.0 an outside item says it isn\'t in the function; a member doesn\'t', marks.out.includes('Outside') && !marks.member.includes('Outside'), marks);
  check('0.37.0 a piece with a problem says it in its row, in Problems\' own words, and what isn\'t there is marked', !!marks.prob && marks.prob.trim().startsWith(marks.title) && marks.warn, marks);

  // a row selected is the box selected, and its panel opens beside the list (0.37.0, phase 4: the row has no bar)
  const A = 'automation.garage_start_open_timer';
  await fbq(page, `.olrow[data-key="${A}"]`).click();
  const pick = await until(() => el(page, (b, k) => (b._dw.state && b._$.drawer.querySelector('.iacts') ? { sel: b._sel, pressed: b._$.outline.querySelector(`.olrow[data-key="${k}"]`).getAttribute('aria-pressed'), one: b._$.outline.querySelectorAll('.olrow[aria-pressed="true"]').length,
    float: !!b.shadowRoot.querySelector('.nodebar'), pad: [...b._$.outline.querySelectorAll('.olrow')].filter((r) => r.style.paddingBottom).length, mode: b._dw.state.mode, key: b._insp.key, title: b._$.drawer.querySelector('.dtitle').textContent,
    acts: [...b._$.drawer.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act), tabs: [...b._$.drawer.querySelectorAll('.itabs [role="tab"]')].map((x) => x.dataset.v).join(), focusInList: !!b.shadowRoot.activeElement && !!b.shadowRoot.activeElement.closest('.outline') } : null), A), 8000).catch(() => null);
  check('0.37.0 a row clicked is its box selected: the row pressed (one at a time), and the panel opens on that box with its actions and tabs; no bar in the row',
    !!pick && pick.sel === A && pick.pressed === 'true' && pick.one === 1 && !pick.float && pick.pad === 0 && pick.mode === 'overview' && pick.key === A && pick.title === 'Garage: start open timer' && pick.acts.includes('open') && pick.acts.includes('node-more') && pick.tabs === 'overview,tune,history,uses', pick);
  check('0.37.0 ... opened by the selection, the panel leaves the focus on the list', !!pick && pick.focusInList, pick);
  await barAct(page, 'tune');
  const tune = await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'tune' ? { right: b._$.outline.style.right, dw: b._$.drawer.offsetWidth, olw: b._$.outline.getBoundingClientRect().width, vp: b._$.vp.clientWidth, sel: b._sel } : null)), 10000).catch(() => null);
  check('0.37.0 the panel\'s tabs act on that piece (Tune opens on it), and beside the open panel the list keeps to the room left', !!tune && tune.sel === A && parseFloat(tune.right) === tune.dw && Math.abs(tune.olw - (tune.vp - tune.dw)) < 2, tune);
  await el(page, (b) => b._closeDrawer());
  const shut = await el(page, (b) => ({ right: b._$.outline.style.right, sel: b._sel }));
  check('0.37.0 the panel closed, the list has the whole width again, the row still selected', shut.right === '' && shut.sel === A, shut);
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click();
  const back = await el(page, (b, k) => { const n = b._els.get(k), r = n.getBoundingClientRect(), vp = b._$.vp.getBoundingClientRect(); return { ol: b._$.vp.classList.contains('ol'), inert: b._$.world.inert, sel: n.classList.contains('sel'), seen: r.left >= vp.left && r.right <= vp.right && r.top >= vp.top && r.bottom <= vp.bottom, kept: b._data.ui.outline.wide }; }, A);
  check('0.37.0 back on the board the same box is selected and in sight, and the board answers the keyboard again', !back.ol && !back.inert && back.sel && back.seen && back.kept === 'board', back);
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  const again = await el(page, (b, k) => ({ pressed: b._$.outline.querySelector(`.olrow[data-key="${k}"]`).getAttribute('aria-pressed') }), A);
  check('0.37.0 ... and in the list again its row is', again.pressed === 'true', again);
  // selected again from there: the panel is the tab last used on that kind of box (Tune)
  await fbq(page, `.olrow[data-key="${A}"]`).click();
  await fbq(page, `.olrow[data-key="${A}"]`).click();
  const re = await until(() => el(page, (b, k) => (b._sel === k && b._dw.state && b._dw.state.mode === 'tune' ? b._insp.key : null), A), 8000).catch(() => null);
  check('0.37.0 selected again, the panel opens on the tab last used on that kind of box', re === A, re);
  await fbq(page, `.olrow[data-key="${A}"]`).click();
  const off = await until(() => el(page, (b) => (!b._dw.state ? { sel: b._sel, pad: [...b._$.outline.querySelectorAll('.olrow')].filter((r) => r.style.paddingBottom).length } : null)), 5000).catch(() => null);
  check('0.37.0 the selected row clicked again lets go, and its panel closes', !!off && off.sel === null && off.pad === 0, off);
  await el(page, (b) => { b._insp.last = {}; });

  // the list is no canvas: the wheel scrolls it, a drag moves nothing
  const v = await el(page, (b) => Object.assign({}, b._view));
  const rc = await el(page, (b) => { const r = b._$.outline.querySelector('.olbody').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(rc.x, rc.y); await page.mouse.wheel(0, 240);
  await page.mouse.down(); await page.mouse.move(rc.x + 90, rc.y + 40, { steps: 4 }); await page.mouse.up();
  const v2 = await el(page, (b) => Object.assign({ drag: !!b._drag }, b._view));
  check('0.37.0 the wheel and a drag over the list leave the board\'s zoom and place alone', v2.k === v.k && v2.x === v.x && v2.y === v.y && !v2.drag, { v, v2 });

  // find, and the order
  await fbq(page, '.outline .olq').fill('TIMER garage');
  const found = await until(() => el(page, (b) => { const rows = [...b._$.outline.querySelectorAll('.olrow')]; return rows.length < 10 ? { keys: rows.map((r) => r.dataset.key), n: b._$.outline.querySelector('.oln').textContent, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.className } : null; }), 5000).catch(() => null);
  check('0.37.0 Find keeps the rows with every word typed (in a name or an entity ID, case aside), says how many of how many, and the field keeps the focus as the rows change',
    !!found && found.keys.length >= 3 && found.keys.every((k) => /timer/.test(k)) && new RegExp('^' + found.keys.length + ' of ' + want + '$').test(found.n) && found.focus === 'olq', found);
  await fbq(page, '.outline .olq').fill('zzz nothing');
  const none = await until(() => el(page, (b) => (b._$.outline.querySelector('.olnone') ? { text: b._$.outline.querySelector('.olnone').textContent, rows: b._$.outline.querySelectorAll('.olrow').length } : null)), 5000).catch(() => null);
  check('0.37.0 nothing found says so, with a way back', !!none && none.rows === 0 && /Nothing in this function matches "zzz nothing"/.test(none.text), none);
  await fbq(page, '.outline [data-act="ol-clear"]').click();
  const cleared = await el(page, (b) => ({ rows: b._$.outline.querySelectorAll('.olrow').length, q: b._$.outline.querySelector('.olq').value, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.className, n: b._$.outline.querySelector('.oln').textContent }));
  check('0.37.0 Clear brings every row back, with the focus in the field', cleared.rows === want && cleared.q === '' && cleared.focus === 'olq' && cleared.n === want + ' pieces', cleared);
  await fbq(page, '.outline .olsort').selectOption('name');
  const byName = await el(page, (b) => ({ heads: b._$.outline.querySelectorAll('.olh').length, names: [...b._$.outline.querySelectorAll('.olname')].map((x) => x.textContent) }));
  check('0.37.0 By name is one list, A to Z, with no headings', byName.heads === 0 && byName.names.length === want && byName.names.join('|') === byName.names.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })).join('|'), byName);
  await fbq(page, '.outline .olsort').selectOption('problems');
  const byProb = await el(page, (b) => [...b._$.outline.querySelectorAll('.olrow')].map((r) => !!r.querySelector('.olprob')));
  check('0.37.0 Problems first puts the pieces with a problem at the top', byProb[0] === true && byProb.lastIndexOf(true) < byProb.indexOf(false), byProb);
  await fbq(page, '.outline .olsort').selectOption('role');

  // the keyboard: one row in the tab order, Up and Down move, Space selects, Enter opens as a box's does
  const keys0 = await el(page, (b) => { const rows = [...b._$.outline.querySelectorAll('.olrow')]; rows[0].focus(); return { tab: rows.filter((r) => r.tabIndex === 0).length, first: rows[0].dataset.key, second: rows[1].dataset.key, last: rows[rows.length - 1].dataset.key }; });
  await page.keyboard.press('ArrowDown');
  const k1 = await el(page, (b) => ({ at: b.shadowRoot.activeElement.dataset.key, tab: [...b._$.outline.querySelectorAll('.olrow')].filter((r) => r.tabIndex === 0).map((r) => r.dataset.key), sel: b._sel }));
  await page.keyboard.press('End');
  const k2 = await el(page, (b) => b.shadowRoot.activeElement.dataset.key);
  await page.keyboard.press('Home');
  const k3 = await el(page, (b) => b.shadowRoot.activeElement.dataset.key);
  check('0.37.0 one row is in the tab order; Down moves to the next (and it is then the one), End and Home to the last and the first; moving selects nothing',
    keys0.tab === 1 && k1.at === keys0.second && k1.tab.join() === keys0.second && k1.sel === null && k2 === keys0.last && k3 === keys0.first, { keys0, k1, k2, k3 });
  await page.keyboard.press(' ');
  const k4 = await until(() => el(page, (b) => (b._dw.state && b._$.drawer.querySelector('.iacts') ? { sel: b._sel, key: b._insp.key, row: !!b.shadowRoot.activeElement && !!b.shadowRoot.activeElement.closest('.olrow') } : null)), 8000).catch(() => null);
  check('0.37.0 Space selects the row in focus: its panel opens, and the focus stays on the row', !!k4 && k4.sel === keys0.first && k4.key === keys0.first && k4.row, k4);
  await page.keyboard.press('Tab');
  const k5 = await el(page, (b) => { const a = b.shadowRoot.activeElement; return { inPanel: !!(a && a.closest('.drawer')), tag: a && a.tagName }; });
  check('0.37.0 ... Tab goes from the row into its panel', k5.inPanel, k5);
  await el(page, (b, k) => b._$.outline.querySelector(`.olrow[data-key="${k}"]`).focus(), A);
  await page.keyboard.press('Enter');
  const k6 = await until(() => el(page, (b) => (b._dw.is('tune') && b._tune.cur && b._tune.cur.mode === 'one' ? { key: b._tune.cur.items[0].key, tab: (b._$.drawer.querySelector('.itabs [aria-selected="true"]') || {}).textContent } : null)), 10000).catch(() => null);
  check('0.37.0 Enter opens the piece as its box\'s does: the board\'s own Edit for an automation (b9; Home Assistant\'s editor is Open in Home Assistant)', !!k6 && k6.key === A && /Edit/.test(k6.tab || ''), k6);
  await el(page, (b) => b._closeDrawer());

  // a double-click opens too; a click beside the rows lets go; a page has no switch
  // (0.37.0rc3: with Overview the tab last used on an automation, so it is the double-click that opens Edit and not
  // the selection opening the panel on the tab it was left on)
  await el(page, (b, k) => { b._select(null); b._closeDrawer(); b._inspAt(k, 'overview'); b._inspState().key = null; }, A);
  await fbq(page, `.olrow[data-key="${A}"]`).dblclick();
  const dbl = await until(() => el(page, (b) => (b._dw.is('tune') && b._tune.cur ? { key: b._tune.cur.items[0].key, sel: b._sel } : null)), 10000).catch(() => null);
  check('0.37.0 a double-click on a row opens it too, and leaves it selected', !!dbl && dbl.key === A && dbl.sel === A, dbl);
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.outline .oln').click();
  check('0.37.0 a click beside the rows lets the selection go', (await el(page, (b) => b._sel)) === null);
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  const onHome = await el(page, (b) => ({ sw: b._$.viewsw.hidden, tools: b._$.tools.hidden }));
  await page.goBack();
  await until(() => el(page, (b) => (!b._page && b._model) || null), 10000);
  const offHome = await el(page, (b) => ({ sw: b._$.viewsw.hidden, ol: b._$.vp.classList.contains('ol'), rows: b._$.outline.querySelectorAll('.olrow').length }));
  check('0.37.0 a page has no Board and List switch (it is the function\'s); back on the function it is there, with the list as it was', onHome.sw && onHome.tools && !offHome.sw && offHome.ol && offHome.rows === want, { onHome, offHome });

  // it follows the states, as the boxes do
  const before = await el(page, (b) => b._$.outline.querySelector('.olrow[data-key="input_boolean.garage_auto_close"] .olsub').textContent);
  await fake.setState('input_boolean.garage_auto_close', before.includes('on') ? 'off' : 'on');
  // (read at the moment the box has it: the row is kept up by the same pass, not by a later redraw)
  const after = await until(() => el(page, (b, was) => { const box = b._els.get('input_boolean.garage_auto_close').querySelector('.sub').textContent; return box !== was ? { box, t: b._$.outline.querySelector('.olrow[data-key="input_boolean.garage_auto_close"] .olsub').textContent } : null; }, before), 8000).catch(() => null);
  check('0.37.0 a state that changes is on its row at once, the same as on its box', !!after && after.t === after.box && after.t !== before, { before, after });
  const pass = await el(page, (b) => {
    const k = 'timer.garage_open', st = b._hass.states[k], was = b._$.outline.querySelector(`.olrow[data-key="${k}"] .olsub`).textContent;
    b._hass = Object.assign({}, b._hass, { states: Object.assign({}, b._hass.states, { [k]: Object.assign({}, st, { state: st.state === 'idle' ? 'active' : 'idle' }) }) });
    b._refreshStates();
    const r = { was, box: b._els.get(k).querySelector('.sub').textContent, row: b._$.outline.querySelector(`.olrow[data-key="${k}"] .olsub`).textContent };
    b._hass = Object.assign({}, b._hass, { states: Object.assign({}, b._hass.states, { [k]: st }) });
    b._refreshStates();
    return r;
  });
  check('0.37.0 ... in the same pass that updates the boxes (not waiting for the board to be drawn again)', pass.row === pass.box && pass.row !== pass.was, pass);
  check('0.37.0 The list: no errors, nothing unknown asked', page.logs.length === 0 && fake.unknown.length === 0, { logs: page.logs, unknown: fake.unknown });

  // a narrow board opens on the list, and has a choice of its own
  await page.setViewportSize({ width: 412, height: 844 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  const n0 = await view();
  check('0.37.0 a narrow board opens on the list until told otherwise (the wide board\'s choice is its own)', n0.ol && !n0.hidden && n0.sw.v === 'list' && n0.rows === want && n0.kept.wide === 'list' && !n0.kept.narrow, n0);
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click();
  const n1 = await view();
  check('0.37.0 Board on a narrow board is kept for narrow boards only', !n1.ol && n1.kept.narrow === 'board' && n1.kept.wide === 'list', n1);
  await page.setViewportSize({ width: 1400, height: 900 });
  await until(() => el(page, (b) => !b._compact || null), 5000);
  const w1 = await view();
  check('0.37.0 ... and wide again, the wide board\'s own choice shows', w1.ol && w1.sw.v === 'list', w1);
  const kept = (await ws(page, { type: 'frontend/get_user_data', key: 'functions_board_ui' }).catch(() => null));
  check('0.37.0 the choices are the person\'s own, kept with their view of the board', await until(async () => { const d = await ws(page, { type: 'frontend/get_user_data', key: 'functions_board_ui' }).catch(() => null); const o = d && d.value && d.value.ui && d.value.ui.outline; return o && o.wide === 'list' && o.narrow === 'board' ? true : null; }, 8000).catch(() => false), kept);
  await ctx.close();
});

test('0.37.0 The timeline: the sandbox\'s log is its rows, colored as before, and the steps of what you did go by its step bar', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._flow && b._flow.at === b._flow.steps.length - 1) || null), 15000);
  const rows = await el(page, (b) => [...b._$.drawer.querySelectorAll('.sbtl .dbrow')].map((r) => { const e = b._sbx.eng.log.find((x) => String(x.id) === r.dataset.id); return { kind: e.kind, ok: e.ok, cls: r.className.replace(/\s+/g, ' ').trim(), tag: r.tagName, n: !!r.querySelector('.rt .fsn') }; }));
  const of = (k) => rows.filter((r) => r.kind === k), has = (r, ...cs) => cs.every((c) => r.cls.split(' ').includes(c));
  check('0.37.0 the sandbox\'s log is drawn as the timeline\'s rows: a change, what set it off, its checks and its actions', rows.length > 4 && rows.every((r) => has(r, 'dbrow')) && of('state').length > 0 && of('trigger').length > 0 && of('call').length > 0, rows.map((r) => r.kind + ' | ' + r.cls));
  check('0.37.0 ... each with its kind from the one model, and the sandbox\'s own kind where it says more (a trigger is a run starting)', of('state').every((r) => has(r, 'k-state')) && of('trigger').every((r) => has(r, 'k-run', 'k-trigger')) && of('call').every((r) => has(r, 'k-call') && !has(r, 'k-did')), rows.map((r) => r.cls));
  check('0.37.0 ... colored as before: a start blue, a check not met red and one met not, a plain change none', of('trigger').every((r) => has(r, 'blue')) && of('cond').every((r) => (r.ok ? !has(r, 'red') : has(r, 'red'))) && of('state').every((r) => !/\b(blue|red|amber|muted)\b/.test(r.cls)), rows.map((r) => r.cls));
  check('0.37.0 ... the steps of what you did numbered in their rows', rows.filter((r) => r.n).length === await el(page, (b) => b._flow.steps.length) && rows.every((r) => r.tag === 'BUTTON'), rows.filter((r) => r.n).length);
  // the step bar is the timeline's
  const bar = () => el(page, (b) => { const f = b._flow, t = b._$.litbar.querySelector('.tlbar'); return { at: f.at, n: f.steps.length, pos: t ? t.querySelector('.tlpos').textContent.replace(/\s+/g, ' ').trim() : null, off: t ? [...t.querySelectorAll('button:disabled')].map((x) => x.dataset.act).join() : null,
    acts: t ? [...t.querySelectorAll('button')].map((x) => x.dataset.act + ':' + x.dataset.tl).join() : null, on: (b._$.drawer.querySelector('.sbtl .dbrow.on') || { dataset: {} }).dataset.id, cur: String(f.steps[f.at].e.id), focus: (b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act) || '' }; });
  const b0 = await bar();
  check('0.37.0 the steps of what you did go by the timeline\'s step bar: first, back, forward, last, at the last step', b0.acts === 'tl-first:flow,tl-back:flow,tl-fwd:flow,tl-last:flow' && b0.n > 2 && new RegExp('^Step ' + b0.n + ' of ' + b0.n).test(b0.pos) && b0.off === 'tl-fwd,tl-last', b0);
  await fbq(page, '.litbar .tlbar [data-act="tl-back"]').click();
  const b1 = await bar();
  check('0.37.0 Step back: one step earlier, its row picked in the log', b1.at === b0.n - 2 && b1.on === b1.cur && b1.off === '' && b1.focus === 'tl-back', b1);
  await fbq(page, '.litbar .tlbar [data-act="tl-first"]').click();
  const b2 = await bar();
  check('0.37.0 First step: the first, where there is no stepping back, the focus on the way forward', b2.at === 0 && /^Step 1 of /.test(b2.pos) && b2.off === 'tl-first,tl-back' && b2.focus === 'tl-fwd' && b2.on === b2.cur, b2);
  await fbq(page, '.litbar .tlbar [data-act="tl-fwd"]').click();
  const b3 = await bar();
  check('0.37.0 Step forward: the second', b3.at === 1 && /^Step 2 of /.test(b3.pos), b3);
  await fbq(page, '.litbar .tlbar [data-act="tl-last"]').click();
  const b4 = await bar();
  check('0.37.0 Last step: the last again', b4.at === b4.n - 1 && b4.off === 'tl-fwd,tl-last' && b4.focus === 'tl-back', b4);
  check('0.37.0 The sandbox on the timeline: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 History: the lenses, one list newest first, its Runs with the earlier stored runs, narrowed to a piece, paused, and stepped back along what led to a row', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const ids = await el(page, (b) => Object.fromEntries(['automation.garage_left_open', 'automation.garage_start_open_timer', 'automation.garage_closed_stop_timer'].map((k) => [k, b._hass.states[k].attributes.id])));
  const at = (min) => new Date(Date.now() - min * 60000).toISOString();
  const run = (eid, min, o) => Object.assign({ domain: 'automation', item_id: ids[eid], run_id: 'r' + min, state: 'stopped', script_execution: 'finished', timestamp: { start: at(min), finish: at(min) }, trigger: 'state of cover.garage_door' }, o);
  fake.traces = [run('automation.garage_start_open_timer', 50, {}), run('automation.garage_left_open', 40, { script_execution: 'error', error: 'Door not reachable' }), run('automation.garage_left_open', 30, { script_execution: 'failed_conditions' }),
    run('automation.garage_closed_stop_timer', 20, { script_execution: 'timeout' }), run('automation.garage_start_open_timer', 10, { state: 'running', script_execution: null })];
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  // the lenses
  const lens = () => el(page, (b) => ({ words: [...b._$.tools.querySelectorAll('.lens:not([hidden])')].map((x) => x.textContent.trim()).join(), on: [...b._$.tools.querySelectorAll('.lens[aria-pressed="true"]')].map((x) => x.dataset.v).join(), old: b._$.tools.querySelectorAll('[data-act="runs"],[data-act="debug"],[data-act="sandbox"],[data-act="versions"]').length, tune: b._$.tools.querySelectorAll('[data-act="fn-tune"]').length, mode: b._dw.state ? b._dw.state.mode : null }));
  const l0 = await lens();
  check('0.37.0 the toolbar has the lenses Now, History, Sandbox and Versions where Runs, Debug, Sandbox and Versions were; Tune stays a button; Now is the one showing', l0.words === 'Now,History,Sandbox,Versions' && l0.on === 'now' && l0.old === 0 && l0.tune === 1 && l0.mode === null, l0);
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'debug' && b._dbg && b._dbg.byId.has('run:r50')) || null), 10000);
  const l1 = await lens();
  const head = await el(page, (b) => ({ title: b._$.drawer.querySelector('.dtitle').textContent, live: b._$.drawer.querySelector('.rec .rect').textContent, on: b._$.drawer.querySelector('.rec').classList.contains('on'), pause: b._$.drawer.querySelector('.dpause button').getAttribute('aria-label') }));
  check('0.37.0 History opens in the drawer and is the lens showing', l1.on === 'history' && l1.mode === 'debug' && /^History · Garage/.test(head.title), { l1, head });
  check('0.37.0 ... following live, with a Pause', head.live === 'Following live' && head.on && /^Pause/.test(head.pause), head);
  // one list, newest first; the stored runs from before its reach only among the runs
  const list = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.dtl .dbrow')].map((x) => ({ id: x.dataset.id || (x.classList.contains('dbold') ? 'OLD' : 'note'), cls: x.className, key: x.dataset.key, t: x.querySelector('.rt').textContent, main: (x.querySelector('.dm b') || x.querySelector('.dm')).textContent, sub: (x.querySelector('.dm span') || {}).textContent || '' })));
  const tabN = () => el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.dflt [role="tab"]')].map((x) => [x.dataset.v, +x.querySelector('.fbn').textContent])));
  const all = await list(), n0 = await tabN();
  check('0.37.0 All shows what its reach holds (the last 15 minutes): the run from ten minutes ago, none of the earlier ones', all.filter((r) => /^run:/.test(r.id)).map((r) => r.id).join() === 'run:r10' && n0.all === 1 && n0.run === 5, { all: all.map((r) => r.id), n0 });
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="run"]').click();
  const runs = await list();
  check('0.37.0 Runs lists every stored run, newest first, the earlier ones Home Assistant still keeps under a line saying so', runs.map((r) => r.id).join() === 'run:r10,OLD,run:r20,run:r30,run:r40,run:r50' && /Earlier runs Home Assistant still keeps, from before the last 15 min/.test(runs[1].main), runs.map((r) => r.id + ' ' + r.main));
  const R = Object.fromEntries(runs.map((r) => [r.id, r]));
  check('0.37.0 a row says what ran and how it ended, then what started it', R['run:r50'].main === 'Garage: start open timer · finished' && /Garage: left open · error: Door not reachable/.test(R['run:r40'].main) && /conditions not met/i.test(R['run:r30'].main + R['run:r30'].sub) && /timed out/.test(R['run:r20'].main) && /running/.test(R['run:r10'].main)
    && /state of cover\.garage_door/.test(R['run:r50'].sub) && runs.filter((r) => r.id !== 'OLD').every((r) => /\bk-run\b/.test(r.cls) && r.t), runs.map((r) => [r.main, r.sub]));
  check('0.37.0 its tone is how it ended: still going, timed out, an error, finished', /\bblue\b/.test(R['run:r10'].cls) && /\bamber\b/.test(R['run:r20'].cls) && /\bred\b/.test(R['run:r40'].cls) && !/\b(red|blue|amber|muted)\b/.test(R['run:r50'].cls), runs.map((r) => r.cls));
  await fbq(page, '.drawer .dtl .dbrow[data-id="run:r50"]').click();
  const lit = await until(() => el(page, (b) => (b._lit && !b._$.litbar.hidden ? { keys: [...b._lit.keys], on: [...b._$.drawer.querySelectorAll('.dtl .dbrow.on')].map((x) => x.dataset.id), step: b._$.drawer.querySelector('.dstep').hidden ? null : b._$.drawer.querySelector('.dstep .tlpos').textContent.trim(), why: b._$.drawer.querySelectorAll('.dstep [data-act="dbg-why"]').length } : null)), 10000).catch(() => null);
  check('0.37.0 a click on a run lights it on the board and marks its row; the step bar and Why? come with it', !!lit && lit.keys.includes('automation.garage_start_open_timer') && lit.on.join() === 'run:r50' && /^Step 1 of 1/.test(lit.step) && lit.why === 1, lit);
  // a box's Runs: History narrowed to that piece
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="all"]').click();
  // (phase 4: a lens that's on keeps the panel, so the box's own History is asked from the board as it is)
  await el(page, (b) => { b._closeDrawer(); b._select('automation.garage_left_open'); });
  await barAct(page, 'runs-item');
  await until(() => el(page, (b) => (b._dbg && b._dbg.only === 'automation.garage_left_open' && !b._$.drawer.querySelector('.donly').hidden && b._$.drawer.querySelectorAll('.dbrow, .run').length > 0) || null), 10000).catch(() => null);
  const one = await list(), only = await el(page, (b) => ({ text: b._$.drawer.querySelector('.donly').textContent, hidden: b._$.drawer.querySelector('.donly').hidden, tab: b._dbgFlt }));
  check('0.37.0 a box\'s Runs is History narrowed to that piece, on its runs', one.filter((r) => /^run:/.test(r.id)).map((r) => r.id).join() === 'run:r30,run:r40' && one.filter((r) => r.key).every((r) => r.key === 'automation.garage_left_open') && !only.hidden && /Only Garage: left open/.test(only.text) && only.tab === 'run', { one: one.map((r) => r.id), only });
  // another box selected while a box's History shows: History moves to it in place (it isn't closed and opened again)
  const notes0 = (await list()).filter((r) => r.id === 'note').length;
  await el(page, (b) => { b._select('automation.garage_start_open_timer'); b._inspShow(); });
  await until(() => el(page, (b) => (b._dbg && b._dbg.only === 'automation.garage_start_open_timer') || null), 8000);
  const moved = await list();
  check('0.37.0 ... another box selected, its History takes the place of the first in the same list, still following', moved.filter((r) => r.id === 'note').length === notes0 && moved.filter((r) => /^run:/.test(r.id)).map((r) => r.id).join() === 'run:r10,run:r50' && await el(page, (b) => b._dbg.rec), moved.map((r) => r.id));
  await fbq(page, '.drawer .donly [data-act="dbg-all"]').click();
  const back = await list();
  check('0.37.0 ... Show the whole function is everything again', back.filter((r) => /^run:/.test(r.id)).length === 5 && await el(page, (b) => b._$.drawer.querySelector('.donly').hidden && !b._dbg.only), back.map((r) => r.id));
  // rows of every kind, newest first
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="all"]').click();
  const dbg = await el(page, (b, id) => {
    const t = Date.now(), rn = (x) => ({ domain: 'automation', item_id: id, run_id: x });
    b._dbgAdd({ id: 'st:fb37', kind: 'state', t: t - 5000, key: 'cover.garage_door', state: 'open', by: { kind: 'user', text: 'Someone' } });
    b._dbgAdd({ id: 'run:fb37a', kind: 'run', t: t - 4000, key: 'automation.garage_start_open_timer', src: 'state of cover.garage_door', state: 'stopped', exec: 'finished', run: rn('fb37a') });
    b._dbgAdd({ id: 'run:fb37b', kind: 'run', t: t - 3000, key: 'automation.garage_left_open', state: 'stopped', exec: 'error', err: 'Door not reachable', run: rn('fb37b') });
    b._dbgAdd({ id: 'run:fb37c', kind: 'run', t: t - 2500, key: 'automation.garage_left_open', nt: true, run: rn('fb37c') });
    b._dbgAdd({ id: 'log:fb37', kind: 'log', t: t - 2000, key: 'cover.garage_door', text: 'Garage Door was opened' });
    b._dbgAdd({ id: 'call:fb37', kind: 'call', t: t - 1000, svc: 'cover.close_cover', ents: ['cover.garage_door'] });
    b._renderDbg();
    const rows = [...b._$.drawer.querySelectorAll('.dtl .dbrow')], of = (i) => { const x = rows.find((r) => r.dataset.id === i); return x ? { tag: x.tagName, cls: x.className, act: x.dataset.act, key: x.dataset.key, icon: x.querySelector('ha-icon').getAttribute('icon'), main: x.querySelector('.dm b').textContent, sub: (x.querySelector('.dm span') || {}).textContent || '', t: x.querySelector('.rt').textContent } : null; };
    return { st: of('st:fb37'), ok: of('run:fb37a'), err: of('run:fb37b'), nt: of('run:fb37c'), log: of('log:fb37'), call: of('call:fb37'), order: rows.map((r) => r.dataset.id).filter((x) => /fb37|r10/.test(x || '')).join() };
  }, ids['automation.garage_start_open_timer']);
  check('0.37.0 History\'s rows are the timeline\'s: a change, a run, a logbook line (a change, still marked as the logbook\'s) and a call, each picked by its own id',
    dbg.st && /\bk-state\b/.test(dbg.st.cls) && dbg.st.act === 'dbg-pick' && dbg.st.key === 'cover.garage_door' && /Garage Door → /.test(dbg.st.main) && /Someone/.test(dbg.st.sub) && !!dbg.st.t
    && /\bk-run\b/.test(dbg.ok.cls) && /Garage: start open timer · finished/.test(dbg.ok.main) && /\bk-state\b/.test(dbg.log.cls) && /\bk-log\b/.test(dbg.log.cls) && /\bk-call\b/.test(dbg.call.cls) && /cover.close_cover → Garage Door/.test(dbg.call.main), dbg);
  check('0.37.0 ... a run\'s tone: an error red, one that didn\'t fire grayed, one that finished plain', /\bred\b/.test(dbg.err.cls) && /\bmuted\b/.test(dbg.nt.cls) && !/\b(red|muted|blue|amber)\b/.test(dbg.ok.cls) && !/\b(red|muted|blue|amber)\b/.test(dbg.st.cls), [dbg.err.cls, dbg.nt.cls, dbg.ok.cls]);
  check('0.37.0 ... newest first', dbg.order === 'call:fb37,log:fb37,run:fb37c,run:fb37b,run:fb37a,st:fb37,run:r10', dbg.order);
  // a row picked, and a step back along what led to it
  const stepAt = () => el(page, (b) => { const s = b._$.drawer.querySelector('.dstep'); return { sel: b._dbgSel, chain: b._dbg.chain && b._dbg.chain.join(), pos: s.hidden ? null : s.querySelector('.tlpos').textContent.replace(/\s+/g, ' ').trim(), off: [...s.querySelectorAll('.tlbar button:disabled')].map((x) => x.dataset.act).join(), on: [...b._$.drawer.querySelectorAll('.dtl .dbrow.on')].map((x) => x.dataset.id).join(), lit: b._lit ? [...b._lit.keys].sort().join() : '', now: b._lit ? b._lit.now : '', focus: (b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act) || '' }; });
  await fbq(page, '.drawer .dtl .dbrow[data-id="run:fb37a"]').click();
  await until(() => el(page, (b) => (b._lit && b._lit.keys.has('automation.garage_start_open_timer')) || null), 8000).catch(() => null);
  const s0 = await stepAt();
  check('0.37.0 a row picked: what led to it is its chain (the door\'s change, then the run), and it is the last step of it', s0.sel === 'run:fb37a' && s0.chain === 'st:fb37,run:fb37a' && /^Step 2 of 2: Garage: start open timer · finished/.test(s0.pos) && s0.off === 'tl-fwd,tl-last' && s0.on === 'run:fb37a', s0);
  await fbq(page, '.drawer .dstep [data-act="tl-back"]').click();
  const s1 = await stepAt();
  check('0.37.0 Step back goes to what led to it, on the same list: the door\'s change, its row picked, that moment lit at once', s1.sel === 'st:fb37' && /^Step 1 of 2: Garage Door → /.test(s1.pos) && s1.on === 'st:fb37' && s1.lit === 'cover.garage_door' && s1.now === 'cover.garage_door' && s1.off === 'tl-first,tl-back' && s1.focus === 'tl-fwd', s1);
  check('0.37.0 ... the chain stays the one of the row first picked, so there is a way forward again', s1.chain === 'st:fb37,run:fb37a', s1);
  await fbq(page, '.drawer .dstep [data-act="tl-fwd"]').click();
  await until(() => el(page, (b) => (b._dbgSel === 'run:fb37a' && b._lit && b._lit.keys.has('automation.garage_start_open_timer')) || null), 8000).catch(() => null);
  const s2 = await stepAt();
  check('0.37.0 Step forward comes back to the run, the door and the run lit', s2.sel === 'run:fb37a' && ['automation.garage_start_open_timer', 'cover.garage_door'].every((k) => s2.lit.split(',').includes(k)), s2);
  await fbq(page, '.litbar [data-act="lit-clear"]').click();
  check('0.37.0 Clear lets go of the row and its step bar', await el(page, (b) => !b._dbgSel && !b._dbg.chain && b._$.drawer.querySelector('.dstep').hidden && !b._lit));
  // Pause, and following again
  await fbq(page, '.drawer .dpause [data-act="dbg-pause"]').click();
  const p1 = await el(page, (b) => { const n0 = b._dbg.entries.length; b._dbgNote({ kind: 'test', t: Date.now(), text: 'while paused' }); return { rec: b._dbg.rec, live: b._$.drawer.querySelector('.rec .rect').textContent, on: b._$.drawer.querySelector('.rec').classList.contains('on'), btn: b._$.drawer.querySelector('.dpause button').getAttribute('aria-label'), added: b._dbg.entries.length - n0, note: b._dbg.entries[b._dbg.entries.length - 1].text }; });
  check('0.37.0 Pause: nothing is added while it is paused, and it says so', !p1.rec && p1.live === 'Paused' && !p1.on && /^Follow live again/.test(p1.btn) && p1.added === 0 && p1.note === 'Paused', p1);
  await el(page, (b) => b._dbgResume());
  check('0.37.0 ... and a pause is the person\'s: coming back to the page doesn\'t end it', await el(page, (b) => !b._dbg.rec && b._dbg.paused));
  await fbq(page, '.drawer .dpause [data-act="dbg-pause"]').click();
  await until(() => el(page, (b) => b._dbg.rec || null), 5000).catch(() => null);
  const p2 = await el(page, (b) => { const n0 = b._dbg.entries.length; b._dbgNote({ kind: 'test', t: Date.now(), text: 'following' }); b._renderDbg(); return { rec: b._dbg.rec, live: b._$.drawer.querySelector('.rec .rect').textContent, added: b._dbg.entries.length - n0, again: b._dbg.entries.some((e) => e.kind === 'note' && e.text === 'Following again') }; });
  check('0.37.0 Follow live again: it adds what happens again, and says where it took up', p2.rec && p2.live === 'Following live' && p2.added === 1 && p2.again, p2);
  // Why? from a row, and back to History as it was
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="state"]').click();
  await fbq(page, '.drawer .dtl .dbrow[data-id="st:fb37"]').click();
  await fbq(page, '.drawer .dstep [data-act="dbg-why"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'cause' && b._cz && b._cz.list) || null), 8000);
  const w = await el(page, (b) => ({ key: b._cz.key, back: b._$.drawer.querySelectorAll('.dhead [data-act="cause-back"]').length, lens: [...b._$.tools.querySelectorAll('.lens[aria-pressed="true"]')].map((x) => x.dataset.v).join() }));
  check('0.37.0 Why? asked of a row opens Why? for that piece, still under the History lens, with a way back', w.key === 'cover.garage_door' && w.back === 1 && w.lens === 'history', w);
  await fbq(page, '.drawer .dhead [data-act="cause-back"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'debug') || null), 8000);
  // (its rows are drawn once it has caught up: under jitter that is a moment after the lens is back)
  const asLeft = () => el(page, (b) => ({ tab: b._dbgFlt, only: b._dbg.only || null, kept: b._dbg.byId.has('st:fb37'), row: !!b._$.drawer.querySelector('.dtl .dbrow[data-id="st:fb37"]') }));
  await until(async () => { const x = await asLeft(); return (x.kept && x.row) || null; }, 6000).catch(() => null);
  const left = await asLeft();
  check('0.37.0 ... and back is History as it was left: the same tab, the same rows', left.tab === 'state' && !left.only && left.kept && left.row, left);
  // the lens showing pressed again, or Now, is the board as it is
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  const l2 = await lens();
  check('0.37.0 the lens showing, pressed again, goes back to Now', l2.on === 'now' && l2.mode === null, l2);
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'versions') || null), 8000);
  const l3 = await lens();
  await fbq(page, '.tools [data-act="lens"][data-v="now"]').click();
  const l4 = await lens();
  check('0.37.0 Versions is a lens too, and Now closes it', l3.on === 'versions' && l4.on === 'now' && l4.mode === null, { l3, l4 });
  check('0.37.0 History: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Test buttons belong to the sandbox: under its lens they act there at once; anywhere else they ask first, Try in the sandbox or Run for real', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  const key = await el(page, (b) => { b._keepTest({ kind: 'state', target: 'cover.garage_door', state: 'open' }); return [...b._model.nodes.keys()].find((k) => k.startsWith('tool:')); });
  const tid = key.slice(5);
  const real = () => fake.calls.filter((c) => c.kind === 'api' && c.method === 'POST' && /^states\/cover\.garage_door/.test(c.path)).length;
  const press = () => el(page, (b, id) => { b._toolRun(id); }, tid);
  const dlgOf = () => el(page, (b) => { const m = b._$.modal; if (m.hidden || !m.querySelector('.dlg')) return null; return { title: m.querySelector('#fbdlgtitle').textContent, text: m.textContent.replace(/\s+/g, ' '), primary: [...m.querySelectorAll('.fbb-primary')].map((x) => x.dataset.act + ':' + x.textContent.trim()).join(), acts: [...m.querySelectorAll('footer [data-act]')].map((x) => x.dataset.act + (x.disabled ? ':off' : '')).join(), warn: m.querySelectorAll('.warnbox').length, ok: m.querySelectorAll('.okbox').length }; });
  // on the board as it is: the button asks first
  await fbq(page, `.node[data-key="${key}"] [data-act="tool-run"]`).click();
  const d1 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 a test button pressed outside the sandbox asks first: what it would do, Try in the sandbox as the main button, Run for real beside it, and what each means', !!d1 && /Try it, or run it for real/.test(d1.title) && /Garage Door/.test(d1.text) && d1.primary === 'test-sbx:Try in the sandbox' && d1.acts === 'test-confirm,modal-cancel,test-sbx' && d1.warn === 1 && d1.ok === 1, d1);
  check('0.37.0 ... and nothing has been done yet', real() === 0 && await el(page, (b) => !b._sbxOn()));
  // Try in the sandbox
  await fbq(page, '.modal [data-act="test-sbx"]').click();
  const sb = await until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy && b._sbx.eng.log.some((e) => e.kind === 'state' && e.key === 'cover.garage_door' && e.to === 'open') ? { lens: b._lensOf(), door: b._sbx.eng.get('cover.garage_door').state, home: b._hass.states['cover.garage_door'].state, modal: b._$.modal.hidden } : null)), 15000).catch(() => null);
  check('0.37.0 Try in the sandbox opens the Sandbox lens, without its opening dialog, and does it there: the door opens in the sandbox only', !!sb && sb.lens === 'sandbox' && sb.door === 'open' && sb.home !== 'open' && sb.modal && real() === 0, sb);
  // under the Sandbox lens: at once, no question
  const n0 = await el(page, (b) => b._sbx.eng.log.length);
  await press();
  const again = await until(() => el(page, (b, n) => (!b._sbx.busy && b._sbx.eng.log.length > n ? { modal: b._$.modal.hidden } : null), n0), 8000).catch(() => null);
  check('0.37.0 under the Sandbox lens the button acts on the sandbox at once, with no question, and nothing is sent', !!again && again.modal && real() === 0, again);
  // the dialog that writes a test says the same: with the sandbox open there is one way to run it
  await el(page, (b) => b._testDialog('cover.garage_door'));
  const c1 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 Test… with the sandbox open: its one button tries it there, and says nothing is sent', !!c1 && c1.primary === 'test-run:Try in the sandbox' && !/test-run-sbx/.test(c1.acts) && c1.ok === 1 && c1.warn === 0, c1);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._testDialog('cover.garage_door'));
  const c2 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 Test… on the board as it is: Try in the sandbox is the main button, Run for real the other, with what it means', !!c2 && c2.primary === 'test-run-sbx:Try in the sandbox' && /(^|,)test-run(,|$)/.test(c2.acts) && c2.warn === 1 && /Run for real/.test(c2.text), c2);
  await fbq(page, '.modal [data-act="test-run-sbx"]').click();
  const sb2 = await until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy && b._sbx.eng.log.some((e) => e.key === 'cover.garage_door') ? true : null)), 15000).catch(() => null);
  check('0.37.0 ... and its Try in the sandbox opens the sandbox and runs it there (the door as it is, set again: the sandbox says so)', !!sb2 && real() === 0);
  await el(page, (b) => b._closeDrawer());
  // Organize only: no running for real, and the dialog says why; the sandbox is still there
  await setMode(page, 'organise');
  check('0.37.0 in Organize only the button on a test box is still on (it can be tried)', await el(page, (b, k) => { b._select(k); b._inspShow(); const x = b._$.drawer.querySelector('.iacts [data-act="tool-run"]'); return !!x && !x.disabled; }, key));
  await press();
  const d2 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 in Organize only, Run for real is off and says why; Try in the sandbox is on', !!d2 && d2.acts === 'test-confirm:off,modal-cancel,test-sbx' && /Tests need Full manager/.test(d2.text), d2);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // Run for real, in Full manager: done, and asked again the next time
  await setMode(page, 'full');
  await press();
  await until(dlgOf, 5000);
  await fbq(page, '.modal [data-act="test-confirm"]').click();
  const sent = await until(async () => { if (real() !== 1) return null; const x = await el(page, (b) => ({ home: b._hass.states['cover.garage_door'].state, toast: b._$.toast.textContent, modal: b._$.modal.hidden, sbx: b._sbxOn() })); return /Test sent/.test(x.toast) ? x : null; }, 8000).catch(() => null);
  check('0.37.0 Run for real does it in Home Assistant, and says so', !!sent && sent.modal && !sent.sbx && /Test sent/.test(sent.toast), sent);
  await press();
  const d3 = await until(dlgOf, 5000).catch(() => null);
  check('0.37.0 ... and the next press asks again: running for real is never one click', !!d3 && d3.primary === 'test-sbx:Try in the sandbox' && real() === 1, d3);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  check('0.37.0 Test buttons: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 The panel: a box\'s Tune, History and Uses are tabs of that box, with Overview saying what it does in words', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  const K = 'automation.garage_left_open';
  const id = await el(page, (b, k) => b._hass.states[k].attributes.id, K);
  fake.traces = [{ domain: 'automation', item_id: id, run_id: 'ov1', state: 'stopped', script_execution: 'finished', timestamp: { start: new Date(Date.now() - 3600000).toISOString() }, trigger: 'event timer.finished' }];
  await el(page, (b) => b._loadRuns());
  const tabsOf = () => el(page, (b) => { const t = b._$.drawer.querySelector('.itabs'); return { mode: b._dw.state ? b._dw.state.mode : null, tabs: t ? [...t.querySelectorAll('[role="tab"]')].map((x) => x.dataset.v).join() : null, on: t ? [...t.querySelectorAll('[role="tab"][aria-selected="true"]')].map((x) => x.dataset.v).join() : null, title: (b._$.drawer.querySelector('.dtitle') || {}).textContent, lens: b._lensOf(), key: b._insp && b._insp.key }; });
  // Tune from the box's bar: the panel has the box's tabs, on Tune
  await el(page, (b, k) => b._select(k), K);
  await barAct(page, 'tune');
  await fbq(page, '.drawer .tune .tlines').first().waitFor({ timeout: 8000 });
  const t1 = await tabsOf();
  check('0.37.0 Tune on a box opens in the panel with that box\'s tabs, on Tune: Overview, Tune, History, Uses', t1.mode === 'tune' && t1.tabs === 'overview,tune,history,uses' && t1.on === 'tune' && t1.key === K, t1);
  // Overview
  await fbq(page, '.drawer .itabs [data-act="insp-tab"][data-v="overview"]').click();
  await until(() => el(page, (b) => (b._dw.is('overview') && b._insp.ov && b._insp.ov.cfg) || null), 8000);
  const t2 = await tabsOf();
  const ov = await el(page, (b) => { const d = b._$.drawer, kv = Object.fromEntries([...d.querySelectorAll('.ovkv dt')].map((x) => [x.textContent, x.nextElementSibling.textContent.replace(/\s+/g, ' ').trim()])); return { kv, trace: [...d.querySelectorAll('.ovkv [data-act="cause-trace"]')].map((x) => x.dataset.rid).join(), inputs: d.querySelectorAll('.ovw input, .ovw select, .ovw textarea').length }; });
  check('0.37.0 Overview is a tab of the same box, titled with its name', t2.mode === 'overview' && t2.on === 'overview' && t2.tabs === 'overview,tune,history,uses' && t2.title === 'Garage: left open' && t2.key === K, t2);
  check('0.37.0 Overview says what it does in words: what starts it, what it checks, what it then does', /timer\.finished/.test(ov.kv['Starts when'] || '') && /Garage Door/.test(ov.kv['Checks'] || '') && !!ov.kv['Then'] && !!ov.kv['Now'], ov.kv);
  check('0.37.0 ... its last run, with its trace a click away, and what it is wired to on this board', /^Finished · /.test(ov.kv['Last run'] || '') && ov.trace === 'ov1' && /Triggered by/.test(ov.kv['Wired'] || ''), ov);
  check('0.37.0 ... and it is read only', ov.inputs === 0);
  // History: the History list narrowed to the box; the lens stays on Now
  await fbq(page, '.drawer .itabs [data-act="insp-tab"][data-v="history"]').click();
  await until(() => el(page, (b, k) => (b._dw.is('debug') && b._dbg && b._dbg.only === k && b._$.drawer.querySelector('.itabs')) || null, K), 8000);
  const t3 = await tabsOf(), h = await el(page, (b) => ({ flt: b._dbgFlt, only: b._dbg.only }));
  check('0.37.0 History is that box\'s History: the list narrowed to it, on its runs, titled with its name', t3.mode === 'debug' && t3.on === 'history' && h.only === K && h.flt === 'run' && t3.title === 'Garage: left open', { t3, h });
  check('0.37.0 ... and the toolbar\'s lens stays on Now: the History lens is the whole function\'s', t3.lens === 'now' && await el(page, (b) => [...b._$.tools.querySelectorAll('.lens[aria-pressed="true"]')].map((x) => x.dataset.v).join() === 'now'), t3);
  await fbq(page, '.drawer .donly [data-act="dbg-all"]').click();
  const t3b = await tabsOf();
  check('0.37.0 ... Show the whole function is the History lens: the box\'s tabs go, the title is the function\'s', t3b.tabs === null && /^History · Garage/.test(t3b.title) && t3b.lens === 'history', t3b);
  await el(page, (b, k) => b._openDebug({ key: k, tab: 'run' }), K);
  await until(() => el(page, (b) => (b._$.drawer.querySelector('.itabs [data-v="uses"]')) || null), 8000);
  // Uses
  await fbq(page, '.drawer .itabs [data-act="insp-tab"][data-v="uses"]').click();
  await until(() => el(page, (b) => (b._dw.is('impact') && b._$.drawer.querySelector('.itabs')) || null), 8000);
  const t4 = await tabsOf();
  check('0.37.0 Uses is Where used, for the same box', t4.mode === 'impact' && t4.on === 'uses' && t4.tabs === 'overview,tune,history,uses' && t4.key === K, t4);
  // the History lens from there is the whole function again, with no tabs
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dw.is('debug') && b._dbg && !b._dbg.only) || null), 8000);
  const t5 = await tabsOf();
  check('0.37.0 the History lens is the whole function: no box\'s tabs, its own title', t5.lens === 'history' && t5.tabs === null && /^History · Garage/.test(t5.title), t5);
  await el(page, (b) => b._closeDrawer());
  // a box with fewer tabs: an entity has no Tune unless it can be tuned; an event has its Overview only (no row of tabs)
  await el(page, (b) => b._openImpact('cover.garage_door'));
  await until(() => el(page, (b) => (b._dw.is('impact') && b._$.drawer.querySelector('.itabs')) || null), 8000);
  const t6 = await tabsOf();
  check('0.37.0 a box has the tabs that fit it: the door can\'t be tuned, so it has no Tune', t6.tabs === 'overview,history,uses' && t6.on === 'uses', t6);
  await fbq(page, '.drawer .itabs [data-act="insp-tab"][data-v="overview"]').click();
  await until(() => el(page, (b) => b._dw.is('overview') || null), 8000);
  const ov2 = await el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.ovkv dt')].map((x) => [x.textContent, x.nextElementSibling.textContent.replace(/\s+/g, ' ').trim()])));
  check('0.37.0 an entity\'s Overview: what it is now and what it is wired to, no steps', !!ov2['Now'] && /Outside/.test(ov2['Now']) && !!ov2['Wired'] && !('Then' in ov2) && !('Starts when' in ov2), ov2);
  await el(page, (b) => b._openOverview('event:timer.finished'));
  const t7 = await tabsOf();
  check('0.37.0 an event has its Overview only, so no row of tabs', t7.mode === 'overview' && t7.tabs === null && t7.title === 'timer.finished', t7);
  // the tab last used is kept by kind of box
  check('0.37.0 the tab last used is kept by kind of box', await el(page, (b) => b._insp.last.logic === 'uses' && b._insp.last.entity === 'overview' && b._insp.last.other === 'overview'), await el(page, (b) => b._insp.last));
  check('0.37.0 The panel: no errors, nothing unknown asked', page.logs.length === 0 && fake.unknown.length === 0, { logs: page.logs, unknown: fake.unknown });
  await ctx.close();
});

test('0.37.0 The panel follows the selection: a box clicked opens its panel, the selection let go closes it, and a lens, the editor and unsaved Tune keep theirs', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  const K = 'automation.garage_left_open', D = 'cover.garage_door';
  const at = () => el(page, (b) => ({ mode: b._dw.state ? b._dw.state.mode : null, key: b._insp ? b._insp.key : null, sel: b._sel, acts: [...b._$.drawer.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join(), float: !!b.shadowRoot.querySelector('.nodebar'),
    inPanel: !!(b.shadowRoot.activeElement && b.shadowRoot.activeElement.closest('.drawer')), focus: (b.shadowRoot.activeElement && (b.shadowRoot.activeElement.dataset.key || b.shadowRoot.activeElement.dataset.act)) || '' }));
  const shown = (k) => until(() => el(page, (b, key) => (b._dw.state && b._inspBox() && b._insp.key === key && b._$.drawer.querySelector('.ibar .iacts') ? true : null), k), 8000).catch(() => null);
  // a click on a box
  await fbq(page, `.nodes .node[data-key="${K}"]`).click();
  await shown(K);
  const a1 = await at();
  check('0.37.0 a box clicked on the board opens its panel: Overview, its actions at the top, and no bar on the box', a1.mode === 'overview' && a1.key === K && a1.sel === K && /^open,/.test(a1.acts) && /node-more$/.test(a1.acts) && !a1.float, a1);
  check('0.37.0 ... and the focus stays on the board', !a1.inPanel, a1);
  const w1 = await el(page, (b) => { const n = b._els.get(b._sel).getBoundingClientRect(), d = b._$.drawer.getBoundingClientRect(), vp = b._$.vp.getBoundingClientRect(); return { dw: Math.round(d.width), vp: Math.round(vp.width), seen: n.right <= d.left + 1 && n.left >= vp.left - 1 }; });
  check('0.37.0 ... the panel is narrow (the board keeps most of its room), and the box picked stays in sight beside it', w1.dw <= 480 && w1.dw < w1.vp / 2 && w1.seen, w1);
  // another box: the panel moves to it
  await el(page, (b, ks) => b._frameKeys(ks), [K, D]);
  await fbq(page, `.nodes .node[data-key="${D}"]`).click();
  await shown(D);
  const a2 = await at();
  check('0.37.0 another box clicked: the panel is that box\'s', a2.key === D && a2.sel === D && a2.mode === 'overview', a2);
  // the selection moved without the panel following (something else selected it): the actions aren't shown for the wrong box
  await el(page, (b, k) => b._select(k), K);
  const a3 = await at();
  check('0.37.0 the panel\'s actions are the selected box\'s: a panel still on another box shows none', a3.key === D && a3.sel === K && a3.acts === '', a3);
  await el(page, (b) => b._inspShow());
  await shown(K);
  // the keyboard: Tab from the selected box goes to its actions; an arrow key moves the selection and the panel follows
  await el(page, (b, k) => { b._rove(k); b._els.get(k).focus(); }, K);
  await page.keyboard.press('Tab');
  const t1 = await at();
  check('0.37.0 Tab from the selected box goes to its actions in the panel', t1.inPanel && t1.focus === 'open', t1);
  await el(page, (b, k) => b._els.get(k).focus(), K);
  await page.keyboard.press('ArrowLeft');
  const to = await el(page, (b) => b._sel);
  await shown(to);
  const t2 = await at();
  check('0.37.0 an arrow key moves the selection, the panel follows it, and the focus stays on the boxes', !!to && to !== K && t2.key === to && !t2.inPanel && t2.focus === to, { to, t2 });
  // the selection let go
  await el(page, (b) => b._select(null));
  await until(() => el(page, (b) => !b._dw.state || null), 5000).catch(() => null);
  const c1 = await at();
  check('0.37.0 the selection let go closes its panel', c1.mode === null && c1.sel === null, c1);
  await el(page, (b) => b._openProblems());
  await el(page, (b) => { b._select(null); b._inspShow(); });
  const c2 = await at();
  check('0.37.0 ... but not the function\'s own (Problems stays)', c2.mode === 'problems', c2);
  // a box's Tune opened some other way, for a box that isn't the one selected (back from the sandbox, say): a
  // selection changing behind it neither closes nor moves it
  await el(page, (b) => { b._closeDrawer(); b._select(null); });
  await el(page, (b, k) => b._select(k), D);
  await page.waitForTimeout(300);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  await el(page, (b) => b._select(null));
  await page.waitForTimeout(400);
  const o1 = await at();
  check('0.37.0 a box\'s Tune opened for a box that isn\'t the selection stays when the selection changes behind it', o1.mode === 'tune' && o1.key === K && o1.sel === null, o1);
  // ... nor one opened a moment after a click on the board's empty space (the wait for the selection to settle goes
  // by what was open when it changed, not by what has opened since)
  await el(page, (b) => { b._closeDrawer(); });
  await el(page, (b, k) => { b._select(null); b._inspFollow(true); b._openTune(b._model.nodes.get(k)); }, K);
  await page.waitForTimeout(500);
  const o2 = await at();
  check('0.37.0 a box\'s Tune opened right after the selection was let go stays', o2.mode === 'tune' && o2.key === K, o2);
  // selected from Problems (Show): Problems stays; a click on the box itself opens its panel
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._openProblems());
  await el(page, (b, k) => b._select(k), D);
  await page.waitForTimeout(400);
  const c3 = await at();
  check('0.37.0 a box selected from Problems (not by a click on it) leaves Problems open', c3.mode === 'problems' && c3.sel === D, c3);
  await el(page, (b, ks) => b._frameKeys(ks), [K, D]);
  await fbq(page, `.nodes .node[data-key="${K}"]`).click();
  await shown(K);
  const c4 = await at();
  check('0.37.0 a box clicked while Problems shows: the panel is the box\'s', c4.key === K && c4.sel === K && /^(overview|tune)$/.test(c4.mode), c4);
  // a lens keeps the panel
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dw.is('debug') && b._dbg) || null), 8000);
  await el(page, (b, k) => { b._select(k); b._inspShow(); }, D);
  const l1 = await el(page, (b) => ({ mode: b._dw.state.mode, only: b._dbg.only, lens: b._lensOf() }));
  check('0.37.0 a lens that\'s on keeps the panel: a box selected under History doesn\'t replace it', l1.mode === 'debug' && !l1.only && l1.lens === 'history', l1);
  // ... and its actions are a row at the top of the lens (nothing floats over the board any more)
  const l2 = await el(page, (b) => { const h = b._$.drawer.querySelector('.ibarh'); if (!h) return { none: true }; return { name: (h.querySelector('.nbname') || {}).textContent, acts: [...h.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join(), tabs: !!b._$.drawer.querySelector('.itabs') }; });
  check('0.37.0 ... the box selected under a lens has its actions in a row at the top of the lens, without tabs', l2.name === 'Garage Door' && /^open|^edit/.test(l2.acts) && /node-more$/.test(l2.acts) && !l2.tabs, l2);
  await el(page, (b) => b._select(null));
  check('0.37.0 ... the selection let go, the row is empty and the lens stays', await el(page, (b) => { const h = b._$.drawer.querySelector('.ibarh'); return b._dw.is('debug') && !!h && !h.children.length; }));
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vers').waitFor({ timeout: 8000 });
  await el(page, (b, k) => b._select(k), K);
  const l3 = await until(() => el(page, (b) => { const h = b._$.drawer.querySelector('.ibarh'); return h && h.querySelector('.iacts') ? { mode: b._dw.state.mode, acts: [...h.querySelectorAll('.iacts button[data-act]')].map((x) => x.dataset.act).join() } : null; }), 5000);
  check('0.37.0 ... the same under Versions', !!l3 && l3.mode === 'versions' && /^open,/.test(l3.acts), l3);
  await el(page, (b) => { b._select(null); b._closeDrawer(); });
  // the Sandbox lens: the box selected has the sandbox's own actions, at the top of the sandbox
  await el(page, (b) => b._openSandbox());
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy) || null), 15000);
  await el(page, (b, k) => b._select(k), D);
  const s1 = await until(() => el(page, (b) => { const h = b._$.drawer.querySelector('.ibarh'); return h && h.querySelector('[data-act="sbx-setbox"]') ? { mode: b._dw.state.mode, name: h.querySelector('.nbname').textContent, acts: [...h.querySelectorAll('button[data-act]')].map((x) => x.dataset.act).join(), real: h.querySelectorAll('[data-act="open"], [data-act="edit"], [data-act="node-more"]').length } : null; }), 8000).catch(() => null);
  check('0.37.0 under the Sandbox lens the box selected has the sandbox\'s actions at the top of the sandbox, not its real ones', !!s1 && s1.mode === 'sandbox' && s1.name === 'Garage Door' && /^sbx-setbox/.test(s1.acts) && s1.real === 0, s1);
  await el(page, (b) => b._closeDrawer());
  // Home Assistant's editor is kept; a trace isn't
  await el(page, (b, k) => { b._select(k); b._inspShow(); }, K);
  await shown(K);
  await fbq(page, '.drawer .iacts [data-act="open"]').click();
  await until(() => el(page, (b) => (b._dw.is('frame') && b._dw.state.edKey) || null), 8000);
  await el(page, (b, k) => { b._select(k); b._inspShow(); }, D);
  const e1 = await at();
  check('0.37.0 Home Assistant\'s editor keeps the panel: another box selected doesn\'t close it', e1.mode === 'frame' && e1.sel === D, e1);
  await el(page, (b) => b._closeDrawer());
  // Tune with changes not saved
  await el(page, (b, k) => { b._select(k); b._inspShow(); }, K);
  await shown(K);
  await barAct(page, 'tune');
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines [data-act="tune-step"]')) || null), 8000);
  await el(page, (b) => b._$.drawer.querySelector('.tune [data-act="tune-step"]').click());
  await el(page, (b) => b._menuEl.querySelector('[data-act="tune-on"]').click());
  await until(() => el(page, (b) => b._tuneDirty(b._tune.cur.items[0]) || null), 5000);
  await el(page, (b, k) => { b._select(k); b._inspShow(); }, D);
  const u1 = await el(page, (b) => ({ mode: b._dw.state && b._dw.state.mode, key: b._dw.state && b._dw.state.key, toast: b._$.toast.textContent }));
  check('0.37.0 Tune with changes not saved keeps the panel, and says why', u1.mode === 'tune' && u1.key === K && /not saved|unsaved|Save or discard/i.test(u1.toast), u1);
  check('0.37.0 The panel follows the selection: no errors, nothing unknown asked', page.logs.length === 0 && fake.unknown.length === 0, { logs: page.logs, unknown: fake.unknown });
  await ctx.close();
});

// (0.37.0, the rebuild's fourth phase, step 5) the function's own panel: Tune, Problems and Checks are its tabs
test('0.37.0 The function\'s panel: Tune, Problems and Checks are tabs of one panel under the function\'s name, the saved checks listed with how each does', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const K = 'automation.garage_left_open';
  await el(page, (b, label) => b._setChecks(label, [
    { id: 'fpok', name: 'Door left open starts the timer', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'] }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] },
    { id: 'fpbad', name: 'Expects the wrong thing', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'] }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] },
  ]), garage);
  const at = () => el(page, (b) => { const d = b._$.drawer, t = d.querySelector('.ibar.ifn .itabs'); return { mode: b._dw.state ? b._dw.state.mode : null, title: (d.querySelector('.dtitle') || {}).textContent,
    tabs: t ? [...t.querySelectorAll('[role="tab"]')].map((x) => x.dataset.v + (x.getAttribute('aria-selected') === 'true' ? '*' : '') + (x.querySelector('.fbn') ? '(' + x.querySelector('.fbn').textContent + ')' : '')).join() : null,
    wide: !d.classList.contains('ipanel'), acts: d.querySelectorAll('.iacts').length }; });
  const tab = (v) => fbq(page, `.drawer .ibar.ifn [data-act="insp-tab"][data-v="${v}"]`).click();
  // the toolbar's Tune: the function's panel on Tune
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await fbq(page, '.drawer .tune .tfnlead').waitFor({ timeout: 8000 });
  const t1 = await at();
  check('0.37.0 the toolbar\'s Tune opens the function\'s panel on Tune: the function\'s name, and Tune, Problems, Checks as tabs', t1.mode === 'tune' && t1.title === 'Garage' && /^tune\*,problems/.test(t1.tabs) && /checks\(2\)$/.test(t1.tabs), t1);
  check('0.37.0 ... at the drawer\'s full width, with no box\'s actions', t1.wide && t1.acts === 0, t1);
  // Checks: each saved check, how it does on the configs as they are, and what it can do
  await tab('checks');
  const rows = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.fchk .ckr')].map((r) => ({ id: r.dataset.key, cls: r.className.replace(/.*(ck-\w+).*/, '$1'), name: r.querySelector('.ckn').textContent, how: r.querySelector('.ckhow').textContent, acts: [...r.querySelectorAll('button[data-act]')].map((x) => x.dataset.act).join() })));
  const c1 = (await until(async () => { const r = await rows(); return r.length === 2 && r.every((x) => x.cls !== 'ck-none') ? r : null; }, 15000)) || (await rows());
  const t2 = await at();
  check('0.37.0 the Checks tab lists the function\'s saved checks, each run on the configs as they are', t2.mode === 'checks' && /checks\*\(2\)$/.test(t2.tabs) && c1.length === 2 && c1[0].cls === 'ck-ok' && c1[1].cls === 'ck-bad', { t2, c1 });
  check('0.37.0 ... how each did in words (the icon is not the only sign), a failed one with what it expected and found', /^Passes/.test(c1[0].how) && /^Fails on the current configs: .*Garage open timer/.test(c1[1].how), c1);
  check('0.37.0 ... each with Run and Replay in sight and the rest in its menu', c1.every((x) => x.acts === 'chk-run,chk-replay,chk-more'), c1);
  // the one that fails is a problem: the Problems tab counts it
  const t2b = (await until(async () => { const v = await at(); return /problems\(1\)/.test(v.tabs) ? v : null; }, 8000)) || (await at());
  check('0.37.0 a check that fails is counted on the Problems tab', /problems\(1\)/.test(t2b.tabs), t2b);
  await fbq(page, '.drawer .fchk [data-act="chk-more"][data-id="fpbad"]').click();
  const menu = await el(page, (b) => [...b._$.board.querySelectorAll('.menu [data-act]')].map((x) => x.dataset.act).join());
  check('0.37.0 a check\'s menu has Edit, Share and Delete', menu === 'chk-edit,chk-export,chk-del', menu);
  await fbq(page, '.menu [data-act="chk-del"]').click();
  const c2 = (await until(async () => { const r = await rows(); return r.length === 1 ? r : null; }, 5000)) || (await rows());
  const t3 = (await until(async () => { const v = await at(); return /checks\*\(1\)$/.test(v.tabs) && !/problems\(/.test(v.tabs) ? v : null; }, 8000)) || (await at());
  check('0.37.0 deleted there, the list and both tabs\' counts follow', c2.length === 1 && c2[0].id === 'ck-fpok' && /checks\*\(1\)$/.test(t3.tabs) && !/problems\(/.test(t3.tabs), { c2, t3 });
  const btns = await el(page, (b) => [...b._$.drawer.querySelectorAll('.fchead button')].map((x) => x.dataset.act + (x.dataset.v ? ':' + x.dataset.v : '')).join());
  check('0.37.0 above the list: Run all, Record one in the sandbox, Import', btns === 'chk-run,lens:sandbox,chk-import', btns);
  // Problems: the same panel, the tab beside it
  await tab('problems');
  await fbq(page, '.drawer .probs').waitFor({ timeout: 5000 });
  const t4 = await at();
  check('0.37.0 the Problems tab is the function\'s Problems, under the same name and tabs', t4.mode === 'problems' && t4.title === 'Garage' && /problems\*/.test(t4.tabs), t4);
  await tab('tune');
  await fbq(page, '.drawer .tune .tfnlead').waitFor({ timeout: 8000 });
  check('0.37.0 ... and Tune from there is the function\'s Tune again', (await at()).mode === 'tune' && await el(page, (b) => !!b._dw.state.fn));
  // a version shown on the board has no saved checks of its own: no Checks tab there
  const vt = await el(page, (b) => { const v = b._ver; b._ver = { id: 'x' }; const t = b._inspFnTabs().join(); b._ver = v; return t; });
  check('0.37.0 a version shown on the board has Tune and Problems, no Checks tab', vt === 'tune,problems', vt);
  // a box clicked: the panel is the box's; let go: closed (the function's panel is only there when asked for)
  await el(page, (b, ks) => b._frameKeys(ks), [K]);
  await fbq(page, `.nodes .node[data-key="${K}"]`).click();
  const b1 = await until(() => el(page, (b, k) => (b._insp && b._insp.key === k && b._$.drawer.querySelector('.iacts') && !b._$.drawer.querySelector('.ibar.ifn') ? { mode: b._dw.state.mode, narrow: b._$.drawer.classList.contains('ipanel') } : null), K), 8000).catch(() => null);
  check('0.37.0 a box clicked while the function\'s panel shows: the panel is the box\'s, narrow', !!b1 && b1.narrow, b1);
  // with no saved checks, the tab says how to make one
  await el(page, (b) => { b._select(null); });
  await el(page, (b, label) => { b._setChecks(label, []); b._openChecks(); }, garage);
  const none = await el(page, (b) => ({ text: b._$.drawer.querySelector('.fchk').textContent, btns: [...b._$.drawer.querySelectorAll('.fchead button')].map((x) => x.dataset.act).join(), tabs: [...b._$.drawer.querySelectorAll('.ibar.ifn [role="tab"]')].map((x) => x.textContent).join() }));
  check('0.37.0 with no saved checks the tab says how to make one, and has no Run all or count', /No saved checks yet/.test(none.text) && none.btns === 'lens,chk-import' && none.tabs === 'Edit,Problems,Checks', none);
  await fbq(page, '.drawer .fchead [data-act="lens"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  check('0.37.0 Record one in the sandbox opens the Sandbox lens', await until(() => el(page, (b) => (b._lensOf() === 'sandbox') || null), 8000).catch(() => false));
  check('0.37.0 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0, the rebuild's fourth phase, step 7) on a phone the panel is a sheet, two thirds high, over the list or the
// board: what was tapped stays in sight, its grip goes to the whole screen and back, dragged down it closes
test('0.37.0 The phone\'s sheet: a row tapped opens the panel two thirds high with the row in sight, the grip for the whole screen, dragged down to close; a lens keeps the whole screen', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await page.setViewportSize({ width: 412, height: 860 });
  await openFn(page, /garage/i);
  await until(() => el(page, (b) => (b._compact && b._olOn()) || null), 8000);
  const K = 'timer.garage_open', A = 'automation.garage_left_open';
  const geo = () => el(page, (b) => {
    const d = b._$.drawer, g = b._$.shgrip, dr = d.getBoundingClientRect(), box = d.parentElement.getBoundingClientRect(), gr = g.getBoundingClientRect();
    const row = b._$.outline.querySelector('.olrow.sel'), rr = row ? row.getBoundingClientRect() : null, body = b._$.outline.querySelector('.olbody'), br = body ? body.getBoundingClientRect() : null;
    return { open: !d.hidden && !!b._dw.state, mode: b._dw.state ? b._dw.state.mode : null, sheet: d.classList.contains('sheet'), full: d.classList.contains('full'), part: Math.round(100 * dr.height / box.height), top: Math.round(dr.top),
      grip: !g.hidden && gr.height >= 24 && gr.width > 300, gtop: Math.round(gr.top), exp: g.getAttribute('aria-expanded'), label: g.getAttribute('aria-label'),
      row: rr ? [Math.round(rr.top), Math.round(rr.bottom)] : null, body: br ? Math.round(br.top) : null, sel: b._sel, key: b._insp ? b._insp.key : null, foc: b.shadowRoot.activeElement ? (b.shadowRoot.activeElement.dataset.key || b.shadowRoot.activeElement.className) : null };
  });
  const settled = async () => { await page.waitForTimeout(450); return geo(); };
  await fbq(page, `.olrow[data-key="${K}"]`).click();
  await fbq(page, '.drawer .ibar').waitFor({ timeout: 8000 });
  const s1 = await settled();
  check('0.37.0 a row tapped on a phone opens its panel as a sheet, two thirds high, with a grip', s1.open && s1.sheet && !s1.full && s1.part >= 64 && s1.part <= 70 && s1.grip && s1.gtop === s1.top && s1.exp === 'false' && /whole screen/.test(s1.label), s1);
  check('0.37.0 ... the row tapped is in sight above it, the focus still on the row', s1.row && s1.row[0] >= s1.body - 1 && s1.row[1] <= s1.top && s1.foc === K, s1);
  // the last row can be scrolled into sight above the sheet
  const last = await el(page, (b) => { const body = b._$.outline.querySelector('.olbody'), rows = body.querySelectorAll('.olrow'); body.scrollTop = body.scrollHeight; const r = rows[rows.length - 1].getBoundingClientRect(); return { bottom: Math.round(r.bottom), top: Math.round(b._$.drawer.getBoundingClientRect().top) }; });
  check('0.37.0 ... and the list ends above the sheet: its last row scrolls into sight', last.bottom <= last.top, last);
  // the grip: the whole screen, and back
  await fbq(page, '.shgrip').click();
  const s2 = await settled();
  check('0.37.0 the grip tapped: the panel takes the whole screen, and says so', s2.sheet && s2.full && s2.part === 100 && s2.exp === 'true' && /smaller/.test(s2.label), s2);
  await fbq(page, '.shgrip').focus();
  await page.keyboard.press('Enter');
  const s3 = await settled();
  check('0.37.0 ... again (here with Enter): two thirds, the row in sight', s3.sheet && !s3.full && s3.part >= 64 && s3.part <= 70 && s3.row[1] <= s3.top && s3.row[0] >= s3.body - 1, s3);
  // dragged: up for the whole screen, a little down for two thirds, far down to close
  const drag = async (dy) => { const g = await geo(); await page.mouse.move(206, g.gtop + 12); await page.mouse.down(); await page.mouse.move(206, g.gtop + 12 + dy / 2, { steps: 4 }); await page.mouse.move(206, g.gtop + 12 + dy, { steps: 4 }); const mid = await geo(); await page.mouse.up(); return mid; };
  const m1 = await drag(-260);
  const s4 = await settled();
  check('0.37.0 the grip dragged up: the sheet follows the finger, and let go high it is the whole screen', m1.part > 85 && s4.full && s4.exp === 'true', { m1, s4 });
  await drag(240);
  const s5 = await settled();
  check('0.37.0 ... dragged part of the way down: two thirds again', s5.sheet && !s5.full && s5.part >= 64 && s5.part <= 70, s5);
  await drag(420);
  const s6 = await settled();
  check('0.37.0 ... dragged far down: the panel closes, the row still selected', !s6.open && !s6.sheet && s6.sel === K && !s6.grip, s6);
  // another row: the sheet again, on that row
  await fbq(page, `.olrow[data-key="${K}"]`).click();
  await el(page, (b, k) => b._$.outline.querySelector(`.olrow[data-key="${k}"]`).scrollIntoView({ block: 'start' }), A);
  await fbq(page, `.olrow[data-key="${A}"]`).click();
  await until(() => el(page, (b, k) => (b._insp && b._insp.key === k && b._dw.state) || null, A), 8000);
  const s7 = await settled();
  check('0.37.0 another row tapped above the sheet: the panel is that row\'s, still a sheet, the row in sight', s7.open && s7.sheet && !s7.full && s7.key === A && s7.row[1] <= s7.top, s7);
  // a lens keeps the whole screen (it needs the room), and has no grip
  await el(page, (b) => b._lensGo('history'));
  await fbq(page, '.drawer .dtl').waitFor({ timeout: 8000 });
  const s8 = await settled();
  check('0.37.0 a lens on a phone keeps the whole screen: no sheet, no grip', s8.open && s8.mode === 'debug' && !s8.sheet && !s8.grip && s8.part === 100, s8);
  await el(page, (b) => { b._closeDrawer(); b._select(null); });
  // the function's own panel is a sheet too
  await el(page, (b) => b._openFnTune());
  await fbq(page, '.drawer .ibar.ifn').waitFor({ timeout: 8000 });
  const s9 = await settled();
  check('0.37.0 the function\'s own panel is a sheet too', s9.open && s9.sheet && !s9.full && s9.grip, s9);
  await el(page, (b) => b._closeDrawer());
  // on the board: the box picked is in sight above the sheet
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click();
  // (the box starts low on the board, where the sheet will lie)
  await el(page, (b, k) => { const n = b._model.nodes.get(k), v = b._view, r = b._$.vp.getBoundingClientRect(); v.x = r.width / 2 - (n.x + n.w / 2) * v.k; v.y = r.height * 0.75 - (n.y + n.h / 2) * v.k; b._applyView(); }, A);
  await el(page, (b, k) => { b._select(k); b._inspShow(); }, A);
  await fbq(page, '.drawer .ibar').waitFor({ timeout: 8000 });
  await page.waitForTimeout(600);
  const bx = await el(page, (b, k) => { const n = b._els.get(k).getBoundingClientRect(), d = b._$.drawer.getBoundingClientRect(), vp = b._$.vp.getBoundingClientRect(); return { sheet: b._$.drawer.classList.contains('sheet'), n: [Math.round(n.top), Math.round(n.bottom), Math.round(n.left), Math.round(n.right)], top: Math.round(d.top), vp: [Math.round(vp.top), Math.round(vp.right)] }; }, A);
  check('0.37.0 on the board of a phone the box picked is in sight above the sheet', bx.sheet && bx.n[0] >= bx.vp[0] && bx.n[1] <= bx.top && bx.n[2] >= 0 && bx.n[3] <= bx.vp[1], bx);
  // a wide board: beside the board again, never a sheet
  await page.setViewportSize({ width: 1400, height: 860 });
  const w = await until(async () => { const g = await geo(); return g.open && !g.sheet ? g : null; }, 5000) || await geo();
  check('0.37.0 made wide, the panel is beside the board again: no sheet, no grip', w.open && !w.sheet && !w.grip && w.part === 100, w);
  check('0.37.0 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0, the rebuild's fifth phase) a big function's layout and routes are worked out off the page, and every
// layout and set of routes is kept by what it was worked out from. The test home's functions are small, so the worker
// is forced on for them here (_offMode 'always'); a usual function never makes one
test('0.37.0 Off the page: a big function\'s layout and routes come from the worker and are the page\'s own, the board says it is laying out, results are kept, the newest ask wins, and a worker that can\'t start changes nothing', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await onBoard(page);
  const snap = () => el(page, (b) => ({ pos: [...b._model.nodes.values()].map((n) => [n.key, n.x, n.y]).sort((a, c) => a[0].localeCompare(c[0])), routes: b._ortho ? b._ortho.ids.map((id, i) => [id, b._ortho.routes[i]]).sort((a, c) => a[0].localeCompare(c[0])) : null, paths: b._$.edges.querySelectorAll('path.e').length }));
  const quiet = () => until(() => el(page, (b) => (!b._routeWant && !b._layFlight.size && !b._$.edges.classList.contains('stale') && b._$.loading.hidden) || null), 15000);
  // as ever: a usual function is worked out on the page, at once, and no worker is made
  const usual = await el(page, (b) => ({ worker: !!b._off._w, broken: b._off.broken, mode: b._offMode, kept: [b._lays.size > 0, b._ways.size > 0] }));
  check('0.37.0 a usual function is laid out on the page as ever: no worker is made', !usual.worker && !usual.broken && usual.mode === 'auto', usual);
  check('0.37.0 ... and its layout and routes are kept by what they were worked out from', usual.kept[0] && usual.kept[1], usual);
  const own = await snap();
  // drawn again with nothing moved: nothing is worked out again
  const again = await el(page, (b) => { let n = 0; const lr = b._lays.set.bind(b._lays), wr = b._ways.set.bind(b._ways); b._lays.set = (k, v) => { n++; return lr(k, v); }; b._ways.set = (k, v) => { n++; return wr(k, v); }; b._place(); b._render(); b._lays.set = lr; b._ways.set = wr; return n; });
  check('0.37.0 placed and drawn again with nothing changed, neither is worked out again', again === 0 && JSON.stringify(await snap()) === JSON.stringify(own), again);

  // the worker forced on: the same function opened again with nothing kept
  const jobs = await el(page, (b) => { b._offMode = 'always'; b._lays.clear(); b._ways.clear(); window.__jobs = []; const run = b._off.run.bind(b._off); b._off.run = (kind, job, o) => { window.__jobs.push(kind); return run(kind, job, o); }; return window.__jobs; });
  const seen = await el(page, async (b, label) => {
    // (noted as it happens: the worker answers a small function in a moment)
    const s = { texts: new Set(), stale: false, boxesKept: 0 };
    const lw = b._layWait.bind(b);
    b._layWait = (on) => { lw(on); if (on) { s.texts.add(b._$.loading.hidden ? '' : b._$.loading.textContent); s.boxesKept = b._$.nodes.querySelectorAll('.node').length; } };
    const mo = new MutationObserver((recs) => { if (recs.some((r) => /\bstale\b/.test(r.oldValue || '')) || b._$.edges.classList.contains('stale')) s.stale = true; });
    mo.observe(b._$.edges, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    await b._open(label, true);
    await new Promise((r) => { const c = () => (b._routeWant ? setTimeout(c, 5) : r()); c(); });
    await new Promise((r) => setTimeout(r, 20));
    mo.disconnect(); b._layWait = lw;
    return { texts: [...s.texts], stale: s.stale, boxesKept: s.boxesKept, worker: !!b._off._w, broken: b._off.broken, jobs: window.__jobs.slice() };
  }, garage);
  await quiet();
  const far = await snap();
  check('0.37.0 opened with the worker: the layout and the routes are asked of it, and it is the board\'s own module', seen.worker && !seen.broken && seen.jobs.includes('lay') && seen.jobs.includes('route'), seen);
  check('0.37.0 ... the board says it is laying out, and what was on it stays until the new layout is in', seen.texts.some((t) => /Laying out/.test(t)) && seen.boxesKept >= own.pos.length, seen);
  check('0.37.0 ... the layout it gives is the page\'s own: every box where it was', JSON.stringify(far.pos) === JSON.stringify(own.pos), { far: far.pos.slice(0, 3), own: own.pos.slice(0, 3) });
  check('0.37.0 ... and so are the arrows: the same routes, all drawn, none left dimmed', JSON.stringify(far.routes) === JSON.stringify(own.routes) && far.paths === own.paths && far.paths > 0, { far: far.paths, own: own.paths });
  check('0.37.0 ... the old arrows were dimmed while the new routes were on their way', seen.stale, seen);

  // kept: the same function placed and drawn again asks the worker nothing
  const n1 = await el(page, (b) => { const n = window.__jobs.length; b._place(); b._render(); return [n, window.__jobs.length, !!b._routeWant, b._layWarm()]; });
  check('0.37.0 placed and drawn again: nothing is asked of the worker, nothing to wait for', n1[0] === n1[1] && !n1[2] && n1[3] === null, n1);

  // Auto-arrange: asked of the worker when its layout isn't kept, its button busy meanwhile, one Undo step
  await el(page, (b, label) => { const L = b._layout(label); const k = [...b._model.nodes.keys()].find((x) => x.startsWith('automation.')); L.nodes[k] = { x: 900, y: 700 }; b._place(); b._render(); b._lays.clear(); }, garage);
  await quiet();
  // (what the board says while it waits is noted as it happens: the worker answers a small function in a moment)
  const before = await el(page, (b) => { window.__waits = []; const lw = b._layWait.bind(b); b._layWait = (on) => { lw(on); window.__waits.push([on, b._$.loading.hidden, b._$.loading.textContent]); }; return { jobs: window.__jobs.length }; });
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await fbq(page, '.menu [data-act="arr-go"]').click();
  await until(() => el(page, () => window.__waits.length >= 2 || null), 10000);
  await quiet();
  const arr = await snap();
  const mid = await el(page, () => ({ waits: window.__waits, jobs: window.__jobs.length }));
  check('0.37.0 Auto-arrange asks the worker for a layout that isn\'t kept, saying so meanwhile', mid.waits.length === 2 && mid.waits[0][0] === true && mid.waits[0][1] === false && /Laying out/.test(mid.waits[0][2]) && mid.waits[1][0] === false && mid.waits[1][1] === true && mid.jobs > before.jobs, mid);
  check('0.37.0 ... and the boxes end where Auto-arrange puts them', JSON.stringify(arr.pos) === JSON.stringify(own.pos), null);
  await el(page, (b) => b._undo());
  await quiet();
  const und = await el(page, (b, label) => Object.keys(b._layout(label).nodes || {}).length, garage);
  check('0.37.0 ... as one step: Undo puts the moved box back', und === 1, und);
  await el(page, (b) => b._redo());
  await quiet();

  // the newest ask wins: boxes moved twice before any routes are in are drawn once, where they are now
  const drag = await el(page, async (b) => {
    const n = [...b._model.nodes.values()].find((x) => x.key.startsWith('automation.')), n0 = window.__jobs.length;
    let draws = 0; const mo = new MutationObserver(() => { draws++; }); mo.observe(b._$.edges, { childList: true });
    n.x += 30; b._drawEdges(); const w1 = b._routeWant;
    n.x += 30; b._drawEdges(); const w2 = b._routeWant;
    n.x += 30; b._drawEdges(); const w3 = b._routeWant;
    const stale = b._$.edges.classList.contains('stale');
    await new Promise((r) => { const c = () => (b._routeWant ? setTimeout(c, 5) : r()); c(); });
    await new Promise((r) => setTimeout(r, 50));
    mo.disconnect();
    // what the page itself works out for the boxes where they are now
    const far = JSON.stringify(b._ortho.routes);
    b._offMode = 'never'; b._ways.clear(); b._drawEdges();
    const same = JSON.stringify(b._ortho.routes) === far;
    b._offMode = 'always';
    return { asks: window.__jobs.length - n0, differ: w1 !== w2 && w2 !== w3 && !!w3, stale, draws, same, staleAfter: b._$.edges.classList.contains('stale') };
  });
  check('0.37.0 a box moved three times before its routes are in: the arrows dim, and are drawn once, as the page would draw them for where the box is now', drag.differ && drag.asks === 3 && drag.stale && !drag.staleAfter && drag.draws === 1 && drag.same, drag);

  // another function opened: while its routes are on their way, the arrows kept are not the last function's
  const other = await el(page, async (b, g) => {
    const l = b._data.functions.find((x) => x !== g);
    await b._open(l);
    const r = { pending: !!b._routeWant, ortho: b._ortho === null, paths: b._$.edges.querySelectorAll('path.e').length };
    await new Promise((res) => { const c = () => (b._routeWant ? setTimeout(c, 5) : res()); c(); });
    r.after = b._ortho && b._ortho.ids.length; r.drawn = b._$.edges.querySelectorAll('path.e').length;
    await b._open(g);
    await new Promise((res) => { const c = () => (b._routeWant ? setTimeout(c, 5) : res()); c(); });
    return r;
  }, garage);
  check('0.37.0 another function opened: until its routes are in, no arrows of the last one are kept or shown; then its own are', other.pending && other.ortho && other.paths === 0 && other.after > 0 && other.drawn === other.after, other);
  await quiet();
  // the board taken off the page lets the worker go; back, it makes a new one when asked
  const off = await el(page, (b) => { const w = b._off._w, host = b.parentNode; host.removeChild(b); const gone = !b._off._w && b._off.idle; host.appendChild(b); return { had: !!w, gone }; });
  check('0.37.0 the board off the page lets the worker go', off.had && off.gone, off);
  await page.waitForTimeout(600);
  await quiet();

  // a worker that can't be made: everything is worked out on the page, as before, and said once
  const warns = [];
  page.on('console', (m) => { if (m.type() === 'warning') warns.push(m.text()); });
  const fall = await el(page, async (b, label) => {
    b._off.stop(); b._off._make = () => { throw new Error('no workers in this browser'); };
    b._lays.clear(); b._ways.clear();
    await b._open(label, true);
    return { broken: b._off.broken, warm: b._layWarm(), on: b._offOn() };
  }, garage);
  await quiet();
  const here = await snap();
  check('0.37.0 a worker that can\'t be made: the function is laid out on the page, the same, and it isn\'t tried again', fall.broken && !fall.on && fall.warm === null && JSON.stringify(here.pos) === JSON.stringify(own.pos) && here.paths === own.paths, fall);
  check('0.37.0 ... said once in the console, not as an error', warns.filter((t) => /layout worker/.test(t)).length === 1, warns);
  check('0.37.0 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0) from the first evening on a phone: the header runs off no edge, a row's words are never squeezed to nothing,
// the sandbox's saved checks are a tab, pinned parts have an edge, paused means the board's Pause, the import is in
// the left column
test('0.37.0 On a phone: Board | List and Undo stay in sight, a row\'s words keep their room, the sandbox\'s checks are a tab, paused is the board\'s own Pause, and Sort into functions is in the column', async ({ browser, fake }) => {
  // (0.37.0rc3: the sandbox as a person has it on a phone, one thing at a time in two views)
  const { ctx, page } = await imported(browser, { sbxOne: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const garage = await openFn(page, /garage/i);
  await until(() => el(page, (b) => (b._compact && b._olOn()) || null), 8000);
  // the header, as in the Home Assistant app (its menu button shows) with a long name
  const hdr = await el(page, (b, l) => {
    b._$.board.classList.add('m-panel', 'narrow'); b._labelMap.get(l).name = 'Garage door and driveway lights'; b._renderHeader();
    const w = b._$.board.clientWidth, r = (x) => x.getBoundingClientRect();
    const out = { w, sw: [Math.round(r(b._$.viewsw).left), Math.round(r(b._$.viewsw).right)], ur: [Math.round(r(b._$.urtop).left), Math.round(r(b._$.urtop).right)], name: Math.round(r(b._$.title.querySelector('.ttl')).width), over: b._$.title.parentElement.scrollWidth - b._$.title.parentElement.clientWidth };
    b._$.board.classList.remove('m-panel', 'narrow'); b._labelMap.get(l).name = 'Garage'; b._renderHeader();
    return out;
  }, garage);
  check('0.37.0 on a phone, in the app, with a long name: Board | List and Undo, Redo are whole and inside the screen, nothing runs off its edge', hdr.sw[0] >= 0 && hdr.sw[1] <= hdr.w && hdr.ur[0] >= 0 && hdr.ur[1] <= hdr.w && hdr.over <= 0, hdr);
  check('0.37.0 ... and the name has the line to itself', hdr.name >= 150, hdr);
  // Home health: a conflict's row (long words, a long button, a menu) keeps its words readable
  const st = (entity_id, to) => ({ trigger: 'state', entity_id, to });
  const lamp = (svc) => ({ action: 'light.' + svc, target: { entity_id: 'light.hh_lamp' } });
  fake.autos.hh_on = { alias: 'Kitchen under-cabinet lights on with motion', triggers: [st('binary_sensor.hh_motion', 'on')], actions: [lamp('turn_on')] };
  fake.autos.hh_night = { alias: 'Kitchen lights off at night when nobody is up', triggers: [st('binary_sensor.hh_motion', 'on')], actions: [lamp('turn_off')] };
  for (const id of ['hh_on', 'hh_night']) await fake._automationSaved(id);
  await fake.setState('light.hh_lamp', 'off', { friendly_name: 'Kitchen under-cabinet lamp' });
  await fake.setState('binary_sensor.hh_motion', 'off', { friendly_name: 'Kitchen motion sensor' });
  await until(() => el(page, (b) => ['automation.hh_on', 'automation.hh_night', 'light.hh_lamp'].every((k) => b._hass.states[k]) || null), 15000);
  await el(page, (b) => b._hhOpen());
  const row = await until(() => el(page, (b) => { const r = b._$.page.querySelector('.fbsec[data-key="conf"] .fbrow'); if (!r) return null; const m = r.querySelector('.fbrm').getBoundingClientRect(), a = r.querySelector('.fbra').getBoundingClientRect(), bx = r.getBoundingClientRect(); return { words: Math.round(m.width), h: Math.round(bx.height), under: a.top >= m.bottom - 1, inside: a.right <= bx.right + 1 && a.left >= bx.left - 1 }; }), 30000);
  check('0.37.0 Home health on a phone: a conflict\'s words keep their room, its buttons on a line of their own under them', !!row && row.words >= 200 && row.h < 600 && row.under && row.inside, row);
  await el(page, (b) => b._open(b._data.ui.current));
  await fbq(page, '.outline .olrow').first().waitFor({ timeout: 15000 });
  // the left column has the import again
  const nav = await el(page, (b) => [...b._$.list.querySelectorAll('.lnav [data-act]')].map((x) => x.dataset.act));
  check('0.37.0 Sort into functions (the import) is in the left column, after Home', nav.indexOf('import') === nav.indexOf('go-home') + 1 && nav.includes('hh-open'), nav);
  // the sandbox: saved checks are a tab; Save as a check is beside Undo once something was done
  await el(page, (b, label) => b._setChecks(label, [{ id: 'phok', name: 'Door left open starts the timer', at: 1, start: { 'sun.sun': b._hass.states['sun.sun'] }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] }]), garage);
  await el(page, (b) => b._lensGo('sandbox'));
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  const sb0 = await el(page, (b) => { const d = b._$.drawer, t = d.querySelector('.sbtabs [data-tab="chk"]'), p = d.querySelector('.sbchk'); return { tab: t && t.textContent, pane: !!p && p.getAttribute('role') === 'tabpanel' && p.hidden, pinned: !!d.querySelector('.sbctl ~ .sbchk:not(.dtl)'), save: d.querySelectorAll('.sbrec [data-act="chk-save"]').length, note: d.querySelector('.sbnote') ? 'there' : 'none' }; });
  check('0.37.0 the sandbox\'s saved checks are a tab with their number, not a block pinned over the timeline', /Checks\s*1/.test(sb0.tab) && sb0.pane && !sb0.pinned, sb0);
  check('0.37.0 ... nothing to save yet, no Save as a check beside Undo; the sandbox\'s note is behind its i button (0.37.0rc3: on any screen)', sb0.save === 0 && sb0.note === 'none', sb0);
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.rec && b._sbx.rec.steps.length) || null), 15000);
  const tl = await until(() => el(page, (b) => { const d = b._$.drawer, s = d.querySelector('.sbrec [data-act="chk-save"]'), t = d.querySelector('.sbtl').getBoundingClientRect(), dr = d.getBoundingClientRect(); return s ? { save: !s.disabled, part: Math.round(100 * t.height / dr.height) } : null; }), 8000);
  check('0.37.0 something done: Save as a check is beside Undo, and the timeline has a good part of the screen', !!tl && tl.save && tl.part >= 30, tl);
  await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click();
  const cks = await until(() => el(page, (b) => { const p = b._$.drawer.querySelector('.sbchk'), r = p.querySelector('.ckr'); return r && !r.classList.contains('ck-none') ? { shown: !p.hidden, cls: r.className, words: Math.round(r.querySelector('.fbrm').getBoundingClientRect().width), btns: [...p.querySelectorAll('.fchead button')].map((x) => x.dataset.act + (x.disabled ? '-' : '')).join(), acts: [...r.querySelectorAll('button[data-act]')].map((x) => x.dataset.act).join() } : null; }), 15000);
  check('0.37.0 the Checks tab lists each check with how it does now, Run and Replay, and Save as a check, Run all and Import above', !!cks && cks.shown && /ck-ok/.test(cks.cls) && cks.btns === 'chk-save,chk-run,chk-import' && cks.acts === 'chk-run,chk-replay,chk-more', cks);
  check('0.37.0 ... a check\'s words keep their room on a phone: its buttons go under them', !!cks && cks.words >= 220, cks);
  // what stays put has a solid ground and casts an edge onto what scrolls under it
  const pin = await el(page, (b) => { const cs = (q) => { const x = b._$.drawer.querySelector(q); return x ? getComputedStyle(x) : null; }; const t = cs('.sbtabs'), h = cs('.dhead'); return { tabs: t && t.boxShadow !== 'none' && t.position === 'relative', head: h && h.boxShadow !== 'none', pane: cs('.sbchk').boxShadow }; });
  check('0.37.0 the parts that stay put (the head, the tabs) cast an edge onto what scrolls under them; the scrolling part casts none', pin.tabs && pin.head && pin.pane === 'none', pin);
  await el(page, (b) => b._closeDrawer());
  // paused: only the board's own Pause, still in effect
  const pz = await el(page, (b, l) => {
    const autos = [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key), L = b._layout(l), was = L.paused, isOn = b._isOn.bind(b), onOff = b._onOff.bind(b);
    const tagOf = () => b._homeTagHtml(b._homeCard(l)).replace(/<[^>]+>/g, '');
    // (0.37.2: on, off or neither, _onOff, is what Home and the count go by)
    const off = new Set(); b._isOn = (id) => !off.has(id) && isOn(id); b._onOff = (id) => (off.has(id) ? false : onOff(id));
    const r = {};
    r.n = autos.filter((id) => b._hass.states[id]).length; r.none = tagOf();
    off.add(autos[0]); delete L.paused; r.someOff = tagOf();
    L.paused = autos.slice(0, 2); off.add(autos[1]); r.paused = tagOf();
    off.delete(autos[1]); r.oneBack = tagOf();
    delete L.paused; autos.forEach((id) => off.add(id)); r.all = tagOf();
    b._isOn = isOn; delete b._onOff; if (was === undefined) delete L.paused; else L.paused = was;
    return r;
  }, garage);
  check('0.37.0 a function with an automation off is not called paused: its card says how many are off; one the board\'s Pause turned off is Paused; one of those on again, it is a count again',
    pz.n >= 2 && pz.none === '' && pz.someOff === `1 of ${pz.n} automations off` && pz.paused === 'Paused' && pz.oneBack === `1 of ${pz.n} automations off`, pz);
  check('0.37.0 ... and all of them off (not by the board\'s Pause) is said so, still not as paused', pz.all === `All ${pz.n} automations off`, pz);
  check('0.37.0 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 How many automations are off: a count beside the function\'s name, which they are, and never "paused"', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await el(page, (b) => b._data.ui.current);
  const autos = await el(page, (b) => [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key));
  const chip = () => el(page, (b) => { const c = b._$.title.querySelector('.offchip'); return c ? c.textContent.trim() : ''; });
  check('0.37.0 with every automation on, nothing is said beside the function\'s name', autos.length >= 2 && (await chip()) === '' && (await el(page, (b) => !!b._$.title.querySelector('.offslot'))), autos);
  await fake.setState(autos[0], 'off');
  const one = await until(async () => (await chip()) || null, 10000).catch(() => null);
  check('0.37.0 one turned off (in Home Assistant, not by the board): the count shows beside the name, as it happens', one === `1 of ${autos.length} automations off`, one);
  const step = await el(page, (b, id) => { const isOn = b._isOn.bind(b), onOff = b._onOff.bind(b), rh = b._renderHeader; let drawn = 0; b._renderHeader = function () { drawn++; return rh.call(this); };
    const read = () => (b._$.title.querySelector('.offchip') || {}).textContent;
    b._isOn = (x) => x !== id && isOn(x); b._onOff = (x) => (x === id ? false : onOff(x)); b._renderPause(); const two = read();
    b._isOn = isOn; delete b._onOff; b._renderPause(); const back = read(); delete b._renderHeader;
    return { two, back, drawn }; }, autos[1]);
  check('0.37.0 ... kept in step with the Pause button as states change, without the header being drawn again', step.two === `2 of ${autos.length} automations off` && step.back === one && step.drawn === 0, step);
  const inVer = await el(page, (b) => { const v = b._ver; b._ver = { label: '-' }; const r = b._offState(); b._ver = v; return r; });
  check('0.37.0 a version tab says nothing of it (it shows what was saved, not what is on now)', inVer === null, inVer);
  const pb = await el(page, (b) => ({ text: b._$.pause.textContent.trim(), paused: !!b._layout(b._data.ui.current).paused }));
  check('0.37.0 ... the toolbar doesn\'t call the function paused: it is partly on, in no arrangement paused or saved', pb.text === 'Partly on' && !pb.paused, pb);
  await fbq(page, '.title [data-act="off-list"]').click();
  const menu = await until(() => el(page, (b) => (b._menuEl ? { title: (b._menuEl.querySelector('.mtitle') || {}).textContent, items: [...b._menuEl.querySelectorAll('[data-act="off-pick"]')].map((x) => x.dataset.k), names: [...b._menuEl.querySelectorAll('[data-act="off-pick"]')].map((x) => x.textContent.trim()) } : null)), 5000);
  check('0.37.0 the count opens a list of which are off, by name', menu.title === 'Turned off' && menu.items.join() === autos[0] && menu.names[0].length > 2 && !/^automation\./.test(menu.names[0]), menu);
  await el(page, (b) => b._menuEl.querySelector('[data-act="off-pick"]').click());
  const sel = await until(() => el(page, (b, k) => (b._sel === k && !b._menuEl) || null, autos[0]), 5000).catch(() => null);
  check('0.37.0 ... and picking one goes to its box', sel === true, sel);
  await el(page, (b) => { b._showPage({ page: 'home', parts: [] }); });
  const card = await until(() => el(page, (b, l) => { const c = b._$.page.querySelector(`.hcard[data-fn="${l}"] .fbtag`); return c ? { text: c.textContent, cls: c.className } : null; }, garage), 10000).catch(() => null);
  check('0.37.0 its Home card says the same count, in neutral (not amber, not Paused)', !!card && card.text === one && /fbtag-neutral/.test(card.cls), card);
  await el(page, (b, l) => b._open(l), garage);
  await until(() => el(page, (b) => (!b._page && !!b._model) || null), 10000);
  for (const id of autos.slice(1)) await fake.setState(id, 'off');
  const all = await until(async () => { const t = await chip(); return /^All /.test(t) ? t : null; }, 10000).catch(() => null);
  check('0.37.0 all of them off is said so', all === `All ${autos.length} automations off`, all);
  for (const id of autos) await fake.setState(id, 'on');
  const none = await until(async () => ((await chip()) === '' ? true : null), 10000).catch(() => null);
  check('0.37.0 back on, the count goes', none === true, await chip());
  check('0.37.0 nothing unknown asked (automations off)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (automations off)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0b9) Edit: a step opens as Home Assistant's own editor, in place. Home Assistant's selector is stood in for here
// (it keeps what it's handed, and the test answers through it); tests/e2e/regress.test.js has the real one.
test('0.37.0 Edit: a step opens as Home Assistant\'s own editor in place; steps added, moved, duplicated and deleted; a pinned step is a module in the function\'s Edit, found and dragged', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  const K = 'automation.fb_ed', uid = 'fbfb_ed', TPL = '{{ is_state("cover.garage_door", "closed") }}';
  const CFG = { alias: 'Porch light: evening', mode: 'single',
    triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }],
    conditions: [TPL],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: 30 } }, { delay: '00:02:00' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] };
  await addPiece(page, fake, K, CFG, [lid]);
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, k) => (bb._model && bb._model.nodes.has(k)) || null, K), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const P = (x) => JSON.stringify(x);
  const draft = () => el(page, (bb, k) => bb._tuneItemOf(k).draft, K);
  const foot = () => el(page, (bb) => bb._$.drawer.querySelector('.tfoot').textContent.replace(/\s+/g, ' ').trim());
  const open = (p) => el(page, (bb, [k, pk]) => { const x = [...bb._$.drawer.querySelectorAll('.tune .tline [data-act="tune-st-open"]')].find((y) => y.dataset.k === k && y.dataset.p === pk); if (x) x.click(); return !!x; }, [K, P(p)]);
  // the stand-in's box for a step (by its path) or a section's Add (by its key), and an answer given through it
  const boxOf = (p) => `.tune .selbox[data-step='${K}|${P(p)}|${p[0] === 'triggers' ? 'trigger' : p[0] === 'conditions' ? 'condition' : 'action'}']`;
  const addOf = (sec, kind) => `.tune .selbox[data-add='${K}|${P([sec])}|${kind}']`;
  const sel = (q) => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s), e = b && b.firstElementChild; return e && e.localName === 'ha-selector' ? { kind: Object.keys(e.selector || {})[0], value: e.value === undefined ? null : JSON.parse(JSON.stringify(e.value)), narrow: e.narrow, hass: !!e.hass } : null; }, q);
  const answer = (q, value, touch = true) => el(page, (bb, [s, v, t]) => { const b = bb._$.drawer.querySelector(s), e = b && b.firstElementChild; if (!e) return false; if (t) e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); window.__fbAnswer = v; e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true })); return true; }, [q, value, touch]);

  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .taddbox ha-selector')) || null), 6000).catch(() => null);
  const v0 = await el(page, (bb) => ({ lines: bb._$.drawer.querySelectorAll('.tune .tline').length, ways: [...bb._$.drawer.querySelectorAll('.tune .tline [data-act="tune-st-open"]')].map((x) => x.getAttribute('aria-expanded') + ':' + /^Edit this step: /.test(x.getAttribute('aria-label'))).join(), lead: bb._$.drawer.querySelector('.tleadl').textContent, tab: (bb._$.drawer.querySelector('.itabs [aria-selected="true"]') || {}).textContent.trim() }));
  check('0.37.0 Edit (was Tune): every step\'s line has a way to open it, named for the step, and the lead says so', v0.lines === 5 && v0.ways === Array(5).fill('false:true').join() && /open a step/.test(v0.lead) && v0.tab === 'Edit', v0);
  const adds = [await sel(addOf('triggers', 'trigger')), await sel(addOf('conditions', 'condition')), await sel(addOf('actions', 'action'))];
  check('0.37.0 under each section is Home Assistant\'s own Add: its trigger, condition and action selectors, handed nothing', adds.every(Boolean) && adds.map((a) => a.kind).join() === 'trigger,condition,action' && adds.every((a) => Array.isArray(a.value) && a.value.length === 0 && a.hass), adds);

  // a step opened: Home Assistant's editor for it, handed the step itself, in the line's place
  await open(['actions', 1]);
  await until(() => sel(boxOf(['actions', 1])), 5000);
  const o1 = await el(page, (bb, [s, k, l]) => { const b = bb._$.drawer.querySelector(s), e = b.firstElementChild, t = bb._tuneItemOf(k), a = bb.shadowRoot.activeElement; return { kind: Object.keys(e.selector)[0], own: e.value.length === 1 && e.value[0] !== t.draft.actions[1] && JSON.stringify(e.value[0]) === JSON.stringify(t.draft.actions[1]), line: !!bb._$.drawer.querySelector(l), same: t.draft === t.base, done: a && a.dataset.act === 'tune-st-open' && a.textContent.trim(), exp: a && a.getAttribute('aria-expanded'), lines: bb._$.drawer.querySelectorAll('.tune .tline').length }; }, [boxOf(['actions', 1]), K, tline(['actions', 1])]);
  check('0.37.0 a step opens as Home Assistant\'s own editor where its line was: its action selector, handed a copy of the step as a list of one (the editor changes what it is handed), the focus on Done', o1.kind === 'action' && o1.own && !o1.line && o1.lines === 4 && o1.done === 'Done' && o1.exp === 'true', o1);
  check('0.37.0 ... opening changes nothing', o1.same && /Nothing changed yet/.test(await foot()), await foot());
  await el(page, (bb, s) => { bb._$.drawer.querySelector(s).firstElementChild.value[0].data = {}; }, boxOf(['actions', 1]));
  check('0.37.0 ... and what the editor does to the step it was handed (Home Assistant\'s adds data: {} to an action in place) never reaches what was read', (await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base && !('data' in t.base.actions[1]); }, K)), await draft());
  await answer(boxOf(['actions', 1]), [{ delay: '00:09:00' }], false);
  check('0.37.0 what the editor says before anyone has touched it is its own housekeeping: not an edit', (await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base; }, K)) && /Nothing changed yet/.test(await foot()), await draft());
  await answer(boxOf(['actions', 1]), [{ delay: '00:05:00' }]);
  const e1 = await el(page, (bb, [s, k]) => { const t = bb._tuneItemOf(k), e = bb._$.drawer.querySelector(s).firstElementChild; return { delay: t.draft.actions[1].delay, kept: t.draft.actions[0] === t.base.actions[0] && t.draft.actions[2] === t.base.actions[2] && t.draft.triggers === t.base.triggers, base: t.base.actions[1].delay, shown: e.value[0].delay }; }, [boxOf(['actions', 1]), K]);
  check('0.37.0 an edit made in it is put in the step\'s place: that step changed, every other the same object, the editor still there with its answer', e1.delay === '00:05:00' && e1.kept && e1.base === '00:02:00' && e1.shown === '00:05:00' && /1 change/.test(await foot()), e1);
  await page.evaluate(() => { window.__fbAnswer[0].alias = 'changed after answering'; });
  check('0.37.0 ... the editor going on to change what it answered with doesn\'t change the board\'s unsaved step (it kept a copy)', (await draft()).actions[1].alias === undefined, (await draft()).actions[1]);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const rv1 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 ... and Review says it', rv1.length === 1 && /5 min/.test(rv1[0]) && /2 min/.test(rv1[0]), rv1);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  // an edit that isn't one of the panel's own values (the trigger's To made "is not"): said step by step, never "Another value"
  await open(['triggers', 0]);
  await until(() => sel(boxOf(['triggers', 0])), 5000);
  await answer(boxOf(['triggers', 0]), [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', not_to: ['on'] }]);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const rv0 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 an edit made in the editor that isn\'t one of the panel\'s values is said step by step in Review, not as Another value', rv0.length >= 2 && !rv0.some((x) => /Another value/.test(x)) && rv0.some((x) => /trigger/i.test(x)), rv0);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  await answer(boxOf(['triggers', 0]), [CFG.triggers[0]]);
  check('0.37.0 ... and set back in the editor to what was stored, that step is the stored one again', (await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft.triggers === t.base.triggers; }, K)) && /1 change/.test(await foot()), await foot());
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['triggers', 0]));
  // a template condition written as a bare string, handed back written out: no edit
  await open(['conditions', 0]);
  await until(() => sel(boxOf(['conditions', 0])), 5000);
  await answer(boxOf(['conditions', 0]), [{ condition: 'template', value_template: TPL }]);
  check('0.37.0 a template condition written as a bare string and handed back written out is no edit', (await draft()).conditions[0] === TPL && /1 change/.test(await foot()), (await draft()).conditions);
  // Done: its line again, saying what it is now
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['actions', 1]));
  const d1 = await el(page, (bb, l) => { const x = bb._$.drawer.querySelector(l), a = bb.shadowRoot.activeElement; return x ? { n: (x.querySelector('[data-u="n"]') || {}).value, focus: !!a && a.dataset.act === 'tune-st-open' && x.contains(a) } : null; }, tline(['actions', 1]));
  check('0.37.0 Done is its line again, with what it is now, the focus on its way in', !!d1 && d1.n === '5' && d1.focus, d1);

  // Add: what Home Assistant's dialog made goes at the section's end, open
  await answer(addOf('actions', 'action'), [{ action: 'light.toggle', target: { entity_id: 'light.bed_light' } }]);
  await until(() => sel(boxOf(['actions', 3])), 4000).catch(() => null);
  const a1 = { d: await draft(), add: await sel(addOf('actions', 'action')), now: await sel(boxOf(['actions', 3])) };
  check('0.37.0 a step added through Home Assistant\'s own Add goes at the end of its section, open, and Add is empty again', a1.d.actions.length === 4 && a1.d.actions[3].action === 'light.toggle' && a1.add.value.length === 0 && !!a1.now && a1.now.value[0].action === 'light.toggle', a1);
  // the step's own menu: move, duplicate, delete
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['actions', 3]));
  const m0 = (await stepMenu(page, ['actions', 0])).map((x) => x.act), m3 = (await stepMenu(page, ['actions', 3])).map((x) => x.act), mt = (await stepMenu(page, ['triggers', 0])).map((x) => x.act);
  check('0.37.0 a step\'s menu: Edit this step first, then move (only the ways it can go), duplicate and delete; its pin is on the line, not in here', m0[0] === 'tune-st-open' && !m0.includes('tune-st-pin') && m0.includes('tune-st-down') && !m0.includes('tune-st-up') && m3.includes('tune-st-up') && !m3.includes('tune-st-down') && !mt.includes('tune-st-up') && !mt.includes('tune-st-down') && m0.slice(-2).join() === 'tune-st-dup,tune-st-del', { m0, m3, mt });
  await stepAct(page, ['actions', 3], 'tune-st-up');
  const mv = (await draft()).actions.map((a) => a.action || 'delay');
  check('0.37.0 Move up changes places with the step before', mv.join() === 'light.turn_on,delay,light.toggle,light.turn_off', mv);
  await stepAct(page, ['actions', 2], 'tune-st-dup');
  const dp = await el(page, (bb, k) => { const a = bb._tuneItemOf(k).draft.actions; return { n: a.length, twin: JSON.stringify(a[2]) === JSON.stringify(a[3]) && a[2] !== a[3] }; }, K);
  check('0.37.0 Duplicate puts a copy of its own straight after it', dp.n === 5 && dp.twin, dp);
  await stepAct(page, ['actions', 3], 'tune-st-del');
  await stepAct(page, ['actions', 2], 'tune-st-del');
  const dl = (await draft()).actions.map((a) => a.action || 'delay');
  check('0.37.0 Delete takes the step out', dl.join() === 'light.turn_on,delay,light.turn_off', dl);
  // deleted, or duplicated, inside Home Assistant's editor (its own menu): none back, or two
  await open(['actions', 2]);
  await until(() => sel(boxOf(['actions', 2])), 5000);
  await answer(boxOf(['actions', 2]), [CFG.actions[2], { action: 'light.toggle', target: { entity_id: 'light.bed_light' } }]);
  await until(async () => ((await draft()).actions.length === 4) || null, 5000);
  await answer(boxOf(['actions', 2]), []);
  await until(async () => ((await draft()).actions.length === 3) || null, 5000);
  const hd = { acts: (await draft()).actions.map((a) => a.action || 'delay'), box: await sel(boxOf(['actions', 2])), lines: await el(page, (bb) => bb._$.drawer.querySelectorAll('.tune .tline').length) };
  check('0.37.0 two back from the editor (duplicated there) are both put in; none back (deleted there) takes the step out and its editor goes', hd.acts.join() === 'light.turn_on,delay,light.toggle' && hd.box === null && hd.lines === 5, hd);
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const rv2 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 Review says steps added and removed step by step, in the words Versions compares with', rv2.some((x) => /^Added action: /.test(x)) && rv2.some((x) => /^Removed action: /.test(x)) && !rv2.some((x) => /Another value/.test(x)), rv2);
  // saved through the one way to change things: what the draft is, one Undo step
  const want = await draft();
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  const sv = await until(() => el(page, (bb) => (bb._undoStack.length && !bb._tune.drafts.size && bb._undoStack[bb._undoStack.length - 1].text) || null), 5000).catch(() => null);
  check('0.37.0 Save writes the draft as it is, the bare template condition as it was read; one Undo step, named Edit', JSON.stringify(fake.autos[uid]) === JSON.stringify(want) && fake.autos[uid].conditions[0] === TPL && /^Edit Porch light: evening/.test(sv || ''), { sv, got: fake.autos[uid] });

  // a step pinned whole: kept by what it is, in the function's layout
  // (0.37.0rc2) the step's own pin is at the right edge of its open editor's foot, as a line's is at the line's
  await stepAct(page, ['triggers', 0], 'tune-st-open');
  await until(() => el(page, (bb, q) => !!bb._$.drawer.querySelector(q) || null, boxOf(['triggers', 0])), 5000);
  const ft = await el(page, (bb, q) => { const f = bb._$.drawer.querySelector(q).closest('.tstep').querySelector('.tstepft'), b = f.lastElementChild; const r = { pin: b.matches('.tpin[data-act="tune-pin"]'), label: b.getAttribute('aria-label') || '' }; if (r.pin) b.click(); return r; }, boxOf(['triggers', 0]));
  await until(() => el(page, (bb, l) => ((bb._layout(l).pins || []).length ? true : null), lid), 5000).catch(() => null);
  await el(page, (bb, q) => { const x = bb._$.drawer.querySelector(q); if (x) x.closest('.tstep').querySelector('[data-act="tune-st-open"]').click(); }, boxOf(['triggers', 0]));
  const SIG = 'trigger|state|binary_sensor.movement_backyard||||';
  const pn = await el(page, (bb, [l, q]) => { const b = bb._$.drawer.querySelector(q).lastElementChild; return { pins: (bb._layout(l).pins || []).map((p) => p.k + '|' + p.sig), step: bb._undoStack[bb._undoStack.length - 1].text, on: b.classList.contains('on'), act: b.dataset.act, label: b.getAttribute('aria-label') }; }, [lid, tline(['triggers', 0])]);
  check('0.37.0 Pin this step keeps the step by what it is (its kind and what it acts on), one layout step; the line\'s pin shows it', ft.pin && /^Pin this step/.test(ft.label) && pn.pins.join() === K + '|' + SIG && /Pin a step or a value/.test(pn.step) && pn.on && (pn.act === 'tune-pins' || /^Unpin this step/.test(pn.label)), { pn, ft });
  // the function's Edit: the pinned step is a module there, and opens to Home Assistant's editor the same way
  await el(page, (bb) => { bb._select(null); return bb._openFnTune(); });
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.mode === 'fn' && bb._$.drawer.querySelector('.tune .tmod')) || null), 6000).catch(() => null);
  const fm = await el(page, (bb) => { const m = bb._$.drawer.querySelector('.tune .tmod'); return !m ? {} : { text: m.querySelector('.tlt').textContent, way: !!m.querySelector('[data-act="tune-st-open"]'), find: !!bb._$.drawer.querySelector('.tune .tfindq'), tab: (bb._$.drawer.querySelector('.itabs [aria-selected="true"]') || {}).textContent.trim() }; });
  check('0.37.0 the function\'s Edit shows a pinned step as a module: its sentence, with the way to open it; and a Find box', /Movement Backyard/.test(fm.text) && fm.way && fm.find && fm.tab === 'Edit', fm);
  await el(page, (bb) => bb._$.drawer.querySelector('.tune .tmod [data-act="tune-st-open"]').click());
  await until(() => sel(boxOf(['triggers', 0])), 5000);
  // picking another entity there changes what the step is: its pin follows it, and comes back when the changes are discarded
  await answer(boxOf(['triggers', 0]), [{ trigger: 'state', entity_id: ['cover.garage_door'], to: 'on' }]);
  const SIG2 = 'trigger|state|cover.garage_door||||';
  const rk = await el(page, (bb, l) => (bb._layout(l).pins || []).map((p) => p.sig), lid);
  check('0.37.0 a pinned step changed into something else in the function\'s Edit (another entity picked) keeps its pin: the pin follows it', rk.join() === SIG2 && /\d changes?/.test(await foot()), { rk, foot: await foot() });
  await el(page, (bb, s) => bb._$.drawer.querySelector(s).closest('.tstep').querySelector('[data-act="tune-st-open"]').click(), boxOf(['triggers', 0]));
  const still = await el(page, (bb) => { const m = bb._$.drawer.querySelector('.tune .tmod'); return m ? m.querySelector('.tlt').textContent : null; });
  check('0.37.0 ... so its module is still there, saying what it is now', /Garage Door/.test(still || ''), still);
  await fbq(page, '.drawer [data-act="tune-discard"]').click();
  const bk = await el(page, (bb, l) => ({ sigs: (bb._layout(l).pins || []).map((p) => p.sig), text: (bb._$.drawer.querySelector('.tune .tmod .tlt') || {}).textContent }), lid);
  check('0.37.0 ... and Discard puts the pin back on what the step was', bk.sigs.join() === SIG && /Movement Backyard/.test(bk.text || ''), bk);

  // Find: a step or a value of any part, pinned from the results
  await el(page, (bb) => { const i = bb._$.drawer.querySelector('.tune .tfindq'); i.focus(); i.value = 'bed light'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); });
  const found = await until(() => el(page, (bb) => { const r = [...bb._$.drawer.querySelectorAll('.tune .tfound .fbrow')]; return r.length ? r.map((x) => ({ text: x.querySelector('.fbrm').textContent.replace(/\s+/g, ' ').trim(), btn: x.querySelector('[data-act="tune-pin"]').textContent.trim(), k: x.querySelector('[data-act="tune-pin"]').dataset.k, sig: x.querySelector('[data-act="tune-pin"]').dataset.sig })) : null; }), 5000).catch(() => null);
  const hit = (found || []).find((x) => x.k === K && /^action\|light\.turn_on/.test(x.sig) && !x.sig.includes('#'));
  check('0.37.0 Find lists the function\'s steps and values that match what is typed, each with the part it is in and a Pin', !!hit && /Bed Light/i.test(hit.text) && /Porch light: evening/.test(hit.text) && hit.btn === 'Pin' && found.every((x) => /bed light/i.test(x.text)), found);
  await el(page, (bb, sig) => [...bb._$.drawer.querySelectorAll('.tune .tfound [data-act="tune-pin"]')].find((x) => x.dataset.sig === sig).click(), hit.sig);
  const p2 = await until(() => el(page, (bb, l) => { const ps = (bb._layout(l).pins || []).map((p) => p.sig); return ps.length === 2 ? { ps, mods: bb._$.drawer.querySelectorAll('.tune .tmod').length, grips: bb._$.drawer.querySelectorAll('.tune .tpinw .tgrip').length, q: bb._$.drawer.querySelector('.tune .tfindq').value } : null; }, lid), 5000).catch(() => null);
  check('0.37.0 ... pinned from there it is a module too (what was typed stays), and with two pinned each has a grip', !!p2 && p2.ps.join() === [SIG, hit.sig].join() && p2.mods === 2 && p2.grips === 2 && p2.q === 'bed light', p2);
  // dragged into order by its grip
  const g = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tpinw')].map((x) => { const r = x.querySelector('.tgrip').getBoundingClientRect(), w = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: w.bottom, top: w.top }; }));
  await page.mouse.move(g[0].x, g[0].y);
  await page.mouse.down();
  await page.mouse.move(g[0].x, g[1].bottom - 3, { steps: 6 });
  const mark = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tpinw')].map((x) => x.className.replace('tpinw', '').trim()).join('|'));
  await page.mouse.up();
  const dg = await until(() => el(page, (bb, l) => { const ps = (bb._layout(l).pins || []).map((p) => p.sig); return ps[1] && !ps[1].startsWith('action') ? { ps, step: bb._undoStack[bb._undoStack.length - 1].text } : null; }, lid), 5000).catch(() => null);
  check('0.37.0 a pinned module is dragged by its grip to where it should go (the place marked as it moves): one layout step', !!dg && dg.ps.join() === [hit.sig, SIG].join() && /Order of pinned/.test(dg.step) && /tdrag\|tdropa/.test(mark), { dg, mark });
  check('0.37.0 Edit: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 Edit: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.0b10) Edit, the rest: a step dragged among the steps beside it; a blueprint automation's "What it does" and Take
// control; a helper's icon; a helper set up through a form in Settings, edited in Home Assistant's own form for it.
// Home Assistant's selector and form are stood in for (they keep what they're handed, the test answers through them).
test('0.37.0 Edit, the rest: a step dragged; a blueprint\'s What it does and Take control; a helper\'s icon; a setup-flow helper in Home Assistant\'s own form', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await page.evaluate(() => { for (const n of ['ha-selector', 'ha-form']) if (!customElements.get(n)) customElements.define(n, class extends HTMLElement {}); });
  const K = 'automation.fb_rest', BP = 'automation.backyard_motion_light', G = 'sensor.fb_warmest';
  const A = [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }, { delay: '00:02:00' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }];
  await addPiece(page, fake, K, { alias: 'Rest', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }, { trigger: 'time', at: '07:00:00' }], conditions: [{ condition: 'state', entity_id: 'cover.garage_door', state: 'closed' }], actions: A }, [lid]);
  fake.entities.get(BP).labels = (fake.entities.get(BP).labels || []).concat(lid);
  const made = await fake._helper('timer', 'create', { name: 'Rest timer', duration: '00:05:00', restore: false });
  const TM = 'timer.' + made.id;
  fake.entities.get(TM).labels = [lid];
  fake.helperEntries.push({ entry_id: 'fbmm1', domain: 'min_max', title: 'Warmest', options: { entity_ids: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'max', round_digits: 1 } });
  fake.entities.set(G, Object.assign({}, fake.entities.get(TM), { entity_id: G, unique_id: 'fbmm1', platform: 'min_max', config_entry_id: 'fbmm1', original_name: 'Warmest', labels: [lid], id: 'r_fbmm1' }));
  await fake.setState(G, '21', { friendly_name: 'Warmest' });
  const asked = [];
  fake.bpSubstitute = (m) => { asked.push(m); if (m.input.no_motion_wait === 'bad') throw Object.assign(new Error('Missing input'), { code: 'unknown_error' }); return { substituted_config: { triggers: [{ trigger: 'state', entity_id: m.input.motion_entity, from: 'off', to: 'on' }], actions: [{ action: 'light.turn_on', target: m.input.light_target }, { delay: m.input.no_motion_wait }], mode: 'restart' } }; };
  await el(page, (bb) => { bb._store.changed('reg'); bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (bb, ks) => (bb._model && ks.every((k) => bb._model.nodes.has(k))) || null, [K, BP, TM, G]), 8000);
  await el(page, (bb) => { bb._undoStack = []; bb._redoStack = []; bb._renderUndo(); });
  const P = (x) => JSON.stringify(x);
  const foot = () => el(page, (bb) => bb._$.drawer.querySelector('.tfoot').textContent.replace(/\s+/g, ' ').trim());
  const draftOf = (k) => el(page, (bb, key) => bb._tuneItemOf(key).draft, k);
  const answer = (q, value, touch = true) => el(page, (bb, [s, v, t]) => { const b = bb._$.drawer.querySelector(s), e = b && b.firstElementChild; if (!e) return false; if (t) e.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); e.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true })); return true; }, [q, value, touch]);

  // ---- a step dragged by its grip among the steps of its list
  await editBox(page, K);
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const grips = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const g = x.querySelector('.tsgrip'), r = g && g.getBoundingClientRect(), w = x.getBoundingClientRect(); return { key: x.dataset.key, grip: !!g, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, top: w.top, bottom: w.bottom }; }));
  const ga = grips.filter((g) => /^\["actions"/.test(g.key));
  check('0.37.0 (b10) a step with others beside it has a grip; one alone in its list (the only condition) has none', ga.length === 3 && ga.every((g) => g.grip) && grips.find((g) => g.key === P(['triggers', 0])).grip && grips.find((g) => g.key === P(['conditions', 0])).grip === false, grips);
  await page.mouse.move(ga[0].x, ga[0].y);
  await page.mouse.down();
  await page.mouse.move(ga[0].x, ga[2].bottom - 3, { steps: 6 });
  const mark = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => (x.classList.contains('tdrag') ? 'drag' : x.classList.contains('tdropa') ? 'after' : x.classList.contains('tdropb') ? 'before' : '-')).join());
  await page.mouse.up();
  const moved = (await draftOf(K)).actions.map((a) => a.action || 'delay');
  check('0.37.0 (b10) dragged by its grip to the end of its list (where it will go marked as it moves), the step is there in the unsaved changes; the trigger is no place to drop it', moved.join() === 'delay,light.turn_off,light.turn_on' && mark === '-,-,-,drag,-,after' && /change/.test(await foot()), { moved, mark });
  // ... and only among the steps of its own list: over a trigger (which has a grip of its own), nothing is marked and nothing moves
  const g2 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tline')].map((x) => { const g = x.querySelector('.tsgrip'), r = g && g.getBoundingClientRect(), w = x.getBoundingClientRect(); return { key: x.dataset.key, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, mid: w.top + w.height / 2 }; }));
  const from = g2.find((g) => /^\["actions",1\]/.test(g.key)), trig = g2.find((g) => /^\["triggers",0/.test(g.key));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, trig.mid, { steps: 6 });
  const mark2 = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.tune .tgrp[data-key="triggers"] .tline')].some((t) => t.classList.contains('tdropa') || t.classList.contains('tdropb')));
  await page.mouse.up();
  check('0.37.0 (b10) a step is dragged only among the steps of its own list: over the trigger nothing is marked, and let go there nothing moves', !mark2 && (await draftOf(K)).actions.map((x) => x.action || 'delay').join() === moved.join() && (await draftOf(K)).triggers[0].trigger === 'state', { mark2, now: (await draftOf(K)).actions });
  await el(page, (bb) => bb._tuneDiscard());

  // ---- a blueprint automation: what it does with its inputs, and Take control
  await editBox(page, BP);
  const b0 = await until(() => el(page, (bb) => { const s = bb._$.drawer.querySelector('.tune .tbpd'); return s && s.querySelector('.tline') ? { heads: [...s.querySelectorAll('.tbph')].map((x) => x.textContent), lines: [...s.querySelectorAll('.tline .tlt')].map((x) => x.textContent), ctl: s.querySelectorAll('.tline input, .tline select, .tline [data-act="tune-pin"], .tline [data-act="tune-step"], .tline [data-act="tune-st-open"], .tsgrip').length, take: (s.querySelector('[data-act="tune-bp-ask"]') || {}).textContent, lead: bb._$.drawer.querySelector('.tune .tleadl').textContent } : null; }), 8000).catch(() => null);
  check('0.37.0 (b10) a blueprint automation says What it does under its inputs: the blueprint filled in by Home Assistant, as sentences, nothing in them to change', !!b0 && b0.heads.join() === 'When,Then' && b0.lines.length === 3 && /Wait/.test(b0.lines[2]) && b0.ctl === 0 && /Take control/.test(b0.take) && /Change its inputs/.test(b0.lead) && asked.length === 1, { b0, asked: asked.length });
  // an input changed: what it does is read again with it
  const n0 = asked.length;
  await el(page, (bb, [k, p]) => { const t = bb._tuneItemOf(k); bb._tuneSet(t, bb._tuneFieldOf(t, p), 300); }, [BP, JSON.stringify(['use_blueprint', 'input', 'no_motion_wait'])]);
  const b1 = await until(() => el(page, (bb) => { const l = [...bb._$.drawer.querySelectorAll('.tune .tbpd .tline .tlt')].map((x) => x.textContent); return /5 min/.test(l[2] || '') ? l : null; }), 6000).catch(() => null);
  check('0.37.0 (b10) an input changed: What it does is read again with it, a moment after', !!b1 && asked.length === n0 + 1 && asked[asked.length - 1].input.no_motion_wait === 300, { b1, n: asked.length });
  // Take control: asked first, then the automation saved as what the blueprint makes of its inputs now, its name kept
  await fbq(page, '.drawer .tune [data-act="tune-bp-ask"]').click();
  const ask = await el(page, (bb) => { const a = bb._$.drawer.querySelector('.tune .tbpask'); return a ? { text: a.querySelector('.tnote').textContent, go: !!a.querySelector('[data-act="tune-bp-take"]:not([disabled])'), cancel: !!a.querySelector('[data-act="tune-bp-ask"]') } : null; });
  check('0.37.0 (b10) Take control asks first, saying what it means (no longer tied to the blueprint, unsaved input changes included, Undo puts it back)', !!ask && /no longer tied to the blueprint/.test(ask.text) && /Undo/.test(ask.text) && ask.go && ask.cancel && !!fake.autos['4001'].use_blueprint, ask);
  await fbq(page, '.drawer .tune [data-act="tune-bp-take"]').click();
  const tk = await until(() => el(page, (bb) => (bb._undoStack.length && bb._dw.is('tune') && bb._$.drawer.querySelector('.tune .tgrp .tline [data-act="tune-st-open"]') ? { step: bb._undoStack[bb._undoStack.length - 1].text, groups: bb._$.drawer.querySelectorAll('.tune .tgrp').length, bpd: !!bb._$.drawer.querySelector('.tune .tbpd'), toast: bb._$.toast.textContent } : null)), 8000).catch(() => null);
  const st = fake.autos['4001'];
  check('0.37.0 (b10) Take control saves what the blueprint made of its inputs (the unsaved one included) as the automation\'s own steps, its id and name kept, the blueprint let go', !!st && !st.use_blueprint && st.id === '4001' && typeof st.alias === 'string' && st.alias.length > 0 && st.actions[1].delay === 300 && st.mode === 'restart' && st.triggers.length === 1, st);
  check('0.37.0 ... one Undo step named for it, and its Edit opens again with its steps to change', !!tk && /Take control of/.test(tk.step) && tk.groups === 3 && !tk.bpd && /an automation of its own now/.test(tk.toast), tk);
  await el(page, (bb) => bb._undo());
  await until(() => (fake.autos['4001'].use_blueprint ? true : null), 6000).catch(() => null);
  check('0.37.0 ... and Undo puts the blueprint back, with the inputs it had', !!fake.autos['4001'].use_blueprint && fake.autos['4001'].use_blueprint.input.no_motion_wait !== 300 && !fake.autos['4001'].actions, fake.autos['4001']);
  // a blueprint's input shown with Home Assistant's own picker: handed a copy, and nothing it says before a touch is an edit
  await el(page, (bb) => bb._closeDrawer());
  await editBox(page, BP);
  const bsel = `.tune .selbox[data-bp='${BP}|${JSON.stringify(['use_blueprint', 'input', 'light_target'])}']`;
  await until(() => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s); return (b && b.firstElementChild && b.firstElementChild.localName === 'ha-selector') || null; }, bsel), 8000);
  const own = await el(page, (bb, [s, k]) => { const e = bb._$.drawer.querySelector(s).firstElementChild, t = bb._tuneItemOf(k); return e.value !== t.draft.use_blueprint.input.light_target && JSON.stringify(e.value) === JSON.stringify(t.draft.use_blueprint.input.light_target); }, [bsel, BP]);
  await answer(bsel, { entity_id: 'light.kitchen_lights' }, false);
  const quiet = await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base; }, BP);
  await answer(bsel, { entity_id: 'light.kitchen_lights' });
  check('0.37.0 (b10) a blueprint\'s input in Home Assistant\'s own picker: handed a copy, what the picker says before a touch is no edit, and after one it is', own && quiet && (await draftOf(BP)).use_blueprint.input.light_target.entity_id === 'light.kitchen_lights' && /1 change/.test(await foot()), { own, quiet });
  await el(page, (bb) => bb._tuneDiscard());

  // ---- a helper's icon, with Home Assistant's own icon picker
  await el(page, (bb, k) => { bb._closeDrawer(); bb._select(null); const e = bb._els.get(k); e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true })); }, TM);
  const dbl = await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur ? { key: bb._tune.cur.items[0].key, sel: bb._sel } : null)), 8000).catch(() => null);
  check('0.37.0 (b10) a double-click on a helper opens its Edit, as on an automation', !!dbl && dbl.key === TM && dbl.sel === TM, dbl);
  const hbtn = await el(page, (bb) => { const b = bb._$.drawer.querySelector('.iacts [data-act="edit"]'); return b ? { text: b.textContent.trim(), cls: b.className, title: b.title, aria: b.getAttribute('aria-label') } : null; });
  check('0.37.0 (b10) a helper with an Edit tab has Home Assistant\'s own dialog as Open in Home Assistant: named so, said in full, not the main button', !!hbtn && hbtn.text === 'Home Assistant' && hbtn.title === 'Open in Home Assistant' && hbtn.aria === 'Open in Home Assistant' && /fbb-ha/.test(hbtn.cls) && !/fbb-primary/.test(hbtn.cls), hbtn);
  await editBox(page, TM);
  const isel = `.tune .selbox[data-bp='${TM}|${JSON.stringify(['icon'])}']`;
  await until(() => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s); return (b && b.firstElementChild && b.firstElementChild.localName === 'ha-selector') || null; }, isel), 8000);
  const ic0 = await el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s), e = b.firstElementChild; return { sel: Object.keys(e.selector)[0], label: b.closest('.tfld').querySelector('.fbl').textContent, lead: bb._$.drawer.querySelector('.tune .tleadl').textContent }; }, isel);
  await answer(isel, 'mdi:timer-sand');
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => ((fake.helperLists.timer.find((x) => x.id === made.id) || {}).icon === 'mdi:timer-sand' ? true : null), 6000).catch(() => null);
  check('0.37.0 (b10) a helper has its icon among its settings, with Home Assistant\'s own icon picker; saved with the rest through its own update', ic0.sel === 'icon' && ic0.label === 'Icon' && /as in its Home Assistant dialog/.test(ic0.lead) && fake.helperLists.timer.find((x) => x.id === made.id).icon === 'mdi:timer-sand' && fake.helperLists.timer.find((x) => x.id === made.id).duration === '00:05:00', { ic0, item: fake.helperLists.timer.find((x) => x.id === made.id) });
  await until(() => el(page, (bb) => (!bb._tuneDirty(bb._tune.cur.items[0])) || null), 5000);
  await answer(isel, '');
  check('0.37.0 ... and cleared in the picker it is no icon (never an empty one)', !('icon' in (await draftOf(TM))) && /1 change/.test(await foot()), await draftOf(TM));
  await el(page, (bb) => bb._tuneDiscard());

  // ---- a helper set up through a form in Settings: Home Assistant's own options form for it
  const tabs = await el(page, (bb, k) => { bb._select(k); bb._inspShow(); return bb._inspTabsOf(bb._model.nodes.get(k)); }, G);
  await editBox(page, G);
  const fsel = `.tune .selbox[data-form='${G}']`;
  await until(() => el(page, (bb, s) => { const b = bb._$.drawer.querySelector(s); return (b && b.firstElementChild && b.firstElementChild.localName === 'ha-form') || null; }, fsel), 8000);
  const f0 = await el(page, (bb, [s, k]) => { const e = bb._$.drawer.querySelector(s).firstElementChild, t = bb._tuneItemOf(k); return { names: (e.schema || []).map((x) => x.name), data: JSON.parse(JSON.stringify(e.data)), copy: e.data !== t.draft, label: e.computeLabel({ name: 'round_digits' }), lv: typeof e.localizeValue, lead: bb._$.drawer.querySelector('.tune .tleadl').textContent, try: !!bb._$.drawer.querySelector('[data-act="tune-try"]'), kind: t.kind }; }, [fsel, G]);
  check('0.37.0 (b10) a helper set up through a form in Settings has an Edit tab: Home Assistant\'s own options form for it, with the form\'s fields and a copy of what they hold', tabs.includes('tune') && f0.kind === 'entry' && f0.names.join() === 'entity_ids,type,round_digits' && f0.data.type === 'max' && f0.data.round_digits === 1 && f0.copy && f0.label === 'Round digits' && f0.lv === 'function' && /own form/.test(f0.lead) && !f0.try, { tabs, f0 });
  check('0.37.0 ... reading the form opened its options flow and gave it up again: nothing left open', Object.keys(fake._hlpFlows || {}).length === 0 && /Nothing changed yet/.test(await foot()), Object.keys(fake._hlpFlows || {}));
  await answer(fsel, { entity_ids: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'min', round_digits: 1 }, false);
  const fq = await el(page, (bb, k) => { const t = bb._tuneItemOf(k); return t.draft === t.base; }, G);
  await answer(fsel, { entity_ids: ['sensor.kitchen_temp', 'sensor.outside_temperature'], type: 'min', round_digits: 1 });
  await fbq(page, '.drawer .tfoot [data-act="tune-review"]').click();
  const frv = await el(page, (bb) => [...bb._$.drawer.querySelectorAll('.trev li:not(.trimp)')].map((x) => x.textContent));
  check('0.37.0 (b10) what the form says before a touch is no edit; a change made in it is the unsaved change, said in Review', fq && (await draftOf(G)).type === 'min' && frv.length === 1 && /Type/.test(frv[0]) && /max/.test(frv[0]) && /min/.test(frv[0]), { fq, frv });
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  const fs = await until(() => el(page, (bb) => (bb._undoStack.length && /Edit Warmest/.test(bb._undoStack[bb._undoStack.length - 1].text) ? bb._undoStack[bb._undoStack.length - 1].text : null)), 8000).catch(() => null);
  const opt = () => fake.helperEntries.find((e) => e.entry_id === 'fbmm1').options;
  check('0.37.0 (b10) Save answers the helper\'s own options form with it (through the gateway): one Undo step', !!fs && opt().type === 'min' && opt().round_digits === 1 && opt().entity_ids.length === 2, { fs, opt: opt() });
  await el(page, (bb) => bb._undo());
  await until(() => (opt().type === 'max' ? true : null), 6000).catch(() => null);
  check('0.37.0 ... and Undo answers it with what it had', opt().type === 'max', opt());
  // the function's own Edit doesn't open every helper's form
  await el(page, (bb) => { bb._select(null); return bb._openFnTune(); });
  await until(() => el(page, (bb) => (bb._dw.is('tune') && bb._tune.cur && bb._tune.cur.mode === 'fn') || null), 8000);
  check('0.37.0 (b10) the function\'s own Edit reads no helper\'s form (that would open its options flow): a setup-flow helper is edited in its own panel', await el(page, (bb, k) => !bb._tune.cur.items.some((t) => t.key === k || t.kind === 'entry'), G), null);
  check('0.37.0 Edit, the rest: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 Edit, the rest: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 Template Studio, mended: the template Explain was on is the one replaced; an unsaved template is kept; a new name is saved; what to look at in Custom Jinja', async ({ browser, fake }) => {
  const C = require('../tpl/corpus.json');
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  fake.autos[cfgId].actions.push({ action: 'persistent_notification.create', data: { message: C.trap_attr_math } });
  fake.autos[cfgId].actions.push({ action: 'persistent_notification.create', data: { title: C.is_state_list } });
  delete fake.autoByEntity[autoKey];
  await el(page, (b) => b._store.changed('cfg:'));
  page.allowFail = [/render_template|templates are rendered/];

  // ---- Explain on one template of several (as Home health and Edit open it), then Edit as Jinja
  await el(page, (b, k) => b._txFromBox(k), autoKey);
  await until(() => el(page, (b) => (b._tx && b._tx.sources.length >= 2) || null), 8000);
  await el(page, (b, [k, t]) => { const one = b._tx.sources.find((s) => s.template === t); b._txOpen({ key: k, name: b._nameOf(k), sources: [one] }); }, [autoKey, C.is_state_list]);
  await fbq(page, '.txdlg [data-act="tx-custom"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  await until(() => el(page, (b) => (b._tsw && b._tsw.autoCfg) || null), 8000);
  const at = await el(page, (b) => { const s = b._$.page.querySelector('select[name="tw_place"]'); return { picked: s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].textContent : '', of: b._tsw.placeOf && b._tsw.placeOf.template, why: b._$.page.querySelector('#fbdlgwhy').textContent }; });
  check('0.37.0 (rc2) from Explain on one template of several, the studio has that template picked to replace, not the automation\'s first',
    at.picked.includes("is_state('light.porch'") && at.of === C.is_state_list && at.why === '', at);
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(C.nested_fn);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || (b._tsw && b._tsw.err) || null), 10000);
  const acts = fake.autos[cfgId].actions.map((a) => a.data || {});
  check('0.37.0 (rc2) ... and Save replaces it at once, with nothing to pick again; the other template is as it was',
    acts.some((d) => d.title === C.nested_fn) && acts.some((d) => d.message === C.trap_attr_math) && !(await el(page, (b) => b._tsw && b._tsw.err)), { acts, err: await el(page, (b) => b._tsw && b._tsw.err) });

  // ---- Custom Jinja: what to look at is set out as in Explain; a label beside its box; a failed save looks like one
  await openFn(page, /garage/i);
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.trap_attr_math);
  await fbq(page, '.twdlg .txtrap').first().waitFor({ timeout: 8000 });
  const look = await el(page, (b) => {
    const p = b._$.page, trap = p.querySelector('.txtrap'), sev = trap.querySelector('.txsev'), lab = p.querySelector('input[name="tw_cyaml"]').closest('label');
    b._tsw.err = 'Not saved'; b._twDraw();
    const aval = p.querySelector('.aval');
    return { border: getComputedStyle(trap).borderTopStyle, sev: getComputedStyle(sev).color, text: getComputedStyle(trap.lastElementChild).color, said: trap.textContent, dir: getComputedStyle(lab).flexDirection, err: getComputedStyle(aval).color, q: getComputedStyle(p.querySelector('.twq')).color };
  });
  check('0.37.0 (rc2) Custom Jinja\'s traps are boxed and colored as Explain\'s are (an attribute in a sum is one of them)', look.border === 'solid' && look.sev !== look.text && /gives none while/.test(look.said), look);
  check('0.37.0 (rc2) a checkbox sits beside its words, and a failed save is in the error color', look.dir === 'row' && look.err !== look.q, look);

  // ---- an unsaved template is kept: across Try in sandbox (with a way back), and across another page
  await el(page, (b) => b._twOpen({ goal: 'value' }));
  await el(page, (b) => { b._twSet((s) => { s.src = { by: 'entity', id: 'cover.garage_door' }; s.combine = 'text'; }); b._tsw.name = 'Draft door words'; b._twDraw(); });
  await until(() => el(page, (b) => !!b._twMade() || null), 5000);
  const flat = await el(page, (b) => ({ sh: b._$.page.scrollHeight, ch: b._$.page.clientHeight, done: b._$.page.querySelectorAll('.twdone').length }));
  check('0.37.0 (rc2) the page is as tall as its frame: the marks for answered questions don\'t stretch it', flat.done > 1 && flat.sh <= flat.ch + 1, flat);
  await fbq(page, '.twdlg [data-act="tw-sandbox"]').click();
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng) || null), 10000);
  const inSbx = await el(page, (b) => ({ page: !!b._page, back: !!b._$.drawer.querySelector('.dhead [data-act="tw-back"]'), held: !!b._twHeld }));
  if (inSbx.back) await fbq(page, '.drawer .dhead [data-act="tw-back"]').click(); else await el(page, (b) => { b._closeDrawer(); b._showPage({ page: 'studio', parts: [] }); });
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  const backAt = await el(page, (b) => ({ name: b._tsw.name, id: b._tsw.spec && b._tsw.spec.src.id, combine: b._tsw.spec && b._tsw.spec.combine, sbx: b._sbxOn() }));
  check('0.37.0 (rc2) Try in sandbox keeps the template: the sandbox has a way back, and the studio is as it was left',
    !inSbx.page && inSbx.back && inSbx.held && backAt.name === 'Draft door words' && backAt.id === 'cover.garage_door' && backAt.combine === 'text' && !backAt.sbx, { inSbx, backAt });
  await el(page, (b) => b._showPage({ page: 'home', parts: [] }));
  await el(page, (b) => b._showPage({ page: 'studio', parts: [] }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  const again = await el(page, (b) => ({ name: b._tsw.name, toast: (b._$.toast && b._$.toast.textContent) || '' }));
  await el(page, (b) => b._twOpen({}));
  const fresh = await el(page, (b) => ({ spec: b._tsw.spec, held: b._twHeld }));
  check('0.37.0 (rc2) ... and across another page, with Start over; asked for anew, the studio is empty',
    again.name === 'Draft door words' && /unsaved template is back/.test(again.toast) && /Start over/.test(again.toast) && fresh.spec === null && fresh.held === null, { again, fresh });

  // ---- a helper's new name is saved with its Update
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Garage door open');
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const madeId = 'binary_sensor.garage_door_open';
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, madeId), 15000);
  const held0 = await el(page, (b) => b._twHeld);
  await el(page, (b, k) => b._twFromHelper({ key: k, name: 'Garage door open' }), madeId);
  await until(() => el(page, (b) => (b._tsw && b._tsw.key && b._tsw.on) || null), 8000);
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Garage is open');
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const named = await el(page, async (b, k) => { await b._regNow(); return (b._entMap.get(k) || {}).name; }, madeId);
  await el(page, (b) => b._undo());
  await until(() => el(page, async (b, k) => { await b._regNow(); return (b._entMap.get(k) || {}).name !== 'Garage is open' || null; }, madeId), 10000);
  check('0.37.0 (rc2) a saved studio leaves nothing kept; a helper\'s new name is saved with its Update, and Undo takes it back', held0 === null && named === 'Garage is open', { held0, named });
  // ---- a template helper's Edit tab leads to the studio
  await el(page, (b, k) => { b._select(k); return b._openTune(b._model.nodes.get(k)); }, madeId);
  const link = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.tune .ttpl'); return x ? [...x.querySelectorAll('[data-act]')].map((y) => y.dataset.act) : null; }), 10000).catch(() => null);
  if (link) await fbq(page, '.drawer .tune .ttpl [data-act="tw-from-box"]').click();
  await until(() => el(page, (b, k) => (b._tsw && b._tsw.key === k && b._page && b._page.page === 'studio') || null, madeId), 10000).catch(() => null);
  check('0.37.0 (rc2) a template helper\'s Edit tab has the way to Template Studio and to Explain, above Home Assistant\'s own form',
    JSON.stringify(link) === JSON.stringify(['tw-from-box', 'ts-inspect']) && (await el(page, (b, k) => !!b._tsw && b._tsw.key === k && b._tsw.goal === 'yesno', madeId)), link);
  await el(page, (b) => { if (b._page) b._pageToBoard(); });
  check('0.37.0 (rc2) nothing unknown asked', fake.unknown.length === 0, { unknown: fake.unknown });
  await ctx.close();
});

test('0.37.0 Template Studio on a phone: the live value stays in sight while the questions scroll', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  page.allowFail = [/render_template|templates are rendered|start_preview|template preview/];
  await el(page, (b) => b._twOpen({ goal: 'count' }));
  await el(page, (b) => { b._twSet((s) => { s.src = { by: 'domain', domain: 'light' }; }); });
  await until(() => el(page, (b) => !!b._twMade() || null), 5000);
  const m = await el(page, async (b) => {
    const p = b._$.page, now = p.querySelector('.twnowbox');
    const tall = p.scrollHeight > p.clientHeight + 200;
    p.scrollTop = 600;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = now.getBoundingClientRect(), pr = p.getBoundingClientRect();
    return { tall, top: Math.round(r.top - pr.top), bottom: Math.round(r.bottom - pr.top), scrolled: p.scrollTop, head: getComputedStyle(now.querySelector('.tsphead')).display, h: Math.round(r.height) };
  });
  check('0.37.0 (rc2) on a phone the value is pinned to the top of the page as it scrolls, as one slim bar',
    m.tall && m.scrolled > 300 && m.top >= -1 && m.top <= 2 && m.bottom > 20 && m.head === 'none', m);
  await ctx.close();
});

test('0.37.0 Template Studio, wider: Explain beside Custom Jinja with its fixes, the goals in groups, the helper made for a goal, back to the questions, values typed for a run, Home Assistant\'s pickers', async ({ browser, fake }) => {
  const C = require('../tpl/corpus.json'), PRESETS = require('../tpl/presets.json');
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  await openFn(page, /garage/i);
  page.allowFail = [/render_template|templates are rendered|start_preview|template preview/];

  // ---- the goals under what they give
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
  const groups = await el(page, (b) => [...b._$.page.querySelectorAll('.twdlg .twgg')].map((g) => [g.querySelector('.twggh').textContent, g.querySelectorAll('.twgoal').length]));
  check('0.37.0 (rc2) the fourteen goals are four short lists, by what they give', JSON.stringify(groups) === JSON.stringify([['Yes or no', 4], ['A number', 3], ['Words', 3], ['A time', 4]]), groups);

  // ---- Custom Jinja: what Explain says of it, beside it, with the fix
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.trap_attr_math);
  await fbq(page, '.twdlg .txin [data-act="tw-fix"]').first().waitFor({ timeout: 8000 }).catch(() => null);
  const side = await el(page, (b) => { const p = b._$.page.querySelector('.twdlg .txin'); if (!p) return {}; return { sum: (p.querySelector('.txsum') || {}).textContent || '', steps: p.querySelectorAll('.txsteps li').length, traps: b._tsw.cx.traps.filter((t) => t.id === 'attr_math').length, twice: !!b._$.page.querySelector('.twdlg .twtplbox .twcode'), left: b._$.page.querySelectorAll('.twdlg .twout .txtrap').length }; });
  check('0.37.0 (rc2) Custom Jinja has Explain beside it (the sentence, each step, what to look at), not the template written out again',
    /color_temp attribute of .* divided by 2/.test(side.sum) && side.steps >= 1 && side.traps === 1 && !side.twice && side.left === 0, side);
  if (side.sum) await fbq(page, '.twdlg .txin [data-act="tw-fix"]').first().click();
  await until(() => el(page, (b, t) => (b._tsw.customState === t && b._tsw.cx.parsed && b._tsw.cx.parsed.source === t) || null, C.attr_math_fixed), 8000).catch(() => null);
  const fixed = await el(page, (b) => ({ state: b._tsw.customState, traps: !b._tsw.cx ? -1 : b._tsw.cx.traps.filter((t) => t.id === 'attr_math').length, box: b._$.page.querySelector('.twdlg textarea[name="tw_cstate"]').value }));
  check('0.37.0 (rc2) ... and a trap\'s fix is made to the template being written, in its box too', fixed.state === C.attr_math_fixed && fixed.traps === 0 && fixed.box === C.attr_math_fixed, fixed);

  // ---- back to the questions: with what was written when they make it; else it stays Jinja, and says so
  const spec = PRESETS.count_open_label.spec;
  const text = await el(page, (b, sp) => { b._twOpen({ spec: sp }); return b._twMade().state; }, spec);
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), text);
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await until(() => el(page, (b) => (b._tsw.mode === 'guided' && !!b._tsw.goal) || null), 8000).catch(() => null);
  const read = await el(page, (b) => ({ mode: b._tsw.mode, goal: b._tsw.goal, by: b._tsw.spec && b._tsw.spec.src.by, id: b._tsw.spec && b._tsw.spec.src.id }));
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.namespace);
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await until(() => el(page, (b) => /still under Custom Jinja/.test((b._$.toast || {}).textContent || '') || null), 8000).catch(() => null);
  const stays = await el(page, (b) => ({ mode: b._tsw.mode, kept: b._tsw.customState, toast: (b._$.toast || {}).textContent || '' }));
  check('0.37.0 (rc2) Guided builder from Custom Jinja reads the template into answers when the questions make it; one they don\'t is kept under Custom Jinja, and says so',
    read.mode === 'guided' && read.goal === 'count' && read.by === 'label' && read.id === 'windows' && stays.mode === 'guided' && stays.kept === C.namespace && /still under Custom Jinja/.test(stays.toast), { read, stays });

  // ---- Explain: what only a run gives it, typed
  await el(page, (b) => { if (b._page) b._pageToBoard(); });
  await el(page, (b, t) => b._txOpen({ template: t }), C.trigger);
  await fbq(page, '.txdlg .txneed [data-act="tx-vars-type"]').waitFor({ timeout: 8000 });
  const need0 = await el(page, (b) => ({ needs: b._tx.ex.needs, said: b._$.modal.querySelector('.txneed').textContent, run: !!b._$.modal.querySelector('[data-act="tx-vars-run"]'), probe: JSON.stringify(b._tx.ex.steps).includes('"run":true') }));
  await fbq(page, '.txdlg .txneed [data-act="tx-vars-type"]').click();
  await fbq(page, '.txdlg textarea[name="txvars"]').waitFor({ timeout: 5000 });
  const start = await fbq(page, '.txdlg textarea[name="txvars"]').inputValue();
  await fbq(page, '.txdlg textarea[name="txvars"]').fill('{ "trigger": { "to_state": { "state": "open" } } }');
  await until(() => el(page, (b) => (b._tx.vars && b._tx.vars.trigger && !JSON.stringify(b._tx.ex.steps).includes('"run":true')) || null), 8000).catch(() => null);
  const need1 = await el(page, (b) => ({ vars: b._tx.vars, note: b._$.modal.querySelector('.txneed').textContent, run: JSON.stringify(b._tx.ex.steps).includes('"run":true') }));
  check('0.37.0 (rc2) Explain says what a template needs from a run (trigger), and takes values typed for it: its steps are then worked out',
    JSON.stringify(need0.needs) === '["trigger"]' && /It reads trigger/.test(need0.said) && !need0.run && need0.probe && /"to_state"/.test(start)
    && need1.vars.trigger.to_state.state === 'open' && /Using the values you typed/.test(need1.note) && !need1.run, { need0, start, need1 });
  await el(page, (b) => b._closeModal());

  // ---- Home Assistant's own pickers once it has them (a stand-in here): nothing it says before it's touched is an answer
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  await el(page, (b) => b._twOpen({ goal: 'number' }));
  await el(page, (b) => b._twBy('entities'));
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_pick_many"] ha-selector') || null), 8000).catch(() => null);
  const pk = await el(page, (b) => {
    const box = b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_pick_many"]'), sel = box && box.firstElementChild;
    if (!sel) return null;
    const say = (v) => sel.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true }));
    say(['sensor.a']);
    const early = JSON.stringify(b._tsw.spec.src.ids);
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const given = ['counter.filter_countdown', 'input_number.garage_minutes'];
    say(given);
    given.push('x.mutated');
    return { selector: sel.selector, early, ids: b._tsw.spec.src.ids, chips: b._$.page.querySelectorAll('.twdlg [data-act="tw-ent"]').length };
  });
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .twbetter') || null), 5000).catch(() => null);
  const better = await el(page, (b) => { const x = b._$.page.querySelector('.twdlg .twbetter [data-act="tw-better"]'); return x ? x.dataset.v : null; });
  check('0.37.0 (rc2) entities are picked in Home Assistant\'s picker: what it says before it is touched is no answer, after it is, kept as a copy',
    !!pk && pk.selector.entity.multiple === true && pk.early === '[]' && JSON.stringify(pk.ids) === JSON.stringify(['counter.filter_countdown', 'input_number.garage_minutes']) && pk.chips === 0, pk);
  check('0.37.0 (rc2) a number from several sensors: Home Assistant has a helper made for that, said with the way to it', better === 'min_max', better);
  // Custom Jinja, trigger-based: Home Assistant's own trigger editor, any trigger it has
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t, customYaml: true }), C.attr_math_fixed);
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_trigs"] ha-selector') || null), 8000).catch(() => null);
  const tr = await el(page, (b) => {
    const box = b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_trigs"]'), sel = box && box.firstElementChild;
    if (!sel) return null;
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    sel.dispatchEvent(new CustomEvent('value-changed', { detail: { value: [{ trigger: 'zone', entity_id: 'person.a', zone: 'zone.home', event: 'enter' }] }, bubbles: true, composed: true }));
    return { selector: sel.selector, made: b._twMade().triggers, yaml: b._twHelper().yaml };
  });
  check('0.37.0 (rc2) Custom Jinja, trigger-based: the triggers are Home Assistant\'s own editor\'s, written into the YAML as it gave them',
    !!tr && !!tr.selector.trigger && tr.made.length === 1 && tr.made[0].trigger === 'zone' && /trigger: zone/.test(tr.yaml) && /zone: zone\.home/.test(tr.yaml), tr);
  // a switch's action: an entity and its action, or Home Assistant's own action editor for more steps
  await el(page, (b) => { b._twOpen({ goal: 'above' }); b._twSet((s) => { s.src = { by: 'entity', id: 'counter.filter_countdown' }; }); b._twAct2('kind', { dataset: { v: 'switch' } }); b._twActSet('turn_on', 'id', 'input_boolean.filter_due'); });
  await fbq(page, '.twdlg [data-act="tw-act-steps"][data-v="turn_on"]').waitFor({ timeout: 8000 });
  await fbq(page, '.twdlg [data-act="tw-act-steps"][data-v="turn_on"]').click();
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_araw_turn_on"] ha-selector') || null), 8000).catch(() => null);
  const ac = await el(page, (b) => {
    const box = b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_araw_turn_on"]'), sel = box && box.firstElementChild;
    if (!sel) return null;
    const first = JSON.parse(JSON.stringify(sel.value || null));
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    sel.dispatchEvent(new CustomEvent('value-changed', { detail: { value: [...(first || []), { delay: '00:00:05' }] }, bubbles: true, composed: true }));
    return { selector: sel.selector, first, flow: b._twHelper().flow.turn_on };
  });
  check('0.37.0 (rc2) More steps on an action opens Home Assistant\'s action editor on what the entity and its action made; its steps are the helper\'s',
    !!ac && !!ac.selector.action && Array.isArray(ac.first) && ac.first.length === 1 && /input_boolean\.turn_on/.test(JSON.stringify(ac.first)) && ac.flow.length === 2 && ac.flow[1].delay === '00:00:05', ac);
  check('0.37.0 (rc2) nothing unknown asked', fake.unknown.length === 0, { unknown: fake.unknown });
  await ctx.close();
});

test('0.37.0 Pause and Resume stand on something defined: all on, the board\'s own Pause, or what a saved version says; anything else is partly on', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await el(page, (b) => b._data.ui.current);
  const autos = await el(page, (b) => [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key));
  const btnNow = () => el(page, (b) => ({ text: b._$.pause.textContent.trim(), menu: b._$.pause.getAttribute('aria-haspopup'), title: b._$.pause.title, paused: b._layout(b._data.ui.current).paused || null }));
  const says = async (re) => (await until(async () => { const x = await btnNow(); return re.test(x.text) ? x : null; }, 10000).catch(() => null)) || btnNow();
  const menuNow = async () => { await fbq(page, '[data-act="pause"]').click(); return until(() => el(page, (b) => (b._menuEl ? { title: (b._menuEl.querySelector('.mtitle') || {}).textContent, acts: [...b._menuEl.querySelectorAll('[data-act]')].map((x) => x.dataset.act), words: [...b._menuEl.querySelectorAll('[data-act]')].map((x) => x.textContent.trim()) } : null)), 5000); };
  const onOff = async () => { const st = await states(page, autos); return autos.map((id) => (st[id] === 'on' ? 1 : 0)).join(''); };
  const all = await btnNow();
  check('0.37.0 with every automation on the button is Pause, a plain button', autos.length === 3 && all.text === 'Pause' && !all.menu, { all, autos });
  await fake.setState(autos[0], 'off');
  const part = await says(/Partly on/);
  check('0.37.0 one turned off by hand, with no version saved: the function is partly on, in no defined arrangement, and the button opens the choices', part.text === 'Partly on' && part.menu === 'menu' && /2 of 3 automations are on/.test(part.title) && !part.paused, part);
  const m1 = await menuNow();
  check('0.37.0 ... turn on the one that is off, pause the two that are on, or save this as a version (nothing to resume, no version to go by)', m1.title === '2 of 3 automations on' && m1.acts.join() === 'on-all,on-pause,on-save' && m1.words[0] === 'Turn on the one that is off' && m1.words[1] === 'Pause the 2 that are on', m1);
  // saved as a version: the arrangement is defined
  await fbq(page, '.menu [data-act="on-save"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'versions' && !!b._$.drawer.querySelector('[data-act="ver-new"]')) || null), 10000);
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Winter');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  const saved = await says(/^Pause$/);
  const kept = (fake.versions[garage] || []).map((v) => autos.map((id) => v.snapshot.items[id] && v.snapshot.items[id].on));
  const chip = await el(page, (b) => { const c = b._$.title.querySelector('.offchip'); return c ? { text: c.textContent.trim(), title: c.title } : null; });
  check('0.37.0 a version remembers which automations were on', kept.length === 1 && JSON.stringify(kept[0]) === '[false,true,true]', kept);
  check('0.37.0 ... and as the version has them, the button is Pause again and the count says "as saved"', saved.text === 'Pause' && !saved.menu && !!chip && chip.text === '1 of 3 automations off, as saved' && /"Winter"/.test(chip.title), { saved, chip });
  // the board's own Pause, then one turned on by hand
  const pause = fbq(page, '[data-act="pause"]');
  await pause.click(); await page.waitForTimeout(250); await pause.click();
  const res = await says(/^Resume$/);
  check('0.37.0 Pause turns off the two that were on and remembers them: Resume', res.text === 'Resume' && JSON.stringify((res.paused || []).slice().sort()) === JSON.stringify(autos.slice(1).sort()) && (await onOff()) === '000', res);
  await fake.setState(autos[1], 'on');
  await says(/Partly on/);
  const m2 = await menuNow();
  check('0.37.0 one of those on again: partly on, with the way back to the version and to what Pause turned off', m2.acts.join() === 'on-all,on-ref,on-back,on-pause,on-save' && m2.words[1] === 'As saved in "Winter": turn on 1' && m2.words[2] === 'Turn back on the one Pause turned off', m2);
  await fbq(page, '.menu [data-act="on-ref"]').click();
  const asRef = await says(/^Pause$/);
  check('0.37.0 ... as saved in the version: only what differs is switched, and the Pause is over', (await onOff()) === '011' && !asRef.paused && asRef.text === 'Pause', { asRef, st: await onOff() });
  await fbq(page, '[data-act="undo"]').click();
  const undone = await says(/Partly on/);
  check('0.37.0 ... one step, which Undo takes back (the Pause remembered again)', (await onOff()) === '010' && Array.isArray(undone.paused) && undone.paused.length === 2, { undone, st: await onOff() });
  // all off with no Pause is not "paused" either
  await el(page, (b) => { delete b._liveLayout(b._data.ui.current).paused; b._save(); });
  await fake.setState(autos[1], 'off');
  const none = await says(/All off/);
  check('0.37.0 all off with no Pause to resume says All off, with the choices', none.text === 'All off' && none.menu === 'menu', none);
  // Make active puts on and off back as the version has it
  await fake.setState(autos[0], 'on');
  await says(/Partly on/);
  const vid = fake.versions[garage][0].id;
  await setMode(page, 'full');
  await el(page, (b, id) => { b._verRestore(id); }, vid);
  const plan = await until(() => el(page, (b) => { const u = b._$.modal.querySelector('.vplan'); return u ? u.textContent : null; }), 10000);
  check('0.37.0 Make active lists what it turns on and off', /2 are turned on:/.test(plan) && /1 is turned off:/.test(plan), plan);
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  const made = await until(async () => ((await onOff()) === '011' ? true : null), 10000).catch(() => null);
  check('0.37.0 ... and does: the automations are on and off as the version has them', made === true && (await says(/^Pause$/)).text === 'Pause', await onOff());
  check('0.37.0 nothing unknown asked (Pause and versions)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (Pause and versions)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 (an audit of Versions, Snapshots, Labels, Replace and the sandbox on a real home's shapes): what each said
// too little of, or twice
test('0.37.0 Versions say how each differs from now, one menu a row; a version\'s tab and sandbox have its automations on and off as saved', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const autos = await el(page, (b) => [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key));
  await fake.setState(autos[0], 'off');
  await el(page, (b) => b._openVersions());
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Winter');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-open"]').first().waitFor({ timeout: 8000 });
  const vid = fake.versions[garage][0].id;
  const rowNow = () => el(page, (b, id) => {
    const d = b._$.drawer, acts = [...d.querySelectorAll(`.vers [data-id="${id}"][data-act]`)].map((x) => x.dataset.act);
    const over = d.querySelector('[data-act="ver-over"]'), dn = d.querySelector(`.vdn[data-id="${id}"]`), oo = d.querySelector('.vonoff');
    return { acts, over: over ? { off: over.disabled, title: over.title } : null, dn: dn ? dn.textContent.trim() : null, onoff: oo ? oo.textContent.replace(/\s+/g, ' ').trim() : null };
  }, vid);
  const r0 = await until(async () => { const r = await rowNow(); return r.over ? r : null; }, 8000);
  check('0.37.0 a version\'s row: Show on the board, Compare, Try in sandbox, Make active and one menu (no pencil, download and bin in a row)', !r0.acts.includes('ver-edit') && !r0.acts.includes('ver-del') && r0.acts.includes('ver-more') && r0.acts.includes('ver-open'), r0.acts);
  check('0.37.0 with nothing changed since it was saved, Save on the active version is off, and says why', r0.over.off && /nothing has changed/i.test(r0.over.title) && !r0.onoff, r0);
  await fbq(page, `.drawer [data-act="ver-more"][data-id="${vid}"]`).click();
  const menu = await until(() => el(page, (b) => (b._menuEl ? [...b._menuEl.querySelectorAll('[data-act]')].map((x) => x.dataset.act) : null)), 4000);
  check('0.37.0 ... the menu holds Rename or describe, Download for debugging and Delete', menu.join() === 'ver-edit,diag,ver-del', menu);
  await el(page, (b) => b._closeMenu());
  // only which automations are on differs from the active version: the row says so, with the way back, and Save is on
  await el(page, (b) => { window.__drops = 0; const o = b._onRefDrop.bind(b); b._onRefDrop = (l) => { window.__drops++; return o(l); }; });
  await fake.setState(autos[0], 'on');
  const r1 = (await until(async () => { const r = await rowNow(); return r.onoff ? r : null; }, 8000).catch(() => null)) || await rowNow();
  check('0.37.0 only on and off differing from the active version is said on its row, with the way back; Save keeps how they are', /are on differs/.test(r1.onoff || '') && /As this version has them/.test(r1.onoff || '') && r1.over && !r1.over.off, r1);
  // (the panel drawn again for a switch keeps the version the toolbar's Pause goes by: letting go of it there left the
  // toolbar's choices without "As saved in" until it was read again, which a slow answer showed)
  check('0.37.0 ... and following a switch doesn\'t let go of the version the toolbar goes by', (await page.evaluate(() => window.__drops)) === 0, await page.evaluate(() => window.__drops));
  await el(page, (b) => { delete b._onRefDrop; });
  await fbq(page, '.drawer .vonoff [data-act="ver-onoff-back"]').click();
  const back = await until(async () => ((await states(page, autos))[autos[0]] === 'off' ? true : null), 8000).catch(() => null);
  check('0.37.0 ... and the way back switches only that', back === true, await states(page, autos));
  // the version's tab: on and off as saved, whatever they are now; its sandbox starts so
  await fake.setState(autos[0], 'on');
  await fbq(page, `.drawer [data-act="ver-open"][data-id="${vid}"]`).click();
  await fbq(page, '.vtabs .vban').waitFor({ timeout: 8000 });
  const tab = await el(page, (b, k) => ({ st: (b._stOf(k) || {}).state, now: b._hass.states[k].state }), autos[0]);
  check('0.37.0 a version\'s tab shows an automation off as the version has it, though it is on now', tab.st === 'off' && tab.now === 'on', tab);
  await el(page, (b) => { b._data.ui.sbxIntro = false; b._openSandbox(); });
  const sb = await until(() => el(page, (b, k) => (b._sbx && b._sbx.eng ? { st: b._sbx.eng.get(k).state, notes: (b._sbx.opts.notes || []).join(' | ') } : null), autos[0]), 10000);
  check('0.37.0 ... and its sandbox starts with that automation off, and says which', sb.st === 'off' && /This version has 1 automation off/.test(sb.notes), sb);
  await el(page, (b) => b._closeDrawer());
  // a page over the board: the version's tabs are the board's, not the page's
  await el(page, (b) => b._lmOpen());
  await fbq(page, '.page').waitFor({ timeout: 5000 });
  const overPage = await el(page, (b) => getComputedStyle(b._$.vtabs).display);
  check('0.37.0 a version\'s tabs aren\'t drawn over a page', overPage === 'none', overPage);
  check('0.37.0 nothing unknown asked (versions rows)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (versions rows)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 Put back bunches rows alike under one tick and says what changed; Replace in one function names what is left outside it; a function\'s label has no merge picker', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // a label there before the snapshot; since it, six pieces given it (alike)
  const lbl = (await ws(page, { type: 'config/label_registry/create', name: 'Audit since' })).label_id;
  await until(() => el(page, (b, l) => b._labelMap.has(l) || null, lbl), 10000);
  fake.snapEntities = true;
  await el(page, async (b) => { b._fbMode = 'full'; await b._snaps.take('named', { name: 'Before' }); });
  const id = fake.snaps[fake.snaps.length - 1].meta.id;
  const six = [...fake.entities.keys()].filter((k) => /^(automation|script|input_boolean|input_number|input_select|timer|counter)\./.test(k) && !(fake.entities.get(k).labels || []).includes(lbl)).slice(0, 6);
  for (const k of six) await ws(page, { type: 'config/entity_registry/update', entity_id: k, labels: (fake.entities.get(k).labels || []).concat([lbl]) });
  await el(page, (b) => b._loadRegistries());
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

// 0.37.0 (the sandbox's panel, after an audit): what to do is picked and its row shown with the clock's, the rest waits in
// the picker; "All controls" is the form as it was (the other sandbox cases run with it, to reach each row)
test('0.37.0 a phone\'s header is two rows: the name\'s row, and the counts with Board | List, Undo and Redo; the list\'s find row is one line', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  const lid = await openFn(page, /garage/i);
  // two counts beside the name: one automation off, one problem
  const autos = await el(page, (b) => [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key));
  await fake.setState(autos[0], 'off', await el(page, (b, k) => b._hass.states[k].attributes, autos[0]));
  await api(page, 'POST', 'config/automation/config/fbhdr1', { alias: 'Garage: points at a gone thing', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [] });
  await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.garage_points_at_a_gone_thing']), 10000);
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'automation.garage_points_at_a_gone_thing', labels: [lid] });
  await until(() => el(page, (b) => (!!b._$.title.querySelector('.offchip') && !!b._$.title.querySelector('.pchip')) || null), 15000);
  const rows = () => el(page, (b) => {
    const r = b.shadowRoot, bar = r.querySelector('header.bar'), W = b._$.board.clientWidth;
    const box = (q) => { const x = r.querySelector(q); if (!x) return null; const c = x.getBoundingClientRect(); return c.width ? { mid: Math.round(c.top + c.height / 2), l: Math.round(c.left), r: Math.round(c.right) } : null; };
    const one = { menu: box('.bar [data-act="togglelist"]'), icon: box('.bar .title>ha-icon'), name: box('.bar .title .tt'), more: box('.bar [data-act="fn-menu"]') };
    const two = { off: box('.bar .offchip'), prob: box('.bar .pchip'), view: box('.bar .viewsw'), undo: box('.bar .urtop [data-act="undo"]'), redo: box('.bar .urtop [data-act="redo"]') };
    const mids = (o) => Object.values(o).filter(Boolean).map((x) => x.mid), spread = (o) => Math.max(...mids(o)) - Math.min(...mids(o));
    const all = Object.values(one).concat(Object.values(two)).filter(Boolean);
    return { W, one, two, s1: spread(one), s2: spread(two), n1: mids(one).length, n2: mids(two).length, under: Math.min(...mids(two)) - Math.max(...mids(one)), right: Math.max(...all.map((x) => x.r)), left: Math.min(...all.map((x) => x.l)),
      short: getComputedStyle(r.querySelector('.bar .offchip'), '::after').content, h: Math.round(bar.getBoundingClientRect().height - (r.querySelector('.bar .tools').getBoundingClientRect().height && 0)) };
  });
  const hd = await rows();
  if (process.env.FB_SHOTS) await page.screenshot({ path: '/tmp/hdr-phone.png' });
  check('0.37.0 on a phone the header\'s first row is the list button, the function\'s icon, its name and its menu, on one line', hd.n1 === 4 && hd.s1 <= 3, hd);
  check('0.37.0 ... its second the counts at the left and Board | List, Undo and Redo at the right, on one line under it', hd.n2 === 5 && hd.s2 <= 3 && hd.under >= 24 && hd.two.off.r <= hd.two.prob.l && hd.two.prob.r <= hd.two.view.l && hd.two.view.r <= hd.two.undo.l, hd);
  check('0.37.0 ... nothing off the screen\'s edge, and the count of automations off in fewer words', hd.left >= 0 && hd.right <= hd.W && /1 of \d+ off/.test(hd.short), hd);
  // the list: Find, the order, how many and the ? on one line
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  await fbq(page, '.outline .olhead .olq').waitFor({ timeout: 10000 });
  const oh = await el(page, (b) => {
    const h = b._$.outline.querySelector('.olhead'), W = b._$.board.clientWidth;
    const xs = ['.olfind', '.olsort', '.oln', '.dhelp'].map((q) => h.querySelector(q).getBoundingClientRect());
    const mids = xs.map((c) => Math.round(c.top + c.height / 2));
    return { W, mids, spread: Math.max(...mids) - Math.min(...mids), right: Math.round(Math.max(...xs.map((c) => c.right))), find: Math.round(xs[0].width), order: xs.every((c, i) => !i || c.left >= xs[i - 1].right) };
  });
  if (process.env.FB_SHOTS) await page.screenshot({ path: '/tmp/hdr-phone-list.png' });
  check('0.37.0 ... and the list\'s Find, its order, how many and the ? are on one line (the ? had a line of its own)', oh.spread <= 3 && oh.order && oh.right <= oh.W && oh.find >= 90, oh);
  check('0.37.0 no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 the sandbox: a tab picked while it is still starting is the one it opens on', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._data.ui.sbxIntro = false; });
  // the start reads the function's configs: held, as on a slow or a big home
  let go;
  const gate = new Promise((r) => { go = r; });
  fake.gates = { 'functions_board/sources': gate, 'device_automation/trigger/list': gate, 'automation/config': gate, 'script/config': gate };
  await el(page, (b) => { b._store.changed('cfg:'); b._openSandbox(); });
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'sandbox' && !!b._$.drawer.querySelector('.sbtabs [data-tab="chk"]')) || null), 10000);
  const early = await el(page, (b) => !b._sbxOn());
  await fbq(page, '.drawer .sbtabs [data-tab="chk"]').click();
  fake.gates = null; go();
  const tab = await until(() => el(page, (b) => (b._sbxOn() && b._sbx.tab) || null), 15000).catch(() => null);
  await until(() => el(page, (b) => { const p = b._$.drawer.querySelector('.sbchk'); return (p && !p.hidden) || null; }), 5000).catch(() => null);
  check('0.37.0 a tab picked while the sandbox was still starting is the one it opens on (the click was dropped)', early && tab === 'chk' && (await el(page, (b) => { const d = b._$.drawer, t = d.querySelector('.sbtabs [data-tab="chk"]'); return !d.querySelector('.sbchk').hidden && t.getAttribute('aria-selected') === 'true'; })), { early, tab });
  // ... and only that start: started again, it opens on the timeline as ever
  await el(page, (b) => b._sbxReset());
  check('0.37.0 ... and started again it opens on the timeline', (await until(() => el(page, (b) => (b._sbxOn() && b._sbx.tab) || null), 10000).catch(() => null)) === 'tl');
  await ctx.close();
});

test('0.37.0 the sandbox, one thing at a time: a picker and its row, rows in words, variables under the row, the clock\'s distance, a session done again, a number moved over time', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { sbxOne: true });
  const garage = await openFn(page, /garage/i);
  // a number in the function, for moving over time
  fake.entities.set('sensor.fb_temp', { entity_id: 'sensor.fb_temp', unique_id: 'fb_temp', platform: 'demo', name: null, original_name: 'Garage temperature', labels: [garage], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'ent_fb_temp', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  await fake.setState('sensor.fb_temp', '20.0', { friendly_name: 'Garage temperature', unit_of_measurement: '°C' });
  await el(page, async (b, l) => { b._store.changed('reg'); await b._loadRegistries(); await b._open(l, true); b._data.ui.sbxIntro = false; }, garage);
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && b._sbx.eng && !b._sbx.busy) || null), 15000);
  await D((b) => b._openSandbox());
  await fbq(page, '.drawer .sbctl .sbverb').waitFor({ timeout: 10000 });
  await settle();
  const seen = () => D((b) => { const d = b._$.drawer; return { rows: [...d.querySelectorAll('.sbrow')].filter((r) => r.offsetParent).map((r) => r.dataset.row), heads: [...d.querySelectorAll('.sbsech')].filter((r) => r.offsetParent).length, verbs: [...d.querySelectorAll('.sbverb option')].map((o) => o.value), note: !!d.querySelector('.sbnote'), all: d.querySelector('[data-act="sbx-all"]').textContent.trim(), w: Math.round(d.getBoundingClientRect().width), vw: innerWidth }; });
  const s0 = await seen();
  check('0.37.0 the sandbox opens on one thing to do: its row and the clock\'s, no headings, the rest in the picker', s0.rows.join() === 'set,clock' && s0.heads === 0 && ['set', 'ramp', 'event', 'run', 'whatif', 'replay', 'jump', 'device', 'home', 'debug'].every((v) => s0.verbs.includes(v)) && !s0.verbs.includes('clock'), s0);
  check('0.37.0 ... with no standing paragraph over it (it is under the i), and a panel that leaves the board half the room', !s0.note && s0.w <= s0.vw / 2, s0);
  await fbq(page, '.drawer .sbverb').selectOption('device');
  const dev = await D((b) => { const d = b._$.drawer, w = d.querySelector('.sbmsw'); const before = w.hidden; const h = d.querySelector('.sbhow'); h.value = 'slow'; h.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return { rows: [...d.querySelectorAll('.sbrow')].filter((r) => r.offsetParent).map((r) => r.dataset.row), before, after: w.hidden }; });
  check('0.37.0 another thing picked shows its row instead; a device\'s delay is offered only when it answers late', dev.rows.join() === 'clock,device' && dev.before === true && dev.after === false, dev);
  await fbq(page, '.drawer [data-act="sbx-all"]').click();
  const sAll = await seen();
  check('0.37.0 All controls is the whole form, kept as a setting of your own, with the way back', sAll.rows.length > 6 && sAll.heads >= 4 && sAll.verbs.length === 0 && sAll.all === 'One thing at a time' && (await D((b) => b._data.ui.sbxAll)) === true, sAll);
  await fbq(page, '.drawer [data-act="sbx-all"]').click();
  await fbq(page, '.drawer .sbverb').waitFor({ timeout: 5000 });
  // the door opened: rows in words, with the action's id in the small print
  await fbq(page, '.drawer .sbverb').selectOption('set');
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await settle();
  await fbq(page, '.drawer [data-act="sbx-next"]').click();
  await settle();
  const rows = await D((b) => [...b._$.drawer.querySelectorAll('.sbtl .dbrow.k-call, .sbtl .dbrow')].filter((r) => /timer\.start|persistent_notification/.test(r.textContent)).map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  check('0.37.0 an action\'s row says it in words (its name and what it acts on; what a message would say), with its id beside', rows.some((t) => /Start: Garage open timer/.test(t) && /timer\.start/.test(t)) && rows.some((t) => /Would say: /.test(t) && /persistent_notification\.create/.test(t)), rows);
  const clk = await D((b) => b._$.drawer.querySelector('.sbclock').textContent);
  check('0.37.0 the clock says how far it has moved, in sight', /· 15 min ahead$/.test(clk), clk);
  // a row picked: what started it, in words, under the row; the list stays
  const n0 = await D((b) => b._$.drawer.querySelectorAll('.sbtl .dbrow').length);
  await fbq(page, '.drawer .sbtl .dbrow.k-call').first().click();
  const vp = await until(() => D((b) => { const p = b._$.drawer.querySelector('.sbtl .sbvp'); return p ? { head: p.querySelector('.sbvph b').textContent, open: p.querySelector('.sbvd').open, json: /"to_state"/.test(p.querySelector('.sbvpre').textContent), after: p.previousElementSibling && p.previousElementSibling.classList.contains('dbrow') && p.previousElementSibling.classList.contains('on'), rows: b._$.drawer.querySelectorAll('.sbtl .dbrow').length } : null; }), 5000).catch(() => null);
  check('0.37.0 a row picked opens what started its run under it, in words, the variables folded; the list is still there', !!vp && vp.head === 'Started by Garage Door: closed → open' && vp.open === false && vp.json && vp.after && vp.rows === n0, vp);
  // Whole home starts the sandbox again, as it must: what was done is done again on it
  const steps0 = await D((b) => b._sbx.rec.steps.length);
  await fbq(page, '.drawer .sbverb').selectOption('home');
  await fbq(page, '.drawer .sbwhole').check();
  const redone = await until(() => D((b, n) => (b._sbx && !b._sbx.busy && b._data.ui.sbxWhole && b._sbx.rec.steps.length === n && b._sbx.eng.log.some((e) => e.kind === 'trigger') ? { n: b._sbx.rec.steps.length, toast: b._$.toast.textContent } : null), steps0), 15000).catch(() => null);
  check('0.37.0 Whole home starts again with what was done done again, and says so', !!redone && redone.n === steps0 && /2 steps done again/.test(redone.toast), { redone, steps0, now: await D((b) => ({ n: b._sbx.rec.steps.length, busy: b._sbx.busy })) });
  // Start over: the session's steps are kept, to do again when asked
  await fbq(page, '.drawer [data-act="sbx-reset"]').click();
  const offer = await until(() => D((b) => { const x = b._$.drawer.querySelector('.sbtl [data-act="sbx-redo"]'); return x && b._sbx && !b._sbx.busy && !b._sbx.rec.steps.length ? x.textContent.trim() : null; }), 15000).catch(() => null);
  check('0.37.0 Start over keeps the session\'s steps: the empty timeline offers to do them again', /Do the last session's 2 steps again/.test(offer || ''), offer);
  await fbq(page, '.drawer .sbtl [data-act="sbx-redo"]').click();
  const again = await until(() => D((b, n) => (b._sbx && !b._sbx.busy && b._sbx.rec.steps.length === n ? true : null), steps0), 15000).catch(() => null);
  check('0.37.0 ... and does', again === true, await D((b) => b._sbx.rec.steps.length));
  // a number moved over time: ten steps, the clock on by the time picked
  await fbq(page, '.drawer .sbverb').selectOption('ramp');
  const t0 = await D((b) => b._sbx.eng.now);
  await fbq(page, '.drawer .sbramp').selectOption('sensor.fb_temp');
  await fbq(page, '.drawer .sbrampto').fill('30');
  await fbq(page, '.drawer .sbrampms').selectOption('3600000');
  await fbq(page, '.drawer [data-act="sbx-ramp"]').click();
  await settle();
  const ramp = await D((b, t) => ({ st: b._sbx.eng.get('sensor.fb_temp').state, ms: b._sbx.eng.now - t, sets: b._sbx.rec.steps.filter((x) => x.op === 'set' && x.id === 'sensor.fb_temp').map((x) => x.state) }), t0);
  check('0.37.0 a number is moved to a value over a time, in ten steps, the clock on with it', ramp.st === '30.0' && ramp.ms === 3600000 && ramp.sets.length === 10 && ramp.sets[0] === '21.0' && ramp.sets[4] === '25.0', ramp);
  // the Set row's list narrowed by typing (the field is there when the list is long)
  await fbq(page, '.drawer .sbverb').selectOption('set');
  const found = await D((b) => { const n0 = b._$.drawer.querySelectorAll('.sbent option').length; b._sbxFind('temper'); const s = b._$.drawer.querySelector('.sbent'); const got = [...s.options].map((o) => o.value); b._sbxFind(''); return { n0, got, back: b._$.drawer.querySelectorAll('.sbent option').length }; });
  check('0.37.0 the list of entities is narrowed by what is typed, and whole again when it is cleared', found.got.join() === 'sensor.fb_temp' && found.back === found.n0 && found.n0 > 1, found);
  check('0.37.0 nothing unknown asked (the sandbox, one thing at a time)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (the sandbox, one thing at a time)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 the sandbox on a phone: a sheet with the board and its step bar above it, Do and See; a run in History tried again in the sandbox', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { sbxOne: true, mobile: true });
  await openFn(page, /garage/i);
  await onBoard(page);
  const D = (fn, arg) => el(page, fn, arg);
  const settle = () => until(() => D((b) => (b._sbx && b._sbx.eng && !b._sbx.busy) || null), 15000);
  await D((b) => { b._data.ui.sbxIntro = false; return b._openSandbox(); });
  await fbq(page, '.drawer .sbctl .sbverb').waitFor({ timeout: 10000 });
  await settle();
  const vis = (q) => D((b, sel) => { const x = b._$.drawer.querySelector(sel); return !!x && !!x.offsetParent; }, q);
  const o = await D((b) => { const d = b._$.drawer, r = d.getBoundingClientRect(), v = b._$.vp.getBoundingClientRect(); return { sheet: d.classList.contains('sheet'), top: Math.round(r.top - v.top), tabs: [...d.querySelectorAll('.sbviews [role="tab"]')].map((x) => x.textContent + ':' + x.getAttribute('aria-selected')) }; });
  check('0.37.0 on a phone the sandbox is a sheet: the board stays in sight above it', o.sheet && o.top > 150, o);
  check('0.37.0 ... in two views: Do (the controls) first', o.tabs.join() === 'Do:true,See:false' && (await vis('.sbctl')) && !(await vis('.sbtl')), o);
  await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
  await fbq(page, '.drawer .sbval-sel').selectOption('open');
  await fbq(page, '.drawer [data-act="sbx-set"]').click();
  await settle();
  const see = await until(() => D((b) => { const d = b._$.drawer, lb = b._$.litbar, r = lb.getBoundingClientRect(), dr = d.getBoundingClientRect(); return !lb.hidden && d.querySelector('.sbviews [data-v="see"]').getAttribute('aria-selected') === 'true' ? { tl: !!d.querySelector('.sbtl').offsetParent, ctl: !!d.querySelector('.sbctl').offsetParent, covered: lb.classList.contains('covered'), above: r.bottom <= dr.top + 1, replay: !!lb.querySelector('[data-act="flow-play"]') } : null; }), 10000).catch(() => null);
  check('0.37.0 something done shows See: what came of it, in place of the controls', !!see && see.tl && !see.ctl, see);
  check('0.37.0 ... and the bar of its steps sits on the sheet, in reach (Replay, Back to before this)', !!see && !see.covered && see.above && see.replay, see);
  await fbq(page, '.drawer [data-act="sbx-view"][data-v="do"]').click();
  check('0.37.0 Do goes back to the controls', (await vis('.sbctl')) && !(await vis('.sbtl')));
  await D((b) => b._closeDrawer());
  // a run lit from History: tried again in the sandbox, from the home as it was a minute before it
  const at = Date.now() - 3 * 3600e3;
  await D((b, t) => { const k = [...b._model.nodes.keys()].find((x) => x.startsWith('automation.')); b._litBar([], 0, { e: { key: k, run: null }, tr: { timestamp: { start: new Date(t).toISOString() } } }); }, at);
  const btnThere = await D((b) => { const x = b._$.litbar.querySelector('[data-act="lit-sbx"]'); return x ? x.textContent : null; });
  check('0.37.0 a run lit from History offers Try again in sandbox', btnThere === 'Try again in sandbox', btnThere);
  await D((b) => b._$.litbar.querySelector('[data-act="lit-sbx"]').click());
  const hist = await until(() => D((b) => (b._sbx && !b._sbx.busy && b._sbx.hist ? { kind: b._sbx.hist.kind, from: b._sbx.hist.from, to: b._sbx.hist.to, start: b._sbx.rec.at } : null)), 20000).catch(() => null);
  check('0.37.0 ... which opens it as the home was a minute before the run, replaying the quarter of an hour after', !!hist && hist.kind === 'at' && hist.from === at - 60000 && hist.to === at + 15 * 60000 && Math.abs(hist.start - hist.from) < 2000, { hist, at });
  check('0.37.0 nothing unknown asked (the sandbox on a phone)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (the sandbox on a phone)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 (Edit's code read before the release): a save is on its way (the snapshot before a session's first change can
// take seconds) and a value is changed meanwhile. It was taken for saved though it was never written.
test('0.37.0 Edit: a value changed while a save is on its way stays unsaved; what was written is what the save had', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_race';
  await addPiece(page, fake, K, { alias: 'Race', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open', for: '00:05:00' }], conditions: [], actions: [{ delay: { seconds: 30 } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  await el(page, (b, k) => { b._select(k); b._openTune(b._model.nodes.get(k)); }, K);
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const inp = (pathArr) => `.tune [data-p='${JSON.stringify(pathArr)}']`;
  const put = (sel, v) => el(page, (bb, [q, val]) => { const i = bb._$.drawer.querySelector(q); if (!i) return false; i.focus(); i.value = val; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); return true; }, [sel, v]);
  await put(inp(['actions', 0, 'delay']), '45');
  // the save held on its way (in a large home it waits seconds, for the snapshot before a session's first change)
  let open;
  fake.saveGate = new Promise((r) => { open = r; });
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await page.waitForTimeout(400);
  await put(inp(['actions', 0, 'delay']), '50');
  await page.waitForTimeout(100);
  open(); fake.saveGate = null;
  const uid = 'fb' + K.split('.')[1];
  // (once the save has come back: what the panel holds as saved is no longer what it was; under jitter that is later,
  // and the import's own undo step is there from the start, so the undo stack says nothing)
  const now = () => el(page, (b) => ({ draft: b._tune.cur.items[0].draft.actions[0].delay, base: b._tune.cur.items[0].base.actions[0].delay, save: b._$.drawer.querySelector('[data-act="tune-save"]').disabled }));
  const got = (await until(async () => { const x = await now(); return x.base.seconds !== 30 && !x.save ? x : null; }, 10000).catch(() => null)) || await now();
  const stored = Object.values(fake.autos).find((a) => a.alias === 'Race');
  check('0.37.0 the save wrote the value it had when it was pressed', !!stored && JSON.stringify(stored.actions[0].delay) === JSON.stringify({ seconds: 45 }), stored && stored.actions);
  check('0.37.0 ... and the value changed meanwhile is still a change to save, not taken for saved', !!got && JSON.stringify(got.base) === JSON.stringify({ seconds: 45 }) && JSON.stringify(got.draft) === JSON.stringify({ seconds: 50 }) && got.save === false, { got, uid });
  check('0.37.0 nothing unknown asked (a save and a change at once)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (a save and a change at once)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 (seen on the oldest Home Assistant the board supports): Custom Jinja's list of functions is the catalogue's,
// made from the newest Home Assistant, so it offered functions an older one doesn't have
test('0.37.0 Template Studio: Custom Jinja lists the functions this Home Assistant has, not all the newest has', async ({ browser, fake }) => {
  fake.tplLacks = ['merge_response', 'floors'];
  const C = require('../tpl/corpus.json');
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b, tpl) => b._twOpen({ custom: true, customState: tpl }), C.count_on);
  const opts = await until(() => el(page, (b) => { const s = b._$.page.querySelector('select[name="tw_snip"]'); const o = s ? [...s.options].map((x) => x.textContent) : []; return b._tsw && b._tsw.env && o.length > 10 ? o : null; }), 10000).catch(() => null);
  check('0.37.0 Custom Jinja\'s list leaves out what this Home Assistant\'s templates don\'t have, and keeps the rest', !!opts && !opts.includes('merge_response()') && !opts.includes('floors()') && opts.includes('states()') && opts.includes('areas()'), opts && opts.slice(0, 40));
  check('0.37.0 nothing unknown asked (Custom Jinja\'s list)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (Custom Jinja\'s list)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 a piece the registry shows before it has a state: its config is asked again once the state is there, not kept as "none" for a minute', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const S = 'script.fb_late_state', oid = 'fb_late_state';
  // in the registry and labelled, its config there to read, but no state yet (as a new one is for a moment)
  fake.entities.set(S, { entity_id: S, id: 'fbid' + oid, platform: 'script', unique_id: oid, labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Late script', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.scripts[oid] = { alias: 'Late script', sequence: [{ action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }] };
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  const before = await el(page, (b, k) => b._liveConfig(k), S);
  check('0.37.0 with no state yet there is no config to read (the piece may be left over, or not loaded)', before === null, before);
  await fake.setState(S, 'off', { friendly_name: 'Late script', last_triggered: null, mode: 'single', current: 0 });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k] || null, S), 8000);
  const after = await el(page, (b, k) => b._liveConfig(k), S);
  check('0.37.0 ... once it has a state its config is read, though nothing said the configs changed (the "none" was kept a minute)', !!after && after.alias === 'Late script', after);
  const drawn = await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k) && b._model.edges.some((e) => e.from === k && e.to === 'light.bed_light')) || null, S), 10000).catch(() => null);
  check('0.37.0 ... and the board draws what it is wired to, by itself', drawn === true, drawn);
  check('0.37.0 nothing unknown asked (a late state)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (a late state)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.37.1: nothing the board changed is without Undo (an audit, N29, N30, N40). Each case makes one call go wrong
// in one way (fake.faults) and looks at three things apart: what Home Assistant holds, what Undo holds, what was said.
const tuneRace = async (browser, fake) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/automation\/config\//, /automation/];
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_fault';
  await addPiece(page, fake, K, { alias: 'Fault', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ delay: { seconds: 30 } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  await el(page, (b, k) => { b._select(k); b._openTune(b._model.nodes.get(k)); }, K);
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const sel = `.tune [data-p='${JSON.stringify(['actions', 0, 'delay'])}']`;
  await el(page, (bb, q) => { const i = bb._$.drawer.querySelector(q); i.focus(); i.value = '45'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }, sel);
  const stored = () => { const a = Object.values(fake.autos).find((x) => x.alias === 'Fault'); return a && a.actions[0].delay.seconds; };
  const steps = () => el(page, (b) => b._undoStack.map((x) => x.text));
  const toast = () => el(page, (b) => { const t = b.shadowRoot.querySelector('.toast:not([hidden])'); return t ? { text: t.textContent, undo: !!t.querySelector('[data-act="toast-act"]') } : null; });
  return { ctx, page, K, stored, steps, toast };
};
// the save: is it the config's POST; and, once that was hit, the read of it that follows
const saveFaults = (how) => {
  let hit = false;
  return [
    { how, times: 1, on: (kind, m) => { const is = kind === 'api' && m.method === 'POST' && /config\/automation\/config\//.test(m.path); if (is) hit = true; return is; } },
    { how: 'dropped', times: 1, on: (kind, m) => hit && kind === 'api' && m.method === 'GET' && /config\/automation\/config\//.test(m.path) },
  ];
};

test('0.37.1 Edit: a save whose answer never came, and that can\'t be read back, is an undo step all the same (made or not)', async ({ browser, fake }) => {
  {
    const { ctx, page, stored, steps, toast } = await tuneRace(browser, fake);
    const before = await steps();
    fake.faults = saveFaults('lost');
    await fbq(page, '.drawer [data-act="tune-save"]').click();
    const said = await until(async () => { const t = await toast(); return t && /isn.t known/.test(t.text) ? t : null; }, 10000).catch(() => null);
    const after = await steps();
    check('0.37.1 the save was made, its answer lost and its read-back failed: it is said that it isn\'t known, with Undo', !!said && said.undo && stored() === 45, { said, stored: stored() });
    check('0.37.1 ... and it is an undo step (it had none: the step was kept only for a save known to be done)', after.length === before.length + 1 && /Fault/.test(after[after.length - 1]), { before, after });
    fake.faults = [];
    await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click({ timeout: 5000 }).catch(() => {});
    const back = await until(() => (stored() === 30 ? true : null), 8000).catch(() => false);
    check('0.37.1 ... whose Undo puts back what was there', back === true, stored());
    check('0.37.1 nothing unknown asked (a save lost)', fake.unknown.length === 0, fake.unknown);
    await ctx.close();
  }
});

test('0.37.1 Edit: a save that never arrived is a step too, and its Undo changes nothing (there is nothing to take back)', async ({ browser, fake }) => {
  const { ctx, page, stored, steps, toast } = await tuneRace(browser, fake);
  const before = await steps();
  fake.faults = saveFaults('dropped');
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  const said = await until(async () => { const t = await toast(); return t && /isn.t known/.test(t.text) ? t : null; }, 10000).catch(() => null);
  const after = await steps();
  check('0.37.1 the save never arrived and couldn\'t be read back: not known, said so, and a step', !!said && said.undo && stored() === 30 && after.length === before.length + 1, { said, stored: stored(), after });
  fake.faults = [];
  const posts = () => fake.calls.filter((c) => c.kind === 'api' && c.method === 'POST' && /config\/automation\/config\//.test(c.path)).length;
  const n = posts();
  await el(page, (b) => b._undo());
  const told = await until(async () => { const t = await toast(); return t && /changed|somewhere else/i.test(t.text) ? t : null; }, 8000).catch(() => null);
  check('0.37.1 ... Undo finds it as it was before, says so and writes nothing', !!told && posts() === n && stored() === 30 && (await steps()).length === after.length, { told, posts: posts() - n });
  await ctx.close();
});

test('0.37.1 automations switched: the first half done and the second refused is a step for what was done, said by name', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/automation/];
  const lid = await openFn(page, /garage/i);
  const autos = await el(page, (b) => [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key));
  const [a, bb] = autos;
  await fake.setState(a, 'off', await el(page, (b, k) => b._hass.states[k].attributes, a));
  await holds(page, a, 'off');
  const before = await el(page, (b) => b._undoStack.length);
  fake.faults = [{ how: 'refuse', code: 'service_validation_error', message: 'Not now', on: (kind, m) => kind === 'svc' && m.service === 'turn_off' }];
  await el(page, (b, [on, off]) => b._onDo('ver', { on: [on], off: [off], name: 'Winter' }), [a, bb]);
  const toast = await el(page, (b) => { const t = b.shadowRoot.querySelector('.toast:not([hidden])'); return t ? { text: t.textContent, undo: !!t.querySelector('[data-act="toast-act"]') } : null; });
  const st = (k) => el(page, (b, id) => b._hass.states[id].state, k);
  check('0.37.1 turned on, then the turning off refused: what was turned on is on, the other as it was', (await st(a)) === 'on' && (await st(bb)) === 'on', [await st(a), await st(bb)]);
  check('0.37.1 ... it is an undo step (it had none: the step was recorded only when both had answered)', (await el(page, (b) => b._undoStack.length)) === before + 1);
  check('0.37.1 ... and said: how many switched, which didn\'t, with Undo', !!toast && /1 of 2 automations switched/.test(toast.text) && /Not switched: /.test(toast.text) && /Not now/.test(toast.text) && toast.undo, toast);
  fake.faults = [];
  await el(page, (b) => b._undo());
  check('0.37.1 ... Undo turns the first back off', (await until(async () => ((await st(a)) === 'off' ? true : null), 8000).catch(() => false)) === true && (await st(bb)) === 'on', [await st(a), await st(bb)]);
  // Pause whose answer never comes, the automations switched all the same: paused, with its Undo, and nothing said to be in doubt
  const n1 = await el(page, (b) => b._undoStack.length);
  fake.faults = [{ how: 'lost', on: (kind, m) => kind === 'svc' && m.service === 'turn_off', times: 1 }];
  await el(page, (b) => b._onDo('pause'));
  const paused = await el(page, (b, l) => ({ list: (b._layout(l).paused || []).length, state: b._onNow().state, steps: b._undoStack.length, toast: (b.shadowRoot.querySelector('.toast:not([hidden])') || {}).textContent || '' }), lid);
  check('0.37.1 Pause with its answer lost and every automation off: paused, a step, said as done', paused.state === 'paused' && paused.list >= 1 && paused.steps === n1 + 1 && !/may still switch/.test(paused.toast), paused);
  check('0.37.1 nothing unknown asked (automations switched)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.1 the net: a change set that holds a write and is never made a step becomes one by itself', async ({ browser, fake }) => {
  fake.store.mode = 'full';
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_net';
  await addPiece(page, fake, K, { alias: 'Net', mode: 'single', triggers: [], conditions: [], actions: [{ delay: { seconds: 30 } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  const before = await el(page, (b) => b._undoStack.length);
  // a caller that writes and forgets (or throws on its way to recording)
  await el(page, async (b) => { const rec = b._rec(); window.__rec = rec; const cur = await b._readStoredConfig('automation', 'fbfb_net'); await rec.saveConfig('automation', 'fbfb_net', Object.assign({}, cur, { alias: 'Net, changed' })); });
  const stored = () => Object.values(fake.autos).some((x) => x.alias === 'Net, changed');
  check('0.37.1 (the write was made)', stored());
  const got = await until(() => el(page, (b, n) => (b._undoStack.length === n + 1 ? b._undoStack[n].text : null), before), 15000).catch(() => null);
  const toast = await el(page, (b) => { const t = b.shadowRoot.querySelector('.toast:not([hidden])'); return t ? { text: t.textContent, undo: !!t.querySelector('[data-act="toast-act"]') } : null; });
  check('0.37.1 left alone, it is made an undo step, and said', got === 'Changes that stopped part way' && !!toast && /stopped part way/.test(toast.text) && toast.undo, { got, toast });
  // its caller, after all, records it: its own step takes that place (not a second one)
  const named = await el(page, (b, n) => { const kept = b._keep(window.__rec, { label: null, text: 'Mine' }); return { kept, n: b._undoStack.length - n, text: b._undoStack[n].text }; }, before);
  check('0.37.1 ... and recorded by its caller after all, the caller\'s step takes its place', named.kept === true && named.n === 1 && named.text === 'Mine', named);
  await el(page, (b) => b._undo());
  check('0.37.1 ... its Undo puts back what was there', (await until(() => (!stored() ? true : null), 8000).catch(() => false)) === true);
  check('0.37.1 no errors (the net)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.1: a put-back that isn't all done ends in a list (not done, not known, done) to read, copy and check again,
// where a toast named the first three and was gone.
test('0.37.1 Put back in part: the result is a list, with what is not known said apart, and Check again reads', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/automation\/config\//, /config\/script\/config\//];
  await openFn(page, /garage/i);
  await el(page, async (b) => { b._fbMode = 'full'; await b._snaps.take('named', { name: 'Before' }); });
  const id = fake.snaps[fake.snaps.length - 1].meta.id;
  const autos = Object.keys(fake.autos).slice(0, 2), sid = Object.keys(fake.scripts)[0];
  const was = { a: fake.autos[autos[0]].alias, b: fake.autos[autos[1]].alias, s: fake.scripts[sid].alias };
  await el(page, async (b, [a1, a2, s1]) => {
    for (const [dom, i] of [['automation', a1], ['automation', a2], ['script', s1]]) await b._w.saveConfig(dom, i, Object.assign({}, await b._api('GET', `config/${dom}/config/${i}`), { alias: 'Changed ' + i }));
  }, [autos[0], autos[1], sid]);
  await el(page, (b) => b._snapOpen());
  await fbq(page, `.snapdlg [data-act="snap-plan"][data-id="${id}"]`).click();
  await fbq(page, '.snapdlg .snaptick').first().waitFor({ timeout: 10000 });
  // the first automation's save is refused; the second is made and its answer lost; the script is put back
  const post = (i) => (kind, m) => kind === 'api' && m.method === 'POST' && m.path === `config/automation/config/${i}`;
  fake.faults = [{ how: 'refuse', message: 'Message malformed', on: post(autos[0]) }, { how: 'lost', on: post(autos[1]) }];
  await fbq(page, '.snapdlg [data-act="snap-go"]').click();
  await fbq(page, '.modal .resdlg').waitFor({ timeout: 15000 }).catch(() => {});
  const read = () => el(page, (b) => Object.fromEntries([...b._$.modal.querySelectorAll('.resdlg .fbsec')].map((s) => [s.dataset.key, [...s.querySelectorAll('.fbrow')].map((r) => r.querySelector('.fbrt').textContent + ' | ' + ((r.querySelector('.fbrs') || {}).textContent || ''))])));
  const got = await read();
  check('0.37.1 not all put back: a list, with what was refused under Not done (and why), what got no answer under Not known, the rest Done',
    (got['res-not'] || []).length === 1 && /malformed/i.test(got['res-not'][0]) && (got['res-unknown'] || []).length === 1 && (got['res-done'] || []).length === 1, got);
  check('0.37.1 (what Home Assistant holds: the first as changed, the second and the script put back)', fake.autos[autos[0]].alias !== was.a && fake.autos[autos[1]].alias === was.b && fake.scripts[sid].alias === was.s, [fake.autos[autos[0]].alias, fake.autos[autos[1]].alias]);
  const dlg = await checkDialog(page);
  check('0.37.1 the result dialog is on the shared pattern (named, described, its foot on one row)', dlg.length === 0, dlg);
  // Check again: a read, nothing written; the one not known is found made
  fake.faults = [];
  const writes = () => fake.calls.filter((c) => c.kind === 'api' && c.method !== 'GET').length;
  const n = writes();
  await fbq(page, '.modal [data-act="res-check"]').click({ timeout: 3000 }).catch(() => {});
  const after = await until(async () => { const x = await read(); return !(x['res-unknown'] || []).length ? x : null; }, 10000).catch(() => null);
  check('0.37.1 Check again reads what is there now: the one not known was made (Done), the refused one is still Not done, nothing written',
    !!after && (after['res-done'] || []).length === 2 && (after['res-not'] || []).length === 1 && after['res-done'].some((t) => /read again/i.test(t)) && writes() === n, { after, wrote: writes() - n });
  const said = await el(page, (b) => { const v = b._$.modal.querySelector('.resdlg .dval'); return v ? v.textContent : ''; });
  check('0.37.1 ... and says so', /1 is still not as it should be/.test(said) && /1 more is done/.test(said), said);
  // Copy: the whole list as text
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const text = await el(page, (b) => (b._snres ? b._resultText() : ''));
  check('0.37.1 Copy is the whole list as text, under its headings', /Not done \(1\)/.test(text) && /Done \(2\)/.test(text) && /malformed/i.test(text) && text.split('\n').filter((l) => /^- /.test(l)).length === 3, text);
  check('0.37.1 nothing unknown asked (the result)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// 0.37.1 (seen on a phone): in the sandbox the amber note lay over the list's head (Find and Sort). Over the list it
// is a strip above it, and the list starts under it.
test('0.37.1 the sandbox\'s note over the list is a strip above it, not on its Find row', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await el(page, (b) => { b._openSandbox(); });
  await until(() => el(page, (b) => (b._sbxOn() && !b._$.sbxpill.hidden) || null), 10000);
  await page.waitForTimeout(400);
  if (process.env.FB_SHOTS) await page.screenshot({ path: '/tmp/sbx-phone.png' });
  const geo = () => el(page, (b) => {
    const r = (q) => { const x = b.shadowRoot.querySelector(q); if (!x) return null; const c = x.getBoundingClientRect(); return { top: Math.round(c.top), bottom: Math.round(c.bottom), left: Math.round(c.left), right: Math.round(c.right), w: Math.round(c.width) }; };
    return { list: b._$.vp.classList.contains('ol'), pill: r('.sbxpill'), head: r('.outline .olhead'), find: r('.outline .olfind'), vp: r('.vp') };
  });
  const g = await geo();
  check('0.37.1 (a phone opens on the list, the sandbox on)', g.list && !!g.pill && !!g.head, g);
  check('0.37.1 in the sandbox, the list starts under the note (it lay over Find)', !!g.pill && !!g.find && g.pill.bottom <= g.head.top && g.pill.bottom <= g.find.top, g);
  check('0.37.1 ... which is a strip the width of the list, inside the screen', !!g.pill && g.pill.left === g.vp.left && g.pill.right === g.vp.right && g.pill.right <= 412, g);
  // on the board it is where it was: a pill at the top left, over the canvas
  await el(page, (b) => b._olSet && b._olSet('board'));
  check('0.37.1 nothing unknown asked (the note over the list)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// 0.37.1: an action that throws is reported, not swallowed (its button just came back on, and nothing said so)
test('0.37.1 an action that throws is reported, and its button comes back on', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const got = await el(page, async (b) => {
    const acts = b._acts(), was = acts.get('fit');
    acts.set('fit', () => Promise.reject(Object.assign(new Error('it broke half way'), { code: 'boom' })));
    const n = b._ha.errors.length, btn = b.shadowRoot.querySelector('[data-act="fit"]');
    btn.click();
    await new Promise((r) => setTimeout(r, 50));
    acts.set('fit', was);
    const e = b._ha.errors.slice(n);
    return { e: e.map((x) => [x.kind, x.what, x.code, x.message]), busy: btn.getAttribute('aria-busy'), off: btn.disabled };
  });
  check('0.37.1 an action that throws is reported (the console, the Diagnostics file), by its name', got.e.length === 1 && got.e[0].join() === 'action,fit,boom,it broke half way', got);
  check('0.37.1 ... and its button is on again', got.busy === null && got.off === false, got);
  check('0.37.1 ... which a test sees as an error', page.logs.some((l) => /action fit failed/.test(l)), page.logs);
  await ctx.close();
});

// ---- 0.37.1 (N01): who a saved item is now goes by its unique id, never by what has its old entity id.
test('0.37.1 Make active: an automation renamed since, its old entity id another\'s now, is written back where it is; the other one is not written over', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const snap = await el(page, (b, l) => b._verSnapshot(l), garage);
  const v = await ws(page, { type: 'functions_board/version_save', label: garage, name: 'Before', desc: '', snapshot: snap });
  const LEFT = 'automation.garage_left_open', MOVED = 'automation.garage_left_open_was', aid = fake.states.get(LEFT).attributes.id, was = fake.autos[aid].alias;
  // since: it got a new entity id and was edited; another automation was made under its old entity id
  await ws(page, { type: 'config/entity_registry/update', entity_id: LEFT, new_entity_id: MOVED });
  fake.autos[aid] = Object.assign({}, fake.autos[aid], { alias: 'Edited since' });
  if (fake.autoByEntity[MOVED]) fake.autoByEntity[MOVED] = Object.assign({}, fake.autoByEntity[MOVED], { alias: 'Edited since' });
  await addPiece(page, fake, LEFT, { alias: 'Another one', triggers: [{ trigger: 'time', at: '03:00:00' }], conditions: [], actions: [{ delay: 1 }] }, [garage]);
  const other = 'fb' + LEFT.split('.')[1];
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await fake.idle(400);
  const who = await el(page, (b, [k, it]) => b._identOf(k, it), [LEFT, snap.items[LEFT]]);
  check('0.37.1 the saved automation is the one with its unique id, under the entity id it has now', who.state === 'renamed' && who.id === MOVED && who.holder === LEFT, who);
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 }).catch(() => {});
  const sel = fbq(page, `.modal select.vextra[data-k="${LEFT}"]`);
  check('0.37.1 the one that has its old entity id now is what it is: something added since, with its own choice', (await sel.count()) === 1);
  await sel.selectOption('leave').catch(() => {});
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000).catch(() => {});
  await fake.idle(500);
  check('0.37.1 the other automation is not written over (it was: the saved config went to whatever had the old entity id)', !!fake.autos[other] && fake.autos[other].alias === 'Another one' && fake.autos[other].triggers[0].at === '03:00:00', fake.autos[other]);
  check('0.37.1 ... and the saved one is put back where it is, under its own id', fake.autos[aid].alias === was && fake.states.has(MOVED) && fake.states.get(MOVED).attributes.id === aid, { alias: fake.autos[aid].alias });
  check('0.37.1 nothing unknown asked (an old entity id that is another\'s)', fake.unknown.length === 0, fake.unknown);
  check('0.37.1 no errors (an old entity id that is another\'s)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.37.1 (N49): a helper made again whose old entity id is something else's now comes back under a new one, and
// what names the old id is left as it is rather than saved pointing at the other thing. The version isn't active.
test('0.37.1 Make active: a helper whose entity id is something else\'s now comes back under a new one; what names it is held, and said', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/entity_registry\/update/];
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  // a toggle made in the UI, and an automation of the function that checks it
  const made0 = await ws(page, { type: 'input_boolean/create', name: 'Fb guests' }), H = 'input_boolean.' + made0.id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: H, labels: [garage] });
  await addPiece(page, fake, 'automation.fb_when_guests', { alias: 'When guests', triggers: [{ trigger: 'time', at: '08:00:00' }], conditions: [{ condition: 'state', entity_id: H, state: 'on' }], actions: [] }, [garage]);
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await fake.idle(300);
  const snap = await el(page, (b, l) => b._verSnapshot(l), garage);
  const users = Object.keys(snap.items).filter((k) => /^(automation|script)\./.test(k) && JSON.stringify(snap.items[k].cfg).includes(H));
  check('0.37.1 (a toggle made in the UI, in the version with an automation that names it)', !!(snap.items[H] && snap.items[H].id) && users.join() === 'automation.fb_when_guests', { H, it: snap.items[H], users });
  const v = await ws(page, { type: 'functions_board/version_save', label: garage, name: 'Before', desc: '', snapshot: snap });
  // since: the helper was deleted, and something else (set up in YAML: no registry entry) has its entity id; the
  // automations naming it were edited, so the version would write them back
  await ws(page, { type: 'input_boolean/delete', input_boolean_id: snap.items[H].id });
  await fake.setState(H, 'off', { friendly_name: 'Another toggle, from YAML' });
  const ids = users.filter((k) => k.startsWith('automation.')).map((k) => fake.states.get(k).attributes.id);
  ids.forEach((id) => { fake.autos[id] = Object.assign({}, fake.autos[id], { description: 'edited since' }); });
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await fake.idle(400);
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 }).catch(() => {});
  const warn = (await fbq(page, '.modal .vtaken').count()) ? await fbq(page, '.modal .vtaken').innerText() : '';
  check('0.37.1 the review says it up front: it comes back under a new entity id, what names it is left, the version won\'t be marked active', /comes? back under (a )?new/.test(warn) && warn.includes(H) && /left as (it is|they are) now/.test(warn) && /won.t be marked active/.test(warn), warn);
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  await fbq(page, '.modal .resdlg').waitFor({ timeout: 25000 }).catch(() => {});
  await fake.idle(500);
  const made = [...fake.entities.values()].filter((e) => e.platform === 'input_boolean' && e.entity_id.startsWith(H) && e.entity_id !== H).map((e) => e.entity_id);
  check('0.37.1 the helper is made again, under a new entity id; what has its old id is untouched', made.length === 1 && fake.states.get(H).attributes.friendly_name === 'Another toggle, from YAML' && !fake.entities.has(H), made);
  check('0.37.1 what names the old id is left as it is now (not saved pointing at the other thing)', ids.length >= 1 && ids.every((id) => fake.autos[id].description === 'edited since'), ids.map((id) => fake.autos[id].description));
  check('0.37.1 ... and the version is not marked active', !fake.calls.some((c) => c.kind === 'ws' && c.type === 'functions_board/version_active'), fake.calls.filter((c) => c.type === 'functions_board/version_active'));
  const toast = await el(page, (b) => (b.shadowRoot.querySelector('.toast:not([hidden])') || {}).textContent || '');
  check('0.37.1 ... which is said: what came back under a new entity id, and what was left for it', /came back under a new entity ID/.test(toast) && /left as it is/.test(toast), toast);
  const res = await el(page, (b) => Object.fromEntries([...b._$.modal.querySelectorAll('.resdlg .fbsec')].map((x) => [x.dataset.key, [...x.querySelectorAll('.fbrow .fbrt')].map((r) => r.textContent)])));
  check('0.37.1 ... and listed in the result: held back, with what came back done', (res['res-held'] || []).some((t) => /When guests was left as it is/.test(t)) && (res['res-held'] || []).some((t) => /came back under a new entity ID/.test(t)) && (res['res-done'] || []).length >= 1, res);
  check('0.37.1 nothing unknown asked (a helper\'s id taken)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// ---- 0.37.1 (N07): a label made again under a new id (it had been renamed, so its id isn't its name's) is carried
// into a config that names it and is otherwise unchanged; the review lists that config up front.
test('0.37.1 Put back: a label back under a new id goes into the unchanged automation that names it, which the review lists', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const lab = await ws(page, { type: 'config/label_registry/create', name: 'Fb zone' });
  await ws(page, { type: 'config/label_registry/update', label_id: lab.label_id, name: 'Workshop' });
  await addPiece(page, fake, 'automation.fb_zone_off', { alias: 'Zone off', description: 'as it was', triggers: [{ trigger: 'time', at: '23:00:00' }], conditions: [], actions: [{ action: 'light.turn_off', target: { label_id: lab.label_id } }] }, [garage]);
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await fake.idle(300);
  await el(page, (b) => b._snaps.take('named', { name: 'With the label' }));
  const id = fake.snaps[fake.snaps.length - 1].meta.id;
  await ws(page, { type: 'config/label_registry/delete', label_id: lab.label_id });
  await el(page, (b) => { b._store.changed('reg'); });
  await fake.idle(300);
  await el(page, (b) => b._snapOpen());
  await fbq(page, `.snapdlg [data-act="snap-plan"][data-id="${id}"]`).click();
  await fbq(page, '.snapdlg .snaptick').first().waitFor({ timeout: 10000 }).catch(() => {});
  const rows = await el(page, (b) => [...b._$.page.querySelectorAll('.snapdlg .fbrow')].map((r) => ({ t: r.querySelector('.fbrt').textContent, s: (r.querySelector('.fbrs') || {}).textContent || '', on: !!(r.querySelector('.snaptick') || {}).checked })));
  const zone = rows.find((r) => /Zone off/.test(r.t)), label = rows.find((r) => /Workshop/.test(r.t));
  check('0.37.1 the review lists the label to make again, and the automation that names it (not otherwise changed), ticked', !!label && /gone since/.test(label.s) && !!zone && zone.on && /names a label that is made again/.test(zone.s), rows);
  await fbq(page, '.snapdlg [data-act="snap-go"]').click({ timeout: 5000 }).catch(() => {});
  const nu = await until(() => (fake.labels.find((l) => l.name === 'Workshop') || null), 10000).catch(() => null);
  await fake.idle(500);
  const cfg = fake.autos.fbfb_zone_off;
  check('0.37.1 (the label is made again, under a new id: its id came from its first name)', !!nu && nu.label_id !== lab.label_id, nu);
  check('0.37.1 the automation names the label\'s new id (it was left naming one that no longer exists), and nothing else of it changed', !!nu && cfg.actions[0].target.label_id === nu.label_id && cfg.description === 'as it was' && cfg.triggers[0].at === '23:00:00', cfg);
  check('0.37.1 nothing unknown asked (a label\'s new id)', fake.unknown.length === 0, fake.unknown);
  check('0.37.1 no errors (a label\'s new id)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.37.1 Versions: a read that failed is never "not there" (N02, N03); the plan is made again when Go is pressed
// and each write goes only over what was reviewed (N38); a version is active only when what it meant to put back
// is there (N41).
const verSetup = async (browser, fake) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
  const garage = await openFn(page, /garage/i);
  const LEFT = 'automation.garage_left_open', STOP = 'automation.garage_closed_stop_timer', aid = (k) => fake.states.get(k).attributes.id;
  const edit = (k, more) => { fake.autos[aid(k)] = Object.assign({}, fake.autos[aid(k)], more); if (fake.autoByEntity[k]) fake.autoByEntity[k] = Object.assign({}, fake.autoByEntity[k], more); };
  const fresh = () => el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); });
  const saveVer = async (name) => { const snap = await el(page, (b, l) => b._verSnapshot(l), garage); return ws(page, { type: 'functions_board/version_save', label: garage, name, desc: '', snapshot: snap }); };
  const resRows = () => el(page, (b) => Object.fromEntries([...b._$.modal.querySelectorAll('.resdlg .fbsec')].map((x) => [x.dataset.key, [...x.querySelectorAll('.fbrow')].map((r) => r.querySelector('.fbrt').textContent + ' | ' + ((r.querySelector('.fbrs') || {}).textContent || ''))])));
  // (was it marked as what the function is made from: the call Make active ends with, when all of it was done)
  const active = async () => { const c = fake.calls.filter((x) => x.kind === 'ws' && x.type === 'functions_board/version_active').pop(); return c ? { id: c.msg.version_id } : null; };
  return { ctx, page, garage, LEFT, STOP, aid, edit, fresh, saveVer, resRows, active };
};

test('0.37.1 Versions: a config that couldn\'t be read is not "no config": the version isn\'t saved, and a plan isn\'t made on it', async ({ browser, fake }) => {
  const { ctx, page, garage, LEFT, edit, fresh, saveVer } = await verSetup(browser, fake);
  page.allowFail = [/automation\/config/];
  const v = await saveVer('Good');
  const saves = () => fake.calls.filter((c) => c.kind === 'ws' && c.type === 'functions_board/version_save').length;
  // (N02) saving while one member's config can't be read
  fake.faults = [{ how: 'dropped', on: (kind, m) => kind === 'ws' && m.type === 'automation/config' && m.entity_id === LEFT }];
  await el(page, (b) => b._verNewDlg());
  await fbq(page, '.modal input[name="vname"]').fill('While a read fails');
  const n = saves();
  await fbq(page, '.modal [data-act="ver-save"]').click();
  const said = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.aval'); return (x && x.textContent) || null; }), 10000).catch(() => '');
  check('0.37.1 a version isn\'t saved while a member\'s config can\'t be read (it was saved without that member), and it says why', saves() === n && /couldn.t be read/.test(said) && /Nothing was changed/.test(said), { said, saved: saves() - n });
  await el(page, (b) => b._closeModal());
  // (N03) making one active while a live config can't be read: no plan, nothing to press
  edit(LEFT, { alias: 'Edited since' });
  await fresh();
  await el(page, (b, id) => b._verRestore(id), v.id);
  const text = await until(() => el(page, (b) => { const t = b._$.modal.innerText; return /couldn.t be read|What will change|Make active/.test(t) ? t : null; }), 15000).catch(() => '');
  check('0.37.1 Make active with a live config unread: no plan is shown (it was planned as "the same already" and marked active), and nothing can be pressed', /couldn.t be read/.test(text) && (await fbq(page, '.modal [data-act="ver-restore-go"]').count()) === 0, text.slice(0, 300));
  fake.faults = [];
  check('0.37.1 nothing unknown asked (a read that failed)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.1 Make active: planned again when Go is pressed; a change since the review means it is shown again, and nothing is written', async ({ browser, fake }) => {
  const { ctx, page, LEFT, STOP, aid, edit, fresh, saveVer, resRows, active } = await verSetup(browser, fake);
  const v = await saveVer('Good');
  const was = fake.autos[aid(LEFT)].alias, wasStop = fake.autos[aid(STOP)].alias;
  edit(LEFT, { alias: 'Edited once' });
  await fresh();
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 }).catch(() => {});
  const posts = () => fake.calls.filter((c) => c.kind === 'api' && c.method === 'POST' && /config\/automation\/config\//.test(c.path)).length;
  const n = posts(), vs = (await ws(page, { type: 'functions_board/versions', label: (await el(page, (b) => b._data.ui.current)) })).versions.length;
  const shownAgain = async () => (await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.vrdlg .vmoved'); return x ? b._$.modal.innerText : null; }), 12000).catch(() => '')) || '';
  // since the review: the one it would write back anyway was edited again (the plan's lists are as they were)
  edit(LEFT, { alias: 'Edited twice' });
  await fresh();
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  const first = await shownAgain();
  check('0.37.1 an edit since the review to one it would write back anyway: shown again too, nothing written (the same kind of change is still a change)', posts() === n && /drawn up again/.test(first), { posts: posts() - n, first: first.slice(0, 160) });
  // ... and then another one edited, which was "the same already"
  await el(page, (b) => { const x = b._$.modal.querySelector('.vrdlg .vmoved'); if (x) x.remove(); });
  edit(STOP, { alias: 'Also edited, meanwhile' });
  await fresh();
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  const moved = await shownAgain();
  const vs2 = (await ws(page, { type: 'functions_board/versions', label: (await el(page, (b) => b._data.ui.current)) })).versions.length;
  check('0.37.1 changed since the review: nothing is written (and no copy saved), the review is shown again and says so', posts() === n && vs2 === vs && /drawn up again/.test(moved) && fake.autos[aid(LEFT)].alias === 'Edited twice', { posts: posts() - n, moved: moved.slice(0, 200) });
  check('0.37.1 ... with what changed meanwhile in it (the other automation is no longer "the same already")', new RegExp(wasStop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(moved.split('same already')[0] || ''), moved.slice(0, 500));
  // pressed again, with nothing changed since: it is carried out
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => (fake.autos[aid(LEFT)].alias === was && fake.autos[aid(STOP)].alias === wasStop ? true : null), 20000).catch(() => {});
  await until(() => el(page, (b) => b._$.modal.hidden || null), 10000).catch(() => {});
  await until(() => el(page, (b) => (/is active|in part/.test((b.shadowRoot.querySelector('.toast:not([hidden])') || {}).textContent || '') ? true : null)), 15000).catch(() => {});
  check('0.37.1 ... pressed again: both are as the version has them, and it is active', fake.autos[aid(LEFT)].alias === was && fake.autos[aid(STOP)].alias === wasStop && (await active()) && (await active()).id === v.id, { left: fake.autos[aid(LEFT)].alias, active: await active() });
  check('0.37.1 nothing unknown asked (planned again)', fake.unknown.length === 0, fake.unknown);
  check('0.37.1 no errors (planned again)', page.logs.length === 0, page.logs);
  void resRows;
  await ctx.close();
});

test('0.37.1 Make active: a config edited in the moment before it is written is left, said, and the version isn\'t active; one that never comes back the same', async ({ browser, fake }) => {
  const { ctx, page, garage, LEFT, STOP, aid, edit, fresh, saveVer, resRows, active } = await verSetup(browser, fake);
  await addPiece(page, fake, 'automation.fb_comes_back', { alias: 'Comes back', triggers: [{ trigger: 'time', at: '05:00:00' }], conditions: [], actions: [] }, [garage]);
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await fake.idle(300);
  const v = await saveVer('Good');
  const was = fake.autos[aid(STOP)].alias;
  edit(LEFT, { alias: 'Edited once' }); edit(STOP, { alias: 'Edited too' });
  // one deleted since: the version makes it again. This time Home Assistant takes the config and never sets it up
  delete fake.autos.fbfb_comes_back; fake.states.delete('automation.fb_comes_back'); fake.entities.delete('automation.fb_comes_back');
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await fake.idle(300);
  const setUp = fake._automationSaved.bind(fake);
  fake._automationSaved = async (id) => (id === 'fbfb_comes_back' ? null : setUp(id));
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 }).catch(() => {});
  // the copy of what's there now is held on its way: the review is done by then, the writes aren't begun
  let open;
  fake.gates = { 'functions_board/version_save': new Promise((r) => { open = r; }) };
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => (fake.calls.some((c) => c.kind === 'ws' && c.type === 'functions_board/version_save' && c.msg.auto) ? true : null), 15000).catch(() => {});
  edit(LEFT, { alias: 'Edited at the last moment' });
  open(); fake.gates = null;
  await fbq(page, '.modal .resdlg').waitFor({ timeout: 40000 }).catch(() => {});
  const rows = await resRows();
  check('0.37.1 edited after the review and before its write: left as it is, not written over', fake.autos[aid(LEFT)].alias === 'Edited at the last moment', fake.autos[aid(LEFT)].alias);
  check('0.37.1 ... the rest is done', fake.autos[aid(STOP)].alias === was, fake.autos[aid(STOP)].alias);
  check('0.37.1 ... and the result lists it: not done, changed since it was reviewed', (rows['res-not'] || []).some((t) => /left open/i.test(t) && /changed since it was reviewed/.test(t)), rows);
  check('0.37.1 one the version made again that never came back is listed too (it was passed over, and the version marked active)', (rows['res-not'] || []).some((t) => /Comes back/.test(t) && /didn.t come back/.test(t)), rows);
  const act = await active();
  check('0.37.1 ... and the version is not active', !act || act.id !== v.id, act);
  const dlg = await checkDialog(page);
  check('0.37.1 the result of Make active is on the shared dialog', dlg.length === 0, dlg);
  // Check again, once Home Assistant has set it up after all
  check('0.37.1 ... each thing once (the write Home Assistant took isn\'t also listed as done)', !(rows['res-done'] || []).some((t) => /Comes back/.test(t)), rows);
  fake._automationSaved = setUp;
  await setUp('fbfb_comes_back');
  await fbq(page, '.modal [data-act="res-check"]').click({ timeout: 3000 }).catch(() => {});
  const there = await until(async () => { const x = await resRows(); return (x['res-not'] || []).some((t) => /Comes back/.test(t) && /isn.t in the function/.test(t)) ? x : null; }, 10000).catch(() => null);
  check('0.37.1 Check again, once Home Assistant has set it up after all: it is there, and said to be not in the function yet', !!there, there || await resRows());
  const eid = [...fake.entities.values()].find((e) => e.unique_id === 'fbfb_comes_back').entity_id;
  await ws(page, { type: 'config/entity_registry/update', entity_id: eid, labels: [garage] });
  await fbq(page, '.modal [data-act="res-check"]').click({ timeout: 3000 }).catch(() => {});
  const again = await until(async () => { const x = await resRows(); return (x['res-done'] || []).some((t) => /Comes back/.test(t)) ? x : null; }, 10000).catch(() => null);
  check('0.37.1 ... and in the function: Done; the one left because it had changed is still Not done', !!again && (again['res-not'] || []).some((t) => /left open/i.test(t)) && !(again['res-not'] || []).some((t) => /Comes back/.test(t)), again || await resRows());
  check('0.37.1 nothing unknown asked (the moment before a write)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// ---- 0.37.1: Replace, when not everything can be read; and a snapshot of now before it writes (N09)
const repNew = async (fake) => {
  await fake.setState('cover.garage_door_new', 'closed', { friendly_name: 'Garage Door New' });
  fake.entities.set('cover.garage_door_new', { entity_id: 'cover.garage_door_new', unique_id: 'garage_door_new', platform: 'demo', name: null, original_name: 'Garage Door New', labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'ent_garage_new', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
};
test('0.37.1 Replace: what couldn\'t be read is listed by hand as that, never passed over or called YAML; every helper is asked about, past 500', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/automation\/config/, /automation\/config/, /functions_board\/sources/];
  await setMode(page, 'full');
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

test('0.37.1 a snapshot of now before Replace, Make active and deleting a function with its items, said with its time', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await setMode(page, 'full');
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
  const t1 = await toast();
  check('0.37.1 Replace: the review says a snapshot is taken first; one of now is taken (the session\'s first no longer stood for it), and the message says when', note && takes().length === n0 + 1 && takes().pop() === 'replace' && /A snapshot from .+ holds how things were/.test(t1), { takes: takes(), t1 });
  // Make active right after: what Replace wrote was heard, so another
  await fake.idle(300);
  const snap = await el(page, (b, l) => b._verSnapshot(l), garage);
  const v = await ws(page, { type: 'functions_board/version_save', label: garage, name: 'Now', desc: '', snapshot: snap });
  await el(page, async (b) => { const r = b._rec(); const id = b._hass.states['automation.garage_left_open'].attributes.id; const c = await b._api('GET', `config/automation/config/${id}`); await r.saveConfig('automation', id, Object.assign({}, c, { description: 'second edit' }), { on: c }); b._keep(r, { label: null, text: 'second edit' }); });
  await fake.idle(300);
  const n1 = takes().length;
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 }).catch(() => {});
  const note2 = await el(page, (b) => !!b._$.modal.querySelector('.vrdlg .snapfirst'));
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000).catch(() => {});
  const t2 = await toast();
  check('0.37.1 Make active: said in its dialog, a snapshot of now taken, and its time in the message', note2 && takes().slice(n1).includes('version.restore') && /A snapshot from/.test(t2), { takes: takes().slice(n1), t2 });
  // deleting the function with its items
  const n2 = takes().length;
  await el(page, (b, l) => b._deleteFnDialog(l, true), garage);
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const note3 = await el(page, (b) => !!b._$.modal.querySelector('.snapfirst'));
  await el(page, (b) => b._deleteGo());
  await until(() => el(page, (b, l) => (!b._data.functions.includes(l) ? true : null), garage), 15000).catch(() => {});
  const t3 = await toast();
  check('0.37.1 deleting a function with its items: said in its dialog, a snapshot of now taken first, and its time in the message', note3 && takes().slice(n2).includes('function.delete') && /A snapshot from/.test(t3), { takes: takes().slice(n2), t3 });
  check('0.37.1 nothing unknown asked (recovery points)', fake.unknown.length === 0, fake.unknown);
  check('0.37.1 no errors (recovery points)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1 no snapshot of now can be taken: Replace changes nothing, and says why', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/snapshot/];
  await setMode(page, 'full');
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

test('0.37.1 templates not true in a while: what more than 500 template sensors read is asked 500 at a time, all of it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const now = Date.now(), DAY = 86400000, sensors = {};
  for (let i = 0; i < 620; i++) {
    const id = 'binary_sensor.fb_many_' + i;
    sensors[id] = { first: now - 40 * DAY, on: null };
    fake.states.set(id, { entity_id: id, state: 'off', attributes: { friendly_name: 'Many ' + i }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: 'm' + i } });
    fake.entities.set(id, { entity_id: id, unique_id: 'many' + i, platform: 'template', name: null, original_name: 'Many ' + i, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'fbmany' + i, has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: (now - 40 * DAY) / 1000, modified_at: (now - 40 * DAY) / 1000 });
  }
  fake.sources['binary_sensor.fb_many_610'] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: '{{ false }}' } };
  fake.tplWatch = { since: now - 40 * DAY, dismissed: {}, sensors, autos: {} };
  fake.history = (from, to, ids) => Object.fromEntries(ids.map((id) => [id, [{ s: 'off', lu: from / 1000 }]]));
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  const n = fake.calls.length;
  const got = await el(page, async (b) => { const r = await b._hhTrueRead([], () => true); return r ? { n: r.list.length, sig: (r.list.find((x) => x.id === 'binary_sensor.fb_many_610') || {}).template || null } : null; });
  const asks = fake.calls.slice(n).filter((c) => c.kind === 'ws' && c.type === 'functions_board/sources').map((c) => c.msg.entity_ids.length);
  check('0.37.1 asked 500 at a time (one call of 620 was refused by the integration, and no sensor\'s template was read)', asks.length === 2 && asks.every((x) => x <= 500) && asks.reduce((a, b) => a + b, 0) === 620, asks);
  check('0.37.1 ... and the template of one past the first 500 is read', !!got && got.sig === '{{ false }}', got);
  check('0.37.1 no errors (many template sensors)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.1 (N51): a helper the integration couldn't look into isn't called unused, and Home health says so
test('0.37.1 Home health: a helper the integration couldn\'t look into means nothing is called unused, and it says what', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const T = 'sensor.fb_tpl_moved';
  fake.entities.set(T, { entity_id: T, unique_id: 'moved1', platform: 'template', name: null, original_name: 'Moved', labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'fbmoved', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null });
  fake.states.set(T, { entity_id: T, state: '1', attributes: { friendly_name: 'Moved' }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: 'mv' } });
  fake.sourcesUnread = [T];
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  const r = await el(page, async (b) => { const x = await b._usesRead({}); return { complete: x.looked.complete, unread: x.looked.srcUnread }; });
  check('0.37.1 a helper the integration couldn\'t look into: the read isn\'t complete (nothing can be called unused on it)', r.complete === false && r.unread === 1, r);
  // (0.37.2, N51) Where used says what couldn't be read: nothing found isn't "nothing uses it", and found, there may be more
  const wuSum = () => until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.impact .imp-sum'); const w = b._$.drawer.querySelector('.impact .imp-unread'); return s ? { sum: s.textContent, more: w ? w.textContent : '' } : null; }), 10000);
  await el(page, (b) => b._openImpact('cover.garage_door'));
  const wu2 = await wuSum();
  check('0.37.2 ... and something found: more may use it, said beside what was found', !!wu2 && /may use it too/.test(wu2.more) && /helper reads/.test(wu2.more), wu2);
  await el(page, (b) => b._closeDrawer());
  fake.sourcesUnread = [];
  const r2 = await el(page, async (b) => { const x = await b._usesRead({}); return { complete: x.looked.complete, unread: x.looked.srcUnread }; });
  check('0.37.1 ... and with it read, it is', r2.unread === 0, r2);
  await el(page, (b) => b._openImpact('cover.garage_door'));
  const wu3 = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.impact .imp-sum'); return s ? { more: !!b._$.drawer.querySelector('.impact .imp-unread') } : null; }), 10000);
  check('0.37.2 ... and with everything read, no such line', !!wu3 && !wu3.more, wu3);
  await ctx.close();
});

// 0.37.2: an automation that is unavailable is neither on nor off (N46); a step of History's chain found only a moment
// after what it led to is said as probably (N33); runs read for a function left aren't put in the next one's History
test('0.37.2 on and off leave an unavailable automation out and say it; History says probably, and keeps to its function', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  const garage = await openFn(page, /garage/i);
  const A = 'automation.garage_left_open', st = await el(page, (b, k) => b._hass.states[k], A);
  await fake.setState(A, 'unavailable', st.attributes);
  await until(() => el(page, (b, k) => (b._hass.states[k].state === 'unavailable') || null, A), 5000);
  const now = await el(page, (b, l) => { b._renderPause(); const o = b._offState(), s = b._onNow(), c = b._homeCard(l); const chip = b._$.title.querySelector('.offchip');
    return { off: o && o.off.length, na: o && o.na.length, state: s.state, ids: s.ids.length, mode: b._pauseMode(s), chip: chip ? chip.textContent : '', card: { off: c.off, na: c.na, autos: c.autos }, tag: b._homeTagHtml(c) }; }, garage);
  check('0.37.2 N46 an unavailable automation isn\'t counted as off: the rest on is on, Pause is offered, and Pause leaves it alone', now.off === 0 && now.na === 1 && now.state === 'on' && now.mode === 'pause' && now.ids === now.card.autos, now);
  check('0.37.2 N46 ... it is said beside the name and on its Home card', /1 unavailable/.test(now.chip) && now.card.na === 1 && now.card.off === 0 && /1 unavailable/.test(now.tag), now);
  await fake.setState(A, 'on', st.attributes);
  // History: a change made by an automation whose run was logged a moment after it
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dbg && b._dbg.rec && !b._dbg.tracing) || null), 10000);
  const said = await el(page, (b) => {
    const t = Date.now() - 60000, K = 'automation.garage_start_open_timer', id = b._hass.states[K].attributes.id;
    b._dbgAdd({ id: 'st:n33', kind: 'state', t, key: 'timer.garage_open', state: 'active', by: { kind: 'auto', key: K, text: K } });
    b._dbgAdd({ id: 'run:n33', kind: 'run', t: t + 80, key: K, src: '', state: 'stopped', exec: 'finished', run: { domain: 'automation', item_id: id, run_id: 'n33' } });
    b._dbgPick('st:n33');
    const chain = b._dbg.chain.join();
    b._dbgStep('back');
    const bar = b._$.drawer.querySelector('.dstep');
    return { chain, guess: b._dbg.guess, sel: b._dbgSel, bar: bar ? bar.textContent : '' };
  });
  check('0.37.2 N33 a run logged a moment after the change it made is its cause only as a guess, and the step says probably', said.chain === 'run:n33,st:n33' && said.sel === 'run:n33' && /probably/.test(said.bar), said);
  // the runs read for one function, answered after another was opened, stay out of the other's History
  const ids = await el(page, (b) => b._hass.states['automation.garage_left_open'].attributes.id);
  fake.traces = [{ domain: 'automation', item_id: ids, run_id: 'late1', state: 'stopped', script_execution: 'finished', timestamp: { start: new Date(Date.now() - 120000).toISOString() }, trigger: 'state of cover.garage_door' }];
  let open; fake.gates = { 'trace/list': new Promise((r) => { open = r; }) };
  await el(page, (b) => { b._dbgTraces(); return true; });
  await openFn(page, /morning/i);
  await until(() => el(page, (b, g) => (b._dbg && b._dbg.label !== g && b._dbg.rec) || null, garage), 10000);
  fake.gates = null; open();
  await until(() => el(page, (b) => (b._dbg && !b._dbg.tracing) || null), 10000);
  await new Promise((r) => setTimeout(r, 300));
  const leak = await el(page, (b) => [...b._dbg.byId.values()].filter((e) => e.key && e.key.startsWith('automation.garage')).map((e) => e.id));
  check('0.37.2 History: runs read for a function left aren\'t put in the next one\'s list', leak.length === 0, leak);
  check('0.37.2 on and off, History: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.37.2: templates not true in a while, with what was watched (N15), when a sensor went off (N31), an edited
// template (N32), the recorder's week only when its rows reach back (N45) and a dismissal's quiet spell (N16)
test('0.37.2 templates not true in a while: last true is when it went off, an edit starts again, a gap isn\'t watched, a dismissal is for its spell', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = Date.now() / 1000, DAY = 86400, TPL = "{{ is_state('input_boolean.fb_x', 'on') }}";
  const ids = ['binary_sensor.fb2_long_on', 'binary_sensor.fb2_edited', 'binary_sensor.fb2_gap', 'binary_sensor.fb2_partial', 'binary_sensor.fb2_again'];
  const proto = [...fake.entities.values()].find((e) => e.entity_id.startsWith('input_boolean.')) || [...fake.entities.values()][0];
  for (const id of ids) {
    await fake.setState(id, 'off', { friendly_name: id.split('.')[1] });
    fake.sources[id] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: TPL + id } };
    fake.entities.set(id, Object.assign({}, proto, { entity_id: id, id: 'reg_' + id, unique_id: 'u_' + id, platform: 'template', config_entry_id: null, device_id: null, labels: [], categories: {}, name: null, original_name: id, created_at: now - 100 * DAY, modified_at: now - 100 * DAY }));
  }
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  fake.tplWatch = { since: now - 60 * DAY, beat: now, gaps: [[now - 25 * DAY, now - 15 * DAY]], dismissed: {},
    sensors: {
      // on from 40 days ago until 8 days ago
      'binary_sensor.fb2_long_on': { first: now - 60 * DAY, on: now - 40 * DAY, off: now - 8 * DAY },
      // its template edited (a mark kept that isn't the template's now)
      'binary_sensor.fb2_edited': { first: now - 60 * DAY, on: null, sig: 'old:1' },
      // never true; Home Assistant down for 10 of the last 30 days
      'binary_sensor.fb2_gap': { first: now - 60 * DAY, on: null },
      // first seen two days ago; the recorder's rows only go back three days
      'binary_sensor.fb2_partial': { first: now - 2 * DAY, on: null },
      // dismissed 20 days ago, true again 9 days ago
      'binary_sensor.fb2_again': { first: now - 60 * DAY, on: now - 9 * DAY - 60, off: now - 9 * DAY },
    }, autos: {} };
  fake.tplWatch.dismissed['sensor|binary_sensor.fb2_again'] = { level: 'month', sig: 'x', at: now - 20 * DAY };
  fake.history = (from, to, list) => Object.fromEntries(list.map((id) => [id, id === 'binary_sensor.fb2_partial' ? [{ s: 'off', lu: now - 3 * DAY }] : [{ s: 'off', lu: from / 1000 }]]));
  // the dismissal's mark: the one the board makes of its template now
  await el(page, async (b) => { await b._hhTrueRead([], () => true); });
  const sent = (fake.marksSent || []).pop() || {};
  fake.tplWatch.dismissed['sensor|binary_sensor.fb2_again'].sig = sent['sensor|binary_sensor.fb2_again'];
  const r = await el(page, async (b) => { const x = await b._hhTrueRead([], () => true); return { list: x.list.map((y) => [y.id, y.level, y.unwatched || 0]), dis: x.dismissed.map((y) => y.id) }; });
  const lv = (id) => (r.list.find((x) => x[0] === id) || [])[1] || null;
  // (read again with nothing unwatched, so only when it went off can keep it from a month)
  fake.tplWatch.gaps = [];
  const r2 = await el(page, async (b) => (await b._hhTrueRead([], () => true)).list.map((y) => [y.id, y.level]));
  fake.tplWatch.gaps = [[now - 25 * DAY, now - 15 * DAY]];
  check('0.37.2 on for weeks and off eight days ago: a week, not a month (only when it came on was kept)', (r2.find((x) => x[0] === 'binary_sensor.fb2_long_on') || [])[1] === 'week', r2);
  check('0.37.2 its template edited since it was last seen: its mark is sent, its clock starts again, and it isn\'t listed', !!sent['sensor|binary_sensor.fb2_edited'] && lv('binary_sensor.fb2_edited') === null && !!fake.tplWatch.sensors['binary_sensor.fb2_edited'].reset, { sent, list: r.list });
  check('0.37.2 never true but not watched for ten of the thirty days: a week, never a month', lv('binary_sensor.fb2_gap') === 'week', r.list);
  check('0.37.2 watched two days, and the recorder\'s rows reach back only three: nothing can be said', lv('binary_sensor.fb2_partial') === null, r.list);
  check('0.37.2 a month\'s dismissal, true again since: the new quiet spell is shown again', lv('binary_sensor.fb2_again') === 'week' && !r.dis.includes('binary_sensor.fb2_again'), r);
  check('0.37.2 no errors (templates not true)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.37.2: a replay from history says what it went on (N44), what wasn't recorded (N10, N12), and runs each
// change as the whole state it was (N11, N43)
test('0.37.2 replay from history: what wasn\'t recorded is said and not compared, a late first row is a change, and it says it\'s an approximation', async ({ browser, fake }) => {
  const { page, ctx } = await imported(browser);
  await openFn(page, /garage/i);
  const iso = (ms) => new Date(ms).toISOString();
  const H = 3600e3;
  // the door recorded only from an hour in; the open timer's automation not recorded at all; the closed one as ever
  fake.history = (from) => ({
    'cover.garage_door': [{ s: 'open', a: { friendly_name: 'Garage Door' }, lu: (from + H) / 1000 }],
    'automation.garage_closed_stop_timer': [{ s: 'on', a: { last_triggered: iso(from - 24 * H) }, lu: from / 1000 }],
    'automation.garage_start_open_timer': [],
  });
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbhist').waitFor({ timeout: 10000 });
  const D = (fn, arg) => el(page, fn, arg);
  await D((b) => { const x = b._$.drawer.querySelector('.sbhist'); x.value = 'h6'; });
  await fbq(page, '.drawer [data-act="sbx-history"]').click();
  await until(() => D((b) => (b._sbx && b._sbx.hist && !b._sbx.busy) || null), 20000);
  const r = await D((b) => ({ start: b._sbx.rec.start['cover.garage_door'], steps: b._sbx.rec.steps.filter((x) => x.op === 'set'), pane: (b._$.drawer.querySelector('.sbhp') || {}).innerText || '', cmp: b._sbx.hist.cmp.map((x) => [x.id, x.same]) }));
  check('0.37.2 a door first recorded an hour in starts unknown (not open), and its first row is replayed as a change', r.start && r.start.state === 'unknown' && r.steps.some((x) => x.id === 'cover.garage_door' && x.state === 'open' && x.whole === true), r);
  check('0.37.2 an automation the recorder has nothing on is not known, never "the same"', r.cmp.some(([id, same]) => id === 'automation.garage_start_open_timer' && same === null) && /Not known for .*Garage: start open timer/.test(r.pane), { cmp: r.cmp, pane: r.pane });
  check('0.37.2 ... and the pane says what was recorded only later, and that it replays on the automations as they are now', /Recorded only from later on: Garage Door/.test(r.pane) && /on your automations as they are now/.test(r.pane) && !/What this function did here is what it did in your home/.test(r.pane), r.pane);
  await ctx.close();
});

test('0.37.2 a saved check replayed in the sandbox starts from what it captured, attributes and all, nothing of now', async ({ browser, fake }) => {
  const { page, ctx } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  await fake.setState('cover.garage_door', 'closed', { friendly_name: 'Garage Door', current_position: 0 });
  // a check captured with the door open and no attributes at all
  await el(page, (b, l) => b._setChecks(l, [{ id: 'kx', name: 'Captured bare', at: Date.now() - 864e5, start: { 'cover.garage_door': { state: 'open', attributes: {} } }, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }] }]), garage);
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng) || null), 10000);
  const got = await el(page, async (b, l) => { const c = b._checksOf(l)[0]; await b._sbxNew(l, c, b._sbx.extra, b._dw.state); const s = b._sbx.eng.get('cover.garage_door'); return { state: s.state, attrs: s.attributes, changed: s.last_changed }; }, garage);
  check('0.37.2 replayed from a check: its captured state, with no attributes (the live ones were put in), at the check\'s own time', got.state === 'open' && !('current_position' in got.attrs) && Date.parse(got.changed) < Date.now() - 3600e3, got);
  // (N23) a run recorded and saved as a check captures what it read that isn't a box (the sun its condition reads), so
  // replayed later it reads the sun as it was, and isn't unsure for it
  await el(page, (b) => b._setChecks(b._model.label, []));
  await el(page, async (b, l) => { await b._sbxNew(l, null, null, b._dw.state); }, garage);
  const sunWas = await el(page, (b) => b._hass.states['sun.sun'] && b._hass.states['sun.sun'].state);
  const saved = await el(page, async (b, l) => {
    const e = b._sbx.eng;
    await e.advance(60000); b._sbxRec({ op: 'advance', ms: 60000 });
    await e.userSet('cover.garage_door', 'open'); b._sbxRec({ op: 'set', id: 'cover.garage_door', state: 'open' });
    await e.settle();
    b._checkSaveDlg();
    const box = b._$.modal.querySelector('input[name="ckx"]'); if (box) box.checked = true;
    b._checkSaveGo();
    const c = b._checksOf(l)[0];
    if (!c) return { none: true };
    await b._runChecks(l, null, true);
    const r = b._checkRes.get(l), x = r && r.res.get(c.id);
    return { sun: c.start['sun.sun'] && c.start['sun.sun'].state, read: e.reads.has('sun.sun'), unsure: x && x.unsure };
  }, garage);
  check('0.37.2 a check saved from a run captures what it read off the board (the sun), as it was', saved && saved.read && saved.sun === sunWas, saved);
  check('0.37.2 ... and replayed, it isn\'t unsure for it', saved && !/sun\.sun/.test(saved.unsure || ''), saved);
  await ctx.close();
});
