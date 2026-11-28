// The fake Home Assistant's contract (tests/board/fake-ha.js), on the real one: the same questions, put to both,
// get answers of the same shape, and the same changes give the same results. When Home Assistant or the test
// config changes and this fails, the fake has drifted: rerun tests/board/capture.js, or teach the fake.
const { test } = require('./fixtures');
const ha = require('./ha-api');
const { suite } = require('./lib');
const { FakeHA, snapshot } = require('../board/fake-ha');
const { check, done } = suite('contract');

// the shape of a value: its type, and for an object the shapes of its keys (a list: the shape of its first item)
// two shapes as one: every key either has, a key's shape from whichever item has it set
const merge = (a, b) => {
  if (a === 'null') return b;
  if (b === 'null') return a;
  if (Array.isArray(a) && Array.isArray(b)) return [merge(a[0], b[0])];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out = Object.assign({}, a);
    for (const k of Object.keys(b)) out[k] = k in out ? merge(out[k], b[k]) : b[k];
    return out;
  }
  return a;
};
const shape = (v, depth = 3) => {
  if (v === null || v === undefined) return 'null';
  // a list: the shape of all its items together, not of the first (manifest/list comes in the order integrations
  // loaded, which changes from run to run, and its items don't all have the same optional keys)
  if (Array.isArray(v)) return depth && v.length ? [v.map((x) => shape(x, depth - 1)).reduce(merge)] : 'array';
  if (typeof v === 'object') {
    if (!depth) return 'object';
    // keyed by IDs (config entry IDs and the like, new on every install): a map, compared by its values' shape
    const ks = Object.keys(v);
    if (ks.length && ks.every((k) => /^([0-9A-Z]{26}|[0-9a-f]{32})$/.test(k))) return { '*': shape(v[ks[0]], depth - 1) };
    return Object.fromEntries(ks.sort().map((k) => [k, shape(v[k], depth - 1)]));
  }
  return typeof v;
};
// every key the fake gives is one the real one gives, of the same type (null fits any type: unset)
function fits(fake, real, at = '') {
  const out = [];
  if (fake === 'null' || real === 'null') return out;
  if (Array.isArray(fake) || Array.isArray(real)) {
    if (!(Array.isArray(fake) && Array.isArray(real))) { if (!(fake === 'array' || real === 'array')) out.push(`${at}: ${JSON.stringify(fake)} vs ${JSON.stringify(real)}`); return out; }
    return fits(fake[0], real[0], at + '[0]');
  }
  if (typeof fake === 'object' && typeof real === 'object') {
    for (const k of Object.keys(fake)) {
      if (!(k in real)) out.push(`${at}.${k}: only the fake has it`);
      else out.push(...fits(fake[k], real[k], `${at}.${k}`));
    }
    return out;
  }
  if (fake !== real && !(typeof fake === 'object' || typeof real === 'object')) out.push(`${at}: ${fake} vs ${real}`);
  return out;
}

test('the fake answers like the real Home Assistant', async () => {
  await ha.reset();
  const fake = new FakeHA({ mode: (await ha.ws({ type: 'functions_board/get' })).mode });
  const both = async (msg) => [await fake.ws(Object.assign({}, msg)), await ha.ws(msg)];

  // the snapshot is of this Home Assistant and this test config
  const real = await ha.rest('GET', 'states');
  const snap = snapshot();
  const ids = (xs) => xs.map((s) => s.entity_id).filter((id) => !/^(sun|update|weather|geo_location|sensor\.(date|time)|automation\.bulk_|event)\b/.test(id)).sort();
  const missing = ids(real).filter((x) => !ids(snap.states).includes(x)), extra = ids(snap.states).filter((x) => !ids(real).includes(x));
  check('contract: the fake\'s snapshot has this test config\'s entities (else: node tests/board/capture.js)', !missing.length && !extra.length, { missing, extra });
  // (the weekly beta run, FB_HA=beta, is on a newer one by design: there the answers' shapes are what count)
  const haNow = (await ha.ws({ type: 'get_config' })).version;
  check('contract: ... and is of this Home Assistant version (any, on the weekly beta run)', snap.ha === haNow || process.env.FB_HA === 'beta', { snapshot: snap.ha, running: haNow });

  // reads: the same shapes
  for (const msg of [
    { type: 'config/entity_registry/list' }, { type: 'config/device_registry/list' }, { type: 'config/area_registry/list' },
    { type: 'config/floor_registry/list' }, { type: 'config/label_registry/list' }, { type: 'config/category_registry/list', scope: 'automation' },
    { type: 'config_entries/get', domain: 'functions_board' }, { type: 'manifest/list' }, { type: 'config/auth/list' },
    { type: 'functions_board/get' }, { type: 'functions_board/checks' }, { type: 'functions_board/nodered' }, { type: 'frontend/get_user_data', key: 'functions_board_contract' },
    { type: 'automation/config', entity_id: 'automation.garage_left_open' }, { type: 'trace/list', domain: 'automation' },
    { type: 'config/entity_registry/get', entity_id: 'cover.garage_door' },
  ]) {
    const [f, r] = await both(msg);
    const d = fits(shape(f), shape(r));
    check(`contract: ${msg.type} answers in the same shape`, !d.length, d.slice(0, 6));
  }

  // a device's own triggers (0.13.0): the same ones, with the same choices, and an MQTT device's discovery configs.
  // Devices by name (their IDs are new on every install), the IDs left out of what's compared
  const realDevs = await ha.ws({ type: 'config/device_registry/list' });
  const devId = (list, name) => (list.find((d) => d.name === name) || {}).id;
  const norm = (list) => list.map((t) => JSON.stringify(Object.fromEntries(Object.keys(t).filter((k) => !['device_id', 'entity_id'].includes(k)).sort().map((k) => [k, t[k]])))).sort();
  for (const name of ['Hall remote', 'Scene keypad']) {
    const fid = devId(fake.devices, name), rid = devId(realDevs, name);
    const fl = await fake.ws({ type: 'device_automation/trigger/list', device_id: fid }), rl = await ha.ws({ type: 'device_automation/trigger/list', device_id: rid });
    check(`contract: ${name}: the same device triggers`, !!fid && !!rid && rl.length > 0 && JSON.stringify(norm(fl)) === JSON.stringify(norm(rl)), { fake: norm(fl), real: norm(rl) });
    const own = (l) => l.filter((t) => t.entity_id == null).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const fc = [], rc = [];
    for (const t of own(fl)) fc.push(await fake.ws({ type: 'device_automation/trigger/capabilities', trigger: t }));
    for (const t of own(rl)) rc.push(await ha.ws({ type: 'device_automation/trigger/capabilities', trigger: t }));
    check(`contract: ${name}: ... with the same choices`, JSON.stringify(fc) === JSON.stringify(rc), { fake: fc, real: rc });
  }
  const [mf, mr] = [await fake.ws({ type: 'mqtt/device/debug_info', device_id: devId(fake.devices, 'Hall remote') }), await ha.ws({ type: 'mqtt/device/debug_info', device_id: devId(realDevs, 'Hall remote') })];
  const trigs = (x) => x.triggers.map((t) => JSON.stringify(t.discovery_data)).sort();
  check('contract: the Hall remote\'s MQTT debug info: the same shape and its triggers\' discovery configs', !fits(shape(mf), shape(mr)).length && JSON.stringify(trigs(mf)) === JSON.stringify(trigs(mr)), { shape: fits(shape(mf), shape(mr)), fake: trigs(mf), real: trigs(mr) });

  // a Z-Wave device's values (0.13.0): the same values, states and entities (what each is now aside: tests move them)
  for (const name of ['Front door lock', 'Scene keypad']) {
    const [zf, zr] = [await fake.ws({ type: 'functions_board/zwave_values', device_id: devId(fake.devices, name) }), await ha.ws({ type: 'functions_board/zwave_values', device_id: devId(realDevs, name) })];
    const zn = (z) => z && Object.assign({}, z, { values: z.values.map((v) => Object.assign({}, v, { value: null })) });
    check(`contract: ${name}: the same Z-Wave values`, !!zr && JSON.stringify(zn(zf)) === JSON.stringify(zn(zr)), { fake: zn(zf), real: zn(zr) });
  }

  // a shared package (0.16.2): the fake's YAML reader (tests/board/mini-yaml.js) reads what Home Assistant's safe
  // loader reads, the same way: what the board writes, scalars YAML types, tags it refuses, YAML it can't read
  const L = require('../lib/board-lib');
  const written = L.toYaml({ automation: [snap.autos['2002']], script: { close_garage: snap.scripts.close_garage }, timer: { t: { duration: '0:15:00' } },
    texts: ['07:00:00', '7:30', '12:00', 'yes', 'On', 'n', '1e3', '0x1F', '017', '1_000', '.5', '+1', '2026-11-28', 'a:', '~', 'it\'s', '#x', 'mdi:garage', '{{ states("x") }}', ''] });
  const pkgs = [
    written,
    'plain: [7:30, 12:00, 0:15:00, 07:00:00, 017, 0o17, 0b11, 1e3, 1.5e+3, .inf, -.Inf, .nan, yes, Off, y, ~, null, 2026-11-28]\nflow: {a: 1, b: [x, "y z"]}\n',
    "block: |\n  line one\n  line two\nfolded: >-\n  one\n  two\nquoted: 'it''s'\nlist:\n  - - 1\n    - 2\n  - k: v\n    j: w\n",
    'a: 1\nb: !secret code\n', 'a: 1\nb: !include other.yaml\n', 'a: !!python/object/apply:os.getcwd []\n',
    'a: [1, 2\nb: c\n', 'a:\n  b: 1\n c: 2\n', '',
  ];
  for (const [i, text] of pkgs.entries()) {
    const [f, r] = await both({ type: 'functions_board/parse_package', text });
    // (YAML's own note on what's wrong is PyYAML's words: the reason and the line are what the board shows)
    const comparable = (x) => (x && x.refused && x.refused.why === 'yaml' ? { refused: { why: 'yaml', line: x.refused.line } } : x);
    check(`contract: parse_package ${i + 1}: the same answer`, JSON.stringify(comparable(f)) === JSON.stringify(comparable(r)), { fake: f, real: r });
  }
  const [bf, br] = await both({ type: 'blueprint/list', domain: 'automation' });
  check('contract: blueprint/list answers in the same shape', typeof bf === 'object' && typeof br === 'object' && !Array.isArray(br), { fake: bf, real: Object.keys(br || {}) });

  // changes: the same results
  const [l1f, l1r] = await both({ type: 'config/label_registry/create', name: 'Contract label' });
  check('contract: creating a label answers in the same shape, with the same ID', !fits(shape(l1f), shape(l1r)).length && l1f.label_id === l1r.label_id, [l1f, l1r]);
  const [u1f, u1r] = await both({ type: 'config/entity_registry/update', entity_id: 'cover.garage_door', labels: [l1r.label_id] });
  check('contract: labelling an entity answers in the same shape', !fits(shape(u1f), shape(u1r)).length, fits(shape(u1f), shape(u1r)));
  const lay = { nodes: { 'cover.garage_door': { x: 1, y: 2 } }, frames: [], notes: [] };
  const [s1f, s1r] = await both({ type: 'functions_board/set_layout', label: 'contract_fn', layout: lay, rev: 0, client: 'c1' });
  const [s2f, s2r] = await both({ type: 'functions_board/set_layout', label: 'contract_fn', layout: lay, rev: 0, client: 'c2' });
  check('contract: a layout saved at its revision, then one saved at a stale revision: the same answers', JSON.stringify([s1f, s2f]) === JSON.stringify([s1r, s2r]), { fake: [s1f, s2f], real: [s1r, s2r] });
  const [gf, gr] = await both({ type: 'functions_board/get' });
  check('contract: ... and the same store after it', JSON.stringify(gf.data.layouts.contract_fn) === JSON.stringify(gr.data.layouts.contract_fn) && gf.revs.contract_fn === gr.revs.contract_fn, { fake: gf.revs, real: gr.revs });
  const [vf, vr] = await both({ type: 'functions_board/version_save', label: 'contract_fn', name: 'Contract v1', desc: 'd', snapshot: { items: {} } });
  check('contract: saving a version answers in the same shape', !fits(shape(vf), shape(vr)).length, fits(shape(vf), shape(vr)));
  const [lf, lr] = await both({ type: 'functions_board/versions', label: 'contract_fn' });
  check('contract: ... and the list of versions too', !fits(shape(lf), shape(lr)).length && lf.versions.length === lr.versions.length, [lf, lr]);
  await both({ type: 'functions_board/version_delete', label: 'contract_fn' });
  const [nf, nr] = await both({ type: 'functions_board/set_layout', label: 'contract_fn', layout: null });
  check('contract: deleting a layout: the same answer', JSON.stringify(nf) === JSON.stringify(nr), [nf, nr]);
  // an automation saved and read back through the REST API
  const cfg = { alias: 'Contract automation', triggers: [{ trigger: 'event', event_type: 'contract' }], actions: [] };
  await fake.api('POST', 'config/automation/config/fbcontract1', cfg); await ha.rest('POST', 'config/automation/config/fbcontract1', cfg);
  await new Promise((r) => setTimeout(r, 1500));
  const rf = await fake.api('GET', 'config/automation/config/fbcontract1'), rr = await ha.rest('GET', 'config/automation/config/fbcontract1');
  check('contract: an automation saved and read back: the same config', JSON.stringify(rf) === JSON.stringify(rr), { fake: rf, real: rr });
  const ef = [...fake.states.keys()].find((k) => fake.states.get(k).attributes.id === 'fbcontract1'), er = (await ha.rest('GET', 'states')).find((s) => s.attributes.id === 'fbcontract1');
  check('contract: ... and the same entity for it', !!er && ef === er.entity_id, { fake: ef, real: er && er.entity_id });
  const sf = fake.states.get(ef), sr = er;
  check('contract: ... whose state has the same shape', !fits(shape(sf), shape(sr)).length, fits(shape(sf), shape(sr)));
  // what an import makes (0.16.2): a helper made in the UI, a scene saved through the REST API, a template helper
  // made through its setup (the template config flow), each found as the board finds it, then taken away again
  const [hf, hr] = await both({ type: 'input_boolean/create', name: 'Contract helper', icon: 'mdi:test-tube' });
  check('contract: a helper made: the same answer', JSON.stringify(hf) === JSON.stringify(hr), [hf, hr]);
  await new Promise((r) => setTimeout(r, 800));
  const hrEnt = (await ha.ws({ type: 'config/entity_registry/list' })).find((e) => e.platform === 'input_boolean' && e.unique_id === hr.id);
  const hfEnt = [...fake.entities.values()].find((e) => e.platform === 'input_boolean' && e.unique_id === hf.id);
  check('contract: ... found in the entity registry by its id, with the same entity id', !!hrEnt && !!hfEnt && hrEnt.entity_id === hfEnt.entity_id, { fake: hfEnt && hfEnt.entity_id, real: hrEnt && hrEnt.entity_id });
  const [sdf, sdr] = await both({ type: 'schedule/create', name: 'Contract hours', monday: [{ from: '07:00:00', to: '09:00:00' }] });
  check('contract: a schedule made: the same shape', !fits(shape(sdf), shape(sdr)).length, fits(shape(sdf), shape(sdr)));
  const [hdf, hdr] = await both({ type: 'input_boolean/delete', input_boolean_id: hr.id });
  check('contract: ... and deleted: the same answer', JSON.stringify(hdf) === JSON.stringify(hdr), [hdf, hdr]);
  await both({ type: 'schedule/delete', schedule_id: sdr.id });
  const scene = { name: 'Contract scene', entities: { 'cover.garage_door': { state: 'closed' } } };
  await fake.api('POST', 'config/scene/config/fbcontract2', scene); await ha.rest('POST', 'config/scene/config/fbcontract2', scene);
  await new Promise((r) => setTimeout(r, 1500));
  const scf = await fake.api('GET', 'config/scene/config/fbcontract2'), scr = await ha.rest('GET', 'config/scene/config/fbcontract2');
  const sef = [...fake.states.keys()].find((k) => k.startsWith('scene.') && fake.states.get(k).attributes.id === 'fbcontract2'), ser = (await ha.rest('GET', 'states')).find((x) => x.entity_id.startsWith('scene.') && x.attributes.id === 'fbcontract2');
  check('contract: a scene saved and read back: the same config, and the same entity for it', JSON.stringify(scf) === JSON.stringify(scr) && !!ser && sef === ser.entity_id, { fake: [scf, sef], real: [scr, ser && ser.entity_id] });
  await fake.api('DELETE', 'config/scene/config/fbcontract2'); await ha.rest('DELETE', 'config/scene/config/fbcontract2');
  const flow = async (x) => {
    const call = (m, p, b) => (x === 'fake' ? fake.api(m, p, b) : ha.rest(m, p, b));
    const f0 = await call('POST', 'config/config_entries/flow', { handler: 'template', show_advanced_options: true });
    const f1 = await call('POST', `config/config_entries/flow/${f0.flow_id}`, { next_step_id: 'binary_sensor' });
    const names = (sch) => (sch || []).map((y) => (y.schema ? `${y.name}{${names(y.schema)}}` : y.name)).filter((n) => !/^(device_id|device_class)$/.test(n)).sort().join(',');
    const fin = await call('POST', `config/config_entries/flow/${f1.flow_id}`, { name: 'Contract busy', state: '{{ true }}', additional_options: { availability: '{{ true }}' } });
    return { menu: f0.type, form: f1.type, fields: names(f1.data_schema), made: fin.type, entry: fin.result && fin.result.entry_id };
  };
  const [tf, tr] = [await flow('fake'), await flow('real')];
  check('contract: a template helper\'s setup: a menu, then a form with the same fields (availability in its section), then made', tf.menu === tr.menu && tf.form === tr.form && tf.fields === tr.fields && tf.made === tr.made && tr.made === 'create_entry', { fake: tf, real: tr });
  await new Promise((r) => setTimeout(r, 1000));
  const te = (await ha.ws({ type: 'config/entity_registry/list' })).find((e) => e.config_entry_id === tr.entry);
  const tfe = [...fake.entities.values()].find((e) => e.config_entry_id === tf.entry);
  check('contract: ... and its entity, found by its entry, has the same id', !!te && !!tfe && te.entity_id === tfe.entity_id, { fake: tfe && tfe.entity_id, real: te && te.entity_id });
  if (tr.entry) await ha.rest('DELETE', `config/config_entries/entry/${tr.entry}`);
});
test.afterAll(() => done());
