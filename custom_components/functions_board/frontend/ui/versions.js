import { VER_DOMAINS, btn, canon, cleanLayout, cmpDiffers, cmpPut, cmpSame, cmpWorst, dialog, dialogFoot, dialogOpen, diffSnapshots, errText, esc, field, FN_RULES_ID, fold, helpBtn, P, platformOf, snapOn, T, tag, dateText } from '../lib/index.js';

export const versionsPart = {
    /* ======================================================================================================
       part: versions: saved versions: the drawer, a version's tab, comparing, making one active. Owns _verPending,
       _verUrlDone, _verSnaps, _verDelPlan, _verCmp, _verDn, _verDnGen, _verOnDrawn, _verKeyed, _verBusy (PARTS): only its own
       methods use them; the other parts ask its methods.
       (0.38.0) The integration reads a function as a version, plans what making one active would do, carries it out
       and reads it back (reader.py, switching.py, engine.py). This part asks and shows: it reads no config to decide
       anything, and writes nothing to Home Assistant itself.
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
          'ver-cmp-checks': () => { this._ha.soft(this._verChecksRun(), 'the saved checks tried on a version', null); },
          'ver-sbx': (el) => { this._verOpenTab(el.dataset.id, true); },
          'ver-sbx-cur': () => { this._verTrySandbox(); },
          'ver-restore': (el) => { this._verRestore(el.dataset.id); },
          'ver-restore-go': () => this._verRestoreGo(),
          'ver-more': (el) => { this._verMore(el); },
          'ver-edit': (el) => { this._closeMenu(); this._verEditDlg(el.dataset.id); },
          'ver-edit-save': () => this._verEditSave(),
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
       the sandbox, and can be restored through the same config APIs Home Assistant's editors use,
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
      const r = await this._verNow(label), vs = r.versions || [], made = r.made || null, by = (id) => (id && vs.find((v) => v.id === id)) || null;
      const active = by(r.active), from = by(made && made.id), wiring = by(r.wiring);
      const base = active || from || wiring || vs[vs.length - 1] || null;
      return { vs, made, now: r.snapshot || {}, prints: r.prints || {}, fn: r.fn || {}, active, base, guess: !active && !from && !wiring, layoutOnly: !active && !!wiring && base === wiring };
    },
    // the boxes on the board now (not a saved version's shown in its tab): what the integration judges "the same
    // layout" on, so a place left over from a box that is gone doesn't make the layout another one
    _verKeys(label) {
      if (this._model && this._model.label === label && !(this._ver && this._ver.label === label)) this._verKeyed = { label, keys: [...this._model.nodes.keys()].filter((k) => k.length <= 300).slice(0, 5000) };
      return this._verKeyed && this._verKeyed.label === label ? { keys: this._verKeyed.keys } : {};
    },
    // the function as it is now, read by the integration (nothing is changed): its snapshot as a version would keep
    // it, its fingerprints, and which saved version it is. What this board hasn't written of its own data yet (a box
    // just moved, a check just saved) is written first: the integration reads the layout and the checks it holds
    async _verNow(label) {
      await this._savedNow();
      return this._ws(Object.assign({ type: 'functions_board/version_now', label }, this._verKeys(label)));
    },
    // a version's name: an automatic save's from its number and what it was saved before, in the board's words
    _verName(v) { return v && v.auto && v.n && v.before != null ? T('ver_auto_name', { n: v.n, name: v.before }) : (v && v.name) || ''; },
    // why the integration's engine refused, in words (its own sentence where the board has none for the code)
    _engWhy(e) {
      const say = { unreadable: () => T('eng_unreadable', { e: errText(e) }), kept_full: () => T('eng_kept_full'), not_started: () => T('eng_not_started'), not_set_up: () => T('eng_not_set_up'), ambiguous: () => T('eng_ambiguous', { e: errText(e) }), taken: () => T('eng_taken'), yaml_there: () => T('eng_yaml_there') }[e && e.code];
      return say ? say() : errText(e);
    },
    // a saved version's snapshot, kept while the version is as it was saved
    async _verSnapOf(label, v) {
      const k = label + '|' + v.id + '|' + v.at;
      this._verSnaps = this._verSnaps || new Map();
      if (!this._verSnaps.has(k)) this._verSnaps.set(k, (await this._verGet(label, v.id)).snapshot || {});
      return this._verSnaps.get(k);
    },
    // the open Versions drawer follows a change to the function (a config saved, something in or out of it)
    _verRefresh() { this._verStandSoon(); if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions(); },
    // (0.37.0rc3) ... and a switch: the panel says whether on and off are as the active version has them, so it is
    // drawn again when which automations are on is not what it was drawn with
    // the automations switched to how a version has them (one step, through the toolbar's own switch: the
    // integration works out which)
    async _verOnBack(id) {
      const v = this._verFind(id);
      if (v) await this._onDo('ver', { id: v.id, name: v.name });
    },
    // (0.38.1) ... and for a layout saved since, by this board or another: only the layout changed left the open list
    // saying "active", its Save off, until it was opened again
    _verOnSig() { const s = this._onNow(); return (s ? s.ids.filter((id) => this._hass.states[id].state === 'on').sort().join() : '') + '|' + (this._sync.revs[this._data.ui.current] || 0); },
    _verOnFollow() {
      if (this._ver && this._ver.sig !== this._verOnSig()) { this._ver.sig = this._verOnSig(); this._verStandSoon(); }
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
      const cfg = await this._verExpand(it);
      V.cfgs.set(k, cfg);
      return cfg;
    },
    // a kept config as it runs: one made from a blueprint, with the blueprint's own steps and its inputs filled in
    async _verExpand(it) {
      let cfg = it.cfg;
      const bp = cfg && cfg.use_blueprint;
      if (bp && bp.path) {
        try { const r = await this._ws({ type: 'blueprint/substitute', domain: it.dom, path: bp.path, input: bp.input || {} }); if (r && r.substituted_config) cfg = Object.assign({}, r.substituted_config, { alias: cfg.alias, id: cfg.id, use_blueprint: bp }); } catch (e) { /* inputs only */ }
      }
      return cfg;
    },
    _verMembers(label) {
      return this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).concat(this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id));
    },
    _verWhen(at) { return dateText(+new Date(at)); },

    async _openVersions() {
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      if (!this._verOK()) { this._toast(T('ver_needs_integration')); return; }
      this._capture = null;
      this._dw.open('versions');
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${T('ver_title', { fnName: esc(this._fnName(label)) })}</span>${helpBtn('versions', T('ver_button'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="ibarh"></div><div class="vers"><div class="vleads">${this._verLead()}</div><div class="vlist"><div class="muted pad">${T('ver_reading')}</div></div><div class="vset" hidden></div></div>`);
      this._inspBarRefresh();
      this._fitLitbar();
      await this._renderVersions();
    },
    // what a version is, in a line, and what it keeps under a fold (0.39.0b8)
    _verLead() { return `<p class="vnote">${T('ver_note')}</p>` + fold({ key: 'keeps', cls: 'vkeepsf', title: T('ver_keeps_h'), body: `<p class="vnote">${T('ver_keeps')}</p>` }); },
    // the list (0.11.3): the active version pinned at the top, or what's there now when it is no saved version ("Changed since
    // it was saved"), with Save as a new version and Save over… (the version it came from); then the rest, newest first.
    // (0.39.0b8) the filled button is the one that loses nothing: whoever is here for last week's version is not one click
    // from writing over it
    async _renderVersions(sameRef) {
      const label = this._data.ui.current, box = this._$.drawer.querySelector('.vlist');
      // (0.39.0b11: no function: the last one is being deleted, and its panel closes in a moment)
      if (!label || !box || !this._dw.state || this._dw.state.mode !== 'versions') return;
      // what it is drawn with (read before anything is waited for: a switch meanwhile draws it again)
      this._verOnDrawn = this._verOnSig();
      // (0.38.0rc13) asked twice at once, the one asked last is drawn, whichever answer comes first
      const gen = this._verGen = (this._verGen || 0) + 1, gone = () => gen !== this._verGen || !this._dw.state || this._dw.state.mode !== 'versions' || label !== this._data.ui.current;
      // (0.37.0) the toolbar's Pause goes by the version the function is from: read again after a change here
      // (0.38.1) ... and what is parked: its rows name the versions that have each piece
      if (sameRef !== true) { this._onRefDrop(label); this._parkedStale(); }
      let r;
      try { r = await this._verResolve(label); } catch (e) { if (!gone()) this._put(box, `<div class="lgerr">${esc(errText(e))}</div>`); return; }
      if (gone()) return;
      const { vs, active, base, guess, layoutOnly } = r, viewing = this._ver && this._ver.label === label ? this._ver.id : null;
      this._verCache = { label, vs, active: active ? active.id : null, base: base ? base.id : null, print: r.prints['2'] || '', fn: r.fn, keeps: this._verKeeps(r.now) };
      // (0.39.0b10) looking at a version (Compare, on the board, in the sandbox) is one group; Make active…, which opens a review of what
      // it would change, stands apart, and first (0.38.0rc25). What is used less is under the ⋮
      const data = (v) => ({ id: v.id }), isOn = (v) => !!active && active.id === v.id;
      const look = (v) => `<span class="vlook">${btn({ kind: 'text', act: 'ver-compare', icon: 'mdi:compare-horizontal', text: T('ver_cmp_btn'), title: T('ver_cmp_t'), data: data(v) })}${btn({ kind: 'text', act: 'ver-open', icon: 'mdi:tab', text: T('ver_open'), data: data(v) })}${btn({ kind: 'text', act: 'ver-sbx', icon: 'mdi:flask-outline', text: T('ver_try'), data: data(v) })}</span>`;
      const row = (v, top, mine) => `<div class="vrow${isOn(v) ? ' on' : ''}${top ? ' top' : ''}${viewing === v.id ? ' view' : ''}" data-id="${esc(v.id)}" data-key="v-${esc(v.id)}"><div class="vh"><b>${esc(this._verName(v))}</b>${isOn(v) ? tag(T('ver_active'), 'blue') : ''}${v.auto ? `<span class="vauto">${T('ver_auto')}</span>` : ''}${btn({ kind: 'icon', act: 'ver-more', icon: 'mdi:dots-vertical', label: T('ver_more_t', { name: this._verName(v) }), data: data(v), cls: 'vmore' }).replace('<button ', '<button aria-haspopup="menu" ')}</div>${v.desc ? `<div class="vdesc">${esc(v.desc)}</div>` : ''}<div class="vm">${esc(this._verWhen(v.at))}${v.by ? ' · ' + esc(v.by) : ''}</div><div class="vdn" data-key="dn" data-id="${esc(v.id)}">${esc(this._verDnText(label, v))}</div>${isOn(v) ? onNote : ''}`
        + `<div class="vb">${mine || btn({ kind: 'secondary', act: 'ver-restore', icon: 'mdi:check-circle-outline', text: T('ver_restore_b'), title: isOn(v) ? T('ver_is_active') : T('ver_restore_t'), data: data(v), disabled: isOn(v) })}${look(v)}</div></div>`;
      // Save as a new version, and Save over… (the active version, or the one the changes came from: what's there now, its
      // layout too); on the active version's row they stand in for Make active
      // (0.37.0rc3) on the active version there is something to save only when which automations are on differs from
      // what it has (or it is from before versions kept that); otherwise Save is off and says why
      let snap = null;
      // (one that couldn't be read: the list is drawn all the same, with nothing said of its on and off)
      if (active) { try { snap = await this._verSnapOf(label, active); } catch (e) { snap = null; } }
      const refOn = snap ? snapOn(snap, (k, it) => this._liveOf(k, it)) : null, nowOn = snapOn(r.now);
      const onDiffers = !!active && !!refOn && canon(refOn) !== canon(nowOn || {});
      const canSave = !active || !refOn || onDiffers;
      const saveOver = base ? btn({ kind: canSave ? 'secondary' : 'text', act: 'ver-over', icon: 'mdi:content-save-outline', text: T('ver_over_b'), title: canSave ? T('ver_over_t', { name: this._verName(base) }) : T('ver_over_same'), disabled: !canSave }) : '';
      if (gone()) return;
      // ... and the panel says so, with the way back to how the version has them
      const ids = Object.keys(refOn || {}).filter((id) => nowOn && id in nowOn), to = { on: ids.filter((id) => refOn[id] && !nowOn[id]), off: ids.filter((id) => !refOn[id] && nowOn[id]) };
      const onNote = onDiffers ? `<div class="vonoff" data-key="onoff"><ha-icon icon="mdi:power"></ha-icon><span>${esc(T('ver_onoff_differs'))}</span>${to.on.length || to.off.length ? btn({ kind: 'text', act: 'ver-onoff-back', data: { id: active.id }, text: T('ver_onoff_back') }) : ''}</div>` : '';
      const asNew = btn({ kind: canSave ? 'primary' : 'secondary', act: 'ver-new', icon: 'mdi:content-copy', text: vs.length ? T('ver_copy_b') : T('ver_save_b') });
      // (0.39.0b10) what runs now and is no version of its own: how many pieces it is from the one it came from (_verDnFill), never "active"
      const from = !base ? T('ver_now_unsaved') : guess ? T('ver_unsaved_newest', { name: this._verName(base) }) : layoutOnly ? T('ver_now_but', { name: this._verName(base), what: T('ver_dn_layout') }) : this._verNowText(label, base) || T('ver_unsaved_from', { name: this._verName(base) });
      const head = active
        ? row(active, true, asNew + saveOver)
        : `<div class="vrow cur top" data-key="v-now"><div class="vh"><b>${T('ver_now')}</b></div><div class="vm"${base && !guess && !layoutOnly ? ` data-from="${esc(base.id)}"` : ''}>${esc(from)}</div><div class="vb">${asNew}${saveOver}</div></div>`;
      const rest = vs.slice().reverse().filter((v) => !active || v.id !== active.id);
      this._put(box, head + (rest.length ? rest.map((v) => row(v)).join('') : vs.length ? '' : `<div class="muted pad">${T('ver_none')}</div>`));
      this._verSetDraw(label, r);
      this._verDnFill(label, vs, r.now, active, r.prints);
    },
    // under the list (0.38.0): what a version doesn't keep or change of this function (its Node-RED flows), and what
    // is done with what a version doesn't have when nobody is asked (a switch made by Home Assistant itself)
    _verSetDraw(label, r) {
      const box = this._$.drawer.querySelector('.vset');
      if (!box) return;
      const flows = (r.now.prints && r.now.prints.flows) || [], extra = (r.fn && r.fn.extra) || 'park';
      const opt = (v, text) => `<option value="${v}"${extra === v ? ' selected' : ''}>${text}</option>`;
      // (0.39.0b8) what Home Assistant does with a version is asked once there is one
      box.hidden = !flows.length && !r.vs.length;
      this._put(box, (flows.length ? `<div class="dwarn vnr" data-key="nr"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(T('ver_warn_nodered', { flows: flows.join(', ') }))}</span></div>` : '')
        + (!r.vs.length ? '' : fold({ key: 'vset', title: T('vset_h'), body: field({ cls: 'vextrafn', label: T('vset_extra'), hint: T('vset_extra_hint'), control: `<select name="vextra-fn">${opt('park', T('vset_park'))}${opt('leave', T('vset_leave'))}${opt('delete', T('vset_delete'))}</select>` }) })));
    },
    // (0.38.0) what a version of this function can't keep or change, from what the integration read of it: its Node-RED
    // flows, the blueprints its automations are made from, what is set up in YAML (said where a version is saved)
    _verKeeps(now) {
      const items = Object.values((now && now.items) || {});
      return { flows: ((now && now.prints && now.prints.flows) || []).slice(), bp: items.filter((it) => it && it.bp).map((it) => it.name || it.id), yaml: items.filter((it) => it && it.yaml).map((it) => it.name || it.id) };
    },
    _verKeepsHtml() {
      const k = (this._verCache && this._verCache.keeps) || { flows: [], bp: [], yaml: [] }, some = (l) => l.slice(0, 4).join(', ') + (l.length > 4 ? T('and_more', { n: l.length - 4 }) : '');
      const lines = [k.flows.length ? T('ver_warn_nodered', { flows: k.flows.join(', ') }) : '', k.bp.length ? P('ver_save_bp', k.bp.length, { list: some(k.bp) }) : '', k.yaml.length ? P('ver_save_yaml', k.yaml.length, { list: some(k.yaml) }) : ''].filter(Boolean);
      // (0.39.2) a version is what runs at home
      if (this._draftOf(this._data.ui.current).length) lines.push(T('dft_ver'));
      return lines.length ? `<div class="dwarn vkeeps"><ha-icon icon="mdi:information-outline"></ha-icon><div>${lines.map((t) => `<p>${esc(t)}</p>`).join('')}</div></div>` : '';
    },
    async _verSetExtra(value) {
      const label = this._data.ui.current;
      try { await this._ws({ type: 'functions_board/version_settings', label, extra: value, client: this._client() }); } catch (e) { this._toast(T('ver_not_saved', { e: this._engWhy(e) })); this._renderVersions(true); return; }
      if (this._verCache && this._verCache.label === label) this._verCache.fn = Object.assign({}, this._verCache.fn, { extra: value });
    },
    // (0.37.0rc3) How each version differs from what's there now, said on its row: worked out after the list is drawn,
    // the newest twelve (each needs its snapshot read), and kept while the version and the function are as they were
    // { n: pieces that differ, layout, checks: whether those do }, or null while it isn't known
    _verDnOf(label, v) { return (this._verDn && this._verDn.get(label + '|' + v.id + '|' + v.at + '|' + (this._verDnGen || ''))) || null; },
    _verDnBut(d) { return [d.layout && T('ver_dn_layout'), d.checks && T('ver_dn_checks')].filter(Boolean).join(T('cond_and')); },
    // (0.39.0b10: with every piece the same, it said "The same as now" under a "Running now" that said "but for the layout")
    _verDnText(label, v) {
      const d = this._verDnOf(label, v), but = d ? this._verDnBut(d) : '';
      return !d ? '' : d.n ? P('ver_dn', d.n) : this._verCache && this._verCache.active === v.id ? '' : but ? T('ver_dn_but', { what: but }) : T('ver_dn_same');
    },
    // ... and of what runs now, from the version it came from
    _verNowText(label, v) {
      const d = this._verDnOf(label, v), but = d ? this._verDnBut(d) : '', name = this._verName(v);
      return !d ? '' : d.n ? P('ver_now_dn', d.n, { name }) : but ? T('ver_now_but', { name, what: but }) : '';
    },
    async _verDnFill(label, vs, now, active, prints) {
      const gen = this._verDnGen = ((prints && prints['2']) || canon(now.members || [])) + '|' + canon(snapOn(now) || {});
      this._verDn = this._verDn || new Map();
      for (const v of vs.slice().reverse().slice(0, 12)) {
        const key = label + '|' + v.id + '|' + v.at + '|' + gen;
        if (!this._verDn.has(key)) {
          let d = null;
          try { d = diffSnapshots(await this._verSnapOf(label, v), now, { name: (k) => this._boxName(k) }); } catch (e) { d = null; }
          this._verDn.set(key, d && { n: d.items.length, layout: d.layoutChanged, checks: d.checksChanged });
        }
        if (!this._dw.state || this._dw.state.mode !== 'versions' || label !== this._data.ui.current || gen !== this._verDnGen) return;
        const put = (el, text) => { if (el && text && el.textContent !== text) el.textContent = text; }, d = this._$.drawer;
        put([...d.querySelectorAll('.vlist .vdn')].find((x) => x.dataset.id === v.id), this._verDnText(label, v));
        put([...d.querySelectorAll('.vlist .vm[data-from]')].find((x) => x.dataset.from === v.id), this._verNowText(label, v));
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
      ], this._verName(v));
    },
    // Save (0.11.3): the version unsaved changes came from is saved over, on purpose, after asking
    _verOverDlg() {
      const c = this._verCache, v = c && this._verFind(c.base), m = this._$.modal;
      if (!v) return;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'versions#the-active-version-and-changes-since',
        icon: 'mdi:content-save-outline', title: T('ver_over_h', { name: esc(v.name) }), lead: T('ver_save_hint'),
        body: `<p>${T('ver_over_text', { name: esc(v.name) })}</p>${field({ label: T('description'), control: `<textarea name="vdesc" rows="3" maxlength="2000">${esc(v.desc || '')}</textarea>` })}${this._verKeepsHtml()}<div class="aval hint" role="alert"></div>`,
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'ver-new', text: T('ver_copy_b') })], primary: { act: 'ver-over-go', text: T('ver_over_go') } }),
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
        // (0.38.0) the integration reads the function itself; what this board hasn't written of its layout goes first
        await this._savedNow();
        // (0.37.1, a third review: 23, 24) at the version as this board saw it (saved over by someone else since, it is
        // refused, never written over theirs), with its description, in one change
        const dlg = m.firstElementChild, seen = dlg && dlg.dataset.vid === v.id && dlg.dataset.seenAt ? Number(dlg.dataset.seenAt) : null;
        saved = await this._ws(Object.assign({ type: 'functions_board/version_overwrite', label, version_id: v.id, client: this._client() }, seen != null ? { expect_at: seen } : {}, desc !== (v.desc || '') ? { desc } : {}));
      } catch (e) { val.textContent = e && e.code === 'stale' ? T('ver_over_stale', { name: v.name }) : T('ver_not_saved', { e: this._engWhy(e) }); goBtn.disabled = false; return; }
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
          + field({ label: T('description'), control: `<textarea name="vdesc" rows="3" maxlength="2000" placeholder="${T('ver_desc_ph')}"></textarea>` }) + this._verKeepsHtml() + '<div class="aval hint" role="alert"></div>',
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
        await this._savedNow();
        await this._ws({ type: 'functions_board/version_save', label, name, desc, client: this._client() });
      } catch (e) { val.textContent = T('ver_not_saved', { e: this._engWhy(e) }); goBtn.disabled = false; return; }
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
      const id = this._verEditing, label = this._data.ui.current, m = this._$.modal, box = m.firstElementChild, name = (m.querySelector('input[name="vname"]').value || '').trim(), desc = (m.querySelector('textarea[name="vdesc"]').value || '').trim();
      if (!name) { m.querySelector('.aval').textContent = T('ver_name_needed'); return; }
      try { await this._ws({ type: 'functions_board/version_edit', label, version_id: id, name, desc, client: this._client() }); }
      catch (e) {
        const said = T('ver_not_saved', { e: errText(e) });
        // (closed, or another dialog open, before the answer came)
        if (m.firstElementChild === box && !m.hidden) m.querySelector('.aval').textContent = said; else this._toast(said);
        return;
      }
      const tabs = this._vtabs && this._vtabs.get(label), t = tabs && tabs.find((x) => x.id === id);
      if (t) t.name = name;
      if (this._ver && this._ver.id === id) this._ver.name = name;
      if (m.firstElementChild === box && !m.hidden) this._closeModal();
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
      try { ({ plans: only, unread } = await this._verOnlyHere(label, id)); } catch (e) { only = []; this._toast(T('ver_del_not_checked', { e: errText(e) })); }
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
      if (asked.length) {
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
      // what only this version had, ticked: deleted from Home Assistant too
      const said = [];
      if (also.length) {
        const { done, failed } = await this._deleteItems(also, { cause: 'version_delete', label });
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
    // (0.38.1) a page is about the home as it is: a version's tab is left for it, and the function under the page is what
    // is there now (its tab stays, to go back to)
    _verLeave(fromRoute) {
      if (!this._ver) return;
      this._ver = null;
      this._$.board.classList.remove('vview');
      if (!fromRoute) try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* the address keeps naming it */ }
      if (this._data.ui.current) this._ha.soft(this._open(this._data.ui.current, true), 'the function as it is now, under a page', null);
    },
    // (0.38.1) what a version's tab says of it: whether it is what's there now (as the list says it), and what differs.
    // Looked at again when the function changes
    async _verStand(label, id) {
      const [now, diff] = await Promise.all([this._ha.soft(this._verNow(label), 'which version the function is now', null), this._ha.soft(this._verDiff(label, id), 'comparing a version with now', null)]);
      return { active: !!now && now.active === id, diff };
    },
    _verStandSoon() {
      const V = this._ver;
      if (V) this._clock.after('ver-stand', 400, () => this._ha.soft(this._verStand(V.label, V.id).then((s) => {
        if (this._ver !== V || !s.diff) return;
        Object.assign(V, s);
        this._render();
        this._renderVtabs();
      }), 'a version\'s tab following a change', null));
    },
    // show a saved version (id), or what's there now (null)
    async _verView(id, v) {
      const label = this._data.ui.current;
      if (!label) return;
      const under = this._page;
      if (id && !v) { try { v = await this._verGet(label, id); } catch (e) { this._toast(T('ver_gone')); return; } }
      // (0.38.1) a page or another function opened while it was read is what the person went to: it stays
      if (this._page !== under || this._data.ui.current !== label) return;
      if (this._sbx || (this._dw.state && this._dw.state.mode === 'sandbox')) this._closeDrawer();
      this._clearLit(true);
      this._verKeys(label); // (the boxes there now, before the version's are shown)
      if (v) {
        const raw = v.snapshot.layout ? JSON.parse(JSON.stringify(v.snapshot.layout)) : {};
        const layout = Object.assign({ nodes: {}, frames: [], notes: [], view: null, categories: null }, cleanLayout(raw) || {});
        const V = this._ver = { label, id: v.id, name: v.name, at: v.at, snap: v.snapshot, layout, cfgs: new Map(), diff: null, active: false, sig: this._verOnSig() };
        const s = await this._verStand(label, v.id);
        if (this._ver !== V) return; // (left meanwhile, for a page or another tab)
        Object.assign(V, s);
      } else this._ver = null;
      this._$.board.classList.toggle('vview', !!v);
      try { history.replaceState(history.state, '', location.pathname + (v ? '?version=' + v.id : '')); } catch (e) { /* the link just won't carry it */ }
      await this._open(label, false, { fromRoute: true });
      if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions();
    },
    // what differs between a version and what's there now, for its tab's marks: boxes changed since, only in the
    // version, added since (0.38.0: from the integration's plan for it, the same one Make active shows)
    _verPlanOf(label, id) { return this._ws(Object.assign({ type: 'functions_board/version_plan', label, version_id: id }, this._verKeys(label))); },
    async _verDiff(label, id) {
      const p = await this._verPlanOf(label, id);
      return { changed: new Set(p.changed || []), only: new Set(p.only || []), added: (p.added || []).concat((p.shared || []).map((x) => x.k)) };
    },
    _renderVtabs() {
      const el = this._$.vtabs, label = this._data && this._data.ui.current, tabs = (label && this._vtabs && this._vtabs.get(label)) || [];
      if (!el) return;
      const V = this._ver && this._ver.label === label ? this._ver : null;
      if (!tabs.length && !V) { el.hidden = true; el.innerHTML = ''; this._olTop(); return; }
      el.hidden = false;
      this._fitLitbar();
      const d = V && V.diff, n = d && !V.active ? [d.changed.size ? T('ver_diff_changed', { n: d.changed.size }) : '', d.only.size ? T('ver_diff_only', { n: d.only.size }) : '', d.added.length ? T('ver_diff_added', { n: d.added.length }) : ''].filter(Boolean).join(' ') : '';
      el.innerHTML = `<div class="vtrow"><button class="vtab${V ? '' : ' on'}" data-act="vtab" data-id=""><span class="vdot"></span>${T('ver_current_tab')}</button>`
        + tabs.map((t) => `<span class="vtab${V && V.id === t.id ? ' on' : ''}"><button data-act="vtab" data-id="${esc(t.id)}"><ha-icon icon="mdi:history"></ha-icon>${esc(t.name)}</button><button class="ib" data-act="vtab-win" data-id="${esc(t.id)}" title="${T('ver_new_window')}"><ha-icon icon="mdi:open-in-new"></ha-icon></button><button class="ib" data-act="vtab-x" data-id="${esc(t.id)}" title="${T('close')}"><ha-icon icon="mdi:close"></ha-icon></button></span>`).join('') + '</div>'
        + (V ? `<div class="vban"><ha-icon icon="mdi:history"></ha-icon><span>${V.active ? T('ver_banner_on', { name: esc(V.name), when: esc(this._verWhen(V.at)) }) : T('ver_banner', { name: esc(V.name), when: esc(this._verWhen(V.at)) })}${n ? ' ' + n : ''}</span><button data-act="ver-compare" data-id="${esc(V.id)}"><ha-icon icon="mdi:compare-horizontal"></ha-icon>${T('ver_cmp_btn')}</button><button data-act="ver-sbx-cur"><ha-icon icon="mdi:flask-outline"></ha-icon>${T('ver_try')}</button><button data-act="ver-restore" data-id="${esc(V.id)}"${V.active ? ` disabled title="${esc(T('ver_is_active'))}"` : ''}><ha-icon icon="mdi:check-circle-outline"></ha-icon>${T('ver_restore_b')}</button></div>` : '');
      this._olTop();
    },

    // ---- making a version active (0.38.0): the integration plans it from what is there now, a person
    // reviews the plan, and the integration carries it out as reviewed and reads it back (switching.py)
    // (of: the function it is a version of, when that may not be the one open: a message's Undo)
    async _verRestore(id, of) {
      const label = of || this._data.ui.current, m = this._$.modal;
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#making-a-version-active', title: `${T('ver_restore_h0')}` })}<div class="muted">${T('ver_checking')}</div></div><footer class="dft"><div class="dftr">${btn({ act: 'modal-cancel', text: T('cancel') })}</div></footer></div>`;
      const box = m.firstElementChild;
      let v, plan;
      try {
        await this._savedNow();
        [v, plan] = await Promise.all([this._verGet(label, id), this._verPlanOf(label, id), this._svcWords()]);
        // (the version saved over between the two answers: the plan is of the newer one)
        if (plan.version && plan.version.at !== v.at) v = await this._verGet(label, id);
      } catch (e) {
        if (!m.hidden && m.firstElementChild === box) m.innerHTML = `${dialogOpen({ help: 'versions#making-a-version-active', title: `${T('ver_restore_h0')}` })}<p class="dtext">${esc(this._engWhy(e))}</p></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`;
        return;
      }
      // (0.36.6, D32) its dialog only while it is still the one open
      if (m.hidden || m.firstElementChild !== box) return;
      this._verPending = { label, v, plan, devmap: {}, choices: {} };
      this._verRestoreDlg();
    },
    _verDiffHtml(diff) {
      if (!diff || (!diff.items.length && !diff.layoutChanged && !diff.checksChanged)) return `<div class="muted">${T('ver_cmp_same')}</div>`;
      const mark = { added: '+', removed: '−', changed: '~' };
      const blocks = diff.items.map((it) => `<div class="vdiff-item"><b>${esc(it.name)}</b><ul class="vdiff-lines">${it.lines.map((l) => `<li class="vd-${l.kind}"><span class="vd-m">${mark[l.kind] || '~'}</span><span>${esc(l.text)}</span></li>`).join('')}</ul></div>`).join('');
      return `<div class="vdiff-box">${blocks}${diff.layoutChanged ? `<div class="hint">${T('ver_cmp_layout')}</div>` : ''}${diff.checksChanged ? `<div class="hint">${T('ver_cmp_checks')}</div>` : ''}</div>`;
    },
    _verChange(t) {
      if (t.name === 'vextra-fn') { this._verSetExtra(t.value); return true; }
      if (t.name !== 'vcmp' || !this._verCmp) return false;
      this._verCmp.otherId = t.value || '';
      // (what the checks said was of the other one: asked again for this one)
      this._verCmp.chk = null;
      this._verCompareRender();
      return true;
    },
    async _verCompareDlg(id) {
      const label = this._data.ui.current, m = this._$.modal;
      if (!label) return;
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#comparing', cls: 'vcdlg', icon: 'mdi:compare-horizontal', title: `${T('ver_cmp_btn')}` })}<div class="muted">${T('ver_checking')}</div></div><footer class="dft"><div class="dftr">${btn({ act: 'modal-cancel', text: T('cancel') })}</div></footer></div>`;
      const box = m.firstElementChild;
      try {
        const [{ vs }, v, now] = await Promise.all([this._verListAll(label), this._verGet(label, id), this._verNow(label), this._svcWords()]);
        // (0.38.0rc13) closed, or another dialog open, before it was read
        if (m.hidden || m.firstElementChild !== box) return;
        this._verCmp = { label, v, vs: vs || [], live: now.snapshot || {}, otherId: '' };
        await this._verCompareRender();
      } catch (e) {
        if (m.hidden || m.firstElementChild !== box) return;
        m.innerHTML = `${dialogOpen({ help: 'versions#comparing', title: `${T('ver_cmp_btn')}` })}<p class="dtext">${esc(this._engWhy(e))}</p></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`;
      }
    },
    async _verCompareRender() {
      const c = this._verCmp, m = this._$.modal;
      if (!c) return;
      let otherSnap = c.live;
      const id = c.otherId, was = m.hidden ? null : m.firstElementChild;
      if (id) {
        const ov = c.vs.find((x) => x.id === id);
        try { if (ov) otherSnap = await this._verSnapOf(c.label, ov); } catch (e) { this._toast(this._engWhy(e)); return; }
      }
      // (another picked, or the dialog closed or another one's, while it was read)
      if (this._verCmp !== c || c.otherId !== id || (id && (m.hidden || m.firstElementChild !== was))) return;
      // what changed from this version to the other (0.16.2: it read the other way, so a wait added since showed as removed)
      const diff = diffSnapshots(c.v.snapshot, otherSnap, { name: this._says() });
      const opts = `<option value=""${!c.otherId ? ' selected' : ''}>${T('ver_cmp_live')}</option>`
        + c.vs.slice().reverse().filter((x) => x.id !== c.v.id).map((x) => `<option value="${esc(x.id)}"${c.otherId === x.id ? ' selected' : ''}>${esc(this._verName(x))} (${esc(this._verWhen(x.at))})</option>`).join('');
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#comparing', cls: 'vcdlg', icon: 'mdi:compare-horizontal', title: `${T('ver_cmp_h', { name: esc(c.v.name) })}` })}`
        + `<label>${T('ver_cmp_against')}<select name="vcmp">${opts}</select></label>`
        + `<div class="vclist">${this._verDiffHtml(diff)}<div class="vcchk-box">${this._verChecksHtml()}</div></div>`
        + `</div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`;
    },
    /* ---------- (0.39.0b4) today's saved checks tried on a version, beside what differs in its configs: what a check says of the
       version as it was, against now (or against another version). The same run and the same rows as Compare's
       (lib/sandbox/compare.js, _cmpRowHtml); only the two sides are others. Nothing is written.
       _verCmp.chk { phase: run | done | none | err, i, n, ones, other: which it was held up to, of: the checks and what they were run
       with (_checksMark), err } */
    // one side: a snapshot's automations and scripts as they run, and its automations on or off
    async _verSide(snap) {
      const cfgs = new Map(), on = {};
      for (const [k, it] of Object.entries((snap && snap.items) || {})) {
        if (!it || !/^(automation|script)\./.test(k) || !it.cfg) continue;
        cfgs.set(k, await this._verExpand(it));
        if (it.dom === 'automation' && typeof it.on === 'boolean') on[k] = it.on ? 'on' : 'off';
      }
      return { cfgs, on };
    },
    async _verChecksRun() {
      const c = this._verCmp, label = c && c.label;
      if (!c || (c.chk && c.chk.phase === 'run')) return;
      const own = this._checksOf(label), id = c.otherId, k = c.chk = { phase: own.length ? 'run' : 'none', i: 0, n: own.length, ones: [], other: id, of: this._checksMark(label), err: '' };
      const mine = () => this._verCmp === c && c.chk === k && c.otherId === id && !this._$.modal.hidden, draw = () => { const box = this._$.modal.querySelector('.vcchk-box'); if (mine() && box) this._put(box, this._verChecksHtml()); };
      draw();
      if (!own.length) return;
      try {
        const ov = id ? c.vs.find((x) => x.id === id) : null, otherSnap = ov ? await this._verSnapOf(label, ov) : c.live;
        const [A, B] = [await this._verSide(c.v.snapshot), await this._verSide(otherSnap)];
        if (!mine()) return;
        // (a piece one of the two doesn't have isn't there on that side; one only it has is)
        const fn = new Set([...A.cfgs.keys(), ...B.cfgs.keys()]);
        const sideItems = (S, items) => { const out = items.filter((x) => !fn.has(x.id) || S.cfgs.has(x.id)).map((x) => (S.cfgs.has(x.id) ? { id: x.id, cfg: S.cfgs.get(x.id) } : x)); S.cfgs.forEach((cfg, key) => { if (!out.some((x) => x.id === key)) out.push({ id: key, cfg }); }); return out; };
        const given = [...new Map([...B.cfgs, ...A.cfgs])].map(([key, cfg]) => ({ id: key, cfg }));
        const run = await this._judge.open(label, own, { given, also: [...B.cfgs].map(([key, cfg]) => ({ id: key, cfg })) }), list = run.held;
        const sides = [c.v.name, ov ? this._verName(ov) : T('ver_chk_now')];
        for (let i = 0; i < list.length && mine(); i++) {
          const ck = list[i];
          try {
            const [a, b] = [sideItems(A, run.items[i]), sideItems(B, run.items[i])];
            const was = await run.side(i, { items: a, on: A.on, cfgs: A.cfgs }), now = await run.side(i, { items: b, on: B.on, cfgs: B.cfgs });
            k.ones.push(Object.assign(cmpPut(ck, was, now), { sides }));
          } catch (e) { k.ones.push({ id: ck.id, name: ck.name, at: ck.at, end: ck.at, c: ck, rows: ck.expect.map((x, j) => ({ x, i: j, outcome: 'cant', saved: null, edited: null })), diffs: [], first: null, unknown: [], unsure: errText(e), outcome: 'cant', sides }); }
          k.i = i + 1;
          draw();
          await this._clock.sleep(0);
        }
        if (!mine()) return;
        k.phase = 'done';
      } catch (e) { if (!mine()) return; k.phase = 'err'; k.err = this._engWhy(e); }
      draw();
    },
    // (0.39.0b9) ... tried with a check, a rule or a piece that is another now: tried again
    _verChecksMoved() {
      const c = this._verCmp, k = c && c.chk;
      if (!k || this._$.modal.hidden || !this._$.modal.querySelector('.vcchk-box') || k.of === this._checksMark(c.label)) return;
      c.chk = null;
      this._ha.soft(this._verChecksRun(), 'today\'s saved checks tried on a version, again', null);
    },
    _verChecksHtml() {
      const c = this._verCmp, k = c && c.chk, n = c ? this._checksOf(c.label).length : 0;
      if (!c) return '';
      const ov = c.otherId ? c.vs.find((x) => x.id === c.otherId) : null, other = ov ? this._verName(ov) : T('ver_chk_now_l'), name = c.v.name;
      const sec = (phase, body) => `<section class="fbsec vcchk cmp" data-key="vcchk" data-phase="${phase}"><h4>${T('ver_chk_h')}</h4>${body}</section>`;
      if (!n) return sec('none', `<p class="muted">${T('ver_chk_none')}</p>`);
      if (!k) return sec('ask', `<p class="muted">${esc(P('ver_chk_lead', n, { name, other }))}</p><p class="muted">${T('ver_chk_of')}</p><p>${btn({ act: 'ver-cmp-checks', icon: 'mdi:play-box-multiple-outline', text: P('ver_chk_go', n) })}</p>`);
      if (k.phase === 'run') return sec('run', `<p role="status">${esc(T('ver_chk_run', { i: k.i, n: k.n }))}</p><progress max="${k.n}" value="${k.i}" aria-label="${esc(T('ver_chk_h'))}"></progress>`);
      if (k.phase === 'err') return sec('err', `<p role="status">${esc(T('ver_chk_err', { e: k.err }))}</p>`);
      const rows = k.ones.flatMap((x) => x.rows), worst = cmpWorst(k.ones.map((x) => x.outcome).filter(Boolean));
      const SAYS = { broken: T('ver_chk_s_broken', { name: esc(name), other: esc(other) }), fixed: T('ver_chk_s_fixed', { name: esc(name), other: esc(other) }), already: T('ver_chk_s_already'), cant: T('ver_chk_s_cant'), same: T('ver_chk_s_same'), idle: T('ver_chk_s_idle') };
      // (0.39.0b11) differs: comes out the same in both, and something is done differently all the same: said, as Compare does
      const told = k.ones.filter((x) => x.outcome && x.outcome !== 'same' && x.outcome !== 'idle'), differs = k.ones.filter((x) => !told.includes(x) && cmpDiffers(x)), calm = k.ones.length - told.length - differs.length;
      const cards = told.map((x) => `<div class="vcone" data-check="${esc(x.id)}"><p class="cmpfck"><b>${esc(x.name)}</b></p><div class="cmprows">${x.rows.filter((r) => r.outcome !== 'same' && r.outcome !== 'idle').map((r) => this._cmpRowHtml(x, r)).join('')}</div></div>`).concat(differs.map((x) => `<div class="vcone" data-check="${esc(x.id)}"><p class="cmpfck"><b>${esc(x.name)}</b></p><p class="cmpdif">${this._cmpOutTag(x.outcome)}<span>${this._cmpDiffSays(x)}</span></p></div>`)).join('');
      return sec('done', `<p class="vcsay" role="status" data-out="${esc(worst || '')}">${worst ? this._cmpOutTag(worst) + ' ' + SAYS[worst] : esc(T('ver_chk_s_same'))}${(worst === 'same' || worst === 'idle') && !differs.length ? ' ' + (cmpSame(k.ones) ? T('cmp_s_nodiff') : T('cmp_s_nodiff_cant')) : ''}</p>${rows.length > 1 ? `<p class="cmpcounts">${this._cmpCounts(rows)}</p>` : ''}${cards}${calm && cards ? `<p class="muted">${esc(P('cmp_far_calm_more', calm))}</p>` : ''}`);
    },
    // why something only leaves the function, as the plan says it ({ code, fns | names })
    _verWhy(why) {
      const some = (list) => (list || []).slice(0, 3).join(', ') + ((list || []).length > 3 ? T('and_more', { n: list.length - 3 }) : '');
      if (!why) return '';
      if (why.code === 'also_in') return T('shared_also_in', { fns: (why.fns || []).join(', ') });
      if (why.code === 'used_by') return T('shared_used_by', { names: some(why.names || why.users) });
      return T('stays_unread');
    },
    // (0.39.0b10) the saved checks become the version's: which come back, which change and which go, by name, and the rules. "The saved
    // checks come back too" was all it said, of a version from before there were any as well: then they all went
    _verChecksSay(now, then) {
      const own = (l) => new Map((l || []).filter((c) => c.id !== FN_RULES_ID).map((c) => [c.id, c])), a = own(now), b = own(then), rules = (l) => (l || []).find((c) => c.id === FN_RULES_ID);
      const li = (l, text) => (l.length ? `<li>${text(l.length)} <span class="muted">${l.slice(0, 8).map((c) => esc(c.name)).join(', ')}${l.length > 8 ? ' …' : ''}</span></li>` : '');
      const back = [...b.values()].filter((c) => !a.has(c.id)), as = [...b.values()].filter((c) => a.has(c.id) && canon(a.get(c.id)) !== canon(c)), gone = [...a.values()].filter((c) => !b.has(c.id));
      const r0 = rules(now), r1 = rules(then), rl = canon((r0 && r0.expect) || []) === canon((r1 && r1.expect) || []) ? '' : `<li>${r1 && r1.expect.length ? T('ver_p_rules_as') : T('ver_p_rules_gone')}</li>`;
      return li(back, (n) => P('ver_p_chk_back', n)) + li(as, (n) => P('ver_p_chk_as', n)) + li(gone, (n) => P('ver_p_chk_gone', n)) + rl || `<li>${T('ver_p_checks')}</li>`;
    },
    _verRestoreDlg() {
      const p = this._verPending, { v, plan } = p, snap = v.snapshot || {}, m = this._$.modal;
      const raw = (k) => (plan.names && plan.names[k]) || (snap.items && snap.items[k] && snap.items[k].name) || this._boxName(k), nm = (k) => esc(raw(k));
      // (where a saved piece is now: another entity id since, as the plan says)
      const liveOf = (k) => (plan.moved && plan.moved[k]) || k;
      const some = (ks) => ks.slice(0, 8).map(nm).join(', ') + (ks.length > 8 ? ' …' : '');
      const line = (ks, text) => (ks.length ? `<li>${text} <span class="muted">${some(ks)}</span></li>` : '');
      const warn = (cls, parts) => { const t = parts.filter(Boolean); return t.length ? `<div class="dwarn ${cls}"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${t.join(' ')}</span></div>` : ''; };
      const names = (ks) => ks.map(nm).join(', ');
      const addLogic = plan.added.filter((k) => plan.kinds[k] === 'logic'), addOther = plan.added.filter((k) => plan.kinds[k] !== 'logic');
      const doms = new Set(plan.write.concat(plan.recreate).map((k) => k.split('.')[0]));
      const devs = plan.missing.map((d) => { const o = (snap.devices || {})[d] || {}; return `<div class="vdevrow"><div>${T('ver_dev_gone', { name: esc(o.name || d), model: esc([o.manufacturer, o.model].filter(Boolean).join(' ')) })}</div><div class="vdevpick" data-old="${esc(d)}"></div></div>`; }).join('');
      // (0.38.0) what the version doesn't have: parked (off, out of the function, kept), taken out, or deleted with a
      // copy kept; only what the engine allows for each, the function's own setting first
      const words = { park: T('ver_added_park'), leave: T('ver_added_leave'), delete: T('ver_added_delete') };
      const addRows = addLogic.map((k) => {
        const allowed = plan.allowed[k] || ['park', 'leave'], pick = allowed.includes(p.choices[k]) ? p.choices[k] : allowed.includes(plan.extra_default) ? plan.extra_default : 'park';
        return `<div class="vaddrow"><span class="tag">${esc(this._tagOf(k))}</span><span class="vaddnm" title="${nm(k)}">${nm(k)}</span><select class="vextra" data-k="${esc(k)}" aria-label="${esc(T('ver_added_pick', { name: raw(k) }))}">${allowed.map((a) => `<option value="${a}"${a === pick ? ' selected' : ''}>${words[a]}</option>`).join('')}</select></div>`;
      }).join('');
      // (0.37.1, a review: R3) what has another entity id now than the version has, named by something held for it
      const movedNamed = Object.keys(plan.moved || {}).filter((k) => plan.held.some((h) => ((plan.holds || {})[h] || []).includes(k)));
      // what is only switched, set or put back in the function is listed as that, not also as the same already
      const busy = new Set(plan.on.concat(plan.off, plan.values, plan.reg, plan.unpark)), sameCfg = plan.same.filter((k) => !busy.has(k));
      const rejoin = plan.rejoin.filter((k) => !plan.unpark.includes(k));
      // what will change, in words: now against the version, but for what isn't written (a piece set up in YAML keeps
      // its config: only its on and off, and what the registry keeps of it, are the version's to set)
      const plain = diffSnapshots(plan.now || {}, snap, { name: Object.assign((k) => raw(k), { act: this._says().act }) }), kept = new Set(plan.yaml.concat(plan.lost, plan.entry_gone, plan.ambiguous));
      plain.items = plain.items.map((it) => (kept.has(it.key) ? Object.assign({}, it, { lines: it.lines.filter((l) => l.area === 'on' || l.area === 'reg') }) : it)).filter((it) => it.lines.length);
      const nr = plan.warn && plan.warn.nodered, bps = (plan.warn && plan.warn.blueprints) || [];
      const notWhole = plan.taken.length || plan.held.length || plan.lost.length || plan.entry_gone.length;
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'versions#making-a-version-active', cls: 'vrdlg', icon: 'mdi:restore', wide: true, title: `${T('ver_restore_h', { name: esc(this._verName(v)) })}` })}<p class="dtext">${T('ver_restore_lead', { fnName: esc(this._fnName(p.label)), when: esc(this._verWhen(v.at)) })}</p>${p.moved ? `<div class="dwarn vmoved" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('ver_replanned')}</span></div>` : ''}`
        + warn('vambig', [plan.ambiguous.length ? T('ver_p_ambiguous', { list: names(plan.ambiguous) }) : ''])
        + `<ul class="vplan">${line(plan.write, P('ver_p_write', plan.write.length))}${line(plan.recreate, P('ver_p_recreate', plan.recreate.length))}${line(rejoin, P('ver_p_rejoin', rejoin.length))}${line(plan.unpark, P('ver_p_unpark', plan.unpark.length))}${line(plan.on, P('ver_p_on', plan.on.length))}${line(plan.off, P('ver_p_off', plan.off.length))}${line(plan.values, P('ver_p_values', plan.values.length))}${line(plan.reg, P('ver_p_reg', plan.reg.length))}${line(sameCfg, P('ver_p_same', sameCfg.length))}${line(plan.yaml, P('ver_p_yaml', plan.yaml.length))}${plan.checks ? this._verChecksSay((plan.now || {}).checks, snap.checks) : ''}${plan.layout ? `<li>${T('ver_p_layout')}</li>` : ''}</ul>`
        + warn('vtaken', [
          plan.taken.length ? P('ver_p_taken', plan.taken.length, { list: plan.taken.map((k) => `${nm(k)} (${esc(k)})`).join(', ') }) : '',
          movedNamed.length ? P('ver_p_moved', movedNamed.length, { list: movedNamed.map((k) => `${nm(k)} (${esc(k)} → ${esc(plan.moved[k])})`).join(', ') }) : '',
          plan.held.length ? P('ver_p_held', plan.held.length, { list: names(plan.held) }) : '',
          plan.lost.length ? P('ver_p_lost', plan.lost.length, { list: names(plan.lost) }) : '',
          plan.entry_gone.length ? P('ver_p_entry_gone', plan.entry_gone.length, { list: names(plan.entry_gone) }) : '',
          notWhole ? T('ver_p_taken_end') : ''])
        + warn('vbpgone', [(plan.unblueprint || []).length ? P('ver_p_unblueprint', plan.unblueprint.length, { list: names(plan.unblueprint) }) : ''])
        + warn('vyaml', [plan.yaml_differs.length ? P('ver_p_yaml_differs', plan.yaml_differs.length, { list: names(plan.yaml_differs) }) : ''])
        // (the way out of YAML, for each: a copy kept, the person takes it out of their file, made again from the copy)
        + (plan.yaml_differs.length ? `<div class="vymoves">${plan.yaml_differs.map((k) => btn({ kind: 'text', act: 'yaml-move', icon: 'mdi:file-move-outline', text: T('ym_offer', { name: raw(k) }), data: { id: liveOf(k), of: p.label } })).join('')}</div>` : '')
        + warn('vnr', [nr ? esc(T('ver_warn_nodered', { flows: (nr.flows || []).join(', ') })) : '', nr && nr.changed ? T('ver_warn_nodered_changed') : ''])
        + warn('vbp', [bps.length ? P('ver_warn_bp', bps.length, { list: names(bps) }) : ''])
        // (0.38.0rc16) off in the version, and on first all the same: said before it is chosen
        + warn('vbrief', [((plan.warn && plan.warn.brief) || []).length ? P('ver_p_brief', plan.warn.brief.length, { list: esc(plan.warn.brief.join(', ')) }) : ''])
        + (plan.value_left.length ? `<div class="hint vvalleft">${P('ver_p_value_left', plan.value_left.length, { list: names(plan.value_left) })}</div>` : '')
        + (plain.items.length ? `<h4>${T('ver_restore_changes_h')}</h4>${this._verDiffHtml(plain)}` : '')
        + ((plan.writeShared || []).length ? `<div class="dwarn vwshared"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('ver_write_shared', { list: plan.writeShared.map((x) => nm(x.k) + ' (' + esc(this._verWhy(x.why)) + ')').join(', ') })}</span></div>` : '')
        + (plan.missing.length ? `<h4>${T('ver_dev_h')}</h4><div class="hint">${T('ver_dev_hint')}</div>${devs}` : '')
        + (addLogic.length || addOther.length || plan.shared.length ? `<h4>${T('ver_added_h')}</h4>${plan.shared.length ? `<div class="hint">${T('ver_added_shared', { list: plan.shared.map((x) => nm(x.k) + ' (' + esc(this._verWhy(x.why)) + ')').join(', ') })}</div>` : ''}${addLogic.length ? `<div class="hint vaddhint">${T('ver_added_hint')}</div><div class="vaddlist">${addRows}</div>` : ''}${addOther.length ? `<div class="hint">${T('ver_added_other', { list: names(addOther) })}</div>` : ''}<div class="hint vscope">${T('ver_shared_scope')}${plan.unread ? ' ' + T('ver_shared_unread') : ''}</div>` : '')
        // (0.38.0) what's there now is never lost: already a saved version, or saved first by the integration as an
        // automatic one (numbered, named for the version it is saved before)
        + (plan.saved_as ? `<div class="hint vsavedas">${T('ver_now_saved_as', { name: esc(this._verName(plan.saved_as)) })}</div>` : plan.auto_n == null ? '' : `<div class="hint vautosave">${T('ver_auto_first', { n: plan.auto_n })}</div>`)
        + [...doms].filter((d) => d === 'automation' || d === 'script').map((d) => this._yamlWarn(d)).join('')
        // (0.39.0b8) one way back is said, the nearest: the snapshot taken first is said where neither of those is there
        + (plan.saved_as || plan.auto_n != null ? '' : this._snapFreshNote())
        + `<div class="aval hint"></div></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-text" data-act="modal-cancel"><span>${T('cancel')}</span></button><button type="button" class="fbb fbb-primary" data-act="ver-restore-go"${plan.ambiguous.length ? ' disabled' : ''}><span>${T('ver_restore')}</span></button></div></footer></div>`;
      // a replaced device: Home Assistant's own device picker, or a plain list if it isn't loaded
      m.querySelectorAll('.vdevpick').forEach((box) => {
        const old = box.dataset.old;
        if (customElements.get('ha-selector')) {
          const sel = document.createElement('ha-selector');
          sel.hass = this._hass; sel.selector = { device: {} }; sel.label = T('ver_dev_pick'); sel.value = p.devmap[old] || '';
          sel.addEventListener('value-changed', (e) => { p.devmap[old] = (e.detail && e.detail.value) || ''; });
          box.appendChild(sel);
        } else {
          const devs2 = this._devs.slice().sort((a, b) => (a.name_by_user || a.name || '').localeCompare(b.name_by_user || b.name || ''));
          box.innerHTML = `<select aria-label="${T('ver_dev_pick')}"><option value="">${T('ver_dev_keep')}</option>${devs2.map((d) => `<option value="${esc(d.id)}"${p.devmap[old] === d.id ? ' selected' : ''}>${esc((d.name_by_user || d.name || d.id) + (d.model ? ' (' + d.model + ')' : ''))}</option>`).join('')}</select>`;
          box.querySelector('select').addEventListener('change', (e) => { p.devmap[old] = e.target.value; });
        }
      });
    },
    // a result's row as the engine hands it ({ name, state, code, why, vk, data }), in the board's words
    _verRowSay(r) {
      const d = r.data || {}, n = r.name || d.name || '', needs = Array.isArray(d.needs) ? d.needs.join(', ') : d.needs || '', e = r.why || '';
      const say = {
        stale_item: () => [n, T('ver_stale_item')], taken_item: () => [n, T('ver_taken_item')],
        held: () => [T('ver_held', { name: n, needs }), ''], held_moved: () => [T('ver_held_moved', { name: n, needs }), ''],
        taken: () => [T('ver_taken', { name: n, id: d.id || '' }), ''], yaml_lost: () => [T('ver_yaml_lost', { name: n, id: d.id || '' }), ''],
        entry_gone: () => [T('ver_entry_gone', { name: n }), ''], effects_held: () => [T('ver_effects_held', { name: n, needs }), ''],
        verify_missing: () => [n, T('ver_verify_missing')], verify_differs: () => [n, T('ver_verify_differs')], verify_out: () => [n, T('ver_verify_out')],
        verify_switch: () => [n, T('ver_verify_switch')], verify_value: () => [n, T('ver_verify_value')], verify_unread: () => [T('ver_verify_unread', { e }), ''],
        added_moved: () => [n, T('ver_added_moved')], added_relabelled: () => [n, T('ver_added_relabelled')], added_edited: () => [n, T('ver_added_edited')],
        added_shared_now: () => [n, T('ver_added_shared_now', { why: this._verWhy(d.shared) })],
        onoff_fail: () => (n ? [n, T('ver_onoff_fail', { e })] : [T('ver_onoff_fail', { e }), '']), value_fail: () => [n, T('ver_value_fail', { e })], reg_fail: () => [n, T('ver_reg_fail', { e })],
        checks_fail: () => [T('ver_checks_fail', { e }), ''], checks_left: () => [T('ver_checks_left'), ''], layout_left: () => [T('ver_layout_left'), ''],
      }[r.code];
      const [name, why] = say ? say() : [n || r.key, e];
      return Object.assign({}, r, { name, why }, !say && Array.isArray(d.needs) ? { needs: d.needs } : {});
    },
    async _verRestoreGo() {
      const p = this._verPending, m = this._$.modal, val = m.querySelector('.aval'), goBtn = m.querySelector('[data-act="ver-restore-go"]'), box = m.firstElementChild;
      if (!p) return;
      const { label, v, plan } = p, name = this._verName(v);
      // (kept on the review: drawn up again, it has what was picked)
      m.querySelectorAll('select.vextra[data-k]').forEach((sel) => { p.choices[sel.dataset.k] = sel.value; });
      const choices = Object.fromEntries(plan.added.filter((k) => plan.kinds[k] === 'logic' && p.choices[k]).map((k) => [k, p.choices[k]]));
      const devmap = Object.fromEntries(Object.entries(p.devmap).filter(([, x]) => x));
      const mine = () => this._verPending === p && !m.hidden && m.firstElementChild === box;
      goBtn.disabled = true;
      val.textContent = T('ver_restoring');
      let res, snapSaid = '';
      this._verBusy = label;
      try {
        // (0.22.2) nothing is done if the batch can't start; (0.37.1, N09) a snapshot of now before anything is written
        await this._w.ready('version.restore');
        snapSaid = await this._snapFresh('version.restore');
        await this._savedNow();
        // (0.37.1, N38) as reviewed: the integration plans again on fresh reads, and anything that differs from the
        // plan this review showed (its sig) means nothing is written and the new plan comes back
        res = await this._w.engine('functions_board/version_apply', Object.assign({ label, version_id: v.id, sig: plan.sig, choices, devmap, client: this._client() }, this._verKeys(label)));
        if (res && res.replanned) {
          if (!mine()) { this._toast(T('ver_not_replanned', { name })); return; }
          Object.assign(p, { v: await this._verGet(label, v.id), plan: res.replanned, moved: true });
          if (mine()) this._verRestoreDlg();
          return;
        }
      } catch (e) {
        if (mine()) { val.textContent = this._engWhy(e); goBtn.disabled = false; } else this._toast(this._engWhy(e));
        return;
      } finally { if (!res || res.replanned) this._verBusy = null; }
      if (this._verPending === p) this._verPending = null;
      try {
        // (0.38.0rc13) another function opened while it was made active: that one stays open
        const here = this._data.ui.current === label;
        if (here) {
          this._ver = null;
          this._$.board.classList.remove('vview');
          try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* fine */ }
        }
        // what the integration wrote of the board's own data (the layout, the checks), and the registries, read now
        await this._ha.quiet(this._sharedNow(label), 'its notice brings the layout and the checks too');
        await this._ha.quiet(this._loadRegistries(), 'its calls to Home Assistant report their own failures');
        if (here && this._data.ui.current === label) await this._open(label, true);
      } finally { this._verBusy = null; }
      if (!m.hidden && m.firstElementChild === box) this._closeModal();
      this._onRefDrop(label);
      const rows = (res.rows || []).map((r) => this._verRowSay(r)), failed = rows.filter((r) => r.state !== 'done'), back = res.back && res.back.id && res.back.id !== v.id ? res.back : null;
      const notes = (res.notes || []).map((n) => (n.why === 'parked_not_deleted' ? T('ver_note_parked', { name: n.name || '' }) : n.why === 'value_left' ? T('ver_note_value', { name: n.name || '' }) : '')).filter(Boolean);
      // (rc9) a person's Make active ends the pause: whose holds it ended is said
      const more = [(res.parked || []).length ? P('ver_restored_parked', res.parked.length) : '', (res.deleted || []).length ? P('ver_restored_deleted', res.deleted.length) : ''].concat(notes.slice(0, 2), res.ok && !res.noted ? [T('ver_not_noted')] : [], (res.released || []).length ? [T('on_released', { names: res.released.join(', ') })] : [],
        // (rc11) what another function's pause holds stays off until that one's Resume
        Object.keys(res.elsewhere || {}).length ? [T('on_held_elsewhere', { names: Object.keys(res.elsewhere).map((id) => this._nameOf(id)).join(', '), by: [...new Set(Object.values(res.elsewhere))].join(', ') })] : []);
      const list = failed.slice(0, 3).map((r) => (r.why ? r.name + ': ' + r.why : r.name)).join('; ');
      const undo = back ? [{ text: T('undo'), fn: () => this._verRestore(back.id, label) }] : [];
      this._toast([res.ok ? T('ver_restored', { name }) + (more.filter(Boolean).length || snapSaid ? '.' : '') : T('ver_restored_part', { name, n: failed.length, list }) + ' ' + T('ver_not_active')].concat(more, [snapSaid]).filter(Boolean).join(' '), undo);
      // (0.37.1) in part: all of it as a list to read, copy and check again (the toast names three and goes)
      if (!res.ok) {
        let raw = res.rows || [];
        const NOTES = ['label_template', 'id_taken', 'board_taken', 'labels_held', 'entity_late'];
        const noted = (rs) => rs.map((r) => { const n = (res.notes || []).find((x) => x.vk && x.vk === r.vk && NOTES.includes(x.why)); return n ? Object.assign({}, r, { note: n.why, id: n.id, now: n.now }) : r; });
        this._resultOpen({ title: T('ver_res_title', { name }), lead: [back ? T('ver_res_lead_back', { back: this._verName(back) }) : T('ver_res_lead'), snapSaid].filter(Boolean).join(' '), help: 'versions#when-not-all-of-it-is-made-active', rows: noted(rows),
          // looked at again by the integration, by reading only
          check: async () => {
            raw = (await this._ws({ type: 'functions_board/version_check', label, version_id: v.id, rows: raw, skip: res.skip || {}, devmap, ids: res.ids || {} })).rows || raw;
            await this._ha.quiet(this._loadRegistries(), 'its calls to Home Assistant report their own failures');
            return noted(raw.map((r) => this._verRowSay(r)));
          } });
      }
      if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions();
    },
    // (0.38.0) a version made active somewhere else (another board, or Home Assistant itself): everything held of the
    // function is read again. The board that asked reads it itself when its answer comes (_verBusy)
    async _switchHeard(d) {
      const label = d && d.label;
      if (!label || this._verBusy === label) return;
      this._store.changed('cfg:');
      await this._ha.quiet(this._sharedNow(label), 'its notice brings the layout and the checks too');
      await this._ha.quiet(this._loadRegistries(), 'its calls to Home Assistant report their own failures');
      this._onRefDrop(label);
      if (this._data.ui.current !== label) return;
      if (!(this._ver && this._ver.label === label)) await this._open(label, true);
      if (this._dw.state && this._dw.state.mode === 'versions') this._renderVersions();
      if (d.ok && !d.onoff_only) this._toast(T('ver_switched_elsewhere', { fnName: this._fnName(label) }));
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
