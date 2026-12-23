// The inspector (0.37.0, the rebuild's fourth phase): the one panel beside the board, and what it shows. Pure: the
// rules only (what it is about, which tabs that has, which tab opens, what holds it open, where a box's actions go).
// The views are the board's own, each a tab's body.
//
// The panel is about one thing at a time, its subject:
//   { kind: 'lens', lens }   a lens that's on (history | sandbox | versions): the panel is that lens
//   { kind: 'box', key }     the box selected
//   { kind: 'fn' }           the function itself, when asked for (Tune, the Problems count)
//   null                     nothing: the panel is closed, and the board has the room

export const INSP_BOX_TABS = ['overview', 'tune', 'history', 'uses'];
export const INSP_FN_TABS = ['tune', 'problems', 'checks'];
export const INSP_LENSES = ['history', 'sandbox', 'versions'];

// What the panel is about. sel: the selected box's key, or null. lens: the lens showing (now | history | sandbox |
// versions). fn: the function's own panel was asked for. A lens that's on keeps the panel (selecting a box doesn't
// take the sandbox away); then the selection; then the function when it was asked for.
export function inspSubject({ sel, lens, fn } = {}) {
  if (INSP_LENSES.includes(lens)) return { kind: 'lens', lens };
  if (sel) return { kind: 'box', key: sel };
  return fn ? { kind: 'fn' } : null;
}

// What kind of box a piece is, for its tabs and for remembering the tab last used on its kind: logic (an automation
// or a script), entity (anything else with an entity ID, and a device), tool (a test button or a monitor: they live in
// the layout), other (an event, an action, a topic, a Node-RED flow, an area: something named, not a thing to tune).
export function inspKind(n) {
  if (!n) return 'fn';
  if (n.kind === 'tool') return 'tool';
  if (n.domain === 'automation' || n.domain === 'script') return 'logic';
  const key = String(n.key || '');
  if (n.domain === 'device' || (key && !key.includes(':'))) return 'entity';
  return 'other';
}

// The tabs a subject has, in order. n: the box (null: the function). o: { tune: it can be tuned, state: Home Assistant
// holds a state for it }. Overview is always there for a box. History needs a state (its runs, or its changes). Uses
// (where it's used, what a change reaches) is for what other things can name: logic and entities.
export function inspTabs(n, o = {}) {
  const k = inspKind(n);
  if (k === 'fn') return INSP_FN_TABS.slice();
  const tabs = ['overview'];
  if (k === 'tool' || k === 'other') return tabs;
  if (o.tune) tabs.push('tune');
  if (o.state) tabs.push('history');
  tabs.push('uses');
  return tabs;
}

// The tab to show: the one asked for when the subject has it; else the one last used on this kind of subject, when
// it has that; else its first.
export function inspTab(tabs, ask, last) {
  const t = tabs || [];
  return t.includes(ask) ? ask : t.includes(last) ? last : t[0] || null;
}

// The tab last used, kept by kind of subject (a person who reads History on one automation wants it on the next).
// Returns the new record; a tab the kind doesn't have is not kept.
export function inspRemember(rec, n, tab) {
  const k = inspKind(n), all = k === 'fn' ? INSP_FN_TABS : INSP_BOX_TABS;
  if (!all.includes(tab)) return rec || {};
  return Object.assign({}, rec, { [k]: tab });
}

// Letting go of the selection (a click on the empty board, Escape) closes the panel, unless closing would lose
// something or it isn't the selection's: a lens stays until it's left, and Tune with changes not saved stays.
// subject: as inspSubject gives it. o: { dirty: Tune has changes not saved, editor: Home Assistant's editor is open }.
export function inspHolds(subject, o = {}) {
  if (!subject) return false;
  return subject.kind === 'lens' || !!o.dirty || !!o.editor;
}

// A box's actions, split for the panel's head: the buttons shown (Edit first, then at most `room` more of the ones
// used most) and the rest for its ⋯ menu, in the order given. acts: [{ act, … }] in the board's own order of use.
// first: the acts that may be buttons, most wanted first (the rest are always in the menu).
export function inspActions(acts, first, room = 2) {
  const list = acts || [], want = first || [];
  const shown = want.map((a) => list.find((x) => x.act === a)).filter(Boolean).slice(0, room + 1);
  return { main: shown, more: list.filter((x) => !shown.includes(x)) };
}
