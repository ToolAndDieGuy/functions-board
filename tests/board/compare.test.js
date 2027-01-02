// An unsaved edit compared with what is saved: its answer, changed again in place, a rule added on the way, history, the
// sandbox and back, and that nothing is ever in the way of Save. (What it must answer in each case is held to Home Assistant's
// own record in tests/compare.test.js, and on its core in tests/judge.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { deployIt, imported, el, addPiece } = require('./common');
const { check, done } = suite('board-compare');
const K = 'automation.fb_dawn', LIGHT = 'light.bed_light', AWAY = 'input_boolean.fb_away', T0 = Date.parse('2026-01-12T09:50:00Z');
const cfg = (at, more = {}) => ({ alias: 'Dawn light', description: '', mode: 'single', triggers: [{ trigger: 'time', at }], conditions: [{ condition: 'state', entity_id: AWAY, state: 'off' }], actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT } }], ...more });
// (the garage's own automations read the sun: a check has it, as one saved from the sandbox does)
const SUN = { state: 'below_horizon', attributes: {} };
const checkOf = (id, name, away, expect) => ({ id, name, at: T0, items: [K], start: { 'sun.sun': SUN, [LIGHT]: { state: 'off', attributes: {} }, [AWAY]: { state: 'off', attributes: {} } }, steps: [{ op: 'advance', ms: 20 * 6e4 }, ...(away ? [{ op: 'set', id: AWAY, state: 'on' }, { op: 'advance', ms: 10 * 6e4 }, { op: 'set', id: AWAY, state: 'off' }] : []), { op: 'advance', ms: 60 * 6e4 }], answers: [], expect: expect || [{ k: 'state', id: LIGHT, state: 'on' }] });
const RULE = { k: 'apart', id: LIGHT, is: 'on', other: AWAY, otherIs: 'on', secs: 5 };

// the garage with one more automation, its Edit open; checks: what is saved of it
async function ready(browser, fake, checks, opts, own) {
  const { page } = await imported(browser, opts), lid = await openFn(page, /garage/i);
  fake.config.time_zone = 'America/New_York';
  fake.services.notify = Object.assign({ phone: {} }, fake.services.notify);
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true });
  await addPiece(page, fake, K, own || cfg('05:30:00'), [lid]);
  await el(page, (b) => { b._hass.config.time_zone = 'America/New_York'; b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, c); b._save(); }, checks);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
  await fbq(page, '.drawer input[type="time"]').first().waitFor();
  return { page, lid };
}
const time = (page, v) => fbq(page, '.drawer input[type="time"]').first().fill(v);
const open = (page) => fbq(page, '.drawer [data-act="cmp-open"]').click();
const phase = (page) => el(page, (b) => { const c = b._$.drawer.querySelector('.cmp'); return c ? c.dataset.phase : null; });
const over = (page) => until(async () => { const p = await phase(page); return p && p !== 'run' ? p : null; }, 10000);
const say = (page, sel) => el(page, (b, s) => [...b._$.drawer.querySelectorAll(s)].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), sel);
// what was asked that changes something, from a mark on
const WRITES = /config\/automation\/config|set_user_data|snapshot_take|call_service|_registry\/update|functions_board\/(set|save|put|switch|version_|change|fn_)/;
const wrote = (fake, from) => fake.calls.slice(from).filter((c) => !(c.method && c.method === 'GET')).map((c) => c.type || c.path || (c.msg && c.msg.type) || '').filter((t) => WRITES.test(t));

test('0.39.0 Compare: what breaks, changed again where it is, a rule added on the way, and Save from there', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, [checkOf('quiet', 'Quiet morning', false), checkOf('trip', 'Short trip', true)]);
  const none = await fbq(page, '.drawer [data-act="cmp-open"]').count();
  await time(page, '05:00');
  const foot = await el(page, (b) => { const d = b._$.drawer.getBoundingClientRect(); return [...b._$.drawer.querySelectorAll('.tfoot button')].map((x) => [x.dataset.act, x.getBoundingClientRect().right <= d.right + 0.5 && x.getBoundingClientRect().width > 20]); });
  check('0.39.0 Compare is beside Save once something is changed, and every button of the foot is inside the panel', none === 0 && foot.some(([a]) => a === 'cmp-open') && foot.some(([a]) => a === 'tune-keep') && foot.every(([, ok]) => ok), foot);
  const mark = fake.calls.length;
  const pre = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.tfoot .tpre[data-phase="done"]'); return x ? { say: x.querySelector('.tprew').textContent.replace(/\s+/g, ' ').trim(), btn: x.querySelector('[data-act="cmp-open"]').textContent.trim() } : null; }), 8000).catch(() => null);
  check('0.39.0 Edit says by itself what came of the change on the saved checks, with the way to all of it', !!pre && pre.say === 'Tried on 2 saved checks: Still passes. Bed Light is on for 30 min longer.' && pre.btn === 'See what changes', pre);
  await open(page); await over(page);
  const first = { v: await say(page, '.cmpv'), first: await say(page, '.cmpm'), rows: await say(page, '.cmpr .fbtag'), names: await say(page, '.cmpone h5'), chg: await say(page, '.cmpvt') };
  check('0.39.0 ... both checks still pass, and what is different is said all the same: when, what and by which automation', /^Still passes ?Bed Light is on for 30 min longer\. See it$/.test(first.v[0]) && first.first.length === 1 && /^05:00 ?Dawn light turns Bed Light on, 30 min earlier than as saved\. The first difference ?Show$/.test(first.first[0]) && first.rows.join() === 'Still passes,Still passes' && first.names.length === 2, first);
  check('0.39.0 ... your change is at the top, with what it was and is', first.chg.join() === 'At: 05:30 → 05:00', first.chg);

  // a rule added from here: the answer is held to it at once
  await fbq(page, '.drawer .cmpscn [data-act="rules-edit"]').click();
  const line = fbq(page, '.modal .ckrl').last();
  await line.locator('select[data-f="k"]').selectOption('apart');
  await line.locator('select[data-f="id"]').selectOption(LIGHT);
  await line.locator('select[data-f="is"]').selectOption('on');
  await line.locator('select[data-f="other"]').selectOption(AWAY);
  await line.locator('select[data-f="otherIs"]').selectOption('on');
  const sel = await line.locator('select').evaluateAll((l) => l.map((x) => x.value)), secs = await line.locator('input').inputValue();
  check('0.39.0 a rule added from a comparison is the function\'s: two things, five seconds allowed, and only what has a state offered', sel.join() === ['apart', LIGHT, 'on', AWAY, 'on', '1'].join() && secs === '5', { sel, secs });
  const dlg = await el(page, (b) => ({ title: b._$.modal.querySelector('.dtt').textContent, go: b._$.modal.querySelector('[data-act="chk-edit-go"]').textContent, edge: b._$.modal.querySelector('.ckrl:last-of-type .ckedge').textContent, kinds: [...b._$.modal.querySelectorAll('.ckrl:last-of-type select[data-f="k"] optgroup')].map((g) => [g.label, g.children.length]) }));
  check('0.39.0b10 the dialog says whose rules these are, what five seconds come to exactly, and has the kinds under what one wants of them', dlg.title.startsWith('Rules for every check of Garage') && dlg.go === 'Save rules for Garage' && dlg.edge === 'For example, Bed Light is on and Away is on from 12:00 on: one of them has to change by 12:00:05. Exactly 5 s is still allowed.' && JSON.stringify(dlg.kinds) === JSON.stringify([['What must never be', 3], ['What must happen, and by when', 1]]), dlg);
  await line.locator('input').fill('0');
  const edge0 = await el(page, (b) => b._$.modal.querySelector('.ckrl:last-of-type .ckedge').textContent);
  await line.locator('input').fill('5');
  check('0.39.0b10 ... as it is typed: nought is not even for a moment', edge0 === 'For example, Bed Light is on as Away becomes on: that breaks it, even for a moment.', edge0);
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(async () => /Newly broken/.test((await say(page, '.cmpv')).join()) || null, 8000).catch(() => null); await over(page);
  const broke = { v: (await say(page, '.cmpv'))[0], one: (await say(page, '.cmpone[data-check="trip"]'))[0], order: await say(page, '.cmpone h5') };
  const after = { said: (await say(page, '.cmpsaid'))[0] || '', f: await el(page, (b) => (b.shadowRoot.activeElement || { dataset: {} }).dataset.act || ''), ms: await say(page, '.cmpm'), h: (await say(page, '.cmpscn h4'))[0] };
  check('0.39.0b10 the rule saved from here is said here, and that the change isn\'t saved by it, with its Undo', after.said === 'The rules of Garage are saved. Your change to Dawn light is still a draft. Undo' || after.said === 'The rules of Garage are saved. Your change to Dawn light is still a draft.Undo', after);
  check('0.39.0b10 ... the focus is on that Undo, not lost with the dialog', after.f === 'cmp-unsay', after.f);
  check('0.39.0b10 both moments are there to go to: the first difference, and where the rule is broken from', after.ms.length === 2 && /^05:00 ?.*The first difference ?Show$/.test(after.ms[0]) && /^05:10 ?Away → on The rule is broken from here ?Show$/.test(after.ms[1]), after.ms);
  check('0.39.0b10 the scenarios are counted, not the results', after.h === '2 scenarios tried', after.h);
  check('0.39.0 ... newly broken: what, from when, for how long and in which check, in the first lines', /^Newly broken at 05:10 ?Bed Light and Away are on together for 10 min\. The rule allows 5 s\. ?In "Short trip"$/.test(broke.v), broke.v);
  // (0.39.0b10) with a 12-hour clock the values changed are written as the moments are, not as the config has them
  const clocked = async (f) => { await el(page, (b, tf) => { b.hass = Object.assign({}, b._hass, { locale: Object.assign({}, b._hass.locale, { time_format: tf }) }); b._cmpDraw(); }, f); return { change: (await say(page, '.cmpch .cmpvt'))[0], first: (await say(page, '.cmpm .cmpt'))[0] }; };
  const c12 = await clocked('12'), c24 = await clocked('24');
  check('0.39.0b10 a time that was changed is written as the profile writes every other', c12.change === 'At: 5:30 AM → 5:00 AM' && c12.first === '5:00 AM' && c24.change === 'At: 05:30 → 05:00' && c24.first === '05:00', { c12, c24 });
  // (0.39.0b3) in the check where nobody was away, the rule about being away didn't come up: said as that, not as a pass
  const quiet = await say(page, '.cmpone[data-check="quiet"] .cmpr .fbtag');
  check('0.39.0 ... in the other check the rule didn\'t come up, and is said as that beside what does still pass', quiet.join() === 'Still passes,Didn\u2019t come up', quiet);
  check('0.39.0 ... the check it is in comes first, with both versions\' answers', broke.order[0] === 'Short trip' && /As saved: holds/.test(broke.one) && /With your change: broken from 05:10/.test(broke.one), broke);

  // changed again where it is: the old answer is gone at once, and the new one is for the new time
  await time(page, '05:21');
  const at0 = { p: await phase(page), rows: (await say(page, '.cmpr')).length };
  await over(page);
  const again = { v: (await say(page, '.cmpv'))[0], chg: await say(page, '.cmpvt'), f: (await say(page, '.cmpm .cmpt'))[0], said: (await say(page, '.cmpsaid')).length };
  check('0.39.0 changed again beside its answer: the old one goes at once', at0.p === 'run' && at0.rows === 0, at0);
  check('0.39.0 ... and the new one is for what is there now', /Still passes/.test(again.v) && again.chg.join() === 'At: 05:30 → 05:21' && /05:21/.test(again.f) && again.said === 0, again);
  await time(page, '05:30'); await over(page);
  const back = { p: await phase(page), v: (await say(page, '.cmpv'))[0], save: await fbq(page, '.drawer [data-act="tune-keep"]').isDisabled(), knob: await fbq(page, '.drawer input[type="time"]').count() };
  check('0.39.0 ... put back as it was: nothing to compare or save, and its control is still there to change', back.p === 'clean' && /Nothing is changed/.test(back.v) && back.save && back.knob === 1, back);
  await time(page, '05:21'); await over(page);
  check('0.39.0 comparing wrote nothing but the rule that was saved', wrote(fake, mark).join() === 'functions_board/change', wrote(fake, mark));
  await deployIt(page, { again: false });
  await until(() => (fake.autos.fbfb_dawn.triggers[0].at === '05:21:00') || null, 8000).catch(() => null);
  await until(() => el(page, (b) => !b._$.drawer.querySelector('.cmp') || null), 5000).catch(() => null);
  const saved = await el(page, (b, l) => ({ cmp: !!b._$.drawer.querySelector('.cmp'), edit: !!b._$.drawer.querySelector('.tune .tlines'), rule: b._fnRules(l), own: b._checksOf(l).find((c) => c.id === 'trip').expect.filter((x) => x.k === 'apart').length }), lid);
  check('0.39.2 Save is there too, and the board is next, with Deploy over it: what is live then is the change', fake.autos.fbfb_dawn.triggers[0].at === '05:21:00' && !saved.cmp && !saved.edit, saved);
  check('0.39.0 ... and the rule is kept as the function\'s, by entity, in no check', JSON.stringify(saved.rule) === JSON.stringify([RULE]) && saved.own === 0, saved);
});

test('0.39.0 Compare: the first difference in the sandbox and back where you were; Escape; a change elsewhere', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('trip', 'Short trip', true, [{ k: 'state', id: LIGHT, state: 'on' }, RULE])]);
  await el(page, (b, k) => { b._select(k); b._openTune(b._model.nodes.get(k)); }, K);
  await fbq(page, '.drawer input[type="time"]').first().waitFor(); await time(page, '05:00');
  await page.waitForTimeout(1700); // (the view a selection moved the board to is kept a moment later: that is the selection's)
  const was = await el(page, (b) => ({ v: JSON.stringify(b._view), sel: b._sel })), mark = fake.calls.length;
  await open(page); await over(page);
  await fbq(page, '.drawer .cmpm [data-act="cmp-show"][data-at="first"]').click();
  await fbq(page, '.drawer .sbcmp .cmpt').first().waitFor();
  await until(() => el(page, (b) => (!b._sbx.busy) || null), 5000);
  const there = await el(page, (b) => ({ clock: b._$.drawer.querySelector('.sbclock').textContent, strip: b._$.drawer.querySelector('.sbcmp').textContent, light: b._sbx.eng.get('light.bed_light').state, on: document.activeElement && b.shadowRoot.activeElement && b.shadowRoot.activeElement.textContent }));
  check('0.39.0 the sandbox opens at the first difference, with the change running and what it is said over it', /05:00:00/.test(there.clock) && /05:00 First difference/.test(there.strip) && /Dawn light turns Bed Light on, 30 min earlier/.test(there.strip) && there.light === 'on' && there.on === '05:00 First difference', there);
  // (0.39.0b10) the other moment is one press away too: where the rule breaks, with what was changed there done
  await fbq(page, '.drawer .sbcmp .cmpst2 [data-at="break"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.cmp && b._sbx.cmp.there && b._sbx.cmp.m.at === 'break') || null), 8000);
  const brk = await el(page, (b) => ({ clock: b._$.drawer.querySelector('.sbclock').textContent, light: b._sbx.eng.get('light.bed_light').state, away: b._sbx.eng.get('input_boolean.fb_away').state, on: (b._$.drawer.querySelector('.cmpstm[aria-pressed="true"]') || { textContent: '' }).textContent, name: (b._$.drawer.querySelector('.cmpstn') || { textContent: '' }).textContent,
    room: b._$.drawer.querySelector('.sbx').className.includes('v-see') && getComputedStyle(b._$.drawer.querySelector('.sbctl')).display === 'none', back: b._$.drawer.querySelector('.cmpst0 [data-act="go-back"]').textContent.trim() }));
  check('0.39.0b10 ... and where the rule breaks: both on, at ten past; the strip says in which check and has the way back in words', /05:10:00/.test(brk.clock) && brk.light === 'on' && brk.away === 'on' && brk.on === '05:10 Breaks a rule' && brk.name === 'In "Short trip"' && brk.back === 'Back to comparison', brk);
  check('0.39.0b10 a replay opens on what came of it, on a wide screen too: what can be done from there is the other tab', brk.room, brk);
  await fbq(page, '.drawer .sbcmp .cmpst2 [data-at="first"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.cmp && b._sbx.cmp.there && b._sbx.cmp.m.at === 'first') || null), 8000);
  await fbq(page, '.drawer .sbcmp .cmpst1 [data-act="cmp-show"][data-v="saved"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.cmp && b._sbx.cmp.there && b._sbx.cmp.side === 'saved') || null), 8000);
  const saved = await el(page, (b) => ({ light: b._sbx.eng.get('light.bed_light').state, clock: b._$.drawer.querySelector('.sbclock').textContent, at: b._sbx.opts.items.find((x) => x.id === 'automation.fb_dawn').cfg.triggers[0].at }));
  check('0.39.0 ... the same moment on the saved version, one press away', saved.light === 'off' && /05:00:00/.test(saved.clock) && saved.at === '05:30:00', saved);
  await fbq(page, '.drawer .sbcmp [data-act="go-back"]').click(); await over(page);
  await page.waitForTimeout(1700);
  const back = await el(page, (b) => ({ v: JSON.stringify(b._view), sel: b._sel, now: b.shadowRoot.querySelectorAll('.node.now').length, first: (b._$.drawer.querySelector('.cmpm .cmpt') || {}).textContent, f: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act + ' ' + b.shadowRoot.activeElement.dataset.at }));
  check('0.39.0 back: the same answer, the button that led there, and the board where it was', /05:00/.test(back.first || '') && back.f === 'cmp-show first' && back.v === was.v && back.sel === was.sel && back.now === 0, { was, back });
  check('0.39.0 ... and nothing was written, your view of the board included', wrote(fake, mark).length === 0, wrote(fake, mark));
  await page.keyboard.press('Escape');
  const esc = await el(page, (b) => ({ cmp: !!b._$.drawer.querySelector('.cmp'), t: (b._$.drawer.querySelector('input[type="time"]') || {}).value, f: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act, ways: b._$.drawer.querySelectorAll('.dhead [data-act="go-back"]').length }));
  check('0.39.0 Escape goes back to Edit, the draft as it was, on Compare', !esc.cmp && esc.t === '05:00' && esc.f === 'cmp-open', esc);
  check('0.39.0b10 ... with no way back left over from the moments gone through in the sandbox: they were one step', esc.ways === 0, esc);

  // another automation of the function changed elsewhere while an answer is up: it is for what was, and is asked again
  await open(page); await over(page);
  const seq = await el(page, (b) => b._cmp.seq);
  await el(page, (b) => b._configChanged());
  const gone = await phase(page); await over(page);
  check('0.39.0 a config changed elsewhere: the answer goes, and it is worked out again', gone === 'run' && (await el(page, (b) => b._cmp.seq)) > seq && (await phase(page)) === 'done', gone);
  await fbq(page, '.drawer .dhead [data-act="close"]').click();
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K); await fbq(page, '.drawer input[type="time"]').first().waitFor();
  check('0.39.0 closed: Edit opens on Edit, with the draft', !(await phase(page)) && (await fbq(page, '.drawer input[type="time"]').first().inputValue()) === '05:00');
});

test('0.39.0 Compare on recorded history: no checks needed, what a hand did stays, what isn\'t recorded is said', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, []);
  const history = async (on) => { fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat(on ? ['history'] : []); await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, on }); await until(() => el(page, (b, v) => ((b._hass.config.components || []).includes('history') === v) || null, on), 5000); };
  await history(false);
  await time(page, '05:00'); await open(page); await over(page);
  const none = { v: (await say(page, '.cmpv'))[0], save: await fbq(page, '.drawer [data-act="tune-keep"]').isEnabled() };
  check('0.39.0 no checks and no history: not tested, and Save as ever', /Not tested/.test(none.v) && none.save, none);
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  await history(true);
  const day = (h) => fake.hourOf(1, h);
  let asked = { ids: [] };
  fake.history = (from, to, ids) => { asked = { from, to, ids: asked.ids.concat(ids) }; return { [LIGHT]: [{ s: 'off', a: {}, lu: from / 1000 }, { s: 'on', a: {}, lu: day(5.5) }, { s: 'off', a: {}, lu: day(9) }], [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] }; };
  await open(page); await over(page);
  const h = { v: (await say(page, '.cmpv'))[0], f: (await say(page, '.cmpm'))[0], cover: (await say(page, '.cmpcover'))[0], src: await fbq(page, '.cmpsrcs [aria-checked="true"]').allTextContents() };
  check('0.39.0 with no checks it starts on history, and asks for what the function reads and changes', h.src.some((x) => /history/i.test(x)) && asked.ids.includes(AWAY) && asked.ids.includes(LIGHT) && Math.abs(asked.from / 1000 - day(0)) < 3700, { asked, h });
  // (up to now: this morning's half hour is in it too, as much of it as there has been when this is run)
  check('0.39.0 ... the first difference is five in the morning, by the automation; that nothing is held to a rule is said', /05:00 ?Dawn light turns Bed Light on, 30 min earlier/.test(h.f || '') && /^It would have been different\. ?Bed Light is on for (30 min|[345]\d min [\d ]+s|1 h) longer(, all its times together)?\. See it$/.test(h.v), h);
  // (0.39.0b8) the answer first, and that no rule says whether it is good or bad in a line under it
  const nr = await el(page, (b) => { const d = b._$.drawer, r = d.querySelector('[data-key="norules"]'), f = d.querySelector('.cmpms'); return r && f ? { after: !!(f.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING), says: r.textContent, box: !!r.closest('.cmpv') } : null; });
  check('0.39.0b8 ... with no rule to judge it by, what is different comes first and that is a line under it, with Add a rule', !!nr && nr.after && !nr.box && /Whether that is good or bad is yours to say/.test(nr.says) && /Add a rule/.test(nr.says), nr);
  // the hand that turned it off at nine happens to both: from there on nothing differs
  const diffs = await el(page, (b) => b._cmp.ones[0].diffs.filter((d) => d.t < b._cmp.ones[0].at + 864e5).length), sets = await el(page, (b) => b._cmp.ones[0].c.steps.filter((s) => s.op === 'set').map((s) => s.id + ' ' + s.state));
  check('0.39.0 ... what the automation did itself isn\'t played back at it; what a hand did is', sets.join() === LIGHT + ' off' && diffs === 2, { sets, diffs });
  const all = fake.history;
  // (0.39.2) over several days it is on more than once: how long at a time, and the time of them all together called that
  fake.history = (from, to, ids) => ({ ...all(from, to, ids), [LIGHT]: [{ s: 'off', a: {}, lu: from / 1000 }, ...[2, 1].flatMap((d) => [{ s: 'on', a: {}, lu: fake.hourOf(d, 5.5) }, { s: 'off', a: {}, lu: fake.hourOf(d, 9) }])] });
  await fbq(page, '.cmpsrcs [data-act="cmp-days"][data-v="7"]').click(); await over(page);
  const many = { v: (await say(page, '.cmpv'))[0], on: (await say(page, '.cmpon')).join() };
  check('0.39.2 on more than once: the longest at a time, and the total called a total', /^Bed Light is on for up to .+ at a time\. All its times together: .+ → /.test(many.on) && /Bed Light is on for .+ longer, all its times together\./.test(many.v), many);
  fake.history = (from, to, ids) => ({ ...all(from, to, ids), [AWAY]: [{ s: 'off', a: {}, lu: day(20) }] });
  await fbq(page, '.cmpsrcs [data-act="cmp-days"][data-v="3"]').click(); await over(page);
  const u = { v: (await say(page, '.cmpv'))[0], u: (await say(page, '.cmpunk'))[0] };
  check('0.39.0 recorded only from later on: can\'t tell, of what and until when', /Can.t tell/.test(u.v) && /Away/.test(u.u) && /20:00/.test(u.u), u);
  // recorded all along, but unavailable for an hour with the light on: the rule breaks for sure with the change, and whether
  // it did before isn't known. Both are said
  fake.history = (from, to, ids) => ({ ...all(from, to, ids), [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }, { s: 'on', a: {}, lu: day(5.2) }, { s: 'off', a: {}, lu: day(5.3) }, { s: 'unavailable', a: {}, lu: day(6) }, { s: 'off', a: {}, lu: day(7) }] });
  await el(page, async (b, c) => { await fbSeed(b, b._data.ui.current, c); b._cmpChanged(); }, [checkOf('trip', 'Short trip', true, [RULE])]);
  await fbq(page, '.cmpsrcs [data-act="cmp-days"][data-v="1"]').click(); await until(async () => /Can.t tell/.test((await say(page, '.cmpv')).join()) || null, 8000).catch(() => null); await over(page);
  const part = { v: (await say(page, '.cmpv'))[0], u: (await say(page, '.cmpunk'))[0], row: (await say(page, '.cmpr'))[0] };
  check('0.39.0 unavailable for an hour: from when until when, and what is known all the same is said', /What is known, with your change and from .*05:12: Bed Light and Away are on together for 6 min\./.test(part.v) && /from .*06:00 to .*07:00/.test(part.u) && /As saved: not known With your change: broken from .*05:12/.test(part.row), part);
  fake.history = () => { throw new Error('no recorder'); };
  await fbq(page, '.cmpsrcs [data-act="cmp-days"][data-v="7"]').click(); await over(page);
  check('0.39.0 history that can\'t be read is said, and Save still works', /couldn.t/.test((await say(page, '.cmpv'))[0]) && await fbq(page, '.drawer [data-act="tune-keep"]').isEnabled(), await say(page, '.cmpv'));
});

// (0.39.3) three minutes of a still picture looked like a page that had stopped
test('0.39.3 Compare moves while it works, and says for how long already', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('six', 'On by six', false, [{ k: 'state', id: LIGHT, state: 'on' }])]);
  await el(page, (b) => { const play = b._bench.play.bind(b._bench); window.fbHold = new Promise((r) => { window.fbGo = r; }); b._bench.play = async (...a) => { await window.fbHold; return play(...a); }; });
  await time(page, '05:21'); await open(page);
  const look = () => el(page, (b) => { const v = b._$.drawer.querySelector('.cmpv'), s = v && v.querySelector('.fbspin'), t = v && v.querySelector('.fbwks'); return { spin: !!s && getComputedStyle(s).animationName, t: t ? t.textContent : '', hid: !!t && t.getAttribute('aria-hidden') }; });
  const w = await until(async () => { const x = await look(); return /^[3-9] s$/.test(x.t) ? x : null; }, 9000).catch(() => null) || await look();
  check('0.39.3 something turns, and the seconds go up, for the eye alone', w.spin === 'fbspin' && /^[3-9] s$/.test(w.t) && w.hid === 'true', w);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const calm = await look();
  check('0.39.3 ... with less motion asked for, it breathes', calm.spin === 'fbbreathe', calm);
  await el(page, () => window.fbGo());
  await over(page);
  check('0.39.3 ... and it is gone with the answer', (await look()).spin === false && await until(() => el(page, (b) => (b._clock.has('working') ? null : true)), 4000).catch(() => false), await look());
  done();
});

// 0.39.0b8 a day on which nothing it reads was recorded: "exactly the same" was said of it, and nothing had been tried
test('0.39.0 Compare on history with nothing recorded: it says there was nothing to try it on, not that nothing changes', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [], undefined, Object.assign(cfg('x'), { triggers: [{ trigger: 'state', entity_id: LIGHT, to: 'on', for: '00:05:00' }], conditions: [{ condition: 'time', after: '00:00:00' }], actions: [{ action: 'light.turn_off', target: { entity_id: LIGHT } }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  let on = false;
  fake.history = (from, to, ids) => Object.fromEntries(ids.map((id) => [id, [{ s: 'off', a: {}, lu: from / 1000 }].concat(on && id === LIGHT ? [{ s: 'on', a: {}, lu: to / 1000 - 7200 }, { s: 'off', a: {}, lu: to / 1000 - 3600 }] : [])]));
  await el(page, (b, k) => { const t = b._tune.cur.items.find((x) => x.key === k), f = b._tuneModel(t).fields.find((x) => x.f.kind === 'duration').f; b._tuneSet(t, f, '00:10:00'); b._tuneDraw(); }, K);
  await open(page); await over(page);
  const q = { v: (await say(page, '.cmpv'))[0] || '', act: await el(page, (b) => (b._$.drawer.querySelector('.cmpv [data-act="cmp-days"]') || { dataset: {} }).dataset.v || '') };
  check('0.39.0b8 nothing recorded since yesterday: there was nothing to try it on, with a longer time to pick', /^Nothing to try it on\./.test(q.v) && !/exactly the same/.test(q.v) && q.act === '7', q);
  on = true;
  await fbq(page, '.cmpv [data-act="cmp-days"]').click(); await over(page);
  const l = { v: (await say(page, '.cmpv'))[0] || '', days: await el(page, (b) => b._cmp.days) };
  check('0.39.0b8 ... pressed, the last 7 days are tried, and with something recorded there it has an answer', l.days === 7 && !/Nothing to try it on/.test(l.v) && /It would have been/.test(l.v), l);
  done();
});

test('0.39.0 Compare on history knows the button presses the recorder kept, and says what it couldn\'t read', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [], undefined, Object.assign(cfg('x'), { triggers: [{ trigger: 'event', event_type: 'remote_pressed', event_data: { button: 'a' } }], conditions: [{ condition: 'time', after: '06:00:00' }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  const at = (h) => fake.hourOf(1, h);
  fake.history = (from) => ({ [LIGHT]: [{ s: 'off', a: {}, lu: from / 1000 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  fake.past = { events: [{ t: at(5.5), type: 'remote_pressed', data: { button: 'a' } }, { t: at(5.2), type: 'remote_pressed', data: { button: 'b' } }] };
  await time(page, '05:00'); await open(page); await over(page);
  const first = (await say(page, '.cmpm'))[0] || '', asked = fake.calls.map((c) => c.msg || c).filter((c) => c.type === 'functions_board/past_events' && !c.before).pop();
  check('0.39.0 a press that its condition stopped starts it once the change lets it: found on history, at its time', /05:30/.test(first) && /Dawn light turns Bed Light on\. As saved, that doesn.t happen\./.test(first), first);
  check('0.39.0 ... only the kinds its automations listen for are asked for', !!asked && asked.event_types.includes('remote_pressed') && asked.event_types.every((x) => /^(remote_pressed|timer\.finished)$/.test(x)), asked);
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  fake.pastOff = true;
  await time(page, '05:10'); await open(page); await over(page);
  const u = (await say(page, '.cmpunk'))[0] || '';
  check('0.39.0 ... an integration that can\'t read them: said, not passed over', /Dawn light can start from something that isn't a state/.test(u) && /Restart Home Assistant/.test(u), u);
  done();
});

// 0.39.0b12, an outside audit (B04, B11): what others did in the recorded days, and what the record couldn't have
test('0.39.0b12 Compare on history: a brightness set by hand is kept in both versions, and calls the webhook didn\'t take then are said to be missing', async ({ browser, fake }) => {
  const hook = (m) => ({ trigger: 'webhook', webhook_id: 'dawn', allowed_methods: m });
  const { page } = await ready(browser, fake, [{ id: 'fn-rules', name: 'Rules', at: 1, items: [], start: {}, answers: [], steps: [{ op: 'next' }], expect: [{ k: 'atmost', id: LIGHT, attr: 'brightness', is: '200', secs: 5 }] }], undefined, Object.assign(cfg('x'), { triggers: [{ trigger: 'time', at: '05:30:00' }, hook(['POST'])], conditions: [] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  fake.history = (from) => ({ [LIGHT]: [{ s: 'on', a: { brightness: 100 }, lu: from / 1000 }, { s: 'on', a: { brightness: 200 }, lu: from / 1000 + 600 }, { s: 'on', a: { brightness: 100 }, lu: from / 1000 + 660 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  fake.past = { events: [], starts: [], heard: { items: [], since: { [K]: { trace: 1 } } } };
  await el(page, (b) => { const t = b._tune.cur.items[0]; t.draft = JSON.parse(JSON.stringify(t.draft)); t.draft.triggers[1].allowed_methods = ['POST', 'GET']; b._tuneDraw(); });
  await open(page); await over(page);
  const h = { rules: await say(page, '.cmpr'), unk: (await say(page, '.cmpunk'))[0] || '', cover: (await say(page, '.cmpcover'))[0] || '' };
  check('0.39.0b12 (B04) the brightness a hand set is held to the rule, in both versions', /Already broken|as saved too|1 min/i.test(h.rules.join(' ')) && !/Didn.t come up/.test(h.rules.join(' ')), h);
  check('0.39.0b12 (B11) ... and that GET calls weren\'t recorded then is said', /Earlier calls of Dawn light's webhook by GET weren't recorded/.test(h.unk), h);
  done();
});

test('0.39.0b13 Compare on history says what it left out and why, and what the record says of a rule', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [{ id: 'fn-rules', name: 'Rules', at: 1, items: [], start: {}, answers: [], steps: [{ op: 'next' }], expect: [{ k: 'atmost', id: LIGHT, attr: 'brightness', is: '60', secs: 5 }] }], undefined, Object.assign(cfg('05:30:00'), { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { brightness: 200 } }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  const dawn = fake.hourOf(1, 5.5);
  fake.history = (from) => ({ [LIGHT]: [{ s: 'on', a: { brightness: 20 }, lu: from / 1000 }, { s: 'on', a: { brightness: 200 }, lu: dawn + 0.2 }, { s: 'on', a: { brightness: 60 }, lu: dawn + 2 }, { s: 'on', a: { brightness: 200 }, lu: dawn + 30 }], [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  await time(page, '05:00'); await open(page); await over(page);
  const h = { rows: await say(page, '.cmpr'), took: await say(page, '.cmptook li'), title: (await say(page, '.cmpwhat ~ details summary, .cmpw1 details summary, .cmpone details summary')).join('|'), all: (await say(page, '.cmp')).join(' ') };
  check('0.39.0b13 (C02) each change left out is there with its time and why', h.took.length === 3 && h.took.some((x) => /05:30:02 .*Bed Light.*Taken for a step on its way to/.test(x)) && h.took.some((x) => /Just what they had set\./.test(x)), h);
  check('0.39.0b13 (C02) ... and a rule it broke then can\'t be told: the record had it broken, by what may have been somebody\'s', h.rows.some((x) => /Can.t tell/.test(x) && /In what was recorded, it was broken: .*or somebody's doing/.test(x)), h);
  if (process.env.FB_SHOT) for (const w of [360, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await el(page, (b) => { b._$.drawer.querySelectorAll('details').forEach((x) => { x.open = true; }); const y = b._$.drawer.querySelector('.cmptook'); if (y) y.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/cmp${w}.png` }); await el(page, (b) => { const y = b._$.drawer.querySelector('.cmpr'); if (y) y.scrollIntoView({ block: 'start' }); }); await page.screenshot({ path: `/tmp/cmpr${w}.png` }); }
  done();
});

// 0.39.0b16: whose a change was is asked of Home Assistant before it is worked out from what it looks like
test('0.39.0b16 Compare on history goes by whose doing Home Assistant recorded each change as, and says which it only took for theirs', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [{ id: 'fn-rules', name: 'Rules', at: 1, items: [], start: {}, answers: [], steps: [{ op: 'next' }], expect: [{ k: 'atmost', id: LIGHT, attr: 'brightness', is: '60', secs: 5 }] }], undefined, Object.assign(cfg('05:30:00'), { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { brightness: 200 } }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  const dawn = fake.hourOf(1, 5.5), at = (s, brightness) => ({ s: 'on', a: { brightness }, lu: dawn + s });
  fake.history = (from) => ({ [LIGHT]: [{ s: 'on', a: { brightness: 20 }, lu: from / 1000 }, at(2, 60), at(30, 200), at(3600, 20), at(3700, 200)], [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  fake.past = { whose: { [LIGHT]: [[dawn + 2, K, dawn + 0.1], [dawn + 3600, 'user', null], [dawn + 3700, 'user', null]] } };
  await time(page, '05:00'); await open(page); await over(page);
  const asked = fake.calls.map((c) => c.msg || c).filter((c) => c.type === 'functions_board/past_events' && !c.before).pop(), h = { row: (await say(page, '.cmpr'))[0] || '', took: await say(page, '.cmptook li'), cover: (await say(page, '.cmpcover'))[0] || '' };
  check('0.39.0b16 whose doing the changes of what it sets were is asked for', !!asked && (asked.entities || []).includes(LIGHT), asked);
  check('0.39.0b16 ... what was recorded as theirs says so, before it what only looks like it; a person\'s stays', h.took.length === 2 && /Just what they had set/.test(h.took[0]) && /05:30:02 .*Home Assistant recorded it as Dawn light's doing\. It had set 200\./.test(h.took[1]), h.took);
  check('0.39.0b16 ... and how many of each', /Home Assistant recorded one of them as your automations' doing, so each version does it by itself\. One more looks like it\./.test(h.cover), h.cover);
  fake.past.whose[LIGHT].push([dawn + 30, K, dawn + 0.1]);
  await time(page, '05:01'); await over(page);
  const row = await until(async () => { const r = (await say(page, '.cmpr'))[0] || ''; return /doing\./.test(r) ? r : null; }, 10000) || (await say(page, '.cmpr'))[0];
  check('0.39.0b16 ... where all of it is known to be theirs, what can\'t be told is what the device made of it, never whose it was', !!row && !/somebody/.test(row), row);
  if (process.env.FB_SHOT) for (const w of [360, 412, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await el(page, (b) => { b._$.drawer.querySelectorAll('details').forEach((x) => { x.open = true; }); const y = b._$.drawer.querySelector('.cmpcover'); if (y) y.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/w${w}.png` }); await el(page, (b) => { const y = b._$.drawer.querySelector('.cmpr'); if (y) y.scrollIntoView({ block: 'start' }); }); await page.screenshot({ path: `/tmp/wr${w}.png` }); }
  check('0.39.0b16 ... no errors', page.logs.length === 0, page.logs);
  done();
});

// an outside audit (D01): what was left out began before Away came on, and was still so all through the five seconds
test('0.39.0b14 Compare on history: a rule the record had broken by a value left out from before it came up can\'t be told, and all of the screen says so', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [{ id: 'fn-rules', name: 'Rules', at: 1, items: [], start: {}, answers: [], steps: [{ op: 'next' }], expect: [{ k: 'within', id: LIGHT, attr: 'brightness', is: '200', other: AWAY, otherIs: 'on', secs: 5 }] }], undefined, Object.assign(cfg('05:30:00'), { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { brightness: 200 } }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  const dawn = fake.hourOf(1, 5.5);
  fake.history = (from) => ({ [LIGHT]: [{ s: 'on', a: { brightness: 20 }, lu: from / 1000 }, { s: 'on', a: { brightness: 60 }, lu: dawn + 2 }, { s: 'on', a: { brightness: 200 }, lu: dawn + 30 }], [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }, { s: 'on', a: {}, lu: dawn + 4 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  await el(page, (b) => { const t = b._tune.cur.items[0]; t.draft = JSON.parse(JSON.stringify(t.draft)); t.draft.alias = 'Dawn light now'; b._tuneDraw(); });
  await open(page); await over(page);
  const h = { head: (await say(page, '.cmpv'))[0] || '', row: (await say(page, '.cmpr'))[0] || '' };
  check('0.39.0b14 (D01) the headline, the badge and what is under it say one thing: it can\'t be told, since the record had it broken', /Can.t tell/.test(h.head) && /What was recorded broke a rule, and neither version does here\./.test(h.head) && /Can.t tell/.test(h.row) && /In what was recorded, it was broken: /.test(h.row) && /Both versions here have .*200 from .* on, as your automations set it\./.test(h.row) && !/Still passes/.test(h.head + h.row), h);
  if (process.env.FB_SHOT) for (const w of [360, 412, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/d01-${w}.png` }); }
  check('0.39.0b14 (D01) ... no errors', page.logs.length === 0, page.logs);
  done();
});

// an outside audit (E01): the light was first seen as it was told to be ten minutes after it was told, and "not even for a moment" still passed
test('0.39.0b15 Compare on history: a change seen ten minutes after the command isn\'t the moment a device takes, and a rule with no time to spare has none', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [{ id: 'fn-rules', name: 'Rules', at: 1, items: [], start: {}, answers: [], steps: [{ op: 'next' }], expect: [{ k: 'apart', id: LIGHT, attr: 'brightness', is: '20', other: AWAY, otherIs: 'on', secs: 0 }] }], undefined, Object.assign(cfg('05:30:00'), { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { brightness: 200 } }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  const dawn = fake.hourOf(1, 5.5);
  fake.history = (from) => ({ [LIGHT]: [{ s: 'on', a: { brightness: 20 }, lu: from / 1000 }, { s: 'on', a: { brightness: 200 }, lu: dawn + 601 }], [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }, { s: 'on', a: {}, lu: dawn + 600 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  await time(page, '05:00');
  await open(page); await over(page);
  const h = { head: (await say(page, '.cmpv'))[0] || '', row: (await say(page, '.cmpr'))[0] || '', took: await say(page, '.cmptook li') };
  check('0.39.0b15 (E01) the headline, the badge and what is under it: it can\'t be told, and the record had it so only ten minutes after', /Can.t tell/.test(h.head) && /Can.t tell/.test(h.row) && !/Still passes|time a device takes/.test(h.head + h.row) && /It was recorded so only 10 min.* later: it may have taken that long, or somebody else did it\./.test(h.row), h);
  check('0.39.0b15 (E01) ... and so does the change that was left out', h.took.length === 1 && /What they had set, but only 10 min.* later/.test(h.took[0]), h.took);
  if (process.env.FB_SHOT) for (const w of [360, 412, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/e01-${w}.png` }); }
  // an outside audit (F04): "Both versions here have Bed Light brightness at 200", with an edit that sets 100
  check('0.39.0b16 (F04) an edit that does it at another time: not said of both versions', /goes by your saved automations, which set .*brightness.* to 200/i.test(h.row) && !/Both versions/.test(h.row), h.row);
  await el(page, (b) => { const t = b._tune.cur.items[0]; t.draft = JSON.parse(JSON.stringify(t.draft)); t.draft.triggers[0].at = '05:30:00'; t.draft.actions[0].data.brightness = 100; b._tuneDraw(); });
  await over(page);
  const val = await until(async () => { const r = (await say(page, '.cmpr'))[0] || ''; return /100/.test(r) ? r : null; }, 10000) || (await say(page, '.cmpr'))[0];
  const lead = await el(page, (b) => { const x = b.shadowRoot.querySelector('.cmptook'); return x ? x.previousElementSibling.textContent : ''; });
  check('0.39.0b16 (F04) an edit that sets another value: whose is which', /which set .*brightness.* to 200 at .*With your change it is 100 then\./i.test(val || '') && !/Both versions/.test(val || ''), val);
  check('0.39.0b16 (F04) ... and what was left out isn\'t called theirs for certain', /what your saved automations set, or look like it/.test(lead), lead);
  if (process.env.FB_SHOT) for (const w of [360, 412, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/f04-${w}.png` }); }
  check('0.39.0b15 (E01) ... no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0 Compare from the function\'s own Edit, and a step taken out: what changed is all there', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('quiet', 'Quiet morning', false)]);
  await el(page, (b, k) => { const t = b._tune.cur.items[0]; t.draft = JSON.parse(JSON.stringify(t.draft)); t.draft.actions = [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }]; b._tuneDraw(); return k; }, K);
  await time(page, '05:00'); await open(page); await over(page);
  const one = { v: (await say(page, '.cmpv'))[0], vals: await say(page, '.cmpvt'), more: await say(page, '.cmpmore li'), row: (await say(page, '.cmpr'))[0] };
  check('0.39.0 a step changed in Home Assistant\'s editor is in the list in words, beside the time', one.vals.join() === 'At: 05:30 → 05:00' && one.more.length > 0, one);
  check('0.39.0 ... and the light not coming on is newly broken: how it ends, as saved and with the change', /Newly broken/.test(one.v) && /ends off, not on/.test(one.v) && /With your change: ends off/.test(one.row), one);
  // (Home Assistant writes a state with a capital)
  await el(page, (b) => { b.hass = Object.assign({}, b._hass, { formatEntityState: (st, v) => { const s = String(v == null ? st.state : v); return s.charAt(0).toUpperCase() + s.slice(1); } }); b._cmpDraw(); });
  const cased = (await say(page, '.cmpr'))[0];
  check('0.39.0b10 ... a state within a sentence is written small, though Home Assistant writes "Off"', (await el(page, (b) => b._fmtState('light.bed_light', 'off'))) === 'Off' && /With your change: ends off/.test(cased), cased);
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  await el(page, (b) => b._openFnTune());
  await until(() => el(page, (b) => (b._tune.cur && b._tune.cur.mode === 'fn') || null), 8000);
  await fbq(page, '.drawer [data-act="cmp-open"]').click(); await over(page);
  const fn = { v: (await say(page, '.cmpv'))[0], names: await say(page, '.cmpvn b') };
  check('0.39.0 the same from the function\'s Edit, where the draft is too', /Newly broken/.test(fn.v) && fn.names.includes('Dawn light'), fn);
});

// the dawn light in two functions (the garage and the morning), and a third that starts from the light it turns on
async function reaching(browser, fake) {
  const { page } = await imported(browser), lid = await openFn(page, /garage/i);
  fake.config.time_zone = 'America/New_York';
  const fns = await el(page, (b) => b._data.functions.map((x) => [x, b._fnName(x)]));
  const morning = (fns.find(([, n]) => /morning/i.test(n)) || [])[0], furnace = (fns.find(([, n]) => /furnace/i.test(n)) || [])[0];
  const COFFEE = 'switch.fb_coffee', W = 'automation.fb_wake';
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true });
  await fake.setState(COFFEE, 'off', { friendly_name: 'Coffee' });
  // the dawn light is part of two functions; a third starts from the light it turns on
  await addPiece(page, fake, K, cfg('05:30:00'), [lid, morning]);
  await addPiece(page, fake, W, { alias: 'Wake coffee', description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: LIGHT, to: 'on' }], conditions: [], actions: [{ action: 'switch.turn_on', target: { entity_id: COFFEE } }] }, [furnace]);
  await el(page, (b) => { b._hass.config.time_zone = 'America/New_York'; b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  const base = { at: T0, answers: [], start: { 'sun.sun': SUN, [LIGHT]: { state: 'off', attributes: {} }, [AWAY]: { state: 'off', attributes: {} }, [COFFEE]: { state: 'off', attributes: {} } } };
  // (the morning's own automations read its helpers: its check has them as they are, as one saved from its sandbox does)
  const theirs = await el(page, (b, m) => Object.fromEntries(b._ents.filter((e) => (e.labels || []).includes(m) && !/^(automation|script)\./.test(e.entity_id) && b._hass.states[e.entity_id]).map((e) => [e.entity_id, { state: b._hass.states[e.entity_id].state, attributes: b._hass.states[e.entity_id].attributes }])), morning);
  return { page, lid, morning, furnace, base, theirs, COFFEE, W };
}
// 0.39.0b4 a change here can be what another function goes by: which ones is read from the whole home, their checks are tried
// when asked, and a check that doesn't run what was changed is never called a pass
test('0.39.0 Compare: the other functions a change reaches, what their checks say, and which can say nothing', async ({ browser, fake }) => {
  const { page, lid, morning, furnace, base, theirs, COFFEE, W } = await reaching(browser, fake);
  const dark = Object.assign({ id: 'dark', name: 'Dark until a quarter past five', items: [K], steps: [{ op: 'advance', ms: 25 * 6e4 }], expect: [{ k: 'state', id: LIGHT, state: 'off' }] }, base, { start: Object.assign({}, theirs, base.start) });
  await el(page, async (b, [l, m, own, theirs]) => { await fbSeed(b, l, own); await fbSeed(b, m, theirs); b._save(); }, [lid, morning, [checkOf('quiet', 'Quiet morning', false)], [dark]]);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
  await fbq(page, '.drawer input[type="time"]').first().waitFor();
  await time(page, '05:00');
  const mark = fake.calls.length;
  await open(page); await over(page);
  const farPhase = (want) => until(() => el(page, (b, w) => { const x = b._$.drawer.querySelector('.cmpfar'); return x && w.includes(x.dataset.phase) ? x.dataset.phase : null; }, want), 15000).catch(() => null);
  const far = () => el(page, (b) => ({ lead: (b._$.drawer.querySelector('.cmpflead') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), note: (b._$.drawer.querySelector('.cmpfnote') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(),
    fns: Object.fromEntries([...b._$.drawer.querySelectorAll('.cmpfn')].map((x) => [x.querySelector('h4').firstChild.textContent.trim(), { tag: (x.querySelector('h4 .fbtag') || { textContent: '' }).textContent.trim(), way: x.querySelector('.cmpfway').textContent.replace(/\s+/g, ' ').trim(), rows: [...x.querySelectorAll('.cmpr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()), blind: (x.querySelector('.cmpfblind') || { textContent: '' }).textContent.trim(), ck: [...x.querySelectorAll('.cmpfck')].map((y) => y.textContent.trim()) }])) }));
  const p1 = await farPhase(['ask']), a = await far(), M = a.fns.Morning || {}, Fu = a.fns['Furnace filter'] || {};
  check('0.39.0b4 Compare says which other functions a change reaches, and how: one it is part of too, one that goes by what it turns on', p1 === 'ask' && M.way === 'Dawn light is part of it too.' && /^Goes by it: Dawn light → Bed Light → Wake coffee$/.test(Fu.way), a);
  check('0.39.0b4 ... with what each has to try it on, and nothing tried until asked', M.tag === '1 saved check' && Fu.tag === 'No saved checks' && /reaches 2 other functions\. Their checks aren.t tried until you ask/.test(a.lead) && a.note === '' && !(M.rows || []).length, a);
  await fbq(page, '.drawer [data-act="cmp-far"]').click({ timeout: 5000 }).catch(() => {});
  const p2 = await farPhase(['done', 'err']), d = await far(), M2 = d.fns.Morning || {};
  check('0.39.0b4 asked, the other function\'s own check is tried on both versions: it is newly broken there, and said under the answer', p2 === 'done' && M2.tag === 'Newly broken' && (M2.ck || []).join() === 'Dark until a quarter past five' && /Bed Light ends off/.test((M2.rows || [])[0] || '') && /With your change: .*on/i.test((M2.rows || [])[0] || '') && /^Newly broken in another function: Morning$/.test(d.note), d);
  check('0.39.0b4 ... and how many were checked and how many have nothing to check them with is said', d.lead === 'This change reaches 2 other functions: 1 checked, 1 with no saved checks.' && (d.fns['Furnace filter'] || {}).tag === 'No saved checks', d.lead);
  const own = await say(page, '.cmpv:not(.cmpfnote) .cmpw');
  check('0.39.0b4 ... the function\'s own answer is its own still, and none of it wrote anything', /Still passes/.test(own[0] || '') && wrote(fake, mark).length === 0, { own, w: wrote(fake, mark) });
  // a check of the third function that doesn't run the dawn light: it comes out the same whatever is changed, and that is said
  const wake = Object.assign({ id: 'wake', name: 'Light on, coffee on', items: [W], steps: [{ op: 'set', id: LIGHT, state: 'on' }, { op: 'advance', ms: 1000 }], expect: [{ k: 'state', id: COFFEE, state: 'on' }] }, base);
  await el(page, async (b, [f, cs]) => { await fbSeed(b, f, cs); b._save(); }, [furnace, [wake]]);
  await time(page, '05:10');
  await until(async () => ((await phase(page)) === 'run' ? true : null), 3000).catch(() => null);
  await over(page);
  const p3 = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.cmpfar'); return x && x.dataset.phase === 'done' && b._$.drawer.querySelectorAll('.cmpfn .cmpfblind').length ? 'done' : null; }), 15000).catch(() => null), e = await far(), F3 = e.fns['Furnace filter'] || {};
  check('0.39.0b4 changed again, the other functions are tried again by themselves; a check that doesn\'t run what was changed is not a pass: not covered, and why', p3 === 'done' && F3.tag === 'Not covered' && /^Its saved check doesn.t run what you changed/.test(F3.blind) && !(F3.rows || []).length && (e.fns.Morning || {}).tag === 'Newly broken', e);
  check('0.39.0b4 ... counted apart from what was checked', e.lead === 'This change reaches 2 other functions: 1 checked, 1 whose checks don\u2019t cover it.', e.lead);
  // back to what is saved: nothing to reach any more
  await time(page, '05:30');
  const clean = await until(async () => ((await phase(page)) === 'clean' ? el(page, (b) => !b._$.drawer.querySelector('.cmpfar')) : null), 8000).catch(() => null);
  check('0.39.0b4 with nothing changed there is nothing to reach', clean === true, clean);
  done();
});

// 0.39.0b4 the same two runs, with a saved version as one side: today's checks say what has broken or mended since it
test('0.39.0 Versions: today\'s saved checks tried on a version and on now, beside what differs', async ({ browser, fake }) => {
  const dark = Object.assign(checkOf('dark', 'Dark until a quarter past five', false, [{ k: 'state', id: LIGHT, state: 'off' }]), { steps: [{ op: 'advance', ms: 25 * 6e4 }] });
  const { page } = await ready(browser, fake, [checkOf('quiet', 'Quiet morning', false), dark]);
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Half past five');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-compare"]').first().waitFor({ timeout: 8000 });
  // since then the dawn light was moved to five
  fake.autoByEntity[K] = cfg('05:00:00');
  await el(page, (b) => b._store.changed('cfg:'));
  const mark = fake.calls.length;
  const openDlg = async () => { await fbq(page, '.drawer [data-act="ver-compare"]').first().click(); await fbq(page, '.modal .vcchk').waitFor({ timeout: 8000 }); };
  const sec = () => el(page, (b) => { const x = b._$.modal.querySelector('.vcchk'); return x ? { all: x.textContent.replace(/\s+/g, ' '), phase: x.dataset.phase, say: (x.querySelector('.vcsay') || x.querySelector('p') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), out: (x.querySelector('.vcsay') || { dataset: {} }).dataset.out || '', btn: (x.querySelector('[data-act="ver-cmp-checks"]') || { textContent: '' }).textContent.trim(),
    cards: [...x.querySelectorAll('.vcone')].map((y) => y.textContent.replace(/\s+/g, ' ').trim()), counts: (x.querySelector('.cmpcounts') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim() } : null; });
  const run = async () => { await fbq(page, '.modal [data-act="ver-cmp-checks"]').click(); return until(async () => { const x = await sec(); return x && (x.phase === 'done' || x.phase === 'err') ? x : null; }, 15000).catch(() => sec()); };
  await openDlg();
  const ask = await sec();
  check('0.39.0b4 a version\'s Compare offers to try today\'s saved checks on it and on now, tries nothing until asked, and says what is of each side and what is today\'s', !!ask && ask.phase === 'ask' && /The checks, the rules, the helpers and everything outside this function are today.s/.test(ask.all) && /^Today.s 2 saved checks, tried on .Half past five. and on the function as it is now/.test(ask.say) && ask.btn === 'Try the 2 saved checks on both', ask);
  const r1 = await run();
  check('0.39.0b4 ... what held in the version and doesn\'t now is newly broken, said by both names', !!r1 && r1.phase === 'done' && r1.out === 'broken' && /Newly broken Something that held in .Half past five. doesn.t hold in the function as it is now/.test(r1.say) && /^Dark until a quarter past five\s*Newly broken Bed Light ends off\s*Half past five: holds Now: ends on$/.test(r1.cards[0]), r1);
  check('0.39.0b11 ... and one that passes on both says what is done differently all the same', !!r1 && r1.cards.length === 2 && /^Quiet morning\s*Still passes\s*Bed Light is on for 30 min longer\.$/.test(r1.cards[1]), r1.cards);
  check('0.39.0b4 ... each expectation is counted by what came of it, and nothing was written', /Newly broken: 1/.test(r1.counts) && /Still passes: 1/.test(r1.counts) && wrote(fake, mark).filter((t) => !/version_(get|now)$/.test(t)).length === 0, { c: r1.counts, w: wrote(fake, mark) });
  // (0.39.0b9) one of the checks changed on another board while the answer shows: tried again, of what it is now
  const lab = await el(page, (b) => b._data.ui.current), light = Object.assign({}, dark, { expect: [{ k: 'state', id: LIGHT, state: 'on' }] });
  await fake.boardChange([{ op: 'check', label: lab, id: 'dark', on: fake.marksOf(lab).dark, to: light }]);
  const rb = await until(async () => { const x = await sec(); return x && x.phase === 'done' && x.out !== 'broken' ? x : null; }, 15000).catch(() => sec());
  check('0.39.0b9 a check changed on another board while a version\'s answer shows: it is tried again', !!rb && rb.out === 'fixed' && /Fixed/.test(rb.cards.join()), rb);
  await fake.boardChange([{ op: 'check', label: lab, id: 'dark', on: fake.marksOf(lab).dark, to: dark }]);
  await until(async () => { const x = await sec(); return x && x.phase === 'done' && x.out === 'broken' ? x : null; }, 15000).catch(() => null);
  await fbq(page, '.modal .dft [data-act="modal-cancel"]').click();
  // ... and its automations on or off as each has them: turned off since, the light never comes on now
  await fake.setState(K, 'off', { friendly_name: 'Dawn light' });
  await el(page, (b) => b._store.changed('cfg:'));
  await openDlg();
  const r2 = await run();
  check('0.39.0b4 an automation turned off since is off on the side of now and on in the version, as each has it', !!r2 && r2.phase === 'done' && r2.out === 'broken' && r2.cards.length === 1 && /^Quiet morning\s*Newly broken Bed Light ends on\s*Half past five: holds Now: ends off$/.test(r2.cards[0]), r2);
  done();
});

// 0.39.0b11 a light that comes on brighter without anything failing: the change is said though the check passes, and so is what else it
// reaches; a check that expects the brightness then fails on it, with the same said of the others; and an older version is told by it too
test('0.39.0b11 A morning light changes without failing: said all the same, then held to, and told of an older version', async ({ browser, fake }) => {
  test.setTimeout(120000);
  const { page } = await imported(browser), lid = await openFn(page, /garage/i);
  fake.config.time_zone = 'America/New_York';
  const fns = await el(page, (b) => b._data.functions.map((x) => [x, b._fnName(x)])), fnOf = (re) => (fns.find(([, n]) => re.test(n)) || [])[0], morning = fnOf(/morning/i), furnace = fnOf(/furnace/i);
  const UP = 'input_boolean.fb_up', FAN = 'switch.fb_fan', CALL = 'script.fb_say_up', W = 'automation.fb_fan_on';
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true }); await fake.setState(UP, 'off', { friendly_name: 'Up', editable: true }); await fake.setState(FAN, 'off', { friendly_name: 'Fan' });
  await fake.setState(LIGHT, 'off', { friendly_name: 'Bed Light', supported_color_modes: ['brightness'] });
  const dawn = (bright) => cfg('05:30:00', { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { brightness: bright } }, { action: CALL }] });
  // the light, and a script of the morning's it calls, which sets what the furnace's fan goes by
  await addPiece(page, fake, K, dawn(40), [lid]);
  await addPiece(page, fake, CALL, { alias: 'Say up', mode: 'single', sequence: [{ action: 'input_boolean.turn_on', target: { entity_id: UP } }] }, [morning]);
  await addPiece(page, fake, W, { alias: 'Fan on', description: '', mode: 'single', triggers: [{ trigger: 'state', entity_id: UP, to: 'on' }], conditions: [], actions: [{ action: 'switch.turn_on', target: { entity_id: FAN } }] }, [furnace]);
  await el(page, (b) => { b._hass.config.time_zone = 'America/New_York'; b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  const quiet = Object.assign(checkOf('quiet', 'Quiet morning', false), { start: { 'sun.sun': SUN, [LIGHT]: { state: 'off', attributes: {} }, [AWAY]: { state: 'off', attributes: {} }, [UP]: { state: 'off', attributes: {} }, [FAN]: { state: 'off', attributes: {} } } });
  await el(page, async (b, [l, c]) => { await fbSeed(b, l, [c]); b._save(); }, [lid, quiet]);
  // a version of it as it is, to come back to
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer [data-act="ver-new"]').first().click();
  await fbq(page, '.modal input[name="vname"]').fill('Soft');
  await fbq(page, '.modal [data-act="ver-save"]').click();
  await fbq(page, '.drawer [data-act="ver-compare"]').first().waitFor({ timeout: 8000 });
  const edit = async (from, to) => {
    await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
    await until(() => el(page, (b, v) => { const i = [...b._$.drawer.querySelectorAll('input[type="number"]')].find((x) => x.value === v); if (!i) return null; i.dataset.t = 'bright'; return true; }, String(from)), 8000);
    await el(page, (b, v) => { const i = b._$.drawer.querySelector('input[data-t="bright"]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); i.dispatchEvent(new Event('change', { bubbles: true, composed: true })); }, String(to));
  };
  const pre = () => until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.tfoot .tpre[data-phase="done"]'); return x ? x.querySelector('.tprew').textContent.replace(/\s+/g, ' ').trim() : null; }), 8000).catch(() => null);
  const far = () => until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.cmpfar'); return x && x.dataset.phase !== 'read' && x.dataset.phase !== 'run' ? { lead: (x.querySelector('.cmpflead') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), ways: [...x.querySelectorAll('.cmpfn')].map((y) => y.querySelector('h4').firstChild.textContent.trim() + ': ' + y.querySelector('.cmpfway').textContent.replace(/\s+/g, ' ').trim()) } : null; }), 15000).catch(() => null);
  await edit(40, 220);
  const p1 = await pre();
  await open(page); await over(page);
  // (which other functions it reaches is read after the answer, and said with it once it is known)
  const f1 = await far(), v1 = (await say(page, '.cmpv'))[0] || '';
  check('0.39.0b11 the light comes on brighter and the check passes: both are said, in Edit and in Compare', /Still passes\. Bed Light has brightness 220 instead of 40\.$/.test(p1 || '') && /^Still passes ?Bed Light has brightness 220 instead of 40\./.test(v1) && /It reaches 2 other functions, and nothing was tried there\./.test(v1), { p1, v1 });
  check('0.39.0b11 ... and what it reaches, through the script it calls to a third function, though nothing was tried there', !!f1 && f1.ways.length === 2 && f1.ways.some((w) => /^Morning.*Say up/.test(w)) && f1.ways.some((w) => /^Furnace filter: .*Say up → Up → Fan on/.test(w)) && /none has a saved check/.test(f1.lead), f1);
  // what the check couldn't say: held to from now on
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  await el(page, async (b, [l, c]) => { await fbSeed(b, l, [c]); b._save(); }, [lid, Object.assign({}, quiet, { expect: quiet.expect.concat([{ k: 'attr', id: LIGHT, attr: 'brightness', state: '40' }]) })]);
  const p2 = await until(async () => { const x = await pre(); return x && !/Still passes/.test(x) ? x : null; }, 10000).catch(() => pre());
  await open(page); await over(page);
  const v2 = (await say(page, '.cmpv'))[0] || '', f2 = await far();
  check('0.39.0b11 ... with the brightness expected, the same change breaks the check', /Newly broken/.test(p2 || '') && /Newly broken/.test(v2), { p2, v2 });
  check('0.39.0b11 ... and the same is said of the other functions', JSON.stringify(f2) === JSON.stringify(f1), { f1, f2 });
  // saved, and held up to the version from before it
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  await deployIt(page, { again: false });
  await fbq(page, '.modal [data-act="dft-go"]').click();  // (0.39.2: it is known to break that check, so it is asked)
  await until(() => (JSON.stringify(fake.autoByEntity[K] || fake.autos).includes('220') ? true : null), 8000).catch(() => null);
  await el(page, (b) => b._closeDrawer());
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer [data-act="ver-compare"]').first().click(); await fbq(page, '.modal .vcchk').waitFor({ timeout: 8000 });
  await fbq(page, '.modal [data-act="ver-cmp-checks"]').click();
  const vc = await until(() => el(page, (b) => { const x = b._$.modal.querySelector('.vcchk'); return x && (x.dataset.phase === 'done' || x.dataset.phase === 'err') ? { out: (x.querySelector('.vcsay') || { dataset: {} }).dataset.out || '', cards: [...x.querySelectorAll('.vcone')].map((y) => y.textContent.replace(/\s+/g, ' ').trim()) } : null; }), 15000).catch(() => null);
  check('0.39.0b11 ... and today\'s check says it held in the version from before, and doesn\'t now', !!vc && vc.out === 'broken' && /Quiet morning.*Newly broken.*brightness ends 40.*Soft: holds Now: ends 220/.test(vc.cards.join()), vc);
  check('0.39.0b11 the morning light: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b11 seen on a real Home Assistant: one check that was broken already took the head for itself, and "Nothing. The same things happen"
// stood under it, while the light came on brighter in the next check
test('0.39.0b11 Compare: a check that was broken already doesn\'t hide what the change does in another', async ({ browser, fake }) => {
  const own = cfg('05:30:00', { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { brightness: 40 } }] });
  const old = Object.assign(checkOf('old', 'Away all night', false, [{ k: 'ran', id: K }]), { start: { 'sun.sun': SUN, [LIGHT]: { state: 'off', attributes: {} }, [AWAY]: { state: 'on', attributes: {} } } });
  const { page } = await ready(browser, fake, [old, checkOf('quiet', 'Quiet morning', false, [{ k: 'ran', id: K }])], undefined, own);
  await el(page, (b) => { const i = [...b._$.drawer.querySelectorAll('input[type="number"]')].find((x) => x.value === '40'); if (!i) return; i.value = '220'; ['input', 'change'].forEach((t) => i.dispatchEvent(new Event(t, { bubbles: true, composed: true }))); });
  const foot = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.tfoot .tpre[data-phase="done"]'); return x ? x.querySelector('.tprew').textContent.replace(/\s+/g, ' ').trim() : null; }), 8000).catch(() => null);
  check('0.39.0b11 Edit\'s foot says that a check was broken already, and what the change does', /Already broken\. Bed Light has brightness 220 instead of 40\.$/.test(foot || ''), foot);
  await open(page); await over(page);
  const head = (await say(page, '.cmpv'))[0] || '', what = (await say(page, '.cmpw1'))[0] || '', shown = await say(page, '.cmpone.on h5');
  check('0.39.0b11 Compare says both in its head, and shows the scenario the change does something in', /^Already broken/.test(head) && /It breaks as saved too/.test(head) && /In "Away all night"/.test(head) && /Bed Light has brightness 220 instead of 40\./.test(head) && /^What happens differently in "Quiet morning"/.test(what) && shown.join() === 'Quiet morning', { head, what, shown });
  // the other one shown: what differs is said beside the scenario it is in, and its way there from the head
  await fbq(page, '.drawer .cmpone[data-check="old"] [data-act="cmp-sel"]').click();
  const card = (await say(page, '.cmpone[data-check="quiet"] .cmpdif'))[0] || '', none = await say(page, '.cmpone[data-check="old"] .cmpdif');
  check('0.39.0b11 ... a scenario that isn\'t the one shown says what the change does in it, one in which it does nothing doesn\'t', card === 'Bed Light has brightness 220 instead of 40.' && none.length === 0, { card, none });
  await el(page, (b) => { const x = b._$.drawer.querySelector('.cmpv button.cmplk'); if (x) x.click(); });
  const back = (await say(page, '.cmpone.on h5')).join();
  check('0.39.0b11 ... and the head leads to it', back === 'Quiet morning', back);
  check('0.39.0b11 Compare, broken already: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b10 a longer wait keeps a run going past its check's end. That was "What Dawn light was isn't known from 05:30 on", as if something
// hadn't been recorded: it is only waiting, and what helps is a longer check
test('0.39.0 Compare: a run still going when its check ends is said as that', async ({ browser, fake }) => {
  const own = cfg('05:30:00', { actions: [{ delay: { minutes: 5 } }, { action: 'light.turn_on', target: { entity_id: LIGHT } }] });
  const { page } = await ready(browser, fake, [checkOf('hour', 'The hour', false, [{ k: 'ran', id: K }])], undefined, own);
  await fbq(page, '.drawer input[aria-label^="Wait"]').first().fill('50');
  await open(page); await over(page);
  const at = { v: await say(page, '.cmpv'), unk: await say(page, '.cmpunk li'), row: await say(page, '.cmpr-cant .rsub, .cmpr-cant .rsy, .cmpr-cant') };
  check('0.39.0b10 the answer says that the check ended before the run did, not that something it depends on isn\'t known', /^Can’t tell A run wasn’t over when its check ended\.$/.test(at.v[0] || ''), at);
  check('0.39.0b10 ... which run, since when, and what to do', at.unk.length === 1 && at.unk[0] === 'Dawn light began at 05:30 and was still running when "The hour" ended, so how that run ends isn’t known. Let the check run on for longer.', at.unk);
  check('0.39.0b10 ... and so does the line of what should come of it', at.row.some((t) => /Not known: how the run of Dawn light ends\.$/.test(t)), at.row);
  check('0.39.0b10 a run still going: no errors', page.logs.length === 0, page.logs);
});

// (0.39.0b16, an outside audit, C) the light asked for with another flash: nothing in the home shows it, since a flash is over by itself. That
// was "exactly the same in every scenario"
test('0.39.0b16 Compare: asked for in another way, with nothing in the home to show for it, isn\'t "exactly the same"', async ({ browser, fake }) => {
  const own = cfg('05:30:00', { actions: [{ action: 'light.turn_on', target: { entity_id: LIGHT }, data: { flash: 'short' } }] });
  const { page } = await ready(browser, fake, [checkOf('quiet', 'Quiet morning', false)], undefined, own);
  await el(page, (b) => { const t = b._tune.cur.items[0]; t.draft = JSON.parse(JSON.stringify(t.draft)); t.draft.actions[0].data.flash = 'long'; b._tuneDraw(); });
  await open(page); await over(page);
  const at = { v: await say(page, '.cmpv'), no: await say(page, '.cmpno'), rest: await say(page, '.cmprest li'), all: await say(page, '.cmp') };
  check('0.39.0b16 the answer doesn\'t say that nothing happens differently', at.v.length === 1 && !/happens is (exactly )?the same|The same things happen/.test(at.all.join(' ')) && /^Still passes/.test(at.v[0]) && /^Nothing the sandbox shows in the home\. It isn.t exactly the same, though:$/.test(at.no[0] || ''), at);
  check('0.39.0b16 ... what was asked differently is said, both ways, with what the sandbox can\'t know of it', at.rest.length >= 1 && /Dawn light asks for light\.turn_on differently/.test(at.rest[0] || '') && /short/.test(at.rest[0]) && /long/.test(at.rest[0]) && /isn.t known in the sandbox \(brightness,/.test(at.rest[0]), at.rest);
  check('0.39.0b16 asked for in another way: no errors', page.logs.length === 0, page.logs);
});

test('0.39.0 Compare on a phone: everything fits, and Save is in sight', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('trip', 'Short trip', true, [{ k: 'state', id: LIGHT, state: 'on' }, RULE])], { viewport: { width: 390, height: 780 } });
  await time(page, '05:00'); await open(page); await over(page);
  const f = await el(page, (b) => { const d = b._$.drawer, r = d.getBoundingClientRect(), wide = [...d.querySelectorAll('.cmp *')].filter((x) => { const y = x.getBoundingClientRect(); return y.width && (y.right > r.right + 1 || y.left < r.left - 1) && !x.closest('.cmptr'); }).map((x) => x.className), s = d.querySelector('[data-act="tune-keep"]').getBoundingClientRect(), v = d.querySelector('.cmpv').getBoundingClientRect(); return { wide, save: s.bottom <= innerHeight && s.right <= r.right, seen: v.top < d.querySelector('.cmpf').getBoundingClientRect().top, side: d.querySelector('.cmp').scrollWidth <= d.querySelector('.cmp').clientWidth }; });
  check('0.39.0 nothing is wider than the panel, the answer is in sight without scrolling, and so is Save', f.wide.length === 0 && f.save && f.seen && f.side, f);
  // (0.39.0b10) it has the whole height by itself, with the answer, both moments and the bars read together; lowered, it stays so
  // while it is open, and Edit under it is as high as it was
  const at = () => el(page, (b) => { const d = b._$.drawer, r = d.getBoundingClientRect(), g = b._$.shgrip, foot = (d.querySelector('.cmpf') || d.querySelector('.tfoot')).getBoundingClientRect().top; return { share: Math.round(100 * r.height / b._$.stage.getBoundingClientRect().height), grip: g.getAttribute('aria-label'), bars: d.querySelector('.cmpchart') ? d.querySelector('.cmpchart').getBoundingClientRect().top < foot : null, moments: [...d.querySelectorAll('.cmpm')].every((x) => x.getBoundingClientRect().bottom < foot) }; });
  const got = async (is) => (await until(async () => { const v = await at(); return is(v) ? v : null; }, 3000)) || at(), whole = (v) => v.share >= 95, part = (v) => v.share < 80;
  const p0 = await got(whole);
  check('0.39.0b10 on a phone a comparison has the whole height: the answer, both moments and the first bars before scrolling', p0.share >= 95 && p0.bars === true && p0.moments, p0);
  await el(page, (b) => b._sheetToggle());
  const p1 = await got(part);
  await time(page, '05:10').catch(() => {}); await over(page);
  const p2 = await at();
  check('0.39.0b10 ... made lower it stays lower while it is open, whatever is tried', p1.share < 80 && p2.share < 80, [p1, p2]);
  await fbq(page, '.drawer .cmpf [data-act="cmp-back"]').click();
  await fbq(page, '.drawer .tfoot').waitFor();
  const p3 = await got(part);
  await open(page); await over(page);
  const p4 = await got(whole);
  check('0.39.0b10 ... Edit is as high as it was before, and the next comparison has the whole height again', p3.share < 80 && p4.share >= 95, [p3, p4]);
});

test.afterAll(() => done());

// 0.39.0b9 an answer about another function is of its checks, its rules and its pieces as they are now, whoever changed them
test('0.39.0 Compare: another function it reaches is changed on another board while its answer is up', async ({ browser, fake }) => {
  const { page, lid, morning, base, theirs } = await reaching(browser, fake);
  fake.labels.push({ label_id: 'fb_attic', name: 'Attic', icon: null, color: null, description: null, created_at: 1, modified_at: 1 });
  await fake.boardChange([{ op: 'function', label: 'fb_attic', to: 'in' }]);
  const start = Object.assign({}, theirs, base.start), LATE = [{ op: 'advance', ms: 70 * 6e4 }], EARLY = [{ op: 'advance', ms: 25 * 6e4 }];
  const at = (steps, state) => Object.assign({ id: 'm1', name: 'Light by six', items: [K] }, base, { start, steps, expect: [{ k: 'state', id: LIGHT, state }] });
  const other = (label, id, to) => { const on = fake.marksOf(label)[id] || null; return fake.boardChange([{ op: 'check', label, id, on, to }]); };
  await el(page, async (b, [l, m, own, c]) => { await fbSeed(b, l, own); await fbSeed(b, m, [c]); b._save(); }, [lid, morning, [checkOf('quiet', 'Quiet morning', false)], at(LATE, 'on')]);
  await el(page, (b, k) => b._openTune(b._model.nodes.get(k)), K);
  await fbq(page, '.drawer input[type="time"]').first().waitFor();
  await time(page, '05:00');
  await open(page); await over(page);
  await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.cmpfar'); return (x && x.dataset.phase === 'ask') || null; }), 15000).catch(() => null);
  await fbq(page, '.drawer [data-act="cmp-far"]').click({ timeout: 5000 }).catch(() => {});
  // what is shown of the morning, with the check and rules this board has of it at that moment
  await el(page, (b, m) => { window.fbFar = () => { const d = b._$.drawer, r = [...d.querySelectorAll('.cmpfn')].find((x) => x.dataset.fn === m), c = b._checksOf(m)[0]; return { phase: (d.querySelector('.cmpfar') || { dataset: {} }).dataset.phase || '', tag: r ? (r.querySelector('h4 .fbtag') || { textContent: '' }).textContent.trim() : '', note: (d.querySelector('.cmpfnote') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), want: c ? c.expect[0].state : '', rules: b._fnRules(m).length }; }; }, morning);
  const far = () => page.evaluate(() => window.fbFar()), settled = async (ok) => (await until(async () => { const f = await far(); return f.phase === 'done' && ok(f) ? f : null; }, 15000).catch(() => null)) || far();
  const f0 = await settled((f) => f.tag === 'Still passes');
  check('0.39.0b9 the other function\'s check passes with the change', f0.tag === 'Still passes' && !f0.note && f0.want === 'on', f0);
  // every frame from here on is looked at: a pass is never shown beside a check it isn't of
  await page.evaluate(() => { window.fbBad = []; const look = () => { const f = window.fbFar(); if (f.want === 'off' && f.tag === 'Still passes' && !f.rules) window.fbBad.push(f); window.fbRaf = requestAnimationFrame(look); }; look(); });
  await other(morning, 'm1', at(EARLY, 'off'));
  const f1 = await settled((f) => f.tag === 'Newly broken');
  check('0.39.0b9 its check changed on another board: the pass goes, it is tried again by itself, and the page says it breaks', f1.tag === 'Newly broken' && f1.note === 'Newly broken in another function: Morning' && f1.want === 'off', f1);
  check('0.39.0b9 ... and at no moment was the old pass there beside the new check', (await page.evaluate(() => { cancelAnimationFrame(window.fbRaf); return window.fbBad; })).length === 0);
  await other(morning, 'm1', at(LATE, 'on'));
  const f2 = await settled((f) => f.tag === 'Still passes');
  check('0.39.0b9 ... and back: from broken to passing, the note gone', f2.tag === 'Still passes' && !f2.note, f2);
  // only a rule of it
  await fake.boardChange([{ op: 'check', label: morning, id: 'fn-rules', on: null, to: { id: 'fn-rules', name: 'Rules', at: 1, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: [{ k: 'atmost', id: LIGHT, is: 'on', secs: 40 * 60 }] } }]);
  const f3 = await settled((f) => f.tag === 'Newly broken' && f.rules === 1);
  check('0.39.0b9 a rule given to that function, and nothing else: its checks are held to it', f3.tag === 'Newly broken' && f3.rules === 1, f3);
  // the last check deleted, and one made again
  await other(morning, 'm1', null);
  const f4 = (await until(async () => { const f = await far(); return f.tag === 'No saved checks' ? f : null; }, 10000).catch(() => null)) || await far();
  check('0.39.0b9 its last check deleted: nothing is said to pass or break', f4.tag === 'No saved checks' && !f4.note, f4);
  await other(morning, 'm1', at(EARLY, 'off'));
  const f5 = await settled((f) => f.tag === 'Newly broken');
  check('0.39.0b9 ... and its first one: tried, since that was asked for', f5.tag === 'Newly broken', f5);
  // changed while it is being tried: what comes of the old one is dropped
  await el(page, (b, m) => { const was = b._checksWith.bind(b); let go; window.fbHeld = 0; const gate = new Promise((r) => { go = r; }); window.fbGo = go; b._checksWith = async (l, ...a) => { const r = await was(l, ...a); if (l === m && !window.fbHeld++) await gate; return r; }; }, morning);
  await other(morning, 'm1', at(LATE, 'on'));
  await until(() => page.evaluate(() => (window.fbHeld ? true : null)), 8000).catch(() => null);
  await other(morning, 'm1', at(EARLY, 'on'));
  // (both say "on": the second is told by its step; the one before both has that step too, and says "off")
  await until(() => el(page, (b, m) => (b._checksOf(m).some((x) => x.id === 'm1' && x.steps[0].ms === 25 * 6e4 && x.expect[0].state === 'on') || null), morning), 8000);
  await page.evaluate(() => window.fbGo());
  const f6 = await settled((f) => f.want === 'on' && (f.tag === 'Newly fixed' || f.tag === 'Fixed' || /broken/i.test(f.tag)));
  check('0.39.0b9 changed again while it was being tried: the answer is of the last one', f6.want === 'on' && f6.tag !== 'Still passes' && f6.phase === 'done', f6);
  // something that has nothing to do with it: nothing is asked again
  const runs = await el(page, (b) => { const was = b._checksWith.bind(b); window.fbRuns = []; b._checksWith = (l, ...a) => { if (b._cmp && b._cmp.far && b._cmp.far.phase === 'run') window.fbRuns.push(l); return was(l, ...a); }; return b._cmp.seq; });
  await other('fb_attic', 'z1', Object.assign(at(EARLY, 'off'), { id: 'z1', name: 'Of another function' }));
  await until(() => el(page, (b) => (b._checksOf('fb_attic').length ? true : null)), 5000).catch(() => null);
  await page.waitForTimeout(1200);
  const still = await el(page, (b) => ({ seq: b._cmp.seq, runs: window.fbRuns, phase: b._cmp.phase, heard: b._checksOf('fb_attic').length }));
  check('0.39.0b9 a check of a function it doesn\'t reach is changed: the comparison starts nothing', still.heard === 1 && still.seq === runs && !still.runs.length && still.phase === 'done', still);
  // and with the sandbox open on it: back at the comparison, the old answer is gone
  await other(morning, 'fn-rules', null); await other(morning, 'm1', at(LATE, 'on')); await settled((f) => f.tag === 'Still passes' && !f.rules);
  await fbq(page, '.drawer .cmpm [data-act="cmp-show"][data-at="first"]').click();
  await fbq(page, '.drawer .sbcmp .cmpt').first().waitFor();
  await until(() => el(page, (b) => (!b._sbx.busy) || null), 8000);
  await other(morning, 'm1', at(EARLY, 'off'));
  await until(() => el(page, (b, m) => (b._checksOf(m)[0].expect[0].state === 'off') || null, morning), 8000);
  await page.evaluate(() => { window.fbBad = []; const look = () => { const f = window.fbFar(); if (f.want === 'off' && f.tag === 'Still passes') window.fbBad.push(f); window.fbRaf = requestAnimationFrame(look); }; look(); });
  await fbq(page, '.drawer .sbcmp [data-act="go-back"]').click(); await over(page);
  const f7 = await settled((f) => f.tag === 'Newly broken');
  check('0.39.0b9 changed while the sandbox was open on it: back at the comparison the old pass is gone, and the draft is as it was', f7.tag === 'Newly broken' && !(await page.evaluate(() => { cancelAnimationFrame(window.fbRaf); return window.fbBad; })).length && (await fbq(page, '.drawer input[type="time"]').first().inputValue()) === '05:00', f7);
  check('0.39.0b9 another function changed elsewhere: no errors', page.logs.length === 0, page.logs);
  done();
});

// 0.39.0b9 a rule that can be judged is an answer, whatever was recorded (Astra's review of b8: A12)
test('0.39.0 Compare on history with no change in it: a rule broken all along is said, one that held all along too', async ({ browser, fake }) => {
  const own = Object.assign(cfg('x'), { triggers: [{ trigger: 'state', entity_id: LIGHT, to: 'on', for: '00:05:00' }], conditions: [{ condition: 'time', after: '00:00:00' }], actions: [{ action: 'notify.fb_none' }] });
  const { page } = await ready(browser, fake, [], undefined, own);
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  let has = 'on';
  fake.history = (from, to, ids) => Object.fromEntries(ids.map((id) => [id, [{ s: id === LIGHT ? has : 'off', a: {}, lu: from / 1000 }]]));
  const rule = async (x) => { await el(page, async (b, y) => { await fbRules(b, b._data.ui.current, y ? [y] : []); }, x); };
  await rule({ k: 'atmost', id: LIGHT, is: 'on', secs: 60 });
  await el(page, (b, k) => { const t = b._tune.cur.items.find((x) => x.key === k), f = b._tuneModel(t).fields.find((x) => x.f.kind === 'duration').f; b._tuneSet(t, f, '00:10:00'); b._tuneDraw(); }, K);
  await open(page); await over(page);
  await el(page, (b) => b._cmpSet({ src: 'history' })); await over(page);
  const now = async () => ({ v: (await say(page, '.cmpv'))[0] || '', still: (await say(page, '[data-key="still"]'))[0] || '', row: (await say(page, '.cmpr'))[0] || '', n: await el(page, (b) => { const h = (b._cmp.ones[0] || {}).history; return h ? h.n + h.starts + h.ran : null; }), more: await el(page, (b) => [...b._$.drawer.querySelectorAll('.cmpans [data-act="cmp-days"]')].map((x) => x.dataset.v)) });
  const a = await now();
  check('0.39.0b9 on all day, with at most a minute allowed: already broken, not "Nothing to try it on"', a.n === 0 && /^Already broken/.test(a.v) && /Already broken/.test(a.row), a);
  check('0.39.0b9 ... that nothing changed in that day is a line under it, with a longer time to pick', /this goes by what was so all along/.test(a.still) && a.more.join() === '7', a);
  const again = async (x) => { await rule(x); await until(async () => ((await phase(page)) === 'run' ? true : null), 2000).catch(() => null); await over(page); return now(); };
  const b = await again({ k: 'atmost', id: LIGHT, is: 'on', secs: 3 * 86400 });
  check('0.39.0b9 on all day, with three days allowed: it came up, and holds', /^Still passes/.test(b.v), b);
  const c = await again({ k: 'atmost', id: LIGHT, is: 'off', secs: 60 });
  check('0.39.0b9 a rule about what it never was: nothing to try it on', /^Nothing to try it on/.test(c.v) && c.more.join() === '7', c);
  has = 'unavailable';
  const d = await again({ k: 'atmost', id: LIGHT, is: 'on', secs: 61 });
  check('0.39.0b9 ... and where it was unavailable all day: can\'t tell, never "nothing"', /^Can.t tell/.test(d.v), d);
  done();
});

test('0.39.0b16 Evidence from recorded calls survives the whole comparison', async ({ browser, fake }) => {
  const send = { action: 'notify.phone', data: { message: 'Open' } }, own = cfg('05:30:00');
  own.actions = [send]; own.conditions[0].state = 'on';
  const fn = { id: 'fn-rules', name: 'Rules', at: 1, items: [], start: {}, answers: [], steps: [{ op: 'next' }], expect: [{ k: 'atmost', id: LIGHT, is: 'on', secs: 5 }] };
  const { page } = await ready(browser, fake, [fn], undefined, own);
  fake.config.components = [...new Set([...(fake.config.components || []), 'history'])];
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => b._hass.config.components.includes('history') || null), 5000);
  fake.history = (from) => Object.fromEntries([LIGHT, AWAY, K].map((id) => [id, [{ s: id === K ? 'on' : 'off', a: {}, lu: from / 1000 }]]));
  const t = Math.floor(Date.now() / 1000) - 3600, start = { id: K, t, source: '' };
  fake.past = { starts: [start] };
  await el(page, (b, x) => { const t = b._tune.cur.items[0]; t.draft = { ...t.draft, actions: x }; b._tuneDraw(); }, [send, { action: 'light.toggle', target: { entity_id: LIGHT } }]);
  await open(page); await over(page);
  const asked = fake.calls.some((c) => /past_events/.test(c.type) && c.msg.automations.includes(K)), single = (await say(page, '.cmp')).join();
  check('0.39.0b16 Evidence requests a timed automation and plays its manual start', asked && /Newly broken/.test(single), single);
  fake.past.starts.push({ ...start, t: t + 2 });
  await el(page, (b) => b._cmpSet({ days: 3 })); await over(page);
  const pair = (await say(page, '.cmp')).join();
  check('0.39.0b16 Evidence keeps the second toggle two seconds later', /Still passes/.test(pair) && /2 s longer/.test(pair), pair);
  done();
});

test('0.39.0b16 Evidence inside a single tick reaches the explanation', async ({ browser, fake }) => {
  const off = { action: 'light.turn_off', target: { entity_id: LIGHT } }, on = { action: 'input_boolean.turn_on', target: { entity_id: AWAY } };
  const ck = checkOf('c1', 'Dawn', false, [{ k: 'state', id: AWAY, state: 'on' }, { ...RULE, secs: 0 }]);
  ck.start[LIGHT].state = 'on'; ck.steps = [{ op: 'advance', ms: 45 * 60000 }];
  const { page } = await ready(browser, fake, [ck], undefined, { ...cfg('05:30:00'), actions: [off, on] });
  await el(page, (b, x) => { const t = b._tune.cur.items[0]; t.draft = { ...t.draft, actions: x }; b._tuneDraw(); }, [on, off]);
  await open(page); await over(page);
  const text = (await say(page, '.cmp')).join(), entry = (await say(page, '.cmpm.bad')).join();
  check('0.39.0b16 Evidence shows both orders without claiming equality', /Newly broken/.test(text) && /order changed.*Bed Light.*Away.*Away.*Bed Light/.test(text) && !/same things|exactly the same/i.test(text), text);
  check('0.39.0b16 Evidence points to the transition that began the overlap', /Away → on/.test(entry) && !/Bed Light → off/.test(entry), entry);
  done();
});

// (0.39.0b16, an outside audit, 4) a message sent in the very second the rule is broken: it is the first difference, and it broke nothing. Two
// moments of one time were one line, so "Would say: Hello" was told to break the rule, and Show led there
// (what is sent now and wasn't, and what was sent and isn't now)
for (const [who, saved, draft] of [['a new message', ['off', 'on'], ['hello', 'on', 'off']], ['a message no longer sent', ['hello', 'off', 'on'], ['on', 'off']]]) {
  test(`0.39.0b16 Compare: what shares its time with a break isn't told to be the break (${who})`, async ({ browser, fake }) => {
    const does = { off: { action: 'light.turn_off', target: { entity_id: LIGHT } }, on: { action: 'input_boolean.turn_on', target: { entity_id: AWAY } }, hello: { action: 'notify.phone', data: { message: 'Hello' } } };
    const ck = checkOf('c1', 'Dawn', false, [{ k: 'state', id: AWAY, state: 'on' }, { ...RULE, secs: 0 }]);
    ck.start[LIGHT].state = 'on'; ck.steps = [{ op: 'advance', ms: 45 * 60000 }];
    const { page } = await ready(browser, fake, [ck], undefined, { ...cfg('05:30:00'), actions: saved.map((x) => does[x]) });
    await el(page, (b, l) => { const t = b._tune.cur.items[0]; t.draft = { ...t.draft, actions: l }; b._tuneDraw(); }, draft.map((x) => does[x]));
    await open(page); await over(page);
    const l = await el(page, (b) => [...b._$.drawer.querySelectorAll('.cmpm')].map((x) => ({ bad: x.classList.contains('bad'), t: x.dataset.t, say: x.querySelector('.cmpmw').textContent.replace(/\s+/g, ' ').trim(), at: (x.querySelector('[data-act="cmp-show"]') || { dataset: {} }).dataset.at }))), v = (await say(page, '.cmpv'))[0];
    check(`0.39.0b16 ${who} in the same second is the first difference, and the entity that began the overlap is what broke the rule, each a line`, /^Newly broken/.test(v) && l.length === 2 && l[0].t === l[1].t && !l[0].bad && /Hello/.test(l[0].say) && !/broken/.test(l[0].say) && l[1].bad && /^Away → on/i.test(l[1].say) && /The rule is broken from here$/.test(l[1].say), l);
    await fbq(page, '.drawer .cmpm.bad [data-act="cmp-show"]').click();
    const strip = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.sbcmp'); return s && !s.hidden && s.querySelector('.cmpst3') ? { on: [...s.querySelectorAll('.cmpstm[aria-pressed="true"]')].map((x) => x.dataset.at).join(), say: s.querySelector('.cmpst3').textContent.replace(/\s+/g, ' ').trim() } : null; }), 20000).catch(() => null);
    check(`0.39.0b16 ... and Show goes to it, and says it there (${who})`, !!strip && strip.on === 'break' && /^Away → on/i.test(strip.say), strip);
    check(`0.39.0b16 a break beside ${who}: no errors`, page.logs.length === 0, page.logs);
    done();
  });
}
