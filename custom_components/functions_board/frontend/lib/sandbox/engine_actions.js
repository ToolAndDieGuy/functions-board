// The sandbox's engine: actions, one by one: calls, timers, waits, repeats.
// Methods of class Sandbox (engine.js), which this is mixed into: "this" is the engine.
import { EXACT_RE, canon, shorten, toList } from '../constants.js';
import { T } from '../i18n.js';
import { sbxDevAct } from './devices.js';
import { HA_GENERIC, SBX_MSG, sbxEffect, sbxRefuse } from './effects.js';
import { PAR_TURNS, PUB_TURNS, SBX_CANCEL, SBX_COND_FAIL, SBX_STOP, WD, asBool, durMs, fmtDur, subsetOf, tzParts } from './values.js';

export const engineActions = {
  // ---- actions
  async _seq(list, run) {
    for (const a of toList(list)) {
      if (run.cancelled) throw SBX_CANCEL;
      await this._act(a, run);
    }
  },
  async _act(a, run) {
    if (a == null || (typeof a === 'object' && a.enabled === false)) return;
    if (Array.isArray(a)) return this._seq(a, run);
    if (typeof a !== 'object') return;
    run.acted = true;
    this._step();
    if (!(typeof a.condition === 'string' || a.and || a.or || a.not)) await this._gate(run, T('sbx_pause_act', { what: this.o.actText ? this.o.actText(a) : Object.keys(a)[0] }));
    this.hit.add(a);
    try { await this._act1(a, run); } catch (e) {
      if (e === SBX_CANCEL || e === SBX_COND_FAIL || (e && e.stop)) throw e;
      if (a.continue_on_error && !(e && e.cfg)) { this._log({ kind: 'note', key: run.item.id, cause: run.cause, text: T('sbx_err_continue', { e: (e && e.message) || String(e) }) }); return; }
      throw e;
    }
  },
  async _act1(a, run) {
    const svc = typeof a.action === 'string' ? a.action : typeof a.service === 'string' ? a.service : null;
    if (svc) return this._call(svc, a, run);
    if (a.delay !== undefined) {
      let ms = durMs(typeof a.delay === 'object' ? a.delay : await this._render(a.delay, run));
      if (ms == null && typeof a.delay === 'object') ms = durMs(await this._render(a.delay, run));
      if (ms == null) ms = 0;
      this._log({ kind: 'wait', key: run.item.id, cause: run.cause, text: T('sbx_delay', { d: fmtDur(ms) }) });
      await this._sleep(ms, run, T('sbx_delay_label', { name: this._name(run.item.id), d: fmtDur(ms) }));
      return;
    }
    if (a.wait_template !== undefined) return this._waitTpl(a, run);
    if (a.wait_for_trigger !== undefined) return this._waitTrig(a, run);
    if (typeof a.condition === 'string' || a.and || a.or || a.not) {
      const r = await this._condStep(a, run);
      if (!r.ok) throw SBX_COND_FAIL;
      return;
    }
    if (a.choose !== undefined) {
      for (const opt of toList(a.choose)) {
        const r = await this._conds(opt.conditions, run);
        if (r.ok) { if (opt && typeof opt === 'object') this.hit.add(opt); return this._nest(opt.sequence, run); }
      }
      if (a.default) { this._mark(a, 'default'); return this._nest(a.default, run); }
      return;
    }
    if (a.if !== undefined) {
      const r = await this._conds(a.if, run);
      if (r.ok) { this._mark(a, 'then'); return this._nest(a.then, run); }
      if (a.else) { this._mark(a, 'else'); return this._nest(a.else, run); }
      return;
    }
    if (a.repeat) return this._repeat(a.repeat, run);
    if (a.sequence !== undefined) { try { await this._nest(a.sequence, run); } catch (e) { if (e !== SBX_COND_FAIL) throw e; } return; }
    if (a.parallel !== undefined) {
      const branches = toList(a.parallel);
      if (!branches.length) return;
      if (!run.kids) run.kids = new Set();
      this._parked(run);
      this.busy--;
      let out;
      const kids = [];
      try {
        out = await Promise.allSettled(branches.map((b) => {
          const kRun = { item: run.item, vars: Object.assign({}, run.vars), cause: run.cause, timers: new Set(), done: false, cancelled: !!run.cancelled, t0: run.t0 };
          run.kids.add(kRun);
          kids.push(kRun);
          this._moving(kRun);
          this.busy++;
          return Promise.resolve().then(() => this._nest(b && b.sequence !== undefined ? b.sequence : b, kRun))
            .catch((e) => { if (e !== SBX_COND_FAIL) throw e; })
            .finally(() => { kRun.done = true; this._parked(kRun); run.kids.delete(kRun); this.busy--; });
        }));
      } finally {
        this.busy++;
        this._moving(run);
      }
      // (#128) a branch's task, then the gather, hand its end back: two more turns once a branch awaited
      if (kids.some((k) => k.parks) && !run.cancelled) for (let i = 0; i < PAR_TURNS; i++) await this._yield(run);
      const bad = out.find((x) => x.status === 'rejected');
      if (bad) throw bad.reason;
      return;
    }
    if (a.variables) { await this._variables(a.variables, run); return; }
    if (a.stop !== undefined) {
      const text = String(await this._render(a.stop, run) || '');
      this._log({ kind: 'note', key: run.item.id, cause: run.cause, text: T('sbx_stop', { t: text }) });
      throw Object.assign({}, SBX_STOP, { text, error: !!a.error });
    }
    if (a.event !== undefined) {
      const type = String(await this._render(a.event, run)), data = await this._render(a.event_data || {}, run);
      const cid = this._log({ kind: 'call', key: run.item.id, cause: run.cause, svc: T('sbx_fires', { type }), ents: ['event:' + type] });
      await this.fireEvent(type, data, cid);
      return;
    }
    if (a.scene !== undefined) return this._call('scene.turn_on', { target: { entity_id: a.scene } }, run);
    if (a.device_id && a.domain && a.type) {
      const x = sbxDevAct(a, this.o.entityOf);
      if (x) return this._call(x[0], { data: x[1], target: { entity_id: x[2] } }, run);
      this._log({ kind: 'call', key: run.item.id, cause: run.cause, svc: T('sbx_device_act', { type: a.type }), ents: ['device:' + a.device_id], unknown: true, gap: 'action' });
      return;
    }
    if (a.set_conversation_response !== undefined) return;
    this._log({ kind: 'note', key: run.item.id, cause: run.cause, gap: 'action', text: T('sbx_unknown_step', { k: Object.keys(a).join(', ') }) });
  },
  // a branch taken (an if's then or else, a choose's default), for coverage
  _mark(a, branch) { const x = this.cres.get(a) || {}; x[branch] = true; this.cres.set(a, x); },
  async _repeat(r, run) {
    const outer = run.vars.repeat;
    // (0.38.0rc20) every pass counts toward the sandbox's limit, and a run cancelled stops between passes: a repeat
    // whose steps are none, or all switched off, counted nothing, so one that never ends (while: a condition that
    // stays true) went round for ever without ever handing back, and the page with it
    const pass = async () => {
      this._step();
      if (run.cancelled) throw SBX_CANCEL;
      await this._nest(r.sequence, run);
    };
    const body = async (i, item) => {
      run.vars.repeat = Object.assign({ index: i + 1, first: i === 0 }, item !== undefined ? { item } : {});
      await pass();
    };
    try {
      if (r.count != null) {
        const n = parseInt(await this._render(r.count, run), 10) || 0;
        for (let i = 0; i < n; i++) { run.vars.repeat = { index: i + 1, first: i === 0, last: i === n - 1 }; await pass(); }
      } else if (r.for_each != null) {
        const items = toList(await this._render(r.for_each, run));
        for (let i = 0; i < items.length; i++) { run.vars.repeat = { index: i + 1, first: i === 0, last: i === items.length - 1, item: items[i] }; await pass(); }
      } else if (r.while != null) {
        for (let i = 0; ; i++) { run.vars.repeat = { index: i + 1, first: i === 0 }; if (!(await this._conds(r.while, run)).ok) break; await body(i); }
      } else if (r.until != null) {
        for (let i = 0; ; i++) { await body(i); if ((await this._conds(r.until, run)).ok) break; }
      }
    } finally { run.vars.repeat = outer; }
  },
  // a service call: what it would change, done on the sandbox's states
  _targets(a, data) {
    const out = new Set(), t = a.target || {};
    [t.entity_id, a.entity_id, data.entity_id].forEach((v) => toList(v).forEach((x) => { if (typeof x === 'string') x.split(',').map((s) => s.trim()).filter((s) => EXACT_RE.test(s)).forEach((s) => out.add(s)); }));
    [[t, ''], [a, ''], [data, '']].forEach(([o]) => ['area_id', 'floor_id', 'label_id', 'device_id'].forEach((k) => toList(o && o[k]).forEach((x) => {
      if (typeof x !== 'string' || !this.o.resolve) return;
      this.o.resolve((k === 'device_id' ? 'device' : k.slice(0, -3)) + ':' + x).forEach((e) => out.add(e));
    })));
    this._excludeSet(t.exclude).forEach((e) => out.delete(e));
    return [...out];
  },
  async _call(svc, a, run) {
    svc = String(await this._render(svc, run));
    const [dom, s] = svc.split('.');
    const data = (await this._render(a.data || a.data_template || {}, run)) || {};
    const tgt = await this._render(a.target || {}, run);
    let ents = this._targets(Object.assign({}, a, { target: tgt }), data);
    const generic = dom === 'homeassistant';
    if (!generic && dom !== 'script' && dom !== 'automation') ents = ents.filter((e) => e.split('.')[0] === dom || (dom === 'counter' && e.startsWith('counter.')));
    const cid = this._log({ kind: 'call', key: run.item.id, cause: run.cause, svc, data: data && typeof data === 'object' && !Array.isArray(data) ? data : null, ents: dom === 'script' && !['turn_on', 'turn_off', 'toggle'].includes(s) ? ['script.' + s] : ents, vars: this._snap(run.vars) });
    const entry = this.log[this.log.length - 1];
    // scripts: called directly, the caller waits; started with script.turn_on, it doesn't
    if (dom === 'script') {
      if (s === 'turn_off') { ents.forEach((e) => this._active(e).forEach((r) => this._cancel(r))); return; }
      const ids = ['turn_on', 'toggle'].includes(s) ? ents : ['script.' + s];
      for (const id of ids) {
        if (s === 'toggle' && this._active(id).length > 0) { this._active(id).forEach((r) => this._cancel(r)); continue; }
        let it = this.items.get(id);
        if (!it && this.o.fetch) { this.add(id, await this.o.fetch(id)); it = this.items.get(id); }
        if (!it) { entry.unknown = true; continue; }
        const vars = Object.assign({}, s === 'turn_on' ? (data.variables || {}) : data);
        const r = this._start(it, vars, cid, {});
        if (r && !['turn_on', 'toggle'].includes(s)) await new Promise((res, rej) => { r.parkP.then(() => { if (!r.done) this._parked(run); }); this.busy--; r.onDone = (o) => { this.busy++; this._moving(run); if (o === 'error') rej(new Error(T('sbx_script_failed', { name: this._name(id) }))); else res(); }; });
      }
      return;
    }
    // automation.trigger runs it inside the call, at once, and the call waits for that run to end
    if (svc === 'automation.trigger') {
      for (const id of ents) {
        const it = this.items.get(id);
        if (!it) { entry.unknown = true; continue; }
        const r = await this._triggered(it, { trigger: { platform: null, id: 'trigger', idx: 'trigger' } }, cid, { conds: data.skip_condition === false, now: true });
        if (r) await new Promise((res) => { r.parkP.then(() => { if (!r.done) this._parked(run); }); this.busy--; r.onDone = () => { this.busy++; this._moving(run); res(); }; });
      }
      return;
    }
    if (dom === 'timer') {
      for (const id of ents) {
        const no = sbxRefuse('timer', s, this.get(id) || { state: 'idle', attributes: {} }, Object.assign({ now: this.now }, data), this._name(id), this.o.haVersion);
        if (no) throw new Error(no.text);
        await this._timer(id, s, data, cid);
      }
      return;
    }
    // a scene sets what it holds (its config, when it's one made in the editor), and its own state is the time
    if (svc === 'scene.turn_on' || svc === 'scene.apply') {
      let known = true;
      const sets = svc === 'scene.apply' ? [data.entities] : [];
      for (const id of ents) { const cfg = this.o.scene ? await this.o.scene(id) : null; if (cfg && cfg.entities) sets.push(cfg.entities); else known = false; if (this.get(id)) await this.setState(id, this.iso(), {}, cid); }
      for (const set of sets) {
        for (const [id, v] of Object.entries(set || {})) {
          if (!EXACT_RE.test(id)) continue;
          const st = v && typeof v === 'object' ? v.state : v, A = v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'state')) : {};
          if (st != null) await this._answer(id, String(st), A, cid);
        }
      }
      if (!known) { entry.unknown = true; if (this.o.onLog) this.o.onLog(entry, true); }
      return;
    }
    // the message is handed out at once; the run then waits for the broker's answer (_yield)
    if (svc === 'mqtt.publish') { await this.mqtt(data.topic, data.payload != null ? data.payload : data.payload_template, cid); for (let i = 0; i < PUB_TURNS; i++) await this._yield(run); return; }
    if (SBX_MSG.has(dom)) { entry.msg = true; if (this.o.onLog) this.o.onLog(entry, true); return; }
    let known = ents.length > 0;
    for (const id of ents) {
      const ed = id.split('.')[0], sv = generic ? ((HA_GENERIC[ed] || {})[s] || s) : s;
      const no = sbxRefuse(ed, sv, this.get(id), data, this._name(id));
      if (no) throw Object.assign(new Error(no.text), { cfg: !!no.cfg });
      const eff = sbxEffect(ed, sv, this.get(id), data, this.iso(), this.lit.get(id));
      if (!eff) { known = false; continue; }
      const keepRun = ed === 'automation' && sv === 'turn_off' && data.stop_actions === false;
      if (keepRun) this._keepRun = id;
      try {
        await this._answer(id, eff[0] == null ? (this.get(id) || {}).state : eff[0], eff[1], cid);
        if (ed === 'automation' && sv === 'turn_off') this._offAuto(id, !keepRun);
        // (after 0.39.0b15) what of it can't be known here is said, and counts where something goes by it (checks.js)
        const vague = (eff[2] && eff[2].vague) || [];
        if (vague.length) this._log({ kind: 'note', key: id, cause: cid, vague, text: T('sbx_vague', { name: this._name(id), what: vague.join(', ') }) });
      } finally { if (keepRun) this._keepRun = null; }
    }
    if (!known) entry.unknown = true;
    if (this.o.onLog && entry.unknown) this.o.onLog(entry, true);
  },
  async _timer(id, s, d, cid) {
    const cur = this.get(id) || { state: 'idle', attributes: {} }, A = cur.attributes || {};
    // remaining as Home Assistant writes it (H:MM:SS), so a paused timer started again goes on from where it was
    const hms = (ms) => { const t = Math.round(Math.max(0, ms) / 1000); return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const key = 'timer:' + id;
    const clear = () => this.timers.filter((x) => x.slot === key).forEach((x) => this._drop(x));
    // (rc23) what Home Assistant's timer remembers besides its state (components/timer/entity.py): the duration it is
    // set up with, the one it runs with now (a start's own, or grown by a change; back to the first when it ends), and
    // what was left when it was last started, changed or paused. A start with no duration of its own goes by that:
    // one paused goes on, one running starts again for as long as it was last given. Found by the differential suite's
    // random homes, once they had timers
    const mem = this._tm || (this._tm = new Map());
    if (!mem.has(id)) { const conf = durMs(A.duration) || 0; mem.set(id, { conf, run: conf, rem: cur.state === 'paused' ? durMs(A.remaining) : cur.state === 'active' && A.finishes_at ? Date.parse(A.finishes_at) - this.now : null }); }
    const m = mem.get(id);
    const idle = (how) => { m.rem = null; m.run = m.conf; return { finishes_at: null, remaining: '0:00:00', duration: hms(m.conf), last_transition: how }; };
    const finish = async (ev) => { clear(); await this.setState(id, 'idle', idle(ev === 'timer.cancelled' ? 'cancelled' : 'finished'), cid); await this.fireEvent(ev, { entity_id: id }, cid); };
    // each operation as Home Assistant's timer does it: finish and cancel on an idle timer do nothing (an idle finish
    // fired timer.finished, and started what listens for it); pause is only of a running one; change of one not
    // running is refused; and every one that does something fires its event after the state is written (start fired
    // none, so what listens for timer.started never ran)
    // (a start, a pause and a change say so only where something could hear it: a config that names the event. Said
    // every time, each timer started put an event nobody waits for on the timeline and the board)
    const running = cur.state === 'active', ev = (name) => (this._named(name) ? this.fireEvent(name, { entity_id: id }, cid) : null);
    const arm = (at) => this._at(at, () => this._task(async () => { await this.setState(id, 'idle', idle('finished'), cid); await this.fireEvent('timer.finished', { entity_id: id }, cid); }), null, T('sbx_timer_label', { name: this._name(id) }), id).slot = key;
    if (s === 'start') {
      const own = d.duration != null ? durMs(d.duration) : null;
      if (own) m.rem = m.run = own; else if (!m.rem) m.rem = m.run;
      const ms = m.rem;
      clear();
      const again = running || cur.state === 'paused';
      await this.setState(id, 'active', { finishes_at: this.iso(this.now + ms), remaining: hms(ms), duration: hms(m.run), last_transition: again ? 'restarted' : 'started' }, cid);
      arm(this.now + ms);
      await ev(again ? 'timer.restarted' : 'timer.started');
      return;
    }
    if (s === 'change') {
      const by = durMs(d.duration) || 0, left = running && A.finishes_at ? Date.parse(A.finishes_at) - this.now : null;
      if (left == null || (m.rem && m.rem + by < 0)) { this._log({ kind: 'note', key: id, cause: cid, warn: true, gap: 'action', text: T('sbx_timer_refused', { name: this._name(id) }) }); return; }
      clear();
      m.rem = left + by; m.run = Math.max(m.run, m.rem);
      await this.setState(id, 'active', { finishes_at: this.iso(this.now + m.rem), remaining: hms(m.rem), duration: hms(m.run) }, cid);
      arm(this.now + m.rem);
      await ev('timer.changed');
      return;
    }
    if (s === 'cancel') { if (cur.state !== 'idle') await finish('timer.cancelled'); return; }
    if (s === 'finish') { if (cur.state !== 'idle') await finish('timer.finished'); return; }
    if (s === 'pause') {
      if (!running || !A.finishes_at) return;
      m.rem = Date.parse(A.finishes_at) - this.now;
      clear();
      await this.setState(id, 'paused', { remaining: hms(m.rem), finishes_at: null, last_transition: 'paused' }, cid);
      await ev('timer.paused');
    }
  },
  async _waitTpl(a, run) {
    const tpl = String(a.wait_template), ms = a.timeout != null ? durMs(await this._render(a.timeout, run)) : null;
    const first = await this._tplCond(tpl, run);
    if (first.ok) { run.vars.wait = { completed: true, remaining: ms == null ? null : ms / 1000 }; return; }
    this._log({ kind: 'wait', key: run.item.id, cause: run.cause, text: T('sbx_wait_tpl', { t: shorten(tpl, 50), d: ms == null ? '' : ' ' + T('sbx_up_to', { d: fmtDur(ms) }) }) });
    const done = await this._waitFor(run, ms, (w) => ({ onState: async (id) => { if (!this._reads(tpl, id)) return; this.busy++; try { const r = await this._tplCond(tpl, run); if (r.ok) w.res(true); } finally { this.busy--; } } }), T('sbx_wait_label', { name: this._name(run.item.id) }));
    run.vars.wait = { completed: done, remaining: 0 };
    if (!done && a.continue_on_timeout === false) throw Object.assign({}, SBX_STOP, { text: T('sbx_timed_out') });
  },
  async _waitTrig(a, run) {
    const ms = a.timeout != null ? durMs(await this._render(a.timeout, run)) : null;
    // an event trigger's type and data may be templates, rendered with the run's variables when the wait starts
    // (0.11.3: a notification's buttons, each run's own ids)
    const ts = [];
    for (const t of this._asTrigs(a.wait_for_trigger).filter((x) => x.enabled !== false)) {
      ts.push(this._plat(t) === 'event' && /\{[{%]/.test(JSON.stringify([t.event_type, t.event_data || null])) ? Object.assign({}, t, { event_type: await this._render(t.event_type, run), event_data: await this._render(t.event_data || {}, run) }) : t);
    }
    this._log({ kind: 'wait', key: run.item.id, cause: run.cause, text: T('sbx_wait_trig', { d: ms == null ? '' : ' ' + T('sbx_up_to', { d: fmtDur(ms) }) }) });
    const tid = (t, i) => (t.id != null ? String(t.id) : String(i));
    // template triggers fire on becoming true: what they are when the wait starts
    const tplWas = new Map();
    for (let i = 0; i < ts.length; i++) {
      if (this._plat(ts[i]) === 'template') { const r = await this._tpl(ts[i].value_template, run); tplWas.set(i, r.ok ? asBool(r.value) : null); }
    }
    const done = await this._waitFor(run, ms, (w) => {
      const wPend = new Map(), wTimers = new Map();
      const dropW = (k) => { const p = wPend.get(k); if (p) { this._drop(p.timer); wPend.delete(k); } };
      const dropT = (i) => { const t0 = wTimers.get(i); if (t0) { this._drop(t0); wTimers.delete(i); } };
      const armFor = async (i, id, rawFor, payload, still) => {
        const key = i + '#' + (id || '');
        dropW(key);
        const fms = await this._forMs(rawFor, run);
        if (w.fin) return;
        if (fms == null || fms <= 0) { w.res(payload); return; }
        payload.for = fmtDur(fms);
        const timer = this._at(this.now + fms, () => { wPend.delete(key); w.res(payload); }, null, T('sbx_for_label', { name: this._name(run.item.id), d: fmtDur(fms) }), run.item.id);
        wPend.set(key, { id, timer, still });
      };
      const armClock = (t, i) => {
        dropT(i);
        if (w.fin) return;
        const p = this._plat(t);
        if (p === 'time' || p === 'time_pattern') {
          let at = null;
          if (p === 'time') toList(t.at).forEach((x) => { const y = this._timeAt(x, this.now); if (y != null && (at == null || y < at)) at = y; });
          else at = this._patternNext(t, this.now);
          if (at == null) return;
          const lbl = p === 'time' ? T('sbx_time_label', { name: this._name(run.item.id) }) : T('sbx_pattern_label', { name: this._name(run.item.id) });
          wTimers.set(i, this._at(at, () => {
            wTimers.delete(i);
            const wd = t.weekday ? toList(t.weekday) : null, ok = !wd || wd.includes(WD[tzParts(this.now, this.tz).wd]);
            if (ok) w.res({ platform: p, idx: String(i), id: tid(t, i), now: this.iso() });
            else armClock(t, i);
          }, null, lbl, run.item.id));
        } else if (p === 'sun') {
          const ev = t.event === 'sunset' ? 'sunset' : 'sunrise', off = durMs(t.offset) || 0, base = this._sunAt(ev, this.now - off);
          if (base == null) return;
          wTimers.set(i, this._at(base + off, () => {
            wTimers.delete(i);
            w.res({ platform: 'sun', idx: String(i), id: tid(t, i), event: ev, offset: t.offset != null ? t.offset : 0 });
          }, null, T('sbx_sun_label', { name: this._name(run.item.id), ev: (ev === 'sunset' ? T('sbx_sunset') : T('sbx_sunrise')) }), run.item.id));
        }
      };
      ts.forEach((t, i) => armClock(t, i));
      const wArmed = new Map();
      return {
        cleanup: () => {
          wPend.forEach((p) => this._drop(p.timer)); wPend.clear();
          wTimers.forEach((tm) => this._drop(tm)); wTimers.clear();
        },
        onState: async (id, old, nu) => {
          this.busy++;
          try {
            for (const [k, p] of [...wPend]) {
              if (p.id == null || p.id !== id) continue;
              if (!(await p.still(nu))) dropW(k);
            }
            for (let i = 0; i < ts.length && !w.fin; i++) {
              const t = ts[i], p = this._plat(t), spec = this._espec(p), base = { platform: p, idx: String(i), id: tid(t, i), entity_id: id, from_state: old ? this.obj0(id, old) : null, to_state: this.obj0(id, nu) };
              if (p === 'state' && this._stateMatch(t, id, old, nu)) {
                const nv = this._sval(t, nu);
                if (t.for != null) await armFor(i, id, t.for, base, async (s) => canon(this._sval(t, s)) === canon(nv));
                else w.res(base);
              } else if (p === 'numeric_state' && toList(t.entity_id).includes(id) && await this._numFires(wArmed, i, t, id, old, nu, run)) {
                const payload = Object.assign(base, { above: t.above, below: t.below });
                if (t.for != null) await armFor(i, id, t.for, payload, async (s) => (await this._numMatch(t, id, s, run)) === true);
                else w.res(payload);
              } else if (spec && this._eFires(spec, t, id, old, nu)) {
                if (spec.btn === 'held') base.repeat_count = 0; else base.for = null;
                const ef = (t.options || {}).for;
                if (ef != null) await armFor(i, id, ef, base, async (st) => this._eValid(spec, t, id, st));
                else w.res(base);
              } else if (p === 'zone' && this._zoneHit(t, id, old, nu)) {
                w.res(Object.assign(base, { zone: this.obj(String(t.zone)), event: t.event || 'enter' }));
              } else if (p === 'time' && toList(t.at).some((x) => (typeof x === 'object' && x ? x.entity_id : x) === id)) {
                armClock(t, i);
              } else if (p === 'template' && this._reads(t.value_template, id)) {
                const r = await this._tpl(t.value_template, run), v = r.ok ? asBool(r.value) : null, was = tplWas.get(i);
                tplWas.set(i, v);
                if (v !== true) dropW(i + '#');
                else if (was === false) {
                  const payload = { platform: 'template', idx: String(i), id: tid(t, i), entity_id: null };
                  if (t.for != null) await armFor(i, null, t.for, payload, async () => true);
                  else w.res(payload);
                }
              }
            }
          } finally { this.busy--; }
        },
        onOther: (hit, tv) => { ts.forEach((t, i) => { if (w.fin) return; const v = hit(t); if (v) w.res(Object.assign({ platform: this._plat(t), idx: String(i), id: tid(t, i) }, typeof v === 'object' ? v : {}, tv ? tv(t) : {})); }); },
        onEvent: (ev) => { ts.forEach((t, i) => { if (this._plat(t) === 'event' && toList(t.event_type).includes(ev.event_type) && subsetOf(t.event_data, ev.data)) w.res({ platform: 'event', idx: String(i), id: tid(t, i), event: ev }); }); },
        onMqtt: async (msg) => {
          this.busy++;
          try { for (let i = 0; i < ts.length && !w.fin; i++) if (this._plat(ts[i]) === 'mqtt' && await this._mqttMatch(ts[i], msg)) w.res(Object.assign({ platform: 'mqtt', idx: String(i), id: tid(ts[i], i) }, msg)); } finally { this.busy--; }
        },
      };
    }, T('sbx_wait_label', { name: this._name(run.item.id) }));
    run.vars.wait = { trigger: done || null, remaining: 0, completed: !!done };
    if (!done && a.continue_on_timeout === false) throw Object.assign({}, SBX_STOP, { text: T('sbx_timed_out') });
  },
  _waitFor(run, ms, mk, label) {
    return new Promise((res, rej) => {
      const clean = () => { if (w.cleanup) w.cleanup(); };
      const w = { run, rej: (e) => { w.fin = true; clean(); if (t) this._drop(t); this.busy++; rej(e); } };
      let t = null;
      w.res = (v) => {
        if (w.fin) return;
        w.fin = true; clean(); this.waiters.delete(w); if (t) this._drop(t);
        this._later(() => { this.busy++; this._moving(run); res(v); });
      };
      Object.assign(w, mk(w));
      this.waiters.add(w);
      if (ms != null) t = this._at(this.now + ms, () => { if (!w.fin) { w.fin = true; clean(); this.waiters.delete(w); this._later(() => { this.busy++; this._moving(run); res(false); }); } }, run, label);
      this._parked(run);
      this.busy--;
    });
  },
};
