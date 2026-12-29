// The sandbox: an edit compared with what is saved. The same scenario (a saved check, or a period of recorded history) is run
// twice by the one check runner (checks.js), on the saved configs and on the edited ones, and what came of the two is put side
// by side: each expectation's outcome, the first thing that happens differently, and what each entity did.
import { canon } from '../constants.js';
import { playCheck, runCheck } from './checks.js';
import { effectOf, effectSig, tells } from './outcome.js';
import { sbxOwn } from './past.js';
import { ruleLanes } from './rules.js';
import { attrStr, localAt } from './values.js';

/* ---------- outcomes, worst first: 'broken' newly, 'cant' it can't be told, 'already' in both, 'fixed', 'same' passes in both,
   'idle' (0.39.0b3) a rule that didn't come up in either: nothing is broken and nothing was shown, so it is no pass */
export const CMP_ORDER = ['broken', 'cant', 'already', 'fixed', 'same', 'idle'];
export const cmpOutcome = (saved, edited) => (saved == null || edited == null ? 'cant' : saved && edited ? 'same' : saved ? 'broken' : edited ? 'fixed' : 'already');
export const cmpWorst = (outs) => CMP_ORDER.find((o) => outs.includes(o)) || null;
// (0.39.0b11) the scenario to look at first: where the change breaks something, can't be told, or fixes something; else one in which it
// does something differently, whatever another says that isn't its doing (broken as saved too): that hid what the change does
export function cmpFirst(ones) {
  const at = (o) => (o.outcome ? CMP_ORDER.indexOf(o.outcome) : 9), by = ones.slice().sort((a, b) => at(a) - at(b) || !!b.first - !!a.first);
  return by.find((o) => ['broken', 'cant', 'fixed'].includes(o.outcome)) || by.find((o) => o.first) || by[0] || null;
}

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
      if (f) out.push({ t: e.t, key: e.key, sig: effectSig(f), state: f.state, attrs: f.attrs, lid: e.id, e });
    }
    else if (e.kind === 'call' && (e.msg || e.unknown)) out.push({ t: e.t, key: (e.ents && e.ents[0]) || e.svc, sig: e.svc + JSON.stringify(e.data || null), lid: e.id, e });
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

/* ---------- one scenario, on both versions */
// c: a check (or a period of history as one). o: what runCheck gets.
// one version of it run. side: { items, attrs }: its configs, and the settings of the helpers that are part of the edit (their
// attributes, by id: those the check captured are the old ones)
// (0.39.0b4) side.cfgs: Map of the configs this version has that the check's own pieces don't list (a script of this function
// that another function's automation runs): what the run fetches on its way is this version's too. side.on: { automation: 'on'
// | 'off' }, where this version has them otherwise than the check began with (a saved version of the function)
export async function cmpRun(c, o, side) {
  const start = Object.assign({}, c.start), states = Object.assign({}, o.states);
  Object.entries(side.attrs || {}).forEach(([k, a]) => {
    if (start[k]) start[k] = Object.assign({}, start[k], { attributes: Object.assign({}, start[k].attributes, a) });
    if (states[k]) states[k] = Object.assign({}, states[k], { attributes: Object.assign({}, states[k].attributes, a) });
  });
  Object.entries(side.on || {}).forEach(([k, s]) => {
    if (start[k]) start[k] = Object.assign({}, start[k], { state: s });
    if (states[k]) states[k] = Object.assign({}, states[k], { state: s });
  });
  const fetch = side.cfgs && side.cfgs.size ? (id) => (side.cfgs.has(id) ? side.cfgs.get(id) : o.fetch(id)) : o.fetch;
  const r = await runCheck(Object.assign({}, c, { start }), Object.assign({}, o, { items: side.items, states, fetch }));
  return Object.assign(r, { effects: cmpEffects(r.log) });
}
export function cmpPut(c, saved, edited) {
  // (what one version did can be known where the other's can't: each is kept, though the outcome of the two can't be told)
  const told = (r, i) => (r.blind || (r.res[i] && r.res[i].unsure && r.res[i].unsure.length) ? null : !!(r.res[i] && r.res[i].ok));
  const idle = (i) => !!(saved.res[i] && edited.res[i] && saved.res[i].idle && edited.res[i].idle) && told(saved, i) && told(edited, i);
  const rows = c.expect.map((x, i) => ({ x, i, outcome: idle(i) ? 'idle' : cmpOutcome(told(saved, i), told(edited, i)), saved: saved.res[i], edited: edited.res[i], told: [told(saved, i), told(edited, i)] }));
  const diffs = cmpDiffs(saved.effects, edited.effects), first = diffs[0] || null;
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
    diffs, first: first && Object.assign({}, first, cmpBy(first.edited.length ? edited.log : saved.log, (first.edited[0] || first.saved[0]).lid)),
    outcome: cmpWorst(rows.map((r) => r.outcome)), saved, edited, c };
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
  return [...new Set([...Object.keys(a.attrs), ...Object.keys(b.attrs)])].sort().map((attr) => ({ attr, saved: at('saved', a, attr), edited: at('edited', b, attr) })).filter((v) => v.saved !== v.edited);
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
// → the check with the steps left, own: how many recorded changes were theirs altogether
const OWN_WAY = 60000, MOVING = /^(opening|closing|locking|unlocking)$/;
export async function cmpOwnOut(c, o, written) {
  const steps = [], taken = new Set(), rows = new Map();
  let t = c.at, own = 0;
  c.steps.forEach((s) => { if (s.op === 'advance') t += s.ms; else if (s.op === 'set' && written.has(s.id)) rows.set(s.id, (rows.get(s.id) || []).concat({ s, t })); });
  // what of a recorded change isn't theirs, as a step; null: nothing
  const others = (eng, s) => {
    const now = eng.get(s.id), list = rows.get(s.id), i = list.findIndex((r) => r.s === s), had = i ? list[i - 1].s.attrs : (c.start[s.id] || {}).attributes, A = s.attrs || {}, was = had || {};
    if (!now) return s;
    // (when they last set it: its state, or that attribute; and whether the record gets to what they set soon enough after)
    const at = (k) => eng.log.reduce((l, e) => (e.kind === 'state' && e.key === s.id && e.by !== 'you' && (k == null ? String(e.from) !== String(e.to) : !!e.attrs && k in e.attrs) ? e.t : l), null);
    const gets = (k, is) => { const w = at(k); return w != null && list.slice(i + 1).some((r) => r.t <= w + OWN_WAY && is(r.s)); };
    if (String(now.state) !== String(s.state) && !(MOVING.test(s.state) && !eng._named(s.state) && gets(null, (r) => String(r.state) === String(now.state)))) return s;
    const left = {};
    [...new Set([...Object.keys(was), ...Object.keys(A)])].forEach((k) => {
      const v = k in A ? A[k] : null, x = (now.attributes || {})[k];
      if (canon(k in was ? was[k] : null) === canon(v) || canon(x == null ? null : x) === canon(v) || !tells(String(s.state), k, v)) return;
      if (!gets(k, (r) => canon((r.attrs || {})[k]) === canon(x))) left[k] = v;
    });
    return Object.keys(left).length ? { op: 'set', id: s.id, state: null, attrs: left } : null;
  };
  await playCheck(c, Object.assign({}, o, { play: async (eng, s, go) => {
    if (s.op === 'set' && written.has(s.id)) { s = others(eng, s); if (!s) { own++; return; } }
    // (0.39.0) ... or an event they just fired, or a start of theirs that came about by itself
    if (sbxOwn(eng, s, taken)) return;
    const last = steps[steps.length - 1];
    if (s.op === 'advance' && last && last.op === 'advance') steps[steps.length - 1] = { op: 'advance', ms: last.ms + s.ms }; else steps.push(s);
    await go(eng, s);
  } }), o.states);
  return Object.assign({}, c, { steps, own });
}
// the sun as a period of history began: up or down, and when it next rose and set. The recorder has when it did (its state),
// not when it next would (its attributes, left out of history), which is what sun triggers and conditions go by; where it has
// none of it, from the sun as it is now, a day apart. rows: the sun's history; now: its state now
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
  return { state: at0, attributes: Object.assign({}, up == null ? {} : { next_rising: new Date(up).toISOString() }, down == null ? {} : { next_setting: new Date(down).toISOString() }) };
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
  const ts = [...one.diffs.map((d) => d.t), ...one.rows.flatMap((r) => ['saved', 'edited'].flatMap((v) => (r[v] && r[v].at != null ? [r[v].at, Math.min(r[v].to, r[v].at + NEAR)] : [])))].sort((a, b) => a - b);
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
