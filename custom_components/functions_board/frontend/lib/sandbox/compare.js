// The sandbox: an edit compared with what is saved. The same scenario (a saved check, or a period of recorded history) is run
// twice by the one check runner (checks.js), on the saved configs and on the edited ones, and what came of the two is put side
// by side: each expectation's outcome, the first thing that happens differently, and what each entity did.
import { canon } from '../constants.js';
import { pairUp } from '../pairs.js';
import { aboutOf, playCheck, runCheck } from './checks.js';
import { unknownReach } from './known.js';
import { allDiff, allOf, effectOf, effectSig, tells } from './outcome.js';
import { vagueWords } from './engine_vague.js';
import { OWN_NEAR, sbxOwn } from './past.js';
import { isRule, ruleEnts, ruleLanes, runRule } from './rules.js';
import { asBegun, startNew, startWith } from './start.js';
import { attrStr, localAt } from './values.js';

// (0.39.2) What goes by a helper whose settings are edited, however far: those that are worked out from others alone, so that begin again as the
// edited ones make them (anew, the edited ones among them unless they keep something of their own), and those that keep something, or that something
// starts, and are as they were left (held). derived: id → { rule, reads }, as a run has them; ids: the edited ones
const holds = (d) => !d || !d.rule || d.rule.kind === 'mqtt' || !!d.rule.on || !!d.rule.keeps;
export function madeAgain(derived, ids) {
  const out = new Set(ids), held = new Set(), all = Object.entries(derived || {}).filter(([, d]) => d && d.rule);
  for (let grew = true; grew;) {
    grew = false;
    all.forEach(([k, d]) => { if (out.has(k) || held.has(k) || !(d.reads || []).some((x) => out.has(x))) return; (holds(d) ? held : out).add(k); grew = true; });
  }
  return { anew: [...out].filter((k) => !holds(derived[k])), held: [...held] };
}

/* ---------- outcomes, worst first: 'broken' newly, 'cant' it can't be told, 'already' in both, 'fixed', 'same' passes in both,
   'idle' (0.39.0b3) a rule that didn't come up in either: nothing is broken and nothing was shown, so it is no pass */
export const CMP_ORDER = ['broken', 'cant', 'already', 'fixed', 'same', 'idle'];
export const cmpOutcome = (saved, edited) => (saved == null || edited == null ? 'cant' : saved && edited ? 'same' : saved ? 'broken' : edited ? 'fixed' : 'already');
export const cmpWorst = (outs) => CMP_ORDER.find((o) => outs.includes(o)) || null;
// (0.39.0b11) the scenario to look at first: where the change breaks something, can't be told, or fixes something; else one in which it
// does something differently, whatever another says that isn't its doing (broken as saved too): that hid what the change does
export function cmpFirst(ones) {
  const at = (o) => (o.outcome ? CMP_ORDER.indexOf(o.outcome) : 9), by = ones.slice().sort((a, b) => at(a) - at(b) || !!b.first - !!a.first || cmpDiffers(b) - cmpDiffers(a));
  return by.find((o) => ['broken', 'cant', 'fixed'].includes(o.outcome)) || by.find((o) => o.first) || by.find(cmpDiffers) || by[0] || null;
}
// (0.39.0b16, an outside audit, C and D) THE answer to "do the two versions do the same in this scenario?", for everyone who says so (Compare's verdict,
// its details, Edit's line, a version held against now): true only where cmpPut found nothing at all in what came of the two and both were known all
// the way. Before, each of them said "the same" where the first difference that could be put in words (`first`) was missing
export const cmpDiffers = (one) => !!(one && (one.first || (one.rest && one.rest.length)));
export const cmpSame = (ones) => ones.length > 0 && ones.every((o) => o.same === true);
// what the calls of one side of a `rest` entry left unknown, in words ('' : nothing)
export const cmpDimWords = (rows) => vagueWords(new Set((rows || []).flatMap((r) => (r.dim || []).flatMap((d) => d.of))));

/* ---------- what a function did in a run */
// everything it did that someone would notice, in order: a state it changed (not one the scenario set), a message sent, an
// event fired, an MQTT message, a call the sandbox can only list. { t, key, sig, lid, e }, and of a state { state, attrs }
export function cmpEffects(log) {
  const out = [];
  log.forEach((e) => {
    if (e.by === 'you') return;
    if (e.kind === 'state' && !/^(automation|script)\./.test(e.key || '')) {
      // (0.39.0b11) its state and the attributes that changed with it, together (outcome.js)
      const f = effectOf(e);
      if (f) out.push({ t: e.t, key: e.key, sig: effectSig(f), state: f.state, attrs: f.attrs, all: f.all, lid: e.id, e });
    }
    // (0.39.0b16, an outside audit, D) one for each it is sent to or asked of: told by the first of them only, a message to two people and one to
    // two others were the same message
    else if (e.kind === 'call' && (e.msg || e.unknown)) { const to = (e.ents || []).filter(Boolean); (to.length ? to : [e.svc]).forEach((key) => out.push({ t: e.t, key, sig: e.svc + JSON.stringify(e.data || null), lid: e.id, e })); }
    else if ((e.kind === 'event' && !/^timer\./.test(e.text || '')) || e.kind === 'mqtt') out.push({ t: e.t, key: e.key, sig: JSON.stringify(e.kind === 'mqtt' ? e.payload : e.data || null), lid: e.id, e });
  });
  return out;
}
// who did it: the automation or script whose action it was, and the automation that set that going (by itself: the same).
// from (0.39.0b3): what set that automation off, as one occurrence: the change or event its trigger answered ('e' + its
// place in the log), or the moment for a trigger nothing in the log caused (a time: 't' + when). null: not known
export function cmpBy(log, lid) {
  const at = new Map(log.map((e) => [e.id, e]));
  let e = at.get(lid), by = null, root = null, from = null;
  for (let i = 0; e && i < 200; i++) {
    if (/^(automation|script)\./.test(e.key || '') && e.kind !== 'state') { if (!by) by = e.key; if (e.key.startsWith('automation.')) { root = e.key; break; } }
    e = at.get(e.cause);
  }
  let trig = null;
  for (let i = 0; root && e && i < 200; i++) {
    if (e.kind === 'trigger' && e.key === root) { from = e.cause != null ? 'e' + e.cause : 't' + e.t; trig = e.id; break; }
    e = at.get(e.cause);
  }
  // (trig: the place in the log of that trigger's firing)
  return { by, root: root || by, from, trig };
}
// the moments two runs differ, first to last, and of what: [{ t, key, saved: [effect], edited: [effect] }]. All an entity
// does in one moment is compared together, in order: one that comes on and goes off at once is a difference too
export function cmpDiffs(a, b) {
  const by = new Map(), order = [];
  [['saved', a], ['edited', b]].forEach(([side, list]) => list.forEach((x) => {
    const k = x.t + '|' + x.key;
    if (!by.has(k)) { by.set(k, { t: x.t, key: x.key, saved: [], edited: [] }); order.push(k); }
    by.get(k)[side].push(x);
  }));
  const sig = (l) => l.map((x) => x.sig).join('\n'), n = new Map(order.map((k, i) => [k, i]));
  return order.filter((k) => sig(by.get(k).saved) !== sig(by.get(k).edited)).sort((x, y) => by.get(x).t - by.get(y).t || n.get(x) - n.get(y)).map((k) => by.get(k));
}
// the states that count as an entity being on, by its kind (null: a kind that is never on or off, a sensor's number)
const ACTIVE = { cover: ['open', 'opening'], valve: ['open', 'opening'], lock: ['unlocked', 'unlocking', 'open', 'opening'], media_player: ['on', 'playing', 'buffering', 'paused', 'idle'], vacuum: ['cleaning', 'returning'], lawn_mower: ['mowing', 'returning'], timer: ['active'], climate: ['auto', 'cool', 'dry', 'fan_only', 'heat', 'heat_cool'] };
const ONOFF = new Set(['binary_sensor', 'fan', 'group', 'humidifier', 'input_boolean', 'light', 'remote', 'schedule', 'siren', 'switch']);
export const cmpActive = (id) => { const d = String(id).split('.')[0]; return ACTIVE[d] || (ONOFF.has(d) ? ['on'] : null); };
// for how long a lane was in one of these states, in ms
export const cmpTimeIn = (lane, states, end) => lane.reduce((sum, x, i) => sum + (states.includes(x.s) ? (lane[i + 1] ? lane[i + 1].t : end) - x.t : 0), 0);

// (0.39.2) ... and the same in stretches: how many there are, and how long the longest. Of two nights, the time added up is no night's
export function cmpSpells(lane, states, end) {
  let n = 0, most = 0, from = null;
  lane.concat({ s: null, t: end }).forEach((x) => { const on = states.includes(x.s); if (on && from == null) { from = x.t; n++; } if (!on && from != null) { most = Math.max(most, x.t - from); from = null; } });
  return { n, most };
}

// Before the first per-entity difference, both sides have exactly the same transitions
// per entity and time. They can still visit different intermediate states across entities.
// Carry both witnesses and their original log positions through to Show.
function earlierOrder(a, b, before) {
  const changes = (rows) => rows.filter((x) => x.t < before && x.state != null);
  const p = changes(a), q = changes(b);
  const i = p.findIndex((x, n) => q[n] && x.t === q[n].t && x.key !== q[n].key);
  if (i < 0) return null;
  const t = p[i].t, seq = (l) => l.slice(i, i + 2).filter((x) => x.t === t)
    .map((x) => Object.assign({ kind: 'state', what: [x.state, x.attrs] }, x));
  return { kind: 'order', t, key: q[i].key, saved: seq(p), edited: seq(q) };
}

/* ---------- one scenario, on both versions */
// c: a check (or a period of history as one). o: what runCheck gets.
// one version of it run. side: { items, attrs }: its configs, and the settings of the helpers that are part of the edit (their
// attributes, by id: those the check captured are the old ones)
// (0.39.0b4) side.cfgs: Map of the configs this version has that the check's own pieces don't list (a script of this function
// that another function's automation runs): what the run fetches on its way is this version's too. side.on: { automation: 'on'
// | 'off' }, where this version has them otherwise than the check began with (a saved version of the function)
// (0.39.2) side.made: { helper: { rule, reads, all } }, the helpers whose settings are edited, as this version has them. Both versions are given theirs,
// made by Home Assistant of its settings in the same way, and both begin as those make them and not as the check caught them: what the check has is what
// the saved settings came to. What such a helper itself does is told apart (behind): what the function does with it comes first
// side.gone: what this version is without, since the edit deletes it: it isn't there from the start, nobody can press or set it, and Home Assistant does
// what it does without it. side.apart: the same ones, told to the saved version too, so that what such a helper itself did is told apart there as well
export async function cmpRun(c0, o, side) {
  const gone = new Set(side.gone || []), c = gone.size ? Object.assign({}, c0, { steps: c0.steps.filter((s) => !gone.has(s.id)) }) : c0;
  const start = Object.assign({}, c.start), states = Object.assign({}, o.states);
  Object.entries(side.attrs || {}).forEach(([k, a]) => {
    if (start[k]) start[k] = startWith(start[k], { attributes: Object.assign({}, start[k].attributes, a) });
    if (states[k]) states[k] = Object.assign({}, states[k], { attributes: Object.assign({}, states[k].attributes, a) });
  });
  Object.entries(side.on || {}).forEach(([k, s]) => {
    if (start[k] && String(start[k].state) !== s) start[k] = startNew(start[k], s);
    if (states[k] && states[k].state !== s) states[k] = asBegun(k, startNew(states[k], s), c.at);
  });
  const made = Object.keys(side.made || {}), derived = made.length || gone.size ? Object.assign({}, o.derived, side.made) : o.derived;
  if (made.length || gone.size) madeAgain(derived, made.concat([...gone])).anew.forEach((k) => { delete start[k]; });
  gone.forEach((k) => { delete start[k]; delete states[k]; delete derived[k]; });
  const fetch = gone.size || (side.cfgs && side.cfgs.size) ? (id) => (gone.has(id) ? null : side.cfgs && side.cfgs.has(id) ? side.cfgs.get(id) : o.fetch(id)) : o.fetch;
  const r = await runCheck(Object.assign({}, c, { start }), Object.assign({}, o, { items: side.items.filter((x) => !gone.has(x.id)), states, fetch, derived }, gone.size ? { gone: [...gone] } : {}));
  const all = cmpEffects(r.log), aside = made.concat(side.apart || []);
  return Object.assign(r, { effects: all.filter((x) => !aside.includes(x.key)), behind: all.filter((x) => aside.includes(x.key)) });
}
export function cmpPut(c, saved, edited) {
  // (what one version did can be known where the other's can't: each is kept, though the outcome of the two can't be told)
  const says = (r, i) => (r.res[i] ? r.res[i].says : 'cant'), told = (r, i) => (says(r, i) === 'cant' ? null : says(r, i) !== 'broken');
  const idle = (i) => says(saved, i) === 'idle' && says(edited, i) === 'idle';
  const rows = c.expect.map((x, i) => ({ x, i, outcome: idle(i) ? 'idle' : cmpOutcome(told(saved, i), told(edited, i)), saved: saved.res[i], edited: edited.res[i], told: [told(saved, i), told(edited, i)] }));
  const told2 = (a, b) => { const l = cmpDiffs(a, b); return { diffs: l, first: earlierOrder(a, b, l.length ? l[0].t : Infinity) || l[0] || null }; };
  // (0.39.2: nothing the function does is another: what the edited helper itself comes to, if that is)
  const does = told2(saved.effects, edited.effects), { diffs, first } = does.first ? does : told2(saved.behind || [], edited.behind || []);
  // (0.39.0b16, an outside audit, C and D) "the same" is said by all that came of the two runs (outcome.js allOf), not by finding nothing in what is
  // told of them: rest is what they don't share that `diffs` has no word for (what was asked for in another way, a run that began at another
  // time), and same is true only with nothing in either, of two runs that were known all the way; null: nothing differs that can be told here
  const rest = first ? [] : allDiff(allOf(saved.log, saved.going), allOf(edited.log, edited.going));
  const changed = rows.some((row) => row.outcome === 'broken' || row.outcome === 'fixed');
  const same = first || rest.length || changed ? false : saved.blind || edited.blind ? null : true;
  const at = c.at, end = Math.max(saved.end || at, edited.end || at);
  // what wasn't known, of either run: { id, from, until }
  const unknown = new Map();
  [saved, edited].forEach((r) => {
    r.gaps.forEach((g) => (g.ids || []).forEach((id) => { if (!unknown.has(id)) unknown.set(id, {}); }));
    r.res.forEach((x) => (x.unsure || []).forEach((u) => { if (!unknown.has(u.id)) unknown.set(u.id, { from: u.from, until: u.until, going: !!u.going }); }));
  });
  // (a run where nothing came up says so in each row: that isn't something it couldn't tell)
  const us = (r) => (r.idle ? null : r.unsure);
  return { id: c.id, name: c.name, at, end, rows, unsure: us(saved) || us(edited) || null, unknown: [...unknown].map(([id, u]) => Object.assign({ id, from: null, until: null }, u)),
    diffs, rest, same, first: first && Object.assign({}, first, cmpBy(first.edited.length ? edited.log : saved.log, (first.edited[0] || first.saved[0]).lid)),
    outcome: cmpWorst(rows.map((r) => r.outcome)), far: both([saved.far, edited.far]), saved, edited, c };
}
const both = (l) => (l.every(Boolean) ? new Set(l.flatMap((s) => [...s])) : null);
// (0.39.3) ... and with what else isn't known of it (more: [{ id, … }], as in unknown; of a stretch of history, what the recorder hasn't): each rule it can reach can't be
// told, and the others are what they were (known.js unknownReach). With no rule to say anything, what differs is the answer where that is out of its reach
export function cmpUnknown(one, more) {
  const un = new Map(one.unknown.map((x) => [x.id, x]));
  more.forEach((x) => un.set(x.past ? x.id + '|' + x.past.why : x.id, x));
  const far = one.far && more.length ? both([one.far, ...[one.saved, one.edited].map((r) => (r.eng ? unknownReach(r.eng, more.map((x) => x.id)) : null))]) : one.far, reached = (ids) => !far || ids.some((id) => far.has(id));
  one.unknown = [...un.values()];
  const open = one.unknown.length || one.unsure;
  if (open && one.same) one.same = null;
  if (open) one.rows.forEach((r) => { if (r.outcome !== 'broken' && reached(aboutOf(r.x))) r.outcome = 'cant'; });
  one.outcome = one.rows.length ? cmpWorst(one.rows.map((r) => r.outcome)) : open && !(one.first && !reached([one.first.key, one.first.by, one.first.root].filter(Boolean))) ? 'cant' : one.outcome;
  return Object.assign(one, { far });
}
// (0.39.0b10) the first thing done differently, and what became of it: { side: which version does it then ('both': each something
// else), x: what it does, twin: when the other does that same thing (ms), or null when it doesn't }. "Bed Light comes on, 30 min
// earlier", where it said what one did at 05:00 and that the other did nothing then
// (0.39.0b11) vals: the values it is done with, where those are what differs ([{ attr, saved, edited }]): the same state, at the same
// moment or at another, with another brightness
export function cmpMoved(one) {
  const f = one.first;
  if (!f) return null;
  if (f.saved.length && f.edited.length) {
    const vals = f.saved.length === 1 && f.edited.length === 1 ? cmpVals(one, f.saved[0], f.edited[0]) : [];
    return vals.length ? { side: 'vals', x: f.edited[0], twin: null, vals } : { side: 'both', x: null, twin: null, vals: [] };
  }
  const side = f.edited.length ? 'edited' : 'saved', other = side === 'edited' ? 'saved' : 'edited', x = f[side][0];
  const find = (is) => one.diffs.filter((d) => d.key === f.key && d.t !== f.t && d[other].some(is) && !d[side].some(is)).sort((a, b) => a.t - b.t)[0];
  const same = (y) => y.sig === x.sig, like = (y) => y.state != null && y.state === x.state, twin = find(same) || (x.state != null ? find(like) : null), of = twin && twin[other].find((y) => same(y) || like(y));
  return { side, x, twin: twin ? twin.t : null, vals: of ? (side === 'edited' ? cmpVals(one, of, x) : cmpVals(one, x, of)) : [] };
}
// the attributes two effects on one entity differ in, one of each version, where its state is the same: [{ attr, saved, edited }], each as
// it was then (one that a version leaves alone is what it was before)
export function cmpVals(one, a, b) {
  if (a.state == null || a.state !== b.state || a.key !== b.key) return [];
  const at = (v, x, attr) => { const l = cmpLane(one, v, x.key, attr).filter((s) => s.t < x.t || (s.t === x.t && (s.lid == null || s.lid <= x.lid))).pop(); return l ? l.s : null; };
  const of = (k) => [...new Set([...Object.keys(a[k] || {}), ...Object.keys(b[k] || {})])].sort().map((attr) => ({ attr, saved: at('saved', a, attr), edited: at('edited', b, attr) })).filter((v) => v.saved !== v.edited), shown = of('attrs');
  // (0.39.0b16) as they are shown; and where those are the same and something else of them isn't, that
  return shown.length ? shown : of('all');
}
// (0.39.0b11) what was done with other values in the two versions, the first of each entity's attributes: [{ key, attr, saved, edited, t }].
// What a check doesn't expect passes whatever it is: this is what to say beside that
export function cmpValued(one) {
  const out = [], put = (key, t, l) => l.forEach((v) => { if (!out.some((x) => x.key === key && x.attr === v.attr)) out.push(Object.assign({ key, t }, v)); });
  one.diffs.forEach((d, i) => {
    if (d.saved.length && d.edited.length) { put(d.key, d.t, cmpVals(one, d.saved[d.saved.length - 1], d.edited[d.edited.length - 1])); return; }
    // (done at another time in the other version: held up to the next such thing there)
    const mine = d.saved.length ? 'saved' : 'edited', other = mine === 'saved' ? 'edited' : 'saved', x = d[mine][d[mine].length - 1], y = one.diffs.slice(i + 1).filter((z) => z.key === d.key).flatMap((z) => z[other]).find((z) => z.state != null && z.state === x.state);
    if (y) { put(d.key, d.t, mine === 'saved' ? cmpVals(one, x, y) : cmpVals(one, y, x)); return; }
    // (0.39.0b12: nothing done there, and it is in the same state all the same: held up to what it has. A blind told to open to the 45
    // it is at does nothing, and one opened to 100 is as "open")
    const had = (side, attr) => cmpLane(one, side, d.key, attr).filter((s) => s.t <= d.t).pop();
    if (x.state != null && had(other, null).s === x.state) put(d.key, d.t, Object.keys(x.attrs).sort().map((attr) => ({ attr, [mine]: attrStr(x.attrs[attr]), [other]: had(other, attr).s })).filter((v) => v.saved != null && v.edited != null && v.saved !== v.edited));
  });
  return out;
}
// (0.39.0b11) a time moved, or a trigger changed, and what is done stays the same all the same: the first start of an automation that the
// two versions don't share → { key, saved, edited: when it is set off (null: not), stopped: whether its conditions stop it there, in
// each }, or null. Told only where nothing is done differently: else that says it
export function cmpStart1(one) {
  if (one.first || !one.saved) return null;
  const of = (r) => r.log.filter((e) => e.kind === 'trigger' && String(e.key).startsWith('automation.')).map((e) => ({ key: e.key, t: e.t, stopped: r.log.some((y) => y.kind === 'run' && y.cause === e.id && y.outcome === 'stopped' && y.started == null) }));
  const a = of(one.saved), b = of(one.edited), only = (l, m) => l.filter((x) => !m.some((y) => y.key === x.key && y.t === x.t));
  const p = only(a, b)[0] || null, q = only(b, a).find((x) => !p || x.key === p.key) || null, x = p || q;
  return x ? { key: x.key, saved: p && p.t, edited: q && q.t, stopped: [p ? p.stopped : null, q ? q.stopped : null] } : null;
}
// where a version of it breaks what it is held to, the first of these outcomes' rows that says when: { x: what is broken, t, to, r }
export function cmpBreak(one, side, outs) {
  return one.rows.filter((r) => outs.includes(r.outcome) && r[side] && r[side].at != null).map((r) => ({ x: r.x, t: r[side].at, to: r[side].to, r: r[side] })).sort((a, b) => a.t - b.t)[0] || null;
}
// what an entity did in one version of a scenario
// (attr: of that attribute of it)
export const cmpLane = (one, side, id, attr) => ruleLanes(one[side].log, one.at, (k) => (one.c.start || {})[k] || (one[side].startOf ? one[side].startOf(k) : null))(id, attr || null);

/* ---------- recorded history as a scenario */
// Home Assistant's history has what the function itself did along with what happened to it. Replayed as it is, the saved
// automations' own changes would be done to the edited ones too. So it is played through the saved ones first, and a change
// they have just made themselves is taken out; what is left (a hand on a switch, another automation) happens to both.
// (0.39.0b12) What they made is what they have just made here too: the state, and of the attributes those that are as they set them. An
// attribute recorded as another, by nothing they did, happened to both and stays: a fan put on high by hand while the thermostat stayed
// "heat" was left out with the rest, and the comparison said that nothing came up. A device takes its time, though: on the way to what
// they set (a light fading up, a blind going down) it reports what lies between, and that is their doing as well.
// (0.39.0b13) What they set is waited for once, until the record has it (or OWN_WAY is over). A value that isn't it is their doing only
// before that, and only where there is a way to be on: a number of a thing that moves, between what it was and what it was set to, or
// "opening" before "open". A fan mode has none: put on high by hand and later back on what they had set, it was taken for a fan on its
// way for a minute, both changes were left out, and the rule they broke "didn't come up". One allowance: some lights say at once that
// they are there, and then tell each step of the way (BACK). What is left out on such grounds is said, with its time.
// (after 0.39.0b13) A color is on its way when it lies near the straight line from the one to the other, in one at least of the ways the light
// tells it (red, green and blue; hue and saturation; x and y), and those that don't move say nothing: any part of it between was enough, so
// green was a step from red to a brighter red, since its blue was 0 all along.
// (0.39.0b16) All of that is worked out from values and times, and five rounds of findings were about it. Home Assistant knows: with each state it
// keeps whose run, or whether a person, made it (s.who: pastevents.py). So that is asked first. Somebody else's stays, for both, whatever it
// was set to. Theirs is taken out where that very run came about here too and set it here, whatever the device made of the value. Only a
// change nobody recorded an origin for (a wall switch, a device that answered after more than five seconds) is still worked out
// → the check with the steps left, own: how many recorded changes were theirs altogether, told: how many of those by the record, took: what was left out: [{ i: which step it was
// of, t, id, attr (null: its state), v, to: what they had set, way: whether it was on its way there (false: it is just that), late: it was
// first seen so longer after than a thing takes, so it may have been somebody else's, by: whose run Home Assistant recorded it as (null: worked out), set: when they
// set it, { t, lid } }]
const OWN_WAY = 60000, BACK = 10000, MOVING = { opening: ['open'], closing: ['closed', 'open'], locking: ['locked'], unlocking: ['unlocked'] };
const WAYS = new Set(['brightness', 'color_temp', 'color_temp_kelvin', 'current_position', 'current_tilt_position', 'percentage', 'volume_level']);
// a number between two (none is 0: a light that was off)
const between = (a, v, b) => {
  const [x, y, z] = [a, v, b].map((n) => (n == null ? 0 : typeof n === 'number' ? n : NaN));
  return v != null && Math.min(x, z) <= y && y <= Math.max(x, z);
};
// the ways a light tells its color, each as a point: parts of 1. (Hue goes round, the shorter way; without any saturation it is nothing, and is
// the other's. A light that was off was black, which only the parts of light can say)
const PARTS = (n) => (a, v, b) => [a || Array(n).fill(0), v, b].map((c) => c.map((x) => x / 255));
const COLORS = {
  rgb_color: PARTS(3), rgbw_color: PARTS(4), rgbww_color: PARTS(5), xy_color: (a, v, b) => [a, v, b],
  hs_color: (a, v, b) => {
    if (!a) return [a, v, b];
    const gray = (c) => c[1] < 5, h0 = gray(a) ? b[0] : a[0], turn = (h) => h0 + ((h - h0 + 540) % 360) - 180, at = (h, s) => [h / 180, s / 100];
    return [at(h0, a[1]), at(gray(v) ? h0 : turn(v[0]), v[1]), at(gray(b) ? h0 : turn(b[0]), b[1])];
  },
};
const nums = (c, n) => Array.isArray(c) && (n == null || c.length === n) && c.every((x) => typeof x === 'number');
function onLine(k, a, v, b) {
  if (!nums(b) || !nums(v, b.length) || (a != null && !nums(a, b.length))) return false;
  const [p, q, r] = COLORS[k](a, v, b);
  if (!p) return false;
  const way = r.map((x, i) => x - p[i]), all = way.reduce((n, x) => n + x * x, 0), f = way.reduce((n, x, i) => n + x * (q[i] - p[i]), 0) / all;
  if (!(all > 0) || f < 0 || f > 1) return false;
  return Math.hypot(...q.map((x, i) => x - p[i] - f * way[i])) <= Math.max(0.02, Math.min(0.1, Math.sqrt(all) / 4));
}
// (0.39.2) What of a step happens hangs on how it stood just before, so on what was decided of the steps before it. It was asked for one step at a time: a
// question over the network for every change in the record, each with all the steps before it, and a day with a sensor and a thermostat in it took minutes
// (on a phone away from home, longer than anyone waits). Now it is all supposed, and played at once, with a look just before each step that has to
// be decided; then each is decided from its look. Where all come out as supposed, each was decided from what the ones before it came to, which is what
// asking one by one gives. Else it is played again with what was decided: every time at least one more, from the first on, is right for good.
// live: whether anybody still waits for it (null is the answer where nobody does)
export async function cmpOwnOut(c, o, written, live = () => true) {
  const ids = new Set((o.items || []).map((x) => x.id)), due = (s) => (s.op === 'set' && written.has(s.id)) || s.op === 'event' || s.op === 'mqtt';
  const bare = (s) => { if (!s || !s.who) return s; const x = Object.assign({}, s); delete x.who; return x; };
  // (to begin with: what is recorded as theirs is, and the rest isn't)
  let set = c.steps.map((s) => (due(s) && s.op === 'set' && s.who && ids.has(s.who.by) ? null : bare(s)));
  for (;;) {
    const plan = c.steps.flatMap((s, i) => (due(s) ? [{ op: 'look', id: s.op === 'set' ? s.id : null }] : []).concat(set[i] ? [set[i]] : []));
    const { eng } = await playCheck(Object.assign({}, c, { steps: plan, expect: [] }), o, o.states);
    if (!live()) return null;
    const by = ownOf(c, o, written, eng), now = by.set.map((x, i) => (x === undefined ? set[i] : bare(x)));
    const same = now.every((x, i) => x === set[i] || canon(x) === canon(set[i]));
    set = now;
    if (!same) continue;
    const steps = [];
    set.forEach((s) => { const last = steps[steps.length - 1]; if (!s) return; if (s.op === 'advance' && last && last.op === 'advance') steps[steps.length - 1] = { op: 'advance', ms: last.ms + s.ms }; else steps.push(s); });
    return Object.assign({}, c, { steps, own: by.own, told: by.told, took: by.took, apart: by.apart });
  }
}
// what of each step happens, by how it stood just before it in this run (its looks) → { set: for each step what of it is done (null: nothing,
// undefined: there was no look, since the run ended before it), own, told, took, apart }
function ownOf(c, o, written, run) {
  const taken = new Set(), rows = new Map(), took = [], mine = new Set((o.items || []).map((x) => x.id));
  let t = c.at, own = 0, told = 0;
  c.steps.forEach((s) => { if (s.op === 'advance') t += s.ms; else if (s.op === 'set' && written.has(s.id)) rows.set(s.id, (rows.get(s.id) || []).concat({ s, t })); });
  const valOf = (s, k) => (k == null ? String(s.state) : (s.attrs || {})[k] ?? null), same = (a, b) => canon(a ?? null) === canon(b ?? null);
  const sets = (e, id, k) => e.kind === 'state' && e.key === id && e.by !== 'you' && (k == null ? String(e.from) !== String(e.to) : !!e.attrs && k in e.attrs);
  // the run that made a recorded change, here → its start's place in the log, or null: none here is known to be that run. Each stands for one.
  // (0.39.0b16, an outside audit, E) Known, not likely: a start of that automation at that very moment; or one that came earlier here by just as
  // much as what set it off did (a switch of theirs that the record has seconds later, since a device takes its time: the row taken out for it
  // says by how much). Before, it was the nearest start up to a minute earlier: a run by hand at 6:01:10 was taken for the one at 6:00:30, what it
  // had set was left out of both versions, and what a person had done in between stayed, as though the run had never been
  const pair = new Map(), apart = [], runOf = (eng, who) => {
    const k = who.by + '|' + who.run, used = new Set(pair.values()), at = new Map(eng.log.map((x) => [x.id, x]));
    if (!pair.has(k)) {
      const free = eng.log.filter((x) => x.kind === 'trigger' && x.key === who.by && !used.has(x.id) && !eng.log.some((y) => y.kind === 'run' && y.cause === x.id && y.outcome === 'stopped' && y.started == null));
      // (what set it off here, and what that came of: where one of those is a change of theirs that the record has later, by how much)
      const lag = (x) => { for (let i = 0, e = at.get(x.cause); e && i < 20; i++, e = at.get(e.cause)) { const y = took.find((z) => z.set.lid === e.id && z.t >= z.set.t); if (y) return y.t - y.set.t; } return null; };
      // (two tellings of one run, the record's and the one here: lib/pairs.js)
      const rec = { t: who.run }, one = (l, when) => pairUp([rec], l, OWN_NEAR, { t: (x) => (x === rec ? x.t : when(x)) }).get(rec) || null;
      const e = one(free, (x) => x.t) || one(free.filter((x) => lag(x) != null && x.t >= who.run - OWN_WAY), (x) => x.t + lag(x));
      if (e) pair.set(k, e.id);
    }
    return pair.get(k) ?? null;
  };
  const within = (eng, lid, run) => { for (let i = 0, e = eng.log.find((x) => x.id === lid); e && i < 200; i++) { if (e.id === run) return true; const up = e.cause; e = up == null ? null : eng.log.find((x) => x.id === up); } return false; };
  // what they last set of it (its state, or one attribute), if nobody else has set it since: { t, till: how long it may be on its way }
  const setBy = (eng, id, k) => {
    const e = eng.log.filter((x) => x.kind === 'state' && x.key === id && (k == null ? String(x.from) !== String(x.to) : !!x.attrs && k in x.attrs)).pop();
    if (!e || e.by === 'you') return null;
    const call = eng.log.find((x) => x.id === e.cause), over = Number(((call && call.data) || {}).transition);
    return { t: e.t, lid: e.id, till: e.t + OWN_WAY + (over > 0 ? over * 1000 : 0) };
  };
  // whether one that isn't what they set is on its way there
  const onWay = (eng, id, k, i, x) => {
    const list = rows.get(id), at = list[i].t, v = valOf(list[i].s, k), w = setBy(eng, id, k), is = (r) => same(valOf(r.s, k), x);
    if (!w || at > w.till || !list.slice(i + 1).some((r) => r.t <= w.till && is(r))) return false;
    if (k == null) return (MOVING[v] || []).includes(String(x)) && !eng.named(v) && !list.slice(0, i).some((r) => r.t >= w.t && is(r));
    const old = list.filter((r) => r.t < w.t).pop(), was = (q) => (old ? valOf(old.s, q) : ((c.start[id] || {}).attributes || {})[q]);
    // (the color as they set it, and in its other ways as the light told it once it was there)
    const there = COLORS[k] && list.slice(i + 1).find(is), way = !COLORS[k] ? WAYS.has(k) && between(was(k), v, x) : Object.keys(COLORS).some((q) => onLine(q, was(q), valOf(list[i].s, q), q === k ? x : valOf(there.s, q)));
    return way && (at <= w.t + BACK || !list.slice(0, i).some((r) => r.t >= w.t && is(r)));
  };
  // what of a recorded change isn't theirs, as a step; null: nothing; undefined: somebody else's, and nothing that tells anything
  const others = (eng, s) => {
    const now = eng.get(s.id), list = rows.get(s.id), i = list.findIndex((r) => r.s === s), had = i ? list[i - 1].s : c.start[s.id] || {}, A = s.attrs || {}, was = (i ? had.attrs : had.attributes) || {}, out = [];
    if (!now) return s;
    const moved = String(had.state) !== String(s.state), changed = [...new Set([...Object.keys(was), ...Object.keys(A)])].filter((k) => !same(k in was ? was[k] : null, k in A ? A[k] : null) && tells(String(s.state), k, k in A ? A[k] : null));
    const part = (ks) => ({ op: 'set', id: s.id, state: null, attrs: Object.fromEntries(ks.map((k) => [k, k in A ? A[k] : null])) }), by = s.who ? s.who.by : null, ours = by != null && mine.has(by);
    const add = (k, v, x, way, w, more) => out.push(Object.assign({ i: c.steps.indexOf(s), t: list[i].t, id: s.id, attr: k, v, to: x, way, by: null, late: false, set: { t: w.t, lid: w.lid } }, more));
    if (by != null) {
      // recorded as somebody's: theirs is what that very run set here as well; all else happened, to both. (What changed, and no more: with the
      // row's other values, what the saved ones had set would be set in the edited one too)
      const run = ours ? runOf(eng, s.who) : null, asSet = (k) => (run == null ? null : eng.log.filter((e) => sets(e, s.id, k) && within(eng, e.id, run)).pop() || null), e0 = moved ? asSet(null) : null;
      // (theirs by the record, and no run here is known to be that one: it stays as it was recorded, for both, and that is said: what the edit
      // would have done then isn't known)
      if (ours && run == null && (moved || changed.length)) apart.push({ id: s.id, t: list[i].t, by });
      if (moved && !e0) return s;
      const theirs = (k, v, x, e) => add(k, v, x, !same(x, v), { t: e.t, lid: e.id }, { by });
      if (e0) theirs(null, s.state, e0.to, e0);
      const left = changed.filter((k) => { const e = asSet(k); if (e) theirs(k, k in A ? A[k] : null, e.attrs[k], e); return !e; });
      took.push(...out);
      return left.length ? part(left) : ours ? null : undefined;
    }
    // nobody recorded whose: by what it looks like
    const theirs = (k, v, x, way) => { const w = setBy(eng, s.id, k); if (w) add(k, v, x, way, w, { late: !way && list[i].t > w.till && !took.some((y) => y.set.lid === w.lid && y.attr === k && !y.way) }); };
    if (String(now.state) !== String(s.state)) { if (!onWay(eng, s.id, null, i, now.state)) return s; theirs(null, s.state, now.state, true); }
    else if (moved) theirs(null, s.state, now.state, false);
    const left = changed.filter((k) => {
      const v = k in A ? A[k] : null, x = (now.attributes || {})[k];
      if (same(x, v)) theirs(k, v, x, false); else if (onWay(eng, s.id, k, i, x)) theirs(k, v, x, true); else return true;
      return false;
    });
    took.push(...out);
    return left.length ? part(left) : null;
  };
  let n = 0;
  const set = c.steps.map((s) => {
    const mayBe = s.op === 'set' && written.has(s.id);
    if (!mayBe && s.op !== 'event' && s.op !== 'mqtt') return s;
    const at = run.looks[n++];
    if (!at) return undefined;
    const eng = { log: run.log.slice(0, at.n), now: at.now, get: () => (at.gone ? null : at.state || run.shownFirst(s.id)), named: (v) => run.named(v) };
    // (0.39.0) an event they just fired, or a message they sent, comes about by itself
    if (!mayBe) return sbxOwn(eng, s, taken) ? null : s;
    const what = others(eng, s);
    if (what === null) { own++; if (s.who && mine.has(s.who.by)) told++; }
    return what || null;
  });
  return { set, own, told, took, apart };
}
// (0.39.0b13) what the record itself says of a rule, whoever did it: c: the check as recorded, before anything is left out; id → r (runRule),
// for each rule it broke. A replay goes by who did what, which is worked out; that the light was on for an hour is not
// (after 0.39.0b13) took: with what was left out as the replays have it: not when it was recorded, but as they set it, there at once
function recordOf(c, end, took = []) {
  const all = [], now = new Map(Object.entries(c.start || {}).map(([id, s]) => [id, { state: s.state, attributes: s.attributes || {} }])), out = new Set(took.map((x) => x.i + '|' + (x.attr || '')));
  let t = c.at;
  c.steps.forEach((s, i) => {
    if (s.op === 'advance') t += s.ms;
    if (s.op !== 'set' || s.press) return;
    const was = now.get(s.id) || { state: null, attributes: {} }, state = s.state == null ? was.state : String(s.state), attributes = s.whole ? s.attrs || {} : Object.assign({}, was.attributes, s.attrs || {});
    const attrs = [...new Set([...Object.keys(was.attributes), ...Object.keys(attributes)])].filter((k) => canon(was.attributes[k]) !== canon(attributes[k]) && !out.has(i + '|' + k)).map((k) => [k, k in attributes ? attributes[k] : null]);
    all.push({ key: s.id, t, to: state === was.state || out.has(i + '|') ? null : state, attrs: Object.fromEntries(attrs) });
    now.set(s.id, { state, attributes });
  });
  const put = new Map(took.map((x) => [[x.id, x.attr || '', x.set.lid].join('|'), x]));
  [...put.values()].sort((a, b) => a.set.lid - b.set.lid).forEach((x) => all.push({ key: x.id, t: x.set.t, to: x.attr ? null : String(x.to), attrs: x.attr ? { [x.attr]: x.to } : {} }));
  // (of one moment: what was recorded, then what they did about it)
  all.sort((a, b) => a.t - b.t);
  const at = new Map(Object.entries(c.start || {}).map(([id, s]) => [id, s.state])), log = all.map((e, i) => { const from = at.has(e.key) ? at.get(e.key) : null, to = e.to == null ? from : e.to; at.set(e.key, to); return { id: i + 1, kind: 'state', key: e.key, t: e.t, from, to, attrs: e.attrs }; });
  const lanes = ruleLanes(log, c.at, (id) => (c.start || {})[id] || null);
  return new Map(c.expect.map((x, i) => [i, isRule(x) && ruleEnts(x).length ? runRule(x, lanes, end || t) : null]).filter(([, r]) => r && !r.ok && r.at != null));
}
export const cmpRecorded = (c, end) => recordOf(c, end);
// ... put beside what the two runs came to: one that neither of them broke (r.rec: when it was, in the record; c: the check as recorded).
// (after 0.39.0b13) Whether it is what the replays take for granted that makes the difference is tried, not worked out from when things were:
// the record is asked again with what was left out as they have it. Broken there all the same, the automations were others then, and the
// answer stands. Not broken there, it hangs on whose change it was, or on how long the thing took, and that can't be told. (It went by
// whether a change left out lay in the time the rule was broken, and one from just before, still so all through it, was passed over)
// r.rec.as: what they took for granted, of what the rule is about: { id, attr, to, t: from when, way: there is a change that may have been
// somebody's, late: how long after they set it it was first seen so, brief: all that makes the difference is changes seen within LAG of when
// they were set, so it is the moment a device takes to answer, which decides nothing, by: whose run Home Assistant recorded all of that as (null: some of it is worked out), both: whether the edited version sets it so at that
// moment too (after 0.39.0b15: what is taken for granted is what the saved one did; the edited one may set another value, at another time, or
// nothing), then: what it is in the edited one just then (text) }, or null: the automations were others
// (after 0.39.0b14) That moment is measured, from the command to what was recorded, for each. It was taken from the rule: anything within two
// seconds of its limit passed, a change ten minutes after the command among them, and "not even for a moment" with it
const setSo = (log, as) => log.some((e) => e.kind === 'state' && e.by !== 'you' && e.key === as.id && e.t === as.t && canon(as.attr ? (e.attrs || {})[as.attr] ?? null : String(e.to)) === canon(as.attr ? as.to : String(as.to)));
const LAG = 2000, quick = (x) => !x.way && x.t - x.set.t <= LAG;
export function cmpRecordPut(one, c, took) {
  const recorded = cmpRecorded(c), taken = took.length ? recordOf(c, null, took) : recorded, lag = took.some(quick) ? recordOf(c, null, took.filter(quick)) : recorded;
  one.rows.forEach((r) => {
    const b = recorded.get(r.i), better = (a) => !a || a.n < b.n || a.at > b.at;
    if (!b || !['same', 'idle'].includes(r.outcome)) return;
    const x = r.x, of = took.filter((y) => y.set.t <= b.to && ((y.id === x.id && y.attr === (x.attr || null)) || (y.id === x.other && y.attr === (x.otherAttr || null)))), last = of[of.length - 1];
    const mine = last && of.filter((y) => y.set.lid === last.set.lid), there = mine && mine.find((y) => !y.way);
    const as = last && better(taken.get(r.i)) ? { id: last.id, attr: last.attr, to: last.to, t: last.set.t, way: mine.some((y) => y.way), late: there ? there.t - there.set.t : null, by: mine.every((y) => y.by) ? last.by : null, brief: x.secs > 0 && !lag.get(r.i) } : null;
    if (as) { as.both = setSo(one.edited.log, as); as.then = (cmpLane(one, 'edited', as.id, as.attr).filter((s) => s.t <= as.t).pop() || {}).s ?? null; }
    r.rec = Object.assign({}, b, { as });
    if (as && !as.brief) r.outcome = 'cant';
  });
  one.outcome = cmpWorst(one.rows.map((r) => r.outcome));
  return one;
}
// the sun as a period of history began: up or down. The recorder has when it rose and set (its state), and where it has none of it, the sun as it is now
// says it, a day apart. When it would next, and the rest its state says, the recorder never has, and nothing is made up for it here: the bench has
// that from Home Assistant's own sun, which goes by the time and the place (0.39.2, feeds.py _sun). Taken from when the state changed, it was
// four minutes late, since the sun is below the horizon only some time after next_setting: a light that goes by that attribute was started at
// another time than at home, its own recorded run was taken for nobody's, and the answer was "can't tell".
// rows: the sun's history; now: its state now
export function cmpSun(rows, now, from) {
  const l = (Array.isArray(rows) ? rows : []).map((r) => ({ t: Math.round((r.lu != null ? r.lu : r.lc) * 1000), s: String(r.s) })), A = (now && now.attributes) || {};
  const first = (s, attr) => {
    const i = l.findIndex((x, j) => j > 0 && x.t > from && x.s === s && l[j - 1].s !== s);
    let t = i > 0 ? l[i].t : Date.parse(A[attr]);
    if (!Number.isFinite(t)) return null;
    while (t > from + 864e5) t -= 864e5;
    while (t <= from) t += 864e5;
    return t;
  };
  const up = first('above_horizon', 'next_rising'), down = first('below_horizon', 'next_setting');
  if (up == null && down == null) return null;
  const at0 = l.length && l[0].t <= from + 1000 ? l[0].s : up == null || (down != null && down < up) ? 'above_horizon' : 'below_horizon';
  return { state: at0, attributes: {} };
}
// when a period that goes back some days starts: at a moment none of the times being changed lies around. Begun between the old
// time and the new one, the day would have one of them and not the other. times: [['05:30', '05:00'], …]
export function cmpStart(now, days, times, tz) {
  const secs = (t) => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(t)); return m ? m[1] * 3600 + m[2] * 60 + +(m[3] || 0) : null; };
  const arcs = (times || []).map((p) => p.map(secs)).filter((p) => p.every((x) => x != null));
  const inside = (h) => arcs.some(([a, b]) => { const lo = Math.min(a, b) - 60, hi = Math.max(a, b) + 60, x = h * 3600; return hi - lo <= 43200 ? x >= lo && x <= hi : x <= lo + 120 || x >= hi - 120; });
  const h = [0, 3, 12, 15, 9, 18, 6, 21].find((x) => !inside(x));
  // (from noon to noon: a day the clocks change on has 23 or 25 hours, and noon of the day before is still that day)
  return localAt(localAt(now, [12, 0, 0], tz) - days * 864e5, [h == null ? 0 : h, 0, 0], tz);
}

/* ---------- how it is drawn: what each entity did, as bars along one line of time */
// the part worth looking at: from a little before the first difference (or where a rule breaks) to a little after what
// follows it closely; null where that is most of the run, or there is nothing to look at
const NEAR = 2 * 36e5;
export function cmpWindow(one) {
  const ts = [...(one.first ? [one.first.t] : []), ...one.diffs.map((d) => d.t), ...one.rows.flatMap((r) => ['saved', 'edited'].flatMap((v) => (r[v] && r[v].at != null ? [r[v].at, Math.min(r[v].to, r[v].at + NEAR)] : [])))].sort((a, b) => a - b);
  if (!ts.length) return null;
  let last = ts[0];
  for (const t of ts) { if (t - last > NEAR) break; last = t; }
  const pad = Math.max(5 * 6e4, (last - ts[0]) * 0.35), from = Math.max(one.at, ts[0] - pad), to = Math.min(one.end, last + pad);
  return to - from > 0.6 * (one.end - one.at) ? null : { from, to };
}
// a lane as bars in a window, in percent: [{ s, l: left, w: width, from, to, cut: it goes on past the edge }]. A state held for
// no time is a bar of no width (drawn as a line)
export function cmpBars(lane, win, end) {
  const all = Math.max(1, win.to - win.from), out = [];
  lane.forEach((x, i) => {
    const a = x.t, b = lane[i + 1] ? lane[i + 1].t : end;
    if (b < win.from || a > win.to || (b === win.from && a < b)) return;
    const l = Math.max(a, win.from), r = Math.min(b, win.to);
    out.push({ s: x.s, l: (l - win.from) / all * 100, w: (r - l) / all * 100, from: a, to: b, cut: (a < win.from ? 'l' : '') + (b > win.to ? 'r' : '') });
  });
  return out;
}
// the times along the axis: round ones, about n of them, in the home's zone
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880].map((m) => m * 6e4);
export function cmpTicks(win, tz, n = 5) {
  const step = STEPS.find((s) => (win.to - win.from) / s <= n) || STEPS[STEPS.length - 1], day0 = localAt(win.from, [0, 0, 0], tz), out = [];
  for (let t = day0 + Math.ceil((win.from - day0) / step) * step; t <= win.to; t += step) out.push(t);
  return out;
}
