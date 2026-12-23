// Layout and routing as jobs (0.37.0, the rebuild's fifth phase): the two slow parts of a big function's board, the
// automatic layout (layered) and the arrows' routes (orthoAll), with what they need as plain data, so that the same
// work can be done here or in a worker and kept by what it was computed from. Pure: nothing of the board's class.
//
//   layPack(...)  → a job (plain data)      layRun(job)   → its result (plain data)     layUnpack(res) → what layered gives
//   routePack(...) → a job                  routeRun(job) → its result                   routeApply(geo, res) → what orthoAll gives
//
// A job's text (jobKey) is what its result is kept by: the same boxes, arrows, sizes and switches give the same
// layout, so a function opened again, or drawn again with nothing moved, is not worked out twice.
import { CURVED, PROTO, orthoAll, setCurved, setStyle } from './geometry.js';
import { layered } from './wiring.js';

// from how many boxes and arrows together a layout is handed to the worker (about a tenth of a second here), and
// from how many arrows their routes are
export const LAY_ASYNC = 120;
export const ROUTE_ASYNC = 200;
export const layBig = (job) => !!job && job.keys.length + job.edges.length >= LAY_ASYNC;
export const routeBig = (job) => !!job && job.geo.length >= ROUTE_ASYNC;
export const jobKey = (job) => JSON.stringify(job);

// the switches both read from the page (curved arrows, a test's style overrides): they go with the job
const switches = () => { const p = PROTO(); return { curved: CURVED, style: { color: p.color, ortho: p.ortho, align: p.align, bands: p.bands, pack: p.pack } }; };
// run with a job's switches, and put this side's own back (here and in the worker alike)
function withSwitches(job, fn) {
  const was = CURVED;
  setCurved(job.curved); setStyle(job.style);
  try { return fn(); } finally { setCurved(was); setStyle(null); }
}

// ---- the automatic layout
// keys, edges, size(k) → { w, h }, kindOf(k) → the heading a box is laid out under, vert: as layered takes them
export function layPack(keys, edges, size, kindOf, vert) {
  return Object.assign({
    keys: keys.slice(),
    edges: edges.map((e) => { const o = { id: e.id, from: e.from, to: e.to, role: e.role }; if (e.svcs !== undefined) o.svcs = e.svcs; return o; }),
    sizes: keys.map((k) => { const s = size(k); return [s.w, s.h]; }),
    kinds: keys.map((k) => (kindOf ? kindOf(k) || '' : '')),
    vert: !!vert,
  }, switches());
}
export function layRun(job) {
  const at = new Map(job.keys.map((k, i) => [k, i])), sizes = job.sizes.map(([w, h]) => ({ w, h }));
  const res = withSwitches(job, () => layered(job.keys, job.edges, (k) => sizes[at.get(k)], (k) => job.kinds[at.get(k)] || '', job.vert));
  // (the result is a Map with what else the layout found on it: the arrows' waypoints, the columns, the headings)
  const more = {};
  Object.keys(res).forEach((p) => { more[p] = res[p] instanceof Map ? { map: [...res[p]] } : { val: res[p] }; });
  return { pos: [...res], more };
}
export function layUnpack(r) {
  const res = new Map(r.pos);
  Object.keys(r.more || {}).forEach((p) => { const v = r.more[p]; res[p] = v.map ? new Map(v.map) : v.val; });
  return res;
}

// ---- the arrows' routes
// geo: from arrowGeo (each { e, a, b, s, fa, fb }, a and b the boxes themselves); wayOf(e): the waypoints the layout
// left for an arrow between two boxes still where it put them (used when the arrow goes right side to left side);
// boxes: every box an arrow must go around. Boxes keep being the same object wherever they're named (the router tells
// an arrow's own ends from the boxes in its way by that).
export function routePack(geo, wayOf, boxes) {
  const ids = new Map(), list = [];
  const slim = (b) => { if (!ids.has(b)) { ids.set(b, list.length); list.push([b.x, b.y, b.w, b.h]); } return ids.get(b); };
  const around = boxes.map(slim);
  return Object.assign({
    geo: geo.map((g) => ({ e: { id: g.e.id, from: g.e.from, to: g.e.to, role: g.e.role }, a: slim(g.a), b: slim(g.b), s: [g.s[0], g.s[1]], fa: g.fa, fb: g.fb, way: wayOf(g.e) || null })),
    boxes: list, around,
  }, switches());
}
export function routeRun(job) {
  const boxes = job.boxes.map(([x, y, w, h]) => ({ x, y, w, h }));
  const geo = job.geo.map((g) => ({ e: g.e, a: boxes[g.a], b: boxes[g.b], s: [g.s[0], g.s[1]], fa: g.fa, fb: g.fb })), way = new Map(geo.map((g, i) => [g.e, job.geo[i].way]));
  const r = withSwitches(job, () => orthoAll(geo, (e, sd) => (sd[0] === 'r' && sd[1] === 'l' && way.get(e)) || null, job.around.map((i) => boxes[i])));
  return { routes: r.routes, owners: r.owners, hops: r.hops.map((m) => [...m]), dots: r.dots, tags: [...r.tags], ends: geo.map((g) => [g.s[0], g.s[1], g.fa, g.fb]) };
}
// the result on the page's own geo (the router may turn an arrow's ends and spread them again), as orthoAll leaves it
export function routeApply(geo, r) {
  geo.forEach((g, i) => { const [s0, s1, fa, fb] = r.ends[i]; g.s = [s0, s1]; g.fa = fa; g.fb = fb; });
  return { routes: r.routes, owners: r.owners, dots: r.dots, tags: new Map(r.tags), hops: r.hops.map((m) => new Map(m)) };
}

// ---- results kept by their job's text, the least lately used let go
export class JobCache {
  constructor(max = 8) { this.max = max; this._m = new Map(); }
  has(key) { return this._m.has(key); }
  get(key) {
    if (!this._m.has(key)) return undefined;
    const v = this._m.get(key);
    this._m.delete(key); this._m.set(key, v);
    return v;
  }
  set(key, v) {
    this._m.delete(key); this._m.set(key, v);
    while (this._m.size > this.max) this._m.delete(this._m.keys().next().value);
    return v;
  }
  clear() { this._m.clear(); }
  get size() { return this._m.size; }
}
