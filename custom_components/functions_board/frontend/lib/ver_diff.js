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

function trigKey(t) {
  if (!t || typeof t !== 'object') return '';
  if (t.id) return 'id:' + t.id;
  const kind = t.trigger || t.platform || '';
  const ent = toList(t.entity_id).join(',');
  return [kind, ent, t.event_type || '', trigFlat(t).topic || '', t.event || '', t.device_id || ''].join('|');
}

// what a condition checks, in words ("Auto-close is on")
export function condSummary(c, nm) {
  if (typeof c === 'string') return T('vd_c_template');
  if (!c || typeof c !== 'object') return T('vd_c_condition');
  const kind = c.condition || 'condition';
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
  if (kind === 'and') return P('vd_c_and', toList(c.conditions).length);
  if (kind === 'or') return P('vd_c_or', toList(c.conditions).length);
  if (kind === 'not') return P('vd_c_not', toList(c.conditions).length);
  if (kind === 'trigger') return T('vd_c_trigger', { id: valText(c.id) });
  return toList(c.entity_id).length ? T('vd_t_other_ents', { kind: humanize(kind), ents }) : humanize(kind);
}
// a time or sun condition's window: "after 22:00:00 and before 06:00:00, on mon, tue"
function timeWords(c, nm) {
  const w = [c.after != null ? T('vd_w_after', { t: atText(c.after, nm) }) : '', c.before != null ? T('vd_w_before', { t: atText(c.before, nm) }) : ''].filter(Boolean).join(T('vd_w_and'));
  const days = c.weekday != null ? T('vd_w_days', { days: valText(c.weekday) }) : '';
  return [w || T('vd_w_any'), days].filter(Boolean).join(', ');
}

function condKey(c) {
  if (typeof c === 'string') return 'tpl:' + c;
  if (!c || typeof c !== 'object') return '';
  return [c.condition || '', toList(c.entity_id).join(','), c.alias || ''].join('|');
}

// what an action does, in words ("light.turn_on on Garage light", "wait 10 min")
export function actSummary(a, nm) {
  if (!a || typeof a !== 'object') return T('vd_a_step');
  if (a.alias) return a.alias;
  const svc = a.action || a.service;
  if (typeof svc === 'string') {
    const tgt = a.target || {};
    const ents = toList(tgt.entity_id || a.entity_id || (a.data && a.data.entity_id)).map(nm).join(', ');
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
function actKey(a) {
  if (!a || typeof a !== 'object') return '';
  if (a.alias) return 'alias:' + a.alias;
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
  return '';
}

// Pair items from two lists by exact canon match first, then by structural key, then positional
function pairLists(listA, listB, keyFn) {
  const usedA = new Set(), usedB = new Set();
  const pairs = [], same = []; // [idxA, idxB]: changed in place; the same in both
  // 1. exact matches
  listA.forEach((a, i) => {
    const ca = canon(a);
    const j = listB.findIndex((b, idx) => !usedB.has(idx) && canon(b) === ca);
    if (j >= 0) { usedA.add(i); usedB.add(j); same.push([i, j]); }
  });
  // 2. same structural key (modified in place)
  listA.forEach((a, i) => {
    if (usedA.has(i)) return;
    const ka = keyFn(a);
    if (!ka) return;
    const j = listB.findIndex((b, idx) => !usedB.has(idx) && keyFn(b) === ka);
    if (j >= 0) { usedA.add(i); usedB.add(j); pairs.push([i, j]); }
  });
  // 3. positional fallback if same count left in same spot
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
// (a sentence that starts with what changed starts with a capital, unless that's an id)
const cap = (x) => (/^[a-z_]+\.[a-z0-9_]/.test(String(x)) ? String(x) : String(x).replace(/^./, (c) => c.toUpperCase()));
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
  const was = condSummary(a, nm), now = condSummary(b, nm);
  if (a.enabled !== b.enabled) out.push({ kind: 'changed', area: 'condition', text: b.enabled === false ? T('vd_cond_disabled', { what: now }) : T('vd_cond_enabled', { what: now }) });
  if (was !== now) out.push({ kind: 'changed', area: 'condition', text: T('vd_cond_now', { now, was }) });
  durLines(a, b, now, 'condition', out, {
    instead: (what, newDur, oldDur) => T('vd_cond_for_instead', { what, newDur, oldDur }),
    added: (what, dur) => T('vd_cond_for_added', { what, dur }),
    removed: (what, dur) => T('vd_cond_for_removed', { what, dur }),
  });
  if (a.value_template !== b.value_template) out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_cond', { what: now }) });
}

function diffActionPair(a, b, nm, out) {
  const n0 = out.length;
  const label = actSummary(b, nm);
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
  const dataKeys = new Set([...Object.keys(da), ...Object.keys(db)]);
  for (const k of dataKeys) {
    if (canon(da[k]) === canon(db[k])) continue;
    out.push({ kind: 'changed', area: 'action', text: T('vd_act_param', { what: cap(label), key: k, old: shorten(valText(da[k]), 35), now: shorten(valText(db[k]), 35) }) });
  }
  if (canon(a.target) !== canon(b.target)) out.push({ kind: 'changed', area: 'action', text: T('vd_act_target', { what: cap(label) }) });
  if (a.value_template !== b.value_template && (a.value_template || b.value_template)) out.push({ kind: 'changed', area: 'template', text: T('vd_tpl_act', { what: label }) });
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
        if (canon(ia[k]) !== canon(ib[k])) out.push({ kind: 'changed', area: 'setting', text: T('vd_field_changed', { field: humanize(k), old: shorten(valText(ia[k]), 40), now: shorten(valText(ib[k]), 40) }) });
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
      const tp = pairLists(tA, tB, trigKey);
      tp.pairs.forEach(([i, j]) => {
        const n0 = out.length;
        diffTriggerPair(tA[i], tB[j], nm, out);
        if (out.length === n0) out.push({ kind: 'changed', area: 'trigger', text: T('vd_trig_updated', { what: trigSummary(tB[j], nm) }) });
      });
      tp.added.forEach(({ item }) => out.push({ kind: 'added', area: 'trigger', text: T('vd_trig_added', { what: trigSummary(item, nm) }) }));
      tp.removed.forEach(({ item }) => out.push({ kind: 'removed', area: 'trigger', text: T('vd_trig_removed', { what: trigSummary(item, nm) }) }));

      const cA = toList(a.conditions != null ? a.conditions : a.condition);
      const cB = toList(b.conditions != null ? b.conditions : b.condition);
      const cp = pairLists(cA, cB, condKey);
      cp.pairs.forEach(([i, j]) => {
        const n0 = out.length;
        diffCondPair(cA[i], cB[j], nm, out);
        if (out.length === n0) out.push({ kind: 'changed', area: 'condition', text: T('vd_cond_updated', { what: condSummary(cB[j], nm) }) });
      });
      cp.added.forEach(({ item }) => out.push({ kind: 'added', area: 'condition', text: T('vd_cond_added', { what: condSummary(item, nm) }) }));
      cp.removed.forEach(({ item }) => out.push({ kind: 'removed', area: 'condition', text: T('vd_cond_removed', { what: condSummary(item, nm) }) }));
    }
    const aA = toList(kind === 'script' ? a.sequence : (a.actions != null ? a.actions : a.action));
    const aB = toList(kind === 'script' ? b.sequence : (b.actions != null ? b.actions : b.action));
    const ap = pairLists(aA, aB, actKey);
    ap.pairs.forEach(([i, j]) => diffActionPair(aA[i], aB[j], nm, out));
    ap.added.forEach(({ item }) => out.push({ kind: 'added', area: 'action', text: T('vd_act_added', { what: actSummary(item, nm) }) }));
    ap.removed.forEach(({ item }) => out.push({ kind: 'removed', area: 'action', text: T('vd_act_removed', { what: actSummary(item, nm) }) }));
    // (rc21) the same steps in another order is a change of its own (on then off, made off then on, leaves the light
    // on): matched wherever they were, a reorder was said only as "other settings changed", and not at all beside a
    // rename
    if (ap.moved) out.push({ kind: 'changed', area: 'action', text: T('vd_act_order') });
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
      out.push({ kind: 'changed', area: 'setting', text: T('vd_field_changed', { field: humanize(k), old: shorten(valText(a[k]), 40), now: shorten(valText(b[k]), 40) }) });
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
