// The sandbox: what runs reached (coverage), everything a person could do here as steps (what Explore tries: reach.js), and the line a
import { SBX_PRESS, toList } from '../constants.js';
import { T } from '../i18n.js';
import { sbxPressAttrs } from './devices.js';

// step is drawn along on the board.
// ---- coverage (0.11.2): what runs reached of each automation and script, every trigger, condition, action and
// branch by its place in the config (its path), with whether it was reached (a condition: seen true, false, both).
// engs: the engines of the runs (each saved check's); items: [{ id, cfg }] (the same config objects the runs had);
// say(kind, x) → words for it
export function sbxCoverage(engs, items, say) {
  const out = [];
  items.forEach(({ id, cfg }) => {
    if (!cfg || typeof cfg !== 'object') return;
    // (0.39.0b16: by Home Assistant's own names for the places in a config, as its traces have them: engine.js, reach)
    const at = engs.map((e) => e.reach[id] || {}), reached = (p) => at.some((r) => r[p]), was = (p, i) => at.some((r) => r[p] && r[p][i]);
    const push = (path, kind, x, extra) => out.push(Object.assign({ id, path, kind, text: say ? say(kind, x) : '' }, extra));
    const cond = (c, path) => { const t = was(path, 0), f = was(path, 1); push(path, 'cond', c, { t, f, hit: t || f }); };
    const conds = (list, path) => toList(list).forEach((c, i) => { if (c && typeof c === 'object') cond(c, `${path}/${i}`); });
    const acts = (list, path) => toList(list).forEach((a, i) => {
      if (!a || typeof a !== 'object' || Array.isArray(a) || a.enabled === false) return;
      const p = `${path}/${i}`;
      if (typeof a.condition === 'string' || a.and || a.or || a.not) { cond(a, p); return; }
      push(p, 'action', a, { hit: reached(p) });
      if (a.choose) {
        toList(a.choose).forEach((o, j) => { if (!o) return; conds(o.conditions, `${p}/choose/${j}/conditions`); push(`${p}/choose/${j}`, 'option', o, { hit: reached(`${p}#${j}`) }); acts(o.sequence, `${p}/choose/${j}/sequence`); });
        if (a.default) { push(`${p}/default`, 'branch', a, { hit: reached(`${p}#default`), branch: 'default' }); acts(a.default, `${p}/default`); }
      }
      if (a.if) {
        conds(a.if, `${p}/if/condition`);
        push(`${p}/then`, 'branch', a, { hit: reached(`${p}#then`), branch: 'then' }); acts(a.then, `${p}/then`);
        if (a.else) { push(`${p}/else`, 'branch', a, { hit: reached(`${p}#else`), branch: 'else' }); acts(a.else, `${p}/else`); }
      }
      if (a.repeat) { conds(a.repeat.while, `${p}/repeat/while`); conds(a.repeat.until, `${p}/repeat/until`); acts(a.repeat.sequence, `${p}/repeat/sequence`); }
      if (a.sequence) acts(a.sequence, `${p}/sequence`);
      if (a.parallel) toList(a.parallel).forEach((b, j) => acts(b && b.sequence !== undefined ? b.sequence : b, `${p}/parallel/${j}/sequence`));
    });
    if (/^automation\./.test(id)) {
      toList(cfg.triggers != null ? cfg.triggers : cfg.trigger).forEach((t, i) => { if (t && typeof t === 'object' && t.enabled !== false) push(`trigger/${i}`, 'trigger', t, { hit: reached(`trigger/${i}`) }); });
      conds(cfg.conditions != null ? cfg.conditions : cfg.condition, 'condition');
      acts(cfg.actions != null ? cfg.actions : cfg.action, 'action');
    } else acts(cfg.sequence, 'sequence');
  });
  return out;
}
// ---- what could be done to a function, each thing as a step (0.11.2; 0.39.0: what Explore's search starts from, reach.js):
// every value Set offers, every press, webhook, tag, sentence, Home Assistant starting, and a day with nothing done
const asVal = (x) => (/^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : x === 'true' ? true : x === 'false' ? false : x);
// a state it can be set to, or a value of one of its attributes (x: { id, attr }), as a step; and what such a step sets, as one name
export const setStep = (x, v) => (x.attr ? { op: 'set', id: x.id, state: null, attrs: { [x.attr]: asVal(v) } } : { op: 'set', id: x.id, state: v });
export const setKey = (s) => (s.attr ? `${s.id}|${s.attr}` : s.attrs && s.state == null ? `${s.id}|${Object.keys(s.attrs).sort().join()}` : s.id);
export const runStep = (x) => ({ op: 'run', id: x.id, conds: true, ti: null, vars: x.vars || {} });
export function sbxTries(ins, iso) {
  const out = [{ step: { op: 'advance', ms: 864e5 }, what: T('sbx_x_day') }];
  ins.ents.forEach((x) => x.vals.forEach((v) => {
    const press = v.v.startsWith(SBX_PRESS), type = press ? v.v.slice(SBX_PRESS.length) : '';
    const step = press ? { op: 'set', id: x.id, state: null, press: true, attrs: sbxPressAttrs(v.v) }
      : setStep(x, v.v);
    out.push({ step, what: T('sbx_x_set', { id: x.id, v: press ? (type || T('sbx_press_now')) : (x.attr ? x.attr + ' ' : '') + v.v }) });
  }));
  ins.presses.forEach((x) => out.push({ step: { op: 'press', key: x.key }, what: x.label }));
  ins.ha.forEach((x) => out.push({ step: { op: 'ha', event: x }, what: x === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts') }));
  ins.hooks.forEach((x) => out.push({ step: { op: 'webhook', id: x.id, method: x.methods[0] || 'POST', data: {} }, what: T('sbx_webhook_called', { id: x.id }) }));
  ins.tags.forEach((x) => out.push({ step: { op: 'tag', tag: x }, what: T('sbx_tag_scanned', { tag: x }) }));
  ins.cals.forEach((x) => x.events.forEach((ev) => out.push({ step: { op: 'calendar', id: x.id, event: ev, summary: T('sbx_cal_summary') }, what: `${x.id}: ${ev}` })));
  (ins.events || []).forEach((x) => out.push({ step: { op: 'event', type: x.type, data: x.data }, what: T('sbx_x_event', { type: x.type }) }));
  (ins.mqtt || []).forEach((x) => out.push({ step: { op: 'mqtt', topic: x.topic, payload: x.payload }, what: T('sbx_x_mqtt', { topic: x.topic }) }));
  (ins.runs || []).filter((x) => !x.inner).forEach((x) => out.push({ step: runStep(x), what: T('sbx_x_run', { name: x.name }) }));
  ins.says.filter((x) => !/\{/.test(x.v)).forEach((x) => out.push({ step: { op: 'say', text: x.v }, what: T('sbx_said', { s: x.v }) }));
  return out;
}
// a right-angled arrow between two boxes that aren't joined on the board (the flow view's temporary boxes), out of
// and into the sides the board's own arrows use (left and right; top and bottom when it runs top to bottom).
// segs are its straight parts, mid is where its step number goes
export const flowPath = (A, B, V) => {
  // worked out left to right; top to bottom swaps x and y on the way in and out
  const sw = (R) => (V ? { x: R.y, y: R.x, w: R.h, h: R.w } : R), pt = (x, y) => (V ? [y, x] : [x, y]);
  const a = sw(A), b = sw(B), ay = a.y + a.h / 2, by = b.y + b.h / 2, G = 26;
  let P;
  if (b.x >= a.x + a.w + 12) { const xm = (a.x + a.w + b.x) / 2; P = [[a.x + a.w, ay], [xm, ay], [xm, by], [b.x, by]]; }
  else if (b.x + b.w <= a.x - 12) { const xm = (a.x + b.x + b.w) / 2; P = [[a.x, ay], [xm, ay], [xm, by], [b.x + b.w, by]]; }
  else { const xo = Math.max(a.x + a.w, b.x + b.w) + G; P = [[a.x + a.w, ay], [xo, ay], [xo, by], [b.x + b.w, by]]; }
  P = P.map(([x, y]) => pt(x, y));
  const r = (v) => Math.round(v * 10) / 10;
  const segs = P.slice(1).map((q, i) => [P[i][0], P[i][1], q[0], q[1]]);
  return { d: 'M' + P.map(([x, y]) => `${r(x)},${r(y)}`).join(' L'), mid: [(P[1][0] + P[2][0]) / 2, (P[1][1] + P[2][1]) / 2], segs };
};
// how many of the boxes a path runs through
export const flowCrossings = (segs, rects) => rects.filter((o) => segs.some(([x0, y0, x1, y1]) => Math.max(x0, x1) > o.x + 2 && Math.min(x0, x1) < o.x + o.w - 2
  && Math.max(y0, y1) > o.y + 2 && Math.min(y0, y1) < o.y + o.h - 2)).length;
