import { HOLD_MS, P, T } from '../lib/index.js';

export const viewPart = {
    /* ======================================================================================================
       part: view: the canvas moved, pointed at and typed at: pan, zoom, fit, a box brought into sight, everything a pointer does
       on the board (select, drag, resize, pinch), its shortcuts, and moving from box to box along the arrows.
       ====================================================================================================== */
    _centerOn(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      // the middle of the part of the board the drawer leaves visible
      const r = this._$.vp.getBoundingClientRect(), v = this._view;
      v.x = this._openWidth() / 2 - (n.x + n.w / 2) * v.k; v.y = Math.min(r.height, this._openHeight()) / 2 - (n.y + n.h / 2) * v.k;
      this._applyView();
    },

    /* ---------- view ---------- */
    _applyView() {
      const v = this._view;
      this._$.world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
      this._$.vp.style.backgroundSize = `${22 * v.k}px ${22 * v.k}px`;
      this._$.vp.style.backgroundPosition = `${v.x}px ${v.y}px`;
      this._positionNodebar();
      this._positionFrame();
    },
    _saveView() {
      this._clock.after('view', 800, () => {
        if (!this._model) return;
        const u = this._data.ui;
        (u.views = u.views || {})[this._viewKey(this._model.label)] = { x: Math.round(this._view.x), y: Math.round(this._view.y), k: +this._view.k.toFixed(3) };
        this._save();
      });
    },
    _zoomAt(cx, cy, f) {
      const r = this._$.vp.getBoundingClientRect(), v = this._view;
      const k = Math.min(2.5, Math.max(0.15, v.k * f)), px = cx - r.left, py = cy - r.top, s = k / v.k;
      v.x = px - (px - v.x) * s; v.y = py - (py - v.y) * s; v.k = k;
      this._fitNext = null;
      this._applyView();
      this._saveView();
    },
    _zoomCenter(f) { const r = this._$.vp.getBoundingClientRect(); this._zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); },
    _center() {
      const r = this._$.vp.getBoundingClientRect(), v = this._view;
      return { x: (r.width / 2 - v.x) / v.k, y: (r.height / 2 - v.y) / v.k };
    },
    // Fit cycles when a system is too wide to read whole: the readable fit (60% or more), then everything (down to 25%)
    _fitPress() { this._fit({ all: this._fitNext === 'all' }); },
    _fit(opt = {}, tries = 0) {
      const m = this._model;
      if (!m || !this.isConnected) return;
      const r = this._$.vp.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) { if (tries < 20) this._clock.after('fit', 250, () => this._fit(opt, tries + 1)); return; }
      const L = this._layout(m.label), vis = this._visibleKeys();
      const boxes = [...vis].map((k) => m.nodes.get(k)).map((n) => [n.x, n.y, n.x + n.w, n.y + n.h])
        .concat(L.frames.map((f) => [f.x, f.y, f.x + f.w, f.y + f.h]))
        .concat(L.notes.map((n) => [n.x, n.y, n.x + (n.w || 240), n.y + 120]));
      if (!boxes.length) { this._view = { x: 40, y: 40, k: 1 }; this._applyView(); return; }
      const pad = 60;
      // the open Key covers the board's left side: the function is fitted in what's left
      const lg = this._$.legend.querySelector('.lg') ? this._$.legend.getBoundingClientRect() : null;
      const lw = lg && !this._compact ? Math.max(0, lg.right - r.left) : 0;
      // (0.39.0b7) and so does a panel beside it: what it leaves
      const W = (this._compact ? r.width : Math.min(r.width, this._openWidth())) - lw;
      const bbox = (bs) => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
      let [x0, y0, x1, y1] = bbox(boxes);
      const tooBig = (b) => (b[2] - b[0]) * 0.6 > W - pad * 2 || (b[3] - b[1]) * 0.6 > r.height - pad * 2;
      const whole = [x0, y0, x1, y1];
      if (!opt.all && vis.size && tooBig(whole)) {
        // too big to show whole at a readable zoom: frame the boxes themselves rather than far-off frames and notes
        [x0, y0, x1, y1] = bbox(boxes.slice(0, vis.size));
      }
      const kf = Math.min((W - pad * 2) / Math.max(1, x1 - x0), (r.height - pad * 2) / Math.max(1, y1 - y0));
      // (0.39.0b7: a function that is whole at half size is shown whole, not cut off at the edge for a tenth more)
      const k = Math.min(1.2, Math.max(opt.all ? 0.25 : kf >= 0.5 ? 0.5 : 0.6, kf));
      // what the next press does: show everything when this fit cut something off, else the readable fit again
      this._fitNext = !opt.all && kf < 0.5 && tooBig(whole) ? 'all' : null;
      const fb = this._$.vp.querySelector('[data-act="fit"]');
      if (fb) fb.title = this._fitNext === 'all' ? T('zoom_out_to_show_everything') : opt.all ? T('back_to_a_readable_size') : T('fit_everything');
      if (opt.all) this._fitNext = 'readable';
      const x = lw + ((x1 - x0) * k <= W - pad * 2 ? (W - (x1 - x0) * k) / 2 - x0 * k : pad - x0 * k);
      const y = (y1 - y0) * k <= r.height - pad * 2 ? (r.height - (y1 - y0) * k) / 2 - y0 * k : pad - y0 * k;
      this._view = { k, x, y };
      this._applyView();
      this._saveView();
    },
    // (0.39.0b7) a panel beside the board (a lens's, the function's) leaves less of it: the function is brought into what is
    // left, whole when it is still readable, else from its start, or moved aside by half of what is covered. (0.39.0b10) A box's own
    // panel: the box and what it is joined to (_selRoom). Closed again, the board is as it was, unless it was moved meanwhile: then it
    // is the person's. Asked at every draw of the panel, and answered only when the room, or the box, has changed.
    // due: a box's panel moves the board a moment after it opens, so the second press of a double one still finds its box
    _viewRoom(due) {
      const vp = this._$.vp, m = this._model, beside = !!m && !this._compact && !this._page && !this._olOn() && !!this._dw.state && !this._inspFull(), box = beside ? this._inspKey() : null;
      const W = beside ? this._openWidth() : vp.clientWidth, was = this._room, key = beside ? [m.label, W, box || ''].join('|') : '', z = vp.querySelector('.zoom'), zr = beside ? 12 + vp.clientWidth - W + 'px' : '';
      // (its own buttons stay beside the panel too: they were under it)
      if (z && z.style.right !== zr) z.style.right = zr;
      if (key === (was ? was.key : '')) return;
      if (box && !due) { this._clock.after('sel-room', 320, () => this._viewRoom(true)); return; }
      const v = this._view, still = !!was && was.label === (m && m.label) && ['k', 'x', 'y'].every((c) => was.to[c] === v[c]), from = still ? was.from : Object.assign({}, v);
      this._room = null;
      let to = from;
      if (beside && W >= 320) {
        if (box) to = this._selRoom(box, v, W);
        else {
          const ns = [...this._visibleKeys()].map((k) => m.nodes.get(k)).filter(Boolean);
          const x0 = Math.min(...ns.map((n) => n.x)), x1 = Math.max(...ns.map((n) => n.x + n.w)), pad = 24;
          if (ns.length && x1 * from.k + from.x > W - pad) {
            // (no smaller than can be read, half size (0.39.0b8: it went to 40%): then its start, if that was in sight, else what
            // was in the middle)
            const kf = (W - pad * 2) / Math.max(1, x1 - x0), k = Math.min(from.k, Math.max(0.5, kf)), mid = vp.clientHeight / 2, y = mid - ((mid - from.y) / from.k) * k;
            to = kf >= k ? { k, x: (W - (x1 - x0) * k) / 2 - x0 * k, y } : x0 * from.k + from.x >= 0 ? { k, x: pad - x0 * k, y } : { k: from.k, x: from.x - (vp.clientWidth - W) / 2, y: from.y };
          }
        }
        this._room = { key, label: m.label, from, to: Object.assign({}, to) };
      }
      if (!still && !beside) return;
      this._view = Object.assign({}, to);
      this._applyView();
    },
    // (0.39.0b10) a box and those an arrow joins it to, as far as they are on the board: [box, ...]
    _selNear(key) {
      const m = this._model, vis = this._visibleKeys(), n = m && m.nodes.get(key);
      if (!n || !vis.has(key)) return [];
      return [n, ...[...new Set(m.edges.flatMap((e) => (e.from === key ? [e.to] : e.to === key ? [e.from] : [])))].filter((k) => k !== key && vis.has(k)).map((k) => m.nodes.get(k)).filter(Boolean)];
    },
    // the view in which they are in the room W leaves, from the view v: v itself where they are in sight already, else moved, and drawn
    // smaller, no further than that takes. The nearest first, and no more of them than can be read together (half size): the box is always
    // there. max: nearer than v too, up to that, and in the middle
    _selRoom(key, v, W, max) {
      const near = this._selNear(key), n = near.shift(), H = this._$.vp.clientHeight - 60, pad = 24, most = max || v.k;
      if (!n) return v;
      const add = (b, x) => [Math.min(b[0], x.x), Math.min(b[1], x.y), Math.max(b[2], x.x + x.w), Math.max(b[3], x.y + x.h)], fit = (b) => Math.min((W - pad * 2) / Math.max(1, b[2] - b[0]), (H - pad * 2) / Math.max(1, b[3] - b[1]));
      const far = (x) => Math.hypot(x.x + x.w / 2 - n.x - n.w / 2, x.y + x.h / 2 - n.y - n.h / 2);
      const b = near.sort((p, q) => far(p) - far(q)).reduce((c, x) => { const w = add(c, x); return fit(w) >= Math.min(most, 0.5) ? w : c; }, [n.x, n.y, n.x + n.w, n.y + n.h]);
      if (!max && b[0] * v.k + v.x >= 8 && b[1] * v.k + v.y >= 8 && b[2] * v.k + v.x <= W - 8 && b[3] * v.k + v.y <= H - 8) return v;
      const k = Math.min(most, fit(b));
      const at = (lo, hi, off, room) => { const mid = (lo + hi) / 2, o = max ? room / 2 - mid * k : mid * v.k + off - mid * k; return Math.max(Math.min(o, room - pad - hi * k), pad - lo * k); };
      return { k, x: at(b[0], b[2], v.x, W), y: at(b[1], b[3], v.y, H) };
    },
    // Fit selection: the same as large as the room allows. Asked for, so it is the person's view from here on
    _fitSel() {
      if (!this._sel || !this._selNear(this._sel).length) return;
      this._view = Object.assign({}, this._selRoom(this._sel, this._view, this._openWidth(), 1.2));
      this._applyView();
      this._saveView();
    },
    _onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // the list is no canvas: nothing in it pans, drags or draws an arrow
      if (e.target.closest('.outline')) return;
      // drawing an arrow (7.5): from the handle by dragging, or by clicking the other box
      if (e.target.closest('.lh') && this._sel) {
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this._listen(true);
        this._startLink(this._sel, true);
        if (this._linking) { this._linking.sx = e.clientX; this._linking.sy = e.clientY; }
        return;
      }
      // or from one of a box's points: from a right-hand one out of the box, from a left-hand one into it
      const port = !this._linking && e.target.closest('.port');
      if (port) {
        const key = port.closest('.node').dataset.key;
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this._listen(true);
        this._startLink(key, true, port.classList.contains('pl'));
        if (this._linking) { this._linking.sx = e.clientX; this._linking.sy = e.clientY; this._linking.port = true; return; }
        // (a box no arrow can start from: its point is part of the box)
      }
      if (this._linking) {
        const node = e.target.closest('.node'), L = this._linking;
        this._endLink();
        if (node && node.dataset.key !== L.from) this._linkDialog(L.rev ? node.dataset.key : L.from, L.rev ? L.from : node.dataset.key);
        return;
      }
      // selected frame's resize handles and drag bar (0.23.0): above .nodes in .vp; handled before the button/bar skip
      const fh = e.target.closest('.fh');
      if (fh && this._model && !this._ver) {
        const L = this._layout(this._model.label), f = L.frames.find((x) => x.id === fh.dataset.fid);
        const fel = f && this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
        if (f && fel) {
          this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          this._listen(true);
          this._drag = { type: 'resize', dir: fh.dataset.dir || 'se', sx: e.clientX, sy: e.clientY, moved: false, f, el: fel, ox: f.x, oy: f.y, ow: f.w, oh: f.h, before: this._snap(this._model.label) };
          return;
        }
      }
      const fbdrag = e.target.closest('.fbdrag');
      if (fbdrag && this._model && !this._ver) {
        const L = this._layout(this._model.label), f = L.frames.find((x) => x.id === fbdrag.dataset.fid);
        const fel = f && this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
        if (f && fel) {
          this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          this._listen(true);
          const alone = (this._frameAlone && this._selFrame === f.id) || e.altKey;
          this._drag = { type: 'frame', sx: e.clientX, sy: e.clientY, moved: false, f, el: fel, ox: f.x, oy: f.y, alone, items: alone ? [] : this._inFrame(f), before: this._snap(this._model.label) };
          return;
        }
      }
      if (e.target.closest('button, select, input, textarea, .framebar, .edgebar, .zoom, .legend, .toast, .litbar, .flow .ghost, .flow .fnum')) return;
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this._listen(true);
      if (this._pointers.size === 2) {
        this._dropHold(this._drag);
        const [p, q] = [...this._pointers.values()];
        this._drag = { type: 'pinch', d0: Math.hypot(p.x - q.x, p.y - q.y) || 1, v0: Object.assign({}, this._view), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
        return;
      }
      if (this._pointers.size > 2) return;
      const base = { sx: e.clientX, sy: e.clientY, moved: false }, m = this._model, L = m && this._layout(m.label);
      const nodeEl = e.target.closest('.node'), fhead = e.target.closest('.fhead'), nhead = e.target.closest('.nhead');
      // (0.28.0) a tray's heading moves its boxes together
      const bhead = e.target.closest('.bhead');
      if (bhead && m && !this._ver) {
        const t = (this._trays || []).find((x) => x.id === bhead.dataset.bid);
        if (t) {
          const items = t.members.map((k) => ({ n: m.nodes.get(k), el: this._els.get(k) })).filter((it) => it.n).map((it) => Object.assign(it, { ox: it.n.x, oy: it.n.y }));
          this._grab(e, Object.assign(base, { type: 'tray', t, el: bhead.parentElement, items, before: this._snap(m.label) }));
          return;
        }
      }
      if (nodeEl && m) {
        const n = m.nodes.get(nodeEl.dataset.key);
        if (n) { this._grab(e, Object.assign(base, { type: 'node', n, el: nodeEl, ox: n.x, oy: n.y, before: this._snap(m.label) })); return; }
      }
      if (fhead && L && !this._ver) {
        const f = L.frames.find((x) => x.id === fhead.dataset.fid);
        if (f) {
          const alone = (this._frameAlone && this._selFrame === f.id) || e.altKey;
          this._grab(e, Object.assign(base, { type: 'frame', f, el: fhead.parentElement, ox: f.x, oy: f.y, alone, items: alone ? [] : this._inFrame(f), before: this._snap(m.label) }));
          return;
        }
      }
      if (nhead && L) {
        const nt = L.notes.find((x) => x.id === nhead.dataset.nid);
        if (nt) { this._grab(e, Object.assign(base, { type: 'note', nt, el: nhead.parentElement, ox: nt.x, oy: nt.y, before: this._snap(m.label) })); return; }
      }
      const borderFrame = L && !this._ver ? this._frameBorderAt(e) : null;
      this._drag = Object.assign(base, { type: 'pan', ox: this._view.x, oy: this._view.y, borderFrame: borderFrame ? borderFrame.id : null });
    },
    // On a touch screen a box, frame or note moves only after it has been held still for half a second (a phone's
    // long-press). A finger that moves sooner pans the board, so swiping across boxes to look around doesn't drag them.
    _grab(e, d) {
      this._drag = d;
      if (e.pointerType !== 'touch') return;
      d.touch = true; d.wait = true;
      this._clock.after('hold', HOLD_MS, () => this._lift(d));
    },
    // picked up: it shows, and the phone buzzes the way Home Assistant's own buttons make it (0.13.0): its 'haptic'
    // event, which the companion app turns into the phone's buzz, and a browser into a vibration if the person's
    // profile allows it (navigator.vibrate alone does nothing in the app)
    _lift(d) {
      if (!d || this._drag !== d || !d.wait) return;
      this._clock.cancel('hold');
      d.wait = false;
      if (d.el) d.el.classList.add('lifted');
      window.dispatchEvent(new CustomEvent('haptic', { detail: 'medium', bubbles: true, composed: true }));
    },
    _dropHold(d) {
      if (!d) return;
      this._clock.cancel('hold'); d.wait = false;
      if (d.el) d.el.classList.remove('lifted');
    },
    _onMove(e) {
      if (this._pointers.has(e.pointerId)) this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._linking && this._linking.drag) { this._linkMove(e); return; }
      let d = this._drag;
      if (!d) return;
      if (d.type === 'pinch') {
        if (this._pointers.size < 2) return;
        const [p, q] = [...this._pointers.values()];
        this._view = Object.assign({}, d.v0);
        this._zoomAt(d.mx, d.my, Math.hypot(p.x - q.x, p.y - q.y) / d.d0);
        return;
      }
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (d.wait) {
        // a finger can wobble a little while it holds; past that, before the second is up, it's a pan
        if (Math.hypot(dx, dy) < 10) return;
        this._dropHold(d);
        d = this._drag = { type: 'pan', touch: true, sx: d.sx, sy: d.sy, moved: false, ox: this._view.x, oy: this._view.y };
      }
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      const k = this._view.k, mv = (o, x, y) => { o.x = Math.round(x); o.y = Math.round(y); };
      if (d.type === 'pan') { this._view.x = d.ox + dx; this._view.y = d.oy + dy; this._applyView(); return; }
      if (d.type === 'resize') {
        this._applyFrameResize(d.f, d.dir || 'se', d.ox, d.oy, d.ow, d.oh, dx / k, dy / k);
        d.el.style.left = d.f.x + 'px'; d.el.style.top = d.f.y + 'px';
        d.el.style.width = d.f.w + 'px'; d.el.style.height = d.f.h + 'px';
        this._positionFrame();
        return;
      }
      if (d.type === 'note') { mv(d.nt, d.ox + dx / k, d.oy + dy / k); d.el.style.left = d.nt.x + 'px'; d.el.style.top = d.nt.y + 'px'; return; }
      if (d.type === 'node') { mv(d.n, d.ox + dx / k, d.oy + dy / k); d.el.style.left = d.n.x + 'px'; d.el.style.top = d.n.y + 'px'; }
      if (d.type === 'tray') d.items.forEach((it) => { mv(it.n, it.ox + dx / k, it.oy + dy / k); if (it.el) { it.el.style.left = it.n.x + 'px'; it.el.style.top = it.n.y + 'px'; } });
      if (d.type === 'frame') {
        mv(d.f, d.ox + dx / k, d.oy + dy / k);
        d.el.style.left = d.f.x + 'px'; d.el.style.top = d.f.y + 'px';
        d.items.forEach((it) => {
          const o = it.n || it.nt;
          mv(o, it.ox + dx / k, it.oy + dy / k);
          if (it.el) { it.el.style.left = o.x + 'px'; it.el.style.top = o.y + 'px'; }
        });
        this._positionFrame();
        if (!d.items.length) return;
      }
      this._clock.frame('edges', () => { this._drawEdges(); this._positionNodebar(); });
    },
    _onUp(e) {
      this._pointers.delete(e.pointerId);
      if (!this._pointers.size) this._listen(false);
      if (this._linking && this._linking.drag) {
        const L = this._linking, hit = this.shadowRoot.elementFromPoint(e.clientX, e.clientY), node = hit && hit.closest && hit.closest('.node');
        const moved = Math.hypot(e.clientX - (L.sx || e.clientX), e.clientY - (L.sy || e.clientY)) > 6;
        if (node && node.dataset.key !== L.from) { this._endLink(); this._linkDialog(L.rev ? node.dataset.key : L.from, L.rev ? L.from : node.dataset.key); }
        else if (moved) this._endLink();
        // a click or a tap on one of a box's points, not dragged, is on the box: it is small, and right at the box's edge
        else if (L.port) { this._endLink(); this._$.toast.hidden = true; this._select(L.from); this._inspFollow(true); }
        else L.drag = false;  // a click on the handle: now click the other box
        return;
      }
      const d = this._drag;
      if (!d) return;
      if (d.type === 'pinch') { if (this._pointers.size < 2) { this._drag = null; this._saveView(); } return; }
      this._drag = null;
      this._dropHold(d);
      const label = this._model && this._model.label, L = label && this._layout(label);
      if (d.type === 'node') {
        if (!d.moved) { this._select(d.n.key); this._inspFollow(true); }
        else { this._freeze(L); this._nodesOf(L)[d.n.key] = { x: d.n.x, y: d.n.y }; this._save(); this._drawEdges(); this._layoutStep(label, d.before, T('move', { name: d.n.name })); this._secAsk(d.n); }
      } else if (d.type === 'tray') {
        if (d.moved) { this._freeze(L); const N = this._nodesOf(L); d.items.forEach((it) => { N[it.n.key] = { x: it.n.x, y: it.n.y }; }); this._save(); this._drawEdges(); this._layoutStep(label, d.before, P('move_n_boxes', d.items.length)); }
      } else if (d.type === 'pan') {
        if (!d.moved) { if (d.borderFrame) this._selectFrame(d.borderFrame); else { this._select(null); this._clickAway(); this._inspFollow(true); } } else { this._fitNext = null; this._saveView(); }
      } else if (d.type === 'frame') {
        if (d.moved) this._frameDragAt = Date.now();
        if (!d.moved) {
          this._selectFrame(d.f.id);
        } else {
          if (d.items.length) {
            this._freeze(L);
            d.items.forEach((it) => { if (it.n) L.nodes[it.n.key] = { x: it.n.x, y: it.n.y }; });
          }
          this._save();
          if (d.items.length) this._drawEdges();
          this._positionFrame();
          this._layoutStep(label, d.before, T('move_frame'));
          if (this._selFrame !== d.f.id) this._selectFrame(d.f.id);
        }
      } else if ((d.type === 'resize' || d.type === 'note') && d.moved) { this._save(); if (d.type === 'resize') this._positionFrame(); this._layoutStep(label, d.before, d.type === 'resize' ? T('resize_frame') : T('move_note')); }
    },
    _onWheel(e) {
      if (e.target.closest('.outline')) return;
      e.preventDefault();
      this._zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    },
    _onKey(e) {
      const t = e.composedPath()[0];
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
      if (typing) {
        e.stopPropagation();  // keep Home Assistant's single-key shortcuts out of the board's own fields
        if ((e.key === 'Enter' || e.key === 'Escape') && t.classList && t.classList.contains('ftin')) { if (e.key === 'Escape') t._cancel = true; t.blur(); }
        if (e.key === 'Enter' && t.classList && t.classList.contains('search')) e.preventDefault();
        if (t.classList && t.classList.contains('tprename')) { if (e.key === 'Enter') { e.preventDefault(); this._tunePresetOk(); } else if (e.key === 'Escape') this._tunePresetCancel(); }
        if (e.key === 'Enter' && t.classList && t.classList.contains('sbval') && this._sbxOn()) { e.preventDefault(); this._sbxAction('sbx-set', t); }
        if (t.classList && t.classList.contains('palin')) this._palKey(e);
        if (e.key === 'Escape') this._escField(e, t);
        return;
      }
      // a segmented control or tabs (lib/kit.js): the arrow keys move to the next choice and pick it
      if (/^Arrow(Left|Right|Up|Down)$/.test(e.key) && t && t.parentElement && t.parentElement.matches('.fbseg,.fbtabs')) {
        const all = [...t.parentElement.querySelectorAll(':scope > button:not([disabled])')], k = all.indexOf(t);
        const nx = all[(k + (/Left|Up/.test(e.key) ? all.length - 1 : 1)) % all.length];
        if (nx && nx !== t) {
          e.preventDefault(); e.stopPropagation(); nx.focus(); nx.click();
          // a view drawn again whole has a new button for that choice: focus goes to it
          if (!nx.isConnected) { const again = this.shadowRoot.querySelector(`[data-act="${CSS.escape(nx.dataset.act || '')}"][data-v="${CSS.escape(nx.dataset.v || '')}"]`); if (again) again.focus(); }
        }
        return;
      }
      // a folded section's box (0.30.0): Enter or Space selects it, its bar's first button gets the focus
      if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('secbox')) {
        e.preventDefault(); e.stopPropagation();
        this._selectFrame(t.dataset.fid);
        const b = this._$.framebar.querySelector('button');
        if (b) b.focus();
        return;
      }
      e._fbDone = true;
      if (this._model && (this._olKeyOn(e, t) || this._boxKey(e, t))) return;
      this._hotkey(e);
    },
    // (0.39.0b10) Escape in a field of a dialog, which is where the focus is as most of them open: it closes the dialog, as from anywhere else
    // in it (it did nothing). With something typed in that field, out of the field first: one key doesn't throw it away
    _escField(e, t) {
      const m = this._$.modal, typed = /^(INPUT|TEXTAREA)$/.test(t.tagName) && !/^(checkbox|radio|range|button)$/.test(t.type) && t.value !== t.defaultValue;
      if (m.hidden || !m.contains(t)) return;
      e.preventDefault();
      const d = m.querySelector('.dlg');
      if (!typed || !d) { this._closeModal(); return; }
      d.tabIndex = -1;
      d.focus({ preventScroll: true });
    },
    // keys pressed while focus is outside the board (after a click on the canvas, focus is on the page)
    _winKey(e) {
      if (e._fbDone || e.defaultPrevented || !this.isConnected || !this._data || !this._$.board.clientWidth) return;
      const t = e.composedPath()[0];
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      if (e.composedPath().some((x) => x.tagName && /^(HA-DIALOG|HA-MORE-INFO-DIALOG|DIALOG)$/.test(x.tagName))) return;
      this._hotkey(e);
    },
    _hotkey(e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zZy]$/.test(e.key)) {
        if (!this._$.modal.hidden) return;
        e.preventDefault();
        if (e.key === 'y' || e.shiftKey) this._redo(); else this._undo();
        return;
      }
      if (/^[0-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && this._sel && this._$.modal.hidden) {
        // number keys set how many arrows away the highlight reaches; 0 is all (7.1)
        const hl = this._data.ui.hl || {};
        this._setHl({ depth: +e.key, mode: ['chain', 'off'].includes(hl.mode || 'chain') ? 'both' : hl.mode });
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && this._$.modal.hidden) { e.preventDefault(); this._palOpen(); return; }
      if (this._frameKey(e)) return;
      if (e.key === 'Escape') {
        if (this._menuEl) this._closeMenu();
        else if (!this._$.modal.hidden) this._closeModal();
        else if (this._linking) { this._endLink(); this._$.toast.hidden = true; }
        else if (this._selEdge) this._clearEdgeSel();
        else if (this._lit) this._clearLit();
        // an edit being compared: back to the edit
        else if (this._cmpOn()) this._cmpClose();
        // a box's panel is the selection's: Escape lets the box go, and its panel with it
        else if (this._sel && this._inspOn()) { this._select(null); this._inspShow(); }
        else if (this._dw.state) this._closeDrawer();
        else if (this._selFrame) this._selectFrame(null);
        else { this._select(null); this._inspFollow(true); }
      }
    },
    // a box placed out of sight, or under the key, is brought into view
    _showBox(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      const v = this._view, W = this._openWidth(), H = this._openHeight();
      const x = n.x * v.k + v.x, y = n.y * v.k + v.y, w = n.w * v.k, h = n.h * v.k;
      const vr = this._$.vp.getBoundingClientRect(), lr = this._$.legend.getBoundingClientRect();
      const lx = lr.left - vr.left, ly = lr.top - vr.top, under = lr.width && x < lx + lr.width && x + w > lx && y < ly + lr.height && y + h > ly;
      if (x < 8 || y < 8 || x + w > W - 8 || y + h > H - 8 || under) { this._centerOn(key); this._saveView(); }
    },
    _fitK(R) { const a = this._flowArea(); return Math.min((a.W - 2 * a.pad) / Math.max(1, R.x1 - R.x0), (a.H - 2 * a.pad) / Math.max(1, R.y1 - R.y0)); },
    // one box is in the tab order at a time; the arrow keys move between them
    _rove(key) {
      const el = key && this._els.get(key);
      if (!el) return;
      if (this._roveKey && this._roveKey !== key) { const o = this._els.get(this._roveKey); if (o) o.tabIndex = -1; }
      el.tabIndex = 0;
      this._roveKey = key;
    },
    // the box an arrow key leads to: along the arrows for left and right, else the nearest in that direction
    _navFrom(k, dir) {
      const m = this._model, n = m && m.nodes.get(k);
      if (!n) return null;
      const vis = this._visibleKeys(), E = this._visEdges({ all: true }), cx = (o) => o.x + o.w / 2, cy = (o) => o.y + o.h / 2;
      let cand = dir === 'right' ? E.filter((e) => e.from === k).map((e) => e.to) : dir === 'left' ? E.filter((e) => e.to === k).map((e) => e.from) : [];
      const into = this._secInto();
      cand = cand.filter((x) => x !== k && vis.has(x) && !into.has(x));
      if (!cand.length) {
        cand = [...vis].filter((x) => {
          if (into.has(x)) return false;
          const o = m.nodes.get(x);
          return x !== k && (dir === 'right' ? cx(o) > cx(n) + 10 : dir === 'left' ? cx(o) < cx(n) - 10 : dir === 'up' ? cy(o) < cy(n) - 10 : cy(o) > cy(n) + 10);
        });
      }
      const horiz = dir === 'left' || dir === 'right';
      const d = (x) => { const o = m.nodes.get(x), dx = Math.abs(cx(o) - cx(n)), dy = Math.abs(cy(o) - cy(n)); return horiz ? dx + dy * 2 : dy + dx * 2; };
      return cand.sort((a, b) => d(a) - d(b))[0] || null;
    },
    _boxKey(e, t) {
      const k = t && t.classList && t.classList.contains('node') ? t.dataset.key : null;
      if (!k) return false;
      const dirs = { ArrowRight: 'right', ArrowLeft: 'left', ArrowUp: 'up', ArrowDown: 'down' };
      if (dirs[e.key]) {
        e.preventDefault();
        const to = this._navFrom(k, dirs[e.key]);
        if (to) { this._select(to); this._inspFollow(true); this._rove(to); this._showBox(to); const el = this._els.get(to); if (el) el.focus(); }
        return true;
      }
      if (e.key === 'Enter') { e.preventDefault(); const n = this._model.nodes.get(k); if (n) this._editOrOpen(n); return true; }
      if (e.key === ' ') {
        e.preventDefault();
        this._select(this._sel === k ? null : k);
        this._inspFollow(true);
        // then Tab reaches the box's actions, in the panel
        return true;
      }
      if (e.key === 'Tab' && !e.shiftKey && k === this._sel && this._inspFocus()) { e.preventDefault(); return true; }
      return false;
    },
};
