// The sandbox's engine: runs (started, their mode, nested, parked, cancelled), templates rendered, questions, conditions.
// Methods of class Sandbox (engine.js), which this is mixed into: "this" is the engine.
import { EXACT_RE, TPL_RE, canon, shorten, toList } from '../constants.js';
import { T } from '../i18n.js';
import { timeText } from '../times.js';
import { SBX_PLATS, sbxDevCond, sbxZwId } from './devices.js';
import { NEST_TURNS, SBX_CANCEL, SBX_COND_FAIL, WD, asBool, durMs, parseHMS, sbxReads, tzParts } from './values.js';

export const engineRuns = {
  // ---- runs
  _name(id) { return this.o.name ? this.o.name(id) : id; },
  _vars(run) { return run ? Object.assign({}, run.vars) : {}; },
  _active(id) { return (this.runs.get(id) || []).filter((r) => !r.done); },
  running(id) { return this._active(id).length > 0; },
  async _fire(it, i, tv, cause, partly, src) {
    const t = this._trigs(it)[i] || {};
    const trigger = Object.assign({ id: t.id != null ? String(t.id) : String(i), idx: String(i) }, tv);
    const lid = this._log({ kind: 'trigger', key: it.id, text: this._trigText(t, trigger), ent: trigger.entity_id || null, src: src || null, to: trigger.to_state ? trigger.to_state.state : null, cause, partly, vars: this._snap({ trigger }) });
    this.fired.add(it.id + '#' + i);
    // a state trigger with From and no To fires on a change into a state it lists under From: from [off, on] starts
    // on off → on and on → off alike. Said once it happens, as a fact; it may be meant (0.11.1)
    const from = t.from == null ? [] : toList(t.from).map(String), to = trigger.to_state ? String(trigger.to_state.state) : null;
    if (this._plat(t) === 'state' && from.length && t.to == null && t.not_to == null && t.attribute == null && trigger.from_state && to != null && from.includes(to)) {
      this._log({ kind: 'note', key: it.id, cause: lid, warn: true, pk: 't_both|' + it.id, text: T('sbx_from_into', { name: this._name(it.id), ent: this._name(trigger.entity_id), to, from: from.join(', ') }) });
    }
    // handing out the change waits until this trigger stops: its conditions failed, or its run got as far as it goes
    // at once, or either waits for the person
    const stop = {};
    stop.p = new Promise((res) => { stop.res = res; });
    this._start(it, { trigger }, lid, { conds: true, stop });
    await stop.p;
  },
  _trigText(t, tv) {
    const p = this._plat(t);
    if (p === 'state' || p === 'numeric_state') return T('sbx_trig_state', { name: this._name(tv.entity_id), state: tv.to_state ? tv.to_state.state : '' });
    if (p === 'event' && t._zw) return T('sbx_pressed', { what: this._pressText(t._dev) });
    if (p === 'event') return T('sbx_trig_event', { type: tv.event.event_type });
    if (p === 'time' || p === 'time_pattern') return T('sbx_trig_time');
    if (p === 'template') return T('sbx_trig_template');
    if (p === 'zone') { const name = this._name(tv.entity_id), zone = this._name(String(t.zone)); return tv.event === 'leave' ? T('sbx_trig_zone_leave', { name, zone }) : T('sbx_trig_zone_enter', { name, zone }); }
    if (p === 'sun') return tv.event === 'sunset' ? T('sbx_sunset') : T('sbx_sunrise');
    if (p === 'homeassistant') return tv.event === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts');
    if (p === 'webhook') return T('sbx_webhook_called', { id: tv.webhook_id });
    if (p === 'tag') return T('sbx_tag_scanned', { tag: tv.tag_id });
    if (p === 'calendar') { const name = this._name(String(t.entity_id)), summary = (tv.calendar_event || {}).summary || ''; return tv.event === 'end' ? T('sbx_cal_ends', { name, summary }) : T('sbx_cal_starts', { name, summary }); }
    if (p === 'conversation') return T('sbx_said', { s: tv.sentence });
    if (p === 'zwave_js.value_updated' && tv.current_value !== undefined) return T('sbx_zw_trig', { what: this._zwName(tv.device_id, this.zw.get(tv.device_id).byId.get(sbxZwId(tv.node_id, tv.command_class, tv.endpoint, tv.property, tv.property_key)) || { property: tv.property }), value: String(tv.current_value) });
    if (p === 'button.held' && tv.repeat_count) return T('sbx_trig_held_again', { name: this._name(tv.entity_id), n: tv.repeat_count });
    if (p === 'device' || !SBX_PLATS.has(p)) return T('sbx_pressed', { what: this._pressText(t) });
    // an MQTT device trigger (0.13.0): the device's button, whichever way its message came
    if (p === 'mqtt' && t._mq) return T('sbx_pressed', { what: this._pressText(t._dev) });
    return String(p || '');
  },
  // taken: when it was taken on, for one that waited its turn
  _start(it, vars, cause, opt, taken) {
    opt = opt || {};
    // an automation: its variables and conditions first (_triggered); the promise of the run, or null
    if (it.kind === 'automation' && !opt.checked) return this._task(() => this._triggered(it, vars, cause, opt));
    const cfg = it.cfg, mode = cfg.mode || 'single', max = cfg.max || 10, act = this._active(it.id);
    const restarting = mode === 'restart' && act.length > 0;
    if (act.length) {
      if (mode === 'single') { this._log({ kind: 'note', key: it.id, cause, text: T('sbx_single', { name: this._name(it.id) }) }); return null; }
      if (mode === 'restart') act.forEach((r) => { this._cancel(r); this._log({ kind: 'note', key: it.id, cause, text: T('sbx_restart') }); });
      // max counts every run, the queued ones too (Home Assistant's queued mode: one running and max − 1 waiting)
      else if (act.length + (mode === 'queued' ? (this.queue.get(it.id) || []).length : 0) >= max) { this._log({ kind: 'note', key: it.id, cause, warn: true, text: T('sbx_max', { mode, max }) }); return null; }
      else if (mode === 'queued') {
        const q = this.queue.get(it.id) || [];
        q.push([vars, cause, opt, this.now]); this.queue.set(it.id, q);
        this._log({ kind: 'note', key: it.id, cause, text: T('sbx_queued') });
        return null;
      }
    }
    // t0: when it was taken on (an automation's last_triggered, to compare with a replay from history). (0.39.0b12) One that waited its
    // turn from when it joined the queue, as Home Assistant has it: counted from its turn on, a run too many moved with how long the
    // scenario went on for
    const run = { item: it, vars: Object.assign({ this: this.obj(it.id) }, vars), cause, timers: new Set(), done: false, cancelled: false, t0: taken == null ? this.now : taken };
    this._moving(run);
    const list = this.runs.get(it.id) || [];
    list.push(run); this.runs.set(it.id, list);
    const go = () => { run.promise = this._task(() => this._run(run, opt || {})); };
    // restarted: it waits for the old run to stop, so it starts after the work in hand (_later), and a restart
    // meanwhile (another trigger of the same change) cancels it before it does anything
    if (restarting && (this.dispatching || this.round)) { this._parked(run); this._later(() => { this._moving(run); go(); }); } else go();
    return run;
  },
  // an automation triggered (0.11.2, Home Assistant's order, found by the differential test): its variables and
  // conditions are looked at first, and only then does its mode look at the runs already going, so a trigger whose
  // conditions fail restarts nothing and a queued run keeps what its conditions said when it was triggered. When a
  // trigger is looked at is the event bus's business (_dispatch).
  async _triggered(it, vars, cause, opt) {
    const stopped = () => { if (opt.stop) opt.stop.res(); };
    if (this.halted) { stopped(); return null; }
    // parkRes: a condition waiting for the person (stepping) counts as stopped
    const cfg = it.cfg, run = { item: it, vars: Object.assign({ this: this.obj(it.id) }, vars), cause, timers: new Set(), done: false, cancelled: false, parkRes: opt.stop ? opt.stop.res : null };
    try {
      if (cfg.variables) await this._variables(cfg.variables, run, true);
      if (opt.conds !== false) {
        for (const c of toList(cfg.conditions != null ? cfg.conditions : cfg.condition)) {
          const r = await this._condStep(c, run);
          if (!r.ok) { this._log({ kind: 'run', key: it.id, outcome: 'stopped', why: T('sbx_cond_stopped'), cause, vars: this._snap(run.vars) }); stopped(); return null; }
        }
      }
    } catch (e) {
      stopped();
      if (e === SBX_CANCEL) return null;
      this._log({ kind: 'run', key: it.id, outcome: 'error', why: (e && e.message) || String(e), cause, vars: this._snap(run.vars) });
      return null;
    }
    if (this.halted) { stopped(); return null; }
    const r = this._start(it, run.vars, cause, Object.assign({}, opt, { checked: true, stop: null }));
    if (r) r.parkP.then(stopped); else stopped();
    return r;
  },
  // Home Assistant's event bus (0.11.2, found by the differential test): a state change or an event made while
  // another is being handed out waits in a queue until that one is done, and is then handed out in turn. Handing one
  // out means every trigger it fires, in order, each automation's run going as far as it goes at once (to its first
  // wait, an MQTT publish, or its end; a restarted run not at all: _later) before the next trigger is looked at. So a run started by a change that changes something
  // its own automation triggers on has ended by the time that trigger is looked at (and runs again), while a run
  // going on after a delay changes it outside any handing out, so the trigger is looked at at once, with the run
  // still going (and single mode drops it). A wait that a change satisfies goes on once the handing out is done.
  async _dispatch(fn) {
    if (this.dispatching) { this.evq.push(fn); return; }
    this.dispatching = true;
    try {
      await fn();
      while (this.evq.length) await this.evq.shift()();
    } finally {
      this.dispatching = false;
    }
  },
  // a run on the move (started, or going on after a wait), and stopped at a wait or its end: handing out a change
  // waits for the runs it starts to stop (_fire)
  _moving(run) { if (run && (run.parked || !run.parkP)) { run.parked = false; run.parkP = new Promise((res) => { run.parkRes = res; }); } },
  _parked(run) { if (run && run.parkRes && !run.parked) { run.parked = true; run.parks = (run.parks || 0) + 1; run.parkRes(); } },
  // A nested sequence (a choose's or an if's branch, a sequence step, a repeat's pass) is a script of its own in Home
  // Assistant, run as a task the step awaits (#128). Started eagerly, one that ends without awaiting costs nothing;
  // one that awaited (a delay, a wait) hands its end back through three turns of the loop (its task, the shield
  // around it, the task that runs it) before the step after it runs. So of two runs woken at the same moment, the
  // one woken inside a branch goes on after the one woken at the top.
  async _nest(list, run) {
    const p = run.parks || 0;
    try { await this._seq(list, run); } finally {
      if ((run.parks || 0) !== p && !run.cancelled) for (let i = 0; i < NEST_TURNS; i++) await this._yield(run);
    }
  },
  _cancel(run) {
    if (run.done) return;
    run.cancelled = true;
    if (run.kids) [...run.kids].forEach((k) => this._cancel(k));
    [...run.timers].forEach((t) => { this._drop(t); if (t.rej) t.rej(SBX_CANCEL); });
    [...this.waiters].forEach((w) => { if (w.run === run) { this.waiters.delete(w); w.rej(SBX_CANCEL); } });
    [...this.paused].forEach(([lid, p]) => { if (p.run === run) this.resume(lid); });
  },
  async _run(run, opt) {
    const it = run.item, cfg = it.cfg;
    let outcome = 'finished', why = '';
    try {
      // the run's context (0.11.3) is there for its actions, as in Home Assistant: not yet for an automation's
      // variables and conditions, nor a script's own variables (Home Assistant renders those first)
      if (it.kind === 'automation') {
        // its variables and conditions were looked at when it was triggered (_triggered)
        run.vars.context = this._ctx();
        await this._seq(toList(cfg.actions != null ? cfg.actions : cfg.action), run);
      } else {
        if (cfg.variables) await this._variables(cfg.variables, run, true);
        run.vars.context = this._ctx();
        await this._seq(toList(cfg.sequence), run);
      }
    } catch (e) {
      if (e === SBX_CANCEL) { outcome = 'cancelled'; }
      else if (e === SBX_COND_FAIL) { outcome = 'stopped'; why = T('sbx_cond_stopped'); }
      else if (e && e.stop) { outcome = e.error ? 'error' : 'stopped'; why = e.text || ''; }
      else { outcome = 'error'; why = (e && e.message) || String(e); }
    } finally {
      run.done = true;
      this._parked(run);
      const list = (this.runs.get(it.id) || []).filter((r) => r !== run);
      this.runs.set(it.id, list);
      if (outcome !== 'cancelled' || !this.halted) this._log({ kind: 'run', key: it.id, outcome, why, cause: run.cause, vars: this._snap(run.vars), started: run.t0, acted: !!run.acted });
      const q = this.queue.get(it.id);
      // the next queued run waits on the lock this one lets go of: it starts a turn later, after the work in hand (#128)
      if (q && q.length && !this.halted) { const [v, c, o, t] = q.shift(); this._later(() => { if (!this.halted) this._start(it, v, c, o, t); }); }
      if (run.onDone) run.onDone(outcome);
    }
  },
  // ---- templates and conditions
  async _tpl(s, run) {
    const r = await this.o.tpl(String(s), this._vars(run), this);
    return r;
  },
  async _render(v, run) {
    if (typeof v === 'string') {
      if (!TPL_RE.test(v)) return v;
      const r = await this._tpl(v, run);
      if (r.ok) return r.value;
      const a = await this._ask({ text: T('sbx_ask_value', { t: shorten(v, 80) }), value: true, run });
      return a;
    }
    if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await this._render(x, run)); return out; }
    if (v && typeof v === 'object') { const out = {}; for (const [k, x] of Object.entries(v)) out[k] = await this._render(x, run); return out; }
    return v;
  },
  // (0.39.0b12) variables as Home Assistant works them out (its ScriptVariables): one after the other, each seeing those before it.
  // An automation's or a script's own (keep) are defaults: what it was called or triggered with stays. A variables step sets them
  async _variables(vars, run, keep) {
    for (const [k, v] of Object.entries(vars || {})) if (!keep || !Object.prototype.hasOwnProperty.call(run.vars, k)) run.vars[k] = await this._render(v, run);
  },
  async _ask(q) {
    const lid = this._log({ kind: 'ask', key: q.run ? q.run.item.id : null, text: q.text, cause: q.run ? q.run.cause : null });
    this.busy--;
    let a;
    try { a = await this.o.ask(Object.assign({ lid }, q)); } finally { this.busy++; }
    const e = this.log.find((x) => x.id === lid);
    if (e) { e.answer = a; if (this.o.onLog) this.o.onLog(e, true); }
    return a;
  },
  // one condition as a step of its own (logged), true or false
  async _condStep(c, run) {
    const text = this.o.condText ? this.o.condText(c) : '';
    await this._gate(run, T('sbx_pause_cond', { what: text }));
    const r = await this._cond(c, run);
    if (c && typeof c === 'object') { const x = this.cres.get(c) || { t: false, f: false }; if (r.ok) x.t = true; else x.f = true; this.cres.set(c, x); }
    this._log({ kind: 'cond', key: run.item.id, ok: r.ok, text, why: r.why || '', partly: r.partly, cause: run.cause, ents: sbxReads(c), vars: this._snap(run.vars) });
    return r;
  },
  async _conds(list, run) {
    for (const c of toList(list)) { const r = await this._condStep(c, run); if (!r.ok) return r; }
    return { ok: true };
  },
  async _cond(c, run) {
    this._step();
    if (c == null) return { ok: true };
    if (typeof c === 'string') return this._tplCond(c, run);
    if (Array.isArray(c)) {
      let partly = null;
      for (const x of c) { const r = await this._cond(x, run); if (r.partly) partly = (partly || []).concat(r.partly); if (!r.ok) return Object.assign({}, r, { partly }); }
      return { ok: true, partly };
    }
    if (typeof c !== 'object' || c.enabled === false) return { ok: true };
    if (typeof c.condition === 'string' && TPL_RE.test(c.condition)) return this._tplCond(c.condition, run);  // condition: "{{ … }}"
    const type = c.condition || (c.and ? 'and' : c.or ? 'or' : c.not ? 'not' : null);
    const subs = () => toList(c.conditions != null ? c.conditions : c[type]);
    const all = async (want) => {
      let partly = null;
      for (const x of subs()) {
        const r = await this._cond(x, run);
        if (r.partly) partly = (partly || []).concat(r.partly);
        if (r.ok === want) return { hit: true, r, partly };
      }
      return { hit: false, partly };
    };
    switch (type) {
      case 'and': { const x = await all(false); return x.hit ? Object.assign({}, x.r, { partly: x.partly }) : { ok: true, partly: x.partly }; }
      case 'or': { const x = await all(true); return x.hit ? { ok: true, partly: x.partly } : { ok: false, why: T('sbx_none_true'), partly: x.partly }; }
      case 'not': { const x = await all(true); return x.hit ? { ok: false, why: T('sbx_not_true'), partly: x.partly } : { ok: true, partly: x.partly }; }
      case 'state': {
        const ents = toList(c.entity_id), any = c.match === 'any', want = toList(c.state);
        const f = c.for != null ? await this._forMs(c.for, run) : null;
        const one = (id) => {
          const s = this.get(id);
          if (!s) return false;
          const v = c.attribute != null ? s.attributes[c.attribute] : s.state;
          const ok = want.some((w) => { const ws = String(w); const ref = EXACT_RE.test(ws) && this.get(ws); return String(v) === (ref ? ref.state : ws) || canon(v) === canon(w); });
          if (!ok) return false;
          return f == null || this.now - Date.parse(s.last_changed) >= f;
        };
        const res = ents.map(one), ok = ents.length ? (any ? res.some(Boolean) : res.every(Boolean)) : false;
        return { ok, why: ok ? '' : ents.map((id) => `${this._name(id)}: ${(this.get(id) || {}).state}`).join(', ') };
      }
      case 'numeric_state': {
        const ents = toList(c.entity_id), vals = [];
        let all = ents.length > 0;
        for (const id of ents) { vals.push(await this._numVal(c, id, this.get(id), run)); if ((await this._numMatch(c, id, this.get(id), run)) !== true) all = false; }
        const ok = all;
        return { ok, why: ok ? '' : ents.map((id, i) => `${this._name(id)}: ${vals[i] == null ? (this.get(id) || {}).state : vals[i]}`).join(', ') };
      }
      case 'template': return this._tplCond(String(c.value_template), run);
      case 'time': {
        const p = tzParts(this.now, this.tz), sec = p.h * 3600 + p.mi * 60 + p.s;
        const tod = (v) => {
          if (v == null) return null;
          if (EXACT_RE.test(String(v))) {
            const s = this.get(String(v));
            if (!s) return null;
            const hm = parseHMS(String(s.state).split(' ').pop()) || (isFinite(Date.parse(s.state)) ? (() => { const q = tzParts(Date.parse(s.state), this.tz); return [q.h, q.mi, q.s]; })() : null);
            return hm ? hm[0] * 3600 + hm[1] * 60 + hm[2] : null;
          }
          const hm = parseHMS(v);
          return hm ? hm[0] * 3600 + hm[1] * 60 + hm[2] : null;
        };
        const a = tod(c.after), b = tod(c.before);
        let ok = true;
        if (a != null && b != null) ok = a <= b ? sec >= a && sec < b : sec >= a || sec < b;
        else if (a != null) ok = sec >= a;
        else if (b != null) ok = sec < b;
        if (c.weekday) ok = ok && toList(c.weekday).includes(WD[p.wd]);
        return { ok, why: ok ? '' : T('sbx_it_is', { t: `${WD[p.wd]} ${timeText(this.now, { tz: this.tz, secs: false })}` }) };
      }
      case 'zone': {
        const ents = toList(c.entity_id), zones = toList(c.zone).map((z) => this._zoneName(z));
        const ok = ents.length > 0 && ents.every((id) => { const st = this.get(id); return !!st && zones.includes(st.state); });
        return { ok, why: ok ? '' : ents.map((id) => `${this._name(id)}: ${(this.get(id) || {}).state}`).join(', ') };
      }
      case 'sun': {
        const at = (ev, off) => { const x = this._sunToday(ev); return x == null ? null : x + (durMs(off) || 0); };
        const b = c.before ? at(c.before, c.before_offset) : null, a = c.after ? at(c.after, c.after_offset) : null;
        if ((c.before && b == null) || (c.after && a == null)) break;
        // before sunrise or after sunset is one or the other, as Home Assistant has it
        // (after is from the moment itself: in Home Assistant the check runs a moment after what set it off)
        const ok = c.before === 'sunrise' && c.after === 'sunset' ? this.now < b || this.now >= a : (b == null || this.now < b) && (a == null || this.now >= a);
        const hm = (x) => timeText(x, { tz: this.tz, secs: false });
        return { ok, why: T('sbx_sun_why', { now: hm(this.now), what: [a != null ? T('sbx_sun_after', { t: hm(a) }) : '', b != null ? T('sbx_sun_before', { t: hm(b) }) : ''].filter(Boolean).join(', ') }) };
      }
      case 'device': {
        const x = sbxDevCond(c, this.o.entityOf);
        if (x) return this._cond(x, run);
        break;
      }
      case 'trigger': {
        const id = run.vars.trigger ? String(run.vars.trigger.id) : null;
        const ok = toList(c.id).map(String).includes(id);
        return { ok, why: ok ? '' : T('sbx_trig_was', { id: id == null ? '—' : id }) };
      }
      default: break;
    }
    const a = await this._ask({ text: T('sbx_ask_cond', { c: this.o.condText ? this.o.condText(c) : String(type) }), run });
    return { ok: !!a, why: T('sbx_you_said', { a: a ? T('sbx_true') : T('sbx_false') }) };
  },
  async _tplCond(s, run) {
    const r = await this._tpl(s, run);
    if (r.ok) return { ok: asBool(r.value), why: T('sbx_tpl_gave', { v: shorten(typeof r.value === 'string' ? r.value : JSON.stringify(r.value), 40) }), partly: r.partly && r.partly.length ? r.partly : null };
    const a = await this._ask({ text: T('sbx_ask_tpl', { t: shorten(s, 80), e: r.err || '' }), run });
    return { ok: !!a, why: T('sbx_you_said', { a: a ? T('sbx_true') : T('sbx_false') }) };
  },
};
