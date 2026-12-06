/* ---------- the clock (0.10.0): every wait the board sets, by name, stopped together ----------
   A board taken off the page (another sidebar entry, a dashboard view left) stops its clock: nothing it set
   runs after that, and nothing new starts until it is back on the page (start). A name stands for one wait:
   after() replaces the wait of that name (the last call wins: typing, saving), once() keeps it (the first call
   wins: at most one redraw a second), every() repeats, frame() waits for the next frame. A name of null makes
   a wait of its own; its name is returned, for cancel(). deadline() is how long a call may take: when the
   clock stops, it runs at once (the call is given up), so nothing waits on it for ever. sleep() is a pause
   inside a task in the background: it answers true when the time is up, and false at once when the clock
   stops, so the task gives up. pause() is a pause inside a write to Home Assistant, which finishes even when
   the board has left the page (it is not stopped). env: the timer functions, for tests. */
export class Clock {
  constructor(env) {
    const g = env || globalThis;
    this._env = {
      setTimeout: g.setTimeout.bind(g), clearTimeout: g.clearTimeout.bind(g), setInterval: g.setInterval.bind(g), clearInterval: g.clearInterval.bind(g),
      raf: g.requestAnimationFrame ? g.requestAnimationFrame.bind(g) : (f) => g.setTimeout(f, 16), caf: g.cancelAnimationFrame ? g.cancelAnimationFrame.bind(g) : g.clearTimeout.bind(g),
    };
    this._w = new Map();        // name → { kind, id }
    this._sleeps = new Set();   // the resolve of every sleep() not yet over
    this._n = 0;
    this.running = true;
  }
  _name(name) { return name == null ? '#' + ++this._n : name; }
  _set(name, kind, id) { this._w.set(name, { kind, id }); return name; }
  after(name, ms, fn) {
    name = this._name(name);
    this.cancel(name);
    if (!this.running) return name;
    return this._set(name, 't', this._env.setTimeout(() => { this._w.delete(name); fn(); }, ms));
  }
  once(name, ms, fn) {
    name = this._name(name);
    if (this._w.has(name) || !this.running) return name;
    return this._set(name, 't', this._env.setTimeout(() => { this._w.delete(name); fn(); }, ms));
  }
  every(name, ms, fn) {
    name = this._name(name);
    this.cancel(name);
    if (!this.running) return name;
    return this._set(name, 'i', this._env.setInterval(fn, ms));
  }
  frame(name, fn) {
    name = this._name(name);
    if (this._w.has(name) || !this.running) return name;
    return this._set(name, 'f', this._env.raf((t) => { this._w.delete(name); fn(t); }));
  }
  deadline(ms, fn) {
    const name = this._name(null);
    if (!this.running) { fn(); return name; }
    this._w.set(name, { kind: 'd', fn, id: this._env.setTimeout(() => { this._w.delete(name); fn(); }, ms) });
    return name;
  }
  pause(ms) { return new Promise((r) => this._env.setTimeout(r, ms)); }
  // a time limit on a call that goes on even when the board leaves the page (its answer still comes, and a write
  // half done finishes); the returned function cancels it. Not stopped, and not counted in size.
  limit(ms, fn) { const id = this._env.setTimeout(fn, ms); return () => this._env.clearTimeout(id); }
  has(name) { return this._w.has(name); }
  cancel(name) {
    const w = this._w.get(name);
    if (!w) return;
    this._w.delete(name);
    if (w.kind === 'i') this._env.clearInterval(w.id); else if (w.kind === 'f') this._env.caf(w.id); else this._env.clearTimeout(w.id);
  }
  sleep(ms) {
    if (!this.running) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (v) => { if (this._sleeps.delete(done)) { this._env.clearTimeout(id); resolve(v); } };
      const id = this._env.setTimeout(() => done(true), ms);
      this._sleeps.add(done);
    });
  }
  // every wait cancelled, every sleep over (false); nothing new until start()
  stop() {
    this.running = false;
    const due = [...this._w.values()].filter((w) => w.kind === 'd').map((w) => w.fn);
    for (const name of [...this._w.keys()]) this.cancel(name);
    for (const done of [...this._sleeps]) done(false);
    due.forEach((fn) => fn());
  }
  start() { this.running = true; }
  get size() { return this._w.size + this._sleeps.size; }
}
