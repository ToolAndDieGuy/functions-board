// The board's own data, kept and shared (0.22.0, class BoardSync, `this._sync` on the board): every write of the
// board's functions, layouts, saved checks and per-person view goes through here, and only here. It reads them at
// start (moving older layouts of data on), remembers what's stored so only what changed is written, writes each
// layout with its revision (another board's newer one wins and is handed back), and takes in what another board
// saved without losing a change of this one still waiting to be written.
//
// Where it's kept: with the integration (shared by every administrator: functions_board/*), else in this person's
// own frontend data (frontend/set_user_data). This is the integration's data, not Home Assistant's configuration:
// the write gateway is for that.
import { cleanCheck } from './sandbox.js';
import { cleanLayout } from './clean.js';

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
const checksOf = (raw) => (Array.isArray(raw) ? raw : []).slice(0, 50).map(cleanCheck).filter(Boolean);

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
    this.perLayout = false;  // the integration takes one layout per write, with revisions (v0.4)
    this.sepChecks = false;  // saved checks in their own store (0.14.0)
    this.revs = {};
    this.fnRev = null; this.checkRevs = {}; this.checkRevsKnown = false;
    this.forget();
  }
  // what's stored, as last written or read (so nothing already there is written again)
  forget() { this.last = { shared: null, fns: null, layouts: new Map(), checks: new Map(), ui: null, user: null }; }

  // ---- start: { data: { functions, layouts, checks, ui }, fbMode, migrated }
  async load() {
    let r = null;
    try { r = await this.link.ask({ type: 'functions_board/get' }, { optional: 'without the integration, the board keeps its data in this user’s own data' }); } catch (e) { r = null; }
    const ud = await this.link.ask({ type: 'frontend/get_user_data', key: this.key }, { fallback: null });
    const legacy = (ud && ud.value) || {};
    if (!r) { this.mode = 'user'; return { data: legacy, fbMode: 'organise', migrated: false }; }
    this.mode = 'shared';
    this.perLayout = !!r.revs;
    this.revs = Object.assign({}, r.revs || {});
    this.fnRev = r.fn_rev != null ? r.fn_rev : null;
    // (0.36.9, S1) the integration's version: a page older than it was left open across an update
    this.version = r.version || null;
    // (0.38.0) the parking labels the integration made: { parking label id: its function's label }
    this.parking = r.parking || {};
    let shared = (r && r.data) || {}, migrated = false;
    const chRes = await this.link.ask({ type: 'functions_board/checks' }, { optional: 'older integrations keep saved checks inside each layout', fallback: null });
    this.sepChecks = !!(chRes && chRes.checks && typeof chRes.checks === 'object');
    this.checkRevsKnown = !!(chRes && chRes.revs);
    this.checkRevs = Object.assign({}, (chRes && chRes.revs) || {});
    const checks = {};
    if (this.sepChecks) Object.entries(chRes.checks).forEach(([k, v]) => { const list = checksOf(v); if (list.length) checks[k] = list; });
    const uiData = await this.link.ask({ type: 'frontend/get_user_data', key: this.key + '_ui' }, { fallback: null });
    if (!Array.isArray(shared.functions) && (Array.isArray(legacy.functions) || legacy.layouts)) {
      // a board from before the integration kept its data: it's moved there, once
      shared = { v: 1, functions: legacy.functions || [], layouts: legacy.layouts || {} };
      await this.link.ask({ type: 'functions_board/set', data: shared, client: this.client() }, { fallback: null });
      this.revs = {};
      Object.keys(shared.layouts || {}).forEach((k) => { this.revs[k] = 1; });
      migrated = true;
    }
    if (this.sepChecks && shared.layouts && typeof shared.layouts === 'object') {
      Object.entries(shared.layouts).forEach(([k, L]) => {
        if (L && Array.isArray(L.checks)) {
          if (!checks[k] && L.checks.length) { const list = checksOf(L.checks); if (list.length) checks[k] = list; }
          delete L.checks;
        }
      });
    }
    return {
      data: { functions: shared.functions || [], layouts: shared.layouts || {}, checks, ui: (uiData && uiData.value && uiData.value.ui) || legacy.ui || {} },
      fbMode: r.mode === 'full' ? 'full' : 'organise', migrated,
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
      if (this.sepChecks) {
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
  async _writeChecks(d, label, j, was, conflicts) {
    if (j == null) this.last.checks.delete(label); else this.last.checks.set(label, j);
    this.flying.add('c:' + label);
    let mine = j == null ? [] : JSON.parse(j), r = null, ids = [], back = [], merged = false;
    const base = was == null ? [] : JSON.parse(was);
    // (0.36.7, C03) as for the list: the conflict's revision is this board's only once a write has landed
    let rev = this.checkRevs[label] != null || this.checkRevsKnown ? this.checkRevs[label] || 0 : null;
    try {
      for (let i = 0; i < 4; i++) {
        r = await this.link.ask(Object.assign({ type: 'functions_board/set_checks', label, checks: mine, client: this.client() }, rev != null ? { rev } : {}));
        if (!(r && r.conflict)) break;
        rev = r.rev;
        ({ list: mine, ids, back } = mergeChecks(base, j == null ? [] : JSON.parse(j), checksOf(r.checks)));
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
    return { fbMode: r && r.mode ? (r.mode === 'full' ? 'full' : 'organise') : null };
  }
  // one function's saved checks (label) or every function's (null), as another board saved them; true when taken
  async takeRemoteChecks(d, label) {
    const chRes = await this.link.ask(Object.assign({ type: 'functions_board/checks' }, label ? { label } : {}), { optional: 'older integrations keep saved checks inside each layout', fallback: null });
    if (!chRes) return false;
    d.checks = d.checks || {};
    const take = (l, raw) => {
      const cur = d.checks[l], mine = cur && cur.length ? JSON.stringify(cur) : null;
      const synced = this.last.checks.has(l) ? this.last.checks.get(l) : null;
      if (mine !== synced || this.flying.has('c:' + l)) return false;  // a change of this board's own still waiting to be written (or being written) stays
      const list = checksOf(raw);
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
