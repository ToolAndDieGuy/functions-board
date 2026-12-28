// The board in Home Assistant (0.38.0, step 3) on the test Home Assistant's garage: the function is a device with
// its entities; Home Assistant makes a version active through its Version select (as a dashboard would, over the
// API) and from an automation (an action), pauses and resumes it through its Pause switch; and the board then finds
// nothing left to do: the version Home Assistant made active is the one it shows as active, with no unsaved changes.
//   FB_SUITE=entities npx playwright test -c tests/playwright.config.js
const { BASE, session, ws, svc, fbq, board, ready, until, suite, openFn, reset, importAll } = require('./lib');
const { test } = require('./fixtures');
const { check, done } = suite('entities');
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b), [method, p, body]);
const state = (page, id) => page.evaluate((x) => document.querySelector('home-assistant').hass.states[x] || null, id);
const LEFT = 'automation.garage_left_open', LEFT_ID = '2002';

const action = (page, service, data) => ws(page, { type: 'call_service', domain: 'functions_board', service, service_data: data, return_response: true }).then((r) => r && r.response);
const alias = async (page) => (await api(page, 'GET', `config/automation/config/${LEFT_ID}`)).alias;

test('entities', async ({ browser }) => {
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1500, height: 900 } });
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);
  await importAll(page);
  await page.goto(BASE + '/functions');
  await fbq(page, '.page .hcard, .nodes .node').first().waitFor({ timeout: 20000 });
  await openFn(page, /garage/i);
  const label = await el(page, (b) => b._data.ui.current);
  const original = await api(page, 'GET', `config/automation/config/${LEFT_ID}`);

  // the function's device and entities, made by the integration once it is a function
  const mine = async () => (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => e.platform === 'functions_board' && e.unique_id.startsWith(`fn_${label}_`));
  await until(async () => (await mine()).length === 14 || null, 15000);
  const ids = Object.fromEntries((await mine()).map((e) => [e.unique_id.slice(`fn_${label}_`.length), e.entity_id]));
  const dev = (await ws(page, { type: 'config/device_registry/list' })).find((d) => d.identifiers.some(([dom, x]) => dom === 'functions_board' && x === `fn_${label}`));
  check('0.38.0 a function is a device of its own, with its entities, ids from its name', !!dev && /garage/i.test(dev.name) && /^select\.garage.*_version$/.test(ids.version) && ['pause', 'go_back', 'status', 'problem', 'changed', 'last_run', 'parked', 'changes', 'automations_on', 'running'].every((k) => ids[k]), { dev: dev && dev.name, ids });
  {
    // (0.39.0) what it did today, as two counts Home Assistant keeps long-term statistics of
    const st = async (k) => ids[k] && (await api(page, 'GET', `states/${ids[k]}`));
    const rt = await st('runs_today'), ft = await st('failed_today');
    check('0.39.0 each function has Runs today and Failed runs today: counts from 0, which Home Assistant keeps statistics of', !!rt && !!ft && /^\d+$/.test(rt.state) && /^\d+$/.test(ft.state) && rt.attributes.state_class === 'total_increasing' && ft.attributes.state_class === 'total_increasing' && 'failed' in rt.attributes, { ids: [ids.runs_today, ids.failed_today], rt, ft });
  }
  check('0.38.0 ... its link opens its board', dev && dev.configuration_url === `homeassistant://functions/${label}`, dev && dev.configuration_url);

  // two versions saved by the action, the automation changed between them
  const before = await action(page, 'save_version', { function: label, name: 'Before' });
  await api(page, 'POST', `config/automation/config/${LEFT_ID}`, Object.assign({}, original, { alias: 'Garage: left open (later)' }));
  await until(async () => (await alias(page)) === 'Garage: left open (later)' || null, 8000);
  const after = await action(page, 'save_version', { function: label, name: 'After' });
  check('0.38.0 save_version saves it and answers its id', !!before.version_id && !!after.version_id && after.name === 'After', { before, after });
  await until(async () => { const s = await state(page, ids.version); return (s && s.state === 'After' && s.attributes.options.join() === 'Before,After') || null; }, 15000);
  check('0.38.0 the Version select: the versions saved, and the one it is', true);

  // a dry run changes nothing
  const dry = await action(page, 'make_version_active', { function: label, version: 'Before', dry_run: true });
  check('0.38.0 a dry run says what it would write, and changes nothing', dry.would.write.length === 1 && dry.refused === null && (await alias(page)) === 'Garage: left open (later)', dry);

  // through the API, as a dashboard would: the select
  await svc(page, 'select', 'select_option', { entity_id: ids.version, option: 'Before' });
  await until(async () => (await alias(page)) === original.alias || null, 15000);
  await until(async () => { const s = await state(page, ids.version); const c = await state(page, ids.changed); return (s && s.state === 'Before' && c && c.state === 'off') || null; }, 30000);
  const ev = await state(page, ids.changes);
  check('0.38.0 Home Assistant makes a version active through the select: written, shown, not changed since', (ev && ev.attributes.event_type) === 'version_made_active' && ev.attributes.version === 'Before', ev && ev.attributes);

  // from an automation: an action, set off by an event
  await api(page, 'POST', 'config/automation/config/fbent1', { alias: 'Entities test: switch the garage', triggers: [{ trigger: 'event', event_type: 'fb_entities_test' }], actions: [{ action: 'functions_board.make_version_active', data: { function: label, version: 'After' } }] });
  await until(() => state(page, 'automation.entities_test_switch_the_garage'), 10000);
  await api(page, 'POST', 'events/fb_entities_test', {});
  await until(async () => (await alias(page)) === 'Garage: left open (later)' || null, 20000);
  await until(async () => { const s = await state(page, ids.version); const c = await state(page, ids.changed); return (s && s.state === 'After' && c && c.state === 'off') || null; }, 30000);
  check('0.38.0 ... and from an automation, by its action', true);

  // the board finds nothing left: the version Home Assistant made active is the active one, no unsaved changes
  if ((await el(page, (b) => b._lensOf && b._lensOf())) !== 'versions') await fbq(page, '.tools [data-act="lens"][data-v="versions"]').click();
  await fbq(page, '.drawer .vlist .vrow').first().waitFor({ timeout: 20000 });
  // (the version a function is, at the top and marked active; "Changed since it was saved" is there instead when it is no version)
  const rows = async () => el(page, (b) => [...b._$.drawer.querySelectorAll('.vlist .vrow')].map((r) => ({ name: (r.querySelector('.vh b') || {}).textContent, on: r.classList.contains('on'), top: r.classList.contains('top') })));
  await until(async () => (await rows()).some((r) => r.name === 'After' && r.on && r.top) || null, 15000);
  const list = await fbq(page, '.drawer .vlist').textContent();
  check('0.38.0 the board then finds nothing left to do: After is the active version, nothing unsaved', !/Changed since it was saved/.test(list) && (await rows()).filter((r) => r.on).map((r) => r.name).join() === 'After', { rows: await rows() });

  // Pause and Resume through the switch: the board's own
  const autos = (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => e.labels.includes(label) && e.entity_id.startsWith('automation.') && !e.disabled_by).map((e) => e.entity_id);
  await svc(page, 'switch', 'turn_on', { entity_id: ids.pause });
  await until(async () => { const s = await state(page, ids.pause); return (s && s.state === 'on') || null; }, 10000);
  const pauseNow = async () => (await ws(page, { type: 'functions_board/pause_state' })).functions[label] || { paused: false, waiting: [] };
  const got = await pauseNow();
  const offNow = await Promise.all(autos.map(async (a) => ((await state(page, a)) || {}).state));
  check('0.38.0 Pause through the switch: the automations off, remembered by the integration, said as Paused', offNow.every((s) => s !== 'on') && got.paused && got.waiting.length > 0 && ((await state(page, ids.status)) || {}).state === 'paused', { offNow, got });
  await until(() => el(page, (b) => b._pauseMode && b._onNow && b._pauseMode(b._onNow()) === 'resume' || null), 10000);
  check('0.38.0 ... and the board\'s own button says Resume', true);
  await svc(page, 'switch', 'turn_off', { entity_id: ids.pause });
  await until(async () => { const s = await state(page, ids.pause); return (s && s.state === 'off') || null; }, 10000);
  const onAgain = await Promise.all(autos.map(async (a) => ((await state(page, a)) || {}).state));
  check('0.38.0 Resume through the switch turns back on what Pause turned off', ((await state(page, LEFT)) || {}).state === 'on' && !(await pauseNow()).paused, onAgain);

  await ctx.close();
  done();
});
