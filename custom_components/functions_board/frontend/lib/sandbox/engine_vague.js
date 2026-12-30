// The sandbox's engine: what can't be known here, and whether anything went by it (0.39.0b16).
// Methods of class Sandbox (engine.js), which this is mixed into: "this" is the engine.
// A service the sandbox doesn't act out, or a part of one, leaves something of its entity unknown from then on. Whatever is asked of the engine
// (get: a condition, a trigger, a template, a helper, what a check expects) is handed what is known, and it is noted when it reads what
// isn't: nobody has to think of asking, and a new reader is held to it by itself. checks.js makes no pass of a run that went by one.
// What isn't known: '' is the state; an attribute by its name; 'media_*' those that begin so; '*' each of them but how it is set up.
import { T } from '../i18n.js';
import { ATTR_SETUP, ATTR_SKIP } from './values.js';

const FIXED = new Set([...ATTR_SETUP, ...ATTR_SKIP].filter((k) => k !== 'mode')), ALL = ['', '*'];
export const vagueRead = (map) => (id, a) => { const e = map.get(id); return !!e && [...e].some((k) => covers(k, a)); };
const covers = (k, a) => (k === '*' ? a !== '' && !FIXED.has(a) && !/(^|_)(modes|list|options|sources)$/.test(a) : k.endsWith('*') ? a.startsWith(k.slice(0, -1)) : k === a);
const isIn = (b, a) => !!b && !b.sure.has(a) && [...b.of].some((k) => covers(k, a));
export const vagueWords = (l) => [...l].map((k) => (k === '' ? T('sbx_vague_state') : k === '*' ? T('sbx_vague_all') : k)).join(', ');
// a template that reads an attribute whose name isn't written out
const LOOSE_ATTR = /state_attr\([^,)]*,\s*(?!['"])|\.attributes\b(?!\.\w|\[['"]|\.get\(['"])/;

const RAW = Symbol('as it is');
// an entity handed out, as it is: for whoever only hands it on
export const bare = (s) => (s && s[RAW]) || s;

export const engineVague = {
  // what is known of an entity once it is set: these for sure, and those not (of: what is known stays as it is, so whoever holds one read
  // before goes by what was known then)
  _knows(id, state, attrs, how, vague) {
    const b = this.vague.get(id);
    if (!b && !vague.length) return;
    const anew = how.whole || how.sure;  // (all of it is set)
    const of = new Set(b && !anew ? b.of : []), sure = new Set(b && !anew ? b.sure : []);
    if (state != null && !how.keep) of.delete('');
    Object.keys(attrs || {}).forEach((a) => { of.delete(a); sure.add(a); });
    if (vague.length) {
      const ever = this.wasVague.get(id) || new Set();
      vague.forEach((k) => { of.add(k); ever.add(k); sure.forEach((a) => { if (covers(k, a)) sure.delete(a); }); });
      this.wasVague.set(id, ever);
    }
    if (of.size) this.vague.set(id, { of, sure }); else this.vague.delete(id);
  },
  // these of it aren't known from here on, whatever it was
  _blur(id, keys, cause, silent) {
    if (!this._now(id)) return;
    this._knows(id, null, null, {}, keys);
    this._blurred(id, keys, cause, silent);
  },
  // said, and noted where something listens for it: it may have changed, and here nothing says so
  _blurred(id, keys, cause, silent) {
    if (!silent) this._log({ kind: 'note', key: id, cause, vague: [...keys], text: T('sbx_vague', { name: this._name(id), what: vagueWords(keys) }) });
    const lean = () => keys.forEach((k) => this._lean(id, k)), named = (x) => { try { return JSON.stringify(x || null).includes(`"${id}"`); } catch (e) { return true; } };
    const hit = (a) => keys.some((k) => covers(k, a));
    const hears = (t) => {
      const p = this._plat(t), spec = this._espec(p);
      if (p === 'template') return this._byText(t.value_template, id, keys);
      if (spec) return this._etargets(t, spec).includes(id) && hit((spec.d[id.split('.')[0]] || {}).attr || '');
      if (!named(t)) return false;
      if (p === 'numeric_state' && t.value_template) return this._byText(t.value_template, id, keys, true);
      if (p === 'state' && ['from', 'to', 'not_from', 'not_to', 'attribute'].every((k) => t[k] === undefined)) return true;
      return hit((p === 'state' || p === 'numeric_state') && t.attribute != null ? String(t.attribute) : '');
    };
    if ([...this.items.values()].some((it) => it.kind === 'automation' && this._on(it) && this._trigs(it).some((t) => t.enabled !== false && hears(t)))) lean();
    for (const w of this.waiters) if (typeof w.on === 'string' ? this._byText(w.on, id, keys) : (w.on || []).some(hears)) lean();
    if (keys.includes('') && [...this.pend.values()].some((x) => x.id === id)) lean();
    // (a helper worked out from it is no more known than it is)
    for (const d of this.feeds.get(id) || []) {
      const r = this.follow.get(d).rule;
      if (!this.isVague(d, '') && (r.kind === 'template' ? this._byText(r.state, id, keys) : hit(r.attribute != null ? String(r.attribute) : ''))) this._blur(d, ALL, cause, true);
    }
  },
  // does a template go by one of these of it? (its: the entity is what the template is given)
  _byText(tpl, id, keys, its) {
    const t = String(tpl || '');
    return (its || this._reads(t, id)) && keys.some((k) => (k === '' ? true : k.endsWith('*') ? /attr/.test(t) || t.includes(k.slice(0, -1) || '\0') : t.includes(k)) || (k !== '' && LOOSE_ATTR.test(t)));
  },
  isVague(id, a) { return isIn(this.vague.get(id), a); },
  // was this ever unknown in this run? (a rule is held to all of it)
  everVague(id, a) { return vagueRead(this.wasVague)(id, a); },
  _lean(id, a) { if (this.unheard) return; if (!this.leaned.has(id)) this.leaned.set(id, new Set()); this.leaned.get(id).add(a); },
  // read to be handed on, or written down: nothing goes by it yet
  _quiet(fn) { this.unheard++; try { return fn(); } finally { this.unheard--; } },
  // what of an entity something went by that isn't known: fn's, kept apart (what comes of it is as unknown)
  _apart(fn) { const was = this.leaned, mine = new Map(), quiet = this.unheard; this.leaned = mine; this.unheard = 0; try { return [fn(), mine]; } finally { this.leaned = was; this.unheard = quiet; } },
  // an entity as it is handed out: reading what isn't known (b: as it stood) is noted
  _seen(id, s, b = this.vague.get(id)) {
    if (!s || !b) return s;
    const at = (k) => { if (isIn(b, k)) this._lean(id, k); }, all = () => b.of.forEach((k) => { if (k !== '') this._lean(id, k); });
    const attributes = new Proxy(s.attributes || {}, { get: (o, k) => { if (typeof k === 'string') at(k); return o[k]; }, has: (o, k) => { if (typeof k === 'string') at(k); return k in o; }, ownKeys: (o) => { all(); return Reflect.ownKeys(o); } });
    return { [RAW]: s, get state() { at(''); return s.state; }, attributes, get last_changed() { at(''); return s.last_changed; }, last_updated: s.last_updated };
  },
  // Home Assistant is asked for a template: what it reads is told from its text, not from all it is given
  _asks(tpl, vars, opt) {
    if (this.vague.size) {
      const t = String(tpl), by = vars && vars.trigger && vars.trigger.entity_id;
      this.vague.forEach((b, id) => {
        const its = !!(opt && opt.override && id in opt.override), told = by === id && /\btrigger\b/.test(t);
        // (what the trigger tells of it: its state only where that is what is read)
        const keys = [...b.of].filter((k) => !(told && !its && k === '' && !this._reads(t, id) && !/\.state\b|_state\b(?!\s*\.)/.test(t)));
        if (this._byText(t, id, keys, its || told)) keys.forEach((k) => this._lean(id, k));
      });
    }
    this.blind.forEach((svc, name) => { if (vars && name in vars && new RegExp(`\\b${name}\\b`).test(String(tpl))) this.unanswered.add(svc); });
    return this._quiet(() => this.o.tpl(String(tpl), vars, this, opt));
  },
};
