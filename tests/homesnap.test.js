// Snapshots of the whole home (0.22.0, class HomeSnapshots in lib/homesnap.js): what the board reads and sends,
// in parts, and the write gateway's hook before the first write. Run: node --test tests/homesnap.test.js
const { HomeSnapshots, snapParts, SNAP_AT_ONCE, SNAP_REUSE_MS, SNAP_RETRY_MS } = require('./lib/board-lib');
const { check } = require('./lib/check');

// a Home Assistant with two automations (one from YAML, without a stored config), a script, a UI scene, a helper list
function pretend(o = {}) {
  const calls = [];
  const answer = (kind, a) => {
    if (kind === 'ws') {
      const m = a[0];
      if (m.type === 'automation/config') return m.entity_id === 'automation.yaml_one' ? null : { config: { id: '1001', alias: 'Garage left open' } };
      if (m.type === 'script/config') return { config: { alias: 'Morning', sequence: [] } };
      if (m.type === 'input_boolean/list') return [{ id: 'guest_mode', name: 'Guest mode' }];
      if (/\/list$/.test(m.type)) return null;
      if (m.type === 'functions_board/snapshot_part') { if (o.failPart) throw Object.assign(new Error('the store is full'), { code: 'too_large' }); return { token: m.token || 'T1' }; }
      if (m.type === 'functions_board/snapshot_take' && o.failTake && o.failTake(m)) throw Object.assign(new Error('no room'), { code: 'too_large' });
      if (m.type === 'functions_board/snapshot_take') return { snapshot: { id: 's1', reason: m.reason, cause: m.what || '' }, stored: true };
      if (m.type === 'functions_board/snapshot_delete') return { deleted: m.snapshot_id };
      if (m.type === 'functions_board/snapshot_settings') return { policy: { keep_open: m.keep_open || 5, keep_write: m.keep_write || 20 }, pruned: 0 };
    }
    if (kind === 'api') {
      if (o.failApi && o.failApi(a[1])) throw Object.assign(new Error('no answer in 60 s'), { code: 'timeout' });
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
  ].concat(Array.from({ length: o.many || 0 }, (_, i) => ({ entity_id: 'automation.a' + i, platform: 'automation', unique_id: 'a' + i })));
  const clock = { t: 1000 };
  return { calls, live, clock, snaps: new HomeSnapshots(link, Object.assign({ ok: () => o.ok !== false, entities: () => ents, loaded: (id) => id !== 'script.left_over', now: () => clock.t }, o.state ? { state: o.state, probe: o.probe } : {})) };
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
})();
