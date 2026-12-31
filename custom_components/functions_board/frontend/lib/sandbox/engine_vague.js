// The sandbox: what can't be known, as the page has it (0.39.0b16). Methods of class Sandbox (engine.js), which this is mixed into.
// A service nothing here does (a device's own, an integration's that isn't here) leaves something of its entity unknown from then on. The
// bench keeps that, and notes it whenever Home Assistant reads such a thing (bench/record.py). Here it is asked of the page's side: what a
// check expects, what is shown. Whoever reads through get() is noted too, so nobody has to think of asking.
// What isn't known: '' is the state; an attribute by its name; 'media_*' those that begin so; '*' each of them but how it is set up.
import { T } from '../i18n.js';
import { ATTR_SETUP, ATTR_SKIP } from './values.js';

const FIXED = new Set([...ATTR_SETUP, ...ATTR_SKIP].filter((k) => k !== 'mode'));
const covers = (k, a) => (k === '*' ? a !== '' && !FIXED.has(a) && !/(^|_)(modes|list|options|sources)$/.test(a) : k.endsWith('*') ? a.startsWith(k.slice(0, -1)) : k === a);
export const vagueRead = (map) => (id, a) => { const e = map.get(id); return !!e && [...e].some((k) => covers(k, a)); };
// ('@last_changed' and the like: since when it is so; '@user' and the like: whose doing it was; '?': what else it had. bench/unsure.py)
const PART = { '': () => T('sbx_vague_state'), '*': () => T('sbx_vague_all'), '?': () => T('sbx_vague_more'), '@user': () => T('sbx_vague_whose'), '@parent': () => T('sbx_vague_whose'), '@context': () => T('sbx_vague_whose'), '@trigger': () => T('sbx_vague_trigger') };
export const vagueWords = (l) => [...new Set([...l].map((k) => (PART[k] ? PART[k]() : k[0] === '@' ? T('sbx_vague_since') : k)))].join(', ');

export const engineVague = {
  _vagueWords(l) { return vagueWords(l || []); },
  isVague(id, a) { const b = this.dim[id]; return !!b && !b[1].includes(a) && b[0].some((k) => covers(k, a)); },
  // was this ever unknown in this run? (a rule is held to all of it)
  everVague(id, a) { return vagueRead(this.wasVague)(id, a); },
  _lean(id, a) { if (this.unheard) return; if (!this.leaned.has(id)) this.leaned.set(id, new Set()); this.leaned.get(id).add(a); },
  // an entity as it is handed out: reading what isn't known is noted
  _seen(id, s) {
    const at = (k) => { if (this.isVague(id, k)) this._lean(id, k); }, all = () => this.dim[id][0].forEach((k) => { if (k !== '') this._lean(id, k); });
    const attributes = new Proxy(s.attributes || {}, { get: (o, k) => { if (typeof k === 'string') at(k); return o[k]; }, has: (o, k) => { if (typeof k === 'string') at(k); return k in o; }, ownKeys: (o) => { all(); return Reflect.ownKeys(o); } });
    return { get state() { at(''); return s.state; }, attributes, get last_changed() { at(''); return s.last_changed; }, last_updated: s.last_updated };
  },
};
