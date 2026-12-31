// Find or do anything, the column's fold, the panel's edge and compact rows: the 0.39.0 interface. What fits what is typed is
// tests/palette.test.js.
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, toastSaid } = require('./common');
const { check, done } = suite('board-palette');
const rowsOf = (page) => el(page, (b) => [...b._$.modal.querySelectorAll('.palrow')].map((r) => [r.dataset.tid, r.querySelector('b').textContent, (r.querySelector('small') || {}).textContent || '']));
const marked = (page) => el(page, (b) => { const m = b._$.modal, i = m.querySelector('.palin'), on = m.querySelector('.palrow.on'); return on && i.getAttribute('aria-activedescendant') === on.id ? on.querySelector('b').textContent : null; });

test('0.39.0 The / key finds and does anything: functions, pages, what can be done here, and the home', async ({ browser, fake }) => {
  const { page } = await imported(browser); await openFn(page, /morning/i); const g = await openFn(page, /garage/i);
  await fbq(page, '.vp').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('/');
  const came = await fbq(page, '.pal .palin').waitFor({ timeout: 4000 }).then(() => true, () => false);
  if (!came) await el(page, (b) => b._palOpen());
  const first = await rowsOf(page), focus = await el(page, (b) => b.shadowRoot.activeElement && b.shadowRoot.activeElement.className);
  check('0.39.0 / opens it, ready to type, with the functions opened lately first', came && focus === 'palin' && first[0][1] === 'Morning', first.slice(0, 3));
  check('0.39.0 ... then where to go; the open function\'s own buttons, in sight right above, aren\'t listed again unasked', !first.some((r) => /^act:lens/.test(r[0])) && first.some((r) => r[1] === 'Map') && first.some((r) => r[1] === 'Template Studio'), first.map((r) => r[0]));
  await page.keyboard.type('sandb');
  check('0.39.0 typed: what fits, the best marked and named to a screen reader', /^Sandbox/.test(await marked(page) || ''), await marked(page));
  await page.keyboard.press('Enter');
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'sandbox') || !b._$.modal.hidden || null), 6000).catch(() => null);
  check('0.39.0 Enter does it, as the button does', await el(page, (b) => (b._dw.state && b._dw.state.mode === 'sandbox') || /andbox/.test(b._$.modal.textContent)));
  await el(page, (b) => { b._closeModal(); b._closeDrawer(); });
  await page.keyboard.press('/'); await page.keyboard.type('garage');
  const many = await rowsOf(page), m0 = await marked(page);
  await page.keyboard.press('ArrowDown');
  const m1 = await marked(page);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  const last = await marked(page);
  check('0.39.0 the arrow keys walk the list, around its ends, with the typing left in the field', m0 === many[0][1] && m1 === many[1][1] && last === many[many.length - 1][1] && (await el(page, (b) => b.shadowRoot.activeElement.value)) === 'garage', [m0, m1, last]);
  check('0.39.0 a thing says which function it is in', many.some((r) => /^thing:/.test(r[0]) && /in Garage$/.test(r[2])), many.slice(0, 6));
  await page.keyboard.press('Escape');
  check('0.39.0 Esc closes it, and leaves the board as it was', await el(page, (b, l) => b._$.modal.hidden && b._data.ui.current === l && !b._pal, g));
  // what the integration makes for the function: its device, and what is on it. One of them somebody put in a function
  const made = (id, name, labels) => { fake.entities.set(id, { entity_id: id, id: 'own_' + id, platform: 'functions_board', unique_id: 'own_' + id, labels, categories: {}, area_id: null, device_id: 'fbowndev', config_entry_id: null, disabled_by: null, hidden_by: null, name: null, original_name: name, icon: null, has_entity_name: false, entity_category: null, options: {} }); return fake.setState(id, 'off', { friendly_name: name }); };
  fake.devices.push({ id: 'fbowndev', name: 'Garage own device', name_by_user: null, manufacturer: null, model: 'Function', labels: [], area_id: null, identifiers: [['functions_board', 'fn_x']], connections: [], config_entries: [], disabled_by: null, via_device_id: null, entry_type: 'service' });
  await made('switch.garage_own_pause', 'Garage own pause', []); await made('sensor.garage_own_version', 'Garage own version', [g]);
  await fake.emit('entity_registry_updated', { action: 'create', entity_id: 'switch.garage_own_pause' });
  await until(() => el(page, (b) => b._entMap.has('switch.garage_own_pause') || null), 8000).catch(() => null);
  await fbq(page, '.lfind').click(); await page.keyboard.type('garage own');
  const own = await rowsOf(page), idx = await el(page, (b) => b._pickIndex().filter((r) => /garage own/.test(r.hay)).length);
  check('0.39.0b10 what the board makes for a function isn\'t listed as a thing in no function, unless it was put in one', idx === 3 && own.length === 1 && own[0][1] === 'Garage own version' && /in Garage$/.test(own[0][2]), { idx, own });
  await page.keyboard.press('Escape');
  // something in no function: which one, then it is in it
  const free = await el(page, (b) => { const f = new Set(b._data.functions), r = b._pickIndex().find((x) => !x.diag && x.type === 'entities' && !x.ints.includes('functions_board') && !x.labels.some((l) => f.has(l))); return r && [r.key, r.name]; });
  await fbq(page, '.lfind').click(); await page.keyboard.type(free[0]); await page.keyboard.press('Enter');
  const ask = await el(page, (b) => [b._$.modal.querySelector('.pal').getAttribute('aria-label'), [...b._$.modal.querySelectorAll('.palrow b')].map((x) => x.textContent)]);
  check('0.39.0 something in no function: it asks which one it goes to', ask[0] === `Add ${free[1]} to which function?` && ask[1].includes('Garage'), ask);
  await page.keyboard.type('garage'); await page.keyboard.press('Enter');
  await toastSaid(page, /Added to/);
  check('0.39.0 ... and puts it there', (await el(page, (b, k) => (b._entMap.get(k) || {}).labels || [], free[0])).includes(g));
  done();
});

test('0.39.0 The panel\'s edge sizes it, gives it the whole width, and is remembered', async ({ browser }) => {
  const { page } = await imported(browser); await openFn(page, /garage/i);
  await el(page, (b) => b._openDebug());
  const w = () => el(page, (b) => [b._$.drawer.offsetWidth, b._$.stage.clientWidth, b._$.shgrip.getAttribute('aria-expanded')]);
  const [w0, W] = await w(), grip = fbq(page, '.shgrip.side'), box = await grip.boundingBox();
  await page.mouse.move(box.x + 6, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 106, box.y + 210, { steps: 4 }); await page.mouse.up();
  const w1 = (await w())[0];
  check('0.39.0 dragged, the panel is as wide as it was let go', Math.abs(w0 - 100 - w1) <= 8, [w0, w1]);
  await el(page, (b) => { b._closeDrawer(); return b._openDebug(); });
  check('0.39.0 ... and is again the next time, a box\'s panel keeping its own', (await w())[0] === w1 && await el(page, (b) => Object.keys(b._data.ui.pw).join() === 'wide'), await w());
  await grip.click();
  const full = await w();
  await grip.click();
  check('0.39.0 clicked: the whole width, and back', full[0] === W && full[2] === 'true' && (await w())[0] === w1, [full, await w()]);
  await grip.focus(); await page.keyboard.press('ArrowLeft');
  check('0.39.0 the arrow keys size it too', (await w())[0] === w1 + 32, await w());
  const at = await grip.boundingBox();
  await page.mouse.move(at.x + 6, at.y + 200); await page.mouse.down(); await page.mouse.move(at.x + 6 - (w0 - w1 - 32) + 5, at.y + 200, { steps: 4 }); await page.mouse.up();
  check('0.39.0 let go near the size it comes with: that one, which goes with the window again', (await w())[0] === w0 && !(await el(page, (b) => b._data.ui.pw.wide)), await w());
  const add = () => el(page, (b) => getComputedStyle(b._$.tools.querySelector('.addbtn')).backgroundColor);
  const beside = await add(); await el(page, (b) => b._closeDrawer());
  check('0.39.0 with a panel open Add isn\'t the filled button: one at a time', beside !== await add(), beside);
  done();
});

test('0.39.0 The column keeps to the functions: the tools fold away; compact rows; a phone\'s bar', async ({ browser }) => {
  const { page } = await imported(browser); await openFn(page, /garage/i);
  const nav = () => el(page, (b) => [...b._$.list.querySelectorAll('.lnav .lbtn')].map((x) => x.dataset.act));
  check('0.39.0 in sight: Home, Map, Sort into functions, Home health, and Tools', (await nav()).join() === 'go-home,fm-open,import,hh-open,nav-more', await nav());
  await fbq(page, '[data-act="nav-more"]').click();
  check('0.39.0 Tools opens the rest in place, and stays as it was left', (await nav()).join() === 'go-home,fm-open,import,hh-open,nav-more,lm-open,snap-open,rep-open,tw-open,bp-open' && await el(page, (b) => b._data.ui.navMore === true), await nav());
  await fbq(page, '[data-act="lm-open"]').click(); await fbq(page, '[data-act="nav-more"]').click();
  check('0.39.0 folded on one of them, that one keeps its button', (await nav()).join() === 'go-home,fm-open,import,hh-open,nav-more,lm-open', await nav());
  const h = () => el(page, (b) => b._$.list.querySelector('.lnav .lbtn').offsetHeight), tall = await h(), world = () => el(page, (b) => [...b._els.values()].map((n) => n.offsetHeight).join());
  await openFn(page, /garage/i); const boxes = await world();
  await page.keyboard.press('/'); await page.keyboard.type('compact'); await page.keyboard.press('Enter');
  check('0.39.0 compact rows: less space in the lists, and the boxes as they were', await h() < tall && await world() === boxes && await el(page, (b) => b._data.ui.tight === true), [tall, await h()]);
  const fm = await el(page, (b, l) => { b._fnMenu(b._$.list.querySelector('.fnmore'), l); const x = b._menuEl.querySelector('[data-act="fnm-map"]'); x.click(); return b._page; }, await el(page, (b) => b._data.ui.current));
  check('0.39.0 a function\'s menu shows it on the map', fm && fm.page === 'map' && fm.parts.length === 1, fm);
  done();
});

test('0.39.0 On a phone: a search button at the top, and no Now in the bar', async ({ browser }) => {
  const { page } = await imported(browser, { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }); await openFn(page, /garage/i);
  const bar = await el(page, (b) => [...b._$.tools.querySelectorAll('button')].filter((x) => x.offsetParent).map((x) => x.textContent.trim()));
  check('0.39.0 the bar has what does something: Now is a panel closed', !bar.includes('Now') && bar.includes('History') && bar.length <= 7, bar);
  await fbq(page, '.palb').click(); await fbq(page, '.palin').fill('morning');
  const g = await el(page, (b) => { const r = b._$.modal.querySelector('.pal').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.top)]; });
  check('0.39.0 finding takes the whole screen', g[0] === 412, g);
  await fbq(page, '.palrow').first().click();
  await until(() => el(page, (b) => (b._fnName(b._data.ui.current) === 'Morning' ? true : null)), 6000).catch(() => null);
  check('0.39.0 ... and a tap opens it', await el(page, (b) => b._fnName(b._data.ui.current) === 'Morning' && b._$.modal.hidden));
  done();
});
