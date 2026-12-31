// The judge (0.39.0b16): the one place that says what came of a run. Every screen that calls a check passed, a rule broken, a version worse or a
// scenario fit to keep asks here, and shows what it is told.
//
// Each of them used to put together what a check is run with, run it, and read its answer in its own way, and each forgot something another
// had thought of: Keep left out the rules of the function, Explore called a rule it never could look at one that held, a rule that wasn't
// known counted as one that didn't come up.
//
//   says   the one word for an expectation of a run (rules.js, checks.js): ok, broken, idle (it had nothing to say: it never came up) or cant (it
//          can't be told). And for a whole check: pass, fail, idle or cant. Nobody works one out from other fields
//   held   a check as it is run: held to the rules of its function besides its own
//   open   checks as they are heard: what they run with, read once for all of them, and a mark of what they rest on
//   hear   a check played on that → { says, rows: [{ x, says, own, … }], unsure, … } (checks.js runCheck)
//   stands whether what they rest on is still so: asked before anything heard is written down
//   side   the same check on another version of its configs (compare.js cmpRun)
//   howStands   a check's word as it is shown, kept and counted: ok, failed or unsure (nothing came up, or it can't be told)
//   hearRule   one rule on a run that is no check yet (a scenario Explore made up)
// tests/static.test.js holds the rest of the board to it: only here is runCheck, runRule or evidenceComplete anybody's to call.
import { canon } from '../constants.js';
import { runCheck } from './checks.js';
import { cmpRun } from './compare.js';
import { evidenceComplete, runEvidence } from './known.js';
import { ruleDim, ruleEnts, ruleLanes, runRule, sbxGoing } from './rules.js';

export class Judge {
  // o: { rules(label) → { list, cut } the function's own, and what of them this board couldn't take in,
  //      mark(label) → what its checks rest on now, as text,
  //      read(label, checks, given, also) → { items, ids, of(items, { ids }) }: what they run with }
  constructor(o) { this.o = o; }

  // (how many times something happens is said of one scenario, so that kind is never the function's to add)
  mark(label) { return this.o.mark(label); }
  held(label, c) {
    const { list, cut } = this.o.rules(label), have = new Set(c.expect.map((x) => canon(x))), more = list.filter((x) => x.k !== 'times' && !have.has(canon(x)));
    return more.length || cut.length ? Object.assign({}, c, { expect: c.expect.concat(more) }, cut.length ? { cut: [...new Set((c.cut || []).concat(cut))] } : {}) : c;
  }

  // alone: as they are, with nothing of the function's added (a stretch of history, which was given its rules already)
  async open(label, checks, { given = null, also = [], alone = false } = {}) {
    const mark = this.o.mark(label), held = checks.map((c) => (alone ? c : this.held(label, c))), run = await this.o.read(label, held, given, also);
    const had = new Map(), of = (i, items = run.items[i]) => { if (!had.has(items)) had.set(items, run.of(items, { ids: items === run.items[i] ? run.ids[i] : undefined })); return had.get(items); };
    return {
      held, mark, items: run.items, of,
      stands: () => this.o.mark(label) === mark,
      hear: async (i) => {
        const r = await runCheck(held[i], await of(i));
        return Object.assign(r, { rows: r.res.map((y, j) => Object.assign({ x: held[i].expect[j], own: j < checks[i].expect.length }, y)) });
      },
      // side: { items, attrs, cfgs, on } (compare.js); c: the check, where it isn't one of these (one shortened, or varied)
      side: async (i, side = {}, c = held[i]) => { const items = side.items || run.items[i]; return cmpRun(c, await of(i, items), Object.assign({}, side, { items })); },
    };
  }
}

// (0.39.0b16, an outside review) a run that is to be kept as a check is heard first as the check would be, and held to the run it is made of: what
// is kept is never the run itself. r: what hear gave → { cant: why it can't be told (null: it can), own: [the rows of its own expectations that came
// out otherwise], rules: [those of the function's rules that it breaks] }
export function asKept(r) {
  const broken = r.rows.filter((q) => q.says === 'broken');
  return { cant: r.says === 'cant' || r.says === 'idle' ? r.unsure || '' : null, own: broken.filter((q) => q.own), rules: broken.filter((q) => !q.own) };
}

// (what the integration keeps of a check is this word, so what is read from it is this too)
export const howStands = (x) => (x.says === 'pass' ? 'ok' : x.says === 'fail' ? 'failed' : 'unsure');
export const saysOfKept = (how) => ({ ok: 'pass', failed: 'fail' })[how] || 'cant';

// one rule on a run of the sandbox: as a check held to it is told. evidence: the run's (known.js), where it is at hand
// → what runRule gives, and about: [{ id, why }] what it can't be told for (gone: there is no such thing; vague: nobody can know it here; else
// it wasn't known for a time), or how: the run itself couldn't be followed, in words
export function hearRule(eng, x, { evidence = runEvidence(eng), at = eng.t0 } = {}) {
  const r = runRule(x, ruleLanes(eng.log, at, (id) => eng.real[id] || null), eng.now, eng.log, sbxGoing(eng)), about = [], put = (id, why) => { if (!about.some((y) => y.id === id)) about.push({ id, why }); };
  ruleEnts(x).filter((id) => !eng.real[id] && !eng.changed.has(id)).forEach((id) => put(id, 'gone'));
  ruleDim(eng, x).forEach((s) => put(s.id, 'vague'));
  if (!about.length && r.says === 'cant') r.unsure.forEach((u) => put(u.id, u.short ? 'short' : 'unknown'));
  return Object.assign(r, { about }, about.length || !evidenceComplete(evidence) ? { says: 'cant' } : {});
}

// how a rule fared over many scenarios: how many of each word, and what it couldn't be told for
export const newTally = () => ({ ok: 0, broken: 0, idle: 0, cant: 0, about: {} });
export function tally(t, r) {
  t[r.says]++;
  if (r.says === 'cant') r.about.forEach((y) => { const k = y.id + '|' + y.why; t.about[k] = (t.about[k] || 0) + 1; });
  return t;
}
