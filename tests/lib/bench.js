// The bench for the Node suites (0.39.0b16): Home Assistant's own core in its own process, as the integration runs it (custom_components/
// functions_board/bench/child.py), asked straight from here. So what the board makes of a scenario is tried on what Home Assistant does with it,
// and not on a stand-in for that. It needs the Python environment the backend tests use (sh tests/setup.sh backend).
//   benchFor(o) → what a Sandbox takes as o.bench, for a home that is only these settings: its states are the test's, its registries what
//   o.resolve and o.entityOf say of the areas, labels and devices the configs name, its services those the configs call.
//   spec.led: { entity: what the integration would look up of what led up to how it is (host.py: Lead) }: the board is given it with the answer, as at home.
//   playOn(home, led) → what answers functions_board/bench for a whole home (the board suites' fake): home() is what home_of.py makes of a real one,
//   read once for each home a page names, as the integration reads it. led: as spec.led, or (entity, its state) → that.
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const lib = require('./board-lib');

const ROOT = path.join(__dirname, '..', '..');
const python = () => process.env.FB_PYTHON || ['venv314', 'venv', 'tests/venv'].map((d) => path.join(ROOT, d, 'bin', 'python')).find((p) => fs.existsSync(p)) || 'python3';

// whether the Home Assistant these are played on has this of its own ('button/trigger.py', and what is in it): what a later one brought can't be asked of an older
const haHas = (file, text = '') => {
  const dir = path.join(path.dirname(path.dirname(python())), 'lib'), at = fs.readdirSync(dir).map((d) => path.join(dir, d, 'site-packages', 'homeassistant', 'components', file)).find((f) => fs.existsSync(f));
  return !!at && fs.readFileSync(at, 'utf8').includes(text);
};

let child = null, n = 0;
const wait = new Map();
process.on('exit', () => { if (wait.size) { console.error(`the suite ended with ${wait.size} questions to the bench unanswered`); process.exitCode = process.exitCode || 1; } });
function start() {
  child = spawn(python(), ['-B', path.join(ROOT, 'custom_components', 'functions_board', 'bench', 'child.py')], { env: Object.assign({}, process.env, { PYTHONHASHSEED: '0' }), stdio: ['pipe', 'pipe', process.env.FB_BENCH_LOG ? 'inherit' : 'pipe'] });
  // (what it said last, for when it stops: a suite once ended after three seconds with nothing to say why)
  let last = '';
  if (child.stderr) { child.stderr.on('data', (d) => { last = (last + d).slice(-2000); }); child.stderr.unref && child.stderr.unref(); }
  readline.createInterface({ input: child.stdout }).on('line', (l) => { const m = JSON.parse(l); if (process.env.FB_BENCH_RAW) console.log('<', l.slice(0, 200)); if (m.ready) return; const w = wait.get(m.id); wait.delete(m.id); if (m.error && process.env.FB_BENCH_LOG) console.error('BENCH', m.error, m.trace); if (!wait.size) child.unref(); w(m); });
  child.on('exit', (code, signal) => { const all = [...wait.values()]; wait.clear(); child = null; all.forEach((w) => w({ error: `the bench stopped (${code == null ? signal : code}) ${last}`.trim() })); });
  child.stdout.unref && child.stdout.unref(); child.stdin.unref && child.stdin.unref();
}
function tell(m) {
  if (!child) start();
  if (process.env.FB_BENCH_TEE) { m.id = n + 1; fs.appendFileSync(process.env.FB_BENCH_TEE, JSON.stringify(m) + '\n'); }  // (to play it again: child.py < that file)
  return new Promise((r) => { m.id = ++n; wait.set(m.id, r); child.ref(); if (process.env.FB_BENCH_RAW) console.log('>', JSON.stringify(m).slice(0, 300)); child.stdin.write(JSON.stringify(m) + '\n'); });
}
// what the configs name of areas, labels, floors and devices, and of entities by their registry id, as registries
function regOf(o, text, options) {
  const ents = new Map(), reg = { areas: [], floors: [], labels: [], devices: [], entities: [] }, ent = (id) => { if (!ents.has(id)) ents.set(id, { entity_id: id, labels: [] }); return ents.get(id); };
  const seen = new Set();
  const walk = (x) => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    Object.entries(x).forEach(([k, v]) => {
      const kind = { area_id: 'area', floor_id: 'floor', label_id: 'label', device_id: 'device' }[k];
      if (kind) lib.toList(v).forEach((id) => {
        if (typeof id !== 'string' || seen.has(kind + id)) return;
        seen.add(kind + id);
        const l = o.resolve ? o.resolve(kind + ':' + id) || [] : [];
        if (kind === 'device') { reg.devices.push({ id, name: id }); l.forEach((e) => { ent(e).device_id = id; }); }
        if (kind === 'area') { reg.areas.push({ area_id: id, name: id }); l.forEach((e) => { ent(e).area_id = ent(e).area_id || id; }); }
        if (kind === 'label') { reg.labels.push({ label_id: id, name: id }); l.forEach((e) => ent(e).labels.push(id)); }
        if (kind === 'floor') { reg.floors.push({ floor_id: id, name: id }); reg.areas.push({ area_id: 'of_' + id, name: 'of ' + id, floor_id: id }); l.forEach((e) => { ent(e).area_id = ent(e).area_id || 'of_' + id; }); }
      });
      if (k === 'entity_id' && o.entityOf) lib.toList(v).forEach((id) => { if (typeof id === 'string' && !id.includes('.')) { const e = o.entityOf(id); if (e) ent(e).id = id; } });
      walk(v);
    });
  };
  walk(text);
  if (o.devOf) Object.keys(o.states || {}).forEach((e) => { const d = o.devOf(e); if (d) ent(e).device_id = d; });
  (o.zwave ? Object.keys(o.zwave) : []).forEach((d) => { if (!reg.devices.some((x) => x.id === d)) reg.devices.push({ id: d, name: d }); });
  reg.devices.forEach((d) => { d.name = (o.devNames || {})[d.id] || d.name; });
  Object.entries(options || {}).forEach(([id, x]) => { ent(id).options = x; });
  reg.entities = [...ents.values()];
  return reg;
}
function servicesOf(text) {
  const out = {};
  for (const m of JSON.stringify(text).matchAll(/"([a-z_][a-z0-9_]*)\.([a-z0-9_]+)"/g)) if (!/^(light|switch|sensor|binary_sensor|automation|script|input_.*|timer|counter|cover|fan|climate|lock|media_player|vacuum|person|zone|sun|homeassistant|scene|group|template|number|select|button|valve|humidifier|siren|event|water_heater|lawn_mower|alarm_control_panel|update|schedule|text|date|time|datetime|calendar|todo|remote|camera|image|device_tracker|mqtt|persistent_notification)$/.test(m[1])) (out[m[1]] = out[m[1]] || {})[m[2]] = {};
  return out;
}
// What it answered. Home Assistant goes on without a piece it stumbled over, so a scenario in which it did is no answer at all here: any suite sees it.
const said = (r) => {
  const wrong = r.error || (r.out.stumbled || []).join('; ');
  return wrong ? { error: process.env.FB_BENCH_LOG && r.trace ? wrong + '\n' + r.trace : wrong } : r.out;
};
// FB_BENCH_CACHE=<folder>: what it answered is kept there, and is the answer when the same is asked again. A scenario comes out the same every time, so
// this is for trying many breaks of what reads one (lib/sandbox/outcome.js, rules.js, reach.js) on the same thousands of them; whose seeds to run
// a break with (tests/mutants.json, env) is found so. Another bench or Home Assistant keeps its answers apart
const KEPT = process.env.FB_BENCH_CACHE || '';
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex').slice(0, 40);
const whose = () => { const dir = path.join(ROOT, 'custom_components', 'functions_board', 'bench'); return (whose.of = whose.of || sha([fs.realpathSync(python()), ...fs.readdirSync(dir).filter((f) => f.endsWith('.py')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))].join('\n'))); };
async function keptOr(what, ask) {
  const dir = path.join(KEPT, whose().slice(0, 12)), file = path.join(dir, sha(what) + '.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* not asked before */ }
  const got = await ask();
  if (got.error || got.out.gone) return got;
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + process.pid, JSON.stringify(got)); fs.renameSync(file + process.pid, file);
  return got;
}
// a set, with what was looked up of each state in it that is the home's own, or as it was recorded
function ledBy(play, led) {
  const past = {}, of = typeof led === 'function' ? led : (id) => led[id];
  Object.entries(play.states || {}).forEach(([id, s]) => { const x = s && (s.live || s.recorded) && of(id, s); if (x) past[id] = x; });
  return Object.keys(past).length ? Object.assign({}, play, { past: Object.assign(past, play.past) }) : play;
}
function benchFor(o = {}, spec = {}) {
  const known = new Map(), toldIt = new Set();
  const ask = async ({ sets, plays }) => {
    // (all of it said in one go, each set with what is played on it: what is asked at the same time by another suite's scenario comes after)
    const got = [], past = {}, told = Object.entries(sets).map(([key, sent]) => {
      const play = ledBy(sent, spec.led || {});
      if (play.past) past[key] = play.past;
      const text = [play.items, play.scripts, play.derived, play.scenes];
      const home = Object.assign({ config: Object.assign({ time_zone: o.tz || 'America/New_York', latitude: 40.7128, longitude: -74.006 }, spec.config), states: {}, reg: regOf(o, text, spec.options), services: Object.assign(servicesOf(text), { script: Object.keys(o.states || {}).filter((x) => x.startsWith('script.')).map((x) => x.slice(7)) }) }, spec.home);
      return [key, [{ op: 'home', key, spec: home }, { op: 'set', key, home: key, play }]];
    });
    const by = new Map(told);
    if (KEPT) {
      // (by what is played and on what, not by the name either went by here. A set is told once, and to the process only once something is asked of it)
      by.forEach((l, k) => { toldIt.delete(k); known.set(k, [l, sha(JSON.stringify(l.map((m) => Object.assign({}, m, { key: '', home: '' }))))]); });
      return { plays: (await Promise.all(plays.map((p) => (!known.has(p.set) ? { out: { gone: true } } : keptOr(known.get(p.set)[1] + JSON.stringify(Object.assign({}, p, { set: '', sid: '' })), () => {
        if (!toldIt.has(p.set)) { toldIt.add(p.set); known.get(p.set)[0].forEach((m) => tell(m)); }
        return tell(Object.assign({ op: 'play' }, p));
      }))))).map(said), past };
    }
    [...new Set(plays.map((p) => p.set))].forEach((k) => { (by.get(k) || []).forEach((m) => tell(m)); plays.forEach((p, i) => { if (p.set === k) got[i] = tell(Object.assign({ op: 'play' }, p)); }); });
    return { plays: (await Promise.all(got)).map(said), past };
  };
  return new lib.Bench(Object.assign({ ask }, spec.led ? { states: () => o.states } : {}));
}
let there = [], named = 0;  // the homes the process has (it keeps three)
function playOn(home, led = {}) {
  const kept = new Map(), sets = new Map();
  return async ({ home: key, sets: sent, plays }) => {
    // (as host.py: once its settings, its registries or its services are others it is another home, and what was played on it is asked for again)
    const now = home(), mark = JSON.stringify([now.config, now.reg, now.services]);
    if (kept.has(key) && kept.get(key).mark !== mark) { kept.clear(); sets.clear(); }
    if (!kept.has(key)) { if (kept.size > 3) kept.delete(kept.keys().next().value); kept.set(key, { mark, name: 'h' + ++named, spec: JSON.parse(JSON.stringify(now)) }); }
    const { name, spec } = kept.get(key);
    if (!child || !there.includes(name)) { if (!child) there = []; there = there.concat(name).slice(-3); tell({ op: 'home', key: name, spec }); }
    const past = {};
    Object.entries(sent).forEach(([k, what]) => {
      const play = ledBy(what, led);
      if (play.past) past[k] = play.past;
      sets.set(k, 's' + ++named); tell({ op: 'set', key: sets.get(k), home: name, play });
    });
    const got = await Promise.all(plays.map((p) => (sets.has(p.set) ? tell(Object.assign({ op: 'play' }, p, { set: sets.get(p.set) })) : { out: { gone: true } })));
    return { plays: got.map(said), past };
  };
}
// what a test gives a Sandbox, on the bench as what the board gives it is
const benched = (o, spec) => (o.bench ? o : Object.assign({ bench: benchFor(o, spec) }, o));
module.exports = { benched, benchFor, playOn, tell, haHas };
