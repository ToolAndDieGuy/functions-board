// Snapshots of the whole home (0.22.0, class HomeSnapshots in lib/homesnap.js): asking the integration for one, and
// the write gateway's hook before the first write. Since 0.38.0 the integration reads the home itself (what it reads
// is held by tests/backend/test_snapshots.py and test_switching.py); nothing of the home is read or sent from here.
// Run: node --test tests/homesnap.test.js
const { HomeSnapshots, SNAP_REUSE_MS, SNAP_RETRY_MS, SNAP_REFRESH_MS } = require('./lib/board-lib');
const { check } = require('./lib/check');

// an integration that takes and keeps snapshots (o: how it goes wrong)
function pretend(o = {}) {
  const calls = [], kept = [];
  const answer = (kind, a) => {
    if (kind === 'ws') {
      const m = a[0];
      if (o.ws) { const own = o.ws(m); if (own !== undefined) return own; }
      if (m.type === 'functions_board/snapshot_take' && o.short) throw Object.assign(new Error('1 item couldn\'t be read from Home Assistant just now (automation.garage_left_open)'), { code: 'incomplete' });
      if (m.type === 'functions_board/snapshot_take' && o.failStore) throw Object.assign(new Error('the store is full'), { code: 'too_large' });
      if (m.type === 'functions_board/snapshot_take' && o.failTake && o.failTake(m)) throw Object.assign(new Error('no room'), { code: 'too_large' });
      if (m.type === 'functions_board/snapshot_take') { const id = 's' + (kept.length + 1); kept.push(id); return { snapshot: { id, reason: m.reason, cause: m.what || '' }, stored: true }; }
      if (m.type === 'functions_board/snapshot_delete') { if (kept.includes(m.snapshot_id)) kept.splice(kept.indexOf(m.snapshot_id), 1); return { deleted: m.snapshot_id }; }
      // (what is kept: the ids taken and not deleted; a test may make the list unreadable)
      if (m.type === 'functions_board/snapshots') { if (o.failList && o.failList()) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' }); return { snapshots: kept.map((id) => ({ id })) }; }
      if (m.type === 'functions_board/snapshot_settings') return { policy: { keep_open: m.keep_open || 5, keep_write: m.keep_write || 20 }, pruned: 0 };
    }
    if (kind === 'ws' && a[0].type === 'functions_board/snapshot_current' && o.short) throw Object.assign(new Error('1 item couldn\'t be read from Home Assistant just now (automation.garage_left_open)'), { code: 'incomplete' });
    if (kind === 'ws' && a[0].type === 'functions_board/snapshot_current' && o.current) return o.current();
    if (kind === 'ws' && a[0].type === 'functions_board/snapshot_current') return { items: { 'label:garage': { name: 'Garage' }, 'script:script.morning': { dom: 'script', entity_id: 'script.morning', id: 'morning', cfg: { alias: 'Morning', sequence: [] } } } };
    return null;
  };
  const live = { n: 0, max: 0 };
  const go = (kind, a) => {
    calls.push({ kind, a });
    live.n++; live.max = Math.max(live.max, live.n);
    return new Promise((res) => setTimeout(res, o.slow ? 2 : 0)).then(() => { live.n--; return answer(kind, a); });
  };
  const link = { ask: (m, op) => go('ws', [m, op]), api: (...a) => go('api', a) };
  const clock = { t: 1000 };
  return { calls, live, clock, kept, snaps: new HomeSnapshots(link, Object.assign({ ok: () => o.ok !== false, now: () => clock.t }, o.state ? { state: o.state, probe: o.probe } : {})) };
}
const refused = async (p) => { try { await p; return null; } catch (e) { return e; } };

(async () => {
  // ---- what's there now, and taking one: the integration reads the home; the board only asks
  {
    const { snaps, calls } = pretend();
    const now = await snaps.current();
    check('current: what the integration reads now, asked once; nothing is kept, and nothing of the home is read from here', now['label:garage'].name === 'Garage' && !!now['script:script.morning'] && calls.length === 1 && calls[0].kind === 'ws' && calls[0].a[0].type === 'functions_board/snapshot_current' && Object.keys(calls[0].a[0]).join() === 'type', calls.map((c) => c.a[0]));
    const short = pretend({ short: true });
    const e = await refused(short.snaps.current());
    check('current: refused when the integration couldn\'t read something (it would look gone, and Put back would write over it)', e && e.code === 'incomplete', e && e.message);
    let bad = 0;
    for (const answer of [null, {}, { items: null }, { items: [] }, { items: 'x' }]) { const none = pretend({ current: () => answer }); const e2 = await refused(none.snaps.current()); if (!e2 || e2.code !== 'incomplete') bad++; }
    check('current: an answer with no items in it is no answer (never "nothing is there")', bad === 0, bad);
  }
  {
    const { snaps, calls } = pretend();
    const r = await snaps.take('named', { name: 'Before', desc: 'why', cause: 'x' });
    const sent = calls.map((c) => c.a[0]);
    check('take: one question, with its reason, name, description and cause; nothing of the home is sent', sent.length === 1 && calls[0].kind === 'ws' && sent[0].type === 'functions_board/snapshot_take' && Object.keys(sent[0]).sort().join() === 'desc,name,reason,type,what' && sent[0].reason === 'named' && sent[0].name === 'Before' && sent[0].desc === 'why' && sent[0].what === 'x', sent);
    check('... and it is the newest the board knows', snaps.last === r && r.snapshot.id === 's1', r);
  }

  // ---- before the first write
  {
    const { snaps, calls } = pretend();
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    await Promise.all([snaps.beforeWrite({ kind: 'label.create' }), snaps.beforeWrite({ kind: 'entity.update' })]);
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('beforeWrite: one snapshot for the session\'s first writes, however many come at once', takes() === 1, takes());
    check('... named by the first write\'s kind', calls.find((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').a[0].what === 'label.create', null);
  }
  {
    const { snaps, calls, clock } = pretend({ failStore: true });
    const e = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('beforeWrite: a snapshot that can\'t be taken stops the write, in words', e && e.code === 'no_snapshot' && /could not be taken before changing anything: the store is full/.test(e.message), e && e.message);
    let before = calls.length;
    const e2 = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('... the writes right after it are refused for the same reason, without asking for it again (0.22.2)', e2 && e2.code === 'no_snapshot' && calls.length === before, calls.length - before);
    clock.t += SNAP_RETRY_MS + 1000;
    before = calls.length;
    await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('... and it is tried again on a write after that', calls.length > before, null);
  }
  // ---- the snapshot on opening stands for the first write (0.22.1)
  const reasons = (calls) => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').map((c) => c.a[0].reason);
  {
    const { snaps, calls } = pretend({ slow: true });
    const open = snaps.opened();
    const w = await snaps.beforeWrite({ kind: 'label.create' });
    check('opened: a write asked while it\'s taken waits for it, and no other is taken', reasons(calls).join() === 'open' && w === await open, reasons(calls));
    check('... asked again, it is the same snapshot', snaps.opened() === open, null);
  }
  {
    const { snaps, calls, clock } = pretend();
    await snaps.opened();
    clock.t += SNAP_REUSE_MS - 1000;
    await snaps.beforeWrite({ kind: 'label.create' });
    check('opened: done and recent, nothing heard since: the first write uses it', reasons(calls).join() === 'open', reasons(calls));
  }
  {
    const { snaps, calls } = pretend({ slow: true });
    const open = snaps.opened();
    snaps.heard();
    await open;
    await snaps.beforeWrite({ kind: 'label.create' });
    check('opened: a change heard after it began: the first write takes its own', reasons(calls).join() === 'open,write', reasons(calls));
  }
  // (0.37.1, a third review: 20) the opening snapshot, gone from what is kept (another board deleted it, or it was let
  // go to make room) or with a list that can't be read: the first write takes one of now
  for (const how of ['gone', 'unread']) {
    let fail = false;
    const { snaps, calls, kept } = pretend({ failList: () => fail });
    await snaps.opened();
    if (how === 'gone') kept.splice(0, kept.length); else fail = true;
    await snaps.beforeWrite({ kind: 'label.create' }).catch(() => {});
    check(`0.37.1 a third review (20): the opening snapshot ${how === 'gone' ? 'deleted elsewhere' : 'with a list that couldn\'t be read'}: the first write takes its own (it stood on one that wasn't kept)`, reasons(calls).join() === 'open,write', reasons(calls));
  }
  {
    const { snaps, calls, clock } = pretend();
    await snaps.opened();
    clock.t += SNAP_REUSE_MS + 1000;
    await snaps.beforeWrite({ kind: 'label.create' });
    check('opened: too old: the first write takes its own', reasons(calls).join() === 'open,write', reasons(calls));
  }
  {
    const { snaps, calls } = pretend({ failTake: (m) => m.reason === 'open' });
    await refused(snaps.opened());
    await snaps.beforeWrite({ kind: 'label.create' });
    check('opened: one that failed: the first write takes its own', reasons(calls).join() === 'open,write', reasons(calls));
  }
  {
    const { snaps, calls } = pretend();
    await snaps.beforeWrite({ kind: 'label.create' });
    const r = await snaps.opened();
    check('opened: after the first write took one, none is taken on opening', reasons(calls).join() === 'write' && r, reasons(calls));
  }
  // ---- a snapshot of now taken on purpose (before putting one back) stands for the first write (0.22.2)
  {
    const { snaps, calls } = pretend();
    await snaps.takeNow('restore');
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('takeNow: the writes after it don\'t take another', reasons(calls).join() === 'write', reasons(calls));
  }
  {
    const { snaps, calls } = pretend({ ok: false });
    const r = await snaps.beforeWrite({ kind: 'automation.save' });
    check('beforeWrite: without an integration that keeps snapshots, nothing is asked', r === null && calls.length === 0, calls.length);
  }
  // ---- delete and retention settings (0.23.0)
  {
    const { snaps, calls } = pretend();
    const del = await snaps.delete('s1');
    const rd = await snaps.settings();
    const wr = await snaps.settings({ keep_open: 3, keep_write: 10 });
    const sent = calls.map((c) => c.a[0]);
    check('0.23.0 delete: sends functions_board/snapshot_delete with snapshot_id', del.deleted === 's1' && sent[0].type === 'functions_board/snapshot_delete' && sent[0].snapshot_id === 's1', { del, msg: sent[0] });
    check('0.23.0 settings: reads with no counts and writes keep_open/keep_write when given', rd.policy.keep_open === 5 && !('keep_open' in sent[1]) && wr.policy.keep_open === 3 && wr.policy.keep_write === 10 && sent[2].keep_open === 3 && sent[2].keep_write === 10, { rd, wr, sent: sent.slice(1) });
  }
  {
    // (0.36.2, D01) a snapshot missing an automation never stands for a write: the integration refuses it, nothing is
    // kept, and the write is refused
    const { snaps, kept } = pretend({ short: true });
    const e = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('D01 a snapshot that couldn\'t read an automation: refused, so the write is refused (no_snapshot), and nothing was kept',
      e && e.code === 'no_snapshot' && e.cause && e.cause.code === 'incomplete' && /automation\.garage_left_open/.test(e.message) && kept.length === 0, { e: e && e.message, kept });
    const e2 = await refused(snaps.take('named', { name: 'x' }));
    check('D01 ... a named one too', e2 && e2.code === 'incomplete', e2 && e2.message);
  }
  {
    // what a snapshot is of: nothing heard to change since it was asked for. A change heard while the integration
    // reads means it isn't "of now" any more, and the next batch takes its own
    let s2 = null;
    const made = pretend({ failTake: () => { s2.heard(); return false; } });
    s2 = made.snaps;
    await s2.take('write', { cause: 'x' });
    const n = made.kept.length;
    await s2.fresh('version.restore');
    check('a change heard while a snapshot is taken: it doesn\'t stand for the next batch, which takes one of now', n === 1 && made.kept.length === 2, { n, kept: made.kept });
    const quiet = pretend();
    await quiet.snaps.take('write', { cause: 'x' });
    await quiet.snaps.fresh('version.restore');
    check('... and with nothing heard, it stands', quiet.kept.length === 1, quiet.kept);
  }
  // ---- 0.37.1 (N09): a recovery point before a big batch
  {
    const { snaps, calls } = pretend({ state: () => 'yes' });
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    const a = await snaps.fresh('replace');
    check('N09 fresh: with none taken, one is taken now (and when)', takes() === 1 && a && a.kept === false && a.at === 1000, { a, takes: takes() });
    const b = await snaps.fresh('replace');
    check('N09 fresh: nothing heard to change since, the newest stands (however young)', takes() === 1 && b.kept === true && b.at === 1000, b);
    snaps.heard();
    const c = await snaps.fresh('version.restore');
    check('N09 fresh: anything heard since, another is taken, however young the last (the session\'s first no longer stands for it)', takes() === 2 && c.kept === false, { c, takes: takes() });
    const last = calls.filter((x) => x.kind === 'ws' && x.a[0].type === 'functions_board/snapshot_take').pop().a[0];
    check('N09 ... with its cause', last.reason === 'write' && last.what === 'version.restore', last);
  }
  // ---- 0.37.1, a second review of the release (B5): the snapshot a change stands on, deleted or let go, is taken again;
  // one heard to change while its list is read doesn't stand; two batches at once share one new snapshot
  {
    const { snaps, calls, clock, kept } = pretend();
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    await snaps.beforeWrite({ kind: 'automation.save' });
    await snaps.delete(kept[kept.length - 1]);
    snaps.heard(); clock.t += 60 * 60 * 1000;
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('B5 the snapshot the session\'s changes stood on, deleted here: the next change takes one of now (it kept standing on the deleted one)', takes() === 2, takes());
    kept.splice(0, kept.length);
    clock.t += 6 * 60 * 1000;
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('B5 ... deleted on another board or let go: looked at once in a while, and taken again', takes() === 3, takes());
    clock.t += 60 * 1000;
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('B5 ... still kept: nothing more is taken, and the list isn\'t asked at every change', takes() === 3 && calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshots').length === 1, takes());
  }
  {
    let during = null;
    const { snaps, calls } = pretend({ state: () => 'yes', ws: (m) => { if (m.type === 'functions_board/snapshots' && during) { during(); during = null; } return undefined; } });
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    await snaps.fresh('replace');
    during = () => snaps.heard();
    const a = await snaps.fresh('replace');
    check('B5 fresh: a change heard while it is looked up in the list: another is taken (it stood, of before the change)', takes() === 2 && a.kept === false, { a, takes: takes() });
    snaps.heard();
    const [x, y] = await Promise.all([snaps.fresh('replace'), snaps.fresh('version.restore')]);
    check('B5 fresh: two batches at once share one new snapshot', takes() === 3 && x.at === y.at, { x, y, takes: takes() });
  }
  // ---- 0.37.1, a review of the release (R8): the newest stands only while it is still kept
  {
    let failList = false;
    const { snaps, calls, kept } = pretend({ state: () => 'yes', failList: () => failList });
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    await snaps.fresh('replace');
    await snaps.delete(kept[kept.length - 1]);
    const a = await snaps.fresh('replace');
    check('R8 fresh: the newest deleted here, another is taken (it stood: kept, with none there)', takes() === 2 && a.kept === false, { a, takes: takes() });
    kept.splice(0, kept.length);
    const b = await snaps.fresh('replace');
    check('R8 fresh: deleted on another board (or let go to make room), another is taken', takes() === 3 && b.kept === false, { b, takes: takes() });
    const c = await snaps.fresh('replace');
    check('R8 fresh: still kept, nothing heard since: it stands, and nothing more is taken', takes() === 3 && c.kept === true, { c, takes: takes() });
    failList = true;
    const d = await snaps.fresh('replace');
    check('R8 fresh: whether it is still kept can\'t be read: another is taken', takes() === 4 && d.kept === false, { d, takes: takes() });
  }
  {
    const none = pretend({ state: () => 'no' });
    check('N09 fresh: where no snapshots are kept, none (and the batch goes on)', (await none.snaps.fresh('replace')) === null);
    const bad = pretend({ state: () => 'yes', short: true });
    const e = await refused(bad.snaps.fresh('replace'));
    check('N09 fresh: one that can\'t be taken refuses the batch (no_snapshot)', e && e.code === 'no_snapshot', e && e.message);
    const unk = pretend({ state: () => 'unknown', probe: async () => 'unknown' });
    const e2 = await refused(unk.snaps.fresh('replace'));
    check('N09 fresh: not known whether one can be kept: refused', e2 && e2.code === 'no_snapshot', e2 && e2.message);
  }
  {
    // (0.36.2, D31) not known whether snapshots can be kept: asked again before the write; still not known, refused
    let asked = 0;
    const { snaps } = pretend({ state: () => 'unknown', probe: async () => { asked++; return 'unknown'; } });
    const e = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('D31 not known whether snapshots can be kept: asked again, and still not known, the write is refused', e && e.code === 'no_snapshot' && asked === 1, e && e.message);
    let st = 'unknown';
    const p2 = pretend({ state: () => st, probe: async () => { st = 'yes'; return 'yes'; } });
    const r = await p2.snaps.beforeWrite({ kind: 'automation.save' });
    check('D31 ... asked again and it can: the snapshot is taken', !!(r && r.snapshot), r);
    const p3 = pretend({ state: () => 'no' });
    check('D31 ... a Home Assistant that keeps none: no snapshot, the write goes on', (await p3.snaps.beforeWrite({ kind: 'x' })) === null, null);
  }
  // ---- 0.36.10 (S2) after the board heard nothing for a while, the next change takes a snapshot of now
  {
    const { snaps, calls } = pretend();
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    await snaps.beforeWrite({ kind: 'automation.save' });
    snaps.heard();
    await snaps.beforeWrite({ kind: 'automation.save' });
    const one = takes();
    snaps.rearm();
    await snaps.beforeWrite({ kind: 'label.create' });
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('0.36.10 (S2) heard nothing for a while (rearm): the next change takes a snapshot of now, once; a change heard alone doesn\'t', one === 1 && takes() === 2, { one, n: takes() });
    let release;
    const slow = pretend();
    const gate = new Promise((r) => { release = r; });
    const ask = slow.snaps.link.ask.bind(slow.snaps.link);
    slow.snaps.link.ask = async (m, o) => { if (m.type === 'functions_board/snapshot_take') await gate; return ask(m, o); };
    const first = slow.snaps.beforeWrite({ kind: 'automation.save' });
    slow.snaps.rearm();
    const second = slow.snaps.beforeWrite({ kind: 'automation.save' });
    release();
    await Promise.all([first, second]);
    const n = slow.calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    check('0.36.10 (S2) ... one still being taken is left to finish, and stands for the change asked meanwhile', n === 1, n);
  }
  // ---- 0.37.3 (N09) the session's snapshot is taken again once it is half an hour old and something changed since
  {
    const { snaps, calls, clock } = pretend();
    const takes = () => calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    await snaps.beforeWrite({ kind: 'automation.save' });
    clock.t += SNAP_REFRESH_MS + 1000;
    await snaps.beforeWrite({ kind: 'automation.save' });
    const quiet = takes();
    snaps.heard();
    clock.t += 60 * 1000;
    await snaps.beforeWrite({ kind: 'automation.save' });
    await snaps.beforeWrite({ kind: 'label.create' });
    const fresh = takes();
    snaps.heard();
    clock.t += 60 * 1000;
    await snaps.beforeWrite({ kind: 'automation.save' });
    check('0.37.3 N09 half an hour on, with nothing changed since: the snapshot stands (none taken)', quiet === 1, quiet);
    check('0.37.3 N09 ... with something changed since: the next change takes one of now, once, and it stands for the changes after it', fresh === 2 && takes() === 2, { fresh, n: takes() });
  }
  {
    // (0.37.1b5) the look at whether the snapshot a session stands on is still kept (every 5 minutes): a write asked
    // while it's made waits for it, and goes on that snapshot only if it is; before, it went on at once on one that
    // another board had deleted
    let gate = null;
    const { snaps, kept, clock, calls } = pretend({ ws: (m) => (m.type === 'functions_board/snapshots' && gate ? gate.then(() => ({ snapshots: kept.map((id) => ({ id })) })) : undefined) });
    const first = await snaps.beforeWrite({ kind: 'automation.save' });
    const firstId = first && (first.snapshot ? first.snapshot.id : first.id);
    clock.t += 6 * 60 * 1000;
    kept.splice(0, kept.length);
    let open;
    gate = new Promise((r) => { open = r; });
    const a = snaps.beforeWrite({ kind: 'automation.save' });
    await new Promise((r) => setTimeout(r, 5));
    let bDone = false;
    const b = snaps.beforeWrite({ kind: 'entity.update' }).then((x) => { bDone = true; return x; });
    await new Promise((r) => setTimeout(r, 5));
    const waited = !bDone;
    open(); gate = null;
    const [ra, rb] = await Promise.all([a, b]);
    const ida = ra && (ra.snapshot ? ra.snapshot.id : ra.id), idb = rb && (rb.snapshot ? rb.snapshot.id : rb.id);
    const looks = calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshots').length;
    const takes = calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_take').length;
    // (the one of now gets the first one's id back here: ids are counted from what is kept, and that was emptied)
    check('0.37.1b5 a write asked while the board looks whether its snapshot is still kept waits for the look, and both stand on one of now',
      waited && firstId === 's1' && takes === 2 && ra === rb && ida === idb && looks === 1, { waited, firstId, ida, idb, looks, takes });
  }
})();
