// What a run comes to, worked out from what Home Assistant did in it (truth.json): how long the light was on, when the rule
// was broken, when two runs first differ. The rule's meaning is here, once:
//
//   "the light must not be on while Vacation is on, for longer than N seconds" is broken when the two are on together for
//   longer than N seconds, and is broken from the moment that time together began. With N at 0 any time together breaks it,
//   even one that begins and ends in the same moment. One still going on at the end counts for as long as it has lasted.
const fs = require('fs');
const path = require('path');
const C = require('./cases');

const secs = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0) * (t.split(':').length === 2 ? 60 : 1);
const hm = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
const span = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;

// one run: { on: 'h:mm' the light was on, broken: 'HH:MM' or null, end, light: [[seconds, state]] }
function runFacts(run, vacation, seconds) {
  let light = 'off', away = vacation, lit = null, both = null, on = 0, broken = null;
  const end = secs(C.END), over = (at) => { if (both != null && (at - both > seconds || seconds === 0) && broken == null) broken = both; both = null; };
  for (const [t, id, to] of run.changes) {
    const at = secs(t);
    if (id === C.LIGHT) { if (to === 'on') lit = at; else if (lit != null) { on += at - lit; lit = null; } light = to; } else away = to;
    if (light === 'on' && away === 'on') { if (both == null) both = at; } else over(at);
  }
  over(end);
  if (lit != null) on += end - lit;
  return { on: span(on), broken: broken == null ? null : hm(broken), end: light, light: run.changes.filter(([, id]) => id === C.LIGHT).map(([t, , to, by]) => [secs(t), to, by]) };
}
// when what the light does first differs: all it does in a second, in order, so one that comes on and goes off at once is a
// difference too
function firstAt(a, b) {
  const at = (l, t) => l.filter(([x]) => x === t).map(([, to]) => to).join(' ');
  return [...new Set([...a, ...b].map(([x]) => x))].sort((x, y) => x - y).find((x) => at(a, x) !== at(b, x));
}
const firstDiff = (a, b) => { const t = firstAt(a, b); return t == null ? null : hm(t); };
// whose doing it was, by Home Assistant's own record: the automation behind the change that one run has and the other hasn't
const firstBy = (saved, edited) => { const t = firstAt(saved, edited), of = (l) => (l.find(([x]) => x === t) || [])[2]; return t == null ? null : of(edited) || of(saved) || null; };
const outcome = (saved, edited) => (saved && edited ? 'already broken' : edited ? 'newly broken' : saved ? 'fixed' : 'unchanged');
// a scenario's answer, in the shape of its `want`
// (firstBy apart: a case says when, and Home Assistant says who)
const both = (s, truth) => [s.saved, s.edited].map((t) => runFacts(truth[C.runKey(t, s)], s.day.vacation, s.seconds));
const actor = (s, truth) => firstBy(...both(s, truth).map((r) => r.light));
function facts(s, truth) {
  const [a, b] = both(s, truth);
  const ends = [a, b].map((r) => (r.end === 'off' ? null : C.END));
  return { end: { outcome: outcome(...ends), saved: ends[0], edited: ends[1] }, rule: { outcome: outcome(a.broken, b.broken), saved: a.broken, edited: b.broken }, first: firstDiff(a.light, b.light), on: { saved: a.on, edited: b.on } };
}
// Home Assistant's record: of the published cases, and of the sealed ones, which is made once and handed to both checkouts
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
const truth = { ...read(path.join(__dirname, 'sealed', 'truth.json')), ...read(path.join(__dirname, 'truth.json')) };
module.exports = { truth, facts, actor, runFacts, firstDiff };
