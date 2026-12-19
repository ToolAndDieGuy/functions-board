import { CAPTURE_KEY, COLORS, HELPER_DOMAINS, HELPER_PLATFORMS, HELPER_TYPES, P, T, anchor, clash, dialog, dialogFoot, errText, esc, field, btn, html } from '../lib/index.js';

export const functionsPart = {
    /* ======================================================================================================
       part: functions: making, editing, hiding and deleting functions; labelling what's made in the editor drawer
       Owns _watch, _fnIcon, _fnColor (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._watch = new Map(); },
        // making new things for the open function
        actions: {
          'new-automation': (el, { need }) => { if (need()) this._create('automation'); },
          'new-script': (el, { need }) => { if (need()) this._create('script'); },
          'new-helper': (el, { need }) => { if (need()) { const at = this._menuAt(el, 'add-menu'); if (this._menuEl && this._menuAnchor === at && at === el) this._closeMenu(); else this._helperMenu(at); } },
          'add-menu': (el, { need }) => { if (need()) { if (this._menuEl && this._menuAnchor === el) this._closeMenu(); else this._addMenu(el); } },
          'layout-menu': (el, { need }) => { if (need() && this._model) { if (this._menuEl && this._menuAnchor === el) this._closeMenu(); else this._layoutMenu(el); } },
          'mode-info': () => { this._modeModal(); },
          'mode-go': () => { this._closeModal(); this._goOptions(); },
          'mk-helper': (el, { need }) => { if (need()) this._create('helper', el.dataset.domain, el.dataset.name); },
          'mk-scene': (el, { need }) => { if (need()) this._create('scene'); },
          'mk-more': () => { this._helperMoreMenu(); },
          'mk-back': () => { this._helperMenu(this._menuAnchor); },
        },
        change: (t) => this._fnChange(t),
        input: (t) => this._fnInput(t),
      };
    },
    // something was created in the editor drawer: give it the function's label and keep an eye on it
    // something just made in the editor drawer, labelled and watched for a while (its id may change)
    _isWatched(id) { return this._watch.has(id); },
    async _captured(id, c) {
      const w = { label: c.label, until: Date.now() + 20000, cat: null };
      this._watch.set(id, w);
      this._clock.after('watch:' + id, 20500, () => { if (this._watch.get(id) === w) this._watch.delete(id); });
      try {
        const u = await this._label(id, c.label, true, true);
        w.cat = u.cat;
        this._labelStep(T('add_to_6', { id, fnName: this._fnName(c.label) }), c.label, [u]);
        this._toast(T('added_to_5', { fnName: this._fnName(c.label), id }), [{ text: T('undo'), fn: () => this._undo() }]);
      } catch (e) { this._toast(T('created_but_could_not_label', { id })); }
    },
    // Home Assistant's automation and script editors write the labels, category and area from their save
    // dialog just after a new item is created. That wipes the label the board added, so put it back (and the
    // category, if the dialog left it empty) for 20 seconds after creation, keeping whatever the dialog set.
    async _rewatch(id) {
      const w = this._watch.get(id);
      if (!w || Date.now() > w.until) { this._watch.delete(id); return; }
      const reg = await this._ws({ type: 'config/entity_registry/get', entity_id: id }, { optional: 'an entity set up in YAML has no registry entry', fallback: null });
      if (!reg) return;
      const labels = reg.labels || [], cats = reg.categories || {};
      const msg = { entity_id: id };
      if (!labels.includes(w.label)) msg.labels = labels.concat([w.label]);
      if (w.cat && !cats[w.cat[0]]) msg.categories = { [w.cat[0]]: w.cat[1] };
      if (msg.labels || msg.categories) await this._w.registry('entity', 'update', msg, { fallback: null });
    },
    // Add or remove a function's label on one item. Returns what changed, so it can be undone:
    // { id, label, add, had, cat: [scope, category_id] when it also filed the item under the function's category }
    // (0.22.0: w, a recorder when the change is part of one undo step; the write gateway otherwise)
    async _label(id, label, add, withCat, w = this._w) {
      if (id.startsWith('device:')) {
        const did = id.slice(7), dev = this._devMap.get(did);
        const labels = new Set((dev && dev.labels) || []), had = labels.has(label);
        if (add) labels.add(label); else labels.delete(label);
        const r = await w.registry('device', 'update', { device_id: did, labels: [...labels] });
        if (r && r.id) this._devMap.set(r.id, r);  // a second quick change starts from this one, not the cached list
        return { id, label, add, had };
      }
      const reg = await this._ws({ type: 'config/entity_registry/get', entity_id: id });
      const labels = new Set(reg.labels || []), had = labels.has(label);
      if (add) labels.add(label); else labels.delete(label);
      const msg = { entity_id: id, labels: [...labels] };
      const cats = this._layout(label).categories;
      let cat = null;
      if (add && withCat && cats) {
        const scope = this._scopeOf(id) || (HELPER_PLATFORMS.has(reg.platform) ? 'helpers' : null);
        const cur = reg.categories || {};
        if (scope && cats[scope] && !cur[scope]) { msg.categories = { [scope]: cats[scope] }; cat = [scope, cats[scope]]; }
      }
      const r = await w.registry('entity', 'update', msg);
      const e = r && (r.entity_entry || r);
      if (e && e.entity_id) this._entMap.set(e.entity_id, Object.assign({}, this._entMap.get(e.entity_id) || {}, e));
      return { id, label, add, had, cat };
    },
    // reverse one _label() change: the label comes off again (or goes back on), and the category it set goes too
    async _unlabel(u) {
      if (!u || u.had === u.add) return;
      if (u.id.startsWith('device:')) { await this._label(u.id, u.label, !u.add, false); return; }
      const reg = await this._ws({ type: 'config/entity_registry/get', entity_id: u.id });
      const labels = new Set(reg.labels || []);
      if (u.add) labels.delete(u.label); else labels.add(u.label);
      const msg = { entity_id: u.id, labels: [...labels] };
      if (u.cat && (reg.categories || {})[u.cat[0]] === u.cat[1]) msg.categories = { [u.cat[0]]: null };
      await this._w.registry('entity', 'update', msg);
    },
    // undo step for one or more _label() changes, with a check that the items still carry what the step left
    _labelStep(text, label, recs) {
      const live = recs.filter((u) => u && u.had !== u.add);
      if (!live.length) return;
      const state = async (u, wantOn) => {
        if (u.id.startsWith('device:')) { const d = this._devMap.get(u.id.slice(7)); return !!d && (d.labels || []).includes(u.label) === wantOn; }
        const r = await this._ws({ type: 'config/entity_registry/get', entity_id: u.id }, { optional: 'an entity set up in YAML has no registry entry', fallback: null });
        return !!r && (r.labels || []).includes(u.label) === wantOn;
      };
      // (0.22.0: each item's label noted in a recorder: whether it carries the label is what's checked)
      const rec = this._rec();
      for (const u of live) {
        rec.note({ now: async () => ((await state(u, true)) ? 'on' : 'off'), before: u.add ? 'off' : 'on', after: u.add ? 'on' : 'off', undo: () => this._unlabel(u), redo: () => this._label(u.id, u.label, u.add, !!u.cat) });
      }
      this._keep(rec, { label, text });
    },

    /* ---------- drawer: native editors, traces, runs ---------- */
    // open Home Assistant's own editor or create dialog in the drawer; whatever it creates joins the function
    _create(kind, domain, name) {
      const label = this._data.ui.current;
      this._closeMenu();
      this._capture = { label, kind, domain: domain || null };
      const map = {
        automation: ['/config/automation/edit/new', T('new_automation')],
        script: ['/config/script/edit/new', T('new_script')],
        scene: ['/config/scene/edit/new', T('new_scene')],
        helper: domain ? [`/config/helpers/add?domain=${encodeURIComponent(domain)}`, T('new', { name: (name || domain).toLowerCase() })] : ['/config/helpers', T('helpers')],
      };
      this._openDrawer(map[kind][0], map[kind][1], { capture: true });
    },
    _helperMenu(btn) {
      const items = HELPER_TYPES.map(([d, t, i]) => ({ act: 'mk-helper', data: { domain: d, name: t }, icon: i, text: t }));
      items.push({ act: 'mk-more', icon: 'mdi:dots-horizontal', text: T('more_helper_types_2'), title: T('template_group_derivative_utility_meter') });
      items.push({ sep: true });
      items.push({ act: 'mk-scene', icon: 'mdi:palette-outline', text: T('scene') });
      this._menu(btn, items, T('create_in_this_function'));
    },
    async _helperMoreMenu() {
      const anchor = this._menuAnchor;
      this._menu(anchor, [{ text: T('loading_2'), disabled: true }], T('more_helper_types'));
      let domains = [];
      try { domains = await this._api('GET', 'config/config_entries/flow_handlers?type=helper'); } catch (e) { domains = []; }
      const man = domains.length ? await this._ws({ type: 'manifest/list', integrations: domains }, { fallback: [] }) : [];
      const names = new Map((man || []).map((x) => [x.domain, x.name]));
      const list = domains.map((d) => [d, names.get(d) || d.replace(/_/g, ' ')]).sort((a, b) => a[1].localeCompare(b[1]));
      if (this._menuAnchor !== anchor) return;
      this._menu(anchor, [{ act: 'mk-back', icon: 'mdi:arrow-left', text: T('back') }, { sep: true }]
        .concat(list.length ? list.map(([d, n]) => ({ act: 'mk-helper', data: { domain: d, name: n }, icon: 'mdi:tune-variant', text: n })) : [{ text: T('no_other_helper_types_found'), disabled: true }]), T('more_helper_types'));
    },
    async _resumeCapture() {
      if (this._mode() !== 'panel') return;
      let c = null;
      try { c = JSON.parse(sessionStorage.getItem(CAPTURE_KEY) || 'null'); sessionStorage.removeItem(CAPTURE_KEY); } catch (e) { c = null; }
      if (!c || !c.label || typeof c.since !== 'number' || Date.now() - c.at > 30 * 60000) return;
      const ents = await this._ws({ type: 'config/entity_registry/list' }, { fallback: [] });
      const made = (ents || []).filter((e) => (e.created_at || 0) > c.since).slice(0, 5);
      for (const e of made) if (await this._captureMatch(e.entity_id, c, e)) await this._captured(e.entity_id, c);
    },
    // does this new entity belong to what was being created?
    async _captureMatch(id, c, reg) {
      const dom = id.split('.')[0];
      if (c.kind === 'automation' || c.kind === 'script' || c.kind === 'scene') return dom === c.kind;
      if (c.kind !== 'helper') return false;
      if (HELPER_DOMAINS.has(dom)) return true;
      if (!reg) reg = await this._ws({ type: 'config/entity_registry/get', entity_id: id }, { optional: 'an entity set up in YAML has no registry entry', fallback: null });
      return !!(reg && (HELPER_PLATFORMS.has(reg.platform) || (c.domain && reg.platform === c.domain)));
    },
    _endCapture() {
      // a few seconds' grace: the item saved just before the drawer closed still gets the label
      const c = this._capture;
      if (!c) return;
      this._clock.after('capture', 3000, () => { if (this._capture === c) this._capture = null; });
    },

    /* ---------- functions: create / edit / remove ---------- */
    // the function dialog's colour and icon
    _fnChange(t) {
      if (t.name === 'color' && t.tagName === 'SELECT') { this._fnColor = t.value; return true; }
      return false;
    },
    _fnInput(t) { if (t.name === 'icon' && t.tagName === 'INPUT') { this._fnIcon = t.value.trim(); return true; } return false; },
    _fnModal(label) {
      const l = label ? this._labelMap.get(label) : null;
      this._editing = label || null;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'getting-started#or-start-a-function-by-hand',
        icon: l ? 'mdi:pencil-outline' : 'mdi:plus', title: l ? T('edit_function') : T('new_function_2'), lead: l ? T('this_edits_the_home_assistant') : T('this_creates_a_home_assistant'),
        body: field({ label: T('name'), control: `<input name="name" value="${esc(l ? l.name : '')}" placeholder="${T('e_g_bathroom_heater_filter')}">` })
          + field({ label: T('description'), control: `<input name="desc" value="${esc(l && l.description ? l.description : '')}" placeholder="${T('what_this_function_does_optional')}">` })
          + `<div class="row"><div class="selbox" data-sel="icon"></div><div class="selbox" data-sel="color"></div></div>`
          + (l ? '' : `<label class="chk"><input type="checkbox" name="cats" checked>${T('also_file_new_automations_scripts')}</label>`),
        foot: dialogFoot({ primary: { act: 'modal-save', text: l ? T('save') : T('create_2') } }),
      });
      this._mountPickers(l && l.icon ? l.icon : 'mdi:puzzle-outline', l && l.color ? l.color : 'indigo');
      this._clock.after('focus', 50, () => { const i = m.querySelector('input[name=name]'); if (i) i.focus(); });
    },
    _mountPickers(icon, color) {
      this._fnIcon = icon; this._fnColor = color;
      const m = this._$.modal, iconBox = m.querySelector('[data-sel="icon"]'), colorBox = m.querySelector('[data-sel="color"]');
      if (!iconBox || !colorBox) return;
      // plain inputs first; swapped for Home Assistant's own pickers as soon as they are loaded
      iconBox.innerHTML = `<label>${T('icon')}<input name="icon" value="${esc(icon)}"></label>`;
      colorBox.innerHTML = `<label>${T('colour')}<select name="color">${COLORS.map((c) => `<option value="${c}" ${c === color ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`;
      this._ensureSelector().then((ok) => {
        if (!ok || !iconBox.isConnected) return;
        const mk = (box, selector, label, value, set) => {
          const el = document.createElement('ha-selector');
          el.hass = this._hass; el.selector = selector; el.label = label; el.value = value;
          el.addEventListener('value-changed', (e) => { e.stopPropagation(); set(e.detail.value); el.value = e.detail.value; });
          box.innerHTML = ''; box.appendChild(el);
        };
        mk(iconBox, { icon: {} }, T('icon'), this._fnIcon, (v) => { this._fnIcon = v; });
        mk(colorBox, { ui_color: {} }, T('colour'), this._fnColor, (v) => { this._fnColor = v; });
      });
    },
    async _saveFn() {
      const m = this._$.modal, v = (n) => m.querySelector(`[name=${n}]`);
      const name = v('name').value.trim();
      if (!name) { v('name').focus(); return; }
      const icon = this._fnIcon || 'mdi:puzzle-outline', color = this._fnColor || null, desc = v('desc').value.trim();
      // Home Assistant label names are unique: say what the name is already used by, and offer the way out
      const clash = this._labels.find((l) => String(l.name).toLowerCase() === name.toLowerCase() && l.label_id !== this._editing);
      if (clash) { this._nameClash(clash); return; }
      try {
        if (this._editing) {
          const old = this._labelMap.get(this._editing), lid = this._editing;
          const before = { name: old.name, icon: old.icon, color: old.color, description: old.description || '' };
          const after = { name, icon, color, description: desc };
          const rec = this._rec();
          // (0.37.1, N29) a step also when the answer never came: the Recorder holds it then
          try { await rec.registry('label', 'update', Object.assign({ label_id: lid }, after)); } finally { this._keep(rec, { label: lid, text: T('edit', { name: before.name }) }); }
          this._closeModal();
          await this._loadRegistries(); this._renderList(); this._renderHeader();
          return;
        }
        const st = await this._createFn({ name, icon, color, desc, cats: !!(v('cats') && v('cats').checked) });
        this._history(this._rec().wrap({
          get label() { return st.lid; }, text: T('create', { name }),
          check: async (dir) => dir !== 'undo' || (await this._labelCount(st.lid)) === 0,
          undo: async () => { st.layout = this._data.layouts[st.lid] || null; this._takeOff(st.lid); delete this._data.layouts[st.lid]; await this._dropCategories(st.made); await this._w.registry('label', 'delete', { label_id: st.lid }); this._save(); await this._loadRegistries(); },
          redo: async () => { await this._loadRegistries(); Object.assign(st, await this._createFn({ name, icon, color, desc, cats: st.cats, layout: st.layout })); if (!this._data.ui.current) this._data.ui.current = st.lid; await this._loadRegistries(); },
        }));
        this._closeModal();
        await this._loadRegistries();
        this._open(st.lid);
      } catch (e) { this._toast(T('could_not_save', { message: errText(e) })); }
    },
    async _createFn(o) {
      const msg = { name: o.name, icon: o.icon };
      if (o.color) msg.color = o.color;
      if (o.desc) msg.description = o.desc;
      const lbl = await this._w.registry('label', 'create', msg);
      if (o.layout) this._data.layouts[lbl.label_id] = o.layout;
      const L = this._layout(lbl.label_id);
      let made = [];
      if (o.cats) { const r = await this._categories(o.name, o.icon); L.categories = r.ids; made = r.made; }
      if (!this._data.functions.includes(lbl.label_id)) this._data.functions.push(lbl.label_id);
      this._save();
      return { lid: lbl.label_id, made, cats: o.cats };
    },
    // delete categories a step created, unless something else has been filed under them since
    async _dropCategories(made) {
      if (!made || !made.length) return;
      const ents = await this._ws({ type: 'config/entity_registry/list' }, { fallback: null });
      for (const [scope, cid] of made) {
        if (!ents || ents.some((e) => (e.categories || {})[scope] === cid)) continue;
        await this._w.registry('category', 'delete', { scope, category_id: cid }, { fallback: null });
      }
    },
    // how many items carry a label right now (fresh from Home Assistant)
    async _labelCount(label) {
      const [ents, devs] = await Promise.all([this._ws({ type: 'config/entity_registry/list' }), this._ws({ type: 'config/device_registry/list' })]);
      return ents.filter((e) => (e.labels || []).includes(label)).length + devs.filter((d) => (d.labels || []).includes(label)).length;
    },
    // Hide from board: the label, its items and the layout all stay; Import > Labels or the name check brings it back
    _hideFunction(label) {
      const name = this._fnName(label), at = this._data.functions.indexOf(label);
      this._takeOff(label);
      const rec = this._rec();
      rec.note({
        now: async () => this._data.functions.includes(label), before: true, after: false,
        undo: async () => { if (!this._data.functions.includes(label)) this._data.functions.splice(Math.max(0, at), 0, label); this._data.ui.current = label; this._save(); },
        redo: async () => this._takeOff(label),
      });
      this._keep(rec, { label: null, text: T('hide_2', { name }) });
      this._renderList();
      if (this._page && this._data.functions.length) { if (this._model && this._model.label === label) { this._model = null; this._clearWorld(); } this._pageSync(); }
      else if (this._data.ui.current) this._open(this._data.ui.current);
      else { this._leavePage(); this._renderHeader(); this._setEmpty(); }
      this._toast(T('hid_its_label_and_items', { name }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
    async _deleteItemDialog(id) {
      if (!this._full()) return;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'where-used#before-you-delete', icon: 'mdi:delete-outline', title: T('delete_3'), body: `<div class="muted">${T('checking_what_uses_it')}</div>`, foot: dialogFoot({ cancel: 'cancel' }) });
      // (0.36.6, D32) this dialog, while it's the one open: closed or another opened meanwhile, nothing is put in its place
      const mine = m.firstElementChild, still = () => !m.hidden && m.firstElementChild === mine;
      const plan = await this._howDelete(id), read = await this._impactRead();
      if (!still()) return;
      // what uses it, and will refer to something that's gone (0.27.0: the uses engine, dashboards and flows too)
      const ids = [id].concat(plan.siblings || []), imp = read ? this._impactFor(read, ids, new Set(ids)) : null;
      this._pendingDelete = { kind: 'item', plan: [plan], label: this._data.ui.current };
      const kind = this._tagOf(id).toLowerCase();
      m.innerHTML = dialog({ help: 'where-used#before-you-delete',
        icon: 'mdi:delete-outline', title: T('delete_2', { name: esc(plan.name) }),
        body: plan.can
          ? `<p class="dtext">${T('deletes_this_from_home_assistant', { kind: esc(kind), where: esc(plan.where), extra: plan.how === 'entry' && plan.siblings && plan.siblings.length > 1 ? T('that_also_deletes_the_same', { n: esc(P('n_other_entities', plan.siblings.length - 1)) }) : '' })}</p>${this._impactHtml(imp, T('imp_del_item'))}<p class="dtext ${plan.undo ? '' : 'dno'}">${plan.undo ? T('undo_brings_it_back_with') : esc(T('this_can_t_be_undone', { why: plan.why }))}</p>`
          : `<p class="dtext">${T('the_board_can_t_delete', { why: esc(plan.why) })}</p>${this._impactHtml(imp, T('imp_del_elsewhere'))}`,
        foot: dialogFoot({ cancel: plan.can ? 'cancel' : 'close', primary: plan.can ? { act: 'del-go', text: T('delete_3'), kind: 'danger', confirm: true } : null }),
      });
    },
    async _deleteFnDialog(label, withItems) {
      if (!this._full()) return;
      const m = this._$.modal, name = this._fnName(label);
      m.hidden = false;
      m.innerHTML = dialog({ help: 'where-used#before-you-delete', icon: 'mdi:delete-outline', wide: true, title: T('delete_2', { name: esc(name) }), body: `<div class="muted">${T('checking_what_it_contains_and')}</div>`, foot: dialogFoot({ cancel: 'cancel' }) });
      const mineDlg = m.firstElementChild, still = () => !m.hidden && m.firstElementChild === mineDlg;
      // (0.36.11, J06) a read that fails says so, in the dialog: it stayed on "Checking…" for good, with nothing said
      try { return await this._deleteFnPlan(label, withItems, name, still); } catch (e) {
        if (still()) m.innerHTML = dialog({ help: 'where-used#before-you-delete', icon: 'mdi:delete-outline', wide: true, title: T('delete_2', { name: esc(name) }), body: html`<div class="dwarn" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${T('del_unread', { e: errText(e) })}</p></div></div>`, foot: dialogFoot({ left: [btn({ kind: 'text', act: withItems ? 'fnm-delall' : 'fnm-del', icon: 'mdi:refresh', text: T('try_again'), data: { label } })], cancel: 'close' }) });
        return undefined;
      }
    },
    // (0.37.1, a third review: 07) the final deletion set (d.plan, ticked) against what uses each piece now: → Map(id →
    // why it stays) for what something not deleted uses; what may go gets p.usedBy (its users among what goes, deleted
    // before it). null: the uses couldn't be read
    async _delFinalHold(d) {
      const read = await this._impactRead();
      if (!read) return null;
      const idsOf = (p) => (p.id.startsWith('device:') ? [p.id].concat(this._ents.filter((e) => e.device_id === p.id.slice(7)).map((e) => e.entity_id)) : [p.id].concat(p.siblings || []));
      const going = new Set(d.plan.flatMap(idsOf)), hold = new Map();
      d.plan.forEach((p) => {
        const ids = idsOf(p), imp = this._impactFor(read, ids, going), why = this._sharedWhy(p, d.label, [...going], imp);
        if (why) { hold.set(p.id, why); return; }
        const own = new Set(ids);
        p.usedBy = [...new Set(this._impactFor(read, ids, own).users.filter((u) => going.has(u.who) && !own.has(u.who)).map((u) => u.who))];
      });
      return hold;
    },
    async _deleteFnPlan(label, withItems, name, still, hold) {
      const m = this._$.modal;
      await this._loadRegistries();
      const ents = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id);
      const devs = this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id);
      const L = this._data.layouts[label] || {};
      const cats = await this._fnCategories(label, withItems ? ents : []);
      let plan = [];
      if (withItems) {
        for (const id of ents.concat(devs)) plan.push(await this._howDelete(id));
        // what's shared is never deleted (0.11.0): it stays, in its other functions, until nothing else has it. From the
        // uses engine (0.27.0): a piece only a dashboard shows is offered unticked, saying which
        const read = await this._impactRead(), mine = new Set(ents.concat(devs));
        plan.forEach((p) => {
          if (!p.can) return;
          const ids = p.id.startsWith('device:') ? [p.id].concat(this._ents.filter((e) => e.device_id === p.id.slice(7)).map((e) => e.entity_id)) : [p.id].concat(p.siblings || []);
          const imp = read ? this._impactFor(read, ids, mine) : null, why = this._sharedWhy(p, label, ents, imp);
          if (why) Object.assign(p, { can: false, kept: true, why });
          else if (hold && hold.has(p.id)) Object.assign(p, { can: false, kept: true, why: hold.get(p.id) });
          else if (imp && imp.ask.length) p.ask = imp.ask.map((u) => this._impactWho(u));
        });
      }
      if (!still()) return;
      this._pendingDelete = { kind: 'function', label, withItems, plan, cats, ents, devs };
      const box = (L.frames || []).length, notes = (L.notes || []).length;
      const items = withItems ? `<div class="dlist">${plan.map((p, i) => `<label class="drow ${p.can ? '' : 'dcant'}"><input type="checkbox" data-delpick="${i}" ${p.can ? (p.ask ? '' : 'checked') : 'disabled'}>`
        + `<span class="tag">${esc(this._tagOf(p.id))}</span><span class="mn"><b>${esc(p.name)}</b><small>${esc(p.id.startsWith('device:') ? 'device' : p.id)}${p.can ? (p.undo ? '' : T('can_t_be_undone')) : ' · ' + esc(p.why)}${p.can && p.ask ? ' · ' + esc(T('imp_ask_dash', { names: p.ask.join(', ') })) : ''}</small></span></label>`).join('')}</div>${plan.some((p) => p.kept) ? `<p class="dtext">${T('shared_items_stay')}</p>` : ''}` : '';
      const catLine = cats.length ? `<label class="chk"><input type="checkbox" data-delcats ${cats.every((c) => c.free) ? 'checked' : ''}>${T('also_delete_the_named', { count: esc(P('n_categories', cats.length)), name: esc(name), cats: esc(cats.map((c) => c.scope === 'helpers' ? 'helpers' : c.scope + 's').join(', ')), extra: cats.some((c) => !c.free) ? T('other_items_are_filed_there') : withItems ? '' : T('only_this_function_s_items') })}</label>` : '';
      m.innerHTML = dialog({ help: 'where-used#before-you-delete',
        icon: 'mdi:delete-outline', wide: true, title: T('delete_2', { name: esc(name) }),
        body: `${hold && hold.size ? `<div class="dwarn" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${esc(P('del_recheck_kept', hold.size))}</p></div></div>` : ''}<p class="dtext">${T('deletes_the_label')} <b>${esc(name)}</b>${T('home_assistant_removes_it_from', { n: esc(P('n_items', ents.length + devs.length)), extra: withItems ? '' : T('the_items_themselves_stay_where') })}</p><p class="dtext">${T('deletes_the_board_s_layout', { extra: box ? ', ' + P('n_frames', box) : '', extra2: notes ? ', ' + P('n_notes', notes) : '' })}</p>${withItems ? `<p class="dtext">${T('deletes_these_from_home_assistant')}</p>${items}` : ''}${catLine}<p class="dtext">${withItems && plan.some((p) => p.can && !p.undo) ? T('undo_brings_back_the_function') : T('undo_brings_it_all_back')}</p>`,
        foot: (withItems && plan.length ? this._snapFreshNote() : '') + dialogFoot({ primary: { act: 'del-go', text: withItems ? T('delete_function_and_items') : T('delete_function'), kind: 'danger', confirm: true } }),
      });
    },
    async _deleteGo() {
      const d = this._pendingDelete, m = this._$.modal;
      if (!d) return;
      const go = m.querySelector('[data-act="del-go"]');
      if (go) { go.disabled = true; go.textContent = T('deleting'); }
      if (d.kind === 'function') {
        const picks = new Set([...m.querySelectorAll('[data-delpick]:checked')].map((x) => +x.dataset.delpick));
        d.plan = d.plan.filter((p, i) => p.can && picks.has(i));
        d.dropCats = !!(m.querySelector('[data-delcats]') && m.querySelector('[data-delcats]').checked);
        // (0.37.1, a third review: 07) what uses each piece, looked at again against what is deleted in the end: a
        // piece something staying uses (another of the function's, not ticked) stays, and the review is shown again
        if (d.withItems && d.plan.length) {
          let hold;
          try { hold = await this._delFinalHold(d); } catch (e) { hold = null; this._toast(T('could_not_delete_2', { message: errText(e) })); }
          if (!hold) { this._pendingDelete = null; this._closeModal(); return; }
          if (hold.size) {
            const name = this._fnName(d.label), mine = m.firstElementChild, still = () => !m.hidden && m.firstElementChild === mine;
            await this._deleteFnPlan(d.label, true, name, still, hold);
            return;
          }
        }
      }
      // (0.37.1, N09) deleting a function with its items: a snapshot of now first; none, nothing is deleted
      if (d.kind === 'function' && d.withItems && d.plan.length) {
        try { d.snapSaid = await this._snapFresh('function.delete'); } catch (e) { this._pendingDelete = null; this._toast(T('could_not_delete_2', { message: errText(e) })); this._closeModal(); return; }
      }
      this._pendingDelete = null;
      try {
        if (d.kind === 'item') await this._runItemDelete(d);
        else await this._runFnDelete(d);
      } catch (e) { this._toast(T('could_not_delete_2', { message: errText(e) })); }
      this._closeModal();
    },
    // (0.37.1, a third review: 01, 07, 08) each item read again just before it is deleted, found by who it is: gone,
    // or not as the review (or Undo) left it (moved, edited, its settings changed), it is left and said; what is
    // deleted, and kept for Undo, is what was read then. o.force ("Redo anyway"): changed or moved, the thing itself is
    // still deleted, never what has its entity id. What uses others goes first, and a piece something not deleted uses
    // (p.usedBy, its users among these) stays
    async _deleteItems(plan, o = {}) {
      const done = [], failed = [], logic = (p) => (p.how === 'config' ? 0 : 1);
      const gone = new Set();
      const go = async (p) => {
        let r;
        try { r = await this._delNow(p); } catch (e) { failed.push(p.name + ': ' + T('del_unread_now', { e: errText(e) })); return; }
        if (!r.now) { failed.push(p.name + ': ' + r.why); return; }
        if (!r.same && !o.force) { failed.push(p.name + ': ' + r.why + ' ' + T('del_review_again')); return; }
        const q = r.now;
        try {
          if (q.how === 'config') await this._w.deleteConfig(q.dom, q.cid);
          else if (q.how === 'collection') await this._w.helper(q.dom, 'delete', { [q.dom + '_id']: q.item.id });
          else if (q.how === 'entry') await this._w.deleteEntry(q.entryId);
          Object.assign(p, { id: q.id, name: q.name, reg: q.reg, cfg: q.cfg, item: q.item, cid: q.cid, entryId: q.entryId, siblings: q.siblings, undo: q.undo, isBack: false });
          [p.id].concat(p.siblings || []).forEach((x) => gone.add(x));
          done.push(p);
        } catch (e) { failed.push(p.name + ': ' + (errText(e))); }
      };
      // (0.37.1b5) in rounds: what something else in the batch uses waits for it (a script that an automation in the
      // batch calls, met first, was refused), until a round deletes nothing more; what still waits then is said
      let left = plan.filter((x) => x.can).sort((a, b) => logic(a) - logic(b));
      for (let moved = true; moved && left.length;) {
        moved = false;
        const wait = [];
        for (const p of left) {
          if ((p.usedBy || []).some((u) => !gone.has(u))) wait.push(p);
          else { moved = true; await go(p); }
        }
        left = wait;
      }
      left.forEach((p) => { const stuck = (p.usedBy || []).filter((u) => !gone.has(u)); failed.push(p.name + ': ' + T('del_kept_for', { names: stuck.map((u) => this._nameOf(u)).join(', ') })); });
      return { done, failed };
    },
    // take a function off the list (the label stays); opens another one if it was on screen
    _takeOff(label) {
      this._data.functions = this._data.functions.filter((f) => f !== label);
      if (this._data.ui.current === label) {
        this._data.ui.current = this._data.functions[0] || null;
        this._model = null; this._clearWorld();
      }
      this._save();
    },
    // label several items, carrying on past ones that can't take a label; one undo step for all of them
    async _labelMany(ids, label, withCat) {
      const done = [], skipped = [], undo = [];
      for (const id of ids) {
        try { undo.push(await this._label(id, label, true, withCat)); done.push(id); }
        // (0.22.2) no snapshot: every other label would be refused too
        catch (e) { if (e && e.code === 'no_snapshot') throw e; skipped.push({ id, why: this._noLabelWhy(id, e) }); }
      }
      if (done.length) this._labelStep(T('add_to', { count: P('n_items', done.length), fnName: this._fnName(label) }), label, undo);
      return { done, skipped };
    },

};
