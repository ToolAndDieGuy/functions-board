// The list, a box's panel, the function's panel, and the phone's sheet.
const { test } = require('./fixtures');
const { ws, fbq, board, barAct, barItem, until, suite, openFn } = require('./helpers');
const { GARAGE, imported, el, shown, rows, addPiece, verSetup } = require('./common');
const { check, done } = suite('board-panel');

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
  check('0.37.0 the headings in reading order, each with its count', secs.map((s) => s.h).join() === 'Inputs,Logic,In and out,Outputs,Related' && secs.every((s) => s.n === s.rows.length), secs.map((s) => [s.h, s.n]));
  check('0.37.0 what it only reads is an input; its automations and scripts are the logic; what it changes and reads is in the middle; what it only changes is an output; a related automation is beside it',
    sec('in').rows.includes('input_boolean.garage_auto_close') && GARAGE.every((k) => sec('logic').rows.includes(k)) && sec('logic').rows.includes('script.close_garage')
    && sec('mid').rows.includes('timer.garage_open') && sec('mid').rows.includes('cover.garage_door') && sec('out').rows.includes('light.fb38_gone') && sec('related').rows.some((k) => /restart/.test(k)), secs);
  const same = await el(page, (b) => [...b._$.outline.querySelectorAll('.olrow')].map((r) => { const k = r.dataset.key, box = b._els.get(k), sub = box && box.querySelector('.sub'); return { k, row: r.querySelector('.olsub').textContent, box: sub ? sub.textContent : null, name: r.querySelector('.olname').textContent, bname: box && box.querySelector('.name').textContent, wire: (r.querySelector('.olwire') || {}).textContent || '', conn: b._conn.get(k) || '' }; }));
  check('0.37.0 a row says what its box says: the same name and the same state line (one model: they can\'t disagree)', same.every((x) => x.name === x.bname && (x.box === null || x.row === x.box)) && same.some((x) => /never run/.test(x.row)), same.filter((x) => x.name !== x.bname || (x.box !== null && x.row !== x.box)));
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
  check('0.37.0 Overview says what it does in words: what starts it, what it checks, what it then does', /timer\.finished/.test(ov.kv['Starts when'] || '') && /Garage Door/.test(ov.kv['Only if'] || '') && !!ov.kv['Then'] && !!ov.kv['Now'], ov.kv);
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

// 0.39.0b4 A board shows what its function uses without having it, and what uses its pieces from elsewhere. Each says whose it
// is: the script Bedtime runs is Garage's, one press away; and on Garage's board, Bedtime is Morning's.
test('0.39.0 An outside or related piece says which function it belongs to, and goes there', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  const morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l))));
  const BED = 'automation.fb_bedtime', SCRIPT = 'script.close_garage';
  await addPiece(page, fake, BED, { alias: 'Bedtime', description: '', mode: 'single', triggers: [{ trigger: 'time', at: '22:30:00' }], conditions: [], actions: [{ action: 'script.close_garage' }, { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] }, [morning]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const box = (k) => until(() => el(page, (b, key) => { const n = b._model && b._model.nodes.get(key), x = n && b._$.nodes.querySelector(`.node[data-key="${key}"]`); return n && x ? { kind: n.kind, tip: x.title, aria: x.getAttribute('aria-label') } : null; }, k), 8000).catch(() => null);
  // Garage's board: Bedtime runs its script from another function
  const rel = await box(BED);
  check('0.39.0b4 on the board of the function it reaches into, a related automation says whose it is', !!rel && rel.kind === 'suggest' && /\nIn Morning$/.test(rel.tip) && /, in Morning/.test(rel.aria), rel);
  // Morning's board: the script is Garage's, the light nobody's
  await openFn(page, /morning/i);
  const out = await box(SCRIPT), light = await box('light.bed_light');
  check('0.39.0b4 an outside item that is another function\'s says so on its box; one that is nobody\'s says nothing more', !!out && out.kind === 'outside' && /Outside this function\nIn Garage$/.test(out.tip) && /Outside this function, in Garage/.test(out.aria) && !!light && !/\bIn /.test(light.tip), { out, light });
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  const tags = await until(() => el(page, (b, [s, l]) => { const of = (k) => { const r = b._$.outline.querySelector(`.olrow[data-key="${k}"]`); return r ? [...r.querySelectorAll('.oltag')].map((x) => x.textContent.trim()) : null; }; return of(s) ? { script: of(s), light: of(l) } : null; }, [SCRIPT, 'light.bed_light']), 8000).catch(() => null);
  check('0.39.0b4 ... and in the list, as a tag beside Outside', !!tags && tags.script.includes('Outside') && tags.script.includes('In Garage') && !!tags.light && !tags.light.some((t) => /^In /.test(t)), tags);
  await fbq(page, `.outline .olrow[data-key="${SCRIPT}"]`).click();
  const row = await until(() => el(page, (b) => { const d = b._$.drawer.querySelector('.ovkv'); if (!d) return null; const dt = [...d.querySelectorAll('dt')].find((x) => x.textContent === 'Belongs to'), dd = dt && dt.nextElementSibling; return dd ? { says: dd.textContent.replace(/\s+/g, ' ').trim(), go: !!dd.querySelector('[data-act="go"]') } : null; }), 8000).catch(() => null);
  check('0.39.0b4 its panel says which function it belongs to, with the way there', !!row && /^Garage Go there$/.test(row.says) && row.go, row);
  await fbq(page, '.drawer .ovkv [data-act="go"]').click();
  const there = await until(() => el(page, (b, [g, k]) => (b._model && b._model.label === g && b._sel === k ? true : null), [garage, SCRIPT]), 8000).catch(() => null);
  check('0.39.0b4 Go there opens that function with the piece picked', there === true, await el(page, (b) => ({ fn: b._model && b._fnName(b._model.label), sel: b._sel })));
  done();
});

// 0.39.0b6 A long list and a long automation each have a way to their parts: a button per section, that goes there
test('0.39.0 Jump to a section: over the list with how many each has, and over an automation\'s steps in Edit', async ({ browser }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  await fbq(page, '.outline .oljump').waitFor({ timeout: 8000 });
  const bar = await el(page, (b) => ({ jump: [...b._$.outline.querySelectorAll('.oljump button')].map((x) => [x.dataset.v, x.firstChild.textContent.trim(), +x.querySelector('span').textContent]), secs: [...b._$.outline.querySelectorAll('.olsec')].map((x) => [x.dataset.key, x.querySelector('.olh span').textContent, x.querySelectorAll('.olrow').length]), label: b._$.outline.querySelector('.oljump').getAttribute('aria-label') }));
  check('0.39.0b6 the list has a button for each of its sections, in their order, each with how many pieces it has', bar.jump.length > 2 && JSON.stringify(bar.jump) === JSON.stringify(bar.secs) && bar.label === 'Jump to', bar);
  const last = bar.jump.at(-1)[0];
  await fbq(page, `.outline .oljump [data-v="${last}"]`).click();
  const went = await el(page, (b, k) => { const a = b.shadowRoot.activeElement, s = b._$.outline.querySelector(`.olsec[data-key="${k}"]`), body = b._$.outline; const r = s.getBoundingClientRect(), o = body.getBoundingClientRect(); return { focus: !!a && a.classList.contains('olh') && a.closest('.olsec') === s, seen: r.top < o.bottom && r.bottom > o.top }; }, last);
  check('0.39.0b6 pressed, that section is in sight and its heading has the focus', went.focus && went.seen, went);
  const narrowed = async (q) => { await fbq(page, '.outline .olq').fill(q); return until(() => el(page, (b, n) => { const rows = b._$.outline.querySelectorAll('.olrow').length; return rows && rows < n ? { jump: [...b._$.outline.querySelectorAll('.oljump button')].map((x) => [x.dataset.v, +x.querySelector('span').textContent]), secs: [...b._$.outline.querySelectorAll('.olsec')].map((x) => [x.dataset.key, x.querySelectorAll('.olrow').length]) } : null; }, bar.secs.reduce((n, x) => n + x[2], 0)), 5000).catch(() => null); };
  const some = await narrowed('timer'), one = await narrowed('auto-close');
  check('0.39.0b6 with the list narrowed, the buttons are of what is left; with one section left there is nowhere to jump', !!some && some.secs.length > 1 && JSON.stringify(some.jump) === JSON.stringify(some.secs) && !!one && one.secs.length === 1 && one.jump.length === 0, { some, one });
  await fbq(page, '.outline .olq').fill('');
  await fbq(page, '.outline .olsort').selectOption('name');
  check('0.39.0b6 in another order there are no sections, and no buttons', (await fbq(page, '.outline .oljump').count()) === 0);
  // ---- Edit: an automation's When, Only if, Then
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click();
  await el(page, (b) => b._openTune(b._model.nodes.get('automation.garage_left_open')));
  await fbq(page, '.drawer .tune .tjump').waitFor({ timeout: 8000 });
  const tj = await el(page, (b) => ({ jump: [...b._$.drawer.querySelectorAll('.tjump button')].map((x) => [x.dataset.v, x.textContent.trim()]), secs: [...b._$.drawer.querySelectorAll('.tune.tone1>.tgrp,.tune.tone1>.tsets')].map((x) => [x.dataset.key, x.querySelector('h4').textContent.trim()]) }));
  check('0.39.0b6 Edit has a button for each section of the automation, by its heading', tj.jump.length >= 3 && JSON.stringify(tj.jump) === JSON.stringify(tj.secs) && tj.jump[0][1] === 'When', tj);
  const to = tj.jump.at(-1)[0];
  await fbq(page, `.drawer .tjump [data-v="${to}"]`).click();
  const tw = await el(page, (b, k) => { const a = b.shadowRoot.activeElement, s = b._$.drawer.querySelector(`.tune.tone1>[data-key="${k}"]`); return !!a && a.tagName === 'H4' && a.parentElement === s; }, to);
  check('0.39.0b6 pressed, that section\'s heading has the focus', tw === true, tw);
  // conditions in a group: what is in it, where they aren't listed; in Edit, over those it holds, only what the group asks of them
  await el(page, (b) => b._closeDrawer());
  await openFn(page, /furnace/i);
  await el(page, (b, k) => { b._select(k); b._inspShow(true); }, 'automation.furnace_filter_count_down_daily');
  await fbq(page, '.drawer .itabs').waitFor({ timeout: 8000 });
  await el(page, (b) => b._inspGo('overview'));
  const only = () => el(page, (b) => { const t = [...b._$.drawer.querySelectorAll('dt')].find((x) => x.textContent === 'Only if'); return (t && t.nextElementSibling.textContent) || null; });
  const says = await until(only, 8000).catch(() => null);
  check('0.39.0b10 a box\'s Overview says what is in a group of conditions, not how many there are', says === 'Not (Hvac is off)', says);
  await el(page, (b) => b._inspGo('tune'));
  await fbq(page, '.drawer .tune .tline').first().waitFor({ timeout: 8000 });
  const grp = await el(page, (b) => [...b._$.drawer.querySelectorAll('.tune .tline .tlt')].map((x) => x.textContent.trim()));
  check('0.39.0b10 ... in Edit, over what it holds, only what the group asks', grp.indexOf('None of these') >= 0 && grp[grp.indexOf('None of these') + 1] === 'Hvac is off', grp);
  done();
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
  check('0.37.0 a box clicked on the board opens its panel: Overview, its actions at the top, and no bar on the box', a1.mode === 'overview' && a1.key === K && a1.sel === K && /^open,/.test(a1.acts) && /node-more,toggle$/.test(a1.acts) && !a1.float, a1);
  check('0.37.0 ... and the focus stays on the board', !a1.inPanel, a1);
  // (0.39.0b10: brought there a moment after the press, so a second press still finds the box)
  const beside = () => el(page, (b) => { const n = b._els.get(b._sel).getBoundingClientRect(), d = b._$.drawer.getBoundingClientRect(), vp = b._$.vp.getBoundingClientRect(); return { dw: Math.round(d.width), vp: Math.round(vp.width), seen: n.right <= d.left + 1 && n.left >= vp.left - 1 }; });
  const w1 = await until(async () => { const v = await beside(); return v.seen ? v : null; }, 4000).catch(() => null) || await beside();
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
  const u1 = await el(page, (b, k) => ({ key: b._insp && b._insp.key, kept: b._tune.drafts.has(k), bar: b._$.dftbar.hidden ? '' : b._$.dftbar.textContent }), K);
  check('0.39.2 (0.37.0) Edit with changes in hand gives way to another box selected: they are kept, and the bar says so', u1.key === D && u1.kept && /1 change not deployed/.test(u1.bar), u1);
  check('0.37.0 The panel follows the selection: no errors, nothing unknown asked', page.logs.length === 0 && fake.unknown.length === 0, { logs: page.logs, unknown: fake.unknown });
  await ctx.close();
});

// (0.37.0, the rebuild's fourth phase, step 5) the function's own panel: Tune, Problems and Checks are its tabs
test('0.37.0 The function\'s panel: Tune, Problems and Checks are tabs of one panel under the function\'s name, the saved checks listed with how each does', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const K = 'automation.garage_left_open';
  await el(page, (b, label) => fbSeed(b, label, [
    { id: 'fpok', name: 'Door left open starts the timer', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] },
    { id: 'fpbad', name: 'Expects the wrong thing', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] },
  ]), garage);
  const at = () => el(page, (b) => { const d = b._$.drawer, t = d.querySelector('.ibar.ifn .itabs'); return { mode: b._dw.state ? b._dw.state.mode : null, title: (d.querySelector('.dtitle') || {}).textContent,
    tabs: t ? [...t.querySelectorAll('[role="tab"]')].map((x) => x.dataset.v + (x.getAttribute('aria-selected') === 'true' ? '*' : '') + (x.querySelector('.fbn') ? '(' + x.querySelector('.fbn').textContent + ')' : '')).join() : null,
    wide: !d.classList.contains('ipanel'), acts: d.querySelectorAll('.iacts').length }; });
  const tab = (v) => fbq(page, `.drawer .ibar.ifn [data-act="insp-tab"][data-v="${v}"]`).click();
  // the toolbar's Tune: the function's panel on Tune
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await fbq(page, '.drawer .tune .tfindr').waitFor({ timeout: 8000 });
  const t1 = await at();
  check('0.37.0 the toolbar\'s Tune opens the function\'s panel on Tune: the function\'s name, and Tune, Problems, Checks as tabs', t1.mode === 'tune' && t1.title === 'Garage' && /^tune\*,problems/.test(t1.tabs) && /checks\(2\)$/.test(t1.tabs), t1);
  check('0.37.0 ... at the drawer\'s full width, with no box\'s actions', t1.wide && t1.acts === 0, t1);
  // Checks: each saved check, how it does on the configs as they are, and what it can do. (With nothing known of them, as where they
  // couldn't be run before: opening the tab runs them)
  await el(page, (b, l) => { b._clock.cancel('checks'); b._chkConfs.delete(l); b._sync.resultOf = () => null; }, garage);
  await tab('checks');
  const rows = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.fchk .ckr')].map((r) => ({ id: r.dataset.key, cls: r.className.replace(/.*(ck-\w+).*/, '$1'), name: r.querySelector('.ckn').textContent, how: r.querySelector('.ckhow').textContent, acts: [...r.querySelectorAll('button[data-act]')].map((x) => x.dataset.act).join() })));
  const c1 = (await until(async () => { const r = await rows(); return r.length === 2 && r.every((x) => x.cls !== 'ck-none') ? r : null; }, 15000)) || (await rows());
  const t2 = await at();
  check('0.37.0 the Checks tab lists the function\'s saved checks, each run on the configs as they are', t2.mode === 'checks' && /checks\*\(2\)$/.test(t2.tabs) && c1.length === 2 && c1[0].cls === 'ck-ok' && c1[1].cls === 'ck-bad', { t2, c1 });
  check('0.37.0 ... how each did in words (the icon is not the only sign), a failed one with what it expected and found', /^Passes/.test(c1[0].how) && /^Fails: Garage open timer should end idle; it ended active\.$/.test(c1[1].how), c1);
  // (0.39.0b10) one that failed is open: what to do next in sight, the one filled button first; one that passes is a line until it is asked for
  check('0.37.0 ... the one that failed with Replay and Run in sight and the rest in its menu, the one that passes closed', c1[0].acts === 'chk-fold,chk-more' && c1[1].acts === 'chk-fold,chk-replay,chk-run,chk-more', c1);
  const sum = await el(page, (b) => { const d = b._$.drawer, x = d.querySelector('.cksum'), first = d.querySelector('.ckr'), p = [...d.querySelectorAll('.fchk .fbb-primary')]; return { says: x.textContent.replace(/\s+/g, ' ').trim(), over: x.getBoundingClientRect().bottom <= first.getBoundingClientRect().top + 1, prim: p.map((q) => q.dataset.act + ' ' + q.dataset.id) }; });
  check('0.39.0b10 over them what they came to together, and one filled button on the tab: Replay the one that failed', /^1 of 2 failed ?Run .*Run all$/.test(sum.says) && sum.over && sum.prim.join() === 'chk-replay fpbad', sum);
  await fbq(page, '.drawer .fchk .ckr[data-key="ck-fpok"] .rst').click();
  const op = await rows();
  check('0.39.0b10 ... a tap on one that passes opens it, with the same buttons', op[0].acts === 'chk-fold,chk-replay,chk-run,chk-more', op[0]);
  // (as large as a thumb: all of the first line but its button, and the whole line of an open one's name)
  const hit = await el(page, (b) => { const d = b._$.drawer, s = d.querySelector('.cksum'), o = d.querySelector('.ckr.open'), S = s.getBoundingClientRect(), O = o.getBoundingClientRect(), at = (x, y) => { const q = b.shadowRoot.elementFromPoint(x, y), z = q && q.closest('button'); return z ? z.dataset.act : ''; }; return { line: at(S.left + 130, S.bottom - 5), run: at(S.right - 30, S.top + 26), name: at(O.left + 170, O.top + 34), menu: at(O.right - 16, O.top + 22), body: at(O.left + 170, O.top + 50) }; });
  check('0.39.0b10 ... the first line leads there from anywhere on it but its button, and an open one is closed by the whole line of its name', hit.line === 'chk-first' && hit.run === 'chk-run' && hit.name === 'chk-fold' && hit.menu === 'chk-more' && hit.body !== 'chk-fold', hit);
  // the one that fails is a problem: the Problems tab counts it
  const t2b = (await until(async () => { const v = await at(); return /problems\(1\)/.test(v.tabs) ? v : null; }, 8000)) || (await at());
  check('0.37.0 a check that fails is counted on the Problems tab', /problems\(1\)/.test(t2b.tabs), t2b);
  await fbq(page, '.drawer .fchk [data-act="chk-more"][data-id="fpbad"]').click();
  const menu = await el(page, (b) => [...b._$.board.querySelectorAll('.menu [data-act]')].map((x) => x.dataset.act).join());
  check('0.37.0 a check\'s menu has Edit, Add a rule, Explore from here, Try variations, Share and Delete', menu === 'chk-edit,chk-rule,chk-explore-from,chk-vary,chk-export,chk-del', menu);
  await fbq(page, '.menu [data-act="chk-del"]').click();
  const c2 = (await until(async () => { const r = await rows(); return r.length === 1 ? r : null; }, 5000)) || (await rows());
  const t3 = (await until(async () => { const v = await at(); return /checks\*\(1\)$/.test(v.tabs) && !/problems\(/.test(v.tabs) ? v : null; }, 8000)) || (await at());
  check('0.37.0 deleted there, the list and both tabs\' counts follow', c2.length === 1 && c2[0].id === 'ck-fpok' && /checks\*\(1\)$/.test(t3.tabs) && !/problems\(/.test(t3.tabs), { c2, t3 });
  const btns = await el(page, (b) => [b._$.drawer.querySelector('.cksum'), b._$.drawer.querySelector('.ckmore')].map((q) => (q ? [...q.querySelectorAll('.fbb')] : []).map((x) => x.dataset.act + (x.dataset.v ? ':' + x.dataset.v : '')).join()).join('|'));
  check('0.37.0 Run all beside what they came to; under the list the ways to more: Explore, Record one in the sandbox, Import', btns === 'chk-run|chk-explore,lens:sandbox,chk-import', btns);
  // Problems: the same panel, the tab beside it
  await tab('problems');
  await fbq(page, '.drawer .probs').waitFor({ timeout: 5000 });
  const t4 = await at();
  check('0.37.0 the Problems tab is the function\'s Problems, under the same name and tabs', t4.mode === 'problems' && t4.title === 'Garage' && /problems\*/.test(t4.tabs), t4);
  await tab('tune');
  await fbq(page, '.drawer .tune .tfindr').waitFor({ timeout: 8000 });
  check('0.37.0 ... and Tune from there is the function\'s Tune again', (await at()).mode === 'tune' && await el(page, (b) => !!b._dw.state.fn));
  // (0.39.0b16) ... and while Edit shows, a check that comes to fail is still counted on the Problems tab: the Checks list, which
  // counts as it is drawn, isn't there to do it (the weekly mutants run: with one way to draw what shows the checks, the count on
  // the Checks tab's own delete no longer told whether this was done)
  await el(page, async (b, l) => { const ok = b._checksOf(l).find((c) => c.id === 'fpok'); await fbSeed(b, l, [ok, Object.assign({}, ok, { id: 'fpbad2', name: 'Expects the wrong thing again', expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] })]); await b._runChecks(l, null, true); }, garage);
  const t4b = (await until(async () => { const v = await at(); return /problems\(1\)/.test(v.tabs) ? v : null; }, 8000)) || (await at());
  check('0.39.0b16 while Edit shows, a check that comes to fail is counted on the Problems tab', t4b.mode === 'tune' && /problems\(1\)/.test(t4b.tabs) && /checks\(2\)$/.test(t4b.tabs), t4b);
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
  await el(page, async (b, label) => { await fbSeed(b, label, []); b._openChecks(); }, garage);
  const none = await el(page, (b) => ({ text: b._$.drawer.querySelector('.fchk').textContent, btns: [...b._$.drawer.querySelectorAll('.ckempty button')].map((x) => x.dataset.act).join(), tabs: [...b._$.drawer.querySelectorAll('.ibar.ifn [role="tab"]')].map((x) => x.textContent).join() }));
  check('0.37.0 with no saved checks the tab says how to make one, and has no Run all or count', /No saved checks yet/.test(none.text) && none.btns === 'chk-explore,lens,chk-import' && none.tabs === 'Edit,Problems,Checks', none);
  await fbq(page, '.drawer .ckempty [data-act="lens"]').click();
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

test('0.37.1b5 a row\'s icon and tags keep their own layout', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const st = await el(page, (b) => {
    const d = document.createElement('div');
    d.className = 'fbrow';
    d.innerHTML = '<span class="fbrl">i</span><div class="fbrm">w</div><span class="fbrx">t</span><span class="fbra">a</span>';
    b.shadowRoot.appendChild(d);
    const c = (q) => getComputedStyle(d.querySelector(q));
    const r = { l: c('.fbrl').display, ls: c('.fbrl').flexShrink, x: c('.fbrx').display, xs: c('.fbrx').flexShrink, a: c('.fbra').display, am: c('.fbra').marginLeft !== '0px', wrap: getComputedStyle(d).flexWrap };
    d.remove();
    return r;
  });
  check('0.37.1b5 a row\'s leading icon (.fbrl) and its tags (.fbrx) are laid out as a row that doesn\'t shrink, as its buttons (.fbra) are',
    st.l === 'flex' && st.ls === '0' && st.x === 'flex' && st.xs === '0' && st.a === 'flex' && st.wrap === 'wrap', st);
  await ctx.close();
});

test.afterAll(() => done());

// 0.39.0b7 a panel beside the board: the function is brought into what it leaves, and the board is as it was when it closes
test('0.39.0b7 The room a panel leaves: the function comes into it whole, goes back when it closes, and a board moved meanwhile stays', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._olSet('board'); b._fit(); });
  const see = () => el(page, (b) => { const v = b._view, ns = [...b._visibleKeys()].map((k) => b._model.nodes.get(k)), W = b._openWidth(); return { v: [v.k, v.x, v.y].map((x) => Math.round(x * 1000) / 1000).join(), l: Math.round(Math.min(...ns.map((n) => n.x)) * v.k + v.x), r: Math.round(Math.max(...ns.map((n) => n.x + n.w)) * v.k + v.x), W, full: b._$.vp.clientWidth }; });
  const sf = await see();
  check('0.39.0b7 Fit shows the whole function when half size is enough: nothing off the edge', sf.l >= 0 && sf.r <= sf.full, sf);
  await page.setViewportSize({ width: 1900, height: 900 });
  await until(async () => ((await see()).full > 1500 || null), 5000);
  await el(page, (b) => b._fit());
  const s0 = await see();
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  const s1 = await until(async () => { const v = await see(); return v.v !== s0.v ? v : null; }, 5000).catch(() => null) || await see();
  check('0.39.0b7 a lens opened: all of the function is in what the panel leaves of the board', s1.W < s1.full && s1.l >= 0 && s1.r <= s1.W, { s0, s1 });
  // a narrower window, where it can't be whole and still be read: its start is in sight, no smaller than that
  await page.setViewportSize({ width: 1300, height: 900 });
  const s3 = await until(async () => { const v = await see(); return v.full < 1300 && v.v !== s1.v ? v : null; }, 5000).catch(() => null) || await see();
  check('0.39.0b7 ... where it can\'t be whole, its start is in sight at a size that can be read', s3.l >= 0 && s3.l < 60 && +s3.v.split(',')[0] >= 0.4, s3);
  await page.setViewportSize({ width: 1900, height: 900 });
  await until(async () => ((await see()).v === s1.v ? true : null), 5000).catch(() => null);
  await el(page, (b) => b._closeDrawer());
  const s2 = await until(async () => { const v = await see(); return v.v === s0.v ? v : null; }, 5000).catch(() => null) || await see();
  check('0.39.0b7 ... closed, the board is exactly as it was', s2.v === s0.v, { s0: s0.v, s2: s2.v });
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await until(async () => ((await see()).v !== s0.v ? true : null), 5000).catch(() => null);
  await el(page, (b) => { b._view = Object.assign({}, b._view, { x: b._view.x + 33 }); b._applyView(); });
  const moved = await see();
  await el(page, (b) => b._closeDrawer());
  await page.waitForTimeout(300);
  check('0.39.0b7 ... moved by hand meanwhile, it stays where it was put', (await see()).v === moved.v, { moved: moved.v, now: (await see()).v });
  // (0.39.0b10) a box's own panel: a box all of whose neighbors are in sight beside it moves nothing; one that has some under the panel is
  // brought into the room with them, a moment later, and closed the board is as it was
  const near = (k) => el(page, (b, x) => { const v = b._view, W = b._openWidth(), n = b._model.nodes.get(x), ns = b._selNear(x), on = (q) => q.x * v.k + v.x >= 0 && (q.x + q.w) * v.k + v.x <= W; return { v: [v.k, v.x, v.y].map((q) => Math.round(q * 1000) / 1000).join(), W, box: !!n && on(n), in: ns.filter(on).length, of: ns.length }; }, k);
  const pick = async (k) => { await el(page, (b) => { b._select(null); b._closeDrawer(); }); await page.waitForTimeout(150); await el(page, (b) => b._fit()); const a = await near(k); await el(page, (b, x) => { b._select(x); b._inspShow(); }, k); await until(() => el(page, (b) => (b._dw.state && b._inspBox()) || null), 5000).catch(() => null); const at = (await near(k)).v; await page.waitForTimeout(700); return { a, at, z: await near(k) }; };
  const ends = await el(page, (b) => { b._fit(); const ns = [...b._visibleKeys()].map((x) => b._model.nodes.get(x)).filter((n) => !n.key.includes(':')).sort((a, c) => a.x - c.x); return [ns[0].key, ns[ns.length - 1].key]; });
  await page.setViewportSize({ width: 1500, height: 900 });
  const lf = await pick(ends[0]), rt = await pick(ends[1]);
  check('0.39.0b10 ... a box\'s own panel: the box is in sight beside it, with those it is joined to, the nearest first; the first moment nothing moves (a double press still finds it)', rt.z.box && rt.z.in >= Math.min(2, rt.z.of) && rt.at === rt.a.v && rt.z.v !== rt.a.v && lf.z.box, { lf, rt });
  await el(page, (b) => b._closeDrawer());
  await until(async () => ((await near(ends[1])).v === rt.a.v ? true : null), 5000).catch(() => null);
  check('0.39.0b10 ... closed, the board is as it was', (await near(ends[1])).v === rt.a.v, { a: rt.a.v, now: (await near(ends[1])).v });
  // the button beside Fit: there while a box is picked, and what it shows is the person's view from then on
  await el(page, (b, x) => { b._fit(); b._select(x); }, ends[1]);
  const all = await near(ends[1]), size = (x) => +x.v.split(',')[0];
  await fbq(page, '.zoom [data-act="fit-sel"]').click();
  const fs = await near(ends[1]);
  await el(page, (b) => { b._select(null); b._closeDrawer(); });
  await page.waitForTimeout(500);
  check('0.39.0b10 Fit selection: the box picked and those it is joined to, as large as there is room for; let go, the button goes and the view stays', fs.box && fs.in >= 2 && size(fs) > size(all) * 1.02 && (await near(ends[1])).v === fs.v && await fbq(page, '.zoom [data-act="fit-sel"]').isHidden(), { all, fs, now: await near(ends[1]) });
  check('0.39.0b7 the room a panel leaves: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.39.0b7 the phone's own layout: what isn't needed at a glance waits behind a tap
test('0.39.0b7 A phone: the header is one line, the list starts under it, and a view\'s explanation is one line until asked for', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  await until(() => el(page, (b) => (b._compact && b._olOn() && b._$.outline.querySelector('.oljump')) || null), 8000);
  // (importing them is a step to undo)
  await el(page, (b) => { b._undoStack.length = 0; b._redoStack.length = 0; b._renderUndo(); });
  const see = () => el(page, (b) => { const R = (q) => { const x = b.shadowRoot.querySelector(q), r = x && x.getBoundingClientRect(); return r && r.width ? { t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width) } : null; }; const top = b._$.board.getBoundingClientRect().top; return { bar: b._$.board.querySelector('.bar').offsetHeight, name: R('.bar .ttl'), sw: R('.bar .viewsw .fbseg'), undo: R('.urtop [data-act="undo"]'), redo: R('.urtop [data-act="redo"]'), head: !!R('.olhead'), first: Math.round(b._$.outline.querySelector('.olsec').getBoundingClientRect().top - top), focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.className, over: b._$.board.querySelector('.bar').scrollWidth > b._$.board.clientWidth }; });
  const p0 = await see();
  check('0.39.0b7 on a phone the header is one line: the name with Board | List beside it, and no Undo while there is nothing to undo', p0.bar < 70 && !!p0.name && !!p0.sw && p0.sw.t < p0.name.b && !p0.undo && !p0.redo && !p0.over, p0);
  check('0.39.0b7 ... and the pieces start under the jump bar: find and the order wait behind its first button', !p0.head && p0.first < 130, p0);
  await fbq(page, '.outline .oljump [data-act="ol-find"]').click();
  const p1 = await see();
  check('0.39.0b7 ... pressed, both are there', p1.head && await el(page, (b) => ['.olq', '.olsort'].every((q) => b._$.outline.querySelector(q).getBoundingClientRect().width > 40)), p1);
  await fbq(page, '.outline .olq').fill('timer');
  await until(() => el(page, (b) => (b._$.outline.querySelectorAll('.olrow').length < 8) || null), 5000).catch(() => null);
  await fbq(page, '.outline [data-act="ol-find"]').click();
  const p2 = await see(), n = await el(page, (b) => [b._$.outline.querySelectorAll('.olrow').length, b._olRows().length]);
  check('0.39.0b7 ... and pressed again they go, with what was typed: a list isn\'t left narrowed with nothing saying so', !p2.head && n[0] === n[1], { p2, n });
  await el(page, (b) => { b._undoStack.push({ text: 'x', undo: async () => {}, redo: async () => {} }); b._renderUndo(); });
  const p3 = await see();
  check('0.39.0b7 Undo is there as soon as there is something to undo, on the same line', !!p3.undo && !p3.redo && p3.bar < 70 && !p3.over && p3.name.w >= 60, p3);
  // a view's explanation
  await el(page, (b) => { b._undoStack.length = 0; return b._openVersions(); });
  const lead = () => el(page, (b) => { const x = b._$.drawer.querySelector('.vleads'), p = x && x.querySelector('p'); return p ? { fold: !!x.querySelector('details'), h: p.offsetHeight, line: parseFloat(getComputedStyle(p).lineHeight) || 20 } : null; });
  await until(() => el(page, (b) => b._$.drawer.querySelector('.vlist [data-act="ver-new"]') || null), 8000);
  const l0 = await lead();
  const keeps = await el(page, (b) => { const x = b._$.drawer.querySelector('.vleads .fbfold'), s = b._$.drawer.querySelector('.vset'); return { says: b._$.drawer.querySelector('.vleads .vnote').textContent, fold: x ? x.querySelector('summary').textContent : '', open: !!x && x.open, set: !!s && !!s.querySelector('select') }; });
  check('0.39.0b8 what a version is, is one line, on a phone too, with what it keeps under a fold', !!l0 && l0.h <= l0.line * 3 + 2 && /^A version is this function as it is now, to compare with or come back to\./.test(keeps.says) && keeps.fold === 'What a version keeps' && !keeps.open, { l0, keeps });
  check('0.39.0b8 ... and what Home Assistant does with one isn\'t asked before there is one', !keeps.set, keeps);
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._showPage({ page: 'sort', parts: [] }));
  await until(() => el(page, (b) => b._$.page.querySelector('.mgr .cand') || null), 15000);
  const pl = () => el(page, (b) => { const d = b._$.page.querySelector('.phd details.fblead'), p = d && d.querySelector('p'); return p ? { h: p.offsetHeight, open: d.open } : null; });
  const a0 = await pl();
  await fbq(page, '.page .phd details.fblead summary').click();
  const a1 = await pl();
  await el(page, (b) => b._renderManager());
  const a2 = await pl();
  check('0.39.0b7 a page\'s explanation is one line there; a tap has the rest, and it stays open as the page is drawn again', !!a0 && a0.h < 30 && !a0.open && a1.open && a1.h > a0.h && a2.open, [a0, a1, a2]);
  await page.setViewportSize({ width: 1300, height: 860 });
  await until(() => el(page, (b) => !b._compact || null), 5000);
  // (a page with a form isn't drawn again under what is typed: its explanation unfolds by its style alone)
  const all = () => el(page, (b) => { const p = b._$.page.querySelector('.phd .dlead'), d = p && p.closest('details'); return p ? { cut: p.scrollWidth > p.clientWidth + 1, arrow: !!d && d.querySelector('ha-icon').getBoundingClientRect().width > 0, fold: !!d } : null; });
  const w0 = await all();
  check('0.39.0b7 ... on a wide board it is all there, with nothing to unfold', !!w0 && !w0.cut && !w0.arrow, w0);
  await el(page, (b) => b._showPage({ page: 'health', parts: [] }));
  await until(() => el(page, (b) => b._$.page.querySelector('.hhdlg .phd .dlead') || null), 15000);
  const w1 = await all();
  await page.setViewportSize({ width: 390, height: 844 });
  const w2 = await until(async () => { const v = await all(); return v && v.fold ? v : null; }, 5000).catch(() => null);
  check('0.39.0b7 ... a page made wide folds when the screen is turned narrow', !!w1 && !w1.fold && !!w2 && w2.fold, [w1, w2]);
  await openFn(page, /garage/i);
  // (0.39.0b8) the function's Edit: a line of words, a row of tools, then its values; hiding the suggestions is under ⋮
  const gid = await el(page, (b) => b._hass.states['automation.garage_left_open'].attributes.id);
  fake.autos[gid] = Object.assign({}, fake.autos[gid], { actions: [{ delay: { minutes: 5 } }].concat(fake.autos[gid].actions || fake.autos[gid].action || []) }); delete fake.autos[gid].action;
  await fake._automationSaved(gid);
  await el(page, (b) => { b._closeDrawer(); b._store.changed('cfg:'); return b._reload(); });
  await fbq(page, '.tools [data-act="fn-tune"]').click();
  await fbq(page, '.drawer .tune .tvals').first().waitFor({ timeout: 8000 });
  const head = () => el(page, (b) => { const t = b._$.drawer.querySelector('.tune'), r = (x) => x && x.getBoundingClientRect(), f = r(t.querySelector('.tfindr')), l = r(t.querySelector('.fblead')), v = r(t.querySelector('.tvals')); return { lead: l ? Math.round(l.height) : null, row: Math.round(f.height), first: v ? Math.round(v.top - r(t).top) : null, tools: [...t.querySelectorAll('.tfindr [data-act]')].map((x) => x.dataset.act).join(), hide: t.querySelectorAll('.tsugh [data-act="tune-sug"]').length, over: r(t.querySelector('.tfindr')).right > r(b._$.board).right }; });
  const h0 = await head();
  check('0.39.0b8 on a phone Edit has its first value under a line of words and a row of tools', h0.lead < 30 && h0.row < 56 && h0.first != null && h0.first < 200 && h0.tools === 'tune-more' && !h0.hide && !h0.over, h0);
  await fbq(page, '.drawer .tfindr [data-act="tune-more"]').click();
  await fbq(page, '.menu [data-act="tune-sug"]').click();
  const h1 = await until(async () => { const v = await head(); return v.hide === 1 ? v : null; }, 5000).catch(() => null) || await head();
  check('0.39.0b8 ... Hide suggestions is under its ⋮, and hidden, the way back is where they were', h1.hide === 1 && h1.tools === '' && h1.first === null, h1);
  await fbq(page, '.drawer .tsugh [data-act="tune-sug"]').click();
  check('0.39.0b7 a phone: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// Overview said "An if-then" and "Wait for a trigger": the two things somebody wants to know of them. It says what is in them, a line for each
// way it can go, and one that is switched off is counted rather than said as something it does (0.39.0b10)
test('0.39.0 A box\'s Overview says what its steps hold', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const K = 'automation.garage_left_open', gid = await el(page, (b, k) => b._hass.states[k].attributes.id, K), DOOR = 'cover.garage_door';
  const lamp = { action: 'light.turn_on', target: { entity_id: 'light.bed_light' } }, off = (x) => Object.assign({ enabled: false }, x), is = (s) => ({ condition: 'state', entity_id: DOOR, state: s }), goes = (s) => ({ trigger: 'state', entity_id: DOOR, to: s });
  const read = async (cfg) => {
    fake.autos[gid] = Object.assign({ id: gid, alias: fake.autos[gid].alias, mode: 'single' }, cfg);
    await fake._automationSaved(gid);
    await el(page, (b) => { b._closeDrawer(); b._store.changed('cfg:'); return b._reload(); });
    await el(page, (b, k) => { b._select(k); b._inspShow(true); }, K);
    await fbq(page, '.drawer .itabs').waitFor({ timeout: 8000 });
    await el(page, (b) => b._inspGo('overview'));
    const all = () => el(page, (b) => { const o = Object.fromEntries([...b._$.drawer.querySelectorAll('.ovkv dt')].map((t) => [t.textContent, [...t.nextElementSibling.querySelectorAll('.ovl')].map((x) => x.textContent)])); return o.Then && o.Then.length ? o : null; });
    return (await until(all, 8000).catch(() => null)) || {};
  };
  const a = await read({
    triggers: [goes('open'), off(goes('closed'))], conditions: ['{{ 1 }}', off(is('open'))],
    actions: [{ if: [is('open')], then: [lamp, { delay: { minutes: 5 } }], else: [{ stop: '' }] }, { wait_for_trigger: [goes('closed')], timeout: { minutes: 10 } }, off(lamp)],
  });
  const eq = (got, want) => JSON.stringify(got) === JSON.stringify(want);
  check('0.39.0b10 an if-then says when it does what, and what otherwise; a wait, what it waits for and how long at most', eq((a.Then || []).slice(0, 3), ['If Garage Door is open: turn on Bed Light, wait 5 min', 'Otherwise: stop', 'Wait for: Garage Door turns closed (at most 10 min)']), a.Then);
  check('0.39.0b10 ... what is switched off is counted, not said as something it does; a condition written as its template alone is one', eq([(a.Then || [])[3], a['Starts when'], a['Only if']], ['1 is switched off', ['Garage Door turns open', '1 is switched off'], ['A template is true', '1 is switched off']]), a);
  const b = await read({ triggers: [off(goes('open'))], conditions: [], actions: [off(lamp), off(lamp)] });
  check('0.39.0b10 ... with all of them switched off, it says that nothing starts it and that it does nothing', eq([b['Starts when'], b.Then, b['Only if']], [['Nothing starts it: its trigger is switched off.'], ['It does nothing: its 2 steps are switched off.'], undefined]), b);
  check('0.39.0b10 a box\'s Overview: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// What one function had open, lit or put over it is its own: opened after it, another is as it is opened by itself. The room of one function's
// version tabs stayed over the next one's list, its find row stayed open, and the arrows it traced stayed traced (0.39.0b10)
const SHAPE = (b) => {
  const at = b.getBoundingClientRect(), out = {}, even = (x) => String(x || '').replace(/-?\d+\.\d+/g, (n) => String(Math.round(+n))).replace(/;\s*$/, '');
  for (const k of ['board', 'stage', 'vp', 'outline', 'drawer', 'tools', 'vtabs', 'litbar', 'page', 'zoom', 'shgrip', 'sbxpill', 'secbar', 'modal', 'viewsw']) {
    const e = b._$[k] || b.shadowRoot.querySelector('.' + k), r = e && e.getBoundingClientRect();
    if (!e || (k !== 'board' && !e.offsetWidth)) { out[k] = null; continue; }
    out[k] = [[...e.classList].sort().join('.'), even(e.getAttribute('style')).split(/;\s*/).sort().join('; '), [r.left - at.left, r.top - at.top, r.width, r.height].map(Math.round).join()].join(' | ');
  }
  out.rows = [...b.shadowRoot.querySelectorAll('.outline .olhead, .outline .oljump, .outline .olrow')].map((e) => [...e.classList].join('.') + '@' + Math.round(e.getBoundingClientRect().top - at.top)).join(' ');
  out.boxes = [...b.shadowRoot.querySelectorAll('.nodes .node')].map((e) => e.dataset.key + ':' + [...e.classList].sort().join('.')).join(' ');
  out.on = [b._lensOf(), b._sel, b._dw.state && b._dw.state.mode, b._ol && b._ol.q].join();
  return out;
};
test('0.39.0 Nothing of one function is left on the next', async ({ browser, fake }) => {
  const { page, saveVer } = await verSetup(browser, fake);
  await saveVer('Winter');
  const label = (re) => fake.labels.find((l) => re.test(l.name)).label_id, settled = async () => { await fake.idle(); await page.waitForTimeout(700); };
  const go = async (re) => { await el(page, (b, id) => b.shadowRoot.querySelector(`.fns [data-fn="${id}"]`).click(), label(re)); await settled(); };
  const box = async () => { await el(page, (b) => { b._select('automation.garage_left_open'); b._inspShow(true); }); await page.waitForTimeout(500); };
  const had = {
    'a version\'s tab': async () => { await el(page, (b) => b._openVersions()); await fbq(page, '.drawer [data-act="ver-open"]').first().click(); await until(() => el(page, (b) => (b._ver && !!b._$.vtabs.querySelector('.vban')) || null), 8000); },
    'History over it': async () => { await el(page, (b) => b._openDebug()); await page.waitForTimeout(700); },
    'words in its field': async () => { await fbq(page, '.outline .olfb').click({ timeout: 700 }).catch(() => 0); await fbq(page, '.outline .olq').fill('timer', { timeout: 700 }).catch(() => 0); },
    'a box picked, with its panel': box,
    '... over the whole width': async () => { await box(); await el(page, (b) => { b._inspFullSet(true); b._inspWidth(); b._fitLitbar(); }); await page.waitForTimeout(300); },
  };
  for (const [w, h, view] of [[1400, 860, 'board'], [412, 915, 'list']]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
    await go(/furnace/i);
    if ((await el(page, (b) => (b._olOn() ? 'list' : 'board'))) !== view) await fbq(page, `.viewsw [data-act="ol-view"][data-v="${view}"]`).click();
    await go(/morning/i); await go(/furnace/i);
    const own = await el(page, SHAPE), left = [];
    for (const [what, open] of Object.entries(had)) {
      await go(/garage/i); await open(); await go(/furnace/i);
      const now = await el(page, SHAPE);
      Object.keys(own).forEach((k) => { if (own[k] !== now[k]) left.push([what, k, String(own[k]).slice(0, 120), String(now[k]).slice(0, 120)]); });
    }
    check(`0.39.0b10 ${view === 'list' ? 'a list on a phone' : 'a board'}: opened after a function with something open, lit or put over it, another is as it is by itself`, left.length === 0, left);
  }
  done();
});

// 0.39.0b13 (an outside audit) an automation that did something and was stopped by a condition after it: the check said that it was
// stopped by its conditions, as of one that never began
test('0.39.0b13 A check on an automation stopped on its way says that it had started, and what it did first', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), P = 'automation.fb_part', L = 'light.bed_light', G = 'input_boolean.fb_guest', st = (state) => ({ state, attributes: {} });
  await fake.setState(G, 'off', { friendly_name: 'Guest mode', editable: true });
  await addPiece(page, fake, P, { alias: 'Half way', description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: G, to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: L } }, { condition: 'state', entity_id: G, state: 'off' }, { action: 'light.turn_off', target: { entity_id: L } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await el(page, (b, [l, c]) => fbSeed(b, l, [c]), [lid, { id: 'p1', name: 'All the way', at: 1767000000000, items: [P], start: { 'sun.sun': { state: 'below_horizon', attributes: {} }, [G]: st('off'), [L]: st('off') }, steps: [{ op: 'set', id: G, state: 'on' }, { op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'notran', id: P }] }]);
  await el(page, (b) => b._openChecks());
  const row = await until(() => el(page, (b) => { const x = b.shadowRoot.querySelector('.fchk .ckr.ck-bad'); return x ? x.textContent.replace(/\s+/g, ' ').trim() : null; }), 10000);
  check('0.39.0b13 one stopped on its way: it started, and what it did first', /it started, and was stopped on its way/.test(row || '') && /first it did [^)]*Bed Light/i.test(row || ''), row || await el(page, (b) => b.shadowRoot.querySelector('.drawer').textContent.slice(0, 900)));
  done();
});

// an outside audit (D03): the run that was stopped before it did anything was given the light the next one turned on
test('0.39.0b14 A check on an automation that ran twice says of each run what that one did first', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), P = 'automation.fb_twice', L = 'light.bed_light', G = 'input_boolean.fb_guest', H = 'input_boolean.fb_hold', st = (state) => ({ state, attributes: {} });
  for (const [id, n] of [[G, 'Guest mode'], [H, 'Hold']]) await fake.setState(id, 'off', { friendly_name: n, editable: true });
  await addPiece(page, fake, P, { alias: 'Twice', description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: G, to: 'on' }], conditions: [], actions: [{ condition: 'state', entity_id: H, state: 'off' }, { action: 'light.turn_on', target: { entity_id: L } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const s = (id, state) => ({ op: 'set', id, state }), w = { op: 'advance', ms: 5000 };
  await el(page, (b, [l, c]) => fbSeed(b, l, [c]), [lid, { id: 'p2', name: 'Twice', at: 1767000000000, items: [P], start: { 'sun.sun': { state: 'below_horizon', attributes: {} }, [G]: st('off'), [H]: st('on'), [L]: st('off') }, steps: [s(G, 'on'), w, s(H, 'off'), s(G, 'off'), s(G, 'on'), w], answers: [], expect: [{ k: 'notran', id: P }] }]);
  await el(page, (b) => b._openChecks());
  const row = await until(() => el(page, (b) => { const x = b.shadowRoot.querySelector('.fchk .ckr.ck-bad'); return x ? x.textContent.replace(/\s+/g, ' ').trim() : null; }), 10000);
  check('0.39.0b14 (D03) each run\'s own first act: the one that was stopped did nothing, the other turned the light on', /it started, and was stopped on its way before it did anything; another time /.test(row || '') && /another time .*first it did [^)]*Bed Light/i.test(row || ''), row);
  if (process.env.FB_SHOT) for (const v of [360, 1440]) { await page.setViewportSize({ width: v, height: 900 }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/d03-${v}.png` }); }
  done();
});

// an outside audit (E05): of two that were stopped, one had turned the light on and the other off, and only the first was told
test('0.39.0b15 A check on an automation stopped twice says what each did, and counts those that did the same', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), P = 'automation.fb_twice', L = 'light.bed_light', G = 'input_boolean.fb_guest', H = 'input_boolean.fb_hold', st = (state) => ({ state, attributes: {} });
  for (const [id, n] of [[G, 'Guest mode'], [H, 'Hold']]) await fake.setState(id, 'off', { friendly_name: n, editable: true });
  await addPiece(page, fake, P, { alias: 'Twice', description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: G }], conditions: [], actions: [{ if: [{ condition: 'state', entity_id: G, state: 'on' }], then: [{ action: 'light.turn_on', target: { entity_id: L } }], else: [{ action: 'light.turn_off', target: { entity_id: L } }] }, { stop: 'Done' }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const s = (id, state) => ({ op: 'set', id, state }), w = { op: 'advance', ms: 5000 };
  await el(page, (b, [l, c]) => fbSeed(b, l, [c]), [lid, { id: 'p2', name: 'Twice', at: 1767000000000, items: [P], start: { 'sun.sun': { state: 'below_horizon', attributes: {} }, [G]: st('off'), [H]: st('on'), [L]: st('off') }, steps: [s(G, 'on'), w, s(G, 'off'), w, s(G, 'on'), w], answers: [], expect: [{ k: 'notran', id: P }] }]);
  await el(page, (b) => b._openChecks());
  const row = await until(() => el(page, (b) => { const x = b.shadowRoot.querySelector('.fchk .ckr.ck-bad'); return x ? x.textContent.replace(/\s+/g, ' ').trim() : null; }), 10000);
  check('0.39.0b15 (E05) both are told, the one that was twice with how often', /it started, and was stopped on its way \(first it did [^;]*turn_on[^;]*Bed Light[^;]*, 2 times; another time it started, and was stopped on its way \(first it did [^;]*turn_off[^;]*Bed Light/i.test(row || ''), row);
  if (process.env.FB_SHOT) for (const v of [360, 1440]) { await page.setViewportSize({ width: v, height: 900 }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/e05-${v}.png` }); }
  done();
});

// 0.39.0b11 a page ran a check on what is another now and hadn't heard of it yet: the integration doesn't take that, and the page let it
// stand as its own answer, which no other device had
test('0.39.0b11 How a check came out here isn\'t taken: it is run again a little later, until it is', async ({ browser, fake }) => {
  test.setTimeout(90000);
  const { ctx, page } = await imported(browser), lid = await openFn(page, /garage/i), A = 'automation.garage_start_open_timer';
  await el(page, (b, l) => fbSeed(b, l, [{ id: 'k1', name: 'Opens', at: 1, items: [], start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } }, 'input_boolean.garage_auto_close': { state: 'off', attributes: {} } }, steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }], answers: [], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] }]), lid);
  const sent = () => (fake.resultsSent || []).filter((r) => r.label === lid && r.ids.includes('k1'));
  await until(() => (sent().some((r) => r.took.includes('k1')) ? true : null), 8000);
  // (0.39.0b13, an outside audit) what is taken first, on the Checks tab and at rest, before anything is another: opened after it, the tab ran
  // the check itself, sometimes in time to be counted as the first try and sometimes not
  await el(page, (b) => b._openChecks());
  const stand = () => el(page, (b, l) => { const s = b._checkStand(l), $ = (q) => { const x = b.shadowRoot.querySelector('.fchk ' + q); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; }; return { n: [s.ok, s.old, s.again, s.left].join(), sum: $('.cksum'), row: $('.ckr'), done: null }; }, lid);
  const before = await until(async () => { const s = await stand(); return /^1,0,0,0/.test(s.n) && s.row ? s : null; }, 8000) || await stand();
  // something it was given is another in Home Assistant, which this page hasn't heard of
  const from = sent().length;
  fake.givenNow = { [A]: 'f'.repeat(18) };
  // (0.39.0b12, an outside audit: B03) ... and from the first time it is told so it counts for nothing here: on the Checks tab, on Home, in what is told
  await el(page, (b, l) => b._runChecks(l, null, true), lid);
  const again = await until(async () => { const s = await stand(); return sent().length > from && !sent()[from].took.includes('k1') && !/^1/.test(s.n) ? s : null; }, 8000) || await stand();
  check('0.39.0b12 (B03) one that isn\'t taken is no pass from then on: "Saved settings changed. Checking again."', /^1,0/.test(before.n) && again.n === '0,1,1,0' && /Saved settings changed\. Checking again\./.test(again.sum) && !/on what is saved|Passes/.test(again.sum + again.row), { before, again });
  await until(() => (sent().length >= from + 2 ? true : null), 8000);
  const twice = sent().slice(from).map((r) => r.took.length);
  check('0.39.0b11 not taken, and tried again by itself', twice.length >= 2 && twice.every((n) => n === 0), twice);
  fake.givenNow = null;
  const taken = await until(() => { const l = sent(); return l[l.length - 1].took.includes('k1') ? l.length : null; }, 12000);
  await page.waitForTimeout(2500);
  check('0.39.0b11 ... until it is of how things are; then it rests', taken != null && sent().length === taken, { taken, now: sent().length, took: sent().map((r) => r.took.length) });
  check('0.39.0b12 (B03) ... and once it is taken it passes, with nothing said of it', (await stand()).n === '1,0,0,0' && !/Not confirmed|again\./.test((await stand()).sum), await stand());
  // (after 0.39.0b14: seen under jitter) two runs side by side, the tab's own and one pressed: what is refused of the one is refused of the other, which
  // says the same of the same
  fake.givenNow = { [A]: 'f'.repeat(18) };
  const n0 = sent().length;
  // (the pressed one is over first, and the integration's answer to it comes when both are: in any other order there is nothing to lose)
  let answer; fake.holdResults = new Promise((r) => { answer = r; });
  await el(page, async (b, l) => {
    const real = b._checksWith; let n = 0, first = null;
    b._checksWith = async function (...a) { const second = n++ === 1, r = await real.apply(this, a); if (second) await first; return r; };
    b._heldOld();
    try { first = b._runChecks(l, null, true); await Promise.all([first, b._runChecks(l)]); } finally { b._checksWith = real; }
  }, lid);
  answer(); fake.holdResults = null;
  const pair = await until(async () => { const s = await stand(); return sent().length > n0 && !/^1/.test(s.n) ? s : null; }, 6000) || await stand();
  check('0.39.0b15 two runs side by side: refused, neither stands as passed', pair.n === '0,1,1,0' && !/Passes/.test(pair.sum + pair.row), { pair, took: sent().slice(n0).map((r) => r.took.length) });
  fake.givenNow = null;
  await until(async () => ((await stand()).n === '1,0,0,0' ? true : null), 14000);
  // tried as often as it is: it says so, keeps what it found, and offers to try again. A second check that is taken is untouched by it
  await el(page, (b, l) => fbSeed(b, l, b._checksOf(l).concat([Object.assign(JSON.parse(JSON.stringify(b._checksOf(l)[0])), { id: 'k2', name: 'Opens too', start: Object.assign({}, b._checksOf(l)[0].start, { 'automation.garage_start_open_timer': { state: 'on', attributes: {} } }) })])), lid);
  await until(() => (sent().some((r) => r.ids.includes('k2') && r.took.includes('k2')) ? true : null), 8000);
  fake.givenNow = { ['on:' + A]: 'f'.repeat(18) };
  await el(page, (b) => { b._clockWas = b._clock.after; const c = b._clock, real = c.after.bind(c); c.after = (k, ms, fn) => real(k, String(k).startsWith('chkleft') ? 60 : ms, fn); });
  await el(page, (b, l) => b._runChecks(l, null, true), lid);
  const over = await until(async () => { const s = await stand(); return s.n === '1,1,0,1' ? s : null; }, 12000);
  const tries = sent().length;
  await page.waitForTimeout(700);
  check('0.39.0b12 (B03) given up: one passes and one isn\'t confirmed, with what came of it here and "Try again"; nothing goes on by itself', !!over && /1 of 2 pass/.test(over.sum) && /1 not confirmed\./.test(over.sum) && /Not confirmed\. On this page: passes\./.test(over.row) && /Try again/.test(over.row) && sent().length === tries, { over, tries, now: sent().length, stand: await stand() });
  fake.givenNow = null;
  await fbq(page, '.fchk .ckr [data-act="chk-run"][data-id="k1"]').click();
  const fine = await until(async () => { const s = await stand(); return s.n === '2,0,0,0' ? s : null; }, 8000);
  check('0.39.0b12 (B03) ... pressed, it is run again, and taken', !!fine && /All 2 pass/.test(fine.sum), fine || await stand());
  await el(page, (b, l) => fbSeed(b, l, b._checksOf(l).slice(0, 1)), lid);
  await page.waitForTimeout(900);
  // ... read anew: what this page held of it was of before (a configuration is held for a minute, what a helper goes by for as long as
  // nothing says that it changed)
  const cfg = fake.autoByEntity && fake.autoByEntity[A] ? fake.autoByEntity[A] : fake.autos[(fake.states.get(A) || { attributes: {} }).attributes.id];
  cfg.description = 'changed where this page doesn\'t hear it';
  const to = sent().length;
  await el(page, (b, l) => b._runChecks(l, null, true), lid);
  await until(() => { const l = sent().slice(to); return l.length >= 2 && l[l.length - 1].took.includes('k1') ? true : null; }, 6000);
  check('0.39.0b11 ... and at the first try again, everything read anew', sent().slice(to).map((r) => r.took.length).join() === '0,1', sent().slice(to).map((r) => r.took.length));
  check('0.39.0b11 an answer that isn\'t taken: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// seen under jitter: a check changed on another board while its answer was on the way here began every answer on the page again, a comparison too
test('0.39.0 A check that another board changed while it was run here is run again, and nothing else is read anew', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser), lid = await openFn(page, /garage/i);
  const k1 = (ms) => ({ id: 'k1', name: 'Opens', at: 1, items: [], start: { 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } }, 'input_boolean.garage_auto_close': { state: 'off', attributes: {} } }, steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }, { op: 'advance', ms }], answers: [], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] });
  await el(page, (b) => { const c = b._clock, real = c.after.bind(c); window.fbLeft = 0; c.after = (k, ms, fn) => (String(k).startsWith('chkleft') ? real(k, 150, () => { window.fbLeft++; return fn(); }) : real(k, ms, fn)); });
  await el(page, (b, [l, c]) => fbSeed(b, l, [c]), [lid, k1(1000)]);
  const sent = () => (fake.resultsSent || []).filter((r) => r.label === lid), asked = () => fake.calls.filter((c) => c.type === 'functions_board/check_results').length;
  await until(() => sent().some((r) => r.took.includes('k1')) || null, 8000);
  await fake.idle();
  const gen = () => el(page, (b) => b._cfgGen || 0), g0 = await gen(), a0 = asked(), n0 = sent().length;
  let answer; fake.holdResults = new Promise((r) => { answer = r; });
  await el(page, (b, l) => { b._runChecks(l, null, true); }, lid);
  await until(() => asked() > a0 || null, 8000);
  await fake.boardChange([{ op: 'check', label: lid, id: 'k1', on: fake.marksOf(lid).k1, to: k1(2000) }]);
  await until(() => el(page, (b, l) => (b._checksOf(l)[0].steps[1].ms === 2000) || null, lid), 8000);
  answer(); fake.holdResults = null;
  await until(() => page.evaluate(() => window.fbLeft || null), 8000);
  const fine = await until(() => el(page, (b, l) => (b._checkStand(l).ok === 1) || null, lid), 8000);
  check('0.39.0 another board changed the check: what was told isn\'t taken, and the new one is run and passes', sent().slice(n0).some((r) => !r.took.length) && fine === true, sent().slice(n0).map((r) => r.took));
  check('0.39.0 ... and nothing else on the page is read anew for it', (await page.evaluate(() => window.fbLeft)) > 0 && (await gen()) === g0, { left: await page.evaluate(() => window.fbLeft), was: g0, now: await gen() });
  check('0.39.0 a check changed while it was run: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// an outside audit (b15's F01): refused, a check was run again by itself, and that run stood as "Passes. Run just now, on what is saved." while its
// answer was on the way, and for good when it never came
test('0.39.0b16 A check that was refused is no pass until a run of it is taken: not while its answer is on the way, and not when that is lost', async ({ browser, fake }) => {
  test.setTimeout(90000);
  const { ctx, page } = await imported(browser), lid = await openFn(page, /garage/i), A = 'automation.garage_start_open_timer';
  await el(page, (b, l) => fbSeed(b, l, [{ id: 'k1', name: 'Opens', at: 1, items: [], start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } }, 'input_boolean.garage_auto_close': { state: 'off', attributes: {} } }, steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }], answers: [], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] }]), lid);
  const sent = () => (fake.resultsSent || []).filter((r) => r.label === lid), asked = () => fake.calls.filter((c) => c.type === 'functions_board/check_results').length, lost = () => (fake.faulted || []).length;
  await el(page, (b) => { b._openChecks(); const c = b._clock, real = c.after.bind(c); c.after = (k, ms, fn) => real(k, String(k).startsWith('chkleft') ? 150 : ms, fn); });
  const stand = () => el(page, (b, l) => { const s = b._checkStand(l), $ = (q) => { const x = b.shadowRoot.querySelector('.fchk ' + q); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; }; return { n: [s.ok, s.old, s.again, s.left].join(), said: $('.cksum') + ' | ' + $('.ckr') }; }, lid);
  const is = (n, ms = 8000) => until(async () => { const s = await stand(); return s.n === n ? s : null; }, ms), run = () => el(page, (b, l) => b._runChecks(l, null, true), lid), none = (s) => s.n === '0,1,1,0' && !/Passes|on what is saved/.test(s.said) && /Checking again/.test(s.said);
  const first = await is('1,0,0,0');
  check('0.39.0b16 (F01) a first run, never refused, stands at once', !!first && /Passes|All pass|1 pass/i.test(first.said), first || await stand());
  // refused; the next try's answer is held up
  const n0 = sent().length;
  fake.givenNow = { [A]: 'f'.repeat(18) };
  await run();
  await until(() => sent().length > n0 || null, 8000);
  let answer; fake.holdResults = new Promise((r) => { answer = r; });
  fake.givenNow = null;
  const a0 = asked();
  await until(() => asked() > a0 || null, 8000);
  await page.waitForTimeout(400);
  const wait = await stand();
  check('0.39.0b16 (F01) while the next run\'s answer is on the way: "Checking again", in its row and in the count', none(wait), wait);
  answer(); fake.holdResults = null;
  const fine = await is('1,0,0,0');
  check('0.39.0b16 (F01) ... taken: it passes', !!fine && !/Checking again/.test(fine.said), fine || await stand());
  // refused again, and the tries after it never arrive
  fake.givenNow = { [A]: 'f'.repeat(18) };
  await run();
  const no = await is('0,1,1,0');
  fake.givenNow = null;
  fake.faults = [{ how: 'dropped', on: (k, m) => m.type === 'functions_board/check_results' }];
  const seen = [], end = await until(async () => { const s = await stand(); if (seen[seen.length - 1] !== s.n) seen.push(s.n); return s.n === '0,1,0,1' ? s : null; }, 20000), tries = lost();
  await page.waitForTimeout(700);
  check('0.39.0b16 (F01) ... lost each time: never a pass, tried again so many times, then "Not confirmed" with Try again', !!no && !!end && seen.every((x) => /^0,/.test(x)) && tries >= 2 && tries <= 5 && lost() === tries && /Not confirmed/.test(end.said) && /Try again/.test(end.said), { no, end, seen, tries, now: lost(), stand: await stand() });
  // tried by hand: the same holds
  fake.faults = [];
  fake.holdResults = new Promise((r) => { answer = r; });
  const a1 = asked();
  await fbq(page, '.fchk .ckr [data-act="chk-run"][data-id="k1"]').click();
  await until(() => asked() > a1 || null, 8000);
  await page.waitForTimeout(300);
  const hand = await stand();
  answer(); fake.holdResults = null;
  const last = await is('1,0,0,0');
  check('0.39.0b16 (F01) tried by hand: waiting until it is taken, then a pass', none(hand) && !!last, { hand, last });
  check('0.39.0b16 (F01) no errors', page.logs.filter((x) => !/no answer/.test(JSON.stringify(x))).length === 0, page.logs);
  await ctx.close();
});

// (0.39.0b16) What came of a check here is told to the integration, for every board. Where that never arrived (nothing refused it: the connection
// was gone for that moment), it stands here, rightly, and no other board has it. It is told again the next time the checks are looked at. A
// saved-checks test on the core held this by the way until the board went by which run the integration keeps: then a run that was dropped there
// was simply run again, and nothing held this any more
test('0.39.0b16 What came of a check here and never reached the integration is told again at the next look', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser), lid = await openFn(page, /garage/i);
  fake.faults = [{ how: 'dropped', on: (k, m) => m.type === 'functions_board/check_results' }];
  await el(page, (b, l) => fbSeed(b, l, [{ id: 'k1', name: 'Opens', at: 1, items: [], start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } }, 'input_boolean.garage_auto_close': { state: 'off', attributes: {} } }, steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }], answers: [], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] }]), lid);
  const sent = () => (fake.resultsSent || []).filter((r) => r.label === lid && r.took.includes('k1')).length, lost = () => (fake.faulted || []).length;
  await el(page, (b) => b._openChecks());
  // (it is looked at twice as it opens, by the panel and by the look after a change: both get nowhere, or the second would be the one that tells)
  await until(() => lost() > 1 || null, 8000);
  const stand = () => el(page, (b, l) => { const s = b._checkStand(l); return [s.ok, s.old, s.again, s.left].join(); }, lid);
  const alone = [await until(async () => ((await stand()) === '1,0,0,0' ? true : null), 8000), sent(), lost()];
  fake.faults = [];
  await el(page, (b, l) => b._runChecks(l), lid);
  const told = await until(() => sent() || null, 8000);
  check('0.39.0b16 a pass that the integration never heard of stands here, and is told again at the next look: then every board has it', alone[0] === true && alone[1] === 0 && alone[2] >= 1 && told === 1 && (await stand()) === '1,0,0,0', { alone, told, sent: fake.resultsSent, stand: await stand() });
  check('0.39.0b16 ... no errors', page.logs.filter((x) => !/no answer/.test(JSON.stringify(x))).length === 0, page.logs);
  await ctx.close();
});

test('0.39.0b16 Evidence withdrawn by a later snapshot leaves the open panel', async ({ browser, fake }) => {
  test.setTimeout(90000);
  const { ctx, page } = await imported(browser), lid = await openFn(page, /garage/i), A = 'automation.garage_start_open_timer';
  await el(page, (b, l) => fbSeed(b, l, [{ id: 'k1', name: 'Opens', at: 1, items: [], start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } }, 'input_boolean.garage_auto_close': { state: 'off', attributes: {} } }, steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }], answers: [], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] }]), lid);
  const sent = () => (fake.resultsSent || []).filter((r) => r.label === lid).length;
  const asked = () => fake.calls.filter((c) => c.type === 'functions_board/check_results').length;
  const run = () => el(page, (b, l) => b._runChecks(l, null, true), lid);
  const panel = () => el(page, (b) => b.shadowRoot.querySelector('.fchk').textContent);
  await el(page, (b) => b._openChecks());
  await until(async () => sent() && /Passes/.test(await panel()) || null, 10000);
  const before = sent(), calls = asked();
  let release;
  fake.holdResults = new Promise((resolve) => { release = resolve; });
  await run();
  await until(() => asked() > calls || null, 8000);
  fake.holdResults = null;
  await run();
  await until(() => sent() > before || null, 8000);
  fake.givenNow = { [A]: 'f'.repeat(18) };
  release();
  // (read with a guard: under late answers the board has drawn its own run before anything of it is kept, and a crash here names no check. And it may be at
  // the next run already by the time it is read: that is said in the pass's place too)
  await until(() => el(page, (b, l) => { const r = (b._sync.results[l] || {}).k1; return r && r.current === false && b._checkStand(l).old === 1 || null; }, lid), 8000);
  const text = await panel();
  check('0.39.0b16 Evidence withdrawal removes the open pass', !/Passes|on what is saved/.test(text) && /not run yet|Checking again/i.test(text), text);
  await ctx.close();
  done();
});
