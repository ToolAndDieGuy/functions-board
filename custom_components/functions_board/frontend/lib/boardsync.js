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
    this.perLayout = false;  // the integration takes one layout per write, with revisions (v0.4)
    this.sepChecks = false;  // saved checks in their own store (0.14.0)
    this.revs = {};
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
    let shared = (r && r.data) || {}, migrated = false;
    const chRes = await this.link.ask({ type: 'functions_board/checks' }, { optional: 'older integrations keep saved checks inside each layout', fallback: null });
    this.sepChecks = !!(chRes && chRes.checks && typeof chRes.checks === 'object');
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
      if (uj !== this.last.ui) { this.last.ui = uj; ownView = 1; jobs.push(this.link.ask({ type: 'frontend/set_user_data', key: this.key + '_ui', value: JSON.parse(uj) })); }
      if (this.perLayout) {
        // only what changed: the functions list, and each layout on its own with its revision
        const fj = JSON.stringify(d.functions);
        if (fj !== this.last.fns) { this.last.fns = fj; jobs.push(this.link.ask({ type: 'functions_board/set_functions', functions: d.functions, client: this.client() })); }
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
        if (sj !== this.last.shared) { this.last.shared = sj; jobs.push(this.link.ask({ type: 'functions_board/set', data: JSON.parse(sj), client: this.client() })); }
      }
      if (this.sepChecks) {
        const cur = d.checks || {};
        new Set([...Object.keys(cur), ...this.last.checks.keys()]).forEach((label) => {
          const list = cur[label], j = list && list.length ? JSON.stringify(list) : null;
          const was = this.last.checks.has(label) ? this.last.checks.get(label) : null;
          if (j !== was) jobs.push(this._writeChecks(label, j, was));
        });
      }
      if (jobs.length > ownView) this.wrote();
    } else {
      const all = JSON.stringify(d);
      if (all !== this.last.user) { this.last.user = all; jobs.push(this.link.ask({ type: 'frontend/set_user_data', key: this.key, value: d })); }
    }
    try { await Promise.all(jobs); } catch (e) { this.forget(); throw e; }  // everything written again next time
    return conflicts;
  }
  async _writeChecks(label, j, was) {
    if (j == null) this.last.checks.delete(label); else this.last.checks.set(label, j);
    this.flying.add('c:' + label);
    try {
      await this.link.ask({ type: 'functions_board/set_checks', label, checks: j == null ? [] : JSON.parse(j), client: this.client() });
    } catch (e) {
      if (was == null) this.last.checks.delete(label); else this.last.checks.set(label, was);
      throw e;
    } finally { this.flying.delete('c:' + label); }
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
    const fns = Array.isArray(s2.functions) ? s2.functions.filter((f) => typeof f === 'string') : [];
    if (JSON.stringify(d.functions) === this.last.fns || !this.perLayout) { d.functions = fns; this.last.fns = JSON.stringify(fns); }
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
      return true;
    };
    if (label) return Array.isArray(chRes.checks) ? take(label, chRes.checks) : false;
    if (!chRes.checks || typeof chRes.checks !== 'object') return false;
    new Set([...Object.keys(chRes.checks), ...Object.keys(d.checks)]).forEach((l) => take(l, chRes.checks[l]));
    return true;
  }
}
