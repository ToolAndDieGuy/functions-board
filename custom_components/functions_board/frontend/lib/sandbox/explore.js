// The sandbox: what runs reached (coverage), everything a person could do here tried one by one (Explore), and the line a
import { SBX_PRESS, toList } from '../constants.js';
import { T } from '../i18n.js';
import { sbxDoStep } from './checks.js';
import { sbxPressAttrs } from './devices.js';

// step is drawn along on the board.
// ---- coverage (0.11.2): what runs reached of each automation and script, every trigger, condition, action and
// branch by its place in the config (its path), with whether it was reached (a condition: seen true, false, both).
// engs: the engines of the runs (each saved check's); items: [{ id, cfg }] (the same config objects the runs had);
// say(kind, x) → words for it
export function sbxCoverage(engs, items, say) {
  const out = [];
  const reached = (x) => engs.some((e) => e.hit.has(x));
  const res = (x) => engs.reduce((acc, e) => { const r = e.cres.get(x) || {}; Object.keys(r).forEach((k) => { if (r[k]) acc[k] = true; }); return acc; }, {});
  items.forEach(({ id, cfg }) => {
    if (!cfg || typeof cfg !== 'object') return;
    const push = (path, kind, x, extra) => out.push(Object.assign({ id, path, kind, text: say ? say(kind, x) : '' }, extra));
    const cond = (c, path) => { const r = res(c); push(path, 'cond', c, { t: !!r.t, f: !!r.f, hit: !!(r.t || r.f) }); };
    const conds = (list, path) => toList(list).forEach((c, i) => { if (c && typeof c === 'object') cond(c, `${path}/${i}`); });
    const acts = (list, path) => toList(list).forEach((a, i) => {
      if (!a || typeof a !== 'object' || Array.isArray(a) || a.enabled === false) return;
      const at = `${path}/${i}`;
      if (typeof a.condition === 'string' || a.and || a.or || a.not) { cond(a, at); return; }
      push(at, 'action', a, { hit: reached(a) });
      if (a.choose) {
        toList(a.choose).forEach((o, j) => { if (!o) return; conds(o.conditions, `${at}/choose/${j}/if`); push(`${at}/choose/${j}`, 'option', o, { hit: reached(o) }); acts(o.sequence, `${at}/choose/${j}`); });
        if (a.default) { push(`${at}/default`, 'branch', a, { hit: !!res(a).default, branch: 'default' }); acts(a.default, `${at}/default`); }
      }
      if (a.if) {
        conds(a.if, `${at}/if`);
        push(`${at}/then`, 'branch', a, { hit: !!res(a).then, branch: 'then' }); acts(a.then, `${at}/then`);
        if (a.else) { push(`${at}/else`, 'branch', a, { hit: !!res(a).else, branch: 'else' }); acts(a.else, `${at}/else`); }
      }
      if (a.repeat) { conds(a.repeat.while, `${at}/while`); conds(a.repeat.until, `${at}/until`); acts(a.repeat.sequence, `${at}/repeat`); }
      if (a.sequence) acts(a.sequence, `${at}/seq`);
      if (a.parallel) toList(a.parallel).forEach((b, j) => acts(b && b.sequence !== undefined ? b.sequence : b, `${at}/par/${j}`));
    });
    if (/^automation\./.test(id)) {
      toList(cfg.triggers != null ? cfg.triggers : cfg.trigger).forEach((t, i) => { if (t && typeof t === 'object' && t.enabled !== false) push(`t/${i}`, 'trigger', t, { hit: engs.some((e) => e.fired.has(id + '#' + i)) }); });
      conds(cfg.conditions != null ? cfg.conditions : cfg.condition, 'c');
      acts(cfg.actions != null ? cfg.actions : cfg.action, 'a');
    } else acts(cfg.sequence, 'a');
  });
  return out;
}
// ---- the explorer (0.11.2): from the same start, each thing you could do on its own (every value Set offers, every
// press, webhook, tag, sentence, Home Assistant starting, and a day with nothing done), then the clock run on to
// what that set going, up to a day. For each: what started, what was called, what changed. Then what looks wrong:
// automations nothing started, conditions never true, two automations fighting over one entity, loops, calls
// whose effect it doesn't know. mk() → a new engine, not started; o: { max, onProgress(i, n), stopped() }
export function sbxTries(ins, iso) {
  const asVal = (x) => (/^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : x === 'true' ? true : x === 'false' ? false : x);
  const out = [{ step: { op: 'advance', ms: 864e5 }, what: T('sbx_x_day') }];
  ins.ents.forEach((x) => x.vals.forEach((v) => {
    const press = v.v.startsWith(SBX_PRESS), type = press ? v.v.slice(SBX_PRESS.length) : '';
    const step = press ? { op: 'set', id: x.id, state: null, press: true, attrs: sbxPressAttrs(v.v) }
      : x.attr ? { op: 'set', id: x.id, state: null, attrs: { [x.attr]: asVal(v.v) } } : { op: 'set', id: x.id, state: v.v };
    out.push({ step, what: T('sbx_x_set', { id: x.id, v: press ? (type || T('sbx_press_now')) : (x.attr ? x.attr + ' ' : '') + v.v }) });
  }));
  ins.presses.forEach((x) => out.push({ step: { op: 'press', key: x.key }, what: x.label }));
  ins.ha.forEach((x) => out.push({ step: { op: 'ha', event: x }, what: x === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts') }));
  ins.hooks.forEach((x) => out.push({ step: { op: 'webhook', id: x.id, method: x.methods[0] || 'POST', data: {} }, what: T('sbx_webhook_called', { id: x.id }) }));
  ins.tags.forEach((x) => out.push({ step: { op: 'tag', tag: x }, what: T('sbx_tag_scanned', { tag: x }) }));
  ins.cals.forEach((x) => x.events.forEach((ev) => out.push({ step: { op: 'calendar', id: x.id, event: ev, summary: T('sbx_cal_summary') }, what: `${x.id}: ${ev}` })));
  ins.says.filter((x) => !/\{/.test(x.v)).forEach((x) => out.push({ step: { op: 'say', text: x.v }, what: T('sbx_said', { s: x.v }) }));
  return out;
}
export async function sbxExplore(mk, o = {}) {
  const first = mk();
  await first.start();
  const tries = sbxTries(first.inputs()).slice(0, o.max || 200), runs = [], engs = [];
  for (let i = 0; i < tries.length; i++) {
    if (o.stopped && o.stopped()) break;
    const e = mk(), tr = tries[i];
    await e.start();
    const from = e.seq;
    const step = tr.step.press ? { op: 'set', id: tr.step.id, state: e.iso(), attrs: tr.step.attrs } : tr.step;
    // up to a day from the start, not a day past whatever is due next (something always is: a time trigger, the sun)
    const end = e.now + 864e5;
    await sbxDoStep(e, step);
    for (let k = 0; k < 60 && !e.halted && isFinite(e.nextAt()) && e.nextAt() <= end; k++) await e.toNext();
    await e.settle();
    runs.push(sbxExploreRun(e, tr, step, from));
    engs.push(e);
    if (o.onProgress) o.onProgress(i + 1, tries.length);
  }
  return { runs, engs, flags: sbxFlags(runs, engs, first) };
}
// one try: what it started, called and changed, and two automations setting one entity different ways within a minute
export function sbxExploreRun(e, tr, step, from) {
  const log = e.log.filter((x) => x.id > from), byId = new Map(e.log.map((x) => [x.id, x]));
  const setter = (x) => { let c = byId.get(x.cause); for (let k = 0; c && k < 50; k++) { if (c.kind === 'call') return c.key; c = byId.get(c.cause); } return null; };
  const changes = log.filter((x) => x.kind === 'state' && x.by !== 'you').map((x) => ({ id: x.key, to: x.to, t: x.t, by: setter(x) }));
  const fights = [];
  changes.forEach((a, i) => changes.slice(i + 1).forEach((b) => {
    if (a.id === b.id && a.by && b.by && a.by !== b.by && a.to !== b.to && Math.abs(b.t - a.t) <= 60000 && !fights.some((f) => f.id === a.id)) fights.push({ id: a.id, a: [a.by, a.to], b: [b.by, b.to] });
  }));
  return {
    what: tr.what, step,
    started: [...new Set(log.filter((x) => x.kind === 'trigger').map((x) => x.key))],
    calls: log.filter((x) => x.kind === 'call').map((x) => ({ by: x.key, svc: x.svc, ents: x.ents, unknown: !!x.unknown })),
    changes, fights, loop: !!e.halted,
  };
}
export function sbxFlags(runs, engs, first) {
  const flags = [], items = [...first.items.values()];
  const started = new Set(runs.flatMap((r) => r.started)), called = new Set(runs.flatMap((r) => r.calls.flatMap((c) => c.ents)));
  items.forEach((it) => { if (it.kind === 'automation' && first._on(it) && !started.has(it.id)) flags.push({ kind: 'never', id: it.id }); });
  items.forEach((it) => { if (it.kind === 'script' && !started.has(it.id) && !called.has(it.id) && !runs.some((r) => r.calls.some((c) => c.svc === it.id))) flags.push({ kind: 'never', id: it.id }); });
  const cov = sbxCoverage(engs, items.map((it) => ({ id: it.id, cfg: it.cfg })));
  cov.filter((x) => x.kind === 'cond' && x.f && !x.t).forEach((x) => flags.push({ kind: 'cond_false', id: x.id, path: x.path, cond: x }));
  runs.forEach((r, i) => r.fights.forEach((f) => flags.push(Object.assign({ kind: 'fight', run: i }, f))));
  runs.forEach((r, i) => { if (r.loop) flags.push({ kind: 'loop', run: i }); });
  const unk = new Map();
  runs.forEach((r, i) => r.calls.forEach((c) => { if (c.unknown && !unk.has(c.svc)) unk.set(c.svc, { kind: 'unknown', svc: c.svc, by: c.by, run: i }); }));
  unk.forEach((x) => flags.push(x));
  return flags;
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
