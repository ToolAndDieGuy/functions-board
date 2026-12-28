// A function's Problems: what is found, dismissed, and quiet automations.
const path = require('path');
const { test } = require('./fixtures');
const { ws, svc, fbq, board, barAct, until, suite, openFn } = require('./helpers');
const { imported, el, stepNamed, holds, store, api, addAuto } = require('./common');
const { check, done } = suite('board-problems');

test('0.9.0 problems: what an automation points at that isn\'t there, on the list, the header, the boxes, the arrows and the drawer', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const ID = 'fbprob1', KEY = 'automation.garage_points_at_gone_things';
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage: points at gone things', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [{ action: 'notify.mobile_app_gone_phone', data: { message: 'x' } }, { action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  // on (Home Assistant restores the last state of an automation with this ID, from an earlier run)
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  const probs = () => el(page, (b) => ((b._model && b._model.problems) || []).map((p) => `${p.sev} ${p.kind} ${p.ref}`).sort());
  const got = await until(async () => { const p = await probs(); return p.length >= 2 ? p : null; }, 15000);
  check('0.9.0 a renamed or removed entity it triggers on, and an action that doesn\'t exist, are found', JSON.stringify(got) === JSON.stringify(['error e_missing cover.garage_door_old', 'error s_missing notify.mobile_app_gone_phone']), got);
  const ui = await until(() => el(page, (b, [k, l]) => {
    const r = b.shadowRoot, chip = r.querySelector('.pchip'), badge = r.querySelector(`.fn[data-fn="${l}"] .pbadge`);
    const box = r.querySelector(`.node[data-key="cover.garage_door_old"] ha-icon.prob`), auto = r.querySelector(`.node[data-key="${k}"] ha-icon.prob`);
    const arrow = [...r.querySelectorAll('path.e.prob')].map((p) => p.dataset.edge);
    return chip && badge ? { chip: chip.textContent.trim(), chipErr: chip.classList.contains('p-error'), badge: badge.querySelector('[aria-hidden="true"]').textContent, badgeErr: badge.classList.contains('p-error'), box: box && box.classList.contains('p-error') ? box.title : null, auto: !!auto, arrow } : null;
  }, [KEY, lid]), 10000);
  check('0.9.0 the header says how many, in red', !!ui && ui.chip === '2 problems' && ui.chipErr, ui);
  check('0.9.0 ... and so does the function in the list', !!ui && ui.badge === '2' && ui.badgeErr, ui);
  check('0.9.0 the missing thing\'s box is marked, saying what\'s wrong', !!ui && /doesn.t exist: renamed or removed\?/.test(ui.box || ''), ui && ui.box);
  check('0.9.0 ... the automation pointing at it too, and the arrow between them is marked', !!ui && ui.auto && ui.arrow.some((e) => e === `cover.garage_door_old>${KEY}`), ui);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const dr = await el(page, (b) => [...b._$.drawer.querySelectorAll('.prow')].map((r) => ({ cls: r.className, text: r.querySelector('.ptxt').textContent, by: (r.querySelector('.pby') || {}).textContent || '', edit: !!r.querySelector('[data-act="prob-open"]') || ((b._probMore && b._probMore.get((r.querySelector('[data-k]') || { dataset: {} }).dataset.k)) || []).some((x) => x.act === 'prob-open') })));
  check('0.9.0 the Problems drawer lists each, what it\'s in, with a way to edit it (in sight or in its ⋯ menu, 0.21.0)', dr.length === 2 && dr.every((r) => /p-error/.test(r.cls) && /Garage: points at gone things/.test(r.by) && r.edit) && /notify\.mobile_app_gone_phone doesn.t exist/.test(dr.map((r) => r.text).join(' ')), dr);
  // 0.21.0: Show is in the row's ⋯ menu when the row has a fix in sight (Replace…)
  await fbq(page, '.drawer .prow [data-act="prob-more"][data-k="e_missing|cover.garage_door_old"]').click();
  await fbq(page, '.menu [data-act="prob-go"][data-key="cover.garage_door_old"]').click();
  check('0.9.0 Show selects the thing on the board', (await el(page, (b) => b._sel)) === 'cover.garage_door_old');
  // turned off: a warning too (amber, may be on purpose)
  await svc(page, 'automation', 'turn_off', {}, { entity_id: KEY });
  await el(page, (b) => b._open(b._data.ui.current, true));
  const w = await until(async () => { const p = await probs(); return p.includes(`warn m_off ${KEY}`) ? p : null; }, 10000);
  check('0.9.0 an automation that\'s off is a warning', !!w && w.length === 3, w);
  // fixed: gone again (the board may still ask once for the deleted automation's config)
  page.allowFail = [/^automation\/config$/];
  await api(page, 'DELETE', `config/automation/config/${ID}`);
  await until(() => page.evaluate((k) => !document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await el(page, (b) => { b._configChanged(); return b._open(b._data.ui.current, true); });
  const clean = await until(() => el(page, (b, l) => (!(b._model.problems || []).length && !b.shadowRoot.querySelector('.pchip') && !b.shadowRoot.querySelector(`.fn[data-fn="${l}"] .pbadge`)) || null, lid), 10000);
  check('0.9.0 once it\'s fixed, the marks, the count and the badge go', !!clean);
  check('0.9.0 problems: no errors', page.logs.length === 0, page.logs);
});

test('0.9.0 dismissing problems: out of the count, the list and the board, under Dismissed, back on request, forgotten a day after it\'s fixed', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  const ID = 'fbdis1', KEY = 'automation.garage_dismiss_these';
  const MISS = 'e_missing|cover.garage_door_old', SVC = 's_missing|notify.mobile_app_gone_phone';
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage: dismiss these', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [{ action: 'notify.mobile_app_gone_phone', data: { message: 'x' } }, { action: 'cover.close_cover', target: { entity_id: 'cover.garage_door' } }] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  // what the person sees: the header's chip and Dismissed button, the list's badge, the marks on the board
  const seen = () => el(page, (b, [l, k]) => {
    const r = b.shadowRoot, chip = r.querySelector('.pchip'), dis = r.querySelector('.pdchip'), badge = r.querySelector(`.fn[data-fn="${l}"] .pbadge`);
    return {
      n: ((b._model && b._model.problems) || []).length, chip: chip ? chip.textContent.trim() : null, dis: dis ? dis.textContent.trim() : null,
      badge: badge ? badge.querySelector('[aria-hidden="true"]').textContent : null,
      box: !!r.querySelector('.node[data-key="cover.garage_door_old"] ha-icon.prob'), arrow: [...r.querySelectorAll('path.e.prob')].some((p) => p.dataset.edge === `cover.garage_door_old>${k}`),
      rows: [...b._$.drawer.querySelectorAll('.prow')].length,
    };
  }, [lid, KEY]);
  const stored = async () => ((await store(page)).layouts[lid] || {}).dismissed || [];
  const two = await until(async () => { const v = await seen(); return v.n === 2 && v.badge === '2' ? v : null; }, 15000);
  check('0.9.0 two problems to start with: "2 problems", badge 2, nothing dismissed', !!two && two.chip === '2 problems' && !two.dis, two);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const btn = await el(page, (b, k) => { const x = b._$.drawer.querySelector(`[data-act="pdis"][data-k="${k}"]`); return x && x.getAttribute('aria-label'); }, SVC);
  check('0.9.0 each problem has a Dismiss button that says which one', /^Dismiss: The action notify\.mobile_app_gone_phone doesn.t exist/.test(btn || ''), btn);
  await fbq(page, `.drawer [data-act="pdis"][data-k="${SVC}"]`).click();
  const one = await until(async () => { const v = await seen(); return v.n === 1 ? v : null; }, 5000);
  check('0.9.0 two problems, one dismissed: the chip stays, says 1, and Dismissed appears', !!one && one.chip === '1 problem' && one.dis === '1 dismissed', one);
  check('0.9.0 ... the list\'s badge counts down to 1', !!one && one.badge === '1', one);
  check('0.9.0 ... and the drawer lists the one left, with a way to the dismissed one', !!one && one.rows === 1 && (await el(page, (b) => !!b._$.drawer.querySelector('.pother [data-act="pdis-list"]'))), one);
  const st1 = await until(async () => { const d = await stored(); return d.length ? d : null; }, 5000);
  check('0.9.0 the dismissal is kept with the function (shared, synced): what, and when', !!st1 && st1.length === 1 && st1[0].k === SVC && st1[0].at > 0 && !st1[0].gone, st1);
  // the toast's Undo brings it straight back
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click();
  const undone = await until(async () => { const v = await seen(); return v.n === 2 ? v : null; }, 5000);
  check('0.9.0 Undo on the toast brings it back', !!undone && undone.chip === '2 problems' && !undone.dis && undone.badge === '2', undone);
  await fbq(page, `.drawer [data-act="pdis"][data-k="${SVC}"]`).click();
  await until(async () => (await seen()).n === 1 || null, 5000);
  await fbq(page, `.drawer [data-act="pdis"][data-k="${MISS}"]`).click();
  const none = await until(async () => { const v = await seen(); return v.n === 0 ? v : null; }, 5000);
  check('0.9.0 the only problem left, dismissed: the chip goes, Dismissed stays (2)', !!none && !none.chip && none.dis === '2 dismissed', none);
  check('0.9.0 ... the badge next to the function\'s name goes', !!none && !none.badge, none);
  check('0.9.0 ... and so do the marks on the box and the arrow', !!none && !none.box && !none.arrow, none);
  // the Dismissed menu: what's there, and Bring back
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.pdchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const menu = await el(page, (b) => ({ title: b._$.drawer.querySelector('.dtitle').textContent, rows: [...b._$.drawer.querySelectorAll('.prow')].map((r) => r.querySelector('.ptxt').textContent), back: b._$.drawer.querySelectorAll('[data-act="pdis-back"]').length, dis: b._$.drawer.querySelectorAll('[data-act="pdis"]').length }));
  check('0.9.0 Dismissed opens the dismissed ones, each with Bring back', /^Dismissed: /.test(menu.title) && menu.rows.length === 2 && menu.back === 2 && menu.dis === 0, menu);
  await fbq(page, `.drawer [data-act="pdis-back"][data-k="${MISS}"]`).click();
  const back = await until(async () => { const v = await seen(); return v.n === 1 ? v : null; }, 5000);
  check('0.9.0 Bring back: it counts again, on the chip, the badge and the board', !!back && back.chip === '1 problem' && back.dis === '1 dismissed' && back.badge === '1' && back.box, back);
  // a fresh page: still dismissed
  await page.reload();
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 20000 });
  const again = await until(async () => { const v = await seen(); return v.n === 1 && v.dis ? v : null; }, 15000);
  check('0.9.0 after a reload, what was dismissed still is', !!again && again.chip === '1 problem' && again.dis === '1 dismissed', again);
  // fixed: the dismissal notes since when, and is forgotten a day later
  page.allowFail = [/^automation\/config$/];
  await api(page, 'DELETE', `config/automation/config/${ID}`);
  await until(() => page.evaluate((k) => !document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await el(page, (b) => { b._configChanged(); return b._open(b._data.ui.current, true); });
  const gone = await until(async () => { const d = await stored(); return d.length && d[0].gone ? d : null; }, 10000);
  check('0.9.0 once the problem is fixed, the dismissal notes when it went', !!gone && gone.length === 1 && gone[0].k === SVC, gone);
  check('0.9.0 ... and nothing shows: no chip, no Dismissed, no badge', !!(await until(async () => { const v = await seen(); return !v.chip && !v.dis && !v.badge ? v : null; }, 5000)));
  await el(page, (b, l) => { b._data.layouts[l].dismissed[0].gone -= 25 * 3600 * 1000; return b._open(b._data.ui.current, true); }, lid);
  const forgot = await until(async () => { const d = await stored(); return d.length === 0 ? true : null; }, 10000);
  check('0.9.0 a day after it\'s fixed the dismissal is forgotten (so if it breaks again, it shows)', !!forgot);
  check('0.9.0 dismissing: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 an automation turned off after the board was built becomes a warning without opening it again', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const K = 'automation.garage_left_open';
  const off = () => el(page, (b, k) => (b._model.problems || []).some((p) => p.kind === 'm_off' && p.ref === k), K);
  check('0.10.0 on to start with: no warning', !(await off()));
  // turned off elsewhere, with Home Assistant's word of it coming late (as on a busy one)
  await fake.setState(K, 'off', undefined, 400);
  const w = await until(async () => (await off()) || null, 8000);
  check('0.10.0 turned off, its warning shows, with no reopening', !!w);
  check('0.10.0 turned off later: no errors', page.logs.length === 0, page.logs);
});

test('0.10.0 an automation in the registry that isn\'t loaded: no config asked, no failure reported', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  // left over in the registry (its YAML gone): no state, no config; Home Assistant answers not_found for it
  const X = 'automation.fb_left_over';
  fake.entities.set(X, { entity_id: X, id: 'fbleftover01', platform: 'automation', unique_id: 'fbleftover', labels: [lid], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Left over', icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  const n0 = fake.calls.length;
  await el(page, (b) => { b._store.changed('reg'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, X), 8000);
  await el(page, (b) => b._scanProblems());
  await fake.idle(400);
  const asked = fake.calls.slice(n0).filter((c) => c.type === 'automation/config' && c.msg.entity_id === X).length;
  const errs = await el(page, (b) => b._ha.errors.map((e) => e.what + ' ' + e.code));
  check('0.10.0 not loaded: its box is on the board, and its config isn\'t asked for', asked === 0, { asked });
  check('0.10.0 not loaded: no failure reported for it', errs.length === 0, errs);
  check('0.10.0 not loaded: no errors', page.logs.length === 0, page.logs);
});

test('0.11.1 a trigger that starts both ways: a problem, said in the sandbox with Dismiss; any problem can be ignored for good', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const A = 'automation.fb_door_moved', K = 't_both|' + A;
  await addAuto(page, fake, A, { alias: 'Garage: door moved', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', from: ['closed', 'open'] }], conditions: [], actions: [] });
  await ws(page, { type: 'config/entity_registry/update', entity_id: A, labels: [garage] });
  await el(page, (b) => b._store.changed('reg'));
  const probs = () => el(page, (b) => ({ shown: (b._model.problems || []).map((p) => p.kind + '|' + p.ref), dis: (b._model.dismissed || []).map((p) => p.kind + '|' + p.ref), ign: (b._model.ignored || []).map((p) => p.kind + '|' + p.ref) }));
  await until(() => el(page, (b, [k, l]) => { if (b._model && (b._model.problems || []).some((p) => p.kind + '|' + p.ref === k)) return true; b._open(l, true); return null; }, [K, garage]), 12000, 700);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const row = await el(page, (b, k) => { const r = b._$.drawer.querySelector(`[data-k="${k}"]`).closest('.prow'); return { text: r.querySelector('.ptxt').textContent, acts: [...r.querySelectorAll('[data-act]')].map((x) => x.dataset.act).concat(((b._probMore && b._probMore.get(k)) || []).map((x) => x.act)) }; }, K);
  check('0.11.1 a state trigger with From [closed, open] and no To is a warning that says why', /Garage: door moved \(automation\.fb_door_moved\) starts both ways: its trigger on Garage Door lists closed, open under From and has no To/.test(row.text), row);
  check('0.11.1 ... with Dismiss and Ignore for good (in sight or in its ⋯ menu, 0.21.0)', row.acts.includes('pdis') && row.acts.includes('pdis-ever'), row);
  // the sandbox says it when it happens, with Dismiss
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.tools [data-act="lens"][data-v="sandbox"]').click();
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await fbq(page, '.drawer .sbctl .sbent').waitFor({ timeout: 10000 });
  const setDoor = async (v) => {
    await fbq(page, '.drawer .sbent').selectOption('cover.garage_door');
    await fbq(page, '.drawer .sbval-sel').selectOption(v);
    await fbq(page, '.drawer [data-act="sbx-set"]').click();
    await until(() => el(page, (b, x) => (b._sbx && !b._sbx.busy && b._sbx.eng.get('cover.garage_door').state === x) || null, v), 10000);
  };
  await setDoor('open');
  const note = await until(() => el(page, (b, k) => { const x = b._$.drawer.querySelector(`.sbtl [data-act="sbx-pdis"][data-k="${k}"]`); return x ? x.closest('.dbrow').textContent : null; }, K), 5000);
  check('0.11.1 the sandbox says it started on a change into a From state, with Dismiss', /door moved started on Garage Door changing to open\. Its trigger lists open under From/.test(note || ''), note);
  await fbq(page, `.drawer [data-act="sbx-pdis"][data-k="${K}"]`).click();
  const p1 = await until(async () => { const v = await probs(); return v.dis.includes(K) ? v : null; }, 5000);
  check('0.11.1 Dismiss in the sandbox: the problem goes under Dismissed', !!p1 && !p1.shown.includes(K), p1);
  check('0.11.1 ... and the note isn\'t shown any more', !(await el(page, (b, k) => !!b._$.drawer.querySelector(`.sbtl [data-k="${k}"]`), K)));
  await setDoor('closed');
  const again = await el(page, (b) => ({ fired: b._sbx.eng.log.filter((e) => e.kind === 'trigger' && e.key === 'automation.fb_door_moved').length, notes: b._$.drawer.querySelectorAll('.sbtl [data-act="sbx-pdis"]').length }));
  check('0.11.1 ... nor said again when it fires again', again.fired === 2 && again.notes === 0, again);
  await el(page, (b) => b._closeDrawer());
  // ignore for good, from the dismissed list
  await fbq(page, '.pdchip').click();
  await fbq(page, `.drawer [data-act="prob-more"][data-k="${K}"]`).click();
  await fbq(page, '.menu [data-act="pdis-ever"]').click();  // 0.21.0: Ignore for good is in the row's ⋯ menu
  const p2 = await until(async () => { const v = await probs(); return v.ign.includes(K) ? v : null; }, 5000);
  check('0.11.1 Ignore for good: neither a problem nor dismissed', !!p2 && !p2.shown.includes(K) && !p2.dis.includes(K), p2);
  const kept = await until(async () => { const d = ((await store(page)).layouts[garage] || {}).dismissed || []; const x = d.find((y) => y.k === K); return x && x.ever ? x : null; }, 5000);
  check('0.11.1 ... kept with the function as ignored for good', !!kept, kept);
  await el(page, (b) => b._openProblems());
  const foot = await el(page, (b) => { const x = b._$.drawer.querySelector('.pother .pever'); return x ? x.textContent : null; });
  check('0.11.1 the problems drawer says how many are ignored for good, with a way back', /1 ignored for good · Bring them back as dismissed/.test(foot || ''), foot);
  // fixed and a day on: an ignored one isn't forgotten, as a dismissal would be
  await el(page, (b, [l, k]) => { const d = b._data.layouts[l].dismissed.find((x) => x.k === k); d.gone = Date.now() - 30 * 3600 * 1000; }, [garage, K]);
  fake.autos.fbfb_door_moved.triggers = [{ trigger: 'state', entity_id: 'cover.garage_door', from: 'closed', to: 'open' }];
  await el(page, (b, l) => { b._configChanged(); return b._open(l, true); }, garage);
  const still = await until(async () => { const d = ((await store(page)).layouts[garage] || {}).dismissed || []; const v = await probs(); return !v.ign.includes(K) && !v.shown.includes(K) ? d : null; }, 10000);
  check('0.11.1 ... and when the problem goes, it stays ignored for good (never forgotten)', !!still && still.some((x) => x.k === K && x.ever), still);
  // back as dismissed
  fake.autos.fbfb_door_moved.triggers = [{ trigger: 'state', entity_id: 'cover.garage_door', from: ['closed', 'open'] }];
  await el(page, (b, l) => { b._configChanged(); return b._open(l, true); }, garage);
  await until(async () => (await probs()).ign.includes(K) || null, 10000);
  await el(page, (b) => b._openProblems());
  await fbq(page, '.drawer [data-act="pdis-unever"]').click();
  const p3 = await until(async () => { const v = await probs(); return v.dis.includes(K) ? v : null; }, 5000);
  check('0.11.1 Bring them back as dismissed: under Dismissed again', !!p3 && !p3.ign.includes(K), p3);
  // the toast's Undo after Ignore for good puts it back where it was
  await fbq(page, '.pdchip').click();
  await fbq(page, `.drawer [data-act="prob-more"][data-k="${K}"]`).click();
  await fbq(page, '.menu [data-act="pdis-ever"]').click();  // 0.21.0: Ignore for good is in the row's ⋯ menu
  await until(async () => (await probs()).ign.includes(K) || null, 5000);
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click();
  const p4 = await until(async () => { const v = await probs(); return v.dis.includes(K) ? v : null; }, 5000);
  check('0.11.1 Undo after Ignore for good: dismissed again, as it was', !!p4 && !p4.ign.includes(K), p4);
  check('0.11.1 both ways and ignoring: no errors', page.logs.length === 0, page.logs);
});

test('0.16.0 Board Intelligence: Never-Fired Automations, Impact Inspector, Plain-English Version Diffs, and Share YAML Export', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);

  // 1. Never-Fired / Quiet Automations: set one automation never-triggered and verify quiet chip + Problems drawer section
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await fake.age(autoKey, 120);
  await fake.setState(autoKey, 'on', { last_triggered: null });
  // (0.39.0) which are quiet is the integration's to say, with what else is not as usual (early.py); one list on the board
  fake.early = { found: [{ kind: 'quiet', id: autoKey, since: null, made: Date.now() / 1000 - 120 * 86400, edited: null, sig: 'never' }] };
  await el(page, (b) => { b._early = null; return b._open(b._data.ui.current, true); });
  await fbq(page, '.pechip').waitFor({ timeout: 8000 });
  const qChip = await fbq(page, '.pechip').innerText();
  const hasRedBadge = await fbq(page, '.pchip.p-error').count();
  await fbq(page, '.pechip').click();
  await fbq(page, '.drawer .pearly .earlyr').first().waitFor({ timeout: 5000 });
  const qRows30 = await fbq(page, '.drawer .pearly .earlyr').count(), said = await fbq(page, '.drawer .pearly .earlyr').first().innerText();
  await fbq(page, '.drawer .pearly [data-act="pquiet-days"][data-v="365"]').click();
  const qRowsYear = await fbq(page, '.drawer .pearly .earlyr').count(), none = await fbq(page, '.drawer .pearly').innerText();
  await fbq(page, '.drawer .pearly [data-act="pquiet-days"][data-v="0"]').click();
  const qRowsNever = await fbq(page, '.drawer .pearly .earlyr').count();
  check('0.16.0 A quiet automation is in the header\'s chip and the one Not as usual list, apart from the red error badge',
    /unusual/i.test(qChip) && hasRedBadge === 0 && qRows30 === 1 && /has never run, since it was made on/.test(said) && qRowsNever === 1,
    { qChip, hasRedBadge, qRows30, said, qRowsNever });
  check('0.39.0 ... how long counts as quiet is the person\'s to say: a year, and one made 120 days ago isn\'t listed, with the choice still there',
    qRowsYear === 0 && /Nothing, counted this way/.test(none), { qRowsYear, none });
  await fbq(page, '.drawer .pearly [data-act="pquiet-days"][data-v="30"]').click();
  await el(page, (b) => b._closeDrawer());

  // 2. Impact / "Where is this used?" Inspector from box nodebar
  await el(page, (b) => b._select('cover.garage_door'));
  await barAct(page, 'impact');
  await fbq(page, '.drawer .impact .imp-row').first().waitFor({ timeout: 8000 });
  const impText = await fbq(page, '.drawer .impact').innerText();
  check('0.16.0 Impact Inspector lists functions and automations referencing cover.garage_door with roles',
    /Where is/i.test(await fbq(page, '.drawer .dtitle').innerText()) && /Garage/i.test(impText) && /trigger|action|condition/i.test(impText),
    impText.slice(0, 220));
  await el(page, (b) => b._closeDrawer());

  // 3. Plain-English Version Diffs: save version v1, modify automation delay/mode, open Compare & Restore dialogs
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Baseline v1');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-compare"]').first().waitFor({ timeout: 8000 });
  // Mutate the live automation config in fake HA
  const liveCfg = await el(page, (b, k) => b._fetchConfig(k), autoKey);
  const edited = JSON.parse(JSON.stringify(liveCfg));
  edited.mode = edited.mode === 'restart' ? 'single' : 'restart';
  edited.actions = (edited.actions || edited.action || []).concat([{ delay: '00:15:00' }]);
  fake.autoByEntity[autoKey] = edited;
  await el(page, (b) => b._store.changed('cfg:'));
  await fbq(page, '.drawer [data-act="ver-compare"]').first().click();
  await fbq(page, '.modal .vcdlg .vdiff-item').first().waitFor({ timeout: 8000 });
  const cmpText = await fbq(page, '.modal .vcdlg').innerText();
  check('0.16.0 Plain-English Version Diffs show human-readable mode & action changes in Compare dialog',
    /Run mode changed/i.test(cmpText) && /wait 15 min/i.test(cmpText),
    cmpText.slice(0, 260));
  // 0.16.2: it reads from the version to now, so what was added since shows as added, and the mode as it went
  const wasMode = liveCfg.mode || 'single';
  check('0.16.2 Compare says what changed since the version: the wait added since is "Added", the mode from what it was to what it is',
    /Added action:[^\n]*wait 15 min/i.test(cmpText) && !/Removed action/i.test(cmpText) && new RegExp(`Run mode changed from ${wasMode} to ${edited.mode}`, 'i').test(cmpText),
    cmpText.slice(0, 300));
  await fbq(page, '.modal [data-act="modal-cancel"]').first().click();
  await el(page, (b) => b._closeDrawer());

  check('0.16.0 Board Intelligence: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.16.1 Turn off on a quiet automation can be undone: it turns it back on', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const key = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await fake.age(key, 120);
  await fake.setState(key, 'on', { last_triggered: null });
  fake.early = { found: [{ kind: 'quiet', id: key, since: null, made: Date.now() / 1000 - 120 * 86400, edited: null, sig: 'never' }] };
  await el(page, (b) => { b._early = null; return b._open(b._data.ui.current, true); });
  await fbq(page, '.pechip').waitFor({ timeout: 8000 });
  await fbq(page, '.pechip').click();
  await fbq(page, `.drawer .pearly [data-act="pquiet-off"][data-key="${key}"]`).click();
  await until(() => fake.calls.some((c) => c.kind === 'svc' && c.domain === 'automation' && c.service === 'turn_off') || null, 5000);
  const top = await stepNamed(page, /^Turn off /);
  check('0.22.2 a quiet automation\'s Turn off is an undo step (checked first, in the toolbar\'s Undo too)', /^Turn off /.test(top || ''), top);
  await holds(page, key, 'off');
  await fbq(page, '.toast:not([hidden]) [data-act="toast-act"]').click({ timeout: 10000 }).catch(() => {});
  const on = await until(() => fake.calls.find((c) => c.kind === 'svc' && c.domain === 'automation' && c.service === 'turn_on') || null, 10000).catch(() => null);
  check('0.16.1 Turn off on a quiet automation: its message has Undo, which turns that automation back on', !!on && [].concat(on.target.entity_id).join() === key, on);  // (0.22.0: the recorder names them as a list)
  check('0.16.1 quiet Undo: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.39.0 a quiet automation said to be intended: kept for the home, listed under what is intended, and taken back there', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const key = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  await fake.age(key, 120);
  await fake.setState(key, 'on', { last_triggered: null });
  fake.early = { found: [{ kind: 'quiet', id: key, since: null, made: Date.now() / 1000 - 120 * 86400, edited: null, sig: 'never' }] };
  await el(page, (b, l) => { b._early = null; return b._open(l, true); }, garage);
  await fbq(page, '.pechip').waitFor({ timeout: 8000 });
  await fbq(page, '.pechip').click();
  await fbq(page, '.drawer .pearly .earlyr [data-act="early-meant"]').click();
  await until(() => ((fake.aside || {})['quiet|' + key] ? true : null), 5000).catch(() => null);
  const kept = (fake.aside || {})['quiet|' + key];
  await until(() => el(page, (b) => (b._$.drawer.querySelector('.pearly .fbfold, .pearly details') ? true : null)), 5000).catch(() => null);
  const after = await el(page, (b) => ({ rows: b._$.drawer.querySelectorAll('.pearly > .earlyr').length, chip: !!b.shadowRoot.querySelector('.pechip'), fold: (b._$.drawer.querySelector('.pearly').textContent.match(/1 marked as intended/) || [])[0] || '' }));
  check('0.39.0 quiet, said to be intended: one word for it, kept for the home by what it was said of', !!kept && kept.level === 'meant' && kept.sig === 'never', fake.aside);
  check('0.39.0 ... it leaves the list and the header, and is under what is marked as intended', after.rows === 0 && !after.chip && !!after.fold, after);
  await el(page, (b) => { const d = b._$.drawer.querySelector('.pearly details'); if (d) d.open = true; });
  await fbq(page, '.drawer .pearly [data-act="early-back"]').click();
  await fbq(page, '.pechip').waitFor({ timeout: 5000 });
  check('0.39.0 ... Not intended lists it again', !(fake.aside || {})['quiet|' + key] && await fbq(page, '.pechip').isVisible());
  // one dismissed in the function's layout before this was the home's (0.18.3) still counts as intended, and is taken back there
  await el(page, (b, [l, k]) => { const L = b._data.layouts[l]; L.dismissed = (L.dismissed || []).concat([{ k: 'q|' + k, at: Date.now(), ever: true }]); b._renderHeader(); b._openProblems(); }, [garage, key]);
  const old = await el(page, (b) => ({ rows: b._$.drawer.querySelectorAll('.pearly > .earlyr').length, chip: !!b.shadowRoot.querySelector('.pechip') }));
  await el(page, (b) => { const d = b._$.drawer.querySelector('.pearly details'); if (d) d.open = true; });
  await fbq(page, '.drawer .pearly [data-act="early-back"]').click();
  await fbq(page, '.pechip').waitFor({ timeout: 5000 });
  const gone = await el(page, (b, [l, k]) => !(b._data.layouts[l].dismissed || []).some((d) => d.k === 'q|' + k), [garage, key]);
  check('0.39.0 one dismissed in a layout by an earlier version is still intended, and taking that back takes it out of the layout', old.rows === 0 && !old.chip && gone, { old, gone });
  check('0.18.3 quiet dismissals: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 a problem is a row: what's wrong and where, two actions in sight (its fix, Dismiss) and the rest in its ⋯
// menu, which closes when one is picked
test('0.21.0 Problems: two actions in sight, the rest in a ⋯ menu that closes once one is picked', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  page.allowFail = [/^trace\/get$/];
  const ID = 'fbprob21', KEY = 'automation.garage_points_at_gone_21';
  await api(page, 'POST', `config/automation/config/${ID}`, { alias: 'Garage: points at gone 21', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door_old', to: 'open' }], actions: [] });
  await until(() => page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], KEY), 10000);
  await svc(page, 'automation', 'turn_on', {}, { entity_id: KEY });
  await ws(page, { type: 'config/entity_registry/update', entity_id: KEY, labels: [lid] });
  await until(() => el(page, (b) => ((b._model && b._model.problems) || []).some((p) => p.kind === 'e_missing') || null), 15000);
  await fbq(page, '.pchip').click();
  await fbq(page, '.drawer .probs .prow').first().waitFor({ timeout: 5000 });
  const r = await el(page, (b) => { const x = b._$.drawer.querySelector('.prow'); return { inSight: [...x.querySelectorAll('.racts .fbb')].map((y) => y.dataset.act), apart: !!x.querySelector('.racts .rap > [data-act="pdis"]'), more: !!x.querySelector('.rsx > [data-act="prob-more"][aria-label]'), k: (x.querySelector('[data-act="prob-more"]') || { dataset: {} }).dataset.k }; });
  check('0.21.0 Problems: a missing entity\'s row has Replace… and Dismiss in sight, and a named ⋯', r.inSight.join() === 'prob-replace,pdis' && r.more, r);
  check('0.39.0b10 ... what fixes it first, and what sets it aside apart from it, at the other end', r.apart, r);
  if (!r.more) { await ctx.close(); return; }
  await fbq(page, `.drawer [data-act="prob-more"][data-k="${r.k}"]`).click();
  const items = await el(page, (b) => [...b._menuEl.querySelectorAll('[data-act]')].map((y) => y.dataset.act));
  check('0.21.0 Problems: its ⋯ menu has Show, Edit and Ignore for good', items.includes('prob-go') && items.includes('prob-open') && items.includes('pdis-ever'), items);
  await fbq(page, '.menu [data-act="prob-go"]').click();
  const after = await el(page, (b) => ({ menu: !!b._menuEl, sel: b._sel }));
  check('0.21.0 Problems: picking Show from the menu shows it and closes the menu', !after.menu && after.sel === 'cover.garage_door_old', after);
  check('0.21.0 Problems rows: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.25.0 Problems: a conflict inside the function is worth a look there, with Edit for each side', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const door = (svc) => ({ action: 'cover.' + svc, target: { entity_id: 'cover.garage_door' } });
  fake.autos.hh_open = { alias: 'HH open on arrival', triggers: [{ trigger: 'state', entity_id: 'person.hh', to: 'home' }], actions: [door('open_cover')] };
  fake.autos.hh_close = { alias: 'HH close on arrival', triggers: [{ trigger: 'state', entity_id: 'person.hh', to: 'home' }], actions: [door('close_cover')] };
  for (const id of ['hh_open', 'hh_close']) await fake._automationSaved(id);
  await fake.setState('person.hh', 'away', { friendly_name: 'HH person' });
  const ids = ['automation.hh_open_on_arrival', 'automation.hh_close_on_arrival'];
  for (const id of ids) {
    const e = fake.entities.get(id);
    e.labels = (e.labels || []).concat([garage]);
  }
  await fake.emit('entity_registry_updated', { action: 'update', entity_id: ids[0], changes: { labels: [] } });
  await until(() => el(page, (b) => ((b._model && b._model.problems) || []).some((p) => p.kind === 'x_conflict') || null), 15000);
  const p = (await el(page, (b) => b._model.problems.find((x) => x.kind === 'x_conflict'))) || { by: [] };
  check('0.25.0 Problems: the conflict is the door\'s, by both automations, worth a look (not an error)', p.ref === 'cover.garage_door' && p.by.length === 2 && p.sev === 'warn', p);
  await el(page, (b) => b._openProblems());
  await fbq(page, '.drawer .probs').waitFor();
  const row = await el(page, (b) => [...b._$.drawer.querySelectorAll('.prow')].map((x) => x.textContent.replace(/\s+/g, ' ')).find((x) => /opposite commands/.test(x)) || '');
  check('0.25.0 ... in words, with what both start from', /Garage Door gets opposite commands when HH person changes to/i.test(row) && /HH open on arrival opens it/i.test(row) && /HH close on arrival closes it/i.test(row), row);
  check('0.25.0 ... and Problems links to Home health', await el(page, (b) => !!b._$.drawer.querySelector('[data-act="hh-open"]')));
  // Where used looks through dashboards too (0.25.0, the uses engine)
  fake.dashboards = [{ url_path: 'dashboard-wall', title: 'Wall tablet', mode: 'storage' }];
  fake.dashCfgs = { 'dashboard-wall': { views: [{ cards: [{ type: 'tile', entity: 'cover.garage_door' }] }] } };
  await el(page, (b) => b._openImpact('cover.garage_door'));
  await until(() => el(page, (b) => b._$.drawer.querySelector('[data-act="impact-dash"]') || null), 8000);
  const imp = await el(page, (b) => ({ text: b._$.drawer.textContent.replace(/\s+/g, ' '), path: (b._$.drawer.querySelector('[data-act="impact-dash"]') || {}).dataset }));
  check('0.25.0 Where used lists the dashboards that show it, to open', /Dashboards \(1\)/.test(imp.text) && /Wall tablet/.test(imp.text) && imp.path && imp.path.path === 'dashboard-wall', imp);
  check('0.25.0 ... no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test.afterAll(() => done());
