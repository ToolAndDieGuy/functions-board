// The sandbox: what an action does to an entity's state, and what Home Assistant refuses.
import { toList } from '../constants.js';
import { T } from '../i18n.js';
import { asked } from './asked.js';
import { lightOn } from './lights.js';
import { SERVICES } from './services.js';
import { durMs, haAtLeast, localOn, parseHMS, pyFloat, pyRound, tzParts } from './values.js';

const numOf = (x) => { const n = parseFloat(x); return isFinite(n) ? n : null; };
// (0.39.0b16) what has to be one of those the entity lists: service → [its field, the list]
const LISTED = { 'climate.set_fan_mode': ['fan_mode', 'fan_modes'], 'climate.set_preset_mode': ['preset_mode', 'preset_modes'], 'climate.set_swing_mode': ['swing_mode', 'swing_modes'],
  'climate.set_swing_horizontal_mode': ['swing_horizontal_mode', 'swing_horizontal_modes'], 'climate.set_hvac_mode': ['hvac_mode', 'hvac_modes'],
  'fan.turn_on': ['preset_mode', 'preset_modes'], 'fan.set_preset_mode': ['preset_mode', 'preset_modes'], 'water_heater.set_operation_mode': ['operation_mode', 'operation_list'],
  'input_select.select_option': ['option', 'options'], 'select.select_option': ['option', 'options'] };
// ... and what has to be within what it allows: → [its fields, the least, the most]
const HELD = { 'climate.set_temperature': [['temperature', 'target_temp_high', 'target_temp_low'], 'min_temp', 'max_temp'], 'climate.set_humidity': [['humidity'], 'min_humidity', 'max_humidity'],
  'humidifier.set_humidity': [['humidity'], 'min_humidity', 'max_humidity'], 'number.set_value': [['value'], 'min', 'max'] };
// (0.11.2, found by the differential test) what Home Assistant refuses: the call is made, fails, and the run stops
// there; cfg marks an error continue_on_error doesn't carry on from (Home Assistant only carries on from its own
// errors, not from a value its schema refuses or a plain Python error)
export function sbxRefuse(dom, svc, cur, d, name, ha) {
  const s = dom + '.' + svc, read = asked(s, d || {});
  if (read && read.bad) return { text: T('sbx_refused_call', { svc: s, what: read.bad }), cfg: true };
  if (!cur) return null;
  const A = cur.attributes || {}, p = read ? read.p : d || {}, v = numOf(p.value);
  const range = (n, lo, hi) => (n != null && ((lo != null && n < lo) || (hi != null && n > hi)) ? { v: n, lo, hi } : null);
  if (s === 'input_number.set_value') { const out = range(v, numOf(A.min), numOf(A.max)); if (out) return { text: T('sbx_refused_range', { name, v: out.v, lo: out.lo, hi: out.hi }), cfg: true }; }
  // (rc23) a timer that isn't running can't be changed, nor one changed to less than no time: Home Assistant refuses
  // the call and the run stops there (found by the differential suite's random homes: the sandbox noted it and went on)
  if (s === 'timer.change') {
    const rem = durMs(A.remaining), by = durMs(d && d.duration) || 0;
    if (cur.state !== 'active' || (rem && rem + by < 0)) return { text: T('sbx_timer_refused', { name }) };
    // (rc24, found on the oldest Home Assistant supported) before 2026.12 a timer couldn't be changed to more than
    // it was started with either
    const left = A.finishes_at && d && d.now != null ? Date.parse(A.finishes_at) - d.now : null, run = durMs(A.duration);
    if (!haAtLeast(ha, '2026.12') && rem && left != null && run != null && left + by > run) return { text: T('sbx_timer_refused', { name }) };
  }
  // (0.16.2: outside a number's min and max: an error that continue_on_error does carry on from)
  if (HELD[s]) for (const k of HELD[s][0]) { const out = range(numOf(p[k]), numOf(A[HELD[s][1]]), numOf(A[HELD[s][2]])); if (out) return { text: T('sbx_refused_number', { name, v: out.v, lo: out.lo, hi: out.hi }) }; }
  if (LISTED[s] && p[LISTED[s][0]] != null) {
    const o = String(p[LISTED[s][0]]), list = toList(A[LISTED[s][1]]).map(String);
    // (a fan that has none lists none, and takes none)
    if ((list.length || (dom === 'fan' && typeof A.supported_features === 'number')) && !list.includes(o)) return { text: T('sbx_refused_option', { name, v: o, list: list.join(', ') }) };
  }
  const no = (what) => ({ text: T('sbx_refused_call', { svc: s, what }) });
  if (s === 'climate.set_temperature') {
    const f = A.supported_features, lo = p.target_temp_low, hi = p.target_temp_high;
    if (typeof f === 'number' && ((p.temperature != null && !(f & 1)) || (lo != null && !(f & 2)))) return no(Object.keys(p).join(' + '));
    if (lo && hi && lo > hi) return no('target_temp_low > target_temp_high');
  }
  if (s === 'siren.turn_on' && p.tone != null && (A.supported_features & 4) && A.available_tones) {
    const tones = Array.isArray(A.available_tones) ? A.available_tones : Object.entries(A.available_tones).flat();
    if (!tones.map(String).includes(String(p.tone))) return no('tone: ' + p.tone);
  }
  if (s === 'text.set_value') { const t = textFits(p.value, A); if (t === false) return { text: T('sbx_refused_text', { name, v: p.value }) }; }
  if (s === 'input_select.set_options') { const l = toList(p.options).map(String); if (new Set(l).size !== l.length || !l.length) return Object.assign(no('options: ' + l.join(', ')), { cfg: !l.length }); }
  if (s === 'input_datetime.set_datetime' && !dateSet(cur, p, 'UTC')) return Object.assign(no(Object.entries(p).map((x) => x.join(': ')).join(', ')), { cfg: true });
  if (s === 'counter.set_value' && v != null) {
    const step = numOf(A.step);
    if (range(v, numOf(A.minimum), numOf(A.maximum)) || (step && v % step !== 0)) return { text: T('sbx_refused_counter', { name, v }), cfg: true };
  }
  return null;
}
// a text held to how long it may be and to its pattern: true, false, or null (a pattern that only Python reads)
function textFits(v, A) {
  const n = [...String(v)].length, lo = numOf(A.min), hi = numOf(A.max);
  if ((lo != null && n < lo) || (hi != null && n > hi)) return false;
  if (!A.pattern) return true;
  try { return new RegExp('^(?:' + A.pattern + ')', 'u').test(String(v)); } catch (e) { return null; }
}
// what a date and time helper is, set so: [state, attributes], or null where nothing of it can be set
function dateSet(cur, p, tz) {
  const st = String((cur && cur.state) || ''), A = (cur && cur.attributes) || {}, day = /\d{4}-\d{1,2}-\d{1,2}/, two = (n) => String(n).padStart(2, '0');
  const hasD = A.has_date != null ? !!A.has_date : day.test(st) || p.date != null || p.datetime != null, hasT = A.has_time != null ? !!A.has_time : /\d:\d/.test(st) || p.time != null || p.datetime != null;
  let d = p.date != null ? String(p.date) : null, t = p.time != null ? parseHMS(p.time) : null;
  if (p.datetime != null) { d = (day.exec(String(p.datetime)) || [null])[0]; t = parseHMS(String(p.datetime).replace(/^.*?[T ]/, '')); }
  if (p.timestamp != null) { const q = tzParts(p.timestamp * 1000, tz); d = `${q.y}-${q.mo}-${q.d}`; t = [q.h, q.mi, q.s]; }
  if (!hasD) d = null;
  if (!hasT) t = null;
  if (!d && !t) return null;
  const [y, mo, dd] = (d || (day.exec(st) || ['1970-01-01'])[0]).split('-').map(Number), [h, mi, s] = t || parseHMS(st.replace(/^\d{4}-\d+-\d+\s*/, '')) || [0, 0, 0];
  // (what of a second there is: of the time given, or of the one it keeps)
  const said = /:\d+(\.\d+)/.exec(String(p.time != null ? p.time : p.datetime != null ? p.datetime : '')), of = p.timestamp != null ? p.timestamp : t ? null : numOf(A.timestamp);
  const part = !(hasD && hasT) ? 0 : said ? +said[1] : of != null ? Math.round((of - Math.floor(of)) * 1e6) / 1e6 : 0;
  const date = `${String(y).padStart(4, '0')}-${two(mo)}-${two(dd)}`, time = [h, mi, s].map(two).join(':');
  const at = Object.assign({}, hasD ? { year: y, month: mo, day: dd } : {}, hasT ? { hour: h, minute: mi, second: s } : {},
    { timestamp: hasD ? Math.round((localOn(y, mo, dd, hasT ? [h, mi, s] : [0, 0, 0], tz) / 1000 + part) * 1e6) / 1e6 : h * 3600 + mi * 60 + s });
  return [hasD && hasT ? `${date} ${time}` : hasD ? date : time, Object.fromEntries(Object.entries(at).filter(([k]) => k in A || k === 'timestamp'))];
}
export const SBX_ARM = { alarm_arm_home: 'armed_home', alarm_arm_away: 'armed_away', alarm_arm_night: 'armed_night', alarm_arm_vacation: 'armed_vacation',
  alarm_arm_custom_bypass: 'armed_custom_bypass', alarm_disarm: 'disarmed', alarm_trigger: 'triggered' };
// what is turned on and off, and nothing else to it
const ONOFF = new Set(['switch', 'input_boolean', 'humidifier', 'automation']);
// what a media player says of what it plays: nothing, while it is off
const PLAYS = /^(media_|app_)|^(volume_level|is_volume_muted|source|sound_mode|shuffle|repeat|entity_picture_local)$/;
const DARK = ['media_*', 'app_*', 'volume_level', 'is_volume_muted', 'source', 'sound_mode', 'shuffle', 'repeat', 'entity_picture_local'];
// (0.39.0b16) a field that isn't acted on, and why that leaves nothing out of what an entity says ('service field', or a field of any).
// tests/services.test.js holds every field of every service done here to it: either giving it makes a difference, or it is here.
export const LEAVES = {
  transition: 'how long it takes to get there; here it is there at once', flash: 'it flashes, and is then as it was told to be',
  code: 'the code is taken to be the right one', speed: 'how fast it moves; here it is there at once',
  tone: 'which sound it makes', activity: 'what it starts: which one it is then in isn\'t known here, whichever it was told', extra: 'the player\'s own', 'siren.turn_on volume_level': 'how loud it is; a siren doesn\'t tell',
  'media_player.play_media media_content_id': 'what is played: all a player says of it isn\'t known here, whatever it is', 'media_player.play_media media_content_type': 'as media_content_id', 'media_player.play_media media': 'as media_content_id',
  'vacuum.clean_area cleaning_area_id': 'where it cleans; it is cleaning',
};
// services that change nothing an entity here says
const NOTHING = new Set(['vacuum.locate', 'remote.send_command', 'remote.learn_command', 'remote.delete_command', 'camera.snapshot', 'homeassistant.update_entity', 'homeassistant.save_persistent_states', 'homeassistant.check_config',
  'homeassistant.reload_all', 'homeassistant.reload_core_config', 'homeassistant.reload_config_entry', 'homeassistant.reload_custom_templates', 'weather.get_forecasts', 'calendar.get_events', 'todo.get_items', 'media_player.browse_media',
  'media_player.search_media', 'recorder.purge', 'recorder.purge_entities', 'recorder.get_statistics', 'logger.set_level', 'logger.set_default_level']);
export const sbxNothing = (svc) => NOTHING.has(svc) || /\.reload$/.test(svc);
// the kinds of thing whose services Home Assistant's own list has (services.js)
export const SBX_KINDS = new Set(Object.keys(SERVICES).map((s) => s.split('.')[0]));

// what a service does to an entity's state: [state, attributes, { vague: what of it isn't known then (engine_vague.js) }], or null when the
// sandbox doesn't know. A state of null: as it was. d: what the call says (asked.js); cx: { iso: now, tz, was: for a light that went off
// here, what it was as it did (engine_states.js) }
export function sbxEffect(dom, svc, cur, d, cx = {}) {
  const A = (cur && cur.attributes) || {}, own = (k) => Object.prototype.hasOwnProperty.call(A, k), some = (l) => l.filter(own), keys = (re) => Object.keys(A).filter((k) => re.test(k));
  const num = numOf, clamp = (v) => { const lo = num(A.min), hi = num(A.max); return Math.min(hi == null ? Infinity : hi, Math.max(lo == null ? -Infinity : lo, v)); };
  // (a number written as this one writes them: 5 stays a whole number, 5.0 has its point)
  const fmtN = (v) => (Number.isInteger(v) && !Object.is(v, -0) && /^-?\d+$/.test(String(st())) ? String(v) : pyFloat(v)), able = (n) => typeof A.supported_features !== 'number' || !!(A.supported_features & n);
  const st = () => (cur ? cur.state : null), opts = () => toList(A.options).map(String), again = (s) => sbxEffect(dom, s, cur, d, cx);
  // (what it is set to is known, and what the device makes of it isn't)
  const set = (state, attrs, vague) => [state, attrs || {}, { vague: vague || [] }], warm = () => some(['hvac_action']);
  // (a temperature is told in tenths, or whole in °F, unless the thermostat says otherwise: one told finer than that isn't known)
  const warmth = (at) => { const dig = A.temperature_unit === '°F' ? 0 : 1, out = Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v == null ? v : pyRound(v, dig)])); return [out, Object.keys(at).filter((k) => out[k] !== at[k])]; };
  const odd = (m, l) => m != null && toList(l).length > 0 && !toList(l).map(String).includes(m);
  // (a player that is off tells nothing of what it plays, and how it comes back only it knows)
  const dark = dom === 'media_player' && st() === 'off', shows = (attrs) => (dark ? {} : attrs), back = dark ? DARK : [];
  switch (dom + '.' + svc) {
    case 'cover.open_cover': case 'valve.open_valve': return set('open', Object.assign({ is_closed: false }, own('current_position') || able(4) ? { current_position: 100 } : {}));
    case 'cover.close_cover': case 'valve.close_valve': return set('closed', Object.assign({ is_closed: true }, own('current_position') || able(4) ? { current_position: 0 } : {}));
    // (part of the way, wherever that is; one that stands still stays as it is)
    case 'cover.stop_cover': case 'valve.stop_valve': return st() === 'opening' || st() === 'closing' ? set('open', { is_closed: false }, ['current_position']) : set(null);
    case 'cover.set_cover_position': case 'valve.set_valve_position': { const p = num(d.position); return p == null ? null : set(p > 0 ? 'open' : 'closed', { current_position: p, is_closed: p === 0 }); }
    case 'cover.toggle': case 'valve.toggle': {
      const s = st(), f = A.supported_features, pos = num(A.current_position);
      if ((s === 'opening' || s === 'closing') && (typeof f !== 'number' || (f & 8))) return again('stop_' + dom);
      const out = again((s === 'open' || s === 'opening' ? 'close_' : 'open_') + dom);
      // (part of the way: it goes the other way from the last time, which only it knows)
      return s === 'open' && pos != null && pos > 0 && pos < 100 ? set(out[0], out[1], ['', 'current_position', 'is_closed']) : out;
    }
    case 'cover.open_cover_tilt': return set(null, { current_tilt_position: num(A.open_tilt_position) ?? 100 });
    case 'cover.close_cover_tilt': { const l = toList(A.closed_tilt_positions); return set(null, { current_tilt_position: num(l[0]) || 0 }, l.length > 1 ? ['current_tilt_position'] : []); }
    case 'cover.set_cover_tilt_position': return set(null, { current_tilt_position: num(d.tilt_position) });
    case 'cover.toggle_cover_tilt': { const l = toList(A.closed_tilt_positions).map(num), at = num(A.current_tilt_position); return again((l.length ? l.includes(at) : at === 0) ? 'open_cover_tilt' : 'close_cover_tilt'); }
    case 'cover.stop_cover_tilt': return set(null);
    case 'lock.lock': return set('locked');
    case 'lock.unlock': return set('unlocked');
    case 'lock.open': return set('open');
    case 'input_number.set_value': { const v = num(d.value); return v == null ? null : set(pyFloat(clamp(v))); }
    case 'number.set_value': { const v = num(d.value); return v == null ? null : set(fmtN(clamp(v))); }
    case 'input_number.increment': case 'input_number.decrement': {
      const v = num(st()), s = num(A.step) || 1;
      return v == null ? null : set(pyFloat(clamp(v + (svc === 'increment' ? s : -s))));
    }
    case 'counter.increment': case 'counter.decrement': case 'counter.reset': {
      const s = num(A.step) || 1, n = svc === 'reset' ? num(A.initial) || 0 : (num(st()) || 0) + (svc === 'increment' ? s : -s), lo = num(A.minimum), hi = num(A.maximum);
      return set(String(Math.min(hi == null ? Infinity : hi, Math.max(lo == null ? -Infinity : lo, n))));
    }
    case 'counter.set_value': { const v = num(d.value); return v == null ? null : set(String(Math.trunc(v))); }
    case 'input_select.select_option': case 'select.select_option': return d.option == null ? null : set(String(d.option));
    case 'input_select.select_first': case 'select.select_first': return opts().length ? set(opts()[0]) : null;
    case 'input_select.select_last': case 'select.select_last': return opts().length ? set(opts()[opts().length - 1]) : null;
    case 'input_select.select_next': case 'select.select_next': case 'input_select.select_previous': case 'select.select_previous': {
      const l = opts(), i = l.indexOf(st()), step = svc.endsWith('next') ? 1 : -1, cyc = d.cycle !== false;
      if (!l.length) return null;
      let j = i < 0 ? (step > 0 ? 0 : l.length - 1) : i + step;
      if (j >= l.length) j = cyc ? 0 : l.length - 1;
      if (j < 0) j = cyc ? l.length - 1 : 0;
      return set(l[j]);
    }
    case 'input_select.set_options': { const l = toList(d.options).map(String); return l.length ? set(l.includes(st()) ? null : l[0], { options: l }) : null; }
    case 'text.set_value': return d.value == null ? null : set(String(d.value), {}, textFits(d.value, A) == null ? [''] : []);
    // (one that doesn't fit is passed over there, with a line in the log)
    case 'input_text.set_value': { const fits = d.value == null ? false : textFits(d.value, A); return fits === false ? set(null) : set(String(d.value), {}, fits == null ? [''] : []); }
    case 'input_datetime.set_datetime': { const out = dateSet(cur, d, cx.tz); return out && set(...out); }
    case 'input_button.press': case 'button.press': return set(cx.iso);
    case 'light.turn_on': return lightOn(cur, d, cx.was);
    case 'light.turn_off': return set('off');
    case 'light.toggle': return st() === 'on' ? set('off') : again('turn_on');
    // (a fan told only to go on goes at a speed of its own; told one, whether it drops its mode is its own too)
    case 'fan.turn_on': {
      const pct = num(d.percentage), mode = d.preset_mode != null ? String(d.preset_mode) : null, both = some(['percentage', 'preset_mode']), still = st() === 'on' && pct == null && mode == null;
      return set('on', Object.assign(pct != null && able(1) ? { percentage: pct } : {}, mode != null ? { preset_mode: mode } : {}), still ? [] : both.filter((k) => (k === 'percentage' ? pct == null : mode == null && A.preset_mode != null) || (pct == null && mode == null)).concat(pct === 0 ? [''] : []));
    }
    case 'fan.turn_off': return set('off', {}, st() === 'off' ? [] : some(['percentage', 'preset_mode']));
    case 'fan.toggle': return again(st() === 'on' ? 'turn_off' : 'turn_on');
    case 'fan.set_percentage': { const p = num(d.percentage); return p == null ? null : set(p > 0 ? 'on' : 'off', { percentage: p }, A.preset_mode != null ? ['preset_mode'] : []); }
    case 'fan.increase_speed': case 'fan.decrease_speed': {
      const way = svc === 'increase_speed' ? 1 : -1, at = num(A.percentage) || 0, by = num(d.percentage_step), n = Math.round(100 / (num(A.percentage_step) || 1));
      const p = Math.max(0, Math.min(100, by != null ? at + way * by : Math.floor(((Math.ceil((at * n) / 100) + way) * 100) / n)));
      return sbxEffect(dom, 'set_percentage', cur, { percentage: p }, cx);
    }
    case 'fan.set_preset_mode': return set('on', { preset_mode: String(d.preset_mode) }, some(['percentage']));
    case 'fan.oscillate': return set(null, { oscillating: !!d.oscillating });
    case 'fan.set_direction': return d.direction == null ? null : set(null, { direction: String(d.direction) });
    case 'humidifier.set_humidity': return set(null, { humidity: num(d.humidity) }, some(['action']));
    case 'humidifier.set_mode': return set(null, { mode: String(d.mode) }, some(['humidity', 'action']));
    // (Home Assistant's own way: the other mode of two; else warm and cool, warm, cool. A thermostat may have a way of its own)
    case 'climate.turn_on': { const l = toList(A.hvac_modes).map(String).filter((x) => x !== 'off'), m = l.length === 1 ? l[0] : ['heat_cool', 'heat', 'cool'].find((x) => l.includes(x)) || l[0] || 'heat'; return set(st() === 'off' || cur == null ? m : null, {}, (l.length === 1 ? [] : ['']).concat(warm())); }
    case 'climate.turn_off': return set('off', own('hvac_action') ? { hvac_action: 'off' } : {});
    case 'climate.toggle': return again(st() === 'off' ? 'turn_on' : 'turn_off');
    case 'climate.set_hvac_mode': return d.hvac_mode == null ? null : d.hvac_mode === 'off' ? again('turn_off') : set(String(d.hvac_mode), {}, warm());
    case 'climate.set_temperature': {
      const at = {};
      ['temperature', 'target_temp_high', 'target_temp_low'].forEach((k) => { if (d[k] != null) at[k] = num(d[k]); });
      const [told, off] = warmth(at);
      // (a mode it doesn't list is handed to it here, not refused as by set_hvac_mode: what it makes of that only it knows)
      const m = d.hvac_mode != null ? String(d.hvac_mode) : null;
      return set(m, told, off.concat(warm(), odd(m, A.hvac_modes) ? [''] : []));
    }
    case 'climate.set_humidity': return set(null, { humidity: num(d.humidity) }, warm());
    case 'climate.set_preset_mode': return set(null, { preset_mode: d.preset_mode }, A.preset_mode === d.preset_mode ? [] : some(['temperature', 'target_temp_high', 'target_temp_low', 'hvac_action']));
    case 'climate.set_fan_mode': return set(null, { fan_mode: d.fan_mode });
    case 'climate.set_swing_mode': return set(null, { swing_mode: d.swing_mode });
    case 'climate.set_swing_horizontal_mode': return set(null, { swing_horizontal_mode: d.swing_horizontal_mode });
    case 'water_heater.set_temperature': { const [at, off] = warmth({ temperature: num(d.temperature) }), m = d.operation_mode != null ? String(d.operation_mode) : null; return set(m, Object.assign(at, m != null && own('operation_mode') ? { operation_mode: m } : {}), off.concat(odd(m, A.operation_list) ? ['', 'operation_mode'] : [])); }
    case 'water_heater.set_operation_mode': return d.operation_mode == null ? null : set(String(d.operation_mode), own('operation_mode') ? { operation_mode: String(d.operation_mode) } : {});
    case 'water_heater.set_away_mode': return set(null, { away_mode: d.away_mode ? 'on' : 'off' });
    // (its state is the way it heats: off is one where it lists it, and which it goes back to only it knows)
    case 'water_heater.turn_off': return set('off', own('operation_mode') ? { operation_mode: 'off' } : {}, toList(A.operation_list).includes('off') ? [] : ['', 'operation_mode']);
    case 'water_heater.turn_on': return set(null, {}, ['', 'operation_mode']);
    case 'media_player.turn_on': return dark ? set('on', {}, back) : set(null);
    case 'media_player.turn_off': return set('off', Object.fromEntries(keys(PLAYS).map((k) => [k, null])));
    case 'media_player.toggle': return again(st() === 'off' ? 'turn_on' : 'turn_off');
    case 'media_player.media_play': return set('playing', {}, back);
    case 'media_player.media_pause': return set('paused', {}, back);
    case 'media_player.media_play_pause': return set(st() === 'playing' ? 'paused' : 'playing', {}, back);
    case 'media_player.media_stop': return set('idle', {}, back.concat('media_*'));
    // (told to say something, or to play it after what is on: whether it plays then, and what, is the player's)
    case 'media_player.play_media': return d.announce || (d.enqueue != null && d.enqueue !== false && !['play', 'replace'].includes(d.enqueue)) ? set(null, {}, back.concat('', 'media_*')) : set('playing', {}, back.concat('media_*', some(['source', 'app_id', 'app_name'])));
    case 'media_player.media_next_track': case 'media_player.media_previous_track': return set(null, {}, ['media_*']);
    case 'media_player.media_seek': return set(null, shows({ media_position: num(d.seek_position) }), ['media_position_updated_at']);
    case 'media_player.clear_playlist': return set(null, {}, back.concat('', 'media_*'));
    case 'media_player.volume_set': return set(null, shows({ volume_level: num(d.volume_level) }));
    case 'media_player.volume_up': case 'media_player.volume_down': return set(null, {}, ['volume_level']);
    case 'media_player.volume_mute': return set(null, shows({ is_volume_muted: !!d.is_volume_muted }));
    case 'media_player.select_source': return set(null, shows({ source: String(d.source) }), dark ? back.concat('') : ['media_*']);
    case 'media_player.select_sound_mode': return set(null, shows({ sound_mode: String(d.sound_mode) }));
    case 'media_player.shuffle_set': return set(null, shows({ shuffle: !!d.shuffle }));
    case 'media_player.repeat_set': return set(null, shows({ repeat: String(d.repeat) }));
    case 'remote.turn_on': case 'remote.turn_off': return set(svc === 'turn_on' ? 'on' : 'off', {}, d.activity != null || own('current_activity') ? ['current_activity'] : []);
    case 'remote.toggle': case 'siren.toggle': return again(st() === 'on' ? 'turn_off' : 'turn_on');
    // (for so long: when it goes off again is the siren's to say)
    case 'siren.turn_on': return set('on', {}, d.duration != null && !(typeof A.supported_features === 'number' && !(A.supported_features & 16)) ? [''] : []);
    case 'siren.turn_off': return set('off');
    case 'vacuum.start': case 'vacuum.clean_spot': case 'vacuum.clean_area': return set('cleaning');
    case 'vacuum.pause': return set('paused');
    case 'vacuum.stop': return set('idle');
    case 'vacuum.return_to_base': return set('returning');
    case 'vacuum.set_fan_speed': return set(null, { fan_speed: String(d.fan_speed) });
    default:
      if (dom === 'alarm_control_panel' && SBX_ARM[svc]) return set(SBX_ARM[svc]);
      if (ONOFF.has(dom) && svc === 'turn_on') return set('on');
      if (ONOFF.has(dom) && svc === 'turn_off') return set('off');
      if (ONOFF.has(dom) && svc === 'toggle') return set(st() === 'on' ? 'off' : 'on');
      return null;
  }
}
// what isn't known of the outcome of a service (eff) that went by something of the entity that isn't known (of: which): whatever comes out
// otherwise had that been something else. So a light turned on is on, whatever it was; one toggled may be either, and a step up from a
// brightness that isn't known is as unknown
const MAYBE = ['on', 'off', 'open', 'closed', 'opening', 'closing', 'playing', 'paused', 'heat', '0', '1'], ELSE = [null, 1, 50, 200, 'other'];
export function sbxTaint(of, eff, dom, svc, cur, p, cx) {
  const out = new Set(), A = cur.attributes || {}, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const held = (alt) => {
    if (!alt || alt[0] !== eff[0]) out.add('');
    if (alt) { new Set([...Object.keys(alt[1]), ...Object.keys(eff[1])]).forEach((k) => { if (!same(alt[1][k], eff[1][k])) out.add(k); }); (alt[2].vague || []).forEach((k) => out.add(k)); }
  };
  const but = (more) => { try { held(sbxEffect(dom, svc, Object.assign({}, cur, more), p, cx)); } catch (e) { Object.keys(eff[1]).concat('').forEach((k) => out.add(k)); } };
  of.forEach((k) => {
    if (k === '') MAYBE.concat(toList(A.options).map(String)).forEach((state) => but({ state }));
    else if (k.endsWith('*')) Object.keys(eff[1]).forEach((x) => out.add(x));
    else ELSE.forEach((v) => but({ attributes: Object.assign({}, A, { [k]: v }) }));
  });
  return out;
}
// a device on its way: a cover opening or closing, a lock locking or unlocking, a valve the same (0.11.2)
export function sbxMoving(dom, from, to) {
  if (from === to) return null;
  if (dom === 'cover' || dom === 'valve') return to === 'open' ? 'opening' : to === 'closed' ? 'closing' : null;
  if (dom === 'lock') return to === 'locked' ? 'locking' : to === 'unlocked' ? 'unlocking' : to === 'open' ? 'opening' : null;
  return null;
}
// the number just past a threshold, for a value that crosses it: 1100 → 1101, 21.5 → 21.6
export function sbxStep(x, up) {
  const n = Number(x);
  if (!isFinite(n)) return null;
  const dec = (String(x).split('.')[1] || '').length, d = dec ? Math.pow(10, -dec) : 1;
  const v = n + (up ? d : -d);
  return dec ? v.toFixed(dec) : String(v);
}
// calls that only send or log a message: nothing for the sandbox to change
export const SBX_MSG = new Set(['notify', 'persistent_notification', 'tts', 'system_log', 'logbook', 'assist_satellite', 'telegram_bot', 'mobile_app']);
