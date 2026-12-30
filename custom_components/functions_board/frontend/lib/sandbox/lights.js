// The sandbox: what turning on a light comes to (after 0.39.0b15). An outside audit found, in two rounds, seven things a light was told that came
// out otherwise here than at home, each a field worked out by itself. So it is the whole of it now, in Home Assistant's own order
// (homeassistant/components/light: the schema in const.py, process_turn_on_params and filter_turn_on_params in helper.py, state_attributes in
// entity.py): what it is told is read as the service reads it, made into what this light can do, and what it is then is told in every way a
// light tells it, in one change. tests/diff/test_lights.py holds it to that code, on a light that is at once what it is told.
import { toList } from '../constants.js';
import { asked } from './asked.js';
import { colorRgb, hsRgb, hsXy, kelvinHs, kelvinRgbww, rgbHs, rgbRgbw, rgbRgbww, rgbXy, rgbwRgb, rgbwwRgb, xyHs, xyKelvin, xyRgb } from './colors.js';
import { pyNumber, pyRound } from './values.js';

const MODES = ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'], TOLD = ['color_mode', 'color_temp_kelvin', 'hs_color', 'rgb_color', 'xy_color', 'rgbw_color', 'rgbww_color'];
// what goes with a light that is on, and is nothing while it is off: the light itself remembers it
export const LIT = ['brightness', ...TOLD, 'effect'];
export const lightOut = (A, attrs) => LIT.forEach((k) => { if (k in A && !(k in attrs)) A[k] = null; });
export const lightBack = (A, attrs, was) => LIT.forEach((k) => { if (!(k in attrs) && was[k] != null) A[k] = was[k]; });
const real = (v) => (typeof v === 'boolean' ? +v : typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' ? pyNumber(v) : null);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const range = (A) => [real(A.min_color_temp_kelvin) || 2000, real(A.max_color_temp_kelvin) || 6500];
// a color as another way of telling it, for a light that can be told that: the first of these it has
function toMode(rgb, hs, xy, can, [lo, hi]) {
  const order = xy ? ['hs', 'rgb', 'rgbw', 'rgbww', 'color_temp'] : ['rgb', 'rgbw', 'rgbww', 'hs', 'xy', 'color_temp'], m = order.find((x) => can.has(x));
  if (!m) return {};
  const c = rgb || (hs ? hsRgb(hs) : xyRgb(xy));
  return { hs: () => ({ hs_color: xy ? xyHs(xy) : rgbHs(c) }), rgb: () => ({ rgb_color: c }), rgbw: () => ({ rgbw_color: rgbRgbw(c) }), rgbww: () => ({ rgbww_color: rgbRgbww(c, lo, hi) }),
    xy: () => ({ xy_color: rgbXy(c) }), color_temp: () => ({ color_temp_kelvin: xyKelvin(xy || rgbXy(c), lo, hi) }) }[m]();
}
// a color in each way a light tells it. mode: the one it is told in
const TELL = {
  hs: (v) => ({ hs_color: v.map((x) => pyRound(x, 3)), rgb_color: hsRgb(v), xy_color: hsXy(v) }),
  xy: (v) => ({ hs_color: xyHs(v), rgb_color: xyRgb(v), xy_color: v.map((x) => pyRound(x, 6)) }),
  rgb: (v) => ({ hs_color: rgbHs(v), rgb_color: v, xy_color: rgbXy(v) }),
  rgbw: (v) => Object.assign(TELL.rgb(rgbwRgb(v)), { rgbw_color: v }),
  rgbww: (v, [lo, hi]) => Object.assign(TELL.rgb(rgbwwRgb(v, lo, hi)), { rgbww_color: v }),
  // (of no temperature at all it tells no color)
  color_temp: (v) => Object.assign(v ? TELL.hs(kelvinHs(v)) : { hs_color: null, rgb_color: null, xy_color: null }, { color_temp_kelvin: v }),
  white: () => ({}),
};
// what a light is once it is told to turn on so (d: what a call says; cur: what it is; was: what it was when it was last on, if it went off here) → [state, the attributes that change, { vague: those
// of them that can't be known here }]. What it can do is what it says itself (supported_color_modes, which Home Assistant has for each)
export function lightOn(cur, d, was) {
  const A = (cur && cur.attributes) || {}, on = !!cur && cur.state === 'on', { p } = asked('light.turn_on', d), modes = toList(A.supported_color_modes).map(String), known = modes.length > 0, can = new Set(modes), R = range(A);
  if (!p) return null;
  const vague = new Set(), own = (k) => Object.prototype.hasOwnProperty.call(A, k);
  // (read only where it counts: what comes of what isn't known isn't known either)
  const lit = () => real(on || !was || A.brightness != null ? A.brightness : was.brightness);
  // (a profile is a line in a file of the home's: a color and a brightness that only it knows)
  if (p.profile != null) ['brightness', ...TOLD].forEach((k) => vague.add(k));
  if (p.brightness_step != null || p.brightness_step_pct != null) {
    const now = on ? lit() || 0 : 0;
    p.brightness = clamp(p.brightness_step != null ? now + p.brightness_step : pyRound(((pyRound((now / 255) * 100, 0) + p.brightness_step_pct) / 100) * 255, 0), 0, 255);
  }
  if (p.color_name != null) p.rgb_color = colorRgb(p.color_name);
  if (p.brightness_pct != null) p.brightness = pyRound((255 * p.brightness_pct) / 100, 0);
  // (no color, or a way of telling it that this light doesn't have: as the nearest it has)
  const give = (k) => { const v = p[k]; delete p[k]; return v; };
  if (known) {
    if (p.color_temp_kelvin != null && !can.has('color_temp')) {
      const k = give('color_temp_kelvin');
      if (can.has('rgbww')) p.rgbww_color = kelvinRgbww(k, p.brightness != null ? p.brightness : lit() || 255, ...R); else if (MODES.some((m) => can.has(m))) p.hs_color = kelvinHs(k);
    }
    if (p.hs_color && !can.has('hs')) Object.assign(p, toMode(null, give('hs_color'), null, can, R));
    else if (p.rgb_color && !can.has('rgb')) Object.assign(p, toMode(give('rgb_color'), null, null, can, R));
    else if (p.xy_color && !can.has('xy')) Object.assign(p, toMode(null, null, give('xy_color'), can, R));
    else if (p.rgbw_color && !can.has('rgbw')) Object.assign(p, toMode(rgbwRgb(give('rgbw_color')), null, null, can, R));
    else if (p.rgbww_color && !can.has('rgbww')) Object.assign(p, toMode(rgbwwRgb(give('rgbww_color'), ...R), null, null, can, R));
  }
  if (p.white === true) p.white = lit();
  if ('white' in p && can.has('white') && p.brightness != null) p.white = give('brightness');
  if (p.brightness === 0 || p.white === 0) return ['off', {}, {}];
  const at = {}, named = MODES.concat('color_temp').find((m) => p[m === 'color_temp' ? 'color_temp_kelvin' : m + '_color'] != null), white = 'white' in p && (can.has('white') || !known);
  const mode = white ? 'white' : named && (!known || can.has(named)) ? named : null;
  // (what it can't do, it isn't told)
  if (p.brightness != null && (!known || modes.some((m) => m !== 'onoff'))) at.brightness = p.brightness;
  if (p.effect != null && (A.supported_features == null || (real(A.supported_features) & 4))) at.effect = p.effect;
  if (white && can.has('white') && p.white != null) at.brightness = p.white;
  // (a light that doesn't say what it can do: a white level may be anything to it, and a color too, unless it has told one)
  if (!known && 'white' in p) vague.add('brightness');
  if (!known && ('white' in p || (named && !TOLD.some((k) => A[k] != null)))) TOLD.forEach((k) => vague.add(k));
  if (mode && !(white && !known)) {
    TOLD.forEach((k) => { if (own(k)) at[k] = null; });
    if (known) {
      at.color_mode = mode;
      if (can.has('color_temp')) at.color_temp_kelvin = null;
      ['rgbw', 'rgbww'].forEach((m) => { if (can.has(m)) at[m + '_color'] = null; });
      if (white) ['hs_color', 'rgb_color', 'xy_color'].forEach((k) => { at[k] = null; });
    } else if (own('color_mode')) at.color_mode = mode;
    Object.assign(at, TELL[mode](mode === 'color_temp' ? p.color_temp_kelvin : p[mode + '_color'], R));
    // (its warmest and coldest white are told only by a light that has a color temperature)
    if ((mode === 'rgbww' || can.has('rgbww')) && A.min_color_temp_kelvin == null) ['hs_color', 'rgb_color', 'xy_color', 'rgbww_color'].forEach((k) => vague.add(k));
  }
  // (it was off before anything here was known of it: it comes on as it was the last time, and only it knows how)
  if (known && !on && !was) {
    if (!('brightness' in at) && real(A.brightness) == null && modes.some((m) => m !== 'onoff')) vague.add('brightness');
    if (!('effect' in at) && A.effect == null && (own('effect') || (real(A.supported_features) & 4))) vague.add('effect');
    if (!mode && A.color_mode == null) {
      if (modes.some((m) => MODES.includes(m) || m === 'color_temp')) TOLD.forEach((k) => vague.add(k)); else if (modes.length > 1) vague.add('color_mode');
      if (modes.length === 1 && own('color_mode')) { at.color_mode = modes[0]; vague.delete('color_mode'); }
    }
  }
  return ['on', at, { vague: [...vague] }];
}
