import { P, T, LABEL_KINDS, btn, dialog, dialogFoot, errText, esc, field, labelUsage, labelsAlike, labelWrite, mergeWrites, row, section, tag } from '../lib/index.js';

export const labelsPart = {
    /* ======================================================================================================
       part: labels: the label manager (0.36.0; the list's Tools). Every label with what holds it across every kind
       Home Assistant labels (automations, scripts, scenes, helpers, other entities, devices, areas), labels alike by
       name, labels nothing holds; a label's holders, taken off or added to through Home Assistant's own picker;
       merging one label into another; making a label a function. A label's name, icon and color stay Home
       Assistant's (its Labels page). Every change is labels only (Organize only allows it), through a recorder: one
       Undo step each. A function's label is never merged away or deleted here: its layout, pins and checks belong to
       it (the function's own Delete is the way).
       Owns _lm (PARTS): { view: list | one | merge, lid, into, q, sel: Set, add: { entity_id, device_id, area_id },
       busy, err }.
       ====================================================================================================== */
    _lmOpen(lid) {
      this._lm = { view: lid ? 'one' : 'list', lid: lid || null, into: '', q: '', sel: new Set(), add: null, busy: false, err: '' };
      this._lmDraw();
    },
    _lmClosed() { this._lm = null; },
    // what every label holds, from the registries the board holds
    _lmUsage() {
      const fns = new Set(this._data.functions);
      return labelUsage(this._labels, [...this._entMap.values()], [...this._devMap.values()], [...((this._areaMap && this._areaMap.values()) || [])], (l) => fns.has(l));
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
      const g = this._lm, m = this._$.modal;
      if (!g) return;
      m.hidden = false;
      const use = this._lmUsage();
      let body = '', foot = '', title = T('lm_title'), lead = T('lm_lead'), help = 'labels';
      if (g.view === 'one' && this._labelMap.has(g.lid)) ({ body, foot, title, lead, help } = this._lmOne(use.find((u) => u.label_id === g.lid)));
      else if (g.view === 'merge' && this._labelMap.has(g.lid)) ({ body, foot, title, lead, help } = this._lmMerge(use));
      else { g.view = 'list'; body = this._lmList(use); foot = dialogFoot({ cancel: 'close' }); }
      m.innerHTML = dialog({ help, cls: 'lmdlg', icon: 'mdi:label-multiple-outline', title, lead, wide: true,
        body: (g.err ? `<p class="lgerr" role="alert">${esc(g.err)}</p>` : '') + `<div class="lmbody">${body}</div>`, foot });
      if (g.view === 'one') this._lmMountPicker();
    },
    // ---- the list
    _lmList(use) {
      const g = this._lm, q = String(g.q || '').trim().toLowerCase();
      const byId = new Map(use.map((u) => [u.label_id, u]));
      const find = field({ label: T('lm_find'), control: `<input class="lmq" type="search" value="${esc(g.q || '')}" aria-label="${T('lm_find')}">` });
      // labels alike by name: each merged into the one holding most (a function's first)
      const alike = labelsAlike(use).map((ids) => ids.map((id) => byId.get(id)).sort((a, b) => (b.fn - a.fn) || (b.n - a.n) || (a.name < b.name ? -1 : 1)));
      const alikeRows = alike.map((grp) => {
        const keep = grp[0];
        return grp.slice(1).map((u) => row({
          key: 'alike-' + u.label_id, cls: 'lmrow', lead: '<ha-icon icon="mdi:label-variant-outline"></ha-icon>',
          title: T('lm_alike_row', { a: esc(u.name), b: esc(keep.name) }), sub: esc(`${u.name}: ${this._lmCounts(u)} · ${keep.name}: ${this._lmCounts(keep)}`),
          actions: u.fn ? [] : [btn({ kind: 'text', act: 'lm-merge', icon: 'mdi:call-merge', text: T('lm_merge_into', { name: esc(keep.name) }), data: { lid: u.label_id, into: keep.label_id } })],
          meta: u.fn ? tag(T('lm_fn'), 'blue') : '',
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
        sub: esc(this._lmCounts(u)), meta: u.fn ? tag(T('lm_fn'), 'blue') : '',
        actions: [btn({ kind: 'text', act: 'lm-one', icon: 'mdi:format-list-bulleted', text: T('lm_open'), data: { lid: u.label_id } })],
        more: btn({ kind: 'icon', act: 'lm-more', icon: 'mdi:dots-vertical', data: { lid: u.label_id }, label: T('lm_more_a', { name: u.name }) }),
      })).join('');
      return `<p class="vnote">${T('lm_note')}</p>`
        + (alikeRows ? section({ key: 'alike', title: `${T('lm_alike_title')} <span class="hhn">${alike.reduce((s, x) => s + x.length - 1, 0)}</span>`, body: `<p class="vnote">${T('lm_alike_note')}</p>` + alikeRows }) : '')
        + (unusedRows ? section({ key: 'unused', title: `${T('lm_unused_title')} <span class="hhn">${unused.length}</span>`, body: `<p class="vnote">${T('lm_unused_note')}</p>` + unusedRows }) : '')
        + section({ key: 'all', title: `${T('lm_all_title')} <span class="hhn">${use.length}</span>`, body: find + (allRows || `<p class="muted hhnone">${use.length ? T('lm_find_none') : T('lm_none')}</p>`) });
    },
    // a label's ⋮: merge, make it a function (or open it), delete when nothing has it, Home Assistant's Labels page
    _lmMoreMenu(el) {
      const u = this._lmUsage().find((x) => x.label_id === el.dataset.lid);
      if (!u) return;
      const items = [];
      items.push(u.fn ? { act: 'lm-merge', icon: 'mdi:call-merge', text: T('lm_merge'), data: { lid: u.label_id }, disabled: true, title: T('lm_fn_no_merge') }
        : { act: 'lm-merge', icon: 'mdi:call-merge', text: T('lm_merge'), data: { lid: u.label_id } });
      items.push(u.fn ? { act: 'lm-fn-open', icon: 'mdi:puzzle-outline', text: T('lm_fn_open'), data: { lid: u.label_id } } : { act: 'lm-fn-make', icon: 'mdi:puzzle-plus-outline', text: T('lm_fn_make'), data: { lid: u.label_id } });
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
      const add = section({ key: 'add', title: T('lm_add_title'), body: `<p class="vnote">${T('lm_add_note', { name: esc(u.name) })}</p><div class="selbox lmadd"></div>`
        + `<div class="lmaddgo">${btn({ kind: 'secondary', act: 'lm-add', icon: 'mdi:plus', text: T('lm_add_go', { name: esc(u.name) }), disabled: !this._lmAddIds().length || g.busy })}</div>` });
      const n = g.sel.size;
      const body = btn({ kind: 'text', act: 'lm-back', icon: 'mdi:arrow-left', text: T('lm_back') })
        + (u.fn ? `<p class="vnote">${T('lm_one_fn', { name: esc(u.name) })}</p>` : '')
        + (groups || `<p class="muted hhnone">${T('lm_nothing')}</p>`) + add;
      const foot = dialogFoot({ cancel: 'close', primary: { act: 'lm-off', icon: 'mdi:label-off-outline', text: n ? esc(P('lm_off_n', n, { name: u.name })) : T('lm_off'), disabled: !n || g.busy }, reason: n ? '' : T('lm_off_why') });
      return { body, foot, title: esc(u.name), lead: esc(this._lmCounts(u)), help: 'labels#a-labels-holders' };
    },
    // Home Assistant's own target picker for what to add (entities, devices, areas)
    _lmMountPicker() {
      const g = this._lm, box = this._$.modal.querySelector('.lmadd');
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
            const b = this._$.modal.querySelector('[data-act="lm-add"]');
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
      const again = this._$.modal.querySelector(`.lmpick[data-id="${CSS.escape(t.dataset.id)}"]`);
      if (again) again.focus();
    },
    // ---- merge one label into another
    _lmMerge(use) {
      const g = this._lm, u = use.find((x) => x.label_id === g.lid);
      const others = use.filter((x) => x.label_id !== g.lid).sort((a, b) => a.name.localeCompare(b.name));
      const into = use.find((x) => x.label_id === g.into);
      const pick = field({ label: T('lm_merge_pick'), control: `<select class="lminto"><option value="">${T('lm_merge_choose')}</option>${others.map((x) => `<option value="${esc(x.label_id)}"${x.label_id === g.into ? ' selected' : ''}>${esc(x.name)}${x.fn ? ' ' + esc(T('lm_fn_paren')) : ''}</option>`).join('')}</select>` });
      let say = '';
      if (into) {
        say = `<p class="vnote">${P('lm_merge_say', u.n, { from: esc(u.name), into: esc(into.name) })}</p>`;
        if (into.fn) say += `<p class="vnote">${T('lm_merge_into_fn', { into: esc(into.name) })}</p>`;
      }
      const body = btn({ kind: 'text', act: 'lm-back', icon: 'mdi:arrow-left', text: T('lm_back') }) + pick + say;
      const why = u.fn ? T('lm_fn_no_merge') : !into ? T('lm_merge_why') : '';
      const foot = dialogFoot({ cancel: 'cancel', primary: { act: 'lm-merge-go', icon: 'mdi:call-merge', text: into ? T('lm_merge_go', { into: esc(into.name) }) : T('lm_merge'), disabled: !!why || g.busy }, reason: why });
      return { body, foot, title: T('lm_merge_title', { name: esc(u.name) }), lead: esc(this._lmCounts(u)), help: 'labels#merging-labels' };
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
        const q = this._$.modal.querySelector('.lmq');
        if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      });
      return true;
    },
    _lmGo(view, lid, into) {
      const g = this._lm;
      if (!g) return;
      Object.assign(g, { view, lid: lid || g.lid, into: into || '', sel: new Set(), add: null, err: '' });
      this._lmDraw();
    },
    // ---- the writes: each a recorder's, one Undo step
    async _lmWrite(text, fn) {
      const g = this._lm;
      if (!g || g.busy) return false;
      g.busy = true; g.err = '';
      this._lmDraw();
      const rec = this._rec();
      let ok = true;
      try {
        await this._w.ready('labels', 'organise');
        await fn(rec);
      } catch (e) { ok = false; if (this._lm === g) g.err = errText(e); }
      if (rec.steps.length) {
        const refresh = async () => { this._store.changed('reg'); await this._ha.quiet(this._loadRegistries(), 'reading the registries again after a label change is undone or redone'); if (this._lm) this._lmDraw(); };
        this._history(rec.step({ label: null, text, onUndo: refresh, onRedo: refresh }));
        this._toast(text, [{ text: T('undo'), fn: () => this._undo() }]);
      }
      this._store.changed('reg');
      await this._ha.quiet(this._loadRegistries(), 'reading the registries again after a label change');
      if (this._lm === g) { g.busy = false; this._lmDraw(); }
      return ok;
    },
    async _lmMergeGo() {
      const g = this._lm;
      if (!g) return;
      const from = g.lid, into = g.into;
      if (!from || !into || from === into || this._data.functions.includes(from) || !this._labelMap.has(into)) return;
      const fromName = this._lmName(from), intoName = this._lmName(into);
      const writes = mergeWrites(from, into, [...this._entMap.values()], [...this._devMap.values()], [...this._areaMap.values()]);
      const ok = await this._lmWrite(T('lm_merge_step', { from: fromName, into: intoName }), async (rec) => {
        for (const w of writes) await rec.registry(w.reg, 'update', w.data);
        await rec.registry('label', 'delete', { label_id: from });
      });
      if (ok && this._lm === g) this._lmGo('one', into);
    },
    async _lmDelete(lid) {
      const u = this._lmUsage().find((x) => x.label_id === lid);
      if (!u || u.n || u.fn) return;
      await this._lmWrite(T('lm_del_step', { name: u.name }), (rec) => rec.registry('label', 'delete', { label_id: lid }));
    },
    async _lmOff() {
      const g = this._lm;
      if (!g || !g.sel.size) return;
      const lid = g.lid, ids = [...g.sel];
      const ents = [...this._entMap.values()], devs = [...this._devMap.values()], areas = [...this._areaMap.values()];
      const ok = await this._lmWrite(P('lm_off_step', ids.length, { name: this._lmName(lid) }), async (rec) => {
        for (const id of ids) { const w = labelWrite(id, lid, false, ents, devs, areas); if (w) await rec.registry(w.reg, 'update', w.data); }
      });
      if (ok && this._lm === g) { g.sel = new Set(); this._lmDraw(); }
    },
    async _lmAdd() {
      const g = this._lm;
      if (!g) return;
      const lid = g.lid, ids = this._lmAddIds();
      if (!ids.length) return;
      const ents = [...this._entMap.values()], devs = [...this._devMap.values()], areas = [...this._areaMap.values()];
      // an entity set up in YAML has no registry entry, so no labels: said so, the rest added
      const none = ids.filter((id) => !id.startsWith('device:') && !id.startsWith('area:') && !this._entMap.has(id));
      const ok = await this._lmWrite(P('lm_add_step', ids.length - none.length, { name: this._lmName(lid) }), async (rec) => {
        for (const id of ids) { const w = labelWrite(id, lid, true, ents, devs, areas); if (w) await rec.registry(w.reg, 'update', w.data); }
      });
      if (this._lm !== g) return;
      if (none.length) { g.err = P('lm_add_yaml', none.length, { list: none.slice(0, 3).join(', ') }); }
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
      this._history(rec.step({ label: null, text: T('add_as_functions', { count: P('n_labels', 1) }) }));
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
