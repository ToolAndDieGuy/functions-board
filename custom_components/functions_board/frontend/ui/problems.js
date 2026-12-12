import { EXACT_RE, HELPER_DOMAINS, HELPER_PLATFORMS, P, QUIET_DAYS, T, TGT_RE, analyze, bothWays, btn, cleanCheck, condText, dialog, dialogFoot, errText, esc, field, findContestedOutputs, findOrphanHelpers, findProblems, findQuietAutomations, fmtDurLong, markProblems, probKey, row, runCheck, sbxDoStep, sbxZwLabel, section, seg, shorten, splitDismissed, tabs, tag, toList, uid, unhtml } from '../lib/index.js';

export const problemsPart = {
    /* ======================================================================================================
       part: problems: problems and saved checks: counting, the drawer, dismissing, replaying checks Owns _probs,
       _checkRes, _probScanning, _chkEdit (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    _checkCompact() {
      // narrow board (phone, small dashboard column): the list becomes a drawer over the board, closed by default.
      // A detached or hidden board reports width 0: that says nothing about its size, so keep the mode.
      const w = this._$.board.clientWidth;
      if (!w || !this.isConnected) return;
      const c = w < 1000;
      if (c === !!this._compact) { this._barRoom(); return; }
      this._compact = c; this._listOpen = false; this._legendOpen = false;
      this._$.board.classList.toggle('compact', c);
      this._barRoom();
      this._renderList(); this._renderLegend();
      if (this._model && this._data) {
        // the board changed size class (window resized, phone rotated): use that size's own view
        const v = this._viewFor(this._model.label);
        if (v) { this._view = Object.assign({ x: 40, y: 40, k: 1 }, v); this._applyView(); } else this._fit();
      }
    },
    // on a narrow board the toolbar is a bar along the bottom: the board and its panels end above it, whatever its
    // height (a phone's gesture bar adds to it: the safe area)
    _barRoom() {
      const h = this._compact ? this._$.tools.offsetHeight : 0;
      if (this._compact && h) this._$.board.style.setProperty('--fb-barh', h + 'px');
      else this._$.board.style.removeProperty('--fb-barh');
    },
    /* ---------- saved checks (0.9.0): keep a sandbox run with what should come of it; replayed on the current
       configs after every change, a failing one is a problem ---------- */
    // the states a check starts from: the function's own entities and what they point at (big attributes left out)
    _checkStart(states) {
      const out = {}, m = this._model;
      if (!m) return out;
      [...m.nodes.keys()].filter((k) => EXACT_RE.test(k) && states[k]).forEach((k) => {
        const a = {};
        Object.entries(states[k].attributes || {}).forEach(([n, v]) => { try { if (JSON.stringify(v).length <= 400) a[n] = v; } catch (e) { /* not kept */ } });
        out[k] = { state: String(states[k].state), attributes: a };
      });
      return out;
    },
    _checkName(k) { return this._model && this._model.nodes.has(k) ? this._model.nodes.get(k).name : this._nameOf(k); },
    _chkStepText(s) {
      const nm = (k) => esc(this._checkName(k));
      if (s.op === 'set' && s.attrs && s.state == null) return T('chk_s_attr', { name: nm(s.id), what: esc(Object.entries(s.attrs).map(([k, v]) => `${k} ${v}`).join(', ')) });
      if (s.op === 'set') return T('chk_s_set', { name: nm(s.id), state: esc(s.attrs && s.attrs.event_type ? s.attrs.event_type : s.state) });
      if (s.op === 'press') return T('chk_s_press', { what: esc(((() => { try { const o = JSON.parse(s.key); return [o.type, o.subtype].filter(Boolean).join(' · '); } catch (e) { return ''; } })()) || '') });
      if (s.op === 'zwave') {
        const z = this._sbx && this._sbx.eng && this._sbx.eng.zw.get(s.dev), v = z && z.byId.get(s.id);
        return T('chk_s_zwave', { dev: nm('device:' + s.dev), what: esc((v && (v.label || v.property_name || v.property)) || s.id), val: esc(v ? sbxZwLabel(v, s.value) : String(s.value)) });
      }
      if (s.op === 'behave') return T('chk_s_behave', { name: nm(s.id), how: esc(s.how === 'slow' && s.ms ? `${s.how} (${fmtDurLong(s.ms)})` : s.how) });
      if (s.op === 'ha') return s.event === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts');
      if (s.op === 'webhook') return T('sbx_webhook_called', { id: esc(s.id) });
      if (s.op === 'tag') return T('sbx_tag_scanned', { tag: esc(s.tag) });
      if (s.op === 'calendar') return s.event === 'end' ? T('sbx_cal_ends', { name: nm(s.id), summary: esc(s.summary) }) : T('sbx_cal_starts', { name: nm(s.id), summary: esc(s.summary) });
      if (s.op === 'say') return T('sbx_said', { s: esc(s.text) });
      if (s.op === 'event') return T('chk_s_event', { type: esc(s.type) });
      if (s.op === 'mqtt') return T('chk_s_mqtt', { topic: esc(s.topic), payload: esc(shorten(s.payload, 40)) });
      if (s.op === 'run') return T('chk_s_run', { name: nm(s.id) });
      if (s.op === 'advance') return T('chk_s_advance', { dur: esc(fmtDurLong(s.ms)) });
      return T('chk_s_next');
    },
    // what the run in the sandbox suggests checking: states that changed, and how each automation and script ended
    _checkSuggest() {
      const g = this._sbx, eng = g.eng, out = [];
      // what the function changed (whatever you set yourself is a step, not an outcome), as it ended
      const byFn = new Set(eng.log.filter((e) => e.kind === 'state' && e.by !== 'you' && EXACT_RE.test(e.key || '') && !/^(automation|script)\./.test(e.key)).map((e) => e.key));
      byFn.forEach((k) => { const v = eng.get(k); if (v) out.push({ x: { k: 'state', id: k, state: String(v.state) }, on: true }); });
      const runs = new Map();
      eng.log.filter((e) => e.kind === 'run').forEach((e) => { const r = runs.get(e.key) || []; r.push(e.outcome); runs.set(e.key, r); });
      runs.forEach((r, k) => { if (r.includes('finished')) out.push({ x: { k: 'ran', id: k }, on: true }); else if (r.includes('stopped')) out.push({ x: { k: 'stopped', id: k }, on: true }); });
      [...this._model.nodes.values()].filter((n) => n.kind === 'member' && /^(automation|script)$/.test(n.domain) && !runs.has(n.key)).forEach((n) => out.push({ x: { k: 'notran', id: n.key }, on: false }));
      return out;
    },
    _renderChecks(soft) {
      const box = this._$.drawer.querySelector('.sbchk'), g = this._sbx;
      if (!box || !g) return;
      const label = g.label, list = this._ver ? [] : this._checksOf(label), have = this._checkRes.get(label) || {}, res = have.res || new Map();
      const can = !this._ver && !!g.rec && g.rec.steps.length > 0, sig = [list.length, can, have.at || 0].join('|');
      if (soft && box.dataset.sig === sig) return;
      box.dataset.sig = sig;
      const mark = (c) => {
        const r = res.get(c.id);
        if (r) {
          if (r.unsure) return `<span class="ckst unsure" title="${esc(r.unsure)}">?</span>`;
          return r.ok ? `<span class="ckst ok" title="${T('chk_passes')}">&#10003;</span>` : `<span class="ckst bad" title="${T('chk_fails')}">&#10005;</span>`;
        }
        return `<span class="ckst muted" title="${T('chk_not_run')}">·</span>`;
      };
      const ckRow = (c) => `<div class="ckrow" data-id="${esc(c.id)}">${mark(c)}<span class="ckname" title="${esc(c.steps.map((x) => unhtml(this._chkStepText(x))).join(' → '))}">${esc(c.name)}</span><button class="ib" data-act="chk-run" data-id="${esc(c.id)}" title="${T('chk_run_t')}"><ha-icon icon="mdi:play-circle-outline"></ha-icon></button><button class="ib" data-act="chk-replay" data-id="${esc(c.id)}" title="${T('chk_replay_t')}"><ha-icon icon="mdi:movie-open-play-outline"></ha-icon></button><button class="ib" data-act="chk-edit" data-id="${esc(c.id)}" title="${T('chk_edit_t')}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button><button class="ib" data-act="chk-export" data-id="${esc(c.id)}" title="${T('chk_export_t')}"><ha-icon icon="mdi:export-variant"></ha-icon></button><button class="ib" data-act="chk-del" data-id="${esc(c.id)}" title="${T('chk_del_t')}"><ha-icon icon="mdi:delete-outline"></ha-icon></button></div>`;
      this._put(box, this._ver ? '' : `<div class="ckhead"><span>${P('chk_n', list.length)}</span>${list.length ? `<button class="ib" data-act="chk-run" title="${T('chk_run_all_t')}"><ha-icon icon="mdi:play-box-multiple-outline"></ha-icon></button>` : ''}<button class="chip" data-act="chk-save"${can ? '' : ' disabled'} title="${can ? T('chk_save_t') : T('chk_save_none')}"><ha-icon icon="mdi:content-save-check-outline"></ha-icon>${T('chk_save')}</button><button class="ib" data-act="chk-import" title="${T('chk_import_t')}"><ha-icon icon="mdi:import"></ha-icon></button></div>${list.map(ckRow).join('')}`);
    },
    _checkSaveDlg() {
      const g = this._sbx;
      if (!g || !g.rec || !g.rec.steps.length || this._ver) return;
      const sug = this._checkSuggest(), m = this._$.modal;
      this._chkDraft = { sug };
      m.hidden = false;
      m.innerHTML = dialog({
        cls: 'ckdlg', icon: 'mdi:clipboard-check-outline', title: T('chk_save_h'), lead: T('chk_save_lead'),
        body: ''
          + field({ label: T('chk_name'), control: `<input name="ckname" maxlength="160" value="${esc(unhtml(this._chkStepText(g.rec.steps[0])))}">` })
          + section({ title: T('chk_steps_h'), body: `<ol class="cksteps">${g.rec.steps.map((x) => `<li>${this._chkStepText(x)}</li>`).join('')}</ol>` })
          + section({ title: T('chk_expect_h'), body: sug.length ? sug.map((s, i) => `<label class="chk"><input type="checkbox" name="ckx" value="${i}"${s.on ? ' checked' : ''}>${this._expText(s.x)}</label>`).join('') : `<p class="muted">${T('chk_expect_none')}</p>` })
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-save-go', text: T('chk_save_b') } }),
      });
      const n = m.querySelector('input[name="ckname"]'); if (n) { n.focus(); n.select(); }
    },
    _checkSaveGo() {
      const g = this._sbx, m = this._$.modal, d = this._chkDraft;
      if (!g || !d) return;
      const expect = [...m.querySelectorAll('input[name="ckx"]:checked')].map((x) => d.sug[+x.value].x);
      if (!expect.length) { m.querySelector('.dval').textContent = T('chk_pick_one'); return; }
      const c = cleanCheck({ id: uid(), name: m.querySelector('input[name="ckname"]').value.trim() || T('chk_default'), at: g.rec.at, start: g.rec.start, items: g.rec.items, steps: g.rec.steps, answers: g.rec.answers, expect });
      if (!c) { m.querySelector('.dval').textContent = T('chk_cant'); return; }
      const label = g.label;
      this._setChecks(label, this._checksOf(label).concat([c]));
      this._save();
      this._closeModal();
      this._toast(T('chk_saved', { name: c.name }));
      this._renderChecks();
      this._runChecks(label, [c.id], true);
    },
    _checkDel(id) {
      const label = this._data.ui.current, cur = this._checksOf(label), c = cur.find((x) => x.id === id);
      if (!c) return;
      this._setChecks(label, cur.filter((x) => x.id !== id));
      const r = this._checkRes.get(label); if (r) r.res.delete(id);
      this._save();
      this._renderChecks();
      this._applyCheckProblems(label);
      this._toast(T('chk_deleted', { name: c.name }));
    },
    _checksSoon(label) { this._clock.after('checks', 400, () => this._runChecks(label)); },
    _clearCheckRes(label) { this._checkRes.delete(label); },
    _checkCovered(label, k) {
      if (!k.startsWith('c_')) return true;
      const ci = k.indexOf('|check:'), cid = ci > 0 ? k.slice(ci + 7) : '';
      if (!cid || !this._checksOf(label).some((c) => c.id === cid)) return true;
      const rec = this._checkRes.get(label);
      return !!(rec && rec.res.has(cid));
    },
    // ---- editing a saved check (0.11.2): its name, its steps (order, values, taking one out) and what it expects
    // (each one's state, taking one out, adding one); saved through cleanCheck as a new one is
    _checkEditDlg(id) {
      const c = this._checksOf(this._data.ui.current).find((x) => x.id === id);
      if (!c || this._ver) return;
      this._chkEdit = { id, c: JSON.parse(JSON.stringify(c)) };
      this._checkEditDraw();
      const n = this._$.modal.querySelector('input[name="ckname"]'); if (n) n.focus();
    },
    // what's typed in the dialog, into the draft (before it's drawn again or saved)
    _checkEditRead() {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      const n = m.querySelector('input[name="ckname"]'); if (n) d.c.name = n.value;
      m.querySelectorAll('input[data-ckst]').forEach((x) => {
        const s = d.c.steps[+x.dataset.ckst];
        if (!s) return;
        if (s.op === 'set' && !(s.attrs && s.state == null)) s.state = x.value;
        else if (s.op === 'advance') { const v = parseFloat(x.value); if (isFinite(v) && v >= 0) s.ms = Math.round(v * 1000); }
        else if (s.op === 'event') s.type = x.value;
      });
      m.querySelectorAll('input[data-ckx]').forEach((x) => { const e = d.c.expect[+x.dataset.ckx]; if (e && e.k === 'state') e.state = x.value; });
    },
    _checkEditDraw() {
      const d = this._chkEdit, m = this._$.modal, c = d.c;
      const stepField = (i, s) => (s.op === 'set' && !(s.attrs && s.state == null) ? `<input data-ckst="${i}" aria-label="${esc(T('chk_e_value', { name: this._checkName(s.id) }))}" value="${esc(s.state == null ? '' : s.state)}">`
        : s.op === 'advance' ? `<input data-ckst="${i}" type="number" min="0" step="1" aria-label="${esc(T('chk_e_seconds'))}" value="${Math.round((s.ms || 0) / 1000)}"><span class="muted">${T('chk_e_s')}</span>`
          : s.op === 'event' ? `<input data-ckst="${i}" aria-label="${esc(T('sbx_event_type'))}" value="${esc(s.type || '')}">` : '');
      const off = (x) => (x ? ' disabled' : '');
      const steps = c.steps.map((s, i) => `<li class="ckeo" data-key="st${i}"><span class="cket">${this._chkStepText(s)}</span>${stepField(i, s)}`
        + `<button class="ib" data-act="chk-st-up" data-i="${i}" title="${esc(T('chk_e_up'))}"${off(i === 0)}><ha-icon icon="mdi:arrow-up"></ha-icon></button>`
        + `<button class="ib" data-act="chk-st-down" data-i="${i}" title="${esc(T('chk_e_down'))}"${off(i === c.steps.length - 1)}><ha-icon icon="mdi:arrow-down"></ha-icon></button>`
        + `<button class="ib" data-act="chk-st-del" data-i="${i}" title="${esc(T('chk_e_drop_step'))}"${off(c.steps.length < 2)}><ha-icon icon="mdi:close"></ha-icon></button></li>`).join('');
      const exps = c.expect.map((x, i) => `<li class="ckeo" data-key="x${i}"><span class="cket">${x.k === 'state' ? T('chk_x_state', { name: esc(this._checkName(x.id)), state: '' }) : this._expText(x)}</span>${x.k === 'state' ? `<input data-ckx="${i}" aria-label="${esc(T('chk_e_state'))}" value="${esc(x.state)}">` : ''}`
        + `<button class="ib" data-act="chk-x-del" data-i="${i}" title="${esc(T('chk_e_drop_x'))}"${off(c.expect.length < 2)}><ha-icon icon="mdi:close"></ha-icon></button></li>`).join('');
      // what an expectation can be about: what it starts from, what took part, and what's on the board
      const ids = [...new Set(Object.keys(c.start).concat(c.items, this._model ? [...this._model.nodes.keys()].filter((k) => !k.includes(':')) : []))].sort((a, b) => this._checkName(a).localeCompare(this._checkName(b)));
      const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
      m.hidden = false;
      m.innerHTML = dialog({
        cls: 'ckdlg', icon: 'mdi:clipboard-edit-outline', title: T('chk_edit_h'), lead: T('chk_edit_lead'), wide: true,
        body: ''
          + field({ label: T('chk_name'), control: `<input name="ckname" maxlength="160" value="${esc(c.name)}">` })
          + section({ title: T('chk_steps_h'), body: `<ol class="cksteps cked">${steps}</ol>` })
          + section({ title: T('chk_expect_h'), body: `<ul class="cksteps cked">${exps}</ul>` })
          + `<div class="ckadd"><select name="ckxk" aria-label="${esc(T('chk_e_kind'))}">${opt('state', T('chk_e_k_state'))}${opt('ran', T('chk_e_k_ran'))}${opt('stopped', T('chk_e_k_stopped'))}${opt('notran', T('chk_e_k_notran'))}</select>`
          + `<select name="ckxid" aria-label="${esc(T('chk_e_what'))}">${ids.map((k) => opt(k, this._checkName(k))).join('')}</select><input name="ckxs" aria-label="${esc(T('chk_e_state'))}" placeholder="${esc(T('chk_e_state'))}"><button class="chip" data-act="chk-x-add">${T('chk_e_add')}</button></div>`
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-edit-go', text: T('save') } }),
      });
    },
    _checkEditMove(i, by) {
      const d = this._chkEdit;
      if (!d) return;
      this._checkEditRead();
      const st = d.c.steps, j = i + by;
      if (j < 0 || j >= st.length) return;
      [st[i], st[j]] = [st[j], st[i]];
      this._checkEditDraw();
    },
    _checkEditDrop(what, i) {
      const d = this._chkEdit;
      if (!d || d.c[what].length < 2) return;
      this._checkEditRead();
      d.c[what].splice(i, 1);
      this._checkEditDraw();
    },
    _checkEditAdd() {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      this._checkEditRead();
      const k = m.querySelector('select[name="ckxk"]').value, id = m.querySelector('select[name="ckxid"]').value, st = m.querySelector('input[name="ckxs"]').value.trim();
      if (!id) return;
      if (k === 'state' && !st) { m.querySelector('.dval').textContent = T('chk_e_need_state'); return; }
      if (k !== 'state' && !/^(automation|script)\./.test(id)) { m.querySelector('.dval').textContent = T('chk_e_need_run'); return; }
      d.c.expect.push(k === 'state' ? { k, id, state: st } : { k, id });
      this._checkEditDraw();
    },
    _checkEditGo() {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      this._checkEditRead();
      const c = cleanCheck(Object.assign({}, d.c, { name: (d.c.name || '').trim() || T('chk_default') }));
      if (!c) { m.querySelector('.dval').textContent = T('chk_cant'); return; }
      const label = this._data.ui.current;
      this._setChecks(label, this._checksOf(label).map((x) => (x.id === d.id ? c : x)));
      const r = this._checkRes.get(label); if (r) r.res.delete(d.id);
      this._chkEdit = null;
      this._save();
      this._closeModal();
      this._toast(T('chk_edited', { name: c.name }));
      this._renderChecks();
      this._runChecks(label, [c.id], true);
    },
    // ---- sharing one (0.11.2): as text to copy, and back in from text (cleanCheck takes what's safe of it)
    _checkExport(id) {
      const c = this._checksOf(this._data.ui.current).find((x) => x.id === id);
      if (!c) return;
      const out = Object.assign({ functions_board_check: 1 }, c);
      delete out.id;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({
        cls: 'ckdlg', icon: 'mdi:export', title: T('chk_export_h', { name: esc(c.name) }), lead: T('chk_export_lead'),
        body: ''
          + `<textarea class="ckjson" readonly rows="12" aria-label="${esc(T('chk_export_h', { name: c.name }))}">${esc(JSON.stringify(out, null, 2))}</textarea>`
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'close', primary: { act: 'chk-copy', text: T('chk_copy') } }),
      });
      const t = m.querySelector('textarea'); if (t) { t.focus(); t.select(); }
    },
    async _checkCopy() {
      const m = this._$.modal, t = m.querySelector('textarea.ckjson');
      if (!t) return;
      try { await navigator.clipboard.writeText(t.value); m.querySelector('.dval').textContent = T('chk_copied'); }
      catch (e) { t.focus(); t.select(); m.querySelector('.dval').textContent = T('chk_copy_by_hand'); }
    },
    _checkImportDlg() {
      if (this._ver) return;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({
        cls: 'ckdlg', icon: 'mdi:import', title: T('chk_import_h'), lead: T('chk_import_lead'),
        body: ''
          + `<textarea class="ckjson" rows="12" aria-label="${esc(T('chk_import_h'))}" placeholder="{ &quot;functions_board_check&quot;: 1, … }"></textarea>`
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-import-go', text: T('chk_import_b') } }),
      });
      const t = m.querySelector('textarea'); if (t) t.focus();
    },
    _checkImportGo() {
      const m = this._$.modal, t = m.querySelector('textarea.ckjson'), say = (x) => { m.querySelector('.dval').textContent = x; };
      if (!t) return;
      let o;
      try { o = JSON.parse(t.value); } catch (e) { say(T('chk_import_bad')); return; }
      if (!o || typeof o !== 'object' || o.functions_board_check !== 1) { say(T('chk_import_bad')); return; }
      const c = cleanCheck(Object.assign({}, o, { id: uid() }));
      if (!c) { say(T('chk_cant')); return; }
      const label = this._data.ui.current;
      this._setChecks(label, this._checksOf(label).concat([c]));
      this._save();
      this._closeModal();
      this._toast(T('chk_imported', { name: c.name }));
      this._renderChecks();
      this._runChecks(label, [c.id], true);
    },
    // replay checks on the function's current configs; results kept until the configs change. given: the configs
    // the scan already read (another function's)
    async _runChecks(label, ids, force, given) {
      const list = this._checksOf(label).filter((c) => !ids || ids.includes(c.id));
      if (!list.length || this._ver) return;
      const gen = this._cfgGen || 0, have = this._checkRes.get(label);
      if (!force && have && have.gen === gen && list.every((c) => have.res.has(c.id))) return;
      const members = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).filter((e) => /^(automation|script)\./.test(e));
      const cfgOf = new Map((given || []).map((x) => [x.id, x.cfg]));
      const itemsFor = async (c) => {
        const ids = [...new Set(members.concat(c.items || []))];
        const cfgs = await Promise.all(ids.map((e) => (cfgOf.has(e) ? cfgOf.get(e) : this._fetchConfig(e))));
        return ids.map((e, i) => ({ id: e, cfg: cfgs[i] })).filter((x) => x.cfg);
      };
      const itemsList = await Promise.all(list.map((c) => itemsFor(c)));
      const seenItems = new Map();
      itemsList.forEach((items) => items.forEach((x) => { if (!seenItems.has(x.id)) seenItems.set(x.id, x.cfg); }));
      const known = (x) => this._known(x);
      const allRefs = [...seenItems.entries()].flatMap(([id, cfg]) => analyze(cfg, id.startsWith('script.'), known).refs);
      await this._reachPrep(allRefs);
      const resolve = (ref) => { if (ref.startsWith('device:')) return this._ents.filter((e) => e.device_id === ref.slice(7)).map((e) => e.entity_id); const t = this._tgt.get(ref); return t ? t.entities : []; };
      const candIds = new Set(this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id));
      allRefs.forEach((r) => { if (EXACT_RE.test(r.ref)) candIds.add(r.ref); this._reached(r).forEach((x) => candIds.add(x)); });
      list.forEach((c) => {
        Object.keys(c.start || {}).forEach((k) => { if (EXACT_RE.test(k)) candIds.add(k); });
        (c.expect || []).forEach((x) => { if (x && EXACT_RE.test(x.id || '')) candIds.add(x.id); });
      });
      const o = { states: this._hass.states, tz: this._hass.config && this._hass.config.time_zone, haVersion: this._hass.config && this._hass.config.version, tpl: (t, v, e, o) => this._sbxTpl(t, v, e, o), resolve,
        fetch: (id) => this._fetchConfig(id), name: (id) => this._boxName(id), condText: (c) => condText(c, (x) => this._boxName(x)),
        entityOf: (x) => this._entOfReg(x), scene: (id) => this._sceneCfg(id), derived: await this._followRules([...candIds].map((k) => [k, { kind: 'member' }]), this._hass.states) };
      const rec = !force && have && have.gen === gen ? have : { gen, res: new Map(ids && have?.gen === gen ? have.res : []) };
      for (let idx = 0; idx < list.length; idx++) {
        const c = list[idx], items = itemsList[idx];
        try {
          const cfgs = items.map((x) => x.cfg);
          const r = await runCheck(c, Object.assign({ items, devMqtt: (await this._devTrigs(this._devIdsIn(cfgs, true), true)).mqtt, zwave: await this._zwFor(this._zwDevIds(cfgs)), devOf: (e) => this._devOfEnt(e) }, o));
          rec.res.set(c.id, { ok: r.ok, unsure: r.unsure, res: r.res });
        }
        catch (e) { rec.res.set(c.id, { ok: false, unsure: errText(e), res: [] }); }
      }
      if (gen !== (this._cfgGen || 0)) return;
      rec.at = Date.now();
      this._checkRes.set(label, rec);
      this._applyCheckProblems(label);
      if (this._sbx && this._sbx.label === label) this._renderChecks();
      return rec;
    },
    _checkProblems(label) {
      const r = this._checkRes.get(label), out = [];
      if (!r) return out;
      this._checksOf(label).forEach((c) => {
        const x = r.res.get(c.id);
        if (!x || x.ok) return;
        if (x.unsure) { out.push({ sev: 'warn', kind: 'c_unsure', ref: 'check:' + c.id, by: [], name: c.name, detail: x.unsure }); return; }
        const i = x.res.findIndex((y) => !y.ok);
        out.push({ sev: 'error', kind: 'c_failed', ref: 'check:' + c.id, by: [], name: c.name, detail: i >= 0 ? unhtml(this._expText(c.expect[i], x.res[i].got)) : '' });
      });
      return out;
    },
    _applyCheckProblems(label) {
      const m = this._model;
      if (!m || m.label !== label || this._ver) return;
      const all = (m.problems || []).concat(m.dismissed || [], m.ignored || []).filter((p) => !/^c_/.test(p.kind)).concat(this._checkProblems(label))
        .sort((x, y) => (x.sev === y.sev ? 0 : x.sev === 'error' ? -1 : 1));
      // checks' results are only known once they've run; quiet-automation and orphan-helper dismissals stay until undone
      const sp = this._splitProbs(label, all, (k) => !k.startsWith('q|') && !k.startsWith('o|') && (this._probHome || !k.startsWith('e_contest|')) && this._checkCovered(label, k));
      m.problems = sp.shown; m.dismissed = sp.hidden; m.ignored = sp.ignored || [];
      markProblems(m.nodes, m.edges, m.problems);
      this._noteProblems(label, m.problems);
      this._renderHeader();
      if (this._drawer && this._drawer.mode === 'problems') this._openProblems(!!this._drawer.dismissed);
    },
    // a check played in the sandbox, step by step on the board: its states, its clock, its steps, its answers
    async _checkReplay(id) {
      const label = this._data.ui.current, c = this._checksOf(label).find((x) => x.id === id);
      if (!c || !this._model) return;
      if (this._sbxOn()) this._closeDrawer();
      await this._openSandbox({ check: c });
      for (const s of c.steps) {
        if (!this._sbxOn()) return;
        const g = this._sbx;
        await this._sbxDo((e) => { this._sbxRec(s); return sbxDoStep(e, s); });
        if (this._sbx !== g) return;
        if (!(await this._clock.sleep(300))) return;
      }
      this._toast(T('chk_replayed', { name: c.name }));
    },

    /* ---------- problems (0.9.0) ---------- */
    _probCtx(label) {
      const L = this._layout(label), svcs = this._hass.services || {};
      return {
        state: (id) => this._hass.states[id], ent: (id) => this._entMap.get(id), dev: (id) => this._devMap.get(id),
        area: (id) => this._areaMap && this._areaMap.get(id), floor: (id) => this._floorMap && this._floorMap.get(id), label: (id) => this._labelMap.get(id),
        service: (d, s) => !!(svcs[d] && svcs[d][s]), paused: Array.isArray(L.paused) && L.paused.length > 0,
      };
    },
    // a function's problems, without the ones dismissed; keeps the dismissals' bookkeeping (and saves it)
    _splitProbs(label, problems, covers) {
      const L = this._liveLayout(label);
      if (!(L.dismissed || []).length) return { shown: problems, hidden: [], ignored: [] };
      const r = splitDismissed(problems, L.dismissed, Date.now(), covers);
      if (r.changed) { L.dismissed = r.dismissed; this._save(); }
      return r;
    },
    // how: 'off' dismisses, 'back' brings back, 'ever' ignores for good (0.11.1), 'unever' makes every one ignored for
    // good a plain dismissal again (k unused)
    _probDismiss(k, how, home = this._drawer?.home) {
      const m = this._model, label = this._data.ui.current;
      if (!m || m.label !== label || this._ver) return;
      const ui = this._data.ui;
      if (home && !ui.homeHealth) ui.homeHealth = {};
      const L = home ? ui.homeHealth : this._liveLayout(label), all = (m.problems || []).concat(m.dismissed || [], m.ignored || []), p = all.find((x) => probKey(x) === k);
      const was = (L.dismissed || []).find((d) => d.k === k);
      if (how === 'unever') L.dismissed = (L.dismissed || []).map((d) => (d.ever ? { k: d.k, at: d.at } : d));
      else {
        L.dismissed = (L.dismissed || []).filter((d) => d.k !== k);
        if (how === 'off') L.dismissed.push({ k, at: Date.now() });
        if (how === 'ever') L.dismissed.push({ k, at: Date.now(), ever: true });
      }
      this._save();
      if (home) {
        if (this._drawer?.home) this._openProblems(this._drawer.dismissed && this._orphOf(null).hidden.length > 0, true);
        if (how === 'off' || how === 'ever') this._toast(how === 'off' ? T('prob_dismissed_toast') : T('prob_ignored_toast'),
          [{ text: T('undo'), fn: () => this._probDismiss(k, was ? (was.ever ? 'ever' : 'off') : 'back', true) }]);
        return;
      }
      const sp = splitDismissed(all, L.dismissed, Date.now(), () => false);
      m.problems = sp.shown; m.dismissed = sp.hidden; m.ignored = sp.ignored;
      markProblems(m.nodes, m.edges, m.problems);
      this._noteProblems(label, m.problems);
      this._renderHeader();
      this._render();
      this._drawEdges();
      const qh = this._quietOf(label).hidden;
      const oh = this._orphOf(label).hidden;
      if (this._drawer && this._drawer.mode === 'problems') this._openProblems(this._drawer.dismissed && (m.dismissed.length + qh.length + oh.length) > 0);
      if (this._sbxOn()) this._renderSbx();
      const undo = [{ text: T('undo'), fn: () => this._probDismiss(k, was ? (was.ever ? 'ever' : 'off') : 'back', false) }];
      if (how === 'off' && (p || String(k || '').startsWith('q|') || String(k || '').startsWith('o|'))) this._toast(T('prob_dismissed_toast'), undo);
      if (how === 'ever') this._toast(T('prob_ignored_toast'), undo);
    },
    // what the problems of a function's boxes depend on in Home Assistant's states (0.10.0): which are missing,
    // unavailable, or automations turned off (an automation turned off since the board was built is a warning)
    _probSig(m, states) {
      return [...m.nodes.keys()].filter((k) => !k.includes(':')).map((k) => { const st = states[k]; return !st ? k + '=-' : st.state === 'unavailable' ? k + '=u' : k.startsWith('automation.') && st.state === 'off' ? k + '=o' : ''; }).filter(Boolean).join('|');
    },
    // the list's count for a function: { e, w } (errors, warnings), once counted
    _probCount(label) { return this._probs.get(label) || null; },
    _noteProblems(label, problems) {
      const e = problems.filter((p) => p.sev === 'error').length, w = problems.length - e, was = this._probs.get(label);
      this._probs.set(label, { e, w });
      if (!was || was.e !== e || was.w !== w) this._renderList();
    },
    _probHomeReady() { return !!this._probHome; },
    _probHomeSig() {
      const fns = (this._data && this._data.functions) || [];
      const ids = this._logicIds().sort();
      const offs = ids.filter((k) => k.startsWith('automation.') && this._hass.states[k] && this._hass.states[k].state === 'off').sort().join(',');
      const hsig = (this._ents || [])
        .filter((e) => HELPER_DOMAINS.has(e.entity_id.split('.')[0]) || HELPER_PLATFORMS.has(e.platform))
        .map((e) => e.entity_id + ':' + (e.disabled_by ? 'd' : '') + ':' + (e.labels || []).join(','))
        .sort().join(';');
      return [this._cfgGen || 0, (this._ents || []).length, fns.join(','), ids.join(','), offs, hsig, this._nrState()?.at || 0].join('|');
    },
    async _probHomeScan(force) {
      if (!this._data || !this._hass || !this._ents) return null;
      const sig = this._probHomeSig();
      if (!force && this._probHome && this._probHome.sig === sig) return this._probHome;
      const all = this._logicIds();
      const cfgs = [];
      // Bound bursts of config reads. Yield to input between batches on large homes.
      for (let i = 0; i < all.length; i += 16) {
        if (i && !(await this._clock.sleep(0))) return this._probHome;
        if (!force && this._drawer?.mode === 'frame') return this._probHome;
        cfgs.push(...await Promise.all(all.slice(i, i + 16).map((e) => this._fetchConfig(e))));
      }
      const known = (x) => this._known(x);
      const ans = [];
      for (let i = 0; i < all.length; i++) {
        if (i && i % 32 === 0 && !(await this._clock.sleep(0))) return this._probHome;
        if (!force && this._drawer?.mode === 'frame') return this._probHome;
        ans.push(cfgs[i] ? analyze(cfgs[i], all[i].startsWith('script.'), known) : null);
      }
      await this._reachPrep(ans.flatMap((a) => (a ? a.refs : [])));
      if (!this._data || !this._hass || !this._ents || sig !== this._probHomeSig()) return this._probHome;

      const items = all.map((e, i) => {
        const st = this._hass.states[e];
        return { key: e, cfg: cfgs[i] || null, refs: ans[i] ? ans[i].refs : [], off: !!(e.startsWith('automation.') && st && st.state === 'off') };
      });
      const contested = findContestedOutputs(items, { reached: (r) => this._reached(r) });

      const usedIds = new Set();
      ans.forEach((a, i) => {
        if (!a) return;
        const owner = all[i];
        a.refs.forEach((r) => {
          if (r.ref === owner) return;
          if (EXACT_RE.test(r.ref)) usedIds.add(r.ref);
          this._reached(r).forEach((x) => { if (EXACT_RE.test(x)) usedIds.add(x); });
        });
      });
      Object.values(this._hass.states || {}).forEach((st) => {
        if (!st || !st.attributes) return;
        toList(st.attributes.entity_id).forEach((x) => { if (typeof x === 'string' && x !== st.entity_id && EXACT_RE.test(x)) usedIds.add(x); });
      });
      if (this._storeMode === 'shared') {
        const ask = this._ents.filter((e) => HELPER_PLATFORMS.has(e.platform)).map((e) => e.entity_id).slice(0, 500);
        const r = ask.length ? await this._ws({ type: 'functions_board/sources', entity_ids: ask }, { optional: 'helper sources may not be available in tests or older installs', fallback: null }) : null;
        Object.values((r && r.sources) || {}).forEach((src) => ((src && src.entities) || []).forEach((x) => { if (EXACT_RE.test(x)) usedIds.add(x); }));
      }
      const nr = this._nrState && this._nrState();
      ((nr && nr.groups) || []).forEach((g) => [].concat(g.trig || [], g.read || [], g.change || [], g.calls || []).forEach((x) => { if (EXACT_RE.test(x)) usedIds.add(x); }));

      const helpers = this._ents
        .filter((e) => !e.disabled_by && (HELPER_DOMAINS.has(e.entity_id.split('.')[0]) || HELPER_PLATFORMS.has(e.platform)))
        .map((e) => ({ id: e.entity_id, name: this._nameOf(e.entity_id), labels: e.labels || [] }));
      const orphans = findOrphanHelpers(helpers, usedIds);
      if (!this._data || !this._hass || !this._ents || sig !== this._probHomeSig()) return this._probHome;
      this._probHome = { sig, contested, orphans: orphans.shown };
      this._applyContestedToModel();
      return this._probHome;
    },
    _contestFor(label, members) {
      if (!this._probHome || !this._probHome.contested || !this._probHome.contested.length) return [];
      const mem = new Set(members || []);
      const fset = new Set((this._data && this._data.functions) || []);
      return this._probHome.contested
        .filter((c) => mem.has(c.ref) || c.by.some((k) => mem.has(k)))
        .map((c) => {
          const fns = [];
          c.by.forEach((k) => {
            const reg = this._entMap.get(k);
            const ls = ((reg && reg.labels) || []).filter((l) => fset.has(l));
            if (ls.length) ls.forEach((l) => { if (!fns.includes(l)) fns.push(l); });
          });
          return Object.assign({}, c, { fns });
        });
    },
    _applyContestedToModel() {
      const m = this._model, label = this._data && this._data.ui && this._data.ui.current;
      if (!m || !label || m.label !== label || this._ver || !this._probHome) return;
      const members = [...m.nodes.values()].filter((n) => n.kind === 'member').map((n) => n.key);
      const next = this._contestFor(label, members);
      const prevAll = (m.problems || []).concat(m.dismissed || [], m.ignored || []).filter((p) => p.kind !== 'e_contest');
      const merged = prevAll.concat(next).sort((x, y) => (x.sev === y.sev ? 0 : x.sev === 'error' ? -1 : 1));
      const sp = this._splitProbs(label, merged, (k) => !k.startsWith('q|') && !k.startsWith('o|') && this._checkCovered(label, k));
      m.problems = sp.shown; m.dismissed = sp.hidden; m.ignored = sp.ignored || [];
      markProblems(m.nodes, m.edges, m.problems);
      this._noteProblems(label, m.problems);
      this._renderHeader();
      this._render();
      this._drawEdges();
    },
    _orphOf(label) {
      const list = (this._probHome && this._probHome.orphans) || [];
      if (!list.length || this._ver) return { shown: [], hidden: [], ignored: [] };
      const fset = new Set((this._data && this._data.functions) || []);
      // Unassigned helpers live only in Home health, with their own personal dismissals.
      const mine = list.filter((h) => label ? h.labels.includes(label) : !h.labels.some((l) => fset.has(l)));
      const L = label ? this._layout(label) : this._data.ui.homeHealth;
      return findOrphanHelpers(mine, new Set(), { dismissed: (L && L.dismissed) || [] });
    },
    // every function on the board, in the background: the counts on the list (configs come from the cache)
    async _scanProblems() {
      if (!this._data || !this._hass || this._probScanning || !this._ents) return;
      if (this._drawer?.mode === 'frame') return;
      this._probScanning = true;
      try {
        await this._probHomeScan();
        const known = (x) => this._known(x);
        for (const label of this._data.functions.slice()) {
          if (this._drawer?.mode === 'frame') return;
          if (this._model && this._model.label === label && !this._ver) { this._noteProblems(label, this._model.problems || []); continue; }
          const members = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id);
          const devs = this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id);
          const logic = members.filter((e) => /^(automation|script)\./.test(e));
          const cfgs = await Promise.all(logic.map((e) => this._fetchConfig(e)));
          // the open function's own result is newer than anything read before it was built
          if (this._model && this._model.label === label && !this._ver) { this._noteProblems(label, this._model.problems || []); continue; }
          const items = logic.map((e, i) => ({ key: e, refs: cfgs[i] ? analyze(cfgs[i], e.startsWith('script.'), known).refs : [], both: bothWays(cfgs[i]) }));
          const base = findProblems(items, members.concat(devs), this._probCtx(label)).concat(this._contestFor(label, members));
          if (this._checksOf(label).length) await this._runChecks(label, null, false, logic.map((e, i) => ({ id: e, cfg: cfgs[i] })).filter((x) => x.cfg));
          this._noteProblems(label, this._splitProbs(label, base.concat(this._checkProblems(label)), (k) => !k.startsWith('q|') && !k.startsWith('o|') && this._checkCovered(label, k)).shown);
          // (a turn for the page between functions; a board taken off the page stops counting)
          if (!(await this._clock.sleep(0))) return;
        }
      } catch (e) { /* the counts stay as they were */ } finally { this._probScanning = false; }
    },
    _probBadge(c) {
      if (!c.e && !c.w) return '';
      const say = c.e ? P('prob_n_errors', c.e) + (c.w ? ' · ' + P('prob_n_warnings', c.w) : '') : P('prob_n_warnings', c.w);
      return `<span class="pbadge p-${c.e ? 'error' : 'warn'}" title="${esc(say)}"><span aria-hidden="true">${c.e || c.w}</span><span class="srt">${esc(say)}</span></span>`;
    },
    _quietDays() {
      const v = this._data && this._data.ui && this._data.ui.quietDays;
      return QUIET_DAYS.includes(v) ? v : 30;
    },
    _quietOf(label) {
      const m = this._model && this._model.label === label ? this._model : null;
      if (!m || !this._hass) return { shown: [], hidden: [] };
      const members = [...m.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key);
      const L = this._layout(label);
      return findQuietAutomations(members, this._probCtx(label), { days: this._quietDays(), dismissed: (L && L.dismissed) || [] });
    },
    _setQuietDays(days) {
      if (!this._data) return;
      this._data.ui.quietDays = QUIET_DAYS.includes(days) ? days : 30;
      this._save();
      this._renderHeader();
      if (this._drawer && this._drawer.mode === 'problems') this._openProblems(!!this._drawer.dismissed);
    },
    async _quietTurnOff(key) {
      const nm = this._nameOf(key);
      try {
        const rec = this._rec();
        await rec.service('automation', 'turn_off', {}, { entity_id: key });
        // Undo puts it back as it was (0.16.1; 0.22.0: recorded by the gateway; 0.22.2: an undo step, checked first)
        const refresh = () => this._clock.after('quiet-refresh', 400, () => {
          this._renderHeader();
          if (this._drawer && this._drawer.mode === 'problems') this._openProblems(!!this._drawer.dismissed);
        });
        this._history(rec.step({ label: this._data.ui.current, text: T('pq_off_step', { name: nm }), onUndo: refresh, onRedo: refresh }));
        this._toast(T('pq_off_done', { name: nm }), [{ text: T('undo'), fn: () => this._undo() }]);
        refresh();
      } catch (e) {
        this._toast(T('pq_off_err', { name: nm, e: errText(e) }));
      }
    },
    _probChip() {
      const label = this._data && this._data.ui.current;
      const m = this._model && this._model.label === label ? this._model : null, ps = (m && m.problems) || [], ds = (m && m.dismissed) || [];
      const e = ps.filter((p) => p.sev === 'error').length;
      const q = m && !this._ver ? this._quietOf(label) : { shown: [], hidden: [] };
      const oh = m && !this._ver ? this._orphOf(label) : { shown: [], hidden: [] };
      const qn = q.shown.length, on = oh.shown.filter((h) => (h.labels || []).includes(label)).length, dn = ds.length + q.hidden.length + oh.hidden.length;
      return (ps.length ? `<button class="pchip p-${e ? 'error' : 'warn'}" data-act="problems" title="${T('prob_chip_t')}"><ha-icon icon="${e ? 'mdi:alert-circle' : 'mdi:alert'}"></ha-icon>${P('prob_n', ps.length)}</button>` : '')
        + (qn ? `<button class="pqchip" data-act="problems" title="${T('pq_chip_t')}"><ha-icon icon="mdi:sleep"></ha-icon>${P('pq_chip', qn)}</button>` : '')
        + (on ? `<button class="pqchip" data-act="problems" title="${T('porph_chip_t')}"><ha-icon icon="mdi:help-circle-outline"></ha-icon>${P('porph_chip', on)}</button>` : '')
        + (dn ? `<button class="pdchip" data-act="pdis-list" title="${T('prob_dismissed_t')}"><ha-icon icon="mdi:eye-off-outline"></ha-icon>${P('prob_dismissed_n', dn)}</button>` : '');
    },
    _probWhat(ref) {
      if (ref.startsWith('device:')) { const d = this._devMap.get(ref.slice(7)); return d ? d.name_by_user || d.name || ref.slice(7) : ref.slice(7); }
      if (TGT_RE.test(ref)) return ref.slice(ref.indexOf(':') + 1);
      return EXACT_RE.test(ref) ? this._nameOf(ref) + (this._nameOf(ref) !== ref ? ` (${ref})` : '') : ref;
    },
    _probText(p) {
      const what = esc(this._probWhat(p.ref));
      switch (p.kind) {
        case 'e_missing': return T('prob_e_missing', { what });
        case 'e_notloaded': return T('prob_e_notloaded', { what });
        case 'e_disabled': return T('prob_e_disabled', { what });
        case 'e_unavail': return T('prob_e_unavail', { what });
        case 'd_missing': return T('prob_d_missing', { what });
        case 'd_disabled': return T('prob_d_disabled', { what });
        case 't_missing': return T('prob_t_missing', { what });
        case 't_both': return T('prob_t_both', { what, ent: esc((p.ents || []).map((x) => this._nameOf(x)).join(', ')), from: esc((p.from || []).join(', ')) });
        case 's_missing': return T('prob_s_missing', { what });
        case 'm_broken': return T('prob_m_broken', { what });
        case 'm_off': return T('prob_m_off', { what });
        case 'e_contest': return T('prob_e_contest', { what, cmds: esc((p.cmds || []).join(' / ')) });
        case 'c_failed': return T('prob_c_failed', { name: esc(p.name), what: esc(p.detail) });
        case 'c_unsure': return T('prob_c_unsure', { name: esc(p.name), what: esc(p.detail) });
        default: return what;
      }
    },
    _probTitle(key) {
      const ps = ((this._model && this._model.problems) || []).filter((p) => p.ref === key || p.by.includes(key));
      return ps.map((p) => unhtml(this._probText(p))).join('\n');
    },
    // a problem's ⋯: the rest of its actions, as its row made them
    _probMoreMenu(el) {
      const items = (this._probMore && this._probMore.get(el.dataset.k)) || [];
      if (items.length) this._menu(el, items.map((x) => ({ act: x.act, icon: x.icon, text: unhtml(x.text), data: x.data })));
    },
    // the problems drawer; dismissed: the ones dismissed instead
    async _openProblems(dismissed, home = !!this._drawer?.home) {
      const previous = this._drawer;
      if (this._ver) home = false;
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      if (!this._ver && (!this._probHome || this._probHome.sig !== this._probHomeSig())) {
        await this._probHomeScan(true);
        if (!this._model || this._model.label !== label || this._drawer !== previous) return;
      }
      if (!this._leaveDrawerMode()) return;
      this._capture = null;
      this._drawer = { mode: 'problems', dismissed: !!dismissed, home };
      const d = this._$.drawer, ps = home ? [] : (dismissed ? this._model.dismissed : this._model.problems) || [], ds = home ? [] : this._model.dismissed || [];
      d.hidden = false;
      const fset = new Set((this._data && this._data.functions) || []);
      const fnForItem = (k) => {
        const reg = this._entMap.get(k);
        const ls = ((reg && reg.labels) || []).filter((l) => fset.has(l));
        return ls.includes(label) ? label : (ls[0] || null);
      };
      const nm = (k) => esc(this._model.nodes.has(k) ? this._model.nodes.get(k).name : this._nameOf(k));
      const canReplace = (p) => ['e_missing', 'e_notloaded', 'e_disabled', 'e_unavail', 'm_broken', 'd_missing', 'd_disabled'].includes(p.kind);
      // each problem a row (lib/kit.js): what's wrong and where; two actions in sight (its fix, or Show, and Dismiss or
      // Restore), the rest in its ⋯ menu (0.21.0: up to five chips on two lines before)
      this._probMore = new Map();
      const mk = (base, icon, text, data, extra = {}) => Object.assign(base, { icon, text, data }, extra);
      const b2 = (x) => btn({ kind: 'text', act: x.act, icon: x.icon, text: x.text, data: x.data, title: x.title, label: x.label });
      const moreBtn = (k, what, all) => (all.length ? btn({ kind: 'icon', act: 'prob-more', icon: 'mdi:dots-vertical', data: { k }, label: T('prob_more_a', { what }) }) : '');
      const probRow = (p) => {
        const showKey = this._model.nodes.has(p.ref) ? p.ref : (p.kind === 's_missing' && this._model.nodes.has('svc:' + p.ref) ? 'svc:' + p.ref : null);
        const k = probKey(p), what = unhtml(this._probText(p)), all = [];
        if (!this._ver && canReplace(p)) all.push(mk({ act: 'prob-replace' }, 'mdi:swap-horizontal-bold', T('rep_btn'), { ref: p.ref }, { title: T('rep_prob_t') }));
        p.by.filter((b) => /^(automation|script)\./.test(b)).forEach((b) => {
          const bfn = fnForItem(b);
          if (this._model.nodes.has(b) || !bfn || bfn === label) {
            all.push(mk({ act: 'prob-open' }, 'mdi:pencil-outline', T('prob_edit', { name: unhtml(nm(b)) }), { key: b }));
          } else {
            all.push(mk({ act: 'prob-fn' }, 'mdi:arrow-right-circle-outline', T('prob_open_in_fn', { fnName: this._fnName(bfn) }), { lid: bfn, key: b }));
          }
        });
        if (/^c_/.test(p.kind)) all.push(mk({ act: 'chk-replay' }, 'mdi:flask-outline', T('chk_replay'), { id: p.ref.slice(6) }));
        if (!p.by.length && /^(automation|script)\./.test(p.ref)) all.push(mk({ act: 'prob-open' }, 'mdi:pencil-outline', T('prob_edit', { name: unhtml(nm(p.ref)) }), { key: p.ref }));
        const show = showKey ? mk({ act: 'prob-go' }, 'mdi:crosshairs-gps', T('prob_show'), { key: showKey }) : null;
        const first = all.length ? all.shift() : show;
        if (show && first !== show) all.unshift(show);
        const dis = this._ver ? null : dismissed ? mk({ act: 'pdis-back' }, 'mdi:eye-outline', T('prob_undismiss'), { k }, { label: T('prob_undismiss_a', { what }) })
          : mk({ act: 'pdis' }, 'mdi:eye-off-outline', T('prob_dismiss'), { k }, { title: T('prob_dismiss_t'), label: T('prob_dismiss_a', { what }) });
        if (!this._ver) all.push(mk({ act: 'pdis-ever' }, 'mdi:cancel', T('prob_ignore'), { k }, { title: T('prob_ignore_t') }));
        this._probMore.set(k, all);
        const subItems = p.by.map((b) => {
          const bfn = fnForItem(b);
          const fnTag = p.kind === 'e_contest' && bfn ? ` (${esc(this._fnName(bfn))})` : '';
          if (this._model.nodes.has(b) || !bfn || bfn === label) {
            return `<button class="lnk" data-act="prob-go" data-key="${esc(b)}">${nm(b)}</button>${fnTag}`;
          }
          return `<button class="lnk" data-act="prob-fn" data-lid="${esc(bfn)}" data-key="${esc(b)}">${nm(b)}</button>${fnTag}`;
        }).join(', ');
        return row({
          key: 'p-' + k, cls: `prow p-${p.sev}`, lead: `<ha-icon icon="${p.sev === 'error' ? 'mdi:alert-circle' : 'mdi:alert'}"></ha-icon>`,
          title: `<span class="ptxt">${this._probText(p)}</span>`,
          sub: p.by.length ? `<span class="pby">${T('prob_in')} ${subItems}</span>` : '',
          actions: [first, dis].filter(Boolean).map(b2), more: moreBtn(k, what, all),
        });
      };
      const scope = home ? this._data.ui.homeHealth : this._layout(label);
      const nev = this._ver ? 0 : (scope?.dismissed || []).filter((x) => x.ever).length;
      const qDays = this._quietDays();
      const qState = !home && !this._ver ? this._quietOf(label) : { shown: [], hidden: [], ignored: [] };
      const oState = !this._ver ? this._orphOf(home ? null : label) : { shown: [], hidden: [], ignored: [] };
      const disCount = ds.length + qState.hidden.length + oState.hidden.length;
      const other = (dismissed ? `<button class="lnk" data-act="problems">${T('prob_back')}</button>`
        : disCount ? `<button class="lnk" data-act="pdis-list">${P('prob_dismissed_n', disCount)}</button>` : '')
        + (nev ? `<span class="pever">${P('prob_ignored_n', nev)} · <button class="lnk" data-act="pdis-unever" title="${T('prob_unignore_t')}">${T('prob_unignore')}</button></span>` : '');
      const qList = !dismissed && !this._ver ? qState.shown : [];
      const qOpts = [[30, T('pq_d30')], [90, T('pq_d90')], [365, T('pq_d365')], [0, T('pq_never_opt')]];
      const qRow = (q, isDis) => {
        const qk = 'q|' + q.id, when = q.never ? T('pq_never') : P('pq_days_ago', q.daysAgo), what = this._nameOf(q.id);
        const first = isDis ? mk({ act: 'prob-go' }, 'mdi:crosshairs-gps', T('prob_show'), { key: q.id }) : mk({ act: 'pquiet-off' }, 'mdi:pause-circle-outline', T('pq_off_btn'), { key: q.id });
        const dis = isDis ? mk({ act: 'pdis-back' }, 'mdi:eye-outline', T('prob_undismiss'), { k: qk }, { label: T('prob_undismiss_a', { what }) })
          : mk({ act: 'pdis' }, 'mdi:eye-off-outline', T('prob_dismiss'), { k: qk }, { title: T('prob_dismiss_t'), label: T('prob_dismiss_a', { what }) });
        const all = (isDis ? [] : [mk({ act: 'prob-go' }, 'mdi:crosshairs-gps', T('prob_show'), { key: q.id })]).concat([mk({ act: 'pdis-ever' }, 'mdi:cancel', T('prob_ignore'), { k: qk }, { title: T('prob_ignore_t') })]);
        this._probMore.set(qk, all);
        return row({ key: 'q-' + q.id, cls: 'pqrow', lead: '<ha-icon icon="mdi:sleep"></ha-icon>', title: `<span class="ptxt"><b>${nm(q.id)}</b></span>`, sub: esc(when), actions: [first, dis].map(b2), more: moreBtn(qk, what, all) });
      };
      const oRow = (o, isDis) => {
        const ok = 'o|' + o.id, what = o.name || this._nameOf(o.id);
        const fnLbl = (o.labels || []).find((l) => fset.has(l));
        const subTxt = (fnLbl ? this._fnName(fnLbl) : T('porph_no_fn')) + ' · ' + o.id;
        const first = mk({ act: 'porph-used' }, 'mdi:transit-connection-variant', T('porph_used_btn'), { key: o.id });
        const dis = isDis ? mk({ act: 'pdis-back' }, 'mdi:eye-outline', T('prob_undismiss'), { k: ok }, { label: T('prob_undismiss_a', { what }) })
          : mk({ act: 'pdis' }, 'mdi:eye-off-outline', T('prob_dismiss'), { k: ok }, { title: T('prob_dismiss_t'), label: T('prob_dismiss_a', { what }) });
        const all = (this._model.nodes.has(o.id) ? [mk({ act: 'prob-go' }, 'mdi:crosshairs-gps', T('prob_show'), { key: o.id })] : []).concat([mk({ act: 'pdis-ever' }, 'mdi:cancel', T('prob_ignore'), { k: ok }, { title: T('prob_ignore_t') })]);
        this._probMore.set(ok, all);
        return row({ key: 'o-' + o.id, cls: 'pqrow', lead: '<ha-icon icon="mdi:help-circle-outline"></ha-icon>', title: `<span class="ptxt"><b>${esc(what)}</b></span>`, sub: esc(subTxt), actions: [first, dis].map(b2), more: moreBtn(ok, what, all) });
      };
      const hasAutos = !home && [...this._model.nodes.values()].some((n) => n.kind === 'member' && n.domain === 'automation');
      const quietSec = !dismissed && !this._ver && hasAutos
        ? `<div class="pquiet"><div class="pqhead"><b><ha-icon icon="mdi:sleep"></ha-icon>${T('pq_head')}</b>${seg({ act: 'pquiet-days', value: String(qDays), label: T('pq_head'), options: qOpts.map(([dVal, lbl]) => [String(dVal), esc(lbl)]), cls: 'pqtabs' })}</div><div class="vnote">${T('pq_note')}</div>${qList.length ? qList.map((q) => qRow(q, false)).join('') : `<div class="muted pad">${T('pq_none')}</div>`}</div>`
        : dismissed && !this._ver && qState.hidden.length
          ? `<div class="pquiet"><div class="pqhead"><b><ha-icon icon="mdi:sleep"></ha-icon>${T('pq_head')}</b></div>${qState.hidden.map((q) => qRow(q, true)).join('')}</div>`
          : '';
      const orphSec = !dismissed && !this._ver && oState.shown.length
        ? `<div class="porph"><div class="pqhead"><b><ha-icon icon="mdi:help-circle-outline"></ha-icon>${T('porph_head')}</b></div><div class="vnote">${T('porph_note')}</div>${oState.shown.map((o) => oRow(o, false)).join('')}</div>`
        : dismissed && !this._ver && oState.hidden.length
          ? `<div class="porph"><div class="pqhead"><b><ha-icon icon="mdi:help-circle-outline"></ha-icon>${T('porph_head')}</b></div>${oState.hidden.map((o) => oRow(o, true)).join('')}</div>`
          : '';
      const switcher = this._ver ? '' : tabs({ act: 'prob-scope', value: home ? 'home' : 'fn', label: T('prob_scope'),
        items: [['fn', T('prob_this')], ['home', T('prob_home')]] });
      const emptyMsg = home ? (orphSec ? '' : `<div class="muted pad">${dismissed ? T('prob_none_dismissed') : T('prob_home_empty')}</div>`) : dismissed ? (qState.hidden.length + oState.hidden.length ? '' : `<div class="muted pad">${T('prob_none_dismissed')}</div>`) : `<div class="muted pad">${T('prob_none')}</div>`;
      this._put(d, `<div class="dhead"><span class="dtitle">${home ? T('prob_home') : dismissed ? T('prob_dismissed_title', { fnName: esc(this._fnName(label)) }) : T('prob_title', { fnName: esc(this._fnName(label)) })}</span>${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `${switcher}<div class="probs"><div class="vnote">${home ? T('prob_home_note') : dismissed ? T('prob_dismissed_note') : T('prob_note')}</div>${ps.length ? ps.map(probRow).join('') : emptyMsg}${other ? `<div class="pother">${other}</div>` : ''}${quietSec}${orphSec}</div>`);
      this._fitLitbar && this._fitLitbar();
    },
    /* ---------- check all functions (0.24.0): replay every function's saved checks one at a time in the one sandbox ---------- */
    _chkAllStop() {
      if (this._chkAll && this._chkAll.running) {
        this._chkAll.cancelled = true;
        this._chkAll.stopped = true;
        this._chkAll.running = false;
      }
      this._chkAll = null;
    },
    _chkAllCancel() {
      if (!this._chkAll || !this._chkAll.running) return;
      this._chkAll.cancelled = true;
      this._chkAllRender();
    },
    _chkAllOpen(autoStart) {
      if (!this._data || !this._hass) return;
      const fns = (this._data.functions || []).filter((l) => this._checksOf(l).length > 0);
      this._chkAll = { fns, running: false, cancelled: false, stopped: false, idx: 0, res: new Map() };
      this._chkAllRender();
      if (autoStart && fns.length) this._chkAllRun();
    },
    _chkAllRender() {
      const st = this._chkAll, m = this._$.modal;
      if (!st || !m) return;
      const allFns = (this._data && this._data.functions) || [];
      const skipped = allFns.length - st.fns.length;
      const total = st.fns.length;
      let passFns = 0, failFns = 0, incomplete = 0;
      st.res.forEach((r) => { if (r.fail) failFns++; else if (r.unsure) incomplete++; else passFns++; });
      let status = '';
      if (st.running) {
        const curLbl = st.fns[st.idx] || st.fns[0];
        status = `<div class="chkallstat" role="status"><ha-icon icon="mdi:progress-clock"></ha-icon><span>${T('chk_all_progress', { i: st.idx + 1, n: total, name: esc(this._fnName(curLbl)) })}</span></div>`;
      } else if (st.stopped) {
        status = `<div class="chkallstat" role="status"><ha-icon icon="mdi:stop-circle-outline"></ha-icon><span>${T('chk_all_stopped', { done: st.res.size, total })}</span></div>`;
      } else if (st.res.size > 0) {
        status = `<div class="chkallstat" role="status"><ha-icon icon="${failFns || incomplete ? 'mdi:alert-circle-outline' : 'mdi:check-circle-outline'}"></ha-icon><span>${T('chk_all_done', { n: st.res.size, total, pass: passFns, fail: failFns })}${incomplete ? ' ' + P('chk_incomplete', incomplete) : ''}</span></div>`;
      }
      const rows = st.fns.map((lbl, i) => {
        const fnName = esc(this._fnName(lbl)), n = this._checksOf(lbl).length, r = st.res.get(lbl);
        let meta = '';
        let sub = P('chk_all_n_checks', n);
        if (r) {
          if (r.fail > 0) {
            meta = tag(P('chk_all_fail', r.fail), 'red');
            if (r.fails.length) sub = `${P('chk_all_n_checks', n)} · ${esc(r.fails[0].name)}${r.fails[0].detail ? ': ' + esc(shorten(r.fails[0].detail, 80)) : ''}`;
          } else if (r.unsure > 0) {
            meta = tag(T('chk_all_unsure'), 'amber');
            if (r.fails.length) sub = r.fails[0].name + ' · ' + shorten(r.fails[0].detail, 100);
          } else {
            meta = tag(T('chk_all_pass'), 'green');
          }
        } else if (st.running && i === st.idx) {
          meta = tag(T('chk_all_running'), 'blue');
        } else if (st.running) {
          meta = tag(T('chk_all_waiting'), 'neutral');
        } else if (st.stopped) {
          meta = tag(T('chk_all_unrun'), 'neutral');
        }
        return row({
          key: 'ca-' + lbl,
          lead: '<ha-icon icon="mdi:clipboard-check-outline"></ha-icon>',
          title: `<button class="lnk" data-act="fn-goto" data-label="${esc(lbl)}">${fnName}</button>`,
          sub: esc(sub),
          meta,
        });
      }).join('');
      const body = !total
        ? `<p class="muted pad">${T('chk_all_empty')}</p>`
        : status + `<div class="chkalllist">${rows}</div>` + (skipped ? `<div class="chkallnote">${P('chk_all_skipped', skipped)}</div>` : '');
      const foot = st.running
        ? dialogFoot({ left: [btn({ act: 'chk-all-cancel', kind: 'text', text: T('chk_all_cancel'), disabled: !!st.cancelled })], cancel: 'close' })
        : total
          ? dialogFoot({ cancel: 'close', primary: { act: 'chk-all-go', text: (st.res.size || st.stopped) ? T('chk_all_again') : T('chk_all_go') } })
          : dialogFoot({ cancel: 'close', primary: { act: 'chk-all-go', text: T('chk_all_go'), disabled: true }, reason: T('chk_all_empty_r') });
      m.hidden = false;
      m.innerHTML = dialog({ cls: 'chkalldlg', icon: 'mdi:playlist-check', title: T('chk_all_h'), lead: T('chk_all_lead'), body, foot, wide: true });
    },
    async _chkAllRun() {
      const st = this._chkAll;
      if (!st || !st.fns.length || st.running || this._ver) return;
      try {
        await this._chkAllExecute(st);
      } catch (e) {
        if (this._chkAll !== st) return;
        st.running = false;
        st.stopped = true;
        this._chkAllRender();
        this._toast(errText(e));
      }
    },
    async _chkAllExecute(st) {
      const version = this._hass.config?.version;
      const generation = this._cfgGen || 0;
      const checks = () => JSON.stringify(this._data.functions.map((l) => [l, this._checksOf(l)]));
      const original = checks();
      st.fns = this._data.functions.filter((l) => this._checksOf(l).length);
      st.running = true;
      st.cancelled = false;
      st.stopped = false;
      st.res = new Map();
      st.idx = 0;
      this._chkAllRender();
      for (let i = 0; i < st.fns.length; i++) {
        if (this._chkAll !== st || st.cancelled) { st.stopped = true; break; }
        st.idx = i;
        this._chkAllRender();
        if (!(await this._clock.sleep(0))) { st.cancelled = true; st.stopped = true; break; }
        if (this._chkAll !== st || st.cancelled) { st.stopped = true; break; }
        const label = st.fns[i];
        const list = this._checksOf(label).slice();
        let latest, error = '';
        try {
          latest = await this._runChecks(label, null, true);
        } catch (e) {
          error = errText(e);
        }
        if (this._chkAll !== st) return;
        // Only count the result of this invocation, never a concurrent background run.
        const cr = latest?.gen === generation && generation === (this._cfgGen || 0) ? latest : null;
        const resMap = (cr && cr.res) || new Map();
        let pass = 0, fail = 0, unsure = 0;
        const fails = [];
        list.forEach((c) => {
          const r = resMap.get(c.id);
          if (!r) { unsure++; fails.push({ name: c.name, detail: error || T('chk_no_result') }); return; }
          if (r.unsure) { unsure++; fails.push({ name: c.name, detail: r.unsure }); }
          else if (r.ok) pass++;
          else {
            fail++;
            const bad = (r.res || []).findIndex((y) => !y.ok);
            fails.push({ name: c.name, detail: bad >= 0 ? unhtml(this._expText(c.expect[bad], r.res[bad].got)) : '' });
          }
        });
        st.res.set(label, { total: list.length, pass, fail, unsure, fails });
        if (this._chkAll === st) this._chkAllRender();
        if (this._chkAll !== st || st.cancelled) { if (i + 1 < st.fns.length) st.stopped = true; break; }
      }
      if (this._chkAll !== st) return;
      st.running = false;
      if (!st.stopped && !st.cancelled && !this._ver && st.fns.length && st.res.size === st.fns.length
        && generation === (this._cfgGen || 0) && original === checks() && version === this._hass.config?.version
        && [...st.res.values()].every((r) => r.total && !r.unsure)) {
        const curVer = this._hass && this._hass.config && this._hass.config.version;
        if (curVer && this._data && this._data.ui) {
          this._data.ui.checkedHaVer = curVer;
          this._save();
        }
      }
      this._chkAllRender();
      this._clock.once('probscan', 100, () => this._scanProblems());
    },

};
