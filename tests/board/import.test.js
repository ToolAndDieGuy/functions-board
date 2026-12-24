// Sort into functions: what the import finds, offers to merge, and makes.
const { test } = require('./fixtures');
const { session, fbq, until, suite, openFn } = require('./helpers');
const { imported, el, holds, hasLabel, addPiece, rows, rowWith, card, openImport, catOf, labelNamed, look } = require('./common');
const { check, done } = suite('board-import');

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

// 0.22.1 Detected functions can add a row's pieces to the function that's open, rather than make a new one; one undo
// step takes them back out
test('0.22.1 Import: a detected group added to the open function', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const lid = await el(page, async (b) => { const rec = b._rec(), st = await b._createFn({ name: 'Target', icon: 'mdi:target' }, rec); b._keep(rec, { label: st.lid, text: 'make Target' }); await b._loadRegistries(); await b._open(st.lid); return st.lid; });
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

test('0.37.1b6 an import undone and redone: exactly what it did, under the new ids', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const ids = ['cover.garage_door', 'automation.garage_left_open'];
  const scopeOf = (id) => (id.startsWith('automation.') ? 'automation' : null);
  const filedBefore = Object.fromEntries(ids.map((id) => [id, ((fake.entities.get(id) || {}).categories || {})[scopeOf(id)] || null]));
  const r = await el(page, (b, x) => b._importGroup('Side gate', 'mdi:gate', 'indigo', x, true), ids);
  const lid = labelNamed(fake, 'Side gate'), cat = catOf(fake, 'Side gate')[0];
  const has = (id, l) => ((fake.entities.get(id) || {}).labels || []).includes(l);
  const filed = (id) => ((fake.entities.get(id) || {}).categories || {})[scopeOf(id)] || null;
  check('0.37.1b6 an import: the label on each piece, an automation with no category filed under the new one', !!lid && r.done.length === 2 && ids.every((id) => has(id, lid)) && (filedBefore['automation.garage_left_open'] ? true : filed('automation.garage_left_open') === cat), { lid, cat, r, filedBefore });
  await el(page, (b) => b._undo());
  await until(() => !labelNamed(fake, 'Side gate') || null, 8000);
  check('0.37.1b6 ... undone: off each piece, the label and the category deleted, each piece filed as it was', ids.every((id) => !has(id, lid)) && !catOf(fake, 'Side gate')[0] && ids.every((id) => !scopeOf(id) || filed(id) === filedBefore[id]) && !(await el(page, (b, l) => b._data.functions.includes(l), lid)), { filed: ids.map(filed) });
  await el(page, (b) => b._redo());
  const lid2 = await until(() => labelNamed(fake, 'Side gate'), 8000);
  await until(() => ids.every((id) => has(id, lid2)) || null, 8000);
  const cat2 = catOf(fake, 'Side gate')[0];
  check('0.37.1b6 ... redone: the same pieces under the new label, filed under the new category as before, and on the list', !!lid2 && cat2 !== cat && ids.every((id) => has(id, lid2)) && (filedBefore['automation.garage_left_open'] ? true : filed('automation.garage_left_open') === cat2) && (await el(page, (b, l) => b._data.functions.includes(l), lid2)), { lid2, cat2 });
  check('0.37.1b6 an import, undone and redone: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test.afterAll(() => done());
