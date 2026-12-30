// Shared verdict on an engine run. Read this AFTER evaluating expectations, BEFORE reducing the
// log. A field the engine could not model invalidates a run only when a decision relied on it.
// Each caller may supply more gaps (e.g. a check's saved inputs), never remove engine gaps.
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
      missing: () => T('chk_gap_missing', { name }), trigger: () => T('chk_gap_trigger', { name }), unknown: () => T('chk_gap_unknown'), uncaptured: () => T('chk_gap_uncaptured', { what }), absent: () => T('chk_gap_absent', { what }) }[g.why] || (() => T('chk_gap_other'));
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
