import { Clock } from './clock.js';

/* ---------- the link (0.10.0): every call to Home Assistant goes through one Link ----------
   - The latest question asked for the same thing wins: a read (a list, a config, a registry entry) asked again
     before an older answer is used hands every caller the newest answer, so an older one never lands last.
   - Every call has a time limit (LINK_TIMEOUT, or o.timeout); past it, the call fails with code 'timeout'.
   - A failure is reported (link.errors, the console as a warning, the Diagnostics file), never swallowed, unless
     the call says why its failure is expected: o.optional = '<the reason>'. o.fallback answers instead of
     throwing.
   - Lists Home Assistant gives in no promised order are put in one on arrival (LINK_ORDER).
   to: { ws(msg), api(method, path, body), service(domain, service, data, target), sub(msg, cb) }, each returning a
   promise, and ready(cb): cb each time the connection comes back after it was lost, returning the function that
   stops it; clock: a Clock (its limit()); report(entry): told of each failure reported. */
export const LINK_TIMEOUT = 60000;
export const LINK_KEEP = 50;
// lists in no promised order: by this field (other lists of helpers, `<domain>/list`, by id). Not the entity,
// device and area registries: Home Assistant keeps them in the order things were added, and the board's layout
// and words follow that order (sorting them moved boxes: the rebuild changes nothing anyone sees)
export const LINK_ORDER = {
  'config/floor_registry/list': 'floor_id', 'config/label_registry/list': 'label_id', 'config/category_registry/list': 'category_id',
  'config/auth/list': 'id', 'manifest/list': 'domain',
};
export const LINK_AS_GIVEN = new Set(['config/entity_registry/list', 'config/device_registry/list', 'config/area_registry/list']);
// a question, not a change: asked again, the newest answer is everyone's
export const linkRead = (type) => /(^|\/)(list|get|config|list_for_display|versions|version_get|snapshots|snapshot_get|sources|nodered|get_user_data|get_translations)$/.test(type) && type !== 'functions_board/nodered_keep';
export function linkOrder(type, r) {
  if (!Array.isArray(r)) return r;
  const k = LINK_ORDER[type] || (/^[a-z_]+\/list$/.test(type) && !LINK_AS_GIVEN.has(type) && !type.startsWith('trace/') && r.every((x) => x && typeof x.id === 'string') ? 'id' : null);
  if (!k) return r;
  return r.slice().sort((a, b) => { const x = String((a && a[k]) ?? ''), y = String((b && b[k]) ?? ''); return x < y ? -1 : x > y ? 1 : 0; });
}
// the same message written the same way whatever order its keys were set in
export function stableJson(v) {
  if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stableJson(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
export function linkErr(code, message) { const e = new Error(message); e.code = code; return e; }
// (0.23.1) Home Assistant's answer that something isn't there: a REST 404 ({ status_code }) or a websocket
// not_found. Only this means "absent"; any other failure (a time limit, a 500, no connection) means "not known"
// (0.37.1) an error that says nothing of whether the call was carried out: no answer within the time limit, or the
// connection lost on the way. The change may have been made.
const UNSURE = new Set(['timeout', 'connection_lost', 'not_connected', 3, 1]);
export function isUnsure(e) { return !!e && (UNSURE.has(e.code) || e instanceof TypeError); }
export function isNotFound(e) {
  if (!e) return false;
  if (e.status_code === 404 || e.code === 'not_found') return true;
  return e.code == null && e.status_code == null && /\b404\b|not.?found/i.test(String(e.message || e.error || ''));
}

export class Link {
  constructor(to, opt = {}) {
    this.to = to;
    this.clock = opt.clock || new Clock();
    this.timeout = opt.timeout || LINK_TIMEOUT;
    this.onReport = opt.report || null;
    this.errors = [];
    this._last = new Map();  // key → { n, p } the latest question for it
    this._n = 0;
    this.closed = false;
  }
  // (0.38.0rc25) the board begins again on the same element (another language, _relang): what it asked before is
  // answered to nobody, so nothing of its life before goes on in the new one. A registry read in flight went on, took
  // the new store's nothing for its answer and kept it for the next start, which died on it. Subscriptions are still
  // answered: whoever drops one needs its way to stop it.
  close() { this.closed = true; }
  // a failure, kept (the last LINK_KEEP) and told
  report(kind, what, e) {
    const entry = { at: Date.now(), kind, what, code: String((e && (e.code || e.error)) || 'error'), message: String((e && (e.message || e.body)) || e || '') };
    this.errors.push(entry);
    if (this.errors.length > LINK_KEEP) this.errors.splice(0, this.errors.length - LINK_KEEP);
    if (this.onReport) try { this.onReport(entry); } catch (x) { /* whoever listens can't stop the report */ }
    return entry;
  }
  // the raw call with its time limit (a value, or an error)
  _raw(what, run, ms) {
    return new Promise((resolve, reject) => {
      let done = false;
      const stop = this.clock.limit(ms || this.timeout, () => fin(false, linkErr('timeout', what + ': no answer in ' + Math.round((ms || this.timeout) / 1000) + ' s')));
      const fin = (ok, v) => { if (done) return; done = true; stop(); if (ok) resolve(v); else reject(v); };
      let p;
      try { p = Promise.resolve(run()); } catch (e) { p = Promise.reject(e); }
      p.then((v) => fin(true, v), (e) => fin(false, e));
    });
  }
  // the newest answer to the same question: an older call settles with a newer one's answer when there is one
  _latest(key, start) {
    const n = ++this._n, p = start();
    const e = this._last.get(key) || { n: 0, p: null, open: 0 };
    e.n = n; e.p = p; e.open++;
    this._last.set(key, e);
    const follow = async (ok, val) => {
      let cur = n, res = val, isOk = ok;
      while (e.n !== cur) {
        const nextN = e.n, nextP = e.p;
        cur = nextN;
        try { res = await nextP; isOk = true; }
        catch (err) { if (!isOk) { res = err; } }
      }
      if (isOk) return res;
      throw res;
    };
    const out = p.then((v) => follow(true, v), (x) => follow(false, x));
    // the entry is kept while any call for the question is open (an older one may still need the newest answer)
    out.then(() => {}, () => {}).then(() => { if (--e.open === 0 && this._last.get(key) === e) this._last.delete(key); });
    return out;
  }
  // the caller's terms: reported unless optional, the fallback instead of throwing
  _settle(kind, what, p, o) {
    const over = () => this.closed && kind !== 'sub', never = () => new Promise(() => {});
    return p.then((v) => (over() ? never() : v), (e) => {
      if (over()) return never();
      if (!o.optional) this.report(kind, what, e);
      if ('fallback' in o) return o.fallback;
      throw e;
    });
  }
  ask(msg, o = {}) {
    const what = msg.type, run = () => this.to.ws(msg).then((r) => linkOrder(msg.type, r));
    const p = linkRead(msg.type) ? this._latest('ws ' + stableJson(msg), () => this._raw(what, run, o.timeout)) : this._raw(what, run, o.timeout);
    return this._settle('ws', what, p, o);
  }
  api(method, path, body, o = {}) {
    const what = method + ' ' + path, run = () => this.to.api(method, path, body);
    const p = method === 'GET' ? this._latest('api ' + path, () => this._raw(what, run, o.timeout)) : this._raw(what, run, o.timeout);
    return this._settle('api', what, p, o);
  }
  service(domain, service, data, target, o = {}) {
    const what = domain + '.' + service;
    return this._settle('service', what, this._raw(what, () => this.to.service(domain, service, data || {}, target), o.timeout), o);
  }
  // a subscription: the promise of its unsubscribe function
  sub(msg, cb, o = {}) {
    return this._settle('sub', msg.type, this._raw(msg.type, () => this.to.sub(msg, cb), o.timeout), o);
  }
  // any other call out (Node-RED's flows, through its page here): its time limit and its report
  call(what, run, o = {}) { return this._settle('call', what, this._raw(what, run, o.timeout), o); }
  // cb each time the connection to Home Assistant comes back after it was lost (what Home Assistant said meanwhile
  // never came: subscriptions start again, but not from where they were); returns the function that stops it
  ready(cb) { return this.to.ready ? this.to.ready(cb) : () => {}; }
  // ends a subscription (given its promise or its function): one that fails to end was already gone with the
  // connection, so that failure isn't one
  drop(p) { Promise.resolve(p).then((f) => (typeof f === 'function' ? f() : null)).then(() => {}, () => {}); }
  // a task of the board's own (not a call), whose failure is reported and answered with the fallback
  soft(p, what, fallback) { return Promise.resolve(p).catch((e) => { this.report('task', what, e); return fallback; }); }
  // a task of the board's own whose failure is expected: why says why (the static rule asks for it)
  quiet(p, why, fallback) { return Promise.resolve(p).catch(() => fallback); }
  // what the Diagnostics file carries: anonymised, only the kind of call, the message type and the error code
  // (0.37.1: and, for a button's action that threw, the action's name: the board's own word, never a home's)
  // (a message or a path can name things in a home)
  exportErrors(anonymise) {
    return this.errors.map((x) => (anonymise ? { at: new Date(x.at).toISOString(), kind: x.kind, type: x.kind === 'ws' || x.kind === 'sub' || x.kind === 'action' ? x.what : undefined, code: x.code } : Object.assign({}, x, { at: new Date(x.at).toISOString() })));
  }
}
