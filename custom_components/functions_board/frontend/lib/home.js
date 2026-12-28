// The Home page's rules (0.37.0), as pure functions: what one tag a function's card wears, and the order of the cards
// (0.38.0: the person's choice, one of HOME_SORTS or an order of their own, kept by BoardSync).
//
// A card: { label, name, probs: { e, w, ce, cw } | null (Problems' counts: errors, worth a look; and how many of each are its saved
// checks: a failed one is listed there too), checks: n (its saved checks),
// checkOk, checkFailed, checkUnsure: n (those that pass, fail and can't say, as they and what they run on are now; the rest have
// no answer: made or changed since they were last run), runBad: n (its automations whose last run failed: Home
// health's own list of them), paused: bool, ran: ms | null (its newest run),
// size: n (its pieces and devices), changed: ms | null (last edited, or a version made active), areas: [names] }.
//
// homeNeeds(card) -> [{ k: 'problem' | 'run' | 'check' | 'look', n, tone }], the most pressing first: why the function needs a
// look, and the one answer to that question on Home (0.39.0b8). The count at the head, its filter, the order "Problems,
// most first", the line on its card and the red of its Failed figure all ask it, so none of them can say another thing.
// (0.39.0b10) A failed check is said as one and leads to it: it was counted as a problem, and Home said "1 problem" of it.
// tone: red for what is known to be wrong, amber for what can't be told or is worth a look.
// homeTag(card) -> the first of those, else 'paused' | 'off' (some of its automations: card.off of card.autos) | null.
// homeOrder(cards, by, order) -> a sorted copy: by one of HOME_SORTS, or by `order` (a list of label ids; what it
// doesn't have comes after, by name). What is alike is by name.
import { P, T } from './i18n.js';

// How many of a function's automations are off: { n, off }. It is a fact, not a judgment: they may be off on purpose
// (a seasonal one) or left off by mistake (after trying something), and the card says the count either way. A
// function that is paused is said as Paused instead, since Resume is what undoes it.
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
// (0.37.0) Where a function's automations stand against what is defined for them: paused (the function has a hold: one
// fact, kept by the integration, pause.py; 0.38.0rc11), all on, or as a saved version has them. Anything else is
// "partly": some off, in no arrangement anyone defined. The same rule as the Status entity's (entities.py status_of):
// tests/shared/status.json holds both to one table.
//   now: { id: on? } for the automations Home Assistant has a state for (null: neither on nor off, as unavailable;
//     (0.37.2, N46) left out of on and off, and counted as na)
//   pause: the function's pause as the integration tells it, { paused, waiting: [ids that come on at its end] }, or null
//   ref: a saved version's { id: on? } (snapOn), or null
// (0.37.2, N04) "saved" needs every automation off to be one the version has, off: one it doesn't know (added since)
// being off is no arrangement it defined.
// → { state: 'on' | 'paused' | 'saved' | 'partly', n, on, off, na,
//     back: the ones its Resume turns on, toRef: { on: [...], off: [...] } to be as the version, or null }
export function onState(now, pause, ref) {
  const all = Object.keys(now || {}), ids = all.filter((k) => now[k] === true || now[k] === false);
  const off = ids.filter((k) => !now[k]), on = ids.length - off.length, held = !!(pause && pause.paused);
  const back = held ? (pause.waiting || []).filter((k) => now && now[k] === false) : [];
  const shared = ref ? ids.filter((k) => k in ref) : [];
  const toRef = shared.length ? { on: shared.filter((k) => ref[k] && !now[k]), off: shared.filter((k) => !ref[k] && now[k]) } : null;
  const asRef = !!toRef && !toRef.on.length && !toRef.off.length && off.every((k) => k in ref);
  const state = held ? 'paused' : !off.length ? 'on' : asRef ? 'saved' : 'partly';
  // (0.37.3, N04) and how many are new since the version (it doesn't have them): as saved, the membership changed
  return { state, n: ids.length, on, off: off.length, na: all.length - ids.length, back, toRef, added: ref ? ids.filter((k) => !(k in ref)).length : 0 };
}

// something broken, an automation whose last run failed, a saved check that fails or can't say, a thing worth a look
export function homeNeeds(c) {
  const p = (c && c.probs) || {}, less = (a, b) => (a || 0) - (b || 0);
  return [{ k: 'problem', n: less(p.e, p.ce), tone: 'red' }, { k: 'run', n: c && c.runBad, tone: 'red' }, { k: 'check', n: c && (c.checkFailed || 0) + (c.checkUnsure || 0), tone: c && c.checkFailed ? 'red' : 'amber' },
    { k: 'look', n: less(p.w, p.cw), tone: 'amber' }].filter((x) => x.n > 0);
}
export function homeTag(c) {
  const first = homeNeeds(c)[0];
  if (first) return first.k;
  if (c && c.paused) return 'paused';
  if (c && ((c.off > 0 && c.autos > 0) || c.na > 0)) return 'off';
  return null;
}

// A to Z (the start), problems (most first), area, size (biggest first), recently ran, recently changed
export const HOME_SORTS = ['name', 'prob', 'area', 'size', 'ran', 'changed'];

// (0.39.0b6) The counts at the head of Home. Each is a filter of the cards under it, by the very rule that counted it, so a
// count never says a number its list doesn't show. They overlap (a paused function may also need a look), and "all"
// is every card.
export const HOME_FILTERS = ['all', 'review', 'paused'];
const HOME_IS = {
  all: () => true,
  review: (c) => homeNeeds(c).length > 0,
  paused: (c) => !!c.paused,
};
export function homeFilter(cards, key) { const is = HOME_IS[key] || HOME_IS.all; return (cards || []).filter(is); }
// (0.39.0b6) Home's functions as cards or as rows, one to a line: the person's own choice, kept with their view of the
// board, one for each width of screen (as Board | List is). With none chosen (or anything else kept there) it is cards, and
// on a phone rows (0.39.0b8: cards there are one function to a screen).
export const HOME_VIEWS = ['cards', 'rows'];
export function homeView(ui, key) { const v = ui && ui.homeView && ui.homeView[key]; return HOME_VIEWS.includes(v) ? v : key === 'narrow' ? 'rows' : 'cards'; }
export function homeViewSet(ui, key, v) { const was = (ui && ui.homeView) || {}; return HOME_VIEWS.includes(v) ? Object.assign({}, was, { [key]: v }) : was; }
export function homeCounts(cards) { return Object.fromEntries(HOME_FILTERS.map((k) => [k, homeFilter(cards, k).length])); }
// (0.39.0b7) the figures on a card: how often its automations ran, how many of those runs failed, how often a condition
// stopped one, and, on a function that has any, its saved checks (passed of all, as they are now; none of them run yet: how many). A
// figure nobody worked out is null, never 0. Failed is red while an automation's last run is one that failed (homeNeeds): runs
// that failed before that are a number like the others. got: what early.js's _actCard gives (nothing read yet: { wait }; days: how many of them were counted)
const checksOld = (c) => (c.checks || 0) - (c.checkOk || 0) - (c.checkFailed || 0) - (c.checkUnsure || 0);
// (0.39.0b9) ... and in words: what failed or couldn't tell of how many, or that they passed, and how many have no answer for how
// they are now ("2 checks passed" was said of two when one had been run and the other added since)
export function checkWords(c) {
  const n = c.checks || 0, old = checksOld(c);
  if (!n) return '';
  if (old === n) return P('home_checks', n);
  return (checkBad(c) || (old ? P('home_checks_some', n, { k: c.checkOk }) : P('home_checks_ok', n))) + (old ? ', ' + P('home_checks_old', old) : '');
}
// ... what failed or couldn't tell alone, of how many: "1 of 2 checks failed" ('' where none did)
export function checkBad(c) { const n = c.checks || 0; return c.checkFailed ? P('home_checks_failed', n, { k: c.checkFailed }) : c.checkUnsure ? P('home_checks_unsure', n, { k: c.checkUnsure }) : ''; }
export function cardFigures(c, got) {
  const a = got && !got.wait && got.days && c.autos + (c.na || 0) > 0 ? got.a : null, old = checksOld(c);
  return [
    { k: 'runs', v: a ? a.ran : null, trend: a && got.trend !== 'same' ? got.trend || null : null },
    { k: 'failed', v: a ? a.failed : null, bad: !!a && a.failed > 0 && c.runBad > 0 },
    { k: 'stopped', v: a ? a.stopped : null, more: !!a && a.stopped > 0 && a.more },
    ...(c.checks ? [{ k: 'checks', v: old === c.checks ? c.checks : c.checkOk || 0, of: old === c.checks ? null : c.checks, bad: c.checkFailed > 0, warn: !c.checkFailed && c.checkUnsure > 0 }] : []),
  ];
}
export const ORDERS_MAX = 10;

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' }) || String(a.label).localeCompare(String(b.label));
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : -Infinity);
const down = (f) => (a, b) => { const x = f(a), y = f(b); return x === y ? 0 : y > x ? 1 : -1; };
const SORTS = {
  name: () => 0,
  // by what it needs a look for (homeNeeds), the most pressing kind first, then how many
  prob: (a, b) => { const of = (c, k) => (homeNeeds(c).find((x) => x.k === k) || { n: 0 }).n; return ['problem', 'run', 'check', 'look'].reduce((d, k) => d || down((c) => of(c, k))(a, b), 0); },
  area: (a, b) => { const x = (a.areas || [])[0], y = (b.areas || [])[0]; return x == null || y == null ? (x == null) - (y == null) : x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }); },
  size: down((c) => num(c.size)),
  ran: down((c) => num(c.ran)),
  changed: down((c) => num(c.changed)),
};
export function homeOrder(cards, by, order) {
  const list = (cards || []).slice();
  if (Array.isArray(order)) {
    const at = new Map(order.map((l, i) => [l, i])), of = (c) => (at.has(c.label) ? at.get(c.label) : Infinity);
    return list.sort((a, b) => (of(a) === of(b) ? 0 : of(a) - of(b)) || byName(a, b));
  }
  const f = SORTS[by] || SORTS.name;
  return list.sort((a, b) => f(a, b) || byName(a, b));
}
// ... in groups, for the order that has any: by area, each under its first area's name, those with none last (area: null)
export function homeGroups(cards, by) {
  if (by !== 'area') return [{ area: undefined, cards }];
  const out = [];
  cards.forEach((c) => { const area = (c.areas || [])[0] || null, last = out[out.length - 1]; if (last && last.area === area) last.cards.push(c); else out.push({ area, cards: [c] }); });
  return out;
}

// What a person chose, as kept: { sort: one of HOME_SORTS or an order's id, orders: [{ id, name, order: [label ids] }] },
// made sound whatever was stored. An order that is gone leaves A to Z.
export function cleanHomeView(v) {
  const src = v && typeof v === 'object' ? v : {}, seen = new Set(), orders = [];
  (Array.isArray(src.orders) ? src.orders : []).forEach((o) => {
    if (!o || typeof o !== 'object' || !/^o[a-z0-9]{1,20}$/.test(String(o.id)) || seen.has(o.id) || orders.length >= ORDERS_MAX) return;
    seen.add(o.id);
    orders.push({ id: o.id, name: String(o.name == null ? '' : o.name).trim().slice(0, 40) || T('home_custom'), order: [...new Set((Array.isArray(o.order) ? o.order : []).filter((l) => typeof l === 'string' && l))].slice(0, 1000) });
  });
  return { sort: HOME_SORTS.includes(src.sort) || seen.has(src.sort) ? src.sort : 'name', orders };
}
// the order showing, or null when it is one of HOME_SORTS
export function homeCustom(view) { return view.orders.find((o) => o.id === view.sort) || null; }
// an order saved (over the one with its id, or a new one) and shown. A new one over ORDERS_MAX isn't: null
export function homeOrderSave(view, o) {
  const v = cleanHomeView(view), i = v.orders.findIndex((x) => x.id === o.id);
  if (i < 0 && v.orders.length >= ORDERS_MAX) return null;
  if (i < 0) v.orders.push(o); else v.orders[i] = o;
  return cleanHomeView({ sort: o.id, orders: v.orders });
}
export function homeOrderDrop(view, id) { return cleanHomeView({ sort: view.sort === id ? 'name' : view.sort, orders: view.orders.filter((o) => o.id !== id) }); }
// a name for a new one: "Custom", then "Custom 2" and on
export function homeOrderName(view) {
  const has = new Set(view.orders.map((o) => o.name.toLowerCase())), first = T('home_custom');
  if (!has.has(first.toLowerCase())) return first;
  for (let n = 2; ; n++) { const s = T('home_custom_n', { n }); if (!has.has(s.toLowerCase())) return s; }
}
