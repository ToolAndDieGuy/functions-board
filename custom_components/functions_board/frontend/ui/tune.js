import { isIdentity, actSummary, applyChanges, btn, canon, condSummary, diffConfigs, DUR_UNIT, durLike, durOne, durParts, durSecs, errText, esc, fmtDiffDur, flowValues, helpBtn, HELPER_TUNE, HELPER_PLATFORMS, helperAttrs, humanize, linkSets, P, panelBuckets, pathKey, pinIndex, presetMatch, row, SEC_KIND, section, seg, settingFixed, settingHelper, settingPlan, settingRef, settingSlug, settingValue, STEP_SELECTOR, stepAdd, stepCanMove, stepMove, stepMoveTo, stepPut, stepSame, stepTake, T, tag, toList, trigSummary, TUNE_MODES, tuneBpFields, tuneEdits, tuneGet, tuneHelperFields, tuneKindOf, tuneLike, tuneLine, tuneLineParts, tuneMain, tuneNorm, tuneOffered, tunePut, tuneSame, tuneSet, tuneSteps, tuneToggle, tuneUnit, uid, sigMoved, tuneCarry } from '../lib/index.js';

// how many of a part's values the function's Tune shows before any is pinned
const TUNE_MAIN = 4;
// how many steps and values the function's Find lists at most
const FIND_MAX = 12;
// a step that has others beside it in a list can be dragged among them
const stepCanDrag = (cfg, path) => stepCanMove(cfg, path, -1) || stepCanMove(cfg, path, 1);
// a copy of a step (or any plain value) to hand to Home Assistant's own elements
const copy = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
// the translations Home Assistant's own step editor reads its words from (its pages load them when they open)
const STEP_WORDS = ['services', 'triggers', 'conditions', 'device_automation', 'selector'];
// what a Replace can take on (a step naming one of these opens Replace on it)
const BROKEN = new Set(['e_missing', 'e_notloaded', 'e_disabled', 'e_unavail', 'd_missing', 'd_disabled']);
// the words a value's field is labelled with (a service's data is labelled with its own key); every key written out, as
// the static test reads them
const FIELD_WORDS = {
  for: () => T('tune_f_for'), delay: () => T('tune_f_delay'), timeout: () => T('tune_f_timeout'), above: () => T('tune_f_above'), below: () => T('tune_f_below'),
  to: () => T('tune_f_to'), from: () => T('tune_f_from'), state: () => T('tune_f_state'), at: () => T('tune_f_at'), after: () => T('tune_f_after'),
  before: () => T('tune_f_before'), offset: () => T('tune_f_offset'), count: () => T('tune_f_count'), alias: () => T('tune_f_alias'), description: () => T('tune_f_desc'),
  mode: () => T('tune_f_mode'), max: () => T('tune_f_max'), icon: () => T('tune_f_icon'), value_template: () => T('tune_f_tpl'), wait_template: () => T('tune_f_wait_tpl'),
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
// a step's value in the "not listed" menu, said for what it is
const ADD_WORDS = {
  to: () => T('tune_addw_to'), from: () => T('tune_addw_from'), state: () => T('tune_addw_state'), offset: () => T('tune_addw_offset'),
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
       drawer shows something else, until saved or discarded), bps: blueprints read, seq, review: the change list open,
       cfg: Arrange open (the function's), extra: values added from "not listed" }.
       An item is { key, kind: logic | helper, dom, id, name, base, draft, ro, meta, stale, bp }.
       0.29.0 (Quick Tune) was pinned values first, the rest folded, and a Configure screen per component; 0.37.0 (the
       Tune rework) replaced it: one component reads as what it does, When / Only if / Then, each step a sentence with a
       control where each number or time is (lib/tune.js tuneLine, tuneOffered), its unit after it, a pin after each
       value and the step's own menu (switch it off, Explain, Replace, Make this a setting); anything else is added from
       "not listed" (S.extra: by component, the paths added, for as long as the page is open). The function's Tune is
       never empty: what's pinned, then each other part's main values (tuneMain), each with a pin.
       0.31.0 (the function editor): the function's Tune is its control panel. Its pins in groups of the person's own
       (layout.panel.groups; with none, by component), linked values (pins with one link id are one control, said out of
       step when their values differ) and presets (layout.panel.presets: named values, put into the unsaved changes by
       Apply, so Try, Review and Save are as ever). S.pname: a preset being named ({ id: '' new, or its id }); S.preset:
       the preset last applied (the Save step is named for it while the values still match it); S.add: the component
       Configure is adding values from.
       0.32.0 (Make this a setting): a value moved into a helper the automation reads (lib/setting.js), its control the
       helper's own value, changed live when let go (one Undo step each). S.mk: Make this a setting open ({ places,
       plan, form, back }); Make it fixed again writes the helper's value back, then offers to delete a helper nothing
       else uses (the board's own Delete, with its Undo).
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._tune = { cur: null, drafts: new Map(), bps: new Map(), extra: new Map(), open: new Map(), seq: 0 }; },
        // the Tune panel (0.24.0)
        actions: {
          'tune-on': (el) => { this._tuneOn(el); },
          'tune-choice': (el) => { this._tuneChoice(el); },
          'tune-pin': (el) => { this._tunePin(el); },
          'tune-open': (el) => { this._tuneReopen(el.dataset.k); },
          'tune-review': () => { this._tuneReview(); },
          'fn-tune': (el, { need }) => { if (need()) { if (this._dw.is('tune') && this._dw.state.fn) this._closeDrawer(); else this._openFnTune(); } },
          'tune-tpl': (el) => { this._tuneExplain(el); },
          'tune-rep': (el) => { this._closeMenu(); this._repOpen({ from: el.dataset.ref }); },
          'tune-ha': () => { this._tuneHA(); },
          'tune-try': () => this._tuneTry(),
          'tune-discard': () => { this._tuneDiscard(); },
          'tune-save': () => this._tuneSave(),
          'tune-back': () => { this._tuneReopen(this._dw.state && this._dw.state.tune); },
          'tune-cfg': () => { this._tuneCfg(true); },
          'tune-sug': () => { const c = this._tune.cur; if (c && c.mode === 'fn') { this._setFlt(c.label, 'tunesug', !this._flt(c.label).tunesug); this._tuneDraw(); const b = this._$.drawer.querySelector('[data-act="tune-sug"]'); if (b) b.focus(); } },
          'tune-cfg-back': () => { this._tuneCfg(false); },
          'tune-cfg-reset': () => { this._tunePinReset(); },
          'tune-up': (el) => { this._tunePinMove(el, -1); },
          'tune-down': (el) => { this._tunePinMove(el, 1); },
          'tune-step': (el) => { this._tuneStepMenu(el); },
          'tune-st-open': (el) => { this._tuneStepToggle(el); },
          'tune-st-pin': (el) => { this._closeMenu(); this._tunePin(el); },
          'tune-pins': (el) => { this._tunePinsMenu(el); },
          'tune-bp-ask': (el) => { this._tune.take = this._tune.take === el.dataset.k ? null : el.dataset.k; this._tuneDraw(); },
          'tune-bp-take': (el) => this._tuneBpTake(el),
          'tune-st-up': (el) => { this._tuneStepDo(el, 'up'); },
          'tune-st-down': (el) => { this._tuneStepDo(el, 'down'); },
          'tune-st-dup': (el) => { this._tuneStepDo(el, 'dup'); },
          'tune-st-del': (el) => { this._tuneStepDo(el, 'del'); },
          'tune-add': (el) => { this._tuneAddMenu(el); },
          'tune-add-val': (el) => { this._tuneAddVal(el); },
          'tune-link-same': (el) => { this._tuneLinkSame(el); },
          'tune-unlink': (el) => { this._tuneUnlink(el); },
          'tune-pre': (el) => { this._tunePresetMenu(el); },
          'tune-pre-new': () => { this._tunePresetNew(); },
          'tune-pre-ok': () => { this._tunePresetOk(); },
          'tune-pre-cancel': () => { this._tunePresetCancel(); },
          'tune-pre-apply': (el) => { this._tunePresetApply(el.dataset.id); },
          'tune-pre-update': (el) => { this._tunePresetUpdate(el.dataset.id); },
          'tune-pre-rename': (el) => { this._tunePresetRename(el.dataset.id); },
          'tune-pre-del': (el) => { this._tunePresetDel(el.dataset.id); },
          'tune-gadd': () => { this._tuneGroupAdd(); },
          'tune-gsec': () => { this._tuneGroupSecs(); },
          'tune-gup': (el) => { this._tuneGroupMove(el, -1); },
          'tune-gdown': (el) => { this._tuneGroupMove(el, 1); },
          'tune-gdel': (el) => { this._tuneGroupDel(el); },
          'tune-mkset': (el) => { this._tuneMk(el); },
          'tune-mk-back': () => { this._tuneMkBack(); },
          'tune-mk-try': () => this._tuneMkTry(),
          'tune-mk-ok': () => this._tuneMkApply(),
          'tune-unset': (el) => this._tuneUnset(el),
        },
        change: (t) => this._tuneChange(t),
        input: (t) => this._tuneInput(t),
        leave: { tune: (st, next) => this._tuneLeave(st, next) },
      };
    },
    _tuneState() { return this._tune; },
    _tuneDirty(t) { return !!t && !!t.base && !t.ro && tuneEdits(t.base, t.draft).length > 0; },
    // a box that has something to tune: an automation or script, or a helper made in the UI of a kind with settings
    _canTune(n) {
      if (!n || n.kind === 'nodered' || n.kind === 'tool' || n.key.includes(':')) return false;
      if (n.domain === 'automation' || n.domain === 'script') return true;
      return (!!HELPER_TUNE[n.domain] && this._entMap.has(n.key)) || !!this._tuneEntryOf(n);
    },
    // (0.37.0b10) a helper set up through a form in Settings (a template, a group, a threshold …): its entry's id. Its
    // settings are edited in Home Assistant's own options form for it, here
    _tuneEntryOf(n) {
      const reg = n && !n.key.includes(':') ? this._entMap.get(n.key) : null;
      return reg && reg.config_entry_id && HELPER_PLATFORMS.has(reg.platform) && !HELPER_TUNE[n.domain] ? reg.config_entry_id : null;
    },
    // ---- reading what's tuned
    async _tuneHelperRead(dom, id) {
      const list = await this._ws({ type: dom + '/list' }, { optional: 'a helper\'s settings, read to tune them', fallback: null });
      return (list || []).find((x) => String(x.id) === String(id)) || null;
    },
    _tuneRead(t) {
      if (t.kind === 'entry') return this._w.flowRead(t.entry, { optional: 'a helper\'s settings, read again to see if they changed elsewhere', fallback: null }).then((r) => (r ? r.values : null));
      return t.kind === 'helper' ? this._tuneHelperRead(t.dom, t.id) : this._readStoredConfig(t.dom, t.id);
    },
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
      } else if (this._tuneEntryOf(n)) {
        // its options form, opened to read it and given up (nothing changes): the form's fields and what they hold
        const entry = this._tuneEntryOf(n), reg = this._entMap.get(n.key);
        const f = this._ver ? null : await this._w.flowOpen({ entryId: entry }, { optional: 'a helper whose options form can\'t be opened says so in its panel', fallback: null });
        if (f) await this._w.flowClose(f);
        const form = !!f && f.step && f.step.type === 'form' && Array.isArray(f.schema) && f.schema.length > 0;
        const base = form ? flowValues(f.schema).values : null;
        t = { key: n.key, kind: 'entry', dom: reg.platform, id: entry, entry, name: n.name, base, draft: base, schema: form ? f.schema : null, step: form ? f.step.step_id : '', ro: null, meta: null, stale: false, bp: false, why: f && !form ? 'pages' : '' };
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
      if (kept && t.base && !t.ro) { t.draft = kept.draft; if (kept.rekeys) t.rekeys = kept.rekeys; if (canon(kept.base) !== canon(t.base)) { t.stale = true; t.base = kept.base; } }
      // (0.37.3, N36) pins made before a step's areas, floors and labels were part of what it is: moved, once, to the step
      // each still stands for alone (none, or more than one: left as it is)
      if (t.kind === 'logic' && t.base && !this._ver) {
        const sigs = Object.values(this._data.layouts || {}).flatMap((L) => (L && Array.isArray(L.pins) ? L.pins : []).concat(...((L && L.panel && L.panel.presets) || []).map((pr) => pr.vals || [])))
          .filter((p) => p && p.k === t.key).map((p) => p.sig);
        const carry = tuneCarry(t.base, t.dom, sigs);
        if (carry.length) this._tuneRekey(t.key, carry, { exact: true });
      }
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
      this._inspAt(n.key, 'tune');
      this._tuneLoading(n.name, n.key);
      const seq = ++S.seq, t = await this._tuneItem(n);
      if (!this._dw.current(st) || seq !== S.seq) return;
      S.cur = { mode: 'one', label, items: [t] };
      S.review = false;
      S.cfg = false;
      // back from Make this a setting's sandbox: it's open again as it was
      if (!(S.keepMk && S.mk && S.mk.backKey === n.key)) S.mk = null;
      S.keepMk = false;
      this._tuneDraw();
    },
    // the function's Tune: every part that can be tuned is read (its pinned values, and each other part's main ones)
    async _openFnTune() {
      const S = this._tuneState(), label = this._data.ui.current;
      if (!label || !this._model) return;
      this._closeMenu();
      this._capture = null;
      const st = this._dw.open('tune', { fn: label });
      this._tuneLoading(this._fnName(label));
      const seq = ++S.seq;
      // (a setup-flow helper's form is opened only in its own Edit: reading it means opening its options flow)
      const keys = [...this._model.nodes.values()].filter((n) => this._canTune(n) && !this._tuneEntryOf(n)).map((n) => n.key);
      const items = await Promise.all(keys.map((k) => this._tuneItem(this._model.nodes.get(k))));
      if (!this._dw.current(st) || seq !== S.seq) return;
      S.cur = { mode: 'fn', label, items: items.filter((t) => t.base) };
      S.review = false;
      S.cfg = false;
      if (!(S.keepMk && S.mk && S.mk.backKey === '@fn')) S.mk = null;
      S.keepMk = false;
      S.add = null;
      S.pname = null;
      S.preset = null;
      this._tuneDraw();
    },
    // key: the one box it is the Tune tab of (none for the function's)
    _tuneLoading(title, key) {
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(title)}</span>${helpBtn('edit', T('tune_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>${key ? this._inspBarHtml(key, 'tune') : this._inspFnBarHtml('tune')}<div class="tune"><div class="muted pad">${T('reading_configs')}</div></div>`);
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
      // a setting's template (0.32.0) said as the helper it reads
      s = String(s).replace(/\{\{\s*states\(\s*'([a-z_]+\.[a-z0-9_]+)'\s*\)[^}]*\}\}/g, (all, eid) => this._boxName(eid));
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
      if (f.kind === 'bp' && f.name) return f.name;
      if (t.kind === 'helper') return HELPER_WORDS[f.key] ? HELPER_WORDS[f.key]() : humanize(f.key);
      const svf = f.svc && this._tuneSvc(f.svc);
      return (svf && svf.field(f.key)) || this._tuneWord(f.key);
    },
    // an item's steps and values: { st, rows, fields: [{ f, r, ctx, set, off }] } (r: the step a value is in, none for a
    // setting, a blueprint's input or a helper's; ctx: that step's sentence; set: a setting (name, description, mode);
    // off: its step is switched off)
    _tuneModel(t) {
      if (t.kind === 'entry') return { st: null, rows: [], fields: [] };
      if (t.kind === 'helper') return { st: null, rows: [], fields: tuneHelperFields(t.dom, t.draft).map((f) => ({ f, r: null, ctx: '', set: f.key === 'name', off: false })) };
      const st = tuneSteps(t.draft, t.dom), rows = [], fields = st.settings.map((f) => ({ f, r: null, ctx: '', set: true, off: false }));
      st.groups.forEach((g) => g.rows.forEach((r) => { if (r.head) return; rows.push(r); const ctx = this._tuneSentence(r); r.fields.forEach((f) => fields.push({ f, r, ctx, set: false, off: !r.on })); }));
      if (st.bp) tuneBpFields(t.draft, t.meta).forEach((f) => fields.push({ f, r: null, ctx: '', set: false, off: false }));
      return { st, rows, fields };
    },
    _tuneItemOf(k) { const c = this._tune && this._tune.cur; return c ? c.items.find((t) => t.key === k) || null : null; },
    _tuneFieldOf(t, pk) { const m = t && t.base ? this._tuneModel(t) : null; const x = m && m.fields.find(({ f }) => pathKey(f.path) === pk); return x ? x.f : null; },
    // ---- pins (shared: they belong to the function, in its layout)
    // (0.37.3, N39) as they will be once the drafts are saved: a step changed into something else in Edit takes its pins
    // with it, but only in what's shown until it is saved (held with the draft, written with the save)
    _tunePins(label) { const L = label && this._layout(label); return this._tuneAhead((L && L.pins) || []); },
    _tunePinned(label, k, sig) { return !!sig && this._tunePins(label).some((p) => p.k === k && p.sig === sig); },
    _tunePinOf(label, k, sig) { return (sig && this._tunePins(label).find((p) => p.k === k && p.sig === sig)) || null; },
    // a pin's change: a layout step (shared, undoable), then drawn again with the focus where it was
    _tunePinEdit(text, fn, focus) { this._tunePanelEdit(text, (pins) => fn(pins), focus); },
    // the function's panel: its groups and presets (a copy to change in _tunePanelEdit)
    _tunePanel(label) { const L = label && this._layout(label), pn = (L && L.panel) || {}; return pn.presets ? Object.assign({}, pn, { presets: this._tuneAhead(pn.presets, true) }) : pn; },
    // what each unsaved item's step changes come to (its rekeys: [[from, to], ...]), by item
    _tunePending() {
      const S = this._tune, m = new Map();
      if (!S) return m;
      (S.cur ? S.cur.items : []).forEach((t) => { if (t.rekeys && t.rekeys.length) m.set(t.key, t.rekeys); });
      S.drafts.forEach((d, k) => { if (!m.has(k) && d.rekeys && d.rekeys.length) m.set(k, d.rekeys); });
      return m;
    },
    // pins (or presets, whose values are pins) as they read with those: copies where one moves, back: the other way
    _tuneAhead(list, presets, back) {
      const pend = this._tunePending();
      if (!pend.size) return list;
      const mv = (x) => (pend.has(x.k) && sigMoved(x.sig, pend.get(x.k), { back }) !== x.sig ? Object.assign({}, x, { sig: sigMoved(x.sig, pend.get(x.k), { back }) }) : x);
      return presets ? list.map((pr) => (Array.isArray(pr.vals) ? Object.assign({}, pr, { vals: pr.vals.map(mv) }) : pr)) : list.map(mv);
    },
    // a change to the pins or the panel: a layout step; a link left with one pin, or a group gone, goes from the pins
    _tunePanelEdit(text, fn, focus) {
      const c = this._tune.cur, label = c && c.label;
      if (!label) return;
      // (0.37.3, N39) on the pins as shown (an unsaved step change's taken in), kept as they are stored (taken out again)
      const L = this._layout(label), before = this._snap(label), pins = this._tuneAhead(L.pins || []).map((p) => Object.assign({}, p));
      const panel = JSON.parse(JSON.stringify({ groups: (L.panel && L.panel.groups) || [], presets: this._tuneAhead((L.panel && L.panel.presets) || [], true) }));
      if (fn(pins, panel) === false) return;
      this._tuneAhead(pins, false, true).forEach((p, i) => { pins[i] = p; });
      panel.presets = this._tuneAhead(panel.presets, true, true);
      const sets = linkSets(pins), gs = new Set(panel.groups.map((g) => g.id));
      pins.forEach((p) => { if (p.link && !sets.has(p.link)) delete p.link; if (p.g && !gs.has(p.g)) delete p.g; });
      if (pins.length) L.pins = pins; else delete L.pins;
      const pn = Object.assign({}, panel.groups.length ? { groups: panel.groups } : {}, panel.presets.length ? { presets: panel.presets } : {});
      if (Object.keys(pn).length) L.panel = pn; else delete L.panel;
      this._save();
      this._layoutStep(label, before, text);
      this._tuneDraw();
      const again = focus && [...this._$.drawer.querySelectorAll(focus.sel)].find(focus.is);
      if (again && !again.disabled) again.focus();
      else if (focus) { const any = this._$.drawer.querySelector('.tcfg [data-act="tune-pin"], .dhead [data-act="tune-cfg-back"]'); if (any) any.focus(); }
    },
    _tunePin(el) {
      const k = el.dataset.k, sig = el.dataset.sig, was = this._tunePinned(this._tune.cur && this._tune.cur.label, k, sig);
      this._tunePinEdit(was ? T('tune_unpin_step') : T('tune_pin_step'), (pins) => {
        const i = pins.findIndex((p) => p.k === k && p.sig === sig);
        if (i >= 0) pins.splice(i, 1); else pins.push({ k, sig });
      }, { sel: '[data-act="tune-pin"],[data-act="tune-pins"]', is: (b) => b.dataset.k === k && (b.dataset.sig === sig || (!!el.dataset.p && b.dataset.act === 'tune-pins' && b.dataset.p === el.dataset.p)) });
    },
    // up or down among this component's own pins (the function's Tune shows them in this order too); the focus stays on
    // the button pressed, or on the other one when that's off now (at the top or the bottom)
    _tunePinMove(el, dir) {
      const k = el.dataset.k, sig = el.dataset.sig, act = el.dataset.act;
      const c = this._tune.cur, fn = c && c.mode === 'fn', gs = new Set((this._tunePanel(c && c.label).groups || []).map((g) => g.id));
      // one component's own pins; in the function's Configure, the pins under the same heading
      const bucket = (p) => (!fn ? p.k : gs.size ? (gs.has(p.g) ? p.g : '') : p.k);
      this._tunePinEdit(T('tune_move_step'), (pins) => {
        const i = pins.findIndex((p) => p.k === k && p.sig === sig);
        if (i < 0) return false;
        let j = i + dir;
        while (j >= 0 && j < pins.length && bucket(pins[j]) !== bucket(pins[i])) j += dir;
        if (j < 0 || j >= pins.length) return false;
        [pins[i], pins[j]] = [pins[j], pins[i]];
        return true;
      }, { sel: '[data-act="tune-up"],[data-act="tune-down"]', is: (b) => b.dataset.k === k && b.dataset.sig === sig && (b.dataset.act === act || !this._$.drawer.querySelector(`[data-act="${act}"][data-sig="${CSS.escape(sig)}"]:not(:disabled)`)) && !b.disabled });
    },
    _tunePinName(el) {
      const k = el.dataset.k, sig = el.dataset.sig, name = el.value.trim().slice(0, 60);
      const p0 = this._tunePinOf(this._tune.cur && this._tune.cur.label, k, sig);
      if (!p0 || (p0.name || '') === name) return;
      this._tunePinEdit(T('tune_name_step'), (pins) => {
        const p = pins.find((x) => x.k === k && x.sig === sig);
        if (name) p.name = name; else delete p.name;
      }, null);
    },
    _tunePinReset() {
      const c = this._tune.cur;
      if (c && c.mode === 'fn') this._tunePanelEdit(T('tune_cfg_reset_fn_step', { fnName: this._fnName(c.label) }), (pins) => { pins.length = 0; }, { sel: '[data-act="tune-cfg-back"]', is: () => true });
    },
    _tuneCfg(on) {
      const S = this._tuneState();
      if (!S.cur) return;
      S.cfg = on;
      S.add = null;
      S.pname = null;
      this._tuneDraw();
      const to = this._$.drawer.querySelector(on ? '.dhead [data-act="tune-cfg-back"]' : '.tune [data-act="tune-cfg"]');
      if (to) to.focus();
    },
    // a click on the board beside the drawer: with unsaved changes Tune stays open and says why (✕ still closes it)
    // Tune is open with changes not saved (said quietly: nothing is shown)
    _tuneUnsaved() { const c = this._tune && this._tune.cur; return !!c && c.items.some((t) => this._tuneDirty(t)); },
    _tuneHolds() {
      if (!this._tuneUnsaved()) return false;
      this._toast(T('tune_hold'));
      const st = this._$.drawer.querySelector('.tfoot [data-act="tune-review"]');
      if (st) st.focus();
      return true;
    },
    // ---- drawing
    // (0.37.0, the Tune rework) One component reads as what it does: When, Only if and Then, each step a sentence with a
    // control where each of its values is (_tuneLineHtml), a pin after each, and the step's own menu. Shown without
    // being asked: numbers and times (lib/tune.js tuneOffered), a blueprint's inputs, a helper's settings; anything
    // else is added from "not listed" (S.extra) and stays while it's pinned or changed. The function's Tune: _tuneDrawFn
    _tuneExtra(key) { const S = this._tuneState(); if (!S.extra) S.extra = new Map(); if (!S.extra.has(key)) S.extra.set(key, new Set()); return S.extra.get(key); },
    _tuneEdited(t, f) { const v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path); return canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was); },
    // whether a value (a model entry) is shown in its component's Tune
    _tuneShows(t, label) {
      const pins = new Set(this._tunePins(label).filter((p) => p.k === t.key).map((p) => p.sig)), extra = this._tuneExtra(t.key);
      // (0.37.0b10) what has no step of its own is always in view: a blueprint's inputs, a helper's settings, and the
      // part's own name, description and run mode (those were behind "not listed")
      return (x) => (x.r ? tuneOffered(x.f) : true) || (!!x.f.sig && pins.has(x.f.sig)) || extra.has(pathKey(x.f.path)) || this._tuneEdited(t, x.f);
    },
    _tuneLineO(t) {
      const low = (s) => { const w = String(s); return w.charAt(0).toLowerCase() + w.slice(1); };
      return { say: (r) => this._tuneSentence(r), name: (k) => this._boxName(k), label: (f) => low(this._tuneLabel(t, f)), text: (f) => this._tuneValText(t, f) };
    },
    // a value in words, as short as it reads: a time to the minute unless it's set to the second
    _tuneValText(t, f) {
      const v = tuneGet(t.draft, f.path), s = this._tuneVal(f, v);
      return f.kind === 'time' ? String(s).replace(/^(\d{1,2}:\d{2}):00$/, '$1') : s;
    },
    // a value where it is, in plain words, with what it is now marked: "Porch motion has been off for [3 min]",
    // "Between 17:30 and [23:30]" (for a list of values to choose from)
    _tuneSay(t, x) {
      if (!x.r) return this._tuneLabel(t, x.f);
      const unit = (f) => { const u = this._tuneUnitOf(f, x.r); return u ? ' ' + u : ''; };
      return tuneLineParts(tuneLine(x.r, (f) => f === x.f, this._tuneLineO(t))).map((p) => ('text' in p ? p.text : `[${this._tuneValText(t, x.r.fields[p.i])}${unit(x.r.fields[p.i])}]`)).join('');
    },
    _tuneUnitOf(f, r) {
      return tuneUnit(f, r && r.node, (eid) => { const st = this._hass.states[eid]; return (st && st.attributes && st.attributes.unit_of_measurement) || ''; });
    },
    _tuneDraw() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer;
      if (!c || !this._dw.is('tune')) return;
      if (S.mk) { this._tuneDrawMk(); return; }
      if (c.mode === 'fn') { this._tuneDrawFn(); return; }
      const t = c.items[0], close = btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') });
      if (!t.base) {
        this._put(d, `<div class="dhead"><span class="dtitle">${esc(t.name)}</span>${helpBtn('edit', T('tune_btn'))}${close}</div>${this._inspBarHtml(t.key, 'tune')}<div class="tune"><p class="tnote">${t.why === 'pages' ? T('tune_entry_pages') : T('tune_unreadable')}</p>${btn({ act: 'tune-ha', text: T('tune_open_ha'), icon: 'mdi:home-assistant' })}</div>`);
        return;
      }
      const off = !!t.ro, m = this._tuneModel(t), shows = this._tuneShows(t, c.label);
      const hs = this._hass.states[t.key];
      const status = t.ro ? tag(T('tune_st_ro')) : t.dom === 'automation' && hs ? (hs.state === 'off' ? tag(T('tune_st_off')) : tag(T('tune_st_on'), 'green')) : '';
      const secs = [];
      // what it does, step by step, with its values in place
      if (m.st && !m.st.bp) {
        const broken = new Map(((this._model && this._model.problems) || []).filter((p) => BROKEN.has(p.kind)).map((p) => [p.ref, p]));
        const byF = new Map(m.fields.map((x) => [x.f, x])), o = { shown: (f) => shows(byF.get(f)), off, pins: !off, steps: !off, drag: !off, label: c.label, broken };
        m.st.groups.forEach((g) => {
          // a step open as Home Assistant's own editor stands for what's inside it too (the editor shows that itself)
          let under = -1;
          const rows = g.rows.map((r) => {
            if (under >= 0) { if (r.depth > under) return ''; under = -1; }
            if (r.head) return this._tuneHeadHtml(r);
            if (o.steps && this._tuneOpen(t.key).has(pathKey(r.path))) { under = r.depth; return this._tuneStepHtml(t, r); }
            return this._tuneLineHtml(t, r, o);
          }).join('');
          // Home Assistant's own Add button for this section (its dialog picks the kind of step)
          const add = off ? '' : `<div class="selbox taddbox" data-key="add|${esc(g.key)}" data-add="${esc(t.key + '|' + pathKey([g.key]) + '|' + SEC_KIND[g.sec])}"></div>`;
          secs.push(`<section class="fbsec tgrp" data-key="${esc(g.sec)}"><h4>${SECS[g.sec][0]()}</h4>${rows ? `<div class="tlines">${rows}</div>` : `<p class="muted">${SECS[g.sec][1]()}</p>`}${add}</section>`);
        });
      }
      // values with no step of their own: a blueprint's inputs, a helper's settings; a name, description or run mode added
      const loose = m.fields.filter((x) => !x.r && shows(x)), own = t.kind === 'helper' ? loose : loose.filter((x) => !x.set), sets = t.kind === 'helper' ? [] : loose.filter((x) => x.set);
      const list = (xs) => `<div class="tvals">${xs.map((x) => this._tuneField(t, x.f, off, '', '', '', off ? '' : this._tunePinBtn(t, x.f, c.label, this._tuneLabel(t, x.f)))).join('')}</div>`;
      if (own.length) secs.push(`<section class="fbsec town" data-key="own">${list(own)}</section>`);
      // (0.37.0) a template helper: the studio and Explain are a step away from its own form
      const tplEntry = t.kind === 'entry' && (this._entMap.get(t.key) || {}).platform === 'template' && this._sel === t.key;
      if (t.kind === 'entry') secs.push(`<section class="fbsec tentry" data-key="entry">${tplEntry ? `<div class="twrow ttpl">${btn({ kind: 'text', act: 'tw-from-box', icon: 'mdi:code-braces-box', text: T('tw_open_studio') })}${btn({ kind: 'text', act: 'ts-inspect', icon: 'mdi:text-box-search-outline', text: T('tw_explain') })}</div>` : ''}<div class="selbox tformbox" data-key="form" data-form="${esc(t.key)}"></div></section>`);
      if (m.st && m.st.bp) secs.push(this._tuneBpHtml(t, off));
      if (sets.length) secs.push(`<section class="fbsec tsets" data-key="sets"><h4>${T('tune_s_settings')}</h4>${list(sets)}</section>`);
      const knobs = m.fields.some((x) => shows(x)), hidden = m.fields.some((x) => !shows(x));
      const lead = off ? '' : `<p class="tsub tleadl">${t.kind === 'entry' ? T('tune_entry_lead') : t.kind === 'helper' ? T('tune_helper_lead') : m.st && m.st.bp ? T('tune_bp_lead') : knobs ? T('tune_lead') : T('tune_none_vals')}</p>`;
      const add = !off && hidden ? `<div class="tadd">${btn({ kind: 'text', act: 'tune-add', icon: 'mdi:plus', data: { k: t.key }, text: T('tune_add_val'), title: T('tune_add_val_t') })}</div>` : '';
      // a pin whose value isn't there any more
      const gone = off ? [] : this._tunePinsOf(t, m, c.label).gone;
      const lost = gone.length ? `<div class="tcrows tgone">${gone.map((p) => row({ key: 'g|' + p.sig, title: T('tune_pin_gone'), actions: [btn({ kind: 'text', act: 'tune-pin', data: { k: p.k, sig: p.sig }, text: T('tune_unpin') })] })).join('')}</div>` : '';
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(t.name)}</span>${status}${helpBtn('edit', T('tune_btn'))}${close}</div>`
        + this._inspBarHtml(t.key, 'tune')
        + `<div class="tune tone1">${this._tuneNotes(t)}${lead}${secs.join('')}${lost}${add}</div><footer class="dft tfoot"></footer>`);
      this._tuneFoot();
      if (!off) { this._tuneMount(); this._tuneDragOn(); }
    },
    // a component's pins, each found again by what it is: { pinned: [{ f, ctx, set, off, name, pin }], gone: [pin] }
    _tunePinsOf(t, m, label) {
      const entry = new Map(m.fields.map((x) => [x.f, x])), idx = pinIndex(m.fields.map((x) => x.f));
      const pinned = [], gone = [];
      this._tunePins(label).filter((p) => p.k === t.key).forEach((p) => {
        const f = idx.get(p.sig);
        if (f && entry.has(f)) pinned.push(Object.assign({}, entry.get(f), { name: p.name || '', pin: p })); else gone.push(p);
      });
      return { pinned, gone };
    },
    _tuneHeadHtml(r) { return `<div class="thd d${Math.min(r.depth, 4)}">${r.head === 'option' ? T('tune_h_option', { n: r.n }) : HEADS[r.head]()}</div>`; },
    // a pin after a value: pressed when it's pinned (one layout step either way); two steps alike can't be told apart
    _tunePinBtn(t, f, label, what) {
      if (!f.sig) return btn({ kind: 'icon', icon: 'mdi:pin-off-outline', cls: 'tpin', label: T('tune_cfg_twins'), disabled: true });
      const on = this._tunePinned(label, t.key, f.sig);
      return btn({ kind: 'icon', act: 'tune-pin', icon: on ? 'mdi:pin' : 'mdi:pin-outline', cls: 'tpin' + (on ? ' on' : ''), data: { k: t.key, sig: f.sig }, label: T('tune_pin_t', { what }) }).replace('<button ', `<button aria-pressed="${on}" `);
    },
    // a step as a line: its sentence, a control where each value shown is (o.shown(f)), a pin after each (o.pins), what's
    // wrong with it said, and its menu. o.off: nothing can be changed here
    _tuneLineHtml(t, r, o) {
      const off = o.off || !r.on, plain = this._tuneSentence(r);
      let n = 0;
      const fs = [];
      const text = tuneLineParts(tuneLine(r, o.shown, this._tuneLineO(t))).map((p) => {
        if ('text' in p) return esc(p.text);
        const f = r.fields[p.i];
        n++;
        fs.push(f);
        return `<span class="tkp">${this._tuneKnob(t, f, r, { off, link: o.link })}</span>`;
      }).join('');
      // (0.37.0) one pin a line, always at its right edge
      const pin = o.pins ? this._tuneLinePin(t, r, o.pin === 'step' ? [] : fs, o.label, plain, o.pin) : '';
      // (0.37.0rc3: every entity the step names; which of them is a box is settled when the line is pointed at, since
      // the board may not have drawn them all yet when the panel is)
      const ents = this._tuneEnts(r.node), hk = ents.join(' ');
      const bad = o.broken ? ents.filter((k) => o.broken.has(k)) : [];
      const tags = (r.on ? '' : tag(T('tune_off'), 'neutral')) + (bad.length ? tag(T('tune_missing'), 'red') : '');
      const more = !o.nomenu && this._tuneStepItems(t, r, o.label, bad).length ? btn({ kind: 'icon', act: 'tune-step', icon: 'mdi:dots-vertical', cls: 'tmore', data: { k: t.key, p: pathKey(r.path) }, label: T('tune_step_more', { step: plain }) }) : '';
      // (0.37.0) the step opens as Home Assistant's own editor, in place
      // (0.37.0b10) dragged by its grip among the steps beside it (the menu's Move up and Move down for the keyboard)
      const grip = o.steps && o.drag && stepCanDrag(t.draft, r.path) ? `<button class="tgrip tsgrip" type="button" tabindex="-1" aria-hidden="true" title="${esc(T('tune_drag_t2'))}"><ha-icon icon="mdi:drag-vertical"></ha-icon></button>` : '';
      const dg = grip ? ` data-drag="${esc(t.key + '|' + pathKey(r.path.slice(0, -1)))}" data-di="${r.path[r.path.length - 1]}"` : '';
      const open = o.steps ? btn({ kind: 'icon', act: 'tune-st-open', icon: 'mdi:chevron-right', cls: 'topen', data: { k: t.key, p: pathKey(r.path) }, label: T('tune_step_open', { step: plain }) }).replace('<button ', '<button aria-expanded="false" ') : '';
      return `<div class="tline d${Math.min(r.depth, 4)}${r.on ? '' : ' off'}${n ? '' : ' quiet'}${open ? ' opens' : ''}${grip ? ' drags' : ''}" data-key="${esc(pathKey(r.path))}"${hk ? ` data-hk="${esc(hk)}"` : ''}${dg}>${grip}${open}<span class="tlt">${text}</span>${tags}${more}${pin}</div>`;
    },
    // (0.37.0) What a line's pin can pin: each value it shows; and the step itself when the line shows no value or
    // more than one, or the step is pinned already (a step with one value is pinned from its open editor). only:
    // 'step' (a pinned step's own line), 'values' (a pinned value's)
    _tunePinTargets(t, r, fs, label, only) {
      const out = only === 'step' ? [] : fs.filter((f) => f.sig).map((f) => ({ sig: f.sig, what: this._tuneLabel(t, f), on: this._tunePinned(label, t.key, f.sig) }));
      const can = only !== 'values' && label !== null && !!r.sig && this._tuneStepSigs(t).get(r.sig) === 1 && !out.some((x) => x.sig === r.sig);
      const on = can && this._tunePinned(label, t.key, r.sig);
      if (can && (only === 'step' || out.length !== 1 || on)) out.push({ sig: r.sig, step: true, on });
      return out;
    },
    // ... as one button: pressed while anything of the line is pinned; with one thing to pin it pins and unpins it, with
    // more it opens the list of them; a line that can't be pinned (two steps alike) says why
    _tuneLinePin(t, r, fs, label, plain, only) {
      const ts = this._tunePinTargets(t, r, fs, label, only);
      if (!ts.length) return btn({ kind: 'icon', icon: 'mdi:pin-off-outline', cls: 'tpin', label: T('tune_cfg_twins'), disabled: true });
      if (ts.length === 1) {
        const x = ts[0];
        return btn({ kind: 'icon', act: 'tune-pin', icon: x.on ? 'mdi:pin' : 'mdi:pin-outline', cls: 'tpin' + (x.on ? ' on' : ''), data: { k: t.key, sig: x.sig }, label: x.step ? (x.on ? T('tune_st_unpin_s', { step: plain }) : T('tune_st_pin_s', { step: plain })) : T('tune_pin_t', { what: `${x.what}: ${plain}` }) }).replace('<button ', `<button aria-pressed="${x.on}" `);
      }
      const any = ts.some((x) => x.on);
      return btn({ kind: 'icon', act: 'tune-pins', icon: any ? 'mdi:pin' : 'mdi:pin-outline', cls: 'tpin' + (any ? ' on' : ''), data: { k: t.key, p: pathKey(r.path), s: JSON.stringify(ts.map((x) => x.sig)) }, label: T('tune_pins_t', { step: plain }) }).replace('<button ', '<button aria-haspopup="menu" ');
    },
    _tunePinsMenu(el) {
      const c = this._tune.cur, t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null, r = m && m.rows.find((x) => pathKey(x.path) === el.dataset.p);
      if (!r) return;
      let sigs = [];
      try { sigs = JSON.parse(el.dataset.s || '[]'); } catch (e) { sigs = []; }
      const items = sigs.map((sig) => {
        const f = r.fields.find((y) => y.sig === sig), on = this._tunePinned(c.label, t.key, sig), what = f ? this._tuneLabel(t, f) : '';
        return { act: 'tune-st-pin', data: { k: t.key, sig, p: el.dataset.p }, icon: on ? 'mdi:pin' : 'mdi:pin-outline', text: f ? (on ? T('tune_unpin_what', { what }) : T('tune_pin_t', { what })) : on ? T('tune_st_unpin') : T('tune_st_pin') };
      });
      this._menu(el, items, this._tuneSentence(r));
    },
    // ---- a blueprint automation (0.37.0b10): what it does with its inputs as they are now, as Home Assistant fills the
    // blueprint in (read only: the steps are the blueprint's), and Take control, which makes it an automation of its own
    _tuneBpDone(t) {
      const S = this._tuneState(), bp = t.draft.use_blueprint || {}, key = canon([bp.path, bp.input || {}]);
      if (!S.bpd) S.bpd = new Map();
      let d = S.bpd.get(t.key);
      if (d && d.key === key) return d;
      d = { key, cfg: null, busy: true };
      S.bpd.set(t.key, d);
      this._ws({ type: 'blueprint/substitute', domain: t.dom, path: bp.path, input: bp.input || {} }, { optional: 'a blueprint with an input missing can\'t be filled in yet: its panel says so', fallback: null }).then((r) => {
        d.busy = false;
        d.cfg = r && r.substituted_config && typeof r.substituted_config === 'object' ? r.substituted_config : null;
        if (S.bpd.get(t.key) === d && S.cur && S.cur.items.includes(t) && this._dw.is('tune')) this._tuneDraw();
      });
      return d;
    },
    _tuneBpHtml(t, off) {
      const S = this._tuneState(), d = this._tuneBpDone(t);
      let body;
      if (d.busy) body = `<p class="muted">${T('tune_bp_reading')}</p>`;
      else if (!d.cfg) body = `<p class="tnote">${T('tune_bp_cant')}</p>`;
      else {
        const tt = { key: t.key, kind: 'logic', dom: t.dom, ro: 'bp', base: d.cfg, draft: d.cfg, name: t.name };
        body = tuneSteps(d.cfg, t.dom).groups.map((g) => {
          const rows = g.rows.map((r) => (r.head ? this._tuneHeadHtml(r) : this._tuneLineHtml(tt, r, { shown: () => false, off: true, pins: false, steps: false, nomenu: true, label: null }))).join('');
          return rows ? `<h5 class="tbph">${SECS[g.sec][0]()}</h5><div class="tlines">${rows}</div>` : '';
        }).join('');
      }
      let take = '';
      if (!off && d.cfg) {
        take = S.take === t.key
          ? `<div class="tbpask" role="group" aria-label="${T('tune_bp_take')}"><p class="tnote">${T('tune_bp_take_t')}</p><div class="tcacts">${btn({ act: 'tune-bp-take', data: { k: t.key }, text: T('tune_bp_take'), disabled: !this._full(), title: this._full() ? '' : T('tune_why_full') })}${btn({ kind: 'text', act: 'tune-bp-ask', data: { k: t.key }, text: T('cancel') })}</div></div>`
          : `<div class="tcacts">${btn({ kind: 'text', act: 'tune-bp-ask', icon: 'mdi:hand-back-left-outline', data: { k: t.key }, text: T('tune_bp_take_ask') })}</div>`;
      }
      return `<section class="fbsec tbpd" data-key="bpd"><h4>${T('tune_bp_does')}</h4><p class="tsub">${T('tune_bp_does_t')}</p>${body}${take}</section>`;
    },
    // Take control: the automation saved as what the blueprint makes of its inputs now (unsaved input changes included),
    // its name and description kept, no longer tied to the blueprint. One step for Undo, only over what was read
    async _tuneBpTake(el) {
      const S = this._tuneState(), c = S.cur, t = this._tuneItemOf(el.dataset.k);
      if (!c || !t || !t.bp || t.ro || !this._full()) return;
      const d = this._tuneBpDone(t);
      if (!d.cfg) return;
      const head = {};
      ['id', 'alias', 'description'].forEach((k) => { if (t.draft[k] !== undefined) head[k] = t.draft[k]; });
      const to = Object.assign({}, head, d.cfg, head);
      let r;
      try { r = await this._apply([{ dom: t.dom, id: t.id, on: t.base, to, name: t.name }], { label: c.label, text: T('tune_bp_take_step', { name: t.name }) }); } catch (e) { r = { error: e, done: [], stale: [], taken: [] }; }
      const why = r.error && !r.done.length ? T('tune_save_err', { name: t.name, e: errText(r.error) }) : this._applyWhy(r);
      if (why) { if (r.stale.length) { t.stale = true; if (S.cur === c) this._tuneDraw(); } this._toast(why); return; }
      S.take = null; S.drafts.delete(t.key); S.bpd.delete(t.key);
      this._toast(T('tune_bp_taken', { name: t.name }), [{ text: T('undo'), fn: () => this._undo() }]);
      this._configChanged();
      // read again: it is an automation of its own now, with its steps to edit
      if (S.cur === c && this._dw.is('tune')) { S.cur = null; this._tuneReopen(c.mode === 'fn' ? '@fn' : t.key); }
    },
    // ---- a setup-flow helper's settings (0.37.0b10): Home Assistant's own options form for it (ha-form with the flow's
    // schema), handed a copy of the values and labelled from the integration's own translations
    async _tuneFormReady(t) {
      if (!(await this._ensureSelector()) || !customElements.get('ha-form')) return false;
      const S = this._tuneState(), h = this._hass;
      if (!S.fwords) S.fwords = new Map();
      if (!S.fwords.has(t.dom)) S.fwords.set(t.dom, this._ha.quiet((async () => { if (h.loadBackendTranslation) for (const c of ['options', 'config', 'selector']) await h.loadBackendTranslation(c, t.dom); })(), 'the words of a helper\'s own options form: without them its fields are named by their keys', null));
      await S.fwords.get(t.dom);
      return true;
    },
    _tuneFormMount(box) {
      const t = this._tuneItemOf(box.dataset.form);
      if (!t || t.kind !== 'entry' || !t.base) return;
      const say = (k) => { try { return (this._hass.localize && this._hass.localize(k)) || ''; } catch (e) { return ''; } };
      const pre = [`component.${t.dom}.options.step.${t.step}`, `component.${t.dom}.config.step.${t.step}`, `component.${t.dom}.config.step.user`];
      const word = (kind) => (fld, data, o) => {
        const sec = o && o.path && o.path[0];
        const keys = fld.type === 'expandable' ? (kind === 'data' ? pre.map((p) => `${p}.sections.${fld.name}.name`) : pre.map((p) => `${p}.sections.${fld.name}.description`))
          : pre.map((p) => (sec ? `${p}.sections.${sec}.${kind}.${fld.name}` : `${p}.${kind}.${fld.name}`));
        for (const k of keys) { const w = say(k); if (w) return w; }
        return kind === 'data' ? humanize(fld.name) : '';
      };
      const el = this._tuneSelIn(box, 'form|' + t.key, null, (frm, v) => {
        const it = this._tuneItemOf(box.dataset.form);
        if (!it || it.ro || !box._fbTouched) return;
        const now = copy(v);
        it.draft = canon(now) === canon(it.base) ? it.base : now;
        frm._fbGave = canon(it.draft); frm.data = v;
        this._tuneFoot();
      }, 'ha-form');
      el.schema = t.schema; el.computeLabel = word('data'); el.computeHelper = word('data_description'); el.disabled = !!t.ro || !!t.stale;
      // (a choice's own words: component.<integration>.selector.<key>, as Home Assistant's flow dialog reads them)
      el.localizeValue = (key) => say(`component.${t.dom}.selector.${key}`);
      const give = canon(t.draft);
      if (el._fbGave !== give) { el._fbGave = give; el.data = copy(t.draft); }
    },
    // ---- a step as Home Assistant's own editor (0.37.0; lib/steps.js says what is handed over and where its answer goes)
    _tuneOpen(key) { const S = this._tuneState(); if (!S.open.has(key)) S.open.set(key, new Set()); return S.open.get(key); },
    // an open step: Home Assistant's row for it (mounted by _tuneMount), and the way back to its line
    _tuneStepHtml(t, r) {
      const pk = pathKey(r.path), plain = this._tuneSentence(r);
      const shut = btn({ kind: 'text', act: 'tune-st-open', cls: 'topen', data: { k: t.key, p: pk }, text: T('tune_step_done'), title: T('tune_step_close', { step: plain }) }).replace('<button ', '<button aria-expanded="true" ');
      // (0.37.0) the step's pin, where every line's is: at the right edge
      const label = this._tune.cur && this._tune.cur.label, pin = label !== null ? this._tuneLinePin(t, r, [], label, plain, 'step') : '';
      return `<div class="tstep d${Math.min(r.depth, 4)}" data-key="s${esc(pk)}"><div class="selbox tstepbox" data-key="b${esc(pk)}" data-step="${esc(t.key + '|' + pk + '|' + r.sec)}"></div><div class="tstepft">${shut}${pin}</div></div>`;
    },
    // how many steps of a component have each identity (one: it can be pinned; two alike can't be told apart)
    _tuneStepSigs(t) { const n = new Map(); this._tuneModel(t).rows.forEach((r) => { if (r.sig) n.set(r.sig, (n.get(r.sig) || 0) + 1); }); return n; },
    _tuneRowAt(t, path) { const pk = pathKey(path); return this._tuneModel(t).rows.find((r) => pathKey(r.path) === pk) || null; },
    // A pin is kept by what its step is (its kind and what it acts on), so a step changed into something else in the
    // editor would lose its pin, and its values' pins. They follow it instead.
    // (0.37.3, N39) Held with the draft (t.rekeys: shown so by _tunePins), written with the save into every function's
    // layout that pins it, presets included (N19), and taken back by its Undo, whichever function is open then.
    // key: the item; pairs: [[from, to], ...]; o: sigMoved's (back, exact). → the functions whose layout changed
    _tuneRekey(key, pairs, o) {
      const labels = [];
      Object.entries(this._data.layouts || {}).forEach(([label, L]) => {
        if (!L) return;
        let hit = false;
        const mv = (x) => { if (x && x.k === key) { const s = sigMoved(x.sig, pairs, o); if (s !== x.sig) { x.sig = s; hit = true; } } };
        (Array.isArray(L.pins) ? L.pins : []).forEach(mv);
        ((L.panel && Array.isArray(L.panel.presets)) ? L.panel.presets : []).forEach((pr) => (Array.isArray(pr.vals) ? pr.vals : []).forEach(mv));
        if (hit) labels.push(label);
      });
      if (labels.length) this._save();
      return labels;
    },
    _tuneStepToggle(el) {
      const t = this._tuneItemOf(el.dataset.k), pk = el.dataset.p;
      this._closeMenu();
      if (!t || t.ro) return;
      const open = this._tuneOpen(t.key), was = open.has(pk);
      if (was) open.delete(pk); else open.add(pk);
      this._tuneDraw();
      // the focus goes with the step: to its way back when it opened, to its line's way in when it closed
      const at = [...this._$.drawer.querySelectorAll('.tune [data-act="tune-st-open"]')].find((b) => b.dataset.k === t.key && b.dataset.p === pk);
      if (at) at.focus();
    },
    // moved, duplicated or deleted from the step's menu: the places of the steps after it change, so open editors and
    // values added for this visit (both kept by place) are let go
    _tuneStepDo(el, what) {
      const t = this._tuneItemOf(el.dataset.k);
      this._closeMenu();
      if (!t || t.ro) return;
      const path = JSON.parse(el.dataset.p), node = tuneGet(t.draft, path);
      const next = what === 'up' ? stepMove(t.draft, t.base, path, -1) : what === 'down' ? stepMove(t.draft, t.base, path, 1)
        : what === 'dup' ? stepPut(t.draft, t.base, path, [node, JSON.parse(JSON.stringify(node))]) : stepPut(t.draft, t.base, path, []);
      if (!next) return;
      t.draft = next;
      this._tuneOpen(t.key).clear(); this._tuneExtra(t.key).clear();
      this._tuneDraw();
    },
    // Home Assistant's editor and its words (its fields' labels are in translations its own pages load when opened)
    async _tuneStepReady() {
      if (!(await this._ensureSelector())) return false;
      const S = this._tuneState();
      if (!S.words) S.words = this._ha.quiet(this._tuneStepWords(), 'the words of Home Assistant\'s own step editor: without them it works, its fields unlabelled', null);
      await S.words;
      return true;
    },
    async _tuneStepWords() {
      const h = this._hass;
      if (h.loadFragmentTranslation) await h.loadFragmentTranslation('config');
      if (h.loadBackendTranslation) for (const c of STEP_WORDS) await h.loadBackendTranslation(c);
    },
    _tuneStepAt(s) { const a = s.indexOf('|'), b = s.lastIndexOf('|'); return { k: s.slice(0, a), path: JSON.parse(s.slice(a + 1, b)), sec: s.slice(b + 1) }; },
    // a selector in a box, kept while the box stands for the same thing (the drawing keeps a mounted selector)
    _tuneSelIn(box, what, selector, onValue, name = 'ha-selector') {
      let el = box.firstElementChild && box.firstElementChild.localName === name && box._fbFor === what ? box.firstElementChild : null;
      if (!el) {
        el = document.createElement(name);
        if (selector) el.selector = selector;
        el.addEventListener('value-changed', (e) => { e.stopPropagation(); onValue(el, e.detail.value); });
        // what the editor says before anyone has touched it is its own housekeeping, not an edit
        if (!box._fbHeard) { box._fbHeard = true; ['pointerdown', 'keydown'].forEach((ev) => box.addEventListener(ev, () => { box._fbTouched = true; }, true)); }
        box._fbTouched = false; box._fbFor = what;
        box.innerHTML = ''; box.appendChild(el);
        el._fbNew = true;
      }
      el.hass = this._hass; el.narrow = !!this._compact;
      return el;
    },
    _tuneStepMount(box) {
      const at = this._tuneStepAt(box.dataset.step), t = this._tuneItemOf(at.k), want = t ? stepTake(t.draft, at.path, at.sec) : [];
      if (!t || !want.length) return;
      const el = this._tuneSelIn(box, box.dataset.step, STEP_SELECTOR[at.sec], (sel, list) => this._tuneStepAnswer(box, sel, list));
      // a copy, never the board's own object: Home Assistant's editor changes what it's handed in place (an action
      // gets data: {} when its row opens), and what was read must stay as it was read
      const give = canon(want);
      if (el._fbGave !== give) { el._fbGave = give; el.value = copy(want); }
      if (el._fbNew) { el._fbNew = false; this._tuneRowOpen(el); }
    },
    _tuneStepAnswer(box, el, list) {
      // (0.37.3, N22) only a list is an answer (none in it: the step deleted there); and only from the editor that is in
      // its box now: one let go (closed, or its box now another step's) says nothing of the step
      if (!Array.isArray(list) || el !== box.firstElementChild || !box.isConnected || box._fbFor !== box.dataset.step) return;
      const at = this._tuneStepAt(box.dataset.step), t = this._tuneItemOf(at.k), items = list;
      if (!t || t.ro || !box._fbTouched || stepSame(t.draft, at.path, items)) return;
      const was = this._tuneRowAt(t, at.path);
      // (a copy again: the editor goes on changing the objects it answered with)
      t.draft = stepPut(t.draft, t.base, at.path, copy(items));
      // still one step: its editor stays as it is, its pins follow what it has become, and the foot says what changed
      if (items.length === 1) {
        const now = this._tuneRowAt(t, at.path);
        if (was && now && was.sig && now.sig && was.sig !== now.sig && this._tuneStepSigs(t).get(now.sig) === 1) (t.rekeys || (t.rekeys = [])).push([was.sig, now.sig]);
        el._fbGave = canon(stepTake(t.draft, at.path, at.sec)); el.value = items; this._tuneFoot();
        return;
      }
      // deleted there, or more steps now: places have changed
      const open = this._tuneOpen(t.key);
      open.clear(); this._tuneExtra(t.key).clear();
      if (items.length) open.add(pathKey(at.path));
      this._tuneDraw();
    },
    // Home Assistant's own Add button under a section: what its dialog made goes at the section's end, open
    _tuneAddMount(box) {
      const at = this._tuneStepAt(box.dataset.add), t = this._tuneItemOf(at.k);
      if (!t) return;
      const el = this._tuneSelIn(box, box.dataset.add, STEP_SELECTOR[at.sec], (sel, list) => {
        // (0.37.3, N22) as a step's editor: a list, from the one in this box now
        if (!Array.isArray(list) || sel !== box.firstElementChild || !box.isConnected || box._fbFor !== box.dataset.add) return;
        const items = list, it = this._tuneItemOf(at.k);
        if (!it || it.ro || !items.length) return;
        it.draft = stepAdd(it.draft, it.base, at.path, copy(items));
        const now = tuneGet(it.draft, at.path);
        this._tuneOpen(it.key).add(pathKey(Array.isArray(now) ? at.path.concat(now.length - 1) : at.path));
        this._tuneDraw();
      });
      if (!Array.isArray(el.value) || el.value.length) el.value = [];
    },
    // Home Assistant draws a step as a row that opens. The step was opened here already, so its row is opened too.
    // This is the one place that reaches into Home Assistant's own elements: if they change, the row stays closed
    // and opens at a click
    async _tuneRowOpen(el) {
      const find = (root, n) => { if (!root || n > 8) return null; for (const x of root.children || []) { if (x.localName === 'ha-expansion-panel') return x; const hit = find(x.shadowRoot, n + 1) || find(x, n + 1); if (hit) return hit; } return null; };
      for (let i = 0; i < 25; i++) {
        if (!(await this._clock.sleep(120)) || !el.isConnected) return;
        const p = find(el.shadowRoot, 0);
        if (!p) continue;
        p.expanded = true;
        // closed again by Home Assistant's own arrow: back to the step's line
        p.addEventListener('expanded-changed', (e) => { if (e.target === p && e.detail && e.detail.expanded === false) this._tuneStepShut(el); });
        return;
      }
    },
    _tuneStepShut(el) {
      const box = el.parentElement, at = box && box.dataset.step ? this._tuneStepAt(box.dataset.step) : null;
      if (!at || !this._tuneOpen(at.k).delete(pathKey(at.path))) return;
      this._tuneDraw();
    },
    // ---- the function's panel: find a step or a value to pin, and drag what's pinned into order (0.37.0)
    _tuneFindHtml(c, ents, steps) {
      const S = this._tuneState(), q = String(S.findq || '').trim().toLowerCase();
      const field = `<div class="tfind"><ha-icon icon="mdi:magnify"></ha-icon><input class="tfindq" type="search" value="${esc(S.findq || '')}" placeholder="${T('tune_find_ph')}" aria-label="${T('tune_find_ph')}"></div>`;
      if (q.length < 2) return field;
      const hits = [];
      const add = (t, sig, text, byName) => { if (hits.length < FIND_MAX + 1 && (text.toLowerCase().includes(q) || (byName && t.name.toLowerCase().includes(q)))) hits.push({ t, sig, text }); };
      steps.forEach(({ t, r }) => { if (!t.ro) add(t, r.sig, this._tuneSentence(r), true); });
      ents.forEach(({ t, x }) => { if (!t.ro && x.f.sig) add(t, x.f.sig, this._tuneSay(t, x), false); });
      const rows = hits.slice(0, FIND_MAX).map((h) => {
        const on = this._tunePinned(c.label, h.t.key, h.sig);
        return row({ key: 'f|' + h.t.key + '|' + h.sig, title: esc(h.text), sub: esc(h.t.name), actions: [btn({ kind: 'text', act: 'tune-pin', icon: on ? 'mdi:pin' : 'mdi:pin-outline', data: { k: h.t.key, sig: h.sig }, text: on ? T('tune_unpin') : T('tune_find_pin') })] });
      });
      return field + (rows.length ? `<div class="tcrows tfound">${rows.join('')}</div>${hits.length > FIND_MAX ? `<p class="muted">${T('tune_find_more')}</p>` : ''}` : `<p class="muted tfound">${T('tune_find_none')}</p>`);
    },
    _tuneGrip(p, what) { return `<button class="tgrip" type="button" data-k="${esc(p.k)}" data-sig="${esc(p.sig)}" aria-label="${esc(T('tune_drag', { what }))}" title="${esc(T('tune_drag_t'))}"><ha-icon icon="mdi:drag-vertical"></ha-icon></button>`; },
    _tuneDragOn() {
      this._$.drawer.querySelectorAll('.tune .tgrip').forEach((g) => { if (g._fbDrag) return; g._fbDrag = true; g.addEventListener('pointerdown', (e) => this._tuneDragStart(e, g)); });
    },
    _tuneDragStart(e, g) {
      // what's pinned in the function's panel among itself; a step among the steps of its own list
      const host = g.closest('[data-pin], [data-drag]'), grp = host && host.dataset.drag;
      if (e.button || !host) return;
      e.preventDefault();
      const all = () => [...this._$.drawer.querySelectorAll(grp ? '.tune [data-drag]' : '.tune [data-pin]')].filter((x) => !grp || x.dataset.drag === grp), clear = () => all().forEach((x) => x.classList.remove('tdropa', 'tdropb'));
      let over = null, after = false;
      const move = (ev) => {
        clear();
        over = all().find((x) => { const r = x.getBoundingClientRect(); return x !== host && ev.clientY >= r.top && ev.clientY <= r.bottom; }) || null;
        if (!over) return;
        const r = over.getBoundingClientRect();
        after = ev.clientY > r.top + r.height / 2;
        over.classList.add(after ? 'tdropa' : 'tdropb');
      };
      const end = (ev) => {
        ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => g.removeEventListener(n, i ? end : move));
        host.classList.remove('tdrag'); clear();
        if (!over || ev.type !== 'pointerup') return;
        if (grp) this._tuneStepDrop(grp, +host.dataset.di, +over.dataset.di, after);
        else this._tunePinDrop(host.dataset.pin, over.dataset.pin, after);
      };
      try { g.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that's gone: the drag ends at once */ }
      host.classList.add('tdrag');
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    },
    // a step let go before or after another of its list: moved there in the unsaved changes (places change, so open
    // editors and values added for this visit are let go, as for the menu's Move up and Move down)
    _tuneStepDrop(grp, from, over, after) {
      const at = grp.indexOf('|'), t = this._tuneItemOf(grp.slice(0, at)), list = JSON.parse(grp.slice(at + 1));
      if (!t || t.ro) return;
      let to = over + (after ? 1 : 0);
      if (from < to) to--;
      const next = stepMoveTo(t.draft, t.base, list.concat(from), to);
      if (!next) return;
      t.draft = next;
      this._tuneOpen(t.key).clear(); this._tuneExtra(t.key).clear();
      this._tuneDraw();
    },
    // one pinned thing put before or after another (taking its group): one layout step
    _tunePinDrop(from, to, after) {
      const is = (id) => (p) => p.k + '|' + p.sig === id;
      this._tunePanelEdit(T('tune_order_step'), (pins) => {
        const i = pins.findIndex(is(from));
        if (i < 0) return false;
        const [p] = pins.splice(i, 1), j = pins.findIndex(is(to));
        if (j < 0) return false;
        if (pins[j].g) p.g = pins[j].g; else delete p.g;
        pins.splice(j + (after ? 1 : 0), 0, p);
        return true;
      }, { sel: '.tgrip', is: (b) => b.dataset.k + '|' + b.dataset.sig === from });
    },
    // what a step's menu holds: the step switched off or on, a template explained, something missing replaced, a value
    // made a setting (Full manager) or fixed again
    _tuneStepItems(t, r, label, bad) {
      const k = t.key, items = [], shows = this._tuneShows(t, label), full = this._full() && !t.ro, sp = { k, p: pathKey(r.path) };
      if (!t.ro && label !== null) items.push({ act: 'tune-st-open', data: sp, icon: 'mdi:pencil-outline', text: T('tune_step_edit') });
      if (r.toggle && !t.ro) items.push({ act: 'tune-on', data: { k, p: pathKey(r.path) }, icon: r.on ? 'mdi:toggle-switch-off-outline' : 'mdi:toggle-switch-outline', text: r.on ? T('tune_sw_off') : T('tune_sw_on') });
      r.tpls.forEach((x) => items.push({ act: 'tune-tpl', data: { k, p: pathKey(x.path) }, icon: 'mdi:code-braces', text: T('tune_explain', { what: this._tuneWord(x.key) }) }));
      (bad || []).forEach((e) => items.push({ act: 'tune-rep', data: { ref: e }, icon: 'mdi:swap-horizontal-bold', text: T('tune_replace', { name: this._boxName(e) }) }));
      r.fields.forEach((f) => {
        const data = { k, p: pathKey(f.path) }, what = this._tuneLabel(t, f);
        if (f.kind === 'setting') { if (!t.ro) items.push({ act: 'tune-unset', data, icon: 'mdi:knob', text: T('set_unset_what', { what }), disabled: !this._full() }); }
        else if (full && settingPlan(f) && shows({ f, r })) items.push({ act: 'tune-mkset', data, icon: 'mdi:knob', text: T('mk_btn_t', { what }) });
      });
      if (!t.ro && label !== null) {
        items.push({ sep: true });
        if (stepCanMove(t.draft, r.path, -1)) items.push({ act: 'tune-st-up', data: sp, icon: 'mdi:arrow-up', text: T('tune_st_up') });
        if (stepCanMove(t.draft, r.path, 1)) items.push({ act: 'tune-st-down', data: sp, icon: 'mdi:arrow-down', text: T('tune_st_down') });
        items.push({ act: 'tune-st-dup', data: sp, icon: 'mdi:content-duplicate', text: T('tune_st_dup') }, { act: 'tune-st-del', data: sp, icon: 'mdi:delete-outline', text: T('tune_st_del') });
      }
      return items;
    },
    _tuneStepMenu(el) {
      const c = this._tune.cur, t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null, r = m && m.rows.find((x) => pathKey(x.path) === el.dataset.p);
      if (!r) return;
      const broken = new Set(((this._model && this._model.problems) || []).filter((p) => BROKEN.has(p.kind)).map((p) => p.ref));
      this._menu(el, this._tuneStepItems(t, r, c.label, this._tuneEnts(r.node).filter((k) => broken.has(k))), this._tuneSentence(r));
    },
    // Add a value not listed: what the component has that Tune doesn't offer by itself (the state a trigger waits for,
    // a message's text, its name, description and run mode), each put where it belongs for this visit; pin it to keep it
    _tuneAddMenu(el) {
      const c = this._tune.cur, t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null;
      if (!m) return;
      const shows = this._tuneShows(t, c.label);
      const low = (w) => w.charAt(0).toLowerCase() + w.slice(1);
      const item = (x) => ({ act: 'tune-add-val', data: { k: t.key, p: pathKey(x.f.path) }, text: x.r ? T('tune_add_in', { what: ADD_WORDS[x.f.key] ? ADD_WORDS[x.f.key]() : low(this._tuneLabel(t, x.f)), step: x.ctx }) : this._tuneLabel(t, x.f) });
      const hid = m.fields.filter((x) => !shows(x)), steps = hid.filter((x) => x.r).map(item), sets = hid.filter((x) => !x.r).map(item);
      if (hid.length) this._menu(el, steps.concat(steps.length && sets.length ? [{ sep: true }] : [], sets), T('tune_add_val'));
    },
    _tuneAddVal(el) {
      const k = el.dataset.k, p = el.dataset.p;
      this._closeMenu();
      this._tuneExtra(k).add(p);
      this._tuneDraw();
      const at = [...this._$.drawer.querySelectorAll('.tune [data-fp]')].find((x) => x.dataset.fp === k + '|' + p), i = at && at.querySelector('input, select, textarea');
      if (i) i.focus();
    },
    // a value's control by itself, for its place in a sentence: in the form its value has, its unit after it
    _tuneKnob(t, f, r, o = {}) {
      const pk = pathKey(f.path), v = tuneGet(t.draft, f.path), name = this._tuneLabel(t, f), word = esc(r ? `${name}: ${this._tuneSentence(r)}` : name);
      if (f.kind === 'setting') return this._tuneSetKnob(t, f, word, o);
      const dis = o.off ? ' disabled' : '', lk = o.link ? ` data-link="${esc(o.link)}"` : '', ed = this._tuneEdited(t, f) ? ' ed' : '';
      const attrs = `data-k="${esc(t.key)}" data-p="${esc(pk)}"${lk}${dis}`;
      const wrap = (cls, ctl, extra = '') => `<span class="tk ${cls}${ed}" data-fp="${esc(t.key + '|' + pk)}"${extra}>${ctl}</span>`;
      if (f.kind === 'duration') { const c = this._tuneDurCtl(v, attrs, name, word); return wrap(c.cls, c.html, ` role="group" aria-label="${word}"`); }
      if (f.kind === 'number') {
        const unit = this._tuneUnitOf(f, r);
        return wrap('tnumk', `<input type="number" step="any" inputmode="decimal" class="tnum" ${attrs} value="${esc(v == null ? '' : v)}" aria-label="${word}">${unit ? `<span class="tu">${esc(unit)}</span>` : ''}`);
      }
      if (f.kind === 'time') {
        // to the minute unless it's set to the second
        const hm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(v)), sec = !!hm && !!hm[3] && hm[3] !== '00';
        return wrap('ttimek', `<input type="time"${sec ? ' step="1"' : ''} ${attrs} value="${hm ? esc(`${hm[1].padStart(2, '0')}:${hm[2]}${sec ? ':' + hm[3] : ''}`) : ''}" aria-label="${word}">`);
      }
      const s = v == null ? '' : String(v);
      return wrap('ttextk', `<input class="ttxt" size="${Math.min(22, Math.max(3, s.length + 1))}" ${attrs} value="${esc(s)}" aria-label="${word}">`);
    },
    // a duration's control: one number and its unit when it has that form (3 min), else hours, minutes and seconds
    _tuneDurCtl(v, attrs, name, word) {
      const secs = durSecs(v) || 0, one = durOne(secs);
      if (one) {
        const units = [['s', T('tune_u_s'), T('tune_un_s')], ['m', T('tune_u_min'), T('tune_un_min')], ['h', T('tune_u_h'), T('tune_un_h')]];
        return { cls: 'tdur tdone', html: `<input type="number" min="0" step="any" inputmode="decimal" class="tdin" data-u="n" ${attrs} value="${one.n}" aria-label="${word}">`
          + `<select class="tdun" data-u="unit" ${attrs} aria-label="${esc(T('tune_unit_aria', { what: name }))}">${units.map(([u, w, full]) => `<option value="${u}" aria-label="${esc(full)}"${u === one.u ? ' selected' : ''}>${w}</option>`).join('')}</select>` };
      }
      const p = durParts(secs);
      const box = (u, n, w) => `<input type="number" min="0" inputmode="numeric" class="tdin" data-u="${u}" ${attrs} value="${n}" aria-label="${esc(T('tune_dur_aria', { what: name, unit: w }))}"><span class="tu" aria-hidden="true">${w}</span>`;
      return { cls: 'tdur', html: `<span class="tdc">${box('h', p.h, T('tune_u_h'))}${box('m', p.m, T('tune_u_min'))}${box('s', p.s, T('tune_u_s'))}</span>` };
    },
    // a setting in a sentence: the helper's own value, changed live when let go (Full manager), said Live with the
    // helper's name; Make it fixed again is in the step's menu
    _tuneSetKnob(t, f, word, o = {}) {
      const set = f.set, st = this._hass.states[set.eid], a = (st && st.attributes) || {};
      // (in a version tab it's shown, not changed: the tab is a version, the helper is today's)
      const can = this._full() && t.ro !== 'version' && !!st && !['unavailable', 'unknown'].includes(st.state);
      const dis = can ? '' : ' disabled';
      const data = `data-eid="${esc(set.eid)}" data-k="${esc(t.key)}" data-p="${esc(pathKey(f.path))}"${o.link ? ` data-link="${esc(o.link)}"` : ''}`;
      let ctl;
      if (set.dom === 'input_datetime') ctl = `<input type="time" step="1" class="tlive" ${data} value="${esc(st ? st.state : '')}" aria-label="${word}"${dis}>`;
      else {
        const lim = ['min', 'max', 'step'].map((k) => (a[k] != null ? ` ${k}="${esc(a[k])}"` : '')).join('');
        ctl = `<input type="number" class="tlive tnum" ${data}${lim} value="${esc(st && Number.isFinite(+st.state) ? +st.state : '')}" aria-label="${word}"${dis}>${a.unit_of_measurement ? `<span class="tu">${esc(a.unit_of_measurement)}</span>` : ''}`;
      }
      const why = !st ? T('set_missing') : t.ro === 'version' ? '' : !can && this._full() ? T('set_unavail') : !this._full() ? T('set_why_full') : '';
      return `<span class="tk tset" data-fp="${esc(t.key + '|' + pathKey(f.path))}">${ctl}${tag(T('set_live'), 'blue')}<span class="tctx">${esc(T('set_reads', { name: a.friendly_name || set.eid }))}${why ? ' · ' + why : ''}</span></span>`;
    },
    // a value in the function's Tune: a step's value as its sentence with that one control, any other as a labelled
    // field; with the name its pin was given and where it is, when that isn't the heading above it
    _tuneValHtml(t, x, o) {
      const pin = t.ro ? '' : this._tunePinBtn(t, x.f, o.label, x.r ? `${this._tuneLabel(t, x.f)}: ${x.ctx}` : this._tuneLabel(t, x.f));
      if (!x.r) return this._tuneField(t, x.f, !!t.ro || x.off, o.ctx || '', o.name || '', '', pin);
      const head = o.name || o.ctx ? `<div class="tvh">${o.name ? `<span class="fbl">${esc(o.name)}</span>` : ''}${o.ctx ? `<span class="tctx">${esc(o.ctx)}</span>` : ''}</div>` : '';
      return `<div class="tvc" data-key="${esc('v|' + t.key + '|' + pathKey(x.f.path))}">${head}${this._tuneLineHtml(t, x.r, { shown: (f) => f === x.f, off: !!t.ro, pins: !t.ro, pin: 'values', label: o.label })}</div>`;
    },
    // a component's main values for the function's Tune: a step's numbers and times, the likeliest first (lib/tune.js
    // tuneMain); a blueprint's first inputs; a timer's duration, a counter's start
    _tuneMainOf(t, m) {
      if (t.kind === 'helper') return m.fields.filter((x) => ['duration', 'initial'].includes(x.f.key));
      if (t.bp) return m.fields.filter((x) => !x.set).slice(0, TUNE_MAIN);
      const byF = new Map(m.fields.map((x) => [x.f, x]));
      return tuneMain(m.rows, TUNE_MAIN).map((y) => byF.get(y.f)).filter(Boolean);
    },
    _tuneNotes(t, named) {
      const n = [], who = named ? `${esc(t.name)}: ` : '';
      if (t.ro === 'yaml') n.push(`<p class="tnote">${who}${T('tune_ro_yaml')}</p>`);
      if (t.ro === 'version') n.push(`<p class="tnote">${who}${T('tune_ro_version')}</p>`);
      if (t.stale) n.push(`<p class="tnote twarn">${who}${T('tune_stale')}</p>`);
      if (named) return n.join('');
      if (t.bp) n.push(`<p class="tnote">${T('tune_bp_note', { name: esc((t.meta && t.meta.name) || (t.draft.use_blueprint || {}).path || '') })}</p>`);
      return n.join('');
    },
    // every pinned value the open items have, by 'key|sig': { t, x } (x: the model's field entry)
    _tuneFnEntries(c) {
      const out = new Map();
      c.items.forEach((t) => {
        if (!t.base) return;
        const m = this._tuneModel(t), byF = new Map(m.fields.map((x) => [x.f, x]));
        pinIndex(m.fields.map((x) => x.f)).forEach((f, sig) => out.set(t.key + '|' + sig, { t, x: byF.get(f) }));
      });
      return out;
    },
    // a value's place said under it in the function's panel: its component, and its step (or Settings)
    // ... and the steps that can be pinned whole (0.37.0): key | step identity -> { t, r }
    _tuneFnSteps(c) {
      const out = new Map();
      c.items.forEach((t) => { if (!t.base || t.kind === 'helper') return; const n = this._tuneStepSigs(t); this._tuneModel(t).rows.forEach((r) => { if (r.sig && n.get(r.sig) === 1) out.set(t.key + '|' + r.sig, { t, r }); }); });
      return out;
    },
    // a pinned step in the function's panel: its line (its values in place), or Home Assistant's editor when it's open
    _tuneModHtml(t, at, o) {
      // (the step as this reading of the model has it: its values are told apart by which object they are)
      const m = this._tuneModel(t), r = m.rows.find((x) => pathKey(x.path) === pathKey(at.path)) || at;
      const open = !t.ro && this._tuneOpen(t.key).has(pathKey(r.path));
      const byF = new Map(m.fields.map((x) => [x.f, x])), shows = this._tuneShows(t, o.label);
      const body = open ? this._tuneStepHtml(t, r) : this._tuneLineHtml(t, r, { shown: (f) => shows(byF.get(f)), off: !!t.ro, pins: !t.ro, pin: 'step', steps: !t.ro, label: o.label });
      const head = o.name || o.ctx ? `<div class="tvh">${o.name ? `<span class="fbl">${esc(o.name)}</span>` : ''}${o.ctx ? `<span class="tctx">${esc(o.ctx)}</span>` : ''}</div>` : '';
      return `<div class="tvc tmod" data-key="${esc('m|' + t.key + '|' + r.sig)}">${head}${body}</div>`;
    },
    _tuneFnCtx(t, x) { return `${t.name} · ${x.ctx || (x.set && t.kind !== 'helper' ? T('tune_s_settings') : this._tuneLabel(t, x.f))}`; },
    // the function's control panel (0.37.0: never empty): presets and what's pinned, in its groups (or a heading per
    // component), each value once (a linked set as one control, where its first pin is); then, from each part with
    // nothing pinned, its main values, each with a pin and the way to the rest
    _tuneDrawFn() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer, pins = this._tunePins(c.label);
      if (S.cfg) { this._tuneDrawFnCfg(); return; }
      const byKey = new Map(c.items.map((t) => [t.key, t])), ents = this._tuneFnEntries(c), steps = this._tuneFnSteps(c), sets = linkSets(pins), done = new Set();
      const unpin = (p) => btn({ kind: 'text', act: 'tune-pin', data: { k: p.k, sig: p.sig }, text: T('tune_unpin') });
      const buckets = panelBuckets(pins, this._tunePanel(c.label).groups);
      const secs = buckets.map((b) => {
        const parts = [];
        b.pins.forEach((p) => {
          if (p.link && sets.has(p.link)) {
            if (done.has(p.link)) return;
            done.add(p.link);
            const h = this._tuneLinkHtml(p.link, sets.get(p.link), ents);
            parts.push(h.startsWith('<div class="tlink') ? { v: h } : h);
            return;
          }
          const e = ents.get(p.k + '|' + p.sig), st = e ? null : steps.get(p.k + '|' + p.sig);
          const wrap = (html, what) => (pins.length > 1 ? `<div class="tpinw" data-key="${esc('w|' + p.k + '|' + p.sig)}" data-pin="${esc(p.k + '|' + p.sig)}">${this._tuneGrip(p, what)}${html}</div>` : html);
          if (st) { parts.push({ v: wrap(this._tuneModHtml(st.t, st.r, { label: c.label, name: p.name || '', ctx: b.k ? '' : st.t.name }), p.name || this._tuneSentence(st.r)) }); return; }
          if (!e) { parts.push(row({ key: 'g|' + p.k + '|' + p.sig, title: byKey.has(p.k) ? T('tune_pin_gone') : esc(T('tune_pin_off_board_v', { name: this._boxName(p.k) })), actions: [unpin(p)] })); return; }
          const ctx = e.x.r ? (b.k ? '' : e.t.name) : b.k ? (e.x.set && e.t.kind !== 'helper' ? T('tune_s_settings') : '') : this._tuneFnCtx(e.t, e.x);
          parts.push({ v: wrap(this._tuneValHtml(e.t, e.x, { label: c.label, name: p.name || '', ctx }), p.name || this._tuneSay(e.t, e.x)) });
        });
        // values next to each other share one list
        const html = parts.reduce((o, x) => { if (typeof x === 'string') o.push(x); else if (Array.isArray(o[o.length - 1])) o[o.length - 1].push(x.v); else o.push([x.v]); return o; }, [])
          .map((x) => (Array.isArray(x) ? `<div class="tvals">${x.join('')}</div>` : x)).join('');
        // a part whose values are all shown elsewhere (in a linked control under another heading) has no heading of its own
        if (b.k && !parts.length) return '';
        if (b.k) {
          const t = byKey.get(b.k);
          const open = btn({ kind: 'text', act: 'tune-open', data: { k: b.k }, text: T('tune_open_all') });
          return `<section class="fbsec tfn" data-key="${esc(b.k)}"><div class="tsech tfnh"><h4>${esc(t ? t.name : this._boxName(b.k))}</h4>${t ? open : ''}</div>${t ? this._tuneNotes(t) : ''}${html}</section>`;
        }
        const head = b.other ? T('tune_g_other') : esc(b.name || T('tune_g_unnamed'));
        return `<section class="fbsec tfn tgrpd" data-key="${esc('g|' + b.id)}"><div class="tsech"><h4>${head}</h4></div>${html}</section>`;
      }).filter(Boolean);
      // from each part with nothing pinned: its main values (a step's share its line)
      const mine = new Set(pins.map((p) => p.k));
      // (0.37.0) ... which are the board's guesses, out of the function's context: they can be hidden (per person, per
      // function), leaving only what was pinned
      const sug = this._flt(c.label).tunesug;
      const restAll = c.items.filter((t) => t.base && !mine.has(t.key) && t.ro !== 'yaml').map((t) => {
        const main = this._tuneMainOf(t, this._tuneModel(t)), rows = [], seen = new Set();
        if (!main.length) return '';
        main.forEach((x) => {
          if (!x.r) { rows.push(this._tuneField(t, x.f, !!t.ro, '', '', '', t.ro ? '' : this._tunePinBtn(t, x.f, c.label, this._tuneLabel(t, x.f)))); return; }
          if (seen.has(x.r)) return;
          seen.add(x.r);
          const here = new Set(main.filter((y) => y.r === x.r).map((y) => y.f));
          rows.push(this._tuneLineHtml(t, x.r, { shown: (f) => here.has(f), off: !!t.ro, pins: !t.ro, label: c.label }));
        });
        const open = btn({ kind: 'text', act: 'tune-open', data: { k: t.key }, text: T('tune_open_all') });
        return `<section class="fbsec tfn tpart" data-key="${esc('part|' + t.key)}"><div class="tsech tfnh"><h4>${esc(t.name)}</h4>${open}</div><div class="tvals">${rows.join('')}</div></section>`;
      }).filter(Boolean);
      // with groups, what can't be saved is said once at the top, by name
      const notes = buckets.some((b) => b.k) ? '' : c.items.filter((t) => mine.has(t.key)).map((t) => this._tuneNotes(t, true)).join('');
      const cfg = btn({ kind: 'text', act: 'tune-cfg', icon: 'mdi:tune-variant', text: T('tune_cfg'), title: T('tune_fn_cfg_t') });
      const rest = sug ? restAll : [];
      const sugBtn = btn({ kind: 'text', act: 'tune-sug', icon: sug ? 'mdi:eye-off-outline' : 'mdi:eye-outline', text: sug ? T('tune_sug_hide') : T('tune_sug_show'), title: T('tune_sug_t') }).replace('<button ', `<button aria-pressed="${!sug}" `);
      const sugHead = restAll.length ? `<div class="tsech tsugh"><h3 class="tsup">${!sug ? P('tune_sug_hidden', restAll.length) : secs.length ? T('tune_fn_parts') : T('tune_sug_all')}</h3>${sugBtn}</div>` : '';
      const body = secs.length || restAll.length
        ? (secs.length && restAll.length ? `<h3 class="tsup">${T('tune_fn_yours')}</h3>` : '') + secs.join('') + sugHead + rest.join('')
        : `<p class="muted">${T('tune_fn_none')}</p>`;
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(this._fnName(c.label))}</span>${helpBtn('edit#the-functions-edit', T('tune_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspFnBarHtml('tune')
        + `<div class="tune"><div class="tsech tfnlead"><p class="tlead">${!sug ? (pins.length ? T('tune_fn_lead_hid') : T('tune_fn_lead_none_hid')) : pins.length ? T('tune_fn_lead') : T('tune_fn_lead_none')}</p>${cfg}</div>${this._tuneFindHtml(c, ents, steps)}${pins.length ? this._tunePresetsHtml(c, ents) : ''}${notes}${body}</div><footer class="dft tfoot"></footer>`);
      this._tuneFoot();
      this._tuneMount();
      this._tuneDragOn();
      if (S.pname) { const i = d.querySelector('.tprename'); if (i && this.shadowRoot.activeElement !== i) i.focus(); }
    },
    // a linked value: one control (on its first place's value) setting every place, the places listed under it, and Out
    // of step with Make them the same when their values differ
    _tuneLinkHtml(id, ps, ents) {
      const mem = ps.map((p) => ({ p, e: ents.get(p.k + '|' + p.sig) })).filter((m) => m.e);
      if (!mem.length) return row({ key: 'link|' + id, title: T('tune_pin_gone'), actions: [btn({ kind: 'text', act: 'tune-unlink', data: { link: id }, text: T('tune_unlink') })] });
      const first = mem[0], f0 = first.e.x.f, kind = tuneKindOf(f0);
      const vals = mem.map(({ e }) => { const v = tuneGet(e.t.draft, e.x.f.path); return v === undefined ? e.x.f.dflt : v; });
      const same = vals.every((v) => tuneSame(kind, v, vals[0])), ro = mem.every(({ e }) => e.t.ro);
      const name = first.p.name || this._tuneLabel(first.e.t, f0);
      const ctl = this._tuneField(first.e.t, f0, ro, P('tune_link_n', mem.length), name, id);
      const places = mem.map(({ p, e }, i) => `<li data-key="${esc(p.k + '|' + p.sig)}"><span>${esc(this._tuneFnCtx(e.t, e.x))}</span>${same ? '' : `<span class="tlv">${esc(this._tuneVal(e.x.f, vals[i]))}</span>`}</li>`).join('');
      const off = same ? '' : `<div class="tlinkoff">${tag(T('tune_out_of_step'), 'amber')}${btn({ kind: 'text', act: 'tune-link-same', data: { link: id }, text: T('tune_link_same', { v: this._tuneVal(f0, vals[0]) }), disabled: ro })}</div>`;
      return `<div class="tlink${same ? '' : ' oos'}" data-key="${esc('link|' + id)}">${ctl}<ul class="tlinks" aria-label="${esc(T('tune_link_places', { what: name }))}">${places}</ul>${off}</div>`;
    },
    _tuneLinkMembers(link) {
      const c = this._tune.cur, ents = this._tuneFnEntries(c);
      return (linkSets(this._tunePins(c.label)).get(link) || []).map((p) => ents.get(p.k + '|' + p.sig)).filter(Boolean);
    },
    // one value set in every place it's linked to, each written in its own form
    _tuneLinkSet(link, kind, v) {
      const norm = tuneNorm(kind, v);
      this._tuneLinkMembers(link).forEach(({ t, x }) => {
        if (t.ro) return;
        t.draft = tunePut(t.draft, t.base, x.f.path, tuneLike(kind, norm, tuneGet(t.base, x.f.path)), x.f.dflt);
      });
      this._tuneDraw();
    },
    _tuneLinkSame(el) {
      const mem = this._tuneLinkMembers(el.dataset.link);
      if (!mem.length) return;
      const { t, x } = mem[0], v = tuneGet(t.draft, x.f.path);
      this._tuneLinkSet(el.dataset.link, tuneKindOf(x.f), v === undefined ? x.f.dflt : v);
    },
    // ---- presets
    _tuneValueOf(ents) {
      return (k, sig) => {
        const e = ents.get(k + '|' + sig), kind = e && tuneKindOf(e.x.f);
        if (!kind) return null;
        const v = tuneGet(e.t.draft, e.x.f.path);
        return { kind, v: v === undefined ? e.x.f.dflt : v };
      };
    },
    // the values a preset keeps: every pinned value that has a kind, as it's shown now
    _tunePresetVals(c) {
      const vo = this._tuneValueOf(this._tuneFnEntries(c));
      return this._tunePins(c.label).map((p) => { const now = vo(p.k, p.sig); return now && now.v !== undefined ? { k: p.k, sig: p.sig, v: tuneNorm(now.kind, now.v) } : null; }).filter(Boolean);
    },
    _tunePresetsHtml(c, ents) {
      const S = this._tuneState(), ps = this._tunePanel(c.label).presets || [], vo = this._tuneValueOf(ents);
      const chips = ps.map((p) => {
        const on = presetMatch(p, vo);
        return btn({ kind: 'secondary', act: 'tune-pre', cls: 'tpre' + (on ? ' on' : ''), data: { id: p.id }, icon: on ? 'mdi:check-circle' : 'mdi:playlist-check', text: p.name || T('tune_pre_unnamed'), title: on ? T('tune_pre_on_t') : T('tune_pre_t') })
          .replace('<button ', `<button aria-haspopup="menu" aria-describedby="${on ? 'tpreon' : ''}" `).replace(' aria-describedby=""', '');
      }).join('');
      const can = this._tunePresetVals(c).length > 0;
      const naming = S.pname
        ? `<span class="tprenm"><input class="tprename" maxlength="60" value="${esc(S.pname.name || '')}" placeholder="${esc(T('tune_pre_ph'))}" aria-label="${esc(T('tune_pre_name'))}">${btn({ kind: 'text', act: 'tune-pre-ok', text: T('save') })}${btn({ kind: 'text', act: 'tune-pre-cancel', text: T('cancel') })}</span>`
        : btn({ kind: 'text', act: 'tune-pre-new', icon: 'mdi:plus', text: T('tune_pre_new'), disabled: !can });
      return `<section class="fbsec tpres" data-key="presets"><div class="tsech"><h4>${T('tune_presets')}</h4></div>`
        + `<div class="tprow">${chips}${naming}</div><span class="srt" id="tpreon">${T('tune_pre_on_t')}</span>${ps.length ? '' : `<p class="tsub">${T('tune_pre_lead')}</p>`}</section>`;
    },
    _tunePresetNew() { this._tune.pname = { id: '', name: '' }; this._tuneDraw(); },
    _tunePresetCancel() { this._tune.pname = null; this._tuneDraw(); const b = this._$.drawer.querySelector('[data-act="tune-pre-new"]'); if (b) b.focus(); },
    // Save in the naming field: a new preset of the values shown now, or a preset renamed
    _tunePresetOk() {
      const S = this._tuneState(), c = S.cur, i = this._$.drawer.querySelector('.tprename'), name = i ? i.value.trim().slice(0, 60) : '';
      if (!c || !S.pname) return;
      if (!name) { if (i) i.focus(); return; }
      const id = S.pname.id || uid();
      const vals = S.pname.id ? null : this._tunePresetVals(c);
      S.pname = null;
      this._tunePanelEdit(vals ? T('tune_pre_step_new', { name }) : T('tune_pre_step_rename', { name }), (pins, pn) => {
        if (vals) { pn.presets.push({ id, name, vals }); return; }
        const p = pn.presets.find((x) => x.id === id);
        if (!p) return false;
        p.name = name;
      }, { sel: '[data-act="tune-pre"]', is: (b) => b.dataset.id === id });
    },
    _tunePresetMenu(el) {
      const c = this._tune.cur, p = (this._tunePanel(c && c.label).presets || []).find((x) => x.id === el.dataset.id);
      if (!p) return;
      const data = { id: p.id };
      this._menu(el, [
        { act: 'tune-pre-apply', data, icon: 'mdi:check', text: T('tune_pre_apply') },
        { act: 'tune-pre-update', data, icon: 'mdi:content-save-outline', text: T('tune_pre_update') },
        { act: 'tune-pre-rename', data, icon: 'mdi:pencil-outline', text: T('tune_pre_rename') },
        { sep: true },
        { act: 'tune-pre-del', data, icon: 'mdi:delete-outline', text: T('tune_pre_del') },
      ], p.name || T('tune_pre_unnamed'));
    },
    // Apply: the preset's values into the unsaved changes (each written in its place's own form); what's not pinned any
    // more, or can't be saved here, is left as it is and said
    _tunePresetApply(id) {
      const S = this._tuneState(), c = S.cur, p = c && (this._tunePanel(c.label).presets || []).find((x) => x.id === id);
      this._closeMenu();
      if (!p) return;
      const ents = this._tuneFnEntries(c);
      let left = 0;
      p.vals.forEach((x) => {
        const e = ents.get(x.k + '|' + x.sig), kind = e && tuneKindOf(e.x.f);
        if (!kind || e.t.ro) { left++; return; }
        e.t.draft = tunePut(e.t.draft, e.t.base, e.x.f.path, tuneLike(kind, x.v, tuneGet(e.t.base, e.x.f.path)), e.x.f.dflt);
      });
      S.preset = id;
      S.review = c.items.some((t) => this._tuneDirty(t));
      this._tuneDraw();
      this._toast(left ? T('tune_pre_applied_left', { name: p.name, n: left }) : T('tune_pre_applied', { name: p.name }));
      const to = this._$.drawer.querySelector(S.review ? '.tfoot [data-act="tune-save"]' : `[data-act="tune-pre"][data-id="${CSS.escape(id)}"]`);
      if (to && !to.disabled) to.focus();
    },
    _tunePresetUpdate(id) {
      const c = this._tune.cur, vals = c && this._tunePresetVals(c);
      this._closeMenu();
      if (!vals || !vals.length) return;
      const p = (this._tunePanel(c.label).presets || []).find((x) => x.id === id);
      this._tunePanelEdit(T('tune_pre_step_update', { name: p ? p.name : '' }), (pins, pn) => {
        const q = pn.presets.find((x) => x.id === id);
        if (!q) return false;
        q.vals = vals;
      }, { sel: '[data-act="tune-pre"]', is: (b) => b.dataset.id === id });
      this._toast(T('tune_pre_updated', { name: p ? p.name : '' }));
    },
    _tunePresetRename(id) {
      const c = this._tune.cur, p = (this._tunePanel(c && c.label).presets || []).find((x) => x.id === id);
      this._closeMenu();
      if (!p) return;
      this._tune.pname = { id, name: p.name };
      this._tuneDraw();
    },
    _tunePresetDel(id) {
      const c = this._tune.cur, p = (this._tunePanel(c && c.label).presets || []).find((x) => x.id === id);
      this._closeMenu();
      if (!p) return;
      this._tunePanelEdit(T('tune_pre_step_del', { name: p.name }), (pins, pn) => { pn.presets = pn.presets.filter((x) => x.id !== id); }, { sel: '[data-act="tune-pre-new"]', is: () => true });
      this._toast(T('tune_pre_deleted', { name: p.name }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
    // ---- the function's Configure: its groups, then its values (order, name, group, link), then values to add
    _tuneDrawFnCfg() {
      const S = this._tuneState(), c = S.cur, d = this._$.drawer, pins = this._tunePins(c.label), groups = this._tunePanel(c.label).groups || [];
      const ents = this._tuneFnEntries(c), steps = this._tuneFnSteps(c), byKey = new Map(c.items.map((t) => [t.key, t])), sets = linkSets(pins);
      const grows = groups.map((g, i) => {
        const word = g.name || T('tune_g_unnamed');
        const data = { g: g.id };
        const up = btn({ kind: 'icon', act: 'tune-gup', icon: 'mdi:arrow-up', data, label: T('tune_up', { what: word }), disabled: i === 0 });
        const dn = btn({ kind: 'icon', act: 'tune-gdown', icon: 'mdi:arrow-down', data, label: T('tune_down', { what: word }), disabled: i === groups.length - 1 });
        const nm = `<input class="tgname" data-g="${esc(g.id)}" maxlength="60" value="${esc(g.name)}" placeholder="${esc(T('tune_g_unnamed'))}" aria-label="${esc(T('tune_g_name_aria', { n: i + 1 }))}">`;
        const n = pins.filter((p) => p.g === g.id).length;
        return row({ key: 'grp|' + g.id, lead: `<span class="tord">${up}${dn}</span>`, title: nm, sub: P('tune_g_count', n), actions: [btn({ kind: 'icon', act: 'tune-gdel', icon: 'mdi:delete-outline', data, label: T('tune_g_del', { what: word }) })] });
      });
      const secsHere = this._secFrames().filter((f) => (f.section.members || []).some((k) => pins.some((p) => p.k === k)));
      const gacts = btn({ kind: 'text', act: 'tune-gadd', icon: 'mdi:plus', text: T('tune_g_add') })
        + (secsHere.length ? btn({ kind: 'text', act: 'tune-gsec', icon: 'mdi:select-group', text: T('tune_g_secs'), title: T('tune_g_secs_t') }) : '');
      const gsec = section({ key: 'cg', title: T('tune_cfg_groups'), body: `${grows.length ? `<div class="tcrows">${grows.join('')}</div>` : `<p class="muted">${T('tune_g_none')}</p>`}<div class="tcacts">${gacts}</div>` });
      // the values, under their headings, in the panel's order
      const vrows = panelBuckets(pins, groups).map((b) => {
        const head = b.k ? esc((byKey.get(b.k) || {}).name || this._boxName(b.k)) : b.other ? T('tune_g_other') : esc(b.name || T('tune_g_unnamed'));
        const rows = b.pins.map((p, i) => {
          // a whole step pinned stands here as a value does (it has no kind to link by)
          const st = steps.get(p.k + '|' + p.sig), e = ents.get(p.k + '|' + p.sig) || (st ? { t: st.t, x: { r: st.r, f: null, ctx: this._tuneSentence(st.r) } } : null), data = { k: p.k, sig: p.sig };
          if (!e) return row({ key: 'p|' + p.k + '|' + p.sig, title: T('tune_pin_gone'), actions: [btn({ kind: 'text', act: 'tune-pin', data, text: T('tune_unpin') })] });
          const word = this._tuneSay(e.t, e.x);
          const up = btn({ kind: 'icon', act: 'tune-up', icon: 'mdi:arrow-up', data, label: T('tune_up', { what: word }), disabled: i === 0 });
          const dn = btn({ kind: 'icon', act: 'tune-down', icon: 'mdi:arrow-down', data, label: T('tune_down', { what: word }), disabled: i === b.pins.length - 1 });
          const nm = `<input class="tpname" data-k="${esc(p.k)}" data-sig="${esc(p.sig)}" value="${esc(p.name || '')}" placeholder="${esc(word)}" aria-label="${esc(T('tune_name_aria', { what: word }))}">`;
          const sel = (cls, label, opts, val) => `<label class="tpsel"><span>${label}</span><select class="${cls}" data-k="${esc(p.k)}" data-sig="${esc(p.sig)}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
          const gsel = groups.length ? sel('tpgrp', T('tune_g_of'), [['', T('tune_g_other')]].concat(groups.map((g) => [g.id, g.name || T('tune_g_unnamed')])), p.g && groups.some((g) => g.id === p.g) ? p.g : '') : '';
          // linked to: another pinned value of the same kind that can be saved (joining its link, if it has one)
          const kind = e.x.f ? tuneKindOf(e.x.f) : null, mine = p.link && sets.has(p.link) ? sets.get(p.link) : [];
          let lsel = '';
          if (kind && !e.t.ro) {
            const others = pins.filter((q) => q !== p && !mine.includes(q)).map((q) => ({ q, o: ents.get(q.k + '|' + q.sig) })).filter(({ o }) => o && !o.t.ro && tuneKindOf(o.x.f) === kind);
            const seen = new Set(), opts = [['', T('tune_link_none')]];
            if (mine.length) opts.push(['@', T('tune_link_with', { what: mine.filter((q) => q !== p).map((q) => { const o = ents.get(q.k + '|' + q.sig); return o ? (q.name || `${o.t.name} · ${this._tuneSay(o.t, o.x)}`) : ''; }).filter(Boolean).join(', ') })]);
            others.forEach(({ q, o }) => {
              if (q.link && sets.has(q.link)) { if (seen.has(q.link)) return; seen.add(q.link); }
              opts.push([q.k + '|' + q.sig, T('tune_link_to', { what: q.name || `${o.t.name} · ${this._tuneSay(o.t, o.x)}` })]);
            });
            if (opts.length > 1) lsel = sel('tplink', T('tune_link_of'), opts, mine.length ? '@' : '');
          }
          return row({ key: 'p|' + p.k + '|' + p.sig, lead: `<span class="tord">${up}${dn}</span>`, title: nm, sub: esc(e.x.r ? (b.k ? '' : e.t.name) : this._tuneFnCtx(e.t, e.x)) + (gsel || lsel ? `<span class="tpsels">${gsel}${lsel}</span>` : ''),
            actions: [btn({ kind: 'icon', act: 'tune-pin', icon: 'mdi:pin-off-outline', data, label: T('tune_unpin_t', { what: word }) })] });
        });
        return `<div class="tcgrp" data-key="${esc('b|' + b.id)}"><h5 class="tsubh">${head}</h5><div class="tcrows">${rows.join('')}</div></div>`;
      }).join('');
      const vsec = section({ key: 'cv', title: T('tune_cfg_pinned', { n: pins.length }), body: pins.length ? vrows : `<p class="muted">${T('tune_fn_none')}</p>` });
      // Add values: one of the function's components, then its values not pinned yet
      const nodes = this._model ? [...this._model.nodes.values()].filter((n) => this._canTune(n)) : [];
      const pick = `<label class="tpsel"><span>${T('tune_add_from')}</span><select class="tpadd"><option value="">${esc(T('tune_add_pick'))}</option>${nodes.map((n) => `<option value="${esc(n.key)}"${S.add === n.key ? ' selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>`;
      let free = '';
      const t = S.add && byKey.get(S.add);
      if (S.add && !t) free = `<p class="muted">${T('reading_configs')}</p>`;
      else if (t && !t.base) free = `<p class="muted">${T('tune_unreadable')}</p>`;
      else if (t) {
        const m = this._tuneModel(t), mine = new Set(pins.filter((p) => p.k === t.key).map((p) => p.sig));
        const avail = m.fields.filter((x) => !x.f.sig || !mine.has(x.f.sig));
        free = avail.length ? `<div class="tcrows">${avail.map((x) => row({ key: 'a|' + pathKey(x.f.path), title: esc(this._tuneSay(t, x)), sub: esc(x.set ? T('tune_s_settings') : '') + (x.f.sig ? '' : `${x.set ? ' · ' : ''}${T('tune_cfg_twins')}`),
          actions: x.f.sig ? [btn({ kind: 'text', act: 'tune-pin', icon: 'mdi:pin-outline', data: { k: t.key, sig: x.f.sig }, text: T('tune_pin') })] : [] })).join('')}</div>` : `<p class="muted">${T('tune_cfg_all')}</p>`;
      }
      const asec = section({ key: 'ca', title: T('tune_add_h'), body: pick + free });
      const reset = pins.length ? `<div class="dftl">${btn({ kind: 'text', act: 'tune-cfg-reset', icon: 'mdi:pin-off-outline', text: T('tune_cfg_reset') })}</div>` : '';
      this._put(d, `<div class="dhead">${btn({ kind: 'icon', act: 'tune-cfg-back', icon: 'mdi:arrow-left', label: T('tune_cfg_back') })}<span class="dtitle">${esc(T('tune_cfg_title', { name: this._fnName(c.label) }))}</span>${helpBtn('edit#arrange', T('tune_cfg'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune tcfg tfcfg"><p class="tlead">${T('tune_fn_cfg_lead')}</p>${gsec}${vsec}${asec}</div><footer class="dft tfoot"><div class="tfrow">${reset}<div class="dftr">${btn({ kind: 'primary', act: 'tune-cfg-back', text: T('tune_done') })}</div></div></footer>`);
    },
    // a component picked in Add values: read (once), then its values listed
    async _tuneAddPick(key) {
      const S = this._tuneState(), c = S.cur;
      if (!c) return;
      S.add = key || null;
      this._tuneDraw();
      const n = key && this._model && this._model.nodes.get(key);
      if (!n || c.items.some((t) => t.key === key)) return;
      const t = await this._tuneItem(n);
      if (S.cur !== c || c.items.some((x) => x.key === key)) return;
      c.items.push(t);
      if (S.add === key) this._tuneDraw();
    },
    _tuneGroupAdd() {
      const id = uid();
      this._tunePanelEdit(T('tune_g_step_add'), (pins, pn) => { pn.groups.push({ id, name: T('tune_g_new', { n: pn.groups.length + 1 }) }); }, { sel: '.tgname', is: (i) => i.dataset.g === id });
    },
    _tuneGroupName(el) {
      const id = el.dataset.g, name = el.value.trim().slice(0, 60), g = (this._tunePanel(this._tune.cur && this._tune.cur.label).groups || []).find((x) => x.id === id);
      if (!g || g.name === name) return;
      this._tunePanelEdit(T('tune_g_step_name'), (pins, pn) => { pn.groups.find((x) => x.id === id).name = name; }, null);
    },
    _tuneGroupMove(el, dir) {
      const id = el.dataset.g, act = el.dataset.act;
      this._tunePanelEdit(T('tune_g_step_move'), (pins, pn) => {
        const i = pn.groups.findIndex((g) => g.id === id), j = i + dir;
        if (i < 0 || j < 0 || j >= pn.groups.length) return false;
        [pn.groups[i], pn.groups[j]] = [pn.groups[j], pn.groups[i]];
      }, { sel: '[data-act="tune-gup"],[data-act="tune-gdown"]', is: (b) => b.dataset.g === id && !b.disabled && (b.dataset.act === act || !this._$.drawer.querySelector(`[data-act="${act}"][data-g="${CSS.escape(id)}"]:not(:disabled)`)) });
    },
    // a group deleted: its values go back under Other values (still pinned)
    _tuneGroupDel(el) {
      const id = el.dataset.g;
      this._tunePanelEdit(T('tune_g_step_del'), (pins, pn) => { pn.groups = pn.groups.filter((g) => g.id !== id); pins.forEach((p) => { if (p.g === id) delete p.g; }); }, { sel: '[data-act="tune-gadd"]', is: () => true });
    },
    // Group by sections: a group for each section the pinned values' components are in (named as it is), each value in it
    _tuneGroupSecs() {
      const secs = this._secFrames();
      this._tunePanelEdit(T('tune_g_step_secs'), (pins, pn) => {
        let any = false;
        secs.forEach((f) => {
          const mem = new Set(f.section.members || []), mine = pins.filter((p) => mem.has(p.k));
          if (!mine.length) return;
          let g = pn.groups.find((x) => x.sec === f.id) || pn.groups.find((x) => x.name === f.title);
          if (!g) { g = { id: uid(), name: String(f.title || '').slice(0, 60) }; pn.groups.push(g); }
          mine.forEach((p) => { p.g = g.id; });
          any = true;
        });
        pn.groups.forEach((g) => { delete g.sec; });
        return any ? undefined : false;
      }, { sel: '[data-act="tune-gsec"]', is: () => true });
    },
    // a value put in a group (a linked set moves together: one control, one place)
    _tunePinGroup(el) {
      const k = el.dataset.k, sig = el.dataset.sig, g = el.value;
      this._tunePanelEdit(T('tune_g_step_put'), (pins) => {
        const p = pins.find((x) => x.k === k && x.sig === sig);
        if (!p) return false;
        const set = p.link ? pins.filter((x) => x.link === p.link) : [p];
        set.forEach((x) => { if (g) x.g = g; else delete x.g; });
      }, { sel: '.tpgrp', is: (s) => s.dataset.k === k && s.dataset.sig === sig });
    },
    // a value linked to another (joining its link, or a new one) or let go
    _tunePinLink(el) {
      const k = el.dataset.k, sig = el.dataset.sig, to = el.value;
      if (to === '@') return;
      this._tunePanelEdit(to ? T('tune_link_step') : T('tune_unlink_step'), (pins) => {
        const p = pins.find((x) => x.k === k && x.sig === sig);
        if (!p) return false;
        if (!to) { delete p.link; return; }
        const at = to.indexOf('|'), q = pins.find((x) => x.k === to.slice(0, at) && x.sig === to.slice(at + 1));
        if (!q) return false;
        const id = q.link || p.link || uid();
        const old = p.link;
        q.link = id;
        p.link = id;
        if (old && old !== id) pins.forEach((x) => { if (x.link === old) x.link = id; });
        // one control, one place: the set takes the group of the value it joined
        pins.forEach((x) => { if (x.link === id) { if (q.g) x.g = q.g; else delete x.g; } });
      }, { sel: '.tplink', is: (s) => s.dataset.k === k && s.dataset.sig === sig });
    },
    _tuneUnlink(el) {
      const id = el.dataset.link;
      this._tunePanelEdit(T('tune_unlink_step'), (pins) => { pins.forEach((p) => { if (p.link === id) delete p.link; }); }, null);
    },
    // a step of What it does: switched on or off, in words, with Explain for its templates and Replace for what's gone
    // (its values are in the lists above: one control for each value)
    // one value: its label (a pin's own name if it has one) with the step it's in under it, and its control in the form
    // the value has; edited ones are marked
    // (link: a linked value's control, setting every place it's linked to)
    _tuneField(t, f, off, ctx, alias, link, pin = '') {
      const pk = pathKey(f.path), v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path);
      const ed = canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was) ? ' ed' : '';
      const dis = off ? ' disabled' : '', name = alias || this._tuneLabel(t, f), word = esc(name), lk = link ? ` data-link="${esc(link)}"` : '';
      const attrs = `data-k="${esc(t.key)}" data-p="${esc(pk)}"${lk}${dis}`, fp = `data-fp="${esc(t.key + '|' + pk)}"`;
      const lab = `<span class="tfl"><span class="fbl">${word}</span>${ctx ? `<span class="tctx">${esc(ctx)}</span>` : ''}</span>`;
      if (f.kind === 'setting') return this._tuneSetField(t, f, ctx, name, link);
      // Make this a setting (0.32.0): where Home Assistant can read the value from a helper, in Full manager
      const mk = !off && this._full() && settingPlan(f) ? btn({ kind: 'icon', act: 'tune-mkset', icon: 'mdi:knob', cls: 'tmkb', data: { k: t.key, p: pk, link }, label: T('mk_btn_t', { what: name }) }) : '';
      const tail = mk + pin, labp = pin ? `<span class="tflp">${lab}${pin}</span>` : lab;
      const fld = (cls, ctl, attrs = '') => `<div class="tfld ${cls}${ed}${mk ? ' tmkh' : ''}"${attrs} ${fp}>${lab}${tail ? `<span class="tctlw">${ctl}${tail}</span>` : ctl}</div>`;
      if (f.kind === 'duration') { const c = this._tuneDurCtl(v, attrs, name, word); return fld(c.cls, `<span class="tk">${c.html}</span>`, ` role="group" aria-label="${word}"`); }
      if (f.kind === 'mode' || f.kind === 'choice') {
        const opts = f.kind === 'mode' ? TUNE_MODES.map((m) => [m, MODES[m][0](), MODES[m][1]()]) : (f.opts || []).map((o) => [o, CHOICES[o] ? CHOICES[o]() : humanize(o)]);
        const val = v == null ? (f.kind === 'mode' ? 'single' : (f.opts || [])[0]) : v;
        const shown = off ? `<span>${esc((opts.find(([o]) => o === val) || [val, String(val)])[1])}</span>` : seg({ act: 'tune-choice', value: val, label: name, options: opts, data: { k: t.key, p: pk, link } });
        return `<div class="tfld tmode tw${ed}" ${fp}>${labp}${shown}</div>`;
      }
      if (f.kind === 'bool') return fld('tbool', `<span class="fbfld"><input type="checkbox" ${attrs}${v ? ' checked' : ''} aria-label="${word}"></span>`);
      if (f.kind === 'bp') {
        // Home Assistant's own selector once it's loaded (_tuneMount); until then, or without it, a plain field
        const sel = f.selector || {}, k = Object.keys(sel)[0] || 'text';
        let ctl;
        if (k === 'number') ctl = `<input type="number" step="any" ${attrs} value="${esc(v == null ? '' : v)}"${sel.number && sel.number.min != null ? ` min="${esc(sel.number.min)}"` : ''}${sel.number && sel.number.max != null ? ` max="${esc(sel.number.max)}"` : ''} aria-label="${word}">`;
        else if (k === 'boolean') ctl = `<input type="checkbox" ${attrs}${v ? ' checked' : ''} aria-label="${word}">`;
        else if (k === 'select' && sel.select && Array.isArray(sel.select.options)) ctl = `<select ${attrs} aria-label="${word}">${sel.select.options.map((o) => { const ov = typeof o === 'object' ? o.value : o, ol = typeof o === 'object' ? o.label : o; return `<option value="${esc(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
        else if (k === 'text' || f.selector === null) ctl = typeof v === 'object' && v !== null ? `<code class="tval">${esc(JSON.stringify(v))}</code>` : `<input ${attrs} value="${esc(v == null ? '' : v)}" aria-label="${word}">`;
        else ctl = `<code class="tval">${esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v)}</code>`;
        return `<div class="tfld tbpf tw${ed}" ${fp}>${labp}<span class="selbox" data-bp="${esc(t.key + '|' + pk)}"${lk}>${ctl}</span>${f.desc ? `<span class="fbh">${esc(f.desc)}</span>` : ''}</div>`;
      }
      let ctl;
      // (what Home Assistant uses where none is written: how many runs at once)
      if (f.kind === 'number') ctl = `<input type="number" step="any" class="tnum" ${attrs} value="${esc(v == null ? (f.dflt == null ? '' : f.dflt) : v)}" aria-label="${word}">`;
      else if (f.kind === 'time') ctl = `<input type="time" step="1" ${attrs} value="${esc(String(v).replace(/^(\d):/, '0$1:'))}" aria-label="${word}">`;
      else if (f.kind === 'desc') ctl = `<textarea rows="2" ${attrs} placeholder="${T('tune_desc_ph')}" aria-label="${word}">${esc(v || '')}</textarea>`;
      else if (f.kind === 'lines') ctl = `<textarea rows="4" ${attrs} aria-label="${word}">${esc(toList(v).join('\n'))}</textarea>`;
      else ctl = `<input ${attrs} value="${esc(v == null ? '' : v)}" aria-label="${word}">`;
      if (['desc', 'lines', 'alias', 'text'].includes(f.kind)) return `<div class="tfld t${f.kind} tw${ed}" ${fp}>${labp}<span class="fbfld">${ctl}</span></div>`;
      return fld(`t${f.kind}`, `<span class="fbfld">${ctl}</span>`);
    },
    // ---- settings (0.32.0)
    // a setting: the helper's value, changed live when let go (Full manager), said Live; Make it fixed again beside it
    _tuneSetField(t, f, ctx, name, link) {
      const set = f.set, st = this._hass.states[set.eid], a = (st && st.attributes) || {}, word = esc(name);
      // (in a version tab it's shown, not changed: the tab is a version, the helper is today's)
      const can = this._full() && t.ro !== 'version' && !!st && !['unavailable', 'unknown'].includes(st.state);
      const fp = `data-fp="${esc(t.key + '|' + pathKey(f.path))}"`, dis = can ? '' : ' disabled';
      const hname = (a.friendly_name || set.eid);
      const data = `data-eid="${esc(set.eid)}" data-k="${esc(t.key)}" data-p="${esc(pathKey(f.path))}"${link ? ` data-link="${esc(link)}"` : ''}`;
      let ctl;
      if (set.dom === 'input_datetime') ctl = `<input type="time" step="1" class="tlive" ${data} value="${esc(st ? st.state : '')}" aria-label="${word}"${dis}>`;
      else {
        const lim = ['min', 'max', 'step'].map((k) => (a[k] != null ? ` ${k}="${esc(a[k])}"` : '')).join('');
        ctl = `<input type="number" class="tlive tnum" ${data}${lim} value="${esc(st && Number.isFinite(+st.state) ? +st.state : '')}" aria-label="${word}"${dis}>${a.unit_of_measurement ? `<span class="tu">${esc(a.unit_of_measurement)}</span>` : ''}`;
      }
      const sub = `${ctx ? esc(ctx) + ' · ' : ''}${esc(T('set_reads', { name: hname }))}`;
      const why = !st ? T('set_missing') : t.ro === 'version' ? '' : !can && this._full() ? T('set_unavail') : !this._full() ? T('set_why_full') : '';
      const unset = t.ro ? '' : btn({ kind: 'text', act: 'tune-unset', data: { k: t.key, p: pathKey(f.path), link }, text: T('set_unset'), title: T('set_unset_t'), disabled: !this._full() });
      return `<div class="tfld tset" ${fp}><span class="tfl"><span class="fbl">${word} ${tag(T('set_live'), 'blue')}</span><span class="tctx">${sub}</span>${why ? `<span class="tctx">${why}</span>` : ''}</span>`
        + `<span class="tctlw"><span class="fbfld tlivew">${ctl}</span></span><span class="tsetacts">${unset}</span></div>`;
    },
    // a setting's helper given a value (the only services Tune calls: a value the person set, or the one a setting starts at)
    _tuneSetHelper(eid, v) {
      if (eid.startsWith('input_datetime.')) return this._w.service('input_datetime', 'set_datetime', { entity_id: eid, time: v });
      return this._w.service('input_number', 'set_value', { entity_id: eid, value: +v });
    },
    // a setting's value changed and let go: set live through the gateway, one Undo step
    async _tuneLive(el) {
      const eid = el.dataset.eid, dom = eid.split('.')[0], st = this._hass.states[eid], c = this._tune.cur;
      if (!st || !this._full() || !el.value) return;
      const plan = { dom, as: dom === 'input_datetime' ? 'time' : 'num' };
      const v = dom === 'input_datetime' ? settingValue(plan, el.value) : +el.value;
      const was = dom === 'input_datetime' ? st.state : +st.state;
      if (String(v) === String(was) || (dom !== 'input_datetime' && !Number.isFinite(v))) return;
      const set = (x) => this._tuneSetHelper(eid, x);
      const name = (st.attributes && st.attributes.friendly_name) || eid, label = c && c.label;
      try { await set(v); } catch (e) { this._toast(T('set_live_err', { name, e: errText(e) })); el.value = String(was); return; }
      const rec = this._rec();
      rec.note({ now: async () => { const s2 = this._hass.states[eid]; return s2 ? (dom === 'input_datetime' ? s2.state : +s2.state) : null; }, before: was, after: v, undo: () => set(was), redo: () => set(v) });
      this._keep(rec, { label, text: T('set_live_step', { name, v: String(v) }) });
      this._toast(T('set_live_done', { name, v: String(v) + (st.attributes.unit_of_measurement ? ' ' + st.attributes.unit_of_measurement : '') }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
    // the places a Make this a setting or Make it fixed again acts on: one value, or every place of a linked set
    _tunePlaces(el) {
      const c = this._tune.cur;
      if (el.dataset.link) return this._tuneLinkMembers(el.dataset.link).map(({ t, x }) => ({ t, f: x.f, x }));
      const t = this._tuneItemOf(el.dataset.k), m = t && t.base ? this._tuneModel(t) : null, x = m && m.fields.find((y) => pathKey(y.f.path) === el.dataset.p);
      return x && c ? [{ t, f: x.f, x }] : [];
    },
    // Make this a setting: what changes, and the helper it makes (its name and, for a number, its range)
    _tuneMk(el) {
      const S = this._tuneState(), c = S.cur, places = this._tunePlaces(el).filter((p) => !p.t.ro && settingPlan(p.f));
      this._closeMenu();
      if (!c || !places.length) return;
      const p0 = places[0], plan = Object.assign({}, settingPlan(p0.f));
      // a linked set of durations is kept in seconds unless every place is whole minutes
      if (plan.as === 'min' && places.some((p) => (settingPlan(p.f) || {}).as !== 'min')) plan.as = 's';
      const pin = this._tunePins(c.label).find((q) => q.k === p0.t.key && q.sig === p0.f.sig);
      const name = ((pin && pin.name) || T('set_name', { name: p0.t.name, what: this._tuneLabel(p0.t, p0.f) })).slice(0, 60);
      const v = tuneGet(p0.t.base, p0.f.path);
      S.mk = { places: places.map((p) => ({ k: p.t.key, p: pathKey(p.f.path) })), plan, v, form: settingHelper(plan, v, name), backKey: c.mode === 'fn' ? '@fn' : c.items[0].key };
      this._tuneDraw();
      const i = this._$.drawer.querySelector('.tmkf [data-f="name"]');
      if (i) i.focus();
    },
    _tuneMkBack() {
      const S = this._tuneState();
      S.mk = null;
      this._tuneDraw();
    },
    // the places, read from what's open: { t, f } each (a place gone is left out)
    _tuneMkPlaces() {
      const mk = this._tune.mk;
      return mk.places.map((p) => { const t = this._tuneItemOf(p.k), m = t && t.base ? this._tuneModel(t) : null, x = m && m.fields.find((y) => pathKey(y.f.path) === p.p); return x ? { t, f: x.f } : null; }).filter(Boolean);
    },
    _tuneMkInput(el) {
      const mk = this._tune.mk, k = el.dataset.f;
      if (!mk || !k) return false;
      if (k === 'name') mk.form.name = el.value.slice(0, 60);
      else if (k === 'unit') mk.form.unit_of_measurement = el.value.slice(0, 20);
      else if (el.value !== '' && Number.isFinite(+el.value)) mk.form[k] = +el.value;
      // drawn again (the helper's id follows its name); the field typed in keeps its focus
      this._tuneDrawMk();
      return true;
    },
    // what keeps Make it a setting off, in words ('' when nothing does)
    _tuneMkWhy() {
      const S = this._tuneState(), mk = S.mk, f = mk.form, places = this._tuneMkPlaces();
      const hv = settingValue(mk.plan, mk.v);
      if (!this._full()) return T('tune_why_full');
      if (!places.length) return T('tune_pin_gone');
      const dirty = places.find((p) => this._tuneDirty(p.t) || p.t.stale);
      if (dirty) return T('set_why_dirty', { name: dirty.t.name });
      if (!String(f.name || '').trim()) return T('set_why_name');
      if (mk.plan.dom === 'input_number' && !(f.min < f.max && f.step > 0 && hv >= f.min && hv <= f.max)) return T('set_why_range', { v: String(+hv.toFixed(6)) });
      return '';
    },
    _tuneDrawMk() {
      const S = this._tuneState(), mk = S.mk, d = this._$.drawer, f = mk.form, places = this._tuneMkPlaces();
      const hv = settingValue(mk.plan, mk.v), eid = `${mk.plan.dom}.${settingSlug(f.name)}`;
      const lines = places.map((p) => {
        const now = tuneGet(p.t.base, p.f.path);
        return `<li data-key="${esc(p.t.key + '|' + pathKey(p.f.path))}">${esc(T('set_place', { where: this._tuneFnCtx(p.t, this._tuneModel(p.t).fields.find((x) => x.f === p.f) || { ctx: '', f: p.f }), was: this._tuneVal(p.f, now) }))}</li>`;
      }).join('');
      const fld = (k, label, type, extra = '') => `<label class="fbfld tmkfld"><span class="fbl">${label}</span><input type="${type}" data-f="${k}" value="${esc(k === 'unit' ? f.unit_of_measurement || '' : f[k] == null ? '' : f[k])}"${extra}></label>`;
      const num = mk.plan.dom === 'input_number'
        ? `<div class="tmkrow">${fld('min', T('tune_hp_min'), 'number', ' step="any"')}${fld('max', T('tune_hp_max'), 'number', ' step="any"')}${fld('step', T('tune_hp_step'), 'number', ' step="any" min="0"')}${mk.plan.as === 'min' || mk.plan.as === 's' ? '' : fld('unit', T('tune_hp_unit'), 'text', ' maxlength="20"')}</div>` : '';
      const unitNote = mk.plan.as === 'min' ? T('set_in_min') : mk.plan.as === 's' ? T('set_in_s') : '';
      const body = `<p class="tlead">${T('set_lead')}</p>`
        + section({ key: 'mkw', title: T('set_what'), body: `<ul class="tmkl">${lines}</ul><p class="tsub">${esc(mk.plan.direct ? T('set_direct', { eid }) : T('set_tpl', { eid, v: this._tuneVal(places[0] ? places[0].f : { kind: 'number' }, mk.v) }))}</p>` })
        + section({ key: 'mkh', title: T('set_helper_h'), body: `<div class="tmkf">${fld('name', T('tune_hp_name'), 'text', ' maxlength="60"')}${num}${unitNote ? `<p class="tsub">${esc(unitNote)}</p>` : ''}<p class="tsub">${esc(T('set_starts', { v: String(+(+hv).toFixed(6)) + (mk.plan.as === 'min' ? ' min' : mk.plan.as === 's' ? ' s' : '') }))}</p></div>` });
      this._put(d, `<div class="dhead">${btn({ kind: 'icon', act: 'tune-mk-back', icon: 'mdi:arrow-left', label: T('set_back') })}<span class="dtitle">${T('set_title')}</span>${helpBtn('edit#make-this-a-setting', T('set_title'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune tmk">${body}</div><footer class="dft tfoot"></footer>`);
      this._tuneMkFoot();
    },
    _tuneMkFoot() {
      const foot = this._$.drawer.querySelector('.tfoot');
      if (!foot || !this._tune.mk) return;
      const why = this._tuneMkWhy();
      this._put(foot, `<div class="tfrow"><div class="dftl">${btn({ kind: 'text', act: 'tune-mk-try', icon: 'mdi:flask-outline', text: T('tune_try') })}</div><div class="dftr">${why ? `<span class="dreason" id="mkwhy">${esc(why)}</span>` : ''}${btn({ kind: 'primary', act: 'tune-mk-ok', text: T('set_ok'), disabled: !!why, describedby: why ? 'mkwhy' : undefined })}</div></div>`);
    },
    // each place's config with its value read from the helper
    _tuneMkConfigs(eid, bases) {
      const mk = this._tune.mk, out = new Map();
      this._tuneMkPlaces().forEach((p, i) => {
        const cfg = out.get(p.t.key) || (bases ? bases.get(p.t.key) : p.t.base);
        out.set(p.t.key, tuneSet(cfg, p.f.path, settingRef(mk.plan, eid, mk.v)));
      });
      return out;
    },
    // Try in sandbox: the places read a helper that isn't made yet, there with its value; ← comes back here
    async _tuneMkTry() {
      const S = this._tuneState(), c = S.cur, mk = S.mk;
      if (!c || !mk) return;
      const eid = `${mk.plan.dom}.${settingSlug(mk.form.name)}`, hv = settingValue(mk.plan, mk.v), at = new Date().toISOString();
      const attrs = Object.assign({ friendly_name: mk.form.name, editable: true }, mk.plan.dom === 'input_number' ? { min: mk.form.min, max: mk.form.max, step: mk.form.step, mode: 'slider', unit_of_measurement: mk.form.unit_of_measurement } : { has_date: false, has_time: true });
      const extras = [...this._tuneMkConfigs(eid)].map(([k, cfg]) => { const t = this._tuneItemOf(k); return { id: k, cfg: t.dom === 'automation' && cfg.id == null && t.id ? Object.assign({ id: t.id }, cfg) : cfg }; });
      extras.push({ id: eid, state: { entity_id: eid, state: String(hv), attributes: attrs, last_changed: at, last_updated: at, context: {} } });
      S.keepMk = true;
      await this._openSandbox({ extra: extras, tune: c.mode === 'fn' ? '@fn' : c.items[0].key });
    },
    // Make it a setting: the helper made, given its value and the function's label, then each place reads it; one Undo step
    async _tuneMkApply() {
      const S = this._tuneState(), c = S.cur, mk = S.mk;
      if (!c || !mk || this._tuneMkWhy()) return;
      const places = this._tuneMkPlaces(), items = [...new Set(places.map((p) => p.t))];
      const rec = this._rec(), name = mk.form.name.trim(), dom = mk.plan.dom;
      let err = null, eid = null, saved = 0;
      try {
        // what's stored now: changed elsewhere since it was read, nothing is made
        const now = await Promise.all(items.map((t) => this._tuneRead(t)));
        const moved = items.filter((t, i) => !now[i] || canon(now[i]) !== canon(t.base));
        if (moved.length) { moved.forEach((t) => { t.stale = true; }); S.mk = null; this._tuneDraw(); return; }
        const data = Object.assign({}, mk.form, { name });
        if (!data.unit_of_measurement) delete data.unit_of_measurement;
        const made = await rec.helper(dom, 'create', data);
        // (0.36.6, D33) the entity Home Assistant made for it, by what it is (its helper's id), not a guess at its entity
        // id: one taken already gets another. Not there: the configs aren't touched (Undo takes the helper back)
        const ent = await this._w.find((e) => isIdentity(e, dom, dom, made.id));
        if (!ent || !ent.entity_id) throw Object.assign(new Error(T('set_not_found')), { code: 'not_found' });
        eid = ent.entity_id;
        await this._tuneSetHelper(eid, settingValue(mk.plan, mk.v));
        // (0.37.1b5) labelled outside the change set, as Template Studio's new helper is: Undo deletes the helper and its
        // entity with it, and a label step for that entity made Redo say it was changed elsewhere (it can't be read)
        await this._label(eid, c.label, true, true);
        for (const [k, cfg] of this._tuneMkConfigs(eid)) {
          const t = this._tuneItemOf(k);
          await rec.saveConfig(t.dom, t.id, cfg, { on: t.base });
          t.base = cfg; t.draft = cfg;
          saved++;
        }
      } catch (e) { err = e; }
      // (0.36.11, J07) whenever anything was written, the helper alone included: its entity not found in time left it
      // there with no step to take it back
      // (0.37.1b5) Redo makes the helper again at Home Assistant's start (an input_number at its least): the value it
      // was given goes back on it, as it did the first time
      const val = settingValue(mk.plan, mk.v), made0 = rec.steps[0];
      const onRedo = async () => {
        const e = made0 && made0.id != null ? await this._w.find((x) => isIdentity(x, dom, dom, made0.id), 6000) : null;
        if (!e || !e.entity_id) return;
        await this._tuneSetHelper(e.entity_id, val);
        await this._label(e.entity_id, c.label, true, true);
      };
      if (rec.steps.length) this._keep(rec, { label: c.label, text: T('set_step', { name }), onRedo });
      S.mk = null;
      if (S.cur === c && this._dw.is('tune')) this._tuneDraw();
      if (err) this._toast(T('set_err', { name, e: errText(err) }), rec.steps.length ? [{ text: T('undo'), fn: () => this._undo() }] : []);
      else this._toast(P('set_done', saved, { name }), [{ text: T('undo'), fn: () => this._undo() }]);
      this._configChanged();
    },
    // Make it fixed again: every place (one, or a linked set) gets the helper's value back as a fixed value; one Undo
    // step. Then, when nothing else uses the helper, its deletion is offered (the board's Delete, with its own Undo)
    async _tuneUnset(el) {
      const S = this._tuneState(), c = S.cur, places = this._tunePlaces(el).filter((p) => p.f.kind === 'setting' && !p.t.ro);
      this._closeMenu();
      if (!c || !places.length || !this._full()) return;
      const dirty = places.find((p) => this._tuneDirty(p.t) || p.t.stale);
      if (dirty) { this._toast(T('set_why_dirty', { name: dirty.t.name })); return; }
      const items = [...new Set(places.map((p) => p.t))], rec = this._rec(), eids = new Set(places.map((p) => p.f.set.eid));
      const first = places[0].f.set, st = this._hass.states[first.eid], hname = (st && st.attributes.friendly_name) || first.eid;
      let err = null, done = 0;
      try {
        const now = await Promise.all(items.map((t) => this._tuneRead(t)));
        const moved = items.filter((t, i) => !now[i] || canon(now[i]) !== canon(t.base));
        if (moved.length) { moved.forEach((t) => { t.stale = true; }); this._tuneDraw(); return; }
        const cfgs = new Map();
        for (const p of places) {
          const s2 = this._hass.states[p.f.set.eid], v = settingFixed(p.f.set, s2 ? s2.state : null);
          if (v == null) throw new Error(T('set_unset_none', { name: hname }));
          cfgs.set(p.t.key, tuneSet(cfgs.get(p.t.key) || p.t.base, p.f.path, v));
        }
        for (const [k, cfg] of cfgs) {
          const t = this._tuneItemOf(k);
          await rec.saveConfig(t.dom, t.id, cfg, { on: t.base });
          t.base = cfg; t.draft = cfg;
          done++;
        }
      } catch (e) { err = e; }
      // (0.37.1, N29) whenever anything was, or may have been, written
      this._keep(rec, { label: c.label, text: T('set_unset_step', { name: hname }) });
      this._tuneDraw();
      this._configChanged();
      if (err) { this._toast(T('set_err', { name: hname, e: errText(err) })); return; }
      // what else reads the helper: none, its deletion is offered
      const read = await this._ha.soft(this._impactRead(), 'what else uses the helper', null);
      const left = [...eids].filter((e) => this._hass.states[e]);
      const unused = read && read.looked.complete ? left.filter((e) => !this._impactFor(read, [e], new Set()).total) : [];
      const acts = [{ text: T('undo'), fn: () => this._undo() }];
      if (unused.length === 1) acts.push({ text: T('set_del_helper'), fn: () => this._deleteItemDialog(unused[0]) });
      this._toast(unused.length === 1 ? T('set_unset_done_free', { name: hname }) : T('set_unset_done', { name: hname }), acts);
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
      // (0.37.0) steps added, deleted, moved, or changed in a way that isn't one of the panel's values (Home Assistant's
      // editor can do all of that): said step by step, in the words Versions compares with
      if (t.kind === 'entry') return diffConfigs(t.base, t.draft, 'helper', {}).map((x) => x.text);
      const bySteps = () => {
        const said = diffConfigs(t.base, t.draft, t.dom, { name: (k) => this._boxName(k) }).map((x) => x.text);
        return said.length === 1 && said[0] === T('vd_other_changed') ? [T('tune_rv_order')] : said;
      };
      let other = false;
      tuneEdits(t.base, t.draft).forEach((p) => {
        if (p[p.length - 1] === 'enabled') {
          const r = m.rows.find((x) => pathKey(x.path) === pathKey(p.slice(0, -1)));
          const what = r ? this._tuneSentence(r) : T('tune_rv_step');
          out.push(tuneGet(t.draft, p) !== false ? T('tune_rv_on', { what }) : T('tune_rv_off', { what }));
          return;
        }
        const x = m.fields.find(({ f }) => p.length >= f.path.length && f.path.every((k, i) => k === p[i]));
        if (!x) { other = true; if (!seen.has('?')) { seen.add('?'); out.push(T('tune_rv_other')); } return; }
        const key = pathKey(x.f.path);
        if (seen.has(key)) return;
        seen.add(key);
        const word = this._tuneLabel(t, x.f);
        out.push(T('tune_rv_val', { what: x.ctx ? `${x.ctx} · ${word}` : word, old: this._tuneVal(x.f, tuneGet(t.base, x.f.path)), now: this._tuneVal(x.f, tuneGet(t.draft, x.f.path)) }));
      });
      // something changed that isn't one of the panel's values (Home Assistant's editor changes anything): step by step
      if (other && t.kind !== 'helper') return bySteps();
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
      if (!ro && items.some((t) => t.kind !== 'entry')) left.push(btn({ kind: 'text', act: 'tune-try', icon: 'mdi:flask-outline', text: T('tune_try') }));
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
      const c = this._tune.cur, d = this._$.drawer, steps = !!d.querySelector('.selbox[data-step], .selbox[data-add]');
      d.querySelectorAll('.selbox[data-form]').forEach((box) => { const t = this._tuneItemOf(box.dataset.form); if (t) this._tuneFormReady(t).then((ok) => { if (this._tune.cur !== c || !this._dw.is('tune') || !box.isConnected) return; if (ok) this._tuneFormMount(box); else if (!box.firstElementChild) box.innerHTML = `<p class="tnote">${T('tune_step_nosel')}</p>`; }); });
      if (!steps && !d.querySelector('.selbox[data-bp]')) return;
      this._tuneStepReady().then((ok) => {
        if (this._tune.cur !== c || !this._dw.is('tune')) return;
        // without Home Assistant's editor a step says so, and its line is one click back
        if (!ok) { d.querySelectorAll('.selbox[data-step]').forEach((box) => { if (!box.firstElementChild) box.innerHTML = `<p class="tnote">${T('tune_step_nosel')}</p>`; }); return; }
        d.querySelectorAll('.selbox[data-step]').forEach((box) => this._tuneStepMount(box));
        d.querySelectorAll('.selbox[data-add]').forEach((box) => this._tuneAddMount(box));
        d.querySelectorAll('.selbox[data-bp]').forEach((box) => {
          const at = box.dataset.bp.indexOf('|'), find = () => { const t = this._tuneItemOf(box.dataset.bp.slice(0, at)), f = t && this._tuneFieldOf(t, box.dataset.bp.slice(at + 1)); return f && f.selector ? { t, f } : null; };
          const x = find();
          if (!x) return;
          // kept while the box stands for the same input (0.37.0b10), handed a copy, and what it says before anyone has
          // touched it is its own housekeeping: an input that is a list of actions fills in defaults when it opens
          const el = this._tuneSelIn(box, 'bp|' + box.dataset.bp + '|' + canon(x.f.selector), x.f.selector, (sel, v) => {
            const y = find();
            if (!y || !box._fbTouched) return;
            const now = v === '' && y.f.key === 'icon' && !y.f.name ? undefined : copy(v);
            sel._fbGave = canon(now === undefined ? y.f.dflt : now); sel.value = v;
            this._tuneSet(y.t, y.f, now, box.dataset.link);
          });
          el.label = x.f.name || '';
          const want = tuneGet(x.t.draft, x.f.path), give = canon(want === undefined ? x.f.dflt : want);
          if (el._fbGave !== give) { el._fbGave = give; el.value = copy(want === undefined ? x.f.dflt : want); }
          box.dataset.mounted = '1';
        });
      });
    },
    // ---- editing
    _tuneSet(t, f, v, link) {
      if (link) { this._tuneLinkSet(link, tuneKindOf(f), v); return; }
      if (!t || t.ro) return;
      t.draft = tunePut(t.draft, t.base, f.path, v, f.dflt);
      this._tuneFoot();
      // a blueprint's input changed: what it does with them is read again, a moment after the last change
      if (t.bp && f.kind === 'bp' && f.name !== undefined) this._clock.after('tune-bp', 700, () => { if (this._tune.cur && this._tune.cur.items.includes(t) && this._dw.is('tune')) this._tuneDraw(); });
    },
    // typed into: a value's field
    _tuneInput(el) {
      if (el.classList && el.classList.contains('tfindq') && el.closest('.tune')) { this._tune.findq = el.value; this._clock.after('tune-find', 150, () => this._tuneDraw()); return true; }
      if (el.closest && el.closest('.tmkf') && el.dataset && el.dataset.f) return this._tuneMkInput(el);
      if (el.classList && el.classList.contains('tlive')) return true;
      if (!el.closest || !el.closest('.tune') || !el.dataset || !el.dataset.p || !el.dataset.k || !this._tune || !this._tune.cur) return false;
      const t = this._tuneItemOf(el.dataset.k), f = t && this._tuneFieldOf(t, el.dataset.p);
      if (!f) return true;
      const was = tuneGet(t.base, f.path), set = (v) => this._tuneSet(t, f, v, el.dataset.link);
      if (f.kind === 'duration') {
        const g = el.closest('.tdur'), num = (u) => Math.max(0, +(g.querySelector(`[data-u="${u}"]`).value || 0));
        // one number and its unit (3 min), or hours, minutes and seconds
        if (g.classList.contains('tdone')) set(durLike(num('n') * (DUR_UNIT[g.querySelector('[data-u="unit"]').value] || 1), was));
        else set(durLike(num('h') * 3600 + num('m') * 60 + num('s'), was));
      } else if (f.kind === 'number' || (f.kind === 'bp' && el.type === 'number')) {
        if (el.value === '' || !Number.isFinite(+el.value)) return true;
        set(+el.value);
      } else if (f.kind === 'time') {
        // "07:00" from the browser, written as the time was (with seconds, or an hour of one digit)
        let s = el.value;
        if (!s) return true;
        if (/^\d{2}:\d{2}$/.test(s) && /:\d{2}:\d{2}$/.test(String(was))) s += ':00';
        if (/^\d:/.test(String(was))) s = s.replace(/^0(\d):/, '$1:');
        set(s);
      } else if (f.kind === 'lines') set(el.value.split('\n').map((x) => x.trim()).filter(Boolean));
      else if (el.type === 'checkbox') set(el.checked);
      else set(el.value);
      return true;
    },
    _tuneChange(el) {
      if (el.classList && el.classList.contains('tlive') && el.closest('.tune')) { this._tuneLive(el); return true; }
      if (el.closest && el.closest('.tmkf') && el.dataset && el.dataset.f) { this._tuneMkInput(el); return true; }
      if (el.classList && el.classList.contains('tpname') && el.closest('.tcfg')) { this._tunePinName(el); return true; }
      if (el.classList && el.closest && el.closest('.tfcfg')) {
        if (el.classList.contains('tgname')) { this._tuneGroupName(el); return true; }
        if (el.classList.contains('tpgrp')) { this._tunePinGroup(el); return true; }
        if (el.classList.contains('tplink')) { this._tunePinLink(el); return true; }
        if (el.classList.contains('tpadd')) { this._tuneAddPick(el.value); return true; }
      }
      if (!el.closest || !el.closest('.tune') || !el.dataset || !el.dataset.p) return false;
      if (el.tagName === 'SELECT' || el.type === 'checkbox') return this._tuneInput(el);
      return false;
    },
    // a step switched on or off, a choice picked: drawn again
    _tuneOn(el) {
      const t = this._tuneItemOf(el.dataset.k);
      this._closeMenu();
      if (!t || t.ro) return;
      const p = JSON.parse(el.dataset.p), node = tuneGet(t.draft, p);
      t.draft = tuneToggle(t.draft, t.base, p, !(node && node.enabled !== false));
      this._tuneDraw();
    },
    _tuneChoice(el) {
      const t = this._tuneItemOf(el.dataset.k), f = t && this._tuneFieldOf(t, el.dataset.p);
      if (!f || (t.ro && !el.dataset.link)) return;
      this._tuneSet(t, f, el.dataset.v, el.dataset.link);
      this._tuneDraw();
    },
    _tuneDiscard() {
      const S = this._tuneState(), c = S.cur;
      if (!c) return;
      c.items.forEach((t) => S.drafts.delete(t.key));
      // pins that followed a step into what it was changed to are back with what it is (they were never written)
      c.items.forEach((t) => { delete t.rekeys; this._tuneOpen(t.key).clear(); });
      // stale: read what's stored now (let go first, so leaving doesn't keep the changes again)
      if (c.items.some((t) => t.stale)) { S.cur = null; this._tuneReopen(c.mode === 'fn' ? '@fn' : c.items[0].key); return; }
      c.items.forEach((t) => { t.draft = t.base; });
      S.review = false;
      S.preset = null;
      this._tuneDraw();
    },
    _tuneExplain(el) {
      const t = this._tuneItemOf(el.dataset.k);
      this._closeMenu();
      if (!t) return;
      const p = JSON.parse(el.dataset.p), tpl = tuneGet(t.draft, p);
      if (typeof tpl !== 'string') return;
      this._txOpen({ key: t.key, name: t.name, sources: [{ place: this._tuneWord(p[p.length - 1]), template: tpl, limited: false, path: p }] });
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
        if (t.kind === 'entry') continue;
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
      // (0.36.11) through the one way to change things (lib/change.js), which is what this save always did: any place
      // moved, nothing written; a write that fails stops the rest, and what was written is one undo step
      const rec = this._rec();
      const noId = (x) => { const d = Object.assign({}, x); delete d.id; return d; };
      // (0.37.1, a review: R11) with each config the pins that follow it as they are now: an edit made while the save is
      // on its way (and its pins) is the draft's still, written with the next save
      const writes = items.map((t) => Object.assign({ d: t.draft, rk: (t.rekeys || []).slice() }, t.kind === 'entry' ? { entry: t.entry, on: t.base, to: t.draft, name: t.name, t } : t.kind === 'helper' ? { helper: t.dom, id: t.id, on: t.base, to: noId(t.draft), name: t.name, t } : { dom: t.dom, id: t.id, on: t.base, to: t.draft, name: t.name, t }));
      let err = null, failed = null, kept = false;
      try {
        const r = await applyChanges(rec, writes);
        r.stale.forEach((w) => { w.t.stale = true; });
        if (r.stale.length && !r.done.length) { if (S.cur === c) this._tuneDraw(); return; }
        r.done.forEach((w) => {
          // (0.37.0rc3) what was written, not the draft as it is by now: a value changed while the save was on its way
          // (the snapshot before a session's first change can take seconds) was taken for saved, and never written
          w.t.saved = w.d;
          // (0.37.3, N39) the pins that follow a changed step, written now with it, in every function pinning it
          const keys = w.rk, t = w.t, k = t.key;
          if (keys.length && this._tuneRekey(k, keys).length) rec.note({ undo: async () => { this._tuneRekey(k, keys, { back: true }); }, redo: async () => { this._tuneRekey(k, keys); } });
          const rest = (t.rekeys || []).slice(keys.length);
          if (rest.length) t.rekeys = rest; else delete t.rekeys;
        });
        if (r.failed && !r.stale.length) { err = r.error; failed = r.failed.t; }
      } catch (e) { err = e; }
      const done = items.filter((t) => t.saved);
      {
        // a preset applied and still matching what's saved: the step is named for it
        const pre = done.length && c.mode === 'fn' && S.preset && (this._tunePanel(c.label).presets || []).find((p) => p.id === S.preset);
        const named = pre && presetMatch(pre, this._tuneValueOf(this._tuneFnEntries(c)));
        // (0.37.1, N29) a step whenever the recorder holds a write: one whose answer never came is in it (it may have
        // been made) though nothing here is known to be saved. It was dropped while only `done` was looked at
        kept = this._keep(rec, { label: c.label, text: named ? T('tune_step_preset', { name: pre.name, fnName: this._fnName(c.label) }) : done.length === 1 ? T('tune_step', { name: done[0].name }) : done.length ? T('tune_step_fn', { n: done.length, fnName: this._fnName(c.label) }) : T('tune_step', { name: failed ? failed.name : this._fnName(c.label) }) });
        // (0.37.1, a second review: H3) a later change kept when the panel was left while this was saving stays, on what
        // was saved (with the pin moves still to come); only the change saved goes
        done.forEach((t) => {
          const d = S.drafts.get(t.key);
          if (d && d.draft !== t.saved) S.drafts.set(t.key, { base: t.saved, draft: d.draft, rekeys: t.rekeys }); else S.drafts.delete(t.key);
          t.base = t.saved; delete t.saved;
        });
      }
      S.review = false;
      S.preset = null;
      if (S.cur === c && this._dw.is('tune')) this._tuneDraw();
      if (err) this._toast(T('tune_save_err', { name: failed ? failed.name : '', e: errText(err) }), kept ? [{ text: T('undo'), fn: () => this._undo() }] : undefined);
      else this._toast(done.length === 1 ? T('tune_saved', { name: done[0].name }) : T('tune_saved_fn', { n: done.length }), [{ text: T('undo'), fn: () => this._undo() }]);
      this._configChanged();
    },
    // the drawer shows something else: unsaved changes are kept (and said so, unless it's their own sandbox)
    _tuneLeave(st, next) {
      const S = this._tuneState(), c = S.cur;
      if (!c || (st.key && !(c.mode === 'one' && c.items[0].key === st.key)) || (st.fn && c.mode !== 'fn')) return;
      S.cur = null;
      // steps open as Home Assistant's editor are closed when the panel shows something else (their changes are kept)
      S.open.clear();
      const kept = c.items.filter((t) => this._tuneDirty(t) || t.stale);
      c.items.forEach((t) => { if (!kept.includes(t)) S.drafts.delete(t.key); });
      kept.forEach((t) => S.drafts.set(t.key, { base: t.base, draft: t.draft, rekeys: t.rekeys }));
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
