// The sandbox: what an action does to an entity's state, and what Home Assistant refuses.
import { toList } from '../constants.js';
import { T } from '../i18n.js';
import { colorRgb } from './colors.js';
import { durMs, haAtLeast, parseHMS, pyFloat, pyRound } from './values.js';

// what Home Assistant refuses (0.11.2, found by the differential test): the call is made, fails, and the run stops
// there; cfg marks an error continue_on_error doesn't carry on from (Home Assistant only carries on from its own
// errors, not from a value its schema refuses or a plain Python error)
export function sbxRefuse(dom, svc, cur, d, name, ha) {
  if (!cur) return null;
  const A = cur.attributes || {}, num = (x) => { const n = parseFloat(x); return isFinite(n) ? n : null; }, v = num(d && d.value);
  if (dom === 'input_number' && svc === 'set_value' && v != null) {
    const lo = num(A.min), hi = num(A.max);
    if ((lo != null && v < lo) || (hi != null && v > hi)) return { text: T('sbx_refused_range', { name, v, lo, hi }), cfg: true };
  }
  // (rc23) a timer that isn't running can't be changed, nor one changed to less than no time: Home Assistant refuses
  // the call and the run stops there (found by the differential suite's random homes: the sandbox noted it and went on)
  if (dom === 'timer' && svc === 'change') {
    const rem = durMs(A.remaining), by = durMs(d && d.duration) || 0;
    if (cur.state !== 'active' || (rem && rem + by < 0)) return { text: T('sbx_timer_refused', { name }) };
    // (rc24, found on the oldest Home Assistant supported) before 2026.12 a timer couldn't be changed to more than
    // it was started with either
    const left = A.finishes_at && d && d.now != null ? Date.parse(A.finishes_at) - d.now : null, run = durMs(A.duration);
    if (!haAtLeast(ha, '2026.12') && rem && left != null && run != null && left + by > run) return { text: T('sbx_timer_refused', { name }) };
  }
  // a number entity (0.16.2): Home Assistant's number service refuses a value outside the entity's min and max with
  // a validation error, a Home Assistant error that continue_on_error does carry on from (the sandbox clamped it)
  if (dom === 'number' && svc === 'set_value' && v != null) {
    const lo = num(A.min), hi = num(A.max);
    if ((lo != null && v < lo) || (hi != null && v > hi)) return { text: T('sbx_refused_number', { name, v, lo, hi }) };
  }
  if ((dom === 'input_select' || dom === 'select') && svc === 'select_option' && d && d.option != null) {
    const opts = toList(A.options).map(String);
    if (opts.length && !opts.includes(String(d.option))) return { text: T('sbx_refused_option', { name, v: d.option, list: opts.join(', ') }) };
  }
  if (dom === 'counter' && svc === 'set_value' && v != null) {
    const lo = num(A.minimum), hi = num(A.maximum), step = num(A.step);
    if ((lo != null && v < lo) || (hi != null && v > hi) || (step && v % step !== 0)) return { text: T('sbx_refused_counter', { name, v }), cfg: true };
  }
  return null;
}
// what a service does to an entity's state: [state, attributes] or null when the sandbox doesn't know
export const SBX_ONOFF = new Set(['light', 'switch', 'fan', 'input_boolean', 'siren', 'humidifier', 'automation', 'remote', 'media_player', 'climate', 'water_heater', 'group']);
export const SBX_ARM = { alarm_arm_home: 'armed_home', alarm_arm_away: 'armed_away', alarm_arm_night: 'armed_night', alarm_arm_vacation: 'armed_vacation',
  alarm_arm_custom_bypass: 'armed_custom_bypass', alarm_disarm: 'disarmed', alarm_trigger: 'triggered' };
export function sbxEffect(dom, svc, cur, d, nowIso) {
  const st = cur ? cur.state : null, A = (cur && cur.attributes) || {};
  const num = (x) => { const n = parseFloat(x); return isFinite(n) ? n : null; };
  const clamp = (v) => { const lo = num(A.min), hi = num(A.max); return Math.min(hi == null ? Infinity : hi, Math.max(lo == null ? -Infinity : lo, v)); };
  const fmtN = (v) => String(Number.isInteger(v) ? v : Math.round(v * 1e6) / 1e6);
  const opts = toList(A.options).map(String);
  const isOn = st != null && !['off', 'closed', 'locked', 'idle', 'unavailable', 'unknown', 'standby'].includes(st);
  if (svc === 'toggle' && (SBX_ONOFF.has(dom) || dom === 'cover' || dom === 'valve')) {
    if (dom === 'cover' || dom === 'valve') return sbxEffect(dom, st === 'open' || st === 'opening' ? 'close_' + dom : 'open_' + dom, cur, d, nowIso);
    return sbxEffect(dom, isOn ? 'turn_off' : 'turn_on', cur, d, nowIso);
  }
  switch (dom + '.' + svc) {
    case 'cover.open_cover': return ['open', { current_position: 100, is_closed: false }];
    case 'cover.close_cover': return ['closed', { current_position: 0, is_closed: true }];
    case 'valve.open_valve': return ['open', { current_position: 100 }];
    case 'valve.close_valve': return ['closed', { current_position: 0 }];
    case 'cover.stop_cover': case 'valve.stop_valve': return [st === 'opening' ? 'open' : st === 'closing' ? 'closed' : st, {}];
    case 'cover.set_cover_position': case 'valve.set_valve_position': { const p = num(d.position); return p == null ? null : [p > 0 ? 'open' : 'closed', Object.assign({ current_position: p }, dom === 'cover' ? { is_closed: p === 0 } : {})]; }
    case 'lock.lock': return ['locked', {}];
    case 'lock.unlock': return ['unlocked', {}];
    case 'lock.open': return ['open', {}];
    case 'input_number.set_value': { const v = num(d.value); return v == null ? null : [pyFloat(clamp(v)), {}]; }
    case 'number.set_value': { const v = num(d.value); return v == null ? null : [fmtN(clamp(v)), {}]; }
    case 'input_number.increment': case 'input_number.decrement': {
      const v = num(st), s = num(A.step) || 1;
      return v == null ? null : [pyFloat(clamp(v + (svc === 'increment' ? s : -s))), {}];
    }
    case 'counter.increment': case 'counter.decrement': {
      const v = num(st) || 0, s = num(A.step) || 1, n = v + (svc === 'increment' ? s : -s);
      const lo = num(A.minimum), hi = num(A.maximum);
      return [String(Math.min(hi == null ? Infinity : hi, Math.max(lo == null ? -Infinity : lo, n))), {}];
    }
    case 'counter.reset': return [String(num(A.initial) || 0), {}];
    case 'counter.set_value': { const v = num(d.value); return v == null ? null : [String(v), {}]; }
    case 'input_select.select_option': case 'select.select_option': return d.option == null ? null : [String(d.option), {}];
    case 'input_select.select_first': case 'select.select_first': return opts.length ? [opts[0], {}] : null;
    case 'input_select.select_last': case 'select.select_last': return opts.length ? [opts[opts.length - 1], {}] : null;
    case 'input_select.select_next': case 'select.select_next': case 'input_select.select_previous': case 'select.select_previous': {
      if (!opts.length) return null;
      const i = opts.indexOf(st), step = svc.endsWith('next') ? 1 : -1, cyc = d.cycle !== false;
      let j = i < 0 ? 0 : i + step;
      if (j >= opts.length) j = cyc ? 0 : opts.length - 1;
      if (j < 0) j = cyc ? opts.length - 1 : 0;
      return [opts[j], {}];
    }
    case 'input_text.set_value': case 'text.set_value': return d.value == null ? null : [String(d.value), {}];
    case 'input_datetime.set_datetime': {
      if (d.datetime != null) return [String(d.datetime).replace('T', ' ').slice(0, 19), {}];
      // (0.37.1b5) a time as Home Assistant keeps it (07:05:00), from however it was written ("7:05" became "7:05:00:")
      const hms = (v) => { const t = parseHMS(v); return t ? t.map((x) => String(x).padStart(2, '0')).join(':') : null; };
      if (d.date != null && d.time != null) return [`${d.date} ${hms(d.time) || d.time}`, {}];
      if (d.date != null) return [String(d.date), {}];
      if (d.time != null) { const t = hms(d.time); return t ? [t, {}] : null; }
      return null;
    }
    case 'input_button.press': case 'button.press': return [nowIso, {}];
    case 'light.turn_on': {
      const at = {};
      if (d.brightness != null) at.brightness = num(d.brightness);
      // (after 0.39.0b14) worked out by the steps Home Assistant's own code takes, in their order: 50% is 128 there, and a light over 50% started what
      // 127 didn't. So much brighter or darker, and a color by its name, were passed over
      if (d.brightness_pct != null) at.brightness = pyRound((255 * (num(d.brightness_pct) || 0)) / 100, 0);
      if (d.brightness_step != null || d.brightness_step_pct != null) {
        const now = isOn ? num(A.brightness) || 0 : 0;
        at.brightness = Math.max(0, Math.min(255, d.brightness_step != null ? now + (num(d.brightness_step) || 0) : pyRound(((pyRound((now / 255) * 100, 0) + (num(d.brightness_step_pct) || 0)) / 100) * 255, 0)));
      }
      if (d.white != null && d.white !== true) at.brightness = num(d.white);
      if (d.color_name != null) at.rgb_color = colorRgb(d.color_name);
      ['color_temp_kelvin', 'rgb_color', 'rgbw_color', 'rgbww_color', 'hs_color', 'xy_color', 'effect'].forEach((k) => { if (d[k] != null) at[k] = d[k]; });
      if (at.brightness === 0) return ['off', {}];
      return ['on', at];
    }
    case 'fan.turn_on': return ['on', Object.assign(d.percentage != null ? { percentage: num(d.percentage) } : {}, d.preset_mode != null ? { preset_mode: String(d.preset_mode) } : {})];
    case 'fan.set_percentage': { const p = num(d.percentage); return p == null ? null : [p > 0 ? 'on' : 'off', { percentage: p }]; }
    case 'climate.turn_on': return [toList(A.hvac_modes).find((x) => x !== 'off') || 'heat', {}];
    case 'climate.set_hvac_mode': return d.hvac_mode == null ? null : [String(d.hvac_mode), {}];
    case 'climate.set_temperature': {
      const at = {};
      ['temperature', 'target_temp_high', 'target_temp_low'].forEach((k) => { if (d[k] != null) at[k] = num(d[k]); });
      return [d.hvac_mode != null ? String(d.hvac_mode) : st, at];
    }
    case 'climate.set_preset_mode': return [st, { preset_mode: d.preset_mode }];
    case 'climate.set_fan_mode': return [st, { fan_mode: d.fan_mode }];
    case 'water_heater.set_temperature': return [d.operation_mode != null ? String(d.operation_mode) : st, { temperature: num(d.temperature) }];
    case 'water_heater.set_operation_mode': return d.operation_mode == null ? null : [String(d.operation_mode), {}];
    case 'media_player.media_play': case 'media_player.play_media': return ['playing', {}];
    case 'media_player.media_pause': return ['paused', {}];
    case 'media_player.media_stop': return ['idle', {}];
    case 'media_player.volume_set': return [st, { volume_level: num(d.volume_level) }];
    case 'media_player.volume_mute': return [st, { is_volume_muted: !!d.is_volume_muted }];
    case 'vacuum.start': return ['cleaning', {}];
    case 'vacuum.pause': return ['paused', {}];
    case 'vacuum.stop': return ['idle', {}];
    case 'vacuum.return_to_base': return ['returning', {}];
    default:
      if (dom === 'alarm_control_panel' && SBX_ARM[svc]) return [SBX_ARM[svc], {}];
      if (SBX_ONOFF.has(dom) && svc === 'turn_on') return ['on', {}];
      if (SBX_ONOFF.has(dom) && svc === 'turn_off') return ['off', {}];
      return null;
  }
}
// homeassistant.turn_on and friends, per entity: the entity's own domain's service
export const HA_GENERIC = { cover: { turn_on: 'open_cover', turn_off: 'close_cover', toggle: 'toggle' }, valve: { turn_on: 'open_valve', turn_off: 'close_valve', toggle: 'toggle' },
  lock: { turn_on: 'lock', turn_off: 'unlock' } };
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
