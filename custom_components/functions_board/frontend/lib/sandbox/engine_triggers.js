// The sandbox's engine: triggers that aren't a plain state: zones, the sun, per-entity triggers, templates, times.
// Methods of class Sandbox (engine.js), which this is mixed into: "this" is the engine.
import { EXACT_RE, TPL_RE, canon, toList } from '../constants.js';
import { T } from '../i18n.js';
import { SBX_ETRIG, SBX_ETRIG_OWN, SBX_HOLD_MS, sbxTo } from './devices.js';
import { WD, asBool, durMs, fmtDur, haAtLeast, localOn, nextLocal, parseHMS, tzParts } from './values.js';

export const engineTriggers = {
  // ---- zones: a person or tracker is in one when its state is the zone's name ("home" for zone.home)
  _zoneName(z) {
    if (z == null) return null;
    const id = String(z);
    if (id === 'zone.home') return 'home';
    const s = this.get(id);
    return s && s.attributes && s.attributes.friendly_name ? String(s.attributes.friendly_name) : id.split('.')[1];
  },
  _zoneHit(t, id, old, nu) {
    if (!toList(t.entity_id).includes(id)) return false;
    const name = this._zoneName(t.zone), was = !!old && old.state === name, is = !!nu && nu.state === name;
    return (t.event || 'enter') === 'leave' ? was && !is : !was && is;
  },
  // ---- the sun: sun.sun follows the sandbox clock (its next rising and setting, a day apart after that), and sun
  // triggers fire at sunrise or sunset plus their offset
  _sunAt(ev, from) {
    const s = this.get('sun.sun'), A = (s && s.attributes) || {}, base = Date.parse(ev === 'sunset' ? A.next_setting : A.next_rising);
    if (!isFinite(base)) return null;
    let at = base;
    while (at > from + 86400000) at -= 86400000;
    while (at <= from) at += 86400000;
    return at;
  },
  _armSun(it, t, i) {
    if (t.enabled === false || this._plat(t) !== 'sun') return;
    const key = 'sun:' + it.id + '#' + i, ev = t.event === 'sunset' ? 'sunset' : 'sunrise', off = durMs(t.offset) || 0;
    this.timers.filter((x) => x.slot === key).forEach((x) => this._drop(x));
    const base = this._sunAt(ev, this.now - off);
    if (base == null) return;
    this._at(base + off, () => {
      if (this._on(it)) this._task(() => this._fire(it, i, { platform: 'sun', event: ev, offset: t.offset != null ? t.offset : 0 }, null));
      this._armSun(it, t, i);
    }, null, T('sbx_sun_label', { name: this._name(it.id), ev: (ev === 'sunset' ? T('sbx_sunset') : T('sbx_sunrise')) }), it.id).slot = key;
  },
  // sun.sun is moved at sunrise and sunset only when something here reads it (an automation, a script or a helper
  // that follows it): otherwise every day would add two changes nothing hears (0.11.3)
  _readsSun() {
    const has = (x) => { try { return JSON.stringify(x).includes('sun.sun'); } catch (e) { return false; } };
    return [...this.items.values()].some((it) => has(it.cfg)) || [...this.follow.values()].some((f) => toList(f.reads).includes('sun.sun') || has(f.rule));
  },
  _armSunState() {
    if (!this.get('sun.sun') || !this._readsSun()) return;
    this.timers.filter((x) => x.slot === 'sun:state').forEach((x) => this._drop(x));
    const r = this._sunAt('sunrise', this.now), st = this._sunAt('sunset', this.now);
    if (r == null || st == null) return;
    const up = r < st, at = Math.min(r, st);
    this._at(at, () => this._task(async () => {
      const nr = this._sunAt('sunrise', at), ns = this._sunAt('sunset', at);
      await this.setState('sun.sun', up ? 'above_horizon' : 'below_horizon', Object.assign({ rising: up }, nr ? { next_rising: this.iso(nr) } : {}, ns ? { next_setting: this.iso(ns) } : {}), null);
      this._armSunState();
    }), null, (up ? T('sbx_sunrise') : T('sbx_sunset')), 'sun.sun').slot = 'sun:state';
  },
  // today's sunrise or sunset on the sandbox clock (the one on its local date)
  _sunToday(ev) {
    const at = this._sunAt(ev, this.now - 86400000);
    if (at == null) return null;
    const day = (ms) => { const p = tzParts(ms, this.tz); return p.y * 10000 + p.mo * 100 + p.d; };
    let x = at;
    while (day(x) > day(this.now)) x -= 86400000;
    while (day(x) < day(this.now)) x += 86400000;
    return x;
  },
  // ---- Home Assistant's per-entity triggers, by the rules of its trigger classes
  _espec(p) {
    const spec = typeof p === 'string' ? SBX_ETRIG_OWN[p] || SBX_ETRIG[p] || null : null;
    return spec && spec.since && !haAtLeast(this.o.haVersion, spec.since) ? null : spec;
  },
  _excludeSet(ex) {
    const drop = new Set();
    if (!ex || typeof ex !== 'object') return drop;
    toList(ex.entity_id).forEach((x) => { if (typeof x === 'string') x.split(',').map((s) => s.trim()).filter((s) => EXACT_RE.test(s)).forEach((s) => drop.add(s)); });
    ['area_id', 'floor_id', 'label_id', 'device_id'].forEach((k) => toList(ex[k]).forEach((x) => {
      if (typeof x === 'string' && this.o.resolve) this.o.resolve((k === 'device_id' ? 'device' : k.slice(0, -3)) + ':' + x).forEach((e) => drop.add(e));
    }));
    return drop;
  },
  _etargets(t, spec) {
    const tg = t.target || {}, out = new Set(), direct = new Set();
    toList(tg.entity_id).forEach((x) => { if (typeof x === 'string' && EXACT_RE.test(x)) { out.add(x); direct.add(x); } });
    ['area_id', 'floor_id', 'label_id', 'device_id'].forEach((k) => toList(tg[k]).forEach((x) => {
      if (typeof x === 'string' && this.o.resolve) this.o.resolve((k === 'device_id' ? 'device' : k.slice(0, -3)) + ':' + x).forEach((e) => out.add(e));
    }));
    this._excludeSet(tg.exclude).forEach((e) => out.delete(e));
    return [...out].filter((id) => {
      const ds = spec.d[id.split('.')[0]];
      if (!ds || (ds.since && !haAtLeast(this.o.haVersion, ds.since))) return false;
      if (direct.has(id) || !ds.dc) return true;
      const st = this.get(id);
      return !!st && ds.dc.includes(st.attributes.device_class);
    });
  },
  _eval(spec, id, st) {
    if (!st) return undefined;
    const ds = spec.d[id.split('.')[0]] || {};
    if (!ds.attr) return st.state;
    const v = st.attributes[ds.attr];
    if (v == null && ds.attr === 'is_closed') return st.state === 'closed' ? true : ['open', 'opening', 'closing'].includes(st.state) ? false : null;
    return v;
  },
  // (0.39.0b12) a number in the unit the trigger compares in, for one that has one (spec.u: from Home Assistant's own converters): 105 °F
  // isn't above 50 °C. null: in a unit it can't be compared by. An entity that doesn't say its unit is taken as it is
  _eIn(spec, n, unit) { const u = spec && spec.u, c = u && unit != null ? u[unit] : null; return n == null || !u || unit == null ? n : c ? n * c[0] + c[1] : null; },
  _eUnit(st) { const A = (st && st.attributes) || {}; return A.temperature_unit != null ? A.temperature_unit : A.unit_of_measurement; },
  _eThr(t, v, spec) {
    if (v == null || !isFinite(v)) return false;
    const th = (t.options || {}).threshold || {}, type = th.type || 'any';
    const lim = (c) => (c == null ? null : typeof c === 'number' ? c : c.number != null ? this._eIn(spec, parseFloat(c.number), c.unit_of_measurement) : c.entity ? this._eIn(spec, this._limit(c.entity), this._eUnit(this.get(c.entity))) : null);
    if (type === 'any') return true;
    if (type === 'above') { const l = lim(th.value); return l != null && v > l; }
    if (type === 'below') { const l = lim(th.value); return l != null && v < l; }
    const a = lim(th.value_min), b = lim(th.value_max);
    if (a == null || b == null) return false;
    const btw = a <= v && v <= b;
    return type === 'between' ? btw : !btw;
  },
  _eValid(spec, t, id, st) {
    if (!st) return false;
    const v = this._eval(spec, id, st), has = (l, x) => toList(l).some((y) => y === x || String(y) === String(x));
    switch (spec.k) {
      case 'target': case 'transition': return has(sbxTo(spec, t), v);
      case 'origin': return String(v) !== String(toList(spec.from)[0]);
      case 'stateless':
        if (spec.btn) return this._btnValid(spec, t, id, st);
        if (spec.evt === 'options') return has((t.options || {}).event_type, st.attributes.event_type);
        return Array.isArray(spec.evt) ? spec.evt.includes(st.attributes.event_type) : true;
      case 'num_changed': case 'num_crossed': { const n = parseFloat(v); return this._eThr(t, isFinite(n) ? this._eIn(spec, n, this._eUnit(st)) : null, spec); }
      case 'cover': { const ds = spec.d[id.split('.')[0]] || {}; return v === ds.tv || String(v) === String(ds.tv); }
      case 'counter': {
        const n = parseFloat(st.state), A = st.attributes || {};
        if (spec.op === 'max') return n === parseFloat(A.maximum);
        if (spec.op === 'min') return n === parseFloat(A.minimum);
        if (spec.op === 'reset') return n === parseFloat(A.initial == null ? 0 : A.initial);
        return true;
      }
      default: return true;
    }
  },
  // 2026.12's button triggers on this state (ButtonPressedTrigger, ButtonHeldTrigger, ButtonHoldEndedTrigger)
  _btnValid(spec, t, id, st) {
    const A = st.attributes || {}, types = toList(A.event_types).map(String), first = (c) => c.find((x) => types.includes(x)) || null;
    if (spec.btn === 'pressed') {
      const o = t.options || {}, pc = o.press_count == null ? 1 : parseInt(o.press_count, 10) || 1;
      if (!id.startsWith('event.')) return pc === 1;
      const want = first(pc === 1 ? ['single_press', 'press_end', 'press_start'] : ['multi_press']);
      return !!want && A.event_type === want && (pc === 1 || Number(A.press_count) === pc);
    }
    if (spec.btn === 'held') { const want = first(['long_press_start', 'long_press_end']); return !!want && A.event_type === want; }
    return types.includes('long_press_start') && types.includes('long_press_end') && A.event_type === 'long_press_end';
  },
  // a hold's repeats end at the entity's next event or when it goes away (an attribute-only update doesn't)
  _heldStop(it, i, id, old, nu) {
    if (old && nu && old.state === nu.state) return;
    const k = it.id + '#' + i + '#held#' + id, p = this.pend.get(k);
    if (p) { this._drop(p.timer); this.pend.delete(k); }
  },
  // button.held fired: run now (repeat_count 0), and again every options.interval while held, while under 30 s
  async _held(it, i, t, id, old, nu, lid) {
    const vars = (n) => ({ platform: 'button.held', entity_id: id, from_state: old ? this.obj0(id, old) : null, to_state: this.obj0(id, nu), repeat_count: n });
    const iv = durMs((t.options || {}).interval), types = toList((nu.attributes || {}).event_types);
    const k = it.id + '#' + i + '#held#' + id, since = this.now;
    if (iv != null && iv > 0 && iv < SBX_HOLD_MS && types.includes('long_press_start') && types.includes('long_press_end')) {
      const arm = (n) => {
        if (this.now - since + iv >= SBX_HOLD_MS) return;
        const timer = this._at(this.now + iv, () => {
          this.pend.delete(k);
          if (this.now - since >= SBX_HOLD_MS || !this._on(it)) return;
          arm(n + 1);
          this._task(() => this._fire(it, i, vars(n), lid));
        }, null, T('sbx_held_label', { name: this._name(it.id), d: fmtDur(iv) }), it.id);
        this.pend.set(k, { id: null, timer, still: async () => true });
      };
      arm(1);
    }
    await this._fire(it, i, vars(0), lid);
  },
  _eTrans(spec, t, id, old, nu) {
    if (!old || !nu || ['unavailable', 'unknown'].includes(nu.state)) return false;
    if ((spec.k === 'stateless' ? ['unavailable'] : ['unavailable', 'unknown']).includes(old.state)) return false;
    const a = this._eval(spec, id, old), b = this._eval(spec, id, nu), same = canon(a) === canon(b), has = (l, x) => toList(l).some((y) => String(y) === String(x));
    switch (spec.k) {
      case 'target': return !same && !has(sbxTo(spec, t), a);
      case 'transition': return !same && has(spec.from, a);
      case 'origin': { const f = String(toList(spec.from)[0]); return String(a) === f && String(b) !== f; }
      case 'stateless': case 'changed': return old.state !== nu.state;
      case 'num_changed': return !same;
      case 'num_crossed': return !this._eValid(spec, t, id, old);
      case 'cover': return a != null && !same;
      case 'counter': {
        const x = parseFloat(old.state), y = parseFloat(nu.state);
        if (!isFinite(x) || !isFinite(y)) return false;
        return spec.op === 'up' ? y > x : spec.op === 'down' ? y < x : x !== y;
      }
      default: return false;
    }
  },
  // does this change fire this per-entity trigger, by its behavior (each, first, all)
  _eFires(spec, t, id, old, nu) {
    const ents = this._etargets(t, spec);
    if (!ents.includes(id) || !this._eTrans(spec, t, id, old, nu) || !this._eValid(spec, t, id, nu)) return false;
    const beh = (t.options || {}).behavior || 'each';
    const others = ents.filter((e) => e !== id).map((e) => [e, this.get(e)]).filter(([, st]) => st && !['unavailable', 'unknown'].includes(st.state));
    if (beh === 'first' || beh === 'any_first') return !others.some(([e, st]) => this._eValid(spec, t, e, st));
    if (beh === 'all' || beh === 'last') return others.every(([e, st]) => this._eValid(spec, t, e, st));
    return true;
  },
  obj0(id, s) { return { entity_id: id, state: s.state, attributes: s.attributes, last_changed: s.last_changed, last_updated: s.last_updated }; },
  // does a template read this entity (or read states broadly, so it might)
  _reads(tpl, id) { const s = String(tpl || ''); return s.includes(id) || /\bexpand\b|states\s*[|[]|states\.[a-z_]+\s*[|)]|\bstates\.[a-z_]+\s*$/.test(s); },
  async _forMs(f, run) {
    if (f == null) return null;
    let ms = durMs(f);
    if (ms == null && typeof f === 'string' && TPL_RE.test(f)) { const r = await this.o.tpl(f, this._vars(run), this); ms = r.ok ? durMs(r.value) : null; }
    if (ms == null && typeof f === 'object') ms = durMs(await this._render(f, run));
    return ms;
  },
  async _fireFor(it, i, t, vars, lid, id, still) {
    const key = it.id + '#' + i + '#' + id;
    const old = this.pend.get(key);
    if (old) { this._drop(old.timer); this.pend.delete(key); }
    if (t.for == null) { await this._fire(it, i, vars, lid); return; }
    let ms = await this._forMs(t.for, null);
    if (ms == null) ms = 0;
    vars.for = fmtDur(ms);
    const timer = this._at(this.now + ms, () => { this.pend.delete(key); if (!this._on(it)) return; this._task(() => this._fire(it, i, vars, lid)); }, null, T('sbx_for_label', { name: this._name(it.id), d: fmtDur(ms) }), it.id);
    this.pend.set(key, { id, timer, still });
  },
  async _tplTrig(it, i, t, lid) {
    const k = it.id + '#' + i, r = await this.o.tpl(String(t.value_template), this._vars(null), this);
    const v = r.ok ? asBool(r.value) : null, was = this.tplLast.get(k), pk = 'tpl:' + k;
    this.tplLast.set(k, v);
    // with for:, it must stay true that long; false again lets the wait go
    if (v !== true) { const p = this.pend.get(pk); if (p) { this._drop(p.timer); this.pend.delete(pk); } return; }
    if (was !== false) return;
    const vars = { platform: 'template', entity_id: null };
    const ms = t.for != null ? await this._forMs(t.for, null) : null;
    if (ms == null || ms <= 0) { await this._fire(it, i, vars, lid, r.partly); return; }
    vars.for = fmtDur(ms);
    const timer = this._at(this.now + ms, () => { this.pend.delete(pk); if (!this._on(it)) return; this._task(() => this._fire(it, i, vars, lid, r.partly)); }, null, T('sbx_for_label', { name: this._name(it.id), d: fmtDur(ms) }), it.id);
    this.pend.set(pk, { id: null, timer, still: async () => true });
  },
  async _timeTemplates() {
    for (const it of this.items.values()) {
      if (it.kind !== 'automation' || !this._on(it)) continue;
      const ts = this._trigs(it);
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (t.enabled !== false && this._plat(t) === 'template' && /\b(now|utcnow|today_at)\s*\(/.test(String(t.value_template))) await this._tplTrig(it, i, t, null);
      }
    }
  },
  // time triggers: the next time each `at` comes round, on the sandbox clock
  _timeAt(at, from) {
    const off = typeof at === 'object' && at && at.offset != null ? (durMs(at.offset) || 0) : 0;
    const ref = typeof at === 'object' && at ? at.entity_id : at;
    if (EXACT_RE.test(String(ref))) {
      const s = this.get(String(ref));
      if (!s) return null;
      if (String(ref).startsWith('input_datetime.')) {
        const A = s.attributes || {};
        // (rc21) a date is a day in the home's zone, not the browser's, and one with no time is that day's midnight
        // (Home Assistant's time trigger): read by the browser, a helper set for 09:00 was hours off or already past
        if (A.has_date) {
          const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s.state));
          if (!m) return null;
          const ms = localOn(+m[1], +m[2], +m[3], A.has_time === false ? [0, 0, 0] : [+(m[4] || 0), +(m[5] || 0), +(m[6] || 0)], this.tz) + off;
          return isFinite(ms) && ms > from ? ms : null;
        }
        if (A.has_time === false) return null;
        const hms = parseHMS(s.state);
        return hms ? nextLocal(from, hms, this.tz, off) : null;
      }
      const ms = Date.parse(s.state) + off;
      return isFinite(ms) && ms > from ? ms : null;
    }
    const hms = parseHMS(ref);
    return hms ? nextLocal(from, hms, this.tz, off) : null;
  },
  _armTime(it, t, i) {
    const p = this._plat(t);
    if (t.enabled === false || (p !== 'time' && p !== 'time_pattern')) return;
    const key = 'time:' + it.id + '#' + i;
    this.timers.filter((x) => x.slot === key).forEach((x) => this._drop(x));
    let at = null, label = '', src = null;
    if (p === 'time') {
      toList(t.at).forEach((a) => {
        const eid = typeof a === 'object' && a ? a.entity_id : (EXACT_RE.test(String(a)) ? String(a) : null);
        const x = this._timeAt(a, this.now);
        if (x != null && (at == null || x < at)) { at = x; src = eid && EXACT_RE.test(String(eid)) ? String(eid) : null; }
      });
      label = T('sbx_time_label', { name: this._name(it.id) });
    } else { at = this._patternNext(t, this.now); label = T('sbx_pattern_label', { name: this._name(it.id) }); }
    if (at == null) return;
    this._at(at, () => {
      const wd = t.weekday ? toList(t.weekday) : null, ok = !wd || wd.includes(WD[tzParts(this.now, this.tz).wd]);
      if (ok && this._on(it)) this._task(() => this._fire(it, i, { platform: p, now: this.iso() }, null, null, src));
      this._armTime(it, t, i);
    }, null, label, it.id).slot = key;
  },
  _patternNext(t, from) {
    const f = (v, dflt) => {
      if (v == null) v = dflt;
      const s = String(v).trim();
      if (s === '*') return () => true;
      const m = /^\/(\d+)$/.exec(s);
      // (0.38.0rc20) every 0 is never (Home Assistant refuses it): said as that, not asked of every second
      if (m) return +m[1] > 0 ? (n) => n % (+m[1]) === 0 : null;
      return (n) => n === +s;
    };
    let { hours: h, minutes: mi, seconds: s } = t;
    if (mi == null && h != null) mi = 0;
    if (s == null && mi != null) s = 0;
    const H = f(h, '*'), M = f(mi, '*'), S = f(s, '*');
    if (!H || !M || !S) return null;
    // (rc20) a pattern comes round within a day (25 hours when the clocks go back); one that hasn't by two days
    // never will (an hour of 25, a minute of 60), and isn't looked for through 200,000 more hours
    const until = from + 49 * 3600000;
    // second by second as time passes, each read on the home's clock, as Home Assistant's time pattern matches it: a time
    // of day the clocks skip when they go forward never comes, and one they repeat when they go back comes twice
    // (0.16.2: 0.14 counted on the clock's face, so the hour that repeats in autumn went by without a run)
    let u = Math.floor(from / 1000) * 1000 + 1000;
    for (let i = 0; i < 200000 && u <= until; i++, u += 1000) {
      const p = tzParts(u, this.tz);
      if (!H(p.h)) { u += (3599 - p.mi * 60 - p.s) * 1000; continue; }
      if (!M(p.mi)) { u += (59 - p.s) * 1000; continue; }
      if (S(p.s)) return u;
    }
    return null;
  },
};
