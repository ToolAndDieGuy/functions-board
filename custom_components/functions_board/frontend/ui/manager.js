import { analyze, btn, cleanLayout, cssColor, dialog, dialogFoot, errText, esc, findHas, findWords, fold, mergeBoard, mergeKind, P, page, T, tabs, TGT_RE, uid, leadKept } from '../lib/index.js';

export const managerPart = {
    /* ======================================================================================================
       part: manager: the import manager: detected functions, labels, picking items Owns _mgr, _mgrM, _pick (PARTS): only its
       own methods use them; the other parts ask its methods.
       ====================================================================================================== */

    /* ---------- import manager: detected functions, labels, pick items ---------- */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._pick = new Set(); },
        // the import manager
        actions: {
          'add-existing': (el, { label }) => { this._openManager('pick', label || '__new'); },
          'import': () => { this._openManager('detect'); },
          // (0.37.0) a tab is an address, in the same place in history
          'mgr-tab': (el) => { this._showPage({ page: 'sort', parts: el.dataset.v === 'detect' ? [] : [el.dataset.v] }, { replace: true }); },
          'mgr-left': () => { this._mgr.leftOpen = !this._mgr.leftOpen; this._renderManager(); },
          'mgr-merge': (el) => { const o = this._mgr.offers[+el.dataset.o]; if (o) this._mgrJoin(o.parts.join(',')); },
          'mgr-to-open': (el) => this._mgrToOpen(+el.dataset.ci),
          // (0.39.0b4) whatever is ticked, merged: groups into one, groups into a function, functions into one that stays
          'mgr-merge-sel': () => this._mgrMergeSel(),
          'mgr-merge-go': () => this._mgrMergeGo(),
          'mgr-split': (el) => { const c = this._mgr.cands[+el.dataset.ci]; if (c) this._mgrJoin(c.key, true); },
          'mgr-expand': (el) => { const x = this._mgr.expanded, i = +el.dataset.ci; if (x.has(i)) x.delete(i); else x.add(i); this._renderManager(); },
          'mgr-import-one': (el) => this._mgrImport([+el.dataset.ci]),
          'mgr-import-sel': () => this._mgrImport([...this._mgr.sel]),
          'mgr-selall': () => {
            const g = this._mgr, avail = (g.cands || []).map((c, i) => i);
            g.sel = g.sel.size === avail.length ? new Set() : new Set(avail);
            this._renderManager();
          },
          'mgr-rescan': () => { this._mgr.cands = null; this._scanFunctions(); },
          'mgr-labels-add': () => this._mgrLabelsAdd(),
          'mgr-pick-add': () => this._mgrPickAdd(),
          'mgr-ptype': (el) => { this._mgr.ptype = el.dataset.ptype; this._mgr.pshow = 200; this._renderPicks(); },
          'mgr-pf-clear': () => { this._mgr.pf = { area: '', dc: '', int: '' }; this._mgr.pshow = 200; this._renderPicks(); },
          'mgr-more': () => { this._mgr.pshow = (this._mgr.pshow || 200) + 200; this._renderPicks(); },
          'mgr-pickall': () => { (this._mgr.pshownKeys || []).forEach((k) => this._pick.add(k)); this._renderPicks(); this._mgrFootRefresh(); },
        },
        change: (t) => this._mgrChange(t),
        input: (t) => this._mgrInput(t),
        pages: { sort: { draw: () => this._mgrPage(), title: () => ({ icon: 'mdi:import', text: T('sort_title') }) } },
      };
    },
    // the import manager's fields: groups and members ticked, the picks, the options
    _mgrChange(t) {
      const g = this._mgr;
      if (!g || !t.dataset) return false;
      if (t.dataset.csel != null) { const i = +t.dataset.csel; if (t.checked) g.sel.add(i); else g.sel.delete(i); this._mgrFootRefresh(); return true; }
      if (t.dataset.cmem != null) {
        const c = g.cands && g.cands[+t.dataset.cmem];
        if (!c) return true;
        if (t.checked) { c.keep.add(t.dataset.id); g.drop.delete(t.dataset.id); g.take.add(t.dataset.id); } else { c.keep.delete(t.dataset.id); g.drop.add(t.dataset.id); g.take.delete(t.dataset.id); }
        this._mgrFootRefresh();
        const card = t.closest('.cand'), cc = card && card.querySelector('.ccount');
        if (cc) cc.textContent = this._countText(c.members.filter((id) => c.keep.has(id)));
        return true;
      }
      if (t.dataset.mstay != null) { if (this._mgrM && !this._mgrM.busy) { this._mgrM.into = t.dataset.mstay; this._mgrMergeDraw(); } return true; }
      if (t.dataset.lsel != null) { if (t.checked) g.lsel.add(t.dataset.lsel); else g.lsel.delete(t.dataset.lsel); this._mgrFootRefresh(); return true; }
      if (t.hasAttribute('data-mcats')) { g.cats = t.checked; return true; }
      // (0.39.0b5) the deliberate choice: what is in another function is added here and kept there
      if (t.hasAttribute('data-mboth')) { g.both = t.checked; if (g.parts) this._mgrCands(); this._renderManager(); return true; }
      if (t.hasAttribute('data-pdiag')) { g.pdiag = t.checked; g.pshow = 200; this._renderPicks(); return true; }
      if (t.hasAttribute('data-ptarget')) { g.target = t.value; this._renderManager(); return true; }
      if (t.dataset.pf) { (g.pf || (g.pf = { area: '', dc: '', int: '' }))[t.dataset.pf] = t.value; g.pshow = 200; this._renderPicks(); const s = this._$.page.querySelector(`.pfilt [data-pf="${t.dataset.pf}"]`); if (s) s.focus(); return true; }
      if (t.dataset.pick) {
        if (t.checked) this._pick.add(t.dataset.pick); else this._pick.delete(t.dataset.pick);
        const c = this._$.page.querySelector('.chip[data-ptype="selected"] span');
        if (c) c.textContent = this._pick.size;
        this._mgrFootRefresh();
        return true;
      }
      return false;
    },
    _mgrInput(t) {
      const g = this._mgr;
      if (t.classList.contains('search')) { if (g) g.pshow = 200; this._renderPicks(t.value); return true; }
      if (g && t.dataset.cname != null) { const c = g.cands && g.cands[+t.dataset.cname]; if (c) { c.name = t.value; g.names.set(c.key, t.value); } return true; }
      if (g && t.hasAttribute('data-pnew')) { g.newName = t.value; this._mgrFootRefresh(); return true; }
      return false;
    },
    _mgrState() {
      // parts, offers: the import's grouping (_cluster); joins: the parts merged, as keys "i,j" (fixed: ones made because
      // the parts are one function already); names: rows renamed, by key; drop: pieces unticked
      if (!this._mgr) {
        this._mgr = { tab: 'detect', cands: null, parts: null, offers: [], joins: new Set(), fixed: new Set(), names: new Map(), drop: new Set(), take: new Set(), both: false,
          scanning: false, expanded: new Set(), sel: new Set(), lsel: new Set(), cats: true, busy: false, target: null, newName: '', q: '', ptype: 'all', pshow: 200, pdiag: false };
      }
      return this._mgr;
    },
    // (0.37.0) the import manager is a page, Sort into functions (/-/sort; its Labels and Pick items tabs /labels and
    // /pick). What's ticked, merged and renamed is kept between visits, as it was between openings of the dialog.
    _openManager(tab, target) {
      const g = this._mgrState();
      g.tab = tab || g.tab;
      // Pick items adds to the function on screen: every opening starts from it, never from an earlier visit
      g.target = target || this._data.ui.current || '__new';
      if (g.target !== '__new' && !this._data.functions.includes(g.target)) g.target = '__new';
      this._pick = new Set();
      this._showPage({ page: 'sort', parts: g.tab === 'detect' ? [] : [g.tab] });
    },
    // the page drawn from its address: which tab
    _mgrPage() {
      const g = this._mgrState(), want = this._page.parts[0], tab = want === 'labels' || want === 'pick' ? want : 'detect';
      if (g.target == null) { g.target = this._data.ui.current && this._data.functions.includes(this._data.ui.current) ? this._data.ui.current : '__new'; }
      if (g.target !== '__new' && !this._data.functions.includes(g.target)) g.target = '__new';
      if (!this._pick) this._pick = new Set();
      // (already showing this tab: its own actions draw it again; the list drawn again doesn't, as it didn't the dialog)
      if (this._$.page.querySelector('.mgr') && g.shown === tab) return;
      g.tab = tab;
      if (tab === 'detect' && !g.cands && !g.scanning && !g.error) this._scanFunctions(); else this._renderManager();
    },
    _renderManager() {
      const g = this._mgr, m = this._$.page;
      if (!g || !this._page || this._page.page !== 'sort') return;
      const old = m.querySelector('.mbody'), top = old ? old.scrollTop : 0;
      const tabItems = [['detect', T('detected_functions')], ['labels', T('labels')], ['pick', T('pick_items')]];
      const body = g.tab === 'detect' ? this._mgrDetect() : g.tab === 'labels' ? this._mgrLabels() : this._mgrPick();
      // filing under categories is an option of Detected functions: it sits under the list, above the footer
      const both = `<label class="chk mboth" title="${esc(T('mgr_both_t'))}"><input type="checkbox" data-mboth ${g.both ? 'checked' : ''}>${T('mgr_both')}</label>`;
      const opts = g.tab === 'detect' ? `<label class="chk mcats"><input type="checkbox" data-mcats ${g.cats ? 'checked' : ''}>${T('file_imported_pieces_under_a')}</label>${both}` : g.tab === 'pick' ? both : '';
      g.shown = g.tab;
      m.innerHTML = leadKept(m, page({ phone: this._compact, help: 'import', cls: 'mgr', lead: T('mgr_lead'),
        body: tabs({ act: 'mgr-tab', value: g.tab, label: T('mgr_tabs_a'), items: tabItems }) + `<div class="mbody">${body}</div>${opts}`,
        foot: this._mgrFoot(),
      }));
      const nb = m.querySelector('.mbody');
      if (nb && g.tab === g.lastTab) nb.scrollTop = top;
      g.lastTab = g.tab;
      if (g.tab === 'pick') {
        const s = m.querySelector('.search');
        if (s) { s.value = g.q || ''; this._clock.after('focus', 30, () => s.focus()); }
        this._renderPicks(g.q || '');
      }
    },
    // each tab's footer: what it can do, and one primary that says how many and why it's off (0.21.0)
    _mgrFoot() {
      const g = this._mgr;
      if (g.tab === 'detect') {
        // (0.39.0b4) a tick is for either: Import takes the ticked rows that have something to import, Merge all of them
        const avail = (g.cands || []).length, all = g.sel.size, n = [...g.sel].filter((i) => { const c = (g.cands || [])[i]; return c && !(c.fn && !this._mgrTodo(c).length); }).length;
        return dialogFoot({
          // (Rescan is at the head of the list now: a foot has two actions on its left at most)
          left: [btn({ kind: 'text', act: 'mgr-selall', text: all && all === avail ? T('select_none') : T('select_all'), disabled: !avail || g.busy }),
            btn({ act: 'mgr-merge-sel', icon: 'mdi:call-merge', text: all > 1 ? P('mgr_merge_n', all) : T('mgr_merge'), disabled: all < 2 || g.busy, title: T('mgr_merge_t') })],
          cancel: false,
          primary: { act: 'mgr-import-sel', text: g.busy ? T('importing_2') : n ? P('mgr_import_n', n) : T('import_selected'), disabled: !n || g.busy },
          reason: !g.busy && !n ? (all > 1 ? T('mgr_why_merge') : T('mgr_why_detect')) : '',
        });
      }
      if (g.tab === 'labels') {
        const n = g.lsel.size;
        return dialogFoot({ cancel: false, primary: { act: 'mgr-labels-add', text: n ? P('mgr_labels_n', n) : T('add_as_functions_2'), disabled: !n }, reason: n ? '' : T('mgr_why_labels') });
      }
      const n = this._pick.size, to = g.target === '__new' ? (String(g.newName || '').trim() || T('a_new_function')) : this._fnName(g.target);
      // (0.39.0b5) how many of the ticked are in another function: they move, or stay there too, as the tick above says
      const tgt = g.target !== '__new' ? g.target : null, theirs = [...this._pick].filter((k) => this._ownFns(k, tgt).length).length;
      return dialogFoot({ cancel: false, primary: { act: 'mgr-pick-add', text: n ? T('add_to_4', { n: P('n_items', n), to }) : T('add'), disabled: !n }, reason: n ? (theirs ? (g.both ? P('pick_both_n', theirs) : P('pick_move_n', theirs)) : '') : T('mgr_why_pick') });
    },
    _mgrFootRefresh() { const f = this._$.page.querySelector('.mgr .dft'); if (f && this._mgr) f.outerHTML = this._mgrFoot(); },

    _mgrDetect() {
      const g = this._mgr;
      if (g.scanning) return `<div class="muted pad">${T('tracing_every_automation_and_script')}</div>`;
      if (g.error) return `<div class="muted pad">${T('the_scan_failed', { error: esc(g.error) })}</div>`;
      if (!g.cands) return '';
      if (!g.cands.length) return `<div class="muted pad">${T('no_groups_found_groups_show')}</div>`;
      const s = g.stats, cv = s.cover;
      // (0.39.0b4) two headings, by what a row is: a function you have (one with pieces to add first), or a group that
      // isn't a function yet. Before, a third said which functions were complete, and a new group the import offered to
      // merge with a function was listed with the functions: "Go with a function you have" and "On the board" read as one
      const kind = (c) => (c.fn ? 'fns' : 'new');
      // (0.39.0b7) what there is to do comes first: functions with pieces to add, new groups, what is in neither; the functions
      // with nothing to add are last. (As scanned: a row keeps its place while its pieces are ticked and added.)
      g.cands.forEach((c) => { if (c.first == null) c.first = !!c.fn && this._mgrTodo(c).length > 0; });
      const todo = (c) => c.first, fnsFirst = g.cands.some(todo);
      const of = (k) => g.cands.map((c, i) => [c, i]).filter(([c]) => kind(c) === k).sort((a, b) => todo(b[0]) - todo(a[0]) || a[1] - b[1]).map(([c, i]) => this._candHTML(c, i)).join('');
      const H = { fns: T('mgr_h_fns'), new: T('mgr_h_new') }, sec = (k) => { const rows = of(k); return rows ? `<h4 class="mgh" data-k="${k}">${H[k]}</h4>${rows}` : ''; };
      const groups = fnsFirst ? sec('fns') + sec('new') + this._leftHTML() : sec('new') + this._leftHTML() + sec('fns');
      const rescan = btn({ kind: 'text', act: 'mgr-rescan', icon: 'mdi:refresh', text: T('rescan'), disabled: g.scanning || g.busy });
      return `<div class="hint mintro"><b>${T('of_and_of_are_in', { a: cv.a[0], a2: P('n_automations', cv.a[1]), s: cv.s[0], s2: P('n_scripts', cv.s[1]) })}</b>${rescan}</div>${fold({ key: 'how', title: T('mgr_how'), body: `<p>${T('traced_and_each_group_below', { automations: P('n_automations', s.automations), scripts: P('n_scripts', s.scripts) })}</p>` })}${groups}`;
    },
    // automations and scripts in no group and no function, each two clicks from a function (3.2)
    _leftHTML() {
      const g = this._mgr, left = g.left || [];
      if (!left.length) return '';
      const open = !!g.leftOpen;
      return `<div class="cand left"><div class="crow"><ha-icon icon="mdi:help-circle-outline"></ha-icon><span class="cname static">${T('not_in_any_function')}</span><span class="ccount">${esc(this._countText(left))}</span><span class="csrc">${T('no_wiring_or_category_ties')}</span><button class="ib" data-act="mgr-left" title="${open ? T('hide') : T('show')} them"><ha-icon icon="${open ? 'mdi:chevron-up' : 'mdi:chevron-down'}"></ha-icon></button></div>${open ? `<div class="cmem">${left.map((id) => `<div class="lrow2"><span class="tag">${esc(this._tagOf(id))}</span><span class="mn"><b>${esc(this._nameOf(id))}</b><small>${esc(id)}</small></span><button class="chip" data-act="left-add" data-id="${esc(id)}" ${this._canLabel(id) ? '' : `disabled title="${T('no_unique_id_add_id_2')}"`}>${T('add_to_3')}</button><button class="chip" data-act="left-new" data-id="${esc(id)}" ${this._canLabel(id) ? '' : 'disabled'}>${T('new_function_from_this')}</button></div>`).join('')}</div>` : ''}</div>`;
    },
    _leftAddMenu(btn, id) {
      if (!this._data.functions.length) { this._leftNew(id); return; }
      this._menu(btn, this._data.functions.map((l) => ({ act: 'left-to', data: { id, label: l }, icon: (this._labelMap.get(l) || {}).icon || 'mdi:puzzle-outline', text: this._fnName(l) })), T('add_to_2'));
    },
    async _leftTo(id, label) {
      this._closeMenu();
      const r = await this._labelMany([id], label, this._mgr ? this._mgr.cats : true);
      if (!r.done.length) { this._toast(T('could_not_add_2', { why: (r.skipped[0] || {}).why })); return; }
      this._mgr.left = this._mgr.left.filter((x) => x !== id);
      this._renderManager();
      this._toast(T('added_to_2', { nameOf: this._nameOf(id), fnName: this._fnName(label) }), [{ text: T('undo'), fn: this._undoLast() }, { text: T('go_there'), fn: () => { this._open(label); } }]);
    },
    async _leftNew(id) {
      const g = this._mgr, base = this._suggestName([id]);
      let name = base;
      for (let k = 2; this._labels.some((l) => String(l.name).toLowerCase() === name.toLowerCase()); k++) name = base + ' ' + k;
      try {
        const r = await this._importGroup(name, this._pickIcon([id]), 'indigo', [id], g ? g.cats : true);
        if (g) g.left = g.left.filter((x) => x !== id);
        await this._loadRegistries();
        this._renderList();
        this._renderManager();
        this._toast(T('created', { name }), [{ text: T('undo'), fn: this._undoLast() }, { text: T('go_there'), fn: () => { this._open(r.label); } }]);
      } catch (e) { this._toast(T('could_not_create', { message: errText(e) })); }
    },
    _candHTML(c, i) {
      const g = this._mgr, open = g.expanded.has(i), done = c.fn && !this._mgrTodo(c).length, lock = !!c.fn || g.busy;
      const src = { category: T('from_a_category'), wiring: T('from_the_wiring'), both: T('category_wiring'), nodered: T('wiring_node_red'), merged: T('merged') }[c.source] || '';
      const over = c.overlap && c.overlap.length ? c.overlap.slice(0, 2).map((o) => (g.both ? T('already_in_2', { n: o.n, fnName: esc(this._fnName(o.l)) }) : T('in_fn_2', { n: o.n, fnName: esc(this._fnName(o.l)) }))).join(' · ') : '';
      let act;
      if (done) act = `<span class="onb">${T('mgr_nothing')}</span>`;
      else if (c.fn) act = `<button class="go" data-act="mgr-import-one" data-ci="${i}" ${g.busy ? 'disabled' : ''} title="${T('label_the_pieces_that_aren', { name: esc(c.name) })}">${T('add_missing', { count: this._mgrTodo(c).length })}</button>`;
      else act = `<button class="go" data-act="mgr-import-one" data-ci="${i}" ${g.busy ? 'disabled' : ''}>${T('import_2')}</button>`;
      // merged rows say what they're made from and can be separated; offers say why two rows may be one (0.11.0)
      const made = c.parts.length > 1 ? `<div class="cmade"><span>${T('made_from')}</span>${c.parts.map((p) => `<span class="ptag">${esc(g.parts[p].label)}</span>`).join('')}${c.split ? `<button class="chip" data-act="mgr-split" data-ci="${i}" ${g.busy ? 'disabled' : ''} title="${T('separate_title')}"><ha-icon icon="mdi:call-split"></ha-icon>${T('separate')}</button>` : ''}</div>` : '';
      const offers = (c.offers || []).map((x) => `<div class="coffer"><button class="chip" data-act="mgr-merge" data-o="${x.k}" ${g.busy ? 'disabled' : ''}><ha-icon icon="mdi:call-merge"></ha-icon>${esc(T('merge_with', { name: x.rows.map((r) => g.cands[r].name).join(', ') }))}</button><span>${esc(this._mgrWhy(g.offers[x.k]))}</span></div>`).join('');
      // with a function open, a row's pieces can go into it (0.22.1)
      const cur = this._mgrOpenFn(), toOpen = cur && c.fn !== cur ? `<button class="ib" data-act="mgr-to-open" data-ci="${i}" ${g.busy ? 'disabled' : ''} title="${esc(T('mgr_to_open', { fnName: this._fnName(cur) }))}"><ha-icon icon="mdi:tray-arrow-down"></ha-icon></button>` : '';
      const nr = open ? c.nr.map((f) => `<div class="mrow2"><span class="tag">${T('node_red')}</span><span class="mn"><b>${esc(f.name)}</b><small>${esc(f.off ? T('node_red_flow_off', { tab: f.tabLabel }) : T('node_red_flow_in', { tab: f.tabLabel }))}</small></span></div>`).join('') : '';
      return `<div class="cand ${done ? 'done' : ''}" data-key="${esc(c.key)}"><div class="crow"><input type="checkbox" data-csel="${i}" ${g.sel.has(i) ? 'checked' : ''} ${g.busy ? 'disabled' : ''} title="${T('select_for_import_selected')}" aria-label="${esc(T('mgr_tick_a', { name: c.name }))}"><ha-icon icon="${esc(c.icon)}"></ha-icon><input class="cname" data-cname="${i}" value="${esc(c.name)}" ${lock ? 'disabled' : ''} title="${c.fn ? T('already_a_function') : T('function_name_click_to_rename')}"><span class="ccount">${esc(this._countText(c.members.filter((id) => c.keep.has(id))))}${c.fn && this._mgrTodo(c).length ? T('not_in_it_yet', { count: this._mgrTodo(c).length }) : ''}</span>${over ? `<span class="csrc">${over}</span>` : ''}${src ? `<span class="csrc">${src}</span>` : ''}${toOpen}<button class="ib" data-act="mgr-expand" data-ci="${i}" title="${T('the_pieces', { extra: open ? T('hide') : T('show') })}"><ha-icon icon="${open ? 'mdi:chevron-up' : 'mdi:chevron-down'}"></ha-icon></button>${act}</div>${made || offers ? `<div class="cmerge">${made}${offers}</div>` : ''}${open ? `<div class="cmem">${c.members.map((id) => this._memRow(i, c, id)).join('')}${nr}</div>` : ''}</div>`;
    },

    // every automation's and script's refs, as the import groups by them: Map(id -> Map(ref -> Set(role))). Shared with
    // Home's "Not in any function yet" (which reads what Home Assistant holds now, never a version tab's configs).
    async _scanRoles(read) {
      await this._loadRegistries();
      const ids = this._logicIds();
      const cfgs = await Promise.all(ids.map((e) => read(e)));
      const an = ids.map((id, i) => (cfgs[i] ? analyze(cfgs[i], id.startsWith('script.'), (x) => this._known(x)) : null));
      await this._resolveTargets(an.flatMap((a) => (a ? a.refs.map((r) => r.ref).filter((r) => TGT_RE.test(r)) : [])));
      const roles = new Map();
      ids.forEach((id, i) => {
        if (!an[i]) return;
        const m = new Map(), put = (ref, role) => { if (ref === id) return; if (!m.has(ref)) m.set(ref, new Set()); m.get(ref).add(role); };
        // an area, floor or label target groups by the entities it covers, not the target itself (2.2)
        an[i].refs.forEach((r) => { if (TGT_RE.test(r.ref)) this._targetEntities(r.ref, r).forEach((e) => put(e, r.role)); else put(r.ref, r.role); });
        roles.set(id, m);
      });
      return { ids, roles };
    },
    async _scanFunctions() {
      const g = this._mgr;
      g.scanning = true; g.error = null; g.sel = new Set(); g.expanded = new Set();
      this._renderManager();
      try {
        const { ids, roles } = await this._scanRoles((e) => this._fetchConfig(e));
        const cats = await this._catGroups();
        // the Node-RED flows (only while the board reads Node-RED): what they trigger on, check, change and run
        const nr = await this._nodered();
        g.roles = roles; g.catList = cats; g.ids = ids; g.nr = (nr && nr.groups) || [];
        this._mgrRecluster();
      } catch (e) { g.error = errText(e); g.cands = null; }
      g.scanning = false;
      if (this._mgr === g) this._renderManager();
    },
    _mgrRecluster() {
      const g = this._mgr, ids = g.ids;
      const r = this._cluster(g.roles, g.catList, { nodered: g.nr });
      Object.assign(g, { parts: r.parts, offers: r.offers, joins: new Set(), fixed: new Set(), names: new Map(), drop: new Set(), cands: null, sel: new Set(), expanded: new Set() });
      g.parts.forEach((p) => { p.label = p.fn ? this._fnName(p.fn) : p.name || this._suggestName([...p.ids].filter((id) => this._hass.states[id] || this._entMap.has(id))); });
      this._mgrCands();
      // what ended up in no group and no function (3.2)
      const fset = new Set(this._data.functions), grouped = new Set(g.cands.flatMap((c) => c.members));
      const inFn = (id) => ((this._entMap.get(id) || {}).labels || []).some((l) => fset.has(l));
      g.left = ids.filter((id) => !grouped.has(id) && !inFn(id)).sort((x, y) => this._nameOf(x).localeCompare(this._nameOf(y)));
      const count = (pre) => { const all = ids.filter((x) => x.startsWith(pre)); return [all.length - all.filter((x) => g.left.includes(x)).length, all.length]; };
      g.stats = { automations: ids.filter((x) => x.startsWith('automation.')).length, scripts: ids.filter((x) => x.startsWith('script.')).length, cover: { a: count('automation.'), s: count('script.') } };
    },
    // The import's rows (0.11.0): its parts, merged as the person chose (an offer taken, or Merge into…). Parts that
    // turn out to be one function already are one row. What was ticked, opened or renamed stays with its row.
    _mgrCands() {
      const g = this._mgr, n = g.parts.length, up = [...Array(n).keys()];
      const find = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
      g.joins.forEach((k) => { const ps = k.split(',').map(Number).filter((p) => p >= 0 && p < n); ps.forEach((p) => { up[find(p)] = find(ps[0]); }); });
      const groups = new Map();
      for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
      const names = new Set(this._data.functions.map((l) => this._fnName(l).toLowerCase()));
      const rows = [...groups.values()].map((ps) => {
        const P = ps.map((i) => g.parts[i]), key = ps.join(','), big = P.slice().sort((x, y) => y.ids.size - x.ids.size);
        let name = g.names.has(key) ? g.names.get(key) : P.length === 1 ? P[0].name || null : null;
        if (name == null && P.length > 1) {
          if (P.every((p) => p.cat && p.cat === P[0].cat)) name = P[0].cat;
          else if (P.length <= 3) name = T('names_and', { list: P.slice(0, -1).map((p) => p.label).join(', '), last: P[P.length - 1].label });
        }
        const c = this._candOf(new Set(P.flatMap((p) => [...p.ids])), { fn: (P.find((p) => p.fn) || {}).fn, name, cat: (big.find((p) => p.cat) || {}).cat, icon: (P.find((p) => p.icon) || {}).icon, source: P.length > 1 ? 'merged' : P[0].source }, names);
        // (0.39.0b5) what is another function's isn't taken from it unasked: unticked, until it is ticked (it moves) or
        // "keep in both" is on (it is added and stays there)
        const theirs = (id) => !g.both && !g.take.has(id) && this._ownFns(id, c.fn).length > 0;
        c.both = g.both;
        c.keep = new Set([...c.keep].filter((id) => !g.drop.has(id) && !theirs(id)));
        c.missing = c.missing.filter((id) => !g.drop.has(id));
        const mine = (k) => k.split(',').some((p) => ps.includes(+p));
        return Object.assign(c, { key, parts: ps, nr: P.flatMap((p) => p.nr || []), split: P.some((p) => !p.fn) && [...g.joins].some((k) => !g.fixed.has(k) && mine(k)) });
      });
      // rows that are the same function already made become one
      const seen = new Map();
      let again = false;
      rows.forEach((c) => {
        if (!c.fn) return;
        if (!seen.has(c.fn)) { seen.set(c.fn, c.parts[0]); return; }
        const k = seen.get(c.fn) + ',' + c.parts[0];
        g.joins.add(k); g.fixed.add(k); again = true;
      });
      if (again) return this._mgrCands();
      // (0.39.0b4: a function has a row however small, so any two can be ticked and merged)
      const list = rows.filter((c) => c.fn || c.members.length >= 2);
      const order = (c) => (!c.fn ? 0 : this._mgrTodo(c).length ? 1 : 2);
      list.sort((x, y) => order(x) - order(y) || x.parts[0] - y.parts[0]);
      // identity colours only: red, orange, amber and yellow are kept for alarm and warning states
      const SAFE = ['indigo', 'teal', 'purple', 'blue', 'green', 'cyan', 'deep-purple', 'light-blue', 'light-green', 'pink', 'brown', 'blue-grey', 'lime'];
      list.forEach((c) => { c.color = SAFE[c.parts[0] % SAFE.length]; });
      // the offers each row can take: to merge it with the rows of the offer's other parts (never two functions made)
      const rowOf = new Map();
      list.forEach((c, i) => c.parts.forEach((p) => rowOf.set(p, i)));
      list.forEach((c, i) => {
        const sigs = new Set();
        c.offers = [];
        g.offers.forEach((o, k) => {
          if (!o.parts.some((p) => c.parts.includes(p))) return;
          const others = [...new Set(o.parts.map((p) => rowOf.get(p)).filter((r) => r != null && r !== i))].sort((x, y) => x - y);
          if (!others.length || [c].concat(others.map((r) => list[r])).filter((x) => x.fn).length > 1) return;
          const sig = others.join(',');
          if (sigs.has(sig)) return;
          sigs.add(sig);
          c.offers.push({ k, rows: others });
        });
      });
      // what was ticked or opened before: a row with one of those parts
      const had = (set) => { const ps = new Set(); set.forEach((i) => (((g.cands || [])[i] || {}).parts || []).forEach((p) => ps.add(p))); return ps; };
      const sp = had(g.sel), ep = had(g.expanded);
      g.sel = new Set(); g.expanded = new Set();
      list.forEach((c, i) => {
        if (c.parts.some((p) => sp.has(p))) g.sel.add(i);
        if (c.parts.some((p) => ep.has(p))) g.expanded.add(i);
      });
      g.cands = list;
      return list;
    },
    // (0.39.0b5) what a function's row still has to add: its missing pieces that are ticked (one that is another
    // function's isn't, until it is ticked)
    _mgrTodo(c) { return c.missing.filter((id) => c.keep.has(id)); },
    // why an offer is made, in words: on the row it's shown on
    _mgrWhy(o) {
      const g = this._mgr, other = o.byPart == null ? '' : ((g.cands || []).find((c) => c.parts.includes(o.parts.find((p) => p !== o.byPart))) || {}).name || '';
      const by = o.byName, via = o.viaName;
      if (o.why === 'switches') return T('tie_switches', { by, via });
      if (o.why === 'uses') return T('tie_uses', { by, via });
      if (o.why === 'reads') return T('tie_reads', { by, via });
      if (o.why === 'starts') return T('tie_starts', { by, via, other });
      if (o.why === 'device') return T('tie_device', { via });
      return T('tie_category', { via });
    },
    // merge rows, or take a row back to its parts; then the row is where focus goes
    _mgrJoin(key, split) {
      const g = this._mgr;
      if (!g || g.busy) return;
      const first = +String(key).split(',')[0];
      if (split) [...g.joins].forEach((k) => { if (!g.fixed.has(k) && k.split(',').some((p) => String(key).split(',').includes(p))) g.joins.delete(k); });
      else g.joins.add(String(key));
      this._mgrCands();
      this._renderManager();
      const i = g.cands.findIndex((c) => c.parts.includes(first));
      const el = i >= 0 && this._$.page.querySelector(`.cand[data-key="${g.cands[i].key}"] .crow`);
      const to = el && (el.querySelector('input.cname:not([disabled])') || el.querySelector('button'));
      if (to) to.focus();
    },
    // ---- (0.39.0b4) Merge: whatever is ticked becomes one. Wiring says what belongs together by how it works; only a
    // person knows that a leak alarm, a siren and a door reminder are all "Safety".
    //  - groups only: one group, named and imported like any other (Separate takes it apart again)
    //  - a function and groups: the groups' pieces join the function, at once, as Add missing does
    //  - two functions or more: a dialog asks which one stays; the others' pieces move into it and they are deleted
    _mgrMergeSel() {
      const g = this._mgr;
      if (!g || g.busy || !g.cands) return;
      const rows = [...g.sel].sort((a, b) => a - b).map((i) => g.cands[i]).filter(Boolean), kind = mergeKind(rows);
      if (kind === 'none') return;
      if (kind === 'functions') { this._mgrMergeAsk(rows); return; }
      const first = rows[0].parts[0], n = rows.length;
      g.sel = new Set();
      this._mgrJoin(rows.flatMap((r) => r.parts).join(','));
      const i = g.cands.findIndex((c) => c.parts.includes(first));
      if (kind === 'groups') { this._toast(P('mgr_merged_said', n)); return; }
      if (i >= 0) this._mgrImport([i]);
    },
    // which pieces carry a function's label, as the registries have them now
    _mgrHolders(label) {
      return this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => ({ reg: 'entity', id: e.entity_id }))
        .concat([...this._devMap.values()].filter((d) => (d.labels || []).includes(label)).map((d) => ({ reg: 'device', id: d.id })));
    },
    async _mgrMergeAsk(rows) {
      const g = this._mgr, fns = rows.filter((r) => r.fn), groups = rows.filter((r) => !r.fn);
      const M = this._mgrM = { fns: fns.map((r) => ({ label: r.fn, name: this._fnName(r.fn) })), groups: groups.map((r) => ({ name: r.name, ids: r.members.filter((id) => r.keep.has(id) && this._canLabel(id)) })), into: null, busy: false, err: '', vers: {}, used: {}, parked: {} };
      // the one with most in it stays, unless another is chosen
      M.fns.forEach((f) => { f.holders = this._mgrHolders(f.label); });
      M.into = M.fns.slice().sort((a, b) => b.holders.length - a.holders.length)[0].label;
      this._mgrMergeDraw();
      // what each has besides its pieces: saved versions (the integration's), pieces parked for it, and whatever uses
      // the entities Home Assistant has for the function itself (its Status, its Version): they go with a function
      await this._ha.quiet(this._parkedRead(), 'without it the dialog says nothing of parked pieces: a function with some can only be the one that stays', null);
      const read = await this._ha.quiet(this._impactRead(false), 'without it the dialog can\'t say what uses a function\'s own entities', null);
      for (const f of M.fns) {
        const r = await this._ws({ type: 'functions_board/versions', label: f.label }, { optional: 'a function with no versions answers an empty list; unread, the dialog says nothing of them', fallback: null });
        M.vers[f.label] = r && Array.isArray(r.versions) ? r.versions.filter((v) => !v.auto).length : null;
        M.parked[f.label] = (((this._parkedKnown() || {}).parked) || []).filter((x) => x.label === f.label).length;
        const own = this._ents.filter((e) => e.platform === 'functions_board' && String(e.unique_id || '').startsWith('fn_' + f.label + '_')).map((e) => e.entity_id);
        M.used[f.label] = read && own.length ? [...new Set(this._impactFor(read, own, new Set(own)).users.map((u) => this._impactWho(u)))] : [];
      }
      if (this._mgrM !== M || this._mgr !== g) return;
      M.read = true;
      this._mgrMergeDraw();
    },
    // why these can't be merged as chosen, or ''
    _mgrMergeBlock(M) {
      const others = M.fns.filter((f) => f.label !== M.into);
      const paused = others.filter((f) => this._pauseOf(f.label).paused), parked = others.filter((f) => M.parked[f.label]);
      if (paused.length) return T('mgm_no_paused', { names: paused.map((f) => f.name).join(', ') });
      if (parked.length) return T('mgm_no_parked', { names: parked.map((f) => f.name).join(', ') });
      return '';
    },
    _mgrMergeDraw() {
      const M = this._mgrM, m = this._$.modal;
      if (!M) return;
      const intoName = this._fnName(M.into), others = M.fns.filter((f) => f.label !== M.into), block = M.read ? this._mgrMergeBlock(M) : '';
      const pick = M.fns.map((f) => `<label class="fbrow mgmstay"><input type="radio" name="mgmstay" data-mstay="${esc(f.label)}" ${f.label === M.into ? 'checked' : ''} ${M.busy ? 'disabled' : ''}><span class="fbrm"><span class="fbrt">${esc(f.name)}</span><span class="fbrs">${esc(this._countText(f.holders.map((h) => (h.reg === 'device' ? 'device:' + h.id : h.id))))}${M.vers[f.label] ? ' · ' + esc(P('mgm_vers', M.vers[f.label])) : ''}</span></span></label>`).join('');
      const plan = mergeBoard({ layout: this._data.layouts[M.into] || {}, checks: this._checksAll(M.into) }, others.map((f) => ({ name: f.name, layout: this._data.layouts[f.label] || {}, checks: this._checksAll(f.label) })));
      const each = others.map((f, i) => {
        const c = plan.came[i], l = plan.left.find((x) => x.name === f.name);
        const with_ = [c.checks ? P('mgm_checks', c.checks) : '', c.rules ? P('mgm_rules', c.rules) : '', c.pins ? P('mgm_pins', c.pins) : ''].filter(Boolean);
        const not = l ? [l.frames ? P('mgm_frames', l.frames) : '', l.notes ? P('mgm_notes', l.notes) : '', l.presets ? P('mgm_presets', l.presets) : ''].filter(Boolean) : [];
        return `<li data-fn="${esc(f.label)}"><b>${esc(f.name)}</b>: ${esc(T('mgm_moves', { count: P('n_pieces', f.holders.length), into: intoName }))}${with_.length ? ' ' + esc(T('mgm_with', { list: with_.join(', ') })) : ''}`
          + (M.vers[f.label] ? ` <span class="mgmlost">${esc(P('mgm_vers_left', M.vers[f.label]))}</span>` : '')
          + (not.length ? ` <span class="mgmlost">${esc(T('mgm_left', { list: not.join(', ') }))}</span>` : '')
          + ((M.used[f.label] || []).length ? ` <span class="mgmlost mgmused">${esc(T('mgm_used', { list: M.used[f.label].slice(0, 4).join(', '), name: f.name, into: intoName }))}</span>` : '') + '</li>';
      }).join('');
      const more = M.groups.length ? `<li data-groups="1">${esc(T('mgm_groups', { count: P('n_pieces', M.groups.reduce((n, x) => n + x.ids.length, 0)), names: M.groups.map((x) => x.name).join(', ') }))}</li>` : '';
      const why = M.err || block;
      m.innerHTML = dialog({ help: 'import#merging', cls: 'mgmdlg', icon: 'mdi:call-merge', title: esc(P('mgm_title', M.fns.length)), lead: T('mgm_lead'),
        body: `<h4 class="mgmh">${T('mgm_stay')}</h4><div class="mgmpick" role="radiogroup" aria-label="${esc(T('mgm_stay'))}">${pick}</div><h4 class="mgmh">${T('mgm_what')}</h4><ul class="mgmlist">${each}${more}</ul><p class="hint mgmundo">${T('mgm_undo')}</p>${this._snapFreshNote()}${why ? `<p class="dwarn mgmwhy" role="alert">${esc(why)}</p>` : ''}`,
        foot: dialogFoot({ cancel: M.busy ? false : 'cancel', primary: { act: 'mgr-merge-go', text: M.busy ? T('mgm_going') : T('mgm_go', { name: intoName }), disabled: M.busy || !M.read || !!block } }) });
      m.hidden = false;
    },
    async _mgrMergeGo() {
      const M = this._mgrM, g = this._mgr;
      if (!M || M.busy || !M.read || this._mgrMergeBlock(M)) return;
      M.busy = true; M.err = '';
      this._mgrMergeDraw();
      const into = M.into, intoName = this._fnName(into), others = M.fns.filter((f) => f.label !== into), copy = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
      const rec = this._rec(), was = this._data.ui.current;
      const before = { layout: copy(this._data.layouts[into]), checks: copy(this._checksAll(into)), others: others.map((f) => ({ label: f.label, name: f.name, layout: copy(this._data.layouts[f.label]), checks: copy(this._checksAll(f.label)), pos: this._data.functions.indexOf(f.label) })) };
      const merged = mergeBoard({ layout: before.layout || {}, checks: before.checks }, before.others.map((o) => ({ name: o.name, layout: o.layout || {}, checks: o.checks })), () => uid());
      // the board's own data: as merged, and as it was (the functions merged away under their labels' ids as Undo made them)
      const put = () => {
        this._data.layouts[into] = cleanLayout(merged.layout);
        this._setChecks(into, copy(merged.checks), true);
        before.others.forEach((o) => { const id = rec.idOf(o.label); this._data.functions = this._data.functions.filter((f) => f !== id); delete this._data.layouts[id]; this._setChecks(id, [], true); if (this._data.ui.current === id) this._data.ui.current = into; });
        this._save();
      };
      const back = () => {
        if (before.layout) this._data.layouts[into] = cleanLayout(copy(before.layout)); else delete this._data.layouts[into];
        this._setChecks(into, copy(before.checks), true);
        before.others.forEach((o) => { const id = rec.idOf(o.label); if (o.layout) this._data.layouts[id] = cleanLayout(copy(o.layout)); this._setChecks(id, copy(o.checks), true); if (!this._data.functions.includes(id)) this._data.functions.splice(Math.max(0, o.pos), 0, id); });
        this._save();
      };
      let moved = 0, err = '', snapSaid = '', done = false;
      try {
        await this._w.ready('labels');
        snapSaid = await this._snapFresh('functions.merge');
        // 1. every piece of the others gets the label of the one that stays, and loses its own
        const had = new Map();
        for (const f of others) { had.set(f.label, this._mgrHolders(f.label)); for (const h of had.get(f.label)) { await rec.relabel(h.reg, h.id, [into], [f.label]); moved++; } }
        // 2. the pieces of the groups ticked with them
        for (const x of M.groups) for (const id of x.ids) { await this._label(id, into, true, g ? g.cats : true, rec, { keep: !!(g && g.both) }); moved++; }
        // 3. the others' labels, which nothing has any more (their versions are the integration's, by the label: they
        // are there again if Undo makes it again)
        // (what this step's own Undo gives the label back to is no news to its Redo: `ours`)
        for (const f of others) await rec.registry('label', 'delete', { label_id: f.label }, { strip: true, ours: async () => had.get(f.label).map((h) => h.id) });
        put();
        done = true;
      } catch (e) { err = errText(e); }
      const refresh = async () => { this._store.changed('reg'); await this._ha.quiet(this._loadRegistries(), 'reading the registries again after a merge is undone or redone'); this._renderList(); if (this._mgr && this._mgr.ids) { this._mgrRecluster(); this._renderManager(); } };
      const kept = this._keep(rec, { label: into, text: T('mgm_step', { from: others.map((f) => f.name).join(', '), into: intoName }),
        onUndo: async () => { if (done) back(); await refresh(); }, onRedo: async () => { if (done) put(); await refresh(); } });
      this._store.changed('reg');
      await this._ha.quiet(this._loadRegistries(), 'reading the registries again after a merge');
      if (this._mgrM === M) { this._mgrM = null; this._closeModal(); }
      this._renderList();
      if (this._mgr && this._mgr.ids) { this._mgr.sel = new Set(); this._mgrRecluster(); this._renderManager(); }
      if (done) {
        if (!this._page && (was === into || others.some((f) => f.label === was))) this._open(into, true);
        this._toast([T('mgm_done', { into: intoName, count: P('n_pieces', moved) }), snapSaid].filter(Boolean).join(' '), kept ? [{ text: T('undo'), fn: this._undoLast() }, { text: T('go_there'), fn: () => { this._open(into); } }] : []);
      } else this._toast(T('mgm_part', { e: err }), kept ? [{ text: T('undo'), fn: this._undoLast() }] : []);
    },
    // the function open on the board, if any: Detected functions can add a row's pieces to it
    _mgrOpenFn() { const l = this._data && this._data.ui.current; return l && this._data.functions.includes(l) ? l : null; },
    async _mgrToOpen(i) {
      const g = this._mgr, c = g && g.cands && g.cands[i], to = this._mgrOpenFn();
      if (!c || g.busy || !to || c.fn === to) return;
      const has = (id) => ((this._entMap.get(id) || {}).labels || []).includes(to);
      const ids = c.members.filter((id) => c.keep.has(id) && this._canLabel(id) && !has(id));
      if (!ids.length) { this._toast(T('mgr_to_open_none', { fnName: this._fnName(to) })); return; }
      g.busy = true;
      this._renderManager();
      let r = null;
      try {
        this._toast(T('adding_to', { count: P('n_pieces', ids.length), name: this._fnName(to) }));
        r = await this._labelMany(ids, to, g.cats, { keep: g.both });
      } catch (e) { this._toast(T('could_not_add', { message: errText(e) })); }
      g.busy = false;
      // a row that wasn't a function is now part of the open one: it joins that function's row
      if (r && r.done.length && !c.fn) c.parts.forEach((p) => { g.parts[p].fn = to; });
      await this._loadRegistries();
      if (g.parts) this._mgrCands();
      this._renderList();
      this._renderManager();
      if (!r) return;
      if (!r.done.length) { this._toast(T('could_not_add_2', { why: (r.skipped[0] || {}).why })); return; }
      const mv = this._movedNote(r.moved, to);
      this._toast(T('added_to', { count: P('n_items', r.done.length), fnName: this._fnName(to), extra: r.skipped.length ? T('skipped', { count: P('n_items', r.skipped.length), why: r.skipped[0].why }) : '' }) + mv.text, [{ text: T('undo'), fn: this._undoLast() }].concat(mv.acts));
      if (this._data.ui.current === to) this._open(to, true);
    },
    _pickIcon(members) {
      for (const id of members) {
        if (this._scopeOf(id) !== 'helpers') continue;
        const e = this._entMap.get(id), st = this._hass.states[id], ic = (e && e.icon) || (st && st.attributes.icon);
        if (ic) return ic;
      }
      return 'mdi:puzzle-outline';
    },
    async _mgrImport(list) {
      const g = this._mgr;
      if (!g || g.busy) return;
      g.busy = true;
      this._renderManager();
      const done = [], skipped = [], failed = [], moved = [];
      for (const i of list) {
        const c = g.cands && g.cands[i];
        if (!c || (c.fn && !this._mgrTodo(c).length)) continue;
        try {
          if (c.fn) {
            const ids = c.missing.filter((id) => c.keep.has(id));
            this._toast(T('adding_to', { count: P('n_pieces', ids.length), name: c.name }));
            const r = await this._labelMany(ids, c.fn, g.cats, { keep: g.both });
            moved.push(...r.moved);
            c.missing = c.missing.filter((id) => !r.done.includes(id));
            skipped.push(...r.skipped);
            done.push(c.fn);
            c.parts.forEach((p) => { g.parts[p].fn = c.fn; }); c.split = false;
          } else {
            const ids = c.members.filter((id) => c.keep.has(id)), name = String(c.name || '').trim();
            if (!ids.length || !name) continue;
            this._toast(T('importing', { name }));
            const r = await this._importGroup(name, c.icon, c.color, ids, g.cats, c.cat, { keep: g.both });
            moved.push(...r.moved);
            c.fn = r.label; c.members = ids; c.keep = new Set(ids); c.missing = r.skipped.map((x) => x.id);
            c.source = 'function';
            c.parts.forEach((p) => { g.parts[p].fn = c.fn; }); c.split = false;
            skipped.push(...r.skipped);
            done.push(c.fn);
          }
        } catch (e) { failed.push(c.name); this._toast(T('could_not_import', { name: c.name, message: errText(e) })); }
      }
      g.busy = false; g.sel = new Set();
      // an import lays each function out again (Auto-arrange), leaving only boxes kept in place where they are
      if (done.length) { done.forEach((l) => this._arrangeData(l)); this._save(); }
      // (0.36.11) the import is done either way: a read that fails here is tried again by the reload its labels set off
      await this._ha.quiet(this._loadRegistries(), 'the registries after an import; the registry events it set off read them again', null);
      this._renderList();
      this._renderManager();
      if (done.length) {
        const names = done.map((l) => this._fnName(l));
        const msg = (done.length === 1 ? T('imported_2', { names: names[0] }) : T('imported', { count: P('n_functions', done.length) }))
          + (skipped.length ? T('skipped', { count: P('n_pieces', skipped.length), why: skipped[0].why }) : '')
          + (failed.length ? T('failed', { failed: failed.join(', ') }) : '');
        // (0.39.0b5: several imports are several steps, so "Keep in both" is offered for one alone)
        const mv = this._movedNote(moved, done[0]);
        this._toast(msg + mv.text, [{ text: T('undo'), fn: this._undoLast() }].concat(done.length === 1 ? mv.acts : []));
        if (!this._model) this._open(done[0]);
        else if (done.includes(this._data.ui.current)) this._open(this._data.ui.current, true);
      }
    },

    _mgrLabels() {
      const avail = this._labels.filter((l) => !this._data.functions.includes(l.label_id)).sort((a, b) => a.name.localeCompare(b.name));
      if (!avail.length) return `<p class="muted">${T('every_label_is_already_on')}</p>`;
      const count = (lid) => this._ents.filter((e) => (e.labels || []).includes(lid)).length + this._devs.filter((d) => (d.labels || []).includes(lid)).length;
      return `<div class="hint mintro">${T('labels_you_already_use_adding')}</div>${avail.map((l) => `<label class="lrow"><input type="checkbox" data-lsel="${esc(l.label_id)}" ${this._mgr.lsel.has(l.label_id) ? 'checked' : ''}>`
          + `<ha-icon icon="${esc(l.icon || 'mdi:label-outline')}" style="color:${cssColor(l.color)}"></ha-icon><span class="mn"><b>${esc(l.name)}</b>`
          + `<small>${P('n_items', count(l.label_id))}${l.description ? ' · ' + esc(l.description) : ''}</small></span></label>`).join('')}`;
    },
    _mgrLabelsAdd() {
      const g = this._mgr, ids = [...g.lsel].filter((l) => !this._data.functions.includes(l));
      ids.forEach((l) => this._data.functions.push(l));
      g.lsel = new Set();
      this._save(); this._renderList(); this._renderManager();
      if (!ids.length) return;
      const rec = this._rec();
      rec.note({ now: async () => ids.every((l) => this._data.functions.includes(l)), before: false, after: true, undo: async () => ids.forEach((l) => this._takeOff(l)), redo: async () => { ids.forEach((l) => { if (!this._data.functions.includes(l)) this._data.functions.push(l); }); this._save(); } });
      this._keep(rec, { label: null, text: T('add_as_functions', { count: P('n_labels', ids.length) }) });
      this._toast(T('added', { count: P('n_functions', ids.length) }), [{ text: T('undo'), fn: this._undoLast() }]);
      if (!this._model) this._open(ids[0]);
    },

    _mgrPick() {
      const g = this._mgr;
      const opts = `${this._data.functions.map((f) => `<option value="${esc(f)}" ${g.target === f ? 'selected' : ''}>${esc(this._fnName(f))}</option>`).join('')}<option value="__new" ${g.target === '__new' ? 'selected' : ''}>${T('new_function')}</option>`;
      return `<div class="ptop"><label>${T('add_to_2')}<select data-ptarget>${opts}</select></label>${g.target === '__new' ? `<label>${T('new_function_name')}<input data-pnew value="${esc(g.newName || '')}" placeholder="${T('e_g_garage_door')}"></label>` : ''}</div><input class="search" placeholder="${T('search_by_name_entity_id')}"><div class="pfilt"></div><div class="pchips"></div><div class="picks"></div><div class="hint">${T('adding_gives_each_item_the')}</div>`;
    },
    _pickIndex() {
      if (this._pidx && this._pidxAt === this._regAt) return this._pidx;
      const area = (id) => (id && this._areaMap && this._areaMap.get(id) ? this._areaMap.get(id).name : '');
      const devCount = new Map();
      this._ents.forEach((e) => { if (e.device_id && !e.disabled_by) devCount.set(e.device_id, (devCount.get(e.device_id) || 0) + 1); });
      // (0.39.0b4) what a device's entities are and where they come from: a device is found by any of them
      const rows = [], devOf = new Map();
      for (const e of this._ents) {
        if (e.disabled_by) continue;
        const st = this._hass.states[e.entity_id], dev = e.device_id ? this._devMap.get(e.device_id) : null;
        const devName = dev ? String(dev.name_by_user || dev.name || '') : '';
        const name = String((st && st.attributes.friendly_name) || e.name || e.original_name || e.entity_id);
        const ar = area(e.area_id || (dev && dev.area_id));
        const sc = this._scopeOf(e.entity_id);
        const type = sc === 'automation' ? 'automation' : sc === 'script' ? 'script' : sc === 'helpers' ? 'helpers' : 'entities';
        const lbl = (e.labels || []).map((l) => (this._labelMap.get(l) || {}).name || l);
        const dc = String((st && st.attributes.device_class) || e.device_class || e.original_device_class || '');
        if (dev) { const x = devOf.get(dev.id) || devOf.set(dev.id, { dcs: new Set(), ints: new Set() }).get(dev.id); if (dc) x.dcs.add(dc); if (e.platform) x.ints.add(e.platform); }
        rows.push({
          key: e.entity_id, type, tag: this._tagOf(e.entity_id), name, labels: e.labels || [], diag: !!e.entity_category, area: ar, dcs: dc ? [dc] : [], ints: e.platform ? [e.platform] : [],
          sub: [e.entity_id, ar, devName && devName !== name ? devName : ''].filter(Boolean).join(' · '),
          hay: [name, e.entity_id, ar, devName, e.platform, e.original_name || '', ...lbl].join(' ').toLowerCase(),
        });
      }
      for (const d of this._devs) {
        if (d.disabled_by) continue;
        const name = String(d.name_by_user || d.name || T('device')), ar = area(d.area_id), n = devCount.get(d.id) || 0;
        const model = [d.manufacturer, d.model].filter(Boolean).join(' ');
        const lbl = (d.labels || []).map((l) => (this._labelMap.get(l) || {}).name || l);
        const of = devOf.get(d.id) || { dcs: new Set(), ints: new Set() };
        rows.push({
          key: 'device:' + d.id, type: 'devices', tag: T('device'), name, labels: d.labels || [], diag: false, area: ar, dcs: [...of.dcs], ints: [...of.ints],
          sub: [ar, model, P('n_entities', n)].filter(Boolean).join(' · '),
          hay: [name, d.name || '', ar, model, ...lbl].join(' ').toLowerCase(),
        });
      }
      this._pidx = rows; this._pidxAt = this._regAt;
      return rows;
    },
    _renderPicks(q) {
      const g = this._mgr, m = this._$.page, box = m.querySelector('.picks'), chips = m.querySelector('.pchips');
      if (!box || !g) return;
      if (q != null) g.q = q;
      const target = g.target !== '__new' ? g.target : null;
      const terms = findWords(g.q);
      const all = this._pickIndex();
      // (0.39.0b4) narrowed by where it is, what it is and where it comes from: "every door sensor", "everything in the
      // garage", "all of Z-Wave", then ticked and added like anything found by name. A filter whose value is gone (a rescan,
      // an area renamed) is let go
      const F = g.pf || (g.pf = { area: '', dc: '', int: '' });
      const lists = { area: [...new Set(all.map((r) => r.area).filter(Boolean))].sort((a, b) => a.localeCompare(b)), dc: [...new Set(all.flatMap((r) => r.dcs))].sort(), int: [...new Set(all.flatMap((r) => r.ints))].sort() };
      Object.keys(F).forEach((k) => { if (F[k] && F[k] !== '-' && !lists[k].includes(F[k])) F[k] = ''; });
      const fits = (r) => (!F.area || (F.area === '-' ? !r.area : r.area === F.area)) && (!F.dc || r.dcs.includes(F.dc)) && (!F.int || r.ints.includes(F.int));
      const filt = m.querySelector('.pfilt'), nice = (v) => { const t = String(v).replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
      if (filt) {
        const sel = (k, label, opts) => `<label class="pfl">${label}<select data-pf="${k}"><option value="">${T('pf_any')}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
        const on = Object.values(F).some(Boolean);
        filt.innerHTML = sel('area', T('pf_area'), lists.area.map((v) => [v, v]).concat([['-', T('pf_no_area')]])) + sel('dc', T('pf_dc'), lists.dc.map((v) => [v, nice(v)])) + sel('int', T('pf_int'), lists.int.map((v) => [v, nice(v)]))
          + (on ? btn({ kind: 'text', act: 'mgr-pf-clear', icon: 'mdi:filter-off-outline', text: T('pf_clear') }) : '');
      }
      const match = (terms.length ? all.filter((r) => findHas(terms, r.hay)) : all).filter(fits);
      const diagHidden = g.pdiag ? 0 : match.filter((r) => r.diag).length;
      const base = g.pdiag ? match : match.filter((r) => !r.diag);
      const counts = { all: base.length, automation: 0, script: 0, helpers: 0, devices: 0, entities: 0 };
      base.forEach((r) => { counts[r.type]++; });
      const types = [['all', T('all')], ['automation', T('automations')], ['script', T('scripts')], ['helpers', T('helpers')], ['devices', T('devices')], ['entities', T('entities')]];
      if (chips) {
        chips.innerHTML = `${types.map(([k, t]) => `<button class="chip ${g.ptype === k ? 'on' : ''}" data-act="mgr-ptype" data-ptype="${k}">${t}<span>${counts[k].toLocaleString()}</span></button>`).join('')}<button class="chip ${g.ptype === 'selected' ? 'on' : ''}" data-act="mgr-ptype" data-ptype="selected">${T('selected')}<span>${this._pick.size}</span></button><button class="chip" data-act="mgr-pickall" title="${T('tick_everything_currently_listed')}">${T('select_all_shown')}</button><label class="tg2"><input type="checkbox" data-pdiag ${g.pdiag ? 'checked' : ''}>${T('device_settings_and_diagnostics', { extra: diagHidden ? T('hidden', { diagHidden: diagHidden.toLocaleString() }) : '' })}</label>`;
      }
      const RANK = { automation: 0, script: 1, helpers: 2, devices: 3, entities: 4 };
      let rows = g.ptype === 'selected' ? all.filter((r) => this._pick.has(r.key)) : g.ptype === 'all' ? base : base.filter((r) => r.type === g.ptype);
      const score = (r) => {
        if (!terms.length) return 0;
        const n = r.name.toLowerCase();
        return findHas(terms, n) ? (n.startsWith(terms[0]) ? 0 : 1) : 2;
      };
      rows = rows.map((r) => ({ r, s: score(r) })).sort((x, y) => x.s - y.s || RANK[x.r.type] - RANK[y.r.type] || x.r.name.localeCompare(y.r.name)).map((x) => x.r);
      const shown = rows.slice(0, g.pshow || 200);
      g.pshownKeys = shown.filter((r) => !(target && r.labels.includes(target))).map((r) => r.key);
      const fset = new Set(this._data.functions), fnsOf = (r) => r.labels.filter((l) => fset.has(l) && l !== target);
      const html = shown.map((r) => {
        const inFn = !!target && r.labels.includes(target);
        return `<label class="pick ${inFn ? 'infn' : ''}"><input type="checkbox" data-pick="${esc(r.key)}" ${inFn || this._pick.has(r.key) ? 'checked' : ''} ${inFn ? 'disabled' : ''}>`
          + `<span class="tag">${esc(r.tag)}</span><span class="mn"><b>${esc(r.name)}</b><small>${inFn ? T('already_in_this_function') : ''}${esc(r.sub)}${!inFn && fnsOf(r).length ? ' · ' + esc(T('pick_in', { fns: fnsOf(r).map((l) => this._fnName(l)).join(', ') })) : ''}</small></span></label>`;
      }).join('');
      const more = rows.length - shown.length;
      box.innerHTML = (html || `<div class="muted pad">${T('nothing_matches')}</div>`)
        + (more > 0 ? `<button class="more" data-act="mgr-more">${T('show_more_not_shown', { min: Math.min(200, more).toLocaleString(), more: more.toLocaleString() })}</button>` : '');
    },
    async _mgrPickAdd() {
      const g = this._mgr, ids = [...this._pick];
      if (!ids.length || g.busy) return;
      let label = g.target, res;
      g.busy = true;
      try {
        if (label === '__new') {
          const name = String(g.newName || '').trim();
          if (!name) { this._toast(T('give_the_new_function_a')); g.busy = false; return; }
          res = await this._importGroup(name, 'mdi:puzzle-outline', 'indigo', ids, g.cats, null, { keep: g.both });
          label = res.label;
        } else {
          res = await this._labelMany(ids, label, true, { keep: g.both });
        }
      } catch (e) { g.busy = false; this._toast(T('could_not_add', { message: errText(e) })); return; }
      g.busy = false;
      this._pick = new Set();
      await this._loadRegistries();
      this._renderList();
      // (0.37.0) done on a page: to the function they were added to
      const here = label === this._data.ui.current && !!this._model;
      const mv = this._movedNote(res.moved, label);
      const msg = T('added_to', { count: P('n_items', res.done.length), fnName: this._fnName(label), extra: res.skipped.length ? T('skipped', { count: P('n_items', res.skipped.length), why: res.skipped[0].why }) : '' }) + mv.text;
      const acts = [];
      if (res.done.length) acts.push({ text: T('undo'), fn: this._undoLast() }, ...mv.acts);
      if (here) { this._pageToBoard(); await this._open(label, true); } else await this._open(label);
      this._toast(msg, acts);
    },

};
