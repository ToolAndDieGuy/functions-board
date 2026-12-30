// The sandbox: looking for a scenario that ends badly: one that breaks a rule, or in which two automations pull one thing two
// ways. From one start it does what a person or a sensor could do, one thing by itself and then several with waits between
// them, and runs each on for a day. What it finds is cut down to the fewest steps that still do it. It is a search, not a
// proof: having found nothing says only that nothing was found in so many tries.
import { TPL_RE } from '../constants.js';
import { sbxDoStep } from './checks.js';
import { sbxTries } from './explore.js';
import { ruleLanes, ruleVague, runRule, sbxGoing } from './rules.js';
import { attrLike, attrValues } from './values.js';
import { durMs, localAt } from './values.js';

// the same numbers every time, so the same search finds the same thing
export function sbxRandom(seed) {
  let x = seed | 0;
  return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// the lanes of a run, for a rule: what each entity was as it began, then what the log has
export const seekLanes = (eng, at = eng.t0) => ruleLanes(eng.log, at, (id) => eng.real[id] || null);

const DAY = 864e5;
// the times of day written in configs, in ms from midnight: when a trigger is due, where a condition begins or ends
export function sbxTimesIn(cfgs) {
  const out = new Set();
  (JSON.stringify(cfgs || []).match(/"\d{1,2}:\d{2}(:\d{2})?"/g) || []).forEach((x) => { const [h, m, s] = x.slice(1, -1).split(':').map(Number); if (h < 24 && m < 60) out.add(((h * 60 + m) * 60 + (s || 0)) * 1000); });
  return [...out].sort((a, b) => a - b);
}
// the lengths of time written in them (ms, up to a day): how long something waits, and so what is worth waiting
export function sbxWaitsIn(cfgs) {
  const out = new Set(), walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!v || typeof v !== 'object') return;
    Object.entries(v).forEach(([k, x]) => { if (k === 'for' || k === 'delay' || k === 'timeout') { const ms = durMs(x); if (ms > 0 && ms <= DAY) out.add(ms); } if (x && typeof x === 'object') walk(x); });
  };
  walk(cfgs);
  return [...out].sort((a, b) => a - b).slice(0, 40);
}
// what a search over these configs tries besides what can be done: { waits, times, midnight }
export const sbxSeekOf = (cfgs, tz) => ({ waits: sbxWaitsIn(cfgs), times: sbxTimesIn(cfgs).slice(0, 40), midnight: (ms) => localAt(ms, [0, 0, 0], tz) });
// mk() → a new engine, not started. goal(eng) → what was found ({ t: when, … }) or null. o: { waits: [ms] worth waiting,
// times: times of day (ms from midnight) worth being just after, midnight(ms) → the midnight before, sets: [{ id, state }] to do
// besides what the configs read, max: tries, budget: ms, seed, stopped(), onProgress(i, n), breathe(ms) → the page's turn, or a wait }
// (0.39.0) and for a search with more than one thing to find (explore.js), which gives a goal that is never met and looks at
// every scenario itself: only(step) → whether to do it at all, prefix: steps every scenario begins with, singles: false to
// leave out each thing by itself, plans: scenarios to play before the made-up ones, random: false for none of those,
// onRun({ eng, steps, hit }) after each, shrink: ms for cutting down what was found, bare: the plans have the prefix in them
// → { found: null | { steps, hit, eng }, tried, all: whether every single thing was tried }
// (0.39.0b12) Where a config has a template, Home Assistant is asked for it, and a scenario spends its time waiting: then several are
// played side by side (WIDE of them, or o.wide), and what they ask goes together (render.js). They are taken in one by one in the order they
// were made up, so what is found is what one by one would find. Out of time or stopped, those not over are dropped, and not counted.
// from: how many of the single things are done already (another search went on to there); done: how many are now
const WIDE = 24, GRACE = 1500, LONG = 15000;
export async function sbxSeek(mk, goal, o = {}) {
  const max = o.max || 400, until = Date.now() + (o.budget || 8000), rnd = sbxRandom(o.seed || 1), pick = (l) => l[Math.floor(rnd() * l.length)];
  const probe = mk();
  await probe.start();
  const wide = o.wide || (probe.items && TPL_RE.test(JSON.stringify([...probe.items.values()].map((x) => x.cfg))) ? WIDE : 1);
  let acts = sbxTries(probe.inputs()).slice(1).map((x) => x.step);
  const has = new Set(acts.map((s) => (s.op === 'set' && s.state != null ? s.id + '=' + s.state : '')));
  (o.sets || []).forEach((s) => { const k = s.id + '=' + s.state + (s.attrs ? JSON.stringify(s.attrs) : ''); if (!has.has(k)) { has.add(k); acts.push(Object.assign({ op: 'set', id: s.id, state: s.state }, s.attrs ? { attrs: s.attrs } : {})); } });
  if (o.only) acts = acts.filter(o.only);
  const plainly = seekPlan, prefix = plainly(o.prefix || []);
  let tried = 0, breath = Date.now();
  const halt = () => !!(o.stopped && o.stopped()), breathe = async () => { if (o.breathe && Date.now() - breath > 80) { if (o.onProgress) o.onProgress(tried, max); await o.breathe(); breath = Date.now(); } };
  // one scenario: plan is steps and waits; a wait may be a number of ms, 'next' (to just after what is due next) or a time
  // of day. What it came to is written down as plain steps, so it plays the same without the plan. off(): nobody waits for it any more
  // → null
  const play = async (plan, bare, off) => {
    const eng = mk(), steps = [];
    eng.t0 = eng.now;
    await eng.start();
    const wait = async (ms) => { if (!(ms > 0)) return; const last = steps[steps.length - 1]; if (last && last.op === 'advance') last.ms += ms; else steps.push({ op: 'advance', ms }); await eng.advance(ms); };
    for (const p of (bare ? plan : prefix.concat(plan))) {
      if (off()) return null;
      if (p.wait != null) {
        if (p.wait === 'next') { const n = eng.nextAt(); await wait(Number.isFinite(n) && n - eng.now <= DAY ? n - eng.now + (p.by || 0) : 0); }
        else if (p.clock) { const m = o.midnight(eng.now) + p.wait; await wait((m > eng.now ? m : m + DAY) - eng.now); }
        else await wait(p.wait);
      } else { const s = p.press ? { op: 'set', id: p.id, state: eng.iso(), attrs: p.attrs } : p; steps.push(s); await sbxDoStep(eng, s); }
      if (eng.halted) break;
    }
    // on for a day from the start, or an hour past the last thing done
    const end = Math.max(eng.t0 + DAY, eng.now + 36e5), from = eng.now;
    for (let k = 0; k < 80 && !eng.halted && Number.isFinite(eng.nextAt()) && eng.nextAt() <= end; k++) { if (off()) return null; await eng.toNext(); await breathe(); }
    if (off()) return null;
    if (!eng.halted && eng.now < end) await eng.advance(end - eng.now);
    if (eng.now > from) { const last = steps[steps.length - 1]; if (last && last.op === 'advance') last.ms += eng.now - from; else steps.push({ op: 'advance', ms: eng.now - from }); }
    return { eng, steps };
  };
  // scenarios played side by side and taken in in order, until one does it: next() → the plan of the next one, or null; over(n): no
  // more are begun, with n on their way; hard: when those on their way are given up; hits(r) → whether it is what is looked for
  const many = async (next, over, hard, hits) => {
    // (until one is over they are waited for longer: where each takes longer than there is time, nothing would be seen at all)
    let dead = false, none = false, got = false, missed = false;
    const open = [], off = () => dead || halt() || Date.now() > (got ? hard : hard + LONG);
    // (what is waited for can be a long time coming: looked at every quarter of a second, so that Stop stops and the end is the end)
    const up = wide > 1 && o.breathe ? (async () => { while (!off() && (await o.breathe(250)) !== false) { /* still waiting */ } return null; })() : new Promise(() => {});
    try {
      for (;;) {
        while (!none && open.length < wide) {
          if (over(open.length)) { none = true; break; }
          const p = next();
          if (!p) { none = true; break; }
          const one = play(p.plan, p.bare, off);
          one.catch(() => {});  // (one given up on may still fail: nobody is told)
          open.push([p, one]);
        }
        if (!open.length) return null;
        const [p, one] = open.shift(), r = await Promise.race([one, up]);
        if (!r) { none = missed = true; continue; }
        got = true; tried++;
        r.hit = goal(r.eng);
        if (o.onRun) o.onRun(r);
        await breathe();
        if (p.done && !missed) p.done();
        if (hits(r, p)) return Object.assign(r, { p });
      }
    } finally { dead = true; }
  };
  const over = (n) => tried + n >= max || Date.now() > until || halt(), hits = (r) => !!r.hit, hard = until + (wide > 1 ? GRACE : 0);
  // (nothing done at all runs a day by itself, so every time of day passes in it)
  const singles = o.singles === false ? [] : [[], ...acts.map((a) => [a])];
  let i = Math.min(o.from || 0, singles.length), n = i;
  let best = await many(() => (n < singles.length ? { plan: singles[n++], done: () => { i++; } } : null), over, hard, hits);
  const all = i >= singles.length;
  if (!best) { let k = 0; const plans = o.plans || []; best = await many(() => (k < plans.length ? { plan: plans[k++], bare: o.bare } : null), over, hard, hits); }
  const waits = [0, 1000, ...(o.waits || []).flatMap((w) => [w, w + 1000])];
  const gapOf = () => { const x = rnd(); return x < 0.45 ? { wait: pick(waits) } : x < 0.7 ? { wait: 'next', by: pick([0, 0, -1000, 1000]) } : o.times && o.times.length && o.midnight ? { wait: Math.max(0, pick(o.times) + pick([0, -60000, 60000])), clock: true } : { wait: pick(waits) }; };
  if (o.random !== false && acts.length && !best) {
    best = await many(() => { const plan = [], m = 2 + Math.floor(rnd() * 3); for (let k = 0; k < m; k++) plan.push(gapOf(), pick(acts)); return { plan }; }, over, hard, hits);
  }
  const looked = tried;
  if (!best) return { found: null, tried: looked, all, done: i };
  // the fewest steps that still do it: each thing done left out, then each wait, then the waits made shorter. The first of these to
  // still do it is gone on from
  const deadline = Date.now() + (o.shrink || 4000), num = (steps) => steps.filter((s) => s.op !== 'advance').length;
  const less = async (which, better) => {
    const at = best.steps.map((s, k) => k).filter(which), from = best.steps;
    let k = 0;
    const r = await many(() => (k < at.length ? { plan: plainly(from.filter((s, j) => j !== at[k])), bare: true, k: at[k++] } : null), () => Date.now() > deadline, deadline + (wide > 1 ? GRACE : 60000), better);
    if (r) best = r;
    return !!r;
  };
  while (await less((k) => best.steps[k].op !== 'advance', (r) => r.hit && num(r.steps) < num(best.steps))) { /* one fewer */ }
  while (Date.now() <= deadline && await less((k) => k < best.steps.length - 1 && best.steps[k].op === 'advance', hits)) { /* one wait fewer */ }
  // it ends a little after it went wrong: the rest of the day has nothing to say
  const stop = Math.min(best.eng.now, Math.max(best.hit.until || best.hit.t, best.hit.t) + 60000);
  return { found: { steps: seekTrim(best.steps, best.eng.t0, stop), hit: best.hit, eng: best.eng }, tried: looked, all, done: i };
}
// steps as a scenario to play: the clock run on is a wait
export const seekPlan = (steps) => steps.map((s) => (s.op === 'advance' ? { wait: s.ms } : s));
// a scenario's steps up to a time: what was done by then, and the clock only as far as that
export function seekTrim(all, t0, stop) {
  let t = t0;
  const steps = [];
  for (const s of all) {
    if (s.op !== 'advance') { if (t > stop) break; steps.push(s); continue; }
    const ms = Math.min(s.ms, stop - t);
    if (ms > 0) steps.push({ op: 'advance', ms });
    t += s.ms;
    if (t >= stop) break;
  }
  return steps;
}
// what a rule is about besides what the function reads: its other half coming to its state, and away from it again
export const seekSets = (x, real) => {
  if (!x.other) return [];
  // (an attribute of it: set to the value the rule names, and to another it can take)
  if (x.otherAttr) {
    const st = real[x.other], held = st && st.attributes ? st.attributes[x.otherAttr] : undefined, away = attrValues(st, x.otherAttr).vals.find((v) => v !== x.otherIs);
    return [x.otherIs, away].filter((v) => v != null).map((v) => ({ id: x.other, state: null, attrs: { [x.otherAttr]: attrLike(v, held) } }));
  }
  const now = real[x.other] ? String(real[x.other].state) : null, else1 = now != null && now !== x.otherIs && now !== 'unknown' && now !== 'unavailable' ? now : x.otherIs === 'on' ? 'off' : 'on';
  return [{ id: x.other, state: x.otherIs }, { id: x.other, state: else1 }];
};
// a goal: this rule broken → { t, until, r }
export const seekRule = (x) => (eng) => {
  const r = runRule(x, seekLanes(eng), eng.now, eng.log, sbxGoing(eng));
  // (0.39.0b16: nor one about what isn't known here: engine_vague.js)
  return r.ok || r.unsure.length || ruleVague(eng, x) ? null : { t: r.at, until: Math.min(r.to, r.at + ((x.secs || 0) + 1) * 1000), r };
};
