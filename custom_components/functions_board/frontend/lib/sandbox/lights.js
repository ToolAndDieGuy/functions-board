// The sandbox: what turning on a light comes to (after 0.39.0b15). An outside audit found, in two rounds, seven things a light was told that came
// out otherwise here than at home, each a field worked out by itself. So it is the whole of it now, in Home Assistant's own order
// (homeassistant/components/light: the schema in const.py, process_turn_on_params and filter_turn_on_params in helper.py, state_attributes in
// entity.py): what it is told is read as the service reads it, made into what this light can do, and what it is then is told in every way a
// light tells it, in one change. tests/diff/test_lights.py holds it to that code, on a light that is at once what it is told.
import { toList } from '../constants.js';
import { colorRgb, hsRgb, hsXy, kelvinHs, kelvinRgbww, rgbHs, rgbRgbw, rgbRgbww, rgbXy, rgbwRgb, rgbwwRgb, xyHs, xyKelvin, xyRgb } from './colors.js';
import { pyNumber, pyRound } from './values.js';

const COLOR = ['profile', 'color_name', 'color_temp_kelvin', 'hs_color', 'rgb_color', 'rgbw_color', 'rgbww_color', 'xy_color', 'white'], BRIGHT = ['brightness', 'brightness_pct', 'brightness_step', 'brightness_step_pct'];
const MODES = ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'], TOLD = ['color_mode', 'color_temp_kelvin', 'hs_color', 'rgb_color', 'xy_color', 'rgbw_color', 'rgbww_color'];
// what goes with a light that is on, and is nothing while it is off: the light itself remembers it
const LIT = ['brightness', ...TOLD, 'effect'];
export const lightOut = (A, attrs) => LIT.forEach((k) => { if (k in A && !(k in attrs)) A[k] = null; });
export const lightBack = (A, attrs, was) => LIT.forEach((k) => { if (!(k in attrs) && was[k] != null) A[k] = was[k]; });
// Python's int() and float() of a value (a number has its part after the point cut off; a text must be whole): null where it has none
const real = (v) => (typeof v === 'boolean' ? +v : typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' ? pyNumber(v) : null);
const int = (v) => { const n = real(v); return n == null || (typeof v === 'string' && !/^\s*[-+]?\d+(_\d+)*\s*$/.test(v)) ? null : Math.trunc(n); };
const clamp = (n, lo, hi) => (n == null ? null : Math.max(lo, Math.min(hi, n))), within = (n, lo, hi) => (n == null || n < lo || n > hi ? null : n);
const all = (v, reads) => { const l = Array.isArray(v) && v.length === reads.length ? v.map((x, i) => reads[i](x)) : [null]; return l.includes(null) ? null : l; };
const byte = (v) => within(int(v), 0, 255), part = (hi) => (v) => within(real(v), 0, hi);
const READ = {
  brightness: (v) => clamp(int(v), 0, 255), brightness_pct: part(100), brightness_step: (v) => clamp(int(v), -255, 255), brightness_step_pct: (v) => clamp(real(v), -100, 100),
  color_name: String, profile: String, effect: String, color_temp_kelvin: (v) => within(int(v), 0, Infinity), white: (v) => (v === true ? true : clamp(int(v), 0, 255)),
  hs_color: (v) => all(v, [part(360), part(100)]), xy_color: (v) => all(v, [part(1), part(1)]),
  rgb_color: (v) => all(v, Array(3).fill(byte)), rgbw_color: (v) => all(v, Array(4).fill(byte)), rgbww_color: (v) => all(v, Array(5).fill(byte)),
};
// what the service reads of this → { p: each of its fields, as a value }, or { bad: what it refuses, in its words } (one it doesn't take, or
// two that say the same thing)
export function lightAsked(d) {
  const p = {}, has = (l) => l.filter((k) => d[k] != null), two = [COLOR, BRIGHT].map(has).find((l) => l.length > 1);
  if (two) return { bad: two.join(' + ') };
  for (const k of Object.keys(READ)) {
    if (d[k] == null) continue;
    p[k] = READ[k](d[k]);
    if (p[k] == null) return { bad: `${k}: ${typeof d[k] === 'object' ? JSON.stringify(d[k]) : d[k]}` };
  }
  return { p };
}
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
  color_temp: (v) => Object.assign(TELL.hs(kelvinHs(v)), { color_temp_kelvin: v }),
  white: () => ({}),
};
// what a light is once it is told to turn on so (d: what a call says; cur: what it is; was: what it was when it was last on, if it went off here) → [state, the attributes that change, { vague: those
// of them that can't be known here }]. What it can do is what it says itself (supported_color_modes, which Home Assistant has for each)
export function lightOn(cur, d, was) {
  const A = (cur && cur.attributes) || {}, on = !!cur && cur.state === 'on', { p } = lightAsked(d), modes = toList(A.supported_color_modes).map(String), known = modes.length > 0, can = new Set(modes), R = range(A);
  if (!p) return null;
  const vague = new Set(), lit = real(on || !was || A.brightness != null ? A.brightness : was.brightness);
  // (a profile is a line in a file of the home's: a color and a brightness that only it knows)
  if (p.profile != null) ['brightness', ...TOLD].forEach((k) => vague.add(k));
  if (p.brightness_step != null || p.brightness_step_pct != null) {
    const now = on && lit ? lit : 0;
    p.brightness = clamp(p.brightness_step != null ? now + p.brightness_step : pyRound(((pyRound((now / 255) * 100, 0) + p.brightness_step_pct) / 100) * 255, 0), 0, 255);
  }
  if (p.color_name != null) p.rgb_color = colorRgb(p.color_name);
  if (p.brightness_pct != null) p.brightness = pyRound((255 * p.brightness_pct) / 100, 0);
  // (no color, or a way of telling it that this light doesn't have: as the nearest it has)
  const give = (k) => { const v = p[k]; delete p[k]; return v; };
  if (known) {
    if (p.color_temp_kelvin != null && !can.has('color_temp')) {
      const k = give('color_temp_kelvin');
      if (can.has('rgbww')) p.rgbww_color = kelvinRgbww(k, p.brightness != null ? p.brightness : lit || 255, ...R); else if (MODES.some((m) => can.has(m))) p.hs_color = kelvinHs(k);
    }
    if (p.hs_color && !can.has('hs')) Object.assign(p, toMode(null, give('hs_color'), null, can, R));
    else if (p.rgb_color && !can.has('rgb')) Object.assign(p, toMode(give('rgb_color'), null, null, can, R));
    else if (p.xy_color && !can.has('xy')) Object.assign(p, toMode(null, null, give('xy_color'), can, R));
    else if (p.rgbw_color && !can.has('rgbw')) Object.assign(p, toMode(rgbwRgb(give('rgbw_color')), null, null, can, R));
    else if (p.rgbww_color && !can.has('rgbww')) Object.assign(p, toMode(rgbwwRgb(give('rgbww_color'), ...R), null, null, can, R));
  }
  if (p.white === true) p.white = lit;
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
    TOLD.forEach((k) => { if (k in A) at[k] = null; });
    if (known) {
      at.color_mode = mode;
      if (can.has('color_temp')) at.color_temp_kelvin = null;
      ['rgbw', 'rgbww'].forEach((m) => { if (can.has(m)) at[m + '_color'] = null; });
      if (white) ['hs_color', 'rgb_color', 'xy_color'].forEach((k) => { at[k] = null; });
    } else if ('color_mode' in A) at.color_mode = mode;
    Object.assign(at, TELL[mode](mode === 'color_temp' ? p.color_temp_kelvin : p[mode + '_color'], R));
    // (its warmest and coldest white are told only by a light that has a color temperature)
    if ((mode === 'rgbww' || can.has('rgbww')) && A.min_color_temp_kelvin == null) ['hs_color', 'rgb_color', 'xy_color', 'rgbww_color'].forEach((k) => vague.add(k));
  }
  // (it was off before anything here was known of it: it comes on as it was the last time, and only it knows how)
  if (known && !on && !was) {
    if (!('brightness' in at) && real(A.brightness) == null && modes.some((m) => m !== 'onoff')) vague.add('brightness');
    if (!mode && A.color_mode == null && modes.some((m) => MODES.includes(m) || m === 'color_temp')) TOLD.forEach((k) => vague.add(k));
  }
  return ['on', at, { vague: [...vague] }];
}
