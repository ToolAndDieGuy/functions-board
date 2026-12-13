import { T, P, HELPER_TUNE, TUNE_MODES, actSummary, btn, canon, condSummary, durLike, durParts, durSecs, errText, esc, fmtDiffDur, helperAttrs, humanize, pathKey, pinIndex, row, section, seg, tag, toList, toggle, trigSummary, tuneBpFields, tuneEdits, tuneGet, tuneHelperFields, tunePut, tuneSteps, tuneToggle } from '../lib/index.js';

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
// a helper's settings, as its Home Assistant dialog names them
const HELPER_WORDS = {
  name: () => T('tune_hp_name'), min: () => T('tune_hp_min'), max: () => T('tune_hp_max'), step: () => T('tune_hp_step'), mode: () => T('tune_hp_mode'),
  unit_of_measurement: () => T('tune_hp_unit'), pattern: () => T('tune_hp_pattern'), options: () => T('tune_hp_options'), has_date: () => T('tune_hp_has_date'),
  has_time: () => T('tune_hp_has_time'), initial: () => T('tune_hp_initial'), minimum: () => T('tune_hp_min'), maximum: () => T('tune_hp_max'),
  restore: () => T('tune_hp_restore'), duration: () => T('tune_hp_duration'),
};
const CHOICES = {
  slider: () => T('tune_c_slider'), box: () => T('tune_c_box'), text: () => T('tune_c_text'), password: () => T('tune_c_password'),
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
       part: tune: the Tune panel (0.24.0): a quick-edit drawer beside Home Assistant's own editors. Tune on a box opens
       one component: an automation or script (what it does in words, the values worth tuning, each step switched on or
       off, a blueprint's inputs) or a UI helper (its settings). Tune in the toolbar opens the function's pinned values,
       from all its components at once. Either way: Try in sandbox on the unsaved values, Review the changes in words,
       then Save through the gateway (one undo step). Edits are made in place by lib/tune.js, so what it doesn't know
       passes through untouched; adding, moving or deleting steps is Home Assistant's editor's. Owns _tune (PARTS):
       { cur: what's open ({ mode: one | fn, label, items }), drafts: unsaved changes by entity id (kept while the
       drawer shows something else, until saved or discarded), bps: blueprints read, seq, review: the change list open }.
       An item is { key, kind: logic | helper, dom, id, name, base, draft, ro, meta, stale, bp }.
       ====================================================================================================== */
    _tuneState() { return this._tune; },
    _tuneDirty(t) { return !!t && !!t.base && !t.ro && tuneEdits(t.base, t.draft).length > 0; },
    // a box that has something to tune: an automation or script, or a helper made in the UI of a kind with settings
    _canTune(n) {
      if (!n || n.kind === 'nodered' || n.kind === 'tool' || n.key.includes(':')) return false;
      if (n.domain === 'automation' || n.domain === 'script') return true;
      return !!HELPER_TUNE[n.domain] && this._entMap.has(n.key);
    },
    _tuneTitle(name) { return T('tune_title', { name, fnName: this._fnName((this._data && this._data.ui.current) || '') }); },
    // ---- reading what's tuned
    async _tuneHelperRead(dom, id) {
      const list = await this._ws({ type: dom + '/list' }, { optional: 'a helper\'s settings, read to tune them', fallback: null });
      return (list || []).find((x) => String(x.id) === String(id)) || null;
    },
    _tuneRead(t) { return t.kind === 'helper' ? this._tuneHelperRead(t.dom, t.id) : this._readStoredConfig(t.dom, t.id); },
    // one component, with its unsaved changes from before if there are any (over what they were made on: changed since,
    // it's stale and can't be saved over the new config)
    async _tuneItem(n) {
      const S = this._tuneState(), dom = n.domain, kept = S.drafts.get(n.key);
      let t;
      if (dom === 'automation' || dom === 'script') {
        const id = this._itemId(n);
        let base = null, ro = null;
        if (this._ver) { base = await this._fetchConfig(n.key); ro = 'version'; }
        else if (id) base = await this._readStoredConfig(dom, id);
        if (!base && !ro) { base = await this._fetchConfig(n.key); ro = 'yaml'; }
        const meta = base && base.use_blueprint ? await this._tuneBlueprint(dom, base.use_blueprint.path) : null;
        t = { key: n.key, kind: 'logic', dom, id, name: n.name, base, draft: base, ro, meta, stale: false, bp: !!(base && base.use_blueprint) };
      } else {
        const reg = this._entMap.get(n.key), id = reg && reg.unique_id;
        let base = id ? await this._tuneHelperRead(dom, id) : null, ro = this._ver ? 'version' : null;
        // set up in YAML (not in the helper list): its settings as its state shows them, read only
        if (!base) {
          const st = this._hass.states[n.key], a = (st && st.attributes) || {};
          base = Object.assign({ name: a.friendly_name || n.name }, Object.fromEntries((HELPER_TUNE[dom] || []).filter(([k]) => a[k] !== undefined).map(([k]) => [k, a[k]])));
          ro = ro || 'yaml';
        }
        t = { key: n.key, kind: 'helper', dom, id, name: n.name, base, draft: base, ro, meta: null, stale: false, bp: false };
      }
      if (kept && t.base && !t.ro) { t.draft = kept.draft; if (canon(kept.base) !== canon(t.base)) { t.stale = true; t.base = kept.base; } }
      return t;
    },
    async _tuneBlueprint(dom, path) {
      const S = this._tuneState();
      if (!S.bps.has(dom)) S.bps.set(dom, await this._ws({ type: 'blueprint/list', domain: dom }, { optional: 'without the blueprints, inputs show as text', fallback: {} }));
      const all = S.bps.get(dom) || {}, b = all[path];
      return b && b.metadata ? b.metadata : null;
    },
    // ---- opening
    async _openTune(n) {
      const S = this._tuneState();
      this._closeMenu();
      this._capture = null;
      const st = this._dw.open('tune', { key: n.key });
      const label = (this._data && this._data.ui.current) || (this._model && this._model.label);
      this._tuneLoading(this._tuneTitle(n.name));
      const seq = ++S.seq, t = await this._tuneItem(n);
      if (!this._dw.current(st) || seq !== S.seq) return;
      S.cur = { mode: 'one', label, items: [t] };
      S.review = false;
      this._tuneDraw();
    },
    // the function's pinned values, from every component they're in
    async _openFnTune() {
      const S = this._tuneState(), label = this._data.ui.current;
      if (!label || !this._model) return;
      this._closeMenu();
      this._capture = null;
      const st = this._dw.open('tune', { fn: label });
      this._tuneLoading(T('tune_fn_title', { fnName: this._fnName(label) }));
      const seq = ++S.seq;
      const keys = [...new Set(this._tunePins(label).map((p) => p.k))].filter((k) => this._model.nodes.has(k) && this._canTune(this._model.nodes.get(k)));
      const items = await Promise.all(keys.map((k) => this._tuneItem(this._model.nodes.get(k))));
      if (!this._dw.current(st) || seq !== S.seq) return;
      S.cur = { mode: 'fn', label, items: items.filter((t) => t.base) };
      S.review = false;
      this._tuneDraw();
    },
    _tuneLoading(title) {
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(title)}</span>${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="tune"><div class="muted pad">${T('reading_configs')}</div></div>`);
      this._fitLitbar();
    },
    // ---- words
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
          const ents = this._tuneEnts(a).map(nm).join(', ');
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
    _tuneWord(key) { return FIELD_WORDS[key] ? FIELD_WORDS[key]() : humanize(key); },
    _tuneLabel(t, f) {
      if (f.kind === 'bp') return f.name;
      if (t.kind === 'helper') return HELPER_WORDS[f.key] ? HELPER_WORDS[f.key]() : humanize(f.key);
      const svf = f.svc && this._tuneSvc(f.svc);
      return (svf && svf.field(f.key)) || this._tuneWord(f.key);
    },
    // an item's steps and values: { st, rows, fields: [{ f, ctx }] } (ctx: the step's sentence, for a value shown apart)
    _tuneModel(t) {
      if (t.kind === 'helper') return { st: null, rows: [], fields: tuneHelperFields(t.dom, t.draft).map((f) => ({ f, ctx: '' })) };
      const st = tuneSteps(t.draft, t.dom), rows = [], fields = st.settings.map((f) => ({ f, ctx: '' }));
      st.groups.forEach((g) => g.rows.forEach((r) => { if (r.head) return; rows.push(r); const ctx = this._tuneSentence(r); r.fields.forEach((f) => fields.push({ f, ctx })); }));
      if (st.bp) tuneBpFields(t.draft, t.meta).forEach((f) => fields.push({ f, ctx: '' }));
      return { st, rows, fields };
    },
    _tuneItemOf(k) { const c = this._tune && this._tune.cur; return c ? c.items.find((t) => t.key === k) || null : null; },
    _tuneFieldOf(t, pk) { const m = t && t.base ? this._tuneModel(t) : null; const x = m && m.fields.find(({ f }) => pathKey(f.path) === pk); return x ? x.f : null; },
    // ---- pins (shared: they belong to the function, in its layout)
    _tunePins(label) { const L = label && this._layout(label); return (L && L.pins) || []; },
    _tunePinned(label, k, sig) { return !!sig && this._tunePins(label).some((p) => p.k === k && p.sig === sig); },
    _tunePin(el) {
      const c = this._tune.cur, label = c && c.label;
      if (!label) return;
      const L = this._layout(label), before = this._snap(label), k = el.dataset.k, sig = el.dataset.sig;
      const pins = (L.pins || []).slice(), i = pins.findIndex((p) => p.k === k && p.sig === sig);
      if (i >= 0) pins.splice(i, 1); else pins.push({ k, sig });
      if (pins.length) L.pins = pins; else delete L.pins;
      this._save();
      this._layoutStep(label, before, i >= 0 ? T('tune_unpin_step') : T('tune_pin_step'));
      this._tuneDraw();
      const again = [...this._$.drawer.querySelectorAll('[data-act="tune-pin"]')].find((b) => b.dataset.k === k && b.dataset.sig === sig);
      if (again) again.focus();
    },
    // ---- drawing
    _tuneDraw() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer;
      if (!c || !this._dw.is('tune')) return;
      if (c.mode === 'fn') { this._tuneDrawFn(); return; }
      const t = c.items[0];
      if (!t.base) {
        this._put(d, `<div class="dhead"><span class="dtitle">${esc(this._tuneTitle(t.name))}</span>${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="tune"><p class="tnote">${T('tune_unreadable')}</p>${btn({ act: 'tune-ha', text: T('tune_open_ha'), icon: 'mdi:home-assistant' })}</div>`);
        return;
      }
      const off = !!t.ro, m = this._tuneModel(t);
      const secs = [];
      if (t.kind === 'helper') {
        secs.push(section({ key: 'settings', title: T('tune_s_settings'), body: `<div class="tsf tset">${m.fields.map(({ f }) => this._tuneField(t, f, off)).join('')}</div>` }));
      } else {
        const st = m.st, broken = new Map(((this._model && this._model.problems) || []).filter((p) => BROKEN.has(p.kind)).map((p) => [p.ref, p]));
        if (st.bp) {
          const fs = tuneBpFields(t.draft, t.meta);
          secs.push(section({ key: 'inputs', title: T('tune_s_inputs', { name: esc((t.meta && t.meta.name) || t.draft.use_blueprint.path) }), body: fs.length ? `<div class="tsf tbp">${fs.map((f) => this._tuneField(t, f, off)).join('')}</div>` : `<p class="muted">${T('tune_none_inputs')}</p>` }));
        }
        st.groups.forEach((g) => {
          const rows = g.rows.map((r) => this._tuneRow(t, r, off, broken)).join('');
          secs.push(section({ key: g.sec, title: SECS[g.sec][0](), body: rows || `<p class="muted">${SECS[g.sec][1]()}</p>` }));
        });
        secs.push(section({ key: 'settings', title: T('tune_s_settings'), body: `<div class="tsf tset">${st.settings.map((f) => this._tuneField(t, f, off)).join('')}</div>` }));
      }
      const lead = t.kind === 'helper' ? T('tune_lead_helper') : m.st.bp ? T('tune_lead_bp') : T('tune_lead');
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(this._tuneTitle(t.name))}</span>${btn({ kind: 'icon', act: 'tune-ha', icon: 'mdi:home-assistant', label: T('tune_open_ha') })}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune">${this._tuneNotes(t)}<p class="tlead">${lead}${off ? '' : ' ' + T('tune_lead_pin')}</p>${secs.join('')}</div><footer class="dft tfoot"></footer>`);
      this._tuneFoot();
      if (!off) this._tuneMount();
    },
    _tuneNotes(t) {
      const n = [];
      if (t.ro === 'yaml') n.push(`<p class="tnote">${T('tune_ro_yaml')}</p>`);
      if (t.ro === 'version') n.push(`<p class="tnote">${T('tune_ro_version')}</p>`);
      if (t.stale) n.push(`<p class="tnote twarn">${T('tune_stale')}</p>`);
      return n.join('');
    },
    // the function's pinned values, a section per component (each with Open, its own Tune panel)
    _tuneDrawFn() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer, pins = this._tunePins(c.label);
      const byKey = new Map(c.items.map((t) => [t.key, t]));
      const order = [...new Set(pins.map((p) => p.k))];
      const unpin = (p) => btn({ kind: 'text', act: 'tune-pin', data: { k: p.k, sig: p.sig }, text: T('tune_unpin') });
      const secs = order.map((k) => {
        const t = byKey.get(k), mine = pins.filter((p) => p.k === k);
        if (!t) return section({ key: k, title: esc(this._boxName(k)), body: row({ key: k + '|gone', title: T('tune_pin_off_board'), actions: [unpin(mine[0])] }) });
        const idx = pinIndex(this._tuneModel(t).fields.map((x) => Object.assign(x.f, { ctx: x.ctx })));
        const body = mine.map((p) => {
          const f = idx.get(p.sig);
          if (!f) return row({ key: p.k + '|' + p.sig, title: T('tune_pin_gone'), actions: [unpin(p)] });
          return this._tuneField(t, f, !!t.ro, f.ctx);
        }).join('');
        const open = btn({ kind: 'text', act: 'tune-open', data: { k }, text: T('tune_open_one') });
        return `<section class="fbsec tfn" data-key="${esc(k)}"><div class="tfnh"><h4>${esc(t.name)}</h4>${open}</div>${this._tuneNotes(t)}<div class="tsf tset">${body}</div></section>`;
      });
      const body = secs.length ? secs.join('') : `<p class="muted">${T('tune_fn_none')}</p>`;
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(T('tune_fn_title', { fnName: this._fnName(c.label) }))}</span>${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune"><p class="tlead">${T('tune_fn_lead')}</p>${body}</div><footer class="dft tfoot"></footer>`);
      this._tuneFoot();
      this._tuneMount();
    },
    _tuneRow(t, r, off, broken) {
      if (r.head) return `<div class="thd d${Math.min(r.depth, 4)}">${r.head === 'option' ? T('tune_h_option', { n: r.n }) : HEADS[r.head]()}</div>`;
      const ents = this._tuneEnts(r.node), hk = ents.find((k) => this._model && this._model.nodes.has(k)) || '';
      const sw = r.toggle ? toggle({ on: r.on, act: 'tune-on', data: { k: t.key, p: pathKey(r.path) }, label: r.on ? T('tune_sw_off') : T('tune_sw_on'), disabled: off }) : '<span class="fbswx"></span>';
      const bad = ents.filter((k) => broken.has(k));
      const acts = [
        ...r.tpls.map((x) => btn({ kind: 'text', act: 'tune-tpl', data: { k: t.key, p: pathKey(x.path) }, icon: 'mdi:code-braces', text: T('tune_explain', { what: this._tuneWord(x.key) }) })),
        ...bad.map((k) => btn({ kind: 'text', act: 'tune-rep', data: { ref: k }, icon: 'mdi:swap-horizontal-bold', text: T('tune_replace', { name: esc(this._boxName(k)) }) })),
      ];
      const tags = (r.on ? '' : tag(T('tune_off'), 'neutral')) + (bad.length ? tag(T('tune_missing'), 'red') : '');
      return `<div class="tstep d${Math.min(r.depth, 4)}${r.on ? '' : ' off'}" data-key="${esc(pathKey(r.path))}"${hk ? ` data-hk="${esc(hk)}"` : ''}>`
        + `<div class="tsl">${sw}<span class="tst">${esc(this._tuneSentence(r))}</span>${tags}</div>`
        + (r.fields.length || acts.length ? `<div class="tsf">${r.fields.map((f) => this._tuneField(t, f, off || !r.on)).join('')}${acts.join('')}</div>` : '')
        + '</div>';
    },
    // one value's field, its control in the form the value has, with its pin; edited ones are marked. ctx: the step it's
    // in, said before its label (the function's pinned values)
    _tuneField(t, f, off, ctx) {
      const pk = pathKey(f.path), v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path);
      const ed = canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was) ? ' ed' : '';
      const dis = off ? ' disabled' : '', name = this._tuneLabel(t, f), word = esc(name), label = ctx ? `${esc(ctx)} · ${word}` : word;
      const attrs = `data-k="${esc(t.key)}" data-p="${esc(pk)}"${dis}`, fp = `data-fp="${esc(t.key + '|' + pk)}"`;
      const label0 = (this._tune.cur && this._tune.cur.label) || '';
      const pinned = this._tunePinned(label0, t.key, f.sig);
      const pin = f.sig && label0 && !t.ro
        ? btn({ kind: 'icon', act: 'tune-pin', cls: 'tpin' + (pinned ? ' on' : ''), icon: pinned ? 'mdi:pin' : 'mdi:pin-outline', data: { k: t.key, sig: f.sig }, label: pinned ? T('tune_unpin_t', { what: name }) : T('tune_pin_t', { what: name }) }).replace('<button ', `<button aria-pressed="${pinned}" `)
        : '';
      const lab = `<span class="tfl"><span class="fbl">${label}</span>${pin}</span>`;
      if (f.kind === 'duration') {
        const p = durParts(durSecs(v) || 0);
        const box = (u, n, w) => `<input type="number" min="0" inputmode="numeric" class="tdin" data-u="${u}" ${attrs} value="${n}" aria-label="${esc(T('tune_dur_aria', { what: name, unit: w }))}"><span class="tu" aria-hidden="true">${w}</span>`;
        return `<div class="tfld tdur${ed}" role="group" aria-label="${esc(name)}" ${fp}>${lab}<span class="tdc">${box('h', p.h, T('tune_u_h'))}${box('m', p.m, T('tune_u_min'))}${box('s', p.s, T('tune_u_s'))}</span></div>`;
      }
      if (f.kind === 'mode' || f.kind === 'choice') {
        const opts = f.kind === 'mode' ? TUNE_MODES.map((m) => [m, MODES[m][0](), MODES[m][1]()]) : (f.opts || []).map((o) => [o, CHOICES[o] ? CHOICES[o]() : humanize(o)]);
        const val = v == null ? (f.kind === 'mode' ? 'single' : (f.opts || [])[0]) : v;
        const shown = off ? `<span>${esc((opts.find(([o]) => o === val) || [val, String(val)])[1])}</span>` : seg({ act: 'tune-choice', value: val, label: name, options: opts, data: { k: t.key, p: pk } });
        return `<div class="tfld tmode${ed}" ${fp}>${lab}${shown}</div>`;
      }
      if (f.kind === 'bool') return `<div class="tfld tbool${ed}" ${fp}><label class="tchk"><input type="checkbox" ${attrs}${v ? ' checked' : ''}><span>${label}</span></label>${pin}</div>`;
      if (f.kind === 'bp') {
        // Home Assistant's own selector once it's loaded (_tuneMount); until then, or without it, a plain field
        const sel = f.selector || {}, k = Object.keys(sel)[0] || 'text';
        let ctl;
        if (k === 'number') ctl = `<input type="number" step="any" ${attrs} value="${esc(v == null ? '' : v)}"${sel.number && sel.number.min != null ? ` min="${esc(sel.number.min)}"` : ''}${sel.number && sel.number.max != null ? ` max="${esc(sel.number.max)}"` : ''} aria-label="${word}">`;
        else if (k === 'boolean') ctl = `<input type="checkbox" ${attrs}${v ? ' checked' : ''} aria-label="${word}">`;
        else if (k === 'select' && sel.select && Array.isArray(sel.select.options)) ctl = `<select ${attrs} aria-label="${word}">${sel.select.options.map((o) => { const ov = typeof o === 'object' ? o.value : o, ol = typeof o === 'object' ? o.label : o; return `<option value="${esc(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
        else if (k === 'text' || f.selector === null) ctl = typeof v === 'object' && v !== null ? `<code class="tval">${esc(JSON.stringify(v))}</code>` : `<input ${attrs} value="${esc(v == null ? '' : v)}" aria-label="${word}">`;
        else ctl = `<code class="tval">${esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v)}</code>`;
        return `<div class="tfld tbpf${ed}" ${fp}>${lab}<span class="selbox" data-bp="${esc(t.key + '|' + pk)}">${ctl}</span>${f.desc ? `<span class="fbh">${esc(f.desc)}</span>` : ''}</div>`;
      }
      let ctl;
      if (f.kind === 'number') ctl = `<input type="number" step="any" class="tnum" ${attrs} value="${esc(v == null ? '' : v)}" aria-label="${word}">`;
      else if (f.kind === 'time') ctl = `<input type="time" step="1" ${attrs} value="${esc(String(v).replace(/^(\d):/, '0$1:'))}" aria-label="${word}">`;
      else if (f.kind === 'desc') ctl = `<textarea rows="2" ${attrs} placeholder="${T('tune_desc_ph')}" aria-label="${word}">${esc(v || '')}</textarea>`;
      else if (f.kind === 'lines') ctl = `<textarea rows="4" ${attrs} aria-label="${word}">${esc(toList(v).join('\n'))}</textarea>`;
      else ctl = `<input ${attrs} value="${esc(v == null ? '' : v)}" aria-label="${word}">`;
      return `<div class="tfld t${f.kind}${ed}" ${fp}>${lab}<span class="fbfld">${ctl}</span></div>`;
    },
    // a value shown in the change list
    _tuneVal(f, v) {
      if (v === undefined || v === null || v === '') return T('tune_rv_none');
      if (f.kind === 'duration') return fmtDiffDur(v);
      if (f.kind === 'bool') return v ? T('tune_rv_yes') : T('tune_rv_no');
      if (f.kind === 'mode') return MODES[v] ? MODES[v][0]() : String(v);
      if (Array.isArray(v)) return v.join(', ');
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
    },
    // what changed, in the panel's own words: "Motion stops · For: 5 min → 10 min", "Garage door is closed: switched off"
    _tuneChanges(t) {
      if (!this._tuneDirty(t)) return [];
      const m = this._tuneModel(t), out = [], seen = new Set();
      tuneEdits(t.base, t.draft).forEach((p) => {
        if (p[p.length - 1] === 'enabled') {
          const r = m.rows.find((x) => pathKey(x.path) === pathKey(p.slice(0, -1)));
          const what = r ? this._tuneSentence(r) : T('tune_rv_step');
          out.push(tuneGet(t.draft, p) !== false ? T('tune_rv_on', { what }) : T('tune_rv_off', { what }));
          return;
        }
        const x = m.fields.find(({ f }) => p.length >= f.path.length && f.path.every((k, i) => k === p[i]));
        if (!x) { if (!seen.has('?')) { seen.add('?'); out.push(T('tune_rv_other')); } return; }
        const key = pathKey(x.f.path);
        if (seen.has(key)) return;
        seen.add(key);
        const word = this._tuneLabel(t, x.f);
        out.push(T('tune_rv_val', { what: x.ctx ? `${x.ctx} · ${word}` : word, old: this._tuneVal(x.f, tuneGet(t.base, x.f.path)), now: this._tuneVal(x.f, tuneGet(t.draft, x.f.path)) }));
      });
      return out;
    },
    _tuneFoot() {
      const S = this._tuneState(), c = S.cur, foot = this._$.drawer.querySelector('.tfoot');
      if (!c || !foot) return;
      const items = c.items.filter((t) => t.base);
      const changes = items.flatMap((t) => this._tuneChanges(t).map((x) => (c.mode === 'fn' ? `${t.name}: ${x}` : x)));
      const n = changes.length, ro = items.length === 1 && items[0].ro, stale = items.some((t) => t.stale);
      const why = ro === 'yaml' ? T('tune_why_yaml') : ro === 'version' ? T('tune_why_version') : stale ? T('tune_why_stale') : !n ? T('tune_why_none') : !this._full() ? T('tune_why_full') : '';
      const left = [];
      if (!ro && items.length) left.push(btn({ kind: 'text', act: 'tune-try', icon: 'mdi:flask-outline', text: T('tune_try') }));
      if (n || stale) left.push(btn({ kind: 'text', act: 'tune-discard', text: T('tune_discard') }));
      const open = S.review && n > 0;
      // what else uses what's changed (0.27.0, the uses engine): read once when Review opens, kept a minute
      const imp = open && S.imp && S.imp.read ? items.filter((t) => this._tuneChanges(t).length).map((t) => ({ t, i: this._impactFor(S.imp.read, [t.key], new Set(items.map((x) => x.key))) })).filter((x) => x.i.total) : [];
      const impLines = imp.map(({ t, i }) => `<li class="trimp" data-i="imp-${esc(t.key)}"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(T('tune_imp', { name: t.name, names: i.users.slice(0, 4).map((u) => this._impactWho(u)).join(', ') + (i.users.length > 4 ? T('and_more', { n: i.users.length - 4 }) : '') }))}</span></li>`).join('');
      const review = n ? btn({ kind: 'text', act: 'tune-review', cls: 'tcount', icon: open ? 'mdi:chevron-down' : 'mdi:chevron-up', text: P('tune_n_changes', n) }).replace('<button ', `<button aria-expanded="${open}" `) : '';
      this._put(foot, `${open ? `<ul class="trev" aria-label="${T('tune_rv_title')}">${changes.map((x, i) => `<li data-i="${i}">${esc(x)}</li>`).join('')}${impLines}</ul>` : ''}<div class="tfrow">${left.length ? `<div class="dftl">${left.join('')}</div>` : ''}<div class="dftr">${why ? `<span class="dreason" id="tunewhy">${why}</span>` : ''}${review}${btn({ kind: 'primary', act: 'tune-save', text: T('tune_save'), disabled: !!why, describedby: why ? 'tunewhy' : undefined })}</div></div>`);
      // what's been edited, marked where it is
      this._$.drawer.querySelectorAll('.tune [data-fp]').forEach((el) => {
        const at = el.dataset.fp.indexOf('|'), t = this._tuneItemOf(el.dataset.fp.slice(0, at)), f = t && this._tuneFieldOf(t, el.dataset.fp.slice(at + 1));
        if (!f) return;
        const v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path);
        el.classList.toggle('ed', canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was));
      });
    },
    _tuneReview() {
      const S = this._tune;
      S.review = !S.review;
      this._tuneFoot();
      if (S.review && (!S.imp || Date.now() - S.imp.at > 60000)) {
        const mine = S.imp = { at: Date.now(), read: null };
        this._ha.soft(this._impactRead(), 'what uses what Tune changes', null).then((read) => { if (this._tune.imp === mine) { mine.read = read; this._tuneFoot(); } });
      }
    },
    // Home Assistant's own selectors for a blueprint's inputs, once they're loaded
    _tuneMount() {
      const c = this._tune.cur;
      if (!this._$.drawer.querySelector('.selbox[data-bp]')) return;
      this._ensureSelector().then((ok) => {
        if (!ok || this._tune.cur !== c || !this._dw.is('tune')) return;
        this._$.drawer.querySelectorAll('.selbox[data-bp]').forEach((box) => {
          const at = box.dataset.bp.indexOf('|'), t = this._tuneItemOf(box.dataset.bp.slice(0, at)), f = t && this._tuneFieldOf(t, box.dataset.bp.slice(at + 1));
          if (!f || !f.selector) return;
          const el = document.createElement('ha-selector');
          el.hass = this._hass; el.selector = f.selector; el.label = f.name; el.value = tuneGet(t.draft, f.path);
          if (el.value === undefined) el.value = f.dflt;
          el.addEventListener('value-changed', (e) => { e.stopPropagation(); el.value = e.detail.value; this._tuneSet(t, f, e.detail.value); });
          box.innerHTML = ''; box.appendChild(el); box.dataset.mounted = '1';
        });
      });
    },
    // ---- editing
    _tuneSet(t, f, v) {
      if (!t || t.ro) return;
      t.draft = tunePut(t.draft, t.base, f.path, v, f.dflt);
      this._tuneFoot();
    },
    // typed into: a value's field
    _tuneInput(el) {
      if (!el.closest || !el.closest('.tune') || !el.dataset || !el.dataset.p || !el.dataset.k || !this._tune || !this._tune.cur) return false;
      const t = this._tuneItemOf(el.dataset.k), f = t && this._tuneFieldOf(t, el.dataset.p);
      if (!f) return true;
      const was = tuneGet(t.base, f.path);
      if (f.kind === 'duration') {
        const g = el.closest('.tdur'), num = (u) => Math.max(0, +(g.querySelector(`[data-u="${u}"]`).value || 0));
        this._tuneSet(t, f, durLike(num('h') * 3600 + num('m') * 60 + num('s'), was));
      } else if (f.kind === 'number' || (f.kind === 'bp' && el.type === 'number')) {
        if (el.value === '' || !Number.isFinite(+el.value)) return true;
        this._tuneSet(t, f, +el.value);
      } else if (f.kind === 'time') {
        // "07:00" from the browser, written as the time was (with seconds, or an hour of one digit)
        let s = el.value;
        if (!s) return true;
        if (/^\d{2}:\d{2}$/.test(s) && /:\d{2}:\d{2}$/.test(String(was))) s += ':00';
        if (/^\d:/.test(String(was))) s = s.replace(/^0(\d):/, '$1:');
        this._tuneSet(t, f, s);
      } else if (f.kind === 'lines') this._tuneSet(t, f, el.value.split('\n').map((x) => x.trim()).filter(Boolean));
      else if (el.type === 'checkbox') this._tuneSet(t, f, el.checked);
      else this._tuneSet(t, f, el.value);
      return true;
    },
    _tuneChange(el) {
      if (!el.closest || !el.closest('.tune') || !el.dataset || !el.dataset.p) return false;
      if (el.tagName === 'SELECT' || el.type === 'checkbox') return this._tuneInput(el);
      return false;
    },
    // a step switched on or off, a choice picked: drawn again
    _tuneOn(el) {
      const t = this._tuneItemOf(el.dataset.k);
      if (!t || t.ro) return;
      const p = JSON.parse(el.dataset.p), node = tuneGet(t.draft, p);
      t.draft = tuneToggle(t.draft, t.base, p, !(node && node.enabled !== false));
      this._tuneDraw();
    },
    _tuneChoice(el) {
      const t = this._tuneItemOf(el.dataset.k), f = t && this._tuneFieldOf(t, el.dataset.p);
      if (!f || t.ro) return;
      this._tuneSet(t, f, el.dataset.v);
      this._tuneDraw();
    },
    _tuneDiscard() {
      const S = this._tuneState(), c = S.cur;
      if (!c) return;
      c.items.forEach((t) => S.drafts.delete(t.key));
      // stale: read what's stored now (let go first, so leaving doesn't keep the changes again)
      if (c.items.some((t) => t.stale)) { S.cur = null; this._tuneReopen(c.mode === 'fn' ? '@fn' : c.items[0].key); return; }
      c.items.forEach((t) => { t.draft = t.base; });
      S.review = false;
      this._tuneDraw();
    },
    _tuneExplain(el) {
      const t = this._tuneItemOf(el.dataset.k);
      if (!t) return;
      const p = JSON.parse(el.dataset.p), tpl = tuneGet(t.draft, p);
      if (typeof tpl !== 'string') return;
      this._txOpen({ key: t.key, name: t.name, sources: [{ place: this._tuneWord(p[p.length - 1]), template: tpl, limited: false }] });
    },
    // Open in Home Assistant: its editor for an automation or script, its settings for a helper
    _tuneHA() {
      const c = this._tune && this._tune.cur, t = c && c.items[0], n = t && this._model && this._model.nodes.get(t.key);
      if (!n) return;
      if (t.kind === 'helper') this._editItem(n); else this._openItem(n, true);
    },
    _tuneReopen(key) {
      if (key === '@fn') { this._openFnTune(); return; }
      const n = key && this._model && this._model.nodes.get(key);
      if (n) this._openTune(n);
    },
    // Try in sandbox: the unsaved values run in place of what's saved (a blueprint's inputs filled in by Home Assistant,
    // a helper's settings as its state's attributes); the sandbox's ← comes back here, with the changes as they were
    async _tuneTry() {
      const c = this._tune && this._tune.cur;
      if (!c) return;
      const items = c.items.filter((t) => t.base && !t.ro && (c.mode === 'one' || this._tuneDirty(t)));
      const extras = [];
      for (const t of items) {
        if (t.kind === 'helper') {
          const st = this._hass.states[t.key];
          if (st) extras.push({ id: t.key, state: Object.assign({}, st, { attributes: Object.assign({}, st.attributes, helperAttrs(t.dom, t.draft)) }) });
          continue;
        }
        let cfg = t.draft;
        if (t.bp) {
          const bp = t.draft.use_blueprint || {};
          try {
            const r = await this._ws({ type: 'blueprint/substitute', domain: t.dom, path: bp.path, input: bp.input || {} });
            cfg = Object.assign({}, r && r.substituted_config, { alias: t.draft.alias, id: t.draft.id });
          } catch (e) { this._toast(T('tune_bp_err', { e: errText(e) })); return; }
        }
        if (t.dom === 'automation' && cfg.id == null && t.id) cfg = Object.assign({ id: t.id }, cfg);
        extras.push({ id: t.key, cfg });
      }
      await this._openSandbox({ extra: extras, tune: c.mode === 'fn' ? '@fn' : c.items[0].key });
    },
    // Save: every changed component, each only over what it was made on (changed elsewhere since, it says so instead),
    // as one undo step
    async _tuneSave() {
      const S = this._tuneState(), c = S.cur;
      if (!c || !this._full()) return;
      const items = c.items.filter((t) => this._tuneDirty(t));
      if (!items.length || items.some((t) => t.stale)) return;
      const rec = this._rec();
      let err = null, failed = null;
      try {
        const now = await Promise.all(items.map((t) => this._tuneRead(t)));
        const moved = items.filter((t, i) => !now[i] || canon(now[i]) !== canon(t.base));
        if (moved.length) { moved.forEach((t) => { t.stale = true; }); if (S.cur === c) this._tuneDraw(); return; }
        for (const t of items) {
          failed = t;
          if (t.kind === 'helper') {
            const data = Object.assign({}, t.draft);
            delete data.id;
            data[t.dom + '_id'] = t.id;
            await rec.helper(t.dom, 'update', data);
          } else await rec.saveConfig(t.dom, t.id, t.draft);
          t.saved = t.draft;
        }
      } catch (e) { err = e; }
      const done = items.filter((t) => t.saved);
      if (done.length) {
        this._history(rec.step({ label: c.label, text: done.length === 1 ? T('tune_step', { name: done[0].name }) : T('tune_step_fn', { n: done.length, fnName: this._fnName(c.label) }) }));
        done.forEach((t) => { t.base = t.saved; delete t.saved; S.drafts.delete(t.key); });
      }
      S.review = false;
      if (S.cur === c && this._dw.is('tune')) this._tuneDraw();
      if (err) this._toast(T('tune_save_err', { name: failed ? failed.name : '', e: errText(err) }));
      else this._toast(done.length === 1 ? T('tune_saved', { name: done[0].name }) : T('tune_saved_fn', { n: done.length }), [{ text: T('undo'), fn: () => this._undo() }]);
      this._configChanged();
    },
    // the drawer shows something else: unsaved changes are kept (and said so, unless it's their own sandbox)
    _tuneLeave(st, next) {
      const S = this._tuneState(), c = S.cur;
      if (!c || (st.key && !(c.mode === 'one' && c.items[0].key === st.key)) || (st.fn && c.mode !== 'fn')) return;
      S.cur = null;
      const kept = c.items.filter((t) => this._tuneDirty(t) || t.stale);
      c.items.forEach((t) => { if (!kept.includes(t)) S.drafts.delete(t.key); });
      kept.forEach((t) => S.drafts.set(t.key, { base: t.base, draft: t.draft }));
      if (!kept.length) return;
      const back = c.mode === 'fn' ? '@fn' : c.items[0].key;
      const own = next && ((next.mode === 'sandbox' && next.tune === back) || (next.mode === 'tune' && (next.key === back || (next.fn && back === '@fn'))));
      if (!own) this._toast(kept.length === 1 ? T('tune_kept', { name: kept[0].name }) : T('tune_kept_n', { n: kept.length }), [{ text: T('tune_open_again'), fn: () => this._tuneReopen(back) }]);
    },
    // configs changed (a reload heard, an Undo): what's open is read again; with unsaved changes, marked stale if what's
    // stored moved on
    _tuneRefresh() {
      const c = this._tune && this._tune.cur;
      if (!c || !this._dw.is('tune')) return;
      this._clock.after('tune-ref', 400, async () => {
        const cur = this._tune && this._tune.cur;
        if (cur !== c || !this._dw.is('tune')) return;
        const items = c.items.filter((t) => t.base && !t.ro);
        const now = await Promise.all(items.map((t) => this._tuneRead(t)));
        if (this._tune.cur !== c) return;
        let moved = false;
        items.forEach((t, i) => {
          if (!now[i] || canon(now[i]) === canon(t.base)) return;
          moved = true;
          if (this._tuneDirty(t)) t.stale = true; else { t.base = now[i]; t.draft = now[i]; }
        });
        if (moved) this._tuneDraw();
      });
    },
};
