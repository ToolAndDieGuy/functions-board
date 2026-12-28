import { actSummary, applyChanges, btn, canon, clockText, condIsGroup, condKind, condSummary, diffConfigs, DUR_UNIT, durLike, durOne, durParts, durSecs, errText, esc, fmtDiffDur, flowValues, helpBtn, HELPER_TUNE, HELPER_PLATFORMS, helperAttrs, humanize, lead, linkSets, P, pathKey, pinIndex, presetMatch, row, SEC_KIND, seg, settingPlan, stepCanMove, T, tag, toList, trigSummary, TUNE_MODES, tuneBpFields, tuneEdits, tuneGet, tuneHelperFields, tuneKindOf, tuneLine, tuneLineParts, tuneOffered, tunePut, tuneSteps, tuneToggle, tuneUnit, sigMoved, tuneCarry, joinPart } from '../lib/index.js';
import { tunePartSteps } from './tune/steps.js';
import { tunePartFn } from './tune/fn.js';
import { tunePartSetting } from './tune/setting.js';
import { tunePartEvidence } from './tune/evidence.js';
import { copy, BROKEN, SECS } from './tune/words.js';
// a step that has others beside it in a list can be dragged among them
const stepCanDrag = (cfg, path) => stepCanMove(cfg, path, -1) || stepCanMove(cfg, path, 1);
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
const MODES = {
  single: [() => T('tune_mode_single'), () => T('tune_mode_single_t')], restart: [() => T('tune_mode_restart'), () => T('tune_mode_restart_t')],
  queued: [() => T('tune_mode_queued'), () => T('tune_mode_queued_t')], parallel: [() => T('tune_mode_parallel'), () => T('tune_mode_parallel_t')],
};

export const tunePart = joinPart('tune', {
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
          'tune-jump': (el) => { const s = this._$.drawer.querySelector(`.tune.tone1>[data-key="${el.dataset.v}"]`), h = s && s.querySelector('h4'); if (s) { s.scrollIntoView({ block: 'start' }); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } } },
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
          'tune-cfg': () => { this._tuneCfg(true); },
          'tune-more': (el) => { this._menu(el, [{ act: 'tune-sug', icon: 'mdi:eye-off-outline', text: T('tune_sug_hide') }], T('tune_more_a')); },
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
        // (key: a piece, or '@fn', the function's, as it is without one)
        places: { edit: { mode: 'tune', open: (at) => this._tuneReopen(at.key || '@fn') } },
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
      const seq = ++S.seq, [t] = await Promise.all([this._tuneItem(n), this._svcWords()]);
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
      const [items] = await Promise.all([Promise.all(keys.map((k) => this._tuneItem(this._model.nodes.get(k)))), this._svcWords()]);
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
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(title)}</span>${helpBtn('edit', T('tune_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>${key ? this._inspBarHtml(key, 'tune') : this._inspFnBarHtml('tune')}<div class="tune"><div class="muted pad">${T('reading_configs')}</div></div>`);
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
    // heads: what it holds is listed right under it, so a group of conditions is only what it asks of them
    _tuneSentence(r, heads) {
      const nm = (k) => this._boxName(k), a = r.node;
      let s;
      if (r.sec === 'trigger') s = trigSummary(a, nm);
      else if (r.sec === 'condition' && heads && condIsGroup(a)) s = condKind(a) === 'and' ? T('tune_g_and') : condKind(a) === 'or' ? T('tune_g_or') : T('tune_g_not');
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
      return { say: (r) => this._tuneSentence(r, this._tune.cur && this._tune.cur.mode !== 'fn'), name: (k) => this._boxName(k), label: (f) => low(this._tuneLabel(t, f)), text: (f) => this._tuneValText(t, f) };
    },
    _tuneValText(t, f) { return this._tuneVal(f, tuneGet(t.draft, f.path)); },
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
      if (this._cmpOn()) { this._cmpDraw(); return; }
      // (0.39.0b10) a comparison that was here had the whole of a phone's height: this is as high as it was before it
      this._inspWidth();
      // (0.39.0) what the past days show for its steps, read by itself
      this._tuneEvAsk();
      if (c.mode === 'fn') { this._tuneDrawFn(); return; }
      const t = c.items[0], close = btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') });
      if (!t.base) {
        this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(t.name)}</span>${helpBtn('edit', T('tune_btn'))}${close}</div>${this._inspBarHtml(t.key, 'tune')}<div class="tune"><p class="tnote">${t.why === 'pages' ? T('tune_entry_pages') : T('tune_unreadable')}</p>${btn({ act: 'tune-ha', text: T('tune_open_ha'), icon: 'mdi:home-assistant' })}</div>`);
        return;
      }
      const off = !!t.ro, m = this._tuneModel(t), shows = this._tuneShows(t, c.label);
      const hs = this._hass.states[t.key];
      const status = t.ro ? tag(T('tune_st_ro')) : t.dom === 'automation' && hs ? (hs.state === 'off' ? tag(T('tune_st_off')) : tag(T('tune_st_on'), 'green')) : '';
      const secs = [], heads = [];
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
          heads.push([g.sec, SECS[g.sec][0]()]);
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
      if (sets.length) { heads.push(['sets', T('tune_s_settings')]); secs.push(`<section class="fbsec tsets" data-key="sets"><h4>${T('tune_s_settings')}</h4>${list(sets)}</section>`); }
      const knobs = m.fields.some((x) => shows(x)), hidden = m.fields.some((x) => !shows(x));
      const top = off ? '' : lead(t.kind === 'entry' ? T('tune_entry_lead') : t.kind === 'helper' ? T('tune_helper_lead') : m.st && m.st.bp ? T('tune_bp_lead') : knobs ? T('tune_lead') : T('tune_none_vals'), { phone: this._compact, cls: 'tsub tleadl' });
      const add = !off && hidden ? `<div class="tadd">${btn({ kind: 'text', act: 'tune-add', icon: 'mdi:plus', data: { k: t.key }, text: T('tune_add_val'), title: T('tune_add_val_t') })}</div>` : '';
      // a pin whose value isn't there any more
      const gone = off ? [] : this._tunePinsOf(t, m, c.label).gone;
      const lost = gone.length ? `<div class="tcrows tgone">${gone.map((p) => row({ key: 'g|' + p.sig, title: T('tune_pin_gone'), actions: [btn({ kind: 'text', act: 'tune-pin', data: { k: p.k, sig: p.sig }, text: T('tune_unpin') })] })).join('')}</div>` : '';
      // (0.39.0b6) When, Only if, Then, Settings: a button each, for a long automation
      const jump = heads.length > 1 ? `<nav class="jump tjump" aria-label="${T('jump_a')}">${heads.map(([k, h]) => `<button data-act="tune-jump" data-v="${k}">${h}</button>`).join('')}</nav>` : '';
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(t.name)}</span>${status}${helpBtn('edit', T('tune_btn'))}${close}</div>`
        + this._inspBarHtml(t.key, 'tune')
        + `<div class="tune tone1">${this._tuneNotes(t)}${top}${jump}${secs.join('')}${lost}${add}</div><footer class="dft tfoot"></footer>`);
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
      // (0.39.0) under it, what the past days show for the step as it is written now
      const ev = o.off && !o.steps ? '' : this._tuneEvHtml(t, r);
      return `<div class="tline d${Math.min(r.depth, 4)}${r.on ? '' : ' off'}${n ? '' : ' quiet'}${open ? ' opens' : ''}${grip ? ' drags' : ''}${ev ? ' hasev' : ''}" data-key="${esc(pathKey(r.path))}"${hk ? ` data-hk="${esc(hk)}"` : ''}${dg}>${grip}${open}<span class="tlt">${text}</span>${ev}${tags}${more}${pin}</div>`;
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
    // a setting in a sentence: the helper's own value, changed live when let go, said Live with the
    // helper's name; Make it fixed again is in the step's menu
    _tuneSetKnob(t, f, word, o = {}) {
      const set = f.set, a = (this._hass.states[set.eid] || {}).attributes || {};
      // (in a version tab it's shown, not changed: the tab is a version, the helper is today's)
      const can = t.ro !== 'version' && this._tuneLiveCan(set.eid) === 'yes';
      const dis = can ? '' : ' disabled';
      const data = `data-eid="${esc(set.eid)}" data-k="${esc(t.key)}" data-p="${esc(pathKey(f.path))}"${o.link ? ` data-link="${esc(o.link)}"` : ''}`;
      const ctl = this._tuneLiveCtl(set.eid, word, data, dis);
      const why = t.ro === 'version' ? '' : this._tuneLiveWhy(set.eid);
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
    _tuneNotes(t, named) {
      const n = [], who = named ? `${esc(t.name)}: ` : '';
      if (t.ro === 'yaml') n.push(`<p class="tnote">${who}${T('tune_ro_yaml')}</p>`);
      if (t.ro === 'version') n.push(`<p class="tnote">${who}${T('tune_ro_version')}</p>`);
      if (t.stale) n.push(`<p class="tnote twarn">${who}${T('tune_stale')}</p>`);
      if (named) return n.join('');
      if (t.bp) n.push(`<p class="tnote">${T('tune_bp_note', { name: esc((t.meta && t.meta.name) || (t.draft.use_blueprint || {}).path || '') })}</p>`);
      return n.join('');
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
      // Make this a setting (0.32.0): where Home Assistant can read the value from a helper
      const mk = !off && settingPlan(f) ? btn({ kind: 'icon', act: 'tune-mkset', icon: 'mdi:knob', cls: 'tmkb', data: { k: t.key, p: pk, link }, label: T('mk_btn_t', { what: name }) }) : '';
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
    // a value shown in the change list
    _tuneVal(f, v) {
      if (v === undefined || v === null || v === '') return T('tune_rv_none');
      if (f.kind === 'duration') return fmtDiffDur(v);
      // (as every other time is written, 0.39.0b10; to the minute unless it's set to the second)
      if (f.kind === 'time') return clockText(String(v).replace(/^(\d{1,2}:\d{2}):00$/, '$1'));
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
      if (!c || !foot || this._cmpOn()) return;
      const items = c.items.filter((t) => t.base);
      const changes = items.flatMap((t) => this._tuneChanges(t).map((x) => (c.mode === 'fn' ? `${t.name}: ${x}` : x)));
      const n = changes.length, ro = items.length === 1 && items[0].ro, stale = items.some((t) => t.stale);
      const why = ro === 'yaml' ? T('tune_why_yaml') : ro === 'version' ? T('tune_why_version') : stale ? T('tune_why_stale') : !n ? T('tune_why_none') : '';
      const left = [];
      const can = !ro && items.some((t) => t.kind !== 'entry');
      // (0.39.0) what comes of the change on the saved checks, worked out by itself and said here
      const tried = n && can && !stale;
      if (tried) this._cmpPreAsk();
      const pre = tried ? this._cmpPreHtml() : '';
      // (0.39.0b8: in that line once there is one)
      if (can && !pre) left.push(btn({ kind: 'text', act: 'tune-try', icon: 'mdi:flask-outline', text: T('tune_try') }));
      if (n || stale) left.push(btn({ kind: 'text', act: 'tune-discard', text: T('tune_discard') }));
      const open = S.review && n > 0;
      // what else uses what's changed (0.27.0, the uses engine): read once when Review opens, kept a minute
      const imp = open && S.imp && S.imp.read ? items.filter((t) => this._tuneChanges(t).length).map((t) => ({ t, i: this._impactFor(S.imp.read, [t.key], new Set(items.map((x) => x.key))) })).filter((x) => x.i.total) : [];
      const impLines = imp.map(({ t, i }) => `<li class="trimp" data-i="imp-${esc(t.key)}"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(T('tune_imp', { name: t.name, names: i.users.slice(0, 4).map((u) => this._impactWho(u)).join(', ') + (i.users.length > 4 ? T('and_more', { n: i.users.length - 4 }) : '') }))}</span></li>`).join('');
      const review = n ? btn({ kind: 'text', act: 'tune-review', cls: 'tcount', icon: open ? 'mdi:chevron-down' : 'mdi:chevron-up', text: P('tune_n_changes', n) }).replace('<button ', `<button aria-expanded="${open}" `) : '';
      this._put(foot, `${open ? `<ul class="trev" aria-label="${T('tune_rv_title')}">${changes.map((x, i) => `<li data-i="${i}">${esc(x)}</li>`).join('')}${impLines}</ul>` : ''}${pre}<div class="tfrow">${left.length ? `<div class="dftl">${left.join('')}</div>` : ''}<div class="dftr">${why ? `<span class="dreason" id="tunewhy">${why}</span>` : ''}${review}${btn({ kind: 'primary', act: 'tune-save', text: T('tune_save'), disabled: !!why, describedby: why ? 'tunewhy' : undefined })}</div></div>`);
      // what's been edited, marked where it is
      this._$.drawer.querySelectorAll('.tune [data-fp]').forEach((el) => {
        const at = el.dataset.fp.indexOf('|'), t = this._tuneItemOf(el.dataset.fp.slice(0, at)), f = t && this._tuneFieldOf(t, el.dataset.fp.slice(at + 1));
        if (!f) return;
        const v = tuneGet(t.draft, f.path), was = tuneGet(t.base, f.path);
        el.classList.toggle('ed', canon(v === undefined ? f.dflt : v) !== canon(was === undefined ? f.dflt : was));
      });
      this._tuneEvFill();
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
      this._cmpChanged();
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
      if (el.classList && el.classList.contains('tlive') && el.closest('.tune, .fmlive')) { this._tuneLive(el); return true; }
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
      if (key === '@fn') return this._openFnTune();
      const n = key && this._model && this._model.nodes.get(key);
      return n ? this._openTune(n) : null;
    },
    // Try in sandbox: the unsaved values run in place of what's saved (a blueprint's inputs filled in by Home Assistant,
    // a helper's settings as its state's attributes); the sandbox's ← comes back here, with the changes as they were
    async _tuneTry() {
      const c = this._tune && this._tune.cur;
      if (!c) return;
      let extras;
      try { extras = await this._tuneExtras(c.items.filter((t) => t.base && !t.ro && (c.mode === 'one' || this._tuneDirty(t)))); } catch (e) { this._toast(errText(e)); return; }
      await this._openSandbox(Object.assign({ extra: extras }, this._tuneSbx(c)));
    },
    // the sandbox as Edit's own: what it is on is kept, and its ← comes back to it
    _tuneSbx(c) { const key = c.mode === 'fn' ? '@fn' : c.items[0].key; return { tune: key, from: { word: T('tune_back'), at: { fn: c.label, panel: 'edit', key } } }; },
    // the draft of these items as the sandbox takes it: [{ id, cfg }] a config (a blueprint filled in), [{ id, state,
    // attrs }] a helper with its settings as they would be. One a blueprint can't be filled in for throws, saying so
    async _tuneExtras(items) {
      const extras = [];
      for (const t of items) {
        if (t.kind === 'entry') continue;
        if (t.kind === 'helper') {
          const st = this._hass.states[t.key], attrs = helperAttrs(t.dom, t.draft);
          if (st) extras.push({ id: t.key, attrs, state: Object.assign({}, st, { attributes: Object.assign({}, st.attributes, attrs) }) });
          continue;
        }
        let cfg = t.draft;
        if (t.bp) {
          const bp = t.draft.use_blueprint || {};
          try {
            const r = await this._ws({ type: 'blueprint/substitute', domain: t.dom, path: bp.path, input: bp.input || {} });
            cfg = Object.assign({}, r && r.substituted_config, { alias: t.draft.alias, id: t.draft.id });
          } catch (e) { throw new Error(T('tune_bp_err', { e: errText(e) })); }
        }
        if (t.dom === 'automation' && cfg.id == null && t.id) cfg = Object.assign({ id: t.id }, cfg);
        extras.push({ id: t.key, cfg });
      }
      return extras;
    },
    // what is open in Edit, for the comparison: { key: what goes back to it, label, name, dirty: its changed items, stale }
    _tuneNow() {
      const c = this._dw.is('tune') && this._tune.cur;
      if (!c) return null;
      return { key: c.mode === 'fn' ? '@fn' : c.items[0].key, label: c.label, name: c.mode === 'fn' ? this._fnName(c.label) : c.items[0].name, dirty: c.items.filter((t) => this._tuneDirty(t)), stale: c.items.some((t) => t.stale) };
    },
    // what is changed, a value a row with its control, so it can be changed again beside what comes of it. seen: the values
    // shown so far ('item|path'), which stay when they're put back; more is what isn't a value of its own, in words
    _tuneChangeRows(seen) {
      const c = this._tune.cur, vals = [], more = [], times = [];
      c.items.filter((t) => t.base && !t.ro).forEach((t) => {
        if (t.kind === 'entry') { if (this._tuneDirty(t)) more.push(T('cmp_not_entry', { name: t.name })); return; }
        const m = this._tuneModel(t), mine = m.fields.filter((x) => { const k = t.key + '|' + pathKey(x.f.path); if (!this._tuneEdited(t, x.f) && !seen.has(k)) return false; seen.add(k); return true; });
        mine.forEach((x) => {
          const old = tuneGet(t.base, x.f.path), now = tuneGet(t.draft, x.f.path);
          if (x.f.kind === 'time' && this._tuneEdited(t, x.f)) times.push([String(old), String(now)]);
          const knob = ['duration', 'number', 'time', 'text', 'alias'].includes(x.f.kind) ? this._tuneKnob(t, x.f, x.r) : '';
          vals.push({ key: t.key + '|' + pathKey(x.f.path), name: t.name, id: t.key, what: this._tuneLabel(t, x.f), was: this._tuneVal(x.f, old), now: this._tuneVal(x.f, now), same: !this._tuneEdited(t, x.f), knob });
        });
        // (what the values don't say: steps put in, taken out or moved, and anything Home Assistant's own editor changed)
        const rest = mine.reduce((d, x) => tunePut(d, t.base, x.f.path, tuneGet(t.base, x.f.path), x.f.dflt), t.draft);
        if (canon(rest) !== canon(t.base)) this._tuneChanges(Object.assign({}, t, { draft: rest })).forEach((x) => more.push(`${t.name}: ${x}`));
      });
      return { vals, more, times };
    },
    // Save: every changed component, each only over what it was made on (changed elsewhere since, it says so instead),
    // as one undo step
    async _tuneSave() {
      const S = this._tuneState(), c = S.cur;
      if (!c) return;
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
        if (r.stale.length && !r.done.length) { if (S.cur === c) { this._cmpEnd(); this._tuneDraw(); } return; }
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
      if (S.cur === c && this._dw.is('tune')) { this._cmpEnd(); this._tuneDraw(); }
      if (err) this._toast(T('tune_save_err', { name: failed ? failed.name : '', e: errText(err) }), kept ? [{ text: T('undo'), fn: this._undoLast() }] : undefined);
      else this._toast(done.length === 1 ? T('tune_saved', { name: done[0].name }) : T('tune_saved_fn', { n: done.length }), [{ text: T('undo'), fn: this._undoLast() }]);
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
      this._cmpLeft(next && next.mode === 'sandbox' && own);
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
}, tunePartSteps, tunePartFn, tunePartSetting, tunePartEvidence);
