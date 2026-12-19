// Undo made by the write gateway (0.22.0, class Recorder in lib/recorder.js): each write recorded with what was
// there before; undo, redo, and the check that nothing was changed elsewhere since. Run: node --test tests/recorder.test.js
const { Recorder, flowFits } = require('./lib/board-lib');
const { check } = require('./lib/check');

// a home held in hand: configs, the entity registry, labels, a helper list, states
function home() {
  const h = {
    cfg: { 'automation/1': { id: '1', alias: 'Before' } },
    ents: { 'light.a': { entity_id: 'light.a', name: null, labels: ['b', 'a'] } },
    labels: [{ label_id: 'garage', name: 'Garage', icon: null }],
    helpers: { input_boolean: [{ id: 'guest', name: 'Guest' }] },
    states: { 'automation.x': { state: 'on' }, 'automation.y': { state: 'off' } },
    calls: [], later: [], waits: 0,
  };
  const w = {
    saveConfig: async (dom, id, cfg) => {
      h.calls.push(['save', dom, id]);
      // (0.36.2) h.saveFails: Home Assistant says no; h.saveLost: made, but the answer never comes; h.saveDropped: not made, no answer
      if (h.saveFails && h.saveFails(id)) throw { code: 'invalid_format', message: 'Message malformed' };
      if (h.saveDropped) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' });
      h.cfg[dom + '/' + id] = JSON.parse(JSON.stringify(cfg));
      if (h.saveLost) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' });
    },
    deleteConfig: async (dom, id) => { h.calls.push(['delete', dom, id]); delete h.cfg[dom + '/' + id]; },
    registry: async (reg, op, data) => {
      h.calls.push(['registry', reg, op]);
      if (reg === 'entity') {
        const e = h.ents[data.entity_id];
        Object.entries(data).forEach(([k, v]) => {
          if (k === 'entity_id') return;
          // as Home Assistant does: the scopes an update doesn't name are kept, one named with null is taken off
          if (k === 'categories') { e.categories = Object.assign({}, e.categories || {}, v); Object.keys(e.categories).forEach((sc) => { if (e.categories[sc] == null) delete e.categories[sc]; }); } else e[k] = v;
        });
      }
      if (reg === 'label' && op === 'update') Object.assign(h.labels.find((l) => l.label_id === data.label_id), data);
      if (reg === 'label' && op === 'create') { const l = Object.assign({ label_id: 'new' + h.labels.length }, data); h.labels.push(l); return l; }
      if (reg === 'label' && op === 'delete') h.labels = h.labels.filter((l) => l.label_id !== data.label_id);
      return {};
    },
    helper: async (dom, op, data) => {
      h.calls.push(['helper', dom, op]);
      const list = h.helpers[dom];
      if (op === 'update') Object.assign(list.find((x) => x.id === data[dom + '_id']), Object.fromEntries(Object.entries(data).filter(([k]) => k !== dom + '_id')));
      if (op === 'create') { const it = Object.assign({ id: 'made' + list.length }, data); list.push(it); return it; }
      if (op === 'delete') h.helpers[dom] = list.filter((x) => x.id !== data[dom + '_id']);
      return {};
    },
    // (one unavailable stays so)
    // (0.37.1) h.svc(id, turn): what happens to one automation ('switch' as asked, 'stay', 'later': when the clock is
    // next waited on); h.svcAnswer: 'ok', 'lost' (no answer comes), 'no' (Home Assistant says no)
    service: async (d, s, data, target) => {
      h.calls.push(['service', s, [].concat(target.entity_id).join()]);
      const to = s === 'turn_on' ? 'on' : 'off';
      [].concat(target.entity_id).forEach((id) => {
        if ((h.states[id] || {}).state === 'unavailable') return;
        const what = h.svc ? h.svc(id, s) : 'switch';
        if (what === 'switch') h.states[id] = { state: to };
        if (what === 'later') h.later.push(() => { h.states[id] = { state: to }; });
      });
      if (h.svcAnswer === 'lost') throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' });
      if (h.svcAnswer === 'no') throw { code: 'service_validation_error', message: 'Not allowed' };
      if (h.svcAnswer === 'mode') throw Object.assign(new Error('Organize only'), { code: 'not_allowed' });
    },
    flowRead: async () => (h.flowFails ? null : { values: { state: '{{ 1 }}' } }),
    flowWrite: async (id, body) => { h.calls.push(['flowWrite', id]); return {}; },
  };
  const link = {
    // as Home Assistant answers: a config that isn't there is a 404; h.readFails makes a GET fail another way
    api: async (m, path) => {
      const k = path.replace(/^config\/(\w+)\/config\//, '$1/');
      if (m === 'GET' && h.readFails && (h.readFails === true || h.readFails())) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' });
      if (m === 'GET' && !h.cfg[k]) throw { error: 'Response error: 404', status_code: 404, body: { message: 'Resource not found' } };
      return h.cfg[k] ? JSON.parse(JSON.stringify(h.cfg[k])) : null;
    },
    ask: async (msg) => {
      if (msg.type === 'config/entity_registry/get') return h.ents[msg.entity_id] ? JSON.parse(JSON.stringify(h.ents[msg.entity_id])) : null;
      if (msg.type === 'config/label_registry/list') { if (h.listFails) throw Object.assign(new Error('connection lost'), { code: 3 }); return JSON.parse(JSON.stringify(h.labels)); }
      if (msg.type === 'config/entity_registry/list') return JSON.parse(JSON.stringify(Object.values(h.ents)));
      if (msg.type === 'config/device_registry/list') return JSON.parse(JSON.stringify(h.devs || []));
      if (msg.type === 'config/area_registry/list') return JSON.parse(JSON.stringify(h.areas || []));
      const d = /^(\w+)\/list$/.exec(msg.type); if (d) return JSON.parse(JSON.stringify(h.helpers[d[1]] || []));
      return null;
    },
  };
  // (the clock waited on: what was to come later comes)
  h.rec = () => new Recorder(w, link, { state: (id) => h.states[id], pause: async () => { h.waits++; h.later.splice(0).forEach((f) => f()); } });
  return h;
}

(async () => {
  {
    const h = home(), r = h.rec();
    await r.saveConfig('automation', '1', { id: '1', alias: 'After' });
    await r.saveConfig('automation', '2', { id: '2', alias: 'New' });
    check('a change set: unchanged since, ready to undo', await r.unchanged('undo'), null);
    await r.undo();
    check('undo: a config changed is saved back as it was; one made is deleted, last first', h.cfg['automation/1'].alias === 'Before' && !h.cfg['automation/2'] && h.calls.slice(-2).map((c) => c[0]).join() === 'delete,save', h.calls);
    check('... then unchanged since, ready to redo', await r.unchanged('redo'), null);
    await r.redo();
    check('redo: made again as the change set left them', h.cfg['automation/1'].alias === 'After' && h.cfg['automation/2'].alias === 'New', h.cfg);
    h.cfg['automation/1'].alias = 'Edited in Home Assistant';
    check('changed elsewhere since: undo is told so (and doesn\'t have to overwrite it)', (await r.unchanged('undo')) === false, null);
  }
  {
    const h = home(), r = h.rec();
    await r.registry('entity', 'update', { entity_id: 'light.a', labels: ['a', 'b', 'c'], name: 'Lamp' });
    check('registry: only the fields written are compared (labels in any order)', await r.unchanged('undo'), h.ents);
    await r.undo();
    check('registry undo: each field as it was', h.ents['light.a'].name === null && h.ents['light.a'].labels.join() === 'b,a', h.ents['light.a']);
    const r2 = h.rec();
    const made = await r2.registry('label', 'create', { name: 'Porch' });
    await r2.registry('label', 'update', { label_id: 'garage', name: 'Garage 2' });
    await r2.undo();
    check('a label made is deleted; one renamed is named back', !h.labels.some((l) => l.label_id === made.label_id) && h.labels.find((l) => l.label_id === 'garage').name === 'Garage', h.labels);
    await r2.redo();
    check('redo makes it again (under a new id), and checks it by that id', h.labels.some((l) => l.name === 'Porch') && await r2.unchanged('undo'), h.labels);
  }
  {
    const h = home(), r = h.rec();
    await r.helper('input_boolean', 'update', { input_boolean_id: 'guest', name: 'Guests' });
    await r.helper('input_boolean', 'create', { name: 'Away' });
    check('helpers: unchanged since', await r.unchanged('undo'), h.helpers);
    await r.undo();
    check('helper undo: settings as they were, one made deleted', h.helpers.input_boolean.length === 1 && h.helpers.input_boolean[0].name === 'Guest', h.helpers);
  }
  {
    const h = home(), r = h.rec();
    await r.service('automation', 'turn_off', {}, { entity_id: ['automation.x', 'automation.y'] });
    await r.undo();
    check('automations turned off: undo puts each back as it was (on stays on, off stays off)', h.states['automation.x'].state === 'on' && h.states['automation.y'].state === 'off' && !h.calls.some((c) => c[0] === 'service' && c[1] === 'turn_on' && c[2].includes('automation.y')), h.calls);
    let refused = null;
    try { await r.service('light', 'turn_on', {}, { entity_id: 'light.a' }); } catch (e) { refused = e.message; }
    check('what it can\'t take back it refuses, before anything is written', /can't take back light\.turn_on/.test(refused || '') && !h.calls.some((c) => c[1] === 'turn_on' && c[2] === 'light.a'), refused);
  }
  {
    // (0.37.1, N30, N40) what's recorded of a group switched is what each did, whatever the answer was
    const three = () => { const h = home(); h.states = { 'automation.x': { state: 'on' }, 'automation.y': { state: 'on' }, 'automation.z': { state: 'on' } }; return h; };
    const ids = ['automation.x', 'automation.y', 'automation.z'];
    const go = async (h) => { const r = h.rec(); let e = null; try { await r.service('automation', 'turn_off', {}, { entity_id: ids }); } catch (x) { e = x; } return { r, e }; };
    {
      const h = three(); h.svcAnswer = 'lost';
      const { r, e } = await go(h);
      check('0.37.1 automations switched and the answer lost: a step all the same, and said to be unsure', r.steps.length === 1 && !!e && e.code === 'unknown_outcome' && e.switched.length === 3 && r.switches[0].switched.length === 3, e && e.message);
      h.svcAnswer = 'ok';
      await r.undo();
      check('0.37.1 ... its undo turns them back on', ids.every((id) => h.states[id].state === 'on'), h.states);
    }
    {
      const h = three(); h.svcAnswer = 'lost'; h.svc = () => 'stay';
      const { r, e } = await go(h);
      check('0.37.1 the answer lost and nothing switched (yet): still a step, unsure, and the state looked at for a while', r.steps.length === 1 && e.code === 'unknown_outcome' && e.switched.length === 0 && h.waits >= 10, { waits: h.waits, e: e && e.message });
      check('0.37.1 ... which checks as unchanged while nothing has switched, and not once one has', (await r.unchanged('undo')) && ((h.states['automation.x'] = { state: 'off' }), !(await r.unchanged('undo'))), null);
    }
    {
      const h = three(); h.svcAnswer = 'no'; h.svc = () => 'stay';
      const { r, e } = await go(h);
      check('0.37.1 Home Assistant said no and nothing switched: the error, no step', r.steps.length === 0 && !!e && e.code === 'service_validation_error', e);
    }
    {
      const h = three(); h.svcAnswer = 'mode'; h.svc = () => 'stay';
      const { r, e } = await go(h);
      check('0.37.1 refused before anything was sent: no step, and no waiting', r.steps.length === 0 && e.code === 'not_allowed' && h.waits === 0, { waits: h.waits });
    }
    {
      const h = three(); h.svcAnswer = 'no'; h.svc = (id) => (id === 'automation.x' ? 'switch' : 'stay');
      const { r, e } = await go(h);
      check('0.37.1 an error with one of three switched: a step for what did, the error with which', r.steps.length === 1 && e.code === 'service_validation_error' && e.switched.join() === 'automation.x' && e.not.length === 2, e && e.message);
      h.svcAnswer = 'ok'; h.svc = null;
      await r.undo();
      check('0.37.1 ... undone, that one is on again', h.states['automation.x'].state === 'on', h.states);
    }
    {
      const h = three(); h.svc = (id) => (id === 'automation.z' ? 'later' : 'switch');
      const { r, e } = await go(h);
      check('0.37.1 a state that comes a moment after the answer is waited for', !e && r.switches[0].switched.length === 3 && r.switches[0].not.length === 0 && h.waits >= 1 && h.waits < 5, { waits: h.waits, sw: r.switches });
    }
    {
      const h = three(); h.svc = (id) => (id === 'automation.z' ? 'stay' : 'switch');
      const { r, e } = await go(h);
      check('0.37.1 answered, and one of three never switched: said, with the step recording what is so', !e && r.switches[0].not.join() === 'automation.z' && r.steps[0].after['automation.z'] === 'on' && (await r.unchanged('undo')), r.switches);
    }
    {
      const h = three(), r = h.rec();
      const p = r.saveConfig('automation', '1', { id: '1', alias: 'After' });
      const during = r.busy;
      await p;
      check('0.37.1 a recorder says while a write is in hand, and when it has been made a step', during === 1 && r.busy === 0 && r.stepped === false && (r.step({ label: 'f', text: 't' }), r.stepped === true), { during });
    }
  }
  {
    const h = home(), r = h.rec();
    let undone = 0, redone = 0;
    await r.saveConfig('automation', '1', { id: '1', alias: 'After' });
    const s = r.step({ label: 'garage', text: 'rename', onUndo: () => { undone++; }, onRedo: () => { redone++; } });
    await s.undo(); await s.redo();
    check('step(): the board\'s undo step, with what its own data does on undo and redo', s.label === 'garage' && s.text === 'rename' && undone === 1 && redone === 1 && typeof s.check === 'function' && await s.check('undo'), null);
  }
  {
    // (0.36.2, D15) a check that can't read: never "not there", so never passes
    const h = home();
    h.labels.push({ label_id: 'spare', name: 'Spare' });
    const r = h.rec();
    await r.registry('label', 'delete', { label_id: 'spare' });
    h.listFails = true;
    let threw = null;
    try { await r.unchanged('undo'); } catch (e) { threw = e; }
    check('D15 a check whose read failed (the connection lost) says it couldn\'t tell, not that the label is gone', !!threw && threw.code === 'unreadable', threw);
  }
  {
    // (0.36.2, B05) a write made but its answer lost: read back, so it's recorded and Undo takes it back
    const h = home(), r = h.rec();
    h.saveLost = true;
    let res = 'threw';
    try { res = await r.saveConfig('automation', '1', { id: '1', alias: 'Made' }); } catch (e) { res = e; }
    check('B05 made, answer lost: done, recorded', res === undefined && r.steps.length === 1 && h.cfg['automation/1'].alias === 'Made', r.steps.length);
    h.saveLost = false;
    await r.undo();
    check('... and Undo takes it back', h.cfg['automation/1'].alias === 'Before', h.cfg['automation/1']);
    const h2 = home(), r2 = h2.rec();
    h2.saveDropped = true;
    let threw = null;
    try { await r2.saveConfig('automation', '1', { id: '1', alias: 'Made' }); } catch (e) { threw = e; }
    check('B05 not made, no answer: the error stands, nothing recorded', !!threw && threw.code === 'timeout' && r2.steps.length === 0, { threw, n: r2.steps.length });
    const h3 = home(), r3 = h3.rec();
    let reads = 0;
    h3.saveLost = true; h3.readFails = () => ++reads > 1;   // read before writing, then not
    threw = null;
    try { await r3.saveConfig('automation', '1', { id: '1', alias: 'Made' }); } catch (e) { threw = e; }
    check('B05 no answer and it can\'t be read back: unknown, said so, and recorded so Undo can put it back', !!threw && threw.code === 'unknown_outcome' && r3.steps.length === 1, { threw, n: r3.steps.length });
    const h4 = home(), r4 = h4.rec();
    h4.saveFails = () => true;
    threw = null;
    try { await r4.saveConfig('automation', '1', { id: '1', alias: 'Made' }); } catch (e) { threw = e; }
    check('B05 Home Assistant saying no isn\'t read back: the error stands, nothing recorded', !!threw && threw.code === 'invalid_format' && r4.steps.length === 0 && !h4.calls.some((c) => c[0] === 'get'), threw);
  }
  {
    // (0.36.2, B05) an undo of three writes that stops at the second: the first stays taken back, the rest as they were;
    // undo again carries on with the rest
    const h = home();
    h.cfg['automation/2'] = { id: '2', alias: 'B0' }; h.cfg['automation/3'] = { id: '3', alias: 'C0' };
    const r = h.rec();
    await r.saveConfig('automation', '1', { id: '1', alias: 'A1' });
    await r.saveConfig('automation', '2', { id: '2', alias: 'B1' });
    await r.saveConfig('automation', '3', { id: '3', alias: 'C1' });
    h.saveFails = (id) => id === '2';
    let threw = null;
    try { await r.undo(); } catch (e) { threw = e; }
    check('B05 undo stopped partway: how far it got, the third taken back, the rest as they were',
      !!threw && threw.partial && threw.partial.done === 1 && threw.partial.n === 3 && h.cfg['automation/3'].alias === 'C0' && h.cfg['automation/2'].alias === 'B1' && h.cfg['automation/1'].alias === 'A1', { threw, cfg: h.cfg });
    check('... and unchanged since, each where it is now', await r.unchanged('undo'), null);
    h.saveFails = null;
    await r.undo();
    check('... undo again carries on with the rest only', h.cfg['automation/1'].alias === 'Before' && h.cfg['automation/2'].alias === 'B0' && h.calls.filter((c) => c[0] === 'save' && c[2] === '3').length === 2, h.calls);
    await r.redo();
    check('... redo then makes all three again', h.cfg['automation/1'].alias === 'A1' && h.cfg['automation/2'].alias === 'B1' && h.cfg['automation/3'].alias === 'C1', h.cfg);
  }
})();

// 0.22.0: every undo step a recorder's: notes for what changes some other way, wrap() for a compound step
(async () => {
  const h = { on: true, calls: [] };
  const r = new Recorder({}, {});
  r.note({ now: async () => h.on, before: false, after: true, undo: async () => { h.on = false; h.calls.push('undo'); }, redo: async () => { h.on = true; h.calls.push('redo'); } });
  check('note: checked by its now/before/after (changed elsewhere: not unchanged)', await r.unchanged('undo') && (h.on = false, !(await r.unchanged('undo'))) && (h.on = true, true), null);
  await r.undo();
  check('note: undone with its own undo, then ready to redo', !h.on && await r.unchanged('redo'), h);
  const r2 = new Recorder({}, {});
  r2.note({ undo: async () => {}, redo: async () => {}, after: 1 });
  check('note: nothing to check one way (no before) passes that way', await r2.unchanged('redo'), null);
  let lid = 'old', checked = [];
  const st = { get label() { return lid; }, text: 'make', check: async (dir) => { checked.push(dir); return dir === 'undo'; }, undo: async () => {}, redo: async () => {} };
  const step = new Recorder({}, {}).wrap(st);
  lid = 'new';
  check('wrap: the step\'s own check, and its label read when it\'s asked (a getter)', step.label === 'new' && await step.check('undo') && !(await step.check('redo')) && checked.join() === 'undo,redo' && step.text === 'make', { label: step.label, checked });
})();

// 0.22.0: a new setup-flow helper (Template Studio's): Undo deletes its entry; Redo makes it again from the same answers
(async () => {
  let entries = [], n = 0;
  const w = {
    flowCreate: async (handler, step, body) => { const id = 'e' + (++n); entries.push({ entry_id: id, domain: handler, body: typeof body === 'function' ? body([]) : body }); return { type: 'create_entry', result: { entry_id: id } }; },
    deleteEntry: async (id) => { entries = entries.filter((e) => e.entry_id !== id); },
    flowRead: async (id) => { const e = entries.find((x) => x.entry_id === id); return e ? { values: Object.assign({}, e.body) } : null; },
  };
  let listFails = false;
  const link = { ask: async (m) => { if (m.type === 'config_entries/get' && listFails) throw Object.assign(new Error('time out'), { code: 'timeout' }); return m.type === 'config_entries/get' ? entries.filter((e) => e.domain === m.domain) : null; } };
  const r = new Recorder(w, link);
  await r.flowCreate('template', 'sensor', () => ({ name: 'Door open' }));
  check('flowCreate: made, and unchanged since', entries.length === 1 && await r.unchanged('undo'), entries);
  await r.undo();
  check('... Undo deletes the entry it made', entries.length === 0 && await r.unchanged('redo'), entries);
  await r.redo();
  check('... Redo makes it again from the same answers, and checks it by its new entry', entries.length === 1 && entries[0].entry_id === 'e2' && entries[0].body.name === 'Door open' && r.steps[0].id === 'e2' && await r.unchanged('undo'), entries);
  // (0.37.1, a third review: 13) its settings changed since: a change, Undo asks
  entries[0].body = { name: 'Door open', state: 'edited elsewhere' };
  check('0.37.1 a third review: a setup-flow helper made, then edited elsewhere, is a change', !(await r.unchanged('undo')), entries);
  entries[0].body = { name: 'Door open' };
  await r.undo();
  listFails = true;
  let said = null;
  try { await r.unchanged('redo'); } catch (e) { said = e.code; }
  check('0.37.1 a third review: a list of entries that couldn\'t be read is no answer (not "gone", so no second one is made)', said === 'unreadable', said);
  listFails = false;
})();

// (0.37.1, a third review: 13) a helper made is compared as it was made, not only whether it is there
(async () => {
  let item = { id: 'x', name: 'A' };
  const rec = new Recorder({ helper: async () => item }, { ask: async () => [item] });
  await rec.helper('input_boolean', 'create', { name: 'A' });
  const same = await rec.unchanged('undo');
  item = { id: 'x', name: 'B' };
  check('0.37.1 a third review: a helper made, renamed elsewhere since, is a change (Undo asks before deleting it)', same && !(await rec.unchanged('undo')), item);
  let fail = false;
  const rec2 = new Recorder({ helper: async () => ({ id: 'y', name: 'C' }) }, { ask: async () => { if (fail) throw Object.assign(new Error('lost'), { code: 'timeout' }); return []; } });
  await rec2.helper('input_boolean', 'create', { name: 'C' });
  fail = true;
  let said = null;
  try { await rec2.unchanged('undo'); } catch (e) { said = e.code; }
  check('0.37.1 a third review: ... a list that couldn\'t be read says so (not "gone", not "as made")', said === 'unreadable', said);
})();

// (0.37.1, a third review: 14) a setup-flow helper's settings written, the answer lost
(async () => {
  const mk = (apply) => {
    const h = { values: { a: 1, b: 2 }, fails: false, lost: true };
    const w = { flowRead: async () => (h.fails ? null : { values: Object.assign({}, h.values) }), flowWrite: async (id, body) => { if (!h.lost) { Object.assign(h.values, body); return {}; } h.lost = false; if (apply) Object.assign(h.values, body); throw Object.assign(new Error('time out'), { code: 'timeout' }); } };
    return { h, r: new Recorder(w, {}) };
  };
  {
    const { h, r } = mk(true);
    let said = 'none';
    try { await r.flowWrite('e1', { a: 5 }); } catch (e) { said = e.code; }
    const st = r.steps[0];
    check('0.37.1 a third review: settings written but the answer lost: a step, and done (they read back as asked)', said === 'none' && r.steps.length === 1 && st.after && st.after.a === 5 && h.values.a === 5, { said, steps: r.steps.length });
    await r.undo();
    check('0.37.1 a third review: ... Undo puts back what was there', h.values.a === 1, h.values);
  }
  {
    const { r } = mk(false);
    let said = 'none';
    try { await r.flowWrite('e1', { a: 5 }); } catch (e) { said = e.code; }
    check('0.37.1 a third review: not written, the answer lost: the error, no step', said === 'timeout' && r.steps.length === 0, { said, steps: r.steps.length });
  }
  {
    const { h, r } = mk(true);
    const w = r.w, write = w.flowWrite;
    w.flowWrite = async (id, body) => { try { await write(id, body); } finally { h.fails = true; } };
    let said = 'none';
    try { await r.flowWrite('e1', { a: 5 }); } catch (e) { said = e.code; }
    check('0.37.1 a third review: the answer lost and the read after failing: a step, and not known (said)', said === 'unknown_outcome' && r.steps.length === 1, { said, steps: r.steps.length });
    // (0.37.1, a fourth review: 14) read back now, the write landed: Undo's check holds, and Undo puts back what was there
    h.fails = false;
    const ok = await r.unchanged('undo');
    check('0.37.1 a fourth review (14): the answer lost, the read failing, then read as asked: Undo may go ahead', ok === true, { ok, values: h.values });
  }
  // (0.37.1, a fourth review: 14) the answer lost while another editor saved a third value: not the request, so
  // automatic Undo is refused (it put 1 back over the other editor's 3)
  for (const fn of [false, true]) {
    const h = { values: { a: 1, b: 2 } };
    let calls = 0;
    const w = {
      flowRead: async () => ({ values: Object.assign({}, h.values) }),
      flowWrite: async (id, body) => { const v = typeof body === 'function' ? body([{ name: 'a' }, { name: 'b' }]) : body; if (++calls === 1) { h.values = { a: 3, b: 2 }; throw Object.assign(new Error('time out'), { code: 'timeout' }); } Object.assign(h.values, v); return {}; },
    };
    const r = new Recorder(w, {});
    let said = 'none';
    try { await r.flowWrite('e1', fn ? () => ({ a: 2 }) : { a: 2 }); } catch (e) { said = e.code; }
    const ok = await r.unchanged('undo');
    const how = fn ? ' (answers built from the form)' : '';
    check('0.37.1 a fourth review (14): the answer lost and another editor\'s value read back: not known, and Undo\'s check refuses' + how, said === 'unknown_outcome' && r.steps.length === 1 && ok === false && h.values.a === 3, { said, ok, values: h.values, after: r.steps[0] && r.steps[0].after });
    // the request as it was: the step stands for 2
    check('0.37.1 a fourth review (14): ... the step stands for what was asked, never for what was found' + how, !!r.steps[0] && r.steps[0].after.a === 2 && r.steps[0].after.b === 2, r.steps[0] && r.steps[0].after);
  }
  {
    // answers never built (the form didn't open): nothing was sent, no step
    let reads = 0;
    const r = new Recorder({ flowRead: async () => { if (++reads > 1) throw new Error('no answer'); return { values: { a: 1 } }; }, flowWrite: async () => { throw Object.assign(new Error('time out'), { code: 'timeout' }); } }, {});
    let said = 'none';
    try { await r.flowWrite('e1', () => ({ a: 2 })); } catch (e) { said = e.code; }
    check('0.37.1 a fourth review (14): the form never opened (no answers built), the read after failing too: the error, no step', said === 'timeout' && r.steps.length === 0, { said, steps: r.steps.length });
  }
})();

// (0.37.1, a fifth review: 14) what is read back stands for the step only when all of it is this write's, on both
// replies: another editor's value written before the read, or a field this write left out that they set, is theirs,
// and Undo asks (it put the whole old form back over theirs). Unchanged, Undo goes ahead
(async () => {
  // how the form is written: an options form clears what it isn't given (clears: false keeps it)
  const mk = (start, { lost = false, between = null, clears = true } = {}) => {
    const h = { cur: JSON.parse(JSON.stringify(start)), writes: 0 };
    const w = {
      flowRead: async () => ({ values: JSON.parse(JSON.stringify(h.cur)) }),
      flowWrite: async (id, body) => {
        const v = typeof body === 'function' ? body([]) : body;
        h.writes++;
        h.cur = clears ? JSON.parse(JSON.stringify(v)) : Object.assign({}, h.cur, JSON.parse(JSON.stringify(v)));
        if (h.writes === 1 && between) between(h);
        if (h.writes === 1 && lost) throw Object.assign(new Error('time out'), { code: 'timeout' });
        return { result: 'ok' };
      },
    };
    return { h, r: new Recorder(w, {}) };
  };
  for (const lost of [false, true]) {
    const how = lost ? ' (no answer came)' : ' (the answer came)';
    // another editor's value in the field written, before the read
    {
      const { h, r } = mk({ a: 1 }, { lost, between: (x) => { x.cur = { a: 3 }; } });
      try { await r.flowWrite('e', { a: 2 }); } catch (e) { /* not known */ }
      const ok = await r.unchanged('undo');
      if (ok) await r.undo();
      check('0.37.1 a fifth review (14): another editor\'s value written before the read: Undo asks, and theirs stays' + how, ok === false && h.cur.a === 3, { ok, cur: h.cur, after: r.steps[0] && r.steps[0].after });
    }
    // a field left out of the write (an empty unit) that another editor set before the read
    {
      const { h, r } = mk({ state: '{{ 1 }}', unit_of_measurement: 'W' }, { lost, between: (x) => { x.cur = Object.assign({}, x.cur, { unit_of_measurement: 'kW' }); } });
      try { await r.flowWrite('e', () => ({ state: '{{ 2 }}' })); } catch (e) { /* not known */ }
      const ok = await r.unchanged('undo');
      if (ok) await r.undo();
      check('0.37.1 a fifth review (14): a field left out that another editor set before the read: Undo asks, and their kW stays' + how, ok === false && h.cur.unit_of_measurement === 'kW', { ok, cur: h.cur });
    }
    // the controls: nothing between, the field cleared by leaving it out, or kept by a form that keeps it
    for (const clears of [true, false]) {
      const { h, r } = mk({ state: '{{ 1 }}', unit_of_measurement: 'W' }, { lost, clears });
      let said = 'none';
      try { await r.flowWrite('e', () => ({ state: '{{ 2 }}' })); } catch (e) { said = e.code; }
      const ok = await r.unchanged('undo');
      if (ok) await r.undo();
      check('0.37.1 a fifth review (14): ... nothing between' + (clears ? ', the field left out cleared' : ', the field left out kept') + ': done, and Undo puts the old settings back' + how, said === 'none' && ok === true && h.cur.state === '{{ 1 }}' && h.cur.unit_of_measurement === 'W', { said, ok, cur: h.cur });
    }
  }
  // a folded section, looked into the same way
  const fits = flowFits;
  check('0.37.1 a fifth review (14): a folded section: a field left out of it cleared is this write\'s; one someone set is not',
    fits({ s: 'b', adv: { x: 1 } }, { s: 'b', adv: { x: 1 } }, { s: 'a', adv: { x: 0, y: 2 } }) && fits({ s: 'b', adv: { x: 1, y: 2 } }, { s: 'b', adv: { x: 1 } }, { s: 'a', adv: { x: 0, y: 2 } }) && !fits({ s: 'b', adv: { x: 1, y: 5 } }, { s: 'b', adv: { x: 1 } }, { s: 'a', adv: { x: 0, y: 2 } }) && fits({ s: 'b', u: '' }, { s: 'b', u: '' }, { s: 'a', u: 'W' }) && fits({ s: 'b' }, { s: 'b', u: '' }, { s: 'a', u: 'W' }));
})();

// 0.22.2 edge cases
(async () => {
  {
    const h = home(), r = h.rec();
    h.ents['light.a'].categories = { automation: 'c1' };
    await r.registry('entity', 'update', { entity_id: 'light.a', categories: { script: 'c3' } });
    const ok = await r.unchanged('undo');
    await r.undo();
    check('categories: a scope added is compared and taken back alone (Home Assistant keeps the others)', ok && JSON.stringify(h.ents['light.a'].categories) === JSON.stringify({ automation: 'c1' }), { ok, cats: h.ents['light.a'].categories });
  }
  {
    const h = home(), r = h.rec();
    h.states['automation.z'] = { state: 'unavailable' };
    await r.service('automation', 'turn_off', {}, { entity_id: ['automation.x', 'automation.z'] });
    const ok = await r.unchanged('undo');
    await r.undo();
    // (0.37.3) nor one that didn't switch: it was neither on nor off, so it was never asked to be (Pause said it partly)
    const sw = r.switches[0] || { not: ['?'] };
    check('automations turned off: one unavailable isn\'t a change somewhere else, and only the others go back', ok && h.states['automation.x'].state === 'on' && !h.calls.some((c) => c[1] === 'turn_on' && c[2].includes('automation.z')) && sw.not.length === 0, { ok, calls: h.calls, sw });
  }
  {
    const h = home(), r = h.rec();
    h.flowFails = true;
    let refused = null;
    try { await r.flowWrite('e1', { state: '{{ 2 }}' }); } catch (e) { refused = e.message; }
    check('a setup-flow helper whose settings can\'t be read is refused before anything is written', /couldn't be read/.test(refused || '') && !h.calls.some((c) => c[0] === 'flowWrite'), { refused, calls: h.calls });
  }
})();

// 0.23.1 (A02): a config that couldn't be read before a save isn't taken as new (its Undo would delete it)
(async () => {
  {
    const h = home(), r = h.rec();
    const had = Object.keys(h.cfg)[0];
    const [dom, id] = had.split('/');
    h.readFails = true;
    let e = null;
    try { await r.saveConfig(dom, id, { alias: 'changed' }); } catch (x) { e = x; }
    check('saveConfig: a read that fails (not a 404) refuses the save, and nothing is written', e && e.code === 'unreadable' && !h.calls.some((c) => c[0] === 'save'), { e: e && e.code, calls: h.calls });
  }
  {
    const h = home(), r = h.rec();
    await r.saveConfig('automation', 'brand_new', { alias: 'New one' });
    await r.undo();
    check('saveConfig: one Home Assistant says isn\'t there (404) is new, and Undo deletes it', h.calls.some((c) => c[0] === 'delete' && c[2] === 'brand_new'), h.calls);
  }
  {
    // (0.36.0) a merge: the label moved off an entity onto another, then deleted; Undo makes it again under a new id
    // and puts that id back where the old one was, Redo deletes it under the id it has then
    const h = home();
    h.labels.push({ label_id: 'garage_2', name: 'garage', icon: 'mdi:garage', color: 'red' });
    h.ents['light.a'].labels = ['garage_2', 'b'];
    const r = h.rec();
    await r.relabel('entity', 'light.a', ['garage'], ['garage_2']);
    await r.registry('label', 'delete', { label_id: 'garage_2' });
    check('merge: moved, and the old label deleted', !h.labels.some((l) => l.label_id === 'garage_2') && h.ents['light.a'].labels.join() === 'b,garage', h);
    check('... unchanged since, ready to undo', await r.unchanged('undo'), null);
    await r.undo();
    const again = h.labels.find((l) => l.name === 'garage');
    check('undo: the label made again with its name, icon and color, and the entity given it back under its new id',
      !!again && again.label_id !== 'garage_2' && again.icon === 'mdi:garage' && again.color === 'red' && h.ents['light.a'].labels.slice().sort().join() === [again.label_id, 'b'].sort().join(), { labels: h.labels, ent: h.ents['light.a'] });
    check('... then unchanged since, ready to redo (read through the new id)', await r.unchanged('redo'), null);
    await r.redo();
    check('redo: moved again, and the label deleted under the id it has now', !h.labels.some((l) => l.label_id === again.label_id) && h.ents['light.a'].labels.join() === 'b,garage', h);
  }
  {
    // (0.36.1, B15) deleting a label that isn't there: refused, and no delete sent
    const h = home(), before = h.calls.length;
    let threw = null;
    try { await h.rec().registry('label', 'delete', { label_id: 'nope' }); } catch (e) { threw = e; }
    check('deleting a label that isn\'t there is refused before anything is written', !!threw && !h.calls.slice(before).some((c) => c[1] === 'label' && c[2] === 'delete'), { threw, calls: h.calls.slice(before) });
  }
  {
    // (0.36.1, B03) a label moved as a change, read fresh each time: a label given meanwhile elsewhere is kept, on the
    // write and on undo and redo
    const h = home();
    h.ents['light.a'].labels = ['old', 'keep'];
    const r = h.rec();
    h.ents['light.a'].labels.push('extra');
    await r.relabel('entity', 'light.a', ['new'], ['old']);
    check('B03 the move keeps a label given elsewhere since', h.ents['light.a'].labels.join() === 'keep,extra,new', h.ents['light.a'].labels);
    h.ents['light.a'].labels.push('later');
    check('... a label given since the move isn\'t a change to the move\'s labels', await r.unchanged('undo'), null);
    await r.undo();
    check('... undo takes back only the move, keeping both', h.ents['light.a'].labels.join() === 'keep,extra,later,old', h.ents['light.a'].labels);
    await r.redo();
    check('... and redo', h.ents['light.a'].labels.join() === 'keep,extra,later,new', h.ents['light.a'].labels);
    check('... nothing to move: nothing written, nothing recorded', (await h.rec().relabel('entity', 'light.a', ['new'], ['old'])) === null, null);
  }
  {
    // (0.36.1, B04) a label is deleted only while nothing has it and it's as it was: the first time and on redo
    const h = home();
    h.labels.push({ label_id: 'spare', name: 'Spare', icon: null });
    h.ents['light.a'].labels = ['spare'];
    let threw = null;
    try { await h.rec().registry('label', 'delete', { label_id: 'spare' }); } catch (e) { threw = e; }
    check('B04 a label something has is never deleted', !!threw && threw.code === 'label_in_use' && h.labels.some((l) => l.label_id === 'spare'), threw);
    h.ents['light.a'].labels = [];
    const r = h.rec();
    await r.registry('label', 'delete', { label_id: 'spare' });
    await r.undo();
    const made = h.labels.find((l) => l.name === 'Spare');
    h.ents['light.a'].labels = [made.label_id];
    threw = null;
    try { await r.redo(); } catch (e) { threw = e; }
    check('... a label made again by undo and given to something since: redo refused, the label and its holder kept',
      !!threw && threw.code === 'label_in_use' && h.labels.some((l) => l.label_id === made.label_id) && h.ents['light.a'].labels.join() === made.label_id, { threw, labels: h.labels });
    h.ents['light.a'].labels = [];
    made.description = 'changed elsewhere';
    check('... one changed since (its description) isn\'t unchanged to redo', !(await r.unchanged('redo')), null);
    threw = null;
    try { await r.redo(); } catch (e) { threw = e; }
    check('... and isn\'t deleted', !!threw && threw.code === 'changed_elsewhere' && h.labels.some((l) => l.label_id === made.label_id), threw);
    const r2 = h.rec();
    const lab = await r2.registry('label', 'create', { name: 'Brand new' });
    h.ents['light.a'].labels = [lab.label_id];
    threw = null;
    try { await r2.undo(); } catch (e) { threw = e; }
    check('... a label made here and given to something elsewhere: undo refused, kept', !!threw && h.labels.some((l) => l.label_id === lab.label_id), threw);
  }
})();
