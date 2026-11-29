import { P, T, esc, slugify, tplCleanSpec, tplCompile, tplDecompile, tplGoalOf, tplSetOf } from '../lib/index.js';

// what the person wants the template for, first; each goal starts from a spec the blocks compile
const GOALS = [
  { id: 'count', icon: 'mdi:counter', spec: { combine: 'count', state: ['on'] } },
  { id: 'yesno', icon: 'mdi:check-decagram-outline', spec: { combine: 'any', state: ['on'] } },
  { id: 'names', icon: 'mdi:format-list-bulleted', spec: { combine: 'names', state: ['on'] } },
  { id: 'number', icon: 'mdi:sigma', spec: { combine: 'average' } },
  { id: 'value', icon: 'mdi:numeric', spec: { src: { by: 'entity', id: '' } } },
  { id: 'above', icon: 'mdi:arrow-collapse-up', spec: { src: { by: 'entity', id: '' }, cmp: { op: 'gt', value: 0 } } },
  { id: 'words', icon: 'mdi:message-text-outline', spec: { src: { by: 'entity', id: '' }, combine: 'words' } },
];
const pretty = (st) => { const x = String(st).replace(/_/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1); };
const SET_BY = ['label', 'area', 'floor', 'domain', 'group', 'entities'];
const NUM_COMBINE = ['average', 'sum', 'median', 'min', 'max'];
const OP_LIST = ['gt', 'ge', 'lt', 'le', 'eq', 'ne'];
const DC_BINARY = ['', 'window', 'door', 'opening', 'garage_door', 'motion', 'occupancy', 'presence', 'moisture', 'smoke', 'gas', 'safety', 'problem', 'power', 'plug', 'light', 'lock', 'connectivity', 'battery', 'heat', 'cold', 'running', 'update'];
const DC_SENSOR = ['', 'temperature', 'humidity', 'power', 'energy', 'illuminance', 'battery', 'pressure', 'voltage', 'current', 'carbon_dioxide', 'pm25', 'moisture', 'distance', 'duration', 'speed', 'volume', 'water', 'gas', 'monetary'];
const COMMON_STATES = { binary_sensor: ['on', 'off'], cover: ['open', 'closed', 'opening', 'closing'], lock: ['locked', 'unlocked'], person: ['home', 'not_home'], device_tracker: ['home', 'not_home'], light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], media_player: ['playing', 'paused', 'idle', 'off'], climate: ['heat', 'cool', 'off'] };
const isNum = (v) => v !== '' && v != null && Number.isFinite(+v);
// the words for each choice (keys written out, for the static check)
const goalWords = (id) => ({
  count: [T('tw_goal_count'), T('tw_goal_count_d')], yesno: [T('tw_goal_yesno'), T('tw_goal_yesno_d')], names: [T('tw_goal_names'), T('tw_goal_names_d')],
  number: [T('tw_goal_number'), T('tw_goal_number_d')], value: [T('tw_goal_value'), T('tw_goal_value_d')], above: [T('tw_goal_above'), T('tw_goal_above_d')],
  words: [T('tw_goal_words'), T('tw_goal_words_d')],
}[id]);
const byWords = (b) => ({ label: T('tw_by_label'), area: T('tw_by_area'), floor: T('tw_by_floor'), domain: T('tw_by_domain'), group: T('tw_by_group'), entities: T('tw_by_entities'), device: T('tw_by_device'), integration: T('tw_by_integration') }[b]);
const combineWords = (c) => ({ any: T('tw_c_any'), all: T('tw_c_all'), none: T('tw_c_none'), average: T('tw_c_average'), sum: T('tw_c_sum'), median: T('tw_c_median'), min: T('tw_c_min'), max: T('tw_c_max') }[c]);
const opWords = (o) => ({ gt: T('tw_op_gt'), ge: T('tw_op_ge'), lt: T('tw_op_lt'), le: T('tw_op_le'), eq: T('tw_op_eq'), ne: T('tw_op_ne') }[o]);
const missingWords = (o, one) => ({
  skip: [T('tw_m_skip'), T('tw_m_skip_d')],
  unavailable: [T('tw_m_unavailable'), one ? T('tw_m_unavailable_one') : T('tw_m_unavailable_d')],
  zero: [T('tw_m_zero'), one ? T('tw_m_zero_one') : T('tw_m_zero_d')],
}[o]);
const typeWords = (t) => ({ number: T('tw_type_number'), bool: T('tw_type_bool'), text: T('tw_type_text') }[t]);
const nameGuess = (goal, what, state) => ({
  count: T('tw_name_count', { what, state }), yesno: T('tw_name_yesno', { what, state }), names: T('tw_name_names', { what, state }),
  number: T('tw_name_number', { what }), value: T('tw_name_value', { what }), above: T('tw_name_above', { what }), words: T('tw_name_words', { what }),
}[goal]);

export const wizardPart = {
    /* ======================================================================================================
       part: wizard: Template Studio (0.17.0): a template helper built goals first. The person says what they
       want to know (how many, whether any or all, which, a number from several, one value, above or below a
       line), then answers a few questions in their own terms; the blocks (lib/tpl/blocks.js) write the one
       Jinja for it, and Home Assistant renders it as it's built: its value now, whether it's available, and
       what it reads. Saved through Home Assistant's own template helper flow (state and availability), into
       the open function; Explain shows it step by step. On a wide screen the questions sit beside what it
       makes (the studio's canvas); on a phone they're one outline, top to bottom. Owns _tsw (PARTS).
       ====================================================================================================== */

    _twOpen(opt = {}) {
      this._closeMenu();
      const spec = opt.spec ? tplCleanSpec(opt.spec) : null;
      this._tsw = {
        goal: spec ? tplGoalOf(spec) : null,
        spec,
        key: opt.key || null,
        entryId: opt.entryId || null,
        name: opt.name || '',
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
        dest: 'helper',
        wmode: spec && spec.bands ? 'bands' : 'words',
        wrows: spec && spec.words ? spec.words.map((w) => [...w]) : [],
        brows: spec && spec.bands ? spec.bands.map((b) => [String(b[0]), b[1]]) : [],
        auto: '',
        as: 'condition',
      };
      this._twShow();
      this._twRun();
    },

    // a template helper made by the blocks (or written as they write it): reopened in them
    async _twFromHelper(n) {
      const res = await this._ws({ type: 'functions_board/sources', entity_ids: [n.key], include_templates: true }, { optional: 'an entity that isn\'t a template helper has no templates to give', fallback: null });
      const info = res && res.sources && res.sources[n.key];
      const t = (info && info.templates) || {};
      const rule = (info && info.rule && info.rule.kind === 'template' && info.rule) || {};
      const state = t.state || rule.state, avail = t.availability || rule.availability || '';
      const spec = state ? await this._twRead(state, avail) : null;
      if (!spec) return false;
      const st = this._hass.states[n.key], a = (st && st.attributes) || {}, e = this._entMap.get(n.key);
      this._twOpen({ spec, key: n.key, entryId: (e && e.config_entry_id) || null, name: a.friendly_name || n.name, unit: a.unit_of_measurement || '', dc: a.device_class || '', sc: a.state_class || '' });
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
      if (keep && !(base.src && base.src.by === 'entity') && keep.by !== 'entity') base.src = keep;
      if (keep && base.src && base.src.by === 'entity' && keep.by === 'entity') base.src = keep;
      if (!base.src) base.src = { by: 'label', id: (this._labels[0] && this._labels[0].label_id) || '' };
      tw.goal = id;
      tw.goalOpen = false;
      tw.spec = tplCleanSpec(base);
      if (id === 'above' && tw.spec.cmp) tw.spec.cmp = { op: 'gt', value: 0 };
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
      const tw = this._tsw, m = this._$.modal;
      if (!tw) return;
      m.hidden = false;
      m.innerHTML = `<div class="dlg twdlg" role="dialog" aria-modal="true" aria-label="${esc(T('tw_h'))}">
        <div class="twhead"><ha-icon icon="mdi:code-braces-box"></ha-icon><div><h3>${tw.key ? T('tw_h_of', { name: esc(tw.name) }) : T('tw_h')}</h3><div class="hint">${T('tw_lead')}</div></div></div>
        <div class="twgrid">
          <div class="twnowbox" aria-live="polite"></div>
          <ol class="twout" aria-label="${esc(T('tw_outline_a11y'))}"></ol>
          <div class="twtplbox"></div>
        </div>
        <div class="aval" role="alert"></div>
        <div class="btns twfoot">
          <button data-act="tw-explain"><ha-icon icon="mdi:text-box-search-outline"></ha-icon>${T('tw_explain')}</button>
          <button data-act="tw-yaml" title="${esc(T('tw_yaml_t'))}"><ha-icon icon="mdi:content-copy"></ha-icon>${T('tw_yaml')}</button>
          <span class="tsgrow"></span>
          <button data-act="modal-cancel">${T('close')}</button>
          <button class="primary" data-act="tw-save"${this._full() ? '' : ` disabled title="${esc(T('full_manager_only_switch_it'))}"`}>${tw.entryId ? T('tw_update') : T('tw_save')}</button>
        </div>
      </div>`;
      this._twDraw();
    },

    _twDraw() {
      const tw = this._tsw, m = this._$.modal;
      if (!tw || !m.querySelector('.twdlg')) return;
      this._put(m.querySelector('.twout'), this._twOutline());
      const [now, tpl] = this._twRight();
      this._put(m.querySelector('.twnowbox'), now);
      this._put(m.querySelector('.twtplbox'), tpl);
      const save = m.querySelector('[data-act="tw-save"]'), ex = m.querySelector('[data-act="tw-explain"]'), y = m.querySelector('[data-act="tw-yaml"]');
      const ready = !!this._twMade();
      if (ex) ex.disabled = !ready;
      if (y) y.disabled = !ready;
      const toAuto = tw.dest === 'automation' && ready && this._twMade().type === 'bool';
      if (save) save.textContent = toAuto ? T('tw_add_auto') : tw.entryId ? T('tw_update') : T('tw_save');
      if (save && this._full()) save.disabled = !ready || tw.busy || (toAuto && !tw.auto);
      const v = m.querySelector('.aval');
      if (v) v.textContent = tw.err || '';
    },

    // what the spec makes, once it reads something
    _twMade() {
      const tw = this._tsw, s = tw && tw.spec;
      if (!s) return null;
      const src = s.src;
      if ((src.by === 'entity' || src.by === 'group') && !src.id) return null;
      if (src.by === 'entities' && !src.ids.length) return null;
      if (['label', 'area', 'floor', 'device', 'integration'].includes(src.by) && !src.id) return null;
      return tplCompile(s);
    },

    // ---- the questions: one outline, numbered; each step says its answer once it has one
    _twStep(n, title, body, done) {
      return `<li class="twstep${done ? ' done' : ''}" data-key="step${n}"><div class="twnum" aria-hidden="true">${n}</div><div class="twbody"><div class="twq">${title}</div>${body}</div></li>`;
    },
    _twOutline() {
      const tw = this._tsw, s = tw.spec;
      const chips = GOALS.map((g) => `<button class="chip twgoal${tw.goal === g.id ? ' on' : ''}" aria-pressed="${tw.goal === g.id ? 'true' : 'false'}" data-act="tw-goal" data-goal="${g.id}"><ha-icon icon="${g.icon}"></ha-icon><span><b>${goalWords(g.id)[0]}</b><small>${goalWords(g.id)[1]}</small></span></button>`).join('');
      const g = GOALS.find((x) => x.id === tw.goal);
      const goalBody = g && !tw.goalOpen
        ? `<div class="twrow"><span class="twpicked"><ha-icon icon="${g.icon}"></ha-icon><b>${goalWords(g.id)[0]}</b></span><button class="chip" data-act="tw-goal-change">${T('tw_change')}</button></div>`
        : `<div class="twgoals">${chips}</div>`;
      let html = this._twStep(1, T('tw_q_goal'), goalBody, !!tw.goal);
      if (!s) return html;
      let i = 2;
      html += this._twStep(i++, s.src.by === 'entity' || tw.goal === 'value' ? T('tw_q_which_one') : T('tw_q_which'), this._twSourceHtml(), !!this._twMade());
      if (tw.goal === 'words') html += this._twStep(i++, T('tw_q_words'), this._twWordsHtml(), true);
      if (['count', 'yesno', 'names'].includes(tw.goal)) html += this._twStep(i++, tw.goal === 'yesno' ? T('tw_q_yesno') : T('tw_q_states'), this._twStatesHtml(), true);
      if (tw.goal === 'number' || (tw.goal === 'above' && s.src.by !== 'entity')) html += this._twStep(i++, T('tw_q_combine'), this._twCombineHtml(), true);
      if (tw.goal === 'above' || tw.goal === 'count') html += this._twStep(i++, tw.goal === 'count' ? T('tw_q_count_cmp') : T('tw_q_cmp'), this._twCmpHtml(), true);
      if (['number', 'value', 'above'].includes(tw.goal) && !s.cmp) html += this._twStep(i++, T('tw_q_round'), this._twRoundHtml(), true);
      if (tw.goal === 'names') html += this._twStep(i++, T('tw_q_empty'), `<input name="tw_empty" value="${esc(s.empty || '')}" placeholder="${esc(T('tw_empty_ph'))}" aria-label="${esc(T('tw_q_empty'))}">`, true);
      html += this._twStep(i++, T('tw_q_missing'), this._twMissingHtml(), true);
      const made = this._twMade();
      if (made && made.type === 'bool' && !tw.key) html += this._twStep(i++, T('tw_q_dest'), this._twDestHtml(), true);
      html += this._twStep(i++, tw.dest === 'automation' && made && made.type === 'bool' ? T('tw_q_auto') : T('tw_q_result'), tw.dest === 'automation' && made && made.type === 'bool' ? this._twAutoHtml() : this._twResultHtml(), tw.dest === 'automation' ? !!tw.auto : !!tw.name.trim());
      return html;
    },

    _twSourceHtml() {
      const tw = this._tsw, s = tw.spec, src = s.src;
      if (src.by === 'entity') {
        return `${this._twPicker([src.id].filter(Boolean), true)}${tw.goal === 'above' ? `<div class="twrow"><button class="chip" data-act="tw-by" data-by="entities">${T('tw_several_instead')}</button></div>` : ''}`;
      }
      const kinds = SET_BY.map((b) => `<button class="chip${src.by === b ? ' on' : ''}" aria-pressed="${src.by === b ? 'true' : 'false'}" data-act="tw-by" data-by="${b}">${byWords(b)}</button>`).join('');
      let pick = '';
      const sel = (opts, cur) => `<select name="tw_src_id" aria-label="${esc(byWords(src.by))}"><option value="">${T('tw_pick')}</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      if (src.by === 'label') pick = sel(this._labels.map((l) => [l.label_id, l.name]), src.id);
      else if (src.by === 'area') pick = sel([...this._areaMap.values()].map((a) => [a.area_id, a.name]), src.id);
      else if (src.by === 'floor') pick = sel([...this._floorMap.values()].map((f) => [f.floor_id, f.name]), src.id);
      else if (src.by === 'domain') pick = sel([...new Set(Object.keys(this._hass.states).map((id) => id.split('.')[0]))].sort().map((d) => [d, d]), src.domain);
      else if (src.by === 'group') pick = sel(Object.values(this._hass.states).filter((st) => Array.isArray(st.attributes.entity_id)).map((st) => [st.entity_id, (st.attributes.friendly_name || st.entity_id) + ' (' + st.entity_id + ')']), src.id);
      else if (src.by === 'entities') pick = this._twPicker(src.ids, false);
      if (src.by === 'device' || src.by === 'integration') pick = `<code>${esc(src.id)}</code>`;
      // narrowing, from what the set has now (Home Assistant's answer)
      let narrow = '';
      const all = tw.all || [];
      if (src.by !== 'entity' && all.length) {
        const doms = [...new Set(all.map((id) => id.split('.')[0]))].sort();
        const dcs = [...new Set(all.map((id) => this._hass.states[id] && this._hass.states[id].attributes.device_class).filter(Boolean))].sort();
        const only = s.only || {};
        if (src.by !== 'domain' && doms.length > 1) narrow += `<label class="twinl">${T('tw_only_domain')} <select name="tw_dom"><option value="">${T('tw_any_kind')}</option>${doms.map((d) => `<option value="${esc(d)}"${only.domain === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>`;
        if (dcs.length && (dcs.length > 1 || only.dc)) narrow += `<label class="twinl">${T('tw_only_dc')} <select name="tw_dc"><option value="">${T('tw_any_kind')}</option>${dcs.map((d) => `<option value="${esc(d)}"${only.dc === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>`;
      }
      const count = tw.members ? `<div class="hint">${P('tw_members_n', tw.members.length)}${tw.members.length ? ': ' + esc(tw.members.slice(0, 8).map((id) => this._nameOf(id)).join(', ')) + (tw.members.length > 8 ? T('and_more', { n: tw.members.length - 8 }) : '') : ''}</div>` : '';
      return `<div class="twchips">${kinds}</div>${pick}${narrow ? `<div class="twrow">${narrow}</div>` : ''}${count}`;
    },

    // entities to pick from: numbers for the number goals; the filter matches a name or an id
    _twPicker(selected, single) {
      const tw = this._tsw, want = new Set(selected), q = tw.filter.trim().toLowerCase();
      const numeric = ['number', 'value', 'above'].includes(tw.goal);
      const pool = Object.values(this._hass.states)
        .filter((st) => !numeric || isNum(st.state) || ['sensor', 'input_number', 'number'].includes(st.entity_id.split('.')[0]))
        .map((st) => ({ id: st.entity_id, name: st.attributes.friendly_name || st.entity_id, state: st.state }))
        .filter((e) => !q || e.name.toLowerCase().includes(q) || e.id.includes(q))
        .sort((a, b) => (want.has(b.id) - want.has(a.id)) || a.name.localeCompare(b.name));
      const shown = pool.slice(0, 40);
      return `<input name="tw_eflt" value="${esc(tw.filter)}" placeholder="${esc(T('tw_filter_ph'))}" aria-label="${esc(T('tw_filter_ph'))}">
        <div class="twchips twents">${shown.map((e) => `<button class="chip${want.has(e.id) ? ' on' : ''}" aria-pressed="${want.has(e.id) ? 'true' : 'false'}" data-act="tw-ent" data-k="${esc(e.id)}" data-one="${single ? '1' : ''}" title="${esc(e.id)}">${esc(e.name)} <small>${esc(e.state)}</small></button>`).join('') || `<span class="muted">${T('tw_none_match')}</span>`}</div>
        ${single ? '' : `<div class="hint">${P('tw_picked_n', want.size)}</div>`}`;
    },

    // which states count: the ones the set's members have now, and the usual ones for their kind
    _twStatesHtml() {
      const tw = this._tsw, s = tw.spec, cur = new Set(s.state || []);
      const seen = new Set();
      (tw.members || []).forEach((id) => {
        const st = this._hass.states[id];
        if (st && !['unavailable', 'unknown'].includes(st.state)) seen.add(st.state);
        (COMMON_STATES[id.split('.')[0]] || []).forEach((x) => seen.add(x));
      });
      (s.state || []).forEach((x) => seen.add(x));
      if (!seen.size) ['on', 'off'].forEach((x) => seen.add(x));
      let lead = '';
      if (tw.goal === 'yesno') {
        lead = `<div class="twchips">${['any', 'all', 'none'].map((c) => `<button class="chip${s.combine === c ? ' on' : ''}" aria-pressed="${s.combine === c ? 'true' : 'false'}" data-act="tw-combine" data-c="${c}">${combineWords(c)}</button>`).join('')}</div>`;
      }
      return `${lead}<div class="twchips">${[...seen].map((x) => `<button class="chip${cur.has(x) ? ' on' : ''}" aria-pressed="${cur.has(x) ? 'true' : 'false'}" data-act="tw-state" data-st="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <input name="tw_state_add" placeholder="${esc(T('tw_state_ph'))}" aria-label="${esc(T('tw_state_ph'))}">`;
    },
    // a state said in words (a row per state), or a number by bands (below this, say that)
    _twWordsHtml() {
      const tw = this._tsw, s = tw.spec;
      const modes = [['words', T('tw_wmode_words')], ['bands', T('tw_wmode_bands')]].map(([v, l]) => `<button class="chip${tw.wmode === v ? ' on' : ''}" aria-pressed="${tw.wmode === v ? 'true' : 'false'}" data-act="tw-wmode" data-v="${v}">${l}</button>`).join('');
      let rows;
      if (tw.wmode === 'words') {
        rows = tw.wrows.map(([k, v], i) => `<div class="twrow twpair" data-key="w${i}"><input name="tw_ws_${i}" value="${esc(k)}" placeholder="${esc(T('tw_w_state'))}" aria-label="${esc(T('tw_w_state'))}"><span aria-hidden="true">→</span><input name="tw_wt_${i}" value="${esc(v)}" placeholder="${esc(T('tw_w_text'))}" aria-label="${esc(T('tw_w_text'))}"><button class="chip" data-act="tw-row-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`).join('');
      } else {
        rows = tw.brows.map(([k, v], i) => `<div class="twrow twpair" data-key="b${i}"><span>${T('tw_b_below')}</span><input name="tw_bn_${i}" type="number" step="any" value="${esc(k)}" class="twnum-in" aria-label="${esc(T('tw_b_below'))}"><span aria-hidden="true">→</span><input name="tw_bt_${i}" value="${esc(v)}" placeholder="${esc(T('tw_w_text'))}" aria-label="${esc(T('tw_w_text'))}"><button class="chip" data-act="tw-row-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`).join('')
          + `<div class="twrow twpair"><span>${T('tw_b_above')}</span><input name="tw_top" value="${esc(s.top || '')}" placeholder="High" aria-label="${esc(T('tw_b_above'))}"></div>`;
      }
      return `<div class="twchips">${modes}</div>${rows}<div class="twrow"><button class="chip" data-act="tw-row-add"><ha-icon icon="mdi:plus"></ha-icon>${T('tw_row_add')}</button></div>
        <label class="twform">${tw.wmode === 'words' ? T('tw_w_other') : T('tw_b_other')}<input name="tw_other" value="${esc(s.other || '')}" placeholder="Unknown"></label>`;
    },
    // the rows into the spec (rows being typed stay as they are; the spec takes the complete ones)
    _twRows() {
      const tw = this._tsw;
      this._twSet((s) => {
        if (tw.wmode === 'words') { s.words = tw.wrows.filter((r) => String(r[0]).trim()); delete s.bands; delete s.top; }
        else { s.bands = tw.brows.filter((r) => isNum(r[0])).map((r) => [+r[0], r[1]]); delete s.words; if (!s.bands.length) s.bands = [[0, '']]; }
      });
    },
    // rows to start from: the states an entity of its kind has, or bands for a number
    _twRowsFor(id) {
      const tw = this._tsw, st = this._hass.states[id];
      if (!st) return;
      if (isNum(st.state) || st.attributes.unit_of_measurement) {
        tw.wmode = 'bands';
        tw.brows = [['20', T('tw_b_low')], ['80', T('tw_b_ok')]];
        tw.spec.top = T('tw_b_high');
      } else {
        tw.wmode = 'words';
        const states = [...new Set([...(COMMON_STATES[id.split('.')[0]] || []), ...(['unavailable', 'unknown'].includes(st.state) ? [] : [st.state])])];
        tw.wrows = states.map((x) => [x, pretty(x)]);
      }
    },

    _twCombineHtml() {
      const s = this._tsw.spec;
      return `<div class="twchips">${NUM_COMBINE.map((c) => `<button class="chip${s.combine === c ? ' on' : ''}" aria-pressed="${s.combine === c ? 'true' : 'false'}" data-act="tw-combine" data-c="${c}">${combineWords(c)}</button>`).join('')}</div>`;
    },
    _twCmpHtml() {
      const s = this._tsw.spec, c = s.cmp || { op: 'gt', value: '' }, on = !!s.cmp;
      const off = this._tsw.goal === 'count' ? `<button class="chip${on ? '' : ' on'}" data-act="tw-cmp-off">${T('tw_cmp_none')}</button>` : '';
      return `<div class="twrow">${off}<select name="tw_op" aria-label="${esc(T('tw_q_cmp'))}">${OP_LIST.map((o) => `<option value="${o}"${on && c.op === o ? ' selected' : ''}>${opWords(o)}</option>`).join('')}</select>
        <input name="tw_val" type="number" step="any" value="${on ? esc(String(c.value)) : ''}" placeholder="0" aria-label="${esc(T('tw_cmp_value'))}" class="twnum-in"></div>`;
    },
    _twRoundHtml() {
      const s = this._tsw.spec;
      const opts = [['', T('tw_round_no')], ...[0, 1, 2, 3].map((n) => [String(n), P('tw_round_n', n)])];
      return `<select name="tw_round" aria-label="${esc(T('tw_q_round'))}">${opts.map(([v, l]) => `<option value="${v}"${String(s.round ?? '') === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    },
    _twMissingHtml() {
      const s = this._tsw.spec;
      if (s.combine === 'words') {
        const opts = [['skip', T('tw_m_say_other'), T('tw_m_say_other_d')], ['unavailable', T('tw_m_unavailable'), T('tw_m_unavailable_one')]];
        return `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_missing'))}">${opts.map(([o, l, d]) => `<button class="twchoice${s.missing === o ? ' on' : ''}" role="radio" aria-checked="${s.missing === o ? 'true' : 'false'}" data-act="tw-missing" data-m="${o}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>`;
      }
      const opts = s.combine === 'value' ? ['unavailable', 'zero'] : ['sum', 'average', 'median', 'min', 'max'].includes(s.combine) ? ['skip', 'unavailable', 'zero'] : ['skip', 'unavailable'];
      return `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_missing'))}">${opts.map((o) => `<button class="twchoice${s.missing === o ? ' on' : ''}" role="radio" aria-checked="${s.missing === o ? 'true' : 'false'}" data-act="tw-missing" data-m="${o}"><b>${missingWords(o, s.src.by === 'entity')[0]}</b><small>${missingWords(o, s.src.by === 'entity')[1]}</small></button>`).join('')}</div>`;
    },
    // a yes or no can go straight into an automation: as a condition, or as a trigger
    _twDestHtml() {
      const tw = this._tsw;
      const opts = [['helper', T('tw_dest_helper'), T('tw_dest_helper_d')], ['automation', T('tw_dest_auto'), T('tw_dest_auto_d')]];
      return `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_dest'))}">${opts.map(([v, l, d]) => `<button class="twchoice${tw.dest === v ? ' on' : ''}" role="radio" aria-checked="${tw.dest === v ? 'true' : 'false'}" data-act="tw-dest" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>`;
    },
    _twAutoHtml() {
      const tw = this._tsw, mine = new Set(this._model ? [...this._model.nodes.keys()] : []);
      const autos = this._ents.filter((e) => e.entity_id.startsWith('automation.'))
        .map((e) => ({ id: e.entity_id, name: this._nameOf(e.entity_id), mine: mine.has(e.entity_id) }))
        .sort((a, b) => (b.mine - a.mine) || a.name.localeCompare(b.name));
      const as = [['condition', T('tw_as_condition'), T('tw_as_condition_d')], ['trigger', T('tw_as_trigger'), T('tw_as_trigger_d')]];
      return `<select name="tw_auto" aria-label="${esc(T('tw_q_auto'))}"><option value="">${T('tw_pick')}</option>${autos.map((a) => `<option value="${esc(a.id)}"${tw.auto === a.id ? ' selected' : ''}>${esc(a.name)}${a.mine ? ' ★' : ''}</option>`).join('')}</select>
        <div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_as'))}">${as.map(([v, l, d]) => `<button class="twchoice${tw.as === v ? ' on' : ''}" role="radio" aria-checked="${tw.as === v ? 'true' : 'false'}" data-act="tw-as" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
        <label class="twform">${T('tw_alias')}<input name="tw_name" value="${esc(tw.name)}" placeholder="${esc(this._twNameGuess())}"></label>`;
    },

    _twResultHtml() {
      const tw = this._tsw, made = this._twMade(), type = made ? made.type : 'number';
      const unit = this._twUnit();
      const dcs = type === 'bool' ? DC_BINARY : DC_SENSOR;
      return `<div class="twform">
        <label>${T('tw_name')}<input name="tw_name" value="${esc(tw.name)}" placeholder="${esc(this._twNameGuess())}"></label>
        ${type === 'number' ? `<label>${T('tw_unit')}<input name="tw_unit" value="${esc(tw.unit)}" placeholder="${esc(unit)}"></label>` : ''}
        ${type !== 'text' ? `<label>${T('tw_dc')}<select name="tw_devcls">${dcs.map((d) => `<option value="${d}"${tw.dc === d ? ' selected' : ''}>${d ? esc(d) : T('tw_dc_none')}</option>`).join('')}</select></label>` : ''}
        ${type === 'number' ? `<label class="twinl"><input type="checkbox" name="tw_meas"${tw.sc === 'measurement' ? ' checked' : ''}> ${T('tw_measurement')}</label>` : ''}
        <div class="hint">${type === 'bool' ? T('tw_makes_binary') : T('tw_makes_sensor')}</div>
      </div>`;
    },
    // the unit its members have, when they agree
    _twUnit() {
      const us = new Set((this._tsw.members || []).map((id) => this._hass.states[id] && this._hass.states[id].attributes.unit_of_measurement).filter(Boolean));
      return us.size === 1 ? [...us][0] : '';
    },
    _twNameGuess() {
      const s = this._tsw.spec;
      if (!s) return T('tw_name_ph');
      const src = s.src;
      const what = src.by === 'entity' ? this._nameOf(src.id)
        : src.by === 'label' ? ((this._labelMap.get(src.id) || {}).name || src.id)
          : src.by === 'area' ? ((this._areaMap.get(src.id) || {}).name || src.id)
            : src.by === 'floor' ? ((this._floorMap.get(src.id) || {}).name || src.id)
              : src.by === 'domain' ? src.domain : src.by === 'group' ? this._nameOf(src.id) : T('tw_picked');
      return nameGuess(this._tsw.goal, what || '', (s.state || []).join('/')) || T('tw_name_ph');
    },

    // ---- what it makes, beside the questions: Home Assistant's value now, and the template
    _twRight() {
      const tw = this._tsw, made = this._twMade();
      if (!made) return [`<div class="tspane"><div class="muted">${tw.spec ? T('tw_need_source') : T('tw_pick_goal')}</div></div>`, ''];
      const l = tw.live;
      const val = (r, type) => (!r ? `<span class="muted">${T('tx_reading')}</span>` : r.error ? `<span class="txbadv">${esc(T('tx_cant', { error: r.error }))}</span>` : `<code class="twval">${esc(this._twShown(r.result, type))}</code>`);
      const unit = made.type === 'number' ? (this._tsw.unit || this._twUnit()) : '';
      return [`<div class="tspane">
          <div class="tsphead"><span>${T('tw_now_h')}</span></div>
          <div class="twbig">${val(l && l.state, made.type)}${unit && l && l.state && !l.state.error && l.state.result != null ? ` <span class="muted">${esc(unit)}</span>` : ''}</div>
          ${made.availability ? `<div class="hint">${T('tw_avail_now')} ${val(l && l.avail, 'yesno')}</div>` : ''}
          <div class="hint">${typeWords(made.type)}</div>
        </div>`, `<div class="tspane">
          <div class="tsphead"><span>${T('tw_tpl_h')}</span></div>
          <label class="txlab">${T('ts_src_state')}</label><pre class="twcode">${esc(made.state)}</pre>
          ${made.availability ? `<label class="txlab">${T('ts_src_avail')}</label><pre class="twcode">${esc(made.availability)}</pre>` : ''}
          <div class="hint">${T('tw_tpl_note')}</div>
        </div>`];
    },
    _twShown(r, type) {
      if (type === 'yesno') return r === true || r === 'True' ? T('tw_yes') : T('tw_no');
      if (r == null || r === 'None') return T('tw_unknown');
      if (type === 'bool' || typeof r === 'boolean') return r === true || r === 'True' ? T('tw_on') : T('tw_off');
      if (typeof r === 'string') return r === '' ? T('tw_empty_text') : r;
      return String(r);
    },

    // Home Assistant renders it: the value, the availability, and the set's members (narrowed and not)
    async _twRun() {
      const tw = this._tsw;
      if (!tw || !tw.spec) return;
      const seq = ++tw.seq, made = this._twMade();
      const live = () => this._tsw === tw && seq === tw.seq && !!this._$.modal.querySelector('.twdlg');
      const r = (t) => this._renderRaw(t).then((v) => ({ result: v }), (e) => ({ error: String((e && e.message) || e) }));
      const ids = (t) => this._renderRaw(`{{ ${t} | map(attribute='entity_id') | list | tojson }}`).then((v) => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return null; } }, () => null);
      const set = tplSetOf(tw.spec), whole = tplSetOf(tw.spec, false);
      const [state, avail, members, all] = await Promise.all([
        made ? r(made.state) : null,
        made && made.availability ? r(made.availability) : null,
        made && set ? ids(set) : null,
        made && whole ? ids(whole) : null,
      ]);
      if (!live()) return;
      tw.live = made ? { state, avail } : null;
      tw.members = members || (made && tw.spec.src.by === 'entity' ? [tw.spec.src.id] : null);
      tw.all = all || tw.members;
      this._twDraw();
    },

    // ---- the person's answers
    _twBy(by) {
      this._twSet((s) => {
        if (by === 'entities') {
          const keep = s.src.by === 'entity' && s.src.id ? [s.src.id] : [];
          s.src = { by: 'entities', ids: keep };
          if (s.combine === 'value') s.combine = 'average';
        } else s.src = { by, id: '', domain: by === 'domain' ? 'light' : undefined };
        delete s.only;
      });
    },
    _twEnt(id, one) {
      const tw = this._tsw;
      if (tw.goal === 'words' && one && tw.spec.src.id !== id) {
        tw.spec = tplCleanSpec(Object.assign({}, tw.spec, { src: { by: 'entity', id } }));
        this._twRowsFor(id);
        this._twRows();
        return;
      }
      this._twSet((s) => {
        if (one) s.src = { by: 'entity', id: s.src.id === id ? '' : id };
        else {
          const ids = new Set(s.src.ids || []);
          if (ids.has(id)) ids.delete(id); else ids.add(id);
          s.src = { by: 'entities', ids: [...ids] };
        }
      });
    },
    _twState(st) {
      this._twSet((s) => {
        const cur = new Set(s.state || []);
        if (cur.has(st) && cur.size > 1) cur.delete(st); else cur.add(st);
        s.state = [...cur];
      });
    },
    _twCombine(c) { this._twSet((s) => { s.combine = c; }); },
    _twMissing(mm) { this._twSet((s) => { s.missing = mm; }); },
    _twCmpOff() { this._twSet((s) => { delete s.cmp; }); },
    _twRowAdd() {
      const tw = this._tsw;
      if (tw.wmode === 'words') tw.wrows.push(['', '']);
      else { const last = tw.brows.length ? +tw.brows[tw.brows.length - 1][0] : 0; tw.brows.push([String((isNum(last) ? last : 0) + 10), '']); }
      this._twRows();
    },
    _twRowDel(i) {
      const tw = this._tsw;
      (tw.wmode === 'words' ? tw.wrows : tw.brows).splice(i, 1);
      this._twRows();
    },
    _twWmode(v) {
      const tw = this._tsw;
      tw.wmode = v;
      if (v === 'bands' && !tw.brows.length) { tw.brows = [['20', T('tw_b_low')], ['80', T('tw_b_ok')]]; tw.spec.top = tw.spec.top || T('tw_b_high'); }
      if (v === 'words' && !tw.wrows.length) tw.wrows = [['on', 'On'], ['off', 'Off']];
      this._twRows();
    },

    _twChange(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_src_id') this._twSet((s) => { if (s.src.by === 'domain') s.src.domain = v; else s.src.id = v; delete s.only; });
      else if (t.name === 'tw_dom') this._twSet((s) => { s.only = Object.assign({}, s.only, { domain: v || undefined }); });
      else if (t.name === 'tw_dc') this._twSet((s) => { s.only = Object.assign({}, s.only, { dc: v || undefined }); });
      else if (t.name === 'tw_round') this._twSet((s) => { if (v === '') delete s.round; else s.round = +v; });
      else if (t.name === 'tw_op') this._twSet((s) => { s.cmp = { op: v, value: s.cmp ? s.cmp.value : 0 }; });
      else if (t.name === 'tw_state_add') { const x = v.trim(); t.value = ''; if (x) this._twSet((s) => { s.state = [...new Set([...(s.state || []), x])]; }); }
      else if (t.name === 'tw_devcls') { tw.dc = v; this._twDraw(); }
      else if (t.name === 'tw_meas') { tw.sc = t.checked ? 'measurement' : ''; }
      else if (t.name === 'tw_auto') { tw.auto = v; this._twDraw(); }
      else return this._twInput(t);
      return true;
    },
    _twInput(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_eflt') { tw.filter = v; this._twDraw(); }
      else if (t.name === 'tw_name') tw.name = v;
      else if (t.name === 'tw_unit') { tw.unit = v; this._clock.after('tw-draw', 300, () => this._twDraw()); }
      else if (t.name === 'tw_empty') this._twSet((s) => { s.empty = v; });
      else if (t.name === 'tw_other') this._twSet((s) => { s.other = v; });
      else if (t.name === 'tw_top') this._twSet((s) => { s.top = v; });
      else if (/^tw_(ws|wt|bn|bt)_\d+$/.test(t.name)) {
        const [, kind, i] = t.name.match(/^tw_(ws|wt|bn|bt)_(\d+)$/);
        const rows = kind[0] === 'w' ? tw.wrows : tw.brows, row = rows[+i];
        if (!row) return true;
        row[kind[1] === 's' || kind[1] === 'n' ? 0 : 1] = v;
        this._twRows();
      }
      else if (t.name === 'tw_val') { if (isNum(v)) this._twSet((s) => { s.cmp = { op: s.cmp ? s.cmp.op : 'gt', value: +v }; }); }
      else return false;
      return true;
    },

    // ---- what it gives: Explain, the YAML, and the helper itself
    _twExplain() {
      const made = this._twMade();
      if (!made) return;
      const sources = [{ place: T('ts_src_state'), template: made.state }];
      if (made.availability) sources.push({ place: T('ts_src_avail'), template: made.availability });
      this._txOpen({ name: this._tsw.name.trim() || this._twNameGuess(), sources });
      this._toast(T('tw_explaining'), [{ text: T('nb_back'), fn: () => this._twShow() }]);
    },
    _twYamlText() {
      const tw = this._tsw, made = this._twMade();
      const name = tw.name.trim() || this._twNameGuess();
      const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
      const lines = ['template:', `  - ${made.type === 'bool' ? 'binary_sensor' : 'sensor'}:`, `      - name: ${q(name)}`];
      const unit = tw.unit.trim() || (made.type === 'number' ? this._twUnit() : '');
      if (made.type === 'number' && unit) lines.push(`        unit_of_measurement: ${q(unit)}`);
      if (tw.dc && made.type !== 'text') lines.push(`        device_class: ${tw.dc}`);
      if (tw.sc && made.type === 'number') lines.push(`        state_class: ${tw.sc}`);
      lines.push('        state: >', '          ' + made.state);
      if (made.availability) lines.push('        availability: >', '          ' + made.availability);
      return lines.join('\n') + '\n';
    },
    async _twYaml() {
      if (!this._twMade()) return;
      try { await navigator.clipboard.writeText(this._twYamlText()); this._toast(T('tw_yaml_copied')); } catch (e) { this._toast(T('tx_copy_failed')); }
    },

    // Home Assistant's own template helper flow: a new helper, or the one it reopened (its options flow)
    async _twSave() {
      const tw = this._tsw, made = this._twMade(), m = this._$.modal;
      if (!tw || !made || !this._full() || tw.busy) return;
      if (tw.dest === 'automation' && made.type === 'bool') { await this._twToAuto(); return; }
      const name = tw.name.trim() || this._twNameGuess();
      const domain = made.type === 'bool' ? 'binary_sensor' : 'sensor';
      const unit = tw.unit.trim() || (made.type === 'number' ? this._twUnit() : '');
      const wanted = { name, state: made.state };
      if (domain === 'sensor' && made.type === 'number' && unit) wanted.unit_of_measurement = unit;
      if (tw.dc && made.type !== 'text') wanted.device_class = tw.dc;
      if (domain === 'sensor' && made.type === 'number' && tw.sc) wanted.state_class = tw.sc;
      tw.busy = true;
      this._twDraw();
      const label = this._model ? this._model.label : null;
      try {
        let entityId = tw.key, entryId = tw.entryId;
        if (entryId) {
          const f0 = await this._api('POST', 'config/config_entries/options/flow', { handler: entryId });
          if (!f0 || !f0.flow_id) throw new Error('options flow did not start');
          const body = this._twBody(f0.data_schema, wanted, made.availability);
          delete body.name;
          const f1 = await this._api('POST', `config/config_entries/options/flow/${encodeURIComponent(f0.flow_id)}`, body);
          if (f1 && f1.errors && Object.keys(f1.errors).length) throw new Error(Object.values(f1.errors).join(', '));
        } else {
          let step = await this._api('POST', 'config/config_entries/flow', { handler: 'template', show_advanced_options: true });
          if (!step || !step.flow_id) throw new Error('template helper flow did not start');
          if (step.type === 'menu') step = await this._api('POST', `config/config_entries/flow/${encodeURIComponent(step.flow_id)}`, { next_step_id: domain });
          const fin = await this._api('POST', `config/config_entries/flow/${encodeURIComponent(step.flow_id)}`, this._twBody(step.data_schema, wanted, made.availability));
          if (fin && fin.errors && Object.keys(fin.errors).length) throw new Error(Object.values(fin.errors).join(', '));
          if (fin && fin.type !== 'create_entry') throw new Error(fin.reason || fin.type || 'not created');
          entryId = (fin.result && fin.result.entry_id) || null;
          for (let i = 0; i < 30 && !entityId; i++) {
            this._store.changed('reg');
            await this._regNow();
            const found = entryId && this._ents.find((e) => e.config_entry_id === entryId);
            if (found) entityId = found.entity_id;
            else await this._clock.pause(200);
          }
          if (!entityId && this._entMap.has(`${domain}.${slugify(name)}`)) entityId = `${domain}.${slugify(name)}`;
          if (entityId && label) await this._bldLabel(entityId, label);
        }
        if (entityId && label) {
          const LL = this._layout(label);
          LL.builders = Object.assign({}, LL.builders || {}, { [entityId]: { kind: 'blocks', spec: made.spec } });
          this._save();
        }
        const madeEntry = tw.entryId ? null : entryId;
        this._closeModal();
        this._tsw = null;
        this._store.changed('reg');
        if (label) this._open(label, true);
        if (madeEntry) {
          this._history({
            label,
            text: T('ts_step_new', { name }),
            undo: async () => {
              await this._api('DELETE', `config/config_entries/entry/${encodeURIComponent(madeEntry)}`);
              if (label && entityId) { const LL = this._layout(label); if (LL.builders) { delete LL.builders[entityId]; this._save(); } }
              this._store.changed('reg');
            },
            redo: () => { this._toast(T('ts_redo_note')); },
          });
        }
        this._toast(madeEntry ? T('ts_created', { name, fnName: label ? this._fnName(label) : '' }) : T('ts_updated', { name }), madeEntry ? [{ text: T('undo'), fn: () => this._undo() }] : []);
      } catch (e) {
        tw.busy = false;
        tw.err = T('ts_not_saved', { e: (e && (e.message || e.code)) || e });
        if (m.querySelector('.twdlg')) this._twDraw();
      }
    },
    // into an automation, through Home Assistant's own config API: a template condition or trigger, at the end
    async _twToAuto() {
      const tw = this._tsw, made = this._twMade(), m = this._$.modal;
      if (!tw.auto) return;
      tw.busy = true;
      this._twDraw();
      const label = this._model ? this._model.label : null, name = tw.name.trim() || this._twNameGuess(), key = tw.auto;
      try {
        const before = await this._fetchConfig(key);
        if (!before || !before.id) throw new Error(T('tw_auto_not_ui'));
        const cfg = JSON.parse(JSON.stringify(before));
        const one = tw.as === 'trigger' ? { trigger: 'template', value_template: made.state, alias: name } : { condition: 'template', value_template: made.state, alias: name };
        const k = tw.as === 'trigger' ? (cfg.trigger && !cfg.triggers ? 'trigger' : 'triggers') : (cfg.condition && !cfg.conditions ? 'condition' : 'conditions');
        if (k === 'trigger' && one.trigger) { one.platform = 'template'; delete one.trigger; }
        cfg[k] = [...(Array.isArray(cfg[k]) ? cfg[k] : cfg[k] ? [cfg[k]] : []), one];
        await this._saveCfg('automation', before.id, cfg);
        this._store.changed('cfg:');
        this._closeModal();
        this._tsw = null;
        const autoName = this._nameOf(key);
        this._history({
          label,
          text: T('tw_step_auto', { name: autoName }),
          undo: async () => { await this._saveCfg('automation', before.id, before); this._store.changed('cfg:'); },
          redo: async () => { await this._saveCfg('automation', before.id, cfg); this._store.changed('cfg:'); },
        });
        if (label) this._open(label, true);
        this._toast(tw.as === 'trigger' ? T('tw_added_trigger', { name: autoName }) : T('tw_added_condition', { name: autoName }), [{ text: T('undo'), fn: () => this._undo() }]);
      } catch (e) {
        tw.busy = false;
        tw.err = T('ts_not_saved', { e: (e && (e.message || e.code)) || e });
        if (m.querySelector('.twdlg')) this._twDraw();
      }
    },

    // the flow's form filled: only the fields it has, the availability in its section (Advanced options) when it has one
    _twBody(schema, wanted, availability) {
      const fields = Array.isArray(schema) ? schema : [];
      const names = new Set(fields.map((f) => f && f.name).filter(Boolean));
      const out = {};
      Object.entries(wanted).forEach(([k, v]) => { if ((!names.size || names.has(k)) && v !== '' && v != null) out[k] = v; });
      const sec = fields.find((f) => f && f.type === 'expandable' && Array.isArray(f.schema) && f.schema.some((x) => x && x.name === 'availability'));
      if (sec) out[sec.name] = availability ? { availability } : {};
      else if (availability && (!names.size || names.has('availability'))) out.availability = availability;
      return out;
    },
};
