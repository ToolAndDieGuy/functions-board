/* Does what came of a check here still stand? One place decides, for one function's checks (0.39.0b16).
   Each run of a check in this page is of something: the check as written, and what its run was given. The integration, which knows
   what Home Assistant runs, is told of it, and says of each: taken, or it is of something that is another now, or it can't tell. Its
   answers can come late, out of turn, or never, while the same check is run again, twice at once, or changed.
   (Six faults in five rounds were each an order of these that nobody had pictured, with the marks for it spread over the page's code.
   So all of it is here, knows nothing of checks, time or the board, and tests/confirm.test.js plays every order there is.)
   What always holds:
   - Refused, nothing that came of the check here stands until a run of it, told since, is taken for just what stands here.
   - A refusal ends taken, or 'left' for the person to try, and is said until then.
   - An answer to an older telling changes nothing once a later one was heard.
   - What is said of one check changes nothing of another. */
const none = (of) => ({ of, no: false, tries: 0, how: null, on: null });
export class Confirms {
  // max: how often one is tried again by itself. at: how it all stood (a test's: this is plain data)
  constructor(max, at) { this.max = max; this.at = at || { n: 0, ids: new Map() }; }
  _one(id) { if (!this.at.ids.has(id)) this.at.ids.set(id, { run: null, asked: 0, heard: 0, q: none(null) }); return this.at.ids.get(id); }
  _q(id, of) { const r = this.at.ids.get(id); return r && r.q.of === of ? r.q : null; }

  // a run is over. of: the check as written; on: what it was run with, as this page knows it; key: what it is of altogether, as it is told
  // (null: it couldn't be run, which it says itself: that is told to nobody); x: what came of it. All text but x
  ran(id, run) { this._one(id).run = run; }
  // what came of it last, whatever it is of ({ of, on, key, x }), or null
  last(id) { const r = this.at.ids.get(id); return (r && r.run) || null; }
  // what stands here of the check as it is, with what there is now; null: nothing does
  stands(id, of, on) { const r = this.last(id); return r && r.of === of && r.on === on && !(r.key != null && this.refused(id, of)) ? r : null; }
  refused(id, of) { const q = this._q(id, of); return !!q && q.no; }
  // ... why not, when something came of it here: 'again' (it is tried again, or its answer is on the way), 'left' (tried as often as it
  // is), null (it wasn't refused, or what it is run with is another since it was left)
  waiting(id, of, on) { const r = this.last(id), q = this._q(id, of); return !r || r.of !== of || r.key == null || !q || !q.no ? null : q.how !== 'left' ? 'again' : q.on === on ? 'left' : null; }
  // not to be run by itself just now: its moment is set, its answer is on the way, or it is the person's to try
  rests(id, of, on) { const q = this._q(id, of); return !!q && q.no && (q.how === 'again' || ((q.how === 'asked' || q.how === 'left') && q.on === on)); }

  // these are told now → what heard() is handed with the answer
  told(ids) {
    const n = ++this.at.n;
    return { n, rows: ids.map((id) => { const r = this._one(id); r.asked = n; if (this.refused(id, r.run.of)) Object.assign(r.q, { how: 'asked', on: r.run.on }); return [id, r.run]; }) };
  }
  // the answer to it. said(id): 'took'; 'other' (it is of something that is another now); 'not' (not taken, and it couldn't be compared);
  // null (no answer, or one that could tell nothing: what was never refused may be right, and stays)
  heard({ n, rows }, said) {
    for (const [id, run] of rows) {
      const r = this._one(id), s = said(id);
      if (r.asked === n) r.asked = 0; // (no word of it is on its way any more, whatever came)
      if (n < r.heard || (!s && !this.refused(id, run.of))) continue;
      r.heard = n;
      if (r.q.of !== run.of) r.q = none(run.of);
      const q = r.q;
      // (taken for something else than what stands here: what stands is told with a telling of its own)
      if (s === 'took') { if (!r.run || r.run.key === run.key) Object.assign(q, { no: false, tries: 0, how: null }); continue; }
      if (s === 'other') q.no = true;
      q.on = (r.run || run).on;
      // (a later run of it is told already: its answer says)
      if (r.asked > n) { if (q.no) q.how = 'asked'; } else { q.tries++; q.how = q.tries <= this.max ? 'again' : 'left'; }
    }
  }
  // how often the ones that have a moment coming were tried (0: there are none)
  tries() { return Math.max(0, ...[...this.at.ids.values()].filter((r) => r.q.how === 'again').map((r) => r.q.tries)); }
  // their moment: they are to be run again now
  due() { for (const r of this.at.ids.values()) if (r.q.how === 'again') { r.q.how = 'trying'; if (!r.q.no) r.run = null; } }
  // the person tries it: counted from nothing again
  afresh(id) { const r = this.at.ids.get(id); if (r) Object.assign(r.q, { tries: 0, how: 'trying' }); }
}

/* An answer that says how something stands, on its way beside others that say it too: is it the later one? look: [which start of the
   integration, the number of its look]. One that says none is taken as it comes (an integration from before 0.39.0b16) */
export class Latest {
  constructor() { this.of = new Map(); }
  // true: take it (and what it is of is noted)
  take(key, look) {
    if (!Array.isArray(look)) return true;
    const was = this.of.get(key);
    if (was && was[0] === look[0] && look[1] < was[1]) return false;
    this.of.set(key, look);
    return true;
  }
}
