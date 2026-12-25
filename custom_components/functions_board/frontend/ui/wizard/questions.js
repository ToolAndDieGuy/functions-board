// part: wizard (ui/wizard.js, which joins its files): the questions of a goal, one outline, and Home Assistant's pickers in it.
import { OFFSET_MAX, P, SUN_OFFSET_MAX, T, TPL_CATALOG, TPL_KINDS, TPL_OTHER_KINDS, esc, slugify, tplAction, tplFields, tplHelper, tplKindsFor, tplOffsetText, tplReadOffset } from '../../lib/index.js';
import { GOALS, WEEK, COMMON_STATES, isNum, badWindow } from './words.js';

// (0.37.0) the goals under what they give, so fourteen read as four short lists
const GOAL_GROUPS = [['bool', ['yesno', 'above', 'window', 'logic']], ['number', ['count', 'number', 'value']], ['text', ['names', 'words', 'message']], ['time', ['since', 'until', 'sun', 'remember']]];
const groupWords = (g) => ({ bool: T('tw_gg_bool'), number: T('tw_gg_number'), text: T('tw_gg_text'), time: T('tw_gg_time') }[g]);
const SUN_EVENTS = ['next_rising', 'next_setting', 'next_dawn', 'next_dusk', 'next_noon', 'next_midnight'];
const MONTHS = [[1, 'Jan'], [2, 'Feb'], [3, 'Mar'], [4, 'Apr'], [5, 'May'], [6, 'Jun'], [7, 'Jul'], [8, 'Aug'], [9, 'Sep'], [10, 'Oct'], [11, 'Nov'], [12, 'Dec']];
const SKIP_ATTRS = new Set(['friendly_name', 'icon', 'entity_picture', 'supported_features', 'device_class', 'unit_of_measurement', 'state_class', 'attribution', 'restored', 'editable', 'id', 'entity_id', 'assumed_state']);
// a kind of entity as a heading: Lights, Binary sensors
const kindName = (d) => { const p = String(d || '').replace(/_/g, ' '); return p ? p.charAt(0).toUpperCase() + p.slice(1) + (p.endsWith('s') ? '' : 's') : ''; };
const pretty = (st) => { const x = String(st).replace(/_/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1); };
const SET_BY = ['label', 'area', 'floor', 'domain', 'group', 'entities'];
const NUM_COMBINE = ['average', 'sum', 'median', 'min', 'max'];
const MATH_OPS = ['sub', 'abs_diff', 'add', 'mul', 'div', 'pct'];
const OP_LIST = ['gt', 'ge', 'lt', 'le', 'eq', 'ne'];
const DC_BINARY = ['', 'battery', 'battery_charging', 'carbon_monoxide', 'cold', 'connectivity', 'door', 'garage_door', 'gas', 'heat', 'light', 'lock', 'moisture', 'motion', 'moving', 'occupancy', 'opening', 'plug', 'power', 'presence', 'problem', 'running', 'safety', 'smoke', 'sound', 'tamper', 'update', 'vibration', 'window'];
const DC_EVENT = ['', 'button', 'doorbell', 'motion'];
const DC_SENSOR = ['', 'apparent_power', 'aqi', 'atmospheric_pressure', 'battery', 'carbon_dioxide', 'carbon_monoxide', 'current', 'data_rate', 'data_size', 'date', 'distance', 'duration', 'energy', 'energy_storage', 'frequency', 'gas', 'humidity', 'illuminance', 'irradiance', 'moisture', 'monetary', 'nitrogen_dioxide', 'nitrogen_monoxide', 'nitrous_oxide', 'ozone', 'ph', 'pm1', 'pm10', 'pm25', 'power', 'power_factor', 'precipitation', 'precipitation_intensity', 'pressure', 'reactive_power', 'signal_strength', 'sound_pressure', 'speed', 'sulphur_dioxide', 'temperature', 'timestamp', 'volatile_organic_compounds', 'voltage', 'volume', 'volume_flow_rate', 'water', 'weight', 'wind_speed'];
// useful HA Jinja snippets for Custom Jinja mode (backed by TPL_CATALOG)
const SNIPPETS = [
  ['states()', "{{ states('sensor.example') }}"],
  ['state_attr()', "{{ state_attr('climate.example', 'current_temperature') }}"],
  ['is_state()', "{{ is_state('binary_sensor.door', 'on') }}"],
  ['float(0) | round(1)', "{{ states('sensor.example') | float(0) | round(1) }}"],
  ['expand(area_entities())', "{{ expand(area_entities('living_room')) | selectattr('state', 'eq', 'on') | list | count }}"],
  ['today_at()', "{{ today_at('08:00') <= now() < today_at('22:00') }}"],
  ['if / else', "{% if is_state('binary_sensor.door', 'on') %}Open{% else %}Closed{% endif %}"],
  ['for / namespace', "{% set ns = namespace(items=[]) %}{% for e in states.sensor %}{% set ns.items = ns.items + [e.name] %}{% endfor %}{{ ns.items | join(', ') }}"],
  ['from_json', "{{ (states('sensor.json') | from_json({})).get('value') }}"],
  ['iif()', "{{ iif(is_state('light.lamp', 'on'), 'mdi:lightbulb-on', 'mdi:lightbulb-off') }}"],
];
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
  select: [T('tw_k_select'), T('tw_k_select_d')], button: [T('tw_k_button'), T('tw_k_button_d')],
  alarm_control_panel: [T('tw_k_alarm'), T('tw_k_alarm_d')], vacuum: [T('tw_k_vacuum'), T('tw_k_vacuum_d')],
  weather: [T('tw_k_weather'), T('tw_k_weather_d')], image: [T('tw_k_image'), T('tw_k_image_d')],
  event: [T('tw_k_event'), T('tw_k_event_d')],
}[k]);
const actWords = (k) => ({
  turn_on: T('tw_a_turn_on'), turn_off: T('tw_a_turn_off'), lock: T('tw_a_lock'), unlock: T('tw_a_unlock'),
  open_cover: T('tw_a_open'), close_cover: T('tw_a_close'), stop_cover: T('tw_a_stop'), set_value: T('tw_a_set_value'),
  set_level: T('tw_a_set_level'), set_cover_position: T('tw_a_set_pos'), select_option: T('tw_a_select_opt'), press: T('tw_a_press'),
  disarm: T('tw_a_disarm'), arm_away: T('tw_a_arm_away'), arm_home: T('tw_a_arm_home'), arm_night: T('tw_a_arm_night'),
  arm_vacation: T('tw_a_arm_vac'), arm_custom_bypass: T('tw_a_arm_custom'), trigger: T('tw_a_trigger'),
  start: T('tw_a_start'), stop: T('tw_a_stop_vac'), pause: T('tw_a_pause'), return_to_base: T('tw_a_dock'),
  clean_spot: T('tw_a_spot'), locate: T('tw_a_locate'), set_fan_speed: T('tw_a_fan_spd'),
}[k]);
const extraWords = (k) => ({
  options: T('tw_ex_options'), level: T('tw_ex_level'), position: T('tw_ex_pos'),
  code_format: T('tw_ex_code_fmt'), code_arm_required: T('tw_ex_code_req'),
  fan_speed: T('tw_ex_fan_spd'), fan_speeds: T('tw_ex_fan_spds'),
  temperature: T('tw_ex_temp'), humidity: T('tw_ex_hum'), temperature_unit: T('tw_ex_tunit'),
  forecast_daily: T('tw_ex_fc_d'), forecast_hourly: T('tw_ex_fc_h'),
  verify_ssl: T('tw_ex_ssl'), event_types: T('tw_ex_ev_types'),
}[k]);
const mathWords = (m) => ({ sub: T('tw_c_diff'), abs_diff: T('tw_c_abs_diff'), add: T('tw_c_add'), mul: T('tw_c_mul'), div: T('tw_c_div'), pct: T('tw_c_pct') }[m]);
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
const nameGuess = (goal, what, state, s) => {
  if (goal === 'above' && s && s.cmp && (s.cmp.op === 'lt' || s.cmp.op === 'le')) return T('tw_name_below', { what });
  if (goal === 'yesno' && s && s.combine === 'all') return T('tw_name_all', { what, state });
  if (goal === 'yesno' && s && s.combine === 'none') return T('tw_name_none', { what, state });
  if (goal === 'logic' && s && s.op === 'or') return T('tw_name_logic_or');
  if (goal === 'until' && s && s.dir === 'since') return T('tw_name_until_since', { what });
  return ({
    count: T('tw_name_count', { what, state }), yesno: T('tw_name_yesno', { what, state }), names: T('tw_name_names', { what, state }),
    number: T('tw_name_number', { what }), value: T('tw_name_value', { what }), above: T('tw_name_above', { what }), words: T('tw_name_words', { what }),
    since: T('tw_name_since', { what }), until: T('tw_name_until', { what }), window: T('tw_name_window'), logic: T('tw_name_logic'), message: T('tw_name_message'),
    sun: T('tw_name_sun'), remember: T('tw_name_remember', { what }),
  }[goal]);
};

export const wizardPartQuestions = {

    // ---- the questions: one outline, numbered; each step says its answer once it has one
    _twStep(n, title, body, done) {
      // a question of the studio: a section, its title in sentence case, a check once it's answered (0.21.0: no numbered circles)
      return `<li class="twstep fbsec${done ? ' done' : ''}" data-key="step${n}"><h4 class="twq">${title}${done ? `<ha-icon class="twdone" icon="mdi:check-circle" aria-hidden="true"></ha-icon><span class="srt">${T('tw_step_done')}</span>` : ''}</h4>${body}</li>`;
    },
    _twCustomOutline() {
      const tw = this._tsw, made = this._twMade();
      const types = [['text', T('tw_type_text')], ['number', T('tw_type_number')], ['bool', T('tw_type_bool')], ['timestamp', T('tw_type_time')], ['action', T('tw_k_button')]];
      const typeChips = `<div class="twchips">${types.map(([v, l]) => `<button class="chip${(tw.kind === 'button' ? 'action' : tw.customType) === v ? ' on' : ''}" aria-pressed="${(tw.kind === 'button' ? 'action' : tw.customType) === v ? 'true' : 'false'}" data-act="tw-ctype" data-v="${v}">${l}</button>`).join('')}</div>`;
      // (0.37.0rc3) the functions this Home Assistant's templates have: the catalogue is made from the newest, so on an
      // older one it listed a function that one doesn't have. Asked once the list is first shown; until it answers (or
      // if it can't), the catalogue stands
      if (!tw.envAsked) {
        tw.envAsked = true;
        this._ha.quiet(this._ws({ type: 'functions_board/template_env' }), 'without it the list is the catalogue\'s own', null).then((r) => { if (r && r.globals && this._tsw === tw) { tw.env = r; this._twDraw(); } });
      }
      const has = (f) => !tw.env || !!tw.env.globals[f];
      const catFns = Object.keys(TPL_CATALOG.globals).filter(has).sort().map((f) => [f + '()', `{{ ${f}() }}`]);
      const snips = `<div class="twrow"><select name="tw_snip" aria-label="${esc(T('tw_custom_ins'))}"><option value="">${T('tw_custom_ins')}</option>${SNIPPETS.concat(catFns).map(([l, code]) => `<option value="${esc(code)}">${esc(l)}</option>`).join('')}</select></div>`;
      const isBtn = tw.kind === 'button';
      const editors = `<div class="twform">
        <div class="twq">${T('tw_custom_type')}</div>${typeChips}
        ${isBtn ? '' : `${snips}<div class="twlab">${T('tw_custom_state')}${this._twSelBox('tw_cstate', tw.customState, { template: {} }, '', `<textarea name="tw_cstate" class="txed" rows="4" spellcheck="false" aria-label="${esc(T('tw_custom_state'))}">${esc(tw.customState)}</textarea>`)}</div>
        <div class="twlab">${T('tw_custom_avail')}${this._twSelBox('tw_cavail', tw.customAvail, { template: {} }, '', `<input name="tw_cavail" value="${esc(tw.customAvail)}" placeholder="{{ has_value('sensor.example') }}" spellcheck="false" aria-label="${esc(T('tw_custom_avail'))}">`)}</div>`}
        <label class="twinl"><input type="checkbox" name="tw_cyaml"${tw.customYaml ? ' checked' : ''}> ${T('tw_custom_yaml')}</label>
        ${tw.customYaml || tw.useYaml || tw.yamlEdit ? `<label>${T('tw_custom_icon')}<input name="tw_cicon" value="${esc(tw.customIcon)}" placeholder="mdi:home or {{ ... }}" spellcheck="false"></label>${tw.customYaml ? this._twTrigsHtml() : ''}${this._twExtraAttrsHtml()}` : `<div class="hint">${T('tw_icon_yaml_note')}</div>`}
      </div>`;
      let html = this._twStep(1, T('tw_custom_h'), editors, !!made);
      let i = 2;
      const isYaml = this._twIsYaml(made);
      if (made && !tw.key && !isYaml && !isBtn) html += this._twStep(i++, T('tw_q_dest'), this._twDestHtml(), true);
      const toAuto = tw.dest === 'automation' && made && !isYaml && !isBtn;
      html += this._twStep(i++, toAuto ? T('tw_q_auto') : T('tw_q_result'), toAuto ? this._twAutoHtml() : this._twResultHtml(), toAuto ? !!tw.auto : !!tw.name.trim());
      return html;
    },
    _twOutline() {
      const tw = this._tsw, s = tw.spec;
      const chip = (g) => `<button class="chip twgoal${tw.goal === g.id ? ' on' : ''}" aria-pressed="${tw.goal === g.id ? 'true' : 'false'}" data-act="tw-goal" data-goal="${g.id}"><ha-icon icon="${g.icon}"></ha-icon><span><b>${goalWords(g.id)[0]}</b><small>${goalWords(g.id)[1]}</small></span></button>`;
      const chips = GOAL_GROUPS.map(([k, ids]) => `<div class="twgg" data-key="gg-${k}"><div class="twggh">${groupWords(k)}</div><div class="twgoals">${ids.map((id) => chip(GOALS.find((x) => x.id === id))).join('')}</div></div>`).join('');
      const g = GOALS.find((x) => x.id === tw.goal);
      const goalBody = g && !tw.goalOpen
        ? `<div class="twrow"><span class="twpicked"><ha-icon icon="${g.icon}"></ha-icon><b>${goalWords(g.id)[0]}</b></span><button class="chip" data-act="tw-goal-change">${T('tw_change')}</button></div>`
        : `<div class="twggs">${chips}</div>`;
      let html = this._twStep(1, T('tw_q_goal'), goalBody, !!tw.goal);
      if (!s) return html;
      let i = 2;
      if (tw.goal === 'window') html += this._twStep(i++, T('tw_q_window'), this._twWindowHtml(), !badWindow(s));
      else if (tw.goal === 'sun') html += this._twStep(i++, T('tw_q_sun'), this._twSunHtml(), true);
      else if (tw.goal === 'logic') html += this._twStep(i++, T('tw_q_logic'), this._twLogicHtml(), !!this._twMade());
      else if (tw.goal === 'message') html += this._twStep(i++, T('tw_q_message'), this._twMessageHtml(), !!this._twMade());
      else html += this._twStep(i++, s.src.by === 'entity' || tw.goal === 'value' ? T('tw_q_which_one') : T('tw_q_which'), this._twSourceHtml() + this._twAttrHtml() + this._twBetterHtml(), !!this._twMade());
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
      const made = this._twMade(), isYaml = this._twIsYaml(made);
      if (made && !tw.key && !isYaml) html += this._twStep(i++, T('tw_q_dest'), this._twDestHtml(), true);
      const toAuto = tw.dest === 'automation' && made && !isYaml;
      html += this._twStep(i++, toAuto ? T('tw_q_auto') : T('tw_q_result'), toAuto ? this._twAutoHtml() : this._twResultHtml(), toAuto ? !!tw.auto : !!tw.name.trim());
      return html;
    },

    _twSourceHtml() {
      const tw = this._tsw, s = tw.spec, src = s.src;
      if (src.by === 'entity') {
        return `${this._twPicker([src.id].filter(Boolean), true)}${tw.goal === 'above' ? `<div class="twrow"><button class="chip" data-act="tw-by" data-by="entities">${T('tw_several_instead')}</button></div>` : ''}`;
      }
      const kinds = SET_BY.map((b) => `<button class="chip${src.by === b ? ' on' : ''}" aria-pressed="${src.by === b ? 'true' : 'false'}" data-act="tw-by" data-by="${b}">${byWords(b)}</button>`).join('');
      let pick = '', opts = [];
      const curList = src.by === 'domain' ? (src.domains || (src.domain ? [src.domain] : [])) : (src.ids || (src.id ? [src.id] : []));
      const sel = (items, cur) => `<select name="tw_src_id" aria-label="${esc(byWords(src.by))}"><option value="">${T('tw_pick')}</option>${items.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      if (src.by === 'label') opts = this._labels.map((l) => [l.label_id, l.name]);
      else if (src.by === 'area') opts = [...this._areaMap.values()].map((a) => [a.area_id, a.name]);
      else if (src.by === 'floor') opts = [...this._floorMap.values()].map((f) => [f.floor_id, f.name]);
      else if (src.by === 'domain') opts = [...new Set(Object.keys(this._hass.states).map((id) => id.split('.')[0]))].sort().map((d) => [d, d]);
      else if (src.by === 'group') opts = Object.values(this._hass.states).filter((st) => Array.isArray(st.attributes.entity_id)).map((st) => [st.entity_id, (st.attributes.friendly_name || st.entity_id) + ' (' + st.entity_id + ')']);
      if (['label', 'area', 'floor'].includes(src.by) && customElements.get('ha-selector')) {
        pick = `<div class="twrow">${this._twSelBox('tw_src_ids', curList, { [src.by]: { multiple: true } }, byWords(src.by))}</div>`;
      } else if (opts.length || ['label', 'area', 'floor', 'domain', 'group'].includes(src.by)) {
        const extraChips = curList.length > 1
          ? `<div class="twchips">${curList.map((v) => { const lb = (opts.find((o) => o[0] === v) || [v, v])[1]; return `<button class="chip on" data-act="tw-src-tog" data-v="${esc(v)}">${esc(lb)} ×</button>`; }).join('')}</div>`
          : '';
        const addMore = curList.length >= 1 && opts.length > curList.length
          ? `<select name="tw_src_add" aria-label="${esc(T('tw_multi_add'))}"><option value="">+ ${T('tw_multi_add')}</option>${opts.filter(([v]) => !curList.includes(v)).map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`
          : '';
        pick = `<div class="twrow">${sel(opts, curList[0] || '')}${addMore}</div>${extraChips}`;
      } else if (src.by === 'entities') pick = this._twPicker(src.ids, false);
      if (src.by === 'device' || src.by === 'integration') pick = `<code>${esc(src.id)}</code>`;
      // narrowing, attribute read, and exclusions on sets
      let narrow = '';
      const all = tw.all || [];
      if (src.by !== 'entity' && all.length) {
        const doms = [...new Set(all.map((id) => id.split('.')[0]))].sort();
        const dcs = [...new Set(all.map((id) => this._hass.states[id] && this._hass.states[id].attributes.device_class).filter(Boolean))].sort();
        const only = s.only || {};
        if (src.by !== 'domain' && doms.length > 1) narrow += `<label class="twinl">${T('tw_only_domain')} <select name="tw_dom"><option value="">${T('tw_any_kind')}</option>${doms.map((d) => `<option value="${esc(d)}"${only.domain === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></label>`;
        if (dcs.length && (dcs.length > 1 || only.dc)) narrow += `<label class="twinl">${T('tw_only_dc')} <select name="tw_dc"><option value="">${T('tw_any_kind')}</option>${dcs.map((d) => `<option value="${esc(d)}"${only.dc === d ? ' selected' : ''}>${esc(pretty(d))}</option>`).join('')}</select></label>`;
      }
      const memAttrs = [...new Set((tw.members || []).flatMap((id) => Object.keys((this._hass.states[id] && this._hass.states[id].attributes) || {})).filter((k) => !SKIP_ATTRS.has(k)))].sort();
      const setAttrHtml = s.combine !== 'diff' && (memAttrs.length || s.attr)
        ? `<label class="twinl">${T('tw_set_attr')} <select name="tw_set_attr"><option value="">${T('tw_its_state')}</option>${memAttrs.map((k) => `<option value="${esc(k)}"${s.attr === k ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></label>` : '';
      const exChips = (s.exclude || []).map((id) => `<button class="chip on" data-act="tw-ex-del" data-v="${esc(id)}">${esc(this._nameOf(id))} ×</button>`).join('');
      const exHtml = `<div class="twrow"><span class="twtag">${T('tw_exclude')}</span>${this._twEntBox('tw_ex_add', '', T('tw_exclude_ph'), T('tw_exclude'))}</div>${exChips ? `<div class="twchips">${exChips}</div>` : ''}`;
      const moreOpen = !!(s.attr || (s.exclude && s.exclude.length));
      const moreHtml = `<details class="twmore" data-key="tw-set-more"${moreOpen ? ' open' : ''}><summary>${T('tw_more_opts')}</summary><div class="twform">${setAttrHtml}${exHtml}</div></details>`;
      const count = tw.members ? `<div class="hint">${P('tw_members_n', tw.members.length)}${tw.members.length ? ': ' + esc(tw.members.slice(0, 8).map((id) => this._nameOf(id)).join(', ')) + (tw.members.length > 8 ? T('and_more', { n: tw.members.length - 8 }) : '') : ''}</div>` : '';
      return `<div class="twchips">${kinds}</div>${pick}${narrow ? `<div class="twrow">${narrow}</div>` : ''}${moreHtml}${count}`;
    },

    // entities to pick from: numbers for the number goals; the filter matches a name or an id
    _twPicker(selected, single) {
      // (0.37.0) Home Assistant's own entity picker once it has it loaded (the chips below until then)
      if (customElements.get('ha-selector')) {
        return single ? this._twSelBox('tw_pick_one', selected[0] || '', { entity: {} }, T('tw_entity_ph'))
          : `${this._twSelBox('tw_pick_many', selected, { entity: { multiple: true } }, T('tw_by_entities'))}<div class="hint">${P('tw_picked_n', selected.length)}</div>`;
      }
      const tw = this._tsw, want = new Set(selected), q = tw.filter.trim().toLowerCase();
      const numeric = ['number', 'value', 'above'].includes(tw.goal);
      const pool = Object.values(this._hass.states)
        .filter((st) => !numeric || isNum(st.state) || ['sensor', 'input_number', 'number'].includes(st.entity_id.split('.')[0]))
        .map((st) => ({ id: st.entity_id, name: st.attributes.friendly_name || st.entity_id, state: st.state }))
        .filter((e) => !q || e.name.toLowerCase().includes(q) || e.id.includes(q))
        .sort((a, b) => (want.has(b.id) - want.has(a.id)) || a.name.localeCompare(b.name));
      const limit = tw.showAll ? pool.length : 40;
      const shown = pool.slice(0, limit);
      const more = pool.length > shown.length ? `<div class="twrow"><span class="hint">${T('tw_show_all', { shown: shown.length, total: pool.length })}</span><button class="chip" data-act="tw-showall">${T('tw_show_all_btn')}</button></div>` : '';
      return `<input name="tw_eflt" value="${esc(tw.filter)}" placeholder="${esc(T('tw_filter_ph'))}" aria-label="${esc(T('tw_filter_ph'))}">
        <div class="twchips twents">${shown.map((e) => `<button class="chip${want.has(e.id) ? ' on' : ''}" aria-pressed="${want.has(e.id) ? 'true' : 'false'}" data-act="tw-ent" data-k="${esc(e.id)}" data-one="${single ? '1' : ''}" title="${esc(e.id)}">${esc(e.name)} <small>${esc(e.state)}</small></button>`).join('') || `<span class="muted">${T('tw_none_match')}</span>`}</div>${more}
        ${single ? '' : `<div class="hint">${P('tw_picked_n', want.size)}</div>`}`;
    },

    // which states count: the ones the set's members have now, and the usual ones for their kind
    _twStatesHtml() {
      const tw = this._tsw, s = tw.spec, cur = new Set(s.state || []);
      const seen = new Set();
      (tw.members || []).forEach((id) => {
        const st = this._hass.states[id];
        const v = s.attr ? (st && st.attributes[s.attr]) : (st && st.state);
        if (v != null && !['unavailable', 'unknown'].includes(String(v))) seen.add(String(v));
        if (!s.attr) (COMMON_STATES[id.split('.')[0]] || []).forEach((x) => seen.add(x));
      });
      (s.state || []).forEach((x) => seen.add(x));
      if (!seen.size) ['on', 'off'].forEach((x) => seen.add(x));
      let lead = '';
      if (tw.goal === 'yesno') {
        lead = `<div class="twchips">${['any', 'all', 'none'].map((c) => `<button class="chip${s.combine === c ? ' on' : ''}" aria-pressed="${s.combine === c ? 'true' : 'false'}" data-act="tw-combine" data-c="${c}">${combineWords(c)}</button>`).join('')}</div>`;
      }
      if (tw.goal === 'names') {
        const pick = s.pick || 'all', sort = s.sortBy || 'name';
        lead += `<div class="twrow"><span>${T('tw_names_pick')}</span><div class="twchips">${[['all', T('tw_pick_all')], ['min', T('tw_pick_min')], ['max', T('tw_pick_max')]].map(([v, l]) => `<button class="chip${pick === v ? ' on' : ''}" aria-pressed="${pick === v ? 'true' : 'false'}" data-act="tw-pick" data-v="${v}">${l}</button>`).join('')}</div></div>`;
        if (pick === 'all') {
          lead += `<div class="twrow"><span>${T('tw_sort_by')}</span><div class="twchips">${[['name', T('tw_sort_name')], ['asc', T('tw_sort_asc')], ['desc', T('tw_sort_desc')]].map(([v, l]) => `<button class="chip${sort === v ? ' on' : ''}" aria-pressed="${sort === v ? 'true' : 'false'}" data-act="tw-sort" data-v="${v}">${l}</button>`).join('')}</div></div>`;
        }
        if (s.pick || s.sortBy) {
          const byNum = !!s.num;
          const numChips = `<div class="twchips"><button class="chip${byNum ? '' : ' on'}" aria-pressed="${byNum ? 'false' : 'true'}" data-act="tw-num" data-v="">${T('tw_cmp_none')}</button><button class="chip${byNum ? ' on' : ''}" aria-pressed="${byNum ? 'true' : 'false'}" data-act="tw-num" data-v="1">${T('tw_by_number')}</button></div>`;
          return `${lead}${numChips}${byNum ? `<div class="twrow"><select name="tw_num_op" aria-label="${esc(T('tw_by_number'))}">${OP_LIST.map((o) => `<option value="${o}"${s.num.op === o ? ' selected' : ''}>${opWords(o)}</option>`).join('')}</select><input name="tw_num_val" type="number" step="any" value="${esc(String(s.num.value))}" class="twnum-in" aria-label="${esc(T('tw_cmp_value'))}"></div>` : ''}`;
        }
      }
      if (tw.goal !== 'yesno') {
        const byNum = !!s.num;
        lead += `<div class="twchips"><button class="chip${byNum ? '' : ' on'}" aria-pressed="${byNum ? 'false' : 'true'}" data-act="tw-num" data-v="">${T('tw_by_state')}</button><button class="chip${byNum ? ' on' : ''}" aria-pressed="${byNum ? 'true' : 'false'}" data-act="tw-num" data-v="1">${T('tw_by_number')}</button></div>`;
        if (byNum) {
          return `${lead}<div class="twrow"><select name="tw_num_op" aria-label="${esc(T('tw_by_number'))}">${OP_LIST.map((o) => `<option value="${o}"${s.num.op === o ? ' selected' : ''}>${opWords(o)}</option>`).join('')}</select><input name="tw_num_val" type="number" step="any" value="${esc(String(s.num.value))}" class="twnum-in" aria-label="${esc(T('tw_cmp_value'))}"></div>`;
        }
      }
      const negBtn = s.combine !== 'all' ? `<div class="twrow"><button class="chip${s.neg ? ' on' : ''}" aria-pressed="${s.neg ? 'true' : 'false'}" data-act="tw-neg">${T('tw_neg_match')}</button></div>` : '';
      return `${lead}${negBtn}<div class="twchips">${[...seen].map((x) => `<button class="chip${cur.has(x) ? ' on' : ''}" aria-pressed="${cur.has(x) ? 'true' : 'false'}" data-act="tw-state" data-st="${esc(x)}">${esc(x)}</button>`).join('')}</div>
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

    // an entity's attribute (plus optional nested/JSON path) instead of its state
    _twAttrHtml() {
      const tw = this._tsw, src = tw.spec.src;
      if (src.by !== 'entity' || !src.id || ['since', 'remember'].includes(tw.goal)) return '';
      const st = this._hass.states[src.id], keys = st ? Object.keys(st.attributes).filter((k) => !SKIP_ATTRS.has(k)) : [];
      const attrSel = keys.length || src.attr
        ? `<div class="twrow"><label class="twinl">${T('tw_read')} <select name="tw_attr"><option value="">${T('tw_its_state')}</option>${keys.map((k) => `<option value="${esc(k)}"${src.attr === k ? ' selected' : ''}>${esc(k)}${st && st.attributes[k] != null && typeof st.attributes[k] !== 'object' ? ' (' + esc(String(st.attributes[k]).slice(0, 24)) + ')' : ''}</option>`).join('')}</select></label></div>` : '';
      const hasMore = !!(src.path || src.json);
      const more = `<details class="twmore" data-key="tw-attr-more"${hasMore ? ' open' : ''}><summary>${T('tw_more_opts')}</summary><div class="twform"><label>${T('tw_json_path')}<input name="tw_path" value="${esc(src.path || '')}" placeholder="forecast[0].temperature"></label><label class="twinl"><input type="checkbox" name="tw_json"${src.json ? ' checked' : ''}> ${T('tw_parse_json')}</label></div></details>`;
      return `${attrSel}${more}`;
    },
    _twSinceHtml() {
      const tw = this._tsw, s = tw.spec, cur = new Set(s.state || []);
      const id = s.src.id, st = id && this._hass.states[id];
      const states = [...new Set([...(COMMON_STATES[(id || '').split('.')[0]] || []), ...(st && !['unavailable', 'unknown'].includes(st.state) ? [st.state] : []), ...(s.state || [])])];
      const cmp = s.out === 'count' ? `<details class="twmore" data-key="tw-since-cmp"${s.cmp ? ' open' : ''}><summary>${T('tw_q_cmp')}</summary>${this._twCmpHtml(true)}</details>` : '';
      return `<div class="twchips"><button class="chip${cur.size ? '' : ' on'}" data-act="tw-since-any">${T('tw_any_state')}</button>${states.map((x) => `<button class="chip${cur.has(x) ? ' on' : ''}" aria-pressed="${cur.has(x) ? 'true' : 'false'}" data-act="tw-since-state" data-st="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        ${this._twOutHtml()}${s.out === 'count' ? `<div class="hint">${T('tw_since_note')}</div>${this._twUnitHtml()}${cmp}` : this._twOffHtml(T('tw_off_changed'))}`;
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
    // what a time is given out as: timestamp, 24h/12h clock, custom strftime, relative duration, or count
    _twOutHtml() {
      const tw = this._tsw, s = tw.spec;
      const count = tw.goal === 'since' ? [T('tw_out_count_since'), T('tw_out_count_d')] : [T('tw_out_count_until'), T('tw_out_count_d')];
      const outs = [
        ['time', T('tw_out_time'), T('tw_out_time_d')],
        ['clock', T('tw_out_clock'), T('tw_out_clock_d')],
        ['clock12', T('tw_out_clock12'), T('tw_out_clock12_d')],
        ['relative', T('tw_out_rel'), T('tw_out_rel_d')],
        ['custom', T('tw_out_custom'), T('tw_out_custom_d')],
        ['count', ...count],
      ];
      const fmtIn = s.out === 'custom' ? `<div class="twrow"><input name="tw_fmt" value="${esc(s.fmt || '%Y-%m-%d %H:%M')}" placeholder="${esc(T('tw_fmt_ph'))}" aria-label="${esc(T('tw_out_custom'))}"></div>` : '';
      return `<div class="twq">${T('tw_q_out')}</div><div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_out'))}">${outs.map(([v, l, d]) => `<button class="twchoice${s.out === v ? ' on' : ''}" role="radio" aria-checked="${s.out === v ? 'true' : 'false'}" data-act="tw-out" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>${fmtIn}`;
    },
    _twRememberHtml() {
      const tw = this._tsw, s = tw.spec, id = s.src.id, st = id && this._hass.states[id];
      const states = [...new Set([...(COMMON_STATES[(id || '').split('.')[0]] || []), ...(st && !['unavailable', 'unknown'].includes(st.state) ? [st.state] : []), ...(s.to ? [s.to] : [])])];
      const mode = s.mode || 'remember';
      const modes = [['remember', T('tw_rm_remember')], ['daily_min', T('tw_rm_dmin')], ['daily_max', T('tw_rm_dmax')], ['counter', T('tw_rm_counter')]];
      const modeChips = `<div class="twchips">${modes.map(([v, l]) => `<button class="chip${mode === v ? ' on' : ''}" aria-pressed="${mode === v ? 'true' : 'false'}" data-act="tw-rm-mode" data-v="${v}">${l}</button>`).join('')}</div>`;
      const keep = tw.remKeep || s.keep;
      const toChips = mode === 'daily_min' || mode === 'daily_max' ? '' : `<div class="twchips"><button class="chip${s.to ? '' : ' on'}" data-act="tw-rem-to" data-v="">${T('tw_rem_any')}</button>${states.map((x) => `<button class="chip${s.to === x ? ' on' : ''}" aria-pressed="${s.to === x ? 'true' : 'false'}" data-act="tw-rem-to" data-v="${esc(x)}">${T('tw_rem_to', { state: esc(x) })}</button>`).join('')}</div>`;
      const fromFor = mode === 'daily_min' || mode === 'daily_max' ? '' : `<div class="twrow"><input name="tw_rm_from" value="${esc(s.from || '')}" placeholder="${esc(T('tw_rm_from'))}" aria-label="${esc(T('tw_rm_from'))}" class="twnum-in"><input name="tw_rm_for" value="${esc(s.for || '')}" placeholder="${esc(T('tw_rm_for'))}" aria-label="${esc(T('tw_rm_for'))}" class="twoff-in"></div>`;
      const counterOpts = mode === 'counter' ? `<label class="twinl"><input type="checkbox" name="tw_rm_reset"${s.reset === 'midnight' ? ' checked' : ''}> ${T('tw_rm_reset_mid')}</label>` : '';
      const remBody = mode === 'remember'
        ? `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_remember'))}">${[['time', T('tw_rem_time'), T('tw_rem_time_d')], ['value', T('tw_rem_value'), T('tw_rem_value_d')]].map(([v, l, d]) => `<button class="twchoice${keep === v ? ' on' : ''}" role="radio" aria-checked="${keep === v ? 'true' : 'false'}" data-act="tw-rem-keep" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
          ${keep === 'value' ? this._twEntBox('tw_rem_of', s.of || '', T('tw_entity_ph'), T('tw_rem_value')) : this._twOffHtml(T('tw_off_happened'))}` : '';
      const outKind = mode === 'remember' && keep === 'value' ? `<div class="twchips">${[['sensor', T('tw_rm_kind_sensor')], ['binary_sensor', T('tw_rm_kind_binary')]].map(([v, l]) => `<button class="chip${(s.outKind || 'sensor') === v ? ' on' : ''}" data-act="tw-rm-kind" data-v="${v}">${l}</button>`).join('')}</div>` : '';
      const extra = `<details class="twmore" data-key="tw-rem-more"${tw.trigs.length || tw.attrs.length ? ' open' : ''}><summary>${T('tw_more_opts')}</summary><div class="twform">${outKind}${mode === 'remember' ? this._twTrigsHtml() : ''}${this._twExtraAttrsHtml()}</div></details>`;
      return `${modeChips}${toChips}${fromFor}${counterOpts}${remBody}${extra}`;
    },
    _twTrigsHtml() {
      const tw = this._tsw;
      // (0.37.0) Custom Jinja: Home Assistant's own trigger editor, any trigger it has
      if (tw.mode === 'custom' && customElements.get('ha-selector')) {
        return `<div class="twq">${T('tw_rm_extra_trigs')}</div>${this._twSelBox('tw_trigs', tw.trigs, { trigger: {} }, '')}`;
      }
      const kinds = [['state', T('tw_tr_state')], ['numeric_state', T('tw_tr_num')], ['time', T('tw_tr_time')], ['time_pattern', T('tw_tr_pat')], ['event', T('tw_tr_event')], ['webhook', T('tw_tr_webhook')]];
      const rows = tw.trigs.map((tr, i) => {
        const k = tr.trigger || tr.platform || 'state';
        let f = '';
        if (k === 'state') f = `${this._twEntBox(`tw_tr_ent_${i}`, tr.entity_id || '', T('tw_entity_ph'))}<input name="tw_tr_to_${i}" value="${esc(tr.to || '')}" placeholder="${esc(T('tw_ph_to'))}" aria-label="${esc(T('tw_ph_to'))}" class="twnum-in">`;
        else if (k === 'numeric_state') f = `${this._twEntBox(`tw_tr_ent_${i}`, tr.entity_id || '', T('tw_entity_ph'))}<input name="tw_tr_abv_${i}" type="number" step="any" value="${esc(tr.above ?? '')}" placeholder="${esc(T('tw_ph_above'))}" aria-label="${esc(T('tw_ph_above'))}" class="twnum-in"><input name="tw_tr_blw_${i}" type="number" step="any" value="${esc(tr.below ?? '')}" placeholder="${esc(T('tw_ph_below'))}" aria-label="${esc(T('tw_ph_below'))}" class="twnum-in">`;
        else if (k === 'time') f = `<input name="tw_tr_at_${i}" value="${esc(tr.at || '00:00:00')}" placeholder="00:00:00" class="twoff-in">`;
        else if (k === 'time_pattern') f = `<input name="tw_tr_min_${i}" value="${esc(tr.minutes || '/5')}" placeholder="/5" class="twnum-in">`;
        else if (k === 'event') f = `<input name="tw_tr_ev_${i}" value="${esc(tr.event_type || '')}" placeholder="event_type">`;
        else if (k === 'webhook') f = `<input name="tw_tr_wh_${i}" value="${esc(tr.webhook_id || '')}" placeholder="webhook_id">`;
        return `<div class="twrow twpair" data-key="tr${i}"><select name="tw_tr_k_${i}">${kinds.map(([v, l]) => `<option value="${v}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${f}<button class="chip" data-act="tw-trig-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`;
      }).join('');
      return `<div class="twq">${T('tw_rm_extra_trigs')}</div>${rows}<div class="twrow"><button class="chip" data-act="tw-trig-add"><ha-icon icon="mdi:plus"></ha-icon>${T('tw_rm_add_trig')}</button></div>`;
    },
    _twExtraAttrsHtml() {
      const tw = this._tsw;
      const rows = tw.attrs.map(([k, v], i) => `<div class="twrow twpair" data-key="ea${i}"><input name="tw_eak_${i}" value="${esc(k)}" placeholder="${esc(T('tw_custom_attr_k'))}" class="twnum-in"><input name="tw_eav_${i}" value="${esc(v)}" placeholder="${esc(T('tw_custom_attr_v'))}" spellcheck="false"><button class="chip" data-act="tw-attr-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`).join('');
      return `<div class="twq">${T('tw_custom_attrs')}</div>${rows}<div class="twrow"><button class="chip" data-act="tw-attr-add"><ha-icon icon="mdi:plus"></ha-icon>${T('tw_row_add')}</button></div>`;
    },
    _twUnitHtml() {
      const s = this._tsw.spec;
      return `<div class="twchips">${['min', 'h', 'd'].map((u) => `<button class="chip${s.unit === u ? ' on' : ''}" aria-pressed="${s.unit === u ? 'true' : 'false'}" data-act="tw-unit" data-v="${u}">${unitWords(u)}</button>`).join('')}</div>`;
    },
    _twUntilHtml() {
      const s = this._tsw.spec;
      const dirs = s.out === 'count' ? `<div class="twchips">${['until', 'since'].map((d) => `<button class="chip${s.dir === d ? ' on' : ''}" aria-pressed="${s.dir === d ? 'true' : 'false'}" data-act="tw-dir" data-v="${d}">${d === 'until' ? T('tw_dir_until') : T('tw_dir_since')}</button>`).join('')}</div>${this._twUnitHtml()}` : '';
      const cmp = s.out === 'count' ? `<details class="twmore" data-key="tw-until-cmp"${s.cmp ? ' open' : ''}><summary>${T('tw_q_cmp')}</summary>${this._twCmpHtml(true)}</details>` : '';
      const timeOnly = `<label class="twinl"><input type="checkbox" name="tw_time_only"${s.timeOnly ? ' checked' : ''}> ${T('tw_time_only')}</label>`;
      return `${this._twOutHtml()}${dirs}${this._twOffHtml(T('tw_off_date'))}${timeOnly}${cmp}<div class="hint">${T('tw_until_note')}</div>`;
    },
    _twScaleHtml() {
      const s = this._tsw.spec, sc = s.scale || { mul: 1, add: 0 };
      const presets = [['c_f', 1.8, 32, T('tw_sc_c_f')], ['f_c', 0.5556, -17.7778, T('tw_sc_f_c')], ['w_kw', 0.001, 0, T('tw_sc_w_kw')], ['kw_w', 1000, 0, T('tw_sc_kw_w')]];
      return `<div class="twchips"><button class="chip${s.scale ? '' : ' on'}" data-act="tw-scale" data-mul="1" data-add="0">${T('tw_sc_none')}</button>${presets.map(([k, m, a, l]) => `<button class="chip${s.scale && s.scale.mul === m && s.scale.add === a ? ' on' : ''}" data-act="tw-scale" data-mul="${m}" data-add="${a}" data-key="${k}">${l}</button>`).join('')}</div>
        <div class="twrow"><label class="twinl">× <input name="tw_mul" type="number" step="any" class="twnum-in" value="${esc(String(sc.mul))}" aria-label="${esc(T('tw_sc_mul'))}"></label><label class="twinl">+ <input name="tw_add" type="number" step="any" class="twnum-in" value="${esc(String(sc.add))}" aria-label="${esc(T('tw_sc_add'))}"></label></div>`;
    },
    _twBoundHtml(name, val, label) {
      const kind = typeof val === 'string' ? 'fixed' : (val && val.by === 'sun' ? 'sun' : 'entity');
      let ctrl = '';
      if (kind === 'fixed') ctrl = `<input type="time" name="${name}" value="${esc(val)}">`;
      else if (kind === 'sun') ctrl = `<select name="${name}_sun">${SUN_EVENTS.map((e) => `<option value="${e}"${val.event === e ? ' selected' : ''}>${esc(sunWords(e))}</option>`).join('')}</select>`;
      else ctrl = this._twEntBox(`${name}_ent`, val.id || '', 'input_datetime.start', label);
      return `<div class="twrow"><span class="twtag">${label}</span><select name="${name}_k" aria-label="${esc(label)}"><option value="fixed"${kind === 'fixed' ? ' selected' : ''}>${T('tw_bound_fixed')}</option><option value="entity"${kind === 'entity' ? ' selected' : ''}>${T('tw_bound_ent')}</option><option value="sun"${kind === 'sun' ? ' selected' : ''}>${T('tw_bound_sun')}</option></select>${ctrl}</div>`;
    },
    _twWindowHtml() {
      const s = this._tsw.spec, days = new Set(s.days || WEEK), months = new Set(s.months || []);
      const same = typeof s.from === 'string' && typeof s.to === 'string' && s.from === s.to;
      const over = typeof s.from === 'string' && typeof s.to === 'string' && s.from > s.to;
      const weHtml = s.weekend ? `<div class="twrow"><span class="twtag">${T('tw_weekend_lbl')}</span><label class="twinl">${T('tw_from')} <input type="time" name="tw_we_from" value="${esc(typeof s.weekend.from === 'string' ? s.weekend.from : '23:00')}"></label><label class="twinl">${T('tw_to')} <input type="time" name="tw_we_to" value="${esc(typeof s.weekend.to === 'string' ? s.weekend.to : '08:00')}"></label></div>` : '';
      const dayChips = s.weekend ? '' : `<div class="twchips">${WEEK.map((d) => `<button class="chip${days.has(d) ? ' on' : ''}" aria-pressed="${days.has(d) ? 'true' : 'false'}" data-act="tw-day" data-v="${d}">${dayWords(d)}</button>`).join('')}</div>`;
      const monthChips = `<details class="twmore" data-key="tw-months"${months.size ? ' open' : ''}><summary>${T('tw_months')}</summary><div class="twchips">${MONTHS.map(([m, l]) => `<button class="chip${months.has(m) ? ' on' : ''}" aria-pressed="${months.has(m) ? 'true' : 'false'}" data-act="tw-month" data-v="${m}">${l}</button>`).join('')}</div></details>`;
      return `${this._twBoundHtml('tw_from', s.from, T('tw_from'))}${this._twBoundHtml('tw_to', s.to, T('tw_to'))}
        <div class="twrow"><button class="chip${s.weekend ? ' on' : ''}" aria-pressed="${s.weekend ? 'true' : 'false'}" data-act="tw-weekend">${T('tw_weekend_diff')}</button></div>
        ${weHtml}${dayChips}${monthChips}
        ${same ? `<div class="hint txbadv" role="alert">${T('tw_window_same')}</div>` : over ? `<div class="hint">${T('tw_overnight')}</div>` : ''}`;
    },
    // entity picker slot: mounts Home Assistant's built-in ha-selector ({ entity: {} }) when available, with a plain input fallback
    _twEntBox(name, value, ph, aria) {
      const label = ph || T('tw_entity_ph');
      return `<span class="selbox twesel" data-key="es-${esc(name)}" data-tw-ent="${esc(name)}" data-val="${esc(value || '')}" data-ph="${esc(label)}"><input name="${esc(name)}" value="${esc(value || '')}" placeholder="${esc(label)}" aria-label="${esc(aria || label)}"></span>`;
    },
    // (0.37.0) a slot for one of Home Assistant's own selectors (its template editor, a picker of entities, labels,
    // areas, floors or states, its trigger and action editors), with what stands there until it's loaded
    _twSelBox(name, value, selector, label, fallback = '') {
      return `<span class="selbox twsel" data-key="sel-${esc(name)}" data-tw-sel="${esc(name)}" data-sel="${esc(JSON.stringify(selector))}" data-val="${esc(JSON.stringify(value === undefined ? null : value))}" data-ph="${esc(label || '')}">${fallback}</span>`;
    },
    _twMountSelectors() {
      const tw = this._tsw, m = this._$.page;
      if (!tw || !m.querySelector('.twdlg')) return;
      // (the pickers are drawn as Home Assistant's once it has them: asked for once, then drawn again)
      if (!customElements.get('ha-selector') && !tw._selAsked) {
        tw._selAsked = true;
        this._ensureSelector().then((ok) => { if (ok && this._tsw === tw) this._twDraw(); });
      }
      if (!m.querySelector('.twdlg .selbox.twesel[data-tw-ent], .twdlg .selbox.twsel[data-tw-sel]')) return;
      const sync = () => {
        if (this._tsw !== tw || !m.querySelector('.twdlg')) return;
        m.querySelectorAll('.twdlg .selbox.twsel[data-tw-sel]').forEach((box) => {
          const json = box.dataset.sel, valJson = box.dataset.val, selector = JSON.parse(json);
          const text = !!(selector.template || selector.state || (selector.entity && !selector.entity.multiple));
          let sel = box.firstElementChild && box.firstElementChild.tagName === 'HA-SELECTOR' ? box.firstElementChild : null;
          if (!sel) {
            sel = document.createElement('ha-selector');
            sel.hass = this._hass;
            sel.selector = selector;
            if (box.dataset.ph) sel.label = box.dataset.ph;
            sel.required = false;
            // (a copy is handed over: Home Assistant's editors write into what they're given)
            const v0 = JSON.parse(valJson);
            if (v0 !== null && v0 !== '') sel.value = v0;
            // nothing it says before it's touched is an answer (its editors fill in defaults as they open)
            const touched = () => { box._fbTouched = true; };
            box.addEventListener('pointerdown', touched, true);
            box.addEventListener('keydown', touched, true);
            sel.addEventListener('value-changed', (e) => {
              e.stopPropagation();
              if (!box._fbTouched) return;
              const raw = e.detail ? e.detail.value : undefined;
              const v = text ? (typeof raw === 'string' ? raw : '') : (raw === undefined ? null : JSON.parse(JSON.stringify(raw)));
              box._fbSaid = JSON.stringify(v);
              sel.value = raw;
              this._twChange({ name: box.dataset.twSel, value: v });
            });
            box.innerHTML = '';
            box.appendChild(sel);
            box._selJson = json;
            box._fbSaid = valJson;
          } else {
            sel.hass = this._hass;
            if (box._selJson !== json) { sel.selector = selector; box._selJson = json; }
            // set from outside (a fix, a snippet, another row): not while it's being typed in
            if (valJson !== box._fbSaid && !box.matches(':focus-within')) { const v = JSON.parse(valJson); sel.value = v === null || v === '' ? undefined : v; box._fbSaid = valJson; }
          }
        });
        m.querySelectorAll('.twdlg .selbox.twesel[data-tw-ent]').forEach((box) => {
          const val = box.dataset.val || '', ph = box.dataset.ph || T('tw_entity_ph');
          let sel = box.firstElementChild && box.firstElementChild.tagName === 'HA-SELECTOR' ? box.firstElementChild : null;
          if (!sel) {
            sel = document.createElement('ha-selector');
            sel.hass = this._hass;
            sel.selector = { entity: {} };
            sel.label = ph;
            sel.required = false;
            if (val) sel.value = val;
            sel.addEventListener('value-changed', (e) => {
              e.stopPropagation();
              const next = (e.detail && typeof e.detail.value === 'string') ? e.detail.value : '';
              sel.value = next || undefined;
              this._twChange({ name: box.dataset.twEnt, value: next });
            });
            box.innerHTML = '';
            box.appendChild(sel);
          } else {
            sel.hass = this._hass;
            const cur = sel.value || '';
            if (cur !== val) sel.value = val || undefined;
          }
        });
      };
      if (customElements.get('ha-selector')) { sync(); return; }
      if (tw._selLoading) return;
      tw._selLoading = true;
      this._ensureSelector().then((ok) => { tw._selLoading = false; if (ok) sync(); });
    },
    _twCondRowHtml(r, i, pfx = '') {
      const k = r.kind || 'state', key = pfx ? `${pfx}_${i}` : String(i);
      const kinds = [['state', T('tw_ck_state')], ['num', T('tw_ck_num')], ['attr', T('tw_ck_attr')], ['cmp2', T('tw_ck_cmp2')], ['window', T('tw_ck_window')]];
      if (k === 'group') {
        const sub = (r.items || []).map((x, j) => this._twCondRowHtml(x, j, `g${i}`)).join('');
        return `<div class="twgrp" data-key="cg${i}"><div class="twrow"><span class="twtag">${T('tw_ck_group')}</span><select name="tw_cgop_${i}"><option value="and"${r.op !== 'or' ? ' selected' : ''}>${T('tw_op_and')}</option><option value="or"${r.op === 'or' ? ' selected' : ''}>${T('tw_op_or')}</option></select><button class="chip" data-act="tw-crow-add" data-g="${i}"><ha-icon icon="mdi:plus"></ha-icon>${T('tw_row_add')}</button><button class="chip" data-act="tw-crow-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>${sub}</div>`;
      }
      const kSel = `<select name="tw_ck_${key}">${kinds.map(([v, l]) => `<option value="${v}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      let body = '';
      if (k === 'state') {
        body = `${this._twEntBox(`tw_cid_${key}`, r.id || '', T('tw_entity_ph'))}<select name="tw_cnot_${key}"><option value=""${!r.not ? ' selected' : ''}>${T('tw_is')}</option><option value="1"${r.not ? ' selected' : ''}>${T('tw_is_not')}</option></select>${r.id && customElements.get('ha-selector') ? this._twSelBox(`tw_cst_${key}`, r.state || '', { state: { entity_id: r.id } }, T('tw_w_state')) : `<input name="tw_cst_${key}" value="${esc(r.state || '')}" placeholder="on" aria-label="${esc(T('tw_w_state'))}" class="twnum-in">`}`;
      } else if (k === 'num') {
        body = `${this._twEntBox(`tw_cid_${key}`, r.id || '', T('tw_entity_ph'))}<select name="tw_cop_${key}">${OP_LIST.map((o) => `<option value="${o}"${(r.op || 'gt') === o ? ' selected' : ''}>${opWords(o)}</option>`).join('')}</select><input name="tw_cval_${key}" type="number" step="any" value="${esc(String(r.value ?? ''))}" placeholder="0" class="twnum-in">`;
      } else if (k === 'attr') {
        body = `${this._twEntBox(`tw_cid_${key}`, r.id || '', T('tw_entity_ph'))}<input name="tw_cat_${key}" value="${esc(r.attr || '')}" placeholder="${esc(T('tw_ph_attr'))}" aria-label="${esc(T('tw_ph_attr'))}" class="twnum-in"><select name="tw_cnot_${key}"><option value=""${!r.not ? ' selected' : ''}>${T('tw_is')}</option><option value="1"${r.not ? ' selected' : ''}>${T('tw_is_not')}</option></select><input name="tw_cval_${key}" value="${esc(String(r.value ?? ''))}" placeholder="${esc(T('tw_ph_val'))}" aria-label="${esc(T('tw_ph_val'))}" class="twnum-in">`;
      } else if (k === 'cmp2') {
        body = `${this._twEntBox(`tw_ca_${key}`, r.a || '', T('tw_slot_a'))}<select name="tw_cop_${key}">${OP_LIST.map((o) => `<option value="${o}"${(r.op || 'gt') === o ? ' selected' : ''}>${opWords(o)}</option>`).join('')}</select>${this._twEntBox(`tw_cb_${key}`, r.b || '', T('tw_slot_b'))}`;
      } else if (k === 'window') {
        body = `<input type="time" name="tw_cf_${key}" value="${esc(r.from || '22:00')}"><span>${T('tw_to')}</span><input type="time" name="tw_ct_${key}" value="${esc(r.to || '06:00')}">`;
      }
      const delAttr = pfx ? `data-g="${pfx.slice(1)}" data-i="${i}"` : `data-i="${i}"`;
      return `<div class="twrow twpair" data-key="c${key}">${kSel}${body}<button class="chip" data-act="tw-crow-del" ${delAttr} aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`;
    },
    _twLogicHtml() {
      const tw = this._tsw, s = tw.spec;
      const rows = tw.crows.map((r, i) => this._twCondRowHtml(r, i)).join('');
      return `<div class="twchips">${['and', 'or'].map((o) => `<button class="chip${s.op === o ? ' on' : ''}" aria-pressed="${s.op === o ? 'true' : 'false'}" data-act="tw-op" data-v="${o}">${o === 'and' ? T('tw_op_and') : T('tw_op_or')}</button>`).join('')}</div>${rows}
        <div class="twrow"><button class="chip" data-act="tw-crow-add"><ha-icon icon="mdi:plus"></ha-icon>${T('tw_row_add')}</button><button class="chip" data-act="tw-grp-add"><ha-icon icon="mdi:code-parentheses"></ha-icon>${T('tw_add_group')}</button></div>`;
    },
    _twMessageHtml() {
      const tw = this._tsw;
      const rows = tw.mrows.map((p, i) => (p.kind === 'text'
        ? `<div class="twrow twpair" data-key="m${i}"><span class="twtag">${T('tw_m_text')}</span><input name="tw_mt_${i}" value="${esc(p.text)}" aria-label="${esc(T('tw_m_text'))}"><button class="chip" data-act="tw-mrow-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`
        : `<div class="twrow twpair" data-key="m${i}"><span class="twtag">${T('tw_m_value')}</span>${this._twEntBox(`tw_mid_${i}`, p.id, T('tw_entity_ph'))}<input name="tw_mat_${i}" value="${esc(p.attr || '')}" placeholder="${esc(T('tw_its_state'))}" aria-label="${esc(T('tw_read'))}" class="twnum-in"><button class="chip" data-act="tw-mrow-del" data-i="${i}" aria-label="${esc(T('tw_row_del'))}"><ha-icon icon="mdi:close"></ha-icon></button></div>`)).join('');
      return `${rows}<div class="twrow"><button class="chip" data-act="tw-mrow-add" data-v="text"><ha-icon icon="mdi:format-text"></ha-icon>${T('tw_add_text')}</button><button class="chip" data-act="tw-mrow-add" data-v="value"><ha-icon icon="mdi:variable"></ha-icon>${T('tw_add_value')}</button></div>`;
    },
    _twCombineHtml() {
      const s = this._tsw.spec;
      const two = s.src.by === 'entities' && s.src.ids.length === 2;
      const list = two ? [...NUM_COMBINE, 'diff'] : NUM_COMBINE;
      let mathHtml = '';
      if (two && s.combine === 'diff') {
        const op = s.mathOp || 'sub';
        mathHtml = `<div class="twrow"><span class="hint">${T('tw_slot_a')}: <b>${esc(this._nameOf(s.src.ids[0]))}</b> · ${T('tw_slot_b')}: <b>${esc(this._nameOf(s.src.ids[1]))}</b></span><button class="chip" data-act="tw-swap">${T('tw_swap_ab')}</button></div>
          <div class="twchips">${MATH_OPS.map((m) => `<button class="chip${op === m ? ' on' : ''}" aria-pressed="${op === m ? 'true' : 'false'}" data-act="tw-math" data-v="${m}">${mathWords(m)}</button>`).join('')}</div>`;
      }
      const scaleHtml = `<details class="twmore" data-key="tw-scale"${s.scale ? ' open' : ''}><summary>${T('tw_q_scale')}</summary>${this._twScaleHtml()}</details>`;
      return `<div class="twchips">${list.map((c) => `<button class="chip${s.combine === c ? ' on' : ''}" aria-pressed="${s.combine === c ? 'true' : 'false'}" data-act="tw-combine" data-c="${c}">${combineWords(c)}</button>`).join('')}</div>${mathHtml}${scaleHtml}`;
    },
    _twCmpHtml(optional = false) {
      const s = this._tsw.spec, c = s.cmp || { op: 'gt', value: '' }, on = !!s.cmp;
      const off = optional || this._tsw.goal === 'count' ? `<button class="chip${on ? '' : ' on'}" data-act="tw-cmp-off">${T('tw_cmp_none')}</button>` : '';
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
      const targets = this._ents.filter((e) => /^(automation|script)\./.test(e.entity_id))
        .map((e) => ({ id: e.entity_id, name: this._nameOf(e.entity_id), mine: mine.has(e.entity_id), script: e.entity_id.startsWith('script.') }))
        .sort((a, b) => (b.mine - a.mine) || (a.script - b.script) || a.name.localeCompare(b.name));
      const isScript = tw.auto && tw.auto.startsWith('script.');
      const bool = this._twMade().type === 'bool';
      const as = [
        ...(bool ? [['condition', T('tw_as_condition'), T('tw_as_condition_d')], ...(isScript ? [] : [['trigger', T('tw_as_trigger'), T('tw_as_trigger_d')]]), ['wait', T('tw_as_wait'), T('tw_as_wait_d')]] : []),
        ['variable', T('tw_as_variable'), T('tw_as_variable_d')],
        ['replace', T('tw_as_replace'), T('tw_as_replace_d')],
      ];
      const as0 = as.some((x) => x[0] === tw.as) ? tw.as : as[0][0];
      let extra = '';
      if (as0 === 'variable') extra = `<label class="twform">${T('tw_var_name')}<input name="tw_var" value="${esc(tw.varName)}" placeholder="${esc(slugify(tw.name || this._twNameGuess()) || 'value')}"></label><div class="hint">${T('tw_var_note')}</div>`;
      else if (as0 === 'replace') {
        const fields = tw.autoCfg ? tplFields(tw.autoCfg) : [];
        extra = !tw.auto || tw.autoErr ? '' : !tw.autoCfg ? `<div class="muted">${T('tx_reading')}</div>` : fields.length
          ? `<label class="twform">${T('tw_replace_which')}<select name="tw_place"><option value="">${T('tw_pick')}</option>${fields.map((f, i) => `<option value="${i}"${tw.place === i ? ' selected' : ''}>${esc(f.place)}: ${esc(f.template.length > 60 ? f.template.slice(0, 57) + '…' : f.template)}</option>`).join('')}</select></label>`
          : `<div class="muted">${T('tw_replace_none')}</div>`;
      } else extra = `<label class="twform">${T('tw_alias')}<input name="tw_name" value="${esc(tw.name)}" placeholder="${esc(this._twNameGuess())}"></label>`;
      return `<select name="tw_auto" aria-label="${esc(T('tw_q_auto'))}"><option value="">${T('tw_pick')}</option>${targets.map((a) => `<option value="${esc(a.id)}"${tw.auto === a.id ? ' selected' : ''}>${a.script ? '[Script] ' : ''}${esc(a.name)}${a.mine ? ' ★' : ''}</option>`).join('')}</select>
        <div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_as'))}">${as.map(([v, l, d]) => `<button class="twchoice${as0 === v ? ' on' : ''}" role="radio" aria-checked="${as0 === v ? 'true' : 'false'}" data-act="tw-as" data-v="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>${extra}`;
    },

    _twExtraFieldHtml(ek) {
      const tw = this._tsw, ex = tw.extra || {}, cur = ex[ek];
      if (ek === 'code_format') {
        const cf = cur || 'number';
        return `<label>${extraWords(ek)}<select name="tw_ex_code_format"><option value="number"${cf === 'number' ? ' selected' : ''}>${T('tw_cf_number')}</option><option value="text"${cf === 'text' ? ' selected' : ''}>${T('tw_cf_text')}</option><option value="no_code"${cf === 'no_code' ? ' selected' : ''}>${T('tw_cf_none')}</option></select></label>`;
      }
      if (ek === 'code_arm_required' || ek === 'verify_ssl') {
        const checked = cur === undefined ? true : (cur === true || cur === 'true');
        return `<label class="twinl"><input type="checkbox" name="tw_ex_${ek}"${checked ? ' checked' : ''}> ${extraWords(ek)}</label>`;
      }
      if (ek === 'temperature_unit') {
        const tu = cur || '';
        return `<label>${extraWords(ek)}<select name="tw_ex_temperature_unit"><option value=""${!tu ? ' selected' : ''}>${T('tw_dc_none')}</option><option value="°C"${tu === '°C' ? ' selected' : ''}>°C</option><option value="°F"${tu === '°F' ? ' selected' : ''}>°F</option></select></label>`;
      }
      const ph = ek === 'fan_speeds' ? 'low, medium, high' : ek === 'event_types' ? "{{ ['single', 'double'] }}" : '';
      return `<label>${extraWords(ek)}<input name="tw_ex_${ek}" value="${esc(cur || '')}" placeholder="${esc(ph)}" spellcheck="false"></label>`;
    },
    _twResultHtml() {
      const tw = this._tsw, made = this._twMade(), type = made ? made.type : 'number';
      const unit = this._twUnit(), isYaml = this._twIsYaml(made);
      const name = `<label>${T('tw_name')}<input name="tw_name" value="${esc(tw.name)}" placeholder="${esc(this._twNameGuess())}"></label>`;
      const guidedTrig = !!(made && made.yaml && tw.mode === 'guided');
      const kinds = made ? tplKindsFor(type) : [];
      const kind = this._twKind();
      const kindHtml = !guidedTrig && kinds.length > 1
        ? `<div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_q_kind'))}">${kinds.map((k) => `<button class="twchoice${kind === k ? ' on' : ''}" role="radio" aria-checked="${kind === k ? 'true' : 'false'}" data-act="tw-kind" data-v="${k}"><b>${kindWords(k)[0]}</b><small>${kindWords(k)[1]}</small></button>`).join('')}</div>` : '';
      const otherHtml = !guidedTrig
        ? `<details class="twmore" data-key="tw-other"${TPL_OTHER_KINDS.includes(kind) ? ' open' : ''}><summary>${T('tw_other_kinds_h')}</summary><div class="twchoices" role="radiogroup" aria-label="${esc(T('tw_other_kinds_h'))}">${TPL_OTHER_KINDS.map((k) => `<button class="twchoice${kind === k ? ' on' : ''}" role="radio" aria-checked="${kind === k ? 'true' : 'false'}" data-act="tw-kind" data-v="${k}"><b>${kindWords(k)[0]}</b><small>${kindWords(k)[1]}</small></button>`).join('')}</div></details>` : '';
      const K = TPL_KINDS[kind] || { acts: [] };
      const acts = !guidedTrig ? K.acts.map((k) => this._twActHtml(k, kind)).join('') : '';
      const extras = !guidedTrig ? (K.extras || []).map((ek) => this._twExtraFieldHtml(ek)).join('') : '';
      const dcs = kind === 'event' ? DC_EVENT : type === 'bool' ? DC_BINARY : DC_SENSOR;
      const showDc = (['sensor', 'binary_sensor'].includes(kind) && !['text', 'timestamp', 'action'].includes(type)) || kind === 'event';
      const num = kind === 'number' ? `<div class="twrow"><label class="twinl">${T('tw_n_min')} <input name="tw_nmin" type="number" step="any" class="twnum-in" value="${esc(String(tw.nmin))}" placeholder="0"></label><label class="twinl">${T('tw_n_max')} <input name="tw_nmax" type="number" step="any" class="twnum-in" value="${esc(String(tw.nmax))}" placeholder="100"></label><label class="twinl">${T('tw_n_step')} <input name="tw_nstep" type="number" step="any" class="twnum-in" value="${esc(String(tw.nstep))}" placeholder="1"></label></div>` : '';
      const scSel = type === 'number' && kind === 'sensor'
        ? `<label>${T('tw_sc_label')}<select name="tw_sc"><option value=""${!tw.sc ? ' selected' : ''}>${T('tw_sc_none_opt')}</option><option value="measurement"${tw.sc === 'measurement' ? ' selected' : ''}>${T('tw_measurement')}</option><option value="total"${tw.sc === 'total' ? ' selected' : ''}>${T('tw_sc_total')}</option><option value="total_increasing"${tw.sc === 'total_increasing' ? ' selected' : ''}>${T('tw_sc_total_inc')}</option></select></label>` : '';
      const bsTiming = kind === 'binary_sensor'
        ? `<details class="twmore" data-key="tw-bs-timing"${tw.delayOn || tw.delayOff || (made && made.yaml && tw.autoOff) ? ' open' : ''}><summary>${T('tw_bs_timing_h')}</summary><div class="twform"><label>${T('tw_delay_on')}<input name="tw_delay_on" value="${esc(tw.delayOn)}" placeholder="${esc(T('tw_delay_ph'))}" spellcheck="false"></label><label>${T('tw_delay_off')}<input name="tw_delay_off" value="${esc(tw.delayOff)}" placeholder="${esc(T('tw_delay_ph'))}" spellcheck="false"></label>${made && made.yaml ? `<label>${T('tw_auto_off')}<input name="tw_auto_off" value="${esc(tw.autoOff)}" placeholder="${esc(T('tw_delay_ph'))}" spellcheck="false"></label>` : ''}</div></details>` : '';
      const yamlToggle = !(made && made.yaml) && !tw.entryId && !tw.yamlEdit
        ? `<label class="twinl"><input type="checkbox" name="tw_use_yaml"${tw.useYaml ? ' checked' : ''}> ${T('tw_use_yaml')}</label>` : '';
      const yamlFields = isYaml
        ? `${tw.mode === 'guided' ? `<label>${T('tw_custom_icon')}<input name="tw_icon" value="${esc(tw.icon)}" placeholder="mdi:home or {{ ... }}" spellcheck="false"></label>${!guidedTrig ? this._twExtraAttrsHtml() : ''}` : ''}
          ${tw.yamlEdit ? `<div class="hint">${T('tw_yaml_edit_note', { uid: esc(tw.uid) })}</div>` : `<div class="hint">${T('tw_yaml_only')}</div><ol class="twyamlsteps"><li>${T('tw_yaml_1')}</li><li>${T('tw_yaml_2')}</li><li>${T('tw_yaml_3')}</li></ol>`}`
        : `${tw.mode === 'guided' ? `<details class="twmore" data-key="tw-avail"${tw.availOverride ? ' open' : ''}><summary>${T('tw_icon_avail_h')}</summary><div class="twform"><label>${T('tw_custom_avail')}<input name="tw_avail_ov" value="${esc(tw.availOverride)}" placeholder="{{ has_value('sensor.example') }}" spellcheck="false"></label><div class="hint">${T('tw_icon_yaml_note')}</div></div></details>` : ''}
          <div class="hint">${type === 'timestamp' ? T('tw_makes_time') : kind === 'binary_sensor' ? T('tw_makes_binary') : kind === 'sensor' ? T('tw_makes_sensor') : T('tw_makes_control')}</div>`;
      return `<div class="twform">${kindHtml}${otherHtml}${name}${this._twFnHtml()}
        ${type === 'number' && !TPL_OTHER_KINDS.includes(kind) ? `<label>${T('tw_unit')}<input name="tw_unit" value="${esc(tw.unit)}" placeholder="${esc(unit)}"></label>` : ''}
        ${showDc ? `<label>${T('tw_dc')}<select name="tw_devcls">${dcs.map((d) => `<option value="${d}"${tw.dc === d ? ' selected' : ''}>${d ? esc(pretty(d)) : T('tw_dc_none')}</option>`).join('')}</select></label>` : ''}
        ${scSel}${num}${bsTiming}${extras}${acts ? `<div class="twq">${T('tw_q_acts')}</div>${acts}` : ''}${yamlToggle}${yamlFields}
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
      // (0.37.0) Home Assistant's own action editor: several steps, conditions, anything it has
      if (a.raw && customElements.get('ha-selector')) {
        return `<div class="twact" data-key="act-${k}"><div class="twrow"><span class="twtag">${actWords(k)}</span><button class="chip" data-act="tw-act-clear" data-v="${k}">${T('tw_a_simple')}</button></div>${this._twSelBox(`tw_araw_${k}`, a.raw, { action: {} }, '')}</div>`;
      }
      if (a.raw) return `<div class="twrow twpair" data-key="act-${k}"><span class="twtag">${actWords(k)}</span><span class="muted">${T('tw_a_kept')}</span><button class="chip" data-act="tw-act-clear" data-v="${k}">${T('tw_change')}</button></div>`;
      const dom = (a.id || '').split('.')[0], svcs = dom ? Object.keys((this._hass.services || {})[dom] || {}).sort() : [];
      const opt = TPL_KINDS[kind].need !== undefined && TPL_KINDS[kind].acts.indexOf(k) >= TPL_KINDS[kind].need;
      return `<div class="twrow twpair" data-key="act-${k}"><span class="twtag">${actWords(k)}${opt ? ` <small>${T('tw_optional')}</small>` : ''}</span>${this._twEntBox(`tw_aid_${k}`, a.id || '', T('tw_entity_ph'), actWords(k))}<select name="tw_asvc_${k}" aria-label="${esc(T('tw_a_service'))}"><option value="">${T('tw_a_service')}</option>${svcs.map((x) => `<option value="${esc(x)}"${a.service === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>${customElements.get('ha-selector') ? `<button class="chip" data-act="tw-act-steps" data-v="${k}" title="${esc(T('tw_a_steps_t'))}">${T('tw_a_steps')}</button>` : ''}</div>`;
    },
    // the helper's kind: the one chosen, if a template of this type (or an Other kind) can be it
    _twKind() {
      const tw = this._tsw, made = this._twMade();
      if (!made) return null;
      if (made.yaml && tw.mode === 'guided') return made.outKind === 'binary_sensor' ? 'binary_sensor' : 'sensor';
      if (tw.kind && TPL_OTHER_KINDS.includes(tw.kind)) return tw.kind;
      const kinds = tplKindsFor(made.type);
      return kinds.includes(tw.kind) ? tw.kind : kinds[0];
    },
    // the helper as Home Assistant's flow and YAML take it
    _twHelper(made = this._twMade()) {
      const tw = this._tsw;
      if (!made) return null;
      const kind = this._twKind() || (made.yaml ? made.outKind : 'sensor');
      const acts = {};
      const actArg = {
        set_value: 'value', select_option: 'option', set_cover_position: 'position', set_level: 'brightness',
        disarm: 'code', arm_away: 'code', arm_home: 'code', arm_night: 'code', arm_vacation: 'code', arm_custom_bypass: 'code',
        set_fan_speed: 'fan_speed',
      };
      (TPL_KINDS[kind] ? TPL_KINDS[kind].acts : []).forEach((k) => {
        const a = tw.acts[k];
        if (a && a.raw) acts[k] = a.raw;
        else if (a) {
          let arg = actArg[k] || false;
          if (arg === 'code' && !(String(a.id || '').startsWith('alarm_control_panel.') || String(a.service || '').startsWith('alarm_'))) arg = false;
          const l = tplAction(a.id, a.service, arg);
          if (l) acts[k] = l;
        }
      });
      const icon = tw.mode === 'custom' ? tw.customIcon : tw.icon;
      const avail = kind === 'button' ? '' : (tw.mode === 'custom' ? tw.customAvail : tw.availOverride);
      return tplHelper(made, {
        kind,
        name: tw.name.trim() || this._twNameGuess(),
        unit: tw.unit.trim() || (made.type === 'number' ? this._twUnit() : ''),
        dc: tw.dc,
        sc: tw.sc,
        icon,
        avail,
        delayOn: tw.delayOn,
        delayOff: tw.delayOff,
        autoOff: tw.autoOff,
        extra: tw.extra,
        attrs: tw.attrs.filter((x) => x[0] && x[1]),
        acts,
        min: tw.nmin,
        max: tw.nmax,
        step: tw.nstep,
        uid: tw.uid,
      });
    },
    // the unit its members have, when they agree and the calculation preserves that unit
    _twUnit() {
      const s = this._tsw && this._tsw.spec;
      if (!s) return '';
      if (s.combine === 'diff' && s.mathOp === 'pct' && !s.scale) return '%';
      if (s.scale || s.attr || (s.src && (s.src.attr || s.src.path || s.src.json))) return '';
      const keepsUnit = ['sum', 'average', 'median', 'min', 'max', 'value'].includes(s.combine)
        || (s.combine === 'diff' && (!s.mathOp || ['sub', 'abs_diff', 'add'].includes(s.mathOp)))
        || (s.combine === 'remember' && ['daily_min', 'daily_max'].includes(s.mode));
      if (!keepsUnit) return '';
      const us = new Set((this._tsw.members || []).map((id) => this._hass.states[id] && this._hass.states[id].attributes.unit_of_measurement).filter(Boolean));
      return us.size === 1 ? [...us][0] : '';
    },
    _twNameGuess() {
      const tw = this._tsw, s = tw.spec;
      if (!s) return T('tw_name_ph');
      const src = s.src;
      const what = src.by === 'entity' ? this._nameOf(src.id)
        : src.by === 'label' ? ((this._labelMap.get(src.id || (src.ids && src.ids[0])) || {}).name || src.id || (src.ids || []).join(', '))
          : src.by === 'area' ? ((this._areaMap.get(src.id || (src.ids && src.ids[0])) || {}).name || src.id || (src.ids || []).join(', '))
            : src.by === 'floor' ? ((this._floorMap.get(src.id || (src.ids && src.ids[0])) || {}).name || src.id || (src.ids || []).join(', '))
              : src.by === 'domain' ? (src.domains ? src.domains.map(kindName).join(', ') : kindName(src.domain)) : src.by === 'group' ? this._nameOf(src.id || (src.ids && src.ids[0])) : T('tw_picked');
      return nameGuess(tw.goal, what || '', (s.state || []).join('/'), s) || T('tw_name_ph');
    },
};
