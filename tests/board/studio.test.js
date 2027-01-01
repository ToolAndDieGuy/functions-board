// Template Studio, and Explain a template.
const { test } = require('./fixtures');
const { states, fbq, until, suite, openFn, toTool } = require('./helpers');
const { answer } = require('./answers');
const { imported, el, toastSaid, addPiece, said, look } = require('./common');
const { check, done } = suite('board-studio');

test('0.20.1 Explain a template: from Template Studio (it left the sidebar\'s Tools)', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  check('0.20.1 the sidebar\'s Tools no longer list Explain a template', (await fbq(page, '.list [data-act="tx-open"]').count()) === 0);
  await toTool(page, 'tw-open');
  await fbq(page, '.page .twdlg [data-act="tw-explain-any"]').click();
  await fbq(page, '.modal .txdlg textarea[name="txtpl"]').waitFor({ timeout: 8000 });
  check('0.20.1 Template Studio\'s Explain a template opens Explain, empty, asking for a template', (await el(page, (b) => !!b._tx && b._tx.text === '')), await el(page, (b) => ({ tx: !!b._tx, tsw: !!b._tsw })));
  // (0.37.0) Explain is a dialog over the studio's page: the studio stays as it was under it, and closing Explain is the studio again
  await fbq(page, '.modal .txdlg [data-act="modal-cancel"]').first().click();
  check('0.37.0 Explain opened from the studio leaves the studio as it was under it: closed, the studio is there still', (await el(page, (b) => !b._tx && !!b._tsw && !!b._$.page.querySelector('.twdlg') && b._$.modal.hidden && b._page && b._page.page === 'studio')), await el(page, (b) => ({ tx: !!b._tx, tsw: !!b._tsw, pg: b._page })));
  check('0.20.1 Explain from the studio: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// ---- 0.17.0 Template Studio: any template explained, as Home Assistant's own Jinja reads it (the fake answers its
// parses as Home Assistant made them for tests/tpl/corpus.json; it renders no template, so the values here are
// the real Home Assistant's to show: tests/e2e)
test('0.17.0 Explain a template: pasted or from a box, step by step as Home Assistant reads it, with its traps and their fixes', async ({ browser, fake }) => {
  const C = require('../tpl/corpus.json');
  const { ctx, page } = await imported(browser);
  const lid = await openFn(page, /garage/i);
  await el(page, (b) => b._txOpen({}));
  await fbq(page, '.modal .txdlg').waitFor({ timeout: 5000 });
  check('0.17.0 Explain: opened empty, it asks for a template (and reads nothing yet)', /Paste a template/.test(await fbq(page, '.modal .txright').innerText()));
  await fbq(page, '.modal textarea[name="txtpl"]').fill(C.count_on);
  await until(() => el(page, (b) => (b._tx && b._tx.ex && b._tx.ex.ok) || null), 8000);
  const view = await el(page, (b) => ({ sum: (b._$.modal.querySelector('.txsum') || {}).textContent, steps: [...b._$.modal.querySelectorAll('.txstep .txtext')].map((x) => x.textContent), marks: b._$.modal.querySelectorAll('.txstep .txmark').length }));
  check('0.17.0 Explain: pasted, it says what the template gives, and every step in Home Assistant\'s reading of it',
    view.sum === 'Writes text made of 4 parts.' && view.steps.includes('then keeping each one that has the state “on”') && view.steps.includes('Writes n (set above)') && view.marks >= 6, view);
  // a trap, and its fix: the template changes where the trap is, and it's read again
  await fbq(page, '.modal textarea[name="txtpl"]').fill(C.trap_not_a_list);
  await until(() => el(page, (b) => (b._tx && b._tx.traps.some((t) => t.id === 'not_a_list')) || null), 8000);
  const trap = await fbq(page, '.modal .txtrap.error').first().innerText();
  await fbq(page, '.modal .txtrap.error [data-act="tx-fix"]').first().click();
  const fixed = await fbq(page, '.modal textarea[name="txtpl"]').inputValue();
  await until(() => el(page, (b, f) => (b._tx && b._tx.parsed && b._tx.parsed.source === f) || null, fixed), 8000);
  const after = await el(page, (b) => b._tx.traps.map((t) => t.id));
  check('0.17.0 Explain: a trap says what happens, and its fix changes only that part of the template',
    /needs a list/.test(trap) && fixed === C.fixed_not_a_list && !after.includes('not_a_list'), { trap, fixed, after });
  // from a box: an automation's templates, one tab each, named by where they are
  await addPiece(page, fake, 'automation.fb_tpl_auto', { alias: 'Template auto', triggers: [{ trigger: 'template', value_template: C.compare_chain }], conditions: [],
    actions: [{ action: 'persistent_notification.create', data: { message: C.home_filter_status } }] }, [lid]);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await until(() => el(page, (b) => (b._model && b._model.nodes.has('automation.fb_tpl_auto')) || null), 8000);
  await el(page, (b) => b._closeModal());
  // (under jitter the box's config can come late: ask again until the dialog is up, as a person would click again)
  await until(() => el(page, (b) => { if (b._$.modal.querySelectorAll('.txdlg .txsrc [data-act="tx-src"]').length === 2) return true; if (!b._$.modal.querySelector('.txdlg')) b._txFromBox('automation.fb_tpl_auto'); return null; }), 20000, 1000);
  const tabs = await el(page, (b) => [...b._$.modal.querySelectorAll('.txsrc [data-act="tx-src"]')].map((x) => x.textContent));
  check('0.17.0 Explain on a box: each of an automation\'s templates is a tab, named by where it is', JSON.stringify(tabs) === JSON.stringify(['Trigger 1 › value_template', 'Action 1 › data › message']), tabs);
  // (looked at in the same turn as the click, before Home Assistant could answer for the new tab)
  const stale = await el(page, (b) => { b._$.modal.querySelector('[data-act="tx-src"][data-v="1"]').click(); const tx = b._tx; return !!(tx && tx.ex && tx.parsed && tx.parsed.source !== tx.text); });
  check('0.20.1 Explain on a box: the tab picked never shows the other tab\'s explanation while it\'s read', !stale);
  await until(() => el(page, (b) => (b._tx && b._tx.idx === 1 && b._tx.ex && b._tx.ex.ok) || null), 15000);
  const sum = await fbq(page, '.modal .txsum').innerText();
  check('0.17.0 Explain on a box: the other tab explains that template', /Writes text made of/.test(sum), sum);
  check('0.17.0 Explain: nothing asked that Home Assistant\'s parse of the corpus doesn\'t answer, and no errors', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.18.2 Template Studio: a time offset typed as hours:minutes:seconds (16 hours), given as a time, a time of day or a count', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._twOpen({ goal: 'sun' }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  const tpl = () => el(page, (b) => b._twMade().state);
  const off = fbq(page, '.twdlg input[name="tw_off"]');
  check('0.18.2 the sun goal starts half an hour before sunset, shown as hours:minutes:seconds', (await off.inputValue()) === '0:30:00' && /- timedelta\(minutes=30\)/.test(await tpl()), await off.inputValue());
  await fbq(page, '.twdlg select[name="tw_off_dir"]').selectOption('after');
  await off.fill('16:00:00');
  check('0.18.2 ... 16:00:00 after sunset: sixteen hours, kept as typed', /\+ timedelta\(hours=16\)\)\.isoformat\(\)/.test(await tpl()) && (await off.inputValue()) === '16:00:00', await tpl());
  await off.fill('960');
  check('0.18.2 ... 960 (minutes alone) is the same sixteen hours (it used to be dropped past 720)', /\+ timedelta\(hours=16\)/.test(await tpl()) && (await el(page, (b) => b._tsw.spec.offset)) === 57600);
  await off.fill('16:xx');
  check('0.18.2 ... what can\'t be read says so, and the template keeps the last time that could', /isn't a time to move by/.test(await fbq(page, '.twdlg').innerText())
    && (await off.getAttribute('aria-invalid')) === 'true' && (await off.inputValue()) === '16:xx' && /timedelta\(hours=16\)/.test(await tpl()));
  await off.fill('1:30:15');
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="clock"]').click();
  check('0.18.2 ... given as a time of day (text)', /\+ timedelta\(hours=1, minutes=30, seconds=15\)\)\.strftime\('%H:%M'\)/.test(await tpl()) && (await el(page, (b) => b._twMade().type)) === 'text', await tpl());
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="count"]').click();
  check('0.18.2 ... or how long until it, a number with a unit and rounding', (await el(page, (b) => b._twMade().type)) === 'number' && /total_seconds\(\) \/ 60\)/.test(await tpl())
    && (await fbq(page, '.twdlg [data-act="tw-unit"]').count()) === 3 && (await fbq(page, '.twdlg select[name="tw_round"]').count()) === 1, await tpl());
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="time"]').click();
  check('0.18.2 ... and back to a time (ISO), saved as a timestamp sensor, the offset still there', (await el(page, (b) => b._twMade().type)) === 'timestamp' && /timedelta\(hours=1, minutes=30, seconds=15\)\)\.isoformat\(\)/.test(await tpl())
    && (await el(page, (b) => b._twHelper().flow.device_class)) === 'timestamp' && /ISO timestamp/.test(await fbq(page, '.twdlg').innerText()));
  // how long since a door opened, given as a time 16 hours later: for a time trigger
  await el(page, (b) => b._twGoal('since'));
  await el(page, (b) => b._twEnt('cover.garage_door', true));
  check('0.18.2 how long: a count by default, with no offset to type', (await el(page, (b) => b._twMade().type)) === 'number' && (await fbq(page, '.twdlg input[name="tw_off"]').count()) === 0);
  await fbq(page, '.twdlg [data-act="tw-out"][data-v="time"]').click();
  await fbq(page, '.twdlg select[name="tw_off_dir"]').selectOption('after');
  await fbq(page, '.twdlg input[name="tw_off"]').fill('16:00:00');
  check('0.18.2 ... given as the time it changed, 16 hours on', /\| as_local\) \+ timedelta\(hours=16\)\)\.isoformat\(\)/.test(await tpl()), await tpl());
  await ctx.close();
});

test('0.18.2 Template Studio closed (as a save closes it) while its preview\'s flow is still being started: that flow is given up once it\'s made', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  let release;
  fake.tplFlowGate = new Promise((r) => { release = r; });
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  // the preview is asking Home Assistant for a flow, and waiting
  const asking = await until(() => el(page, (b) => (b._tsw && b._tsw.plock && !b._tsw.pflow) || null), 30000);
  // (0.36.11) the flow's request has reached Home Assistant (it waits there, at the gate) before the studio closes: with
  // answers coming late the lock is set a moment before the request is on its way
  const asked = await until(() => fake.calls.some((c) => c.kind === 'api' && c.method === 'POST' && /config_entries\/flow$/.test(c.path)) || null, 15000).catch(() => null);
  void asked;
  // the studio closes as a save closes it: the dialog goes, then the studio's state
  await el(page, (b) => { b._closeModal(); b._tsw = null; });
  release();
  await until(() => (fake.tplFlowsMade && !Object.keys(fake._tplFlows || {}).length) || null, 15000).catch(() => null);
  check('0.18.2 a preview flow still being started when the studio closes is given up once Home Assistant makes it (none left open)',
    !!asking && fake.tplFlowsMade === 1 && Object.keys(fake._tplFlows || {}).length === 0, [fake.tplFlowsMade, Object.keys(fake._tplFlows || {})]);
  await ctx.close();
});

test('0.18.3 Template Studio edge cases: next_midnight, goal reset of dc, remember clears preview, window from==to, closed Explain stays closed', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);

  // 1. Reopening sun helper with next_midnight does not crash; >= 24h sun offset shows inline alert
  await el(page, (b) => b._twOpen({ spec: { src: { by: 'sun' }, combine: 'sun', event: 'next_midnight', offset: -600 } }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 5000 });
  check('0.18.3 next_midnight renders without crashing', /Solar midnight/i.test(await fbq(page, '.twdlg').innerText()));
  await fbq(page, '.page .twdlg input[name="tw_off"]').fill('24:00:00');
  await fbq(page, '.page .twdlg input[name="tw_off"]').blur();
  const sunOverMsg = await fbq(page, '.page .twdlg .txbadv[role="alert"]').innerText();
  check('0.18.3 sun offset >= 24 h shows inline alert explaining the 24-hour cap', /under 24 hours/i.test(sunOverMsg), sunOverMsg);

  // 2. Switching goal resets incompatible device_class (tw.dc)
  await el(page, (b) => { b._twGoal('yesno'); b._tsw.dc = 'door'; b._twGoal('number'); });
  check('0.18.3 changing goal resets tw.dc so binary device_class does not leak to sensor', (await el(page, (b) => b._tsw.dc)) === '');

  // 3. Switching to remember clears stale preview from previous goal
  await el(page, (b) => { b._tsw.preview = { state: '3', attributes: {} }; b._twGoal('remember'); b._twEnt('cover.garage_door', true); });
  await until(() => el(page, (b) => (b._tsw && b._tsw.preview === null) || null), 5000);
  check('0.18.3 switching to YAML-only remember clears stale live preview', (await el(page, (b) => b._tsw.preview)) === null);

  // 4. Window with from === to disables Save and shows validation alert
  await el(page, (b) => { b._twGoal('window'); b._twSet((s) => { s.from = '22:00'; s.to = '22:00'; }); });
  check('0.18.3 window from === to disables Save and shows error',
    (await fbq(page, '.twdlg [data-act="tw-save"]').isDisabled()) && /must be different/i.test(await fbq(page, '.twdlg').innerText()));
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  // 5. Closing Explain modal while _twRead is in flight does NOT reopen the modal
  const res = await el(page, async (b) => {
    let release;
    const orig = b._twRead;
    b._twRead = () => new Promise((r) => { release = () => r({ src: { by: 'sun' }, combine: 'sun' }); });
    const k = 'sensor.test_tpl';
    b._model.nodes.set(k, { key: k, name: 'Test Tpl', domain: 'sensor' });
    const origWs = b._ws;
    b._ws = async (msg, opt) => (msg.type === 'functions_board/sources' ? { sources: { [k]: { templates: { state: "{{ states('sensor.kitchen_temp') | float(0) | round(1) }}" } } } } : origWs.call(b, msg, opt));
    const p = b._txFromBox(k);
    await new Promise((r) => setTimeout(r, 20));
    b._closeModal();
    release();
    await p;
    b._twRead = orig; b._ws = origWs;
    return { hidden: b._$.modal.hidden, tx: b._tx };
  });
  check('0.18.3 closing Explain while _twRead is in flight keeps modal closed', res.hidden === true && res.tx === null, res);
  check('0.18.3 Template Studio edge cases: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.0 Template Studio: Custom Jinja mode, Guided->Custom->Explain->Back round-trip, Scripts, Try in Sandbox, and UX polish', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);

  // 1. Custom Jinja mode: switch tab, edit state/avail; icon field appears only for YAML helpers (not UI helpers)
  const sampleTpl = "{{ states('sensor.kitchen_temp') | float(0) | round(1) }}";
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="custom"]').click();
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 5000 });
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(sampleTpl);
  await fbq(page, '.twdlg input[name="tw_cavail"]').fill("{{ has_value('sensor.kitchen_temp') }}");
  const iconHiddenForUi = (await fbq(page, '.twdlg input[name="tw_cicon"]').count()) === 0;
  await fbq(page, '.twdlg input[name="tw_cyaml"]').check();
  await fbq(page, '.twdlg input[name="tw_cicon"]').waitFor({ timeout: 5000 });
  await fbq(page, '.twdlg input[name="tw_cicon"]').fill('mdi:thermometer');
  const custYaml = await el(page, (b) => b._twYamlText());
  check('0.19.0 Custom Jinja mode hides icon for UI helpers and compiles state, availability, and icon into YAML',
    iconHiddenForUi && custYaml.includes("states('sensor.kitchen_temp')") && custYaml.includes("has_value('sensor.kitchen_temp')") && custYaml.includes('icon: "mdi:thermometer"'), { iconHiddenForUi, custYaml });
  await fbq(page, '.twdlg input[name="tw_cyaml"]').uncheck();

  // 2. Explain from Studio has persistent Back-to-builder button & step span highlighting (tx-hi)
  await fbq(page, '.twdlg [data-act="tw-explain"]').click();
  await fbq(page, '.txdlg [data-act="tx-hi"]').first().waitFor({ timeout: 5000 });
  await fbq(page, '.txdlg [data-act="tx-hi"]').first().click();
  const selLen = await el(page, (b) => { const ed = b._$.modal.querySelector('textarea[name="txtpl"]'); return ed ? ed.selectionEnd - ed.selectionStart : 0; });
  check('0.19.0 Explain highlights clicked step span in template editor', selLen > 0, selLen);
  const hasBack = await fbq(page, '.txdlg [data-act="tx-back"]').isVisible();
  if (hasBack) {
    await fbq(page, '.txdlg [data-act="tx-back"]').click();
    await fbq(page, '.twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 5000 });
  }
  const backVal = hasBack ? await fbq(page, '.twdlg textarea[name="tw_cstate"]').inputValue() : '';
  check('0.19.0 Back to builder returns directly to Studio with Custom Jinja state preserved',
    hasBack && backVal.includes('sensor.kitchen_temp'));
  if (!hasBack) await el(page, (b) => b._twOpen({}));

  // 3. Guided Builder new paths: logic sub-group, two-entity math + swap, names min winner, script destination, Try in Sandbox
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await el(page, (b) => b._twGoal('logic'));
  await fbq(page, '.twdlg [data-act="tw-grp-add"]').click();
  check('0.19.0 logic builder renders nested sub-group UI', await fbq(page, '.twdlg .twgrp').isVisible());

  await el(page, (b) => {
    b._twGoal('number');
    b._twSet((s) => { s.src = { by: 'entities', ids: ['sensor.a', 'sensor.b'] }; s.combine = 'diff'; s.mathOp = 'pct'; });
  });
  await fbq(page, '.twdlg [data-act="tw-swap"]').waitFor({ timeout: 5000 });
  await fbq(page, '.twdlg [data-act="tw-swap"]').click();
  const swapped = await el(page, (b) => b._tsw.spec.src.ids);
  check('0.19.0 two-entity math shows Swap A/B and swaps entity order', JSON.stringify(swapped) === JSON.stringify(['sensor.b', 'sensor.a']), swapped);

  // Destination lists scripts alongside automations
  await el(page, (b) => { b._twSet((s) => { s.src = { by: 'entity', id: 'cover.garage_door' }; s.combine = 'text'; }); b._tsw.dest = 'automation'; b._twDraw(); });
  const hasScript = await el(page, (b) => [...b._$.page.querySelectorAll('select[name="tw_auto"] option')].some((o) => o.value.startsWith('script.')));
  check('0.19.0 automation/script destination lists scripts alongside automations', hasScript);

  // Try in Sandbox injects draft template into existing Sandbox (single simulation engine)
  await el(page, (b) => { b._tsw.dest = 'helper'; b._tsw.name = 'Draft Door Check'; b._twDraw(); });
  await fbq(page, '.twdlg [data-act="tw-sandbox"]').click();
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng && b._sbx.opts.derived['sensor.draft_door_check']) || null), 10000);
  check('0.19.0 Try in Sandbox launches existing Sandbox with draft template helper injected as derived rule',
    await el(page, (b) => !!(b._sbx.opts.derived['sensor.draft_door_check'] && b._sbx.opts.derived['sensor.draft_door_check'].rule.kind === 'template')));
  await fbq(page, '.drawer [data-act="close"]').click();

  // 4. Function menu has role="menu" / role="menuitem"
  await fbq(page, '.title [data-act="fn-menu"]').click();
  const menuMeta = await el(page, (b) => ({
    role: b._menuEl && b._menuEl.getAttribute('role'),
    itemRole: b._menuEl && b._menuEl.querySelector('.mi') && b._menuEl.querySelector('.mi').getAttribute('role'),
  }));
  check('0.19.0 function menu exposes menu ARIA roles',
    menuMeta.role === 'menu' && menuMeta.itemRole === 'menuitem', menuMeta);
  check('0.19.0 Template Studio & UX polish: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.0 Template Studio: binary sensor debounce, Save-as-YAML toggle, YAML helper reopen preserving unique_id, and Other entity types', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);

  // 1. Guided binary_sensor: delay_on / delay_off, Save as YAML toggle unlocks auto_off + icon + attributes
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="domain"]').click();
  await fbq(page, '.twdlg select[name="tw_src_id"]').selectOption('light');
  await fbq(page, '.twdlg [data-key="tw-bs-timing"] > summary').click();
  await el(page, (b) => b._twDraw());
  const stayedOpen = await el(page, (b) => !!b._$.page.querySelector('[data-key="tw-bs-timing"]').open);
  check('0.19.0 Studio details panels stay open across live preview redraws', stayedOpen, stayedOpen);
  await fbq(page, '.twdlg input[name="tw_delay_on"]').fill('15');
  await fbq(page, '.twdlg input[name="tw_delay_off"]').fill('00:01:00');
  const beforeYaml = await el(page, (b) => ({ autoOffInputs: b._$.page.querySelectorAll('input[name="tw_auto_off"]').length, flow: b._twHelper().flow }));
  await fbq(page, '.twdlg input[name="tw_use_yaml"]').check();
  await fbq(page, '.twdlg input[name="tw_icon"]').fill('mdi:lightbulb-group');
  const afterYaml = await el(page, (b) => ({
    autoOffOnStateYaml: b._$.page.querySelectorAll('input[name="tw_auto_off"]').length,
    yaml: b._twYamlText(),
    saveText: b._$.page.querySelector('[data-act="tw-save"]').textContent,
  }));
  check('0.19.0 binary_sensor delay_on/delay_off flow + Save-as-YAML unlocks icon (and keeps auto_off trigger-only)',
    beforeYaml.autoOffInputs === 0 && afterYaml.autoOffOnStateYaml === 0
    && beforeYaml.flow.delay_on && beforeYaml.flow.delay_on.seconds === 15 && beforeYaml.flow.delay_off.minutes === 1
    && afterYaml.yaml.includes('delay_on: "00:00:15"') && afterYaml.yaml.includes('icon: "mdi:lightbulb-group"')
    && /Reload/.test(afterYaml.saveText), { beforeYaml, afterYaml });
  await fbq(page, '.twdlg input[name="tw_use_yaml"]').uncheck();

  // 2. "Other entity types" menu exposes alarm, vacuum, weather, image, event with dedicated forms
  await fbq(page, '.twdlg [data-key="tw-other"] > summary').click();
  await fbq(page, '.twdlg [data-act="tw-kind"][data-v="weather"]').click();
  await fbq(page, '.twdlg input[name="tw_ex_temperature"]').fill("{{ states('sensor.t') | float(0) }}");
  await fbq(page, '.twdlg input[name="tw_ex_humidity"]').fill("{{ states('sensor.h') | float(0) }}");
  const wxHelper = await el(page, (b) => b._twHelper());
  check('0.19.0 Other entity types menu builds Weather helper with dedicated temperature & humidity fields',
    wxHelper && wxHelper.domain === 'weather' && wxHelper.missing.length === 0 && wxHelper.yaml.includes('temperature:') && wxHelper.yaml.includes('humidity:'), wxHelper);
  await el(page, (b) => b._closeModal());

  // 3. Reopening a YAML template helper via _twFromHelper preserves unique_id and opens in YAML edit mode (no duplicate UI helper)
  const corpusTpl = require('../tpl/corpus.json').home_filter_status;
  const yamlEdit = await el(page, async (b, tpl) => {
    const k = 'binary_sensor.yaml_motion_guard';
    b._hass.states[k] = { entity_id: k, state: 'off', attributes: { friendly_name: 'YAML Motion Guard' } };
    b._entMap.set(k, { entity_id: k, platform: 'template', unique_id: 'fb_existing_yaml_uid', config_entry_id: null });
    const origWs = b._ws;
    b._ws = async (msg, opt) => (msg.type === 'functions_board/sources'
      ? { sources: { [k]: { templates: { state: tpl, icon: 'mdi:motion-sensor', unique_id: 'fb_existing_yaml_uid', delay_on: '00:00:10', auto_off: '00:03:00', attributes: { note: "{{ 'hi' }}" } } } } }
      : origWs.call(b, msg, opt));
    const ok = await b._twFromHelper({ key: k, name: 'YAML Motion Guard' });
    b._ws = origWs;
    return ok && {
      yamlEdit: b._tsw.yamlEdit,
      uid: b._tsw.uid,
      delayOn: b._tsw.delayOn,
      autoOff: b._tsw.autoOff,
      yaml: b._twYamlText(),
      saveBtn: b._$.page.querySelector('[data-act="tw-save"]').textContent,
    };
  }, corpusTpl);
  check('0.19.0 reopening a YAML helper preserves unique_id, timing, icon, attributes and uses Reload & verify (no duplicate UI helper)',
    yamlEdit && yamlEdit.yamlEdit === true && yamlEdit.uid === 'fb_existing_yaml_uid'
    && yamlEdit.delayOn === '00:00:10' && yamlEdit.autoOff === '00:03:00'
    && yamlEdit.yaml.includes('unique_id: fb_existing_yaml_uid') && yamlEdit.yaml.includes('icon: "mdi:motion-sensor"')
    && /Reload/.test(yamlEdit.saveBtn), yamlEdit);
  await el(page, (b) => b._closeModal());
  check('0.19.0 timing, YAML edit and Other types: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.1 phone (412x860): Template Studio and Explain stack cleanly without steps overlapping the template preview', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await page.setViewportSize({ width: 412, height: 860 });
  await openFn(page, /garage/i);

  // 1. Template Studio across all 14 guided goals + Custom Jinja on 412x860 phone
  const goalIds = ['count', 'yesno', 'names', 'number', 'value', 'above', 'words', 'since', 'until', 'window', 'logic', 'message', 'sun', 'remember'];
  const badGoals = [];
  for (const g of goalIds) {
    await el(page, (b, id) => b._twOpen({ goal: id }), g);
    await fbq(page, '.twdlg .twgrid').waitFor({ timeout: 5000 });
    const info = await el(page, (b) => {
      const dlg = b._$.page.querySelector('.twdlg');
      const grid = dlg.querySelector('.twgrid');
      const out = dlg.querySelector('.twout');
      const tpl = dlg.querySelector('.twtplbox');
      const last = out.lastElementChild;
      const outR = out.getBoundingClientRect(), lastR = last ? last.getBoundingClientRect() : outR, tplR = tpl.getBoundingClientRect();
      return {
        outBottom: Math.round(outR.bottom),
        lastStepBottom: Math.round(lastR.bottom),
        tplTop: Math.round(tplR.top),
        hasTpl: !!tpl.firstElementChild,
        horizOverflow: Math.round(grid.scrollWidth - grid.clientWidth),
        dlgW: Math.round(dlg.getBoundingClientRect().width),
      };
    });
    if ((info.hasTpl && (info.lastStepBottom > info.tplTop + 1 || info.outBottom > info.tplTop + 1)) || info.horizOverflow > 2 || info.dlgW > 414) {
      badGoals.push({ goal: g, info });
    }
    await el(page, (b) => b._closeModal());
  }
  // Custom Jinja mode with template filled
  const C = require('../tpl/corpus.json');
  await el(page, (b, tpl) => b._twOpen({ custom: true, customState: tpl }), C.count_on);
  await fbq(page, '.twdlg .twtplbox .tspane').waitFor({ timeout: 5000 });
  const custInfo = await el(page, (b) => {
    const dlg = b._$.page.querySelector('.twdlg');
    const grid = dlg.querySelector('.twgrid');
    const out = dlg.querySelector('.twout');
    const tpl = dlg.querySelector('.twtplbox');
    const last = out.lastElementChild;
    const outR = out.getBoundingClientRect(), lastR = last.getBoundingClientRect(), tplR = tpl.getBoundingClientRect();
    // (0.37.0: the studio is a page; on a phone the page scrolls, not a grid inside a dialog)
    const sc = b._$.page, before = sc.scrollTop;
    sc.scrollTop = 400;
    return {
      outBottom: Math.round(outR.bottom),
      lastStepBottom: Math.round(lastR.bottom),
      tplTop: Math.round(tplR.top),
      horizOverflow: Math.round(grid.scrollWidth - grid.clientWidth),
      dlgW: Math.round(dlg.getBoundingClientRect().width),
      moved: sc.scrollTop - before,
    };
  });
  if (custInfo.lastStepBottom > custInfo.tplTop + 1 || custInfo.outBottom > custInfo.tplTop + 1 || custInfo.horizOverflow > 2 || custInfo.dlgW > 414 || custInfo.moved <= 0) {
    badGoals.push({ goal: 'custom', info: custInfo });
  }
  await el(page, (b) => b._closeModal());
  check('0.19.1 phone Template Studio: all 14 guided goals and Custom Jinja stack without overlap or horizontal overflow',
    badGoals.length === 0, badGoals);

  // Also explicitly verify scrolling on Offset from sunrise or sunset (matches mobile viewport report)
  await el(page, (b) => b._twOpen({ goal: 'sun' }));
  await fbq(page, '.twdlg .twtplbox .tspane').waitFor({ timeout: 5000 });
  const tw = await el(page, (b) => {
    const grid = b._$.page.querySelector('.twgrid');
    const now = b._$.page.querySelector('.twnowbox');
    const out = b._$.page.querySelector('.twout');
    const tpl = b._$.page.querySelector('.twtplbox');
    const lastStep = out.lastElementChild;
    const outR = out.getBoundingClientRect(), lastR = lastStep.getBoundingClientRect(), tplR = tpl.getBoundingClientRect();
    // (0.37.0: the studio is a page; on a phone the page scrolls, not a grid inside a dialog)
    const sc = b._$.page, before = sc.scrollTop;
    sc.scrollTop = 400;
    const moved = sc.scrollTop - before;
    return {
      outBottom: Math.round(outR.bottom),
      lastStepBottom: Math.round(lastR.bottom),
      tplTop: Math.round(tplR.top),
      nowBg: getComputedStyle(now).backgroundColor,
      overflows: sc.scrollHeight > sc.clientHeight,
      moved,
    };
  });
  check('0.19.1 phone Template Studio: steps end strictly above the template preview box (no overlap) and the dialog scrolls',
    tw.lastStepBottom <= tw.tplTop + 1 && tw.outBottom <= tw.tplTop + 1 && tw.overflows && tw.moved > 0, tw);
  await el(page, (b) => { if (b._page) b._pageToBoard(); });

  // 2. Explain a template on phone with a multi-step template
  await el(page, (b) => b._txOpen({}));
  await fbq(page, '.modal textarea[name="txtpl"]').fill(C.count_on);
  await until(() => el(page, (b) => (b._tx && b._tx.ex && b._tx.ex.ok) || null), 8000);
  const tx = await el(page, (b) => {
    const grid = b._$.modal.querySelector('.txgrid');
    // (0.37.0 rc2) on a phone the four parts are one column in this order: the template, what it gives, the traps, the steps
    const q = (c) => b._$.modal.querySelector(c).getBoundingClientRect();
    const ed = q('.txedwrap'), sum = q('.txsumbox'), traps = q('.txtraps'), steps = q('.txstepbox');
    return { leftBottom: Math.round(ed.bottom), lLastBottom: Math.round(ed.bottom), rightTop: Math.round(sum.top), order: ed.bottom <= sum.top + 1 && sum.bottom <= traps.top + 1 && traps.bottom <= steps.top + 1, scrollH: grid.scrollHeight, clientH: grid.clientHeight };
  });
  check('0.19.1 phone Explain: editor pane ends strictly above the explanation pane (no overlap)',
    tx.lLastBottom <= tx.rightTop + 1 && tx.leftBottom <= tx.rightTop + 1 && tx.order, tx);
  await el(page, (b) => b._closeModal());
  check('0.19.1 phone Studio and Explain: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.19.2 Studio polish: How long defaults to entity state, Explain formats TemplateState, and entity pickers mount ha-selector without datalist', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);

  // 1. How long (since): picking a cover defaults state to its current state (e.g. open/closed), never "on"
  await fake.setState('cover.garage_door', 'open', { friendly_name: 'Garage Door' });
  // (under jitter the change reaches the board late: pick once it has, as a person would see it)
  await until(() => el(page, (b) => (b._hass.states['cover.garage_door'] || {}).state === 'open' || null), 10000);
  await el(page, (b) => b._twOpen({ goal: 'since' }));
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  const sinceState = await el(page, (b) => ({ state: b._tsw.spec.state, tpl: b._twMade().state }));
  check('0.19.2 How long defaults to the picked entity\'s current state instead of "on"',
    JSON.stringify(sinceState.state) === '["open"]' && sinceState.tpl.includes("selectattr('state', 'eq', 'open')"), sinceState);
  await el(page, (b) => b._closeModal());

  // 2. Explain formats raw TemplateState values into short "Friendly Name (state)" text
  const txVals = await el(page, (b) => ({
    single: b._txValue({ type: 'TemplateState', text: 'cover.garage_door = open' }),
    rawList: b._txValue({ type: 'list', text: '[<template TemplateState(<state cover.garage_door=open; current_position=100, friendly_name=Garage Door @ 2026-12-01T10:00:00+00:00>)>]' }),
    multi: b._txValue({ type: 'list', text: '[<template TemplateState(<state cover.garage_door=open; friendly_name=Garage Door>)>, <template TemplateState(<state light.bed_light=off; friendly_name=Bed Light>)>]' }),
  }));
  check('0.19.2 Explain formats TemplateState values cleanly as "Name (state)" instead of raw repr',
    txVals.single === 'Garage Door (open)' && txVals.rawList === 'Garage Door (open)'
    && /Garage Door \(open\), .* \(off\)/.test(txVals.multi) && !/TemplateState/.test(txVals.rawList), txVals);

  // 3. Entity pickers in Studio never use broken <datalist id="tw_ids"> and mount ha-selector when defined (surviving redraws)
  await el(page, (b) => b._twOpen({ goal: 'logic' }));
  const noDatalist = await el(page, (b) => ({
    datalists: b._$.page.querySelectorAll('datalist').length,
    listAttrs: b._$.page.querySelectorAll('[list]').length,
    slots: b._$.page.querySelectorAll('.selbox.twesel[data-tw-ent]').length,
  }));
  check('0.19.2 Template Studio uses .twesel selector slots with no broken datalist inputs',
    noDatalist.datalists === 0 && noDatalist.listAttrs === 0 && noDatalist.slots >= 1, noDatalist);
  const selMounted = await el(page, (b) => {
    if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {});
    b._twDraw();
    const s1 = b._$.page.querySelector('.twdlg .twesel[data-tw-ent="tw_cid_0"] ha-selector');
    if (!s1) return { mounted: false };
    s1.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'cover.garage_door' }, bubbles: true, composed: true }));
    b._twDraw();
    const s2 = b._$.page.querySelector('.twdlg .twesel[data-tw-ent="tw_cid_0"] ha-selector');
    return { mounted: true, isEntity: !!(s1.selector && 'entity' in s1.selector), keptAcrossDraw: s1 === s2, val: b._tsw.crows[0].id };
  });
  check('0.19.2 Studio mounts ha-selector ({ entity: {} }), handles value-changed, and preserves it across redraws',
    selMounted.mounted && selMounted.isEntity && selMounted.keptAcrossDraw && selMounted.val === 'cover.garage_door', selMounted);
  await el(page, (b) => b._closeModal());
  check('0.19.2 Studio polish: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Template Studio on the shared dialog: Guided or Custom is a segmented control, the questions are sections (no
// numbered circles), Copy YAML sits with the template it copies, the footer has two text buttons on the left and one
// primary that says why it's off
test('0.21.0 Template Studio: segmented mode, questions as sections, one primary with its reason', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 5000 });
  const look = () => el(page, (b) => {
    const d = b._$.page.querySelector('.twdlg'), go = d.querySelector('[data-act="tw-save"]');
    return {
      mode: (d.querySelector('.twmodebar [role="radiogroup"] [aria-checked="true"]') || {}).textContent,
      left: [...d.querySelectorAll('.dftl [data-act]')].map((x) => x.dataset.act),
      yamlInPane: !!d.querySelector('.twtplbox [data-act="tw-yaml"]'), yamlInFoot: !!d.querySelector('.dft [data-act="tw-yaml"]'),
      circles: d.querySelectorAll('.twnum').length, steps: [...d.querySelectorAll('.twout > li.fbsec > h4.twq')].length,
      off: go.disabled, why: (d.querySelector('#fbdlgwhy') || {}).textContent,
    };
  });
  const a = await look();
  check('0.21.0 Template Studio: Guided chosen in a segmented control; the questions are sections, no numbered circles', a.mode === 'Guided builder' && a.circles === 0 && a.steps >= 1, a);
  check('0.21.0 Template Studio: Explain and Try in sandbox on the footer\'s left; nothing made yet, Save is off and says why', a.left.join() === 'tw-explain,tw-sandbox' && a.off && /Answer the questions/.test(a.why), a);
  await el(page, (b) => b._twClosed());
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await until(() => el(page, (b) => (b._twMade && b._twMade()) || null), 8000);
  await page.waitForTimeout(300);
  const c = await look();
  check('0.21.0 Template Studio: once made, Copy YAML is with the template (not the footer) and Save says nothing against it', c.yamlInPane && !c.yamlInFoot && !c.off && c.why === '', c);
  check('0.21.0 Template Studio: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// 0.21.0 Explain on the shared dialog: its one primary edits the template (as Jinja here); a box's templates are tabs
test('0.21.0 Explain: one primary, that edits it', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const foot = () => el(page, (b) => { const d = b._$.modal.querySelector('.txdlg'); return { prim: [...d.querySelectorAll('.fbb-primary')].map((x) => x.dataset.act), left: [...d.querySelectorAll('.dftl [data-act]')].map((x) => x.dataset.act), close: !!d.querySelector('.dftr [data-act="modal-cancel"]') }; });
  await el(page, (b) => b._txOpen({}));
  await fbq(page, '.modal .txdlg').waitFor({ timeout: 5000 });
  const full = await foot();
  check('0.21.0 Explain: its one primary edits it as Jinja, with Copy the template and Close', full.prim.join() === 'tx-custom' && full.left.join() === 'tx-copy' && full.close, full);
  check('0.21.0 Explain: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

// (0.39.2) what the studio changed of an automation that is there is deployed from its function
async function deploy(page, fake, id) {
  const was = JSON.stringify(fake.autos[id]);
  await fbq(page, '.drawer [data-act="tune-save"]').click({ timeout: 10000 });
  await until(() => (JSON.stringify(fake.autos[id]) !== was ? true : null), 10000);
}
test('0.36.5 Template Studio replaces the template it was pointed at, found by what it says, never by its number', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  fake.autos[cfgId].actions.push({ action: 'light.turn_on', target: { entity_id: 'light.bed_light' }, data: { brightness: '{{ 10 }}' } });
  fake.autos[cfgId].actions.push({ action: 'light.turn_on', target: { entity_id: 'light.ceiling_lights' }, data: { brightness: '{{ 20 }}' } });
  delete fake.autoByEntity[autoKey];
  await el(page, (b) => b._store.changed('cfg:'));
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await el(page, async (b, k) => { const tw = b._tsw; tw.dest = 'automation'; tw.auto = k; tw.as = 'replace'; tw.autoCfg = (await b._twReadAutoCfg(k)).cfg; b._twDraw(); }, autoKey);
  const opts = await el(page, (b) => [...b._$.page.querySelectorAll('select[name="tw_place"] option')].map((o) => [o.value, o.textContent]));
  const pick = opts.find(([, t]) => /\{\{ 20 \}\}/.test(t));
  await fbq(page, '.twdlg select[name="tw_place"]').selectOption(pick[0]);
  // edited elsewhere after picking: an action put first, so every place moves down one
  fake.autos[cfgId].actions.unshift({ action: 'light.turn_on', target: { entity_id: 'light.kitchen_lights' }, data: { brightness: '{{ 30 }}' } });
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 10000);
  await deploy(page, fake, cfgId);
  const acts = fake.autos[cfgId].actions.map((a) => (a.data || {}).brightness).filter(Boolean);
  check('0.36.5 (D22) moved by an edit since, the template picked ({{ 20 }}) is the one replaced; the one now at its old place is untouched',
    acts.includes('{{ 30 }}') && acts.includes('{{ 10 }}') && !acts.includes('{{ 20 }}') && acts.length === 3, acts);
  check('0.36.5 nothing unknown asked', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test('0.37.0 Template Studio is a page: what is being made stays under a dialog and a redraw, its preview goes when it is left', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const C = require('../tpl/corpus.json');
  const garage = await openFn(page, /garage/i);
  const at = () => page.evaluate(() => location.pathname);
  await toTool(page, 'tw-open');
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
  const st = await el(page, (b) => ({ modal: b._$.modal.hidden, title: b._$.title.textContent.trim(), nav: (b._$.list.querySelector('.lnav [aria-current="page"]') || {}).textContent, cancel: b._$.page.querySelectorAll('[data-act="modal-cancel"]').length, save: b._$.page.querySelectorAll('.dft [data-act="tw-save"]').length, fn: b._tsw.fn }));
  check('0.37.0 Template Studio opens as a page at its own address: its name in the bar, its place marked, one primary in its foot and no Close',
    st.modal && st.title === 'Template Studio' && /Template Studio/.test(st.nav || '') && st.cancel === 0 && st.save === 1 && (await at()) === '/functions/-/studio', { st, at: await at() });
  check('0.37.0 ... and what it makes still goes into the function it was opened over', st.fn === garage, st.fn);
  // something being made (a template of its own, in Custom), with its preview's flow open
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="custom"]').click();
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(C.count_on);
  await until(() => el(page, (b) => (b._tsw && b._tsw.live && b._twMade()) || null), 10000);
  await until(() => Object.keys(fake._tplFlows || {}).length > 0 || null, 8000).catch(() => null);
  await el(page, (b) => { b._tsw.mark = 'mine'; b._$.page.querySelector('.twdlg').dataset.same = '1'; b._renderList(); b._aboutModal(); b._closeModal(); });
  const kept = await el(page, (b) => ({ mark: b._tsw && b._tsw.mark, mode: b._tsw && b._tsw.mode, same: (b._$.page.querySelector('.twdlg') || { dataset: {} }).dataset.same, flows: 0 }));
  check('0.37.0 the column drawn again, and a dialog opened and closed over it, leave what is being made and its page as they are',
    kept.mark === 'mine' && kept.mode === 'custom' && kept.same === '1' && Object.keys(fake._tplFlows || {}).length > 0, { kept, flows: Object.keys(fake._tplFlows || {}) });
  // Explain is a dialog over it; Back to the builder is the studio as it was
  await fbq(page, '.twdlg [data-act="tw-explain"]:not([disabled])').click();
  await fbq(page, '.modal .txdlg [data-act="tx-back"]').waitFor({ timeout: 8000 });
  check('0.37.0 Explain opens over the studio, which stays as it was under it', (await el(page, (b) => !!b._tx && b._tsw && b._tsw.mark === 'mine' && !!b._$.page.querySelector('.twdlg') && b._page && b._page.page === 'studio')));
  await fbq(page, '.modal .txdlg [data-act="tx-back"]').click();
  check('0.37.0 Back to the builder closes Explain: the same studio, nothing made again', (await el(page, (b) => !b._tx && b._$.modal.hidden && b._tsw && b._tsw.mark === 'mine' && b._$.page.querySelector('.twdlg').dataset.same === '1')));
  // leaving the page gives up the preview and what was being made; Back to its address is an empty studio
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  await until(() => Object.keys(fake._tplFlows || {}).length === 0 || null, 8000).catch(() => null);
  check('0.37.0 leaving the page gives up its preview\'s flow (rc2: what was being made is kept for coming back to)', (await el(page, (b) => b._tsw)) === null && Object.keys(fake._tplFlows || {}).length === 0, Object.keys(fake._tplFlows || {}));
  await page.goBack();
  await fbq(page, '.page .twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
  check('0.37.0 Back to its address is the studio with what was being made (rc2)', (await at()) === '/functions/-/studio' && (await el(page, (b) => b._tsw && b._tsw.mark === 'mine' && b._tsw.customState)) === C.count_on, await at());
  // the column's Template Studio is the same one while something is kept; Start over (the toast) empties it
  await fbq(page, '.lnav [data-act="go-home"]').click();
  await until(() => el(page, (b) => (b._page && b._page.page === 'home') || null), 5000);
  await toTool(page, 'tw-open');
  await fbq(page, '.page .twdlg textarea[name="tw_cstate"]').waitFor({ timeout: 8000 });
  const again = await el(page, (b) => b._tsw && b._tsw.mark);
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
  check('0.37.0 (rc2) the column opens the one kept; asked for anew, the studio is empty', again === 'mine' && (await el(page, (b) => b._tsw && !b._tsw.goal && !b._tsw.mark && b._twHeld === null)), again);
  // opened from a function's Recipes: the dialog that asked closes, and Back is that function as it was
  await openFn(page, /garage/i);
  await fbq(page, '.tools [data-act="add-menu"]').click(); await fbq(page, '.menu [data-act="recipes"]').click();
  await fbq(page, '.menu [data-act="rcp-gallery"]').click();
  await fbq(page, '.modal .rcpcard[data-kind="count"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  check('0.37.0 a goal picked in the Recipes gallery opens the studio\'s page on that goal, the gallery closed', (await el(page, (b) => b._$.modal.hidden && b._tsw.goal === 'count' && b._tsw.fn)) === garage && (await at()) === '/functions/-/studio', await at());
  await page.goBack();
  await until(() => el(page, (b, l) => (!b._page && b._data.ui.current === l && !!b._model) || null, garage), 8000).catch(() => null);
  check('0.37.0 ... and Back is the function it was opened from, its board as it was', (await at()) === '/functions/' + garage && (await el(page, (b) => !b._page && !b._tsw && b._$.page.hidden && !b._$.vp.inert)), await at());
  // saved: back on the board of the function it went into, the helper on it
  await el(page, (b, tpl) => b._twOpen({ custom: true, customState: tpl, name: 'FB37 lights on' }), C.count_on);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 10000).catch(() => null);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => (!b._page && !b._tsw) || null), 15000).catch(() => null);
  const saved = await el(page, (b) => ({ pg: b._page, cur: b._data.ui.current, node: !!(b._model && [...b._model.nodes.keys()].some((k) => /fb37_lights_on/.test(k))) }));
  check('0.37.0 saved, the studio\'s page is left for the board of the function it went into, the new helper on it', saved.pg === null && saved.cur === garage && (await at()) === '/functions/' + garage, { saved, at: await at() });
  // a reload on its address; a narrow board
  await page.goto('http://fake.ha/functions/-/studio');
  await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 10000 });
  check('0.37.0 a reload on its address opens the studio', (await el(page, (b) => b._page && b._page.page)) === 'studio' && (await at()) === '/functions/-/studio', await at());
  await page.setViewportSize({ width: 412, height: 844 });
  await el(page, (b) => { b._twGoal('yesno'); });
  await page.waitForTimeout(400);
  const ph = await el(page, (b) => { const pg = b._$.page, r = pg.getBoundingClientRect(), go = pg.querySelector('.dft [data-act="tw-save"]').getBoundingClientRect(); return { over: pg.scrollWidth - pg.clientWidth, go: go.bottom <= r.bottom + 1 && go.top >= r.top && go.right <= r.right + 1, scrolls: pg.scrollHeight > pg.clientHeight }; });
  check('0.37.0 at 412 px the studio fits across, the page scrolls, and Save stays in sight at its foot', ph.over <= 1 && ph.go && ph.scrolls, ph);
  check('0.37.0 nothing unknown asked (studio)', fake.unknown.length === 0, fake.unknown);
  await ctx.close();
});

test('0.37.0 Template Studio, mended: the template Explain was on is the one replaced; an unsaved template is kept; a new name is saved; what to look at in Custom Jinja', async ({ browser, fake }) => {
  const C = require('../tpl/corpus.json');
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const autoKey = await el(page, (b) => [...b._model.nodes.keys()].find((k) => k.startsWith('automation.')));
  const cfgId = fake.states.get(autoKey).attributes.id;
  fake.autos[cfgId].actions.push({ action: 'persistent_notification.create', data: { message: C.trap_attr_math } });
  fake.autos[cfgId].actions.push({ action: 'persistent_notification.create', data: { title: C.is_state_list } });
  delete fake.autoByEntity[autoKey];
  await el(page, (b) => b._store.changed('cfg:'));
  page.allowFail = [/render_template|templates are rendered/];

  // ---- Explain on one template of several (as Home health and Edit open it), then Edit as Jinja
  await el(page, (b, k) => b._txFromBox(k), autoKey);
  await until(() => el(page, (b) => (b._tx && b._tx.sources.length >= 2) || null), 8000);
  await el(page, (b, [k, t]) => { const one = b._tx.sources.find((s) => s.template === t); b._txOpen({ key: k, name: b._nameOf(k), sources: [one] }); }, [autoKey, C.is_state_list]);
  await fbq(page, '.txdlg [data-act="tx-custom"]').click();
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  await until(() => el(page, (b) => (b._tsw && b._tsw.autoCfg) || null), 8000);
  const at = await el(page, (b) => { const s = b._$.page.querySelector('select[name="tw_place"]'); return { picked: s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].textContent : '', of: b._tsw.placeOf && b._tsw.placeOf.template, why: b._$.page.querySelector('#fbdlgwhy').textContent }; });
  check('0.37.0 (rc2) from Explain on one template of several, the studio has that template picked to replace, not the automation\'s first',
    at.picked.includes("is_state('light.porch'") && at.of === C.is_state_list && at.why === '', at);
  await fbq(page, '.twdlg textarea[name="tw_cstate"]').fill(C.nested_fn);
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || (b._tsw && b._tsw.err) || null), 10000);
  await deploy(page, fake, cfgId);
  const acts = fake.autos[cfgId].actions.map((a) => a.data || {});
  check('0.37.0 (rc2) ... and Save replaces it at once, with nothing to pick again; the other template is as it was',
    acts.some((d) => d.title === C.nested_fn) && acts.some((d) => d.message === C.trap_attr_math) && !(await el(page, (b) => b._tsw && b._tsw.err)), { acts, err: await el(page, (b) => b._tsw && b._tsw.err) });

  // ---- Custom Jinja: what to look at is set out as in Explain; a label beside its box; a failed save looks like one
  await openFn(page, /garage/i);
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.trap_attr_math);
  await fbq(page, '.twdlg .txtrap').first().waitFor({ timeout: 8000 });
  const look = await el(page, (b) => {
    const p = b._$.page, trap = p.querySelector('.txtrap'), sev = trap.querySelector('.txsev'), lab = p.querySelector('input[name="tw_cyaml"]').closest('label');
    b._tsw.err = 'Not saved'; b._twDraw();
    const aval = p.querySelector('.aval');
    return { border: getComputedStyle(trap).borderTopStyle, sev: getComputedStyle(sev).color, text: getComputedStyle(trap.lastElementChild).color, said: trap.textContent, dir: getComputedStyle(lab).flexDirection, err: getComputedStyle(aval).color, q: getComputedStyle(p.querySelector('.twq')).color };
  });
  check('0.37.0 (rc2) Custom Jinja\'s traps are boxed and colored as Explain\'s are (an attribute in a sum is one of them)', look.border === 'solid' && look.sev !== look.text && /gives none while/.test(look.said), look);
  check('0.37.0 (rc2) a checkbox sits beside its words, and a failed save is in the error color', look.dir === 'row' && look.err !== look.q, look);

  // ---- an unsaved template is kept: across Try in sandbox (with a way back), and across another page
  await el(page, (b) => b._twOpen({ goal: 'value' }));
  await el(page, (b) => { b._twSet((s) => { s.src = { by: 'entity', id: 'cover.garage_door' }; s.combine = 'text'; }); b._tsw.name = 'Draft door words'; b._twDraw(); });
  await until(() => el(page, (b) => !!b._twMade() || null), 5000);
  const flat = await el(page, (b) => ({ sh: b._$.page.scrollHeight, ch: b._$.page.clientHeight, done: b._$.page.querySelectorAll('.twdone').length }));
  check('0.37.0 (rc2) the page is as tall as its frame: the marks for answered questions don\'t stretch it', flat.done > 1 && flat.sh <= flat.ch + 1, flat);
  await fbq(page, '.twdlg [data-act="tw-sandbox"]').click();
  await until(() => el(page, (b) => (b._sbxOn() && b._sbx.eng) || null), 10000);
  const inSbx = await el(page, (b) => ({ page: !!b._page, back: !!b._$.drawer.querySelector('.dhead [data-act="go-back"]'), held: !!b._twHeld }));
  if (inSbx.back) await fbq(page, '.drawer .dhead [data-act="go-back"]').click(); else await el(page, (b) => { b._closeDrawer(); b._showPage({ page: 'studio', parts: [] }); });
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  const backAt = await el(page, (b) => ({ name: b._tsw.name, id: b._tsw.spec && b._tsw.spec.src.id, combine: b._tsw.spec && b._tsw.spec.combine, sbx: b._sbxOn() }));
  check('0.37.0 (rc2) Try in sandbox keeps the template: the sandbox has a way back, and the studio is as it was left',
    !inSbx.page && inSbx.back && inSbx.held && backAt.name === 'Draft door words' && backAt.id === 'cover.garage_door' && backAt.combine === 'text' && !backAt.sbx, { inSbx, backAt });
  await el(page, (b) => b._showPage({ page: 'home', parts: [] }));
  await el(page, (b) => b._showPage({ page: 'studio', parts: [] }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  const again = await el(page, (b) => ({ name: b._tsw.name, toast: (b._$.toast && b._$.toast.textContent) || '' }));
  // (0.39.0b16) the sandbox takes a while to be up, and they were back in the studio by then: a jitter run had its message in place of the one with Start over
  const late = await el(page, async (b) => {
    let go = null;
    b._openSandbox = () => new Promise((r) => { go = r; });
    const said = b._twSandbox();
    for (let i = 0; i < 500 && !go; i++) await new Promise((r) => setTimeout(r, 10));
    b._showPage({ page: 'studio', parts: [] });
    delete b._openSandbox;
    if (go) go();
    await said;
    return { asked: !!go, sbx: !!b._sbxOn(), toast: (b._$.toast && b._$.toast.textContent) || '' };
  });
  check('0.39.0b16 back in the studio before the sandbox was up: nothing is said of the sandbox any more', late.asked && !late.sbx && !/to the Sandbox/.test(late.toast), late);
  await el(page, (b) => b._twOpen({}));
  const fresh = await el(page, (b) => ({ spec: b._tsw.spec, held: b._twHeld }));
  check('0.37.0 (rc2) ... and across another page, with Start over; asked for anew, the studio is empty',
    again.name === 'Draft door words' && /unsaved template is back/.test(again.toast) && /Start over/.test(again.toast) && fresh.spec === null && fresh.held === null, { again, fresh });

  // ---- a helper's new name is saved with its Update
  await el(page, (b) => b._twOpen({ goal: 'yesno' }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Garage door open');
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  const madeId = 'binary_sensor.garage_door_open';
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, madeId), 15000);
  const held0 = await el(page, (b) => b._twHeld);
  await el(page, (b, k) => b._twFromHelper({ key: k, name: 'Garage door open' }), madeId);
  await until(() => el(page, (b) => (b._tsw && b._tsw.key && b._tsw.on) || null), 8000);
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Garage is open');
  await until(() => fbq(page, '.twdlg [data-act="tw-save"]').isEnabled().then((x) => x || null), 8000);
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => el(page, (b) => b._$.page.hidden || null), 15000);
  await fbq(page, '.drawer [data-act="tune-save"]').click();
  await until(() => el(page, (b) => !b._tune.drafts.size || null), 10000);
  const named = await el(page, async (b, k) => { await b._regNow(); return (b._entMap.get(k) || {}).name; }, madeId);
  await el(page, (b) => b._undo());
  await until(() => el(page, async (b, k) => { await b._regNow(); return (b._entMap.get(k) || {}).name !== 'Garage is open' || null; }, madeId), 10000);
  check('0.37.0 (rc2) a saved studio leaves nothing kept; a helper\'s new name is saved with its Update, and Undo takes it back', held0 === null && named === 'Garage is open', { held0, named });
  // ---- a template helper's Edit tab leads to the studio
  await el(page, (b, k) => { b._select(k); return b._openTune(b._model.nodes.get(k)); }, madeId);
  const link = await until(() => el(page, (b) => { const x = b._$.drawer.querySelector('.tune .ttpl'); return x ? [...x.querySelectorAll('[data-act]')].map((y) => y.dataset.act) : null; }), 10000).catch(() => null);
  if (link) await fbq(page, '.drawer .tune .ttpl [data-act="tw-from-box"]').click();
  await until(() => el(page, (b, k) => (b._tsw && b._tsw.key === k && b._page && b._page.page === 'studio') || null, madeId), 10000).catch(() => null);
  check('0.37.0 (rc2) a template helper\'s Edit tab has the way to Template Studio and to Explain, above Home Assistant\'s own form',
    JSON.stringify(link) === JSON.stringify(['tw-from-box', 'ts-inspect']) && (await el(page, (b, k) => !!b._tsw && b._tsw.key === k && b._tsw.goal === 'yesno', madeId)), link);
  await el(page, (b) => { if (b._page) b._pageToBoard(); });
  check('0.37.0 (rc2) nothing unknown asked', fake.unknown.length === 0, { unknown: fake.unknown });
  await ctx.close();
});

test('0.37.0 Template Studio on a phone: the live value stays in sight while the questions scroll', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser, { mobile: true });
  await openFn(page, /garage/i);
  page.allowFail = [/render_template|templates are rendered|start_preview|template preview/];
  await el(page, (b) => b._twOpen({ goal: 'count' }));
  await el(page, (b) => { b._twSet((s) => { s.src = { by: 'domain', domain: 'light' }; }); });
  await until(() => el(page, (b) => !!b._twMade() || null), 5000);
  const m = await el(page, async (b) => {
    const p = b._$.page, now = p.querySelector('.twnowbox');
    const tall = p.scrollHeight > p.clientHeight + 200;
    p.scrollTop = 600;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = now.getBoundingClientRect(), pr = p.getBoundingClientRect();
    return { tall, top: Math.round(r.top - pr.top), bottom: Math.round(r.bottom - pr.top), scrolled: p.scrollTop, head: getComputedStyle(now.querySelector('.tsphead')).display, h: Math.round(r.height) };
  });
  check('0.37.0 (rc2) on a phone the value is pinned to the top of the page as it scrolls, as one slim bar',
    m.tall && m.scrolled > 300 && m.top >= -1 && m.top <= 2 && m.bottom > 20 && m.head === 'none', m);
  await ctx.close();
});

test('0.37.0 Template Studio, wider: Explain beside Custom Jinja with its fixes, the goals in groups, the helper made for a goal, back to the questions, values typed for a run, Home Assistant\'s pickers', async ({ browser, fake }) => {
  const C = require('../tpl/corpus.json'), PRESETS = require('../tpl/presets.json');
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  page.allowFail = [/render_template|templates are rendered|start_preview|template preview/];

  // ---- the goals under what they give
  await el(page, (b) => b._twOpen({}));
  await fbq(page, '.page .twdlg .twgoal').first().waitFor({ timeout: 8000 });
  const groups = await el(page, (b) => [...b._$.page.querySelectorAll('.twdlg .twgg')].map((g) => [g.querySelector('.twggh').textContent, g.querySelectorAll('.twgoal').length]));
  check('0.37.0 (rc2) the fourteen goals are four short lists, by what they give', JSON.stringify(groups) === JSON.stringify([['Yes or no', 4], ['A number', 3], ['Words', 3], ['A time', 4]]), groups);

  // ---- Custom Jinja: what Explain says of it, beside it, with the fix
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.trap_attr_math);
  await fbq(page, '.twdlg .txin [data-act="tw-fix"]').first().waitFor({ timeout: 8000 }).catch(() => null);
  const side = await el(page, (b) => { const p = b._$.page.querySelector('.twdlg .txin'); if (!p) return {}; return { sum: (p.querySelector('.txsum') || {}).textContent || '', steps: p.querySelectorAll('.txsteps li').length, traps: b._tsw.cx.traps.filter((t) => t.id === 'attr_math').length, twice: !!b._$.page.querySelector('.twdlg .twtplbox .twcode'), left: b._$.page.querySelectorAll('.twdlg .twout .txtrap').length }; });
  check('0.37.0 (rc2) Custom Jinja has Explain beside it (the sentence, each step, what to look at), not the template written out again',
    /color_temp attribute of .* divided by 2/.test(side.sum) && side.steps >= 1 && side.traps === 1 && !side.twice && side.left === 0, side);
  if (side.sum) await fbq(page, '.twdlg .txin [data-act="tw-fix"]').first().click();
  await until(() => el(page, (b, t) => (b._tsw.customState === t && b._tsw.cx.parsed && b._tsw.cx.parsed.source === t) || null, C.attr_math_fixed), 8000).catch(() => null);
  const fixed = await el(page, (b) => ({ state: b._tsw.customState, traps: !b._tsw.cx ? -1 : b._tsw.cx.traps.filter((t) => t.id === 'attr_math').length, box: b._$.page.querySelector('.twdlg textarea[name="tw_cstate"]').value }));
  check('0.37.0 (rc2) ... and a trap\'s fix is made to the template being written, in its box too', fixed.state === C.attr_math_fixed && fixed.traps === 0 && fixed.box === C.attr_math_fixed, fixed);

  // ---- back to the questions: with what was written when they make it; else it stays Jinja, and says so
  const spec = PRESETS.count_open_label.spec;
  const text = await el(page, (b, sp) => { b._twOpen({ spec: sp }); return b._twMade().state; }, spec);
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), text);
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await until(() => el(page, (b) => (b._tsw.mode === 'guided' && !!b._tsw.goal) || null), 8000).catch(() => null);
  const read = await el(page, (b) => ({ mode: b._tsw.mode, goal: b._tsw.goal, by: b._tsw.spec && b._tsw.spec.src.by, id: b._tsw.spec && b._tsw.spec.src.id }));
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t }), C.namespace);
  await fbq(page, '.twdlg [data-act="tw-mode"][data-v="guided"]').click();
  await until(() => el(page, (b) => /still under Custom Jinja/.test((b._$.toast || {}).textContent || '') || null), 8000).catch(() => null);
  const stays = await el(page, (b) => ({ mode: b._tsw.mode, kept: b._tsw.customState, toast: (b._$.toast || {}).textContent || '' }));
  check('0.37.0 (rc2) Guided builder from Custom Jinja reads the template into answers when the questions make it; one they don\'t is kept under Custom Jinja, and says so',
    read.mode === 'guided' && read.goal === 'count' && read.by === 'label' && read.id === 'windows' && stays.mode === 'guided' && stays.kept === C.namespace && /still under Custom Jinja/.test(stays.toast), { read, stays });

  // ---- Explain: what only a run gives it, typed
  await el(page, (b) => { if (b._page) b._pageToBoard(); });
  await el(page, (b, t) => b._txOpen({ template: t }), C.trigger);
  await fbq(page, '.txdlg .txneed [data-act="tx-vars-type"]').waitFor({ timeout: 8000 });
  const need0 = await el(page, (b) => ({ needs: b._tx.ex.needs, said: b._$.modal.querySelector('.txneed').textContent, run: !!b._$.modal.querySelector('[data-act="tx-vars-run"]'), probe: JSON.stringify(b._tx.ex.steps).includes('"run":true') }));
  await fbq(page, '.txdlg .txneed [data-act="tx-vars-type"]').click();
  await fbq(page, '.txdlg textarea[name="txvars"]').waitFor({ timeout: 5000 });
  const start = await fbq(page, '.txdlg textarea[name="txvars"]').inputValue();
  await fbq(page, '.txdlg textarea[name="txvars"]').fill('{ "trigger": { "to_state": { "state": "open" } } }');
  await until(() => el(page, (b) => (b._tx.vars && b._tx.vars.trigger && !JSON.stringify(b._tx.ex.steps).includes('"run":true')) || null), 8000).catch(() => null);
  const need1 = await el(page, (b) => ({ vars: b._tx.vars, note: b._$.modal.querySelector('.txneed').textContent, run: JSON.stringify(b._tx.ex.steps).includes('"run":true') }));
  check('0.37.0 (rc2) Explain says what a template needs from a run (trigger), and takes values typed for it: its steps are then worked out',
    JSON.stringify(need0.needs) === '["trigger"]' && /It reads trigger/.test(need0.said) && !need0.run && need0.probe && /"to_state"/.test(start)
    && need1.vars.trigger.to_state.state === 'open' && /Using the values you typed/.test(need1.note) && !need1.run, { need0, start, need1 });
  await el(page, (b) => b._closeModal());

  // ---- Home Assistant's own pickers once it has them (a stand-in here): nothing it says before it's touched is an answer
  await page.evaluate(() => { if (!customElements.get('ha-selector')) customElements.define('ha-selector', class extends HTMLElement {}); });
  await el(page, (b) => b._twOpen({ goal: 'number' }));
  await el(page, (b) => b._twBy('entities'));
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_pick_many"] ha-selector') || null), 8000).catch(() => null);
  const pk = await el(page, (b) => {
    const box = b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_pick_many"]'), sel = box && box.firstElementChild;
    if (!sel) return null;
    const say = (v) => sel.dispatchEvent(new CustomEvent('value-changed', { detail: { value: v }, bubbles: true, composed: true }));
    say(['sensor.a']);
    const early = JSON.stringify(b._tsw.spec.src.ids);
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const given = ['counter.filter_countdown', 'input_number.garage_minutes'];
    say(given);
    given.push('x.mutated');
    return { selector: sel.selector, early, ids: b._tsw.spec.src.ids, chips: b._$.page.querySelectorAll('.twdlg [data-act="tw-ent"]').length };
  });
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .twbetter') || null), 5000).catch(() => null);
  const better = await el(page, (b) => { const x = b._$.page.querySelector('.twdlg .twbetter [data-act="tw-better"]'); return x ? x.dataset.v : null; });
  check('0.37.0 (rc2) entities are picked in Home Assistant\'s picker: what it says before it is touched is no answer, after it is, kept as a copy',
    !!pk && pk.selector.entity.multiple === true && pk.early === '[]' && JSON.stringify(pk.ids) === JSON.stringify(['counter.filter_countdown', 'input_number.garage_minutes']) && pk.chips === 0, pk);
  check('0.37.0 (rc2) a number from several sensors: Home Assistant has a helper made for that, said with the way to it', better === 'min_max', better);
  // Custom Jinja, trigger-based: Home Assistant's own trigger editor, any trigger it has
  await el(page, (b, t) => b._twOpen({ custom: true, customState: t, customYaml: true }), C.attr_math_fixed);
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_trigs"] ha-selector') || null), 8000).catch(() => null);
  const tr = await el(page, (b) => {
    const box = b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_trigs"]'), sel = box && box.firstElementChild;
    if (!sel) return null;
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    sel.dispatchEvent(new CustomEvent('value-changed', { detail: { value: [{ trigger: 'zone', entity_id: 'person.a', zone: 'zone.home', event: 'enter' }] }, bubbles: true, composed: true }));
    return { selector: sel.selector, made: b._twMade().triggers, yaml: b._twHelper().yaml };
  });
  check('0.37.0 (rc2) Custom Jinja, trigger-based: the triggers are Home Assistant\'s own editor\'s, written into the YAML as it gave them',
    !!tr && !!tr.selector.trigger && tr.made.length === 1 && tr.made[0].trigger === 'zone' && /trigger: zone/.test(tr.yaml) && /zone: zone\.home/.test(tr.yaml), tr);
  // a switch's action: an entity and its action, or Home Assistant's own action editor for more steps
  await el(page, (b) => { b._twOpen({ goal: 'above' }); b._twSet((s) => { s.src = { by: 'entity', id: 'counter.filter_countdown' }; }); b._twAct2('kind', { dataset: { v: 'switch' } }); b._twActSet('turn_on', 'id', 'input_boolean.filter_due'); });
  await fbq(page, '.twdlg [data-act="tw-act-steps"][data-v="turn_on"]').waitFor({ timeout: 8000 });
  await fbq(page, '.twdlg [data-act="tw-act-steps"][data-v="turn_on"]').click();
  await until(() => el(page, (b) => !!b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_araw_turn_on"] ha-selector') || null), 8000).catch(() => null);
  const ac = await el(page, (b) => {
    const box = b._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_araw_turn_on"]'), sel = box && box.firstElementChild;
    if (!sel) return null;
    const first = JSON.parse(JSON.stringify(sel.value || null));
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    sel.dispatchEvent(new CustomEvent('value-changed', { detail: { value: [...(first || []), { delay: '00:00:05' }] }, bubbles: true, composed: true }));
    return { selector: sel.selector, first, flow: b._twHelper().flow.turn_on };
  });
  check('0.37.0 (rc2) More steps on an action opens Home Assistant\'s action editor on what the entity and its action made; its steps are the helper\'s',
    !!ac && !!ac.selector.action && Array.isArray(ac.first) && ac.first.length === 1 && /input_boolean\.turn_on/.test(JSON.stringify(ac.first)) && ac.flow.length === 2 && ac.flow[1].delay === '00:00:05', ac);
  check('0.37.0 (rc2) nothing unknown asked', fake.unknown.length === 0, { unknown: fake.unknown });
  await ctx.close();
});

// 0.37.0 (seen on the oldest Home Assistant the board supports): Custom Jinja's list of functions is the catalogue's,
// made from the newest Home Assistant, so it offered functions an older one doesn't have
test('0.37.0 Template Studio: Custom Jinja lists the functions this Home Assistant has, not all the newest has', async ({ browser, fake }) => {
  fake.tplLacks = ['merge_response', 'floors'];
  const C = require('../tpl/corpus.json');
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  await el(page, (b, tpl) => b._twOpen({ custom: true, customState: tpl }), C.count_on);
  const opts = await until(() => el(page, (b) => { const s = b._$.page.querySelector('select[name="tw_snip"]'); const o = s ? [...s.options].map((x) => x.textContent) : []; return b._tsw && b._tsw.env && o.length > 10 ? o : null; }), 10000).catch(() => null);
  check('0.37.0 Custom Jinja\'s list leaves out what this Home Assistant\'s templates don\'t have, and keeps the rest', !!opts && !opts.includes('merge_response()') && !opts.includes('floors()') && opts.includes('states()') && opts.includes('areas()'), opts && opts.slice(0, 40));
  check('0.37.0 nothing unknown asked (Custom Jinja\'s list)', fake.unknown.length === 0, fake.unknown);
  check('0.37.0 no errors (Custom Jinja\'s list)', page.logs.length === 0, page.logs);
  await ctx.close();
});

test('0.37.1b5 Template Studio: "Keep another entity\'s value" with no entity makes nothing', async ({ browser }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const r = await el(page, (b) => {
    b._tsw = { mode: 'guided', remKeep: 'value', spec: { src: { by: 'entity', id: 'binary_sensor.movement_backyard' }, combine: 'remember', keep: 'time' } };
    const none = b._twMade();
    b._tsw.remKeep = null;
    const time = b._twMade();
    b._tsw = null;
    return { none, time: !!(time && /now\(\)/.test(time.state)) };
  });
  check('0.37.1b5 Template Studio: "Keep another entity\'s value" picked with no entity makes nothing (a timestamp sensor was saved); "the time" still makes one', r.none === null && r.time, r);
  await ctx.close();
});

// (0.37.2) a real Home Assistant's CI: the studio opened again while the last save was still labelling its helper; that
// save then took the person off the new one (its page went back to the board)
test('0.37.2 Template Studio: a save that ends after the studio was opened again leaves the new one where it is', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  await openFn(page, /garage/i);
  const fill = async (name) => {
    await el(page, (b) => b._twOpen({ goal: 'yesno' }));
    await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
    await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
    await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
    await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
    await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
    await fbq(page, '.twdlg [data-act="tw-state"][data-st="on"]').click();
    await fbq(page, '.twdlg [data-act="tw-missing"][data-m="unavailable"]').click();
    await fbq(page, '.twdlg input[name="tw_name"]').fill(name);
  };
  await fill('Studio late save');
  // the label's write held until released (as a slow Home Assistant would)
  let release;
  fake.gates = { 'config/entity_registry/update': new Promise((ok) => { release = ok; }) };
  // (0.38.0rc24) this save's own write, not one the import made before it
  const before = fake.calls.length;
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  await until(() => fake.calls.slice(before).some((c) => c.kind === 'ws' && c.type === 'config/entity_registry/update') || null, 10000);
  const first = await el(page, (b) => b._tsw);
  await el(page, (b) => b._twOpen({ goal: 'logic' }));
  await fbq(page, '.page .twdlg').waitFor({ timeout: 8000 });
  release();
  fake.gates = {};
  await until(() => el(page, (b) => (b._recs.size === 0 && !b._busy) || null), 10000).catch(() => null);
  await fake.idle(800);
  const now = await el(page, (b) => ({ page: b._page && b._page.page, goal: b._tsw && b._tsw.goal, field: !!b._$.page.querySelector('.twdlg') }));
  const made = fake.labels && [...fake.entities.values()].find((e) => /studio_late_save/.test(e.entity_id));
  // (0.38.0rc24) and a studio opened while the save was still at its first wait: the one saved is the one whose Save
  // was pressed (read after that wait, the new studio was saved under its own name instead)
  await fill('Studio first one');
  const can = await until(() => el(page, (b) => !!b._twMade() || null), 5000).catch(() => null);
  const nb = fake.calls.length;
  await el(page, (b) => { const p1 = b._twSave(); b._twOpen({ goal: 'logic' }); b._tsw.name = 'Studio other one'; return p1.then(() => true, () => false); });
  await until(() => el(page, (b) => (b._recs.size === 0) || null), 10000).catch(() => null);
  await fake.idle(800);
  const ids = [...fake.entities.keys()].filter((k) => /studio_(first|other)_one/.test(k));
  check('0.38.0rc24 Template Studio: a studio opened while a save is at its first wait isn\'t the one saved; the one whose Save was pressed is', !!can && ids.length === 1 && /studio_first_one/.test(ids[0]), { can, ids, calls: fake.calls.slice(nb).map((c) => c.type).slice(0, 8) });
  check('0.37.2 Template Studio: a save that ends after the studio was opened again leaves the new one where it is (the helper made and labelled all the same)', now.page === 'studio' && now.goal === 'logic' && now.field && !!made && (made.labels || []).length > 0, { now, made: made && made.labels, first: !!first });
  await ctx.close();
});

test('0.37.1 a third review: a new template helper registered late never gives its label and spec to an older one of its name', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const OLD = 'binary_sensor.boiler';
  fake.entities.set(OLD, { entity_id: OLD, id: 'fbidboiler', platform: 'template', unique_id: 'oldentry', labels: [], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: 'Boiler', icon: null, categories: {}, config_entry_id: 'oldentry', has_entity_name: false, entity_category: null, options: {} });
  await fake.setState(OLD, 'off', { friendly_name: 'Boiler' });
  await el(page, (b) => { b._store.changed('reg'); return b._loadRegistries(); });
  // Home Assistant registers the new one's entity late (after the studio stops looking)
  const orig = fake.api.bind(fake);
  let late = null;
  fake.api = async (method, p, body) => {
    const r = await orig(method, p, body);
    if (method === 'POST' && /flow\/tplflow_/.test(p) && r && r.type === 'create_entry') {
      const e = [...fake.entities.values()].find((x) => x.config_entry_id === r.result.entry_id);
      late = { e, s: fake.states.get(e.entity_id) };
      fake.entities.delete(e.entity_id); fake.states.delete(e.entity_id);
      await fake.push();
      setTimeout(async () => { fake.entities.set(late.e.entity_id, late.e); fake.states.set(late.e.entity_id, late.s); await fake.push(); await fake.emit('entity_registry_updated', { action: 'create', entity_id: late.e.entity_id }); }, 14000);  // (0.38.0rc24: was 9 s, 3 s after the board stops looking; a look begun late under load found it)
    }
    return r;
  };
  await el(page, (b) => b._twOpen({ goal: 'yesno', fn: b._data.ui.current }));
  await fbq(page, '.twdlg [data-act="tw-by"][data-by="entities"]').click();
  await fbq(page, '.twdlg input[name="tw_eflt"]').fill('cover.garage_door');
  await fbq(page, '.twdlg [data-act="tw-ent"][data-k="cover.garage_door"]').click();
  await fbq(page, '.twdlg input[name="tw_state_add"]').fill('open');
  await fbq(page, '.twdlg input[name="tw_state_add"]').press('Enter');
  await fbq(page, '.twdlg input[name="tw_name"]').fill('Boiler');
  await fbq(page, '.twdlg [data-act="tw-save"]').click();
  const said = await toastSaid(page, /hasn't registered/, 25000);
  const now1 = await el(page, (b, [l, k]) => ({ labels: (b._entMap.get(k) || {}).labels || [], spec: !!((b._data.layouts[l] || {}).builders || {})[k] }), [garage, OLD]);
  check('0.37.1 a third review (18): registered late, the older "Boiler" gets neither the label nor the spec (it got both), and it is said', !!said && !now1.labels.includes(garage) && !now1.spec && !!late, { said, now1 });
  const NEW = late && late.e.entity_id;
  const got = await until(() => el(page, (b, [l, k]) => (((b._entMap.get(k) || {}).labels || []).includes(l) && ((b._data.layouts[l] || {}).builders || {})[k] ? true : null), [garage, NEW]), 30000).catch(() => false);
  const old2 = await el(page, (b, k) => (b._entMap.get(k) || {}).labels || [], OLD);
  check('0.37.1 a third review (18): ... once registered, the new one gets them, and the older one still has none', got === true && !old2.includes(garage), { NEW, got, old2 });
  await ctx.close();
});

test.afterAll(() => done());
