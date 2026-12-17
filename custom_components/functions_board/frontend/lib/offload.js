// Work done off the page's thread (0.37.0, the rebuild's fifth phase): a big function's layout and its arrows'
// routes, so the page keeps answering while they're worked out. Standalone: it knows nothing of the board's class,
// and nothing of what the work is.
//
//   new Offload({ make, local, onError })
//     make():            a worker ({ postMessage(msg), terminate(), onmessage, onerror }), made when first needed
//     local(kind, job):  the same work done here (when there is no worker, or it broke)
//     onError(e, what):  told once when the worker can't be used (the work goes on here)
//   run(kind, job, { slot }) → a promise of the result
//     One job is in the worker at a time; the rest wait their turn. A job waiting in a slot gives way to a newer one
//     for the same slot (its promise answers undefined: nobody wants it any more), so a box being dragged asks for
//     its arrows as often as it likes and only the newest is worked out.
//   stop(): the worker is let go, and what was asked answers undefined. The next run() makes a new one.
//
// A job that throws rejects its own promise (it would throw here too). A worker that fails to start, or dies, is not
// tried again: everything asked since, and from then on, is done here.
// (0.37.3, N34) limit (ms) with after(ms, fn) → cancel: a job the worker hasn't answered in that long rejects (it took
// too long), the worker is let go, and the next job starts in a new one. Without them a worker that never answers held
// every job after it.
// the longest a job may be in the worker: a layout of 250 boxes and 750 arrows takes about 15 s
export const OFF_LIMIT = 90000;
export class Offload {
  constructor({ make, local, onError = () => {}, limit = 0, after = null } = {}) {
    this._make = make || null; this._local = local; this._onError = onError; this._limit = limit; this._after = after;
    this._w = null; this._n = 0; this._now = null; this._queue = [];
    this.broken = !make;
  }
  // nothing in the worker and nothing waiting
  get idle() { return !this._now && !this._queue.length; }
  run(kind, job, { slot = null } = {}) {
    return new Promise((resolve, reject) => {
      const it = { id: ++this._n, kind, job, slot, resolve, reject };
      if (this.broken) { this._here(it); return; }
      if (slot != null) {
        const old = this._queue.findIndex((q) => q.slot === slot);
        if (old >= 0) this._queue.splice(old, 1)[0].resolve(undefined);
      }
      this._queue.push(it);
      this._next();
    });
  }
  stop() {
    this._unlimit();
    const all = (this._now ? [this._now] : []).concat(this._queue);
    this._now = null; this._queue = [];
    if (this._w) { try { this._w.terminate(); } catch (e) { /* already gone */ } this._w = null; }
    all.forEach((it) => it.resolve(undefined));
  }
  _here(it) {
    try { it.resolve(this._local(it.kind, it.job)); } catch (e) { it.reject(e); }
  }
  _next() {
    if (this._now || !this._queue.length) return;
    if (!this._w) {
      try {
        const w = this._make();
        w.onmessage = (ev) => this._answer(w, ev && ev.data);
        w.onerror = (ev) => this._broke(w, ev);
        this._w = w;
      } catch (e) { this._broke(null, e); return; }
    }
    const it = this._queue.shift();
    this._now = it;
    if (this._limit > 0 && this._after) it.cancel = this._after(this._limit, () => this._late(it));
    try { this._w.postMessage({ id: it.id, kind: it.kind, job: it.job }); } catch (e) { this._broke(this._w, e); }
  }
  _unlimit() { const it = this._now; if (it && it.cancel) { it.cancel(); it.cancel = null; } }
  // the job in hand took longer than the limit: it fails, its worker goes, and the next is given a new one
  _late(it) {
    if (this._now !== it) return;
    it.cancel = null;
    this._now = null;
    if (this._w) { try { this._w.terminate(); } catch (e) { /* already gone */ } this._w = null; }
    it.reject(new Error(`the layout worker didn't answer within ${Math.round(this._limit / 1000)} s`));
    this._next();
  }
  _answer(w, d) {
    const it = this._now;
    // (an answer from a worker let go, or to a job no longer the one in hand, is nobody's)
    if (w !== this._w || !it || !d || d.id !== it.id) return;
    this._unlimit();
    this._now = null;
    if (d.ok) it.resolve(d.res); else it.reject(new Error(d.error || 'the work failed'));
    this._next();
  }
  _broke(w, e) {
    if (w && w !== this._w) return;
    this._unlimit();
    const all = (this._now ? [this._now] : []).concat(this._queue);
    this._now = null; this._queue = [];
    if (this._w) { try { this._w.terminate(); } catch (x) { /* already gone */ } this._w = null; }
    if (!this.broken) { this.broken = true; this._onError(e, 'worker'); }
    all.forEach((it) => this._here(it));
  }
}
