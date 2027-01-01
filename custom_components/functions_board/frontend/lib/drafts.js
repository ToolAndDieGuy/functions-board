// What is edited of the functions and not deployed yet (0.39.2): a Map of piece → what it was read as (base), what it is to be (draft; gone: it is to be
// deleted) and what writing it takes, kept by the integration (undeployed.py), so that leaving the page loses nothing and every device has the same. A service: it knows
// nothing of the board, of Edit or of what a function is.
//
// It is used as the Map it is: set() and delete() are what a person does, and are told to the integration a moment later, one at a time. What isn't taken (the
// connection is gone) stays due and is tried again. One that another device changed since it was read is not written over: theirs is taken in, and
// that is said (theirs). read() takes in what there is now, and leaves what is still on its way.
import { canon } from './constants.js';

const LATER = 400, AGAIN = 5000;
// what is kept of one, in this order; the rest of a row (stale) is this page's own
const KEEP = ['kind', 'dom', 'id', 'entry', 'name', 'label', 'bp', 'fields', 'base', 'draft', 'rekeys', 'named', 'spec', 'gone'];
export const draftKept = (row) => JSON.parse(JSON.stringify(Object.fromEntries(KEEP.filter((k) => row[k] !== undefined && row[k] !== null && row[k] !== false).map((k) => [k, row[k]]))));

export class Drafts extends Map {
  // o: { ask(msg) → the integration's answer, on(): whether it keeps them, after(name, ms, fn): the board's clock, client(), changed(keys): what another device
  //      did is in, theirs(rows): changes of this page's that gave way to another device's, full(row): there is no room for it }
  constructor(o) { super(); this.o = o; this.n = new Map(); this.was = new Map(); this.due = new Set(); this.going = null; this.told = new Set(); }
  set(key, row) { super.set(key, Object.assign({ key }, row, { key })); if (this.o) this._due(key); return this; }
  delete(key) { const had = super.delete(key); if (had) this._due(key); return had; }
  clear() { [...this.keys()].forEach((k) => this.delete(k)); }
  _due(key) { this.due.add(key); if (this.o.on()) this.o.after('drafts', LATER, () => this.flush()); }
  // all that is due, told; → once it is
  flush() {
    if (!this.o.on() || !this.due.size) return this.going || Promise.resolve();
    if (!this.going) this.going = this._tell().finally(() => { this.going = null; if (this.due.size) this.o.after('drafts', AGAIN, () => this.flush()); });
    return this.going;
  }
  async _tell() {
    const theirs = [];
    try {
      for (let key = [...this.due][0]; key !== undefined; key = [...this.due][0]) {
        const row = this.get(key), draft = row ? draftKept(row) : null, text = draft ? canon(draft) : null;
        if (text === (this.was.get(key) || null)) { this.due.delete(key); continue; }
        this.due.delete(key);
        let r;
        try { r = await this.o.ask({ type: 'functions_board/undeployed_set', entity_id: key, draft, on: this.n.has(key) ? this.n.get(key) : null, client: this.o.client() }); } catch (e) { this.due.add(key); break; }
        if (r && r.done) { this._is(key, text, r.n); this.told.delete(key); continue; }
        // (as another device left it: theirs, unless it is just what this page has)
        if (r && 'now' in r) { this.due.delete(key); if (row) theirs.push(row); this._in(key, r.now); continue; }
        if (row && !this.told.has(key)) { this.told.add(key); this.o.full(row); }
      }
    } finally { if (theirs.length) { this.o.changed(theirs.map((x) => x.key)); this.o.theirs(theirs); } }
  }
  _is(key, text, n) { if (text == null) { this.was.delete(key); this.n.delete(key); } else { this.was.set(key, text); this.n.set(key, n); } }
  _in(key, row) {
    if (!row) { this._is(key, null); super.delete(key); return; }
    this._is(key, canon(draftKept(row)), row.n);
    super.set(key, Object.assign({}, row, { key }));
  }
  // what the integration has, taken in
  async read() {
    const r = await this.o.ask({ type: 'functions_board/undeployed' }), items = (r && r.items) || {}, moved = [];
    [...new Set([...this.keys(), ...this.n.keys(), ...Object.keys(items)])].forEach((key) => {
      if (this.due.has(key)) return;
      const row = items[key], text = row ? canon(draftKept(row)) : null;
      if (row ? row.n === this.n.get(key) : !this.n.has(key)) return;
      if (text !== (this.has(key) ? canon(draftKept(this.get(key))) : null)) moved.push(key);
      this._in(key, row);
    });
    if (moved.length) this.o.changed(moved);
  }
}
