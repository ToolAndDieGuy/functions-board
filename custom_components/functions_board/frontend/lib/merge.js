// Merging in Sort into functions (0.39.0b4): what a set of ticked rows can become, and what of the board's own data goes
// with a function that is merged into another. Pure: the page asks, and writes what this answers.
import { canon } from './constants.js';
import { FN_RULES_ID, fnRulesRecord } from './sandbox/rules.js';

// What ticked rows can be merged into. rows: [{ fn: its label, or null for a group that isn't a function yet }]
//  'none'       fewer than two
//  'groups'     only new groups: one group, still to be imported
//  'into'       one function and groups: their pieces join the function
//  'functions'  two functions or more (and any groups): one stays, the others' pieces join it and they are deleted
export function mergeKind(rows) {
  const list = rows || [], fns = list.filter((r) => r && r.fn).length;
  if (list.length < 2) return 'none';
  return fns === 0 ? 'groups' : fns === 1 ? 'into' : 'functions';
}

const uniq = (want, taken) => { let id = want, n = 2; while (taken.has(id)) id = `${want}-${n++}`; taken.add(id); return id; };
const named = (want, taken, of) => {
  let name = want;
  if (taken.has(name.toLowerCase())) name = `${want} (${of})`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${want} (${of} ${n})`;
  taken.add(name.toLowerCase());
  return name;
};

// The board's data of the function that stays, with the others' brought in.
//  into:   { layout, checks }                       checks: everything kept with them, the record of its rules too
//  others: [{ name, layout, checks }]               in the order they were ticked
//  → { layout, checks, came: [{ name, checks, rules, pins, dismissed }], left: [{ name, frames, notes, presets }] }
// What comes over: saved checks (one named like one that is there says whose it was), the function's own rules (one said
// twice is kept once), pinned values (under a group named for the function they came from) and what was dismissed in
// Problems. What can't: frames, notes and where boxes were (they are places on another board) and presets (they name
// pins by the group they had). A version is the integration's, by the function's label: it isn't touched here.
export function mergeBoard(into, others, newId) {
  const L = JSON.parse(JSON.stringify((into && into.layout) || {})), mine = ((into && into.checks) || []).slice();
  const rulesOf = (list) => { const r = list.find((c) => c && c.id === FN_RULES_ID); return r && Array.isArray(r.expect) ? r.expect : []; };
  const ids = new Set(mine.map((c) => c.id)), names = new Set(mine.filter((c) => c.id !== FN_RULES_ID).map((c) => String(c.name || '').toLowerCase()));
  const checks = mine.filter((c) => c.id !== FN_RULES_ID), rules = rulesOf(mine).slice(), ruleKeys = new Set(rules.map((x) => canon(x)));
  const rulesAt = (mine.find((c) => c.id === FN_RULES_ID) || {}).at;
  const pins = Array.isArray(L.pins) ? L.pins.slice() : [], pinKeys = new Set(pins.map((p) => p.k + '\n' + p.sig));
  const groups = L.panel && Array.isArray(L.panel.groups) ? L.panel.groups.slice() : [], gids = new Set(groups.map((g) => g.id));
  const dismissed = Array.isArray(L.dismissed) ? L.dismissed.slice() : [], dk = new Set(dismissed.map((d) => d.k));
  const came = [], left = [];
  (others || []).forEach((o, i) => {
    const ol = (o && o.layout) || {}, oc = (o && o.checks) || [], said = { name: o.name, checks: 0, rules: 0, pins: 0, dismissed: 0 };
    oc.filter((c) => c && c.id !== FN_RULES_ID).forEach((c) => { checks.push(Object.assign({}, c, { id: uniq(String(c.id), ids), name: named(String(c.name || ''), names, o.name) })); said.checks++; });
    rulesOf(oc).forEach((x) => { const k = canon(x); if (ruleKeys.has(k)) return; ruleKeys.add(k); rules.push(x); said.rules++; });
    const theirs = (Array.isArray(ol.pins) ? ol.pins : []).filter((p) => p && !pinKeys.has(p.k + '\n' + p.sig));
    if (theirs.length) {
      const gid = uniq(newId ? newId(i) : 'from-' + (i + 1), gids);
      groups.push({ id: gid, name: String(o.name || '').slice(0, 60) });
      theirs.forEach((p) => { const q = { k: p.k, sig: p.sig, g: gid }; if (p.name) q.name = p.name; pinKeys.add(p.k + '\n' + p.sig); pins.push(q); said.pins++; });
    }
    (Array.isArray(ol.dismissed) ? ol.dismissed : []).forEach((d) => { if (d && typeof d.k === 'string' && !dk.has(d.k)) { dk.add(d.k); dismissed.push(d); said.dismissed++; } });
    came.push(said);
    const gone = { name: o.name, frames: (ol.frames || []).length, notes: (ol.notes || []).filter((n) => n && String(n.text || '').trim()).length, presets: ((ol.panel || {}).presets || []).length };
    if (gone.frames || gone.notes || gone.presets) left.push(gone);
  });
  if (pins.length) L.pins = pins;
  if (groups.length) L.panel = Object.assign({}, L.panel, { groups });
  if (dismissed.length) L.dismissed = dismissed;
  const out = checks.slice();
  if (rules.length) out.push(fnRulesRecord(rules, rulesAt || 0));
  return { layout: L, checks: out, came, left };
}
