// The sandbox: what a trigger's config asks about, read for what could be tried (engine_you.js): whom it is for, its limits, when a time comes.
// Methods of class Sandbox (engine.js), which this is mixed into. Whether one fires is Home Assistant's to say, on the bench: nothing here is asked that.
import { EXACT_RE, toList } from '../constants.js';
import { SBX_ETRIG, SBX_ETRIG_OWN } from './devices.js';
import { durMs, haAtLeast, localOn, nextLocal, numBack, numSteps, numWhole, parseHMS } from './values.js';

export const engineTriggers = {
  // ---- zones: a person or tracker is in one when its state is the zone's name ("home" for zone.home)
  _zoneName(z) {
    if (z == null) return null;
    const id = String(z);
    if (id === 'zone.home') return 'home';
    const s = this.shown(id);
    return s && s.attributes && s.attributes.friendly_name ? String(s.attributes.friendly_name) : id.split('.')[1];
  },
  // ---- the sun: sun.sun follows the sandbox clock (its next rising and setting, a day apart after that), and sun
  // triggers fire at sunrise or sunset plus their offset
  _sunAt(ev, from) {
    const s = this.shown('sun.sun'), A = (s && s.attributes) || {}, base = Date.parse(ev === 'sunset' ? A.next_setting : A.next_rising);
    if (!isFinite(base)) return null;
    let at = base;
    while (at > from + 86400000) at -= 86400000;
    while (at <= from) at += 86400000;
    return at;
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
    // (0.39.0b13) one that is only ever about one entity (the sun's elevation) has no target to say
    const tg = spec.only ? { entity_id: spec.only } : t.target || {}, out = new Set(), direct = new Set();
    toList(tg.entity_id).forEach((x) => { if (typeof x === 'string' && EXACT_RE.test(x)) { out.add(x); direct.add(x); } });
    ['area_id', 'floor_id', 'label_id', 'device_id'].forEach((k) => toList(tg[k]).forEach((x) => {
      if (typeof x === 'string' && this.o.resolve) this.o.resolve((k === 'device_id' ? 'device' : k.slice(0, -3)) + ':' + x).forEach((e) => out.add(e));
    }));
    this._excludeSet(tg.exclude).forEach((e) => out.delete(e));
    return [...out].filter((id) => {
      const ds = spec.d[id.split('.')[0]];
      if (!ds || (ds.since && !haAtLeast(this.o.haVersion, ds.since))) return false;
      if (direct.has(id) || !ds.dc) return true;
      const st = this.shown(id);
      return !!st && ds.dc.includes(st.attributes.device_class);
    });
  },
  // a limit written in a config: a number, or an entity's
  _limit(x) {
    if (x == null) return null;
    if (typeof x === 'number') return x;
    if (EXACT_RE.test(String(x))) { const s = this.shown(String(x)); return s ? numWhole(s.state) : null; }
    return numWhole(x);
  },
  // ---- a trigger on a number: one reading of each number that goes into it, whoever asks (0.39.0b13). Whether it fires, whether it
  // changed, what its limit is, and what Explore tries were each told apart, and each forgot something: a unit, a scale, a limit that is
  // an entity's. Everything is compared as Home Assistant compares it: in the trigger's own unit (spec.u, the steps of Home Assistant's
  // converters in their order; spec.vu, the one unit it takes), at its own scale (spec.as, a light's brightness in percent)
  // The unit an entity's number is in: from its own attribute for a thermostat's (from 2026.12; before, Home Assistant's own unit, which is
  // what the number is taken to be in)
  _eUnitOf(spec, id, st) {
    const A = (st && st.attributes) || {}, ds = spec.d[id.split('.')[0]] || {};
    return ds.ua ? A[ds.ua] : A.unit_of_measurement;
  },
  // what turns the entity's number into the one compared; null: Home Assistant doesn't compare one in that unit
  _eSteps(spec, id, st) {
    const ds = spec.d[id.split('.')[0]] || {}, unit = this._eUnitOf(spec, id, st);
    if (spec.u) { const u = spec.u[unit]; return u || (ds.ua && unit == null && !haAtLeast(this.o.haVersion, '2026.12') ? [] : null); }
    return spec.vu && !ds.attr && unit !== spec.vu ? null : spec.as || [];
  },
  // a limit, as it compares it: { n, from, unit, own, why }. from: the entity it is of; own: its number as written there; why it can't be
  // told: gone (no such entity), nan (no number), unit (one it isn't compared in)
  _eLim(spec, c) {
    if (c == null) return { n: null, why: 'nan' };
    if (typeof c !== 'object') { const n = numWhole(c); return { n, own: n, unit: spec.vu || null, why: n == null ? 'nan' : null }; }
    const by = c.number == null && c.entity ? String(c.entity) : null, st = by ? this.shown(by) : null, own = by ? (st ? numWhole(st.state) : null) : numWhole(c.number);
    const unit = by ? ((st && st.attributes) || {}).unit_of_measurement : c.unit_of_measurement || spec.vu, out = { n: null, from: by, own, unit: unit == null ? null : unit };
    if (by && !st) return Object.assign(out, { why: 'gone' });
    if (own == null) return Object.assign(out, { why: 'nan' });
    const how = spec.u ? spec.u[unit] || (!by && unit == null ? [] : null) : by && spec.vu && unit !== spec.vu ? null : [];
    return how ? Object.assign(out, { n: numSteps(own, how), why: null }) : Object.assign(out, { why: 'unit' });
  },
  // a number as compared, as the entity would have it: 50 °C is 122 for one in °F, 50 % of a light's brightness 127.5
  _eOwn(spec, id, st, n) {
    const how = this._eSteps(spec, id, st);
    return n == null || !how ? null : how.length ? Number(numBack(n, how).toPrecision(10)) : n;
  },
  // its limits: { above, below } (between and outside have both)
  _eLims(spec, t) {
    const th = (t.options || {}).threshold || {}, two = th.type === 'between' || th.type === 'outside';
    return { above: two ? this._eLim(spec, th.value_min) : th.type === 'above' ? this._eLim(spec, th.value) : null, below: two ? this._eLim(spec, th.value_max) : th.type === 'below' ? this._eLim(spec, th.value) : null };
  },
  // time triggers: the next time each `at` comes round, on the sandbox clock
  _timeAt(at, from) {
    const off = typeof at === 'object' && at && at.offset != null ? (durMs(at.offset) || 0) : 0;
    const ref = typeof at === 'object' && at ? at.entity_id : at;
    if (EXACT_RE.test(String(ref))) {
      const s = this.shown(String(ref));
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
};
