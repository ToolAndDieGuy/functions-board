// The board's own data, kept and shared (0.22.0, class BoardSync, `this._sync` on the board): every write of the
// board's functions, layouts, saved checks and per-person view goes through here, and only here. It reads them at
// start (moving older layouts of data on), remembers what's stored so only what changed is written, writes each
// layout with its revision (another board's newer one wins and is handed back), and takes in what another board
// saved without losing a change of this one still waiting to be written.
//
// Where it's kept: with the integration (shared by every administrator: functions_board/*), else in this person's
// own frontend data (frontend/set_user_data). This is the integration's data, not Home Assistant's configuration:
// the write gateway is for that.
import { cleanCheck, expKnown } from './sandbox/checks.js';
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
// checks by id: added, added; taken out or changed, unless another board changed it meanwhile (then theirs stays, in
// ids). (0.37.1, N05) One this board changed that another board deleted meanwhile: the change wins and the check is
// back (the maintainer's call: "you can always just delete it again"), and it is named in `back` so the person
// who changed it is told, where it came back without a word. → { list, ids, back }
export function mergeChecks(base, mine, now) {
  const by = (xs) => new Map(xs.filter((c) => c && typeof c.id === 'string').map((c) => [c.id, c])), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const b = by(base), m = by(mine), n = by(now), out = new Map(n), ids = new Set(), back = [];
  m.forEach((c, id) => {
    if (!b.has(id)) { if (!out.has(id)) out.set(id, c); return; }
    if (same(c, b.get(id))) return;
    if (n.has(id) && !same(n.get(id), b.get(id))) ids.add(id); else { if (!n.has(id)) back.push(id); out.set(id, c); }
  });
  b.forEach((c, id) => { if (m.has(id)) return; if (n.has(id) && !same(n.get(id), c)) ids.add(id); else out.delete(id); });
  const order = now.map((c) => c.id).filter((id) => out.has(id)).concat([...m.keys()].filter((id) => out.has(id) && !n.has(id)));
  return { list: order.map((id) => out.get(id)), ids: [...ids].sort(), back: back.sort() };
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
const checksOf = (raw) => (Array.isArray(raw) ? raw : []).slice(0, 50).map((x) => cleanCheck(x, STORED)).filter(Boolean);
// (rc21) a stored check this board can't read whole: none of it (a step from a newer board only, a malformed row), or
// with a step or an expectation left out that the stored one doesn't itself say is left out
const lostPart = (raw, c) => !c || (c.cut || []).includes('unknown') && !(Array.isArray(raw.cut) && raw.cut.includes('unknown'));

export class BoardSync {
  // link: the board's Link; opt: { key (the user-data key), client() (this board's id, so its own saves aren't taken
  // back in as another's) }
  constructor(link, opt = {}) {
    this.link = link;
    this.key = opt.key;
    this.client = opt.client || (() => '');
    // (0.22.2) the board's shared data is about to change (functions, layouts, checks; not the person's own view)
    this.wrote = opt.wrote || (() => {});
    // (0.22.2) layouts and checks being written now: another board's copy read meanwhile may be older than this write
    this.flying = new Set();
    this.mode = 'user';      // 'shared' (the integration keeps it) or 'user' (this person's own frontend data)
    this.parking = {};       // (0.38.0) the integration's parking labels, by id: whose each is
    this.changed = null;     // (0.38.0) when each function last changed (ms), by label; null: nothing keeps it
    this._homeNow = [];      // choices of Home's that show already and aren't kept yet
    this.home = cleanHomeView(null); // (0.38.0) the order this person chose for Home, and their own orders
    this.aside = null;       // (0.39.0) what people set aside across the home, by key ({ level, sig, at (ms), note }); null: not read
    this.perLayout = false;  // the integration takes one layout per write, with revisions (v0.4)
    this.sepChecks = false;  // saved checks in their own store (0.14.0)
    this.revs = {};
    this.fnRev = null; this.checkRevs = {}; this.checkRevsKnown = false;
    // (rc21) stored checks this board can't read whole, as stored: { label: [{ id, raw, clean }] } (clean: the row as
    // this board shows it, as text; null when it shows none of it). Written back as they are with every save of that
    // function's checks: saving one check sent the list without them, at the newest revision, and they were gone
    this.opaque = new Map();
    // (rc21) the saved checks couldn't be read: none are written until they have been
    this.checksUnread = false;
    this.forget();
  }
  // the checks to show, of a stored list; what can't be read whole is noted
  _checksIn(label, raw) {
    const rows = (Array.isArray(raw) ? raw : []).slice(0, 50), keep = [], list = [];
    rows.forEach((x) => {
      const c = cleanCheck(x, STORED);
      if (c) list.push(c);
      if (x && typeof x === 'object' && lostPart(x, c)) keep.push({ id: c ? c.id : null, raw: x, clean: c ? JSON.stringify(c) : null });
    });
    if (keep.length) this.opaque.set(label, keep); else this.opaque.delete(label);
    return list;
  }
  // ... and the list to store: a row still as it was read goes back as it was stored, and what isn't shown goes along
  _checksOut(label, mine) {
    const keep = this.opaque.get(label) || [];
    if (!keep.length) return mine;
    const by = new Map(keep.filter((k) => k.id != null).map((k) => [k.id, k]));
    return mine.map((c) => { const k = by.get(c.id); return !k ? c : k.clean === JSON.stringify(c) ? k.raw : withLater(c, k.raw); }).concat(keep.filter((k) => k.clean == null).map((k) => k.raw));
  }
  // (rc21) a first board that wasn't moved into the integration: forgotten as stored, once (true: save it again)
  notStored() {
    if (!this.unmoved) return false;
    this.unmoved = false; this.last.shared = null; this.last.fns = null; this.last.layouts = new Map();
    return true;
  }
  // ---- what people set aside across the home (0.39.0, setaside.py): a finding that is as it should be, shared by every board
  // (the integration's times are seconds on its own clock: here they are this browser's milliseconds)
  _asideIn(r) {
    const skew = r && typeof r.now === 'number' ? Date.now() - r.now * 1000 : 0;
    return (this.aside = Object.fromEntries(Object.entries((r && r.items) || {}).map(([k, d]) => [k, Object.assign({}, d, { at: d && d.at ? d.at * 1000 + skew : null })])));
  }
  async asideRead() { return this._asideIn(await this.link.ask({ type: 'functions_board/aside' }, { optional: 'an integration from before 0.39.0 (updated, not restarted) keeps no such list', fallback: null })); }
  // rec: { level, sig, note }, or null to bring it back. Throws when it couldn't be kept
  async asidePut(key, rec) { return this._asideIn(await this.link.ask(Object.assign({ type: 'functions_board/set_aside', key, client: this.client() }, rec || {}))); }
  // ---- the order this person chose for Home (0.38.0), under a key of its own: the rest of their view is written whole
  // by whichever page they last touched, so an order made on a phone was lost to a computer left open. Here each change
  // is made on what is stored now, one at a time
  async _homeStored(o) {
    const r = await this.link.ask({ type: 'frontend/get_user_data', key: this.key + '_home' }, o);
    return cleanHomeView(r && r.value);
  }
  // (one after another with the changes: a read asked before a change never undoes it on the page)
  _homeNext(run) { const p = (this._homeQ || Promise.resolve()).then(run); this._homeQ = p.catch(() => null); return p; }
  // (0.39.0b8) one asked before, answered after a choice: the choice stays on the page (opening Home asks again, and an answer
  // that came late put the order from before back until the choice was kept)
  homeRead(o) { return this._homeNext(async () => { const v = await this._homeStored(o); return (this.home = this._homeNow.reduce((a, change) => change(a) || a, v)); }); }
  // change(view) -> the view to keep, or null to leave it. Returns the view kept, or null when it was left
  // now: a choice that shows at once, before it is kept (and stays, for this visit, when it couldn't be)
  homeChange(change, { now = false } = {}) {
    if (now) { this._homeNow.push(change); this.home = change(this.home) || this.home; }
    return this._homeNext(async () => {
      const next = change(await this._homeStored());
      if (!next) return null;
      await this.link.ask({ type: 'frontend/set_user_data', key: this.key + '_home', value: next });
      this.home = next;
      return next;
    }).finally(() => { this._homeNow = this._homeNow.filter((x) => x !== change); });
  }
  // how many things a newer board expects of a check, where they are all this board can't read of it: it can be edited here,
  // and they go back with it (0: none, or there is more it can't read)
  later(label, id) { const k = (this.opaque.get(label) || []).find((x) => x.id === id); return k && laterOnly(k.raw) ? laterOf(k.raw).length : 0; }
  // how many of a function's stored checks this board can't show at all
  hidden(label) { return (this.opaque.get(label) || []).filter((k) => k.clean == null).length; }
  // what's stored, as last written or read (so nothing already there is written again)
  forget() { this.last = { shared: null, fns: null, layouts: new Map(), checks: new Map(), ui: null, user: null }; }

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
    if (!r) { this.mode = 'user'; return { data: legacy, setUp: false, migrated: false }; }
    this.mode = 'shared';
    this.perLayout = !!r.revs;
    this.revs = Object.assign({}, r.revs || {});
    this.fnRev = r.fn_rev != null ? r.fn_rev : null;
    // (0.36.9, S1) the integration's version: a page older than it was left open across an update
    this.version = r.version || null;
    // (0.38.0) the parking labels the integration made: { parking label id: its function's label }
    this.parking = r.parking || {};
    this.changed = r.changed || null;
    let shared = (r && r.data) || {}, migrated = false;
    // (rc21) the page is served by the integration it talks to, so the checks have a store of their own whenever the
    // layouts have revisions: a read that fails is a read that failed, asked once more and then again before anything
    // is saved. Taken for an older integration, the checks made next went into the layout, where no reload looked
    let chRes = null;
    for (let i = 0; i < 2 && !chRes; i++) chRes = await this.link.ask({ type: 'functions_board/checks' }, { optional: 'asked again before any check is saved', fallback: null });
    const got = !!(chRes && chRes.checks && typeof chRes.checks === 'object');
    this.sepChecks = got || this.perLayout;
    this.checksUnread = this.sepChecks && !got;
    this.checkRevsKnown = !!(chRes && chRes.revs);
    this.checkRevs = Object.assign({}, (chRes && chRes.revs) || {});
    const checks = {};
    this.opaque = new Map();
    if (got) Object.entries(chRes.checks).forEach(([k, v]) => { const list = this._checksIn(k, v); if (list.length) checks[k] = list; });
    const uiData = await this.link.ask({ type: 'frontend/get_user_data', key: this.key + '_ui' });
    if (!Array.isArray(shared.functions) && (Array.isArray(legacy.functions) || legacy.layouts)) {
      // a board from before the integration kept its data: it's moved there, once
      // (rc21) only into a store that has none yet (two people's first visits each wrote theirs, the second over the
      // first), and moved only when the integration says it took it: refused (too large, say), it was called moved
      const mine = { v: 1, functions: legacy.functions || [], layouts: legacy.layouts || {} };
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
    if (this.sepChecks && shared.layouts && typeof shared.layouts === 'object') {
      Object.entries(shared.layouts).forEach(([k, L]) => {
        if (L && Array.isArray(L.checks)) {
          if (!checks[k] && !this.checksUnread && L.checks.length) { const list = checksOf(L.checks); if (list.length) checks[k] = list; }
          delete L.checks;
        }
      });
    }
    return {
      data: { functions: shared.functions || [], layouts: shared.layouts || {}, checks, ui: (uiData && uiData.value && uiData.value.ui) || legacy.ui || {} },
      setUp: r.set_up !== false, migrated,
    };
  }

  // ---- what's stored: noted after reading or taking in another board's (part: 'shared' | 'ui' | all)
  sharedJson(d) { return JSON.stringify({ v: 1, functions: d.functions, layouts: d.layouts }); }
  uiJson(d) { return JSON.stringify({ ui: d.ui }); }
  markSaved(d, part) {
    if (!part || part === 'shared') {
      this.last.shared = this.sharedJson(d);
      this.last.fns = JSON.stringify(d.functions);
      this.last.layouts = new Map(Object.entries(d.layouts).map(([k, L]) => [k, JSON.stringify(L)]));
      // (an empty list is stored as none, as write() and takeRemoteChecks() see it: 0.22.0, before which a function
      // whose checks were all deleted never took another board's in again)
      this.last.checks = new Map(Object.entries(d.checks || {}).filter(([, list]) => list && list.length).map(([k, list]) => [k, JSON.stringify(list)]));
    }
    if (!part || part === 'ui') this.last.ui = this.uiJson(d);
    if (!part) this.last.user = JSON.stringify(d);
  }

  // ---- writing what changed. Returns the layouts another board saved since this one read them: { label, layout }
  // (its version won and is now in d; the board redraws and says so)
  async write(d) {
    const jobs = [], conflicts = [];
    let ownView = 0;
    if (this.mode === 'shared') {
      const uj = this.uiJson(d);
      if (uj !== this.last.ui) { const was = this.last.ui; this.last.ui = uj; ownView = 1; jobs.push(this._job(this.link.ask({ type: 'frontend/set_user_data', key: this.key + '_ui', value: JSON.parse(uj) }), () => { if (this.last.ui === uj) this.last.ui = was; })); }
      if (this.perLayout) {
        // only what changed: the functions list, and each layout on its own with its revision
        const fj = JSON.stringify(d.functions);
        if (fj !== this.last.fns) { const was = this.last.fns; this.last.fns = fj; jobs.push(this._writeFns(d, fj, was, conflicts)); }
        new Set([...Object.keys(d.layouts), ...this.last.layouts.keys()]).forEach((label) => {
          const L = d.layouts[label];
          let j = null;
          if (L) {
            if (this.sepChecks && 'checks' in L) { const copy = Object.assign({}, L); delete copy.checks; j = JSON.stringify(copy); } else j = JSON.stringify(L);
          }
          const was = this.last.layouts.has(label) ? this.last.layouts.get(label) : null;
          if (j !== was) jobs.push(this._writeLayout(d, label, j, was, conflicts));
        });
      } else {
        const sj = this.sharedJson(d);
        if (sj !== this.last.shared) { const was = this.last.shared; this.last.shared = sj; jobs.push(this._job(this.link.ask({ type: 'functions_board/set', data: JSON.parse(sj), client: this.client() }), () => { if (this.last.shared === sj) this.last.shared = was; })); }
      }
      // (rc21) saved checks not read yet are read first; still unread, none are written (the rest is)
      if (this.sepChecks && this.checksUnread) { try { await this._checksRecover(d); } catch (e) { jobs.push(Promise.reject(e)); } }
      if (this.sepChecks && !this.checksUnread) {
        const cur = d.checks || {};
        new Set([...Object.keys(cur), ...this.last.checks.keys()]).forEach((label) => {
          const list = cur[label], j = list && list.length ? JSON.stringify(list) : null;
          const was = this.last.checks.has(label) ? this.last.checks.get(label) : null;
          if (j !== was) jobs.push(this._writeChecks(d, label, j, was, conflicts));
        });
      }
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
    return conflicts;
  }
  // a write whose failure puts back what it noted as stored (undo)
  _job(p, undo) { return p.catch((e) => { undo(); throw e; }); }
  // (0.36.5, B06) the functions list and each function's checks are written with the revision this board read: one
  // saved by another board since is answered with what's stored, and this board's own changes (since what it last had)
  // are put on that and written again. conflicts: { kind: 'functions' } or { kind: 'checks', label, ids, back }
  async _writeFns(d, fj, was, conflicts) {
    let mine = JSON.parse(fj), r = null, merged = false;
    const base = was != null ? JSON.parse(was) : null;
    // (0.36.7, C03) the revision a conflict answered with is used for the merged write, and kept only once a write has
    // landed: a merged write that fails leaves this board's older revision, so its next save meets the conflict again
    // and merges again, rather than writing its own list over the other board's at the newer revision
    let rev = this.fnRev;
    // (0.37.1b5) in flight, as a layout's and a function's checks are: another board's list read meanwhile (asked
    // before this one was sent) isn't taken over this board's own, which would be stored and then shown as old
    this.flying.add('fns');
    try {
      for (let i = 0; i < 4; i++) {
        r = await this.link.ask(Object.assign({ type: 'functions_board/set_functions', functions: mine, client: this.client() }, rev != null ? { rev } : {}));
        if (!(r && r.conflict)) break;
        rev = r.rev;
        mine = mergeFunctions(base || [], JSON.parse(fj), r.functions || []);
        merged = true;
      }
    } catch (e) { this.last.fns = was; throw e; } finally { this.flying.delete('fns'); }
    if (r && r.conflict) { this.last.fns = was; throw Object.assign(new Error('the functions list kept changing on another board'), { code: 'still_changing' }); }
    if (r && r.rev != null) this.fnRev = r.rev;
    const mj = JSON.stringify(mine);
    this.last.fns = mj;
    if (merged && mj !== fj) {
      // stored with another board's changes: taken in, unless this board changed the list again meanwhile
      if (JSON.stringify(d.functions) === fj) d.functions = mine.slice();
      // (0.37.1, a third review: 09) changed again meanwhile: this board's newer changes (since what it sent) are put on
      // what is stored now. Kept as it was, its next save, at the stored revision, took the other board's out
      else d.functions = mergeFunctions(JSON.parse(fj), d.functions, mine);
      conflicts.push({ kind: 'functions' });
    }
  }
  // (rc21) the saved checks read at last: what is stored, with the checks made here meanwhile put on it (then
  // written as any change is, each function's at the revision just read)
  async _checksRecover(d) {
    const chRes = await this.link.ask({ type: 'functions_board/checks' }, { optional: 'asked again at the next save', fallback: null });
    if (!(chRes && chRes.checks && typeof chRes.checks === 'object')) throw Object.assign(new Error('the saved checks couldn\u2019t be read, so none are saved yet'), { code: 'checks_unread' });
    const mine = d.checks || {};
    d.checks = {};
    this.last.checks = new Map();
    this.checkRevsKnown = !!chRes.revs;
    this.checkRevs = Object.assign({}, chRes.revs || {});
    new Set([...Object.keys(chRes.checks), ...Object.keys(mine)]).forEach((label) => {
      const stored = this._checksIn(label, chRes.checks[label]);
      if (stored.length) this.last.checks.set(label, JSON.stringify(stored));
      const list = mergeChecks([], mine[label] || [], stored).list;
      if (list.length) d.checks[label] = list;
    });
    this.checksUnread = false;
  }
  async _writeChecks(d, label, j, was, conflicts) {
    if (j == null) this.last.checks.delete(label); else this.last.checks.set(label, j);
    this.flying.add('c:' + label);
    let mine = j == null ? [] : JSON.parse(j), r = null, ids = [], back = [], merged = false;
    const base = was == null ? [] : JSON.parse(was);
    // (0.36.7, C03) as for the list: the conflict's revision is this board's only once a write has landed
    let rev = this.checkRevs[label] != null || this.checkRevsKnown ? this.checkRevs[label] || 0 : null;
    try {
      for (let i = 0; i < 4; i++) {
        r = await this.link.ask(Object.assign({ type: 'functions_board/set_checks', label, checks: this._checksOut(label, mine), client: this.client() }, rev != null ? { rev } : {}));
        if (!(r && r.conflict)) break;
        rev = r.rev;
        ({ list: mine, ids, back } = mergeChecks(base, j == null ? [] : JSON.parse(j), this._checksIn(label, r.checks)));
        merged = true;
      }
      if (r && r.conflict) throw Object.assign(new Error('the checks kept changing on another board'), { code: 'still_changing' });
    } catch (e) {
      if (was == null) this.last.checks.delete(label); else this.last.checks.set(label, was);
      throw e;
    } finally { this.flying.delete('c:' + label); }
    if (r && r.rev != null) this.checkRevs[label] = r.rev;
    const mj = mine.length ? JSON.stringify(mine) : null;
    if (mj == null) this.last.checks.delete(label); else this.last.checks.set(label, mj);
    if (merged && mj !== j) {
      d.checks = d.checks || {};
      const now = d.checks[label] && d.checks[label].length ? JSON.stringify(d.checks[label]) : null;
      if (now === j) { if (mine.length) d.checks[label] = mine; else delete d.checks[label]; }
      // (0.37.1, a third review: 09) the same for checks changed again meanwhile
      else { const re = mergeChecks(j == null ? [] : JSON.parse(j), d.checks[label] || [], mine).list; if (re.length) d.checks[label] = re; else delete d.checks[label]; }
      conflicts.push({ kind: 'checks', label, ids, back });
    } else if (merged && back.length) conflicts.push({ kind: 'checks', label, ids, back });  // (what was stored is this board's own list: only the word)
  }
  async _writeLayout(d, label, j, was, conflicts) {
    if (j == null) this.last.layouts.delete(label); else this.last.layouts.set(label, j);
    let r;
    this.flying.add('l:' + label);
    try {
      r = await this.link.ask({ type: 'functions_board/set_layout', label, layout: j == null ? null : JSON.parse(j), rev: this.revs[label] || 0, client: this.client() });
    } catch (e) {
      if (was == null) this.last.layouts.delete(label); else this.last.layouts.set(label, was);
      throw e;
    } finally { this.flying.delete('l:' + label); }
    if (r && r.conflict) {
      // another board saved this function's layout since this one read it: its version wins
      this.revs[label] = r.rev;
      this.takeLayout(d, label, r.layout);
      conflicts.push({ label, layout: r.layout });
    } else if (r && r.rev != null) this.revs[label] = r.rev;
  }
  // a layout as stored elsewhere, put in d and noted as stored
  takeLayout(d, label, layout) {
    if (layout) { d.layouts[label] = cleanLayout(layout); this.last.layouts.set(label, JSON.stringify(d.layouts[label])); }
    else { delete d.layouts[label]; this.last.layouts.delete(label); }
  }

  // ---- what another board saved, taken into d; what this board changed and hasn't written yet stays.
  // Returns { fbMode } (the mode as the integration has it now), or null when there's nothing to take.
  async takeRemote(d) {
    if (this.mode !== 'shared') return null;
    const r = await this.link.ask({ type: 'functions_board/get' });
    const s2 = (r && r.data) || {}, revs = (r && r.revs) || {};
    if (r && r.version) this.version = r.version;
    if (r && r.parking) this.parking = r.parking;
    if (r && r.changed) this.changed = r.changed;
    const fns = Array.isArray(s2.functions) ? s2.functions.filter((f) => typeof f === 'string') : [];
    if ((JSON.stringify(d.functions) === this.last.fns && !this.flying.has('fns')) || !this.perLayout) { d.functions = fns; this.last.fns = JSON.stringify(fns); if (r && r.fn_rev != null) this.fnRev = r.fn_rev; }
    const remote = s2.layouts && typeof s2.layouts === 'object' ? s2.layouts : {};
    new Set([...Object.keys(remote), ...Object.keys(d.layouts)]).forEach((label) => {
      const mine = d.layouts[label] ? JSON.stringify(d.layouts[label]) : null;
      const synced = this.last.layouts.has(label) ? this.last.layouts.get(label) : null;
      if ((mine !== synced || this.flying.has('l:' + label)) && this.perLayout) return;
      this.takeLayout(d, label, remote[label]);
      this.revs[label] = revs[label] || 0;
    });
    this.last.shared = this.sharedJson(d);
    if (this.sepChecks) await this.takeRemoteChecks(d, null);
    return { setUp: r ? r.set_up !== false : null };
  }
  // one function's saved checks (label) or every function's (null), as another board saved them; true when taken
  async takeRemoteChecks(d, label) {
    const chRes = await this.link.ask(Object.assign({ type: 'functions_board/checks' }, label ? { label } : {}), { optional: 'older integrations keep saved checks inside each layout', fallback: null });
    if (!chRes) return false;
    if (this.checksUnread) { try { await this._checksRecover(d); return true; } catch (e) { return false; } }
    d.checks = d.checks || {};
    const take = (l, raw) => {
      const cur = d.checks[l], mine = cur && cur.length ? JSON.stringify(cur) : null;
      const synced = this.last.checks.has(l) ? this.last.checks.get(l) : null;
      if (mine !== synced || this.flying.has('c:' + l)) return false;  // a change of this board's own still waiting to be written (or being written) stays
      const list = this._checksIn(l, raw);
      if (list.length) { d.checks[l] = list; this.last.checks.set(l, JSON.stringify(list)); }
      else { delete d.checks[l]; this.last.checks.delete(l); }
      const rv = label ? chRes.rev : chRes.revs && chRes.revs[l];
      if (rv != null) this.checkRevs[l] = rv; else if (chRes.revs) this.checkRevs[l] = 0;
      return true;
    };
    if (label) return Array.isArray(chRes.checks) ? take(label, chRes.checks) : false;
    if (!chRes.checks || typeof chRes.checks !== 'object') return false;
    new Set([...Object.keys(chRes.checks), ...Object.keys(d.checks)]).forEach((l) => take(l, chRes.checks[l]));
    return true;
  }
}
