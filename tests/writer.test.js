// The write gateway (0.22.0, class Writer in lib/writer.js): every change the board makes to Home Assistant.
// Run: node --test tests/writer.test.js
const { Writer, isWrite, errText, flowAsks, flowValues, Clock } = require('./lib/board-lib');
const { check } = require('./lib/check');

// a link that answers at once from `answer(kind, args)` and keeps what it was asked
function pretendLink(answer = () => ({})) {
  const calls = [], reports = [];
  const go = (kind, args) => { calls.push({ kind, args }); return Promise.resolve().then(() => answer(kind, args)); };
  return {
    calls, reports,
    ask: (msg, o) => go('ws', [msg, o]),
    api: (method, path, body, o) => go('api', [method, path, body, o]),
    service: (domain, service, data, target, o) => go('svc', [domain, service, data, target, o]),
    report: (kind, what, e) => reports.push({ kind, what, code: e.code }),
  };
}
const make = (o = {}) => {
  const link = pretendLink(o.answer), changed = [], before = [];
  const here = { off: o.off || '' };
  const w = new Writer(link, {
    clock: new Clock({ setTimeout: (fn) => { Promise.resolve().then(fn); return 1; }, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {} }),
    off: () => here.off,
    changed: (keys) => changed.push(...keys),
    before: o.before || ((what) => { before.push(what.kind); }),
  });
  return { w, link, changed, before, here };
};
const refused = async (p) => { try { await p; return null; } catch (e) { return e; } };

(async () => {
  // ---- what counts as a change
  const W = (c) => isWrite(c);
  check('a registry change, a helper change and an event are changes', W({ ws: { type: 'config/entity_registry/update' } }) && W({ ws: { type: 'config/label_registry/create' } }) && W({ ws: { type: 'input_boolean/delete' } }) && W({ ws: { type: 'counter/update' } }) && W({ ws: { type: 'fire_event' } }), null);
  check('... a question is not, nor the board\'s own data', !W({ ws: { type: 'config/entity_registry/list' } }) && !W({ ws: { type: 'config/entity_registry/get' } }) && !W({ ws: { type: 'render_template' } })
    && !W({ ws: { type: 'functions_board/set_layout' } }) && !W({ ws: { type: 'functions_board/version_delete' } }) && !W({ ws: { type: 'frontend/set_user_data' } }) && !W({ ws: { type: 'template/start_preview' } }), null);
  check('a config saved or deleted, an entry deleted, a state set: changes; a GET is not', W({ api: ['POST', 'config/automation/config/1', {}] }) && W({ api: ['DELETE', 'config/script/config/a'] })
    && W({ api: ['DELETE', 'config/config_entries/entry/e1'] }) && W({ api: ['POST', 'states/sensor.x', {}] }) && !W({ api: ['GET', 'config/automation/config/1'] }), null);
  check('a setup flow started, stepped through its menu or given up changes nothing; answers can finish it', !W({ api: ['POST', 'config/config_entries/options/flow', { handler: 'e1' }] }) && !W({ api: ['POST', 'config/config_entries/flow', { handler: 'template' }] })
    && !W({ api: ['POST', 'config/config_entries/flow/f1', { next_step_id: 'sensor' }] }) && !W({ api: ['DELETE', 'config/config_entries/options/flow/f1'] })
    && W({ api: ['POST', 'config/config_entries/options/flow/f1', { state: '{{ 1 }}' }] }) && W({ api: ['POST', 'config/config_entries/flow/f1', {}] }), null);
  check('every service call is a change', W({ svc: ['automation', 'turn_off'] }) && W({ svc: ['logbook', 'log'] }), null);

  // ---- a failure in words
  check('errText: Home Assistant\'s message, else its code, else the thing itself', errText(new Error('boom')) === 'boom' && errText({ code: 'not_found' }) === 'not_found' && errText({ body: { message: 'bad' } }) === 'bad' && errText('plain') === 'plain' && errText(null) === '', null);

  // ---- a form's values, a folded section kept as Home Assistant takes it back
  const schema = [{ name: 'state', description: { suggested_value: '{{ 1 }}' } }, { name: 'unit', description: {} }, { name: 'advanced_options', type: 'expandable', schema: [{ name: 'availability', description: { suggested_value: '{{ true }}' } }] }];
  const fv = flowValues(schema);
  check('0.39.3 flowAsks: what is in a section is named with it, and the section too', flowAsks(schema).includes('advanced_options') && flowAsks(schema).includes('advanced_options.availability') && flowAsks(schema).includes('state') && !flowAsks(schema).includes('availability'), flowAsks(schema));
  check('flowValues: nested by section, and flat by name', JSON.stringify(fv.values) === JSON.stringify({ state: '{{ 1 }}', advanced_options: { availability: '{{ true }}' } }) && fv.flat.availability === '{{ true }}' && !('unit' in fv.flat), fv);

  // ---- the integration turned off or gone (0.38.0rc25): nothing is changed
  {
    const { w, link, before, here } = make({ off: 'It is turned off' });
    const e1 = await refused(w.registry('entity', 'update', { entity_id: 'light.a', labels: ['x'] }));
    const e2 = await refused(w.saveConfig('automation', '1', {}));
    const e3 = await refused(w.service('automation', 'turn_off', {}, { entity_id: 'automation.a' }));
    const e4 = await refused(w.helper('input_boolean', 'delete', { input_boolean_id: 'x' }));
    check('with the integration off, every change is refused in its words, sent nowhere and reported', [e1, e2, e3, e4].every((e) => e && e.code === 'not_set_up' && e.message === 'It is turned off') && link.calls.length === 0 && before.length === 0 && link.reports.length === 4, { calls: link.calls.length, reports: link.reports });
    here.off = '';
    await w.saveConfig('automation', '1', { alias: 'a' });
    check('... and on again, it goes', link.calls.length === 1 && link.calls[0].args[0] === 'POST' && link.calls[0].args[1] === 'config/automation/config/1', link.calls);
  }

  // ---- the integration's engine (0.38.0): what it changes when the board asks goes through the gateway
  check('0.38.0 the engine\'s commands that change Home Assistant are changes; its reads and the versions it keeps are not', W({ ws: { type: 'functions_board/version_apply' } }) && W({ ws: { type: 'functions_board/parked_back' } })
    && W({ ws: { type: 'functions_board/parked_delete' } }) && W({ ws: { type: 'functions_board/kept_restore' } }) && !W({ ws: { type: 'functions_board/version_plan' } }) && !W({ ws: { type: 'functions_board/version_save' } })
    && !W({ ws: { type: 'functions_board/version_now' } }) && !W({ ws: { type: 'functions_board/kept' } }), null);
  check('0.38.0 putting a snapshot back and deleting an item are changes; planning and looking again are not', W({ ws: { type: 'functions_board/snapshot_apply' } }) && W({ ws: { type: 'functions_board/item_delete' } }) && !W({ ws: { type: 'functions_board/snapshot_plan' } }) && !W({ ws: { type: 'functions_board/snapshot_check' } }), null);
  {
    const order = [];
    const { w, link, changed } = make({ before: (what) => { order.push('before ' + what.kind); } });
    await w.engine('functions_board/version_apply', { label: 'garage', version_id: 'v', sig: 's' });
    check('0.38.0 the engine: the hook before, then it is asked; configs and registries held made stale; in the log', order.join() === 'before engine.version_apply' && !!link.calls[0] && link.calls[0].args[0].sig === 's'
      && changed.includes('cfg:') && changed.includes('reg') && w.log.slice(-1)[0].kind === 'engine.version_apply' && w.log.slice(-1)[0].ok === true, { order, changed, log: w.log });
    const e3 = await refused(w.engine('functions_board/version_save', { label: 'garage', name: 'x' }));
    check('0.38.0 only the engine\'s own changes are asked this way', e3 && e3.code === 'invalid' && link.calls.length === 1, e3);
  }

  // ---- before, after, the log
  {
    const order = [];
    const { w, link, changed } = make({ before: (what) => { order.push('before ' + what.kind); } });
    const orig = link.api;
    link.api = (...a) => { order.push('call'); return orig(...a); };
    await w.saveConfig('script', 'morning', { sequence: [] });
    check('the hook before a write runs first, then the write; what the board holds of configs is made stale', order.join(',') === 'before script.save,call' && changed.includes('cfg:'), { order, changed });
    check('... and the write is in the log', w.log.length === 1 && w.log[0].kind === 'script.save' && w.log[0].ok === true, w.log);
  }
  {
    const { w, link } = make({ before: () => { throw new Error('no snapshot'); } });
    const e = await refused(w.deleteConfig('automation', '1'));
    check('a write whose hook before it fails is not sent', e && e.message === 'no snapshot' && link.calls.length === 0, link.calls);
  }
  {
    const { w } = make({ answer: () => { throw Object.assign(new Error('Entity ID is already in use'), { code: 'invalid_info' }); } });
    const e = await refused(w.registry('entity', 'update', { entity_id: 'a.b', new_entity_id: 'a.c' }));
    check('a write Home Assistant refuses fails with its words, and the log says so', e && w.log[0].ok === false && w.log[0].error === 'Entity ID is already in use', w.log);
  }

  // ---- setup flows (one driver for Replace and Template Studio)
  {
    const { w, link } = make({ answer: (kind, [m, p, body]) => {
      if (kind !== 'api') return {};
      if (p === 'config/config_entries/options/flow') return { flow_id: 'f1', data_schema: [{ name: 'state', description: { suggested_value: '{{ 2 }}' } }] };
      if (m === 'POST' && p === 'config/config_entries/options/flow/f1') return { type: 'form', errors: { state: 'invalid template' } };
      return null;
    } });
    const r = await w.flowRead('e1');
    check('flowRead: the form\'s values, and the form given up', r.values.state === '{{ 2 }}' && link.calls.some((c) => c.args[0] === 'DELETE' && c.args[1] === 'config/config_entries/options/flow/f1'), link.calls.map((c) => c.args.slice(0, 2)));
    link.calls.length = 0;
    const e = await refused(w.flowWrite('e1', { name: 'Kept out', state: '{{ 3 }}' }));
    const sent = link.calls.find((c) => c.args[0] === 'POST' && c.args[1] === 'config/config_entries/options/flow/f1');
    check('flowWrite: a refused answer is an error in Home Assistant\'s words, and the form is given up', e && e.message === 'invalid template' && link.calls.some((c) => c.args[0] === 'DELETE'), link.calls.map((c) => c.args.slice(0, 2)));
    check('... an options form isn\'t given the helper\'s name', sent && !('name' in sent.args[2]) && sent.args[2].state === '{{ 3 }}', sent && sent.args[2]);
  }
  {
    const { w, link } = make({ answer: (kind, [m, p, body]) => {
      if (kind !== 'api') return {};
      if (p === 'config/config_entries/flow') return { flow_id: 'f2', type: 'menu' };
      if (p === 'config/config_entries/flow/f2' && body && body.next_step_id) return { flow_id: 'f2', type: 'form', data_schema: [{ name: 'name' }, { name: 'state' }] };
      if (p === 'config/config_entries/flow/f2') return { type: 'create_entry', result: { entry_id: 'new1' } };
      return null;
    } });
    const fin = await w.flowCreate('template', 'sensor', (schema) => ({ name: 'Made', state: '{{ 4 }}', fields: schema.length }));
    const steps = link.calls.map((c) => c.args[1] + (c.args[2] && c.args[2].next_step_id ? ' → ' + c.args[2].next_step_id : ''));
    check('flowCreate: the menu step for its kind, then the answers made from the form; the new entry', fin.result.entry_id === 'new1' && steps.join(' | ') === 'config/config_entries/flow | config/config_entries/flow/f2 → sensor | config/config_entries/flow/f2'
      && link.calls[2].args[2].name === 'Made' && link.calls[2].args[2].fields === 2, steps);
  }

  // ---- create-and-find
  {
    let n = 0;
    const { w, changed } = make({ answer: (kind, [msg]) => (msg && msg.type === 'config/entity_registry/list' ? (++n < 3 ? [] : [{ entity_id: 'script.made', unique_id: 'made' }]) : {}) });
    const e = await w.find((x) => x.unique_id === 'made', 2000);
    check('find: asks again until Home Assistant has the entry, and marks the registries stale', e && e.entity_id === 'script.made' && n === 3 && changed.includes('reg'), { n, e });
    const none = await w.find((x) => x.unique_id === 'never', 500);
    check('... and gives up after its time', none === null, none);
  }
  // ---- before a batch (0.22.2): may it be made, and the hook, once, nothing sent
  {
    const { w, link, before, here } = make();
    await w.ready('replace');
    check('ready: the hook before a write runs, and nothing is sent', before.join() === 'replace' && link.calls.length === 0, { before, calls: link.calls });
    here.off = 'off';
    const e = await refused(w.ready('replace'));
    check('ready: with the integration off, a batch is refused before it starts', e && e.code === 'not_set_up' && before.length === 1, e && e.code);
  }
  {
    const { w } = make({ before: () => { throw Object.assign(new Error('no snapshot'), { code: 'no_snapshot' }); } });
    const e = await refused(w.ready('version.restore'));
    check('ready: a hook that fails refuses the batch with its reason', e && e.code === 'no_snapshot', e && e.code);
  }
  // ---- onWrite (0.23.0): notified on start, ok and fail with config target metadata
  {
    const events = [];
    const link = pretendLink((kind, [m, p]) => { if (p === 'config/automation/config/bad') throw new Error('denied'); return { result: 'ok' }; });
    const w = new Writer(link, {
      onWrite: (phase, what) => events.push(`${phase}:${what.kind}:${what.dom}:${what.id}:${what.cfg ? what.cfg.alias : ''}`),
    });
    await w.saveConfig('automation', 'a1', { alias: 'First' });
    await refused(w.saveConfig('automation', 'bad', { alias: 'Bad' }));
    check('0.23.0 onWrite: start and ok on saveConfig (with dom, id, cfg), and fail when refused by HA',
      events.join(' | ') === 'start:automation.save:automation:a1:First | ok:automation.save:automation:a1:First | start:automation.save:automation:bad:Bad | fail:automation.save:automation:bad:Bad', events);
  }
  // ---- (0.23.1, A04) whether it may be made is checked again after the hook before a write (a snapshot takes seconds)
  {
    let off = '';
    const link = pretendLink();
    const w = new Writer(link, {
      clock: new Clock({ setTimeout: (fn) => { Promise.resolve().then(fn); return 1; }, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {} }),
      off: () => off, changed: () => {},
      before: async () => { off = 'off'; },
    });
    const e = await refused(w.saveConfig('script', 'x', { alias: 'x' }));
    check('a write is refused, and not sent, when the integration was turned off while the hook waited', e && e.code === 'not_set_up' && link.calls.length === 0, { e: e && e.code, calls: link.calls });
  }
})();
