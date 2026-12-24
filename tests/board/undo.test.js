// Undo and Redo, and the write gateway behind them.
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece } = require('./common');
const { check, done } = suite('board-undo');

// 0.22.0 the write gateway: every change to Home Assistant goes through this._w. The board's own calls only ask (a
// change handed to them is refused before it's sent), nothing is changed while
// the integration isn't set up (0.38.0rc25), and what the board's buttons do still works through it
test('0.22.0 Write gateway: changes only through it, and none while the integration is off', async ({ browser, fake }) => {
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
  // the integration turned off in Home Assistant while the page is open: told so, and nothing is changed
  await fake.notifyStore({ what: 'set_up', on: false, client: '' });
  await until(() => el(page, (b) => b._setUp === false || null), 5000).catch(() => null);
  const off = await el(page, async (b) => {
    const out = {};
    const go = async (k, f) => { try { await f(); out[k] = 'sent'; } catch (e) { out[k] = e.code; } };
    await go('save', () => b._w.saveConfig('automation', 'x1', { alias: 'x' }));
    await go('pause', () => b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' }));
    out.log = b._w.log.slice(-2).map((x) => x.kind + ':' + x.ok);
    out.imported = b._w.log.length > 2 && b._w.log.slice(0, -2).every((x) => x.ok);
    return out;
  });
  check('0.38.0rc25 the integration off: a config and a pause are refused, saying so', off.save === 'not_set_up' && off.pause === 'not_set_up', off);
  check('0.22.0 ... and the gateway\'s log says what it refused', off.log.join() === 'automation.save:false,automation.turn_off:false', off.log);
  check('0.22.0 ... the import before it went through the gateway too', off.imported, off);
  check('0.22.0 ... nothing refused reached Home Assistant', !fake.calls.some((c) => (c.kind === 'api' && c.method === 'POST') || c.kind === 'svc' || (c.type === 'config/entity_registry/update')), fake.calls.map((c) => c.type || c.path));
  await fake.notifyStore({ what: 'set_up', on: true, client: '' });
  await until(() => el(page, (b) => b._setUp === true || null), 5000).catch(() => null);
  const on = await el(page, async (b) => { try { await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' }); return 'sent'; } catch (e) { return e.code; } });
  check('0.38.0rc25 ... and on again, it goes', on === 'sent', on);
  await ctx.close();
});

// 0.22.0 undo made by the gateway: an undo step from a recorder checks first that what it changed is still as it
// left it; changed elsewhere since, Undo says so and leaves it alone (Undo anyway is the person's to choose)
test('0.22.0 Recorded undo: changed elsewhere since, Undo says so and changes nothing', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await el(page, async (b, label) => {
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
    const afterA = { undo: b._undoStack.map((x) => x.text), redo: b._redoStack.map((x) => x.text) };
    // (0.37.1) the second Undo after the first's check, while its write runs: the step on top is then another one,
    // so only Undo being busy keeps it from starting
    const wlog = [];
    const slow = (name) => ({ text: name, label: b._data.ui.current, undo: async () => { wlog.push('undo ' + name); await new Promise((ok) => setTimeout(ok, 200)); }, redo: async () => {} });
    b._undoStack = [slow('C'), slow('D')]; b._redoStack = [];
    const first = b._undo();
    await new Promise((ok) => setTimeout(ok, 50));
    await Promise.all([first, b._undo()]);
    const writing = { log: wlog, undo: b._undoStack.map((x) => x.text), redo: b._redoStack.map((x) => x.text) };
    b._undoStack = []; b._redoStack = [];
    return { log, afterBoth, writing, ...afterA };
  });
  check('0.22.2 a second Undo while the first is writing does nothing: D undone, C still there', r.writing && r.writing.log.join() === 'undo D' && r.writing.undo.join() === 'C' && r.writing.redo.join() === 'D', r);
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

// 0.23.0 (1c): Undo for edits made in Home Assistant's editor (automations, scripts, scenes) — opening the editor
// keeps the stored config and starts a Before-a-change snapshot in the background without blocking the drawer;
// several saves in one editor session coalesce into one Recorder note step; Undo restores pre-open config and Redo
// reapplies the latest save; the board's own Writer.saveConfig calls (including Undo/Redo) are ignored; closing a
// non-tab drawer stops watching so later outside edits trigger the changed-since check; newtab keeps watching;
// YAML-only items with no stored config record nothing and report no error
test('0.23.0 Editor undo: automation, script and scene edits, background snapshot, coalescing, Undo/Redo, and ignoring board saves', async ({ browser, fake }) => {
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

test('0.37.1b2 the net leaves a change set alone while its action is still at work', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_net2';
  await addPiece(page, fake, K, { alias: 'Net two', mode: 'single', triggers: [], conditions: [], actions: [{ delay: { seconds: 30 } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  const before = await el(page, (b) => b._undoStack.length);
  // an action at work: it has written, and waits (longer than the net's idle time) before it records its step
  await el(page, async (b) => {
    const btn = document.createElement('button'); b.shadowRoot.appendChild(btn);
    let done; window.__going = new Promise((r) => { done = r; }); window.__done = done;
    b._busy(btn, window.__going, 'fb-test');
    const rec = b._rec(); window.__rec2 = rec;
    const cur = await b._readStoredConfig('automation', 'fbfb_net2');
    await rec.saveConfig('automation', 'fbfb_net2', Object.assign({}, cur, { alias: 'Net two, changed' }));
  });
  await new Promise((r) => setTimeout(r, 11000));
  const mid = await el(page, (b, n) => ({ steps: b._undoStack.slice(n).map((x) => x.text), toast: (b.shadowRoot.querySelector('.toast:not([hidden])') || {}).textContent || '' }), before);
  check('0.37.1b2 the net leaves a change set alone while its action is at work (it made it a step, "stopped part way")', mid.steps.length === 0 && !/stopped part way/.test(mid.toast), mid);
  const end = await el(page, async (b, n) => { const kept = b._keep(window.__rec2, { label: null, text: 'Mine, done' }); window.__done(); await window.__going; return { kept: !!kept, steps: b._undoStack.slice(n).map((x) => x.text), acting: b._acting }; }, before);
  check('0.37.1b2 ... and the action records its own step, once', end.kept && end.steps.join() === 'Mine, done' && end.acting === 0, end);
  await ctx.close();
});

test('0.37.1 the net: a change set that holds a write and is never made a step becomes one by itself', async ({ browser, fake }) => {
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
  check('0.37.1 ... and recorded by its caller after all, the caller\'s step takes its place', !!named.kept && named.n === 1 && named.text === 'Mine', named);
  await el(page, (b) => b._undo());
  check('0.37.1 ... its Undo puts back what was there', (await until(() => (!stored() ? true : null), 8000).catch(() => false)) === true);
  check('0.37.1 no errors (the net)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.1, a fourth review: 12) Undo anyway is the step it was offered for: a step that gave way while its check ran
// offers nothing, and a button offered before a step was added does nothing (it undid the new step, unchecked)
test('0.37.1 a fourth review: Undo anyway and Redo anyway act only on their own step', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, async (b) => {
    const out = {};
    const anyway = () => b._toastActs.find((a) => /anyway/i.test(a.text));
    for (const dir of ['undo', 'redo']) {
      const from = () => (dir === 'undo' ? b._undoStack : b._redoStack);
      const go = () => (dir === 'undo' ? b._undo() : b._redo());
      const put = (st) => { if (dir === 'undo') b._history(st); else { b._redoStack.push(st); b._histGen = (b._histGen || 0) + 1; } };
      // the step added while the first's check is read
      let ran = [], open;
      const gate = new Promise((res) => { open = res; });
      b._undoStack = []; b._redoStack = []; b._toastActs = [];
      const mk = (name, check) => ({ label: null, text: name, check, undo: async () => { ran.push('undo ' + name); }, redo: async () => { ran.push('redo ' + name); } });
      put(mk('A', () => gate));
      const going = go();
      put(mk('B', async () => { ran.push('checked B'); return false; }));
      open(false);
      await going;
      const offered = !!anyway();
      if (anyway()) await anyway().fn();
      out[dir + 'During'] = { ran, offered, left: from().map((s) => s.text) };
      // the step added after the warning was shown
      ran = [];
      b._undoStack = []; b._redoStack = []; b._toastActs = [];
      put(mk('C', async () => false));
      await go();
      const btn = anyway();
      put(mk('D', async () => { ran.push('checked D'); return false; }));
      if (btn) await btn.fn();
      out[dir + 'After'] = { ran, offered: !!btn, left: from().map((s) => s.text) };
      // nothing added: Undo anyway does its own step
      ran = [];
      b._undoStack = []; b._redoStack = []; b._toastActs = [];
      put(mk('E', async () => false));
      await go();
      if (anyway()) await anyway().fn();
      out[dir + 'Own'] = { ran, left: from().map((s) => s.text) };
    }
    b._undoStack = []; b._redoStack = [];
    return out;
  });
  for (const dir of ['undo', 'redo']) {
    const d = r[dir + 'During'], a = r[dir + 'After'], o = r[dir + 'Own'];
    check(`0.37.1 a fourth review (12): ${dir}: a step that gave way while its check ran offers no "anyway", and nothing runs (it offered one, which ran B unchecked)`, d && !d.offered && d.ran.length === 0 && d.left.join() === 'A,B', d);
    check(`0.37.1 a fourth review (12): ${dir}: a button offered before a step was added does nothing, to either step`, a && a.offered && a.ran.length === 0 && a.left.join() === 'C,D', a);
    check(`0.37.1 a fourth review (12): ${dir}: with nothing added, "anyway" does its own step`, o && o.ran.join() === dir + ' E' && o.left.length === 0, o);
  }
  await ctx.close();
});

test('0.37.1b5 a box\'s Turn off from its menu is an undo step', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const key = await el(page, (b) => { b._undoStack = []; b._redoStack = []; b._renderUndo(); return [...b._model.nodes.keys()].find((k) => k.startsWith('automation.') && b._hass.states[k] && b._hass.states[k].state === 'on'); });
  await el(page, async (b, k) => { b._sel = k; await b._nodeAction('toggle'); }, key);
  await until(() => (fake.states.get(key).state === 'off') || null, 8000).catch(() => null);
  const st = await el(page, (b) => ({ n: b._undoStack.length, text: (b._undoStack[b._undoStack.length - 1] || {}).text }));
  await el(page, (b) => b._undo());
  await until(() => (fake.states.get(key).state === 'on') || null, 8000).catch(() => null);
  check('0.37.1b5 an automation turned off from its box is an undo step ("Turn off …"), and Undo turns it back on', st.n === 1 && /^Turn off/.test(st.text || '') && fake.states.get(key).state === 'on', { st, now: fake.states.get(key).state });
  await ctx.close();
});

test.afterAll(() => done());
