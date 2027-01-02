// The write gateway (0.22.0, class Writer, `this._w` on the board): every change the board makes to Home Assistant
// goes through here, and only here. It checks that the integration is set up, runs the hook that runs before a write (a snapshot),
// marks what the board holds stale, words a failure one way and keeps a log of what it did. The board's own data
// (functions_board/*, the user's frontend data) is not Home Assistant's configuration and is saved as before.
// README "What it changes" is the list of what it writes, in words.

// a failure in one line: Home Assistant's own words when it gave them
export function errText(e) {
  if (e == null) return '';
  if (typeof e !== 'object') return String(e);
  const m = e.message || e.body || e.error || e.code;
  if (m && typeof m === 'object') return String(m.message || m.code || JSON.stringify(m));
  return String(m || e);
}

const WS_WRITE = /^(config\/(area|category|device|entity|floor|label)_registry\/(create|update|delete|remove)|fire_event|[a-z_]+\/(create|update|delete))$/;
const OWN = /^(functions_board\/|frontend\/set_user_data$)/;
// (0.38.0) the integration's engine changes Home Assistant when the board asks it to: those of its commands are
// writes like any other
export const ENGINE_WRITES = new Set(['functions_board/fn_onoff', 'functions_board/fn_onoff_back', 'functions_board/fn_merge', 'functions_board/fn_merge_back', 'functions_board/version_apply', 'functions_board/parked_back', 'functions_board/parked_delete', 'functions_board/kept_restore', 'functions_board/snapshot_apply', 'functions_board/item_delete', 'functions_board/log_remake']);
const FLOW = /^config\/config_entries\/(options\/)?flow(\/[^/]+)?$/;

// Is this call a change to Home Assistant? { ws: msg } | { api: [method, path, body] } | { svc: [domain, service] }.
// A config flow started, stepped through a menu or given up changes nothing; a step with answers can finish it.
export function isWrite(call) {
  if (call.ws) {
    const t = call.ws.type || '';
    if (ENGINE_WRITES.has(t)) return true;
    return !OWN.test(t) && WS_WRITE.test(t);
  }
  if (call.api) {
    const [method, path, body] = call.api, m = String(method).toUpperCase(), p = String(path || '').replace(/^\/?(api\/)?/, '');
    if (m === 'GET') return false;
    const f = p.match(FLOW);
    if (f) {
      if (!f[2]) return false;                       // started
      if (m === 'DELETE') return false;              // given up
      const keys = body && typeof body === 'object' ? Object.keys(body) : [];
      return !(keys.length === 1 && keys[0] === 'next_step_id');  // a menu choice, else answers
    }
    return true;
  }
  return !!call.svc;
}

const flowPath = (f) => `config/config_entries/${f.options ? 'options/' : ''}flow/${encodeURIComponent(f.id)}`;
// a form's fields, those inside a folded section included
const flatSchema = (schema) => (schema || []).flatMap((x) => (x && x.type === 'expandable' && Array.isArray(x.schema) ? x.schema : [x])).filter(Boolean);
// what a form shows filled in: { values } nested as Home Assistant takes them back, { flat } by field name
export function flowValues(schema) {
  const values = {}, flat = {};
  const sv = (fld) => fld && fld.description && fld.description.suggested_value;
  (schema || []).forEach((fld) => {
    if (!fld) return;
    if (fld.type === 'expandable' && Array.isArray(fld.schema)) {
      const inner = {};
      fld.schema.forEach((s) => { const v = sv(s); if (v !== undefined && v !== null) { inner[s.name] = v; flat[s.name] = v; } });
      if (Object.keys(inner).length) values[fld.name] = inner;
    } else {
      const v = sv(fld);
      if (v !== undefined && v !== null) { values[fld.name] = v; flat[fld.name] = v; }
    }
  });
  return { values, flat };
}
// (0.39.3) what a form asks, by name: a section by its own, and each field in it as section.field (Home Assistant 2027.1 keeps those beside the rest)
export const flowAsks = (schema) => (schema || []).filter((f) => f && f.name).flatMap((f) => [f.name, ...(f.type === 'expandable' && Array.isArray(f.schema) ? f.schema.map((x) => `${f.name}.${x.name}`) : [])]);
// (0.39.2) the names of a form's fields, and a form with other values filled in
export const flowFlatNames = (schema) => flatSchema(schema).map((x) => x.name);
export const flowFill = (schema, values) => (schema || []).map((f) => (!f ? f : f.type === 'expandable' && Array.isArray(f.schema) ? Object.assign({}, f, { schema: flowFill(f.schema, (values || {})[f.name]) })
  : Object.assign({}, f, { description: Object.assign({}, f.description, { suggested_value: (values || {})[f.name] }) })));
// why a flow's answer isn't a saved entry, or null when it is
function flowRefused(r) {
  if (!r) return 'no answer';
  if (r.errors && Object.keys(r.errors).length) return Object.values(r.errors).join(', ');
  if (r.type !== 'create_entry') return r.reason || r.type || 'not saved';
  return null;
}

export class Writer {
  // link: the board's Link; opt: { off() (why nothing may be changed now, in words, or ''), changed(keys), before(what), onWrite(phase, what), clock, now }
  constructor(link, opt = {}) {
    this.link = link;
    this.off = opt.off || (() => '');
    this.changed = opt.changed || (() => {});
    this.before = opt.before || null;
    this.onWrite = opt.onWrite || null;
    this.clock = opt.clock || null;
    this.log = [];
  }
  _note(what, ok, e) {
    this.log.push({ at: Date.now(), kind: what.kind, ok, error: ok ? undefined : errText(e) });
    if (this.log.length > 100) this.log.splice(0, this.log.length - 100);
  }
  // refused while the integration isn't set up (turned off, deleted, or not there): nothing would keep what is changed
  _allowed(what) {
    const why = this.off();
    if (!why) return;
    const e = Object.assign(new Error(why), { code: 'not_set_up' });
    this.link.report('write', what.kind, e);
    this._note(what, false, e);
    throw e;
  }
  // one write: may it be made, the hook before it, the call, what's held made stale, the log
  async _do(what, run) {
    this._allowed(what);
    if (this.before) await this.before(what);
    // (0.23.1) that may have changed while the hook waited (a snapshot takes seconds): checked again
    this._allowed(what);
    let r;
    if (this.onWrite) this.onWrite('start', what);
    try { r = await run(); } catch (e) { if (this.onWrite) this.onWrite('fail', what); this._note(what, false, e); throw e; }
    if (this.onWrite) this.onWrite('ok', what);
    this._note(what, true);
    this.changed(what.touches || []);
    return r;
  }

  // ---- before a batch of writes (0.22.2): may it be made, and the hook, once, so a batch that can't start stops
  // before anything is changed, rather than each of its writes failing on its own
  async ready(kind) {
    const what = { kind };
    this._allowed(what);
    if (this.before) await this.before(what);
  }

  // ---- automations, scripts and scenes made in the UI (their stored configs)
  saveConfig(dom, id, cfg, o) {
    return this._do({ kind: dom + '.save', touches: ['cfg:'], dom, id, cfg }, () => this.link.api('POST', `config/${dom}/config/${encodeURIComponent(id)}`, cfg, o));
  }
  deleteConfig(dom, id, o) {
    return this._do({ kind: dom + '.delete', touches: ['cfg:', 'reg'], dom, id }, () => this.link.api('DELETE', `config/${dom}/config/${encodeURIComponent(id)}`, undefined, o));
  }
  // ---- helpers made in the UI (input_*, counter, timer, schedule): op 'create' | 'update' | 'delete'
  helper(dom, op, data, o) {
    return this._do({ kind: dom + '.' + op, touches: ['reg'] }, () => this.link.ask(Object.assign({}, data, { type: `${dom}/${op}` }), o));
  }
  // ---- the registries: reg 'entity' | 'device' | 'area' | 'floor' | 'label' | 'category'
  registry(reg, op, data, o) {
    return this._do({ kind: reg + '.' + op, touches: ['reg'] }, () => this.link.ask(Object.assign({ type: `config/${reg}_registry/${op}` }, data), o));
  }
  // ---- services: an automation paused, a test's steps, a reload, a logbook note
  service(domain, service, data, target, o) {
    return this._do({ kind: domain + '.' + service, touches: domain === 'automation' || domain === 'script' ? [] : ['reg'] }, () => this.link.service(domain, service, data || {}, target, o));
  }
  // ---- the integration's engine (0.38.0): making a version active, a parked piece put back or deleted, something
  // deleted made again. The integration reads, plans and writes; the board asks, through here like any other write
  // (the hook before it, everything held made stale, the log)
  engine(type, data, o) {
    if (!ENGINE_WRITES.has(type)) return Promise.reject(Object.assign(new Error(`${type} is not a change the engine makes`), { code: 'invalid' }));
    return this._do({ kind: type.replace('functions_board/', 'engine.'), touches: ['cfg:', 'reg'] }, () => this.link.ask(Object.assign({}, data, { type }), o));
  }
  // ---- a test's own steps
  fireEvent(eventType, data, o) {
    return this._do({ kind: 'event' }, () => this.link.ask({ type: 'fire_event', event_type: eventType, event_data: data || {} }, o));
  }
  setState(entityId, body, o) {
    return this._do({ kind: 'state' }, () => this.link.api('POST', 'states/' + encodeURIComponent(entityId), body, o));
  }

  // ---- config entries (setup-flow helpers: template, group, threshold …)
  // a flow opened to read or preview: { id, options, schema, step } (null when it won't open and o.fallback says so)
  async flowOpen(start, o = {}) {
    const options = !!start.entryId;
    let f = await this.link.api('POST', `config/config_entries/${options ? 'options/' : ''}flow`, options ? { handler: start.entryId } : { handler: start.handler, show_advanced_options: true }, o);
    if (!f || !f.flow_id) { if ('fallback' in o) return o.fallback; throw new Error('the form did not open'); }
    if (f.type === 'menu' && start.step) {
      const id = f.flow_id;
      try { f = await this.link.api('POST', flowPath({ id, options }), { next_step_id: start.step }, o); } catch (e) { await this.flowClose({ id, options }); throw e; }
      if (!f || !f.flow_id) { await this.flowClose({ id, options }); if ('fallback' in o) return o.fallback; throw new Error('the form did not open'); }
    }
    return { id: f.flow_id, options, schema: f.data_schema || [], step: f };
  }
  // a flow given up (it changed nothing)
  flowClose(f) {
    if (!f || !f.id) return Promise.resolve(null);
    return this.link.api('DELETE', flowPath(f), undefined, { optional: 'a form given up may have closed already', fallback: null });
  }
  // what a helper's options form holds now: { schema, values, flat } (read, nothing changed)
  async flowRead(entryId, o = {}) {
    const f = await this.flowOpen({ entryId }, o);
    if (!f) return null;
    try { return Object.assign({ schema: f.schema }, flowValues(f.schema)); } finally { await this.flowClose(f); }
  }
  // a helper's options saved: body is the answers, or a function of the form's schema giving them
  async flowWrite(entryId, body, o) {
    return this._do({ kind: 'entry.options', touches: ['reg'] }, async () => {
      const f = await this.flowOpen({ entryId });
      return this._finish(f, body);
    });
  }
  // a new helper made through its setup flow (handler, the menu step for its kind): the saved entry
  async flowCreate(handler, step, body, o) {
    return this._do({ kind: handler + '.create', touches: ['reg'] }, async () => {
      const f = await this.flowOpen({ handler, step });
      return this._finish(f, body);
    });
  }
  async _finish(f, body) {
    let done = false;
    try {
      let answers = typeof body === 'function' ? body(f.schema) : Object.assign({}, body);
      // an options form doesn't take the helper's name
      if (f.options && answers && !flatSchema(f.schema).some((x) => x.name === 'name')) { answers = Object.assign({}, answers); delete answers.name; }
      const r = await this.link.api('POST', flowPath(f), answers);
      const why = flowRefused(r);
      if (why) throw new Error(why);
      done = true;
      return r;
    } finally { if (!done) await this.flowClose(f); }
  }
  deleteEntry(entryId, o) {
    return this._do({ kind: 'entry.delete', touches: ['reg', 'cfg:'] }, () => this.link.api('DELETE', `config/config_entries/entry/${encodeURIComponent(entryId)}`, undefined, o));
  }

  // ---- after a write: the registry entry it made, once Home Assistant has it (null after ms)
  // (a pause, not a sleep: a write half done finishes even when the board leaves the page)
  async find(test, ms = 8000) {
    for (let left = Math.max(1, Math.ceil(ms / 250)); ; left--) {
      const ents = await this.link.ask({ type: 'config/entity_registry/list' }, { optional: 'looked for again until it appears', fallback: [] });
      const e = (ents || []).find(test);
      if (e) { this.changed(['reg']); return e; }
      if (left <= 1) return null;
      await this.clock.pause(250);
    }
  }
}
