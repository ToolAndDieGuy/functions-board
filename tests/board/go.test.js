// Going somewhere and back (0.39.0b10, ui/go.js): what a line leads to is open and in sight, and the way back goes where it was
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, seen, toastSaid } = require('./common');
const { check, done } = suite('board-go');

const DOOR = 'cover.garage_door', TIMER = 'timer.garage_open';
// a saved check of the garage: the door is opened, and the timer is (or, wrongly, isn't) running then
const mk = (id, name, end) => ({ id, name, at: 1, items: [], answers: [], start: { [DOOR]: { state: 'closed', attributes: {} }, [TIMER]: { state: 'idle', attributes: { duration: '0:15:00' } } }, steps: [{ op: 'advance', ms: 60000 }, { op: 'set', id: DOOR, state: 'open' }], expect: [{ k: 'state', id: TIMER, state: end }] });
const seed = (page, lid, list) => el(page, async (b, [l, cs]) => { cs.forEach((c) => { c.start['sun.sun'] = b._hass.states['sun.sun']; }); await fbSeed(b, l, cs); await b._runChecks(l, null, true); }, [lid, list]);
const home = async (page) => { await el(page, (b) => { b._closeDrawer(); b._showPage({ page: 'home', parts: [] }); }); await until(() => el(page, (b) => (b._page && b._page.page === 'home' && b._$.page.querySelector('.hcard')) || null), 8000); };
const mode = (page, m) => until(() => el(page, (b, x) => (b._dw.state && b._dw.state.mode === x && !b._page ? true : null), m), 10000).catch(() => null);
// what has the focus: the row it is in, by its key
const focusIn = (page) => el(page, (b) => { const a = b.shadowRoot.activeElement, r = a && a.closest('.rsr,.hneed'); return r ? r.dataset.key || r.dataset.label : ''; });
const back = (page) => el(page, (b) => { const x = b._$.drawer.querySelector('[data-act="go-back"]'); return x ? x.getAttribute('aria-label') || x.textContent.trim() : ''; });

// nine checks, the one that fails the last: under the screen's end on a phone, where it was found by hand
test('0.39.0 Home leads to the check that failed: open and in sight on a phone, and back to its line, by the arrow and by the browser', async ({ browser }) => {
  const { page } = await imported(browser);
  await page.setViewportSize({ width: 412, height: 915 });
  await until(() => el(page, (b) => b._compact || null), 5000);
  const lid = await openFn(page, /garage/i);
  await seed(page, lid, [1, 2, 3, 4, 5, 6, 7, 8].map((n) => mk('ok' + n, `Opened, the timer runs ${n}`, 'active')).concat([mk('bad', 'Opened, and nothing happens', 'idle')]));
  await home(page);
  const line = `.page .hneed[data-label="${lid}"]`;
  const h0 = await el(page, (b, l) => { const n = b._$.page.querySelector(`.hneed[data-label="${l}"]`), r = [...b._$.page.querySelectorAll('.hcardw')].map((x) => x.getBoundingClientRect()), end = b._$.tools.hidden ? innerHeight : b._$.tools.getBoundingClientRect().top; const w = n && n.querySelector('span'), t = n && n.querySelector('small').getBoundingClientRect(), q = n && n.getBoundingClientRect(); return { says: n ? w.textContent : '', cut: n ? w.scrollWidth - w.clientWidth : -1, when: !!n && t.width > 0 && t.top < q.top + 4 && t.right <= q.right, h: n ? Math.round(q.height) : 0, red: !!n && n.classList.contains('t-red'), top: Math.round(r[0].top), whole: r.filter((x) => x.bottom <= Math.min(innerHeight, end || innerHeight)).length }; }, lid);
  check('0.39.0b10 on a phone the first function begins in the top half of the screen, with more than one whole in sight', h0.top < 430 && h0.whole >= 2, h0);
  check('0.39.0b10 ... and the line of the one that needs a look says what it is, in red: a check that failed', h0.says === '1 of 9 checks failed' && h0.red, h0);
  // (larger text on a narrow phone: the words stay whole, and what gives way is when it ran)
  await page.setViewportSize({ width: 360, height: 915 });
  const big = await el(page, (b, l) => { const n = b._$.page.querySelector(`.hneed[data-label="${l}"]`), w = n.querySelector('span'), at = (on) => { b.style.setProperty('--fb-t-md', on ? '18px' : ''); b.style.setProperty('--fb-t-sm', on ? '17px' : ''); const t = n.querySelector('small').getBoundingClientRect(), q = n.getBoundingClientRect(); return { cut: w.scrollWidth - w.clientWidth, when: t.top < q.top + 4, h: Math.round(q.height) }; }, r = at(true); at(false); return r; }, lid);
  await page.setViewportSize({ width: 412, height: 915 });
  check('0.39.0b10 ... whole, with when it ran at the end of the line; with larger text on a narrow phone still whole, and that gives way', h0.cut <= 0 && h0.when && big.cut <= 0 && !big.when && big.h === h0.h, { h0, big });
  for (const how of ['the arrow', 'the browser’s Back']) {
    await fbq(page, line).click();
    await mode(page, 'checks');
    await until(async () => ((await focusIn(page)) === 'ck-bad' ? true : null), 8000).catch(() => null);
    const at = { row: await seen(page, '.drawer .ckr[data-key="ck-bad"] .rst'), replay: await seen(page, '.drawer .ckr[data-key="ck-bad"] [data-act="chk-replay"]'), focus: await focusIn(page), others: await el(page, (b) => b._$.drawer.querySelectorAll('.ckr.open').length), back: await back(page) };
    check(`0.39.0b10 pressed (${how}): that check, open, in sight with its Replay, the focus on it, and the way back named`, at.row === '' && at.replay === '' && at.focus === 'ck-bad' && at.others === 1 && at.back === 'Back to Home', at);
    if (how === 'the arrow') await fbq(page, '.drawer [data-act="go-back"]').click(); else await page.goBack();
    await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 8000);
    await until(async () => ((await focusIn(page)) === lid ? true : null), 5000).catch(() => null);
    const z = { line: await seen(page, line), focus: await focusIn(page), drawer: await el(page, (b) => !!b._dw.state) };
    check(`0.39.0b10 ... and by ${how}: Home again, on that line`, z.line === '' && z.focus === lid && !z.drawer, z);
  }
  // the card itself goes to the function, and a phone's row has the other ways in behind its ⋮
  await fbq(page, `.page .hmore[data-label="${lid}"]`).click();
  const menu = await el(page, (b) => [...b._$.board.querySelectorAll('.menu [data-act="go"]')].map((x) => x.dataset.panel).join());
  check('0.39.0b10 a phone’s row has Edit, Checks and History behind its ⋮', menu === 'edit,checks,history', menu);
  if (/history/.test(menu)) await fbq(page, '.menu [data-act="go"][data-panel="history"]').click(); else await el(page, (b, l) => { b._closeMenu(); return b._go({ fn: l, panel: 'history' }); }, lid);
  await mode(page, 'debug');
  const hs = await el(page, (b, l) => ({ mode: b._dw.state && b._dw.state.mode, fn: b._data.ui.current === l }), lid), hb = await back(page);
  check('0.39.0b10 ... and it opens the function on it, with the way back to Home', hs.mode === 'debug' && hs.fn && hb === 'Back to Home', { hs, hb });
  // (with the way back in it too, the panel's name was cut to four letters; looked at once it has begun to follow)
  await until(() => el(page, (b) => { const r = b._$.drawer.querySelector('.rec'); return (r && r.classList.contains('on')) || null; }), 8000).catch(() => null);
  const nm = await el(page, (b) => { const t = b._$.drawer.querySelector('.dtitle'), r = b._$.drawer.querySelector('.rec'); return { cut: t.scrollWidth - t.clientWidth, on: r.classList.contains('on'), said: r.textContent.trim(), room: r.offsetWidth, pause: b._$.drawer.querySelectorAll('.dpause button').length }; });
  check('0.39.0b10 ... with its name whole beside the way back; that it follows live is still read out', nm.cut <= 1 && nm.on && nm.said === 'Following live' && nm.room <= 1 && nm.pause === 1, nm);
  await el(page, (b) => b._closeDrawer());
  await el(page, (b) => b._openDebug());
  await mode(page, 'debug');
  check('0.39.0b10 closed, and opened by hand after that: no way back, the note was of the one from Home', (await back(page)) === '', await back(page));
  check('0.39.0b10 Home to a check and back: no errors', page.logs.length === 0, page.logs);
  done();
});

test('0.39.0 A replay goes back to the row it was opened from, in Problems and in Checks; opened by hand there is no way back', async ({ browser }) => {
  const { page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await seed(page, lid, [mk('ok', 'Opened, the timer runs', 'active'), mk('bad', 'Opened, and nothing happens', 'idle')]);
  const played = () => until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy && b._sbx.rec.steps.length === 2) || null), 15000);
  await el(page, (b) => b._openProblems());
  await until(() => el(page, (b) => b._$.drawer.querySelector('.prow [data-act="chk-replay"]') || null), 8000);
  await fbq(page, '.drawer .prow [data-act="chk-replay"]').click();
  await played();
  const w1 = await back(page);
  if (w1) { await fbq(page, '.drawer [data-act="go-back"]').click(); await mode(page, 'problems'); }
  await until(async () => (/bad/.test(await focusIn(page)) ? true : null), 5000).catch(() => null);
  const p = { row: await seen(page, '.drawer .prow'), focus: await focusIn(page), on: await el(page, (b) => b._sbxOn()) };
  check('0.39.0b10 a check replayed from Problems: the way back says Problems, and is that row', w1 === 'Back to Problems' && p.row === '' && /check:bad/.test(p.focus) && !p.on, { w1, p });
  await el(page, (b) => b._openChecks());
  await fbq(page, '.drawer .ckr[data-key="ck-bad"] [data-act="chk-replay"]').click();
  await played();
  const w2 = await back(page);
  if (w2) { await fbq(page, '.drawer [data-act="go-back"]').click(); await mode(page, 'checks'); } else await el(page, (b) => b._openChecks());
  await until(async () => ((await focusIn(page)) === 'ck-bad' ? true : null), 5000).catch(() => null);
  check('0.39.0b10 ... from Checks: back to that check, open', w2 === 'Back to the check' && (await focusIn(page)) === 'ck-bad' && (await el(page, (b) => b._$.drawer.querySelector('.ckr[data-key="ck-bad"]').classList.contains('open'))), { w2, focus: await focusIn(page) });
  // left another way, and the sandbox opened by hand after that: there is nothing to go back to
  await fbq(page, '.drawer .ckr[data-key="ck-bad"] [data-act="chk-replay"]').click();
  await played();
  await el(page, (b) => b._lensGo('now'));
  await el(page, (b) => b._lensGo('sandbox'));
  await fbq(page, '.modal [data-act="sbx-start"]').click({ timeout: 3000 }).catch(() => {});
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx && !b._sbx.busy) || null), 15000);
  check('0.39.0b10 the sandbox opened by hand after that has no way back: the note was of the replay', (await back(page)) === '', await back(page));
  // what it goes back to is gone meanwhile: there, and said
  await el(page, (b) => b._openChecks());
  await fbq(page, '.drawer .ckr[data-key="ck-bad"] [data-act="chk-replay"]').click();
  await played();
  await seed(page, lid, [mk('ok', 'Opened, the timer runs', 'active')]);
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await mode(page, 'checks');
  check('0.39.0b10 a check deleted while it was replayed: back to the function’s checks, and it says that one isn’t there any more', !!(await toastSaid(page, /What you came from isn.t listed any more/, 9000)) && (await el(page, (b) => b._dw.state && b._dw.state.mode)) === 'checks', await el(page, (b) => b._$.toast.textContent));
  // something meant that is still being read is looked for a while, but not once the person does something else
  const t = await el(page, async (b, l) => { const t0 = performance.now(), p2 = b._go({ fn: l, panel: 'checks', item: 'not-yet' }); setTimeout(() => b._$.board.dispatchEvent(new WheelEvent('wheel', { bubbles: true })), 400); const r = await p2; return { r, ms: performance.now() - t0, want: b._goWant }; }, lid);
  check('0.39.0b10 looking for what was meant ends as the person scrolls: nothing jumps under them later', t.r === true && t.ms < 2500 && t.want === null, t);
  check('0.39.0b10 replays and back: no errors', page.logs.length === 0, page.logs);
  done();
});

// a long day: the run asked about is far down the list, and was looked for again by hand after Why?
test('0.39.0 Why? goes back to the run it was asked of, in sight in a long History', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  const now = Date.now(), iso = (x) => new Date(x).toISOString(), id = await el(page, (b) => b._hass.states['automation.garage_left_open'].attributes.id);
  await fake.setState(DOOR, 'open', { friendly_name: 'Garage Door' });
  fake.traces = Array.from({ length: 40 }, (x, i) => ({ domain: 'automation', item_id: id, run_id: 'long' + i, state: 'stopped', script_execution: 'finished', timestamp: { start: iso(now - (i + 1) * 9e5), finish: iso(now - (i + 1) * 9e5 + 1000) }, trigger: 'state of ' + DOOR }));
  fake.logbook = [{ entity_id: DOOR, state: 'open', when: (now - 32 * 9e5) / 1000, name: 'Garage Door' }];
  await el(page, (b) => { b._store.changed('runs'); b._openDebug(); });
  const row = '.drawer .dtl .dbrow[data-id="run:long30"]';
  await until(() => el(page, (b) => (b._dbg && b._dbg.byId.has('run:long30') && !b._dbg.filling) || null), 15000);
  await fbq(page, row).click();
  await fbq(page, '.drawer .dstep [data-act="dbg-why"]').click();
  await mode(page, 'cause');
  const w = await back(page);
  // its own trace opened from there, and back: a step at a time, each saying where to
  await until(() => el(page, (b) => b._cz && b._cz.chain && !b._cz.busy), 10000);
  await el(page, (b) => b._causeTrace('automation.garage_left_open', 'long30'));
  await mode(page, 'frame');
  const tr = { word: await back(page), lens: await el(page, (b) => b._lensOf()) };
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await mode(page, 'cause');
  const w2 = { word: await back(page), key: await el(page, (b) => b._cz && b._cz.key) };
  check('0.39.0b10 a trace opened from Why?: back to Why?, still History’s, and from there back to the run', tr.word === 'Back to Why?' && tr.lens === 'history' && w2.word === 'Back to the run' && w2.key === 'automation.garage_left_open', { tr, w2 });
  await fbq(page, '.drawer [data-act="go-back"]').click();
  await mode(page, 'debug');
  await until(async () => ((await seen(page, row)) === '' ? true : null), 8000).catch(() => null);
  const z = { row: await seen(page, row), picked: await el(page, (b) => [...b._$.drawer.querySelectorAll('.dtl .dbrow.on')].map((x) => x.dataset.id).join()) };
  check('0.39.0b10 back from Why? to the run: it is the one picked, and in sight', w === 'Back to the run' && z.row === '' && z.picked === 'run:long30', { w, z });
  check('0.39.0b10 Why? and back: no errors', page.logs.length === 0, page.logs);
  done();
});
