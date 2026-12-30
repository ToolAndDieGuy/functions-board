// The sandbox: the rules a saved check holds its run to, all the way through and not only at its end. Each is an expectation
// of a check like the others (checks.js runs it), of a kind (k):
//   apart   { id, is, other, otherIs, secs }  id must not be `is` while other is `otherIs`, for longer than secs
//   atmost  { id, is, secs }                  id must not be `is` for longer than secs at a time
//   within  { id, is, other, otherIs, secs }  each time other becomes `otherIs`, id must be `is` within secs
//   times   { id, is, how, n }                id must become `is` (an automation or a script: run; notify.x: be sent) exactly
//                                             (how: eq), at most (most) or at least (least) n times
//   hold    { id, other, otherIs }            nothing here may change id while other is `otherIs`; a person may
//  - (0.39.0b3) What a rule speaks of is an entity's state, or one attribute of it: `attr` beside `id`, `otherAttr` beside
//    `other` (a thermostat's fan mode, a light's brightness). `is` and `otherIs` are then values of that attribute
//    (values.js attrStr). Everything below reads a lane, and a lane is of a state or of an attribute: nothing else differs.
//  - A stretch counts from when it began, once it has lasted longer than secs: exactly secs is allowed. Each is by itself:
//    short ones aren't added up. With 0, any breaks it, one that begins and ends in the same moment too. One still going
//    on at the end counts for as long as it has lasted.
//  - A state that isn't known (not recorded, unknown, unavailable) could have been the one: where that would break the rule
//    it can't be told, never a pass. Nor can a time that isn't up when the run ends. (0.39.0b11) What happened in a stretch nobody
//    saw could be nothing or any number of things, however short it was: so "at most" can't be told over one, and neither can
//    "answered in time" where the asking could have been in it and no answer was there. What was seen stands all the same: a
//    rule seen broken is broken, and "at least" that was met is met.
//  - (0.39.0b3) A verdict carries what it rests on: `asked` is how many times the rule had something to say in the run (the
//    other became so, it was in the state, the while held). None is `idle`: the rule didn't come up, which breaks nothing
//    and shows nothing, and is never counted as held. How many times has no such thing: none is a count like any other.
import { EXACT_RE } from '../constants.js';
import { runsOf } from './outcome.js';
import { attrStr } from './values.js';
import { FIXED_STATES } from '../states.js';

export const RULE_SECS = 5;
// how many of a rule's occasions are told one by one
const EACH_MAX = 20;
const RULE_MAX = 31 * 86400, RULE_N_MAX = 10000;
const known = (s) => s != null && s !== 'unknown' && s !== 'unavailable';
// each kind: the parts it has (other: a second entity and its state) and what a new one starts with
export const RULE_KINDS = {
  apart: { parts: ['id', 'is', 'other', 'otherIs', 'secs'], secs: RULE_SECS },
  atmost: { parts: ['id', 'is', 'secs'], secs: 3600 },
  within: { parts: ['id', 'is', 'other', 'otherIs', 'secs'], secs: 10 },
  times: { parts: ['id', 'is', 'how', 'n'], n: 1 },
  hold: { parts: ['id', 'other', 'otherIs'] },
};
// (0.39.0) a function's own rules are kept with its saved checks, as one record of this id: they go where the checks go
// (one store, one sync, one undo, a rename in Replace). It is never listed or run as a check
export const FN_RULES_ID = 'fn-rules';
export const fnRulesRecord = (rules, at) => ({ id: FN_RULES_ID, name: 'Rules', at: at || 0, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: rules });
export const isRule = (x) => !!(x && Object.prototype.hasOwnProperty.call(RULE_KINDS, x.k));
// the parts a rule of its kind holds as it is kept (what cleanRule gives, and no others)
export const ruleParts = (x) => (isRule(x) ? [...RULE_KINDS[x.k].parts, 'attr', ...(RULE_KINDS[x.k].parts.includes('other') ? ['otherAttr'] : [])] : []);
// what a `times` rule counts, by what it is about
export const ruleCounts = (id) => (/^(automation|script)\./.test(id) ? 'run' : /^notify\./.test(id) ? 'sent' : 'state');
// (0.39.0b16, an outside audit, B) what a rule goes by, each as the side of it that it is: [{ id, attr: '' its state, or an attribute's name, role:
// 'id' | 'other' }] (a run or a message has no state to go by). One entity can be both sides ("on" and "at 144" of one lamp), and whoever asked
// which attribute goes with an id, by the id, was told the first side's for both: the rule passed on a brightness nobody knew
export const ruleSubjects = (x) => (isRule(x) ? [...(x.k === 'times' && ruleCounts(x.id) !== 'state' ? [] : [{ id: x.id, attr: String(x.attr || ''), role: 'id' }]), ...(x.other ? [{ id: x.other, attr: String(x.otherAttr || ''), role: 'other' }] : [])] : []);
// the entities those are of, for whoever has to have them at hand (the same one twice where it is both sides)
export const ruleEnts = (x) => ruleSubjects(x).map((s) => s.id);
// (0.39.0b16) what of it was unknown at any point of this run (engine_vague.js): [its subjects]. Any, and it can't be told of it
export const ruleDim = (eng, x) => ruleSubjects(x).filter((s) => eng.everVague(s.id, s.attr));
export const ruleVague = (eng, x) => ruleDim(eng, x).length > 0;

// (0.39.0b3) a number as it is typed into a form, read in one place: → { v }, what it comes to in whole `unit`s (seconds
// of a rule's time: unit 1, 60 or 3600; a count: 1; a wait's milliseconds: 1000), or { bad }, what is wrong with it:
// 'empty', 'nan', 'neg', 'part' (it doesn't come to a whole one: 0.4 s isn't 0 s, which would be another rule) or 'max'.
// Nothing wrong is rounded, cut to the most, or swapped for the value before: the form says it where it was typed
export function typedNumber(raw, { unit = 1, max = Infinity } = {}) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return { bad: 'empty' };
  const n = Number(s);
  if (!Number.isFinite(n)) return { bad: 'nan' };
  if (n < 0) return { bad: 'neg' };
  const v = n * unit, w = Math.round(v);
  if (Math.abs(v - w) > 1e-6) return { bad: 'part' };
  return w > max ? { bad: 'max' } : { v: w };
}
// the most a rule's number may be (p: 'secs' or 'n'): what cleanRule holds it to
export const ruleMax = (p) => (p === 'n' ? RULE_N_MAX : RULE_MAX);

// a rule as it is kept, or null for what isn't one
export function cleanRule(x) {
  if (!isRule(x)) return null;
  const has = (p) => RULE_KINDS[x.k].parts.includes(p), out = { k: x.k };
  const id = (v) => typeof v === 'string' && v.length < 300 && EXACT_RE.test(v), st = (v) => (v == null ? 'on' : String(v));
  const num = (v, dflt, max) => { const n = v == null ? dflt : +v; return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : null; };
  // (an attribute of it: a name, of something that has states. The two halves may be one entity when they aren't one thing of it)
  const at = (v, of) => (typeof v === 'string' && v && v.length <= 100 && ruleCounts(of) === 'state' ? v : null);
  const attr = at(x.attr, x.id), otherAttr = has('other') ? at(x.otherAttr, x.other) : null;
  if (!id(x.id) || (has('other') && (!id(x.other) || (x.id === x.other && attr === otherAttr)))) return null;
  for (const p of RULE_KINDS[x.k].parts) {
    if (p === 'id' || p === 'other') { out[p] = x[p]; const a = p === 'id' ? attr : otherAttr; if (a) out[p === 'id' ? 'attr' : 'otherAttr'] = a; }
    else if (p === 'is' || p === 'otherIs') {
      if (p === 'is' && x.k === 'times' && ruleCounts(x.id) !== 'state') continue;
      const v = (p === 'is' ? attr : otherAttr) ? attrStr(st(x[p])) : st(x[p]);
      if (!v || v.length > 255) return null;
      out[p] = v;
    } else if (p === 'how') out.how = ['eq', 'most', 'least'].includes(x.how) ? x.how : 'eq';
    else { const v = p === 'n' ? num(x.n, 1, RULE_N_MAX) : num(x.secs, RULE_KINDS[x.k].secs, RULE_MAX); if (v == null) return null; out[p] = v; }
  }
  return out;
}

// what an entity did in a run, as [{ t, s, lid }]: what it was at the start (null: not known), then each change of its state.
// Changes of one moment are all there, in the order they happened. attr: of that attribute of it instead (the log says which
// attributes changed with each entry, and to what)
// (0.39.0b12) While an entity is unavailable, what its attributes were last isn't what they are, though they are still there to read: the
// attribute isn't known until the entity is back, and then it is what it has. was: its state as the run began
export function stateLane(log, id, at, first, attr, was) {
  const lost = (s) => !!attr && s === 'unavailable';
  let v = first == null ? null : String(first);
  const out = [{ t: at, s: lost(was) ? null : v, lid: null }];
  log.forEach((e) => {
    if (e.kind !== 'state' || e.key !== id) return;
    if (!attr) v = String(e.to); else if (e.attrs && attr in e.attrs) v = attrStr(e.attrs[attr]);
    const s = lost(String(e.to)) ? null : v;
    if (s !== out[out.length - 1].s) out.push({ t: e.t, s, lid: e.id });
  });
  return out;
}
// the lanes of a run for its rules: (id, attr) → what it, or that attribute of it, did. startOf(id) → the entity as the run
// began ({ state, attributes }; null: not known)
export const ruleLanes = (log, at, startOf) => (id, attr) => { const s = startOf(id); return stateLane(log, id, at, !s ? null : attr ? attrStr((s.attributes || {})[attr]) : s.state, attr || null, s && String(s.state)); };
// an entity, or one attribute of it, as one name for a lane (the kinds below go by one name for each half of a rule)
const SUBJ = '\u0001';
const subj = (id, attr) => (attr ? id + SUBJ + attr : id), unsubj = (k) => { const i = String(k).indexOf(SUBJ); return i < 0 ? [k, null] : [k.slice(0, i), k.slice(i + 1)]; };

// the stretches where every lane is as wanted, read in the order of the log: { sure, may: [{ from, to }] }. sure: known all
// through (two that touch, one sure and one not, are both given: the longer one that may have been is a stretch of its own)
function stretches(lanes, want, end) {
  const evs = lanes.flatMap((l, i) => l.slice(1).map((x) => [x, i])).sort((x, y) => x[0].t - y[0].t || x[0].lid - y[0].lid);
  const now = lanes.map((l) => l[0].s), sure = [], may = [];
  let s0 = null, m0 = null, lid = null;
  const look = (t, entry = null) => {
    const yes = now.every((s, i) => s === want[i]), could = now.every((s, i) => s === want[i] || !known(s));
    if (yes && s0 == null) { s0 = t; lid = entry; } else if (!yes && s0 != null) { sure.push({ from: s0, to: t, lid }); s0 = null; }
    if (could && m0 == null) m0 = t; else if (!could && m0 != null) { may.push({ from: m0, to: t }); m0 = null; }
  };
  look(lanes[0][0].t);
  evs.forEach(([x, i]) => { now[i] = x.s; look(x.t, x.lid); });
  if (s0 != null) sure.push({ from: s0, to: end, lid });
  if (m0 != null) may.push({ from: m0, to: end });
  return { sure, may };
}
// what wasn't known of these entities in a stretch: [{ id, from, until }] (until null: to the end)
function unknownIn(ids, lanes, m, end) {
  return ids.map((id, n) => {
    const lane = lanes[n], over = (s, j) => { const e = lane[j + 1] ? lane[j + 1].t : end; return (s.t < m.to && e > m.from) || (m.from === m.to && s.t <= m.from && e >= m.from); };
    const i = lane.findIndex((s, j) => !known(s.s) && over(s, j));
    return i < 0 ? null : { id, from: lane[i].t, until: (lane.slice(i).find((s) => known(s.s)) || { t: null }).t };
  }).filter(Boolean);
}
// (0.39.0b11) the stretches a lane isn't known in: [{ from, to, was, next }] (was, next: what it was before and after; null: nothing)
const blindOf = (lane, end) => {
  const out = [];
  for (let i = 0; i < lane.length; i++) {
    if (known(lane[i].s)) continue;
    let j = i;
    while (j < lane.length && !known(lane[j].s)) j++;
    out.push({ from: lane[i].t, to: lane[j] ? lane[j].t : end, was: i ? lane[i - 1].s : null, next: lane[j] || null });
    i = j;
  }
  return out;
};
const firstOf = (list) => { const seen = new Set(); return list.filter((u) => !seen.has(u.id) && seen.add(u.id)); };
const HOLDS = { ok: true, at: null, to: null, n: 0, unsure: [] };
// what a rule's answer rests on: how many times it had something to say, and that it had nothing (only where nothing is
// broken or unknown: those say more)
const rests = (r, asked) => Object.assign(r, { asked, idle: r.ok && !asked });

const KINDS = {
  long(x, ids, want, laneOf, end) {
    const lanes = ids.map(laneOf), over = (s) => s.to - s.from > x.secs * 1000 || x.secs === 0;
    const { sure, may } = stretches(lanes, want, end), bad = sure.filter(over);
    if (bad.length) return { ok: false, at: bad[0].from, lid: bad[0].lid, to: bad[0].to, n: bad.length, unsure: [] };
    const maybe = may.filter(over);
    return Object.assign({}, HOLDS, { ok: !maybe.length, unsure: firstOf(maybe.flatMap((m) => unknownIn(ids, lanes, m, end))) });
  },
  // (it comes up each time the other is so: that is when the two could be together)
  apart: (x, laneOf, end) => rests(KINDS.long(x, [x.id, x.other], [x.is, x.otherIs], laneOf, end), stretches([laneOf(x.other)], [x.otherIs], end).sure.length),
  // (... each time it is so)
  atmost: (x, laneOf, end) => rests(KINDS.long(x, [x.id], [x.is], laneOf, end), stretches([laneOf(x.id)], [x.is], end).sure.length),
  // (being so already as the other one comes counts, and so does being so for a moment only: it answered)
  // each: every time it was asked, in order: { at, ok, to: when it answered (at: it was so already; null: never), late }
  within(x, laneOf, end) {
    const a = laneOf(x.id), b = laneOf(x.other), bad = [], unsure = [], each = [];
    let asked = 0;
    b.forEach((e, i) => {
      if (!i || e.s !== x.otherIs) return;
      asked++;
      const till = e.t + x.secs * 1000, was = a.filter((s) => s.t < e.t || (s.t === e.t && (s.lid == null || s.lid < e.lid))).pop() || a[0], after = a.slice(a.indexOf(was) + 1);
      const met = was.s === x.is ? e.t : (after.find((s) => s.s === x.is && s.t <= till) || { t: null }).t;
      if (met != null) { each.push({ at: e.t, ok: true, to: met }); return; }
      const blind = [was, ...after.filter((s) => s.t <= till)].some((s) => !known(s.s));
      if (blind) unsure.push(...unknownIn([x.id], [a], { from: e.t, to: Math.min(till, end) }, end));
      else if (end < till) unsure.push({ id: x.id, from: e.t, until: null, short: true });
      else if (!known(b[i - 1].s)) unsure.push({ id: x.other, from: b[i - 1].t, until: e.t });
      else { const came = after.find((s) => s.s === x.is); bad.push({ at: e.t, lid: e.lid, to: came ? came.t : end, never: !came }); each.push({ at: e.t, ok: false, to: came ? came.t : null }); }
    });
    if (bad.length) return rests({ ok: false, at: bad[0].at, lid: bad[0].lid, to: bad[0].to, never: bad[0].never, n: bad.length, unsure: [], each: each.slice(0, EACH_MAX) }, asked);
    // (it may have been asked while nobody saw: that matters where the answer wouldn't have been there in time. One that was so all along
    // answered whatever was asked)
    const not = a.map((s, i) => ({ from: s.t, to: a[i + 1] ? a[i + 1].t : null, is: s.s === x.is })).filter((s) => !s.is).reduce((l, s) => { const p = l[l.length - 1]; if (p && p.to === s.from && !a.some((y) => y.t === s.from && y.s === x.is)) p.to = s.to; else l.push({ from: s.from, to: s.to }); return l; }, []);
    blindOf(b, end).filter((u) => u.to > u.from).forEach((u) => { if (not.some((g) => { const t = Math.max(u.from, g.from); return t < u.to && (g.to == null || (t < g.to && g.to - t > x.secs * 1000)); })) unsure.push({ id: x.other, from: u.from, until: u.next ? u.to : null }); });
    return rests(Object.assign({}, HOLDS, { ok: !unsure.length, unsure: firstOf(unsure), each: each.slice(0, EACH_MAX) }), asked);
  },
  // going: the runs that had begun and weren't over when the run ended ([{ key, t }]): each is one that ran
  times(x, laneOf, end, log, going) {
    const what = ruleCounts(x.id), more = {};
    let hits, may = [];
    // (which runs count, and from when: outcome.js)
    if (what === 'run') {
      const r = runsOf(x.id, log, going), n = (how) => r.over.filter((e) => e.outcome === how).length;
      hits = r.began;
      // (said with the count: how many of them weren't over, waited, were stopped on their way, or ended in an error)
      Object.assign(more, { going: r.still.filter((g) => !g.waiting).length, waiting: r.still.filter((g) => g.waiting).length, errors: n('error'), cancelled: n('cancelled') });
    } else if (what === 'sent') hits = log.filter((e) => e.kind === 'call' && (e.svc === x.id || (e.ents || []).includes(x.id))).map((e) => ({ t: e.t, lid: e.id }));
    else {
      const lane = laneOf(x.id), blind = blindOf(lane, end);
      hits = lane.filter((s, i) => i && s.s === x.is && known(lane[i - 1].s)).map((s) => ({ t: s.t, lid: s.lid }));
      // (it went into a stretch nobody saw as something else and came out of it so: once at least. Else it may have been so all along)
      hits = hits.concat(blind.filter((u) => u.next && u.next.s === x.is && u.was != null && u.was !== x.is).map((u) => ({ t: u.to, lid: u.next.lid }))).sort((p, q) => p.t - q.t);
      may = blind.filter((u) => u.to > u.from || (u.next && u.next.s === x.is && u.was == null)).map((u) => ({ id: x.id, from: u.from, until: u.next ? u.to : null }));
    }
    const n = hits.length, most = x.how !== 'least' ? x.n : Infinity, least = x.how !== 'most' ? x.n : 0;
    if (n > most) return Object.assign({ ok: false, at: hits[most].t, lid: hits[most].lid == null ? null : hits[most].lid, to: hits[most].t, n: 1, count: n, unsure: [] }, more);
    if (n < least && !may.length) return Object.assign({ ok: false, at: end, lid: null, to: end, n: 1, count: n, few: true, unsure: [] }, more);
    const could = may.length > 0 && (n < least || most !== Infinity);
    return Object.assign({}, HOLDS, { ok: !could, count: n, unsure: could ? firstOf(may) : [] }, more);
  },
  // (it comes up each time the other is so: that is when it is to be left alone)
  // (what the scenario sets is a person's doing, or something outside)
  hold(x, laneOf, end, log) {
    const b = laneOf(x.other), at = (e) => b.filter((s) => s.lid == null || s.lid < e.id).pop() || b[0], hits = [], unsure = [];
    const [hid, hattr] = unsubj(x.id);
    log.forEach((e) => {
      // (a change of it: of its state, or of the attribute the rule is about)
      if (e.kind !== 'state' || e.key !== hid || e.by === 'you' || (hattr ? !(e.attrs && hattr in e.attrs) : String(e.from) === String(e.to))) return;
      const s = at(e);
      if (s.s === x.otherIs) hits.push({ t: e.t, to: hattr ? attrStr(e.attrs[hattr]) : e.to, lid: e.id });
      else if (!known(s.s)) unsure.push({ id: x.other, from: s.t, until: (b.slice(b.indexOf(s)).find((y) => known(y.s)) || { t: null }).t });
    });
    const asked = stretches([b], [x.otherIs], end).sure.length;
    if (hits.length) return rests({ ok: false, at: hits[0].t, to: hits[0].t, n: hits.length, became: String(hits[0].to), lid: hits[0].lid, unsure: [] }, asked);
    return rests(Object.assign({}, HOLDS, { ok: !unsure.length, unsure: firstOf(unsure) }), asked);
  },
};
// a rule over a run. laneOf(id) → its lane; end: when the run was over; log: its log. Returns { ok, at, to: the first time it
// was broken; lid: the entry of the log it was broken by (null: by none, only from that time on); n: how many times; unsure: [{ id, from, until, short }] what isn't known and could have broken it, from and until
// when (until null: to the end; short: the run ended before the time was up) }; what it rests on: asked, idle (see the top);
// and what its kind has to say of it: count, few, going, waiting, cancelled and errors (times), never and each (within), became (hold).
// going: the runs not over when it ended (sbxGoing(eng)): how many times counts them
// laneOf(id, attr): of an attribute when the rule is about one (ruleLanes makes it)
// says: all of that in the one word everyone goes by (rowSays)
export function runRule(x, laneOf, end, log = [], going = []) {
  const r = ruled(x, laneOf, end, log, going);
  return Object.assign(r, { says: rowSays(r) });
}
// what came of one expectation: broken, ok, idle (a rule that had nothing to say) or cant (it can't be told). One known to be broken is
// broken, whatever else isn't known: such a one has nothing in `unsure`
export const rowSays = (r) => (r.unsure && r.unsure.length ? 'cant' : !r.ok ? 'broken' : r.idle ? 'idle' : 'ok');
function ruled(x, laneOf, end, log, going) {
  if (!x.attr && !x.otherAttr) return KINDS[x.k](x, (id) => laneOf(id, null), end, log, going);
  const y = Object.assign({}, x, { id: subj(x.id, x.attr) }, x.other ? { other: subj(x.other, x.otherAttr) } : {});
  const r = KINDS[x.k](y, (k) => laneOf(...unsubj(k)), end, log, going);
  // (what wasn't known: the entity, and which attribute of it)
  return Object.assign(r, { unsure: (r.unsure || []).map((u) => { const [id, attr] = unsubj(u.id); return attr ? Object.assign({}, u, { id, attr }) : u; }) });
}
// the runs of a sandbox that have begun and aren't over, and those waiting their turn (since when): [{ key, t, waiting }]
export const sbxGoing = (eng) => (eng ? eng.going : []);

// the states a rule can name for an entity, the likeliest first: what Home Assistant holds it to, else those given (what it
// was, what the steps set)
const LIKELY = ['on', 'unlocked', 'open', 'home', 'playing', 'heat', 'cleaning', 'triggered', 'armed_away', 'active'];
export function ruleStates(id, seen) {
  const dom = String(id || '').split('.')[0], all = [...new Set([...(dom === 'person' || dom === 'device_tracker' ? ['home', 'not_home'] : FIXED_STATES[dom] || []), ...(seen || []).filter(known).map(String)])];
  const first = LIKELY.find((s) => all.includes(s));
  return first ? [first, ...all.filter((s) => s !== first)] : all.length ? all : ['on', 'off'];
}
