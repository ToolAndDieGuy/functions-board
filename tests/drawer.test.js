// The side drawer (0.24.0, lib/drawer.js): one mode at a time with its leave hook, and Home Assistant's editor watched
// for Undo (moved here from the board's class): one step per editor session, the board's own saves told apart by what
// they wrote, a background snapshot never waited for.
const { Drawer, EditorWatch } = require('./lib/board-lib');
const { check } = require('./lib/check');

(async () => {
  // ---- Drawer: modes and their leave hooks
  {
    const log = [], shown = [];
    const d = new Drawer({ show: (on) => shown.push(on), onError: (e, m) => log.push('error:' + m) });
    d.mode('debug', { leave: (st, next) => log.push('leave debug → ' + (next ? next.mode : 'closed')) });
    d.mode('frame', { leave: (st) => log.push('leave frame ' + st.url) });
    d.mode('bad', { leave: () => { throw new Error('x'); } });
    const a = d.open('debug');
    check('Drawer: open gives the state, with its mode', a.mode === 'debug' && d.is('debug') && d.isOpen && shown[0] === true, a);
    const b = d.open('frame', { url: '/config/automation/edit/1' });
    check('... the one open gives way first: its leave hook hears what comes next', log[0] === 'leave debug → frame' && d.is('frame') && b.url === '/config/automation/edit/1', log);
    check('... an async renderer can tell its drawer was replaced', !d.current(a) && d.current(b), null);
    d.open('frame', { url: '/config/script/edit/x' });
    check('... a mode opened again over itself leaves first too (the frame finishes its editor watch)', log[1] === 'leave frame /config/automation/edit/1', log);
    d.open('problems');
    check('... any mode replacing the frame runs its leave hook (Problems over the editor left the watch on before 0.24.0)', log[2] === 'leave frame /config/script/edit/x', log);
    d.open('debug'); const was = d.close();
    check('... close leaves and hides', log[3] === 'leave debug → closed' && !d.isOpen && d.state === null && was.mode === 'debug' && shown[shown.length - 1] === false, { log, shown });
    check('... close with nothing open does nothing', d.close() === null && shown.filter((x) => x === false).length === 1, shown);
    d.open('bad'); d.open('runs');
    check('... a leave hook that throws is reported, and the switch still happens', log.includes('error:bad') && d.is('runs'), log);
    const s = d.open('tune', { key: 'automation.a', mode: 'not this' });
    check('... the mode given wins over one in the data', s.mode === 'tune' && s.key === 'automation.a', s);
  }

  // ---- EditorWatch: a pretend Home Assistant and undo history
  const mk = (stored) => {
    const h = { stored: Object.assign({}, stored), reads: 0, saves: [], steps: [], snaps: 0, allowed: true };
    const writes = [];  // the gateway's reports, played back into the watch
    let ew = null;
    const save = async (dom, id, cfg) => {
      const what = { kind: dom + '.save', dom, id, cfg };
      ew.saved('start', what);
      h.stored[dom + ':' + id] = cfg; h.saves.push({ cfg });
      ew.saved('ok', what);
    };
    ew = new EditorWatch({
      read: async (dom, id) => { h.reads++; const c = h.stored[dom + ':' + id]; return c === undefined ? null : JSON.parse(JSON.stringify(c)); },
      save,
      allowed: () => h.allowed,
      snapshot: () => { h.snaps++; },
      record: (r) => {
        const step = { r, on: 'undo', amends: 0 };
        h.steps.push(step);
        return { live: () => h.steps.includes(step) && step.on === 'undo', top: () => h.steps[h.steps.length - 1] === step, drop: () => { h.steps.splice(h.steps.indexOf(step), 1); }, amend: () => { step.amends++; } };
      },
    });
    // the editor saving (not the board): straight into the store, as Home Assistant's own editor does
    const edSave = (key, cfg) => { h.stored[key] = cfg; };
    return { h, ew, save, edSave, writes };
  };
  const A1 = { alias: 'A', triggers: [{ trigger: 'state', entity_id: 'x', for: '00:05:00' }], actions: [] };
  const A2 = Object.assign({}, A1, { triggers: [{ trigger: 'state', entity_id: 'x', for: '00:10:00' }] });
  const A3 = Object.assign({}, A1, { triggers: [{ trigger: 'state', entity_id: 'x', for: '00:15:00' }] });

  {
    const { h, ew, edSave } = mk({ 'automation:1': A1 });
    const w = ew.watch('automation', '1', { name: 'A', label: 'fn' });
    await w.ready;
    check('EditorWatch: keeps the stored config on opening, and starts a snapshot in the background', w.before && w.before.alias === 'A' && h.snaps === 1, w);
    await ew.heard('automation');
    check('... a reload with nothing changed records nothing', h.steps.length === 0, h.steps);
    edSave('automation:1', A2); await ew.heard('automation');
    check('... a save in the editor records one step, named for the item and the function', h.steps.length === 1 && h.steps[0].r.name === 'A' && h.steps[0].r.label === 'fn', h.steps.map((s) => s.r.name));
    edSave('automation:1', A3); await ew.heard('automation');
    check('... a second save in the same editor session grows that step instead of adding one', h.steps.length === 1 && h.steps[0].amends === 1, h.steps.length);
    await ew.heard('script');
    check('... a reload of another kind isn\'t looked at', h.reads === 4, h.reads);
    check('... the step checks the item is as it left it before undoing', await h.steps[0].r.check('undo'), null);
    await h.steps[0].r.undo();
    check('... its Undo puts back the config kept on opening, through the gateway', JSON.stringify(h.stored['automation:1']) === JSON.stringify(A1) && h.saves.length === 1, h.saves);
    h.steps[0].on = 'redo';
    await ew.heard('automation');
    check('... and hearing that Undo back is not a new edit', h.steps.length === 1, h.steps.length);
    check('... Redo is checked against what Undo left', await h.steps[0].r.check('redo'), null);
    await h.steps[0].r.redo();
    check('... Redo saves the latest config', JSON.stringify(h.stored['automation:1']) === JSON.stringify(A3), h.stored);
  }

  {
    const { h, ew, edSave, save } = mk({ 'automation:1': A1 });
    const w = ew.watch('automation', '1', { name: 'A', label: 'fn' }); await w.ready;
    await save('automation', '1', A2);  // the board's own save (a Tune panel, the arrow editor) while the editor is open
    await ew.heard('automation');
    check('EditorWatch: the board\'s own save isn\'t heard as an editor edit', h.steps.length === 0, h.steps.length);
    edSave('automation:1', A3); await ew.heard('automation');
    check('... the next editor edit starts from what the board saved, not from opening', h.steps.length === 1 && JSON.stringify(w.st.before) === JSON.stringify(A2), w.st);
    // the board wrote the automation with its id added (Home Assistant stores it so)
    const { h: h2, ew: ew2 } = mk({ 'automation:7': A1 });
    const w2 = ew2.watch('automation', '7', {}); await w2.ready;
    ew2.saved('start', { kind: 'automation.save', dom: 'automation', id: '7', cfg: A2 });
    h2.stored['automation:7'] = Object.assign({ id: '7' }, A2);
    ew2.saved('ok', { kind: 'automation.save', dom: 'automation', id: '7', cfg: A2 });
    await ew2.heard('automation');
    check('... read back with its id added, it\'s still the board\'s', h2.steps.length === 0, h2.steps.length);
    // a board save heard while it's still being written (the reload arrived first)
    const { h: h3, ew: ew3 } = mk({ 'automation:8': A1 });
    const w3 = ew3.watch('automation', '8', {}); await w3.ready;
    ew3.saved('start', { kind: 'automation.save', dom: 'automation', id: '8', cfg: A2 });
    h3.stored['automation:8'] = A2;
    await ew3.heard('automation');
    check('... and so is one heard before the gateway says it\'s done', h3.steps.length === 0, h3.steps.length);
    // no time window: once something else is stored, the board's finished save is let go (it can't swallow a later edit)
    const { ew: ew4, save: save4, edSave: ed4 } = mk({ 'automation:9': A1 });
    const w4 = ew4.watch('automation', '9', {}); await w4.ready;
    await save4('automation', '9', A2);
    ed4('automation:9', A3); await ew4.heard('automation');
    check('... the board\'s save is let go once something else is stored, with no time window', !(ew4._board.get('automation:9') || []).length && w4.step, [...ew4._board]);
  }

  {
    const { h, ew, edSave } = mk({ 'automation:1': A1 });
    const w = ew.watch('automation', '1', {}); await w.ready;
    edSave('automation:1', A2); await ew.heard('automation');
    edSave('automation:1', A1); await ew.heard('automation');
    check('EditorWatch: saved back to where it started, the step goes', h.steps.length === 0 && w.step === null, h.steps.length);
    h.allowed = false;
    edSave('automation:1', A3); await ew.heard('automation');
    check('... nothing is recorded when it isn\'t allowed (the integration off, a version tab), but what\'s stored is followed', h.steps.length === 0 && JSON.stringify(w.last) === JSON.stringify(A3), w.last);
  }

  {
    const { h, ew, edSave } = mk({});
    const w = ew.watch('script', 'yaml_one', {}); await w.ready;
    check('EditorWatch: one with no stored config (YAML) isn\'t watched, and no snapshot is started for it', !ew.get('script:yaml_one') && h.snaps === 0, null);
    check('... a new item (the editor\'s "new") isn\'t watched', ew.watch('automation', 'new', {}) === null, null);
    check('... nor a page that isn\'t an automation, script or scene', ew.watch('device', 'abc', {}) === null, null);
    const { h: h2, ew: ew2, edSave: ed2 } = mk({ 'scene:s': { name: 'S', entities: {} } });
    const ws = ew2.watch('scene', 's', {}); await ws.ready;
    ed2('scene:s', { name: 'S', entities: { 'light.a': 'on' } });
    await ew2.finish('scene:s');
    check('... finishing looks one last time, then forgets it', h2.steps.length === 1 && !ew2.get('scene:s'), h2.steps.length);
    const we = ew2.watch('scene', 's', { external: true }); await we.ready;
    ew2.finish('scene:s');
    check('... one opened in a new tab stays watched (the drawer closing doesn\'t end it)', ew2.get('scene:s') === we, null);
    ew2.saved('ok', { kind: 'scene.delete', dom: 'scene', id: 's' });
    check('... and a delete through the gateway ends it', !ew2.get('scene:s'), null);
    void edSave; void h;
  }

  {
    // the snapshot is started, never waited for: the watch is ready as soon as the config is read
    let resolve;
    const ew = new EditorWatch({ read: async () => A1, save: async () => {}, record: () => ({}), snapshot: () => new Promise((r) => { resolve = r; }) });
    const w = ew.watch('automation', '1', {});
    const raced = await Promise.race([w.ready.then(() => 'ready'), new Promise((r) => setTimeout(() => r('waited'), 200))]);
    check('EditorWatch: never waits for the snapshot (people open the editor just to read)', raced === 'ready', raced);
    if (resolve) resolve();
  }
  // 0.36.5 (D20) a read that fails doesn't stop the watch: the next look reads again and records the change
  {
    let cfg = A1, fail = false, reads = 0;
    const steps = [];
    const ew = new EditorWatch({ read: async () => { reads++; if (fail) throw Object.assign(new Error('lost'), { code: 'connection_lost' }); return cfg; }, save: async () => {}, record: (r) => { steps.push(r); return { live: () => true, top: () => true, drop() {}, amend() {} }; } });
    const w = ew.watch('automation', '1', {}); await w.ready;
    cfg = Object.assign({}, A1, { alias: 'Edited' }); fail = true;
    let e1 = null;
    await ew.heard('automation').catch((e) => { e1 = e; });
    fail = false;
    await ew.heard('automation').catch(() => {});
    check('D20 a look whose read failed is that look\'s failure; the next one reads again and records the edit', e1 && reads === 3 && steps.length === 1, { reads, steps: steps.length });
    const ew2 = new EditorWatch({ read: async () => { throw new Error('down'); }, save: async () => {}, record: () => ({}) });
    const w2 = ew2.watch('automation', '2', {}); await w2.ready;
    check('D20 ... what was stored when the editor opened couldn\'t be read: not watched (no step made up)', !ew2.get('automation:2'), null);
  }
})();
