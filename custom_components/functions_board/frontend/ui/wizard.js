import { OFFSET_MAX, P, SUN_OFFSET_MAX, T, TPL_KINDS, esc, slugify, tplAction, tplActionRead, tplCleanSpec, tplCompile, tplDecompile, tplFields, tplGoalOf, tplHelper, tplKindsFor, tplOffsetText, tplPut, tplReadOffset, tplSetOf } from '../lib/index.js';

// what the person wants the template for, first; each goal starts from a spec the blocks compile
const GOALS = [
  { id: 'count', icon: 'mdi:counter', spec: { combine: 'count', state: ['on'] } },
  { id: 'yesno', icon: 'mdi:check-decagram-outline', spec: { combine: 'any', state: ['on'] } },
  { id: 'names', icon: 'mdi:format-list-bulleted', spec: { combine: 'names', state: ['on'] } },
  { id: 'number', icon: 'mdi:sigma', spec: { combine: 'average' } },
  { id: 'value', icon: 'mdi:numeric', spec: { src: { by: 'entity', id: '' } } },
  { id: 'above', icon: 'mdi:arrow-collapse-up', spec: { src: { by: 'entity', id: '' }, cmp: { op: 'gt', value: 0 } } },
  { id: 'words', icon: 'mdi:message-text-outline', spec: { src: { by: 'entity', id: '' }, combine: 'words' } },
  { id: 'since', icon: 'mdi:timer-sand', spec: { src: { by: 'entity', id: '' }, combine: 'since', state: ['on'] } },
  { id: 'until', icon: 'mdi:calendar-clock', spec: { src: { by: 'entity', id: '' }, combine: 'until' } },
  { id: 'window', icon: 'mdi:clock-time-four-outline', spec: { src: { by: 'clock' }, combine: 'window', from: '22:00', to: '06:00' } },
  { id: 'logic', icon: 'mdi:set-center', spec: { src: { by: 'conds', conds: [] }, combine: 'logic' } },
  { id: 'message', icon: 'mdi:text-box-edit-outline', spec: { src: { by: 'message', parts: [] }, combine: 'message' } },
  { id: 'sun', icon: 'mdi:weather-sunset', spec: { src: { by: 'sun' }, combine: 'sun', event: 'next_setting', offset: -1800 } },
  { id: 'remember', icon: 'mdi:history', spec: { src: { by: 'entity', id: '' }, combine: 'remember' } },
];
const SUN_EVENTS = ['next_rising', 'next_setting', 'next_dawn', 'next_dusk', 'next_noon', 'next_midnight'];
const WEEK = [0, 1, 2, 3, 4, 5, 6];
const SKIP_ATTRS = new Set(['friendly_name', 'icon', 'entity_picture', 'supported_features', 'device_class', 'unit_of_measurement', 'state_class', 'attribution', 'restored', 'editable', 'id', 'entity_id', 'assumed_state']);
const pretty = (st) => { const x = String(st).replace(/_/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1); };
const SET_BY = ['label', 'area', 'floor', 'domain', 'group', 'entities'];
const NUM_COMBINE = ['average', 'sum', 'median', 'min', 'max'];
const OP_LIST = ['gt', 'ge', 'lt', 'le', 'eq', 'ne'];
const DC_BINARY = ['', 'window', 'door', 'opening', 'garage_door', 'motion', 'occupancy', 'presence', 'moisture', 'smoke', 'gas', 'safety', 'problem', 'power', 'plug', 'light', 'lock', 'connectivity', 'battery', 'heat', 'cold', 'running', 'update'];
const DC_SENSOR = ['', 'temperature', 'humidity', 'power', 'energy', 'illuminance', 'battery', 'pressure', 'voltage', 'current', 'carbon_dioxide', 'pm25', 'moisture', 'distance', 'duration', 'speed', 'volume', 'water', 'gas', 'monetary'];
const COMMON_STATES = { binary_sensor: ['on', 'off'], input_boolean: ['on', 'off'], automation: ['on', 'off'], alarm_control_panel: ['disarmed', 'armed_home', 'armed_away', 'triggered'], vacuum: ['cleaning', 'docked', 'returning'], sun: ['above_horizon', 'below_horizon'], cover: ['open', 'closed', 'opening', 'closing'], lock: ['locked', 'unlocked'], person: ['home', 'not_home'], device_tracker: ['home', 'not_home'], light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], media_player: ['playing', 'paused', 'idle', 'off'], climate: ['heat', 'cool', 'off'] };
const isNum = (v) => v !== '' && v != null && Number.isFinite(+v);
// the words for each choice (keys written out, for the static check)
const goalWords = (id) => ({
  count: [T('tw_goal_count'), T('tw_goal_count_d')], yesno: [T('tw_goal_yesno'), T('tw_goal_yesno_d')], names: [T('tw_goal_names'), T('tw_goal_names_d')],
  number: [T('tw_goal_number'), T('tw_goal_number_d')], value: [T('tw_goal_value'), T('tw_goal_value_d')], above: [T('tw_goal_above'), T('tw_goal_above_d')],
  words: [T('tw_goal_words'), T('tw_goal_words_d')],
  since: [T('tw_goal_since'), T('tw_goal_since_d')], until: [T('tw_goal_until'), T('tw_goal_until_d')],
  window: [T('tw_goal_window'), T('tw_goal_window_d')], logic: [T('tw_goal_logic'), T('tw_goal_logic_d')], message: [T('tw_goal_message'), T('tw_goal_message_d')],
  sun: [T('tw_goal_sun'), T('tw_goal_sun_d')], remember: [T('tw_goal_remember'), T('tw_goal_remember_d')],
}[id]);
const sunWords = (e) => ({ next_rising: T('tw_sun_rising'), next_setting: T('tw_sun_setting'), next_dawn: T('tw_sun_dawn'), next_dusk: T('tw_sun_dusk'), next_noon: T('tw_sun_noon'), next_midnight: T('tw_sun_midnight') }[e]);
const kindWords = (k) => ({
  binary_sensor: [T('tw_k_binary'), T('tw_k_binary_d')], sensor: [T('tw_k_sensor'), T('tw_k_sensor_d')], switch: [T('tw_k_switch'), T('tw_k_switch_d')],
  light: [T('tw_k_light'), T('tw_k_light_d')], fan: [T('tw_k_fan'), T('tw_k_fan_d')], lock: [T('tw_k_lock'), T('tw_k_lock_d')],
  cover: [T('tw_k_cover'), T('tw_k_cover_d')], number: [T('tw_k_number'), T('tw_k_number_d')],
}[k]);
const actWords = (k) => ({ turn_on: T('tw_a_turn_on'), turn_off: T('tw_a_turn_off'), lock: T('tw_a_lock'), unlock: T('tw_a_unlock'), open_cover: T('tw_a_open'), close_cover: T('tw_a_close'), stop_cover: T('tw_a_stop'), set_value: T('tw_a_set_value') }[k]);
// the service an action most likely calls, by what the entity offers
const SVC_GUESS = { turn_on: ['turn_on', 'open_cover', 'lock'], turn_off: ['turn_off', 'close_cover', 'unlock'], lock: ['lock', 'turn_on'], unlock: ['unlock', 'turn_off'], open_cover: ['open_cover', 'turn_on'], close_cover: ['close_cover', 'turn_off'], stop_cover: ['stop_cover'], set_value: ['set_value'] };
const unitWords = (u) => ({ min: T('tw_u_min'), h: T('tw_u_h'), d: T('tw_u_d') }[u]);
const dayWords = (d) => [T('tw_day_0'), T('tw_day_1'), T('tw_day_2'), T('tw_day_3'), T('tw_day_4'), T('tw_day_5'), T('tw_day_6')][d];
const byWords = (b) => ({ label: T('tw_by_label'), area: T('tw_by_area'), floor: T('tw_by_floor'), domain: T('tw_by_domain'), group: T('tw_by_group'), entities: T('tw_by_entities'), device: T('tw_by_device'), integration: T('tw_by_integration') }[b]);
const combineWords = (c) => ({ any: T('tw_c_any'), all: T('tw_c_all'), none: T('tw_c_none'), average: T('tw_c_average'), sum: T('tw_c_sum'), median: T('tw_c_median'), min: T('tw_c_min'), max: T('tw_c_max'), diff: T('tw_c_diff') }[c]);
const opWords = (o) => ({ gt: T('tw_op_gt'), ge: T('tw_op_ge'), lt: T('tw_op_lt'), le: T('tw_op_le'), eq: T('tw_op_eq'), ne: T('tw_op_ne') }[o]);
const missingWords = (o, one) => ({
  skip: [T('tw_m_skip'), T('tw_m_skip_d')],
  unavailable: [T('tw_m_unavailable'), one ? T('tw_m_unavailable_one') : T('tw_m_unavailable_d')],
  zero: [T('tw_m_zero'), one ? T('tw_m_zero_one') : T('tw_m_zero_d')],
}[o]);
const typeWords = (t) => ({ number: T('tw_type_number'), bool: T('tw_type_bool'), text: T('tw_type_text'), timestamp: T('tw_type_time') }[t]);
const nameGuess = (goal, what, state) => ({
  count: T('tw_name_count', { what, state }), yesno: T('tw_name_yesno', { what, state }), names: T('tw_name_names', { what, state }),
  number: T('tw_name_number', { what }), value: T('tw_name_value', { what }), above: T('tw_name_above', { what }), words: T('tw_name_words', { what }),
  since: T('tw_name_since', { what, state }), until: T('tw_name_until', { what }), window: T('tw_name_window'), logic: T('tw_name_logic'), message: T('tw_name_message'),
  sun: T('tw_name_sun'), remember: T('tw_name_remember', { what }),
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
        pflow: null,
        punsub: null,
        preview: null,
        dest: 'helper',
        fn: opt.fn !== undefined ? opt.fn : ((this._data && this._data.ui.current) || ''),
        kind: opt.kind || null,
        acts: opt.acts || {},
        nmin: opt.nmin ?? '', nmax: opt.nmax ?? '', nstep: opt.nstep ?? '',
        uid: 'fb_' + Math.random().toString(16).slice(2, 10),
        wmode: spec && spec.bands ? 'bands' : spec && spec.combine === 'text' ? 'text' : 'words',
        crows: spec && spec.src.conds ? spec.src.conds.map((c) => [...c]) : [['', 'on']],
        mrows: spec && spec.src.parts ? spec.src.parts.map((p) => (p.text !== undefined ? { kind: 'text', text: p.text } : { kind: 'value', id: p.id, attr: p.attr || '' })) : [{ kind: 'text', text: '' }, { kind: 'value', id: '', attr: '' }],
        wrows: spec && spec.words ? spec.words.map((w) => [...w]) : [],
        brows: spec && spec.bands ? spec.bands.map((b) => [String(b[0]), b[1]]) : [],
        auto: '',
        as: 'condition',
        varName: '',
        autoCfg: null,
        place: -1,
      };
      this._twShow();
      if (opt.goal && GOALS.some((g) => g.id === opt.goal)) { this._twGoal(opt.goal); return; }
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
      const kind = n.key.split('.')[0], more = {};
      if (TPL_KINDS[kind] && TPL_KINDS[kind].acts.length && e && e.config_entry_id) {
        const f = await this._api('POST', 'config/config_entries/options/flow', { handler: e.config_entry_id }, { optional: 'a helper whose form can\'t be read opens without its actions', fallback: null });
        if (f && f.flow_id) {
          const had = Object.fromEntries((f.data_schema || []).filter((x) => x && x.description).map((x) => [x.name, x.description.suggested_value]));
          more.acts = {};
          TPL_KINDS[kind].acts.forEach((k) => { if (had[k]) { const r = tplActionRead(had[k]); more.acts[k] = r || { raw: had[k] }; } });
          if (kind === 'number') Object.assign(more, { nmin: had.min ?? '', nmax: had.max ?? '', nstep: had.step ?? '' });
          await this._api('DELETE', `config/config_entries/options/flow/${encodeURIComponent(f.flow_id)}`, undefined, { optional: 'a form only read', fallback: null });
        }
      }
      this._twOpen(Object.assign({ spec, key: n.key, entryId: (e && e.config_entry_id) || null, kind, name: a.friendly_name || n.name, unit: a.unit_of_measurement || '', dc: a.device_class || '', sc: a.state_class || '' }, more));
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
      if (!base.src) base.src = { by: 'label', id: (this._labels[0] && this._labels[0].label_id) || '' };
      tw.goal = id;
      tw.goalOpen = false;
      tw.offText = null;
      tw.offDir = null;
      tw.remKeep = null;
      if (!tw.entryId) { tw.dc = ''; tw.unit = ''; tw.sc = ''; tw.kind = null; tw.acts = {}; tw.nmin = ''; tw.nmax = ''; tw.nstep = ''; }
      tw.spec = tplCleanSpec(base);
      if (id === 'above' && tw.spec.cmp) tw.spec.cmp = { op: 'gt', value: 0 };
      if (id === 'logic') { tw.crows = [['', 'on']]; }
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
      const toAuto = tw.dest === 'automation' && ready && !this._twMade().yaml;
      const yamlOnly = ready && !!this._twMade().yaml;
      if (save) save.textContent = yamlOnly ? T('tw_reload_find') : toAuto ? T('tw_add_auto') : tw.entryId ? T('tw_update') : T('tw_save');
      const lacks = ready && !toAuto && !yamlOnly && this._twHelper().missing.length > 0;
      if (save && this._full()) save.disabled = !ready || tw.busy || lacks || (toAuto && (!tw.auto || (this._twAs() === 'replace' && !(tw.place >= 0))));
      const v = m.querySelector('.aval');
      if (v) v.textContent = tw.err || '';
    },

    // what the spec makes, once it reads something
    _twMade() {
      const tw = this._tsw, s = tw && tw.spec;
      if (!s) return null;
      const src = s.src;
      if ((src.by === 'entity' || src.by === 'group') && !src.id) return null;
      if (src.by === 'conds' && !src.conds.length) return null;
      if (src.by === 'message' && !src.parts.length) return null;
      if (src.by === 'entities' && !src.ids.length) return null;
      if (['label', 'area', 'floor', 'device', 'integration'].includes(src.by) && !src.id) return null;
      if (s.combine === 'window' && s.from === s.to) return null;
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
      if (tw.goal === 'window') html += this._twStep(i++, T('tw_q_window'), this._twWindowHtml(), s.from !== s.to);
      else if (tw.goal === 'sun') html += this._twStep(i++, T('tw_q_sun'), this._twSunHtml(), true);
      else if (tw.goal === 'logic') html += this._twStep(i++, T('tw_q_logic'), this._twLogicHtml(), !!this._twMade());
      else if (tw.goal === 'message') html += this._twStep(i++, T('tw_q_message'), this._twMessageHtml(), !!this._twMade());
      else html += this._twStep(i++, s.src.by === 'entity' || tw.goal === 'value' ? T('tw_q_which_one') : T('tw_q_which'), this._twSourceHtml() + this._twAttrHtml(), !!this._twMade());
      if (tw.goal === 'since') html += this._twStep(i++, T('tw_q_since'), this._twSinceHtml(), true);
      if (tw.goal === 'remember') html += this._twStep(i++, T('tw_q_remember'), this._twRememberHtml(), true);
      if (tw.goal === 'until') html += this._twStep(i++, T('tw_q_until'), this._twUntilHtml(), true);
      if (tw.goal === 'value') html += this._twStep(i++, T('tw_q_scale'), this._twScaleHtml(), true);
      if (tw.goal === 'words') html += this._twStep(i++, T('tw_q_words'), this._twWordsHtml(), true);
      if (['count', 'yesno', 'names'].includes(tw.goal)) html += this._twStep(i++, tw.goal === 'yesno' ? T('tw_q_yesno') : T('tw_q_states'), this._twStatesHtml(), true);
      if (tw.goal === 'number' || (tw.goal === 'above' && s.src.by !== 'entity')) html += this._twStep(i++, T('tw_q_combine'), this._twCombineHtml(), true);
      if (tw.goal === 'above' || tw.goal === 'count') html += this._twStep(i++, tw.goal === 'count' ? T('tw_q_count_cmp') : T('tw_q_cmp'), this._twCmpHtml(), true);
      if ((['number', 'value', 'above'].includes(tw.goal) || (['since', 'until', 'sun'].includes(tw.goal) && s.out === 'count')) && !s.cmp) html += this._twStep(i++, T('tw_q_round'), this._twRoundHtml(), true);
      if (tw.goal === 'names') html += this._twStep(i++, T('tw_q_empty'), `<input name="tw_empty" value="${esc(s.empty || '')}" placeholder="${esc(T('tw_empty_ph'))}" aria-label="${esc(T('tw_q_empty'))}">`, true);
      if (!['window', 'logic', 'message', 'sun', 'remember'].includes(tw.goal)) html += this._twStep(i++, T('tw_q_missing'), this._twMissingHtml(), true);
      const made = this._twMade();
      if (made && !tw.key && !made.yaml) html += this._twStep(i++, T('tw_q_dest'), this._twDestHtml(), true);
      const toAuto = tw.dest === 'automation' && made && !made.yaml;
      html += this._twStep(i++, toAuto ? T('tw_q_auto') : T('tw_q_result'), toAuto ? this._twAutoHtml() : this._twResultHtml(), toAuto ? !!tw.auto : !!tw.name.trim());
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
      if (tw.goal !== 'yesno') {
        const byNum = !!s.num;
        lead += `<div class="twchips"><button class="chip${byNum ? '' : ' on'}" aria-pressed="${byNum ? 'false' : 'true'}" data-act="tw-num" data-v="">${T('tw_by_state')}</button><button class="chip${byNum ? ' on' : ''}" aria-pressed="${byNum ? 'true' : 'false'}" data-act="tw-num" data-v="1">${T('tw_by_number')}</button></div>`;
        if (byNum) {
          return `${lead}<div class="twrow"><select name="tw_num_op" aria-label="${esc(T('tw_by_number'))}">${OP_LIST.map((o) => `<option value="${o}"${s.num.op === o ? ' selected' : ''}>${opWords(o)}</option>`).join('')}</select><input name="tw_num_val" type="number" step="any" value="${esc(String(s.num.value))}" class="twnum-in" aria-label="${esc(T('tw_cmp_value'))}"></div>`;
        }
      }
      return `${lead}<div class="twchips">${[...seen].map((x) => `<button class="chip${cur.has(x) ? ' on' : ''}" aria-pressed="${cur.has(x) ? 'true' : 'false'}" data-act="tw-state" data-st="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <input name="tw_state_add" placeholder="${esc(T('tw_state_ph'))}" aria-label="${esc(T('tw_state_ph'))}">`;
    },
    // a state said in words (a row per state), or a number by bands (below this, say that)
    _twWordsHtml() {
      const tw = this._tsw, s = tw.spec;
      const modes = [['words', T('tw_wmode_words')], ['bands', T('tw_wmode_bands')], ['text', T('tw_wmode_text')]].map(([v, l]) => `<button class="chip${tw.wmode === v ? ' on' : ''}" aria-pressed="${tw.wmode === v ? 'true' : 'false'}" data-act="tw-wmode" data-v="${v}">${l}</button>`).join('');
      let rows;
      if (tw.wmode === 'text') {
        return `<div class="twchips">${modes}</div><label class="twform">${T('tw_w_other')}<input name="tw_other" value="${esc(s.other || '')}" placeholder="Unknown"></label>`;
      }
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
        if (tw.wmode === 'text') { s.combine = 'text'; delete s.words; delete s.bands; delete s.top; return; }
        s.combine = 'words';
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

    // an entity's attribute instead of its state, where the goal reads one value
    _twAttrHtml() {
      const tw = this._tsw, src = tw.spec.src;
      if (src.by !== 'entity' || !src.id || ['since', 'remember'].includes(tw.goal)) return '';
      const st = this._hass.states[src.id], keys = st ? Object.keys(st.attributes).filter((k) => !SKIP_ATTRS.has(k)) : [];
      if (!keys.length && !src.attr) return '';
      return `<div class="twrow"><label class="twinl">${T('tw_read')} <select name="tw_attr"><option value="">${T('tw_its_state')}</option>${keys.map((k) => `<option value="${esc(k)}"${src.attr === k ? ' selected' : ''}>${esc(k)}${st && st.attributes[k] != null && typeof st.attributes[k] !== 'object' ? ' (' + esc(String(st.attributes[k]).slice(0, 24)) + ')' : ''}</option>`).join('')}</select></label></div>`;
    },
    _twSinceHtml() {
      const tw = this._tsw, s = tw.spec, cur = new Set(s.state || []);
      const id = s.src.id, st = id && this._hass.states[id];
      const states = [...new Set([...(COMMON_STATES[(id || '').split('.')[0]] || []), ...(st && !['unavailable', 'unknown'].includes(st.state) ? [st.state] : []), ...(s.state || [])])];
      return `<div class="twchips"><button class="chip${cur.size ? '' : ' on'}" data-act="tw-since-any">${T('tw_any_state')}</button>${states.map((x) => `<button class="chip${cur.has(x) ? ' on' : ''}" aria-pressed="${cur.has(x) ? 'true' : 'false'}" data-act="tw-since-state" data-st="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        ${this._twOutHtml()}${s.out === 'count' ? `<div class="hint">${T('tw_since_note')}</div>${this._twUnitHtml()}` : this._twOffHtml(T('tw_off_changed'))}`;
    },
    _twSunHtml() {
      const s = this._tsw.spec;
      return `<div class="twchips">${SUN_EVENTS.map((e) => `<button class="chip${s.event === e ? ' on' : ''}" aria-pressed="${s.event === e ? 'true' : 'false'}" data-act="tw-sun" data-v="${e}">${sunWords(e)}</button>`).join('')}</div>
        ${this._twOffHtml(sunWords(s.event).toLowerCase())}${this._twOutHtml()}${s.out === 'count' ? this._twUnitHtml() : ''}
        <div class="hint">${s.offset > 0 ? T('tw_sun_note_after') : s.out === 'count' ? T('tw_sun_note_count') : T('tw_sun_note')}</div>`;
    },
    // how far a time is moved: hours:minutes:seconds, before or after it (what as typed, kept while it can't be read)
    _twOffHtml(from) {
      const tw = this._tsw, off = tw.spec.offset || 0, sun = tw.spec.combine === 'sun';
      const max = sun ? SUN_OFFSET_MAX : OFFSET_MAX;
      const dir = tw.offDir || (off < 0 ? 'before' : 'after');
      const text = tw.offText != null ? tw.offText : off ? tplOffsetText(off) : '';
      const read = tplReadOffset(text, { max });
      const overSun = sun && read === null && tplReadOffset(text) !== null;
      const told = read === null ? `<div class="hint txbadv" role="alert">${overSun ? T('tw_off_bad_sun') : T('tw_off_bad', { max: sun ? 24 : OFFSET_MAX / 3600 })}</div>`
        : `<div class="hint">${read ? T('tw_off_read', { time: tplOffsetText(read), dir: dir === 'before' ? T('tw_off_before') : T('tw_off_after'), from }) : T('tw_off_none', { from })}</div>`;
      return `<div class="twrow"><span>${T('tw_offset')}</span><input name="tw_off" class="twoff-in" value="${esc(text)}" placeholder="${esc(T('tw_off_ph'))}" autocomplete="off" aria-label="${esc(T('tw_offset'))}" aria-invalid="${read === null ? 'true' : 'false'}">
        <select name="tw_off_dir" aria-label="${esc(T('tw_off_dir'))}"><option value="before"${dir === 'before' ? ' selected' : ''}>${T('tw_off_before')}</option><option value="after"${dir === 'after' ? ' selected' : ''}>${T('tw_off_after')}</option></select>
        <span>${esc(from)}</span></div>${told}`;
    },
    // an offset typed before, back in the spec when the time is shown again (the spec drops it where it has no use)
    _twOffKeep(s) {
      const tw = this._tsw, max = s.combine === 'sun' ? SUN_OFFSET_MAX : OFFSET_MAX;
      const sec = tw.offText != null ? tplReadOffset(tw.offText, { max }) : null;
      if (sec !== null) s.offset = sec * ((tw.offDir || ((s.offset || 0) < 0 ? 'before' : 'after')) === 'before' ? -1 : 1);
    },
    // what a time is given out as: a timestamp (ISO), a time of day, or how long until (since) it
    _twOutHtml() {
      const tw = this._tsw, s = tw.spec;
      const count = tw.goal === 'since' ? [T('tw_out_count_since'), T('tw_out_count_d')] : [T('tw_out_count_until'), T('tw_out_count_d')];
      const outs = [['time', T('tw_out_time'), T('tw_out_time_d')], ['clock', T('tw_out_clock'), T('tw_out_clock_d')], ['count', ...count]];
      return `<div class="twq">${T('tw_q_out')}</div><div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_out'))}">${outs.map(([v, l, d]) => `<button class="twchoice${s.out === v ? ' on' : ''}" role="radio" aria-checked="${s.out === v ? 'true' : 'false'}" data-act="tw-out" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>`;
    },
    _twRememberHtml() {
      const tw = this._tsw, s = tw.spec, id = s.src.id, st = id && this._hass.states[id];
      const states = [...new Set([...(COMMON_STATES[(id || '').split('.')[0]] || []), ...(st && !['unavailable', 'unknown'].includes(st.state) ? [st.state] : []), ...(s.to ? [s.to] : [])])];
      const keep = tw.remKeep || s.keep;
      return `<div class="twchips"><button class="chip${s.to ? '' : ' on'}" data-act="tw-rem-to" data-v="">${T('tw_rem_any')}</button>${states.map((x) => `<button class="chip${s.to === x ? ' on' : ''}" aria-pressed="${s.to === x ? 'true' : 'false'}" data-act="tw-rem-to" data-v="${esc(x)}">${T('tw_rem_to', { state: x })}</button>`).join('')}</div>
        <div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_remember'))}">${[['time', T('tw_rem_time'), T('tw_rem_time_d')], ['value', T('tw_rem_value'), T('tw_rem_value_d')]].map(([v, l, d]) => `<button class="twchoice${keep === v ? ' on' : ''}" role="radio" aria-checked="${keep === v ? 'true' : 'false'}" data-act="tw-rem-keep" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
        ${keep === 'value' ? `<input name="tw_rem_of" list="tw_ids" value="${esc(s.of || '')}" placeholder="${esc(T('tw_entity_ph'))}" aria-label="${esc(T('tw_rem_value'))}">${this._twIdList()}` : this._twOffHtml(T('tw_off_happened'))}`;
    },
    _twUnitHtml() {
      const s = this._tsw.spec;
      return `<div class="twchips">${['min', 'h', 'd'].map((u) => `<button class="chip${s.unit === u ? ' on' : ''}" aria-pressed="${s.unit === u ? 'true' : 'false'}" data-act="tw-unit" data-v="${u}">${unitWords(u)}</button>`).join('')}</div>`;
    },
    _twUntilHtml() {
      const s = this._tsw.spec;
      const dirs = s.out === 'count' ? `<div class="twchips">${['until', 'since'].map((d) => `<button class="chip${s.dir === d ? ' on' : ''}" aria-pressed="${s.dir === d ? 'true' : 'false'}" data-act="tw-dir" data-v="${d}">${d === 'until' ? T('tw_dir_until') : T('tw_dir_since')}</button>`).join('')}</div>${this._twUnitHtml()}` : '';
      return `${this._twOutHtml()}${dirs}${this._twOffHtml(T('tw_off_date'))}<div class="hint">${T('tw_until_note')}</div>`;
    },
    _twScaleHtml() {
      const s = this._tsw.spec, sc = s.scale || { mul: 1, add: 0 };
      const presets = [['c_f', 1.8, 32, T('tw_sc_c_f')], ['f_c', 0.5556, -17.7778, T('tw_sc_f_c')], ['w_kw', 0.001, 0, T('tw_sc_w_kw')], ['kw_w', 1000, 0, T('tw_sc_kw_w')]];
      return `<div class="twchips"><button class="chip${s.scale ? '' : ' on'}" data-act="tw-scale" data-mul="1" data-add="0">${T('tw_sc_none')}</button>${presets.map(([k, m, a, l]) => `<button class="chip${s.scale && s.scale.mul === m && s.scale.add === a ? ' on' : ''}" data-act="tw-scale" data-mul="${m}" data-add="${a}" data-key="${k}">${l}</button>`).join('')}</div>
        <div class="twrow"><label class="twinl">× <input name="tw_mul" type="number" step="any" class="twnum-in" value="${esc(String(sc.mul))}" aria-label="${esc(T('tw_sc_mul'))}"></label><label class="twinl">+ <input name="tw_add" type="number" step="any" class="twnum-in" value="${esc(String(sc.add))}" aria-label="${esc(T('tw_sc_add'))}"></label></div>`;
    },
    _twWindowHtml() {
      const s = this._tsw.spec, days = new Set(s.days || WEEK);
      return `<div class="twrow"><label class="twinl">${T('tw_from')} <input type="time" name="tw_from" value="${esc(s.from)}"></label><label class="twinl">${T('tw_to')} <input type="time" name="tw_to" value="${esc(s.to)}"></label></div>
        <div class="twchips">${WEEK.map((d) => `<button class="chip${days.has(d) ? ' on' : ''}" aria-pressed="${days.has(d) ? 'true' : 'false'}" data-act="tw-day" data-v="${d}">${dayWords(d)}</button>`).join('')}</div>
        ${s.from === s.to ? `<div class="hint txbadv" role="alert">${T('tw_window_same')}</div>` : s.from > s.to ? `<div class="hint">${T('tw_overnight')}</div>` : ''}`;
    },
    // entity ids to type from (the browser's own suggestions)
    _twIdList() {
      return `<datalist id="tw_ids">${Object.keys(this._hass.states).sort().map((id) => `<option value="${esc(id)}">`).join('')}</datalist>`;
    },
    _twLogicHtml() {
      const tw = this._tsw, s = tw.spec;
      const rows = tw.crows.map(([id, st], i) => `<div class="twrow twpair" data-key="c${i}"><input name="tw_cid_${i}" list="tw_ids" value="${esc(id)}" placeholder="${esc(T('tw_entity_ph'))}" aria-label="${esc(T('tw_entity_ph'))}"><span>${T('tw_is')}</span><input name="tw_cst_${i}" value="${esc(st)}" placeholder="on" aria-label="${esc(T('tw_w_state'))}" class="twnum-in"><button class="chip" data-act="tw-crow-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`).join('');
      return `<div class="twchips">${['and', 'or'].map((o) => `<button class="chip${s.op === o ? ' on' : ''}" aria-pressed="${s.op === o ? 'true' : 'false'}" data-act="tw-op" data-v="${o}">${o === 'and' ? T('tw_op_and') : T('tw_op_or')}</button>`).join('')}</div>${rows}
        <div class="twrow"><button class="chip" data-act="tw-crow-add"><ha-icon icon="mdi:plus"></ha-icon>${T('tw_row_add')}</button></div>${this._twIdList()}`;
    },
    _twMessageHtml() {
      const tw = this._tsw;
      const rows = tw.mrows.map((p, i) => (p.kind === 'text'
        ? `<div class="twrow twpair" data-key="m${i}"><span class="twtag">${T('tw_m_text')}</span><input name="tw_mt_${i}" value="${esc(p.text)}" aria-label="${esc(T('tw_m_text'))}"><button class="chip" data-act="tw-mrow-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`
        : `<div class="twrow twpair" data-key="m${i}"><span class="twtag">${T('tw_m_value')}</span><input name="tw_mid_${i}" list="tw_ids" value="${esc(p.id)}" placeholder="${esc(T('tw_entity_ph'))}" aria-label="${esc(T('tw_entity_ph'))}"><input name="tw_mat_${i}" value="${esc(p.attr || '')}" placeholder="${esc(T('tw_its_state'))}" aria-label="${esc(T('tw_read'))}" class="twnum-in"><button class="chip" data-act="tw-mrow-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`)).join('');
      return `${rows}<div class="twrow"><button class="chip" data-act="tw-mrow-add" data-v="text"><ha-icon icon="mdi:format-text"></ha-icon>${T('tw_add_text')}</button><button class="chip" data-act="tw-mrow-add" data-v="value"><ha-icon icon="mdi:variable"></ha-icon>${T('tw_add_value')}</button></div>${this._twIdList()}`;
    },
    _twCombineHtml() {
      const s = this._tsw.spec;
      const list = s.src.by === 'entities' && s.src.ids.length === 2 ? [...NUM_COMBINE, 'diff'] : NUM_COMBINE;
      return `<div class="twchips">${list.map((c) => `<button class="chip${s.combine === c ? ' on' : ''}" aria-pressed="${s.combine === c ? 'true' : 'false'}" data-act="tw-combine" data-c="${c}">${combineWords(c)}</button>`).join('')}</div>`;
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
      const tw = this._tsw, bool = this._twMade() && this._twMade().type === 'bool';
      const opts = [['helper', T('tw_dest_helper'), bool ? T('tw_dest_helper_d') : T('tw_dest_helper_d2')], ['automation', T('tw_dest_auto'), bool ? T('tw_dest_auto_d') : T('tw_dest_auto_d2')]];
      return `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_dest'))}">${opts.map(([v, l, d]) => `<button class="twchoice${tw.dest === v ? ' on' : ''}" role="radio" aria-checked="${tw.dest === v ? 'true' : 'false'}" data-act="tw-dest" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>`;
    },
    _twAutoHtml() {
      const tw = this._tsw, mine = new Set(this._model && this._model.label === tw.fn ? [...this._model.nodes.keys()] : []);
      const autos = this._ents.filter((e) => e.entity_id.startsWith('automation.'))
        .map((e) => ({ id: e.entity_id, name: this._nameOf(e.entity_id), mine: mine.has(e.entity_id) }))
        .sort((a, b) => (b.mine - a.mine) || a.name.localeCompare(b.name));
      const bool = this._twMade().type === 'bool';
      const as = [
        ...(bool ? [['condition', T('tw_as_condition'), T('tw_as_condition_d')], ['trigger', T('tw_as_trigger'), T('tw_as_trigger_d')], ['wait', T('tw_as_wait'), T('tw_as_wait_d')]] : []),
        ['variable', T('tw_as_variable'), T('tw_as_variable_d')],
        ['replace', T('tw_as_replace'), T('tw_as_replace_d')],
      ];
      const as0 = as.some((x) => x[0] === tw.as) ? tw.as : as[0][0];
      let extra = '';
      if (as0 === 'variable') extra = `<label class="twform">${T('tw_var_name')}<input name="tw_var" value="${esc(tw.varName)}" placeholder="${esc(slugify(tw.name || this._twNameGuess()) || 'value')}"></label><div class="hint">${T('tw_var_note')}</div>`;
      else if (as0 === 'replace') {
        const fields = tw.autoCfg ? tplFields(tw.autoCfg) : [];
        extra = !tw.auto ? '' : !tw.autoCfg ? `<div class="muted">${T('tx_reading')}</div>` : fields.length
          ? `<label class="twform">${T('tw_replace_which')}<select name="tw_place"><option value="">${T('tw_pick')}</option>${fields.map((f, i) => `<option value="${i}"${tw.place === i ? ' selected' : ''}>${esc(f.place)}: ${esc(f.template.length > 60 ? f.template.slice(0, 57) + '…' : f.template)}</option>`).join('')}</select></label>`
          : `<div class="muted">${T('tw_replace_none')}</div>`;
      } else extra = `<label class="twform">${T('tw_alias')}<input name="tw_name" value="${esc(tw.name)}" placeholder="${esc(this._twNameGuess())}"></label>`;
      return `<select name="tw_auto" aria-label="${esc(T('tw_q_auto'))}"><option value="">${T('tw_pick')}</option>${autos.map((a) => `<option value="${esc(a.id)}"${tw.auto === a.id ? ' selected' : ''}>${esc(a.name)}${a.mine ? ' ★' : ''}</option>`).join('')}</select>
        <div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_as'))}">${as.map(([v, l, d]) => `<button class="twchoice${as0 === v ? ' on' : ''}" role="radio" aria-checked="${as0 === v ? 'true' : 'false'}" data-act="tw-as" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>${extra}`;
    },

    _twResultHtml() {
      const tw = this._tsw, made = this._twMade(), type = made ? made.type : 'number';
      const unit = this._twUnit();
      const name = `<label>${T('tw_name')}<input name="tw_name" value="${esc(tw.name)}" placeholder="${esc(this._twNameGuess())}"></label>`;
      if (made && made.yaml) {
        return `<div class="twform">${name}${this._twFnHtml()}<div class="hint">${T('tw_yaml_only')}</div>
          <ol class="twyamlsteps"><li>${T('tw_yaml_1')}</li><li>${T('tw_yaml_2')}</li><li>${T('tw_yaml_3')}</li></ol></div>`;
      }
      const kinds = made ? tplKindsFor(type) : [];
      const kind = this._twKind();
      const kindHtml = kinds.length > 1 ? `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_kind'))}">${kinds.map((k) => `<button class="twchoice${kind === k ? ' on' : ''}" role="radio" aria-checked="${kind === k ? 'true' : 'false'}" data-act="tw-kind" data-v="${k}"><b>${kindWords(k)[0]}</b><small>${kindWords(k)[1]}</small></button>`).join('')}</div>` : '';
      const K = TPL_KINDS[kind] || { acts: [] };
      const acts = K.acts.map((k) => this._twActHtml(k, kind)).join('');
      const dcs = type === 'bool' ? DC_BINARY : DC_SENSOR;
      const showDc = ['sensor', 'binary_sensor'].includes(kind) && !['text', 'timestamp'].includes(type);
      const num = kind === 'number' ? `<div class="twrow"><label class="twinl">${T('tw_n_min')} <input name="tw_nmin" type="number" step="any" class="twnum-in" value="${esc(String(tw.nmin))}" placeholder="0"></label><label class="twinl">${T('tw_n_max')} <input name="tw_nmax" type="number" step="any" class="twnum-in" value="${esc(String(tw.nmax))}" placeholder="100"></label><label class="twinl">${T('tw_n_step')} <input name="tw_nstep" type="number" step="any" class="twnum-in" value="${esc(String(tw.nstep))}" placeholder="1"></label></div>` : '';
      return `<div class="twform">${kindHtml}${name}${this._twFnHtml()}
        ${type === 'number' ? `<label>${T('tw_unit')}<input name="tw_unit" value="${esc(tw.unit)}" placeholder="${esc(unit)}"></label>` : ''}
        ${showDc ? `<label>${T('tw_dc')}<select name="tw_devcls">${dcs.map((d) => `<option value="${d}"${tw.dc === d ? ' selected' : ''}>${d ? esc(d) : T('tw_dc_none')}</option>`).join('')}</select></label>` : ''}
        ${type === 'number' && kind === 'sensor' ? `<label class="twinl"><input type="checkbox" name="tw_meas"${tw.sc === 'measurement' ? ' checked' : ''}> ${T('tw_measurement')}</label>` : ''}
        ${num}${acts ? `<div class="twq">${T('tw_q_acts')}</div>${acts}${this._twIdList()}` : ''}
        <div class="hint">${type === 'timestamp' ? T('tw_makes_time') : kind === 'binary_sensor' ? T('tw_makes_binary') : kind === 'sensor' ? T('tw_makes_sensor') : T('tw_makes_control')}</div>
      </div>`;
    },
    // which function the helper is added to: the open one at first, any other, or none
    _twFnHtml() {
      const tw = this._tsw;
      if (tw.key) return '';
      const fns = (this._data.functions || []).map((l) => [l, this._fnName(l)]);
      return `<label>${T('tw_fn_label')}<select name="tw_fn"><option value=""${tw.fn ? '' : ' selected'}>${T('tw_fn_none')}</option>${fns.map(([l, n]) => `<option value="${esc(l)}"${tw.fn === l ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    },
    // what one action of a helper you control does: an entity and its service (or the actions it has, kept)
    _twActHtml(k, kind) {
      const tw = this._tsw, a = tw.acts[k] || {};
      if (a.raw) return `<div class="twrow twpair" data-key="act-${k}"><span class="twtag">${actWords(k)}</span><span class="muted">${T('tw_a_kept')}</span><button class="chip" data-act="tw-act-clear" data-v="${k}">${T('tw_change')}</button></div>`;
      const dom = (a.id || '').split('.')[0], svcs = dom ? Object.keys((this._hass.services || {})[dom] || {}).sort() : [];
      const opt = TPL_KINDS[kind].need !== undefined && TPL_KINDS[kind].acts.indexOf(k) >= TPL_KINDS[kind].need;
      return `<div class="twrow twpair" data-key="act-${k}"><span class="twtag">${actWords(k)}${opt ? ` <small>${T('tw_optional')}</small>` : ''}</span><input name="tw_aid_${k}" list="tw_ids" value="${esc(a.id || '')}" placeholder="${esc(T('tw_entity_ph'))}" aria-label="${esc(actWords(k))}"><select name="tw_asvc_${k}" aria-label="${esc(T('tw_a_service'))}"><option value="">${T('tw_a_service')}</option>${svcs.map((x) => `<option value="${esc(x)}"${a.service === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
    },
    // the helper's kind: the one chosen, if a template of this type can be it
    _twKind() {
      const tw = this._tsw, made = this._twMade();
      if (!made) return null;
      const kinds = tplKindsFor(made.type);
      return kinds.includes(tw.kind) ? tw.kind : kinds[0];
    },
    // the helper as Home Assistant's flow and YAML take it
    _twHelper(made = this._twMade()) {
      const tw = this._tsw;
      if (!made) return null;
      const kinds = tplKindsFor(made.type), kind = kinds.includes(tw.kind) ? tw.kind : kinds[0];
      const acts = {};
      (TPL_KINDS[kind] ? TPL_KINDS[kind].acts : []).forEach((k) => {
        const a = tw.acts[k];
        if (a && a.raw) acts[k] = a.raw;
        else if (a) { const l = tplAction(a.id, a.service, k === 'set_value'); if (l) acts[k] = l; }
      });
      return tplHelper(made, { kind, name: tw.name.trim() || this._twNameGuess(), unit: tw.unit.trim() || (made.type === 'number' ? this._twUnit() : ''), dc: tw.dc, sc: tw.sc, acts, min: tw.nmin, max: tw.nmax, step: tw.nstep, uid: tw.uid });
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
      const pv = tw.preview;
      // Home Assistant's own preview of the entity, when it has one; else the template's value as rendered
      const big = pv && !pv.error
        ? `<code class="twval">${esc(this._twPreviewText(pv, made.type))}</code>`
        : `${val(l && l.state, made.type)}${unit && l && l.state && !l.state.error && l.state.result != null ? ` <span class="muted">${esc(unit)}</span>` : ''}`;
      const pvHtml = !pv ? '' : pv.error ? `<div class="hint txbadv">${T('tw_preview_cant')} ${esc(pv.error)}</div>` : `<div class="hint">${T('tw_preview_h')}</div>`;
      return [`<div class="tspane">
          <div class="tsphead"><span>${T('tw_now_h')}</span></div>
          <div class="twbig">${big}</div>${pvHtml}
          ${made.availability ? `<div class="hint">${T('tw_avail_now')} ${val(l && l.avail, 'yesno')}</div>` : ''}
          <div class="hint">${typeWords(made.type)}</div>${this._twIsoHtml(made.type, pv, l)}
        </div>`, `<div class="tspane">
          <div class="tsphead"><span>${T('tw_tpl_h')}</span></div>
          <label class="txlab">${T('ts_src_state')}</label><pre class="twcode">${esc(made.state)}</pre>
          ${made.availability ? `<label class="txlab">${T('ts_src_avail')}</label><pre class="twcode">${esc(made.availability)}</pre>` : ''}
          <div class="hint">${T('tw_tpl_note')}</div>
        </div>`];
    },
    // a time as it's kept (ISO), under the same time in the person's words
    _twIsoHtml(type, pv, l) {
      if (type !== 'timestamp') return '';
      const raw = pv && !pv.error ? pv.state : l && l.state && !l.state.error ? l.state.result : null;
      return raw && !Number.isNaN(+new Date(raw)) ? `<div class="hint">${T('tw_iso_now')} <code class="twiso">${esc(String(raw))}</code></div>` : '';
    },
    _twPreviewText(pv, type) {
      const st = pv.state;
      if (st === 'unavailable') return T('tw_unavailable');
      if (st === 'unknown' || st == null) return T('tw_unknown');
      if (type === 'bool') return st === 'on' || st === 'locked' || st === 'open' ? T('tw_on') : T('tw_off');
      if (type === 'timestamp') { const d = new Date(st); return Number.isNaN(+d) ? st : d.toLocaleString(); }
      const u = pv.attributes && pv.attributes.unit_of_measurement;
      return u ? `${st} ${u}` : st;
    },
    _twShown(r, type) {
      if (type === 'timestamp' && r) { const d = new Date(r); return Number.isNaN(+d) ? String(r) : d.toLocaleString(); }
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
      if (made && this._full() && !made.yaml) this._twPreview(made);
      else if (tw.pflow || tw.punsub || tw.preview) { tw.preview = null; this._twDraw(); this._twPreviewStop(false, tw); }
    },

    // Home Assistant's own preview of the helper (template/start_preview): the entity it would make, state and all,
    // on a template helper flow kept open for it (given up when the studio closes)
    async _twPreview(made) {
      const tw = this._tsw, helper = this._twHelper(made), domain = helper && helper.domain;
      if (!tw || !helper) return;
      // (not while it saves: the save has given up the preview's flow, and a new one would be left open)
      const live = () => this._tsw === tw && !tw.busy && !!this._$.modal.querySelector('.twdlg');
      // one preview at a time: a second change waits for the first's flow, so no flow is started twice
      const prev = tw.plock || Promise.resolve();
      let done;
      tw.plock = new Promise((r) => { done = r; });
      await prev;
      try {
        // closed while it waited: nothing to start (and what it had goes)
        if (!live()) { await this._twPreviewStop(true, tw); return; }
        if (!tw.pflow || tw.pflow.domain !== domain) {
          await this._twPreviewStop(true, tw);
          let f;
          if (tw.entryId) f = await this._api('POST', 'config/config_entries/options/flow', { handler: tw.entryId }, { optional: 'the preview is a help, not needed to build', fallback: null });
          else {
            f = await this._api('POST', 'config/config_entries/flow', { handler: 'template', show_advanced_options: true }, { optional: 'the preview is a help, not needed to build', fallback: null });
            if (f && f.type === 'menu') f = await this._api('POST', `config/config_entries/flow/${encodeURIComponent(f.flow_id)}`, { next_step_id: domain }, { optional: 'the preview is a help, not needed to build', fallback: null });
          }
          if (!f || !f.flow_id) return;
          tw.pflow = { id: f.flow_id, domain, options: !!tw.entryId, schema: f.data_schema };
          if (!live()) { await this._twPreviewStop(true, tw); return; }
        }
        const input = this._twBody(tw.pflow.schema, helper.flow, made.availability, tw.pflow.options);
        if (tw.pflow.options) delete input.name;
        if (tw.punsub) { const u = tw.punsub; tw.punsub = null; this._ha.drop(u); }
        const seq = tw.seq;
        tw.punsub = this._haConn.subscribeMessage((m) => {
          if (this._tsw !== tw || seq !== tw.seq) return;
          tw.preview = m && m.error ? { error: String(m.error) } : { state: m.state, attributes: m.attributes || {} };
          this._twDraw();
        }, { type: 'template/start_preview', flow_id: tw.pflow.id, flow_type: tw.pflow.options ? 'options_flow' : 'config_flow', user_input: input }, { optional: 'a preview Home Assistant can\'t make is shown as its error', fallback: null })
          .then((u) => u, (e) => { tw.preview = { error: String((e && (e.message || e.code)) || e) }; this._twDraw(); return null; });
      } catch (e) {
        tw.preview = { error: String((e && e.message) || e) };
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
      if (f) await this._api('DELETE', `config/config_entries/${f.options ? 'options/' : ''}flow/${encodeURIComponent(f.id)}`, undefined, { optional: 'a flow Home Assistant already let go of', fallback: null });
    },
    // the studio closed: its preview and the flow behind it go
    // (a preview still starting counts: its flow is given up once it's made)
    _twClosed() { const tw = this._tsw; if (tw && (tw.pflow || tw.punsub || tw.plock)) this._twPreviewStop(false, tw); },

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
    _twCrows() { const tw = this._tsw; this._twSet((s) => { s.src = { by: 'conds', conds: tw.crows.filter((c) => c[0].trim()) }; }); },
    _twMrows() {
      const tw = this._tsw;
      this._twSet((s) => { s.src = { by: 'message', parts: tw.mrows.map((p) => (p.kind === 'text' ? (p.text ? { text: p.text } : null) : (p.id ? { id: p.id.trim(), attr: (p.attr || '').trim() || undefined } : null))).filter(Boolean) }; });
    },
    _twAct(a, el) {
      const tw = this._tsw;
      if (!tw || !tw.spec) return;
      const v = el.dataset.v;
      if (a === 'num') this._twSet((s) => { if (v) { s.num = { op: 'lt', value: 20 }; } else delete s.num; });
      else if (a === 'unit') this._twSet((s) => { s.unit = v; });
      else if (a === 'dir') this._twSet((s) => { s.dir = v; });
      else if (a === 'out') this._twSet((s) => { s.out = v; this._twOffKeep(s); });
      else if (a === 'since-any') this._twSet((s) => { s.state = []; });
      else if (a === 'since-state') this._twSet((s) => { const c = new Set(s.state || []); if (c.has(el.dataset.st)) c.delete(el.dataset.st); else c.add(el.dataset.st); s.state = [...c]; });
      else if (a === 'scale') this._twSet((s) => { s.scale = { mul: +el.dataset.mul, add: +el.dataset.add }; if (s.round === undefined) s.round = 1; });
      else if (a === 'day') this._twSet((s) => { const d = new Set(s.days && s.days.length ? s.days : WEEK); const n = +v; if (d.has(n) && d.size > 1) d.delete(n); else d.add(n); s.days = [...d]; });
      else if (a === 'op') this._twSet((s) => { s.op = v; });
      else if (a === 'crow-add') { tw.crows.push(['', 'on']); this._twCrows(); }
      else if (a === 'crow-del') { tw.crows.splice(+el.dataset.i, 1); if (!tw.crows.length) tw.crows.push(['', 'on']); this._twCrows(); }
      else if (a === 'mrow-add') { tw.mrows.push(v === 'text' ? { kind: 'text', text: '' } : { kind: 'value', id: '', attr: '' }); this._twMrows(); }
      else if (a === 'mrow-del') { tw.mrows.splice(+el.dataset.i, 1); this._twMrows(); }
    },
    _twAct2(a, el) {
      const tw = this._tsw;
      if (!tw || !tw.spec) return;
      const v = el.dataset.v;
      if (a === 'kind') { tw.kind = v; this._twChanged(true); }
      else if (a === 'act-clear') { delete tw.acts[v]; this._twDraw(); }
      else if (a === 'sun') this._twSet((s) => { s.event = v; });
      else if (a === 'rem-to') this._twSet((s) => { s.to = v || undefined; });
      else if (a === 'rem-keep') { tw.remKeep = v; this._twSet((s) => { s.keep = v; this._twOffKeep(s); }); }
    },
    // an action's entity typed: its service guessed from what that entity offers
    _twActSet(k, part, v) {
      const tw = this._tsw, a = Object.assign({}, tw.acts[k] || {});
      if (part === 'id') {
        a.id = v.trim();
        const svcs = Object.keys((this._hass.services || {})[a.id.split('.')[0]] || {});
        if (!a.service || !svcs.includes(a.service)) a.service = (SVC_GUESS[k] || []).find((x) => svcs.includes(x)) || '';
      } else a.service = v;
      tw.acts[k] = a;
      this._twChanged(false);
    },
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
      else if (t.name === 'tw_fn') { tw.fn = v; this._twDraw(); }
      else if (t.name === 'tw_auto') {
        tw.auto = v; tw.autoCfg = null; tw.place = -1; this._twDraw();
        if (v) this._fetchConfig(v).then((c) => { if (this._tsw === tw && tw.auto === v) { tw.autoCfg = c; this._twDraw(); } });
      } else if (t.name === 'tw_place') { tw.place = v === '' ? -1 : +v; this._twDraw(); }
      else if (t.name === 'tw_attr') this._twSet((s) => { s.src = Object.assign({}, s.src, { attr: v || undefined }); });
      else if (t.name === 'tw_num_op') this._twSet((s) => { s.num = { op: v, value: s.num ? s.num.value : 20 }; });
      else if (/^tw_asvc_[a-z_]+$/.test(t.name)) this._twActSet(t.name.slice(8), 'service', v);
      else if (t.name === 'tw_off_dir') { tw.offDir = v; this._twSet((s) => { s.offset = Math.abs(s.offset || 0) * (v === 'before' ? -1 : 1); }); }
      else if (t.name === 'tw_from' || t.name === 'tw_to') this._twSet((s) => { s[t.name === 'tw_from' ? 'from' : 'to'] = v; });
      else return this._twInput(t);
      return true;
    },
    _twInput(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_eflt') { tw.filter = v; this._twDraw(); }
      else if (t.name === 'tw_name') tw.name = v;
      else if (t.name === 'tw_var') { tw.varName = v; this._twDraw(); }
      else if (/^tw_aid_[a-z_]+$/.test(t.name)) this._twActSet(t.name.slice(7), 'id', v);
      else if (t.name === 'tw_nmin' || t.name === 'tw_nmax' || t.name === 'tw_nstep') { tw[t.name.slice(3)] = v; this._twChanged(false); }
      else if (t.name === 'tw_off') {
        // kept as typed; the spec moves only when it reads as a time (else the step says why)
        tw.offText = v;
        const sec = tplReadOffset(v, { max: tw.spec.combine === 'sun' ? SUN_OFFSET_MAX : OFFSET_MAX });
        if (sec === null) this._twDraw();
        else this._twSet((s) => { const before = (tw.offDir || ((s.offset || 0) < 0 ? 'before' : 'after')) === 'before'; s.offset = sec * (before ? -1 : 1); });
      }
      else if (t.name === 'tw_rem_of') this._twSet((s) => { s.of = v.trim(); s.keep = 'value'; });
      else if (t.name === 'tw_unit') { tw.unit = v; this._clock.after('tw-draw', 300, () => this._twDraw()); }
      else if (t.name === 'tw_empty') this._twSet((s) => { s.empty = v; });
      else if (t.name === 'tw_other') this._twSet((s) => { s.other = v; });
      else if (t.name === 'tw_num_val') { if (isNum(v)) this._twSet((s) => { s.num = { op: s.num ? s.num.op : 'lt', value: +v }; }); }
      else if (t.name === 'tw_mul' || t.name === 'tw_add') { if (isNum(v)) this._twSet((s) => { const sc = Object.assign({ mul: 1, add: 0 }, s.scale); sc[t.name === 'tw_mul' ? 'mul' : 'add'] = +v; s.scale = sc; }); }
      else if (/^tw_(cid|cst)_\d+$/.test(t.name)) { const [, k, i] = t.name.match(/^tw_(cid|cst)_(\d+)$/); if (tw.crows[+i]) { tw.crows[+i][k === 'cid' ? 0 : 1] = v; this._twCrows(); } }
      else if (/^tw_(mt|mid|mat)_\d+$/.test(t.name)) { const [, k, i] = t.name.match(/^tw_(mt|mid|mat)_(\d+)$/); const p = tw.mrows[+i]; if (p) { p[k === 'mt' ? 'text' : k === 'mid' ? 'id' : 'attr'] = v; this._twMrows(); } }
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
    _twYamlText() { return this._twHelper().yaml; },
    async _twYaml() {
      if (!this._twMade()) return;
      try { await navigator.clipboard.writeText(this._twYamlText()); this._toast(T('tw_yaml_copied')); } catch (e) { this._toast(T('tx_copy_failed')); }
    },

    // Home Assistant's own template helper flow: a new helper, or the one it reopened (its options flow)
    async _twSave() {
      const tw = this._tsw, made = this._twMade(), m = this._$.modal;
      if (!tw || !made || !this._full() || tw.busy) return;
      await this._twPreviewStop();
      if (made.yaml) { await this._twReloadFind(); return; }
      if (tw.dest === 'automation') { await this._twToAuto(); return; }
      const helper = this._twHelper();
      const name = helper.flow.name, domain = helper.domain, wanted = helper.flow;
      tw.busy = true;
      this._twDraw();
      const label = tw.fn || null;
      try {
        let entityId = tw.key, entryId = tw.entryId;
        if (entryId) {
          const f0 = await this._api('POST', 'config/config_entries/options/flow', { handler: entryId });
          if (!f0 || !f0.flow_id) throw new Error('options flow did not start');
          const body = this._twBody(f0.data_schema, wanted, made.availability, true);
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
    // a helper only YAML makes (remember what happened): once pasted, Home Assistant reloads its templates and the
    // studio looks for it by the unique_id its YAML gave it
    async _twReloadFind() {
      const tw = this._tsw, m = this._$.modal;
      tw.busy = true;
      tw.err = '';
      this._twDraw();
      const label = tw.fn || null;
      try {
        await this._svc('template', 'reload', {});
        let found = null;
        for (let i = 0; i < 20 && !found; i++) {
          this._store.changed('reg');
          await this._regNow();
          found = this._ents.find((e) => e.platform === 'template' && e.unique_id === tw.uid) || null;
          if (!found) await this._clock.pause(300);
        }
        tw.busy = false;
        if (!found) { tw.err = T('tw_not_found'); if (m.querySelector('.twdlg')) this._twDraw(); return; }
        if (label) await this._bldLabel(found.entity_id, label);
        this._closeModal();
        this._tsw = null;
        if (label) this._open(label, true);
        this._toast(T('tw_found', { id: found.entity_id }));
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
      const label = tw.fn || (this._model ? this._model.label : null), name = tw.name.trim() || this._twNameGuess(), key = tw.auto, as = this._twAs();
      try {
        const before = await this._fetchConfig(key);
        if (!before || !before.id) throw new Error(T('tw_auto_not_ui'));
        const fields = as === 'replace' ? tplFields(tw.autoCfg || before) : [];
        const where = { as, name: tw.varName.trim() || slugify(name) || 'value', path: as === 'replace' && fields[tw.place] ? fields[tw.place].path : null };
        const cfg = tplPut(before, where, made.state, as === 'variable' || as === 'replace' ? null : name);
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
        const said = { condition: T('tw_added_condition', { name: autoName }), trigger: T('tw_added_trigger', { name: autoName }), wait: T('tw_added_wait', { name: autoName }), variable: T('tw_added_variable', { name: autoName, v: where.name }), replace: T('tw_added_replace', { name: autoName }) }[as];
        this._toast(said, [{ text: T('undo'), fn: () => this._undo() }]);
      } catch (e) {
        tw.busy = false;
        tw.err = T('ts_not_saved', { e: (e && (e.message || e.code)) || e });
        if (m.querySelector('.twdlg')) this._twDraw();
      }
    },

    // how it goes into the automation: what the person chose, if its type allows it
    _twAs() {
      const tw = this._tsw, bool = this._twMade() && this._twMade().type === 'bool';
      const ok = bool ? ['condition', 'trigger', 'wait', 'variable', 'replace'] : ['variable', 'replace'];
      return ok.includes(tw.as) ? tw.as : ok[0];
    },
    // the flow's form filled: only the fields it has, the availability in its section (Advanced options) when it has one
    _twBody(schema, wanted, availability, keep) {
      const fields = Array.isArray(schema) ? schema : [];
      const names = new Set(fields.map((f) => f && f.name).filter(Boolean));
      const out = {};
      // what an options form already has (its actions…) is kept where the studio doesn't set it
      const had = (f) => (f && f.description ? f.description.suggested_value : undefined);
      if (keep) fields.forEach((f) => { if (f && f.type !== 'expandable' && had(f) !== undefined && !(f.name in wanted)) out[f.name] = had(f); });
      Object.entries(wanted).forEach(([k, v]) => { if ((!names.size || names.has(k)) && v !== '' && v != null) out[k] = v; });
      const sec = fields.find((f) => f && f.type === 'expandable' && Array.isArray(f.schema) && f.schema.some((x) => x && x.name === 'availability'));
      if (sec) {
        const inner = {};
        if (keep) sec.schema.forEach((f) => { if (f && f.name !== 'availability' && had(f) !== undefined) inner[f.name] = had(f); });
        if (availability) inner.availability = availability;
        out[sec.name] = inner;
      }
      else if (availability && (!names.size || names.has('availability'))) out.availability = availability;
      return out;
    },
};
