// How versions look: the integration's answers in the board's words (what they do: tests/core).
const { test } = require('./fixtures');
const { ws, fbq, until, suite, openFn } = require('./helpers');
const { answer } = require('./answers');
const { reads } = require('./fake-reads');
const { imported, el, toastSaid, shown, addPiece, verSetup, said } = require('./common');
const { check, done } = suite('board-versions');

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
  const strip = await el(page, (b) => {
    const V = b._ver, was = [V.active, V.diff]; V.active = false; V.diff = { changed: new Set(['a', 'b']), only: new Set(), added: [] }; b._renderVtabs();
    const x = b._$.vtabs.querySelector('.vban'), i = x.querySelector(':scope>ha-icon').getBoundingClientRect(), s = x.querySelector(':scope>span'), r = s.getBoundingClientRect(), t = s.textContent;
    [V.active, V.diff] = was; b._renderVtabs();
    return { t, beside: i.right <= r.left && i.top < r.bottom && i.bottom > r.top };
  });
  check('0.39.0b10 the strip over a saved version: its words are beside its sign, and it counts only what differs', strip.beside && /Changed since: 2\.$/.test(strip.t) && !/Only in|Added/.test(strip.t), strip);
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

// 0.38.1 what may be done on a version's tab is a list of names; those renamed in 0.37 had fallen out of it
test('0.38.1 a version\'s tab: Sandbox, Versions, the list, a panel\'s tabs and Home work on it; History says why not', async ({ browser, fake }) => {
  const { ctx, page, saveVer } = await verSetup(browser, fake);
  await saveVer('Winter');
  const open = async () => {
    if (!(await el(page, (b) => b._lensOf() === 'versions'))) await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
    await fbq(page, '.drawer [data-act="ver-open"]').first().click();
    return until(() => el(page, (b) => (b._ver && b._model && !!b._$.vtabs.querySelector('.vban')) || null), 8000);
  };
  await open();
  const refused = () => el(page, (b) => { const t = b._$.toast, r = !t.hidden && /saved version/.test(t.textContent); t.hidden = true; return r; });
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  check('the Versions button closes its panel', await el(page, (b) => b._lensOf()) === 'now' && !(await refused()));
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  check('History: what the home did is on the Now tab, and it says so', await toastSaid(page, /History shows what your home did/) && await el(page, (b) => b._lensOf()) === 'now');
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  // the list under the version's strip, which is taller beside a panel
  const under = () => el(page, async (b) => { await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); const x = b._$.vtabs, h = b._$.outline.querySelector('.olhead').getBoundingClientRect(); return { strip: x.hidden ? null : Math.round(x.getBoundingClientRect().bottom), list: Math.round(h.top), top: Math.round(b._$.vp.getBoundingClientRect().top) }; });
  const wide = await under();
  await fbq(page, '.outline [data-act="ol-row"][data-key="automation.garage_left_open"]').click();
  await fbq(page, '.drawer .itabs').waitFor({ timeout: 8000 });
  await page.setViewportSize({ width: 1060, height: 900 });
  // (once it has settled: a strip measured while the window's new width is still being taken in was taller than it ends up)
  const beside = await until(async () => { const was = await under(); await page.waitForTimeout(150); const u = await under(); return u.strip > wide.strip && u.strip === was.strip && u.list === was.list ? u : null; }, 6000).catch(() => null) || await under();
  // (after 0.39.0b14: the strip made taller by itself. The narrower window draws the list again now and then, which put it right whatever was asked)
  await el(page, (b) => { b._$.vtabs.style.minHeight = b._$.vtabs.offsetHeight + 60 + 'px'; });
  const tall = await until(async () => { const u = await under(); return u.list >= u.strip ? u : null; }, 2000).catch(() => null) || await under();
  await el(page, (b) => { b._$.vtabs.style.minHeight = ''; });
  check('0.39.0b10 a list starts under a version\'s strip, however tall it is just then', wide.list >= wide.strip && beside.strip > wide.strip && beside.list >= beside.strip && tall.strip >= beside.strip + 50 && tall.list >= tall.strip, { wide, beside, tall });
  await page.setViewportSize({ width: 1400, height: 900 });
  const tabs = await fbq(page, '.drawer .itabs [data-act="insp-tab"]').allTextContents();
  await fbq(page, '.drawer .itabs [data-act="insp-tab"][data-v="uses"]').click();
  const uses = await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'impact') || null), 8000).catch(() => null);
  check('the list and a box\'s panel: a row opens it, its tabs work, and it has no History', !!uses && tabs.length === 3 && !tabs.some((t) => /History/.test(t)) && !(await refused()), { uses, tabs });
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click();
  await el(page, (b) => { b._data.ui.sbxIntro = false; });
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  const sbx = await until(() => el(page, (b) => (b._sbxOn() && !!b._ver && b._$.drawer.querySelector('.dtitle').textContent) || null), 10000).catch(() => null);
  check('the Sandbox button opens the sandbox on the version, as Try in sandbox does', !!sbx && !(await refused()), sbx);

  // a page is about the home as it is: the tab is left for it, and is there to go back to
  await el(page, (b) => { b._data.ui.navMore = true; b._renderList(); });
  const nav = (await fbq(page, '.lnav [data-act]').evaluateAll((l) => l.map((x) => x.dataset.act))).filter((a) => a !== 'nav-more'), bad = [];
  for (const act of [...new Set(nav)]) {
    if (!(await el(page, (b) => !!b._ver))) { if (await el(page, (b) => !!b._page)) await openFn(page, /garage/i); await fbq(page, '.vtabs .vtab [data-act="vtab"]').first().click(); await until(() => el(page, (b) => !!b._ver || null), 8000); }
    await fbq(page, `.lnav [data-act="${act}"]`).first().click();
    const on = await until(() => el(page, (b) => (b._page && !b._ver && !b._$.board.classList.contains('vview')) || null), 5000).catch(() => null);
    if (!on || await refused()) bad.push(act);
  }
  check('Home and every page in the left column open from it', nav.length >= 6 && nav.includes('go-home') && bad.length === 0, { nav, bad });
  // (0.38.1) gone to while the tab is still being read: the page stays
  await openFn(page, /garage/i);
  let go; fake.gates = { 'functions_board/version_plan': new Promise((r) => { go = r; }) };
  await fbq(page, '.vtabs .vtab [data-act="vtab"]').first().click();
  await until(() => el(page, (b) => !!b._ver || null), 8000);
  await fbq(page, '.lnav [data-act="go-home"]').click();
  go(); fake.gates = {};
  await fake.idle(); await page.waitForTimeout(500);
  check('... also while its tab is still being read: the page stays', await el(page, (b) => !!b._page && !b._ver && !b._$.page.hidden));
  await openFn(page, /garage/i);
  const back = await until(() => el(page, (b) => (!b._ver && b._model && b._$.vtabs.querySelectorAll('.vtab').length === 2) || null), 8000).catch(() => null);
  // ... and a function with no such tabs has its list at the top
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="list"]').click();
  await openFn(page, /furnace/i);
  const none = await until(async () => { const u = await under(); return u.strip === null && u.list - u.top < 20 ? u : null; }, 4000).catch(under);
  check('0.39.0b10 another function\'s list doesn\'t keep the room of those tabs', none.strip === null && none.list - none.top < 20, none);
  await fbq(page, '.viewsw [data-act="ol-view"][data-v="board"]').click();
  await openFn(page, /garage/i);
  check('back on the function: what is there now, with the version\'s tab beside it', !!back && !/version=/.test(page.url()), [back, page.url()]);
  check('... with no errors', page.logs.length === 0, page.logs);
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

// ---- 0.38.0: Versions are the integration's. It reads the function, saves it, plans what making a version active
// would do, carries it out and reads it back (reader.py, switching.py, engine.py); the board asks, shows the plan in
// its own words, sends the review's signature and the choices back, and words what comes back. The rules themselves
// (who a saved piece is, what is held, what is parked, what is read back) are held on Home Assistant's own code in
// tests/backend/test_switching.py and test_engine.py. Here: the screens.
test('0.38.0 Make active: the integration\'s plan in the board\'s words', async ({ browser, fake }) => {
  const { ctx, page, LEFT, STOP, saveVer } = await verSetup(browser, fake);
  const v = await saveVer('Winter');
  // (one of everything a plan can hold, on one recorded from the integration)
  const plan = answer('version_plan');
  fake.answers = { 'functions_board/version_plan': Object.assign(plan, { version: { id: v.id, name: 'Winter', at: v.at, fmt: 2, auto: false, n: null, before: null }, added: [], write: [LEFT], values: ['input_number.fb_minutes'], reg: [STOP], unpark: ['script.fb_parked'], value_left: ['input_boolean.fb_flag'], yaml_differs: ['script.fb_yaml'], checks: true,
    names: Object.assign({}, plan.names, { 'input_number.fb_minutes': 'Minutes', 'input_boolean.fb_flag': 'Flag', 'script.fb_yaml': 'YAML script', 'script.fb_parked': 'Parked script' }),
    warn: { nodered: { flows: ['Night flow'], changed: true }, blueprints: [LEFT], brief: ['Patio (automation.patio_2)'] } }) };
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const text = (await fbq(page, '.modal .vrdlg').innerText()).replace(/\s+/g, ' ');
  check('0.38.0 the review lists what the plan says: a config written back, a setting\'s value, a name or labels put back, a piece out of parking, the saved checks',
    /1 gets its saved config or settings back: Garage: left open/.test(text) && /1 setting gets the value the version has: Minutes/.test(text) && /1 gets its name, icon, area or labels back:/.test(text)
    && /1 comes out of parking, back into the function: Parked script/.test(text) && /The saved checks are put back as the version has them\./.test(text), text.slice(0, 900));
  check('0.38.0 ... and what it won\'t do, with why: YAML is never edited, a value something changes now is left, Node-RED flows aren\'t switched (and changed since), a blueprint changed since',
    /Set up in YAML and not as the version has it\. The board never edits YAML, so it stays as it is now: YAML script\./.test(text) && /Its value is left as it is, since an automation, script or flow changes it now[^:]*: Flag\./.test(text)
    && /Part of this function is in Node-RED \(Night flow\)\. A version doesn\'t keep or change flows/.test(text) && /Those flows have changed since this version was saved\./.test(text)
    && /Made from a blueprint that has changed since this version was saved[^:]*: Garage: left open/.test(text), text.slice(0, 1400));
  check('0.38.0rc16 ... and which it has off that may be on for a moment first', /Off in this version, but Home Assistant may have it on for a moment first, as it loads it: Patio \(automation\.patio_2\)\./.test(text), text.slice(0, 1400));
  check('0.38.0 Make active, the plan: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0 Versions: a refusal by the integration is said in the board\'s words and nothing is taken as done; Node-RED said in the drawer; a switch made elsewhere is read again', async ({ browser, fake }) => {
  const { ctx, page, garage, LEFT, edit, fresh, saveVer } = await verSetup(browser, fake);
  // (the integration's refusals, asked for here)
  page.allowFail = [/^functions_board\/version_save$/, /^functions_board\/version_apply$/];
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 10000 });
  // a read that failed: nothing is saved, and the dialog says it would have been a guess
  fake.answers = { 'functions_board/version_save': () => { throw Object.assign(new Error('automation.garage_left_open: its config couldn\'t be read'), { code: 'unreadable' }); } };
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Guess');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  const said = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.aval'); return x && x.textContent ? x.textContent : null; }), 8000).catch(() => null);
  check('0.38.0 a version the integration couldn\'t read whole isn\'t saved: the dialog stays, saying it would be a guess and what couldn\'t be read', !!said && /would be a guess/.test(said) && /its config couldn\'t be read/.test(said) && !(fake.versions[garage] || []).length
    && !(await el(page, (b) => b._$.modal.querySelector('[data-act="ver-save"]').disabled)), said);
  fake.answers = null;
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // the function's setting: what is done with what a version doesn't have when nobody is asked; picked first in the review
  const v = await saveVer('Winter');
  // (a piece the version doesn't have, to be deleted; and the integration has no room left for its copy)
  await addPiece(page, fake, 'automation.fb_added_since', { alias: 'Added since', triggers: [], actions: [] }, [garage]);
  await fresh();
  const plan = answer('version_plan');
  fake.answers = {
    'functions_board/version_plan': Object.assign(plan, { version: { id: v.id, name: 'Winter', at: v.at, fmt: 2, auto: false, n: null, before: null }, write: [], added: ['automation.fb_added_since'], kinds: { 'automation.fb_added_since': 'logic' }, allowed: { 'automation.fb_added_since': ['park', 'leave', 'delete'] } }),
    'functions_board/version_apply': () => { throw Object.assign(new Error('no room'), { code: 'kept_full' }); },
  };
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg select.vextra').waitFor({ timeout: 15000 });
  await fbq(page, '.modal .vrdlg select.vextra[data-k="automation.fb_added_since"]').selectOption('delete');
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  const full = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.vrdlg .aval'); return x && /no room/.test(x.textContent) ? x.textContent : null; }), 15000).catch(() => null);
  check('0.38.0 no room to keep a copy: nothing is deleted, the review says so and stays, with Go to press again', !!full && /park instead/.test(full) && fake.entities.has('automation.fb_added_since')
    && !(await el(page, (b) => b._$.modal.querySelector('[data-act="ver-restore-go"]').disabled)), full);
  fake.answers = null;
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  // Node-RED in the drawer, and an automatic save named in the board's words whatever the integration called it
  fake.answers = { 'functions_board/version_now': async (m) => { const r = await reads(fake, m); r.snapshot.prints = { nodered: 'abc', flows: ['Night flow'] }; return r; } };
  fake.seedVersion(garage, { name: 'named by the integration', auto: true, n: 7, before: 'Summer', snapshot: { members: [], items: {} } });
  await el(page, (b) => b._renderVersions(true));
  const drawer = await until(() => el(page, (b) => { const t = b._$.drawer.querySelector('.vers').innerText; return /Night flow/.test(t) ? t : null; }), 8000).catch(() => null);
  check('0.38.0 the drawer says which Node-RED flows the function leans on (a version doesn\'t keep or change them), and names an automatic save from its number and what it was saved before',
    !!drawer && /Part of this function is in Node-RED \(Night flow\)/.test(drawer) && /Auto-save 7, before "Summer"/.test(drawer) && !/named by the integration/.test(drawer), drawer && drawer.slice(0, 600));
  fake.answers = null;
  // a version made active somewhere else (Home Assistant itself, another board): heard, read again, said
  edit(LEFT, { alias: 'Garage: left open (switched elsewhere)' });
  const mark = fake.calls.length;
  await fake.notifyStore({ what: 'switch', label: garage, version: v.id, ok: true, by: 'automation', client: '' });
  const heard = await toastSaid(page, /made active somewhere else/);
  const reread = fake.calls.slice(mark).filter((c) => c.kind === 'ws').map((c) => c.type);
  check('0.38.0 a switch made elsewhere is heard: the board reads its own data, the registries and the function\'s configs again, and says so', !!heard && reread.includes('functions_board/get') && reread.includes('config/entity_registry/list')
    && reread.includes('automation/config'), { heard, reread: [...new Set(reread)] });
  check('0.38.0 Versions on the engine: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0 Make active: a device the version\'s steps use that is gone is named, with a picker for what replaced it; the one picked is sent', async ({ browser, fake }) => {
  const { ctx, page, garage, LEFT } = await verSetup(browser, fake);
  const now = (await ws(page, { type: 'functions_board/version_now', label: garage })).snapshot;
  const GHOST = 'f'.repeat(32), snap = JSON.parse(JSON.stringify(now));
  snap.items[LEFT].cfg.actions = [].concat(snap.items[LEFT].cfg.actions || [], [{ action: 'switch.turn_on', target: { device_id: GHOST } }]);
  snap.devices = Object.assign({}, snap.devices, { [GHOST]: { name: 'Old garage opener', model: 'GD-1', manufacturer: 'Acme' } });
  const v = fake.seedVersion(garage, { name: 'With an old opener', snapshot: snap });
  const plan = answer('version_plan');
  fake.answers = { 'functions_board/version_plan': Object.assign(plan, { version: { id: v.id, name: 'With an old opener', at: v.at, fmt: 2, auto: false, n: null, before: null }, now: (await fake.ws({ type: 'functions_board/version_now', label: garage })).snapshot, added: [], write: [LEFT], missing: [GHOST] }), 'functions_board/version_apply': answer('version_apply') };
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg .vdevpick').waitFor({ timeout: 15000 });
  const dd = await el(page, (b) => ({ text: b._$.modal.textContent, pickers: b._$.modal.querySelectorAll('.vdevpick ha-selector, .vdevpick select').length }));
  check('0.38.0 a device the version\'s steps use that is gone is named (its name, maker and model as the version kept them), with one picker for what replaced it',
    /Old garage opener/.test(dd.text) && /Acme GD-1/.test(dd.text) && dd.pickers === 1, { pickers: dd.pickers, text: dd.text.slice(0, 300) });
  const real = fake.devices.find((d) => d.name || d.name_by_user);
  await fbq(page, '.modal .vdevpick select').selectOption(real.id);
  const n0 = fake.calls.length;
  await fbq(page, '.modal [data-act="ver-restore-go"]').click();
  await until(() => el(page, (b) => b._$.modal.hidden || null), 20000).catch(() => null);
  const sent = fake.calls.slice(n0).find((c) => c.type === 'functions_board/version_apply');
  check('0.38.0 the device picked is sent with the switch (old device to new)', !!sent && JSON.stringify(sent.msg.devmap) === JSON.stringify({ [GHOST]: real.id }), sent && sent.msg.devmap);
  check('0.38.0 a replaced device: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.38.0rc13 a version saved without its blueprint: the review says it would no longer be made from it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const BP = 'automation.backyard_motion_light', lid = await openFn(page, /garage/i);
  await fake.ws({ type: 'config/entity_registry/update', entity_id: BP, labels: [lid] });
  const v = await fake.ws({ type: 'functions_board/version_save', label: lid, name: 'Old', desc: '' });
  const kept = (fake.versions[lid].find((x) => x.id === v.id)).snapshot;
  check('0.38.0rc13 a version keeps the blueprint and its inputs', !!kept.items[BP].cfg.use_blueprint && !kept.items[BP].cfg.triggers, kept.items[BP].cfg);
  // (as one from before: the blueprint filled in, from inputs it doesn't have now)
  kept.items[BP].cfg = Object.assign({}, fake.autoByEntity[BP], { mode: 'single' }); kept.filled = [BP];
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  const plan = answer('version_plan');
  fake.answers = { 'functions_board/version_plan': Object.assign(plan, { version: { id: v.id, name: 'Old', at: v.at, fmt: 2, auto: false, n: null, before: null }, now: (await fake.ws({ type: 'functions_board/version_now', label: lid })).snapshot, added: [], write: [BP], unblueprint: [BP] }) };
  await el(page, (b, id) => b._verRestore(id), v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const said = await el(page, (b) => { const w = b._$.modal.querySelector('.vbpgone'); return w ? { text: w.textContent.trim(), plan: b._$.modal.querySelector('.vrdlg').textContent } : null; });
  check('0.38.0rc13 the review says which, and how to keep the blueprint', !!said && /Backyard motion light/.test(said.text) && /no longer made from its blueprint/.test(said.text) && /save the version again/.test(said.text), said);
  check('0.38.0rc13 ... and what changes in one line, not every step as new', !!said && /Steps of its own \(was made from the blueprint homeassistant\/motion_light\.yaml\)/.test(said.plan), said && said.plan.slice(0, 600));
  check('0.38.0rc13 a version without its blueprint: no errors', page.logs.length === 0 && fake.unknown.length === 0, { logs: page.logs, unknown: fake.unknown });
  await ctx.close();
});

// (here and not on the core: there any state that changes in the home has the list looked at again too, now and then in time)
test('A layout saved with the list open: the list is read again, with nothing in the home changing', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._openVersions());
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Good');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 8000 });
  await fake.idle();
  const from = fake.calls.length, asked = (re) => fake.calls.slice(from).filter((c) => re.test(c.type || '')).length;
  await fbq(page, '.tools [data-act="layout-menu"]').click();
  await fbq(page, '.menu button:has-text("Top to bottom")').first().click();
  check('the layout is saved', await until(() => asked(/functions_board\/change$/) > 0), fake.calls.slice(from).map((c) => c.type));
  check('... and the open list read again after it', await until(() => asked(/version_now$/) > 0), fake.calls.slice(from).map((c) => c.type));
});

// 0.39.0b10 what runs now and is no version of its own was called "active" beside a green edge: it is said by how far it is from the
// version it came from; and looking at a version stands apart from making it active, which opens a review
test('0.39.0 Versions: what runs now is said by how many pieces it differs, never as active; looking is apart from activating', async ({ browser, fake }) => {
  const { page, LEFT, edit, fresh } = await verSetup(browser, fake);
  const save = async (name) => { await el(page, (b) => b._openVersions()); await fbq(page, '.drawer [data-act="ver-new"]').first().click(); await fbq(page, '.modal input[name="vname"]').fill(name); await fbq(page, '.modal [data-act="ver-save"]').click(); await until(() => el(page, (b, n) => [...b._$.drawer.querySelectorAll('.vlist .vrow b')].some((x) => x.textContent === n) || null, name), 8000); };
  await save('Winter'); await save('Summer');
  const rows = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.vlist .vrow')].map((r) => ({ name: r.querySelector('.vh b').textContent, tag: (r.querySelector('.fbtag') || { textContent: '' }).textContent, says: [...r.querySelectorAll('.vm,.vdn')].map((x) => x.textContent.trim()).join(' | '), acts: [...r.querySelectorAll('.vb > *')].map((x) => (x.matches('.vlook') ? '(' + [...x.children].map((y) => y.dataset.act).join() + ')' : x.dataset.act)).join(), more: !!r.querySelector('.vh [data-act="ver-more"]'), first: (r.querySelector('.vb [data-act]') || { textContent: '' }).textContent.trim() })));
  const same = await rows();
  check('0.39.0b10 as saved: the version is the active one, by a tag beside its name, and Save stands where Make active would', same[0].name === 'Summer' && same[0].tag === 'Running now' && same[0].acts === 'ver-new,ver-over,(ver-compare,ver-open,ver-sbx)', same);
  edit(LEFT, { mode: 'restart' }); await fresh();
  await el(page, async (b) => { b._closeDrawer(); await b._reload(); b._openVersions(); });
  const now = await until(async () => { const r = await rows(); return r.length === 3 && /differ/.test(r[0].says) ? r : null; }, 10000).catch(() => null) || await rows();
  check('0.39.0b10 a piece changed since: what is running now, and by how many pieces it differs from the version it came from; nothing else is called that', now[0].name === 'Running now' && now[0].says === '1 piece differs from "Summer".' && now.every((r) => r.tag === ''), now);
  check('0.39.0b10 ... each version: Make active… first, for the review it opens, and the three ways to look at it together after it; the rest is under its ⋮', now.slice(1).every((r) => r.first === 'Make active…' && r.acts === 'ver-restore,(ver-compare,ver-open,ver-sbx)' && r.more), now);
  const gap = await el(page, (b) => { const vb = b._$.drawer.querySelectorAll('.vlist .vrow')[1].querySelector('.vb'), r = (x) => x.getBoundingClientRect(), a = r(vb.querySelector('[data-act="ver-restore"]')), l = vb.querySelector('.vlook'), k = [...l.children].map(r); return { apart: Math.round(k[0].top > a.bottom ? 99 : k[0].left - a.right), within: Math.round(k[1].top > k[0].bottom ? 0 : k[1].left - k[0].right) }; });
  check('0.39.0b10 ... and there is more room before that group than in it', gap.apart > gap.within, gap);
  const auto = await el(page, (b) => { const f = b._$.drawer.querySelector('.vset details[data-key="vset"]'); return f ? { shut: !f.open, says: f.querySelector('summary').textContent, in: !!f.querySelector('select[name="vextra-fn"]') } : null; });
  // (only the layout another: "Running now" said so, and each version "The same as now")
  edit(LEFT, { mode: 'single' }); await fresh();
  await el(page, async (b) => { b._closeDrawer(); b._addNote({ x: 10, y: 10 }); b._save(); await b._reload(); });
  await fake.idle(); await page.waitForTimeout(600);
  await el(page, (b) => b._openVersions());
  const lay = await until(async () => { const r = await rows(); return r.length === 3 && r.slice(1).every((x) => /same as now/.test(x.says)) ? r : null; }, 10000).catch(() => null) || await rows();
  check('0.39.0b10 only the layout another: said of what is running now and of each version, in the same words', lay[0].says === 'The same as "Summer" but for the layout.' && lay.slice(1).every((r) => /The same as now but for the layout$/.test(r.says)), lay);
  check('0.39.0b10 what Home Assistant does with nobody there is under a fold of that name', !!auto && auto.shut && auto.says === 'What Home Assistant does with nobody there' && auto.in, auto);
  check('0.39.0b10 Versions: no errors', page.logs.length === 0, page.logs);
});

// 0.39.0b11 the last function deleted with its versions listed: between its leaving the board and the panel's closing, something heard had the
// list drawn again, and the integration was asked for the function "null" (an error in the browser's console, on the test home once in six)
test('0.39.0 Versions: a function on its way out with its versions listed is not asked for by no name', async ({ browser, fake }) => {
  const { page } = await verSetup(browser, fake);
  await el(page, (b) => b._openVersions());
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 8000 });
  await fake.idle();
  const from = fake.calls.length;
  await el(page, (b) => { const was = b._data.ui.current; b._data.ui.current = null; b._verRefresh(); b._data.ui.current = was; });
  await fake.idle();
  const asked = fake.calls.slice(from).filter((c) => /^functions_board\//.test(c.type || '') && 'label' in (c.msg || {}) && typeof c.msg.label !== 'string').map((c) => c.type);
  check('0.39.0b11 a function on its way out: nothing is asked of a function with no name, and nothing goes wrong', !asked.length && !page.logs.length, { asked, logs: page.logs });
});

// 0.39.0b10 Edit said "Turn on Bed Light" and a comparison of the same step "light.turn_on on Bed Light": there is one naming (_says), and one
// way to put a step in words
test('0.39.0 One step, the same words: in Edit, in a comparison, and in what Make active would do', async ({ browser, fake }) => {
  const { page, garage, LEFT, edit, fresh, saveVer } = await verSetup(browser, fake);
  const lamp = (pct) => ({ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness_pct: pct } });
  const be = async (actions) => { edit(LEFT, { actions }); delete fake.autos[Object.keys(fake.autos).find((k) => fake.autos[k].alias === 'Garage: left open')].action; await fresh(); await el(page, async (b) => { b._closeDrawer(); await b._reload(); }); };
  await be([lamp(40)]);
  const v = await saveVer('Winter');
  await be([lamp(60), { action: 'script.filter_reset' }, { if: [{ condition: 'state', entity_id: 'cover.garage_door', state: 'open' }], then: [{ action: 'script.close_garage' }] }]);
  await el(page, (b, k) => { b._select(k); b._inspShow(true); }, LEFT);
  await fbq(page, '.drawer .itabs').waitFor({ timeout: 8000 });
  await el(page, (b) => b._inspGo('tune'));
  await fbq(page, '.drawer .tune .tline').first().waitFor({ timeout: 8000 });
  const rows = await el(page, (b) => [...b._$.drawer.querySelectorAll('.tune .tline .tlt')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  check('0.39.0b10 in Edit an action is what Home Assistant calls it, and a script one that is run, by its own name', ['Run Furnace filter: reset', 'Run Close garage'].every((t) => rows.includes(t)) && rows.some((t) => /^Turn on Bed Light/.test(t)), rows);
  const said = (sel) => el(page, (b, s) => [...b._$.modal.querySelectorAll(s + ' .vdiff-lines li')].map((x) => x.textContent.replace(/^[+~−]/, '')), sel);
  await el(page, (b, id) => { b._closeDrawer(); return b._verCompareDlg(id); }, v.id);
  await fbq(page, '.modal .vdiff-item').first().waitFor({ timeout: 8000 });
  const cmp = await said('.vcdlg');
  check('0.39.0b10 ... in a comparison too, with what of it changed by its field\'s name', JSON.stringify(cmp) === JSON.stringify(['Turn on Bed Light: Brightness pct is 60 instead of 40', 'Added action: Run Furnace filter: reset', 'Added action: If Garage Door is open: run Close garage']), cmp);
  const plan = answer('version_plan');
  fake.answers = { 'functions_board/version_plan': Object.assign(plan, { version: { id: v.id, name: 'Winter', at: v.at, fmt: 2, auto: false, n: null, before: null }, added: [], write: [LEFT], now: (await fake.ws({ type: 'functions_board/version_now', label: garage })).snapshot }) };
  await el(page, (b, id) => { b._closeModal(); return b._verRestore(id); }, v.id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 });
  const act = await said('.vrdlg');
  check('0.39.0b10 ... and in what Make active would do, the other way', ['Turn on Bed Light: Brightness pct is 40 instead of 60', 'Removed action: Run Furnace filter: reset', 'Removed action: If Garage Door is open: run Close garage'].every((t) => act.includes(t)), act);
  check('0.39.0b10 the same words: no errors', page.logs.length === 0, page.logs);
});

test.afterAll(() => done());
