// What the board claims of a run, held to what the run did (0.39.0b16). "Still passes", "as a day with nothing done", "3 scenarios show it":
// each says something of every run there is, and was tested on the few somebody had thought of; four audits in a row found the next one.
// So each is a property here, tried on pairs of runs made up from the random homes of tests/diff/random.js, with one thing changed between
// the two: a brightness, a wait, a stop, another thing done, a minute later. What a run did is read here from its log, by a few lines that
// share nothing with the code that makes the claim (lib/sandbox/outcome.js, compare.js, suggest.js, reach.js).
//
// A finding of this kind ("two different runs were told alike") is fixed by a property here, added or made stricter, never by a test of its
// one example. FB_CLAIMS=<pairs> FB_CLAIMS_SEED=<seed>: weekly 6,000, with the run's own number as the seed. A failure prints the pair.
// Home Assistant itself plays them (tests/lib/bench.js), some two pairs a second: so they are shared among as many of these as there are
// processors, each with a seed of its own, which is the one it prints (FB_CLAIMS_PARTS=1 for one alone).
'use strict';
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const { benched } = require('./lib/bench');
const { make } = require('./diff/random');

const os = require('os');
const { spawn } = require('child_process');

const PAIRS = +(process.env.FB_CLAIMS || 120), PARTS = Math.max(1, Math.min(+(process.env.FB_CLAIMS_PARTS || os.cpus().length), Math.floor(PAIRS / 20))), SEED = +(process.env.FB_CLAIMS_SEED || 2), TZ = 'America/New_York', T0 = Date.parse('2026-01-12T17:00:00Z');
// (reachOf has chances of its own: what the other claims are tried on, and the breaks found by it, stay as they were)
const pairs = L.sbxRandom(SEED), veils = L.sbxRandom(SEED + 7);
let rnd = pairs;
const pick = (l) => l[Math.floor(rnd() * l.length)], maybe = (p) => rnd() < p, copy = (x) => JSON.parse(JSON.stringify(x));

/* ---------- the homes: those of the differential test, with lamps that have a brightness, messages and stops besides */
const LAMPS = { 'input_boolean.y': 'light.y', 'input_boolean.z': 'light.z' }, LAMP = { supported_color_modes: ['brightness'], brightness: null, color_mode: null };
const lists = (a, out = []) => { // every list of actions in a config
  const walk = (l) => { out.push(l); l.forEach((x) => { if (!x || typeof x !== 'object') return; ['then', 'else', 'default'].forEach((k) => { if (x[k]) walk(x[k]); }); (x.choose || []).forEach((o) => walk(o.sequence)); if (x.repeat) walk(x.repeat.sequence); }); };
  walk(a.actions);
  return out;
};
const send = () => (maybe(0.3) ? { action: 'notify.send_message', target: { entity_id: ['notify.a', pick(['notify.b', 'notify.c'])] }, data: { message: pick(['one', 'two']) } } : { action: 'notify.phone', data: { message: pick(['one', 'two', 'three']) } });
// (what a light is asked for: mostly a brightness; now and then a color with a white channel, or to flash, which only the light knows what comes of)
const WHITE = [[0, 0, 0, 255], [255, 255, 255, 0]], asked = () => (maybe(0.12) ? { rgbw_color: pick(WHITE) } : maybe(0.08) ? { flash: pick(['short', 'long']) } : { brightness: pick([1, 40, 128, 255]) });
function dress(sc) {
  const s = JSON.parse(JSON.stringify({ states: sc.states, automations: sc.automations, steps: sc.steps }).replace(/input_boolean\.[yz]/g, (m) => LAMPS[m]));
  // (some start by the clock, so that a day with nothing done has something in it)
  Object.values(s.automations).forEach((a) => { if (maybe(0.4)) a.triggers.push({ trigger: 'time', at: `12:0${pick([0, 1, 2])}:${pick(['20', '45'])}` }); });
  Object.values(s.automations).forEach((a) => lists(a).forEach((l) => {
    l.forEach((x) => { if (x.target && /^light\./.test(x.target.entity_id)) { x.action = x.action.replace('input_boolean', 'light'); if (/turn_on$/.test(x.action) && maybe(0.6)) x.data = asked(); } });
    if (maybe(0.15)) l.splice(Math.floor(rnd() * (l.length + 1)), 0, send());
    if (maybe(0.08)) l.push({ stop: 'enough' });
  }));
  // (what the claims have gone wrong on is more often here: words that wait for something, and one or another thing done first)
  Object.values(s.automations).forEach((a) => {
    const of = pick(['binary_sensor.a', 'binary_sensor.b']), lamp = { entity_id: pick(['light.y', 'light.z']) };
    if (maybe(0.15)) a.actions.unshift({ wait_for_trigger: [{ trigger: 'state', entity_id: of, to: 'on' }], timeout: { seconds: 30 } }, send());
    if (maybe(0.15)) a.actions.unshift({ if: [{ condition: 'state', entity_id: of, state: 'on' }], then: [{ action: 'light.turn_on', target: lamp }], else: [{ action: 'light.turn_off', target: lamp }] });
  });
  const rgbw = maybe(0.3);
  Object.keys(s.states).forEach((id) => { if (id.startsWith('light.')) s.states[id][1] = Object.assign({}, LAMP, rgbw ? { supported_color_modes: ['rgbw'] } : {}, s.states[id][0] === 'on' ? (rgbw ? { brightness: 90, color_mode: 'rgbw', rgbw_color: [9, 9, 9, 9] } : { brightness: 90, color_mode: 'brightness' }) : {}); });
  ['a', 'b', 'c'].forEach((k) => { s.states['notify.' + k] = ['unknown']; });
  return s;
}
const S = (state, attributes) => ({ state: String(state), attributes: attributes || {}, last_changed: new Date(T0 - 36e5).toISOString(), last_updated: new Date(T0 - 36e5).toISOString() });
const itemsOf = (autos) => Object.entries(autos).map(([k, cfg]) => ({ id: 'automation.' + k, cfg }));
const statesOf = (h) => Object.assign(Object.fromEntries(Object.entries(h.states).map(([k, [v, a]]) => [k, S(v, a)])), Object.fromEntries(Object.keys(h.automations).map((k) => ['automation.' + k, S('on')])));
const stepsOf = (l) => l.map((s) => (s.set ? { op: 'set', id: s.set, state: s.to } : s.wait != null ? { op: 'advance', ms: s.wait * 1000 } : s.event ? { op: 'event', type: s.event, data: s.data } : null)).filter(Boolean);
const optsOf = (h, autos) => benched({ states: statesOf(h), items: itemsOf(autos), now: T0, tz: TZ, resolve: () => [], fetch: async () => null, name: (id) => id, condText: () => 'condition', ask: async () => false });

/* ---------- one thing changed: in what is configured, or in what is done. Each hands back what it was called, or null where there is nothing of it here */
const EDITS = {
  brightness: (a) => { const l = lists(a).flat().filter((x) => x.action === 'light.turn_on'); if (!l.length) return null; const x = pick(l), was = (x.data || {}).brightness; x.data = { brightness: pick([1, 40, 128, 255].filter((v) => v !== was)) }; return x; },
  wait: (a) => { const l = lists(a).flat().filter((x) => x.delay); if (!l.length) return null; const x = pick(l); x.delay.seconds += pick([1, 5, 30]); return x; },
  gone: (a) => { const l = pick(lists(a)); return l.length > 1 ? l.splice(Math.floor(rnd() * l.length), 1) : null; },
  stop: (a) => { const l = pick(lists(a)); l.splice(Math.floor(rnd() * (l.length + 1)), 0, { stop: 'here' }); return l; },
  words: (a) => { const l = lists(a).flat().filter((x) => x.action === 'notify.phone'); if (!l.length) return null; const x = pick(l); x.data.message += '!'; return x; },
  message: (a) => { const l = pick(lists(a)), x = send(); l.splice(Math.floor(rnd() * (l.length + 1)), 0, x); return x; },
  other: (a) => { const l = lists(a).flat().filter((x) => /\.turn_(on|off)$/.test(x.action || '')); if (!l.length) return null; const x = pick(l); x.action = x.action.endsWith('on') ? x.action.replace('turn_on', 'turn_off') : x.action.replace('turn_off', 'turn_on'); if (x.action.endsWith('off')) delete x.data; return x; },
  order: (a) => { const l = pick(lists(a)); if (l.length < 2) return null; const i = Math.floor(rnd() * (l.length - 1)); l.splice(i, 2, l[i + 1], l[i]); return l; },
  twice: (a) => { const l = pick(lists(a)), i = Math.floor(rnd() * l.length); l.splice(i, 0, copy(l[i])); return l; },
  mode: (a) => { const m = pick(['single', 'restart', 'queued', 'parallel'].filter((x) => x !== (a.mode || 'single'))); a.mode = m; return m; },
  // (0.39.0b16, an outside audit, C and D: each of these was "exactly the same" once, because what tells a run in short left it out)
  flash: (a) => { const l = lists(a).flat().filter((x) => x.action === 'light.turn_on'); if (!l.length) return null; const x = pick(l); x.data = { flash: (x.data || {}).flash === 'short' ? 'long' : 'short' }; return x; },
  white: (a) => { const l = lists(a).flat().filter((x) => x.action === 'light.turn_on'); if (!l.length) return null; const x = pick(l), was = JSON.stringify((x.data || {}).rgbw_color); x.data = { rgbw_color: WHITE.find((w) => JSON.stringify(w) !== was) }; return x; },
  whom: (a) => { const l = lists(a).flat().filter((x) => x.action === 'notify.send_message'); if (!l.length) return null; const x = pick(l), ids = x.target.entity_id; ids[ids.length - 1] = ['notify.b', 'notify.c'].find((k) => k !== ids[ids.length - 1]); return x; },
  // (asked of another lamp, which may be just as the first one was: then nothing comes of either, and it was still asked of another)
  of: (a) => { const l = lists(a).flat().filter((x) => x.target && /^light\.[yz]$/.test(x.target.entity_id)); if (!l.length) return null; const x = pick(l); x.target = { entity_id: x.target.entity_id === 'light.y' ? 'light.z' : 'light.y' }; return x; },
  // (the same thing asked for in another way: what comes of it is the same, what was asked isn't)
  asked: (a) => { const l = lists(a).flat().filter((x) => x.action === 'light.turn_on' && (x.data || {}).brightness === 255); if (!l.length) return null; const x = pick(l); x.data = { brightness_pct: 100 }; return x; },
};
const DOES = {
  later: (l) => { const w = l.map((s, i) => (s.op === 'advance' ? i : -1)).filter((i) => i >= 0); if (w.length < 2) return null; const [i, j] = [pick(w.slice(0, -1)), w[w.length - 1]], ms = Math.min(pick([1000, 7000, 30000]), l[j].ms - 1000); if (i === j || ms <= 0) return null; l[i].ms += ms; l[j].ms -= ms; return ms; },
  another: (l) => { const s = l.filter((x) => x.op === 'set'); if (!s.length) return null; const x = pick(s); x.state = x.id === 'sensor.t' ? String(pick([0, 12, 22, 35])) : x.state === 'on' ? 'off' : 'on'; return x; },
  again: (l) => { const s = l.map((x, i) => (x.op !== 'advance' ? i : -1)).filter((i) => i >= 0); if (!s.length) return null; const i = pick(s); l.splice(Math.floor(rnd() * l.length), 0, copy(l[i])); return l[i]; },
  not: (l) => { const s = l.map((x, i) => (x.op !== 'advance' ? i : -1)).filter((i) => i >= 0); if (!s.length) return null; return l.splice(pick(s), 1); },
  // (by hand, what the function sets too)
  hand: (l) => { const x = { op: 'set', id: pick(['light.y', 'light.z', 'input_boolean.x']), state: pick(['on', 'off']) }; if (maybe(0.5)) l.push({ op: 'advance', ms: 70000 }, x, { op: 'advance', ms: 5000 }); else l.splice(Math.floor(rnd() * l.length), 0, x); return x; },
  // (it ends a moment after the last thing done: what a rule gives time for isn't over then)
  short: (l) => { const i = l.map((s) => s.op).lastIndexOf('advance'); if (i < 1 || i !== l.length - 1 || l[i].ms <= 2000) return null; l[i].ms = pick([1000, 2000]); return l[i]; },
  nothing: (l) => { const ms = l.reduce((n, x) => n + (x.op === 'advance' ? x.ms : 0), 0); l.splice(0, l.length, { op: 'advance', ms }); return ms; },
};
const change = (of, on) => { for (let i = 0; i < 30; i++) { const k = pick(Object.keys(of)), what = of[k](on); if (what) return k; } return null; };

/* ---------- what a run did, read from its log here and nowhere else */
// each thing as it was from when to when: { id: [[t, state, brightness]] }, which of them the function changed (parts: its state 0, its brightness 1), and what was sent: [[t, by, words]]
function laneOf(log, states, t0) {
  const by = {}, now = {}, own = new Set(), at = new Map(log.map((e) => [e.id, e]));
  const called = (e) => { for (let c = e, k = 0; c && k < 60; k++) { if (c.kind === 'call') return true; c = at.get(c.cause); } return false; };
  Object.entries(states).forEach(([id, s]) => { if (!/^automation\./.test(id)) { now[id] = [s.state, (s.attributes || {}).brightness || null]; by[id] = [[t0, ...now[id]]]; } });
  log.forEach((e) => {
    if (e.kind !== 'state' || !by[e.key]) return;
    const was = now[e.key], is = [String(e.to), e.attrs && 'brightness' in e.attrs ? e.attrs.brightness || null : was[1]];
    if (e.by !== 'you' && called(e)) [0, 1].forEach((i) => { if (is[i] !== was[i]) own.add(e.key + '|' + i); });
    if (is[0] !== was[0] || is[1] !== was[1]) { now[e.key] = is; by[e.key].push([e.t, ...is]); }
  });
  return { by, own: new Set([...own].map((k) => k.split('|')[0])), parts: own, sent: log.filter((e) => e.kind === 'call' && e.svc === 'notify.phone').map((e) => [e.t, e.key, (e.data || {}).message]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)) };
}
// ... each automation's runs that began: [[when, how it ended, the first thing it did]]
const RUNS = new WeakMap();
function runsIn(log, id) {
  const kept = RUNS.get(log) || new Map();
  RUNS.set(log, kept);
  if (!kept.has(id)) kept.set(id, readRuns(log, id));
  return kept.get(id);
}
function readRuns(log, id) {
  return log.filter((e) => e.kind === 'run' && e.key === id && e.started != null && !(e.outcome === 'cancelled' && !e.acted)).sort((a, b) => a.started - b.started || a.id - b.id)
    .map((e) => { const c = log.find((x) => x.kind === 'call' && x.key === id && x.cause === e.cause); return [e.started, e.outcome, c ? c.svc + ' ' + (c.ents || []).join() : null]; });
}
// ... and ALL of it, for "the same": every line of the log that is something done (a state changed, something asked of Home Assistant, an event,
// a message, a run that began), with everything it has but what only says where in the log it is and why it came about. Written as what to leave
// out, so that anything a line gets later counts here before anyone thinks of it
const ASIDE = ['id', 'cause', 'follows', 'vars', 'why', 'text', 'partly'];
const canonOf = (v) => (Array.isArray(v) ? v.map(canonOf) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonOf(v[k])])) : v);
const wholeOf = (log) => log.filter((e) => ['state', 'call', 'event', 'mqtt'].includes(e.kind) || (e.kind === 'run' && e.started != null))
  .map((e) => JSON.stringify(canonOf(Object.fromEntries(Object.entries(e).filter(([k]) => !ASIDE.includes(k)).concat(e.kind === 'call' ? [['ents', (e.ents || []).slice().sort()]] : [])))));
// (stopped at the sandbox's limit, as something that goes round for ever: the log says so for good. `eng.halted` says it only until the next step,
// and a weekly run of 20,000 found the one home in which the loop began two steps before the end)
const looped = (log) => log.some((e) => e.gap === 'halted');
const near = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x[0] - b[i][0]) < 1000 && JSON.stringify(x.slice(1)) === JSON.stringify(b[i].slice(1)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// (what it was for less than a second on the way to something else is how long it took to say so)
const calm = (l) => l.filter((x, i) => !l[i + 1] || l[i + 1][0] - x[0] >= 1000).filter((x, i, m) => !i || !same(x.slice(1), m[i - 1].slice(1)));
// how long it was so, in all
const spent = (lane, state, end) => lane.reduce((n, x, i) => n + (x[1] === state ? (lane[i + 1] ? lane[i + 1][0] : end) - x[0] : 0), 0);

/* ---------- a scenario, as Explore plays and takes in one */
async function play(h, autos, steps) {
  const o = optsOf(h, autos), eng = new L.Sandbox(o);
  eng.t0 = eng.now;
  await eng.start();
  for (const s of steps) await L.sbxDoStep(eng, s);
  return eng;
}

const wrong = {}, seen = {};
const NAMES = {
  same: 'Compare: where nothing is said to happen differently, everything was as in the other version, at the same times',
  self: 'Compare: a version beside itself does nothing differently, and what it passes it still passes',
  exact: '"exactly the same" is said only of two runs with the same lines in their logs: all that was done, asked and sent, of whom and with what',
  sides: 'a rule of two things is told alike whichever of them is written first',
  idle: '"as a day with nothing done" is said only of a scenario in which all the function sets was so at the same times',
  mark: '... and two scenarios are taken for one another only then',
  ended: 'runs told alike are as many, ended alike and began with the same',
  shown: '"shown by n scenarios" counts scenarios in which the rule came up',
  rule: 'a rule that is offered held in every scenario it was read from',
  played: 'what is shown of a scenario goes on until all that is said of it has happened, and for as long',
  span: '"for at least ... and at most ..." are the shortest and the longest of those that end alike, and the scenario shown for it is one',
  recorded: 'a check made of a scenario passes at once on what it was made of',
  reach: 'where one thing isn\'t known, what a check says all the same of a state or a run is so whatever that thing was',
};
const claim = (k, ok, pair) => { seen[k] = (seen[k] || 0) + 1; if (!ok) (wrong[k] = wrong[k] || []).push(pair()); };

// (0.39.3) conditions said as templates, now and then of a thing nothing else here names, in an integration's own domain (no list of domains has it)
function veiled(h, id) {
  const l = copy(h), own = 'vendor_thing.x';
  let has = false;
  const walk = (x) => {
    if (Array.isArray(x)) return x.map(walk);
    if (!x || typeof x !== 'object') return x;
    if (x.condition !== 'state' || typeof x.state !== 'string' || x.for || x.attribute || !maybe(0.5)) return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
    const of = id.startsWith('binary_sensor.') && maybe(0.6) ? own : x.entity_id;
    if (of === own) has = true;
    return { condition: 'template', value_template: `{{ is_state('${of}', '${x.state}') }}` };
  };
  Object.values(l.automations).forEach((a) => ['conditions', 'actions'].forEach((k) => { if (a[k]) a[k] = walk(a[k]); }));
  if (has) l.states[own] = [pick(['on', 'off'])];
  return { l, own: has ? own : id };
}
async function reachOf(h) {
  const { l, own } = veiled(h, pick(Object.keys(h.states).filter((k) => !k.startsWith('notify.')))), items = Object.keys(l.automations), states = statesOf(l), o = optsOf(l, l.automations), steps = stepsOf(l.steps);
  const expect = Object.keys(l.states).filter((k) => !k.startsWith('notify.')).map((k) => ({ k: 'state', id: k, state: k === 'sensor.t' ? '22' : 'on' })).concat(items.flatMap((k) => ['ran', 'notran'].map((x) => ({ k: x, id: 'automation.' + k }))));
  const say = (at) => L.runCheck(L.cleanCheck({ id: 'c1', name: 'c', at: T0, start: Object.fromEntries(Object.entries(states).filter(([k]) => k !== own || at).map(([k, v]) => [k, L.startOf(k === own ? S(at[0], Object.assign({}, v.attributes, at[1])) : v, T0)])), items: items.map((k) => 'automation.' + k), steps, answers: [], expect }), o);
  const un = await say(null), values = own === 'sensor.t' ? [['0'], ['12'], ['22'], ['35']] : own.startsWith('light.') ? [['off', { brightness: null, color_mode: null }], ['on', { brightness: 90 }]] : [['off'], ['on']], all = [];
  for (const v of values) all.push(await say(v));
  if (all.some((r) => r.log && looped(r.log)) || looped(un.log)) return;
  un.res.forEach((r, i) => { if (r.says !== 'ok' && r.says !== 'broken') { seen.unsaid = (seen.unsaid || 0) + 1; return; } claim('reach', all.every((x) => x.res[i].says === r.says), () => ({ unknown: own, of: expect[i], said: r.says, each: all.map((x) => x.res[i].says), far: un.far && [...un.far], gaps: un.gaps, config: l.automations, states: l.states, steps })); });
}

async function pairOf(h) {
  const items = Object.keys(h.automations), steps = stepsOf(h.steps), states = statesOf(h);
  /* ---- one thing changed in what is configured: Compare */
  const edited = copy(h.automations), id = pick(items), how = change(EDITS, edited[id]);
  const c = L.cleanCheck({ id: 'c1', name: 'c', at: T0, start: Object.fromEntries(Object.entries(states).map(([k, v]) => [k, L.startOf(v, T0)])), items: items.map((k) => 'automation.' + k), steps, answers: [], expect: Object.keys(h.states).map((k) => ({ k: 'state', id: k, state: 'on' })) });
  const o = optsOf(h, h.automations), ran = async (autos) => L.cmpRun(c, o, { items: itemsOf(autos) });
  const [A, B, A2] = [await ran(h.automations), await ran(edited), await ran(h.automations)];
  const one = L.cmpPut(c, A, B), [a, b] = [A, B].map((r) => laneOf(r.log, states, T0)), pair = () => ({ how, id, saved: h.automations[id], edited: edited[id], steps, states: h.states });
  // (one that goes round for ever is stopped, and "can't tell" is what is said of it)
  const holds = (rows, ...l) => rows.every((r) => (l.some((x) => looped(x.log)) ? r.outcome === 'cant' : r.outcome === 'same' || r.outcome === 'already'));
  if (!L.cmpDiffers(one)) claim('same', same(a.by, b.by) && same(a.sent, b.sent) && holds(one.rows, A, B), pair);
  if (one.same === true) claim('exact', same(wholeOf(A.log), wholeOf(B.log)), () => Object.assign({ only: [[A, B], [B, A]].map(([p, q]) => { const l = wholeOf(q.log); return wholeOf(p.log).filter((x) => !l.includes(x)).slice(0, 3); }) }, pair()));
  const self = L.cmpPut(c, A, A2);
  claim('self', !L.cmpDiffers(self) && self.same !== false && holds(self.rows, A), () => Object.assign({ unsure: self.unsure, rows: self.rows.filter((r) => r.outcome !== 'same' && r.outcome !== 'already').map((r) => [r.x.id, r.outcome]), whole: h.automations }, pair()));
  /* ---- how its runs ended */
  for (const k of items) {
    const key = 'automation.' + k, [x, y] = [A, B].map((r) => L.endedOf(key, r.log, r.going)), [p, q] = [A, B].map((r) => runsIn(r.log, key).map((z) => z.slice(1)));
    if (same(x, y)) claim('ended', same(p.map(String).sort(), q.map(String).sort()), pair);
    claim('ended', x ? x.did.reduce((n, d) => n + d.n, 0) === p.length : !p.length, pair);
  }
  /* ---- one thing changed in what is done: Explore and Shake it */
  const ways = [steps];
  for (let i = 0; i < 3; i++) { const l = copy(steps); if (change(DOES, l)) ways.push(l); }
  ways.push([{ op: 'advance', ms: steps.reduce((n, s) => n + (s.op === 'advance' ? s.ms : 0), 0) }]);
  const ex = L.reachNew(items.map((k) => 'automation.' + k)), got = [];
  for (const l of ways) { const eng = await play(h, h.automations, l), look = L.reachHarvest(ex, { eng, steps: l }, { shake: true }); got.push({ l, eng, look, sc: look.sc, lane: laneOf(eng.log, states, T0), end: eng.now }); }
  const told = (x) => ({ config: h.automations, states: h.states, scenarios: x.map((s) => s.l) });
  // (one that is still going as the scenario ends began too)
  const began = (x, k) => runsIn(x.eng.log, 'automation.' + k).map((z) => [z[0]]).concat(L.sbxGoing(x.eng).filter((g) => g.key === 'automation.' + k).map((g) => [g.t])).sort((a, b) => a[0] - b[0]);
  const part = (x, k) => { const [id, i] = k.split('|'); return calm(x.lane.by[id].map((z) => [z[0], z[1 + +i]])); };
  const alike = (x, y) => [...new Set([...x.lane.parts, ...y.lane.parts])].every((k) => near(part(x, k), part(y, k))) && near(x.lane.sent, y.lane.sent) && items.every((k) => near(began(x, k), began(y, k)));
  // (where the two part: that is what a failure is read by)
  const parts = (x, y) => [x, y].map((z) => ({ was: Object.fromEntries(Object.entries(z.lane.by).filter(([k]) => !near(x.lane.by[k], y.lane.by[k])).map(([k, l]) => [k, l.map(([t, ...v]) => [(t - T0) / 1000, ...v].join(' '))])), sent: z.lane.sent.map(([t, ...v]) => [(t - T0) / 1000, ...v].join(' ')), runs: Object.fromEntries(items.map((k) => [k, runsIn(z.eng.log, 'automation.' + k).map(([t, ...v]) => [(t - T0) / 1000, ...v].join(' '))])) }));
  const idle = got[got.length - 1];
  got.slice(0, -1).forEach((x, i) => {
    const d = L.outcomeDiff(x.sc, idle.sc, x.eng.real);
    if (x.sc.ms === idle.sc.ms && !Object.values(d).some((l) => l.length)) claim('idle', alike(x, idle), () => Object.assign({ differs: parts(x, idle) }, told([x, idle])));
    got.slice(i + 1).forEach((y) => items.forEach((k) => { const [p, q] = [x, y].map((z) => L.endedOf('automation.' + k, z.eng.log, L.sbxGoing(z.eng))); if (same(p, q)) claim('ended', same(...[x, y].map((z) => runsIn(z.eng.log, 'automation.' + k).map((r) => String(r.slice(1))).sort())), () => told([x, y])); }));
    got.slice(i + 1, -1).forEach((y) => { if (L.sigOf(x.look.out) + L.wholeSig(x.sc) === L.sigOf(y.look.out) + L.wholeSig(y.sc)) claim('mark', alike(x, y), () => Object.assign({ differs: parts(x, y) }, told([x, y]))); });
  });
  /* ---- the rules it offers */
  const laneAt = (x) => L.ruleLanes(x.eng.log, T0, (k) => states[k] || null), up = (x, r) => L.runRule(r, laneAt(x), x.end, []);
  L.suggestRules(ex.runs, states).forEach((s) => {
    const res = got.map((x) => up(x, s.x));
    // (0.39.0b16, an outside audit, F: one that ended before the rule's time was up showed nothing, and was counted)
    const came = res.filter((r) => r.ok && !r.idle && !(r.unsure || []).length).length, open = res.filter((r) => (r.unsure || []).length).length;
    if (open) seen.open = (seen.open || 0) + 1;
    claim('shown', s.of === got.length && s.n <= came && s.open === open, () => Object.assign({ rule: s, came, open }, told(got)));
    claim('rule', res.every((r) => r.ok || (r.unsure || []).length), () => Object.assign({ rule: s }, told(got)));
  });
  /* ---- a rule of two things, and the same with its sides changed over (0.39.0b16, an outside audit, B: both of one entity, one of them its brightness).
     Whether it holds, and what of it can't be told, are the same either way. Whether it came up is not: it comes up while the second is so */
  {
    const SIDES = [['light.y', null, 'on'], ['light.y', 'brightness', '128'], ['light.z', null, 'on'], ['light.z', 'brightness', '40'], ['light.y', 'brightness', '90']];
    const [p, q] = [pick(SIDES), pick(SIDES)], x = pick(got), side = (s, o) => Object.assign({ [o ? 'other' : 'id']: s[0], [o ? 'otherIs' : 'is']: s[2] }, s[1] ? { [o ? 'otherAttr' : 'attr']: s[1] } : {});
    const said = async (m, n) => { const r = await L.runCheck(L.cleanCheck(Object.assign({}, c, { steps: x.l, expect: [Object.assign({ k: 'apart', secs: 5 }, side(m, false), side(n, true))] })), o); return [r.res.length === 1 && r.res[0].ok, (r.res[0].unsure || []).length > 0, (r.gaps || []).filter((g) => g.why === 'vague').map((g) => g.id).sort().join()]; };
    if (!looped(x.eng.log) && !(p[0] === q[0] && p[1] === q[1])) { const [u, v] = [await said(p, q), await said(q, p)]; if (u[1] || u[2]) seen.unsure = (seen.unsure || 0) + 1; claim('sides', same(u, v), () => Object.assign({ sides: [p, q], said: [u, v] }, told([x]))); }
  }
  /* ---- what is shown of each, the shortest and the longest, and a check of it */
  const ends = new Map();
  got.forEach((x) => { const k = L.sigOf(x.look.out); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(x); });
  ex.idle.set(idle.sc.ms, { out: idle.look.out, at: T0, did: idle.sc.did, end: idle.sc.end, held: idle.sc.held, ms: idle.sc.ms });
  const res = L.reachResult(ex);
  for (const m of res.outcomes) {
    const all = ends.get(L.sigOf(m.out)) || [], w = m.wide;
    claim('span', all.length === m.n, () => told(all));
    if (!w || w.attr) continue;
    const of = all.filter((x) => x.sc.ms === res.all.get(m.key).ms).map((x) => spent(x.lane.by[w.id], w.state, x.end)), far = res.all.get(w.far), fe = far && await play(h, h.automations, far.steps);
    claim('span', !!fe && of.length === w.n && Math.min(...of) === w.lo && Math.max(...of) === w.hi && spent(laneOf(fe.log, states, T0).by[w.id], w.state, fe.now) === (w.more ? w.hi : w.lo), () => Object.assign({ wide: w, of }, told(all)));
  }
  for (const x of got) {
    const e = await play(h, h.automations, L.reachSteps(x.sc, false, ex.idle.get(x.sc.ms))), lane = laneOf(e.log, states, T0), upTo = (l) => l.filter((z) => z[0] <= e.now);
    const lasts = [...x.lane.own].some((k) => { const l = x.lane.by[k], z = l[l.length - 1]; return z[1] !== l[0][1]; });
    claim('played', [...x.lane.own].every((k) => { const l = x.lane.by[k]; return same(lane.by[k], upTo(l)) && l.filter((z) => z[0] > e.now).length === 0; }) && same(lane.sent, x.lane.sent) && (!lasts || e.now === x.end), () => told([x]));
    const expect = L.outcomeExpect(x.look.out), k = expect.length && !looped(x.eng.log) ? L.cleanCheck(Object.assign({}, c, { steps: x.l, expect })) : null;
    if (k) { const r = await L.runCheck(k, o); claim('recorded', r.res.every((z) => z.ok) && !r.unsure, () => Object.assign({ expect, got: r.res.map((z) => z.got), unsure: r.unsure }, told([x]))); }
  }
}

// each part's own: what it found, handed to whoever began it
const part = (k) => new Promise((done) => {
  const p = spawn(process.execPath, [__filename], { env: Object.assign({}, process.env, { FB_CLAIMS: String(Math.ceil(PAIRS / PARTS)), FB_CLAIMS_SEED: String(SEED + k * 1000003), FB_CLAIMS_PARTS: '1', FB_CLAIMS_TELL: '1', NODE_TEST_CONTEXT: '' }), stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', (code) => { const l = out.split('\n').find((x) => x.startsWith('@@')); done(l ? JSON.parse(l.slice(2)) : { seen: {}, wrong: { part: [{ seed: SEED + k * 1000003, code, out: out.slice(-2000) }] } }); });
});

(async () => {
  const began = Date.now(), homes = PARTS > 1 ? [] : make(PAIRS, SEED);
  if (PARTS > 1) {
    (await Promise.all(Array.from({ length: PARTS }, (_, k) => part(k)))).forEach((r) => {
      Object.entries(r.seen).forEach(([k, n]) => { seen[k] = (seen[k] || 0) + n; });
      Object.entries(r.wrong).forEach(([k, l]) => { wrong[k] = (wrong[k] || []).concat(l); });
    });
    check('0.39.0b16 claims: every part of it was gone through', !wrong.part, wrong.part);
  }
  for (const sc of homes) {
    // (what follows something else there is a plain sensor here)
    Object.keys(Object.assign({}, sc.derived, sc.mqtt)).forEach((id) => { sc.states[id] = [id.startsWith('sensor.') ? '14' : 'off']; });
    const h = dress(sc);
    rnd = veils;
    await reachOf(h);
    rnd = pairs;
    await pairOf(h);
  }
  if (process.env.FB_CLAIMS_TELL) {
    const least = (l) => l.sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length);
    process.stdout.write('@@' + JSON.stringify({ seen, wrong: Object.fromEntries(Object.entries(wrong).map(([k, l]) => [k, least(l).map((x, i) => (i ? 1 : Object.assign({ seed: SEED, pairs: PAIRS }, x)))])) }) + '\n');
    return;
  }
  if (process.env.FB_CLAIMS) console.log(`${PAIRS} pairs, seed ${SEED}, ${Math.round((Date.now() - began) / 1000)} s: ${Object.entries(seen).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  Object.entries(NAMES).forEach(([k, name]) => check('0.39.0b16 claims: ' + name, !wrong[k] && seen[k] > 0, wrong[k] ? { seed: SEED, wrong: wrong[k].length, of: seen[k], first: wrong[k].sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length)[0] } : 'it never came up, so nothing was tried'));
})();
