// Sort into functions: what the import finds, offers to merge, and makes.
const { test } = require('./fixtures');
const { session, fbq, until, suite, openFn } = require('./helpers');
const { imported, el, holds, hasLabel, addPiece, rows, rowWith, card, openImport, catOf, labelNamed, look } = require('./common');
const { check, done } = suite('board-import');

test('0.20.1 Import → Pick items: the list scrolls inside its box, and the hint below it is never covered', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await el(page, (b) => b._openManager('detect'));
  await fbq(page, '.page [data-act="mgr-tab"][data-v="pick"]').click();
  await until(() => el(page, (b) => b._$.page.querySelectorAll('.picks label.pick').length > 20 || null), 10000);
  for (const [w, h, what] of [[1400, 860, 'desktop'], [412, 860, 'phone']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const g = await el(page, (b) => {
      const p = b._$.page.querySelector('.picks'), hint = b._$.page.querySelector('.mbody .hint'), r = p.getBoundingClientRect();
      return { overflow: getComputedStyle(p).overflowY, scrolls: p.scrollHeight > p.clientHeight + 1, boxBottom: Math.round(r.bottom), hintTop: Math.round(hint.getBoundingClientRect().top), h: Math.round(r.height) };
    });
    check(`0.20.1 Pick items (${what}): the list is its own scroller, at least 200 px tall, ending above the hint`,
      g.overflow === 'auto' && g.scrolls && g.h >= 200 && g.hintTop >= g.boxBottom, g);
  }
  await ctx.close();
});

test('0.11.0 the import offers to merge groups that may be one system, says why, and separates them again', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  // a bedtime system that also switches the garage's left-open alert on and off
  await addPiece(page, fake, 'automation.fb_bedtime_lights_out', { alias: 'Bedtime: lights out', triggers: [{ trigger: 'time', at: '22:30:00' }], conditions: [], actions: [
    { action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }, { action: 'lock.lock', target: { entity_id: 'lock.front_door' } },
    { action: 'automation.turn_on', target: { entity_id: 'automation.garage_left_open' } }] });
  await addPiece(page, fake, 'automation.fb_bedtime_lamp', { alias: 'Bedtime: bedside glow', triggers: [{ trigger: 'state', entity_id: 'light.bed_light', to: 'off' }], conditions: [],
    actions: [{ action: 'light.turn_on', target: { entity_id: 'light.ceiling_lights' }, data: { brightness_pct: 5 } }] });
  await holds(page, 'automation.fb_bedtime_lamp', 'on');
  await openImport(page);
  const bed = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 Bedtime is a group of its own', bed && bed.members.includes('automation.fb_bedtime_lamp') && !bed.members.includes('automation.garage_left_open'), bed);
  const offer = bed && (await card(page, bed).locator('.coffer').count()) ? await card(page, bed).locator('.coffer').innerText() : '';
  check('0.11.0 it offers to merge with the garage, and says why', /Merge with Garage/.test(offer) && /Bedtime: lights out turns Garage: left open on and off/.test(offer), offer);
  if (!offer) return;
  await card(page, bed).locator('[data-act="mgr-merge"]').click();
  const m = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 merged: one group with both, named after both', m.parts === 2 && m.members.includes('automation.garage_left_open') && m.name === 'Garage & Bedtime', m);
  const made = (await card(page, m).locator('.cmade').count()) ? await card(page, m).locator('.cmade').innerText() : '';
  check('0.11.0 merged: it says what it\'s made from', /Made from/.test(made) && /Garage/.test(made) && /Bedtime/.test(made) && /Separate/.test(made), made);
  check('0.11.0 merged: focus is on the merged group', await el(page, (b, k) => { const a = b.shadowRoot.activeElement; return !!(a && a.closest(`.cand[data-key="${k}"]`)); }, m.key));
  if (!/Separate/.test(made)) return;
  await card(page, m).locator('[data-act="mgr-split"]').click();
  const apart = (await rows(page)).filter((c) => c.members.includes('automation.fb_bedtime_lights_out') || c.members.includes('automation.garage_left_open'));
  check('0.11.0 Separate: the two groups again', apart.length === 2 && apart.every((c) => c.parts === 1), apart);
  // merged with the garage again, renamed, ticked kept through it, imported as one function
  const b3 = await rowWith(page, 'automation.fb_bedtime_lights_out');
  await card(page, b3).locator('[data-act="mgr-expand"]').click();
  await card(page, b3).locator('input[data-id="automation.fb_bedtime_lamp"]').uncheck();
  await card(page, b3).locator('[data-act="mgr-merge"]').click();
  const m2 = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 a piece unticked stays unticked when its group is merged', !(await card(page, m2).locator('input[data-id="automation.fb_bedtime_lamp"]').isChecked()));
  await card(page, m2).locator('input.cname').fill('Evening');
  await card(page, m2).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.some((l) => b._fnName(l) === 'Evening')), 15000);
  await fake.idle(400);
  const lid = await el(page, (b) => b._data.functions.find((l) => b._fnName(l) === 'Evening'));
  check('0.11.0 the merged group is one function with both systems in it', !!lid && await hasLabel(page, 'automation.fb_bedtime_lights_out', lid) && await hasLabel(page, 'automation.garage_left_open', lid), lid);
  check('0.11.0 ... without the piece left unticked', !!lid && !(await hasLabel(page, 'automation.fb_bedtime_lamp', lid)));
  const done = await rowWith(page, 'automation.fb_bedtime_lights_out');
  check('0.11.0 imported: it can\'t be separated any more', done && done.fn === lid && !(await card(page, done).locator('[data-act="mgr-split"]').count()), done);
  check('0.11.0 merging: no errors', page.logs.length === 0, page.logs);
});

test('0.11.0 a category over two groups is an offer to merge them; one over a single group still brings in what\'s filed there', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  fake.categories.automation = [{ category_id: 'CATDAILY', name: 'Daily', icon: 'mdi:calendar' }, { category_id: 'CATUPKEEP', name: 'Upkeep', icon: 'mdi:wrench' }];
  const file = (id, cid) => { fake.entities.get(id).categories = { automation: cid }; };
  file('automation.garage_left_open', 'CATDAILY'); file('automation.morning_lights_and_blinds', 'CATDAILY');
  ['automation.furnace_filter_count_down_daily', 'automation.furnace_filter_due_alert', 'automation.backyard_motion_light'].forEach((id) => file(id, 'CATUPKEEP'));
  await el(page, (b) => b._store.changed('reg'));
  await openImport(page);
  const g = await rowWith(page, 'automation.garage_left_open');
  const offer = g && (await card(page, g).locator('.coffer').count()) ? await card(page, g).locator('.coffer').innerText() : '';
  check('0.11.0 the garage and the morning are filed under one category: an offer to merge them', /Merge with Morning/.test(offer) && /Filed under Daily/.test(offer) && !g.members.includes('automation.morning_lights_and_blinds'), { offer, g });
  if (!offer) return;
  await card(page, g).locator('[data-act="mgr-merge"]').click();
  const m = await rowWith(page, 'automation.garage_left_open');
  check('0.11.0 merged by their category, it\'s named after it', m && m.parts === 2 && m.name === 'Daily' && m.members.includes('automation.morning_lights_and_blinds'), m);
  const u = await rowWith(page, 'automation.furnace_filter_due_alert');
  const src = u ? await card(page, u).locator('.csrc').last().innerText() : '';
  check('0.11.0 a category over one group brings in what else is filed there, named after it', u && u.name === 'Upkeep' && u.members.includes('automation.backyard_motion_light') && /category \+ wiring/.test(src), { u, src });
  check('0.11.0 categories: no errors', page.logs.length === 0, page.logs);
});

test('0.11.0 the import reads Node-RED flows while the board does: a flow\'s scripts are one group, the flow listed; a disabled tab is marked on its box', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  await addPiece(page, fake, 'script.fb_pond_fill_on', { alias: 'Pond fill on', sequence: [{ action: 'switch.turn_on', target: { entity_id: 'switch.decorative_lights' } }] });
  await addPiece(page, fake, 'script.fb_pond_fill_off', { alias: 'Pond fill off', sequence: [{ action: 'switch.turn_off', target: { entity_id: 'switch.decorative_lights' } }] });
  const nrGroup = { id: 't1:a1', tab: 't1', tabLabel: 'Pond flows', name: 'Pond level', size: 5, trig: ['binary_sensor.basement_floor_wet'], read: [], change: [], calls: ['script.fb_pond_fill_on', 'script.fb_pond_fill_off'], events: [], off: true };
  await openImport(page);
  check('0.11.0 Node-RED off: the scripts no flow of Home Assistant\'s runs are in no group', !(await rowWith(page, 'script.fb_pond_fill_on')));
  // the board reads Node-RED (its switch on), and a flow runs both scripts
  await el(page, (b, g) => { b._data.ui.nodered = true; b._nrCache = { at: Date.now() + 3600000, base: '/api/hassio_ingress/abc/', slug: 'abc_nodered', groups: [g] }; }, nrGroup);
  await fbq(page, '.page [data-act="mgr-rescan"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const r = await rowWith(page, 'script.fb_pond_fill_on');
  check('0.11.0 Node-RED on: the two scripts the flow runs are one group', r && r.members.includes('script.fb_pond_fill_off') && !r.members.some((x) => x.startsWith('nr:')), r);
  if (!r) return;
  await card(page, r).locator('[data-act="mgr-expand"]').click();
  const flow = (await card(page, r).locator('.mrow2').count()) ? await card(page, r).locator('.mrow2').innerText() : '';
  check('0.11.0 the flow is listed with the group, and its tab is disabled', /Pond level/.test(flow) && /Pond flows, which is disabled/.test(flow), flow);
  await card(page, r).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.length >= 1), 15000);
  await el(page, (b) => b._pageToBoard());
  await fake.idle(400);
  const box = await until(() => el(page, (b) => {
    const n = b._model && b._model.nodes.get('nr:t1:a1'), d = b.shadowRoot.querySelector('.node[data-key="nr:t1:a1"]');
    return n && d ? { text: b._status(n).text, off: d.classList.contains('off') } : null;
  }), 8000);
  check('0.11.0 the flow\'s box says its tab is disabled, and is drawn off', box && /its tab is disabled/.test(box.text) && box.off, box);
  check('0.11.0 Node-RED in the import: no errors', page.logs.length === 0, page.logs);
});

// 0.21.0 Import on the shared dialog: its three views are tabs, the footer's one primary counts what it will import and
// says why it's off, and the rows' own Import buttons aren't primaries
// 0.39.0b4 Wiring says what belongs together by how it works; only a person knows that three unrelated things are one job.
// Any rows can be ticked and merged: groups into one group, groups into a function, functions into one that stays.
test('0.39.0 Sort into functions: tick any rows and merge them, and two headings by what a row is', async ({ browser, fake }) => {
  const { page } = await session(browser, 'owner');
  await openImport(page);
  const heads = () => el(page, (b) => [...b._$.page.querySelectorAll('.mgr .mgh')].map((h) => [h.dataset.k, h.textContent.trim()]));
  const foot = () => el(page, (b) => { const m = b._$.page.querySelector('.mgr [data-act="mgr-merge-sel"]'), i = b._$.page.querySelector('.mgr [data-act="mgr-import-sel"]'); return { merge: m.textContent.trim(), off: m.disabled, imp: i.textContent.trim(), impOff: i.disabled, why: (b._$.page.querySelector('.mgr .dft .dfwhy') || b._$.page.querySelector('.mgr .dft [class*="why"]') || { textContent: '' }).textContent.trim() }; });
  const tick = (r) => card(page, r).locator('input[data-csel]').check();
  const said = () => el(page, (b) => (b.shadowRoot.querySelector('.toast') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim());
  const fnNamed = (n) => el(page, (b, x) => b._data.functions.find((l) => b._fnName(l) === x) || null, n);
  const garage = await rowWith(page, 'automation.garage_left_open'), morning = await rowWith(page, 'automation.morning_lights_and_blinds');
  const f0 = await foot();
  check('0.39.0b4 with nothing a function yet there is one heading, New groups; Merge is off until two are ticked', JSON.stringify(await heads()) === JSON.stringify([['new', 'New groups']]) && f0.off && f0.merge === 'Merge' && !!garage && !!morning && !garage.fn, { h: await heads(), f0 });
  // ---- groups only: one group, still to be imported
  await tick(garage); await tick(morning);
  const f1 = await foot();
  check('0.39.0b4 two ticked: Merge says how many, beside Import', !f1.off && f1.merge === 'Merge 2' && f1.imp === 'Import 2 functions', f1);
  await fbq(page, '.page [data-act="mgr-merge-sel"]').click();
  const one = await rowWith(page, 'automation.garage_left_open');
  check('0.39.0b4 merged: one group with the pieces of both, not a function yet, and it says how to go on', !!one && one.parts === 2 && one.members.includes('automation.morning_lights_and_blinds') && !one.fn && /The 2 are one group now\. Name it, then import it/.test(await said()) && (await el(page, (b) => b._data.functions.length)) === 0, { one, said: await said() });
  check('0.39.0b4 ... what it was made from is listed, with Separate', /Made from/.test(await card(page, one).locator('.cmade').innerText()) && (await card(page, one).locator('[data-act="mgr-split"]').count()) === 1);
  await card(page, one).locator('input.cname').fill('Routines');
  await card(page, one).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.some((l) => b._fnName(l) === 'Routines')), 15000);
  await fake.idle(400);
  const routines = await fnNamed('Routines');
  // (the first import opens the function it made: back to the list)
  const sort = async () => { await el(page, (b) => b._openManager('detect')); await until(() => el(page, (b) => (b._$.page.querySelector('.mgr .cand') && b._mgr.cands && !b._mgr.scanning) || null), 20000); };
  await sort();
  const order = await el(page, (b) => [...b._$.page.querySelectorAll('.mgr .mgh,.mgr .cand.left')].map((x) => x.dataset.k || 'left').join());
  check('0.39.0b7 what there is to do comes first: new groups, what is in no function, then the functions with nothing to add', order === 'new,left,fns', order);
  // ---- a function and a group: the group's pieces join it
  const r1 = await rowWith(page, 'automation.garage_left_open'), furnace = (await rows(page)).find((c) => !c.fn && /furnace/i.test(c.name));
  const done1 = await card(page, r1).evaluate((x) => ({ tick: !x.querySelector('input[data-csel]').disabled, says: (x.querySelector('.onb') || { textContent: '' }).textContent.trim() }));
  check('0.39.0b4 a function is under Your functions, the rest under New groups; a function with nothing to add can be ticked too', JSON.stringify((await heads()).map((h) => h[1])) === JSON.stringify(['New groups', 'Your functions']) && r1.fn === routines && done1.tick && done1.says === 'Nothing to add' && !!furnace, { h: await heads(), done1, furnace });
  if (!furnace) return;
  const fid = furnace.members.find((id) => id.startsWith('automation.'));
  await tick(r1); await tick(furnace);
  const f2 = await foot();
  check('0.39.0b4 a function ticked with a group: Import counts only what has something to import', f2.merge === 'Merge 2' && f2.imp === 'Import 1 function', f2);
  await fbq(page, '.page [data-act="mgr-merge-sel"]').click();
  await until(() => el(page, (b) => !b._mgr.busy || null), 15000);
  await fake.idle(400);
  check('0.39.0b4 merged with a function: the group\'s pieces join it at once, with an Undo', await hasLabel(page, fid, routines) && /Undo/.test(await said()) && (await el(page, (b) => b._data.functions.length)) === 1, { said: await said() });
  await el(page, (b) => b._undo());
  await until(async () => !(await hasLabel(page, fid, routines)) || null, 8000).catch(() => null);
  check('0.39.0b4 ... and Undo takes them out again', !(await hasLabel(page, fid, routines)));
  // ---- two functions: one stays
  await sort();
  await fbq(page, '.page [data-act="mgr-rescan"]').click();
  await until(() => el(page, (b) => (b._mgr.cands && !b._mgr.scanning) || null), 15000);
  const fu = (await rows(page)).find((c) => !c.fn && /furnace/i.test(c.name));
  await card(page, fu).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => !b._mgr.busy && b._data.functions.length === 2), 15000);
  await fake.idle(400);
  const furn = await el(page, (b, r) => b._data.functions.find((l) => l !== r), routines), furnName = await el(page, (b, l) => b._fnName(l), furn);
  await sort();
  // (what a merge comes to and what it does is the integration's: tests/backend/test_merging.py, and on Home Assistant's own core
  // tests/core/merge.test.js. Here: what the dialog shows of the plan it is given, and what the person's yes asks for)
  const from = (more = {}, came = {}, left = {}) => ({ label: furn, name: furnName, pieces: 7, came: Object.assign({ checks: 2, rules: 1, pins: 0, dismissed: 0, recipes: 0 }, came), left: Object.assign({ frames: 0, notes: 0, presets: 0, buttons: 0, versions: 0 }, left), paused: false, parked: [], named: [], used: [], ...more });
  const plan = (o = {}, more = {}, came = {}, left = {}) => { const f = from(more, came, left), out = { into: { label: routines, name: 'Routines', pieces: 9 }, from: [f], over: [], bad: [], unread: [], sig: 'sig-1', ...o }; out.can = !out.over.length && !f.paused && !f.parked.length && !f.named.length; return out; };
  const asked = [];
  fake.mergePlan = (m) => { asked.push(m.into); if (m.into !== routines) return Object.assign(plan(), { into: { label: furn, name: furnName, pieces: 7 }, from: [Object.assign(from(), { label: routines, name: 'Routines', pieces: 9 })] }); return plan(); };
  const ra = await rowWith(page, 'automation.garage_left_open'), rb = await rowWith(page, fid);
  await tick(ra); await tick(rb);
  await fbq(page, '.page [data-act="mgr-merge-sel"]').click();
  const dlg = () => until(() => el(page, (b) => {
    const d = b._$.modal.querySelector('.mgmdlg'), go = d && d.querySelector('[data-act="merge-go"]');
    if (!d || !go || b._mrg && b._mrg.phase === 'read') return null;
    const flat = (x) => x.textContent.replace(/\s+/g, ' ').trim();
    return { title: flat(d.querySelector('h3')), stay: [...d.querySelectorAll('[data-mstay]')].map((x) => [flat(x.closest('label').querySelector('.fbrt')), x.checked]), list: [...d.querySelectorAll('.mgmlist li')].map(flat), go: flat(go), off: go.disabled, why: [...d.querySelectorAll('.mgmwhy .dwarn')].map(flat), again: !!d.querySelector('[data-act="merge-read"]') };
  }), 8000);
  // the same again, with another plan
  const look = async (p) => { fake.mergePlan = p; await el(page, (b) => b._mergeRead()); return dlg(); };
  const d1 = await dlg();
  check('0.39.0b4 two functions ticked: nothing is merged yet, a dialog asks which one stays, the larger chosen', !!d1 && d1.title === 'Merge 2 functions into one' && JSON.stringify(d1.stay.slice().sort()) === JSON.stringify([[furnName, false], ['Routines', true]]) && d1.go === 'Merge into Routines' && !d1.off && (await el(page, (b) => b._data.functions.length)) === 2 && !fake.merges, d1);
  check('0.39.0b4 ... and says what moves and what comes with it', !!d1 && d1.list.length === 1 && d1.list[0] === `${furnName}: 7 pieces move into Routines. With them: 2 saved checks, 1 rule.` && !d1.why.length, d1 && d1.list);
  // the other one chosen to stay: what it comes to is asked again
  await fbq(page, `.modal [data-mstay="${furn}"]`).click();
  const d2 = await until(async () => { const d = await dlg(); return d.go === `Merge into ${furnName}` && d.list[0].startsWith('Routines') ? d : null; }, 8000).catch(() => null);
  check('0.39.0b9 another one chosen to stay: the plan is read again, for that', !!d2 && asked.join() === [routines, furn].join() && !d2.off, { d2, asked });
  await fbq(page, `.modal [data-mstay="${routines}"]`).click();
  // what stands in the way, and what doesn't come, each said
  const p1 = await look(plan({}, { paused: true }));
  check('0.39.0b4 a function that is paused can\'t be merged away: said, and it can still be the one that stays', p1.off && p1.why.length === 1 && p1.why[0].startsWith(`${furnName} is paused. Resume it first`), p1);
  const p2 = await look(plan({}, { parked: ['Old lamp', 'Old fan'], named: ['Goodnight'] }));
  check('0.39.0b9 one with parked pieces, or whose label something acts on: each said, by name', p2.off && p2.why.length === 2 && /has 2 pieces parked for it \(Old lamp, Old fan\)/.test(p2.why[0]) && new RegExp(`Goodnight acts on everything with the label ${furnName}`).test(p2.why[1]), p2);
  const p3 = await look(plan({ over: [{ what: 'checks', label: routines, n: 51, most: 50 }] }));
  check('0.39.0b9 more than there can be together: refused before anything is done, in numbers', p3.off && p3.why.join() === 'Merged, there would be 51 saved checks, and a function can have 50. Delete some first.', p3);
  const p4 = await look(plan({ unread: ['Kitchen dashboard'] }, { used: ['Morning report'] }, { pins: 3, dismissed: 1, recipes: 2 }, { frames: 2, notes: 1, presets: 1, buttons: 4, versions: 3 }));
  check('0.39.0b9 everything that comes and everything that doesn\'t is in the plan\'s line', !p4.off && p4.list[0].startsWith(`${furnName}: 7 pieces move into Routines. With them: 2 saved checks, 1 rule, 3 pinned values, 1 dismissed problem, 2 recipes. Its 3 saved versions don't come`) && /2 frames, 1 note, 1 preset, 4 test buttons and monitors\./.test(p4.list[0]) && /Morning report uses the entities/.test(p4.list[0]) && (await fbq(page, '.modal .mgmunread').innerText()).includes('Kitchen dashboard'), p4);
  // not read: said, with a way to try again, and nothing can be merged
  page.allowFail = [/functions_board\/fn_merge_plan/, /functions_board\/fn_merge/];
  const p5 = await look(() => { throw Object.assign(new Error('The parked pieces couldn\'t be read'), { code: 'unreadable' }); });
  check('0.39.0b9 a plan that couldn\'t be read is never "nothing there": said, Merge off, and Try again', p5.off && p5.why.length === 1 && /couldn.t be read, so nothing can be merged yet: The parked pieces couldn't be read/.test(p5.why[0]) && p5.again && !p5.list.length, p5);
  fake.mergePlan = plan();
  await fbq(page, '.modal [data-act="merge-read"]').click();
  await until(async () => (!(await dlg()).off ? true : null), 8000);
  // changed between the look and the yes: nothing merged, and the plan as it is now is shown
  fake.mergeAnswer = { replanned: plan({ sig: 'sig-2' }, {}, { checks: 3 }) };
  await fbq(page, '.modal [data-act="merge-go"]').click();
  const p6 = await until(async () => { const d = await dlg(); return d.why.length ? d : null; }, 8000).catch(() => null);
  check('0.39.0b9 changed since it was looked at: nothing is merged, it says so, and shows what it comes to now', !!p6 && /Something in them changed since this was read\. Nothing was merged/.test(p6.why[0]) && /3 saved checks/.test(p6.list[0]) && !p6.off && (await el(page, (b) => b._data.functions.length)) === 2, p6);
  // the yes: what was reviewed is handed back, and the step it makes is the integration's to undo
  fake.mergeAnswer = async (m) => { await fake.boardChange([{ op: 'function', label: furn, to: 'out' }]); return { op: 'op-1', pieces: 7, plan: plan(), of: m.sig }; };
  await fbq(page, '.modal [data-act="merge-go"]').click();
  await until(() => el(page, (b) => (b._$.modal.hidden && b._data.functions.length === 1) || null), 15000).catch(() => null);
  await fake.idle(400);
  const last = fake.merges[fake.merges.length - 1];
  check('0.39.0b9 merged: asked for as it was reviewed (the plan\'s own mark), and said with one Undo', last.into === routines && last.from.join() === furn && last.sig === 'sig-2' && /Merged into Routines: 7 pieces moved\./.test(await said()) && /Undo/.test(await said()), { last, said: await said() });
  fake.mergeChanged = ['Filter due'];
  await el(page, (b) => b._undo());
  await fake.idle(300);
  check('0.39.0b9 its Undo asks the integration whether everything is as the merge left it, and asks the person when it isn\'t', !fake.mergesBack && /changed since, somewhere else/.test(await said()) && /Undo anyway/.test(await said()), await said());
  await fbq(page, '.toast button', { hasText: 'Undo anyway' }).click();
  await until(() => (fake.mergesBack ? true : null), 8000).catch(() => null);
  check('0.39.0b9 ... Undo anyway goes over what changed', !!fake.mergesBack && fake.mergesBack[0].op === 'op-1' && fake.mergesBack[0].dir === 'undo' && fake.mergesBack[0].force === true, fake.mergesBack);
  done();
});

// 0.39.0b4 Pick items narrowed by where a thing is, what it is and where it comes from, then ticked and added as ever
test('0.39.0 Pick items: filters by area, device class and integration', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await el(page, (b) => b._openManager('pick', '__new'));
  await until(() => el(page, (b) => b._$.page.querySelectorAll('.picks label.pick').length > 5 || null), 10000);
  const filt = () => el(page, (b) => Object.fromEntries([...b._$.page.querySelectorAll('.pfilt select')].map((x) => [x.dataset.pf, { on: x.value, opts: [...x.options].map((o) => o.textContent) }])));
  const list = () => el(page, (b) => [...b._$.page.querySelectorAll('.picks label.pick b')].map((x) => x.textContent));
  const all = (await el(page, (b) => b._pickIndex().length)), f0 = await filt();
  check('0.39.0b4 Pick items has three filters, each listing what this home has: areas, device classes by name, integrations', !!f0.area && !!f0.dc && !!f0.int && f0.dc.opts[0] === 'Any' && f0.dc.opts.includes('Door') && f0.dc.opts.includes('Motion') && f0.area.opts.at(-1) === 'No area' && f0.int.opts.length > 1 && !(await fbq(page, '.pfilt [data-act="mgr-pf-clear"]').count()), f0);
  await fbq(page, '.pfilt select[data-pf="dc"]').selectOption('door');
  const keys = () => el(page, (b) => [...b._$.page.querySelectorAll('.picks [data-pick]')].map((x) => x.dataset.pick).sort());
  const want = (f) => el(page, (b, src) => b._pickIndex().filter((r) => !r.diag && (new Function('r', 'return ' + src))(r)).map((r) => r.key).sort(), f);
  const doors = await keys(), isDoor = await want("r.dcs.includes('door')");
  check('0.39.0b4 a device class chosen: only what is of it (a device by any of its entities), counted on the kinds, with a way to clear', doors.length >= 2 && JSON.stringify(doors) === JSON.stringify(isDoor) && doors.some((k) => k.startsWith('device:')) && (await el(page, (b) => b._$.page.querySelector('.pchips [data-ptype="all"] span').textContent)) === String(doors.length) && (await fbq(page, '.pfilt [data-act="mgr-pf-clear"]').count()) === 1, { doors, isDoor });
  // (a word some door has and something that is no door has too: the search alone would list both)
  const word = await el(page, (b) => { const rows = b._pickIndex().filter((r) => !r.diag), door = rows.filter((r) => r.dcs.includes('door')), rest = rows.filter((r) => !r.dcs.includes('door')); for (const r of door) for (const w of r.name.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 3)) if (rest.some((o) => o.hay.includes(w)) && !door.every((d) => d.hay.includes(w))) return w; for (const r of door) for (const w of r.name.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 3)) if (rest.some((o) => o.hay.includes(w))) return w; return null; });
  await fbq(page, '.page .search').fill(word || 'door');
  const typed = await keys(), isTyped = await want(`r.dcs.includes('door') && r.hay.includes(${JSON.stringify(word || 'door')})`);
  check('0.39.0b4 ... narrowed further by what is typed', !!word && typed.length >= 1 && JSON.stringify(typed) === JSON.stringify(isTyped), { word, typed, isTyped });
  await fbq(page, '.page .search').fill('');
  await until(async () => ((await keys()).length === doors.length ? true : null), 5000).catch(() => null);
  await fbq(page, '.page [data-act="mgr-pickall"]').click();
  check('0.39.0b4 ... and Select all shown ticks just those', (await el(page, (b) => [...b._pick].sort().join())) === doors.join());
  const an = f0.area.opts.find((o) => o !== 'Any' && o !== 'No area');
  if (an) {
    await fbq(page, '.pfilt select[data-pf="area"]').selectOption({ label: an });
    const both = await list(), idx = await el(page, (b, a) => b._pickIndex().filter((r) => !r.diag && r.area === a && r.dcs.includes('door')).length, an);
    check('0.39.0b4 two filters together: what is of both', both.length === idx, { an, both, idx });
  }
  await fbq(page, '.pfilt [data-act="mgr-pf-clear"]').click();
  const f1 = await filt();
  check('0.39.0b4 Clear filters: everything again, what was ticked still ticked', f1.dc.on === '' && f1.area.on === '' && (await el(page, (b) => b._pick.size)) === doors.length && +(await el(page, (b) => b._$.page.querySelector('.pchips [data-ptype="all"] span').textContent.replace(/\D/g, ''))) > 2 && all > 2, { f1, all });
  // (from the registry, not the list's own index: an entity of a device, and the integration it comes from)
  const intg = await el(page, (b) => { const e = b._ents.find((x) => x.device_id && x.platform && !x.disabled_by && b._devMap.has(x.device_id)); return e ? { int: e.platform, key: 'device:' + e.device_id } : null; });
  if (intg) await fbq(page, '.pfilt select[data-pf="int"]').selectOption(intg.int).catch(() => {});
  await fbq(page, '.pchips [data-ptype="devices"]').click();
  check('0.39.0b4 a device is found by the integration its entities come from', !!intg && (await el(page, (b, k) => !!b._$.page.querySelector(`.picks [data-pick="${k}"]`), intg.key)), intg);
  done();
});

// 0.39.0b5 The soft rule: a piece added to a function leaves the one it was in, unless the person says to keep it in both.
// Nothing complains of a piece in two functions; it is only never made so by accident.
test('0.39.0 One home for a piece unless chosen: adding moves it, Keep in both is a choice, and what is another function\'s isn\'t taken unasked', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i);
  const morning = await el(page, (b) => b._data.functions.find((l) => /morning/i.test(b._fnName(l)))), SCRIPT = 'script.close_garage';
  const labels = async (id) => (await el(page, (b, k) => ((b._entMap.get(k) || {}).labels || []).filter((l) => b._data.functions.includes(l)).map((l) => b._fnName(l)).sort().join('+'), id));
  const said = () => el(page, (b) => { const t = b.shadowRoot.querySelector('.toast'); return t ? { text: t.textContent.replace(/\s+/g, ' ').trim(), acts: [...t.querySelectorAll('button')].map((x) => x.textContent.trim()) } : null; });
  const settle = async () => { await fake.idle(300); await el(page, (b) => b._loadRegistries()); };
  const says = async (re) => (await until(async () => { const t = await said(); return t && re.test(t.text) ? t : null; }, 10000).catch(() => null)) || said();   // (the words come after the change)
  const pick = async () => { await el(page, (b, m) => b._openManager('pick', m), morning); await until(() => el(page, (b) => b._$.page.querySelectorAll('.picks label.pick').length > 5 || null), 10000); await fbq(page, '.page .search').fill('close garage'); await fbq(page, `.picks input[data-pick="${SCRIPT}"]`).check(); };
  const foot = () => el(page, (b) => (b._$.page.querySelector('.mgr .dft') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim());
  // ---- Pick items: a piece of Garage added to Morning
  await pick();
  const rowSays = await el(page, (b, k) => b._$.page.querySelector(`.picks input[data-pick="${k}"]`).closest('label').textContent.replace(/\s+/g, ' ').trim(), SCRIPT);
  check('0.39.0b5 Pick items says which function a piece is in, and before adding that it will move', /in Garage/.test(rowSays) && /1 is in another function: it moves here\./.test(await foot()) && !(await el(page, (b) => b._$.page.querySelector('[data-mboth]').checked)), { rowSays, foot: await foot() });
  await fbq(page, '.page [data-act="mgr-pick-add"]').click();
  await until(async () => ((await labels(SCRIPT)) === 'Morning' ? true : null), 10000).catch(() => null);
  const t1 = await says(/It moved here/);
  check('0.39.0b5 added: it is in the function it was added to and no longer in the other, said with where from', (await labels(SCRIPT)) === 'Morning' && !!t1 && /It moved here from Garage\./.test(t1.text) && t1.acts.includes('Undo') && t1.acts.includes('Keep in both'), { l: await labels(SCRIPT), t1 });
  await el(page, (b) => { const a = b._toastActs.find((x) => x.text === 'Keep in both'); return a && a.fn(); });
  await until(async () => ((await labels(SCRIPT)) === 'Garage+Morning' ? true : null), 10000).catch(() => null);
  check('0.39.0b5 Keep in both: it is in both, as a step of its own', (await labels(SCRIPT)) === 'Garage+Morning' && /It is in Garage too\./.test(((await says(/It is in Garage too/)) || {}).text || ''), { l: await labels(SCRIPT), t: await said() });
  await el(page, (b) => b._undo()); await settle();
  const u1 = await labels(SCRIPT);
  await el(page, (b) => b._undo()); await settle();
  check('0.39.0b5 Undo takes back the keeping, and Undo again the move: it is where it was', u1 === 'Morning' && (await labels(SCRIPT)) === 'Garage', { u1, now: await labels(SCRIPT) });
  // ---- the deliberate choice, made before: ticked, it is added and stays
  await pick();
  await fbq(page, '.page [data-mboth]').check();
  check('0.39.0b5 with "Keep a piece in the function it is in, too" ticked, the foot says it stays', /1 is in another function: it stays there too\./.test(await foot()), await foot());
  await fbq(page, '.page [data-act="mgr-pick-add"]').click();
  await until(async () => ((await labels(SCRIPT)) === 'Garage+Morning' ? true : null), 10000).catch(() => null);
  check('0.39.0b5 ... and it is in both, with nothing said of a move', (await labels(SCRIPT)) === 'Garage+Morning' && !/moved/.test(((await said()) || {}).text || ''), { l: await labels(SCRIPT), t: await said() });
  await el(page, (b) => b._undo()); await settle();
  // ---- a related automation added from the board moves too
  const BED = 'automation.fb_bedtime';
  await addPiece(page, fake, BED, { alias: 'Bedtime', description: '', mode: 'single', triggers: [{ trigger: 'time', at: '22:30:00' }], conditions: [], actions: [{ action: 'script.close_garage' }] }, [morning]);
  await openFn(page, /garage/i);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k) && b._model.nodes.get(k).kind === 'suggest') || null, BED), 8000);
  await el(page, (b, k) => { b._select(k); return b._nodeAction('add', null); }, BED).catch(() => null);
  await until(async () => ((await labels(BED)) === 'Garage' ? true : null), 10000).catch(() => null);
  const t2 = await says(/It moved here/);
  check('0.39.0b5 a related automation added from the board leaves the function it was in, said the same way', (await labels(BED)) === 'Garage' && !!t2 && /It moved here from Morning\./.test(t2.text) && t2.acts.includes('Keep in both'), { l: await labels(BED), t2 });
  // ---- Sort into functions: a detected group doesn't take another function's piece unasked
  await addPiece(page, fake, 'automation.fb_night_one', { alias: 'Night: lamps off', description: '', mode: 'single', triggers: [{ trigger: 'time', at: '23:00:00' }], conditions: [{ condition: 'state', entity_id: 'input_boolean.fb_night', state: 'on' }], actions: [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }] });
  await addPiece(page, fake, 'automation.fb_night_two', { alias: 'Night: flag on', description: '', mode: 'single', triggers: [{ trigger: 'time', at: '22:00:00' }], conditions: [], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: 'input_boolean.fb_night' } }] }, [morning]);
  await fake.setState('input_boolean.fb_night', 'off', { friendly_name: 'Night', editable: true });
  await el(page, (b) => { b._store.changed('cfg:'); b._store.changed('reg'); return b._loadRegistries(); });
  await el(page, (b) => { b._mgr.cands = null; b._mgr.both = false; return b._openManager('detect'); });
  await until(() => el(page, (b) => (b._mgr.cands && !b._mgr.scanning && b._$.page.querySelector('.mgr .cand')) || null), 20000);
  const night = () => el(page, (b) => { const c = b._mgr.cands.find((x) => x.members.includes('automation.fb_night_one')); return c ? { fn: c.fn, key: c.key, members: c.members, keep: [...c.keep], i: b._mgr.cands.indexOf(c) } : null; });
  const n1 = await night();
  const note = n1 ? await el(page, (b, k) => (b._$.page.querySelector(`.cand[data-key="${k}"] .crow`) || { textContent: '' }).textContent.replace(/\s+/g, ' '), n1.key) : '';
  check('0.39.0b5 a new group with a piece of another function in it: that piece is not ticked, and the row says so', !!n1 && !n1.fn && n1.members.includes('automation.fb_night_two') && n1.keep.includes('automation.fb_night_one') && !n1.keep.includes('automation.fb_night_two') && /1 in Morning, not ticked/.test(note), { n1, note });
  if (!n1) return;
  await fbq(page, `.page .cand[data-key="${n1.key}"] [data-act="mgr-expand"]`).click();
  const mem = await el(page, (b, k) => { const x = b._$.page.querySelector(`.cand[data-key="${k}"] input[data-id="automation.fb_night_two"]`); return x ? { on: x.checked, off: x.disabled, says: x.closest('label').textContent.replace(/\s+/g, ' ').trim() } : null; }, n1.key);
  check('0.39.0b5 ... its row says whose it is and what a tick does', !!mem && !mem.on && !mem.off && /in Morning: tick it to move it here/.test(mem.says), mem);
  await fbq(page, '.page [data-mboth]').check();
  const n2 = await night();
  check('0.39.0b5 with keeping in both chosen, it is ticked like the rest', !!n2 && n2.keep.includes('automation.fb_night_two'), n2);
  done();
});

test('0.21.0 Import: tabs, one primary that counts and says why it is off', async ({ browser }) => {
  const { ctx, page } = await session(browser);
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const look = () => el(page, (b) => {
    const d = b._$.page.querySelector('.mgr'), go = d.querySelector('.dft [data-act="mgr-import-sel"]');
    return { tabs: [...d.querySelectorAll('.fbtabs [role="tab"]')].map((x) => x.textContent + (x.getAttribute('aria-selected') === 'true' ? '*' : '')),
      prim: d.querySelectorAll('.fbb-primary, button.primary').length, off: go.disabled, text: go.textContent, why: (d.querySelector('#fbdlgwhy') || {}).textContent || '' };
  });
  const a = await look();
  check('0.21.0 Import: Detected functions, Labels and Pick items are tabs, the first chosen', a.tabs.join('|') === 'Detected functions*|Labels|Pick items', a);
  check('0.21.0 Import: nothing ticked, its one primary is off and says why', a.prim === 1 && a.off && /Tick what to import, or two or more to merge/.test(a.why), a);
  await fbq(page, '.page input[data-csel]').first().check();
  const b = await look();
  check('0.21.0 Import: one ticked, the primary says how many', b.prim === 1 && !b.off && b.text === 'Import 1 function' && /^\d+ pieces into 1 function: /.test(b.why), b);
  check('0.21.0 Import: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.22.1 Detected functions can add a row's pieces to the function that's open, rather than make a new one; one undo
// step takes them back out
test('0.22.1 Import: a detected group added to the open function', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const lid = await el(page, async (b) => { const rec = b._rec(), st = await b._createFn({ name: 'Target', icon: 'mdi:target' }, rec); b._keep(rec, { label: st.lid, text: 'make Target' }); await b._loadRegistries(); await b._open(st.lid); return st.lid; });
  await el(page, (b) => b._openManager('detect'));
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const title = await el(page, (b) => { const x = b._$.page.querySelector('[data-act="mgr-to-open"]'); return x && x.getAttribute('title'); });
  check('0.22.1 each detected row offers to add its pieces to the open function, by name', /Add these pieces to Target/.test(title || ''), title);
  const ids = await el(page, (b) => { const c = b._mgr.cands[0]; return c.members.filter((id) => c.keep.has(id) && b._canLabel(id)); });
  if (title) await fbq(page, '.page [data-act="mgr-to-open"]').first().click();
  await until(async () => (await el(page, (b) => !b._mgr.busy)) || null, 10000);
  const labelled = await el(page, (b, a) => a.ids.filter((id) => ((b._entMap.get(id) || {}).labels || []).includes(a.lid)), { ids, lid });
  check('0.22.1 its pieces have the open function\'s label', ids.length > 0 && labelled.length === ids.length, { ids, labelled });
  // (the labels' news can come after the answers: the rows follow it)
  const row = await until(() => el(page, (b, l) => b._mgr.cands.some((c) => c.fn === l) || null, lid), 10000).catch(() => null);
  check('0.22.1 ... and the row is the open function now', row, null);
  await el(page, (b) => b._undo());
  await fake.idle(500);
  const left = await el(page, async (b, a) => { await b._loadRegistries(); return a.ids.filter((id) => ((b._entMap.get(id) || {}).labels || []).includes(a.lid)); }, { ids, lid });
  check('0.22.1 ... one Undo takes them back out', left.length === 0, left);
  check('0.22.1 add to the open function: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 with no functions yet, the import\'s page is over the welcome: Back shows the welcome again', async ({ browser, fake }) => {
  const s = await session(browser, 'owner');
  const page = s.page;
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
  const open = await el(page, (b) => ({ pg: b._page && b._page.page, at: location.pathname, inert: b._$.vp.inert }));
  check('0.37.0 from the welcome, Import opens the Sort into functions page at its address', open.pg === 'sort' && open.at === '/functions/-/sort' && open.inert, open);
  await page.goBack();
  await until(() => el(page, (b) => (!b._page) || null), 8000).catch(() => null);
  const back = await el(page, (b) => ({ pg: b._page, hidden: b._$.page.hidden, wel: !!b.shadowRoot.querySelector('.empty.wel [data-act="import"]'), inert: b._$.vp.inert }));
  check('0.37.0 Back from it, with no functions, is the welcome again (there is no Home yet)', back.pg === null && back.hidden && back.wel && !back.inert, back);
  await page.goForward();
  await until(() => el(page, (b) => (b._page && b._page.page === 'sort') || null), 8000).catch(() => null);
  await fbq(page, '.page [data-act="mgr-selall"]').click();
  await fbq(page, '.page [data-act="mgr-import-sel"]').click();
  await until(() => el(page, (b) => (!b._page && b._model && b._data.functions.length >= 3) || null), 20000).catch(() => null);
  const done = await el(page, (b) => ({ pg: b._page, fns: b._data.functions.length, cur: b._data.ui.current, at: location.pathname }));
  check('0.37.0 the first import done, the first function is open at its address', done.pg === null && done.fns >= 3 && done.at === '/functions/' + done.cur, done);
  check('0.37.0 nothing unknown asked (first import)', fake.unknown.length === 0, fake.unknown);
  await s.ctx.close();
});

// 0.39.2 The page opened by itself (from Home, a link, a reload) has no function drawn under it. A group merged into a function opened that
// function, with the rest still to be sorted.
test('0.39.2 Sort into functions: a merge or an import leaves you there, with the way to the function', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser, 'owner');
  await openImport(page);
  await card(page, await rowWith(page, 'automation.garage_left_open')).locator('[data-act="mgr-import-one"]').click();
  const lid = await until(() => el(page, (b) => (!b._page && b._model && b._data.functions[0]) || null), 15000);
  await until(() => ((fake.store.data.functions || []).length ? true : null), 10000);
  await fake.idle(400);
  await page.goto('http://fake.ha/functions/-/sort');
  await until(() => el(page, (b) => (b._mgr && b._mgr.cands && !b._mgr.scanning) || null), 20000);
  const at = () => el(page, (b) => ({ at: location.pathname, page: b._page && b._page.page, drawn: !!b._model, rows: b._$.page.querySelectorAll('.mgr .cand').length, acts: [...b.shadowRoot.querySelectorAll('.toast button')].map((x) => x.textContent.trim()) }));
  const before = await at();
  check('0.39.2 the page opened at its address: no function is drawn under it', before.page === 'sort' && !before.drawn, before);
  const g = await rowWith(page, 'automation.garage_left_open'), m = await rowWith(page, 'automation.morning_lights_and_blinds');
  await card(page, g).locator('input[data-csel]').check();
  await card(page, m).locator('input[data-csel]').check();
  await fbq(page, '.page [data-act="mgr-merge-sel"]').click();
  await until(async () => ((await hasLabel(page, 'automation.morning_lights_and_blinds', lid)) && (await el(page, (b) => !b._mgr.busy))) || null, 15000);
  // (the labels' news reads the registries again a moment later: that doesn't open it either)
  await page.waitForTimeout(1500);
  await fake.idle(400);
  const merged = await at();
  check('0.39.2 a group merged into a function: still in Sort into functions, with Undo and Go there', merged.page === 'sort' && merged.at === '/functions/-/sort' && merged.rows > 1 && merged.acts.includes('Undo') && merged.acts.includes('Go there'), merged);
  const other = (await rows(page)).find((c) => !c.fn);
  await card(page, other).locator('[data-act="mgr-import-one"]').click();
  await until(() => el(page, (b) => (!b._mgr.busy && b._data.functions.length === 2) || null), 15000);
  await fake.idle(400);
  const one = await at();
  check('0.39.2 ... and so does a group imported after the first', one.page === 'sort' && one.acts.includes('Go there'), one);
  await fbq(page, '.toast button').filter({ hasText: 'Go there' }).click();
  const there = await until(() => el(page, (b) => (!b._page && b._model && b._model.label) || null), 10000).catch(() => null);
  check('0.39.2 Go there opens what was made', !!there && there !== lid, there);
  check('0.39.2 staying in Sort into functions: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1b6 an import undone and redone: exactly what it did, under the new ids', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const ids = ['cover.garage_door', 'automation.garage_left_open'];
  const scopeOf = (id) => (id.startsWith('automation.') ? 'automation' : null);
  const filedBefore = Object.fromEntries(ids.map((id) => [id, ((fake.entities.get(id) || {}).categories || {})[scopeOf(id)] || null]));
  const r = await el(page, (b, x) => b._importGroup('Side gate', 'mdi:gate', 'indigo', x, true), ids);
  const lid = labelNamed(fake, 'Side gate'), cat = catOf(fake, 'Side gate')[0];
  const has = (id, l) => ((fake.entities.get(id) || {}).labels || []).includes(l);
  const filed = (id) => ((fake.entities.get(id) || {}).categories || {})[scopeOf(id)] || null;
  check('0.37.1b6 an import: the label on each piece, an automation with no category filed under the new one', !!lid && r.done.length === 2 && ids.every((id) => has(id, lid)) && (filedBefore['automation.garage_left_open'] ? true : filed('automation.garage_left_open') === cat), { lid, cat, r, filedBefore });
  await el(page, (b) => b._undo());
  await until(() => !labelNamed(fake, 'Side gate') || null, 8000);
  check('0.37.1b6 ... undone: off each piece, the label and the category deleted, each piece filed as it was', ids.every((id) => !has(id, lid)) && !catOf(fake, 'Side gate')[0] && ids.every((id) => !scopeOf(id) || filed(id) === filedBefore[id]) && !(await el(page, (b, l) => b._data.functions.includes(l), lid)), { filed: ids.map(filed) });
  await el(page, (b) => b._redo());
  const lid2 = await until(() => labelNamed(fake, 'Side gate'), 8000);
  await until(() => ids.every((id) => has(id, lid2)) || null, 8000);
  const cat2 = catOf(fake, 'Side gate')[0];
  check('0.37.1b6 ... redone: the same pieces under the new label, filed under the new category as before, and on the list', !!lid2 && cat2 !== cat && ids.every((id) => has(id, lid2)) && (filedBefore['automation.garage_left_open'] ? true : filed('automation.garage_left_open') === cat2) && (await el(page, (b, l) => b._data.functions.includes(l), lid2)), { lid2, cat2 });
  check('0.37.1b6 an import, undone and redone: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.39.0b10 what one press writes is said beside it: how many pieces, into how many functions, and what each piece gets
test('0.39.0 Sort says beside its button how many pieces go into how many functions, and that each gets its label, and its category', async ({ browser }) => {
  const { page } = await session(browser);
  await openImport(page);
  for (const i of [0, 1]) await fbq(page, '.page .mgr input[data-csel]').nth(i).click();
  const foot = () => el(page, (b) => { const f = b._$.page.querySelector('.mgr .dft'), g = b._mgr, ids = new Set([...g.sel].flatMap((i) => (g.cands[i].fn ? [] : g.cands[i].members.filter((id) => g.cands[i].keep.has(id))))); return { says: f.textContent.replace(/\s+/g, ' ').trim(), n: ids.size, fns: g.sel.size }; });
  const a = await foot();
  check('0.39.0b10 the pieces and the functions are counted, and what each gets is said: its function\'s label, and its category if it has none', a.n > 3 && a.fns > 1 && a.says.includes(`${a.n} pieces into ${a.fns} functions: each gets its function’s label, and its category if it has none.`), a);
  const first = await el(page, (b) => { const g = b._mgr; return g.cands[[...g.sel][0]].key; });
  await fbq(page, `.page .cand[data-key="${first}"] [data-act="mgr-expand"]`).click();
  await fbq(page, `.page .cand[data-key="${first}"] input[data-cmem]`).first().click();
  const c = await until(async () => { const v = await foot(); return v.n === a.n - 1 ? v : null; }, 4000).catch(foot);
  check('0.39.0b10 ... a piece unticked is one fewer', c.n === a.n - 1 && c.says.includes(`${c.n} pieces into ${c.fns} functions`), c);
  check('0.39.0b10 Sort: no errors', page.logs.length === 0, page.logs);
});

test.afterAll(() => done());
