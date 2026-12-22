// Snapshots' Put back as the fake Home Assistant answers for it (0.38.0, step 2).
//
// The integration plans and carries out a put-back itself (putback.py on engine.py), and the board asks it to
// (functions_board/snapshot_plan, snapshot_apply, snapshot_check). The rules are held on Home Assistant's own code
// (tests/backend/test_putback.py, test_engine.py); this is what the fake needs so the board's Snapshots page can be
// shown and clicked through: the same commands, answers of the same shape (tests/e2e/contract.test.js), and changes
// made in the fake's own home through its own ways, so the board hears them as it would hear the real thing.
//
// It runs the board's put-back engine as it was before 0.38.0 (tests/board/fake-restore.js), with the board's old
// glue around it: each write over what the plan read, each config and helper read back, the board's own data written
// in the fake's store and boards told.
const { Writer, canon, isNotFound, platformOf, sameIdentity } = require('../lib/board-lib');
const { restorePlan, restoreApply, restoreResult, restoreRecheck } = require('./fake-restore');

const HAError = (code, message) => Object.assign(new Error(message || code), { code });
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const CONFIGS = ['automation', 'script', 'scene'];
const REG_KINDS = new Set(['entity', 'device', 'area']);
const FIELDS = ['key', 'kind', 'change', 'how', 'name', 'tick', 'needs', 'labelNeeds', 'labelIds', 'why', 'ids', 'idTaken', 'entity'];
const hash = (text) => { let h1 = 0x811c9dc5, h2 = 0x01000193; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16) + text.length.toString(16); };
const sigOf = (s) => hash(canon([s.key, s.how, s.change, s.target == null ? null : s.target, s.now == null ? null : s.now]));

class PutBack {
  constructor(fake) { this.f = fake; }
  // a writer of the board's kind, on the fake itself: each call goes where a board's does (fake._handle), so a test's
  // faults and gates reach the integration's own writes as they reached the board's before 0.38.0
  get w() {
    const f = this.f, call = (kind, m) => f._handle(null, { kind, m });
    return (this._w = this._w || new Writer({ ask: (m) => call('ws', m), api: (method, path, body) => call('api', { method, path, body }), service: (domain, service, data, target) => call('svc', { domain, service, data, target }) }, { can: () => true }));
  }
  async target(sid) {
    const s = (this.f.snaps || []).find((x) => x.meta.id === sid);
    if (!s) throw HAError('not_found', 'No such snapshot');
    return clone(s.items);
  }
  async plan(sid) {
    const target = await this.target(sid), now = this.f._snapHome();
    return restorePlan(target, now, { ents: [...this.f.entities.values()] });
  }
  public(steps) {
    return steps.map((s) => {
      const p = {};
      FIELDS.forEach((k) => { if (k in s && s[k] !== undefined) p[k] = s[k]; });
      p.sig = sigOf(s);
      if (REG_KINDS.has(s.kind)) { p.target = s.target == null ? null : s.target; p.now = s.now == null ? null : s.now; }
      return p;
    });
  }
  async apply(sid, ticks) {
    const f = this.f;
    if (f.store.mode !== 'full') throw HAError('not_allowed', 'Full manager is needed for this');
    const steps = await this.plan(sid), byKey = new Map(steps.map((s) => [s.key, s])), stale = [];
    Object.entries(ticks || {}).forEach(([k, sig]) => { const s = byKey.get(k); if (!s || s.how === 'manual' || sigOf(s) !== sig) stale.push(s ? s.name : k); });
    if (stale.length) return { stale, steps: this.public(steps) };
    steps.forEach((s) => { s.tick = !!(ticks && ticks[s.key]) && s.how !== 'manual'; });
    if (!steps.some((s) => s.tick)) return { rows: [], notes: [] };
    // a snapshot of how things are now first, so a put-back can be put back too
    await f.ws({ type: 'functions_board/snapshot_take', reason: 'write', what: 'snapshot.restore' });
    const res = await restoreApply(steps, this.w, {
      still: (st) => this.still(st),
      readConfig: (dom, cid) => this.get(`config/${dom}/config/${encodeURIComponent(cid)}`),
      setBoard: (d) => this.setBoard(d.functions, d.layouts),
      relabelBoard: (map, which) => this.relabelBoard(map, which),
      setChecks: (byLabel) => this.setChecks(byLabel),
    });
    await this.readBack(steps, res);
    await f.notifyStore({ what: 'putback', snapshot: sid });
    // (rows as engine.result has them: every field, in its order)
    const codes = new Map((res.failed || []).map((x) => [x.key, x.code == null ? null : x.code]));
    const rows = restoreResult(steps, res).map((r) => ({ key: r.key, name: r.name, kind: r.kind, state: r.state, why: r.why, code: codes.has(r.key) ? codes.get(r.key) : null, note: r.note, needs: r.needs, id: r.id == null ? null : r.id, now: r.now == null ? null : r.now }));
    return { rows, notes: res.notes || [] };
  }
  get(path) { return this.f._handle(null, { kind: 'api', m: { method: 'GET', path } }); }
  async recheck(sid, rows) { return restoreRecheck(rows, await this.plan(sid)); }

  // is what this step writes over still what the plan read? And one found gone, gone still?
  async still(st) {
    const f = this.f, n = st.now;
    if (!n) {
      const t = st.target || {};
      if (!CONFIGS.includes(st.kind) || t.id == null) return true;
      try { await this.get(`config/${st.kind}/config/${encodeURIComponent(t.id)}`); return false; } catch (e) { if (!isNotFound(e)) throw e; }
      return !sameIdentity([...f.entities.values()], st.kind, platformOf(st.kind), String(t.id)).length;
    }
    if (st.kind === 'helper') {
      const x = ((await this.f._handle(null, { kind: 'ws', m: { type: n.dom + '/list' } })) || []).find((y) => String(y.id) === String(n.id)), cur = x ? Object.assign({}, x) : null;
      if (cur) delete cur.id;
      return canon(cur) === canon(n.cfg);
    }
    return canon(await this.get(`config/${st.kind}/config/${encodeURIComponent(n.id)}`)) === canon(n.cfg);
  }
  // each config and helper put back, read back: one that isn't as written after a few looks is not done, and said
  async readBack(steps, res) {
    const f = this.f;
    const want = steps.filter((s) => res.done.includes(s.key) && s.target && s.target.cfg != null && ((s.kind === 'helper' && s.how !== 'delete') || (CONFIGS.includes(s.kind) && s.how === 'save')));
    const read = async (s) => {
      if (s.kind === 'helper') {
        const hid = (res.made || {})[s.target.dom + ':' + s.target.id] || s.target.id;
        const x = ((await this.f._handle(null, { kind: 'ws', m: { type: s.target.dom + '/list' } })) || []).find((y) => String(y.id) === String(hid)), cur = x ? Object.assign({}, x) : null;
        if (cur) delete cur.id;
        return cur;
      }
      return this.get(`config/${s.kind}/config/${encodeURIComponent((s.now && s.now.id) || s.target.id)}`);
    };
    let left = want;
    for (let i = 0; i < 3 && left.length; i++) {
      if (i) await new Promise((r) => setTimeout(r, 100));
      const next = [];
      for (const s of left) {
        let ok = false;
        delete s.readBack;
        const to = (res.wrote || {})[s.key] !== undefined ? res.wrote[s.key] : s.target.cfg;
        try { ok = canon(await read(s)) === canon(to); } catch (e) { s.readBack = (e && e.message) || String(e); }
        if (!ok) next.push(s);
      }
      left = next;
    }
    left.forEach((s) => {
      res.done.splice(res.done.indexOf(s.key), 1);
      res.failed.push({ key: s.key, name: s.name, error: s.readBack ? `It couldn't be read back: ${s.readBack}` : 'Home Assistant took it, but it isn\'t as the snapshot has it when read back', unsure: !!s.readBack, code: 'read_back' });
    });
  }

  // ---- the board's own data, written in the fake's store as the integration writes it (BoardData.set_data)
  async setBoard(functions, layouts) {
    const f = this.f, old = f.store.data.layouts || {}, changed = [...new Set(Object.keys(old).concat(Object.keys(layouts || {})))].filter((l) => canon(old[l]) !== canon((layouts || {})[l])).sort();
    f.store.data = Object.assign({}, f.store.data, { functions: [...new Set(functions || [])], layouts: clone(layouts || {}) });
    f.fnRev = (f.fnRev || 0) + 1;
    const revs = Object.assign({}, f.store.revs);
    changed.forEach((l) => { revs[l] = (revs[l] || 0) + 1; });
    f.store.revs = revs;
    await f.notifyStore({ what: 'functions', client: '' });
    for (const l of changed) await f.notifyStore({ what: 'layout', label: l, rev: revs[l], client: '' });
  }
  async setChecks(byLabel) {
    const f = this.f;
    f.checkRevs = f.checkRevs || {};
    for (const l of [...new Set(Object.keys(f.checks || {}).concat(Object.keys(byLabel || {})))].sort()) {
      const want = (byLabel || {})[l] || [];
      if (canon(f.checks[l] || []) === canon(want)) continue;
      if (want.length) f.checks[l] = clone(want); else delete f.checks[l];
      f.checkRevs[l] = (f.checkRevs[l] || 0) + 1;
      await f.notifyStore({ what: 'checks', label: l, client: '' });
    }
  }
  async relabelBoard(map, which) {
    const f = this.f, taken = [];
    if (which === 'data') {
      const L = Object.assign({}, f.store.data.layouts || {});
      Object.entries(map).forEach(([o, n]) => { if (!L[o]) return; if (L[n]) { taken.push(o); return; } L[n] = L[o]; delete L[o]; });
      await this.setBoard((f.store.data.functions || []).map((l) => (taken.includes(l) ? l : map[l] || l)), L);
    } else {
      const C = Object.assign({}, f.checks || {});
      Object.entries(map).forEach(([o, n]) => { if (!(C[o] || []).length) return; if ((C[n] || []).length) { taken.push(o); return; } C[n] = C[o]; C[o] = []; });
      await this.setChecks(C);
    }
    return { collisions: taken };
  }
}

// the commands (null: not one of these)
async function putback(fake, m) {
  const P = (fake._putback = fake._putback || new PutBack(fake));
  switch (m.type) {
    case 'functions_board/snapshot_plan': fake._admin(); return { steps: P.public(await P.plan(m.snapshot_id)) };
    case 'functions_board/snapshot_apply': fake._admin(); if (fake.removed) throw HAError('not_set_up', 'Functions Board isn\'t set up'); return Promise.resolve(P.apply(m.snapshot_id, m.ticks)).then((r) => (fake.engine && fake.engine.putback ? fake.engine.putback(r) || r : r));
    case 'functions_board/snapshot_check': fake._admin(); return { rows: await P.recheck(m.snapshot_id, m.rows || []) };
    default: return undefined;
  }
}

module.exports = { putback, PutBack };
