// One way to change things (0.36.11, lib/change.js, and the Recorder's `on`): a write is made only over what its tool
// read. Run: node --test tests/change.test.js
//   1  the Recorder refuses a config or a helper update built on something that has changed since (stale), and a new
//      config whose id is taken (taken); with nothing changed it writes and Undo puts back what was there
//   2  applyChanges: any place moved → nothing written at all; a write that fails stops the rest, and what was written
//      is in done; a new one over an id in use is refused
const { Recorder, applyChanges, changeMoved } = require('./lib/board-lib');
const { check } = require('./lib/check');
const clone = (x) => JSON.parse(JSON.stringify(x));

function home() {
  const h = { cfg: { 'automation/1': { id: '1', alias: 'One', actions: [] }, 'automation/2': { id: '2', alias: 'Two' }, 'script/close': { alias: 'Close', sequence: [{ action: 'cover.close_cover' }] } }, helpers: { timer: [{ id: 't', name: 'T', duration: '00:05:00' }] }, calls: [], fail: null };
  const w = {
    saveConfig: async (dom, id, cfg) => { h.calls.push(`save ${dom}/${id}`); if (h.fail && h.fail(dom, id)) throw { code: 'invalid_format', message: 'Message malformed' }; h.cfg[dom + '/' + id] = clone(cfg); if (h.lost && h.lost(dom, id)) throw { code: 'timeout', message: 'no answer' }; },
    deleteConfig: async (dom, id) => { h.calls.push(`delete ${dom}/${id}`); delete h.cfg[dom + '/' + id]; },
    flowRead: async (id) => { h.calls.push(`flowRead ${id}`); h.reading = (h.reading || 0) + 1; h.most = Math.max(h.most || 0, h.reading); await null; h.reading--; return h.entries && h.entries[id] ? { values: clone(h.entries[id]) } : null; },
    flowWrite: async (id, body) => { h.calls.push(`flowWrite ${id}`); h.entries[id] = clone(body); return {}; },
    helper: async (dom, op, data) => { h.calls.push(`helper ${op}`); Object.assign(h.helpers[dom].find((x) => x.id === data[dom + '_id']), Object.fromEntries(Object.entries(data).filter(([k]) => k !== dom + '_id'))); return {}; },
  };
  const link = {
    api: async (m, path) => { const k = path.replace(/^config\/(\w+)\/config\//, '$1/'); if (h.readFail && h.readFail(k)) throw { code: 'timeout', message: 'no answer' }; if (h.afterRead) { const f = h.afterRead; h.afterRead = null; const r = h.cfg[k] ? clone(h.cfg[k]) : null; f(); if (!r) throw { status_code: 404 }; return r; } if (!h.cfg[k]) throw { error: 'Response error: 404', status_code: 404 }; return clone(h.cfg[k]); },
    ask: async (msg) => { const d = /^(\w+)\/list$/.exec(msg.type); return d ? clone(h.helpers[d[1]] || []) : null; },
  };
  h.rec = () => new Recorder(w, link, {});
  return h;
}
const code = async (p) => { try { await p; return null; } catch (e) { return e.code || String(e.message); } };

(async () => {
  {
    const h = home(), read = clone(h.cfg['automation/1']);
    h.cfg['automation/1'].description = 'edited elsewhere';
    const c = await code(h.rec().saveConfig('automation', '1', Object.assign({}, read, { alias: 'Mine' }), { on: read }));
    check('1 a config built on what has changed since is refused (stale), and nothing is written', c === 'stale' && h.cfg['automation/1'].description === 'edited elsewhere' && h.cfg['automation/1'].alias === 'One' && h.calls.length === 0, { c, calls: h.calls });
  }
  {
    const h = home(), read = clone(h.cfg['automation/1']), rec = h.rec();
    await rec.saveConfig('automation', '1', Object.assign({}, read, { alias: 'Mine' }), { on: clone(JSON.parse(JSON.stringify({ actions: [], alias: 'One', id: '1' }))) });
    const saved = h.cfg['automation/1'].alias;
    await rec.undo();
    check('1 built on what is still there (its keys in any order), it is written, and Undo puts back what was there', saved === 'Mine' && h.cfg['automation/1'].alias === 'One', h.cfg['automation/1']);
  }
  {
    const h = home();
    const c = await code(h.rec().saveConfig('script', 'close', { alias: 'Close garage', sequence: [{ action: 'notify.notify' }] }, { on: null }));
    const rec = h.rec();
    await rec.saveConfig('script', 'close_2', { alias: 'New' }, { on: null });
    check('1 a new config whose id is in use is refused (taken): the one there is as it was; a free id is written', c === 'taken' && h.cfg['script/close'].sequence[0].action === 'cover.close_cover' && h.cfg['script/close_2'].alias === 'New', { c, cfg: h.cfg['script/close'] });
    const gone = await code(h.rec().saveConfig('automation', '9', { alias: 'x' }, { on: { alias: 'was' } }));
    check('1 built on one that is gone now: stale', gone === 'stale' && !h.cfg['automation/9'], gone);
  }
  {
    const h = home(), was = clone(h.helpers.timer[0]);
    h.helpers.timer[0].duration = '00:20:00';
    const c = await code(h.rec().helper('timer', 'update', { timer_id: 't', name: 'T', duration: '00:10:00' }, { on: was }));
    const rec = h.rec();
    await rec.helper('timer', 'update', { timer_id: 't', name: 'T', duration: '00:10:00' }, { on: clone(h.helpers.timer[0]) });
    check('1 a helper\'s settings: stale refused, current written', c === 'stale' && h.helpers.timer[0].duration === '00:10:00' && h.calls.length === 1, { c, t: h.helpers.timer[0], calls: h.calls });
  }
  {
    check('2 changeMoved: the same in another key order is not moved; a new one moves when anything is there', !changeMoved({ on: { a: 1, b: [1, { c: 2, d: 3 }] } }, { b: [1, { d: 3, c: 2 }], a: 1 }) && changeMoved({ on: { a: 1 } }, { a: 2 }) && changeMoved({ on: { a: 1 } }, null) && changeMoved({ on: null }, { a: 1 }) && !changeMoved({ on: null }, null));
  }
  {
    const h = home(), a = clone(h.cfg['automation/1']), b = clone(h.cfg['automation/2']);
    h.cfg['automation/2'].alias = 'Two, edited elsewhere';
    const r = await applyChanges(h.rec(), [{ dom: 'automation', id: '1', on: a, to: Object.assign({}, a, { alias: 'A' }) }, { dom: 'automation', id: '2', on: b, to: Object.assign({}, b, { alias: 'B' }) }]);
    check('2 one place moved: nothing at all is written, and the one that moved is named', r.done.length === 0 && r.stale.length === 1 && r.stale[0].id === '2' && h.calls.length === 0 && h.cfg['automation/1'].alias === 'One', { r, calls: h.calls });
  }
  {
    const h = home(), a = clone(h.cfg['automation/1']), b = clone(h.cfg['automation/2']), t = clone(h.helpers.timer[0]), rec = h.rec();
    const r = await applyChanges(rec, [{ dom: 'automation', id: '1', on: a, to: Object.assign({}, a, { alias: 'A' }) }, { helper: 'timer', id: 't', on: t, to: { name: 'T', duration: '00:09:00' } }, { dom: 'automation', id: '2', on: b, to: Object.assign({}, b, { alias: 'B' }) }]);
    const all = r.done.length === 3 && !r.failed && h.cfg['automation/1'].alias === 'A' && h.cfg['automation/2'].alias === 'B' && h.helpers.timer[0].duration === '00:09:00';
    await rec.undo();
    check('2 nothing moved: every write made in order, and one Undo takes them all back', all && h.cfg['automation/1'].alias === 'One' && h.cfg['automation/2'].alias === 'Two' && h.helpers.timer[0].duration === '00:05:00', { r, cfg: h.cfg, t: h.helpers.timer });
  }
  {
    const h = home(), a = clone(h.cfg['automation/1']), b = clone(h.cfg['automation/2']), rec = h.rec();
    h.fail = (dom, id) => id === '2';
    const r = await applyChanges(rec, [{ dom: 'automation', id: '1', on: a, to: Object.assign({}, a, { alias: 'A' }) }, { dom: 'automation', id: '2', on: b, to: Object.assign({}, b, { alias: 'B' }) }, { dom: 'script', id: 'close', on: clone(h.cfg['script/close']), to: { alias: 'C' } }]);
    const part = r.done.length === 1 && r.done[0].id === '1' && r.failed && r.failed.id === '2' && r.error && h.cfg['script/close'].alias === 'Close';
    h.fail = null;
    await rec.undo();
    check('2 a write that fails stops the rest: what was written is in done, with the recorder able to take it back', part && h.cfg['automation/1'].alias === 'One', { r, cfg: h.cfg });
  }
  {
    const h = home();
    const r = await applyChanges(h.rec(), [{ dom: 'script', id: 'close', on: null, to: { alias: 'Close garage' } }]);
    check('2 a new one over an id in use: refused as taken, nothing written', r.taken.length === 1 && r.done.length === 0 && h.calls.length === 0 && h.cfg['script/close'].alias === 'Close', r);
  }
  {
    // changed between the first read and the write's own: the recorder's check still refuses it
    const h = home(), a = clone(h.cfg['automation/1']), rec = h.rec();
    let n = 0;
    const read = rec.read.bind(rec);
    rec.read = async (w) => { const x = await read(w); if (!n++) h.cfg['automation/1'].description = 'in the moment between'; return x; };
    const r = await applyChanges(rec, [{ dom: 'automation', id: '1', on: a, to: Object.assign({}, a, { alias: 'A' }) }]);
    check('2 changed in the moment between the look and the write: still refused, by the read the undo is made from', r.done.length === 0 && r.stale.length === 1 && h.cfg['automation/1'].alias === 'One' && h.calls.length === 0, { r, calls: h.calls });
  }
  // 3 (0.36.12) a setup-flow helper's settings, by its config entry: Replace's third kind of write
  {
    const h = home(); h.entries = { e1: { state: "{{ states('light.a') }}" }, e2: { entity_id: 'light.a' } };
    const read = clone(h.entries.e1), rec = h.rec();
    const r = await applyChanges(rec, [{ entry: 'e1', to: { state: "{{ states('light.b') }}" }, on: read, name: 'T' }, { dom: 'automation', id: '1', to: { id: '1', alias: 'One', actions: [1] }, on: clone(h.cfg['automation/1']), name: 'One' }]);
    const wrote = h.entries.e1.state;
    await rec.undo();
    check('3 a setup-flow helper\'s settings are written over what was read, with a config, and Undo puts both back', r.done.length === 2 && /light\.b/.test(wrote) && /light\.a/.test(h.entries.e1.state) && h.cfg['automation/1'].actions.length === 0, { r, e: h.entries });
  }
  {
    const h = home(); h.entries = { e1: { entity_id: 'light.a' } };
    const read = clone(h.entries.e1);
    h.entries.e1.entity_id = 'light.c';
    const r = await applyChanges(h.rec(), [{ dom: 'automation', id: '1', to: { id: '1', alias: 'Mine' }, on: clone(h.cfg['automation/1']), name: 'One' }, { entry: 'e1', to: { entity_id: 'light.b' }, on: read, name: 'G' }]);
    check('3 its settings changed since they were read: stale, and nothing at all is written, the config neither', r.stale.length === 1 && r.stale[0].name === 'G' && !r.done.length && h.entries.e1.entity_id === 'light.c' && h.cfg['automation/1'].alias === 'One' && !h.calls.some((c) => /^(save|flowWrite)/.test(c)), { r, calls: h.calls });
    const h2 = home(); h2.entries = {};
    const r2 = await applyChanges(h2.rec(), [{ entry: 'gone', to: { a: 1 }, on: { a: 0 }, name: 'Gone' }]);
    check('3 settings that can\'t be read are never what a tool built on: stale, nothing written', r2.stale.length === 1 && !h2.calls.some((c) => /^flowWrite/.test(c)), r2);
    const c = await code(h.rec().flowWrite('e1', { entity_id: 'light.b' }, { on: read }));
    check('3 the Recorder itself refuses settings built on what has changed (stale) before writing', c === 'stale' && h.entries.e1.entity_id === 'light.c', c);
  }
  {
    const h = home(); h.entries = {};
    const writes = Array.from({ length: 60 }, (_, i) => { h.entries['e' + i] = { v: i }; return { entry: 'e' + i, to: { v: -i }, on: { v: i }, name: 'E' + i }; });
    h.entries.e59.v = 'moved';
    const r = await applyChanges(h.rec(), writes);
    check('3 many places are read 16 at a time, every one of them, before anything is written', h.most === 16 && r.stale.length === 1 && r.stale[0].name === 'E59' && h.calls.filter((c) => /^flowRead/.test(c)).length === 60 && !r.done.length, { most: h.most, stale: r.stale.map((w) => w.name) });
  }
  // (0.37.1, N29) a write whose answer never came and that can't be read back: recorded (Undo can put back what was
  // there), named as unsure, and the rest not tried
  {
    const h = home(), a = clone(h.cfg['automation/1']), b = clone(h.cfg['automation/2']), c = clone(h.cfg['script/close']), rec = h.rec();
    let wrote = false;
    h.lost = (dom, id) => { if (id === '2') { wrote = true; return true; } return false; };
    h.readFail = (k) => wrote && k === 'automation/2';
    const r = await applyChanges(rec, [{ dom: 'automation', id: '1', on: a, to: Object.assign({}, a, { alias: 'A' }) }, { dom: 'automation', id: '2', on: b, to: Object.assign({}, b, { alias: 'B' }), name: 'Two' }, { dom: 'script', id: 'close', on: c, to: Object.assign({}, c, { alias: 'C' }), name: 'Close' }]);
    check('4 an answer that never came, and no read of it after: the one before is done, this one unsure, the rest named and not tried', r.done.length === 1 && r.unsure.length === 1 && r.unsure[0].name === 'Two' && r.failed === r.unsure[0] && r.rest.length === 1 && r.rest[0].name === 'Close' && !h.calls.includes('save script/close'), { r, calls: h.calls });
    check('4 ... and both writes are in the change set: one Undo puts back the one made and the one not known', rec.steps.length === 2);
    h.readFail = null; h.lost = null;
    await rec.undo();
    check('4 ... undone, both are as they were', h.cfg['automation/1'].alias === 'One' && h.cfg['automation/2'].alias === 'Two', h.cfg);
  }
})();
