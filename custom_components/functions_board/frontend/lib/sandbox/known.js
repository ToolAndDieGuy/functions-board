// The sandbox: whether all that a run went by was known (0.39.0b16, an outside review). One place says it, for everyone who
// would call something that came of a run so: a saved check, Explore's examples and what it found a way to, the rules it offers,
// the expectations a recorded check is given. It was the check's own (checks.js), and the others didn't ask: Explore offered as
// an example, and counted towards a rule, what the same scenario saved as a check couldn't tell.
//   runEvidence(eng, …) → { asked, gaps }: read once a run is over and what it is held to was asked, before its log is cut down.
//     What the engine couldn't know counts only where something went by it (engine_vague.js: leaned). Whoever asks may add gaps
//     of its own (a check: what it was saved with); nobody takes one away.
//   evidenceComplete(r): nothing was asked and no gap. A run with no such record at all is not complete: that is never an else.
//   evidenceReason(r, nameOf): the first reason, in words.
import { EXACT_RE } from '../constants.js';
import { P, T } from '../i18n.js';
import { vagueWords } from './engine_vague.js';

export const gapNames = (ids, name) => ids.slice(0, 4).map((id) => (name ? name(id) : id)).join(', ') + (ids.length > 4 ? ', …' : '');

export const evidenceComplete = (r) => !!r && !r.asked && Array.isArray(r.gaps) && !r.gaps.length;

export function evidenceReason({ asked, gaps }, nameOf) {
  let unsure = asked;
  if (!unsure && gaps.length) {
    const g = gaps[0], name = g.id ? (nameOf ? nameOf(g.id) : g.id) : '';
    const what = g.what || '';
    const text = { cut: () => T('chk_gap_cut', { what }), partly: () => T('chk_gap_partly', { name, what }), action: () => T('chk_gap_action', { name }), vague: () => T('chk_gap_vague', { name, what }), field: () => T('chk_gap_field', { name, what }), answer: () => T('chk_gap_answer', { what }), halted: () => T('chk_gap_halted'),
      missing: () => T('chk_gap_missing', { name }), broken: () => T('chk_gap_broken', { name, e: what }), trigger: () => T('chk_gap_trigger', { name }), unknown: () => T('chk_gap_unknown'), uncaptured: () => T('chk_gap_uncaptured', { what }), absent: () => T('chk_gap_absent', { what }) }[g.why] || (() => T('chk_gap_other'));
    unsure = text() + (gaps.length > 1 ? ' ' + P('chk_gap_more', gaps.length - 1) : '');
  } else if (unsure) unsure = T('chk_gap_ask', { what: unsure });
  return unsure || null;
}

export function runEvidence(eng, { states = eng.real, name, need = [], extra = [], asked = null } = {}) {
  const gaps = [];
  const gap = (why, extra) => { if (!gaps.some((g) => g.why === why && g.id === (extra && extra.id))) gaps.push(Object.assign({ why }, extra || {})); };

  eng.log.forEach((e) => {
    if (e.gap) gap(e.gap, e.key ? Object.assign({ id: e.key }, e.what ? { what: e.what } : {}) : null);
    if (e.partly && e.partly.length) gap('partly', { id: e.key, what: [].concat(e.partly).join(', ') });
  });
  if (eng.halted) gap('halted');
  // what Home Assistant didn't take here though it does at home (there it has a state): nothing it would have done is known
  Object.entries(eng.broken || {}).forEach(([id, e]) => { if (!states[id] || states[id].state !== 'unavailable') gap('broken', { id, what: e || '' }); });
  Object.entries(eng.lost || {}).forEach(([id, e]) => gap('broken', { id, what: e || '' }));
  extra.forEach((g) => gap(g.why, g));
  const setAt = new Map();
  eng.log.forEach((e, i) => { if (e.kind === 'state' && !setAt.has(e.key)) setAt.set(e.key, i); });
  const gone = new Set();
  eng.log.forEach((e, i) => { if (e.kind === 'cond') (e.ents || []).forEach((id) => { if (EXACT_RE.test(id) && !states[id] && !eng.items.has(id) && !(setAt.has(id) && setAt.get(id) < i)) gone.add(id); }); });
  need.forEach((id) => { if (!states[id] && !setAt.has(id)) gone.add(id); });
  // (0.39.0b16) ... and what it told to do something: Home Assistant passes over what isn't there, and so what was to come of it isn't known
  eng.log.forEach((e) => { if (e.absent) gone.add(e.key); });
  if (gone.size) gap('absent', { what: gapNames([...gone], name), ids: [...gone] });
  eng.leaned.forEach((of, id) => gap('vague', { id, what: vagueWords(of) }));
  eng.unanswered.forEach((svc) => gap('answer', { what: svc }));
  return { asked, gaps };
}
