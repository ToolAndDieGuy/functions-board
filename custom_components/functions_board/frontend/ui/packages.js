import { HELPER_PLATFORMS, P, PKG_HELPERS, T, esc, exportPackage, helperCreate, helperFromState, pkgCandidates, placeItem, readPackage, slugify, swapKind } from '../lib/index.js';

export const packagesPart = {
    /* ======================================================================================================
       part: packages: sharing a function as a Home Assistant package, and making a new function from one (0.16.2)
       Owns _pkg (PARTS): only its own methods use it; the other parts ask its methods.
       ====================================================================================================== */
    /* ---------- sharing: the file is made here, in the browser; nothing is sent anywhere ---------- */
    async _pkgShare(label) {
      const m = this._$.modal, s = { mode: 'share', label, anon: true, swaps: {}, pkg: null, res: null };
      this._pkg = s;
      m.hidden = false;
      m.innerHTML = `<div class="dlg pkgdlg" role="dialog" aria-label="${esc(T('sh_h', { name: this._fnName(label) }))}"><h3>${esc(T('sh_h', { name: this._fnName(label) }))}</h3><p class="muted">${T('sh_reading')}</p></div>`;
      const pkg = await this._pkgGather(label);
      if (this._pkg !== s || m.hidden) return;
      s.pkg = pkg;
      this._pkgShareShow();
      this._clock.after('focus', 50, () => { const c = m.querySelector('input[name="pkanon"]'); if (c) c.focus(); });
    },
    // what the function is made of, as a package holds it, and what the home calls things (for the swaps)
    async _pkgGather(label) {
      const members = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).sort();
      const out = { name: this._fnName(label), automations: [], scripts: [], scenes: [], helpers: [], templates: [], left: [], notes: [], home: null };
      const lists = new Map(), tpl = [];
      const listOf = async (dom) => {
        if (!lists.has(dom)) lists.set(dom, await this._ws({ type: dom + '/list' }, { optional: 'a helper domain not set up has no list of helpers', fallback: [] }));
        return lists.get(dom) || [];
      };
      for (const k of members) {
        const dom = k.split('.')[0], reg = this._entMap.get(k), st = this._hass.states[k];
        if (!st) continue;
        if (dom === 'automation' || dom === 'script') {
          const cfg = await this._fetchConfig(k);
          if (!cfg) { out.left.push({ entity_id: k, why: T('sh_left_yaml') }); continue; }
          const c = JSON.parse(JSON.stringify(cfg));
          if (c.use_blueprint) out.notes.push(T('sh_note_bp', { name: c.alias || this._nameOf(k) }));
          (dom === 'automation' ? out.automations : out.scripts).push({ entity_id: k, cfg: c });
        } else if (dom === 'scene') {
          const sid = st.attributes && st.attributes.id;
          const cfg = sid ? await this._api('GET', `config/scene/config/${encodeURIComponent(sid)}`, null, { optional: 'a scene set up in YAML has no config to read', fallback: null }) : null;
          if (cfg) out.scenes.push({ entity_id: k, cfg }); else out.left.push({ entity_id: k, why: T('sh_left_scene') });
        } else if (PKG_HELPERS.includes(dom) && (!reg || reg.platform === dom)) {
          // made in the UI: as its list keeps it; set up in YAML: read back from its state
          const it = reg ? (await listOf(dom)).find((x) => x.id === reg.unique_id) : null;
          const cfg = it ? Object.fromEntries(Object.entries(it).filter(([f]) => f !== 'id')) : helperFromState(dom, st);
          if (cfg) out.helpers.push({ entity_id: k, dom, cfg }); else out.left.push({ entity_id: k, why: dom === 'schedule' ? T('sh_left_schedule') : T('sh_left_yaml') });
        } else if (reg && reg.platform === 'template') {
          tpl.push(k);
        } else if (reg && reg.config_entry_id && HELPER_PLATFORMS.has(reg.platform)) {
          out.left.push({ entity_id: k, why: T('sh_left_entry', { integration: reg.platform.replace(/_/g, ' ') }) });
        }
      }
      if (tpl.length && this._storeMode !== 'shared') tpl.forEach((k) => out.left.push({ entity_id: k, why: T('sh_left_noint') }));
      else if (tpl.length) {
        const r = await this._ws({ type: 'functions_board/sources', entity_ids: tpl, include_templates: true }, { fallback: null });
        tpl.forEach((k) => {
          const t = r && r.sources && r.sources[k] && r.sources[k].templates, dom = k.split('.')[0];
          const a = (this._hass.states[k] && this._hass.states[k].attributes) || {}, reg = this._entMap.get(k);
          if (dom !== 'sensor' && dom !== 'binary_sensor') { out.left.push({ entity_id: k, why: T('sh_left_tpl_kind', { dom }) }); return; }
          if (!t || !t.state) { out.left.push({ entity_id: k, why: T('sh_left_yaml') }); return; }
          if (t.triggered) { out.left.push({ entity_id: k, why: T('sh_left_trig') }); return; }
          out.templates.push({ entity_id: k, dom, name: this._nameOf(k), state: t.state, availability: t.availability || null, icon: t.icon || (reg && reg.icon) || null,
            attributes: t.attributes || null, unit_of_measurement: a.unit_of_measurement || null, device_class: a.device_class || null, state_class: a.state_class || null });
        });
      }
      if (this._model && this._model.label === label && [...this._model.nodes.keys()].some((k) => k.startsWith('nr:'))) out.left.push({ what: T('node_red'), why: T('sh_left_nr') });
      if ([...out.automations, ...out.scripts].some((x) => JSON.stringify(x.cfg).includes('"device_id"'))) out.notes.push(T('sh_note_dev'));
      // what the home calls things: people, places and phones are what's swapped; the rest says which is which
      const name = (k) => { const st = this._hass.states[k]; return (st && st.attributes && st.attributes.friendly_name) || ''; };
      const ids = Object.keys(this._hass.states);
      const phones = new Set(this._devs.filter((d) => (d.identifiers || []).some((x) => x && x[0] === 'mobile_app')).map((d) => d.id));
      const cfg = this._hass.config || {};
      out.home = {
        entities: this._ents.map((e) => { const st = this._hass.states[e.entity_id]; return { entity_id: e.entity_id, name: this._nameOf(e.entity_id), device_class: (st && st.attributes && st.attributes.device_class) || e.device_class || e.original_device_class || null }; }),
        devices: this._devs.map((d) => ({ id: d.id, name: d.name_by_user || d.name || '', phone: phones.has(d.id) })),
        areas: [...this._areaMap.values()].map((a) => ({ id: a.area_id, name: a.name })),
        floors: [...this._floorMap.values()].map((f) => ({ id: f.floor_id, name: f.name })),
        labels: this._labels.map((l) => ({ id: l.label_id, name: l.name })),
        people: ids.filter((k) => k.startsWith('person.')).map(name).concat(this._hass.user && this._hass.user.name ? [this._hass.user.name] : []).filter(Boolean),
        places: ids.filter((k) => k.startsWith('zone.') && k !== 'zone.home').map(name).concat(cfg.location_name ? [cfg.location_name] : []).filter(Boolean),
      };
      return out;
    },
    _pkgShareShow() {
      const s = this._pkg, m = this._$.modal;
      if (!s || s.mode !== 'share' || !s.pkg) return;
      const res = s.res = exportPackage(s.pkg, { anonymize: s.anon, swaps: s.swaps });
      const st = res.stats, bad = new Set(res.bad);
      const counts = [st.automations && P('n_automations', st.automations), st.scripts && P('n_scripts', st.scripts), st.scenes && P('sh_n_scenes', st.scenes),
        st.helpers && P('n_helpers', st.helpers), st.templates && P('sh_tpls_n', st.templates)].filter(Boolean).join(' · ');
      const keyOf = (r) => (r.kind === 'word' ? 'word:' + r.from : r.from);
      const badWhy = (r) => (r.kind === 'entity' || r.kind === 'own' || r.kind === 'notify' ? T('sh_bad_id', { dom: r.from.split('.')[0] }) : r.kind === 'word' ? T('sh_bad_word') : T('sh_bad_ref'));
      const rowHtml = (r) => {
        const k = keyOf(r), typed = s.swaps[k], val = typed !== undefined ? typed : r.to, isBad = bad.has(k);
        return `<div class="pkrow" data-key="${esc(k)}"><code>${esc(r.from)}</code>`
          + `<input name="pkto" data-key="${esc(k)}" value="${esc(val)}" spellcheck="false" aria-label="${esc(T('sh_col_to') + ': ' + r.from)}"${isBad ? ' aria-invalid="true"' : ''}>`
          + `<span class="pkwhat">${esc(r.hint || swapKind(r.kind))}${r.why ? `<span class="pkwhy">${esc(swapKind(r.why))}</span>` : ''}</span>`
          + (r.to !== r.from && s.anon ? `<button data-act="pkg-keep" data-key="${esc(k)}" data-from="${esc(r.from)}" title="${esc(T('sh_keep_t', { from: r.from }))}" aria-label="${esc(T('sh_keep_t', { from: r.from }))}">${T('sh_keep')}</button>` : '<span></span>')
          + (isBad ? `<span class="pkbad">${esc(badWhy(r))}</span>` : '') + '</div>';
      };
      const head = `<div class="pkrow pkhead" aria-hidden="true"><span>${T('sh_col_from')}</span><span>${T('sh_col_to')}</span><span>${T('sh_col_what')}</span><span></span></div>`;
      const swapped = res.swaps.filter((r) => r.to !== r.from), kept = res.swaps.filter((r) => r.to === r.from);
      // a list the person opened or closed stays so (the swapped ones open to start with; the kept ones if nothing's swapped)
      const was = (k) => { const d = m.querySelector(`.pkgdlg details[data-key="${k}"]`); return d ? d.open : null; };
      const openSwapped = was('swapped') !== false, openKept = was('kept') === null ? !swapped.length : was('kept');
      const leftHtml = res.left.length ? `<h4>${T('sh_left_h')}</h4><div>${res.left.map((x) => `<div class="pkitem pkno" data-key="${esc(x.entity_id)}"><span class="pkk">${esc(x.entity_id)}</span><span>${esc(x.why)}</span></div>`).join('')}</div>` : '';
      const html = `<div class="dlg pkgdlg" role="dialog" aria-label="${esc(T('sh_h', { name: s.pkg.name }))}"><h3>${esc(T('sh_h', { name: s.pkg.name }))}</h3><p class="dtext">${T('sh_lead')}</p>`
        + `<div class="hint">${esc(counts || T('sh_f_empty'))}${res.uses.length + res.notify.length ? ' ' + esc(P('sh_uses_n', res.uses.length + res.notify.length)) : ''}</div>`
        + `<label class="chk"><input type="checkbox" name="pkanon"${s.anon ? ' checked' : ''}>${T('sh_anon')}</label>`
        + (s.anon ? `<p class="hint">${T('sh_check')}</p>` : `<div class="dwarn" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('sh_real_warn')}</span></div>`)
        + (res.swaps.length ? `<h4>${T('sh_swaps_h')}</h4>`
          + (swapped.length ? `<details data-key="swapped"${openSwapped ? ' open' : ''}><summary>${esc(P('sh_swapped_n', swapped.length))}</summary><div class="pkrows">${head}${swapped.map(rowHtml).join('')}</div></details>` : '')
          + (kept.length ? `<details data-key="kept"${openKept ? ' open' : ''}><summary>${esc(P('sh_kept_n', kept.length))}</summary><div class="pkrows">${head}${kept.map(rowHtml).join('')}</div></details>` : '')
          + (Object.keys(s.swaps).length ? `<div class="pkreset"><button data-act="pkg-reset">${T('sh_reset')}</button></div>` : '') : '')
        + leftHtml
        + `<label>${T('sh_yaml_label')}<textarea class="pkyaml" readonly spellcheck="false">${esc(res.yaml)}</textarea></label>`
        + `<div class="dval" role="status"></div><div class="btns"><button data-act="modal-cancel">${T('close')}</button><button data-act="pkg-copy"><ha-icon icon="mdi:content-copy"></ha-icon>${T('sh_copy')}</button><button class="primary" data-act="pkg-download"><ha-icon icon="mdi:file-download-outline"></ha-icon>${T('sh_download')}</button></div></div>`;
      m.hidden = false;
      // drawn in place: a field being typed in keeps its focus and the list its scroll
      this._put(m, html);
      const ta = m.querySelector('textarea.pkyaml');
      if (ta && ta.value !== res.yaml) ta.value = res.yaml;
    },
    async _pkgCopy() {
      const s = this._pkg, m = this._$.modal, t = m.querySelector('textarea.pkyaml');
      if (!s || !s.res) return;
      try { await navigator.clipboard.writeText(s.res.yaml); this._toast(T('sh_copied')); }
      catch (e) { if (t) { t.focus(); t.select(); } const v = m.querySelector('.dval'); if (v) v.textContent = T('chk_copy_by_hand'); }
    },
    _pkgDownload() {
      const s = this._pkg;
      if (!s || !s.res) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([s.res.yaml], { type: 'text/yaml' }));
      a.download = s.res.filename;
      document.body.appendChild(a); a.click(); a.remove();
      this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
      this._toast(T('sh_downloaded', { file: s.res.filename }));
    },
    _pkgKeep(key, from) {
      const s = this._pkg;
      if (!s || s.mode !== 'share') return;
      s.swaps[key] = from;
      this._pkgShareShow();
    },
    _pkgReset() {
      const s = this._pkg;
      if (!s || s.mode !== 'share') return;
      s.swaps = {};
      this._pkgShareShow();
    },

    /* ---------- importing: a new function from a package, made only once the person has seen all of it ---------- */
    // the new-function dialog's way in: only where it can make things (Full manager) and read the YAML (the integration)
    _pkgFromButton() {
      const off = !this._full() ? T('full_manager_only_switch_it') : this._storeMode !== 'shared' ? T('pkg_need_int') : '';
      return `<div class="pkfrom"><button data-act="pkg-import"${off ? ` disabled title="${esc(off)}"` : ''}><ha-icon icon="mdi:package-variant-closed"></ha-icon>${T('pkg_from')}</button>${off ? `<span class="hint">${esc(off)}</span>` : ''}</div>`;
    },
    _pkgImport() {
      if (!this._full()) { this._toast(T('full_manager_only_switch_it')); return; }
      this._pkg = { mode: 'import', step: 'read', text: '', read: null, map: {}, name: '', skip: new Set(), bp: new Set() };
      this._pkgReadShow();
      this._clock.after('focus', 50, () => { const t = this._$.modal.querySelector('textarea[name="pktext"]'); if (t) t.focus(); });
    },
    _pkgReadShow(why) {
      const s = this._pkg, m = this._$.modal;
      m.hidden = false;
      m.innerHTML = `<div class="dlg pkgdlg" role="dialog" aria-label="${esc(T('pkg_h'))}"><h3>${T('pkg_h')}</h3><p class="dtext">${T('pkg_lead')}</p>`
        + `<label>${T('pkg_paste')}<textarea name="pktext" class="pkyaml" spellcheck="false">${esc(s.text)}</textarea></label>`
        + `<div class="pkfile"><label>${T('pkg_file')}<input type="file" name="pkfile" accept=".yaml,.yml,text/yaml,application/x-yaml,text/plain"></label></div>`
        + `<div class="dval" role="alert">${why ? esc(why) : ''}</div>`
        + `<div class="btns"><button data-act="modal-cancel">${T('cancel')}</button><button class="primary" data-act="pkg-read">${T('pkg_read')}</button></div></div>`;
    },
    async _pkgFile(t) {
      const s = this._pkg, f = t.files && t.files[0];
      if (!s || !f) return;
      if (f.size > 512000) { this._pkgReadShow(T('pkg_r_big')); return; }
      s.text = await f.text();
      const ta = this._$.modal.querySelector('textarea[name="pktext"]');
      if (ta) ta.value = s.text;
    },
    // Home Assistant reads the YAML (its safe loader: no !include, !secret or !env_var), the board reads the package
    async _pkgRead() {
      const s = this._pkg, m = this._$.modal, ta = m.querySelector('textarea[name="pktext"]'), val = m.querySelector('.dval');
      if (!s) return;
      s.text = ta ? ta.value : s.text;
      if (!s.text.trim()) { val.textContent = T('pkg_need_text'); return; }
      if (this._storeMode !== 'shared') { val.textContent = T('pkg_need_int'); return; }
      val.textContent = T('pkg_reading');
      const r = await this._ws({ type: 'functions_board/parse_package', text: s.text });
      if (this._pkg !== s) return;
      const no = r && r.refused;
      if (no) {
        val.textContent = no.why === 'tag' ? T('pkg_r_tag', { tag: no.detail || '!', line: no.line || '?' })
          : no.why === 'too_large' ? T('pkg_r_big') : T('pkg_r_yaml', { line: no.line || '?', detail: no.detail || '' });
        return;
      }
      const read = readPackage(r && r.data, s.text);
      if (!read.items.length) { val.textContent = T('pkg_r_none'); return; }
      // made from a blueprint this home doesn't have: it can't be made (Home Assistant refuses it)
      const bps = [...new Set(read.items.filter((x) => x.needs).map((x) => `${x.kind}|${x.needs}`))];
      const have = new Set();
      for (const dom of [...new Set(bps.map((b) => b.split('|')[0]))]) {
        const l = await this._ws({ type: 'blueprint/list', domain: dom }, { optional: 'a home without blueprints of this kind has none to list', fallback: {} });
        Object.keys(l || {}).forEach((p) => have.add(`${dom}|${p}`));
      }
      s.read = read;
      s.name = read.name;
      s.bp = new Set(read.items.filter((x) => x.needs && !have.has(`${x.kind}|${x.needs}`)).map((x) => x.id));
      // each thing it uses: the home's own with the same id, if there is one
      s.map = {};
      read.uses.forEach((u) => { if (this._hass.states[u.id]) s.map[u.id] = u.id; });
      read.notify.forEach((n) => { if (this._notifyIds().includes(n)) s.map[n] = n; });
      read.devices.forEach((d) => { if (this._devMap.has(d)) s.map[d] = d; });
      read.areas.forEach((a) => { if (this._areaMap.has(a)) s.map[a] = a; });
      read.floors.forEach((f) => { if (this._floorMap.has(f)) s.map[f] = f; });
      read.labels.forEach((l) => { if (this._labelMap.has(l)) s.map[l] = l; });
      s.step = 'map';
      this._pkgMapShow();
      this._clock.after('focus', 50, () => { const i = m.querySelector('input[name="pkname"]'); if (i) i.focus(); });
    },
    _notifyIds() { return Object.keys((this._hass.services && this._hass.services.notify) || {}).filter((x) => !['send_message', 'persistent_notification', 'notify'].includes(x)).map((x) => 'notify.' + x).sort(); },
    _pkgKind(kind) {
      return ({ automation: () => T('pkg_kind_automation'), script: () => T('pkg_kind_script'), scene: () => T('pkg_kind_scene'), helper: () => T('pkg_kind_helper'), template: () => T('pkg_kind_template') }[kind] || (() => kind))();
    },
    // what it makes, what it uses (each with a pick), what it won't make, and what making it does
    _pkgMapShow() {
      const s = this._pkg, m = this._$.modal, r = s && s.read;
      if (!r) return;
      const icon = { automation: 'mdi:robot-outline', script: 'mdi:script-text-outline', scene: 'mdi:palette-outline', helper: 'mdi:tune-variant', template: 'mdi:code-braces' };
      const making = r.items.filter((x) => !s.bp.has(x.id));
      const items = making.map((x) => `<div class="pkitem" data-key="${esc(x.id)}"><ha-icon icon="${icon[x.kind]}"></ha-icon><span class="pkk">${esc(x.kind === 'helper' ? x.dom.replace(/_/g, ' ') : this._pkgKind(x.kind))}</span><span><b>${esc(x.name)}</b><small>${esc(x.id)}${x.kind === 'template' && x.cfg.attributes ? ' · ' + esc(T('pkg_tpl_attrs')) : ''}</small></span></div>`).join('');
      const opt = (v, text, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(text)}</option>`;
      const pickRow = (from, hint, choices) => {
        const cur = s.map[from] || '';
        const list = choices.map(([v, text]) => opt(v, text, v === cur)).join('');
        return `<div class="pkmap" data-key="${esc(from)}"><span><code>${esc(from)}</code>${hint ? `<small>${esc(hint)}</small>` : ''}</span>`
          + `<select name="pkmap" data-from="${esc(from)}" aria-label="${esc(from)}">${opt('', T('pkg_pick'), !cur)}${list}${opt('=', T('pkg_leave', { id: from }), cur === '=')}</select></div>`;
      };
      const entChoices = (u) => pkgCandidates(u, this._hass.states).map((k) => [k, `${this._nameOf(k)} (${k})${k === u.id ? ' ' + T('pkg_same') : ''}`]);
      const usesHtml = r.uses.map((u) => pickRow(u.id, u.hint, entChoices(u))).join('');
      const notifyHtml = r.notify.map((n) => pickRow(n, T('sh_hint_notify'), this._notifyIds().map((k) => [k, k]))).join('');
      const devHtml = r.devices.map((d) => pickRow(d, '', this._devs.map((x) => [x.id, x.name_by_user || x.name || x.id]).sort((a, b) => a[1].localeCompare(b[1])))).join('');
      const tgtHtml = r.areas.map((a) => pickRow(a, T('sh_k_area'), [...this._areaMap.values()].map((x) => [x.area_id, x.name])))
        .concat(r.floors.map((f) => pickRow(f, T('sh_k_floor'), [...this._floorMap.values()].map((x) => [x.floor_id, x.name]))))
        .concat(r.labels.map((l) => pickRow(l, T('sh_k_label'), this._labels.map((x) => [x.label_id, x.name])))).join('');
      const skipped = r.skipped.concat(r.items.filter((x) => s.bp.has(x.id)).map((x) => ({ what: x.name, why: T('pkg_needs_bp', { path: x.needs }) })));
      const all = [...r.uses.map((u) => u.id), ...r.notify, ...r.devices, ...r.areas, ...r.floors, ...r.labels];
      const unset = all.filter((k) => !s.map[k] || s.map[k] === '=').length;
      m.hidden = false;
      const html = `<div class="dlg pkgdlg" role="dialog" aria-label="${esc(T('pkg_h2', { name: s.name }))}"><h3>${esc(T('pkg_h2', { name: r.name }))}</h3>`
        + `<label>${T('name')}<input name="pkname" value="${esc(s.name)}"></label>`
        + `<h4>${T('pkg_makes_h')}</h4><div>${items}</div>`
        + `<h4>${T('pkg_uses_h')}</h4>${usesHtml || notifyHtml ? `<div>${usesHtml}${notifyHtml}</div>` : `<p class="hint">${T('pkg_uses_none')}</p>`}`
        + (devHtml ? `<h4>${T('pkg_dev_h')}</h4><div>${devHtml}</div><p class="hint">${T('pkg_dev_note')}</p>` : '')
        + (tgtHtml ? `<h4>${T('pkg_area_h')}</h4><div>${tgtHtml}</div>` : '')
        + (skipped.length ? `<h4>${T('pkg_skip_h')}</h4><div>${skipped.map((x, i) => `<div class="pkitem pkno" data-key="skip${i}"><span class="pkk">${esc(x.what)}</span><span>${esc(x.why)}</span></div>`).join('')}</div>` : '')
        + (unset ? `<div class="dwarn"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(P('pkg_unset_n', unset))}</span></div>` : '')
        + `<p class="hint">${esc(P('pkg_will_n', making.length))}</p>`
        + `<div class="dval" role="alert"></div><div class="btns"><button data-act="pkg-back">${T('pkg_back')}</button><button data-act="modal-cancel">${T('cancel')}</button><button class="primary" data-act="pkg-make"${making.length ? '' : ' disabled'}>${T('pkg_make')}</button></div></div>`;
      this._put(m, html);
    },
    _pkgBack() { const s = this._pkg; if (!s || s.mode !== 'import') return; s.step = 'read'; this._pkgReadShow(); },
    // a template helper made through its own setup in Settings (Home Assistant's template config flow)
    async _pkgTemplate(dom, cfg) {
      const f0 = await this._api('POST', 'config/config_entries/flow', { handler: 'template', show_advanced_options: true });
      let step = f0;
      if (step && step.type === 'menu') step = await this._api('POST', `config/config_entries/flow/${encodeURIComponent(step.flow_id)}`, { next_step_id: dom });
      const schema = (step && Array.isArray(step.data_schema) ? step.data_schema : []);
      const top = new Set(schema.map((f) => f && f.name)), body = {};
      Object.entries({ name: cfg.name, state: cfg.state, unit_of_measurement: cfg.unit_of_measurement, device_class: cfg.device_class, state_class: cfg.state_class })
        .forEach(([k, v]) => { if (v != null && v !== '' && top.has(k)) body[k] = v; });
      // availability is in the flow's own section (additional_options) in Home Assistant 2026.11
      if (cfg.availability) {
        const sec = schema.find((f) => f && Array.isArray(f.schema) && f.schema.some((x) => x && x.name === 'availability'));
        if (sec) body[sec.name] = { availability: cfg.availability }; else if (top.has('availability')) body.availability = cfg.availability;
      }
      const fin = await this._api('POST', `config/config_entries/flow/${encodeURIComponent(step.flow_id)}`, body);
      if (!fin || fin.type !== 'create_entry') {
        if (step && step.flow_id) await this._api('DELETE', `config/config_entries/flow/${encodeURIComponent(step.flow_id)}`, null, { optional: 'a flow that ended has nothing to cancel', fallback: null });
        throw new Error((fin && fin.errors && Object.values(fin.errors).join(', ')) || (fin && fin.type) || 'not made');
      }
      return (fin.result && fin.result.entry_id) || fin.entry_id || null;
    },
    // a new id, not taken: a script's own (it gives the script its entity id); an automation's and a scene's (timestamps)
    _pkgFreeScript(key, taken) {
      const base = slugify(key) || 'script';
      let id = base;
      for (let n = 2; this._hass.states['script.' + id] || this._entMap.has('script.' + id) || taken.has('script.' + id); n++) id = `${base}_${n}`;
      return id;
    },
    _pkgGuess(dom, name, taken) {
      const base = slugify(name) || dom;
      let id = `${dom}.${base}`;
      for (let n = 2; this._hass.states[id] || this._entMap.has(id) || taken.has(id); n++) id = `${dom}.${base}_${n}`;
      return id;
    },
    async _pkgFind(test, tries = 30) {
      for (let i = 0; i < tries; i++) {
        this._store.changed('reg');
        await this._regNow();
        const e = this._ents.find(test);
        if (e) return e.entity_id;
        await this._clock.pause(200);
      }
      return null;
    },
    async _pkgMake() {
      if (!this._full()) { this._toast(T('full_manager_only_switch_it')); return; }
      const s = this._pkg, m = this._$.modal, val = m.querySelector('.dval'), btn = m.querySelector('[data-act="pkg-make"]');
      if (!s || !s.read) return;
      const nm = m.querySelector('input[name="pkname"]');
      s.name = (nm ? nm.value : s.name).trim();
      if (!s.name) { if (nm) nm.focus(); return; }
      const clash = this._labels.find((l) => String(l.name).toLowerCase() === s.name.toLowerCase());
      if (clash) { this._nameClash(clash); return; }
      btn.disabled = true;
      const plan = { name: s.name, items: s.read.items.filter((x) => !s.bp.has(x.id)), map: Object.assign({}, s.map) };
      let st;
      try { st = await this._pkgBuild(plan, (i, n, what) => { val.textContent = T('pkg_making', { what, i, n }); }); }
      catch (e) {
        const why = (e && (e.message || e.code)) || String(e);
        val.textContent = e && e.left && e.left.length ? T('pkg_failed_left', { what: (e && e.what) || s.name, e: why, list: e.left.join(', ') }) : T('pkg_failed', { what: (e && e.what) || s.name, e: why });
        btn.disabled = false;
        return;
      }
      this._closeModal();
      this._pkg = null;
      this._history({
        label: st.fn.lid, text: T('pkg_step', { name: plan.name }),
        check: async (dir) => dir !== 'redo' || !this._labels.some((l) => String(l.name).toLowerCase() === plan.name.toLowerCase()),
        undo: async () => { const left = await this._pkgUnmake(st.made, st.fn, plan.name); if (left.length) this._toast(T('pkg_undo_left', { list: left.join(', ') })); },
        redo: async () => { st = await this._pkgBuild(plan, () => {}); this._open(st.fn.lid); },
      });
      await this._loadRegistries();
      this._open(st.fn.lid);
      this._toast(T('pkg_done', { name: plan.name, n: this._pkgCount(st.made) }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
    // make what a package holds, as a new function: everything or nothing (what was made is taken away if one fails)
    async _pkgBuild(plan, say) {
      // helpers first, then template helpers, scripts, scenes and automations: each may read what came before
      const order = { helper: 0, template: 1, script: 2, scene: 3, automation: 4 };
      const items = plan.items.slice().sort((a, b) => order[a.kind] - order[b.kind]);
      const map = new Map(), want = new Map(), taken = new Set(), made = [];
      Object.entries(plan.map).forEach(([from, to]) => { if (to && to !== '=') map.set(from, to); });
      let fn = null, x = null;
      try {
        fn = await this._createFn({ name: plan.name, icon: 'mdi:package-variant-closed', color: null, desc: '', cats: true });
        // the id each thing will have, before anything is made: a script names its own; the rest are guessed, then checked
        const oid = new Map();
        items.forEach((y) => {
          let id;
          if (y.kind === 'script') { const o = this._pkgFreeScript(y.key, taken); oid.set(y, o); id = 'script.' + o; }
          else if (y.kind === 'helper') id = this._pkgGuess(y.dom, (y.cfg && y.cfg.name) || y.key, taken);
          else id = this._pkgGuess(y.dom, y.kind === 'template' ? y.name : y.kind === 'scene' ? y.cfg.name || y.name : y.cfg.alias || y.name, taken);
          taken.add(id); want.set(y.id, id); map.set(y.id, id);
        });
        for (let i = 0; i < items.length; i++) {
          x = items[i];
          say(i + 1, items.length, x.name);
          if (x.kind === 'helper') {
            const it = await this._ws(helperCreate(x.dom, x.key, x.cfg));
            const d = { kind: 'helper', dom: x.dom, oid: it.id, entity_id: null, name: x.name };
            made.push(d);
            d.entity_id = await this._pkgFind((e) => e.platform === x.dom && e.unique_id === it.id);
            if (d.entity_id) map.set(x.id, d.entity_id);
          } else if (x.kind === 'template') {
            const cfg = placeItem(x, map);
            const d = { kind: 'template', entry: await this._pkgTemplate(x.dom, cfg), entity_id: null, name: x.name };
            made.push(d);
            d.entity_id = d.entry ? await this._pkgFind((e) => e.config_entry_id === d.entry) : null;
            if (d.entity_id) {
              map.set(x.id, d.entity_id);
              if (cfg.icon && !/\{[{%]/.test(cfg.icon)) await this._ws({ type: 'config/entity_registry/update', entity_id: d.entity_id, icon: cfg.icon });
            }
          } else if (x.kind === 'script') {
            await this._saveCfg('script', oid.get(x), placeItem(x, map));
            made.push({ kind: 'script', oid: oid.get(x), entity_id: want.get(x.id), name: x.name, item: x });
          } else {
            const id = String(Date.now()) + String(i);
            await this._saveCfg(x.kind, id, Object.assign(placeItem(x, map), { id }));
            const d = { kind: x.kind, oid: id, entity_id: null, name: x.name, item: x };
            made.push(d);
            for (let t = 0; t < 30 && !d.entity_id; t++) {
              const hit = Object.entries(this._hass.states).find(([k, st]) => k.startsWith(x.kind + '.') && st && st.attributes && String(st.attributes.id) === id);
              if (hit) d.entity_id = hit[0]; else await this._clock.pause(200);
            }
            if (d.entity_id) map.set(x.id, d.entity_id);
          }
        }
        x = null;
        // a guess that came out otherwise: what names it is saved again with the id it has
        const guessed = new Map([...map].map(([k, v]) => [k, want.has(k) ? want.get(k) : v]));
        for (const d of made.filter((y) => y.item)) {
          const now = placeItem(d.item, map);
          if (JSON.stringify(now) === JSON.stringify(placeItem(d.item, guessed))) continue;
          await this._saveCfg(d.kind, d.oid, d.kind === 'script' ? now : Object.assign(now, { id: d.oid }));
        }
        for (const d of made) if (d.entity_id) await this._bldLabel(d.entity_id, fn.lid);
      } catch (e) {
        const err = e instanceof Error ? e : new Error((e && (e.message || e.code)) || String(e));
        err.what = x ? x.name : plan.name;
        err.left = await this._pkgUnmake(made, fn, plan.name);
        throw err;
      }
      return { made, fn };
    },
    _pkgCount(made) {
      const c = (k) => made.filter((d) => d.kind === k).length;
      return [c('automation') && P('n_automations', c('automation')), c('script') && P('n_scripts', c('script')), c('scene') && P('sh_n_scenes', c('scene')),
        c('helper') && P('n_helpers', c('helper')), c('template') && P('sh_tpls_n', c('template'))].filter(Boolean).join(', ');
    },
    // everything an import made, taken away again (the newest first), and its function; what couldn't be, by name
    async _pkgUnmake(made, fn, name) {
      const left = [];
      for (const d of made.slice().reverse()) {
        try {
          if (d.kind === 'helper') await this._ws({ type: `${d.dom}/delete`, [d.dom + '_id']: d.oid });
          else if (d.kind === 'template') { if (d.entry) await this._api('DELETE', `config/config_entries/entry/${encodeURIComponent(d.entry)}`); }
          else await this._api('DELETE', `config/${d.kind}/config/${encodeURIComponent(d.oid)}`);
        } catch (e) { left.push(d.entity_id || d.name); }
      }
      this._store.changed('cfg:');
      if (fn) {
        try {
          this._takeOff(fn.lid);
          delete this._data.layouts[fn.lid];
          await this._dropCategories(fn.made);
          await this._ws({ type: 'config/label_registry/delete', label_id: fn.lid });
          this._save();
        } catch (e) { left.push(name); }
      }
      this._store.changed('reg');
      await this._regNow();
      return left;
    },
    // the fields a package's dialogs read as they change
    _pkgChange(t) {
      const s = this._pkg;
      if (!s) return false;
      if (t.name === 'pkanon' && s.mode === 'share') { s.anon = !!t.checked; this._pkgShareShow(); return true; }
      if (t.name === 'pkto' && s.mode === 'share') {
        const k = t.dataset.key, r = s.res && s.res.swaps.find((x) => (x.kind === 'word' ? 'word:' + x.from : x.from) === k);
        if (r && t.value.trim() === r.auto) delete s.swaps[k]; else s.swaps[k] = t.value;
        this._pkgShareShow();
        return true;
      }
      if (t.name === 'pkfile' && s.mode === 'import') { this._pkgFile(t); return true; }
      if (t.name === 'pkmap' && s.mode === 'import') { s.map[t.dataset.from] = t.value; this._pkgMapShow(); return true; }
      return false;
    },
    _pkgInput(t) {
      const s = this._pkg;
      if (!s || s.mode !== 'import') return false;
      if (t.name === 'pktext') { s.text = t.value; return true; }
      if (t.name === 'pkname') { s.name = t.value; return true; }
      return false;
    },
};
