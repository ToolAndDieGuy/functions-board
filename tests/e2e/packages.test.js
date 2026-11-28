// Share and import a function as a Home Assistant package (0.16.2) on the test Home Assistant: the garage shared, the
// package parsed by Home Assistant's own safe loader, then made again as a new function through Home Assistant's own
// APIs (its helpers, a script, three automations), what it uses pointed at what was picked, run for real; Undo takes
// it all away. Template helpers through their setup, a scene and a schedule; one that Home Assistant refuses takes
// back what was made.  npx playwright test -c tests/playwright.config.js (FB_SUITE=packages)
const { BASE, session, ws, fbq, board, ready, until, suite, openFn, reset, importAll } = require('./lib');
const { test } = require('./fixtures');
const { check, done } = suite('packages');
const el = (page, fn, arg) => board(page).evaluate(fn, arg);
const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b), [method, p, body]);
const stateOf = (page, id) => page.evaluate((k) => { const s = document.querySelector('home-assistant').hass.states[k]; return s ? { state: s.state, attributes: s.attributes } : null; }, id);

async function setMode(page, mode) {
  const entries = await ws(page, { type: 'config_entries/get', domain: 'functions_board' });
  const flow = await api(page, 'POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
  await api(page, 'POST', 'config/config_entries/options/flow/' + flow.flow_id, { mode, card: false });
  await until(() => el(page, (b, m) => b._fbMode === m, mode), 8000);
}
async function start(browser) {
  const { page } = await session(browser, 'owner', { viewport: { width: 1500, height: 900 } });
  page.setDefaultTimeout(20000);
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);
  await importAll(page);
  await page.goto(BASE + '/functions');
  await fbq(page, '.nodes .node').first().waitFor({ timeout: 20000 });
  await setMode(page, 'full');
  return page;
}
async function importText(page, text, name) {
  await el(page, (b) => b._pkgImport());
  await fbq(page, '.modal textarea[name="pktext"]').fill(text);
  await fbq(page, '.modal [data-act="pkg-read"]').click();
  await fbq(page, '.modal input[name="pkname"]').waitFor({ timeout: 10000 });
  await fbq(page, '.modal input[name="pkname"]').fill(name);
}
const labelOf = (page, name) => el(page, (b, n) => { const l = b._labels.find((x) => x.name === n); return l ? l.label_id : null; }, name);
const labelled = async (page, lid) => (await ws(page, { type: 'config/entity_registry/list' })).filter((e) => (e.labels || []).includes(lid)).map((e) => e.entity_id).sort();

test('packages: the garage shared, parsed by Home Assistant, made again as a new function, run, undone', async ({ browser }) => {
  const page = await start(browser);
  await openFn(page, /garage/i);
  await el(page, (b) => b._pkgShare(b._data.ui.current));
  await fbq(page, '.modal .pkgdlg textarea.pkyaml').waitFor({ timeout: 15000 });
  const text = await fbq(page, '.modal textarea.pkyaml').inputValue();
  await fbq(page, '.modal [data-act="modal-cancel"]').click();
  // Home Assistant's own loader reads it, and its YAML helpers are as Home Assistant has them
  const parsed = await ws(page, { type: 'functions_board/parse_package', text });
  const ib = await stateOf(page, 'input_boolean.garage_auto_close'), tm = await stateOf(page, 'timer.garage_open');
  check('packages: Home Assistant reads the shared garage, its YAML helpers as Home Assistant has them',
    !!parsed.data && parsed.data.automation.length === 3 && parsed.data.input_boolean.garage_auto_close.name === ib.attributes.friendly_name && parsed.data.input_boolean.garage_auto_close.icon === ib.attributes.icon
    && parsed.data.timer.garage_open.duration === tm.attributes.duration && !!parsed.data.script.close_garage, parsed.data && Object.keys(parsed.data));

  await importText(page, text, 'Coop copy');
  await fbq(page, '.modal select[name="pkmap"][data-from="cover.garage_door"]').selectOption('cover.coop_door', { timeout: 5000 });
  await fbq(page, '.modal [data-act="pkg-make"]').click();
  const toast = fbq(page, '.toast:not([hidden])').filter({ hasText: 'Made "Coop copy"' });
  await toast.waitFor({ timeout: 40000 });
  const lid = await until(() => labelOf(page, 'Coop copy'), 10000);
  const mine = await until(async () => { const l = await labelled(page, lid); return l.length >= 6 ? l : null; }, 15000).catch(() => labelled(page, lid));
  check('packages: three automations, a script and two helpers are made in Home Assistant, all in the new function',
    mine.filter((k) => k.startsWith('automation.')).length === 3 && mine.includes('script.close_garage_2') && mine.filter((k) => /^(input_boolean|timer)\./.test(k)).length === 2, mine);
  const autos = [];
  for (const k of mine.filter((x) => x.startsWith('automation.'))) autos.push(await api(page, 'GET', `config/automation/config/${(await stateOf(page, k)).attributes.id}`));
  const opener = autos.find((a) => a.alias === 'Garage: start open timer'), left = autos.find((a) => a.alias === 'Garage: left open');
  const newTimer = mine.find((k) => k.startsWith('timer.')), newFlag = mine.find((k) => k.startsWith('input_boolean.'));
  check('packages: they use what was picked, and run and read what was made',
    !!opener && opener.triggers[0].entity_id === 'cover.coop_door' && opener.actions[0].target.entity_id === newTimer && newTimer !== 'timer.garage_open'
    && !!left && left.triggers[0].event_data.entity_id === newTimer && left.actions[1].if[0].entity_id === newFlag && left.actions[1].then[0].action === 'script.close_garage_2',
    { opener, left, newTimer, newFlag });
  const uiTimers = await ws(page, { type: 'timer/list' });
  check('packages: the timer is made in the UI with the garage timer\'s duration', uiTimers.some((t) => (t.duration === '0:15:00' || t.duration === '00:15:00') && /Garage open timer/.test(t.name)), uiTimers);
  // run for real: the copy of "start open timer" starts the timer that was made, not the garage's
  let startKey = null;
  for (const k of mine.filter((x) => x.startsWith('automation.'))) if ((await stateOf(page, k)).attributes.friendly_name === 'Garage: start open timer') startKey = k;
  await api(page, 'POST', 'services/automation/trigger', { entity_id: startKey });
  const running = await until(async () => ((await stateOf(page, newTimer)).state === 'active' ? true : null), 8000).catch(() => false);
  check('packages: run for real, the copy starts its own timer, and the garage\'s stays as it was', running && (await stateOf(page, 'timer.garage_open')).state === 'idle', { mine: await stateOf(page, newTimer), garage: await stateOf(page, 'timer.garage_open') });
  // the board shows it with nothing missing
  await until(() => el(page, (b, l) => b._data.ui.current === l && !!b._model, lid), 10000);
  const probs = await el(page, (b) => (b._model.problems || []).map((p) => p.kind + ' ' + p.ref));
  check('packages: the new function opens on the board with nothing missing', probs.length === 0, probs);
  // Undo: all of it gone from Home Assistant
  await toast.locator('[data-act="toast-act"]').click();
  const gone = await until(async () => {
    const l = await labelOf(page, 'Coop copy');
    const ents = await ws(page, { type: 'config/entity_registry/list' });
    return !l && !mine.some((k) => ents.some((e) => e.entity_id === k)) ? true : null;
  }, 20000).catch(() => false);
  check('packages: Undo takes away everything it made in Home Assistant, and its function', gone, mine);
  check('packages: the garage is as it was', (await stateOf(page, 'script.close_garage')) !== null && (await stateOf(page, 'input_boolean.garage_auto_close')) !== null && (await ws(page, { type: 'timer/list' })).length === uiTimers.length - 1);
  check('packages: no errors', page.logs.length === 0, page.logs);
});

test('packages: template helpers through their setup, a scene, a schedule; one Home Assistant refuses takes back what was made', async ({ browser }) => {
  const page = await start(browser);
  const pkg = (bad) => [
    'input_number:',
    '  hall_level:',
    '    name: Hall level',
    '    min: 0',
    '    max: 10',
    'schedule:',
    '  hall_hours:',
    '    name: Hall hours',
    '    monday:',
    '      - from: "07:00:00"',
    '        to: "09:00:00"',
    'template:',
    '  - binary_sensor:',
    '      - name: Hall busy',
    '        state: "{{ states(\'input_number.hall_level\') | float(0) > 5 }}"',
    '        availability: "{{ has_value(\'input_number.hall_level\') }}"',
    '        device_class: occupancy',
    'scene:',
    '  - name: Hall closed',
    '    entities:',
    '      cover.garage_door:',
    '        state: closed',
    'automation:',
    '  - alias: Hall busy closes',
    '    triggers:',
    `      - trigger: ${bad ? 'no_such_trigger' : 'state'}`,
    '        entity_id: binary_sensor.hall_busy',
    '        to: "on"',
    '    actions:',
    '      - action: scene.turn_on',
    '        target:',
    '          entity_id: scene.hall_closed',
    '',
  ].join('\n');
  await importText(page, pkg(false), 'Hall');
  await fbq(page, '.modal [data-act="pkg-make"]').click();
  await fbq(page, '.toast:not([hidden])').filter({ hasText: 'Made "Hall"' }).waitFor({ timeout: 40000 });
  const lid = await labelOf(page, 'Hall');
  const mine = await labelled(page, lid);
  const ents = await ws(page, { type: 'config/entity_registry/list' });
  const tplEnt = ents.find((e) => mine.includes(e.entity_id) && e.platform === 'template');
  const entry = tplEnt && (await ws(page, { type: 'config_entries/get', domain: 'template' })).find((e) => e.entry_id === tplEnt.config_entry_id);
  const auto = await (async () => { for (const k of mine.filter((x) => x.startsWith('automation.'))) { const s = await stateOf(page, k); return api(page, 'GET', `config/automation/config/${s.attributes.id}`); } return null; })();
  const sceneId = mine.find((k) => k.startsWith('scene.'));
  check('packages: a template helper is made through its setup, reading the helper made (its state follows it)', !!tplEnt && !!entry && entry.title === 'Hall busy' && (await stateOf(page, tplEnt.entity_id)).state === 'off', { tpl: tplEnt && tplEnt.entity_id, mine });
  await api(page, 'POST', 'services/input_number/set_value', { entity_id: mine.find((k) => k.startsWith('input_number.')), value: 8 });
  const on = await until(async () => ((await stateOf(page, tplEnt.entity_id)).state === 'on' ? true : null), 8000).catch(() => false);
  check('packages: ... set the helper to 8 and the template helper turns on', on);
  check('packages: the scene and the schedule are made, and the automation reads the template helper and turns on the scene made',
    !!sceneId && mine.some((k) => k.startsWith('schedule.')) && !!auto && auto.triggers[0].entity_id === tplEnt.entity_id && auto.actions[0].target.entity_id === sceneId, { auto, sceneId, mine });
  // one Home Assistant refuses: the automation (a trigger it doesn't know); what came before it is taken back
  const before = { ents: (await ws(page, { type: 'config/entity_registry/list' })).length, entries: (await ws(page, { type: 'config_entries/get', domain: 'template' })).length, labels: (await ws(page, { type: 'config/label_registry/list' })).length };
  page.allowFail = [/config\/automation\/config/];
  await importText(page, pkg(true), 'Hall again');
  await fbq(page, '.modal [data-act="pkg-make"]').click();
  await until(async () => /Couldn't make/.test(await fbq(page, '.modal .dval').innerText()) || null, 40000);
  const why = await fbq(page, '.modal .dval').innerText();
  check('packages: one Home Assistant refuses says which, and that nothing was kept', /Couldn't make Hall busy closes: .*Nothing was kept/.test(why), why);
  const after = await until(async () => {
    const a = { ents: (await ws(page, { type: 'config/entity_registry/list' })).length, entries: (await ws(page, { type: 'config_entries/get', domain: 'template' })).length, labels: (await ws(page, { type: 'config/label_registry/list' })).length };
    return JSON.stringify(a) === JSON.stringify(before) ? a : null;
  }, 15000).catch(async () => ({ ents: (await ws(page, { type: 'config/entity_registry/list' })).length }));
  check('packages: ... and Home Assistant has nothing of it: helpers, template helper, scene and function gone', JSON.stringify(after) === JSON.stringify(before), { before, after });
  check('packages (templates): no errors', page.logs.length === 0, page.logs);
});
test.afterAll(() => done());
