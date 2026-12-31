// One history: what was changed about the function and what its checks said, among what ran; the difference, what followed, and
// one piece put back. (What is kept, and when, is tests/backend/test_fnlog.py.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece, toastSaid } = require('./common');
const { check, done } = suite('board-fnlog');
const K = 'automation.fb_dawn', LIGHT = 'light.bed_light', H = 3600;
const cfg = (at) => ({ alias: 'Dawn light', description: '', mode: 'single', triggers: [{ trigger: 'time', at }], conditions: [], actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT } }] });

// 0.39.0b5 A piece two functions have is each one's to rewrite by a version. The switch says which pieces it rewrote that
// another function has too, and the edit found in that other function says by what (tests/backend/test_switching.py,
// test_fnlog.py: what is kept; here, its words)
test('0.39.0 History says when a version rewrote a piece another function has too, and in that function by what', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), now = Date.now() / 1000;
  fake.fnlog = { [lid]: [
    { id: 'm1', at: now - 3 * H, kind: 'version_made_active', version: 'Winter', by: 'Home Assistant', code: 'shared', why: 'Close garage; Morning', items: ['script.close_garage'] },
    { id: 'm2', at: now - 2.5 * H, kind: 'version_made_active', version: 'Summer', by: 'Pat' },
    { id: 'e1', at: now - 2 * H, kind: 'edited', items: ['script.close_garage'], code: 'by_switch', why: 'Morning', version: 'Weekend' },
    { id: 'e2', at: now - 1 * H, kind: 'edited', items: ['script.close_garage'], code: 'by_switch', why: 'Morning' },
  ] };
  await el(page, (b) => { b._early = null; return b._openDebug(); });
  const rows = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.dtl .dbrow.k-edit')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  await until(async () => ((await rows()).length === 4 ? true : null), 10000).catch(() => null);
  const all = await rows(), has = (re) => all.find((t) => re.test(t)) || '';
  check('0.39.0b5 a switch that rewrote a piece another function has too says which piece and whose it is as well, whoever asked', /Version made active: Winter.*Home Assistant.*It rewrote Close garage, which Morning has too/.test(has(/Winter/)) && !/rewrote/.test(has(/Summer/)), all);
  check('0.39.0b5 an edit made by another function\'s version says which function and which version', /Edited: Close garage.*By Morning: its version "Weekend" was made active, and both functions have this/.test(has(/Weekend/)), all);
  check('0.39.0b5 ... and with no version\'s name known, still whose', all.some((t) => /By Morning: a version of it was made active, and both functions have this/.test(t)), all);
  done();
});

test('0.39.0 History has the edits and the checks among the runs, says what an edit changed and what followed, and puts it back', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i), now = Date.now() / 1000, iso = (t) => new Date(t * 1000).toISOString();
  await addPiece(page, fake, K, cfg('05:00:00'), [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  const id = Object.keys(fake.autos).find((x) => fake.autos[x].alias === 'Dawn light'), piece = (at) => ({ dom: 'automation', id, name: 'Dawn light', cfg: Object.assign({ id }, cfg(at)) });
  const chk = (n, why) => Object.assign({ id: 'c' + n, name: 'Check ' + n }, why ? { why } : {});
  fake.fnlog = { [lid]: [
    { id: 'v1', at: now - 90 * H, kind: 'version_saved', version: 'Summer', by: 'Pat' },
    { id: 'e1', at: now - 50 * H, kind: 'edited', items: [K] },
    { id: 'k1', at: now - 49 * H, kind: 'checks', ok: [chk(1), chk(2)], failed: [], unsure: [] },
    { id: 'e2', at: now - 5 * H, kind: 'edited', items: [K] },
    { id: 'k2', at: now - 4 * H, kind: 'checks', ok: [chk(1)], failed: [chk(2, 'Bed Light must not stay on for longer than 30 min')], unsure: [] },
  ] };
  // (before it, it ran a script too)
  const before = piece('05:30:00'); before.cfg.actions = before.cfg.actions.concat({ action: 'script.close_garage' });
  fake.logChanges = { e2: { [K]: [before, piece('05:00:00')] } };
  const tr = (h, exec) => ({ domain: 'automation', item_id: id, run_id: 'r' + h, state: 'stopped', script_execution: exec, last_step: 'action/0', timestamp: { start: iso(now - h * H), finish: iso(now - h * H + (h === 0.1 ? 300 : 4)) }, ...(exec === 'error' ? { error: 'boom' } : {}) });
  fake.traces = [tr(3, 'finished'), tr(2, 'error'), tr(0.1, 'finished')];
  fake.early = { runs: { [K]: Array.from({ length: 10 }, (_, i) => [now - (12 - i) * 24 * H, 4, 'finished']).concat([[now - 3 * H, 4, 'finished'], [now - 2 * H, 4, 'error'], [now - 0.1 * H, 300, 'finished']]) } };
  await el(page, (b) => { b._early = null; return b._openDebug(); });
  const rows = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.dtl .dbrow:not(.note)')].map((x) => [x.className.match(/k-(\w+)/)[1], x.querySelector('.dm').textContent.replace(/\s+/g, ' ')]));
  await until(async () => ((await rows()).filter(([k]) => k === 'edit').length === 3 && (await el(page, (b) => !!b._dbg && !b._dbg.filling && b._dbg.from < Date.now() - 36e5)) ? true : null), 10000).catch(() => null);
  const all = await rows();
  check('0.39.0 all of it is one list, newest first: the edits, what the checks said, and the runs between them', all.filter(([k]) => k !== 'state' && k !== 'call').map(([k]) => k).join() === 'run,run,run,check,edit,check,edit,edit', all);
  check('0.39.0 ... each in words: what was edited, which version by whom, which check fails', all.some(([k, t]) => k === 'edit' && /^Edited: Dawn light/.test(t)) && all.some(([, t]) => /Version saved: Summer.*Pat/.test(t)) && all.some(([k, t]) => k === 'check' && /A check fails: Check 2.*must not stay on/.test(t)) && all.some(([k, t]) => k === 'check' && /All 2 checks pass/.test(t)), all);
  const cant = await el(page, (b) => b._flWords({ kind: 'check', ents: [], row: { ok: [], failed: [], unsure: [{ id: 'c2', name: 'Check 2', why: 'it reads Sun, which the check didn\'t capture.' }] } }));
  check('0.39.0b10 ... and one that can\'t tell why, as a sentence of its own', cant.main === 'A check can\'t tell: Check 2' && /^It reads Sun/.test(cant.sub), cant);
  await until(async () => ((await rows()).some(([k, t]) => k === 'run' && /usually about/.test(t)) ? true : null), 12000).catch(() => null);
  const slow = (await rows()).find(([k, t]) => k === 'run' && /usually about/.test(t));
  check('0.39.0 a run far longer than that automation\'s own says so where it is', !!slow && /took 5 min, usually about 4 s/.test(slow[1]), slow || (await rows()));

  // the edit picked: what it changed, and what came after
  await fbq(page, '.drawer [data-act="dbg-flt"][data-v="edit"]').click();
  await fbq(page, '.drawer .dtl .dbrow.k-edit').first().click();
  await until(() => el(page, (b) => (b._$.drawer.querySelector('.fldet .vdiff-box') ? true : null)), 8000).catch(() => null);
  const det = await el(page, (b) => { const x = b._$.drawer.querySelector('.fldet'); return x && x.textContent.replace(/\s+/g, ' '); });
  check('0.39.0 an edit picked opens under it: the difference, in words', /now: at 05:00:00 \(it was: at 05:30:00\)/.test(det || ''), det);
  check('0.39.0b10 ... an action by the name Home Assistant has for it, a script as one that is run', /Removed action: Run Close garage/.test(det || ''), det);
  check('0.39.0 ... and what followed it: runs, how many failed, and the checks after it', /Since then: 3 runs\. 1 ended in an error\. A check fails: Check 2/.test(det || ''), det);
  await el(page, (b) => { b._dbgFlt = 'edit'; b._dbgPick('log:e1'); });
  await until(() => el(page, (b) => (/isn't kept/.test((b._$.drawer.querySelector('.fldet') || {}).textContent || '') ? true : null)), 5000).catch(() => null);
  const old = await el(page, (b) => b._$.drawer.querySelector('.fldet').textContent.replace(/\s+/g, ' '));
  check('0.39.0 ... one whose pieces weren\'t kept says so, and what followed stops at the next change', /What it was before isn't kept/.test(old) && /Until the next change:/.test(old) && /All 2 checks pass/.test(old), old);

  // (0.39.0) a piece a change deleted can be made again; a helper's settings can be put back
  fake.logChanges.e9 = { 'script.fb_gone_chime': [{ dom: 'script', id: 'fb_gone_chime', name: 'Chime', cfg: { alias: 'Chime', sequence: [] } }, null], [K]: [piece('05:30:00'), null] };
  fake.fnlog[lid].push({ id: 'e9', at: now - 600, kind: 'edited', items: ['script.fb_gone_chime', K] });
  await el(page, (b) => b._dbgReload()); await until(() => el(page, (b) => (b._dbg && b._dbg.entries.some((e) => e.id === 'log:e9') ? true : null)), 8000).catch(() => null); await el(page, (b) => { b._dbgFlt = 'edit'; b._dbgPick('log:e9'); });
  await fbq(page, '.drawer .fldet [data-act="fl-remake"]').first().waitFor({ timeout: 8000 }).catch(() => null);
  const mk = await el(page, (b) => [...b._$.drawer.querySelectorAll('.fldet [data-act="fl-remake"]')].map((x) => x.textContent.trim()));
  check('0.39.0 a deleted piece can be made again from the log; one that is there again isn\'t offered', mk.join() === 'Make Chime again', mk);
  await fbq(page, '.drawer .fldet [data-act="fl-remake"]').click();
  const made = await toastSaid(page, /Chime is made again, as it was/);
  check('0.39.0 ... asked of the integration, by which change and which piece', !!made && JSON.stringify(fake.remade) === JSON.stringify([{ label: lid, row: 'e9', entity_id: 'script.fb_gone_chime' }]), [made, fake.remade]);

  // put back, as an undo step
  await el(page, (b) => b._dbgPick('log:e2'));
  await fbq(page, '.drawer .fldet [data-act="fl-back"]').click();
  await toastSaid(page, /as it was before that change/);
  check('0.39.0 put back: the automation is as it was, by an undo step', fake.autos[id].triggers[0].at === '05:30:00' && /put back as it was/.test(await el(page, (b) => (b._undoStack[b._undoStack.length - 1] || {}).text || '')), fake.autos[id].triggers);
  await el(page, (b) => b._undo());
  await until(() => (fake.autos[id].triggers[0].at === '05:00:00' ? true : null), 8000).catch(() => null);
  check('0.39.0 ... and Undo takes it back', fake.autos[id].triggers[0].at === '05:00:00', fake.autos[id].triggers);
  fake.autos[id].triggers[0].at = '06:00:00';
  await fbq(page, '.drawer .fldet [data-act="fl-back"]').click();
  const no = await toastSaid(page, /changed again since/);
  check('0.39.0 changed again since: refused, and nothing is written', !!no && fake.autos[id].triggers[0].at === '06:00:00', [no, fake.autos[id].triggers]);

  // how long it is kept
  await fbq(page, '.drawer [data-act="fl-keep"]').click();
  await fbq(page, '.menu [data-act="fl-days"][data-d="30"]').click();
  await toastSaid(page, /kept for 30 days/);
  check('0.39.0 how long changes are kept is the person\'s to say', fake.logDays === 30, fake.logDays);
  done();
});

test('0.39.0 A function\'s checks run after an edit are put in its history when they say something new', async ({ browser, fake }) => {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i);
  await el(page, async (b, l) => { await fbSeed(b, l, [{ id: 'c1', name: 'Nothing moves', at: Date.parse('2026-01-12T12:00:00Z'), start: { 'sun.sun': { state: 'below_horizon', attributes: {} }, 'cover.garage_door': { state: 'closed', attributes: {} }, 'timer.garage_open': { state: 'idle', attributes: { duration: '0:15:00' } } }, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'state', id: 'cover.garage_door', state: 'closed' }] }]); return b._runChecks(l, null, true); }, lid);
  await until(() => (((fake.fnlog || {})[lid] || []).length ? true : null), 8000).catch(() => null);
  const one = ((fake.fnlog || {})[lid] || []).map((r) => [r.kind, r.ok.length]);
  await el(page, (b, l) => b._runChecks(l, null, true), lid);
  await new Promise((r) => setTimeout(r, 300));
  check('0.39.0 the checks\' answer is kept once, not each time they run', JSON.stringify(one) === '[["checks",1]]' && fake.fnlog[lid].length === 1, fake.fnlog);
  done();
});
