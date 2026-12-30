import { toList, trigFlat, trigList } from '../constants.js';
import { T } from '../i18n.js';
import { addMethods } from '../runtime.js';
import { SBX_PLATS, sbxDevTrig, sbxDevZwave } from './devices.js';
import { sbxMoving } from './effects.js';
import { engineActions } from './engine_actions.js';
import { engineRuns } from './engine_runs.js';
import { engineStates } from './engine_states.js';
import { engineTriggers } from './engine_triggers.js';
import { engineVague } from './engine_vague.js';
import { engineYou } from './engine_you.js';
import { SBX_FOLLOW, sbxDevMqtt, sbxFeeds } from './feeds.js';
import { SBX_CANCEL, SBX_LIMIT, asBool, sbxTurn } from './values.js';

/* ---------- Sandbox (Phase 10): a function run on a copy of Home Assistant's states ----------
   Nothing is sent to Home Assistant but templates to render, which only read. The sandbox keeps its own states
   (the real ones until it changes them), its own clock, and runs the function's automations and scripts the way
   Home Assistant does: triggers, conditions, actions and their effects, delays and waits, run modes. What it
   can't know (a device's action, a sun or zone condition, a template Home Assistant couldn't render) it asks.
   Times are milliseconds on the sandbox clock; times of day are read in Home Assistant's time zone. */
export class Sandbox {
  // o: { states (Home Assistant's, read, never written), items: [{ id, cfg }], now, tz, tpl(template, vars) → { ok, value,
  //      partly } | { ok: false, err }, ask({ text, key }) → Promise<boolean>, resolve(ref) → entity ids, fetch(id) → cfg, onLog(entry),
  //      entityOf(registry id) → entity id, scene(id) → its config ({ entities }) or null }
  constructor(o) {
    this.o = o; this.real = o.states || {}; this.tz = o.tz; this.now = o.now == null ? Date.now() : o.now;
    this.changed = new Map(); this.items = new Map(); this.log = []; this.timers = []; this.runs = new Map(); this.ctxN = 0;
    // (0.37.2, N23) what was read of the home as it was at the start (not set by the run): a check saved from this run
    // captures these too, so a replay reads them as they were, not as the home has them then
    this.reads = new Set();
    // what can't be known here (engine_vague.js): of which entity now, of which at any time, and what of it something went by
    this.vague = new Map(); this.wasVague = new Map(); this.leaned = new Map(); this.unheard = 0;
    // what a service answers (response_variable) that the sandbox doesn't know: the variable → the service, and those something went by
    this.blind = new Map(); this.unanswered = new Set(); this.made = new Map();  // made: scenes made as it runs → what they hold
    this.lit = new Map(); this.dim = new Map();  // light → its attributes when it was last on (setState), and those of them not known
    this.pend = new Map(); this.waiters = new Set(); this.tplLast = new Map(); this.queue = new Map();
    this._idle = []; this.busy = 0; this.seq = 0; this.steps = 0; this.halted = false; this.n = 0; this.devT = new WeakMap();
    // 0.11.2: step-through (paused runs, breakpoints), how devices answer, and what was reached (coverage)
    this.stepping = false; this.breaks = new Set(); this.paused = new Map(); this.behave = new Map();
    this.hit = new WeakSet(); this.cres = new WeakMap(); this.fired = new Set(); this.dispatching = false; this.evOut = 0; this.evq = []; this.next = []; this.round = null;
    // helpers that follow what they read (sbxFollow): id → { rule, reads, mem }, and what each input feeds
    this.follow = new Map(); this.feeds = new Map();
    // MQTT entities that follow their topics (0.11.3): id → { rule, mem }, in the order Home Assistant set them up
    this.mq = new Map();
    Object.entries(o.derived || {}).forEach(([id, d]) => {
      if (d && d.rule && d.rule.kind === 'mqtt') { this.mq.set(id, { rule: d.rule, mem: null }); return; }
      if (!d || !d.rule || !SBX_FOLLOW.has(d.rule.kind)) return;
      const cur = this.real[id], mem = {};
      // a threshold remembers which side it was on: the helper's state as it is now
      if (d.rule.kind === 'threshold' && cur) { mem.on = cur.state === 'on' ? true : cur.state === 'off' ? false : null; mem.pos = (cur.attributes || {}).position; }
      this.follow.set(id, { rule: d.rule, reads: toList(d.reads), mem });
      sbxFeeds(d).forEach((src) => { if (!this.feeds.has(src)) this.feeds.set(src, []); this.feeds.get(src).push(id); });
    });
    // Z-Wave devices' values (0.13.0): device → { node, home, byId }, and each value's raw value as it is here
    this.zw = new Map(); this.zwv = new Map();
    Object.entries(o.zwave || {}).forEach(([dev, z]) => { if (z && Array.isArray(z.values)) this.zw.set(dev, { node: z.node_id, home: z.home_id, byId: new Map(z.values.map((v) => [v.id, v])) }); });
    (o.items || []).forEach((x) => this.add(x.id, x.cfg));
  }
  add(id, cfg) { if (cfg) this.items.set(id, { id, cfg, kind: id.startsWith('script.') ? 'script' : 'automation' }); }
  // an entity as it is, for whoever goes by it; _now: for what sets it
  get(id) { const s = this._now(id); return this.vague.size ? this._seen(id, s) : s; }
  _now(id) {
    if (this.changed.has(id)) return this.changed.get(id);
    const s = this.real[id];
    if (s) this.reads.add(id);
    return s ? { state: s.state, attributes: s.attributes || {}, last_changed: s.last_changed, last_updated: s.last_updated || s.last_changed } : null;
  }
  obj(id) { const s = this._now(id); return s ? { entity_id: id, state: s.state, attributes: s.attributes, last_changed: s.last_changed, last_updated: s.last_updated } : null; }
  iso(ms) { return new Date(ms == null ? this.now : ms).toISOString(); }
  _log(e) {
    e.id = ++this.seq; e.t = this.now;
    this.log.push(e);
    if (this.o.onLog) this.o.onLog(e);
    return e.id;
  }
  // a run's variables as they are now, for the timeline (trigger, repeat, wait, response variables …): a copy, long
  // strings cut, the whole kept under 20,000 characters
  // a run's context (0.11.3): Home Assistant gives every run one, and its actions' templates read its id (a
  // notification's own button ids, for one); here each run gets the next of the sandbox's own
  _ctx() { this.ctxN = (this.ctxN || 0) + 1; return { id: 'SBX' + String(this.ctxN).padStart(23, '0'), parent_id: null, user_id: null }; }
  _snap(vars) {
    try {
      const str = JSON.stringify(vars, (k, v) => (k === 'this' || k === 'context' ? undefined : typeof v === 'string' && v.length > 300 ? v.slice(0, 300) + '…' : v));
      if (!str) return null;
      return str.length <= 20000 ? JSON.parse(str) : { '…': T('sbx_vars_big') };
    } catch (e) { return null; }
  }
  // ---- step-through (0.11.2): with stepping on, or a breakpoint on the run's automation or script, a run waits
  // before each condition and action until you say Step (on to the next one) or Continue (stepping off, every
  // paused run goes on; breakpoints still stop)
  async _gate(run, text) {
    if (!this.stepping && !this.breaks.has(run.item.id)) return;
    if (run.cancelled) throw SBX_CANCEL;
    const lid = this._log({ kind: 'pause', key: run.item.id, cause: run.cause, text, vars: this._snap(run.vars) });
    // while it waits it isn't work in hand (settle() returns); going on counts again at once
    this._parked(run);
    this.busy--;
    await new Promise((res) => { this.paused.set(lid, { run, res }); if (this.o.onPause) this.o.onPause(lid); });
    this._moving(run);
    if (run.cancelled) throw SBX_CANCEL;
  }
  resume(lid) { const p = this.paused.get(lid); if (!p) return false; this.paused.delete(lid); this.busy++; p.res(); return true; }
  resumeAll() { [...this.paused.keys()].forEach((k) => this.resume(k)); }
  // how a device answers a call (0.11.2): at once (the default), slowly (a cover's opening or a lock's locking
  // first, when it has one, then the end after ms), not at all (a lock jams), or by going unavailable
  setBehave(id, how, ms) {
    if (!how || how === 'ok') this.behave.delete(id); else this.behave.set(id, { how, ms: Math.max(0, +ms || 0) });
  }
  // how: what of it isn't known then (vague), and whether its state is only as it was before (keep)
  async _answer(id, st, A, cid, how) {
    const b = this.behave.get(id);
    if (!b) return this.setState(id, st, A, cid, false, null, how);
    if (b.how === 'unavailable') return this.setState(id, 'unavailable', {}, cid);
    if (b.how === 'fails') {
      this._log({ kind: 'note', key: id, cause: cid, warn: true, text: T('sbx_dev_failed', { name: this._name(id) }) });
      if (id.startsWith('lock.')) await this.setState(id, 'jammed', {}, cid);
      return;
    }
    const cur = this._now(id), mid = sbxMoving(id.split('.')[0], cur && cur.state, st);
    if (mid) await this.setState(id, mid, {}, cid);
    const key = 'answer:' + id;
    this.timers.filter((x) => x.slot === key).forEach((x) => this._drop(x));
    this._at(this.now + b.ms, () => this._task(() => this.setState(id, st, A, cid, false, null, how)), null, T('sbx_dev_answers', { name: this._name(id) }), id).slot = key;
  }
  // ---- the clock and the work in hand
  _task(fn) { this.busy++; return Promise.resolve().then(fn).catch((e) => { if (e !== SBX_CANCEL) this._log({ kind: 'note', warn: true, text: T('sbx_error', { e: (e && e.message) || String(e) }) }); }).finally(() => { this.busy--; }); }
  // over: how many are at work around whoever asks (its own task)
  async settle(over = 0) {
    // (after 0.38.2: a turn of the page's loop first, which waits for nothing; a browser holds a timer of 0 to 4 ms, and that
    // was nearly all of the time a run took. What takes longer is an answer of Home Assistant's: looked for as before)
    // (0.39.0b12) and then it is told, rather than looking every 10 ms: a search has many of these waiting at a time
    for (let i = 0; i < 6000 && this.busy > over; i++) { if (i >= 50) await new Promise((r) => this._idle.push([over, r])); await sbxTurn(); }
  }
  // how much is in hand; whoever waits for it to be no more than so much is woken (and looks again a turn later: it may be only between
  // two things)
  get busy() { return this._busy; }
  set busy(v) {
    this._busy = v;
    if (this._idle.length) this._idle = this._idle.filter(([over, r]) => { if (v > over) return true; r(); return false; });
  }
  _at(at, fn, run, label, key) {
    const t = { at, fn, run, label, key, n: ++this.n };
    this.timers.push(t);
    if (run) run.timers.add(t);
    return t;
  }
  _drop(t) { const i = this.timers.indexOf(t); if (i >= 0) this.timers.splice(i, 1); if (t && t.run) t.run.timers.delete(t); }
  // A run that awaits something goes on only once the work in hand is done (0.11.3, found by the differential test):
  // the handing out of a change in progress (_dispatch), or every timer due at this moment (advance: Home
  // Assistant's loop runs the callbacks that are ready before the tasks they wake). What awaits: a run woken from a
  // delay or a wait, one that published an MQTT message (it waits for the broker's answer), and a run restarted
  // while the old one stops. So a single-mode run woken at the moment its own `for:` trigger comes due is still
  // running when that trigger is looked at, and is dropped.
  _later(go) {
    if (this.dispatching || this.round) this._soon(go);
    else go();
  }
  // (0.38.0rc25) What an event starts comes a turn of the loop later: Home Assistant's event trigger hands what it
  // starts to the loop (call_soon), where a state's starts it at once. So a run that fires an event (or starts a timer:
  // timer.started is one) goes on as far as it goes at once before what listens for it begins. While a round of timers
  // is in hand, that is its next turn; otherwise a turn of its own, once all in hand has gone as far as it goes. Found
  // by the weekly random homes.
  _soon(go) {
    if (this.round) { this.round.push(go); return; }
    this.next.push(go);
    if (this.next.length === 1) this._task(async () => { await this.settle(1); await this._turns(this.next.splice(0), 1); });
  }
  // Turns of the loop: each thing ready goes as far as it goes at once, in order, before the next; what they hand to the
  // loop meanwhile (_later, _soon) is the next turn's
  async _turns(ready, over = 0) {
    try {
      for (let turn = 0; ready.length && turn < 1000 && !this.halted; turn++) {
        this.round = [];
        for (const go of ready) { go(); await this.settle(over); }
        ready = this.round;
      }
    } finally { this.round = null; }
  }
  // a run that awaits here: it stops being work in hand until _later lets it go on
  _yield(run) {
    if (!this.dispatching && !this.round) return null;
    return new Promise((res) => { this._parked(run); this.busy--; this._later(() => { this.busy++; this._moving(run); res(); }); });
  }
  _sleep(ms, run, label) {
    return new Promise((res, rej) => {
      const t = this._at(this.now + Math.max(0, ms), () => this._later(() => { this.busy++; this._moving(run); res(); }), run, label);
      t.rej = (e) => { this.busy++; rej(e); };
      this._parked(run);
      this.busy--;
    });
  }
  nextAt() { return this.timers.reduce((m, t) => Math.min(m, t.at), Infinity); }
  pending() { return this.timers.filter((t) => t.label).sort((a, b) => a.at - b.at).map((t) => ({ at: t.at, label: t.label, key: t.key || (t.run && t.run.item.id) })); }
  async advance(ms) {
    await this.settle();
    const end = this.now + Math.max(0, ms);
    this._fresh();
    for (let guard = 0; guard < 10000 && !this.halted; guard++) {
      this.timers.sort((a, b) => a.at - b.at || a.n - b.n);
      const t0 = this.timers[0];
      if (!t0 || t0.at > end) break;
      this.now = Math.max(this.now, t0.at);
      // the timers due now, in the order they were set, as one round; what they wake goes on in the rounds after
      // (_later). A timer set meanwhile for this moment waits for the next turn of the loop.
      await this._turns(this.timers.filter((t) => t.at === t0.at).map((t) => () => { if (!this.timers.includes(t)) return; this._drop(t); t.fn(); }));
    }
    this.now = Math.max(this.now, end);
    await this._timeTemplates();
    await this.settle();
  }
  async toNext() { const at = this.nextAt(); if (isFinite(at)) await this.advance(at - this.now); }
  // a new change from the person: its consequences get a fresh step budget
  _fresh() { this.steps = 0; this.halted = false; }
  _step() {
    if (++this.steps <= SBX_LIMIT || this.halted) return;
    this.halted = true;
    this._log({ kind: 'note', warn: true, gap: 'halted', text: T('sbx_loop', { n: SBX_LIMIT }) });
    this.stopAll();
    throw SBX_CANCEL;
  }
  stopAll() {
    this.pend.forEach((p) => this._drop(p.timer));
    this.pend.clear();
    this.runs.forEach((list) => list.slice().forEach((r) => this._cancel(r)));
    this.queue.clear(); this.next = [];
  }
  _offAuto(id, stopActions = true) {
    for (const [k, p] of [...this.pend]) {
      if (k.startsWith(id + '#') || k.startsWith('tpl:' + id + '#')) { this._drop(p.timer); this.pend.delete(k); }
    }
    if (stopActions !== false) {
      this.queue.delete(id);
      this._active(id).forEach((r) => this._cancel(r));
    }
  }
  // ---- start: arm the time and template triggers
  async start() {
    this._fresh();
    this._numArmed = new Map();
    const not = [];
    // (0.36.4, D25) an automation with a trigger the sandbox doesn't follow: nothing here can say it doesn't run
    this.unfollowed = new Set();
    this.items.forEach((it) => { if (it.kind === 'automation') this._trigs(it).forEach((t) => { const p = this._plat(t); if (t.enabled !== false && !SBX_PLATS.has(p) && !this._espec(p)) { not.push(`${this._name(it.id)}: ${p}`); this.unfollowed.add(it.id); } }); });
    if (not.length) this._log({ kind: 'note', text: T('sbx_not_followed', { list: [...new Set(not)].join(', ') }) });
    toList(this.o.notes).forEach((text) => this._log({ kind: 'note', text: String(text) }));
    if (this.mq.size) this._log({ kind: 'note', text: T('sbx_mqtt_list', { list: [...this.mq.keys()].map((id) => this._name(id)).join(', ') }) });
    if (this.follow.size) this._log({ kind: 'note', text: T('sbx_follows_list', { list: [...this.follow].map(([id, f]) => this._name(id) + (f.rule.partly ? ' ' + T('sbx_follows_partly') : '')).join(', ') }) });
    this.items.forEach((it) => { if (it.kind === 'automation') this._trigs(it).forEach((t, i) => { this._armTime(it, t, i); this._armSun(it, t, i); }); });
    this._armSunState();
    for (const it of this.items.values()) {
      if (it.kind !== 'automation') continue;
      const ts = this._trigs(it);
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (this._plat(t) === 'template' && t.enabled !== false) {
          const r = await this._asks(t.value_template, this._vars(null));
          this.tplLast.set(it.id + '#' + i, r.ok ? asBool(r.value) : null);
        }
      }
    }
  }
  _trigs(it) { return this._asTrigs(it.cfg.triggers != null ? it.cfg.triggers : it.cfg.trigger); }
  // a list of triggers, a device one on an entity as the trigger it stands for, an MQTT device one as the MQTT
  // trigger it is (0.13.0); the same object each time
  _asTrigs(list) {
    return trigList(toList(list)).map((t0) => {
      // (an MQTT trigger with its settings under options, as Home Assistant's editor writes one since 2026.12: read flat)
      const t = trigFlat(t0);
      if ((t.trigger || t.platform) !== 'device') return t;
      if (!this.devT.has(t)) this.devT.set(t, sbxDevTrig(t, this.o.entityOf) || sbxDevMqtt(t, this.o.devMqtt) || sbxDevZwave(t) || t);
      return this.devT.get(t);
    });
  }
  _plat(t) { return t.trigger || t.platform; }
  _on(it) { const s = this.get(it.id); return !s || s.state !== 'off'; }
}
// the rest of the engine, by what it does: a name in two of them is refused
addMethods(Sandbox, [['you', engineYou], ['states', engineStates], ['triggers', engineTriggers], ['runs', engineRuns], ['actions', engineActions], ['vague', engineVague]]);
