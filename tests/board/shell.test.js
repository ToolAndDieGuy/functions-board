// The board as a whole: starting, saving, staying in step with other boards, focus, pages, the toolbar, phones, themes, languages.
const path = require('path');
const { test } = require('./fixtures');
const { BASE, ws, svc, fbq, until, suite, openFn, sleep, toTool } = require('./helpers');
const { answer } = require('./answers');
const { imported, el, onBoard, toastSaid, holds, api, missWhileAway, sawBoth, shown, addPiece, rows, said, tops, look } = require('./common');
const { check, done } = suite('board-shell');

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
  // (0.22.0: a test step changes Home Assistant, so it goes through the write gateway, as the board's
  // own button does)
  await el(page, (b, k) => { return b._execTest({ kind: 'state', target: k, state: 'open' }); }, DOOR);
  const mark = () => el(page, (b, k) => { const n = b._els.get(k); return !!n && n.classList.contains('sim'); }, DOOR);
  const shown = await until(async () => (await mark()) || null, 3000);
  await sleep(800);
  check('0.9.1 a simulated state is marked, though Home Assistant\'s state event came after its answer', !!shown && await mark());
  await fake.setState(DOOR, 'closed');
  check('0.9.1 ... and the mark goes when the device reports', await until(async () => !(await mark()) || null, 3000));
  check('0.9.1 simulated: no errors', page.logs.length === 0, page.logs);
});

// (0.39.0b13) on a Home Assistant that takes the function's device away with it, that says so too, and led there all the same
test('0.39.0b13 A function another board takes off the list, and nothing but the list says so: it leads Home', async ({ browser, fake }) => {
  const { page } = await imported(browser), label = await openFn(page, /garage/i);
  fake.store.data = Object.assign({}, fake.store.data, { functions: fake.store.data.functions.filter((x) => x !== label) });
  fake.store.revs = Object.assign({}, fake.store.revs, { functions: (fake.store.revs.functions || 0) + 1 });
  fake.fnRev = (fake.fnRev || 0) + 1;
  await fake.notifyStore({ what: 'functions', client: 'another' });
  const now = () => el(page, (b) => ({ page: b._page && b._page.page, fns: b._data.functions, said: b._$.toast.hidden ? '' : b._$.toast.textContent }));
  await until(async () => /any more/.test((await now()).said) || null, 8000).catch(() => null);
  const end = await now();
  check('0.39.0b13 taken off the list elsewhere: Home, and it is said', end.page === 'home' && /^Garage isn't a function any more\.$/.test(end.said), end);
  done();
});

// (0.39.0b10) a function that goes by this board's own doing (its label is gone first, and the registries are read again before the rest of
// the delete is done) isn't said to have gone somewhere else, over the message with Undo
test('0.39.0b10 A function this board takes off itself isn\'t said to be gone while that is at work', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = () => el(page, (b) => ({ cur: b._data.ui.current, page: b._page && b._page.page, said: b._$.toast.hidden ? '' : b._$.toast.textContent }));
  const was = await now();
  await el(page, async (b) => { b._acting = (b._acting || 0) + 1; b._data.functions = b._data.functions.filter((x) => x !== b._data.ui.current); await b._fnLeft(); });
  await page.waitForTimeout(1900);
  const mid = await now();
  check('0.39.0b10 this board is in the middle of it: nothing is said, and nothing opened in its place', mid.cur === was.cur && !mid.page && !/any more/.test(mid.said), { was, mid });
  await el(page, (b) => { b._acting -= 1; });
  await until(async () => /any more/.test((await now()).said) || null, 6000).catch(() => null);
  const end = await now();
  check('0.39.0b10 ... and with nothing of its own at work, it went elsewhere: said, and Home is shown', /^Garage isn't a function any more\.$/.test(end.said) && end.page === 'home', end);
  done();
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
  // the board's first read of this user's data fails (0.38.0rc25: it starts again and asks once more)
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
  check('0.10.0 a failed call is in the Diagnostics file: the kind of call, its type, its code', failed === 2 && !!e && e.kind === 'ws' && e.type === 'frontend/get_user_data', anon.json.board_errors);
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
  check('0.13.2 Trace opened from Debug has a way back, by name (0.39.0b10: the one way back every panel has) while keeping _drawerFocusBack as DOM element',
    await el(page, (b) => { const x = b._$.drawer.querySelector('.dhead [data-act="go-back"]'); return b._dw.state.mode === 'frame' && !!x && /^Back to /.test(x.getAttribute('aria-label')) && b._lensOf() === 'history' && b._drawerFocusBack instanceof Element; }));
  await fbq(page, '.drawer .dhead [data-act="go-back"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'debug') || null), 5000).catch(() => null);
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

  // Phase 2: saved checks have a store of their own, and are never inside a layout
  const chkSep = await el(page, async (b) => {
    const label = b._data.ui.current;
    await fbSeed(b, label, [{ id: 'sep1', name: 'Separate check', at: Date.now(), start: {}, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'ran', id: 'automation.garage_left_open' }] }]);
    // (a box moved and the layout saved: it must not hold the checks)
    b._layout(label).nodes['cover.garage_door'] = { x: 123, y: 456 };
    b._save();
    await b._savedNow();
    return { hasInChecks: b._checksOf(label).length === 1, hasInLayout: 'checks' in b._layout(label) };
  });
  const fakeChk = fake.checks[garage] || [];
  const fakeLay = (fake.store.data.layouts || {})[garage] || {};
  check('0.13.3 saved checks are kept in a store of their own, never in the layout',
    chkSep.hasInChecks && !chkSep.hasInLayout && fakeChk.length === 1 && fakeChk[0].id === 'sep1' && fakeLay.nodes['cover.garage_door'].x === 123 && !('checks' in fakeLay),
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
    const label = b._data.ui.current;
    await b._deleteFnDialog(label, false);
    await b._deleteGo();
    await b._savedNow();
    const afterDel = (b._data.checks || {})[label] || [];
    await b._undo();
    await b._savedNow();
    const restoredLabel = b._data.ui.current;
    const afterUndo = b._checksOf(restoredLabel);
    return { afterDelLen: afterDel.length, afterUndoLen: afterUndo.length, id: afterUndo[0] && afterUndo[0].id };
  });
  check('0.13.3 deleting a function removes its decoupled checks and Undo restores them',
    delUndoChecks.afterDelLen === 0 && delUndoChecks.afterUndoLen === 1 && delUndoChecks.id === 'sep1', delUndoChecks);


  check('0.13.2 audit fixes: no errors', page.logs.length === 0, page.logs);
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

test('0.18.0 layout: one toolbar row (Add, Undo, Redo, Layout, the inspect tools, Pause), Tools in the list, the mode shown, the Key closed and left out of the fit, a narrow board', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await page.setViewportSize({ width: 1400, height: 900 });
  // before any function is open: the studio and Explain are in the list's Tools (0.39.0: a fold, opened here)
  await el(page, (b) => { b._data.ui.navMore = true; b._data.ui.current = null; b._renderList(); });
  const tools = (await fbq(page, '.lnav').innerText()) + '\n' + (await fbq(page, '.lfoot').innerText());
  // (0.20.1: Explain a template moved into Template Studio, Replace entity / device joined in 0.20.0)
  // (0.37.0: the tools are the column's navigation, above the functions; Help and diagnostics stays at the foot)
  // (0.37.0, step 5: Import left the column: Home's "Sort them into functions" and a function's Add menu open it)
  check('0.18.0 Tools in the list: Template Studio, Replace entity / device, Help and diagnostics (Import has left it)', /Template Studio/.test(tools) && /Replace entity/.test(tools) && !/Explain a template/.test(tools) && !/Import/.test(tools) && /Help and diagnostics/.test(tools), tools);
  check('0.18.0 ... and the list\'s header has only New (0.37.0: the import is Sort into functions, among the pages above it)', (await fbq(page, '.lhead [data-act="import"]').count()) === 0 && (await fbq(page, '.lnav [data-act="import"]').count()) === 1 && (await fbq(page, '.lhead [data-act="newfn"]').count()) === 1);
  await toTool(page, 'tw-open');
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
  check('0.18.0 Layout: frame, note, auto-arrange, which way it flows, arrows, then Show', JSON.stringify(lay) === JSON.stringify(['frame', 'note', 'arr-go', 'arr-dir', 'arr-dir', 'hl', 'show-tog', 'show-tog', 'show-tog', 'show-tog', 'show-tog', 'nr-tog', 'tight']), lay);
  await page.keyboard.press('Escape');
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
  // (as it is painted: the frame's own measuring done)
  const box = (sel) => page.evaluate(async (s) => { await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); const e = document.querySelector('functions-board').shadowRoot.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; }, sel);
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
  // the narrowest phone: a line too long for it wraps, and the menu keeps off both edges
  await page.setViewportSize({ width: 360, height: 800 });
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await el(page, (b) => { b._menuEl.querySelector('.mi span').textContent = 'Draw the arrows of a lookup table only when the box they belong to is selected'; });
  const at = await until(async () => { const [m, t, b] = [await box('.menu'), await box('.tools'), await box('.board')]; return m && m.bottom <= t.top && m.left - b.left >= 6 && b.right - m.right >= 6 ? { m, t, b } : null; }, 2000).catch(() => null);
  check('0.39.0b10 a menu that grows as it stands there stays over the bar, clear of both edges of the screen', !!at, [await box('.menu'), await box('.tools')]);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  // a phone's gesture bar makes the bar taller (its safe area): the board makes room for all of it
  await el(page, (b) => { b._$.tools.style.paddingBottom = '40px'; b._barRoom(); });
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await fbq(page, '.drawer').waitFor({ timeout: 8000 });
  const [d, t] = [await box('.drawer'), await box('.tools')];
  check('0.18.1 a panel (History) ends above the bottom bar, however tall the phone makes it, so its last lines can be read', d.bottom <= t.top + 1, { d, t });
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
  // (0.39.0b7: they are there while there is something to undo, and to redo)
  await el(page, (b) => { const st = { text: 'x', undo: async () => {}, redo: async () => {} }; b._undoStack.push(st); b._redoStack.push(st); b._renderUndo(); });
  for (const w of [412, 360]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(300);
    const ph = await look();
    // (0.24.0: Undo and Redo moved to the top beside the name, so the bar has room for Tune)
    check(`0.21.0 phone (${w} px): the words sit under the icons, Undo and Redo as icons, nothing scrolled out of sight`, ph.compact && all(ph, ['undo', 'redo', 'lens:now']) && ph.over <= 0, ph);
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

// 0.23.2 found in a real home: a click on the board's empty space closes the drawer (not Home Assistant's editor, a
// sandbox or the debugger, which would lose what the board can't keep); Open Node-RED opens the app's page at the
// address Home Assistant's frontend has now (/app/<slug>; /hassio/ingress/<slug> was a 404); an On opening snapshot of
// an unchanged home isn't kept again but is marked checked, and the Snapshots dialog says so
test('0.23.2 click away closes the drawer; Node-RED\'s page; an unchanged snapshot marked checked', async ({ browser, fake }) => {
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
  check('0.23.2 ... and the Snapshots dialog says it was checked, unchanged', /nothing had changed by/i.test(rowText || ''), rowText);
  check('0.39.0b10 ... its second line begins as a sentence does', /Nothing had changed by/.test(rowText || ''), rowText);
  check('0.23.2 click away, Node-RED, checked: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.0 the registry (lib/registry.js): the map of what every part of the board uses of the others is read from the
// code; the trace says the same from the running board. With it on, a tour of the board's views reports each call
// from one part into another in order, and every call a part makes is one the map has; turned off, the methods are
// the board's own again
test('0.37.0 The registry: the trace reports calls between parts in order, and every call a part makes at run time is in the map', async ({ browser, fake }) => {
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
  const plugged = await el(page, (b) => ({ n: b._plugs().length, parts: b._plugs().every((g) => typeof g.part === 'string'), state: ['_tune', '_probs', '_chkConfs', '_watch', '_pick', '_tw', '_monSubs', '_testLog', '_secView', '_dbgSeq'].filter((k) => b[k] === undefined),
    tables: Object.keys(b._actionTables()).join(), mine: typeof b.plug }));
  check('0.37.0 each part plugs itself into the board: its state is made when the board starts, and its buttons\' table is under its own name beside core\'s three',
    plugged.n >= 20 && plugged.parts && plugged.state.length === 0 && /^canvas,drawer,dialogs,/.test(plugged.tables) && /\btune\b/.test(plugged.tables) && /\bfunctions\b/.test(plugged.tables) && plugged.mine === 'undefined', plugged);
  check('0.37.0 ... and its pages: Home health, Labels and Snapshots are found from their parts, each with its title', pages.length === 3 && pages.every((x) => typeof x === 'string' && x.length > 3) && new Set(pages).size === 3, pages);
  check('0.37.0 The registry: no errors', page.logs.length === 0, page.logs);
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
  await toTool(page, 'lm-open');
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
  await el(page, async (b) => { await b._snaps.take('named', { name: 'Before the change' }); });
  const sid = fake.snaps[fake.snaps.length - 1].meta.id;
  await el(page, async (b, aid) => { const cfg = Object.assign({}, await b._api('GET', `config/automation/config/${aid}`), { alias: 'Renamed since' }); await b._w.saveConfig('automation', aid, cfg); }, Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || '')));
  await toTool(page, 'snap-open');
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
  await el(page, (b) => { b._snapDraw(); });
  fake.answers = { 'functions_board/snapshot_apply': answer('snapshot_apply') };
  const histBefore = await page.evaluate(() => history.length);
  await fbq(page, '.page .snapdlg [data-act="snap-go"]:not([disabled])').click();
  await until(async () => ((await at()) === '/functions/-/snapshots' && (await fbq(page, '.page .snapdlg .snaplist section.snapgrp').count()) > 0) || null, 15000).catch(() => null);
  check('0.37.0 put back, the page is the list again (its address in the plan\'s place, so Back isn\'t the plan just carried out)',
    (await at()) === '/functions/-/snapshots' && (await el(page, (b) => !!(b._snr && b._snr.view === 'list' && b._snr.list)))
      && (await page.evaluate(() => history.length)) === histBefore, { at: await at(), histBefore, now: await page.evaluate(() => history.length) });

  // Replace: a page; what's picked is the page's own and stays while it shows
  await openFn(page, /garage/i);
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

test('0.36.7 a save that fails is tried again by itself, and at once when the connection comes back', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  page.allowFail = [/functions_board\/change/];
  let refused = 0;
  const refuse = () => { fake.answers = { 'functions_board/change': () => { refused++; throw { code: 'timeout', message: 'no answer' }; } }; };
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
  // (0.39.0b10: with something to undo, the icon went on every phone, and only from 416 px up did that keep the header on one line)
  const ico = async (w, app = true) => {
    await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(300);
    return el(page, (b, app) => {
      const bd = b._$.board, u = b._$.urtop.querySelector('[data-act="undo"]'), was = u.disabled, mid = (x) => { const r = x.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
      if (app) bd.classList.add('m-panel', 'narrow'); u.disabled = false;
      const out = { icon: !!b._$.title.querySelector(':scope>ha-icon').offsetWidth, one: Math.abs(mid(b._$.title.querySelector('.ttl')) - mid(b._$.viewsw)) < 12 };
      bd.classList.remove('m-panel', 'narrow'); u.disabled = was;
      return out;
    }, app);
  };
  const [gone, kept] = [{ icon: false, one: true }, { icon: true, one: false }], icons = [await ico(430), await ico(390), await ico(390, false), await ico(360, false)];
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
  check('0.39.0b10 ... and with something to undo its icon gives way only where that keeps all of it on one line, with Home Assistant\'s menu button in it and without', JSON.stringify(icons) === JSON.stringify([gone, kept, gone, kept]), icons);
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
  // (0.39.0b10) a row made of a name, what it has and two buttons, as Labels has: its words keep their room too, and the rest is behind a ⋮
  await el(page, (b) => b._showPage({ page: 'labels', parts: [] }));
  const lm = await until(() => el(page, (b) => { const l = [...b._$.page.querySelectorAll('.lmrow')]; return l.length ? l.map((r) => [Math.round(r.querySelector('.fbrm').getBoundingClientRect().width), !!r.querySelector('[data-act="lm-more"]')]) : null; }), 8000).catch(() => []);
  check('0.39.0b10 Labels on a phone: a row\'s words keep their room beside its buttons', lm.length > 1 && lm.every(([w]) => w >= 200), lm);
  check('0.39.0b10 ... and each has its ⋮', lm.length > 1 && lm.every(([, m]) => m), lm);
  await el(page, (b) => b._open(b._data.ui.current));
  await fbq(page, '.outline .olrow').first().waitFor({ timeout: 15000 });
  // the left column has the import again
  const nav = await el(page, (b) => [...b._$.list.querySelectorAll('.lnav [data-act]')].map((x) => x.dataset.act));
  check('0.37.0 Sort into functions (the import) is in the left column, in sight, after Home and the Map (0.39.0)', nav.slice(0, 3).join() === 'go-home,fm-open,import' && nav.includes('hh-open'), nav);
  // the sandbox: saved checks are a tab; Save as a check is beside Undo once something was done
  await el(page, (b, label) => fbSeed(b, label, [{ id: 'phok', name: 'Door left open starts the timer', at: 1, start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] }]), garage);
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
  const cks = await until(() => el(page, (b) => { const p = b._$.drawer.querySelector('.sbchk'), r = p.querySelector('.ckr'); return r && !r.classList.contains('ck-none') ? { shown: !p.hidden, cls: r.className, words: Math.round(r.querySelector('.rsm').getBoundingClientRect().width), btns: [...p.querySelectorAll('.fbb')].filter((x) => !x.closest('.ckr')).map((x) => x.dataset.act + (x.disabled ? '-' : '')).join(), acts: [...r.querySelectorAll('button[data-act]')].map((x) => x.dataset.act).join() } : null; }), 15000);
  check('0.37.0 the Checks tab lists each check with how it does now; over them Save as a check and Run, under them the ways to more', !!cks && cks.shown && /ck-ok/.test(cks.cls) && cks.btns === 'chk-save,chk-run,rules-edit,chk-explore,chk-import' && cks.acts === 'chk-fold,chk-more', cks);
  check('0.37.0 ... a check\'s words keep their room on a phone: its buttons go under them', !!cks && cks.words >= 220, cks);
  // what stays put has a solid ground and casts an edge onto what scrolls under it
  const pin = await el(page, (b) => { const cs = (q) => { const x = b._$.drawer.querySelector(q); return x ? getComputedStyle(x) : null; }; const t = cs('.sbtabs'), h = cs('.dhead'); return { tabs: t && t.boxShadow !== 'none' && t.position === 'relative', head: h && h.boxShadow !== 'none', pane: cs('.sbchk').boxShadow }; });
  check('0.37.0 the parts that stay put (the head, the tabs) cast an edge onto what scrolls under them; the scrolling part casts none', pin.tabs && pin.head && pin.pane === 'none', pin);
  await el(page, (b) => b._closeDrawer());
  // paused: only the board's own Pause, still in effect
  const pz = await el(page, (b, l) => {
    const autos = [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key), was = b._pauses, isOn = b._isOn.bind(b), onOff = b._onOff.bind(b);
    const tagOf = () => b._homeTagHtml(b._homeCard(l)).replace(/<[^>]+>/g, '');
    // (0.37.2: on, off or neither, _onOff, is what Home and the count go by)
    const off = new Set(); b._isOn = (id) => !off.has(id) && isOn(id); b._onOff = (id) => (off.has(id) ? false : onOff(id));
    const r = {};
    r.n = autos.filter((id) => b._hass.states[id]).length; r.none = tagOf();
    off.add(autos[0]); b._pauses = {}; r.someOff = tagOf();
    b._pauses = { [l]: { paused: true, holds: ['@person'], held_by: [], waiting: autos.slice(0, 2), pending: [], members: [] } }; off.add(autos[1]); r.paused = tagOf();
    off.delete(autos[1]); r.oneBack = tagOf();
    b._pauses = {}; autos.forEach((id) => off.add(id)); r.all = tagOf();
    b._isOn = isOn; delete b._onOff; b._pauses = was;
    return r;
  }, garage);
  check('0.37.0 a function with an automation off is not called paused: its card says how many are off; one somebody paused is Paused, with one of them on again by hand too (0.38.0rc11: a hold is what says so)',
    pz.n >= 2 && pz.none === '' && pz.someOff === `1 of ${pz.n} automations off` && pz.paused === 'Paused' && pz.oneBack === 'Paused', pz);
  check('0.37.0 ... and all of them off (not by the board\'s Pause) is said so, still not as paused', pz.all === `All ${pz.n} automations off`, pz);
  check('0.37.0 no errors', page.logs.length === 0, page.logs);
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
  check('0.37.0 ... its second the counts at the left and Board | List and Undo at the right, on one line under it (0.39.0b7: Redo when there is something to redo)', hd.n2 === 4 && !hd.two.redo && hd.s2 <= 3 && hd.under >= 24 && hd.two.off.r <= hd.two.prob.l && hd.two.prob.r <= hd.two.view.l && hd.two.view.r <= hd.two.undo.l, hd);
  check('0.37.0 ... nothing off the screen\'s edge, and the count of automations off in fewer words', hd.left >= 0 && hd.right <= hd.W && /1 of \d+ off/.test(hd.short), hd);
  // the list: Find, the order, how many and the ? on one line
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  // (0.39.0b7: behind the jump bar's first button)
  await fbq(page, '.outline .oljump [data-act="ol-find"]').click();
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

test('0.37.1b3 every template the board asks Home Assistant to render carries a time limit', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/render_template|templates are rendered|start_preview|template preview/];
  await openFn(page, /garage/i);
  const n0 = fake.calls.length;
  // the sandbox's and Template Studio's way (_renderRaw), and Template Studio's Custom Jinja as it's typed
  await el(page, (b) => b._renderRaw('{{ 1 }}', { x: 1 }).then(() => null, () => null));
  const C = require('../tpl/corpus.json');
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.trap_attr_math);
  await until(() => fake.calls.slice(n0).filter((c) => c.type === 'render_template').length >= 2 || null, 8000).catch(() => null);
  const sent = fake.calls.slice(n0).filter((c) => c.type === 'render_template').map((c) => c.msg.timeout);
  check('0.37.1b3 a template rendered for the board has a time limit (without one, a slow template stopped all of Home Assistant until it was done)',
    sent.length >= 2 && sent.every((t) => typeof t === 'number' && t > 0 && t <= 5), sent);
  await ctx.close();
});

test('0.37.1b5 a registry change while a page shows, with no function open, leaves the page where it is', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._data.ui.current = null; b._model = null; b._showPage({ page: 'labels', parts: [] }); });
  await el(page, (b) => b._reload());
  await page.waitForTimeout(300);
  const pg = await el(page, (b) => (b._page && b._page.page) || null);
  check('0.37.1b5 Labels showing and no function open: a registry change keeps Labels (it opened the first function over it)', pg === 'labels', pg);
  await ctx.close();
});

test('0.37.1b5 a language changed: the layout worker is stopped with the rest', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, (b) => { let stopped = false; const off = b._off, was = off.stop.bind(off); off.stop = () => { stopped = true; was(); }; b._relang(); return { stopped, fresh: b._off !== off }; });
  check('0.37.1b5 the board made again for another language stops its layout worker (it was dropped running)', r.stopped && r.fresh, r);
  await ctx.close();
});

test('0.38.0 what is made in an editor while the board is away joins the function, whatever the integration made meanwhile', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  const since = await el(page, (b) => (b._ents || []).reduce((m, e) => Math.max(m, e.created_at || 0), 0));
  // the integration's own entities for a function made meanwhile: more of them than the few looked at
  const proto = [...fake.entities.values()][0];
  for (let i = 0; i < 6; i++) fake.entities.set(`sensor.fb38_cap_${i}`, Object.assign({}, proto, { entity_id: `sensor.fb38_cap_${i}`, id: 'fb38cap' + i, unique_id: 'fn_x_' + i, platform: 'functions_board', labels: [], device_id: null, created_at: since + 1 + i }));
  fake.autos.fb38_cap = { alias: 'FB38 made away', triggers: [], actions: [] };
  await fake._automationSaved('fb38_cap');
  const aid = [...fake.entities.values()].find((e) => e.platform === 'automation' && e.unique_id === 'fb38_cap').entity_id;
  await page.evaluate(([l, s]) => sessionStorage.setItem('functions_board_capture', JSON.stringify({ label: l, kind: 'automation', since: s, at: Date.now() })), [g, since]);
  await el(page, (b) => b._resumeCapture());
  const got = await until(() => ((fake.entities.get(aid) || {}).labels || []).includes(g) || null, 8000);
  check('0.38.0 what is made in an editor while away joins the function, whatever the integration made meanwhile', !!got, fake.entities.get(aid));
  check('0.38.0 ... and none of the integration\'s own entities does', [...fake.entities.values()].filter((e) => e.platform === 'functions_board' && (e.labels || []).includes(g)).length === 0);
  await ctx.close();
});

test('0.38.0rc9 the Blueprints page: each blueprint, its YAML, a download and Home Assistant\'s import', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await page.evaluate(() => { window.__fbOpened = []; window.open = (u) => { window.__fbOpened.push(u); return null; }; });
  await toTool(page, 'bp-open');
  await fbq(page, '.page .bplist .fbsec').first().waitFor({ timeout: 8000 });
  const shown = await el(page, (b) => [...b._$.page.querySelectorAll('.bplist .fbsec')].map((x) => ({ name: x.querySelector('h4').textContent, say: x.querySelector('.bpsay p').textContent.length, acts: [...x.querySelectorAll('.bpacts [data-act]')].map((y) => y.dataset.act).filter((a) => a !== 'bp-more'), more: !!x.querySelector('[data-act="bp-more"]') })));
  check('0.38.0rc9 the Blueprints page lists every blueprint with what it does and its three actions, Home and away first, from the column',
    shown.length === 5 && shown[0].name === 'Home and away' && shown.every((x) => x.say > 80 && x.acts.join() === 'bp-import,bp-save,bp-yaml') && (await el(page, () => location.pathname.endsWith('/-/blueprints'))), shown);
  // (rc10) its purpose first, the rest under More about it
  const say0 = await el(page, (b) => b._$.page.querySelector('.fbsec[data-key="home_away.yaml"] .bpsay').textContent.length);
  await fbq(page, '.page .bplist .fbsec[data-key="home_away.yaml"] [data-act="bp-more"]').click();
  const say1 = await until(() => el(page, (b, n) => { const t = b._$.page.querySelector('.fbsec[data-key="home_away.yaml"] .bpsay').textContent.length; return t > n + 200 ? t : null; }, say0), 5000).catch(() => null);
  const exp = await el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="home_away.yaml"] [data-act="bp-more"]'); return x && x.getAttribute('aria-expanded'); });
  check('0.38.0rc10 each blueprint shows its purpose, and More about it shows the rest of what it does', shown.every((x) => x.more) && !!say1 && say0 < 400 && exp === 'true', { say0, say1, exp });
  await fbq(page, '.page .bplist .fbsec[data-key="home_away.yaml"] [data-act="bp-yaml"]').click();
  const yaml = await until(() => el(page, (b) => { const pre = b._$.page.querySelector('.fbsec[data-key="home_away.yaml"] pre.yprev'); return pre && pre.textContent; }), 5000).catch(() => null);
  await fbq(page, '.page .bplist .fbsec[data-key="home_away.yaml"] [data-act="bp-yaml"]').click();
  const gone = await until(() => el(page, (b) => !b._$.page.querySelector('.fbsec[data-key="home_away.yaml"] pre.yprev') || null), 5000).catch(() => null);
  check('0.38.0rc9 Show the YAML shows the blueprint\'s YAML, and Hide takes it away', !!yaml && /^blueprint:\n  name: "Functions Board: home and away"/.test(yaml) && /functions_board\.pause/.test(yaml) && !!gone, { yaml: yaml && yaml.slice(0, 80), gone });
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await fbq(page, '.page .bplist .fbsec[data-key="tell_me.yaml"] [data-act="bp-save"]').click();
  const d = await dl;
  check('0.38.0rc9 Download saves the blueprint\'s file, and says so', !!d && d.suggestedFilename() === 'functions_board_tell_me.yaml' && !!(await toastSaid(page, /saved on this device/)), d && d.suggestedFilename());
  await fbq(page, '.page .bplist .fbsec[data-key="home_away.yaml"] [data-act="bp-import"]').click();
  const opened = await el(page, () => window.__fbOpened.slice());
  const version = await el(page, (b) => b.constructor.VERSION || null);
  check('0.38.0rc9 Import opens Home Assistant\'s own import with the blueprint\'s address at the version installed', opened.length === 1 && opened[0].startsWith('/config/blueprint/dashboard/import?blueprint_url=')
    && /^https:\/\/github\.com\/ToolAndDieGuy\/functions-board\/blob\/v[0-9][^/]*\/blueprints\/automation\/functions_board\/home_away\.yaml$/.test(decodeURIComponent(opened[0].split('blueprint_url=')[1])), { opened, version });
  check('0.38.0rc9 the Blueprints page: nothing unknown asked, no errors', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

// 0.38.0rc25, a look over every view with pictures of each: what was found not right
test('0.38.0rc25 The GUI looked over: a page covers the canvas whole and a message on it can be pressed; the function\'s own tabs stay its own', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i), KEY = 'automation.garage_left_open';
  // the handle an arrow is drawn from, on the box selected, isn't drawn over a page
  await el(page, (b, k) => { b._centerOn(k); b._select(k); b._inspFollow(true); }, KEY);
  await until(() => el(page, (b) => { const h = b.shadowRoot.querySelector('.lh'); return (h && !h.hidden && h.offsetWidth > 0) || null; }), 5000);
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && !b._$.page.hidden) || null), 5000);
  const over = await el(page, (b) => { const h = b.shadowRoot.querySelector('.lh'), r = h.getBoundingClientRect(), e = b.shadowRoot.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { vis: getComputedStyle(h).visibility, page: !!(e && e.closest('.page')) }; });
  check('0.38.0rc25 with a page showing, nothing drawn over the canvas shows on it (the arrow handle did, a blue dot)', over.vis === 'hidden' && over.page, over);
  // a message's Undo on a page is pressed, not what is under it
  await el(page, (b) => { window.__pressed = 0; b._toast('Done', [{ text: 'Undo', fn: () => { window.__pressed++; } }]); });
  await fbq(page, '.toast button').click({ timeout: 4000 }).catch(() => null);
  check('0.38.0rc25 a message\'s Undo can be pressed while a page shows', (await page.evaluate(() => window.__pressed)) === 1);
  await openFn(page, /garage/i);
  // the function's panel after a box's: its tabs are its own, a state changing included
  await el(page, (b, k) => { b._select(k); b._inspFollow(true); }, KEY);
  await fbq(page, '.drawer .iacts').waitFor({ timeout: 5000 });
  await el(page, (b) => { b._closeDrawer(); b._select(null); });
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await fbq(page, '.drawer .ibar.ifn').waitFor({ timeout: 8000 });
  await el(page, (b) => b._renderNodebar());
  const tabsOf = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.ibar [role="tab"]')].map((x) => x.dataset.v).join());
  check('0.38.0rc25 the function\'s panel keeps its own tabs (Edit, Problems, Checks) when a state changes, a box looked at before it or not', (await tabsOf()) === 'tune,problems,checks', await tabsOf());
  // History of the whole function after one box's: every kind, not the tab that fitted the box
  await el(page, (b, k) => b._openDebug({ key: k, tab: 'run' }), KEY);
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._openDebug());
  check('0.38.0rc25 History opened on the whole function after one box shows every kind', (await el(page, (b) => b._dbgFlt)) === 'all' || (await fbq(page, '.drawer .dflt [aria-selected="true"]').getAttribute('data-v')) === 'all');
  await el(page, (b) => b._closeDrawer());
  // Template Studio starts from the function that is open
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  check('0.38.0rc25 a goal in Template Studio starts from the label of the function that is open', (await el(page, (b) => b._tsw.spec.src.id)) === lid, await el(page, (b) => b._tsw.spec.src));
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="custom"]').click();
  await el(page, (b) => { b._tsw.customState = ''; b._twDraw(); });
  check('0.38.0rc25 ... and Custom Jinja with nothing written says to write a template', /Write a template first/.test(await fbq(page, '.twdlg #fbdlgwhy').textContent()));
  check('0.38.0rc25 looked over: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.39.0b3 in Home Assistant's phone app the page is drawn edge to edge, and Home Assistant pads a custom panel by the safe
// areas the app hands it. The board was as tall as the screen under that padding, so the page scrolled: the header went off the
// top with a scroll of the list, and the toolbar was cut at rest (found on a real phone). What Home Assistant's own frontend
// does is held in tests/e2e/regress.test.js; here its padding is played on the fake
test('0.39.0 In the phone app\'s safe areas the board is as tall as what is left: the page can\'t scroll its header away', async ({ browser }) => {
  const { page } = await imported(browser, { viewport: { width: 412, height: 860 } });
  await openFn(page, /garage/i);
  const fit = () => el(page, (b) => { const r = (q) => { const x = b.shadowRoot.querySelector(q); return x ? x.getBoundingClientRect() : null; }, bar = r('.bar'), tb = r('.tbar, .toolbar, .fbar, .dock'), brd = r('.board');
    return { vh: window.innerHeight, page: document.documentElement.scrollHeight, board: [Math.round(brd.top), Math.round(brd.bottom)], bar: bar ? Math.round(bar.top) : null }; });
  const f0 = await fit();
  await page.evaluate(() => { const h = document.documentElement, host = document.querySelector('functions-board').parentElement; h.style.setProperty('--safe-area-inset-top', '40px'); h.style.setProperty('--safe-area-inset-bottom', '24px'); host.style.paddingTop = '40px'; host.style.paddingBottom = '24px'; host.style.boxSizing = 'content-box'; });
  await page.waitForTimeout(400);
  const f1 = await fit();
  check('0.39.0 with no safe areas the board is as tall as the screen', f0.page === f0.vh && f0.board.join() === `0,${f0.vh}` && f0.bar === 0, f0);
  check('0.39.0 under Home Assistant\'s padding for the app\'s safe areas the page is no taller than the screen: nothing to scroll the header off with', f1.page === f1.vh && f1.board.join() === `40,${f1.vh - 24}` && f1.bar === 40, f1);
  // and a scroll asked of the page moves nothing
  await page.evaluate(() => window.scrollTo(0, 200));
  await page.mouse.move(200, 300); await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  const f2 = await fit(), y = await page.evaluate(() => window.scrollY);
  check('0.39.0 ... and a scroll asked of the page leaves the header where it is', y === 0 && f2.bar === 40, { y, f2 });
  done();
});

test('0.38.0rc25 The GUI looked over on a phone: buttons at the right, tabs on one line, groups with room, no empty band', async ({ browser }) => {
  const { ctx, page } = await imported(browser, { viewport: { width: 412, height: 860 } });
  await openFn(page, /garage/i);
  await onBoard(page);
  const tops = (sel) => el(page, (b, s) => [...b.shadowRoot.querySelectorAll(s)].map((x) => Math.round(x.getBoundingClientRect().top)), sel);
  await el(page, (b) => b._openDebug());
  await fbq(page, '.drawer .dflt [role="tab"]').first().waitFor({ timeout: 8000 });
  const t = await tops('.drawer .dflt [role="tab"]');
  check('0.38.0rc25 phone: History\'s kinds are on one line (six since 0.39.0)', t.length === 6 && Math.max(...t) - Math.min(...t) < 4, t);
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._deleteItemDialog('automation.garage_left_open'));
  await fbq(page, '.modal .dftr .fbb-danger').waitFor({ timeout: 8000 });
  const foot = await el(page, (b) => { const f = b._$.modal.querySelector('.dft').getBoundingClientRect(), k = b._$.modal.querySelector('.dftr .fbb-danger').getBoundingClientRect(); return f.right - k.right; });
  check('0.38.0rc25 phone: a dialog\'s buttons are at its right, as they are with something at the left', foot < 40, foot);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await el(page, (b) => b._deleteFnDialog(b._data.ui.current, true));
  await fbq(page, '.modal .snapfirst').waitFor({ timeout: 8000 });
  const pad = await el(page, (b) => { const d = b._$.modal.querySelector('.fbdlg').getBoundingClientRect(), p = b._$.modal.querySelector('.snapfirst'); return p.getBoundingClientRect().left + parseFloat(getComputedStyle(p).paddingLeft) - d.left; });
  check('0.38.0rc25 phone: the line about the snapshot in Delete is in line with the rest of the dialog', pad >= 16, pad);
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await el(page, (b) => b._showPage({ page: 'snapshots', parts: [] }));
  await fbq(page, '.page .snaphead h4').first().waitFor({ timeout: 8000 });
  const sn = await el(page, (b) => { const g = b._$.page.querySelector('.snapgrp').getBoundingClientRect(), h = b._$.page.querySelector('.snaphead h4').getBoundingClientRect(), s = b._$.page.querySelector('.snapside').getBoundingClientRect(), st = b._$.page.getBoundingClientRect(), all = b._$.board.getBoundingClientRect(); return { left: h.left - g.left, right: g.right - s.right, band: all.bottom - st.bottom }; });
  check('0.38.0rc25 phone: a group of snapshots has room between its edge and its words', sn.left >= 8 && sn.right >= 8, sn);
  check('0.38.0rc25 phone: a page reaches the bottom (there is no toolbar under it to leave room for)', sn.band < 2, sn);
  // the browser bringing something into view never scrolls the board itself (it was half off the screen, its bars with it)
  const vpx = await el(page, (b) => { const v = b._$.vp; v.scrollLeft = 200; v.scrollTop = 100; const far = [...b._els.values()].pop(); if (far) far.scrollIntoView({ inline: 'end', block: 'end' }); return [v.scrollLeft, v.scrollTop]; });
  check('0.38.0rc25 phone: the board under its bars can\'t be scrolled away by the browser', vpx[0] === 0 && vpx[1] === 0, vpx);
  // the function's Edit with more in it than the sheet holds: its search box keeps its height
  await openFn(page, /morning/i);
  await el(page, (b) => b._openFnTune());
  await fbq(page, '.drawer .tfind').waitFor({ timeout: 8000 });
  await until(() => el(page, (b) => { const t = b._$.drawer.querySelector('.tune'); return (t && t.scrollHeight > t.clientHeight + 40) || null; }), 8000);
  const find = await el(page, (b) => Math.round(b._$.drawer.querySelector('.tfind').getBoundingClientRect().height));
  check('0.38.0rc25 phone: the search box in a function\'s Edit isn\'t squeezed by what is under it', find >= 38, find);
  await el(page, (b) => b._openTune(b._model.nodes.get('automation.morning_lights_and_blinds')));
  await fbq(page, '.drawer .tune .tjump').waitFor({ timeout: 8000 }).catch(() => null);
  const jump = await until(() => el(page, (b) => { const t = b._$.drawer.querySelector('.tune'), j = t && t.querySelector('.tjump'); return j && t.scrollHeight > t.clientHeight + 40 ? Math.round(j.getBoundingClientRect().height) : null; }), 8000);
  check('0.39.0b10 phone: ... nor the ways to its parts, in the Edit of an automation', jump >= 38, jump);
  check('0.38.0rc25 looked over on a phone: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0rc25 Five things said better: Paused by the name, Make active first, Nothing uses, two long texts folded', async ({ browser }) => {
  const { ctx, page } = await imported(browser, { viewport: { width: 412, height: 860 } });
  const garage = await openFn(page, /garage/i);
  await onBoard(page);
  // paused: said beside the name as on Home, not as so many off; one turned on by hand meanwhile is said
  const pz = await el(page, (b, l) => {
    const autos = [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key), was = b._pauses, onOff = b._onOff.bind(b);
    const off = new Set(autos); b._onOff = (id) => (off.has(id) ? false : onOff(id));
    const read = () => { b._renderPause(); const c = b._$.title.querySelector('.offchip'); return c ? { text: c.textContent.trim(), short: c.dataset.short, title: c.title, pz: c.classList.contains('pz'), tag: c.tagName, wide: Math.round(c.getBoundingClientRect().width) } : null; };
    const r = { n: autos.length }; b._pauses = {}; r.off = read();
    b._pauses = { [l]: { paused: true, holds: ['@person'], held_by: [], waiting: autos.slice(), pending: [], members: [] } }; r.paused = read();
    off.delete(autos[0]); r.one = read();
    off.clear(); r.allOn = read();
    b._pauses = {}; r.none = read();
    delete b._onOff; b._pauses = was; b._renderPause();
    return r;
  }, garage);
  check('0.38.0rc25 a paused function says Paused beside its name, and by whom; all off with no pause still says how many are off',
    pz.paused && pz.paused.text === 'Paused' && pz.paused.short === 'Paused' && pz.paused.pz && /^Paused by /.test(pz.paused.title) && pz.paused.wide > 20 && pz.off && pz.off.text === `All ${pz.n} automations off` && !pz.off.pz && pz.none === null, pz);
  check('0.38.0rc25 ... with one turned on by hand meanwhile it says so; with every one on it still says Paused, with no list of which are off to open',
    pz.one && pz.one.text === `Paused, 1 of ${pz.n} on` && pz.one.tag === 'BUTTON' && pz.allOn && pz.allOn.text === `Paused, ${pz.n} of ${pz.n} on` && pz.allOn.tag === 'SPAN', pz);
  // a version's row: Make active first, on the first line on a phone
  await el(page, (b) => b._lensGo('versions'));
  for (const name of ['One', 'Two']) {
    await fbq(page, '.drawer [data-act="ver-new"]').first().click();
    await fbq(page, '.modal input[name="vname"]').fill(name);
    await fbq(page, '.modal [data-act="ver-save"]').click();
    await until(() => el(page, (b, n) => ([...b._$.drawer.querySelectorAll('.vrow.on .vh b')].some((x) => x.textContent === n) ? 1 : null), name), 8000);
  }
  await until(() => el(page, (b) => (b._$.drawer.querySelector('.vrow:not(.on) .vb [data-act="ver-restore"]') ? 1 : null)), 8000);
  const vb = await el(page, (b) => { const x = [...b._$.drawer.querySelectorAll('.vrow:not(.on) .vb')].pop(); const k = x ? [...x.querySelectorAll('button')] : []; return { acts: k.map((e) => e.dataset.act), top: k.length ? k.map((e) => Math.round(e.getBoundingClientRect().top)) : [] }; });
  check('0.38.0rc25 Make active is the first of a saved version\'s buttons, on the first line on a phone', vb.acts[0] === 'ver-restore' && vb.top[0] === Math.min(...vb.top), vb);
  await el(page, (b) => b._closeDrawer());
  // Help: what holds for all of it, then three groups, closed, each opening onto its list
  await el(page, (b) => b._aboutModal());
  await fbq(page, '.modal .dlg.about').waitFor({ timeout: 8000 });
  const help = () => el(page, (b) => { const d = b._$.modal.querySelector('.dlg.about'), f = [...d.querySelectorAll('details')]; return { p: [...d.querySelectorAll('p')].slice(0, 2).map((x) => x.textContent), f: f.map((x) => [x.open, x.querySelectorAll('li').length, x.getBoundingClientRect().height > 60]) }; });
  const h0 = await help();
  await fbq(page, '.modal .dlg.about details summary').first().click();
  const h1 = await help();
  check('0.38.0rc25 Help says first what holds for every change, then lists what the board changes in three groups that open',
    /^Every change is shown/.test(h0.p[0]) && /^Nothing leaves/.test(h0.p[1]) && h0.f.length === 3 && h0.f.every((x) => !x[0] && !x[2] && x[1] >= 5) && h1.f[0][0] && h1.f[0][2] && !h1.f[1][0], { h0, h1 });
  await el(page, (b) => b._closeModal());
  // Sort into functions opens on the groups
  await el(page, (b) => b._openManager());
  await until(() => el(page, (b) => (b._$.page.querySelector('.mgr .mgh') ? 1 : null)), 20000);
  const so = await el(page, (b) => { const d = b._$.page.querySelector('.mgr .fbfold'), g = b._$.page.querySelector('.mgr .mgh, .mgr .cand.left'), i = b._$.page.querySelector('.mintro'); return { open: d && d.open, how: d ? /belong|trigger, change or call/.test(d.textContent) : null, gap: Math.round(g.getBoundingClientRect().top - i.getBoundingClientRect().top) }; });
  check('0.38.0rc25 Sort into functions opens on the groups: how they are made is folded over them', so.open === false && so.how && so.gap < 160, so);
  // Home health: the part that lists helpers and blueprints says neither alone
  await el(page, (b) => b._showPage({ page: 'health', parts: ['unused'] }));
  await until(() => el(page, (b) => (b._$.page.querySelector('.fbsec[data-key="orph"]') ? 1 : null)), 20000);
  const hh = await el(page, (b) => { const n = b._hh.res.orphans.length, m = b._hh.res.blueprints.length; b._hh.res.looked.complete = true; if (!n) b._hh.res.orphans = ['input_boolean.a_forgotten']; if (!m) b._hh.res.blueprints = [{ dom: 'script', path: 'x/y.yaml', name: 'Y' }]; b._hhDraw(); const s = b._$.page.querySelector('.fbsec[data-key="orph"]'); return { name: s.getAttribute('aria-label') || s.querySelector('h4').firstChild.textContent.trim(), subs: [...s.querySelectorAll('.hhsub')].map((x) => x.textContent) }; });
  check('0.38.0rc25 Home health: Nothing uses, with helpers and blueprints each under their own heading and count', hh.name === 'Nothing uses' && hh.subs.length === 2 && /^\d+ helpers? nothing uses$/.test(hh.subs[0]) && /^\d+ blueprints? nothing uses$/.test(hh.subs[1]), hh);
  check('0.38.0rc25 five things: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0rc25 A start that fails is tried again: never the welcome with no functions, and the person\'s view kept', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, async (b) => { b._data.ui.probe25 = 'mine'; b._save(); await b._flushSave(); });
  page.allowFail = [/./];
  for (const type of ['functions_board/get', 'frontend/get_user_data', 'config/entity_registry/list']) {
    fake.faults = [{ on: (k, m) => !!m && m.type === type && (type !== 'frontend/get_user_data' || m.key === 'functions_board_ui'), how: 'refuse', times: 2 }];
    await page.goto(BASE + '/functions/garage');
    const said = await until(() => el(page, (b) => (b._$ && !b._$.empty.hidden && b._$.empty.textContent) || null), 8000).catch(() => '');
    const up = await until(() => el(page, (b) => (b._data && !b._booting && b._model && b._$.empty.hidden && b.shadowRoot.querySelectorAll('.fn').length) || null), 12000).catch(() => 0);
    const st = await el(page, (b) => ({ mode: b._storeMode, mine: b._data && b._data.ui.probe25, subs: (b._unsubs || []).length }));
    check(`0.38.0rc25 ${type} failing twice as the board starts: it says it couldn't start and is trying again, then is up with its functions, kept where they were`,
      /couldn't start/.test(said || '') && /Trying again/.test(said || '') && !/Welcome/.test(said || '') && up === 3 && st.mode === 'shared' && st.mine === 'mine', { said, up, st, hit: fake.faulted.length });
  }
  fake.faults = [];
  await ctx.close();
});

test('0.38.0rc25 Another language picked while the board is reading: it starts again whole, and not in the middle of an action', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, () => { customElements.get('functions-board').STR.nl = { add_menu: 'Toevoegen' }; });
  const lang = (l) => el(page, (b, x) => { b.hass = Object.assign({}, b._hass, { language: x }); }, l);
  const look = () => el(page, (b) => ({ tool: (b.shadowRoot.querySelector('[data-act="add-menu"] span') || {}).textContent, rows: b.shadowRoot.querySelectorAll('.fn').length, booting: !!b._booting, empty: b._$.empty.hidden ? '' : b._$.empty.textContent }));
  // the registries are being read again (as they are a moment after an import) when the language changes: that read
  // ends in the board that asked, not in the one that started since (it left it an empty list to start from)
  let go; fake.gates = { 'config/entity_registry/list': new Promise((r) => { go = r; }) };
  await el(page, (b) => { b._store.changed('reg'); b._reload(); });
  await page.waitForTimeout(300);
  fake.gates = {};
  // (the old read answers just as the new board loads its data)
  let data; fake.gates = { 'functions_board/get': new Promise((r) => { data = r; }) };
  const asked = () => fake.calls.filter((c) => c.type === 'functions_board/get').length, before = asked();
  await lang('nl');
  go(); await page.waitForTimeout(400);
  data(); fake.gates = {};
  await until(async () => { const s = await look(); return (!s.booting && s.rows) || null; }, 10000).catch(() => null);
  // (started once: a start that failed asks again, and would be up a second later)
  const a = Object.assign(await look(), { starts: asked() - before });
  check('0.38.0rc25 a language picked while the registries are being read: the board is up in it at the first try, with its functions', a.tool === 'Toevoegen' && a.rows === 3 && a.starts === 1 && !a.empty, a);
  // an action at work is done first
  const busy = await el(page, (b) => { b._acting = 1; b.hass = Object.assign({}, b._hass, { language: 'en' }); const mid = b._lang; b._acting = 0; b.hass = Object.assign({}, b._hass, { language: 'en' }); return { mid, after: b._lang }; });
  check('0.38.0rc25 ... and never in the middle of an action: once it is done', busy.mid === 'nl' && busy.after === 'en', busy);
  await until(async () => { const s = await look(); return (!s.booting && s.rows) || null; }, 10000).catch(() => null);
  // what is paused, and snapshots, slow to answer: the functions are there without them
  for (const type of ['functions_board/pause_state', 'functions_board/snapshots']) {
    let ok; fake.gates = { [type]: new Promise((r) => { ok = r; }) };
    await page.goto(BASE + '/functions/garage');
    const up = await until(async () => { const s = await look().catch(() => null); return (s && !s.booting && s.rows) || null; }, 9000).catch(() => 0);
    ok(); fake.gates = {};
    check(`0.38.0rc25 ${type} slow to answer: the functions are listed without it`, up === 3, up);
  }
  check('0.38.0rc25 another language: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.39.0b10 a message stood in the middle at the bottom: over Edit's Save, the sandbox's step buttons, a panel's last row
test('0.39.0 A message stands clear of what is at the bottom, and of a panel, on a wide screen and on a phone', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const over = (what) => el(page, (b, sels) => { const t = b._$.toast, r = t.getBoundingClientRect(), hit = (x) => { const q = x.getBoundingClientRect(); return q.width > 1 && q.height > 1 && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }; return { shown: !t.hidden && r.height > 10, on: sels.filter((s) => [...b.shadowRoot.querySelectorAll(s)].some(hit)), in: r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, w: Math.round(r.width) }; }, what);
  const say = async () => { await el(page, (b) => b._toast('Something was saved', [{ text: 'Undo', fn: () => {} }])); await page.waitForTimeout(400); };
  const BOTTOM = ['.drawer .tfoot', '.zoom', '.tools', '.drawer .sbstep', '.litbar'];
  await el(page, (b) => { b._select('automation.garage_left_open'); b._inspShow(); });
  await until(() => el(page, (b) => b._inspBox() || null), 5000);
  await say();
  const a = await over(BOTTOM.concat('.drawer'));
  check('0.39.0b10 beside a panel: in the part of the board it leaves, over nothing that can be pressed', a.shown && a.in && a.on.length === 0, a);
  await el(page, (b) => { b._select(null); b._closeDrawer(); return b._openFnTune(); });
  await fbq(page, '.drawer .tfoot').waitFor();
  await say();
  const c = await over(BOTTOM);
  check('0.39.0b10 over Edit: clear of its foot, where Save is', c.shown && c.in && c.on.length === 0, c);
  await page.setViewportSize({ width: 412, height: 880 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  await say();
  const d = await over(BOTTOM);
  check('0.39.0b10 ... on a phone too, and over the bar at the bottom', d.shown && d.in && d.on.length === 0, d);
  check('0.39.0b10 a message’s place: no errors', page.logs.length === 0, page.logs);
  await page.context().close();
});

test('0.39.0b16 What an area holds changed elsewhere: the board reads it, though nothing of it is a box here', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await until(() => el(page, (b) => (b._model && !b._busyLoading) || null), 5000);
  await sleep(1500);
  const id = await el(page, (b) => b._ents.map((e) => e.entity_id).find((k) => /^light\./.test(k) && !b._model.nodes.has(k))), area = fake.areas[0].area_id, was = await el(page, (b, k) => b._entMap.get(k).area_id || null, id);
  const reads = () => fake.calls.filter((c) => c.type === 'config/entity_registry/list').length, n0 = reads();
  await ws(page, { type: 'config/entity_registry/update', entity_id: id, icon: 'mdi:lamp' });
  await sleep(1800);
  const n1 = reads();
  await ws(page, { type: 'config/entity_registry/update', entity_id: id, area_id: area });
  const now = await until(() => el(page, (b, a) => ((b._entMap.get(a[0]) || {}).area_id === a[1] ? a[1] : null), [id, area]), 6000);
  check('0.39.0b16 an entity put in an area elsewhere is read again, no box of it here', !!id && was !== area && now === area, [id, was, now]);
  check('0.39.0b16 ... and another icon for it isn\'t worth that', n1 === n0, [n0, n1]);
  check('0.39.0b16 what an area holds: no errors', page.logs.length === 0, page.logs);
});

test.afterAll(() => done());
