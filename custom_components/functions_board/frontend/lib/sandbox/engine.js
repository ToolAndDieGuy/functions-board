import { ENTITY_RE, toList, trigFlat, trigList } from '../constants.js';
import { addMethods } from '../runtime.js';
import { benchId } from './bench.js';
import { sbxDevMqtt, sbxPayloadFor } from './feeds.js';
import { sbxDevTrig, sbxDevZwave } from './devices.js';
import { engineTold } from './told.js';
import { engineTriggers } from './engine_triggers.js';
import { engineVague } from './engine_vague.js';
import { engineYou } from './engine_you.js';
import { startLed } from './start.js';

/* ---------- Sandbox: a function run on a copy of the home, by Home Assistant itself ----------
   (0.39.0b16) This isn't an engine: it is one scenario on the bench (bench.js), as the page holds it. What a trigger is, when a condition holds, what
   a light does with a color, how a template reads, is all Home Assistant's own code, run by the integration in a process of its own. Here
   are the steps that were done, what came back of them (the log, the states that changed, the clock, what is to come, what isn't known) and
   the words for it (told.js). Nothing here may work out what Home Assistant would do.
   Times are milliseconds on the sandbox clock; times of day are read in Home Assistant's time zone. */
export class Sandbox {
  // o: { bench: the way there (bench.js), states (Home Assistant's, read, never written), items: [{ id, cfg }], now, tz, ask({ text, key, run }) →
  //      Promise<boolean>, fetch(id) → the config of a script these run, scene(id) → a scene's ({ entities }) or null, resolve(ref) →
  //      entity ids, onLog(entry), entityOf(registry id) → entity id, derived, zwave, devMqtt, name, condText, actText, full: with every run's
  //      variables, brief: what comes of it only (a search), given: tell what it rests on (this.given: bench/given.py), ids: all the automations and
  //      scripts it was to have, own: the entities whose states here are the scenario's own,
  //      anew: the helpers tried with settings that aren't saved, which begin as those make them, gone: what the home has and this is tried without }
  constructor(o) {
    this.o = o; this.real = o.own ? Object.assign({}, o.states) : o.states || {}; this.tz = o.tz; this.now = o.now == null ? Date.now() : o.now; this.t0 = this.now;
    this.items = new Map(); this.log = []; this.changed = new Map(); this.due = []; this.going = []; this.reach = {};
    this.reads = new Set(); this.heard = new Set(); this.absent = new Set(); this.halted = false; this.unfollowed = new Set(); this.broken = {}; this.lost = {}; this.without = {};
    this.dim = {}; this.wasVague = new Map(); this.leaned = new Map(); this.unanswered = new Set(); this.since = null; this.unheard = 0;
    this.stepping = false; this.breaks = new Set(); this.paused = new Map(); this.behave = new Map(); this._told = ''; this.given = {};
    this.steps = []; this.answers = {}; this.sid = benchId(); this.have = 0; this.seq = 0; this.devT = new WeakMap(); this._work = Promise.resolve();
    this.zw = new Map(); this.zwv = new Map();
    Object.entries(o.zwave || {}).forEach(([dev, z]) => { if (z && Array.isArray(z.values)) this.zw.set(dev, { node: z.node_id, home: z.home_id, byId: new Map(z.values.map((v) => [v.id, v])) }); });
    (o.items || []).forEach((x) => { if (x.cfg) this.items.set(x.id, { id: x.id, cfg: x.cfg, kind: x.id.startsWith('script.') ? 'script' : 'automation' }); });
  }
  // an entity as it is now, for whoever answers something from it (a check, a rule, Compare): what isn't known of it is noted as it is read
  get(id) { const s = this.shown(id); return s && this.dim[id] ? this._seen(id, s) : s; }
  // ... and for whoever only shows it, or offers what can be done with it: looking at the screen is no part of the run. (The panel read all there
  // was to show, and a run that had gone by none of it came out as one that couldn't be told)
  shown(id) {
    if (this.changed.has(id)) return this.changed.get(id);
    const s = this.real[id];
    return s ? { state: s.state, attributes: s.attributes || {}, last_changed: s.last_changed, last_updated: s.last_updated || s.last_changed } : null;
  }
  // ... as it was before anything was done
  shownFirst(id) { const s = this.real[id]; return s ? { state: s.state, attributes: s.attributes || {} } : null; }
  iso(ms) { return new Date(ms == null ? this.now : ms).toISOString(); }
  _name(id) { return this.o.name ? this.o.name(id) : id; }
  running(id) { return this.going.some((g) => g.key === id); }
  nextAt() { return this.due.length ? this.due[0].at : Infinity; }
  // what is to come by itself: [{ at, label, key }]
  pending() { return this.due.map((d) => ({ at: d.at, label: this._dueText(d), key: d.key })); }
  // what changed since the start: [{ id, from, to }]
  diff() { return [...this.changed].map(([id, s]) => ({ id, from: this.real[id] ? this.real[id].state : null, to: s ? s.state : null })).filter((x) => x.from !== x.to); }

  // ---- asked of the bench
  // the configs as they are sent, with the scripts they run that are another function's, and the scenes they turn on. One for all that play
  // on these same settings: put together once
  async _set() {
    const { o } = this, bench = o.bench;
    let more = bench.called.get(o);
    if (!more) { more = this._called(); bench.called.set(o, more); }
    const { scripts, scenes } = this.also = await more;
    return bench.set(o, () => ({
      items: [...this.items.values()].map((x) => ({ id: x.id, cfg: x.cfg })), now: this.t0, states: this.real, scripts, scenes, derived: o.derived || {}, zwave: o.zwave || {}, mqtt: (o.devMqtt || []).map((d) => ({ ...d, said: sbxPayloadFor(d) })),
      full: !!o.full, brief: !!o.brief, ids: o.ids || [], own: o.own, anew: o.anew, gone: o.gone,
    }));
  }
  async _called() {
    const scripts = {}, scenes = {}, seen = new Set(this.items.keys());
    let todo = [...this.items.values()].map((x) => x.cfg).concat(Object.values(this.o.derived || {}).map((d) => d && d.rule));
    while (todo.length) {
      const ids = [...new Set(JSON.stringify(todo).match(ENTITY_RE) || [])].filter((id) => /^(script|scene)\./.test(id) && !seen.has(id) && !/^script\.(turn_on|turn_off|toggle|reload)$/.test(id) && !/^scene\.(turn_on|apply|create|delete|reload)$/.test(id));
      ids.forEach((id) => seen.add(id));
      const got = await Promise.all(ids.map((id) => { const f = id.startsWith('script.') ? this.o.fetch : this.o.scene; return Promise.resolve(f ? f(id) : null).catch(() => null); }));
      todo = [];
      ids.forEach((id, i) => { if (!got[i]) return; if (id.startsWith('script.')) { scripts[id] = got[i]; todo.push(got[i]); } else scenes[id] = got[i]; });
    }
    return { scripts, scenes };
  }
  // played as far as it goes: where only the person can say, they are asked, and it is played again with what they said
  async _play(what) {
    const set = await this._set();
    for (;;) {
      const out = await this.o.bench.play(set, Object.assign({ answers: this.answers, sid: this.sid, have: this.have, given: !!this.o.given }, what));
      this._take(out);
      if (!out.need) return out;
      const q = { text: this._askText(out.need), key: null, run: { item: { id: out.need.key } }, cause: out.need.cause };
      this.answers[out.need.at] = !!(await (this.o.ask ? this.o.ask(q) : false));
    }
  }
  _take(out) {
    if (out.anew) { this.log.length = 0; this.have = 0; }
    const from = this.log.length;
    if (out.given) this.given = out.given;
    // (what began otherwise than it was sent: a helper worked out there from what it goes by)
    Object.entries(out.worked).forEach(([id, s]) => { this.real[id] = s; });
    // (... and what led up to how it began: a check made of this keeps that with it)
    if (out.past && out.past !== this._past) { this._past = out.past; Object.entries(out.past).forEach(([id, led]) => { if (this.real[id]) this.o.bench.mine.add(this.real[id] = startLed(this.real[id], led)); }); }
    this.now = out.now; this.due = out.pending; this.going = out.going; this.reach = out.reach; this.halted = out.halted; this.dim = out.dim; this.broken = out.broken; this.without = out.without; this.lost = out.lost;
    this.changed = new Map(Object.entries(out.changed)); this.reads = new Set(out.reads); this.heard = new Set(out.heard); this.absent = new Set(out.absent);
    this.wasVague = new Map(Object.entries(out.was_dim).map(([k, v]) => [k, new Set(v)]));
    Object.entries(out.leaned).forEach(([k, v]) => v.forEach((a) => this._lean(k, a)));
    out.unanswered.forEach((s) => this.unanswered.add(s));
    this.since = out.since ? { line: out.since[0], t: out.since[1] } : null;
    this.unfollowed = new Set(Object.keys(out.unfollowed)); this.why = out.unfollowed;
    this.zwv = new Map(out.zwave.map(([dev, id, v]) => [dev + '|' + id, v]));
    const upTo = [from];
    out.log.forEach((e) => { this.log.push(this._line(e)); const both = e.kind === 'trigger' && this._fromInto(e); if (both) this.log.push(this._line(both)); upTo.push(this.log.length); });
    this.looks = out.looks.map((x) => ({ n: upTo[Math.max(0, x.n - this.have)], now: x.now, state: x.state, gone: !!x.gone }));
    this.have += out.log.length;
    if (out.log.length) this.seq = out.log[out.log.length - 1].id;
    const paused = new Set(out.paused);
    [...this.paused.keys()].forEach((k) => { if (!paused.has(k)) this.paused.delete(k); });
    paused.forEach((k) => { if (!this.paused.has(k)) { this.paused.set(k, true); if (this.o.onPause) this.o.onPause(k); } });
    if (this.o.onLog) this.log.slice(from).forEach((e) => this.o.onLog(e));
  }
  // what came of it hangs on, of the home: what was read, and what a trigger listens to (whether one fires hangs on what it was before). This is
  // what a check made of it has to capture (checks.js asks for just these)
  get hangsOn() { return [...new Set([...this.reads, ...this.heard])]; }
  // one more thing done, after all that was, or several (a list). (Breakpoints set since are told with it.) What got no answer wasn't done
  _do(step) {
    const go = async () => {
      const n = this.steps.length, told = this._told, at = JSON.stringify([this.stepping, [...this.breaks].sort()]);
      if (at !== (this._told || '[false,[]]')) { this.steps.push({ do: 'breaks', all: this.stepping, on: [...this.breaks] }); this._told = at; }
      if (step) this.steps.push(...toList(step));
      try { await this._play({ steps: this.steps }); } catch (e) { this.steps.length = n; this._told = told; throw e; }
    };
    const p = this._work.then(go);
    this._work = p.catch(() => {});
    return p;
  }
  // a template, as it comes out as things stand now: { ok, value, unsure: it goes by what isn't known } or { ok: false, err }, in Home Assistant's words.
  // Nothing is another for having asked
  async render(t, vars) {
    await this._work;
    const [r] = (await this.o.bench.play(await this._set(), { steps: this.steps, answers: this.answers, sid: this.sid, have: this.have, render: [{ t, v: vars || {} }] })).rendered;
    return 'r' in r ? Object.assign({ ok: true, value: r.r }, r.unsure ? { unsure: true } : {}) : { ok: false, err: r.e };
  }
  // until all that was asked for is done
  settle() { return this._work; }
  // before anything is done: what Home Assistant makes of these configs, said
  async start() {
    await this._do(null);
    this._opening();
  }
  advance(ms) { return this._do({ do: 'advance', ms: Math.max(0, ms) }); }
  toNext() { return Number.isFinite(this.nextAt()) ? this._do({ do: 'next' }) : this.settle(); }
  resume(line) { if (!this.paused.delete(line)) return false; this._do({ do: 'resume', line }); return true; }
  resumeAll() { if (this.paused.size) { this.paused.clear(); this._do({ do: 'resume' }); } }
  // how a device answers a call (0.11.2): at once (the default), slowly (a cover's opening first, then the end after ms), not at all (a lock
  // jams), or by going unavailable
  setBehave(id, how, ms) {
    if (!how || how === 'ok') this.behave.delete(id); else this.behave.set(id, { how, ms: Math.max(0, +ms || 0) });
    return this._do({ do: 'behave', id, how: how || 'ok', ms: Math.max(0, +ms || 0) });
  }
  // a scenario made up, all of it at once: steps (as a check keeps them) and waits: { wait: ms | 'next' (to what is due next, by: so much past it) |
  // a time of day (clock: true) | 'day' (on for a day from the start) } → the steps it came to, each wait as long as it was
  async follow(plan) {
    const out = await this._play({ sid: null, plan: plan.map((p) => (p.wait != null ? p : this.raw(p))) }), steps = [];
    this._opening();
    let t = this.t0, i = 0;
    for (const p of plan) {
      if (p.wait != null) {
        if (i >= out.waited.length) break;
        const ms = out.waited[i++], last = steps[steps.length - 1];
        t += ms;
        if (ms > 0) { if (last && last.op === 'advance') last.ms += ms; else steps.push({ op: 'advance', ms }); }
      } else steps.push(p.press ? { op: 'set', id: p.id, state: this.iso(t), attrs: p.attrs } : p);
    }
    return steps;
  }
  // ---- the configs, read for what could be done to them (engine_you.js) and for the words of what they did (told.js)
  _trigs(it) { return this._asTrigs(it.cfg.triggers != null ? it.cfg.triggers : it.cfg.trigger); }
  // a list of triggers, a device one on an entity as the trigger it stands for, an MQTT device one as the MQTT trigger it is; the same object each time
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
}
addMethods(Sandbox, [['told', engineTold], ['you', engineYou], ['triggers', engineTriggers], ['vague', engineVague]]);
