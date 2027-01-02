// What several of the board's suites do the same way (tests/board/*.test.js): set up, act as a person would, read, wait.
const path = require('path');
const { session, ws, states, fbq, board, until, importAll, openFn } = require('./helpers');

const GARAGE = ['automation.garage_start_open_timer', 'automation.garage_left_open', 'automation.garage_closed_stop_timer'];

async function imported(browser, opts) {
  const s = await session(browser, 'owner', opts);
  await importAll(s.page);
  return s;
}

const el = (page, fn, arg) => board(page).evaluate(fn, arg);

// (0.39.0b9) can a person see it, and press it: there, of some size, on the screen, and nothing over its middle (a notice, a foot,
// another side of a phone's sheet). → '' when they can, else why not. text: of those, one whose words match. (A test that asked
// the board's own state passed over an answer of no height)
const seen = (page, sel, text) => el(page, (b, [s, t]) => {
  const all = [...b.shadowRoot.querySelectorAll(s)].filter((x) => !t || new RegExp(t).test(x.textContent.replace(/\s+/g, ' ')));
  const why = (x) => {
    const r = x.getBoundingClientRect(), l = Math.max(r.left, 0), e = Math.min(r.right, innerWidth), a = Math.max(r.top, 0), z = Math.min(r.bottom, innerHeight);
    if (r.width < 1 || r.height < 1) return 'no size';
    if (e - l < 1 || z - a < 1) return 'off the screen';
    const h = b.shadowRoot.elementFromPoint((l + e) / 2, (a + z) / 2);
    return h && x.contains(h) ? '' : 'under ' + (h ? h.className || h.tagName : 'nothing');
  };
  const ws = all.map(why);
  return !all.length ? 'not there' : ws.includes('') ? '' : ws[0];
}, [sel, text ? text.source : null]);

// (0.38.0rc11) a function's pause as the integration tells it (functions_board/pause_state; nothing of it is in the layout)
const pauseOf = async (page, lid) => (await ws(page, { type: 'functions_board/pause_state' })).functions[lid] || { paused: false, holds: [], held_by: [], waiting: [], pending: [], members: [] };

// (0.37.0) a narrow board opens on the list: a test about the canvas there asks for the board, as a person would
const onBoard = (page) => el(page, (b) => b._olSet('board'));

// (0.36.11) a person presses Undo after the board says a change is done, never before it has heard the answer: a test
// waits the same way (the newest undo step named so; the toast saying so; the state the board holds), not for the
// fake Home Assistant to have the change, which under jitter is earlier
const stepNamed = (page, re, ms = 10000) => until(() => el(page, (b, src) => { const st = b._undoStack[b._undoStack.length - 1]; return st && new RegExp(src).test(st.text || '') ? st.text : null; }, re.source), ms).catch(() => null);

const toastSaid = (page, re, ms = 10000) => until(() => el(page, (b, src) => (!b._$.toast.hidden && new RegExp(src, 'i').test(b._$.toast.textContent) ? b._$.toast.textContent : null), re.source), ms).catch(() => null);

const holds = (page, id, state, ms = 10000) => until(() => el(page, (b, [i, v]) => ((b._hass.states[i] || {}).state === v) || null, [id, state]), ms).catch(() => null);

// Replace looks by itself once both are picked (0.21.0: no Preview button): wait until it has
const repScanned = (page) => until(() => board(page).evaluate((b) => (b._rep && b._rep.plan && !b._rep.scanning) || null), 15000);

const store = async (page) => (await ws(page, { type: 'functions_board/get' })).data;

const regEntry = (page, id) => ws(page, { type: 'config/entity_registry/get', entity_id: id });

const regWhenThere = async (page, id) => ((await page.evaluate((k) => !!document.querySelector('home-assistant').hass.states[k], id)) ? regEntry(page, id).catch(() => null) : null);

const hasLabel = async (page, id, label) => { const r = await regWhenThere(page, id); return !!r && (r.labels || []).includes(label); };

// Tune (0.37.0): a step's menu (its ⋮), then the item in it; a step's line by its path
const tline = (p) => `.drawer .tune .tline[data-key='${JSON.stringify(p)}']`;

const stepAct = async (page, p, act, more = '') => {
  await el(page, (b, sel) => { const x = b._$.drawer.querySelector(sel + ' [data-act="tune-step"]'); if (x) x.click(); }, tline(p));
  await until(() => el(page, (b, a) => !!(b._menuEl && b._menuEl.querySelector(a)) || null, `[data-act="${act}"]${more}`), 3000);
  await el(page, (b, a) => b._menuEl.querySelector(a).click(), `[data-act="${act}"]${more}`);
};

const stepMenu = async (page, p) => {
  await el(page, (b, sel) => { const x = b._$.drawer.querySelector(sel + ' [data-act="tune-step"]'); if (x) x.click(); }, tline(p));
  const items = await el(page, (b) => (b._menuEl ? [...b._menuEl.querySelectorAll('[data-act]')].map((x) => ({ act: x.dataset.act, text: x.textContent, off: x.disabled })) : []));
  await el(page, (b) => b._closeMenu());
  return items;
};

const api = (page, method, p, body) => page.evaluate(([m, p, b]) => document.querySelector('home-assistant').hass.callApi(m, p, b).catch((e) => { throw new Error(m + ' ' + p + ': ' + JSON.stringify(e)); }), [method, p, body]);

// what Home Assistant changed while the board wasn't listening: an automation's config saved (no reload event
// reaches the board), and a function made on another board (no store message reaches it)
async function missWhileAway(page, fake) {
  const K = 'automation.garage_left_open', cfg = fake.autoByEntity[K];
  // (said plainly when the fake isn't as this needs it: the config it reads, the list the board has saved)
  if (!cfg || !Array.isArray(cfg.triggers) || !Array.isArray(fake.store.data.functions)) throw new Error('missWhileAway: ' + JSON.stringify({ cfg: cfg ? Object.keys(cfg) : null, store: Object.keys(fake.store.data || {}) }));
  fake.autoByEntity[K] = Object.assign({}, cfg, { triggers: cfg.triggers.concat([{ trigger: 'state', entity_id: 'binary_sensor.movement_backyard', to: 'on' }]) });
  const lid = 'fb_while_away';
  fake.labels.push({ label_id: lid, name: 'Made while away', icon: 'mdi:star', color: null, description: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
  fake.store.data = Object.assign({}, fake.store.data, { functions: fake.store.data.functions.concat([lid]) });
  return { K, lid };
}

// whether the board shows both: the new trigger's arrow, and the function on its list
const sawBoth = (page, K, lid) => el(page, (b, [k, l]) => (b._model && b._model.edges.some((e) => e.from === 'binary_sensor.movement_backyard' && e.to === k) && b._data.functions.includes(l)) || null, [K, lid]);

const shown = (page, K) => el(page, (b, k) => ({ fns: b._data.functions, trig: b._model && b._model.edges.filter((e) => e.to === k).map((e) => e.from) }), K);

// an automation or script added to the fake Home Assistant, as its editor would make it
async function addPiece(page, fake, id, config, labels = []) {
  const [dom, oid] = id.split('.'), uid = 'fb' + oid;
  fake.entities.set(id, { entity_id: id, id: 'fbid' + oid, platform: dom, unique_id: dom === 'automation' ? uid : oid, labels: labels.slice(), area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: config.alias, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  if (dom === 'automation') { fake.autos[uid] = Object.assign({ id: uid }, config); await fake.setState(id, 'on', { friendly_name: config.alias, id: uid, last_triggered: null, mode: 'single', current: 0 }); }
  else { fake.scripts[oid] = config; await fake.setState(id, 'off', { friendly_name: config.alias, last_triggered: null, mode: 'single', current: 0 }); }
  await el(page, (b) => b._store.changed('reg'));
}

const rows = (page) => el(page, (b) => b._mgr.cands.map((c) => ({ name: c.name, key: c.key, members: c.members, parts: c.parts.length, offers: c.offers.length, fn: c.fn })));

const rowWith = async (page, id) => (await rows(page)).find((c) => c.members.includes(id));

const card = (page, r) => fbq(page, `.page .cand[data-key="${r.key}"]`);

async function openImport(page) {
  await fbq(page, '.empty.wel [data-act="import"]').click();
  await fbq(page, '.page [data-act="mgr-import-one"]').first().waitFor({ timeout: 20000 });
}

// an automation or script added to the fake Home Assistant, as its editor would make it
async function addAuto(page, fake, id, config) {
  const oid = id.split('.')[1], uid = 'fb' + oid;
  fake.entities.set(id, { entity_id: id, id: 'fbid' + oid, platform: 'automation', unique_id: uid, labels: [], area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: config.alias, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autos[uid] = Object.assign({ id: uid }, config);
  await fake.setState(id, 'on', { friendly_name: config.alias, id: uid, last_triggered: null, mode: 'single', current: 0 });
}

// Edit on a box, once the box is on the board (the board may be drawing the function again after a registry change)
const editBox = (page, k) => until(() => el(page, (bb, key) => { const n = bb._model && bb._model.nodes.get(key); if (!n) return null; bb._openTune(n); return true; }, k), 8000);

// a function shaped like a real one that tangled (two alike units sharing their automations and scripts, arrows
// running back), written as Home Assistant YAML and loaded as it would be: invented names, the real shape
function twinUnits() {
  const U = ['north', 'south'], fn = { input_boolean: {}, input_text: { not_running: { name: 'Not running' } }, input_number: {}, script: {}, automation: [] };
  const unit = (u) => ({ plug: `switch.${u}_plug`, power: `sensor.${u}_power`, pob: `select.${u}_power_on`, off: `number.${u}_off_timer`, on: `number.${u}_on_timer`, run: `binary_sensor.${u}_running`, alarm: `input_boolean.${u}_alarm`, reason: `input_text.${u}_reason`, svc: `input_boolean.${u}_service`, temp: `sensor.${u}_temp`, tst: `sensor.${u}_temp_status` });
  const map = Object.fromEntries(U.map((u) => [u, unit(u)]));
  U.forEach((u) => { fn.input_boolean[u + '_alarm'] = { name: u + ' alarm' }; fn.input_boolean[u + '_service'] = { name: u + ' service' }; fn.input_text[u + '_reason'] = { name: u + ' reason' }; });
  ['power_min', 'no_power_minutes', 'offline_minutes', 'long_run_hours', 'repeat_minutes', 'volume', 'service_hours', 'temp_alarm', 'temp_warn', 'temp_delay', 'temp_stale'].forEach((k) => { fn.input_number[k] = { name: k.replace(/_/g, ' '), min: 0, max: 100, step: 1 }; });
  fn.script.fix_plug = { alias: 'Fix plug', sequence: [{ variables: { fz: map } }, { action: 'switch.turn_on', target: { entity_id: '{{ fz[unit].plug }}' } }] };
  fn.script.send_alert = { alias: 'Send alert', sequence: [{ variables: { fz: map } }, { action: 'input_text.set_value', target: { entity_id: '{{ fz[unit].reason }}' }, data: { value: 'x' } }, { action: 'input_boolean.turn_on', target: { entity_id: '{{ fz[unit].alarm }}' } }, { action: 'notify.phone' }, { action: 'persistent_notification.create', data: { message: 'x' } }] };
  fn.script.announce = { alias: 'Announce', sequence: [{ variables: { vol: "{{ states('input_number.volume') }}" } }, { action: 'media_player.volume_set', target: { entity_id: ['media_player.kitchen', 'media_player.hall'] }, data: { volume_level: '{{ vol }}' } }] };
  fn.script.repeat_alarm = { alias: 'Repeat alarm', sequence: [{ repeat: { while: [{ condition: 'state', entity_id: U.map((u) => map[u].alarm), match: 'any', state: 'on' }], sequence: [{ action: 'script.announce' }, { wait_template: "{{ is_state('input_boolean.north_alarm','off') }}", timeout: { minutes: "{{ states('input_number.repeat_minutes') }}" } }] } }] };
  fn.script.pause_alarms = { alias: 'Pause alarms', sequence: [{ action: 'automation.turn_off', target: { entity_id: 'automation.monitor' } }, { action: 'input_boolean.turn_off', target: { entity_id: U.map((u) => map[u].alarm) } }, { action: 'notify.phone' }] };
  const trig = (ids, extra) => Object.assign({ trigger: 'state', entity_id: ids }, extra || {});
  fn.automation.push({ id: 'monitor', alias: 'Monitor', variables: { fz: map, offline: "{{ states('input_number.offline_minutes') }}", nopower: "{{ states('input_number.no_power_minutes') }}", delay: "{{ states('input_number.temp_delay') }}" },
    triggers: [trig(U.map((u) => map[u].plug), { to: 'off' }), trig(U.map((u) => map[u].pob)), trig(U.flatMap((u) => [map[u].off, map[u].on])), trig(U.map((u) => map[u].svc), { to: 'off' }), trig(U.map((u) => map[u].run), { to: 'on' }),
      ...U.map((u) => ({ trigger: 'numeric_state', entity_id: map[u].power, above: 'input_number.power_min', for: { hours: "{{ states('input_number.long_run_hours') }}" } })),
      ...U.map((u) => trig(map[u].svc, { to: 'on', for: { hours: "{{ states('input_number.service_hours') }}" } })), ...U.map((u) => trig(map[u].tst, { to: 'warning', for: { minutes: "{{ states('input_number.temp_warn') }}" } })),
      ...U.map((u) => ({ trigger: 'template', value_template: `{{ states('${map[u].temp}') | float > states('input_number.temp_alarm') | float or (now() - states.${map[u].temp}.last_reported).seconds > states('input_number.temp_stale') | float }}` }))],
    conditions: [{ condition: 'template', value_template: '{{ true }}' }],
    actions: [{ action: 'script.fix_plug' }, { action: 'script.send_alert' }, { action: 'input_text.set_value', target: { entity_id: '{{ fz[f].reason }}' }, data: { value: 'x' } }, { action: 'notify.phone' }, { action: 'persistent_notification.create', data: { message: 'x' } }] });
  fn.automation.push({ id: 'alarm_handler', alias: 'Alarm handler', triggers: [trig(U.map((u) => map[u].alarm), { to: 'on' }), trig(U.map((u) => map[u].alarm), { to: 'off' }), { trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'ACK' } }],
    actions: [{ action: 'script.turn_on', target: { entity_id: 'script.repeat_alarm' } }, { action: 'persistent_notification.dismiss', data: { notification_id: 'x' } }, ...U.map((u) => ({ action: 'input_text.set_value', target: { entity_id: map[u].reason }, data: { value: '' } })), { action: 'notify.phone' }] });
  fn.automation.push({ id: 'nightly', alias: 'Nightly check', triggers: [{ trigger: 'time_pattern', minutes: '/10' }, trig(U.map((u) => map[u].run), { to: 'off' })],
    actions: [{ action: 'input_text.set_value', target: { entity_id: 'input_text.not_running' }, data: { value: "{{ states('input_text.not_running') }}" } }, { action: 'notify.phone' }, { action: 'automation.turn_off', target: { entity_id: 'automation.monitor' } }] });
  fn.automation.push({ id: 'resume', alias: 'Resume', triggers: [{ trigger: 'time', at: '07:00:00' }, { trigger: 'event', event_type: 'mobile_app_notification_action', event_data: { action: 'PAUSE' } }],
    actions: [{ action: 'script.pause_alarms' }, { action: 'automation.turn_on', target: { entity_id: 'automation.monitor' } }, { action: 'notify.phone' }] });
  return fn;
}

// ---- 0.37.1: nothing the board changed is without Undo (an audit, N29, N30, N40). Each case makes one call go wrong
// in one way (fake.faults) and looks at three things apart: what Home Assistant holds, what Undo holds, what was said.
const tuneRace = async (browser, fake) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/config\/automation\/config\//, /automation/];
  const lid = await openFn(page, /garage/i);
  const K = 'automation.fb_fault';
  await addPiece(page, fake, K, { alias: 'Fault', mode: 'single', triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [{ delay: { seconds: 30 } }] }, [lid]);
  await el(page, (bb) => { bb._store.changed('cfg:'); return bb._reload(); });
  await until(() => el(page, (b, k) => (b._model && b._model.nodes.has(k)) || null, K), 8000);
  await el(page, (b, k) => { b._select(k); b._openTune(b._model.nodes.get(k)); }, K);
  await until(() => el(page, (b) => (b._dw.is('tune') && b._$.drawer.querySelector('.tune .tlines')) || null), 8000);
  const sel = `.tune [data-p='${JSON.stringify(['actions', 0, 'delay'])}']`;
  await el(page, (bb, q) => { const i = bb._$.drawer.querySelector(q); i.focus(); i.value = '45'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }, sel);
  const stored = () => { const a = Object.values(fake.autos).find((x) => x.alias === 'Fault'); return a && a.actions[0].delay.seconds; };
  const steps = () => el(page, (b) => b._undoStack.map((x) => x.text));
  const toast = () => el(page, (b) => { const t = b.shadowRoot.querySelector('.toast:not([hidden])'); return t ? { text: t.textContent, undo: !!t.querySelector('[data-act="toast-act"]') } : null; });
  return { ctx, page, K, stored, steps, toast };
};

// the save: is it the config's POST; and, once that was hit, the read of it that follows
const saveFaults = (how) => {
  let hit = false;
  return [
    { how, times: 1, on: (kind, m) => { const is = kind === 'api' && m.method === 'POST' && /config\/automation\/config\//.test(m.path); if (is) hit = true; return is; } },
    { how: 'dropped', times: 1, on: (kind, m) => hit && kind === 'api' && m.method === 'GET' && /config\/automation\/config\//.test(m.path) },
  ];
};

// ---- 0.37.1 Versions: a read that failed is never "not there" (N02, N03); the plan is made again when Go is pressed
// and each write goes only over what was reviewed (N38); a version is active only when what it meant to put back
// is there (N41).
const verSetup = async (browser, fake) => {
  const { ctx, page } = await imported(browser);
  const garage = await openFn(page, /garage/i);
  const LEFT = 'automation.garage_left_open', STOP = 'automation.garage_closed_stop_timer', aid = (k) => fake.states.get(k).attributes.id;
  const edit = (k, more) => { fake.autos[aid(k)] = Object.assign({}, fake.autos[aid(k)], more); if (fake.autoByEntity[k]) fake.autoByEntity[k] = Object.assign({}, fake.autoByEntity[k], more); };
  const fresh = () => el(page, (b) => { b._store.changed('reg'); b._store.changed('cfg:'); });
  const saveVer = (name) => ws(page, { type: 'functions_board/version_save', label: garage, name, desc: '' });
  const resRows = () => el(page, (b) => Object.fromEntries([...b._$.modal.querySelectorAll('.resdlg .fbsec')].map((x) => [x.dataset.key, [...x.querySelectorAll('.fbrow')].map((r) => r.querySelector('.fbrt').textContent + ' | ' + ((r.querySelector('.fbrs') || {}).textContent || ''))])));
  // (was it marked as what the function is made from: what the integration notes when all of it was done)
  const active = async () => ((fake.vactive || {})[garage] ? { id: fake.vactive[garage].id } : null);
  return { ctx, page, garage, LEFT, STOP, aid, edit, fresh, saveVer, resRows, active };
};

// ---- 0.37.1, a review of the release (R1, R3, R4, R6, R7): every effect of Make active goes to the thing the version
// saved, found by who it is; what can't be put back holds whatever names it; the version is planned again from what
// it is when Go is pressed; and it is active only when what it put back is read back so.
// (what was asked of Home Assistant that changes something and names this entity id, as a whole id, since call n)
const writesNaming = (fake, id, n = 0) => fake.calls.slice(n).filter((c) => (c.kind === 'svc' || (c.kind === 'ws' && /entity_registry\/update|call_service|\/(create|update|delete)$/.test(c.type)) || (c.kind === 'api' && c.method !== 'GET'))
  && new RegExp(`"${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(JSON.stringify(c)));
const writesSince = (fake, n) => fake.calls.slice(n).filter((c) => c.kind === 'svc' || (c.kind === 'ws' && /entity_registry\/update|call_service|\/(create|update|delete)$|version_(save|active|overwrite)/.test(c.type)) || (c.kind === 'api' && c.method !== 'GET'));
const goMakeActive = async (page, id, until2 = '.resdlg') => {
  await el(page, (b, x) => b._verRestore(x), id);
  await fbq(page, '.modal .vrdlg').waitFor({ timeout: 15000 }).catch(() => {});
  await fbq(page, '.modal [data-act="ver-restore-go"]').click({ timeout: 5000 }).catch(() => {});
  if (until2) await fbq(page, `.modal ${until2}`).waitFor({ timeout: 30000 }).catch(() => {});
};

// (an automation of the test's own at an entity id, with an id of its own: what Home Assistant names after an alias)
const autoAt = async (fake, id, uid, alias, labels = []) => {
  fake.entities.set(id, { entity_id: id, id: 'fbid' + uid, platform: 'automation', unique_id: uid, labels: labels.slice(), area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: alias, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autos[uid] = { id: uid, alias, triggers: [{ trigger: 'time', at: '04:00:00' }], conditions: [], actions: [] };
  await fake.setState(id, 'on', { friendly_name: alias, id: uid, last_triggered: null, mode: 'single', current: 0 });
};

// ---- 0.37.1, a second review of the release (B1, B2, H1, H2): Make active on YAML automations with an id, on one
// made again under another name, on what was added since as it is just before it is done, on a config that does
// more than the version's, and over a layout moved since the review.
// (an automation set up in YAML with an id: Home Assistant has it in the registry under that id, and no stored config)
const yamlAt = async (fake, id, uid, alias, labels = [], state = 'on') => {
  fake.entities.set(id, { entity_id: id, id: 'fbid' + uid, platform: 'automation', unique_id: uid, labels: labels.slice(), area_id: null, device_id: null, disabled_by: null, hidden_by: null, name: null, original_name: alias, icon: null, categories: {}, config_entry_id: null, has_entity_name: false, entity_category: null, options: {} });
  fake.autoByEntity[id] = { id: uid, alias, triggers: [{ trigger: 'time', at: '05:00:00' }], conditions: [], actions: [] };
  await fake.setState(id, state, { friendly_name: alias, id: uid, last_triggered: null, mode: 'single', current: 0 });
};

// ---- 0.37.1: Replace, when not everything can be read; and a snapshot of now before it writes (N09)
const repNew = async (fake) => {
  await fake.setState('cover.garage_door_new', 'closed', { friendly_name: 'Garage Door New' });
  fake.entities.set('cover.garage_door_new', { entity_id: 'cover.garage_door_new', unique_id: 'garage_door_new', platform: 'demo', name: null, original_name: 'Garage Door New', labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: 'ent_garage_new', has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: Date.now() / 1000, modified_at: Date.now() / 1000 });
};

// (0.37.1b6, one undo path) making, importing and deleting a function: every change to Home Assistant one change set's
// write, taken back and made again by the Recorder (checked first), with the board's own data following the label's
// and categories' new ids
const catOf = (fake, name) => ['automation', 'script', 'helpers'].map((sc) => ((fake.categories[sc] || []).find((c) => c.name === name) || {}).category_id || null);

const labelNamed = (fake, name) => (fake.labels.find((l) => l.name === name) || {}).label_id || null;

const said = (page) => el(page, (b) => (b._$.toast && b._$.toast.textContent) || '');

// (0.37.2, a review of 0.37.1) the board's own Undo, under edits from elsewhere and answers that don't come
const GLO = 'automation.garage_left_open', GLO_PATH = 'config/automation/config/2002';

const toastOf = (page) => el(page, (b) => (b._$.toast && b._$.toast.textContent) || '');

const tops = (page) => el(page, (b) => ({ undo: (b._undoStack[b._undoStack.length - 1] || {}).text || null, redo: (b._redoStack[b._redoStack.length - 1] || {}).text || null, fns: b._data.functions.slice() }));

// delete the open function (Garage), keeping its items or deleting only `pick`, with or without its categories
const delGarage = async (page, label, pick, cats = true) => {
  await el(page, (b, [l, w]) => b._deleteFnPlan(l, w, 'Garage', () => true), [label, !!pick]);
  await el(page, (b, [id, drop]) => {
    const q = b._pendingDelete, m = b._$.modal;
    for (const x of m.querySelectorAll('[data-delpick]')) x.checked = q.plan[+x.dataset.delpick].id === id;
    const c = m.querySelector('[data-delcats]'); if (c) c.checked = drop;
  }, [pick || null, cats]);
  await el(page, (b) => b._deleteGo());
};

// (0.37.2, a recheck of the review's fixes) edits from another board or Home Assistant itself while Undo or Redo runs
const chkNamed = (name) => ({ id: 'c1', name, at: 0, items: [], steps: [{ op: 'next' }], answers: [], start: { 'cover.garage_door': { state: 'closed', attributes: {} } }, expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }] });

// (FB_SHOTS=1: a picture of what's on the page, wide and at a phone's width, to look at)
const look = async (page, name) => {
  if (!process.env.FB_SHOTS) return;
  const was = page.viewportSize();
  for (const [w, h, tag] of [[1280, 800, 'wide'], [412, 800, 'phone']]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350); await page.screenshot({ path: `/tmp/look-${name}-${tag}.png` }); }
  await page.setViewportSize(was);
  await page.waitForTimeout(350);
};

// what is open in Edit made live, as a person does it: the function's own Edit has Deploy; one piece's has Save, and then Deploy is on the bar over the
// board. (Edit is opened on that piece again after it, for a test that goes on there.)
const KEEP = '.drawer [data-act="tune-keep"]';
async function deployIt(page, { again = true } = {}) {
  if (!await fbq(page, KEEP).count()) { await fbq(page, '.drawer [data-act="tune-save"]').click(); return; }
  const k = await el(page, (b) => (b._dw.state.fn ? '@fn' : b._tune.cur.items[0].key));
  await fbq(page, KEEP).first().click();
  await fbq(page, '.dftbar [data-act="tune-save"]').click();
  if (again && await fbq(page, '.modal [data-act="dft-go"]').count() === 0) await el(page, (b, id) => { if (id === '@fn') return b._openFnTune(); const n = b._model && b._model.nodes.get(id); if (n) b._openTune(n); }, k);
}

module.exports = { deployIt, GARAGE, imported, el, pauseOf, onBoard, stepNamed, toastSaid, holds, repScanned, store, regEntry, regWhenThere, hasLabel, tline, stepAct, stepMenu, api, missWhileAway, sawBoth, shown, addPiece, rows, rowWith, card, openImport, addAuto, editBox, twinUnits, tuneRace, saveFaults, verSetup, writesNaming, writesSince, goMakeActive, autoAt, yamlAt, repNew, catOf, labelNamed, said, GLO, GLO_PATH, toastOf, tops, delGarage, chkNamed, look, seen };
