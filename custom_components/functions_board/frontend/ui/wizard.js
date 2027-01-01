import { T, TPL_KINDS, btn, canon, page, dialogFoot, errText, esc, flowFill, flowFlatNames, flowValues, norm, seg, slugify, tplActionRead, tplCleanSpec, tplCleanTrigger, tplCompile, tplDecompile, tplDurStr, tplFields, tplFix, tplGoalOf, tplPut, tplSetOf, tplTraps, joinPart, leadKept, dateText } from '../lib/index.js';
import { wizardPartQuestions } from './wizard/questions.js';
import { wizardPartAnswers } from './wizard/answers.js';
import { GOALS, isNum, toCrow, badWindow } from './wizard/words.js';
// (0.37.0) a goal Home Assistant has a helper made for: what it is, and its setup's name
const BETTER = { group: 'group', min_max: 'min_max', threshold: 'threshold' };
const typeWords = (t) => ({ number: T('tw_type_number'), bool: T('tw_type_bool'), text: T('tw_type_text'), timestamp: T('tw_type_time'), action: T('tw_k_button') }[t]);

export const wizardPart = joinPart('wizard', {
    /* ======================================================================================================
       part: wizard: Template Studio (0.17.0): a template helper built goals first. The person says what they
       want to know (how many, whether any or all, which, a number from several, one value, above or below a
       line), then answers a few questions in their own terms; the blocks (lib/tpl/blocks.js) write the one
       Jinja for it, and Home Assistant renders it as it's built: its value now, whether it's available, and
       what it reads. Saved through Home Assistant's own template helper flow (state and availability), into
       the open function; Explain shows it step by step. On a wide screen the questions sit beside what it
       makes (the studio's canvas); on a phone they're one outline, top to bottom. Owns _tsw (PARTS).
       ====================================================================================================== */

    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._tsw = null; this._twHeld = null; },
        actions: {
          // (0.37.0) asked for with no goal while an unsaved one is kept: that one, with Start over
          'tw-open': (el) => { if (!el.dataset.kind && this._twHeld) this._showPage({ page: 'studio', parts: [] }); else this._twOpen({ goal: el.dataset.kind || null }); },
          'tw-mode': (el) => { this._twMode(el.dataset.v); },
          // 0.20.1: Explain a template you have, from the studio (it left the sidebar's Tools)
          'tw-explain-any': () => { this._txOpen({}); },
          'tw-ctype': (el) => { this._twAct('ctype', el); },
          'tw-goal': (el) => { this._twGoal(el.dataset.goal); },
          'tw-goal-change': () => { if (this._tsw) { this._tsw.goalOpen = true; this._twDraw(); } },
          'tw-by': (el) => { this._twBy(el.dataset.by); },
          'tw-ent': (el) => { this._twEnt(el.dataset.k, el.dataset.one === '1'); },
          'tw-showall': (el) => { this._twAct('showall', el); },
          'tw-src-tog': (el) => { this._twAct('src-tog', el); },
          'tw-ex-del': (el) => { this._twAct('ex-del', el); },
          'tw-state': (el) => { this._twState(el.dataset.st); },
          'tw-neg': (el) => { this._twAct('neg', el); },
          'tw-pick': (el) => { this._twAct('pick', el); },
          'tw-sort': (el) => { this._twAct('sort', el); },
          'tw-combine': (el) => { this._twCombine(el.dataset.c); },
          'tw-math': (el) => { this._twAct('math', el); },
          'tw-swap': (el) => { this._twAct('swap', el); },
          'tw-missing': (el) => { this._twMissing(el.dataset.m); },
          'tw-cmp-off': () => { this._twCmpOff(); },
          'tw-row-add': () => { this._twRowAdd(); },
          'tw-kind': (el) => { this._twAct2('kind', el); },
          'tw-act-clear': (el) => { this._twAct2('act-clear', el); },
          'tw-sun': (el) => { this._twAct2('sun', el); },
          'tw-rem-to': (el) => { this._twAct2('rem-to', el); },
          'tw-rem-keep': (el) => { this._twAct2('rem-keep', el); },
          'tw-rm-mode': (el) => { this._twAct2('rm-mode', el); },
          'tw-rm-kind': (el) => { this._twAct2('rm-kind', el); },
          'tw-num': (el) => { this._twAct('num', el); },
          'tw-unit': (el) => { this._twAct('unit', el); },
          'tw-dir': (el) => { this._twAct('dir', el); },
          'tw-out': (el) => { this._twAct('out', el); },
          'tw-since-any': (el) => { this._twAct('since-any', el); },
          'tw-since-state': (el) => { this._twAct('since-state', el); },
          'tw-scale': (el) => { this._twAct('scale', el); },
          'tw-day': (el) => { this._twAct('day', el); },
          'tw-month': (el) => { this._twAct('month', el); },
          'tw-weekend': (el) => { this._twAct('weekend', el); },
          'tw-op': (el) => { this._twAct('op', el); },
          'tw-crow-add': (el) => { this._twAct('crow-add', el); },
          'tw-grp-add': (el) => { this._twAct('grp-add', el); },
          'tw-crow-del': (el) => { this._twAct('crow-del', el); },
          'tw-mrow-add': (el) => { this._twAct('mrow-add', el); },
          'tw-mrow-del': (el) => { this._twAct('mrow-del', el); },
          'tw-attr-add': (el) => { this._twAct('attr-add', el); },
          'tw-attr-del': (el) => { this._twAct('attr-del', el); },
          'tw-trig-add': (el) => { this._twAct('trig-add', el); },
          'tw-trig-del': (el) => { this._twAct('trig-del', el); },
          'tw-row-del': (el) => { this._twRowDel(+el.dataset.i); },
          'tw-wmode': (el) => { this._twWmode(el.dataset.v); },
          'tw-dest': (el) => { if (this._tsw) { this._tsw.dest = el.dataset.v; this._twDraw(); } },
          'tw-as': (el) => { if (this._tsw) { this._tsw.as = el.dataset.v; this._twDraw(); } },
          'tw-explain': () => { this._twExplain(); },
          'tw-sandbox': () => { this._twSandbox(); },
          'tw-yaml': () => { this._twYaml(); },
          'tw-save': () => this._twSave(),
          'tw-see': () => this._twSave(true),
          // (0.37.0) Custom Jinja: a trap's fix; an action as Home Assistant's own steps; the helper made for this goal
          'tw-fix': (el) => { this._twFix(el); },
          'tw-fix-a': (el) => { this._twFix(el); },
          'tw-act-steps': (el) => { this._twAct2('act-steps', el); },
          'tw-better': (el) => { window.open('/config/helpers/add?domain=' + encodeURIComponent(el.dataset.v), '_blank', 'noopener'); },
          'tw-from-box': () => { if (this._sel) this._twFromBox(this._sel); },
          // (0.37.0) from the sandbox back to the template being made
        },
        change: (t) => this._twChange(t),
        input: (t) => this._twInput(t),
        pages: { studio: { draw: () => this._twPage(), title: () => ({ icon: 'mdi:code-braces-box', text: T('tw_h') }), left: () => this._twClosed() } },
      };
    },
    // (0.37.0) Template Studio is a page (/-/studio). What's being made is the page's own (not the address's): it stays
    // while the page shows, a dialog over it included (Explain), and its preview is given up when the page is left.
    _twOpen(opt = {}) {
      this._closeMenu();
      // (asked for from a dialog, Explain or the Recipes gallery: that closes; the studio is a page)
      if (!this._$.modal.hidden) this._closeModal();
      this._twClosed();
      // (asked for anew: the one kept from before goes)
      this._twHeld = null;
      const spec = opt.spec ? tplCleanSpec(opt.spec) : null;
      this._tsw = {
        start: { goal: opt.goal || null, custom: !!opt.custom, spec: !!spec },
        on: opt.on || null,
        mode: opt.custom ? 'custom' : 'guided',
        customState: opt.customState || '',
        customAvail: opt.customAvail || '',
        customIcon: opt.customIcon || '',
        customType: opt.customType || 'text',
        // (0.37.0) the result type follows what the template gives until the person picks one
        typeAuto: !opt.customType,
        customYaml: !!opt.customYaml,
        useYaml: !!(opt.useYaml || opt.yamlEdit),
        yamlEdit: !!opt.yamlEdit,
        delayOn: opt.delayOn || '',
        delayOff: opt.delayOff || '',
        autoOff: opt.autoOff || '',
        customTraps: [],
        icon: opt.icon || opt.customIcon || '',
        availOverride: opt.availOverride || '',
        extra: opt.extra || {},
        attrs: opt.attrs ? opt.attrs.map((a) => [...a]) : (spec && spec.extraAttrs ? spec.extraAttrs.map((a) => [...a]) : []),
        trigs: opt.trigs ? opt.trigs.map((t) => Object.assign({}, t)) : (spec && spec.triggers ? spec.triggers.map((t) => Object.assign({}, t)) : []),
        showAll: false,
        goal: opt.goal || (spec ? tplGoalOf(spec) : null),
        spec,
        key: opt.key || null,
        entryId: opt.entryId || null,
        name: opt.name || '',
        name0: opt.name || '',
        unit: opt.unit || '',
        dc: opt.dc || '',
        sc: opt.sc || '',
        filter: '',
        seq: 0,
        live: null,
        members: null,
        all: null,
        busy: false,
        err: '',
        pflow: null,
        punsub: null,
        preview: null,
        dest: opt.dest || 'helper',
        fn: opt.fn !== undefined ? opt.fn : ((this._data && this._data.ui.current) || ''),
        kind: opt.kind || null,
        acts: opt.acts || {},
        nmin: opt.nmin ?? '', nmax: opt.nmax ?? '', nstep: opt.nstep ?? '',
        uid: opt.uid || ('fb_' + Math.random().toString(16).slice(2, 10)),
        wmode: spec && spec.bands ? 'bands' : spec && spec.combine === 'text' ? 'text' : 'words',
        crows: spec && spec.src.conds ? spec.src.conds.map(toCrow) : [{ kind: 'state', id: '', state: 'on', not: false }],
        mrows: spec && spec.src.parts ? spec.src.parts.map((p) => (p.text !== undefined ? { kind: 'text', text: p.text } : { kind: 'value', id: p.id, attr: p.attr || '' })) : [{ kind: 'text', text: '' }, { kind: 'value', id: '', attr: '' }],
        wrows: spec && spec.words ? spec.words.map((w) => [...w]) : [],
        brows: spec && spec.bands ? spec.bands.map((b) => [String(b[0]), b[1]]) : [],
        auto: opt.auto || '',
        as: opt.as || 'condition',
        varName: opt.varName || '',
        autoCfg: null,
        autoErr: '',
        place: opt.place != null ? opt.place : -1,
        // (0.37.0) the template it is to replace, by where it is and what it says (found once the automation is read)
        placeOf: opt.placeOf || null,
      };
      this._showPage({ page: 'studio', parts: [] });
    },
    // the page drawn: what _twOpen set up, or (arrived by its address) an empty studio; its frame once, then only what's
    // in it, so the column drawn again leaves a field being typed in, a picker and the preview as they are
    _twPage() {
      // (0.37.0) left without saving (Try in sandbox, another page, Back): what was being made is here again
      const held = !this._tsw && this._twHeld && !this._twHeld.saved && this._twHeld;
      if (held) {
        this._twHeld = null;
        this._tsw = held;
        Object.assign(held, { shown: false, busy: false, err: '', preview: null, start: { goal: null, custom: held.mode === 'custom', spec: true } });
        if (held.again) held.again = false; else this._toast(T('tw_restored'), [{ text: T('tw_start_over'), fn: () => this._twOpen({}) }]);
      }
      if (!this._tsw) { this._twOpen({}); return; }
      const tw = this._tsw;
      if (tw.shown && this._$.page.querySelector('.twdlg')) return;
      tw.shown = true;
      this._twShow();
      this._$.page.scrollTop = 0;
      if (tw.auto) {
        const a = tw.auto;
        this._twReadAutoCfg(a).then((r) => {
          if (this._tsw !== tw || tw.auto !== a) return;
          tw.autoCfg = r.cfg || null; tw.autoErr = r.err || '';
          if (tw.placeOf && tw.autoCfg) tw.place = this._twPlaceAt(tplFields(tw.autoCfg), tw.placeOf);
          this._twDraw();
        });
      }
      const st = tw.start;
      if (!st.spec && !st.custom && st.goal && GOALS.some((g) => g.id === st.goal)) { this._twGoal(st.goal); return; }
      // (a preview being given up by the leaving goes first)
      Promise.resolve(tw.stopping).then(() => { if (this._tsw === tw) this._twRun(); });
    },
    // which of an automation's templates is the one picked: at its place, or the only one saying the same; else none
    _twPlaceAt(fields, pick) {
      if (!pick) return -1;
      const same = fields.map((f, i) => [f, i]).filter(([f]) => f.template === pick.template);
      const at = pick.path ? same.find(([f]) => JSON.stringify(f.path) === JSON.stringify(pick.path)) : null;
      const found = at || (same.length === 1 ? same[0] : null);
      return found ? found[1] : -1;
    },

    async _twReadAutoCfg(key) {
      if (!key || !/^(automation|script)\./.test(key)) return { err: T('tw_auto_not_ui') };
      const isScript = key.startsWith('script.'), dom = isScript ? 'script' : 'automation';
      const reg = this._entMap && this._entMap.get(key);
      const cached = await this._fetchConfig(key);
      const cfgId = isScript ? ((reg && reg.unique_id) || key.slice(7)) : ((reg && reg.unique_id) || (cached && cached.id));
      if (!cfgId) return { err: T('tw_auto_not_ui') };
      const raw = await this._api('GET', `config/${dom}/config/${encodeURIComponent(cfgId)}`, undefined, { optional: 'checks if the automation or script is UI-editable', fallback: null });
      if (!raw || typeof raw !== 'object') return { err: T('tw_auto_not_ui') };
      if (raw.use_blueprint) return { err: T('comes_from_a_blueprint_its', { name: this._nameOf(key) }) };
      // (0.39.2) what is edited of it and not deployed goes on: into that, over what that was made on
      const row = this._draftHome(key, this._data.ui.current) ? this._draftRow(key) : null, on = row && row.kind === 'logic' ? row : null;
      return { cfg: on ? on.draft : raw, on: on ? on.base : raw, moved: !!on && canon(on.base) !== canon(raw), cfgId, dom, isScript };
    },

    // a template helper (UI or YAML, guided or custom): reopened in Template Studio without losing its unique_id
    async _twFromHelper(n, customOvr = null) {
      const res = await this._ws({ type: 'functions_board/sources', entity_ids: [n.key], include_templates: true }, { optional: 'an entity that isn\'t a template helper has no templates to give', fallback: null });
      const info = res && res.sources && res.sources[n.key];
      const t = Object.assign({}, info && info.templates);
      // (0.39.2) edited already and not deployed: it goes on from there
      const row = this._draftRow(n.key), kept = row && row.kind === 'entry' ? row : null;
      const read0 = kept ? await this._w.flowRead(kept.entry, { optional: 'its form can\'t be read: it opens as it is saved', fallback: null }) : null, had0 = read0 ? flowValues(flowFill(read0.schema, kept.draft)).flat : null;
      if (had0) { t.state = had0.state || ''; t.availability = had0.availability || ''; if (had0.icon !== undefined) t.icon = had0.icon; t.delay_on = ''; t.delay_off = ''; }
      // (opened from Explain, which shows what is saved: what is edited of it already stands in for that)
      if (had0 && customOvr && norm(String(customOvr.state || '')) === norm(String(flowValues(flowFill(read0.schema, kept.base)).flat.state || ''))) customOvr = Object.assign({}, customOvr, { state: t.state, avail: t.availability }, had0.icon !== undefined ? { icon: had0.icon } : {});
      const rule = (info && info.rule && info.rule.kind === 'template' && info.rule) || {};
      const state = customOvr && customOvr.state !== undefined ? customOvr.state : (t.state || rule.state || '');
      const avail = customOvr && customOvr.avail !== undefined ? customOvr.avail : (t.availability || (kept ? '' : rule.availability) || '');
      const st = this._hass.states[n.key], a = (st && st.attributes) || {}, e = this._entMap.get(n.key);
      const kind = n.key.split('.')[0];
      const entryId = (e && e.config_entry_id) || t.entry_id || null;
      const isYaml = !entryId && (!!Object.keys(t).length || !!rule.state);
      if (!state && !t.action_only && !isYaml && !customOvr) return false;
      let spec = null;
      if (!customOvr && state && !t.triggered) {
        const bld = (kept && kept.spec) || (this._bldEntry && this._bldEntry(n.key));
        if (bld && bld.kind === 'blocks' && bld.spec) {
          const cm = tplCompile(bld.spec);
          if (cm && norm(cm.state) === norm(state) && (cm.availability ? norm(cm.availability) : '') === (avail ? norm(avail) : '')) spec = cm.spec;
        }
        if (!spec) spec = await this._twRead(state, avail);
      }
      if (!spec && !isYaml && !t.action_only && !customOvr) return false;
      const iconVal = customOvr && customOvr.icon !== undefined ? customOvr.icon : (t.icon || '');
      const more = {
        uid: t.unique_id || (e && e.unique_id) || undefined,
        icon: iconVal,
        customIcon: iconVal,
        attrs: Object.entries(t.attributes || {}),
        trigs: Array.isArray(t.triggers) ? t.triggers : [],
        delayOn: t.delay_on || '',
        delayOff: t.delay_off || '',
        autoOff: t.auto_off || '',
        extra: Object.assign({}, t.extras || {}),
        useYaml: isYaml,
        yamlEdit: isYaml,
      };
      if (Array.isArray(more.extra.fan_speeds)) more.extra.fan_speeds = more.extra.fan_speeds.join(', ');
      // (0.36.12) its options form as it is on opening: what Update is saved over (lib/change.js's `on`)
      const read = read0 || !entryId ? read0 : await this._w.flowRead(entryId, { optional: 'a helper whose form can\'t be read opens without its actions', fallback: null }), form = read && had0 ? Object.assign({}, read, { flat: had0 }) : read;
      if (form) more.on = kept ? kept.base : form.values;
      if (TPL_KINDS[kind] && entryId) {
        if (form) {
          const had = form.flat;
          more.acts = {};
          (TPL_KINDS[kind].acts || []).forEach((k) => { if (had[k]) { const r = tplActionRead(had[k]); more.acts[k] = r || { raw: had[k] }; } });
          if (TPL_KINDS[kind].extras) {
            TPL_KINDS[kind].extras.forEach((ek) => {
              if (had[ek] != null && had[ek] !== '') {
                more.extra[ek] = Array.isArray(had[ek]) ? had[ek].join(', ') : (typeof had[ek] === 'boolean' ? had[ek] : String(had[ek]));
              }
            });
          }
          if (kind === 'binary_sensor') {
            if (had.delay_on) more.delayOn = tplDurStr(had.delay_on);
            if (had.delay_off) more.delayOff = tplDurStr(had.delay_off);
          }
          if (kind === 'number') Object.assign(more, { nmin: had.min ?? '', nmax: had.max ?? '', nstep: had.step ?? '' });
        }
      }
      // (what its form says, where there is one: a state says it a moment later, and not all of it)
      const is = form ? form.flat : a;
      const base = { key: n.key, entryId, kind, name: (kept && kept.named) || a.friendly_name || n.name, unit: is.unit_of_measurement || '', dc: is.device_class || '', sc: is.state_class || '' };
      if (spec) {
        this._twOpen(Object.assign({ spec }, base, more));
      } else {
        const kSpec = TPL_KINDS[kind];
        const ctype = kind === 'button' ? 'action'
          : (kSpec && kSpec.types.length === 1) ? kSpec.types[0]
          : a.device_class === 'timestamp' ? 'timestamp'
          : (a.unit_of_measurement || a.state_class) ? 'number'
          : 'text';
        this._twOpen(Object.assign({ custom: true, customState: state, customAvail: avail, customType: ctype, customYaml: !!t.triggered }, base, more));
      }
      return true;
    },
    // a state and availability template read back as a spec, from Home Assistant's trees of them
    async _twRead(state, avail) {
      const parse = (template) => this._ws({ type: 'functions_board/template_parse', template }, { fallback: null });
      const [ps, pa] = await Promise.all([parse(state), avail && avail.trim() ? parse(avail) : Promise.resolve(null)]);
      if (!ps || !ps.ok || (avail && avail.trim() && (!pa || !pa.ok))) return null;
      return tplDecompile(ps, pa);
    },

    _twGoal(id) {
      const tw = this._tsw, g = GOALS.find((x) => x.id === id);
      if (!tw || !g) return;
      const keep = tw.spec && tw.spec.src;
      const base = JSON.parse(JSON.stringify(g.spec));
      // keep what it reads when the new goal reads the same kind of thing
      const fixed = (b) => ['entity', 'clock', 'conds', 'message', 'sun'].includes(b);
      if (keep && base.src && !fixed(base.src.by) && !fixed(keep.by)) base.src = keep;
      if (keep && !base.src && !fixed(keep.by)) base.src = keep;
      if (keep && base.src && base.src.by === 'entity' && keep.by === 'entity') base.src = keep;
      if (!base.src) base.src = { by: 'label', id: (this._labelMap.has(this._data.ui.current) && this._data.ui.current) || (this._labels[0] && this._labels[0].label_id) || '' };
      tw.goal = id;
      tw.goalOpen = false;
      tw.offText = null;
      tw.offDir = null;
      tw.remKeep = null;
      if (!tw.entryId) { tw.dc = ''; tw.unit = ''; tw.sc = ''; tw.kind = null; tw.acts = {}; tw.nmin = ''; tw.nmax = ''; tw.nstep = ''; }
      tw.spec = tplCleanSpec(base);
      if (id === 'above' && tw.spec.cmp) tw.spec.cmp = { op: 'gt', value: 0 };
      if (id === 'since' && tw.spec.src && tw.spec.src.id) tw.spec.state = this._twSinceDefault(tw.spec.src.id);
      if (id === 'logic') { tw.crows = [{ kind: 'state', id: '', state: 'on', not: false }]; }
      if (id === 'message') { tw.mrows = [{ kind: 'text', text: '' }, { kind: 'value', id: '', attr: '' }]; }
      if (id === 'words') {
        tw.wmode = 'words'; tw.wrows = (tw.spec.words || []).map((w) => [...w]); tw.brows = [];
        if (tw.spec.src.id) { this._twRowsFor(tw.spec.src.id); this._twRows(); return; }
      }
      this._twChanged(true);
    },

    // the spec changed: draw it again and ask Home Assistant what it gives
    _twChanged(now) {
      if (!this._tsw) return;
      this._tsw.err = '';
      this._twDraw();
      if (now) this._twRun(); else this._clock.after('tw-run', 350, () => this._twRun());
    },
    _twSet(fn) {
      const tw = this._tsw;
      if (!tw || !tw.spec) return;
      const s = JSON.parse(JSON.stringify(tw.spec));
      fn(s);
      // a cmp the person set stays, even at 0 (the clean spec makes a count's > 0 "any": that's the yes or no goal)
      tw.spec = tplCleanSpec(s);
      if (tw.goal === 'count' && ['any', 'none'].includes(tw.spec.combine)) { tw.spec.cmp = { op: tw.spec.combine === 'none' ? 'eq' : 'gt', value: 0 }; tw.spec.combine = 'count'; }
      this._twChanged(false);
    },

    _twShow() {
      const tw = this._tsw, m = this._$.page;
      if (!tw) return;
      m.innerHTML = leadKept(m, page({ phone: this._compact, help: 'template-studio', cls: 'twdlg', title: tw.key ? T('tw_h_of', { name: esc(tw.name) }) : '', lead: T('tw_lead'),
        body: `<div class="twmodebar"></div>
          <div class="twgrid">
            <div class="twnowbox" aria-live="polite"></div>
            <ol class="twout" aria-label="${esc(T('tw_outline_a11y'))}"></ol>
            <div class="twtplbox"></div>
          </div>
          <div class="aval" role="alert"></div>`,
        foot: dialogFoot({
          left: [btn({ kind: 'text', act: 'tw-explain', icon: 'mdi:text-box-search-outline', text: T('tw_explain') }),
            btn({ kind: 'text', act: 'tw-sandbox', icon: 'mdi:flask-outline', text: T('tw_try_sandbox'), title: T('tw_try_sandbox_t') })],
          beside: { act: 'tw-see', text: T('cmp_pre_see'), title: T('tw_see_t') },
          cancel: false, primary: { act: 'tw-save', text: tw.entryId ? T('tw_update') : T('tw_save'), disabled: true }, reason: ' ',
        }),
      }));
      this._twDraw();
    },

    _twDraw() {
      const tw = this._tsw, m = this._$.page;
      if (!tw || !m.querySelector('.twdlg')) return;
      // Guided or Custom: a setting of the studio, so a segmented control; Explain any template beside it
      this._put(m.querySelector('.twmodebar'), seg({ act: 'tw-mode', value: tw.mode, label: T('tw_mode_a'), options: [['guided', T('tw_mode_guided')], ['custom', T('tw_mode_custom')]] })
        + btn({ kind: 'text', act: 'tw-explain-any', icon: 'mdi:text-box-search-outline', text: T('tw_explain_any'), title: T('tw_explain_any_t') }));
      this._put(m.querySelector('.twout'), tw.mode === 'custom' ? this._twCustomOutline() : this._twOutline());
      this._twMountSelectors();
      const [now, tpl] = this._twRight();
      this._put(m.querySelector('.twnowbox'), now);
      this._put(m.querySelector('.twtplbox'), tpl);
      const save = m.querySelector('[data-act="tw-save"]'), ex = m.querySelector('[data-act="tw-explain"]'), y = m.querySelector('[data-act="tw-yaml"]'), sb = m.querySelector('[data-act="tw-sandbox"]');
      const made = this._twMade(), ready = !!made;
      if (ex) ex.disabled = !ready;
      if (y) y.disabled = !ready;
      if (sb) sb.disabled = !ready || !this._model;
      const toAuto = tw.dest === 'automation' && ready && !this._twIsYaml(made);
      const yamlOnly = ready && this._twIsYaml(made);
      // (0.39.2) in a function: saved with what else is changed there, for its Deploy; what comes of it can be looked at first, and needn't be
      const waits = ready && !yamlOnly && !!(toAuto ? tw.auto && this._draftHome(tw.auto, this._data.ui.current) : tw.entryId && tw.key && this._draftHome(tw.key, tw.fn || this._data.ui.current)), see = m.querySelector('[data-act="tw-see"]');
      if (save) save.querySelector('span').textContent = yamlOnly ? (tw.yamlEdit ? T('tw_reload_check') : T('tw_reload_find')) : waits ? T('tw_keep') : toAuto ? T('tw_add_auto') : tw.entryId ? T('tw_update') : T('tw_save');
      const lacks = ready && !toAuto && !yamlOnly && this._twHelper(made).missing.length > 0;
      // the one primary is off with its reason (0.21.0)
      const reason = !ready ? (tw.mode === 'custom' ? T('tw_why_write') : T('tw_why_make')) : tw.busy ? T('tw_why_busy') : lacks ? T('tw_why_lacks')
        : toAuto && !tw.auto ? T('tw_why_auto') : toAuto && tw.autoErr ? T('tw_why_auto_err') : toAuto && this._twAs() === 'replace' && !(tw.place >= 0) ? T('tw_why_place') : '';
      if (save) save.disabled = !!reason;
      if (see) { see.hidden = !waits; see.disabled = !!reason; }
      const why = m.querySelector('#fbdlgwhy');
      if (why) why.textContent = reason;
      const v = m.querySelector('.aval');
      if (v) v.textContent = tw.err || (toAuto ? tw.autoErr || '' : '');
    },
    _twIsYaml(made = this._twMade()) {
      const tw = this._tsw;
      return !!(tw && made && (made.yaml || tw.useYaml || tw.yamlEdit));
    },

    // what the spec (or Custom Jinja editor) makes, once it has something valid
    _twMade() {
      const tw = this._tsw;
      if (!tw) return null;
      if (tw.mode === 'custom') {
        const state = (tw.customState || '').trim();
        const isBtn = tw.kind === 'button';
        if (!state && !isBtn) return null;
        const avail = isBtn ? null : ((tw.customAvail || '').trim() || null);
        // (triggers from Home Assistant's own editor are its own to check: kept as it gave them)
        const cleanedTrigs = !tw.customYaml ? [] : tw.trigsRaw ? tw.trigs.filter((x) => x && typeof x === 'object') : tw.trigs.map(tplCleanTrigger).filter(Boolean);
        const trigs = tw.customYaml ? (cleanedTrigs.length ? cleanedTrigs : [{ trigger: 'state', entity_id: 'sun.sun' }]) : null;
        return {
          state,
          availability: avail,
          type: isBtn ? 'action' : (tw.customType || 'text'),
          yaml: !!tw.customYaml,
          triggers: trigs,
          trigger: trigs ? trigs[0] : null,
          outKind: tw.customType === 'bool' ? 'binary_sensor' : 'sensor',
          extraAttrs: tw.attrs.filter((a) => a[0] && a[1]),
          spec: null,
        };
      }
      const s = tw.spec;
      if (!s) return null;
      const src = s.src;
      if (src.by === 'entity' && !src.id) return null;
      if (src.by === 'group' && !src.id && !(src.ids && src.ids.length)) return null;
      if (src.by === 'conds' && !src.conds.length) return null;
      if (src.by === 'message' && !src.parts.length) return null;
      if (src.by === 'entities' && !src.ids.length) return null;
      if (['label', 'area', 'floor', 'device', 'integration'].includes(src.by) && !src.id && !(src.ids && src.ids.length)) return null;
      if (badWindow(s)) return null;
      // (0.37.1b5) "Keep another entity's value" picked with no entity yet: nothing made (the answers read as "keep
      // the time", and Save made a timestamp sensor)
      if (s.combine === 'remember' && tw.remKeep === 'value' && !(s.keep === 'value' && s.of)) return null;
      return tplCompile(s);
    },

    // ---- what it makes, beside the questions: Home Assistant's value now, and the template
    _twRight() {
      const tw = this._tsw, made = this._twMade();
      if (!made) return [`<div class="tspane"><div class="muted">${tw.mode === 'custom' ? T('tw_custom_h') : tw.spec ? T('tw_need_source') : T('tw_pick_goal')}</div></div>`, ''];
      const l = tw.live;
      const val = (r, type) => (!r ? `<span class="muted">${T('tx_reading')}</span>` : r.error ? `<span class="txbadv">${esc(T('tx_cant', { error: r.error }))}</span>` : `<code class="twval">${esc(this._twShown(r.result, type))}</code>`);
      const unit = made.type === 'number' ? (this._tsw.unit || this._twUnit()) : '';
      const pv = tw.preview;
      const avail = (tw.mode === 'custom' ? tw.customAvail : tw.availOverride) || made.availability;
      // Home Assistant's own preview of the entity, when it has one; else the template's value as rendered
      const big = pv && !pv.error
        ? `<code class="twval">${esc(this._twPreviewText(pv, made.type))}</code>`
        : `${val(l && l.state, made.type)}${unit && l && l.state && !l.state.error && l.state.result != null ? ` <span class="muted">${esc(unit)}</span>` : ''}`;
      const pvHtml = !pv ? '' : pv.error ? `<div class="hint txbadv">${T('tw_preview_cant')} ${esc(pv.error)}</div>` : `<div class="hint twpvh">${T('tw_preview_h')}</div>`;
      const custBtn = tw.mode === 'guided' ? btn({ kind: 'text', act: 'tw-mode', data: { v: 'customize' }, icon: 'mdi:pencil-outline', text: T('tw_customize'), cls: 'twcust' }) : '';
      // (0.37.0) Custom Jinja: beside the editor is what Explain says of it, as it's typed (in place of the template
      // written out a second time)
      const cx = tw.mode === 'custom' ? tw.cx : null;
      const exPane = cx ? `<div class="tspane txin">
          <div class="tsphead"><span>${T('tw_ex_h')}</span><span class="tsphb">${btn({ kind: 'icon', act: 'tw-yaml', icon: 'mdi:content-copy', label: T('tw_yaml'), title: T('tw_yaml_t') })}</span></div>
          ${this._txSumHtml(cx)}
          <div class="txtraps">${this._txTrapsHtml(cx, 'studio')}${(cx.atraps || []).length ? this._txTrapsHtml(Object.assign({}, cx, { traps: cx.atraps }), 'studio-avail').replace(T('tx_traps_h'), T('tw_ex_avail_h')) : ''}</div>
          ${this._txStepsHtml(cx)}
        </div>` : null;
      if (exPane) {
        return [`<div class="tspane">
          <div class="tsphead"><span>${T('tw_now_h')}</span></div>
          <div class="twbig">${big}</div>${pvHtml}
          ${avail ? `<div class="hint">${T('tw_avail_now')} ${val(l && l.avail, 'yesno')}</div>` : ''}
          <div class="hint">${typeWords(made.type)}</div>${this._twIsoHtml(made.type, pv, l)}
        </div>`, exPane];
      }
      return [`<div class="tspane">
          <div class="tsphead"><span>${T('tw_now_h')}</span></div>
          <div class="twbig">${big}</div>${pvHtml}
          ${avail ? `<div class="hint">${T('tw_avail_now')} ${val(l && l.avail, 'yesno')}</div>` : ''}
          <div class="hint">${typeWords(made.type)}</div>${this._twIsoHtml(made.type, pv, l)}
        </div>`, `<div class="tspane">
          <div class="tsphead"><span>${T('tw_tpl_h')}</span><span class="tsphb">${custBtn}${btn({ kind: 'icon', act: 'tw-yaml', icon: 'mdi:content-copy', label: T('tw_yaml'), title: T('tw_yaml_t') })}</span></div>
          <label class="txlab">${T('ts_src_state')}</label><pre class="twcode">${esc(made.state)}</pre>
          ${avail ? `<label class="txlab">${T('ts_src_avail')}</label><pre class="twcode">${esc(avail)}</pre>` : ''}
          <div class="hint">${T('tw_tpl_note')}</div>
        </div>`];
    },
    // a time as it's kept (ISO), under the same time in the person's words
    _twIsoHtml(type, pv, l) {
      if (type !== 'timestamp') return '';
      const raw = pv && !pv.error ? pv.state : l && l.state && !l.state.error ? l.state.result : null;
      return raw && !Number.isNaN(+new Date(raw)) ? `<div class="hint twisoh">${T('tw_iso_now')} <code class="twiso">${esc(String(raw))}</code></div>` : '';
    },
    _twPreviewText(pv, type) {
      const st = pv.state;
      if (st === 'unavailable') return T('tw_unavailable');
      if (st === 'unknown' || st == null) return T('tw_unknown');
      if (type === 'bool') return st === 'on' || st === 'locked' || st === 'open' ? T('tw_on') : T('tw_off');
      if (type === 'timestamp') { const d = new Date(st); return Number.isNaN(+d) ? st : dateText(+d); }
      const u = pv.attributes && pv.attributes.unit_of_measurement;
      return u ? `${st} ${u}` : st;
    },
    _twShown(r, type) {
      if (type === 'timestamp' && r) { const d = new Date(r); return Number.isNaN(+d) ? String(r) : dateText(+d); }
      if (type === 'yesno') return r === true || r === 'True' ? T('tw_yes') : T('tw_no');
      if (r == null || r === 'None') return T('tw_unknown');
      if (type === 'bool' || typeof r === 'boolean') return r === true || r === 'True' ? T('tw_on') : T('tw_off');
      if (typeof r === 'string') return r === '' ? T('tw_empty_text') : r;
      return String(r);
    },

    // Home Assistant renders it: the value, the availability, and the set's members (narrowed and not)
    async _twRun() {
      const tw = this._tsw;
      if (!tw || (tw.mode !== 'custom' && !tw.spec)) return;
      const seq = ++tw.seq, made = this._twMade();
      const live = () => this._tsw === tw && seq === tw.seq && !!this._$.page.querySelector('.twdlg');
      const r = (t) => this._renderRaw(t).then((v) => ({ result: v }), (e) => ({ error: errText(e) }));
      const ids = (t) => this._renderRaw(`{{ ${t} | map(attribute='entity_id') | list | tojson }}`).then((v) => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return null; } }, () => null);
      const avail = made && ((tw.mode === 'custom' ? tw.customAvail : tw.availOverride) || made.availability);
      const set = tw.spec ? tplSetOf(tw.spec) : null, whole = tw.spec ? tplSetOf(tw.spec, false) : null;
      const lintP = Promise.resolve(null);
      if (tw.mode === 'custom' && made && made.state) this._twCxLook(tw, live, avail || '');
      const [state, av, members, all, parsed] = await Promise.all([
        made && made.state ? r(made.state) : null,
        avail ? r(avail) : null,
        made && set ? ids(set) : null,
        made && whole ? ids(whole) : null,
        lintP,
      ]);
      if (!live()) return;
      tw.live = made ? { state, avail: av } : null;
      // (0.37.0) Custom Jinja: the result type is what Home Assistant gave, until the person says
      if (tw.mode === 'custom' && tw.typeAuto && tw.kind !== 'button' && state && !state.error) {
        const r = state.result, t = typeof r === 'boolean' ? 'bool' : (typeof r === 'number' || (typeof r === 'string' && isNum(r))) ? 'number'
          : typeof r === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(r) && !Number.isNaN(+new Date(r)) ? 'timestamp' : 'text';
        tw.customType = t;
      }
      tw.members = members || (made && tw.spec && tw.spec.src.by === 'entity' ? [tw.spec.src.id] : null);
      tw.all = all || tw.members;
      this._twDraw();
      const k = this._twKind(), made2 = this._twMade();
      if (made2 && !this._twIsYaml(made2) && !(TPL_KINDS[k] && TPL_KINDS[k].noPreview)) this._twPreview(made2);
      else if (tw.pflow || tw.punsub || tw.preview || tw.plock) { tw.preview = null; this._twDraw(); this._twPreviewStop(false, tw); }
    },

    // (0.37.0) Custom Jinja as Explain sees it: the same look (its steps and their values, what it needs from a run,
    // What if, the traps with their fixes), kept on the studio's own state and drawn in its right-hand pane
    _twCxLook(tw, live, avail) {
      const cx = tw.cx || (tw.cx = { vars: null, varsNote: '', varsErr: '', varsOpen: false, varsText: '', wi: null, traps: [], atraps: [], values: {}, errors: {}, parsed: null, ex: null, now: null, listeners: null, redraw: () => { if (this._tsw === tw) this._twDraw(); } });
      cx.text = tw.customState || '';
      // an automation's or a script's template: its last run can give what only a run has
      cx.key = tw.dest === 'automation' && tw.auto ? tw.auto : null;
      this._txAnalyse(cx, live);
      // the availability template's traps too
      cx.atraps = []; cx.aparsed = null;
      if (avail.trim()) {
        this._ws({ type: 'functions_board/template_parse', template: avail }, { optional: 'the availability template is looked at when it parses', fallback: null }).then((p) => {
          if (!live() || !p || !p.ok) return;
          cx.aparsed = p;
          cx.atraps = tplTraps(p, { exists: (id) => !!this._hass.states[id] || this._entMap.has(id) });
          if (cx.atraps.length) cx.redraw();
        });
      }
    },
    _twCx() { const tw = this._tsw; return tw && tw.mode === 'custom' && tw.cx && this._$.page.querySelector('.twdlg') ? tw.cx : null; },
    _twCxRun() { this._twRun(); },
    // a trap's fix, made to the template (or the availability template) being written
    _twFix(el) {
      const tw = this._tsw, cx = tw && tw.cx, avail = el.dataset.act === 'tw-fix-a';
      const t = cx && (avail ? cx.atraps : cx.traps)[+el.dataset.i], p = cx && (avail ? cx.aparsed : cx.parsed);
      if (!t || !t.fix || !p || !p.ok) return;
      if (avail) tw.customAvail = tplFix(p.source, t.fix.edits); else tw.customState = tplFix(p.source, t.fix.edits);
      this._toast(T('tx_fixed'));
      this._twChanged(true);
    },
    // (0.37.0) a goal Home Assistant has a helper made for: said, with the way to it, beside "make a template anyway"
    _twBetterHtml() {
      const tw = this._tsw, s = tw.spec;
      if (!s || tw.key || !this._twMade()) return '';
      const plain = !s.attr && !s.scale && !s.neg && !s.num && !(s.exclude && s.exclude.length);
      let k = null;
      if (tw.goal === 'yesno' && s.combine === 'any' && plain && s.src.by === 'entities' && s.state.length === 1 && s.state[0] === 'on') k = 'group';
      else if (tw.goal === 'number' && plain && s.src.by === 'entities' && ['average', 'median', 'min', 'max', 'sum'].includes(s.combine)) k = 'min_max';
      else if (tw.goal === 'above' && plain && s.src.by === 'entity' && !s.src.attr && s.cmp) k = 'threshold';
      if (!k) return '';
      const words = { group: T('tw_better_group'), min_max: T('tw_better_min_max'), threshold: T('tw_better_threshold') }[k];
      return `<div class="twbetter" data-key="tw-better"><ha-icon icon="mdi:lightbulb-on-outline" aria-hidden="true"></ha-icon><span>${words} ${T('tw_better_or')}</span>${btn({ kind: 'text', act: 'tw-better', data: { v: BETTER[k] }, icon: 'mdi:open-in-new', text: T('tw_better_go') })}</div>`;
    },
    // (0.37.0) a template helper's box, opened in the studio: with its answers when it reads as the studio writes,
    // else as its Jinja
    async _twFromBox(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      if (!(await this._twFromHelper(n))) await this._twFromHelper(n, {});
    },

    // Home Assistant's own preview of the helper (template/start_preview): the entity it would make, state and all,
    // on a template helper flow kept open for it (given up when the studio closes)
    async _twPreview(made) {
      const tw = this._tsw, helper = this._twHelper(made), domain = helper && helper.domain;
      if (!tw || !helper) return;
      // (not while it saves: the save has given up the preview's flow, and a new one would be left open)
      const live = () => this._tsw === tw && !tw.busy && !!this._$.page.querySelector('.twdlg');
      // one preview at a time: a second change waits for the first's flow, so no flow is started twice
      const prev = tw.plock || Promise.resolve();
      let done;
      tw.plock = new Promise((r) => { done = r; });
      await prev;
      try {
        // closed or switched to a non-previewable mode while it waited: nothing to start (and what it had goes)
        const curMade = this._twMade(), curK = this._twKind();
        if (!live() || !curMade || this._twIsYaml(curMade) || (TPL_KINDS[curK] && TPL_KINDS[curK].noPreview)) { await this._twPreviewStop(true, tw); return; }
        if (!tw.pflow || tw.pflow.domain !== domain) {
          await this._twPreviewStop(true, tw);
          const f = await this._w.flowOpen(tw.entryId ? { entryId: tw.entryId } : { handler: 'template', step: domain }, { optional: 'the preview is a help, not needed to build', fallback: null });
          if (!f) return;
          tw.pflow = { id: f.id, domain, options: f.options, schema: f.schema };
          if (!live()) { await this._twPreviewStop(true, tw); return; }
        }
        const input = this._twBody(tw.pflow.schema, helper.flow, helper.availability, tw.pflow.options);
        if (tw.pflow.options) delete input.name;
        if (tw.punsub) { const u = tw.punsub; tw.punsub = null; this._ha.drop(u); }
        const seq = tw.seq;
        tw.punsub = this._haConn.subscribeMessage((m) => {
          if (this._tsw !== tw || seq !== tw.seq) return;
          tw.preview = m && m.error ? { error: String(m.error) } : { state: m.state, attributes: m.attributes || {} };
          this._twDraw();
        }, { type: 'template/start_preview', flow_id: tw.pflow.id, flow_type: tw.pflow.options ? 'options_flow' : 'config_flow', user_input: input }, { optional: 'a preview Home Assistant can\'t make is shown as its error', fallback: null })
          .then((u) => u, (e) => { tw.preview = { error: errText(e) }; this._twDraw(); return null; });
      } catch (e) {
        tw.preview = { error: errText(e) };
      } finally {
        done();
      }
    },
    // the studio's own state is passed in: a preview that finishes after a save has already let go of _tsw
    async _twPreviewStop(locked, tw = this._tsw) {
      if (!tw) return;
      if (!locked && tw.plock) await tw.plock;
      if (tw.punsub) { const u = tw.punsub; tw.punsub = null; this._ha.drop(u); }
      const f = tw.pflow;
      tw.pflow = null;
      tw.preview = null;
      if (f) await this._w.flowClose(f);
    },
    // the studio closed: its preview and the flow behind it go
    // (a preview still starting counts: its flow is given up once it's made)
    _twClosed() {
      this._clock.cancel('tw-run');
      this._clock.cancel('tw-draw');
      const tw = this._tsw;
      this._tsw = null;
      if (tw) tw.stopping = tw.pflow || tw.punsub || tw.plock ? this._twPreviewStop(false, tw) : null;
      // (0.37.0) something made and not saved is kept for coming back to (the page again, or the sandbox's back arrow)
      // (0.37.2) not one being saved: it isn't left unsaved (kept, it came back to be saved a second time)
      if (tw && !tw.saved && !tw.busy && (tw.mode === 'custom' ? (tw.customState || '').trim() : tw.spec)) this._twHeld = tw;
    },
    // (0.37.2) a save done: to where the work was for, only while the studio showing is still this one. A save that ends
    // after the studio was left, or opened again for something else, moves nothing: it took the person off the new
    // one (a real Home Assistant's CI found it, the studio opened again while a helper was still being labelled)
    _twDone(tw, label) {
      tw.saved = true;
      if (this._tsw === tw) return this._pageDone(label);
      return null;
    },

    // ---- what it gives: Explain, Try in Sandbox, the YAML, and the helper itself
    _twExplain() {
      const tw = this._tsw, made = this._twMade();
      if (!made) return;
      const nameTxt = tw.name.trim() || this._twNameGuess();
      const avail = (tw.mode === 'custom' ? tw.customAvail : tw.availOverride) || made.availability;
      const sources = [{ place: T('ts_src_state'), template: made.state }];
      if (avail) sources.push({ place: T('ts_src_avail'), template: avail });
      const icon = tw.mode === 'custom' ? tw.customIcon : tw.icon;
      if (icon && /\{\{|\{%/.test(icon)) sources.push({ place: T('ts_src_icon'), template: icon });
      // (0.37.0) Explain is a dialog over the studio's page: the studio stays as it is under it
      this._txOpen({ name: nameTxt, sources, fromWizard: true });
    },
    async _twSandbox() {
      const tw = this._tsw, made = this._twMade();
      if (!made) return;
      if (!this._model || !this._data.ui.current) { this._toast(T('tw_sbx_need_fn')); return; }
      const helper = this._twHelper(made);
      const name = helper.flow.name, domain = helper.domain;
      const id = tw.key || `${domain}.${slugify(name) || 'draft_template'}`;
      const avail = helper.availability || null;
      const curState = tw.live && tw.live.state && !tw.live.state.error ? String(tw.live.state.result ?? 'unknown') : 'unknown';
      const now = new Date().toISOString();
      const reads = (tw.members && tw.members.length)
        ? tw.members.slice()
        : [...new Set((String(made.state || '').match(/\b[a-z_][a-z0-9_]*\.[a-z0-9_]+\b/g) || []).filter((x) => this._hass.states[x]))];
      const isTrue = curState === 'True' || curState === 'true' || curState === 'on' || curState === 'locked' || curState === 'open';
      const isBool = isTrue || curState === 'False' || curState === 'false' || curState === 'off' || curState === 'unlocked' || curState === 'closed';
      const initSt = ['binary_sensor', 'switch', 'light', 'fan'].includes(domain) && isBool ? (isTrue ? 'on' : 'off')
        : domain === 'lock' && isBool ? (isTrue ? 'locked' : 'unlocked')
        : domain === 'cover' && isBool ? (isTrue ? 'open' : 'closed')
        : curState;
      const extra = {
        id,
        state: {
          entity_id: id,
          state: initSt,
          attributes: Object.assign({ friendly_name: name }, helper.flow.unit_of_measurement ? { unit_of_measurement: helper.flow.unit_of_measurement } : {}, helper.flow.device_class ? { device_class: helper.flow.device_class } : {}),
          last_changed: now, last_updated: now, context: {},
        },
        derived: { rule: Object.assign({ kind: 'template', state: made.state, availability: avail }, Object.fromEntries(['unit_of_measurement', 'device_class', 'state_class', 'delay_on', 'delay_off', 'auto_off'].filter((k) => helper.flow[k]).map((k) => [k, helper.flow[k]]))), reads },
      };
      // (0.39.2) one that is there already: made by Home Assistant of its settings as edited, as Compare has it
      const tried = tw.entryId && tw.key ? await this._ha.soft(this._twBodyNow(tw, helper).then(({ draft, fields }) => this._tuneExtras([{ kind: 'entry', key: tw.key, draft, fields }])), 'the helper is tried by its template alone', null) : null;
      await this._twPreviewStop();
      this._pageToBoard();
      await this._openSandbox({ extra: tried && tried.length ? tried : extra, studio: true, from: { word: T('tw_back_studio'), at: { page: 'studio' } } });
      // (gone from again before it was up: what is said of it would be said over where they are now)
      if (this._sbxOn()) this._toast(T('tw_sbx_started', { name }));
    },
    _twYamlText() { return this._twHelper().yaml; },
    async _twYaml() {
      if (!this._twMade()) return;
      try { await navigator.clipboard.writeText(this._twYamlText()); this._toast(T('tw_yaml_copied')); } catch (e) { this._toast(T('tx_copy_failed')); }
    },

    // Home Assistant's own template helper flow: a new helper, or the one it reopened (its options flow)
    // (0.37.1, a third review: 18) a helper Home Assistant hadn't registered when the studio looked: once its entity
    // is there (owned by its entry), it gets its label and its spec, once; not there within a minute, it is said
    // (0.37.1b6) its label in the change set that made it (rec, kept already: its Undo takes this too), on the target t
    _twLate(entryId, mine, label, spec, name, rec, t) {
      this._ha.soft((async () => {
        const e = await this._w.find(mine, 60000);
        if (!e) { this._toast(T('tw_late_never', { name })); return; }
        await this._regNow();
        if (label) await this._bldLabel(t, label, rec);
        if (label && spec) { const LL = this._layout(label); if (!(LL.builders || {})[e.entity_id]) { LL.builders = Object.assign({}, LL.builders || {}, { [e.entity_id]: { kind: 'blocks', spec } }); this._save(); } }
        this._store.changed('reg');
      })(), 'a helper registered late gets its label and spec', null);
    },
    // the answers its form would be given: over what is edited of it already, else over what is saved
    async _twBodyNow(tw, helper) {
      const form = await this._w.flowRead(tw.entryId), row = this._draftRow(tw.key), was = row && row.kind === 'entry' ? row.draft : null;
      const draft = this._twBody(was ? flowFill(form.schema, was) : form.schema, helper.flow, helper.availability, true);
      const fields = (form.schema || []).map((f) => f && f.name).filter(Boolean);
      if (!flowFlatNames(form.schema).includes('name')) delete draft.name;
      Object.keys(draft).forEach((k) => { const v = draft[k]; if (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length && !(k in form.values)) delete draft[k]; });
      return { form, draft, fields };
    },
    // put with the function's other changes, and shown there; false: no function has it, so there is nowhere to deploy it from
    async _twDraft(tw, made, helper, see) {
      const home = this._draftHome(tw.key, tw.fn || this._data.ui.current);
      if (!home) return false;
      const { form, draft, fields } = await this._twBodyNow(tw, helper), on = tw.on || form.values;
      if (canon(form.values) !== canon(on)) throw Object.assign(new Error('changed since the studio read it'), { code: 'stale' });
      const real = (this._hass.states[tw.key] && this._hass.states[tw.key].attributes.friendly_name) || tw.name0 || '', name = tw.name.trim(), named = name && name !== real.trim() ? name : undefined;
      const prev = (this._layout(home).builders || {})[tw.key] || null, spec = made.spec ? { kind: 'blocks', spec: made.spec } : undefined;
      const was = this._draftRow(tw.key), some = this._draftAdd({ key: tw.key, kind: 'entry', dom: 'template', id: tw.entryId, entry: tw.entryId, name: real || name || tw.key, label: home, fields, base: on, draft, named, spec: canon(spec || null) === canon(prev) ? undefined : spec });
      await this._twDrafted(tw, home, some, see, { tw, key: tw.key, was });
      return true;
    },
    // the function it is of; see: with what comes of it, from where the way back is this studio, as it was (from: what was kept of it before)
    async _twDrafted(tw, home, some, see, from) {
      await this._twDone(tw, home);
      if (!some) { this._toast(T('tw_same')); return; }
      if (see && this._data.ui.current === home && this._model && !this._page) await this._draftSee(from); else this._toast(T('tw_kept', { name: this._fnName(home) }));
    },
    // back from there: nothing of it is saved
    _twAgain({ tw, key, was }) {
      if (was) this._draftAdd(was); else this._draftDrop(key);
      Object.assign(tw, { saved: false, again: true });
      this._twHeld = tw;
      this._showPage({ page: 'studio', parts: [] });
    },
    // see: to look at what comes of it, and not (yet) to save it
    async _twSave(see) {
      const tw = this._tsw, made = this._twMade(), m = this._$.page;
      if (!tw || !made || tw.busy) return;
      this._clock.cancel('tw-run');
      tw.busy = true;
      this._twDraw();
      // (0.38.0rc24) what is saved is read before the first wait: read after it, a studio opened meanwhile was the
      // one saved (its helper, under its name), the one whose Save was pressed never
      const helper = this._twHelper(made);
      await this._twPreviewStop(false, tw);
      if (this._twIsYaml(made)) { tw.busy = false; await this._twReloadFind(); return; }
      if (tw.dest === 'automation') { tw.busy = false; await this._twToAuto(see); return; }
      const name = helper.flow.name, domain = helper.domain, wanted = helper.flow;
      const label = tw.fn || null;
      // (0.39.2) a helper there already, in a function: into what isn't deployed of it, where what comes of the change is seen first
      if (tw.entryId && tw.key) {
        try { if (await this._twDraft(tw, made, helper, see)) return; } catch (e) {
          tw.busy = false;
          tw.err = e && e.code === 'stale' ? T('chg_stale', { name: helper.flow.name }) : T('ts_not_saved', { e: errText(e) });
          if (m.querySelector('.twdlg')) this._twDraw();
          return;
        }
      }
      // (0.37.1, N29) made before the work, so whatever it wrote before something stopped it is still an undo step
      const rec = this._rec();
      let late = false, madeT = null;
      try {
        let entityId = tw.key, entryId = tw.entryId;
        // (0.22.0: through the write gateway's flow driver, which gives the form up when it isn't saved)
        // an edit is recorded for Undo (0.22.0), with the spec the layout kept for it before
        const prevSpec = entryId && label && entityId ? ((this._layout(label).builders || {})[entityId] || null) : null;
        if (entryId) {
          // (0.36.12) over the settings it opened on: changed since (Home Assistant's own dialog, another board),
          // nothing is saved over them
          await rec.flowWrite(entryId, (schema) => this._twBody(schema, wanted, helper.availability, true), tw.on ? { on: tw.on } : {});
          // (0.37.0) a new name: the options form has no place for one, so it is the entity's own name
          const named = tw.name.trim();
          if (entityId && named && named !== (tw.name0 || '').trim()) await rec.registry('entity', 'update', { entity_id: entityId, name: named });
        } else {
          const fin = await rec.flowCreate('template', domain, (schema) => this._twBody(schema, wanted, helper.availability));
          entryId = (fin.result && fin.result.entry_id) || null;
          // (0.37.1, a third review: 18) the helper made is the entity its new entry owns, of the domain asked: never
          // one found by its name (an older sensor of that name got the label and the spec). Registered late, it gets
          // them once it is there (_twLate), and is said so
          const mine = (e) => e.config_entry_id === entryId && e.platform === 'template' && e.entity_id.startsWith(domain + '.');
          const found = entryId ? await this._w.find(mine, 6000) : null;
          if (found) entityId = found.entity_id;
          await this._regNow();
          // (0.37.1b6) the entity of the entry this change set made, whatever entry Redo makes: labelled in the same set
          madeT = rec.made((x) => x.platform === 'template' && x.entity_id.startsWith(domain + '.'), name);
          if (entityId && label) await this._bldLabel(madeT, label, rec);
          if (!entityId && entryId) { late = true; this._twLate(entryId, mine, label, made.spec, name, rec, madeT); }
        }
        if (entityId && label && made.spec) {
          const LL = this._layout(label);
          LL.builders = Object.assign({}, LL.builders || {}, { [entityId]: { kind: 'blocks', spec: made.spec } });
          this._save();
        }
        const madeEntry = tw.entryId ? null : entryId;
        this._store.changed('reg');
        this._twDone(tw, label);
        if (madeEntry) {
          // (0.22.0: recorded; Redo makes it again from the same answers, labels it and keeps its spec again)
          let madeId = entityId;
          const setSpec = (eid, sp) => { if (!label || !eid) return; const LL = this._layout(label); LL.builders = Object.assign({}, LL.builders || {}); if (sp) LL.builders[eid] = sp; else delete LL.builders[eid]; this._save(); };
          // (0.37.1b6) Redo makes the entry again and the Recorder labels its entity; here only the spec follows it
          this._keep(rec, {
            label, text: T('ts_step_new', { name }),
            onUndo: () => { setSpec(madeId, null); this._store.changed('reg'); },
            onRedo: async () => {
              madeId = madeT ? await rec.idNow(madeT) : null;
              if (made.spec) setSpec(madeId, { kind: 'blocks', spec: made.spec });
              this._store.changed('reg');
            },
          });
        } else {
          const setSpec = (sp) => { if (!label || !entityId) return; const LL = this._layout(label); LL.builders = Object.assign({}, LL.builders || {}); if (sp) LL.builders[entityId] = sp; else delete LL.builders[entityId]; this._save(); };
          const nowSpec = made.spec ? { kind: 'blocks', spec: made.spec } : prevSpec;
          this._keep(rec, { label, text: T('ts_step_edit', { name }), onUndo: () => { setSpec(prevSpec); this._store.changed('reg'); }, onRedo: () => { setSpec(nowSpec); this._store.changed('reg'); } });
        }
        this._toast(late ? T('tw_late', { name }) : madeEntry ? T('ts_created', { name, fnName: label ? this._fnName(label) : '' }) : T('ts_updated', { name }), [{ text: T('undo'), fn: this._undoLast() }]);
      } catch (e) {
        this._keep(rec, { label, text: tw.entryId ? T('ts_step_edit', { name }) : T('ts_step_new', { name }), onUndo: () => { this._store.changed('reg'); }, onRedo: () => { this._store.changed('reg'); } });
        tw.busy = false;
        tw.err = e && e.code === 'stale' ? T('chg_stale', { name: this._twHelper().flow.name }) : T('ts_not_saved', { e: errText(e) });
        if (m.querySelector('.twdlg')) this._twDraw();
      }
    },
    // a helper only YAML makes (remember what happened): once pasted, Home Assistant reloads its templates and the
    // studio looks for it by the unique_id its YAML gave it
    async _twReloadFind() {
      const tw = this._tsw, m = this._$.page;
      tw.busy = true;
      tw.err = '';
      this._twDraw();
      const label = tw.fn || null;
      try {
        await this._w.service('template', 'reload', {});
        const found = await this._w.find((e) => (e.platform === 'template' && e.unique_id === tw.uid) || (!!tw.yamlEdit && !!tw.key && e.entity_id === tw.key), 6000);
        await this._regNow();
        tw.busy = false;
        if (!found) { tw.err = T('tw_not_found'); if (m.querySelector('.twdlg')) this._twDraw(); return; }
        // (0.37.1b6) its label an undo step of its own
        if (label && !tw.yamlEdit) {
          const rec = this._rec();
          try { await this._bldLabel(found.entity_id, label, rec); } finally { this._keep(rec, { label, text: T('add_to_6', { id: found.entity_id, fnName: this._fnName(label) }) }); }
        }
        this._twDone(tw, label);
        this._toast(tw.yamlEdit ? T('tw_reloaded_ok', { id: found.entity_id }) : T('tw_found', { id: found.entity_id }));
      } catch (e) {
        tw.busy = false;
        tw.err = e && e.code === 'stale' ? T('chg_stale', { name: this._twHelper().flow.name }) : T('ts_not_saved', { e: errText(e) });
        if (m.querySelector('.twdlg')) this._twDraw();
      }
    },

    // into an automation or script, through Home Assistant's own config API
    async _twToAuto(see) {
      const tw = this._tsw, made = this._twMade(), m = this._$.page;
      if (!tw.auto) return;
      tw.busy = true;
      this._twDraw();
      const label = tw.fn || (this._model ? this._model.label : null), name = tw.name.trim() || this._twNameGuess(), key = tw.auto, as = this._twAs();
      try {
        const read = await this._twReadAutoCfg(key);
        if (read.err) throw new Error(read.err);
        const { cfg: before, on, cfgId, dom, isScript } = read;
        if (read.moved) throw Object.assign(new Error('changed since it was edited'), { code: 'stale' });
        const where = { as, name: tw.varName.trim() || slugify(name) || 'value', path: null };
        if (as === 'replace') {
          // (0.36.5, D22) the template picked, in the config as it is now: at its place, or (moved by an edit since) the one
          // template saying the same; anything else is asked again, never a different template replaced
          const fields = tplFields(before), found = fields[this._twPlaceAt(fields, tw.placeOf)] || null;
          if (!found) { tw.place = -1; tw.placeOf = null; tw.autoCfg = before; throw new Error(T('tw_place_moved')); }
          where.path = found.path;
          where.was = found.template;
        }
        const cfg = tplPut(before, where, made.state, as === 'variable' || as === 'replace' ? null : name, isScript);
        const home = this._draftHome(key, label);
        if (home) { const was = this._draftRow(key); await this._twDrafted(tw, home, this._draftAdd({ key, kind: 'logic', dom, id: String(cfgId), name: this._nameOf(key), label: home, base: on, draft: cfg }), see, { tw, key, was }); return; }
        const rec = this._rec(), autoName = this._nameOf(key);
        // (0.37.1, N29) a step also when the save's answer never came
        try { await rec.saveConfig(dom, cfgId, cfg, { on: before }); } finally { this._keep(rec, { label, text: T('tw_step_auto', { name: autoName }), onUndo: () => { this._store.changed('cfg:'); }, onRedo: () => { this._store.changed('cfg:'); } }); }
        this._store.changed('cfg:');
        this._twDone(tw, label);
        const said = { condition: T('tw_added_condition', { name: autoName }), trigger: T('tw_added_trigger', { name: autoName }), wait: T('tw_added_wait', { name: autoName }), variable: T('tw_added_variable', { name: autoName, v: where.name }), replace: T('tw_added_replace', { name: autoName }) }[as];
        this._toast(said, [{ text: T('undo'), fn: this._undoLast() }]);
      } catch (e) {
        tw.busy = false;
        tw.err = e && e.code === 'stale' ? T('chg_stale', { name: this._nameOf(key) }) : T('tw_auto_not_saved', { name: this._nameOf(key), e: errText(e) });
        if (m.querySelector('.twdlg')) this._twDraw();
      }
    },

    // how it goes into the automation or script: what the person chose, if its type allows it
    _twAs() {
      const tw = this._tsw, bool = this._twMade() && this._twMade().type === 'bool', isScript = tw.auto && tw.auto.startsWith('script.');
      const ok = bool ? (isScript ? ['condition', 'wait', 'variable', 'replace'] : ['condition', 'trigger', 'wait', 'variable', 'replace']) : ['variable', 'replace'];
      return ok.includes(tw.as) ? tw.as : ok[0];
    },
    // the flow's form filled: only the fields it has, placing fields into top-level or expandable sections (e.g. availability)
    _twBody(schema, wanted, availability, keep) {
      const fields = Array.isArray(schema) ? schema : [];
      const names = new Set(fields.filter((f) => f && f.type !== 'expandable').map((f) => f.name).filter(Boolean));
      const managed = new Set([
        'unit_of_measurement', 'device_class', 'state_class', 'min', 'max', 'step', 'delay_on', 'delay_off', 'availability',
        ...Object.values(TPL_KINDS).flatMap((k) => [k.form, ...(k.acts || []), ...(k.extras || [])]).filter(Boolean),
      ]);
      const out = {};
      // what an options form already has outside the studio's own fields is kept
      const had = (f) => (f && f.description ? f.description.suggested_value : undefined);
      if (keep) fields.forEach((f) => { if (f && f.type !== 'expandable' && !managed.has(f.name) && !(f.name in wanted) && had(f) != null) out[f.name] = had(f); });
      Object.entries(wanted).forEach(([k, v]) => { if ((!names.size || names.has(k)) && v !== '' && v != null) out[k] = v; });
      const secs = fields.filter((f) => f && f.type === 'expandable' && Array.isArray(f.schema));
      let availPlaced = false;
      secs.forEach((sec) => {
        const inner = {};
        const secNames = new Set(sec.schema.map((x) => x && x.name).filter(Boolean));
        if (keep) sec.schema.forEach((f) => { if (f && !managed.has(f.name) && !(f.name in wanted) && had(f) != null) inner[f.name] = had(f); });
        Object.entries(wanted).forEach(([k, v]) => { if (secNames.has(k) && v !== '' && v != null) inner[k] = v; });
        if (secNames.has('availability')) {
          availPlaced = true;
          if (availability) inner.availability = availability;
          out[sec.name] = inner;
        } else if (Object.keys(inner).length) {
          out[sec.name] = inner;
        }
      });
      if (!availPlaced && availability && (!names.size || names.has('availability'))) out.availability = availability;
      return out;
    },
}, wizardPartQuestions, wizardPartAnswers);
