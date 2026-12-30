// The sandbox's engine: states and events: one set, who hears it, what follows it; MQTT messages and the entities on them.
// Methods of class Sandbox (engine.js), which this is mixed into: "this" is the engine.
import { EXACT_RE, canon, toList } from '../constants.js';
import { T } from '../i18n.js';
import { SBX_MQ_BAD, SBX_MQ_BLOCKED, sbxFollow, sbxMqttEvent, sbxMqttState, sbxTopic } from './feeds.js';
import { LIT, lightBack, lightOut } from './lights.js';
import { asBool, numWhole, pyNumber, stateAnswers, subsetOf } from './values.js';

export const engineStates = {
  // ---- states and events
  // how.whole: attrs are all the attributes (not added to the old); how.now: handed out at once, inside the handing
  // out in progress (an MQTT entity's write, which Home Assistant makes as it hands out the message)
  async setState(id, state, attrs, cause, byYou, follows, how) {
    // (what is set is put on what is there, whether that is known or not; who hears of it is handed what is known: engine_vague.js)
    const old = this._now(id), known = this.vague.get(id), was = old ? old.state : null, h = how || {};
    let vague = h.vague || [];
    if (h.keep) state = was;
    const A = h.whole ? Object.assign({}, attrs || {}) : Object.assign({}, old ? old.attributes : {}, attrs || {});
    // a cover's opened and closed triggers read is_closed
    if (id.startsWith('cover.') && !(attrs && 'is_closed' in attrs) && ['open', 'closed', 'opening', 'closing'].includes(state)) A.is_closed = state === 'closed';
    // (after 0.39.0b15) a light that goes off has no brightness and no color, and comes back with those it had
    if (id.startsWith('light.') && old && !h.whole && was !== state) {
      if (state === 'off' && was === 'on') {
        this.lit.set(id, old.attributes); this.dim.set(id, LIT.filter((k) => this.isVague(id, k)));
        lightOut(A, attrs || {});
      } else if (state === 'on' && this.lit.has(id)) {
        lightBack(A, attrs || {}, this.lit.get(id));
        vague = vague.concat((this.dim.get(id) || []).filter((k) => !(attrs && k in attrs)));
      }
    }
    this._knows(id, state, Object.fromEntries(Object.entries(A).filter(([k, v]) => (attrs && k in attrs) || (old && v !== old.attributes[k]))), h, vague);
    const sameAttrs = canon(A) === canon(old ? old.attributes : {});
    if (old && was === state && sameAttrs) {
      if (byYou) this._log({ kind: 'note', key: id, text: T('sbx_already', { name: this._name(id), state }) });
      if (vague.length) this._blurred(id, vague, cause, !!h.silent);
      return null;
    }
    const nu = { state, attributes: A, last_changed: was === state && old ? old.last_changed : this.iso(), last_updated: this.iso() };
    this.changed.set(id, nu);
    if (id.startsWith('automation.') && state === 'off') this._offAuto(id, this._keepRun !== id);
    // (0.39.0b3) which of its attributes changed with it, and to what: a change that leaves the state as it was (a
    // thermostat's fan, a light's brightness) is a change of those, and whoever words or weighs this entry goes by them.
    // Read as a change of state, it was "→ heat" on the timeline, a rule that "must be heat", and no difference to Compare.
    // (0.39.0b12) All of them: rules are held to this. Only the first twelve were kept, and a rule about the thirteenth passed
    const oa = old ? old.attributes : {}, ch = {};
    if (!sameAttrs) [...new Set([...Object.keys(A), ...Object.keys(oa)])].filter((k) => canon(A[k]) !== canon(oa[k])).forEach((k) => { ch[k] = k in A ? A[k] : null; });
    const lid = this._log(Object.assign({ kind: 'state', key: id, from: was, to: state, cause, by: byYou ? 'you' : null, follows: follows || null }, Object.keys(ch).length ? { attrs: ch } : {}));
    if (vague.length) this._blurred(id, vague, lid, !!h.silent);
    const from = this._seen(id, old, known), to = this._seen(id, nu);
    // handed out at once, inside the handing out in progress: an MQTT entity's write (how.now), and any change made
    // while an event is handed out (0.16.1: Home Assistant doesn't hold those back as it does a change made while a
    // change is handed out; tests/diff found it). That change's own handing out holds back what's made during it.
    if ((h.now || this.evOut) && this.dispatching) {
      const e = this.evOut;
      this.evOut = 0;
      try { await this._onState(id, from, to, lid); } finally { this.evOut = e; }
    } else await this._dispatch(() => this._onState(id, from, to, lid));
    return lid;
  },
  // does any config in the sandbox name this text (an event's type, say)? Asked once for each
  _named(text) {
    const m = this._namedM || (this._namedM = new Map());
    if (!m.has(text)) m.set(text, [...this.items.values()].some((it) => { try { return JSON.stringify(it.cfg || null).includes(text); } catch (e) { return true; } }));
    return m.get(text);
  },
  async fireEvent(type, data, cause, byYou) {
    const lid = this._log({ kind: 'event', key: 'event:' + type, text: type, data, cause, by: byYou ? 'you' : null });
    const ev = { event_type: type, data: data || {} };
    // handed out as it is fired, also inside the handing out of a change (0.39.0b8, the random homes): what listens for it is
    // decided here, and begins a turn of the loop later (_soon), in the order things were asked for
    const waits = [...this.waiters].filter((w) => w.onEvent), hit = [];
    for (const it of this.items.values()) {
      if (it.kind !== 'automation' || !this._on(it)) continue;
      this._trigs(it).forEach((t, i) => {
        if (t.enabled !== false && this._plat(t) === 'event' && toList(t.event_type).includes(type) && subsetOf(t.event_data, data)) hit.push([it, i]);
      });
    }
    hit.forEach(([it, i]) => this._soon(() => { if (this._on(it)) this._task(() => this._fire(it, i, { platform: 'event', event: ev }, lid)); }));
    if (waits.length) this._soon(() => waits.forEach((w) => this.waiters.has(w) && w.onEvent(ev, lid)));
    return lid;
  },
  // an MQTT message: the triggers on its topic (+ and # wildcards), and a publish in a script reaches them too
  async _mqttMatch(t, msg) {
    if (!t.topic || !sbxTopic(t.topic, msg.topic)) return false;
    if (t.payload == null || (msg.forced && t._mq === msg.forced)) return true;
    let v = msg.payload;
    if (t.value_template) { const r = await this._asks(t.value_template, { value: msg.payload, value_json: msg.payload_json }); v = r.ok ? r.value : undefined; }
    return String(v) === String(t.payload);
  },
  // forced (0.13.0): an MQTT device trigger pressed whose value template couldn't be read backwards starts anyway
  async mqtt(topic, payload, cause, byYou, forced) {
    const text = typeof payload === 'string' ? payload : payload == null ? '' : JSON.stringify(payload);
    let pj = null;
    try { pj = JSON.parse(text); } catch (e) { /* not JSON */ }
    const msg = { topic: String(topic), payload: text, payload_json: pj, qos: 0 };
    if (forced) Object.defineProperty(msg, 'forced', { value: forced });
    const lid = this._log({ kind: 'mqtt', key: 'mqtt:' + msg.topic, text: msg.topic, payload: text, cause, by: byYou ? 'you' : null });
    await this._dispatch(async () => {
      const ws = this._listening();
      // an MQTT message isn't a change being handed out: a change a run it started makes is handed out at once, as
      // for an event (#128, found by the differential test)
      this.evOut = (this.evOut || 0) + 1;
      try {
        for (const it of this.items.values()) {
          if (it.kind !== 'automation' || !this._on(it)) continue;
          const ts = this._trigs(it);
          for (let i = 0; i < ts.length; i++) {
            if (ts[i].enabled !== false && this._plat(ts[i]) === 'mqtt' && await this._mqttMatch(ts[i], msg)) await this._fire(it, i, Object.assign({ platform: 'mqtt' }, msg), lid);
          }
        }
      } finally { this.evOut--; }
      // then the MQTT entities on the topic: Home Assistant writes their states once every subscriber has had the
      // message, one after another, each handed out as it's written (found by the differential test): the
      // triggers' runs saw them as they were, and what starts on the first sees the second as it was
      await this._mqttEnts(msg, lid);
      ws().forEach((w) => w.onMqtt && w.onMqtt(msg, lid));
    });
    return lid;
  },
  async userMqtt(topic, payload) {
    this._fresh();
    this._task(() => this.mqtt(topic, payload, null, true));
    await this.settle();
  },
  // ---- MQTT entities following their topics (0.11.3): availability, then attributes, then the state, as each
  // entity subscribed to them; each that changes the entity writes its state
  _mqMem(id, f) {
    if (f.mem) return f.mem;
    const cur = this.get(id), r = f.rule, off = cur && cur.state === 'unavailable';
    const avail = {};
    ((r.avail && r.avail.list) || []).forEach((a) => { avail[a.topic] = !off; });
    f.mem = { st: off ? 'unknown' : cur ? cur.state : 'unknown', attrs: {}, avail, latest: !off, expired: false, extra: [] };
    return f.mem;
  },
  _mqOn(f) {
    const m = f.mem, r = f.rule;
    if (m.expired) return false;
    if (!r.avail) return true;
    const vals = r.avail.list.map((a) => m.avail[a.topic]);
    return r.avail.mode === 'all' ? vals.every(Boolean) : r.avail.mode === 'any' ? vals.some(Boolean) : m.latest;
  },
  async _mqRender(tpl, msg, id) {
    if (!tpl) return { ok: true, value: msg.payload };
    const vars = { value: msg.payload, entity_id: id, name: this._name(id) };
    if (msg.payload_json != null) vars.value_json = msg.payload_json;
    const r = await this._asks(tpl, vars, { raw: true });
    if (!r || !r.ok) return { ok: false, err: r && r.err };
    return { ok: true, value: r.value == null ? '' : typeof r.value === 'object' ? JSON.stringify(r.value) : String(r.value) };
  },
  // the entity as it shows now: its own state, or unavailable
  async _mqWrite(id, f, lid) {
    const m = f.mem, on = this._mqOn(f);
    if (on && m.st === SBX_MQ_BAD) return;
    const A = Object.assign({}, (this.get(id) || {}).attributes || {});
    m.extra.forEach((k) => { delete A[k]; });
    Object.assign(A, m.attrs);
    await this.setState(id, on ? m.st : 'unavailable', A, lid, false, lid ? 'mqtt:' + f.topic : null, { whole: true, now: !!lid });
  },
  async _mqttEnts(msg, lid) {
    if (this.o.onMqtt) this.o.onMqtt();
    // each entity that wants its state written, in the order they asked; Home Assistant writes them last first
    // (its write requests are a dict it pops), each handed out as it's written (found by the differential test).
    // Of two entities on one topic, which asks first changes from one start of Home Assistant to the next (its
    // subscriptions come in no fixed order): here, the one set up first
    const writes = [];
    const want = (id, f) => { if (!writes.some((w) => w[0] === id)) writes.push([id, f]); };
    for (const [id, f] of this.mq) {
      const r = f.rule, hit = (t) => t && sbxTopic(String(t), msg.topic);
      if (!(r.avail && r.avail.list.some((a) => hit(a.topic))) && !(r.attrs && hit(r.attrs.topic)) && !(r.state && hit(r.state.topic)) && !(r.position && hit(r.position.topic))) continue;
      const m = this._mqMem(id, f);
      f.topic = msg.topic;
      const said = (e) => { if (!f.said) { f.said = true; this._log({ kind: 'note', key: id, warn: true, text: T('sbx_mqtt_tpl_failed', { name: this._name(id), e: e || '' }) }); } };
      if (r.avail) {
        let changed = false;
        for (const a of r.avail.list) {
          if (!hit(a.topic)) continue;
          const v = await this._mqRender(a.tpl, msg, id);
          if (!v.ok) { said(v.err); continue; }
          if (v.value === a.on) { m.avail[a.topic] = true; m.latest = true; changed = true; } else if (v.value === a.off) { m.avail[a.topic] = false; m.latest = false; changed = true; }
        }
        if (changed) want(id, f);
      }
      if (r.attrs && hit(r.attrs.topic)) {
        const v = await this._mqRender(r.attrs.tpl, msg, id);
        let o = null;
        if (v.ok) { try { o = JSON.parse(v.value); } catch (e) { o = null; } } else said(v.err);
        if (o && typeof o === 'object' && !Array.isArray(o)) {
          const keep = Object.fromEntries(Object.entries(o).filter(([k]) => !SBX_MQ_BLOCKED.has(k)));
          m.extra = Object.keys(m.attrs); m.attrs = keep;
          want(id, f);
        }
      }
      if (r.state && hit(r.state.topic)) {
        const sub = r.state;
        if (r.expire_after) {
          m.expired = false;
          this.timers.filter((x) => x.slot === 'expire:' + id).forEach((x) => this._drop(x));
          this._at(this.now + r.expire_after * 1000, () => this._task(async () => { m.expired = true; await this._mqWrite(id, f, null); }), null, T('sbx_mqtt_expire', { name: this._name(id) }), id).slot = 'expire:' + id;
        }
        const v = await this._mqRender(sub.tpl, msg, id);
        if (!v.ok) { said(v.err); continue; }
        let out = null;
        if (sub.how === 'event') {
          const ev = sbxMqttEvent(sub, v.value, msg);
          if (ev) { m.extra = Object.keys(m.attrs); m.attrs = Object.assign({ event_type: ev[0] }, ev[1]); out = [this.iso(), {}]; }
        } else out = sbxMqttState(sub, v.value, { state: m.st, attributes: (this.get(id) || {}).attributes || {} }, msg);
        if (out) {
          m.st = out[0];
          if (r.off_delay != null) {
            this.timers.filter((x) => x.slot === 'offdelay:' + id).forEach((x) => this._drop(x));
            if (m.st === 'on') this._at(this.now + r.off_delay * 1000, () => this._task(async () => { m.st = 'off'; await this._mqWrite(id, f, null); }), null, T('sbx_mqtt_off_delay', { name: this._name(id) }), id).slot = 'offdelay:' + id;
          }
        }
        if (out || r.expire_after) want(id, f);
      }
      if (r.position && hit(r.position.topic)) {
        const v = await this._mqRender(r.position.tpl, msg, id);
        if (!v.ok) { said(v.err); continue; }
        let pos = v.value;
        try { const o = JSON.parse(pos); if (o && typeof o === 'object' && !Array.isArray(o)) { if (!('position' in o)) continue; pos = o.position; } } catch (e) { /* a number */ }
        const n = pyNumber(pos);
        if (pos === '' || pos == null || n == null) continue;
        const closed = r.position.closed, open = r.position.open;
        if (open === closed) continue;
        // as ranged_value_to_percentage((closed + 1, open), n): floor division, then 0 to 100 (0.16.2: 0.14 rounded,
        // so 127 of 255 was 50 % here and 49 % in Home Assistant)
        const pct = Math.min(100, Math.max(0, Math.floor(((n - closed) * 100) / (open - closed))));
        m.attrs = Object.assign({}, m.attrs, { current_position: pct });
        if (!r.position.state) m.st = pct === 0 ? 'closed' : 'open';
        want(id, f);
      }
    }
    for (const [id, f] of writes.reverse()) await this._mqWrite(id, f, lid);
  },
  _sval(t, s) { return s == null ? null : t.attribute != null ? s.attributes[t.attribute] : s.state; },
  _stateMatch(t, id, old, nu) {
    if (!toList(t.entity_id).includes(id)) return false;
    return stateAnswers(t, this._sval(t, old), this._sval(t, nu), !old);
  },
  // a numeric_state trigger's value, or null when it isn't a number
  async _numVal(t, id, s, run) {
    if (!s) return null;
    if (t.value_template) {
      const r = await this._asks(t.value_template, Object.assign(this._vars(run), { state: this.obj0(id, s) }), { override: { [id]: s } });
      return r.ok ? numWhole(r.value) : null;
    }
    return numWhole(this._sval(t, s));
  },
  _limit(x) {
    if (x == null) return null;
    if (typeof x === 'number') return x;
    if (EXACT_RE.test(String(x))) { const s = this.get(String(x)); return s ? numWhole(s.state) : null; }
    return numWhole(x);
  },
  // (rc23) a numeric trigger or condition as Home Assistant's own test answers (helpers/condition: async_numeric_state):
  // true, false, or 'err' where that raises: no such entity, a template that fails, a value or a limit that is no
  // number. Unknown, unavailable and a missing attribute are plain false
  async _numMatch(t, id, s, run) {
    if (!s) return 'err';
    if (t.attribute != null && !(t.attribute in (s.attributes || {}))) return false;
    let raw;
    if (t.value_template) {
      const r = await this._asks(t.value_template, Object.assign(this._vars(run), { state: this.obj0(id, s) }), { override: { [id]: s } });
      if (!r.ok) return 'err';
      raw = r.value;
    } else raw = this._sval(t, s);
    if (raw == null || raw === 'unavailable' || raw === 'unknown') return false;
    const v = numWhole(raw);
    if (v == null) return 'err';
    for (const [lim, test] of [[t.below, (x) => v < x], [t.above, (x) => v > x]]) {
      if (lim == null) continue;
      let x = typeof lim === 'number' ? lim : null;
      if (x == null && EXACT_RE.test(String(lim))) {
        const e = this.get(String(lim));
        if (!e) return 'err';
        if (e.state === 'unavailable' || e.state === 'unknown') return false;
        x = numWhole(e.state);
      } else if (x == null) x = numWhole(lim);
      if (x == null) return 'err';
      if (!test(x)) return false;
    }
    return true;
  },
  // ... and whether a change starts a numeric trigger, as Home Assistant's keeps it (triggers/numeric_state.py): an
  // entity is armed while it is out of range; in range and armed, it fires and is disarmed; a value that is an error
  // changes nothing. So 15, then "" (no number), then 0 under "below 20" never fires: it was in range all along.
  // Compared only with the value before, it fired. Found by the differential suite's random homes
  async _numFires(armed, key, t, id, old, nu, run) {
    let set = armed.get(key);
    if (!set) armed.set(key, set = new Set());
    // (as the trigger was attached: armed if out of range then)
    if (!set.has('@' + id)) { set.add('@' + id); if ((await this._numMatch(t, id, old, run)) === false) set.add(id); }
    const m = await this._numMatch(t, id, nu, run);
    if (m === 'err') return false;
    if (m === false) { set.add(id); return false; }
    return set.delete(id);
  },
  _inRange(t, v) {
    if (v == null) return false;
    const a = this._limit(t.above), b = this._limit(t.below);
    return (t.above == null || (a != null && v > a)) && (t.below == null || (b != null && v < b));
  },
  async _onState(id, old, nu, lid) {
    // the waits listening when the change happened: a run this change starts doesn't hear it in its own wait
    const ws = this._listening();
    // helpers that follow this one first, as Home Assistant's are set up before its automations: what the automations
    // read sees them changed (their own changes are handed out after this one)
    await this._follow(id, lid);
    // a `for:` waiting on this entity: still matching, or let go
    for (const [k, p] of [...this.pend]) {
      if (p.id == null || p.id !== id) continue;
      if (!(await p.still(nu))) { this._drop(p.timer); this.pend.delete(k); }
    }
    for (const it of this.items.values()) {
      if (it.kind !== 'automation' || !this._on(it)) continue;
      const ts = this._trigs(it);
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i], p = this._plat(t);
        if (t.enabled === false) continue;
        if (p === 'button.held') this._heldStop(it, i, id, old, nu);
        if (p === 'state' && this._stateMatch(t, id, old, nu)) {
          const vars = { platform: 'state', entity_id: id, from_state: old ? this.obj0(id, old) : null, to_state: this.obj0(id, nu) };
          const nv = this._sval(t, nu);
          await this._fireFor(it, i, t, vars, lid, id, async (s) => canon(this._sval(t, s)) === canon(nv));
        } else if (p === 'numeric_state' && toList(t.entity_id).includes(id)) {
          if (await this._numFires(this._numArmed || (this._numArmed = new Map()), it.id + '#' + i, t, id, old, nu)) {
            const vars = { platform: 'numeric_state', entity_id: id, from_state: old ? this.obj0(id, old) : null, to_state: this.obj0(id, nu), above: t.above, below: t.below };
            await this._fireFor(it, i, t, vars, lid, id, async (s) => (await this._numMatch(t, id, s)) === true);
          }
        } else if (p === 'template' && this._reads(t.value_template, id)) {
          await this._tplTrig(it, i, t, lid);
        } else if (this._espec(p) && this._eFires(this._espec(p), t, id, old, nu)) {
          if (this._espec(p).btn === 'held') { await this._held(it, i, t, id, old, nu, lid); continue; }
          // Home Assistant's entity triggers carry `for` (None without one; 0.20.1)
          const spec = this._espec(p), vars = { platform: p, entity_id: id, from_state: old ? this.obj0(id, old) : null, to_state: this.obj0(id, nu), for: null };
          await this._fireFor(it, i, Object.assign({}, t, { for: (t.options || {}).for }), vars, lid, id, async (st) => this._eValid(spec, t, id, st));
        } else if (p === 'time' && toList(t.at).some((a) => (typeof a === 'object' && a ? a.entity_id : a) === id)) {
          this._armTime(it, t, i);
        } else if (p === 'zone' && this._zoneHit(t, id, old, nu)) {
          await this._fire(it, i, { platform: 'zone', entity_id: id, from_state: old ? this.obj0(id, old) : null, to_state: this.obj0(id, nu), zone: this.obj(String(t.zone)), event: t.event || 'enter' }, lid);
        }
      }
    }
    ws().forEach((w) => w.onState && w.onState(id, old, nu, lid));
  },
  // a followed helper's state now, or null (as it is; a template that can't be rendered says so once)
  async _followed(id, f, changed) {
    if (f.rule.kind !== 'template') return sbxFollow(f.rule, (x) => this.get(x), f.mem, changed);
    const r = await this._asks(f.rule.state, this._vars(null));
    if (!r || !r.ok) {
      if (!f.said) { f.said = true; this._log({ kind: 'note', key: id, warn: true, text: T('sbx_follow_failed', { name: this._name(id), e: (r && r.err) || '' }) }); }
      return null;
    }
    const v = r.value;
    if (id.startsWith('binary_sensor.')) return [asBool(v) ? 'on' : 'off', {}];
    return [v == null ? 'unknown' : typeof v === 'object' ? JSON.stringify(v) : String(v), {}];
  },
  async _follow(id, lid) {
    for (const d of this.feeds.get(id) || []) {
      // (what comes of what isn't known isn't known either)
      const f = this.follow.get(d), [p, by] = this._apart(() => this._followed(d, f, id)), out = await p;
      if (out) await this.setState(d, out[0], out[1], lid, false, id, by.size ? { vague: ['', '*'], silent: true } : this.vague.has(d) ? { sure: true } : null);
      else if (by.size) this._blur(d, ['', '*'], lid, true);
    }
  },
  // every followed helper worked out from scratch and set as it is, with nothing told (a home set up from nothing:
  // the differential test)
  async followAll() {
    for (const [, f] of this.follow) f.mem = {};
    const limit = this.follow.size + 1;
    let moved = [];
    for (let pass = 0; pass < limit; pass++) {
      const now = [];
      for (const [id, f] of this.follow) {
        // after the first pass a min/max helper hears what moved, as its state listener would: it keeps what it read
        // (0.16.2: asked with nothing moved, it answered from the first pass, so one fed by another helper never caught up)
        let out = null;
        if (pass && f.rule.kind === 'min_max') {
          for (const x of moved) if (toList(f.rule.entities).map(String).includes(x)) out = (await this._followed(id, f, x)) || out;
        } else out = await this._followed(id, f, null);
        if (!out) continue;
        const old = this.get(id), A = Object.assign({}, old ? old.attributes : {}, out[1]);
        if (old && old.state === out[0] && canon(A) === canon(old.attributes || {})) continue;
        this.changed.set(id, { state: out[0], attributes: A, last_changed: this.iso(), last_updated: this.iso() });
        now.push(id);
      }
      if (!now.length) break;
      moved = now;
    }
  },
  // the waits listening now; later, those of them still waiting
  _listening() { const ws = [...this.waiters]; return () => ws.filter((w) => this.waiters.has(w)); },
};
