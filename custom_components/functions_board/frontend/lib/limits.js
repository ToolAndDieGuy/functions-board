// How much of the board's own data there can be (0.39.0b9), and saying so in numbers. The integration refuses more than this when it
// is written (const.py: a static rule holds the two equal); the page keeps no more than this of what it reads.
import { T } from './i18n.js';

// one check: its starting states, steps, answers, expectations, and the automations and scripts it runs
export const CHECK_MAX = { start: 300, steps: 100, answers: 50, expect: 100, items: 300 };
// ... and one of its starting states, in characters of JSON (lib/sandbox/start.js): an attribute up to this long is always kept, one longer when the run went
// by its entity, a list of options (what a select is set up with) either way, and all of them together up to START_BYTES. What isn't kept is named
export const START_MAX = CHECK_MAX.start;
export const START_ATTR = 400;
export const START_SET_UP = 3000;
export const START_BYTES = 32000;
// ... and what led up to it, the last of it first: how far back a check can be edited to wait and still be told. What there is no room for isn't known
export const START_WAS = 8000;
// ... and of how far each of its runs had come
export const START_RAN = 8000;
// one function's layout: the lists in it, by where they are
export const LAYOUT_MAX = { pins: 200, 'panel.groups': 50, 'panel.presets': 30, dismissed: 500, tools: 100 };
// (0.39.0b11) the things one run of a check can have been given and still be told to the integration (one that acts on a whole big home
// by its label could have more): its answer stays this page's own
export const GIVEN_MAX = 2000;
// (after 0.39.2) the recorded changes one replay plays. It was 2,000, when each was asked about by itself; a CO2 sensor says something every half minute, so that wasn't a day
export const REPLAY_MAX = 10000;

// what a check holds too much of: [{ what, n, most }]
export function checkOver(c) {
  if (!c || typeof c !== 'object') return [];
  const n = (k) => (k === 'start' ? Object.keys(c.start && typeof c.start === 'object' ? c.start : {}).length : Array.isArray(c[k]) ? c[k].length : 0);
  return Object.keys(CHECK_MAX).filter((k) => n(k) > CHECK_MAX[k]).map((k) => ({ what: k, n: n(k), most: CHECK_MAX[k] }));
}
const size = (n) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10} MB` : `${Math.ceil(n / 1000)} KB`);
// what there would be too much of, said: over: the integration's answer (or checkOver's), [{ what, n, most }]
export function overSaid(over) {
  const SAY = {
    checks: (n, most) => T('lim_checks', { n, most }), rules: (n, most) => T('lim_rules', { n, most }), start: (n, most) => T('lim_start', { n, most }), steps: (n, most) => T('lim_steps', { n, most }),
    answers: (n, most) => T('lim_answers', { n, most }), expect: (n, most) => T('lim_expect', { n, most }), items: (n, most) => T('lim_items', { n, most }),
    pins: (n, most) => T('lim_pins', { n, most }), 'panel.groups': (n, most) => T('lim_groups', { n, most }), 'panel.presets': (n, most) => T('lim_presets', { n, most }), dismissed: (n, most) => T('lim_dismissed', { n, most }), tools: (n, most) => T('lim_tools', { n, most }),
    checks_bytes: (n, most) => T('lim_checks_bytes', { n, most }), all_checks_bytes: (n, most) => T('lim_all_checks_bytes', { n, most }), layout_bytes: (n, most) => T('lim_layout_bytes', { n, most }), data_bytes: (n, most) => T('lim_data_bytes', { n, most }),
  };
  return (over || []).map((o) => { const by = /bytes$/.test(o.what) ? size : (x) => x; return SAY[o.what] ? SAY[o.what](by(o.n), by(o.most)) : `${o.what}: ${o.n} / ${o.most}`; }).join('; ');
}
