import { T, btn, canon, errText, esc, field, formatDurBack, getAt, pathKey, section, tag, tuneApply, tuneBlueprintInputs, tuneInspect } from '../lib/index.js';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export const tunePart = {
    /* ======================================================================================================
       part: tune: the Tune panel (0.24.0): a quick-edit drawer in front of Home Assistant's editor for
       automations and scripts. Shows plain-English steps, tunable values (durations, thresholds, states,
       times, mode/max, blueprint inputs), step enable/disable switches, Explain for templates, Replace for
       broken entities, Try in sandbox on unsaved values (including expanded blueprint inputs), and lossless
       in-place Save + Undo through Writer/Recorder. Owns _tune (PARTS).
       ====================================================================================================== */

    async _tuneOpen(n, opt = {}) {
      if (!n || !this._model) return;
      const dom = n.domain;
      if (dom !== 'automation' && dom !== 'script') return;
      this._leaveDrawerMode();
      this._capture = null;
      const id = this._itemId(n);
      const t = this._tune = {
        key: n.key,
        dom,
        id,
        name: n.name,
        label: this._data.ui.current,
        loading: true,
        readOnly: false,
        verReadOnly: !!this._ver,
        baseCfg: null,
        runtimeCfg: null,
        bpMeta: null,
        bpInputs: [],
        view: null,
        runtimeView: null,
        edits: opt.edits ? clone(opt.edits) : {},
        fieldMap: new Map(),
        stepMap: new Map(),
        bpMap: new Map(),
        err: '',
      };
      this._drawer = { mode: 'tune', key: n.key };
      const d = this._$.drawer;
      d.hidden = false;
      this._tuneShell();
      this._fitLitbar();

      const [runtimeCfg, storedCfg] = await Promise.all([
        this._fetchConfig(n.key),
        id && !this._ver ? this._readStoredConfig(dom, id) : Promise.resolve(null),
      ]);
      if (this._tune !== t || !this._drawer || this._drawer.mode !== 'tune') return;

      t.runtimeCfg = runtimeCfg || null;
      t.readOnly = !storedCfg || !!this._ver;
      t.baseCfg = storedCfg || runtimeCfg || null;

      if (t.baseCfg && t.baseCfg.use_blueprint && t.baseCfg.use_blueprint.path) {
        const list = await this._ws({ type: 'blueprint/list', domain: dom }, { optional: 'blueprint metadata may be unavailable on older setups', fallback: {} });
        if (this._tune !== t || !this._drawer || this._drawer.mode !== 'tune') return;
        const entry = list && list[t.baseCfg.use_blueprint.path];
        t.bpMeta = (entry && entry.metadata) || null;
      }

      t.loading = false;
      this._tuneRebuild();
      this._tuneDraw();
    },

    _tuneReopen(saved) {
      if (!saved || !this._model) return;
      const n = this._model.nodes.get(saved.key);
      if (n) this._tuneOpen(n, { edits: saved.edits });
    },

    _tuneLeave() {
      this._tuneHover('');
      this._tune = null;
    },

    _tuneReloadIfOpen(key) {
      const t = this._tune;
      if (!t || t.key !== key || !this._drawer || this._drawer.mode !== 'tune' || !this._model) return;
      const n = this._model.nodes.get(key);
      if (n) this._tuneOpen(n);
    },

    _tuneBrokenSet() {
      const broken = new Set();
      if (!this._hass) return broken;
      const regIds = new Set((this._ents || []).map((e) => e.id));
      const checkRef = (ref) => {
        if (!ref) return;
        if (ref.startsWith('device:')) {
          const d = this._devMap.get(ref.slice(7));
          if (!d || d.disabled_by) broken.add(ref);
          return;
        }
        const st = this._hass.states[ref], reg = this._entMap.get(ref);
        if ((reg && reg.disabled_by) || (!st && !reg && !regIds.has(ref)) || !st || st.state === 'unavailable') broken.add(ref);
      };
      if (this._model && this._model.nodes) {
        this._model.nodes.forEach((node, k) => { if (node.prob || !k.includes(':')) checkRef(k); });
      }
      return broken;
    },

    _tuneRebuild() {
      const t = this._tune;
      if (!t || !t.baseCfg) return;
      const brokenSet = this._tuneBrokenSet();
      const opts = { isScript: t.dom === 'script', nameOf: (x) => this._boxName(x), brokenSet };
      const draft = tuneApply(t.baseCfg, t.edits);
      t.view = tuneInspect(draft, opts);
      t.runtimeView = t.view.isBlueprint && t.runtimeCfg ? tuneInspect(t.runtimeCfg, opts) : null;
      t.bpInputs = t.view.isBlueprint ? tuneBlueprintInputs(t.bpMeta, draft.use_blueprint && draft.use_blueprint.input) : [];
      t.fieldMap = new Map();
      t.stepMap = new Map();
      t.bpMap = new Map();
      const origView = tuneInspect(t.baseCfg, opts);
      const origFields = new Map();
      origView.steps.forEach((s) => s.fields.forEach((f) => origFields.set(f.id, f)));
      const origSteps = new Map(origView.steps.map((s) => [s.id, s]));
      t.view.steps.forEach((s) => {
        const os = origSteps.get(s.id);
        if (os) s.origEnabled = os.origEnabled;
        t.stepMap.set(s.id, s);
        s.fields.forEach((f) => {
          const of = origFields.get(f.id);
          if (of) f.orig = of.orig;
          t.fieldMap.set(f.id, f);
        });
      });
      if (t.runtimeView) {
        t.runtimeView.steps.forEach((s) => t.stepMap.set('rt:' + s.id, s));
      }
      t.bpInputs.forEach((inp) => t.bpMap.set(inp.key, inp));
    },

    _tuneDirty() {
      const t = this._tune;
      return !!(t && t.edits && Object.keys(t.edits).length > 0);
    },

    _tuneShell() {
      const t = this._tune;
      if (!t) return;
      const haBtn = t.id ? btn({ kind: 'text', act: 'tune-ha', icon: 'mdi:open-in-new', text: T('tune_open_ha'), title: T('tune_open_ha_t') }) : '';
      this._put(this._$.drawer, `<div class="dhead"><span class="dtitle">${esc(t.name)}</span>${haBtn}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="tune"><div class="tnbody"><div class="muted pad">${T('reading_configs')}</div></div><div class="tnfoot"></div></div>`);
    },

    _tuneEntities() {
      const mine = new Set(this._model ? this._model.nodes.keys() : []);
      return Object.keys((this._hass && this._hass.states) || {})
        .filter((k) => !k.startsWith('automation.') && !k.startsWith('script.'))
        .sort((a, b) => (mine.has(b) - mine.has(a)) || a.localeCompare(b));
    },

    _tuneFieldHtml(f, ro) {
      const dis = ro ? ' disabled' : '';
      const id = esc(f.id);
      if (f.kind === 'duration') {
        const d = f.value || { h: 0, m: 0, s: 0 };
        return `<div class="tnfld"><span class="tnflab">${esc(f.label)}</span><div class="tndur" data-tn-dur="${id}">`
          + `<label class="tndp"><input type="number" min="0" max="999" data-part="h" value="${esc(d.h)}" aria-label="${esc(f.label + ' ' + T('tune_dur_h'))}"${dis}><span>${T('tune_dur_h')}</span></label>`
          + `<label class="tndp"><input type="number" min="0" max="59" data-part="m" value="${esc(d.m)}" aria-label="${esc(f.label + ' ' + T('tune_dur_m'))}"${dis}><span>${T('tune_dur_m')}</span></label>`
          + `<label class="tndp"><input type="number" min="0" max="59" data-part="s" value="${esc(d.s)}" aria-label="${esc(f.label + ' ' + T('tune_dur_s'))}"${dis}><span>${T('tune_dur_s')}</span></label>`
          + `</div></div>`;
      }
      if (f.kind === 'number') {
        return `<label class="tnfld"><span class="tnflab">${esc(f.label)}</span><input type="number" step="any" data-tn-f="${id}" data-kind="number" value="${esc(f.value)}"${dis}></label>`;
      }
      if (f.kind === 'time') {
        const isClock = /^\d{1,2}:\d{2}(:\d{2})?$/.test(String(f.value || ''));
        return `<label class="tnfld"><span class="tnflab">${esc(f.label)}</span><input type="${isClock ? 'time' : 'text'}"${isClock ? ' step="1"' : ''} data-tn-f="${id}" data-kind="text" value="${esc(f.value)}"${dis}></label>`;
      }
      if (f.kind === 'entity') {
        return `<div class="tnfld"><span class="tnflab">${esc(f.label)}</span><div class="tnesel" data-tn-esel="${id}" data-lbl="${esc(f.label)}"><input type="text" list="tn-ents" data-tn-f="${id}" data-kind="text" value="${esc(f.value)}" aria-label="${esc(f.label)}"${dis}></div></div>`;
      }
      return `<label class="tnfld"><span class="tnflab">${esc(f.label)}</span><input type="text" data-tn-f="${id}" data-kind="text" value="${esc(f.value)}"${dis}></label>`;
    },

    _tuneStepHtml(s, ro, rtPrefix) {
      const stepKey = rtPrefix ? 'rt:' + s.id : s.id;
      const dis = ro || rtPrefix ? ' disabled' : '';
      const refsAttr = s.refs.length ? ` data-refs="${esc(s.refs.join(','))}"` : '';
      const depthStyle = s.depth > 0 ? ` style="margin-left:calc(var(--fb-s3) * ${Math.min(s.depth, 3)})"` : '';
      const brTag = s.branch ? tag(s.branch, 'blue') : '';
      const toggle = s.canToggle && !rtPrefix
        ? `<label class="tnen" title="${esc(T('tune_step_en_t'))}"><input type="checkbox" data-tn-en="${esc(s.id)}"${s.enabled ? ' checked' : ''}${dis} aria-label="${esc(T('tune_step_en_a', { what: s.summary }))}"></label>`
        : '';
      const actions = [];
      if (s.templates.length) {
        actions.push(btn({ kind: 'text', act: 'tune-explain', icon: 'mdi:text-box-search-outline', text: T('ts_explain_btn'), data: { step: stepKey } }));
      }
      s.brokenRefs.slice(0, 2).forEach((ref) => {
        actions.push(btn({ kind: 'text', act: 'tune-replace', icon: 'mdi:swap-horizontal-bold', text: T('rep_btn'), data: { ref } }));
      });
      const fieldsHtml = !rtPrefix && s.fields.length
        ? `<div class="tnfields">${s.fields.map((f) => this._tuneFieldHtml(f, ro)).join('')}</div>`
        : '';
      return `<div class="tnstep${s.enabled ? '' : ' off'}" data-step="${esc(stepKey)}"${refsAttr}${depthStyle}>`
        + `<div class="tnstop">${toggle}<div class="tnsmain">${brTag}<span class="tnssum">${esc(s.summary)}</span></div>${actions.length ? `<div class="tnsacts">${actions.join('')}</div>` : ''}</div>`
        + fieldsHtml
        + `</div>`;
    },

    _tuneBpInputHtml(inp, ro) {
      const dis = ro ? ' disabled' : '';
      const k = esc(inp.key);
      const sel = inp.selector || {};
      const val = inp.value;
      const hint = inp.description ? `<span class="hint">${esc(inp.description)}</span>` : '';
      let ctl = '';
      if ('boolean' in sel || typeof val === 'boolean') {
        return `<div class="tnbp"><label class="chk"><input type="checkbox" data-tn-bp="${k}" data-bpk="bool"${val ? ' checked' : ''}${dis}>${esc(inp.name)}</label>${hint}</div>`;
      }
      if ('number' in sel || (typeof val === 'number' && !('select' in sel))) {
        const n = sel.number || {};
        const min = n.min != null ? ` min="${esc(n.min)}"` : '';
        const max = n.max != null ? ` max="${esc(n.max)}"` : '';
        const step = n.step != null ? ` step="${esc(n.step)}"` : ' step="any"';
        ctl = `<input type="number" data-tn-bp="${k}" data-bpk="number" value="${esc(val == null ? '' : val)}"${min}${max}${step} aria-label="${esc(inp.name)}"${dis}>`;
      } else if (sel.select && Array.isArray(sel.select.options)) {
        const opts = sel.select.options.map((o) => {
          const ov = typeof o === 'object' && o !== null ? o.value : o;
          const ol = typeof o === 'object' && o !== null ? (o.label || o.value) : o;
          return `<option value="${esc(ov)}"${String(ov) === String(val) ? ' selected' : ''}>${esc(ol)}</option>`;
        }).join('');
        ctl = `<select data-tn-bp="${k}" data-bpk="text" aria-label="${esc(inp.name)}"${dis}>${opts}</select>`;
      } else if ('time' in sel) {
        ctl = `<input type="time" step="1" data-tn-bp="${k}" data-bpk="text" value="${esc(val == null ? '' : val)}" aria-label="${esc(inp.name)}"${dis}>`;
      } else if ('target' in sel && val && typeof val === 'object' && typeof val.entity_id === 'string' && Object.keys(val).length === 1) {
        ctl = `<input type="text" list="tn-ents" data-tn-bp="${k}" data-bpk="target-ent" value="${esc(val.entity_id)}" aria-label="${esc(inp.name)}"${dis}>`;
      } else if (val && typeof val === 'object') {
        ctl = `<input type="text" data-tn-bp="${k}" data-bpk="json" value="${esc(JSON.stringify(val))}" aria-label="${esc(inp.name)}"${dis}>`;
      } else {
        const listAttr = 'entity' in sel ? ' list="tn-ents"' : '';
        ctl = `<input type="text"${listAttr} data-tn-bp="${k}" data-bpk="text" value="${esc(val == null ? '' : val)}" aria-label="${esc(inp.name)}"${dis}>`;
      }
      return `<div class="tnbp"><span class="tnflab">${esc(inp.name)}</span><div class="tnbpsel" data-tn-bpsel="${k}" data-lbl="${esc(inp.name)}">${ctl}</div>${hint}</div>`;
    },

    _tuneDraw() {
      const t = this._tune;
      if (!t || !this._drawer || this._drawer.mode !== 'tune') return;
      const body = this._$.drawer.querySelector('.tnbody');
      if (!body) return;
      if (!t.baseCfg || !t.view) {
        this._put(body, `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('tune_no_cfg')}</span></div>`);
        this._tuneSyncFoot();
        return;
      }
      const v = t.view, ro = t.readOnly, dis = ro ? ' disabled' : '';
      const parts = [];

      // Badges + "Last time this ran" link + read-only notice
      const badges = [tag(t.dom === 'script' ? T('script') : T('automation'))];
      if (v.isBlueprint) badges.push(tag(T('tune_blueprint'), 'blue'));
      if (t.verReadOnly) badges.push(tag(T('tune_ver_ro_tag'), 'amber'));
      else if (ro) badges.push(tag(T('tune_yaml_tag'), 'amber'));
      const lastBtn = !t.verReadOnly ? btn({ kind: 'text', act: 'tune-last-run', icon: 'mdi:timeline-clock-outline', text: T('tune_last_run') }) : '';
      parts.push(`<div class="tnmeta">${badges.join('')}${lastBtn}</div>`);

      if (t.verReadOnly) {
        parts.push(`<div class="warnbox"><ha-icon icon="mdi:history"></ha-icon><span>${T('tune_ver_ro')}</span></div>`);
      } else if (ro) {
        parts.push(`<div class="warnbox"><ha-icon icon="mdi:file-code-outline"></ha-icon><span>${T('tune_yaml_ro')}</span></div>`);
      }

      // Overview: alias, description, mode, max
      const modes = [['single', T('tune_m_single')], ['restart', T('tune_m_restart')], ['queued', T('tune_m_queued')], ['parallel', T('tune_m_parallel')]];
      const showMax = v.mode === 'queued' || v.mode === 'parallel';
      const ovBody = field({ label: T('name'), control: `<input type="text" name="tn_alias" value="${esc(v.alias)}"${dis}>` })
        + field({ label: T('description'), control: `<input type="text" name="tn_desc" value="${esc(v.description)}"${dis}>` })
        + (!v.isBlueprint ? `<div class="tnrow2">${field({ label: T('tune_mode'), control: `<select name="tn_mode"${dis}>${modes.map(([mv, ml]) => `<option value="${mv}"${v.mode === mv ? ' selected' : ''}>${esc(ml)}</option>`).join('')}</select>` })}`
          + `<div class="tnmax"${showMax ? '' : ' hidden'}>${field({ label: T('tune_max'), control: `<input type="number" name="tn_max" min="1" max="100" value="${esc(v.max != null ? v.max : 10)}"${dis}>` })}</div></div>` : '');
      parts.push(section({ title: T('tune_sec_basics'), body: ovBody }));

      // Blueprint inputs
      if (v.isBlueprint) {
        const bpTitle = (t.bpMeta && t.bpMeta.name) || v.blueprintPath;
        const bpDesc = t.bpMeta && t.bpMeta.description ? `<div class="hint">${esc(t.bpMeta.description)}</div>` : '';
        let lastSec = '';
        const bpRows = t.bpInputs.map((inp) => {
          let h = '';
          if (inp.section && inp.section !== lastSec) {
            lastSec = inp.section;
            h += `<div class="tnbpsec">${esc(inp.section)}</div>`;
          }
          return h + this._tuneBpInputHtml(inp, ro);
        }).join('') || `<div class="muted">${T('tune_bp_no_inputs')}</div>`;
        parts.push(section({ title: T('tune_sec_bp', { name: esc(bpTitle) }), body: `${bpDesc}<div class="tnbplist">${bpRows}</div>` }));
      }

      // Plain-language steps (editable for regular configs; expanded read-only summary for blueprints)
      const stepSource = v.isBlueprint ? (t.runtimeView ? t.runtimeView.steps : []) : v.steps;
      const rt = v.isBlueprint;
      const trigs = stepSource.filter((s) => s.section === 'trigger' && s.depth === 0);
      const conds = stepSource.filter((s) => s.section === 'condition' && s.depth === 0);
      const acts = stepSource.filter((s) => s.section === 'action' || s.depth > 0);
      const bySection = (list) => list.map((s) => this._tuneStepHtml(s, ro, rt)).join('');

      if (t.dom === 'automation') {
        const trigList = stepSource.filter((s) => s.section === 'trigger' && s.depth === 0);
        const condList = stepSource.filter((s) => s.section === 'condition' && s.depth === 0);
        if (trigList.length) parts.push(section({ title: T('tune_sec_triggers'), body: `<div class="tnsteps">${bySection(trigList)}</div>` }));
        if (condList.length) parts.push(section({ title: T('tune_sec_conditions'), body: `<div class="tnsteps">${bySection(condList)}</div>` }));
      }
      // For actions, include nested children right below their parents in original traversal order
      const actionSteps = stepSource.filter((s) => !(s.depth === 0 && (s.section === 'trigger' || s.section === 'condition')));
      if (actionSteps.length) {
        parts.push(section({ title: T('tune_sec_actions'), body: `<div class="tnsteps">${bySection(actionSteps)}</div>` }));
      } else if (!trigs.length && !conds.length && !acts.length && !v.isBlueprint) {
        parts.push(`<div class="muted">${T('tune_no_steps')}</div>`);
      }

      if (t.err) parts.push(`<div class="warnbox" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(t.err)}</span></div>`);

      // Shared entity datalist for fast native autocomplete
      const ents = this._tuneEntities().slice(0, 300);
      parts.push(`<datalist id="tn-ents">${ents.map((k) => `<option value="${esc(k)}">${esc(this._boxName(k))}</option>`).join('')}</datalist>`);

      this._put(body, parts.join(''));
      this._tuneSyncFoot();
      if (!ro) this._tuneMountSelectors();
    },

    _tuneSyncFoot() {
      const t = this._tune;
      if (!t || !this._drawer || this._drawer.mode !== 'tune') return;
      const foot = this._$.drawer.querySelector('.tnfoot');
      if (!foot) return;
      const dirty = this._tuneDirty();
      const full = this._full();
      const canSave = !t.loading && !t.saving && !!t.baseCfg && !t.readOnly && full && dirty;
      const canTry = !t.loading && !!t.baseCfg && !t.verReadOnly;
      const reason = t.loading || !t.baseCfg ? ''
        : t.verReadOnly ? T('tune_ver_ro')
          : t.readOnly ? T('tune_yaml_ro_short')
            : !full ? T('full_manager_only_switch_it')
              : !dirty ? T('tune_no_changes') : '';
      const tryBtn = btn({ kind: 'secondary', act: 'tune-try', icon: 'mdi:flask-outline', text: T('ver_try'), disabled: !canTry, title: T('tune_try_t') });
      const resetBtn = dirty && !t.readOnly ? btn({ kind: 'text', act: 'tune-reset', text: T('reset') }) : '';
      const saveBtn = btn({ kind: 'primary', act: 'tune-save', text: T('save'), disabled: !canSave });
      this._put(foot, `${reason ? `<span class="tnwhy">${esc(reason)}</span>` : ''}<div class="tnfbtns">${tryBtn}${resetBtn}${saveBtn}</div>`);
    },

    _tuneMountSelectors() {
      const t = this._tune;
      if (!t || t.readOnly) return;
      const body = this._$.drawer.querySelector('.tnbody');
      if (!body) return;
      const mount = () => {
        if (this._tune !== t || !this._drawer || this._drawer.mode !== 'tune') return;
        const b = this._$.drawer.querySelector('.tnbody');
        if (!b) return;
        b.querySelectorAll('.tnbpsel[data-tn-bpsel]').forEach((box) => {
          const k = box.dataset.tnBpsel;
          const inp = t.bpMap.get(k);
          if (!inp || !inp.selector) return;
          const sel = document.createElement('ha-selector');
          sel.hass = this._hass;
          sel.selector = inp.selector;
          sel.required = false;
          sel.setAttribute('aria-label', box.dataset.lbl || inp.name);
          sel.value = inp.value;
          sel.addEventListener('value-changed', (e) => {
            e.stopPropagation();
            const v = e.detail ? e.detail.value : undefined;
            if (v === undefined) this._tuneSetEdit(['use_blueprint', 'input', k], undefined, true);
            else this._tuneSetEdit(['use_blueprint', 'input', k], v);
          });
          box.innerHTML = '';
          box.appendChild(sel);
        });
        b.querySelectorAll('.tnesel[data-tn-esel]').forEach((box) => {
          const fid = box.dataset.tnEsel;
          const f = t.fieldMap.get(fid);
          if (!f) return;
          const sel = document.createElement('ha-selector');
          sel.hass = this._hass;
          sel.selector = { entity: {} };
          sel.required = false;
          sel.setAttribute('aria-label', box.dataset.lbl || f.label);
          sel.value = f.value || undefined;
          sel.addEventListener('value-changed', (e) => {
            e.stopPropagation();
            const v = e.detail ? e.detail.value : '';
            if (typeof v === 'string' && v) this._tuneSetEdit(f.path, v);
          });
          box.innerHTML = '';
          box.appendChild(sel);
        });
      };
      if (customElements.get('ha-selector')) { mount(); return; }
      this._ensureSelector().then((ok) => { if (ok) mount(); });
    },

    _tuneSetEdit(path, value, del = false) {
      const t = this._tune;
      if (!t || !t.baseCfg || t.readOnly) return;
      const k = pathKey(path);
      const orig = getAt(t.baseCfg, path);
      const sameDefault = (path.length === 1 && path[0] === 'mode' && value === (t.baseCfg.mode || 'single'))
        || (path.length === 1 && (path[0] === 'alias' || path[0] === 'description') && value === (t.baseCfg[path[0]] || ''));
      if (sameDefault || (del && orig === undefined) || (!del && canon(value) === canon(orig))) {
        delete t.edits[k];
      } else {
        t.edits[k] = del ? { path, del: true } : { path, value };
      }
      t.err = '';
      this._tuneSyncFoot();
    },

    _tuneInput(el) {
      const t = this._tune;
      if (!t || !this._drawer || this._drawer.mode !== 'tune' || !this._$.drawer.contains(el)) return false;
      if (el.name === 'tn_alias') { this._tuneSetEdit(['alias'], el.value); return true; }
      if (el.name === 'tn_desc') {
        const v = el.value;
        if (!v && t.baseCfg && t.baseCfg.description === undefined) this._tuneSetEdit(['description'], undefined, true);
        else this._tuneSetEdit(['description'], v);
        return true;
      }
      if (el.name === 'tn_max') {
        const n = Math.max(1, Math.round(+el.value || 10));
        this._tuneSetEdit(['max'], n);
        return true;
      }
      const durBox = el.closest && el.closest('.tndur[data-tn-dur]');
      if (durBox) {
        const f = t.fieldMap.get(durBox.dataset.tnDur);
        if (!f) return true;
        const part = (p) => { const inp = durBox.querySelector(`input[data-part="${p}"]`); return inp ? +inp.value || 0 : 0; };
        this._tuneSetEdit(f.path, formatDurBack({ h: part('h'), m: part('m'), s: part('s') }, f.orig));
        return true;
      }
      if (el.dataset && el.dataset.tnF) {
        const f = t.fieldMap.get(el.dataset.tnF);
        if (!f) return true;
        if (el.dataset.kind === 'number') {
          if (el.value === '' || !Number.isFinite(+el.value)) return true;
          this._tuneSetEdit(f.path, +el.value);
        } else {
          this._tuneSetEdit(f.path, el.value);
        }
        return true;
      }
      if (el.dataset && el.dataset.tnBp) {
        this._tuneReadBpInput(el);
        return true;
      }
      return false;
    },

    _tuneChange(el) {
      const t = this._tune;
      if (!t || !this._drawer || this._drawer.mode !== 'tune' || !this._$.drawer.contains(el)) return false;
      if (el.name === 'tn_mode') {
        const mode = el.value;
        this._tuneSetEdit(['mode'], mode);
        const maxBox = this._$.drawer.querySelector('.tnmax');
        const showMax = mode === 'queued' || mode === 'parallel';
        if (maxBox) maxBox.hidden = !showMax;
        if (!showMax) this._tuneSetEdit(['max'], undefined, true);
        return true;
      }
      if (el.dataset && el.dataset.tnEn) {
        const s = t.stepMap.get(el.dataset.tnEn);
        if (!s) return true;
        const on = el.checked;
        if (on) {
          if (s.origEnabled === true) this._tuneSetEdit(s.path.concat(['enabled']), true);
          else this._tuneSetEdit(s.path.concat(['enabled']), undefined, true);
        } else {
          this._tuneSetEdit(s.path.concat(['enabled']), false);
        }
        const rowEl = el.closest('.tnstep');
        if (rowEl) rowEl.classList.toggle('off', !on);
        return true;
      }
      if (el.dataset && el.dataset.tnBp) {
        this._tuneReadBpInput(el);
        return true;
      }
      return this._tuneInput(el);
    },

    _tuneReadBpInput(el) {
      const k = el.dataset.tnBp, bpk = el.dataset.bpk;
      const path = ['use_blueprint', 'input', k];
      if (bpk === 'bool') {
        this._tuneSetEdit(path, !!el.checked);
      } else if (bpk === 'number') {
        if (el.value === '' || !Number.isFinite(+el.value)) return;
        this._tuneSetEdit(path, +el.value);
      } else if (bpk === 'target-ent') {
        this._tuneSetEdit(path, { entity_id: el.value.trim() });
      } else if (bpk === 'json') {
        try { this._tuneSetEdit(path, JSON.parse(el.value)); } catch (e) { /* keep typing until valid JSON */ }
      } else {
        this._tuneSetEdit(path, el.value);
      }
    },

    _tuneHover(refsStr) {
      const t = this._tune;
      if (!t || !refsStr || !this._model) {
        if (!refsStr) { this._hover(null); this._setTrace(null); }
        return;
      }
      const refs = new Set(refsStr.split(',').filter(Boolean));
      const firstBox = [...refs].find((r) => this._model.nodes.has(r)) || null;
      this._hover(firstBox);
      const edgeIds = new Set();
      this._model.edges.forEach((e) => {
        if ((e.from === t.key && refs.has(e.to)) || (e.to === t.key && refs.has(e.from))) edgeIds.add(e.id);
      });
      this._setTrace(edgeIds.size ? edgeIds : null);
    },

    _tuneOpenHA() {
      const t = this._tune;
      if (!t || !this._model) return;
      const n = this._model.nodes.get(t.key);
      if (n) this._openItem(n, true);
    },

    _tuneLastRun() {
      const t = this._tune;
      if (t && t.key) this._wftOpenLastRun(t.key);
    },

    _tuneReset() {
      const t = this._tune;
      if (!t || t.readOnly) return;
      t.edits = {};
      t.err = '';
      this._tuneRebuild();
      this._tuneDraw();
    },

    _tuneExplain(stepKey) {
      const t = this._tune;
      const s = t && t.stepMap.get(stepKey);
      if (!s || !s.templates.length) return;
      this._txOpen({ key: t.key, name: t.name, sources: s.templates.map((x) => ({ place: x.place, template: x.template, limited: false })) });
    },

    async _tuneTry() {
      const t = this._tune;
      if (!t || !t.baseCfg) return;
      const draft = tuneApply(t.baseCfg, t.edits);
      let sandboxCfg = draft;
      if (draft.use_blueprint && draft.use_blueprint.path) {
        const bp = draft.use_blueprint;
        const r = await this._ws(
          { type: 'blueprint/substitute', domain: t.dom, path: bp.path, input: bp.input || {} },
          { optional: 'blueprint expansion fails if the blueprint file is missing', fallback: null },
        );
        if (!r || !r.substituted_config) {
          this._toast(T('tune_bp_sub_err'));
          return;
        }
        sandboxCfg = Object.assign({}, r.substituted_config, { alias: draft.alias, description: draft.description, id: draft.id, use_blueprint: bp });
      }
      const saved = { key: t.key, edits: clone(t.edits) };
      const name = draft.alias || t.name;
      await this._openSandbox({ extra: { id: t.key, cfg: sandboxCfg } });
      if (!this._sbxOn()) return;
      this._toast(T('tune_tried', { name }), [{ text: T('tune_back'), fn: () => this._tuneReopen(saved) }]);
    },

    async _tuneSave() {
      const t = this._tune;
      if (!t || t.saving || !t.baseCfg || t.readOnly || !t.id || !this._full() || !this._tuneDirty()) return;
      const nextCfg = tuneApply(t.baseCfg, t.edits);
      const name = nextCfg.alias || t.name;
      const label = t.label || (this._data && this._data.ui.current);
      t.saving = true;
      this._tuneSyncFoot();
      const rec = this._rec();
      try {
        const current = await this._readStoredConfig(t.dom, t.id);
        if (!current || canon(current) !== canon(t.baseCfg)) {
          throw new Error(T('tune_stale_config'));
        }
        await rec.saveConfig(t.dom, t.id, nextCfg);
      } catch (e) {
        t.saving = false;
        t.err = T('tune_not_saved', { e: errText(e) });
        this._tuneDraw();
        return;
      }
      t.saving = false;
      const key = t.key;
      this._store.changed('cfg:' + key);
      this._history(rec.step({
        label,
        text: T('tune_step', { name }),
        onUndo: () => { this._store.changed('cfg:'); this._tuneReloadIfOpen(key); },
        onRedo: () => { this._store.changed('cfg:'); this._tuneReloadIfOpen(key); },
      }));
      t.baseCfg = nextCfg;
      t.name = name;
      t.edits = {};
      t.err = '';
      this._configChanged();
      if (this._tune === t && this._drawer && this._drawer.mode === 'tune') {
        if (nextCfg.use_blueprint && nextCfg.use_blueprint.path) {
          t.runtimeCfg = await this._fetchConfig(key);
        } else {
          t.runtimeCfg = nextCfg;
        }
        if (this._tune === t && this._drawer && this._drawer.mode === 'tune') {
          this._tuneRebuild();
          const titleEl = this._$.drawer.querySelector('.dhead .dtitle');
          if (titleEl) titleEl.textContent = name;
          this._tuneDraw();
        }
      }
      this._toast(T('tune_saved', { name }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
};
