// The side drawer (0.24.0): what's open in it, and Home Assistant's editor watched while it's open there. Standalone
// like the other services: it knows nothing of the board's class, and has its own Node test (tests/drawer.test.js).
//
// class Drawer: one thing open at a time (the runs, the debugger, problems, the sandbox, a Tune panel, Home
// Assistant's own page in a frame…). Every way of opening or closing goes through it, and a mode's leave hook runs
// whenever it gives way: to another mode, to itself opened again, or to closing. Before 0.24.0 each opener called
// _leaveDrawerMode() by hand, and the frame's own leaving (the editor watch finished, its configs made stale) ran only
// when another frame opened or the drawer closed, so opening Problems over Home Assistant's editor left the watch on.
//
// class EditorWatch: Undo for edits made in Home Assistant's own editor (1c, 0.23.0; moved here in 0.24.0). When the
// board opens the editor for an automation, script or scene, it keeps the stored config; when it hears the item saved
// and the config differs, it records one undo step, from the config kept on opening to the latest save (several saves
// in one editor session make one step). The board's own saves (Undo and Redo included) are told apart by what they
// wrote, not by a time window: the gateway reports each save (Writer.onWrite), and a config read back that's one the
// board wrote is the board's; the editor's next step starts from it.
import { canon } from './constants.js';

export class Drawer {
  // show(on): the drawer element shown or hidden. onError(e, mode): a leave hook that threw (the switch goes on).
  constructor({ show = () => {}, onError = () => {} } = {}) {
    this.state = null;
    this._show = show;
    this._err = onError;
    this._modes = new Map();
  }
  // a mode's hooks: leave(state, next) runs when it gives way; next is { mode, ...data } or null when closing
  mode(name, hooks) { this._modes.set(name, hooks || {}); return this; }
  get isOpen() { return !!this.state; }
  is(mode) { return !!this.state && this.state.mode === mode; }
  // still the drawer an async renderer opened (closed or opened again meanwhile, it draws nothing)
  current(st) { return !!st && st === this.state; }
  _leave(was, next) {
    const h = this._modes.get(was.mode);
    if (!h || !h.leave) return;
    try { h.leave(was, next); } catch (e) { this._err(e, was.mode); }
  }
  // open a mode: the one open gives way first. data is kept on the state ({ mode, ...data }); returns the state
  open(mode, data = {}) {
    const was = this.state, next = Object.assign({}, data, { mode });
    if (was) this._leave(was, next);
    this.state = next;
    this._show(true);
    return next;
  }
  close() {
    const was = this.state;
    if (!was) return null;
    this.state = null;
    this._leave(was, null);
    this._show(false);
    return was;
  }
}

// How many configs the board wrote are remembered per item while it isn't watched; one watched remembers its own.
const BOARD_KEEP = 4;

export class EditorWatch {
  // read(dom, id): the item's stored config, or null (set up in YAML, or gone).
  // save(dom, id, cfg): through the write gateway.
  // record(r): the undo step, r = { key, name, label, undo, redo, check }; returns { live(), top(), drop(), amend() }:
  //   live: still on the undo stack; top: the last step on it; drop: taken off (it changed nothing in the end);
  //   amend: its after changed (a later save in the same editor session).
  // allowed(): a step may be recorded now (the integration set up, no version tab). snapshot(dom): a snapshot started in the
  // background on opening; never waited for.
  constructor({ read, save, record, allowed = () => true, snapshot = () => {} }) {
    this.read = read; this.save = save; this.record = record; this.allowed = allowed; this.snapshot = snapshot;
    this.watches = new Map();
    this._board = new Map();  // key -> [{ c, ci, live }]: configs the board wrote (c, and with the automation's id: ci)
  }
  static key(dom, id) { return dom + ':' + id; }
  get(key) { return this.watches.get(key) || null; }

  // the editor opened for an item; external: in a new tab or the phone app (never finished by the drawer)
  watch(dom, id, { name, label, external = false } = {}) {
    if (!id || id === 'new' || !/^(automation|script|scene)$/.test(dom)) return null;
    const key = EditorWatch.key(dom, id);
    const w = { key, dom, id, name: name || id, label, external: !!external, closing: false, before: null, last: null, st: null, step: null, chain: Promise.resolve() };
    this.watches.set(key, w);
    w.ready = (async () => {
      // (0.36.5, D20) what's stored when the editor opened couldn't be read: nothing to put back, so nothing is watched
      let cfg;
      try { cfg = await this.read(dom, id); } catch (e) { if (this.watches.get(key) === w) this.watches.delete(key); return; }
      if (this.watches.get(key) !== w) return;
      if (!cfg) { this.watches.delete(key); return; }  // nothing stored to put back (YAML): nothing recorded
      w.before = cfg; w.last = cfg;
      this.snapshot(dom);
    })();
    return w;
  }
  // the drawer closed or showed something else: one last look, then forget it (one open elsewhere stays)
  finish(key) {
    const w = key && this.watches.get(key);
    if (!w || w.external) return null;
    w.closing = true;
    return this._queue(w, true);
  }
  // Home Assistant reloaded automations, scripts or scenes (dom, or every kind when it's not said)
  heard(dom) {
    const all = [];
    this.watches.forEach((w) => { if (!dom || w.dom === dom) all.push(this._queue(w)); });
    return Promise.all(all);
  }
  // (0.36.5, D20) a look that fails (a read that couldn't be made) is that look's failure only: the queue goes on, and
  // the next look compares with the last config it did read, so no step is made up from a guess
  _queue(w, dropAfter = false) {
    const run = w.chain.then(() => this._check(w));
    w.chain = run.then(() => {}, () => {}).then(() => {
      if (dropAfter && w.closing && !w.external && this.watches.get(w.key) === w) this.watches.delete(w.key);
    });
    return w.chain.then(() => run);
  }
  // the gateway's report of a write (Writer.onWrite): phase start, ok or error; what = { kind, dom, id, cfg }
  saved(phase, what) {
    if (!what || !what.dom || what.id == null) return;
    const key = EditorWatch.key(what.dom, what.id);
    if (what.kind === what.dom + '.delete') { if (phase === 'ok') { this.watches.delete(key); this._board.delete(key); } return; }
    if (what.kind !== what.dom + '.save') return;
    const list = this._board.get(key) || [];
    const c = canon(what.cfg), ci = what.dom === 'automation' && what.cfg && typeof what.cfg === 'object' ? canon(Object.assign({ id: String(what.id) }, what.cfg)) : null;
    if (phase === 'start') {
      list.push({ c, ci, live: true });
      while (list.length > BOARD_KEEP) list.shift();
      this._board.set(key, list);
      return;
    }
    const e = list.find((x) => x.live && x.c === c);
    if (!e) return;
    e.live = false;
    if (phase !== 'ok') { list.splice(list.indexOf(e), 1); return; }
    // the board's own save of a watched item (its Undo and Redo too): what's stored now is the board's, and the editor's
    // next step starts from it
    const w = this.watches.get(key);
    if (w && w.before) { w.last = what.cfg; this._rebase(w, what.cfg); }
  }
  _rebase(w, cfg) { w.before = cfg; w.st = null; w.step = null; }
  // a config read back that the board wrote: the entry, and everything older for the item is let go
  _boardWrote(key, got) {
    const list = this._board.get(key);
    if (!list || !list.length) return null;
    const c = canon(got), i = list.findIndex((x) => x.c === c || (x.ci && x.ci === c));
    if (i < 0) {
      // something else is stored: the board's finished saves are behind it now
      this._board.set(key, list.filter((x) => x.live));
      return null;
    }
    const e = list[i];
    this._board.set(key, list.slice(i + 1));
    return e;
  }
  async _check(w) {
    if (w.ready) await w.ready;
    if (!w.before) return;
    const got = await this.read(w.dom, w.id);
    if (!got) return;
    const mine = this._boardWrote(w.key, got);
    if (mine) { w.last = got; this._rebase(w, got); return; }
    if (canon(got) === canon(w.last)) return;
    if (!this.allowed()) { w.last = got; return; }
    // a later save in the same editor session: the step grows (or goes, when it's back where it started)
    if (w.step && w.step.live()) {
      if (canon(got) === canon(w.st.before) && w.step.top()) {
        w.step.drop();
        w.step = null; w.st = null; w.last = got;
        return;
      }
      w.st.after = got; w.last = got;
      w.step.amend();
      return;
    }
    const st = { before: w.last, after: got };
    const put = (cfg) => this.save(w.dom, w.id, cfg);
    w.st = st; w.last = got;
    w.step = this.record({
      key: w.key, name: w.name, label: w.label,
      undo: () => put(st.before),
      redo: () => put(st.after),
      // safe only while the item is as the step left it (waiting for checks in hand first)
      check: async (dir) => { await w.chain; const now = await this.read(w.dom, w.id); return canon(now) === canon(dir === 'undo' ? st.after : st.before); },
    });
  }
}
