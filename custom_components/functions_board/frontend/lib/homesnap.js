// Snapshots of the whole home (0.22.0, class HomeSnapshots, `this._snaps` on the board): everything the board can
// change, kept before the board changes anything. Since 0.38.0 the integration reads the home itself (reader.py) and
// keeps it (each item once, by its content): this service only asks for one, and knows when one is needed.
//
// When: on opening the board (kept only if something changed since the newest), always before the first write of a
// session (the write gateway's hook: the write waits for it, and doesn't happen if it fails), and by name. The one
// taken on opening is that snapshot too (0.22.1) when nothing was heard to change since it began and it's recent.

import { errText } from './writer.js';

// how long the snapshot taken on opening stands for the first write, when nothing was heard to change since
// (0.22.2: two minutes, from ten: a helper's settings edited elsewhere make no event the board hears)
export const SNAP_REUSE_MS = 2 * 60 * 1000;
// after a snapshot before the first write couldn't be taken, the writes asked this soon after are refused with the
// same reason rather than each gathering the whole home again (0.22.2: a batch of 50 was 50 gathers)
export const SNAP_RETRY_MS = 15 * 1000;
// (0.37.3, N09) the session's snapshot before a change is taken again when it is this old and something has changed
// since (an edit of the board's own counts): a long session doesn't rest on one from its start
export const SNAP_REFRESH_MS = 30 * 60 * 1000;
// (0.37.1, a second review: B5) how often a change asks whether the snapshot it stands on is still kept
export const SNAP_KEPT_MS = 5 * 60 * 1000;

export class HomeSnapshots {
  // link: the board's Link (the integration's own snapshot commands); opt: { ok(), state(), probe(), where(), now() }
  //   ok(): whether this Home Assistant keeps snapshots (the integration is set up and new enough)
  constructor(link, opt = {}) {
    this.link = link;
    this.ok = opt.ok || (() => true);
    // (0.36.2, D31) whether snapshots can be kept: 'yes', 'no' (this Home Assistant keeps none) or 'unknown' (the
    // question failed); probe() asks again. Without these, ok() decides
    this.state = opt.state || (() => (this.ok() ? 'yes' : 'no'));
    this.probe = opt.probe || null;
    // (0.37.0rc3) where a change was made (the function open then), kept with the snapshot taken before it
    this.where = opt.where || (() => '');
    this.now = opt.now || (() => Date.now());
    this._gen = 0;        // changes heard (heard()): one heard after the open snapshot began makes it stale
    this._opened = null;  // the snapshot taken on opening: { p, gen, at }
    this._first = null;   // the snapshot before this session's first write (a promise), once asked
    this._failed = null;  // the last time that failed: { at, error }
    this.last = null;     // the newest snapshot this board took or found the same: { snapshot, stored }
  }

  // ---- what's there now, as a snapshot would keep it, for a put-back to compare with (nothing is kept). The
  // integration refuses (`incomplete`) when anything couldn't be read: an item that just didn't come back would look
  // gone, and putting a snapshot back would write its old config over the one that's there. An answer with no items
  // in it is no answer, for the same reason
  async current() {
    const r = await this.link.ask({ type: 'functions_board/snapshot_current' });
    if (!r || !r.items || typeof r.items !== 'object' || Array.isArray(r.items)) throw Object.assign(new Error('what\'s there now couldn\'t be read from Home Assistant'), { code: 'incomplete' });
    return r.items;
  }

  // ---- taking one: reason 'open' | 'write' | 'named'; o: { name, desc, cause }. The integration reads the whole
  // home and keeps it, and refuses (`incomplete`) when anything couldn't be read: a snapshot missing an automation
  // can't put that automation back, so it must never stand for the write that changes it (or for anything else)
  async take(reason, o = {}) {
    // what it is of: nothing heard to change since it was asked for
    const gen = this._gen;
    const msg = { type: 'functions_board/snapshot_take', reason };
    if (o.name) msg.name = o.name;
    if (o.desc) msg.desc = o.desc;
    if (o.cause) msg.what = String(o.cause).slice(0, 100);
    const r = await this.link.ask(msg);
    this.last = r;
    this.lastAt = { gen, at: this.now(), id: (r && r.snapshot && r.snapshot.id) || null };
    this._keptAt = this.now();
    return r;
  }

  // ---- (0.37.1, N09) a recovery point before a batch that deletes or rewrites many things (Make active, Replace,
  // deleting a function with its items, merging or deleting a label): a snapshot of how things are now, taken unless
  // the newest this board took is of now (nothing heard to change since it was read), however young it is. Answers
  // { at } (when it was taken), or null where this Home Assistant keeps no snapshots; refused (no_snapshot) when it
  // can't be taken, and the batch doesn't start. Before, the session's first snapshot stood for every later batch,
  // so putting it back also undid everything done in between.
  async fresh(cause) {
    let st = this.state();
    if (st === 'unknown' && this.probe) st = await this.probe();
    if (st === 'no') return null;
    if (st !== 'yes') throw Object.assign(new Error('whether a snapshot can be taken couldn\'t be read from Home Assistant, so nothing was changed'), { code: 'no_snapshot' });
    // (0.37.1, a review: R8) ... and only while it is still kept: deleted here or on another board, or let go to make
    // room, it stands for nothing; whether it is can't be read, another is taken
    // (0.37.1, a second review: B5) ... looked at again after the list is read: a change heard meanwhile, or another
    // snapshot taken, and it doesn't stand. Two batches asking at once share one new snapshot
    for (let i = 0; i < 3; i++) {
      const at = this.lastAt;
      if (at && at.gen === this._gen && at.id && await this._kept(at.id) && this.lastAt === at && at.gen === this._gen) return { at: at.at, kept: true };
      if (!this._freshing) break;
      try { await this._freshing; } catch (e) { /* its own caller is told; this one takes its own */ }
    }
    const p = this._freshing || (this._freshing = this.takeNow(cause).finally(() => { if (this._freshing === p) this._freshing = null; }));
    try { await p; } catch (e) { throw Object.assign(new Error('a snapshot could not be taken before changing anything: ' + errText(e)), { code: 'no_snapshot', cause: e }); }
    return { at: this.lastAt.at, kept: false };
  }

  async _kept(id) {
    try { const r = await this.list(); return !!(r && Array.isArray(r.snapshots) && r.snapshots.some((m) => m && m.id === id)); } catch (e) { return false; }
  }

  // ---- something in Home Assistant changed (a registry, a config saved or reloaded, or the board heard nothing for a
  // while): the snapshot taken on opening no longer stands for the first write
  heard() { this._gen++; }
  // (0.36.10, S2) the board heard nothing for a while (it was off the page, the computer slept, the connection came
  // back): the snapshot this session took before its first change is let go, so the next change takes one of how
  // things are now. Before, a page left open for days wrote with only the snapshot from when it was opened, and putting
  // that back also undid every edit made in Home Assistant since. One still being taken is left to finish (it's of now)
  rearm() {
    this._gen++;
    if (this._first && !this._firstSettled) return;
    this._first = null; this._failed = null;
  }
  _setFirst(p) {
    this._first = p; this._firstSettled = false;
    p.then(() => { if (this._first === p) this._firstSettled = true; }, () => {});
    return p;
  }

  // ---- the snapshot on opening the board (0.22.1): none if the first write already took one
  opened() {
    if (this._opened) return this._opened.p;
    if (!this.ok() || this._first) return this._first || null;
    const o = { gen: this._gen, at: this.now() };
    o.p = this.take('open');
    this._opened = o;
    return o.p;
  }
  // the open snapshot, when it stands for the first write: done (waited for, if it's being taken), nothing heard to
  // change since it began, and recent
  async _stands() {
    const o = this._opened;
    if (!o) return null;
    let r;
    try { r = await o.p; } catch (e) { return null; }
    if (o.gen !== this._gen || this.now() - o.at > SNAP_REUSE_MS || !r) return null;
    // (0.37.1, a third review: 20) and still kept: deleted on another board, or let go to make room, it stands for
    // nothing, so the first write takes one of now (a list that can't be read is no proof either way: one of now too)
    const sid = r.snapshot ? r.snapshot.id : r.id;
    if (!sid || !(await this._kept(sid)) || o !== this._opened) return null;
    return r;
  }

  // ---- the write gateway's hook: the first write of this session waits for a snapshot, and every write asked
  // while it's taken waits for the same one; if it can't be taken, the write doesn't happen (asked again next time)
  async beforeWrite(what) {
    // (0.36.2, D31) snapshots this Home Assistant can't keep: none, and the write goes on (as the docs say); not known
    // whether it can (the question failed): asked again, and still not known, the write doesn't happen
    let st = this.state();
    if (st === 'unknown' && this.probe) st = await this.probe();
    if (st === 'no') return null;
    if (st !== 'yes') throw Object.assign(new Error('whether a snapshot can be taken couldn\'t be read from Home Assistant, so nothing was changed'), { code: 'no_snapshot' });
    if (!this._first && this._failed && this.now() - this._failed.at < SNAP_RETRY_MS) throw this._failed.error;
    // (0.37.3, N09) over half an hour old, with something changed since it was taken: this change takes one of now
    if (this._first && this._firstSettled && this.lastAt && this.now() - this.lastAt.at > SNAP_REFRESH_MS && this.lastAt.gen !== this._gen) { this._first = null; this._opened = null; }
    // (0.37.1, a second review: B5) the one it stood on is gone: deleted here, or (looked at once in a while)
    // deleted on another board or let go to make room. This change takes one of now
    if (this._first && this._firstSettled && !this.lastAt) { this._first = null; this._opened = null; }
    // (0.37.1b5) one look for every write asked while it's made: the time of the last look is set once the answer
    // came, so a write asked meanwhile waits for it rather than going on as if it were looked at already
    if (this._keptLook) await this._keptLook;
    else if (this._first && this._firstSettled && this.lastAt && this.lastAt.id && this.now() - (this._keptAt || 0) > SNAP_KEPT_MS) {
      const id = this.lastAt.id;
      this._keptLook = this._kept(id).then((kept) => {
        this._keptAt = this.now();
        if (!kept && this.lastAt && this.lastAt.id === id) { this._first = null; this._opened = null; this.lastAt = null; }
      }).finally(() => { this._keptLook = null; });
      await this._keptLook;
    }
    if (!this._first) {
      this._setFirst(this._stands().then((r) => r || this.take('write', { cause: what && what.kind, desc: String(this.where() || '').slice(0, 120) })).catch((e) => {
        this._first = null; this._opened = null;
        const err = Object.assign(new Error('a snapshot could not be taken before changing anything: ' + errText(e)), { code: 'no_snapshot', cause: e });
        this._failed = { at: this.now(), error: err };
        throw err;
      }));
    }
    return this._first;
  }

  // ---- a snapshot of how things are now, taken on purpose (before putting one back): it stands for this session's
  // first write too, so the writes after it don't wait for another (0.22.2)
  takeNow(cause) {
    const p = this.take('write', { cause });
    if (this.ok() && !this._first) {
      this._setFirst(p);
      p.then(() => { this._failed = null; }, () => { if (this._first === p) this._first = null; });
    }
    return p;
  }

  // ---- what's kept (read, delete, retention policy)
  list() { return this.link.ask({ type: 'functions_board/snapshots' }); }
  get(id) { return this.link.ask({ type: 'functions_board/snapshot_get', snapshot_id: id }); }
  delete(id) {
    // (0.37.1, a review: R8) the newest this board took, deleted, no longer stands for a batch
    // (a second review: B5) nor for the next change (beforeWrite takes one of now, with lastAt gone)
    if (this.lastAt && this.lastAt.id === id) { this.lastAt = null; this._opened = null; }
    return this.link.ask({ type: 'functions_board/snapshot_delete', snapshot_id: id });
  }
  settings(policy) {
    const msg = { type: 'functions_board/snapshot_settings' };
    if (policy && policy.keep_open != null) msg.keep_open = policy.keep_open;
    if (policy && policy.keep_write != null) msg.keep_write = policy.keep_write;
    return this.link.ask(msg);
  }
}
