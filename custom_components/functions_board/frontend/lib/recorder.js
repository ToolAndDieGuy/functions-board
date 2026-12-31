// Undo made by the write gateway (0.22.0, class Recorder): a change set. Each write made through a recorder is made
// through the gateway as any other, and kept with what was there before it, so it can be taken back (undo), made
// again (redo), and checked first: an undo whose item was changed somewhere else since (Home Assistant's editor,
// another board) says so instead of overwriting it. The board turns a recorder into an undo step with step().
//
// What it can record: a config saved, a registry entry updated or made (labels, categories), a label or category
// deleted with what has it, labels added to or taken off an entry, an entity filed under a category, a helper updated
// or made, a helper's value, an automation turned on or off, a setup-flow helper's settings or a new one. Anything
// else (the board's own data, a delete the restore engine takes back) is noted with note(): every undo step on the
// board is a recorder's.
//
// (0.37.1b6, one undo path) Every change the board makes to Home Assistant is one of these writes; an undo step's own
// hooks (onUndo, onRedo, a note's undo and redo) change only the board's own data. Something made by a write here
// (a helper, a setup-flow entry, a script) is named for later writes by who it is (a target: made(), entity()), so on
// Redo, when it is made again, they go to the new one; a label or category made again under a new id is followed the
// same way (this.ids).
import { canon } from './constants.js';
import { isNotFound, isUnsure } from './link.js';
import { errText } from './writer.js';

// lists of names (labels) compared whatever order Home Assistant keeps them in
const norm = (v) => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...v].sort() : v);
const ID_KEY = { entity: 'entity_id', device: 'device_id', area: 'area_id', floor: 'floor_id', label: 'label_id' };
// (0.37.2, R3) a registry entry by who it is: an entity by its registry id (kept when its entity id changes), a device
// by its id, an area by its area id; and the key an update of it is sent with
const regId = (r, x) => (r === 'entity' ? x.id || x.entity_id : r === 'area' ? x.area_id : x.id);
const regKey = (r, x) => (r === 'entity' ? x.entity_id : r === 'area' ? x.area_id : x.id);

// (0.36.2) an answer that never came (a time limit, the connection lost, the request not sent): the write may or may
// not have been made. Home Assistant saying no (an error with its code) is a write not made
const unsure = isUnsure;
const NOTHING = Symbol('not read');
// (0.37.1b6) what a step was before and is after, read as it is now (a label made again has another id): a function
// beforeOf/afterOf when it follows ids, else the value. Never an accessor defined on the step: V8 keeps the first such
// getter (and through it its Recorder and the board) in the shape it shares with every step made at that place, so a
// board taken off the page was never let go
const B = (s) => (typeof s.beforeOf === 'function' ? s.beforeOf() : s.before);
const A = (s) => (typeof s.afterOf === 'function' ? s.afterOf() : s.after);
// an undo step: its label read through labelOf when it follows a label made again (on the prototype, so no step has an
// accessor of its own; see above)
class UndoStep {
  get label() { return typeof this.labelOf === 'function' ? this.labelOf() : this.labelIs; }
  set label(v) { this.labelIs = v; this.labelOf = null; }
}
// the Recorder's writes: while one is in hand the change set isn't finished
const WRITES = ['saveConfig', 'registry', 'relabel', 'refile', 'helper', 'setValue', 'service', 'flowWrite', 'flowCreate'];
// how long an automation's new state is waited for after it was switched, and how often it is looked at
export const SWITCH_WAIT_MS = 2000;
export const SWITCH_LOOK_MS = 100;
// how long a change set that holds a write may be left, with none in hand, before the board makes it an undo step
// itself (core's _recSweep: no write without Undo because its caller never got to recording it)
export const REC_IDLE_MS = 8000;
// how long something just made is waited for in the registry before a write to it (it is registered a moment after)
export const TARGET_WAIT_MS = 10000;
// a label's own settings, as compared and made again
const LABEL_FIELDS = ['name', 'icon', 'color', 'description'];
const gone = (what) => Object.assign(new Error(`${what} isn't there, so it wasn't changed`), { code: 'gone' });
// a helper's value, as its state reads and as it is set (the values Tune's settings take)
const VALUE_DOMAINS = ['input_number', 'input_datetime'];
// (0.37.2, R1) a value as a helper's state reads, in one form: a number as a number, a time as HH:MM:SS; anything
// else (unavailable, a date and time) as it is
export function valueForm(dom, x) {
  if (x == null || x === '') return x ?? null;
  if (dom === 'input_number') { const n = Number(x); return Number.isFinite(n) ? n : x; }
  // (0.38.0rc20) a helper with a date: '2026-01-31 07:05' and '2026-01-31T07:05:00' are one moment
  const s = String(x).trim(), d = /^(\d{4}-\d\d-\d\d)(?:[T ](.+))?$/.exec(s);
  const time = (v) => { const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(v); return t ? [t[1], t[2], t[3] || '00'].map((y) => y.padStart(2, '0')).join(':') : null; };
  if (d) return d[2] == null ? d[1] : time(d[2]) ? d[1] + ' ' + time(d[2]) : x;
  return time(s) || x;
}
const labelLook = (l) => (l ? Object.fromEntries(LABEL_FIELDS.map((k) => [k, l[k] ?? null])) : 'gone');

// a write made on what the caller read (`on`): refused when that isn't what's there now
function onCheck(what, now, on) {
  if (on == null) { if (now) throw Object.assign(new Error(`${what} is there already, so nothing new was saved over it`), { code: 'taken' }); return; }
  if (!now || canon(now) !== canon(on)) throw Object.assign(new Error(`${what} was changed somewhere else since it was read; nothing was saved over it`), { code: 'stale' });
}

// (0.37.1, a fifth review: 14) a setup-flow helper's settings as one write of them leaves them, field by field: a field
// sent reads back as sent (empty and gone are one); one not sent is as it was, or gone (an options form clears what
// it isn't given); a folded section is looked into the same way. Anything else read is someone else's
const blankVal = (x) => x === undefined || x === null || x === '';
const sameVal = (a, b) => (blankVal(a) && blankVal(b)) || canon(a) === canon(b);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
export function flowFits(got, sent, was) {
  const g = got || {}, s = sent || {}, w = was || {};
  for (const k of new Set([...Object.keys(w), ...Object.keys(g), ...Object.keys(s)])) {
    if (k in s) {
      if (isObj(s[k]) && isObj(g[k])) { if (!flowFits(g[k], s[k], isObj(w[k]) ? w[k] : {})) return false; } else if (!sameVal(g[k], s[k])) return false;
    } else if (!blankVal(g[k]) && canon(g[k]) !== canon(w[k])) return false;
  }
  return true;
}

export class Recorder {
  // w: the write gateway; link: the board's Link (reads only); opt: { state(entity_id) } the state the board holds
  constructor(w, link, opt = {}) {
    this.w = w;
    this.link = link;
    this.state = opt.state || (() => null);
    // (0.37.1) a wait inside a write (the board's clock): how the states of automations just switched are given a
    // moment to arrive. With none, nothing is waited for
    this.pause = opt.pause || (async () => {});
    this.steps = [];
    // (0.37.1, N29) what the board needs to know to never lose a step: a write in hand (busy), whether this change
    // set has been made an undo step (stepped), and what its automations did when they were switched (switches)
    this.busy = 0;
    this.stepped = false;
    this.at = Date.now();
    this.switches = [];
    for (const name of WRITES) {
      const run = this[name].bind(this);
      this[name] = async (...a) => { this.busy++; try { return await run(...a); } finally { this.busy--; this.at = Date.now(); } };
    }
    // (0.36.0) a label deleted and made again has a new id: the labels lists this recorder took back or makes again
    // are read through this map (old id → the id it has now)
    this.ids = new Map();
    // (0.37.2, R3) what an Undo couldn't give back (a label or category's holder that is gone, or another thing has its
    // entity id now): { what, who }, for the board to say
    this.unresolved = [];
  }
  // (0.37.1b6) categories too: a category made again has a new id as a label does
  idOf(x) { return typeof x === 'string' && this.ids.has(x) ? this.ids.get(x) : x; }
  _ids(v) { return Array.isArray(v) ? v.map((x) => this.idOf(x)) : v; }
  _mapped(o) {
    if (!o) return o;
    let out = o;
    if (Array.isArray(o.labels)) out = Object.assign({}, out, { labels: this._ids(o.labels) });
    if (o.categories && typeof o.categories === 'object') out = Object.assign({}, out, { categories: Object.fromEntries(Object.entries(o.categories).map(([k, v]) => [k, this.idOf(v)])) });
    return out;
  }

  // ---- targets (0.37.1b6): an entity named by who it is, found in the registry each time a write is applied. A string
  // is an entity id as it is; a target is { find(ms), name }. made(): the entity of what this change set made last (a
  // helper, a setup-flow entry), whatever id it has now (Redo makes it again under another); entity(test): the one
  // entity the test picks (a script or automation saved under an id the board chose)
  // (0.37.2) found once by the registry's whole list, then looked at by its entity id while it is still the one (one
  // read, not the whole list for every write to it: a template helper's label and category took long enough that the
  // studio's save landed after the person had moved on)
  entity(test, name = 'what was made') {
    let last = null;
    const find = async (ms) => {
      if (last) {
        const e = await this.link.ask({ type: 'config/entity_registry/get', entity_id: last }, { optional: 'looked at again: it may be gone or renamed', fallback: null }).catch(() => null);
        if (e && test(e)) return e;
      }
      const e = await this.w.find(test, ms);
      last = e ? e.entity_id : null;
      return e;
    };
    return { target: true, name, find };
  }
  made(extra, name) {
    const s = [...this.steps].reverse().find((x) => x.who);
    if (!s) return null;
    return this.entity((x) => s.who(x) && (!extra || extra(x)), name);
  }
  async _at(t, ms) {
    if (typeof t === 'string') return t;
    const e = t ? await t.find(ms) : null;
    return e ? e.entity_id : null;
  }
  // the entity id a target has now (waited for: it may be registered a moment after it was made); a string as it is
  idNow(t) { return this._at(t, TARGET_WAIT_MS); }
  // (0.37.1b6) a write to something this change set made, taken back with it: while it is taken back the thing it
  // was made to is gone (Undo deleted it), which is as the step was left; Redo makes it again first. Gone at any other
  // time (or a thing named by its entity id) is a change
  _goneWant(t, step) { return typeof t !== 'string' && step.back ? B(step) : null; }
  _whoName(t) { return typeof t === 'string' ? t : (t && t.name) || 'what was made'; }

  // ---- what's there now (each null when there's nothing). strict (0.23.1): read before a write, so only Home
  // Assistant saying it isn't there counts as nothing; any other failure refuses the write, because an undo built on
  // a guess could delete or blank something that was there all along
  // (0.36.2, D15) also when only comparing (not strict): a read that failed is never taken as "not there", so a
  // check can't pass on a connection that dropped; it says it couldn't tell (code unreadable)
  async _read(strict, what, run) {
    try { return await run(); } catch (e) {
      if (isNotFound(e)) return null;
      if (!strict) throw Object.assign(new Error(`${what} couldn't be read to check it (${errText(e)})`), { code: 'unreadable', cause: e });
      throw Object.assign(new Error(`${what} couldn't be read before changing it, so the change couldn't be taken back; nothing was changed (${errText(e)})`), { code: 'unreadable', cause: e });
    }
  }
  // (0.36.2, B05) a write whose answer didn't come (a time limit, the connection lost) may have been made anyway: what's
  // there now is read; not made (as it was), the error stands; made (as it was asked), the step is kept and it's done;
  // not known, the step is kept too, so Undo can put back what was there, and the error says so
  async _written(step, run) {
    try { step.result = await run(); return this._push(step); } catch (e) {
      if (!unsure(e)) throw e;
      let now = NOTHING;
      try { now = await step.now(); } catch (x) { now = NOTHING; }
      if (now !== NOTHING && canon(now) === canon(B(step))) throw e;
      this._push(step);
      if (now !== NOTHING && canon(now) === canon(A(step))) return undefined;
      throw Object.assign(new Error(`Home Assistant didn't answer (${errText(e)}), so whether the change was made isn't known. Undo puts back what was there, if it was made.`), { code: 'unknown_outcome', cause: e });
    }
  }
  _cfg(dom, id, strict) {
    return this._read(strict, `${dom} ${id}`, () => this.link.api('GET', `config/${dom}/config/${encodeURIComponent(id)}`, undefined, { optional: 'one not saved yet has no stored config' }));
  }
  _entry(reg, data, strict) {
    if (reg === 'entity') return this._read(strict, data.entity_id, () => this.link.ask({ type: 'config/entity_registry/get', entity_id: data.entity_id }, { optional: 'an entity set up in YAML has no registry entry' }));
    if (reg === 'category') {
      return this._read(strict, `category ${data.category_id}`, async () => {
        const list = await this.link.ask({ type: 'config/category_registry/list', scope: data.scope }, { optional: 'read to compare, nothing changed' });
        return (list || []).find((c) => c.category_id === data.category_id) || null;
      });
    }
    return this._read(strict, `${reg} ${data[ID_KEY[reg]]}`, async () => {
      const list = await this.link.ask({ type: `config/${reg}_registry/list` }, { optional: 'read to compare, nothing changed' });
      return (list || []).find((x) => x[ID_KEY[reg]] === data[ID_KEY[reg]] || x.id === data[ID_KEY[reg]]) || null;
    });
  }
  _helper(dom, id, strict) {
    return this._read(strict, `${dom} ${id}`, async () => {
      const list = await this.link.ask({ type: dom + '/list' }, { optional: 'read to compare, nothing changed' });
      return (list || []).find((x) => String(x.id) === String(id)) || null;
    });
  }
  _push(s) { this.steps.push(s); this.at = Date.now(); return s.result; }
  // what's stored now for a write of lib/change.js ({ dom, id } a config; { helper, id } a helper), read strictly;
  // { entry } a setup-flow helper's settings as its options form gives them (null when the form can't be read, which
  // is never what a tool built on)
  read(w) { return w.entry ? this._flowValues(w.entry) : w.helper ? this._helper(w.helper, w.id, true) : this._cfg(w.dom, w.id, true); }
  async _flowValues(entryId) { const r = await this.w.flowRead(entryId, { optional: 'read to compare, nothing changed', fallback: null }); return r ? r.values : null; }

  // ---- writes, recorded
  // opt.on (0.36.11): what the caller built `cfg` on, as it read it. The write is refused when what's stored isn't that
  // any more (code `stale`: someone changed it meanwhile, and saving would undo their change), or, with on: null (a new
  // one), when something is stored under the id already (code `taken`). It's the same read the undo is made from.
  async saveConfig(dom, id, cfg, opt = {}) {
    const before = await this._cfg(dom, id, true);
    if ('on' in opt) onCheck(`${dom} ${id}`, before, opt.on);
    return this._written({
      undo: () => (before ? this.w.saveConfig(dom, id, before) : this.w.deleteConfig(dom, id)),
      redo: () => this.w.saveConfig(dom, id, cfg),
      now: () => this._cfg(dom, id), before, after: cfg,
    }, () => this.w.saveConfig(dom, id, cfg));
  }
  async registry(reg, op, data, opt = {}) {
    if (op === 'update') {
      const fields = Object.keys(data).filter((k) => k !== ID_KEY[reg] && !(reg === 'category' && (k === 'scope' || k === 'category_id')));
      const was = await this._entry(reg, data, true);
      const keyOf = reg === 'category' ? { scope: data.scope, category_id: data.category_id } : { [ID_KEY[reg]]: data[ID_KEY[reg]] };
      // (0.22.2) categories: Home Assistant keeps the scopes an update doesn't name, so only the scopes written are
      // taken back (one that had none is named with null) and compared
      const scopes = data.categories && typeof data.categories === 'object' ? Object.keys(data.categories) : null;
      const cats = (c) => Object.fromEntries(scopes.map((sc) => [sc, (c || {})[sc] ?? null]));
      const val = (e, f) => (f === 'categories' && scopes ? cats(e && e.categories) : e ? e[f] ?? null : null);
      const before = Object.assign({}, keyOf, Object.fromEntries(fields.map((f) => [f, val(was, f)])));
      const pick = (e) => (e ? Object.fromEntries(fields.map((f) => [f, norm(val(e, f))])) : null);
      const step = {
        undo: () => this.w.registry(reg, 'update', this._mapped(before)),
        redo: () => this.w.registry(reg, 'update', this._mapped(data)),
        now: async () => pick(await this._entry(reg, data)),
      };
      // what it was and what it left, read through the label ids as they are now
      step.beforeOf = () => pick(this._mapped(before));
      step.afterOf = () => pick(this._mapped(data));
      return this._written(step, () => this.w.registry(reg, op, data));
    }
    // (0.36.0) a label deleted (Home Assistant takes it off everything that has it, so a merge moves those first):
    // taken back by making it again with its name, icon, color and description, under a new id that the rest of the
    // change set follows (this.ids); made again by deleting it under the id it has then. (0.36.1) Deleted only while
    // nothing has it and it's as it was: checked from a fresh read at the moment it's deleted, the first time and on
    // every redo, so a holder added meanwhile (here or elsewhere) is never stripped of it
    // (0.37.1b6) a label deleted while things have it (a function deleted: Home Assistant takes it off them): what has
    // it is noted. Undo makes it again (the rest of the change set follows its new id) and puts it back on each of
    // those still there; Redo deletes it again only while nothing new has it and it is as Undo made it
    // (0.37.2, R7) opt.ours: what the change set puts back itself (entity ids), never taken for something new given it
    if (op === 'delete' && reg === 'label' && opt.strip) return this._stripLabel(data.label_id, opt.ours);
    if (op === 'delete' && reg === 'category' && opt.strip) return this._stripCategory(data.scope, data.category_id, opt.ours);
    if (op === 'delete' && reg === 'label') {
      const was = await this._entry('label', data, true);
      if (!was) throw new Error(`a recorder can't take back deleting label ${data.label_id}: it isn't there`);
      const fields = Object.fromEntries(LABEL_FIELDS.filter((k) => was[k] != null).map((k) => [k, was[k]]));
      await this._labelFree(data.label_id, fields);
      const result = await this.w.registry('label', 'delete', { label_id: data.label_id });
      const old = data.label_id, cur = () => (this.ids.has(old) ? this.ids.get(old) : old);
      return this._push({
        result,
        undo: async () => { const again = await this.w.registry('label', 'create', fields); this.ids.set(old, again.label_id); },
        redo: async () => { await this._labelFree(cur(), fields); return this.w.registry('label', 'delete', { label_id: cur() }); },
        now: async () => labelLook(await this._entry('label', { label_id: cur() })), before: labelLook(fields), after: 'gone',
      });
    }
    if (op === 'create' && (reg === 'label' || reg === 'category')) {
      const made = await this.w.registry(reg, op, data);
      const first = reg === 'label' ? made.label_id : made.category_id;
      const s = {
        result: made,
        id: first,
        // (0.36.1) a label made is taken back only while nothing has it and it's as it was made
        // (0.37.1b6) a category too: only while nothing is filed under it (Home Assistant would take it off them)
        undo: async () => {
          if (reg === 'label') await this._labelFree(s.id, data);
          else await this._categoryFree(data.scope, s.id);
          return this.w.registry(reg, 'delete', reg === 'label' ? { label_id: s.id } : { scope: data.scope, category_id: s.id });
        },
        // (0.37.1b6) made again under a new id: the rest of the change set follows it
        redo: async () => { const again = await this.w.registry(reg, 'create', data); s.id = reg === 'label' ? again.label_id : again.category_id; this.ids.set(first, s.id); },
        // (0.37.1b6) made (as this left it): it is there, and, to be taken back, nothing has it or is filed under it but
        // what this change set gave it (Undo would be refused part way: what came before it was undone already). Taken
        // back: still gone, and nothing has its name (Redo couldn't make it again)
        check: async (dir) => {
          const e = await this._entry(reg, reg === 'label' ? { label_id: s.id } : { scope: data.scope, category_id: s.id });
          if (s.back) return !e && !(await this._named(reg, data));
          if (!e || dir !== 'undo') return !!e;
          if (reg === 'label') {
            if (JSON.stringify(labelLook(e)) !== JSON.stringify(labelLook(data))) return false;
            const given = await this._given(first), has = await this._holders(s.id);
            return ['entity', 'device', 'area'].every((r) => has[r].every((x) => given[r].has(r === 'entity' ? has.eid.get(x) || x : x)));
          }
          const filed = await this._filed(first, data.scope);
          return (await this._filedUnder(data.scope, s.id)).every((x) => filed.has(x.eid));
        },
      };
      return this._push(s);
    }
    throw new Error(`a recorder can't take back ${reg} ${op}`);
  }
  // (0.36.1) labels added to or taken off a registry entry (entity, device or area) as a change, not as a list: each
  // time it's applied (now, on undo, on redo) the entry is read fresh and only these labels change, so labels given
  // to it meanwhile, here or elsewhere, are kept. Only what actually changes is recorded (a label it already had
  // isn't taken off by undo); null, and nothing written, when nothing would change
  // (0.37.1b6) id may be a target (an entity made in this change set, found by who it is each time)
  async relabel(reg, id, add = [], remove = []) {
    const keyOf = (x) => ({ [ID_KEY[reg]]: x }), who = `${reg} ${this._whoName(id)}`;
    const at = (ms) => this._at(id, ms);
    const id0 = await at(TARGET_WAIT_MS);
    const was = id0 ? await this._entry(reg, keyOf(id0), true) : null;
    if (!was) throw gone(`${who}`);
    const had = new Set(was.labels || []);
    const adds = this._ids(add).filter((x) => !had.has(x)), rems = this._ids(remove).filter((x) => had.has(x));
    if (!adds.length && !rems.length) return null;
    const apply = async (plus, minus) => {
      const cur = await at(TARGET_WAIT_MS);
      const e = cur ? await this._entry(reg, keyOf(cur), true) : null;
      if (!e) throw gone(who);
      const P = this._ids(plus), M = new Set(this._ids(minus));
      const labels = (e.labels || []).filter((x) => !M.has(x));
      P.forEach((x) => { if (!labels.includes(x)) labels.push(x); });
      if (labels.length === (e.labels || []).length && labels.every((x) => (e.labels || []).includes(x))) return null;
      return this.w.registry(reg, 'update', Object.assign({}, keyOf(cur), { labels }));
    };
    // compared on these labels only: has each, or not
    const look = (labels) => Object.fromEntries(this._ids(adds.concat(rems)).map((x) => [x, (labels || []).includes(x)]));
    const step = {
      gives: { reg, labels: adds, at: () => at(0) },
      undo: () => apply(rems, adds),
      redo: () => apply(adds, rems),
      now: async () => { const cur = await at(0); const e = cur ? await this._entry(reg, keyOf(cur)) : null; return e ? look(e.labels) : this._goneWant(id, step); },
    };
    step.beforeOf = () => look(this._ids(rems));
    step.afterOf = () => look(this._ids(adds));
    return this._written(step, () => apply(adds, rems));
  }
  // (0.36.1) a label may be deleted only while nothing has it (entities, devices, areas: read now) and it's as it was
  // (its name, icon, color and description); otherwise refused, nothing deleted
  async _labelFree(lid, fields) {
    const lab = await this._entry('label', { label_id: lid }, true);
    if (!lab) throw Object.assign(new Error(`label ${lid} isn't there`), { code: 'gone' });
    if (JSON.stringify(labelLook(lab)) !== JSON.stringify(labelLook(fields))) {
      throw Object.assign(new Error(`label "${lab.name || lid}" was changed somewhere else, so it wasn't deleted`), { code: 'changed_elsewhere' });
    }
    const lists = await Promise.all(['entity', 'device', 'area'].map((r) => this._read(true, `the ${r} registry`, () => this.link.ask({ type: `config/${r}_registry/list` }, { optional: 'read to compare, nothing changed' }))));
    const n = lists.reduce((sum, list) => sum + (list || []).filter((x) => (x.labels || []).includes(lid)).length, 0);
    if (n) throw Object.assign(new Error(`label "${lab.name || lid}" is on ${n} item${n === 1 ? '' : 's'} now, so it wasn't deleted`), { code: 'label_in_use' });
  }
  // (0.37.1b6) an entity filed under a category (a function's): only when it has none in that scope, so one filed
  // elsewhere is left where it is; Undo takes it out while it's still there, Redo files it again only while it has
  // none. null, and nothing written, when it has one already. target: an entity id, or a target
  async refile(target, scope, category) {
    const who = this._whoName(target), at = (ms) => this._at(target, ms);
    const read = async (ms, strict) => { const cur = await at(ms); return cur ? this._entry('entity', { entity_id: cur }, strict) : null; };
    const e0 = await read(TARGET_WAIT_MS, true);
    if (!e0) throw gone(who);
    if ((e0.categories || {})[scope]) return null;
    const apply = async (file) => {
      const e = await read(TARGET_WAIT_MS, true);
      if (!e) throw gone(who);
      const has = (e.categories || {})[scope] ?? null, cat = this.idOf(category);
      if (file ? has : has !== cat) return null;
      return this.w.registry('entity', 'update', { entity_id: e.entity_id, categories: { [scope]: file ? cat : null } });
    };
    const step = {
      files: { scope, category, at: () => at(0) },
      undo: () => apply(false),
      redo: () => apply(true),
      now: async () => { const e = await read(0, false); return e ? ((e.categories || {})[scope] ?? null) : typeof target !== 'string' && step.back ? B(step) : 'gone'; },
      before: null,
    };
    step.afterOf = () => this.idOf(category);
    return this._written(step, () => apply(true));
  }
  // (0.37.1b6) what has a label now, read strictly: { entity, device, area } of ids, and eid (an entity's registry id →
  // its entity id now).
  // (0.37.2, a review: R3) an entity by its registry id, which stays when its entity id is changed: by its entity id
  // alone, Undo gave the label back to whatever had that entity id by then (another automation made under the old id)
  async _holders(lid) {
    const out = { eid: new Map() };
    for (const r of ['entity', 'device', 'area']) {
      const list = await this._read(true, `the ${r} registry`, () => this.link.ask({ type: `config/${r}_registry/list` }, { optional: 'read to compare, nothing changed' }));
      out[r] = (list || []).filter((x) => (x.labels || []).includes(lid)).map((x) => regId(r, x));
      if (r === 'entity') (list || []).forEach((x) => out.eid.set(regId(r, x), x.entity_id));
    }
    return out;
  }
  // the registry lists, read once each (strictly): an entry found by its registry id
  async _lists(regs) {
    const out = {};
    for (const r of regs) {
      const list = await this._read(true, `the ${r} registry`, () => this.link.ask({ type: `config/${r}_registry/list` }, { optional: 'read to compare, nothing changed' }));
      out[r] = new Map((list || []).map((x) => [regId(r, x), x]));
    }
    return out;
  }
  // (0.37.2, R7) what this change set put back itself (the items it deleted, made again by Undo) by their entity ids
  // now, as registry ids: they had it when the step that deleted the label was made, and Undo gave it them again
  async _oursIds(ours, eid) {
    const ids = ours ? (await ours()) || [] : [];
    const back = new Map([...eid].map(([rid, e]) => [e, rid]));
    return new Set(ids.map((x) => back.get(x) || x));
  }
  async _labelNamed(name) {
    const list = await this._read(false, 'the labels', () => this.link.ask({ type: 'config/label_registry/list' }, { optional: 'read to compare, nothing changed' }));
    return (list || []).find((l) => String(l.name).toLowerCase() === String(name).toLowerCase()) || null;
  }
  async _named(reg, data) {
    if (reg === 'label') return !!(await this._labelNamed(data.name));
    const list = await this._read(false, 'the categories', () => this.link.ask({ type: 'config/category_registry/list', scope: data.scope }, { optional: 'read to compare, nothing changed' }));
    return (list || []).some((c) => String(c.name).toLowerCase() === String(data.name).toLowerCase());
  }
  // (0.37.1b6) what this change set gave a label (its relabel steps not taken back), and filed under a category (its
  // refile steps), by who each is now: { entity, device, area } of Sets; a Set of entity ids
  async _given(lid) {
    const out = { entity: new Set(), device: new Set(), area: new Set() };
    for (const x of this.steps) {
      if (x.back || !x.gives || !x.gives.labels.includes(lid)) continue;
      const id = await x.gives.at();
      if (id) out[x.gives.reg].add(id);
    }
    return out;
  }
  async _filed(cid, scope) {
    const out = new Set();
    for (const x of this.steps) {
      if (x.back || !x.files || x.files.category !== cid || x.files.scope !== scope) continue;
      const id = await x.files.at();
      if (id) out.add(id);
    }
    return out;
  }
  // (0.37.2, a recheck: F2) an entry read again just before a write to it, by who it is: an entity by the entity id it
  // was last seen under, taken only while it is still the one (its registry id), else found again by its registry id;
  // a device or an area by its id. null: gone. (The whole lists were read once, and another write could come between:
  // the label went to whatever had the old entity id by then, and labels given meanwhile were written over)
  async _fresh(r, rid, guess) {
    if (r === 'entity') {
      const e = guess ? await this._entry('entity', { entity_id: guess }, true) : null;
      if (e && regId(r, e) === rid) return e;
      return (await this._lists(['entity'])).entity.get(rid) || null;
    }
    return this._entry(r, { [ID_KEY[r]]: rid }, true);
  }
  // (0.37.2, a recheck: F4) Redo's delete with no answer: read back as the first delete is. Gone, done; still there, the
  // error (not deleted); not known, noted (s.tried: the next Redo, or the check, takes it as gone when it is)
  async _redoDeleted(s, run, look, what) {
    try { return await run(); } catch (e) {
      if (!unsure(e)) throw e;
      let now = NOTHING;
      try { now = await look(); } catch (x) { now = NOTHING; }
      if (now !== NOTHING && now) throw e;
      if (now === NOTHING) { s.tried = true; throw Object.assign(new Error(`Home Assistant didn't answer (${errText(e)}), and whether ${what} was deleted couldn't be read: Redo again finishes it.`), { code: 'unknown_outcome', cause: e }); }
      return undefined;
    }
  }
  // (0.37.2, R6) a delete whose answer never came: read back. Still there, not deleted (the error stands, no step);
  // gone, deleted (the step is kept, and it's done); not known, the step is kept and that is said
  async _deleted(s, run, look, what) {
    try { s.result = await run(); } catch (e) {
      if (!unsure(e)) throw e;
      let now = NOTHING;
      try { now = await look(); } catch (x) { now = NOTHING; }
      if (now !== NOTHING && now) throw e;
      this._push(s);
      if (now === NOTHING) throw Object.assign(new Error(`Home Assistant didn't answer (${errText(e)}), and whether ${what} was deleted couldn't be read: Undo makes it again, if it was.`), { code: 'unknown_outcome', cause: e });
      return undefined;
    }
    return this._push(s);
  }
  async _stripLabel(lid, ours) {
    const was = await this._entry('label', { label_id: lid }, true);
    if (!was) throw gone(`label ${lid}`);
    const fields = Object.fromEntries(LABEL_FIELDS.filter((k) => was[k] != null).map((k) => [k, was[k]]));
    const had = await this._holders(lid);
    const cur = () => this.idOf(lid);
    const s = {
      undo: async () => {
        // (an Undo that stopped after making it again carries on with what had it)
        if (!s.again || !(await this._entry('label', { label_id: cur() }, true))) {
          const again = await this.w.registry('label', 'create', fields);
          this.ids.set(lid, again.label_id);
          s.again = true;
        }
        const lists = await this._lists(['entity', 'device', 'area']);
        for (const r of ['entity', 'device', 'area']) {
          for (const x of had[r]) {
            const seen = lists[r].get(x);
            // (0.37.2, F2) read again just before the write, by who it is, and its labels as they are then
            const e = seen ? await this._fresh(r, x, regKey(r, seen)) : null;
            // (0.37.2, R3) gone, or another thing has its entity id now: left alone, and said
            if (!e) { this.unresolved.push({ what: fields.name || lid, who: r === 'entity' ? had.eid.get(x) || x : x }); continue; }
            if ((e.labels || []).includes(cur())) continue;
            await this.w.registry(r, 'update', { [ID_KEY[r]]: regKey(r, e), labels: (e.labels || []).concat([cur()]) });
          }
        }
      },
      redo: async () => {
        // (0.37.2, F4) a Redo before sent its delete and heard nothing: gone now, it is done
        if (s.tried && !(await this._entry('label', { label_id: cur() }, true))) { s.tried = false; s.again = false; return undefined; }
        if (!(await s.check('redo'))) throw Object.assign(new Error(`label "${fields.name || lid}" was changed or given to something else since, so it wasn't deleted`), { code: 'changed_elsewhere' });
        s.again = false;
        return this._redoDeleted(s, () => this.w.registry('label', 'delete', { label_id: cur() }), () => this._entry('label', { label_id: cur() }), `label "${fields.name || lid}"`);
      },
      // deleted (as this left it): it is still gone, and, to be made again, no label has its name; taken back: it is as
      // Undo made it, and nothing has it that didn't when it was deleted (but what this change set put back itself)
      check: async (dir) => {
        const lab = await this._entry('label', { label_id: cur() });
        // (0.37.2, F4) a Redo whose delete wasn't answered, and it is gone: as that Redo meant to leave it
        if (s.back && s.tried && !lab) return true;
        // (an Undo that stopped after making it again: it is there, as made, and the rest of Undo carries on)
        if (!s.back && s.again) return !!lab && JSON.stringify(labelLook(lab)) === JSON.stringify(labelLook(fields));
        if (!s.back) return !lab && (dir !== 'undo' || !(await this._labelNamed(fields.name)));
        if (!lab || JSON.stringify(labelLook(lab)) !== JSON.stringify(labelLook(fields))) return false;
        const now = await this._holders(cur()), mine = await this._oursIds(ours, now.eid);
        return ['entity', 'device', 'area'].every((r) => now[r].every((x) => had[r].includes(x) || mine.has(x)));
      },
    };
    return this._deleted(s, () => this.w.registry('label', 'delete', { label_id: lid }), () => this._entry('label', { label_id: lid }), `label "${fields.name || lid}"`);
  }
  // (0.37.1b6) a category of a scope: its entry, and what is filed under it now ([{ rid, eid }]: registry id, entity id)
  async _category(scope, cid) { return this._entry('category', { scope, category_id: cid }, true); }
  async _filedUnder(scope, cid) {
    const list = await this._read(true, 'the entity registry', () => this.link.ask({ type: 'config/entity_registry/list' }, { optional: 'read to compare, nothing changed' }));
    return (list || []).filter((e) => (e.categories || {})[scope] === cid).map((e) => ({ rid: regId('entity', e), eid: e.entity_id }));
  }
  async _categoryFree(scope, cid) {
    const n = (await this._filedUnder(scope, cid)).length;
    if (n) throw Object.assign(new Error(`a category has ${n} item${n === 1 ? '' : 's'} filed under it now, so it wasn't deleted`), { code: 'category_in_use' });
  }
  async _stripCategory(scope, cid, ours) {
    const was = await this._category(scope, cid);
    if (!was) throw gone(`category ${cid}`);
    const fields = Object.fromEntries(['name', 'icon'].filter((k) => was[k] != null).map((k) => [k, was[k]]));
    const had = await this._filedUnder(scope, cid), hadIds = had.map((x) => x.rid);
    const cur = () => this.idOf(cid);
    const named = async () => {
      const list = await this._read(false, 'the categories', () => this.link.ask({ type: 'config/category_registry/list', scope }, { optional: 'read to compare, nothing changed' }));
      return (list || []).some((c) => String(c.name).toLowerCase() === String(fields.name).toLowerCase());
    };
    const s = {
      undo: async () => {
        if (!s.again || !(await this._category(scope, cur()))) {
          const again = await this.w.registry('category', 'create', Object.assign({ scope }, fields));
          this.ids.set(cid, again.category_id);
          s.again = true;
        }
        // filed again, each still there (by its registry id) and filed nowhere else in that scope meanwhile
        const ents = (await this._lists(['entity'])).entity;
        for (const x of had) {
          const seen = ents.get(x.rid);
          // (0.37.2, F2) read again just before the write, by who it is
          const e = seen ? await this._fresh('entity', x.rid, seen.entity_id) : null;
          if (!e) { this.unresolved.push({ what: fields.name || cid, who: x.eid }); continue; }
          if ((e.categories || {})[scope]) continue;
          await this.w.registry('entity', 'update', { entity_id: e.entity_id, categories: { [scope]: cur() } });
        }
      },
      redo: async () => {
        if (s.tried && !(await this._category(scope, cur()))) { s.tried = false; s.again = false; return undefined; }
        if (!(await s.check('redo'))) throw Object.assign(new Error(`a category was changed or had something filed under it since, so it wasn't deleted`), { code: 'changed_elsewhere' });
        s.again = false;
        return this._redoDeleted(s, () => this.w.registry('category', 'delete', { scope, category_id: cur() }), () => this._entry('category', { scope, category_id: cur() }), `category "${fields.name || cid}"`);
      },
      check: async (dir) => {
        const c = await this._entry('category', { scope, category_id: cur() });
        if (s.back && s.tried && !c) return true;
        if (!s.back && s.again) return !!c && ['name', 'icon'].every((k) => (c[k] ?? null) === (fields[k] ?? null));
        if (!s.back) return !c && (dir !== 'undo' || !(await named()));
        if (!c || ['name', 'icon'].some((k) => (c[k] ?? null) !== (fields[k] ?? null))) return false;
        const now = await this._filedUnder(scope, cur()), mine = await this._oursIds(ours, new Map(now.map((x) => [x.rid, x.eid])));
        return now.every((x) => hadIds.includes(x.rid) || mine.has(x.rid));
      },
    };
    return this._deleted(s, () => this.w.registry('category', 'delete', { scope, category_id: cid }), () => this._entry('category', { scope, category_id: cid }), `category "${fields.name || cid}"`);
  }
  async helper(dom, op, data, opt = {}) {
    const hid = data[dom + '_id'];
    if (op === 'update') {
      const was = await this._helper(dom, hid, true);
      if ('on' in opt) onCheck(`${dom} ${hid}`, was, opt.on);
      if (!was) throw new Error(`a recorder can't take back an update of ${dom} ${hid}: it isn't there`);
      const before = was ? Object.assign({}, was, { [dom + '_id']: hid }) : null;
      if (before) delete before.id;
      const strip = (x) => { if (!x) return null; const o = Object.assign({}, x); delete o.id; delete o[dom + '_id']; return o; };
      return this._written({
        undo: () => this.w.helper(dom, 'update', before),
        redo: () => this.w.helper(dom, 'update', data),
        now: async () => strip(await this._helper(dom, hid)), before: strip(before), after: strip(data),
      }, () => this.w.helper(dom, op, data));
    }
    if (op === 'create') {
      const made = await this.w.helper(dom, op, data);
      // (0.37.1, a third review: 13) compared as it was made, not only whether it is there: one renamed or edited
      // since is a change, and Undo asks before deleting it. What it was made as is Home Assistant's answer (its id
      // aside: one made again has another); a read that fails is no answer either way (_helper throws, unreadable)
      const look = (x) => { if (!x) return null; const o = Object.assign({}, x); delete o.id; return o; };
      const s = {
        result: made, id: made && made.id,
        // (0.37.1b6) its entity, whatever id it has now (made(): later writes to it follow it when Redo makes it again)
        who: (x) => x.platform === dom && String(x.unique_id) === String(s.id),
        undo: () => this.w.helper(dom, 'delete', { [dom + '_id']: s.id }),
        redo: async () => { const again = await this.w.helper(dom, 'create', data); s.id = again && again.id; s.after = look(again); },
        now: async () => look(await this._helper(dom, s.id)), before: null, after: look(made),
      };
      return this._push(s);
    }
    throw new Error(`a recorder can't take back ${dom} ${op}`);
  }
  // (0.37.1b6) a helper's value set (a setting's: an input_number or input_datetime). target: an entity id, or a target
  // (a helper this change set made). Compared as states, in one form (valueForm: 7 and 7.0 are one number, 7:05 and
  // 07:05:00 one time).
  // (0.37.2, a review: R1) What the step left is what was asked, never the state seen after: a value another editor set
  // while the service ran was taken for this step's, and Undo put the old one over it without asking. An answer that
  // never came is waited on for the state a moment, as an automation switched is: still as it was, not made (the error
  // stands); as asked, done; anything else, a step all the same and not known
  async setValue(target, v) {
    const who = this._whoName(target), at = (ms) => this._at(target, ms);
    const eid = await at(TARGET_WAIT_MS);
    if (!eid) throw gone(who);
    const dom = eid.split('.')[0];
    if (!VALUE_DOMAINS.includes(dom)) throw new Error(`a recorder can't take back setting the value of ${eid}`);
    const form = (x) => valueForm(dom, x);
    const stateOf = (id) => form((this.state(id) || {}).state ?? null);
    const set = async (x) => {
      const id = await at(TARGET_WAIT_MS);
      if (!id) throw gone(who);
      // (0.38.0rc20) as the helper holds it: a date and a time, a date, or a time of day (Home Assistant refuses a
      // time alone for one that has a date)
      const key = /^\d{4}-\d\d-\d\d[T ]/.test(String(x)) ? 'datetime' : /^\d{4}-\d\d-\d\d$/.test(String(x)) ? 'date' : 'time';
      return dom === 'input_datetime' ? this.w.service('input_datetime', 'set_datetime', { entity_id: id, [key]: x })
        : this.w.service('input_number', 'set_value', { entity_id: id, value: +x });
    };
    const before = stateOf(eid);
    const step = {
      undo: () => (before == null ? null : set(before)),
      redo: () => set(v),
      now: async () => { const id = await at(0); return id ? stateOf(id) : this._goneWant(target, step); },
      before, after: form(v),
    };
    try { step.result = await set(v); } catch (e) {
      if (!unsure(e)) throw e;
      for (let waited = 0; waited < SWITCH_WAIT_MS && canon(stateOf(eid)) === canon(before); waited += SWITCH_LOOK_MS) await this.pause(SWITCH_LOOK_MS);
      const now = stateOf(eid);
      if (canon(now) === canon(before)) throw e;
      this._push(step);
      if (canon(now) === canon(step.after)) return undefined;
      throw Object.assign(new Error(`Home Assistant didn't answer (${errText(e)}), and ${eid} is ${now} now, not what was asked: Undo puts back what was there, if it was set.`), { code: 'unknown_outcome', cause: e });
    }
    return this._push(step);
  }
  // an automation turned on or off (one entity id or a list): taken back to what each was.
  // (0.37.1, N30, N40) What is recorded is what happened to each, not what was asked: the service's answer says
  // nothing of which of a group switched, and may not come at all. So each automation's state is looked at after
  // (given a moment: the state comes as an event of its own), and
  //  - whatever switched is a step, taken back to what it was, whether the answer came, was lost or was an error;
  //  - nothing switched and Home Assistant said no: the error, and no step (nothing was changed);
  //  - nothing switched and no answer came: a step all the same (it may yet switch), and `unknown_outcome`.
  // this.switches gets { to, switched, not } for the caller to say.
  async service(domain, service, data, target) {
    if (domain !== 'automation' || !['turn_on', 'turn_off'].includes(service)) throw new Error(`a recorder can't take back ${domain}.${service}`);
    const all = [].concat((target && target.entity_id) || (data && data.entity_id) || []);
    const stateOf = (id) => (this.state(id) || {}).state || null;
    // (0.22.2) only those that were on or off are taken back and compared: one unavailable stays so, and isn't a
    // change somewhere else
    const ids = all.filter((id) => ['on', 'off'].includes(stateOf(id)));
    const was = Object.fromEntries(ids.map((id) => [id, stateOf(id)]));
    const to = service === 'turn_on' ? 'on' : 'off';
    const states = () => Object.fromEntries(ids.map((id) => [id, stateOf(id)]));
    let result, err = null;
    try { result = await this.w.service(domain, service, data, target); } catch (e) { err = e; }
    // a refusal before anything was sent (the mode, no snapshot) changed nothing: no need to look
    const sent = !err || unsure(err) || !['not_set_up', 'no_snapshot'].includes(err.code);
    for (let waited = 0; sent && waited < SWITCH_WAIT_MS && !ids.every((id) => stateOf(id) === to); waited += SWITCH_LOOK_MS) await this.pause(SWITCH_LOOK_MS);
    const switched = ids.filter((id) => was[id] !== to && stateOf(id) === to), not = ids.filter((id) => stateOf(id) !== to);
    this.switches.push({ to, switched, not, error: err });
    if (err && !unsure(err) && !switched.length) throw err;
    const after = states();
    this._push({
      result,
      undo: async () => {
        const on = ids.filter((id) => was[id] === 'on'), off = ids.filter((id) => was[id] === 'off');
        if (on.length) await this.w.service('automation', 'turn_on', {}, { entity_id: on });
        if (off.length) await this.w.service('automation', 'turn_off', {}, { entity_id: off });
      },
      redo: () => this.w.service(domain, service, data, target),
      now: async () => states(), before: was, after,
    });
    if (err) {
      throw Object.assign(new Error(unsure(err)
        ? `no answer came (${errText(err)}): ${switched.length} of ${ids.length} switched so far; Undo takes back whatever did`
        : `${errText(err)}: ${switched.length} of ${ids.length} switched; Undo takes those back`), { code: unsure(err) ? 'unknown_outcome' : err.code, cause: err, switched, not });
    }
    return result;
  }
  // opt.on (0.36.12): the form's values the caller built `body` on, checked as saveConfig's is
  async flowWrite(entryId, body, opt = {}) {
    const was = await this.w.flowRead(entryId, { optional: 'read to take it back, nothing changed', fallback: null });
    // (0.22.2) settings it couldn't read it couldn't put back: refused before writing
    if (!was) throw new Error(`a recorder can't take back the settings of ${entryId}: they couldn't be read`);
    if ('on' in opt) onCheck(`the settings of ${entryId}`, was.values, opt.on);
    const values = () => this._flowValues(entryId);
    const step = {
      undo: () => this.w.flowWrite(entryId, Object.assign({}, was.values)),
      redo: () => this.w.flowWrite(entryId, body),
      now: values, before: was.values, after: undefined,
    };
    // (0.37.1, a fourth review: 14) the answers as they were sent, a form's built from its schema too
    let sent = typeof body === 'function' ? undefined : body;
    const send = typeof body === 'function' ? (schema) => (sent = body(schema)) : body;
    // (an options form takes no name: the gateway leaves it out)
    const sentF = () => Object.fromEntries(Object.entries(sent || {}).filter(([k]) => k !== 'name' || k in was.values));
    // (0.37.1, a fifth review: 14) what the write asked for, over what was there: what the step stands for whenever
    // what is read back isn't this write's alone
    const asked = () => Object.assign({}, was.values, sentF());
    let result;
    try { result = await this.w.flowWrite(entryId, send); } catch (e) {
      // (0.37.1, a third review: 14) no answer came: the settings may have been written anyway. Read again: as they
      // were, the error stands (nothing changed); anything else is a step, so Undo can put back what was there; as
      // asked (every field written reads back so), it's done; otherwise not known, and said
      if (!unsure(e)) throw e;
      // answers never built were never sent (the form didn't open): nothing changed
      if (sent === undefined) throw e;
      let now = NOTHING;
      try { now = await values(); } catch (x) { now = NOTHING; }
      const got = now !== NOTHING && now ? now : null;
      if (got && canon(got) === canon(was.values)) throw e;
      const S = sentF();
      // (0.37.1, a fifth review: 14) written (what was sent reads back so): done, and the step stands for what was read
      // only when every field of it is this write's (one left out that someone set since was taken as this write's)
      if (got && Object.keys(S).every((k) => sameVal(got[k], S[k]))) { step.after = flowFits(got, S, was.values) ? got : asked(); this._push(step); return undefined; }
      // (0.37.1, a fourth review: 14) read back as neither: another editor's value, or none. The step stands for what
      // was asked, never for what was found, so Undo's check finds it isn't there and asks (it took the other
      // editor's value back)
      step.after = asked();
      this._push(step);
      throw Object.assign(new Error(`Home Assistant didn't answer (${errText(e)}), so whether the settings were saved isn't known. Undo puts back what was there, if they were.`), { code: 'unknown_outcome', cause: e });
    }
    step.result = result;
    // (0.37.1, a fifth review: 14) the same rule when the answer came: what is read back stands for the step only when
    // all of it is this write's. Another editor's change made before the read (a value of theirs, or a field this
    // write left out that they set) is not: the step stands for what was asked, so Undo's check asks (it put the
    // whole old form back over theirs)
    let got = null;
    try { got = await values(); } catch (x) { got = null; }
    step.after = got && flowFits(got, sentF(), was.values) ? got : asked();
    return this._push(step);
  }

  // a new setup-flow helper (Template Studio): taken back by deleting its entry; made again from the same answers
  async flowCreate(handler, step, body) {
    const made = await this.w.flowCreate(handler, step, body);
    // (0.37.1, a third review: 13) compared as it was made (its settings as its options form reads them), not only
    // whether it is there; and a list that couldn't be read is no answer (it was read as "gone", so Redo made a
    // second one): _read throws unreadable, and the step's check says it couldn't tell
    const look = async (id) => {
      const list = await this._read(false, `the ${handler} entries`, () => this.link.ask({ type: 'config_entries/get', domain: handler }, { optional: 'read to compare, nothing changed' }));
      if (!(list || []).some((e) => e.entry_id === id)) return null;
      const v = await this._flowValues(id);
      return v == null ? 'there' : v;
    };
    const s = {
      result: made, id: made && made.result && made.result.entry_id,
      who: (x) => x.config_entry_id === s.id,
      undo: () => this.w.deleteEntry(s.id),
      redo: async () => { const again = await this.w.flowCreate(handler, step, body); s.id = again && again.result && again.result.entry_id; s.result = again; s.after = s.id ? await look(s.id).catch(() => 'there') : 'there'; },
      now: () => look(s.id), before: null, after: 'there',
    };
    if (s.id) { try { s.after = await look(s.id); } catch (e) { s.after = 'there'; } }
    return this._push(s);
  }
  // a change already made some other way (the board's own data, a delete the restore engine takes back): how to read
  // it now, what it was before and after, and how to take it back and make it again
  //   check(dir): instead of now/before/after, a check of its own (true when it's safe to undo or redo)
  note({ now, before, after, undo, redo, check }) { this.steps.push({ now: now || (async () => after), before, after, undo, redo, check }); this.at = Date.now(); }
  // (0.39.0b9) the board's own data: one change in parts (BoardSync.change: all of it or none), with the parts that take it back as
  // its answer gives them, and the parts that make it again as the answer to that gives them. ask(parts, opt) → the answer.
  // Not made (changed elsewhere since, or more than there can be): no step, and the answer says why. Checked by asking how it
  // would go; Undo anyway goes over whatever is there now. A label or a category made again under another id is followed.
  // force: over whatever is there now the first time too. at: where in the change set its step goes (before the steps from there
  // on: what is taken back after them, a function's own data once its label is there again)
  async board(ask, parts, { force = false, at = null } = {}) {
    const r = await ask(parts, force ? { force } : {});
    if (!r.done || !r.undo.length) return r;
    let next = r.undo;
    const lay = (L) => (L && L.categories && typeof L.categories === 'object' ? Object.assign({}, L, { categories: Object.fromEntries(Object.entries(L.categories).map(([sc, c]) => [sc, this.idOf(c)])) }) : L);
    const as = (p) => Object.assign({}, p, p.label ? { label: this.idOf(p.label) } : {}, typeof p.into === 'string' ? { into: this.idOf(p.into) } : {}, p.op === 'layout' && 'to' in p ? { to: lay(p.to) } : {}, p.back ? { back: as(p.back) } : {});
    const on = () => next.map(as);
    const why = (a) => Object.assign(new Error(a.changed ? 'it was changed somewhere else since, so nothing was changed' : a.over ? `there would be more than there can be (${a.over.map((x) => `${x.n} of at most ${x.most}`).join(', ')}), so nothing was changed` : 'it can\'t be taken back as it is now'), { code: a.changed ? 'changed_elsewhere' : 'cant', res: a });
    const go = async (o) => {
      if (!next.length) return;
      const a = await ask(on(), { raw: true, force: !!(o && o.anyway) });
      if (!a.done) throw why(a);
      next = a.undo;
    };
    // (taken back already, by an Undo that stopped at a later part: Undo again leaves it, whatever became of it since)
    const me = { undo: go, redo: go, check: async (dir) => {
      if (!next.length || !!me.back === (dir === 'undo')) return true;
      const a = await ask(on(), { raw: true, dry: true });
      if (!a.done && !a.changed) throw why(a);
      return a.done;
    } };
    this._push(me);
    if (at != null) this.steps.splice(at, 0, this.steps.pop());
    return r;
  }
  // an undo step written as one (several kinds of change woven together: making or deleting a function, the import),
  // noted whole, with its own check; its label may be a getter (a function made again has a new label id)
  // (0.38.0) step.say(text), once made: what the step's own work has to say, added to "Undone" or "Redone" (a deleted
  // item made again with some of its settings refused)
  wrap(step) {
    this.note({ undo: step.undo, redo: step.redo, check: step.check });
    const out = this.step({ label: Object.getOwnPropertyDescriptor(step, 'label'), text: step.text });
    step.say = (text) => { out.said = text; };
    return out;
  }

  // ---- taking it back
  // (0.36.2, B05) each step knows where it is (s.back: taken back), so an undo or redo that stops partway leaves the
  // steps done where they are and the rest where they were; doing it again carries on with the rest. The error says
  // how far it got (partial: { done, n })
  // o.anyway: the person said so (Undo anyway), over what was changed since
  async undo(o) { await this._go('undo', o); }
  async redo(o) { await this._go('redo', o); }
  // (0.37.2, a review: R5) a step whose own work stopped part way but lets the rest go on (its error has carryOn: deleted
  // items not all put back) stays where it is, the rest is done, and the error says so after (carryOn too: what the
  // board does after the Recorder's steps still happens, the step stays in Undo, and Undo again does only what's left).
  // Before, its error was caught and the whole step taken as undone
  async _go(dir, o) {
    const todo = (dir === 'undo' ? this.steps.slice().reverse() : this.steps).filter((s) => !!s.back === (dir === 'redo'));
    let done = 0, held = null;
    for (const s of todo) {
      try { await s[dir](o); } catch (e) {
        if (e && e.carryOn) { held = held || e; continue; }
        throw Object.assign(new Error(errText(e)), { code: e && e.code, cause: e, partial: { done, n: todo.length } });
      }
      s.back = dir === 'undo';
      done++;
    }
    if (held) throw Object.assign(new Error(errText(held)), { code: held.code, cause: held, carryOn: true, partial: { done, n: todo.length } });
  }
  // everything as this left it, each step where it is now (as it left it, or taken back): nothing changed elsewhere
  // since. dir: which way the change set is about to go (a step's own check is asked with it)
  async unchanged(dir) {
    for (const s of this.steps) {
      if (s.check) { if (!(await s.check(dir))) return false; continue; }
      const want = s.back ? B(s) : A(s);
      if (want === undefined) continue;  // a note with nothing to check that way
      if (canon(await s.now()) !== canon(want)) return false;
    }
    return true;
  }
  // the undo step the board keeps (with what its own data does on undo and redo, if anything)
  // (label: the function's label, or a property descriptor whose getter gives it)
  step({ label, text, onUndo, onRedo }) {
    this.stepped = true;
    const st = Object.assign(new UndoStep(), {
      text,
      // (0.36.2) a step the board may keep in its history after Undo or Redo stopped partway: doing it again carries on
      resumable: true,
      check: (dir) => this.unchanged(dir),
      // (0.37.2, R5) a change set that stopped with carryOn: the board's own part is done all the same, then the error
      undo: async (o) => { let held = null; try { await this.undo(o); } catch (e) { if (!e.carryOn) throw e; held = e; } if (onUndo) await onUndo(); if (held) throw held; },
      redo: async (o) => { let held = null; try { await this.redo(o); } catch (e) { if (!e.carryOn) throw e; held = e; } if (onRedo) await onRedo(); if (held) throw held; },
    });
    if (label && typeof label === 'object' && ('get' in label || 'value' in label)) { if (label.get) st.labelOf = label.get; else st.label = label.value; } else st.label = label;
    return st;
  }
}
