// Connectors (0.30.0): long arrows drawn as references at both ends instead of lines across the function, when the
// person turns it on (Layout → Show). Which arrows are long is decided on the graph, before the layout, so the layout
// can be made without them: an arrow is long when its ends are LONG_SPAN or more columns apart in the flow, or when it
// runs back LONG_BACK or more columns. The columns are the layout's own: the longest path from the starting points,
// with the arrows that close a loop found the same way layeredOnce (lib/wiring.js) finds them, so what's called long
// is what the layout would have drawn long.
import { HELPER_DOMAINS } from './constants.js';

export const LONG_SPAN = 3;
export const LONG_BACK = 2;

// keys: the boxes; edges: [{ id, from, to, role }]. Returns the set of the long arrows' ids.
export function longArrows(keys, edges, span = LONG_SPAN, backSpan = LONG_BACK) {
  const n = keys.length, idx = new Map(keys.map((k, i) => [k, i]));
  const out = Array.from({ length: n }, () => []), inc = Array.from({ length: n }, () => []);
  edges.forEach((e) => {
    const a = idx.get(e.from), b = idx.get(e.to);
    if (a == null || b == null || a === b) return;
    out[a].push(b); inc[b].push(a);
  });
  // the arrows that close a loop, found from the same starting points, in the same order, as the layout finds them
  const st = new Array(n).fill(0), back = new Set();
  const dfs = (u) => {
    st[u] = 1;
    for (const v of out[u]) { if (st[v] === 1) back.add(u * n + v); else if (!st[v]) dfs(v); }
    st[u] = 2;
  };
  const trig = new Set(edges.filter((e) => e.role === 'trigger').map((e) => e.from));
  const world = (k) => trig.has(k) && !/^(automation|script)\./.test(k) && !HELPER_DOMAINS.has(k.split('.')[0]);
  for (let i = 0; i < n; i++) if (world(keys[i]) && !st[i]) dfs(i);
  for (let i = 0; i < n; i++) if (!inc[i].length && !st[i]) dfs(i);
  for (let i = 0; i < n; i++) if (!st[i]) dfs(i);
  const fwd = (u, v) => !back.has(u * n + v);
  const L = new Array(n).fill(0);
  for (let it = 0; it < n; it++) {
    let ch = false;
    for (let u = 0; u < n; u++) for (const v of out[u]) if (fwd(u, v) && L[v] < L[u] + 1) { L[v] = L[u] + 1; ch = true; }
    if (!ch) break;
  }
  // a starting point sits just before the first box it leads to, as in the layout
  for (let u = 0; u < n; u++) {
    const ins = inc[u].filter((w) => fwd(w, u)), outs = out[u].filter((v) => fwd(u, v));
    if (!ins.length && outs.length) L[u] = Math.max(0, Math.min(...outs.map((v) => L[v])) - 1);
  }
  const long = new Set();
  edges.forEach((e) => {
    const a = idx.get(e.from), b = idx.get(e.to);
    if (a == null || b == null || a === b) return;
    const d = L[b] - L[a];
    if (d >= span || -d >= backSpan) long.add(e.id);
  });
  return long;
}

// an arrow drawn against the flow by more than LONG_BACK columns (or rows) where the boxes are now: one that crosses
// where a wide function folds into rows, or between boxes moved by hand. a, b: { x, y, w, h } of its two ends; pitch:
// a column's width (a row's height, top to bottom) with its gap.
export function drawnLong(a, b, vert, pitch) {
  return vert ? b.y + b.h <= a.y - LONG_BACK * pitch : b.x + b.w <= a.x - LONG_BACK * pitch;
}
