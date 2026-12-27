import { isNotFound, mergeOnto, EXACT_RE, P, REGID_RE, T, actSummary, analyze, applyChanges, btn, canon, condSummary, dialog, page, dialogFoot, errText, esc, field, html, trigSummary, ghostDeviceRefs, replaceInChecks, replaceInConfig, replaceInLayout, replaceInText, row, section, seg, suggestDeviceMapping, suggestReplacements, tag, leadKept } from '../lib/index.js';

// 0.20.1: helpers set up in Settings whose options name entities (read and written through their options flow)
const REP_HELPERS = new Set(['template', 'group', 'min_max', 'threshold', 'derivative', 'utility_meter', 'integration', 'statistics', 'switch_as_x', 'trend', 'filter', 'history_stats', 'mold_indicator', 'generic_thermostat', 'generic_hygrostat']);

export const replacePart = {
    /* ======================================================================================================
       part: replace: Replace Entity / Device tool (0.20.0): swaps every occurrence of an entity ID (or a
       whole device's device_id and mapped entities) across UI automations, scripts, UI template helpers,
       function labels, board layouts, and saved checks, with Current-function vs Whole-home scope, live
       dry-run preview, YAML/Node-RED flagging, and single-click Undo. Owns _rep (PARTS).
       ====================================================================================================== */

    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._rep = null; },
        actions: {
          'rep-open': () => { this._repOpen({}); },
          'rep-box': () => { if (this._sel) this._repOpen({ from: this._sel }); },
          'rep-mode': (el) => { this._repAct('mode', el); },
          'rep-scope': (el) => { this._repAct('scope', el); },
          'rep-scope-home': () => { this._repAct('scope', { dataset: { v: 'home' } }); },
          'rep-pool': (el) => { this._repAct('pool', el); },
          'rep-broken': (el) => { this._repAct('broken', el); },
          'rep-sugg': (el) => { this._repAct('sugg', el); },
          'rep-manual': (el) => { this._repAct('manual', el); },
          'rep-apply': () => this._repApply(),
          // (0.37.3) Choose places: every place it is used, to leave some naming the old one
          'rep-places': () => { this._repPlacesOpen(); },
          'rep-pl-all': () => { this._repPlacesAll(true); },
          'rep-pl-none': () => { this._repPlacesAll(false); },
          'rep-pl-done': () => { this._repPlacesDone(); },
          'prob-replace': (el) => { this._repOpen({ from: el.dataset.ref }); },
          'imp-replace': (el) => { this._repOpen({ from: el.dataset.ref }); },
        },
        change: (t) => this._repChange(t),
        input: (t) => this._repInput(t),
        pages: { replace: { draw: () => this._repPage(), title: () => ({ icon: 'mdi:swap-horizontal-bold', text: T('rep_h') }), left: () => this._repClosed() } },
      };
    },
    _repFnEntities(fn) {
      const lid = fn != null ? fn : (this._rep && this._rep.fn);
      if (!lid) return [];
      const set = new Set();
      (this._ents || []).forEach((e) => {
        if (EXACT_RE.test(e.entity_id) && (e.labels || []).includes(lid)) set.add(e.entity_id);
      });
      if (this._model && this._model.label === lid && this._model.nodes) {
        this._model.nodes.forEach((_n, k) => {
          if (EXACT_RE.test(k) && ((this._hass && this._hass.states[k]) || this._entMap.has(k))) set.add(k);
        });
      }
      return [...set].sort();
    },

    _repOpen(opt = {}) {
      this._closeMenu();
      this._rep = this._repState(opt);
      // (0.37.0) Replace is a page (/-/replace); what's picked is the page's, not the address's
      this._showPage({ page: 'replace', parts: [] });
    },
    _repState(opt = {}) {
      const curFn = this._model && this._data && this._data.ui.current ? this._data.ui.current : '';
      const rawFrom = String(opt.from || '').trim();
      const isDev = opt.mode === 'device' || rawFrom.startsWith('device:');
      const fromDev = isDev ? (rawFrom.startsWith('device:') ? rawFrom.slice(7) : rawFrom) : '';
      const fromEnt = !isDev ? rawFrom : '';
      const entExists = fromEnt && (!!(this._hass && this._hass.states[fromEnt]) || this._entMap.has(fromEnt));
      const devExists = fromDev && this._devMap.has(fromDev);
      const fnEnts = curFn ? this._repFnEntities(curFn) : [];
      return {
        mode: isDev ? 'device' : 'entity',
        scope: opt.scope === 'home' || !curFn ? 'home' : 'fn',
        fn: curFn,
        fromEnt,
        toEnt: '',
        fromPool: fnEnts.length && (!fromEnt || fnEnts.includes(fromEnt)) ? 'fn' : 'all',
        manualFrom: !!(fromEnt && !entExists),
        fromDev,
        toDev: '',
        manualDev: !!(fromDev && !devExists),
        devRows: [],
        broken: null,
        brokenKey: '',
        includeLabels: true,
        unlabelOld: false,
        plan: null,
        skip: new Set(),
        scanning: false,
        busy: false,
        err: '',
        seq: 0,
        _selLoading: false,
      };
    },
    // the page drawn: what _repOpen set up, or (arrived by its address) an empty one for the whole home or the
    // function under it; drawn again in place while it shows, so a pick or a ticked row stays as it is
    _repPage() {
      if (!this._rep) this._rep = this._repState({});
      if (this._rep.shown && this._$.page.querySelector('.repdlg')) { this._repDraw(); return; }
      this._rep.shown = true;
      this._repShow();
      this._repBrokenScan();
    },

    // 0.20.1: what's broken in the scope, listed first for the Old pick (Home Assistant's own picker can't list
    // entities that are gone): missing, deleted (known only by the registry ID an editor wrote), not loaded,
    // disabled, unavailable; in device mode, devices that are gone or disabled. Each with how often it's used, by what
    async _repBrokenScan() {
      const r = this._rep;
      if (!r) return;
      const key = r.scope + ':' + r.mode;
      if (r.brokenKey === key && r.broken) return;
      r.brokenKey = key;
      r.broken = null;
      const ids = r.scope === 'fn' && r.fn
        ? this._ents.filter((e) => (e.labels || []).includes(r.fn) && /^(automation|script)\./.test(e.entity_id)).map((e) => e.entity_id)
        : this._logicIds();
      const cfgs = await Promise.all(ids.map((id) => this._fetchConfig(id)));
      if (this._rep !== r || r.brokenKey !== key) return;
      const known = (x) => this._known(x), out = new Map(), regIds = new Set((this._ents || []).map((e) => e.id));
      ids.forEach((id, i) => {
        if (!cfgs[i]) return;
        analyze(cfgs[i], id.startsWith('script.'), known).refs.forEach((x) => {
          const ref = String(x.ref || '');
          let kind = null, k = ref;
          if (r.mode === 'device') {
            if (!ref.startsWith('device:')) return;
            k = ref.slice(7);
            const d = this._devMap.get(k);
            if (!d) kind = 'missing'; else if (d.disabled_by) kind = 'disabled';
          } else if (REGID_RE.test(ref)) {
            if (!regIds.has(ref)) kind = 'deleted';
          } else if (EXACT_RE.test(ref)) {
            const st = this._hass.states[ref], reg = this._entMap.get(ref);
            if (reg && reg.disabled_by) kind = 'disabled';
            else if (!st && !reg) kind = 'missing';
            else if (!st) kind = 'notloaded';
            else if (st.state === 'unavailable') kind = 'unavail';
          }
          if (!kind) return;
          const o = out.get(k) || { ref: k, kind, n: 0, by: [] };
          o.n += 1;
          const by = this._nameOf(id);
          if (!o.by.includes(by)) o.by.push(by);
          out.set(k, o);
        });
      });
      const rank = { missing: 0, deleted: 1, notloaded: 2, disabled: 3, unavail: 4 };
      r.broken = [...out.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || b.n - a.n || a.ref.localeCompare(b.ref));
      this._repDraw();
    },

    _repBrokenHtml() {
      const r = this._rep, list = r.broken || [];
      if (!list.length) return '';
      const words = { missing: T('rep_b_missing'), deleted: T('rep_b_deleted'), notloaded: T('rep_b_notloaded'), disabled: T('rep_b_disabled'), unavail: T('rep_b_unavail') };
      const cur = r.mode === 'device' ? r.fromDev : r.fromEnt;
      const name = (b) => {
        if (r.mode === 'device') { const d = this._devMap.get(b.ref); return d ? d.name_by_user || d.name || b.ref : T('rep_b_gone_dev'); }
        if (b.kind === 'deleted') return T('rep_b_deleted_name', { by: b.by[0] || '' });
        return this._entMap.has(b.ref) || this._hass.states[b.ref] ? this._nameOf(b.ref) : b.ref;
      };
      const rows = list.slice(0, 8).map((b) => row({
        key: 'rb-' + b.ref, act: 'rep-broken', data: { v: b.ref }, pressed: cur === b.ref, cls: 'repbrow',
        title: esc(name(b)),
        sub: esc((b.kind === 'deleted' || r.mode === 'device' ? T('rep_b_used_by', { by: b.by.slice(0, 2).join(', ') }) : (name(b) === b.ref ? '' : b.ref + ' · ') + b.by.slice(0, 2).join(', ')) + (b.by.length > 2 ? ' …' : '')),
        meta: tag(words[b.kind], b.kind === 'unavail' || b.kind === 'disabled' ? 'amber' : 'red') + `<span class="repuse">${esc(P('rep_b_places', b.n))}</span>`,
      })).join('');
      return `<div class="repbroken"><div class="replab">${T('rep_b_h')}</div>${rows}${list.length > 8 ? `<div class="hint">${esc(P('rep_b_more', list.length - 8))}</div>` : ''}</div>`;
    },

    _repClosed() {
      this._rep = null;
      this._clock.cancel('rep-scan');
    },

    _repMaps() {
      const r = this._rep;
      if (!r) return { entityMap: {}, regMap: {}, deviceMap: {}, unmappedEntities: new Set() };
      const entityMap = {}, regMap = {};
      const addRegPair = (oldId, newId) => {
        const oldReg = this._entMap && this._entMap.get(oldId), newReg = this._entMap && this._entMap.get(newId);
        if (oldReg && REGID_RE.test(oldReg.id) && newReg && REGID_RE.test(newReg.id) && oldReg.id !== newReg.id) {
          regMap[oldReg.id] = newReg.id;
        }
      };
      if (r.mode === 'entity') {
        const a = r.fromEnt.trim(), b = r.toEnt.trim();
        if (EXACT_RE.test(a) && EXACT_RE.test(b) && a !== b) {
          entityMap[a] = b;
          addRegPair(a, b);
        } else if (REGID_RE.test(a) && (EXACT_RE.test(b) || REGID_RE.test(b))) {
          const newReg = this._entMap && this._entMap.get(b);
          const target = (newReg && REGID_RE.test(newReg.id) && newReg.id) || b;
          if (a !== target) regMap[a] = target;
        }
        return { entityMap, regMap, deviceMap: {}, unmappedEntities: new Set() };
      }
      const a = r.fromDev.trim(), b = r.toDev.trim();
      const deviceMap = a && b && a !== b ? { [a]: b } : {};
      (r.devRows || []).forEach((dr) => {
        const oa = String(dr.oldId || '').trim(), nb = String(dr.newId || '').trim();
        if (EXACT_RE.test(oa) && EXACT_RE.test(nb) && oa !== nb) {
          entityMap[oa] = nb;
          addRegPair(oa, nb);
        } else if (REGID_RE.test(oa) && EXACT_RE.test(nb)) {
          // a deleted entity known only by its registry ID (0.20.1): its replacement's registry ID, as the editor writes
          const newReg = this._entMap && this._entMap.get(nb);
          const target = (newReg && REGID_RE.test(newReg.id) && newReg.id) || nb;
          if (oa !== target) regMap[oa] = target;
        }
      });
      const unmappedEntities = new Set();
      if (a && b && a !== b) {
        (this._ents || []).forEach((e) => {
          if (e.device_id === a && e.entity_id && !entityMap[e.entity_id]) {
            unmappedEntities.add(e.entity_id);
            if (REGID_RE.test(e.id)) unmappedEntities.add(e.id);
          }
        });
      }
      return { entityMap, regMap, deviceMap, unmappedEntities };
    },

    _repReady() {
      const { entityMap, regMap, deviceMap } = this._repMaps();
      return Object.keys(entityMap).length > 0 || Object.keys(regMap).length > 0 || Object.keys(deviceMap).length > 0;
    },

    _repSyncDevRows() {
      const r = this._rep;
      if (!r || r.mode !== 'device') return;
      if (!r.fromDev || !r.toDev || r.fromDev === r.toDev) { r.devRows = []; return; }
      const oldEnts = this._ents.filter((e) => e.device_id === r.fromDev);
      const newEnts = this._ents.filter((e) => e.device_id === r.toDev);
      r.devRows = suggestDeviceMapping(oldEnts, newEnts);
      if (!oldEnts.length) this._repGhostRows();
    },
    // 0.20.1: a device that's gone from Home Assistant (a dead one removed) has no entities to list, so the rows come
    // from what the configs hold next to its device_id (entity IDs, or registry IDs of deleted entities)
    async _repGhostRows() {
      const r = this._rep, from = r && r.fromDev, to = r && r.toDev;
      if (!r || !from || !to) return;
      const ids = this._logicIds(), cfgs = await Promise.all(ids.map((id) => this._fetchConfig(id)));
      if (this._rep !== r || r.fromDev !== from || r.toDev !== to) return;
      const newEnts = this._ents.filter((e) => e.device_id === to);
      r.devRows = ghostDeviceRefs(cfgs.filter(Boolean), from).map((g) => {
        const candidates = newEnts.filter((e) => !g.domain || e.entity_id.startsWith(g.domain + '.')).map((e) => ({ id: e.entity_id, name: this._nameOf(e.entity_id) }));
        return { oldId: g.ref, oldName: EXACT_RE.test(g.ref) ? g.ref : T('rep_ghost_ent', { dom: g.domain || '?' }), candidates, newId: candidates.length === 1 ? candidates[0].id : '', auto: true };
      });
      r.plan = null;
      this._repDraw();
      if (this._repReady()) this._clock.after('rep-scan', 150, () => this._repScan());
    },

    _repShow() {
      const r = this._rep, m = this._$.page;
      if (!r) return;
      m.innerHTML = leadKept(m, page({ phone: this._compact, help: 'replace', cls: 'repdlg', lead: T('rep_lead'),
        body: `<div class="repmode"></div><div class="repbody"></div><div class="aval" role="alert"></div>`,
        foot: dialogFoot({ cancel: false, primary: { act: 'rep-apply', text: T('rep_apply'), disabled: true }, reason: T('rep_why_pick') }),
      }));
      this._repDraw();
    },

    _repSlot(name, kind, val, label) {
      return `<div class="selbox repesel" data-key="rs-${esc(name)}" data-rep-sel="${esc(name)}" data-kind="${esc(kind)}" data-val="${esc(val || '')}" data-lbl="${esc(label)}"><input name="${esc(name)}" value="${esc(val || '')}" placeholder="${esc(label)}" aria-label="${esc(label)}"></div>`;
    },

    _repMountSelectors() {
      const r = this._rep, m = this._$.page;
      if (!r || !m.querySelector('.repdlg')) return;
      if (!m.querySelector('.repdlg .selbox.repesel[data-rep-sel]')) return;
      const sync = () => {
        if (this._rep !== r || !m.querySelector('.repdlg')) return;
        const fnEnts = r.fn ? this._repFnEntities(r.fn) : [];
        m.querySelectorAll('.repdlg .selbox.repesel[data-rep-sel]').forEach((box) => {
          const name = box.dataset.repSel, kind = box.dataset.kind, val = box.dataset.val || '', lbl = box.dataset.lbl || '';
          const useFn = kind === 'entity' && fnEnts.length > 0 && name === 'rep_from_ent' && r.fromPool === 'fn';
          const selector = kind === 'device' ? { device: {} } : (useFn ? { entity: { include_entities: fnEnts } } : { entity: {} });
          const sig = kind + ':' + (useFn ? fnEnts.join(',') : '*');
          let sel = box.firstElementChild && box.firstElementChild.tagName === 'HA-SELECTOR' ? box.firstElementChild : null;
          if (!sel || sel._repKind !== kind) {
            sel = document.createElement('ha-selector');
            sel._repKind = kind;
            sel._repSig = sig;
            sel.hass = this._hass;
            sel.selector = selector;
            sel.setAttribute('aria-label', lbl);
            sel.required = false;
            if (val) sel.value = val;
            sel.addEventListener('value-changed', (e) => {
              e.stopPropagation();
              const next = (e.detail && typeof e.detail.value === 'string') ? e.detail.value : '';
              sel.value = next || undefined;
              this._repPick(name, next);
            });
            box.innerHTML = '';
            box.appendChild(sel);
          } else {
            sel.hass = this._hass;
            if (sel._repSig !== sig) { sel._repSig = sig; sel.selector = selector; }
            if ((sel.value || '') !== val) sel.value = val || undefined;
          }
        });
      };
      if (customElements.get('ha-selector')) { sync(); return; }
      if (r._selLoading) return;
      r._selLoading = true;
      this._ensureSelector().then((ok) => { r._selLoading = false; if (ok) sync(); });
    },

    _repPick(name, val) {
      const r = this._rep;
      if (!r) return;
      const v = String(val || '').trim();
      if (name === 'rep_from_ent') r.fromEnt = v;
      else if (name === 'rep_to_ent') r.toEnt = v;
      else if (name === 'rep_from_dev') { r.fromDev = v; this._repSyncDevRows(); }
      else if (name === 'rep_to_dev') { r.toDev = v; this._repSyncDevRows(); }
      else return;
      r.plan = null;
      r.skip.clear();
      r.err = '';
      this._repDraw();
      if (this._repReady()) this._clock.after('rep-scan', 250, () => this._repScan());
    },

    _repInput(t) {
      const r = this._rep;
      if (!r || !t || !t.name || !t.name.startsWith('rep_')) return false;
      if (['rep_from_ent', 'rep_to_ent', 'rep_from_dev', 'rep_to_dev'].includes(t.name)) {
        this._repPick(t.name, t.value);
        return true;
      }
      return false;
    },

    _repChange(t) {
      const r = this._rep;
      if (!r || !t || !t.name || !t.name.startsWith('rep_')) return false;
      if (t.name === 'rep_inc_labels') { r.includeLabels = t.checked; this._repDraw(); return true; }
      if (t.name === 'rep_unlabel_old') { r.unlabelOld = t.checked; this._repDraw(); return true; }
      if (/^rep_map_\d+$/.test(t.name)) {
        const idx = +t.name.slice(8);
        if (r.devRows[idx]) {
          r.devRows[idx].newId = t.value;
          r.devRows[idx].auto = false;
          r.plan = null;
          r.skip.clear();
          this._repDraw();
          if (this._repReady()) this._clock.after('rep-scan', 200, () => this._repScan());
        }
        return true;
      }
      if (t.name === 'rep_item_chk') {
        const key = t.value;
        // (0.37.3) ticked again: every place, as at first
        if (t.checked) { r.skip.delete(key); if (r.plan) r.plan.only.delete(key); } else r.skip.add(key);
        this._repDraw();
        return true;
      }
      if (t.name === 'rep_place' && r.pick) {
        const got = r.pick.get(t.dataset.id);
        if (got) { if (t.checked) got.add(t.dataset.at); else got.delete(t.dataset.at); }
        this._repPlacesDraw();
        return true;
      }
      return this._repInput(t);
    },

    _repAct(a, el) {
      const r = this._rep;
      if (!r) return;
      if (a === 'mode') {
        const m = el.dataset.v === 'device' ? 'device' : 'entity';
        if (r.mode !== m) { r.mode = m; r.plan = null; r.skip.clear(); r.err = ''; this._repSyncDevRows(); this._repDraw(); this._repBrokenScan(); }
        return;
      }
      if (a === 'scope') {
        const sc = el.dataset.v === 'home' ? 'home' : 'fn';
        if (sc === 'fn' && !r.fn) return;
        if (r.scope !== sc) { r.scope = sc; r.plan = null; r.skip.clear(); r.err = ''; this._repDraw(); this._repBrokenScan(); if (this._repReady()) this._repScan(); }
        return;
      }
      if (a === 'broken' || a === 'sugg') {
        const v = String(el.dataset.v || '');
        if (a === 'sugg') { r.toEnt = v; }
        else if (r.mode === 'device') { r.fromDev = v; r.manualDev = !this._devMap.has(v); r.devRows = []; this._repSyncDevRows(); }
        else { r.fromEnt = v; r.manualFrom = !(this._hass.states[v] || this._entMap.has(v)); }
        r.plan = null; r.skip.clear(); r.err = '';
        this._repDraw();
        if (this._repReady()) this._clock.after('rep-scan', 150, () => this._repScan());
        return;
      }
      if (a === 'manual') {
        if (r.mode === 'device') r.manualDev = !r.manualDev; else r.manualFrom = !r.manualFrom;
        this._repDraw();
        const i = this._$.page.querySelector(r.mode === 'device' ? 'input[name="rep_from_dev"]' : 'input[name="rep_from_ent"]');
        if (i) i.focus();
        return;
      }
      if (a === 'pool') {
        const v = el.dataset.v === 'fn' ? 'fn' : 'all';
        if (v === 'fn' && !this._repFnEntities(r.fn).length) return;
        if (r.fromPool !== v) { r.fromPool = v; this._repDraw(); }
      }
    },

    // The dialog in the order of the job (0.21.0): what's being replaced (what's broken first), what replaces it, where,
    // then what changes. It looks as soon as both are picked; nothing changes until Replace is pressed.
    _repDraw() {
      const r = this._rep, m = this._$.page;
      if (!r || !m.querySelector('.repdlg')) return;
      this._put(m.querySelector('.repmode'), seg({ act: 'rep-mode', value: r.mode, label: T('rep_mode_a'), options: [['entity', T('rep_mode_entity')], ['device', T('rep_mode_device')]] }));

      const typeBtn = (on, text) => btn({ kind: 'text', act: 'rep-manual', text: on ? T('rep_manual_back') : text, cls: 'repmanual' });
      let what = '', withHtml = '';
      if (r.mode === 'entity') {
        const fnEnts = r.fn ? this._repFnEntities(r.fn) : [];
        const pool = fnEnts.length && !r.manualFrom ? seg({ act: 'rep-pool', data: { which: 'from' }, value: r.fromPool, label: T('rep_pool_a'), options: [['fn', T('rep_pool_fn', { fn: esc(this._fnName(r.fn)) })], ['all', T('rep_pool_all')]] }) : '';
        const fromBox = r.manualFrom
          ? field({ label: T('rep_from_id'), control: `<input name="rep_from_ent" value="${esc(r.fromEnt)}" placeholder="sensor.kitchen_temperature" spellcheck="false">` })
          : field({ label: T('rep_from_ent'), control: this._repSlot('rep_from_ent', 'entity', r.fromEnt, T('rep_from_ent')) });
        what = this._repBrokenHtml() + `<div class="reppick">${fromBox}<div class="reppickx">${pool}${typeBtn(r.manualFrom, T('rep_manual_id'))}</div></div>`;
        const gone = r.fromEnt && (!(this._hass.states[r.fromEnt] || this._entMap.has(r.fromEnt)) || (r.broken || []).some((b) => b.ref === r.fromEnt));
        const sugg = gone && !r.toEnt ? suggestReplacements(r.fromEnt, this._ents.filter((e) => !e.disabled_by && this._hass.states[e.entity_id])) : [];
        const suggHtml = sugg.length ? `<div class="repsugg"><span class="replab">${T('rep_sugg')}</span>${sugg.map((id) => btn({ kind: 'secondary', act: 'rep-sugg', data: { v: id }, title: id, text: this._nameOf(id), cls: 'repsuggb' })).join('')}</div>` : '';
        const diffDom = EXACT_RE.test(r.fromEnt) && EXACT_RE.test(r.toEnt) && r.fromEnt.split('.')[0] !== r.toEnt.split('.')[0];
        withHtml = suggHtml + field({ label: T('rep_to_ent'), control: this._repSlot('rep_to_ent', 'entity', r.toEnt, T('rep_to_ent')) })
          + (diffDom ? `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('rep_diff_dom', { from: esc(r.fromEnt.split('.')[0]), to: esc(r.toEnt.split('.')[0]) })}</span></div>` : '');
      } else {
        const fromBox = r.manualDev
          ? field({ label: T('rep_from_dev_id'), control: `<input name="rep_from_dev" value="${esc(r.fromDev)}" placeholder="9f3c0a8e1d2b4c5f" spellcheck="false">`, hint: r.fromDev && !this._devMap.has(r.fromDev) ? T('rep_dev_missing_note') : '' })
          : field({ label: T('rep_from_dev'), control: this._repSlot('rep_from_dev', 'device', r.fromDev, T('rep_from_dev')) });
        what = this._repBrokenHtml() + `<div class="reppick">${fromBox}<div class="reppickx">${typeBtn(r.manualDev, T('rep_manual_dev'))}</div></div>`;
        let mapHtml = '';
        if (r.fromDev && r.toDev && r.fromDev !== r.toDev) {
          mapHtml = r.devRows.length
            ? section({ title: T('rep_dev_map_h'), body: r.devRows.map((d, i) => row({
              key: 'dm' + i, cls: 'repmaprow', title: esc(d.oldName), sub: esc(d.oldId),
              meta: `<ha-icon icon="mdi:arrow-right"></ha-icon><select name="rep_map_${i}" aria-label="${esc(T('rep_map_a', { old: d.oldId }))}"><option value="">${T('rep_map_skip')}</option>${d.candidates.map((c) => `<option value="${esc(c.id)}"${d.newId === c.id ? ' selected' : ''}>${esc(c.name)} (${esc(c.id)})</option>`).join('')}</select>`,
            })).join('') })
            : `<p class="hint">${T('rep_dev_only_id')}</p>`;
        }
        withHtml = field({ label: T('rep_to_dev'), control: this._repSlot('rep_to_dev', 'device', r.toDev, T('rep_to_dev')) }) + mapHtml;
      }
      const where = seg({ act: 'rep-scope', value: r.scope, label: T('rep_scope'), options: (r.fn ? [['fn', T('rep_scope_fn', { fn: esc(this._fnName(r.fn)) })]] : []).concat([['home', T('rep_scope_home')]]) });

      this._put(m.querySelector('.repbody'), section({ key: 's-what', title: T('rep_s_what'), body: what })
        + section({ key: 's-with', title: T('rep_s_with'), body: withHtml })
        + section({ key: 's-where', title: T('rep_scope'), body: where })
        + (this._repReady() ? section({ key: 's-review', title: T('rep_s_review'), body: this._repPlanHtml() }) : ''));
      this._repMountSelectors();

      // the one primary: Replace in N places, off with its reason until there's something to replace
      const go = m.querySelector('[data-act="rep-apply"]'), why = m.querySelector('#fbdlgwhy'), count = this._repSelectedCount();
      const reason = r.busy ? T('rep_why_busy') : r.scanning ? T('rep_scanning') : !this._repReady() ? T('rep_why_pick')
          : !r.plan ? T('rep_scanning') : !count ? (r.plan.items.length ? T('rep_why_none_ticked') : T('rep_none_found')) : '';
      if (go) {
        go.disabled = !!reason;
        go.querySelector('span').textContent = count ? P('rep_apply_n', count) : T('rep_apply');
      }
      if (why) why.textContent = reason;
      const errEl = m.querySelector('.aval');
      if (errEl) errEl.textContent = r.err || '';
    },

    _repSelectedCount() {
      const r = this._rep, p = r && r.plan;
      if (!p) return 0;
      const items = p.items.filter((x) => !r.skip.has(x.id)).length, part = this._repInPart();
      const labelN = r.includeLabels ? p.labels.filter((x) => x.addNew || (r.unlabelOld && !part && x.delOld)).length : 0;
      const extra = (part ? 0 : p.layouts.length + p.checks.length) + labelN;
      return items + extra;
    },
    // (0.37.3) replaced in part: an item left out, or a place in one. The old one is still used then, so the board's
    // layouts and checks keep it, and its label stays on the functions
    _repInPart() {
      const r = this._rep, p = r && r.plan;
      return !!p && (p.items.some((x) => r.skip.has(x.id)) || p.only.size > 0);
    },
    // an item's new config for the places chosen (all of them: the one the scan made)
    _repAfter(it) { return this._repAfterRes(it).config; },
    // (0.37.1, a review: R9) ... with what the choice makes of it: some places only can make two keys one (a scene's
    // two entities, one renamed to the other, their values no longer alike), which every place didn't. → { config,
    // conflicts: [key] }
    _repAfterRes(it) {
      const p = this._rep.plan, only = p.only.get(it.id);
      if (!only) return { config: it.after, conflicts: [] };
      const res = replaceInConfig(it.before, p.maps.em, p.maps.dm, Object.assign({}, p.maps.opts, { only }));
      return { config: res.config, conflicts: [...new Set((res.conflicts || []).map((c) => c.key))] };
    },
    // the items whose places chosen make two keys one: their names and the keys, in words; '' when there are none
    _repClashSaid() {
      const r = this._rep, p = r && r.plan;
      if (!p) return '';
      const bad = p.items.filter((it) => !r.skip.has(it.id)).map((it) => [it, this._repAfterRes(it).conflicts]).filter(([, c]) => c.length);
      return bad.length ? T('rep_pl_clash', { list: bad.map(([it, c]) => `${it.name} (${c.join(', ')})`).join('; ') }) : '';
    },

    _repPlanHtml() {
      const r = this._rep;
      if (r.scanning) return `<p class="muted">${T('rep_scanning')}</p>`;
      if (!r.plan) return `<p class="muted">${T('rep_why_pick')}</p>`;
      const p = r.plan;
      const labelN = r.includeLabels ? p.labels.filter((x) => x.addNew || (r.unlabelOld && x.delOld)).length : 0;
      const autoN = p.items.length, boardN = p.layouts.length + p.checks.length + labelN;
      if (!autoN && !boardN && !p.manual.length && !p.labels.length) return `<p class="muted">${T('rep_none_found')}</p>`;
      const kindLbl = (k) => ({ automation: T('automation'), script: T('script'), scene: T('rep_k_scene'), template_helper: T('rep_k_tpl'), helper: T('rep_k_helper'), dashboard: T('rep_k_dash'), nodered: T('node_red'), check: T('rep_k_check') }[k] || k);
      const pair = r.mode === 'entity' ? `<p class="reppair"><code>${esc(r.fromEnt)}</code> <ha-icon icon="mdi:arrow-right"></ha-icon> <code>${esc(r.toEnt)}</code></p>` : '';
      const part = this._repInPart();
      const items = p.items.map((it) => {
        const only = p.only.get(it.id), n = (it.hits || []).length;
        return row({
          key: 'ri-' + it.id, label: true,
          lead: `<input type="checkbox" name="rep_item_chk" value="${esc(it.id)}"${r.skip.has(it.id) ? '' : ' checked'}>`,
          title: esc(it.name),
          sub: esc(`${it.id} · ${only ? T('rep_places_of', { k: only.size, n }) : P('rep_hits_n', it.entityHits + it.deviceHits)}${it.places.length ? ' (' + it.places.join(', ') + ')' : ''} · ${it.fns.length ? it.fns.map((l) => this._fnName(l)).join(', ') : T('rep_unlabeled')}`),
          meta: tag(esc(kindLbl(it.kind))),
        });
      }).join('');
      const boardNotes = [];
      if (labelN) boardNotes.push(P('rep_board_labels', labelN));
      if (p.layouts.length && !part) boardNotes.push(P('rep_board_layouts', p.layouts.length));
      if (p.checks.length && !part) boardNotes.push(P('rep_board_checks', p.checks.length));
      if (part && (p.layouts.length || p.checks.length)) boardNotes.push(T('rep_board_kept_part'));
      const labelOpts = p.labels.length ? `<label class="chk"><input type="checkbox" name="rep_inc_labels"${r.includeLabels ? ' checked' : ''}><span>${T('rep_opt_label')}</span></label>`
        + `<label class="chk"><input type="checkbox" name="rep_unlabel_old"${r.unlabelOld && !part ? ' checked' : ''}${r.includeLabels && !part ? '' : ' disabled'}><span>${T('rep_opt_unlabel')}</span></label>`
        + (part ? `<p class="hint">${T('rep_unlabel_part')}</p>` : '') : '';
      // (0.37.3) every place is changed (the default); Choose places opens the list of them, to leave some naming the old one
      const placesBtn = items ? `<div class="repplacesb">${btn({ kind: 'text', act: 'rep-places', icon: 'mdi:format-list-checks', text: T('rep_places_b') })}<span class="hint">${part ? esc(T('rep_inpart_note')) : esc(T('rep_places_all'))}</span></div>` : '';
      const manual = p.manual.map((it) => row({
        key: 'rm-' + it.id, cls: 'repman', title: esc(it.name),
        sub: esc(`${it.id}${it.hits ? ' · ' + P('rep_hits_n', it.hits) : ''} · ${{ nodered: T('rep_man_nr'), dashboard: T('rep_man_dash'), unread: T('rep_man_unread'), check_clash: T('rep_man_check', { key: (it.conflicts || []).join(', ') }), setting: T('rep_man_setting'), conflict: T('rep_man_conflict', { key: (it.conflicts || []).join(', ') }) }[it.reason] || T('rep_man_yaml')}`),
        meta: tag(esc(kindLbl(it.kind))),
      })).join('');
      const out = p.outside || [];
      const outNote = out.length ? `<div class="dwarn repout" role="note"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${esc(P('rep_outside', out.length, { fn: this._fnName(r.fn), list: out.slice(0, 4).map((id) => this._nameOf(id)).join(', ') + (out.length > 4 ? ', …' : '') }))}</p>${btn({ kind: 'text', act: 'rep-scope-home', text: T('rep_outside_go') })}</div></div>` : '';
      return `<div class="repprev">${pair}<p class="repsum">${esc(P('rep_sum_auto', autoN + boardN))}${p.manual.length ? ' · ' + esc(P('rep_sum_manual', p.manual.length)) : ''}</p>${outNote}`
        + this._snapFreshNote()
        + (items ? `<div class="repsec"><div class="replab">${T('rep_sec_auto')}</div><p class="vnote">${T('rep_text_note')}</p>${placesBtn}${items}</div>` : '')
        + (boardNotes.length || labelOpts ? `<div class="repsec"><div class="replab">${T('rep_sec_board')}</div>${boardNotes.length ? `<p class="hint">${esc(boardNotes.join(' · '))}</p>` : ''}${labelOpts}</div>` : '')
        + (manual ? `<div class="repsec"><div class="replab">${T('rep_sec_manual')}</div><p class="hint">${T('rep_manual_note')}</p>${manual}</div>` : '')
        + '</div>';
    },

    // ---- (0.37.3) Choose places: every place each item uses what's being replaced, ticked (the default); one left
    // unticked keeps naming the old one. A dialog over the page; Done takes the choice into the review, Cancel leaves it
    _repPlacesOpen() {
      const r = this._rep, p = r && r.plan;
      if (!p || !p.items.length) return;
      r.pick = new Map(p.items.map((it) => [it.id, new Set(r.skip.has(it.id) ? [] : p.only.get(it.id) || (it.hits || []).map((h) => h.at))]));
      this._$.modal.hidden = false;
      this._repPlacesDraw(true);
    },
    _repPlacesDraw(first) {
      const r = this._rep, p = r && r.plan, m = this._$.modal;
      if (!p || !r.pick) return;
      const dv = r.mode === 'device' && this._devMap.get(r.fromDev), from = r.mode === 'device' ? (dv && (dv.name_by_user || dv.name)) || r.fromDev : r.fromEnt;
      const n = [...r.pick.values()].reduce((t, x) => t + x.size, 0), all = p.items.reduce((t, it) => t + (it.hits || []).length, 0);
      const body = p.items.map((it) => section({ key: 'rp-' + it.id, title: html`${it.name}`,
        body: (it.hits || []).map((h, i) => { const w = this._repPlaceWords(it, h); return row({ key: 'rp-' + it.id + '-' + i, label: true, cls: 'repplace',
          lead: `<input type="checkbox" name="rep_place" data-id="${esc(it.id)}" data-at="${esc(h.at)}"${r.pick.get(it.id).has(h.at) ? ' checked' : ''}>`, title: html`${w.what}`, sub: html`${w.where}` }); }).join('') })).join('');
      const html0 = dialog({ cls: 'repplaces', wide: true, icon: 'mdi:format-list-checks', help: 'replace#choosing-places', title: esc(T('rep_pl_title')), lead: esc(T('rep_pl_lead', { from })),
        body: body + `<p class="dval" role="status">${esc(T('rep_pl_count', { k: n, n: all }))}</p>`,
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'rep-pl-all', text: T('rep_pl_all') }), btn({ kind: 'text', act: 'rep-pl-none', text: T('rep_pl_none') })], primary: { act: 'rep-pl-done', text: T('rep_pl_done') } }) });
      if (first) m.innerHTML = html0; else this._put(m, html0);
    },
    // a place in words: the step it is in (a trigger, a condition or an action, as Versions says it) and what of it
    _repPlaceWords(it, h) {
      const tr = [(n) => T('rep_pl_trigger', { n }), trigSummary], co = [(n) => T('rep_pl_condition', { n }), condSummary], ac = [(n) => T('rep_pl_action', { n }), actSummary];
      const SEC = { triggers: tr, trigger: tr, conditions: co, condition: co, actions: ac, action: ac, sequence: ac };
      const path = h.path || [], c = it.before || {}, sec = (it.kind === 'automation' || it.kind === 'script') && SEC[path[0]];
      let where = '';
      if (sec) {
        const list = c[path[0]], i = typeof path[1] === 'number' ? path[1] : 0, step = Array.isArray(list) ? list[i] : list;
        let say = '';
        try { say = step && typeof step === 'object' ? sec[1](step, (x) => this._nameOf(x)) : ''; } catch (e) { say = ''; }
        where = sec[0](i + 1) + (say ? ': ' + say : '');
      } else where = path.filter((x) => typeof x === 'string').join(' › ');
      const key = path.slice().reverse().find((x) => typeof x === 'string') || '';
      const what = h.kind === 'device' ? T('rep_pl_k_device') : h.kind === 'key' ? T('rep_pl_k_key') : key === 'entity_id' ? T('rep_pl_k_entity') : T('rep_pl_k_field', { key });
      return { what, where };
    },
    _repPlacesAll(on) {
      const r = this._rep, p = r && r.plan;
      if (!p || !r.pick) return;
      p.items.forEach((it) => r.pick.set(it.id, new Set(on ? (it.hits || []).map((h) => h.at) : [])));
      this._repPlacesDraw();
    },
    _repPlacesDone() {
      const r = this._rep, p = r && r.plan;
      if (!p || !r.pick) return;
      const was = { skip: new Set(r.skip), only: new Map(p.only) };
      p.items.forEach((it) => {
        const got = r.pick.get(it.id) || new Set(), n = (it.hits || []).length;
        // none: the item is left out; all: the default (every place); some: in part
        if (!got.size) { r.skip.add(it.id); p.only.delete(it.id); } else { r.skip.delete(it.id); if (got.size >= n) p.only.delete(it.id); else p.only.set(it.id, got); }
      });
      // (0.37.1, a review: R9) a choice that makes two keys one isn't taken: the dialog stays, and says which
      const clash = this._repClashSaid();
      if (clash) {
        r.skip = was.skip; p.only = was.only;
        const v = this._$.modal.querySelector('.repplaces .dval');
        if (v) v.textContent = clash;
        return;
      }
      r.pick = null;
      this._closeModal();
      this._repDraw();
      const b = this._$.page.querySelector('[data-act="rep-places"]');
      if (b) b.focus();
    },

    // (0.22.0: through the write gateway's flow driver, as Template Studio's)
    async _repReadTplOptions(entryId) {
      const r = await this._w.flowRead(entryId, { optional: 'a template helper whose options flow cannot be read is flagged as manual', fallback: null });
      return r ? { schema: r.schema, values: r.values } : null;
    },

    async _repScan() {
      const r = this._rep;
      if (!r || !this._repReady()) return;
      this._clock.cancel('rep-scan');
      const seq = ++r.seq;
      const live = () => this._rep === r && seq === r.seq;
      r.scanning = true;
      r.err = '';
      this._repDraw();
      try {
        const { entityMap, regMap, deviceMap, unmappedEntities } = this._repMaps();
        const cfgEntityMap = Object.assign({}, entityMap, regMap);
        const cfgOpts = { unmappedEntities };
        const fnLabels = r.scope === 'fn' && r.fn ? [r.fn] : (this._data.functions || []).slice();
        const fnSet = new Set(this._data.functions || []);
        const fnsOf = (k) => {
          const e = this._entMap.get(k);
          return ((e && e.labels) || []).filter((l) => fnSet.has(l));
        };

        // 1. Automations & scripts in scope
        const logicIds = r.scope === 'fn' && r.fn
          ? this._ents.filter((e) => (e.labels || []).includes(r.fn) && /^(automation|script)\./.test(e.entity_id)).map((e) => e.entity_id)
          : this._logicIds();
        const cfgs = await Promise.all(logicIds.map((id) => this._fetchConfig(id)));
        if (!live()) return;

        const items = [], manual = [];
        // (0.37.1) a read that failed is said as that, never taken for "doesn't use it" or "set up in YAML": what
        // couldn't be looked at may use what is being replaced, and is listed to look at by hand
        const strict = (run) => run({ optional: 'told apart here: not there, or not read' }).then((v) => ({ v }), (e) => (isNotFound(e) || (e && e.code === 'config_not_found') ? { v: null } : { failed: true }));
        const unread = (kind, id, name) => manual.push({ kind, id, name: name || this._nameOf(id), hits: 0, places: [], reason: 'unread' });
        for (let i = 0; i < logicIds.length; i++) {
          const id = logicIds[i], cfg = cfgs[i];
          // (one that is loaded always has a config to read: none means the read failed)
          if (!cfg) { if (this._hass.states[id]) unread(id.startsWith('script.') ? 'script' : 'automation', id); continue; }
          const res = replaceInConfig(cfg, cfgEntityMap, deviceMap, cfgOpts);
          if (!res.changed) continue;
          const dom = id.startsWith('script.') ? 'script' : 'automation';
          const ent = this._entMap.get(id);
          const cfgId = dom === 'script' ? ((ent && ent.unique_id) || id.slice(7)) : cfg.id;
          const got = cfgId ? await strict((o) => this._api('GET', `config/${dom}/config/${encodeURIComponent(cfgId)}`, undefined, o)) : { v: null };
          if (!live()) return;
          if (got.failed) { unread(dom, id); continue; }
          const probe = got.v;
          if (probe && typeof probe === 'object') {
            const pRes = replaceInConfig(probe, cfgEntityMap, deviceMap, cfgOpts);
            // (0.36.3, D06) two keys made one with different values: not written, listed to change by hand
            if (pRes.conflicts && pRes.conflicts.length) {
              manual.push({ kind: dom, id, name: this._nameOf(id), hits: pRes.entityHits + pRes.deviceHits, places: pRes.places, reason: 'conflict', conflicts: [...new Set(pRes.conflicts.map((c) => c.key))] });
            } else if (pRes.changed) {
              items.push({ kind: dom, id, cfgId, name: this._nameOf(id), before: probe, after: pRes.config, entityHits: pRes.entityHits, deviceHits: pRes.deviceHits, places: pRes.places, hits: pRes.hits, fns: fnsOf(id) });
            } else {
              manual.push({ kind: dom, id, name: this._nameOf(id), hits: res.entityHits + res.deviceHits, places: res.places, reason: 'yaml' });
            }
          } else {
            manual.push({ kind: dom, id, name: this._nameOf(id), hits: res.entityHits + res.deviceHits, places: res.places, reason: 'yaml' });
          }
        }

        // 1b. 0.20.1: scenes made in the editor (their config, as automations'); YAML scenes by what they set
        const sceneIds = Object.keys(this._hass.states).filter((k) => k.startsWith('scene.') && (r.scope === 'home' || (r.fn && ((this._entMap.get(k) || {}).labels || []).includes(r.fn))));
        for (const id of sceneIds) {
          const st = this._hass.states[id], sid = st && st.attributes && st.attributes.id;
          // (0.37.1, a third review: 29) not there (set up in YAML) is told apart from a read that failed: that one is
          // listed as not read, never taken for YAML or passed over
          const sg = sid != null ? await strict((o) => this._api('GET', `config/scene/config/${encodeURIComponent(sid)}`, undefined, o)) : { v: null };
          if (!live()) return;
          if (sg.failed) { unread('scene', id); continue; }
          const probe = sg.v;
          if (probe && typeof probe === 'object') {
            const res = replaceInConfig(probe, cfgEntityMap, deviceMap, cfgOpts);
            if (res.conflicts && res.conflicts.length) manual.push({ kind: 'scene', id, name: this._nameOf(id), hits: res.entityHits + res.deviceHits, places: res.places, reason: 'conflict', conflicts: [...new Set(res.conflicts.map((c) => c.key))] });
            else if (res.changed) items.push({ kind: 'scene', id, cfgId: String(sid), name: this._nameOf(id), before: probe, after: res.config, entityHits: res.entityHits, deviceHits: res.deviceHits, places: res.places, hits: res.hits, fns: fnsOf(id) });
          } else {
            const hits = ((st && st.attributes && st.attributes.entity_id) || []).filter((x) => entityMap[x]).length;
            if (hits) manual.push({ kind: 'scene', id, name: this._nameOf(id), hits, places: [], reason: 'yaml' });
          }
        }

        // 2. Helpers in scope set up in Settings (template, group, min/max, threshold, utility meter, ...: through
        // their options flow, 0.20.1 for all but template), YAML ones flagged by what they read
        const hlpEnts = this._ents.filter((e) => REP_HELPERS.has(e.platform) && (r.scope === 'home' || (r.fn && (e.labels || []).includes(r.fn))));
        if (hlpEnts.length && (Object.keys(cfgEntityMap).length || Object.keys(deviceMap).length)) {
          // (0.37.1) every helper's sources, 500 at a time (the command's limit): only the first 500 were asked, so
          // a helper past them that read the old entity was missed. One the integration couldn't look into, or in a
          // part that couldn't be read, is listed to look at by hand
          const sources = {}, notRead = new Set(), seenEntry = new Set();
          if (this._storeMode === 'shared') {
            const all = hlpEnts.map((e) => e.entity_id);
            for (let i = 0; i < all.length; i += 500) {
              const part = all.slice(i, i + 500);
              const res = await this._ws({ type: 'functions_board/sources', entity_ids: part, include_templates: true }, { optional: 'a part that can\'t be read is listed by hand', fallback: null });
              if (!live()) return;
              if (!res || !res.sources || typeof res.sources !== 'object') { part.forEach((x) => notRead.add(x)); continue; }
              Object.assign(sources, res.sources);
              (Array.isArray(res.unread) ? res.unread : []).forEach((x) => notRead.add(x));
            }
          }
          for (const ent of hlpEnts) {
            const id = ent.entity_id, info = sources[id], tpls = info && info.templates, isTpl = ent.platform === 'template';
            const probe = tpls ? replaceInConfig(tpls, cfgEntityMap, deviceMap, cfgOpts) : null;
            const reads = ((info && info.entities) || []).filter((x) => entityMap[x] || cfgEntityMap[x]);
            const kind = isTpl ? 'template_helper' : 'helper';
            if (ent.config_entry_id) {
              if (seenEntry.has(ent.config_entry_id)) continue;  // (one entry, several entities: a utility meter)
              seenEntry.add(ent.config_entry_id);
              // Fast-skip only pure state/attribute template domains when no deviceMap is active (never action-bearing domains!)
              if (isTpl && tpls && !probe.changed && !Object.keys(deviceMap).length && /^(sensor|binary_sensor|weather|image|event)\./.test(id)) continue;
              const opts = await this._repReadTplOptions(ent.config_entry_id);
              if (!live()) return;
              const res = opts ? replaceInConfig(opts.values, cfgEntityMap, deviceMap, cfgOpts) : null;
              if (res && res.conflicts && res.conflicts.length) {
                manual.push({ kind, id, name: this._nameOf(id), hits: res.entityHits + res.deviceHits, places: res.places, reason: 'conflict', conflicts: [...new Set(res.conflicts.map((c) => c.key))] });
              } else if (res && res.changed) {
                items.push({ kind, id, entryId: ent.config_entry_id, name: this._nameOf(id), before: opts.values, after: res.config, entityHits: res.entityHits, deviceHits: res.deviceHits, places: res.places, hits: res.hits, fns: fnsOf(id) });
              } else if ((probe && probe.changed) || reads.length) {
                // read from a setting its options don't offer (Home Assistant only lets it be set up anew)
                manual.push({ kind, id, name: this._nameOf(id), hits: probe && probe.changed ? probe.entityHits + probe.deviceHits : reads.length, places: probe && probe.changed ? probe.places : [], reason: opts ? 'setting' : 'yaml' });
              } else if (!opts) unread(kind, id);  // (its settings couldn't be read: whether it uses this isn't known)
            } else if ((probe && probe.changed) || reads.length) {
              manual.push({ kind, id, name: this._nameOf(id), hits: probe && probe.changed ? probe.entityHits + probe.deviceHits : reads.length, places: probe && probe.changed ? probe.places : [], reason: 'yaml' });
            } else if (notRead.has(id)) unread(kind, id);
          }
        }

        // 3. Node-RED flows (read-only notice when loaded). (0.37.1b5) Read now with the board's switch on, as Home health
        // reads them: opened from Home, with no function opened yet, there were none to look through
        const nr = this._data.ui.nodered === true ? await this._nodered() : this._nrState();
        if (!live()) return;
        const oldSet = new Set(Object.keys(entityMap));
        const fnMembers = r.scope === 'fn' && r.fn
          ? new Set((this._ents || []).filter((e) => (e.labels || []).includes(r.fn) || (e.device_id && ((this._devMap.get(e.device_id) || {}).labels || []).includes(r.fn))).map((e) => e.entity_id))
          : null;
        ((nr && nr.groups) || []).forEach((g) => {
          const allRefs = [].concat(g.trig || [], g.read || [], g.change || [], g.calls || []);
          if (fnMembers && !allRefs.some((x) => fnMembers.has(x))) return;
          const hits = allRefs.filter((x) => oldSet.has(x)).length;
          if (hits) manual.push({ kind: 'nodered', id: 'nr:' + (g.id || g.name), name: g.name + (g.tabLabel ? ' (' + g.tabLabel + ')' : ''), hits, places: [], reason: 'nodered' });
        });

        // 3b. 0.20.1: dashboards, read only: cards that name it are listed to change by hand (the board never writes them)
        // (0.37.1, a third review: 29) a list of dashboards that couldn't be read is said (the others couldn't be looked
        // through); the default one still is
        const dl = await strict((o) => this._ws({ type: 'lovelace/dashboards/list' }, o));
        if (!live()) return;
        if (dl.failed) unread('dashboard', 'dash:list', T('rep_dash_list'));
        const dashes = dl.v;
        const devIds = Object.keys(deviceMap);
        for (const d of [{ url_path: null, title: T('rep_dash_default') }].concat(Array.isArray(dashes) ? dashes : [])) {
          const dg = await strict((o) => this._ws({ type: 'lovelace/config', url_path: d.url_path }, o));
          if (!live()) return;
          if (dg.failed) { unread('dashboard', 'dash:' + (d.url_path || 'default'), d.title || d.url_path || T('rep_dash_default')); continue; }
          const cfg = dg.v;
          if (!cfg || typeof cfg !== 'object') continue;
          const txt = JSON.stringify(cfg), n = replaceInText(txt, entityMap).count + devIds.reduce((t, x) => t + txt.split(x).length - 1, 0);
          if (n) manual.push({ kind: 'dashboard', id: 'dash:' + (d.url_path || 'default'), name: d.title || d.url_path || T('rep_dash_default'), hits: n, places: [], reason: 'dashboard' });
        }

        // 4. Function labels, board layouts & saved checks
        const layouts = [], checks = [], labels = [];
        const pairKeys = Object.entries(entityMap).concat(Object.entries(deviceMap).map(([o, n]) => ['device:' + o, 'device:' + n]));
        fnLabels.forEach((lid) => {
          const layBefore = this._liveLayout(lid);
          const layRes = replaceInLayout(layBefore, entityMap, deviceMap);
          if (layRes.changed) layouts.push({ label: lid, before: JSON.parse(JSON.stringify(layBefore)), after: layRes.layout });

          const chkBefore = this._checksAll(lid);
          const chkRes = replaceInChecks(chkBefore, entityMap, deviceMap);
          if (chkRes.changed) checks.push({ label: lid, before: JSON.parse(JSON.stringify(chkBefore)), after: chkRes.checks });
          // (0.37.2, N17) a check that holds both: left as it is, to record again (listed by hand)
          (chkRes.conflicts || []).forEach((x) => manual.push({ kind: 'check', id: 'chk:' + lid + ':' + x.id, name: x.name || x.id, hits: 0, places: [], reason: 'check_clash', conflicts: x.keys }));

          pairKeys.forEach(([oldKey, newKey]) => {
            const hasOld = oldKey.startsWith('device:')
              ? ((this._devMap.get(oldKey.slice(7)) || {}).labels || []).includes(lid)
              : ((this._entMap.get(oldKey) || {}).labels || []).includes(lid);
            const hasNew = newKey.startsWith('device:')
              ? ((this._devMap.get(newKey.slice(7)) || {}).labels || []).includes(lid)
              : ((this._entMap.get(newKey) || {}).labels || []).includes(lid);
            const canAdd = newKey.startsWith('device:') ? this._devMap.has(newKey.slice(7)) : this._entMap.has(newKey);
            const canDel = oldKey.startsWith('device:') ? this._devMap.has(oldKey.slice(7)) : this._entMap.has(oldKey);
            if (hasOld && ((canAdd && !hasNew) || canDel)) {
              labels.push({ label: lid, oldKey, newKey, addNew: canAdd && !hasNew, delOld: canDel });
            }
          });
        });

        // (0.37.0rc3) kept to one function, the automations and scripts outside it that use the same thing are named,
        // so a replacement isn't left half done without a word
        let outside = [];
        if (r.scope === 'fn' && r.fn) {
          const inScope = new Set(logicIds), rest = this._logicIds().filter((id) => !inScope.has(id));
          const rc = await Promise.all(rest.map((id) => this._fetchConfig(id)));
          if (!live()) return;
          outside = rest.filter((id, i) => rc[i] && replaceInConfig(rc[i], cfgEntityMap, deviceMap, cfgOpts).changed);
        }
        // (0.37.3) maps: how each item is changed again for the places chosen; only: id → the places chosen, for an item
        // replaced in part (none there: every place, the default)
        r.plan = { items, manual, layouts, checks, labels, outside, maps: { em: cfgEntityMap, dm: deviceMap, opts: cfgOpts }, only: new Map(), board: { fns: fnLabels.slice(), em: entityMap, dm: deviceMap } };
      } catch (e) {
        if (live()) r.err = T('rep_scan_err', { e: errText(e) });
      } finally {
        if (live()) { r.scanning = false; this._repDraw(); }
      }
    },

    async _repApply() {
      const r = this._rep;
      if (!r || !r.plan || r.busy) return;
      const p = r.plan;
      const chosen = p.items.filter((x) => !r.skip.has(x.id));
      // (0.37.1b5) in part, the old one keeps its labels (as the count and the switch say): those aren't work to do
      const doLabels = r.includeLabels ? p.labels.filter((x) => x.addNew || (r.unlabelOld && !this._repInPart() && x.delOld)) : [];
      if (!chosen.length && !p.layouts.length && !p.checks.length && !doLabels.length) return;
      // (0.37.1, a review: R9) worked out again for the places chosen: one that makes two keys one stops it all, before
      // anything is done
      const clash = this._repClashSaid();
      if (clash) { r.err = clash; this._repDraw(); return; }

      r.busy = true;
      r.err = '';
      this._repDraw();
      // (0.22.2) a batch that can't start changes nothing: no layouts or checks rewritten after every write failed
      try { await this._w.ready('replace'); } catch (e) { r.busy = false; r.err = errText(e); this._repDraw(); return; }
      // (0.37.1, N09) a snapshot of now, before anything is written
      let snapSaid = '';
      try { snapSaid = await this._snapFresh('replace'); } catch (e) { r.busy = false; r.err = errText(e); this._repDraw(); return; }

      // every write recorded for one undo step (0.22.0): Undo checks nothing was changed elsewhere since
      const rec = this._rec();
      // (0.36.12) the items go through the one way to change things (lib/change.js), each over what the scan read: any
      // of them changed since (edited elsewhere), and nothing at all is changed; the person scans again. 0.36.3 skipped
      // the one that had changed and wrote the rest, which left a home half replaced.
      const isCfg = (it) => it.kind === 'automation' || it.kind === 'script' || it.kind === 'scene';
      const writes = chosen.map((it) => (isCfg(it)
        ? { dom: it.kind, id: it.cfgId, to: this._repAfter(it), on: it.before, name: it.name, it }
        : { entry: it.entryId, id: it.id, to: this._repAfter(it), on: it.before, name: it.name, it }));
      const part = this._repInPart();
      let res;
      try { res = await applyChanges(rec, writes); } catch (e) { r.busy = false; r.err = errText(e); this._repDraw(); return; }
      if (!res.done.length && res.stale.length) {
        r.busy = false;
        r.err = P('rep_stale_all', res.stale.length, { name: res.stale.slice(0, 3).map((w) => w.name).join(', ') });
        this._repDraw();
        return;
      }
      const doneItems = res.done.map((w) => w.it), doneLabels = [], errs = [];
      // a write that failed stops the rest: what was changed is one step, the rest is said
      if (res.failed) {
        errs.push(`${res.failed.name}: ${res.stale.length ? T('rep_stale') : errText(res.error)}`);
        const left = chosen.length - doneItems.length - 1;
        if (left > 0) errs.push(P('rep_left', left));
      }

      const unlabelOld = r.includeLabels && r.unlabelOld && !part && !(chosen.length > 0 && errs.length > 0);
      for (const lb of doLabels) {
        const entry = { lb, recAdd: null, recDel: null };
        if (lb.addNew) {
          try {
            entry.recAdd = await this._label(lb.newKey, lb.label, true, false, rec, { keep: true });
          } catch (e) {
            errs.push(`${lb.newKey}: ${errText(e)}`);
          }
        }
        // (0.36.3, D07) the old one's label is taken off only once the new one has it
        if (unlabelOld && lb.delOld && (!lb.addNew || entry.recAdd)) {
          const exists = lb.oldKey.startsWith('device:') ? this._devMap.has(lb.oldKey.slice(7)) : this._entMap.has(lb.oldKey);
          if (exists) {
            try {
              entry.recDel = await this._label(lb.oldKey, lb.label, false, false, rec);
            } catch (e) {
              errs.push(`${lb.oldKey}: ${errText(e)}`);
            }
          }
        }
        if (entry.recAdd || entry.recDel) doneLabels.push(entry);
      }

      // (0.36.3, D07) the board's own layouts and checks follow only when every config chosen was changed: with one
      // left naming the old entity, its boxes and checks would name the new one (0.22.2 kept them back only when all
      // failed)
      // (0.37.3) and not when it was replaced in part: the old one is still used where it was left
      const skipBoard = part || (errs.length > 0 && chosen.length > 0);
      if (skipBoard && !part && (p.layouts.length || p.checks.length)) errs.push(T('rep_board_kept'));
      // (0.37.1, a second review: B4) worked out again on the board's data as it is now, not the scan's: a box moved
      // or a check added by another board since the scan is kept, with the new one in it. A function whose checks
      // now hold both the old and the new one is left as it is, and said
      const doneLayouts = [], doneChecks = [];
      if (!skipBoard && p.board) {
        p.board.fns.forEach((lid) => {
          const lb = this._liveLayout(lid) ? JSON.parse(JSON.stringify(this._liveLayout(lid))) : null, lr = lb ? replaceInLayout(lb, p.board.em, p.board.dm) : null;
          // (what was written, kept apart from the layout itself: the board goes on changing that)
          if (lr && lr.changed) { this._data.layouts[lid] = lr.layout; doneLayouts.push({ label: lid, before: lb, after: JSON.parse(JSON.stringify(lr.layout)) }); }
          const cb = JSON.parse(JSON.stringify(this._checksAll(lid) || [])), cr = replaceInChecks(cb, p.board.em, p.board.dm);
          if ((cr.conflicts || []).length) { errs.push(T('rep_checks_clash_now')); return; }
          if (cr.changed) { this._setChecks(lid, cr.checks); doneChecks.push({ label: lid, before: cb, after: JSON.parse(JSON.stringify(cr.checks)) }); }
        });
      }
      if (doneLayouts.length || doneChecks.length) this._save();

      const total = doneItems.length + doneLabels.length + doneLayouts.length + doneChecks.length;
      let step = null;
      // (0.37.1, N29) or whenever the recorder holds a write that isn't known to be done (its answer never came)
      if (total || rec.steps.length) {
        const curLabel = r.fn || (this._data.ui && this._data.ui.current) || null;
        const desc = r.mode === 'device' ? T('rep_step_dev') : T('rep_step_ent', { from: r.fromEnt, to: r.toEnt });
        const refresh = async () => {
          this._store.changed('cfg:');
          this._store.changed('reg');
          this._grefs = null;
          this._cfgGen = (this._cfgGen || 0) + 1;
          doneChecks.forEach((x) => { if (this._clearCheckRes) this._clearCheckRes(x.label); });
          await this._ha.quiet(this._loadRegistries(), 'reloading registries after a replace is undone or redone');
          if (this._data.ui.current) await this._open(this._data.ui.current, true);
          this._clock.once('probscan', 200, () => this._scanProblems());
        };
        // (0.37.1, a third review: 02) only the board's own layouts or checks changed: still a step of its own (none was
        // kept, and the message's Undo undid the change before it)
        if (!rec.steps.length) rec.note({ undo: async () => {}, redo: async () => {}, check: async () => true });
        step = this._keep(rec, {
          label: curLabel,
          text: desc,
          // (0.37.1, a second review: B4) taken back (and made again) only where it is still as this left it: what another
          // board changed since is kept
          onUndo: async () => {
            doneLayouts.forEach((x) => { this._data.layouts[x.label] = mergeOnto(this._data.layouts[x.label] || null, x.after, x.before).value; });
            doneChecks.forEach((x) => { this._setChecks(x.label, mergeOnto(this._checksAll(x.label) || [], x.after, x.before).value || []); });
            if (doneLayouts.length || doneChecks.length) this._save();
            await refresh();
          },
          onRedo: async () => {
            doneLayouts.forEach((x) => { this._data.layouts[x.label] = mergeOnto(this._data.layouts[x.label] || null, x.before, x.after).value; });
            doneChecks.forEach((x) => { this._setChecks(x.label, mergeOnto(this._checksAll(x.label) || [], x.before, x.after).value || []); });
            if (doneLayouts.length || doneChecks.length) this._save();
            await refresh();
          },
        });
      }

      // (0.37.0) done: to the function's board it was opened over (where the replaced pieces show), else Home
      if (this._page && this._page.page === 'replace') { if (this._data.ui.current && this._model) this._pageToBoard(); else this._showPage({ page: 'home', parts: [] }); }
      this._store.changed('cfg:');
      this._store.changed('reg');
      this._grefs = null;
      this._cfgGen = (this._cfgGen || 0) + 1;
      doneChecks.forEach((x) => { if (this._clearCheckRes) this._clearCheckRes(x.label); });
      await this._ha.quiet(this._loadRegistries(), 'reloading registries after replace');
      if (this._data.ui.current) await this._open(this._data.ui.current, true);
      this._clock.once('probscan', 200, () => this._scanProblems());

      // (0.37.1) Undo also when the only write's answer never came: it is a step all the same
      const undoBtn = step ? [{ text: T('undo'), fn: () => this._undoThis(step) }] : [];
      if (errs.length) this._toast([P('rep_done_errs', errs.length, { total, list: errs.slice(0, 2).join('; ') }), snapSaid].filter(Boolean).join(' '), undoBtn);
      else this._toast([P('rep_done_ok', total), snapSaid].filter(Boolean).join(' '), undoBtn);
    },
};
