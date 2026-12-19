import { restoreResult, isNotFound, identify, isIdentity, platformOf, verBehaves, btn, canon, namesId, cleanLayout, devIdsIn, dialog, dialogFoot, dialogOpen, diffSnapshots, errText, esc, field, helpBtn, P, restoreApply, restorePlan, snapOn, swapDevs, T, uid, VER_DOMAINS, VER_HELPERS, verLayoutKey, verPrint } from '../lib/index.js';

export const versionsPart = {
    /* ======================================================================================================
       part: versions: saved versions: the drawer, a version's tab, comparing, restoring Owns _verPending, _verUrlDone,
       _verSnaps, _verDelPlan, _verCmp, _verDn, _verDnGen, _verOnDrawn (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        // versions
        actions: {
          'ver-new': () => { this._verNewDlg(); },
          'ver-onoff-back': (el) => this._verOnBack(el.dataset.id),
          'ver-save': () => { this._verSave(); },
          'ver-over': () => { this._verOverDlg(); },
          'ver-over-go': () => { this._verOver(); },
          'ver-open': (el) => { this._verOpenTab(el.dataset.id); },
          'ver-compare': (el) => { this._verCompareDlg(el.dataset.id); },
          'ver-sbx': (el) => { this._verOpenTab(el.dataset.id, true); },
          'ver-sbx-cur': () => { this._verTrySandbox(); },
          'ver-restore': (el) => { this._verRestore(el.dataset.id); },
          'ver-restore-go': () => this._verRestoreGo(),
          'ver-more': (el) => { this._verMore(el); },
          'ver-edit': (el) => { this._closeMenu(); this._verEditDlg(el.dataset.id); },
          'ver-edit-save': () => { this._verEditSave(); },
          'ver-del': (el) => { this._closeMenu(); this._verDelDlg(el.dataset.id); },
          'ver-del-go': () => this._verDel(),
          'vtab': (el) => { this._verView(el.dataset.id || null); },
          'vtab-x': (el) => { this._verCloseTab(el.dataset.id); },
          'vtab-win': (el) => { window.open(location.pathname + '?version=' + encodeURIComponent(el.dataset.id), '_blank', 'noopener'); },
        },
        change: (t) => this._verChange(t),
      };
    },
    // top to bottom (the function's layout says so)
    _vert() { return !!(this._model && this._layout(this._model.label).dir === 'down'); },
    /* ---------- Sandbox (Phase 10): the drawer, the controls, the timeline ---------- */
    /* ---------- versions (0.8.0): named snapshots of a function, kept by the integration (functions_board/version_*).
       A snapshot is what Home Assistant's own APIs return: the configs of the function's automations and scripts,
       its UI helpers' settings, which items are in it, its layout, and the devices its steps use. Saving one changes
       nothing. A version opens in a tab of its own (read-only, marked against what's there now), can be tried in
       the sandbox, and in Full manager can be restored through the same config APIs Home Assistant's editors use,
       after a dialog that lists every change; what's there before is saved first if the person ticks that box. ---------- */
    _verOK() { return this._storeMode === 'shared'; },
    async _verList(label) { return (await this._verListAll(label)).vs; },
    // the versions and the one the function was last made from ({ id, print }: its fingerprint right after, 0.11.3)
    async _verListAll(label) { const r = await this._ws({ type: 'functions_board/versions', label }); return { vs: (r && r.versions) || [], made: (r && r.active) || null }; },
    // which version is active: one that's what's there now, the one it was last made from first; or the one it was
    // last made from, if nothing has changed since (Home Assistant may write a config back a little differently from
    // how it was saved, and what was added since may only be turned off). The base is the version unsaved changes
    // came from: Save writes over it.
    // which version the function is now (0.11.3): its wiring the same (verPrint) and its layout too (verLayoutKey); the
    // one it was made from first, then the newest. base: what Save writes over (the active one, else the one it was
    // made from, else one whose wiring it has, else the newest; the dialog names it). layoutOnly: the wiring is a
    // version's, the layout isn't
    async _verResolve(label) {
      const [{ vs, made }, now] = await Promise.all([this._verListAll(label), this._verSnapshot(label)]);
      const print = verPrint(now), from = made && vs.find((v) => v.id === made.id) || null;
      const keys = new Set(this._model ? this._model.nodes.keys() : []), mine = verLayoutKey(now.layout, keys);
      const cands = from && (from.print === print || made.print === print) ? [from] : [];
      vs.slice().reverse().forEach((v) => { if (v.print && v.print === print && !cands.includes(v)) cands.push(v); });
      let active = null;
      for (const v of cands) { if (verLayoutKey((await this._verSnapOf(label, v)).layout, keys) === mine) { active = v; break; } }
      const base = active || from || cands[0] || vs[vs.length - 1] || null;
      return { vs, made, now, print, active, base, guess: !active && !from && !cands.length, layoutOnly: !active && cands.length > 0 && base === cands[0] };
    },
    // a saved version's snapshot, kept while the version is as it was saved
    async _verSnapOf(label, v) {
      const k = label + '|' + v.id + '|' + v.at;
      this._verSnaps = this._verSnaps || new Map();
      if (!this._verSnaps.has(k)) this._verSnaps.set(k, (await this._verGet(label, v.id)).snapshot || {});
      return this._verSnaps.get(k);
    },
    // the open Versions drawer follows a change to the function (a config saved, something in or out of it)
    _verRefresh() { if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions(); },
    // (0.37.0rc3) ... and a switch: the panel says whether on and off are as the active version has them, so it is
    // drawn again when which automations are on is not what it was drawn with
    // the automations switched to how a version has them (one step, through the toolbar's own switch)
    async _verOnBack(id) {
      const label = this._data.ui.current, v = this._verFind(id);
      if (!v) return;
      const ref = snapOn(await this._verSnapOf(label, v), (k, it) => this._liveOf(k, it)) || {}, ids = Object.keys(ref).filter((k) => this._hass.states[k]);
      const isOn = (k) => this._hass.states[k].state === 'on';
      await this._onDo('ver', { on: ids.filter((k) => ref[k] && !isOn(k)), off: ids.filter((k) => !ref[k] && isOn(k)), name: v.name });
    },
    _verOnSig() { const s = this._onNow(); return s ? s.ids.filter((id) => this._hass.states[id].state === 'on').sort().join() : ''; },
    _verOnFollow() {
      if (!this._dw.state || this._dw.state.mode !== 'versions' || this._verOnDrawn == null || this._verOnDrawn === this._verOnSig()) return;
      // (drawn again for a switch, not for a change to the versions: the version the toolbar's Pause goes by is the
      // same one, and letting go of it here left the toolbar without it until it was read again)
      this._renderVersions(true);
    },
    _verGet(label, id) { return this._ws({ type: 'functions_board/version_get', label, version_id: id }); },
    // a saved config as the board reads it: a blueprint automation or script is filled in by Home Assistant
    async _verCfg(k, it) {
      const V = this._ver;
      if (V.cfgs.has(k)) return V.cfgs.get(k);
      let cfg = it.cfg;
      const bp = cfg && cfg.use_blueprint;
      if (bp && bp.path) {
        try { const r = await this._ws({ type: 'blueprint/substitute', domain: it.dom, path: bp.path, input: bp.input || {} }); if (r && r.substituted_config) cfg = Object.assign({}, r.substituted_config, { alias: cfg.alias, id: cfg.id, use_blueprint: bp }); } catch (e) { /* inputs only */ }
      }
      V.cfgs.set(k, cfg);
      return cfg;
    },
    _verMembers(label) {
      return this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).concat(this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id));
    },
    // the function as it is now, read through Home Assistant's own APIs (nothing is changed)
    // (0.37.1, N02, N03) A read for a version says which it is: there, not there, or not read. One that failed is
    // never "not there": a version (or the copy saved before Make active) taken on such a read was missing a piece,
    // and a plan made on one took an edited config for unchanged and marked the version active.
    //   absent: the error codes that mean "not there" for this call, besides Home Assistant's own not-found
    async _verAsk(run, absent = []) {
      try { return await run({ optional: 'told apart here: not there, or not read' }); } catch (e) {
        if (isNotFound(e) || absent.includes(e && e.code)) return null;
        throw Object.assign(new Error(T('ver_unread', { e: errText(e) })), { code: 'unreadable', cause: e });
      }
    },
    // a member's config as Home Assistant holds it (null: it has none), and a helper domain's list ([]: not set up)
    // (0.37.1, a review: N02) an answer with no config in it isn't "no config": it wasn't read (a version saved on it
    // left the member out, and a plan took it for gone)
    async _verLiveCfg(dom, entityId) {
      const r = await this._verAsk((o) => this._ws({ type: dom + '/config', entity_id: entityId }, o));
      if (r == null) return null;
      if (!r.config || typeof r.config !== 'object') throw Object.assign(new Error(T('ver_unread', { e: T('ver_no_config') })), { code: 'unreadable' });
      return r.config;
    },
    async _verHelpers(dom, lists) {
      if (!lists.has(dom)) lists.set(dom, (await this._verAsk((o) => this._ws({ type: dom + '/list' }, o), ['unknown_command'])) || []);
      return lists.get(dom);
    },
    async _verSnapshot(label) {
      const members = this._verMembers(label), items = {}, lists = new Map(), devices = {};
      const list = (dom) => this._verHelpers(dom, lists);
      for (const k of members) {
        if (k.startsWith('device:')) continue;
        const dom = k.split('.')[0], name = this._nameOf(k);
        if (dom === 'automation' || dom === 'script') {
          const cfg = await this._verLiveCfg(dom, k);
          if (!cfg) continue;
          const reg = this._entMap.get(k);
          const id = dom === 'automation' ? cfg.id || null : (reg && reg.unique_id) || k.slice(7);
          // only what's in automations.yaml or scripts.yaml can be written back: Home Assistant's editors say the same
          const own = id ? !!(await this._verAsk((o) => this._api('GET', `config/${dom}/config/${encodeURIComponent(id)}`, undefined, o))) : false;
          items[k] = { dom, id, name, cfg, yaml: !own };
          // (0.37.0) which automations are on is part of the version: Make active puts it back, and the toolbar's
          // Pause goes by it (lib/home.js onState)
          const st = dom === 'automation' ? this._hass.states[k] : null;
          if (st && (st.state === 'on' || st.state === 'off')) items[k].on = st.state === 'on';
        } else if (VER_HELPERS.has(dom)) {
          const reg = this._entMap.get(k), it = (await list(dom)).find((x) => reg && x.id === reg.unique_id);
          if (it) { const cfg = Object.assign({}, it); delete cfg.id; items[k] = { dom, id: it.id, name, cfg }; } else items[k] = { dom, id: null, name, yaml: true };
        }
      }
      const ids = new Set(members.filter((k) => k.startsWith('device:')).map((k) => k.slice(7)));
      Object.values(items).forEach((it) => { if (it.cfg) devIdsIn(it.cfg, ids); });
      ids.forEach((id) => { const d = this._devMap.get(id); if (d) devices[id] = { name: d.name_by_user || d.name || '', model: d.model || '', manufacturer: d.manufacturer || '' }; });
      const L = this._data.layouts[label] ? JSON.parse(JSON.stringify(this._data.layouts[label])) : null;
      if (L) delete L.view;
      return { fmt: 1, members, items, devices, layout: L };
    },
    _verWhen(at) { try { return new Date(at).toLocaleString(this._hass.language || undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return new Date(at).toLocaleString(); } },

    async _openVersions() {
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      if (!this._verOK()) { this._toast(T('ver_needs_integration')); return; }
      this._capture = null;
      this._dw.open('versions');
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${T('ver_title', { fnName: esc(this._fnName(label)) })}</span>${helpBtn('versions', T('ver_button'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="ibarh"></div><div class="vers"><div class="vnote">${T('ver_note')}</div><div class="vlist"><div class="muted pad">${T('ver_reading')}</div></div></div>`);
      this._inspBarRefresh();
      this._fitLitbar();
      await this._renderVersions();
    },
    // the list (0.11.3): the active version pinned at the top, or "unsaved changes" there when what's there now is no
    // saved version, with Save (over the version they came from) and Save as copy; then the rest, newest first
    async _renderVersions(sameRef) {
      const label = this._data.ui.current, box = this._$.drawer.querySelector('.vlist');
      if (!box || !this._dw.state || this._dw.state.mode !== 'versions') return;
      // what it is drawn with (read before anything is waited for: a switch meanwhile draws it again)
      this._verOnDrawn = this._verOnSig();
      // (0.37.0) the toolbar's Pause goes by the version the function is from: read again after a change here
      if (sameRef !== true) this._onRefDrop(label);
      let r;
      try { r = await this._verResolve(label); } catch (e) { this._put(box, `<div class="lgerr">${esc(errText(e))}</div>`); return; }
      if (!this._dw.state || this._dw.state.mode !== 'versions' || label !== this._data.ui.current) return;
      const { vs, print, active, base, guess, layoutOnly } = r, full = this._full(), viewing = this._ver && this._ver.label === label ? this._ver.id : null;
      this._verCache = { label, vs, active: active ? active.id : null, base: base ? base.id : null, print };
      const row = (v, top, mine) => `<div class="vrow${active && active.id === v.id ? ' on' : ''}${top ? ' top' : ''}${viewing === v.id ? ' view' : ''}" data-id="${esc(v.id)}"><div class="vh"><b>${esc(v.name)}</b>${active && active.id === v.id ? `<span class="vbadge">${T('ver_active')}</span>` : ''}${v.auto ? `<span class="vauto">${T('ver_auto')}</span>` : ''}</div>${v.desc ? `<div class="vdesc">${esc(v.desc)}</div>` : ''}<div class="vm">${esc(this._verWhen(v.at))}${v.by ? ' · ' + esc(v.by) : ''}</div><div class="vdn" data-key="dn" data-id="${esc(v.id)}">${esc(this._verDnText(label, v))}</div>${active && active.id === v.id ? onNote : ''}`
        + `<div class="vb"><button data-act="ver-open" data-id="${esc(v.id)}"><ha-icon icon="mdi:tab"></ha-icon>${T('ver_open')}</button><button data-act="ver-compare" data-id="${esc(v.id)}" title="${T('ver_cmp_t')}"><ha-icon icon="mdi:compare-horizontal"></ha-icon>${T('ver_cmp_btn')}</button><button data-act="ver-sbx" data-id="${esc(v.id)}"><ha-icon icon="mdi:flask-outline"></ha-icon>${T('ver_try')}</button>`
        + (mine || `<button data-act="ver-restore" data-id="${esc(v.id)}"${full && !(active && active.id === v.id) ? '' : ' disabled'} title="${full ? (active && active.id === v.id ? T('ver_is_active') : T('ver_restore_t')) : T('ver_restore_full')}"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${T('ver_restore')}</button>`)
        // (0.37.0rc3) what is used less (rename, download, delete) is under one menu: a row is one line of buttons
        + `<button class="ib" data-act="ver-more" data-id="${esc(v.id)}" aria-haspopup="menu" aria-label="${esc(T('ver_more_t', { name: v.name }))}" title="${esc(T('ver_more_t', { name: v.name }))}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button></div></div>`;
      // Save (over the active version, or the one unsaved changes came from: what's there now, its layout too) and
      // Save as copy; on the active version's row they stand in for Make active
      // (0.37.0rc3) on the active version there is something to save only when which automations are on differs from
      // what it has (or it is from before versions kept that); otherwise Save is off and says why
      const refOn = active ? snapOn(await this._verSnapOf(label, active), (k, it) => this._liveOf(k, it)) : null, nowOn = snapOn(r.now);
      const onDiffers = !!active && !!refOn && canon(refOn) !== canon(nowOn || {});
      const canSave = !active || !refOn || onDiffers;
      const saveOver = base ? `<button${canSave ? ' class="primary"' : ' disabled'} data-act="ver-over" title="${esc(canSave ? T('ver_over_t', { name: base.name }) : T('ver_over_same'))}"><ha-icon icon="mdi:content-save-outline"></ha-icon>${T('ver_over_b')}</button>` : '';
      if (!this._dw.state || this._dw.state.mode !== 'versions' || label !== this._data.ui.current) return;
      // ... and the panel says so, with the way back to how the version has them
      const ids = Object.keys(refOn || {}).filter((id) => nowOn && id in nowOn), to = { on: ids.filter((id) => refOn[id] && !nowOn[id]), off: ids.filter((id) => !refOn[id] && nowOn[id]) };
      const onNote = onDiffers ? `<div class="vonoff" data-key="onoff"><ha-icon icon="mdi:power"></ha-icon><span>${esc(T('ver_onoff_differs'))}</span>${to.on.length || to.off.length ? btn({ kind: 'text', act: 'ver-onoff-back', data: { id: active.id }, text: T('ver_onoff_back') }) : ''}</div>` : '';
      const copy = `<button${saveOver || !vs.length ? ' class="' + (saveOver ? '' : 'primary') + '"' : ''} data-act="ver-new"><ha-icon icon="mdi:content-copy"></ha-icon>${vs.length ? T('ver_copy_b') : T('ver_save_b')}</button>`;
      const head = active
        ? row(active, true, saveOver + copy)
        : `<div class="vrow cur on top"><div class="vh"><b>${vs.length ? T('ver_unsaved') : T('ver_now')}</b><span class="vbadge">${T('ver_active')}</span></div><div class="vm">${base ? (guess ? T('ver_unsaved_newest', { name: esc(base.name) }) : layoutOnly ? T('ver_unsaved_layout', { name: esc(base.name) }) : T('ver_unsaved_from', { name: esc(base.name) })) : T('ver_now_unsaved')}</div><div class="vb">${saveOver}${copy}</div></div>`;
      const rest = vs.slice().reverse().filter((v) => !active || v.id !== active.id);
      this._put(box, head + (rest.length ? rest.map((v) => row(v)).join('') : vs.length ? '' : `<div class="muted pad">${T('ver_none')}</div>`));
      this._verDnFill(label, vs, r.now, active);
    },
    // (0.37.0rc3) How each version differs from what's there now, said on its row: worked out after the list is drawn,
    // the newest twelve (each needs its snapshot read), and kept while the version and the function are as they were
    _verDnText(label, v) { const d = this._verDn && this._verDn.get(label + '|' + v.id + '|' + v.at + '|' + (this._verDnGen || '')); return d == null ? '' : d; },
    async _verDnFill(label, vs, now, active) {
      const gen = this._verDnGen = verPrint(now) + '|' + canon(snapOn(now) || {});
      this._verDn = this._verDn || new Map();
      for (const v of vs.slice().reverse().slice(0, 12)) {
        const key = label + '|' + v.id + '|' + v.at + '|' + gen;
        if (!this._verDn.has(key)) {
          let text = '';
          try {
            const d = diffSnapshots(await this._verSnapOf(label, v), now, { name: (k) => this._boxName(k) });
            text = active && active.id === v.id && !d.items.length ? '' : d.items.length ? P('ver_dn', d.items.length) : T('ver_dn_same');
          } catch (e) { text = ''; }
          this._verDn.set(key, text);
        }
        if (!this._dw.state || this._dw.state.mode !== 'versions' || label !== this._data.ui.current || gen !== this._verDnGen) return;
        const el = [...this._$.drawer.querySelectorAll('.vlist .vdn')].find((x) => x.dataset.id === v.id);
        if (el && el.textContent !== this._verDn.get(key)) el.textContent = this._verDn.get(key);
      }
    },
    _verMore(el) {
      const id = el.dataset.id, v = this._verFind(id);
      if (!v) return;
      this._menu(el, [
        { act: 'ver-edit', data: { id }, icon: 'mdi:pencil-outline', text: T('ver_edit_t') },
        { act: 'diag', data: { ver: id }, icon: 'mdi:file-download-outline', text: T('diag_ver_m') },
        { sep: true },
        { act: 'ver-del', data: { id }, icon: 'mdi:delete-outline', text: T('ver_del_t') },
      ], v.name);
    },
    // Save (0.11.3): the version unsaved changes came from is saved over, on purpose, after asking
    _verOverDlg() {
      const c = this._verCache, v = c && this._verFind(c.base), m = this._$.modal;
      if (!v) return;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'versions#the-active-version-and-unsaved-changes',
        icon: 'mdi:content-save-outline', title: T('ver_over_h', { name: esc(v.name) }), lead: T('ver_save_hint'),
        body: `<p>${T('ver_over_text', { name: esc(v.name) })}</p>${field({ label: T('description'), control: `<textarea name="vdesc" rows="3" maxlength="2000">${esc(v.desc || '')}</textarea>` })}<div class="aval hint" role="alert"></div>`,
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'ver-new', text: T('ver_copy_b') })], primary: { act: 'ver-over-go', text: T('ver_over_b') } }),
      });
      // (0.37.1, a third review: 23) the version as it was when this opened: what Save over is written at
      if (m.firstElementChild && typeof v.at === 'number') { m.firstElementChild.dataset.vid = v.id; m.firstElementChild.dataset.seenAt = String(v.at); }
    },
    async _verOver() {
      const c = this._verCache, v = c && this._verFind(c.base), m = this._$.modal, label = this._data.ui.current;
      if (!v) return;
      const val = m.querySelector('.aval'), goBtn = m.querySelector('[data-act="ver-over-go"]'), desc = (m.querySelector('textarea[name="vdesc"]').value || '').trim();
      goBtn.disabled = true;
      let saved = null;
      try {
        const snap = await this._verSnapshot(label);
        // (0.37.1, a third review: 23, 24) at the version as this board saw it (saved over by someone else since, it is
        // refused, never written over theirs), with its description, in one change
        const dlg = m.firstElementChild, seen = dlg && dlg.dataset.vid === v.id && dlg.dataset.seenAt ? Number(dlg.dataset.seenAt) : null;
        saved = await this._ws(Object.assign({ type: 'functions_board/version_overwrite', label, version_id: v.id, snapshot: snap, print: verPrint(snap), client: this._client() }, seen != null ? { expect_at: seen } : {}, desc !== (v.desc || '') ? { desc } : {}));
      } catch (e) { val.textContent = e && e.code === 'stale' ? T('ver_over_stale', { name: v.name }) : T('ver_not_saved', { e: errText(e) }); goBtn.disabled = false; return; }
      this._closeModal();
      // (0.37.1, a fourth review: 05) saved, but the disk refused the copy an older version of the integration reads:
      // said, so nobody goes back to one before Home Assistant has started again
      if (saved && saved.pending) this._toast(T('ver_saved_pending', { name: v.name }), [{ text: T('dismiss'), fn: () => {} }], 'verpending');
      else this._toast(T('ver_saved', { name: v.name }));
      this._renderVersions();
    },
    _verNewDlg() {
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'versions#saving-a-version',
        icon: 'mdi:content-save-outline', title: T('ver_save_h'), lead: T('ver_save_hint'),
        body: field({ label: T('name'), control: `<input name="vname" maxlength="100" placeholder="${T('ver_name_ph')}">` })
          + field({ label: T('description'), control: `<textarea name="vdesc" rows="3" maxlength="2000" placeholder="${T('ver_desc_ph')}"></textarea>` }) + '<div class="aval hint" role="alert"></div>',
        foot: dialogFoot({ primary: { act: 'ver-save', text: T('save') } }),
      });
      m.querySelector('input[name="vname"]').focus();
    },
    async _verSave() {
      const m = this._$.modal, label = this._data.ui.current, name = (m.querySelector('input[name="vname"]').value || '').trim(), desc = (m.querySelector('textarea[name="vdesc"]').value || '').trim();
      const val = m.querySelector('.aval'), goBtn = m.querySelector('[data-act="ver-save"]');
      if (!name) { val.textContent = T('ver_name_needed'); return; }
      goBtn.disabled = true;
      try {
        const snap = await this._verSnapshot(label);
        await this._ws({ type: 'functions_board/version_save', label, name, desc, snapshot: snap, print: verPrint(snap), client: this._client() });
      } catch (e) { val.textContent = T('ver_not_saved', { e: errText(e) }); goBtn.disabled = false; return; }
      this._closeModal();
      this._toast(T('ver_saved', { name }));
      if (!this._dw.state || this._dw.state.mode !== 'versions') this._openVersions(); else this._renderVersions();
    },
    _verFind(id) { return this._verCache && this._verCache.vs.find((v) => v.id === id); },
    _verEditDlg(id) {
      const v = this._verFind(id), m = this._$.modal;
      if (!v) return;
      this._verEditing = id;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'versions#renaming-and-deleting',
        icon: 'mdi:pencil-outline', title: T('ver_edit_h'), lead: T('ver_edit_lead'),
        body: field({ label: T('name'), control: `<input name="vname" maxlength="100" value="${esc(v.name)}">` })
          + field({ label: T('description'), control: `<textarea name="vdesc" rows="3" maxlength="2000">${esc(v.desc || '')}</textarea>` }) + '<div class="aval hint" role="alert"></div>',
        foot: dialogFoot({ primary: { act: 'ver-edit-save', text: T('save') } }),
      });
    },
    async _verEditSave() {
      const m = this._$.modal, name = (m.querySelector('input[name="vname"]').value || '').trim(), desc = (m.querySelector('textarea[name="vdesc"]').value || '').trim();
      if (!name) { m.querySelector('.aval').textContent = T('ver_name_needed'); return; }
      try { await this._ws({ type: 'functions_board/version_edit', label: this._data.ui.current, version_id: this._verEditing, name, desc, client: this._client() }); }
      catch (e) { m.querySelector('.aval').textContent = T('ver_not_saved', { e: errText(e) }); return; }
      const tabs = this._vtabs && this._vtabs.get(this._data.ui.current), t = tabs && tabs.find((x) => x.id === this._verEditing);
      if (t) t.name = name;
      if (this._ver && this._ver.id === this._verEditing) this._ver.name = name;
      this._closeModal();
      this._renderVersions();
      this._renderVtabs();
    },
    async _verDelDlg(id) {
      const v = this._verFind(id), m = this._$.modal, label = this._data.ui.current;
      if (!v) return;
      this._verEditing = id; this._verDelPlan = [];
      m.hidden = false;
      m.innerHTML = dialog({ help: 'versions#renaming-and-deleting', icon: 'mdi:delete-outline', title: T('ver_del_h', { name: esc(v.name) }), lead: T('ver_del_text'), body: `<div class="muted">${T('ver_del_checking')}</div>`, foot: dialogFoot({ cancel: 'cancel' }) });
      let only = [], unread = false;
      if (this._full()) {
        try { ({ plans: only, unread } = await this._verOnlyHere(label, id)); } catch (e) { only = []; this._toast(T('ver_del_not_checked', { e: errText(e) })); }
      }
      if (this._verEditing !== id || m.hidden) return;
      this._verDelPlan = only;
      const list = (unread ? `<p class="hint vdelunread">${T('ver_del_unread')}</p>` : '') + (only.length ? `<p class="dtext">${T('ver_del_only')}</p><div class="dlist">${only.map((p, i) => `<label class="drow"><input type="checkbox" data-vdel="${i}"><span class="tag">${esc(this._tagOf(p.id))}</span><span class="mn"><b>${esc(p.name)}</b><small>${esc(p.id)}${p.undo ? '' : T('can_t_be_undone')}</small></span></label>`).join('')}</div>` : '');
      m.innerHTML = dialog({ help: 'versions#renaming-and-deleting', icon: 'mdi:delete-outline', wide: !!only.length, title: T('ver_del_h', { name: esc(v.name) }), lead: T('ver_del_text'), body: list, foot: dialogFoot({ primary: { act: 'ver-del-go', text: T('delete_3'), kind: 'danger', confirm: true } }) });
    },
    async _verDel() {
      const id = this._verEditing, label = this._data.ui.current, m = this._$.modal;
      const picks = new Set([...m.querySelectorAll('[data-vdel]:checked')].map((x) => +x.dataset.vdel)), asked = (this._verDelPlan || []).filter((p, i) => picks.has(i));
      // (0.37.1, a review: R2) what was ticked is deleted only after a snapshot of now, and only while it is still, read
      // again just before, the same thing (by its id), as it was shown, in no function and no other version, and used by
      // nothing: one that isn't is left, and said. When none of that can be read, only the version is deleted
      let also = [], left = [], snapSaid = '';
      if (asked.length && this._full()) {
        try {
          snapSaid = await this._snapFresh('version.delete');
          const { plans } = await this._verOnlyHere(label, id), same = (a, b) => canon([a.ident, a.cfg || a.item || null]) === canon([b.ident, b.cfg || b.item || null]);
          also = asked.filter((p) => plans.some((q) => q.id === p.id && same(p, q)));
          left = asked.filter((p) => !also.includes(p));
        } catch (e) { this._toast(T('ver_del_not_checked', { e: errText(e) })); return; }
      }
      try { await this._ws({ type: 'functions_board/version_delete', label, version_id: id, client: this._client() }); } catch (e) { this._toast(T('ver_not_saved', { e: errText(e) })); return; }
      this._closeModal();
      this._verDelPlan = [];
      // what only this version had, ticked: deleted from Home Assistant too (Full manager)
      const said = [];
      if (also.length) {
        const { done, failed } = await this._deleteItems(also);
        // (0.37.1b6) an undo step, as deleting an item is anywhere else (it was none: only a snapshot brought it back)
        if (done.length) this._itemsStep(done, label, T('ver_del_items_step', { count: P('n_items', done.length) }));
        this._store.changed('cfg:');
        said.push(failed.length ? T('ver_del_some_failed', { list: failed.join('; ') }) : P('ver_del_deleted', done.length));
      }
      if (left.length) said.push(T('ver_del_left', { list: left.map((p) => p.name).join(', ') }));
      if (said.length) this._toast(said.concat(also.length && snapSaid ? [snapSaid] : []).join(' '));
      if (this._vtabs && this._vtabs.has(label)) this._verCloseTab(id);
      this._renderVersions();
    },

    // what only this version has (0.11.3): automations, scripts and helpers it holds that are still in Home Assistant,
    // in no function, in no other version of any function, and used by no automation or script; and that the board
    // can delete
    // (0.37.1, a review: R2) each by who it is (its domain, platform and id), never by what has its saved entity id now
    // (that was offered for deleting, and deleted); "no other version" by who and by name both; "used by nothing" read
    // now, dashboards included, from everything: when not everything could be read, nothing is offered (unread).
    // → { plans: [_howDelete's plan, with ident and what it is now], unread }
    async _verOnlyHere(label, id) {
      const snap = (await this._verGet(label, id)).snapshot || {};
      await this._regNow();
      const fns = this._data.functions, who = (k, it) => [it.dom, platformOf(it.dom), String(it.id)].join('|');
      const cands = [];
      for (const [k, it] of Object.entries(snap.items || {})) {
        if (!it || it.yaml || it.id == null || !VER_DOMAINS.has(it.dom)) continue;
        const w = this._identOf(k, it);
        if (w.state !== 'same' && w.state !== 'renamed') continue;
        const e = this._entMap.get(w.id);
        if (e && (e.labels || []).some((l) => fns.includes(l))) continue;
        cands.push({ k, it, live: w.id, ident: who(k, it) });
      }
      if (!cands.length) return { plans: [], unread: false };
      const others = new Set();
      // (0.37.1, a third review: 15) every label with a saved version, as the integration keeps them, not only the
      // functions and layouts the board knows (an orphaned or half put back one held it too); unread, nothing offered
      let kept;
      try { kept = await this._ws({ type: 'functions_board/versions' }); } catch (e) { kept = null; }
      if (!kept || !Array.isArray(kept.labels)) return { plans: [], unread: true };
      for (const f of new Set(fns.concat(Object.keys(this._data.layouts || {}), kept.labels))) {
        const { vs } = await this._verListAll(f);
        for (const x of vs) {
          if (f === label && x.id === id) continue;
          const o = await this._verSnapOf(f, x);
          Object.entries(o.items || {}).forEach(([k2, it2]) => { others.add('name:' + k2); if (it2 && it2.id != null && it2.dom) others.add(who(k2, it2)); });
          (o.members || []).forEach((k2) => others.add('name:' + k2));
        }
      }
      // (every config read now: the evidence is of this moment, not of the last minute)
      this._store.changed('cfg:');
      const read = await this._impactRead(true);
      if (!read || !(read.looked && read.looked.complete)) return { plans: [], unread: true };
      const plans = [];
      for (const c of cands) {
        if (others.has(c.ident) || others.has('name:' + c.k) || others.has('name:' + c.live)) continue;
        const imp = this._impactFor(read, [c.live], new Set());
        if (imp.incomplete || (imp.keep || []).length || (imp.ask || []).length) continue;
        const p = await this._howDelete(c.live);
        // (what Home Assistant would delete is the thing itself: its registry entry and its config or helper have its id)
        const uid = p && p.reg ? String(p.reg.unique_id) : null, ok = p && p.can && uid === String(c.it.id) && (p.how === 'config' ? String(p.cid) === uid : p.how === 'collection' ? String(p.item.id) === uid : false);
        if (ok) plans.push(Object.assign(p, { ident: c.ident }));
      }
      return { plans, unread: false };
    },

    // ---- tabs: what's there now (active) and saved versions, one shown at a time
    // a link to a saved version (…/functions/<function>?version=<id>, from "open in a new window"): once, on the
    // first function opened
    _verFromUrl() {
      const q = !this._verUrlDone && new URLSearchParams(location.search).get('version');
      this._verUrlDone = true;
      if (q && /^[0-9a-f]{32}$/.test(q) && !this._ver && this._verOK()) this._verOpenTab(q);
    },
    async _verOpenTab(id, sandbox) {
      const label = this._data.ui.current;
      if (!label) return;
      let v;
      try { v = await this._verGet(label, id); } catch (e) { this._toast(T('ver_gone')); return; }
      this._vtabs = this._vtabs || new Map();
      const tabs = this._vtabs.get(label) || [];
      if (!tabs.some((t) => t.id === id)) tabs.push({ id, name: v.name });
      this._vtabs.set(label, tabs);
      await this._verView(id, v);
      if (sandbox) this._verTrySandbox();
      // (0.37.0rc3) "Show on the board" where the drawer leaves no board to see (a phone): the drawer closes, so the
      // board it asked for is what's shown
      else if (this._$.vtabs && this._$.vtabs.classList.contains('covered')) this._closeDrawer();
    },
    _verTrySandbox() {
      if (this._sbxOn()) return;
      if (this._data.ui.sbxIntro === false) this._openSandbox(); else this._sbxIntro();
    },
    _verCloseTab(id) {
      const label = this._data.ui.current, tabs = (this._vtabs && this._vtabs.get(label)) || [];
      this._vtabs.set(label, tabs.filter((t) => t.id !== id));
      if (this._ver && this._ver.id === id) this._verView(null); else this._renderVtabs();
    },
    // show a saved version (id), or what's there now (null)
    async _verView(id, v) {
      const label = this._data.ui.current;
      if (!label) return;
      if (id && !v) { try { v = await this._verGet(label, id); } catch (e) { this._toast(T('ver_gone')); return; } }
      if (this._sbx || (this._dw.state && this._dw.state.mode === 'sandbox')) this._closeDrawer();
      this._clearLit(true);
      if (v) {
        const raw = v.snapshot.layout ? JSON.parse(JSON.stringify(v.snapshot.layout)) : {};
        const layout = Object.assign({ nodes: {}, frames: [], notes: [], view: null, categories: null }, cleanLayout(raw) || {});
        this._ver = { label, id: v.id, name: v.name, at: v.at, snap: v.snapshot, layout, cfgs: new Map(), diff: null };
        this._ver.diff = await this._ha.soft(this._verDiff(label, v.snapshot), 'comparing a version with now', null);
      } else this._ver = null;
      this._$.board.classList.toggle('vview', !!v);
      try { history.replaceState(history.state, '', location.pathname + (v ? '?version=' + v.id : '')); } catch (e) { /* the link just won't carry it */ }
      await this._open(label, false, { fromRoute: true });
      if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions();
    },
    // what differs between a version and what's there now: boxes changed since, only in the version, added since
    async _verDiff(label, snap) {
      const cur = new Set(this._verMembers(label)), ver = new Set(snap.members || []), items = snap.items || {}, changed = new Set(), only = new Set(), matchedLive = new Set(), lists = new Map(), read = {};
      for (const k of new Set([...ver, ...Object.keys(items)])) {
        const live = this._liveOf(k, items[k]);
        if (live) matchedLive.add(live);
      }
      for (const k of ver) {
        const it = items[k], live = this._liveOf(k, it);
        const inCur = cur.has(k) || !!(live && cur.has(live));
        if (!inCur) only.add(k);
        if (!it || !it.cfg || !live) continue;
        if (live !== k) changed.add(k);
        let now = null;
        if (it.dom === 'automation' || it.dom === 'script') now = await this._verLiveCfg(it.dom, live);
        else if (VER_HELPERS.has(it.dom)) {
          const liveUid = (this._entMap.get(live) && this._entMap.get(live).unique_id) || it.id;
          const x = (await this._verHelpers(it.dom, lists)).find((y) => y.id === liveUid);
          if (x) { now = Object.assign({}, x); delete now.id; }
        }
        // (what was read, kept: the plan is made on it, and the writes are made only over it)
        read[k] = now;
        if (now && canon(now) !== canon(it.cfg)) changed.add(k);
      }
      // (0.37.1, N01) what has a version item's old entity id now, but isn't it, is something added since like any
      // other: it was passed over as "in the version" by its name
      const other = new Set([...ver].filter((k) => { const w = this._identOf(k, items[k]); return w.state === 'reused' || (w.state === 'renamed' && w.holder === k); }));
      return { changed, only, read, added: [...cur].filter((k) => !matchedLive.has(k) && (!ver.has(k) || other.has(k))) };
    },
    _renderVtabs() {
      const el = this._$.vtabs, label = this._data && this._data.ui.current, tabs = (label && this._vtabs && this._vtabs.get(label)) || [];
      if (!el) return;
      const V = this._ver && this._ver.label === label ? this._ver : null;
      if (!tabs.length && !V) { el.hidden = true; el.innerHTML = ''; return; }
      el.hidden = false;
      this._fitLitbar();
      const d = V && V.diff;
      el.innerHTML = `<div class="vtrow"><button class="vtab${V ? '' : ' on'}" data-act="vtab" data-id=""><span class="vdot"></span>${T('ver_current_tab')}<span class="vact">${T('ver_active')}</span></button>`
        + tabs.map((t) => `<span class="vtab${V && V.id === t.id ? ' on' : ''}"><button data-act="vtab" data-id="${esc(t.id)}"><ha-icon icon="mdi:history"></ha-icon>${esc(t.name)}</button><button class="ib" data-act="vtab-win" data-id="${esc(t.id)}" title="${T('ver_new_window')}"><ha-icon icon="mdi:open-in-new"></ha-icon></button><button class="ib" data-act="vtab-x" data-id="${esc(t.id)}" title="${T('close')}"><ha-icon icon="mdi:close"></ha-icon></button></span>`).join('') + '</div>'
        + (V ? `<div class="vban"><ha-icon icon="mdi:history"></ha-icon><span>${T('ver_banner', { name: esc(V.name), when: esc(this._verWhen(V.at)) })}${d ? ' ' + T('ver_diff', { changed: d.changed.size, only: d.only.size, added: d.added.length }) : ''}</span><button data-act="ver-compare" data-id="${esc(V.id)}"><ha-icon icon="mdi:compare-horizontal"></ha-icon>${T('ver_cmp_btn')}</button><button data-act="ver-sbx-cur"><ha-icon icon="mdi:flask-outline"></ha-icon>${T('ver_try')}</button>${this._full() ? `<button data-act="ver-restore" data-id="${esc(V.id)}"><ha-icon icon="mdi:backup-restore"></ha-icon>${T('ver_restore')}</button>` : ''}</div>` : '');
    },

    // ---- restoring (Full manager): plan, dialog, then the writes, each through Home Assistant's own config APIs
    async _verRestore(id) {
      if (!this._full()) { this._toast(T('ver_restore_full')); return; }
      const label = this._data.ui.current, m = this._$.modal;
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#making-a-version-active', title: `${T('ver_restore_h0')}` })}<div class="muted">${T('ver_checking')}</div></div><footer class="dft"><div class="dftr">${btn({ act: 'modal-cancel', text: T('cancel') })}</div></footer></div>`;
      let v, plan;
      let savedAs = null;
      try {
        v = await this._verGet(label, id); plan = await this._verPlan(label, v.snapshot);
        // is what's there now already one of the saved versions? (then a backup would only be another copy)
        const act = (await this._verResolve(label)).active;
        savedAs = act && act.id !== id ? act : null;
      } catch (e) { m.innerHTML = `${dialogOpen({ help: 'versions#making-a-version-active', title: `${T('ver_restore_h0')}` })}<p class="dtext">${esc(errText(e))}</p></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`; return; }
      this._verPending = { label, v, plan, devmap: {}, savedAs };
      this._verRestoreDlg();
    },
    async _verPlan(label, snap) {
      // the registries asked now (0.10.0: a plan made from registries 1.2 s out of date missed an automation deleted
      // just before)
      await this._regNow();
      const diff = await this._verDiff(label, snap), cur = new Set(this._verMembers(label));
      const plan = { write: [], recreate: [], same: [], yaml: [], rejoin: [], added: [], missing: [], taken: [], held: [], moved: {}, holds: {}, lost: [] };
      Object.entries(snap.items || {}).forEach(([k, it]) => {
        if (!it || !VER_DOMAINS.has(it.dom)) return;
        const who = this._identOf(k, it);
        // (two entities answering to one identity can't be told apart: nothing is written on either)
        if (who.state === 'ambiguous') throw new Error(T('ver_ambiguous', { name: it.name || k, ids: who.ids.join(', ') }));
        // (0.37.1, a review: R3) renamed since: its saved entity id names another thing now, or nothing
        if (who.state === 'renamed') plan.moved[k] = who.id;
        if (it.yaml || !it.cfg || (!it.id && (it.dom === 'automation' || it.dom === 'script'))) {
          plan.yaml.push(k);
          // (0.37.1, a second review: B1) set up in YAML, with an id, and not there under it any more (another thing
          // has its entity id, or nothing does): it can't be made again here, and nothing of the version is done to it
          if (it.id && (who.state === 'reused' || who.state === 'missing')) plan.lost.push(k);
          return;
        }
        const live = this._liveOf(k, it);
        // (0.37.1, N01, N49) gone, and its entity id is another thing's now: made again, it can't have that id back
        if (who.state === 'reused') plan.taken.push(k);
        if (!live) plan.recreate.push(k); else if (live !== k || diff.changed.has(k)) plan.write.push(k); else plan.same.push(k);
      });
      (snap.members || []).forEach((k) => {
        if (plan.recreate.includes(k)) return;
        if (k.startsWith('device:')) { if (!cur.has(k) && this._devMap.has(k.slice(7))) plan.rejoin.push(k); return; }
        const live = this._liveOf(k, snap.items && snap.items[k]);
        if (live && (!cur.has(live) || live !== k)) plan.rejoin.push(k);
      });
      // (0.37.0) the automations to turn on or off to be as the version has them (one made again comes back on)
      // (0.37.1, a review: N04, N46) one whose state isn't on or off now (unavailable, or not there yet) is asked to be
      // as the version has it: it isn't taken for off (or, with no state, for on)
      plan.on = []; plan.off = [];
      Object.entries(snap.items || {}).forEach(([k, it]) => {
        if (!it || it.dom !== 'automation' || typeof it.on !== 'boolean' || (plan.yaml.includes(k) && !this._liveOf(k, it))) return;
        const live = this._liveOf(k, it), st = live && this._hass.states[live];
        if (!live && !plan.recreate.includes(k)) return;
        const isOn = !live ? true : st && (st.state === 'on' || st.state === 'off') ? st.state === 'on' : null;
        if (it.on !== isOn) (it.on ? plan.on : plan.off).push(k);
      });
      // (0.37.1, N49; a review: R3, R4) an entity id the version names that isn't the saved item's any more (taken by
      // another thing since, or the item has another one now): whatever of the version names it would, put back,
      // point at the other thing or at nothing. Those are held: left as they are now (not written, not put in the
      // function, not turned on or off), and the version isn't made active in full
      const gone = plan.taken.concat(Object.keys(plan.moved), plan.lost);
      if (gone.length) {
        new Set(plan.write.concat(plan.recreate, plan.rejoin, plan.on, plan.off)).forEach((k) => {
          const it = snap.items && snap.items[k], names = it && it.cfg ? gone.filter((t) => t !== k && namesId(it.cfg, t)) : [];
          if (names.length) plan.holds[k] = names;
        });
      }
      plan.held = Object.keys(plan.holds).sort();
      ['write', 'recreate', 'rejoin', 'on', 'off'].forEach((f) => { plan[f] = plan[f].filter((k) => !plan.holds[k]); });
      plan.added = diff.added;
      plan.missing = Object.keys(snap.devices || {}).filter((d) => !this._devMap.has(d));
      // what's shared (0.11.0): an automation, script or helper added since that's also in another function, or that
      // something outside this one uses, only leaves this function; it's never turned off or deleted
      const cand = plan.added.filter((k) => /^(automation|script)\./.test(k) || VER_HELPERS.has(k.split('.')[0])), mine = [...cur];
      // (0.27.0: the uses engine; dashboards aren't asked about here, as before)
      const read = cand.length || plan.write.length ? await this._impactRead(false) : null, mineSet = new Set(mine);
      const impOf = (k) => (read ? this._impactFor(read, [k], mineSet) : null);
      plan.shared = cand.map((k) => ({ k, why: this._sharedWhy({ id: k }, label, mine, impOf(k)) })).filter((x) => x.why);
      // (0.37.1) said in the dialog: what the sharing was judged on, and whether all of it could be read
      plan.unread = !!(read && read.looked && !read.looked.complete);
      plan.added = plan.added.filter((k) => !plan.shared.some((x) => x.k === k));
      // (0.37.1, a review: R2) who each thing added since is: what is deleted or turned off is that thing, never
      // whatever has its entity id by the time it is done
      plan.addedWho = Object.fromEntries(plan.added.map((k) => { const e = this._entMap.get(k); return [k, e ? [e.platform, e.unique_id == null ? null : String(e.unique_id)] : null]; }));
      // (0.37.1, a second review: B2) ... and what else made deleting, turning off or unlabelling it safe when it was
      // reviewed: its labels (it is in no other function) and its config. Each is read again just before it is done
      plan.extra = {};
      for (const k of plan.added.concat(plan.shared.map((x) => x.k))) plan.extra[k] = await this._verExtra(k);
      // and what restore writes back that's also in another function or used elsewhere: it changes there too (a warning)
      plan.writeShared = plan.write.map((k) => ({ k, why: this._sharedWhy({ id: k }, label, mine, impOf(k), true) })).filter((x) => x.why);
      const liveSnap = await this._verSnapshot(label);
      plan.plainDiff = diffSnapshots(liveSnap, snap, { name: (k) => this._boxName(k) });
      // (0.37.1, N38) what the plan was made on, exactly: every config read, who each saved item is now, who is in
      // the function, which automations are on, what is shared, and the version itself. Planned again when Go is
      // pressed, anything here that differs means the review is shown again and nothing is written.
      plan.read = diff.read;
      // (0.37.1, a second review: H2) the board's own layout as it is now, which Make active writes over (not its zoom
      // and place on the screen): moved since, the review is drawn again
      plan.liveLayout = this._verLiveLayout(label);
      plan.sig = canon({
        // (0.37.1, a review: R6) the version as a whole: its configs, its on and off, the ids it was saved with, its
        // layout. A version saved over since (even only which automations are on) is planned again from what it is now
        ver: canon(snap), live: verPrint(liveSnap) + '|' + canon(snapOn(liveSnap) || {}), read: diff.read,
        who: Object.fromEntries(Object.keys(snap.items || {}).sort().map((k) => { const w = this._identOf(k, snap.items[k]); return [k, [w.state, w.id, w.holder]]; })),
        lists: ['write', 'recreate', 'same', 'yaml', 'rejoin', 'added', 'missing', 'taken', 'held', 'on', 'off'].map((f) => (plan[f] || []).slice().sort()), moved: plan.moved, holds: plan.holds,
        liveLayout: plan.liveLayout, shared: plan.shared.map((x) => [x.k, x.why]), addedWho: plan.addedWho, extra: plan.extra, lost: plan.lost, writeShared: plan.writeShared.map((x) => [x.k, x.why]),
      });
      return plan;
    },
    _verDiffHtml(diff) {
      if (!diff || (!diff.items.length && !diff.layoutChanged)) return `<div class="muted">${T('ver_cmp_same')}</div>`;
      const mark = { added: '+', removed: '−', changed: '~' };
      const blocks = diff.items.map((it) => `<div class="vdiff-item"><b>${esc(it.name)}</b><ul class="vdiff-lines">${it.lines.map((l) => `<li class="vd-${l.kind}"><span class="vd-m">${mark[l.kind] || '~'}</span><span>${esc(l.text)}</span></li>`).join('')}</ul></div>`).join('');
      return `<div class="vdiff-box">${blocks}${diff.layoutChanged ? `<div class="hint">${T('ver_cmp_layout')}</div>` : ''}</div>`;
    },
    _verChange(t) {
      if (t.name !== 'vcmp' || !this._verCmp) return false;
      this._verCmp.otherId = t.value || '';
      this._verCompareRender();
      return true;
    },
    async _verCompareDlg(id) {
      const label = this._data.ui.current, m = this._$.modal;
      if (!label) return;
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#comparing', cls: 'vcdlg', icon: 'mdi:compare-horizontal', title: `${T('ver_cmp_btn')}` })}<div class="muted">${T('ver_checking')}</div></div><footer class="dft"><div class="dftr">${btn({ act: 'modal-cancel', text: T('cancel') })}</div></footer></div>`;
      try {
        const [{ vs }, v, live] = await Promise.all([this._verListAll(label), this._verGet(label, id), this._verSnapshot(label)]);
        this._verCmp = { label, v, vs: vs || [], live, otherId: '' };
        await this._verCompareRender();
      } catch (e) {
        m.innerHTML = `${dialogOpen({ help: 'versions#comparing', title: `${T('ver_cmp_btn')}` })}<p class="dtext">${esc(errText(e))}</p></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`;
      }
    },
    async _verCompareRender() {
      const c = this._verCmp, m = this._$.modal;
      if (!c) return;
      let otherSnap = c.live;
      if (c.otherId) {
        const ov = c.vs.find((x) => x.id === c.otherId);
        if (ov) otherSnap = await this._verSnapOf(c.label, ov);
      }
      if (this._verCmp !== c) return;
      // what changed from this version to the other (0.16.2: it read the other way, so a wait added since showed as removed)
      const diff = diffSnapshots(c.v.snapshot, otherSnap, { name: (k) => this._boxName(k) });
      const opts = `<option value=""${!c.otherId ? ' selected' : ''}>${T('ver_cmp_live')}</option>`
        + c.vs.slice().reverse().filter((x) => x.id !== c.v.id).map((x) => `<option value="${esc(x.id)}"${c.otherId === x.id ? ' selected' : ''}>${esc(x.name)} (${esc(this._verWhen(x.at))})</option>`).join('');
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#comparing', cls: 'vcdlg', icon: 'mdi:compare-horizontal', title: `${T('ver_cmp_h', { name: esc(c.v.name) })}` })}`
        + `<label>${T('ver_cmp_against')}<select name="vcmp">${opts}</select></label>`
        + `<div class="vclist">${this._verDiffHtml(diff)}</div>`
        + `</div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`;
    },
    _verRestoreDlg() {
      const p = this._verPending, { v, plan } = p, snap = v.snapshot, m = this._$.modal, nm = (k) => esc((snap.items[k] && snap.items[k].name) || this._boxName(k));
      const line = (ks, text) => (ks.length ? `<li>${text} <span class="muted">${ks.slice(0, 8).map(nm).join(', ')}${ks.length > 8 ? ' …' : ''}</span></li>` : '');
      const logic = (k) => /^(automation|script)\./.test(k) || VER_HELPERS.has(k.split('.')[0]);
      const addLogic = plan.added.filter(logic), addOther = plan.added.filter((k) => !logic(k));
      const doms = new Set(plan.write.concat(plan.recreate).map((k) => k.split('.')[0]));
      const devs = plan.missing.map((d) => { const o = snap.devices[d] || {}; return `<div class="vdevrow"><div>${T('ver_dev_gone', { name: esc(o.name || d), model: esc([o.manufacturer, o.model].filter(Boolean).join(' ')) })}</div><div class="vdevpick" data-old="${esc(d)}"></div></div>`; }).join('');
      const addRows = addLogic.map((k) => {
        const dom = k.split('.')[0], rawName = (snap.items[k] && snap.items[k].name) || this._boxName(k);
        const opts = dom === 'automation'
          ? `<option value="off" selected>${T('ver_added_off')}</option><option value="leave">${T('ver_added_leave')}</option><option value="delete">${T('ver_added_delete')}</option>`
          : `<option value="leave" selected>${T('ver_added_leave_other')}</option><option value="delete">${T('ver_added_delete')}</option>`;
        return `<div class="vaddrow"><span class="tag">${esc(this._tagOf(k))}</span><span class="vaddnm" title="${esc(rawName)}">${esc(rawName)}</span><select class="vextra" data-k="${esc(k)}" aria-label="${esc(T('ver_added_pick', { name: rawName }))}">${opts}</select></div>`;
      }).join('');
      // (0.37.1, a review: R3) what has another entity id now than the version has, named by something held for it
      const movedNamed = Object.keys(plan.moved || {}).filter((k) => (plan.held || []).some((h) => ((plan.holds || {})[h] || []).includes(k)));
      // (0.37.0rc3) what is only turned on or off is listed as that, not also as the same already
      const sameCfg = plan.same.filter((k) => !(plan.on || []).includes(k) && !(plan.off || []).includes(k));
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#making-a-version-active', cls: 'vrdlg', icon: 'mdi:restore', wide: true, title: `${T('ver_restore_h', { name: esc(v.name) })}` })}<p class="dtext">${T('ver_restore_lead', { fnName: esc(this._fnName(p.label)), when: esc(this._verWhen(v.at)) })}</p>${p.moved ? `<div class="dwarn vmoved" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('ver_replanned')}</span></div>` : ''}`
        + `<ul class="vplan">${line(plan.write, P('ver_p_write', plan.write.length))}${line(plan.recreate, P('ver_p_recreate', plan.recreate.length))}${line(plan.rejoin, P('ver_p_rejoin', plan.rejoin.length))}${line(plan.on, P('ver_p_on', plan.on.length))}${line(plan.off, P('ver_p_off', plan.off.length))}${line(sameCfg, P('ver_p_same', sameCfg.length))}${line(plan.yaml, P('ver_p_yaml', plan.yaml.length))}${snap.layout ? `<li>${T('ver_p_layout')}</li>` : ''}</ul>`
        + ((plan.taken || []).length || (plan.held || []).length ? `<div class="dwarn vtaken"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${[
          plan.taken.length ? P('ver_p_taken', plan.taken.length, { list: plan.taken.map((k) => `${nm(k)} (${esc(k)})`).join(', ') }) : '',
          movedNamed.length ? P('ver_p_moved', movedNamed.length, { list: movedNamed.map((k) => `${nm(k)} (${esc(k)} → ${esc(plan.moved[k])})`).join(', ') }) : '',
          plan.held.length ? P('ver_p_held', plan.held.length, { list: plan.held.map(nm).join(', ') }) : '', T('ver_p_taken_end')].filter(Boolean).join(' ')}</span></div>` : '')
        + (plan.plainDiff && plan.plainDiff.items.length ? `<h4>${T('ver_restore_changes_h')}</h4>${this._verDiffHtml(plan.plainDiff)}` : '')
        + ((plan.writeShared || []).length ? `<div class="dwarn vwshared"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('ver_write_shared', { list: plan.writeShared.map((x) => nm(x.k) + ' (' + esc(x.why) + ')').join(', ') })}</span></div>` : '')
        + (plan.missing.length ? `<h4>${T('ver_dev_h')}</h4><div class="hint">${T('ver_dev_hint')}</div>${devs}` : '')
        + (addLogic.length || addOther.length || plan.shared.length ? `<h4>${T('ver_added_h')}</h4><div class="hint vscope">${T('ver_shared_scope')}${plan.unread ? ' ' + T('ver_shared_unread') : ''}</div>${plan.shared.length ? `<div class="hint">${T('ver_added_shared', { list: plan.shared.map((x) => nm(x.k) + ' (' + esc(x.why) + ')').join(', ') })}</div>` : ''}${addLogic.length ? `<div class="vaddlist">${addRows}</div>` : ''}${addOther.length ? `<div class="hint">${T('ver_added_other', { list: addOther.map(nm).join(', ') })}</div>` : ''}` : '')
        // a backup of what's there now only when asked for: switching between saved versions shouldn't pile up copies
        // what's there now is kept: when it's already a saved version nothing needs saving; when it isn't, saving it
        // first is ticked (0.11.3: making another version active never loses what's there)
        + (p.savedAs ? `<div class="hint">${T('ver_now_saved_as', { name: esc(p.savedAs.name) })}</div>` : `<label class="chk vbackup"><input type="checkbox" name="vbackup" checked>${T('ver_restore_backup')}</label><div class="hint">${T('ver_restore_unsaved')}</div>`)
        + [...doms].filter((d) => d === 'automation' || d === 'script').map((d) => this._yamlWarn(d)).join('')
        + this._snapFreshNote()
        + `<div class="aval hint"></div></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-text" data-act="modal-cancel"><span>${T('cancel')}</span></button><button type="button" class="fbb fbb-primary" data-act="ver-restore-go"><span>${T('ver_restore')}</span></button></div></footer></div>`;
      // a replaced device: Home Assistant's own device picker, or a plain list if it isn't loaded
      m.querySelectorAll('.vdevpick').forEach((box) => {
        const old = box.dataset.old;
        if (customElements.get('ha-selector')) {
          const sel = document.createElement('ha-selector');
          sel.hass = this._hass; sel.selector = { device: {} }; sel.label = T('ver_dev_pick'); sel.value = '';
          sel.addEventListener('value-changed', (e) => { p.devmap[old] = (e.detail && e.detail.value) || ''; });
          box.appendChild(sel);
        } else {
          const devs2 = this._devs.slice().sort((a, b) => (a.name_by_user || a.name || '').localeCompare(b.name_by_user || b.name || ''));
          box.innerHTML = `<select aria-label="${T('ver_dev_pick')}"><option value="">${T('ver_dev_keep')}</option>${devs2.map((d) => `<option value="${esc(d.id)}">${esc((d.name_by_user || d.name || d.id) + (d.model ? ' (' + d.model + ')' : ''))}</option>`).join('')}</select>`;
          box.querySelector('select').addEventListener('change', (e) => { p.devmap[old] = e.target.value; });
        }
      });
    },
    async _verRestoreGo() {
      const p = this._verPending, m = this._$.modal, val = m.querySelector('.aval'), goBtn = m.querySelector('[data-act="ver-restore-go"]'), box = m.firstElementChild;
      if (!p) return;
      const choices = new Map([...m.querySelectorAll('select.vextra[data-k]')].map((s) => [s.dataset.k, s.value]));
      const backup = !!(m.querySelector('input[name="vbackup"]') || {}).checked;
      // deleting can only be undone from a version of what's there now: one saved first, or one it already is
      if (!backup && !p.savedAs && [...choices.values()].includes('delete')) { val.textContent = T('ver_delete_needs_backup'); return; }
      const { label, v, plan } = p, snap = v.snapshot, map = Object.fromEntries(Object.entries(p.devmap).filter(([, x]) => x)), errs = [], failed = [], name = (k) => (snap.items[k] && snap.items[k].name) || this._boxName(k);
      // what went wrong, in words (the toast's) and as rows (the result's): name, why, and whether it is not done or held
      const rows = [];
      const fail = (who, why = '', state = 'not', vk = null) => { const msg = why ? who + ': ' + why : who; errs.push(msg); failed.push(msg); rows.push({ key: 'x' + rows.length, name: who, state, why, vk }); };
      goBtn.disabled = true;
      val.textContent = T('ver_restoring');
      // (0.22.2) nothing is done if the batch can't start: no backup, no layout or active version changed
      try { await this._w.ready('version.restore'); } catch (e) { val.textContent = errText(e); goBtn.disabled = false; return; }
      // (0.37.1, N38) the review is of a moment: planned again now, on fresh reads. If anything differs (a config
      // edited, something joined or left, an entity id taken, the version itself saved over, the version that
      // "what's there now" was said to be saved as gone), the review is shown again and nothing is written.
      try {
        // (0.37.1, a review: R6) the version as it is now first, and planned from that: one saved over since (only which
        // automations are on, or its layout) would be put back as it is now, which isn't what the review showed
        const vNow = await this._verGet(label, v.id), fresh = await this._verPlan(label, vNow.snapshot);
        // (what's there now, as a saved version: the one the review named, still)
        const act = (await this._verResolve(label)).active, savedNow = act && act.id !== v.id ? act : null;
        const moved = fresh.sig !== plan.sig || (p.savedAs ? p.savedAs.id : null) !== (savedNow ? savedNow.id : null);
        if (moved) {
          if (this._verPending !== p || m.firstElementChild !== box) return;
          Object.assign(p, { v: vNow, plan: fresh, savedAs: savedNow, moved: true });
          this._verRestoreDlg();
          return;
        }
      } catch (e) { val.textContent = errText(e); goBtn.disabled = false; return; }
      // (0.37.1, N09) a snapshot of now, before anything is written
      let snapSaid = '';
      try { snapSaid = await this._snapFresh('version.restore'); } catch (e) { val.textContent = errText(e); goBtn.disabled = false; return; }
      // what's there now is saved first if asked for; otherwise undo goes back to the version it already matches, if any
      let back = p.savedAs;
      if (backup) {
        try {
          const now = await this._verSnapshot(label);
          back = await this._ws({ type: 'functions_board/version_save', label, name: T('ver_before_name', { name: v.name }), desc: '', snapshot: now, print: verPrint(now), auto: true, client: this._client() });
        } catch (e) { val.textContent = T('ver_not_saved', { e: errText(e) }); goBtn.disabled = false; return; }
      }
      // the configs and helpers (0.22.0: through the restore engine, as a snapshot is put back): saved as the version
      // has them, a helper there now updated and one gone made again
      const target = {}, now = {}, keyOf = new Map(), hLists = new Map();
      for (const k of plan.write.concat(plan.recreate)) {
        const it = snap.items[k], cfg = swapDevs(it.cfg, map), live = this._liveOf(k, it), liveReg = live && this._entMap.get(live);
        if (it.dom === 'automation' || it.dom === 'script') {
          const key = it.dom + ':' + (live || k);
          target[key] = { dom: it.dom, entity_id: live || k, id: (liveReg && liveReg.unique_id) || it.id, cfg };
          // (0.37.1, N38) there now: written only over what the plan read
          if (live && plan.read[k]) now[key] = { dom: it.dom, entity_id: live || k, id: target[key].id, cfg: plan.read[k] };
          keyOf.set(key, k);
        } else if (VER_HELPERS.has(it.dom)) {
          if (!hLists.has(it.dom)) hLists.set(it.dom, await this._ws({ type: it.dom + '/list' }, { optional: 'a helper domain not set up has no list of helpers', fallback: [] }));
          const liveUid = (liveReg && liveReg.unique_id) || it.id;
          const there = !!live && (hLists.get(it.dom) || []).some((x) => x.id === liveUid), hid = String(there ? liveUid : it.id);
          const key = `helper:${it.dom}:${hid}`;
          // (0.37.1) with the entity id it had: made again, it gets that back before any config naming it is saved
          // (0.37.1, a second review: B3) and, there or not, the entity id the version's configs name it by: one whose
          // update Home Assistant refuses holds what names it, as one that can't be made again does
          target[key] = { dom: it.dom, id: hid, cfg, entity_id: k };
          if (there) now[key] = { dom: it.dom, id: hid, cfg: plan.read[k] || null, entity_id: k };  // there now: updated, not made again
          keyOf.set(key, k);
        } else fail(name(k), 'unsupported domain: ' + it.dom, 'not', k);
      }
      // each write is made only if what it goes over is still what the plan read (read the same way, just before)
      const hl = new Map();
      const still = async (st) => {
        const k = keyOf.get(st.key), it = snap.items[k];
        if (!st.now || st.now.cfg == null) return true;
        if (it.dom === 'automation' || it.dom === 'script') return canon(await this._verLiveCfg(it.dom, st.now.entity_id)) === canon(st.now.cfg);
        hl.delete(it.dom);
        const x = (await this._verHelpers(it.dom, hl)).find((y) => String(y.id) === String(st.now.id)), cur = x ? Object.assign({}, x) : null;
        if (cur) delete cur.id;
        return canon(cur) === canon(st.now.cfg);
      };
      const steps = restorePlan(target, now);
      const res = await restoreApply(steps, this._w, { still });
      // (the result's rows for these come from the engine: what was done, refused, or got no answer)
      res.failed.forEach((f) => { const msg = name(keyOf.get(f.key) || f.key) + ': ' + (f.code === 'stale' ? T('ver_stale_item') : f.error); errs.push(msg); failed.push(msg); });
      // (0.37.1, N49) what was left as it is because what it names didn't come back (or came back under another id)
      (res.held || []).forEach((h) => { const msg = T('ver_held', { name: name(keyOf.get(h.key) || h.key), needs: h.needs.map((x) => name(keyOf.get(x) || x)).join(', ') }); errs.push(msg); failed.push(msg); });
      (plan.held || []).forEach((k) => { const needs = (plan.holds[k] || []).join(', '); fail(plan.taken.some((t) => (plan.holds[k] || []).includes(t)) ? T('ver_held', { name: name(k), needs }) : T('ver_held_moved', { name: name(k), needs }), '', 'held', k); });
      (plan.taken || []).forEach((k) => fail(T('ver_taken', { name: name(k), id: k }), '', 'held'));
      (plan.lost || []).forEach((k) => fail(T('ver_yaml_lost', { name: name(k), id: k }), '', 'held', k));
      const newIds = new Map();
      for (const [key, k] of keyOf) {
        const it = snap.items[k], made = res.made[it.dom + ':' + key.slice(key.lastIndexOf(':') + 1)];
        if (key.startsWith('helper:') && made) newIds.set(k, made);
      }
      // what came back, once Home Assistant has it (0.22.0: the gateway's find, where a fixed pause was)
      for (const k of plan.recreate) {
        const it = snap.items[k], uid = newIds.get(k) || it.id;
        if (uid) await this._w.find((x) => isIdentity(x, it.dom, it.dom, uid), 6000);
      }
      // (0.37.1, a review: R1) who each of the version's items is now, read fresh: by its identity only (one made
      // again, by the id it was made under), never by what has its saved entity id. Not found: nothing is done to it
      let reg = null;
      try { reg = await this._verAsk((o) => this._ws({ type: 'config/entity_registry/list' }, o)); } catch (e) { fail(T('ver_verify_unread', { e: errText(e) })); }
      const has = (id) => !!(reg && reg.some((x) => x.entity_id === id));
      const idNow = (k) => {
        if (k.startsWith('device:')) return this._devMap.has(k.slice(7)) ? k : null;
        if (!reg) return null;
        const it = snap.items && snap.items[k], uid = newIds.get(k);
        const r = identify({ key: k, dom: it && it.dom, id: uid || (it && it.id), yaml: !uid && !!(it && it.yaml) }, reg, has);
        return r.state === 'same' || r.state === 'renamed' || r.state === 'byname' ? r.id : null;
      };
      // (0.37.1, a review: R4) what each item came to. Only what was put back (or needed nothing written) is put in
      // the function and turned on or off: one held, refused, changed since the review or with no answer is left as
      // it is now, and so is whatever of the version names it (it would run against what wasn't put back)
      const doneK = new Set(res.done.map((key) => keyOf.get(key)).filter(Boolean)), why = new Map();
      res.failed.forEach((f) => { const k = keyOf.get(f.key); if (k) why.set(k, ''); });
      (res.held || []).forEach((h) => { const k = keyOf.get(h.key); if (k) why.set(k, ''); });
      (plan.held || []).concat(plan.lost || []).forEach((k) => why.set(k, ''));
      // (a write the engine had to make and didn't; one it had nothing to write for is as the version has it already)
      steps.forEach((st) => { const k = keyOf.get(st.key); if (k && (st.how === 'manual' || (st.tick && !doneK.has(k))) && !why.has(k)) why.set(k, ''); });
      for (let grew = true; grew;) {
        grew = false;
        for (const [k, it] of Object.entries(snap.items || {})) {
          if (why.has(k) || !it || !it.cfg) continue;
          const on = [...why.keys()].filter((b) => b !== k && namesId(it.cfg, b));
          if (on.length) { why.set(k, on.map(name).join(', ')); grew = true; }
        }
      }
      // ... said once for each that had something to do (a row of its own when nothing else said it)
      const barred = (k) => {
        if (!why.has(k)) return false;
        if (why.get(k) && !rows.some((r) => r.vk === k)) fail(T('ver_effects_held', { name: name(k), needs: why.get(k) }), '', 'held', k);
        return true;
      };
      const needSync = [...new Set(plan.rejoin.concat(plan.recreate, plan.write.filter((k) => (snap.members || []).includes(k))))];
      for (const k of needSync) {
        if (barred(k)) continue;
        let id = idNow(k);
        if (!id) { if (!rows.some((r) => r.vk === k)) fail(name(k), T('ver_verify_missing'), 'not', k); continue; }
        // (0.20.1: only a recreated item gets its old entity ID back: one renamed in Home Assistant since keeps its new
        // ID, which other automations and dashboards may use by now) (0.37.1: and only while nothing else has it)
        if (!k.startsWith('device:') && id !== k && plan.recreate.includes(k) && !plan.taken.includes(k) && !has(k)) {
          const renamed = await this._w.registry('entity', 'update', { entity_id: id, new_entity_id: k }, { optional: 'Home Assistant refuses an entity id already taken', fallback: false });
          if (renamed !== false) id = k;
        }
        if (plan.rejoin.includes(k) || plan.recreate.includes(k) || id !== k || !(((reg || []).find((x) => x.entity_id === id) || {}).labels || []).includes(label)) {
          try { await this._labelNow(id, label, true); } catch (e) { fail(name(k), errText(e), 'not', k); }
        }
      }
      // (0.37.1, a second review: B1) who each is, read again before anything is switched: one made again and given its
      // entity id back above is there now, not under the id it was made with
      try { reg = await this._verAsk((o) => this._ws({ type: 'config/entity_registry/list' }, o)); } catch (e) { reg = null; fail(T('ver_verify_unread', { e: errText(e) })); }
      // what was added since and is shared only leaves the function (0.11.0)
      // (0.37.1, a second review: B2) while it is still the thing reviewed, with the labels it had
      for (const x of plan.shared || []) {
        try {
          const why2 = await this._verExtraStill(x.k, (plan.extra || {})[x.k], false);
          if (why2) { fail(this._boxName(x.k), why2, 'not'); continue; }
          await this._labelNow(x.k, label, false);
        } catch (e) { fail(this._boxName(x.k), errText(e)); }
      }
      let readNow = null;
      // what was added since: per-item choice (turn off, remove from function leaving on/as is, or delete)
      // (0.37.1, a review: R2) done only to the thing the review listed: what has its entity id now is read again just
      // before (`_verExtraStill`), and one that isn't it (renamed, deleted, another made under its id) is left alone
      // and said; what's done next acts on that read
      for (const k of plan.added) {
        const dom = k.split('.')[0];
        const act = choices.get(k) || (dom === 'automation' ? 'off' : 'leave');
        const want = (plan.addedWho || {})[k], seen = {};
        let e = reg && reg.find((x) => x.entity_id === k);
        try {
          // (0.37.1, a second review: B2) read again just before: still the thing reviewed, with its labels and its
          // config as reviewed, and (to be turned off or deleted) still used by nothing outside the function; a read
          // that fails is not known, and nothing is done to it
          const why2 = await this._verExtraStill(k, (plan.extra || {})[k], true, seen);
          if (why2) { fail(this._boxName(k), why2, 'not'); continue; }
          if ('e' in seen) e = seen.e;
          if (act !== 'leave') {
            if (!readNow) readNow = await this._impactRead(false);
            const mineNow = this._verMembers(label), shared = this._sharedWhy({ id: k }, label, mineNow, this._impactFor(readNow, [k], new Set(mineNow)));
            if (shared) { fail(this._boxName(k), T('ver_added_shared_now', { why: shared }), 'not'); continue; }
          }
          if (dom === 'automation') {
            if (act === 'leave') {
              await this._labelNow(k, label, false);
            } else if (act === 'delete') {
              // (0.37.1, a second review: B2) read strictly: only Home Assistant saying it has no stored config is "set up
              // in YAML"; a read that failed (a time limit, the connection lost) is not known, and nothing is done
              const r = await this._verAsk((o) => this._ws({ type: 'automation/config', entity_id: k }, o)), aid = r && r.config && r.config.id;
              if (want && aid != null && String(aid) !== String(want[1])) throw new Error(T('ver_added_moved'));
              if (aid && (await this._verAsk((o) => this._api('GET', `config/automation/config/${encodeURIComponent(aid)}`, undefined, o)))) await this._w.deleteConfig('automation', aid);
              else {
                // set up in YAML: Home Assistant can't delete it, so it's turned off, and the toast says so
                await this._w.service('automation', 'turn_off', { entity_id: k });
                errs.push(T('ver_added_yaml_off', { name: this._boxName(k) }));
              }
            } else {
              await this._w.service('automation', 'turn_off', { entity_id: k });
            }
          } else if (dom === 'script') {
            if (act === 'delete') {
              const sid = (e && e.unique_id) || k.slice(7);
              // set up in YAML (a package): Home Assistant can't delete it, so it's left as it is, and the toast says so
              // (0.16.2: the delete was sent anyway and failed with Home Assistant's own words)
              if (await this._verAsk((o) => this._api('GET', `config/script/config/${encodeURIComponent(sid)}`, undefined, o))) await this._w.deleteConfig('script', sid);
              else errs.push(T('ver_added_yaml_kept', { name: this._boxName(k) }));
            } else {
              await this._labelNow(k, label, false);
            }
          } else if (VER_HELPERS.has(dom)) {
            if (act === 'delete') {
              // only a helper made in the UI can be deleted; one set up in YAML is left as it is, and the toast says so
              // (0.16.2: nothing happened and nothing was said)
              const made = e && e.unique_id ? (await this._verAsk((o) => this._ws({ type: dom + '/list' }, o), ['unknown_command'])) || [] : [];
              if (e && e.unique_id && (made || []).some((x) => x.id === e.unique_id)) await this._w.helper(dom, 'delete', { [dom + '_id']: e.unique_id });
              else errs.push(T('ver_added_yaml_kept', { name: this._boxName(k) }));
            } else {
              await this._labelNow(k, label, false);
            }
          } else await this._labelNow(k, label, false);
        } catch (e2) { fail(this._boxName(k), errText(e2)); }
      }
      // (0.37.0) on and off as the version has them (0.37.1, a review: R1, R4: each by who it is now, and only what was
      // put back)
      const switched = { on: new Set(), off: new Set() };
      for (const [ks, svc, set] of [[plan.on || [], 'turn_on', switched.on], [plan.off || [], 'turn_off', switched.off]]) {
        const ids = [];
        for (const k of ks) {
          if (barred(k)) continue;
          const id = idNow(k);
          if (!id) { if (!rows.some((r) => r.vk === k)) fail(name(k), T('ver_verify_missing'), 'not', k); continue; }
          ids.push(id); set.add(k);
        }
        if (!ids.length) continue;
        try { await this._w.service('automation', svc, { entity_id: ids }); } catch (e) { fail(T('ver_onoff_fail', { e: errText(e) })); }
      }
      // the board as it was laid out
      // (0.37.1, a second review: H2) ... over the layout the review was made on: one moved meanwhile (a box moved,
      // a frame or a note changed) is left, and said
      const layMoved = !!snap.layout && this._verLayoutMoved(plan.liveLayout, this._verLiveLayout(label));
      if (layMoved) fail(T('ver_layout_left'));
      if (snap.layout && !layMoved) { this._data.layouts[label] = Object.assign(cleanLayout(JSON.parse(JSON.stringify(snap.layout))) || {}, { view: (this._data.layouts[label] || {}).view || null }); this._save(); }
      // (0.36.6, D32) its dialog is closed only while it's the one open (another opened meanwhile stays)
      // (0.37.1) ... once what was done is read back: it says so meanwhile, rather than the board saying nothing
      this._verPending = null;
      if (!m.hidden && m.firstElementChild === box) val.textContent = T('ver_reading_back');
      this._store.changed('cfg:');
      this._ver = null;
      this._$.board.classList.remove('vview');
      try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* fine */ }
      await this._ha.quiet(this._loadRegistries(), 'its calls to Home Assistant report their own failures');
      await this._open(label, true);
      // this version is what the function is made from now: noted with the fingerprint it has now (0.11.3), so it's the
      // active one even if Home Assistant wrote a config back a little differently
      // (0.36.3, D18) only when all of it was put back: a part that failed leaves the function not made from this version,
      // and it isn't marked as if it were (what was left on purpose, set up in YAML, doesn't count against it)
      // (0.37.1, N41) and is the function what the version is, now? Each item it meant to put back is looked for by
      // who it is and read again; one that never came back, or isn't as the version has it, means it isn't active
      // (0.37.1, a review: R7) every config is read back and compared, the ones just written too, and every automation's
      // on or off; what was left on purpose (set up in YAML, held) isn't asked about
      const plain = { yaml: plan.yaml, held: plan.held || [] };
      const whyOf = (w) => ({ missing: T('ver_verify_missing'), differs: T('ver_verify_differs'), out: T('ver_verify_out'), switch: T('ver_verify_switch') }[w]), unmet = new Set();
      try { (await this._verVerify(label, snap, plain, map, newIds, { settle: true })).bad.forEach((x) => { unmet.add(x.k); if (!rows.some((r) => r.vk === x.k) && !res.failed.some((f) => keyOf.get(f.key) === x.k) && !(res.held || []).some((h) => keyOf.get(h.key) === x.k)) fail(name(x.k), whyOf(x.why), 'not', x.k); }); }
      catch (e) { fail(T('ver_verify_unread', { e: errText(e) })); }
      if (!m.hidden && m.firstElementChild === box) this._closeModal();
      if (failed.length) errs.push(T('ver_not_active'));
      else {
        try { await this._ws({ type: 'functions_board/version_active', label, version_id: v.id, print: verPrint(await this._verSnapshot(label)), client: this._client() }); }
        catch (e) { errs.push(T('ver_not_noted', { e: errText(e) })); }
      }
      this._onRefDrop(label);
      const undo = back && back.id ? [{ text: T('undo'), fn: () => this._verRestore(back.id) }] : [];
      this._toast([failed.length ? T('ver_restored_part', { name: v.name, n: errs.length, list: errs.slice(0, 3).join('; ') }) : errs.length ? T('ver_restored_errs', { name: v.name, n: errs.length, list: errs.slice(0, 3).join('; ') }) : T('ver_restored', { name: v.name }), snapSaid].filter(Boolean).join(' '), undo);
      // (0.37.1) in part: all of it as a list to read, copy and check again (the toast names three and goes)
      if (failed.length) {
        // (a write Home Assistant took for something that then isn't there is one row, the one that says so)
        const mine = restoreResult(steps, res).map((r) => Object.assign(r, { vk: keyOf.get(r.key) || null, name: name(keyOf.get(r.key) || r.key), why: r.state === 'not' && res.failed.some((f) => f.key === r.key && f.code === 'stale') ? T('ver_stale_item') : r.why }))
          .filter((r) => !(r.state === 'done' && unmet.has(r.vk)));
        this._resultOpen({ title: T('ver_res_title', { name: v.name }), lead: [back && back.id ? T('ver_res_lead_back', { back: back.name || '' }) : T('ver_res_lead'), snapSaid].filter(Boolean).join(' '), help: 'versions#when-not-all-of-it-is-made-active', rows: rows.concat(mine),
          check: async (rs) => {
            await this._loadRegistries();
            const vr = await this._verVerify(label, snap, plain, map, newIds), bad = new Map(vr.bad.map((x) => [x.k, x.why]));
            // (what it wasn't written over because it had changed stays not done: it is there, and isn't the version's)
            // (0.37.1, a review: R4) a row is done only when what it is about was read back as the version has it: one
            // held stays held, and one not looked at (nothing read for it) stays as it was
            return rs.map((r) => {
              if (r.state === 'done' || r.state === 'held' || !r.vk || r.why === T('ver_stale_item')) return r;
              if (bad.has(r.vk)) return Object.assign({}, r, { state: 'not', why: whyOf(bad.get(r.vk)), checked: true });
              return vr.ok.has(r.vk) ? Object.assign({}, r, { state: 'done', why: '', checked: true }) : r;
            });
          } });
      }
      if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions();
    },
    // the function's layout as Make active would write over it: everything but its zoom and place on the screen
    _verLiveLayout(label) {
      const L = this._data.layouts[label];
      if (!L) return null;
      const c = JSON.parse(JSON.stringify(L));
      delete c.view;
      return c;
    },
    // ... changed since `was`: a box that was placed then is somewhere else, or anything else of it changed (a box the
    // board places meanwhile, new on the board, isn't a change: the version's layout is what goes there)
    _verLayoutMoved(was, now) {
      if (!was || !now) return !was !== !now;
      const nodes = (L) => L.nodes || {}, rest = (L) => canon(Object.assign({}, L, { nodes: null }));
      return rest(was) !== rest(now) || Object.entries(nodes(was)).some(([k, p]) => canon(nodes(now)[k]) !== canon(p));
    },
    // (0.37.1, a second review: B2) what something added since (or shared) is, as the review saw it: who it is, its
    // labels, and its config (an automation's, a script's, a helper's). Read strictly: a read that fails stops it
    async _verExtra(k, e = this._entMap.get(k)) {
      const dom = k.split('.')[0], out = { who: e ? [e.platform, e.unique_id == null ? null : String(e.unique_id)] : null, labels: e ? [...(e.labels || [])].sort() : [] };
      if (dom === 'automation' || dom === 'script') out.cfg = canon(await this._verLiveCfg(dom, k));
      else if (VER_HELPERS.has(dom) && e && e.unique_id != null) { const x = (await this._verHelpers(dom, new Map())).find((y) => String(y.id) === String(e.unique_id)); out.cfg = canon(x || null); }
      return out;
    },
    // ... and whether it still is, read now, just before something is done to it: '' when it is, else why it is left
    // (another thing under its entity id, in another function or taken out of this one since, edited since)
    // (`seen.e`: the entry read, the one what's done next acts on)
    async _verExtraStill(k, want, cfgToo = true, seen = {}) {
      if (!want) return '';
      const e = await this._verAsk((o) => this._ws({ type: 'config/entity_registry/get', entity_id: k }, o));
      seen.e = e;
      if (want.who && !(e && e.platform === want.who[0] && String(e.unique_id) === String(want.who[1]))) return T('ver_added_moved');
      if (canon(e ? [...(e.labels || [])].sort() : []) !== canon(want.labels)) return T('ver_added_relabelled');
      if (cfgToo && want.cfg !== undefined && (await this._verExtra(k, e)).cfg !== want.cfg) return T('ver_added_edited');
      return '';
    },
    // (0.37.1, N41) Is the function what the version is, now? Every item the version meant to put back is looked for
    // by who it is (strictly): 'missing' never came back, 'out' isn't in the function, 'differs' isn't as the
    // version has it, 'switch' isn't on or off as the version has it. What the review said would be left (set up in
    // YAML, held) isn't asked about. → { bad: [{ k, why }], ok: Set (each read back as the version has it) }
    // (0.37.1, a review: R7) a config this run wrote is compared too (it wasn't: Home Assistant answering a save is no
    // proof that it is there as written): each field the version has must be so (a different alias, trigger, target
    // or condition is a difference); a field Home Assistant keeps besides is no difference (0.11.3), nor its own id
    // (the key it is saved under). With
    // `settle`, what isn't so yet is read again a few times, a second apart: a state follows a service call a moment
    // later, and the registry an automation made again
    async _verVerify(label, snap, plan, map, newIds, o = {}) {
      // (0.37.1, a second review: B1) one set up in YAML with an id is looked for too: in the function, on or off as
      // the version has it (its config isn't written, so it isn't compared)
      const skip = new Set((plan.yaml || []).filter((k) => !(snap.items[k] && snap.items[k].id)).concat(plan.held || [], plan.lost || []));
      // (0.37.1, a second review: H1) ... and what makes an automation or script behave is compared both ways: a
      // trigger, condition or step added since, or another mode, is a difference though every field the version has
      // reads back the same (verBehaves: each in Home Assistant's equivalent forms)
      const asSaved = (now, want, dom) => !!now && typeof now === 'object' && Object.keys(want || {}).every((f) => f === 'id' || canon(now[f]) === canon(want[f]))
        && (dom !== 'automation' && dom !== 'script' ? true : verBehaves(now) === verBehaves(want));
      let res = null;
      for (let i = 0; i < (o.settle ? 4 : 1); i++) {
        if (i) { await this._clock.pause(1000); await this._regNow(); }
        const bad = [], ok = new Set(), lists = new Map(), cur = new Set(this._verMembers(label));
        for (const [k, it] of Object.entries(snap.items || {})) {
          if (!it || !VER_DOMAINS.has(it.dom) || skip.has(k) || (!it.cfg && !it.yaml)) continue;
          const uid = (newIds && newIds.get(k)) || it.id;
          const e = (this._ents || []).find((x) => isIdentity(x, it.dom, it.dom, uid)), live = e ? e.entity_id : null;
          if (!live) { bad.push({ k, why: 'missing' }); continue; }
          if (!it.yaml) {
            let now = null;
            if (it.dom === 'automation' || it.dom === 'script') now = await this._verLiveCfg(it.dom, live);
            else { const x = (await this._verHelpers(it.dom, lists)).find((y) => String(y.id) === String(uid)); if (x) { now = Object.assign({}, x); delete now.id; } }
            if (!asSaved(now, swapDevs(it.cfg, map || {}), it.dom)) { bad.push({ k, why: 'differs' }); continue; }
          }
          if ((snap.members || []).includes(k) && !cur.has(live)) { bad.push({ k, why: 'out' }); continue; }
          if (it.dom === 'automation' && typeof it.on === 'boolean') {
            const st = this._hass.states[live];
            if (!st || st.state !== (it.on ? 'on' : 'off')) { bad.push({ k, why: 'switch' }); continue; }
          }
          ok.add(k);
        }
        res = { bad, ok };
        if (!bad.length) break;
      }
      return res;
    },
    _restoreFn(lid) {
      if (!this._data.functions.includes(lid)) this._data.functions.push(lid);
      this._save();
      this._closeModal();
      const rec = this._rec();
      rec.note({ now: async () => this._data.functions.includes(lid), before: false, after: true, undo: async () => this._takeOff(lid), redo: async () => { if (!this._data.functions.includes(lid)) this._data.functions.push(lid); this._save(); } });
      this._keep(rec, { label: lid, text: T('put_back', { fnName: this._fnName(lid) }) });
      this._renderList();
      this._open(lid);
      this._toast(T('is_back_on_the_board', { fnName: this._fnName(lid) }));
    },

};
