import { canon, EXACT_RE, humanize, shorten, toList, trigFlat } from './constants.js';
import { P, T } from './i18n.js';
import { clockText } from './times.js';

/* ---------- what changed, in words (0.16.0; worded in 0.16.2) ----------
   Two configs (a saved version's and another's, or the function as it is now) as sentences: "Waits 15 min instead
   of 10 min", "Added trigger: Garage door turns open", "Run mode changed from single to restart". Every word comes
   from the board's table (lib/i18n.js). */

// A Home Assistant duration ({hours, minutes, seconds}, "HH:MM:SS", or seconds) as words: "1 h 30 min"
export function fmtDiffDur(v) {
  if (v == null || v === '') return null;
  // (rc21) to the millisecond: rounded to seconds, a wait of 250 ms made 900 ms read "Waits 0 s instead of 0 s"
  let total = null;
  if (typeof v === 'number' && Number.isFinite(v)) total = v;
  else if (typeof v === 'string') {
    const m = v.trim().match(/^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
    if (m) total = (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0));
    else if (/^\d+(\.\d+)?$/.test(v.trim())) total = +v.trim();
    else return v.trim();
  } else if (typeof v === 'object' && !Array.isArray(v)) {
    const h = +(v.hours || 0), mi = +(v.minutes || 0), s = +(v.seconds || 0), d = +(v.days || 0), ms = +(v.milliseconds || 0);
    if ([h, mi, s, d, ms].some((x) => !Number.isFinite(x))) return JSON.stringify(v);
    total = d * 86400 + h * 3600 + mi * 60 + s + ms / 1000;
  }
  if (total == null || !Number.isFinite(total)) return String(v);
  const allMs = Math.round(total * 1000), milli = ((allMs % 1000) + 1000) % 1000;
  total = (allMs - milli) / 1000;
  const parts = [];
  const days = Math.floor(total / 86400); total %= 86400;
  const hrs = Math.floor(total / 3600); total %= 3600;
  const mins = Math.floor(total / 60); const secs = total % 60;
  if (days) parts.push(T('vd_u_d', { n: days }));
  if (hrs) parts.push(T('vd_u_h', { n: hrs }));
  if (mins) parts.push(T('vd_u_min', { n: mins }));
  if (secs || (!parts.length && !milli)) parts.push(T('vd_u_s', { n: secs }));
  if (milli) parts.push(T('vd_u_ms', { n: milli }));
  return parts.join(' ');
}

function valText(v) {
  if (v == null) return T('vd_none');
  if (Array.isArray(v)) return v.map(valText).join(', ');
  if (typeof v === 'object') return shorten(JSON.stringify(v), 60);
  return String(v);
}

// (0.39.2) two long texts that begin alike, each from a little before where they part: cut at the end alone, a template an hour later read the same as before
const PART = 40, LEAD = 14, fieldText = (k, a, b) => { const [old, now] = partText(a, b); return T('vd_field_changed', { field: humanize(k), old, now }); };
function partText(a, b) {
  const [x, y] = [a, b].map((v) => valText(v).replace(/\s+/g, ' ').trim());
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  // (from the start of a word)
  const at = Math.max(x.length, y.length) <= PART || i <= PART - LEAD ? 0 : Math.max(0, x.lastIndexOf(' ', i - LEAD) + 1);
  return [x, y].map((t) => (at ? '…' : '') + shorten(t.slice(at), PART));
}

// a sun trigger's offset as Home Assistant takes it ("-00:30:00", seconds or { minutes: -30 }) in words: "-30 min"
// (0.16.2: one written as a mapping read "[object Object]")
function offText(o) {
  if (typeof o === 'string') return o;
  const secs = typeof o === 'number' ? o : o && typeof o === 'object' && !Array.isArray(o) ? (+o.days || 0) * 86400 + (+o.hours || 0) * 3600 + (+o.minutes || 0) * 60 + (+o.seconds || 0) : NaN;
  return Number.isFinite(secs) ? (secs < 0 ? '-' : '+') + fmtDiffDur(Math.abs(secs)) : valText(o);
}

// what a trigger is, in words ("Garage door turns open"); how long it must last is said apart, when it changes
// a time of day as a step has it: a time ("06:30:00") as a time is written, a helper or a sensor by its name, with its offset
// (0.39.0b8: a wake-up time read "At input_datetime.wake_up")
const isEnt = (v) => typeof v === 'string' && EXACT_RE.test(v);
const atText = (v, nm) => toList(v).map((x) => (x && typeof x === 'object' && x.entity_id ? nm(x.entity_id) + (x.offset ? ` (${valText(x.offset)})` : '') : isEnt(x) ? nm(x) : typeof x === 'string' ? clockText(x) : valText(x))).join(', ');
// a limit: a number, or the helper that holds it
const limText = (v, nm) => (isEnt(v) ? nm(v) : valText(v));
export function trigSummary(t, nm) {
  if (!t || typeof t !== 'object') return T('vd_t_trigger');
  const kind = t.trigger || t.platform || 'trigger';
  const ents = toList(t.entity_id).map(nm).join(', ') || T('vd_t_something');
  if (kind === 'state') {
    if (t.from != null && t.to != null) return T('vd_t_from_to', { ents, from: valText(t.from), to: valText(t.to) });
    if (t.to != null) return T('vd_t_to', { ents, to: valText(t.to) });
    if (t.from != null) return T('vd_t_from', { ents, from: valText(t.from) });
    return T('vd_t_changes', { ents });
  }
  if (kind === 'numeric_state') {
    if (t.above != null && t.below != null) return T('vd_t_between', { ents, above: limText(t.above, nm), below: limText(t.below, nm) });
    if (t.above != null) return T('vd_t_above', { ents, above: limText(t.above, nm) });
    return T('vd_t_below', { ents, below: limText(t.below, nm) });
  }
  if (kind === 'time') return T('vd_t_time', { at: atText(t.at, nm) });
  if (kind === 'time_pattern') return T('vd_t_pattern');
  if (kind === 'sun') return t.offset ? T('vd_t_sun_off', { event: t.event || 'sunset', offset: offText(t.offset) }) : T('vd_t_sun', { event: t.event || 'sunset' });
  if (kind === 'event') return T('vd_t_event', { type: valText(t.event_type) });
  if (kind === 'mqtt') return T('vd_t_mqtt', { topic: trigFlat(t).topic || '' });
  if (kind === 'template') return T('vd_t_template');
  if (kind === 'homeassistant') return t.event === 'shutdown' ? T('vd_t_ha_stop') : T('vd_t_ha_start');
  if (kind === 'device') return T('vd_t_device', { type: humanize(t.type || t.domain || 'event') });
  return toList(t.entity_id).length ? T('vd_t_other_ents', { kind: humanize(kind), ents }) : humanize(kind);
}

// what a trigger, a condition or a step is known by, to find it in the other list. plain: without the name somebody gave it (a trigger's id), for
// what is left when the names didn't match: one given a name, or another, is still itself
function trigKey(t, plain) {
  if (!t || typeof t !== 'object') return '';
  if (t.id && !plain) return 'id:' + t.id;
  const kind = t.trigger || t.platform || '';
  const ent = toList(t.entity_id).join(',');
  return [kind, ent, t.event_type || '', trigFlat(t).topic || '', t.event || '', t.device_id || ''].join('|');
}

// which condition it is, a group also as Home Assistant's shorthand writes it ({ or: [...] }); and what a group holds
const GROUPS = ['and', 'or', 'not'];
export const condKind = (c) => (typeof c === 'string' ? 'template' : !c || typeof c !== 'object' ? '' : c.condition ? String(c.condition) : GROUPS.find((k) => c[k] !== undefined) || '');
export const condKids = (c) => toList(c.conditions !== undefined ? c.conditions : c[condKind(c)]);
export const condIsGroup = (c) => GROUPS.includes(condKind(c));

// what a condition checks, in words ("Auto-close is on"). A group is what is in it ("Door is open or Guest is on", 0.39.0b10; it was "any of
// 2 checks"), up to three; more are counted. inside: it is in another group
export function condSummary(c, nm, inside) {
  if (typeof c === 'string') return T('vd_c_template');
  if (!c || typeof c !== 'object') return T('vd_c_condition');
  const kind = condKind(c) || 'condition';
  const ents = toList(c.entity_id).map(nm).join(', ') || T('vd_t_something');
  if (kind === 'state') return T('vd_c_state', { ents, state: valText(c.state) });
  if (kind === 'numeric_state') {
    if (c.above != null && c.below != null) return T('vd_c_between', { ents, above: limText(c.above, nm), below: limText(c.below, nm) });
    if (c.above != null) return T('vd_c_above', { ents, above: limText(c.above, nm) });
    return T('vd_c_below', { ents, below: limText(c.below, nm) });
  }
  if (kind === 'time') return T('vd_c_time', { when: timeWords(c, nm) });
  if (kind === 'template') return T('vd_c_template');
  if (kind === 'sun') return T('vd_c_sun', { when: timeWords(c, nm) });
  if (GROUPS.includes(kind)) {
    const kids = condKids(c), n = kids.length;
    if (!n || n > 3) return kind === 'and' ? P('vd_c_and', n) : kind === 'or' ? P('vd_c_or', n) : P('vd_c_not', n);
    const said = kids.map((k) => condSummary(k, nm, n > 1 || kind === 'not')).join(kind === 'and' ? T('cond_and') : T('or'));
    return kind === 'not' ? T('cond_not', { list: said }) : inside && n > 1 ? `(${said})` : said;
  }
  if (kind === 'trigger') return T('vd_c_trigger', { id: valText(c.id) });
  return toList(c.entity_id).length ? T('vd_t_other_ents', { kind: humanize(kind), ents }) : humanize(kind);
}
// a time or sun condition's window: "after 22:00:00 and before 06:00:00, on mon, tue"
function timeWords(c, nm) {
  const w = [c.after != null ? T('vd_w_after', { t: atText(c.after, nm) }) : '', c.before != null ? T('vd_w_before', { t: atText(c.before, nm) }) : ''].filter(Boolean).join(T('vd_w_and'));
  const days = c.weekday != null ? T('vd_w_days', { days: valText(c.weekday) }) : '';
  return [w || T('vd_w_any'), days].filter(Boolean).join(', ');
}

function condKey(c, plain) {
  if (typeof c === 'string') return plain ? 'tpl' : 'tpl:' + c;
  if (!c || typeof c !== 'object') return '';
  return [condKind(c), toList(c.entity_id).join(','), plain ? '' : c.alias || ''].join('|');
}

// what a step acts on, by entity: where it is written now, and where it used to be
export function actEnts(a) {
  if (!a || typeof a !== 'object') return [];
  const tg = a.target && typeof a.target === 'object' ? a.target : {};
  return [...new Set([...toList(a.entity_id), ...toList(tg.entity_id), ...toList(a.data && a.data.entity_id)])].filter((x) => typeof x === 'string');
}
// what an action does, in words ("Turn on light Bed Light", "wait 10 min"). nm names an entity, and nm.act(id) an action and its fields
// (the board's _says()); without that it is its id: "light.turn_on on Bed Light"
export function actSummary(a, nm) {
  // (a check written as the template alone)
  if (typeof a === 'string') return T('vd_a_check', { what: T('vd_c_template') });
  if (!a || typeof a !== 'object') return T('vd_a_step');
  if (a.alias) return a.alias;
  const svc = a.action || a.service;
  if (typeof svc === 'string') {
    const ents = actEnts(a).map((k) => nm(k)).join(', '), said = nm.act && nm.act(svc);
    if (said) return ents ? T('vd_a_named', { act: said.name, ents }) : said.name;
    return ents ? T('vd_a_on', { svc, ents }) : svc;
  }
  if (a.delay != null) return T('vd_a_wait', { dur: fmtDiffDur(a.delay) });
  if (a.wait_for_trigger != null) return T('vd_a_wait_trig');
  if (a.wait_template != null) return T('vd_a_wait_tpl');
  if (a.condition != null) return T('vd_a_check', { what: condSummary(a, nm) });
  if (a.if != null) return T('vd_a_if');
  if (a.choose != null) return P('vd_a_choose', toList(a.choose).length);
  if (a.repeat != null) return T('vd_a_repeat');
  if (a.parallel != null) return T('vd_a_parallel');
  if (a.sequence != null) return T('vd_a_sequence');
  if (a.event != null) return T('vd_a_event', { type: a.event });
  if (a.stop != null) return T('vd_a_stop');
  if (a.variables != null) return T('vd_a_vars');
  if (a.device_id != null && a.type) return T('vd_t_device', { type: humanize(a.type) });
  return T('vd_a_step');
}
// a step as the lines of what it does, for whoever says that in a few (a box's Overview, 0.39.0b10): one that holds others by what is in
// it, "If Door is open: turn on Lamp", a line for each way it can go; a wait by what it waits for. They were "An if-then" and "Wait for a
// trigger". One that somebody named is its name. nm(entity): its name; say(step): a step in words
export const stepIsOn = (x) => !!x && x.enabled !== false;
const inLine = (s) => String(s).replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase());
export function stepLines(a, nm, say) {
  if (!a || typeof a !== 'object' || a.alias) return [say(a)];
  const on = (l) => toList(l).filter(stepIsOn);
  const all = (l) => {
    const x = on(l), two = () => x.slice(0, 2).map((c) => condSummary(c, nm, true)).join(', ');
    return !x.length ? T('vd_c_condition') : x.length > 3 ? T('sl_conds', { list: two(), n: x.length - 2 }) : condSummary({ and: x }, nm);
  };
  const some = (l) => { const x = on(l); return x.length ? x.slice(0, 2).map((s) => (s.alias ? String(s.alias) : inLine(say(s)))).concat(x.length > 2 ? [P('sl_more', x.length - 2)] : []).join(', ') : T('sl_nothing'); };
  const rest = (l) => (on(l).length ? [T('sl_else', { steps: some(l) })] : []);
  if (a.if != null) return [T('sl_if', { cond: all(a.if), steps: some(a.then) }), ...rest(a.else)];
  if (a.choose != null) {
    return on(a.choose).map((o, i) => {
      const steps = some(o.sequence);
      return o.alias ? T('sl_named', { name: o.alias, steps }) : i ? T('sl_elif', { cond: all(o.conditions), steps }) : T('sl_if', { cond: all(o.conditions), steps });
    }).concat(rest(a.default));
  }
  if (a.repeat && typeof a.repeat === 'object') {
    const r = a.repeat, steps = some(r.sequence);
    if (r.count != null) return [T('sl_count', { n: valText(r.count), steps })];
    if (r.for_each != null) return [T('sl_each', { list: shorten(valText(r.for_each), 40), steps })];
    return [r.while != null ? T('sl_while', { cond: all(r.while), steps }) : T('sl_until', { cond: all(r.until), steps })];
  }
  if (a.wait_for_trigger != null) {
    const what = on(a.wait_for_trigger).map((t) => trigSummary(t, nm)), most = a.timeout != null ? fmtDiffDur(a.timeout) : '';
    if (!what.length || what.length > 3) return [say(a)];
    return [most ? T('sl_wait_most', { what: what.join(T('or')), dur: most }) : T('sl_wait', { what: what.join(T('or')) })];
  }
  // (run side by side: what each branch does, a branch of several by its first ones)
  if (a.parallel != null) return [T('sl_parallel', { steps: some(on(a.parallel).flatMap((s) => (Array.isArray(s) ? s : s.sequence && !s.alias ? on(s.sequence) : [s]))) })];
  if (a.sequence != null) return on(a.sequence).flatMap((s) => stepLines(s, nm, say));
  return [say(a)];
}
function actKey(a, plain) {
  if (!a || typeof a !== 'object') return '';
  if (a.alias && !plain) return 'alias:' + a.alias;
  const svc = a.action || a.service;
  if (typeof svc === 'string') {
    const tgt = a.target || {};
    return 'svc:' + svc + '|' + toList(tgt.entity_id || a.entity_id).join(',');
  }
  if (a.delay != null) return 'delay';
  if (a.wait_for_trigger != null) return 'wait_trigger';
  if (a.wait_template != null) return 'wait_tpl';
  if (a.if != null) return 'if';
  if (a.choose != null) return 'choose';
  if (a.repeat != null) return 'repeat';
  if (a.event != null) return 'event:' + a.event;
  if (a.condition != null) return 'cond:' + a.condition;
  return ['parallel', 'sequence', 'stop', 'variables'].find((k) => a[k] != null) || '';
}

// Pair items from two lists by exact canon match first, then by what each is known by, then by that without its name
function pairLists(listA, listB, keyFn) {
  const usedA = new Set(), usedB = new Set();
  const pairs = [], same = []; // [idxA, idxB]: changed in place; the same in both
  // 1. exact matches
  listA.forEach((a, i) => {
    const ca = canon(a);
    const j = listB.findIndex((b, idx) => !usedB.has(idx) && canon(b) === ca);
    if (j >= 0) { usedA.add(i); usedB.add(j); same.push([i, j]); }
  });
  // 2. the same thing (modified in place); 3. ... under another name
  [false, true].forEach((plain) => listA.forEach((a, i) => {
    if (usedA.has(i)) return;
    const ka = keyFn(a, plain);
    if (!ka) return;
    const j = listB.findIndex((b, idx) => !usedB.has(idx) && keyFn(b, plain) === ka);
    if (j >= 0) { usedA.add(i); usedB.add(j); pairs.push([i, j]); }
  }));
  const remA = listA.map((_, i) => i).filter((i) => !usedA.has(i));
  const remB = listB.map((_, i) => i).filter((i) => !usedB.has(i));
  const removed = remA.map((i) => ({ idx: i, item: listA[i] }));
  const added = remB.map((j) => ({ idx: j, item: listB[j] }));
  // (rc21) what is in both, in another order: the first list's order isn't the second's
  const both = same.concat(pairs).sort((x, y) => x[0] - y[0]);
  return { pairs, removed, added, moved: both.some((x, i) => i && x[1] < both[i - 1][1]) };
}

// a trigger, condition or action that's still there, changed: what it was and what it is, how long it must last,
// and its template
// a sentence starts with a capital, unless what it starts with is an id
export const cap = (x) => (/^[a-z_]+\.[a-z0-9_]/.test(String(x)) ? String(x) : String(x).replace(/^./, (c) => c.toUpperCase()));
const durLines = (a, b, what, area, out, K) => {
  if (canon(a.for) === canon(b.for)) return;
  const da = fmtDiffDur(a.for), db = fmtDiffDur(b.for);
  out.push({ kind: 'changed', area, text: da && db ? K.instead(cap(what), db, da) : db ? K.added(what, db) : K.removed(what, da) });
};
function diffTriggerPair(a, b, nm, out) {
  const was = trigSummary(a, nm), now = trigSummary(b, nm);
  if (a.enabled !== b.enabled) out.push({ kind: 'changed', area: 'trigger', text: b.enabled === false ? T('vd_trig_disabled', { what: now }) : T('vd_trig_enabled', { what: now }) });
  if (was !== now) out.push({ kind: 'changed', area: 'trigger', text: T('vd_trig_now', { now, was }) });
  durLines(a, b, now, 'trigger', out, {
    instead: (what, newDur, oldDur) => T('vd_trig_for_instead', { what, newDur, oldDur }),
    added: (what, dur) => T('vd_trig_for_added', { what, dur }),
    removed: (what, dur) => T('vd_trig_for_removed', { what, dur }),
  });
  if (a.value_template !== b.value_template) out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_trig', { what: now }) });
}

function diffCondPair(a, b, nm, out) {
  const n0 = out.length, was = condSummary(a, nm), now = condSummary(b, nm), kind = condKind(b);
  if (typeof a === 'string' && typeof b === 'string') { out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_cond', { what: now }) }); return; }
  if (a.enabled !== b.enabled) out.push({ kind: 'changed', area: 'condition', text: b.enabled === false ? T('vd_cond_disabled', { what: now }) : T('vd_cond_enabled', { what: now }) });
  // a group: what changed is in it
  if (GROUPS.includes(kind) && condKind(a) === kind) {
    diffConds(condKids(a), condKids(b), nm, out, kind === 'and' ? T('vd_g_and') : kind === 'or' ? T('vd_g_or') : T('vd_g_not'));
    if (out.length === n0) out.push({ kind: 'changed', area: 'condition', text: T('vd_cond_updated', { what: now }) });
    return;
  }
  if (was !== now) out.push({ kind: 'changed', area: 'condition', text: T('vd_cond_now', { now, was }) });
  durLines(a, b, now, 'condition', out, {
    instead: (what, newDur, oldDur) => T('vd_cond_for_instead', { what, newDur, oldDur }),
    added: (what, dur) => T('vd_cond_for_added', { what, dur }),
    removed: (what, dur) => T('vd_cond_for_removed', { what, dur }),
  });
  if (a.value_template !== b.value_template) out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_cond', { what: now }) });
  if (out.length === n0) out.push({ kind: 'changed', area: 'condition', text: T('vd_cond_updated', { what: now }) });
}
// two lists of conditions; group: what the group they are in asks of them, in words
function diffConds(A, B, nm, out, group) {
  const p = pairLists(A, B, condKey);
  p.pairs.forEach(([i, j]) => diffCondPair(A[i], B[j], nm, out));
  p.added.forEach(({ item }) => out.push({ kind: 'added', area: 'condition', text: group ? T('vd_cond_in_added', { group, what: condSummary(item, nm) }) : T('vd_cond_added', { what: condSummary(item, nm) }) }));
  p.removed.forEach(({ item }) => out.push({ kind: 'removed', area: 'condition', text: group ? T('vd_cond_in_removed', { group, what: condSummary(item, nm) }) : T('vd_cond_removed', { what: condSummary(item, nm) }) }));
}
function diffTrigs(A, B, nm, out) {
  const p = pairLists(A, B, trigKey);
  p.pairs.forEach(([i, j]) => {
    const n0 = out.length;
    diffTriggerPair(A[i], B[j], nm, out);
    if (out.length === n0) out.push({ kind: 'changed', area: 'trigger', text: T('vd_trig_updated', { what: trigSummary(B[j], nm) }) });
  });
  p.added.forEach(({ item }) => out.push({ kind: 'added', area: 'trigger', text: T('vd_trig_added', { what: trigSummary(item, nm) }) }));
  p.removed.forEach(({ item }) => out.push({ kind: 'removed', area: 'trigger', text: T('vd_trig_removed', { what: trigSummary(item, nm) }) }));
}
// (rc21) the same steps in another order is a change of its own (on then off, made off then on, leaves the light on): matched wherever
// they were, a reorder was said only as "other settings changed", and not at all beside a rename
// a step added or taken out is said whole: one that holds others by what is in it, three lines at most (0.39.0b10)
function stepWhole(a, nm) {
  const plain = actSummary(a, nm), l = stepLines(a, nm, (s) => cap(actSummary(s, nm)));
  return l.length === 1 && l[0] === cap(plain) ? plain : l.slice(0, 3).concat(l.length > 3 ? [cap(P('ov_more', l.length - 3))] : []).join('. ');
}
function diffSteps(A, B, nm, out, inside) {
  const p = pairLists(A, B, actKey);
  p.pairs.forEach(([i, j]) => diffActionPair(A[i], B[j], nm, out, inside));
  p.added.forEach(({ item }) => out.push({ kind: 'added', area: 'action', text: T('vd_act_added', { what: stepWhole(item, nm) }) }));
  p.removed.forEach(({ item }) => out.push({ kind: 'removed', area: 'action', text: T('vd_act_removed', { what: stepWhole(item, nm) }) }));
  if (p.moved) out.push({ kind: 'changed', area: 'action', text: T('vd_act_order') });
}
// (0.39.0b10) what changed inside a step that holds others (an if-then, a choice, a repeat, steps side by side, a wait's triggers), a line for
// each, said with the step it is in and where in it. It was "Changed action: a choice of 2 options", whatever had changed.
// inside: that step is in another one already, which is the one said (the step in the list a person sees)
function diffInside(a, b, nm, out, step, inside) {
  const part = (where, look) => {
    const got = [];
    look(got);
    got.forEach((l) => out.push(inside ? l : Object.assign(l, { text: T('vd_in', { where, text: l.text }) })));
  };
  const lists = (x) => toList(x).map((s) => (Array.isArray(s) ? { sequence: s } : s));
  if (a.if != null && b.if != null) {
    part(step, (o) => { diffConds(toList(a.if), toList(b.if), nm, o); diffSteps(toList(a.then), toList(b.then), nm, o, true); });
    part(T('vd_in_else', { step }), (o) => diffSteps(toList(a.else), toList(b.else), nm, o, true));
  }
  if (a.choose != null && b.choose != null) {
    // (an option is known by its conditions; of what is left, the first is the first)
    const A = toList(a.choose).map((x) => x || {}), B = toList(b.choose).map((x) => x || {}), p = pairLists(A, B, (x, plain) => (plain || !x.alias ? 'if:' + canon(x.conditions) : 'alias:' + x.alias));
    const left = Math.min(p.removed.length, p.added.length), both = p.pairs.concat(p.removed.slice(0, left).map((x, i) => [x.idx, p.added[i].idx])).sort((x, y) => x[1] - y[1]);
    both.forEach(([i, j]) => part(T('vd_in_option', { step, n: j + 1 }), (o) => {
      const n0 = o.length;
      diffConds(toList(A[i].conditions), toList(B[j].conditions), nm, o);
      diffSteps(toList(A[i].sequence), toList(B[j].sequence), nm, o, true);
      if (o.length === n0) o.push({ kind: 'changed', area: 'action', text: T('vd_opt_changed') });
    }));
    part(step, (o) => {
      p.added.slice(left).forEach(({ item }) => o.push({ kind: 'added', area: 'action', text: T('vd_ch_added', { what: stepWhole({ choose: [item] }, nm) }) }));
      p.removed.slice(left).forEach(({ item }) => o.push({ kind: 'removed', area: 'action', text: T('vd_ch_removed', { what: stepWhole({ choose: [item] }, nm) }) }));
      if (p.moved) o.push({ kind: 'changed', area: 'action', text: T('vd_opts_order') });
    });
    part(T('vd_in_default', { step }), (o) => diffSteps(toList(a.default), toList(b.default), nm, o, true));
  }
  if (a.repeat && b.repeat && typeof a.repeat === 'object' && typeof b.repeat === 'object') {
    const x = a.repeat, y = b.repeat, by = (r) => ['count', 'for_each', 'while', 'until'].find((k) => r[k] != null);
    part(step, (o) => {
      if (by(x) !== by(y)) o.push({ kind: 'changed', area: 'action', text: T('vd_rep_other') });
      else if (canon(x.count) !== canon(y.count)) o.push({ kind: 'changed', area: 'action', text: T('vd_rep_count', { now: valText(y.count), old: valText(x.count) }) });
      else if (canon(x.for_each) !== canon(y.for_each)) o.push({ kind: 'changed', area: 'action', text: T('vd_rep_each', { now: shorten(valText(y.for_each), 40), old: shorten(valText(x.for_each), 40) }) });
      ['while', 'until'].forEach((k) => diffConds(toList(x[k]), toList(y[k]), nm, o));
      diffSteps(toList(x.sequence), toList(y.sequence), nm, o, true);
    });
  }
  if (a.parallel != null && b.parallel != null) part(step, (o) => diffSteps(lists(a.parallel), lists(b.parallel), nm, o, true));
  if (a.sequence != null && b.sequence != null) part(step, (o) => diffSteps(toList(a.sequence), toList(b.sequence), nm, o, true));
  if (a.wait_for_trigger != null && b.wait_for_trigger != null) part(step, (o) => diffTrigs(toList(a.wait_for_trigger), toList(b.wait_for_trigger), nm, o));
}

function diffActionPair(a, b, nm, out, inside) {
  const n0 = out.length;
  // a condition among the steps is a condition
  if (a.condition != null && b.condition != null) { diffCondPair(a, b, nm, out); return; }
  const label = actSummary(b, nm);
  if ((a.alias || '') !== (b.alias || '')) {
    const what = cap(actSummary(Object.assign({}, b, { alias: '' }), nm));
    out.push({ kind: 'changed', area: 'action', text: b.alias ? T('vd_act_called', { what, now: b.alias }) : T('vd_act_uncalled', { what, old: a.alias }) });
  }
  if (a.enabled !== b.enabled) {
    out.push({ kind: 'changed', area: 'action', text: b.enabled === false ? T('vd_act_disabled', { what: label }) : T('vd_act_enabled', { what: label }) });
  }
  if (a.delay != null && b.delay != null && canon(a.delay) !== canon(b.delay)) {
    out.push({ kind: 'changed', area: 'action', text: T('vd_waits_instead', { newDur: fmtDiffDur(b.delay), oldDur: fmtDiffDur(a.delay) }) });
    return;
  }
  if ((a.timeout != null || b.timeout != null) && canon(a.timeout) !== canon(b.timeout)) {
    const da = fmtDiffDur(a.timeout), db = fmtDiffDur(b.timeout);
    if (da && db) out.push({ kind: 'changed', area: 'action', text: T('vd_timeout_instead', { what: cap(label), newDur: db, oldDur: da }) });
    else if (db) out.push({ kind: 'changed', area: 'action', text: T('vd_timeout_added', { what: cap(label), dur: db }) });
    else out.push({ kind: 'changed', area: 'action', text: T('vd_timeout_removed', { what: cap(label), dur: da }) });
  }
  // (a template in place of the data is one text, not a letter a line)
  const asData = (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : {}), da = asData(a.data), db = asData(b.data);
  if (canon(a.data) !== canon(b.data) && (typeof a.data === 'string' || typeof b.data === 'string')) out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_act', { what: label }) });
  const dataKeys = new Set([...Object.keys(da), ...Object.keys(db)]), of = nm.act && nm.act(b.action || b.service);
  for (const k of dataKeys) {
    if (canon(da[k]) === canon(db[k])) continue;
    out.push({ kind: 'changed', area: 'action', text: T('vd_act_param', { what: cap(label), key: of ? of.field(k) : k, old: shorten(valText(da[k]), 35), now: shorten(valText(db[k]), 35) }) });
  }
  if (canon(a.target) !== canon(b.target)) out.push({ kind: 'changed', area: 'action', text: T('vd_act_target', { what: cap(label) }) });
  if (a.value_template !== b.value_template && (a.value_template || b.value_template)) out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_act', { what: label }) });
  diffInside(a, b, nm, out, cap(label), inside);
  if (out.length === n0) out.push({ kind: 'changed', area: 'action', text: T('vd_act_updated', { what: label }) });
}

export function diffConfigs(before, after, kind, opts = {}) {
  const nm = opts.name || ((x) => x);
  // (0.38.0rc13) what Home Assistant takes anyway, written out in one of them, is no difference
  const runs = (c) => { if ((kind !== 'automation' && kind !== 'script') || !c || typeof c !== 'object') return c; const o = Object.assign({}, c); if (o.mode === 'single') delete o.mode; if (o.max === 10) delete o.max; return o; };
  if (canon(runs(before)) === canon(runs(after))) return [];
  const a = before && typeof before === 'object' ? before : {};
  const b = after && typeof after === 'object' ? after : {};
  const out = [];

  if (kind === 'automation' || kind === 'script') {
    // (0.38.0rc13) one made from a blueprint is its blueprint and its inputs: those are what can differ. Made from one
    // in one and of its own steps in the other: that is the difference (its steps aren't listed one by one as new)
    const ba = a.use_blueprint, bb = b.use_blueprint;
    if (ba || bb) {
      const pa = ba && ba.path, pb = bb && bb.path, ia = (ba && ba.input) || {}, ib = (bb && bb.input) || {};
      if (!pa || !pb) return [{ kind: 'changed', area: 'setting', text: pb ? T('vd_bp_now', { path: pb }) : T('vd_bp_no_more', { path: pa }) }];
      if (pa !== pb) out.push({ kind: 'changed', area: 'setting', text: T('vd_bp_changed', { old: pa, now: pb }) });
      for (const k of [...new Set([...Object.keys(ia), ...Object.keys(ib)])].sort()) {
        if (canon(ia[k]) !== canon(ib[k])) out.push({ kind: 'changed', area: 'setting', text: fieldText(k, ia[k], ib[k]) });
      }
    }
    if ((a.alias || '') !== (b.alias || '')) {
      out.push({ kind: 'changed', area: 'alias', text: T('vd_renamed', { old: a.alias || T('vd_unnamed'), now: b.alias || T('vd_unnamed') }) });
    }
    if ((a.description || '') !== (b.description || '')) {
      out.push({ kind: 'changed', area: 'setting', text: T('vd_desc_changed') });
    }
    const ma = a.mode || 'single', mb = b.mode || 'single';
    if (ma !== mb) out.push({ kind: 'changed', area: 'mode', text: T('vd_mode_changed', { old: ma, now: mb }) });
    // (none written is 10)
    if ((a.max || 10) !== (b.max || 10)) {
      out.push({ kind: 'changed', area: 'mode', text: T('vd_max_changed', { old: valText(a.max || 10), now: valText(b.max || 10) }) });
    }
    if (kind === 'automation') {
      const tA = toList(a.triggers != null ? a.triggers : a.trigger);
      const tB = toList(b.triggers != null ? b.triggers : b.trigger);
      diffTrigs(tA, tB, nm, out);
      const cA = toList(a.conditions != null ? a.conditions : a.condition);
      const cB = toList(b.conditions != null ? b.conditions : b.condition);
      diffConds(cA, cB, nm, out);
    }
    const aA = toList(kind === 'script' ? a.sequence : (a.actions != null ? a.actions : a.action));
    const aB = toList(kind === 'script' ? b.sequence : (b.actions != null ? b.actions : b.action));
    diffSteps(aA, aB, nm, out);
    if (canon(a.variables) !== canon(b.variables)) {
      out.push({ kind: 'changed', area: 'setting', text: T('vd_vars_changed') });
    }
    if (!out.length) out.push({ kind: 'changed', area: 'setting', text: T('vd_other_changed') });
    return out;
  }

  // (0.38.0) a scene: its name and icon, and what it sets, entity by entity
  if (kind === 'scene') {
    if ((a.name || '') !== (b.name || '')) out.push({ kind: 'changed', area: 'alias', text: T('vd_renamed', { old: a.name || T('vd_unnamed'), now: b.name || T('vd_unnamed') }) });
    if ((a.icon || '') !== (b.icon || '')) out.push({ kind: 'changed', area: 'setting', text: T('vd_reg_icon') });
    const ea = a.entities && typeof a.entities === 'object' ? a.entities : {}, eb = b.entities && typeof b.entities === 'object' ? b.entities : {};
    for (const id of [...new Set([...Object.keys(ea), ...Object.keys(eb)])].sort()) {
      if (!(id in ea)) out.push({ kind: 'added', area: 'action', text: T('vd_scene_added', { name: nm(id) }) });
      else if (!(id in eb)) out.push({ kind: 'removed', area: 'action', text: T('vd_scene_removed', { name: nm(id) }) });
      else if (canon(ea[id]) !== canon(eb[id])) out.push({ kind: 'changed', area: 'action', text: T('vd_scene_changed', { name: nm(id) }) });
    }
    if (!out.length) out.push({ kind: 'changed', area: 'setting', text: T('vd_other_changed') });
    return out;
  }

  // Helpers (input_*, counter, timer, schedule; one set up through a form: its form's answers)
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k !== 'id').sort();
  for (const k of keys) {
    if (canon(a[k]) === canon(b[k])) continue;
    if (k === 'options' && Array.isArray(a[k]) && Array.isArray(b[k])) {
      const added = b[k].filter((x) => !a[k].includes(x));
      const removed = a[k].filter((x) => !b[k].includes(x));
      if (added.length) out.push({ kind: 'added', area: 'setting', text: T('vd_opt_added', { list: added.join(', ') }) });
      if (removed.length) out.push({ kind: 'removed', area: 'setting', text: T('vd_opt_removed', { list: removed.join(', ') }) });
      if (!added.length && !removed.length) out.push({ kind: 'changed', area: 'setting', text: T('vd_opt_reordered') });
    } else if (k === 'duration') {
      out.push({ kind: 'changed', area: 'setting', text: T('vd_waits_instead', { newDur: fmtDiffDur(b[k]) || valText(b[k]), oldDur: fmtDiffDur(a[k]) || valText(a[k]) }) });
    } else {
      out.push({ kind: 'changed', area: 'setting', text: fieldText(k, a[k], b[k]) });
    }
  }
  if (!out.length) out.push({ kind: 'changed', area: 'setting', text: T('vd_other_changed') });
  return out;
}

// Compare two full function snapshots (fromSnap -> toSnap): returns structured plain-English diff
export function diffSnapshots(fromSnap, toSnap, opts = {}) {
  const nm = opts.name || ((k) => {
    const it = (toSnap && toSnap.items && toSnap.items[k]) || (fromSnap && fromSnap.items && fromSnap.items[k]);
    return (it && ((it.cfg && it.cfg.alias) || it.name)) || k;
  });
  const aM = new Set((fromSnap && fromSnap.members) || []);
  const bM = new Set((toSnap && toSnap.members) || []);
  const aI = (fromSnap && fromSnap.items) || {};
  const bI = (toSnap && toSnap.items) || {};
  const allKeys = [...new Set([...aM, ...bM, ...Object.keys(aI), ...Object.keys(bI)])].sort();
  const items = [];
  for (const k of allKeys) {
    const inA = aM.has(k) || k in aI, inB = bM.has(k) || k in bI;
    const itA = aI[k], itB = bI[k];
    const label = (itB && ((itB.cfg && itB.cfg.alias) || itB.name)) || (itA && ((itA.cfg && itA.cfg.alias) || itA.name)) || nm(k);
    if (!inA && inB) {
      items.push({ key: k, name: label, status: 'added', lines: [{ kind: 'added', area: 'member', text: T('vd_item_added') }] });
    } else if (inA && !inB) {
      items.push({ key: k, name: label, status: 'removed', lines: [{ kind: 'removed', area: 'member', text: T('vd_item_removed') }] });
    } else if (itA && itB) {
      const lines = itA.cfg && itB.cfg && canon(itA.cfg) !== canon(itB.cfg) ? diffConfigs(itA.cfg, itB.cfg, itB.dom || itA.dom || k.split('.')[0], { name: nm }) : [];
      // (0.37.0) an automation on in one and off in the other, where both say
      if (typeof itA.on === 'boolean' && typeof itB.on === 'boolean' && itA.on !== itB.on) lines.push({ kind: 'changed', area: 'on', text: itB.on ? T('vd_on') : T('vd_off') });
      // (0.38.0) a setting's value, and what Home Assistant's registry keeps of the piece, where both say
      if (itA.value != null && itB.value != null && String(itA.value) !== String(itB.value)) lines.push({ kind: 'changed', area: 'value', text: T('vd_value', { old: shorten(valText(itA.value), 40), now: shorten(valText(itB.value), 40) }) });
      if (itA.reg && itB.reg) regLines(itA.reg, itB.reg).forEach((l) => lines.push(l));
      if (lines.length) items.push({ key: k, name: label, status: 'changed', lines });
    }
  }
  // (0.38.0rc13) a layout as the integration compares it (switching.layout_key): where it's scrolled to, what was
  // dismissed, the pause and what is empty aside; laid out to the right unless it says otherwise
  const stripView = (L) => {
    const c = Object.assign({}, L && typeof L === 'object' ? L : {});
    ['view', 'area_id', 'dismissed', 'checks', 'paused', 'pausedIds', 'holds', 'holdTokens'].forEach((k) => delete c[k]);
    if (!c.dir) c.dir = 'right';
    Object.keys(c).forEach((k) => { if (c[k] == null || (typeof c[k] === 'object' && !Object.keys(c[k]).length)) delete c[k]; });
    return c;
  };
  const layoutChanged = canon(stripView(fromSnap && fromSnap.layout)) !== canon(stripView(toSnap && toSnap.layout));
  // (0.38.0) the function's saved checks, where both keep them (a version from before 0.38.0 doesn't)
  const chk = (s2) => (s2 && Array.isArray(s2.checks) ? s2.checks : null), cA = chk(fromSnap), cB = chk(toSnap);
  const checksChanged = !!(cA && cB) && canon(cA) !== canon(cB);
  return { items, layoutChanged, checksChanged };
}

// (0.38.0) what Home Assistant's registry keeps of a piece, one line a setting that differs
function regLines(a, b) {
  const out = [], line = (text) => out.push({ kind: 'changed', area: 'reg', text });
  const list = (x) => canon((x || []).slice().sort());
  if ((a.name || '') !== (b.name || '')) line(a.name && b.name ? T('vd_renamed', { old: a.name, now: b.name }) : b.name ? T('vd_reg_named', { now: b.name }) : T('vd_reg_unnamed', { old: a.name }));
  if ((a.icon || '') !== (b.icon || '')) line(T('vd_reg_icon'));
  if ((a.area_id || '') !== (b.area_id || '')) line(T('vd_reg_area'));
  if (canon(a.categories || {}) !== canon(b.categories || {})) line(T('vd_reg_cat'));
  if (list(a.labels) !== list(b.labels)) line(T('vd_reg_labels'));
  if (list(a.aliases) !== list(b.aliases)) line(T('vd_reg_aliases'));
  if (!!a.hidden_by !== !!b.hidden_by) line(b.hidden_by ? T('vd_reg_hidden') : T('vd_reg_shown'));
  if (!!a.disabled_by !== !!b.disabled_by) line(b.disabled_by ? T('vd_reg_disabled') : T('vd_reg_enabled'));
  return out;
}
