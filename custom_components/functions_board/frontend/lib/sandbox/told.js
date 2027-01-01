// The sandbox: what came back of the bench, in words (0.39.0b16). Methods of class Sandbox (engine.js), which this is mixed into.
// The bench tells what Home Assistant did, by its own traces: a kind, whose it is, and where in the config (action/2/choose/0/conditions/1).
// Here each line gets its words, from the config at that place. Nothing is decided here: a line's text can be wrong without anything that
// goes by the line being wrong with it.
import { EXACT_RE, shorten, toList, trigList } from '../constants.js';
import { T } from '../i18n.js';
import { timeText } from '../times.js';
import { SBX_PLATS, sbxZwId } from './devices.js';
import { WD, fmtDur, tzParts } from './values.js';

const BRANCH = { conditions: (x) => (x.conditions != null ? x.conditions : x.condition), sequence: (x) => (x.sequence !== undefined ? x.sequence : x), then: (x) => x.then, else: (x) => x.else, default: (x) => x.default, choose: (x) => x.choose, parallel: (x) => x.parallel };
// what stands at a place of Home Assistant's trace in a config, or null: a step, a condition, an option of a choose
export function stepAt(cfg, path) {
  const p = String(path || '').split('/'), root = { condition: cfg.conditions != null ? cfg.conditions : cfg.condition, action: cfg.actions != null ? cfg.actions : cfg.action, sequence: cfg.sequence, trigger: trigList(toList(cfg.triggers != null ? cfg.triggers : cfg.trigger)) };
  if (!(p[0] in root)) return null;
  let at = toList(root[p[0]])[+p[1]];
  for (let i = 2; at != null && i < p.length; i++) {
    const k = p[i], n = p[i + 1];
    if (k === 'if' && n === 'condition') { at = toList(at.if)[+p[i + 2]]; i += 2; continue; }
    if (k === 'repeat') { const r = at.repeat || {}; at = toList(r[n])[+p[i + 2]]; i += 2; continue; }
    if (k === 'entity_id' || !BRANCH[k] || typeof at !== 'object') break;
    const of = k === 'conditions' && (at.and || at.or || at.not) ? at.and || at.or || at.not : BRANCH[k](at);
    if (n === undefined || !/^\d+$/.test(n)) { at = of; continue; }
    at = toList(of)[+n];
    i++;
  }
  return at == null ? null : at;
}

// what there is to show of a log. The sun moves every few minutes, 340 times a day: that it did is shown where something came of it
export function newsOf(log) {
  const led = new Set(log.map((e) => e.cause));
  return log.filter((e) => !(e.kind === 'state' && e.key === 'sun.sun' && e.from === e.to && e.by !== 'you' && !led.has(e.id)));
}
export const engineTold = {
  // a line as the page keeps it: what it came with, and its words, worked out when they are read (a search never does)
  _line(e) {
    const o = this, out = Object.assign({}, e), it = this.items.get(e.key), words = (f) => ({ get: f, set(v) { Object.defineProperty(out, 'text', { value: v, writable: true, enumerable: true, configurable: true }); }, enumerable: true, configurable: true });
    delete out.info; delete out.was; delete out.saw;
    out.by = e.by || null;
    if (e.kind === 'trigger') {
      const t = e.idx != null && it && it.kind === 'automation' ? this._trigs(it)[+e.idx] : null, tv = Object.assign({}, e.info, { entity_id: e.ent, to_state: e.to != null ? { state: e.to } : null });
      out.ent = e.ent || null; out.to = e.to == null ? null : e.to;
      out.src = this._srcOf(t, e, tv);
      return Object.defineProperty(out, 'text', words(() => (e.by === 'you' ? (t ? T('sbx_run_as', { n: +e.idx + 1, p: o._plat(t) }) : T('sbx_run_by_you')) : o._trigText(t || {}, tv))));
    }
    if (e.kind === 'cond') {
      const c = it && stepAt(it.cfg, e.path);
      Object.defineProperty(out, 'why', { get: () => o._condWhy(c, e), enumerable: true, configurable: true });
      return Object.defineProperty(out, 'text', words(() => (c != null && o.o.condText ? o.o.condText(c) : '')));
    }
    if (e.kind === 'call') { if (e.fires != null) out.svc = T('sbx_fires', { type: e.fires }); else if (e.dev) out.svc = T('sbx_device_act', { type: e.dev.type }); return out; }
    if (e.kind === 'run') { if (e.of) out.why = e.of === 'cond' ? T('sbx_cond_stopped') : T('sbx_timed_out'); return out; }
    if (e.kind === 'state') { const by = this.o.derived && this.o.derived[e.key] && e.cause ? this.log.find((x) => x.id === e.cause) : null; out.follows = by && by.kind === 'state' ? by.key : null; return out; }
    if (e.kind === 'event' || e.kind === 'mqtt') return out;
    const say = { wait: () => o._waitText(e, it), note: () => o._noteText(e), did: () => o._didText(e), ask: () => o._askText({ kind: e.of, what: e.what }), pause: () => o._pauseText(e, it) }[e.kind];
    return say ? Object.defineProperty(out, 'text', words(say)) : out;
  },
  // a state trigger with From and no To fires on a change into a state it lists under From: from [off, on] starts on off → on and on → off
  // alike. Said once it happens, as a fact; it may be meant (0.11.1)
  _fromInto(e) {
    const it = e.by !== 'you' && e.platform === 'state' && e.to != null && e.frm != null ? this.items.get(e.key) : null, t = it && it.kind === 'automation' ? this._trigs(it)[+e.idx] : null, from = t && t.from != null ? toList(t.from).map(String) : [];
    return from.includes(e.to) && t.to == null && t.not_to == null && t.attribute == null ? { id: e.id + 0.5, t: e.t, kind: 'note', key: e.key, cause: e.id, code: 'from_into', ent: e.ent, to: e.to, from, warn: true, pk: 't_both|' + e.key } : null;
  },
  // what set it off, as a box of the board
  _srcOf(t, e, tv) {
    const ev = tv.event && tv.event.event_type, at = t && this._plat(t) === 'time' ? toList(t.at).map((a) => (typeof a === 'object' && a ? a.entity_id : a)).find((x) => typeof x === 'string' && EXACT_RE.test(x)) : null;
    if (e.by !== 'you' && !e.ent && !ev && !tv.topic) return tv.entity_id || at || null;
    return e.ent || (ev ? 'event:' + ev : tv.topic ? 'mqtt:' + tv.topic : null) || (t && toList(t.entity_id).find((x) => typeof x === 'string' && EXACT_RE.test(x))) || at || null;
  },
  _trigText(t, tv) {
    const p = tv.platform || this._plat(t), nm = (id) => this._name(String(id));
    if (p === 'state' || p === 'numeric_state' || (tv.entity_id && tv.to_state && !['zone', 'template', 'calendar', 'button.held'].includes(p))) return T('sbx_trig_state', { name: nm(tv.entity_id), state: tv.to_state ? tv.to_state.state : '' });
    if (p === 'event') return t._dev ? T('sbx_pressed', { what: this._pressText(t._dev) }) : T('sbx_trig_event', { type: (tv.event || {}).event_type || '' });
    if (p === 'time' || p === 'time_pattern') return T('sbx_trig_time');
    if (p === 'template') return T('sbx_trig_template');
    if (p === 'zone') { const name = nm(tv.entity_id), zone = nm(t.zone); return tv.event === 'leave' ? T('sbx_trig_zone_leave', { name, zone }) : T('sbx_trig_zone_enter', { name, zone }); }
    if (p === 'sun') return tv.event === 'sunset' ? T('sbx_sunset') : T('sbx_sunrise');
    if (p === 'homeassistant') return tv.event === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts');
    if (p === 'webhook') return T('sbx_webhook_called', { id: tv.webhook_id });
    if (p === 'tag') return T('sbx_tag_scanned', { tag: ((tv.event || {}).data || {}).tag_id });
    if (p === 'calendar') { const name = nm(toList(t.entity_id)[0]), summary = (tv.calendar_event || {}).summary || ''; return tv.event === 'end' ? T('sbx_cal_ends', { name, summary }) : T('sbx_cal_starts', { name, summary }); }
    if (p === 'conversation') return T('sbx_said', { s: tv.sentence });
    if (p === 'zwave_js.value_updated' && tv.current_value !== undefined) { const z = this.zw.get(tv.device_id); return T('sbx_zw_trig', { what: this._zwName(tv.device_id, (z && z.byId.get(sbxZwId(tv.node_id, tv.command_class, tv.endpoint, tv.property, tv.property_key))) || { property: tv.property }), value: String(tv.current_value) }); }
    if (p === 'button.held' && tv.repeat_count) return T('sbx_trig_held_again', { name: nm(tv.entity_id), n: tv.repeat_count });
    if (p === 'mqtt') return t._mq ? T('sbx_pressed', { what: this._pressText(t._dev) }) : 'mqtt';
    if (p === 'device' || !SBX_PLATS.has(p)) return T('sbx_pressed', { what: this._pressText(t._dev || t) });
    return String(p || '');
  },
  // what a condition went by, where it was false: Home Assistant's trace has the value it looked at (saw), and what each entity it read was (sts)
  _condWhy(c, e) {
    if (e.wrong) return e.wrong.trim().split('\n').pop().trim();  // (Home Assistant's own words, of the part that couldn't be told)
    if (e.ok || c == null) return typeof c === 'string' || (c && c.condition === 'template') ? T('sbx_tpl_gave', { v: String(!!e.ok) }) : '';
    const type = typeof c === 'string' ? 'template' : c.condition || (c.and ? 'and' : c.or ? 'or' : c.not ? 'not' : ''), w = e.was || {}, sts = e.sts || {};
    if (type === 'template') return T('sbx_tpl_gave', { v: 'false' });
    if (type === 'or') return T('sbx_none_true');
    if (type === 'not') return T('sbx_not_true');
    if (type === 'time') { const p = tzParts(e.t, this.tz); return T('sbx_it_is', { t: `${WD[p.wd]} ${timeText(e.t, { tz: this.tz, secs: false })}` }); }
    if (type === 'sun') { const hm = (x) => timeText(typeof x === 'number' ? x : Date.parse(x), { tz: this.tz, secs: false }); return T('sbx_sun_why', { now: hm(e.t), what: [w.wanted_time_after ? T('sbx_sun_after', { t: hm(w.wanted_time_after) }) : '', w.wanted_time_before ? T('sbx_sun_before', { t: hm(w.wanted_time_before) }) : ''].filter(Boolean).join(', ') }); }
    if (type === 'trigger') { const by = this.log.find((x) => x.id === e.cause), t = by && by.idx != null && this.items.has(e.key) ? this._trigs(this.items.get(e.key))[+by.idx] : null; return T('sbx_trig_was', { id: t ? (t.id != null ? String(t.id) : String(by.idx)) : '—' }); }
    const ids = toList(c.entity_id).filter((id) => typeof id === 'string'), of = ids.length ? ids : Object.keys(sts);
    return of.map((id, i) => `${this._name(id)}: ${c.attribute != null && e.saw && e.saw[i] !== undefined ? e.saw[i] : sts[id]}`).join(', ');
  },
  _waitText(e, it) {
    if (e.what === 'delay') return T('sbx_delay', { d: fmtDur(e.ms) });
    const a = (it && stepAt(it.cfg, e.path)) || {}, d = e.ms == null ? '' : ' ' + T('sbx_up_to', { d: fmtDur(e.ms) });
    return a.wait_template !== undefined ? T('sbx_wait_tpl', { t: shorten(String(a.wait_template), 50), d }) : T('sbx_wait_trig', { d });
  },
  _pauseText(e, it) {
    const a = it && stepAt(it.cfg, e.path);
    if (a == null) return '';
    const cond = typeof a === 'string' || typeof a.condition === 'string' || a.and || a.or || a.not;
    return cond ? T('sbx_pause_cond', { what: this.o.condText ? this.o.condText(a) : '' }) : T('sbx_pause_act', { what: this.o.actText ? this.o.actText(a) : '' });
  },
  _noteText(e) {
    const name = e.key ? this._name(e.key) : '';
    switch (e.code) {
      case 'handed': return T('sbx_handed', { name, what: e.what });
      case 'counting': return T('sbx_counting', { name });
      case 'underway': return T('sbx_underway', { name, t: timeText(e.began, { tz: this.tz, secs: true }) });
      case 'midrun': return T('sbx_midrun', { name });
      case 'edited': return T('sbx_edited', { name });
      case 'untold': return T('sbx_untold', { name });
      case 'order': return T('sbx_order', { name, ent: this._name(e.what) });
      case 'already': return T('sbx_already', { name, state: e.state });
      case 'from_into': return T('sbx_from_into', { name, ent: this._name(e.ent), to: e.to, from: toList(e.from).join(', ') });
      case 'vague': return T('sbx_vague', { name, what: this._vagueWords(e.vague) });
      case 'missing': return e.why ? T('sbx_not_taken', { name, e: e.why }) : T('sbx_run_missing', { name });
      case 'pass_gone': return T('sbx_pass_gone', { name });
      case 'pass_unav': return T('sbx_pass_unav', { name });
      case 'err_continue': return T('sbx_err_continue', { e: e.e });
      case 'refused': return T('sbx_error', { e: e.e });
      case 'single': return T('sbx_single', { name });
      case 'restart': return T('sbx_restart');
      case 'queued': return T('sbx_queued');
      case 'max': { const c = (this.items.get(e.key) || {}).cfg || {}; return T('sbx_max', { mode: c.mode || 'single', max: c.max || 10 }); }
      case 'recursion': return T('sbx_recursion', { name });
      case 'stop': return T('sbx_stop', { t: e.said || '' });
      case 'halted': return T('sbx_loop', { n: e.n });
      case 'dev_failed': return T('sbx_dev_failed', { name });
      case 'zw_left': return T('sbx_zw_left', { name });
      case 'press_as_is': return T('sbx_mqtt_press_as_is', { topic: e.topic, payload: e.payload });
      default: return String(e.code || '');
    }
  },
  _didText(e) {
    switch (e.did) {
      case 'ha': return e.event === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts');
      case 'webhook': return T('sbx_webhook_called', { id: e.hook });
      case 'tag': return T('sbx_tag_scanned', { tag: e.tag });
      case 'calendar': return e.event === 'end' ? T('sbx_cal_ends', { name: this._name(e.key), summary: e.summary }) : T('sbx_cal_starts', { name: this._name(e.key), summary: e.summary });
      case 'say': return T('sbx_said', { s: e.said });
      case 'press': return T('sbx_pressed', { what: this._pressText(Object.assign({ trigger: 'device' }, e.pick)) });
      case 'zw_did': case 'zw_sent': { const z = this.zw.get(e.dev), v = z && z.byId.get(e.value), what = v ? this._zwName(e.dev, v) : e.value; return e.did === 'zw_did' ? T('sbx_zw_did', { what, value: e.label }) : T('sbx_zw_sent', { what, value: e.label }); }
      default: return '';
    }
  },
  _askText(q) { return T('sbx_ask_cond', { c: this.o.condText ? this.o.condText(q.what) : String((q.what || {}).condition || '') }); },
  // what is to come, in words
  _dueText(d) {
    const name = d.key ? this._name(d.key) : '', ms = d.ms == null ? '' : fmtDur(d.ms);
    // (a trigger of it that may have been waiting as the scenario began: whether it was isn't known)
    if (d.may) return T('sbx_may_label', { name });
    switch (d.what) {
      case 'time': return T('sbx_time_label', { name });
      case 'time_pattern': return T('sbx_pattern_label', { name });
      case 'sun': return d.key === 'sun.sun' ? (d.event === 'sunset' ? T('sbx_sunset') : T('sbx_sunrise')) : T('sbx_sun_label', { name, ev: d.event === 'sunset' ? T('sbx_sunset') : T('sbx_sunrise') });
      case 'for': return T('sbx_for_label', { name, d: ms });
      case 'delay': return T('sbx_delay_label', { name, d: ms });
      case 'wait': return T('sbx_wait_label', { name });
      case 'timer': return T('sbx_timer_label', { name });
      case 'turns': return T('sbx_turns_label', { name });
      case 'answer': return T('sbx_dev_answers', { name });
      default: return name;
    }
  },
  // said once, before anything is done: what of these configs can only be set off by hand, and what follows what it reads
  _opening() {
    const say = [], put = (text, more) => say.push(Object.assign({ kind: 'note', key: null, cause: null, t: this.t0, text }, more));
    const by = Object.entries(this.why || {}).flatMap(([id, l]) => l.map((p) => `${this._name(id)}: ${p}`));
    if (by.length) put(T('sbx_not_followed', { list: [...new Set(by)].join(', ') }));
    Object.entries(this.broken || {}).forEach(([id, e]) => { if (this.items.has(id)) put(T('sbx_not_taken', { name: this._name(id), e: e || '' }), { key: id, warn: true }); });
    const none = Object.keys(this.without);
    if (none.length) put(T('sbx_without', { list: none.join(', ') }), { warn: true });
    toList(this.o.notes).forEach((text) => put(String(text)));
    const der = Object.entries(this.o.derived || {}).filter(([, d]) => d && d.rule), of = (k) => der.filter(([, d]) => (['mqtt', 'follows'].includes(d.rule.kind) ? d.rule.kind : 'made') === k).map(([id]) => this._name(id)).join(', ');
    if (of('mqtt')) put(T('sbx_mqtt_list', { list: of('mqtt') }));
    if (of('made')) put(T('sbx_follows_list', { list: of('made') }));
    if (of('follows')) put(T('sbx_past_list', { list: of('follows') }));
    // (before the first line of the bench's, which is 1)
    say.forEach((e, i) => { e.id = (i + 1) / 1000; });
    this.log.unshift(...say);
    if (this.o.onLog) say.forEach((e) => this.o.onLog(e));
  },
};
