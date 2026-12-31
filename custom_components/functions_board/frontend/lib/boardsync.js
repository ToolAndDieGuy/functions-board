// The board's own data, kept and shared (0.22.0, class BoardSync, `this._sync` on the board): every write of the
// board's functions, layouts, saved checks and per-person view goes through here, and only here. It reads them at
// start (moving older layouts of data on), and takes in what another board saved.
//
// Two ways in, by what is changed:
// - **`change(d, parts)`** (0.39.0b9): saved checks and rules, and whatever goes with them (a layout, the list of functions, when a
//   function is deleted or something replaced everywhere). One request in parts, each naming one thing and what it was read as;
//   the integration does all of it or none (boarddata.py). What the board shows changes with the answer, never before it, so it
//   never shows as kept what isn't. The answer has the way back (`undo`).
// - **`write(d)`**: what a person does on the board all the time (a box moved, a function added): it shows at once, and what
//   changed since the last write goes a moment later, each layout by the revision it was read at (another board's newer one wins
//   and is handed back).
//
// Where it's kept: with the integration (shared by every administrator: functions_board/*), else in this person's
// own frontend data (frontend/set_user_data). This is the integration's data, not Home Assistant's configuration:
// the write gateway is for that.
import { canon } from './constants.js';
import { ANSWERS, cleanCheck, expKnown } from './sandbox/checks.js';
import { Latest } from './confirm.js';
import { GIVEN_MAX } from './limits.js';
import { FN_RULES_ID } from './sandbox/rules.js';
import { cleanLayout } from './clean.js';
import { cleanHomeView } from './home.js';

// (0.36.5, B06) this board's changes since base, put on what's stored now. The list: what's stored, less what this
// board took out, plus what it added (in its order); nothing changed meanwhile, this board's own order
export function mergeFunctions(base, mine, now) {
  if (JSON.stringify(base) === JSON.stringify(now)) return mine.slice();
  const gone = new Set(base.filter((x) => !mine.includes(x))), added = mine.filter((x) => !base.includes(x));
  const out = now.filter((x) => !gone.has(x));
  return out.concat(added.filter((x) => !out.includes(x)));
}
const STORED = { stored: true };
// what a newer board expects of a check, of kinds this one doesn't know (0.39.0b4: or of a kind it knows, with a part it doesn't); whether that is all it can't read of it; and the check
// as edited here with them put back, whole again
const laterOf = (raw) => (Array.isArray(raw && raw.expect) ? raw.expect : []).filter((x) => x && typeof x === 'object' && typeof x.k === 'string' && !expKnown(x));
const laterOnly = (raw) => { const late = laterOf(raw), c = late.length ? cleanCheck(Object.assign({}, raw, { expect: raw.expect.filter((x) => !late.includes(x)) }), STORED) : null; return !!c && !c.cut; };
const withLater = (c, raw) => {
  const late = laterOf(raw);
  if (!late.length) return c;
  const out = Object.assign({}, c, { expect: c.expect.concat(late) });
  if (laterOnly(raw) && out.cut) { out.cut = out.cut.filter((x) => x !== 'unknown'); if (!out.cut.length) delete out.cut; }
  return out;
};
// (rc21) a stored check this board can't read whole: none of it (a step from a newer board only, a malformed row), or
// with a step or an expectation left out that the stored one doesn't itself say is left out
const lostPart = (raw, c) => !c || (c.cut || []).includes('unknown') && !(Array.isArray(raw.cut) && raw.cut.includes('unknown'));
const json = (x) => (x ? JSON.stringify(x) : null);
// a layout nobody made anything of (a function gets one the first time it is opened)
const bare = (L) => { const { gone, goneFn, ...x } = L || {}; return JSON.stringify(x); };
const blank = (L) => !L || !Object.entries(L).some(([k, v]) => !['view', 'gone', 'goneFn'].includes(k) && !(k === 'dir' && v === 'right') && (v && typeof v === 'object' ? Object.keys(v).length : v));

export class BoardSync {
  // link: the board's Link; opt: { key (the user-data key), client() (this board's id, so its own saves aren't taken
  // back in as another's) }
  constructor(link, opt = {}) {
    this.link = link;
    this.key = opt.key;
    this.client = opt.client || (() => '');
    // (0.22.2) the board's shared data is about to change (functions, layouts, checks; not the person's own view)
    this.wrote = opt.wrote || (() => {});
    // (0.22.2) layouts being written now: another board's copy read meanwhile may be older than this write
    this.flying = new Set();
    this.mode = 'user';      // 'shared' (the integration keeps it) or 'user' (this person's own frontend data)
    this.parking = {};       // (0.38.0) the integration's parking labels, by id: whose each is
    this.changed = null;     // (0.38.0) when each function last changed (ms), by label; null: nothing keeps it
    this._homeKept = cleanHomeView(null); this._homeNow = []; // Home's order as it is stored, and choices made here that aren't yet
    this.aside = null;       // (0.39.0) what people set aside across the home, by key ({ level, sig, at (ms), note }); null: not read
    this.revs = {};
    this.fnRev = null; this.checkRevs = {};
    // (0.39.0b9) each saved check, and each function's rules, by the mark of what they hold, as the integration gave it: a change
    // names it, so nothing is written over what someone changed since. { label: { check id: mark } }
    this.marks = {};
    // (0.39.0b9) how each check came out when it was last run, on whichever board: { label: { check id: { how: 'ok' | 'failed' |
    // 'unsure', why, at (ms), ha, current } } } (current: of the check, the rules and the configs there are now)
    this.results = {};
    // (0.39.0b16, seen under jitter) label → the look its results are of. An answer that comes late says how things were: what an older one
    // had, a pass among them, was put over a refusal that a newer one had brought
    this._looks = new Latest();
    // (rc21) stored checks this board can't read whole, as stored: { label: [{ id, raw, clean }] } (clean: the row as
    // this board shows it, as text; null when it shows none of it). What it can't read goes back with a change to one
    this.opaque = new Map();
    // the saved checks couldn't be read: none are shown, which isn't none kept
    this.unread = false;
    // (0.39.0b9) what was refused, as it was sent: not sent again until it is something else
    this.refused = new Map();
    this.forget();
  }
  // the checks to show, of a stored list; what can't be read whole is noted
  _checksIn(label, raw) {
    const keep = [], list = [];
    (Array.isArray(raw) ? raw : []).forEach((x) => {
      const c = cleanCheck(x, STORED);
      if (c) list.push(c);
      if (x && typeof x === 'object' && lostPart(x, c)) keep.push({ id: c ? c.id : null, raw: x, clean: c ? JSON.stringify(c) : null });
    });
    if (keep.length) this.opaque.set(label, keep); else this.opaque.delete(label);
    return list;
  }
  // ... and one as it is to be stored: as it was, where it is as it was read, else with what isn't shown of it
  _rowOut(label, c) {
    const k = (this.opaque.get(label) || []).find((x) => x.id === c.id);
    return !k ? c : k.clean === JSON.stringify(c) ? k.raw : withLater(c, k.raw);
  }
  // (rc21) a first board that wasn't moved into the integration: forgotten as stored, once (true: save it again)
  notStored() {
    if (!this.unmoved) return false;
    this.unmoved = false; this.last.fns = null; this.last.layouts = new Map();
    return true;
  }
  // the integration's times are seconds on its own clock: here they are this browser's milliseconds
  _ms(r) { const skew = r && typeof r.now === 'number' ? Date.now() - r.now * 1000 : 0; return (at) => (at ? at * 1000 + skew : null); }
  // ---- what people set aside across the home (0.39.0, setaside.py): a finding that is as it should be, shared by every board
  _asideIn(r) {
    const ms = this._ms(r);
    return (this.aside = Object.fromEntries(Object.entries((r && r.items) || {}).map(([k, d]) => [k, Object.assign({}, d, { at: ms(d && d.at) })])));
  }
  async asideRead() { return this._asideIn(await this.link.ask({ type: 'functions_board/aside' }, { optional: 'an integration from before 0.39.0 (updated, not restarted) keeps no such list', fallback: null })); }
  // rec: { level, sig, note }, or null to bring it back. Throws when it couldn't be kept
  async asidePut(key, rec) { return this._asideIn(await this.link.ask(Object.assign({ type: 'functions_board/set_aside', key, client: this.client() }, rec || {}))); }
  // ---- the order this person chose for Home (0.38.0), under a key of its own: the rest of their view is written whole
  // by whichever page they last touched, so an order made on a phone was lost to a computer left open. Here each change
  // is made on what is stored now, one at a time.
  // (0.39.0b9) what shows is what is stored with the choices made here laid over it, in order: one that is kept goes from the
  // choices (with any before it that couldn't be), one that couldn't be stays for this visit, and neither takes a later one with it
  get home() { return this._homeNow.reduce((v, change) => change(v) || v, this._homeKept); }
  async _homeStored(o) {
    const r = await this.link.ask({ type: 'frontend/get_user_data', key: this.key + '_home' }, o);
    return cleanHomeView(r && r.value);
  }
  // (one after another with the changes: a read asked before a change never undoes it on the page)
  _homeNext(run) { const p = (this._homeQ || Promise.resolve()).then(run); this._homeQ = p.catch(() => null); return p; }
  homeRead(o) { return this._homeNext(async () => { this._homeKept = await this._homeStored(o); return this.home; }); }
  // change(view) -> the view to keep, or null to leave it. Returns the view kept, or null when it was left
  // now: a choice that shows at once, before it is kept (and stays, for this visit, when it couldn't be)
  homeChange(change, { now = false } = {}) {
    if (now) this._homeNow.push(change);
    return this._homeNext(async () => {
      const next = change(await this._homeStored());
      if (!next) { this._homeNow = this._homeNow.filter((x) => x !== change); return null; }
      await this.link.ask({ type: 'frontend/set_user_data', key: this.key + '_home', value: next });
      this._homeKept = next;
      this._homeNow = this._homeNow.slice(this._homeNow.indexOf(change) + 1);
      return next;
    });
  }
  // the parts that take every one of a function's saved checks away, its rules and those this board can't show too
  allOf(d, label) { return [...new Set(Object.keys(this.marks[label] || {}).concat(((d.checks || {})[label] || []).map((c) => c.id)))].map((id) => ({ op: 'check', label, id, to: null })); }
  // how many things a newer board expects of a check, where they are all this board can't read of it: it can be edited here,
  // and they go back with it (0: none, or there is more it can't read)
  later(label, id) { const k = (this.opaque.get(label) || []).find((x) => x.id === id); return k && laterOnly(k.raw) ? laterOf(k.raw).length : 0; }
  // a function's stored checks this board can't read whole: [{ id, name, text: the whole of it }]. None is ever rewritten in bulk
  partly(label) { return (this.opaque.get(label) || []).map((k) => ({ id: k.raw.id, name: String(k.raw.name || k.raw.id), text: JSON.stringify(k.raw) })); }
  // how many of a function's stored checks this board can't show at all
  hidden(label) { return (this.opaque.get(label) || []).filter((k) => k.clean == null).length; }
  // what's stored, as last written or read (so nothing already there is written again)
  forget() { this.last = { fns: null, layouts: new Map(), ui: null, user: null }; }

  // ---- start: { data: { functions, layouts, checks, ui }, setUp, migrated } (setUp: the integration is there, and on)
  async load() {
    let r = null;
    try { r = await this.link.ask({ type: 'functions_board/get' }, { optional: 'without the integration, the board keeps its data in this user’s own data' }); } catch (e) {
      // (0.38.0rc25) only Home Assistant not knowing the question means there is no integration. One that failed (no
      // answer in time, the connection lost) says nothing about what is kept: it was taken for an integration that isn't
      // there, and the board showed the welcome with no functions, keeping what was made next in the person's own data.
      // The start fails instead, and is tried again (_boot)
      if (!(e && e.code === 'unknown_command')) throw e;
    }
    // (neither is a person's own data that couldn't be read "none": their view would be written over with a new one)
    const ud = await this.link.ask({ type: 'frontend/get_user_data', key: this.key });
    const legacy = (ud && ud.value) || {};
    await this.homeRead({ optional: 'the functions are shown A to Z; what is stored is read again before a change to it', fallback: null });
    if (!r) { this.mode = 'user'; return { data: checksOut(legacy), setUp: false, migrated: false }; }
    this.mode = 'shared';
    this.revs = Object.assign({}, r.revs || {});
    this.fnRev = r.fn_rev != null ? r.fn_rev : null;
    // (0.36.9, S1) the integration's version: a page older than it was left open across an update
    this.version = r.version || null;
    // (0.38.0) the parking labels the integration made: { parking label id: its function's label }
    this.parking = r.parking || {};
    this.changed = r.changed || null;
    let shared = (r && r.data) || {}, migrated = false;
    const uiData = await this.link.ask({ type: 'frontend/get_user_data', key: this.key + '_ui' });
    if (!Array.isArray(shared.functions) && (Array.isArray(legacy.functions) || legacy.layouts)) {
      // a board from before the integration kept its data: it's moved there, once
      // (rc21) only into a store that has none yet (two people's first visits each wrote theirs, the second over the
      // first), and moved only when the integration says it took it: refused (too large, say), it was called moved
      const mine = { v: 1, functions: legacy.functions || [], layouts: legacy.layouts || {} };
      // (its saved checks go in its layouts, as that board had them: the integration takes them out into their own store)
      Object.entries(legacy.checks || {}).forEach(([k, list]) => { if (Array.isArray(list) && list.length) (mine.layouts[k] = mine.layouts[k] || { nodes: {} }).checks = list; });
      let took = null, ok = false;
      try { took = await this.link.ask({ type: 'functions_board/set', data: mine, client: this.client(), if_empty: true }); ok = true; } catch (e) { ok = false; }
      const again = await this.link.ask({ type: 'functions_board/get' }, { fallback: null });
      if (again && again.data && Array.isArray(again.data.functions)) {
        // what is stored now: this board's own (moved), or the one another person moved in first
        shared = again.data;
        this.revs = Object.assign({}, again.revs || {});
        this.fnRev = again.fn_rev != null ? again.fn_rev : null;
        migrated = ok && !(took && took.taken);
      } else {
        // not moved: shown from this person's own data, nothing noted as stored, so the next save tries again
        shared = mine;
        this.unmoved = true;
      }
    }
    const data = checksOut({ functions: shared.functions || [], layouts: shared.layouts || {}, ui: (uiData && uiData.value && uiData.value.ui) || legacy.ui || {} });
    // (a layout with checks in it still is one the integration couldn't take them out of: they show until it can)
    const left = data.checks;
    data.checks = {};
    // (rc21) a read that failed is a read that failed: asked once more, and again whenever they are looked at
    if (!(await this.checksRead(data))) await this.checksRead(data);
    Object.entries(left).forEach(([k, list]) => { if (!data.checks[k]) data.checks[k] = list; });
    return { data, setUp: r.set_up !== false, migrated };
  }

  // ---- what's stored: noted after reading or taking in another board's (part: 'shared' | 'ui' | all)
  uiJson(d) { return JSON.stringify({ ui: d.ui }); }
  markSaved(d, part) {
    if (!part || part === 'shared') {
      this.last.fns = JSON.stringify(d.functions);
      this.last.layouts = new Map(Object.entries(d.layouts).map(([k, L]) => [k, JSON.stringify(L)]));
    }
    if (!part || part === 'ui') this.last.ui = this.uiJson(d);
    if (!part) this.last.user = JSON.stringify(d);
  }

  // ---- (0.39.0b9) a change in parts, all of it or none. parts: as boarddata.py takes them ({ op: 'check' | 'move' | 'layout' |
  // 'function' | 'functions', label, … }), a check as this board shows it; what a part leaves out of what it was read as is filled
  // in from what this board has. raw: the parts an answer gave (`undo`), sent back as they are.
  //   dry: only asked how it would go. force: over whatever is there now. now: on the disk before the answer
  // → { done: true, undo } (d has it), or { done: false } with changed (what is there now is taken in), over ([{ what, label, n,
  //   most }]) or bad. Throws when no answer came, or when it couldn't be asked
  async change(d, parts, { dry = false, force = false, now = false, raw = false } = {}) {
    if (this.mode !== 'shared') return this._changeHere(d, parts, dry);
    const known = (l, id) => (this.marks[l] || {})[id] || null;
    const out = raw ? parts : parts.map((p) => {
      if (p.op === 'check') return Object.assign({ on: known(p.label, p.id) }, p, p.to ? { to: this._rowOut(p.label, p.to) } : {});
      if (p.op === 'move') return Object.assign({ on: known(p.label, p.id) }, p);
      return p.op === 'layout' && !('on' in p) && !('set' in p) ? Object.assign({ on: this.revs[p.label] || 0 }, p) : p;
    });
    if (!dry) this.wrote();
    const r = await this.link.ask(Object.assign({ type: 'functions_board/change', parts: out, client: this.client() }, dry ? { dry } : {}, force ? { force } : {}, now ? { now } : {}));
    if (r.done && !dry) this._took(d, r, out);
    // (somebody's newer one: what is there now is what the board has from here on)
    else if (r.changed && !dry) {
      r.changed.filter((c) => c.layout).forEach((c) => { this.takeLayout(d, c.label, c.now); this.revs[c.label] = c.rev; });
      for (const l of new Set(r.changed.filter((c) => c.id).map((c) => c.label))) await this.takeRemoteChecks(d, l);
    }
    return r;
  }
  // what a change left, as the integration has it now, put in d
  _took(d, r, parts) {
    d.checks = d.checks || {};
    Object.entries(r.checks || {}).forEach(([l, rows]) => this._checksTake(d, l, rows, (r.marks || {})[l], (r.check_revs || {})[l]));
    const laid = Object.assign(Object.fromEntries(parts.filter((p) => p.op === 'layout' && !('set' in p)).map((p) => [p.label, p.to || null])), r.layouts || {});
    Object.entries(laid).forEach(([l, L]) => this.takeLayout(d, l, L));
    Object.assign(this.revs, r.revs || {});
    if (r.functions) { d.functions = r.functions.slice(); this.last.fns = JSON.stringify(r.functions); this.fnRev = r.fn_rev; }
  }
  // the same without the integration: this person's own data, which only this board writes
  _changeHere(d, parts, dry) {
    const undo = [], list = (l) => (d.checks[l] || []).slice(), put = (l, rows) => { if (rows.length) d.checks[l] = rows; else delete d.checks[l]; };
    d.checks = d.checks || {};
    if (dry) return { done: true, undo };
    parts.forEach((p) => {
      if (p.op === 'check') {
        const rows = list(p.label), k = rows.findIndex((c) => c.id === p.id), was = k >= 0 ? rows[k] : null;
        if (k >= 0) rows.splice(k, 1, ...(p.to ? [p.to] : [])); else if (p.to) rows.splice(p.at != null ? p.at : rows.length, 0, p.to);
        put(p.label, rows);
        undo.unshift({ op: 'check', label: p.label, id: p.id, to: was, at: k >= 0 ? k : undefined });
      } else if (p.op === 'layout') {
        undo.unshift({ op: 'layout', label: p.label, to: d.layouts[p.label] ? JSON.parse(JSON.stringify(d.layouts[p.label])) : null });
        if (p.to) d.layouts[p.label] = cleanLayout(p.to); else delete d.layouts[p.label];
      } else if (p.op === 'function') {
        const at = d.functions.indexOf(p.label);
        if ((p.to === 'in') === (at >= 0)) return;
        d.functions = d.functions.filter((f) => f !== p.label);
        if (p.to === 'in') d.functions.splice(p.at != null ? p.at : d.functions.length, 0, p.label);
        undo.unshift({ op: 'function', label: p.label, to: p.to === 'in' ? 'out' : 'in', at });
      }
    });
    return { done: true, undo, here: true, functions: d.functions.slice() };
  }

  // ---- writing what a person did on the board since the last time. Returns the layouts another board saved since this one read
  // them: { label, layout } (its version won and is now in d; the board redraws and says so; kind 'taken': this board had made
  // nothing of its own), and what was refused: { kind: 'refused', label (none: the list), res } (the numbers in it; it isn't sent again until it is another)
  async write(d) {
    const jobs = [], told = [];
    let ownView = 0;
    if (this.mode === 'shared') {
      const uj = this.uiJson(d);
      if (uj !== this.last.ui) { const was = this.last.ui; this.last.ui = uj; ownView = 1; jobs.push(this._job(this.link.ask({ type: 'frontend/set_user_data', key: this.key + '_ui', value: JSON.parse(uj) }), () => { if (this.last.ui === uj) this.last.ui = was; })); }
      // only what changed: the functions list, and each layout on its own with its revision
      const fj = JSON.stringify(d.functions);
      if (fj !== this.last.fns && this.refused.get('fns') !== fj) { const was = this.last.fns; this.last.fns = fj; jobs.push(this._writeFns(d, fj, was, told)); }
      new Set([...Object.keys(d.layouts), ...this.last.layouts.keys()]).forEach((label) => {
        const j = json(d.layouts[label]), was = this.last.layouts.has(label) ? this.last.layouts.get(label) : null;
        if (j !== was && this.refused.get('l:' + label) !== j) jobs.push(this._writeLayout(d, label, j, was, told));
      });
      if (jobs.length > ownView) this.wrote();
    } else {
      const all = JSON.stringify(d);
      if (all !== this.last.user) { const was = this.last.user; this.last.user = all; jobs.push(this._job(this.link.ask({ type: 'frontend/set_user_data', key: this.key, value: d }), () => { if (this.last.user === all) this.last.user = was; })); }
    }
    // (0.36.7, C02) a job that fails puts back only what it had noted as stored, so it's written again next time; the
    // rest stays known. (Before, everything was forgotten: until the next save that worked, this board took in nothing
    // another board saved, and its next merge had no base, so a function hidden elsewhere came back.) Every job is
    // waited for, so none is still in flight when the error is told
    const res = await Promise.allSettled(jobs);
    const bad = res.find((x) => x.status === 'rejected');
    if (bad) throw bad.reason;
    return told;
  }
  // a write whose failure puts back what it noted as stored (undo)
  _job(p, undo) { return p.catch((e) => { undo(); throw e; }); }
  _ask(parts) { return this.link.ask({ type: 'functions_board/change', parts, client: this.client() }); }
  // the list of functions: each one put on it or taken off since, whatever another board did to the others (0.36.5, B06)
  async _writeFns(d, fj, was, told) {
    const mine = JSON.parse(fj), base = was != null ? JSON.parse(was) : [];
    let parts = base.filter((x) => !mine.includes(x)).map((label) => ({ op: 'function', label, to: 'out' }))
      .concat(mine.filter((x) => !base.includes(x)).map((label) => ({ op: 'function', label, to: 'in', at: mine.indexOf(label) })));
    // (the same ones in another order)
    if (!parts.length) parts = [{ op: 'functions', to: mine, on: this.fnRev }];
    // (0.37.1b5) in flight, as a layout is: another board's list read meanwhile (asked before this one was sent) isn't
    // taken over this board's own, which would be stored and then shown as old
    this.flying.add('fns');
    let r;
    try { r = await this._ask(parts); } catch (e) { this.last.fns = was; throw e; } finally { this.flying.delete('fns'); }
    if (!r.done && !r.changed) { this.last.fns = was; this.refused.set('fns', fj); told.push({ kind: 'refused', label: null, res: r }); return; }
    this.refused.delete('fns');
    const now = r.done ? r.functions : r.changed[0].functions;
    this.fnRev = r.done ? r.fn_rev : r.changed[0].rev;
    this.last.fns = JSON.stringify(now);
    if (this.last.fns === fj) return;
    // stored with another board's changes: taken in, under whatever this board changed again meanwhile
    // (0.37.1, a third review: 09: kept as it was, its next save took the other board's out)
    d.functions = JSON.stringify(d.functions) === fj ? now.slice() : mergeFunctions(mine, d.functions, now);
    told.push({ kind: 'functions' });
  }
  async _writeLayout(d, label, j, was, told) {
    const key = 'l:' + label, back = () => { if (was == null) this.last.layouts.delete(label); else this.last.layouts.set(label, was); };
    if (j == null) this.last.layouts.delete(label); else this.last.layouts.set(label, j);
    let r;
    this.flying.add(key);
    try { r = await this._ask([{ op: 'layout', label, on: this.revs[label] || 0, to: j == null ? null : JSON.parse(j) }]); } catch (e) { back(); throw e; } finally { this.flying.delete(key); }
    if (r.done) { this.revs[label] = (r.revs || {})[label] || 0; this.refused.delete(key); return; }
    if (r.changed) {
      // another board saved this function's layout since this one read it: its version wins
      this.revs[label] = r.changed[0].rev;
      this.takeLayout(d, label, r.changed[0].now);
      // (with nothing of this board's lost, there is nothing to say: it was never arranged here, or only marked as one whose label is
      // gone, lib/labels.js; and so when the function itself went there. 0.39.0b10: "attic was rearranged on another board", of one
      // that had just been merged)
      const own = JSON.parse(j), none = r.changed[0].now == null || (was == null ? blank(own) : !!own && bare(own) === bare(JSON.parse(was)));
      told.push(Object.assign({ label, layout: r.changed[0].now }, none ? { kind: 'taken' } : {}));
      return;
    }
    back();
    this.refused.set(key, j);
    told.push({ kind: 'refused', label, res: r });
  }
  // a layout as stored elsewhere, put in d and noted as stored
  takeLayout(d, label, layout) {
    if (layout) { d.layouts[label] = cleanLayout(layout); this.last.layouts.set(label, JSON.stringify(d.layouts[label])); }
    else { delete d.layouts[label]; this.last.layouts.delete(label); }
  }

  // ---- what another board saved, taken into d; what this board changed and hasn't written yet stays.
  // Returns { setUp } (whether the integration is on now), or null when there's nothing to take.
  async takeRemote(d) {
    if (this.mode !== 'shared') return null;
    const r = await this.link.ask({ type: 'functions_board/get' });
    const s2 = (r && r.data) || {}, revs = (r && r.revs) || {};
    if (r && r.version) this.version = r.version;
    if (r && r.parking) this.parking = r.parking;
    if (r && r.changed) this.changed = r.changed;
    const fns = Array.isArray(s2.functions) ? s2.functions.filter((f) => typeof f === 'string') : [];
    if (JSON.stringify(d.functions) === this.last.fns && !this.flying.has('fns')) { d.functions = fns; this.last.fns = JSON.stringify(fns); if (r && r.fn_rev != null) this.fnRev = r.fn_rev; }
    const remote = s2.layouts && typeof s2.layouts === 'object' ? s2.layouts : {};
    new Set([...Object.keys(remote), ...Object.keys(d.layouts)]).forEach((label) => {
      const mine = json(d.layouts[label]), synced = this.last.layouts.has(label) ? this.last.layouts.get(label) : null;
      if (mine !== synced || this.flying.has('l:' + label)) return;
      this.takeLayout(d, label, remote[label]);
      this.revs[label] = revs[label] || 0;
    });
    await this.checksRead(d);
    return { setUp: r ? r.set_up !== false : null };
  }
  // one function's checks as they are kept, put in d. (0.39.0b9) An answer asked before a change and heard after it is older
  // than what is here: the revision says so
  _checksTake(d, label, rows, marks, rev) {
    if (rev != null && rev < (this.checkRevs[label] || 0)) return false;
    const list = this._checksIn(label, rows);
    if (list.length) d.checks[label] = list; else delete d.checks[label];
    this.marks[label] = marks || {};
    if (rev != null) this.checkRevs[label] = rev;
    return true;
  }
  _resultsTake(label, res, ms) { this.results[label] = Object.fromEntries(Object.entries(res || {}).map(([id, x]) => [id, Object.assign({}, x, { at: ms(x.at) })])); }
  // every function's saved checks, and how each came out; false when they couldn't be read (unread)
  async checksRead(d) {
    if (this.mode !== 'shared') return true;
    const r = await this.link.ask({ type: 'functions_board/checks' }, { optional: 'said where they would be listed, and asked again', fallback: null });
    if (!r || !r.checks || typeof r.checks !== 'object') { this.unread = true; return false; }
    const ms = this._ms(r);
    d.checks = d.checks || {};
    new Set([...Object.keys(r.checks), ...Object.keys(d.checks)]).forEach((l) => this._checksTake(d, l, r.checks[l] || [], (r.marks || {})[l], (r.revs || {})[l] || 0));
    const had = this.results;
    this.results = {};
    new Set([...Object.keys(had), ...Object.keys(r.results || {})]).forEach((l) => { if (!this._looks.take(l, r.look)) this.results[l] = had[l] || {}; else if ((r.results || {})[l]) this._resultsTake(l, r.results[l], ms); });
    this.unread = false;
    return true;
  }
  // one function's, as another board saved them (or how they came out there); true when taken
  async takeRemoteChecks(d, label) {
    if (this.unread) return this.checksRead(d);
    const r = await this.link.ask({ type: 'functions_board/checks', label }, { optional: 'what is shown stays as it was read, until it is asked again', fallback: null });
    if (!r || !Array.isArray(r.checks)) return false;
    d.checks = d.checks || {};
    if (!this._checksTake(d, label, r.checks, r.marks, r.rev)) return false;
    if (this._looks.take(label, r.look)) this._resultsTake(label, r.results, this._ms(r));
    return true;
  }
  // how a check came out when it was last run, on whichever board, while that is still of the check, the rules and everything its run
  // was given (0.39.0b11: the integration says so, `current`; not known is no yes); else null
  resultOf(label, id) { const r = (this.results[label] || {})[id], m = this.marks[label] || {}; return r && r.current === true && r.of === m[id] && (r.rules || null) === (m[FN_RULES_ID] || null) ? r : null; }
  // (0.39.0b16) what is kept of a check as it is written here, whether it still counts or not: { run: which run it is, current }, or null.
  // For lib/confirm.js, which holds what came of the check in this page against it
  keptOf(label, id) { const r = (this.results[label] || {})[id], m = this.marks[label] || {}; return r && r.run != null && r.of === m[id] && (r.rules || null) === (m[FN_RULES_ID] || null) ? { run: r.run, current: r.current === true } : null; }
  // how a function's checks came out here, kept for every board. rows: [{ id, how, why }], of the checks and the rules as
  // this board has them; given: what its run was handed ({ what: its mark }: _checksWith), sent once for all that had the same. (A
  // check another board changed meanwhile isn't taken, nor one run on what isn't there any more: this was of another) → which were
  // taken, which are known to be of something that is another now (other, 0.39.0b12), and whether it could tell (known), or null when it wasn't asked or didn't answer
  async checksRan(label, rows) {
    const marks = this.marks[label] || {}, sets = [], at = new Map(), setOf = (g) => { const k = canon(g || {}); if (!at.has(k)) { at.set(k, sets.length); sets.push(g || {}); } return at.get(k); };
    const sent = rows.filter((x) => marks[x.id] && Object.keys(x.given || {}).length <= GIVEN_MAX).map((x) => Object.assign({ id: x.id, of: marks[x.id], how: x.how, with: setOf(x.given) }, x.why ? { why: String(x.why).slice(0, 2000) } : {}));
    if (this.mode !== 'shared' || !sent.length) return null;
    const r = await this.link.ask({ type: 'functions_board/check_results', label, rows: sent, sets, answers: ANSWERS, rules: marks[FN_RULES_ID] || null, client: this.client() }, { optional: 'the answer shows here all the same; other boards don\'t have it', fallback: null });
    if (r && r.results && this._looks.take(label, r.look)) this._resultsTake(label, r.results, this._ms(r));
    // (runs: which run each one taken is, as the integration kept it with this very answer, whatever was heard of since)
    return r ? { took: r.took || [], other: r.other || [], known: r.known !== false, runs: Object.fromEntries((r.took || []).map((id) => [id, ((r.results || {})[id] || {}).run]).filter(([, m]) => m != null)) } : null;
  }
}
// a board's data from before saved checks had a place of their own: taken out of its layouts
function checksOut(data) {
  const checks = Object.assign({}, data.checks);
  Object.entries(data.layouts || {}).forEach(([k, L]) => {
    if (!L || !Array.isArray(L.checks)) return;
    const list = L.checks.map((x) => cleanCheck(x, STORED)).filter(Boolean);
    if (list.length && !(checks[k] && checks[k].length)) checks[k] = list;
    delete L.checks;
  });
  return Object.assign(data, { checks });
}
