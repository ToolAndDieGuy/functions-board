// The sandbox: saved checks: what one may hold, and one replayed.
import { EXACT_RE, SAFE_ID, toList } from '../constants.js';
import { P, T } from '../i18n.js';
import { CHECK_MAX, checkOver } from '../limits.js';
import { Sandbox } from './engine.js';
import { vagueWords } from './engine_vague.js';
import { cleanRule, isRule, ruleCounts, ruleEnts, ruleLanes, ruleParts, ruleVague, runRule, RULE_KINDS, sbxGoing } from './rules.js';
import { endedOf, runsOf } from './outcome.js';
import { attrStr } from './values.js';
import { timeText } from '../times.js';

/* ---------- saved checks (0.9.0): a run in the sandbox kept with what should come of it, replayed on the
   function's current configs, so "did I just break it?" has an answer. A check is
     { id, name, at: the sandbox clock it started at, start: { entity: { state, attributes } } as they were,
       items: the automations and scripts that took part (the function's own and the related ones on its board),
       steps: [{ op: set|event|mqtt|run|advance|next, … }], answers: [{ key, text, value }] given to its questions,
       expect: [{ k: state, id, state } | { k: ran|stopped|notran, id } | { k: apart, atmost, within, times, hold: a rule (rules.js) }] } ---------- */
// the longest one wait of a check, in milliseconds
export const CHECK_WAIT_MAX = 366 * 864e5;
export const CHECK_OPS = new Set(['set', 'event', 'mqtt', 'run', 'advance', 'next', 'press', 'ha', 'webhook', 'tag', 'calendar', 'say', 'behave', 'zwave']);
// one step of a check (or of what you do in the sandbox), done on an engine
export function sbxDoStep(eng, s) {
  switch (s.op) {
    case 'set': return eng.userSet(s.id, s.state, s.attrs, s.whole);
    case 'event': return eng.userEvent(s.type, s.data);
    case 'mqtt': return eng.userMqtt(s.topic, s.payload);
    case 'run': return eng.userRun(s.id, s.conds, s.ti, s.vars);
    case 'advance': return eng.advance(s.ms);
    case 'press': return eng.userPress(s.key);
    case 'zwave': return eng.userZwave(s.dev, s.id, s.value);
    case 'ha': return eng.userHA(s.event);
    case 'webhook': return eng.userWebhook(s.id, s.data, s.method, s.query);
    case 'tag': return eng.userTag(s.tag, s.device);
    case 'calendar': return eng.userCalendar(s.id, s.event, s.summary);
    case 'say': return eng.userSay(s.text);
    case 'behave': return eng.setBehave(s.id, s.how, s.ms);
    default: return eng.toNext();
  }
}
// (0.39.0b3) attr: an attribute of it ends as a value ({ k: 'attr', id, attr, state }): what an automation that sets a fan
// mode or a brightness comes to, where the state says nothing
export const CHECK_EXP = new Set(['state', 'attr', 'ran', 'stopped', 'notran', ...Object.keys(RULE_KINDS)]);
// (0.39.0b4) every part a step and an expectation of each kind holds as it is kept. A stored one with a part this board doesn't
// know says something this board can't read (a newer board gave its kind another part, as 0.39.0b3 gave a rule its attribute): it
// is not read as if that part weren't there. It is left out and the check marked, as for a kind it doesn't know, so the stored
// one is kept as it is and never judged on half of what it says. (What this board makes itself is cleaned to these, not held to them)
const STEP_PARTS = { set: ['id', 'state', 'attrs', 'whole'], press: ['key'], zwave: ['dev', 'id', 'value'], ha: ['event'], webhook: ['id', 'method', 'data', 'query'], tag: ['tag', 'device'],
  calendar: ['id', 'event', 'summary'], say: ['text'], behave: ['id', 'how', 'ms'], event: ['type', 'data'], mqtt: ['topic', 'payload'], run: ['id', 'conds', 'ti', 'vars'], advance: ['ms'], next: [] };
const EXP_PARTS = { state: ['id', 'state'], attr: ['id', 'attr', 'state'], ran: ['id'], stopped: ['id'], notran: ['id'] };
const only = (x, tag, parts) => Object.keys(x).every((k) => k === tag || parts.includes(k));
export const stepKnown = (x) => !!x && typeof x === 'object' && CHECK_OPS.has(x.op) && only(x, 'op', STEP_PARTS[x.op]);
export const expKnown = (x) => !!x && typeof x === 'object' && CHECK_EXP.has(x.k) && only(x, 'k', isRule(x) ? ruleParts(x) : EXP_PARTS[x.k]);
// what a check may hold, and no more (lib/limits.js). (0.36.4, D23) One over that is cut, and the cut is kept (cut: what), so it's
// never replayed as though it were whole
// o.stored: one that was stored, or comes from elsewhere (an import): held to the parts this board knows, as above
export function cleanCheck(c, o = {}) {
  if (!c || typeof c !== 'object' || !SAFE_ID.test(String(c.id))) return null;
  const cut = new Set([...checkOver(c).map((x) => x.what), ...(Array.isArray(c.cut) ? c.cut.filter((k) => k in CHECK_MAX || k === 'value' || k === 'unknown') : [])]);
  // (0.37.2, N13) a value the check acts on or expects (a state, a payload, a topic, an answer) that is too long is
  // cut and the cut kept ('value'): the scenario is no longer the one recorded, so it can't pass. A name is only a name
  const str = (v, n) => String(v == null ? '' : v).slice(0, n), id = (v) => (typeof v === 'string' && v.length < 300 ? v : null);
  const sem = (v, n) => { const t = String(v == null ? '' : v); if (t.length > n) cut.add('value'); return t.slice(0, n); };
  // (0.37.2, N14) a step or an expectation this board doesn't know (a newer board's, or malformed) is left out and the
  // check marked ('unknown'): a check missing part of itself never passes
  const unknown = () => { cut.add('unknown'); return null; };
  const plain = (v) => { try { const j = JSON.stringify(v == null ? {} : v); if (j.length <= 4000) return JSON.parse(j); } catch (e) { /* cut below */ } cut.add('value'); return {}; };
  const start = {};
  Object.entries(c.start && typeof c.start === 'object' ? c.start : {}).slice(0, CHECK_MAX.start).forEach(([k, v]) => {
    if (EXACT_RE.test(k) && v && typeof v === 'object') start[k] = { state: sem(v.state, 255), attributes: plain(v.attributes) };
  });
  const steps = (Array.isArray(c.steps) ? c.steps : []).slice(0, CHECK_MAX.steps).map((x) => {
    if (!x || !CHECK_OPS.has(x.op) || (o.stored && !stepKnown(x))) return unknown();
    if (x.op === 'set') return (id(x.id) || unknown()) && Object.assign({ op: 'set', id: x.id, state: x.state == null ? null : sem(x.state, 255) }, x.attrs && typeof x.attrs === 'object' && (Object.keys(x.attrs).length || x.whole === true) ? { attrs: plain(x.attrs) } : {}, x.whole === true ? { whole: true } : {});
    if (x.op === 'press') return { op: 'press', key: sem(x.key, 1000) };
    if (x.op === 'zwave') return { op: 'zwave', dev: sem(x.dev, 64), id: sem(x.id, 255), value: x.value == null || typeof x.value === 'boolean' || typeof x.value === 'number' ? (x.value == null ? null : x.value) : sem(x.value, 255) };
    if (x.op === 'ha') return { op: 'ha', event: x.event === 'shutdown' ? 'shutdown' : 'start' };
    if (x.op === 'webhook') return Object.assign({ op: 'webhook', id: sem(x.id, 255), method: str(x.method || 'POST', 10).toUpperCase(), data: plain(x.data) }, x.query && Object.keys(x.query).length ? { query: plain(x.query) } : {});
    if (x.op === 'tag') return Object.assign({ op: 'tag', tag: sem(x.tag, 255) }, typeof x.device === 'string' && x.device ? { device: sem(x.device, 64) } : {});
    if (x.op === 'calendar') return (id(x.id) || unknown()) && { op: 'calendar', id: x.id, event: x.event === 'end' ? 'end' : 'start', summary: sem(x.summary, 255) };
    if (x.op === 'say') return { op: 'say', text: sem(x.text, 500) };
    if (x.op === 'behave') return ((id(x.id) && ['ok', 'slow', 'fails', 'unavailable'].includes(x.how)) || unknown()) && { op: 'behave', id: x.id, how: x.how, ms: Math.max(0, Math.min(864e5, +x.ms || 0)) };
    if (x.op === 'event') return { op: 'event', type: sem(x.type, 255), data: plain(x.data) };
    if (x.op === 'mqtt') return { op: 'mqtt', topic: sem(x.topic, 255), payload: sem(x.payload, 4000) };
    // (0.36.5, D09) variables are a script's (its fields); an automation is run as Home Assistant runs one, with none,
    // so none are kept for it that its replay would leave out
    if (x.op === 'run') return (id(x.id) || unknown()) && Object.assign({ op: 'run', id: x.id, conds: !!x.conds, ti: Number.isInteger(x.ti) ? x.ti : null }, x.vars && typeof x.vars === 'object' && Object.keys(x.vars).length && !x.id.startsWith('automation.') ? { vars: plain(x.vars) } : {});
    if (x.op === 'advance') return { op: 'advance', ms: Math.max(0, Math.min(CHECK_WAIT_MAX, Math.round(+x.ms || 0))) };
    return { op: 'next' };
  }).filter(Boolean);
  const answers = (Array.isArray(c.answers) ? c.answers : []).slice(0, CHECK_MAX.answers).filter((a) => a && typeof a === 'object').map((a) => ({ key: sem(a.key, 300), text: sem(a.text, 500), value: typeof a.value === 'boolean' || typeof a.value === 'number' ? a.value : sem(a.value, 500) }));
  const expect = (Array.isArray(c.expect) ? c.expect : []).slice(0, CHECK_MAX.expect).filter((x) => (x && CHECK_EXP.has(x.k) && (!o.stored || expKnown(x)) && id(x.id) && (!isRule(x) || cleanRule(x)) && (x.k !== 'attr' || (typeof x.attr === 'string' && x.attr && x.attr.length <= 100))) || unknown() !== null).map((x) => (x.k === 'state' ? { k: 'state', id: x.id, state: sem(x.state, 255) } : x.k === 'attr' ? { k: 'attr', id: x.id, attr: x.attr, state: attrStr(sem(x.state, 255)) } : isRule(x) ? cleanRule(x) : { k: x.k, id: x.id }));
  const items = (Array.isArray(c.items) ? c.items : []).filter((k) => typeof k === 'string' && /^(automation|script)\.[a-z0-9_]+$/.test(k)).slice(0, CHECK_MAX.items);
  if (!steps.length || !expect.length) return null;
  return Object.assign({ id: String(c.id), name: str(c.name, 160) || 'Check', at: Number.isFinite(+c.at) ? Math.round(+c.at) : Date.now(), start, items, steps, answers, expect }, cut.size ? { cut: [...cut].sort() } : {});
}
// the entities whose states an expectation goes by (a run or a message has none)
export const expEnts = (x) => (isRule(x) ? ruleEnts(x) : x && (x.k === 'state' || x.k === 'attr') ? [x.id] : []);
// (0.39.0b9) What a check starts from, by one rule for every way one is made (a new one, one recorded again, what Explore or Try
// variations found): what its first recording had, never swapped for what the home is now; what this run started from; what is
// needed to say anything of it (what the run read, what its expectations and the function's rules name); and, while there is room,
// the rest of the function's pieces. (A rule's entity was left out, so every such check asked to be recorded again, for ever; and
// one recorded again lost a state it had, of a piece no longer on the board.)
// states: the home's as the run started; had, rec: { id: { state, attributes } }; need, more: ids
// → { start, unknown: the ones needed that nothing knows }
export function checkStart(states, { had = {}, rec = {}, need = [], more = [] } = {}) {
  const start = {}, unknown = [];
  const keep = (k, v) => {
    if (!EXACT_RE.test(k) || start[k] || !v) return;
    const attributes = {};
    // (big attributes left out)
    Object.entries(v.attributes || {}).forEach(([n, x]) => { try { if (JSON.stringify(x).length <= 400) attributes[n] = x; } catch (e) { /* not kept */ } });
    start[k] = { state: String(v.state), attributes };
  };
  Object.entries(had).forEach(([k, v]) => keep(k, v));
  Object.entries(rec).forEach(([k, v]) => { if (need.includes(k)) keep(k, v); });
  [...new Set(need)].forEach((k) => { if (states[k]) keep(k, states[k]); else if (EXACT_RE.test(k) && !start[k]) unknown.push(k); });
  Object.entries(rec).concat(more.map((k) => [k, states[k]])).forEach(([k, v]) => { if (Object.keys(start).length < CHECK_MAX.start) keep(k, v); });
  return { start, unknown };
}
// (0.39.0b11) which answers this sandbox gives: another number when the same check on the same configurations can come out otherwise
// than before (a rule read more strictly, a step understood better). The integration keeps it with how a check came out, and takes
// an answer of another number for none (CHECK_ANSWERS in const.py is the same; a static rule holds the two together)
export const ANSWERS = 6;
// replay one: o is what the board's sandbox gets (states, items, tz, tpl, resolve, fetch, name, condText). Returns
// { ok, unsure (a question it had no answer for), res: [{ ok, got }] per expectation, log }
// (0.36.4) a check is only a pass when the sandbox followed all of it: a template that read the real house (partly), a
// step or device action it doesn't know, a run of something not there, steps stopped by the loop limit, or a check cut to
// the limits makes it unsure (gaps), never a pass. "Doesn't run" about an automation with a trigger it doesn't follow is
// unsure too: nothing here could have started it
// (0.37.1, a third review: 25) a state turned the other way, to see whether an outcome hangs on it: on and off, open
// and closed swapped, a number moved by one, anything else unknown (unknown and unavailable: on)
export function sbxFlip(s) {
  const st = s ? String(s.state) : 'unknown', n = Number(st);
  const to = { on: 'off', off: 'on', open: 'closed', closed: 'open', home: 'not_home', not_home: 'home', locked: 'unlocked', unlocked: 'locked', unknown: 'on', unavailable: 'on' }[st]
    || (st.trim() !== '' && Number.isFinite(n) ? String(n + 1) : 'unknown');
  return Object.assign({}, s || { attributes: {} }, { state: to });
}
// why something couldn't be told, in words. may: what a rule or an expectation has as `unsure` ([{ id, from, until, short, going }]);
// o: { name(id), tz }. Of one thing, for one stretch: from when to when
export function cantSay(may, o) {
  const named = (l) => [...new Set(l.map((x) => (o.name ? o.name(x.id) : x.id)))].join(', '), w = (t) => timeText(t, { tz: o.tz, secs: true });
  if (may.every((x) => x.short)) return may.some((x) => x.going) ? T('chk_going', { what: named(may.filter((x) => x.going)) }) : T('chk_rule_short');
  const one = may.filter((x) => !x.short), k = [...new Set(one.map((x) => [x.id, x.from, x.until].join()))];
  if (k.length !== 1 || one[0].from == null) return T('chk_rule_unknown', { what: named(one) });
  return one[0].until != null ? T('chk_rule_unknown_at', { what: named(one), a: w(one[0].from), b: w(one[0].until) }) : T('chk_rule_unknown_from', { what: named(one), a: w(one[0].from) });
}
// (0.39.0b11) which expectation a failed check fails on: the first known to be broken. One that couldn't be told is no reason it fails,
// wherever it stands (a pump's two starts were told as "what its flow was isn't known")
const untold = (r) => !!(r.unsure && r.unsure.length);
export const firstBad = (res) => { const l = res || [], i = l.findIndex((r) => !r.ok && !untold(r)); return i >= 0 ? i : l.findIndex((r) => !r.ok); };
// what a gap is about, by name (0.39.0b8: "it reads input_boolean.vacation_mode"), the first four
const gapNames = (ids, name) => ids.slice(0, 4).map((id) => (name ? name(id) : id)).join(', ') + (ids.length > 4 ? ', …' : '');
export async function runCheck(c, o) {
  // (0.37.1, a third review: 32) a time no date can hold (a check damaged, or written by hand) is said, for this
  // check alone: it threw, and stopped every check after it
  if (!Number.isFinite(new Date(c.at).getTime())) return { ok: false, unsure: T('chk_bad_time'), blind: true, gaps: [{ why: 'time' }], res: c.expect.map(() => ({ ok: false, got: null })), log: [], eng: null, began: () => null, end: c.at, going: [] };
  const first = await playCheck(c, o, o.states);
  // (0.37.1, a third review: 25) what it read of this home and didn't capture, turned the other way: an outcome that
  // then differs hung on the home as it is now (a toggle, a count, a trigger's "from"), whatever the run changed after
  // it read it. Such a check is unsure, never a pass or a fail on that alone
  if (first.touched.length && !first.gaps.some((g) => g.why === 'uncaptured')) {
    const alt = Object.assign({}, o.states);
    first.touched.forEach((id) => { alt[id] = sbxFlip(o.states[id]); });
    const second = await playCheck(c, o, alt);
    const differs = first.res.some((r, i) => !second.res[i] || r.ok !== second.res[i].ok || r.got !== second.res[i].got || r.at !== second.res[i].at || r.count !== second.res[i].count);
    if (differs && !first.gaps.some((g) => g.why === 'uncaptured')) {
      const unc = first.touched.slice().sort();
      first.gaps.push({ why: 'uncaptured', what: gapNames(unc, o.name), ids: unc });
    }
  }
  const { gaps, res } = first;
  let unsure = first.asked;
  if (!unsure && gaps.length) {
    const g = gaps[0], name = g.id ? (o.name ? o.name(g.id) : g.id) : '';
    const what = g.what || '';
    const text = { cut: () => T('chk_gap_cut', { what }), partly: () => T('chk_gap_partly', { name, what }), action: () => T('chk_gap_action', { name }), vague: () => T('chk_gap_vague', { name, what }), field: () => T('chk_gap_field', { name, what }), answer: () => T('chk_gap_answer', { what }), halted: () => T('chk_gap_halted'),
      missing: () => T('chk_gap_missing', { name }), trigger: () => T('chk_gap_trigger', { name }), unknown: () => T('chk_gap_unknown'), uncaptured: () => T('chk_gap_uncaptured', { what }), absent: () => T('chk_gap_absent', { what }) }[g.why] || (() => T('chk_gap_other'));
    unsure = text() + (gaps.length > 1 ? ' ' + P('chk_gap_more', gaps.length - 1) : '');
  } else if (unsure) unsure = T('chk_gap_ask', { what: unsure });
  // (a rule something not known could have broken: no gap in what was followed, but no pass either)
  const may = !unsure && res.every((r) => r.ok || (r.unsure && r.unsure.length)) ? res.flatMap((r) => r.unsure || []) : [];
  if (may.length) unsure = cantSay(may, o);
  // (0.39.0b3) nothing it expects came up: every one is a rule, and none of them had anything to say in this run. Nothing is
  // broken and nothing was shown, so it is no pass (idle: said apart from what couldn't be told, for whoever tells the two apart)
  const idle = !unsure && res.length > 0 && res.every((r) => r.idle);
  if (idle) unsure = T('chk_idle');
  // (blind: the run itself couldn't be followed, so nothing that came of it is sure; a rule's unknown is that rule's alone)
  return { ok: !unsure && res.every((r) => r.ok), unsure, idle, blind: !!first.asked || gaps.length > 0, gaps, res, log: first.log, eng: first.eng, began: first.began, startOf: first.startOf, end: first.end, going: first.going };
}
// one run of a check, from these states of the home (what it didn't capture). o.play(eng, step, go): how a step is done, for
// one that looks at the run on its way (compare.js)
export async function playCheck(c, o, live) {
  const states = Object.assign({}, live);
  // (0.36.4, D10) the states as they were captured, attributes and all (none captured: none), at the check's own time
  const when = new Date(c.at).toISOString();
  Object.entries(c.start).forEach(([k, v]) => { states[k] = Object.assign({}, live[k] || {}, { state: v.state, attributes: v.attributes || {}, last_changed: when, last_updated: when }); });
  const answers = c.answers.slice();
  let unsure = null;
  const eng = new Sandbox(Object.assign({}, o, {
    states, now: c.at, onLog: null,
    ask: (q) => {
      const key = q.run ? q.run.item.id || '' : '', i = answers.findIndex((a) => a.key === key && a.text === q.text);
      if (i >= 0) return Promise.resolve(answers.splice(i, 1)[0].value);
      unsure = unsure || q.text;
      return Promise.resolve(false);
    },
  }));
  // (0.37.2, N23) what it reads that it didn't capture: such a state is this home's now, not the check's, so a pass on
  // it says nothing of the check. What the run itself changed was set by the check, and counts as captured
  const captured = new Set(Object.keys(c.start)), uncaptured = new Set(), now0 = eng._now.bind(eng);
  const mine = (id) => captured.has(id) || eng.items.has(id) || c.items.includes(id) || !eng.real[id];
  // (_now: what sets an entity reads it first, and that counts too)
  eng._now = (id) => {
    const x = now0(id);
    // (the automations and scripts it runs are its own: their being on is the run's, not a reading of the home)
    if (x && !eng.changed.has(id) && !mine(id)) uncaptured.add(id);
    return x;
  };
  // (0.37.1, a fourth review: 25) the first change of something it didn't capture that a trigger listens to: whether
  // that trigger fires hangs on what it was before, the home's now (a "from", a number crossing a line, the same
  // state set again), whatever the change. Turning it the other way once can't show that (18 and 19 both miss a
  // "from 20"), so such a check is unsure. Something set that no trigger listens to is the check's own: a pass
  const prevDep = new Set(), first = new Set(), onState0 = eng._onState.bind(eng);
  const names = (t, id) => {
    const p = eng._plat(t);
    if (p === 'template') return eng._reads(t.value_template, id);
    return toList(t.entity_id).includes(id) || !!(t.target && toList(t.target.entity_id).includes(id)) || (p === 'time' && toList(t.at).some((a) => (typeof a === 'object' && a ? a.entity_id : a) === id));
  };
  const listened = (id) => [...eng.items.values()].some((it) => it.kind === 'automation' && eng._on(it) && eng._trigs(it).some((t) => t.enabled !== false && names(t, id)));
  eng._onState = async (id, old, nu, lid) => {
    if (!first.has(id)) { first.add(id); if (!mine(id) && listened(id)) prevDep.add(id); }
    return onState0(id, old, nu, lid);
  };
  await eng.start();
  for (const s of c.steps) await (o.play ? o.play(eng, s, sbxDoStep) : sbxDoStep(eng, s));
  await eng.settle();
  // (0.39.0b4) the runs that had begun and weren't over as it ended: how such a run ends isn't known yet. One that is to run to
  // the end or to be stopped, with nothing over that says so, can't be told (never "got none": it is running)
  const going = sbxGoing(eng);
  const notYet = (k, got, still) => ({ ok: false, got, unsure: [{ id: k, from: still[0].t, until: null, short: true, going: true }] });
  const gaps = [];
  const gap = (why, extra) => { if (!gaps.some((g) => g.why === why && g.id === (extra && extra.id))) gaps.push(Object.assign({ why }, extra || {})); };
  if (c.cut && c.cut.includes('unknown')) gap('unknown');
  if (c.cut && c.cut.filter((k) => k !== 'unknown').length) gap('cut', { what: c.cut.filter((k) => k !== 'unknown').join(', ') });
  eng.log.forEach((e) => {
    if (e.gap) gap(e.gap, e.key ? Object.assign({ id: e.key }, e.what ? { what: e.what } : {}) : null);
    if (e.partly && e.partly.length) gap('partly', { id: e.key, what: [].concat(e.partly).join(', ') });
  });
  // what an entity was as the run began (null: the home has none, and the check doesn't say)
  const began = (id) => (states[id] ? String(states[id].state) : null);
  const res = c.expect.map((x) => {
    // a rule is held to the whole run. What it is about and the check didn't capture is the home's now: said, as below
    if (isRule(x)) {
      ruleEnts(x).forEach((id) => { if (!captured.has(id) && eng.real[id] && live[id]) uncaptured.add(id); });
      if (x.k === 'times' && ruleCounts(x.id) === 'run') { if (!eng.items.has(x.id)) gap('missing', { id: x.id }); else if (eng.unfollowed && eng.unfollowed.has(x.id)) gap('trigger', { id: x.id }); }
      return Object.assign({ got: null }, runRule(x, ruleLanes(eng.log, c.at, (id) => states[id] || null), eng.now, eng.log, sbxGoing(eng)));
    }
    if (x.k === 'state') { const st = eng.get(x.id), got = st ? String(st.state) : null; return { ok: got === x.state, got }; }
    // (0.39.0b12: what an entity had last isn't what it has while it is unavailable, though it is still there to read: rules.js)
    if (x.k === 'attr' && (eng.get(x.id) || {}).state === 'unavailable') return { ok: false, got: 'none', unsure: [{ id: x.id, attr: x.attr, from: eng.log.filter((e) => e.kind === 'state' && e.key === x.id && e.to === 'unavailable').reduce((t, e) => e.t, c.at), until: null }] };
    if (x.k === 'attr') { const st = eng.get(x.id), got = st ? attrStr((st.attributes || {})[x.attr]) : null; return { ok: got != null && got === attrStr(x.state), got: got == null ? 'none' : got }; }
    const r = runsOf(x.id, eng.log, going), got = r.ends.concat(r.still.length ? ['running'] : []).join(', ') || 'none';
    // (one that ran to the end settles both, whatever is still going)
    if (x.k !== 'notran' && r.still.length && !r.finished) return notYet(x.id, got, r.still);
    const more = endedOf(x.id, eng.log, going);
    if (x.k === 'ran') return Object.assign({ ok: r.finished > 0, got }, more);
    if (x.k === 'stopped') return Object.assign({ ok: r.stopped > 0 && !r.finished, got }, more);
    // (0.36.4, D08) "doesn't run" about something the sandbox doesn't hold, or can't start: unsure, not a pass
    if (!eng.items.has(x.id)) gap('missing', { id: x.id });
    else if (eng.unfollowed && eng.unfollowed.has(x.id)) gap('trigger', { id: x.id });
    // (0.39.0b12) it doesn't run: no run of it was taken on, as a rule counts them ("at most 0 times"). Only one that reached its end
    // counted, so a pump that an automation turned on, and that a stop step then ended, passed as "doesn't run"
    return Object.assign({ ok: !r.began.length, got }, more);
  });
  // (read last: the expectations read too)
  // (what the run changed at any point was the check's to set, though it was read before it changed: the engine reads
  // what it is about to set, as it sets it)
  // (0.37.1, a review: R10) ... but not a condition's read made before the check set it: that read the home as it is
  // now, and decided the run, whatever the check set afterwards. The log says what each condition read, and when
  const setAt = new Map(), condFirst = new Set();
  eng.log.forEach((e, i) => { if (e.kind === 'state' && !setAt.has(e.key)) setAt.set(e.key, i); });
  eng.log.forEach((e, i) => { if (e.kind === 'cond') (e.ents || []).forEach((id) => { if (!mine(id) && !(setAt.has(id) && setAt.get(id) < i)) condFirst.add(id); }); });
  const ruled = c.expect.flatMap(ruleEnts).filter((id) => uncaptured.has(id));
  const unc = [...new Set([...uncaptured].filter((id) => !eng.changed.has(id)).concat([...condFirst], [...prevDep], ruled))].sort();
  if (unc.length) gap('uncaptured', { what: gapNames(unc, o.name), ids: unc });
  // (after 0.38.2) ... and what a condition or a rule read that neither the check nor this home has: the scenario leaves out
  // something that decides it, so what came of it says nothing (it passed)
  const gone = new Set();
  eng.log.forEach((e, i) => { if (e.kind === 'cond') (e.ents || []).forEach((id) => { if (EXACT_RE.test(id) && !states[id] && !eng.items.has(id) && !(setAt.has(id) && setAt.get(id) < i)) gone.add(id); }); });
  c.expect.flatMap(ruleEnts).forEach((id) => { if (!states[id] && !setAt.has(id)) gone.add(id); });
  // (0.39.0b16) ... and what it told to do something: Home Assistant passes over what isn't there, and so what was to come of it isn't known
  eng.log.forEach((e) => { if (e.absent) gone.add(e.key); });
  if (gone.size) gap('absent', { what: gapNames([...gone], o.name), ids: [...gone] });
  // (0.39.0b16) what isn't known here and something went by, whoever it was: the engine notes it as it is read (engine_vague.js), the
  // expectations above too. A rule is held to all of the run, so to whether it was unknown at any point of it
  c.expect.filter((x) => ruleVague(eng, x)).forEach((x) => ruleEnts(x).forEach((id) => { const e = eng.wasVague.get(id); if (e) gap('vague', { id, what: vagueWords(e) }); }));
  eng.leaned.forEach((of, id) => gap('vague', { id, what: vagueWords(of) }));
  eng.unanswered.forEach((svc) => gap('answer', { what: svc }));
  // (every one read before the run changed it: whether it was set later or not, what it was may have decided the run)
  return { asked: unsure, gaps, res, log: eng.log, eng, touched: [...uncaptured].sort(), began, startOf: (id) => states[id] || null, end: eng.now, going };
}
