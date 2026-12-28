/* Dragging something to another place in its list (0.38.0): one way for every list that has a grip (Edit's pins and
   steps, Home's functions). Started from a pointerdown on the grip; the one pointed at is marked .tdropb or .tdropa
   (let go now, it lands before or after it) and the one held .tdrag. Nothing moves until it is let go.

   o: { host: what is dragged,
        all(): everything it may go beside, in order,
        drop(over, after): let go there (over: one of all(), never host),
        across(): do they run across before down (a grid)? Then the side pointed at counts, not the half above or below,
        near: how far outside one still counts as on it (px), for the gaps of a grid,
        pane: what scrolls when the pointer is held near its top or bottom, frame(fn): run fn at the next frame }

   What is held and where it would land stay marked when the list is drawn again under the pointer.
   A press that never moved is a click, and is left to be one; the click a browser sends after a drag is swallowed. */
const EDGE = 56, STEP = 12, MOVED = 4;

// the one of `rects` the point is on (or nearest to, within `near`), and whether it is past its middle:
// { i, after } or null. Rects as getBoundingClientRect gives them; `skip`: the one held
export function dropAt(rects, x, y, { skip = -1, near = 0, across = false } = {}) {
  let best = -1, far = Infinity;
  rects.forEach((r, i) => {
    if (i === skip) return;
    const dx = across ? Math.max(r.left - x, 0, x - r.right) : 0, dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy);
    if (d <= near && d < far) { best = i; far = d; }
  });
  // (over the one held itself: nowhere to go)
  if (best >= 0 && far > 0 && skip >= 0) { const h = rects[skip]; if (x >= h.left && x <= h.right && y >= h.top && y <= h.bottom) return null; }
  if (best < 0) return null;
  const r = rects[best];
  return { i: best, after: across ? x > r.left + r.width / 2 : y > r.top + r.height / 2 };
}

// a list with one of its things put before or after another: a copy (the same list when it can't be)
export function movedTo(list, what, over, after) {
  if (what === over || !list.includes(what) || !list.includes(over)) return list;
  const out = list.filter((x) => x !== what);
  out.splice(out.indexOf(over) + (after ? 1 : 0), 0, what);
  return out;
}

export function dragPlace(e, grip, o) {
  if (e.button || !o.host) return;
  e.preventDefault();
  const at = { x: e.clientX, y: e.clientY }, from = { x: e.clientX, y: e.clientY };
  let hit = null, moved = false, live = true;
  const clear = () => o.all().forEach((x) => x.classList.remove('tdropa', 'tdropb'));
  const look = () => {
    clear();
    const all = o.all(), d = dropAt(all.map((x) => x.getBoundingClientRect()), at.x, at.y, { skip: all.indexOf(o.host), near: o.near || 0, across: !!(o.across && o.across()) });
    hit = d && { over: all[d.i], after: d.after };
    if (hit) hit.over.classList.add(hit.after ? 'tdropa' : 'tdropb');
  };
  // (0.39.0b10) the list drawn again meanwhile (a late answer, a state) has the classes of its new HTML: the marks are put back. They were
  // gone until the pointer moved again
  const paint = () => {
    const has = (x, c) => { if (!x.classList.contains(c)) x.classList.add(c); };
    has(o.host, 'tdrag');
    if (hit) has(hit.over, hit.after ? 'tdropa' : 'tdropb');
  };
  // held near the pane's top or bottom, it scrolls, and what is under the pointer changes with it
  const scroll = () => {
    if (!live || !o.pane) return;
    if (moved) paint();
    const r = o.pane.getBoundingClientRect(), by = at.y < r.top + EDGE ? -STEP : at.y > r.bottom - EDGE ? STEP : 0;
    if (moved && by) { const was = o.pane.scrollTop; o.pane.scrollTop += by; if (o.pane.scrollTop !== was) look(); }
    o.frame(scroll);
  };
  const move = (ev) => {
    at.x = ev.clientX; at.y = ev.clientY;
    if (!moved && Math.hypot(at.x - from.x, at.y - from.y) < MOVED) return;
    if (!moved) { moved = true; o.host.classList.add('tdrag'); }
    look();
  };
  const end = (ev) => {
    live = false;
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
    o.host.classList.remove('tdrag'); clear();
    if (!moved) return;
    const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };
    grip.addEventListener('click', swallow, { capture: true, once: true });
    if (o.frame) o.frame(() => grip.removeEventListener('click', swallow, true));
    if (hit && ev.type === 'pointerup') o.drop(hit.over, hit.after);
  };
  try { grip.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that's gone: the drag ends at once */ }
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  if (o.pane) o.frame(scroll);
}
