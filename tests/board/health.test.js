// Home health, and templates not true in a while.
const { test } = require('./fixtures');
const { ws, svc, states, fbq, until, suite, openFn } = require('./helpers');
const { imported, el, toastSaid, holds, look } = require('./common');
const { check, done } = suite('board-health');

// 0.24.0 the Key only explains the board's marks; what it shows (outside items, suggestions, Node-RED flows) is in
// Layout → Show, as switches in the menu; Node-RED switched on and not read says why at once, with the way in
test('0.25.0 Home health: check every function, conflicts, helpers nothing uses, configuration and runs', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  // two automations that start from the same motion and pull one lamp two ways; a usual pair (on, then off later)
  const st = (entity_id, to) => ({ trigger: 'state', entity_id, to });
  const lamp = (svc) => ({ action: 'light.' + svc, target: { entity_id: 'light.hh_lamp' } });
  fake.autos.hh_on = { alias: 'HH lamp on', triggers: [st('binary_sensor.hh_motion', 'on')], actions: [lamp('turn_on')] };
  fake.autos.hh_night = { alias: 'HH night', triggers: [st('binary_sensor.hh_motion', 'on')], actions: [lamp('turn_off')] };
  fake.autos.hh_off = { alias: 'HH lamp off', triggers: [st('binary_sensor.hh_motion', 'off')], actions: [lamp('turn_off')] };
  for (const id of ['hh_on', 'hh_night', 'hh_off']) await fake._automationSaved(id);
  await fake.setState('light.hh_lamp', 'off', { friendly_name: 'HH lamp' });
  await fake.setState('binary_sensor.hh_motion', 'off', { friendly_name: 'HH motion' });
  // a helper nothing uses, one only a dashboard shows
  await fake.setState('input_boolean.hh_forgotten', 'off', { friendly_name: 'HH forgotten' });
  await fake.setState('input_boolean.hh_on_dash', 'off', { friendly_name: 'HH on a dashboard' });
  fake.dashCfgs = { '': { views: [{ cards: [{ type: 'tile', entity: 'input_boolean.hh_on_dash' }] }] } };
  // an automation set up in YAML without an id, and one whose last kept run ended in an error
  await fake.setState('automation.hh_yaml', 'on', { friendly_name: 'HH from YAML' });
  fake.autoByEntity['automation.hh_yaml'] = { alias: 'HH from YAML', triggers: [], actions: [] };
  const t = (start, exec, error) => ({ domain: 'automation', item_id: 'hh_off', run_id: start, state: 'stopped', script_execution: exec, timestamp: { start, finish: start }, ...(error ? { error } : {}) });
  fake.traces = [t('2026-12-12T10:00:00Z', 'finished'), t('2026-12-12T11:00:00Z', 'error', 'Light not reachable')];
  // the garage has two saved checks: one passes, one doesn't (each with the sun it reads captured, as a check saved
  // from a run has since 0.37.2: what it didn't capture makes it unsure)
  await el(page, (b, label) => fbSeed(b, label, [
    { id: 'hhok', name: 'Door left open starts the timer', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'active' }] },
    { id: 'hhbad', name: 'Expects the wrong thing', at: Date.now(), start: { 'sun.sun': b._hass.states['sun.sun'], 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], answers: [], steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: 'cover.garage_door', state: 'open' }], expect: [{ k: 'state', id: 'timer.garage_open', state: 'idle' }] },
  ]), garage);
  await el(page, (b) => b._renderList());
  // (answers and events can come late: the board has heard of everything above before Home health reads it)
  await until(() => el(page, (b) => ['automation.hh_lamp_on', 'automation.hh_night', 'automation.hh_lamp_off', 'automation.hh_yaml', 'input_boolean.hh_forgotten', 'input_boolean.hh_on_dash', 'light.hh_lamp'].every((k) => b._hass.states[k]) && ['automation.hh_lamp_on', 'automation.hh_night', 'automation.hh_lamp_off'].every((k) => b._entMap.has(k)) || null), 20000);

  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const conf = await text('conf');
  check('0.25.0 Home health: two automations starting from the same motion and pulling the lamp two ways are a conflict', /HH lamp gets opposite commands when HH motion changes to on/.test(conf) && /HH lamp on turns it on/.test(conf) && /HH night turns it off/.test(conf), conf);
  check('0.25.0 ... the usual on and off from different causes isn\'t', !/HH lamp off/.test(conf), conf);
  const orph = await text('orph');
  check('0.25.0 a helper nothing uses is listed, saying what was looked through', /HH forgotten/.test(orph) && /dashboard/.test(orph) && /you may still use it by hand/.test(orph), orph);
  check('0.25.0 ... one a dashboard shows isn\'t', !/HH on a dashboard/.test(orph), orph);
  check('0.25.0 ... and nothing in it says safe to remove', !/safe to remove/i.test(orph), orph);
  const cfg = await text('cfg');
  check('0.25.0 configuration: an automation set up in YAML without an id', /HH from YAML is set up in YAML without an id/.test(cfg), cfg);
  const runs = await text('runs');
  check('0.25.0 runs: the last kept run ended in an error, with what it said', /HH lamp off's last run ended in an error: Light not reachable/.test(runs), runs);

  // check every function: progress, then the function that needs a look
  check('0.25.0 Check every function: offered for the functions with saved checks', /Check 1 function/.test(await text('run')), await text('run'));
  await fbq(page, '.page [data-act="hh-run"]').click();
  await until(() => el(page, (b) => (b._hh && b._hh.run && b._hh.run.end) || null), 20000);
  const run = await text('run');
  check('0.25.0 ... the garage needs a look: one check failed', /1 function had a check fail/.test(run) && /Garage/.test(run) && /1 check failed/.test(run), run);
  const stored = await until(async () => { const x = await fake.ws({ type: 'functions_board/checks', label: garage }); return x.results && x.results.hhbad ? x.results : null; }, 5000).catch(() => null);
  check('0.39.0 what each check came to is kept by the integration, for every board, with the Home Assistant version it ran on', !!stored && stored.hhbad.how === 'failed' && stored.hhok.how === 'ok' && !!stored.hhok.ha && !(await el(page, (b) => 'healthRun' in b._data.ui)), stored);
  check('0.25.0 ... and the failure is on the garage\'s Problems too', await el(page, (b, l) => b._checkProblems(l).some((p) => p.kind === 'c_failed'), garage));
  // (0.39.0b10) the row says which check and why, and leads to it: open and in sight among the function's checks, with the way back
  const runTop = await el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="run"]'), r = x.querySelector('.rsr'); return { first: r ? r.textContent.replace(/\s+/g, ' ').trim() : '', act: r ? r.querySelector('.rst').dataset : {} }; });
  check('0.39.0b10 the failed check is named on its function\'s row, with what came of it', /^Garage ?1 check failed: Expects the wrong thing\. Garage open timer should end idle; it ended active\./.test(runTop.first) && runTop.act.item === 'hhbad', runTop);
  await fbq(page, '.page .fbsec[data-key="run"] [data-act="go"]').click();
  const into = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.ckr[data-key="ck-hhbad"], .rsr[data-key="ck-hhbad"]'), d = b._$.drawer.getBoundingClientRect(), q = x && x.getBoundingClientRect(); return x && b._dw.is('checks') && !b._page ? { open: x.classList.contains('open'), seen: q.top >= d.top && q.bottom <= d.bottom + 1, back: (b._$.drawer.querySelector('.dhead [data-act="go-back"]') || { getAttribute: () => '' }).getAttribute('aria-label') } : null; }), 8000).catch(() => null);
  check('0.25.0 ... and it opens from there: on the function\'s checks, that one open and in sight, with the way back named', !!into && into.open && into.seen && into.back === 'Back to Home health', into);

  // (0.37.0) Home says it too: the garage's card with its check to look at, and Home health's counts as ways in
  check('0.37.0 leaving the page for the function ended its look', await el(page, (b) => !b._hh && !b._page));
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home' && b._$.page.querySelector('.hlook')) || null), 5000);
  const hm = await el(page, (b, l) => { const c = b._$.page.querySelector(`.hcard[data-fn="${l}"]`), n = c.closest('.hcardw').querySelector('.hneed'); return { first: c.querySelector('.hcn').textContent, need: n ? n.querySelector('span').textContent : '', red: !!n && n.classList.contains('t-red'),
    look: b._$.page.querySelector('.hlook').textContent.replace(/\s+/g, ' '), tags: [...b._$.page.querySelectorAll('.hlook .hlk')].map((x) => [x.dataset.v, x.textContent]) }; }, garage);
  check('0.37.0 Home: the function whose check failed says so on its card (0.39.0b10: as a failed check, not as a problem)', /Garage/.test(hm.first) && hm.need === '1 of 2 checks failed' && hm.red, hm);
  check('0.37.0 the last run\'s time is said as a time of this year (it read milliseconds as seconds: the year 58924)', !/\d{5}/.test(run) && /[Cc]hecked/.test(run), run);
  check('0.37.0 Home: its line across the home has Home health\'s counts from the look just made, each a way into its section',
    hm.tags.some(([k, t]) => k === 'conf' && /^\d+ conflicts?$/.test(t)) && !/without the templates/.test(hm.look), hm);
  await fbq(page, '.page .hlook .hlk[data-v="runs"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'health' && b._hh && b._hh.res) || null), 20000);
  const tab = await el(page, (b) => ({ at: location.pathname, sel: (b._$.page.querySelector('.hhtabs [aria-selected="true"]') || {}).dataset, shown: [...b._$.page.querySelectorAll('.hhpanel:not([hidden])')].map((x) => x.dataset.key),
    title: b._$.title.textContent.trim(), tabs: b._$.page.querySelectorAll('.hhtabs [role="tab"]').length, last: [...b._$.page.querySelectorAll('.hhtabs [role="tab"]')].pop().textContent.trim(), fits: b._$.page.querySelector('.hhtabs').scrollWidth <= b._$.page.querySelector('.hhtabs').clientWidth + 1 }));
  check('0.37.0 a count on Home opens Home health on that section: its address, its tab chosen, only its section in sight',
    tab.at === '/functions/-/health/runs' && tab.sel && tab.sel.v === 'runs' && tab.shown.join() === 'runs' && tab.title === 'Home health', tab);
  check('0.39.0b10 the sections with something in them are tabs, and the rest are one tab at the end, by how many', tab.tabs > 1 && tab.tabs < 9 && /^Nothing found in \d more$/.test(tab.last) && tab.fits, tab);
  const hist = await page.evaluate(() => history.length);
  await fbq(page, '.page .hhtabs [data-v="orph"]').click();
  await until(() => el(page, (b) => (b._page.parts[0] === 'unused') || null), 5000);
  const tab2 = await el(page, (b) => ({ at: location.pathname, shown: [...b._$.page.querySelectorAll('.hhpanel:not([hidden])')].map((x) => x.dataset.key), kept: !!(b._hh && b._hh.res) }));
  check('0.37.0 a section\'s address is a word, not the board\'s own short name for it', tab2.at === '/functions/-/health/unused' && !/orph/.test(tab2.at), tab2.at);
  check('0.37.0 another tab is another address in the same place in history, with the look kept (nothing read again)',
    tab2.at === '/functions/-/health/unused' && tab2.shown.join() === 'orph' && tab2.kept && (await page.evaluate(() => history.length)) === hist, { tab2, hist });
  await page.goBack();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 8000);
  check('0.37.0 Back from Home health is Home, and its look is let go', await el(page, (b) => !b._hh && location.pathname === '/functions'));
  await openFn(page, /garage/i);

  // Home Assistant updated since: the Tools button says so
  check('0.25.0 the Tools button is quiet while the version is the same', await el(page, (b) => !b._$.list.querySelector('[data-act="hh-open"].hhstale')));
  await el(page, (b, l) => { b._chkConfs.clear(); Object.values(b._sync.results[l]).forEach((x) => { x.ha = '2020.1.0'; }); b._renderList(); }, garage);
  check('0.25.0 ... and marked, saying why, once Home Assistant was updated', await el(page, (b) => { const x = b._$.list.querySelector('[data-act="hh-open"].hhstale'); return !!x && /updated/.test(x.textContent + x.title); }));
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  check('0.25.0 ... and the dialog says from what to what', /updated from 2020.1.0 to/.test(await text('run')), await text('run'));
  // Cancel stops after the function in hand (the other functions get a check each, so there's more to do)
  await el(page, async (b, g) => { for (const l of b._data.functions.filter((x) => x !== g)) await fbSeed(b, l, [{ id: 'hhmore', name: 'Time passes', at: Date.now(), start: {}, items: [], answers: [], steps: [{ op: 'advance', ms: 1000 }], expect: [{ k: 'notran', id: 'automation.garage_left_open' }] }]); }, garage);
  await el(page, (b) => { b._hhRun(); b._hhRunStop(); });
  await until(() => el(page, (b) => (b._hh && b._hh.run && b._hh.run.end) || null), 20000);
  check('0.25.0 Cancel stops after the function in hand, and says so', /Canceled after 1 of 3/.test(await text('run')) && await el(page, (b) => b._hh.run.cancelled), await text('run'));
  // a conflict row's other side is in its ⋮, above the dialog; choosing it opens Home Assistant's editor
  await fbq(page, '.page .fbsec[data-key="conf"] [data-act="hh-more"]').click();
  // (0.39.0: both sides are in it, now that the row's own buttons are Look into it and It's meant)
  await fbq(page, '.menu [data-act="hh-edit"][data-key="automation.hh_night"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => (b._$.modal.hidden && b._dw.state && b._dw.state.mode === 'frame') || null), 5000);
  const opened = await el(page, (b) => (b._dw.state && b._dw.state.url) || JSON.stringify({ hidden: b._$.modal.hidden, st: b._dw.state, menu: !!b._menuEl }));
  check('0.25.0 a row\'s ⋮ opens above the dialog, and Edit there opens Home Assistant\'s editor for that side', /\/config\/automation\/edit\/hh_night$/.test(String(opened)), opened);
  // (0.37.0rc3: Home health is a page now, so the rule for a menu opened from a dialog is asked of a dialog)
  const over = await el(page, (b) => { const m = b._$.modal, was = [m.hidden, m.innerHTML]; m.hidden = false; m.innerHTML = '<div class="dlg"><button class="x">x</button></div>'; b._menu(m.querySelector('.x'), [{ act: 'close', text: 'x' }]);
    const r = { z: +getComputedStyle(b._menuEl).zIndex, zm: +getComputedStyle(m).zIndex }; b._closeMenu(); m.innerHTML = was[1]; m.hidden = was[0]; return r; });
  check('0.25.0 a menu opened from inside a dialog is drawn above it', over.z > over.zm, over);
  check('0.25.0 Home health: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.39.0b8: every row can be dismissed, as a function's problem can, and brought back; and what a phone shows
test('0.39.0 Home health: a row dismissed counts nowhere, on every board; and the sections on a phone', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.setState('automation.hd_yaml', 'on', { friendly_name: 'HD from YAML' });
  fake.autoByEntity['automation.hd_yaml'] = { alias: 'HD from YAML', triggers: [], actions: [] };
  await fake.setState('input_boolean.hd_a', 'off', { friendly_name: 'HD by hand' });
  await fake.setState('input_boolean.hd_b', 'off', { friendly_name: 'HD other' });
  fake.aside = {};
  // (what it finds is of what the page knows as it looks: under jitter it was opened before these had come)
  await until(() => el(page, (b) => (['automation.hd_yaml', 'input_boolean.hd_a', 'input_boolean.hd_b'].every((id) => b._hass.states[id]) ? true : null)), 5000);
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await until(() => el(page, (b) => (b._hh && b._hh.res && b._hh.res.tpl && b._hh.res.attr) || null), 20000);
  const sec = (k) => el(page, (b, key) => { const x = b._$.page.querySelector(`.fbsec[data-key="${key}"]`), d = x && x.querySelector(`.fbfold[data-key^="dis-"]`); return x ? { n: +x.querySelector('h4 .hhn').textContent, rows: [...x.querySelectorAll(':scope > .fbrow')].map((r) => r.textContent.replace(/\s+/g, ' ')), dis: d ? { says: d.querySelector('summary').textContent, rows: [...d.querySelectorAll('.fbrow')].map((r) => r.textContent.replace(/\s+/g, ' ')) } : null } : null; }, k);
  const o0 = await sec('orph'), c0 = await sec('cfg'), any = o0.rows.concat(c0.rows);
  check('0.39.0b8 every row of Home health has a Dismiss', any.length >= 3 && any.every((r) => /Dismiss/.test(r)) && !o0.dis, { o0, c0 });
  // with no saved check in the home, Check every function is the last thing on the page
  const run = await el(page, (b) => { const l = [...b._$.page.querySelectorAll('.hhbody > *')]; return { i: l.findIndex((x) => x.dataset.key === 'run'), n: l.length }; });
  check('0.39.0b8 with no saved checks yet, Check every function is at the end', run.n > 2 && run.i === run.n - 1, run);
  await fbq(page, '.page .hhtabs [data-v="orph"]').click();
  await fbq(page, '.page .fbsec[data-key="orph"] > .fbrow').filter({ hasText: 'HD by hand' }).locator('[data-act="hh-dis"]').click();
  const o1 = await until(async () => { const v = await sec('orph'); return v.dis ? v : null; }, 5000).catch(() => null) || await sec('orph');
  const kept = Object.entries(fake.aside);
  check('0.39.0b8 dismissed: out of its section and its count, under a fold that says how many, with Bring back; the other stays', o1.n === o0.n - 1 && !o1.rows.some((r) => /HD by hand/.test(r)) && o1.rows.some((r) => /HD other/.test(r)) && o1.dis && o1.dis.says === '1 dismissed' && /HD by hand.*Bring back/.test(o1.dis.rows[0]), o1);
  check('0.39.0b8 ... kept by the integration, by whose it is and what was found', kept.length === 1 && /^found:[a-z0-9]+\|input_boolean\.hd_a$/.test(kept[0][0]) && kept[0][1].level === 'meant', kept);
  check('0.39.0b8 ... and Home counts one less', await el(page, (b, n) => b._hhSummary().n.orph === n, o0.n - 1));
  // the page read anew has it dismissed still; Bring back, and Undo of that
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await until(() => el(page, (b) => (b._hh && b._hh.res) || null), 20000);
  const o2 = await until(async () => { const v = await sec('orph'); return v && v.dis ? v : null; }, 8000).catch(() => null);
  check('0.39.0b8 ... and it is still dismissed the next time the page is read', !!o2 && o2.n === o0.n - 1, o2);
  await el(page, (b) => { b._$.page.querySelector('.fbfold[data-key="dis-orphans"]').open = true; });
  await fbq(page, '.page .fbfold[data-key="dis-orphans"] [data-act="hh-undis"]').click();
  const o3 = await until(async () => { const v = await sec('orph'); return v && !v.dis ? v : null; }, 5000).catch(() => null) || await sec('orph');
  check('0.39.0b8 Bring back: listed and counted again, where it was', o3.n === o0.n && JSON.stringify(o3.rows) === JSON.stringify(o0.rows) && !Object.keys(fake.aside).length, o3);
  // a phone: the sections with something in them, one under another; the empty ones named in one line that opens
  await page.setViewportSize({ width: 412, height: 900 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  await el(page, (b) => b._hhOpen());
  await until(() => el(page, (b) => (b._hh && b._hh.res && b._hh.res.tpl && b._hh.res.attr && b._hh.res.truth) || null), 20000);
  const ph = await el(page, (b) => { const box = b._$.page.querySelector('.hhbody'), seen = [...box.children].filter((x) => x.classList.contains('fbsec')), f = box.querySelector('.hhclear'); return { tabs: !!b._$.page.querySelector('.hhtabs'), shown: seen.map((x) => [x.dataset.key, x.offsetHeight > 0, !!x.querySelector('h4').offsetHeight]), n: b._hhSummary().n, says: f ? f.querySelector('summary').textContent : '', in: f ? [...f.querySelectorAll(':scope > .hhempty > .fbsec')].map((x) => x.dataset.key) : [], open: !!f && f.open }; });
  const has = ['conf', 'logic', 'tpl', 'gone', 'orph', 'cfg', 'runs', 'park'].filter((k) => ph.n[k] !== 0), not = ['conf', 'logic', 'tpl', 'gone', 'orph', 'cfg', 'runs', 'park'].filter((k) => ph.n[k] === 0);
  check('0.39.0b8 on a phone every section with something in it is there, under its name, with no tabs', !ph.tabs && has.length >= 2 && ph.shown.filter(([k]) => k !== 'run').map(([k]) => k).sort().join() === has.slice().sort().join() && ph.shown.every(([, a, h]) => a && h), ph);
  check('0.39.0b8 ... and those looked at with nothing in them are named in one line, closed, and are inside it', /^Nothing found in \d+ more/.test(ph.says) && !ph.open && ph.in.slice().sort().join() === not.slice().sort().join() && not.length >= 2, ph);
  // an address of a section that has nothing opens that line on it
  await el(page, (b, k) => b._hhOpen(k), not[0]);
  const to = await until(() => el(page, (b, k) => { const f = b._$.page.querySelector('.hhclear'), x = f && f.querySelector(`.fbsec[data-key="${k}"]`); return x && f.open ? { h: x.offsetHeight, top: x.getBoundingClientRect().top } : null; }, not[0]), 20000).catch(() => null);
  check('0.39.0b8 ... which opens on one an address names', !!to && to.h > 0 && to.top < 900, to);
  check('0.39.0b8 Home health\'s dismissals: no errors', page.logs.length === 0, page.logs);
});

// 0.34.0: Home health catches more. What can't work as written
// (a state a cover is never in, an action handed another kind of entity, a trigger ID no trigger has), every template's
// traps (Template Studio's, read by Home Assistant's Jinja; Explain opens on the one found), what reads something that's
// gone (a group's member, a dashboard's card) and a blueprint nothing uses
test('0.34.0 Home health: what can\'t work as written, templates, what reads what\'s gone, unused blueprints', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.setState('sensor.t', '25', { friendly_name: 'T' });
  // (0.38.0rc13) and a blueprint nothing is made from; the one the home's motion light is made from isn't one of them
  fake.blueprints = { 'hg/unused.yaml': { metadata: { name: 'HG unused', domain: 'automation', input: {} } } };
  fake.autos.hg_a = { alias: 'HG door', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'opened', id: 'door' }],
    conditions: [{ condition: 'trigger', id: 'gate' }], actions: [{ action: 'input_number.set_value', target: { entity_id: 'number.hg_level' }, data: { value: 3 } }, { action: 'light.turn_on', target: { entity_id: 'light.hg_gone' } }] };
  fake.autos.hg_t = { alias: 'HG warm', triggers: [{ trigger: 'template', value_template: "{{ states('sensor.t') > 20 }}" }], actions: [] };
  for (const id of ['hg_a', 'hg_t']) await fake._automationSaved(id);
  fake.autos.hg_l1 = { alias: 'HG lone', triggers: [{ trigger: 'state', entity_id: 'sensor.hg_nowhere' }], actions: [] };
  await fake._automationSaved('hg_l1');
  await fake.setState('group.hg_lights', 'on', { friendly_name: 'HG lights', entity_id: ['light.bed_light', 'light.hg_gone', 'light.hg_lone'] });
  fake.dashCfgs = { '': { views: [{ cards: [{ type: 'tile', entity: 'sensor.hg_old_sensor' }, { type: 'tile', entity: 'light.bed_light' }] }] } };
  await until(() => el(page, (b) => (b._hass.states['automation.hg_door'] && b._hass.states['automation.hg_warm'] && b._hass.states['group.hg_lights']) || null), 20000);

  await fbq(page, '.lnav [data-act="hh-open"]').click();
  await fbq(page, '.page .hhdlg .fbsec[data-key="logic"]').waitFor({ state: 'attached', timeout: 20000 });
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const logic = await text('logic');
  check('0.34.0 a state a cover is never in, with the one it likely meant', /HG door waits for Garage Door to be "opened": did you mean "open"\?/.test(logic), logic);
  check('0.34.0 ... an action handed another kind of entity', /input_number\.set_value is handed .*a number entity, so it does nothing there/.test(logic), logic);
  check('0.34.0 ... a condition for a trigger ID none of its triggers has', /trigger ID "gate", which none of its triggers has/.test(logic), logic);
  const tpl = await until(async () => { const x = await text('tpl'); return /HG warm/.test(x) ? x : null; }, 20000);
  check('0.34.0 every template read by Home Assistant\'s Jinja: a state compared with a number is found', /HG warm/.test(tpl) && /text/.test(tpl), tpl);
  const gone = await text('gone');
  check('0.34.0 what reads something that\'s gone: a group\'s member, a dashboard\'s card', /The group HG lights has a member that's gone ?light\.hg_lone/.test(gone) && /light\.hg_gone/.test(gone) && /shows an entity that's gone/.test(gone) && /sensor\.hg_old_sensor/.test(gone) && !/light\.bed_light/.test(gone), gone);
  // (0.39.0b12, an outside audit: B15) with an automation that couldn't be read, none found is none found in what was read
  const part = await el(page, (b) => {
    const was = b._hh.res, look = (looked) => { b._hh.res = Object.assign({}, was, { gone: [], lost: [], looked: Object.assign({}, was.looked, { logic: 4, read: 4, complete: true, helpersMissed: false, srcUnread: 0, dashMissed: 0 }, looked) }); const d = document.createElement('div'); d.innerHTML = b._hhGoneSec(); return d.textContent.replace(/\s+/g, ' ').trim(); };
    try { return { some: look({ read: 3, complete: false }), all: look({}) }; } finally { b._hh.res = was; }
  });
  check('0.39.0b12 (B15) what\'s gone, with one configuration unread: that is said, and never "nothing"', /Couldn't be read: 1 automation or script\./.test(part.some) && /Nothing found in what could be read\./.test(part.some) && !/No scene, helper or dashboard/.test(part.some) && /No scene, helper or dashboard names anything that's gone/.test(part.all) && !/Couldn't be read/.test(part.all), part);
  // (0.39.0b11) one that is named in several places is one row, first, with all of them; and it is out of their own rows
  const LOST = '.page .fbsec[data-key="gone"] .fbrow[data-key^="lost-"]', rowsOf = () => el(page, (b) => [...b._$.page.querySelectorAll('.fbsec[data-key="gone"] .fbrow')].map((r) => ({ in: r.closest('details') ? 'fold' : 'list', text: r.textContent.replace(/\s+/g, ' ').trim() })));
  const rows = await rowsOf(), cfg = await text('cfg'), many = rows.filter((r) => /still name/.test(r.text));
  check('0.39.0b11 one that is gone and that two places name is one row, first, with both; it is in neither\'s own row, nor under Configuration', many.length === 1 && rows.indexOf(many[0]) === 0 && /^light\.hg_gone is gone, and 2 still name it ?(HG door · HG lights|HG lights · HG door) ?Replace… ?Dismiss$/.test(many[0].text) && rows.filter((r) => /light\.hg_gone/.test(r.text)).length === 1 && !/light\.hg_gone/.test(cfg), { rows, cfg });
  const CFG = '.page .fbsec[data-key="cfg"] .fbrow[data-key="brk-e_missing-sensor.hg_nowhere"]', brk = await fbq(page, CFG).evaluate((r) => ({ acts: [...r.querySelectorAll('.fbra button')].map((x) => x.dataset.act), rep: Object.assign({}, r.querySelector('[data-act="prob-replace"]') && r.querySelector('[data-act="prob-replace"]').dataset) })).catch((e) => String(e));
  check('0.39.0b11 what automations of no function alone name that is gone is under Configuration, with Replace… first (over the whole home), as in a function\'s Problems', !!brk && !!brk.acts && brk.acts.join() === 'prob-replace,hh-dis,hh-more' && brk.rep.ref === 'sensor.hg_nowhere' && brk.rep.scope === 'home', brk);
  const orph = await text('orph');
  check('0.34.0 a blueprint nothing uses is listed with the helpers nothing uses', /blueprint nothing uses/.test(orph) && /HG unused/.test(orph), orph);
  check('0.38.0rc13 ... and one an automation is made from isn\'t: Home Assistant is asked, since the configs it answers with don\'t name their blueprint', !/Motion-activated Light/.test(orph), orph);
  // Explain opens on the template found, its trap there
  await el(page, (b) => b._showPage({ page: 'health', parts: ['templates'] }, { replace: true }));
  await fbq(page, '.page .fbsec[data-key="tpl"] [data-act="hh-explain"]').first().click();
  const ex = await until(() => el(page, (b) => (b._tx && b._tx.traps && b._tx.traps.length && b._tx.traps.map((t) => t.id)) || null), 15000).catch(() => null);
  check('0.34.0 Explain opens on the template, with its trap', !!ex && ex.includes('text_vs_number'), ex);
  await el(page, (b) => { if (b._txClosed) { b._closeModal(); } b._showPage({ page: 'health', parts: ['gone'] }, { replace: true }); });
  const headN = () => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="gone"] .hhn'); return x ? +x.textContent : null; });
  const n0 = await headN();
  await fbq(page, LOST + ' [data-act="hh-more"]').click();
  const ways = await until(() => el(page, (b) => { const l = [...b.shadowRoot.querySelectorAll('.menu button')].map((x) => x.textContent.trim()); return l.length ? l : null; }), 5000).catch(() => null);
  check('0.39.0b11 ... with the way to each that names it in its menu', !!ways && ways.sort().join('|') === 'Edit HG door|Open HG lights', ways);
  await page.keyboard.press('Escape');
  await fbq(page, LOST + ' [data-act="hh-dis"]').click();
  const off = await until(async () => { const r = (await rowsOf()).filter((x) => /light\.hg_gone/.test(x.text)); return r.length === 1 && r[0].in === 'fold' ? { r, n: await headN() } : null; }, 8000).catch(() => null);
  check('0.39.0b11 ... Dismiss takes it out of the list and the count, under a fold, and the group\'s row doesn\'t bring it back', !!off && off.n === n0 - 1, { off, n0, rows: await rowsOf() });
  await fbq(page, LOST + ' [data-act="hh-undis"]').evaluate((x) => x.click());
  await until(async () => { const r = (await rowsOf()).filter((x) => /light\.hg_gone/.test(x.text)); return r.length === 1 && r[0].in === 'list' ? true : null; }, 8000).catch(() => null);
  await fbq(page, LOST + ' [data-act="prob-replace"]').click();
  const rep = await until(() => el(page, (b) => (b._page && b._page.page === 'replace' && b._rep ? { from: b._rep.fromEnt, scope: b._rep.scope } : null)), 8000).catch(() => null);
  check('0.39.0b11 ... Replace… opens the replacer on it, over the whole home', !!rep && rep.from === 'light.hg_gone' && rep.scope === 'home', rep);
  check('0.34.0 Home health: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.35.0: an attribute an entity hasn't had in the recorder's history (a trigger's and a condition's attribute), with
// the one it likely meant; an attribute it has had, and one Home Assistant names for that kind, aren't reported
// 0.39.0b12, found by the weekly job that presses everything: a helper nothing uses, in a function, had three buttons, and Home health
// wasn't drawn at all
test('0.39.0b12 Home health: a helper nothing uses that is in a function is listed, with the way to it in its menu', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser), lid = await openFn(page, /garage/i), H = 'input_boolean.nobodys';
  await fake.setState(H, 'off', { friendly_name: 'Nobody\'s', editable: true });
  fake.entities.set(H, { entity_id: H, id: 'reg-nobodys', unique_id: 'nobodys', platform: 'input_boolean', labels: [lid], area_id: null, device_id: null, name: null, original_name: 'Nobody\'s', categories: {}, options: {}, disabled_by: null, hidden_by: null, entity_category: null });
  await fake.emit('entity_registry_updated', { action: 'create', entity_id: H });
  await el(page, (b) => b._reload()); await until(() => el(page, (b, h) => (b._entMap.has(h) && b._hass.states[h] ? true : null), H), 8000);
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const ROW = `.page .fbsec[data-key="orph"] .fbrow[data-key="orph-${H}"]`;
  const row = await until(() => el(page, (b, h) => { const r = b._$.page.querySelector(`.fbrow[data-key="orph-${h}"]`); return r ? [...r.querySelectorAll('button')].map((x) => x.dataset.act).join() : null; }, H), 20000).catch(() => null);
  check('0.39.0b12 a helper nothing uses, in a function: its row has two buttons and a menu', row === 'hh-settings,hh-dis,hh-more', [row, page.logs]);
  if (row) await fbq(page, ROW + ' [data-act="hh-more"]').click();
  const menu = await until(() => el(page, (b) => { const l = [...b.shadowRoot.querySelectorAll('.menu button')].map((x) => x.textContent.trim()); return l.length ? l : null; }), 5000).catch(() => null);
  if (menu) await page.locator('functions-board .menu button').first().click();
  const at = await until(() => el(page, (b, h) => (b._data.ui.current && !b._$.page.offsetParent && b._sel === h ? b._data.ui.current : null), H), 8000).catch(() => null);
  check('0.39.0b12 ... whose way leads to it on the board', !!menu && menu.length === 1 && at === lid, { menu, at, logs: page.logs });
  check('0.39.0b12 a helper nothing uses: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.35.0 Home health: an attribute an entity hasn\'t had in the recorder\'s history', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = Date.now() / 1000;
  fake.history = { 'light.bed_light': [{ s: 'off', a: { friendly_name: 'Bed Light' }, lu: now - 5 * 86400 }, { s: 'on', a: { friendly_name: 'Bed Light', brightness: 180, color_mode: 'hs', hg_scene: 'evening' }, lu: now - 3 * 86400 }] };
  fake.autos.hg_attr = { alias: 'HG dim', triggers: [{ trigger: 'numeric_state', entity_id: 'light.bed_light', attribute: 'brightnes', above: 100 }],
    conditions: [{ condition: 'state', entity_id: 'light.bed_light', attribute: 'hg_scene', state: 'evening' }, { condition: 'state', entity_id: 'light.bed_light', attribute: 'transition', state: 'x' },
      { condition: 'state', entity_id: 'light.bed_light', attribute: 'hg_mode', state: 'x' }], actions: [] };
  await fake._automationSaved('hg_attr');
  await until(() => el(page, (b) => b._hass.states['automation.hg_dim'] || null), 20000);
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const text = () => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="logic"]'); return x ? x.textContent.replace(/\s+/g, ' ') : ''; });
  const logic = await until(async () => { const x = await text(); return /HG dim/.test(x) && !/Reading the recorder/.test(x) ? x : null; }, 20000);
  check('0.35.0 an attribute the light hasn\'t had in its history, with the one it likely meant', /HG dim reads Bed Light's "brightnes" attribute, not seen on it in the last \d+ days: did you mean "brightness"\?/.test(logic), logic);
  check('0.35.0 ... one it never had and nothing like it, with what it has had', /"hg_mode" attribute, not seen on it in the last \d+ days of history/.test(logic) && /It has had: brightness, color_mode, [^·]*hg_scene/.test(logic), logic);
  check('0.35.0 ... not one it has had, nor one Home Assistant names for lights (transition)', !/"hg_scene"/.test(logic) && !/"transition"/.test(logic), logic);
  check('0.35.0 Home health attributes: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.36.4 Home health tells the truth: a check that couldn\'t tell isn\'t a pass, nothing is called unused on a partial read, and the whole home reads what\'s there now', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const text = (key) => el(page, (b, k) => { const x = b._$.page.querySelector(`.fbsec[data-key="${k}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, key);
  const open = async () => {
    await el(page, (b) => { b._closeModal(); b._store.changed('cfg:'); });
    await fbq(page, '.lnav [data-act="hh-open"]').click();
    await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  };
  // (B07, D08) a check about an automation that isn't there: it can't tell, so it's never a pass
  await el(page, (b, label) => fbSeed(b, label, [
    { id: 'gone1', name: 'The gone one never runs', at: Date.now(), start: {}, items: [], answers: [], steps: [{ op: 'run', id: 'automation.not_there_any_more' }], expect: [{ k: 'notran', id: 'automation.not_there_any_more' }] },
  ]), garage);
  await fake.setState('input_boolean.hh_forgotten', 'off', { friendly_name: 'HH forgotten' });
  await until(() => el(page, (b) => !!b._hass.states['input_boolean.hh_forgotten'] || null), 10000);
  await open();
  await fbq(page, '.page [data-act="hh-run"]').click();
  await until(() => el(page, (b) => (b._hh && b._hh.run && b._hh.run.end) || null), 20000);
  const run = await text('run');
  check('0.36.4 (B07) a function whose check couldn\'t tell needs a look', /none failed, but 1 function has checks that couldn.t tell/.test(run) && /1 check couldn.t tell/.test(run), run);
  check('0.39.0b10 ... when they were checked is said as part of the sentence', /Last checked (today|yesterday), \d/.test(run), run);
  const kept = await el(page, (b, l) => b._checkStand(l), garage);
  check('0.36.4 ... and it\'s counted as such: none failed, one unsure', kept && kept.n === 1 && kept.failed === 0 && kept.unsure === 1 && kept.ok === 0, kept);
  // (0.39.0b10) in the function's Problems it says so first: its reason alone began in the middle of a sentence
  await el(page, (b, l) => b._go({ fn: l, panel: 'problems' }), garage);
  const unsure = await until(() => el(page, (b) => { const r = b._$.drawer.querySelector('.prow.rs-unsure .ptxt'); return r ? r.textContent.trim() : null; }), 10000).catch(() => null);
  check('0.39.0b10 ... and in its Problems it is said that it couldn\'t tell, then why', /^Couldn.t tell: \S/.test(unsure || ''), unsure);
  await open();
  check('0.36.4 ... opened again, it isn\'t "every check passed"', /couldn.t tell/.test(await text('run')) && !/every check passed/.test(await text('run')), await text('run'));
  check('0.36.4 ... (everything read: the helper nothing uses is listed)', /HH forgotten/.test(await text('orph')), await text('orph'));

  // (B08) one automation's config can't be read: no helper is called unused
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const ws = fake.ws.bind(fake);
  fake.ws = async (m) => { if (m.type === 'automation/config' && m.entity_id === autoKey) throw Object.assign(new Error('Busy'), { code: 'unknown_error' }); return ws(m); };
  page.allowFail = [/automation\/config/];
  await open();
  const orph = await text('orph');
  check('0.36.4 (B08) an automation that couldn\'t be read: no helper is called unused, and it says what couldn\'t be read', !/HH forgotten/.test(orph) && /could be read \(1 automation or script\)/.test(orph), orph);
  fake.ws = ws;

  // (D27) with a version's tab open, the whole home still reads what Home Assistant has now
  const cfgId = fake.states.get(autoKey).attributes.id;
  const got = await el(page, async (b, [k, l]) => {
    b._store.changed('cfg:');
    const old = { alias: 'As the version had it', triggers: [], actions: [] };
    b._ver = { label: l, id: 'v', snap: { items: { [k]: { cfg: old } } }, cfgs: new Map([[k, old]]) };
    const verRead = await b._fetchConfig(k), read = await b._usesRead({});
    b._ver = null;
    return { ver: verRead && verRead.alias, whole: (read.logic.find((x) => x.id === k) || {}).cfg };
  }, [autoKey, garage]);
  check('0.36.4 (D27) a version tab\'s own reads are the version\'s; the whole home\'s are what\'s there now', got.ver === 'As the version had it' && got.whole && got.whole.alias === fake.autos[cfgId].alias, got);
  check('0.36.4 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Templates not true in a while: a week from the recorder, a month from what the integration kept, each with its dismissal', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const C = require('../tpl/corpus.json');
  const now = Date.now() / 1000, DAY = 86400;
  const sensor = async (id, name, state, tpl) => { await fake.setState(id, state, { friendly_name: name }); fake.sources[id] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: tpl } }; };
  await sensor('binary_sensor.fb37_never', 'FB37 never', 'off', C.count_on);
  await sensor('binary_sensor.fb37_busy', 'FB37 busy', 'off', C.count_on);
  await sensor('binary_sensor.fb37_week', 'FB37 week', 'off', C.count_on);
  await sensor('binary_sensor.fb37_new', 'FB37 new', 'off', C.count_on);
  await sensor('binary_sensor.fb37_hist', 'FB37 history', 'off', C.count_on);
  await sensor('binary_sensor.fb37_on_now', 'FB37 on now', 'on', C.count_on);
  await sensor('binary_sensor.fb37_rec', 'FB37 recorded', 'off', C.count_on);
  // (two in the registry since long ago, which the integration has only watched for two days)
  const proto = [...fake.entities.values()].find((e) => e.entity_id.startsWith('input_boolean.')) || [...fake.entities.values()][0];
  for (const id of ['binary_sensor.fb37_new', 'binary_sensor.fb37_rec']) fake.entities.set(id, Object.assign({}, proto, { entity_id: id, id: 'reg_' + id, unique_id: 'u_' + id, platform: 'template', config_entry_id: null, device_id: null, labels: [], categories: {}, name: null, original_name: id, created_at: now - 400 * DAY, modified_at: now - 400 * DAY }));
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  await until(() => el(page, (b) => (b._entMap.get('binary_sensor.fb37_rec') || {}).created_at || null), 10000);
  // an automation only a template starts, and a garage automation given a template trigger beside its own
  fake.autos.fb37_t = { alias: 'FB37 warm', triggers: [{ trigger: 'template', value_template: C.trap_text_vs_number }], actions: [] };
  await fake._automationSaved('fb37_t');
  const gid = Object.keys(fake.autos).find((k) => /left open/i.test(fake.autos[k].alias || ''));
  fake.autos[gid] = Object.assign({}, fake.autos[gid], { triggers: [].concat(fake.autos[gid].triggers || fake.autos[gid].trigger || [], [{ trigger: 'template', value_template: C.trap_text_vs_number }]) });
  await fake._automationSaved(gid);
  const gAuto = await el(page, (b, id) => Object.keys(b._hass.states).find((k) => k.startsWith('automation.') && b._hass.states[k].attributes.id === id), gid);
  await until(() => el(page, (b) => (b._hass.states['automation.fb37_warm'] && b._hass.states['binary_sensor.fb37_on_now']) || null), 15000);
  // what the integration has kept: watching for 40 days; the recorder's week for the one it has watched two days
  fake.aside = {}; fake.tplWatch = { since: now - 40 * DAY,
    sensors: { 'binary_sensor.fb37_never': { first: now - 40 * DAY, on: null }, 'binary_sensor.fb37_busy': { first: now - 40 * DAY, on: now - 3600 },
      'binary_sensor.fb37_week': { first: now - 40 * DAY, on: now - 8 * DAY }, 'binary_sensor.fb37_new': { first: now - 2 * DAY, on: null },
      'binary_sensor.fb37_hist': { first: now - 40 * DAY, on: null }, 'binary_sensor.fb37_on_now': { first: now - 40 * DAY, on: now - 35 * DAY },
      'binary_sensor.fb37_rec': { first: now - 2 * DAY, on: null } },
    autos: { 'automation.fb37_warm': { first: now - 40 * DAY, fired: null }, [gAuto]: { first: now - 40 * DAY, fired: null } } };
  fake.history = (from, to, ids) => Object.fromEntries(ids.map((id) => [id, id === 'binary_sensor.fb37_hist' ? [{ s: 'off', lu: from / 1000 }, { s: 'on', lu: now - 3 * DAY }, { s: 'off', lu: now - 3 * DAY + 60 }]
    : id === 'binary_sensor.fb37_new' ? [] : [{ s: 'off', lu: from / 1000 }]]));

  // Home's light look counts them by themselves, before the traps are read, and its tag opens the Templates section
  await el(page, (b) => { b._store._answers.delete('home'); b._hhTrueKept = null; return b._showPage({ page: 'home', parts: [] }); });
  await el(page, (b) => b._hhPrime());
  const early = (await until(() => el(page, (b) => { const t = b._$.page.querySelector('.hlook [data-act="home-look"][data-v="tpl"]'); return t ? { text: t.textContent, n: b._hhSummary().n, kept: b._hhTrueKept ? b._hhTrueKept.list.length : -1 } : null; }), 20000).catch(() => null)) || { text: '', n: {}, kept: -1 };
  check('0.37.0 Home\'s light look counts the templates not true in a while by themselves: the traps aren\'t read yet, and no number stands for them',
    early.n.tpl === null && early.n.truth === early.kept && early.kept >= 3 && early.text === early.kept + ' templates not true in a while', JSON.stringify(early));

  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const sec = () => el(page, (b) => { const x = b._$.page.querySelector('.fbsec[data-key="true"]'); return x ? { text: x.textContent.replace(/\s+/g, ' '), rows: [...x.querySelectorAll(':scope > .fbrow')].map((r) => ({ key: r.dataset.key, text: r.textContent.replace(/\s+/g, ' '), acts: [...r.querySelectorAll('[data-act]')].map((a) => a.textContent.trim()) })), dis: [...x.querySelectorAll('.ttdis .fbrow')].map((r) => r.dataset.key) } : null; });
  const first = (await until(async () => { const x = await sec(); return x && x.rows.length ? x : null; }, 25000).catch(() => null)) || await sec();
  const row = (x, id) => x.rows.find((r) => r.key.endsWith(id)) || { text: '', acts: [] };
  const keys = first.rows.map((r) => r.key.replace(/^tt-/, ''));
  check('0.37.0 Home health\'s Templates tab lists the templates not true in a while: sensors not on and automations no template has started, the month ones first',
    keys.length === 5 && keys.slice().sort().join() === ['sensor|binary_sensor.fb37_never', 'sensor|binary_sensor.fb37_week', 'sensor|binary_sensor.fb37_rec', 'trigger|automation.fb37_warm', 'trigger|' + gAuto].sort().join()
    && keys.slice(0, 2).every((k) => /fb37_warm|fb37_never/.test(k)) && keys.slice(2).every((k) => !/fb37_warm|fb37_never/.test(k)), keys);
  check('0.37.0 one the integration has watched for two days is judged by the recorder\'s week: a week, on day one', /FB37 recorded hasn't been on in over a week/.test(row(first, 'fb37_rec').text), row(first, 'fb37_rec'));
  check('0.37.0 ... not one true lately, one on now, nor one the recorder shows was on this week', !keys.some((k) => /fb37_busy|fb37_on_now|fb37_hist/.test(k)), keys);
  check('0.37.0 ... nor one made long ago that neither the integration nor the recorder has watched for a week (nothing can be said yet)', !keys.some((k) => /fb37_new/.test(k)), keys);
  check('0.37.0 a row says what and how long, and when it was last true',
    /FB37 never hasn't been on in over a month/.test(row(first, 'fb37_never').text) && /Not true as far back as Home Assistant has kept/.test(row(first, 'fb37_never').text)
    && /FB37 week hasn't been on in over a week/.test(row(first, 'fb37_week').text) && /Last true 8 d/.test(row(first, 'fb37_week').text)
    && /No template trigger has started FB37 warm in over a month/.test(row(first, 'automation.fb37_warm').text), first.rows.map((r) => r.text));
  check('0.37.0 its Dismiss says what it does: at a week, ask again at a month; at a month, until edited',
    row(first, 'fb37_week').acts.join('|') === 'Explain|Ask again at a month' && row(first, 'fb37_never').acts.join('|') === 'Explain|Dismiss until edited', [row(first, 'fb37_week').acts, row(first, 'fb37_never').acts]);
  const tabN = await el(page, (b) => { const t = b._$.page.querySelector('.hhtabs [data-v="tpl"]'); return t ? t.textContent.replace(/\s+/g, ' ') : ''; });
  check('0.37.0 ... and the tab counts them with the templates to look at', (await el(page, (b) => b._hh.res.tpl && b._hh.res.truth && (b._hhSummary().n.tpl === b._hh.res.tpl.list.length + 5))) === true, tabN);
  // dismissed at a week: kept by the integration at that level, quiet, and said so
  await fbq(page, '.page .hhtabs [data-v="tpl"]').click();
  await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-sensor|binary_sensor.fb37_week"] [data-act="tt-dismiss"]').click();
  await toastSaid(page, /Dismissed FB37 week until it has been a month/);
  const d1 = fake.aside['sensor|binary_sensor.fb37_week'], s1 = await sec();
  check('0.37.0 dismissed at a week, it is kept by the integration as a week\'s dismissal, with the template it was for', d1 && d1.level === 'week' && typeof d1.sig === 'string' && d1.sig.length > 3, d1);
  check('0.37.0 ... and it leaves the list for the dismissed ones, saying until when', !s1.rows.some((r) => /fb37_week/.test(r.key)) && s1.dis.join() === 'tt-sensor|binary_sensor.fb37_week' && /1 dismissed/.test(s1.text) && /Dismissed until it has been a month/.test(s1.text), s1);
  // dismissed at a month: until its template is edited
  await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-sensor|binary_sensor.fb37_never"] [data-act="tt-dismiss"]').click();
  await toastSaid(page, /Dismissed FB37 never until its template is edited/);
  check('0.37.0 dismissed at a month, it is kept as a month\'s dismissal', (fake.aside['sensor|binary_sensor.fb37_never'] || {}).level === 'month' && (await sec()).dis.length === 2, fake.aside);
  // brought back
  await el(page, (b) => { b._$.page.querySelector('.ttdis').open = true; });
  await fbq(page, '.page .ttdis .fbrow[data-key="tt-sensor|binary_sensor.fb37_week"] [data-act="tt-back"]').click();
  await toastSaid(page, /Brought back FB37 week/);
  check('0.37.0 Bring back lets the dismissal go: listed again', !fake.aside['sensor|binary_sensor.fb37_week'] && (await sec()).rows.some((r) => /fb37_week/.test(r.key)), await sec());
  // its template edited: the month's dismissal no longer stands
  fake.sources['binary_sensor.fb37_never'].rule.state = C.trap_text_vs_number;
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  // (0.37.2, N32: an edited template's clock starts again, so it isn't listed until it has been quiet a while anew)
  const again = (await until(async () => { const x = await sec(); return x && !x.dis.some((k) => /fb37_never/.test(k)) ? x : null; }, 25000).catch(() => null)) || await sec();
  check('0.37.0 its template edited, the month\'s dismissal no longer stands; and its clock starts again, so it isn\'t listed yet (0.37.2)', !again.dis.some((k) => /fb37_never/.test(k)) && !again.rows.some((r) => /fb37_never/.test(r.key)), again);
  // Explain on a row: its template, in Explain
  await fbq(page, '.page .hhtabs [data-v="tpl"]').click();
  await fbq(page, '.page .fbsec[data-key="true"] .fbrow[data-key="tt-trigger|automation.fb37_warm"] [data-act="tt-explain"]').click();
  await fbq(page, '.modal .txdlg textarea[name="txtpl"]').waitFor({ timeout: 8000 });
  check('0.37.0 Explain on a row opens its template', (await el(page, (b) => b._tx && b._tx.text)) === C.trap_text_vs_number);
  await el(page, (b) => b._closeModal());
  // another board dismisses one: this page follows
  fake.aside['trigger|automation.fb37_warm'] = { level: 'month', sig: await el(page, (b) => b._hh.res.truth.list.find((x) => x.id === 'automation.fb37_warm').sig), at: now };
  await fake.notifyStore({ what: 'aside', client: 'another-board' });
  const theirs = (await until(async () => { const x = await sec(); return x && x.dis.some((k) => /fb37_warm/.test(k)) ? x : null; }, 15000).catch(() => null)) || await sec();
  check('0.37.0 a dismissal made on another board shows here without asking', theirs.dis.some((k) => /fb37_warm/.test(k)) && !theirs.rows.some((r) => /fb37_warm/.test(r.key)), theirs);

  // in the function's Problems: its own, worth a look, with the same dismissal; not counted as a problem
  await openFn(page, /garage/i);
  const before = await el(page, (b, l) => JSON.stringify(b._probCount(l)), garage);
  await el(page, (b) => b._openProblems());
  const prob = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.ptrue'); return x ? { text: x.textContent.replace(/\s+/g, ' '), rows: [...x.querySelectorAll('.fbrow')].map((r) => r.dataset.key) } : null; }), 15000).catch(() => null);
  check('0.37.0 the function\'s Problems lists its own templates not true in a while, and only its own', !!prob && prob.rows.join() === 'tt-trigger|' + gAuto && /Not true in a while/.test(prob.text) && /No template trigger has started/.test(prob.text), prob);
  check('0.37.0 ... worth a look, not a problem: the function\'s count is as it was', (await el(page, (b, l) => JSON.stringify(b._probCount(l)), garage)) === before, before);
  await fbq(page, '.drawer .ptrue [data-act="tt-dismiss"]').click();
  await toastSaid(page, /Dismissed .* until/);
  check('0.37.0 ... dismissed there, it is the same shared dismissal, and it leaves the drawer', ['week', 'month'].includes((fake.aside['trigger|' + gAuto] || {}).level) && (await el(page, (b) => !b._$.drawer.querySelector('.ptrue'))), fake.aside);
  // an automation with another trigger too, run this week: the logbook says whether a template started it
  delete fake.aside['trigger|' + gAuto];
  await fake.setState(gAuto, 'on', Object.assign({}, (await el(page, (b, k) => b._hass.states[k].attributes, gAuto)), { last_triggered: new Date((now - DAY) * 1000).toISOString() }));
  fake.logbook = [{ when: now - DAY, entity_id: gAuto, domain: 'automation', name: 'x', source: 'state of cover.garage_door' }];
  // (once the page has the run: under jitter its state comes after the fake's answer, and a look made before it has
  // no run this week to ask the logbook about)
  await until(() => el(page, (b, [k, t]) => (Date.parse((b._hass.states[k].attributes || {}).last_triggered || '') === t) || null, [gAuto, (now - DAY) * 1000]), 10000).catch(() => null);
  await el(page, (b) => { b._hhTrueKept = null; b._hhTruePrime(); });
  const stillQuiet = await until(() => el(page, (b, k) => (b._hhTrueKept && !b._hhTrueBusy && b._hhTrueKept.list.some((x) => x.id === k)) || null, gAuto), 15000).catch(() => false);
  check('0.37.0 an automation that ran this week from another trigger still hasn\'t been started by its template: the logbook is asked, and it stays listed', stillQuiet === true && fake.calls.some((c) => c.type === 'logbook/get_events' && (c.msg.entity_ids || []).includes(gAuto)));
  fake.logbook = [{ when: now - DAY, entity_id: gAuto, domain: 'automation', name: 'x', source: 'sensor.t via template' }];
  await el(page, (b) => { b._hhTrueKept = null; b._hhTruePrime(); });
  const fired = await until(() => el(page, (b, k) => (b._hhTrueKept && !b._hhTrueBusy && !b._hhTrueKept.list.some((x) => x.id === k)) || null, gAuto), 15000).catch(() => false);
  check('0.37.0 ... and one the logbook shows a template started this week isn\'t', fired === true);
  // (0.37.1, a second review: M1) watched for a day only: the logbook having nothing at all for its run this week (kept
  // for less, or left out) isn't a week of evidence, so it isn't listed; with its run there (from another trigger), it is
  const was = fake.tplWatch.autos && fake.tplWatch.autos[gAuto];
  fake.tplWatch.autos = Object.assign({}, fake.tplWatch.autos, { [gAuto]: Object.assign({}, was || {}, { first: now - DAY, fired: null }) });
  const listedNow = async (log) => {
    fake.logbook = log;
    await el(page, (b) => { b._hhTrueKept = null; b._hhTruePrime(); });
    return until(() => el(page, (b, k) => (b._hhTrueKept && !b._hhTrueBusy ? { on: b._hhTrueKept.list.some((x) => x.id === k) } : null), gAuto), 15000).catch(() => null);
  };
  const empty = await listedNow([]), seen = await listedNow([{ when: now - DAY, entity_id: gAuto, domain: 'automation', name: 'x', source: 'state of cover.garage_door' }]);
  check('0.37.1 watched a day, the logbook empty for its run this week: not known, not listed (an empty answer was a week of evidence)', !!empty && empty.on === false, empty);
  check('0.37.1 ... the logbook with its run from another trigger: a week of evidence, listed', !!seen && seen.on === true, seen);
  fake.tplWatch.autos = Object.assign({}, fake.tplWatch.autos, { [gAuto]: was });
  // an integration not yet restarted after the update has no such command: the part says so, nothing fails
  fake.tplWatchOff = true;
  await fbq(page, '.lnav [data-act="hh-open"]').click();
  const off = await until(async () => { const x = await sec(); return x && /Restart Home Assistant/.test(x.text) ? x.text : null; }, 25000).catch(() => null);
  check('0.37.0 with an integration from before this (updated, not restarted), the part says to restart, and nothing else fails', !!off && page.logs.length === 0, { off, logs: page.logs });
  check('0.37.0 nothing unknown asked (not true in a while)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.36.8 Home health with Node-RED switched on: its flows read now, and an old or failed read means nothing is called unused', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await fake.setState('input_boolean.nr_only', 'off', { friendly_name: 'Used by a flow only' });
  await until(() => el(page, (b) => !!b._hass.states['input_boolean.nr_only'] || null), 10000);
  const orphans = async () => {
    await el(page, (b) => { b._closeModal(); });
    await fbq(page, '.lnav [data-act="hh-open"]').click();
    await fbq(page, '.page .hhdlg .fbsec[data-key="orph"]').waitFor({ state: 'attached', timeout: 20000 });
    return el(page, (b) => b._$.page.querySelector('.fbsec[data-key="orph"]').textContent.replace(/\s+/g, ' '));
  };
  // Node-RED's own integration isn't set up; the board's switch is on and the app is there, but only an older read is
  // kept (Node-RED not let in just now), from before a flow used the helper
  await el(page, (b) => { b._data.ui.nodered = true; b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', need: true, err: 'as of yesterday', groups: [] }; });
  const old = await orphans();
  check('0.36.8 (C05) with the switch on and only an older read of Node-RED\'s flows, no helper is called unused, and it says to open Node-RED',
    !/Used by a flow only/.test(old) && /open Node-RED once/i.test(old), old);
  // a read just made: what nothing uses is listed
  await el(page, (b) => { b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [] }; });
  const fresh = await orphans();
  check('0.36.8 (C05) with a read just made, a helper nothing uses is listed', /Used by a flow only/.test(fresh), fresh);
  // a read older than a minute is made again for the whole home (the fake has no Supervisor: it answers that)
  await el(page, (b) => { b._nrCache = { at: Date.now() - 120000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [] }; });
  await orphans();
  const again = await el(page, (b) => b._nrCache && b._nrCache.at > Date.now() - 60000);
  check('0.36.8 (C05) a Node-RED read older than a minute is read again for Home health', again, again);
  check('0.36.8 nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.1 templates not true in a while: what more than 500 template sensors read is asked 500 at a time, all of it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const now = Date.now(), DAY = 86400000, sensors = {};
  for (let i = 0; i < 620; i++) {
    const id = 'binary_sensor.fb_many_' + i;
    sensors[id] = { first: now - 40 * DAY, on: null };
    fake.states.set(id, { entity_id: id, state: 'off', attributes: { friendly_name: 'Many ' + i }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: 'm' + i } });
    fake.entities.set(id, { entity_id: id, unique_id: 'many' + i, platform: 'template', name: null, original_name: 'Many ' + i, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'fbmany' + i, has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: (now - 40 * DAY) / 1000, modified_at: (now - 40 * DAY) / 1000 });
  }
  fake.sources['binary_sensor.fb_many_610'] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: '{{ false }}' } };
  fake.aside = {}; fake.tplWatch = { since: now - 40 * DAY, sensors, autos: {} };
  fake.history = (from, to, ids) => Object.fromEntries(ids.map((id) => [id, [{ s: 'off', lu: from / 1000 }]]));
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  const n = fake.calls.length;
  const got = await el(page, async (b) => { const r = await b._hhTrueRead([], () => true); return r ? { n: r.list.length, sig: (r.list.find((x) => x.id === 'binary_sensor.fb_many_610') || {}).template || null } : null; });
  const asks = fake.calls.slice(n).filter((c) => c.kind === 'ws' && c.type === 'functions_board/sources').map((c) => c.msg.entity_ids.length);
  check('0.37.1 asked 500 at a time (one call of 620 was refused by the integration, and no sensor\'s template was read)', asks.length === 2 && asks.every((x) => x <= 500) && asks.reduce((a, b) => a + b, 0) === 620, asks);
  check('0.37.1 ... and the template of one past the first 500 is read', !!got && got.sig === '{{ false }}', got);
  check('0.37.1 no errors (many template sensors)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.37.1 (N51): a helper the integration couldn't look into isn't called unused, and Home health says so
test('0.37.1 Home health: a helper the integration couldn\'t look into means nothing is called unused, and it says what', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const T = 'sensor.fb_tpl_moved';
  fake.entities.set(T, { entity_id: T, unique_id: 'moved1', platform: 'template', name: null, original_name: 'Moved', labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'fbmoved', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null });
  fake.states.set(T, { entity_id: T, state: '1', attributes: { friendly_name: 'Moved' }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: 'mv' } });
  fake.sourcesUnread = [T];
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  const r = await el(page, async (b) => { const x = await b._usesRead({}); return { complete: x.looked.complete, unread: x.looked.srcUnread }; });
  check('0.37.1 a helper the integration couldn\'t look into: the read isn\'t complete (nothing can be called unused on it)', r.complete === false && r.unread === 1, r);
  // (0.37.2, N51) Where used says what couldn't be read: nothing found isn't "nothing uses it", and found, there may be more
  const wuSum = () => until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.impact .imp-sum'); const w = b._$.drawer.querySelector('.impact .imp-unread'); return s ? { sum: s.textContent, more: w ? w.textContent : '' } : null; }), 10000);
  await el(page, (b) => b._openImpact('cover.garage_door'));
  const wu2 = await wuSum();
  check('0.37.2 ... and something found: more may use it, said beside what was found', !!wu2 && /may use it too/.test(wu2.more) && /helper reads/.test(wu2.more), wu2);
  await el(page, (b) => b._closeDrawer());
  fake.sourcesUnread = [];
  const r2 = await el(page, async (b) => { const x = await b._usesRead({}); return { complete: x.looked.complete, unread: x.looked.srcUnread }; });
  check('0.37.1 ... and with it read, it is', r2.unread === 0, r2);
  await el(page, (b) => b._openImpact('cover.garage_door'));
  const wu3 = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.impact .imp-sum'); return s ? { more: !!b._$.drawer.querySelector('.impact .imp-unread') } : null; }), 10000);
  check('0.37.2 ... and with everything read, no such line', !!wu3 && !wu3.more, wu3);
  await ctx.close();
});

// ---- 0.37.2: templates not true in a while, with what was watched (N15), when a sensor went off (N31), an edited
// template (N32), the recorder's week only when its rows reach back (N45) and a dismissal's quiet spell (N16)
test('0.37.2 templates not true in a while: last true is when it went off, an edit starts again, a gap isn\'t watched, a dismissal is for its spell', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = Date.now() / 1000, DAY = 86400, TPL = "{{ is_state('input_boolean.fb_x', 'on') }}";
  const ids = ['binary_sensor.fb2_long_on', 'binary_sensor.fb2_edited', 'binary_sensor.fb2_gap', 'binary_sensor.fb2_partial', 'binary_sensor.fb2_again'];
  const proto = [...fake.entities.values()].find((e) => e.entity_id.startsWith('input_boolean.')) || [...fake.entities.values()][0];
  for (const id of ids) {
    await fake.setState(id, 'off', { friendly_name: id.split('.')[1] });
    fake.sources[id] = { entities: [], domains: [], all: false, how: 'template', rule: { kind: 'template', state: TPL + id } };
    fake.entities.set(id, Object.assign({}, proto, { entity_id: id, id: 'reg_' + id, unique_id: 'u_' + id, platform: 'template', config_entry_id: null, device_id: null, labels: [], categories: {}, name: null, original_name: id, created_at: now - 100 * DAY, modified_at: now - 100 * DAY }));
  }
  await fake.push();
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  fake.aside = {}; fake.tplWatch = { since: now - 60 * DAY, beat: now, gaps: [[now - 25 * DAY, now - 15 * DAY]],
    sensors: {
      // on from 40 days ago until 8 days ago
      'binary_sensor.fb2_long_on': { first: now - 60 * DAY, on: now - 40 * DAY, off: now - 8 * DAY },
      // its template edited (a mark kept that isn't the template's now)
      'binary_sensor.fb2_edited': { first: now - 60 * DAY, on: null, sig: 'old:1' },
      // never true; Home Assistant down for 10 of the last 30 days
      'binary_sensor.fb2_gap': { first: now - 60 * DAY, on: null },
      // first seen two days ago; the recorder's rows only go back three days
      'binary_sensor.fb2_partial': { first: now - 2 * DAY, on: null },
      // dismissed 20 days ago, true again 9 days ago
      'binary_sensor.fb2_again': { first: now - 60 * DAY, on: now - 9 * DAY - 60, off: now - 9 * DAY },
    }, autos: {} };
  fake.aside['sensor|binary_sensor.fb2_again'] = { level: 'month', sig: 'x', at: now - 20 * DAY };
  fake.history = (from, to, list) => Object.fromEntries(list.map((id) => [id, id === 'binary_sensor.fb2_partial' ? [{ s: 'off', lu: now - 3 * DAY }] : [{ s: 'off', lu: from / 1000 }]]));
  // the dismissal's mark: the one the board makes of its template now
  await el(page, async (b) => { await b._hhTrueRead([], () => true); });
  const sent = (fake.marksSent || []).pop() || {};
  fake.aside['sensor|binary_sensor.fb2_again'].sig = sent['sensor|binary_sensor.fb2_again'];
  const r = await el(page, async (b) => { const x = await b._hhTrueRead([], () => true); return { list: x.list.map((y) => [y.id, y.level, y.unwatched || 0]), dis: x.dismissed.map((y) => y.id) }; });
  const lv = (id) => (r.list.find((x) => x[0] === id) || [])[1] || null;
  // (read again with nothing unwatched, so only when it went off can keep it from a month)
  fake.tplWatch.gaps = [];
  const r2 = await el(page, async (b) => (await b._hhTrueRead([], () => true)).list.map((y) => [y.id, y.level]));
  fake.tplWatch.gaps = [[now - 25 * DAY, now - 15 * DAY]];
  check('0.37.2 on for weeks and off eight days ago: a week, not a month (only when it came on was kept)', (r2.find((x) => x[0] === 'binary_sensor.fb2_long_on') || [])[1] === 'week', r2);
  check('0.37.2 its template edited since it was last seen: its mark is sent, its clock starts again, and it isn\'t listed', !!sent['sensor|binary_sensor.fb2_edited'] && lv('binary_sensor.fb2_edited') === null && !!fake.tplWatch.sensors['binary_sensor.fb2_edited'].reset, { sent, list: r.list });
  check('0.37.2 never true but not watched for ten of the thirty days: a week, never a month', lv('binary_sensor.fb2_gap') === 'week', r.list);
  check('0.37.2 watched two days, and the recorder\'s rows reach back only three: nothing can be said', lv('binary_sensor.fb2_partial') === null, r.list);
  check('0.37.2 a month\'s dismissal, true again since: the new quiet spell is shown again', lv('binary_sensor.fb2_again') === 'week' && !r.dis.includes('binary_sensor.fb2_again'), r);
  check('0.37.2 no errors (templates not true)', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.37.1b2) an automation turned off in the registry is read so that what it uses counts as used, but Home health
// looks for problems only in what can run: it said each one "has no id", and listed its broken references and its
// name as a duplicate. Turned back on, the same automation's problems are listed (the control)
test('0.37.1b2 Home health looks for problems only in what can run; an automation turned off in the registry still counts as using', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const D = 'automation.fb_dormant2', DID = 'fbdormant2', H = 'input_boolean.fb_only_dormant';
  fake.entities.set(H, { entity_id: H, id: 'fbidh', platform: 'input_boolean', unique_id: 'fbonlydormant', labels: [], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Only dormant', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  await fake.setState(H, 'off', { friendly_name: 'Only dormant', editable: true });
  fake.entities.set(D, { entity_id: D, id: 'fbid' + DID, platform: 'automation', unique_id: DID, labels: [], area_id: null, device_id: null, disabled_by: 'user', hidden_by: null, name: null, original_name: 'Garage: left open', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autos[DID] = { id: DID, alias: 'Garage: left open', triggers: [{ trigger: 'state', entity_id: H, to: 'on' }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: 'light.fb_gone_for_good' } }] };
  const look = () => el(page, async (b, [d, h]) => {
    b._store.changed('reg'); b._store.changed('cfg:'); await b._loadRegistries();
    const r = { busy: true }; b._hh = r;
    await b._hhLoad(r, { light: true });
    const res = r.res || {};
    const names = (xs) => (xs || []).map((x) => x.id || x.key || x.ref || '').concat((xs || []).flatMap((x) => x.by || x.ids || []));
    return { config: names(res.config), broken: names(res.broken), orphans: (res.orphans || []).map((x) => x.id || x), complete: !!(res.looked && res.looked.complete), mine: [d, h] };
  }, [D, H]);
  const off = await look();
  check('0.37.1b2 an automation turned off in the registry: no problem of its own in Home health (it "had no id", a duplicate name, a broken reference)', !off.config.includes(D) && !off.broken.includes(D), off);
  check('0.37.1b2 ... and what only it uses is still not "nothing uses"', off.complete && !off.orphans.includes(H), off);
  // the control: the same automation turned back on (a state, its id) has its problems listed
  fake.entities.set(D, Object.assign({}, fake.entities.get(D), { disabled_by: null }));
  await fake.setState(D, 'on', { friendly_name: 'Garage: left open', id: DID });
  // (0.38.0rc24) its state has reached the page (later than this, under jitter)
  await holds(page, D, 'on');
  const on = await look();
  check('0.37.1b2 ... turned back on, its problems are listed (the broken reference, the duplicate name)', on.broken.includes(D) && on.config.includes(D), on);
  await ctx.close();
});

test('0.37.1b3 Home health tells live from dormant by the list it read, whatever is added meanwhile', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const D = 'automation.fb_dormant3', DID = 'fbdormant3', N = 'automation.fb_new3', NID = 'fbnew3';
  fake.entities.set(D, { entity_id: D, id: 'fbid' + DID, platform: 'automation', unique_id: DID, labels: [], area_id: null, device_id: null, disabled_by: 'user', hidden_by: null, name: null, original_name: 'Dormant three', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autos[DID] = { id: DID, alias: 'Dormant three', triggers: [], conditions: [], actions: [] };
  await el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); return b._loadRegistries(); });
  // the configs held while another automation is added (as Home Assistant answers while one is made elsewhere)
  let open; fake.gates = { 'automation/config': new Promise((r) => { open = r; }) };
  const n0 = fake.calls.length;
  let done = false;
  const reading = el(page, async (b) => { const r = await b._usesRead(); return r && r.logic.map((x) => [x.id, x.dormant]); }).then((x) => { done = true; return x; });
  await until(() => fake.calls.slice(n0).some((c) => c.type === 'automation/config') || null, 8000).catch(() => null);
  fake.autos[NID] = { id: NID, alias: 'New three', triggers: [], conditions: [], actions: [] };
  await fake.setState(N, 'on', { friendly_name: 'New three', id: NID });
  await until(() => el(page, (b, n) => !!b._hass.states[n], N).then((x) => x || null), 5000).catch(() => null);
  const held = !done;
  open(); fake.gates = {};
  const got = await reading;
  const dormant = (got || []).filter(([, d]) => d).map(([id]) => id);
  check('0.37.1b3 an automation added while Home health reads moves nothing: only the one turned off in the registry is dormant', held && !!got && dormant.length === 1 && dormant[0] === D, { held, dormant, n: (got || []).length });
  await ctx.close();
});

test('0.37.1b5 what reads what, for Home health and Where used: also what has a state but no registry entry', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // a template sensor from YAML with no unique id: a state, no registry entry; it reads an input_boolean
  await fake.setState('sensor.fb_yaml_t', '1', { friendly_name: 'Yaml t' });
  fake.sources['sensor.fb_yaml_t'] = { entities: ['input_boolean.fb_only_yaml'], domains: [], all: false, how: 'template' };
  await holds(page, 'sensor.fb_yaml_t', '1');
  const n = fake.calls.length;
  const asked = await el(page, async (b) => { await b._usesRead({}); return true; });
  const sent = fake.calls.slice(n).filter((c) => c.type === 'functions_board/sources').flatMap((c) => c.msg.entity_ids || []);
  check('0.37.1b5 the read of what each helper reads asks about an entity with a state and no registry entry (a YAML template sensor), not about automations',
    asked && sent.includes('sensor.fb_yaml_t') && !sent.some((x) => /^(automation|script|scene)\./.test(x)), sent.filter((x) => !/^(input_|counter|timer)/.test(x)).slice(0, 12));
  await ctx.close();
});

test.afterAll(() => done());

// 0.39.0b9 a section that couldn't look isn't one with nothing in it (Astra's review of b8: A18), on a wide screen, a phone and Home
test('0.39.0 Home health: what couldn\'t be read is said where it matters, and is never "nothing"', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  // two templates Home Assistant's parser refuses: one with a mistake in it, one longer than is read
  const BAD = "{{ states('sensor.t' }}", LONG = '{{ 1 }}' + ' '.repeat(40);
  fake.autos.hk_bad = { alias: 'HK broken', triggers: [{ trigger: 'template', value_template: BAD }], actions: [] };
  fake.autos.hk_long = { alias: 'HK long', triggers: [{ trigger: 'template', value_template: LONG }], actions: [] };
  for (const id of ['hk_bad', 'hk_long']) await fake._automationSaved(id);
  const ws = fake.ws.bind(fake);
  fake.ws = async (m) => (m.type === 'functions_board/template_parse' && [BAD, LONG].includes(m.template) ? { ok: false, source: m.template, error: m.template === BAD ? { message: "unexpected '}', expected ')'", line: 1, at: 20 } : { message: 'longer than 40 characters', line: null, at: null } } : ws(m));
  fake.faults = ['trace/list', 'blueprint/list'].map((type) => ({ on: (k, m) => k === 'ws' && m.type === type, how: 'refuse', code: 'unknown_error', message: 'Busy' }));
  page.allowFail = [/trace\/list/, /blueprint\/list/];
  await until(() => el(page, (b) => (b._hass.states['automation.hk_broken'] && b._hass.states['automation.hk_long']) || null), 20000);
  const open = async () => { await el(page, (b) => { b._hhClosed(); b._store.changed('cfg:'); b._showPage({ page: 'health', parts: [] }); }); await until(() => el(page, (b) => (b._hh && b._hh.res && b._hh.res.tpl && b._hh.res.attr && b._hh.res.truth) || null), 20000); };
  const sec = (k) => el(page, (b, key) => { const x = b._$.page.querySelector(`.fbsec[data-key="${key}"]`); return x ? { says: x.textContent.replace(/\s+/g, ' '), warn: [...x.querySelectorAll('.hhbad')].map((y) => y.textContent), rows: [...x.querySelectorAll('.fbrow')].map((y) => y.textContent.replace(/\s+/g, ' ')) } : null; }, k);
  await open();
  const tpl = await sec('tpl'), runs = await sec('runs'), orph = await sec('orph');
  check('0.39.0b9 a template the parser refuses is found, with the line and what it says; one too long to read isn\'t called looked at', tpl.rows.some((r) => /HK broken.*can.t read it \(line 1\).*unexpected/.test(r)) && !tpl.rows.some((r) => /HK long/.test(r)) && tpl.warn.length === 1 && /1 template/.test(tpl.warn[0]), tpl);
  check('0.39.0b9 traces that couldn\'t be read: said, and not "nothing"', runs.warn.some((x) => /traces couldn.t be read/.test(x)) && /Nothing found in what could be read/.test(runs.says) && !/Every kept run/.test(runs.says), runs);
  check('0.39.0b9 ... and the blueprints', orph.warn.some((x) => /Not every blueprint could be looked at/.test(x)), orph);
  const tabs = await el(page, (b) => Object.fromEntries([...b._$.page.querySelectorAll('.hhtabs [role=tab]')].map((x) => [x.dataset.v, (x.querySelector('.fbn') || { textContent: '' }).textContent])));
  check('0.39.0b9 ... on its tab too: no 0 for what wasn\'t looked at', tabs.runs === '?' && !('gone' in tabs) && 'clear' in tabs, tabs);
  // a phone: in sight, not behind "Nothing to look at"
  await page.setViewportSize({ width: 412, height: 900 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  await open();
  const ph = await el(page, (b) => { const box = b._$.page.querySelector('.hhbody'), f = box.querySelector('.hhclear'), r = box.querySelector('.fbsec[data-key=runs]'), w = r && r.querySelector('.hhbad'); return { inFold: !!f && f.contains(r), h: w ? w.offsetHeight : 0, n: r && r.querySelector('.hhn') ? r.querySelector('.hhn').textContent : null, none: f ? f.querySelector('summary').textContent : '' }; });
  check('0.39.0b9 on a phone its warning is in sight, and its section isn\'t among those with nothing to look at', !ph.inFold && ph.h > 0 && !/Runs/.test(ph.none), ph);
  check('0.39.0b9 ... with a ? in its heading, not a 0', ph.n === '?', ph);
  await el(page, (b) => { b._showPage({ page: 'home', parts: [] }); });
  const home = await until(() => el(page, (b) => { const x = b._$.page.querySelector('.hlook .hlpart'); return x ? { h: x.offsetHeight, t: x.textContent } : null; }), 8000).catch(() => null);
  check('0.39.0b9 ... and Home says not everything could be read', !!home && home.h > 0 && /not everything could be read/.test(home.t), home);
  fake.ws = ws;
});
