import { OFFSET_MAX, P, SUN_OFFSET_MAX, T, TPL_CATALOG, TPL_KINDS, TPL_OTHER_KINDS, btn, page, dialogFoot, errText, esc, norm, seg, slugify, tplAction, tplActionRead, tplCleanSpec, tplCleanTrigger, tplCompile, tplDecompile, tplDurStr, tplFields, tplFix, tplGoalOf, tplHelper, tplKindsFor, tplOffsetText, tplPut, tplReadOffset, tplSetOf, tplTraps } from '../lib/index.js';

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
// (0.37.0) the goals under what they give, so fourteen read as four short lists
const GOAL_GROUPS = [['bool', ['yesno', 'above', 'window', 'logic']], ['number', ['count', 'number', 'value']], ['text', ['names', 'words', 'message']], ['time', ['since', 'until', 'sun', 'remember']]];
const groupWords = (g) => ({ bool: T('tw_gg_bool'), number: T('tw_gg_number'), text: T('tw_gg_text'), time: T('tw_gg_time') }[g]);
// (0.37.0) a goal Home Assistant has a helper made for: what it is, and its setup's name
const BETTER = { group: 'group', min_max: 'min_max', threshold: 'threshold' };
const SUN_EVENTS = ['next_rising', 'next_setting', 'next_dawn', 'next_dusk', 'next_noon', 'next_midnight'];
const WEEK = [0, 1, 2, 3, 4, 5, 6];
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
const COMMON_STATES = { binary_sensor: ['on', 'off'], input_boolean: ['on', 'off'], automation: ['on', 'off'], alarm_control_panel: ['disarmed', 'armed_home', 'armed_away', 'triggered'], vacuum: ['cleaning', 'docked', 'returning'], sun: ['above_horizon', 'below_horizon'], cover: ['open', 'closed', 'opening', 'closing'], lock: ['locked', 'unlocked'], person: ['home', 'not_home'], device_tracker: ['home', 'not_home'], light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], media_player: ['playing', 'paused', 'idle', 'off'], climate: ['heat', 'cool', 'off'] };
const isNum = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(+v);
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
// the service an action most likely calls, by what the entity offers
const SVC_GUESS = {
  turn_on: ['turn_on', 'open_cover', 'lock'], turn_off: ['turn_off', 'close_cover', 'unlock'],
  lock: ['lock', 'turn_on'], unlock: ['unlock', 'turn_off'],
  open_cover: ['open_cover', 'turn_on'], close_cover: ['close_cover', 'turn_off'], stop_cover: ['stop_cover'],
  set_value: ['set_value'], set_level: ['turn_on'], set_cover_position: ['set_cover_position'],
  select_option: ['select_option'], press: ['press', 'turn_on'],
  disarm: ['alarm_disarm', 'turn_off', 'turn_on'], arm_away: ['alarm_arm_away', 'turn_on'],
  arm_home: ['alarm_arm_home', 'turn_on'], arm_night: ['alarm_arm_night', 'turn_on'],
  arm_vacation: ['alarm_arm_vacation', 'turn_on'], arm_custom_bypass: ['alarm_arm_custom_bypass', 'turn_on'],
  trigger: ['alarm_trigger', 'turn_on'],
  start: ['start', 'turn_on'], stop: ['stop', 'turn_off'], pause: ['pause'],
  return_to_base: ['return_to_base', 'turn_off'], clean_spot: ['clean_spot', 'turn_on'],
  locate: ['locate', 'turn_on'], set_fan_speed: ['set_fan_speed'],
};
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
const typeWords = (t) => ({ number: T('tw_type_number'), bool: T('tw_type_bool'), text: T('tw_type_text'), timestamp: T('tw_type_time'), action: T('tw_k_button') }[t]);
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
// normalize condition rows for the upgraded logic builder
const toCrow = (c) => {
  if (Array.isArray(c)) return { kind: 'state', id: c[0] || '', state: c[1] || 'on', not: false };
  if (c && c.kind === 'group') return { kind: 'group', op: c.op === 'or' ? 'or' : 'and', items: (c.items || []).map(toCrow) };
  return Object.assign({ kind: 'state' }, c);
};
const badWindow = (s) => s.combine === 'window' && (
  (typeof s.from === 'string' && typeof s.to === 'string' && s.from === s.to)
  || (s.from && typeof s.from === 'object' && s.from.by === 'entity' && !s.from.id)
  || (s.to && typeof s.to === 'object' && s.to.by === 'entity' && !s.to.id)
);
const fromCrow = (c) => {
  if (!c) return null;
  if (c.kind === 'group') return { kind: 'group', op: c.op === 'or' ? 'or' : 'and', items: (c.items || []).map(fromCrow).filter(Boolean) };
  if (c.kind === 'state') {
    const id = String(c.id || '').trim(), st = String(c.state || '').trim();
    if (!id || !st) return null;
    return c.not ? { kind: 'state', id, state: st, not: true } : [id, st];
  }
  return c;
};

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

    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._tsw = null; this._twHeld = null; },
        actions: {
          // (0.37.0) asked for with no goal while an unsaved one is kept: that one, with Start over
          'tw-open': (el) => { if (this._ver) return; if (!el.dataset.kind && this._twHeld) this._showPage({ page: 'studio', parts: [] }); else this._twOpen({ goal: el.dataset.kind || null }); },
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
          // (0.37.0) Custom Jinja: a trap's fix; an action as Home Assistant's own steps; the helper made for this goal
          'tw-fix': (el) => { this._twFix(el); },
          'tw-fix-a': (el) => { this._twFix(el); },
          'tw-act-steps': (el) => { this._twAct2('act-steps', el); },
          'tw-better': (el) => { window.open('/config/helpers/add?domain=' + encodeURIComponent(el.dataset.v), '_blank', 'noopener'); },
          'tw-from-box': () => { if (this._sel) this._twFromBox(this._sel); },
          // (0.37.0) from the sandbox back to the template being made
          'tw-back': () => { this._closeDrawer(); this._showPage({ page: 'studio', parts: [] }); },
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
        this._toast(T('tw_restored'), [{ text: T('tw_start_over'), fn: () => this._twOpen({}) }]);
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
      return { cfg: raw, cfgId, dom, isScript };
    },

    // a template helper (UI or YAML, guided or custom): reopened in Template Studio without losing its unique_id
    async _twFromHelper(n, customOvr = null) {
      const res = await this._ws({ type: 'functions_board/sources', entity_ids: [n.key], include_templates: true }, { optional: 'an entity that isn\'t a template helper has no templates to give', fallback: null });
      const info = res && res.sources && res.sources[n.key];
      const t = (info && info.templates) || {};
      const rule = (info && info.rule && info.rule.kind === 'template' && info.rule) || {};
      const state = customOvr && customOvr.state !== undefined ? customOvr.state : (t.state || rule.state || '');
      const avail = customOvr && customOvr.avail !== undefined ? customOvr.avail : (t.availability || rule.availability || '');
      const st = this._hass.states[n.key], a = (st && st.attributes) || {}, e = this._entMap.get(n.key);
      const kind = n.key.split('.')[0];
      const entryId = (e && e.config_entry_id) || t.entry_id || null;
      const isYaml = !entryId && (!!Object.keys(t).length || !!rule.state);
      if (!state && !t.action_only && !isYaml && !customOvr) return false;
      let spec = null;
      if (!customOvr && state && !t.triggered) {
        const bld = this._bldEntry && this._bldEntry(n.key);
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
      const form = entryId ? await this._w.flowRead(entryId, { optional: 'a helper whose form can\'t be read opens without its actions', fallback: null }) : null;
      if (form) more.on = form.values;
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
      const base = { key: n.key, entryId, kind, name: a.friendly_name || n.name, unit: a.unit_of_measurement || '', dc: a.device_class || '', sc: a.state_class || '' };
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
      m.innerHTML = page({ help: 'template-studio', cls: 'twdlg', title: tw.key ? T('tw_h_of', { name: esc(tw.name) }) : '', lead: T('tw_lead'),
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
          cancel: false, primary: { act: 'tw-save', text: tw.entryId ? T('tw_update') : T('tw_save'), disabled: true }, reason: ' ',
        }),
      });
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
      if (save) save.querySelector('span').textContent = yamlOnly ? (tw.yamlEdit ? T('tw_reload_check') : T('tw_reload_find')) : toAuto ? T('tw_add_auto') : tw.entryId ? T('tw_update') : T('tw_save');
      const lacks = ready && !toAuto && !yamlOnly && this._twHelper(made).missing.length > 0;
      // the one primary is off with its reason (0.21.0)
      const reason = !ready ? (tw.mode === 'custom' ? T('tw_why_write') : T('tw_why_make')) : tw.busy ? T('tw_why_busy') : lacks ? T('tw_why_lacks')
        : toAuto && !tw.auto ? T('tw_why_auto') : toAuto && tw.autoErr ? T('tw_why_auto_err') : toAuto && this._twAs() === 'replace' && !(tw.place >= 0) ? T('tw_why_place') : '';
      if (save) save.disabled = !!reason;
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
    _twSinceDefault(id) {
      const st = id && this._hass.states[id];
      const cur = st && !['unavailable', 'unknown', ''].includes(String(st.state)) ? String(st.state) : '';
      const def = cur || (COMMON_STATES[(id || '').split('.')[0]] || [])[0] || '';
      return def ? [def] : [];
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
        if (one) {
          const picked = s.src.id === id ? '' : id;
          s.src = { by: 'entity', id: picked };
          if (tw.goal === 'since' && picked) s.state = this._twSinceDefault(picked);
        } else {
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
    _twCrows() { const tw = this._tsw; this._twSet((s) => { s.src = { by: 'conds', conds: tw.crows.map(fromCrow).filter(Boolean) }; }); },
    _twSyncTrigs() { const tw = this._tsw; if (tw.mode === 'custom') this._twChanged(false); else this._twSet((s) => { s.triggers = tw.trigs.slice(); }); },
    _twSyncAttrs() { const tw = this._tsw; if (tw.mode === 'custom') this._twChanged(false); else this._twSet((s) => { s.extraAttrs = tw.attrs.filter((x) => x[0] && x[1]); }); },
    _twMrows() {
      const tw = this._tsw;
      this._twSet((s) => { s.src = { by: 'message', parts: tw.mrows.map((p) => (p.kind === 'text' ? (p.text ? { text: p.text } : null) : (p.id ? { id: p.id.trim(), attr: (p.attr || '').trim() || undefined } : null))).filter(Boolean) }; });
    },
    _twMode(v) {
      const tw = this._tsw;
      if (!tw) return;
      if (v === 'customize') {
        const made = this._twMade();
        if (made) {
          tw.customState = made.state || '';
          tw.customAvail = tw.availOverride || made.availability || '';
          tw.customIcon = tw.icon || '';
          tw.customType = made.type || 'text';
          tw.typeAuto = false;
          tw.customYaml = !!made.yaml;
          if (made.triggers) tw.trigs = made.triggers.map((x) => Object.assign({}, x));
          else if (made.trigger) tw.trigs = [Object.assign({}, made.trigger)];
        }
        tw.mode = 'custom';
      } else if (v !== 'custom' && tw.mode === 'custom' && (tw.customState || '').trim()) {
        // (0.37.0) back to the questions: with what was written, when it's a template they make; else it stays Jinja
        const cur = tw.spec ? tplCompile(tw.spec) : null;
        const same = cur && norm(cur.state) === norm(tw.customState) && norm((tw.availOverride || cur.availability) || '') === norm(tw.customAvail || '');
        // (the questions show at once; the answers follow when the template reads as one of theirs, unless one was
        // given meanwhile; the Jinja is kept under Custom Jinja either way)
        tw.mode = 'guided';
        if (same) { this._twChanged(true); return; }
        const was = tw.spec;
        this._twRead(tw.customState, tw.customAvail).then((spec) => {
          if (this._tsw !== tw || tw.mode !== 'guided' || tw.spec !== was) return;
          if (!spec) { this._toast(T('tw_cant_answers')); return; }
          Object.assign(tw, this._twSpecRows(spec), { spec, goal: tplGoalOf(spec), goalOpen: false, availOverride: '' });
          this._twChanged(true);
        });
        this._twChanged(true);
        return;
      } else {
        tw.mode = v === 'custom' ? 'custom' : 'guided';
      }
      this._twChanged(true);
    },
    // the rows a spec's answers are shown as (several things, a sentence's parts, words for states, bands for a number)
    _twSpecRows(spec) {
      return {
        wmode: spec && spec.bands ? 'bands' : spec && spec.combine === 'text' ? 'text' : 'words',
        crows: spec && spec.src.conds ? spec.src.conds.map(toCrow) : [{ kind: 'state', id: '', state: 'on', not: false }],
        mrows: spec && spec.src.parts ? spec.src.parts.map((p) => (p.text !== undefined ? { kind: 'text', text: p.text } : { kind: 'value', id: p.id, attr: p.attr || '' })) : [{ kind: 'text', text: '' }, { kind: 'value', id: '', attr: '' }],
        wrows: spec && spec.words ? spec.words.map((w) => [...w]) : [],
        brows: spec && spec.bands ? spec.bands.map((b) => [String(b[0]), b[1]]) : [],
      };
    },
    _twAct(a, el) {
      const tw = this._tsw;
      if (!tw) return;
      const v = el.dataset.v;
      if (a === 'showall') { tw.showAll = true; this._twDraw(); return; }
      if (a === 'ctype') {
        tw.typeAuto = false;
        if (v === 'action') { tw.kind = 'button'; tw.customType = 'action'; }
        else { if (tw.kind === 'button') tw.kind = null; tw.customType = v; }
        this._twChanged(true);
        return;
      }
      if (a === 'attr-add') { tw.attrs.push(['', '']); this._twSyncAttrs(); return; }
      if (a === 'attr-del') { tw.attrs.splice(+el.dataset.i, 1); this._twSyncAttrs(); return; }
      if (a === 'trig-add') { tw.trigs.push({ trigger: 'state', entity_id: '', to: '' }); this._twSyncTrigs(); return; }
      if (a === 'trig-del') { tw.trigs.splice(+el.dataset.i, 1); this._twSyncTrigs(); return; }
      if (!tw.spec) return;
      if (a === 'num') this._twSet((s) => { if (v) { s.num = { op: 'lt', value: 20 }; } else delete s.num; });
      else if (a === 'unit') this._twSet((s) => { s.unit = v; });
      else if (a === 'dir') this._twSet((s) => { s.dir = v; });
      else if (a === 'out') this._twSet((s) => { s.out = v; this._twOffKeep(s); });
      else if (a === 'since-any') this._twSet((s) => { s.state = []; });
      else if (a === 'since-state') this._twSet((s) => { const c = new Set(s.state || []); if (c.has(el.dataset.st)) c.delete(el.dataset.st); else c.add(el.dataset.st); s.state = [...c]; });
      else if (a === 'scale') this._twSet((s) => {
        const mul = +el.dataset.mul, add = +el.dataset.add;
        if (mul === 1 && add === 0) delete s.scale;
        else { s.scale = { mul, add }; if (s.round === undefined) s.round = 1; }
      });
      else if (a === 'day') this._twSet((s) => { const d = new Set(s.days && s.days.length ? s.days : WEEK); const n = +v; if (d.has(n) && d.size > 1) d.delete(n); else d.add(n); s.days = [...d]; });
      else if (a === 'month') this._twSet((s) => { const m = new Set(s.months || []); const n = +v; if (m.has(n)) m.delete(n); else m.add(n); s.months = [...m]; });
      else if (a === 'weekend') this._twSet((s) => { if (s.weekend) delete s.weekend; else s.weekend = { from: '23:00', to: '08:00' }; });
      else if (a === 'op') this._twSet((s) => { s.op = v; });
      else if (a === 'neg') this._twSet((s) => { s.neg = !s.neg; });
      else if (a === 'pick') this._twSet((s) => { if (v === 'all') delete s.pick; else s.pick = v; });
      else if (a === 'sort') this._twSet((s) => { if (v === 'name') delete s.sortBy; else s.sortBy = v; });
      else if (a === 'math') this._twSet((s) => { if (v === 'sub') delete s.mathOp; else s.mathOp = v; });
      else if (a === 'swap') this._twSet((s) => {
        if (s.src.by === 'entities' && s.src.ids.length === 2) {
          s.src.ids = [s.src.ids[1], s.src.ids[0]];
          if (Array.isArray(s.src.attrs) && s.src.attrs.length === 2) s.src.attrs = [s.src.attrs[1], s.src.attrs[0]];
        }
      });
      else if (a === 'ex-del') this._twSet((s) => { s.exclude = (s.exclude || []).filter((x) => x !== v); });
      else if (a === 'src-tog') this._twSet((s) => {
        if (s.src.by === 'domain') {
          const ds = (s.src.domains || [s.src.domain]).filter((x) => x !== v);
          if (ds.length > 1) s.src = { by: 'domain', domains: ds }; else s.src = { by: 'domain', domain: ds[0] || 'light' };
        } else {
          const ids = (s.src.ids || [s.src.id]).filter((x) => x !== v);
          if (ids.length > 1) s.src = { by: s.src.by, ids }; else s.src = { by: s.src.by, id: ids[0] || '' };
        }
      });
      else if (a === 'crow-add') {
        const row = { kind: 'state', id: '', state: 'on', not: false };
        if (el.dataset.g != null) { const g = tw.crows[+el.dataset.g]; if (g && g.kind === 'group') g.items.push(row); }
        else tw.crows.push(row);
        this._twCrows();
      } else if (a === 'grp-add') {
        tw.crows.push({ kind: 'group', op: tw.spec.op === 'or' ? 'and' : 'or', items: [{ kind: 'state', id: '', state: 'on', not: false }] });
        this._twCrows();
      } else if (a === 'crow-del') {
        if (el.dataset.g != null) { const g = tw.crows[+el.dataset.g]; if (g && g.kind === 'group') g.items.splice(+el.dataset.i, 1); }
        else { tw.crows.splice(+el.dataset.i, 1); if (!tw.crows.length) tw.crows.push({ kind: 'state', id: '', state: 'on', not: false }); }
        this._twCrows();
      }
      else if (a === 'mrow-add') { tw.mrows.push(v === 'text' ? { kind: 'text', text: '' } : { kind: 'value', id: '', attr: '' }); this._twMrows(); }
      else if (a === 'mrow-del') { tw.mrows.splice(+el.dataset.i, 1); this._twMrows(); }
    },
    _twAct2(a, el) {
      const tw = this._tsw;
      if (!tw) return;
      const v = el.dataset.v;
      if (a === 'kind') { tw.kind = v; this._twChanged(true); return; }
      if (a === 'act-clear') { delete tw.acts[v]; this._twChanged(false); return; }
      if (a === 'act-steps') {
        // what the entity and its action made so far, as steps to go on from
        const cur = tw.acts[v] || {}, built = cur.id ? this._twHelper() : null;
        const have = built && built.flow && Array.isArray(built.flow[v]) ? built.flow[v] : [];
        tw.acts[v] = { raw: JSON.parse(JSON.stringify(have)) };
        this._twChanged(false);
        return;
      }
      if (!tw.spec) return;
      if (a === 'sun') this._twSet((s) => { s.event = v; });
      else if (a === 'rem-to') this._twSet((s) => { s.to = v || undefined; });
      else if (a === 'rem-keep') { tw.remKeep = v; this._twSet((s) => { s.keep = v; this._twOffKeep(s); }); }
      else if (a === 'rm-mode') this._twSet((s) => { if (v === 'remember') delete s.mode; else s.mode = v; });
      else if (a === 'rm-kind') this._twSet((s) => { if (v === 'sensor') delete s.outKind; else s.outKind = v; });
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

    _twCondTarget(key) {
      const tw = this._tsw, gm = key.match(/^g(\d+)_(\d+)$/);
      if (gm) { const g = tw.crows[+gm[1]]; return g && g.items ? g.items[+gm[2]] : null; }
      return tw.crows[+key] || null;
    },
    _twChange(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_pick_one') {
        const id = typeof v === 'string' ? v : '';
        if (tw.goal === 'words' && id && tw.spec.src.id !== id) { tw.spec = tplCleanSpec(Object.assign({}, tw.spec, { src: { by: 'entity', id } })); this._twRowsFor(id); this._twRows(); return true; }
        this._twSet((s) => { s.src = { by: 'entity', id }; if (tw.goal === 'since' && id) s.state = this._twSinceDefault(id); });
      }
      else if (t.name === 'tw_pick_many') this._twSet((s) => { s.src = { by: 'entities', ids: Array.isArray(v) ? v : [] }; });
      else if (t.name === 'tw_src_ids') this._twSet((s) => { const ids = Array.isArray(v) ? v : v ? [v] : []; s.src = ids.length > 1 ? { by: s.src.by, ids } : { by: s.src.by, id: ids[0] || '' }; delete s.only; });
      else if (t.name === 'tw_trigs') { tw.trigs = Array.isArray(v) ? v : []; tw.trigsRaw = true; this._twSyncTrigs(); }
      else if (/^tw_araw_[a-z_]+$/.test(t.name)) { tw.acts[t.name.slice(8)] = { raw: Array.isArray(v) ? v : v ? [v] : [] }; this._twChanged(false); }
      else if (t.name === 'tw_src_id') this._twSet((s) => { if (s.src.by === 'domain') { delete s.src.domains; s.src.domain = v; } else { delete s.src.ids; s.src.id = v; } delete s.only; });
      else if (t.name === 'tw_src_add') {
        if (v) this._twSet((s) => {
          if (s.src.by === 'domain') { const ds = [...new Set([...(s.src.domains || [s.src.domain]), v])]; s.src = { by: 'domain', domains: ds }; }
          else { const ids = [...new Set([...(s.src.ids || (s.src.id ? [s.src.id] : [])), v])]; s.src = { by: s.src.by, ids }; }
        });
        t.value = '';
      }
      else if (t.name === 'tw_dom') this._twSet((s) => { s.only = Object.assign({}, s.only, { domain: v || undefined }); });
      else if (t.name === 'tw_dc') this._twSet((s) => { s.only = Object.assign({}, s.only, { dc: v || undefined }); });
      else if (t.name === 'tw_set_attr') this._twSet((s) => { if (v) s.attr = v; else delete s.attr; });
      else if (t.name === 'tw_ex_add') { const x = v.trim(); t.value = ''; if (x) this._twSet((s) => { s.exclude = [...new Set([...(s.exclude || []), x])]; }); }
      else if (t.name === 'tw_round') this._twSet((s) => { if (v === '') delete s.round; else s.round = +v; });
      else if (t.name === 'tw_op') this._twSet((s) => { s.cmp = { op: v, value: s.cmp ? s.cmp.value : 0 }; });
      else if (t.name === 'tw_state_add') { const x = v.trim(); t.value = ''; if (x) this._twSet((s) => { s.state = [...new Set([...(s.state || []), x])]; }); }
      else if (t.name === 'tw_devcls') { tw.dc = v; this._twDraw(); }
      else if (t.name === 'tw_sc') { tw.sc = v; this._twDraw(); }
      else if (t.name === 'tw_fn') { tw.fn = v; this._twDraw(); }
      else if (t.name === 'tw_auto') {
        tw.auto = v; tw.autoCfg = null; tw.autoErr = ''; tw.place = -1; tw.placeOf = null; this._twDraw();
        if (v) this._twReadAutoCfg(v).then((r) => { if (this._tsw === tw && tw.auto === v) { tw.autoCfg = r.cfg || null; tw.autoErr = r.err || ''; this._twDraw(); } });
      } else if (t.name === 'tw_place') {
        tw.place = v === '' ? -1 : +v;
        // (0.36.5, D22) the template picked, by where it is and what it says: found again by that, never by its number
        const f = tw.place >= 0 && tw.autoCfg ? tplFields(tw.autoCfg)[tw.place] : null;
        tw.placeOf = f ? { path: f.path, template: f.template } : null;
        this._twDraw();
      }
      else if (t.name === 'tw_attr') this._twSet((s) => { s.src = Object.assign({}, s.src, { attr: v || undefined }); });
      else if (t.name === 'tw_json') this._twSet((s) => { s.src = Object.assign({}, s.src, { json: t.checked || undefined }); });
      else if (t.name === 'tw_time_only') this._twSet((s) => { if (t.checked) s.timeOnly = true; else delete s.timeOnly; });
      else if (t.name === 'tw_rm_reset') this._twSet((s) => { if (t.checked) s.reset = 'midnight'; else delete s.reset; });
      else if (t.name === 'tw_cyaml') { tw.customYaml = t.checked; this._twChanged(true); }
      else if (t.name === 'tw_use_yaml') { tw.useYaml = t.checked; this._twChanged(true); }
      else if (t.name === 'tw_ex_verify_ssl' || t.name === 'tw_ex_code_arm_required') { tw.extra = Object.assign({}, tw.extra, { [t.name.slice(6)]: t.checked }); this._twChanged(false); }
      else if (t.name === 'tw_ex_code_format' || t.name === 'tw_ex_temperature_unit') { tw.extra = Object.assign({}, tw.extra, { [t.name.slice(6)]: v }); this._twChanged(false); }
      else if (t.name === 'tw_snip') {
        if (v) { tw.customState = tw.customState ? tw.customState + '\n' + v : v; t.value = ''; this._twChanged(true); }
      }
      else if (t.name === 'tw_num_op') this._twSet((s) => { s.num = { op: v, value: s.num ? s.num.value : 20 }; });
      else if (/^tw_asvc_[a-z_]+$/.test(t.name)) this._twActSet(t.name.slice(8), 'service', v);
      else if (t.name === 'tw_off_dir') { tw.offDir = v; this._twSet((s) => { s.offset = Math.abs(s.offset || 0) * (v === 'before' ? -1 : 1); }); }
      else if (t.name === 'tw_from' || t.name === 'tw_to') this._twSet((s) => { s[t.name === 'tw_from' ? 'from' : 'to'] = v; });
      else if (t.name === 'tw_from_k' || t.name === 'tw_to_k') {
        const k = t.name === 'tw_from_k' ? 'from' : 'to';
        this._twSet((s) => { s[k] = v === 'fixed' ? (k === 'from' ? '22:00' : '06:00') : v === 'sun' ? { by: 'sun', event: k === 'from' ? 'next_setting' : 'next_rising' } : { by: 'entity', id: '' }; });
      }
      else if (t.name === 'tw_from_sun' || t.name === 'tw_to_sun') this._twSet((s) => { s[t.name === 'tw_from_sun' ? 'from' : 'to'] = { by: 'sun', event: v }; });
      else if (t.name === 'tw_we_from' || t.name === 'tw_we_to') this._twSet((s) => { s.weekend = Object.assign({ from: '23:00', to: '08:00' }, s.weekend, { [t.name === 'tw_we_from' ? 'from' : 'to']: v }); });
      else if (/^tw_cgop_\d+$/.test(t.name)) { const g = tw.crows[+t.name.slice(8)]; if (g) { g.op = v; this._twCrows(); } }
      else if (/^tw_ck_(g\d+_)?\d+$/.test(t.name)) {
        const r = this._twCondTarget(t.name.slice(6));
        if (r) {
          const fresh = v === 'num' ? { kind: 'num', id: r.id || '', op: 'gt', value: 0 }
            : v === 'attr' ? { kind: 'attr', id: r.id || '', attr: '', value: '', not: false }
            : v === 'cmp2' ? { kind: 'cmp2', a: r.id || '', op: 'gt', b: '' }
            : v === 'window' ? { kind: 'window', from: '22:00', to: '06:00' }
            : { kind: 'state', id: r.id || '', state: 'on', not: false };
          Object.keys(r).forEach((k) => delete r[k]);
          Object.assign(r, fresh);
          this._twCrows();
        }
      }
      else if (/^tw_cnot_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(8)); if (r) { r.not = !!v; this._twCrows(); } }
      else if (/^tw_cop_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(7)); if (r) { r.op = v; this._twCrows(); } }
      else if (/^tw_cf_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(6)); if (r) { r.from = v; this._twCrows(); } }
      else if (/^tw_ct_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(6)); if (r) { r.to = v; this._twCrows(); } }
      else if (/^tw_tr_k_\d+$/.test(t.name)) {
        const i = +t.name.slice(8);
        tw.trigs[i] = v === 'time' ? { trigger: 'time', at: '00:00:00' } : v === 'time_pattern' ? { trigger: 'time_pattern', minutes: '/5' } : v === 'event' ? { trigger: 'event', event_type: '' } : v === 'webhook' ? { trigger: 'webhook', webhook_id: '' } : v === 'numeric_state' ? { trigger: 'numeric_state', entity_id: '', above: 0 } : { trigger: 'state', entity_id: '', to: '' };
        this._twSyncTrigs();
      }
      else return this._twInput(t);
      return true;
    },
    _twInput(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_eflt') { tw.filter = v; tw.showAll = false; this._twDraw(); }
      else if (t.name === 'tw_name') tw.name = v;
      else if (t.name === 'tw_var') { tw.varName = v; this._twDraw(); }
      else if (t.name === 'tw_cstate') { tw.customState = v || ''; this._twChanged(false); }
      else if (t.name === 'tw_cavail') { tw.customAvail = v || ''; this._twChanged(false); }
      else if (t.name === 'tw_cicon') { tw.customIcon = v; this._twChanged(false); }
      else if (t.name === 'tw_icon') { tw.icon = v; this._twChanged(false); }
      else if (t.name === 'tw_avail_ov') { tw.availOverride = v; this._twChanged(false); }
      else if (t.name === 'tw_delay_on') { tw.delayOn = v; this._twChanged(false); }
      else if (t.name === 'tw_delay_off') { tw.delayOff = v; this._twChanged(false); }
      else if (t.name === 'tw_auto_off') { tw.autoOff = v; this._twChanged(false); }
      else if (/^tw_ex_[a-z_]+$/.test(t.name)) { tw.extra = Object.assign({}, tw.extra, { [t.name.slice(6)]: v }); this._twChanged(false); }
      else if (t.name === 'tw_path') this._twSet((s) => { s.src = Object.assign({}, s.src, { path: v.trim() || undefined }); });
      else if (t.name === 'tw_fmt') this._twSet((s) => { s.fmt = v; });
      else if (t.name === 'tw_from_ent' || t.name === 'tw_to_ent') this._twSet((s) => { s[t.name === 'tw_from_ent' ? 'from' : 'to'] = { by: 'entity', id: v.trim() }; });
      else if (t.name === 'tw_rm_from') this._twSet((s) => { s.from = v.trim() || undefined; });
      else if (t.name === 'tw_rm_for') this._twSet((s) => { s.for = v.trim() || undefined; });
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
      else if (/^tw_(cid|cst|cat|cval|ca|cb)_(g\d+_)?\d+$/.test(t.name)) {
        const [, k, grp, idx] = t.name.match(/^tw_(cid|cst|cat|cval|ca|cb)_(g\d+_)?(\d+)$/);
        const r = this._twCondTarget((grp || '') + idx);
        if (r) {
          const map = { cid: 'id', cst: 'state', cat: 'attr', cval: 'value', ca: 'a', cb: 'b' };
          r[map[k]] = k === 'cval' && r.kind === 'num' ? (isNum(v) ? +v : v) : v;
          this._twCrows();
        }
      }
      else if (/^tw_(eak|eav)_\d+$/.test(t.name)) {
        const [, k, i] = t.name.match(/^tw_(eak|eav)_(\d+)$/);
        if (tw.attrs[+i]) { tw.attrs[+i][k === 'eak' ? 0 : 1] = v; this._twSyncAttrs(); }
      }
      else if (/^tw_tr_(ent|to|abv|blw|at|min|ev|wh)_\d+$/.test(t.name)) {
        const [, k, i] = t.name.match(/^tw_tr_(ent|to|abv|blw|at|min|ev|wh)_(\d+)$/);
        const tr = tw.trigs[+i];
        if (tr) {
          const map = { ent: 'entity_id', to: 'to', abv: 'above', blw: 'below', at: 'at', min: 'minutes', ev: 'event_type', wh: 'webhook_id' };
          tr[map[k]] = k === 'abv' || k === 'blw' ? (isNum(v) ? +v : '') : v;
          this._twSyncTrigs();
        }
      }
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
        derived: { rule: { kind: 'template', state: made.state, availability: avail }, reads },
      };
      await this._twPreviewStop();
      this._pageToBoard();
      await this._openSandbox({ extra, studio: true });
      this._toast(T('tw_sbx_started', { name }));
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
    async _twSave() {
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
      if (tw.dest === 'automation') { tw.busy = false; await this._twToAuto(); return; }
      const name = helper.flow.name, domain = helper.domain, wanted = helper.flow;
      const label = tw.fn || null;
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
    async _twToAuto() {
      const tw = this._tsw, made = this._twMade(), m = this._$.page;
      if (!tw.auto) return;
      tw.busy = true;
      this._twDraw();
      const label = tw.fn || (this._model ? this._model.label : null), name = tw.name.trim() || this._twNameGuess(), key = tw.auto, as = this._twAs();
      try {
        const read = await this._twReadAutoCfg(key);
        if (read.err) throw new Error(read.err);
        const { cfg: before, cfgId, dom, isScript } = read;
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
};
