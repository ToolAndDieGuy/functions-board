// The Home page: cards, order, areas, what is in no function yet.
const { test } = require('./fixtures');
const { session, ws, fbq, board, until, suite, openFn } = require('./helpers');
const { imported, el, toastSaid, regEntry, api, addPiece, card, said, look } = require('./common');
const { check, done } = suite('board-home');

// 0.36.11: one way to change things (lib/change.js). The arrow editor, the notification builder and deleting a function
// each skipped a step Tune's save has: saving only over what was read, an id nothing has, an undo step for what was done.
test('0.37.0 the board opens on Home: a card per function, each with its tag; addresses, Back and Forward', async ({ browser, fake }) => {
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
  const look = await until(() => el(page, (b) => (b._hhSummary() && b._$.page.querySelector('.hlook .hlw') && b._$.page.querySelector('.hlook').textContent.replace(/\s+/g, ' ')) || null), 15000).catch(() => null);
  check('0.37.0 Home looks at the whole home by itself: its line says what it is of, when it was read, and that the templates wait for the page', !!look && /^Across the home/.test(look) && /read just now, without the templates/.test(look) && /Open Home health/.test(look), look);
  check('0.37.0 ... and that look made no page, kept no look of the page\'s own, and read no template (not counted, not asked)', (await el(page, (b) => !b._hh && b._hhSummary().full === false && b._hhSummary().n.tpl === null)) && !fake.calls.some((c) => c.type === 'functions_board/template_parse'), fake.calls.filter((c) => /template/.test(c.type || '')).length);
  // a paused function wears its tag, where the order it is in has it (0.38.0: nothing pressing goes ahead of the rest)
  const last = home.cards[home.cards.length - 1];
  await el(page, (b, name) => { const lid = b._data.functions.find((l) => b._labelMap.get(l).name === name); const auto = b._ents.find((e) => (e.labels || []).includes(lid) && e.entity_id.startsWith('automation.')).entity_id, isOn = b._isOn.bind(b), onOff = b._onOff.bind(b); b._isOn = (id) => id !== auto && isOn(id); b._onOff = (id) => (id === auto ? false : onOff(id)); b._pauses = { [lid]: { paused: true, holds: ['@person'], held_by: [], waiting: [auto], pending: [], members: [] } }; b._renderList(); }, last);
  const first = await el(page, (b) => { const c = [...b._$.page.querySelectorAll('.hcard')].pop(); return { name: c.querySelector('.hcn').textContent, tag: (c.querySelector('.fbtag') || {}).textContent }; });
  check('0.37.0 a paused function\'s card (the board\'s Pause turned its automation off, and it still is) is tagged Paused, and keeps its place', first.name === last && first.tag === 'Paused', { first, last });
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
  check('0.39.0b10 ... in one line of parts, with no full stop inside it', /, in Garage · with 1 helper/.test(row('automation.fb37_follows_the_garage').text), row('automation.fb37_follows_the_garage').text);
  check('0.37.0 one wired to no function is offered none: only Add to…', /Not wired to a piece of any function/.test(row('automation.fb37_on_its_own').text) && row('automation.fb37_on_its_own').acts.join() === 'home-add', row('automation.fb37_on_its_own'));
  check('0.37.0 a name like a function\'s suggests nothing', /Not wired/.test(row('automation.garage_fb37_only_the_name').text) && row('automation.garage_fb37_only_the_name').acts.join() === 'home-add', row('automation.garage_fb37_only_the_name'));
  // Add to <the function>: its label on it and on the helper only it uses, one Undo step
  const steps0 = await el(page, (b) => b._undoStack.length);
  await fbq(page, '.hloose .fbrow[data-key="automation.fb37_follows_the_garage"] [data-act="home-add-to"]').click();
  const said = await toastSaid(page, /Added FB37 follows the garage to Garage/);
  const lab = async (k) => ((await regEntry(page, k)) || {}).labels || [];
  check('0.37.0 Add to Garage puts the function\'s label on it and on the helper only it uses, and says so with Undo',
    (await lab('automation.fb37_follows_the_garage')).includes(garage) && (await lab('input_boolean.fb37_quiet_mode')).includes(garage) && /with 1 helper/.test(said || '') && /Undo/.test(said || ''), { said });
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
  check('0.37.0 its groups are under headings: the functions you have apart from the new groups', mg.heads.includes('fns') && mg.heads.join() === ['fns', 'new'].filter((k) => mg.heads.includes(k)).join(), mg.heads);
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
  await page.setViewportSize({ width: 412, height: 600 });
  await el(page, (b) => b._showPage({ page: 'home', parts: [] }));
  const ph = await until(() => el(page, (b) => { const o = b._$.page.querySelector('[data-act="home-loose-open"]'); const pg = b._$.page, last = [...pg.querySelectorAll('.hcard')].pop(); return o ? { cards: pg.querySelectorAll('.hcard').length, more: pg.querySelectorAll('.hsec .hlfoot button, [data-act="home-fns-all"]').length - pg.querySelectorAll('.hloose .hlfoot button').length, rows: pg.querySelectorAll('.hloose .fbrow').length, n: b._data.functions.length, scrolls: pg.scrollHeight > pg.clientHeight + 40, below: last.getBoundingClientRect().top > pg.getBoundingClientRect().bottom } : null; }), 15000).catch(() => null);
  check('0.37.0 on a narrow board Home shows every function\'s card, with no button to ask for the rest: the page scrolls to them; what no function has is one row that opens the list', !!ph && ph.n > 4 && ph.cards === ph.n && ph.more === 0 && ph.scrolls && ph.below && ph.rows === 0, ph);
  await fbq(page, '.page [data-act="home-loose-open"]').click();
  const ph2 = await el(page, (b) => ({ cards: b._$.page.querySelectorAll('.hcard').length, rows: b._$.page.querySelectorAll('.hloose .fbrow').length, over: b._$.page.scrollWidth - b._$.page.clientWidth }));
  check('0.37.0 ... that list opens in place, and the page still fits across', ph2.cards === ph.n && ph2.rows > 0 && ph2.over <= 1, ph2);
  check('0.37.0 nothing unknown asked (not in any function)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 with no functions yet there is no Home: the welcome, as before', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const st = await el(page, (b) => ({ page: !!b._page, hidden: b._$.page.hidden, wel: !!b._$.empty.querySelector('.welcome'), nav: !!b._$.list.querySelector('.lnav [data-act="go-home"]') }));
  check('0.37.0 a board with no functions shows the welcome, not Home, and the column offers no Home', !st.page && st.hidden && st.wel && !st.nav, st);
  // (0.39.0b10) one function as an example, and the ways to start right under it, all of it on a phone's first screen
  await page.setViewportSize({ width: 390, height: 700 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  const w = await el(page, (b) => { const e = b._$.empty, r = (x) => x.getBoundingClientRect(), x = e.querySelector('.wex'), bs = [...e.querySelectorAll('button')]; return { boxes: [...x.querySelectorAll('.wexb')].map((q) => q.textContent).join(' > '), said: x.getAttribute('role') + ': ' + x.getAttribute('aria-label'), btns: bs.map((q) => q.textContent.trim()), under: bs.every((q) => r(q).top >= r(x).bottom), inSight: bs.every((q) => r(q).bottom <= innerHeight && r(q).height >= 40), wide: e.scrollWidth <= e.clientWidth, sort: /shows them before anything is written/.test(e.textContent) }; });
  check('0.39.0b10 the first screen: one function as an example, and Sort into functions and New function under it, in sight on a phone', w.boxes === 'Hall motionstarts it > Hall light on motiondecides > Hall lightis turned on' && /^img: An example/.test(w.said) && w.btns.join() === 'Sort into functions,New function' && w.under && w.inSight && w.wide && w.sort, w);
  check('0.37.0 nothing unknown asked (no functions)', fake.unknown.length === 0, fake.unknown);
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
  const pb = await el(page, (b) => ({ text: b._$.pause.textContent.trim(), paused: b._pauseOf(b._data.ui.current).paused }));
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

// (0.37.1b2) the net waits while the action that holds a change set is still at work (between two of its writes,
// waiting on Home Assistant): it made a step of it and said "stopped part way" while it was still going
// (0.37.1b2) Home's count of a function's problems waits for Home Assistant to finish starting, and counts as soon
// as it has: while it starts, what integrations still being set up have (entities, actions) isn't there yet, and a
// function using them counted errors that were gone when it was opened
test('0.37.1b2 Home counts problems once Home Assistant has finished starting, at once when it has', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const morning = await openFn(page, /morning/i);
  const K = 'automation.fb_late_service';
  await addPiece(page, fake, K, { alias: 'Late service', mode: 'single', triggers: [], conditions: [], actions: [{ action: 'fbnotyet.do_it', data: {} }] }, [morning]);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._store.changed('cfg:'); return b._loadRegistries(); });
  const was = fake.config.state;
  fake.config.state = 'STARTING';
  await fake.push();
  await until(() => el(page, (b) => (b._hass.config.state === 'STARTING') || null), 8000).catch(() => null);
  await el(page, async (b) => { b._probs.clear(); await b._scanProblems(); });
  const starting = await el(page, (b, l) => b._probs.get(l) || null, morning);
  check('0.37.1b2 while Home Assistant starts, no count is made (it counted what wasn\'t set up yet as errors)', starting === null, starting);
  fake.config.state = 'RUNNING';
  await fake.push();
  const running = await until(() => el(page, (b, l) => { const c = b._probs.get(l); return c && c.e ? c : null; }, morning), 10000).catch(() => null);
  check('0.37.1b2 ... and once it has started, counted at once', !!running && running.e >= 1, running);
  fake.config.state = was;
  await ctx.close();
});

// 0.38.0: the functions on Home in the order the person chose. Until then what was broken, unsure or paused came first and
// the rest moved with every run, so no function kept its place.
test('0.38.0 Home\'s order: the menu, an order of their own arranged by hand, up to ten of them', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const lids = fake.store.data.functions.slice(), nameOf = (l) => fake.labels.find((x) => x.label_id === l).name, byName = lids.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  // the one last by name changed last, and the first by name longest ago
  fake.changed = Object.fromEntries(byName.map((l, i) => [l, Date.now() - (byName.length - i) * 864e5]));
  const home = async () => {
    await page.goto('http://fake.ha/functions');
    await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting && b._page && b._$.page.querySelector('.hcard')); }, null, { timeout: 30000 });
  };
  const cards = () => el(page, (b) => [...b._$.page.querySelectorAll('.hcard')].map((c) => c.dataset.fn || c.dataset.key));
  const column = () => el(page, (b) => [...b._$.list.querySelectorAll('.fn[data-fn]')].map((c) => c.dataset.fn));
  const button = () => el(page, (b) => { const x = b._$.page.querySelector('[data-act="home-by"]'); return x ? x.textContent.trim() : null; });
  const menu = async () => { await fbq(page, '.page [data-act="home-by"]').click(); await fbq(page, '.menu').waitFor(); return el(page, (b) => [...b._menuEl.querySelectorAll('.mi')].map((x) => x.textContent.trim() + (x.getAttribute('aria-checked') === 'true' ? ' *' : '') + (x.disabled ? ' -' : ''))); };
  const pick = (v) => fbq(page, `.menu [data-act="home-by-set"][data-v="${v}"]`).click();
  const kept = () => (fake.userData[Object.keys(fake.userData).find((k) => /_home$/.test(k))] || { orders: [] });
  const same = (a, b) => a.join() === b.join();
  await home();
  check('0.38.0 Home starts A to Z, and the column beside it is in the same order', same(await cards(), byName) && same(await column(), byName) && (await button()) === 'Sort: A to Z', [await cards(), await button()]);
  const items = await menu();
  check('0.38.0 the menu: six ways to sort, the one showing checked, and Custom order… under them', items.join('|') === 'A to Z *|Problems, most first|Area|Size, biggest first|Recently ran|Recently changed|Custom order…', items);
  await pick('changed');
  const back = byName.slice().reverse();
  check('0.38.0 Recently changed: the one changed last is first, each card saying when', same(await cards(), back) && (await button()) === 'Sort: Recently changed' && /^Changed 1 d ago/.test(await el(page, (b) => b._$.page.querySelector('.hcf').lastElementChild.textContent)), [await cards(), await el(page, (b) => b._$.page.querySelector('.hcf').textContent)]);
  check('0.38.0 ... and the column follows', same(await column(), back), await column());
  // one changes while the page is open
  fake.changed[byName[0]] = Date.now();
  await el(page, (b, l) => b._onShared({ what: 'changed', label: l, at: Date.now(), client: '' }), byName[0]);
  check('0.38.0 a function changed while Home is open goes to the front by itself', (await cards())[0] === byName[0], await cards());
  await until(() => (kept().sort === 'changed' ? true : null), 5000).catch(() => null);
  await home();
  check('0.38.0 the choice is there the next time the board opens', (await button()) === 'Sort: Recently changed', await button());

  // Custom order…: the menu goes, every function has a handle, and there is a Save
  await menu(); await pick('name');
  await menu(); await fbq(page, '.menu [data-act="home-arr"]').click();
  const arr = () => el(page, (b) => ({ menu: !!b._menuEl, grips: b._$.page.querySelectorAll('.harr .tgrip').length, open: b._$.page.querySelectorAll('.hcard[data-fn]').length, save: !!b._$.page.querySelector('[data-act="home-arr-save"]'), look: !!b._$.page.querySelector('.hlook'), name: (b._$.page.querySelector('.harrname') || {}).value }));
  const a0 = await arr();
  check('0.38.0 Custom order… puts the menu away and a handle on every function, with Save above them', !a0.menu && a0.grips === lids.length && a0.save && !a0.look && a0.name === 'Custom', a0);
  check('0.38.0 ... from the order that was showing, and a click there opens no function', same(await cards(), byName) && a0.open === 0, a0);
  const grip = (l) => fbq(page, `.harr .tgrip[data-fnl="${l}"]`);
  const drag = async (l, over, far) => {
    const g = await grip(l).boundingBox(), o = await fbq(page, `.harr[data-key="${over}"]`).boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
    await page.mouse.move(g.x, g.y + 12, { steps: 2 });
    await page.mouse.move(o.x + (far ? o.width - 8 : 8), o.y + (far ? o.height - 5 : 5), { steps: 4 });
    const marks = () => el(page, (b, k) => { const x = [...b._$.page.querySelectorAll('.harr')].find((y) => y.dataset.key === k); return (x.classList.contains('tdropb') ? 'before' : x.classList.contains('tdropa') ? 'after' : '') + (b._$.page.querySelector('.harr.tdrag') ? '' : ', nothing held'); }, over);
    // (what is held and where it would land are put back at the next frame after the list is drawn again: a late answer can have it drawn
    // between the last move and this look, so the look waits for a mark rather than taking the first thing it reads)
    const mark = (await until(async () => { const m = await marks(); return m === 'before' || m === 'after' ? m : null; }, 1500).catch(() => null)) || (await marks());
    // (drawn again under the pointer, as a late answer has it do)
    await el(page, (b) => b._pageRefresh()); await page.waitForTimeout(80);
    again = await marks();
    await page.mouse.up();
    return mark;
  };
  let again = null;
  const [A, B, C] = byName;
  const mark = await drag(C, A, false);
  check('0.39.0b10 drawn again while it is held, where it would land and what is held are still marked', again === 'before', again);
  check('0.38.0 dragged by its handle, where it would land is marked, and let go it is there', mark === 'before' && same((await cards()).slice(0, 3), [C, A, B]), [mark, await cards()]);
  // carried off and back to its own handle: it goes nowhere, and that isn't a click on the handle either
  const own = await grip(C).boundingBox(), ox = own.x + own.width / 2, oy = own.y + own.height / 2, arranged = await cards();
  await page.mouse.move(ox, oy); await page.mouse.down(); await page.mouse.move(ox - 40, oy, { steps: 3 }); await page.mouse.move(ox, oy, { steps: 3 }); await page.mouse.up();
  check('0.38.0 ... the drag was no click: no menu opened', !(await el(page, (b) => !!b._menuEl)) && same(await cards(), arranged), await cards());
  await grip(B).focus();
  await page.keyboard.press('ArrowUp');
  check('0.38.0 the arrow keys move it too, the focus stays on its handle, and where it is now is said', same((await cards()).slice(0, 3), [C, B, A]) && await el(page, (b, l) => b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.fnl === l && new RegExp(': 2 of ').test(b._$.page.querySelector('.harrbar [role="status"]').textContent), B), await cards());
  await grip(C).click();
  await fbq(page, '.menu [data-act="home-mv-to"][data-v="last"]').click();
  check('0.38.0 a click on the handle offers the same without dragging', (await cards()).pop() === C && !(await el(page, (b) => !!b._menuEl)), await cards());
  // the page is drawn again meanwhile: nothing is lost
  await fbq(page, '.harrname').fill('Weekend');
  await el(page, (b) => { b.shadowRoot.activeElement.blur(); b._renderList(); });
  check('0.38.0 what is arranged and its name stay when the page is drawn again', (await arr()).name === 'Weekend' && (await cards()).pop() === C);
  const mine = await cards();
  await fbq(page, '[data-act="home-arr-save"]').click();
  await until(async () => ((await button()) || null), 5000).catch(() => null);
  check('0.38.0 Save: the handles go, and the menu reads the order\'s name', (await button()) === 'Sort: Weekend' && same(await cards(), mine) && same(await column(), mine) && (await arr()).grips === 0, [await button(), await cards()]);
  await home();
  check('0.38.0 ... and it is there the next time the board opens', (await button()) === 'Sort: Weekend' && same(await cards(), mine), [await button(), await cards()]);
  // a second, given no other name, and one left with Cancel
  const m2 = await menu();
  check('0.38.0 the menu has the saved order checked, with Change and Delete for it', m2.slice(6).join('|') === 'Weekend *|Change “Weekend”…|Delete “Weekend”|New custom order…', m2);
  await fbq(page, '.menu [data-act="home-arr"]:not([data-v])').click();
  await fbq(page, '[data-act="home-arr-save"]').click();
  await until(async () => ((await button()) || null), 5000).catch(() => null);
  check('0.38.0 one given no other name reads Custom', (await button()) === 'Sort: Custom' && kept().orders.length === 2, [await button(), kept()]);
  await menu(); await fbq(page, `.menu [data-act="home-arr"][data-v]`).click();
  await drag(A, C, true);
  await fbq(page, '[data-act="home-arr-x"]').click();
  check('0.38.0 Cancel leaves the order as it was', (await button()) === 'Sort: Custom' && same(await cards(), mine) && kept().orders.length === 2, await cards());
  await menu(); await fbq(page, '.menu [data-act="home-arr"][data-v]').click();
  await grip(C).focus(); await page.keyboard.press('Home');
  await fbq(page, '[data-act="home-arr-save"]').click();
  await until(async () => ((await button()) || null), 5000).catch(() => null);
  check('0.38.0 Change writes over that order and no other', (await cards())[0] === C && kept().orders.length === 2 && kept().orders[0].order.join() === mine.join(), kept());
  // deleted, and brought back by the message's Undo
  await menu(); await fbq(page, '.menu [data-act="home-arr-del"]').click();
  await until(async () => ((await button()) === 'Sort: A to Z' || null), 5000).catch(() => null);
  const gone = kept().orders.length;
  await fbq(page, '.toast button', { hasText: 'Undo' }).click();
  await until(async () => ((await button()) === 'Sort: Custom' || null), 5000).catch(() => null);
  check('0.38.0 an order deleted leaves A to Z, and Undo brings it back', gone === 1 && (await button()) === 'Sort: Custom' && kept().orders.length === 2 && (await cards())[0] === C, [gone, await button(), kept()]);
  // ten, some made on another device since this page was opened
  await menu(); await fbq(page, '.menu [data-act="home-arr"]:not([data-v])').click();
  const key = Object.keys(fake.userData).find((k) => /_home$/.test(k));
  while (fake.userData[key].orders.length < 10) fake.userData[key].orders.push({ id: 'ox' + fake.userData[key].orders.length, name: 'Other ' + fake.userData[key].orders.length, order: [] });
  await fbq(page, '[data-act="home-arr-save"]').click();
  const said = await toastSaid(page, /10 custom orders are saved/).catch(() => null);
  check('0.38.0 an eleventh isn\'t saved, says why, and what was arranged is still there', !!said && kept().orders.length === 10 && (await arr()).save, [said, kept().orders.length]);
  await fbq(page, '[data-act="home-arr-x"]').click();
  await home();
  const full = await menu();
  check('0.38.0 with ten saved, all are in the menu and no new one is offered', full.filter((x) => /^Other/.test(x)).length === 8 && / -$/.test(full[full.length - 1]) && /10 custom orders/.test(full[full.length - 1]), full);
  await page.keyboard.press('Escape');
  // a function made since is after the ones arranged
  fake.labels.push({ label_id: 'aaa_new', name: 'Aaa new', icon: null, color: null, description: null, created_at: 1, modified_at: 1 });
  fake.store.data.functions.push('aaa_new');
  await home();
  check('0.38.0 a function made since an order was arranged is at its end', (await button()) === 'Sort: Custom' && (await cards()).pop() === 'aaa_new', await cards());
});

test('0.38.0 Home\'s order on a phone: arranged by touch, the page scrolling under it', async ({ browser, fake }) => {
  const { page } = await imported(browser, { mobile: true });
  for (let i = 0; i < 24; i++) { fake.labels.push({ label_id: 'f' + i, name: 'F ' + i, icon: null, color: null, description: null, created_at: 1, modified_at: 1 }); fake.store.data.functions.push('f' + i); }
  await page.goto('http://fake.ha/functions');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting && b._page && b._$.page.querySelector('.hcard')); }, null, { timeout: 30000 });
  await fbq(page, '.page [data-act="home-by"]').click();
  await fbq(page, '.menu [data-act="home-arr"]').click();
  const g = await fbq(page, '.harr .tgrip[data-fnl="f0"]').boundingBox(), low = await el(page, (b) => { const r = b._$.page.getBoundingClientRect(); return r.bottom - 10; });
  await page.mouse.move(g.x + 5, g.y + 5); await page.mouse.down(); await page.mouse.move(g.x, low, { steps: 3 });
  const moved = await until(() => el(page, (b) => (b._$.page.scrollTop > 300 ? b._$.page.scrollTop : null)), 6000).catch(() => 0);
  const bar = await el(page, (b) => { const p = b._$.page.getBoundingClientRect(), r = b._$.page.querySelector('[data-act="home-arr-save"]').getBoundingClientRect(); return r.top >= p.top && r.bottom <= p.bottom; });
  check('0.38.0 held near the bottom the page scrolls, and Save stays in sight', moved > 300 && bar, { moved, bar });
  await page.mouse.up();
  const at = await el(page, (b) => [...b._$.page.querySelectorAll('.harr')].findIndex((x) => x.dataset.key === 'f0'));
  check('0.38.0 ... and it lands where it was let go', at > 8, at);
  check('0.38.0 ... nothing goes past the page\'s side', await el(page, (b) => b._$.page.scrollWidth <= b._$.page.clientWidth + 1));
});

test('0.38.0 a function\'s areas: given in Edit, sorted by on Home, and nothing of Home Assistant\'s changed', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const lids = fake.store.data.functions.slice(), lid = lids[1], areas = await el(page, (b) => [...b._areaMap.values()].map((a) => [a.area_id, a.name]).sort((x, y) => x[1].localeCompare(y[1])));
  const [[one, oneName], [two, twoName]] = areas;
  await page.goto('http://fake.ha/functions');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting && b._page && b._$.page.querySelector('.hcard')); }, null, { timeout: 30000 });
  await fbq(page, '.page [data-act="home-by"]').click(); await fbq(page, '.menu [data-v="area"]').click();
  const groups = () => el(page, (b) => [...b._$.page.querySelectorAll('.hgrp')].map((g) => g.querySelector('h3').textContent + ':' + g.nextElementSibling.querySelectorAll('.hcard').length + (g.querySelector('.muted') ? ' how' : '')));
  check('0.38.0 by area with none given: one group, saying how to give a function its areas', (await groups()).join() === 'No area:' + lids.length + ' how', await groups());
  // Edit, from the function's menu
  await el(page, (b, l) => b._$.list.querySelector(`.fnmore[data-label="${l}"]`).click(), lid);
  await fbq(page, '.menu [data-act="fnm-edit"]').click();
  await fbq(page, '.modal select[name="areas"]').selectOption([one, two]);
  const before = fake.calls.length;
  await fbq(page, '.modal [data-act="modal-save"]').click();
  await until(async () => ((await groups()).length === 2 || null), 5000).catch(() => null);
  const g1 = await groups();
  check('0.38.0 given two areas, it is under the first, and the rest under No area', g1.join() === `${oneName}:1,No area:${lids.length - 1} how`, g1);
  check('0.38.0 ... its card names the other', (await el(page, (b, l) => b._$.page.querySelector(`.hcard[data-fn="${l}"] .hcw`).textContent, lid)).startsWith(twoName));
  check('0.38.0 ... and nothing was written to Home Assistant: the label, the device and the areas are as they were', !fake.calls.slice(before).some((c) => /registry\/(update|create)/.test(c.type)), fake.calls.slice(before).map((c) => c.type));
  await until(() => ((fake.store.data.layouts[lid] || {}).area_id || null), 5000).catch(() => null);
  check('0.38.0 they are kept with the function\'s layout, for every device', JSON.stringify(fake.store.data.layouts[lid].area_id) === JSON.stringify([one, two]), fake.store.data.layouts[lid]);
  // (Undo goes to the function it is about, as for its name; Home again to see the order)
  const areasNow = () => el(page, (b, l) => b._areasOf(l).join(), lid), backHome = () => fbq(page, '.lnav [data-act="go-home"]').click();
  await el(page, (b) => b._undo());
  await until(async () => ((await areasNow()) === '' || null), 5000).catch(() => null);
  await backHome();
  check('0.38.0 one Undo takes them off again', (await groups()).join() === 'No area:' + lids.length + ' how', await groups());
  await el(page, (b) => b._redo());
  await until(async () => ((await areasNow()) !== '' || null), 5000).catch(() => null);
  await backHome();
  check('0.38.0 ... and Redo gives them back', (await groups()).join() === g1.join(), await groups());
  // an area deleted in Home Assistant: the function is under its other one
  const left = await el(page, (b, [a, l]) => { b._areaMap.delete(a); return b._areasOf(l); }, [one, lid]);
  check('0.38.0 an area Home Assistant no longer has isn\'t one of its areas', left.join() === two, left);
  await el(page, (b) => b._renderList());
  check('0.38.0 an area Home Assistant no longer has isn\'t shown', (await groups())[0] === `${twoName}:1`, await groups());
});

test.afterAll(() => done());

// 0.39.0: what each function's automations did in the past two weeks, from the rows the integration keeps a day (days.py)
test('0.39.0 Home: a function\'s card shows what it did in two weeks, in bars and in words, and Home health says it for the whole home', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const today = fake.day(), day = (n) => fake.day(n);
  // the garage ran more this week than last, with one run failed and a condition stopping it; the furnace filter ran once
  fake.activity = { today, days: {
    'automation.garage_start_open_timer': Object.fromEntries([[day(0), [6, 1, 12, 0, 0]], [day(1), [5, 0, 9, 0, 0]], [day(2), [4, 0, 8, 0, 0]], [day(9), [1, 0, 2, 0, 0]], [day(12), [1, 0, 2, 0, 0]], [day(40), [9, 0, 2, 0, 0]]]),
    'automation.garage_left_open': { [day(1)]: [1, 0, 3, 4, 1] },
    'automation.furnace_filter_due_alert': { [day(3)]: [1, 0, 1, 0, 0], [day(30)]: [1, 0, 1, 0, 0] },
  } };
  // (the morning's ran, before those days)
  const am = await el(page, (b) => { const l = b._data.functions.find((x) => /morning/i.test(b._fnName(x))); return b._ents.filter((e) => (e.labels || []).includes(l) && /^automation\./.test(e.entity_id)).map((e) => e.entity_id); });
  const ranAt = (t) => Promise.all(am.map((k) => fake.setState(k, 'on', Object.assign({}, fake.states.get(k).attributes, { last_triggered: t }))));
  await ranAt(new Date(Date.now() - 30 * 864e5).toISOString());
  await page.goto('http://fake.ha/functions');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  const sp = await until(() => el(page, (b, l) => { const c = b._$.page.querySelector(`.hcard[data-fn="${l}"] .actsp`); return c && c.getAttribute('aria-label') ? { words: c.getAttribute('aria-label'), bars: c.querySelectorAll('rect.ab').length, failed: c.querySelectorAll('rect.af').length, none: c.querySelectorAll('rect.a0').length, up: !!c.closest('.hcard').querySelector('.hfig[data-k=runs] .at-up') } : null; }, garage), 15000).catch(() => null);
  check('0.39.0 a card says how often its function ran in two weeks, how many runs failed, and that a condition stopped it', !!sp && sp.words === 'Ran 18 times in the past 14 days. 1 run failed. A condition stopped it 4 times, likely more.', sp);
  check('0.39.0 ... as a bar a day: a day with runs is a bar, the failed part marked in it, a day with none a baseline; and more lately is said', !!sp && sp.bars === 5 && sp.failed === 1 && sp.none === 9 && sp.up === true, sp);
  const others = await el(page, (b) => [...b._$.page.querySelectorAll('.hcard')].map((c) => [c.querySelector('.hcn').textContent, c.querySelector('.actsp') ? c.querySelector('.actsp').getAttribute('aria-label') : (c.querySelector('.hstn') || { textContent: '' }).textContent]));
  check('0.39.0 ... one that ran once says so; so does one that didn\'t run on any of those days', others.some(([n, w]) => /furnace/i.test(n) && w === 'Ran once in the past 14 days.') && others.some(([n, w]) => /morning/i.test(n) && w === 'No runs recorded in the past 14 days'), others);
  // (0.39.0b7) a card has them as figures too, under a chart as wide as the card
  const figs = () => el(page, (b) => Object.fromEntries([...b._$.page.querySelectorAll('.hcard')].map((c) => { const w = c.getBoundingClientRect().width, s = c.querySelector('.actsp svg'); return [c.querySelector('.hcn').textContent, { figs: [...c.querySelectorAll('.hfig')].map((f) => f.dataset.k + ' ' + f.querySelector('b').textContent + (f.classList.contains('bad') ? ' bad' : '')).join(), when: [...c.querySelectorAll('.hstw span')].map((x) => x.textContent).join(' | '), wide: !!s && s.getBoundingClientRect().width > w * 0.8, foot: c.querySelector('.hcf').textContent, quiet: (c.querySelector('.hstn') || { textContent: '' }).textContent, said: (c.querySelector('.hstat .srt') || { textContent: '' }).textContent, hid: [...c.querySelectorAll('.hfigs,.hstw')].every((x) => x.getAttribute('aria-hidden') === 'true') }]; })));
  const f1 = await figs();
  // (0.39.0b8: one of its runs failed, and it has run since: a number like the others; and no figure for checks it hasn't)
  check('0.39.0b7 a card has its two weeks across it and its figures: runs, failed, stopped by a condition', !!f1.Garage && f1.Garage.figs === 'runs 18,failed 1,stopped 4+' && f1.Garage.when === 'Runs a day | Past 14 days' && f1.Garage.wide, f1);
  check('0.39.0b7 ... one that didn\'t run says so in a line: no empty chart, and no figures of none', !!f1.Morning && f1.Morning.figs === '' && f1.Morning.quiet === 'No runs recorded in the past 14 days' && /^Ran /.test(f1.Morning.foot), f1.Morning);
  await ranAt(null);
  const f0 = await until(async () => { await el(page, (b) => b._pageRefresh()); const v = await figs(); return /No runs yet/.test(v.Morning.foot) ? v : null; }, 5000).catch(() => null) || await figs();
  check('0.39.0b10 ... and one that never ran says that, once', /No runs yet/.test(f0.Morning.foot) && f0.Morning.quiet === '', f0.Morning);
  check('0.39.0b7 ... a screen reader hears the chart\'s sentence, not loose numbers; (0.39.0b8) nobody is told a function has no saved checks', !!f1.Garage && f1.Garage.hid && f1.Garage.said === '' && Object.values(f1).every((x) => !/check/i.test(x.foot + x.said)), f1);
  await el(page, async (b, l) => { await fbSeed(b, l, [{ id: 'c1', name: 'c', at: 1, items: [], start: {}, steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'notran', id: 'automation.garage_left_open' }] }]); b._pageRefresh(); }, garage);
  const f2 = await until(async () => { const v = await figs(); return /checks/.test(v.Garage.figs) ? v : null; }, 5000).catch(() => null) || await figs();
  check('0.39.0b8 ... one that has a saved check has it as a figure, said beside the chart\'s sentence, and only that one', /,checks 1$/.test(f2.Garage.figs) && f2.Garage.said === '1 saved check' && !/check/i.test(f2.Garage.foot) && !/checks/.test(f2.Morning.figs), f2);
  await fbq(page, '.hvsw [data-v="rows"]').click();
  const r1 = await until(async () => { const v = await el(page, (b) => (b._$.page.querySelector('.hrows') ? { figs: b._$.page.querySelectorAll('.hfig').length, bars: b._$.page.querySelectorAll('.hrows .actsp').length, foot: b._$.page.querySelector('.hrows .hcf').textContent } : null)); return v; }, 5000).catch(() => null);
  check('0.39.0b7 ... a row stays short: its small bars and its checks in words, no figures', !!r1 && r1.figs === 0 && r1.bars === 2 && !/No checks/.test(r1.foot), r1);
  await fbq(page, '.hvsw [data-v="cards"]').click();
  // counting only since yesterday: the figures say of how many days they are, and the days before are left empty
  await el(page, (b, [d0, d1]) => { b._act = Object.assign({}, b._act, { days: { 'automation.garage_start_open_timer': { [d0]: [2, 0, 1, 0, 0], [d1]: [1, 0, 1, 0, 0] } }, counted: 2 }); b._pageRefresh(); }, [day(0), day(1)]);
  const y = await until(async () => { const v = (await figs()).Garage; return v && /Past 2 days/.test(v.when) ? v : null; }, 5000).catch(() => null);
  const ys = await el(page, (b, l) => { const c = b._$.page.querySelector(`.hcard[data-fn="${l}"] .actsp`); return c ? { rects: c.querySelectorAll('rect').length, words: c.getAttribute('aria-label') } : null; }, garage);
  check('0.39.0b7 ... counted for two days, it says so, and shows nothing for the days before', !!y && /^runs 3,/.test(y.figs) && !!ys && ys.rects === 2 && ys.words === 'Ran 3 times in the past 2 days.', { y, ys });
  await el(page, (b) => { b._act = Object.assign({}, b._act, { days: null }); b._pageRefresh(); });
  const old = await until(async () => { const v = (await figs()).Garage; return v && !v.figs ? v : null; }, 5000).catch(() => null);
  check('0.39.0b7 ... where nothing keeps them, a card has no figures and says its checks in words', !!old && /1 saved check/.test(old.foot), old);
  // (one whose automation has run, by what Home Assistant says of it: no place is kept for bars that won't come)
  await fake.setState('automation.garage_start_open_timer', 'on', Object.assign({}, fake.states.get('automation.garage_start_open_timer').attributes, { last_triggered: new Date(Date.now() - 36e5).toISOString() }));
  const ran = await until(() => el(page, (b, l) => { const c = b._$.page.querySelector(`.hcard[data-fn="${l}"]`); return c && /Ran /.test(c.textContent) ? { room: !!c.querySelector('.hstat') } : null; }, garage), 8000).catch(() => null);
  check('0.39.0b10 ... nor a place kept for bars that won\'t come', !!ran && !ran.room, ran);
  // the whole home, in Home health's Runs
  await el(page, (b) => { b._act = null; });
  await el(page, (b) => b._hhOpen('runs'));
  const hh = await until(() => el(page, (b) => { const x = b._$.page.querySelector('.hhdlg .hhact'); return x ? x.textContent.replace(/\s+/g, ' ').trim() : null; }), 20000).catch(() => null);
  check('0.39.0 Home health\'s Runs says it for every automation together, and in which functions runs failed', hh === 'Ran 19 times in the past 14 days. 1 run failed. A condition stopped it 4 times, likely more. Failed in: Garage (1).', hh);
  check('0.39.0 Home\'s trend: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b6 Home starts with what there is to see: counts that are also filters, and under each card the three places people
// go from it
test('0.39.0 Home: counts that filter the cards, and a card\'s links to its Edit, Checks and History', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  const CK = { id: 'c1', name: 'Opening starts the timer', at: 1, items: [], start: {}, steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'notran', id: 'automation.garage_left_open' }] };
  await el(page, async (b, [l, c]) => { await fbSeed(b, l, [c]); b._pauses = Object.assign({}, b._pauses, { [l]: { paused: true, holds: ['user'], held_by: [], waiting: [], pending: [], members: [] } }); b._save(); return b._showPage({ page: 'home', parts: [] }); }, [garage, CK]);
  await fbq(page, '.page .home .hmets').waitFor({ timeout: 8000 });
  const mets = () => el(page, (b) => Object.fromEntries([...b._$.page.querySelectorAll('.hmet')].map((x) => [x.dataset.v, { says: x.querySelector('span').textContent, n: +x.querySelector('strong').textContent, on: x.getAttribute('aria-pressed') === 'true' }])));
  const cards = () => el(page, (b) => [...b._$.page.querySelectorAll('.hcards .hcard')].map((x) => x.querySelector('.hcn').textContent));
  const m0 = await mets(), all = await cards(), total = await el(page, (b) => b._data.functions.length);
  check('0.39.0b6 Home has a title and three counts: all, with problems, paused (0.39.0b8: none of what has no saved checks); All is on', (await fbq(page, '.home .hmt').innerText()) === 'Your functions' && Object.keys(m0).join() === 'all,review,paused' && m0.all.on && m0.all.n === total && m0.all.says === 'All' && m0.paused.n === 1 && all.length === total, { m0, all });
  await fbq(page, '.hmet[data-v="paused"]').click();
  const m1 = await mets(), some = await cards();
  check('0.39.0b6 a count pressed shows just those functions, and says how many of how many', m1.paused.on && !m1.all.on && JSON.stringify(some) === JSON.stringify(['Garage']) && (await fbq(page, '.home .hfn').innerText()) === `1 of ${total}`, { m1, some, all });
  check('0.39.0b6 ... with the focus still on it, and the counts as they were', (await el(page, (b) => { const a = b.shadowRoot.activeElement; return a && a.dataset.v; })) === 'paused' && m1.all.n === m0.all.n && m1.paused.n === 1);
  await el(page, (b, l) => { const p = Object.assign({}, b._pauses); delete p[l]; b._pauses = p; b._renderHome(); }, garage);
  const none = await el(page, (b) => { const x = b._$.page.querySelector('.hnone'); return x ? { says: x.textContent.replace(/\s+/g, ' ').trim(), cards: b._$.page.querySelectorAll('.hcards .hcard').length } : null; });
  check('0.39.0b6 a count that has come down to none says so, with the way back to all', !!none && none.cards === 0 && /None of your functions is in this count now\. Show all/.test(none.says), none);
  await fbq(page, '.hnone [data-act="home-flt"]').click();
  check('0.39.0b6 Show all: every function again', (await cards()).length === total && (await mets()).all.on);
  // ---- a card's links
  const links = await el(page, (b, l) => [...b._$.page.querySelectorAll(`.hlinks [data-label="${l}"]`)].map((x) => [x.dataset.panel, x.textContent.trim(), x.getAttribute('aria-label')]), garage);
  check('0.39.0b6 each card has three ways in, named for the function to a screen reader', JSON.stringify(links) === JSON.stringify([['edit', 'Edit', 'Edit: Garage'], ['checks', 'Checks', 'Checks: Garage'], ['history', 'History', 'History: Garage']]), links);
  const at = () => el(page, (b) => ({ fn: b._model && b._fnName(b._model.label), page: !!b._page, mode: b._dw.state ? b._dw.state.mode : null, fnp: !!(b._dw.state && b._dw.state.fn), tab: (b._$.drawer.querySelector('.itabs [role="tab"][aria-selected="true"]') || { dataset: {} }).dataset.v || null }));
  const go = async (v) => { await el(page, (b) => { b._closeDrawer(); return b._showPage({ page: 'home', parts: [] }); }); await fbq(page, `.hlinks [data-label="${garage}"][data-panel="${v}"]`).click(); return (await until(async () => { const a = await at(); return a.fn === 'Garage' && !a.page && a.mode ? a : null; }, 4000).catch(() => null)) || at(); };
  const e = await go('edit');
  check('0.39.0b6 Edit: the function opens with its own Edit', e.fn === 'Garage' && !e.page && e.mode === 'tune' && e.fnp, e);
  const c = await go('checks');
  check('0.39.0b6 Checks: with its saved checks', c.fn === 'Garage' && !c.page && c.tab === 'checks' && (await fbq(page, '.drawer .fchk .ckr').count()) === 1, c);
  const h = await go('history');
  check('0.39.0b6 History: with what ran and what changed', h.fn === 'Garage' && !h.page && h.mode === 'debug', h);
  done();
});

// 0.39.0b6 the functions as rows, one to a line: the same cards laid out again, the person's own choice for this width
test('0.39.0 Home as rows: one function to a line with its three ways in, kept for this width of screen', async ({ browser }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  await el(page, (b) => b._showPage({ page: 'home', parts: [] }));
  await fbq(page, '.page .home .hvsw').waitFor({ timeout: 8000 });
  const see = () => el(page, (b) => { const pg = b._$.page, sw = [...pg.querySelectorAll('.hvsw [role=radio]')], ws = [...pg.querySelectorAll('.hsec .hcardw')].map((x) => { const r = x.getBoundingClientRect(), l = [...x.querySelectorAll('.hlinks button')]; return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), name: x.querySelector('.hcn').textContent, links: l.map((q) => q.getAttribute('aria-label')), wide: l.every((q) => q.getBoundingClientRect().width >= 28), said: l.map((q) => q.querySelector('span').getBoundingClientRect().width > 2) }; }); return { sw: sw.map((x) => [x.dataset.v, x.getAttribute('aria-checked')]), group: (pg.querySelector('.hvsw') || { getAttribute: () => '' }).getAttribute('aria-label'), ws, list: Math.round((pg.querySelector('.hsec .hcards') || pg).getBoundingClientRect().width), rows: !!pg.querySelector('.hcards.hrows'), focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.v, kept: (b._data.ui.homeView || {}) }; });
  const c0 = await see();
  check('0.39.0b6 Home has a switch, Cards or Rows, and starts as cards: several to a line', JSON.stringify(c0.sw) === '[["cards","true"],["rows","false"]]' && /Show the functions as/.test(c0.group) && !c0.rows && c0.ws.length > 2 && c0.ws[1].y === c0.ws[0].y && c0.ws[1].x > c0.ws[0].x, c0);
  await fbq(page, '.hvsw [data-v="rows"]').click();
  const r1 = await until(async () => { const v = await see(); return v.rows ? v : null; }, 5000).catch(() => null) || await see();
  const oneToALine = (v) => v.ws.length === c0.ws.length && v.ws.every((w, i) => w.x === v.ws[0].x && w.w >= v.list - 2 && (!i || w.y > v.ws[i - 1].y));
  check('0.39.0b6 as rows, every function has a line of its own the width of the list, in the same order, each shorter than its card was', r1.rows && oneToALine(r1) && r1.ws.map((w) => w.name).join() === c0.ws.map((w) => w.name).join() && r1.ws.every((w, i) => w.h < c0.ws[i].h), r1);
  check('0.39.0b6 ... with its three ways in at the end as icons, each still named for screen readers and pointers', r1.ws.every((w) => w.links.length === 3 && w.wide && w.said.every((x) => !x) && /^Edit/.test(w.links[0]) && w.links.every((l) => l.includes(w.name))), r1.ws[0]);
  check('0.39.0b6 ... the switch says Rows and keeps the focus', JSON.stringify(r1.sw) === '[["cards","false"],["rows","true"]]' && r1.focus === 'rows', { sw: r1.sw, focus: r1.focus });
  check('0.39.0b6 the choice is the person\'s own, kept with their view of the board', await until(async () => { const d = await ws(page, { type: 'frontend/get_user_data', key: 'functions_board_ui' }).catch(() => null); const o = d && d.value && d.value.ui && d.value.ui.homeView; return o && o.wide === 'rows' ? true : null; }, 8000).catch(() => false), r1.kept);
  await fbq(page, `.hrows .hlinks button[data-label="${garage}"][data-panel="history"]`).click();
  const went = await until(() => el(page, (b, l) => (b._data.ui.current === l && !b._page && b._dw.is('debug')) || null, garage), 6000).catch(() => null);
  check('0.39.0b6 a row\'s icon opens that function there, as a card\'s link does', !!went, went);
  await el(page, (b) => { b._closeDrawer(); return b._showPage({ page: 'home', parts: [] }); });
  await page.setViewportSize({ width: 412, height: 900 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  const n0 = await until(async () => { const v = await see(); return v.ws.length ? v : null; }, 5000).catch(() => null) || await see();
  check('0.39.0b8 a phone starts with rows, whatever the wide board has, and each opens its function: its name, its tag and one line, with no buttons in it',
    n0.rows && JSON.stringify(n0.sw) === '[["cards","false"],["rows","true"]]' && !n0.kept.narrow && oneToALine(n0) && n0.ws.every((w) => !w.links.length && w.h >= 44 && w.h <= 96), n0);
  // (0.39.0b10) on a narrower one: the way into Home health stays at the end of its line, not on one of its own
  await page.setViewportSize({ width: 360, height: 800 });
  const nr = await el(page, (b) => { const w = b._$.page.querySelector('.hlt').getBoundingClientRect(), g = b._$.page.querySelector('.hlgo').getBoundingClientRect(); return { beside: g.left >= w.right - 1 && g.top < w.bottom && g.bottom > w.top, w: [Math.round(w.left), Math.round(w.right)], g: [Math.round(g.left), Math.round(g.right)] }; });
  check('0.39.0b10 on a phone 360 wide the way into Home health is at the end of its line', nr.beside && nr.g[1] <= 360, nr);
  await page.setViewportSize({ width: 412, height: 900 });
  await fbq(page, '.hvsw [data-v="cards"]').click();
  const n1 = await until(async () => { const v = await see(); return !v.rows ? v : null; }, 5000).catch(() => null) || await see();
  check('0.39.0b8 ... cards are a press away there, taller, with the three ways in; the choice is kept for a phone alone', !n1.rows && n1.ws.every((w, i) => w.h > n0.ws[i].h && w.links.length === 3) && n1.kept.narrow === 'cards' && n1.kept.wide === 'rows', n1);
  done();
});

// 0.39.0b8 one answer to "does it need a look": the count at the head, its filter, the order, the tag and the red of a figure
test('0.39.0 Home: a function whose last run failed needs a look, by every place that says so', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  const today = fake.day(), id = await el(page, (b) => b._hass.states['automation.garage_left_open'].attributes.id);
  const run = (exec, min, error) => ({ domain: 'automation', item_id: id, run_id: 'r' + min, state: 'stopped', script_execution: exec, timestamp: { start: new Date(Date.now() - min * 60000).toISOString(), finish: new Date(Date.now() - min * 60000).toISOString() }, ...(error ? { error } : {}) });
  fake.traces = [run('finished', 90), run('error', 30, 'Door not reachable')];
  fake.activity = { today, days: { 'automation.garage_left_open': { [today]: [2, 1, 3, 0, 0] } } };
  // (an automation written in YAML without an id: no fault, and only a text editor can end it)
  await fake.setState('automation.hy_yaml', 'on', { friendly_name: 'HY from YAML' });
  fake.autoByEntity['automation.hy_yaml'] = { alias: 'HY from YAML', triggers: [], actions: [] };
  await el(page, (b) => { b._store._answers.delete('home'); b._act = null; return b._showPage({ page: 'home', parts: [] }); });
  await el(page, (b) => b._hhPrime());
  const see = () => el(page, (b, l) => { const pg = b._$.page, c = pg.querySelector(`.hcard[data-fn="${l}"]`), f = c && c.querySelector('.hfig[data-k=failed]'); return { n: +(pg.querySelector('.hmet[data-v=review] strong') || { textContent: '-1' }).textContent, tag: c && c.closest('.hcardw').querySelector('.hneed') ? c.closest('.hcardw').querySelector('.hneed').textContent.trim() : '', red: !!f && f.classList.contains('bad'), look: [...pg.querySelectorAll('.hlook .hlk')].map((x) => x.dataset.v + ':' + x.textContent), first: (pg.querySelector('.hcard .hcn') || {}).textContent, cards: pg.querySelectorAll('.hcards .hcard').length, cfg: b._hhSummary() && b._hhSummary().n.cfg }; }, garage);
  const s1 = await until(async () => { const v = await see(); return v.tag && v.red ? v : null; }, 15000).catch(() => null) || await see();
  check('0.39.0b8 its last run failed: the count at the head has it, its card says so, and its Failed figure is red', s1.n === 1 && /^Last run failed/.test(s1.tag) && s1.red, s1);
  check('0.39.0b8 ... an automation in YAML without an id is found, and Home doesn\'t count it as worth a look', s1.cfg >= 1 && !s1.look.some((x) => /^cfg/.test(x)) && s1.look.some((x) => /^runs:/.test(x)), s1);
  await fbq(page, '.hmet[data-v="review"]').click();
  const s2 = await see();
  check('0.39.0b8 ... the count pressed shows it', s2.cards === 1 && s2.first === 'Garage', s2);
  await fbq(page, '.hmet[data-v="all"]').click();
  await el(page, (b) => b._homeSortSet('prob'));
  check('0.39.0b8 ... and the order by problems has it first', (await see()).first === 'Garage', await see());
  // it runs again, well: once Home has looked again, nothing is left of it but the number
  fake.traces.push(run('finished', 1));
  await el(page, (b) => { b._store.answer('home').read = 0; b._renderHome(); });
  const s3 = await until(async () => { const v = await see(); return !v.tag ? v : null; }, 15000).catch(() => null) || await see();
  check('0.39.0b8 ... a good run since, and a look more than ten minutes old is made again: no count, no tag, no red', s3.n === 0 && !s3.tag && !s3.red, s3);
  check('0.39.0b8 a last run that failed: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b9 what Home says is of what there is now, whoever changed it, and of when it was read
test('0.39.0 Home: a check added or changed on another board, a row dismissed there, and the time of the look', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  await fake.setState('input_boolean.hz_a', 'off', { friendly_name: 'HZ by hand' });
  await fake.setState('input_boolean.hz_b', 'off', { friendly_name: 'HZ other' });
  fake.aside = {};
  const door = (id, name, state) => ({ id, name, at: Date.now(), start: { 'sun.sun': { state: 'above_horizon', attributes: {} }, 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state }] });
  await el(page, (b, [l, c]) => fbSeed(b, l, [c]), [garage, door('hz1', 'Door starts the timer', 'active')]);
  await el(page, async (b, l) => { await b._runChecks(l, null, true); b._store._answers.delete('home'); await b._showPage({ page: 'home', parts: [] }); }, garage);
  // (what a card says of its checks: the line of why it needs a look, else the last word at its foot)
  const see = () => el(page, (b, l) => { const pg = b._$.page, c = pg.querySelector(`.hcard[data-fn="${l}"]`); if (!c) return {}; const need = c.closest('.hcardw').querySelector('.hneed'), s = b._hhSummary();
    return { says: need ? need.querySelector('span').textContent : [...c.querySelectorAll('.hcf > span')].pop().textContent, need: !!need, red: !!need && need.classList.contains('t-red'), look: (pg.querySelector('.hlook') || { textContent: '' }).textContent.replace(/\s+/g, ' '),
      orph: (pg.querySelector('.hlk[data-v=orph]') || { textContent: '' }).textContent, at: s && s.at, due: b._hhSumDue() }; }, garage);
  const h1 = await until(async () => { const v = await see(); return v.at && /passed/.test(v.says || '') ? v : null; }, 15000).catch(() => null) || await see();
  check('0.39.0b9 one check, run: it passed', h1.says === '1 check passed' && !h1.need, h1);
  // (A16) another board adds one that fails; this board hasn't run it yet
  await el(page, (b) => { b._fbRun = b._runChecks; b._runChecks = async () => ({ n: 0, done: 0, failed: 0, unsure: 0 }); });
  await fake.boardChange([{ op: 'check', label: garage, id: 'hz2', on: null, to: door('hz2', 'Expects the wrong thing', 'idle') }]);
  const h2 = await until(async () => { const v = await see(); return /not run/.test(v.says || '') ? v : null; }, 8000).catch(() => null) || await see();
  check('0.39.0b9 a second one added on another board isn\'t called passed: it hasn\'t been run', h2.says === '1 of 2 checks passed, 1 to run again' && !h2.red, h2);
  await el(page, (b, l) => { b._runChecks = b._fbRun; return b._runChecks(l, null, true); }, garage);
  const h3 = await until(async () => { const v = await see(); return /failed/.test(v.says || '') ? v : null; }, 8000).catch(() => null) || await see();
  check('0.39.0b9 ... once it is run, wherever that was asked for, its card says it failed', h3.says === '1 of 2 checks failed' && h3.need && h3.red, h3);
  // (A10) dismissed on another board: one less here, of the same look
  const key = require('../lib/board-lib').foundKey('orphans', 'input_boolean.hz_a');
  const say = (off) => fake.ws({ type: 'functions_board/set_aside', key: key.key, ...(off ? { off: true } : { level: 'meant', sig: key.sig }), client: 'other' });
  const reads = () => fake.calls.filter((m) => m.type === 'trace/list').length, r0 = reads(), n0 = +(/^\d+/.exec(h3.orph) || [0])[0];
  await say(false);
  const h4 = await until(async () => { const v = await see(); return +(/^\d+/.exec(v.orph) || [0])[0] === n0 - 1 ? v : null; }, 6000).catch(() => null) || await see();
  check('0.39.0b9 a row dismissed on another board is out of Home\'s number, with nothing read again and the time of the look as it was', n0 >= 2 && +(/^\d+/.exec(h4.orph) || [0])[0] === n0 - 1 && h4.at === h3.at && reads() === r0, { h3, h4, r: [r0, reads()] });
  await say(true);
  const h5 = await until(async () => { const v = await see(); return v.orph === h3.orph ? v : null; }, 6000).catch(() => null) || await see();
  check('0.39.0b9 ... and back in it once it is brought back there', h5.orph === h3.orph, h5);
  // (A17) drawn again, an old look is still old; Home looks again by itself
  const old = await el(page, (b) => { const a = b._store.answer('home'); a.read -= 700000; const at = a.read; b._renderHome(); b._showPage({ page: 'health', parts: [] }); return { at, now: b._store.answer('home').read, due: b._hhSumDue() }; });
  check('0.39.0b9 showing an answer doesn\'t make it newer', old.now === old.at && old.due === 0, old);
  await el(page, (b) => { b._showPage({ page: 'home', parts: [] }); });
  const h6 = await until(async () => { const v = await see(); return v.at > h3.at ? v : null; }, 15000).catch(() => null) || await see();
  check('0.39.0b9 ... and Home reads the home again', h6.at > h3.at && reads() > r0 && h6.due > 0, [h6, r0, reads()]);
  check('0.39.0b9 what Home says is of now: no errors', page.logs.length === 0, page.logs);
  done();
});
