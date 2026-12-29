// The differential test's sandbox side (0.11.2): runs every scenario of tests/diff/corpus.js (and, with --random N,
// N random ones from tests/diff/random.js) in the board's sandbox engine and writes what happened after each step:
// the calls made (service and entities, sorted) and the state of every entity in the scenario. tests/diff/test_diff.py
// runs the same scenarios in Home Assistant's core and compares. Run: node tests/diff/sandbox.js <out.json> [--random N] [--seed S]

const fs = require('fs');
const { Renders, Sandbox, localAt } = require('../lib/board-lib');

const TZ = 'America/New_York';
// Tue 17 Nov 2026, 20:00:01 in New York (01:00:01 UTC on the 18th; a second past the hour, so a time pattern
// isn't due the moment both start): test_diff.py starts Home Assistant's clock there too
const START = localAt(Date.parse('2026-11-17T12:00:00Z'), [20, 0], TZ) + 1000;

// An MQTT entity's template, as Home Assistant renders it (the only templates in the corpus): {{ value }} or
// {{ value_json.a.b }}, a value written as Python writes it (64.0 stays 64.0, true is True, a missing key renders
// nothing). Anything else is a mistake in the corpus.
function pyText(v) {
  if (v === undefined) return '';
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v && v.num != null) return /[.eE]/.test(v.num) ? pyFloatText(Number(v.num)) : String(BigInt(v.num));
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}
const pyFloatText = (n) => (Number.isInteger(n) && Math.abs(n) < 1e16 ? n.toFixed(1) : String(n));
// JSON with each number kept as its text (Python's json keeps 64.0 a float)
function pyJson(text) { return JSON.parse(text, (k, v, ctx) => (typeof v === 'number' ? { num: ctx.source } : v)); }
async function mqttTpl(t, vars) {
  const m = /^\{\{\s*(value|value_json((?:\.[A-Za-z_][A-Za-z0-9_]*)+))\s*\}\}$/.exec(String(t).trim());
  if (!m) return { ok: false, err: 'not a template the differential corpus may have: ' + t };
  if (m[1] === 'value') return { ok: true, value: String(vars.value) };
  let v;
  try { v = pyJson(String(vars.value)); } catch (e) { return { ok: false, err: 'value_json is undefined' }; }
  for (const k of m[2].slice(1).split('.')) v = v != null && typeof v === 'object' && !v.num ? v[k] : undefined;
  return { ok: true, value: pyText(v) };
}

// (0.39.0b12) render: the templates of a scenario of templated.js, answered by the Home Assistant beside this (null: there are to be none)
async function runOne(sc, render = null) {
  // (0.38.0rc23) a scenario may have its own start and zone: the nights the clocks change
  const start = sc.start ? Date.parse(sc.start) : START, tz = sc.tz || TZ;
  const states = {};
  for (const [id, [state, attributes]] of Object.entries(sc.states)) {
    states[id] = { state, attributes: attributes || {}, last_changed: new Date(start - 3600e3).toISOString(), last_updated: new Date(start - 3600e3).toISOString() };
  }
  for (const id of Object.keys(sc.automations)) states['automation.' + id] = { state: 'on', attributes: {}, last_changed: new Date(start).toISOString() };
  for (const id of Object.keys(sc.scripts || {})) states['script.' + id] = { state: 'off', attributes: {}, last_changed: new Date(start).toISOString() };
  const sb = new Sandbox({
    haVersion: process.env.FB_HA_VERSION || null,
    states, items: Object.entries(sc.automations).map(([id, cfg]) => ({ id: 'automation.' + id, cfg })).concat(Object.entries(sc.scripts || {}).map(([id, cfg]) => ({ id: 'script.' + id, cfg }))), now: start, tz,
    // the corpus has no templates but MQTT entities' own (mqttTpl): another one here is a mistake in the corpus
    tpl: async (t, vars, eng, opt) => (render ? render.render(t, vars, eng, opt) : opt && opt.raw ? mqttTpl(t, vars) : { ok: false, err: 'no templates in the differential corpus: ' + t }),
    // (0.39.0b13) the places shown of a sensor, as the board has them of its registry
    prec: (id) => (sc.dp || {})[id],
    ask: async () => true, name: (id) => id, condText: (c) => (typeof c === 'string' ? c : c.condition || 'condition'),
    // helpers that follow what they read: the rule as functions_board/sources gives it
    // (and MQTT entities, in the order Home Assistant sets them up)
    derived: Object.fromEntries(Object.entries(sc.derived || {}).map(([id, rule]) => [id, { rule, reads: [] }])
      .concat(Object.entries(sc.mqtt || {}).map(([id, x]) => [id, { rule: x.rule, reads: [] }]))),
  });
  // Home Assistant works them out when they're set up, before the automations
  await sb.followAll();
  await sb.start();
  const ids = Object.keys(sc.states).sort();
  const trace = [];
  let seen = 0;
  for (const step of sc.steps) {
    if (step.set) await sb.userSet(step.set, step.to, step.attrs);
    else if (step.wait != null) await sb.advance(step.wait * 1000);
    else if (step.event) await sb.userEvent(step.event, step.data);
    else if (step.run) await sb.userRun(step.run, true, null, step.data);
    else if (step.mqtt) await sb.userMqtt(step.mqtt, step.payload);
    const fresh = sb.log.slice(seen);
    seen = sb.log.length;
    // service calls only (firing an event is a call in the timeline, not a service call in Home Assistant)
    const calls = fresh.filter((e) => e.kind === 'call' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(e.svc || '')).map((e) => e.svc + ' ' + [...(e.ents || [])].sort().join(',')).sort();
    const st = {};
    ids.forEach((id) => { const s = sb.get(id); st[id] = s ? s.state : null; });
    const warn = fresh.filter((e) => e.kind === 'note' && e.warn).map((e) => e.text);
    trace.push({ calls, states: st, warn });
  }
  return trace;
}

// one of templated.js, by its number: what it asks of its templates goes out as a line of JSON, and the answers come in as one
async function piped(i) {
  const lines = require('readline').createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  let turn = Promise.resolve();
  const render = new Renders({ ask: (m) => (turn = turn.then(async () => { process.stdout.write(JSON.stringify({ ask: m }) + '\n'); return JSON.parse((await lines.next()).value); })), soon: (f) => setImmediate(f), nap: () => new Promise((r) => setImmediate(r)) });
  const sc = require('./templated')[i], sandbox = await runOne(sc, render);
  process.stdout.write(JSON.stringify({ done: sandbox, start: new Date(START).toISOString(), tz: TZ }) + '\n');
  process.exit(0);
}

async function main() {
  if (process.argv[2] === '--piped') { await piped(+process.argv[3]); return; }
  const args = process.argv.slice(2);
  const out = args[0];
  if (!out) { console.error('usage: node tests/diff/sandbox.js <out.json> [--random N] [--seed S]'); process.exit(2); }
  const n = args.includes('--random') ? +args[args.indexOf('--random') + 1] : 0;
  const seed = args.includes('--seed') ? +args[args.indexOf('--seed') + 1] : Date.now() % 100000;
  const list = require('./corpus').slice();
  if (n) list.push(...require('./random').make(n, seed));
  const res = [];
  for (const sc of list) {
    try { res.push(Object.assign({}, sc, { sandbox: await runOne(sc) })); }
    catch (e) { res.push(Object.assign({}, sc, { sandbox: null, error: String(e && e.stack || e) })); }
  }
  fs.writeFileSync(out, JSON.stringify({ start: new Date(START).toISOString(), tz: TZ, seed: n ? seed : null, scenarios: res }, null, 1));
  console.log(`${res.length} scenarios run in the sandbox${n ? ` (${n} random, seed ${seed})` : ''} → ${out}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
