import { btn, lessMotion, T } from '../lib/index.js';

// how long something asked for is waited for (what it is in may still be read), and how often it is looked for meanwhile
const SEEN_TRIES = 60, SEEN_MS = 100;
// scrolled to in the list it is in, a third of the way down, when it isn't all in sight there. (Nothing around that list moves:
// the browser's own way scrolls the board under a panel too)
function inSight(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(p).overflowY) || p.scrollHeight <= p.clientHeight + 1) continue;
    const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(), third = Math.max(0, (b.height - a.height) / 3);
    if (a.top < b.top + Math.min(third, 56) || a.bottom > b.bottom - Math.min(third, 24)) p.scrollTop += a.top - b.top - third;
    return;
  }
}

const sameData = (el, d) => { const k = Object.keys(d); return k.length === Object.keys(el.dataset).length && k.every((x) => el.dataset[x] === d[x]); };

export const goPart = {
    /* ======================================================================================================
       part: go: one way to go anywhere, and one way back (0.39.0b10). A place is plain data:
         { page, parts, item }        a page of the whole home, and a row of it
         { fn, key, panel, item, … }  a function (left out: the one the piece is in, the open one first); a piece of it, picked;
                                      the panel beside it ('edit', 'problems', 'checks', 'history', 'why'…) for that piece or the
                                      function; and what in that panel is meant (a check, a run): in sight, with the focus on it
       How a panel is opened, and where a thing in it is, its own part says (its plug's `places`; for a page, its `find`), so
       nothing here names one. Every screen that led somewhere did it in steps of its own: some stopped at the function, or at the
       panel with what was meant far under the fold.
       Going somewhere can leave a note of where that was from: { word: what the way back is called, at: a place }. The panel arrived
       at has it as its ← (_goBackBtn, or in words: _goBackWords), and it goes back the same way: the place, and what in it was
       picked. The browser's own Back to that page does the same. What is pressed on a page of the whole home always leaves one
       (_goFromPage): that page, the row it was pressed in, and the button itself (`press`). A note keeps the one that was there before
       it (`prev`), so from a trace opened in Why? opened from a run there are two steps back.
       Owns _came (PARTS): that note, with { prev, fn, mode, state }: what was there before it, and the panel it belongs to. Another panel or function open, it isn't shown.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._came = null; this._goWant = null; },
        actions: {
          // a piece of a function (data-key), a function (data-label) or one of its panels (data-panel, data-item)
          'go': (el) => { const d = el.dataset; return this._go({ fn: d.label || '', key: d.key || '', panel: d.panel || '', item: d.item || '' }, this._goFromPage(el)); },
          'go-back': () => this._goBack(),
        },
      };
    },
    // the function a place is in: the one it names; else, of those that have the piece, the open one first; one no function
    // has is where it is a box now
    _goFn(at) {
      const here = (l) => this._data.functions.includes(l), cur = this._data.ui.current;
      if (at.fn) return here(at.fn) ? at.fn : null;
      const r = this._pickIndex().find((x) => x.key === at.key), fns = r ? r.labels.filter(here) : [];
      return fns.includes(cur) || (!fns.length && this._model && this._model.nodes.has(at.key)) ? cur : fns[0] || null;
    },
    // → true once there; false when it isn't there any more (said), or the person went somewhere else meanwhile
    async _go(at, from = null) {
      from = this._goKeep(from);
      this._closeMenu();
      this._closeModal();
      if (this._compact) this._listOpen = false;
      if (at.page) {
        if (!this._pageOf(at.page)) return false;
        this._came = null;
        this._showPage({ page: at.page, parts: at.parts || [] });
        return this._goSee(at);
      }
      const label = this._goFn(at), open = this._model && this._model.label === label && this._data.ui.current === label;
      if (!label) { if (at.fn) this._toast(T('go_gone_fn')); return false; }
      if (open) {
        this._pageToBoard();
        // (a piece picked opens its own panel; a panel asked for takes the place of what is open)
        if (!at.panel) this._closeDrawer();
      } else {
        this._closeDrawer();
        const opening = this._open(label), gen = this._navGen;
        await opening;
        if (!this.isConnected || this._navGen !== gen || this._page || this._dw.state || !this._model || this._model.label !== label) return false;
      }
      if (!at.panel) {
        this._goFrom(from, null);
        const has = !!at.key && this._model.nodes.has(at.key);
        if (has) { this._select(at.key); this._inspFollow(true); this._centerOn(at.key); }
        this._renderList();
        return has || !at.key;
      }
      const p = this._placeOf(at.panel);
      if (!p) return false;
      this._goFrom(from, p.mode);
      await p.open(at);
      return this._goSee(at);
    },
    // the note of what is pressed on a page (or in the menu of one of its rows, or in the drawer beside it): null elsewhere
    _goFromPage(el) {
      const src = this._menuEl && this._menuEl.contains(el) ? this._menuAnchor : el, pg = this._page, on = !!pg && !!src && this._$.page.contains(src);
      if (!on && !(pg && src && this._$.drawer.contains(src))) return null;
      const r = on && src.parentElement.closest('[data-key]');
      return { word: T('go_back_page', { page: this._pageTitle(pg.page).text }), at: { page: pg.page, parts: (pg.parts || []).slice(), item: r ? r.dataset.key : '', press: Object.assign({}, src.dataset) } };
    },
    // the note, for a panel about to be opened (also by who opens it in a way of its own: the sandbox on a comparison)
    _goFrom(from, mode) { const f = this._goKeep(from); this._came = f ? { word: f.word, at: f.at, prev: f.prev, fn: this._data.ui.current, mode, state: null } : null; },
    // ... with the way back there was from where it is left, while that is still the panel open. (To the same place as this one, as when the
    // sandbox goes on to another moment of one comparison: the one before that. It is no step more)
    _goKeep(from) {
      if (!from || 'prev' in from) return from;
      const p = this._goNote(), to = (a) => [a.page, a.fn, a.panel, a.key].join('|');
      return Object.assign({ prev: !p ? null : to(p.at) === to(from.at) ? p.prev : { word: p.word, at: p.at, prev: p.prev } }, from);
    },
    // the panel the one open was gone to from ('history', 'why' …); '' when it was opened by itself
    _goSince() { const c = this._goNote(); return (c && c.at.panel) || ''; },
    // ... while the panel it belongs to is the one open: the first of its kind drawn after it was left
    _goNote() {
      const c = this._came, st = this._dw.state;
      if (!c || !st || (c.mode && st.mode !== c.mode) || c.fn !== this._data.ui.current || (c.state && c.state !== st)) return null;
      c.state = st;
      return c;
    },
    _goBackBtn() { const c = this._goNote(); return c ? btn({ kind: 'icon', act: 'go-back', icon: 'mdi:arrow-left', label: c.word }) : ''; },
    _goBackWords() { const c = this._goNote(); return c ? btn({ kind: 'text', act: 'go-back', icon: 'mdi:arrow-left', text: c.word }) : ''; },
    async _goBack() {
      const c = this._came;
      if (!c) return;
      if (c.at.page) { this._showPage({ page: c.at.page, parts: c.at.parts || [] }, { back: true }); return; }
      this._came = null;
      const there = await this._go(c.at, c.prev || null);
      if (!there && c.at.item && this._goNow(c.at)) this._toast(T('go_gone_item'));
    },
    // a page about to be shown: come back to (true), or opened anew, which ends the note
    _goArrive(page, back) { if (!this._goReturn(page)) return false; if (!back) this._came = null; return back; },
    // the place in this page the note names, while it is come back to; or null
    _goReturn(page) { const c = this._came; return c && c.at.page === page ? c.at : null; },
    _goBackAt() { const at = this._came.at; this._came = null; this._ha.quiet(this._goSee(at), 'the page shows all the same', null); },
    // the panel of a place is the one open
    _goNow(at) { const p = this._placeOf(at.panel); return !!p && !!this._dw.state && this._dw.state.mode === p.mode; },
    // what was meant in it: its folds open, in sight, the focus on it, and marked for a moment. It may still be read: looked for
    // a while, unless the person does something meanwhile. → false when it isn't there
    async _goSee(at) {
      const p = at.page ? this._pageOf(at.page) : this._placeOf(at.panel), rows = () => [...this._$.page.querySelectorAll('[data-key]')].find((x) => x.dataset.key === at.item) || null;
      const find = p && (p.find || (at.page ? rows : null));
      if (!at.item || !find) return true;
      const want = this._goWant = { at }, board = this._$.board, stop = () => { if (this._goWant === want) this._goWant = null; }, ACTS = ['pointerdown', 'wheel', 'keydown'];
      ACTS.forEach((k) => board.addEventListener(k, stop, { passive: true }));
      try {
        for (let i = 0; i < SEEN_TRIES; i++) {
          const el = this._goWant === want ? find(at.item, at) : null;
          if (this._goWant !== want) return true;
          if (el) { this._goMark(el, at.press); return true; }
          if (!(await this._clock.sleep(SEEN_MS))) return true;
        }
        return false;
      } finally { ACTS.forEach((k) => board.removeEventListener(k, stop)); stop(); }
    },
    // (press: the button in it that is meant, by all it says of itself; else its first)
    _goMark(el, press) {
      for (let f = el.closest('details'); f; f = f.parentElement && f.parentElement.closest('details')) if (f !== el) f.open = true;
      inSight(el);
      const all = [...el.querySelectorAll('button,a[href]')].filter((x) => !x.disabled), b = el.matches('button,a[href]') ? el : (press && all.find((x) => sameData(x, press))) || all[0] || el;
      if (b === el && !el.matches('button,a[href]')) el.tabIndex = -1;
      b.focus({ preventScroll: true });
      if (!lessMotion() && el.animate) el.animate([{ boxShadow: '0 0 0 3px var(--primary-color)' }, { boxShadow: '0 0 0 3px transparent' }], { duration: 1400, easing: 'ease-in' });
    },
};
