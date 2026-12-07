// The board's own data, kept and shared (0.22.0, class BoardSync in lib/boardsync.js): reading it, writing only what
// changed (each layout with its revision), another board's newer layout winning, and taking in what another board
// saved without losing a change of this one still waiting. Run: node --test tests/boardsync.test.js
const { BoardSync } = require('./lib/board-lib');
const { check } = require('./lib/check');

// an integration held in hand
function pretend(o = {}) {
  const st = { data: o.data || { functions: ['garage'], layouts: { garage: { nodes: { a: { x: 1, y: 1 } } } } }, revs: o.revs || { garage: 3 }, checks: o.checks || {}, user: o.user || {}, calls: [], noIntegration: !!o.noIntegration, conflict: null, fail: false };
  const link = {
    ask: async (m) => {
      st.calls.push(m.type + (m.label ? ':' + m.label : ''));
      if (st.fail && /set/.test(m.type)) throw new Error('offline');
      switch (m.type) {
        case 'functions_board/get': if (st.noIntegration) throw new Error('unknown command'); return { data: JSON.parse(JSON.stringify(st.data)), revs: Object.assign({}, st.revs), mode: 'full' };
        case 'functions_board/checks': return m.label ? { checks: st.checks[m.label] || [] } : { checks: JSON.parse(JSON.stringify(st.checks)) };
        case 'frontend/get_user_data': return { value: st.user[m.key] || null };
        case 'frontend/set_user_data': st.user[m.key] = m.value; return null;
        case 'functions_board/set': st.data = m.data; return null;
        case 'functions_board/set_functions': st.data.functions = m.functions; return null;
        case 'functions_board/set_checks': st.checks[m.label] = m.checks; return null;
        case 'functions_board/set_layout': {
          if (st.gate) await st.gate;
          if (st.conflict === m.label) return { conflict: true, rev: 9, layout: { nodes: { theirs: { x: 5, y: 5 } } } };
          if ((st.revs[m.label] || 0) !== m.rev) return { conflict: true, rev: st.revs[m.label], layout: st.data.layouts[m.label] };
          st.revs[m.label] = (st.revs[m.label] || 0) + 1;
          if (m.layout) st.data.layouts[m.label] = m.layout; else delete st.data.layouts[m.label];
          return { rev: st.revs[m.label] };
        }
        default: return null;
      }
    },
  };
  return { st, sync: new BoardSync(link, { key: 'functions_board', client: () => 'me', wrote: () => { st.wrote = (st.wrote || 0) + 1; } }) };
}
const writes = (st) => st.calls.filter((c) => /set/.test(c));

(async () => {
  {
    const { st, sync } = pretend();
    const r = await sync.load();
    check('load: the integration keeps it (shared), its revisions, its own store for checks, the mode', sync.mode === 'shared' && sync.perLayout && sync.sepChecks && sync.revs.garage === 3 && r.fbMode === 'full' && r.data.functions[0] === 'garage', { mode: sync.mode, r });
    sync.markSaved(r.data);
    const d = r.data;
    check('write: nothing changed, nothing written', (await sync.write(d)).length === 0 && writes(st).length === 0, writes(st));
    d.layouts.garage.nodes.a.x = 2;
    d.layouts.porch = { nodes: {} };
    await sync.write(d);
    check('write: only the layouts that changed, each with its revision', writes(st).join() === 'functions_board/set_layout:garage,functions_board/set_layout:porch' && st.data.layouts.garage.nodes.a.x === 2 && sync.revs.garage === 4, writes(st));
    st.calls.length = 0;
    d.layouts.garage.nodes.a.x = 3;
    st.conflict = 'garage';
    const c = await sync.write(d);
    check('write: another board\'s newer layout wins, is taken in, and is handed back', c.length === 1 && c[0].label === 'garage' && d.layouts.garage.nodes.theirs && sync.revs.garage === 9, { c, d: d.layouts.garage });
    st.conflict = null; st.fail = true; st.calls.length = 0;
    d.functions.push('porch');
    let failed = null;
    try { await sync.write(d); } catch (e) { failed = e.message; }
    st.fail = false; st.calls.length = 0;
    await sync.write(d);
    check('write: after a failure everything is written again on the next save', failed === 'offline' && writes(st).length >= 3 && st.data.functions.includes('porch'), writes(st));
  }
  {
    const { st, sync } = pretend({ checks: { garage: [] } });
    const r = await sync.load(); sync.markSaved(r.data);
    const d = r.data;
    d.layouts.garage.nodes.mine = { x: 9, y: 9 };   // waiting to be written
    st.data.layouts.garage = { nodes: { other: { x: 1, y: 1 } } };
    st.data.layouts.porch = { nodes: {} }; st.revs.porch = 1;
    await sync.takeRemote(d);
    check('takeRemote: another board\'s layouts taken in; one this board changed and hasn\'t written keeps its change', !!d.layouts.porch && !!d.layouts.garage.nodes.mine && !d.layouts.garage.nodes.other, d.layouts);
  }
  {
    const { sync } = pretend({ checks: { garage: [{ id: 'c1', name: 'Check', at: 1, items: ['automation.a'], steps: [{ op: 'set', id: 'light.a', state: 'on' }], expect: [{ k: 'state', id: 'light.a', state: 'on' }] }] } });
    const r = await sync.load(); sync.markSaved(r.data);
    const d = r.data;
    d.checks.garage = [];
    const took = await sync.takeRemoteChecks(d, 'garage');
    check('takeRemoteChecks: a function\'s checks this board changed and hasn\'t written aren\'t replaced', took === false && d.checks.garage.length === 0, d.checks);
    sync.markSaved(d);
    const took2 = await sync.takeRemoteChecks(d, 'garage');
    check('... and as stored, another board\'s are taken in', took2 === true && d.checks.garage.length === 1, d.checks);
  }
  {
    const { st, sync } = pretend({ noIntegration: true, user: { functions_board: { functions: ['x'], layouts: {} } } });
    const r = await sync.load(); sync.markSaved(r.data);
    r.data.functions.push('y');
    await sync.write(r.data);
    check('without the integration: kept in this person\'s own data, all of it', sync.mode === 'user' && st.user.functions_board.functions.join() === 'x,y', st.user);
  }
  {
    const { st, sync } = pretend({ data: {}, revs: {}, user: { functions_board: { functions: ['old'], layouts: { old: { nodes: {} } } } } });
    const r = await sync.load();
    check('load: a board from before the integration kept its data is moved there, once', r.migrated && st.data.functions.join() === 'old' && sync.revs.old === 1, { r, data: st.data });
  }
})();

// 0.22.2: a layout being written when another board's save is taken in: the copy read meanwhile is older than this
// write, and isn't taken over it; and the board is told when its shared data is written (not its own view)
(async () => {
  const { st, sync } = pretend();
  const d = await sync.load();
  const data = d.data || d;
  let go;
  st.gate = new Promise((r) => { go = r; });
  data.layouts.garage = { nodes: { a: { x: 50, y: 50 } } };
  const w = sync.write(data);
  await new Promise((r) => setTimeout(r, 5));
  await sync.takeRemote(data);
  check('takeRemote: a layout being written keeps this board\'s copy', JSON.stringify(data.layouts.garage.nodes.a) === JSON.stringify({ x: 50, y: 50 }), data.layouts.garage);
  go(); await w;
  check('... and the board is told its shared data was written', st.wrote === 1, st.wrote);
  data.ui = Object.assign({}, data.ui || {}, { current: 'garage', list: false });
  await sync.write(data);
  check('... but not for its own view', st.wrote === 1, st.wrote);
})();
