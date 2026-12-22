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

const refused2 = async (run) => { try { await run(); return null; } catch (e) { return (e && e.code) || (String(e && e.message).match(/"code":"([a-z_]+)"/) || [])[1] || 'threw'; } };

test('the fake answers like the real Home Assistant', async () => {
  await ha.reset();
  const fake = new FakeHA({ mode: (await ha.ws({ type: 'functions_board/get' })).mode });
  const both = async (msg) => [await fake.ws(Object.assign({}, msg)), await ha.ws(msg)];

  // the snapshot is of this Home Assistant and this test config
  const real = await ha.rest('GET', 'states');
  const snap = snapshot();
  const ids = (xs) => xs.map((s) => s.entity_id).filter((id) => !/^(sun|update|weather|geo_location|sensor\.(date|time)|automation\.bulk_|event)\b/.test(id)).sort();
  // on an older Home Assistant than the snapshot's (the weekly minimum run), its demo may have fewer entities
  const verN = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0), older = (a, b) => { const x = verN(a), y = verN(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
  const realHa = (await ha.ws({ type: 'get_config' })).version;
  const missing = ids(real).filter((x) => !ids(snap.states).includes(x)), extra = older(realHa, snap.ha) ? [] : ids(snap.states).filter((x) => !ids(real).includes(x));
  check('contract: the fake\'s snapshot has this test config\'s entities (else: node tests/board/capture.js)', !missing.length && !extra.length, { missing, extra });
  // (0.20.1: the tests follow Home Assistant's newest release, so a new release alone isn't drift: the entities above,
  // the shapes and the catalogue below are what count. Only a version pinned with FB_HA=<version> must match)
  const haNow = (await ha.ws({ type: 'get_config' })).version, pinned = /^\d/.test(process.env.FB_HA || '');
  check('contract: ... and is of this Home Assistant version (when one is pinned with FB_HA)', snap.ha === haNow || !pinned, { snapshot: snap.ha, running: haNow });

  // reads: the same shapes
  for (const msg of [
    { type: 'config/entity_registry/list' }, { type: 'config/device_registry/list' }, { type: 'config/area_registry/list' },
    { type: 'config/floor_registry/list' }, { type: 'config/label_registry/list' }, { type: 'config/category_registry/list', scope: 'automation' },
    { type: 'config_entries/get', domain: 'functions_board' }, { type: 'manifest/list' }, { type: 'config/auth/list' },
    { type: 'functions_board/get' }, { type: 'functions_board/checks' }, { type: 'functions_board/nodered' }, { type: 'frontend/get_user_data', key: 'functions_board_contract' },
    { type: 'automation/config', entity_id: 'automation.garage_left_open' }, { type: 'trace/list', domain: 'automation' },
    { type: 'config/entity_registry/get', entity_id: 'cover.garage_door' }, { type: 'blueprint/list', domain: 'automation' }, { type: 'search/related', item_type: 'automation_blueprint', item_id: 'homeassistant/motion_light.yaml' },
  ]) {
    const [f, r] = await both(msg);
    const d = fits(shape(f), shape(r));
    check(`contract: ${msg.type} answers in the same shape`, !d.length, d.slice(0, 6));
  }

  // (0.38.0) a snapshot is read by the integration itself: the fake reads its own home the same way. The same
  // automations, scripts, scenes and UI helpers, each item with the same fields and config; then one taken on both
  // answers in the same shape (and is deleted again)
  {
    const [cf, cr] = await both({ type: 'functions_board/snapshot_current' });
    const own = (items) => Object.keys(items || {}).filter((k) => /^(automation|script|scene|helper):/.test(k)).sort();
    check('contract: 0.38.0 what\'s there now, as a snapshot keeps it: the same automations, scripts, scenes and helpers', JSON.stringify(own(cf.items)) === JSON.stringify(own(cr.items)) && own(cr.items).length > 3,
      { fake: own(cf.items).filter((k) => !own(cr.items).includes(k)), real: own(cr.items).filter((k) => !own(cf.items).includes(k)) });
    const odd = own(cr.items).filter((k) => cf.items[k] && (JSON.stringify(Object.keys(cf.items[k]).sort()) !== JSON.stringify(Object.keys(cr.items[k]).sort()) || JSON.stringify(cf.items[k].cfg) !== JSON.stringify(cr.items[k].cfg)));
    check('contract: 0.38.0 ... each with the same fields and the same config', !odd.length, odd.slice(0, 3).map((k) => ({ k, fake: cf.items[k], real: cr.items[k] })));
    check('contract: 0.38.0 ... and the labels as Home Assistant holds them', JSON.stringify(Object.keys(cf.items).filter((k) => k.startsWith('label:')).sort()) === JSON.stringify(Object.keys(cr.items).filter((k) => k.startsWith('label:')).sort()), null);
    const [tf, tr] = await both({ type: 'functions_board/snapshot_take', reason: 'named', name: 'Contract snapshot' });
    check('contract: 0.38.0 a snapshot taken with nothing sent but its reason and name: the same answer\'s shape', !fits(shape(tf), shape(tr)).length && tr.stored === true, fits(shape(tf), shape(tr)));
    await fake.ws({ type: 'functions_board/snapshot_delete', snapshot_id: tf.snapshot.id });
    await ha.ws({ type: 'functions_board/snapshot_delete', snapshot_id: tr.snapshot.id });
    const unknownBefore = fake.unknown.length;
    const [pf, pr] = await Promise.all([fake.ws({ type: 'functions_board/snapshot_part', items: {} }).then(() => 'ok', (e) => e.code), ha.ws({ type: 'functions_board/snapshot_part', items: {} }).then(() => 'ok', (e) => (/"code":"([a-z_]+)"/.exec(String(e && e.message)) || [])[1])]);
    check('contract: 0.38.0 the old command for a browser\'s parts is gone from both', pf === 'unknown_command' && pr === 'unknown_command', { fake: pf, real: pr });
    fake.unknown.length = unknownBefore;  // (asked on purpose)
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

  // changes: the same results
  const [l1f, l1r] = await both({ type: 'config/label_registry/create', name: 'Contract label' });
  check('contract: creating a label answers in the same shape, with the same ID', !fits(shape(l1f), shape(l1r)).length && l1f.label_id === l1r.label_id, [l1f, l1r]);
  const [u1f, u1r] = await both({ type: 'config/entity_registry/update', entity_id: 'cover.garage_door', labels: [l1r.label_id] });
  check('contract: labelling an entity answers in the same shape', !fits(shape(u1f), shape(u1r)).length, fits(shape(u1f), shape(u1r)));
  const lay = { nodes: { 'cover.garage_door': { x: 1, y: 2 } }, frames: [], notes: [] };
  // (0.37.3) a label of its own each run: since 0.37.1 a layout's revision outlives the layout (it's never reused), so a
  // run tried again (CI tries a failed test once more) would start where the first left the real one
  const CFN = 'contract_fn_' + Date.now().toString(36);
  const [s1f, s1r] = await both({ type: 'functions_board/set_layout', label: CFN, layout: lay, rev: 0, client: 'c1' });
  const [s2f, s2r] = await both({ type: 'functions_board/set_layout', label: CFN, layout: lay, rev: 0, client: 'c2' });
  check('contract: a layout saved at its revision, then one saved at a stale revision: the same answers', JSON.stringify([s1f, s2f]) === JSON.stringify([s1r, s2r]), { fake: [s1f, s2f], real: [s1r, s2r] });
  const [gf, gr] = await both({ type: 'functions_board/get' });
  check('contract: ... and the same store after it', JSON.stringify(gf.data.layouts[CFN]) === JSON.stringify(gr.data.layouts[CFN]) && gf.revs[CFN] === gr.revs[CFN], { fake: gf.revs, real: gr.revs });
  const [vf, vr] = await both({ type: 'functions_board/version_save', label: CFN, name: 'Contract v1', desc: 'd' });
  check('contract: saving a version answers in the same shape', !fits(shape(vf), shape(vr)).length, fits(shape(vf), shape(vr)));
  const [lf, lr] = await both({ type: 'functions_board/versions', label: CFN });
  check('contract: ... and the list of versions too', !fits(shape(lf), shape(lr)).length && lf.versions.length === lr.versions.length, [lf, lr]);
  // (0.37.1, a third review: 15) with no label: every label with a saved version
  const [af, ar] = await both({ type: 'functions_board/versions' });
  check('contract: 0.37.1 with no label, every label with a saved version, in the same shape', Array.isArray(af.labels) && Array.isArray(ar.labels) && af.labels.includes(CFN) && ar.labels.includes(CFN), [af, ar]);
  await both({ type: 'functions_board/version_delete', label: CFN });
  const [nf, nr] = await both({ type: 'functions_board/set_layout', label: CFN, layout: null });
  check('contract: deleting a layout: the same answer', JSON.stringify(nf) === JSON.stringify(nr), [nf, nr]);
  // 0.17.0 Template Studio: every template of the corpus, read by the real Home Assistant, is the parse the fake answers
  // with (tests/tpl/parsed.json), and what its templates have is the catalogue's
  const corpus = require('../tpl/corpus.json');
  const parseDiff = [];
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
  for (const [k, t] of Object.entries(corpus)) {
    const [pf, pr] = await both({ type: 'functions_board/template_parse', template: t });
    if (JSON.stringify(canon(pf)) !== JSON.stringify(canon(pr))) parseDiff.push(k);
  }
  check('contract: Template Studio\'s parses: the real Home Assistant reads every corpus template as the fake answers', parseDiff.length === 0, parseDiff);
  const [envf, envr] = await both({ type: 'functions_board/template_env' });
  const names = (e) => ['globals', 'filters', 'tests'].map((k) => Object.entries(e[k] || {}).map(([n, x]) => `${k}:${n}:${x.limited}`).sort().join(' '));
  check('contract: ... and its templates have what the catalogue has (or: venv314/bin/python scripts/gen_template_catalog.py)',
    // (on the oldest Home Assistant the board supports, the catalogue, made from the newest, may name what that one
    // doesn't have yet: there Custom Jinja's list can offer a function Home Assistant then says it doesn't know. It
    // must still have nothing the catalogue lacks.)
    JSON.stringify(names(envf)) === JSON.stringify(names(envr)) || process.env.FB_HA === 'beta'
    || (process.env.FB_HA === 'min' && names(envr).every((x, i) => x.split(' ').every((y) => !y || names(envf)[i].split(' ').includes(y)))), { onlyReal: names(envr).map((x, i) => x.split(' ').filter((y) => !names(envf)[i].split(' ').includes(y))), onlyCatalogue: names(envf).map((x, i) => x.split(' ').filter((y) => !names(envr)[i].split(' ').includes(y))) });
  // (0.37.0) when templates were last true (tplwatch.py): what's kept, a dismissal, one brought back, a key refused
  const [twf, twr] = await both({ type: 'functions_board/template_watch' });
  check('contract: what the integration has kept of templates being true has the same parts', Object.keys(twf).sort().join() === Object.keys(twr).sort().join() && typeof twr.now === 'number' && typeof twr.since === 'number'
    && [twr.sensors, twr.autos, twr.dismissed].every((x) => x && typeof x === 'object' && !Array.isArray(x)), { fake: Object.keys(twf), real: Object.keys(twr) });
  // (0.38.0) the integration's first look at the automations is 10 s after it starts: on a Home Assistant started for
  // this suite alone, that can be after the question above. Asked again until it has looked (20 s at most)
  for (let i = 0; i < 40 && !Object.keys(twr.autos).length; i++) { await new Promise((r) => setTimeout(r, 500)); Object.assign(twr, await ha.ws({ type: 'functions_board/template_watch' })); }
  const seen = Object.values(twr.autos)[0];
  check('contract: ... and the real one has noted every automation with when it first saw it', Object.keys(twr.autos).length > 0 && seen && typeof seen.first === 'number' && 'fired' in seen, Object.keys(twr.autos).slice(0, 3));
  const [df, dr] = await both({ type: 'functions_board/template_watch_dismiss', key: 'trigger|automation.contract_one', level: 'week', sig: 'abc', client: 'c1' });
  check('contract: a dismissal is answered with every dismissal kept, the same in both', JSON.stringify(Object.keys(df.dismissed)) === JSON.stringify(Object.keys(dr.dismissed)) && df.dismissed['trigger|automation.contract_one'].level === dr.dismissed['trigger|automation.contract_one'].level
    && dr.dismissed['trigger|automation.contract_one'].sig === 'abc', [df, dr]);
  const [bf, br] = await both({ type: 'functions_board/template_watch_dismiss', key: 'trigger|automation.contract_one' });
  check('contract: ... and brought back, it is gone from both', !('trigger|automation.contract_one' in bf.dismissed) && !('trigger|automation.contract_one' in br.dismissed), [bf, br]);
  const refused = async (run) => { try { await run(); return null; } catch (e) { return (e && e.code) || (String(e && e.message).match(/"code":"([a-z_]+)"/) || [])[1] || 'threw'; } };
  const badMsg = { type: 'functions_board/template_watch_dismiss', key: 'not a key', level: 'week' };
  const [xf, xr] = [await refused(() => fake.ws(Object.assign({}, badMsg))), await refused(() => ha.ws(badMsg))];
  check('contract: a key that names nothing of its kind is refused by both, with the same code', xf === 'bad_key' && xr === 'bad_key', [xf, xr]);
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
  // a helper made in the UI and a template helper made through its setup (the template config flow), each found as
  // the board finds it, then taken away again (0.16.2)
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
  // (0.38.0) the engine in the integration, which the fake has a stand-in for (tests/board/fake-engine.js): a function
  // of two of the test home's pieces, saved, changed and made active again, each step asked of both
  {
    const A1 = 'automation.garage_left_open', A2 = 'automation.garage_closed_stop_timer', S1 = 'script.close_garage';
    const lab = await both({ type: 'config/label_registry/create', name: 'Contract engine ' + Date.now().toString(36) });
    const EFN = lab[1].label_id;
    try {
    check('contract: (a label made on both has the same id)', lab[0].label_id === EFN, lab.map((l) => l.label_id));
    const labelsOf = async (id) => [fake.entities.get(id).labels || [], ((await ha.ws({ type: 'config/entity_registry/get', entity_id: id })) || {}).labels || []];
    const give = async (id, add, remove = []) => { const [lf, lr] = await labelsOf(id); const to = (l) => l.filter((x) => !remove.includes(x) && !add.includes(x)).concat(add); await fake.ws({ type: 'config/entity_registry/update', entity_id: id, labels: to(lf) }); await ha.ws({ type: 'config/entity_registry/update', entity_id: id, labels: to(lr) }); };
    await give(A1, [EFN]); await give(S1, [EFN]);
    const setMode = async (mode) => {
      fake.store.mode = mode;
      const entries = await ha.ws({ type: 'config_entries/get', domain: 'functions_board' });
      const flow = await ha.rest('POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
      await ha.rest('POST', 'config/config_entries/options/flow/' + flow.flow_id, { mode, card: false });
    };
    const deep = (f, r, d = 5) => fits(shape(f, d), shape(r, d));
    const [n0f, n0r] = await both({ type: 'functions_board/version_now', label: EFN });
    check('contract: 0.38.0 a function as the engine reads it: the same parts, and each piece with the same fields', !deep(n0f, n0r).length && JSON.stringify(n0f.snapshot.members.slice().sort()) === JSON.stringify(n0r.snapshot.members.slice().sort())
      && JSON.stringify(Object.keys(n0f.snapshot.items[A1]).sort()) === JSON.stringify(Object.keys(n0r.snapshot.items[A1]).sort()) && JSON.stringify(Object.keys(n0f.snapshot.items[S1]).sort()) === JSON.stringify(Object.keys(n0r.snapshot.items[S1]).sort()),
      { fits: deep(n0f, n0r), fake: Object.keys(n0f.snapshot.items[A1]), real: Object.keys(n0r.snapshot.items[A1]) });
    check('contract: 0.38.0 ... the same config, on or off and registry settings for a piece, and the same fingerprints of the function', JSON.stringify(n0f.snapshot.items[A1].cfg) === JSON.stringify(n0r.snapshot.items[A1].cfg) && n0f.snapshot.items[A1].on === n0r.snapshot.items[A1].on
      && JSON.stringify(n0f.snapshot.items[A1].reg) === JSON.stringify(n0r.snapshot.items[A1].reg) && JSON.stringify(n0f.prints) === JSON.stringify(n0r.prints), { fake: [n0f.snapshot.items[A1].reg, n0f.prints], real: [n0r.snapshot.items[A1].reg, n0r.prints] });
    // (0.38.0rc7) the board's Pause by the engine: the same answer, the same pause told, the same check, and taken
    // back the same way (on both, then as it was)
    {
      const [pf, pr] = await both({ type: 'functions_board/fn_onoff', label: EFN, what: 'pause' });
      check('contract: 0.38.0rc7 Pause by the engine: the same answer\'s shape, the same turned off and held', !deep(pf, pr, 3).length && JSON.stringify(pf.off) === JSON.stringify(pr.off) && JSON.stringify(pf.held) === JSON.stringify(pr.held) && pf.off.includes(A1),
        { fits: deep(pf, pr, 3), fake: [pf.off, pf.held], real: [pr.off, pr.held] });
      // (told for the functions on the board's list only: on it for this, on both)
      const had = (await both({ type: 'functions_board/get' })).map((x) => ((x.data || {}).functions || []));
      await fake.ws({ type: 'functions_board/set_functions', functions: had[0].concat([EFN]) }); await ha.ws({ type: 'functions_board/set_functions', functions: had[1].concat([EFN]) });
      const [vf, vr] = (await both({ type: 'functions_board/pause_state' })).map((x) => x.functions[EFN]);
      await fake.ws({ type: 'functions_board/set_functions', functions: had[0] }); await ha.ws({ type: 'functions_board/set_functions', functions: had[1] });
      check('contract: 0.38.0rc11 what a function\'s pause is told as: who holds it, what waits, each automation', !!vf && !!vr && !deep(vf, vr, 4).length && JSON.stringify([vf.paused, vf.holds, vf.held_by, vf.waiting, vf.pending]) === JSON.stringify([vr.paused, vr.holds, vr.held_by, vr.waiting, vr.pending]) && JSON.stringify(vf.members) === JSON.stringify(vr.members), [vf, vr]);
      const [cf, cr] = [await fake.ws({ type: 'functions_board/fn_onoff_check', op: pf.op, dir: 'undo' }), await ha.ws({ type: 'functions_board/fn_onoff_check', op: pr.op, dir: 'undo' })];
      check('contract: 0.38.0rc7 ... the same check before Undo', JSON.stringify(cf) === JSON.stringify(cr) && cf.n === 1, [cf, cr]);
      const [bf, br] = [await fake.ws({ type: 'functions_board/fn_onoff_back', op: pf.op, dir: 'undo' }), await ha.ws({ type: 'functions_board/fn_onoff_back', op: pr.op, dir: 'undo' })];
      const onNow = async () => [((fake.states.get(A1) || {}).state), ((await ha.rest('GET', 'states/' + A1)) || {}).state];
      check('contract: 0.38.0rc7 ... taken back the same way: the same answer, each automation on again', !deep(bf, br, 3).length && JSON.stringify(bf.done) === JSON.stringify(br.done) && (await onNow()).every((x) => x === 'on'), { fits: deep(bf, br, 3), fake: bf, real: br, on: await onNow() });
      const [gf, gr] = await Promise.all([fake.ws({ type: 'functions_board/fn_onoff_back', op: 'nope', dir: 'undo' }).then(() => 'ok', (e) => e.code), ha.ws({ type: 'functions_board/fn_onoff_back', op: 'nope', dir: 'undo' }).then(() => 'ok', (e) => (/"code":"([a-z_]+)"/.exec(String(e && e.message)) || [])[1])]);
      check('contract: 0.38.0rc7 ... an operation not kept is refused the same way', gf === 'not_found' && gr === 'not_found', [gf, gr]);
    }
    const [sf2, sr2] = await both({ type: 'functions_board/version_save', label: EFN, name: 'First', desc: '' });
    check('contract: 0.38.0 saved by the integration\'s own read: the same row, and the same fingerprint kept', !deep(sf2, sr2).length && sf2.print === sr2.print && sf2.fmt === 2 && sr2.fmt === 2, [sf2, sr2]);
    // changed since: another piece in the function, and the first automation turned off
    await give(A2, [EFN]);
    await fake.service('automation', 'turn_off', { entity_id: A1 }); await ha.ws({ type: 'call_service', domain: 'automation', service: 'turn_off', service_data: { entity_id: A1 } });
    await new Promise((r) => setTimeout(r, 1200));
    const plans = [await fake.ws({ type: 'functions_board/version_plan', label: EFN, version_id: sf2.id }), await ha.ws({ type: 'functions_board/version_plan', label: EFN, version_id: sr2.id })];
    const lists = (pl) => Object.fromEntries(['write', 'recreate', 'same', 'yaml', 'rejoin', 'added', 'missing', 'taken', 'held', 'lost', 'on', 'off', 'values', 'reg', 'unpark', 'entry_gone', 'yaml_differs', 'ambiguous', 'value_left', 'only', 'changed'].map((k) => [k, (pl[k] || []).slice().sort()]));
    check('contract: 0.38.0 the plan to make it active again: the same lists of what is written, switched, the same already and added since', JSON.stringify(lists(plans[0])) === JSON.stringify(lists(plans[1])), { fake: lists(plans[0]), real: lists(plans[1]) });
    const strip = (pl) => { const c = Object.assign({}, pl); ['sig', 'version', 'saved_as', 'now', 'names', 'at'].forEach((k) => delete c[k]); return c; };
    check('contract: 0.38.0 ... every part of the plan the board draws its dialog from is there in both, of the same shape', !deep(plans[0], plans[1]).length && JSON.stringify(Object.keys(plans[0]).sort()) === JSON.stringify(Object.keys(plans[1]).sort())
      && JSON.stringify([plans[0].kinds, plans[0].allowed, plans[0].extra_default, plans[0].auto_n, plans[0].is_active, plans[0].refuse]) === JSON.stringify([plans[1].kinds, plans[1].allowed, plans[1].extra_default, plans[1].auto_n, plans[1].is_active, plans[1].refuse]),
      { fits: deep(plans[0], plans[1]), onlyFake: Object.keys(plans[0]).filter((k) => !(k in plans[1])), onlyReal: Object.keys(plans[1]).filter((k) => !(k in plans[0])), fake: strip(plans[0]), real: strip(plans[1]) });
    // carried out, in Full manager: what the version doesn't have is parked, the automation is on again
    const refusedIn = [await refused2(() => fake.ws({ type: 'functions_board/version_apply', label: EFN, version_id: sf2.id, sig: plans[0].sig })), await refused2(() => ha.ws({ type: 'functions_board/version_apply', label: EFN, version_id: sr2.id, sig: plans[1].sig }))];
    check('contract: 0.38.0 in Organize only a version isn\'t made active: refused by both with the same code', refusedIn[0] === 'not_allowed' && refusedIn[1] === 'not_allowed', refusedIn);
    await setMode('full');
    const res = [await fake.ws({ type: 'functions_board/version_apply', label: EFN, version_id: sf2.id, sig: plans[0].sig }), await ha.ws({ type: 'functions_board/version_apply', label: EFN, version_id: sr2.id, sig: plans[1].sig })];
    check('contract: 0.38.0 made active: the same result (all of it done, the version active, the same piece parked, an automatic save made first), in the same shape',
      !deep(res[0], res[1]).length && JSON.stringify(Object.keys(res[0]).sort()) === JSON.stringify(Object.keys(res[1]).sort()) && res[0].ok === true && res[1].ok === true && res[0].active === true && res[1].active === true
      && JSON.stringify(res[0].parked) === JSON.stringify(res[1].parked) && JSON.stringify(res[0].parked) === JSON.stringify([A2]) && !!res[0].back && !!res[1].back && res[0].back.auto === true && res[1].back.auto === true && res[0].back.n === res[1].back.n,
      { fits: deep(res[0], res[1]), fake: res[0], real: res[1] });
    await new Promise((r) => setTimeout(r, 800));
    const onNow = [fake.states.get(A1).state, (await ha.rest('GET', 'states/' + A1)).state, fake.states.get(A2).state, (await ha.rest('GET', 'states/' + A2)).state];
    check('contract: 0.38.0 ... and the home is the same after it: the automation on again, the parked one off', JSON.stringify(onNow) === JSON.stringify(['on', 'on', 'off', 'off']), onNow);
    const [pf, pr] = await both({ type: 'functions_board/parked', label: EFN });
    check('contract: 0.38.0 what is parked: the same piece, under a parking label of the same name, held by the automatic save, not running',
      !deep(pf, pr).length && pf.parked.length === 1 && pr.parked.length === 1 && pf.parked[0].entity_id === pr.parked[0].entity_id && pf.parked[0].parking === pr.parked[0].parking && pf.parked[0].versions.length === 1 && pr.parked[0].versions.length === 1
      && pf.parked[0].running === false && pr.parked[0].running === false && JSON.stringify(pf.parking) === JSON.stringify(pr.parking), { fake: pf, real: pr });
    const [l2f, l2r] = await labelsOf(A2);
    check('contract: 0.38.0 ... its labels the same: the parking label, and not the function\'s', JSON.stringify(l2f.slice().sort()) === JSON.stringify(l2r.slice().sort()) && !l2r.includes(EFN) && l2r.includes(pr.parked[0].parking), { fake: l2f, real: l2r });
    const [gf2, gr2] = await both({ type: 'functions_board/get' });
    check('contract: 0.38.0 the board\'s data names the parking labels, the same in both', JSON.stringify(gf2.parking) === JSON.stringify(gr2.parking) && gr2.parking[pr.parked[0].parking] === EFN, { fake: gf2.parking, real: gr2.parking });
    // deleted from parking: a copy is kept; made again from it
    const dels = [await fake.ws({ type: 'functions_board/parked_delete', label: EFN, entity_id: A2 }), await ha.ws({ type: 'functions_board/parked_delete', label: EFN, entity_id: A2 })];
    const [kf, kr] = await both({ type: 'functions_board/kept' });
    const row = (k) => { const c = Object.assign({}, k); ['id', 'at', 'by', 'size'].forEach((x) => delete c[x]); return c; };
    check('contract: 0.38.0 a parked piece deleted: both answer with the copy kept, and list it the same (what it is of, why, whose)', !deep(dels[0], dels[1]).length && !!dels[1].kept && !deep(kf, kr).length && kf.kept.length === 1 && kr.kept.length === 1
      && JSON.stringify(row(kf.kept[0])) === JSON.stringify(row(kr.kept[0])) && JSON.stringify(Object.keys(kf.room).sort()) === JSON.stringify(Object.keys(kr.room).sort()), { fake: [dels[0], kf], real: [dels[1], kr] });
    const backs = [await fake.ws({ type: 'functions_board/kept_restore', kept_id: kf.kept[0].id }), await ha.ws({ type: 'functions_board/kept_restore', kept_id: kr.kept[0].id })];
    await new Promise((r) => setTimeout(r, 1500));
    const [l3f, l3r] = await labelsOf(A2).catch(() => [null, null]);
    check('contract: 0.38.0 made again from its copy: done in both, parked as it was, the copy let go', backs[0].ok === true && backs[1].ok === true && !deep(backs[0], backs[1]).length && JSON.stringify((l3f || []).slice().sort()) === JSON.stringify((l3r || []).slice().sort())
      && (l3r || []).includes(pr.parked[0].parking) && !(await fake.ws({ type: 'functions_board/kept' })).kept.length && !(await ha.ws({ type: 'functions_board/kept' })).kept.length, { fake: [backs[0], l3f], real: [backs[1], l3r] });
    const [ubf, ubr] = await both({ type: 'functions_board/parked_back', label: EFN, entity_id: A2 });
    const [l4f, l4r] = await labelsOf(A2);
    check('contract: 0.38.0 put back: in the function again in both, out of parking', JSON.stringify(ubf) === JSON.stringify(ubr) && JSON.stringify(l4f.slice().sort()) === JSON.stringify(l4r.slice().sort()) && l4r.includes(EFN) && !l4r.includes(pr.parked[0].parking), { fake: l4f, real: l4r });
    const [stf, str] = await both({ type: 'functions_board/version_settings', label: EFN, extra: 'leave' });
    const fnOf = (x) => x && x.fn && [x.fn.extra, x.fn.auto_n, x.fn.park, Object.keys(x.fn).sort().join()];
    check('contract: 0.38.0 the function\'s setting for what a version doesn\'t have: the same answer (what it holds of the function, but for the ids of its versions)', JSON.stringify(fnOf(stf)) === JSON.stringify(fnOf(str)) && str.fn.extra === 'leave', [stf, str]);
    const [ckf, ckr] = [await fake.ws({ type: 'functions_board/version_check', label: EFN, version_id: sf2.id, rows: res[0].rows, skip: res[0].skip, devmap: {}, ids: res[0].ids }), await ha.ws({ type: 'functions_board/version_check', label: EFN, version_id: sr2.id, rows: res[1].rows, skip: res[1].skip, devmap: {}, ids: res[1].ids })];
    check('contract: 0.38.0 looked at again: the same shape of answer', !deep(ckf, ckr).length && JSON.stringify(Object.keys(ckf).sort()) === JSON.stringify(Object.keys(ckr).sort()), { fake: ckf, real: ckr });
    // (0.38.0, step 2) Put back, planned and carried out by the integration: a snapshot taken on both, an automation
    // changed on both since, the plan asked of both (the same step for it), carried out (the same rows), looked at again
    {
      const [pf, pr] = await both({ type: 'functions_board/snapshot_take', reason: 'named', name: 'Contract put back' });
      const uid = fake.entities.get(A1).unique_id;
      const fcfg = await fake.api('GET', `config/automation/config/${uid}`), rcfg = await ha.rest('GET', `config/automation/config/${uid}`);
      await fake.api('POST', `config/automation/config/${uid}`, Object.assign({}, fcfg, { alias: 'Contract changed' }));
      await ha.rest('POST', `config/automation/config/${uid}`, Object.assign({}, rcfg, { alias: 'Contract changed' }));
      await new Promise((r) => setTimeout(r, 1000));
      const [qf, qr] = [await fake.ws({ type: 'functions_board/snapshot_plan', snapshot_id: pf.snapshot.id }), await ha.ws({ type: 'functions_board/snapshot_plan', snapshot_id: pr.snapshot.id })];
      const stepOf = (q) => (q.steps || []).find((x) => x.key === 'automation:' + A1);
      const sf = stepOf(qf), sr = stepOf(qr), what = (x) => x && [x.kind, x.change, x.how, x.tick, typeof x.sig, 'target' in x];
      check('contract: 0.38.0 Put back planned: the same step for what changed since (what, how, ticked, a fingerprint, no config sent back)', !!sf && !!sr && JSON.stringify(what(sf)) === JSON.stringify(what(sr)) && sr.tick === true && typeof sr.sig === 'string', { fake: sf, real: sr });
      const [af, ar] = [await fake.ws({ type: 'functions_board/snapshot_apply', snapshot_id: pf.snapshot.id, ticks: { [sf.key]: sf.sig } }), await ha.ws({ type: 'functions_board/snapshot_apply', snapshot_id: pr.snapshot.id, ticks: { [sr.key]: sr.sig } })];
      const rowOf = (x) => x && (x.rows || []).map((r) => Object.assign({}, r, { why: !!r.why }));
      check('contract: 0.38.0 ... carried out: the same rows (done), and it is as it was in both', !deep(af, ar).length && JSON.stringify(rowOf(af)) === JSON.stringify(rowOf(ar)) && ar.rows[0].state === 'done'
        && (await ha.rest('GET', `config/automation/config/${uid}`)).alias === rcfg.alias && (await fake.api('GET', `config/automation/config/${uid}`)).alias === fcfg.alias, { fake: af, real: ar });
      const [xf, xr] = [await fake.ws({ type: 'functions_board/snapshot_apply', snapshot_id: pf.snapshot.id, ticks: { [sf.key]: sf.sig } }), await ha.ws({ type: 'functions_board/snapshot_apply', snapshot_id: pr.snapshot.id, ticks: { [sr.key]: sr.sig } })];
      check('contract: 0.38.0 ... a step no longer as it was looked over: nothing done, the plan now handed back, in both', Array.isArray(xf.stale) && Array.isArray(xr.stale) && xf.stale.length === xr.stale.length && Array.isArray(xr.steps), { fake: xf, real: xr });
      const [cf2, cr2] = [await fake.ws({ type: 'functions_board/snapshot_check', snapshot_id: pf.snapshot.id, rows: af.rows }), await ha.ws({ type: 'functions_board/snapshot_check', snapshot_id: pr.snapshot.id, rows: ar.rows })];
      check('contract: 0.38.0 ... looked at again: the same answer', JSON.stringify(rowOf(cf2)) === JSON.stringify(rowOf(cr2)), { fake: cf2, real: cr2 });
      await fake.ws({ type: 'functions_board/snapshot_delete', snapshot_id: pf.snapshot.id });
      await ha.ws({ type: 'functions_board/snapshot_delete', snapshot_id: pr.snapshot.id });
      // (put back as the snapshot keeps it, its keys are in another order: written back as it was, for what follows)
      await fake.api('POST', `config/automation/config/${uid}`, fcfg);
      await ha.rest('POST', `config/automation/config/${uid}`, rcfg);
    }
    // (0.38.0, step 2) the board's Delete, by the integration: a copy kept first, listed the same; made again by Undo
    {
      const [df, dr] = await both({ type: 'functions_board/item_delete', entity_id: S1, cause: 'item', label: EFN });
      await new Promise((r) => setTimeout(r, 800));
      const [kf2, kr2] = await both({ type: 'functions_board/kept' });
      const mine = (k) => (k.kept || []).filter((x) => x.entity_id === S1).map((x) => { const c = Object.assign({}, x); ['id', 'at', 'by', 'size'].forEach((y) => delete c[y]); return c; });
      check('contract: 0.38.0 an item deleted from the board: the same answer, its copy listed the same (what, why, whose), and gone from both', JSON.stringify(Object.keys(df)) === JSON.stringify(Object.keys(dr)) && !!dr.kept
        && JSON.stringify(mine(kf2)) === JSON.stringify(mine(kr2)) && mine(kr2).length === 1 && mine(kr2)[0].cause === 'item' && !fake.states.has(S1) && !(await ha.rest('GET', 'states')).some((x) => x.entity_id === S1), { fake: mine(kf2), real: mine(kr2) });
      const [bf, br] = [await fake.ws({ type: 'functions_board/kept_restore', kept_id: df.kept, ids: {} }), await ha.ws({ type: 'functions_board/kept_restore', kept_id: dr.kept, ids: {} })];
      await new Promise((r) => setTimeout(r, 1500));
      const [lbf, lbr] = await labelsOf(S1).catch(() => [null, null]);
      check('contract: 0.38.0 ... made again by Undo from its copy: the same answer, in the function again in both', bf.ok === true && br.ok === true && bf.entity_id === br.entity_id && JSON.stringify((lbf || []).slice().sort()) === JSON.stringify((lbr || []).slice().sort()) && (lbr || []).includes(EFN), { fake: [bf, lbf], real: [br, lbr] });
    }
    } finally {
      // back as it was, whatever happened above (a copy left kept, or a label, would be found by the next suite)
      const quiet = (p) => p.catch(() => null);
      const entries = await ha.ws({ type: 'config_entries/get', domain: 'functions_board' });
      const flow = await ha.rest('POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
      await ha.rest('POST', 'config/config_entries/options/flow/' + flow.flow_id, { mode: 'full', card: false });
      for (const k of ((await quiet(ha.ws({ type: 'functions_board/kept' }))) || { kept: [] }).kept) { await quiet(ha.ws({ type: 'functions_board/kept_restore', kept_id: k.id })); await quiet(ha.ws({ type: 'functions_board/kept_drop', kept_id: k.id })); }
      const flow2 = await ha.rest('POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
      await ha.rest('POST', 'config/config_entries/options/flow/' + flow2.flow_id, { mode: 'organise', card: false });
      fake.store.mode = 'organise';
      await quiet(ha.ws({ type: 'call_service', domain: 'automation', service: 'turn_on', service_data: { entity_id: [A1, A2] } }));
      await quiet(fake.service('automation', 'turn_on', { entity_id: [A1, A2] }));
      await quiet(ha.ws({ type: 'functions_board/version_delete', label: EFN })); await quiet(fake.ws({ type: 'functions_board/version_delete', label: EFN }));
      const parking = Object.keys(((await quiet(ha.ws({ type: 'functions_board/get' }))) || {}).parking || {}).filter((l) => /^contract_engine_/.test(l));
      for (const l of [EFN].concat(parking)) { await quiet(ha.ws({ type: 'config/label_registry/delete', label_id: l })); await quiet(fake.ws({ type: 'config/label_registry/delete', label_id: l })); }
    }
  }
});
test.afterAll(() => done());
