import { T, P, esc, foldRect, frameKeys, isSection, mergeInto, secCounts, sectionOf, SEC_W, SEC_H } from '../lib/index.js';

export const sectionsPart = {
    /* ======================================================================================================
       part: sections: sections (0.30.0): a frame the person has made a section holds a list of its pieces
       (frame.section.members, shared in the function's layout, changed only by the person: Make a section, Add to
       section, Take out of section, a box dragged in or out asks first). Folded (the person's own view:
       _data.ui.folded[label]) its pieces aren't drawn: one box stands where the frame is, with one arrow for each box
       outside it that they're wired to (a tray to the router, _secTrays), lit when any of them is; Auto-arrange lays
       it out as one box and moves its pieces with it. Selecting a piece (search, Problems, Go to) unfolds it.
       Open section (_secView: { fid, label, view, ports }): the board shows only its pieces and the boxes outside it
       they're wired to (its ports), at places of their own (frame.section.view.nodes, _secViewStore: laid out the first
       time, kept after; nothing on the whole board moves). Auto-arrange there lays them out again; a port's More goes to
       it on the whole board. Owns _secView.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._secView = null; },
        // sections (0.30.0)
        actions: {
          'sec-make': (el) => { this._secMake(el.dataset.fid); },
          'sec-unmake': (el) => { this._secUnmake(el.dataset.fid); },
          'sec-fold': (el) => { this._secFold(el.dataset.fid, true); },
          'sec-unfold': (el) => { this._secFold(el.dataset.fid, false); },
          'sec-add': (el) => { this._closeMenu(); if (this._sel) this._secAdd(this._sel, el.dataset.fid); },
          'sec-out': () => { this._closeMenu(); if (this._sel) this._secOut(this._sel); },
          'sec-open': (el) => { this._secOpen(el.dataset.fid); },
          'sec-close': () => { this._secClose(); },
          'sec-goto': () => { this._closeMenu(); if (this._sel) this._secLeaveTo(this._sel); },
        },
      };
    },
    _secFrames() { const m = this._model; return m ? this._layout(m.label).frames.filter(isSection) : []; },
    _secFoldedIds() {
      const m = this._model, ids = m && this._data.ui.folded && this._data.ui.folded[m.label];
      if (!ids || !ids.length) return new Set();
      const have = new Set(this._secFrames().map((f) => f.id)), open = this._secViewId();
      return new Set(ids.filter((id) => have.has(id) && id !== open));
    },
    // ---- a section open
    _secViewOn() { const v = this._secView, m = this._model; return !!v && !!m && v.label === m.label && this._secFrames().some((f) => f.id === v.fid); },
    _secViewId() { return this._secViewOn() ? this._secView.fid : null; },
    _secFrameShown() { return !this._secViewOn(); },
    // a section open keeps its own places (shared, in its frame's section); the whole board's aren't touched
    _secViewStore(L) {
      if (!this._secViewOn()) return null;
      const f = L.frames.find((x) => x.id === this._secView.fid);
      if (!f || !isSection(f)) return null;
      if (!f.section.view || typeof f.section.view !== 'object') f.section.view = { nodes: {} };
      if (!f.section.view.nodes) f.section.view.nodes = {};
      return f.section.view.nodes;
    },
    _secViewReset() { const L = this._layout(this._model.label), f = L.frames.find((x) => x.id === this._secView.fid); if (f && isSection(f)) f.section.view = { nodes: {} }; },
    _secIsPort(k) { return this._secViewOn() && !!this._secView.ports && this._secView.ports.has(k); },
    // what a section open shows: its pieces, and the boxes outside it they're wired to; null when none is open
    _secViewKeys(vis) {
      if (!this._secViewOn()) return null;
      const f = this._secFrames().find((x) => x.id === this._secView.fid), mine = new Set(f.section.members.filter((k) => vis.has(k)));
      const flt = this._flt(this._model.label), out = new Set(mine), ports = new Set();
      this._model.edges.forEach((e) => {
        if (flt[e.role] === false || !vis.has(e.from) || !vis.has(e.to)) return;
        if (mine.has(e.from) && !mine.has(e.to)) { out.add(e.to); ports.add(e.to); }
        if (mine.has(e.to) && !mine.has(e.from)) { out.add(e.from); ports.add(e.from); }
      });
      this._secView.ports = ports;
      return out;
    },
    _secOpen(fid) {
      const m = this._model;
      if (!m || !this._secFrames().some((f) => f.id === fid)) return;
      this._selectFrame(null);
      if (this._sel) this._select(null);
      this._secView = { fid, label: m.label, view: Object.assign({}, this._view), ports: null };
      this._place(); this._render();
      const f = this._secFrames().find((x) => x.id === fid);
      this._secBar(f);
      this._fit({ all: true });
      const back = this._$.secbar.querySelector('[data-act="sec-close"]');
      if (back) back.focus();
    },
    _secClose(keepView) {
      const v = this._secView;
      if (!v) return;
      this._secView = null;
      this._$.secbar.hidden = true;
      if (!this._model) return;
      this._place(); this._render();
      if (!keepView && v.view) { this._view = v.view; this._applyView(); }
      const box = this._$.frames.querySelector(`.frame[data-fid="${CSS.escape(v.fid)}"] .fhead`);
      if (box && box.focus) { if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1'); box.focus(); }
    },
    // a port's More: back to the whole board, that box selected and brought to the middle
    _secLeaveTo(k) {
      this._secClose(true);
      this._select(k);
      this._centerOn(k);
    },
    _secBar(f) {
      const bar = this._$.secbar;
      bar.hidden = false;
      this._put(bar, `<button type="button" data-act="sec-close" title="${esc(T('sec_back_t'))}"><ha-icon icon="mdi:arrow-left"></ha-icon><span>${esc(this._fnName(this._model.label))}</span></button><span class="secsep" aria-hidden="true">›</span><span class="secname" aria-current="page"><ha-icon icon="mdi:folder-open-outline"></ha-icon>${esc(f.title)}</span>`);
    },
    _secIsFolded(fid) { return this._secFoldedIds().has(fid); },
    // the pieces of folded sections, each to the box drawn for it ('sec:<frame id>'); only those on the board
    _secInto() {
      const out = new Map(), folded = this._secFoldedIds();
      if (!folded.size || this._secViewOn()) return out;
      const vis = this._visibleKeys();
      this._secFrames().forEach((f) => { if (folded.has(f.id)) f.section.members.forEach((k) => { if (vis.has(k)) out.set(k, 'sec:' + f.id); }); });
      return out;
    },
    // a frame as it's drawn: a folded section is one box at its corner
    _secRect(f) { return isSection(f) && this._secIsFolded(f.id) ? foldRect(f) : f; },
    // folded sections as trays for the router and the arrows: one box each, its pieces inside it
    _secTrays() {
      const folded = this._secFoldedIds();
      if (!folded.size) return [];
      const vis = this._visibleKeys();
      return this._secFrames().filter((f) => folded.has(f.id)).map((f) => {
        const r = foldRect(f);
        return { id: 'sec:' + f.id, key: 'sec:' + f.id, fid: f.id, sec: true, members: f.section.members.filter((k) => vis.has(k)), links: [], x: r.x, y: r.y, w: r.w, h: r.h };
      });
    },
    _secName(k) { const f = this._secFrames().find((x) => 'sec:' + x.id === k); return f ? f.title : String(k); },
    _secSize(k) { return String(k).startsWith('sec:') ? { w: SEC_W, h: SEC_H } : null; },
    // what a section holds, in words: "3 automations · 2 scripts · 4 helpers"
    _secWhat(members) {
      const m = this._model, kind = (k) => { const n = m.nodes.get(k); return !n ? 'other' : n.domain === 'automation' ? 'automation' : n.domain === 'script' ? 'script' : this._scopeOf(k) === 'helpers' ? 'helper' : 'other'; };
      const W = { automation: (n) => P('sec_n_auto', n), script: (n) => P('sec_n_script', n), helper: (n) => P('sec_n_helper', n), other: (n) => P('sec_n_other', n) };
      const c = secCounts(members, kind);
      return c.length ? c.map(([k, n]) => W[k](n)).join(' · ') : T('sec_empty');
    },
    // a section's frame: folded, one box (name, what it holds, its state); open, a frame marked as a section
    _secFrameHtml(f, sel) {
      const id = esc(f.id), vis = this._visibleKeys(), ms = f.section.members.filter((k) => vis.has(k)), what = this._secWhat(ms);
      if (!this._secIsFolded(f.id)) {
        return `<div class="frame sec${sel}" data-fid="${id}" style="left:${+f.x}px;top:${+f.y}px;width:${+f.w}px;height:${+f.h}px"><div class="fhead" data-fid="${id}"><ha-icon class="secic" icon="mdi:folder-open-outline"></ha-icon><span class="ftitle" data-fid="${id}" title="${T('double_click_to_rename')}">${esc(f.title)}</span><span class="sectag">${esc(what)}</span></div>${ms.length ? '' : `<div class="secnone">${T('sec_none_here')}</div>`}</div>`;
      }
      // named by what it shows (the name and what it holds), with the words only a screen reader needs around them
      const r = foldRect(f);
      return `<div class="frame sec folded${sel}" data-fid="${id}" style="left:${+r.x}px;top:${+r.y}px;width:${+r.w}px;height:${+r.h}px">`
        + `<div class="fhead secbox" data-fid="${id}" tabindex="0" role="button" title="${esc(T('sec_box_t'))}"><ha-icon class="secic" icon="mdi:folder-outline"></ha-icon>`
        + `<span class="sectxt"><span class="ftitle" data-fid="${id}"><span class="srt">${esc(T('sec_box_sr'))} </span>${esc(f.title)}<span class="srt">${esc(T('sec_box_sr_folded'))}</span></span><span class="secwhat">${esc(what)}</span><span class="secnow"></span></span><span class="secprob"></span></div></div>`;
    },
    // a folded section's box follows its pieces: lit or dimmed with them, the one running now named, a problem marked
    _secMark() {
      const folded = this._secFoldedIds();
      if (!folded.size || !this._model) return;
      const F = this._focus, m = this._model, now = this._lit && this._lit.now;
      this._secFrames().filter((f) => folded.has(f.id)).forEach((f) => {
        const el = this._$.frames.querySelector(`.frame.folded[data-fid="${CSS.escape(f.id)}"]`);
        if (!el) return;
        const ms = f.section.members, lit = !!F && ms.some((k) => F.has(k));
        el.classList.toggle('lit', lit);
        el.classList.toggle('dim', !!F && !lit);
        const nowK = now && ms.includes(now) ? now : null, nowEl = el.querySelector('.secnow');
        if (nowEl) nowEl.textContent = nowK ? T('sec_now', { name: this._boxName(nowK) }) : '';
        const prob = ms.map((k) => m.nodes.get(k)).filter((n) => n && n.prob), pe = el.querySelector('.secprob');
        if (pe) pe.innerHTML = prob.length ? `<ha-icon class="prob p-${prob.some((n) => n.prob === 'error') ? 'error' : 'warn'}" icon="mdi:alert-circle" title="${esc(P('sec_probs', prob.length))}"></ha-icon><span class="srt">${esc(P('sec_probs', prob.length))}</span>` : '';
      });
    },
    // ---- making and changing sections (layout steps: shared, undoable)
    _secEdit(text, fn) {
      const m = this._model;
      if (!m || this._ver) return false;
      const label = m.label, L = this._layout(label), before = this._snap(label);
      if (fn(L) === false) return false;
      this._freeze(L);
      this._save();
      this._place(); this._render();
      this._layoutStep(label, before, text);
      return true;
    },
    // Make a section: what the frame holds now becomes its list (a box another section lists stays there)
    _secMake(fid) {
      const boxes = this._boxesNow();
      this._secEdit(T('sec_make_step'), (L) => {
        const f = L.frames.find((x) => x.id === fid);
        if (!f || isSection(f)) return false;
        const ks = frameKeys(L.frames, boxes).get(fid) || [];
        f.section = { members: ks.filter((k) => !sectionOf(L.frames, k)) };
        return true;
      });
      this._selectFrame(fid);
    },
    // Turn back into a frame: the list goes, the frame and its boxes stay where they are
    _secUnmake(fid) {
      const was = this._secIsFolded(fid);
      if (was) this._secFold(fid, false, true);
      this._secEdit(T('sec_unmake_step'), (L) => { const f = L.frames.find((x) => x.id === fid); if (!f || !isSection(f)) return false; delete f.section; return true; });
      this._selectFrame(fid);
    },
    _secAdd(key, fid) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      let name = '';
      this._secEdit(T('sec_add_step', { name: n.name }), (L) => {
        const f = L.frames.find((x) => x.id === fid);
        if (!f || !isSection(f) || f.section.members.includes(key)) return false;
        L.frames.forEach((g) => { if (isSection(g)) g.section.members = g.section.members.filter((k) => k !== key); });
        f.section.members.push(key);
        name = f.title;
        return true;
      });
      // (0.37.1b5) into a folded section: the box is hidden there, so it isn't left selected (as folding does)
      if (name && this._sel === key && this._secIsFolded(fid)) this._select(null);
      if (name) this._toast(T('sec_added', { name: n.name, sec: name }));
    },
    _secOut(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      this._secEdit(T('sec_out_step', { name: n.name }), (L) => {
        const f = sectionOf(L.frames, key);
        if (!f) return false;
        f.section.members = f.section.members.filter((k) => k !== key);
        return true;
      });
    },
    // folding is the person's own (not a step): the section's box is selected afterwards, so its bar is at hand
    _secFold(fid, on, quiet) {
      const m = this._model;
      if (!m) return;
      const u = this._data.ui, all = Object.assign({}, u.folded || {}), cur = new Set(all[m.label] || []);
      if (on) cur.add(fid); else cur.delete(fid);
      if (cur.size) all[m.label] = [...cur]; else delete all[m.label];
      u.folded = all;
      this._save();
      if (quiet) return;
      if (on && this._sel && this._secInto().has(this._sel)) this._select(null);
      this._render();
      this._selectFrame(fid);
      const b = this._$.framebar.querySelector(on ? '[data-act="sec-unfold"]' : '[data-act="sec-fold"]');
      if (b) b.focus();
    },
    // a box asked for (search, Problems, Go to) inside a folded section: that section opens, and says so
    _secReveal(key) {
      const into = this._secInto(), sid = into.get(key);
      if (!sid) return false;
      const fid = sid.slice(4), f = this._secFrames().find((x) => x.id === fid);
      this._secFold(fid, false, true);
      this._render();
      if (f) this._toast(T('sec_unfolded', { sec: f.title }));
      return true;
    },
    // More on a box: into a section, or out of the one it's in
    _secMoreItems(n) {
      if (this._ver || n.kind === 'tool' || !this._model) return [];
      if (this._secIsPort(n.key)) return [{ act: 'sec-goto', icon: 'mdi:arrow-top-left', text: T('sec_goto') }];
      const secs = this._secFrames(), mine = sectionOf(secs, n.key);
      if (mine) return [{ act: 'sec-out', icon: 'mdi:folder-remove-outline', text: T('sec_out', { sec: mine.title }) }];
      return secs.slice(0, 6).map((f) => ({ act: 'sec-add', data: { fid: f.id }, icon: 'mdi:folder-plus-outline', text: T('sec_add', { sec: f.title }) }));
    },
    // a box dropped into an open section it isn't in, or out of the one it is in: asked once, never changed by itself
    _secAsk(n) {
      if (!n || this._ver) return;
      const secs = this._secFrames().filter((f) => !this._secIsFolded(f.id)), cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      const inside = (f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h;
      const mine = sectionOf(secs, n.key), there = secs.find((f) => inside(f) && f !== mine);
      if (there) { this._toast(T('sec_ask_add', { name: n.name, sec: there.title }), [{ text: T('sec_add_btn'), fn: () => this._secAdd(n.key, there.id) }]); return; }
      if (mine && !inside(mine)) this._toast(T('sec_ask_out', { name: n.name, sec: mine.title }), [{ text: T('sec_out_btn'), fn: () => this._secOut(n.key) }]);
    },
    // the frame bar's buttons for sections
    _secBarHtml(f) {
      const id = esc(f.id);
      if (!isSection(f)) return `<button type="button" data-act="sec-make" data-fid="${id}" title="${esc(T('sec_make_t'))}"><ha-icon icon="mdi:folder-plus-outline"></ha-icon><span>${T('sec_make')}</span></button>`;
      const open = `<button type="button" data-act="sec-open" data-fid="${id}" title="${esc(T('sec_open_t'))}"><ha-icon icon="mdi:open-in-app"></ha-icon><span>${T('sec_open')}</span></button>`;
      if (this._secViewId() === f.id) return '';
      return open + (this._secIsFolded(f.id)
        ? `<button type="button" data-act="sec-unfold" data-fid="${id}" title="${esc(T('sec_unfold_t'))}"><ha-icon icon="mdi:arrow-expand-all"></ha-icon><span>${T('sec_unfold')}</span></button>`
        : `<button type="button" data-act="sec-fold" data-fid="${id}" title="${esc(T('sec_fold_t'))}"><ha-icon icon="mdi:arrow-collapse-all"></ha-icon><span>${T('sec_fold')}</span></button>`)
        + `<button type="button" class="fbic" data-act="sec-unmake" data-fid="${id}" aria-label="${esc(T('sec_unmake'))}" title="${esc(T('sec_unmake'))}"><ha-icon icon="mdi:folder-off-outline"></ha-icon></button>`;
    },
    // the merged arrows for Auto-arrange: the pieces of folded sections as their section's box
    _secMerge(edges, into) { return mergeInto(edges, (k) => into.get(k) || k); },
};
