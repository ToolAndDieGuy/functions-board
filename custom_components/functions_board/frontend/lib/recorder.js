// Undo made by the write gateway (0.22.0, class Recorder): a change set. Each write made through a recorder is made
// through the gateway as any other, and kept with what was there before it, so it can be taken back (undo), made
// again (redo), and checked first: an undo whose item was changed somewhere else since (Home Assistant's editor,
// another board) says so instead of overwriting it. The board turns a recorder into an undo step with step().
//
// What it can record: a config saved, a registry entry updated or made (labels, categories), a helper updated or
// made, an automation turned on or off, a setup-flow helper's settings or a new one. Anything else (the board's own
// data, a delete the restore engine takes back) is noted with note(): every undo step on the board is a recorder's.
import { canon } from './constants.js';
import { isNotFound } from './link.js';
import { errText } from './writer.js';

// lists of names (labels) compared whatever order Home Assistant keeps them in
const norm = (v) => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...v].sort() : v);
const ID_KEY = { entity: 'entity_id', device: 'device_id', area: 'area_id', floor: 'floor_id', label: 'label_id' };

export class Recorder {
  // w: the write gateway; link: the board's Link (reads only); opt: { state(entity_id) } the state the board holds
  constructor(w, link, opt = {}) {
    this.w = w;
    this.link = link;
    this.state = opt.state || (() => null);
    this.steps = [];
    // (0.36.0) a label deleted and made again has a new id: the labels lists this recorder took back or makes again
    // are read through this map (old id → the id it has now)
    this.ids = new Map();
  }
  _ids(v) { return Array.isArray(v) ? v.map((x) => (typeof x === 'string' && this.ids.has(x) ? this.ids.get(x) : x)) : v; }
  _mapped(o) { return o && Array.isArray(o.labels) ? Object.assign({}, o, { labels: this._ids(o.labels) }) : o; }

  // ---- what's there now (each null when there's nothing). strict (0.23.1): read before a write, so only Home
  // Assistant saying it isn't there counts as nothing; any other failure refuses the write, because an undo built on
  // a guess could delete or blank something that was there all along
  async _read(strict, what, run) {
    try { return await run(); } catch (e) {
      if (isNotFound(e)) return null;
      if (!strict) return null;
      throw Object.assign(new Error(`${what} couldn't be read before changing it, so the change couldn't be taken back; nothing was changed (${errText(e)})`), { code: 'unreadable', cause: e });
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
  _push(s) { this.steps.push(s); return s.result; }

  // ---- writes, recorded
  async saveConfig(dom, id, cfg) {
    const before = await this._cfg(dom, id, true);
    const result = await this.w.saveConfig(dom, id, cfg);
    return this._push({
      result,
      undo: () => (before ? this.w.saveConfig(dom, id, before) : this.w.deleteConfig(dom, id)),
      redo: () => this.w.saveConfig(dom, id, cfg),
      now: () => this._cfg(dom, id), before, after: cfg,
    });
  }
  async registry(reg, op, data) {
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
      const result = await this.w.registry(reg, op, data);
      const pick = (e) => (e ? Object.fromEntries(fields.map((f) => [f, norm(val(e, f))])) : null);
      const step = {
        result,
        undo: () => this.w.registry(reg, 'update', this._mapped(before)),
        redo: () => this.w.registry(reg, 'update', this._mapped(data)),
        now: async () => pick(await this._entry(reg, data)),
      };
      // what it was and what it left, read through the label ids as they are now
      Object.defineProperty(step, 'before', { enumerable: true, get: () => pick(this._mapped(before)) });
      Object.defineProperty(step, 'after', { enumerable: true, get: () => pick(this._mapped(data)) });
      return this._push(step);
    }
    // (0.36.0) a label deleted (Home Assistant takes it off everything that has it, so a merge moves those first):
    // taken back by making it again with its name, icon, color and description, under a new id that the rest of the
    // change set follows (this.ids); made again by deleting it under the id it has then
    if (op === 'delete' && reg === 'label') {
      const was = await this._entry('label', data, true);
      if (!was) throw new Error(`a recorder can't take back deleting label ${data.label_id}: it isn't there`);
      const result = await this.w.registry('label', 'delete', { label_id: data.label_id });
      const old = data.label_id, cur = () => (this.ids.has(old) ? this.ids.get(old) : old);
      const fields = Object.fromEntries(['name', 'icon', 'color', 'description'].filter((k) => was[k] != null).map((k) => [k, was[k]]));
      return this._push({
        result,
        undo: async () => { const again = await this.w.registry('label', 'create', fields); this.ids.set(old, again.label_id); },
        redo: () => this.w.registry('label', 'delete', { label_id: cur() }),
        now: async () => ((await this._entry('label', { label_id: cur() })) ? 'there' : 'gone'), before: 'there', after: 'gone',
      });
    }
    if (op === 'create' && (reg === 'label' || reg === 'category')) {
      const made = await this.w.registry(reg, op, data);
      const s = {
        result: made,
        id: reg === 'label' ? made.label_id : made.category_id,
        undo: () => this.w.registry(reg, 'delete', reg === 'label' ? { label_id: s.id } : { scope: data.scope, category_id: s.id }),
        redo: async () => { const again = await this.w.registry(reg, 'create', data); s.id = reg === 'label' ? again.label_id : again.category_id; },
        now: async () => ((await this._entry(reg, reg === 'label' ? { label_id: s.id } : { scope: data.scope, category_id: s.id })) ? 'there' : 'gone'),
        before: 'gone', after: 'there',
      };
      return this._push(s);
    }
    throw new Error(`a recorder can't take back ${reg} ${op}`);
  }
  async helper(dom, op, data) {
    const hid = data[dom + '_id'];
    if (op === 'update') {
      const was = await this._helper(dom, hid, true);
      if (!was) throw new Error(`a recorder can't take back an update of ${dom} ${hid}: it isn't there`);
      const before = was ? Object.assign({}, was, { [dom + '_id']: hid }) : null;
      if (before) delete before.id;
      const result = await this.w.helper(dom, op, data);
      const strip = (x) => { if (!x) return null; const o = Object.assign({}, x); delete o.id; delete o[dom + '_id']; return o; };
      return this._push({
        result,
        undo: () => this.w.helper(dom, 'update', before),
        redo: () => this.w.helper(dom, 'update', data),
        now: async () => strip(await this._helper(dom, hid)), before: strip(before), after: strip(data),
      });
    }
    if (op === 'create') {
      const made = await this.w.helper(dom, op, data);
      const s = {
        result: made, id: made && made.id,
        undo: () => this.w.helper(dom, 'delete', { [dom + '_id']: s.id }),
        redo: async () => { const again = await this.w.helper(dom, 'create', data); s.id = again && again.id; },
        now: async () => ((await this._helper(dom, s.id)) ? 'there' : 'gone'), before: 'gone', after: 'there',
      };
      return this._push(s);
    }
    throw new Error(`a recorder can't take back ${dom} ${op}`);
  }
  // an automation turned on or off (one entity id or a list): taken back to what each was
  async service(domain, service, data, target) {
    if (domain !== 'automation' || !['turn_on', 'turn_off'].includes(service)) throw new Error(`a recorder can't take back ${domain}.${service}`);
    const all = [].concat((target && target.entity_id) || (data && data.entity_id) || []);
    const stateOf = (id) => (this.state(id) || {}).state || null;
    // (0.22.2) only those that were on or off are taken back and compared: one unavailable stays so, and isn't a
    // change somewhere else
    const ids = all.filter((id) => ['on', 'off'].includes(stateOf(id)));
    const was = Object.fromEntries(ids.map((id) => [id, stateOf(id)]));
    const result = await this.w.service(domain, service, data, target);
    const to = service === 'turn_on' ? 'on' : 'off';
    const states = () => Object.fromEntries(ids.map((id) => [id, stateOf(id)]));
    return this._push({
      result,
      undo: async () => {
        const on = ids.filter((id) => was[id] === 'on'), off = ids.filter((id) => was[id] === 'off');
        if (on.length) await this.w.service('automation', 'turn_on', {}, { entity_id: on });
        if (off.length) await this.w.service('automation', 'turn_off', {}, { entity_id: off });
      },
      redo: () => this.w.service(domain, service, data, target),
      now: async () => states(), before: was, after: Object.fromEntries(ids.map((id) => [id, to])),
    });
  }
  async flowWrite(entryId, body) {
    const was = await this.w.flowRead(entryId, { optional: 'read to take it back, nothing changed', fallback: null });
    // (0.22.2) settings it couldn't read it couldn't put back: refused before writing
    if (!was) throw new Error(`a recorder can't take back the settings of ${entryId}: they couldn't be read`);
    const result = await this.w.flowWrite(entryId, body);
    const values = async () => { const r = await this.w.flowRead(entryId, { optional: 'read to compare, nothing changed', fallback: null }); return r ? r.values : null; };
    const after = await values();
    return this._push({
      result,
      undo: () => this.w.flowWrite(entryId, Object.assign({}, was.values)),
      redo: () => this.w.flowWrite(entryId, body),
      now: values, before: was.values, after,
    });
  }

  // a new setup-flow helper (Template Studio): taken back by deleting its entry; made again from the same answers
  async flowCreate(handler, step, body) {
    const made = await this.w.flowCreate(handler, step, body);
    const s = {
      result: made, id: made && made.result && made.result.entry_id,
      undo: () => this.w.deleteEntry(s.id),
      redo: async () => { const again = await this.w.flowCreate(handler, step, body); s.id = again && again.result && again.result.entry_id; s.result = again; },
      now: async () => ((await this.link.ask({ type: 'config_entries/get', domain: handler }, { optional: 'read to compare, nothing changed', fallback: [] }) || []).some((e) => e.entry_id === s.id) ? 'there' : 'gone'),
      before: 'gone', after: 'there',
    };
    return this._push(s);
  }
  // a change already made some other way (the board's own data, a delete the restore engine takes back): how to read
  // it now, what it was before and after, and how to take it back and make it again
  //   check(dir): instead of now/before/after, a check of its own (true when it's safe to undo or redo)
  note({ now, before, after, undo, redo, check }) { this.steps.push({ now: now || (async () => after), before, after, undo, redo, check }); }
  // an undo step written as one (several kinds of change woven together: making or deleting a function, the import),
  // noted whole, with its own check; its label may be a getter (a function made again has a new label id)
  wrap(step) {
    this.note({ undo: step.undo, redo: step.redo, check: step.check });
    return this.step({ label: Object.getOwnPropertyDescriptor(step, 'label'), text: step.text });
  }

  // ---- taking it back
  async undo() { for (const s of this.steps.slice().reverse()) await s.undo(); }
  async redo() { for (const s of this.steps) await s.redo(); }
  // everything still as this left it (dir 'undo') or as it was before (dir 'redo'): nothing changed elsewhere since
  async unchanged(dir) {
    for (const s of this.steps) {
      if (s.check) { if (!(await s.check(dir))) return false; continue; }
      const want = dir === 'undo' ? s.after : s.before;
      if (want === undefined) continue;  // a note with nothing to check that way
      if (canon(await s.now()) !== canon(want)) return false;
    }
    return true;
  }
  // the undo step the board keeps (with what its own data does on undo and redo, if anything)
  // (label: the function's label, or a property descriptor whose getter gives it)
  step({ label, text, onUndo, onRedo }) {
    const st = {
      text,
      check: (dir) => this.unchanged(dir),
      undo: async () => { await this.undo(); if (onUndo) await onUndo(); },
      redo: async () => { await this.redo(); if (onRedo) await onRedo(); },
    };
    if (label && typeof label === 'object' && ('get' in label || 'value' in label)) Object.defineProperty(st, 'label', Object.assign({ enumerable: true }, label.get ? { get: label.get } : { value: label.value }));
    else st.label = label;
    return st;
  }
}
