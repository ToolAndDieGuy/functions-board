// Making and deleting functions and items, and what uses what.
const { test } = require('./fixtures');
const { session, ws, fbq, board, until, suite, openFn, sleep } = require('./helpers');
const { imported, el, stepNamed, addPiece, rows, catOf, labelNamed, said, GLO, toastOf, tops, delGarage, chkNamed } = require('./common');
const { check, done } = suite('board-functions');

test('0.11.0 deleting a function and its items: the review says what is shared, by what, and that it stays', async ({ browser, fake }) => {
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
  check('0.11.0 deleting with what\'s shared: no errors', page.logs.length === 0, page.logs);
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

test('0.27.0 Impact Preview: deleting an item lists what uses it; deleting a function asks about what only a dashboard shows; Tune\'s Review says what else uses a change', async ({ browser, fake }) => {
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
  check('0.27.0 Impact Preview, deleting: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.11 the delete dialog says when it couldn\'t read, and offers to try again; an area renamed is followed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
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

test('0.36.6 a delete dialog closed while it reads stays closed; Node-RED\'s flows unread mean nothing is called unused', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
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

test('0.37.1b5 deleting several items: what another of them uses waits for it, whatever order they came in', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, async (b) => {
    const was = { delNow: b._delNow, w: b._w }, gone = [];
    b._delNow = async (p) => ({ now: { how: 'config', dom: p.dom, cid: p.cid, id: p.id, name: p.name }, same: true });
    // (0.38.0: deleted by the integration, asked through the gateway)
    b._w = { engine: async (type, m) => { gone.push(m.entity_id.split('.')[1]); return { kept: 'k' }; } };
    const item = (id, usedBy) => ({ can: true, how: 'config', id, dom: id.split('.')[0], cid: id.split('.')[1], name: id, usedBy });
    // the script an automation of the batch calls comes first
    const a = await b._deleteItems([item('script.b', ['automation.a']), item('automation.a', [])]);
    const first = { gone: gone.slice(), failed: a.failed };
    gone.length = 0;
    // two that use each other: neither can go first
    const c = await b._deleteItems([item('script.x', ['script.y']), item('script.y', ['script.x'])]);
    b._delNow = was.delNow; b._w = was.w;
    return { first, loop: { gone: gone.slice(), failed: c.failed.length } };
  });
  check('0.37.1b5 a script the batch\'s automation calls, met first, is deleted after it (it was refused as used); two using each other are both kept and said',
    r.first.gone.join() === 'a,b' && r.first.failed.length === 0 && r.loop.gone.length === 0 && r.loop.failed === 2, r);
  await ctx.close();
});

test('0.37.1b6 a function made with its categories: Undo and Redo through one change set', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.list [data-act="newfn"]').first().click();
  await fbq(page, '.modal input[name=name]').fill('Porch light');
  const box = fbq(page, '.modal input[name=cats]');
  if (await box.count()) await box.check();
  await fbq(page, '.modal [data-act="modal-save"]').click();
  const lid = await until(() => labelNamed(fake, 'Porch light'), 8000);
  await until(() => el(page, (b, l) => b._data.functions.includes(l) || null, lid), 8000);
  const made = { cats: catOf(fake, 'Porch light'), on: await el(page, (b, l) => b._data.functions.includes(l), lid) };
  check('0.37.1b6 a function made: its label, a category in each scope, on the list', !!lid && made.cats.every(Boolean) && made.on, { lid, made });
  await el(page, (b) => b._undo());
  await until(() => !labelNamed(fake, 'Porch light') || null, 8000);
  const undone = { cats: catOf(fake, 'Porch light'), on: await el(page, (b, l) => b._data.functions.includes(l), lid) };
  check('0.37.1b6 ... undone: the label and its categories deleted, and off the list', undone.cats.every((x) => !x) && !undone.on, undone);
  await el(page, (b) => b._redo());
  const lid2 = await until(() => labelNamed(fake, 'Porch light'), 8000);
  await until(() => catOf(fake, 'Porch light').every(Boolean) || null, 8000);
  const cats2 = catOf(fake, 'Porch light');
  const redone = await el(page, (b, l) => ({ on: b._data.functions.includes(l), cats: (b._data.layouts[l] || {}).categories || null }), lid2);
  // (Home Assistant makes a label's id from its name: made again, it may have the one it had)
  check('0.37.1b6 ... redone: made again under new ids, and the board\'s own data follows them (on the list, its layout naming the new categories)', !!lid2 && redone.on && cats2.every((c, i) => c && c !== made.cats[i]) && !!redone.cats && Object.values(redone.cats).every((c) => cats2.includes(c)), { lid2, redone, cats2 });
  await ws(page, { type: 'config/entity_registry/update', entity_id: 'cover.garage_door', labels: [...((fake.entities.get('cover.garage_door') || {}).labels || []), lid2] });
  await el(page, (b) => b._undo());
  const told = await said(page);
  check('0.37.1b6 ... the label given to something else since: Undo asks (changed since) and deletes nothing', /changed since|somewhere else/i.test(told) && !!labelNamed(fake, 'Porch light') && catOf(fake, 'Porch light').every(Boolean), told);
  check('0.37.1b6 a function made, undone and redone: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1b6 a function deleted with its categories: Undo puts the label back on what had it, Redo asks when something new has it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const ids = ['cover.garage_door', 'automation.garage_left_open'];
  await el(page, (b, x) => b._importGroup('Side gate', 'mdi:gate', 'indigo', x, true), ids);
  const lid = labelNamed(fake, 'Side gate');
  await ws(page, { type: 'config/area_registry/update', area_id: 'kitchen', labels: [lid] });
  await el(page, async (b, l) => { b._store.changed('reg'); await b._reload(); await b._open(l); }, lid);
  await fbq(page, '.title [data-act="fn-menu"]').click();
  await fbq(page, '.menu [data-act="fnm-del"]').click();
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const dc = fbq(page, '.modal [data-delcats]');
  if (await dc.count()) await dc.check();
  await fbq(page, '.modal [data-act="del-go"]').click();
  // (the categories go after the label)
  await until(() => (!labelNamed(fake, 'Side gate') && !catOf(fake, 'Side gate')[0]) || null, 8000);
  // (0.38.0rc24) ... and the step is made when the last answer is in: Undo before it has nothing of this to take back
  await stepNamed(page, /Delete/);
  const has = (id, l) => ((fake.entities.get(id) || {}).labels || []).includes(l);
  check('0.37.1b6 a function deleted with its categories: the label off everything, the category gone', ids.every((id) => !has(id, lid)) && !catOf(fake, 'Side gate')[0] && !(fake.areas.find((a) => a.area_id === 'kitchen').labels || []).includes(lid), null);
  await el(page, (b) => b._undo());
  const lid2 = await until(() => labelNamed(fake, 'Side gate'), 8000);
  await until(() => ids.every((id) => has(id, lid2)) || null, 8000);
  const cat2 = catOf(fake, 'Side gate')[0];
  const back = await el(page, (b, l) => ({ on: b._data.functions.includes(l), cats: (b._data.layouts[l] || {}).categories || null }), lid2);
  check('0.37.1b6 ... undone: the label made again and put back on each piece and the area, the category made again with what was filed under it, the function back with its layout naming them', !!lid2 && ids.every((id) => has(id, lid2)) && (fake.areas.find((a) => a.area_id === 'kitchen').labels || []).includes(lid2) && !!cat2 && back.on && !!back.cats && Object.values(back.cats).includes(cat2) && fake.labels.filter((l) => l.name === 'Side gate').length === 1, { lid2, cat2, back });
  const other = [...fake.entities.values()].find((e) => !ids.includes(e.entity_id) && !(e.labels || []).includes(lid2));
  await ws(page, { type: 'config/entity_registry/update', entity_id: other.entity_id, labels: [...(other.labels || []), lid2] });
  await el(page, (b) => b._redo());
  const told = await said(page);
  check('0.37.1b6 ... given to something else since: Redo asks and takes it off nothing', /changed since|somewhere else/i.test(told) && !!labelNamed(fake, 'Side gate') && has(other.entity_id, lid2), { told, other: other.entity_id });
  await ctx.close();
});

test('0.37.1b6 a function deleted, undone while the areas can\'t be read: Undo stops and says so, and Undo again carries on (the label made once)', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const name = fake.labels.find((l) => l.label_id === garage).name;
  await ws(page, { type: 'config/area_registry/update', area_id: 'kitchen', labels: [garage] });
  await el(page, (b) => { b._store.changed('reg'); return b._reload(); });
  await fbq(page, '.title [data-act="fn-menu"]').click();
  await fbq(page, '.menu [data-act="fnm-del"]').click();
  await fbq(page, '.modal [data-act="del-go"]').click();
  await until(() => el(page, (b) => (b._$.modal.hidden && b._undoStack.length) || null), 10000);
  // (0.38.0rc24) what the delete set off is over first: a registry event coming late read the areas and took the fault
  await fake.idle(500);
  page.allowFail = [/area_registry\/list/];
  // (0.38.0rc24) every read of the areas while this Undo runs, not the first one: the board's own reload of the
  // registries (which goes on without the areas) took a fault meant for the Undo's read whenever it came first
  fake.faults = [{ how: 'refuse', on: (k, m) => k === 'ws' && m.type === 'config/area_registry/list', code: 'unknown_error', message: 'Not now' }];
  await el(page, (b) => b._undo());
  const first = { told: await said(page), back: await el(page, (b, n) => b._data.functions.some((l) => b._fnName(l) === n), name), top: await el(page, (b) => (b._undoStack[b._undoStack.length - 1] || {}).text) };
  fake.faults = [];
  await el(page, (b) => b._undo());
  const back = await until(() => el(page, (b, n) => b._data.functions.some((l) => b._fnName(l) === n) || null, name), 10000).catch(() => null);
  const lid2 = (fake.labels.find((l) => l.name === name) || {}).label_id;
  check('0.37.1b6 the areas\' list unreadable while a deleted function is undone: Undo stops part way and says so, the step kept', /stopped/i.test(first.told) && !first.back && /Delete/.test(first.top || ''), first);
  check('0.37.1b6 ... Undo again carries on: the function back, the area given the label again, the label made once', !!back && !!lid2 && (fake.areas.find((a) => a.area_id === 'kitchen').labels || []).includes(lid2) && fake.labels.filter((l) => l.name === name).length === 1, { back, lid2, labels: fake.labels.map((l) => l.name) });
  await ctx.close();
});

test('0.37.2 a function deleted, undone after its automation was renamed and another made under the old id: the label goes to the one that had it (R3)', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  await delGarage(page, label, null, true);
  await until(() => !fake.labels.some((l) => l.label_id === label) || null, 8000);
  await ws(page, { type: 'config/entity_registry/update', entity_id: GLO, new_entity_id: GLO + '_moved' });
  await fake.api('POST', 'config/automation/config/other', { alias: 'Garage left open', triggers: [], conditions: [], actions: [] });
  await until(() => fake.entities.get(GLO) || null, 5000);
  await el(page, (b) => b._undo());
  const back = await until(() => (fake.labels.find((l) => l.name === 'Garage') || {}).label_id || null, 8000);
  await fake.idle(500);
  const moved = fake.entities.get(GLO + '_moved') || {}, other = fake.entities.get(GLO) || {};
  check('0.37.2 (R3) the automation renamed since gets the label back; the other one made under its old entity id is left alone', (moved.labels || []).includes(back) && !(other.labels || []).includes(back) && !Object.keys(other.categories || {}).length, { moved, other });
  check('0.37.2 (R3) ... the other one is said', /Not given back|something else has its entity ID/i.test(await toastOf(page)) || (other.unique_id === 'other'), await toastOf(page));
  await ctx.close();
});

test('0.37.2 a function deleted and undone, a check saved on another board, then Redo: it asks, and the check stays (R4)', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  await delGarage(page, label, null, false);
  await until(() => !fake.labels.some((l) => l.label_id === label) || null, 8000);
  await el(page, (b) => b._undo());
  const back = await until(() => (fake.labels.find((l) => l.name === 'Garage') || {}).label_id || null, 8000);
  await until(() => el(page, (b, l) => b._data.functions.includes(l) || null, back), 8000);
  await new Promise((ok) => setTimeout(ok, 2000));
  const chk = { id: 'c1', name: 'Second editor', at: 0, items: [], steps: [{ op: 'next' }], answers: [], start: { 'cover.garage_door': { state: 'closed', attributes: {} } }, expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }] };
  await fake.ws({ type: 'functions_board/set_checks', label: back, checks: [chk], client: 'another' });
  await until(() => el(page, (b, l) => b._checksOf(l).some((c) => c.name === 'Second editor') || null, back), 8000);
  await el(page, (b) => b._redo());
  await new Promise((ok) => setTimeout(ok, 2200));
  const told = await toastOf(page), st = await tops(page);
  check('0.37.2 (R4) Redo asks (changed since), and the function and the other board\'s check stay', /changed since|somewhere else/i.test(told) && st.fns.includes(back) && (fake.checks[back] || []).some((c) => c.name === 'Second editor'), { told, st, checks: fake.checks[back] });
  await ctx.close();
});

for (const reg of ['label', 'category']) test(`0.37.2 a function deleted, its ${reg}'s delete answered with nothing: a step all the same, and Undo puts it back (R6)`, async ({ browser, fake }) => {
  {
    const { ctx, page } = await imported(browser);
    const label = await openFn(page, /garage/i);
    page.allowFail = [new RegExp(reg + '_registry/delete')];
    fake.faults = [{ how: 'lost', on: (k, m) => k === 'ws' && m.type === `config/${reg}_registry/delete`, times: 1 }];
    await delGarage(page, label, null, true);
    await fake.idle(800);
    fake.faults = [];
    const after = await tops(page);
    check(`0.37.2 (R6) the ${reg}'s delete answered with nothing: the function is deleted, and its Undo is the step to Undo`, !after.fns.includes(label) && /Delete Garage/.test(after.undo || ''), after);
    await el(page, (b) => b._undo());
    await fake.idle(800);
    const lid = (fake.labels.find((l) => l.name === 'Garage') || {}).label_id;
    const cat = ((fake.categories.automation || []).find((c) => c.name === 'Garage') || {}).category_id;
    check(`0.37.2 (R6) ... Undo puts the label and the category back, the automation filed and labelled`, !!lid && !!cat && ((fake.entities.get(GLO) || {}).labels || []).includes(lid) && ((fake.entities.get(GLO) || {}).categories || {}).automation === cat, { lid, cat, e: fake.entities.get(GLO) });
    await ctx.close();
  }
});

for (const how of ['swap', 'add']) test(`0.37.2 Undo of a function's delete, the registry changed while it runs (${how}): the label goes to the one that had it, with what it has then (F2)`, async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  await delGarage(page, label, null, true);
  await until(() => !fake.labels.some((l) => l.label_id === label) || null, 8000);
  const old = fake.ws.bind(fake);
  let made = false, sawList = false, ran = false;
  fake.ws = async (m) => {
    if (made && m.type === 'config/entity_registry/list') sawList = true;
    if (sawList && !ran && m.type === 'config/device_registry/list') {
      ran = true;
      if (how === 'swap') {
        await old({ type: 'config/entity_registry/update', entity_id: GLO, new_entity_id: GLO + '_moved' });
        await fake.api('POST', 'config/automation/config/other', { alias: 'Garage left open', triggers: [], conditions: [], actions: [] });
      } else await old({ type: 'config/entity_registry/update', entity_id: GLO, labels: ['morning'] });
    }
    const r = await old(m);
    if (m.type === 'config/label_registry/create') made = true;
    return r;
  };
  await el(page, (b) => b._undo());
  const back = await until(() => (fake.labels.find((l) => l.name === 'Garage') || {}).label_id || null, 8000);
  await fake.idle(800);
  fake.ws = old;
  if (how === 'swap') {
    const moved = fake.entities.get(GLO + '_moved') || {}, other = fake.entities.get(GLO) || {};
    check('0.37.2 (F2) renamed while Undo ran, another made under its old id: the label goes to the one that had it, not the other', ran && (moved.labels || []).includes(back) && !(other.labels || []).includes(back), { ran, moved: moved.labels, other: other.labels });
  } else {
    const e = fake.entities.get(GLO) || {};
    check('0.37.2 (F2) a label given while Undo ran is kept beside the one put back', ran && (e.labels || []).includes(back) && (e.labels || []).includes('morning'), { ran, labels: e.labels });
  }
  await ctx.close();
});

test('0.37.2 a check saved on another board while Redo runs is kept, and the function only leaves the list (F3)', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  await delGarage(page, label, null, false);
  await until(() => !fake.labels.some((l) => l.label_id === label) || null, 8000);
  await el(page, (b) => b._undo());
  const back = await until(() => (fake.labels.find((l) => l.name === 'Garage') || {}).label_id || null, 8000);
  await new Promise((ok) => setTimeout(ok, 1800));
  const old = fake.ws.bind(fake);
  let active = true;
  fake.ws = async (m) => {
    if (active && m.type === 'config/label_registry/delete') {
      active = false;
      await old({ type: 'functions_board/set_checks', label: back, checks: [chkNamed('Second editor')], client: 'another' });
      await new Promise((ok) => setTimeout(ok, 1400));
    }
    return old(m);
  };
  await el(page, (b) => b._redo());
  await new Promise((ok) => setTimeout(ok, 2400));
  fake.ws = old;
  const st = await tops(page), told = await toastOf(page);
  check('0.37.2 (F3) Redo done in Home Assistant, the check saved meanwhile kept (stored and on the board), the function off the list, and said', !active && !st.fns.includes(back) && (fake.checks[back] || []).some((c) => c.name === 'Second editor') && /kept/.test(told), { st, told, stored: fake.checks[back] });
  await el(page, (b) => b._undo());
  await until(() => el(page, (b, l) => b._data.functions.includes(l) || null, back), 8000).catch(() => null);
  check('0.37.2 (F3) ... Undo brings the function back with the check kept', (await el(page, (b, l) => b._checksOf(l).map((c) => c.name).join(), back)) === 'Second editor', null);
  await ctx.close();
});

test('0.37.2 Redo of a function\'s delete whose label delete got no answer: read back, done (F4)', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const label = await openFn(page, /garage/i);
  await delGarage(page, label, null, true);
  await until(() => !fake.labels.some((l) => l.label_id === label) || null, 8000);
  await el(page, (b) => b._undo());
  const back = await until(() => (fake.labels.find((l) => l.name === 'Garage') || {}).label_id || null, 8000);
  await fake.idle(500);
  page.allowFail = [/label_registry\/delete/];
  fake.faults = [{ how: 'lost', on: (k, m) => k === 'ws' && m.type === 'config/label_registry/delete', times: 1 }];
  await el(page, (b) => b._redo());
  await fake.idle(800);
  fake.faults = [];
  const st = await tops(page);
  check('0.37.2 (F4) the label\'s delete answered with nothing during Redo, and it is gone: Redo is done (the function off the list, the category gone too, the step back in Undo)', !fake.labels.some((l) => l.label_id === back) && !st.fns.includes(back) && !((fake.categories.automation || []).some((c) => c.name === 'Garage')) && /Delete Garage/.test(st.undo || ''), st);
  await ctx.close();
});

test('An automation deleted and put back while the board reads it is read again, not shown with nothing in it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const K = 'automation.garage_left_open';
  const arrows = () => el(page, (b, k) => (b._model ? b._model.edges.filter((e) => e.from === k || e.to === k).length : 0), K);
  const n = await until(arrows, 8000);
  fake.faults = [{ how: 'refuse', code: 'not_found', message: 'Entity not found', on: (k, m) => m.type === 'automation/config' && m.entity_id === K, times: 1 }];
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const now = (await until(async () => ((await arrows()) === n ? n : null), 8000).catch(() => null)) || await arrows();
  check('it was asked for while it was gone, and again once it was back: its arrows are there', fake.faulted.length === 1 && n > 0 && now === n, { faulted: fake.faulted.length, n, now });
  check('... and nothing is reported as failed', page.logs.length === 0, page.logs);
  await ctx.close();
});

test.afterAll(() => done());
