// The snapshots page, and when a snapshot is taken.
const { test } = require('./fixtures');
const { session, fbq, until, suite, openFn, sleep } = require('./helpers');
const { imported, el } = require('./common');
const { check, done } = suite('board-snaps');

// 0.22.0 snapshots of the whole home: one a few seconds after the board opens, one before the first write of a
// session (the write waits for it), none for the writes after; a write whose snapshot can't be taken isn't sent
test('0.22.0 Snapshots: on opening, before the first write, and no write without one', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  // the import was the session's first write: a snapshot was taken before it, with what the board reads
  const first = (fake.snaps || [])[0];
  check('0.22.0 the import\'s first write waited for a snapshot, named by it', !!first && first.meta.reason === 'write' && first.meta.cause === 'label.create', (fake.snaps || []).map((x) => x.meta));
  check('0.22.0 ... with the automations\' and scripts\' configs (the test home\'s helpers are YAML: none made in the UI)', !!first && Object.keys(first.items).some((k) => k.startsWith('automation:automation.garage')) && Object.keys(first.items).some((k) => k.startsWith('script:')) && first.items['automation:automation.garage_left_open'].cfg.alias, first && Object.keys(first.items));
  // (0.22.1: the snapshot on opening is that one: none is asked again once the timer comes)
  const opened = await el(page, async (b) => { await b._snaps.opened(); return true; });
  check('0.22.1 a first write before the snapshot on opening: none is asked on opening after it', opened && !(fake.snapAsked || []).includes('open'), { asked: fake.snapAsked, kept: fake.snaps.map((x) => x.meta.reason) });
  fake.calls.length = 0;
  await el(page, async (b) => {
    await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' });
    await b._w.service('automation', 'turn_on', {}, { entity_id: 'automation.garage_left_open' });
  });
  const order = fake.calls.filter((c) => c.type === 'functions_board/snapshot_take' || c.kind === 'svc').map((c) => c.type ? 'snapshot:' + c.msg.reason : c.service);
  check('0.22.0 the session\'s later writes don\'t take another snapshot', order.join() === 'turn_off,turn_on', order);
  // a new session (the board put back on the page) whose snapshot can't be taken: its first write isn't sent
  fake.snapFail = true;
  fake.calls.length = 0;
  const r = await el(page, async (b) => {
    b._snaps._first = null;
    try { await b._w.service('automation', 'turn_off', {}, { entity_id: 'automation.garage_left_open' }); return 'sent'; } catch (e) { return e.code + ': ' + e.message; }
  });
  check('0.22.0 a write whose snapshot can\'t be taken isn\'t sent, and says why', /^no_snapshot: a snapshot could not be taken before changing anything: Snapshots are full/.test(r) && !fake.calls.some((c) => c.kind === 'svc'), { r, calls: fake.calls.map((c) => c.type || c.service) });
  fake.snapFail = false;
  await ctx.close();
});

// 0.22.1 the snapshot taken on opening the board stands for the first write when nothing was heard to change since:
// the first write doesn't wait for a second one
test('0.22.1 the snapshot on opening stands for the first write', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  const opened = await until(async () => ((fake.snapAsked || []).includes('open')) || null, 12000);
  check('0.22.0 a snapshot is asked for a few seconds after the board opens', !!opened, fake.snapAsked);
  await el(page, async (b) => { await b._snaps.opened(); });
  await el(page, (b) => b._fnModal(null));
  await fbq(page, '.modal input[name="name"]').fill('After opening');
  await fbq(page, '.modal [data-act="modal-save"]').click();
  await until(async () => fake.labels.some((l) => l.name === 'After opening') || null, 10000);
  check('0.22.1 the first write used the snapshot on opening: no other was asked', (fake.snapAsked || []).join() === 'open', fake.snapAsked);
  // a change heard since (another board or Home Assistant's editor): a new session's first write takes its own
  fake.snapAsked = [];
  await el(page, async (b) => { b._snaps._first = null; b._snaps.heard(); await b._w.registry('label', 'create', { name: 'Second' }); });
  check('0.22.1 ... with a change heard since, the first write takes its own', (fake.snapAsked || []).join() === 'write', fake.snapAsked);
  await ctx.close();
});

// 0.23.0 snapshots: three separate groups (Named, Before a change, On opening), Download as YAML in the row's ⋯
// menu, Delete on every row with a confirmation naming it, Retention settings with immediate pruning after
// confirmation, and refusal messages pointing to Delete
test('0.23.0 Snapshots (laid out again in 0.23.1): three groups, Delete asked in its row, how many to keep in the group, refusal pointing to Delete', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  page.allowFail = [/^functions_board\/snapshot_take$/];
  await openFn(page, /garage/i);
  // populate snapshots across all three categories: 1 named, 3 write, 3 open (each distinct so none dedupe)
  const now = Date.now() / 1000;
  fake.snaps = [
    { meta: { id: 'so1', at: now - 600, reason: 'open', name: '', desc: '', by: 'Test', print: 'o1', count: 2, kinds: {}, cause: '' }, items: { 'label:a': { name: 'A' } }, print: 'o1' },
    { meta: { id: 'so2', at: now - 500, reason: 'open', name: '', desc: '', by: 'Test', print: 'o2', count: 2, kinds: {}, cause: '' }, items: { 'label:b': { name: 'B' } }, print: 'o2' },
    { meta: { id: 'so3', at: now - 400, reason: 'open', name: '', desc: '', by: 'Test', print: 'o3', count: 2, kinds: {}, cause: '' }, items: { 'label:c': { name: 'C' } }, print: 'o3' },
    { meta: { id: 'sw1', at: now - 300, reason: 'write', name: '', desc: '', by: 'Test', print: 'w1', count: 2, kinds: {}, cause: 'label.create' }, items: { 'label:d': { name: 'D' } }, print: 'w1' },
    { meta: { id: 'sw2', at: now - 200, reason: 'write', name: '', desc: '', by: 'Test', print: 'w2', count: 2, kinds: {}, cause: 'automation.save' }, items: { 'label:e': { name: 'E' } }, print: 'w2' },
    { meta: { id: 'sn1', at: now - 100, reason: 'named', name: 'Before rewiring', desc: '', by: 'Test', print: 'n1', count: 60, kinds: { automation: 9, script: 2, scene: 1, helper: 3, entry: 1, entity: 40, label: 3, board: 1 }, cause: '' }, items: { 'label:f': { name: 'F' } }, print: 'n1' },
  ];
  await el(page, (b) => b._snapOpen());
  await fbq(page, '.snapdlg .snaplist section.snapgrp').first().waitFor({ timeout: 8000 });
  const groups = await el(page, (b) => [...b._$.page.querySelectorAll('.snaplist > section.snapgrp')].map((s) => ({
    key: s.dataset.key, head: s.querySelector('h4').textContent, rows: [...s.querySelectorAll('.fbrow')].map((r) => r.dataset.key),
  })));
  check('0.23.0 Snapshots dialog shows three separate groups in order: Named, Before a change, On opening',
    groups.map((g) => g.key).join() === 'named,write,open' && groups[0].rows.join() === 'sn1'
    && groups[1].rows.join() === 'sw2,sw1' && groups[2].rows.join() === 'so3,so2,so1', groups);
  // 0.23.1: what an automatic snapshot came before, in words (never the gateway's code)
  const subs = await el(page, (b) => [...b._$.page.querySelectorAll('.snaplist section[data-key="write"] .fbrs')].map((x) => x.textContent));
  check('0.23.1 Before a change rows say what they came before in words, not internal codes',
    subs.some((t) => /Before saving an automation/.test(t)) && subs.some((t) => /Before making a label/.test(t)) && !subs.some((t) => /\w\.\w/.test(t.split('·')[0])), subs);
  // (0.39.0b10) what one holds, by kind, beside its time: "60 items" said nothing of what it could put back
  const holds = await el(page, (b) => ['sn1', 'so1'].map((k) => b._$.page.querySelector(`.snaplist [data-key="${k}"] .fbrs`).textContent));
  check('0.39.0b10 a snapshot says what it holds, by kind; one from before that was kept says how much', /Holds 9 automations, 2 scripts, 1 scene, 4 helpers, names, areas and labels, /.test(holds[0]) && /2 items/.test(holds[1]), holds);
  // 0.23.1: each row: Put back… and a quiet delete icon; the red is only on the confirm
  const rowActs = await el(page, (b) => [...b._$.page.querySelectorAll('.fbrow[data-key="sn1"] [data-act]')].map((x) => x.dataset.act + ':' + [...x.classList].filter((c) => /fbb-/.test(c)).join('/')));
  check('0.23.1 a row has Put back… and a delete icon (not a red button)', rowActs.join() === 'snap-plan:fbb-text,snap-del:fbb-icon', rowActs);

  // Delete: asked in the row itself, naming it and saying it can't be undone; nothing goes before confirming
  await fbq(page, '.snapdlg [data-act="snap-del"][data-id="sn1"]').click();
  const ask = await el(page, (b) => { const r = b._$.page.querySelector('.fbrow.snapdel'); return r ? { key: r.dataset.key, text: r.textContent, focus: b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.act } : null; });
  check('0.23.0 Delete opens a confirmation that names the snapshot and says it can\'t be undone',
    ask && ask.key === 'sn1' && /Before rewiring/.test(ask.text) && /can't be undone/i.test(ask.text) && ask.focus === 'snap-del-go', ask);
  check('0.23.0 ... nothing is deleted before confirming', fake.snaps.some((x) => x.meta.id === 'sn1'));
  await fbq(page, '.snapdlg [data-act="snap-del-no"]').click();
  check('0.23.1 ... Cancel puts the row back as it was', (await fbq(page, '.snapdlg .fbrow.snapdel').count()) === 0 && fake.snaps.some((x) => x.meta.id === 'sn1'));
  await fbq(page, '.snapdlg [data-act="snap-del"][data-id="sn1"]').click();
  await fbq(page, '.snapdlg [data-act="snap-del-go"]').click();
  await until(async () => !fake.snaps.some((x) => x.meta.id === 'sn1') || null, 5000);
  await fbq(page, '.snapdlg .snaplist section[data-key="named"]').waitFor({ timeout: 5000 });
  await until(async () => ((await fbq(page, '.snapdlg .fbrow[data-key="sn1"]').count()) === 0) || null, 10000).catch(() => null);
  check('0.23.0 ... confirming deletes the snapshot and refreshes the list',
    !fake.snaps.some((x) => x.meta.id === 'sn1') && (await fbq(page, '.snapdlg .fbrow[data-key="sn1"]').count()) === 0);

  // how many to keep: in the group's heading; a smaller number asks first, saying how many go
  const sel = '.snapdlg section[data-key="open"] .snapkeep select';
  check('0.23.0 Retention: the group offers 1 to 100, and nothing below 1', await el(page, (b) => [...b._$.page.querySelector('section[data-key="open"] .snapkeep select').options].every((o) => +o.value >= 1 && +o.value <= 100)));
  await fbq(page, sel).selectOption('1');
  const retAsk = await el(page, (b) => { const a = b._$.page.querySelector('section[data-key="open"] .snapask'); return a ? a.textContent : ''; });
  check('0.23.0 Retention settings: first Save asks to confirm the prune count before deleting anything',
    /deletes the 2 oldest snapshots taken on opening/.test(retAsk) && /Delete 2/.test(retAsk) && fake.snaps.filter((x) => x.meta.reason === 'open').length === 3, { retAsk });
  await fbq(page, '.snapdlg [data-act="snap-ret-go"]').click();
  await until(async () => (fake.snapPolicy && fake.snapPolicy.keep_open === 1) || null, 5000);
  await fbq(page, '.snapdlg .snaplist section[data-key="open"]').waitFor({ timeout: 8000 });
  const afterRet = { openIds: fake.snaps.filter((x) => x.meta.reason === 'open').map((x) => x.meta.id), policy: fake.snapPolicy, shown: await el(page, (b) => b._$.page.querySelector('section[data-key="open"] .snapkeep select').value) };
  check('0.23.0 Retention settings: confirming prunes oldest On opening snapshots at once and updates the policy',
    afterRet.openIds.join() === 'so3' && afterRet.policy.keep_open === 1 && afterRet.shown === '1', afterRet);
  await fbq(page, '.snapdlg section[data-key="write"] .snapkeep select').selectOption('30');
  await until(async () => (fake.snapPolicy && fake.snapPolicy.keep_write === 30) || null, 5000);
  check('0.23.1 a larger number is kept at once, with nothing to ask', fake.snapPolicy.keep_write === 30 && fake.snaps.filter((x) => x.meta.reason === 'write').length === 2, fake.snapPolicy);

  // Refusal when at named cap or named space limit points to Delete in the dialog
  fake.snapFail = 'named_full';
  await fbq(page, '.snapdlg .snapname').fill('One too many');
  await fbq(page, '.snapdlg [data-act="snap-take"]').click();
  await fbq(page, '.snapdlg .lgerr').waitFor({ timeout: 5000 });
  const errMsg = await fbq(page, '.snapdlg .lgerr').innerText();
  fake.snapFail = false;
  check('0.23.0 Take a snapshot refused at named space limit shows MB and points to Delete', /MB/.test(errMsg) && /delete one/i.test(errMsg), errMsg);
  // 0.23.1: Download as YAML is in the Put back view
  await fbq(page, '.snapdlg [data-act="snap-plan"][data-id="sw2"]').click();
  await fbq(page, '.snapdlg [data-act="snap-yaml"]').waitFor({ timeout: 5000 });
  check('0.23.1 Download as YAML is in a snapshot\'s Put back view', (await fbq(page, '.snapdlg [data-act="snap-yaml"][data-id="sw2"]').count()) === 1);
  const saves = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await fbq(page, '.snapdlg [data-act="snap-yaml"]').click();
  const file = await saves, taken = file ? (require('fs').readFileSync(await file.path(), 'utf8').match(/^# Taken .*$/m) || [''])[0] : '', on = taken.match(/^# Taken (\w{3} \d{1,2}, \d{4}), \d/);
  check('0.39.0b10 ... the file says by its date when it was taken, the day in its name, and not "today"', !!on && file.suggestedFilename() === `functions_board_snapshot_${new Date(on[1] + ' 12:00').toISOString().slice(0, 10)}.yaml`, { taken, name: file && file.suggestedFilename() });

  await el(page, (b) => b._closeModal());
  check('0.23.0 Snapshots retention & delete: no unhandled errors', !page.logs.some((l) => /TypeError|Unhandled|Uncaught/i.test(l)), page.logs);
  await ctx.close();
});

test('0.36.10 after the connection comes back, the next change takes a snapshot of how things are now', async ({ browser, fake }) => {
  const { ctx, page } = await imported(browser);
  const takes = () => fake.calls.filter((c) => c.type === 'functions_board/snapshot_take' && c.msg.reason === 'write').length;
  const change = (name) => el(page, (b, n) => b._w.registry('label', 'create', { name: n }), name);
  await change('HG one');
  await change('HG two');
  const before = takes();
  await page.evaluate(() => window.__fbReconnect());
  await sleep(600);
  await change('HG three');
  check('0.36.10 (S2) one snapshot before the session\'s first change, and another before the first change after a reconnect',
    before === 1 && takes() === 2, { before, after: takes() });
  check('0.36.10 nothing unknown asked', fake.unknown.length === 0 && page.logs.length === 0, { unknown: fake.unknown, logs: page.logs });
  await ctx.close();
});

test.afterAll(() => done());
