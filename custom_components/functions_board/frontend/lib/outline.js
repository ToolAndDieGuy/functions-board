// The outline (0.37.0): a function as rows, beside its board. Pure: which heading a piece comes under, the order of
// the rows, and what a search finds. The board's model is the only source (ui/outline.js hands it over).

// the headings, in reading order: what the function reads, what does the work, what it both changes and reads
// (a timer one automation starts and another waits for), what it changes, what none of its arrows touch, and what
// is on the board beside it (related automations, Node-RED flows)
export const OUTLINE_GROUPS = ['in', 'logic', 'mid', 'out', 'loose', 'related'];
const RELATED = new Set(['suggest', 'nodered']);
const isLogic = (n) => n.domain === 'automation' || n.domain === 'script';

// nodes: [{ key, kind, domain }]; edges: [{ from, to, role }] (the arrows shown). Returns Map(key -> group).
// A test button or a monitor is no row (kind 'tool'), and its arrow doesn't count. An arrow to or from a related
// automation or a flow doesn't say what a piece is to the function, so it doesn't count either. An outside item (what
// the function's logic names without it carrying the label: most devices) is an input or an output like any other;
// one only something related uses comes under Related with it.
export function outlineGroups(nodes, edges) {
  const by = new Map((nodes || []).map((n) => [n.key, n])), out = new Map();
  const inner = (k) => { const n = by.get(k); return !!n && n.kind !== 'tool' && !RELATED.has(n.kind); };
  const reads = new Set(), fed = new Set();
  (edges || []).forEach((e) => {
    if (!inner(e.from) || !inner(e.to)) return;
    reads.add(e.from); fed.add(e.to);
  });
  (nodes || []).forEach((n) => {
    if (n.kind === 'tool') return;
    out.set(n.key, RELATED.has(n.kind) ? 'related' : isLogic(n) && n.kind !== 'outside' ? 'logic'
      : reads.has(n.key) && fed.has(n.key) ? 'mid' : reads.has(n.key) ? 'in' : fed.has(n.key) ? 'out' : n.kind === 'outside' ? 'related' : 'loose');
  });
  return out;
}

export const OUTLINE_SORTS = ['role', 'name', 'problems', 'recent'];
const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' }) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
const rank = (r) => { const i = OUTLINE_GROUPS.indexOf(r.group); return i < 0 ? OUTLINE_GROUPS.length : i; };

// rows: [{ key, name, group, prob: 0 | 1 (worth a look) | 2 (an error), at: ms it last changed or ran, or null }].
// A new list, sorted: 'role' by heading then name; 'name'; 'problems' errors first, then by heading; 'recent' the
// newest first, what has no time last. Anything else is 'role'.
export function outlineSort(rows, by) {
  const list = (rows || []).slice();
  if (by === 'name') return list.sort(byName);
  if (by === 'problems') return list.sort((a, b) => (b.prob || 0) - (a.prob || 0) || rank(a) - rank(b) || byName(a, b));
  if (by === 'recent') return list.sort((a, b) => (b.at == null ? -Infinity : b.at) - (a.at == null ? -Infinity : a.at) || byName(a, b));
  return list.sort((a, b) => rank(a) - rank(b) || byName(a, b));
}

// what a search finds: every word typed is somewhere in the row's name, its entity ID or its kind's word (text), in
// any order, case aside. Nothing typed finds everything.
export function outlineFind(rows, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return (rows || []).slice();
  return (rows || []).filter((r) => { const hay = (String(r.name) + ' ' + String(r.key) + ' ' + String(r.text || '')).toLowerCase(); return words.every((w) => hay.includes(w)); });
}

// the rows under their headings, for 'role': [{ group, rows }] in the headings' order, none empty
export function outlineSections(rows) {
  return OUTLINE_GROUPS.map((g) => ({ group: g, rows: (rows || []).filter((r) => r.group === g) })).filter((s) => s.rows.length);
}
