// An unsaved edit compared with what is saved: its answer, changed again in place, a rule added on the way, history, the
// sandbox and back, and that nothing is ever in the way of Save. (What it must answer in each case is held to Home Assistant's
// own record in tests/compare.test.js, and on its core in tests/judge.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece } = require('./common');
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
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true });
  await addPiece(page, fake, K, own || cfg('05:30:00'), [lid]);
  await el(page, (b) => { b._hass.config.time_zone = 'America/New_York'; b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  await el(page, (b, c) => { b._setChecks(b._data.ui.current, c); b._save(); }, checks);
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
const WRITES = /config\/automation\/config|set_user_data|set_checks|set_layout|snapshot_take|call_service|_registry\/update|functions_board\/(set|save|put|switch|version_)/;
const wrote = (fake, from) => fake.calls.slice(from).filter((c) => !(c.method && c.method === 'GET')).map((c) => c.type || c.path || (c.msg && c.msg.type) || '').filter((t) => WRITES.test(t));

test('0.39.0 Compare: what breaks, changed again where it is, a rule added on the way, and Save from there', async ({ browser, fake }) => {
  const { page, lid } = await ready(browser, fake, [checkOf('quiet', 'Quiet morning', false), checkOf('trip', 'Short trip', true)]);
  const none = await fbq(page, '.drawer [data-act="cmp-open"]').count();
  await time(page, '05:00');
  const foot = await el(page, (b) => { const d = b._$.drawer.getBoundingClientRect(); return [...b._$.drawer.querySelectorAll('.tfoot button')].map((x) => [x.dataset.act, x.getBoundingClientRect().right <= d.right + 0.5 && x.getBoundingClientRect().width > 20]); });
  check('0.39.0 Compare is beside Save once something is changed, and every button of the foot is inside the panel', none === 0 && foot.some(([a]) => a === 'cmp-open') && foot.some(([a]) => a === 'tune-save') && foot.every(([, ok]) => ok), foot);
  const mark = fake.calls.length;
  const pre = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.tfoot .tpre[data-phase="done"]'); return x ? { say: x.querySelector('.tprew').textContent.replace(/\s+/g, ' ').trim(), btn: x.querySelector('[data-act="cmp-open"]').textContent.trim() } : null; }), 8000).catch(() => null);
  check('0.39.0 Edit says by itself what came of the change on the saved checks, with the way to all of it', !!pre && pre.say === 'Tried on 2 saved checks: Still passes. What happens is different.' && pre.btn === 'See what changes', pre);
  await open(page); await over(page);
  const first = { v: await say(page, '.cmpv'), first: await say(page, '.cmpfirst'), rows: await say(page, '.cmpr .fbtag'), names: await say(page, '.cmpone h4'), chg: await say(page, '.cmpvt') };
  check('0.39.0 ... both checks still pass, and what is different is said all the same: when, what and by which automation', /Still passes/.test(first.v[0]) && /different/.test(first.v[0]) && /First difference: 05:00/.test(first.first[0]) && /by Dawn light/.test(first.first[0]) && first.rows.join() === 'Still passes,Still passes' && first.names.length === 2, first);
  check('0.39.0 ... your change is at the top, with what it was and is', first.chg.join() === 'At: 05:30 → 05:00', first.chg);

  // a rule added from here: the answer is held to it at once
  await fbq(page, '.drawer .cmpone[data-check="trip"] [data-act="rules-edit"]').click();
  const line = fbq(page, '.modal .ckrl').last();
  await line.locator('select[data-f="k"]').selectOption('apart');
  await line.locator('select[data-f="id"]').selectOption(LIGHT);
  await line.locator('select[data-f="is"]').selectOption('on');
  await line.locator('select[data-f="other"]').selectOption(AWAY);
  await line.locator('select[data-f="otherIs"]').selectOption('on');
  const sel = await line.locator('select').evaluateAll((l) => l.map((x) => x.value)), secs = await line.locator('input').inputValue();
  check('0.39.0 a rule added from a comparison is the function\'s: two things, five seconds allowed, and only what has a state offered', sel.join() === ['apart', LIGHT, 'on', AWAY, 'on', '1'].join() && secs === '5', { sel, secs });
  await fbq(page, '.modal [data-act="chk-edit-go"]').click();
  await until(async () => /Newly broken/.test((await say(page, '.cmpv')).join()) || null, 8000).catch(() => null); await over(page);
  const broke = { v: (await say(page, '.cmpv'))[0], one: (await say(page, '.cmpone[data-check="trip"]'))[0], order: await say(page, '.cmpone h4') };
  check('0.39.0 ... newly broken: what, from when, for how long and in which check, in the first lines', /Newly broken/.test(broke.v) && /Away/.test(broke.v) && /05:10/.test(broke.v) && /10 min/.test(broke.v) && /Short trip/.test(broke.v), broke.v);
  // (0.39.0b3) in the check where nobody was away, the rule about being away didn't come up: said as that, not as a pass
  const quiet = await say(page, '.cmpone[data-check="quiet"] .cmpr .fbtag');
  check('0.39.0 ... in the other check the rule didn\'t come up, and is said as that beside what does still pass', quiet.join() === 'Still passes,Didn\u2019t come up', quiet);
  check('0.39.0 ... the check it is in comes first, with both versions\' answers', broke.order[0] === 'Short trip' && /As saved: holds/.test(broke.one) && /With your change: broken from 05:10/.test(broke.one), broke);

  // changed again where it is: the old answer is gone at once, and the new one is for the new time
  await time(page, '05:21');
  const at0 = { p: await phase(page), rows: (await say(page, '.cmpr')).length };
  await over(page);
  const again = { v: (await say(page, '.cmpv'))[0], chg: await say(page, '.cmpvt'), f: (await say(page, '.cmpft'))[0] };
  check('0.39.0 changed again beside its answer: the old one goes at once', at0.p === 'run' && at0.rows === 0, at0);
  check('0.39.0 ... and the new one is for what is there now', /Still passes/.test(again.v) && again.chg.join() === 'At: 05:30 → 05:21' && /05:21/.test(again.f), again);
  await time(page, '05:30'); await over(page);
  const back = { p: await phase(page), v: (await say(page, '.cmpv'))[0], save: await fbq(page, '.drawer [data-act="tune-save"]').isDisabled(), knob: await fbq(page, '.drawer input[type="time"]').count() };
  check('0.39.0 ... put back as it was: nothing to compare or save, and its control is still there to change', back.p === 'clean' && /Nothing is changed/.test(back.v) && back.save && back.knob === 1, back);
  await time(page, '05:21'); await over(page);
  check('0.39.0 comparing wrote nothing but the rule that was saved', wrote(fake, mark).every((t) => /set_checks/.test(t)), wrote(fake, mark));
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => (fake.autos.fbfb_dawn.triggers[0].at === '05:21:00') || null, 8000).catch(() => null);
  await until(() => el(page, (b) => !b._$.drawer.querySelector('.cmp') || null), 5000).catch(() => null);
  const saved = await el(page, (b, l) => ({ cmp: !!b._$.drawer.querySelector('.cmp'), edit: !!b._$.drawer.querySelector('.tune .tlines'), rule: b._fnRules(l), own: b._checksOf(l).find((c) => c.id === 'trip').expect.filter((x) => x.k === 'apart').length }), lid);
  check('0.39.0 Save is there too: what is saved is the change, and Edit is back', fake.autos.fbfb_dawn.triggers[0].at === '05:21:00' && !saved.cmp && saved.edit, saved);
  check('0.39.0 ... and the rule is kept as the function\'s, by entity, in no check', JSON.stringify(saved.rule) === JSON.stringify([RULE]) && saved.own === 0, saved);
});

test('0.39.0 Compare: the first difference in the sandbox and back where you were; Escape; a change elsewhere', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('trip', 'Short trip', true, [{ k: 'state', id: LIGHT, state: 'on' }, RULE])]);
  await el(page, (b, k) => { b._select(k); b._openTune(b._model.nodes.get(k)); }, K);
  await fbq(page, '.drawer input[type="time"]').first().waitFor(); await time(page, '05:00');
  await page.waitForTimeout(1700); // (the view a selection moved the board to is kept a moment later: that is the selection's)
  const was = await el(page, (b) => ({ v: JSON.stringify(b._view), sel: b._sel })), mark = fake.calls.length;
  await open(page); await over(page);
  await fbq(page, '.drawer [data-act="cmp-show"]').click();
  await fbq(page, '.drawer .sbcmp .cmpt').waitFor();
  await until(() => el(page, (b) => (!b._sbx.busy) || null), 5000);
  const there = await el(page, (b) => ({ clock: b._$.drawer.querySelector('.sbclock').textContent, strip: b._$.drawer.querySelector('.sbcmp').textContent, light: b._sbx.eng.get('light.bed_light').state, on: document.activeElement && b.shadowRoot.activeElement && b.shadowRoot.activeElement.textContent }));
  check('0.39.0 the sandbox opens at the first difference, with the change running and what it is said over it', /05:00:00/.test(there.clock) && /First difference, 05:00/.test(there.strip) && there.light === 'on' && /With your change/.test(there.on), there);
  await fbq(page, '.drawer .sbcmp [data-act="cmp-show"][data-v="saved"]').click();
  await until(() => el(page, (b) => (b._sbx && !b._sbx.busy && b._sbx.cmp && b._sbx.cmp.there && b._sbx.cmp.side === 'saved') || null), 8000);
  const saved = await el(page, (b) => ({ light: b._sbx.eng.get('light.bed_light').state, clock: b._$.drawer.querySelector('.sbclock').textContent, at: b._sbx.opts.items.find((x) => x.id === 'automation.fb_dawn').cfg.triggers[0].at }));
  check('0.39.0 ... the same moment on the saved version, one press away', saved.light === 'off' && /05:00:00/.test(saved.clock) && saved.at === '05:30:00', saved);
  await fbq(page, '.drawer [data-act="tune-back"]').click(); await over(page);
  await page.waitForTimeout(1700);
  const back = await el(page, (b) => ({ v: JSON.stringify(b._view), sel: b._sel, now: b.shadowRoot.querySelectorAll('.node.now').length, first: (b._$.drawer.querySelector('.cmpft') || {}).textContent, f: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act }));
  check('0.39.0 back: the same answer, the button that led there, and the board where it was', /05:00/.test(back.first || '') && back.f === 'cmp-show' && back.v === was.v && back.sel === was.sel && back.now === 0, { was, back });
  check('0.39.0 ... and nothing was written, your view of the board included', wrote(fake, mark).length === 0, wrote(fake, mark));
  await page.keyboard.press('Escape');
  const esc = await el(page, (b) => ({ cmp: !!b._$.drawer.querySelector('.cmp'), t: (b._$.drawer.querySelector('input[type="time"]') || {}).value, f: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act }));
  check('0.39.0 Escape goes back to Edit, the draft as it was, on Compare', !esc.cmp && esc.t === '05:00' && esc.f === 'cmp-open', esc);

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
  const none = { v: (await say(page, '.cmpv'))[0], save: await fbq(page, '.drawer [data-act="tune-save"]').isEnabled() };
  check('0.39.0 no checks and no history: not tested, and Save as ever', /Not tested/.test(none.v) && none.save, none);
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  await history(true);
  const day = (h) => { const n = new Date(); return Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(n - 864e5)) + 'T00:00:00-05:00') / 1000 + h * 3600; };
  let asked = { ids: [] };
  fake.history = (from, to, ids) => { asked = { from, to, ids: asked.ids.concat(ids) }; return { [LIGHT]: [{ s: 'off', a: {}, lu: from / 1000 }, { s: 'on', a: {}, lu: day(5.5) }, { s: 'off', a: {}, lu: day(9) }], [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] }; };
  await open(page); await over(page);
  const h = { v: (await say(page, '.cmpv'))[0], f: (await say(page, '.cmpfirst'))[0], cover: (await say(page, '.cmpcover'))[0], src: await fbq(page, '.cmpsrc [aria-checked="true"]').allTextContents() };
  check('0.39.0 with no checks it starts on history, and asks for what the function reads and changes', h.src.some((x) => /history/i.test(x)) && asked.ids.includes(AWAY) && asked.ids.includes(LIGHT) && Math.abs(asked.from / 1000 - day(0)) < 3700, { asked, h });
  check('0.39.0 ... the first difference is five in the morning, by the automation; that nothing is held to a rule is said', /05:00/.test(h.f || '') && /by Dawn light/.test(h.f || '') && /no rule/.test(h.v) && !/Can.t tell/.test(h.v), h);
  // the hand that turned it off at nine happens to both: from there on nothing differs
  const diffs = await el(page, (b) => b._cmp.ones[0].diffs.filter((d) => d.t < b._cmp.ones[0].at + 864e5).length), sets = await el(page, (b) => b._cmp.ones[0].c.steps.filter((s) => s.op === 'set').map((s) => s.id + ' ' + s.state));
  check('0.39.0 ... what the automation did itself isn\'t played back at it; what a hand did is', sets.join() === LIGHT + ' off' && diffs === 2, { sets, diffs });
  const all = fake.history;
  fake.history = (from, to, ids) => ({ ...all(from, to, ids), [AWAY]: [{ s: 'off', a: {}, lu: day(20) }] });
  await fbq(page, '.cmpsrc [data-act="cmp-days"][data-v="3"]').click(); await over(page);
  const u = { v: (await say(page, '.cmpv'))[0], u: (await say(page, '.cmpunk'))[0] };
  check('0.39.0 recorded only from later on: can\'t tell, of what and until when', /Can.t tell/.test(u.v) && /Away/.test(u.u) && /20:00/.test(u.u), u);
  // recorded all along, but unavailable for an hour with the light on: the rule breaks for sure with the change, and whether
  // it did before isn't known. Both are said
  fake.history = (from, to, ids) => ({ ...all(from, to, ids), [AWAY]: [{ s: 'off', a: {}, lu: from / 1000 }, { s: 'on', a: {}, lu: day(5.2) }, { s: 'off', a: {}, lu: day(5.3) }, { s: 'unavailable', a: {}, lu: day(6) }, { s: 'off', a: {}, lu: day(7) }] });
  await el(page, (b, c) => { b._setChecks(b._data.ui.current, c); b._cmpChanged(); }, [checkOf('trip', 'Short trip', true, [RULE])]);
  await fbq(page, '.cmpsrc [data-act="cmp-days"][data-v="1"]').click(); await until(async () => /Can.t tell/.test((await say(page, '.cmpv')).join()) || null, 8000).catch(() => null); await over(page);
  const part = { v: (await say(page, '.cmpv'))[0], u: (await say(page, '.cmpunk'))[0], row: (await say(page, '.cmpr'))[0] };
  check('0.39.0 unavailable for an hour: from when until when, and what is known all the same is said', /with your change, Bed Light is on while Away is on, from .*05:12/.test(part.v) && /from .*06:00 to .*07:00/.test(part.u) && /As saved: not known With your change: broken from .*05:12/.test(part.row), part);
  fake.history = () => { throw new Error('no recorder'); };
  await fbq(page, '.cmpsrc [data-act="cmp-days"][data-v="7"]').click(); await over(page);
  check('0.39.0 history that can\'t be read is said, and Save still works', /couldn.t/.test((await say(page, '.cmpv'))[0]) && await fbq(page, '.drawer [data-act="tune-save"]').isEnabled(), await say(page, '.cmpv'));
});

test('0.39.0 Compare on history knows the button presses the recorder kept, and says what it couldn\'t read', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [], undefined, Object.assign(cfg('x'), { triggers: [{ trigger: 'event', event_type: 'remote_pressed', event_data: { button: 'a' } }], conditions: [{ condition: 'time', after: '06:00:00' }] }));
  fake.config.components = (fake.config.components || []).filter((x) => x !== 'history').concat('history');
  await fake.setState(AWAY, 'off', { friendly_name: 'Away', editable: true, x: 1 });
  await until(() => el(page, (b) => ((b._hass.config.components || []).includes('history') ? true : null)), 5000);
  const at = (h) => { const n = new Date(); return Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(n - 864e5)) + 'T00:00:00-05:00') / 1000 + h * 3600; };
  fake.history = (from) => ({ [LIGHT]: [{ s: 'off', a: {}, lu: from / 1000 }], [K]: [{ s: 'on', a: {}, lu: from / 1000 }] });
  fake.past = { events: [{ t: at(5.5), type: 'remote_pressed', data: { button: 'a' } }, { t: at(5.2), type: 'remote_pressed', data: { button: 'b' } }] };
  await time(page, '05:00'); await open(page); await over(page);
  const first = (await say(page, '.cmpfirst'))[0] || '', asked = fake.calls.map((c) => c.msg || c).filter((c) => c.type === 'functions_board/past_events').pop();
  check('0.39.0 a press that its condition stopped starts it once the change lets it: found on history, at its time', /05:30/.test(first) && /by Dawn light/.test(first), first);
  check('0.39.0 ... only the kinds its automations listen for are asked for', !!asked && asked.event_types.includes('remote_pressed') && asked.event_types.every((x) => /^(remote_pressed|timer\.finished)$/.test(x)), asked);
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  fake.pastOff = true;
  await time(page, '05:10'); await open(page); await over(page);
  const u = (await say(page, '.cmpunk'))[0] || '';
  check('0.39.0 ... an integration that can\'t read them: said, not passed over', /Dawn light can start from something that isn't a state/.test(u) && /Restart Home Assistant/.test(u), u);
  done();
});

test('0.39.0 Compare from the function\'s own Edit, and a step taken out: what changed is all there', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('quiet', 'Quiet morning', false)]);
  await el(page, (b, k) => { const t = b._tune.cur.items[0]; t.draft = JSON.parse(JSON.stringify(t.draft)); t.draft.actions = [{ action: 'light.turn_off', target: { entity_id: 'light.bed_light' } }]; b._tuneDraw(); return k; }, K);
  await time(page, '05:00'); await open(page); await over(page);
  const one = { v: (await say(page, '.cmpv'))[0], vals: await say(page, '.cmpvt'), more: await say(page, '.cmpmore li'), row: (await say(page, '.cmpr'))[0] };
  check('0.39.0 a step changed in Home Assistant\'s editor is in the list in words, beside the time', one.vals.join() === 'At: 05:30 → 05:00' && one.more.length > 0, one);
  check('0.39.0 ... and the light not coming on is newly broken: how it ends, as saved and with the change', /Newly broken/.test(one.v) && /ends off, not on/.test(one.v) && /With your change: ends off/.test(one.row), one);
  await fbq(page, '.drawer [data-act="cmp-back"]').first().click();
  await el(page, (b) => b._openFnTune());
  await until(() => el(page, (b) => (b._tune.cur && b._tune.cur.mode === 'fn') || null), 8000);
  await fbq(page, '.drawer [data-act="cmp-open"]').click(); await over(page);
  const fn = { v: (await say(page, '.cmpv'))[0], names: await say(page, '.cmpvn b') };
  check('0.39.0 the same from the function\'s Edit, where the draft is too', /Newly broken/.test(fn.v) && fn.names.includes('Dawn light'), fn);
});

test('0.39.0 Compare on a phone: everything fits, and Save is in sight', async ({ browser, fake }) => {
  const { page } = await ready(browser, fake, [checkOf('trip', 'Short trip', true, [{ k: 'state', id: LIGHT, state: 'on' }, RULE])], { viewport: { width: 390, height: 780 } });
  await time(page, '05:00'); await open(page); await over(page);
  const f = await el(page, (b) => { const d = b._$.drawer, r = d.getBoundingClientRect(), wide = [...d.querySelectorAll('.cmp *')].filter((x) => { const y = x.getBoundingClientRect(); return y.width && (y.right > r.right + 1 || y.left < r.left - 1) && !x.closest('.cmptr'); }).map((x) => x.className), s = d.querySelector('[data-act="tune-save"]').getBoundingClientRect(), v = d.querySelector('.cmpv').getBoundingClientRect(); return { wide, save: s.bottom <= innerHeight && s.right <= r.right, seen: v.top < d.querySelector('.cmpf').getBoundingClientRect().top, side: d.querySelector('.cmp').scrollWidth <= d.querySelector('.cmp').clientWidth }; });
  check('0.39.0 nothing is wider than the panel, the answer is in sight without scrolling, and so is Save', f.wide.length === 0 && f.save && f.seen && f.side, f);
});

test.afterAll(() => done());
