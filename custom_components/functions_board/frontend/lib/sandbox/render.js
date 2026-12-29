// The sandbox: its templates worked out (0.39.0b12), in one place for whoever simulates: the open sandbox, saved checks, Compare,
// Explore, a shake. Home Assistant renders them; this decides what is asked, and asks it once.
//
// Each used to be a call of its own, answered before the next was made. A search plays hundreds of scenarios of dozens of
// templates each, so from a phone a scenario took five seconds, and Explore seemed to hang. Now:
// - what is asked at one time goes in one message (functions_board/template_render, render.py), so scenarios played side by side
//   (seek.js) share a round trip;
// - the same question isn't asked twice. A question is the template, and everything it can read: of each entity it names what of it
//   can matter (0.39.0b13: its unit and the places it is shown to, where the template asks for it as shown), of the run's variables the
//   parts it names, the clock when it asks for the time, and the time zone it is all told in. What can't be told to read only
//   that (an entity worked out as it goes, a whole domain, an area, a random number) is `loose`: always asked, with every state the
//   sandbox has changed.
import { ENTITY_RE } from '../constants.js';
import { T } from '../i18n.js';
import { SBX_PRELUDE, SBX_RAW, sbxRewrite } from './templates.js';

const KEEP = 6000, BATCH = 200, HOG_MS = 40, KEY_MAX = 20000;
// what a template may call and still read nothing but what it is given
const PURE = new Set(('fb_states fb_is_state fb_state_attr fb_is_state_attr fb_has_value fb_obj fb_now fb_utcnow fb_today_at float int bool min max range dict list set tuple namespace timedelta '
  + 'as_timestamp as_datetime as_local as_timedelta strptime iif is_number log sqrt sin cos tan asin acos atan average median statistical_mode clamp wrap remap zip slugify pack unpack bitwise_and bitwise_or '
  + 'bitwise_xor ordinal typeof type_of flatten combine if elif else in and or not for is set print return').split(' '));
const LOOSE = /\bfb_(expand|domain|index|all)\b|\bapply\s*\(|\b(import|include|extends|macro|call)\b|\|\s*(random|shuffle|expand|closest|relative_time|time_since|time_until|area_\w+|floor_\w+|label_\w+|labels|device_\w+|integration_\w+|config_entry_\w+|state_\w+|is_hidden_entity|shuffle)\b/;
const ONE = '(?:"[a-z_]+\\.[a-z0-9_]+"|\'[a-z_]+\\.[a-z0-9_]+\')';
const NAMED = new RegExp(`\\bfb_(?:states|is_state|state_attr|is_state_attr|has_value|obj)\\((?!\\s*${ONE}\\s*[,)])`);
const BARE_OBJ = new RegExp(`\\bfb_obj\\(\\s*${ONE}\\s*\\)(?!\\s*\\.\\s*[a-z_])`);
// (0.39.0b13) a state asked for as it is shown, or by anything that might ask for that
const SHOWN = new RegExp(`\\b(?:with_unit|rounded|state_with_unit)\\b|\\bfb_states\\b(?!\\(\\s*${ONE}\\s*\\))`);
const STEP = /\s*\.\s*([A-Za-z_]\w*)|\s*\[\s*(?:'([^']*)'|"([^"]*)"|(\d+))\s*\]/y;

// what a template reads → { text, leftovers, ids: the entities it names, loose, clock, attrs, times: whether when something last
// changed can matter, shown: whether how a state is shown can, names: every word in it }
export function tplReads(t) {
  const rw = sbxRewrite(t), text = rw.text, ids = [...new Set((String(t).match(ENTITY_RE) || []))];
  const code = (text.match(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g) || []).join(' ').replace(/'[^']*'|"[^"]*"/g, (m) => (m.length > 80 ? "''" : m));
  const bare = code.replace(/'[^']*'|"[^"]*"/g, "''");
  const calls = [...bare.matchAll(/(?<![.\w|])(?<!\|\s)([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]).filter((n) => !PURE.has(n));
  return {
    text, leftovers: rw.leftovers, ids,
    loose: rw.leftovers.length > 0 || calls.length > 0 || LOOSE.test(bare) || /'apply'/.test(code) || NAMED.test(code) || BARE_OBJ.test(code),
    clock: /\bfb_(now|utcnow|today_at)\b/.test(bare), attrs: /\bfb_(state_attr|is_state_attr|obj)\b/.test(bare), times: /\blast_(changed|updated|reported)\b/.test(text), shown: SHOWN.test(code),
    names: new Set(text.match(/[A-Za-z_]\w*/g) || []),
  };
}
// of a variable, what the template can read: the value at the end of each path it writes (trigger.to_state.state), as far as that
// path goes in what there is. One written by itself is all of it
export function tplVarParts(text, name, value) {
  if (value === null || typeof value !== 'object') return [value];
  const out = [], re = new RegExp(`(?<![\\w.])${name}\\b`, 'g');
  let m;
  while ((m = re.exec(text))) {
    let v = value, at = re.lastIndex, path = '';
    for (;;) {
      STEP.lastIndex = at;
      const s = STEP.exec(text), k = s && (s[1] ?? s[2] ?? s[3] ?? s[4]);
      if (!s || v === null || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, k)) break;
      v = v[k]; path += '/' + k; at = STEP.lastIndex;
    }
    if (!path) return [value];
    out.push([path, v === undefined ? null : v]);
  }
  return out;
}
const stateOf = (s, dp) => Object.assign({ state: String(s.state), attributes: s.attributes || {}, last_changed: s.last_changed, last_updated: s.last_updated }, dp == null ? null : { dp });
// the places a sensor is shown to, as the engine is told them (o.prec)
const placesOf = (at, id) => (id.startsWith('sensor.') && at.o && at.o.prec ? at.o.prec(id) ?? null : null);

export class Renders {
  // home() → the states of the home as they are now; ask(message) → Promise of Home Assistant's answer; soon(fn): once what is going on now is done; nap() → Promise of the page's
  // turn (answers that are known come at once, and thousands of them in a row would keep the page from drawing)
  constructor({ ask, soon, nap, home = () => ({}) }) {
    this.o = { ask, soon, nap, home };
    this._tpl = new Map(); this._kept = new Map(); this._open = new Map(); this._queue = []; this._set = false; this._breath = 0;
    this.asked = 0; this.known = 0; this.sent = 0;
  }
  _reads(t) { let p = this._tpl.get(t); if (!p) { if (this._tpl.size > 1000) this._tpl.clear(); p = tplReads(t); this._tpl.set(t, p); } return p; }
  // the question, as one mark; null: it can't be told what it reads
  _key(t, p, vars, at, raw, over) {
    if (p.loose || over) return null;
    const ents = p.ids.map((id) => { const s = at.get(id); return s ? [id, String(s.state), p.attrs ? s.attributes : 0, p.times ? s.last_changed : 0, p.times ? s.last_updated : 0, p.shown ? [(s.attributes || {}).unit_of_measurement, placesOf(at, id)] : 0] : [id]; });
    const names = Object.keys(vars).filter((k) => p.names.has(k)).sort();
    try {
      const k = JSON.stringify([t, raw ? 1 : 0, at.tz || '', p.clock ? at.now : 0, ents, names.map((n) => [n, tplVarParts(p.text, n, vars[n])])]);
      return k.length > KEY_MAX ? null : k;
    } catch (e) { return null; }
  }
  // t: the template as written; at: the engine it is of (get(id), changed, now); opt: { raw: the text as rendered, override: { id: state } }
  // → { ok: true, value, partly: what in it read your home } | { ok: false, err }
  async render(t, vars, at, opt = {}) {
    const p = this._reads(t), v = vars || {}, key = this._key(t, p, v, at, opt.raw, opt.override);
    this.asked++;
    let got = key ? this._kept.get(key) || this._open.get(key) : null;
    if (got) {
      this.known++;
      const now = Date.now();
      if (now - this._breath > HOG_MS) { await this.o.nap(); this._breath = Date.now(); }
    } else {
      const fb = {}, add = (id) => { const s = at.get(id); if (s) fb[id] = stateOf(s, p.shown ? placesOf(at, id) : null); };
      // (one that may read anything is given all that isn't as the home has it now: what the sandbox changed, and what it started from that
      // the home has left since, or that a saved check recorded)
      if (p.loose || opt.override) { const home = this.o.home(), real = at.real || {}; Object.keys(real).forEach((id) => { if (real[id] !== home[id]) add(id); }); at.changed.forEach((x, id) => add(id)); }
      p.ids.forEach(add);
      Object.entries(opt.override || {}).forEach(([id, s]) => { if (s) fb[id] = stateOf(s, p.shown ? placesOf(at, id) : null); });
      let mine = {};
      try { mine = JSON.parse(JSON.stringify(p.loose ? v : Object.fromEntries(Object.entries(v).filter(([k]) => p.names.has(k))))); } catch (e) { /* only what can be sent */ }
      got = new Promise((res) => this._queue.push({ text: opt.raw ? SBX_RAW + p.text + SBX_RAW : p.text, v: Object.assign(mine, { fb_s: fb, fb_t: new Date(at.now).toISOString() }), tz: at.tz || null, res }));
      if (key) {
        this._open.set(key, got);
        got.then((r) => { this._open.delete(key); if (r.lost) return; if (this._kept.size >= KEEP) this._kept.delete(this._kept.keys().next().value); this._kept.set(key, r); });
      }
      if (!this._set) { this._set = true; this.o.soon(() => this._flush()); }
    }
    const r = await got;
    if (r.err != null) return { ok: false, err: r.err };
    const x = r.value;
    return { ok: true, value: opt.raw ? String(x).slice(SBX_RAW.length, -SBX_RAW.length) : x && typeof x === 'object' ? JSON.parse(JSON.stringify(x)) : x, partly: p.leftovers };
  }
  _flush() {
    this._set = false;
    const by = new Map();
    this._queue.splice(0).forEach((q) => { if (!by.has(q.tz)) by.set(q.tz, []); by.get(q.tz).push(q); });
    by.forEach((all) => { for (let i = 0; i < all.length; i += BATCH) this._send(all.slice(i, i + BATCH), all[0].tz); });
  }
  // (0.39.0b13) the zone goes with the question: Home Assistant answers in the one it is in now, and says so when that is another. Until
  // then an answer in the new zone was kept as one in the old, or the other way about, by whichever heard of the change first
  async _send(list, tz) {
    const at = new Map(), items = list.map((q) => { if (!at.has(q.text)) at.set(q.text, at.size); return { t: at.get(q.text), v: q.v }; });
    this.sent++;
    let r = null, why = '';
    try { r = await this.o.ask({ type: 'functions_board/template_render', before: SBX_PRELUDE, templates: [...at.keys()], items, ...(tz ? { tz } : null) }); } catch (e) { why = (e && (e.message || e.code)) || 'error'; }
    const rows = r && Array.isArray(r.rows) ? r.rows : [];
    this._breath = Date.now();
    // (no answer at all is not an answer to keep: the next one asks again)
    list.forEach((q, i) => { const x = rows[i]; q.res(!x ? { err: String(why || 'error'), lost: true } : x.e != null ? { err: x.why === 'zone' ? T('sbx_tpl_zone') : String(x.e), lost: !!x.late } : { value: x.r === undefined ? null : x.r }); });
  }
}
