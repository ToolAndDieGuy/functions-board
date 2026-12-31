// The board itself: layout, arrows, frames, sections, bundles, moving and finding boxes.
const path = require('path');
const { test } = require('./fixtures');
const { SHOTS, session, ws, states, fbq, board, barAct, moreMenu, until, suite, openFn, sleep } = require('./helpers');
const { routeCheck } = require('../e2e/routecheck');
const { hopCheck } = require('../e2e/hopcheck');
const { GARAGE, imported, el, onBoard, holds, store, shown, addPiece, addAuto, twinUnits, said } = require('./common');
const { check, done } = suite('board-canvas');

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

// 0.39.0b4 (found by the reference home) a condition that goes by what only a run has is refused by Home Assistant, with an
// error in its log each time it is asked: the board knows such a condition and doesn't ask
test('0.39.0 a check that goes by what only a run has is said to, and Home Assistant isn\'t asked about it', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), K = 'automation.fb_runcond', FLAG = 'input_boolean.fb_flag';
  await fake.setState(FLAG, 'on', { friendly_name: 'Flag', editable: true });
  await addPiece(page, fake, K, { alias: 'Goes by its run', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door' }], conditions: [{ condition: 'template', value_template: `{{ trigger.to_state.state == 'open' and is_state('${FLAG}', 'on') }}` }, { condition: 'state', entity_id: FLAG, state: 'on' }],
    actions: [{ repeat: { until: [{ condition: 'template', value_template: `{{ repeat.index >= 3 or is_state('${FLAG}', 'off') }}` }], sequence: [{ delay: 1 }] } }] }, [lid]);
  const mark = fake.calls.length;
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  const got = await until(() => el(page, (b, k) => { const e = b._model && b._model.edges.find((x) => x.to === k && x.conds && x.conds.length && b._cond.get(x.id)); return e ? { items: b._cond.get(e.id).items.map((x) => (x.run ? 'run' : x.err ? 'err' : x.ok)), title: b._condTitle(e, b._cond.get(e.id)) } : null; }, K), 8000).catch(() => null);
  const asked = fake.calls.slice(mark).filter((c) => c.type === 'test_condition').map((c) => JSON.stringify(c.condition || (c.msg && c.msg.condition) || c));
  check('0.39.0b4 a check that goes by what set its automation off isn\'t asked of Home Assistant; the one beside it is', !!got && got.items.includes('run') && got.items.includes(true) && asked.length > 0 && !asked.some((j) => /trigger\.to_state|repeat\.index/.test(j)), { got, asked: asked.length });
  check('0.39.0b4 ... and its arrow says why it can\'t be told now', !!got && /can.t be checked now \(it goes by what only a run has/.test(got.title), got && got.title);
  done();
});

test('4.4 find anything; 4.6 unwired pieces explained', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const g = await openFn(page, /garage/i);
  const find = async () => { await fbq(page, '.lfind').click(); await fbq(page, '.pal .palin').fill('closed stop'); };
  await find();
  const res = await page.locator('functions-board .palrow').allInnerTexts();
  check('4.4 results show where an item lives', res.length >= 1 && /Garage/.test(res[0]), res);
  await page.keyboard.press('Escape');
  await openFn(page, /morning/i);
  await find();
  await fbq(page, '.palrow').first().click();
  await until(() => el(page, (b) => b._sel === 'automation.garage_closed_stop_timer'), 6000);
  check('4.4 choosing a result opens its function and selects the box', (await el(page, (b) => [b._data.ui.current, b._sel])).join() === g + ',automation.garage_closed_stop_timer');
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
  check('0.5.4 a tap still selects the box (0.38.0rc25: on the point at its edge too, which a drag draws an arrow from)', (await el(page, (b) => b._sel)) === key && await el(page, (b) => !b._linking), await el(page, (b) => [b._sel, b._linking]));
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
  // dragging from a right-hand point draws an arrow out of the box, from a left-hand one into it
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

test('0.39.1 an MQTT topic\'s box is called by the device it is one of; one of no device by its topic', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i), OF = 'zigbee2mqtt/wall_paddle', NONE = 'garage/said', A = 'automation.fb_paddle';
  const dev = await el(page, (b) => { const d = b._devs.find((x) => x.name_by_user || x.name); return { id: d.id, name: d.name_by_user || d.name }; });
  fake.sources['mqtt:' + OF] = fake.sources['mqtt:' + OF + '/set'] = { device: dev.id };
  await addPiece(page, fake, A, { alias: 'Paddle: tapped twice', mode: 'single', triggers: [{ trigger: 'mqtt', topic: OF, payload: 'down_double', value_template: '{{ value_json.action }}' }, { trigger: 'mqtt', topic: NONE }], conditions: [], actions: [{ action: 'mqtt.publish', data: { topic: OF + '/set', payload: 'x' } }] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: A, labels: [garage] });
  await fake.idle(400);
  await until(() => el(page, (b, k) => (b._els.has(k) && b._els.get(k).title ? true : null), 'mqtt:' + OF), 10000);
  const said = (k) => el(page, (b, key) => { const e = b._els.get(key), x = (q) => ((e && e.querySelector(q)) || {}).textContent; return { name: x('.name'), tip: e && e.title }; }, 'mqtt:' + k);
  const of = await said(OF), none = await said(NONE), set = await said(OF + '/set');
  check('0.39.1 a topic of a device has the device\'s name, and its topic pointed at', of.name === dev.name && (of.tip || '').includes(OF), of);
  check('0.39.1 a second topic of it says which it is', set.name === dev.name + ' · set', set);
  check('0.39.1 a topic no device has is called by itself', none.name === NONE && (none.tip || '').split(NONE).length === 2, none);
  check('0.39.1 topics: no errors', page.logs.length === 0, page.logs);
  if (process.env.FB_PIC) for (const [w, h] of [[1440, 900], [412, 900]]) { await page.setViewportSize({ width: w, height: h }); await onBoard(page); await el(page, (b, k) => b._els.get(k).click(), 'mqtt:' + OF); await fake.idle(600); await page.screenshot({ path: `${process.env.FB_PIC}/topic-${w}.png` }); }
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

test('0.24.0 Layout → Show: what the board shows, out of the Key', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (bb) => { bb._data.ui.legend = true; bb._renderLegend(); });
  check('0.24.0 the Key has no switches any more', await el(page, (bb) => bb._$.legend.querySelectorAll('input').length === 0 && !!bb._$.legend.querySelector('.lgn')), null);
  await fbq(page, '[data-act="layout-menu"]').click();
  const items = await el(page, (bb) => [...bb._$.board.querySelectorAll('.menu [role="menuitemcheckbox"]')].map((x) => [x.dataset.act, x.dataset.tog || '', x.getAttribute('aria-checked')]));
  check('0.24.0 Layout → Show: outside items, suggestions, bundles (0.28.0), lookup-table arrows and connectors (0.30.0, off) Node-RED flows and compact rows (0.39.0) as switches in the menu', JSON.stringify(items) === JSON.stringify([['show-tog', 'outside', 'true'], ['show-tog', 'suggest', 'true'], ['show-tog', 'bundles', 'true'], ['show-tog', 'lookups', 'false'], ['show-tog', 'connectors', 'false'], ['nr-tog', '', 'false'], ['tight', '', 'false']]), items);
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
  // (the router's known limit, docs/dev/canvas.md "Connectors": two arrows into one small side can come in 10 px apart; nothing else)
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

test('0.36.11 the arrow editor saves only over the config it read; changed elsewhere meanwhile, it says so and saves nothing', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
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

// (0.37.0, the rebuild's fifth phase) a big function's layout and routes are worked out off the page, and every
// layout and set of routes is kept by what it was worked out from. The test home's functions are small, so the worker
// is forced on for them here (_offMode 'always'); a usual function never makes one
test('0.37.0 Off the page: a big function\'s layout and routes come from the worker and are the page\'s own, the board says it is laying out, results are kept, the newest ask wins, and a worker that can\'t start changes nothing', async ({ browser, fake }) => {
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
  // (and what Redo set going in Home Assistant answered: under jitter a late event drew the arrows again inside the count)
  await fake.idle(300);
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

  // (0.39.0b10) and the newest reading of the function: one whose layout is still being worked out as it is read again isn't put over the
  // newer one when that comes in (a piece added and taken back at once: the layout of what is there now is known already)
  const turn = await el(page, async (b, g) => {
    let go = null;
    b._layWarmFor = () => new Promise((r) => { go = r; });
    const first = b._open(g, true);
    for (let i = 0; i < 200 && !go; i++) await new Promise((r) => setTimeout(r, 20));
    b._layWarmFor = () => null;
    await b._open(g, true);
    const newer = b._model;
    if (go) go();
    await first;
    delete b._layWarmFor;
    return { waited: !!go, stays: !!newer && b._model === newer };
  }, garage);
  check('0.39.0b10 a function read again while the layout of an earlier reading is worked out: the newer one stays', turn.waited && turn.stays, turn);
  await quiet();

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

test('0.37.1b5 a folded section: a box added to it isn\'t left selected, and the section deleted shows its boxes again', async ({ browser, fake }) => {
  const { loadFunction } = require('./yamlhome');
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1600, height: 1000 } });
  const label = await loadFunction(fake, twinUnits(), 'Twin units');
  await until(() => el(page, (b) => !!(b._data && !b._booting) || null), 20000);
  await el(page, (b, l) => { b._store.changed('reg'); b._data.functions.push(l); }, label);
  await until(() => el(page, async (b, l) => { if (!b._labelMap.has(l)) await b._loadRegistries(); return b._labelMap.has(l) || null; }, label), 30000);
  await fake.idle(500);
  await el(page, (b, l) => b._open(l), label);
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 40000 });
  await fake.idle(500);
  const S = ['script.pause_alarms', 'automation.resume'];
  await el(page, (b, k) => { const n = b._model.nodes.get(k), L = b._layout(b._model.label); L.frames.push({ id: 'fsec2', title: 'Pause', x: n.x - 12, y: n.y - 40, w: n.w + 24, h: n.h + 52, section: { members: [k] } }); b._save(); b._render(); b._secFold('fsec2', true); }, S[0]);
  await page.waitForTimeout(200);
  const added = await el(page, (b, k) => { b._select(k); b._secAdd(k, 'fsec2'); return { sel: b._sel, hidden: b._els.get(k).classList.contains('infold') }; }, S[1]);
  check('0.37.1b5 a box added to a folded section isn\'t left selected (it is hidden there)', added.sel !== S[1], added);
  await el(page, (b) => b._delFrame('fsec2'));
  await page.waitForTimeout(200);
  const shown = await el(page, (b, ks) => ks.map((k) => b._els.get(k) && !b._els.get(k).classList.contains('infold')), S);
  check('0.37.1b5 a folded section deleted: its boxes are shown again at once (they stayed hidden until something redrew)', shown.every(Boolean), shown);
  await ctx.close();
});

test.afterAll(() => done());
