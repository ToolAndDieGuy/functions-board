import { T, P, TUNE_MODES, actSummary, btn, canon, condSummary, durLike, durParts, durSecs, errText, esc, field, humanize, pathKey, section, seg, tag, toList, toggle, trigSummary, tuneBpFields, tuneEdits, tuneGet, tunePut, tuneSteps, tuneToggle } from '../lib/index.js';

// what a Replace can take on (a step naming one of these opens Replace on it)
const BROKEN = new Set(['e_missing', 'e_notloaded', 'e_disabled', 'e_unavail', 'd_missing', 'd_disabled']);
// the words a value's field is labelled with (a service's data is labelled with its own key); every key written out, as
// the static test reads them
const FIELD_WORDS = {
  for: () => T('tune_f_for'), delay: () => T('tune_f_delay'), timeout: () => T('tune_f_timeout'), above: () => T('tune_f_above'), below: () => T('tune_f_below'),
  to: () => T('tune_f_to'), from: () => T('tune_f_from'), state: () => T('tune_f_state'), at: () => T('tune_f_at'), after: () => T('tune_f_after'),
  before: () => T('tune_f_before'), offset: () => T('tune_f_offset'), count: () => T('tune_f_count'), alias: () => T('tune_f_alias'), description: () => T('tune_f_desc'),
  mode: () => T('tune_f_mode'), max: () => T('tune_f_max'), value_template: () => T('tune_f_tpl'), wait_template: () => T('tune_f_wait_tpl'),
};
const HEADS = {
  if: () => T('tune_h_if'), then: () => T('tune_h_then'), else: () => T('tune_h_else'), default: () => T('tune_h_default'),
  while: () => T('tune_h_while'), until: () => T('tune_h_until'), repeat: () => T('tune_h_repeat'), parallel: () => T('tune_h_parallel'),
};
const SECS = {
  triggers: [() => T('tune_s_when'), () => T('tune_none_when')], conditions: [() => T('tune_s_if'), () => T('tune_none_if')], actions: [() => T('tune_s_then'), () => T('tune_none_then')],
};
const MODES = {
  single: [() => T('tune_mode_single'), () => T('tune_mode_single_t')], restart: [() => T('tune_mode_restart'), () => T('tune_mode_restart_t')],
  queued: [() => T('tune_mode_queued'), () => T('tune_mode_queued_t')], parallel: [() => T('tune_mode_parallel'), () => T('tune_mode_parallel_t')],
};

export const tunePart = {
    /* ======================================================================================================
       part: tune: the Tune panel (0.24.0): a quick-edit drawer in front of Home Assistant's editor. Clicking Edit on an
       automation or script opens it: what it does in words, the values worth tuning (durations, thresholds, states,
       its mode), each step switched on or off, a blueprint's inputs; Try in sandbox on the unsaved values, then Save
       through the gateway (one undo step). Edits are made in place by lib/tune.js, so steps and keys it doesn't know
       pass through untouched; adding, moving or deleting steps is Home Assistant's editor's, one click away. Owns
       _tune (PARTS): { cur: the item open, drafts: unsaved changes by entity id (kept when the drawer shows
       something else, until saved or discarded), bps: blueprints read, seq }.
       ====================================================================================================== */
    _tuneState() { return this._tune; },
    _tuneDirty(t) { return !!t && !t.ro && tuneEdits(t.base, t.draft).length > 0; },
    async _openTune(n) {
      const S = this._tuneState(), dom = n.domain, id = this._itemId(n);
      this._closeMenu();
      this._capture = null;
      const st = this._dw.open('tune', { key: n.key });
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(this._tuneTitle(n.name))}</span>${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="tune"><div class="muted pad">${T('reading_configs')}</div></div>`);
      this._fitLitbar();
      const seq = ++S.seq;
      // what's stored is what's saved and undone; a version tab's config, or one set up in YAML (nothing stored), is
      // shown and can't be changed here
      let base = null, ro = null;
      if (this._ver) { base = await this._fetchConfig(n.key); ro = 'version'; }
      else if (id) base = await this._readStoredConfig(dom, id);
      if (!base && !ro) { base = await this._fetchConfig(n.key); ro = 'yaml'; }
      if (!this._dw.current(st) || seq !== S.seq) return;
      if (!base) {
        this._put(d.querySelector('.tune'), `<p class="tnote">${T('tune_unreadable')}</p>${btn({ act: 'tune-ha', text: T('tune_open_ha'), icon: 'mdi:home-assistant' })}`);
        S.cur = { key: n.key, dom, id, name: n.name, ro: 'none' };
        return;
      }
      const meta = base.use_blueprint ? await this._tuneBlueprint(dom, base.use_blueprint.path) : null;
      if (!this._dw.current(st) || seq !== S.seq) return;
      const kept = !ro && S.drafts.get(n.key);
      const t = { key: n.key, dom, id, name: n.name, label: (this._data && this._data.ui.current) || (this._model && this._model.label), base, draft: base, ro, meta, stale: false, bp: !!base.use_blueprint };
      // unsaved changes from before: back where they were; if what's stored changed since, they're shown over what they
      // were made on, and can't be saved over the new config
      if (kept) { t.draft = kept.draft; if (canon(kept.base) !== canon(base)) { t.stale = true; t.base = kept.base; } }
      S.cur = t;
      this._tuneDraw();
    },
    _tuneTitle(name) { return T('tune_title', { name, fnName: this._fnName((this._data && this._data.ui.current) || '') }); },
    // a blueprint's inputs and their selectors (blueprint/list, read once per kind)
    async _tuneBlueprint(dom, path) {
      const S = this._tuneState();
      if (!S.bps.has(dom)) S.bps.set(dom, await this._ws({ type: 'blueprint/list', domain: dom }, { optional: 'without the blueprints, inputs show as text', fallback: {} }));
      const all = S.bps.get(dom) || {}, b = all[path];
      return b && b.metadata ? b.metadata : null;
    },
    // the names a step's sentence uses, and the first entity it names on this board (its row lights that box)
    _tuneEnts(node) {
      if (!node || typeof node !== 'object') return [];
      const tg = node.target && typeof node.target === 'object' ? node.target : {};
      return [...toList(node.entity_id), ...toList(tg.entity_id), ...toList(node.data && node.data.entity_id)].filter((x) => typeof x === 'string');
    },
    // a step in words (the version comparison's wording); a service by Home Assistant's own name for it ("Turn on
    // Bed light"), and every sentence starting with a capital
    _tuneSentence(r) {
      const nm = (k) => this._boxName(k), a = r.node;
      let s;
      if (r.sec === 'trigger') s = trigSummary(a, nm);
      else if (r.sec === 'condition') s = condSummary(a, nm);
      else {
        const id = a && typeof a === 'object' && !a.alias && (a.action || a.service), svc = typeof id === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id) && this._tuneSvc(id);
        if (svc) {
          const tg = a.target && typeof a.target === 'object' ? a.target : {};
          const ents = [...toList(tg.entity_id), ...toList(a.entity_id), ...toList(a.data && a.data.entity_id)].filter((x) => typeof x === 'string').map(nm).join(', ');
          s = ents ? T('tune_svc_on', { svc: svc.name, ents }) : svc.name;
        } else s = actSummary(a, nm);
      }
      s = String(s);
      return /^[a-z_]+\.[a-z_]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1);
    },
    // a service as Home Assistant names it (its translations, when the frontend has them; else from its id: "Turn on"),
    // and its fields' names the same way
    _tuneSvc(id) {
      const [dom, svc] = String(id).split('.'), all = this._hass && this._hass.services;
      if (!all || !all[dom] || !all[dom][svc]) return null;
      const loc = (k) => { try { return (this._hass.localize && this._hass.localize(`component.${dom}.services.${svc}.${k}`)) || ''; } catch (e) { return ''; } };
      return { name: loc('name') || humanize(svc), field: (f) => loc(`fields.${f}.name`) || humanize(f) };
    },
    _tuneDraw() {
      const S = this._tuneState(), t = S.cur, d = this._$.drawer;
      if (!t || !t.base) return;
      const st = tuneSteps(t.draft, t.dom), off = !!t.ro;
      const broken = new Map(((this._model && this._model.problems) || []).filter((p) => BROKEN.has(p.kind)).map((p) => [p.ref, p]));
      const notes = [];
      if (t.ro === 'yaml') notes.push(`<p class="tnote">${T('tune_ro_yaml')}</p>`);
      if (t.ro === 'version') notes.push(`<p class="tnote">${T('tune_ro_version')}</p>`);
      if (t.stale) notes.push(`<p class="tnote twarn">${T('tune_stale')}</p>`);
      const secs = [];
      if (st.bp) {
        const fs = tuneBpFields(t.draft, t.meta);
        secs.push(section({ key: 'inputs', title: T('tune_s_inputs', { name: esc((t.meta && t.meta.name) || t.draft.use_blueprint.path) }), body: fs.length ? `<div class="tsf tbp">${fs.map((f) => this._tuneField(f, off)).join('')}</div>` : `<p class="muted">${T('tune_none_inputs')}</p>` }));
      }
      st.groups.forEach((g) => {
        const rows = g.rows.map((r) => this._tuneRow(r, off, broken)).join('');
        secs.push(section({ key: g.sec, title: SECS[g.sec][0](), body: rows || `<p class="muted">${SECS[g.sec][1]()}</p>` }));
      });
      secs.push(section({ key: 'settings', title: T('tune_s_settings'), body: `<div class="tsf tset">${st.settings.map((f) => this._tuneField(f, off)).join('')}</div>` }));
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(this._tuneTitle(t.name))}</span>${btn({ kind: 'icon', act: 'tune-ha', icon: 'mdi:home-assistant', label: T('tune_open_ha') })}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune">${notes.join('')}<p class="tlead">${st.bp ? T('tune_lead_bp') : T('tune_lead')}</p>${secs.join('')}</div><footer class="dft tfoot"></footer>`);
      this._tuneFoot();
      if (st.bp && !off) this._tuneMount();
    },
    _tuneRow(r, off, broken) {
      if (r.head) return `<div class="thd d${Math.min(r.depth, 4)}">${r.head === 'option' ? T('tune_h_option', { n: r.n }) : HEADS[r.head]()}</div>`;
      const ents = this._tuneEnts(r.node), hk = ents.find((k) => this._model && this._model.nodes.has(k)) || '';
      const sw = r.toggle ? toggle({ on: r.on, act: 'tune-on', data: { p: pathKey(r.path) }, label: r.on ? T('tune_sw_off') : T('tune_sw_on'), disabled: off }) : '<span class="fbswx"></span>';
      const bad = ents.filter((k) => broken.has(k));
      const acts = [
        ...r.tpls.map((x) => btn({ kind: 'text', act: 'tune-tpl', data: { p: pathKey(x.path) }, icon: 'mdi:code-braces', text: T('tune_explain', { what: this._tuneWord(x.key) }) })),
        ...bad.map((k) => btn({ kind: 'text', act: 'tune-rep', data: { ref: k }, icon: 'mdi:swap-horizontal-bold', text: T('tune_replace', { name: esc(this._boxName(k)) }) })),
      ];
      const tags = (r.on ? '' : tag(T('tune_off'), 'neutral')) + (bad.length ? tag(T('tune_missing'), 'red') : '');
      return `<div class="tstep d${Math.min(r.depth, 4)}${r.on ? '' : ' off'}" data-key="${esc(pathKey(r.path))}"${hk ? ` data-hk="${esc(hk)}"` : ''}>`
        + `<div class="tsl">${sw}<span class="tst">${esc(this._tuneSentence(r))}</span>${tags}</div>`
        + (r.fields.length || acts.length ? `<div class="tsf">${r.fields.map((f) => this._tuneField(f, off || !r.on)).join('')}${acts.join('')}</div>` : '')
        + '</div>';
    },
    _tuneWord(key) { return FIELD_WORDS[key] ? FIELD_WORDS[key]() : humanize(key); },
    // one value's field, its control in the form the value has; edited ones are marked
    _tuneField(f, off) {
      const t = this._tune.cur, pk = pathKey(f.path), v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path);
      const ed = canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was) ? ' ed' : '';
      const svf = f.svc && this._tuneSvc(f.svc), svl = svf && svf.field(f.key);
      const dis = off ? ' disabled' : '', label = f.kind === 'bp' ? esc(f.name) : svl ? esc(svl) : this._tuneWord(f.key);
      const attrs = `data-p="${esc(pk)}"${dis}`;
      if (f.kind === 'duration') {
        const p = durParts(durSecs(v) || 0);
        const box = (u, n, w) => `<input type="number" min="0" inputmode="numeric" class="tdin" data-u="${u}" ${attrs} value="${n}" aria-label="${esc(T('tune_dur_aria', { what: label, unit: w }))}"><span class="tu" aria-hidden="true">${w}</span>`;
        return `<div class="tfld tdur${ed}" role="group" aria-label="${esc(label)}" data-fp="${esc(pk)}"><span class="fbl">${label}</span><span class="tdc">${box('h', p.h, T('tune_u_h'))}${box('m', p.m, T('tune_u_min'))}${box('s', p.s, T('tune_u_s'))}</span></div>`;
      }
      if (f.kind === 'mode') {
        return `<div class="tfld tmode${ed}" data-fp="${esc(pk)}"><span class="fbl" id="tmodel">${label}</span>${off ? `<span>${MODES[v || 'single'][0]()}</span>` : seg({ act: 'tune-mode', value: v || 'single', label: T('tune_f_mode'), options: TUNE_MODES.map((m) => [m, MODES[m][0](), MODES[m][1]()]) })}</div>`;
      }
      if (f.kind === 'bp') {
        // Home Assistant's own selector once it's loaded (_tuneMount); until then, or without it, a plain field
        const sel = f.selector || {}, k = Object.keys(sel)[0] || 'text';
        let ctl;
        if (k === 'number') ctl = `<input type="number" step="any" ${attrs} value="${esc(v == null ? '' : v)}"${sel.number && sel.number.min != null ? ` min="${esc(sel.number.min)}"` : ''}${sel.number && sel.number.max != null ? ` max="${esc(sel.number.max)}"` : ''}>`;
        else if (k === 'boolean') ctl = `<input type="checkbox" ${attrs}${v ? ' checked' : ''}>`;
        else if (k === 'select' && sel.select && Array.isArray(sel.select.options)) ctl = `<select ${attrs}>${sel.select.options.map((o) => { const ov = typeof o === 'object' ? o.value : o, ol = typeof o === 'object' ? o.label : o; return `<option value="${esc(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
        else if (k === 'text' || f.selector === null) ctl = typeof v === 'object' && v !== null ? `<code class="tval">${esc(JSON.stringify(v))}</code>` : `<input ${attrs} value="${esc(v == null ? '' : v)}">`;
        else ctl = `<code class="tval">${esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v)}</code>`;
        return `<div class="tfld tbpf${ed}" data-fp="${esc(pk)}">${field({ label, control: `<span class="selbox" data-bp="${esc(pk)}">${ctl}</span>`, hint: f.desc ? esc(f.desc) : '' })}</div>`;
      }
      let ctl;
      if (f.kind === 'number') ctl = `<input type="number" step="any" class="tnum" ${attrs} value="${esc(v)}">`;
      else if (f.kind === 'time') ctl = `<input type="time" step="1" ${attrs} value="${esc(String(v).replace(/^(\d):/, '0$1:'))}">`;
      else if (f.kind === 'desc') ctl = `<textarea rows="2" ${attrs} placeholder="${T('tune_desc_ph')}">${esc(v || '')}</textarea>`;
      else ctl = `<input ${attrs} value="${esc(v == null ? '' : v)}">`;
      return `<div class="tfld t${f.kind}${ed}" data-fp="${esc(pk)}">${field({ label, control: ctl })}</div>`;
    },
    // the fields of the item open, by path (what an input changes)
    _tuneFieldOf(pk) {
      const t = this._tune && this._tune.cur;
      if (!t || !t.base) return null;
      const st = tuneSteps(t.base, t.dom), all = st.settings.slice();
      st.groups.forEach((g) => g.rows.forEach((r) => { if (!r.head) all.push(...r.fields); }));
      if (st.bp) all.push(...tuneBpFields(t.base, t.meta));
      return all.find((f) => pathKey(f.path) === pk) || null;
    },
    _tuneFoot() {
      const t = this._tune && this._tune.cur, foot = this._$.drawer.querySelector('.tfoot');
      if (!t || !foot) return;
      const n = t.ro ? 0 : tuneEdits(t.base, t.draft).length;
      const why = t.ro === 'yaml' ? T('tune_why_yaml') : t.ro === 'version' ? T('tune_why_version') : t.stale ? T('tune_why_stale') : !n ? T('tune_why_none') : !this._full() ? T('tune_why_full') : '';
      const left = [];
      if (!t.ro) left.push(btn({ kind: 'text', act: 'tune-try', icon: 'mdi:flask-outline', text: T('tune_try') }));
      if (n || t.stale) left.push(btn({ kind: 'text', act: 'tune-discard', text: T('tune_discard') }));
      this._put(foot, `${left.length ? `<div class="dftl">${left.join('')}</div>` : ''}<div class="dftr">${why ? `<span class="dreason" id="tunewhy">${why}</span>` : `<span class="tcount">${P('tune_n_changes', n)}</span>`}${btn({ kind: 'primary', act: 'tune-save', text: T('tune_save'), disabled: !!why, describedby: why ? 'tunewhy' : undefined })}</div>`);
      // what's been edited, marked where it is
      this._$.drawer.querySelectorAll('.tune [data-fp]').forEach((el) => {
        const f = this._tuneFieldOf(el.dataset.fp);
        if (!f) return;
        const v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path);
        el.classList.toggle('ed', canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was));
      });
    },
    // Home Assistant's own selectors for a blueprint's inputs, once they're loaded
    _tuneMount() {
      const t = this._tune.cur;
      this._ensureSelector().then((ok) => {
        if (!ok || this._tune.cur !== t || !this._dw.is('tune')) return;
        this._$.drawer.querySelectorAll('.selbox[data-bp]').forEach((box) => {
          const f = this._tuneFieldOf(box.dataset.bp);
          if (!f || !f.selector) return;
          const el = document.createElement('ha-selector');
          el.hass = this._hass; el.selector = f.selector; el.label = f.name; el.value = tuneGet(t.draft, f.path);
          if (el.value === undefined) el.value = f.dflt;
          el.addEventListener('value-changed', (e) => { e.stopPropagation(); el.value = e.detail.value; this._tuneSet(f, e.detail.value); });
          box.innerHTML = ''; box.appendChild(el); box.dataset.mounted = '1';
        });
      });
    },
    _tuneSet(f, v) {
      const t = this._tune.cur;
      if (!t || t.ro) return;
      t.draft = tunePut(t.draft, t.base, f.path, v, f.dflt);
      this._tuneFoot();
    },
    // typed into: a value's field
    _tuneInput(t) {
      const box = t.closest && t.closest('.tune');
      if (!box || !t.dataset || !t.dataset.p || !this._tune || !this._tune.cur) return false;
      const f = this._tuneFieldOf(t.dataset.p), cur = this._tune.cur;
      if (!f) return true;
      const was = tuneGet(cur.base, f.path);
      if (f.kind === 'duration') {
        const g = t.closest('.tdur'), num = (u) => Math.max(0, +(g.querySelector(`[data-u="${u}"]`).value || 0));
        this._tuneSet(f, durLike(num('h') * 3600 + num('m') * 60 + num('s'), was));
      } else if (f.kind === 'number' || (f.kind === 'bp' && t.type === 'number')) {
        if (t.value === '' || !Number.isFinite(+t.value)) return true;
        this._tuneSet(f, +t.value);
      } else if (f.kind === 'time') {
        // "07:00" from the browser, written as the time was (with seconds, or an hour of one digit)
        let s = t.value;
        if (!s) return true;
        if (/^\d{2}:\d{2}$/.test(s) && /:\d{2}:\d{2}$/.test(String(was))) s += ':00';
        if (/^\d:/.test(String(was))) s = s.replace(/^0(\d):/, '$1:');
        this._tuneSet(f, s);
      } else if (f.kind === 'bp' && t.type === 'checkbox') this._tuneSet(f, t.checked);
      else this._tuneSet(f, t.value);
      return true;
    },
    _tuneChange(t) {
      if (!t.closest || !t.closest('.tune') || !t.dataset || !t.dataset.p) return false;
      if (t.tagName === 'SELECT' || t.type === 'checkbox') return this._tuneInput(t);
      return false;
    },
    // a step switched on or off, the mode picked: the steps are drawn again
    _tuneOn(el) {
      const t = this._tune && this._tune.cur;
      if (!t || t.ro) return;
      const p = JSON.parse(el.dataset.p), node = tuneGet(t.draft, p);
      t.draft = tuneToggle(t.draft, t.base, p, !(node && node.enabled !== false));
      this._tuneDraw();
    },
    _tuneMode(v) {
      const t = this._tune && this._tune.cur;
      if (!t || t.ro || !TUNE_MODES.includes(v)) return;
      t.draft = tunePut(t.draft, t.base, ['mode'], v, 'single');
      this._tuneDraw();
    },
    _tuneDiscard() {
      const S = this._tuneState(), t = S.cur;
      if (!t) return;
      S.drafts.delete(t.key);
      // stale: read what's stored now (let go first, so leaving doesn't keep the changes again)
      if (t.stale) { S.cur = null; this._tuneReopen(t.key); return; }
      t.draft = t.base;
      this._tuneDraw();
    },
    _tuneExplain(el) {
      const t = this._tune && this._tune.cur;
      if (!t) return;
      const p = JSON.parse(el.dataset.p), tpl = tuneGet(t.draft, p);
      if (typeof tpl !== 'string') return;
      this._txOpen({ key: t.key, name: t.name, sources: [{ place: this._tuneWord(p[p.length - 1]), template: tpl, limited: false }] });
    },
    _tuneHA() {
      const t = this._tune && this._tune.cur, n = t && this._model && this._model.nodes.get(t.key);
      if (n) this._openItem(n, true);
    },
    _tuneReopen(key) {
      const n = key && this._model && this._model.nodes.get(key);
      if (n) this._openTune(n);
    },
    // Try in sandbox: the unsaved values run in place of the saved config (a blueprint's inputs filled in by Home
    // Assistant); the sandbox's ← comes back here, with the changes as they were
    async _tuneTry() {
      const t = this._tune && this._tune.cur;
      if (!t || t.ro) return;
      let cfg = t.draft;
      if (t.bp) {
        const bp = t.draft.use_blueprint || {};
        try {
          const r = await this._ws({ type: 'blueprint/substitute', domain: t.dom, path: bp.path, input: bp.input || {} });
          cfg = Object.assign({}, r && r.substituted_config, { alias: t.draft.alias, id: t.draft.id });
        } catch (e) { this._toast(T('tune_bp_err', { e: errText(e) })); return; }
      }
      if (t.dom === 'automation' && cfg.id == null && t.id) cfg = Object.assign({ id: t.id }, cfg);
      await this._openSandbox({ extra: { id: t.key, cfg }, tune: t.key });
    },
    async _tuneSave() {
      const S = this._tuneState(), t = S.cur;
      if (!t || t.ro || t.stale || !this._tuneDirty(t) || !this._full()) return;
      const rec = this._rec(), draft = t.draft;
      try {
        // saved only over what it was made on: changed elsewhere since, it says so instead
        const now = await this._readStoredConfig(t.dom, t.id);
        if (!now || canon(now) !== canon(t.base)) { t.stale = true; if (S.cur === t) this._tuneDraw(); return; }
        await rec.saveConfig(t.dom, t.id, draft);
      } catch (e) { this._toast(T('tune_save_err', { name: t.name, e: errText(e) })); return; }
      this._history(rec.step({ label: t.label, text: T('tune_step', { name: t.name }) }));
      t.base = draft; S.drafts.delete(t.key);
      if (S.cur === t && this._dw.is('tune')) this._tuneDraw();
      this._toast(T('tune_saved', { name: t.name }), [{ text: T('undo'), fn: () => this._undo() }]);
      this._configChanged();
    },
    // the drawer shows something else: unsaved changes are kept (and said so, unless it's their own sandbox)
    _tuneLeave(st, next) {
      const S = this._tuneState(), t = S.cur;
      if (!t || t.key !== st.key) return;
      S.cur = null;
      if (!this._tuneDirty(t) && !t.stale) { S.drafts.delete(t.key); return; }
      S.drafts.set(t.key, { base: t.base, draft: t.draft });
      const own = next && ((next.mode === 'sandbox' && next.tune === t.key) || (next.mode === 'tune' && next.key === t.key));
      if (!own) this._toast(T('tune_kept', { name: t.name }), [{ text: T('tune_open_again'), fn: () => this._tuneReopen(t.key) }]);
    },
    // configs changed (a reload heard, an Undo): the item open is read again; with unsaved changes, it's marked stale
    // if what's stored moved on
    _tuneRefresh() {
      const t = this._tune && this._tune.cur;
      if (!t || t.ro || !this._dw.is('tune')) return;
      this._clock.after('tune-ref', 400, async () => {
        const cur = this._tune && this._tune.cur;
        if (cur !== t || !this._dw.is('tune')) return;
        const now = await this._readStoredConfig(t.dom, t.id);
        if (this._tune.cur !== t || !now || canon(now) === canon(t.base)) return;
        if (this._tuneDirty(t)) { t.stale = true; this._tuneDraw(); return; }
        t.base = now; t.draft = now;
        this._tuneDraw();
      });
    },
};
