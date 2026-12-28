import { EXACT_RE, humanize, shorten, toList } from './constants.js';
import { P, T } from './i18n.js';
import { clockText } from './times.js';
import { fmtDiffDur } from './ver_diff.js';

/* ---------- why a run stopped at its conditions (0.39.0b9) ----------
   The one reader of it: History's row and what its Why? asks, the debugger's list of attempts, Home health's and Problems'
   "hasn't got past". Each picked its own part of a trace, and the first false step anywhere below the failed condition was taken
   for the reason: in "(A or B) and C" with only B so, that was A.

   How Home Assistant decides (helpers/condition, 2026.12): an automation's conditions, and an "and", stop at the first that is
   false; an "or" at the first that is true; a "not" at the first that is true. So the last one looked at is the one that
   decided, for all three. What it takes all of to come out (an "or" that failed, an "and" that held under a "not") has every one of
   them looked at. A state condition on several entities is the same: all of them, or with match: any, one.
   A condition that can't be checked (an entity that is gone) is an error: the others are still looked at, and with none of them
   false the run stops for that.

   stopOf(trace) → { n: which of the automation's conditions (from 0), parts: [part] }, or null when the trace has no condition that
     stopped it. With several parts, any one of them otherwise would have been enough.
   stopAt(config, step) → the same from the place alone, as the integration keeps it (days.py): with nothing of what was seen.
   A part: { cond, kind, ent, attr, val: what the condition came to (true: it had to be not so), at: when it was looked at (ms), how,
     state: what was seen (null: the trace doesn't say) }, and by how:
     state | for (as wanted, but not for long enough: forMs) | noattr (it has no such attribute) | nonum (no number: state) |
     limit (what it is held against has no number) | time (now, day) | error (error, gone: the entity that isn't there) | '' */
const GROUPS = ['and', 'or', 'not'];
const kindOf = (c) => (typeof c === 'string' ? 'template' : !c || typeof c !== 'object' ? '' : c.condition ? String(c.condition) : GROUPS.find((k) => c[k] !== undefined) || '');
const kidsOf = (c) => toList(c.conditions !== undefined ? c.conditions : c[kindOf(c)]);
const last = (l) => (Array.isArray(l) && l.length ? l[l.length - 1] : null);
const num = (v) => { const t = Date.parse(v); return isFinite(t) ? t : null; };

// what a trace has at a place, and which of a condition's own were looked at, in order (by their places: what order a trace's keys
// are in says nothing)
function inTrace(tr) {
  const at = new Map();
  Object.keys(tr).forEach((p) => { const m = /^(.*\/(?:conditions|entity_id))\/(\d+)$/.exec(p); if (m) at.set(m[1], (at.get(m[1]) || []).concat(+m[2])); });
  const el = (p) => last(tr[p]);
  return { el, ran: (p) => (at.get(p) || []).sort((a, b) => a - b), came: (p) => { const e = el(p); return e && e.result ? e.result.result : undefined; } };
}
// ... of a place alone: the ones on the way to it
function inStep(step) {
  return { el: () => null, came: () => undefined, ran: (p) => { const m = step.startsWith(p + '/') ? /^\d+/.exec(step.slice(p.length + 1)) : null; return m ? [+m[0]] : []; } };
}

function part(see, c, ent, path, val) {
  const el = see.el(path), r = (el && el.result) || {}, msg = typeof r.message === 'string' ? r.message : '', none = /^value '(.*)' is non-numeric/.exec(msg);
  const out = { cond: c, kind: kindOf(c), ent: ent || null, attr: c && typeof c.attribute === 'string' ? c.attribute : null, val, at: el ? num(el.timestamp) : null, state: null, how: '' };
  if (el && el.error) { const e = String(el.error), gone = /(?:unknown (?:'\w+' )?|the '\w+' )entity ([a-z_]+\.[a-z0-9_]+)/.exec(e); return Object.assign(out, { how: 'error', error: e.split('\n').pop().replace(/^\s*In '[^']*'[^:]*: /, '').trim(), gone: gone ? gone[1] : null }); }
  if (none) return Object.assign(out, { how: 'nonum', state: none[1] === 'None' ? null : none[1] });
  if (/^attribute '.*' of entity \S+ does not exist$/.test(msg)) return Object.assign(out, { how: 'noattr' });
  // (Home Assistant sends a time of day as { __type, isoformat })
  if (r.now_time != null) return Object.assign(out, { how: 'time', now: String(r.now_time.isoformat || r.now_time), day: r.now_weekday || null });
  if (r.state !== undefined) {
    const cut = val === false && r.duration !== undefined ? num(r.duration) : null;
    return Object.assign(out, { state: r.state, how: cut != null ? 'for' : 'state', wanted: r.wanted_state }, cut != null && out.at != null ? { forMs: out.at - cut } : {});
  }
  return el && out.kind === 'numeric_state' && out.ent ? Object.assign(out, { how: 'limit' }) : out;
}
// what made a condition come to `val`: its parts
function why(see, c, path, val) {
  const kind = kindOf(c);
  // the one that decided: the last looked at, of those that came to it (where a trace says what each came to)
  const pick = (ran, at, want) => { const l = ran.filter((i) => see.came(at + '/' + i) === want); return l.length ? l[l.length - 1] : ran.some((i) => see.came(at + '/' + i) !== undefined) ? undefined : last(ran); };
  if (GROUPS.includes(kind)) {
    const kids = kidsOf(c), at = path + '/conditions', want = kind === 'not' ? !val : val, ran = see.ran(at).filter((i) => i < kids.length);
    if (kind === 'or' ? val : !val) { const i = pick(ran, at, want); return i == null ? [part(see, c, null, path, val)] : why(see, kids[i], at + '/' + i, want); }
    // (one that is switched off has no say)
    const all = kids.map((_, i) => i).filter((i) => !(kids[i] && kids[i].enabled === false) && see.came(at + '/' + i) !== null && (ran.includes(i) || !see.el(path)));
    return all.length ? all.flatMap((i) => why(see, kids[i], at + '/' + i, want)) : [part(see, c, null, path, val)];
  }
  const ents = kind === 'state' || kind === 'numeric_state' ? toList(c.entity_id) : [];
  if (!ents.length) return [part(see, c, null, path, val)];
  const at = path + '/entity_id', any = kind === 'state' && c.match === 'any', ran = see.ran(at).filter((i) => i < ents.length);
  if (any ? val : !val) { const i = ents.length === 1 ? 0 : pick(ran, at, val); return [i == null ? part(see, c, null, path, val) : part(see, c, ents[i], at + '/' + i, val)]; }
  return ents.map((e, i) => part(see, c, e, at + '/' + i, val));
}
// one that couldn't be checked: the first of it that says why
function broke(see, c, path) {
  const kids = GROUPS.includes(kindOf(c)) ? kidsOf(c) : null, at = path + (kids ? '/conditions' : '/entity_id'), i = see.ran(at).find((x) => (see.el(at + '/' + x) || {}).error);
  if (i === undefined) return [part(see, c, null, path, false)];
  return kids ? broke(see, kids[i], at + '/' + i) : [part(see, c, toList((c || {}).entity_id)[i], at + '/' + i, false)];
}
const condsOf = (cfg) => toList(cfg && cfg.conditions !== undefined ? cfg.conditions : cfg && cfg.condition);
export function stopOf(g) {
  const tr = (g && g.trace) || {}, conds = condsOf(g && g.config), see = inTrace(tr);
  const ran = Object.keys(tr).map((p) => /^condition\/(\d+)$/.exec(p)).filter(Boolean).map((m) => +m[1]).sort((a, b) => a - b);
  const no = ran.filter((i) => see.came('condition/' + i) === false).pop(), bad = ran.find((i) => (see.el('condition/' + i) || {}).error);
  if (no !== undefined) return { n: no, parts: why(see, conds[no], 'condition/' + no, false) };
  return bad === undefined ? null : { n: bad, parts: broke(see, conds[bad], 'condition/' + bad) };
}
export function stopAt(cfg, step) {
  const m = /^condition\/(\d+)/.exec(step || ''), conds = condsOf(cfg);
  return m && conds[+m[1]] !== undefined ? { n: +m[1], parts: why(inStep(step), conds[+m[1]], 'condition/' + m[1], false) } : null;
}

/* ---------- in words. nm(entity, attribute?): its name, or that attribute of it; st(entity, state, attribute?): a state of it, or a
   value of that attribute, as it is shown (else as it is written in the config) */
const nameOf = (nm, k, a) => (nm ? nm(k, a) : a ? `${k} ${a}` : k);
const stateOf = (st, k, s, a) => (st && k ? st(k, s, a) : s);
// the states a state condition allows (one that is a helper's: by its name)
const allowed = (c, ent, nm, st) => toList(c.state).map((s) => (/^input_[a-z]+\.[a-z0-9_]+$/.test(String(s)) ? nameOf(nm, s) : stateOf(st, ent, s, c.attribute))).join(T('or'));
const lasting = (c) => { const d = c && c.for != null ? fmtDiffDur(c.for) : null; return d ? ' ' + T('cond_for', { d }) : ''; };
// a condition in a few words
export function condText(c, nm, st) {
  if (c == null) return T('a_condition');
  if (typeof c === 'string') return T('template_2', { c: shorten(c, 60) });
  const kind = kindOf(c), ents = toList(c.entity_id), ent = ents.map((k) => nameOf(nm, k, c.attribute)).join(', '), lim = (v) => (typeof v === 'string' && EXACT_RE.test(v) ? nameOf(nm, v) : typeof v === 'string' ? clockText(v) : v);
  switch (kind) {
    case 'state': return T('is', { ent, state: allowed(c, ents[0], nm, st) }) + lasting(c);
    case 'numeric_state': return [ent, limits(c, nm)].filter(Boolean).join(' ');
    case 'template': return T('template', { value_template: shorten(c.value_template, 60) });
    case 'time': return T('time_2', { list: [c.after ? T('after', { after: lim(c.after) }) : '', c.before ? T('before', { before: lim(c.before) }) : '', c.weekday ? T('on_2', { weekday: toList(c.weekday).join(', ') }) : ''].filter(Boolean).join(' ') });
    case 'and': case 'or': case 'not': {
      const kids = kidsOf(c), said = kids.length && kids.length <= 3 ? kids.map((k) => condText(k, nm, st)).join(kind === 'and' ? T('cond_and') : T('or')) : '';
      return !said ? `${kind} (${P('n_conditions', kids.length)})` : kind === 'not' ? T('cond_not', { list: said }) : kids.length > 1 ? `(${said})` : said;
    }
    default: {
      // (Home Assistant's own by purpose: "light.is_on" of a target)
      const of = toList((c.target || {}).entity_id).map((k) => nameOf(nm, k)).join(', ') || ent, m = /^[a-z_]+\.([a-z0-9_]+)$/.exec(kind);
      return m ? [of, humanize(m[1]).toLowerCase()].filter(Boolean).join(' ') : humanize(kind || 'condition').toLowerCase() + (of ? ' ' + of : '');
    }
  }
}
// the condition of a part alone: on the entity it is about
const alone = (p) => (p.ent && toList(p.cond.entity_id).length > 1 ? Object.assign({}, p.cond, { entity_id: p.ent }) : p.cond);
const limits = (c, nm) => { const v = (x) => (typeof x === 'string' && EXACT_RE.test(x) ? nameOf(nm, x) : x); return [c.above != null ? T('above', { above: v(c.above) }) : '', c.below != null ? T('below', { below: v(c.below) }) : ''].filter(Boolean).join(' '); };
// what a part needed: "Garage Door to be open for 10 min", "Away not to be on", "Temperature above 10"
function need(p, nm, st) {
  const ent = p.ent && nameOf(nm, p.ent, p.attr);
  if (ent && p.kind === 'numeric_state') return p.val ? T('cond_not_to_be', { ent, state: limits(p.cond, nm) }) : condText(alone(p), nm, st);
  if (!ent || p.kind !== 'state') return p.val ? T('cond_not', { list: condText(p.cond, nm, st) }) : condText(p.cond, nm, st);
  const state = toList(p.cond.state).length === 1 && p.wanted != null ? stateOf(st, p.ent, p.wanted, p.attr) : allowed(p.cond, p.ent, nm, st);
  return (p.val ? T('cond_not_to_be', { ent, state }) : T('cond_to_be', { ent, state })) + lasting(p.cond);
}
// what was seen of it: "it was closed", or '' where the trace doesn't say
function saw(p, nm, st) {
  if (p.how === 'noattr') return T('stop_saw_noattr');
  if (p.how === 'limit') return T('stop_saw_limit', { name: [p.cond.above, p.cond.below].filter((x) => typeof x === 'string').map((x) => nameOf(nm, x)).join(T('or')) || T('stop_saw_limit_it') });
  if (p.how === 'time') { const days = toList(p.cond.weekday); return T('stop_saw', { state: p.day && days.length && !days.includes(p.day) ? p.day : clockText(p.now.slice(0, 5)) }); }
  if (p.how === 'nonum' && p.state == null) return T('stop_saw_nonum');
  if (p.state == null) return '';
  const state = stateOf(st, p.ent, p.state, p.attr);
  return p.how === 'for' ? T('stop_saw_for', { state }) : T('stop_saw', { state });
}
const LISTED = 3;
// in a sentence. The condition is said by its place: "condition 2 needs Garage Door to be open; it was closed"
export function stopText(x, nm, st) {
  if (!x) return T('a_condition_was_not_met');
  const n = x.n + 1, p = x.parts[0], seen = saw(p, nm, st);
  if (x.parts.length > 1) {
    const list = x.parts.slice(0, LISTED).map((y) => { const s = saw(y, nm, st); return need(y, nm, st) + (s ? ` (${s})` : ''); }).join('; ') + (x.parts.length > LISTED ? T('and_more', { n: x.parts.length - LISTED }) : '');
    return T('stop_any', { n, list });
  }
  if (p.how === 'error') return p.gone ? T('stop_gone', { n, name: nameOf(nm, p.gone) }) : T('stop_error', { n, e: p.error });
  if (seen && !(p.val && !p.ent)) return T('stop_needs', { n, need: need(p, nm, st), saw: seen });
  const cond = condText(alone(p), nm, st) + (seen ? ` (${seen})` : '');
  return p.val ? T('stop_needs_not', { n, cond }) : T('condition_wasn_t_met', { n, condText: cond });
}
// the condition that stopped it, as it is written (of a stop only its place is known of): "Vacation is off"
export const stopCond = (x, nm, st) => x.parts.slice(0, LISTED).map((p) => (p.val ? T('cond_not', { list: condText(alone(p), nm, st) }) : condText(alone(p), nm, st))).join(T('or')) + (x.parts.length > LISTED ? T('and_more', { n: x.parts.length - LISTED }) : '');
// what the logbook can be asked of it: { ent, state: as the run saw it (null: not known), at } of the first part it has anything of, else null.
// (It has the states of an entity: not its attributes, a time, a template)
export function stopAsk(x) {
  const p = x && x.parts.find((y) => y.ent && !y.attr && y.how !== 'error' && y.how !== 'limit');
  return p ? { ent: p.ent, state: p.state == null ? null : String(p.state), at: p.at } : null;
}
// why a run that isn't "finished" stopped: the condition, why a trigger didn't fire, or the error
export function whyStopped(g, nm, st) {
  const tr = (g && g.trace) || {};
  if (g.not_triggered || g.script_execution === 'not_triggered') {
    const k = Object.keys(tr).find((p) => /^trigger(\/\d+)?$/.test(p)), el = k && tr[k][0], res = (el && el.result) || {};
    const i = k && k.includes('/') ? +k.split('/')[1] : 0;
    return T('trigger_saw_a_change_but', { n: i + 1, extra: res.reason ? ': ' + String(res.reason).replace(/_/g, ' ') : '' });
  }
  if (g.script_execution === 'failed_conditions') return stopText(stopOf(g), nm, st);
  if (g.error) return T('error', { error: g.error });
  const bad = Object.keys(tr).map((p) => [p, (tr[p] || []).find((el) => el && el.error)]).find(([, el]) => el);
  return bad ? T('failed_4', { bad: bad[0], error: bad[1].error }) : '';
}
