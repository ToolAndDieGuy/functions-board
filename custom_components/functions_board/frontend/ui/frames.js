import { esc, isSection, T, uid } from '../lib/index.js';

export const framesPart = {
    /* ======================================================================================================
       part: frames: frames and notes: one selected, moved alone, resized, renamed, added, deleted.
       ====================================================================================================== */
    // Selected frame overlay (0.23.0): only the selected frame's handles and title bar rise above .nodes (in .vp
    // screen space, fixed size at any zoom); the frame body stays in .frames so clicks inside still hit boxes
    _selFrameObj() {
      const m = this._model, L = m && this._layout(m.label);
      return this._selFrame && L ? L.frames.find((x) => x.id === this._selFrame) || null : null;
    },
    _selectFrame(id) {
      const m = this._model, L = m && this._layout(m.label);
      const f = id && L && !this._ver ? L.frames.find((x) => x.id === id) || null : null;
      const next = f ? f.id : null;
      if (!next && !this._selFrame) return;
      if (next && this._sel) this._select(null);
      if (next) {
        if (this._lit) this._clearLit(true);
        if (this._selEdge || !this._$.edgebar.hidden) { this._selEdge = null; this._$.edgebar.hidden = true; }
      }
      if (next !== this._selFrame) this._frameAlone = false;
      this._selFrame = next;
      this._$.frames.querySelectorAll('.frame').forEach((el) => el.classList.toggle('sel', el.dataset.fid === next));
      this._renderFrameOv();
    },
    _toggleFrameAlone() {
      if (!this._selFrame) return;
      this._frameAlone = !this._frameAlone;
      this._renderFramebar();
    },
    _renderFrameOv() {
      const f = this._selFrameObj(), ov = this._$.frameov, bar = this._$.framebar;
      if (!f || this._ver) { ov.hidden = true; bar.hidden = true; return; }
      const id = esc(f.id);
      const handles = this._secRect(f) !== f ? [] : [
        ['nw', T('frame_h_nw')], ['n', T('frame_h_n')], ['ne', T('frame_h_ne')], ['e', T('frame_h_e')],
        ['se', T('frame_h_se')], ['s', T('frame_h_s')], ['sw', T('frame_h_sw')], ['w', T('frame_h_w')],
      ];
      this._put(ov, `<div class="foutline"></div>` + handles.map(([d, lbl]) => `<button type="button" class="fh fh-${d}" data-dir="${d}" data-fid="${id}" aria-label="${esc(lbl)}" title="${esc(lbl)}"></button>`).join(''));
      this._renderFramebar();
    },
    _renderFramebar() {
      const f = this._selFrameObj(), bar = this._$.framebar;
      if (!f) { bar.hidden = true; return; }
      const id = esc(f.id), alone = !!this._frameAlone, folded = this._secRect(f) !== f;
      // (0.23.1) laid out as the box's bar: the frame's name to drag it by, what to do with what's inside, then
      // its own actions as icons
      this._put(bar, `<div class="fbdrag" data-fid="${id}" title="${esc(T('frame_drag_t'))}"><ha-icon icon="mdi:drag-vertical"></ha-icon><span class="fbtitle" data-fid="${id}">${esc(f.title)}</span></div>`
        + `<span class="nbsep"></span>`
        + (folded ? '' : `<button type="button" data-act="frame-arrange" data-fid="${id}" title="${esc(T('frame_arrange_t'))}"><ha-icon icon="mdi:auto-fix"></ha-icon><span>${T('frame_arrange')}</span></button>`
        + `<button type="button" data-act="frame-alone" aria-pressed="${alone}" class="${alone ? 'on' : ''}" title="${esc(T('frame_alone_t'))}"><ha-icon icon="mdi:cursor-move"></ha-icon><span>${T('frame_alone')}</span></button>`)
        + this._secBarHtml(f)
        + `<span class="nbsep"></span>`
        + `<button type="button" class="fbic" data-act="frame-rename" aria-label="${esc(T('rename_frame'))}" title="${esc(T('rename_frame'))}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>`
        + `<button type="button" class="fbic" data-act="fdel" data-fid="${id}" aria-label="${esc(T('delete_frame_keeps_what_is'))}" title="${esc(T('delete_frame_keeps_what_is'))}"><ha-icon icon="mdi:delete-outline"></ha-icon></button>`);
      this._positionFrame();
    },
    _positionFrame() {
      const f0 = this._selFrameObj(), ov = this._$.frameov, bar = this._$.framebar;
      if (!f0 || this._ver) { ov.hidden = true; bar.hidden = true; return; }
      const v = this._view, f = this._secRect(f0);
      const x0 = f.x * v.k + v.x, y0 = f.y * v.k + v.y;
      const x1 = (f.x + f.w) * v.k + v.x, y1 = (f.y + f.h) * v.k + v.y;
      const w = x1 - x0, h = y1 - y0, mx = x0 + w / 2, my = y0 + h / 2;
      ov.hidden = false;
      const out = ov.querySelector('.foutline');
      if (out) { out.style.left = x0 + 'px'; out.style.top = y0 + 'px'; out.style.width = w + 'px'; out.style.height = h + 'px'; out.style.borderRadius = Math.max(2, Math.round(12 * v.k)) + 'px'; }
      const pos = { nw: [x0, y0], n: [mx, y0], ne: [x1, y0], e: [x1, my], se: [x1, y1], s: [mx, y1], sw: [x0, y1], w: [x0, my] };
      ov.querySelectorAll('.fh').forEach((el) => {
        const d = el.dataset.dir, p = pos[d];
        if (!p) return;
        el.hidden = ((d === 'n' || d === 's') && w < 56) || ((d === 'e' || d === 'w') && h < 56);
        el.style.left = p[0] + 'px'; el.style.top = p[1] + 'px';
      });
      bar.hidden = false;
      const W = this._openWidth(), H = this._$.vp.clientHeight;
      bar.style.maxWidth = Math.max(160, W - 12) + 'px';
      bar.style.left = '0px';
      const bw = bar.offsetWidth, bh = bar.offsetHeight;
      bar.style.left = Math.max(6, Math.min(x0, W - bw - 6)) + 'px';
      bar.style.top = Math.max(bh + 6, Math.min(y0 - 14, H - 6)) + 'px';
    },
    _frameBorderAt(e) {
      const m = this._model, L = m && this._layout(m.label);
      if (!L || !L.frames.length) return null;
      const r = this._$.vp.getBoundingClientRect(), v = this._view, B = 10;
      const px = e.clientX - r.left, py = e.clientY - r.top;
      for (let i = L.frames.length - 1; i >= 0; i--) {
        const f = L.frames[i], d = this._secRect(f);
        const x0 = d.x * v.k + v.x, y0 = d.y * v.k + v.y, x1 = (d.x + d.w) * v.k + v.x, y1 = (d.y + d.h) * v.k + v.y;
        const inOuter = px >= x0 - B && px <= x1 + B && py >= y0 - B && py <= y1 + B;
        const inInner = px > x0 + B && px < x1 - B && py > y0 + B && py < y1 - B;
        if (inOuter && !inInner) return f;
      }
      return null;
    },
    _applyFrameResize(f, dir, ox, oy, ow, oh, dx, dy) {
      const MIN_W = 200, MIN_H = 120;
      if (dir.includes('e')) { f.x = ox; f.w = Math.max(MIN_W, Math.round(ow + dx)); }
      if (dir.includes('w')) { const w = Math.max(MIN_W, Math.round(ow - dx)); f.x = ox + ow - w; f.w = w; }
      if (dir.includes('s')) { f.y = oy; f.h = Math.max(MIN_H, Math.round(oh + dy)); }
      if (dir.includes('n')) { const h = Math.max(MIN_H, Math.round(oh - dy)); f.y = oy + oh - h; f.h = h; }
    },
    _resizeFrameBy(f, dir, dx, dy) {
      const label = this._model.label, before = this._snap(label);
      this._applyFrameResize(f, dir, f.x, f.y, f.w, f.h, dx, dy);
      const fel = this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
      if (fel) { fel.style.left = f.x + 'px'; fel.style.top = f.y + 'px'; fel.style.width = f.w + 'px'; fel.style.height = f.h + 'px'; }
      this._positionFrame();
      this._save();
      this._layoutStep(label, before, T('resize_frame'));
    },
    _frameKey(e) {
      if (!this._selFrame || !this._model || this._ver || !this._$.modal.hidden || this._menuEl) return false;
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return false;
      const f = this._selFrameObj();
      if (!f) return false;
      const t = e.composedPath()[0], fh = t && t.classList && t.classList.contains('fh') ? t.dataset.dir : null;
      const step = 20;
      const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
      const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
      if (e.shiftKey || fh) {
        e.preventDefault(); e.stopPropagation();
        this._resizeFrameBy(f, fh || 'se', dx, dy);
        return true;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        const label = this._model.label, before = this._snap(label);
        f.x = Math.round(f.x + dx); f.y = Math.round(f.y + dy);
        const fel = this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
        if (fel) { fel.style.left = f.x + 'px'; fel.style.top = f.y + 'px'; }
        this._positionFrame();
        this._save();
        this._layoutStep(label, before, T('move_frame'));
        return true;
      }
      return false;
    },
    _renameFrame(id) {
      const fid = id || this._selFrame;
      if (!fid || !this._model || this._ver) return;
      const f = this._layout(this._model.label).frames.find((x) => x.id === fid);
      if (!f) return;
      const span = this._$.framebar.querySelector(`.fbtitle[data-fid="${f.id}"]`) || this._$.frames.querySelector(`.ftitle[data-fid="${f.id}"]`);
      if (!span) return;
      const inp = document.createElement('input');
      inp.className = 'ftin'; inp.value = f.title; inp.dataset.fid = f.id; inp._before = this._snap(this._model.label);
      span.replaceWith(inp); inp.focus(); inp.select();
    },
    _inFrame(f) {
      const items = [], r = this._secRect(f), inside = (x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      // a section moves the pieces it lists (folded ones too); a frame what's inside it that no section lists
      const sec = isSection(f) ? new Set(f.section.members) : null, listed = new Set(this._secFrames().flatMap((g) => g.section.members));
      this._els.forEach((el, k) => {
        const n = this._model.nodes.get(k);
        if (n && (sec ? sec.has(k) : !listed.has(k) && inside(n.x + n.w / 2, n.y + n.h / 2))) items.push({ n, el, ox: n.x, oy: n.y });
      });
      this._layout(this._model.label).notes.forEach((nt) => {
        if (inside(nt.x + 20, nt.y + 10)) items.push({ nt, el: this._$.notes.querySelector(`.note[data-nid="${nt.id}"]`), ox: nt.x, oy: nt.y });
      });
      return items;
    },

    /* ---------- frames and notes ---------- */
    _addFrame() {
      const label = this._model.label, L = this._layout(label), c = this._center(), before = this._snap(label);
      const f = { id: uid(), title: T('new_frame'), x: Math.round(c.x - 270), y: Math.round(c.y - 170), w: 540, h: 340 };
      L.frames.push(f);
      this._save(); this._renderFrames();
      this._selectFrame(f.id);
      this._layoutStep(label, before, T('add_frame'));
    },
    _addNote() {
      const label = this._model.label, L = this._layout(label), c = this._center(), before = this._snap(label);
      const n = { id: uid(), text: '', x: Math.round(c.x - 120), y: Math.round(c.y - 50), w: 240 };
      L.notes.push(n);
      this._save(); this._renderNotes();
      this._layoutStep(label, before, T('add_note'));
      const ta = this._$.notes.querySelector(`textarea[data-nid="${n.id}"]`);
      if (ta) ta.focus();
    },
    _delFrame(id) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      // (0.37.1b5) a section (folded, its boxes hidden and its arrows drawn into it): the board is drawn again, so its
      // boxes and arrows show; before, only the frames were, and the boxes stayed hidden until something else redrew
      const sec = L.frames.some((f) => f.id === id && f.section);
      L.frames = L.frames.filter((f) => f.id !== id);
      if (this._selFrame === id) { this._selFrame = null; this._frameAlone = false; }
      this._save();
      if (sec) this._render(); else this._renderFrames();
      this._layoutStep(label, before, T('delete_frame'));
    },
    _delNote(id) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      L.notes = L.notes.filter((n) => n.id !== id);
      this._save(); this._renderNotes();
      this._layoutStep(label, before, T('delete_note'));
    },
};
