// What is edited of a function and not deployed yet (0.39.2): one draft of all its pieces, made in Edit or in Template Studio, kept by the
// integration until Deploy or Discard; what Compare, the sandbox and the bar over the board make of it. (The service that keeps it by
// itself: tests/drafts.test.js; the integration's side: tests/backend/test_undeployed.py.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece } = require('./common');
const { check, done } = suite('board-deploy');
const K = 'automation.fb_dawn', K2 = 'automation.fb_dusk', LIGHT = 'light.bed_light', AT = 'sensor.fb_wake', T0 = Date.parse('2026-01-12T09:50:00Z');
const TPL = (h) => `{{ today_at('${h}') }}`;
const SUN = { state: 'below_horizon', attributes: {} };
const dawn = { alias: 'Dawn light', description: '', mode: 'single', triggers: [{ trigger: 'time', at: AT }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT } }] };
const dusk = { alias: 'Dusk light', description: '', mode: 'single', triggers: [{ trigger: 'time', at: '21:00:00' }], conditions: [], actions: [{ action: 'light.turn_off', target: { entity_id: LIGHT } }] };
// a saved check that says the light is on by six
const CHECK = { id: 'six', name: 'On by six', at: T0, items: [K], start: { 'sun.sun': SUN, [LIGHT]: { state: 'off', attributes: {} }, [AT]: { state: '2026-01-12T10:30:00+00:00', attributes: { device_class: 'timestamp' } } }, steps: [{ op: 'advance', ms: 70 * 6e4 }], answers: [], expect: [{ k: 'state', id: LIGHT, state: 'on' }] };

// the garage with a template helper that says when, an automation that goes by it, and another
async function ready(browser, fake, opts) {
  const got = await imported(browser, opts), { page } = got, lid = await openFn(page, /garage/i);
  page.allowFail = [/render_template|templates are rendered/];
  fake.config.time_zone = 'America/New_York';
  await addPiece(page, fake, K, dawn, [lid]);
  await addPiece(page, fake, K2, dusk, [lid]);
  fake.helperEntries.push({ entry_id: 'fbtpl1', domain: 'template', title: 'Wake time', options: { name: 'Wake time', template_type: 'sensor', state: TPL('05:30'), device_class: 'timestamp' } });
  fake.entities.set(AT, { entity_id: AT, unique_id: 'fbtpl1', platform: 'template', config_entry_id: 'fbtpl1', name: null, original_name: 'Wake time', labels: [lid], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null });
  fake.sources[AT] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: TPL('05:30'), device_class: 'timestamp' }, templates: { state: TPL('05:30'), ui: true, entry_id: 'fbtpl1' } };
  await fake.setState(AT, '2026-01-12T10:30:00+00:00', { friendly_name: 'Wake time', device_class: 'timestamp' });
  await fake.emit('entity_registry_updated', { action: 'create', entity_id: AT });
  await el(page, (b) => { b._hass.config.time_zone = 'America/New_York'; b._store.changed('reg'); b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, ks) => (b._model && ks.every((k) => b._model.nodes.has(k))) || null, [K, K2, AT]), 8000);
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, c); b._save(); }, [CHECK]);
  return Object.assign(got, { lid });
}
const bar = (page) => el(page, (b) => { const x = b._$.dftbar; return x.hidden || getComputedStyle(x).display === 'none' ? '' : x.querySelector('.dfw').textContent.trim(); });
const say = (page, sel) => el(page, (b, s) => [...b._$.drawer.querySelectorAll(s)].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), sel);
const tpl = (fake) => fake.helperEntries.find((e) => e.entry_id === 'fbtpl1').options.state;
const kept = (fake) => Object.keys(fake.undeployed || {}).sort().join();
// the wake time moved to another hour in Template Studio, as far as its button
async function studio(page, h) {
  await el(page, (b, [k, t]) => { b._twFromHelper(b._model.nodes.get(k), { state: t }); }, [AT, TPL('05:30')]);
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
  const was = await fbq(page, '.twdlg textarea[name="tw_cstate"]').inputValue();
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(TPL(h));
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  return { was, btn: (await fbq(page, '.twdlg [data-act="tw-save"]').textContent()).trim() };
}
// (these templates aren't among those Home Assistant's parse was recorded of: the studio shows them unexplained)
const end = (ctx, fake) => { fake.unknown = fake.unknown.filter((x) => !/template_parse of a template not in/.test(x)); return ctx.close(); };
const compared = (page) => until(() => el(page, (b) => { const c = b._$.drawer.querySelector('.cmp'); return c && c.dataset.phase !== 'run' ? c.dataset.phase : null; }), 15000);

test('0.39.2 a template changed in Template Studio: what it changes is shown before it is deployed, and Undo takes it back', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  const st = await studio(page, '06:30'), see = fbq(page, '.twdlg [data-act="tw-see"]');
  check('0.39.2 the studio has See what changes beside Save, for a helper that is there', st.btn === 'Save' && (await see.textContent()).trim() === 'See what changes' && await see.isVisible(), st);
  await see.click();
  const ph = await compared(page).catch(() => null);
  const v = await say(page, '.cmpv'), chg = await say(page, '.cmpvt, .cmpmore, .cmp li');
  check('0.39.2 ... an hour later, and the light isn\'t on by six any more: said by Compare, on Home Assistant\'s core, from the template', ph === 'done' && /^Newly broken/.test(v[0] || ''), { ph, v, chg });
  // (told to the integration a moment after it is changed)
  await until(() => (kept(fake) === AT ? true : null), 5000).catch(() => null);
  check('0.39.2 ... and nothing is changed at home', tpl(fake) === TPL('05:30') && kept(fake) === AT, { tpl: tpl(fake), kept: kept(fake) });
  await el(page, (b) => b._closeDrawer());
  check('0.39.2 the bar over the board says so once the panel is closed', await bar(page) === '1 change not deployed', await bar(page));
  const dots = await el(page, (b) => [...b._$.board.querySelectorAll('.fns .fn .dot.dft')].map((x) => ({ fn: x.closest('.fn').querySelector('.fnn').textContent, w: x.getBoundingClientRect().width })));
  check('0.39.2 ... and so does a dot at its function in the list, problems counted or not', dots.length === 1 && /garage/i.test(dots[0].fn) && dots[0].w > 0, dots);
  // opened again, the studio goes on from it
  const again = await studio(page, '05:45');
  check('0.39.2 the studio opened again goes on from what isn\'t deployed', again.was === TPL('06:30'), again);
  await fbq(page, '.twdlg [data-act="tw-see"]').click();
  await compared(page).catch(() => null);
  const ok = await say(page, '.cmpv');
  check('0.39.2 ... a quarter of an hour later passes, with what is different said', /^Still passes ?Bed Light is on for 15 min less\./.test(ok[0] || ''), ok);
  const foot = await say(page, '.cmpf button');
  check('0.39.2 what changes, seen from the studio: back to it, or Save, and no Deploy', foot.join() === 'Back to Template Studio,Save', foot);
  await fbq(page, '.cmpf [data-act="cmp-back"]').click();
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
  check('0.39.2 ... back in the studio with what was written, and not saved: what was kept before it is', (await fbq(page, '.twdlg textarea[name="tw_cstate"]').inputValue()) === TPL('05:45') && (await el(page, (b, k) => b._draftRow(k).draft.state, AT)) === TPL('06:30'), null);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b, [k, t]) => (!b._tsw && b._draftRow(k).draft.state === t) || null, [AT, TPL('05:45')]), 8000).catch(() => null);
  const sv = { open: await el(page, (b) => b._dw.is('tune')), at: tpl(fake), bar: await bar(page) };
  check('0.39.2 Save, without looking at what changes: kept with the function\'s changes, nothing opened and nothing written', !sv.open && sv.at === TPL('05:30') && sv.bar === '1 change not deployed', sv);
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await until(() => (tpl(fake) === TPL('05:45') ? true : null), 8000).catch(() => null);
  await until(() => (kept(fake) === '' ? true : null), 4000).catch(() => null);
  check('0.39.2 Deploy writes it, once, and nothing is left undeployed', tpl(fake) === TPL('05:45') && kept(fake) === '' && await bar(page) === '', { tpl: tpl(fake), kept: kept(fake) });
  await el(page, (b) => b._undo());
  check('0.39.2 ... and Undo puts it back', !!await until(() => (tpl(fake) === TPL('05:30') ? true : null), 8000).catch(() => null), tpl(fake));
  await end(ctx, fake);
});

test('0.39.2 one draft for the function: pieces changed one after another, kept over a reload, deployed together from the bar', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K2);
  await fbq(page, '.drawer input[type="time"]').first().fill('22:00');
  await el(page, (b) => b._closeDrawer());
  await studio(page, '06:30');
  await fbq(page, '.twdlg [data-act="tw-see"]').click();
  await compared(page).catch(() => null);
  const list = (await say(page, '.cmp')).join(' ');
  check('0.39.2 Compare has every change of the function that isn\'t deployed', /21:00 → 22:00/.test(list) && /Wake time/.test(list), list.slice(0, 600));
  await el(page, (b) => b._closeDrawer());
  check('0.39.2 ... and the bar counts them all', await bar(page) === '2 changes not deployed', await bar(page));
  await until(() => (kept(fake) === [K2, AT].sort().join() ? true : null), 5000).catch(() => null);
  // the page is left and come back to
  await page.reload();
  const back = await until(async () => (await bar(page).catch(() => '')) || null, 20000).catch(() => null);
  const marks = await el(page, (b) => [...b._$.nodes.querySelectorAll('.dfttag')].map((x) => x.closest('.node').dataset.key).sort().join());
  check('0.39.2 after a reload they are there, with the boxes marked', back === '2 changes not deployed' && marks === [K2, AT].sort().join() && fake.autos.fbfb_dusk.triggers[0].at === '21:00:00', { back, marks });
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  await until(() => (tpl(fake) === TPL('06:30') && fake.autos.fbfb_dusk.triggers[0].at !== '21:00:00' ? true : null), 8000).catch(() => null);
  // (the step is the page's once it has heard that both are written, which is after they are)
  const steps = (await until(() => el(page, (b) => (!b._tune.going && b._undoStack.length) || null), 8000).catch(() => null)) || 0;
  check('0.39.2 Deploy on the bar writes both as one undo step', tpl(fake) === TPL('06:30') && /^22:00/.test(fake.autos.fbfb_dusk.triggers[0].at) && steps === 1, { tpl: tpl(fake), at: fake.autos.fbfb_dusk.triggers[0].at, steps });
  await end(ctx, fake);
});

test('0.39.2 the sandbox runs with what isn\'t deployed, and says so; without it when asked', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K2);
  await fbq(page, '.drawer input[type="time"]').first().fill('22:00');
  await el(page, (b) => { b._closeDrawer(); b._data.ui.sbxIntro = false; return b._openSandbox(); });
  const at = () => el(page, (b, k) => { const x = b._sbx && b._sbx.opts && b._sbx.opts.items.find((i) => i.id === k), l = b._$.drawer.querySelector('.sbdft'); return x ? { at: x.cfg.triggers[0].at, say: l && !l.hidden ? l.textContent.trim() : '' } : null; }, K2);
  const on = await until(at, 10000);
  check('0.39.2 the sandbox has the edited automation', /^22:00/.test(on.at) && /With your changes that aren't deployed\./.test(on.say), on);
  await fbq(page, '.sbdft [data-act="sbx-live"]').click();
  const off = await until(async () => { const x = await at(); return x && /As it runs at home/.test(x.say) ? x : null; }, 10000).catch(at);
  check('0.39.2 ... and what runs at home when that is asked for', off.at === '21:00:00', off);
  await end(ctx, fake);
});

test('0.39.2 a change made just before the page is left is kept too', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K2);
  await fbq(page, '.drawer input[type="time"]').first().fill('22:00');
  const sent = await el(page, (b) => { b._draftSync(); const was = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState'); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); window.dispatchEvent(new Event('pagehide')); const on = !!b._drafts.going; delete document.visibilityState; return { on, was: !!was }; });
  check('0.39.2 it is told as the page goes, not a moment later', sent.on, sent);
  await until(() => (kept(fake) === K2 ? true : null), 5000).catch(() => null);
  await end(ctx, fake);
});

test('0.39.2 changed somewhere else: not deployed over it; discarded, with a way back; and what another device did is taken in', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K2);
  await fbq(page, '.drawer input[type="time"]').first().fill('22:00');
  await el(page, (b) => b._closeDrawer());
  await until(() => (kept(fake) === K2 ? true : null), 5000);
  await fbq(page, '.dftbar [data-act="dft-discard"]').click();
  const gone = [await bar(page), await until(() => (kept(fake) === '' ? 'let go' : null), 5000).catch(() => null)];
  await el(page, (b) => b._toastActs.find((a) => /Undo/.test(a.text)).fn());
  const back = await bar(page);
  check('0.39.2 Discard lets go of it everywhere, and its Undo brings it back', gone.join() === ',let go' && back === '1 change not deployed', { gone, back });
  await until(() => (kept(fake) === K2 ? true : null), 5000);
  // Home Assistant's own editor, or somebody else, meanwhile
  fake.autos.fbfb_dusk = Object.assign({}, fake.autos.fbfb_dusk, { triggers: [{ trigger: 'time', at: '20:00:00' }] });
  await el(page, (b) => { b._store.changed('cfg:'); b._configChanged(); });
  const stale = await until(async () => { const x = await bar(page); return /somewhere else/.test(x) ? x : null; }, 5000).catch(() => bar(page));
  const off = await fbq(page, '.dftbar [data-act="tune-save"]').isDisabled();
  await el(page, (b) => b._tuneSave());
  check('0.39.2 changed somewhere else since: said, and Deploy writes nothing', /Dusk light was changed somewhere else since/.test(stale) && off && fake.autos.fbfb_dusk.triggers[0].at === '20:00:00', { stale, off });
  // the phone discards it
  delete fake.undeployed[K2];
  await fake.notifyStore({ what: 'undeployed', client: 'phone' });
  check('0.39.2 discarded on another device, it is gone here too', !!await until(async () => ((await bar(page)) === '' ? true : null), 5000).catch(() => null), await bar(page));
  await end(ctx, fake);
});

test('0.39.2 a helper that is in no function is saved from Template Studio at once, never over what changed since', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  const now = () => { const e = fake.helperEntries.find((x) => x.entry_id === 'fbtpl1'); return { state: e.options.state, name: fake.entities.get(AT).name }; };
  // taken out of its function, with the automation that goes by it (a helper used by what is in a function is drawn there, and deployed from it)
  for (const k of [AT, K]) {
    fake.entities.get(k).labels = [];
    await fake.emit('entity_registry_updated', { action: 'update', entity_id: k, changes: { labels: [] } });
  }
  check('0.39.2 (a helper in no function: set up)', !!await until(() => el(page, (b, k) => (b._model && !b._model.nodes.has(k) && !b._fnsOfKey(k).length) || null, AT), 8000).catch(() => null), null);
  const open = async (h, name) => {
    await el(page, (b, [k, t]) => { b._twFromHelper({ key: k, name: 'Wake time' }, { state: t }); }, [AT, now().state]);
    await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
    await until(() => el(page, (b) => (b._tsw && b._tsw.on) || null), 8000).catch(() => null);
    await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(TPL(h));
    if (name) await fbq(page, '.twdlg input[name="tw_name"]').fill(name);
    await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  };
  await open('06:30', 'Wake up time');
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => !b._tsw || null), 10000).catch(() => null);
  check('0.39.2 a helper in no function: Update saves it at once, its new name too, and nothing waits for Deploy',
    now().state === TPL('06:30') && now().name === 'Wake up time' && kept(fake) === '' && await bar(page) === '', { now: now(), kept: kept(fake) });
  await open('07:30');
  fake.helperEntries.find((x) => x.entry_id === 'fbtpl1').options.state = TPL('08:15');
  page.allowFail = [/./];
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  const err = await until(() => el(page, (b) => (!b._tsw ? 'closed' : !b._tsw.busy && b._tsw.err) || null), 10000).catch(() => null);
  check('0.39.2 ... and isn\'t saved over settings changed somewhere else since: the studio says so', /changed somewhere else since this opened/.test(err || '') && now().state === TPL('08:15'), { err, now: now() });
  await end(ctx, fake);
});

test('0.39.2 a helper the sandbox can\'t make is no pass: it can\'t tell, by name', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  fake.helperLost = true;
  await studio(page, '05:45');
  await fbq(page, '.twdlg [data-act="tw-see"]').click();
  const ph = await compared(page).catch(() => null), v = await say(page, '.cmpv'), all = await say(page, '.cmp');
  check('0.39.2 the answer is that it can\'t tell, and which helper', !/^Still passes/.test(v[0] || '') && /Can’t tell|Can’t be tried/.test(v[0] || '') && /Wake time/.test(all.join(' ')), { ph, v, all });
  await end(ctx, fake);
});

// ---- a piece deleted: a change like any other
const del = async (page, k) => {
  await el(page, (b, x) => b._deleteItemDialog(x), k);
  await fbq(page, '.modal [data-act="del-go"]').waitFor({ timeout: 10000 });
  const text = (await fbq(page, '.modal').innerText()).replace(/\s+/g, ' ');
  await fbq(page, '.modal [data-act="del-go"]').click();
  await until(() => el(page, (b, x) => b._draftGone(x) || null, k), 8000).catch(() => null);
  return text;
};
const tags = (page) => el(page, (b) => [...b._$.nodes.querySelectorAll('.dfttag')].map((x) => `${x.closest('.node').dataset.key} ${x.textContent}`).sort());
const tried = (page) => until(() => el(page, (b) => (b._cmpPre && b._cmpPre.phase === 'done') || null), 15000).catch(() => null);

test('0.39.2 a piece deleted in a function waits for Deploy: marked, kept over a reload, tried without, and deployed', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
  await fbq(page, '.drawer .tune').waitFor({ timeout: 8000 });
  await el(page, (b) => b._closeDrawer());
  const text = await del(page, K);
  check('0.39.2 the dialog says it stays until Deploy', /It stays at home until the function's changes are deployed/.test(text), text);
  await until(() => (kept(fake) === K ? true : null), 5000).catch(() => null);
  check('0.39.2 it is at home still, marked as to be deleted, and the bar counts it', !!fake.autos.fbfb_dawn && kept(fake) === K && (await tags(page)).join() === K + ' To be deleted' && await bar(page) === '1 change not deployed', { tags: await tags(page), bar: await bar(page) });
  await page.reload();
  await until(async () => ((await bar(page).catch(() => '')) || null), 20000).catch(() => null);
  check('0.39.2 ... after a reload too', (await tags(page)).join() === K + ' To be deleted', await tags(page));
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
  const ed = (await say(page, '.tune')).join(' ');
  check('0.39.2 Edit has the way to keep it, and nothing to edit', /Keep it/.test(ed) && !await fbq(page, '.drawer input[type="time"]').count(), ed);
  await el(page, (b) => { b._closeDrawer(); b._data.ui.sbxIntro = false; return b._openSandbox(); });
  const ids = await until(() => el(page, (b) => (b._sbx && b._sbx.opts ? { items: b._sbx.opts.items.map((x) => x.id), gone: b._sbx.opts.gone } : null)), 10000).catch(() => null);
  check('0.39.2 the sandbox runs without it', !!ids && !ids.items.includes(K) && ids.items.includes(K2) && (ids.gone || []).join() === K, ids);
  await el(page, (b) => b._closeDrawer());
  await tried(page);
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  const ask = await fbq(page, '.modal').innerText().catch(() => '');
  check('0.39.2 Deploy asks first, since a check that passes now would break, by its name', /would break/.test(ask) && /On by six/.test(ask) && !/can't bring/.test(ask) && !!fake.autos.fbfb_dawn, ask);
  await fbq(page, '.modal [data-act="dft-ask-see"]').click();
  const ph = await compared(page).catch(() => null), v = await say(page, '.cmpv');
  check('0.39.2 See what changes: newly broken without it', ph === 'done' && /^Newly broken/.test(v[0] || ''), { ph, v });
  const asked = () => fake.calls.filter((c) => c.type === 'functions_board/item_delete');
  page.allowFail.push(/item_delete/);
  await fbq(page, '.cmpf [data-act="cmp-back"]').click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  check('0.39.2 ... nothing is deleted until that is answered', asked().length === 0);
  await fbq(page, '.modal [data-act="dft-go"]').click();
  // (the fake has no engine to delete with: deleted, undone and done again is tests/core/delete.test.js)
  const said = await until(() => el(page, (b) => (!b._tune.going && /Could not delete/.test(b._$.toast.textContent) ? b._$.toast.textContent : null)), 8000).catch(() => null);
  check('0.39.2 Deploy anyway deletes it; where Home Assistant refuses, that is said, and it waits still', /Dawn light/.test(said || '') && asked().length === 1 && kept(fake) === K && await el(page, (b, k) => b._draftGone(k), K), { said, asked: asked().length, kept: kept(fake) });
  await end(ctx, fake);
});

test('0.39.2 a piece to be deleted is kept after all with what was edited of it; a helper nothing can bring back is asked about', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K2);
  await fbq(page, '.drawer input[type="time"]').first().fill('22:00');
  await el(page, (b) => b._closeDrawer());
  await del(page, K2);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K2);
  await fbq(page, '.drawer [data-act="dft-keep"]').click();
  const row = await el(page, (b, k) => { const d = b._draftRow(k); return d && { gone: !!d.gone, at: d.draft.triggers[0].at }; }, K2);
  check('0.39.2 kept after all, its edit is there as before', !!row && !row.gone && /^22:00/.test(row.at), row);
  await el(page, (b) => { b._tuneDiscard(true); b._closeDrawer(); });
  const text = await del(page, AT);
  check('0.39.2 the dialog of one that can\'t be undone says so', /Once it is deployed, this can't be undone/.test(text), text);
  await tried(page);
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  const ask = await fbq(page, '.modal').innerText().catch(() => '');
  check('0.39.2 Deploy asks before it deletes what Undo can\'t bring back, by its name', /can't bring these back/.test(ask) && /Wake time/.test(ask) && fake.helperEntries.some((e) => e.entry_id === 'fbtpl1'), ask);
  await el(page, (b) => b._closeModal());
  await fbq(page, '.dftbar [data-act="dft-discard"]').click();
  await until(() => (kept(fake) === '' ? true : null), 5000).catch(() => null);
  check('0.39.2 Discard keeps it', fake.helperEntries.some((e) => e.entry_id === 'fbtpl1') && kept(fake) === '' && !(await tags(page)).length, { kept: kept(fake), tags: await tags(page) });
  await end(ctx, fake);
});

test('0.39.2 one automation is saved with the function\'s changes, and only the function is deployed', async ({ browser, fake }) => {
  const { page, ctx } = await ready(browser, fake);
  const foot = () => el(page, (b) => { const x = b._$.drawer.querySelector('.tfoot'); return { main: [...x.querySelectorAll('.fbb-primary')].map((y) => y.textContent.trim()).join(), all: b._$.drawer.textContent, n: (x.querySelector('.tcount') || {}).textContent || '' }; });
  const time = async (k, v) => { await el(page, (b, id) => b._openTune(b._model.nodes.get(id)), k); await fbq(page, '.drawer input[type="time"]').first().fill(v); };
  await el(page, async (b, k) => { await b._openTune(b._model.nodes.get(k)); const t = b._tune.cur.items[0]; t.draft = Object.assign({}, t.draft, { description: 'Another' }); b._cmpChanged(); b._closeDrawer(); }, K);
  await time(K2, '22:00');
  const one = await foot();
  check('0.39.2 one automation\'s Edit has Save, counts what is changed of it alone, and says nothing of Deploy', one.main === 'Save' && /1 change/.test(one.n) && !/deploy/i.test(one.all), one);
  await fbq(page, '.drawer [data-act="cmp-open"]').click(); await compared(page).catch(() => null);
  const cmp = await foot();
  check('0.39.2 ... nor does Compare, opened from there', cmp.main === 'Save' && !/deploy/i.test(cmp.all), cmp);
  await fbq(page, '.drawer [data-act="tune-keep"]').click();
  const after = await el(page, (b) => ({ open: b._dw.is('tune'), toast: b._$.toast.textContent }));
  check('0.39.2 Save puts it with the function\'s others and goes back to the board, where the line over it has Deploy', !after.open && /They go live when you deploy it/.test(after.toast) && /2 changes not deployed/.test(await bar(page)) && await fbq(page, '.dftbar [data-act="tune-save"]').isEnabled() && !/^22/.test(fake.autos.fbfb_dusk.triggers[0].at), { after, bar: await bar(page) });
  await el(page, (b) => b._openFnTune()); await until(() => el(page, (b) => (b._tune.cur && b._tune.cur.mode === 'fn' && b._$.drawer.querySelector('.tfoot .tcount')) ? true : null), 8000);
  const fn = await foot();
  check('0.39.3 the function\'s own Edit has all of them, and Save', fn.main === 'Save' && !/\bdeploy\b/i.test(fn.all) && /2 changes/.test(fn.n), fn);
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.dftbar [data-act="dft-see"]').click(); await compared(page).catch(() => null);
  const seen = await foot();
  check('0.39.3 Compare from the line over the board has no button of its own for it', seen.main === '' && !/\bdeploy\b/i.test(seen.all), seen);
  await fbq(page, '.cmpf [data-act="cmp-back"]').click();
  const back = await el(page, (b) => ({ open: !!b._dw.state, on: b._$.dftbar.getBoundingClientRect().height > 0 }));
  check('0.39.3 ... and goes back to the board, where Deploy is', !back.open && back.on && await fbq(page, '.dftbar [data-act="tune-save"]').isVisible(), back);
  await end(ctx, fake);
});
test.afterAll(() => done());
