import { parseRoute, routePath, T } from '../lib/index.js';

export const pagesPart = {
    /* ======================================================================================================
       part: pages: where the board is: the address and what it shows (0.37.0). Home, a function or a page; going there, Back,
       and a page drawn over the board. What each page is comes from the parts' plugs (core's _pageOf). Owns nothing: the
       page showing (_page) is core's.
       ====================================================================================================== */
    _routeNow() { return parseRoute(this._route && this._route.path); },
    _routeLabel() { const r = this._routeNow(); return r.kind === 'fn' ? r.label : null; },
    _followRoute() {
      const r = this._routeNow(), want = r.kind === 'fn' ? r.label : null;
      // (0.37.0) the bare address is Home; a page's address is that page (one this board doesn't draw yet is Home)
      if (!want) {
        if (r.kind === 'lost') this._toast(T('page_lost', { what: r.what }));
        const known = r.kind === 'page' && !!this._pageDraw(r.page), to = known ? { page: r.page, parts: r.parts } : { page: 'home', parts: [] };
        // with no functions yet there is no Home: the welcome, under whatever page was showing (Sort into functions)
        if (!this._data.functions.length && !known) { if (this._page) this._leavePage(); else if (this._data.ui.current) this._pushRoute(this._data.ui.current, true); return; }
        // (the address the board itself just wrote comes back here: the page is showing already)
        // (an address that named nothing is put right even then)
        const here = this._page && this._page.page === to.page && JSON.stringify(this._page.parts) === JSON.stringify(to.parts);
        if (here) { if (!known && r.kind !== 'home') this._pagePush(this._page, true); return; }
        this._showPage(to, { fromRoute: known || r.kind === 'home', replace: true });
        return;
      }
      if (want === this._data.ui.current && !this._page) return;
      if (this._data.functions.includes(want)) { this._closeDrawer(); this._open(want, false, { fromRoute: true }); }
      else { this._toast(T('there_s_no_function_on', { want })); if (this._page) this._pagePush(this._page, true); else this._pushRoute(this._data.ui.current, true); }
    },
    _pushPath(tail, replace) {
      // (a board in a page with no address of its own, about:blank, has no route to keep: the browser refuses one)
      if (this._mode() !== 'panel' || !this.isConnected || location.protocol === 'about:') return;
      const path = ((this._route && this._route.prefix) || '/functions') + tail;
      if (location.pathname === path) return;
      history[replace ? 'replaceState' : 'pushState'](null, '', path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: !!replace } }));
    },
    _pushRoute(label, replace) { if (label) this._pushPath(routePath({ kind: 'fn', label }), replace); },
    _pagePush(pg, replace) { this._pushPath(routePath(pg.page === 'home' ? { kind: 'home' } : { kind: 'page', page: pg.page, parts: pg.parts }), replace); },

    /* ---------- pages (0.37.0): Home, and the whole-home tools as they move out of dialogs ---------- */
    // what draws a page into the page host, by its name; none: the board has no such page (yet)
    _pageDraw(name) { const pg = this._pageOf(name); return pg ? pg.draw : null; },
    _pageTitle(name) { const pg = this._pageOf(name); return pg ? pg.title() : null; },
    // what a page stops when it's left, as closing its dialog did (Home health's running check, after the function in hand)
    _pageLeft(name) { const pg = this._pageOf(name); if (pg && pg.left) pg.left(); },
    // a page's work done: to the function it was for (the board under the page as it was, if it's that one), else
    // the function under the page, else Home
    async _pageDone(label) {
      const cur = this._data.ui.current, under = !!(cur && this._model && this._data.functions.includes(cur));
      if (label && this._data.functions.includes(label) && !(under && label === cur)) { await this._open(label); return; }
      if (under) { this._pageToBoard(); await this._open(cur, true); return; }
      this._showPage({ page: 'home', parts: [] });
    },
    // a page's Cancel or Close: up one view (a label from its merge, the list from a label), else Home
    _pageBack() {
      const pg = this._page;
      if (!pg) return;
      if (pg.parts.length) this._showPage({ page: pg.page, parts: pg.parts.slice(0, -1) }); else this._showPage({ page: 'home', parts: [] });
    },
    // from a page to the function's board under it, at its address (for an action that happens on the board)
    _pageToBoard() {
      if (!this._page) return;
      this._leavePage();
      if (this._data.ui.current) this._pushRoute(this._data.ui.current);
    },
    // show a page over the function's canvas, which stays as it is underneath (and can't be reached meanwhile)
    _showPage(pg, opt = {}) {
      if (!this._pageDraw(pg.page)) return;
      this._closeMenu();
      this._closeDrawer();
      if (this._compact) this._listOpen = false;
      const was = this._page && this._page.page;
      if (was && was !== pg.page) this._pageLeft(was);
      this._verLeave(!!opt.fromRoute);
      this._page = { page: pg.page, parts: (pg.parts || []).slice() };
      if (!opt.fromRoute) this._pagePush(this._page, !!opt.replace);
      this._pageSync(was !== pg.page);
    },
    _leavePage() {
      if (!this._page) return;
      const was = this._page.page;
      this._page = null;
      this._pageLeft(was);
      this._pageSync();
    },
    _pageSync(top) {
      const on = !!this._page, $ = this._$;
      $.board.classList.toggle('onpage', on);
      $.vp.inert = on;
      $.drawer.inert = on;
      $.page.hidden = !on;
      if (on) { if (top) this._put($.page, ''); this._pageDraw(this._page.page)(); if (top) $.page.scrollTop = 0; } else this._put($.page, '');
      this._renderHeader();
      this._renderList();
    },
    // the page showing drawn again from what's held now (the list was: counts and names may have changed)
    _pageRefresh() { if (this._page && !this._$.page.hidden) this._pageDraw(this._page.page)(); },
};
