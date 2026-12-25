// Bundles (0.28.0): boxes wired exactly alike (the same arrows, of the same kinds, to and from the same other boxes)
// drawn together in a tray with one arrow for each link they share, instead of one arrow per box. Worked out from
// the arrows each time the board is drawn, never kept, so a bundle never goes stale: a box wired differently leaves
// its bundle on its own. Every arrow a member has is one of the bundle's, so lighting a member lights the bundle's.

// a bundle: at least four boxes wired alike, or three wired alike to two or more other boxes
export const BUNDLE_MIN = 4;
export const BUNDLE_MIN_LINKED = 3;
// the tray around a bundle's boxes: room for its heading on top, a margin on the other sides, and the gap between
// its boxes
export const TRAY_HEAD = 30;
export const TRAY_PAD = 12;
export const TRAY_GAP = 14;

// keys: the boxes that may be bundled (those laid out); edges: { id, from, to, role }; o.skip(k): a box that can't
// be in one. Returns [{ id, members (in keys' order), links: [{ dir: 'out' | 'in', other, role }] }], biggest first.
export function findBundles(keys, edges, o = {}) {
  const ks = new Set(keys), sig = new Map();
  keys.forEach((k) => sig.set(k, []));
  edges.forEach((e) => {
    if (e.from === e.to || !ks.has(e.from) || !ks.has(e.to)) return;
    sig.get(e.from).push('out|' + e.to + '|' + e.role);
    sig.get(e.to).push('in|' + e.from + '|' + e.role);
  });
  const groups = new Map();
  keys.forEach((k) => {
    const s = sig.get(k);
    if (!s.length || (o.skip && o.skip(k))) return;
    // the same link twice (two arrows of one kind between two boxes) is one link
    const key = [...new Set(s)].sort().join('\n');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(k);
  });
  const out = [];
  groups.forEach((members, key) => {
    const links = key.split('\n').map((x) => { const [dir, other, role] = x.split('|'); return { dir, other, role }; });
    if (members.length < BUNDLE_MIN && !(members.length >= BUNDLE_MIN_LINKED && links.length >= 2)) return;
    out.push({ id: 'bundle:' + members[0], members, links });
  });
  return out.sort((a, b) => b.members.length - a.members.length || (a.id < b.id ? -1 : 1));
}

// the graph with each bundle as one box: its members' arrows become one arrow per link (of: the arrows it stands
// for); arrows between two bundles become one. keys and edges as for findBundles.
export function bundledGraph(keys, edges, bundles) {
  const into = new Map();
  bundles.forEach((b) => b.members.forEach((k) => into.set(k, b.id)));
  const at = (k) => into.get(k) || k;
  const nkeys = [], seen = new Set();
  keys.forEach((k) => { const a = at(k); if (!seen.has(a)) { seen.add(a); nkeys.push(a); } });
  const byId = new Map(), nedges = [];
  edges.forEach((e) => {
    const from = at(e.from), to = at(e.to);
    if (from === e.from && to === e.to) { nedges.push(e); return; }
    const id = from + '>' + to + '|' + e.role;
    let x = byId.get(id);
    if (!x) { x = { id: from + '>' + to, from, to, role: e.role, of: [], bundle: into.get(e.from) || into.get(e.to) }; byId.set(id, x); nedges.push(x); }
    x.of.push(e);
  });
  // two bundled arrows between the same two boxes (different kinds) need ids of their own
  const ids = new Map();
  nedges.forEach((e) => { if (!e.of) return; const n = (ids.get(e.id) || 0) + 1; ids.set(e.id, n); if (n > 1) e.id += '#' + e.role; });
  return { keys: nkeys, edges: nedges, into };
}

// a bundle's boxes as a grid: across the way the function flows only a few columns (or, top to bottom, a few rows),
// so the tray stays narrow along the flow. size(k): { w, h }. Returns { w, h, at: Map(key → [dx, dy]) }, the tray's
// size and each box's place in it.
export const TRAY_COLS_DOWN = 6;
export function trayGrid(members, size, vert) {
  const n = members.length, across = Math.max(1, Math.ceil(Math.sqrt(n / 2.5))), along = Math.ceil(n / across);
  // (top to bottom, no wider than a few boxes, so a row of the function still fits a screen)
  const cols = vert ? Math.min(along, TRAY_COLS_DOWN) : across, rows = Math.ceil(n / cols);
  const cw = Math.max(...members.map((k) => size(k).w)), rh = Math.max(...members.map((k) => size(k).h));
  const at = new Map();
  // filled column by column left to right (top to bottom: row by row), in the order given
  members.forEach((k, i) => {
    const c = vert ? i % cols : Math.floor(i / rows), r = vert ? Math.floor(i / cols) : i % rows;
    at.set(k, [TRAY_PAD + c * (cw + TRAY_GAP) + (cw - size(k).w) / 2, TRAY_HEAD + r * (rh + TRAY_GAP)]);
  });
  return { w: 2 * TRAY_PAD + cols * cw + (cols - 1) * TRAY_GAP, h: TRAY_HEAD + TRAY_PAD + rows * rh + (rows - 1) * TRAY_GAP, at };
}

// where each bundle's tray is, from where its boxes are now: around those of its boxes that are together, with no
// other box inside. A box moved away from the rest leaves the tray (the farthest first); a bundle with fewer than
// three boxes together has no tray. boxOf(k): { x, y, w, h }; others: the other boxes shown.
export function trayRects(bundles, boxOf, others) {
  const out = [];
  bundles.forEach((b) => {
    let ms = b.members.filter((k) => boxOf(k));
    const mine = new Set(ms), rest = others.filter((o) => !mine.has(o.key));
    for (;;) {
      if (ms.length < BUNDLE_MIN_LINKED) return;
      const r = around(ms.map(boxOf));
      if (!rest.some((o) => o.x < r.x + r.w && o.x + o.w > r.x && o.y < r.y + r.h && o.y + o.h > r.y)) {
        out.push(Object.assign({ id: b.id, key: b.id, members: ms, links: b.links }, r));
        return;
      }
      // the box farthest from the middle of the others leaves
      const cs = ms.map((k) => { const q = boxOf(k); return [q.x + q.w / 2, q.y + q.h / 2]; });
      const mx = med(cs.map((c) => c[0])), my = med(cs.map((c) => c[1]));
      let far = 0;
      cs.forEach((c, i) => { if (Math.hypot(c[0] - mx, c[1] - my) > Math.hypot(cs[far][0] - mx, cs[far][1] - my)) far = i; });
      ms = ms.filter((_, i) => i !== far);
    }
  });
  return out;
}
const med = (vs) => { const s = vs.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
const around = (bs) => {
  const x0 = Math.min(...bs.map((q) => q.x)), y0 = Math.min(...bs.map((q) => q.y)), x1 = Math.max(...bs.map((q) => q.x + q.w)), y1 = Math.max(...bs.map((q) => q.y + q.h));
  return { x: x0 - TRAY_PAD, y: y0 - TRAY_HEAD, w: x1 - x0 + 2 * TRAY_PAD, h: y1 - y0 + TRAY_HEAD + TRAY_PAD };
};
