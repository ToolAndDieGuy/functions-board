/* ---------- the store (0.10.0): what the board knows of Home Assistant, each fact with the time it was asked ----------
   A fact is kept under a key ('reg' for the registries, 'cfg:<entity id>' for a config, 'data' for the shared board
   data's time). Its time is when the question was asked, not when the answer came.
   - An older answer never replaces a newer one (put() with an earlier time is refused).
   - changed(prefix) records that Home Assistant said something under that prefix changed ('cfg:' for every config):
     a fact asked before that is stale, though still held.
   - load(key) asks again, sharing a question already in flight that was asked late enough; asOfNow(key) answers
     what's held if it's fresh, and otherwise waits for an answer asked after the last change.
   - newer(a, b): whether a's fact was asked after b's. The board deletes nothing on the strength of a fact older
     than what it would delete (a function and its layout go only on registries asked after the board data).
   (0.39.0b9) And what the board works out from such facts (Home health's look at the whole home): an answer is kept with what it
   is of, when its reading began and when it was read.
   - begin(key, of) as the reading begins; end(job, value) once it is read. One that comes in parts is ended with each: it is as
     old as its first part. One whose reading began before the one held never replaces it.
   - Anything it is of changed after its reading began, and movedOn() says when, wherever that was changed: here, on another
     board, by an Undo. Showing an answer never touches its times.
   load(key) → a promise of the fact; now(): the time (for tests). */
export class Store {
  constructor(load, opt = {}) {
    this._load = load;
    this._now = opt.now || (() => Date.now());
    this._held = new Map();     // key → { value, asked }
    this._changes = new Map();  // prefix → when Home Assistant last said it changed
    this._flight = new Map();   // key → { asked, p } the question in flight
    this._answers = new Map();  // key → { value, of, since, read } what was worked out
    this._last = 0;
  }
  // the time, never the same twice: of a change and a question in the same millisecond, the later call is later
  _tick() { let t = this._now(); if (t <= this._last) t = this._last + 0.001; this._last = t; return t; }
  // the time to give a question about to be asked elsewhere (put() it with the answer)
  stamp() { return this._tick(); }
  has(key) { return this._held.has(key); }
  get(key) { const h = this._held.get(key); return h ? h.value : undefined; }
  at(key) { const h = this._held.get(key); return h ? h.asked : 0; }
  put(key, value, asked) {
    const t = asked == null ? this._tick() : asked, h = this._held.get(key);
    if (h && h.asked > t) return false;
    this._held.set(key, { value, asked: t });
    return true;
  }
  changed(prefix, t) { const at = t == null ? this._tick() : t; this._changes.set(prefix, Math.max(this._changes.get(prefix) || 0, at)); }
  changedAt(key) { let t = 0; for (const [p, at] of this._changes) if (key.startsWith(p) && at > t) t = at; return t; }
  stale(key, maxAge) {
    const h = this._held.get(key);
    return !h || h.asked < this.changedAt(key) || (maxAge != null && this._now() - h.asked > maxAge);
  }
  newer(a, b) { return this.at(a) >= this.at(b); }
  // asks now (or shares a question in flight asked at or after `since`); answers the newest fact held after it
  load(key, since) {
    const f = this._flight.get(key);
    if (f && f.asked >= (since == null ? this._tick() : since)) return f.p;
    const asked = this._tick();
    let q;
    try { q = Promise.resolve(this._load(key)); } catch (e) { q = Promise.reject(e); }
    // (a question asked after this one, still in flight, has the newer answer: wait for it)
    const p = q.then(async (v) => {
      this.put(key, v, asked);
      const f = this._flight.get(key);
      if (f && f.asked > asked) { try { await f.p; } catch (e) { /* this answer is the newest there is, then */ } }
      return this.get(key);
    });
    const mine = { asked, p };
    this._flight.set(key, mine);
    const done = () => { if (this._flight.get(key) === mine) this._flight.delete(key); };
    p.then(done, done);
    return p;
  }
  // (0.36.5, D14) a fact as of now: one made stale while it was being read is read again (a few times at most, while
  // things keep changing; then it's an error, never the stale answer)
  async asOfNow(key, maxAge) {
    for (let i = 0; i < 4; i++) {
      if (!this.stale(key, maxAge)) return this.get(key);
      await this.load(key, Math.max(this.changedAt(key), maxAge != null ? this._now() - maxAge : 0));
      if (!this.stale(key, maxAge)) return this.get(key);
    }
    throw Object.assign(new Error('Home Assistant kept changing while it was read'), { code: 'still_changing' });
  }
  // ---- (0.39.0b9) answers. of: the keys or prefixes ('cfg:', 'reg') of what it is made from
  begin(key, of) { return { key, of, since: this._tick() }; }
  end(job, value) {
    const h = this._answers.get(job.key), a = { value, of: job.of, since: job.since, read: h && h.since === job.since ? h.read : this._now() };
    if (h && h.since > job.since) return h;
    this._answers.set(job.key, a);
    return a;
  }
  answer(key) { return this._answers.get(key) || null; }
  // when something it is of last changed, if that was after its reading began; else 0
  movedOn(key) {
    const a = this._answers.get(key);
    let t = 0;
    if (a) for (const [p, at] of this._changes) if (at > a.since && at > t && a.of.some((o) => o.startsWith(p) || p.startsWith(o))) t = at;
    return t;
  }
  forget(prefix) { for (const k of [...this._held.keys()]) if (k.startsWith(prefix)) this._held.delete(k); }
}
