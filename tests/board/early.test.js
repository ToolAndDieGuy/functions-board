// Trouble seen early, on the board: in Home health's Runs and in the function's Problems, said to be meant, and followed. (When
// something counts is tests/early.test.js.)
const { test } = require('./fixtures');
const { fbq, until, suite, openFn } = require('./helpers');
const { imported, el, addPiece, toastSaid } = require('./common');
const { check, done } = suite('board-early');
const D = 86400, H = 3600;

// 0.39.0b4 a day on which an automation ran far more often than on any day before it (early.py judges it from the day rows)
test('0.39.0 Not as usual: a day far busier than its own', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i), now = Date.now() / 1000, iso = (t) => new Date(t * 1000).toISOString();
  const day = (back) => { const d = new Date(Date.now() - back * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  for (const [id, alias] of [['automation.fb_busy', 'Busy one'], ['automation.fb_woke', 'Woke up']]) {
    await addPiece(page, fake, id, { alias, triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], conditions: [], actions: [] }, [garage]);
    await fake.setState(id, 'on', Object.assign({}, fake.states.get(id).attributes, { last_triggered: iso(now - H), current: 0 }));
  }
  fake.early = { since: now - 40 * D, failed: {}, runs: {}, found: [
    { kind: 'busier', id: 'automation.fb_busy', day: day(0), n: 50, most: 2, usual: 2, days: 14, edited: null, sig: day(0) },
    { kind: 'busier', id: 'automation.fb_woke', day: day(1), n: 30, most: 0, usual: 0, days: 9, of: 14, edited: now - 30 * H, sig: day(1) }] };
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await el(page, (b) => b._hhOpen('runs'));
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  const rows = await until(() => el(page, (b) => { const r = [...b._$.page.querySelectorAll('.pearly .earlyr')].map((x) => ({ says: x.textContent.replace(/\s+/g, ' ').trim(), acts: [...x.querySelectorAll('[data-act]')].map((y) => y.dataset.act).join() })); return r.length === 2 ? r : null; }), 8000).catch(() => []);
  const a = rows.find((r) => /^Busy one/.test(r.says)) || { says: '', acts: '' }, w = rows.find((r) => /^Woke up/.test(r.says)) || { says: '', acts: '' };
  check('0.39.0b4 a day far busier than its own: how often it ran, on which day, and the most it ran on a day before', /^Busy one ran 50 times today\. On the 14 days before, it never ran more than 2 times a day\./.test(a.says), a);
  check('0.39.0b4 ... yesterday\'s by its date, none before said as none, and that it was changed', /^Woke up ran 30 times \w+, \w+ \d+\. Of the 14 days before, it was on and watched on 9, and didn.t run on any of them\. .*changed/.test(w.says) && !/today/.test(w.says), w);
  check('0.39.0b4 ... with its traces and a way to say it is intended', a.acts === 'hh-traces,early-meant', a);
  await fbq(page, '.page .earlyr', {}).filter({ hasText: 'Busy one' }).locator('[data-act="early-meant"]').click();
  const kept = await until(() => ((fake.aside || {})['busier|automation.fb_busy'] ? fake.aside['busier|automation.fb_busy'] : null), 5000).catch(() => null);
  check('0.39.0b4 ... said to be intended, it is kept for the home by its day: another busy day is another question', !!kept && kept.level === 'meant' && kept.sig === day(0), fake.aside);
  done();
});

// 0.39.0b4 several that aren't as usual and all go by one thing that isn't there: said once, above them
test('0.39.0 Not as usual: several under one thing they go by that is unavailable', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i), now = Date.now() / 1000, iso = (t) => new Date(t * 1000).toISOString();
  const HOB = 'binary_sensor.fb_hob';
  await fake.setState(HOB, 'unavailable', { friendly_name: 'Hob' });
  const mk = async (id, alias, cfg) => { await addPiece(page, fake, id, Object.assign({ alias, conditions: [], actions: [] }, cfg), [garage]); await fake.setState(id, 'on', Object.assign({}, fake.states.get(id).attributes, { last_triggered: iso(now - 5 * D), current: 0 })); };
  await mk('automation.fb_fan', 'Fan on', { triggers: [{ trigger: 'state', entity_id: HOB, to: 'on' }] });
  await mk('automation.fb_hood', 'Hood light', { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door' }], conditions: [{ condition: 'state', entity_id: HOB, state: 'on' }] });
  await mk('automation.fb_door', 'Door note', { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }] });
  await mk('automation.fb_lost', 'Lost one', { triggers: [{ trigger: 'state', entity_id: 'binary_sensor.fb_gone_away', to: 'on' }] });
  const gone = (id) => ({ kind: 'stopped', id, since: now - 5 * D, every: D, long: D, edited: null, sig: String(Math.round(now - 5 * D)) });
  fake.early = { since: now - 40 * D, failed: {}, runs: {}, found: ['automation.fb_door', 'automation.fb_fan', 'automation.fb_hood', 'automation.fb_lost'].map(gone) };
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await el(page, (b) => b._hhOpen('runs'));
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  const seen = await until(() => el(page, (b) => { const box = b._$.page.querySelector('.pearly'); if (!box || box.querySelectorAll('.earlyr').length !== 4) return null; const g = [...box.querySelectorAll('.earlyg')];
    return { groups: g.map((x) => ({ ent: x.dataset.ent, head: x.querySelector('.earlygh').textContent.replace(/\s+/g, ' ').trim(), rows: [...x.querySelectorAll('.earlyr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()) })), rest: [...box.querySelectorAll(':scope > .earlyr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()), order: [...box.children].map((c) => (c.classList.contains('earlyg') ? 'g' : c.classList.contains('earlyr') ? 'r' : '')).join('') }; }), 10000).catch(() => null);
  const g = seen && seen.groups[0];
  check('0.39.0b4 two that go by one thing that is unavailable are under it, said once: what it is, since when, and that it may be behind both', !!g && seen.groups.length === 1 && g.ent === HOB && /^Hob is unavailable since .+\. 2 automations that use it aren.t as usual: it may be what is behind all of them\.$/.test(g.head) && g.rows.length === 2 && g.rows.every((r) => /^(Fan on|Hood light) hasn.t run since/.test(r)), seen);
  check('0.39.0b4 ... each of them still has its own line, without the thing said again', !!g && g.rows.every((r) => !/which is unavailable/.test(r)), g);
  check('0.39.0b4 ... the others stay as they were, after the group; one alone with something that isn\'t there says so in its own line', !!seen && /^g/.test(seen.order) && seen.rest.length === 2 && seen.rest.some((r) => /^Door note/.test(r) && !/which/.test(r)) && seen.rest.some((r) => /^Lost one .*It starts from binary_sensor\.fb_gone_away, which isn.t there any more\./.test(r)), seen && seen.rest);
  done();
});

test('0.39.0 Not as usual: a condition nothing gets past, one that stopped after a change, one slower than itself', async ({ browser, fake }) => {
  const { page } = await imported(browser), garage = await openFn(page, /garage/i), now = Date.now() / 1000, iso = (t) => new Date(t * 1000).toISOString();
  const trig = [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }];
  const make = async (id, alias, cfg, last) => { await addPiece(page, fake, id, Object.assign({ alias, triggers: trig, conditions: [], actions: [] }, cfg), [garage]); const s = fake.states.get(id); await fake.setState(id, 'on', Object.assign({}, s.attributes, { last_triggered: iso(now - last), current: 0 })); return String(s.attributes.id); };
  const shut = await make('automation.fb_shut', 'Shut out', { conditions: [{ condition: 'state', entity_id: 'sun.sun', state: 'above_horizon' }] }, 30 * D);
  await make('automation.fb_gone', 'Gone quiet', {}, 5 * D);
  await make('automation.fb_slow', 'Slow one', {}, H);
  const bad = await make('automation.fb_bad', 'Fails now', {}, H);
  const tr = (item, h, exec, step) => ({ domain: 'automation', item_id: item, run_id: item + h, state: 'stopped', script_execution: exec, last_step: step || 'action/0', timestamp: { start: iso(now - h * H), finish: iso(now - h * H + 1) }, ...(exec === 'error' ? { error: 'boom' } : {}) });
  fake.traces = [1, 2, 3, 4].map((h) => tr(shut, h, 'failed_conditions', 'condition/0')).concat([tr(bad, 1, 'error'), tr(bad, 3, 'error'), tr(bad, 30, 'finished')]);
  // what the integration says is not as usual (early.py judges it: tests/backend/test_early.py), as it answers the board
  const gone = { kind: 'stopped', id: 'automation.fb_gone', since: now - 5 * D, every: D, long: D, edited: now - 4.5 * D, sig: String(Math.round(now - 5 * D)) };
  fake.early = { since: now - 40 * D, failed: { 'automation.fb_bad': { edited: now - 5 * H } }, runs: {}, found: [
    { kind: 'blocked', id: 'automation.fb_shut', since: now - 30 * D, made: null, step: 'condition/0', at: now - H, edited: null, sig: 'c1' }, gone,
    { kind: 'slower', id: 'automation.fb_slow', t: now - H, secs: 300, usual: 4, most: 4, n: 10, going: false, edited: null, sig: 'c3' }] };
  await until(() => el(page, (b) => (['automation.fb_shut', 'automation.fb_bad'].every((k) => b._hass.states[k] && b._hass.states[k].attributes.last_triggered) ? true : null)), 5000);
  await el(page, (b) => { b._store.changed('cfg:'); return b._reload(); });
  await el(page, (b) => b._hhOpen('runs'));
  await fbq(page, '.page .hhdlg .fbsec[data-key="runs"]').waitFor({ state: 'attached', timeout: 20000 });
  const rows = () => el(page, (b) => [...b._$.page.querySelectorAll('.pearly .earlyr')].map((x) => x.textContent.replace(/\s+/g, ' ')));
  const r = await rows();
  check('0.39.0 Home health lists what isn\'t as usual, what nothing gets through first', r.length === 3 && /^Shut out/.test(r[0]) && /^Gone quiet/.test(r[1]) && /^Slow one/.test(r[2]), r);
  check('0.39.0 ... by which condition, and since when', /hasn't got past this condition since .*: .*(Sun|sun)/.test(r[0]), r[0]);
  check('0.39.0 ... what its rhythm was, and that it was changed since', /used to run about every 24 h\. It was changed on|used to run about every .* It was changed on/.test(r[1]), r[1]);
  check('0.39.0 ... how long it took and what is usual for it', /took 5 min .*usually takes about 4 s/.test(r[2]), r[2]);
  const err = await el(page, (b) => { const x = b._$.page.querySelector('[data-key="run-error-automation.fb_bad"]'); return x && x.textContent.replace(/\s+/g, ' '); });
  check('0.39.0 one that fails since it was changed says so beside its error', /failed every time since it was changed/.test(err || ''), err);
  const n = await el(page, (b) => b._$.page.querySelector('.fbsec[data-key="runs"] .hhn').textContent);
  check('0.39.0 ... and they count with the runs', n === '4', n);

  // in the function's own Problems
  await el(page, (b) => { b._pageToBoard(); b._openProblems(); });
  await until(() => el(page, (b) => (b._$.drawer.querySelectorAll('.pearly .earlyr').length === 3 ? true : null)), 8000).catch(() => null);
  check('0.39.0 the same three are in the problems of the function they are in', (await el(page, (b) => b._$.drawer.querySelectorAll('.pearly .earlyr').length)) === 3);
  // counted wherever the function's problems are, said once, and never under "Nothing wrong found"
  const seen = await el(page, (b, l) => ({ tab: (b._$.drawer.querySelector('.itabs [aria-selected="true"]') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim(), chip: (b._$.title.parentNode.querySelector('.pechip') || b.shadowRoot.querySelector('.pechip') || { textContent: '' }).textContent.trim(), w: (b._probCount(l) || {}).w,
    quiet: [...b._$.drawer.querySelectorAll('.pqrow')].map((x) => x.textContent.replace(/\s+/g, ' ')), none: (b._$.drawer.querySelector('.probs > .pnone') || { textContent: '' }).textContent }), garage);
  check('0.39.0 they count on the tab, in the header and on the function\'s row', /3/.test(seen.tab) && seen.chip === '3 unusual' && seen.w >= 3, seen);
  check('0.39.0 ... one that stopped in its own rhythm isn\'t listed again as a quiet automation', !seen.quiet.some((x) => /Shut out|Gone quiet/.test(x)), seen.quiet);
  check('0.39.0 ... and nothing says "Nothing wrong found" above them', /Nothing is broken\. What follows is worth a look\./.test(seen.none), seen.none);
  await fbq(page, '.drawer .earlyr', {}).filter({ hasText: 'Gone quiet' }).locator('[data-act="early-meant"]').click();
  await toastSaid(page, /marked as intended/);
  const kept = (fake.aside || {})['stopped|automation.fb_gone'];
  check('0.39.0 said to be meant: kept for the home, and gone from the list', !!kept && kept.level === 'meant' && !!kept.sig && (await el(page, (b) => b._$.drawer.querySelectorAll('.pearly > .earlyr').length)) === 2, fake.aside);
  // it runs and stops again: another quiet, listed again
  Object.assign(gone, { since: now - 4.4 * D, sig: String(Math.round(now - 4.4 * D)) }); fake.early.found[1] = gone;
  await el(page, (b) => { b._early = null; b._openProblems(); });
  await until(() => el(page, (b) => (b._$.drawer.querySelectorAll('.pearly .earlyr').length === 3 ? true : null)), 8000).catch(() => null);
  check('0.39.0 ... until it has run and stopped again', (await el(page, (b) => b._$.drawer.querySelectorAll('.pearly .earlyr').length)) === 3);
  done();
});
