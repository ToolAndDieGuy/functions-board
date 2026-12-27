import { cssColor, esc, html, P, T, VERSION } from '../lib/index.js';

export const listPart = {
    /* ======================================================================================================
       part: list: the left column: where to go (Home, the whole home's tools), the list of functions and its menus. Finding
       anything is the palette's (ui/palette.js, 0.39.0); going to what was found, or putting it in a function, is here. Owns
       nothing.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        // the list of functions and its menus
        actions: {
          'togglelist': () => {
            if (this._compact) this._listOpen = !this._listOpen;
            else if (this._data) { this._data.ui.list = !this._data.ui.list; this._save(); }
            this._renderList();
          },
          'go-home': () => { this._showPage({ page: 'home', parts: [] }); },
          'newfn': () => { this._fnModal(null); },
          // (0.39.0b4: with a piece named, that piece is picked there: "Go there" from an outside item's panel)
          'fn-goto': async (el) => { const l = el.dataset.label, k = el.dataset.key; this._closeModal(); await this._open(l); if (k && this._model && this._model.label === l && this._model.nodes.has(k)) this._select(k); },
          'fn-restore': (el) => this._restoreFn(el.dataset.label),
          'hamenu': () => { this.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true })); },
          'tight': () => { const u = this._data.ui; u.tight = !u.tight; this._save(); this._renderList(); },
          'nav-more': () => { this._data.ui.navMore = !this._navMore(); this._save(); this._renderList(); },
          'left-add': (el) => { this._leftAddMenu(el, el.dataset.id); },
          'left-to': (el) => this._leftTo(el.dataset.id, el.dataset.label),
          'left-new': (el) => this._leftNew(el.dataset.id),
          'fn-menu': (el) => { this._fnMenu(el, el.dataset.label); },
          'fnm-edit': (el) => { this._closeMenu(); this._fnModal(el.dataset.label); },
          'fnm-map': (el) => { this._closeMenu(); this._showPage({ page: 'map', parts: [el.dataset.label] }); },
          'fnm-hide': (el) => { this._closeMenu(); this._hideFunction(el.dataset.label); },
          'fnm-del': (el) => { this._closeMenu(); this._deleteFnDialog(el.dataset.label, false); },
          'fnm-delall': (el) => { this._closeMenu(); this._deleteFnDialog(el.dataset.label, true); },
        },
      };
    },
    _fnName(label) { const l = this._labelMap.get(label); return l ? l.name : label; },

    // the whole home's other tools, a click away: [act, icon, name, what it is, its page]. Home, Map, Home health and Sort into functions
    // are always in sight; these are used now and then, and folded they leave the column to the functions (0.39.0)
    _navTools() {
      return [['import', 'mdi:import', T('sort_title'), T('sort_nav_t'), 'sort'], ['hh-open', 'mdi:heart-pulse', T('hh_btn'), T('hh_btn_t'), 'health'], ...this._navRest()];
    },
    _navRest() {
      return [['lm-open', 'mdi:label-multiple-outline', T('lm_btn'), T('lm_btn_t'), 'labels'], ['snap-open', 'mdi:camera-timer', T('snap_btn'), T('snap_btn_t'), 'snapshots'],
        ['rep-open', 'mdi:swap-horizontal-bold', T('rep_menu_btn'), T('rep_menu_t'), 'replace'], ['tw-open', 'mdi:code-braces-box', T('tw_menu_btn'), T('tw_menu_t'), 'studio'],
        // (0.38.0rc9) the project's blueprints, to read, save and import
        ['bp-open', 'mdi:file-document-multiple-outline', T('bp_title'), T('bp_nav_t'), 'blueprints']];
    },
    // in sight: as the person left it; before that, only while there are no functions to make room for
    _navMore() { const u = this._data.ui; return u.navMore != null ? u.navMore : !this._data.functions.length; },
    _renderList() {
      if (!this._data) return;
      this._$.board.classList.toggle('tight', !!this._data.ui.tight);
      this._$.board.classList.toggle('nolist', this._compact ? !this._listOpen : !this._data.ui.list);
      const items = this._fnOrder().map((lid) => {
        const l = this._labelMap.get(lid);
        if (!l) return '';
        const mem = this._ents.filter((e) => (e.labels || []).includes(lid));
        const devs = this._devs.filter((d) => (d.labels || []).includes(lid)).length;
        const unav = mem.some((e) => this._hass.states[e.entity_id] && this._hass.states[e.entity_id].state === 'unavailable');
        const txt = [this._countText(mem.map((e) => e.entity_id)), devs ? P('n_devices', devs) : ''].filter(Boolean).join(' · ');
        return `<div class="fnrow"><button class="fn ${lid === this._data.ui.current && !this._page ? 'cur' : ''}" data-fn="${esc(lid)}"><ha-icon icon="${esc(l.icon || 'mdi:puzzle-outline')}" style="color:${cssColor(l.color)}"></ha-icon><span class="fnt"><span class="fnn">${esc(l.name)}</span><span class="fnc">${txt.split(' · ').map((x, i, all) => html`<span class="nw">${x}${i < all.length - 1 ? ' ·' : ''}</span>`).join(' ') || 'empty'}</span></span>${this._probCount(lid) ? this._probBadge(this._probCount(lid)) : unav ? `<span class="dot warn" title="${T('something_in_this_function_is')}"></span>` : ''}</button><button class="ib fnmore" data-act="fn-menu" data-label="${esc(lid)}" title="${T('edit_hide_or_delete', { name: esc(l.name) })}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button></div>`;
      }).join('');
      // (0.37.0) the column is navigation: Home and the whole-home tools above, then the functions (the only part that
      // scrolls), the mode and Help at the foot
      const more = this._navMore(), stale = this._hhStale(), on = (name) => (this._page && this._page.page === name ? ' cur" aria-current="page' : '');
      const nv = (act, icon, text, title, extra = '', cls = '') => `<button class="lbtn${cls}" ${act} title="${title}"><ha-icon icon="${icon}"></ha-icon><span class="lbt">${text}</span>${extra}</button>`;
      this._put(this._$.list, `<nav class="lnav" aria-label="${T('nav_a')}">`
        + (this._data.functions.length ? nv('data-act="go-home"', 'mdi:home-outline', T('home_title'), T('home_nav_t'), '', on('home')) : '')
        + (this._data.functions.length > 1 ? nv('data-act="fm-open"', 'mdi:map-outline', T('fm_title'), T('fm_nav_t'), '', on('map')) : '')
        // (the import, always a click away: it left the column in phase 1 and was then only on Home while something
        // was unsorted, and in a function's Add menu)
        + nv('data-act="import"', 'mdi:import', T('sort_title'), T('sort_nav_t'), '', on('sort'))
        + nv('data-act="hh-open"', 'mdi:heart-pulse', T('hh_btn'), stale ? T('hh_btn_stale_t') : T('hh_btn_t'), stale ? `<span class="hhdot" aria-hidden="true"></span><span class="srt">${T('hh_btn_stale')}</span>` : '', (stale ? ' hhstale' : '') + on('health'))
        + `<button class="lbtn navmore" data-act="nav-more" aria-expanded="${more}" title="${T('nav_more_t')}"><ha-icon icon="mdi:tools"></ha-icon><span class="lbt">${T('nav_more')}</span><ha-icon icon="${more ? 'mdi:chevron-up' : 'mdi:chevron-down'}"></ha-icon></button>`
        // (the page showing keeps its button in sight)
        + this._navRest().filter((x) => more || on(x[4])).map((x) => nv(`data-act="${x[0]}"`, x[1], x[2], x[3], '', ' sub' + on(x[4]))).join('')
        + `</nav><div class="lhead"><span>${T('functions')}</span><span><button data-act="newfn" title="${T('new_empty_function')}"><ha-icon icon="mdi:plus"></ha-icon></button></span></div>`
        + `<button class="lfind" data-act="pal-open" aria-haspopup="dialog" title="${T('pal_t')}"><ha-icon icon="mdi:magnify"></ha-icon><span>${T('pal_ph')}</span><kbd aria-hidden="true">/</kbd></button><div class="fns">${items || `<div class="muted pad">${T('no_functions_yet_press_import')}</div>`}</div><div class="lfoot"><button class="lbtn" data-act="about" title="${T('about_and_what_the_board')}"><ha-icon icon="mdi:lifebuoy"></ha-icon><span class="lbt">${T('help_diag')}</span></button><div class="ver"><span>${T('functions_board_v', { version: VERSION })}</span></div></div>`);
      this._pageRefresh();
    },
    // go to a thing in one of its functions: the one named, else the open one, else its first
    _findGo(key, label) {
      const r = this._pickIndex().find((x) => x.key === key);
      const fns = r ? r.labels.filter((l) => this._data.functions.includes(l)) : [];
      const to = label || (fns.includes(this._data.ui.current) ? this._data.ui.current : fns[0]);
      if (!to) return false;
      if (this._compact) this._listOpen = false;
      this._closeDrawer();
      if (to === this._data.ui.current && this._model && this._model.nodes.has(key)) { this._pageToBoard(); this._select(key); this._inspFollow(true); this._centerOn(key); this._renderList(); return true; }
      this._pendingSelect = key;
      this._open(to);
      return true;
    },
    async _findTo(key, label) {
      this._closeMenu();
      const r = await this._labelMany([key], label, true);
      if (!r.done.length) { this._toast(T('could_not_add_2', { why: (r.skipped[0] || {}).why || '' })); return; }
      await this._loadRegistries();
      this._pidx = null;
      const mv = this._movedNote(r.moved, label);
      this._toast(T('added_to_4', { fnName: this._fnName(label) }) + mv.text, [{ text: T('undo'), fn: this._undoLast() }].concat(mv.acts));
      this._findGo(key, label);
    },

    /* ---------- hide and delete (8.2): kept visibly apart, each with its own words ---------- */
    _fnMenu(btn, label) {
      if (this._menuEl && this._menuAnchor === btn) { this._closeMenu(); return; }
      this._menu(btn, [
        { act: 'fnm-edit', data: { label }, icon: 'mdi:pencil-outline', text: T('edit_name_icon_colour') },
        ...(this._data.functions.length > 1 ? [{ act: 'fnm-map', data: { label }, icon: 'mdi:map-outline', text: T('fnm_map'), title: T('fm_nav_t') }] : []),
        { act: 'fnm-hide', data: { label }, icon: 'mdi:eye-off-outline', text: T('hide_from_board'), title: T('the_label_everything_in_it') },
        { sep: true },
        { act: 'fnm-del', data: { label }, icon: 'mdi:label-off-outline', text: T('delete_function_2'), title: T('deletes_the_label_and_the') },
        { act: 'fnm-delall', data: { label }, icon: 'mdi:delete-outline', text: T('delete_function_and_its_items'), title: T('also_deletes_its_automations_scripts') },
      ], this._fnName(label));
    },

};
