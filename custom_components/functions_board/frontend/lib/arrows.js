// How arrows look and what they say (0.39.0), for every picture that has them: a function's board (ui/drawing.js) and the map of
// functions (ui/map.js). Where they run is geometry.js's and laywork.js's. Pure: text out, nothing of the board's class.
//
// The rules: a trigger is orange, thick, with a dot where it leaves; an action blue; a call green; what is only asked about gray and
// dashed. Corners are square and rounded off, a crossing is hopped, one line that splits has a dot there, a run that goes back
// (right to left) carries its arrowhead along the way, and one arrow for many is thicker, with its count.
import { edgeGeom, HOP, portYs, PROTO, roundPath } from './geometry.js';
import { esc } from './constants.js';

const END = { trigger: 'trig', action: 'act', call: 'call' };
// one arrow's classes and ends. ids: what its picture's markers are named after (markersOf)
export function arrowLook(e, { hi = false, focus = false, live = false, sel = false, many = false, loop = !!e.loop, prob = !!e.prob, ids = 'fb-' } = {}) {
  const color = PROTO().color, cls = ['e', 'role-' + e.role];
  if (many) cls.push('bdl');
  if (loop) cls.push('loop');
  if (prob) cls.push('prob');
  if (focus) cls.push(hi ? 'hi' : 'dim');
  if (live) cls.push('live');
  if (sel) cls.push('esel');
  const end = color ? (live ? 'hi' : END[e.role] || (hi ? 'hi' : 'n')) : live ? 'blue' : e.loop ? 'amber' : hi ? 'hi' : 'n';
  const start = e.role === 'trigger' ? ` marker-start="url(#${ids}${color && !live ? 'dottrig' : hi ? 'dothi' : 'dot'})"` : '';
  return { cls: cls.join(' '), ends: ` marker-end="url(#${ids}${end})"${start}` };
}
// a picture's own markers (two pictures on one page never share a name: one of them may not be showing)
export const markersOf = (defs, ids) => defs.replace(/id="fb-/g, `id="${ids}`);

// the routes as lines: each arrow's path and its middle, kept on it (g.gm)
export function shapeRoutes(geo, r) { geo.forEach((g, i) => { const rp = roundPath(r.routes[i], r.hops[i]); g.gm = { d: rp.d, mx: rp.mid[0], my: rp.mid[1] }; }); }
// ... or curved, for who likes that better
export function shapeCurved(geo, wayOf, boxes) { geo.forEach((g) => { const way = wayOf(g.e, g.s); g.gm = edgeGeom(g.a, g.b, { sides: g.s, fa: g.fa, fb: g.fb, way, boxes: way ? null : boxes }); }); }

// each arrow's direction, on runs that go back (right to left). litOf(e): lit, or null when nothing is picked
export function backMarks(geo, r, litOf) {
  const out = [];
  geo.forEach((g, i) => {
    const pts = r.routes[i], lit = litOf(g.e), hp = r.hops[i] || new Map();
    for (let j = 1; j < pts.length; j++) {
      const u = pts[j - 1], v = pts[j], len = u[0] - v[0];
      if (Math.abs(u[1] - v[1]) > 0.5 || len < 70) continue;
      const n = Math.max(1, Math.floor(len / 320));
      for (let q = 1; q <= n; q++) {
        let x = u[0] - (len * q) / (n + 1);
        // (not on a hop)
        (hp.get(j) || []).forEach(([h0, h1]) => { if (x > Math.min(h0, h1) - HOP - 6 && x < Math.max(h0, h1) + HOP + 6) x = Math.min(h0, h1) - HOP - 8; });
        out.push(`<path class="chev role-${esc(g.e.role)}${lit === false ? ' dim' : ''}" d="M${x - 4},${u[1]} L${x + 4},${u[1] - 4.5} L${x + 4},${u[1] + 4.5} z"></path>`);
      }
    }
  });
  return out.join('');
}
// where a shared line splits, and where an arrow leaves it: a plain dot (joined here, not crossing). A bus's dots light with it, a
// branch's with its arrow
export function splitDots(geo, r, litOf) {
  return r.dots.map((dt) => {
    const lit = dt.tag == null ? geo.some((g, i) => (r.owners[i] || []).includes(dt.own) && litOf(g.e) !== false) : litOf(geo[dt.ri].e) !== false;
    return `<circle class="jd split role-${esc(dt.role)}${lit ? '' : ' dim'}" cx="${dt.x}" cy="${dt.y}" r="${dt.tag == null ? 3.6 : 3.2}"></circle>`;
  }).join('');
}
// one arrow for many: how many, by its end (route: its points; at: which end; tp: a point as it is drawn)
export function countMark(route, atStart, n, dim, tp) {
  const end = atStart ? route[0] : route[route.length - 1], near = atStart ? route[1] : route[route.length - 2], dir = near && near[0] < end[0] ? -1 : 1, [cx, cy] = tp(end[0] + dir * 14, end[1] - 7);
  return `<text class="bcount${dim ? ' dim' : ''}" x="${cx}" y="${cy}" text-anchor="middle">${n}</text>`;
}
// the points on a box arrows leave from (right, or the bottom edge) and enter by (left, or the top)
export function portMarks(w, h, vert) {
  if (!PROTO().ortho) return '';
  const at = vert ? 'left' : 'top';
  return portYs(vert ? w : h).map((y) => `<span class="port pl" data-y="${y - 4}" style="${at}:${y - 4}px"></span><span class="port pr" data-y="${y - 4}" style="${at}:${y - 4}px"></span>`).join('');
}
// an arrow of a kind, for a key
export const keyLine = (role) => `<svg width="38" height="10"><path class="${role}" d="M4,5 L30,5"></path><path class="ah ${role}" d="M30,1 L37,5 L30,9 z"></path>${role === 'role-trigger' ? '<circle class="ah trig" cx="4" cy="5" r="3.5"></circle>' : ''}</svg>`;
