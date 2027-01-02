// The sandbox: whether all that a run went by was known (0.39.0b16, an outside review). One place says it, for everyone who
// would call something that came of a run so: a saved check, Explore's examples and what it found a way to, the rules it offers,
// the expectations a recorded check is given. It was the check's own (checks.js), and the others didn't ask: Explore offered as
// an example, and counted towards a rule, what the same scenario saved as a check couldn't tell.
//   runEvidence(eng, …) → { asked, gaps }: read once a run is over and what it is held to was asked, before its log is cut down.
//     What the engine couldn't know counts only where something went by it (engine_vague.js: leaned). Whoever asks may add gaps
//     of its own (a check: what it was saved with); nobody takes one away.
//   (0.39.0b16) sure: { line, t }, up to which line of its log, and before which moment, all it went by was known: what is written down up to
//     there happened, whatever became of the rest. A run something isn't known of at noon did start at eight. Null: all of it.
//   evidenceComplete(r): nothing was asked and no gap. A run with no such record at all is not complete: that is never an else.
//   evidenceReason(r, nameOf): the first reason, in words.
//   (0.39.3) unknownReach(eng, ids, gaps) → what of the run could have come out otherwise for that: a Set (lib/fnmap.js touchedBy), or null: anything. One thing that
//     isn't known costs the answer of what it can reach, and of nothing else. A gap that isn't about a thing by name (a run cut off, a question) reaches all.
import { touchedBy } from '../fnmap.js';
import { P, T } from '../i18n.js';
import { analyze } from '../wiring.js';
import { vagueWords } from './engine_vague.js';

export const gapNames = (ids, name) => ids.slice(0, 4).map((id) => (name ? name(id) : id)).join(', ') + (ids.length > 4 ? ', …' : '');

export const evidenceComplete = (r) => !!r && !r.asked && Array.isArray(r.gaps) && !r.gaps.length;

export function evidenceReason({ asked, gaps }, nameOf) {
  let unsure = asked;
  if (!unsure && gaps.length) {
    const g = gaps[0], name = g.id ? (nameOf ? nameOf(g.id) : g.id) : '';
    const what = g.what || '';
    const text = { cut: () => T('chk_gap_cut', { what }), action: () => T('chk_gap_action', { name }), vague: () => T('chk_gap_vague', { name, what }), field: () => T('chk_gap_field', { name, what }), answer: () => T('chk_gap_answer', { what }), halted: () => T('chk_gap_halted'),
      missing: () => T('chk_gap_missing', { name }), broken: () => T('chk_gap_broken', { name, e: what }), trigger: () => T('chk_gap_trigger', { name }), unknown: () => T('chk_gap_unknown'), uncaptured: () => T('chk_gap_uncaptured', { what }), unsaid: () => T('chk_gap_unsaid', { what }), handed: () => T('chk_gap_handed', { name, what }), absent: () => T('chk_gap_absent', { what }), waiting: () => T('chk_gap_waiting', { name }), midrun: () => T('chk_gap_midrun', { name }),
      edited: () => T('chk_gap_edited', { name }), untold: () => T('chk_gap_untold', { name }), order: () => T('chk_gap_order', { name, what: nameOf ? nameOf(what) : what }) }[g.why] || (() => T('chk_gap_other'));
    unsure = text() + (gaps.length > 1 ? ' ' + P('chk_gap_more', gaps.length - 1) : '');
  } else if (unsure) unsure = T('chk_gap_ask', { what: unsure });
  return unsure || null;
}

export function runEvidence(eng, { states = eng.real, name, need = [], extra = [], asked = null, unsaid = () => false } = {}) {
  const gaps = [];
  let sure = null;
  const from = (line, t) => { if (!sure || line < sure.line) sure = { line, t }; }, ends = (e) => from(e.id - 1, e.t);
  const gap = (why, extra) => { if (!gaps.some((g) => g.why === why && g.id === (extra && extra.id))) gaps.push(Object.assign({ why }, extra || {})); };

  eng.log.forEach((e) => {
    if (e.gap) { gap(e.gap, e.key ? Object.assign({ id: e.key }, e.what ? { what: e.what } : {}) : null); ends(e); }
    if (asked && e.kind === 'ask') ends(e);
  });
  if (eng.halted) gap('halted');
  // what Home Assistant didn't take here though it does at home (there it has a state): nothing it would have done is known
  Object.entries(eng.broken || {}).forEach(([id, e]) => { if (!states[id] || states[id].state !== 'unavailable') gap('broken', { id, what: e || '' }); });
  Object.entries(eng.lost || {}).forEach(([id, e]) => gap('broken', { id, what: e || '' }));
  extra.forEach((g) => gap(g.why, g));
  if (gaps.some((g) => g.why === 'broken') || extra.length) from(0, eng.t0);
  // what it read while there was no such thing, neither in the scenario nor in the home (by whatever reads: a condition, a template, a trigger)
  // (0.39.2: but for what this is tried without, which is to be deleted. That it isn't there is known, and what Home Assistant does then is what comes of it)
  const without = new Set((eng.o && eng.o.gone) || []), gone = new Set([...eng.absent].filter((id) => !without.has(id)));
  need.forEach((id) => { if (!states[id] && !eng.changed.has(id)) { gone.add(id); from(0, eng.t0); } });
  // (0.39.0b16) ... and what it told to do something: Home Assistant passes over what isn't there, and so what was to come of it isn't known
  eng.log.forEach((e) => { if (e.absent && !without.has(e.key)) { gone.add(e.key); ends(e); } });
  if (gone.size) gap('absent', { what: gapNames([...gone], name), ids: [...gone] });
  // (0.39.0b16) unsaid(id, k): is this part of what it began as one that an earlier version kept nothing of (since when it was so, an attribute that may have
  // been left out)? Where that is all that something went by, the check can be recorded again to have it
  const old = [...eng.leaned].filter(([id, of]) => [...of].every((k) => unsaid(id, k))).map(([id]) => id).sort();
  if (old.length) gap('unsaid', { what: gapNames(old, name), ids: old });
  eng.leaned.forEach((of, id) => { if (!old.includes(id)) gap('vague', { id, what: vagueWords(of) }); });
  eng.unanswered.forEach((svc) => gap('answer', { what: svc }));
  if (eng.since) from(eng.since.line, eng.since.t);
  return { asked, gaps, sure };
}

const ALL = new Set(['action', 'answer', 'cut', 'field', 'halted', 'time', 'unknown']), EID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
export function unknownReach(eng, ids, gaps = []) {
  const from = new Set(ids), told = new Set();
  for (const g of gaps) {
    const of = (g.ids || []).concat(g.id || []);
    if (ALL.has(g.why) || !of.length) return null;
    // (an action of what isn't there is passed over: that is known)
    of.forEach((id) => { from.add(id); if (g.why !== 'absent') told.add(id); });
  }
  if (!from.size) return from;
  const { o } = eng, items = [...eng.items.values()].map((x) => [x.id, x.cfg]).concat(Object.entries((eng.also || {}).scripts || {})), known = (x) => (EID.test(x) ? x : o.entityOf ? o.entityOf(x) || null : null);
  return touchedBy([...from], { told: [...told], logic: items.map(([id, cfg]) => ({ id, cfg, refs: cfg ? analyze(cfg, id.startsWith('script.'), known).refs : [] })), reached: (r) => (/^(device|area|floor|label):/.test(r.ref) && o.resolve ? o.resolve(r.ref) || [] : []),
    sources: Object.fromEntries(Object.entries(o.derived || {}).filter(([, d]) => d).map(([h, d]) => [h, { entities: d.reads || [], all: d.all }])), states: eng.real });
}
