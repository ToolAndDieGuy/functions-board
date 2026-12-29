/* What Home Assistant made of the answers told to it (a check's result: "it passed, run on this"): which of them stand here only once
   it agrees. (After 0.39.0b15, an outside audit.) A refusal was a mark on the one result it was said of, so the next run of the same,
   a new result without the mark, stood as "Passes" before anybody had taken it, and for good when its answer was lost.
   A refusal is of the thing told of (a check, as it is written), whoever's result it was: from then on nothing here counts for it until
   an answer is taken. Knows nothing of checks or of the board: ids, what each is of (text), and what was said.
   how: 'again' (to be tried again, its moment set), 'trying' (its moment came: run it), 'asked' (told, no word yet), 'left' (tried as
   often as it is: for the person). on: what it was run with, as text; with that another, a 'left' or 'asked' one is run again. */
export class Confirms {
  constructor(max) { this.max = max; this._n = 0; this._of = new Map(); }
  // told now, of these ids → the number of this telling, which its answer is handed in with
  told(ids, on) {
    this._n++;
    ids.forEach((id) => { const r = this._of.get(id); if (r && r.refused) Object.assign(r, { how: 'asked', on }); });
    return this._n;
  }
  // what came back for one of them. said: 'took'; 'other' (it is of something that is another now); 'not' (not taken, and nobody could
  // compare it); null: no answer, or none that could tell. An answer to an older telling than the last one answered changes nothing
  heard(n, id, of, on, said) {
    const was = this._of.get(id), r = was && was.of === of ? was : { of, on, refused: false, tries: 0, how: null, n: was ? was.n : 0 };
    if (n < r.n || (!said && !r.refused)) return;
    Object.assign(r, { n, on });
    if (said === 'took') Object.assign(r, { refused: false, tries: 0, how: null });
    else { r.refused = r.refused || said === 'other'; r.tries++; r.how = r.tries <= this.max ? 'again' : 'left'; }
    this._of.set(id, r);
  }
  // does what is held here of it wait for a yes?
  refused(id, of) { const r = this._of.get(id); return !!r && r.refused && r.of === of; }
  how(id, of) { return this.refused(id, of) ? this._of.get(id).how : null; }
  // not to be run by itself just now: it has its moment, or its answer is on the way, or it is the person's to try
  waits(id, of, on) { const h = this.how(id, of); return h === 'again' || ((h === 'asked' || h === 'left') && this._of.get(id).on === on); }
  // how often the ones to be tried again were tried (0: there are none)
  tries() { return Math.max(0, ...[...this._of.values()].filter((r) => r.how === 'again').map((r) => r.tries)); }
  // their moment: → [{ id, refused }]
  due() { return [...this._of].filter(([, r]) => r.how === 'again').map(([id, r]) => { r.how = 'trying'; return { id, refused: r.refused }; }); }
  // the person tries it: counted from nothing again
  afresh(id) { const r = this._of.get(id); if (r) Object.assign(r, { tries: 0, how: 'trying' }); }
}
