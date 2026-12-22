import { P, T, LABEL_KINDS, btn, page, dialogFoot, errText, esc, field, holderOf, labelRefs, labelUsage, labelsAlike, row, section, tag } from '../lib/index.js';

export const labelsPart = {
    /* ======================================================================================================
       part: labels: the label manager (0.36.0; the list's Tools). Every label with what holds it across every kind
       Home Assistant labels (automations, scripts, scenes, helpers, other entities, devices, areas), labels alike by
       name, labels nothing holds; a label's holders, taken off or added to through Home Assistant's own picker;
       merging one label into another; making a label a function. A label's name, icon and color stay Home
       Assistant's (its Labels page). Every change is labels only (Organize only allows it), through a recorder: one
       Undo step each. A function's label is never merged away or deleted here: its layout, pins and checks belong to
       it (the function's own Delete is the way).
       0.36.1 (a bug hunt): a hidden function's label is protected too (its layout, checks or versions); before a merge
       or a delete, what refers to the label itself is read (_lmCheck: targets, templates and dashboards naming it,
       labelRefs) and either refuses while anything does, or while any automation or script couldn't be read; labels are
       moved as changes read fresh at the write (Recorder.relabel), and a label is deleted only while nothing has it
       (Recorder._labelFree); a part done says how much and keeps its Undo; an area isn't added to a function's label.
       Owns _lm (PARTS): { view: list | one | merge | del, lid, into, q, sel: Set, add: { entity_id, device_id, area_id },
       busy, err, chk: { lid, busy, refs, incomplete, versions } }.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        actions: {
          'lm-open': () => { this._lmOpen(); },
          'lm-one': (el) => { this._lmGo('one', el.dataset.lid); },
          'lm-back': () => { this._lmGo('list'); },
          'lm-more': (el) => { this._lmMoreMenu(el); },
          'lm-merge': (el) => { this._closeMenu(); this._lmGo('merge', el.dataset.lid, el.dataset.into); },
          'lm-merge-go': () => this._lmMergeGo(),
          'lm-del': (el) => { this._closeMenu(); this._lmGo('del', el.dataset.lid); },
          'lm-del-go': () => this._lmDeleteGo(),
          'lm-off': () => this._lmOff(),
          'lm-add': () => this._lmAdd(),
          'lm-fn-make': (el) => { this._closeMenu(); this._lmFnMake(el.dataset.lid); },
          'lm-fn-open': (el) => { this._closeMenu(); this._lmFnOpen(el.dataset.lid); },
          'lm-ha': () => { this._closeMenu(); this._lmHa(); },
        },
        change: (t) => this._lmChange(t),
        input: (t) => this._lmInput(t),
        pages: { labels: { draw: () => this._lmPage(), title: () => ({ icon: 'mdi:label-multiple-outline', text: T('lm_title') }), left: () => this._lmClosed() } },
      };
    },
    // (0.37.0) Labels is a page (/-/labels), a label, its merge and its delete each an address under it
    _lmOpen(lid) { this._showPage({ page: 'labels', parts: lid ? [lid] : [] }); },
    // the page drawn from its address: the list, a label (/<id>), its merge (/<id>/merge) or delete (/<id>/delete)
    _lmPage() {
      const [lid, sub] = this._page.parts;
      // (a label that's gone: the list, at the list's address, saying so)
      if (lid && !this._labelMap.has(lid)) { this._toast(T('lm_gone', { id: lid })); this._showPage({ page: 'labels', parts: [] }, { replace: true }); return; }
      const view = !lid ? 'list' : sub === 'merge' ? 'merge' : sub === 'delete' ? 'del' : 'one';
      const g = this._lm || (this._lm = { view: 'list', lid: null, into: '', q: '', sel: new Set(), add: null, busy: false, err: '' });
      const moved = g.view !== view || g.lid !== (lid || null);
      if (moved) Object.assign(g, { view, lid: lid || null, into: view === 'merge' ? g.into : '', sel: new Set(), add: null, err: '' });
      this._lmDraw();
      // (arrived by its address, Back or Forward: what refers to the label is read as _lmGo reads it)
      if (moved && (view === 'merge' || view === 'del') && this._labelMap.has(lid) && !(g.chk && g.chk.lid === lid)) this._ha.quiet(this._lmCheck(lid), 'what it finds, or couldn\'t read, is said in the view', null);
    },
    _lmClosed() { this._lm = null; },
    // what every label holds, from the registries the board holds
    _lmUsage() {
      const use = labelUsage(this._labels, [...this._entMap.values()], [...this._devMap.values()], [...((this._areaMap && this._areaMap.values()) || [])], (l) => !!this._lmFnState(l));
      // (0.38.0) a parking label is the board's own too: park is the function it holds the parked pieces of
      use.forEach((u) => { const st = this._lmFnState(u.label_id); u.hid = st === 'hidden'; u.park = st === 'parked' ? this._sync.parking[u.label_id] : null; });
      return use;
    },
    // (0.36.1, B02) a label is a function's while the board keeps anything of that function's: on the list ('fn'), or
    // hidden with its layout or saved checks kept ('hidden'; versions are read with the check before a merge or delete)
    _lmFnState(lid) {
      if (this._data.functions.includes(lid)) return 'fn';
      if ((this._sync.parking || {})[lid]) return 'parked';
      const c = this._lm && this._lm.chk;
      if (this._data.layouts[lid] || (this._data.checks && (this._data.checks[lid] || []).length) || (c && c.lid === lid && c.versions)) return 'hidden';
      return null;
    },
    _lmFnTag(u) { return u.park ? tag(esc(T('lm_parked', { fn: this._fnName(u.park) }))) : u.fn ? tag(u.hid ? T('lm_fn_hidden') : T('lm_fn'), 'blue') : ''; },
    // (0.36.1, B01) before a merge or a delete: what refers to the label itself (not what has it), read from every
    // automation's and script's config and every dashboard; and whether everything could be read
    async _lmCheck(lid) {
      const g = this._lm;
      if (!g) return null;
      const chk = g.chk = { lid, busy: true, refs: [], incomplete: false, versions: 0 };
      this._lmDraw();
      const live = () => this._lm === g && g.chk === chk;
      const read = await this._usesRead({ dash: true, live });
      if (!read || !live()) return null;
      const vs = await this._ws({ type: 'functions_board/versions', label: lid }, { optional: 'a label with no versions answers an empty list; a failure is a check left undone', fallback: null });
      if (!live()) return null;
      chk.refs = labelRefs(lid, this._lmName(lid), read.logic, read.dashboards);
      chk.versions = vs && Array.isArray(vs.versions) ? vs.versions.length : 0;
      chk.incomplete = !read.looked.complete || !vs;
      chk.busy = false;
      this._lmDraw();
      return chk;
    },
    // why a merge or a delete of the label can't go ahead, or '' when it can
    // a function's label (on the list, or hidden with something kept): never merged away or deleted here
    _lmIsFn(u) {
      const c = this._lm.chk;
      return !!(u.fn || (c && c.lid === u.label_id && c.versions));
    },
    _lmBlock(u) {
      const c = this._lm.chk;
      if (u.park) return T('lm_park_no_merge');
      if (this._lmIsFn(u)) return T('lm_fn_no_merge');
      if (!c || c.lid !== u.label_id || c.busy) return T('lm_checking');
      if (c.incomplete) return T('lm_incomplete');
      if (c.refs.length) return P('lm_refd', new Set(c.refs.map((r) => r.who)).size);
      return '';
    },
    // what refers to the label, listed under the merge or the delete
    _lmRefsHtml(u) {
      const c = this._lm.chk;
      if (!c || c.lid !== u.label_id || c.busy) return `<p class="muted" role="status">${T('lm_checking')}</p>`;
      if (!c.refs.length) return c.incomplete ? '' : `<p class="vnote">${T('lm_refs_none')}</p>`;
      const how = { target: T('lm_ref_target'), template: T('lm_ref_template'), dashboard: T('lm_ref_dash') };
      const by = new Map();
      c.refs.forEach((r) => { if (!by.has(r.who)) by.set(r.who, []); by.get(r.who).push(how[r.how]); });
      return section({ key: 'refs', title: `${T('lm_refs_title')} <span class="hhn">${by.size}</span>`, body: `<p class="vnote">${T('lm_refs_note', { name: esc(u.name) })}</p>`
        + [...by].map(([who, hows]) => row({ key: 'ref-' + who, cls: 'lmrow', lead: '<ha-icon icon="mdi:link-variant"></ha-icon>',
          title: esc(who.startsWith('dash:') ? T('lm_ref_dash_name', { name: who.slice(5) }) : this._nameOf(who)), sub: esc(hows.join(', ')) })).join('') });
    },
    _lmName(lid) { const l = this._labelMap.get(lid); return (l && l.name) || lid; },
    // "3 automations, 1 helper, 2 devices", or that nothing has it
    _lmCounts(u) {
      const parts = LABEL_KINDS.filter((k) => u.by[k].length).map((k) => {
        const n = u.by[k].length;
        if (k === 'automation') return P('lm_n_auto', n);
        if (k === 'script') return P('lm_n_script', n);
        if (k === 'scene') return P('lm_n_scene', n);
        if (k === 'helper') return P('lm_n_helper', n);
        if (k === 'entity') return P('lm_n_entity', n);
        if (k === 'device') return P('lm_n_device', n);
        return P('lm_n_area', n);
      });
      return parts.length ? parts.join(', ') : T('lm_nothing');
    },
    _lmDraw() {
      const g = this._lm, m = this._$.page;
      if (!g || !this._page || this._page.page !== 'labels') return;
      const use = this._lmUsage();
      let body = '', foot = '', title = T('lm_title'), lead = T('lm_lead'), help = 'labels';
      if (g.view === 'one' && this._labelMap.has(g.lid)) ({ body, foot, title, lead, help } = this._lmOne(use.find((u) => u.label_id === g.lid)));
      else if (g.view === 'merge' && this._labelMap.has(g.lid)) ({ body, foot, title, lead, help } = this._lmMerge(use));
      else if (g.view === 'del' && this._labelMap.has(g.lid)) ({ body, foot, title, lead, help } = this._lmDel(use.find((u) => u.label_id === g.lid)));
      else { g.view = 'list'; body = this._lmList(use); }
      // (a view under the list names what it is about: the dialog's title was that)
      const sub = g.view !== 'list';
      this._put(m, page({ help, cls: 'lmdlg', lead, title: sub ? title : '', back: sub ? btn({ kind: 'text', act: 'lm-back', icon: 'mdi:arrow-left', text: T('lm_back') }) : '',
        body: (g.err ? `<p class="lgerr" role="alert">${esc(g.err)}</p>` : '') + `<div class="lmbody">${body}</div>`, foot }));
      if (g.view === 'one') this._lmMountPicker();
    },
    // ---- the list
    _lmList(use) {
      const g = this._lm, q = String(g.q || '').trim().toLowerCase();
      const byId = new Map(use.map((u) => [u.label_id, u]));
      const find = field({ label: T('lm_find'), control: `<input class="lmq" type="search" value="${esc(g.q || '')}" aria-label="${T('lm_find')}">` });
      // labels alike by name: each merged into the one holding most (a function's first)
      // (0.36.1, B11) the same name but for case, spaces and punctuation, or maybe a plural (a guess, said so); a row
      // only opens the merge, which reads what refers to the label before anything is changed
      const shown = new Set();
      // (0.38.0rc13) a parking label is never offered, either way round: merged into one, whatever has the other is parked
      const alike = labelsAlike(use.filter((u) => !u.park)).map(({ ids, how }) => ({ how, grp: ids.map((id) => byId.get(id)).sort((a, b) => (b.fn - a.fn) || (b.n - a.n) || (a.name < b.name ? -1 : 1)) }));
      let nAlike = 0;
      const alikeRows = alike.map(({ how, grp }) => {
        const keep = grp[0];
        return grp.slice(1).filter((u) => { const k = u.label_id + '>' + keep.label_id; if (shown.has(k)) return false; shown.add(k); nAlike++; return true; }).map((u) => row({
          key: 'alike-' + how + '-' + u.label_id, cls: 'lmrow', lead: '<ha-icon icon="mdi:label-variant-outline"></ha-icon>',
          title: (how === 'same' ? T('lm_alike_row', { a: esc(u.name), b: esc(keep.name) }) : T('lm_alike_plural', { a: esc(u.name), b: esc(keep.name) })),
          sub: esc(`${u.name}: ${this._lmCounts(u)} · ${keep.name}: ${this._lmCounts(keep)}`),
          actions: u.fn ? [] : [btn({ kind: 'text', act: 'lm-merge', icon: 'mdi:call-merge', text: T('lm_merge_into', { name: keep.name }), data: { lid: u.label_id, into: keep.label_id } })],
          meta: this._lmFnTag(u),
        })).join('');
      }).join('');
      const unused = use.filter((u) => !u.n && !u.fn);
      const unusedRows = unused.map((u) => row({
        key: 'unused-' + u.label_id, cls: 'lmrow', lead: `<ha-icon icon="${esc(u.icon || 'mdi:label-outline')}"></ha-icon>`, title: `<b>${esc(u.name)}</b>`,
        actions: [btn({ kind: 'text', act: 'lm-del', icon: 'mdi:delete-outline', text: T('lm_delete'), data: { lid: u.label_id } })],
      })).join('');
      const all = use.filter((u) => !q || u.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
      const allRows = all.map((u) => row({
        key: 'lbl-' + u.label_id, cls: 'lmrow', lead: `<ha-icon icon="${esc(u.icon || 'mdi:label-outline')}"></ha-icon>`, title: `<b>${esc(u.name)}</b>`,
        sub: esc(this._lmCounts(u)), meta: this._lmFnTag(u),
        actions: [btn({ kind: 'text', act: 'lm-one', icon: 'mdi:format-list-bulleted', text: T('lm_open'), data: { lid: u.label_id } })],
        more: btn({ kind: 'icon', act: 'lm-more', icon: 'mdi:dots-vertical', data: { lid: u.label_id }, label: T('lm_more_a', { name: u.name }) }),
      })).join('');
      // (0.37.0rc3) with the way to that page, which was only in each label's menu
      return `<p class="vnote">${T('lm_note')}</p><p class="vnote lmha">${btn({ kind: 'text', act: 'lm-ha', icon: 'mdi:open-in-new', text: T('lm_ha') })}</p>`
        + (alikeRows ? section({ key: 'alike', title: `${T('lm_alike_title')} <span class="hhn">${nAlike}</span>`, body: `<p class="vnote">${T('lm_alike_note')}</p>` + alikeRows }) : '')
        + (unusedRows ? section({ key: 'unused', title: `${T('lm_unused_title')} <span class="hhn">${unused.length}</span>`, body: `<p class="vnote">${T('lm_unused_note')}</p>` + unusedRows }) : '')
        + section({ key: 'all', title: `${T('lm_all_title')} <span class="hhn">${use.length}</span>`, body: find + (allRows || `<p class="muted hhnone">${use.length ? T('lm_find_none') : T('lm_none')}</p>`) });
    },
    // a label's ⋮: merge, make it a function (or open it), delete when nothing has it, Home Assistant's Labels page
    _lmMoreMenu(el) {
      const u = this._lmUsage().find((x) => x.label_id === el.dataset.lid);
      if (!u) return;
      const items = [];
      items.push(u.fn ? { act: 'lm-merge', icon: 'mdi:call-merge', text: T('lm_merge'), data: { lid: u.label_id }, disabled: true, title: u.park ? T('lm_park_no_merge') : T('lm_fn_no_merge') }
        : { act: 'lm-merge', icon: 'mdi:call-merge', text: T('lm_merge'), data: { lid: u.label_id } });
      if (u.park) { if (this._data.functions.includes(u.park)) items.push({ act: 'lm-fn-open', icon: 'mdi:puzzle-outline', text: T('lm_fn_open'), data: { lid: u.park } }); }
      else if (!u.hid) items.push(u.fn ? { act: 'lm-fn-open', icon: 'mdi:puzzle-outline', text: T('lm_fn_open'), data: { lid: u.label_id } } : { act: 'lm-fn-make', icon: 'mdi:puzzle-plus-outline', text: T('lm_fn_make'), data: { lid: u.label_id } });
      if (!u.fn && !u.n) items.push({ act: 'lm-del', icon: 'mdi:delete-outline', text: T('lm_delete'), data: { lid: u.label_id } });
      items.push({ sep: true });
      items.push({ act: 'lm-ha', icon: 'mdi:open-in-new', text: T('lm_ha') });
      this._menu(el, items);
    },
    // ---- one label: what holds it, by kind; take some off, add more
    _lmOne(u) {
      const g = this._lm;
      const name = (id) => (id.startsWith('device:') ? this._boxName(id) : id.startsWith('area:') ? ((this._areaMap.get(id.slice(5)) || {}).name || id.slice(5)) : this._nameOf(id));
      const heads = { automation: T('lm_k_auto'), script: T('lm_k_script'), scene: T('lm_k_scene'), helper: T('lm_k_helper'), entity: T('lm_k_entity'), device: T('lm_k_device'), area: T('lm_k_area') };
      const groups = LABEL_KINDS.filter((k) => u.by[k].length).map((k) => section({
        key: 'k-' + k, title: `${heads[k]} <span class="hhn">${u.by[k].length}</span>`,
        body: u.by[k].slice().sort((a, b) => name(a).localeCompare(name(b))).map((id) => row({
          key: 'h-' + id, cls: 'lmrow', label: true,
          lead: `<input type="checkbox" class="lmpick" data-id="${esc(id)}"${g.sel.has(id) ? ' checked' : ''}>`,
          title: esc(name(id)), sub: id.startsWith('device:') || id.startsWith('area:') ? '' : esc(id),
        })).join(''),
      })).join('');
      // (0.38.0) nothing is given a parking label here: parking is what a version switch does with what it doesn't have
      const add = u.park ? '' : section({ key: 'add', title: T('lm_add_title'), body: `<p class="vnote">${T('lm_add_note', { name: esc(u.name) })}</p><div class="selbox lmadd"></div>`
        + `<div class="lmaddgo">${btn({ kind: 'secondary', act: 'lm-add', icon: 'mdi:plus', text: T('lm_add_go', { name: u.name }), disabled: !this._lmAddIds().length || g.busy })}</div>` });
      const n = g.sel.size;
      const body = ''
        + (u.park ? `<p class="vnote">${T('lm_one_park', { fn: esc(this._fnName(u.park)) })}</p>` : u.fn ? `<p class="vnote">${T('lm_one_fn', { name: esc(u.name) })} ${T('lm_one_fn_areas')}</p>` : '')
        + (groups || `<p class="muted hhnone">${T('lm_nothing')}</p>`) + add;
      const foot = dialogFoot({ cancel: false, primary: { act: 'lm-off', icon: 'mdi:label-off-outline', text: n ? P('lm_off_n', n, { name: u.name }) : T('lm_off'), disabled: !n || g.busy }, reason: n ? '' : T('lm_off_why') });
      return { body, foot, title: esc(u.name), lead: esc(this._lmCounts(u)), help: 'labels#a-labels-holders' };
    },
    // Home Assistant's own target picker for what to add (entities, devices, areas)
    _lmMountPicker() {
      const g = this._lm, box = this._$.page.querySelector('.lmadd');
      if (!box) return;
      const mount = () => {
        let sel = box.firstElementChild && box.firstElementChild.tagName === 'HA-SELECTOR' ? box.firstElementChild : null;
        if (!sel) {
          sel = document.createElement('ha-selector');
          sel.selector = { target: {} };
          sel.setAttribute('aria-label', T('lm_add_title'));
          sel.addEventListener('value-changed', (e) => {
            e.stopPropagation();
            const v = (e.detail && e.detail.value) || {};
            if (this._lm !== g) return;
            g.add = v;
            sel.value = v;
            const b = this._$.page.querySelector('[data-act="lm-add"]');
            if (b) b.disabled = !this._lmAddIds().length || g.busy;
          });
          box.appendChild(sel);
        }
        sel.hass = this._hass;
        sel.value = g.add || {};
      };
      if (customElements.get('ha-selector')) { mount(); return; }
      this._ensureSelector().then((ok) => { if (ok && this._lm === g) mount(); });
    },
    // what the picker holds, as the manager's ids (a floor or a label picked there isn't labelled itself)
    _lmAddIds() {
      const v = (this._lm && this._lm.add) || {};
      const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
      return [...list(v.entity_id), ...list(v.device_id).map((d) => 'device:' + d), ...list(v.area_id).map((a) => 'area:' + a)];
    },
    _lmPick(t) {
      const g = this._lm;
      if (!g) return;
      if (t.checked) g.sel.add(t.dataset.id); else g.sel.delete(t.dataset.id);
      this._lmDraw();
      const again = this._$.page.querySelector(`.lmpick[data-id="${CSS.escape(t.dataset.id)}"]`);
      if (again) again.focus();
    },
    // ---- merge one label into another
    _lmMerge(use) {
      const g = this._lm, u = use.find((x) => x.label_id === g.lid);
      // (never into a parking label: that would park whatever has the other one)
      const others = use.filter((x) => x.label_id !== g.lid && !x.park).sort((a, b) => a.name.localeCompare(b.name));
      const into = others.find((x) => x.label_id === g.into);
      const blocked = this._lmBlock(u);
      const pick = field({ label: T('lm_merge_pick'), control: `<select class="lminto"${this._lmIsFn(u) ? ' disabled' : ''}><option value="">${T('lm_merge_choose')}</option>${others.map((x) => `<option value="${esc(x.label_id)}"${x.label_id === g.into ? ' selected' : ''}>${esc(x.name)}${x.fn ? ' ' + esc(T('lm_fn_paren')) : ''}</option>`).join('')}</select>` });
      let say = '';
      if (into) {
        say = `<p class="vnote">${P('lm_merge_say', u.n, { from: esc(u.name), into: esc(into.name) })}</p>`;
        if (into.fn) say += `<p class="vnote">${T('lm_merge_into_fn', { into: esc(into.name) })}</p>`;
        // (0.36.9, C06) an area isn't given a function's label (B13): it's left out of the merge, said here
        const areas = into.fn ? u.by.area : [];
        if (areas.length) {
          const names = areas.map((a) => { const x = this._areaMap.get(a.slice(5)); return (x && x.name) || a.slice(5); });
          say += `<div class="dwarn" role="note"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${esc(P('lm_merge_areas', areas.length, { from: u.name, into: into.name, list: names.slice(0, 5).join(', ') + (names.length > 5 ? ', …' : '') }))}</p></div></div>`;
        }
      }
      const body = pick + say + this._lmRefsHtml(u) + this._snapFreshNote();
      const why = blocked || (!into ? T('lm_merge_why') : '');
      const foot = dialogFoot({ cancel: 'cancel', primary: { act: 'lm-merge-go', icon: 'mdi:call-merge', text: into ? T('lm_merge_go', { into: into.name }) : T('lm_merge'), disabled: !!why || g.busy }, reason: why });
      return { body, foot, title: T('lm_merge_title', { name: esc(u.name) }), lead: esc(this._lmCounts(u)), help: 'labels#merging-labels' };
    },
    // ---- delete a label (0.36.1: its own view, so what refers to it is read first)
    _lmDel(u) {
      const g = this._lm, why = u.n ? T('lm_del_held') : this._lmBlock(u);
      const body = `<p class="vnote">${T('lm_del_say', { name: esc(u.name) })}</p>` + this._lmRefsHtml(u);
      const foot = dialogFoot({ cancel: 'cancel', primary: { act: 'lm-del-go', icon: 'mdi:delete-outline', text: T('lm_delete'), disabled: !!why || g.busy, kind: 'danger' }, reason: why });
      return { body, foot, title: T('lm_del_title', { name: esc(u.name) }), lead: esc(this._lmCounts(u)), help: 'labels#labels-nothing-has' };
    },
    _lmChange(t) {
      if (!this._lm) return false;
      if (t.classList.contains('lmpick')) { this._lmPick(t); return true; }
      if (t.classList.contains('lminto')) { this._lm.into = t.value; this._lmDraw(); return true; }
      return false;
    },
    _lmInput(t) {
      if (!this._lm || !t.classList.contains('lmq')) return false;
      this._lm.q = t.value;
      this._clock.after('lmq', 150, () => {
        if (!this._lm) return;
        this._lmDraw();
        const q = this._$.page.querySelector('.lmq');
        if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      });
      return true;
    },
    _lmGo(view, lid, into) {
      const g = this._lm;
      if (!g) return;
      Object.assign(g, { view, lid: view === 'list' ? null : lid || g.lid, into: into || '', sel: new Set(), add: null, err: '', chk: null });
      // (0.37.0) each view is an address: the list, a label, its merge, its delete
      this._showPage({ page: 'labels', parts: view === 'list' ? [] : view === 'one' ? [g.lid] : [g.lid, view === 'del' ? 'delete' : 'merge'] });
      if (view === 'merge' || view === 'del') return this._lmCheck(g.lid);
      return null;
    },
    // ---- the writes: each a recorder's, one Undo step
    // (0.36.1, B14) n: how many changes were planned; a part done says so (how many, and why it stopped), and its Undo
    // takes back what was done
    // fresh (0.37.1, N09): a merge or a delete takes a snapshot of now first (its cause)
    async _lmWrite(text, n, fn, fresh) {
      const g = this._lm;
      if (!g || g.busy) return false;
      g.busy = true; g.err = '';
      this._lmDraw();
      const rec = this._rec();
      let ok = true, err = '', snapSaid = '';
      try {
        await this._w.ready('labels', 'organise');
        if (fresh) snapSaid = await this._snapFresh(fresh);
        await fn(rec);
      } catch (e) { ok = false; err = errText(e); if (this._lm === g) g.err = err; }
      const done = rec.steps.length;
      if (done) {
        const refresh = async () => { this._store.changed('reg'); await this._ha.quiet(this._loadRegistries(), 'reading the registries again after a label change is undone or redone'); if (this._lm) this._lmDraw(); };
        const stepText = ok ? text : T('lm_part_step', { text });
        this._keep(rec, { label: null, text: stepText, onUndo: refresh, onRedo: refresh });
        if (ok) this._toast([text, snapSaid].filter(Boolean).join(' '), [{ text: T('undo'), fn: () => this._undo() }]);
        else {
          if (this._lm === g) g.err = T('lm_part', { text, done, n, err });
          this._toast(T('lm_part', { text, done, n, err }), [{ text: T('lm_undo_done'), fn: () => this._undo() }]);
        }
      }
      this._store.changed('reg');
      await this._ha.quiet(this._loadRegistries(), 'reading the registries again after a label change');
      if (this._lm === g) { g.busy = false; this._lmDraw(); }
      return ok;
    },
    // read again just before: what has it (the registries now), what refers to it; refused if anything does
    async _lmReady(lid) {
      this._store.changed('reg');
      await this._loadRegistries();
      const u = this._lmUsage().find((x) => x.label_id === lid);
      const c = u && !u.fn ? await this._lmCheck(lid) : null;
      if (!u || !c || !this._lm) return null;
      return this._lmBlock(u) ? null : u;
    },
    async _lmMergeGo() {
      const g = this._lm;
      if (!g) return;
      const from = g.lid, into = g.into;
      if (!from || !into || from === into || !this._labelMap.has(into) || this._lmFnState(into) === 'parked') return;
      const u = await this._lmReady(from);
      if (!u || this._lm !== g) return;
      const fromName = this._lmName(from), intoName = this._lmName(into);
      const ids = LABEL_KINDS.flatMap((k) => u.by[k]);
      const ok = await this._lmWrite(T('lm_merge_step', { from: fromName, into: intoName }), ids.length + 1, async (rec) => {
        // (0.36.9, C06) into a function's label: an area isn't given it (B13), only has the merged label taken off
        const intoFn = !!this._lmFnState(into);
        for (const id of ids) { const h = holderOf(id); await rec.relabel(h.reg, h.id, intoFn && h.reg === 'area' ? [] : [into], [from]); }
        await rec.registry('label', 'delete', { label_id: from });
      }, 'labels.merge');
      if (ok && this._lm === g) this._lmGo('one', into);
    },
    async _lmDeleteGo() {
      const g = this._lm;
      if (!g) return;
      const lid = g.lid, u = await this._lmReady(lid);
      if (!u || u.n || this._lm !== g) return;
      const ok = await this._lmWrite(T('lm_del_step', { name: u.name }), 1, (rec) => rec.registry('label', 'delete', { label_id: lid }), 'labels.delete');
      if (ok && this._lm === g) this._lmGo('list');
    },
    async _lmOff() {
      const g = this._lm;
      if (!g || !g.sel.size) return;
      const lid = g.lid, ids = [...g.sel];
      const ok = await this._lmWrite(P('lm_off_step', ids.length, { name: this._lmName(lid) }), ids.length, async (rec) => {
        for (const id of ids) { const h = holderOf(id); await rec.relabel(h.reg, h.id, [], [lid]); }
      });
      if (ok && this._lm === g) { g.sel = new Set(); this._lmDraw(); }
    },
    async _lmAdd() {
      const g = this._lm;
      if (!g) return;
      const lid = g.lid, picked = [...new Set(this._lmAddIds())];
      if (!picked.length) return;
      // an entity set up in YAML has no registry entry, so no labels; (0.36.1, B13) an area isn't given a function's
      // label (the board draws entities and devices, so it wouldn't join the function): each said so, the rest added
      const none = picked.filter((id) => !id.startsWith('device:') && !id.startsWith('area:') && !this._entMap.has(id));
      const areas = this._lmFnState(lid) ? picked.filter((id) => id.startsWith('area:')) : [];
      const ids = picked.filter((id) => !none.includes(id) && !areas.includes(id));
      const ok = !ids.length || await this._lmWrite(P('lm_add_step', ids.length, { name: this._lmName(lid) }), ids.length, async (rec) => {
        for (const id of ids) { const h = holderOf(id); await rec.relabel(h.reg, h.id, [lid], []); }
      });
      if (this._lm !== g) return;
      const said = [g.err, none.length ? P('lm_add_yaml', none.length, { list: none.slice(0, 3).join(', ') }) : '', areas.length ? P('lm_add_area_fn', areas.length) : ''].filter(Boolean);
      g.err = said.join(' ');
      if (ok) g.add = null;
      this._lmDraw();
    },
    // a label made a function (as the import manager's Labels tab does); its function opened
    _lmFnMake(lid) {
      if (!this._labelMap.has(lid) || this._data.functions.includes(lid)) return;
      this._data.functions.push(lid);
      this._save(); this._renderList();
      const rec = this._rec();
      rec.note({ now: async () => this._data.functions.includes(lid), before: false, after: true, undo: async () => this._takeOff(lid), redo: async () => { if (!this._data.functions.includes(lid)) this._data.functions.push(lid); this._save(); } });
      this._keep(rec, { label: null, text: T('add_as_functions', { count: P('n_labels', 1) }) });
      this._toast(T('lm_fn_made', { name: this._lmName(lid) }), [{ text: T('undo'), fn: () => this._undo() }]);
      if (this._lm) this._lmDraw();
    },
    _lmFnOpen(lid) {
      this._closeModal();
      this._open(lid);
    },
    _lmHa() {
      this._closeModal();
      this._goTo('/config/labels');
    },
};
