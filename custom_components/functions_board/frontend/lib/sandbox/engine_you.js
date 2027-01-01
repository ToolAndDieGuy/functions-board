// The sandbox: what the person does (set, send, press, run, call), as the bench is told it; and what they could do, read from the configs.
// Methods of class Sandbox (engine.js), which this is mixed into.
import { ENTITY_RE, EXACT_RE, SBX_PRESS, TPL_RE, shorten, toList } from '../constants.js';
import { T } from '../i18n.js';
import { SBX_DEV_IDENT, SBX_DEV_SKIP, SBX_PLATS, sbxDevCond, sbxPressKey, sbxSay, sbxTo, sbxZwId, sbxZwInt } from './devices.js';
import { sbxPayloadFor } from './feeds.js';
import { numSteps, sbxAnyOf, sbxFieldsOf, sbxOtherOf, sbxPairOf, sbxStep, sbxTplNums, sbxTplStates } from './values.js';

// what a state trigger with nothing named hears as a press (its state is when that was)
const SBX_PRESSED = /^(input_button|button|event)\./;

export const engineYou = {
  // ---- what the person does: each a step of the scenario, played by the bench
  // a step as a check keeps it, as the bench is told it
  raw(s) {
    switch (s.op) {
      // (press: what is pressed has the time it was pressed as its state)
      case 'set': return { do: 'set', id: s.id, state: s.state == null ? null : String(s.state), attrs: s.attrs || {}, whole: !!s.whole, press: !!s.press, ...(s.whole ? { recorded: true, whose: s.whose == null ? null : s.whose } : {}) };
      case 'event': return { do: 'event', type: s.type, data: s.data || {} };
      case 'mqtt': return { do: 'mqtt', topic: s.topic, payload: s.payload == null ? '' : s.payload };
      case 'run': return { do: 'run', id: s.id, conds: !!s.conds, trigger: s.ti == null ? null : s.ti, vars: s.vars || {}, unsaid: !!s.unsaid };
      case 'advance': return { do: 'advance', ms: Math.max(0, s.ms) };
      case 'press': { let pick = null; try { pick = JSON.parse(s.key); } catch (e) { pick = null; } return { do: 'press', pick: pick && typeof pick === 'object' ? pick : {} }; }
      case 'zwave': return { do: 'zwave', dev: s.dev, id: s.id, raw: s.value };
      case 'ha': return { do: 'ha', event: s.event };
      case 'webhook': return { do: 'webhook', id: s.id, body: s.data && typeof s.data === 'object' ? s.data : {}, method: s.method || 'POST', query: s.query || {} };
      case 'tag': return { do: 'tag', tag: s.tag, device: s.device || null };
      case 'calendar': return { do: 'calendar', id: s.id, event: s.event, summary: s.summary || T('sbx_cal_summary') };
      case 'say': return { do: 'say', text: s.text };
      case 'look': return { do: 'look', id: s.id == null ? null : s.id };
      case 'behave': return { do: 'behave', id: s.id, how: s.how || 'ok', ms: Math.max(0, +s.ms || 0) };
      default: return { do: 'next' };
    }
  },
  // whether any config here names this text (an event's type, say). Read once for each
  named(text) {
    const m = this._names || (this._names = new Map());
    if (!m.has(text)) m.set(text, [...this.items.values()].some((it) => JSON.stringify(it.cfg || null).includes(text)));
    return m.get(text);
  },
  // (0.39.2) several steps, one after the other, as they are kept: asked for at once. Asked one at a time, a recorded day was a question over the network
  // for every change in it, each with all the steps before it
  doAll(list) {
    list.forEach((s) => { if (s.op === 'behave') { if (!s.how || s.how === 'ok') this.behave.delete(s.id); else this.behave.set(s.id, { how: s.how, ms: Math.max(0, +s.ms || 0) }); } });
    return list.length ? this._do(list.map((s) => this.raw(s.press && s.state != null ? Object.assign({}, s, { press: false }) : s))) : this.settle();
  },
  // whole (0.37.2, N11): the state as recorded, all of it: its attributes are those given (none: none), where a change made by hand keeps the
  // ones it doesn't name
  userSet(id, state, attrs, whole, whose) { return this._do(this.raw({ op: 'set', id, state, attrs, whole, whose })); },
  userEvent(type, data) { return this._do(this.raw({ op: 'event', type, data })); },
  userMqtt(topic, payload) { return this._do(this.raw({ op: 'mqtt', topic, payload })); },
  // run it as if one of its triggers fired (ti), or with none
  // vars: what it is handed; unsaid: that isn't known (checks.js)
  userRun(id, conds, ti, vars, unsaid) { return this._do(this.raw({ op: 'run', id, conds, ti, vars, unsaid })); },
  userHA(event) { return this._do(this.raw({ op: 'ha', event })); },
  userWebhook(id, data, method, query) { return this._do(this.raw({ op: 'webhook', id, data, method, query })); },
  userTag(tag, device) { return this._do(this.raw({ op: 'tag', tag, device })); },
  userCalendar(id, event, summary) { return this._do(this.raw({ op: 'calendar', id, event, summary })); },
  userSay(text) { return this._do(this.raw({ op: 'say', text })); },
  // an integration's own device trigger (a ZHA or Z-Wave button, a Hue remote), or any trigger the sandbox has no way to see coming: every
  // trigger that is it is started, as it's configured
  userPress(key) { return this._do(this.raw({ op: 'press', key })); },
  // a value reported by a Z-Wave node, as Home Assistant hears it
  userZwave(dev, id, value) { return this._do(this.raw({ op: 'zwave', dev, id, value })); },
  // a service called by you (a kept test button, say)
  userCall(svc, data, ids) { return this._do({ do: 'call', svc, data: data || {}, ids: toList(ids) }); },
  _zwName(dev, v) { return `${this._name('device:' + dev)}: ${v.label || v.property_key_name || v.property_name || v.property}${v.endpoint ? ' (' + T('sbx_zw_ep', { n: v.endpoint }) + ')' : ''}`; },
  _pressText(t) {
    if (this._plat(t) === 'device') {
      // the choices it's set to: named by the device's list when the board has it, else as they're set (a Z-Wave
      // Notification's type and event)
      const more = (this.o.pressMore ? this.o.pressMore(t) : '') || Object.entries(t).filter(([k, v]) => !SBX_DEV_SKIP.has(k) && k[0] !== '_' && !SBX_DEV_IDENT.has(k) && v != null && typeof v !== 'object').map(([k, v]) => `${k.replace(/\.$/, '')} ${v}`).join(', ');
      const what = [t.type, t.subtype].filter((x) => x != null && x !== '').map((x, i) => (i === 0 ? String(x).split('.').pop() : String(x)).replace(/_/g, ' ')).concat(more ? [more] : []).join(' · ');
      return `${t.device_id ? this._name('device:' + t.device_id) : t.domain}: ${what || t.domain}`;
    }
    const rest = Object.entries(t).filter(([k, v]) => !SBX_DEV_SKIP.has(k) && v != null && typeof v !== 'object').map(([k, v]) => `${k} ${v}`).join(', ');
    return shorten(`${this._plat(t)}${rest ? ': ' + rest : ''}`, 90);
  },
  // ---- what the person can do to start the function's automations or change what they check (0.11.1): every
  // entity (or attribute of one) a trigger, a wait or a condition reads, with the values that matter to it (the
  // states it starts on, a number either side of each threshold, a zone, a press); the integrations' own device
  // triggers to press; webhooks, tags, calendars, Assist sentences, and Home Assistant starting or stopping
  _walk(it, onTrig, onCond) {
    // (0.39.0b12) a condition that is only a template is one, and so is what a wait_template waits for
    const tpl = (c) => { if (TPL_RE.test(c)) onCond({ condition: 'template', value_template: c }); };
    const conds = (x) => toList(x).forEach((c) => {
      if (typeof c === 'string') { tpl(c); return; }
      if (!c || typeof c !== 'object') return;
      if (Array.isArray(c)) { conds(c); return; }
      onCond(c.condition === 'device' ? sbxDevCond(c, this.o.entityOf) || c : c);
      ['conditions', 'and', 'or', 'not'].forEach((k) => { if (c[k] && typeof c[k] === 'object') conds(c[k]); });
    });
    const acts = (x) => toList(x).forEach((a) => {
      if (typeof a === 'string') { tpl(a); return; }
      if (!a || typeof a !== 'object') return;
      if (Array.isArray(a)) { acts(a); return; }
      if (typeof a.condition === 'string' || a.and || a.or || a.not) conds(a);
      if (typeof a.wait_template === 'string') tpl(a.wait_template);
      if (a.wait_for_trigger) this._asTrigs(a.wait_for_trigger).forEach((t) => onTrig(t, true));
      if (a.choose) toList(a.choose).forEach((o) => { if (o) { conds(o.conditions); acts(o.sequence); } });
      if (a.default) acts(a.default);
      if (a.if) { conds(a.if); acts(a.then); acts(a.else); }
      if (a.repeat) { conds(a.repeat.while); conds(a.repeat.until); acts(a.repeat.sequence); }
      if (a.sequence) acts(a.sequence);
      if (a.parallel) toList(a.parallel).forEach((b) => acts(b && b.sequence !== undefined ? b.sequence : b));
    });
    if (it.kind === 'automation') {
      this._trigs(it).forEach((t) => onTrig(t, false));
      conds(it.cfg.conditions != null ? it.cfg.conditions : it.cfg.condition);
      acts(it.cfg.actions != null ? it.cfg.actions : it.cfg.action);
    } else acts(it.cfg.sequence);
  },
  // (nothing goes by what is read for this)
  inputs() { this.unheard++; try { return this._inputs(); } finally { this.unheard--; } },
  _inputs() {
    const ents = new Map(), presses = new Map(), hooks = new Map(), tags = new Set(), cals = new Map(), says = new Map(), ha = new Set(), zw = new Map(), events = new Map(), mqtt = new Map(), runs = [], whole = [];
    const slot = (id, attr) => {
      if (typeof id !== 'string' || !EXACT_RE.test(id)) return null;
      const k = id + '|' + (attr || '');
      if (!ents.has(k)) ents.set(k, { id, attr: attr || null, vals: [] });
      return ents.get(k);
    };
    const add = (id, attr, v, why) => {
      const x = slot(id, attr);
      if (!x || v == null || (typeof v === 'object')) return;
      const sv = String(v);
      if (TPL_RE.test(sv) || x.vals.some((y) => y.v === sv)) return;
      x.vals.push({ v: sv, why });
    };
    // (0.39.0b13) either side of a limit, and at it. Which values those are is told with what the limit is, and why it can't be told
    // (lims: what a search tried against it, and what it lacked; unfit: the entity's own unit isn't one the trigger goes by; cond: it is a condition's). A limit that is an entity's is something to set too
    const lims = [];
    const thr = (it, id, attr, above, below, { step = sbxStep, fits = () => true, unfit = false, cond = false } = {}) => {
      const name = this._name(it.id), tried = [], put = (v, why) => { if (v == null || !fits(Number(v))) return; add(id, attr, v, why); tried.push(String(v)); };
      // (said as the config has it, where that isn't how the entity does: 123, above 50 °C)
      const side = (x, up) => { if (!x || x.at == null) return; const v = String(x.at), a = Number(v) === x.own ? v : `${x.own}${x.unit ? ' ' + x.unit : ''}`; put(step(v, up), up ? T('sbx_v_above', { a, name }) : T('sbx_v_below', { a, name })); put(v, T('sbx_v_at', { a, name })); };
      side(above, true); side(below, false);
      slot(id, attr);
      [above, below].forEach((x) => { if (x && x.from) slot(x.from, null); });
      if (above || below) lims.push({ by: it.id, id, attr: attr || null, above: above || null, below: below || null, tried, unfit, cond });
    };
    // (a limit written with digits after the point keeps them: 21.50 goes on to 21.51)
    const plain = (x) => {
      if (x == null || x === '') return null;
      const from = typeof x === 'string' && EXACT_RE.test(x) ? x : null, n = this._limit(x), st = from ? this.shown(from) : null;
      return { n, at: n == null ? null : !from && typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x.trim()) ? x.trim() : n, from, own: n, unit: from ? ((st && st.attributes) || {}).unit_of_measurement || null : null, why: n != null ? null : from && !st ? 'gone' : 'nan' };
    };
    // a per-entity trigger's: worked out as the trigger compares it, and said as the entity would have it
    const eThr = (it, t, spec, id, attr, st) => {
      const own = this._eLims(spec, t), at = (x) => x && Object.assign(x, { at: x.n == null ? null : this._eOwn(spec, id, st, x.n) });
      // (a light's brightness is a whole number; and what is told in percent goes from 0 to 100 of it)
      const whole = attr === 'brightness', pct = spec.as && spec.vu === '%';
      thr(it, id, attr, at(own.above), at(own.below), { step: whole ? (a, up) => String(up ? Math.floor(Number(a)) + 1 : Math.ceil(Number(a)) - 1) : sbxStep, unfit: !this._eSteps(spec, id, st),
        fits: (n) => (!whole || Number.isInteger(n)) && (!pct || (numSteps(n, spec.as) >= 0 && numSteps(n, spec.as) <= 100)) });
    };
    const reads = (tpl) => { for (const m of String(tpl || '').matchAll(ENTITY_RE)) slot(m[0], null); };
    const zones = (id, z, name) => { toList(z).forEach((x) => { const zn = this._zoneName(x); if (zn) add(id, null, zn, T('sbx_v_zone', { zone: this._name(String(x)), name })); }); add(id, null, 'not_home', T('sbx_v_away', { name })); };
    this.items.forEach((it) => {
      const name = this._name(it.id), trig = T('sbx_v_trig', { name }), cond = T('sbx_v_cond', { name }), tpls = [], any = [];
      this._walk(it, (t, inWait) => {
        if (t.enabled === false) return;
        const p = this._plat(t), spec = this._espec(p);
        if (p === 'template') tpls.push(t.value_template);
        if (p === 'event' && !t._zw && !this._zwOf(t).length) this._evIn(t).forEach((x) => events.set(JSON.stringify([x.type, x.data]), Object.assign({ name }, x)));
        if (p === 'mqtt' && !t._mq) this._mqIn(t).forEach((x) => mqtt.set(x.topic + ' ' + x.payload, Object.assign({ name }, x)));
        if (p === 'state' && t.to == null && t.from == null) toList(t.entity_id).forEach((id) => {
          any.push([id, t.attribute]);
          if (t.attribute || typeof id !== 'string') return;
          // (0.39.0b12) any change of it: a button pressed, a number one step on, another of its choices
          if (SBX_PRESSED.test(id)) { const types = id.startsWith('event.') ? toList(((this.shown(id) || {}).attributes || {}).event_types) : []; (types.length ? types : ['']).forEach((x) => add(id, null, SBX_PRESS + x, x ? T('sbx_v_press_t', { type: x, name }) : T('sbx_v_press', { name }))); }
          else whole.push([id, trig]);
        });
        if (p === 'state') toList(t.entity_id).forEach((id) => { toList(t.to).forEach((v) => add(id, t.attribute, v, trig)); toList(t.from).forEach((v) => add(id, t.attribute, v, T('sbx_v_from', { name }))); slot(id, t.attribute); });
        else if (p === 'numeric_state') toList(t.entity_id).forEach((id) => thr(it, id, t.attribute, plain(t.above), plain(t.below)));
        else if (p === 'zone') toList(t.entity_id).forEach((id) => zones(id, t.zone, name));
        else if (p === 'template') reads(t.value_template);
        else if (p === 'time') toList(t.at).forEach((a) => { if (EXACT_RE.test(String(a))) slot(String(a), null); });
        else if (p === 'mqtt' && t._mq) presses.set(sbxPressKey(t._dev), this._pressText(t._dev));
        else if (p === 'zwave_js.value_updated' && this._zwOf(t).length) this._zwOf(t).forEach((x) => zw.set(x, name));
        else if (p === 'event' && (t._zw || this._zwOf(t).length)) { if (t._zw) presses.set(sbxPressKey(t._dev), this._pressText(t._dev)); this._zwOf(t).forEach((x) => zw.set(x, name)); }
        else if ((p === 'device' && !t._dev) || (!SBX_PLATS.has(p) && !spec && p)) presses.set(sbxPressKey(t), this._pressText(t));
        else if (p === 'webhook' && t.webhook_id != null) hooks.set(String(t.webhook_id), toList(t.allowed_methods || ['POST', 'PUT']).map(String));
        else if (p === 'tag') toList(t.tag_id).forEach((x) => tags.add(String(x)));
        else if (p === 'calendar' && t.entity_id) { const k = String(t.entity_id); cals.set(k, new Set([...(cals.get(k) || []), t.event || 'start'])); }
        else if (p === 'conversation') toList(t.command).forEach((c) => says.set(sbxSay(c), name));
        else if (p === 'homeassistant') ha.add(t.event || 'start');
        else if (spec) {
          this._etargets(t, spec).forEach((id) => {
            const ds = spec.d[id.split('.')[0]] || {}, st = this.shown(id), A = (st && st.attributes) || {};
            const attr = ds.attr && !(ds.attr === 'is_closed' && id.startsWith('cover.')) ? ds.attr : null;
            switch (spec.k) {
              case 'target': case 'transition': toList(sbxTo(spec, t)).forEach((v) => add(id, attr, v, trig)); toList(spec.from).forEach((v) => add(id, attr, v, T('sbx_v_from', { name }))); slot(id, attr); break;
              case 'cover': add(id, null, id.startsWith('cover.') ? (ds.tv ? 'closed' : 'open') : ds.tv, trig); break;
              case 'num_changed': case 'num_crossed': eThr(it, t, spec, id, attr, st); break;
              case 'stateless': {
                const pc = spec.btn === 'pressed' ? parseInt((t.options || {}).press_count, 10) || 1 : 1;
                if (pc > 1 && id.startsWith('event.')) { add(id, null, SBX_PRESS + 'multi_press#' + pc, T('sbx_v_press_n', { n: pc, name })); break; }
                const types = toList((t.options || {}).event_type).concat(Array.isArray(spec.evt) ? spec.evt : []);
                const all = types.length ? types : id.startsWith('event.') ? toList(A.event_types) : [];
                if (id.startsWith('event.') && all.length) all.forEach((ty) => add(id, null, SBX_PRESS + ty, T('sbx_v_press_t', { type: ty, name })));
                else add(id, null, SBX_PRESS, T('sbx_v_press', { name }));
                break;
              }
              case 'counter': {
                const n = parseFloat(st ? st.state : '');
                if (spec.op === 'max') add(id, null, A.maximum, trig); else if (spec.op === 'min') add(id, null, A.minimum, trig);
                else if (spec.op === 'reset') add(id, null, A.initial == null ? 0 : A.initial, trig);
                else if (isFinite(n)) add(id, null, String(spec.op === 'down' ? n - 1 : n + 1), trig);
                else slot(id, null);
                break;
              }
              case 'changed': toList(A.options).forEach((v) => add(id, null, v, trig)); slot(id, null); break;
              default: slot(id, attr);
            }
          });
        }
      }, (c) => {
        const type = c.condition;
        if (type === 'state') toList(c.entity_id).forEach((id) => toList(c.state).forEach((v) => add(id, c.attribute, v, cond)));
        else if (type === 'numeric_state') toList(c.entity_id).forEach((id) => thr(it, id, c.attribute, plain(c.above), plain(c.below), { cond: true }));
        else if (type === 'zone') toList(c.entity_id).forEach((id) => zones(id, c.zone, name));
        else if (type === 'template') { reads(c.value_template); tpls.push(c.value_template); }
        else if (typeof c === 'string') { reads(c); tpls.push(c); }
        else if (type === 'time') [c.after, c.before].forEach((x) => { if (EXACT_RE.test(String(x || ''))) slot(String(x), null); });
      });
      // (0.39.0) a template says what it compares with: a number is worth being on either side of, for what the template reads
      // and for what starts this on any change; a state it asks for is worth being
      const tw = T('sbx_v_tpl', { name }), numeric = (id, attr) => { const st = this.shown(id), v = st && (attr ? (st.attributes || {})[attr] : st.state); return v != null && v !== '' && isFinite(Number(v)); };
      const nums = [...new Set(tpls.flatMap(sbxTplNums))].slice(0, 6);
      const about = [...any, ...tpls.flatMap((x) => [...String(x || '').matchAll(ENTITY_RE)].map((m) => [m[0], null]))];
      about.forEach(([id, attr]) => { if (numeric(id, attr)) nums.forEach((n) => { add(id, attr, sbxStep(n, true), tw); add(id, attr, sbxStep(n, false), tw); }); });
      tpls.flatMap(sbxTplStates).forEach(([id, v]) => add(id, null, v, tw));
      // (0.39.0b12) and one that looks for something being unavailable
      tpls.filter((x) => /\bunavailable\b|\bhas_value\b/.test(String(x || ''))).forEach((x) => { for (const m of String(x).matchAll(ENTITY_RE)) add(m[0], null, 'unavailable', tw); });
    });
    // (0.39.0) and what it is when it isn't that: something only ever named as on can be turned off too. Without it, nothing
    // could be done to an entity that is already what the config names
    ents.forEach((x) => {
      const pair = !x.attr && sbxPairOf(x.id);
      if (pair && x.vals.length < 2) pair.forEach((v) => add(x.id, null, v, T('sbx_v_other')));
      else if (!x.attr && x.vals.length === 1 && !x.vals[0].v.startsWith(SBX_PRESS)) add(x.id, null, sbxOtherOf(this.shown(x.id), x.vals[0].v), T('sbx_v_other'));
    });
    // (0.39.0b12) a script of the function that nothing here calls is run by itself, as whoever calls it from elsewhere would. inner: one
    // that something here does call: only when no such call is found (reach.js)
    const text = [...this.items.values()].map((it) => [it.id, JSON.stringify(it.cfg)]);
    this.items.forEach((it) => { if (it.kind === 'script') runs.push({ id: it.id, name: this._name(it.id), vars: sbxFieldsOf(it.cfg), inner: text.some(([id, c]) => id !== it.id && new RegExp(it.id.replace('.', '\\.') + '(?![a-z0-9_])').test(c)) }); });
    // (0.39.0) and what it has been lately, for a search that is given that (o.seen: { entity: [states] })
    Object.entries(this.o.seen || {}).forEach(([id, vals]) => { if (ents.has(id + '|')) toList(vals).slice(0, 8).forEach((v) => add(id, null, v, T('sbx_v_seen'))); });
    // (0.39.0b12) and where nothing says which change of it matters: a number a step on, another of its choices
    whole.forEach(([id, why]) => { const x = ents.get(id + '|'); if (x && x.vals.length < 2) sbxAnyOf(this.shown(id)).forEach((v) => add(id, null, v, why)); });
    const nm = (id) => this._name(id);
    return {
      ents: [...ents.values()].sort((a, b) => nm(a.id).localeCompare(nm(b.id)) || String(a.attr || '').localeCompare(String(b.attr || ''))),
      presses: [...presses].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label)),
      hooks: [...hooks].map(([id, methods]) => ({ id, methods })),
      tags: [...tags],
      cals: [...cals].map(([id, evs]) => ({ id, events: [...evs] })),
      says: [...says].map(([v, name]) => ({ v, name })),
      ha: ['start', 'shutdown'].filter((x) => ha.has(x)),
      // (0.39.0b12) what comes from outside and is no entity's: an event, a message on MQTT; and scripts called from elsewhere
      events: [...events.values()], mqtt: [...mqtt.values()], runs, lims,
      // Z-Wave values a trigger listens for (0.13.0): { dev, id, name } (name: the automation's)
      zwave: [...zw].map(([k, name]) => { const i = k.indexOf('|'); return { dev: k.slice(0, i), id: k.slice(i + 1), name }; }),
    };
  },
  // an event an event trigger waits for, as one that would start it: its type and the data it asks for. One worked out by a template isn't
  // known; a timer that something here starts finishes by itself, and is waited for
  _evIn(t) {
    const data = t.event_data || {}, id = data.entity_id;
    if (/\{[{%]/.test(JSON.stringify([t.event_type, data]))) return [];
    if (/^timer\./.test(String(t.event_type)) && id && [...this.items.values()].some((it) => { const c = JSON.stringify(it.cfg); return c.includes('timer.start') && c.includes(String(id)); })) return [];
    return toList(t.event_type).map((type) => ({ type: String(type), data: JSON.parse(JSON.stringify(data)) }));
  },
  // a message an MQTT trigger waits for: on its topic (a wildcard as one that fits), with the payload it asks for
  _mqIn(t) {
    if (t.topic == null || /\{[{%]/.test(String(t.topic) + String(t.payload == null ? '' : t.payload))) return [];
    const payload = t.payload == null ? '1' : sbxPayloadFor(t);
    return payload == null ? [] : [{ topic: String(t.topic).replace(/\+/g, 'x').replace(/#$/, 'x'), payload }];
  },
  // the Z-Wave values a trigger listens for, as 'device|value id': a value updated's, or the scene buttons a value
  // notification's event data names
  _zwOf(t) {
    const out = [], p = this._plat(t);
    if (p === 'zwave_js.value_updated') {
      const devs = new Set(toList(t.device_id).map(String));
      toList(t.entity_id).forEach((e) => { const d = this.o.devOf && this.o.devOf(String(e)); if (d) devs.add(d); });
      devs.forEach((dev) => {
        const z = this.zw.get(dev);
        if (!z) return;
        const id = sbxZwId(z.node, sbxZwInt(t.command_class), sbxZwInt(t.endpoint), sbxZwInt(t.property), sbxZwInt(t.property_key));
        if (z.byId.has(id)) out.push(dev + '|' + id);
      });
    } else if (p === 'event' && t.event_type === 'zwave_js_value_notification') {
      const ed = t.event_data || {}, z = this.zw.get(String(ed.device_id));
      if (!z) return out;
      z.byId.forEach((v, id) => {
        const same = (k, x) => ed[k] === undefined || String(ed[k]) === String(x);
        if ((v.stateful === false || v.cc === 91 || v.cc === 43) && same('command_class', v.cc) && same('property', v.property) && same('property_key', v.property_key) && same('endpoint', v.endpoint || 0)) out.push(ed.device_id + '|' + id);
      });
    }
    return out;
  },
};
