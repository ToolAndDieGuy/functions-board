// The Home page's rules (0.37.0), as pure functions: what one tag a function's card wears, and the order of the cards.
//
// A card: { label, name, probs: { e, w } | null (Problems' counts: errors, worth a look), checkBad: n (saved checks
// that failed or couldn't tell in the last Check every function), paused: bool, ran: ms | null (its newest run) }.
//
// homeTag(card) -> 'problem' | 'check' | 'paused' | null. One tag at most, the most pressing: something broken, then
// a check that didn't pass, then paused. "Worth a look" alone is no tag: Problems says it on the function's own page.
// homeOrder(cards) -> a sorted copy: by that same urgency, then the newest run first (never run last), then by name.
export const HOME_TAGS = ['problem', 'check', 'paused'];

// A function is paused while the board's own Pause is in effect: it turned automations off (list: the ones it turned
// off, as the layout keeps them) and they are all still off. Automations someone has off on purpose are not a pause,
// and once one the Pause turned off is on again the function is running, whatever the others do: Resume is still
// offered for those, but the function isn't called paused.
export function homePaused(list, isOn) {
  return Array.isArray(list) && list.length > 0 && list.every((id) => !isOn(id));
}

export function homeTag(c) {
  if (c && c.probs && c.probs.e > 0) return 'problem';
  if (c && c.checkBad > 0) return 'check';
  if (c && c.paused) return 'paused';
  return null;
}

export function homeOrder(cards) {
  const rank = (c) => { const t = homeTag(c); return t ? HOME_TAGS.indexOf(t) : HOME_TAGS.length; };
  const ran = (c) => (typeof c.ran === 'number' && isFinite(c.ran) ? c.ran : -Infinity);
  return (cards || []).slice().sort((a, b) => rank(a) - rank(b) || ran(b) - ran(a) || String(a.name || '').localeCompare(String(b.name || '')) || String(a.label).localeCompare(String(b.label)));
}
