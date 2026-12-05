import { EXACT_RE, P, REGID_RE, T, analyze, esc, ghostDeviceRefs, replaceInConfig, replaceInLayout, replaceInChecks, replaceInText, suggestDeviceMapping, suggestReplacements } from '../lib/index.js';

// 0.20.1: helpers set up in Settings whose options name entities (read and written through their options flow)
const REP_HELPERS = new Set(['template', 'group', 'min_max', 'threshold', 'derivative', 'utility_meter', 'integration', 'statistics', 'switch_as_x', 'trend', 'filter', 'history_stats', 'mold_indicator', 'generic_thermostat', 'generic_hygrostat']);

export const replacePart = {
    /* ======================================================================================================
       part: replace: Replace Entity / Device tool (0.20.0): swaps every occurrence of an entity ID (or a
       whole device's device_id and mapped entities) across UI automations, scripts, UI template helpers,
       function labels, board layouts, and saved checks, with Current-function vs Whole-home scope, live
       dry-run preview, YAML/Node-RED flagging, and single-click Undo. Owns _rep (PARTS).
       ====================================================================================================== */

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
      const curFn = this._model && this._data && this._data.ui.current ? this._data.ui.current : '';
      const rawFrom = String(opt.from || '').trim();
      const isDev = opt.mode === 'device' || rawFrom.startsWith('device:');
      const fromDev = isDev ? (rawFrom.startsWith('device:') ? rawFrom.slice(7) : rawFrom) : '';
      const fromEnt = !isDev ? rawFrom : '';
      const entExists = fromEnt && (!!(this._hass && this._hass.states[fromEnt]) || this._entMap.has(fromEnt));
      const devExists = fromDev && this._devMap.has(fromDev);
      const fnEnts = curFn ? this._repFnEntities(curFn) : [];
      this._rep = {
        mode: isDev ? 'device' : 'entity',
        scope: opt.scope === 'home' || !curFn ? 'home' : 'fn',
        fn: curFn,
        fromEnt,
        toEnt: '',
        fromPool: fnEnts.length && (!fromEnt || fnEnts.includes(fromEnt)) ? 'fn' : 'all',
        toPool: 'all',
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
      const rows = list.slice(0, 8).map((b) => `<button class="repbrow${cur === b.ref ? ' on' : ''}" data-key="rb-${esc(b.ref)}" data-act="rep-broken" data-v="${esc(b.ref)}" aria-pressed="${cur === b.ref ? 'true' : 'false'}">
          <span class="tag ${b.kind === 'unavail' || b.kind === 'disabled' ? 'twarn' : 'terr'}">${words[b.kind]}</span>
          <span class="repitemm"><b>${esc(name(b))}</b><small>${esc(b.kind === 'deleted' || r.mode === 'device' ? T('rep_b_used_by', { by: b.by.slice(0, 2).join(', ') }) : b.ref + ' · ' + b.by.slice(0, 2).join(', '))}${b.by.length > 2 ? ' …' : ''}</small></span>
          <span class="repuse">${esc(P('rep_b_places', b.n))}</span></button>`).join('');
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
      (r.devRows || []).forEach((row) => {
        const oa = String(row.oldId || '').trim(), nb = String(row.newId || '').trim();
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
      const r = this._rep, m = this._$.modal;
      if (!r) return;
      m.hidden = false;
      m.innerHTML = `<div class="dlg repdlg" role="dialog" aria-modal="true" aria-label="${esc(T('rep_h'))}">
        <div class="rephead"><ha-icon icon="mdi:swap-horizontal-bold"></ha-icon><div class="repheadm"><h3>${T('rep_h')}</h3><div class="hint">${T('rep_lead')}</div></div>
          <div class="reptabs" role="tablist">
            <button role="tab" class="chip${r.mode === 'entity' ? ' on' : ''}" aria-selected="${r.mode === 'entity' ? 'true' : 'false'}" data-act="rep-mode" data-v="entity">${T('rep_mode_entity')}</button>
            <button role="tab" class="chip${r.mode === 'device' ? ' on' : ''}" aria-selected="${r.mode === 'device' ? 'true' : 'false'}" data-act="rep-mode" data-v="device">${T('rep_mode_device')}</button>
          </div>
        </div>
        <div class="repbody"></div>
        <div class="aval" role="alert"></div>
        <div class="btns repfoot">
          <button data-act="rep-scan" title="${esc(T('rep_scan_t'))}"><ha-icon icon="mdi:magnify"></ha-icon>${T('rep_scan')}</button>
          <span class="tsgrow"></span>
          <button data-act="modal-cancel">${T('close')}</button>
          <button class="primary" data-act="rep-apply"${this._full() ? '' : ` disabled title="${esc(T('full_manager_only_switch_it'))}"`}>${T('rep_apply')}</button>
        </div>
      </div>`;
      this._repDraw();
    },

    _repSlot(name, kind, val, label) {
      return `<div class="selbox repesel" data-key="rs-${esc(name)}" data-rep-sel="${esc(name)}" data-kind="${esc(kind)}" data-val="${esc(val || '')}" data-lbl="${esc(label)}"><input name="${esc(name)}" value="${esc(val || '')}" placeholder="${esc(label)}" aria-label="${esc(label)}"></div>`;
    },

    _repMountSelectors() {
      const r = this._rep, m = this._$.modal;
      if (!r || !m.querySelector('.repdlg')) return;
      if (!m.querySelector('.repdlg .selbox.repesel[data-rep-sel]')) return;
      const sync = () => {
        if (this._rep !== r || !m.querySelector('.repdlg')) return;
        const fnEnts = r.fn ? this._repFnEntities(r.fn) : [];
        m.querySelectorAll('.repdlg .selbox.repesel[data-rep-sel]').forEach((box) => {
          const name = box.dataset.repSel, kind = box.dataset.kind, val = box.dataset.val || '', lbl = box.dataset.lbl || '';
          const useFn = kind === 'entity' && fnEnts.length > 0 && ((name === 'rep_from_ent' && r.fromPool === 'fn') || (name === 'rep_to_ent' && r.toPool === 'fn'));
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
      if (t.name === 'rep_manual_from') { r.manualFrom = t.checked; this._repDraw(); return true; }
      if (t.name === 'rep_manual_dev') { r.manualDev = t.checked; this._repDraw(); return true; }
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
        if (t.checked) r.skip.delete(key); else r.skip.add(key);
        this._repDraw();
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
      if (a === 'pool') {
        const which = el.dataset.which === 'to' ? 'toPool' : 'fromPool';
        const v = el.dataset.v === 'fn' ? 'fn' : 'all';
        if (v === 'fn' && !this._repFnEntities(r.fn).length) return;
        if (r[which] !== v) { r[which] = v; this._repDraw(); }
      }
    },

    _repDraw() {
      const r = this._rep, m = this._$.modal;
      if (!r || !m.querySelector('.repdlg')) return;
      m.querySelectorAll('[data-act="rep-mode"]').forEach((b) => {
        const on = b.dataset.v === r.mode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      const scopeHtml = `<div class="reprow"><span class="twtag">${T('rep_scope')}</span><div class="twchips" role="radiogroup" aria-label="${esc(T('rep_scope'))}">
        ${r.fn ? `<button class="chip${r.scope === 'fn' ? ' on' : ''}" role="radio" aria-checked="${r.scope === 'fn' ? 'true' : 'false'}" data-act="rep-scope" data-v="fn">${T('rep_scope_fn', { fn: esc(this._fnName(r.fn)) })}</button>` : ''}
        <button class="chip${r.scope === 'home' ? ' on' : ''}" role="radio" aria-checked="${r.scope === 'home' ? 'true' : 'false'}" data-act="rep-scope" data-v="home">${T('rep_scope_home')}</button>
      </div></div>`;

      let pickHtml = '';
      if (r.mode === 'entity') {
        const hasFnPool = r.fn && this._repFnEntities(r.fn).length > 0;
        const poolHtml = (which, cur) => (hasFnPool ? `<span class="reppool" role="radiogroup" aria-label="${esc(T('rep_pool_a'))}">
            <button class="chip sm${cur === 'fn' ? ' on' : ''}" role="radio" aria-checked="${cur === 'fn' ? 'true' : 'false'}" data-act="rep-pool" data-which="${which}" data-v="fn">${T('rep_pool_fn')}</button>
            <button class="chip sm${cur === 'all' ? ' on' : ''}" role="radio" aria-checked="${cur === 'all' ? 'true' : 'false'}" data-act="rep-pool" data-which="${which}" data-v="all">${T('rep_pool_all')}</button>
          </span>` : '');
        const fromBox = r.manualFrom
          ? `<input name="rep_from_ent" value="${esc(r.fromEnt)}" placeholder="sensor.old_entity" aria-label="${esc(T('rep_from_ent'))}" spellcheck="false">`
          : this._repSlot('rep_from_ent', 'entity', r.fromEnt, T('rep_from_ent'));
        const toBox = this._repSlot('rep_to_ent', 'entity', r.toEnt, T('rep_to_ent'));
        const diffDom = EXACT_RE.test(r.fromEnt) && EXACT_RE.test(r.toEnt) && r.fromEnt.split('.')[0] !== r.toEnt.split('.')[0];
        // likely replacements for one that's gone or broken (a rename, or a new one in its place)
        const gone = r.fromEnt && (!(this._hass.states[r.fromEnt] || this._entMap.has(r.fromEnt)) || (r.broken || []).some((b) => b.ref === r.fromEnt));
        const sugg = gone && !r.toEnt ? suggestReplacements(r.fromEnt, this._ents.filter((e) => !e.disabled_by && this._hass.states[e.entity_id])) : [];
        const suggHtml = sugg.length ? `<div class="repsugg"><span class="replab">${T('rep_sugg')}</span>${sugg.map((id) => `<button class="chip sm" data-act="rep-sugg" data-v="${esc(id)}" title="${esc(id)}">${esc(this._nameOf(id))}</button>`).join('')}</div>` : '';
        pickHtml = `${this._repBrokenHtml()}<div class="repgrid">
            <div class="repcol"><div class="repcolh"><span class="replab">${T('rep_from_ent')}</span>${r.manualFrom ? '' : poolHtml('from', r.fromPool)}</div>${fromBox}
              <label class="chk repchk"><input type="checkbox" name="rep_manual_from"${r.manualFrom ? ' checked' : ''}><span>${T('rep_manual_id')}</span></label>
            </div>
            <div class="repcol"><div class="repcolh"><span class="replab">${T('rep_to_ent')}</span>${poolHtml('to', r.toPool)}</div>${toBox}${suggHtml}</div>
          </div>
          ${diffDom ? `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('rep_diff_dom', { from: esc(r.fromEnt.split('.')[0]), to: esc(r.toEnt.split('.')[0]) })}</span></div>` : ''}`;
      } else {
        const fromBox = r.manualDev
          ? `<input name="rep_from_dev" value="${esc(r.fromDev)}" placeholder="device_id" aria-label="${esc(T('rep_from_dev'))}" spellcheck="false">${r.fromDev && !this._devMap.has(r.fromDev) ? `<div class="hint">${T('rep_dev_missing_note')}</div>` : ''}`
          : this._repSlot('rep_from_dev', 'device', r.fromDev, T('rep_from_dev'));
        const toBox = this._repSlot('rep_to_dev', 'device', r.toDev, T('rep_to_dev'));
        let mapHtml = '';
        if (r.fromDev && r.toDev && r.fromDev !== r.toDev) {
          if (r.devRows.length) {
            const rows = r.devRows.map((row, i) => `<div class="repmaprow" data-key="dm${i}">
              <div class="repmapold"><b>${esc(row.oldName)}</b><small>${esc(row.oldId)}</small></div>
              <ha-icon icon="mdi:arrow-right"></ha-icon>
              <select name="rep_map_${i}" aria-label="${esc(row.oldId)}"><option value="">${T('rep_map_skip')}</option>${row.candidates.map((c) => `<option value="${esc(c.id)}"${row.newId === c.id ? ' selected' : ''}>${esc(c.name)} (${esc(c.id)})</option>`).join('')}</select>
            </div>`).join('');
            mapHtml = `<div class="repmap"><div class="replab">${T('rep_dev_map_h')}</div>${rows}</div>`;
          } else {
            mapHtml = `<div class="hint">${T('rep_dev_only_id')}</div>`;
          }
        }
        pickHtml = `${this._repBrokenHtml()}<div class="repgrid">
            <div class="repcol"><div class="replab">${T('rep_from_dev')}</div>${fromBox}
              <label class="chk repchk"><input type="checkbox" name="rep_manual_dev"${r.manualDev ? ' checked' : ''}><span>${T('rep_manual_dev')}</span></label>
            </div>
            <div class="repcol"><div class="replab">${T('rep_to_dev')}</div>${toBox}</div>
          </div>${mapHtml}`;
      }

      const optsHtml = `<div class="repopts">
        <label class="chk"><input type="checkbox" name="rep_inc_labels"${r.includeLabels ? ' checked' : ''}><span>${T('rep_opt_label')}</span></label>
        <label class="chk"><input type="checkbox" name="rep_unlabel_old"${r.unlabelOld ? ' checked' : ''}${r.includeLabels ? '' : ' disabled'}><span>${T('rep_opt_unlabel')}</span></label>
      </div>`;

      const prevHtml = this._repPlanHtml();
      this._put(m.querySelector('.repbody'), `${scopeHtml}${pickHtml}${optsHtml}${prevHtml}`);
      this._repMountSelectors();

      const ready = this._repReady();
      const scanBtn = m.querySelector('[data-act="rep-scan"]');
      if (scanBtn) scanBtn.disabled = !ready || r.scanning || r.busy;
      const applyBtn = m.querySelector('[data-act="rep-apply"]');
      const count = this._repSelectedCount();
      if (applyBtn) {
        applyBtn.textContent = count ? T('rep_apply_n', { n: count }) : T('rep_apply');
        if (this._full()) applyBtn.disabled = !r.plan || !count || r.scanning || r.busy;
      }
      const errEl = m.querySelector('.aval');
      if (errEl) errEl.textContent = r.err || '';
    },

    _repSelectedCount() {
      const r = this._rep, p = r && r.plan;
      if (!p) return 0;
      const items = p.items.filter((x) => !r.skip.has(x.id)).length;
      const labelN = r.includeLabels ? p.labels.filter((x) => x.addNew || (r.unlabelOld && x.delOld)).length : 0;
      const extra = p.layouts.length + p.checks.length + labelN;
      return items + extra;
    },

    _repPlanHtml() {
      const r = this._rep;
      if (r.scanning) return `<div class="repprev"><div class="muted pad">${T('rep_scanning')}</div></div>`;
      if (!r.plan) return `<div class="repprev"><div class="muted">${this._repReady() ? T('rep_click_scan') : T('rep_pick_both')}</div></div>`;
      const p = r.plan;
      const labelN = r.includeLabels ? p.labels.filter((x) => x.addNew || (r.unlabelOld && x.delOld)).length : 0;
      const autoN = p.items.length, boardN = p.layouts.length + p.checks.length + labelN;
      if (!autoN && !boardN && !p.manual.length) {
        return `<div class="repprev"><div class="muted pad">${T('rep_none_found')}</div></div>`;
      }
      const kindLbl = (k) => ({ automation: T('automation'), script: T('script'), scene: T('rep_k_scene'), template_helper: T('rep_k_tpl'), helper: T('rep_k_helper'), dashboard: T('rep_k_dash'), nodered: T('node_red') }[k] || k);
      const itemRows = p.items.map((it) => {
        const checked = !r.skip.has(it.id);
        const hits = it.entityHits + it.deviceHits;
        const fns = it.fns.length ? it.fns.map((l) => this._fnName(l)).join(', ') : T('rep_unlabelled');
        return `<label class="repitem" data-key="ri-${esc(it.id)}"><input type="checkbox" name="rep_item_chk" value="${esc(it.id)}"${checked ? ' checked' : ''}>
          <span class="tag">${esc(kindLbl(it.kind))}</span>
          <span class="repitemm"><b>${esc(it.name)}</b><small>${esc(it.id)} · ${esc(P('rep_hits_n', hits))}${it.places.length ? ' (' + esc(it.places.join(', ')) + ')' : ''} · ${esc(fns)}</small></span>
        </label>`;
      }).join('');

      const boardNotes = [];
      if (labelN) boardNotes.push(P('rep_board_labels', labelN));
      if (p.layouts.length) boardNotes.push(P('rep_board_layouts', p.layouts.length));
      if (p.checks.length) boardNotes.push(P('rep_board_checks', p.checks.length));

      const manualRows = p.manual.map((it) => `<div class="repman" data-key="rm-${esc(it.id)}">
        <span class="tag">${esc(kindLbl(it.kind))}</span>
        <span class="repitemm"><b>${esc(it.name)}</b><small>${esc(it.id)}${it.hits ? ' · ' + esc(P('rep_hits_n', it.hits)) : ''} · ${esc({ nodered: T('rep_man_nr'), dashboard: T('rep_man_dash'), setting: T('rep_man_setting') }[it.reason] || T('rep_man_yaml'))}</small></span>
      </div>`).join('');

      return `<div class="repprev">
        <div class="repsum">${esc(P('rep_sum_auto', autoN + boardN))}${p.manual.length ? ' · ' + esc(P('rep_sum_manual', p.manual.length)) : ''}</div>
        ${itemRows ? `<div class="repsec"><div class="replab">${T('rep_sec_auto')} (${p.items.length})</div>${itemRows}</div>` : ''}
        ${boardNotes.length ? `<div class="repsec"><div class="replab">${T('rep_sec_board')}</div><div class="hint">${esc(boardNotes.join(' · '))}</div></div>` : ''}
        ${manualRows ? `<div class="repsec"><div class="replab">${T('rep_sec_manual')} (${p.manual.length})</div><div class="hint">${T('rep_manual_note')}</div>${manualRows}</div>` : ''}
      </div>`;
    },

    // one item written: a UI automation, script or scene through its config, a helper through its options flow
    _repWrite(it, cfg) {
      if (it.kind === 'automation' || it.kind === 'script' || it.kind === 'scene') return this._saveCfg(it.kind, it.cfgId, cfg);
      return this._repWriteTplOptions(it.entryId, cfg);
    },

    async _repReadTplOptions(entryId) {
      const f = await this._api('POST', 'config/config_entries/options/flow', { handler: entryId }, { optional: 'a template helper whose options flow cannot be read is flagged as manual', fallback: null });
      if (!f || !f.flow_id) return null;
      const flat = {};
      (f.data_schema || []).forEach((fld) => {
        if (!fld) return;
        if (fld.type === 'expandable' && Array.isArray(fld.schema)) {
          const inner = {};
          fld.schema.forEach((s) => {
            const sv = s && s.description && s.description.suggested_value;
            if (sv !== undefined && sv !== null) inner[s.name] = sv;
          });
          if (Object.keys(inner).length) flat[fld.name] = inner;
        } else {
          const sv = fld.description && fld.description.suggested_value;
          if (sv !== undefined && sv !== null) flat[fld.name] = sv;
        }
      });
      await this._api('DELETE', `config/config_entries/options/flow/${encodeURIComponent(f.flow_id)}`, undefined, { optional: 'closing previewed options flow', fallback: null });
      return { schema: f.data_schema || [], values: flat };
    },

    async _repWriteTplOptions(entryId, values) {
      const f = await this._api('POST', 'config/config_entries/options/flow', { handler: entryId });
      if (!f || !f.flow_id) throw new Error('options flow did not start');
      const body = Object.assign({}, values);
      delete body.name;
      let res;
      try {
        res = await this._api('POST', `config/config_entries/options/flow/${encodeURIComponent(f.flow_id)}`, body);
      } catch (e) {
        await this._api('DELETE', `config/config_entries/options/flow/${encodeURIComponent(f.flow_id)}`, undefined, { optional: 'closing failed options flow', fallback: null });
        throw e;
      }
      if (!res || (res.errors && Object.keys(res.errors).length) || res.type !== 'create_entry') {
        await this._api('DELETE', `config/config_entries/options/flow/${encodeURIComponent(f.flow_id)}`, undefined, { optional: 'closing rejected options flow', fallback: null });
        const msg = res && res.errors && Object.keys(res.errors).length ? Object.values(res.errors).join(', ') : `unexpected flow result: ${(res && res.type) || 'empty'}`;
        throw new Error(msg);
      }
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
        for (let i = 0; i < logicIds.length; i++) {
          const id = logicIds[i], cfg = cfgs[i];
          if (!cfg) continue;
          const res = replaceInConfig(cfg, cfgEntityMap, deviceMap, cfgOpts);
          if (!res.changed) continue;
          const dom = id.startsWith('script.') ? 'script' : 'automation';
          const ent = this._entMap.get(id);
          const cfgId = dom === 'script' ? ((ent && ent.unique_id) || id.slice(7)) : cfg.id;
          const probe = cfgId
            ? await this._api('GET', `config/${dom}/config/${encodeURIComponent(cfgId)}`, undefined, { optional: 'checking whether this item is stored in the UI or in YAML', fallback: null })
            : null;
          if (!live()) return;
          if (probe && typeof probe === 'object') {
            const pRes = replaceInConfig(probe, cfgEntityMap, deviceMap, cfgOpts);
            if (pRes.changed) {
              items.push({ kind: dom, id, cfgId, name: this._nameOf(id), before: probe, after: pRes.config, entityHits: pRes.entityHits, deviceHits: pRes.deviceHits, places: pRes.places, fns: fnsOf(id) });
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
          const probe = sid != null ? await this._api('GET', `config/scene/config/${encodeURIComponent(sid)}`, undefined, { optional: 'a scene set up in YAML has no stored config to read', fallback: null }) : null;
          if (!live()) return;
          if (probe && typeof probe === 'object') {
            const res = replaceInConfig(probe, cfgEntityMap, deviceMap, cfgOpts);
            if (res.changed) items.push({ kind: 'scene', id, cfgId: String(sid), name: this._nameOf(id), before: probe, after: res.config, entityHits: res.entityHits, deviceHits: res.deviceHits, places: res.places, fns: fnsOf(id) });
          } else {
            const hits = ((st && st.attributes && st.attributes.entity_id) || []).filter((x) => entityMap[x]).length;
            if (hits) manual.push({ kind: 'scene', id, name: this._nameOf(id), hits, places: [], reason: 'yaml' });
          }
        }

        // 2. Helpers in scope set up in Settings (template, group, min/max, threshold, utility meter, ...: through
        // their options flow, 0.20.1 for all but template), YAML ones flagged by what they read
        const hlpEnts = this._ents.filter((e) => REP_HELPERS.has(e.platform) && (r.scope === 'home' || (r.fn && (e.labels || []).includes(r.fn))));
        if (hlpEnts.length && (Object.keys(cfgEntityMap).length || Object.keys(deviceMap).length)) {
          const srcRes = this._storeMode === 'shared'
            ? await this._ws({ type: 'functions_board/sources', entity_ids: hlpEnts.map((e) => e.entity_id).slice(0, 500), include_templates: true }, { optional: 'reading helper sources for replacement preview', fallback: null })
            : null;
          if (!live()) return;
          const sources = (srcRes && srcRes.sources) || {}, seenEntry = new Set();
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
              if (res && res.changed) {
                items.push({ kind, id, entryId: ent.config_entry_id, name: this._nameOf(id), before: opts.values, after: res.config, entityHits: res.entityHits, deviceHits: res.deviceHits, places: res.places, fns: fnsOf(id) });
              } else if ((probe && probe.changed) || reads.length) {
                // read from a setting its options don't offer (Home Assistant only lets it be set up anew)
                manual.push({ kind, id, name: this._nameOf(id), hits: probe && probe.changed ? probe.entityHits + probe.deviceHits : reads.length, places: probe && probe.changed ? probe.places : [], reason: opts ? 'setting' : 'yaml' });
              }
            } else if ((probe && probe.changed) || reads.length) {
              manual.push({ kind, id, name: this._nameOf(id), hits: probe && probe.changed ? probe.entityHits + probe.deviceHits : reads.length, places: probe && probe.changed ? probe.places : [], reason: 'yaml' });
            }
          }
        }

        // 3. Node-RED flows (read-only notice when loaded)
        const nr = this._nrState();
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
        const dashes = await this._ws({ type: 'lovelace/dashboards/list' }, { optional: 'dashboards are only listed, never needed', fallback: [] });
        if (!live()) return;
        const devIds = Object.keys(deviceMap);
        for (const d of [{ url_path: null, title: T('rep_dash_default') }].concat(Array.isArray(dashes) ? dashes : [])) {
          const cfg = await this._ws({ type: 'lovelace/config', url_path: d.url_path }, { optional: 'a dashboard Home Assistant makes by itself has no config to read', fallback: null });
          if (!live()) return;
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

          const chkBefore = this._checksOf(lid);
          const chkRes = replaceInChecks(chkBefore, entityMap, deviceMap);
          if (chkRes.changed) checks.push({ label: lid, before: JSON.parse(JSON.stringify(chkBefore)), after: chkRes.checks });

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

        r.plan = { items, manual, layouts, checks, labels };
      } catch (e) {
        if (live()) r.err = T('rep_scan_err', { e: (e && (e.message || e.code)) || e });
      } finally {
        if (live()) { r.scanning = false; this._repDraw(); }
      }
    },

    async _repApply() {
      const r = this._rep;
      if (!r || !r.plan || !this._full() || r.busy) return;
      const p = r.plan;
      const chosen = p.items.filter((x) => !r.skip.has(x.id));
      const doLabels = r.includeLabels ? p.labels.filter((x) => x.addNew || (r.unlabelOld && x.delOld)) : [];
      if (!chosen.length && !p.layouts.length && !p.checks.length && !doLabels.length) return;

      r.busy = true;
      r.err = '';
      this._repDraw();

      const doneItems = [], doneLabels = [], errs = [];
      for (const it of chosen) {
        try {
          await this._repWrite(it, it.after);
          doneItems.push(it);
        } catch (e) {
          errs.push(`${it.name}: ${(e && (e.message || e.code)) || e}`);
        }
      }

      const unlabelOld = r.includeLabels && r.unlabelOld && !(chosen.length > 0 && errs.length > 0);
      for (const lb of doLabels) {
        const entry = { lb, recAdd: null, recDel: null };
        if (lb.addNew) {
          try {
            entry.recAdd = await this._label(lb.newKey, lb.label, true, false);
          } catch (e) {
            errs.push(`${lb.newKey}: ${(e && (e.message || e.code)) || e}`);
          }
        }
        if (unlabelOld && lb.delOld) {
          const exists = lb.oldKey.startsWith('device:') ? this._devMap.has(lb.oldKey.slice(7)) : this._entMap.has(lb.oldKey);
          if (exists) {
            try {
              entry.recDel = await this._label(lb.oldKey, lb.label, false, false);
            } catch (e) {
              errs.push(`${lb.oldKey}: ${(e && (e.message || e.code)) || e}`);
            }
          }
        }
        if (entry.recAdd || entry.recDel) doneLabels.push(entry);
      }

      const skipBoard = chosen.length > 0 && doneItems.length === 0;
      const doneLayouts = skipBoard ? [] : p.layouts.slice();
      doneLayouts.forEach((x) => { this._data.layouts[x.label] = x.after; });
      const doneChecks = skipBoard ? [] : p.checks.slice();
      doneChecks.forEach((x) => { this._setChecks(x.label, x.after); });
      if (doneLayouts.length || doneChecks.length) this._save();

      const total = doneItems.length + doneLabels.length + doneLayouts.length + doneChecks.length;
      if (total) {
        const curLabel = r.fn || (this._data.ui && this._data.ui.current) || null;
        const desc = r.mode === 'device' ? T('rep_step_dev') : T('rep_step_ent', { from: r.fromEnt, to: r.toEnt });
        this._history({
          label: curLabel,
          text: desc,
          undo: async () => {
            for (const it of doneItems) {
              await this._repWrite(it, it.before);
            }
            for (const { recAdd, recDel } of doneLabels) {
              if (recAdd) await this._unlabel(recAdd);
              if (recDel) await this._unlabel(recDel);
            }
            doneLayouts.forEach((x) => { this._data.layouts[x.label] = x.before; });
            doneChecks.forEach((x) => { this._setChecks(x.label, x.before); });
            if (doneLayouts.length || doneChecks.length) this._save();
            this._store.changed('cfg:');
            this._store.changed('reg');
            this._grefs = null;
            this._cfgGen = (this._cfgGen || 0) + 1;
            doneChecks.forEach((x) => { if (this._clearCheckRes) this._clearCheckRes(x.label); });
            await this._ha.quiet(this._loadRegistries(), 'reloading registries after replace undo');
            if (this._data.ui.current) await this._open(this._data.ui.current, true);
            this._clock.once('probscan', 200, () => this._scanProblems());
          },
          redo: async () => {
            for (const it of doneItems) {
              await this._repWrite(it, it.after);
            }
            for (const { recAdd, recDel } of doneLabels) {
              if (recAdd) await this._label(recAdd.id, recAdd.label, true, false);
              if (recDel) await this._label(recDel.id, recDel.label, false, false);
            }
            doneLayouts.forEach((x) => { this._data.layouts[x.label] = x.after; });
            doneChecks.forEach((x) => { this._setChecks(x.label, x.after); });
            if (doneLayouts.length || doneChecks.length) this._save();
            this._store.changed('cfg:');
            this._store.changed('reg');
            this._grefs = null;
            this._cfgGen = (this._cfgGen || 0) + 1;
            doneChecks.forEach((x) => { if (this._clearCheckRes) this._clearCheckRes(x.label); });
            await this._ha.quiet(this._loadRegistries(), 'reloading registries after replace redo');
            if (this._data.ui.current) await this._open(this._data.ui.current, true);
            this._clock.once('probscan', 200, () => this._scanProblems());
          },
        });
      }

      this._closeModal();
      this._store.changed('cfg:');
      this._store.changed('reg');
      this._grefs = null;
      this._cfgGen = (this._cfgGen || 0) + 1;
      doneChecks.forEach((x) => { if (this._clearCheckRes) this._clearCheckRes(x.label); });
      await this._ha.quiet(this._loadRegistries(), 'reloading registries after replace');
      if (this._data.ui.current) await this._open(this._data.ui.current, true);
      this._clock.once('probscan', 200, () => this._scanProblems());

      const undoBtn = total ? [{ text: T('undo'), fn: () => this._undo() }] : [];
      if (errs.length) this._toast(P('rep_done_errs', errs.length, { total, list: errs.slice(0, 2).join('; ') }), undoBtn);
      else this._toast(P('rep_done_ok', total), undoBtn);
    },
};
