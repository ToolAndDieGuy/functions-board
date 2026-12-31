// Accessibility, on the fake Home Assistant (layer 3; it was on the real one until 0.9.1): what a keyboard and a screen reader get from the board.
//
//   X1  axe-core (WCAG 2.2 A and AA rules) finds nothing on the board, the Key, a selected box, the debugger,
//       runs, versions, the sandbox, the save-a-check dialog, About, Diagnostics and the import manager,
//       in dark mode and in light mode
//   X2  no words on a box are faded with opacity (axe judges only what's on screen at the moment it looks)
//   K   the keyboard: one box in the tab order, arrow keys move between boxes, Space selects, Enter opens,
//       dialogs take focus, keep it and give it back, the drawer takes focus and gives it back, Escape closes
//   N   what's read out: a box says what it shows and its problems; the list's count says what it counts
//   M   less motion: with the system set to reduce motion, a flow shows its last step instead of playing
//   FC  forced colors (0.37.3): what marks a picked box or a choice made shows by an outline
const fs = require('fs');
const { chromium, fbq, board, until, suite, freshBoard, current, importAll, openFn, ws, svc } = require('./helpers');

const { test } = require('./fixtures');
const { check, done } = suite('board-a11y');
const PID = 'fba11y1', PKEY = 'automation.garage_a11y_points_at_gone';
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: [process.cwd(), __dirname] }), 'utf8');
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b).catch((e) => { throw new Error(m + ' ' + p + ': ' + JSON.stringify(e)); }), [method, p, body]);
// what has focus inside the board: its tag, classes, and the box or button it is
const focused = (page) => el(page, (b) => { const a = b.shadowRoot.activeElement; return a ? { tag: a.tagName.toLowerCase(), cls: a.className && a.className.baseVal !== undefined ? a.className.baseVal : a.className, key: a.dataset && a.dataset.key, act: a.dataset && a.dataset.act, inModal: b._$.modal.contains(a), inDrawer: b._$.drawer.contains(a) } : null; });

// colours are judged at rest: a box pulsing for a run in progress is caught halfway otherwise (the pulses stop
// for less motion; what's left on screen is the same)
async function audit(page, name, found) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(150);
  await page.addScriptTag({ content: AXE }).catch(() => {});
  const v = await board(page).evaluate(async (b) => {
    const res = await window.axe.run(b, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return res.violations.map((x) => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 3).map((n) => n.target.join(' > ').slice(-70) + ' ' + ((n.any[0] || {}).message || '').replace(/^Element has /, '').slice(0, 110) + ' ' + n.html.slice(0, 60)).join(' | ')}`);
  });
  v.forEach((x) => found.push(`${name}: ${x}`));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

test('a11y', async ({ browser }) => {

  // X1: axe across every view, both colour schemes
  for (const light of [false, true]) {
    const { page, ctx } = await freshBoard(browser, { viewport: { width: 1400, height: 880 }, light });
    page.allowFail = [/^trace\/get$/, /^supervisor\/api$/];
    const found = [];
    await importAll(page);
    const lid = await openFn(page, /garage/i);
    // with a problem on it, so the marks, the count and the Problems drawer are looked at too
    await api(page, 'POST', `config/automation/config/${PID}`, { alias: 'Garage a11y points at gone', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_gone', to: 'open' }], actions: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] });
    await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], PKEY), 10000);
    await svc(page, 'automation', 'turn_off', {}, { entity_id: PKEY });
    await ws(page, { type: 'config/entity_registry/update', entity_id: PKEY, labels: [lid] });
    await until(() => el(page, (b) => (b._model && (b._model.problems || []).length >= 2) || null), 15000);
    await page.waitForTimeout(600);
    await audit(page, 'board', found);
    await fbq(page, '.pchip').click(); await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
    await audit(page, 'problems', found);
    // (0.37.0) the function's Checks tab: one check that passes and one that fails, then none
    await el(page, (b) => fbSeed(b, b._data.ui.current, [{ id: 'a11ok', name: 'Door left open starts the timer', at: 1, start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] },
      { id: 'a11bad', name: 'Expects the wrong thing', at: 1, start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] }]));
    await fbq(page, '.drawer .ibar.ifn [data-act="insp-tab"][data-v="checks"]').click();
    await until(() => el(page, (b) => { const r = [...b._$.drawer.querySelectorAll('.fchk .ckr')]; return (r.length === 2 && r.every((x) => !x.classList.contains('ck-none'))) || null; }), 15000);
    await audit(page, 'the function\'s panel, Checks', found);
    await el(page, async (b) => { await fbSeed(b, b._data.ui.current, []); b._checksDraw(); b._applyCheckProblems(b._data.ui.current); });
    await page.waitForTimeout(300);
    await audit(page, 'the function\'s panel, no checks', found);
    await fbq(page, '.drawer .ibar.ifn [data-act="insp-tab"][data-v="problems"]').click();
    await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
    // one dismissed: the header's Dismissed button and the dismissed list
    await fbq(page, '.drawer [data-act="pdis"]').first().click();
    await fbq(page, '.pdchip').waitFor({ timeout: 5000 });
    await fbq(page, '.pdchip').click(); await fbq(page, '.drawer .probs [data-act="pdis-back"]').first().waitFor({ timeout: 5000 });
    await el(page, (b) => { b._$.toast.hidden = true; });  // the toast after dismissing would sit over the drawer's foot
    await audit(page, 'dismissed', found);
    await fbq(page, '.drawer [data-act="pdis-back"]').first().click();
    await el(page, (b) => b._closeDrawer());
    await fbq(page, '[data-act="legend"]').first().click(); await page.waitForTimeout(400);
    await audit(page, 'key', found);
    await fbq(page, '[data-act="legend"]').first().click();
    await el(page, (b) => b._select('cover.garage_door')); await page.waitForTimeout(400);
    await audit(page, 'selected box', found);
    // (0.37.0) the list: the same function as rows, a row selected with the box's bar in it, a search with nothing found,
    // and narrow (where it's what a board opens on)
    await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click(); await page.waitForTimeout(400);
    await audit(page, 'list, a row selected', found);
    await el(page, (b) => b._select(null));
    await fbq(page, '.outline .olsort').selectOption('problems'); await page.waitForTimeout(200);
    await audit(page, 'list, problems first', found);
    await fbq(page, '.outline .olq').fill('zzz'); await page.waitForTimeout(300);
    await audit(page, 'list, nothing found', found);
    await fbq(page, '.outline [data-act="ol-clear"]').click();
    await fbq(page, '.outline .olsort').selectOption('role');
    await page.setViewportSize({ width: 412, height: 860 }); await page.waitForTimeout(500);
    await el(page, (b) => b._select('cover.garage_door')); await page.waitForTimeout(300);
    await audit(page, 'list on a narrow board', found);
    // (0.37.0) the row's panel as a phone's sheet, two thirds high and the whole screen
    await el(page, (b) => b._inspShow());
    await fbq(page, '.drawer.sheet .ibar').waitFor({ timeout: 5000 }); await page.waitForTimeout(500);
    await audit(page, 'the sheet on a narrow board', found);
    await fbq(page, '.shgrip').click(); await page.waitForTimeout(400);
    await audit(page, 'the sheet, the whole screen', found);
    await fbq(page, '.shgrip').click(); await page.waitForTimeout(300);
    await page.setViewportSize({ width: 1400, height: 860 }); await page.waitForTimeout(500);
    await el(page, (b) => b._select(null));
    await until(() => el(page, (b) => !b._dw.state || null), 5000);
    await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click(); await page.waitForTimeout(300);
    // 0.23.0: selected frame overlay (8 handles + floating toolbar, and Move frame alone active state)
    await el(page, (b) => b._addFrame()); await page.waitForTimeout(300);
    await audit(page, 'selected frame', found);
    await fbq(page, '.framebar [data-act="frame-alone"]').click(); await page.waitForTimeout(200);
    await audit(page, 'selected frame, move alone', found);
    await fbq(page, '.framebar [data-act="fdel"]').click(); await page.waitForTimeout(200);
    // 0.30.0: a section, folded (the box, then selected with its bar) and open (the bar back, the dashed boxes outside it)
    await el(page, (b) => {
      const n = b._model.nodes.get('cover.garage_door'), L = b._layout(b._model.label);
      L.frames.push({ id: 'fa11y', title: 'Door', x: n.x - 12, y: n.y - 40, w: n.w + 24, h: n.h + 52 });
      b._render(); b._selectFrame('fa11y'); b._secMake('fa11y'); b._secFold('fa11y', true); b._selectFrame(null); b._render();
    });
    await fbq(page, '.frame.folded .secbox').waitFor({ timeout: 5000 });
    await audit(page, 'folded section', found);
    await fbq(page, '.frame.folded .secbox').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    await audit(page, 'folded section, selected', found);
    await el(page, (b) => b._secOpen('fa11y')); await page.waitForTimeout(300);
    await audit(page, 'section open', found);
    await el(page, (b) => { b._secClose(); b._secFold('fa11y', false); const L = b._layout(b._model.label); L.frames = L.frames.filter((f) => f.id !== 'fa11y'); b._selectFrame(null); b._render(); });
    // 0.28.0: a bundle's tray (its heading and Keep as frame), on an invented model put in for the audit
    await el(page, (b) => {
      const mk = (key) => ({ key, kind: 'member', domain: key.split('.')[0], name: key.split('.')[1], icon: 'mdi:circle-outline', badges: new Set(), w: 240, h: 62, x: 0, y: 0 });
      const ks = [1, 2, 3, 4, 5].map((i) => 'input_number.s' + i), nodes = new Map(['automation.flow', ...ks].map((k) => [k, mk(k)]));
      b._model = { label: 'fbx-a11y-bundle', nodes, edges: ks.map((k) => ({ id: k + '>automation.flow', from: k, to: 'automation.flow', role: 'condition', svcs: new Set(), tfs: [], anyTrig: true })) };
      b._layout('fbx-a11y-bundle').nodes = {};
      b._place(); b._render();
    });
    await fbq(page, '.tray .bkeep').waitFor({ state: 'attached', timeout: 5000 });
    await audit(page, 'bundle tray', found);
    await fbq(page, '.tray .bkeep').focus(); await page.waitForTimeout(150);
    await audit(page, 'bundle tray, Keep as frame focused', found);
    await el(page, (b, l) => b._open(l), lid);
    await fbq(page, '.nodes .node[data-key="cover.garage_door"]').waitFor({ timeout: 10000 });
    // (0.37.0) the lenses. History: rows of every kind, a row picked (its step bar and Why?), one piece's runs with
    // the earlier ones under their line, paused. Then Versions.
    await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
    await fbq(page, '.drawer .dtl').waitFor({ timeout: 5000 }); await page.waitForTimeout(1200);
    await el(page, (b) => {
      const t = Date.now(), rn = (x) => ({ domain: 'automation', item_id: 'x', run_id: x });
      b._dbgAdd({ id: 'st:a11y', kind: 'state', t: t - 5000, key: 'cover.garage_door', state: 'open', by: { kind: 'user', text: 'Someone' } });
      b._dbgAdd({ id: 'run:a11y1', kind: 'run', t: t - 4000, key: 'automation.garage_left_open', state: 'stopped', exec: 'error', err: 'Door not reachable', run: rn('a1') });
      b._dbgAdd({ id: 'run:a11y2', kind: 'run', t: t - 3500, key: 'automation.garage_left_open', nt: true, run: rn('a2') });
      b._dbgAdd({ id: 'run:a11y3', kind: 'run', t: t - 3000, key: 'automation.garage_left_open', state: 'running', run: rn('a3') });
      b._dbgAdd({ id: 'run:a11y4', kind: 'run', t: t - 2500, key: 'automation.garage_left_open', state: 'stopped', exec: 'timeout', run: rn('a4') });
      b._dbgAdd({ id: 'run:a11yold', kind: 'run', t: t - 30 * 3600000, key: 'automation.garage_left_open', state: 'stopped', exec: 'finished', old: true, run: rn('a5') });
      b._dbgAdd({ id: 'call:a11y', kind: 'call', t: t - 1000, svc: 'cover.close_cover', ents: ['cover.garage_door'] });
      b._renderDbg();
    });
    await audit(page, 'history', found);
    await fbq(page, '.drawer .dtl .dbrow[data-id="st:a11y"]').click();
    await fbq(page, '.drawer .dstep [data-act="dbg-why"]').waitFor({ timeout: 5000 }); await page.waitForTimeout(900);
    await audit(page, 'history, a row picked', found);
    await el(page, (b) => { b._clearLit(); b._openDebug({ key: 'automation.garage_left_open', tab: 'run' }); });
    await fbq(page, '.drawer .dtl .dbend').waitFor({ timeout: 5000 });
    await audit(page, 'history, one piece and its runs', found);
    await fbq(page, '.drawer .dpause [data-act="dbg-pause"]').click(); await page.waitForTimeout(300);
    await audit(page, 'history, paused', found);
    // (0.39.0) the edits and what the checks said, one of each opened; the panel over the whole width; finding anything; the map
    await el(page, (b) => {
      const now = Date.now(), lid = b._data.ui.current, ck = (id, why) => ({ id, name: 'Check ' + id, ...(why ? { why } : {}) });
      b._openDebug();
      b._fl = { label: lid, days: 90, by: new Map([['e', { busy: false, err: '', items: { 'automation.garage_left_open': [{ id: 'x', name: 'G', cfg: { id: 'x', alias: 'G', triggers: [{ trigger: 'time', at: '05:00:00' }], actions: [] } }, { id: 'x', name: 'G', cfg: { id: 'x', alias: 'G', triggers: [{ trigger: 'time', at: '06:00:00' }], actions: [] } }] } }]]) };
      const add = (row, t, kind) => b._dbgAdd({ id: 'log:' + row.id, kind, t, key: null, ents: row.items || [], row, old: true });
      add({ id: 'e', kind: 'edited', items: ['automation.garage_left_open'] }, now - 9e6, 'edit'); add({ id: 'k', kind: 'checks', ok: [ck('1')], failed: [ck('2', 'It stayed on')], unsure: [ck('3', 'Nothing to go by')] }, now - 8e6, 'check');
      b._dbgFlt = 'edit'; b._dbgPick('log:e');
    });
    await fbq(page, '.drawer .fldet').waitFor({ timeout: 5000 });
    await audit(page, 'history, an edit opened', found);
    await el(page, (b) => { b._dbgPick('log:k'); b._sheetToggle(); });
    await audit(page, 'history, a check opened, over the whole width', found);
    await el(page, (b) => { b._closeDrawer(); b._palOpen(); });
    await audit(page, 'find or do anything', found);
    await fbq(page, '.palin').fill('garage');
    await audit(page, 'find or do anything, typed', found);
    await page.keyboard.press('Escape');
    await el(page, (b) => b._showPage({ page: 'map', parts: [] }));
    await fbq(page, '.page .fmap .fmscroll, .page .fmap .fmnone').first().waitFor({ timeout: 8000 });
    await audit(page, 'the map', found);
    // (0.39.0b3) its words, in the drawer
    if (await fbq(page, '.page .fmbar [data-act="fm-list"]').count()) { await fbq(page, '.page .fmbar [data-act="fm-list"]').click(); await fbq(page, '.drawer .fmside').waitFor({ timeout: 8000 }); await audit(page, 'the map, its list', found); await el(page, (b) => b._closeDrawer()); }
    await el(page, (b) => b._pageToBoard());
    // (0.37.0) the panel: a box's Overview, with its row of tabs
    // (step 4) opened by selecting the box: its actions above the tabs
    await el(page, (b) => { b._select('automation.garage_left_open'); b._inspShow(); });
    await fbq(page, '.drawer .iacts').waitFor({ timeout: 5000 });
    await fbq(page, '.drawer [data-act="insp-tab"][data-v="overview"]').click();
    await fbq(page, '.drawer .ovw').waitFor({ timeout: 5000 }); await fbq(page, '.drawer .iacts').waitFor({ timeout: 5000 }); await page.waitForTimeout(700);
    await audit(page, 'the panel, Overview', found);
    await el(page, (b) => b._select(null));
    await until(() => el(page, (b) => !b._dw.state || null), 5000);
    await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
    await fbq(page, '.drawer .dhead').waitFor({ timeout: 5000 }); await page.waitForTimeout(1200);
    await audit(page, 'versions', found);
    await el(page, (b) => b._closeDrawer());
    // 0.24.0 the Tune panel; 0.37.0 as sentences with knobs: every value shown (those not listed added), a step
    // switched off from its menu, a value pinned
    await el(page, (b) => b._openTune(b._model.nodes.get('automation.garage_left_open')));
    await fbq(page, '.drawer .tune .tlines').first().waitFor({ timeout: 8000 });
    await el(page, (b) => { const t = b._tune.cur.items[0]; b._tuneModel(t).fields.forEach((x) => b._tuneExtra(t.key).add(JSON.stringify(x.f.path))); b._tuneDraw(); });
    await el(page, (b) => b._$.drawer.querySelector('.tune [data-act="tune-step"]').click());
    await el(page, (b) => b._menuEl.querySelector('[data-act="tune-on"]').click());
    await el(page, (b) => b._$.drawer.querySelector('.tune [data-act="tune-pin"][data-sig]').click());
    await page.waitForTimeout(300);
    await audit(page, 'tune', found);
    await el(page, (b) => b._$.drawer.querySelector('.tune [data-act="tune-step"]').click());
    await audit(page, 'tune, a step\'s menu', found);
    // an edit compared with what is saved: one check that breaks, one that can't tell; then a rule in its check's editor, and
    // the first difference in the sandbox
    await el(page, async (b) => {
      b._closeMenu(); const L = b._data.ui.current, st = b._hass.states, base = { at: Date.now(), items: [], answers: [], steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }, { op: 'advance', ms: 36e5 }], start: Object.fromEntries(Object.keys(st).slice(0, 280).concat(['cover.garage_door', 'timer.garage_open', 'input_boolean.garage_auto_close', 'sun.sun']).filter((k) => st[k]).map((k) => [k, { state: k === 'cover.garage_door' ? 'closed' : k === 'timer.garage_open' ? 'idle' : k === 'input_boolean.garage_auto_close' ? 'on' : st[k].state, attributes: k === 'cover.garage_door' ? { supported_features: 15 } : k === 'sun.sun' || k === 'timer.garage_open' || k.startsWith('automation.') ? st[k].attributes : {} }])) };
      const start2 = Object.assign({}, base.start); delete start2['input_boolean.garage_auto_close'];
      await fbSeed(b, L, [Object.assign({ id: 'ca', name: 'Closes by itself', expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }, { k: 'apart', id: 'cover.garage_door', is: 'open', other: 'input_boolean.garage_auto_close', otherIs: 'on', secs: 1800 }] }, base), Object.assign({ id: 'cb', name: 'An old one', expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }] }, base, { start: start2 })]);
      const t = b._tune.cur.items[0]; t.draft = Object.assign({}, t.base, { triggers: [], actions: [] }); b._tuneDraw(); b._cmpOpen();
    });
    await until(() => el(page, (b) => { const c = b._$.drawer.querySelector('.cmp'); return (c && c.dataset.phase === 'done') || null; }), 15000);
    await audit(page, 'compare', found);
    const cmp = await el(page, (b) => [...b._$.drawer.querySelectorAll('.cmpr .fbtag, .cmpm .cmpmn, .cb-bad')].map((x) => x.textContent || 'bar'));
    check('X1 ... the comparison audited has an answer of each kind on it', cmp.some((x) => /Newly broken/.test(x)) && cmp.some((x) => /Can.t tell/.test(x)) && cmp.some((x) => /first difference/.test(x)) && cmp.includes('bar'), cmp);
    await fbq(page, '.drawer [data-act="rules-edit"][data-add="1"]').first().click(); await fbq(page, '.modal .ckrl').first().waitFor();
    await audit(page, 'a rule of a check', found);
    await el(page, (b) => b._closeModal());
    await fbq(page, '.drawer .cmpm [data-act="cmp-show"]').first().click(); await fbq(page, '.drawer .sbcmp .cmpt').first().waitFor({ timeout: 15000 });
    await audit(page, 'the first difference in the sandbox', found);
    await el(page, async (b) => { b._closeDrawer(); await fbSeed(b, b._data.ui.current, []); b._tune.drafts.clear(); b._openTune(b._model.nodes.get('automation.garage_left_open')); });
    await fbq(page, '.drawer .tune .tlines').first().waitFor({ timeout: 8000 });
    await el(page, (b) => { b._closeMenu(); const t = b._tune.cur.items[0]; b._tuneExtra(t.key).clear(); b._tuneDiscard(); const L = b._layout(b._model.label); delete L.pins; b._closeDrawer(); });
    // 0.31.0 the function's panel: a group, two values linked out of step, a preset, the preset's name field; then its Configure
    await el(page, async (b) => {
      const n = b._model.nodes.get('automation.garage_left_open'), t = await b._tuneItem(n), m = b._tuneModel(t);
      const fs = m.fields.filter((x) => x.f.sig && !['desc', 'alias', 'lines'].includes(x.f.kind)).slice(0, 4);
      const L = b._layout(b._model.label);
      L.pins = fs.map((x, i) => ({ k: n.key, sig: x.f.sig, g: i % 2 ? 'gb' : 'ga', name: i === 0 ? 'Left open for' : undefined })).map((p) => JSON.parse(JSON.stringify(p)));
      const same = fs.findIndex((x, i) => fs.some((y, j) => j > i && y.f.kind === x.f.kind));
      if (same >= 0) { const j = fs.findIndex((y, k) => k > same && y.f.kind === fs[same].f.kind); L.pins[same].link = 'lk'; L.pins[j].link = 'lk'; L.pins[j].g = L.pins[same].g; }
      L.panel = { groups: [{ id: 'ga', name: 'Timing' }, { id: 'gb', name: 'Other' }], presets: [{ id: 'pa', name: 'Summer', vals: [] }] };
      await b._openFnTune();
      b._tunePresetNew();
    });
    await fbq(page, '.drawer .tprename').waitFor({ timeout: 8000 }); await page.waitForTimeout(300);
    await audit(page, 'function tune', found);
    await el(page, (b) => { b._tunePresetCancel(); b._tuneCfg(true); });
    await fbq(page, '.drawer .tfcfg').waitFor({ timeout: 5000 });
    await el(page, (b) => b._tuneAddPick('automation.garage_left_open'));
    await page.waitForTimeout(400);
    await audit(page, 'function tune configure', found);
    await el(page, (b) => { const L = b._layout(b._model.label); delete L.pins; delete L.panel; b._closeDrawer(); });
    // 0.32.0 a setting's live control (the morning's wake-up time, an input_datetime its trigger names) and a value's
    // Make this a setting, then that view
    const ml = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
    await el(page, (b, l) => b._open(l), ml);
    await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.morning_lights_and_blinds')) || null), 10000);
    await el(page, (b) => { return b._openTune(b._model.nodes.get('automation.morning_lights_and_blinds')); });
    await fbq(page, '.drawer .tune .tset .tlive').waitFor({ timeout: 8000 });
    await audit(page, 'tune with a setting', found);
    // the step's menu that has Make this a setting, then that view
    const mk = await el(page, (b) => { for (const x of b._$.drawer.querySelectorAll('.tune [data-act="tune-step"]')) { x.click(); if (b._menuEl && b._menuEl.querySelector('[data-act="tune-mkset"]')) return true; b._closeMenu(); } return false; });
    if (!mk) found.push('tune with a setting: no step offers Make this a setting');
    else await el(page, (b) => b._menuEl.querySelector('[data-act="tune-mkset"]').click());
    await fbq(page, '.drawer .tmk .tmkf').waitFor({ timeout: 5000 }); await page.waitForTimeout(300);
    await audit(page, 'make this a setting', found);
    await el(page, (b) => { b._tuneMkBack(); b._closeDrawer(); });
    await el(page, (b, l) => b._open(l), lid);
    await fbq(page, '.nodes .node[data-key="cover.garage_door"]').waitFor({ timeout: 10000 });
    await page.evaluate(() => { window.__fbSbxAll = false; }); await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
    await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
    await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
    await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
    await fbq(page, '.drawer .sbval-sel').selectOption('open');
    await fbq(page, '.drawer [data-act="sbx-set"]').click();
    await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000); await page.waitForTimeout(800);
    await audit(page, 'sandbox', found);
    // (0.39.0) what Explore found: its findings, the scenarios to keep, the rules it offers
    await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
    await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
    await until(() => el(page, (b) => (b._sbx.ex && !b._sbx.ex.running && b._sbx.ex.res) || null), 90000);
    await audit(page, 'sandbox: what Explore found', found);
    await fbq(page, '.drawer .sbtabs [data-tab="tl"]').click();
    // axe sees only what's on screen at that moment; this looks at every box: no words faded with opacity
    const faded = await el(page, (b) => {
      const out = [], root = b.shadowRoot.querySelector('.nodes'), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        if (!t.textContent.trim()) continue;
        let o = 1;
        for (let e = t.parentElement; e && e !== root; e = e.parentElement) o *= +getComputedStyle(e).opacity;
        if (o < 0.99) out.push(`${t.parentElement.className} "${t.textContent.trim().slice(0, 20)}" ${o.toFixed(2)}`);
      }
      return { out, dim: root.querySelectorAll('.node.dim').length };
    });
    check(`X2 no words on a box are faded with opacity, the sandbox's faded boxes included (${light ? 'light' : 'dark'})`, faded.dim > 0 && faded.out.length === 0, faded);
    await fbq(page, '.drawer .sbrec [data-act="chk-save"]').click(); await fbq(page, '.modal .ckdlg').waitFor();
    await audit(page, 'save a check', found);
    await fbq(page, '.modal [data-act="modal-cancel"]').first().click(); await el(page, (b) => b._closeDrawer());
    // 0.11.3: the notification builder, with a button
    await el(page, (b) => b._bldNew()); await fbq(page, '.modal .nbdlg').waitFor();
    await fbq(page, '.modal [data-act="nb-add-btn"]').click(); await fbq(page, '.modal input[name="nbq"]').check(); await page.waitForTimeout(300);
    await audit(page, 'notification builder', found);
    await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
    // 0.16.2: the automation recipes
    for (const k of ['auto_left_open', 'auto_motion_light']) {
      await el(page, (b, kind) => b._arNew(kind), k); await fbq(page, '.modal .ardlg').waitFor({ timeout: 5000 });
      await audit(page, 'recipe ' + k, found);
      await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
    }
    // 0.25.0: Home health, with what the test home has (its helpers nothing uses, its configuration)
    // (0.37.0: a page, its sections as tabs; on a tab with rows, and back to the board after)
    await el(page, (b) => b._hhOpen()); await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 10000 });
    await audit(page, 'home health', found);
    // (a section with nothing in it is behind the last tab, in a fold: it is gone to by its name, wherever it is)
    await el(page, (b) => b._hhOpen('orph')); await page.waitForTimeout(600);
    await audit(page, 'home health, helpers nothing uses', found);
    // (0.37.0) the Templates tab, with one not true in a while and one dismissed
    { const now = Date.now() / 1000, f = current.fake;
      await f.setState('binary_sensor.a11y_quiet', 'off', { friendly_name: 'A11y quiet' }); await f.setState('binary_sensor.a11y_done', 'off', { friendly_name: 'A11y done' });
      f.tplWatch = { since: now - 40 * 86400, sensors: { 'binary_sensor.a11y_quiet': { first: now - 40 * 86400, on: null }, 'binary_sensor.a11y_done': { first: now - 40 * 86400, on: null } }, autos: {}, dismissed: {} };
      await el(page, (b) => b._hhOpen('tpl'));
      await until(() => el(page, (b) => (b._hh && b._hh.res && b._hh.res.truth && b._hh.res.truth.list.length === 2) || null), 20000);
      await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-sensor|binary_sensor.a11y_done"] [data-act="tt-dismiss"]').click();
      await until(() => el(page, (b) => b._hh.res.truth.dismissed.length === 1 || null), 8000);
      await el(page, (b) => { b._$.page.querySelector('.ttdis').open = true; b._$.toast.hidden = true; });
      await audit(page, 'home health, templates not true in a while', found);
      f.tplWatch = null; await f.removeState('binary_sensor.a11y_quiet'); await f.removeState('binary_sensor.a11y_done'); }
    await el(page, (b) => b._pageToBoard());
    // 0.36.0: the label manager: the list, a label's holders (one ticked), merging
    await el(page, (b) => b._lmOpen()); await fbq(page, '.page .lmdlg .fbsec[data-key="all"]').waitFor({ timeout: 10000 });
    await audit(page, 'labels', found);
    await el(page, (b) => b._lmGo('one', b._data.functions[0])); await fbq(page, '.page .lmdlg .lmpick').first().check();
    await audit(page, 'labels: a label', found);
    await el(page, (b) => b._lmGo('merge', (b._labels.find((x) => !b._data.functions.includes(x.label_id)) || b._labels[0]).label_id));
    await audit(page, 'labels: merge', found);
    // 0.37.0: Snapshots (the list, putting one back) and Replace as pages
    await el(page, async (b) => { await b._snaps.take('named', { name: 'Before' }); b._snapOpen(); });
    await fbq(page, '.page .snapdlg [data-act="snap-plan"]').first().waitFor({ timeout: 10000 });
    await audit(page, 'snapshots', found);
    await fbq(page, '.page .snapdlg [data-act="snap-plan"]').first().click();
    await until(() => el(page, (b) => (b._snr && b._snr.view === 'plan' && b._snr.plan) || null), 10000);
    await audit(page, 'snapshots: put back', found);
    await el(page, (b) => b._repOpen({ from: 'cover.garage_door' })); await fbq(page, '.page .repdlg .repbody').waitFor({ timeout: 8000 }); await page.waitForTimeout(400);
    await audit(page, 'replace', found);
    // 0.38.0rc9: the Blueprints page, one blueprint's YAML open
    await el(page, (b) => b._showPage({ page: 'blueprints', parts: [] })); await fbq(page, '.page .bplist .fbsec').first().waitFor({ timeout: 8000 });
    await fbq(page, '.page .bplist [data-act="bp-yaml"]').first().click(); await fbq(page, '.page .bplist pre.yprev').waitFor({ timeout: 5000 });
    await audit(page, 'blueprints', found);
    await el(page, (b) => b._pageToBoard());
    // 0.26.0: Why?, with a chain from a change back to a person, a run among it
    { const now = Date.now() / 1000, fake = current.fake;
      fake.logbook = [
        { entity_id: 'cover.garage_door', state: 'open', when: now - 60, context_event_type: 'call_service', context_user_id: fake.owner().id, context_domain: 'cover', context_service: 'open_cover' },
        { entity_id: 'automation.garage_start_open_timer', domain: 'automation', item_id: '2001', run_id: 'a11y1', source: 'state of cover.garage_door', when: now - 59.99 },
        { entity_id: 'timer.garage_open', state: 'idle', when: now - 59.98, context_event_type: 'automation_triggered', context_entity_id: 'automation.garage_start_open_timer', context_name: 'Garage: start open timer', context_source: 'state of cover.garage_door' }];
      await el(page, (b) => b._openCause('timer.garage_open'));
      await fbq(page, '.drawer .cause .czchain').waitFor({ timeout: 8000 });
      await audit(page, 'why', found);
      // (0.37.0) a step back along it: the step's actions under it, what led to it lit, on the board and in the list
      await fbq(page, '.drawer .tlbar [data-act="tl-back"]').click();
      await audit(page, 'why, a step back', found);
      await el(page, (b) => b._olSet('list'));
      await audit(page, 'the list, a moment lit', found);
      await el(page, (b) => { b._olSet('board'); b._clearLit(); });
      await el(page, (b) => b._closeDrawer()); }
    // 0.17.0: Template Studio's explainer, with steps and traps (one with a fix)
    await el(page, (b, t) => b._txOpen({ template: t }), require('../tpl/corpus.json').trap_not_a_list);
    await fbq(page, '.modal .txdlg .txtrap').first().waitFor({ timeout: 8000 });
    await audit(page, 'explain a template', found);
    await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
    // 0.17.0: Template Studio, goals first: the goal cards, then a goal's questions (chips, rows, radio choices)
    await el(page, (b) => b._twOpen({}));
    await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
    await audit(page, 'template studio goals', found);
    await el(page, (b) => b._twGoal('words'));
    await el(page, (b) => b._twEnt('cover.garage_door', true));
    await fbq(page, '.page .twdlg input[name="tw_wt_0"]').waitFor({ timeout: 8000 });
    await audit(page, 'template studio words', found);
    await el(page, (b) => b._twGoal('message'));
    await fbq(page, '.page .twdlg input[name="tw_mt_0"]').waitFor({ timeout: 8000 });
    await audit(page, 'template studio sentence', found);
    await el(page, (b) => b._pageToBoard());
    await fbq(page, '[data-act="about"]').first().click(); await page.waitForTimeout(500);
    await audit(page, 'about', found);
    await fbq(page, '.modal [data-act="diag"]').click(); await page.waitForTimeout(800);
    await audit(page, 'diagnostics', found);
    await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
    // (0.37.0) Home: the page over the canvas, the column's navigation with its current place
    await fbq(page, '.lnav [data-act="go-home"]').click(); await page.waitForTimeout(600);
    await until(() => el(page, (b) => (b._loose && b._loose.list && !b._loose.busy) || null), 20000).catch(() => null);
    await audit(page, 'home', found);
    // 0.38.0: the menu of orders; every function with a handle; by area
    await fbq(page, '.page [data-act="home-by"]').click(); await page.waitForTimeout(200);
    await audit(page, 'home, the menu of orders', found);
    await fbq(page, '.menu [data-act="home-by-set"][data-v="area"]').click(); await page.waitForTimeout(200);
    await audit(page, 'home, by area', found);
    await fbq(page, '.page [data-act="home-by"]').click();
    await fbq(page, '.menu [data-act="home-arr"]').click(); await page.waitForTimeout(200);
    await audit(page, 'home, arranging', found);
    await fbq(page, '.page [data-act="home-arr-x"]').click();
    await fbq(page, '.fns .fn').first().click(); await page.waitForTimeout(1200);
    await el(page, (b) => b._openManager('detect')); await page.waitForTimeout(1500);
    await audit(page, 'import', found);
    await el(page, (b) => b._pageToBoard());
    // 0.11.0: a group the import offers to merge with the garage, then merged (what it's made from, Separate)
    const BED = [['fba11ybed1', 'Bedtime: lights out', [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }, { action: 'lock.lock', target: { entity_id: 'lock.front_door' } }, { action: 'automation.turn_on', target: { entity_id: 'automation.garage_left_open' } }]],
      ['fba11ybed2', 'Bedtime: bedside glow', [{ action: 'light.turn_on', target: { entity_id: 'light.ceiling_lights' } }]]];
    for (const [id, alias, actions] of BED) await api(page, 'POST', `config/automation/config/${id}`, { alias, triggers: [{ trigger: 'time', at: '22:30:00' }], actions });
    await until(() => page.evaluate(() => !!document.querySelector('home-assistant').hass.states['automation.bedtime_bedside_glow']), 10000);
    await el(page, (b) => b._openManager('detect'));
    await fbq(page, '.page [data-act="mgr-rescan"]').click();
    await fbq(page, '.page [data-act="mgr-merge"]').first().waitFor({ timeout: 20000 });
    await audit(page, 'import, a merge offered', found);
    await fbq(page, '.page [data-act="mgr-merge"]').first().click();
    await fbq(page, '.page .cmade').first().waitFor();
    await audit(page, 'import, merged', found);
    await el(page, (b) => b._pageToBoard());
    page.allowFail.push(/^automation\/config$/);
    for (const [id] of BED) await api(page, 'DELETE', `config/automation/config/${id}`).catch(() => {});
    await api(page, 'DELETE', `config/automation/config/${PID}`).catch(() => {});
    check(`X1 axe finds nothing in any view, ${light ? 'light' : 'dark'} mode`, found.length === 0, found);
    check(`X1 no errors (${light ? 'light' : 'dark'})`, page.logs.length === 0, page.logs);
    await ctx.close();
  }

  // K: the keyboard
  const { page, ctx } = await freshBoard(browser, { viewport: { width: 1400, height: 880 } });
  page.allowFail = [/^trace\/get$/, /^supervisor\/api$/, /^automation\/config$/];
  await importAll(page);
  const lid = await openFn(page, /garage/i);
  const tabbable = await el(page, (b) => [...b.shadowRoot.querySelectorAll('.nodes .node')].map((n) => n.getAttribute('tabindex')));
  check('K1 exactly one box is in the tab order (the rest are reached with the arrow keys)', tabbable.filter((t) => t === '0').length === 1 && tabbable.every((t) => t === '0' || t === '-1'), tabbable);
  await el(page, (b) => b.shadowRoot.querySelector('.nodes .node[tabindex="0"]').focus());
  const first = await focused(page);
  const moves = [];
  for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight']) { await page.keyboard.press(k); await page.waitForTimeout(120); const f = await focused(page); moves.push(f && f.key); }
  check('K2 the arrow keys move focus from box to box', !!first && first.key && moves.filter(Boolean).length === moves.length && new Set([first.key, ...moves]).size >= 2, { first, moves });
  const now = await focused(page);
  check('K2 ... and the box that has focus is the one the tab order starts from next time', await el(page, (b, k) => b.shadowRoot.querySelector(`.node[data-key="${k}"]`).getAttribute('tabindex') === '0', now.key));
  check('K3 the box the arrow keys reach is selected', (await el(page, (b) => b._sel)) === now.key);
  await page.keyboard.press('Escape');
  check('K3 Escape lets it go', !(await el(page, (b) => b._sel)));
  await page.keyboard.press(' ');
  check('K3 ... and Space selects it again', (await el(page, (b) => b._sel)) === now.key);
  await page.keyboard.press('Escape');
  // Enter on a box that opens its editor in the drawer: the drawer takes focus, and gives it back
  const auto = await el(page, (b) => [...b._model.nodes.keys()].find((k) => /^automation\./.test(k)));
  await el(page, (b, k) => { b._rove(k); b.shadowRoot.querySelector(`.node[data-key="${k}"]`).focus(); }, auto);
  await page.keyboard.press('Enter');
  await fbq(page, '.drawer .dhead').waitFor({ timeout: 8000 }); await page.waitForTimeout(300);
  const dr = await el(page, (b) => ({ role: b._$.drawer.getAttribute('role'), label: b._$.drawer.getAttribute('aria-label') }));
  const inDr = await focused(page);
  check('K4 Enter opens the box; the drawer is a named region', dr.role === 'complementary' && !!dr.label, dr);
  check('K4 ... and focus moves into it', !!inDr && inDr.inDrawer, inDr);
  await fbq(page, '.drawer [data-act="close"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const back = await focused(page);
  check('K4 closing the drawer gives focus back to the box', !!back && back.key === auto, back);
  // a dialog: focus goes in, stays in, Escape closes it and focus goes back to what opened it
  await fbq(page, '[data-act="about"]').first().focus();
  await page.keyboard.press('Enter');
  await fbq(page, '.modal .dlg').waitFor({ timeout: 5000 }); await page.waitForTimeout(200);
  const dlg = await el(page, (b) => { const d = b._$.modal.querySelector('.dlg'); return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), named: !!(d.getAttribute('aria-labelledby') || d.getAttribute('aria-label')) }; });
  check('K5 a dialog is a named modal dialog', dlg.role === 'dialog' && dlg.modal === 'true' && dlg.named, dlg);
  const trapped = [];
  for (let i = 0; i < 25; i++) { await page.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab'); const f = await focused(page); trapped.push(!!f && f.inModal); }
  check('K5 ... focus moves into it and Tab keeps it there', trapped.every(Boolean), trapped);
  await page.keyboard.press('Escape');
  const after = await until(async () => { const f = await focused(page); return f && f.act ? f : null; }, 2000);
  check('K5 Escape closes it and focus goes back to the button that opened it', (await el(page, (b) => b._$.modal.hidden)) && !!after && after.act === 'about', after);
  // (0.39.0b10) ... from a field of it too, where the focus is as most dialogs open: at once, or, with something typed there, once it is left
  const asked = async () => { await fbq(page, '[data-act="newfn"]').first().focus(); await page.keyboard.press('Enter'); await fbq(page, '.modal .dlg input').first().waitFor({ timeout: 5000 }); await until(() => el(page, (b) => (b.shadowRoot.activeElement && b.shadowRoot.activeElement.tagName === 'INPUT') || null), 3000).catch(() => null); };
  const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(120); return el(page, (b) => ({ open: !b._$.modal.hidden, on: b.shadowRoot.activeElement ? b.shadowRoot.activeElement.tagName + (b.shadowRoot.activeElement.matches('.dlg') ? '.dlg' : '') : '' })); };
  await asked();
  const e1 = await esc();
  if (e1.open) await el(page, (b) => b._closeModal());
  await asked();
  await page.keyboard.type('Porch');
  const e2 = await esc(), e3 = await esc();
  if (e3.open) await el(page, (b) => b._closeModal());
  check('0.39.0b10 K5 Escape in a field of a dialog closes it; with something typed there it leaves the field first', !e1.open && e2.open && e2.on === 'DIV.dlg' && !e3.open, { e1, e2, e3 });
  // a drawer opened from the toolbar: focus back to that button
  await fbq(page, '[data-act="lens"][data-v="history"]').first().focus();
  await page.keyboard.press('Enter');
  await fbq(page, '.drawer .dtl').waitFor({ timeout: 5000 }); await page.waitForTimeout(300);
  const inRuns = await focused(page);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const fromRuns = await focused(page);
  check('K6 a drawer opened from the toolbar takes focus, and Escape gives it back to that button', !!inRuns && inRuns.inDrawer && !!fromRuns && fromRuns.act === 'lens', { inRuns, fromRuns });

  // N: what's read out
  const names = await el(page, (b) => [...b.shadowRoot.querySelectorAll('.nodes .node')].map((n) => ({ label: n.getAttribute('aria-label') || '', name: (n.querySelector('.name') || {}).textContent || '' })));
  check('N1 every box has a name that starts with what it shows', names.length > 0 && names.every((n) => n.name && n.label.includes(n.name.trim())), names.filter((n) => !n.label.includes(n.name.trim())));
  const ID = PID, KEY = PKEY;
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage a11y points at gone', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_gone', to: 'open' }], actions: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  const said = await until(() => el(page, (b, l) => {
    const r = b.shadowRoot, box = r.querySelector('.node[data-key="cover.garage_door_gone"]'), badge = r.querySelector(`.fn[data-fn="${l}"] .pbadge`);
    return box && badge && /doesn.t exist/.test(box.getAttribute('aria-label') || '') ? { box: box.getAttribute('aria-label'), badge: badge.querySelector('.srt') && badge.querySelector('.srt').textContent, shown: badge.querySelector('[aria-hidden="true"]') && badge.querySelector('[aria-hidden="true"]').textContent } : null;
  }, lid), 15000);
  check('N2 a box with a problem says what the problem is', !!said && /doesn.t exist/.test(said.box), said);
  check('N3 the list\'s problem count is read as "1 problem", not a bare number', !!said && said.shown === '1' && /^1 problem\b/.test(said.badge || '') && !/^\d+$/.test(said.badge || ''), said);
  await api(page, 'DELETE', `config/automation/config/${ID}`).catch(() => {});

  // M: less motion
  const flowAt = async () => {
    await page.evaluate(() => { window.__fbSbxAll = false; }); await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
    await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
    await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
    await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
    await fbq(page, '.drawer .sbval-sel').selectOption('open');
    await fbq(page, '.drawer [data-act="sbx-set"]').click();
    const f = await until(() => el(page, (b) => (b._flow && b._flow.steps.length > 1 && b._sbx && !b._sbx.busy) || null), 15000);
    const r = f && await el(page, (b) => { b._flowPlay(); return { at: b._flow.at, last: b._flow.steps.length - 1 }; });
    await el(page, (b) => b._closeDrawer()); await page.waitForTimeout(300);
    return r;
  };
  const moving = await flowAt();
  check('M1 normally a flow plays from its first step', !!moving && moving.at === 0 && moving.last > 0, moving);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await flowAt();
  check('M1 with less motion asked for, it shows the last step at once', !!still && still.at === still.last && still.last > 0, still);
  const dots = await el(page, (b) => getComputedStyle(b.shadowRoot.querySelector('.fdot') || b.shadowRoot.host).display);
  check('M1 ... and no dots run along the arrows', dots === 'none' || !(await el(page, (b) => !!b.shadowRoot.querySelector('.fdot'))), dots);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // FC (0.37.3) forced colors (a contrast theme): with backgrounds and shadows gone, a picked box, the lens that is on
  // and the choice made in a switch still show, by an outline
  await page.emulateMedia({ forcedColors: 'active' });
  const fc = await el(page, async (b) => {
    const k = [...b._model.nodes.keys()][0];
    b._olSet && b._olSet('board');
    b._select(k);
    await new Promise((r) => setTimeout(r, 300));
    const o = (q) => { const x = b.shadowRoot.querySelector(q); return x ? getComputedStyle(x).outlineStyle : 'missing'; };
    // an arrow keeps a line to see (its stroke isn't taken away)
    const e = b.shadowRoot.querySelector('.edges path.e[data-edge]'), es = e ? getComputedStyle(e) : null;
    return { box: o('.node.sel'), seg: o('.fbseg button.on'), arrow: es ? es.stroke + ' ' + es.strokeWidth : 'missing', forced: matchMedia('(forced-colors: active)').matches };
  });
  check('FC with forced colors, a picked box and the choice made in a switch are outlined (their background and shadow are gone)', fc.forced && fc.box !== 'none' && fc.box !== 'missing' && fc.seg !== 'none' && fc.seg !== 'missing', fc);
  check('FC ... and the arrows keep their lines', fc.arrow !== 'missing' && !/^none/.test(fc.arrow) && !/ 0px$/.test(fc.arrow), fc);
  await page.emulateMedia({ forcedColors: 'none' });

  check('no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});
test.afterAll(() => done());
