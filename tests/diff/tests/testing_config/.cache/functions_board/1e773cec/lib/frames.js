// Frames and Arrange (0.23.1): which frame each box belongs to, laying out a frame's boxes inside it, and keeping
// what's laid out outside the frames clear of them. Pure functions: positions in, positions out.

// room inside a frame: its title bar on top, and a margin on the other sides
export const FRAME_PAD = { top: 56, side: 28, bottom: 28 };
// space kept between a frame and what's laid out around it
export const FRAME_GAP = 80;

const area = (f) => f.w * f.h;

// which frame each box belongs to: its centre inside the frame; inside two (one within another), the smaller.
// boxes: [{ k, x, y, w, h }]; frames: [{ id, x, y, w, h }]. Returns Map(frame id -> [keys]) for every frame.
export function frameMembers(frames, boxes) {
  const out = new Map(frames.map((f) => [f.id, []]));
  const bySize = frames.slice().sort((a, b) => area(a) - area(b));
  boxes.forEach((b) => {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const f = bySize.find((g) => cx >= g.x && cx <= g.x + g.w && cy >= g.y && cy <= g.y + g.h);
    if (f) out.get(f.id).push(b.k);
  });
  return out;
}

// the extent of laid-out boxes: auto is Map(key -> { x, y }), size(key) -> { w, h }
export function extent(keys, auto, size) {
  if (!keys.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  keys.forEach((k) => {
    const p = auto.get(k), s = size(k);
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + s.w); y1 = Math.max(y1, p.y + s.h);
  });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// a frame's boxes laid out inside it: the layout moved to the frame's top left (inside its padding), and the frame
// made big enough to hold it (never smaller than it was). Returns { pos: Map(key -> [x, y]), w, h }.
export function fitInFrame(f, keys, auto, size, pad = FRAME_PAD) {
  const pos = new Map();
  if (!keys.length) return { pos, w: f.w, h: f.h };
  const e = extent(keys, auto, size);
  keys.forEach((k) => {
    const p = auto.get(k);
    pos.set(k, [Math.round(f.x + pad.side + p.x - e.x), Math.round(f.y + pad.top + p.y - e.y)]);
  });
  return { pos, w: Math.max(f.w, Math.round(e.w + 2 * pad.side)), h: Math.max(f.h, Math.round(e.h + pad.top + pad.bottom)) };
}

const hits = (a, b, gap) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;

// where a block laid out on its own goes so it overlaps no obstacle (frames, boxes that stay): where it is if it's
// clear; otherwise to the left of all of them, above them or below them, whichever keeps the whole closest to a
// landscape screen (wide:high about 1.7). Returns the shift [dx, dy].
export function clearOf(block, obstacles, gap = FRAME_GAP) {
  if (!block.w || !obstacles.length || !obstacles.some((o) => hits(block, o, gap))) return [0, 0];
  const O = obstacles.reduce((a, o) => ({ x0: Math.min(a.x0, o.x), y0: Math.min(a.y0, o.y), x1: Math.max(a.x1, o.x + o.w), y1: Math.max(a.y1, o.y + o.h) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const tries = [
    [O.x0 - gap - block.w - block.x, O.y0 - block.y],  // to the left
    [O.x0 - block.x, O.y1 + gap - block.y],            // below
    [O.x0 - block.x, O.y0 - gap - block.h - block.y],  // above
  ];
  const shape = ([dx, dy]) => {
    const x0 = Math.min(O.x0, block.x + dx), y0 = Math.min(O.y0, block.y + dy);
    const x1 = Math.max(O.x1, block.x + dx + block.w), y1 = Math.max(O.y1, block.y + dy + block.h);
    return Math.abs(Math.log((x1 - x0) / Math.max(1, y1 - y0) / 1.7));
  };
  return tries.sort((p, q) => shape(p) - shape(q))[0].map(Math.round);
}
