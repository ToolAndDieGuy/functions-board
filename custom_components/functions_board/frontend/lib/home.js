// The Home page's rules (0.37.0), as pure functions: what one tag a function's card wears, and the order of the cards.
//
// A card: { label, name, probs: { e, w } | null (Problems' counts: errors, worth a look), checkBad: n (saved checks
// that failed or couldn't tell in the last Check every function), paused: bool, ran: ms | null (its newest run) }.
//
// homeTag(card) -> 'problem' | 'check' | 'paused' | 'off' | null. One tag at most, the most pressing: something
// broken, then a check that didn't pass, then paused, then some of its automations off (card.off of card.autos).
// "Worth a look" alone is no tag: Problems says it on the function's own page.
// homeOrder(cards) -> a sorted copy: by that same urgency (the count of automations off is a fact, not something
// pressing, and moves no card), then the newest run first (never run last), then by name.
import { P, T } from './i18n.js';

export const HOME_TAGS = ['problem', 'check', 'paused', 'off'];

// A function is paused while the board's own Pause is in effect: it turned automations off (list: the ones it turned
// off, as the layout keeps them) and they are all still off. Automations someone has off on purpose are not a pause,
// and once one the Pause turned off is on again the function is running, whatever the others do: Resume is still
// offered for those, but the function isn't called paused.
// (0.37.2, N46) isOn(id): true, false, or null when it is neither on nor off (unavailable, unknown, gone): such a one
// says nothing either way and is left out.
export function homePaused(list, isOn, holds) {
  const known = Array.isArray(list) ? list.filter((id) => isOn(id) != null) : [];
  // (0.38.0rc10) someone holds the pause, with nothing listed too (a version from Home Assistant turned all of it off)
  if (Array.isArray(holds) && holds.length) return known.every((id) => isOn(id) === false);
  return known.length > 0 && known.every((id) => isOn(id) === false);
}

// How many of a function's automations are off: { n, off }. It is a fact, not a judgment: they may be off on purpose
// (a seasonal one) or left off by mistake (after trying something), and the card says the count either way. The
// board's own Pause in effect is said as Paused instead (homePaused), since Resume is what undoes it.
// (0.37.2, N46) one neither on nor off (isOn null: unavailable, unknown) isn't counted as off: it is left out of n and
// counted apart, as na.
export function homeOff(autos, isOn) {
  const ids = Array.isArray(autos) ? autos : [], known = ids.filter((id) => isOn(id) != null);
  return { n: known.length, off: known.filter((id) => !isOn(id)).length, na: ids.length - known.length };
}
// ... in words: "3 of 10 automations off", "All 10 automations off", "Its automation is off"; and "1 unavailable"
export function offWords(off, n, na) {
  const words = off > 0 ? (off >= n ? P('home_off_all', n) : T('home_off', { k: off, n })) : '';
  return [words, na > 0 ? P('home_na', na) : ''].filter(Boolean).join(' · ');
}

// (0.37.0) Which of a function's automations a saved version says were on: { entity_id: true | false }, or null when
// it doesn't say (a version saved before versions kept this).
// (0.37.1, N35) liveOf(key, item): the entity id it has now, or null when it isn't there. Given, the answer is by
// those ids: an automation renamed since the version is still the version's (by its old id it dropped out, and the
// function read "Partly on" for ever); one that is gone is left out.
export function snapOn(snap, liveOf) {
  const out = {};
  Object.entries((snap && snap.items) || {}).forEach(([k, it]) => {
    if (!it || it.dom !== 'automation' || typeof it.on !== 'boolean') return;
    const id = liveOf ? liveOf(k, it) : k;
    if (id) out[id] = it.on;
  });
  return Object.keys(out).length ? out : null;
}
// (0.37.0) Where a function's automations stand against what is defined for them. A defined arrangement is: all on;
// the board's own Pause (what it turned off, all still off); or the one a saved version kept.
// Anything else is "partly": some off, in no arrangement anyone defined, with nothing for Resume to mean.
//   now: { id: on? } for the automations Home Assistant has a state for (null: neither on nor off, as unavailable;
//     (0.37.2, N46) left out of on and off, and counted as na)
//   paused: the ids the board's Pause turned off (still remembered), or null
//   ref: a saved version's { id: on? } (snapOn), or null
// (0.37.2, N04) "saved" needs every automation off to be one the version has, off: one it doesn't know (added since)
// being off is no arrangement it defined.
// → { state: 'on' | 'paused' | 'saved' | 'partly', n, on, off, na,
//     back: the ones Pause turned off that are still off, toRef: { on: [...], off: [...] } to be as the version, or null }
export function onState(now, paused, ref, holds) {
  const all = Object.keys(now || {}), ids = all.filter((k) => now[k] === true || now[k] === false);
  const off = ids.filter((k) => !now[k]), on = ids.length - off.length;
  const back = (Array.isArray(paused) ? paused : []).filter((k) => now && now[k] === false);
  const shared = ref ? ids.filter((k) => k in ref) : [];
  const toRef = shared.length ? { on: shared.filter((k) => ref[k] && !now[k]), off: shared.filter((k) => !ref[k] && now[k]) } : null;
  const asRef = !!toRef && !toRef.on.length && !toRef.off.length && off.every((k) => k in ref);
  // paused as the Home card says it (homePaused): everything Pause turned off is still off
  // (0.38.0rc10) or held with nothing on again of what it listed (nothing listed too: a version turned it all off)
  const listed = Array.isArray(paused) ? paused.filter((k) => ids.includes(k)) : [];
  const held = Array.isArray(holds) && holds.length > 0 && listed.every((k) => now[k] === false);
  const state = !off.length ? 'on' : held || (back.length && back.length === listed.length) ? 'paused' : asRef ? 'saved' : 'partly';
  // (0.37.3, N04) and how many are new since the version (it doesn't have them): as saved, the membership changed
  return { state, n: ids.length, on, off: off.length, na: all.length - ids.length, back, toRef, added: ref ? ids.filter((k) => !(k in ref)).length : 0 };
}

export function homeTag(c) {
  if (c && c.probs && c.probs.e > 0) return 'problem';
  if (c && c.checkBad > 0) return 'check';
  if (c && c.paused) return 'paused';
  if (c && ((c.off > 0 && c.autos > 0) || c.na > 0)) return 'off';
  return null;
}

export function homeOrder(cards) {
  const rank = (c) => { const t = homeTag(c); return t && t !== 'off' ? HOME_TAGS.indexOf(t) : HOME_TAGS.length; };
  const ran = (c) => (typeof c.ran === 'number' && isFinite(c.ran) ? c.ran : -Infinity);
  return (cards || []).slice().sort((a, b) => rank(a) - rank(b) || ran(b) - ran(a) || String(a.name || '').localeCompare(String(b.name || '')) || String(a.label).localeCompare(String(b.label)));
}
