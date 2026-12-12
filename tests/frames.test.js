// Frames and Arrange (0.23.1, lib/frames.js): which frame a box belongs to, laying out a frame's boxes inside it,
// keeping what's laid out outside clear of the frames.
const { frameMembers, fitInFrame, clearOf, extent, FRAME_PAD, FRAME_GAP } = require('./lib/board-lib');
const { check } = require('./lib/check');

const box = (k, x, y, w = 200, h = 60) => ({ k, x, y, w, h });
const size = () => ({ w: 200, h: 60 });

// ---- membership
{
  const big = { id: 'big', x: 0, y: 0, w: 1000, h: 800 }, small = { id: 'small', x: 100, y: 100, w: 400, h: 300 };
  const m = frameMembers([big, small], [box('a', 150, 150), box('b', 700, 500), box('c', 1200, 100), box('d', 950, 760)]);
  check('frameMembers: a box goes to the frame its centre is in', m.get('big').includes('b') && !m.get('big').includes('c'), [...m]);
  check('... inside two, the smaller one (a frame within a frame)', m.get('small').join() === 'a' && !m.get('big').includes('a'), [...m]);
  check('... its centre decides, not its corner', !m.get('big').includes('d') && !m.get('small').includes('d'), [...m]);
  check('... every frame is there, with or without boxes', frameMembers([{ id: 'e', x: 0, y: 0, w: 10, h: 10 }], []).get('e').length === 0, null);
}

// ---- laying out inside a frame
{
  const f = { id: 'f', x: 500, y: 300, w: 300, h: 200 };
  const auto = new Map([['a', { x: -40, y: 10 }], ['b', { x: 260, y: 10 }], ['c', { x: 260, y: 110 }]]);
  const r = fitInFrame(f, ['a', 'b', 'c'], auto, size);
  const [ax, ay] = r.pos.get('a'), [bx] = r.pos.get('b');
  check('fitInFrame: the layout starts at the frame\'s top left, inside its padding', ax === f.x + FRAME_PAD.side && ay === f.y + FRAME_PAD.top, [...r.pos]);
  check('... and keeps its shape', bx - ax === 300, [...r.pos]);
  const e = extent(['a', 'b', 'c'], auto, size);
  check('... the frame grows to hold it all', r.w === e.w + 2 * FRAME_PAD.side && r.h === e.h + FRAME_PAD.top + FRAME_PAD.bottom, r);
  const roomy = fitInFrame({ id: 'g', x: 0, y: 0, w: 2000, h: 1500 }, ['a'], auto, size);
  check('... and never shrinks', roomy.w === 2000 && roomy.h === 1500, roomy);
  const every = [...r.pos].every(([, [x, y]]) => x >= f.x && y >= f.y && x + 200 <= f.x + r.w && y + 60 <= f.y + r.h);
  check('... every box ends up inside the frame', every, [...r.pos]);
}

// ---- clear of the frames
{
  const frames = [{ x: 0, y: 0, w: 600, h: 400 }];
  check('clearOf: a block already clear stays where it is', clearOf({ x: 900, y: 0, w: 300, h: 200 }, frames).join() === '0,0', null);
  const block = { x: 100, y: 100, w: 500, h: 300 }, [dx, dy] = clearOf(block, frames);
  const moved = { x: block.x + dx, y: block.y + dy, w: block.w, h: block.h };
  const overlap = moved.x < 600 + FRAME_GAP && moved.x + moved.w + FRAME_GAP > 0 && moved.y < 400 + FRAME_GAP && moved.y + moved.h + FRAME_GAP > 0;
  check('clearOf: one over a frame is moved clear of it, with room between', (dx || dy) && !overlap, { dx, dy, moved });
  check('... nothing to keep clear of: it stays', clearOf(block, []).join() === '0,0', null);
}
