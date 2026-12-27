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
      if (st.failOn && st.failOn(m)) throw Object.assign(new Error('connection lost'), { code: 3 });
      switch (m.type) {
        case 'functions_board/get': if (st.noIntegration) throw Object.assign(new Error('unknown command'), { code: 'unknown_command' }); return Object.assign({ data: JSON.parse(JSON.stringify(st.data)), revs: Object.assign({}, st.revs), set_up: st.off !== true, fn_rev: st.fnRev || 0 }, st.parking ? { parking: Object.assign({}, st.parking) } : {}, st.changed ? { changed: Object.assign({}, st.changed) } : {});
        case 'functions_board/checks': return m.label ? { checks: st.checks[m.label] || [], rev: (st.checkRevs || {})[m.label] || 0 } : { checks: JSON.parse(JSON.stringify(st.checks)), revs: Object.assign({}, st.checkRevs || {}) };
        case 'frontend/get_user_data': return { value: st.user[m.key] || null };
        case 'frontend/set_user_data': st.user[m.key] = m.value; return null;
        case 'functions_board/set': {
          if (st.refuseSet) throw Object.assign(new Error('too_large'), { code: 'too_large' });
          if (st.setFirst) { st.data = st.setFirst; st.setFirst = null; }
          if (m.if_empty && Array.isArray(st.data.functions)) return { taken: true };
          st.data = m.data;
          st.revs = Object.fromEntries(Object.keys(m.data.layouts || {}).map((l) => [l, (st.revs[l] || 0) + 1]));
          return null;
        }
        case 'functions_board/set_functions': {
          if (st.fnGate) await st.fnGate;
          st.sent = m; st.fnRev = st.fnRev || 0;
          if (m.rev != null && m.rev !== st.fnRev) return { conflict: true, rev: st.fnRev, functions: st.data.functions.slice() };
          st.data.functions = m.functions; st.fnRev++;
          return { rev: st.fnRev };
        }
        case 'functions_board/set_checks': {
          st.sentChecks = m; st.checkRevs = st.checkRevs || {};
          const cur = st.checkRevs[m.label] || 0;
          if (m.rev != null && m.rev !== cur) return { conflict: true, rev: cur, checks: JSON.parse(JSON.stringify(st.checks[m.label] || [])) };
          st.checks[m.label] = m.checks; st.checkRevs[m.label] = cur + 1;
          return { rev: cur + 1 };
        }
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
    check('load: the integration keeps it (shared), its revisions, its own store for checks, and that it is set up', sync.mode === 'shared' && sync.perLayout && sync.sepChecks && sync.revs.garage === 3 && r.setUp === true && r.data.functions[0] === 'garage', { mode: sync.mode, r });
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
    // (0.36.7, C02) what failed, and only that: the rest stays known as stored
    check('write: after a failure what failed is written again on the next save, and only that', failed === 'offline' && writes(st).join() === 'functions_board/set_functions' && st.data.functions.includes('porch'), writes(st));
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
  // (0.38.0) the parking labels the integration made come with the board's data, and follow it
  {
    const { st, sync } = pretend({});
    const none = Object.keys(sync.parking).length;
    st.parking = { garage_parked: 'garage' };
    const r = await sync.load(); sync.markSaved(r.data);
    const first = Object.assign({}, sync.parking);
    st.parking = { garage_parked: 'garage', porch_parked: 'porch' };
    await sync.takeRemote(r.data);
    check('0.38.0 the parking labels (whose each is) come with the board\'s data and are kept up when it is read again', none === 0 && JSON.stringify(first) === '{"garage_parked":"garage"}' && sync.parking.porch_parked === 'porch', { first, now: sync.parking });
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
    // (0.38.0rc25) a question that failed says nothing of what is kept: not "no integration", nor "no view of their own"
    for (const [what, type] of [['the board\'s data', 'functions_board/get'], ['the person\'s data', 'frontend/get_user_data']]) {
      const p = pretend(); p.st.failOn = (m) => m.type === type;
      const got = await p.sync.load().then(() => 'loaded', (e) => e.message);
      check(`load: ${what} not read (the connection lost) is a start that failed, not a board with nothing kept`, got === 'connection lost' && !writes(p.st).length, got);
    }
  }
  {
    // 0.38.0: the order for Home is kept under a key of its own, each change made on what is stored now
    const { st, sync } = pretend();
    const r = await sync.load(); sync.markSaved(r.data);
    check('0.38.0 nothing chosen yet: A to Z, and nothing written', sync.home.sort === 'name' && !sync.home.orders.length && !writes(st).length, sync.home);
    // another device saves an order, while this page stays open
    const theirs = { id: 'othem', name: 'Custom', order: ['garage'] };
    st.user.functions_board_home = { sort: 'othem', orders: [theirs] };
    r.data.ui.zoom = 2; await sync.write(r.data);
    check('0.38.0 this page\'s own view written since leaves an order made on another device alone', st.user.functions_board_home.orders.length === 1 && st.user.functions_board_ui.ui.zoom === 2, st.user);
    await sync.homeChange((v) => Object.assign({}, v, { sort: 'size' }));
    check('0.38.0 ... and so does a choice made here: it is made on what is stored now', st.user.functions_board_home.sort === 'size' && st.user.functions_board_home.orders.length === 1 && sync.home.sort === 'size' && sync.home.orders.length === 1, st.user.functions_board_home);
    await Promise.all(['oa', 'ob'].map((id) => sync.homeChange((v) => ({ sort: id, orders: v.orders.concat({ id, name: id, order: [] }) }))));
    check('0.38.0 two changes at once: both are kept', st.user.functions_board_home.orders.map((o) => o.id).join() === 'othem,oa,ob' && sync.home.sort === 'ob', st.user.functions_board_home);
    const n = writes(st).length;
    check('0.38.0 a change that isn\'t to be made writes nothing', (await sync.homeChange(() => null)) === null && writes(st).length === n);
    st.fail = true;
    const bad = await sync.homeChange((v) => Object.assign({}, v, { sort: 'ran' })).then(() => 'kept', (e) => e.message);
    st.fail = false;
    const after = await sync.homeChange((v) => Object.assign({}, v, { sort: 'area' })).then((v) => v, () => ({}));
    check('0.38.0 one that couldn\'t be written says so, and the next still goes', bad === 'offline' && after.sort === 'area' && st.user.functions_board_home.sort === 'area', [bad, after]);
    // (0.39.0b8, the weekly jitter run) Home opened asks again; a choice made before that answer comes stays on the page
    const seen = [], read = sync.homeRead().then((v) => seen.push(v.sort)), chose = sync.homeChange((v) => Object.assign({}, v, { sort: 'prob' }), { now: true });
    seen.push(sync.home.sort); await read; seen.push(sync.home.sort); await chose; seen.push(sync.home.sort);
    check('0.39.0b8 a choice shows at once, and an answer to an earlier question doesn\'t put the old order back', seen.join() === 'prob,prob,prob,prob' && st.user.functions_board_home.sort === 'prob' && (await sync.homeRead()).sort === 'prob', seen);
    st.changed = { garage: 5 };
    await sync.takeRemote(r.data);
    check('0.38.0 when each function changed comes with the board\'s data; an integration that doesn\'t say is null', JSON.stringify(sync.changed) === '{"garage":5}' && pretend().sync.changed === null, sync.changed);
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
  // 0.36.5 (B06) two boards add a function each: this one writes with the revision it read, is told another board saved
  // since, puts its own change on what's stored and writes again
  {
    const { st, sync } = pretend();
    const loaded = await sync.load(), d = loaded.data;
    sync.markSaved(d);
    st.data.functions = ['garage', 'porch']; st.fnRev = 1;  // another board added porch meanwhile
    d.functions = ['garage', 'shed'];
    const out = await sync.write(d);
    check('B06 the functions list is written with the revision this board read; told of another board\'s save, it writes again with both', st.sent.rev === 1 && JSON.stringify(st.data.functions) === '["garage","porch","shed"]', st.sent);
    check('B06 ... and this board takes the list stored (and says it changed)', JSON.stringify(d.functions) === '["garage","porch","shed"]' && out.some((c) => c.kind === 'functions'), { d: d.functions, out });
    const chk = (id, name) => ({ id, name: name || 'C ' + id, at: 1, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: [{ k: 'ran', id: 'automation.x' }] });
    d.checks = { garage: [chk('k1')] };
    await sync.write(d);
    st.checks.garage = [chk('k1'), chk('k2')]; st.checkRevs.garage++;  // another board added k2
    d.checks.garage = [chk('k1'), chk('k3')];
    const out2 = await sync.write(d);
    check('B06 a function\'s checks: another board\'s new check is kept and taken in, with this one\'s',
      st.checks.garage.map((c) => c.id).join() === 'k1,k2,k3' && d.checks.garage.map((c) => c.id).join() === 'k1,k2,k3' && out2.some((c) => c.kind === 'checks' && c.label === 'garage'), { stored: st.checks.garage.map((c) => c.id), d: d.checks.garage.map((c) => c.id) });
    st.checks.garage = [chk('k1', 'Theirs'), chk('k2'), chk('k3')]; st.checkRevs.garage++;  // both edit k1
    d.checks.garage = [chk('k1', 'Mine'), chk('k2'), chk('k3')];
    const out3 = await sync.write(d);
    check('B06 ... one both edited keeps the other board\'s, and is named', st.checks.garage[0].name === 'Theirs' && (out3.find((c) => c.kind === 'checks') || {}).ids.join() === 'k1', { stored: st.checks.garage[0].name, out3 });
    const n = st.calls.length;
    await sync.write(d);
    check('B06 ... and what it took in isn\'t written again', st.calls.length === n, st.calls.slice(n));
  }
  // 0.37.1 (N05) an edit against a delete, each way round. Edited here and deleted there: the edit wins, the check
  // is back, and it is named so the person who edited is told. Deleted here and edited there: theirs stays (as before).
  {
    const { mergeChecks } = require('./lib/board-lib');
    const c = (id, name) => ({ id, name });
    const a = mergeChecks([c('x', 'A'), c('y', 'Y')], [c('x', 'B'), c('y', 'Y')], [c('y', 'Y')]);
    check('N05 changed here, deleted on another board: the change is kept (the check is back), and named', a.list.map((k) => k.id + ':' + k.name).sort().join() === 'x:B,y:Y' && a.back.join() === 'x' && a.ids.length === 0, a);
    const b = mergeChecks([c('x', 'A')], [], [c('x', 'B')]);
    check('N05 deleted here, changed on another board: theirs stays, and is named as theirs', b.list.length === 1 && b.list[0].name === 'B' && b.ids.join() === 'x' && b.back.length === 0, b);
    const dd = mergeChecks([c('x', 'A')], [], []);
    check('N05 deleted on both: gone, nothing to say', dd.list.length === 0 && dd.ids.length === 0 && dd.back.length === 0, dd);
    const un = mergeChecks([c('x', 'A')], [c('x', 'A')], []);
    check('N05 not changed here, deleted there: it stays deleted', un.list.length === 0 && un.back.length === 0, un);
    // through the sync: the conflict carries it, also when what is stored in the end is this board's own list
    const { st, sync } = pretend();
    const loaded = await sync.load(), d = loaded.data;
    sync.markSaved(d);
    const chk = (id, name) => ({ id, name: name || 'C ' + id, at: 1, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: [{ k: 'ran', id: 'automation.x' }] });
    d.checks = { garage: [chk('k1'), chk('k2')] };
    await sync.write(d);
    st.checks.garage = [chk('k2')]; st.checkRevs.garage++;  // another board deleted k1
    d.checks.garage = [chk('k1', 'Edited here'), chk('k2')];
    const out = await sync.write(d);
    const told = out.find((x) => x.kind === 'checks');
    check('N05 through the sync: the edit is stored, and the board is told which check came back', st.checks.garage.some((k) => k.id === 'k1' && k.name === 'Edited here') && !!told && told.back.join() === 'k1' && told.ids.length === 0, { stored: st.checks.garage.map((k) => k.id + ':' + k.name), out });
    // ... also when what ends up stored is exactly this board's own list (nothing to take in, only the word)
    st.checks.garage = [chk('k2')]; st.checkRevs.garage++;  // deleted there again
    d.checks.garage = [chk('k2'), chk('k1', 'Edited again')];
    const out2 = await sync.write(d), told2 = out2.find((x) => x.kind === 'checks');
    check('N05 ... also when what is stored in the end is this board\'s own list', st.checks.garage.map((k) => k.id).join() === 'k2,k1' && !!told2 && told2.back.join() === 'k1', { stored: st.checks.garage.map((k) => k.id), out2 });
  }

  // ---- 0.36.7 (C02, C03): a save that fails, and a conflict whose merged write fails
  {
    {
      // the person's own view (shared mode) and a board keeping its data in the person's own store: written again too
      const { st, sync } = pretend();
      const d = (await sync.load()).data; sync.markSaved(d);
      d.ui = { current: 'garage' };
      st.fail = true; try { await sync.write(d); } catch (e) { /* told */ } st.fail = false; st.calls.length = 0;
      await sync.write(d);
      const u = pretend({ noIntegration: true });
      await u.sync.load();
      const du = { functions: [], layouts: {}, checks: {}, ui: {} }; u.sync.markSaved(du);
      du.functions = ['porch'];
      u.st.fail = true; try { await u.sync.write(du); } catch (e) { /* told */ } u.st.fail = false; u.st.calls.length = 0;
      await u.sync.write(du);
      check('0.36.7 (C02) a failed write of the person\'s own view, or of a board keeping its data in the person\'s own store, is written again next time',
        writes(st).join() === 'frontend/set_user_data' && writes(u.st).join() === 'frontend/set_user_data', [writes(st), writes(u.st)]);
    }
    const home = () => ({ functions: ['f1', 'f2', 'f3'], layouts: { f1: { nodes: { a: { x: 1, y: 1 } } }, f2: { nodes: {} }, f3: { nodes: {} } } });
    const chk = (id) => ({ id, name: 'C ' + id, at: 1, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: [{ k: 'ran', id: 'automation.x' }] });
    {
      const { st, sync } = pretend({ data: home(), revs: { f1: 1, f2: 1, f3: 1 } });
      const d = (await sync.load()).data; sync.markSaved(d);
      d.layouts.f1.nodes.a.x = 2;
      st.fail = true; try { await sync.write(d); } catch (e) { /* told */ } st.fail = false;
      st.data.layouts.f3 = { nodes: { theirs: { x: 9, y: 9 } } }; st.revs.f3 = 2;
      st.data.functions = ['f1', 'f2', 'f3', 'theirs']; st.fnRev = 1;
      await sync.takeRemote(d);
      check('0.36.7 (C02) after a save that failed, another board\'s saves are still taken in (its function, its layout); this board\'s unsaved change stays',
        d.functions.includes('theirs') && !!d.layouts.f3.nodes.theirs && d.layouts.f1.nodes.a.x === 2, { fns: d.functions, f3: d.layouts.f3, f1: d.layouts.f1 });
    }
    {
      const { st, sync } = pretend({ data: home(), revs: { f1: 1, f2: 1, f3: 1 } });
      const d = (await sync.load()).data; sync.markSaved(d);
      d.functions = ['f1', 'f2', 'f3', 'mine'];
      st.fail = true; try { await sync.write(d); } catch (e) { /* told */ } st.fail = false;
      st.data.functions = ['f1', 'f3']; st.fnRev = 1;   // another board hides f2 meanwhile
      await sync.write(d);
      check('0.36.7 (C02) after a save that failed, the next one merges from what was stored before: a function hidden elsewhere stays hidden',
        JSON.stringify(st.data.functions) === '["f1","f3","mine"]', st.data.functions);
    }
    {
      const { st, sync } = pretend({ data: home(), revs: { f1: 1, f2: 1, f3: 1 } });
      const d = (await sync.load()).data; sync.markSaved(d);
      d.functions = ['f1', 'f2', 'f3', 'mine'];
      st.data.functions = ['f1', 'f2', 'f3', 'theirs']; st.fnRev = 1;
      let n = 0; st.failOn = (m) => m.type === 'functions_board/set_functions' && ++n === 2;   // the merged write is lost
      try { await sync.write(d); } catch (e) { /* told */ }
      st.failOn = null;
      await sync.write(d);
      check('0.36.7 (C03) a conflict whose merged write fails: the next save merges again, and the other board\'s function stays',
        st.data.functions.includes('theirs') && st.data.functions.includes('mine'), st.data.functions);
    }
    {
      const { st, sync } = pretend({ data: home(), revs: { f1: 1, f2: 1, f3: 1 }, checks: { f1: [chk('c1')] } });
      st.checkRevs = { f1: 1 };
      const d = (await sync.load()).data; sync.markSaved(d);
      d.checks.f1 = d.checks.f1.concat([chk('mine')]);
      st.checks.f1 = st.checks.f1.concat([chk('theirs')]); st.checkRevs.f1 = 2;
      let n = 0; st.failOn = (m) => m.type === 'functions_board/set_checks' && ++n === 2;
      try { await sync.write(d); } catch (e) { /* told */ }
      st.failOn = null;
      await sync.write(d);
      const ids = st.checks.f1.map((c) => c.id);
      check('0.36.7 (C03) the same for saved checks: the other board\'s check stays', ids.includes('theirs') && ids.includes('mine'), ids);
    }
  }
})();

// (0.37.1, a third review: 09) a list changed again while a merged write was on its way: the next save keeps what the
// other board added, and this board's later change; for checks the same, and a removal is still a removal
(async () => {
  {
    const { st, sync } = pretend({ data: { functions: [], layouts: {} } });
    const r = await sync.load();
    const d = r.data;
    sync.markSaved(d);
    // another board adds B first; this board adds A, and C while A is on its way
    st.data.functions = ['B']; st.fnRev = 1;
    const ask = sync.link.ask;
    let once = true;
    sync.link.ask = async (m) => { const x = await ask(m); if (once && m.type === 'functions_board/set_functions') { once = false; d.functions.push('C'); } return x; };
    d.functions.push('A');
    await sync.write(d);
    sync.link.ask = ask;
    await sync.write(d);
    const stored1 = st.data.functions.slice().sort().join();
    // a reload, and C taken out on purpose: B and A stay
    const again = pretend({ data: { functions: st.data.functions.slice(), layouts: {} } });
    again.st.fnRev = st.fnRev;
    const r2 = await again.sync.load();
    again.sync.markSaved(r2.data);
    r2.data.functions = r2.data.functions.filter((x) => x !== 'C');
    await again.sync.write(r2.data);
    check('0.37.1 a third review (09): a merged write with the list changed again meanwhile: the next save keeps the other board\'s B and this board\'s later C (it took B out), and a removal after a reload is still one', stored1 === 'A,B,C' && again.st.data.functions.slice().sort().join() === 'A,B', { stored1, after: again.st.data.functions });
  }
  {
    const chk = (id) => ({ id, name: id, at: Date.now() - 864e5, start: { 'cover.garage_door': { state: 'open', attributes: {} } }, items: [], steps: [{ op: 'advance', ms: 1000 }], answers: [], expect: [{ k: 'state', id: 'cover.garage_door', state: 'open' }] });
    const { st, sync } = pretend({ data: { functions: ['g'], layouts: {} } });
    const r = await sync.load();
    const d = r.data;
    d.checks = d.checks || {};
    sync.markSaved(d);
    st.checks.g = [chk('b')]; st.checkRevs = { g: 1 };
    const ask = sync.link.ask;
    let once = true;
    sync.link.ask = async (m) => { const x = await ask(m); if (once && m.type === 'functions_board/set_checks') { once = false; d.checks.g = d.checks.g.concat([chk('c')]); } return x; };
    d.checks.g = [chk('a')];
    await sync.write(d);
    sync.link.ask = ask;
    await sync.write(d);
    const ids = (st.checks.g || []).map((c) => c.id).sort().join();
    check('0.37.1 a third review (09): ... and a function\'s checks: the other board\'s check and this board\'s later one both kept', ids === 'a,b,c', { ids, local: d.checks.g.map((c) => c.id) });
  }
  {
    // (0.37.1b5) another board's list read while this board's own is being written (the read asked before the write
    // went): this board's list isn't swapped for the older one, here or on the next save
    const { st, sync } = pretend({ data: { functions: ['garage'], layouts: {} } });
    const r = await sync.load();
    const d = r.data;
    sync.markSaved(d);
    let go;
    st.fnGate = new Promise((res) => { go = res; });
    d.functions = ['garage', 'porch'];
    const w = sync.write(d);
    await new Promise((res) => setTimeout(res, 0));
    await sync.takeRemote(d);
    go(); st.fnGate = null;
    await w;
    const shown = d.functions.join();
    await sync.write(d);
    check('0.37.1b5 the functions list being written isn\'t replaced by an older one read meanwhile (as a layout and a function\'s checks aren\'t)',
      shown === 'garage,porch' && st.data.functions.join() === 'garage,porch' && !sync.flying.has('fns'), { shown, stored: st.data.functions });
  }
})();

// 0.38.0rc21 (an outside bug hunt of the whole repository): a first board is moved only into an empty store and only
// called moved when it was; a checks read that failed isn't an older integration; a stored check this board can't read
// goes back as it was stored
(async () => {
  const old = { functions_board: { functions: ['old'], layouts: { old: { nodes: {} } } } };
  {
    const { st, sync } = pretend({ data: {}, revs: {}, user: old });
    st.refuseSet = true;
    const r = await sync.load();
    check('0.38.0rc21 a first board the integration refused is not called moved, and is saved again', !r.migrated && r.data.functions.join() === 'old' && sync.notStored() === true && sync.notStored() === false && !Array.isArray(st.data.functions), { r });
  }
  {
    const { st, sync } = pretend({ data: {}, revs: {}, user: old });
    st.setFirst = { functions: ['theirs'], layouts: {} };
    const r = await sync.load();
    check('0.38.0rc21 a first board moved in by someone else meanwhile is kept, not written over', !r.migrated && r.data.functions.join() === 'theirs' && st.data.functions.join() === 'theirs', { r, data: st.data });
  }
  const row = (id, steps) => ({ id, name: id, steps: steps || [{ op: 'next' }], expect: [{ k: 'state', id: 'light.x', state: 'on' }] });
  {
    const { st, sync } = pretend({ checks: { garage: [row('first')] } });
    let fails = 2;
    st.failOn = (m) => m.type === 'functions_board/checks' && fails-- > 0;
    const raw = sync.link.ask;
    sync.link.ask = (m, o = {}) => raw(m).catch((e) => { if ('fallback' in o) return o.fallback; throw e; });
    const data = (await sync.load()).data;
    sync.markSaved(data);
    data.checks.garage = [row('second')];
    await sync.write(data);
    const ids = (st.sentChecks ? st.sentChecks.checks : []).map((c) => c.id).join();
    check('0.38.0rc21 a check made after the saved checks couldn\u2019t be read joins them, in their own store', sync.sepChecks && ids === 'first,second' && !('checks' in (st.data.layouts.garage || {})), { ids, calls: st.calls });
  }
  {
    const future = row('later', [{ op: 'future', x: 1 }]), mixed = row('mixed', [{ op: 'next' }, { op: 'future' }]);
    const { st, sync } = pretend({ checks: { garage: [future, mixed] } });
    const data = (await sync.load()).data;
    sync.markSaved(data);
    const shown = data.checks.garage.map((c) => c.id).join();
    data.checks.garage = data.checks.garage.concat([row('new')]);
    await sync.write(data);
    const sent = st.sentChecks.checks;
    check('0.38.0rc21 a stored check this board can\u2019t read goes back as it was stored', shown === 'mixed' && sync.hidden('garage') === 1 && sent.length === 3 && JSON.stringify(sent.find((c) => c.id === 'later')) === JSON.stringify(future) && JSON.stringify(sent.find((c) => c.id === 'mixed')) === JSON.stringify(mixed), { shown, sent });
  }
  // a check with something a newer board expects of it, edited on this one: that goes back with it, and is no reason not to
  // save it. One with a step this board doesn't know can't be: where it went isn't known any more
  {
    const late = { k: 'of_a_newer_board', id: 'light.x', minutes: 7 }, a = row('a'), b = row('b', [{ op: 'next' }, { op: 'future' }]);
    a.expect.push(late); b.expect.push(late);
    const { st, sync } = pretend({ checks: { garage: [a, b, row('c')] } });
    const data = (await sync.load()).data;
    sync.markSaved(data);
    const n = ['a', 'b', 'c'].map((id) => sync.later('garage', id));
    data.checks.garage = data.checks.garage.map((c) => (c.id === 'a' ? Object.assign({}, c, { name: 'renamed' }) : c));
    await sync.write(data);
    const sent = st.sentChecks.checks.find((c) => c.id === 'a');
    check('a check edited here keeps what a newer board expects of it, as it was, and is whole again', sent.name === 'renamed' && JSON.stringify(sent.expect[1]) === JSON.stringify(late) && !sent.cut, sent);
    check('... which is said of one that has only that this board can\u2019t read', n.join() === '1,0,0', n);
  }
  // (0.39.0b4) the same for a kind this board knows with a part it doesn't (a newer board gave its kind one more): it is not
  // read as if that part weren't there, which would judge it on half of what it says
  {
    const more = { k: 'atmost', id: 'light.x', is: 'on', secs: 60, unless: 'input_boolean.away' }, a = row('a'), b = row('b', [{ op: 'set', id: 'light.x', state: 'on', after: 5 }, { op: 'next' }]);
    a.expect.push(more);
    const { st, sync } = pretend({ checks: { garage: [a, b, row('c')] } });
    const data = (await sync.load()).data;
    sync.markSaved(data);
    const shown = data.checks.garage.map((c) => [c.id, c.expect.length, c.steps.length, (c.cut || []).join()].join(':')).join(' '), n = ['a', 'b', 'c'].map((id) => sync.later('garage', id));
    check('0.39.0b4 a rule or a step with a part this board doesn\u2019t know isn\u2019t read without it: left out, and the check marked', shown === 'a:1:1:unknown b:1:1:unknown c:1:1:', shown);
    check('0.39.0b4 ... a rule like that counts as what a newer board expects of it', n.join() === '1,0,0', n);
    data.checks.garage = data.checks.garage.map((c) => (c.id === 'a' ? Object.assign({}, c, { name: 'renamed' }) : c)).concat([row('new')]);
    await sync.write(data);
    const sent = st.sentChecks.checks, sa = sent.find((c) => c.id === 'a'), sb = sent.find((c) => c.id === 'b');
    check('0.39.0b4 ... edited here it goes back with that rule as it was stored, and the one not touched goes back as it was stored', sa.name === 'renamed' && JSON.stringify(sa.expect[1]) === JSON.stringify(more) && !sa.cut && JSON.stringify(sb) === JSON.stringify(b), [sa, sb]);
  }
})();
