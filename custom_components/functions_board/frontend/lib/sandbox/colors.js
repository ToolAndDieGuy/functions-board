// Colors as Home Assistant has them (homeassistant/util/color.py): those it knows by name, and one way of telling a color from another, with
// its own arithmetic, step by step (every rounding decides what a trigger sees): tests/diff/test_lights.py holds all of it to its own
import { pyRound } from './values.js';

export const COLOR_NAMES = {
  aliceblue: 'f0f8ff', antiquewhite: 'faebd7', aqua: '00ffff', aquamarine: '7fffd4', azure: 'f0ffff', beige: 'f5f5dc', bisque: 'ffe4c4',
  black: '000000', blanchedalmond: 'ffebcd', blue: '0000ff', blueviolet: '8a2be2', brown: 'a52a2a', burlywood: 'deb887', cadetblue: '5f9ea0',
  chartreuse: '7fff00', chocolate: 'd2691e', coral: 'ff7f50', cornflowerblue: '6495ed', cornsilk: 'fff8dc', crimson: 'dc143c', cyan: '00ffff',
  darkblue: '00008b', darkcyan: '008b8b', darkgoldenrod: 'b8860b', darkgray: 'a9a9a9', darkgreen: '006400', darkgrey: 'a9a9a9', darkkhaki: 'bdb76b',
  darkmagenta: '8b008b', darkolivegreen: '556b2f', darkorange: 'ff8c00', darkorchid: '9932cc', darkred: '8b0000', darksalmon: 'e9967a',
  darkseagreen: '8fbc8f', darkslateblue: '483d8b', darkslategray: '2f4f4f', darkslategrey: '2f4f4f', darkturquoise: '00ced1', darkviolet: '9400d3',
  deeppink: 'ff1493', deepskyblue: '00bfff', dimgray: '696969', dimgrey: '696969', dodgerblue: '1e90ff', firebrick: 'b22222', floralwhite: 'fffaf0',
  forestgreen: '228b22', fuchsia: 'ff00ff', gainsboro: 'dcdcdc', ghostwhite: 'f8f8ff', gold: 'ffd700', goldenrod: 'daa520', gray: '808080',
  green: '008000', greenyellow: 'adff2f', grey: '808080', honeydew: 'f0fff0', hotpink: 'ff69b4', indianred: 'cd5c5c', indigo: '4b0082',
  ivory: 'fffff0', khaki: 'f0e68c', lavender: 'e6e6fa', lavenderblush: 'fff0f5', lawngreen: '7cfc00', lemonchiffon: 'fffacd', lightblue: 'add8e6',
  lightcoral: 'f08080', lightcyan: 'e0ffff', lightgoldenrodyellow: 'fafad2', lightgray: 'd3d3d3', lightgreen: '90ee90', lightgrey: 'd3d3d3',
  lightpink: 'ffb6c1', lightsalmon: 'ffa07a', lightseagreen: '20b2aa', lightskyblue: '87cefa', lightslategray: '778899', lightslategrey: '778899',
  lightsteelblue: 'b0c4de', lightyellow: 'ffffe0', lime: '00ff00', limegreen: '32cd32', linen: 'faf0e6', magenta: 'ff00ff', maroon: '800000',
  mediumaquamarine: '66cdaa', mediumblue: '0000cd', mediumorchid: 'ba55d3', mediumpurple: '9370db', mediumseagreen: '3cb371',
  mediumslateblue: '7b68ee', mediumspringgreen: '00fa9a', mediumturquoise: '48d1cc', mediumvioletred: 'c71585', midnightblue: '191970',
  mintcream: 'f5fffa', mistyrose: 'ffe4e1', moccasin: 'ffe4b5', navajowhite: 'ffdead', navy: '000080', navyblue: '000080', oldlace: 'fdf5e6',
  olive: '808000', olivedrab: '6b8e23', orange: 'ffa500', orangered: 'ff4500', orchid: 'da70d6', palegoldenrod: 'eee8aa', palegreen: '98fb98',
  paleturquoise: 'afeeee', palevioletred: 'db7093', papayawhip: 'ffefd5', peachpuff: 'ffdab9', peru: 'cd853f', pink: 'ffc0cb', plum: 'dda0dd',
  powderblue: 'b0e0e6', purple: '800080', red: 'ff0000', rosybrown: 'bc8f8f', royalblue: '4169e1', saddlebrown: '8b4513', salmon: 'fa8072',
  sandybrown: 'f4a460', seagreen: '2e8b57', seashell: 'fff5ee', sienna: 'a0522d', silver: 'c0c0c0', skyblue: '87ceeb', slateblue: '6a5acd',
  slategray: '708090', slategrey: '708090', snow: 'fffafa', springgreen: '00ff7f', steelblue: '4682b4', tan: 'd2b48c', teal: '008080',
  thistle: 'd8bfd8', tomato: 'ff6347', turquoise: '40e0d0', violet: 'ee82ee', wheat: 'f5deb3', white: 'ffffff', whitesmoke: 'f5f5f5',
  yellow: 'ffff00', yellowgreen: '9acd32', homeassistant: '18bcf2',
};
// a name as red, green and blue; one it doesn't know is white, as there
export const colorRgb = (name) => { const h = COLOR_NAMES[String(name).replace(/ /g, '').toLowerCase()] || 'ffffff'; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };

const whole = (x) => pyRound(x, 0);
export function rgbXy([r, g, b]) {
  if (r + g + b === 0) return [0, 0];
  const lin = (c) => (c / 255 > 0.04045 ? ((c / 255 + 0.055) / (1.0 + 0.055)) ** 2.4 : c / 255 / 12.92), [R, G, B] = [lin(r), lin(g), lin(b)];
  const X = R * 0.664511 + G * 0.154324 + B * 0.162028, Y = R * 0.283881 + G * 0.668433 + B * 0.047685, Z = R * 0.000088 + G * 0.072310 + B * 0.986039;
  return [pyRound(X / (X + Y + Z), 3), pyRound(Y / (X + Y + Z), 3)];
}
export function xyRgb([x, y0]) {
  const y = Math.max(y0, 1e-11), Y = 1, X = (Y / y) * x, Z = (Y / y) * (1 - x - y);
  let c = [X * 1.656492 - Y * 0.354851 - Z * 0.255038, -X * 0.707196 + Y * 1.655397 + Z * 0.036152, X * 0.051713 - Y * 0.121364 + Z * 1.011530];
  c = c.map((v) => Math.max(0, v <= 0.0031308 ? 12.92 * v : (1.0 + 0.055) * v ** (1.0 / 2.4) - 0.055));
  const m = Math.max(...c);
  return (m > 1 ? c.map((v) => v / m) : c).map((v) => Math.trunc(v * 255));
}
// (Python's colorsys, in its order)
export function rgbHs(c) {
  const [r, g, b] = c.map((x) => x / 255.0), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  if (hi === lo) return [0, 0];
  const s = d / hi, rc = (hi - r) / d, gc = (hi - g) / d, bc = (hi - b) / d, h = (r === hi ? bc - gc : g === hi ? 2.0 + rc - bc : 4.0 + gc - rc) / 6.0;
  return [pyRound((h < 0 ? (h % 1.0) + 1.0 : h % 1.0) * 360, 3), pyRound(s * 100, 3)];
}
export function hsRgb([H, S]) {
  const h = H / 360, s = S / 100, v = 1;
  if (s === 0) return [255, 255, 255];
  const i = Math.trunc(h * 6.0), f = h * 6.0 - i, p = v * (1.0 - s), q = v * (1.0 - s * f), t = v * (1.0 - s * (1.0 - f));
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6].map((x) => whole(x * 255));
}
export const hsXy = (hs) => rgbXy(hsRgb(hs));
export const xyHs = (xy) => rgbHs(xyRgb(xy));
const matched = (from, to) => { const m = Math.max(...to), k = m === 0 ? 0 : Math.max(...from) / m; return to.map((x) => whole(x * k)); };
export function rgbRgbw(c) { const w = Math.min(...c); return matched(c, [...c.map((x) => x - w), w]); }
export const rgbwRgb = (c) => matched(c, c.slice(0, 3).map((x) => x + c[3]));
const mired = (x) => Math.floor(1000000 / x), kept = (x) => Math.min(Math.max(x, 0), 255);
export function kelvinRgb(k) {
  const t = Math.min(Math.max(k, 1000), 40000) / 100.0;
  return [t <= 66 ? 255 : kept(329.698727446 * (t - 60) ** -0.1332047592), kept(t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492),
    t >= 66 ? 255 : t <= 19 ? 0 : kept(138.5177312231 * Math.log(t - 10) - 305.0447927307)];
}
export const kelvinHs = (k) => rgbHs(kelvinRgb(k));
// (lo, hi: the warmest and the coldest the light can be)
export function rgbRgbww(c, lo, hi) {
  const min = mired(hi), w = kelvinRgb(mired(min + (mired(lo) - min) / 2)), level = Math.min(...c.map((x, i) => (w[i] ? x / w[i] : 0)));
  return matched(c, [...c.map((x, i) => x - w[i] * level), whole(level * 255), whole(level * 255)]);
}
export function rgbwwRgb(c, lo, hi) {
  const min = mired(hi), [cw, ww] = [c[3], c[4]], at = min + (cw + ww ? ww / (cw + ww) : 0.5) * (mired(lo) - min), w = kelvinRgb(at ? mired(at) : 0), level = Math.max(cw, ww) / 255;
  return matched(c, c.slice(0, 3).map((x, i) => x + w[i] * level));
}
export function kelvinRgbww(k, bright, lo, hi) {
  const min = mired(hi), max = mired(lo), t = mired(Math.min(Math.max(k, lo), hi));
  if (max === min) return [0, 0, 0, 0, bright];
  const cold = ((max - t) / (max - min)) * bright;
  return [0, 0, 0, whole(cold), whole(bright - cold)];
}
export function xyKelvin([x, y], lo, hi) {
  const n = (x - 0.3320) / (0.1858 - y), k = 0.1858 - y === 0 ? hi : Math.trunc(437 * n ** 3 + 3601 * n ** 2 + 6861 * n + 5517);
  return Math.max(lo, Math.min(hi, k));
}
