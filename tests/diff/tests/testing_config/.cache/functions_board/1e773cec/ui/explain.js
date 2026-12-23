import { P, T, TPL_KINDS, btn, dialog, dialogFoot, errText, esc, tabs, tplExplain, tplFields, tplFix, tplProbeOne, tplProbeRead, tplProbes, tplSteps, tplTraps } from '../lib/index.js';

// (0.37.0) values to start from for what only a run gives a template, as JSON a person can change
const VARS_START = {
  trigger: { platform: 'state', entity_id: '', to_state: { state: 'on', attributes: {} }, from_state: { state: 'off', attributes: {} } },
  this: { state: 'on', attributes: {} },
  value: '21.5',
  value_json: { temperature: 21.5 },
  wait: { completed: true, remaining: 0, trigger: null },
  repeat: { index: 1, first: true, last: false },
};
const WI_MAX = 8; // entities tried as unavailable

export const explainPart = {
    /* ======================================================================================================
       part: explain: Template Studio's explainer (0.17.0): any template, step by step, from the tree Home
       Assistant's own Jinja makes of it (functions_board/template_parse), each step's value rendered by Home
       Assistant, when it updates (Home Assistant's own listeners), and the traps in it with their fixes. Opened
       from the Recipes menu (to paste one) or a box's Explain (a template helper's templates, an automation's or
       script's). On a wide screen the template and its traps sit beside the steps; on a phone, one under the
       other. Changes made here are to try things: nothing is saved. Owns _tx (PARTS).
       ====================================================================================================== */

    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._tx = null; },
        // Template Studio (0.17.0): Explain
        actions: {
          'ts-inspect': () => { if (this._sel) this._txFromBox(this._sel); },
          'tx-src': (el) => { this._txPick(+el.dataset.v); },
          'tx-fix': (el) => { this._txFix(+el.dataset.i); },
          'tx-copy': () => { this._txCopy(); },
          'tx-hi': (el) => { this._txHi(el.dataset.span); },
          'tx-back': () => { this._txBack(); },
          'tx-custom': () => { this._txToCustom(); },
          'tx-studio': () => { const tx = this._tx; if (tx && tx.key) this._twFromHelper({ key: tx.key, name: tx.name }); },
          // (0.37.0) what only a run gives it: from its last run, or typed; and What if
          'tx-vars-run': () => this._txVarsRun(),
          'tx-vars-type': () => { this._txVarsType(); },
          'tx-vars-clear': () => { this._txVarsSet(null, ''); },
          'tx-wi-open': () => { const tx = this._txCx(); if (tx) { tx.wi = Object.assign({ rows: null, custom: null }, tx.wi, { open: !(tx.wi && tx.wi.open) }); tx.redraw(); } },
          'tx-wi-run': () => this._txWiRun(),
        },
        input: (t) => this._txInput(t),
        change: (t) => this._txChange(t),
      };
    },
    _txOpen(opt = {}) {
      this._closeMenu();
      const sources = (opt.sources || []).filter((s) => s && typeof s.template === 'string');
      this._tx = {
        key: opt.key || null,
        name: opt.name || '',
        sources: sources.length ? sources : [{ place: T('tx_place_pasted'), template: opt.template || '', limited: false }],
        idx: 0,
        text: '',
        seq: 0,
        parsed: null,
        ex: null,
        traps: [],
        values: {},
        errors: {},
        now: null,
        listeners: null,
        busy: false,
        studio: false,
        fromWizard: opt.fromWizard || null,
        meta: opt.meta || null,
        vars: null, varsNote: '', varsErr: '', varsOpen: false, varsText: '',
        wi: null,
        redraw: () => this._txDraw(),
      };
      this._tx.text = this._tx.sources[0].template;
      this._txShow();
      this._txRun();
    },

    // a box's templates: a template helper's (its state, availability, icon, attributes), or an automation's or script's
    async _txFromBox(key) {
      const m = this._model, n = m && m.nodes.get(key);
      if (!n) return;
      if (n.domain === 'automation' || n.domain === 'script') {
        const cfg = await this._fetchConfig(key);
        const found = tplFields(cfg).map((f) => ({ place: f.place, template: f.template, limited: f.limited, path: f.path }));
        if (!found.length) { this._toast(T('ts_no_tpl_in_item', { name: n.name })); return; }
        this._txOpen({ key, name: n.name, sources: found });
        return;
      }
      const res = await this._ws({ type: 'functions_board/sources', entity_ids: [key], include_templates: true }, { optional: 'an entity that isn\'t a template helper has no templates to give', fallback: null });
      const info = res && res.sources && res.sources[key];
      const t = (info && info.templates) || {};
      const rule = (info && info.rule && info.rule.kind === 'template' && info.rule) || {};
      const sources = [];
      const state = t.state || rule.state;
      if (state) sources.push({ place: T('ts_src_state'), template: state });
      const avail = t.availability || rule.availability;
      if (avail) sources.push({ place: T('ts_src_avail'), template: avail });
      if (t.icon) sources.push({ place: T('ts_src_icon'), template: t.icon });
      Object.entries(t.attributes || {}).forEach(([a, v]) => sources.push({ place: T('ts_src_attr', { attr: a }), template: v }));
      if (!sources.length) { this._toast(T('ts_no_tpl_found', { name: n.name })); return; }
      this._txOpen({ key, name: n.name, sources, meta: t });
      // written as the studio writes it: it can be edited there, in the person's terms
      if (state && this._full() && (await this._twRead(state, avail || ''))) {
        if (this._tx && this._tx.key === key && this._$.modal.querySelector('.txdlg')) {
          this._tx.studio = true;
          const foot = this._$.modal.querySelector('.txdlg .dft');
          if (foot) foot.outerHTML = this._txFoot();
        }
      }
    },
    _txClosed() { this._tx = null; this._clock.cancel('tx-run'); },

    // Explain changes nothing: Close, Copy the template, Back to the builder; the one primary edits it in the studio
    // (in the person's terms when the studio wrote it, else as Jinja), only in Full manager
    _txFoot() {
      const tx = this._tx, left = [btn({ kind: 'text', act: 'tx-copy', icon: 'mdi:content-copy', text: T('tx_copy') })];
      if (tx.fromWizard) left.unshift(btn({ kind: 'text', act: 'tx-back', icon: 'mdi:arrow-left', text: T('tx_back_builder') }));
      else if (tx.studio && this._full()) left.push(btn({ kind: 'text', act: 'tx-custom', icon: 'mdi:pencil-box-outline', text: T('tx_edit_save') }));
      const primary = !this._full() ? null : tx.studio ? { act: 'tx-studio', icon: 'mdi:code-braces-box', text: T('tw_open_studio') }
        : tx.fromWizard ? null : { act: 'tx-custom', icon: 'mdi:pencil-box-outline', text: T('tx_edit_save') };
      return dialogFoot({ left, cancel: 'close', primary });
    },

    _txShow() {
      const tx = this._tx, m = this._$.modal;
      if (!tx) return;
      m.hidden = false;
      const srcTabs = tx.sources.length > 1
        ? `<div class="txsrc">${tabs({ act: 'tx-src', value: String(tx.idx), label: T('tx_sources_a11y'), items: tx.sources.map((s, i) => [String(i), esc(s.place)]) })}</div>` : '';
      m.innerHTML = dialog({ help: 'template-studio#explain-a-template',
        cls: 'txdlg', icon: 'mdi:text-box-search-outline', title: (esc(tx.name) && T('tx_h_of', { name: esc(tx.name) })) || T('tx_h'), lead: T('tx_lead'),
        body: `${srcTabs}
        <div class="txgrid">
          <div class="txleft">
            <div class="txedwrap">
              <label class="txlab" for="txtpl">${T('tx_template_h')}</label>
              <span class="selbox txedbox" data-key="txed"><textarea id="txtpl" class="txed" name="txtpl" rows="7" spellcheck="false">${esc(tx.text)}</textarea></span>
              <div class="txnote">${T('tx_not_saved')}</div>
            </div>
            <div class="txtraps" aria-live="polite"></div>
          </div>
          <div class="txright">
            <div class="txsumbox" aria-live="polite"></div>
            <div class="txstepbox"></div>
          </div>
        </div>`,
        foot: this._txFoot(),
      });
      this._txEditor(m.querySelector('.txedbox'), tx.text, (v) => this._txInput({ name: 'txtpl', value: v }));
      this._txDraw();
    },

    // (0.37.0) Home Assistant's own template editor (colors, line numbers, entity names as you type, find) in place
    // of the plain box, once Home Assistant has it loaded; the plain box stays where it hasn't
    _txEditor(box, value, onValue) {
      if (!box) return;
      const mount = () => {
        if (!box.isConnected || (box.firstElementChild && box.firstElementChild.tagName === 'HA-SELECTOR')) return;
        const sel = document.createElement('ha-selector');
        sel.hass = this._hass;
        sel.selector = { template: {} };
        sel.value = value;
        sel.addEventListener('value-changed', (e) => { e.stopPropagation(); const v = e.detail && typeof e.detail.value === 'string' ? e.detail.value : ''; sel.value = v; onValue(v); });
        box.innerHTML = '';
        box.appendChild(sel);
      };
      if (customElements.get('ha-selector')) mount(); else this._ensureSelector().then((ok) => { if (ok) mount(); });
    },
    // the editor's text set from outside (a fix, another tab), whichever editor it is
    _txEditorSet(box, value) {
      const el = box && box.firstElementChild;
      if (el) el.value = value;
    },
    // a place in the template shown in its editor: selected, and scrolled to
    _txEditorSelect(box, a, b) {
      const el = box && box.firstElementChild;
      if (!el) return;
      if (el.tagName === 'TEXTAREA') { el.focus({ preventScroll: false }); el.setSelectionRange(a, b); return; }
      // Home Assistant's code editor is CodeMirror, two shadow roots in
      const deep = (root, name) => { if (!root) return null; const hit = root.querySelector && root.querySelector(name); if (hit) return hit; for (const x of (root.querySelectorAll ? root.querySelectorAll('*') : [])) { if (x.shadowRoot) { const r = deep(x.shadowRoot, name); if (r) return r; } } return null; };
      const code = deep(el.shadowRoot, 'ha-code-editor'), cm = code && code.codemirror;
      try { if (cm) { cm.dispatch({ selection: { anchor: a, head: b }, scrollIntoView: true }); cm.focus(); } } catch (e) { /* its place is still said in the step */ }
    },

    // the steps, the values and the traps, drawn into the dialog (the template's box is left as it is: it may have focus)
    _txDraw() {
      const tx = this._tx, m = this._$.modal;
      if (!tx || !m.querySelector('.txdlg')) return;
      this._put(m.querySelector('.txsumbox'), this._txSumHtml(tx));
      this._put(m.querySelector('.txstepbox'), this._txStepsHtml(tx));
      this._put(m.querySelector('.txtraps'), this._txTrapsHtml(tx, 'explain'));
    },
    // what it gives, its value now, what it needs from a run, when it updates, and What if
    _txSumHtml(tx) {
      if (!tx.text.trim()) return `<div class="muted pad">${T('tx_paste')}</div>`;
      if (!tx.parsed) return `<div class="muted pad">${T('tx_reading')}</div>`;
      if (!tx.parsed.ok) {
        const e = tx.parsed.error || {};
        return `<div class="txerr"><b>${T('tx_bad')}</b> ${esc(e.message || '')}${e.line ? ' ' + esc(T('tx_bad_line', { line: e.line })) : ''}</div>`;
      }
      const now = tx.now, needs = (tx.ex.needs || []).filter((n) => !(tx.vars && n in tx.vars));
      // (0.37.0) with nothing given for what only a run has, "undefined" isn't an error: it's said as what it is
      const nowHtml = now == null ? '' : now.error
        ? (needs.length ? `<div class="txnow"><span class="txk">${T('tx_now_h')}</span> <span class="muted">${T('tx_now_run_only')}</span></div>`
          : `<div class="txnow txbadv"><span class="txk">${T('tx_now_h')}</span> ${esc(T('tx_cant', { error: now.error }))}</div>`)
        : `<div class="txnow"><span class="txk">${tx.vars ? T('tx_now_with_h') : T('tx_now_h')}</span> <code>${esc(this._txShown(now.result))}</code></div>`;
      return `<div class="txsum">${esc(tx.ex.summary)}</div>${nowHtml}${this._txNeedsHtml(tx)}${this._txUpdatesHtml(tx)}${this._txWiHtml(tx)}`;
    },
    _txStepsHtml(tx) {
      return tx.parsed && tx.parsed.ok && tx.ex ? `<ol class="txsteps">${tplSteps(tx.ex.steps).map((s) => this._txStepHtml(s, tx)).join('')}</ol>` : '';
    },
    _txTrapsHtml(tx, where) {
      // (the button's action written out for each place it's drawn)
      const fix = (t, i) => (where === 'studio' ? `<button class="chip" data-act="tw-fix" data-i="${i}" title="${esc(t.fix.label)}">` : where === 'studio-avail' ? `<button class="chip" data-act="tw-fix-a" data-i="${i}" title="${esc(t.fix.label)}">` : `<button class="chip" data-act="tx-fix" data-i="${i}" title="${esc(t.fix.label)}">`) + `<ha-icon icon="mdi:auto-fix"></ha-icon>${esc(t.fix.label)}</button>`;
      if (!tx.traps.length) return tx.parsed && tx.parsed.ok ? `<div class="txk">${T('tx_traps_h')}</div><div class="muted">${T('tx_no_traps')}</div>` : '';
      return `<div class="txk">${T('tx_traps_h')}</div>` + tx.traps.map((t, i) => `<div class="txtrap ${t.sev}" data-key="trap${i}"${t.span ? ` data-act="tx-hi" data-span="${t.span[0]},${t.span[1]}"` : ''}><span class="txsev">${esc(t.sev === 'error' ? T('tx_sev_error') : t.sev === 'warn' ? T('tx_sev_warn') : T('tx_sev_note'))}</span><span>${esc(t.text)}</span>${t.fix ? fix(t, i) : ''}</div>`).join('');
    },
    // (0.37.0) what only a run gives it (trigger, this, a value that came in, a script's fields): its last run's, or typed
    _txNeedsHtml(tx) {
      const all = tx.ex.needs || [];
      if (!all.length) return '';
      const canRun = !!tx.key && /^(automation|script)\./.test(tx.key);
      const using = tx.vars
        ? `<div class="hint">${esc(tx.varsNote || T('tx_vars_typed'))} ${btn({ kind: 'text', act: 'tx-vars-clear', text: T('tx_vars_clear') })}</div>` : '';
      const typing = tx.varsOpen
        ? `<label class="txvarsl">${T('tx_vars_type_h')}<textarea name="txvars" class="txed" rows="6" spellcheck="false">${esc(tx.varsText)}</textarea></label>${tx.varsErr ? `<div class="hint txbadv" role="alert">${esc(tx.varsErr)}</div>` : ''}` : (tx.varsErr ? `<div class="hint txbadv" role="alert">${esc(tx.varsErr)}</div>` : '');
      return `<div class="txneed" data-key="txneed"><span class="txk">${T('tx_need_h')}</span>
        <div>${esc(T('tx_need', { list: all.join(', ') }))}</div>
        <div class="txrow">${canRun ? btn({ kind: 'text', act: 'tx-vars-run', icon: 'mdi:history', text: T('tx_vars_run') }) : ''}${btn({ kind: 'text', act: 'tx-vars-type', icon: 'mdi:pencil-outline', text: T('tx_vars_type') })}</div>
        ${using}${typing}</div>`;
    },
    // (0.37.0) What if: the template worked out by Home Assistant as though what it reads were in another state
    _txWiHtml(tx) {
      const ids = ((tx.listeners && tx.listeners.entities) || []).slice(0, WI_MAX), wi = tx.wi || {};
      if (!ids.length) return '';
      const res = (r) => (!r ? `<span class="muted">${T('tx_reading')}</span>` : r.ok ? `<code>${esc(this._txShown(r.value))}</code>` : `<span class="txbadv">${esc(T('tx_cant', { error: r.err }))}</span>`);
      const head = `<button class="txwih" data-act="tx-wi-open" aria-expanded="${wi.open ? 'true' : 'false'}"><ha-icon icon="${wi.open ? 'mdi:chevron-down' : 'mdi:chevron-right'}"></ha-icon>${T('tx_wi_h')}</button>`;
      if (!wi.open) return `<div class="txwi" data-key="txwi">${head}</div>`;
      const rows = wi.rows ? wi.rows.map((r) => `<li data-key="wi-${esc(r.id)}"><span>${esc(T('tx_wi_row', { name: this._nameOf(r.id) }))}</span> ${res(r.res)}</li>`).join('') : '';
      const c = wi.custom || { id: '', st: '' };
      return `<div class="txwi" data-key="txwi">${head}
        <div class="hint">${T('tx_wi_lead')}</div>
        <div class="txrow">${btn({ kind: 'text', act: 'tx-wi-run', icon: 'mdi:help-rhombus-outline', text: T('tx_wi_run') })}</div>
        ${rows ? `<ul class="txwirows">${rows}</ul>` : ''}
        <div class="txrow txwic"><select name="txwi_id" aria-label="${esc(T('tx_wi_which'))}"><option value="">${T('tx_wi_which')}</option>${ids.map((id) => `<option value="${esc(id)}"${c.id === id ? ' selected' : ''}>${esc(this._nameOf(id))}</option>`).join('')}</select>
          <input name="txwi_st" value="${esc(c.st || '')}" placeholder="${esc(T('tx_wi_state'))}" aria-label="${esc(T('tx_wi_state'))}">${c.id && c.st !== '' ? `<span class="txwires">${res(c.res)}</span>` : ''}</div>
      </div>`;
    },

    _txStepHtml(s, tx = this._tx) {
      const v = tx.values[s.id], err = tx.errors[s.id];
      let val = '';
      if (v) val = `<span class="txval" title="${esc(this._txKind(v.type))}">${esc(this._txValue(v))}</span>`;
      else if (err) val = `<span class="txval txbadv">${esc(T('tx_cant', { error: err }))}</span>`;
      else if (s.run) val = `<span class="txval muted">${T('tx_run_only')}</span>`;
      const mark = s.kind === 'text' ? '' : `<span class="txmark">${s.mark}</span>`;
      const hint = s.hint ? `<span class="txhint" title="${esc(s.hint)}" aria-label="${esc(T('tx_hint_t'))}">?</span>` : '';
      const spanAttr = s.span ? ` data-act="tx-hi" data-span="${s.span[0]},${s.span[1]}"` : '';
      return `<li class="txstep k-${s.kind}" data-key="${s.id}" style="--d:${s.depth}"${spanAttr}>${mark}<div class="txbody"><div class="txtext">${esc(s.text)}</div>${s.code && s.kind !== 'text' ? `<code class="txcode">${esc(s.code.length > 140 ? s.code.slice(0, 137) + '…' : s.code)}</code>` : ''}${val}</div>${hint}</li>`;
    },

    // a value as Home Assistant gave it: text in quotes, state objects short, the rest as it reads
    _txValue(v) {
      const t = v.type;
      if (t === 'str') return '“' + v.text + '”';
      if (t === 'bool') return v.text === 'True' ? T('tpl_true') : T('tpl_false');
      if (t === 'NoneType') return T('tpl_none');
      if (t === 'not_reached') return T('tx_not_reached');
      if (/Undefined$/.test(t)) return T('tx_undefined');
      if (/TemplateState/.test(t)) {
        const eq = v.text.match(/^([a-z_][a-z0-9_]*\.[a-z0-9_]+)\s*=\s*([\s\S]*)$/);
        if (eq) return `${this._nameOf(eq[1])} (${eq[2].trim()})`;
      }
      if (/<state\s+[a-z_][a-z0-9_]*\.[a-z0-9_]+=/.test(v.text)) {
        const items = [...v.text.matchAll(/<state\s+([a-z_][a-z0-9_]*\.[a-z0-9_]+)=([^;>]*)/g)]
          .map(([, id, st]) => `${this._nameOf(id)} (${st.trim()})`);
        if (items.length) {
          const cut = v.text.endsWith('…') || (v.text.length >= 400 && !/[\])>]$/.test(v.text.trim()));
          return items.join(', ') + (cut ? ', …' : '');
        }
      }
      return v.text;
    },
    _txKind(t) {
      if (t === 'str') return T('tx_t_text');
      if (t === 'int' || t === 'float') return T('tx_t_number');
      if (t === 'bool') return T('tx_t_bool');
      if (t === 'list' || t === 'tuple' || t === 'generator' || t === 'set') return T('tx_t_list');
      if (t === 'dict') return T('tx_t_mapping');
      if (t === 'datetime') return T('tx_t_datetime');
      if (t === 'timedelta') return T('tx_t_duration');
      if (/TemplateState/.test(t)) return T('tx_t_state');
      return t;
    },
    _txShown(r) { return r == null ? T('tpl_none') : typeof r === 'string' ? r : JSON.stringify(r); },

    // when Home Assistant renders it again: its own answer (the listeners of the render)
    _txUpdatesHtml(tx = this._tx) {
      const l = tx.listeners;
      if (!l) return '';
      const lines = [];
      if (l.all) lines.push(T('tx_upd_all'));
      if ((l.domains || []).length) lines.push(T('tx_upd_domains', { list: l.domains.join(', ') }));
      if ((l.entities || []).length) lines.push(T('tx_upd_entities', { list: l.entities.slice(0, 12).map((e) => this._nameOf(e)).join(', ') + (l.entities.length > 12 ? T('and_more', { n: l.entities.length - 12 }) : '') }));
      if (l.time) lines.push(T('tx_upd_time'));
      if (!lines.length) lines.push(T('tx_upd_never'));
      return `<div class="txupd"><span class="txk">${T('tx_upd_h')}</span><ul>${lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    },

    _txSoon() { this._clock.after('tx-run', 350, () => this._txRun()); },

    // read the template (Home Assistant's parser), explain it, find its traps, then ask Home Assistant for the values
    async _txRun() {
      const tx = this._tx;
      if (!tx) return;
      const seq = ++tx.seq;
      await this._txAnalyse(tx, () => this._tx === tx && seq === tx.seq && !!this._$.modal.querySelector('.txdlg'));
    },
    // (0.37.0) the same look for any holder of a template (Explain's dialog, the studio's Custom Jinja): tx has its
    // text, what's found is put on it, and tx.redraw() draws it as each part arrives; live() says it's still wanted
    async _txAnalyse(tx, live) {
      const text = tx.text, src = (tx.sources && tx.sources[tx.idx]) || {};
      const none = () => { tx.parsed = null; tx.ex = null; tx.traps = []; tx.values = {}; tx.errors = {}; tx.now = null; tx.listeners = null; };
      if (!text.trim()) { none(); tx.redraw(); return; }
      const parsed = await this._ws({ type: 'functions_board/template_parse', template: text }, { fallback: null });
      if (!live()) return;
      tx.parsed = parsed || { ok: false, error: { message: T('tx_no_parse') } };
      tx.values = {}; tx.errors = {}; tx.now = null; tx.listeners = null;
      if (tx.wi) tx.wi = { open: tx.wi.open, rows: null, custom: tx.wi.custom ? { id: tx.wi.custom.id, st: tx.wi.custom.st, res: null } : null };
      tx.ex = tplExplain(tx.parsed, { nameOf: (id) => this._nameOf(id), have: tx.vars ? Object.keys(tx.vars) : [] });
      tx.traps = tx.parsed.ok ? tplTraps(tx.parsed, { limited: !!src.limited, exists: (id) => !!this._hass.states[id] || this._entMap.has(id) }) : [];
      tx.redraw();
      if (!tx.parsed.ok) return;
      const vars = tx.vars || undefined;
      // the whole template, and when it updates
      this._txWhole(text, vars).then((r) => { if (live()) { tx.now = r; tx.listeners = r.listeners || null; tx.redraw(); if (tx.wi && tx.wi.custom && tx.wi.custom.id) this._txWiCustom(tx); } });
      // the steps: one render per place, each step alone when that fails
      for (const pr of tplProbes(tx.parsed, tx.ex.steps)) {
        let got = null;
        try { got = tplProbeRead(await this._renderRaw(pr.template, vars)); } catch (e) { got = null; }
        if (!live()) return;
        if (got) Object.assign(tx.values, got);
        else {
          for (const id of pr.ids) {
            try {
              const one = tplProbeRead(await this._renderRaw(tplProbeOne(tx.parsed, pr, id), vars));
              if (one && one[id]) tx.values[id] = one[id];
              else tx.errors[id] = T('tx_no_value');
            } catch (e) { tx.errors[id] = errText(e); }
            if (!live()) return;
          }
        }
        tx.redraw();
      }
    },
    // whichever look is in front: Explain's dialog, else the studio's Custom Jinja
    _txCx() {
      if (this._tx && this._$.modal.querySelector('.txdlg')) return this._tx;
      return this._twCx();
    },
    _txAgain(tx) { if (tx === this._tx) this._txRun(); else this._twCxRun(); },

    // ---- (0.37.0) what only a run gives it
    _txVarsSet(vars, note) {
      const tx = this._txCx();
      if (!tx) return;
      tx.vars = vars; tx.varsNote = note || ''; tx.varsErr = '';
      if (!vars) { tx.varsOpen = false; tx.varsText = ''; }
      this._txAgain(tx);
    },
    // the variables of the automation's or script's newest kept run, as Home Assistant's trace has them
    async _txVarsRun() {
      const tx = this._txCx();
      if (!tx || !tx.key) return;
      const dom = tx.key.split('.')[0], reg = this._entMap.get(tx.key), st = this._hass.states[tx.key];
      const id = (reg && reg.unique_id) || (dom === 'script' ? tx.key.slice(7) : st && st.attributes.id);
      const list = id ? await this._ws({ type: 'trace/list', domain: dom, item_id: id }, { optional: 'one without an id, or that never ran, keeps no traces', fallback: [] }) : [];
      const last = (list || []).filter((r) => r.timestamp && r.timestamp.start).sort((a, b) => Date.parse(b.timestamp.start) - Date.parse(a.timestamp.start))[0];
      const tr = last ? await this._ws({ type: 'trace/get', domain: dom, item_id: id, run_id: last.run_id }, { optional: 'a trace can be gone: Home Assistant keeps only the last few runs', fallback: null }) : null;
      if (this._txCx() !== tx) return;
      if (!tr || !tr.trace) { tx.varsErr = T('tx_vars_no_run', { name: this._nameOf(tx.key) }); tx.redraw(); return; }
      const vars = {};
      Object.values(tr.trace).flat().filter((x) => x && x.changed_variables).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
        .forEach((x) => Object.assign(vars, x.changed_variables));
      delete vars.context;
      this._txVarsSet(vars, T('tx_vars_from_run', { when: new Date(last.timestamp.start).toLocaleString() }));
    },
    // typed: a place to write them, started with the shape of each
    _txVarsType() {
      const tx = this._txCx();
      if (!tx) return;
      tx.varsOpen = !tx.varsOpen;
      if (tx.varsOpen && !tx.varsText) {
        const start = {};
        (tx.ex.needs || []).forEach((n) => { start[n] = tx.vars && n in tx.vars ? tx.vars[n] : (n in VARS_START ? VARS_START[n] : ''); });
        tx.varsText = JSON.stringify(start, null, 2);
      }
      tx.redraw();
    },
    _txVarsTyped(text) {
      const tx = this._txCx();
      if (!tx) return;
      tx.varsText = text;
      let v = null;
      try { v = JSON.parse(text); } catch (e) { v = null; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) { tx.varsErr = T('tx_vars_bad'); tx.redraw(); return; }
      tx.vars = v; tx.varsNote = T('tx_vars_typed'); tx.varsErr = '';
      this._clock.after('tx-vars', 500, () => { if (this._txCx() === tx) this._txAgain(tx); });
    },

    // ---- (0.37.0) What if
    _txWiState(id, state) {
      const now = new Date().toISOString(), real = this._hass.states[id];
      const gone = state === 'unavailable' || state === 'unknown';
      return { [id]: { state: String(state), attributes: gone ? {} : Object.assign({}, real && real.attributes), last_changed: now, last_updated: now } };
    },
    // each entity it reads, in turn, as unavailable: the quickest way to find the one that stops it
    async _txWiRun() {
      const tx = this._txCx();
      if (!tx || !tx.listeners) return;
      const ids = (tx.listeners.entities || []).slice(0, WI_MAX), text = tx.text;
      tx.wi = Object.assign({ custom: null }, tx.wi, { open: true, rows: ids.map((id) => ({ id, res: null })) });
      tx.redraw();
      for (const row of tx.wi.rows) {
        const r = await this._sbxTplIf(text, this._txWiState(row.id, 'unavailable'), tx.vars);
        if (this._txCx() !== tx || tx.text !== text || !tx.wi || !tx.wi.rows || !tx.wi.rows.includes(row)) return;
        row.res = r;
        tx.redraw();
      }
    },
    async _txWiCustom(tx) {
      const c = tx.wi && tx.wi.custom;
      if (!c || !c.id || c.st === '') return;
      const text = tx.text, r = await this._sbxTplIf(text, this._txWiState(c.id, c.st), tx.vars);
      if (this._txCx() !== tx || tx.text !== text || !tx.wi || tx.wi.custom !== c) return;
      c.res = r;
      tx.redraw();
    },

    // the template rendered whole, with Home Assistant's listeners (what makes it render again)
    _txWhole(template, variables) {
      return new Promise((resolve) => {
        let done = false, un = null;
        const fin = (v) => { if (done) return; done = true; this._clock.cancel(to); resolve(v); if (un) this._ha.drop(un); };
        const to = this._clock.deadline(8000, () => fin({ error: T('tx_timeout') }));
        un = this._haConn.subscribeMessage((m) => {
          if (m && m.error) { if (m.level !== 'WARNING') fin({ error: String(m.error) }); return; }
          fin({ result: m ? m.result : null, listeners: m ? m.listeners : null });
        }, Object.assign({ type: 'render_template', template, strict: false, report_errors: true, timeout: 3 }, variables ? { variables } : {}), { fallback: null }).then((u) => { if (!u) fin({ error: T('tx_no_value') }); return u; });
      });
    },

    _txPick(i) {
      const tx = this._tx;
      if (!tx || !tx.sources[i]) return;
      tx.idx = i;
      tx.text = tx.sources[i].template;
      // 0.20.1: the other tab's explanation goes at once, so it never shows under this tab while this one is read
      tx.parsed = null; tx.ex = null; tx.traps = []; tx.values = {}; tx.errors = {}; tx.now = null; tx.listeners = null;
      tx.wi = null;
      this._txShow();
      this._txRun();
    },
    _txFix(i) {
      const tx = this._tx, t = tx && tx.traps[i];
      if (!t || !t.fix || !tx.parsed || !tx.parsed.ok) return;
      tx.text = tplFix(tx.parsed.source, t.fix.edits);
      this._txEditorSet(this._$.modal.querySelector('.txedbox'), tx.text);
      this._toast(T('tx_fixed'));
      this._txRun();
    },
    _txCopy() {
      const tx = this._tx;
      if (!tx) return;
      const done = () => this._toast(T('tx_copied'));
      try { navigator.clipboard.writeText(tx.text).then(done, () => this._toast(T('tx_copy_failed'))); } catch (e) { this._toast(T('tx_copy_failed')); }
    },
    _txHi(spanStr) {
      if (!spanStr) return;
      const [a, b] = String(spanStr).split(',').map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return;
      const inDialog = this._tx && this._$.modal.querySelector('.txdlg');
      this._txEditorSelect(inDialog ? this._$.modal.querySelector('.txedbox') : this._$.page.querySelector('.twdlg .selbox[data-tw-sel="tw_cstate"]'), a, b);
    },
    // (0.37.0) Back to the builder: the studio is the page under this dialog, as it was
    _txBack() { if (this._tx && this._tx.fromWizard) this._closeModal(); },
    async _txToCustom() {
      const tx = this._tx;
      if (!tx) return;
      const src = tx.sources[tx.idx] || {};
      const stateSrc = tx.sources.find((s) => s.place === T('ts_src_state'));
      const availSrc = tx.sources.find((s) => s.place === T('ts_src_avail'));
      const iconSrc = tx.sources.find((s) => s.place === T('ts_src_icon'));
      const state = (stateSrc ? (tx.idx === tx.sources.indexOf(stateSrc) ? tx.text : stateSrc.template) : tx.text) || '';
      const avail = availSrc ? (tx.idx === tx.sources.indexOf(availSrc) ? tx.text : availSrc.template) : '';
      const icon = iconSrc ? (tx.idx === tx.sources.indexOf(iconSrc) ? tx.text : iconSrc.template) : '';
      const e = tx.key && this._entMap.get(tx.key);
      const st = tx.key && this._hass.states[tx.key];
      const a = (st && st.attributes) || {};
      const meta = tx.meta || {};
      const isAuto = !!(tx.key && /^(automation|script)\./.test(tx.key));
      const entryId = (e && e.config_entry_id) || meta.entry_id || null;
      if (tx.key && !isAuto && entryId && this._twFromHelper) {
        const ok = await this._twFromHelper({ key: tx.key, name: tx.name || a.friendly_name || tx.key }, { state, avail, icon: icon || meta.icon || '' });
        if (ok) return;
      }
      const isYamlHelper = !!(tx.key && !isAuto && !entryId);
      const kind = tx.key && !isAuto ? tx.key.split('.')[0] : null;
      const kSpec = kind && TPL_KINDS[kind];
      const ctype = kind === 'button' ? 'action'
        : (kSpec && kSpec.types.length === 1) ? kSpec.types[0]
        : a.device_class === 'timestamp' ? 'timestamp'
        : (a.unit_of_measurement || a.state_class) ? 'number'
        : 'text';
      const extra = Object.assign({}, meta.extras || {});
      if (Array.isArray(extra.fan_speeds)) extra.fan_speeds = extra.fan_speeds.join(', ');
      this._twOpen({
        custom: true,
        customState: state,
        customAvail: avail,
        customIcon: icon || meta.icon || '',
        // (0.37.0) an automation's template, or one pasted: the type is what it gives
        customType: isAuto || !tx.key ? undefined : ctype,
        customYaml: !!meta.triggered,
        useYaml: isYamlHelper,
        yamlEdit: isYamlHelper,
        uid: meta.unique_id || (e && e.unique_id) || undefined,
        attrs: Object.entries(meta.attributes || {}),
        trigs: Array.isArray(meta.triggers) ? meta.triggers : [],
        delayOn: meta.delay_on || '',
        delayOff: meta.delay_off || '',
        autoOff: meta.auto_off || '',
        extra,
        key: isAuto ? null : (tx.key || null),
        entryId: isAuto ? null : entryId,
        kind,
        name: isAuto ? '' : (tx.name || a.friendly_name || ''),
        unit: isAuto ? '' : (a.unit_of_measurement || ''),
        dc: isAuto ? '' : (a.device_class || ''),
        sc: isAuto ? '' : (a.state_class || ''),
        dest: isAuto ? 'automation' : 'helper',
        auto: isAuto ? tx.key : '',
        as: isAuto && src.place ? 'replace' : 'condition',
        // (0.37.0) the template being replaced is this one, by where it is (when Explain knows) and what it says as
        // saved: never Explain's own number for it, which isn't the automation's
        placeOf: isAuto && src.place ? { path: src.path || null, template: src.template } : null,
      });
    },
    _txInput(t) {
      if (!t) return false;
      if (t.name === 'txvars') { this._txVarsTyped(t.value); return true; }
      if (t.name === 'txwi_st') {
        const tx = this._txCx();
        if (!tx) return false;
        tx.wi = Object.assign({ open: true, rows: null }, tx.wi);
        tx.wi.custom = { id: (tx.wi.custom && tx.wi.custom.id) || '', st: t.value, res: null };
        this._clock.after('tx-wi', 400, () => { if (this._txCx() === tx) { tx.redraw(); this._txWiCustom(tx); } });
        return true;
      }
      if (!this._tx || t.name !== 'txtpl') return false;
      this._tx.text = t.value;
      this._txSoon();
      return true;
    },
    _txChange(t) {
      if (!t || t.name !== 'txwi_id') return false;
      const tx = this._txCx();
      if (!tx) return false;
      tx.wi = Object.assign({ open: true, rows: null }, tx.wi);
      tx.wi.custom = { id: t.value, st: (tx.wi.custom && tx.wi.custom.st) || '', res: null };
      tx.redraw();
      this._txWiCustom(tx);
      return true;
    },
};
