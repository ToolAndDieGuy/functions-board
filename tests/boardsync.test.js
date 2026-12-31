// The board's own data, kept and shared (0.22.0, class BoardSync in lib/boardsync.js): reading it, changing it in parts (one
// request, all of it or none), writing only what a person did on the board since, another board's newer one winning, and taking
// in what another board saved. The integration here is tests/lib/boarddata.js, which answers as the real one does: the cases of
// tests/shared/boarddata.json are played on both. Run: node --test tests/boardsync.test.js
const { ANSWERS, BoardSync, GIVEN_MAX, overSaid, labelsGone } = require('./lib/board-lib');
const { check } = require('./lib/check');
const boarddata = require('./lib/boarddata');

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const chk = (id, name, more = {}) => ({ id, name: name || 'C ' + id, at: 1, start: {}, items: [], answers: [], steps: [{ op: 'next' }], expect: [{ k: 'ran', id: 'automation.x' }], ...more });
const later = (r) => setTimeout(r, 5);

// an integration held in hand. st: what it keeps, and what goes wrong: fail (nothing is kept), failOn(m), gate: a promise a change
// waits for
function pretend(o = {}) {
  const st = { data: o.data || { functions: ['garage'], layouts: { garage: { nodes: { a: { x: 1, y: 1 } } } } }, revs: o.revs || { garage: 3 }, fnRev: o.fnRev || 0, checks: o.checks || {}, checkRevs: o.checkRevs || {}, results: o.results || {}, user: o.user || {},
    calls: [], sent: [], wrote: 0, noIntegration: !!o.noIntegration, client: o.client || 'me' };
  const kept = {
    get functions() { return st.data.functions || []; }, set functions(v) { st.data = { ...st.data, functions: v }; }, get layouts() { return st.data.layouts || {}; }, set layouts(v) { st.data = { ...st.data, layouts: v }; },
    get revs() { return st.revs; }, set revs(v) { st.revs = v; }, get fnRev() { return st.fnRev; }, set fnRev(v) { st.fnRev = v; }, get checks() { return st.checks; }, set checks(v) { st.checks = v; }, get checkRevs() { return st.checkRevs; }, set checkRevs(v) { st.checkRevs = v; },
  };
  // what somebody else does to it (another board, the engine)
  st.do = (parts, opt = {}) => boarddata.change(kept, parts, { force: true, ...opt });
  const marks = (l) => boarddata.marksOf(st.checks[l]);
  const ask = async (m) => {
    st.calls.push(m.type.replace('functions_board/', '') + (m.label ? ':' + m.label : ''));
    if (st.fail && /set|change/.test(m.type)) throw new Error('offline');
    if (st.failOn && st.failOn(m)) throw Object.assign(new Error('connection lost'), { code: 3 });
    switch (m.type) {
      case 'functions_board/get': if (st.noIntegration) throw Object.assign(new Error('unknown command'), { code: 'unknown_command' }); return clone({ data: st.data, revs: st.revs, fn_rev: st.fnRev, set_up: true, parking: st.parking || {}, changed: st.changed || null });
      case 'functions_board/checks': return clone(m.label ? { now: 1000, checks: st.checks[m.label] || [], rev: st.checkRevs[m.label] || 0, marks: marks(m.label), results: st.results[m.label] || {}, look: st.look }
        : { now: 1000, checks: st.checks, revs: st.checkRevs, marks: Object.fromEntries(Object.keys(st.checks).map((l) => [l, marks(l)])), results: st.results, look: st.look });
      case 'functions_board/check_results': st.told = clone(m); return clone({ now: 1000, took: [], results: st.results[m.label] || {}, look: st.look });
      case 'functions_board/change': { st.sent.push(clone(m)); if (st.gate) await st.gate; const r = clone(boarddata.change(kept, m.parts, { dry: m.dry, force: m.force, client: m.client })); if (st.lose) { st.lose = false; throw Object.assign(new Error('connection lost'), { code: 3 }); } return r; }
      case 'frontend/get_user_data': return { value: clone(st.user[m.key]) || null };
      case 'frontend/set_user_data': st.user[m.key] = clone(m.value); return null;
      case 'functions_board/set':
        if (st.refuseSet) throw Object.assign(new Error('too_large'), { code: 'too_large' });
        if (st.setFirst) { st.data = st.setFirst; st.setFirst = null; }
        if (m.if_empty && Array.isArray(st.data.functions)) return { taken: true };
        st.data = clone(m.data); st.revs = Object.fromEntries(Object.keys(m.data.layouts || {}).map((l) => [l, (st.revs[l] || 0) + 1]));
        return null;
      default: return null;
    }
  };
  const link = { ask: (m, opt = {}) => ask(m).catch((e) => { if ('fallback' in opt) return opt.fallback; throw e; }) };
  return { st, sync: new BoardSync(link, { key: 'functions_board', client: () => st.client, wrote: () => { st.wrote += 1; } }) };
}
const writes = (st) => st.calls.filter((c) => /^(set|change)|set_user_data/.test(c));
const partsSent = (st) => st.sent.flatMap((m) => m.parts.map((p) => [p.op, p.label || '', p.to === 'in' || p.to === 'out' ? p.to : ''].filter(Boolean).join(':')));
const up = async (o) => { const x = pretend(o), r = await x.sync.load(); x.sync.markSaved(r.data); return { ...x, d: r.data, r }; };

// ---------- the pretend integration is the integration's twin

(() => {
  const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => k + ':' + canon(v[k])).join() + '}' : JSON.stringify(v));
  const differ = [];
  require('./shared/boarddata.json').forEach((c) => {
    const st = { functions: c.start.functions || [], layouts: c.start.layouts || {}, revs: {}, fnRev: c.start.fn_rev || 0, checks: c.start.checks || {}, checkRevs: {} }, answers = [];
    const fill = (v) => (Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? ('$mark' in v ? boarddata.marksOf(st.checks[v.$mark[0]])[v.$mark[1]] || null : '$layout' in v ? boarddata.layoutMark(st.layouts[v.$layout]) : '$of' in v ? boarddata.mark(v.$of) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))) : v);
    c.steps.forEach((s, i) => {
      const a = boarddata.change(st, 'undo' in s ? answers[s.undo].undo : fill(s.parts), { dry: !!s.dry, force: !!s.force });
      answers.push(a);
      if (canon({ ...a, ...(a.bad ? { bad: a.bad.map((b) => ({ op: b.op })) } : {}) }) !== canon(s.answer)) differ.push([c.name, i, a]);
    });
  });
  check('the pretend integration answers every change as the integration does (tests/shared/boarddata.json, recorded on the real one)', !differ.length, differ.slice(0, 2));
})();

// ---------- read, and written as it changes

(async () => {
  {
    const { st, sync, d, r } = await up();
    check('load: the integration keeps it (shared), its revisions, and that it is set up', sync.mode === 'shared' && sync.revs.garage === 3 && r.setUp === true && r.data.functions[0] === 'garage', { mode: sync.mode, r });
    check('write: nothing changed, nothing written', (await sync.write(d)).length === 0 && writes(st).length === 0, writes(st));
    d.layouts.garage.nodes.a.x = 2; d.layouts.porch = { nodes: {} };
    await sync.write(d);
    check('write: only the layouts that changed, each by the revision it was read at', partsSent(st).join() === 'layout:garage,layout:porch' && st.sent.map((m) => m.parts[0].on).join() === '3,0' && st.data.layouts.garage.nodes.a.x === 2 && sync.revs.garage === 4, st.sent);
    st.do([{ op: 'layout', label: 'garage', to: { nodes: { theirs: { x: 5, y: 5 } } } }]);
    d.layouts.garage.nodes.a.x = 3;
    const c = await sync.write(d);
    check('write: another board\'s newer layout wins, is taken in, and is handed back', c.length === 1 && c[0].label === 'garage' && !!d.layouts.garage.nodes.theirs && sync.revs.garage === 5 && !!st.data.layouts.garage.nodes.theirs, { c, d: d.layouts.garage });
    st.fail = true;
    d.functions.push('porch');
    const failed = await sync.write(d).then(() => null, (e) => e.message);
    st.fail = false; st.sent.length = 0;
    await sync.write(d);
    // (0.36.7, C02) what failed, and only that: the rest stays known as stored
    check('write: after a failure what failed is written again on the next save, and only that', failed === 'offline' && partsSent(st).join() === 'function:porch:in' && st.data.functions.includes('porch'), st.sent);
  }
  {
    // (0.39.0b9) more than there can be: said in numbers, not asked again until it is something else, and never as stored
    const { st, sync, d } = await up();
    const pins = (n) => Array.from({ length: n }, (_, i) => ({ k: 'automation.a', sig: 's' + i }));
    d.layouts.garage.pins = pins(205);
    const one = await sync.write(d), n = st.sent.length, two = await sync.write(d);
    check('0.39.0b9 write: a layout the integration refuses is told once, with the numbers, and isn\'t sent again as it is', one.length === 1 && one[0].kind === 'refused' && one[0].label === 'garage' && overSaid(one[0].res.over) === '205 pinned values, and a function can have 200' && !two.length && st.sent.length === n && !st.data.layouts.garage.pins, { one, two });
    d.layouts.garage.pins = pins(200);
    await sync.write(d);
    check('0.39.0b9 ... changed to something else it is, and is kept', st.data.layouts.garage.pins.length === 200, st.sent.length);
  }
  {
    // (0.39.0b10) a label gone from Home Assistant, seen by two boards at once: the other has taken its function off by the time this one
    // does. The answer had no list, which threw, and this board tried again for ever; and then it said that somebody had "rearranged"
    // a function that is no more
    const start = () => up({ data: { functions: ['a', 'b'], layouts: { a: { nodes: { x: { x: 1, y: 1 } } }, b: { nodes: { x: { x: 1, y: 1 } } } } }, revs: { a: 1, b: 2 } }), see = (d, at) => labelsGone(d, (l) => l === 'a', 1, at);
    const { st, sync, d } = await start();
    st.do([{ op: 'function', label: 'b', to: 'out' }, { op: 'layout', label: 'b', to: null }]);
    d.layouts.b.nodes.x.x = 5;   // (a box moved here just before: it went with the function)
    see(d, 1000);
    const told = await sync.write(d).catch((e) => [{ kind: String(e) }]), n = st.sent.length;
    const more = await sync.write(d).catch((e) => [{ kind: String(e) }]);
    check('0.39.0b10 a function gone, which another board took off already (merged, deleted): the same here, nothing said, nothing left to write', told.every((t) => t.kind === 'taken') && d.functions.join() === 'a' && !d.layouts.b && !more.length && st.sent.length === n, { told, more, fns: d.functions, b: d.layouts.b });
    const two = await start(), theirs = clone(two.st.data);
    see(theirs, 900);
    two.st.do([{ op: 'function', label: 'b', to: 'out' }, { op: 'layout', label: 'b', to: theirs.layouts.b }]);
    see(two.d, 1000);
    const said = await two.sync.write(two.d).catch((e) => [{ kind: String(e) }]);
    check('0.39.0b10 ... its label deleted in Home Assistant, and both boards mark its layout as gone: the first one\'s mark, and nothing is said', said.length === 1 && said[0].kind === 'taken' && two.d.layouts.b.gone === 900 && two.d.functions.join() === 'a', { said, b: two.d.layouts.b });
    const three = await start();
    three.st.do([{ op: 'layout', label: 'b', to: { nodes: { x: { x: 7, y: 7 } } } }]);
    three.d.layouts.b.nodes.x.x = 5;
    see(three.d, 1000);
    const lost = await three.sync.write(three.d).catch((e) => [{ kind: String(e) }]);
    check('0.39.0b10 ... but a box moved here as another board arranged it is still said', lost.length === 1 && !lost[0].kind && three.d.layouts.b.nodes.x.x === 7, { lost });
  }
  {
    const { st, sync, d } = await up();
    d.layouts.garage.nodes.mine = { x: 9, y: 9 };   // waiting to be written
    st.do([{ op: 'layout', label: 'garage', to: { nodes: { other: { x: 1, y: 1 } } } }, { op: 'layout', label: 'porch', to: { nodes: {} } }]);
    await sync.takeRemote(d);
    check('takeRemote: another board\'s layouts taken in; one this board changed and hasn\'t written keeps its change', !!d.layouts.porch && !!d.layouts.garage.nodes.mine && !d.layouts.garage.nodes.other, d.layouts);
  }
  // (0.38.0) the parking labels the integration made come with the board's data, and follow it
  {
    const { st, sync } = pretend({});
    const none = Object.keys(sync.parking).length;
    st.parking = { garage_parked: 'garage' };
    const r = await sync.load(); sync.markSaved(r.data);
    const first = { ...sync.parking };
    st.parking = { garage_parked: 'garage', porch_parked: 'porch' }; st.changed = { garage: 5 };
    await sync.takeRemote(r.data);
    check('0.38.0 the parking labels (whose each is) come with the board\'s data and are kept up when it is read again', none === 0 && JSON.stringify(first) === '{"garage_parked":"garage"}' && sync.parking.porch_parked === 'porch', { first, now: sync.parking });
    check('0.38.0 when each function changed comes with the board\'s data; an integration that doesn\'t say is null', JSON.stringify(sync.changed) === '{"garage":5}' && pretend().sync.changed === null, sync.changed);
  }
  {
    const { st, sync, d } = await up({ noIntegration: true, user: { functions_board: { functions: ['x'], layouts: { x: { nodes: {}, checks: [chk('old')] } } } } });
    check('without the integration: checks from before they had a place of their own are taken out of the layout', d.checks.x[0].id === 'old' && !('checks' in d.layouts.x), d);
    d.functions.push('y');
    await sync.write(d);
    check('without the integration: kept in this person\'s own data, all of it', sync.mode === 'user' && st.user.functions_board.functions.join() === 'x,y', st.user);
    const made = await sync.change(d, [{ op: 'check', label: 'x', id: 'k', to: chk('k') }, { op: 'function', label: 'y', to: 'out' }]);
    await sync.write(d);
    const kept = st.user.functions_board;
    const back = await sync.change(d, made.undo, { raw: true });
    check('0.39.0b9 without the integration a change in parts is made here, with its way back', made.done && made.here && kept.checks.x.map((c) => c.id).join() === 'old,k' && kept.functions.join() === 'x' && d.checks.x.map((c) => c.id).join() === 'old' && d.functions.join() === 'x,y' && back.done, { made, kept, d });
    // (0.38.0rc25) a question that failed says nothing of what is kept: not "no integration", nor "no view of their own"
    for (const [what, type] of [['the board\'s data', 'functions_board/get'], ['the person\'s data', 'frontend/get_user_data']]) {
      const p = pretend(); p.st.failOn = (m) => m.type === type;
      const got = await p.sync.load().then(() => 'loaded', (e) => e.message);
      check(`load: ${what} not read (the connection lost) is a start that failed, not a board with nothing kept`, got === 'connection lost' && !writes(p.st).length, got);
    }
  }
  {
    const { st, sync } = pretend({ data: {}, revs: {}, user: { functions_board: { functions: ['old'], layouts: { old: { nodes: {} } } } } });
    const r = await sync.load();
    check('load: a board from before the integration kept its data is moved there, once', r.migrated && st.data.functions.join() === 'old' && sync.revs.old === 1, { r, data: st.data });
  }
})();

// ---------- (0.39.0b9) a change in parts: named by what each thing was read as, all of it or none, nothing shown before the answer

(async () => {
  {
    const { st, sync, d } = await up({ checks: { garage: [chk('k1'), chk('k2')] } });
    let shown = null, go; st.gate = new Promise((r) => { go = r; });
    const p = sync.change(d, [{ op: 'check', label: 'garage', id: 'k1', to: chk('k1', 'Mine') }, { op: 'check', label: 'garage', id: 'k3', to: chk('k3') }]);
    await new Promise(later); shown = d.checks.garage.map((c) => c.name).join(); go(); st.gate = null;
    const r = await p;
    check('change: each check is named by the mark it was read with, a new one by none', st.sent[0].parts.map((x) => x.on).join() === [boarddata.mark(chk('k1')), ''].join(), st.sent[0]);
    check('change: nothing shows as kept before the answer; with it, what is kept shows', shown === 'C k1,C k2' && r.done && d.checks.garage.map((c) => c.name).join() === 'Mine,C k2,C k3' && sync.marks.garage.k1 === boarddata.mark(chk('k1', 'Mine')), { shown, d: d.checks.garage });
    check('change: the board says its shared data was written', st.wrote === 1, st.wrote);
    const back = await sync.change(d, r.undo, { raw: true });
    check('change: the parts the answer gave take it back', back.done && d.checks.garage.map((c) => c.name).join() === 'C k1,C k2', d.checks.garage);
  }
  {
    // another board saves the same check first: nothing is written over it, and what is there now is taken in
    const { st, sync, d } = await up({ checks: { garage: [chk('k1'), chk('k2')] } });
    st.do([{ op: 'check', label: 'garage', id: 'k1', to: chk('k1', 'Theirs') }]);
    const r = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k1', to: chk('k1', 'Mine') }, { op: 'check', label: 'garage', id: 'k2', to: null }]);
    check('change: one changed elsewhere since it was read: none of the change is made, and what is there now shows', !r.done && r.changed.length === 1 && r.changed[0].now.name === 'Theirs' && d.checks.garage.map((c) => c.name).join() === 'Theirs,C k2' && st.checks.garage.length === 2, { r, d: d.checks });
    const again = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k1', to: chk('k1', 'Mine') }]);
    check('change: ... asked again it is made on that one', again.done && st.checks.garage[0].name === 'Mine', st.checks.garage[0]);
    // another board's other check is nothing to do with it (whole lists were written, with a merge of the two)
    st.do([{ op: 'check', label: 'garage', id: 'k9', on: null, to: chk('k9', 'New there') }]);
    const o = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k2', to: chk('k2', 'Mine too') }]);
    check('change: another board\'s other check stays, and shows', o.done && st.checks.garage.map((c) => c.name).join() === 'Mine,Mine too,New there' && d.checks.garage.length === 3, st.checks.garage);
    const gone = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k9', on: 'not that', to: null }]);
    check('change: a caller that names the mark itself is held to that one', !gone.done && st.checks.garage.length === 3, gone);
    const over = await sync.change(d, Array.from({ length: 48 }, (_, i) => ({ op: 'check', label: 'garage', id: 'n' + i, to: chk('n' + i) })));
    check('change: more than there can be: none of it, with the numbers', !over.done && overSaid(over.over) === '51 saved checks, and a function can have 50' && d.checks.garage.length === 3, over);
    const dry = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k9', to: null }], { dry: true });
    check('change: only asked how it would go, nothing changes', dry.done && d.checks.garage.length === 3 && st.checks.garage.length === 3, dry);
  }
  {
    // no answer: made or not isn't known, and asking again is safe either way
    const { st, sync, d } = await up();
    st.lose = true;
    const e1 = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k', to: chk('k') }]).then(() => null, (e) => e.message), shown = (d.checks.garage || []).length;
    const again = await sync.change(d, [{ op: 'check', label: 'garage', id: 'k', to: chk('k') }]);
    check('change: an answer that never came is no "saved"; asked again, it is there once', e1 === 'connection lost' && shown === 0 && again.done && st.checks.garage.length === 1 && d.checks.garage.length === 1, { e1, shown, again });
  }
  {
    // a function that goes with all that is kept with it
    const { st, sync, d } = await up({ checks: { garage: [chk('k1'), { ...chk('odd'), steps: [{ op: 'future' }] }] } });
    const parts = sync.allOf(d, 'garage');
    check('allOf: every saved check of a function, those this board can\'t show too', parts.map((p) => p.id).join() === 'k1,odd' && d.checks.garage.length === 1, parts);
    const r = await sync.change(d, parts.concat([{ op: 'layout', label: 'garage', to: null }, { op: 'function', label: 'garage', to: 'out', bare: true }]));
    check('change: a function taken off with its layout and checks, in one', r.done && !st.data.functions.length && !st.checks.garage && !d.functions.length && !d.layouts.garage && !d.checks.garage && sync.last.fns === '[]', { st, d });
    const n = st.sent.length; await sync.write(d);
    check('change: ... and nothing of it is left to write', st.sent.length === n, st.sent.slice(n));
    await sync.change(d, r.undo, { raw: true });
    check('change: ... and back, the one this board can\'t read as it was stored', st.checks.garage.length === 2 && st.checks.garage[1].steps[0].op === 'future' && d.functions.join() === 'garage' && d.layouts.garage.nodes.a.x === 1, { checks: st.checks, d });
  }
  {
    // an older answer never takes the place of a newer one
    const { st, sync, d } = await up({ checks: { garage: [chk('k1')] } });
    const raw = sync.link.ask; let hold = null;
    sync.link.ask = async (m, o) => { const x = await raw(m, o); if (m.type === 'functions_board/checks' && !hold) { let go; hold = new Promise((r) => { go = r; }); hold.go = go; await hold; } return x; };
    const read = sync.takeRemoteChecks(d, 'garage');
    await new Promise(later);
    await sync.change(d, [{ op: 'check', label: 'garage', id: 'k2', to: chk('k2') }]);
    hold.go(); const took = await read;
    check('takeRemoteChecks: an answer asked for before a change, and heard after it, isn\'t taken over it', took === false && d.checks.garage.length === 2, { took, d: d.checks });
    st.do([{ op: 'check', label: 'garage', id: 'k1', to: null }]);
    check('takeRemoteChecks: another board\'s newer ones are', (await sync.takeRemoteChecks(d, 'garage')) === true && d.checks.garage.map((c) => c.id).join() === 'k2', d.checks);
  }
})();

// ---------- (0.39.0b9) how a check came out, kept by the integration with what it was of

(async () => {
  const mark = boarddata.mark, res = (of, more) => ({ of, rules: null, how: 'ok', at: 900, ha: '2026.12.3', current: true, ...more });
  const { st, sync, d } = await up({ checks: { garage: [chk('k1'), chk('k2')] }, results: { garage: { k1: res(mark(chk('k1'))), k2: res(mark(chk('k2')), { how: 'failed', why: 'it ended on', current: false }) } } });
  const at = sync.resultOf('garage', 'k1');
  check('results: one that is of how things are now is the answer, with when in this browser\'s time; one from before a config changed is none', at && at.how === 'ok' && Math.abs(Date.now() - 100000 - at.at) < 2000 && sync.resultOf('garage', 'k2') === null, { at, k2: sync.resultOf('garage', 'k2') });
  // (0.39.0b11) an answer nobody can vouch for yet (Home Assistant starting, one from an older version) is none either
  st.results = { garage: { k1: res(mark(chk('k1')), { current: null }) } };
  await sync.takeRemoteChecks(d, 'garage');
  check('results: one nobody can vouch for (not known whether it still is of what runs) is no answer', sync.resultOf('garage', 'k1') === null);
  const G = { 'automation.a': 'm1' };
  await sync.checksRan('garage', [{ id: 'k1', how: 'ok', given: G }, { id: 'k2', how: 'ok', given: { 'automation.a': 'm1' } }]);
  check('results: what the runs were given is told with them, once for all that had the same, and which answers this sandbox gives', JSON.stringify(st.told.sets) === JSON.stringify([G]) && st.told.rows.every((r) => r.with === 0) && st.told.answers === ANSWERS, st.told);
  await sync.checksRan('garage', [{ id: 'k1', how: 'ok', given: G }, { id: 'k2', how: 'ok', given: { 'automation.a': 'm1', 'script.b': null } }]);
  check('results: ... each with its own where they differ', st.told.sets.length === 2 && st.told.rows.map((r) => r.with).join() === '0,1', st.told);
  // more than the integration takes would be refused, with every other answer in the message, and an error in Home Assistant's log
  const many = Object.fromEntries(Array.from({ length: GIVEN_MAX + 1 }, (_, i) => ['rule:sensor.s' + i, 'm']));
  await sync.checksRan('garage', [{ id: 'k1', how: 'ok', given: many }, { id: 'k2', how: 'ok', given: G }]);
  check('results: one that was given more than can be told isn\'t, and the others are', st.told.rows.map((r) => r.id).join() === 'k2' && st.told.sets.length === 1, { rows: st.told.rows, n: st.told.sets.map((s) => Object.keys(s).length) });
  await sync.checksRan('garage', [{ id: 'k1', how: 'failed', why: 'x'.repeat(3000) }, { id: 'gone', how: 'ok' }]);
  check('results: told with the marks this board has the checks by, one it no longer has left out', st.told.rows.length === 1 && st.told.rows[0].of === mark(chk('k1')) && st.told.rows[0].why.length === 2000 && st.told.rules === null, st.told);
  // (0.39.0b16, seen under jitter: an older answer's pass was put over a newer one's refusal) by the look each is of, not by which came first
  {
    const x = await up({ checks: { garage: [chk('k1')] } }), of = mark(chk('k1')), said = [], put = (look, current) => { x.st.results = { garage: { k1: res(of, { current }) } }; x.st.look = look; };
    const read = async (one) => { await (one ? x.sync.takeRemoteChecks(x.d, 'garage') : x.sync.checksRead(x.d)); said.push(!!x.sync.resultOf('garage', 'k1')); };
    put(['a', 5], false); await read(true);
    put(['a', 4], true); await read(true); await read(false); await x.sync.checksRan('garage', [{ id: 'k1', how: 'ok', given: G }]); said.push(!!x.sync.resultOf('garage', 'k1'));
    put(['a', 6], true); await read(true);
    put(['b', 1], false); await read(false);
    put(undefined, true); await read(true);
    check('0.39.0b16 results: an answer of an older look isn\'t put over a newer one\'s, whichever way it was asked; after a restart its numbers begin again', said.join() === 'false,false,false,false,true,false,true', said);
  }
  st.results = { garage: { k1: res(mark(chk('k1'))) } };
  await sync.takeRemoteChecks(d, 'garage');
  const had = !!sync.resultOf('garage', 'k1');
  await sync.change(d, [{ op: 'check', label: 'garage', id: 'k1', to: chk('k1', 'Another') }]);
  check('results: a check saved since is another check: what it came to before isn\'t its answer', had && sync.resultOf('garage', 'k1') === null, had);
  st.results = { garage: { k1: res(mark(chk('k1', 'Another'))) } };
  await sync.takeRemoteChecks(d, 'garage');
  const was = !!sync.resultOf('garage', 'k1');
  await sync.change(d, [{ op: 'check', label: 'garage', id: 'fn-rules', to: chk('fn-rules', 'Rules', { expect: [{ k: 'atmost', id: 'light.a', is: 'on', secs: 5 }] }) }]);
  check('results: nor when the function\'s rules changed, which every check is held to', was && sync.resultOf('garage', 'k1') === null);
})();

// ---------- Home's order

(async () => {
  // 0.38.0: the order for Home is kept under a key of its own, each change made on what is stored now
  const { st, sync, d } = await up();
  check('0.38.0 nothing chosen yet: A to Z, and nothing written', sync.home.sort === 'name' && !sync.home.orders.length && !writes(st).length, sync.home);
  // another device saves an order, while this page stays open
  st.user.functions_board_home = { sort: 'othem', orders: [{ id: 'othem', name: 'Custom', order: ['garage'] }] };
  d.ui.zoom = 2; await sync.write(d);
  check('0.38.0 this page\'s own view written since leaves an order made on another device alone', st.user.functions_board_home.orders.length === 1 && st.user.functions_board_ui.ui.zoom === 2, st.user);
  await sync.homeChange((v) => ({ ...v, sort: 'size' }));
  check('0.38.0 ... and so does a choice made here: it is made on what is stored now', st.user.functions_board_home.sort === 'size' && st.user.functions_board_home.orders.length === 1 && sync.home.sort === 'size' && sync.home.orders.length === 1, st.user.functions_board_home);
  await Promise.all(['oa', 'ob'].map((id) => sync.homeChange((v) => ({ sort: id, orders: v.orders.concat({ id, name: id, order: [] }) }))));
  check('0.38.0 two changes at once: both are kept', st.user.functions_board_home.orders.map((o) => o.id).join() === 'othem,oa,ob' && sync.home.sort === 'ob', st.user.functions_board_home);
  const n = writes(st).length;
  check('0.38.0 a change that isn\'t to be made writes nothing', (await sync.homeChange(() => null)) === null && writes(st).length === n);
  st.fail = true;
  const bad = await sync.homeChange((v) => ({ ...v, sort: 'ran' })).then(() => 'kept', (e) => e.message);
  st.fail = false;
  const after = await sync.homeChange((v) => ({ ...v, sort: 'area' })).then((v) => v, () => ({}));
  check('0.38.0 one that couldn\'t be written says so, and the next still goes', bad === 'offline' && after.sort === 'area' && st.user.functions_board_home.sort === 'area', [bad, after]);
  // (0.39.0b8, the weekly jitter run) Home opened asks again; a choice made before that answer comes stays on the page
  const seen = [], read = sync.homeRead().then((v) => seen.push(v.sort)), chose = sync.homeChange((v) => ({ ...v, sort: 'prob' }), { now: true });
  seen.push(sync.home.sort); await read; seen.push(sync.home.sort); await chose; seen.push(sync.home.sort);
  check('0.39.0b8 a choice shows at once, and an answer to an earlier question doesn\'t put the old order back', seen.join() === 'prob,prob,prob,prob' && st.user.functions_board_home.sort === 'prob' && (await sync.homeRead()).sort === 'prob', seen);
  // (0.39.0b9) two quick choices, the second not kept: it was the first one that showed
  let k = 0; st.failOn = (m) => m.type === 'frontend/set_user_data' && ++k === 2;
  const one = sync.homeChange((v) => ({ ...v, sort: 'name' }), { now: true }), two = sync.homeChange((v) => ({ ...v, sort: 'size' }), { now: true });
  await one; const mid = sync.home.sort; const no = await two.then(() => 'kept', (e) => e.message);
  st.failOn = null;
  check('0.39.0b9 two quick choices, the second refused: the last one picked is what shows for the visit, and the first is kept', mid === 'size' && no === 'connection lost' && sync.home.sort === 'size' && st.user.functions_board_home.sort === 'name', { mid, no, now: sync.home.sort });
  await sync.homeRead();
  check('0.39.0b9 ... also after Home is read again', sync.home.sort === 'size', sync.home);
  await sync.homeChange((v) => ({ ...v, sort: 'ran' }), { now: true });
  check('0.39.0b9 ... and the next choice, kept, is what shows and what is kept', sync.home.sort === 'ran' && st.user.functions_board_home.sort === 'ran', [sync.home.sort, st.user.functions_board_home.sort]);
})();

// ---------- two boards at once, and saves that fail

(async () => {
  {
    // 0.22.2: a layout being written when another board's save is taken in: the copy read meanwhile is older than this
    // write, and isn't taken over it; and the board is told when its shared data is written (not its own view)
    const { st, sync, d } = await up();
    let go; st.gate = new Promise((r) => { go = r; });
    d.layouts.garage = { nodes: { a: { x: 50, y: 50 } } };
    const w = sync.write(d);
    await new Promise(later);
    await sync.takeRemote(d);
    check('takeRemote: a layout being written keeps this board\'s copy', JSON.stringify(d.layouts.garage.nodes.a) === JSON.stringify({ x: 50, y: 50 }), d.layouts.garage);
    go(); await w;
    check('... and the board is told its shared data was written', st.wrote === 1, st.wrote);
    d.ui = { ...(d.ui || {}), current: 'garage', list: false };
    await sync.write(d);
    check('... but not for its own view', st.wrote === 1, st.wrote);
  }
  {
    // 0.36.5 (B06) two boards add a function each: each is put on the list as it is there now
    const { st, sync, d } = await up();
    st.do([{ op: 'function', label: 'porch', to: 'in' }]);
    d.functions = ['garage', 'shed'];
    const out = await sync.write(d);
    check('B06 a function added here and one added on another board: both are on the list', JSON.stringify(st.data.functions) === '["garage","shed","porch"]' && partsSent(st).join() === 'function:shed:in', { fns: st.data.functions, sent: st.sent });
    check('B06 ... and this board takes the list stored (and says it changed)', JSON.stringify(d.functions) === JSON.stringify(st.data.functions) && out.some((c) => c.kind === 'functions'), { d: d.functions, out });
    const n = st.sent.length; await sync.write(d);
    check('B06 ... and what it took in isn\'t written again', st.sent.length === n, st.sent.slice(n));
    const rev = st.fnRev;
    d.functions = ['porch', 'garage', 'shed'];
    await sync.write(d);
    check('the same functions in another order: the order is written, by the list\'s revision', st.data.functions.join() === 'porch,garage,shed' && st.sent.at(-1).parts[0].op === 'functions' && st.sent.at(-1).parts[0].on === rev, st.sent.at(-1));
  }
  {
    // the person's own view (shared mode) and a board keeping its data in the person's own store: written again too
    const { st, sync, d } = await up();
    d.ui = { current: 'garage' };
    st.fail = true; await sync.write(d).catch(() => null); st.fail = false; st.calls.length = 0;
    await sync.write(d);
    const u = pretend({ noIntegration: true });
    await u.sync.load();
    const du = { functions: [], layouts: {}, checks: {}, ui: {} }; u.sync.markSaved(du);
    du.functions = ['porch'];
    u.st.fail = true; await u.sync.write(du).catch(() => null); u.st.fail = false; u.st.calls.length = 0;
    await u.sync.write(du);
    check('0.36.7 (C02) a failed write of the person\'s own view, or of a board keeping its data in the person\'s own store, is written again next time', writes(st).join() === 'frontend/set_user_data' && writes(u.st).join() === 'frontend/set_user_data', [writes(st), writes(u.st)]);
  }
  const home = () => ({ data: { functions: ['f1', 'f2', 'f3'], layouts: { f1: { nodes: { a: { x: 1, y: 1 } } }, f2: { nodes: {} }, f3: { nodes: {} } } }, revs: { f1: 1, f2: 1, f3: 1 } });
  {
    const { st, sync, d } = await up(home());
    d.layouts.f1.nodes.a.x = 2;
    st.fail = true; await sync.write(d).catch(() => null); st.fail = false;
    st.do([{ op: 'layout', label: 'f3', to: { nodes: { theirs: { x: 9, y: 9 } } } }, { op: 'function', label: 'theirs', to: 'in' }]);
    await sync.takeRemote(d);
    check('0.36.7 (C02) after a save that failed, another board\'s saves are still taken in (its function, its layout); this board\'s unsaved change stays', d.functions.includes('theirs') && !!d.layouts.f3.nodes.theirs && d.layouts.f1.nodes.a.x === 2, { fns: d.functions, f3: d.layouts.f3, f1: d.layouts.f1 });
  }
  {
    const { st, sync, d } = await up(home());
    d.functions = ['f1', 'f2', 'f3', 'mine'];
    st.fail = true; await sync.write(d).catch(() => null); st.fail = false;
    st.do([{ op: 'function', label: 'f2', to: 'out' }]);   // another board hides f2 meanwhile
    await sync.write(d);
    check('0.36.7 (C02) after a save that failed, the next one says only what this board did: a function hidden elsewhere stays hidden', JSON.stringify(st.data.functions) === '["f1","f3","mine"]' && JSON.stringify(d.functions) === '["f1","f3","mine"]', st.data.functions);
  }
  {
    // (0.37.1, a third review: 09) the list changed again while it was on its way: the next save has the later change too
    const { st, sync, d } = await up({ data: { functions: [], layouts: {} }, revs: {} });
    st.do([{ op: 'function', label: 'B', to: 'in' }]);
    let go; st.gate = new Promise((r) => { go = r; });
    d.functions.push('A');
    const w = sync.write(d);
    await new Promise(later); d.functions.push('C'); go(); st.gate = null; await w;
    await sync.write(d);
    check('0.37.1 a third review (09): the list changed again while it was being written: the other board\'s B and this board\'s later C are both kept', st.data.functions.slice().sort().join() === 'A,B,C' && d.functions.slice().sort().join() === 'A,B,C', { stored: st.data.functions, d: d.functions });
  }
  {
    // (0.37.1b5) another board's list read while this board's own is being written (the read asked before the write
    // went): this board's list isn't swapped for the older one, here or on the next save
    const { st, sync, d } = await up({ data: { functions: ['garage'], layouts: {} } });
    let go; st.gate = new Promise((r) => { go = r; });
    d.functions = ['garage', 'porch'];
    const w = sync.write(d);
    await new Promise(later);
    await sync.takeRemote(d);
    go(); st.gate = null; await w;
    const shown = d.functions.join();
    await sync.write(d);
    check('0.37.1b5 the functions list being written isn\'t replaced by an older one read meanwhile (as a layout isn\'t)', shown === 'garage,porch' && st.data.functions.join() === 'garage,porch' && !sync.flying.has('fns'), { shown, stored: st.data.functions });
  }
})();

// ---------- 0.38.0rc21 (an outside bug hunt of the whole repository): a first board is moved only into an empty store and only
// called moved when it was; a checks read that failed isn't "none"; a stored check this board can't read stays as it was stored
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
  const row = (id, steps, expect) => chk(id, id, { steps: steps || [{ op: 'next' }], expect: [{ k: 'state', id: 'light.x', state: 'on' }].concat(expect || []) });
  {
    const { st, sync } = pretend({ checks: { garage: [row('first')] } });
    let fails = 2;
    st.failOn = (m) => m.type === 'functions_board/checks' && fails-- > 0;
    const d = (await sync.load()).data, unread = sync.unread, none = Object.keys(d.checks).length;
    const ok = await sync.checksRead(d);
    check('0.38.0rc21 saved checks that couldn\u2019t be read are not read, never none; read again, they are there', unread === true && none === 0 && ok === true && sync.unread === false && d.checks.garage[0].id === 'first', { unread, none, d });
  }
  {
    const future = row('later', [{ op: 'future', x: 1 }]), mixed = row('mixed', [{ op: 'next' }, { op: 'future' }]);
    const { st, sync, d } = await up({ checks: { garage: [future, mixed] } });
    const shown = d.checks.garage.map((c) => c.id).join();
    await sync.change(d, [{ op: 'check', label: 'garage', id: 'new', to: row('new') }]);
    check('0.38.0rc21 a stored check this board can\u2019t read stays as it was stored, whatever is saved beside it', shown === 'mixed' && sync.hidden('garage') === 1 && JSON.stringify(st.checks.garage) === JSON.stringify([future, mixed, row('new')]), st.checks.garage);
    check('0.39.0b9 ... and those it can\u2019t read whole are named, for what isn\u2019t to be rewritten', sync.partly('garage').map((x) => x.id).join() === 'later,mixed' && /"future"/.test(sync.partly('garage')[0].text), sync.partly('garage'));
    await sync.change(d, [{ op: 'check', label: 'garage', id: 'mixed', to: d.checks.garage[0] }]);
    check('0.39.0b9 one saved as it shows is as it was stored: nothing of it is lost', JSON.stringify(st.checks.garage[1]) === JSON.stringify(mixed), st.checks.garage[1]);
  }
  // a check with something a newer board expects of it, edited on this one: that goes back with it, and is no reason not to
  // save it. One with a step this board doesn't know can't be: where it went isn't known any more
  // (0.39.0b4) the same for a kind this board knows with a part it doesn't (a newer board gave its kind one more): it is not
  // read as if that part weren't there, which would judge it on half of what it says
  {
    const late = { k: 'of_a_newer_board', id: 'light.x', minutes: 7 }, more = { k: 'atmost', id: 'light.x', is: 'on', secs: 60, unless: 'input_boolean.away' };
    const { st, sync, d } = await up({ checks: { garage: [row('a', null, [late]), row('b', [{ op: 'set', id: 'light.x', state: 'on', after: 5 }, { op: 'next' }]), row('c', null, [more]), row('d')] } });
    const shown = d.checks.garage.map((c) => [c.id, c.expect.length, c.steps.length, (c.cut || []).join()].join(':')).join(' '), n = ['a', 'b', 'c', 'd'].map((id) => sync.later('garage', id));
    check('0.39.0b4 a rule or a step with a part this board doesn\u2019t know isn\u2019t read without it: left out, and the check marked', shown === 'a:1:1:unknown b:1:1:unknown c:1:1:unknown d:1:1:', shown);
    check('... what a newer board expects of a check is counted, where that is all this board can\u2019t read of it', n.join() === '1,0,1,0', n);
    await sync.change(d, ['a', 'c'].map((id) => ({ op: 'check', label: 'garage', id, to: { ...d.checks.garage.find((c) => c.id === id), name: 'renamed' } })));
    const [a, b, c] = st.checks.garage;
    check('a check edited here keeps what a newer board expects of it, as it was, and is whole again', a.name === 'renamed' && JSON.stringify(a.expect[1]) === JSON.stringify(late) && !a.cut && c.name === 'renamed' && JSON.stringify(c.expect[1]) === JSON.stringify(more) && !c.cut, [a, c]);
    check('... and the one not touched is as it was stored', JSON.stringify(b.steps[0]) === '{"op":"set","id":"light.x","state":"on","after":5}', b);
  }
})();
