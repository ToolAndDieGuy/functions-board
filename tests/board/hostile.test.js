// Hostile names (0.36.11, J01), on the fake Home Assistant (layer 3): every name the fake serves carries markup (an
// automation's alias, a friendly name, a device, an area, a label, a service, a blueprint, the logbook, a trace, a
// template's result…), and the board is toured view by view. An element that markup made is a name put into the page
// unescaped: in a page that runs as an admin inside Home Assistant, that is script. "&amp;" in what's shown is a name
// escaped twice.
//
//   H1  the tour: no element made by a name, nothing escaped twice, no errors
//   H2  the places 0.36.10 had it: Problems' and Home health's "Edit {name}", Why?'s "In {function}", Tune's "Explain {key}"
//   H3  (FB_MONKEY=<seeds>, the weekly run) a seeded walk over everything with a data-act, typing markup as it goes
const { fbq, board, until, suite, freshBoard, current, importAll, openFn } = require('./helpers');
const { test } = require('./fixtures');
const { check, done } = suite('board-hostile');
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
// FB_ONLY=<pattern> runs only the tests whose names match (the mutants name one)
const only = process.env.FB_ONLY ? new RegExp(process.env.FB_ONLY, 'i') : null;
const T_ = (name, fn) => (only && !only.test(name) ? test.skip : test)(name, fn);

let n = 0; const where = {};
const X = (label) => { const i = ++n; where[i] = label; return ` &"'><xss-${i} a="1">`; };

function hostile(f) {
  for (const s of f.states.values()) {
    if (s.attributes && typeof s.attributes.friendly_name === 'string') s.attributes.friendly_name += X('state.friendly_name ' + s.entity_id);
    if (s.attributes && typeof s.attributes.unit_of_measurement === 'string') s.attributes.unit_of_measurement += X('state.unit ' + s.entity_id);
    if (s.attributes && Array.isArray(s.attributes.options)) s.attributes.options.push('opt' + X('state.option ' + s.entity_id));
  }
  let k = 0;
  for (const s of f.states.values()) if (/^sensor\./.test(s.entity_id) && k++ < 400) s.state = String(s.state) + X('state.value ' + s.entity_id);
  for (const e of f.entities.values()) {
    if (typeof e.name === 'string') e.name += X('entity.name ' + e.entity_id);
    if (typeof e.original_name === 'string') e.original_name += X('entity.original_name ' + e.entity_id);
  }
  for (const d of f.devices) {
    for (const key of ['name', 'name_by_user', 'manufacturer', 'model']) if (typeof d[key] === 'string') d[key] += X('device.' + key + ' ' + d.id);
  }
  for (const a of f.areas) a.name += X('area.name ' + a.area_id);
  for (const a of f.floors || []) a.name += X('floor.name ' + a.floor_id);
  for (const list of Object.values(f.categories || {})) for (const a of (Array.isArray(list) ? list : [])) if (a && a.name) a.name += X('category.name');
  for (const u of f.users || []) u.name += X('user.name');
  const deep = (o, path) => {
    if (!o || typeof o !== 'object') return;
    for (const [key, v] of Object.entries(o)) {
      if (typeof v === 'string' && ['alias', 'description', 'message', 'title', 'name'].includes(key)) o[key] = v + X(path + '.' + key);
      else if (typeof v === 'object') deep(v, path + '.' + key);
    }
  };
  for (const [id, a] of Object.entries(f.autos)) deep(a, 'auto ' + id);
  for (const [id, a] of Object.entries(f.scripts)) deep(a, 'script ' + id);
  if (f.config) f.config.location_name = (f.config.location_name || 'Home') + X('config.location_name');
  for (const m of f.manifests || []) if (m.name) m.name += X('manifest.name ' + m.domain);
  for (const [dom, svcs] of Object.entries(f.services || {})) for (const [s, def] of Object.entries(svcs)) {
    if (def && typeof def.name === 'string') def.name += X('service.name ' + dom + '.' + s);
    if (def && typeof def.description === 'string') def.description += X('service.description ' + dom + '.' + s);
  }
  for (const [id, d] of Object.entries(f.devTrig || {})) for (const t of d.list || []) { if (t.subtype) t.subtype += X('devtrig.subtype ' + id); }
  f.dashboards = [{ url_path: 'dashboard-wall', title: 'Wall' + X('dashboard.title'), mode: 'storage' }];
  f.dashCfgs = { 'dashboard-wall': { title: 'Wall' + X('dashcfg.title'), views: [{ title: 'V' + X('dashview.title'), cards: [{ type: 'tile', entity: 'cover.garage_door', name: 'C' + X('card.name') }, { type: 'markdown', content: "{{ states('cover.garage_door') }}" + X('card.content') }] }] } };
  const iso = (ms) => new Date(ms).toISOString();
  const now = Date.now() + (f.shift || 0);
  f.traces = ['automation.garage_left_open', 'automation.garage_start_open_timer'].map((eid, i) => ({
    domain: 'automation', item_id: (f.autoByEntity || {})[eid] || String(i), run_id: 'run' + i, state: 'stopped', script_execution: 'error',
    error: 'Boom' + X('trace.error'), last_step: 'action/0', timestamp: { start: iso(now - 3600e3 * (i + 1)), finish: iso(now - 3600e3 * (i + 1) + 500) },
    trigger: 'state of x' + X('trace.trigger'),
  }));
  f.logbook = [
    { when: now / 1000 - 600, entity_id: 'cover.garage_door', state: 'open', name: 'Garage' + X('logbook.name'), context_user_id: (f.users[0] || {}).id, context_name: 'Someone' + X('logbook.context_name'), context_event_type: 'call_service', context_domain: 'cover', context_service: 'open_cover', message: 'm' + X('logbook.message'), source: 's' + X('logbook.source') },
    { when: now / 1000 - 500, entity_id: 'automation.garage_left_open', domain: 'automation', name: 'Garage left open' + X('logbook.run.name'), message: 'triggered' + X('logbook.run.message'), source: 'state of cover.garage_door' + X('logbook.run.source'), context_id: 'c1' },
    { when: now / 1000 - 400, entity_id: 'cover.garage_door', state: 'closed', context_event_type: 'automation_triggered', context_entity_id: 'automation.garage_left_open', context_name: 'Garage left open' + X('logbook.ctxname2'), context_source: 'src' + X('logbook.context_source') },
  ];
  f.answers = f.answers || {};
  f.answers['blueprint/list'] = (m) => (m.domain === 'automation' ? { 'x/hostile.yaml': { metadata: { name: 'BP' + X('blueprint.name'), description: 'd' + X('blueprint.description'), domain: 'automation', author: 'a' + X('blueprint.author'), input: { a: { name: 'In' + X('blueprint.input.name'), description: 'd' + X('blueprint.input.description'), default: 5, selector: { number: { min: 0, max: 10, unit_of_measurement: 'u' + X('blueprint.unit') } } } } } } } : {});
  const first = f._firstMessage.bind(f);
  f._firstMessage = (msg) => {
    if (msg.type === 'render_template') return { result: 'R' + X('template.result'), listeners: { all: false, domains: [], entities: [], time: false } };
    return first(msg);
  };
}

const INIT = `(() => {
  window.__xss = []; window.__seen = new Set();
  const note = (e) => {
    const tag = e.tagName.toLowerCase();
    if (!/^xss-/.test(tag) || window.__seen.has(tag + '|' + (e.parentElement ? e.parentElement.className : ''))) return;
    window.__seen.add(tag + '|' + (e.parentElement ? e.parentElement.className : ''));
    const path = []; for (let p = e.parentElement; p && path.length < 5; p = p.parentElement) path.push(p.tagName.toLowerCase() + (p.className && typeof p.className === 'string' ? '.' + p.className.trim().split(/\\s+/).join('.') : '') + (p.dataset && p.dataset.act ? '[act=' + p.dataset.act + ']' : ''));
    window.__xss.push({ tag, path: path.join(' < '), html: (e.parentElement ? e.parentElement.outerHTML : e.outerHTML).slice(0, 300) });
  };
  const watch = (root) => new MutationObserver((ms) => { for (const m of ms) for (const a of m.addedNodes) if (a.nodeType === 1) { note(a); a.querySelectorAll && a.querySelectorAll('*').forEach(note); } }).observe(root, { childList: true, subtree: true });
  const orig = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) { const r = orig.call(this, o); watch(r); return r; };
  document.addEventListener('DOMContentLoaded', () => watch(document.documentElement));
  window.__rej = [];
  window.addEventListener('unhandledrejection', (ev) => { window.__rej.push(String((ev.reason && (ev.reason.stack || ev.reason.message)) || ev.reason).slice(0, 400)); });
})();`;

// what's on screen that reads as escaped twice
const twice = (page) => el(page, (b) => {
  const out = [];
  const w = document.createTreeWalker(b.shadowRoot, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) if (/&(amp|lt|gt|quot|#39);/.test(t.textContent) && !(t.parentElement && /^(STYLE|SCRIPT|TEXTAREA)$/.test(t.parentElement.tagName))) out.push((t.parentElement ? t.parentElement.tagName.toLowerCase() + '.' + (typeof t.parentElement.className === 'string' ? t.parentElement.className : '') : '') + ' | ' + t.textContent.trim().slice(0, 90));
  for (const e of b.shadowRoot.querySelectorAll('[title],[aria-label],[placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = e.getAttribute(a); if (v && /&(amp|lt|gt|quot|#39);/.test(v)) out.push('@' + a + ' ' + e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className : '') + ' | ' + v.slice(0, 90)); }
  for (const e of b.shadowRoot.querySelectorAll('input,textarea')) if (/&(amp|lt|gt|quot|#39);/.test(e.value || '')) out.push('@value ' + e.tagName.toLowerCase() + '.' + e.className + ' | ' + e.value.slice(0, 90));
  return out;
});


const seen = { twice: {}, errors: {} };
async function look(page, name) {
  await page.waitForTimeout(250);
  const t = await twice(page).catch((e) => ['(could not look: ' + e.message + ')']);
  if (t.length) seen.twice[name] = [...new Set(t)].slice(0, 6);
  const errs = page.logs.splice(0).filter((x) => !/^reported: /.test(x)), rej = await page.evaluate(() => (window.__rej || []).splice(0)).catch(() => []);
  if (errs.length || rej.length) seen.errors[name] = [...errs, ...rej.map((r) => 'unhandled: ' + r)].slice(0, 6);
}
const step = async (page, name, fn) => { try { await fn(); } catch (e) { seen.errors[name + ' (the tour\'s own step)'] = [String(e.message).split('\n')[0].slice(0, 200)]; } await look(page, name); };
const closeAll = (page) => el(page, (b) => { if (b._closeMenu) b._closeMenu(); if (b._dw.state) b._closeDrawer(); if (!b._$.modal.hidden) b._closeModal(); if (b._page) b._pageToBoard(); });
const made = async (page) => (await page.evaluate(() => window.__xss)).map((h) => `${where[+h.tag.slice(4)] || h.tag} in ${h.path.slice(0, 120)}`);
async function hostileBoard(browser) {
  const { FakeHA } = require('./fake-ha');
  current.fake = new FakeHA(); current.all.push(current.fake);
  hostile(current.fake);
  const { page, ctx } = await freshBoard(browser, { reset: false, viewport: { width: 1400, height: 880 }, init: INIT });
  page.allowFail = [/./];
  ctx.on('page', (p) => { if (p !== page) p.close().catch(() => {}); });
  return { page, ctx, f: current.fake };
}

T_('hostile names: the tour', async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const { page, ctx, f } = await hostileBoard(browser);
  await f.idle(500);
  await look(page, 'first run');
  await step(page, 'import manager', async () => {
    await fbq(page, '.empty.wel [data-act="import"]').click();
    await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
    await fbq(page, '.page [data-act="mgr-expand"]').first().click().catch(() => {});
  });
  await step(page, 'imported', async () => {
    await fbq(page, '.page [data-act="mgr-selall"]').click();
    await fbq(page, '.page [data-act="mgr-import-sel"]').click();
    await until(async () => (await el(page, (b) => !(b._mgr && b._mgr.busy) && (b._data.functions || []).length)), 15000);
    await f.idle(500);
  });
  // (0.37.0) Home: every function's name and counts in a card
  await step(page, 'home', async () => { await el(page, (b) => b._showPage({ page: 'home', parts: [] })); await until(() => el(page, (b) => (b._loose && b._loose.list && !b._loose.busy) || null), 20000).catch(() => null); await page.waitForTimeout(400); });
  const lid = await openFn(page, /garage/i).catch(() => null);
  await look(page, 'garage');
  const keys = await el(page, (b) => [...b._model.nodes.keys()]);
  for (const key of keys) {
    await step(page, 'select ' + key, async () => { await el(page, (b, k) => b._select(k), key); await page.waitForTimeout(150); await fbq(page, '[data-act="node-more"]').first().click({ timeout: 1500 }).catch(() => {}); });
    await el(page, (b) => b._closeMenu && b._closeMenu());
  }
  await el(page, (b) => b._select(null));
  for (const act of ['legend', 'layout-menu', 'fn-menu', 'add-menu', 'about']) {
    await step(page, 'button ' + act, async () => { await fbq(page, `[data-act="${act}"]`).first().click({ timeout: 3000 }); });
    await closeAll(page); await page.keyboard.press('Escape');
  }
  await step(page, 'diagnostics', async () => { await fbq(page, '[data-act="about"]').first().click(); await fbq(page, '.modal [data-act="diag"]').click(); await page.waitForTimeout(500); });
  await closeAll(page);
  await step(page, 'edit function', async () => { await el(page, (b, l) => b._fnModal(l), lid); });
  await closeAll(page);
  await step(page, 'delete function dialog', async () => { await el(page, (b, l) => b._deleteFnDialog(l, true), lid); await page.waitForTimeout(600); });
  await closeAll(page);
  // (0.37.0) the lenses: History (its list, and its runs with a row picked) and Versions
  for (const act of ['history', 'versions']) {
    await step(page, act + ' drawer', async () => { await fbq(page, `.tools [data-act="lens"][data-v="${act}"]`).click(); await fbq(page, '.drawer .dhead').waitFor({ timeout: 5000 }); await page.waitForTimeout(700); });
    if (act === 'history') await step(page, 'history, a row picked', async () => {
      await el(page, (b) => { const k = [...b._model.nodes.keys()].find((x) => b._hass.states[x] && !x.includes(':')); b._dbgAdd({ id: 'st:hostile', kind: 'state', t: Date.now() - 1000, key: k, state: 'on', by: { kind: 'user', text: b._boxName(k) } }); b._renderDbg(); });
      await fbq(page, '.drawer .dtl .dbrow[data-id="st:hostile"]').click(); await page.waitForTimeout(500);
      await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="run"]').click(); await page.waitForTimeout(300);
    });
    await closeAll(page);
  }
  for (const key of keys) {
    await step(page, 'tune ' + key, async () => { const ok = await el(page, (b, k) => { const nd = b._model.nodes.get(k); if (!b._canTune(nd)) return false; b._openTune(nd); return true; }, key); if (ok) { await page.waitForTimeout(500); await el(page, (b) => { const t = b._tune.cur && b._tune.cur.items[0]; if (!t || !t.base) return; b._tuneModel(t).fields.forEach((x) => b._tuneExtra(t.key).add(JSON.stringify(x.f.path))); b._tuneDraw(); const m = b._$.drawer.querySelector('.tune [data-act="tune-step"]'); if (m) m.click(); }); await page.waitForTimeout(200); await el(page, (b) => { b._closeMenu(); const a = b._$.drawer.querySelector('.tune [data-act="tune-add"]'); if (a) a.click(); }); await page.waitForTimeout(150); await el(page, (b) => b._closeMenu()); } });
    await closeAll(page);
    await step(page, 'runs ' + key, async () => { await el(page, (b, k) => b._openDebug({ key: k, tab: 'run' }), key); await page.waitForTimeout(350); });
    await closeAll(page);
    await step(page, 'why ' + key, async () => { await el(page, (b, k) => { b._openCause(k); }, key); await page.waitForTimeout(400); });
    await closeAll(page);
    await step(page, 'where used ' + key, async () => { await el(page, (b, k) => { b._openImpact(k); }, key); await page.waitForTimeout(500); });
    await closeAll(page);
    await step(page, 'delete item ' + key, async () => { await el(page, (b, k) => { b._deleteItemDialog(k); }, key); await page.waitForTimeout(400); });
    await closeAll(page);
  }
  // (an edit compared with what is saved: every name a check, a rule and a difference has, and the editor of a rule)
  await step(page, 'compare', async () => {
    const ok = await el(page, async (b, ks) => {
      const k = ks.find((x) => x.startsWith('automation.') && b._model.nodes.get(x) && b._canTune(b._model.nodes.get(x))), now = b._hass.states, ents = Object.keys(now).filter((x) => /^(light|cover|input_boolean|switch)\./.test(x) && b._model.nodes.has(x)).concat(['cover.garage_door']);
      const start = Object.fromEntries(Object.entries(now).slice(0, 250).map(([id, st]) => [id, { state: st.state, attributes: {} }])), other = ents.find((x) => x !== 'cover.garage_door') || 'sun.sun';
      await fbSeed(b, b._data.ui.current, [{ id: 'hx', name: '<img src=x onerror=window.__pwned=1>', at: Date.now(), start: Object.assign(start, { [other]: start[other] || { state: 'on', attributes: {} } }), items: [], steps: [{ op: 'set', id: 'cover.garage_door', state: 'open' }, { op: 'advance', ms: 36e5 }], answers: [], expect: [{ k: 'apart', id: 'cover.garage_door', is: 'open', other, otherIs: (start[other] || { state: 'on' }).state, secs: 0 }] }]);
      b._openTune(b._model.nodes.get(k)); return true;
    }, keys);
    if (!ok) return;
    await until(() => el(page, (b) => (b._tune.cur && b._tune.cur.items[0].base) || null), 8000);
    await el(page, (b) => { const t = b._tune.cur.items[0]; t.draft = Object.assign({}, t.draft, { triggers: [], actions: [] }); b._tuneDraw(); b._cmpOpen(); });
    await until(() => el(page, (b) => { const c = b._$.drawer.querySelector('.cmp'); return (c && c.dataset.phase === 'done') || null; }), 15000);
  });
  await step(page, 'a rule of a check', async () => { await fbq(page, '.drawer [data-act="rules-edit"][data-add="1"]').first().click(); await fbq(page, '.modal .ckrl').first().waitFor(); });
  await closeAll(page);
  await el(page, async (b) => { await fbSeed(b, b._data.ui.current, []); b._tune.drafts.clear(); });
  await step(page, 'fn tune', async () => { await fbq(page, '[data-act="fn-tune"]').first().click(); await page.waitForTimeout(600); });
  await closeAll(page);
  await step(page, 'sandbox', async () => {
    await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
    await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
    await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
    await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000);
  });
  await step(page, 'sandbox after a change', async () => {
    await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
    await fbq(page, '.drawer .sbval-sel').selectOption('open');
    await fbq(page, '.drawer [data-act="sbx-set"]').click();
    await until(() => el(page, (b) => (b._sbx && !b._sbx.busy) || null), 15000); await page.waitForTimeout(600);
  });
  // (0.39.0) what Explore found is all names: of pieces, of what a scenario sets, of what it leaves changed
  await step(page, 'sandbox explore', async () => {
    await fbq(page, '.drawer .sbtabs [data-tab="ex"]').click();
    await fbq(page, '.drawer .sbex [data-act="sbx-explore"]').click();
    await until(() => el(page, (b) => (b._sbx.ex && !b._sbx.ex.running && b._sbx.ex.res) || null), 90000);
  });
  await step(page, 'back to the timeline', async () => { await fbq(page, '.drawer .sbtabs [data-tab="tl"]').click(); });
  await step(page, 'save a check', async () => { await fbq(page, '.drawer .sbrec [data-act="chk-save"]').click(); await fbq(page, '.modal .ckdlg').waitFor(); });
  await closeAll(page);
  await step(page, 'home health', async () => { await el(page, (b) => b._hhOpen && b._hhOpen()); await page.waitForTimeout(2500); });
  await closeAll(page);
  await step(page, 'labels', async () => { await el(page, (b) => b._lmOpen && b._lmOpen()); await page.waitForTimeout(1200); });
  await closeAll(page);
  await step(page, 'snapshots', async () => { await el(page, (b) => b._snapOpen && b._snapOpen()); await page.waitForTimeout(1500); });
  await closeAll(page);
  await step(page, 'replace', async () => { await el(page, (b) => b._repOpen && b._repOpen({ from: 'cover.garage_door' })); await page.waitForTimeout(1200); });
  await closeAll(page);
  await step(page, 'template studio', async () => { await el(page, (b) => b._twOpen({})); await page.waitForTimeout(1000); });
  await closeAll(page);
  await step(page, 'explain', async () => { await el(page, (b) => b._txOpen({})); await page.waitForTimeout(800); });
  await closeAll(page);
  await step(page, 'notification builder', async () => { await el(page, (b) => b._bldNew()); await page.waitForTimeout(800); });
  await closeAll(page);
  await step(page, 'recipes gallery', async () => { await el(page, (b) => b._rcpGallery()); await page.waitForTimeout(600); });
  await closeAll(page);
  await step(page, 'problems', async () => { await el(page, (b) => b._openProblems()); await page.waitForTimeout(600); });
  await closeAll(page);
  await step(page, 'list', async () => { await el(page, (b) => { b._data.ui.list = true; b._renderList(); }); await fbq(page, '.lfind').first().click(); const fi = fbq(page, '.palin').first(); await fi.fill('gar', { timeout: 1500 }).catch(() => {}); await page.waitForTimeout(500); await page.keyboard.press('Escape'); });
  const shown = await el(page, (b) => { let c = 0; const w = document.createTreeWalker(b.shadowRoot, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) if (t.textContent.includes('<xss-')) c++; return c; });
  const hits = await made(page);
  // the detector itself: an element put in on purpose is seen
  await el(page, (b) => { const d = document.createElement('div'); d.innerHTML = '<xss-99999 a="1">'; b.shadowRoot.appendChild(d); });
  await page.waitForTimeout(100);
  check('H1 the tour shows the names (as text) and the detector sees an element made on purpose', shown >= 5 && (await made(page)).length === hits.length + 1, { shown });
  check('H1 no name became an element, in any view of the tour', hits.length === 0, hits);
  check('H1 nothing is shown escaped twice', Object.keys(seen.twice).length === 0, seen.twice);
  check('H1 no errors on the tour', Object.keys(seen.errors).length === 0, seen.errors);
  await ctx.close();
});

const PAY = ` &"'><xss-1 a="1">`;
const addAuto = async (f, id, cfg, label) => { f.autos[id] = Object.assign({ id }, cfg); await f._automationSaved(id); const e = [...f.entities.values()].find((x) => x.unique_id === id); if (label) { e.labels = [label]; await f.emit('entity_registry_updated', { action: 'update', entity_id: e.entity_id, changes: { labels: true } }); } return e.entity_id; };
const els = (page) => el(page, (b) => [...b.shadowRoot.querySelectorAll('*')].filter((e) => /^xss-/i.test(e.tagName)).map((e) => (e.parentElement ? e.parentElement.outerHTML : '').slice(0, 160)));
const words = (page, sel) => el(page, (b, s) => [...b.shadowRoot.querySelectorAll(s)].map((e) => e.textContent), sel);

T_('hostile names: the buttons that showed a name as markup', async ({ browser, fake: f }) => {
  const { page, ctx } = await freshBoard(browser, { reset: false, viewport: { width: 1400, height: 880 } });
  page.allowFail = [/./];
  await importAll(page);
  const lid = await openFn(page, /garage/i);
  // Problems: an automation of the function calls an action that doesn't exist (its row's first button is "Edit {name}")
  const bad = await addAuto(f, 'hx0', { alias: 'Gone' + PAY, triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'hx_nothing.do_it', target: { entity_id: 'cover.garage_door' } }] }, lid);
  await until(() => el(page, (b) => (b._model && (b._model.problems || []).length >= 1) || null), 15000);
  await el(page, (b) => { b._openProblems(); });
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 8000 });
  const pw = await words(page, '.drawer [data-act="prob-open"]');
  check('H2 Problems: "Edit {name}" shows the name as text', (await els(page)).length === 0 && pw.some((t) => t.includes('<xss-1')), { pw, made: await els(page), bad });
  await el(page, (b) => b._closeDrawer());
  // Home health: two automations outside any function with one cause and opposite commands; one naming what's gone
  await addAuto(f, 'hx1', { alias: 'Hall on' + PAY, triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.hx' } }] });
  await addAuto(f, 'hx2', { alias: 'Hall off' + PAY, triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.hx' } }] });
  await addAuto(f, 'hx3', { alias: 'Broken' + PAY, triggers: [{ trigger: 'state', entity_id: 'sensor.hx_gone', to: 'on' }], actions: [{ action: 'input_boolean.turn_off', target: { entity_id: 'input_boolean.hx_gone2' } }] });
  await f.setState('input_boolean.hx', 'off', { friendly_name: 'HX' });
  await f.idle(600);
  await el(page, (b) => { b._hhOpen(); });
  await until(() => el(page, (b) => (b._hh && b._hh.res) || null), 20000);
  await page.waitForTimeout(600);
  const res = await el(page, (b) => ({ conflicts: b._hh.res.conflicts.length, broken: b._hh.res.broken.length }));
  // (each row's ways to Edit are in its menu, by name)
  const hw = [];
  for (const sec of ['conf', 'cfg']) {
    await el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"] [data-act="hh-more"]`); if (x) x.click(); }, sec);
    hw.push(...await el(page, (b) => [...b.shadowRoot.querySelectorAll('.menu button')].map((x) => x.textContent.trim()).filter((t) => t.includes('<xss-1')).slice(0, 1)));
    if ((await els(page)).length) hw.push('made: ' + sec);
    await page.keyboard.press('Escape');
  }
  check('H2 Home health: a conflict\'s and a broken config\'s "Edit {name}" show the name as text', res.conflicts >= 1 && res.broken >= 1 && (await els(page)).length === 0 && hw.length === 2 && hw.every((t) => /^Edit .*<xss-1/.test(t)), { res, hw, made: await els(page) });
  await el(page, (b) => b._pageToBoard());
  // Why?: the chip for an item in another function, whose label has markup in its name
  const other = f.labels.find((l) => l.label_id !== lid);
  other.name += PAY;
  await f.emit('label_registry_updated', { action: 'update', label_id: other.label_id });
  await until(() => el(page, (b, l) => /xss/.test(b._fnName(l)) || null, other.label_id), 15000);
  const item = [...f.entities.values()].find((e) => (e.labels || []).includes(other.label_id) && /^automation\./.test(e.entity_id)).entity_id;
  const chip = await el(page, (b, k) => { const d = document.createElement('div'); d.innerHTML = b._causeWhere(k).join(''); return { made: d.querySelectorAll('*').length - d.querySelectorAll('button, ha-icon, span').length, text: d.textContent }; }, item);
  check('H2 Why?: "In {function}" shows the function\'s name as text', chip.made === 0 && chip.text.includes('<xss-1'), chip);
  // Tune: a step's data has a template under a key with markup ("Explain {key}")
  const eid = await addAuto(f, 'hx4', { alias: 'Keyed', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'notify.notify', data: { ['msg' + PAY]: '{{ states("cover.garage_door") }}', message: 'x' } }] }, lid);
  await until(() => el(page, (b, id) => (b._model && b._model.nodes.has(id)) || null, eid), 15000);
  await f.idle(500);
  await el(page, (b, id) => b._openTune(b._model.nodes.get(id)), eid);
  await fbq(page, '.drawer .tune').first().waitFor({ timeout: 8000 });
  await page.waitForTimeout(400);
  // (0.37.0) Explain is in the step's menu
  await el(page, (b) => { for (const x of b._$.drawer.querySelectorAll('.tune [data-act="tune-step"]')) { x.click(); if (b._menuEl && b._menuEl.querySelector('[data-act="tune-tpl"]')) return; b._closeMenu(); } });
  const tw = await words(page, '.menu [data-act="tune-tpl"]');
  check('H2 Tune: "Explain {key}" shows the key as text', (await els(page)).length === 0 && tw.some((t) => t.includes('<xss-1')), { tw, made: await els(page) });
  await ctx.close();
});
// ---------- the monkey: a seeded walk over everything that has a data-act ----------
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// one step, in the page: returns what it did
function monkeyStep(b, [r1, r2, r3, text]) {
  const root = b.shadowRoot;
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && !e.closest('[hidden]'); };
  const SKIP = new Set(['hamenu', 'stale-reload', 'mode-go', 'about-docs']);
  // what's on top takes the clicks: a menu, else the dialog, else everything
  const menu = root.querySelector('.menu:not([hidden])'), modal = b._$.modal && !b._$.modal.hidden ? b._$.modal : null;
  const scope = (r1 < 0.85 && menu && vis(menu)) ? menu : (r1 < 0.9 && modal) ? modal : root;
  if (r1 > 0.97) { root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 'Escape'; }
  if (r1 > 0.94 && b._model) { const ks = [...b._model.nodes.keys()]; const k = ks[Math.floor(r2 * ks.length)]; b._select(k); return 'select ' + k; }
  if (r2 < 0.14) {
    const ins = [...scope.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), textarea')].filter(vis);
    if (ins.length) { const i = ins[Math.floor(r3 * ins.length)]; const v = i.type === 'number' ? String(Math.floor(r3 * 500) - 20) : i.type === 'time' ? '07:30' : i.type === 'date' ? '2026-12-01' : (r3 < 0.25 ? '' : text); try { i.value = v; } catch (e) { /* a field that takes no such value */ } i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return 'type ' + (i.className || i.name || i.type) + ' = ' + v.slice(0, 12); }
  }
  if (r2 < 0.22) {
    const sels = [...scope.querySelectorAll('select')].filter(vis);
    if (sels.length) { const x = sels[Math.floor(r3 * sels.length)]; if (x.options.length) { x.selectedIndex = Math.floor(r1 * 1000) % x.options.length; x.dispatchEvent(new Event('input', { bubbles: true, composed: true })); x.dispatchEvent(new Event('change', { bubbles: true, composed: true })); return 'pick ' + x.className + ' = ' + x.value; } }
    const cbs = [...scope.querySelectorAll('input[type=checkbox], input[type=radio]')].filter(vis);
    if (cbs.length) { const c = cbs[Math.floor(r3 * cbs.length)]; c.click(); return 'tick ' + (c.className || c.name || c.dataset.act || ''); }
  }
  const acts = [...scope.querySelectorAll('[data-act]')].filter((e) => vis(e) && !SKIP.has(e.dataset.act) && e.tagName !== 'A' && e.getAttribute('aria-busy') !== 'true');
  if (!acts.length) return 'nothing to click';
  const a = acts[Math.floor(r3 * acts.length)];
  const d = Object.entries(a.dataset).filter(([k]) => k !== 'act').map(([k, v]) => k + '=' + String(v).slice(0, 24)).join(',');
  if (typeof a.click === 'function') a.click(); else a.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
  return 'click ' + a.dataset.act + (d ? ' {' + d + '}' : '');
}


for (const seed of (process.env.FB_MONKEY || '').split(',').filter(Boolean).map(Number)) {
  test('hostile names: a monkey (seed ' + seed + ')', async ({ browser }) => {
    test.setTimeout(20 * 60 * 1000);
    const { page, ctx, f } = await hostileBoard(browser);
    await page.addInitScript(() => { window.confirm = () => true; window.alert = () => {}; window.prompt = () => 'p'; window.open = () => null; });
    await page.evaluate(() => { window.confirm = () => true; window.alert = () => {}; window.prompt = () => 'p'; window.open = () => null; });
    await importAll(page);
    await openFn(page, /garage/i).catch(() => null);
    const rnd = rng(seed), steps = +(process.env.FB_MONKEY_STEPS || 600), trail = [], found = [];
    for (let i = 0; i < steps; i++) {
      let did;
      try { did = await el(page, monkeyStep, [rnd(), rnd(), rnd(), 'T' + i + ' &"\'><xss-' + (90000 + i) + ' a="1">']); } catch (e) { did = 'step threw: ' + String(e.message).split('\n')[0].slice(0, 160); }
      trail.push(i + ' ' + did);
      await page.waitForTimeout(60);
      if (i % 5 === 4) await f.idle(150, 2500);
      const errs = page.logs.splice(0).filter((x) => !/^reported: /.test(x)), rej = await page.evaluate(() => (window.__rej || []).splice(0)).catch(() => []);
      if (errs.length || rej.length) found.push({ i, errs: errs.map((x) => x.slice(0, 300)), rej, trail: trail.slice(-6) });
      if (!(await page.evaluate(() => !!document.querySelector('functions-board')).catch(() => false))) { found.push({ i, what: 'the board left the page', trail: trail.slice(-6) }); break; }
    }
    await f.idle(600, 8000);
    const hits = await made(page);
    check(`H3 monkey ${seed}: no name (or anything typed) became an element`, hits.length === 0, { hits, last: trail.slice(-8) });
    check(`H3 monkey ${seed}: nothing thrown and left uncaught`, found.length === 0, found.slice(0, 4));
    f.unknown.length = 0;
    await ctx.close();
  });
}

test.afterAll(() => done());
