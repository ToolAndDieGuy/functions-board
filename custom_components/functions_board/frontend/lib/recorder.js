// Undo made by the write gateway (0.22.0, class Recorder): a change set. Each write made through a recorder is made
// through the gateway as any other, and kept with what was there before it, so it can be taken back (undo), made
// again (redo), and checked first: an undo whose item was changed somewhere else since (Home Assistant's editor,
// another board) says so instead of overwriting it. The board turns a recorder into an undo step with step().
//
// What it can record: a config saved, a registry entry updated or made (labels, categories), a helper updated or
// made, an automation turned on or off, a setup-flow helper's settings or a new one. Anything else (the board's own
// data, a delete the restore engine takes back) is noted with note(): every undo step on the board is a recorder's.
import { canon } from './constants.js';
import { isNotFound, isUnsure } from './link.js';
import { errText } from './writer.js';

// lists of names (labels) compared whatever order Home Assistant keeps them in
const norm = (v) => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...v].sort() : v);
const ID_KEY = { entity: 'entity_id', device: 'device_id', area: 'area_id', floor: 'floor_id', label: 'label_id' };

// (0.36.2) an answer that never came (a time limit, the connection lost, the request not sent): the write may or may
// not have been made. Home Assistant saying no (an error with its code) is a write not made
const unsure = isUnsure;
const NOTHING = Symbol('not read');
// the Recorder's writes: while one is in hand the change set isn't finished
const WRITES = ['saveConfig', 'registry', 'relabel', 'helper', 'service', 'flowWrite', 'flowCreate'];
// how long an automation's new state is waited for after it was switched, and how often it is looked at
export const SWITCH_WAIT_MS = 2000, SWITCH_LOOK_MS = 100;
// how long a change set that holds a write may be left, with none in hand, before the board makes it an undo step
// itself (core's _recSweep: no write without Undo because its caller never got to recording it)
export const REC_IDLE_MS = 8000;
// a label's own settings, as compared and made again
const LABEL_FIELDS = ['name', 'icon', 'color', 'description'];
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
  }
  _ids(v) { return Array.isArray(v) ? v.map((x) => (typeof x === 'string' && this.ids.has(x) ? this.ids.get(x) : x)) : v; }
  _mapped(o) { return o && Array.isArray(o.labels) ? Object.assign({}, o, { labels: this._ids(o.labels) }) : o; }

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
      if (now !== NOTHING && canon(now) === canon(step.before)) throw e;
      this._push(step);
      if (now !== NOTHING && canon(now) === canon(step.after)) return undefined;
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
      const pick = (e) => (e ? Object.fromEntries(fields.map((f) => [f, norm(val(e, f))])) : null);
      const step = {
        undo: () => this.w.registry(reg, 'update', this._mapped(before)),
        redo: () => this.w.registry(reg, 'update', this._mapped(data)),
        now: async () => pick(await this._entry(reg, data)),
      };
      // what it was and what it left, read through the label ids as they are now
      Object.defineProperty(step, 'before', { enumerable: true, get: () => pick(this._mapped(before)) });
      Object.defineProperty(step, 'after', { enumerable: true, get: () => pick(this._mapped(data)) });
      return this._written(step, () => this.w.registry(reg, op, data));
    }
    // (0.36.0) a label deleted (Home Assistant takes it off everything that has it, so a merge moves those first):
    // taken back by making it again with its name, icon, color and description, under a new id that the rest of the
    // change set follows (this.ids); made again by deleting it under the id it has then. (0.36.1) Deleted only while
    // nothing has it and it's as it was: checked from a fresh read at the moment it's deleted, the first time and on
    // every redo, so a holder added meanwhile (here or elsewhere) is never stripped of it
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
      const s = {
        result: made,
        id: reg === 'label' ? made.label_id : made.category_id,
        // (0.36.1) a label made is taken back only while nothing has it and it's as it was made
        undo: async () => {
          if (reg === 'label') await this._labelFree(s.id, data);
          return this.w.registry(reg, 'delete', reg === 'label' ? { label_id: s.id } : { scope: data.scope, category_id: s.id });
        },
        redo: async () => { const again = await this.w.registry(reg, 'create', data); s.id = reg === 'label' ? again.label_id : again.category_id; },
        now: async () => ((await this._entry(reg, reg === 'label' ? { label_id: s.id } : { scope: data.scope, category_id: s.id })) ? 'there' : 'gone'),
        before: 'gone', after: 'there',
      };
      return this._push(s);
    }
    throw new Error(`a recorder can't take back ${reg} ${op}`);
  }
  // (0.36.1) labels added to or taken off a registry entry (entity, device or area) as a change, not as a list: each
  // time it's applied (now, on undo, on redo) the entry is read fresh and only these labels change, so labels given
  // to it meanwhile, here or elsewhere, are kept. Only what actually changes is recorded (a label it already had
  // isn't taken off by undo); null, and nothing written, when nothing would change
  async relabel(reg, id, add = [], remove = []) {
    const key = { [ID_KEY[reg]]: id };
    const was = await this._entry(reg, key, true);
    if (!was) throw Object.assign(new Error(`${reg} ${id} isn't there, so its labels weren't changed`), { code: 'gone' });
    const had = new Set(was.labels || []);
    const adds = add.filter((x) => !had.has(x)), rems = remove.filter((x) => had.has(x));
    if (!adds.length && !rems.length) return null;
    const apply = async (plus, minus) => {
      const e = await this._entry(reg, key, true);
      if (!e) throw Object.assign(new Error(`${reg} ${id} isn't there, so its labels weren't changed`), { code: 'gone' });
      const P = this._ids(plus), M = new Set(this._ids(minus));
      const labels = (e.labels || []).filter((x) => !M.has(x));
      P.forEach((x) => { if (!labels.includes(x)) labels.push(x); });
      if (labels.length === (e.labels || []).length && labels.every((x) => (e.labels || []).includes(x))) return null;
      return this.w.registry(reg, 'update', Object.assign({}, key, { labels }));
    };
    // compared on these labels only: has each, or not
    const look = (labels) => Object.fromEntries(this._ids(adds.concat(rems)).map((x) => [x, (labels || []).includes(x)]));
    const step = {
      undo: () => apply(rems, adds),
      redo: () => apply(adds, rems),
      now: async () => { const e = await this._entry(reg, key); return e ? look(e.labels) : null; },
    };
    Object.defineProperty(step, 'before', { enumerable: true, get: () => look(this._ids(rems)) });
    Object.defineProperty(step, 'after', { enumerable: true, get: () => look(this._ids(adds)) });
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
        undo: () => this.w.helper(dom, 'delete', { [dom + '_id']: s.id }),
        redo: async () => { const again = await this.w.helper(dom, 'create', data); s.id = again && again.id; s.after = look(again); },
        now: async () => look(await this._helper(dom, s.id)), before: null, after: look(made),
      };
      return this._push(s);
    }
    throw new Error(`a recorder can't take back ${dom} ${op}`);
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
    const sent = !err || unsure(err) || !['not_allowed', 'no_snapshot'].includes(err.code);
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
  // an undo step written as one (several kinds of change woven together: making or deleting a function, the import),
  // noted whole, with its own check; its label may be a getter (a function made again has a new label id)
  wrap(step) {
    this.note({ undo: step.undo, redo: step.redo, check: step.check });
    return this.step({ label: Object.getOwnPropertyDescriptor(step, 'label'), text: step.text });
  }

  // ---- taking it back
  // (0.36.2, B05) each step knows where it is (s.back: taken back), so an undo or redo that stops partway leaves the
  // steps done where they are and the rest where they were; doing it again carries on with the rest. The error says
  // how far it got (partial: { done, n })
  async undo() { await this._go('undo'); }
  async redo() { await this._go('redo'); }
  async _go(dir) {
    const todo = (dir === 'undo' ? this.steps.slice().reverse() : this.steps).filter((s) => !!s.back === (dir === 'redo'));
    let done = 0;
    for (const s of todo) {
      try { await s[dir](); } catch (e) {
        throw Object.assign(new Error(errText(e)), { code: e && e.code, cause: e, partial: { done, n: todo.length } });
      }
      s.back = dir === 'undo';
      done++;
    }
  }
  // everything as this left it, each step where it is now (as it left it, or taken back): nothing changed elsewhere
  // since. dir: which way the change set is about to go (a step's own check is asked with it)
  async unchanged(dir) {
    for (const s of this.steps) {
      if (s.check) { if (!(await s.check(dir))) return false; continue; }
      const want = s.back ? s.before : s.after;
      if (want === undefined) continue;  // a note with nothing to check that way
      if (canon(await s.now()) !== canon(want)) return false;
    }
    return true;
  }
  // the undo step the board keeps (with what its own data does on undo and redo, if anything)
  // (label: the function's label, or a property descriptor whose getter gives it)
  step({ label, text, onUndo, onRedo }) {
    this.stepped = true;
    const st = {
      text,
      // (0.36.2) a step the board may keep in its history after Undo or Redo stopped partway: doing it again carries on
      resumable: true,
      check: (dir) => this.unchanged(dir),
      undo: async () => { await this.undo(); if (onUndo) await onUndo(); },
      redo: async () => { await this.redo(); if (onRedo) await onRedo(); },
    };
    if (label && typeof label === 'object' && ('get' in label || 'value' in label)) Object.defineProperty(st, 'label', Object.assign({ enumerable: true }, label.get ? { get: label.get } : { value: label.value }));
    else st.label = label;
    return st;
  }
}
