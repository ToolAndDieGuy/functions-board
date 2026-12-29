// The sandbox's engine: what the person does (set, send, press, run, call), and what they could do, read from the configs.
// Methods of class Sandbox (engine.js), which this is mixed into: "this" is the engine.
import { ENTITY_RE, EXACT_RE, SBX_PRESS, TPL_RE, shorten, toList } from '../constants.js';
import { T } from '../i18n.js';
import { SBX_DEV_IDENT, SBX_DEV_SKIP, SBX_PLATS, sbxDevCond, sbxDevZwave, sbxPressHits, sbxPressKey, sbxSay, sbxSentence, sbxTo, sbxZwId, sbxZwInt, sbxZwLabel, sbxZwMatch, sbxZwState } from './devices.js';
import { sbxStep } from './effects.js';
import { numSteps, sbxAnyOf, sbxFieldsOf, sbxOtherOf, sbxPairOf, sbxTplNums, sbxTplStates } from './values.js';
import { sbxMqDef, sbxMqKey, sbxMqttSend } from './feeds.js';

// what a state trigger with nothing named hears as a press (its state is when that was)
const SBX_PRESSED = /^(input_button|button|event)\./;

export const engineYou = {
  // ---- what the person does
  // whole (0.37.2, N11): the state as recorded, all of it: its attributes are those given (none: none), where a change
  // made by hand keeps the ones it doesn't name
  async userSet(id, state, attrs, whole) {
    this._fresh();
    const s = this.get(id);
    await new Promise((r) => { this._task(async () => { try { await this.setState(id, state == null ? (s ? s.state : '') : String(state), attrs || {}, null, true, null, whole ? { whole: true } : null); } finally { r(); } }); });
    await this.settle();
  },
  async userEvent(type, data) {
    this._fresh();
    this._task(() => this.fireEvent(type, data || {}, null, true));
    await this.settle();
  },
  // run it as if one of its triggers fired (ti), or with none
  async userRun(id, checkConds, ti, vars) {
    this._fresh();
    const it = this.items.get(id);
    // (0.36.4, D08) run something that isn't here (deleted, not read): said, so a check can't pass on nothing having run
    if (!it) { this._log({ kind: 'note', warn: true, gap: 'missing', key: id, text: T('sbx_run_missing', { name: this._name(id) }) }); return; }
    if (it.kind === 'script') {
      const cause = this._log({ kind: 'trigger', key: id, text: T('sbx_run_by_you'), by: 'you', src: null });
      this._start(it, Object.assign({}, vars || {}), cause, { conds: checkConds });
      await this.settle();
      return;
    }
    const t = ti != null && it.kind === 'automation' ? this._trigs(it)[ti] : null;
    let trigger = { platform: null, id: 'manual', idx: 'manual' };
    if (t) {
      const p = this._plat(t), spec = this._espec(p);
      trigger = { platform: p, id: t.id != null ? String(t.id) : String(ti), idx: String(ti) };
      const ents = p === 'state' || p === 'numeric_state' || p === 'zone' ? toList(t.entity_id) : spec ? this._etargets(t, spec) : [];
      const e = ents.find((x) => typeof x === 'string');
      if (e) { const o = this.obj(e); Object.assign(trigger, { entity_id: e, from_state: o, to_state: o }); }
      if (p === 'event') trigger.event = { event_type: toList(t.event_type)[0], data: t.event_data || {} };
      if (p === 'mqtt') Object.assign(trigger, { topic: t.topic, payload: t.payload != null ? String(t.payload) : '' });
      if (p === 'time' || p === 'time_pattern') trigger.now = this.iso();
      if (p === 'homeassistant' || p === 'sun' || p === 'zone' || p === 'calendar') trigger.event = t.event || (p === 'sun' ? 'sunrise' : p === 'calendar' ? 'start' : p === 'zone' ? 'enter' : 'start');
      if (p === 'webhook') Object.assign(trigger, { webhook_id: t.webhook_id, json: {}, data: {}, query: {} });
      if (p === 'tag') trigger.tag_id = toList(t.tag_id)[0];
      if (p === 'conversation') Object.assign(trigger, { sentence: String(toList(t.command)[0] || ''), slots: {}, details: {} });
    }
    const timeSrc = t && this._plat(t) === 'time' ? toList(t.at).map((a) => (typeof a === 'object' && a ? a.entity_id : a)).find((x) => typeof x === 'string' && EXACT_RE.test(x)) : null;
    const src = trigger.entity_id || (trigger.event && trigger.event.event_type ? 'event:' + trigger.event.event_type : trigger.topic ? 'mqtt:' + trigger.topic : null)
      || (t && toList(t.entity_id).find((x) => typeof x === 'string' && EXACT_RE.test(x))) || timeSrc || null;
    const cause = this._log({ kind: 'trigger', key: id, text: t ? T('sbx_run_as', { n: ti + 1, p: this._plat(t) }) : T('sbx_run_by_you'), by: 'you', src });
    this._start(it, { trigger }, cause, { conds: checkConds });
    await this.settle();
  },
  // ---- the other things that start automations (0.11.1), each done by you from the drawer
  // fire every enabled trigger of the function's automations that `hit(t)` says this is, with what `tv(t)` gives
  async _userTrig(log, hit, tv) {
    this._fresh();
    await new Promise((r) => {
      this._task(async () => {
        const lid = this._log(Object.assign({ by: 'you' }, log));
        await this._dispatch(async () => {
          const ws = this._listening();
          for (const it of this.items.values()) {
            if (it.kind !== 'automation' || !this._on(it)) continue;
            const ts = this._trigs(it);
            for (let i = 0; i < ts.length; i++) {
              const t = ts[i];
              if (t.enabled === false) continue;
              const v = hit(t, it);
              if (v) await this._fire(it, i, Object.assign({ platform: this._plat(t) }, typeof v === 'object' ? v : {}, tv ? tv(t) : {}), lid);
            }
          }
          ws().forEach((w) => w.onOther && w.onOther(hit, tv, lid));
        });
        r();
      });
    });
    await this.settle();
  },
  // Home Assistant starting or shutting down
  userHA(event) {
    return this._userTrig({ kind: 'did', key: 'ha:' + event, text: (event === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts')) },
      (t) => this._plat(t) === 'homeassistant' && (t.event || 'start') === event, () => ({ event }));
  },
  // a webhook called: its JSON body (or form data) and query
  userWebhook(id, body, method, query) {
    const json = body && typeof body === 'object' ? body : {};
    return this._userTrig({ kind: 'did', key: 'webhook:' + id, text: T('sbx_webhook_called', { id }), data: json },
      (t) => this._plat(t) === 'webhook' && String(t.webhook_id) === String(id) && (!t.allowed_methods || toList(t.allowed_methods).map((x) => String(x).toUpperCase()).includes(String(method || 'POST').toUpperCase())),
      () => ({ webhook_id: id, json, data: json, query: query || {} }));
  },
  // an NFC tag scanned (and Home Assistant's tag_scanned event, which other triggers may wait for)
  async userTag(tag, device) {
    await this._userTrig({ kind: 'did', key: 'tag:' + tag, text: T('sbx_tag_scanned', { tag }) },
      (t) => this._plat(t) === 'tag' && toList(t.tag_id).map(String).includes(String(tag)) && (t.device_id == null || toList(t.device_id).includes(device)),
      () => ({ tag_id: tag, device_id: device || null }));
    this._fresh();
    this._task(() => this.fireEvent('tag_scanned', Object.assign({ tag_id: tag }, device ? { device_id: device } : {}), null, false));
    await this.settle();
  },
  // a calendar event starting or ending (the trigger's offset is the sandbox clock's to move)
  userCalendar(ent, event, summary) {
    const ev = { summary: summary || T('sbx_cal_summary'), start: this.iso(), end: this.iso(this.now + 3600000), all_day: false, description: '', location: '' };
    return this._userTrig({ kind: 'did', key: ent, text: (event === 'end' ? T('sbx_cal_ends', { name: this._name(ent), summary: ev.summary }) : T('sbx_cal_starts', { name: this._name(ent), summary: ev.summary })) },
      (t) => this._plat(t) === 'calendar' && String(t.entity_id) === ent && (t.event || 'start') === event, () => ({ event, calendar_event: ev, offset: '0:00:00' }));
  },
  // a sentence said to Assist: the conversation triggers it matches, with their slots
  userSay(said) {
    return this._userTrig({ kind: 'did', key: 'say:', text: T('sbx_said', { s: said }) },
      (t) => { if (this._plat(t) !== 'conversation') return null; for (const c of toList(t.command)) { const slots = sbxSentence(c).match(said); if (slots) return { sentence: said, slots, details: Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, { name: k, text: v, value: v }])), device_id: null, user_input: { text: said } }; } return null; });
  },
  // an integration's own device trigger (a ZHA or Z-Wave button, a Hue remote), or any trigger the sandbox has no
  // way to see coming (Z-Wave value updated, a KNX telegram, geo location): fired by you, every trigger that is it,
  // as it's configured
  // A device's own trigger (0.13.0) need not be one an automation here uses: any the device has, with the settings
  // you chose (a scene button's key held), starts every trigger it satisfies. An MQTT device's is the message it
  // stands for, sent on its topic (sbxMqttSend)
  userPress(key) {
    let pick = null;
    try { pick = JSON.parse(key); } catch (e) { pick = null; }
    if (!pick || typeof pick !== 'object') pick = {};
    const dev = typeof pick.device_id === 'string' ? pick.device_id : null;
    const def = dev && pick.domain === 'mqtt' ? sbxMqDef(pick, this.o.devMqtt) : null;
    if (def) return this._pressMqtt(pick, def);
    // a Z-Wave scene button or Notification: the event the integration fires for it
    if (dev && pick.domain === 'zwave_js' && /^event\./.test(String(pick.type))) return this._pressZwave(pick);
    let label = '';
    this.items.forEach((it) => { if (it.kind === 'automation') this._trigs(it).forEach((t) => { if (sbxPressKey(t) === key) label = label || this._pressText(t); }); });
    if (!label && dev) label = this._pressText(Object.assign({ trigger: 'device' }, pick));
    const own = (x) => Object.fromEntries(Object.entries(x).filter(([k]) => !SBX_DEV_SKIP.has(k)));
    return this._userTrig({ kind: 'did', key: dev ? 'device:' + dev : 'press:', text: T('sbx_pressed', { what: label || key }) },
      (t) => this._plat(t) !== 'state' && !t._mq && sbxPressHits(t, pick), (t) => Object.assign(own(t), (this._plat(t) === 'device' ? own(pick) : {})));
  },
  async _pressZwave(pick) {
    const t = sbxDevZwave(Object.assign({ trigger: 'device' }, pick)), ed = Object.assign({}, t.event_data), z = this.zw.get(pick.device_id);
    const what = this._pressText(Object.assign({ trigger: 'device' }, pick));
    // a scene button of a node whose values are known: as that value's notification, the event entity with it
    const v = z && t.event_type === 'zwave_js_value_notification' && [...z.byId.values()].find((x) => x.cc === ed.command_class && (x.endpoint || 0) === (ed.endpoint || 0) && String(x.property) === String(ed.property) && String(x.property_key) === String(ed.property_key));
    this._fresh();
    await new Promise((r) => {
      this._task(async () => {
        const lid = this._log({ kind: 'did', by: 'you', key: 'device:' + pick.device_id, text: T('sbx_pressed', { what }) });
        if (v) await this._zwNotify(pick.device_id, v, ed.value_raw, lid);
        else {
          if (ed.value_raw !== undefined) ed.value = ed.value_raw;
          // the node's own fields when they're known (its labels aren't: they come with the report)
          const node = z ? { node_id: z.node, home_id: z.home, endpoint: 0 } : {};
          if (t.event_type === 'zwave_js_notification' && ed.command_class === 113) node.command_class_name = 'Notification';
          await this.fireEvent(t.event_type, Object.assign({ domain: 'zwave_js' }, node, ed), lid);
        }
        r();
      });
    });
    await this.settle();
  },
  // ---- Z-Wave values (0.13.0): a value reported by a node, as Home Assistant hears it
  userZwave(dev, id, raw) {
    this._fresh();
    return new Promise((r) => { this._task(async () => { try { await this._zwave(dev, id, raw, null, true); } finally { r(); } }); }).then(() => this.settle());
  },
  _zwName(dev, v) { return `${this._name('device:' + dev)}: ${v.label || v.property_key_name || v.property_name || v.property}${v.endpoint ? ' (' + T('sbx_zw_ep', { n: v.endpoint }) + ')' : ''}`; },
  _zwBase(dev, v) {
    const z = this.zw.get(dev);
    return { domain: 'zwave_js', node_id: z.node, home_id: z.home, home_id_hex: typeof z.home === 'number' ? '0x' + z.home.toString(16).padStart(8, '0') : null, endpoint: v.endpoint || 0, device_id: dev, command_class: v.cc, command_class_name: v.cc_name };
  },
  async _zwave(dev, id, raw, cause, byYou) {
    const z = this.zw.get(dev), v = z && z.byId.get(id);
    if (!v) return null;
    // a stateless value (a scene button) is a notification, not a new value
    if (v.stateful === false || v.cc === 91 || v.cc === 43) {
      const lid = this._log({ kind: 'did', by: byYou ? 'you' : null, cause, key: 'device:' + dev, text: T('sbx_zw_sent', { what: this._zwName(dev, v), value: String(sbxZwLabel(v, raw)) }) });
      await this._zwNotify(dev, v, raw, lid);
      return lid;
    }
    const k = dev + '|' + id, prev = this.zwv.has(k) ? this.zwv.get(k) : v.value;
    const lid = this._log({ kind: 'did', by: byYou ? 'you' : null, cause, key: 'device:' + dev, text: T('sbx_zw_did', { what: this._zwName(dev, v), value: String(sbxZwLabel(v, raw)) }) });
    // (a Notification value is a state, door open or closed: Z-Wave JS updates the value and fires no notification
    // event for it, so neither does the sandbox. An event-type Notification, a keypad unlock, has no value: it's
    // pressed on the Press row, as the trigger that waits for it)
    this.zwv.set(k, raw);
    // the entities that show it follow, as Home Assistant's Z-Wave platforms work them out
    for (const [eid, sk] of v.entities || []) {
      if (!this.get(eid)) continue;
      const st = sbxZwState(eid, v, raw, sk);
      if (st == null) this._log({ kind: 'note', key: eid, text: T('sbx_zw_left', { name: this._name(eid) }) });
      else await this.setState(eid, st, null, lid);
    }
    const label = sbxZwLabel(v, raw), plabel = sbxZwLabel(v, prev);
    const hit = (t) => {
      if (this._plat(t) !== 'zwave_js.value_updated') return null;
      const devs = toList(t.device_id).map(String), ents = toList(t.entity_id).map(String);
      if (!devs.includes(dev) && !ents.some((e) => this.o.devOf && this.o.devOf(e) === dev)) return null;
      if (sbxZwId(z.node, sbxZwInt(t.command_class), sbxZwInt(t.endpoint), sbxZwInt(t.property), sbxZwInt(t.property_key)) !== v.id) return null;
      if (!sbxZwMatch(t.from, plabel, prev) || !sbxZwMatch(t.to, label, raw)) return null;
      return Object.assign({ platform: 'zwave_js.value_updated', device_id: dev, node_id: z.node, command_class: v.cc, command_class_name: v.cc_name, property: v.property, property_name: v.property_name,
        endpoint: t.endpoint == null ? null : sbxZwInt(t.endpoint), property_key: v.property_key, property_key_name: v.property_key_name,
        previous_value: plabel, previous_value_raw: prev, current_value: label, current_value_raw: raw, description: `Z-Wave value ${v.id} updated on ${this._name('device:' + dev)}` });
    };
    await this._dispatch(async () => {
      const ws = this._listening();
      for (const it of this.items.values()) {
        if (it.kind !== 'automation' || !this._on(it)) continue;
        const ts = this._trigs(it);
        for (let i = 0; i < ts.length; i++) {
          if (ts[i].enabled === false) continue;
          const tv = hit(ts[i]);
          if (tv) await this._fire(it, i, tv, lid);
        }
      }
      ws().forEach((w) => w.onOther && w.onOther(hit, null, lid));
    });
    return lid;
  },
  // a value notification: the zwave_js_value_notification event, then the event entity that shows the value
  async _zwNotify(dev, v, raw, cause) {
    const label = sbxZwLabel(v, raw);
    await this.fireEvent('zwave_js_value_notification', Object.assign(this._zwBase(dev, v), { label: v.label, property: v.property, property_name: v.property_name, property_key: v.property_key, property_key_name: v.property_key_name, value: label, value_raw: raw }), cause);
    for (const [eid] of v.entities || []) {
      const cur = this.get(eid);
      if (eid.startsWith('event.') && cur && raw != null) await this.setState(eid, this.iso(), Object.assign({}, cur.attributes || {}, { event_type: String(label), value: raw }), cause);
    }
  },
  async _pressMqtt(pick, def) {
    const send = sbxMqttSend(def.payload, def.value_template);
    this._fresh();
    await new Promise((r) => {
      this._task(async () => {
        const lid = this._log({ kind: 'did', by: 'you', key: 'device:' + def.device_id, text: T('sbx_pressed', { what: this._pressText(Object.assign({ trigger: 'device' }, pick)) }) });
        if (!send.exact) this._log({ kind: 'note', key: 'mqtt:' + def.topic, text: T('sbx_mqtt_press_as_is', { topic: def.topic, payload: send.payload }) });
        await this.mqtt(def.topic, send.payload, lid, false, send.exact ? null : sbxMqKey(def));
        r();
      });
    });
    await this.settle();
  },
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
  // a service call made by you (a kept test button, say): done on the sandbox like one in a script
  async userCall(svc, data, ids) {
    this._fresh();
    const run = { item: { id: null, cfg: {}, kind: 'script' }, vars: {}, cause: null, timers: new Set(), done: false };
    await new Promise((r) => { this._task(async () => { try { await this._call(svc, { action: svc, data: data || {}, target: { entity_id: ids } }, run); } finally { r(); } }); });
    await this.settle();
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
  inputs() {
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
      const from = typeof x === 'string' && EXACT_RE.test(x) ? x : null, n = this._limit(x), st = from ? this.get(from) : null;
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
          if (SBX_PRESSED.test(id)) { const types = id.startsWith('event.') ? toList(((this.get(id) || {}).attributes || {}).event_types) : []; (types.length ? types : ['']).forEach((x) => add(id, null, SBX_PRESS + x, x ? T('sbx_v_press_t', { type: x, name }) : T('sbx_v_press', { name }))); }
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
            const ds = spec.d[id.split('.')[0]] || {}, st = this.get(id), A = (st && st.attributes) || {};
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
      const tw = T('sbx_v_tpl', { name }), numeric = (id, attr) => { const st = this.get(id), v = st && (attr ? (st.attributes || {})[attr] : st.state); return v != null && v !== '' && isFinite(Number(v)); };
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
      else if (!x.attr && x.vals.length === 1 && !x.vals[0].v.startsWith(SBX_PRESS)) add(x.id, null, sbxOtherOf(this.get(x.id), x.vals[0].v), T('sbx_v_other'));
    });
    // (0.39.0b12) a script of the function that nothing here calls is run by itself, as whoever calls it from elsewhere would. inner: one
    // that something here does call: only when no such call is found (reach.js)
    const text = [...this.items.values()].map((it) => [it.id, JSON.stringify(it.cfg)]);
    this.items.forEach((it) => { if (it.kind === 'script') runs.push({ id: it.id, name: this._name(it.id), vars: sbxFieldsOf(it.cfg), inner: text.some(([id, c]) => id !== it.id && new RegExp(it.id.replace('.', '\\.') + '(?![a-z0-9_])').test(c)) }); });
    // (0.39.0) and what it has been lately, for a search that is given that (o.seen: { entity: [states] })
    Object.entries(this.o.seen || {}).forEach(([id, vals]) => { if (ents.has(id + '|')) toList(vals).slice(0, 8).forEach((v) => add(id, null, v, T('sbx_v_seen'))); });
    // (0.39.0b12) and where nothing says which change of it matters: a number a step on, another of its choices
    whole.forEach(([id, why]) => { const x = ents.get(id + '|'); if (x && x.vals.length < 2) sbxAnyOf(this.get(id)).forEach((v) => add(id, null, v, why)); });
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
    if (t.topic == null || /\{[{%]/.test(String(t.topic) + String(t.payload == null ? '' : t.payload)) || (t.value_template && t.payload != null)) return [];
    return [{ topic: String(t.topic).replace(/\+/g, 'x').replace(/#$/, 'x'), payload: t.payload == null ? '1' : String(t.payload) }];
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
  // what changed since the start: [{ id, from, to }]
  diff() { return [...this.changed].map(([id, s]) => ({ id, from: this.real[id] ? this.real[id].state : null, to: s.state })).filter((x) => x.from !== x.to); },
};
