// History and Why?
const { test } = require('./fixtures');
const { fbq, board, barAct, barItem, until, suite, openFn } = require('./helpers');
const { imported, el, rows, said } = require('./common');
const { check, done } = suite('board-history');

test('0.26.0 Why? on a box: its changes, and what caused one, back to a person, with the run\'s trace', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const now = Date.now() / 1000, owner = fake.owner().id;
  const byRun = (key, name, source) => ({ context_event_type: 'automation_triggered', context_entity_id: key, context_name: name, context_source: source, context_domain: 'automation' });
  const byYou = { context_event_type: 'call_service', context_user_id: owner, context_domain: 'cover', context_service: 'open_cover' };
  fake.logbook = [
    { entity_id: 'timer.garage_open', state: 'idle', when: now - 3600 },
    { entity_id: 'cover.garage_door', state: 'open', when: now - 120, ...byYou },
    { entity_id: 'automation.garage_start_open_timer', name: 'Garage: start open timer', domain: 'automation', item_id: '2001', run_id: 'gr1', source: 'state of cover.garage_door', message: 'triggered by state of cover.garage_door', context_id: 'C1', when: now - 119.99, ...byYou },
    { entity_id: 'timer.garage_open', state: 'active', when: now - 119.98, ...byRun('automation.garage_start_open_timer', 'Garage: start open timer', 'state of cover.garage_door') },
  ];
  fake.traceDetails = { gr1: { trace: { 'trigger/0': [{ changed_variables: { trigger: { platform: 'state', entity_id: 'cover.garage_door', to_state: { state: 'open' } } } }] } } };
  await fake.setState('timer.garage_open', 'active');
  await el(page, (b) => b._select('timer.garage_open'));
  check('0.26.0 Why? is in a box\'s More', (await barItem(page, 'cause')).count === 1);
  await barAct(page, 'cause');
  await until(() => el(page, (b) => (b._cz && b._cz.chain) || null), 8000);
  const text = () => el(page, (b) => b._$.drawer.textContent.replace(/\s+/g, ' '));
  const t1 = await text();
  check('0.26.0 Why? from More opens in the drawer, titled with what it is now', await el(page, (b) => b._dw.state.mode === 'cause') && /Why Garage open timer is active/i.test(t1), t1);
  check('0.26.0 ... its changes in the last 24 hours, newest first, the newest picked', await el(page, (b) => b._cz.list.length === 2 && b._cz.at === 0 && b._cz.list[0].state === 'active'), null);
  check('0.26.0 ... what caused it, newest first: the timer, the run, the door, the person', /Garage open timer changed to active/.test(t1) && /Garage: start open timer ran/.test(t1) && /started by Garage Door changing to open/.test(t1) && /Garage Door changed to open/.test(t1) && /You did it, with cover\.open_cover/.test(t1), t1);
  check('0.26.0 ... in that order', await el(page, (b) => b._cz.chain.map((x) => x.kind).join() === 'state,run,state,user'), await el(page, (b) => b._cz.chain.map((x) => x.kind).join()));
  // the chain on the board
  await fbq(page, '.drawer [data-act="cause-light"]').click();
  check('0.26.0 Light it up: the door, the run and the timer lit on the board', await until(() => el(page, (b) => (b._lit && ['cover.garage_door', 'automation.garage_start_open_timer', 'timer.garage_open'].every((k) => b._lit.keys.has(k))) || null), 5000).catch(() => false));
  // the older change: its device did it
  await fbq(page, '.drawer [data-act="cause-pick"][data-i="1"]').click();
  await until(() => el(page, (b) => (b._cz.at === 1 && b._cz.chain) || null), 5000);
  check('0.37.0 picking another change takes what the last chain lit off the board', await el(page, (b) => !b._lit && b._$.litbar.hidden));
  check('0.26.0 picking an older change explains that one: its own device or integration', /Reported by Garage open timer itself\. Who or what changed it isn.t recorded\./.test(await text()), await text());
  await fbq(page, '.drawer [data-act="cause-pick"][data-i="0"]').click();
  await until(() => el(page, (b) => (b._cz.at === 0 && b._cz.chain) || null), 5000);
  // (0.37.0) the chain is a timeline: it opens on the change asked about, the last of its steps in time
  const stepAt = () => el(page, (b) => ({ step: b._cz.step, pos: b._$.drawer.querySelector('.tlbar .tlpos').textContent.replace(/\s+/g, ' ').trim(), on: [...b._$.drawer.querySelectorAll('.czchain .dbrow.on')].map((x) => x.dataset.i).join(),
    off: [...b._$.drawer.querySelectorAll('.tlbar button:disabled')].map((x) => x.dataset.act).join(), acts: [...b._$.drawer.querySelectorAll('.czchain .czacts [data-act]')].map((x) => x.dataset.act).join(),
    lit: b._lit ? [...b._lit.keys].sort().join() : '', now: b._lit ? b._lit.now : '', focus: (b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act) || '' }));
  const s0 = await stepAt();
  check('0.37.0 Why? is a timeline: its steps are the timeline\'s rows, the change asked about picked, step 4 of 4', await el(page, (b) => b._$.drawer.querySelectorAll('.czchain .dbrow[data-act="cause-step"]').length === 4 && [...b._$.drawer.querySelectorAll('.czchain .dbrow')].map((x) => x.className.match(/k-(\w+)/)[1]).join() === 'state,run,state,user')
    && s0.step === 0 && s0.on === '0' && /^Step 4 of 4/.test(s0.pos), s0);
  check('0.37.0 ... at the newest step there is no stepping forward, and picking it lit nothing by itself', s0.off === 'tl-fwd,tl-last' && s0.lit === '', s0);
  check('0.37.0 ... a step has no time when the logbook gave it none (the person), and the rest have theirs', await el(page, (b) => [...b._$.drawer.querySelectorAll('.czchain .dbrow .rt')].map((x) => (x.textContent.trim() ? 't' : '-')).join('') === 'ttt-'));
  // a step back: the run that changed it; the board shows that moment
  await fbq(page, '.drawer .tlbar [data-act="tl-back"]').click();
  const s1 = await stepAt();
  check('0.37.0 Step back goes to what caused it: the run, step 3 of 4, what it can open under it', s1.step === 1 && s1.on === '1' && /^Step 3 of 4/.test(s1.pos) && s1.acts === 'cause-trace,go' && s1.off === '', s1);
  check('0.37.0 ... the board lights what led to that step, the step itself as now, and nothing after it', s1.lit === 'automation.garage_start_open_timer,cover.garage_door' && s1.now === 'automation.garage_start_open_timer', s1);
  check('0.37.0 ... said with its number for a screen reader', await el(page, (b) => /Step 3 of 4: Garage: start open timer ran/.test(b._$.drawer.querySelector('.tlbar .tlpos').textContent)));
  await fbq(page, '.drawer .tlbar [data-act="tl-first"]').click();
  const s2 = await stepAt();
  check('0.37.0 First step is where it began: the person, step 1 of 4; nothing of it is a box, so nothing stays lit', s2.step === 3 && /^Step 1 of 4/.test(s2.pos) && s2.off === 'tl-first,tl-back' && s2.lit === '', s2);
  check('0.37.0 ... the focus stays on the bar, on the button that leads away from that end', s2.focus === 'tl-fwd', s2);
  await fbq(page, '.drawer .tlbar [data-act="tl-fwd"]').click();
  const s3 = await stepAt();
  check('0.37.0 Step forward from there: the door\'s change, lit alone as now', s3.step === 2 && s3.lit === 'cover.garage_door' && s3.now === 'cover.garage_door' && s3.focus === 'tl-fwd', s3);
  await fbq(page, '.drawer .tlbar [data-act="tl-last"]').click();
  const s4 = await stepAt();
  check('0.37.0 Last step: the change asked about, everything that led to it lit', s4.step === 0 && s4.lit === 'automation.garage_start_open_timer,cover.garage_door,timer.garage_open' && s4.now === 'timer.garage_open' && s4.focus === 'tl-back', s4);
  // a row picked by hand is the same step
  await fbq(page, '.drawer .czchain [data-act="cause-step"][data-i="1"]').click();
  const s5 = await stepAt();
  check('0.37.0 a step picked in the list is the same as stepping to it', s5.step === 1 && /^Step 3 of 4/.test(s5.pos) && s5.now === 'automation.garage_start_open_timer', s5);
  // in the list view, the rows that led to the moment are marked and the rest fade
  await el(page, (b) => b._olSet('list'));
  const marks = await el(page, (b) => { const of = (c) => [...b._$.outline.querySelectorAll('.olrow.' + c)].map((x) => x.dataset.key).sort().join(); return { lit: of('lit'), now: of('now'), unlit: b._$.outline.querySelectorAll('.olrow.unlit').length, all: b._$.outline.querySelectorAll('.olrow').length, cur: [...b._$.outline.querySelectorAll('.olrow[aria-current="step"]')].map((x) => x.dataset.key).join() }; });
  check('0.37.0 in the list, the rows that led to the moment are marked, the step itself as now, and the rest fade', marks.lit === 'automation.garage_start_open_timer,cover.garage_door' && marks.now === 'automation.garage_start_open_timer' && marks.cur === marks.now && marks.unlit === marks.all - 2 && marks.all > 3, marks);
  await fbq(page, '.litbar [data-act="lit-clear"]').click();
  check('0.37.0 ... and cleared, no row is marked or faded', await el(page, (b) => !b._lit && b._$.outline.querySelectorAll('.olrow.lit, .olrow.unlit, .olrow.now, .olrow[aria-current]').length === 0));
  await el(page, (b) => b._olSet('board'));
  // the run's trace, at that run
  await fbq(page, '.drawer [data-act="cause-trace"]').click();
  const url = await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'frame' && b._dw.state.url) || null), 5000);
  check('0.26.0 a run\'s trace opens at that very run', /\/config\/automation\/trace\/2001\?run_id=gr1$/.test(String(url)), url);
  // (0.39.0b10) and back from it: the same change, with the step whose trace it was picked
  await fbq(page, '.drawer .dhead [data-act="go-back"]').click();
  const s6 = await until(async () => { const v = await el(page, (b) => (b._cz && b._cz.chain && !b._cz.busy && b._dw.is('cause') ? b._cz.step : null)); return v === 1 ? stepAt() : null; }, 6000).catch(() => null);
  check('0.39.0b10 ... and back from the trace the step it was of is the one picked', !!s6 && s6.step === 1 && s6.on === '1', s6 || await el(page, (b) => ({ step: b._cz && b._cz.step, mode: b._dw.state && b._dw.state.mode })));
  await fbq(page, '.drawer .czchain [data-act="cause-step"][data-i="1"]').click();
  await fbq(page, '.drawer [data-act="cause-trace"]').click();
  await until(() => el(page, (b) => (b._dw.is('frame') || null)), 5000);
  // an automation's box: what started its run
  await el(page, (b) => b._select('automation.garage_start_open_timer'));
  await el(page, (b) => b._inspShow());
  const gave = await until(() => el(page, (b) => (b._inspBox() ? true : null)), 5000);
  check('0.39.0b10 a box picked while a trace is open, one opened from Why? too: its panel takes the trace\'s place', !!gave);
  if (!gave) await el(page, (b) => b._closeDrawer());
  await barAct(page, 'cause');
  await until(() => el(page, (b) => (b._cz && b._cz.logic && b._cz.chain) || null), 8000);
  check('0.26.0 What started it? on an automation: its runs, and the chain from its run', /What started Garage: start open timer/.test(await text()) && await el(page, (b) => b._cz.chain.map((x) => x.kind).join() === 'run,state,user'), await text());
  // its trace gone: still named, said not kept
  fake.traceDetails = {};
  await el(page, (b) => b._causePick(0));
  await until(() => el(page, (b) => (b._cz.chain && !b._cz.busy) || null), 5000);
  check('0.26.0 ... a trace no longer kept: the run is still there, said so, from its source', /its trace isn't kept any more/.test(await text()) && await el(page, (b) => b._cz.chain[1] && b._cz.chain[1].key === 'cover.garage_door'), await text());
  // (0.37.0) on a phone the drawer covers the board: what is lit waits under it, and is there when it closes
  await el(page, (b) => b._openCause('timer.garage_open'));
  await until(() => el(page, (b) => (b._cz && !b._cz.logic && b._cz.chain && !b._cz.busy) || null), 8000);
  await fbq(page, '.drawer .tlbar [data-act="tl-back"]').click();
  await page.setViewportSize({ width: 412, height: 860 });
  await until(() => el(page, (b) => b._compact && b._$.litbar.classList.contains('covered')), 5000);
  const ph = await el(page, (b) => ({ lit: !!b._lit, hidden: b._$.litbar.hidden, shown: b._$.litbar.offsetHeight > 0, steps: b._$.drawer.querySelectorAll('.czchain .dbrow').length }));
  check('0.37.0 on a phone, where the drawer leaves no board, the bar of what is lit waits under the drawer', ph.lit && !ph.hidden && !ph.shown && ph.steps === 4, ph);
  await el(page, (b) => b._closeDrawer());
  const pc = await until(() => el(page, (b) => (b._$.litbar.offsetHeight > 0 ? { h: b._$.litbar.offsetHeight, list: b._olOn(), pad: parseFloat(b._$.outline.style.paddingBottom) || 0, lit: b._$.outline.querySelectorAll('.olrow.lit').length } : null)), 5000).catch(() => null);
  check('0.37.0 ... the drawer closed, it is there over the list, which leaves room for it under its last row', !!pc && pc.list && pc.pad >= pc.h && pc.lit === 2, pc);
  await el(page, (b) => b._clearLit());
  check('0.37.0 ... and cleared, the list takes the room back', await el(page, (b) => b._$.outline.style.paddingBottom === ''));
  check('0.26.0 Why?: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.39.0b8 History has no choice of how far back it goes: it reads the last 15 minutes, then backwards by itself', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  // (what an older board kept of the choice says nothing now)
  await el(page, (b) => { b._data.ui.dbgBack = 1440; });
  const auto = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  fake.logbook = [{ when: Date.now() / 1000 - 90, entity_id: auto, state: 'on' }, { when: Date.now() / 1000 - 60, entity_id: 'cover.garage_door', state: 'open' }];
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dbg && b._dbg.rec && !b._dbg.filling) || null), 10000).catch(() => null);
  const backAsked = () => { const xs = [...fake.subs.values()].filter((v) => v.msg.type === 'logbook/event_stream'); const x = xs[xs.length - 1]; return x ? Math.round((Date.now() - Date.parse(x.msg.start_time)) / 60000) : null; };
  const r = await el(page, (b) => ({ range: b._$.drawer.querySelectorAll('.dback, [data-act="dbg-back"]').length, older: b._$.drawer.querySelectorAll('.dbold').length }));
  check('0.39.0b8 the logbook is followed from 15 minutes back, with nothing to pick and no line across the list', r.range === 0 && r.older === 0 && Math.abs(backAsked() - 15) <= 1, { r, back: backAsked() });
  const by = await until(() => el(page, (b, k) => { const says = (key) => { const e = b._dbg.entries.find((x) => x.kind === 'state' && x.key === key), x = e && b._$.drawer.querySelector(`.dtl [data-id="${e.id}"]`); return x && x.textContent.replace(/\s+/g, ' '); }; const r = [says(k), says('cover.garage_door')]; return r[0] && r[1] ? r : null; }, auto), 6000).catch(() => null) || [];
  check('0.39.0b10 with nobody named, an automation was changed by Home Assistant, which has no device; a door by its device or integration', /by Home Assistant/.test(by[0]) && !/device/.test(by[0]) && /by its device or integration/.test(by[1]), by);
  check('0.39.0b8 History\'s reach: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.0 History: the lenses, one list newest first, its Runs with the earlier stored runs, narrowed to a piece, paused, and stepped back along what led to a row', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const ids = await el(page, (b) => Object.fromEntries(['automation.garage_left_open', 'automation.garage_start_open_timer', 'automation.garage_closed_stop_timer'].map((k) => [k, b._hass.states[k].attributes.id])));
  const at = (min) => new Date(Date.now() - min * 60000).toISOString();
  const run = (eid, min, o) => Object.assign({ domain: 'automation', item_id: ids[eid], run_id: 'r' + min, state: 'stopped', script_execution: 'finished', timestamp: { start: at(min), finish: at(min) }, trigger: 'state of cover.garage_door' }, o);
  fake.traces = [run('automation.garage_start_open_timer', 50, {}), run('automation.garage_left_open', 40, { script_execution: 'error', error: 'Door not reachable' }), run('automation.garage_left_open', 30, { script_execution: 'failed_conditions' }),
    run('automation.garage_closed_stop_timer', 20, { script_execution: 'timeout' }), run('automation.garage_start_open_timer', 10, { state: 'running', script_execution: null })];
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  // the lenses
  const lens = () => el(page, (b) => ({ words: [...b._$.tools.querySelectorAll('.lens:not([hidden])')].map((x) => x.textContent.trim()).join(), on: [...b._$.tools.querySelectorAll('.lens[aria-pressed="true"]')].map((x) => x.dataset.v).join(), old: b._$.tools.querySelectorAll('[data-act="runs"],[data-act="debug"],[data-act="sandbox"],[data-act="versions"]').length, tune: b._$.tools.querySelectorAll('[data-act="fn-tune"]').length, mode: b._dw.state ? b._dw.state.mode : null }));
  const l0 = await lens();
  check('0.37.0 the toolbar has the lenses Now, History, Sandbox and Versions where Runs, Debug, Sandbox and Versions were; Tune stays a button; Now is the one showing', l0.words === 'Now,History,Sandbox,Versions' && l0.on === 'now' && l0.old === 0 && l0.tune === 1 && l0.mode === null, l0);
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'debug' && b._dbg && b._dbg.byId.has('run:r50')) || null), 10000);
  const l1 = await lens();
  const head = await el(page, (b) => ({ title: b._$.drawer.querySelector('.dtitle').textContent, live: b._$.drawer.querySelector('.rec .rect').textContent, on: b._$.drawer.querySelector('.rec').classList.contains('on'), pause: b._$.drawer.querySelector('.dpause button').getAttribute('aria-label') }));
  check('0.37.0 History opens in the drawer and is the lens showing', l1.on === 'history' && l1.mode === 'debug' && /^History · Garage/.test(head.title), { l1, head });
  check('0.37.0 ... following live, with a Pause', head.live === 'Following live' && head.on && /^Pause/.test(head.pause), head);
  // one list, newest first, as far back as it takes (0.39.0b7), with no line across it (0.39.0b8)
  const list = () => el(page, (b) => [...b._$.drawer.querySelectorAll('.dtl .dbrow')].map((x) => ({ id: x.dataset.id || 'note', cls: x.className, key: x.dataset.key, t: x.querySelector('.rt').textContent, main: (x.querySelector('.dm b') || x.querySelector('.dm')).textContent, sub: (x.querySelector('.dm span') || {}).textContent || '' })));
  const tabN = () => el(page, (b) => Object.fromEntries([...b._$.drawer.querySelectorAll('.dflt [role="tab"]')].map((x) => [x.dataset.v, +x.querySelector('.fbn').textContent])));
  await until(() => el(page, (b) => (b._$.drawer.querySelectorAll('.dtl .dbrow[data-id^="run:"]').length === 5 && !b._dbg.filling) || null), 10000).catch(() => null);
  const all = await list(), n0 = await tabN();
  check('0.37.0 All shows the latest, (0.39.0b7) as far back as it takes', all.filter((r) => /^run:/.test(r.id)).map((r) => r.id).join() === 'run:r10,run:r20,run:r30,run:r40,run:r50' && n0.all === 5 && n0.run === 5, { all: all.map((r) => r.id), n0 });
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="run"]').click();
  const runs = await list();
  check('0.37.0 Runs lists every stored run Home Assistant still keeps, newest first', runs.map((r) => r.id).join() === 'run:r10,run:r20,run:r30,run:r40,run:r50', runs.map((r) => r.id + ' ' + r.main));
  const R = Object.fromEntries(runs.map((r) => [r.id, r]));
  check('0.37.0 a row says what ran and how it ended, then what started it', R['run:r50'].main === 'Garage: start open timer · finished' && /Garage: left open · error: Door not reachable/.test(R['run:r40'].main) && /conditions not met/i.test(R['run:r30'].main + R['run:r30'].sub) && /timed out/.test(R['run:r20'].main) && /running/.test(R['run:r10'].main)
    && /state of cover\.garage_door/.test(R['run:r50'].sub) && runs.every((r) => /\bk-run\b/.test(r.cls) && r.t), runs.map((r) => [r.main, r.sub]));
  check('0.37.0 its tone is how it ended: still going, timed out, an error, finished', /\bblue\b/.test(R['run:r10'].cls) && /\bamber\b/.test(R['run:r20'].cls) && /\bred\b/.test(R['run:r40'].cls) && !/\b(red|blue|amber|muted)\b/.test(R['run:r50'].cls), runs.map((r) => r.cls));
  await fbq(page, '.drawer .dtl .dbrow[data-id="run:r50"]').click();
  const lit = await until(() => el(page, (b) => (b._lit && !b._$.litbar.hidden ? { keys: [...b._lit.keys], on: [...b._$.drawer.querySelectorAll('.dtl .dbrow.on')].map((x) => x.dataset.id), step: ((b._$.drawer.querySelector('.dstep .tlpos') || {}).textContent || '').trim(), why: b._$.drawer.querySelectorAll('.dstep [data-act="dbg-why"]').length } : null)), 10000).catch(() => null);
  check('0.37.0 a click on a run lights it on the board and marks its row; Why? comes with it, and (0.39.0b8) no step buttons, as it is one step', !!lit && lit.keys.includes('automation.garage_start_open_timer') && lit.on.join() === 'run:r50' && lit.step === '' && lit.why === 1, lit);
  // a box's Runs: History narrowed to that piece
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="all"]').click();
  // (phase 4: a lens that's on keeps the panel, so the box's own History is asked from the board as it is)
  await el(page, (b) => { b._closeDrawer(); b._select('automation.garage_left_open'); });
  await barAct(page, 'runs-item');
  await until(() => el(page, (b) => (b._dbg && b._dbg.only === 'automation.garage_left_open' && !b._$.drawer.querySelector('.donly').hidden && b._$.drawer.querySelectorAll('.dbrow, .run').length > 0) || null), 10000).catch(() => null);
  const one = await list(), only = await el(page, (b) => ({ text: b._$.drawer.querySelector('.donly').textContent, hidden: b._$.drawer.querySelector('.donly').hidden, tab: b._dbgFlt }));
  check('0.37.0 a box\'s Runs is History narrowed to that piece, on its runs', one.filter((r) => /^run:/.test(r.id)).map((r) => r.id).join() === 'run:r30,run:r40' && one.filter((r) => r.key).every((r) => r.key === 'automation.garage_left_open') && !only.hidden && /Only Garage: left open/.test(only.text) && only.tab === 'run', { one: one.map((r) => r.id), only });
  // another box selected while a box's History shows: History moves to it in place (it isn't closed and opened again)
  const notes0 = (await list()).filter((r) => r.id === 'note').length;
  await el(page, (b) => { b._select('automation.garage_start_open_timer'); b._inspShow(); });
  await until(() => el(page, (b) => (b._dbg && b._dbg.only === 'automation.garage_start_open_timer') || null), 8000);
  const moved = await list();
  check('0.37.0 ... another box selected, its History takes the place of the first in the same list, still following', moved.filter((r) => r.id === 'note').length === notes0 && moved.filter((r) => /^run:/.test(r.id)).map((r) => r.id).join() === 'run:r10,run:r50' && await el(page, (b) => b._dbg.rec), moved.map((r) => r.id));
  await fbq(page, '.drawer .donly [data-act="dbg-all"]').click();
  const back = await list();
  check('0.37.0 ... Show the whole function is everything again', back.filter((r) => /^run:/.test(r.id)).length === 5 && await el(page, (b) => b._$.drawer.querySelector('.donly').hidden && !b._dbg.only), back.map((r) => r.id));
  // rows of every kind, newest first
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="all"]').click();
  const dbg = await el(page, (b, id) => {
    const t = Date.now(), rn = (x) => ({ domain: 'automation', item_id: id, run_id: x });
    b._dbgAdd({ id: 'st:fb37', kind: 'state', t: t - 5000, key: 'cover.garage_door', state: 'open', by: { kind: 'user', text: 'Someone' } });
    b._dbgAdd({ id: 'run:fb37a', kind: 'run', t: t - 4000, key: 'automation.garage_start_open_timer', src: 'state of cover.garage_door', state: 'stopped', exec: 'finished', run: rn('fb37a') });
    b._dbgAdd({ id: 'run:fb37b', kind: 'run', t: t - 3000, key: 'automation.garage_left_open', state: 'stopped', exec: 'error', err: 'Door not reachable', run: rn('fb37b') });
    b._dbgAdd({ id: 'run:fb37c', kind: 'run', t: t - 2500, key: 'automation.garage_left_open', nt: true, run: rn('fb37c') });
    b._dbgAdd({ id: 'log:fb37', kind: 'log', t: t - 2000, key: 'cover.garage_door', text: 'Garage Door was opened' });
    b._dbgAdd({ id: 'call:fb37', kind: 'call', t: t - 1000, svc: 'cover.close_cover', ents: ['cover.garage_door'] });
    b._renderDbg();
    const rows = [...b._$.drawer.querySelectorAll('.dtl .dbrow')], of = (i) => { const x = rows.find((r) => r.dataset.id === i); return x ? { tag: x.tagName, cls: x.className, act: x.dataset.act, key: x.dataset.key, icon: x.querySelector('ha-icon').getAttribute('icon'), main: x.querySelector('.dm b').textContent, sub: (x.querySelector('.dm span') || {}).textContent || '', t: x.querySelector('.rt').textContent } : null; };
    return { st: of('st:fb37'), ok: of('run:fb37a'), err: of('run:fb37b'), nt: of('run:fb37c'), log: of('log:fb37'), call: of('call:fb37'), order: rows.map((r) => r.dataset.id).filter((x) => /fb37|r10/.test(x || '')).join() };
  }, ids['automation.garage_start_open_timer']);
  check('0.37.0 History\'s rows are the timeline\'s: a change, a run, a logbook line (a change, still marked as the logbook\'s) and a call, each picked by its own id',
    dbg.st && /\bk-state\b/.test(dbg.st.cls) && dbg.st.act === 'dbg-pick' && dbg.st.key === 'cover.garage_door' && /Garage Door → /.test(dbg.st.main) && /Someone/.test(dbg.st.sub) && !!dbg.st.t
    && /\bk-run\b/.test(dbg.ok.cls) && /Garage: start open timer · finished/.test(dbg.ok.main) && /\bk-state\b/.test(dbg.log.cls) && /\bk-log\b/.test(dbg.log.cls) && /\bk-call\b/.test(dbg.call.cls) && /cover.close_cover → Garage Door/.test(dbg.call.main), dbg);
  check('0.37.0 ... a run\'s tone: an error red, one that didn\'t fire grayed, one that finished plain', /\bred\b/.test(dbg.err.cls) && /\bmuted\b/.test(dbg.nt.cls) && !/\b(red|muted|blue|amber)\b/.test(dbg.ok.cls) && !/\b(red|muted|blue|amber)\b/.test(dbg.st.cls), [dbg.err.cls, dbg.nt.cls, dbg.ok.cls]);
  check('0.37.0 ... newest first', dbg.order === 'call:fb37,log:fb37,run:fb37c,run:fb37b,run:fb37a,st:fb37,run:r10', dbg.order);
  // a row picked, and a step back along what led to it
  const stepAt = () => el(page, (b) => { const s = b._$.drawer.querySelector('.dstep'); return { sel: b._dbgSel, chain: b._dbg.chain && b._dbg.chain.join(), pos: s.hidden || !s.querySelector('.tlpos') ? null : s.querySelector('.tlpos').textContent.replace(/\s+/g, ' ').trim(), off: [...s.querySelectorAll('.tlbar button:disabled')].map((x) => x.dataset.act).join(), on: [...b._$.drawer.querySelectorAll('.dtl .dbrow.on')].map((x) => x.dataset.id).join(), lit: b._lit ? [...b._lit.keys].sort().join() : '', now: b._lit ? b._lit.now : '', focus: (b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act) || '' }; });
  await fbq(page, '.drawer .dtl .dbrow[data-id="run:fb37a"]').click();
  await until(() => el(page, (b) => (b._lit && b._lit.keys.has('automation.garage_start_open_timer')) || null), 8000).catch(() => null);
  const s0 = await stepAt();
  check('0.37.0 a row picked: what led to it is its chain (the door\'s change, then the run), and it is the last step of it', s0.sel === 'run:fb37a' && s0.chain === 'st:fb37,run:fb37a' && /^Step 2 of 2: Garage: start open timer · finished/.test(s0.pos) && s0.off === 'tl-fwd,tl-last' && s0.on === 'run:fb37a', s0);
  await fbq(page, '.drawer .dstep [data-act="tl-back"]').click();
  const s1 = await stepAt();
  check('0.37.0 Step back goes to what led to it, on the same list: the door\'s change, its row picked, that moment lit at once', s1.sel === 'st:fb37' && /^Step 1 of 2: Garage Door → /.test(s1.pos) && s1.on === 'st:fb37' && s1.lit === 'cover.garage_door' && s1.now === 'cover.garage_door' && s1.off === 'tl-first,tl-back' && s1.focus === 'tl-fwd', s1);
  check('0.37.0 ... the chain stays the one of the row first picked, so there is a way forward again', s1.chain === 'st:fb37,run:fb37a', s1);
  await fbq(page, '.drawer .dstep [data-act="tl-fwd"]').click();
  await until(() => el(page, (b) => (b._dbgSel === 'run:fb37a' && b._lit && b._lit.keys.has('automation.garage_start_open_timer')) || null), 8000).catch(() => null);
  const s2 = await stepAt();
  check('0.37.0 Step forward comes back to the run, the door and the run lit', s2.sel === 'run:fb37a' && ['automation.garage_start_open_timer', 'cover.garage_door'].every((k) => s2.lit.split(',').includes(k)), s2);
  await fbq(page, '.litbar [data-act="lit-clear"]').click();
  check('0.37.0 Clear lets go of the row and its step bar', await el(page, (b) => !b._dbgSel && !b._dbg.chain && b._$.drawer.querySelector('.dstep').hidden && !b._lit));
  // Pause, and following again
  await fbq(page, '.drawer .dpause [data-act="dbg-pause"]').click();
  const p1 = await el(page, (b) => { const n0 = b._dbg.entries.length; b._dbgNote({ kind: 'test', t: Date.now(), text: 'while paused' }); return { rec: b._dbg.rec, live: b._$.drawer.querySelector('.rec .rect').textContent, on: b._$.drawer.querySelector('.rec').classList.contains('on'), btn: b._$.drawer.querySelector('.dpause button').getAttribute('aria-label'), added: b._dbg.entries.length - n0, note: b._dbg.entries[b._dbg.entries.length - 1].text }; });
  check('0.37.0 Pause: nothing is added while it is paused, and it says so', !p1.rec && p1.live === 'Paused' && !p1.on && /^Follow live again/.test(p1.btn) && p1.added === 0 && p1.note === 'Paused', p1);
  await el(page, (b) => b._dbgResume());
  check('0.37.0 ... and a pause is the person\'s: coming back to the page doesn\'t end it', await el(page, (b) => !b._dbg.rec && b._dbg.paused));
  await fbq(page, '.drawer .dpause [data-act="dbg-pause"]').click();
  await until(() => el(page, (b) => b._dbg.rec || null), 5000).catch(() => null);
  const p2 = await el(page, (b) => { const n0 = b._dbg.entries.length; b._dbgNote({ kind: 'test', t: Date.now(), text: 'following' }); b._renderDbg(); return { rec: b._dbg.rec, live: b._$.drawer.querySelector('.rec .rect').textContent, added: b._dbg.entries.length - n0, again: b._dbg.entries.some((e) => e.kind === 'note' && e.text === 'Following again') }; });
  check('0.37.0 Follow live again: it adds what happens again, and says where it took up', p2.rec && p2.live === 'Following live' && p2.added === 1 && p2.again, p2);
  // Why? from a row, and back to History as it was
  await fbq(page, '.drawer .dflt [data-act="dbg-flt"][data-v="state"]').click();
  await fbq(page, '.drawer .dtl .dbrow[data-id="st:fb37"]').click();
  await fbq(page, '.drawer .dstep [data-act="dbg-why"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'cause' && b._cz && b._cz.list) || null), 8000);
  const w = await el(page, (b) => ({ key: b._cz.key, back: b._$.drawer.querySelectorAll('.dhead [data-act="go-back"]').length, lens: [...b._$.tools.querySelectorAll('.lens[aria-pressed="true"]')].map((x) => x.dataset.v).join() }));
  check('0.37.0 Why? asked of a row opens Why? for that piece, still under the History lens, with a way back', w.key === 'cover.garage_door' && w.back === 1 && w.lens === 'history', w);
  await fbq(page, '.drawer .dhead [data-act="go-back"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'debug') || null), 8000);
  // (its rows are drawn once it has caught up: under jitter that is a moment after the lens is back)
  const asLeft = () => el(page, (b) => ({ tab: b._dbgFlt, only: b._dbg.only || null, kept: b._dbg.byId.has('st:fb37'), row: !!b._$.drawer.querySelector('.dtl .dbrow[data-id="st:fb37"]') }));
  await until(async () => { const x = await asLeft(); return (x.kept && x.row) || null; }, 6000).catch(() => null);
  const left = await asLeft();
  check('0.37.0 ... and back is History as it was left: the same tab, the same rows', left.tab === 'state' && !left.only && left.kept && left.row, left);
  // the lens showing pressed again, or Now, is the board as it is
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  const l2 = await lens();
  check('0.37.0 the lens showing, pressed again, goes back to Now', l2.on === 'now' && l2.mode === null, l2);
  await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await until(() => el(page, (b) => (b._dw.state && b._dw.state.mode === 'versions') || null), 8000);
  const l3 = await lens();
  await fbq(page, '.tools [data-act="lens"][data-v="now"]').click();
  const l4 = await lens();
  check('0.37.0 Versions is a lens too, and Now closes it', l3.on === 'versions' && l4.on === 'now' && l4.mode === null, { l3, l4 });
  check('0.37.0 History: nothing unknown asked', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

// 0.37.2: an automation that is unavailable is neither on nor off (N46); a step of History's chain found only a moment
// after what it led to is said as probably (N33); runs read for a function left aren't put in the next one's History
test('0.37.2 on and off leave an unavailable automation out and say it; History says probably, and keeps to its function', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = (page.allowFail || []).concat([/trace\/get/]);
  const garage = await openFn(page, /garage/i);
  const A = 'automation.garage_left_open', st = await el(page, (b, k) => b._hass.states[k], A);
  await fake.setState(A, 'unavailable', st.attributes);
  await until(() => el(page, (b, k) => (b._hass.states[k].state === 'unavailable') || null, A), 5000);
  const now = await el(page, (b, l) => { b._renderPause(); const o = b._offState(), s = b._onNow(), c = b._homeCard(l); const chip = b._$.title.querySelector('.offchip');
    return { off: o && o.off.length, na: o && o.na.length, state: s.state, ids: s.ids.length, mode: b._pauseMode(s), chip: chip ? chip.textContent : '', card: { off: c.off, na: c.na, autos: c.autos }, tag: b._homeTagHtml(c) }; }, garage);
  check('0.37.2 N46 an unavailable automation isn\'t counted as off: the rest on is on, Pause is offered, and Pause leaves it alone', now.off === 0 && now.na === 1 && now.state === 'on' && now.mode === 'pause' && now.ids === now.card.autos, now);
  check('0.37.2 N46 ... it is said beside the name and on its Home card', /1 unavailable/.test(now.chip) && now.card.na === 1 && now.card.off === 0 && /1 unavailable/.test(now.tag), now);
  await fake.setState(A, 'on', st.attributes);
  // (0.37.3, N04) on and off as the version has them, with one automation new since (on): said so beside "as saved"
  const autos3 = await el(page, (b) => [...b._model.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation' && b._hass.states[n.key]).map((n) => n.key));
  const st0 = await el(page, (b, k) => b._hass.states[k], autos3[0]);
  await fake.setState(autos3[0], 'off', st0.attributes);
  await until(() => el(page, (b, k) => (b._hass.states[k].state === 'off') || null, autos3[0]), 5000);
  const asNew = await el(page, (b, [l, a]) => { b._onRef = { label: l, id: 'v1', name: 'Winter', on: { [a[0]]: false, [a[1]]: true } }; b._renderPause(); const c = b._$.title.querySelector('.offchip'); return c ? c.textContent.trim() : ''; }, [garage, autos3]);
  check('0.37.3 N04 as the version has them, with an automation new since it (on): "as saved", and how many are new', autos3.length === 3 && /as saved, with 1 new since/.test(asNew), asNew);
  await el(page, (b) => { b._onRef = null; });
  await fake.setState(autos3[0], 'on', st0.attributes);
  // History: a change made by an automation whose run was logged a moment after it
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => (b._dbg && b._dbg.rec && !b._dbg.tracing) || null), 10000);
  const said = await el(page, (b) => {
    const t = Date.now() - 60000, K = 'automation.garage_start_open_timer', id = b._hass.states[K].attributes.id;
    b._dbgAdd({ id: 'st:n33', kind: 'state', t, key: 'timer.garage_open', state: 'active', by: { kind: 'auto', key: K, text: K } });
    b._dbgAdd({ id: 'run:n33', kind: 'run', t: t + 80, key: K, src: '', state: 'stopped', exec: 'finished', run: { domain: 'automation', item_id: id, run_id: 'n33' } });
    b._dbgPick('st:n33');
    const chain = b._dbg.chain.join();
    b._dbgStep('back');
    const bar = b._$.drawer.querySelector('.dstep');
    return { chain, guess: b._dbg.guess, sel: b._dbgSel, bar: bar ? bar.textContent : '' };
  });
  check('0.37.2 N33 a run logged a moment after the change it made is its cause only as a guess, and the step says probably', said.chain === 'run:n33,st:n33' && said.sel === 'run:n33' && /probably/.test(said.bar), said);
  // the runs read for one function, answered after another was opened, stay out of the other's History
  const ids = await el(page, (b) => b._hass.states['automation.garage_left_open'].attributes.id);
  fake.traces = [{ domain: 'automation', item_id: ids, run_id: 'late1', state: 'stopped', script_execution: 'finished', timestamp: { start: new Date(Date.now() - 120000).toISOString() }, trigger: 'state of cover.garage_door' }];
  let open; fake.gates = { 'trace/list': new Promise((r) => { open = r; }) };
  await el(page, (b) => { b._dbgTraces(); return true; });
  await openFn(page, /morning/i);
  await until(() => el(page, (b, g) => (b._dbg && b._dbg.label !== g && b._dbg.rec) || null, garage), 10000);
  fake.gates = null; open();
  await until(() => el(page, (b) => (b._dbg && !b._dbg.tracing) || null), 10000);
  await new Promise((r) => setTimeout(r, 300));
  const leak = await el(page, (b) => [...b._dbg.byId.values()].filter((e) => e.key && e.key.startsWith('automation.garage')).map((e) => e.id));
  check('0.37.2 History: runs read for a function left aren\'t put in the next one\'s list', leak.length === 0, leak);
  check('0.37.2 on and off, History: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1b5 History: the list full, an older run read again isn\'t put in and pushed out every few seconds', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, (b) => {
    b._dbg = { entries: [], byId: new Map(), rec: false, max: 1500 };
    let i = 0;
    for (; i < 3000; i++) b._dbgAdd({ id: 'n' + i, kind: 'note', t: 1000 + i, text: 'x' });
    const full = b._dbg.entries.length, oldest = b._dbg.entries[0].id;
    const back = b._dbgAdd({ id: 'old', kind: 'note', t: 10, text: 'old' });
    const r2 = { full, i, back: back === null, oldest: b._dbg.entries[0].id === oldest, has: b._dbg.byId.has('old') };
    b._dbg = null;
    return r2;
  });
  check('0.37.1b5 History full: one older than all it holds isn\'t added (it went in and the oldest out, every 4 seconds), and nothing moves', r.back && r.oldest && !r.has && r.full < r.i, r);
  await ctx.close();
});

test.afterAll(() => done());

// 0.39.0b7 History opens on the latest events, however far back they are: read from Home Assistant's recorder, backwards
test('0.39.0b7 History opens on the latest events: as far back as a hundred of them take, a piece by itself, the stops kept, and older ones asked for', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser), A = 'automation.garage_start_open_timer', C = 'automation.garage_left_open';
  await openFn(page, /garage/i);
  const now = Date.now() / 1000, H = 3600, ids = await el(page, (b, ks) => ks.map((k) => b._hass.states[k].attributes.id), [A, C]);
  const st = (h, k, state) => ({ when: now - h * H, entity_id: k, domain: k.split('.')[0], name: k, state });
  // the door: twice today, sixty times two days ago, eighty times eight days ago; the other automation once, twenty days ago
  fake.logbook = [st(0.1, 'cover.garage_door', 'open'), st(5, 'cover.garage_door', 'closed'), ...Array.from({ length: 60 }, (_, i) => st(48 + i / 10, 'cover.garage_door', i % 2 ? 'open' : 'closed')),
    ...Array.from({ length: 80 }, (_, i) => st(190 + i / 10, 'cover.garage_door', i % 2 ? 'open' : 'closed')),
    { when: now - 50 * H, entity_id: A, domain: 'automation', name: 'x', item_id: ids[0], run_id: 'old1', source: 'state of cover.garage_door', context_id: 'c1' },
    { when: now - 480 * H, entity_id: C, domain: 'automation', name: 'x', item_id: ids[1], run_id: 'old2', source: 'state of timer.garage_open', context_id: 'c2' }];
  // (and a run Home Assistant still has the trace of, from twelve days ago)
  fake.traces = [{ domain: 'automation', item_id: ids[0], run_id: 'far', state: 'stopped', script_execution: 'finished', timestamp: { start: new Date((now - 288 * H) * 1000).toISOString(), finish: new Date((now - 288 * H) * 1000 + 1000).toISOString() } }]; fake.activity = { stops: { [A]: [[now - 49 * H, 'condition/0'], [now - 300 * H, 'condition/0']] } };
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  const see = () => el(page, (b) => { const g = b._dbg, rows = [...b._$.drawer.querySelectorAll('.dtl .dbrow:not(.note)')]; return { busy: g.filling, n: rows.length, hours: Math.round((Date.now() - g.from) / 36e5), ids: rows.map((r) => r.dataset.id), foot: (b._$.drawer.querySelector('.dbend') || { textContent: '' }).textContent.trim(), txt: Object.fromEntries(rows.filter((r) => /^(run|stop):/.test(r.dataset.id)).map((r) => [r.dataset.id.replace(/:\d+$/, ''), r.querySelector('.dm').textContent])), cls: Object.fromEntries(rows.filter((r) => /^run:/.test(r.dataset.id)).map((r) => [r.dataset.id, r.className])) }; });
  const full = (f) => until(async () => { const v = await see(); return !v.busy && f(v) ? v : null; }, 8000).catch(() => null);
  const o = (await full((v) => v.n > 100)) || await see();
  check('0.39.0b7 History opens on the latest events: over a hundred here take ten days, and it says there may be older', o.n === 144 && o.hours === 240 && o.foot === 'Show older', { n: o.n, hours: o.hours, foot: o.foot });
  const asked = () => fake.calls.filter((c) => c.type === 'logbook/get_events').map((c) => Math.round((Date.now() - Date.parse(c.start_time || (c.msg || {}).start_time)) / 36e5));
  check('0.39.0b7 ... with no choice to make for it, and no further back than that takes, a longer stretch each time', asked().join() === '1,6,24,72,240', asked());
  check('0.39.0b7 a run whose trace is gone says it ran, not that it is still running', /· ran/.test(o.txt['run:old1'] || '') && !/running/.test(o.txt['run:old1'] || '') && !/\bblue\b/.test(o.cls['run:old1'] || 'blue'), [o.txt, o.cls]);
  check('0.39.0b7 a time a condition stopped it is there from what the integration kept, though its trace is gone', Object.entries(o.txt).some(([k, t]) => k === 'stop:' + A && /conditions not met/i.test(t)) && o.ids.filter((x) => /^stop:/.test(x)).length === 1, o.txt);
  const tabs = await el(page, (b) => { const v = b._dbgFlt; b._dbgFlt = 'run'; b._renderDbg(); const has = !!b._$.drawer.querySelector('.dbrow[data-id="run:far"]'); b._dbgFlt = v; b._renderDbg(); return { all: !!b._$.drawer.querySelector('.dbrow[data-id="run:far"]'), run: has }; });
  check('0.39.0b7 ... a stored run from before all that was read is among the runs, not in the whole list (what happened around it isn\'t there)', tabs.run && !tabs.all, tabs);
  const press = (q) => fbq(page, q).click({ timeout: 4000 }).catch(() => {});
  await press('.drawer .dtl .dbrow[data-id="run:old1"]');
  const lit = await until(() => el(page, (b) => (b._lit && !b._$.litbar.hidden && b._lit.keys.has('automation.garage_start_open_timer') ? { on: true, trace: b._$.litbar.querySelectorAll('[data-act="lit-trace"]').length } : null)), 5000).catch(() => null);
  check('0.39.0b7 ... picked, it lights on the board, and no trace is offered that isn\'t there', !!lit && lit.on && lit.trace === 0, lit);
  // older, asked for
  await press('.drawer .dbend [data-act="dbg-older"]');
  const o2 = (await full((v) => v.hours === 720)) || await see();
  check('0.39.0b7 Show older reads on, and at the end says so', o2.n === 147 && o2.ids.includes('run:old2') && /^Nothing older in the past 30 days/.test(o2.foot), { n: o2.n, foot: o2.foot, hours: o2.hours });
  // closed and opened again: the latest again, nothing kept by the board; and one piece alone reads as far as it takes
  await el(page, (b) => { b._closeDrawer(); b._dbg = null; });
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await full((v) => v.n > 100);
  const n0 = asked().length;
  await el(page, (b, k) => b._openDebug({ key: k }), C);
  const one = (await full((v) => v.ids.includes('run:old2'))) || await see();
  check('0.39.0b7 one piece alone is read as far back as it takes, by itself', one.ids.join() === 'run:old2' && fake.calls.filter((c) => c.type === 'logbook/get_events').slice(n0).every((c) => (c.entity_ids || (c.msg || {}).entity_ids).join() === C), { one: one.ids, asked: asked().slice(n0) });
  await press('.drawer .donly [data-act="dbg-all"]');
  const w = await see();
  check('0.39.0b7 ... the whole function\'s list isn\'t given holes by it: it still ends where all of it was read', w.hours === 240 && !w.ids.includes('run:old2') && w.n === 144, { n: w.n, hours: w.hours });
  check('0.39.0b7 History, the latest: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.39.0b8 the question of the evening the light didn't come on: a run its conditions stopped has no logbook entry (Home
// Assistant writes one once they pass), so Why? asks about what stopped it, and looks where the row was
test('0.39.0 Why? from a run its conditions stopped asks about what stopped it, and reads up to the moment picked', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const A = 'automation.garage_left_open', DOOR = 'cover.garage_door', H = 36e5, t0 = Date.now() - 30 * H, iso = (t) => new Date(t).toISOString();
  const id = await el(page, (b, a) => b._hass.states[a].attributes.id, A);
  const cfg = JSON.parse(JSON.stringify(fake.autos[id]));
  cfg.conditions = [{ condition: 'state', entity_id: DOOR, state: 'open' }];
  fake.autos[id] = cfg; await fake._automationSaved(id);
  const tr = { domain: 'automation', item_id: id, run_id: 'stopped1', state: 'stopped', script_execution: 'failed_conditions', timestamp: { start: iso(t0), finish: iso(t0) }, trigger: 'event timer.finished', config: cfg,
    trace: { 'trigger/0': [{ path: 'trigger/0', timestamp: iso(t0), changed_variables: { trigger: { platform: 'event', description: 'event timer.finished' } } }], 'condition/0': [{ path: 'condition/0', timestamp: iso(t0), result: { result: false } }], 'condition/0/entity_id/0': [{ path: 'condition/0/entity_id/0', timestamp: iso(t0), result: { result: false, state: 'closed', wanted_state: 'open' } }] } };
  fake.traces = [tr]; fake.traceDetails = { stopped1: tr };
  // the logbook as Home Assistant writes it: nothing of the run that was stopped, and the door closed the evening before
  fake.logbook = [{ when: (t0 - 8 * H) / 1000, entity_id: DOOR, state: 'closed', name: 'Garage Door' }];
  await fbq(page, '.tools [data-act="lens"][data-v="history"]').click();
  await until(() => el(page, (b) => { const e = b._dbg && b._dbg.byId.get('run:stopped1'); return e && e.why && !b._dbg.filling ? true : null; }), 15000).catch(() => null);
  const row = await el(page, (b) => { const r = b._$.drawer.querySelector('.dtl .dbrow[data-id="run:stopped1"]'); return r ? { t: r.textContent.replace(/\s+/g, ' '), dim: /\bmuted\b/.test(r.className) } : null; });
  check('0.39.0b8 a stopped run says what it needed, then what it was, as plainly as one that ran', !!row && /condition 1 needs Garage Door to be open; it was closed/i.test(row.t) && !row.dim, row);
  await fbq(page, '.drawer .dtl .dbrow[data-id="run:stopped1"]').click();
  const bar = await until(() => el(page, (b) => { const s = b._$.drawer.querySelector('.dstep'), w = s && s.querySelector('[data-act="dbg-why"]'); return w ? { why: w.textContent.trim(), steps: s.querySelectorAll('.tlstep, [data-act^="tl-"]').length, says: s.textContent } : null; }), 8000).catch(() => null);
  check('0.39.0b8 ... its Why? asks about what stopped it, and one step has no step buttons', !!bar && /^Why was Garage Door closed\?$/i.test(bar.why) && !/Step 1 of 1/.test(bar.says), bar);
  await fbq(page, '.drawer .dstep [data-act="dbg-why"]').click();
  const cz = await until(() => el(page, (b) => { const z = b._cz; return z && z.list && z.list.length ? { key: z.key, n: z.list.length, text: b._$.drawer.textContent.replace(/\s+/g, ' ') } : null; }), 10000).catch(() => null) || await el(page, (b) => ({ z: b._cz && { key: b._cz.key, n: b._cz.list && b._cz.list.length, err: b._cz.err }, text: b._$.drawer.textContent.replace(/\s+/g, ' ').slice(0, 400) }));
  check('0.39.0b8 ... and opens on that: the door, closed the evening before', cz.key === DOOR && cz.n >= 1 && !/has no run/.test(cz.text), cz);
  const reads = fake.calls.filter((c) => c.type === 'logbook/get_events' && ((c.msg || c).entity_ids || []).includes(DOOR)).map((c) => (c.msg || c)), last = reads[reads.length - 1] || {};
  check('0.39.0b8 ... reading up to the moment of the row, not up to now', !!last.end_time && Math.abs(Date.parse(last.end_time) - t0) < 60000, last);
  check('0.39.0b8 Why? from a stopped run: no errors', page.logs.length === 0, page.logs);
});

// 0.39.0b9 asked of a moment, the logbook answers up to it: never with what came a second later, and never with how it is now
// (Astra's review of b8: A13, A15)
test('0.39.0 Why? of a moment: nothing from after it, how far back it looked, and what doesn\'t agree is said', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const A = 'automation.garage_left_open', DOOR = 'cover.garage_door', H = 36e5, iso = (t) => new Date(t).toISOString(), id = await el(page, (b, a) => b._hass.states[a].attributes.id, A);
  await fake.setState(DOOR, 'open', { friendly_name: 'Garage Door' });
  // one stopped run at t0, the condition looked at 40 ms into it; cond: the condition, saw: what the trace has of it
  let nth = 0;
  const stopped = async (t0, saw, cond, log) => {
    const cfg = Object.assign(JSON.parse(JSON.stringify(fake.autos[id])), { conditions: [cond || { condition: 'state', entity_id: DOOR, state: 'open' }] });
    fake.autos[id] = cfg; await fake._automationSaved(id);
    const run = 'moment' + ++nth, tr = { domain: 'automation', item_id: id, run_id: run, state: 'stopped', script_execution: 'failed_conditions', timestamp: { start: iso(t0), finish: iso(t0 + 41) }, trigger: 'event timer.finished', config: cfg,
      trace: { 'trigger/0': [{ path: 'trigger/0', timestamp: iso(t0) }], 'condition/0': [{ path: 'condition/0', timestamp: iso(t0 + 40), result: { result: false } }], 'condition/0/entity_id/0': [{ path: 'condition/0/entity_id/0', timestamp: iso(t0 + 40), result: Object.assign({ result: false }, saw) }] } };
    fake.traces = [tr]; fake.traceDetails = { [run]: tr }; fake.logbook = log.map(([t, state]) => ({ when: t / 1000, entity_id: DOOR, state, name: 'Garage Door' }));
    await el(page, (b) => { b._closeDrawer(); b._openDebug(); });
    await until(() => el(page, (b, r) => { const e = b._dbg && b._dbg.byId.get('run:' + r); return e && e.why && !b._dbg.filling ? true : null; }, run), 15000).catch(() => null);
    await fbq(page, `.drawer .dtl .dbrow[data-id="run:${run}"]`).click();
    await page.waitForTimeout(150);
    const row = await el(page, (b, r) => { const x = b._$.drawer.querySelector(`.dtl .dbrow[data-id="run:${r}"]`), w = b._$.drawer.querySelector('.dstep [data-act="dbg-why"]'); return { t: x ? x.textContent.replace(/\s+/g, ' ') : '', why: w ? w.textContent.trim() : null }; }, run);
    if (!row.why) return row;
    await fbq(page, '.drawer .dstep [data-act="dbg-why"]').click();
    const see = () => el(page, (b) => { const z = b._cz, d = b._$.drawer, t = (q) => (d.querySelector(q) || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(); return z && z.list ? { title: t('.dtitle'), lead: t('.cause .evid'), n: z.list.length, ask: t('.cause .czask'), first: ((d.querySelector('.cause').children[0] || {}).className || ''), picked: z.list[z.at] ? z.list[z.at].state : null, days: z.days, differs: t('.czdiff'), body: t('.cause'), busy: z.busy } : null; });
    return Object.assign(row, await until(async () => { const v = await see(); return v && !v.busy ? v : null; }, 10000).catch(see));
  };
  const old = Date.now() - 30 * H, closed = { state: 'closed', wanted_state: 'open' };
  const a = await stopped(old, closed, null, [[old - 8 * H, 'closed'], [old + 1200, 'open']]);
  check('0.39.0b9 the door closed eight hours before and opened a second after: it is the closing that answers', a.why === 'Why was Garage Door closed?' && a.title === 'Why Garage Door was closed' && a.picked === 'closed' && a.n === 1 && !a.differs, a);
  check('0.39.0b10 ... under the run it was asked of, in its words, and the answer says how long before that it was', /^\S.*Garage: left open · conditions not met ?condition 1 needs Garage Door to be open; it was closed$/.test(a.ask) && /Garage Door changed to closed ?8 h earlier: the last change before that/.test(a.body), a);
  check('0.39.0b9 ... and it says how far back it looked, up to when', /in the 24 hours before /.test(a.lead), a.lead);
  const now = Date.now() - 30000, b = await stopped(now, closed, null, [[now - 2 * H, 'closed'], [now + 15000, 'open']]);
  check('0.39.0b9 stopped half a minute ago and opened since: the same, and not as it is now', b.title === 'Why Garage Door was closed' && b.picked === 'closed' && b.n === 1, b);
  const c = await stopped(old, closed, null, [[old - 200 * H, 'closed'], [old + 500, 'open']]);
  check('0.39.0b9 nothing in the day before but something after: it looks further back, and says so', c.picked === 'closed' && c.days > 7 && new RegExp(`in the ${c.days} days before `).test(c.lead), c);
  const d = await stopped(old, closed, null, [[old - 3 * H, 'open']]);
  check('0.39.0b9 the logbook\'s last change isn\'t what the run saw: both are said, and that something is missing between', d.title === 'Why Garage Door was closed' && /The run saw it closed, and the logbook.s last change before that is to open/.test(d.differs), d);
  const e = await stopped(old, closed, null, [[old + 900, 'open']]);
  check('0.39.0b9 only a change from after it: none, over the days it looked', !e.n && e.title === 'Why Garage Door was closed' && new RegExp(`has no change of it in the ${e.days} days before `).test(e.body), e);
  fake.faults = [{ on: (k, m) => k === 'ws' && m.type === 'logbook/get_events' && (m.entity_ids || []).join() === DOOR, how: 'refuse', code: 'unknown_error', message: 'Busy' }];
  page.allowFail = [/logbook/];
  const f = await stopped(old, closed, null, []);
  check('0.39.0b9 a logbook that can\'t be read is said, and isn\'t "no change"', /couldn.t be read/.test(f.body || '') && !/has no change/.test(f.body || ''), f);
  fake.faults = [];
  // held for ten minutes: it was open, and not for long enough; an attribute: said by its name, with nothing to ask the logbook
  const g = await stopped(old, { state: 'open', duration: iso(old - 6e5) }, { condition: 'state', entity_id: DOOR, state: 'open', for: { minutes: 10 } }, [[old - 6e4, 'open']]);
  check('0.39.0b9 open, but not for ten minutes yet: never "needs open; it was open"', /needs Garage Door to be open for 10 min; it was open, but not yet for that long/.test(g.t) && g.why === 'Why was Garage Door open?', g);
  const h = await stopped(old, { state: 40, wanted_state: 100 }, { condition: 'state', entity_id: DOOR, attribute: 'current_position', state: 100 }, []);
  check('0.39.0b9 an attribute is said by its name, and the logbook isn\'t offered for it: it has none of those', /needs Garage Door current position to be 100; it was 40/i.test(h.t) && h.why === null, h);
  check('0.39.0b9 Why? of a moment: no errors', page.logs.length === 0, page.logs);
});

// 0.39.0b8 a time is written as the Home Assistant profile says, by every part of the board
test('0.39.0 Every part of the board writes a time the way the Home Assistant profile says', async ({ browser, fake }) => {
  const { page } = await imported(browser);
  await openFn(page, /garage/i);
  const id = await el(page, (b) => b._hass.states['automation.garage_left_open'].attributes.id), at = new Date(Date.now() - 6e5).toISOString();
  fake.traces = [{ domain: 'automation', item_id: id, run_id: 'tm', state: 'stopped', script_execution: 'finished', timestamp: { start: at, finish: at } }];
  const both = async (f) => {
    await el(page, (b, tf) => { b.hass = Object.assign({}, b._hass, { locale: Object.assign({}, b._hass.locale, { time_format: tf }) }); }, f);
    await el(page, (b) => b._openDebug());
    const h = await until(() => el(page, (b) => { const r = b._$.drawer.querySelector('.dtl .dbrow[data-id="run:tm"] .rt'); return r ? r.textContent : null; }), 10000).catch(() => null);
    await el(page, (b) => { b._closeDrawer(); b._data.ui.sbxIntro = false; return b._openSandbox(); });
    const s = await until(() => el(page, (b) => { const c = b._$.drawer.querySelector('.sbclock'); return c && /\d:\d\d/.test(c.textContent) ? c.textContent : null; }), 15000).catch(() => null);
    await el(page, (b) => b._closeDrawer());
    return { h, s };
  };
  const h24 = await both('24'), h12 = await both('12'), pm = /\d (AM|PM)/;
  check('0.39.0b8 24 hours: History and the sandbox\'s clock', !!h24.h && !!h24.s && !pm.test(h24.h) && !pm.test(h24.s), h24);
  check('0.39.0b8 12 hours: both again', !!h12.h && !!h12.s && pm.test(h12.h) && pm.test(h12.s), h12);
  check('0.39.0b8 one way to write a time: no errors', page.logs.length === 0, page.logs);
});
