// Snapshots of the whole home (0.22.0, class HomeSnapshots in lib/homesnap.js): what the board reads and sends,
// in parts, and the write gateway's hook before the first write. Run: node --test tests/homesnap.test.js
const { HomeSnapshots, snapParts, SNAP_AT_ONCE, SNAP_REUSE_MS, SNAP_RETRY_MS, SNAP_REFRESH_MS } = require('./lib/board-lib');
const { check } = require('./lib/check');

// a Home Assistant with two automations (one from YAML, without a stored config), a script, a UI scene, a helper list
function pretend(o = {}) {
  const calls = [], kept = [];
  const answer = (kind, a) => {
    if (kind === 'ws') {
      const m = a[0];
      if (o.ws) { const own = o.ws(m); if (own !== undefined) return own; }
      if (m.type === 'automation/config') return m.entity_id === 'automation.yaml_one' ? null : { config: { id: '1001', alias: 'Garage left open' } };
      if (m.type === 'script/config') return { config: { alias: 'Morning', sequence: [] } };
      if (m.type === 'input_boolean/list') return [{ id: 'guest_mode', name: 'Guest mode' }];
      if (/\/list$/.test(m.type)) return null;
      if (m.type === 'functions_board/snapshot_part') { if (o.failPart) throw Object.assign(new Error('the store is full'), { code: 'too_large' }); return { token: m.token || 'T1' }; }
      if (m.type === 'functions_board/snapshot_take' && o.failTake && o.failTake(m)) throw Object.assign(new Error('no room'), { code: 'too_large' });
      if (m.type === 'functions_board/snapshot_take') { const id = 's' + (kept.length + 1); kept.push(id); return { snapshot: { id, reason: m.reason, cause: m.what || '' }, stored: true }; }
      if (m.type === 'functions_board/snapshot_delete') { if (kept.includes(m.snapshot_id)) kept.splice(kept.indexOf(m.snapshot_id), 1); return { deleted: m.snapshot_id }; }
      // (what is kept: the ids taken and not deleted; a test may make the list unreadable)
      if (m.type === 'functions_board/snapshots') { if (o.failList && o.failList()) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' }); return { snapshots: kept.map((id) => ({ id })) }; }
      if (m.type === 'functions_board/snapshot_settings') return { policy: { keep_open: m.keep_open || 5, keep_write: m.keep_write || 20 }, pruned: 0 };
    }
    if (kind === 'api') {
      if (o.failApi && o.failApi(a[1])) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' });
      // (0.37.1) a test's own answer for a path (undefined: the usual one)
      const own = o.api ? o.api(a[1]) : undefined;
      if (own !== undefined) return own;
      if (a[1].startsWith('config/scene/config/')) return { id: 'evening', name: 'Evening', entities: {} };
      if (a[1] === 'config/automation/config/1001') return { id: '1001', alias: 'Garage left open' };
      if (a[1] === 'config/script/config/morning') return { alias: 'Morning', sequence: [] };
      // set up in YAML: no stored config (Home Assistant answers 404)
      throw { error: 'Response error: 404', status_code: 404, body: { message: 'Resource not found' } };
    }
    if (kind === 'ws' && a[0].type === 'functions_board/snapshot_current') return { items: { 'label:garage': { name: 'Garage' } } };
    return null;
  };
  const live = { n: 0, max: 0 };
  const go = (kind, a) => {
    calls.push({ kind, a });
    live.n++; live.max = Math.max(live.max, live.n);
    return new Promise((res) => setTimeout(res, o.slow ? 2 : 0)).then(() => { live.n--; return answer(kind, a); });
  };
  const link = { ask: (m, op) => go('ws', [m, op]), api: (...a) => go('api', a) };
  const ents = [
    { entity_id: 'automation.garage_left_open', platform: 'automation', unique_id: '1001' },
    { entity_id: 'automation.yaml_one', platform: 'automation', unique_id: 'y1' },
    { entity_id: 'script.morning', platform: 'script', unique_id: 'morning' },
    { entity_id: 'scene.evening', platform: 'homeassistant', unique_id: 'evening' },
    { entity_id: 'light.kitchen', platform: 'hue' },
    { entity_id: 'script.left_over', platform: 'script', unique_id: 'left_over' },
  ].concat(o.extra || []).concat(Array.from({ length: o.many || 0 }, (_, i) => ({ entity_id: 'automation.a' + i, platform: 'automation', unique_id: 'a' + i })));
  const clock = { t: 1000 };
  return { calls, live, clock, kept, snaps: new HomeSnapshots(link, Object.assign({ ok: () => o.ok !== false, entities: () => ents, loaded: (id) => id !== 'script.left_over' && !(o.notLoaded || []).includes(id), now: () => clock.t }, o.state ? { state: o.state, probe: o.probe } : {})) };
}
const refused = async (p) => { try { await p; return null; } catch (e) { return e; } };

(async () => {
  // ---- parts
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['script:script.s' + i, { cfg: 'x'.repeat(100) }]));
  const parts = snapParts(many, 1000);
  check('snapParts: none past its size, every item once, in order', parts.length > 3 && parts.every((p) => JSON.stringify(p).length <= 1200) && parts.flatMap((p) => Object.keys(p)).join() === Object.keys(many).join(), parts.length);
  check('snapParts: one item larger than a part still goes, alone', snapParts({ a: { x: 'y'.repeat(5000) }, b: { x: 1 } }, 1000).length === 2, null);

  // ---- what the board reads
  {
    const { snaps, calls } = pretend();
    const items = await snaps.gather();
    check('gather: a UI automation, script and scene with their configs, and the UI helpers', Object.keys(items).join() === 'automation:automation.garage_left_open,helper:input_boolean:guest_mode,scene:scene.evening,script:script.morning', Object.keys(items));
    check('... an automation with no stored config (set up in YAML) is left out; other entities aren\'t read', !('automation:automation.yaml_one' in items) && !calls.some((c) => JSON.stringify(c.a).includes('light.kitchen')), null);
    check('... nor one in the registry that Home Assistant hasn\'t loaded (it has no config to read)', !calls.some((c) => JSON.stringify(c.a).includes('left_over')), null);
    check('... each item says what it is and its id', items['automation:automation.garage_left_open'].id === '1001' && items['script:script.morning'].id === 'morning' && items['helper:input_boolean:guest_mode'].cfg.name === 'Guest mode' && !('id' in items['helper:input_boolean:guest_mode'].cfg), items);
    check('... it only reads: nothing but lists and Home Assistant\'s GETs', calls.every((c) => (c.kind === 'ws' && /\/list$/.test(c.a[0].type)) || (c.kind === 'api' && c.a[0] === 'GET')), calls.map((c) => c.a[0].type || c.a[0]));
    const now = await snaps.current();
    check('current: what the board reads and what the integration adds, nothing kept', now['label:garage'].name === 'Garage' && now['script:script.morning'] && !calls.some((c) => c.kind === 'ws' && /snapshot_(part|take)/.test(c.a[0].type)), Object.keys(now));
  }

  // ---- taking one
  {
    const { snaps, calls } = pretend();
    const r = await snaps.take('named', { name: 'Before', desc: 'why', cause: 'x' });
    const sent = calls.filter((c) => c.kind === 'ws' && /^functions_board\//.test(c.a[0].type)).map((c) => c.a[0]);
    check('take: the parts, then the snapshot with its token, reason, name and description', sent.length === 2 && sent[0].type === 'functions_board/snapshot_part' && sent[1].type === 'functions_board/snapshot_take' && sent[1].token === 'T1' && sent[1].reason === 'named' && sent[1].name === 'Before' && sent[1].desc === 'why', sent);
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
    const { snaps, calls, clock } = pretend({ failPart: true });
    const e = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('beforeWrite: a snapshot that can\'t be taken stops the write, in words', e && e.code === 'no_snapshot' && /could not be taken before changing anything: the store is full/.test(e.message), e && e.message);
    let before = calls.length;
    const e2 = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('... the writes right after it are refused for the same reason, without gathering the home again (0.22.2)', e2 && e2.code === 'no_snapshot' && calls.length === before, calls.length - before);
    clock.t += SNAP_RETRY_MS + 1000;
    before = calls.length;
    await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    check('... and it is tried again on a write after that', calls.length > before, null);
  }
  // ---- reading many at once (0.22.1): a pool kept full, never more than its size
  {
    const { snaps, live } = pretend({ many: 100, slow: true });
    await snaps.gather();
    check('gather: configs read through a pool of ' + SNAP_AT_ONCE + ', kept full', live.max === SNAP_AT_ONCE, live.max);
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
  // ---- parts counted in UTF-8 bytes (0.22.2), as the integration counts them
  {
    const wide = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['script:script.s' + i, { cfg: '\u00e9'.repeat(100) }]));
    const ps = snapParts(wide, 1000);
    check('snapParts: none past its size in UTF-8 bytes', ps.every((p) => Buffer.byteLength(JSON.stringify(p)) <= 1200) && ps.length >= 3, ps.map((p) => Buffer.byteLength(JSON.stringify(p))));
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
  // ---- (0.23.1, A01) a read that fails isn't taken as "not there"
  {
    let n = 0;
    const { snaps } = pretend({ failApi: (p) => p === 'config/automation/config/1001' && n++ === 0 });
    const items = await snaps.gather();
    check('gather: a read that fails once is tried again, and the item is there', !!items['automation:automation.garage_left_open'] && snaps.missed.length === 0, { keys: Object.keys(items), missed: snaps.missed });
  }
  {
    const { snaps } = pretend({ failApi: (p) => p === 'config/automation/config/1001' });
    await snaps.gather();
    check('gather: one failing twice is named in missed, not taken as absent', snaps.missed.length === 1, snaps.missed);
    const e = await refused(snaps.current());
    check('current: refused when a read failed (it would look gone, and Put back would write over it)', e && e.code === 'incomplete', e && e.message);
  }
  {
    const { snaps } = pretend();
    await snaps.gather();
    check('gather: no stored config (a 404) is not a failed read', snaps.missed.length === 0, snaps.missed);
  }
  {
    // (0.36.2, D01) a snapshot missing an automation never stands for a write: refused, nothing kept, the write refused
    const { snaps, calls } = pretend({ failApi: (p) => p === 'config/automation/config/1001' });
    const e = await refused(snaps.beforeWrite({ kind: 'automation.save' }));
    const sent = calls.map((c) => c.a[0] && c.a[0].type);
    check('D01 a snapshot that couldn\'t read an automation: refused, so the write is refused (no_snapshot), and nothing was kept',
      e && e.code === 'no_snapshot' && e.cause && e.cause.code === 'incomplete' && !sent.includes('functions_board/snapshot_take'), { e: e && e.message, sent });
    const e2 = await refused(snaps.take('named', { name: 'x' }));
    check('D01 ... a named one too', e2 && e2.code === 'incomplete', e2 && e2.message);
  }
  // ---- 0.37.1 (N47): the edges of reading a whole home
  {
    // one switched off in Home Assistant's registry: no state, its config in the file all the same
    const off = { entity_id: 'automation.switched_off', platform: 'automation', unique_id: 'off1', disabled_by: 'user' };
    const { snaps } = pretend({ extra: [off], notLoaded: ['automation.switched_off'], api: (p) => (p === 'config/automation/config/off1' ? { id: 'off1', alias: 'Switched off' } : undefined) });
    const items = await snaps.gather();
    check('N47 an automation switched off in the registry (no state) is read too: its config is in the file, and a put-back may write it', !!items['automation:automation.switched_off'] && items['automation:automation.switched_off'].cfg.alias === 'Switched off' && !items['script:script.left_over'], Object.keys(items));
  }
  {
    // an answer that isn't the shape asked for is a read that failed, not "there, with nothing in it"
    const a = pretend({ api: (p) => (p === 'config/automation/config/1001' ? ['not', 'a', 'config'] : undefined) });
    await a.snaps.gather();
    const e = await refused(a.snaps.take('named', { name: 'x' }));
    check('N47 a config that comes back as something else than a config: a read that failed (named, and no snapshot is taken on it)', a.snaps.missed.join() === 'automation.garage_left_open' && e && e.code === 'incomplete', { missed: a.snaps.missed, e: e && e.code });
    const b = pretend({ ws: (m) => (m.type === 'timer/list' ? { not: 'a list' } : undefined) });
    await b.snaps.gather();
    check('N47 a helper list that isn\'t a list: the same', b.snaps.missed.join() === 'timer helpers', b.snaps.missed);
    const c = pretend({ ws: (m) => (m.type === 'timer/list' ? [{ id: 't1', name: 'T' }, { name: 'no id' }] : undefined) });
    const items = await c.snaps.gather();
    check('N47 ... nor one with a helper that has no id (it was left out without a word, and the rest kept)', c.snaps.missed.join() === 'timer helpers' && !items['helper:timer:t1'], { missed: c.snaps.missed, keys: Object.keys(items).filter((k) => k.startsWith('helper:timer')) });
  }
  {
    // two reads at once: what one missed isn't the other's
    let bad = 0;
    for (let i = 0; i < 20; i++) {
      let n = 0;
      const { snaps } = pretend({ slow: i % 2 === 0, failApi: (p) => p === 'config/automation/config/1001' && (n++ === 0 || n === 3) });
      // the first asks for it twice (the read, then again) and misses both times only when its calls are the 1st and 3rd
      const [x, y] = await Promise.all([snaps.current().then(() => 'ok', (e) => e.code), snaps.current().then(() => 'ok', (e) => e.code)]);
      if (!['ok', 'incomplete'].includes(x) || !['ok', 'incomplete'].includes(y)) bad++;
      if (x === 'ok' && y === 'ok' && n < 4) bad++;
    }
    check('N47 two reads of what is there now, at once: each answers for what it read itself', bad === 0, bad);
  }
  {
    // a change heard while it is being read: read once more, so the snapshot isn't half of each
    let alias = 'Before the edit', reads = 0, s2 = null;
    const made = pretend({ api: (p) => { if (p !== 'config/automation/config/1001') return undefined; const v = { id: '1001', alias }; if (reads++ === 0) { alias = 'After the edit'; s2.heard(); } return v; } });
    s2 = made.snaps;
    await s2.take('named', { name: 'x' });
    const part = made.calls.filter((c) => c.kind === 'ws' && c.a[0].type === 'functions_board/snapshot_part').map((c) => c.a[0].items).reduce((a, b) => Object.assign(a, b), {});
    check('N47 a change heard while a snapshot is read: it is read once more, and holds what is there after', reads === 2 && part['automation:automation.garage_left_open'].cfg.alias === 'After the edit', { reads, alias: (part['automation:automation.garage_left_open'] || {}).cfg });
    reads = 0; alias = 'Quiet';
    const quiet = pretend({ api: (p) => (p === 'config/automation/config/1001' ? (reads++, { id: '1001', alias }) : undefined) });
    await quiet.snaps.take('named', { name: 'y' });
    check('N47 ... and with nothing heard, it is read once', reads === 1, reads);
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
    const bad = pretend({ state: () => 'yes', failApi: (p) => p === 'config/automation/config/1001' });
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
