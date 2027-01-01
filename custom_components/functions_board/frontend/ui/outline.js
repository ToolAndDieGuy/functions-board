import { OUTLINE_SORTS, P, T, btn, esc, helpBtn, outlineFind, outlineGroups, outlineSections, outlineSort, seg } from '../lib/index.js';

/* The outline.

       part: outline: a function as a list (0.37.0), beside its board: the same pieces as rows under what each is to
       the function (lib/outline.js), with its state, what it's wired to and its problems. It reads the model the board
       builds and nothing else, so the two can't disagree; a row selected is the box selected (_sel), and the box's bar
       is the row's (it moves into the row). Owns _ol: { q, sort, rove, sel, label }. */
export const outlinePart = {
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        actions: {
          'ol-view': (el) => { this._olSet(el.dataset.v); },
          'ol-row': (el) => { this._olPick(el.dataset.key); },
          'ol-clear': () => { this._olClear(); },
          // (0.39.0b7) on a phone the list's head (find, the order) waits behind a button of the jump bar (no focus
          // in the field: it would bring the keyboard up, and hide the order)
          'ol-find': () => { const S = this._ol; S.find = !S.find; if (!S.find) S.q = ''; this._olDraw(); },
          // (0.39.0b6) to a section of the list: it comes to the top, and its heading has the focus
          'ol-jump': (el) => { const s = this._$.outline.querySelector(`.olsec[data-key="${el.dataset.v}"]`), h = s && s.querySelector('.olh'); if (s) { s.scrollIntoView({ block: 'start' }); if (h) h.focus({ preventScroll: true }); } },
          'ol-bg': () => { if (this._sel) { this._select(null); this._inspFollow(true); } },
        },
        change: (t) => this._olChange(t),
        input: (t) => this._olInput(t),
      };
    },
    // which view of a function shows, 'board' or 'list': kept per person, apart for a wide board, a narrow one and a
    // dashboard card. A narrow board (a phone) opens on the list until told otherwise.
    _olKey() { return this._mode() === 'card' ? 'card' : this._compact ? 'narrow' : 'wide'; },
    _olView() {
      const v = ((this._data && this._data.ui.outline) || {})[this._olKey()];
      return v === 'list' || v === 'board' ? v : this._olKey() === 'narrow' ? 'list' : 'board';
    },
    _olOn() { return !!this._model && this._olView() === 'list'; },
    _olSet(v) {
      if (v !== 'list' && v !== 'board') return;
      const u = this._data.ui;
      u.outline = Object.assign({}, u.outline, { [this._olKey()]: v });
      this._save();
      this._olApply();
      // back on the board, the box selected in the list is in sight
      if (v === 'board' && this._sel) this._showBox(this._sel);
    },
    // the switch, in the header beside the function's name (_renderHeader hides it while a page shows)
    _olSwitch() {
      const el = this._$.viewsw;
      if (!el) return;
      const opt = (v, icon, text, tip) => [v, `<ha-icon icon="${icon}"></ha-icon><span>${text}</span>`, tip];
      this._put(el, seg({ act: 'ol-view', value: this._olView(), label: T('ol_view_a'), cls: 'olsw',
        options: [opt('board', 'mdi:sitemap-outline', T('ol_board'), T('ol_board_t')), opt('list', 'mdi:view-list-outline', T('ol_list'), T('ol_list_t'))] }));
    },
    // the view chosen, put on the page: the list over the board (which keeps its place and its state underneath, out
    // of reach of the keyboard), or off
    _olApply(quiet) {
      const want = this._olView() === 'list' && !!(this._data && this._data.ui.current && this._data.functions.length), on = want && !!this._model;
      this._$.vp.classList.toggle('ol', want);
      this._$.world.inert = want;
      this._$.outline.hidden = !want;
      this._olSwitch();
      if (on) this._olDraw();
      else this._put(this._$.outline, '');
      if (!quiet) this._renderNodebar();
    },
    // the rows: every piece the board shows (the Show menu's choices and an open section apply), but no test button
    _olRows() {
      const m = this._model, vis = this._visibleKeys();
      const nodes = [...vis].map((k) => m.nodes.get(k)).filter(Boolean);
      const groups = outlineGroups(nodes, this._visEdges({ all: true }));
      return nodes.filter((n) => groups.has(n.key)).map((n) => {
        const st = this._stOf(n.key), logic = n.domain === 'automation' || n.domain === 'script';
        const at = st ? Date.parse((logic ? st.attributes && st.attributes.last_triggered : st.last_changed) || '') || null : null;
        return { key: n.key, name: n.name, group: groups.get(n.key), prob: n.prob === 'error' ? 2 : n.prob ? 1 : 0, at, text: this._tagOf(n.key), n };
      });
    },
    _olRowHtml(r, rove) {
      const n = r.n, V = this._ver && this._ver.diff, vd = V ? (V.changed.has(n.key) ? 'chg' : V.only.has(n.key) ? 'only' : '') : '';
      const probs = n.prob ? this._probTitle(n.key).split('\n').filter(Boolean) : [];
      const wired = this._conn && this._conn.get(n.key);
      const home = n.kind === 'outside' || n.kind === 'suggest' ? this._homeSay(n.key, this._model.label) : '';
      return `<li class="olli" data-key="${esc(n.key)}"><div class="olrow k-${esc(n.kind)}" role="button" tabindex="${n.key === rove ? 0 : -1}" aria-pressed="${n.key === this._sel}" data-act="ol-row" data-key="${esc(n.key)}">`
        + `<ha-icon class="ic" icon="${esc(n.icon)}"></ha-icon><span class="olt"><span class="olname">${esc(n.name)}</span><span class="olsub"></span></span>`
        + '<span class="oltags">' + (vd ? `<span class="oltag vd-${vd}">${vd === 'chg' ? T('ver_changed_tag') : T('ver_only_tag')}</span>` : '')
        + (!this._ver && this._draftRow(n.key) ? `<span class="oltag oldft" title="${this._draftGone(n.key) ? T('dft_tag_gone_t') : T('dft_tag_t')}">${this._draftGone(n.key) ? T('dft_tag_gone') : T('dft_tag')}</span>` : '')
        + (n.kind === 'outside' ? `<span class="oltag olout" title="${T('ol_outside_t')}">${T('ol_outside')}</span>` : '')
        + (home ? `<span class="oltag olhome" title="${esc(T('ol_home_t', { fn: home }))}">${esc(T('ol_home', { fn: home }))}</span>` : '')
        + `<span class="oltag">${esc(r.text)}</span></span>`
        + (wired ? `<span class="olwire">${esc(wired)}.</span>` : '')
        + (probs.length ? `<span class="olprob p-${esc(n.prob)}"><ha-icon icon="${n.prob === 'error' ? 'mdi:alert-circle' : 'mdi:alert'}"></ha-icon><span>${esc(probs[0])}${probs.length > 1 ? ' ' + esc(P('ol_more_probs', probs.length - 1)) : ''}</span></span>` : '')
        + '</div></li>';
    },
    _olDraw() {
      if (!this._olOn()) return;
      const S = this._ol || (this._ol = { q: '', sort: 'role', rove: null, sel: null, label: null });
      // another function: its own search (the order chosen stays)
      if (S.label !== this._model.label) { S.label = this._model.label; S.q = ''; S.find = false; S.rove = null; }
      const all = this._olRows(), rows = outlineSort(outlineFind(all, S.q), S.sort);
      if (!rows.some((r) => r.key === S.rove)) S.rove = (rows.find((r) => r.key === this._sel) || rows[0] || {}).key || null;
      // (0.39.0b6) with the pieces under what each is to the function: a button per section, with how many, that goes there
      const secs = S.sort === 'role' && rows.length ? outlineSections(rows) : [];
      const shut = !!this._compact && secs.length > 1 && !S.find && !S.q;
      const names = { role: T('ol_sort_role'), name: T('ol_sort_name'), problems: T('ol_sort_problems'), recent: T('ol_sort_recent') };
      const head = `<div class="olhead${shut ? ' shut' : ''}"><div class="olfind"><ha-icon icon="mdi:magnify"></ha-icon><input class="olq" type="search" placeholder="${T('ol_find')}" aria-label="${T('ol_find_a')}" title="${T('ol_find_a')}" value="${esc(S.q)}"></div>`
        + `<label class="olsortl"><span class="srt">${T('ol_sort_a')}</span><select class="olsort" aria-label="${T('ol_sort_a')}">${OUTLINE_SORTS.map((k) => `<option value="${k}"${k === S.sort ? ' selected' : ''}>${names[k]}</option>`).join('')}</select></label>`
        + `<span class="oln muted" role="status">${esc(rows.length === all.length ? P('ol_n', all.length) : T('ol_n_of', { n: rows.length, total: all.length }))}</span>${helpBtn('board#the-list', T('ol_help'))}</div>`;
      const list = (rs) => `<ul class="ollist">${rs.map((r) => this._olRowHtml(r, S.rove)).join('')}</ul>`;
      const title = { in: [T('ol_g_in'), T('ol_g_in_t')], logic: [T('ol_g_logic'), T('ol_g_logic_t')], mid: [T('ol_g_mid'), T('ol_g_mid_t')], out: [T('ol_g_out'), T('ol_g_out_t')], loose: [T('ol_g_loose'), T('ol_g_loose_t')], related: [T('ol_g_related'), T('ol_g_related_t')] };
      const jump = secs.length > 1 ? `<nav class="jump oljump" aria-label="${T('jump_a')}">${this._compact ? `<button class="olfb" data-act="ol-find" aria-expanded="${!shut}" aria-label="${T('ol_find_open')}" title="${T('ol_find_open')}"><ha-icon icon="mdi:filter-variant"></ha-icon></button>` : ''}${secs.map((s) => `<button data-act="ol-jump" data-v="g-${s.group}">${title[s.group][0]}<span>${s.rows.length}</span></button>`).join('')}</nav>` : '';
      let body;
      if (!all.length) body = `<p class="olnone muted"><b>${T('nothing_in_this_function_yet')}</b><br>${T('add_pieces_with_automation_script')}</p>`;
      else if (!rows.length) body = `<p class="olnone muted" role="status">${esc(T('ol_none', { q: S.q }))} ${btn({ kind: 'text', act: 'ol-clear', text: T('clear') })}</p>`;
      else if (S.sort === 'role') body = secs.map((s) => `<section class="olsec" data-key="g-${s.group}" aria-label="${esc(title[s.group][0])}"><h3 class="olh" tabindex="-1"><span>${title[s.group][0]}</span><span class="fbn">${s.rows.length}</span><small>${title[s.group][1]}</small></h3>${list(s.rows)}</section>`).join('');
      else body = list(rows);
      this._olTop();
      this._put(this._$.outline, head + jump + `<div class="olbody" aria-label="${T('ol_rows_a')}" role="group">${body}</div>`);
      this._olStates();
      this._olMark();
    },
    // the version tabs with their strip, and a section's bar, lie over the top of the board: the list starts under them (asked as they
    // change too: core's _watchSizes)
    _olTop() {
      const room = (x, gap) => (x.hidden || !x.offsetHeight ? 0 : x.offsetHeight + gap), top = room(this._$.vtabs, 16) + room(this._$.secbar, 12), pad = top ? top + 'px' : '';
      if (this._$.outline.style.paddingTop !== pad) this._$.outline.style.paddingTop = pad;
    },
    // what each row says of its piece now (its state line and marks), kept up with the states as the boxes are
    _olStates() {
      if (!this._olOn()) return;
      const m = this._model;
      this._$.outline.querySelectorAll('.olrow').forEach((el) => {
        const n = m.nodes.get(el.dataset.key);
        if (!n) return;
        const s = this._status(n), sub = el.querySelector('.olsub');
        if (sub && sub.textContent !== s.text) sub.textContent = s.text;
        el.classList.toggle('off', !!s.off);
        el.classList.toggle('warn', !!s.warn);
        el.classList.toggle('running', !!s.run);
      });
    },
    // the row of the box selected: pressed, in sight when the selection is new, with room under it for the bar
    _olMark() {
      if (!this._olOn()) return;
      const S = this._ol, lit = this._lit;
      let row = null, now = null;
      this._$.outline.querySelectorAll('.olrow').forEach((el) => {
        const k = el.dataset.key, on = k === this._sel, isNow = !!lit && lit.now === k;
        if (el.getAttribute('aria-pressed') !== String(on)) el.setAttribute('aria-pressed', String(on));
        el.classList.toggle('sel', on);
        // a moment picked on a timeline (a run, a step of the debugger, the sandbox or Why?): the rows that led to it
        // are marked, the newest of them as now, and the rest fade
        el.classList.toggle('lit', !!lit && lit.keys.has(k));
        el.classList.toggle('unlit', !!lit && !lit.keys.has(k));
        el.classList.toggle('now', isNow);
        if (isNow) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
        if (on) row = el;
        if (isNow) now = el;
      });
      if (now && S && S.now !== lit.now) now.scrollIntoView({ block: 'nearest' });
      else if (row && S && S.sel !== this._sel) row.scrollIntoView({ block: 'nearest' });
      if (S) { S.sel = this._sel || null; S.now = (lit && lit.now) || null; }
      this._olPad();
    },
    // beside an open drawer (it lies over the board's right side on a wide board), the list keeps to what's left
    _olFit() {
      const ol = this._$.outline, gap = this._compact ? 0 : this._$.vp.clientWidth - this._openWidth();
      const r = gap > 0 ? gap + 'px' : '';
      if (ol.style.right !== r) ol.style.right = r;
      this._olPad();
    },
    // room under the last row for the bar of what is lit, so it never hides a row
    _olPad() {
      const b = this._$.litbar, d = this._$.drawer;
      // (a phone's sheet covers the foot of the list: the rows end above it, so the last can be scrolled into sight)
      const sheet = this._olOn() && d.classList.contains('sheet') && !d.classList.contains('full') && !d.hidden ? d.offsetHeight : 0;
      const bar = this._olOn() && !b.hidden && !b.classList.contains('covered') ? b.offsetHeight + 24 : 0, pad = sheet + bar ? sheet + bar + 'px' : '';
      if (this._$.outline.style.paddingBottom !== pad) this._$.outline.style.paddingBottom = pad;
    },
    // typed into the find field, or another order picked
    _olInput(t) {
      if (!t.classList || !t.classList.contains('olq')) return false;
      this._ol.q = t.value;
      this._olDraw();
      this._renderNodebar();
      return true;
    },
    _olChange(t) {
      if (!t.classList || !t.classList.contains('olsort')) return false;
      this._ol.sort = OUTLINE_SORTS.includes(t.value) ? t.value : 'role';
      this._olDraw();
      this._renderNodebar();
      return true;
    },
    _olClear() {
      this._ol.q = '';
      this._olDraw();
      this._renderNodebar();
      const q = this._$.outline.querySelector('.olq');
      if (q) q.focus();
    },
    // a row clicked: its box selected (again: let go)
    _olPick(key) {
      if (this._ol) this._ol.rove = key;
      this._$.outline.querySelectorAll('.olrow').forEach((el) => { el.tabIndex = el.dataset.key === key ? 0 : -1; });
      this._select(this._sel === key ? null : key);
      this._inspFollow(true);
    },
    // the keys on a row: Up and Down (Home, End) move between rows, Space selects, Enter opens it as a box's does
    _olKeyOn(e, t) {
      if (!t || !t.classList || !t.classList.contains('olrow') || !this._olOn()) return false;
      const rows = [...this._$.outline.querySelectorAll('.olrow')], i = rows.indexOf(t);
      const to = e.key === 'ArrowDown' ? rows[i + 1] : e.key === 'ArrowUp' ? rows[i - 1] : e.key === 'Home' ? rows[0] : e.key === 'End' ? rows[rows.length - 1] : null;
      if (/^(ArrowDown|ArrowUp|Home|End)$/.test(e.key)) {
        e.preventDefault();
        if (to && to !== t) { rows.forEach((el) => { el.tabIndex = el === to ? 0 : -1; }); this._ol.rove = to.dataset.key; to.focus(); }
        return true;
      }
      if (e.key === 'Enter') { e.preventDefault(); const n = this._model.nodes.get(t.dataset.key); if (n) this._editOrOpen(n); return true; }
      if (e.key === ' ') { e.preventDefault(); this._olPick(t.dataset.key); return true; }
      // from the selected row, Tab goes to its actions in the panel
      if (e.key === 'Tab' && !e.shiftKey && t.dataset.key === this._sel && this._inspFocus()) { e.preventDefault(); return true; }
      return false;
    },
};
