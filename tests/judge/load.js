// Load times, the base and each build in turn on this machine:
//
//   node tests/judge/load.js base=/path/to/base claude=/path/to/one astra=/path/to/other [--runs 10] [--out file.json]
//
// Each path is a checkout with its own node_modules and venv314. Every checkout runs its own files, its own Home Assistant core
// and its own driver.js; they take turns, one run each, the order turned round every time. What is given is the median.
//  - The board's code: the page's files fetched from that Home Assistant and run until the board is there to be drawn, nothing
//    cached, at three distances. (Not Home Assistant's own page, nor the home's data.)
//  - The rest: on the small home (the cases') and on one with 1,000 automations, from the press to what a person waits for. A
//    comparison is over when every check has its answer.
// Every side has to give every figure in every run; only the first named (the base) may have no comparison.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const versions = require('./versions');
const med = (l) => { const a = l.slice().sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[n >> 1] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
const WHAT = [['first home', 'First open, the board\'s code: at home (2 ms away)'], ['first remote', '... remote (40 ms, 20 Mbit/s)'], ['first phone', '... on a slow connection (100 ms, 5 Mbit/s)'],
  ['files', 'Files fetched', ''], ['KB', 'Size as sent', ' KB'],
  ['small edit', 'Opening Edit, small home'], ['small compare', 'Compare, one saved check, small home'],
  ['large open', 'Opening a 40-piece function'], ['large scan', 'Scanning 1,000 automations'], ['large edit', 'Opening Edit, large home'], ['large compare', 'Compare, ten saved checks, large home']];

// ---- one checkout's own: asked for a run a line at a time, answers in milliseconds
async function worker(root) {
  const J = path.join(root, 'tests', 'judge'), C = require(path.join(J, 'cases.js'));
  const { Core, Host } = require(path.join(root, 'tests', 'core', 'core.js')), { home: make } = require(path.join(root, 'tests', 'core', 'home.js'));
  const D = require(process.env.FB_JUDGE_DRIVER ? path.join(J, process.env.FB_JUDGE_DRIVER) : path.join(J, 'driver.js'));
  const { chromium } = require(path.join(root, 'node_modules', 'playwright'));
  const s = C.SCENARIOS.find((x) => x.id === 'R3'), ten = ['R1', 'R2', 'R3', 'R4', 'R3'].map((id) => C.SCENARIOS.find((x) => x.id === id)), VAC = { [C.VACATION]: { name: 'Vacation', initial: false } };
  const den = [C.ON, C.OFF, C.VACATION, C.LIGHT], ents = { [C.LIGHT]: { state: 'off', name: 'Den light' } };
  let rule = null; try { rule = D.ruleAsStored({ light: C.LIGHT, whileOn: C.VACATION, seconds: 5 }); } catch (e) { /* the base has none */ }
  const check = (x, i) => ({ id: 'c' + i, name: 'Check ' + (i + 1), at: C.startedAt, items: [C.ON, C.OFF], start: { [C.LIGHT]: { state: 'off', attributes: {} }, [C.VACATION]: { state: x.day.vacation, attributes: {} } }, steps: C.steps(x.day), answers: [], expect: [{ k: 'state', id: C.LIGHT, state: 'off' }, ...(rule ? [rule] : [])] });
  // a thousand automations in groups of five that start from one flag and set the next group's; Big is eight of the groups
  const bulk = {}, flags = {}; const n5 = (i) => Math.floor(i / 5) % 200;
  for (let i = 0; i < 200; i++) flags['input_boolean.bulk_' + i] = { name: 'Bulk flag ' + i };
  for (let i = 0; i < 1000; i++) bulk['bulk_' + i] = { alias: `Bulk ${n5(i)} step ${i % 5}`, triggers: [{ trigger: 'state', entity_id: 'input_boolean.bulk_' + n5(i), to: 'on' }], conditions: [{ condition: 'template', value_template: `{{ is_state('input_boolean.bulk_${(n5(i) + 7) % 200}', 'off') }}` }], actions: [{ action: 'input_boolean.turn_' + (i % 2 ? 'off' : 'on'), target: { entity_id: 'input_boolean.bulk_' + (n5(i) + 1) % 200 } }] };
  const big = Object.values(bulk).slice(0, 40).map((a) => 'automation.' + a.alias.toLowerCase().replace(/\W+/g, '_'));
  const list = { small: [s], large: [...ten, ...ten] }; // (days with the same edit)
  const hosts = [], homes = {}, browser = await chromium.launch();
  for (const [name, spec, checks] of [['small', { automations: C.automations(s.saved), helpers: VAC, entities: ents, functions: { Den: den } }, [check(s, 0)]],
    ['large', { automations: { ...C.automations(s.saved), ...bulk }, helpers: { ...VAC, ...flags }, entities: ents, functions: { Den: den, Big: big } }, list.large.map(check)]]) {
    const host = new Host(); hosts.push(host);
    const h = homes[name] = await Core.start(host, make(spec));
    await h.conn.ask({ type: 'functions_board/set_checks', label: h.labelOf.Den, checks });
  }
  const board = (page, fn, a) => page.evaluate(fn, a);
  // from now to when something is on the page, in the page's own time
  const until = (page, sel, n = 1) => page.waitForFunction(([q, k]) => { const b = document.querySelector('functions-board'); return b && b.shadowRoot.querySelectorAll(q).length >= k; }, [sel, n], { polling: 'raf', timeout: 60000 });
  const timed = async (page, go, till) => { const t = performance.now(); await go(); await till(); return performance.now() - t; };
  async function firstOpen(net) {
    const [latency, bw] = net, h = homes.small, conf = h.panel.config, url = h.url + ((conf._panel_custom || {}).module_url || conf.module_url);
    const ctx = await browser.newContext(), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); let files = 0, bytes = 0;
    await page.goto(h.url + '/api/').catch(() => {});
    await cdp.send('Network.enable'); cdp.on('Network.loadingFinished', (e) => { files++; bytes += e.encodedDataLength; });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: bw, uploadThroughput: bw });
    const ms = await board(page, async (u) => { const t = performance.now(); await import(u); await customElements.whenDefined('functions-board'); return performance.now() - t; }, url);
    await ctx.close(); return { ms, files, bytes };
  }
  async function inBoard(name, out) {
    const h = homes[name], { ctx, page } = await h.open(browser), d = new D.Driver({ home: h, page });
    // (what the board looks at by itself a while after it opens, over first: it isn't what is measured)
    const still = () => h.settled({ looks: 5, max: 60000 });
    await still();
    if (d.knows) d.knows({ s, checks: list[name].map(check) });
    if (name === 'large') out['large open'] = await timed(page, () => page.locator('functions-board').locator(`.fns .fn[data-fn="${h.labelOf.Big}"]`).first().click(), () => until(page, D.LOOKS.piece, 40));
    await h.settled();
    if (name === 'large') {
      await d.board.goTo('Sort into functions'); await until(page, D.LOOKS.scanned); await still();
      out['large scan'] = await timed(page, () => page.locator('functions-board').locator(D.LOOKS.scanned).click(), () => until(page, D.LOOKS.scanned));
      await h.settled();
    }
    await still(); await d.board.open('Den'); await d.board.pick(C.ON); await still();
    const tab = page.locator('functions-board').locator('.drawer [role="tab"]').filter({ hasText: 'Edit' });
    out[name + ' edit'] = await timed(page, () => tab.click(), () => until(page, D.LOOKS.edit));
    await h.settled(); await d.setTime(s.edited);
    // over when every check has both of its answers, and not at the first of them
    const all = name === 'large' ? 10 : 1, over = (r) => !!r && ['end', 'rule'].every((what) => (r.rows || []).filter((x) => x.what === what).length === all);
    try {
      const t = performance.now(); await d.start(); let r;
      while (!over(r = await d.result())) { if (performance.now() - t > 60000) throw new Error(`the comparison of ${all} wasn't over in a minute: ${JSON.stringify(r).slice(0, 300)}`); await new Promise((x) => setTimeout(x, 2)); }
      out[name + ' compare'] = performance.now() - t;
      const wrong = r.rows.filter((x) => x.what === 'rule' && all > 1).map((x) => x.outcome).sort().join(), want = list[name].map((x) => x.want.rule.outcome).sort().join();
      if (all > 1 && wrong !== want) throw new Error(`the ten checks' answers are ${wrong}, not ${want}`);
    } catch (e) { if (!/not filled in/.test(e.message)) throw e; }
    await h.settled(); await new Promise((x) => setTimeout(x, 100));
    await ctx.close();
  }
  const NETS = { home: [2, -1], remote: [40, 2.5e6], phone: [100, 6.25e5] };
  const run = async () => {
    const out = {};
    for (const [k, net] of Object.entries(NETS)) { const f = await firstOpen(net); out['first ' + k] = f.ms; out.files = f.files; out.KB = f.bytes / 1024; }
    await inBoard('small', out); await inBoard('large', out);
    return out;
  };
  console.log(JSON.stringify({ ready: true }));
  for await (const l of readline.createInterface({ input: process.stdin })) { if (l !== 'run') break; try { console.log(JSON.stringify(await run())); } catch (e) { console.log(JSON.stringify({ wrong: String(e.message).split('\n').slice(0, 3).join(' ') })); } }
  await browser.close(); for (const h of Object.values(homes)) await h.stop().catch(() => {}); hosts.forEach((h) => h.stop()); process.exit(0);
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; }, runs = Number(opt('runs', 10));
  const sides = argv.filter((a) => /^\w+=/.test(a)).map((a) => { const i = a.indexOf('='); return { name: a.slice(0, i), root: path.resolve(a.slice(i + 1)), got: {} }; });
  if (!sides.length) { console.error('node tests/judge/load.js base=<checkout> [name=<checkout> …] [--runs 10] [--out file.json]'); process.exit(2); }
  for (const x of sides) {
    x.p = spawn('node', [path.join(x.root, 'tests', 'judge', 'load.js'), '--worker', x.root], { cwd: x.root, stdio: ['pipe', 'pipe', 'inherit'] });
    const lines = readline.createInterface({ input: x.p.stdout })[Symbol.asyncIterator]();
    x.next = async () => { for (;;) { const { value, done } = await lines.next(); if (done) throw new Error(x.name + ' stopped'); if (value.startsWith('{')) return JSON.parse(value); } };
    await x.next(); // (one at a time, so none is measured while another starts)
  }
  // (three rounds first that don't count: every process has read its files, and Home Assistant answers at its full speed)
  for (let i = -3; i < runs; i++) for (const x of i % 2 ? sides.slice().reverse() : sides) {
    x.p.stdin.write('run\n'); const r = await x.next(); if (r.wrong) throw new Error(`${x.name}: ${r.wrong}`);
    if (i >= 0) for (const [k, v] of Object.entries(r)) (x.got[k] = x.got[k] || []).push(v);
    process.stderr.write(`${i < 0 ? 'warming up' : `run ${i + 1} of ${runs}`}: ${x.name}\n`);
  }
  sides.forEach((x) => x.p.stdin.end());
  for (const [i, x] of sides.entries()) for (const [k, t] of WHAT) { const n = (x.got[k] || []).filter((v) => Number.isFinite(v) && v > 0).length; if (n !== runs && !(i === 0 && !n && / compare$/.test(k))) throw new Error(`${x.name}: ${t}: ${n} figures of ${runs}`); }
  for (const x of sides) console.log(`${x.name} at ${await versions(x.root)}`);
  const base = sides[0], cell = (x, k, unit) => { const m = med(x.got[k] || []); if (m == null) return '—'; const b = med(base.got[k] || []), by = x !== base && b ? ` (${m >= b ? '+' : ''}${Math.round((m / b - 1) * 100)}%)` : ''; return `${Math.round(m)}${unit == null ? ' ms' : unit}${by}`; };
  console.log(['| Median of ' + runs + ' | ' + sides.map((x) => x.name).join(' | ') + ' |', '|---|' + sides.map(() => '---|').join(''), ...WHAT.map(([k, t, unit]) => `| ${t} | ${sides.map((x) => cell(x, k, unit)).join(' | ')} |`)].join('\n'));
  if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(Object.fromEntries(sides.map((x) => [x.name, x.got])), null, 1));
}
if (process.argv[2] === '--worker') worker(process.argv[3]).catch((e) => { console.error(e); process.exit(1); }); else main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
