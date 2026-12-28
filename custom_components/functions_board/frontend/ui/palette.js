import { btn, cssColor, esc, palFind, palRecent, STORE, T, VER_OK_ACTS } from '../lib/index.js';

export const palettePart = {
    /* ======================================================================================================
       part: palette: find or do anything (0.39.0): one field for every function, page, thing in the home and what can be done
       now, reached from the column's field, the header's button when the column is away, or the / key. It took the place of the
       column's own search (0.4.4). An action it lists is the button's own: the same handler, through the same door (_doAct). Owns
       _pal (PARTS): { q, i: the row marked, rows, add: the thing being added to a function, back: what had the focus } or null
       ====================================================================================================== */
    plug() {
      return {
        state: () => { this._pal = null; },
        actions: {
          'pal-open': () => { this._palOpen(); },
          'pal-go': (el) => this._palGo(+el.dataset.i),
          'pal-x': () => { this._palClose(); },
          'pal-back': () => { this._pal.add = null; this._pal.q = this._pal.was || ''; this._palDraw(true); },
        },
        input: (t) => { if (!t.classList.contains('palin') || !this._pal) return false; this._pal.q = t.value; this._pal.i = 0; this._palList(); return true; },
      };
    },
    _palOpen() {
      if (!this._data || !this._$.modal.hidden) return;
      this._closeMenu();
      const a = this.shadowRoot.activeElement;
      this._pal = { q: '', was: '', i: 0, rows: [], add: null, back: a && a !== this ? a : null };
      if (this._compact && this._listOpen) { this._listOpen = false; this._renderList(); }
      this._palDraw(true);
      this._$.modal.hidden = false;
      this._palFocus();
    },
    _palFocus() { const i = this._$.modal.querySelector('.palin'); if (i) { i.focus(); i.select(); } },
    _palClose() {
      const back = this._pal && this._pal.back;
      this._closeModal();
      this._pal = null;
      if (back && back.isConnected) back.focus();
    },
    // a function opened: it is among the last ones
    _palSeen(label) { const u = this._data.ui, to = palRecent(u.recent, label); if (JSON.stringify(to) !== JSON.stringify(u.recent)) u.recent = to; },
    // ---- what there is
    _palFns() {
      return this._fnOrder().filter((l) => this._labelMap.has(l)).map((l) => { const x = this._labelMap.get(l); return { kind: 'fn', id: l, name: x.name, more: x.description || '', icon: x.icon || 'mdi:puzzle-outline', color: x.color, sub: T('pal_fn') }; });
    },
    _palPages() {
      const p = (act, icon, name, more) => ({ kind: 'page', act, icon, name, more, sub: more });
      return [this._data.functions.length ? p('go-home', 'mdi:home-outline', T('home_title'), T('home_nav_t')) : null, this._data.functions.length > 1 ? p('fm-open', 'mdi:map-outline', T('fm_title'), T('fm_nav_t')) : null,
        ...this._navTools().map((x) => p(x[0], x[1], x[2], x[3])), p('about', 'mdi:lifebuoy', T('help_diag'), '')].filter(Boolean);
    },
    // what can be done with what is showing. Each is a button that is there anyway: its act and data
    _palActs() {
      const cur = this._data.ui.current, open = !!(cur && this._model && !this._page), a = (act, icon, name, more = '', data = {}) => ({ kind: 'act', act, icon, name, more, sub: '', data });
      const lens = this._lensOf(), out = [];
      if (open) {
        const nm = this._fnName(cur), sub = (l) => l.map((x) => Object.assign(x, { sub: nm }));
        out.push(...sub([a('fn-tune', 'mdi:tune-variant', T('pal_edit'), T('tune_fn_btn_t')),
          a('lens', 'mdi:timeline-clock-outline', T('pal_history'), T('lens_history_t'), { v: 'history' }), a('lens', 'mdi:flask-outline', T('pal_sandbox'), T('sbx_button_t'), { v: 'sandbox' }),
          this._verOK() ? a('lens', 'mdi:history', T('pal_versions'), T('ver_button_t'), { v: 'versions' }) : null,
          this._checksOf(cur).length ? a('chk-run', 'mdi:play-box-multiple-outline', T('pal_checks'), T('chk_run_all_t')) : null,
          a('problems', 'mdi:alert-circle-outline', T('pal_problems'), T('prob_chip_t')),
          this._data.functions.length > 1 ? a('fnm-map', 'mdi:map-outline', T('fnm_map'), T('fm_nav_t'), { label: cur }) : null,
          a('add-menu', 'mdi:plus', T('pal_add'), T('add_menu_t')),
          this._olOn() ? a('ol-view', 'mdi:sitemap-outline', T('pal_board'), T('ol_board_t'), { v: 'board' }) : a('ol-view', 'mdi:view-list-outline', T('pal_list'), T('ol_list_t'), { v: 'list' }),
          this._$.pause.hidden ? null : a('pause', 'mdi:pause-circle-outline', T('pal_pause', { what: this._$.pause.textContent.trim() }), this._$.pause.title || '')].filter((x) => x && !(x.act === 'lens' && x.data.v === lens))));
        if (this._sel && !this._olOn()) out.push(a('fit-sel', 'mdi:image-filter-center-focus', T('fit_sel')));
        if (this._dw.state && !this._compact) out.push(a('sheet-size', 'mdi:arrow-expand-horizontal', this._inspFull() ? T('side_small') : T('side_full')));
      }
      out.push(a('newfn', 'mdi:plus-box-outline', T('new_empty_function')));
      out.push(a('tight', this._data.ui.tight ? 'mdi:check' : 'mdi:format-line-spacing', T('tight'), T('tight_t')));
      return this._ver ? out.filter((x) => VER_OK_ACTS.test(x.act)) : out;
    },
    // everything in the home, a row for each function it is in: the function it goes to is said, not guessed
    _palThings() {
      const fset = new Set(this._data.functions), rank = { automation: 0, script: 1, helpers: 2, devices: 3, entities: 4 }, cur = this._data.ui.current;
      // (0.39.0b10) what the board itself makes for a function (its device, its version, its pause: a dozen of each) isn't one more thing to
      // put in a function; the function is in the list. One somebody did put in a function is there like anything else
      const own = (r) => r.ints.length > 0 && r.ints.every((x) => x === STORE) && !r.labels.some((l) => fset.has(l));
      return this._pickIndex().filter((r) => !r.diag && !own(r)).flatMap((r) => {
        const fns = r.labels.filter((l) => fset.has(l)).sort((x, y) => (y === cur) - (x === cur)), id = r.key.startsWith('device:') ? r.sub : r.key;
        const one = (l) => ({ kind: 'thing', key: r.key, label: l, name: r.name, more: r.hay, rank: rank[r.type] + (l ? 0 : 5), tag: r.tag, sub: [id, l ? T('pal_in', { fn: this._fnName(l) }) : T('in_no_function_yet')].filter(Boolean).join(' · ') });
        return fns.length ? fns.map(one) : [one(null)];
      });
    },
    // ---- drawn. With nothing typed: where you were, and where to go. What can be done with the open function is a few letters
    // away; listed unasked only on a phone, where its buttons aren't all in sight (on a wide screen they are right above)
    _palRows() {
      const P = this._pal, q = P.q.trim();
      if (P.add) return [{ h: '', rows: q ? palFind(q, this._palFns()) : this._palFns() }];
      if (q) return [{ h: '', rows: palFind(q, [...this._palFns(), ...this._palActs(), ...this._palPages(), ...this._palThings()]) }];
      const fns = new Map(this._palFns().map((f) => [f.id, f])), cur = !this._page && this._data.ui.current, acts = this._palActs(), here = acts.filter((r) => r.sub).map((r) => Object.assign({}, r, { sub: '' }));
      return [{ h: T('pal_h_recent'), rows: (this._data.ui.recent || []).filter((l) => l !== cur && fns.has(l)).slice(0, 5).map((l) => Object.assign({}, fns.get(l), { sub: '' })) },
        { h: T('pal_h_here', { fn: esc(this._fnName(cur || '')) }), rows: this._compact ? here : [] }, { h: T('pal_h_do'), rows: acts.filter((r) => !r.sub) }, { h: T('pal_h_pages'), rows: this._palPages() }].filter((g) => g.rows.length);
    },
    _palDraw(fresh) {
      const P = this._pal, m = this._$.modal, say = P.add ? T('pal_add_to', { name: P.add.name }) : T('pal_title');
      if (fresh) {
        P.i = 0;
        m.innerHTML = `<div class="dlg fbdlg pal" role="dialog" aria-modal="true" aria-label="${esc(say)}"><div class="palhd">${P.add ? btn({ kind: 'icon', act: 'pal-back', icon: 'mdi:arrow-left', label: T('back') }) : '<ha-icon icon="mdi:magnify" aria-hidden="true"></ha-icon>'}`
          + `<input class="palin" type="text" role="combobox" aria-expanded="true" aria-controls="fbpal" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${esc(P.add ? say : T('pal_ph'))}" aria-label="${esc(say)}" value="${esc(P.q)}">${btn({ kind: 'icon', act: 'pal-x', icon: 'mdi:close', label: T('close') })}</div>`
          + `<div class="pallist" id="fbpal" role="listbox" aria-label="${esc(T('pal_results'))}"></div><p class="palft muted" aria-hidden="true">${T('pal_keys')}</p><span class="srt" role="status"></span></div>`;
      }
      this._palList();
      if (fresh && !m.hidden) this._palFocus();
    },
    _palList() {
      const P = this._pal, box = this._$.modal.querySelector('.pallist'), inp = this._$.modal.querySelector('.palin'), groups = this._palRows();
      if (!box) return;
      P.rows = groups.flatMap((g) => g.rows);
      P.i = Math.max(0, Math.min(P.i, P.rows.length - 1));
      let i = 0;
      const one = (r) => {
        const k = i++, on = k === P.i;
        return `<div role="option" id="fbpal${k}" class="palrow${on ? ' on' : ''}" aria-selected="${on}" data-act="pal-go" data-i="${k}" data-tid="${esc([r.kind, r.id || r.key || r.act, r.label || (r.data && r.data.v) || ''].join(':'))}">`
          + (r.kind === 'thing' ? `<span class="tag">${esc(r.tag)}</span>` : `<ha-icon icon="${esc(r.icon)}"${r.color ? ` style="color:${cssColor(r.color)}"` : ''} aria-hidden="true"></ha-icon>`)
          + `<span class="paln"><b>${esc(r.name)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span></div>`;
      };
      this._put(box, groups.map((g, n) => (g.h ? `<div class="palh" role="presentation" data-tid="h${n}">${g.h}</div>` : '') + g.rows.map(one).join('')).join('') || `<p class="muted pad">${T('nothing_matches')}</p>`);
      if (P.rows.length) inp.setAttribute('aria-activedescendant', 'fbpal' + P.i); else inp.removeAttribute('aria-activedescendant');
      const st = this._$.modal.querySelector('.pal .srt'), said = P.q.trim() ? (P.rows.length ? T('pal_n', { n: P.rows.length }) : T('nothing_matches')) : '';
      if (st && st.textContent !== said) st.textContent = said;
      const at = box.querySelector('.palrow.on');
      if (at) at.scrollIntoView({ block: 'nearest' });
    },
    // the field's keys: the list is walked while the typing stays in the field
    _palKey(e) {
      const P = this._pal, n = P.rows.length, go = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      if (go && n) { e.preventDefault(); P.i = Math.abs(go) === 1 ? (P.i + go + n) % n : Math.max(0, Math.min(n - 1, P.i + go)); this._palList(); return; }
      if (e.key === 'Enter') { e.preventDefault(); this._ha.quiet(this._palGo(P.i), 'what it starts says so itself', null); return; }
      if (e.key === 'Escape') { e.preventDefault(); if (P.add) this._doAct('pal-back'); else this._palClose(); }
    },
    async _palGo(i) {
      const P = this._pal, r = P && P.rows[i];
      if (!r) return;
      if (P.add) { const k = P.add.key; this._palClose(); await this._findTo(k, r.id); return; }
      if (r.kind === 'thing' && !r.label) {
        if (!this._data.functions.length || this._ver) { this._toast(T(this._ver ? 'ver_readonly' : 'create_or_pick_a_function')); return; }
        P.add = { key: r.key, name: r.name }; P.was = P.q; P.q = '';
        this._palDraw(true);
        return;
      }
      this._palClose();
      if (r.kind === 'fn') { this._closeDrawer(); await this._open(r.id); return; }
      if (r.kind === 'thing') { await this._go({ key: r.key, fn: r.label }); return; }
      this._doAct(r.act, r.data);
    },
};
