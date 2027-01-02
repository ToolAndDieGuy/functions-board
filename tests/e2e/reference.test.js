// The reference home (tests/reference): a whole invented household on a real Home Assistant of its own (sh tests/setup.sh ref,
// sh tests/start-ha.sh ref), with every kind of trigger, condition and action, functions that share settings and scripts, a
// function of over 150 automations and faults put in on purpose. The board is opened on all of it: every function, Home health,
// the Map, the sandbox on each function, and what was put in to be found is found. How long each thing took is kept
// (tests/.results/reference.json, and the weekly run's summary), so a slowdown shows from one week to the next.
//   sh tests/run.sh --ref
const fs = require('fs');
const path = require('path');
const { BASE, session, ws, ready, board, fbq, until, suite, reset } = require('./lib');
const { test } = require('./fixtures');
const { check, done } = suite('reference');

const CONFIG = process.env.FB_REF_CONFIG || path.join(__dirname, '..', '..', 'ha-ref', 'config');
const RESULTS = process.env.FB_RESULTS || path.join(__dirname, '..', '.results');
// about ten times what each took where this was written (the slowest function 170 ms, the scan 60 ms, Home health 80 ms, the
// Map 25 ms), for a slower machine: a figure past its budget is a slowdown worth reading, not noise. Explore stops itself at 20 s
const BUDGET = { open: 1500, openBench: 2500, scan: 2000, health: 4000, map: 2000, explore: 60000 };

test('reference', async ({ browser }) => {
  test.setTimeout(45 * 60 * 1000);
  const home = JSON.parse(fs.readFileSync(path.join(CONFIG, 'fb_ref.json'), 'utf8'));
  const { ctx, page } = await session(browser, 'owner', { viewport: { width: 1500, height: 900 } });
  await page.goto(BASE + '/');
  await ready(page);
  await reset(page);

  // ---- the home is all there: every piece the file made is in Home Assistant, and every automation was taken
  const reg = await ws(page, { type: 'config/entity_registry/list' });
  const by = new Map(reg.map((e) => [e.entity_id.split('.')[0] + '|' + e.unique_id, e.entity_id]));
  const want = home.functions.flatMap((f) => f.items.map(([d, u]) => d + '|' + u)), lost = want.filter((k) => !by.has(k));
  check('the reference home is all there: every piece its file made is in Home Assistant', lost.length === 0 && want.length > 350, { n: want.length, lost: lost.slice(0, 12) });
  const dead = await page.evaluate(() => Object.entries(document.querySelector('home-assistant').hass.states).filter(([k, s]) => /^automation\.ref_/.test(k) && s.state === 'unavailable').map(([k]) => k));
  const autos = await page.evaluate(() => Object.keys(document.querySelector('home-assistant').hass.states).filter((k) => /^automation\.ref_/.test(k)).length);
  check('... and Home Assistant took every automation as written (none is unavailable)', dead.length === 0 && autos === home.counts.automations, { autos, of: home.counts.automations, dead: dead.slice(0, 12) });

  // ---- its functions: a label each
  const labels = {};
  for (const f of home.functions) {
    const l = await ws(page, { type: 'config/label_registry/create', name: f.name });
    labels[f.name] = l.label_id;
    for (const [d, u] of f.items) { const id = by.get(d + '|' + u); if (id) await ws(page, { type: 'config/entity_registry/update', entity_id: id, labels: [l.label_id] }); }
  }
  await ws(page, { type: 'functions_board/set', data: { v: 1, functions: Object.values(labels), layouts: {} } });
  await page.goto(BASE + '/functions');
  await page.locator('functions-board .page .hcard, functions-board .nodes .node').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);

  // ---- every function opened, with how long it took and what the board says of it
  const opened = await board(page).evaluate(async (b, labels) => {
    const out = {}, n = { c: 0 }, ask = b._ha.ask.bind(b._ha), api = b._ha.api.bind(b._ha);
    b._ha.ask = (...a) => { n.c++; return ask(...a); }; b._ha.api = (...a) => { n.c++; return api(...a); };
    try {
      for (const [name, l] of Object.entries(labels)) {
        b._store.forget('cfg:'); b._grefs = null;
        n.c = 0;
        let t0 = performance.now(), err = '';
        try { await b._open(l); } catch (e) { err = String((e && e.message) || e); }
        const cold = performance.now() - t0, calls = n.c;
        t0 = performance.now();
        try { await b._open(l); } catch (e) { err = err || String((e && e.message) || e); }
        const m = b._model;
        out[name] = { cold: Math.round(cold), warm: Math.round(performance.now() - t0), calls, err, boxes: m ? m.nodes.size : 0, arrows: m && m.edges ? m.edges.size || m.edges.length || 0 : 0,
          problems: m ? (m.problems || []).map((p) => `${p.sev}:${p.kind}:${p.ref}`) : [] };
      }
    } finally { b._ha.ask = ask; b._ha.api = api; }
    return out;
  }, labels);
  const names = Object.keys(opened), normal = names.filter((n) => n !== 'Ref Trigger bench'), slowest = normal.slice().sort((a, b) => opened[b].cold - opened[a].cold)[0];
  check('every function opens, with its boxes', names.length === home.functions.length && names.every((n) => !opened[n].err && opened[n].boxes > 2), Object.fromEntries(names.map((n) => [n, [opened[n].boxes, opened[n].err]])));
  check(`a function opens within its budget (${BUDGET.open} ms with nothing cached; the slowest is said)`, opened[slowest].cold < BUDGET.open, { slowest, ms: opened[slowest].cold });
  const bench = opened['Ref Trigger bench'];
  check(`the function of over 150 automations opens within its budget (${BUDGET.openBench} ms)`, !!bench && bench.boxes > 150 && bench.cold < BUDGET.openBench, bench && { boxes: bench.boxes, cold: bench.cold, warm: bench.warm });
  // what was put in to be found, and nothing where nothing was put
  const errs = (n) => opened[n].problems.filter((p) => /^error:/.test(p)), faults = opened['Ref Faults'].problems;
  check('the faults put in are found: an entity that is gone, a light that never was, a script that is gone, and two that pull one lamp two ways', ['binary_sensor.ref_was_removed', 'light.ref_never_was', 'script.ref_no_such_script'].every((r) => faults.some((p) => p.includes(r))) && faults.some((p) => /x_conflict/.test(p)), faults);
  const clean = normal.filter((n) => n !== 'Ref Faults');
  check('... and no function that had none put in has an error', clean.every((n) => errs(n).length === 0), Object.fromEntries(clean.filter((n) => errs(n).length).map((n) => [n, errs(n)])));

  // ---- the whole home: the scan the import makes, Home health's look, the Map
  const whole = await board(page).evaluate(async (b) => {
    const t = {}, run = async (k, fn) => { const t0 = performance.now(); await fn(); t[k] = Math.round(performance.now() - t0); };
    b._openManager('detect');
    await new Promise((r) => { const w = () => (b._mgr.scanning ? setTimeout(w, 50) : r()); w(); });
    b._store.forget('cfg:');
    await run('scan', () => b._scanFunctions());
    b._store.forget('cfg:');
    const r = { res: null };
    await run('health', async () => { b._hh = r; try { await b._hhLoad(r); } finally { b._hh = null; } });
    b._store.forget('cfg:');
    const f = { busy: false, err: '', m: null, o: null, sel: null };
    b._fm = f;
    await run('map', () => b._fmRead(f));
    const res = r.res || {};
    return { t, map: f.m ? { links: f.m.links.map((l) => l.id), both: f.m.both.length, settings: (f.m.settings || []).map((s) => s.ent), err: f.err } : { err: f.err || 'not read' },
      health: { conflicts: (res.conflicts || []).map((c) => c.entity), keys: Object.keys(res) } };
  });
  check(`the scan of every automation and script, Home health's look and the Map each within their budget (${BUDGET.scan}, ${BUDGET.health} and ${BUDGET.map} ms)`, whole.t.scan < BUDGET.scan && whole.t.health < BUDGET.health && whole.t.map < BUDGET.map, whole.t);
  const L = (a, b) => `${labels['Ref ' + a]}>${labels['Ref ' + b]}`;
  check('the Map has what the home is built on: presence sets Away, which the garage, the alarm, the heating and the lights go by', !whole.map.err && ['Garage', 'Security', 'Climate', 'Lighting'].every((x) => whole.map.links.includes(L('Presence', x))), whole.map);
  check('... and everything that says something goes through the one script for it', ['Garage', 'Security', 'Climate', 'Energy', 'Water safety'].every((x) => whole.map.links.includes(L(x, 'Notifications'))), whole.map.links.length);
  check('Home health finds the two that pull the fault lamp two ways', whole.health.conflicts.includes('light.ref_fault_lamp'), whole.health);

  // ---- the sandbox on every function: it starts, and Explore finds a way to start what can be started
  // (0.39.0b12) over a phone's connection: each answer of the bench comes 80 ms later. With none, a search that asked for them one by one
  // looked quick here for as long as there was one, and took minutes on the phones it was used on
  await board(page).evaluate((b) => { const ask = b._bench.o.ask; b._bench.o.ask = (m) => new Promise((q) => setTimeout(q, 80)).then(() => ask(m)); });
  const tried = {};
  for (const name of names) {
    await board(page).evaluate((b, l) => b._open(l), labels[name]);
    const t0 = Date.now();
    const got = await board(page).evaluate(async (b) => {
      const began = Date.now();
      try {
        await b._openSandbox();
        const g = b._sbx;
        if (!g || !g.eng) return { err: 'no sandbox' };
        const unfollowed = g.eng.unfollowed ? [...g.eng.unfollowed] : [];
        // (0.39.0b16: nor is anything missing there that Home Assistant went on without, setting it up)
        const missing = Object.entries(Object.assign({}, g.eng.broken, g.eng.lost, g.eng.without)).map(([id, why]) => id + ': ' + why);
        await b._sbxExplore();
        const first = b._sbx && b._sbx.ex && b._sbx.ex.res;
        if (!first) return { unfollowed, missing, err: 'Explore came to nothing' };
        // (after 0.39.2: where the time ran out on a slow machine it says so, and looks further when asked, as a person would)
        const ms = Date.now() - began, stuckOf = (q) => q.pieces.filter((p) => p.level < 2 && p.looked).map((p) => p.id), ever = new Set(stuckOf(first));
        for (let n = 0; n < 4 && first.pieces.length < 100 && b._sbx.ex.res.pieces.some((p) => p.level < 2 && !p.looked && !p.none); n++) { await b._sbxExplore({ more: true }); stuckOf(b._sbx.ex.res).forEach((id) => ever.add(id)); }
        const x = b._sbx.ex, r = x.res;
        const out = { unfollowed, missing, pieces: r ? r.pieces.length : 0, found: r ? r.pieces.filter((p) => p.level === 2).length : 0, stuck: [...ever], left: r.pieces.filter((p) => p.level < 2).map((p) => p.id), ms, all: !!(r && r.singles && r.singles.all), scenarios: r ? r.scenarios.length : 0, tried: r ? r.tried : 0, err: (x && x.err) || '' };
        b._closeDrawer();
        return out;
      } catch (e) { return { err: String((e && e.message) || e) }; }
    });
    tried[name] = Object.assign({ ms: Date.now() - t0 }, got);
  }
  const sb = (n) => tried['Ref ' + n] || {};
  check('the sandbox opens on every function and Explore comes to an end on each', names.every((n) => !tried[n].err), Object.fromEntries(names.filter((n) => tried[n].err).map((n) => [n, tried[n].err])));
  check(`... within its budget on each (${BUDGET.explore} ms)`, names.every((n) => tried[n].ms < BUDGET.explore), Object.fromEntries(names.map((n) => [n, tried[n].ms])));
  // (0.39.0b12: in every function, and run to the end: "started and stopped every time" counted as a way before)
  check('Explore does everything that can happen in a function once, in the time it has', normal.every((n) => tried[n].all), Object.fromEntries(normal.filter((n) => !tried[n].all).map((n) => [n, tried[n]])));
  // (after 0.39.2: that one is found only on a day whose next eleven o'clock is the first of a month's, so it is left out of the nine in ten on the others)
  const MONTHLY = 'automation.ref_water_safety_monthly_valve_turn', open = (n) => tried[n].pieces - (tried[n].left.includes(MONTHLY) ? 1 : 0);
  check('Explore finds a way to run nearly every piece of every function: nine in ten at least', normal.every((n) => tried[n].found >= Math.ceil(open(n) * 0.9)), Object.fromEntries(normal.map((n) => [n, [tried[n].found, tried[n].pieces]])));
  check('... and what it calls stuck is what is: the one the first of the month alone lets through', normal.flatMap((n) => tried[n].stuck).every((id) => id === MONTHLY), Object.fromEntries(normal.filter((n) => tried[n].stuck.length).map((n) => [n, tried[n].stuck])));
  check('0.39.0b16 every piece of every function is set up in the sandbox: nothing is missing there', names.every((n) => (tried[n].missing || ['?']).length === 0), Object.fromEntries(names.filter((n) => (tried[n].missing || ['?']).length).map((n) => [n, tried[n].missing])));
  check('the sandbox follows every trigger Home Assistant gives a kind of entity: none on the bench is one it can\'t', (sb('Trigger bench').unfollowed || ['?']).length === 0, (sb('Trigger bench').unfollowed || []).slice(0, 10));
  check('nothing went wrong on the page through all of it', page.logs.length === 0, page.logs.slice(0, 5));

  // ---- what it took, kept
  const report = { at: new Date().toISOString(), counts: home.counts, open: Object.fromEntries(names.map((n) => [n, { cold: opened[n].cold, warm: opened[n].warm, calls: opened[n].calls, boxes: opened[n].boxes }])), whole: whole.t,
    sandbox: Object.fromEntries(names.map((n) => [n, { ms: tried[n].ms, found: tried[n].found, pieces: tried[n].pieces, scenarios: tried[n].scenarios }])) };
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, 'reference.json'), JSON.stringify(report, null, 1) + '\n');
  console.log('reference home:', JSON.stringify({ counts: home.counts, slowest: [slowest, opened[slowest].cold], bench: bench && [bench.cold, bench.warm], whole: whole.t }));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = names.map((n) => `| ${n.replace(/^Ref /, '')} | ${opened[n].boxes} | ${opened[n].cold} ms | ${opened[n].warm} ms | ${opened[n].calls} | ${tried[n].found}/${tried[n].pieces} | ${tried[n].ms} ms |`);
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['', `### The reference home: ${home.counts.functions} functions, ${home.counts.automations} automations, ${home.counts.scripts} scripts, ${home.counts.helpers} helpers, ${home.counts.devices} devices`, '',
      '| Function | Boxes | Opens (nothing cached) | Opens again | Calls | Explore: started | Explore took |', '|---|---|---|---|---|---|---|', ...rows, '',
      `Scan of every automation and script: ${whole.t.scan} ms. Home health's look: ${whole.t.health} ms. The Map: ${whole.t.map} ms.`, ''].join('\n'));
  }
  await ctx.close();
});
test.afterAll(() => done());
