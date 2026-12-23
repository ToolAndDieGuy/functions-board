// Sections (0.30.0): a frame the person has made a section. A frame holds what's inside it (the centre of a box);
// a section holds a list of its pieces, fixed when it's made and changed only by the person, because a section can be
// folded (its pieces not drawn, so where they are can't say what's in it) and must keep its pieces when Auto-arrange,
// another board or a box added later moves things. A section folded is one box where the frame was, with one arrow
// for each box outside it that its pieces are wired to (bundledGraph, as a tray). Folding is the person's own (kept
// in their view), the section itself is the function's (kept in its layout, shared).
import { NH, NW } from './constants.js';
import { frameMembers } from './frames.js';

export const SEC_W = NW;
export const SEC_H = NH + 22;
export const SEC_MAX = 500;

export const isSection = (f) => !!(f && f.section && Array.isArray(f.section.members));
// the section a box is in (a box is in one at most: the first that lists it)
export function sectionOf(frames, key) {
  return (frames || []).find((f) => isSection(f) && f.section.members.includes(key)) || null;
}
// which boxes each frame holds: a section its own list (those shown), a plain frame what's inside it, leaving out any
// box a section lists. boxes: [{ k, x, y, w, h }]. Returns Map(frame id → [keys]).
export function frameKeys(frames, boxes) {
  const listed = new Set((frames || []).filter(isSection).flatMap((f) => f.section.members));
  const shown = new Set(boxes.map((b) => b.k));
  const plain = (frames || []).filter((f) => !isSection(f));
  const geo = plain.length ? frameMembers(plain, boxes.filter((b) => !listed.has(b.k))) : new Map();
  const out = new Map();
  (frames || []).forEach((f) => out.set(f.id, isSection(f) ? f.section.members.filter((k) => shown.has(k)) : (geo.get(f.id) || [])));
  return out;
}
// where a folded section is drawn: one box at the frame's corner
export const foldRect = (f) => ({ x: f.x, y: f.y, w: SEC_W, h: SEC_H });
// arrows with some boxes standing for others (a folded section for its pieces): into(k) gives the box shown for k.
// One arrow per pair and kind; none from a box to itself. Each keeps the arrows it stands for (of).
export function mergeInto(edges, into) {
  const byId = new Map(), out = [];
  edges.forEach((e) => {
    const from = into(e.from), to = into(e.to);
    if (from === to) return;
    if (from === e.from && to === e.to) { out.push(e); return; }
    const id = from + '>' + to + '|' + e.role;
    let x = byId.get(id);
    if (!x) { x = { id: from + '>' + to, from, to, role: e.role, of: [] }; byId.set(id, x); out.push(x); }
    x.of.push(e);
  });
  // (0.36.5, D12) two merged arrows between the same two boxes (different kinds) get ids of their own, as bundles' do
  const ids = new Map();
  out.forEach((e) => { if (!e.of) return; const n = (ids.get(e.id) || 0) + 1; ids.set(e.id, n); if (n > 1) e.id += '#' + e.role; });
  return out;
}
// how many of each kind a section holds: [[kind, n]] in the order kinds first appear. kindOf(key) gives the kind
export function secCounts(members, kindOf) {
  const m = new Map();
  members.forEach((k) => { const c = kindOf(k); m.set(c, (m.get(c) || 0) + 1); });
  return [...m.entries()];
}
