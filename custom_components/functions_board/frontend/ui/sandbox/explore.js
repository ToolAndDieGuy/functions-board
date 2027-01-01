// part: sandbox (ui/sandbox.js, which joins its files): Explore (0.39.0). It looks for a way to run each piece of the function,
// a way to break each rule and a way to pull one thing two ways (lib/sandbox/reach.js, on the one search), shakes what the
// function reads through the states it was in lately (lib/sandbox/shake.js), and offers what it found to keep: scenarios as
// saved checks, and rules the function seems to keep (lib/sandbox/suggest.js). It only simulates and reads history; what is
// kept goes where every check and rule goes.
import { asKept, cap, attrStr, btn, canon, condText, conflictGoal, conflictKey, dialog, dialogFoot, ENTITY_RE, errText, esc, fold, outcomeDiff, outcomeExpect, P, reachFirst, reachNew, reachResult, result, row, sameDay, Sandbox, sbxDoStep, sbxRandom, sbxReach, sbxShakeRun, sbxWaitsIn, seekRule, seekSets, seg, setKey, shakeCombos, shakeCover, shakePlans, shakeVars, startRest, suggestRules, T, tag, toList, tplSig, uid, unhtml, ruleSame, dayText, timeText } from '../../lib/index.js';

const WEEK = 7 * 864e5, FIND_MS = 20000, MORE_MS = 30000, SHAKE_MS = 60000, SAMPLE = 24;
const asideKey = (id) => 'nostart|' + id;

export const sandboxPartExplore = {
    // ---- what a search is given
    // the engine of each scenario: a new one from the same start; nothing is asked (a question is answered no, and counted)
    // (now: every scenario of a search begins at the one moment, or two of them held beside each other differ by how long the search had taken)
    // (after 0.39.0b16) ... and from the home's values with nothing under way (lib/sandbox/start.js: startRest)
    _sbxExMk(g, seen, now) {
      const o = Object.assign({}, g.opts, this._sbxExStart(g, now), { onLog: null, onPause: null, ask: () => Promise.resolve(false), seen: seen || null, full: false, brief: true });
      return () => new Sandbox(o);
    },
    _sbxExStart(g, now = g.opts.now) { return { now, states: startRest(g.opts.states, g.opts.items.map((x) => x.id), now).states }; },
    // the pieces to find a way to start: the function's own that are on (one turned off can't start, and is said)
    _sbxExPieces(g) {
      const mine = g.opts.items.filter((x) => !x.outside && x.cfg), off = (x) => x.id.startsWith('automation.') && (g.opts.states[x.id] || {}).state === 'off';
      return { on: mine.filter((x) => !off(x)).map((x) => x.id), off: mine.filter(off).map((x) => x.id) };
    },
    // what else to look for in every scenario: a way to break each rule (not how many times: that is said of one scenario), and a
    // way for each two automations that could pull one thing two ways to do it (unless it was said to be intended)
    _sbxExGoals(g) {
      if (this._ver) return [];
      const rules = this._rulesOf(g.label).filter((x) => x.k !== 'times').map((x, i) => ({ key: 'rule' + i, kind: 'rule', x, goal: seekRule(x), sets: seekSets(x, g.opts.states) }));
      const m = this._model, confs = m ? m.problems.concat(m.dismissed || []).filter((p) => p.conf && !this._cflMeant(p.conf)).map((p) => p.conf) : [];
      return rules.concat(confs.map((c) => ({ key: conflictKey(c), kind: 'conflict', x: c, goal: conflictGoal(c) })));
    },
    // the past week of what the function reads, read once for a sandbox: null when it can't be
    async _sbxExHist(g) {
      if (g.exHist !== undefined) return g.exHist;
      try { g.exHist = await this._sbxHistOf(g.opts.items, [], new Set(g.opts.anew || [])).read(g.opts.now - WEEK, g.opts.now); } catch (e) { g.exHist = null; }
      return g.exHist;
    },
    // what changed in it, as the states each thing was in
    async _sbxExVars(g) {
      const hist = await this._sbxExHist(g), probe = this._sbxExMk(g)();
      await probe.start();
      return Object.assign(shakeVars(hist || {}, probe.inputs(), { named: true }), { read: !!hist, ins: probe.inputs() });
    },
    // what a search is of: the function (or the version of it), its pieces, and the configs
    _sbxExOf(g) { return canon([g.label, this._ver ? this._ver.id : '', g.opts.items.filter((x) => !x.outside).map((x) => x.id).sort(), this._cfgGen || 0, toList(g.extra).map((x) => [x.id, x.cfg || x.derived || x.attrs || null])]); },
    _sbxExNew(g, o = {}) {
      const p = this._sbxExPieces(g), at = g.opts.now, rest = startRest(g.eng.real, g.opts.items.map((x) => x.id), at), named = new Set(g.opts.items.flatMap((x) => [x.id, ...(JSON.stringify(x.cfg || '').match(ENTITY_RE) || [])])), here = o.from === 'here' && g.rec.steps.length ? g.rec.steps.slice() : null;
      return { running: null, i: 0, ex: reachNew(o.only ? [o.only] : p.on, this._sbxExGoals(g)), res: null, off: p.off, only: o.only || null, prefix: here, now: at, at: g.rec.at, items: g.rec.items.slice(), real: rest.states, rested: rest.rested.filter((k) => named.has(k)),
        kept: new Map(), sug: [], shake: null, label: g.label, of: this._sbxExOf(g) };
    },
    _sbxExDone(g, x) {
      x.last = x.running; x.running = null;
      x.res = reachResult(x.ex);
      x.sug = this._ver ? [] : suggestRules(x.ex.runs, x.real, this._rulesOf(g.label));
      this._sbxFound = x;
      // (0.39.0b11) what its saved checks run already, as the search ended: what they don't is listed first. (Kept so while it is
      // looked at: a scenario kept stays where it is)
      const had = () => (this._ver || x.only || !this._checksOf(g.label).length ? null : this._checksRun(g.label));
      x.had = had();
      if (!x.had && !this._ver && !x.only && this._checksOf(g.label).length) this._ha.quiet(this._runChecks(g.label).then(() => { x.had = had(); if (this._sbx === g && g.tab === 'ex' && !x.running) this._sbxExPane(); }), 'the scenarios are listed all the same', null);
      // a conflict made to happen here is what its own look would have found: said wherever it is listed
      x.res.goals.forEach((gl) => { if (gl.kind === 'conflict' && gl.found) this._ha.quiet(this._cflFound(gl.x, gl.found, gl.tried), 'the conflict still says what its own look found', null); });
    },
    // what was found before, for this function as it still is: a sandbox opened again has it
    _sbxExBack(g) {
      const f = this._sbxFound;
      return f && !f.running && f.of === this._sbxExOf(g) ? f : null;
    },

    // ---- looking
    // opened on Explore and begun, from somewhere else (the function's Checks, with none yet)
    async _sbxExOpen(from) {
      if (!this._sbxOn()) await this._openSandbox({ from });
      const g = this._sbx;
      if (!g || !this._sbxOn()) return;
      this._sbxShowTab('ex');
      const t = this._$.drawer.querySelector('.sbtabs [data-tab="ex"]');
      if (t) t.focus({ preventScroll: true });
      if (!g.ex) await this._sbxExplore();
    },
    // what a search came to, in a line (r: reachResult)
    _sbxExHead(r) { return P('sbx_ex_head', r.pieces.length, { a: r.pieces.filter((p) => p.level === 2).length }); },
    // (0.39.0b9) it is over: said by the page itself where it is in sight; else in a message that leads there. The focus, and the side
    // a person went to meanwhile, stay where they are
    _sbxExOver(g, x) {
      if (g.tab !== 'ex' || (this._compact && g.view !== 'see')) this._toast(this._sbxExHead(x.res), [{ text: T('sbx_ex_see'), fn: () => { if (this._sbx === g && this._sbxOn()) this._sbxShowTab('ex'); } }]);
    },
    // (0.39.0b12) how far it is, said each second: over a slow connection the first scenario takes a while to be over
    _sbxExTick(g, x) {
      this._clock.after('sbxex', 1000, () => { if (this._sbx !== g || g.ex !== x || !x.running) return; if (g.tab === 'ex') this._sbxExPane(); this._sbxExTick(g, x); });
    },
    async _sbxExplore(o = {}) {
      const g = this._sbx;
      if (!g || (g.ex && g.ex.running)) return;
      const x = o.more && g.ex && g.ex.ex ? g.ex : this._sbxExNew(g, { from: g.exFrom, only: o.only });
      g.ex = x; g.exStop = false;
      x.running = 'find'; x.stopped = false;
      this._renderSbx();
      this._sbxExTick(g, x);
      try {
        const vars = await this._sbxExVars(g), seen = Object.fromEntries(vars.vars.filter((v) => v.changes).map((v) => [v.id, v.vals]));
        x.ins = vars.ins;
        await sbxReach(this._sbxExMk(g, seen, x.now), x.ex, { budget: o.more ? MORE_MS : FIND_MS, tz: g.opts.tz, prefix: x.prefix, only: x.only, seed: 1 + x.ex.tried,
          stopped: () => g.exStop || this._sbx !== g, breathe: (ms = 0) => this._clock.sleep(ms), onProgress: () => { x.i = x.ex.tried; if (this._sbx === g && g.tab === 'ex') this._sbxExPane(); } });
      } catch (e) { this._toast(T('sbx_ex_failed', { e: errText(e) })); g.ex = null; this._renderSbx(); return; }
      if (this._sbx !== g) return;
      x.stopped = g.exStop;
      this._sbxExDone(g, x);
      this._renderSbx();
      this._sbxExOver(g, x);
    },
    // every combination of what changed lately, when there are few enough to play in the time; else every pair and more at random
    async _sbxShake() {
      const g = this._sbx;
      if (!g || (g.ex && g.ex.running)) return;
      const x = g.ex && g.ex.ex ? g.ex : this._sbxExNew(g, { from: g.exFrom });
      g.ex = x; g.exStop = false;
      x.running = 'shake'; x.stopped = false; x.i = 0; x.n = 0;
      this._renderSbx();
      this._sbxExTick(g, x);
      try {
        const vars = await this._sbxExVars(g), seen = Object.fromEntries(vars.vars.filter((v) => !v.attr && v.changes).map((v) => [v.id, v.vals])), mk = this._sbxExMk(g, seen, x.now);
        x.ins = vars.ins;
        if (!vars.vars.length) x.shake = { none: true };
        else {
          const rnd = sbxRandom(7 + (x.shake && x.shake.round ? x.shake.round : 0)), now = (id, attr) => { const st = g.opts.states[id] || {}; return attr ? attrStr((st.attributes || {})[attr]) : st.state; };
          const waits = sbxWaitsIn(g.opts.items.map((i) => i.cfg)), some = (max) => { const c = shakeCombos(vars.vars, max, rnd); return { c, pl: shakePlans(vars.vars, c.combos, now, rnd, waits, max) }; };
          // how many fit: by how long scenarios of this function take, several side by side as they are played (a few are, to see)
          const t0 = Date.now(), n0 = x.ex.tried;
          await sbxShakeRun(mk, x.ex, some(SAMPLE).pl.plans, { tz: g.opts.tz, prefix: x.prefix, plain: true, budget: SHAKE_MS / 6, stopped: () => g.exStop || this._sbx !== g, breathe: (ms = 0) => this._clock.sleep(ms) });
          const each = Math.max(2, (Date.now() - t0) / Math.max(1, x.ex.tried - n0)), max = Math.max(30, Math.min(3000, Math.floor(SHAKE_MS / each)));
          const { c, pl } = some(max);
          x.n = pl.plans.length;
          const before = x.ex.tried;
          const played = await sbxShakeRun(mk, x.ex, pl.plans, { tz: g.opts.tz, prefix: x.prefix, ids: vars.vars.map(setKey), budget: SHAKE_MS * 1.5, stopped: () => g.exStop || this._sbx !== g, breathe: (ms = 0) => this._clock.sleep(ms),
            onProgress: () => { x.i = x.ex.tried - before; if (this._sbx === g && g.tab === 'ex') this._sbxExPane(); } });
          x.shake = { vars: vars.vars, left: vars.left, read: vars.read, cover: shakeCover(vars.vars, c.combos, pl, played), of: pl.plans.length, round: ((x.shake && x.shake.round) || 0) + 1 };
        }
      } catch (e) { this._toast(T('sbx_ex_failed', { e: errText(e) })); x.running = null; this._renderSbx(); return; }
      if (this._sbx !== g) return;
      x.stopped = g.exStop;
      this._sbxExDone(g, x);
      this._renderSbx();
      this._sbxExOver(g, x);
    },

    // ---- what was found, acted on
    _sbxExSc(key) { const g = this._sbx, x = g && g.ex; return x && x.res ? x.res.all.get(key) || (x.res.goals.find((gl) => gl.key === key && gl.found) ? { key, steps: x.res.goals.find((gl) => gl.key === key).found.steps, goal: x.res.goals.find((gl) => gl.key === key) } : null) : null; },
    // a scenario played in the sandbox, from the start it was found from. What the person had done here is set aside, and can
    // be brought back
    async _sbxExShow(key) {
      const g = this._sbx, s = this._sbxExSc(key);
      if (!g || !s || g.busy) return;
      const mine = g.rec.steps.length && !g.exShown ? { steps: g.rec.steps.slice(), answers: g.rec.answers.slice() } : null;
      // (what was under way as the sandbox was opened is no part of it. It is again once what the person had done is brought back)
      const own = g.exOwn || (g.exOwn = g.opts);
      g.opts = Object.assign({}, own, this._sbxExStart(g));
      await this._sbxRewind(0);
      await this._sbxDo(async (e) => { for (const st of s.steps) { this._sbxRec(st); await sbxDoStep(e, st); } });
      if (this._sbx !== g) return;
      g.exShown = true;
      this._sbxShowTab('tl');
      if (mine) this._toast(P('sbx_ex_shown', mine.steps.length), [{ text: T('sbx_ex_mine'), fn: () => { this._ha.quiet((async () => { g.opts = own; g.exOwn = null; await this._sbxRewind(0); g.exShown = false; g.pre = mine.answers.slice(); for (const st of mine.steps) { if (this._sbx !== g) return; await this._sbxDo((e) => { this._sbxRec(st); return sbxDoStep(e, st); }); } })(), 'the sandbox says what it couldn\'t do', null); } }]);
    },
    // a scenario as a check: its steps from the start it was found from, expecting what came of it (one that breaks a rule: the rule)
    _sbxExCheck(s, say) {
      if (s.out && s.out.uncertain) { say(s.out.uncertain); return null; }
      const x = this._sbx.ex, acts = s.steps.filter((st) => st.op !== 'advance'), name = unhtml((acts.length ? acts : s.steps).slice(0, 3).map((st) => this._chkStepText(st)).join(', ')).slice(0, 160) || T('chk_default');
      const expect = s.goal ? (s.goal.kind === 'rule' ? [s.goal.x] : [{ k: 'state', id: s.goal.x.entity, state: String(s.goal.found.hit.left) }]) : outcomeExpect(s.out);
      return this._checkMade({ id: uid(), name, at: x.at, start: this._checkCapture(x.label, { states: x.real, at: x.at, reads: s.reads || [], items: x.items, expect }).start, items: x.items, steps: s.steps, answers: [], expect }, say);
    },
    // the rules nothing was found to break: each as far as the scenarios could be held to it (lib/sandbox/judge.js tally). (0.39.0b16, an outside
    // audit: "no way found to break it, in 3111 scenarios" was said of a rule about a light that isn't there, which none of them could tell)
    _sbxExHeldHtml(held) {
      const is = (gl) => { const t = gl.told; return t.cant ? (t.ok || t.idle ? 'part' : 'none') : t.ok ? 'sound' : 'quiet'; }, of = (k) => held.filter((gl) => is(gl) === k), n = (gl) => gl.told.ok + gl.told.idle, sound = of('sound');
      const line = (html) => `<p class="sbxheld">${html}</p>`;
      return (sound.length ? line(P('sbx_ex_held', sound.length, { tried: Math.max(...sound.map(n)) })) : '')
        + of('part').map((gl) => line(`${P('sbx_ex_held_part', n(gl), { rule: this._ruleText(gl.x) })} ${P('sbx_ex_held_cant', gl.told.cant)} ${esc(this._sbxExCant(gl.told))}`)).join('')
        + of('quiet').map((gl) => line(P('sbx_ex_held_quiet', n(gl), { rule: this._ruleText(gl.x) }))).join('');
    },
    // what a rule couldn't be told for, the most frequent first
    _sbxExCant(t) {
      const by = new Map();
      Object.entries(t.about).sort((a, b) => b[1] - a[1]).forEach(([k]) => { const [id, why] = k.split('|'); if (!by.has(why)) by.set(why, []); by.get(why).push(this._checkName(id)); });
      const SAY = { gone: (what) => T('sbx_ex_why_gone', { what }), vague: (what) => T('sbx_ex_why_vague', { what }), unknown: (what) => T('sbx_ex_why_unknown', { what }), short: () => T('sbx_ex_why_short') };
      return [...by].slice(0, 2).map(([why, ids]) => SAY[why](ids.slice(0, 3).join(', '))).join(' ') || T('sbx_ex_why_run');
    },
    // the scenarios, those that run what no saved check runs first (adds: which; null: there are no saved checks to go by)
    _sbxExLed(x) { return x.had ? reachFirst(x.res.scenarios, x.res.pieces.map((p) => p.id), x.had) : x.res.scenarios.map((s) => ({ s, adds: null })); },
    // is it one of the function's checks (asked of the function: one undone, or deleted since, can be kept again)
    _sbxExKept(key) { const x = this._sbx.ex, id = x.kept.get(key); return !!id && this._checksOf(x.label).some((c) => c.id === id); },
    async _sbxExKeep(key) {
      const g = this._sbx, x = g && g.ex;
      if (!x || !x.res || this._ver) return;
      if (key === 'all') { this._sbxExKeepDlg(); return; }
      let why = '';
      const s = this._sbxExSc(key), c = s && this._sbxExCheck(s, (w) => { why = w; });
      if (!c) { this._toast(why || T('chk_cant')); return; }
      const y = { s, c, why: '', on: true, skip: new Set() }, r = await this._sbxExKeepSave(g, [y]);
      // (it breaks a rule of the function's: said where it can be looked at, and kept or not)
      if (r.known) this._sbxExKeepDlg([y], r.said); else if (!r.ok) this._toast(r.said);
    },
    // each is heard as Checks will hear it (lib/sandbox/judge.js: held to the function's rules too), before anything is written. What it was
    // found for must come of it again: what it ended with; or, of one that breaks a rule, that rule broken. A rule of the function that it breaks
    // besides is no reason not to keep it, and the person is told of it first (y.bad), once: → { known: how many }
    async _sbxExKeepSave(g, list) {
      const x = g.ex, fn = x.label;
      const stop = (c, why) => ({ ok: false, said: T('sbx_ex_recheck', { name: c.name, why: why || T('sbx_ex_changed') }) });
      if (x.verifying) return stop(list[0].c, T('sbx_ex_busy'));
      x.verifying = true;
      try {
        const run = await this._judge.open(fn, list.map((y) => y.c)), known = [];
        for (const [i, y] of list.entries()) {
          const aim = y.s.goal && y.s.goal.kind === 'rule' ? canon(y.s.goal.x) : null, r = await run.hear(i), as = asKept(r), it = (q) => canon(q.x) === aim, broken = as.own.concat(as.rules);
          if (as.cant != null) return stop(y.c, as.cant);
          if (aim ? !broken.some(it) : as.own.length) return stop(y.c);
          const bad = broken.filter((q) => !it(q)), mark = canon(bad.map((q) => q.x));
          if (bad.length && y.told !== mark) known.push({ y, mark, bad: bad.map((q) => ({ x: q.x, r: q, one: { at: y.c.at, end: r.end } })) });
        }
        if (this._sbx !== g || g.ex !== x || x.running || this._ver || !run.stands()) return stop(list[0].c);
        if (known.length) { known.forEach(({ y, mark, bad }) => { y.told = mark; y.bad = bad; }); return { ok: false, known: known.length, said: P('sbx_ex_keep_known', known.length) }; }
        return await this._sbxExCommit(g, list);
      } finally { x.verifying = false; }
    },
    async _sbxExCommit(g, list) {
      const x = g.ex, fn = x.label;
      const r = await this._boardChange(list.map((y) => ({ op: 'check', label: fn, id: y.c.id, on: null, to: y.c })), { label: fn, text: list.length > 1 ? P('chk_u_save_n', list.length) : T('chk_u_save', { name: list[0].c.name }) });
      if (!r.ok) return r;
      list.forEach((y) => x.kept.set(y.s.key, y.c.id));
      this._toast(P('sbx_ex_kept_n', list.length), [{ text: T('sbx_ex_kept_see'), fn: () => this._go({ fn, panel: 'checks', item: list[0].c.id }, { word: T('go_back_explore'), at: { fn, panel: 'explore' } }) }, { text: T('undo'), fn: this._undoLast() }]);
      if (this._sbx === g) this._sbxExPane();
      return r;
    },
    // (0.39.0b10) several kept at once: first what each is called, what it runs and what it will hold to, each with a tick
    _sbxExKeepDlg(list, said) {
      const g = this._sbx, x = g.ex;
      // (one that adds nothing to the saved checks is there to be ticked, not ticked)
      g.exKeep = list || this._sbxExLed(x).filter(({ s }) => !this._sbxExKept(s.key)).map(({ s, adds }) => { let why = ''; const c = this._sbxExCheck(s, (w) => { why = w; }); return { s, c, why, on: !!c && (!adds || adds.length > 0), skip: new Set() }; });
      this._$.modal.innerHTML = '';
      this._sbxExKeepDraw(said);
      const b = this._$.modal.querySelector('input[name="exkeep"]'); if (b) b.focus();
    },
    _sbxExKeepDraw(said = '') {
      const g = this._sbx, list = g && g.exKeep, m = this._$.modal;
      if (!list) return;
      const n = list.filter((y) => y.on).length, names = (ids) => ids.map((k) => `<span title="${esc(k)}">${esc(this._boxName(k))}</span>`).join(' \u00b7 '), line = (k, v) => `<span class="sbxol"><span class="sbxk">${esc(k)}</span> ${v}</span>`;
      // (what it is held to: which pieces must run to the end, and what must be so then. (0.39.0b11) Each of the latter with a tick of its
      // own: a value that only happened to be so needn't be held to)
      const isEnd = (e) => e.k === 'state' || e.k === 'attr';
      const ticks = (y, i) => { const xs = y.c && y.on ? y.c.expect.map((e, j) => [e, j]).filter(([e]) => isEnd(e)) : []; return xs.length ? `<div class="exkx" role="group" aria-label="${T('sbx_ex_keep_ends')}"><span class="sbxk">${T('sbx_ex_keep_ends')}</span>${xs.map(([e, j]) => `<label class="chk"><input type="checkbox" name="exkx" value="${i}:${j}"${y.skip.has(j) ? '' : ' checked'}><span>${this._expText(e)}</span></label>`).join('')}</div>` : ''; };
      const holds = (xs) => { const ran = xs.filter((e) => e.k === 'ran'), rest = xs.filter((e) => !ran.includes(e) && !isEnd(e));
        return (ran.length ? line(T('sbx_ex_keep_run'), names(ran.map((e) => e.id))) : '') + (rest.length ? line(T('sbx_ex_keep_holds'), rest.map((e) => this._expText(e)).join('; ')) : ''); };
      const breaks = (y) => (y.on && y.bad ? y.bad.map((q) => `<span class="exkbad">${T('sbx_ex_keep_bad', { rule: this._ruleText(q.x), how: esc(this._ruleBroke(q.x, q.r, q.one)) })}</span>`).join('') : '');
      const rows = list.map((y, i) => row({ key: 'k-' + y.s.key, label: !!y.c, lead: y.c ? `<input type="checkbox" name="exkeep" value="${i}"${y.on ? ' checked' : ''}>` : '<ha-icon icon="mdi:cancel"></ha-icon>',
        title: y.c ? esc(y.c.name) : this._sbxExStepsHtml(y.s.steps),
        sub: !y.c ? esc(y.why || T('chk_cant')) : holds(y.c.expect) + breaks(y) }) + ticks(y, i)).join('');
      m.hidden = false;
      this._put(m, dialog({ help: 'sandbox#timeline-states-explore-and-coverage', cls: 'exkdlg', icon: 'mdi:clipboard-check-multiple-outline', title: T('sbx_ex_keep_h', { fnName: esc(this._fnName(g.label)) }), lead: T('sbx_ex_keep_lead'), wide: true,
        body: rows + `<div class="dval" role="status">${esc(said)}</div>`, foot: dialogFoot({ cancel: 'cancel', primary: { act: 'sbx-ex-keep-go', text: P('sbx_ex_keep_go', n), disabled: !n }, reason: n ? '' : T('sbx_ex_keep_none') }) }));
    },
    _sbxExKeepPick(t) {
      const g = this._sbx, [i, j] = String(t.value).split(':').map(Number), y = g && g.exKeep && g.exKeep[i];
      if (!y) return;
      if (t.name === 'exkx') { if (t.checked) y.skip.delete(j); else y.skip.add(j); return; }
      y.on = t.checked; this._sbxExKeepDraw();
    },
    async _sbxExKeepGo() {
      const g = this._sbx, from = g && g.exKeep ? g.exKeep.filter((y) => y.on) : [], list = from.map((y) => Object.assign({}, y, { c: Object.assign({}, y.c, { expect: y.c.expect.filter((e, k) => !y.skip.has(k)) }) }));
      if (!list.length) return;
      if (list.some((y) => !y.c.expect.length)) { this._$.modal.querySelector('.dval').textContent = T('chk_pick_one'); return; }
      const r = await this._dlgSaves(() => this._sbxExKeepSave(g, list));
      if (r.known && this._sbx === g && g.exKeep) { list.forEach((y, i) => Object.assign(from[i], { told: y.told, bad: y.bad })); this._sbxExKeepDraw(r.said); }
      if (r.ok) { g.exKeep = null; this._closeModal(); }
    },
    async _sbxExRule(i) {
      const g = this._sbx, x = g && g.ex;
      if (!x || this._ver) return;
      const have = this._fnRules(g.label), list = (i === 'all' ? x.sug : [x.sug[+i]].filter(Boolean)).filter((s) => !have.some((h) => ruleSame(h, s.x)));
      if (!list.length) return;
      const r = await this._rulesSave(g.label, have.concat(list.map((s) => s.x)));
      this._toast(r.ok ? P('sbx_ex_rule_n_added', list.length) : r.said, r.ok ? [{ text: T('undo'), fn: this._undoLast() }] : []);
    },
    // that nothing starts it (or gets past its conditions) is as it should be: said once, for every board, until it is changed
    _sbxExSig(id) { const c = (this._sbx.opts.items.find((i) => i.id === id) || {}).cfg || {}; return tplSig([canon([c.triggers || c.trigger || null, c.conditions || c.condition || null, c.sequence ? 1 : 0])]); },
    _sbxExMeant(id) { const r = (this._sync.aside || {})[asideKey(id)]; return r && r.level === 'meant' && r.sig === this._sbxExSig(id) ? r : null; },
    async _sbxExSay(id, on) {
      const name = this._boxName(id);
      try { await this._sync.asidePut(asideKey(id), on ? { level: 'meant', sig: this._sbxExSig(id) } : null); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return; }
      this._toast(on ? T('cfl_meant_done', { name }) : T('cfl_back_done', { name }), [{ text: T('undo'), fn: () => { this._ha.quiet(this._sbxExSay(id, !on), 'it says so if it can\'t', null); } }]);
      if (this._sbx) this._sbxExPane();
    },

    // ---- the pane
    // hide: entities whose setting is left out of the line (what made no difference, in a shake)
    _sbxExStepsHtml(steps, hide) {
      const h = new Set(hide || []), list = steps.filter((s) => !(s.op === 'set' && h.has(setKey(s))));
      // (the clock run on after the last thing done isn't part of what was done; nor is a wait before the first, or two in a row)
      while (list.length && list[list.length - 1].op === 'advance') list.pop();
      const shown = list.filter((s, j, all) => s.op !== 'advance' || (j && all[j - 1].op !== 'advance'));
      return `<span class="sbxfs">${shown.map((s) => this._chkStepText(s)).join(' → ') || T('sbx_sh_nothing_set')}</span>`;
    },
    // names in a sentence: "A, B & C"
    _sbxExNames(ids) { const l = ids.map((k) => `<b title="${esc(k)}">${esc(this._boxName(k))}</b>`); return l.length > 1 ? T('names_and', { list: l.slice(0, -1).join(', '), last: l[l.length - 1] }) : l.join(''); },
    // a time in a scenario that began at t0, in the home's zone: "8:00 AM", "8:00 AM the next day", else with its day
    _sbxExWhen(t, t0, secs = 'if') {
      const o = { tz: this._hass.config && this._hass.config.time_zone }, c = timeText(t, Object.assign({ secs }, o));
      return sameDay(t, t0, o) ? c : sameDay(t, t0 + 864e5, o) ? T('sbx_ex_d_next', { t: c }) : `${dayText(t, Object.assign({ weekday: true }, o))}, ${c}`;
    },
    // all that went on in a scenario, a line for each automation and script in the order they began: when, which, and what it changed
    _sbxExDidHtml(did, t0) {
      const when = (t) => this._sbxExWhen(t, t0), st = (id, v) => (v == null || v === '' ? T('sbx_ex_empty') : esc(this._stLow(id, v)));
      // (one that went to and fro many times: where it began and where it ended)
      const path = (s) => (s.path.length > 4 ? [s.path[0], null, s.path[s.path.length - 1]].map((v, i) => (i === 1 ? '…' : st(s.id, v))) : s.path.map((v) => st(s.id, v))).join(' → ');
      const sets = (s) => `<span title="${esc(s.id)}">${esc(this._boxName(s.id))}</span> ${[path(s), Object.keys(s.attrs).length ? esc(this._fmtAttrs(s.id, s.attrs)) : ''].filter(Boolean).join(', ')}`;
      const line = (d) => `<li data-key="${esc(d.id)}"><span class="sbxdt">${esc(d.n > 1 ? T('sbx_ex_d_nth', { t: when(d.t), n: d.n }) : when(d.t))}</span> <span class="sbxdw"><b title="${esc(d.id)}">${esc(this._boxName(d.id))}</b>${d.sets.length ? `<span class="sbxds">${d.sets.map(sets).join('<br>')}</span>` : ''}</span></li>`;
      const ul = (l) => `<ul class="sbxdid">${l.map(line).join('')}</ul>`, n = did.length > 10 ? 8 : did.length;
      return ul(did.slice(0, n)) + (did.length > n ? fold({ key: 'did-more', title: esc(P('sbx_ex_d_more', did.length - n)), body: ul(did.slice(n)) }) : '');
    },
    // a scenario in sentences: what goes differently in it than in another (outcome.js): the same time with nothing done, or, of two that
    // end two ways, the other one (vs). real: the states it began from
    _sbxExDiffHtml(s, real, vs = null) {
      const o = vs || s.idle, d = outcomeDiff(s, o, real), hand = new Set(s.steps.filter((x) => x.op === 'run').map((x) => x.id)), nm = (id) => this._sbxExNames([id]), mine = new Set(s.steps.filter((x) => x.op === 'set').map(setKey)), says = [];
      const val = (x, v) => (v == null || v === '' ? T('sbx_ex_empty') : esc(x.attr ? this._valLow(this._subjVal(x.id, x.attr, v)) : this._stLow(x.id, v))), num = (v) => v !== '' && isFinite(Number(v)), also = !vs && o.did.length;
      // (one that was run by hand is what was done, not what came of it)
      const more = d.more.filter((k) => !hand.has(k));
      if (more.length) { const names = this._sbxExNames(more), one = more.length === 1; says.push(also ? (one ? T('sbx_ex_d_also', { names }) : T('sbx_ex_d_also_n', { names })) : one ? T('sbx_ex_d_runs', { names }) : T('sbx_ex_d_runs_n', { names })); }
      if (d.fewer.length) { const names = this._sbxExNames(d.fewer); says.push(d.fewer.length === 1 ? T('sbx_ex_d_not', { names }) : T('sbx_ex_d_not_n', { names })); }
      // (how many times is only told of two that took as long)
      if (s.ms === o.ms) d.times.forEach((x) => says.push(P('sbx_ex_d_times', x.n, { name: nm(x.id), was: x.was })));
      // (what the function would have changed anyway ends so instead; what only this changes goes from what it was; what was set by hand
      // on the way isn't said to have gone from what it was before that)
      d.ends.forEach((x) => {
        const n = num(x.state), name = x.attr ? `<b title="${esc(x.id)}">${esc(this._subjName(x.id, x.attr))}</b>` : nm(x.id), v = val(x, x.state), was = val(x, x.was);
        if (x.by != null) says.push(T('sbx_ex_d_back', { name, by: val(x, x.by), v }));
        else if (vs || x.was == null || (!x.idle && mine.has(setKey(x)))) says.push(n ? T('sbx_ex_d_ends_n', { name, v }) : T('sbx_ex_d_ends', { name, v }));
        else if (x.idle) says.push(n ? T('sbx_ex_d_instead_n', { name, v, was }) : T('sbx_ex_d_instead', { name, v, was }));
        else says.push(T('sbx_ex_d_goes', { name, v, was }));
      });
      // (what ends the same, and was so for longer, or at another time: a lamp on all day and one on for an hour both end off. Of two endings
      // of the same things only what ends differently is told)
      const dur = (a, b) => { const f = [a, b].map((x) => this._cmpFor(x)); return f[0] === f[1] ? [a, b].map((x) => this._cmpFor(x, true)) : f; };
      const whens = (a, b) => { const f = [a, b].map((x) => this._sbxExWhen(x, s.at, false)); return (f[0] === f[1] ? [a, b].map((x) => this._sbxExWhen(x, s.at)) : f).map((x) => esc(x)); };
      if (!vs) d.held.forEach((x) => {
        const name = x.attr ? `<b title="${esc(x.id)}">${esc(this._subjName(x.id, x.attr))}</b>` : nm(x.id), v = val(x, x.state), at = num(x.state), moved = x.t != null && x.t0 != null && Math.abs(x.t - x.t0) >= 1000, [t, was] = moved ? whens(x.t, x.t0) : [];
        if (x.stay) { const [d, was] = dur(x.ms, x.was); const t1 = whens(x.t, x.t)[0]; says.push(at ? T('sbx_ex_d_stay_n', { name, v, t: t1, d, was }) : T('sbx_ex_d_stay', { name, v, t: t1, d, was })); } else if (Math.abs(x.ms - x.was) >= 1000) {
          const [f, g] = dur(x.ms, x.was);
          says.push(moved ? (at ? T('sbx_ex_d_for_from_n', { name, v, d: f, was: g, t, t0: was }) : T('sbx_ex_d_for_from', { name, v, d: f, was: g, t, t0: was })) : at ? T('sbx_ex_d_for_n', { name, v, d: f, was: g }) : T('sbx_ex_d_for', { name, v, d: f, was: g }));
        } else if (moved) says.push(at ? T('sbx_ex_d_from_n', { name, v, t, t0: was }) : T('sbx_ex_d_from', { name, v, t, t0: was }));
        else says.push(P('sbx_ex_d_goes_n', x.n, { name, v, was: x.n0 }));
      });
      if (!vs) d.moved.forEach((x) => { const [t, was] = whens(x.t, x.was); says.push(T('sbx_ex_d_at', { name: nm(x.id), t, was })); });
      if (!vs) d.sent.forEach((x) => { const [t, was] = whens(x.t, x.was); says.push(T('sbx_ex_d_sent', { name: nm(x.id), t, was })); });
      if (!vs) d.said.forEach((id) => says.push(T('sbx_ex_d_said', { name: nm(id) })));
      if (!vs && s.ms > 864e5 + 6e4 && o.did.length) says.push(esc(T('sbx_ex_d_long', { d: this._cmpFor(s.ms) })));
      if (!says.length && d.more.length) says.push(T('sbx_ex_d_runs', { names: this._sbxExNames(d.more) }));
      return says.map((x) => `<span class="sbxol">${x}</span>`).join('');
    },
    // two scenarios that set the same things and ended two ways, each by what is its own: the order, or the time between, as their steps have
    // it; where those read the same, when it was set, and which piece ran before it in the one and after it in the other. (Both read "Set
    // the counter to 253": the wait before the first thing done is left out of a line of steps) → [html, html]
    _sbxExTwo(a, b, hide) {
      const h = new Set(hide || []), txt = [a, b].map((s) => this._sbxExStepsHtml(s.steps, hide));
      if (txt[0] !== txt[1]) return txt;
      const acts = (s) => { let t = s.at; return s.steps.map((st) => { if (st.op === 'advance') { t += st.ms; return null; } return { st, t }; }).filter((x) => x && !(x.st.op === 'set' && h.has(setKey(x.st)))); };
      const A = acts(a), B = acts(b), i = A.findIndex((x, k) => B[k] && B[k].t !== x.t);
      if (i < 0) return [a, b].map((s) => this._sbxExStepsHtml(s.steps));
      const p = A[i], q = B[i], ends = new Set(outcomeDiff(a, b, {}).ends.map((x) => x.id)), other = new Map(b.did.map((d) => [d.id, d.t]));
      // (one that the thing set started itself is as long after it in both, so it is on the same side of it)
      const past = (t0, t, u0, u) => (t > t0 && u <= u0) || (t >= t0 && u < u0);
      const side = a.did.map((d) => { const u = other.get(d.id); return u == null ? null : past(p.t, d.t, q.t, u) ? { d, first: true } : past(q.t, u, p.t, d.t) ? { d, first: false } : null; }).filter(Boolean);
      const by = side.find((x) => x.d.sets.some((s) => ends.has(s.id))) || null, step = this._chkStepText(p.st), whole = this._sbxExWhen(p.t, a.at, false) !== this._sbxExWhen(q.t, a.at, false);
      const say = (t, before) => { const w = this._sbxExWhen(t, a.at, whole ? false : 'if'); return !by ? T('sbx_sh_when', { step, t: esc(w) }) : before ? T('sbx_sh_before', { step, t: esc(w), name: this._sbxExNames([by.d.id]) }) : T('sbx_sh_after', { step, t: esc(w), name: this._sbxExNames([by.d.id]) }); };
      return [say(p.t, by && by.first), say(q.t, by && !by.first)];
    },
    // what came of a scenario: with nothing done, all that goes on; else what goes differently, with all of it under a fold. adds: the pieces that
    // no saved check runs. (Stopped before there was anything to tell it beside: all of it)
    _sbxExOutHtml(s, real, adds = null) {
      const all = this._sbxExDidHtml(s.did, s.at), plain = s.none || !s.idle;
      return (plain ? all : this._sbxExDiffHtml(s, real) || `<span class="sbxol">${T('sbx_sh_same')}</span>`) + (adds && adds.length ? `<span class="sbxol"><span class="sbxk">${T('sbx_ex_o_new')}</span> ${this._sbxExNames(adds)}</span>` : '')
        + (plain ? '' : fold({ key: 'did', cls: 'sbxall', title: T('sbx_ex_d_all'), body: all }));
    },
    // (0.39.0b11) what a shake tried: each input with the values it was given, those nobody saw said apart; how much of all there was
    // that comes to; and what was left as it is
    // (0.39.0b13) of a piece no way was found for: the limits its triggers go by, with what was tried against each, or why one can't be
    // told as things are. "No way found" of a sensor in °F and a limit in °C left nobody able to see which of the two was at fault
    _sbxExLims(x, id, cond) {
      const nm = (k, a) => `<b title="${esc(k)}">${esc(this._subjName(k, a || null))}</b>`, unit = (u) => (u == null ? T('sbx_ex_lim_nounit') : esc(u));
      const say = (s, up) => { const l = `${esc(String(s.own))}${s.unit ? ' ' + esc(s.unit) : ''}`, w = s.from ? `${l} (${nm(s.from)})` : l; return up ? T('sbx_ex_lim_above', { l: w }) : T('sbx_ex_lim_below', { l: w }); };
      const why = (s) => { const name = s.from ? nm(s.from) : ''; return !name ? T('sbx_ex_lim_bad') : s.why === 'gone' ? T('sbx_ex_lim_gone', { name }) : s.why === 'unit' ? T('sbx_ex_lim_unit', { name, unit: unit(s.unit) }) : T('sbx_ex_lim_nan', { name }); };
      return ((x.ins && x.ins.lims) || []).filter((l) => l.by === id && l.cond === cond).map((l) => {
        const sides = [[l.above, true], [l.below, false]].filter(([s]) => s), bad = sides.filter(([s]) => s.why), name = nm(l.id, l.attr);
        if (bad.length) return bad.map(([s]) => why(s)).join(' ');
        if (l.unfit) return T('sbx_ex_lim_unfit', { name, unit: unit(((this._hass.states[l.id] || {}).attributes || {}).unit_of_measurement) });
        return cond || !l.tried.length ? '' : T('sbx_ex_lim_tried', { name, vals: l.tried.map((v) => esc(String(this._subjVal(l.id, l.attr, v)))).join(', '), lim: sides.map(([s, up]) => say(s, up)).join(', ') });
      }).filter(Boolean).map((t) => `<p class="sbxlim">${t}</p>`).join('');
    },
    _sbxShName(k) { const [id, attr] = k.split('|'); return esc(this._subjName(id, attr)); },
    _sbxShWhat(sh) {
      const c = sh.cover, nm = (k) => this._sbxShName(k), val = (v, x) => esc(this._valLow(this._subjVal(v.id, v.attr, x)));
      const li = sh.vars.map((v) => `<li data-key="${esc(setKey(v))}"><b title="${esc(v.id)}">${nm(setKey(v))}</b>: ${v.vals.map((x) => val(v, x)).join(' \u00b7 ')}${v.made.length ? ` <span class="muted">${T('sbx_sh_made', { list: v.made.map((x) => val(v, x)).join(', ') })}</span>` : ''}</li>`).join('');
      const many = isFinite(c.total) ? c.total.toLocaleString(this._hass.language || undefined) : T('sbx_sh_many');
      const says = [c.whole ? P('sbx_sh_all', c.total) : T('sbx_sh_part', { n: c.combos, total: many }), c.whole ? '' : c.pairs ? T('sbx_sh_pairs') : T('sbx_sh_nopairs'), c.orders > 1 ? T('sbx_sh_orders', { n: c.orders }) : ''].filter(Boolean).join(' ');
      return `<ul class="sbxshv">${li}</ul><p>${esc(says)}</p>`
        + (sh.left.length ? `<p class="muted">${P('sbx_sh_left', sh.left.length, { list: sh.left.map(nm).join(', ') })}</p>` : '');
    },
    _sbxExPane() {
      const g = this._sbx, box = this._$.drawer.querySelector('.sbex');
      if (!g || !box) return;
      if (!g.ex) { const f = this._sbxExBack(g); if (f) g.ex = f; }
      if (this._storeMode === 'shared' && !this._sync.aside && !g.exAsked) { g.exAsked = true; this._ha.quiet(this._sync.asideRead().then(() => { if (this._sbx === g && g.tab === 'ex') this._sbxExPane(); }), 'until it is read, what is intended shows like any other', null); }
      const x = g.ex, nm = (k) => esc(this._boxName(k)), can = !this._ver, mine = g.rec.steps.length && !g.exShown;
      const from = mine && !(x && x.running) ? `<div class="sbxfrom"><span class="muted">${T('sbx_ex_from')}</span>${seg({ act: 'sbx-ex-from', value: g.exFrom === 'here' ? 'here' : 'now', label: T('sbx_ex_from'), options: [['now', T('sbx_ex_from_now')], ['here', esc(P('sbx_ex_from_here', g.rec.steps.length))]] })}</div>` : '';
      // (a box picked on the board: only that one can be looked for, with all the time for it)
      const sel = this._sel && this._sbxExPieces(g).on.includes(this._sel) ? this._sel : null;
      const one = sel ? btn({ kind: 'text', act: 'sbx-ex-one', icon: 'mdi:target', text: T('sbx_ex_one', { name: nm(sel) }), data: { k: sel } }) : '';
      // (0.39.0b8) what it is for, then the one way to start; how it looks is under a fold
      const go = () => `<div class="sbxgo">${btn({ kind: 'primary', act: 'sbx-explore', icon: 'mdi:compass-outline', text: T('sbx_ex_go') })}${one}</div>`;
      // (0.39.0b12) the shake is a thing of its own, there from the start: under a menu of what Explore had found, nobody saw it
      const shakeBtn = btn({ act: 'sbx-shake', icon: 'mdi:vibrate', text: T('sbx_ex_way_shake') });
      if (!x) { this._put(box, `<div class="pad"><p>${T('sbx_ex_for')}</p>${from}${go()}<p class="sbxshfor">${T('sbx_sh_for')}</p><div class="sbxgo">${shakeBtn}</div>${fold({ key: 'ex-how', title: T('sbx_ex_how_h'), body: `<p class="muted">${T('sbx_ex_about')}</p><p class="muted">${T('sbx_ex_rest')}</p><p class="muted">${T('sbx_sh_about')}</p>` })}</div>`); return; }
      if (x.running) {
        const got = [...x.ex.targets.values()].filter((t) => t.level === 2), a = got.length, n = x.ex.targets.size, si = x.ex.singles;
        const bar = x.running === 'shake' ? (x.n ? [x.i || 0, x.n] : null) : si && !si.all ? [si.done, si.n] : null, so = a && x.running !== 'shake' ? `<p class="muted sbxsofar">${T('sbx_ex_found', { list: got.map((t) => nm(t.id)).join(', ') })}</p>` : '';
        this._put(box, `<div class="pad"><p role="status">${esc(x.running === 'shake' ? T('sbx_sh_running', { i: x.i || 0, n: x.n || '…' }) : T('sbx_ex_running', { i: x.i || 0, a, n }))}</p><progress ${bar ? `max="${bar[1]}" value="${bar[0]}"` : ''} aria-label="${esc(T(x.running === 'shake' ? 'sbx_ex_way_shake' : 'sbx_ex_go'))}"></progress> ${btn({ act: 'sbx-ex-stop', text: T('sbx_ex_stop') })}${so}</div>`);
        return;
      }
      const r = x.res, show = (key) => btn({ kind: 'text', act: 'sbx-ex-show', icon: 'mdi:play-outline', text: T('sbx_ex_show'), data: { k: key } });
      const show1 = (key) => btn({ kind: 'secondary', act: 'sbx-ex-show', icon: 'mdi:play-outline', text: T('sbx_ex_show'), data: { k: key } });
      const keep = (key) => (!can ? null : this._sbxExKept(key) ? null : btn({ kind: 'text', act: 'sbx-ex-keep', icon: 'mdi:clipboard-check-outline', text: T('sbx_ex_keep'), data: { k: key } }));
      const keptTag = (key) => (this._sbxExKept(key) ? ' ' + tag(T('sbx_ex_kept'), 'green') : '');
      const acts = (...b) => b.filter(Boolean).slice(0, 2);
      const meantBtn = (id) => (this._storeMode !== 'shared' || !can ? null : btn({ kind: 'text', act: 'sbx-ex-meant', icon: 'mdi:check-decagram-outline', text: T('cfl_meant'), data: { k: id }, label: T('cfl_meant_a', { what: this._boxName(id) }) }));
      const cfgOf = (id) => (g.opts.items.find((i) => i.id === id) || {}).cfg || {};
      // (0.39.0b9) of the function's rules as they are now: one changed or taken out since isn't said to be broken or held, and one made
      // since is said to be not looked for (unless it is one of those these runs were seen to keep)
      const fnr = can ? this._fnRules(g.label) : [], added = (s) => fnr.some((h) => ruleSame(h, s.x)), rulesNow = can ? this._rulesOf(g.label).filter((h) => h.k !== 'times') : null;
      const goals = r.goals.filter((gl) => gl.kind !== 'rule' || !rulesNow || rulesNow.some((h) => canon(h) === canon(gl.x)));
      const since = (rulesNow || []).filter((h) => !goals.some((gl) => gl.kind === 'rule' && canon(gl.x) === canon(h)) && !x.sug.some((s) => ruleSame(h, s.x))).length;
      // worth a look
      const look = [], aside = [];
      goals.filter((gl) => gl.found).forEach((gl) => {
        if (gl.kind === 'rule') look.push(result({ key: 'g-' + gl.key, how: 'bad', cls: 'sbxf k-rule', title: esc(T('sbx_ex_rule', { rule: this._ruleSays(gl.x), how: unhtml(this._ruleBroke(gl.x, gl.found.hit.r, { at: gl.found.at, end: gl.found.hit.until })) })) + keptTag(gl.key), say: this._sbxExStepsHtml(gl.found.steps), actions: [show1(gl.key), keep(gl.key)] }));
        else look.push(result({ key: 'g-' + gl.key, how: 'look', cls: 'sbxf k-fight', title: this._conflictText(gl.x), say: this._sbxExStepsHtml(gl.found.steps), actions: [show1(gl.key), this._cflActs(gl.x)[0]] }));
      });
      // (0.39.0b12) a piece is said to be stuck only when it was looked for: not when the time ran out before, nor when nothing that starts it
      // can be done here
      const none = r.pieces.filter((p) => p.level === 0 && p.none), yet = r.pieces.filter((p) => p.level < 2 && (!p.looked || r.incomplete.length) && !none.includes(p));
      r.pieces.filter((p) => p.level < 2 && p.looked && !r.incomplete.length).forEach((p) => {
        const meant = this._sbxExMeant(p.id), live = (this._hass.states[p.id] || {}).attributes || {}, ran = p.level === 0 && live.last_triggered ? Date.parse(live.last_triggered) : NaN;
        const never = p.never.map((i) => toList(cfgOf(p.id).conditions != null ? cfgOf(p.id).conditions : cfgOf(p.id).condition)[i]).filter(Boolean).map((c) => esc(condText(c, ...this._condWords())));
        const title = p.level ? T('sbx_ex_blocked', { name: `<b title="${esc(p.id)}">${nm(p.id)}</b>` }) : T('sbx_ex_nostart', { name: `<b title="${esc(p.id)}">${nm(p.id)}</b>` });
        const sub = p.level ? (never.length ? T('sbx_ex_blocked_c', { c: never.map((c) => `<i>${c}</i>`).join('; ') }) : T('sbx_ex_blocked_n')) + ' ' + esc(P('sbx_ex_in_n', r.tried))
          : isFinite(ran) ? T('sbx_ex_nostart_ran', { t: esc(dayText(ran, { year: true })) }) : esc(P('sbx_ex_in_n', r.tried));
        const lims = this._sbxExLims(x, p.id, !!p.level);
        const line = result({ key: 'p-' + p.id, how: 'look', cls: 'sbxf k-never', title, say: lims + sub, actions: [!meant && p.key ? show1(p.key) : null],
          apart: [meant ? btn({ kind: 'text', act: 'sbx-ex-back', icon: 'mdi:undo-variant', text: T('cfl_back'), data: { k: p.id }, label: T('cfl_back_a', { what: this._boxName(p.id) }) }) : meantBtn(p.id)] });
        (meant ? aside : look).push(line);
      });
      r.incomplete.filter((s) => !r.loops.includes(s)).forEach((s, i) => look.push(result({ key: 'gap-' + i, how: 'look', cls: 'sbxf k-gap', title: esc(T('sbx_ex_gap')), say: esc(cap(s.out.uncertain)) + ' ' + this._sbxExStepsHtml(s.steps), actions: [show1(s.key)] })));
      r.loops.forEach((s, i) => look.push(result({ key: 'l-' + i, how: 'look', cls: 'sbxf k-loop', title: esc(T('sbx_ex_loop_2')), say: this._sbxExStepsHtml(s.steps), actions: [show1(s.key)] })));
      const shown = r.pieces.filter((p) => r.scenarios.some((s) => s.covers.includes(p.id))).length, held = goals.filter((gl) => gl.kind === 'rule' && !gl.found), rules = goals.filter((gl) => gl.kind === 'rule').length + since;
      const head = `<p class="sbxhead" role="status"><b>${esc(this._sbxExHead(r))}</b> ${esc(P('sbx_ex_tried', r.tried, { d: this._cmpFor(Math.max(1000, Math.round(r.ms / 1000) * 1000)) }))}${x.stopped ? ' ' + esc(T('sbx_ex_stopped')) : ''}${r.singles && !r.singles.all ? ' ' + esc(T('sbx_ex_cut', { done: r.singles.done, n: r.singles.n })) : ''}</p>${yet.length ? `<p class="muted sbxyet">${P('sbx_ex_yet', yet.length, { list: yet.map((p) => nm(p.id)).join(', ') })}</p>` : ''}`;
      // (what was under way of what is played, so that nobody takes this for what would happen now)
      const rested = (x.rested || []).length ? `<p class="muted sbxrested">${P('sbx_ex_rested', x.rested.length, { list: this._sbxExNames(x.rested) })}</p>` : '';
      const more = `<div class="sbxgo">${btn({ act: 'sbx-ex-more', icon: 'mdi:magnify-plus-outline', text: T('sbx_ex_way_more') })}${shakeBtn}${btn({ kind: 'text', act: 'sbx-explore', icon: 'mdi:refresh', text: T('sbx_ex_way_again') })}${one}</div>`;
      // (a rule no scenario could be held to: that nothing was found to break it would say nothing)
      held.filter((gl) => gl.told.cant && !gl.told.ok && !gl.told.idle).forEach((gl) => look.push(result({ key: 'c-' + gl.key, how: 'unsure', cls: 'sbxf k-cantrule', title: T('sbx_ex_rule_cant', { rule: this._ruleText(gl.x) }), say: esc(this._sbxExCant(gl.told)),
        actions: [can ? btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:ruler', text: T('sbx_ex_rule_edit') }) : null] })));
      const lookHtml = look.length ? `<h4 class="sbexh">${esc(P('sbx_ex_flags', look.length))}</h4><div class="sbxlook">${look.join('')}</div>` : r.singles && !yet.length ? `<p class="muted sbxclean">${T('sbx_ex_clean')}</p>` : '';
      const heldHtml = held.length ? this._sbxExHeldHtml(held) : rules || !can ? '' : `<p class="muted">${T('sbx_ex_norules')} ${btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:ruler', data: { add: '1' }, text: T('chk_rule_add') })}</p>`;
      const sinceHtml = since ? `<p class="sbxsince">${esc(P('sbx_ex_rules_since', since))} ${btn({ kind: 'text', act: 'sbx-explore', icon: 'mdi:refresh', text: T('sbx_ex_way_again') })}</p>` : '';
      // scenarios to keep
      // (0.39.0b11) first those that run what no saved check runs; the others, which add nothing to the checks, under a fold
      const led = this._sbxExLed(x), news = led.filter((y) => !y.adds || y.adds.length), rest = led.filter((y) => y.adds && !y.adds.length), toKeep = (news.length ? news : led).filter((y) => !this._sbxExKept(y.s.key)).length;
      // (0.39.0b3) what a scenario is and what each of its two buttons is for, said once above them. What goes on anyway comes first, whatever
      // the saved checks run: each of the others is told by what goes differently from it
      const idle = r.scenarios.find((s) => s.none), firstUp = (l) => l.filter((y) => y.s === idle).concat(l.filter((y) => y.s !== idle));
      const top = firstUp(news.length && idle && !news.some((y) => y.s === idle) ? led.filter((y) => y.s === idle).concat(news) : news), under = firstUp(rest.filter((y) => !top.includes(y)));
      const ttl = (s) => (s.none && x.prefix ? `${this._sbxExStepsHtml(s.steps)} <span class="muted">${T('sbx_ex_idle_more')}</span>` : this._sbxExStepsHtml(s.steps));
      const scRow = ({ s, adds }) => row({ key: 's-' + s.key, cls: 'sbxsc' + (s === idle ? ' sbxidle' : ''), lead: `<ha-icon icon="${s === idle ? 'mdi:calendar-today-outline' : 'mdi:script-text-play-outline'}"></ha-icon>`, title: ttl(s) + keptTag(s.key), sub: this._sbxExOutHtml(s, x.real, adds), actions: acts(show(s.key), keep(s.key)) });
      const does = (icon, what, says) => `<dt><ha-icon icon="${icon}" aria-hidden="true"></ha-icon>${esc(what)}</dt><dd>${esc(says)}</dd>`;
      const scWhat = `<div class="sbxwhat"><p>${esc(r.scenarios.length === 1 ? T('sbx_ex_sc_what_1') : T('sbx_ex_sc_what'))}</p>${idle && r.scenarios.length > 1 ? `<p>${esc(T('sbx_ex_sc_beside'))}</p>` : !idle && r.idle && !r.idle.did.length ? `<p>${esc(T('sbx_ex_sc_quiet'))}</p>` : ''}<dl>${does('mdi:play-outline', T('sbx_ex_show'), T('sbx_ex_show_does'))}${can ? does('mdi:clipboard-check-outline', T('sbx_ex_keep'), T('sbx_ex_keep_does')) : ''}</dl></div>`;
      const scs = r.scenarios.length ? `<div class="sbxsec" data-key="scs"><div class="sbxsh"><h4 class="sbexh">${esc(shown === r.pieces.length ? P('sbx_ex_sc_h', r.scenarios.length) : P('sbx_ex_sc_h_part', r.scenarios.length, { a: shown, all: r.pieces.length }))}</h4>${can && toKeep ? btn({ act: 'sbx-ex-keep', icon: 'mdi:clipboard-check-multiple-outline', text: news.length && rest.length ? P('sbx_ex_keep_new', toKeep) : P('sbx_ex_keep_all', toKeep), data: { k: 'all' } }) : ''}</div>${scWhat}`
        + (news.length ? '' : `<p class="sbxhad">${T('sbx_ex_had_all')}</p>`) + top.map(scRow).join('') + (under.length ? fold({ key: 'ex-had', title: esc(news.length ? P('sbx_ex_had_h', under.length) : P('sbx_ex_had_show', under.length)), body: under.map(scRow).join('') }) : '') + '</div>' : '';
      // each piece, with the least it takes
      const ways = r.pieces.filter((p) => p.level === 2 && p.key);
      const byPiece = ways.length ? fold({ key: 'ex-pieces', title: esc(P('sbx_ex_pieces_h', ways.length)), body: ways.map((p) => row({ key: 'w-' + p.id, title: `<b title="${esc(p.id)}">${nm(p.id)}</b>`, sub: this._sbxExStepsHtml(r.all.get(p.key).steps), actions: acts(show(p.key)) })).join('') }) : '';
      // rules it seems to keep
      // (0.39.0b3) added: here, or since (opened with Edit, changed and saved: the function has that rule now, but for its time)
      const sugLeft = x.sug.filter((s) => !added(s)).length;
      const sug = x.sug.length && can ? `<div class="sbxsec" data-key="sug"><div class="sbxsh"><h4 class="sbexh">${esc(P('sbx_ex_rules_h', x.sug.length))}</h4>${sugLeft > 1 ? btn({ act: 'sbx-ex-rule', icon: 'mdi:ruler', text: P('sbx_ex_rule_all', sugLeft), data: { i: 'all' } }) : ''}</div><p class="muted">${T('sbx_ex_rules_lead')}</p>`
        + x.sug.map((s, i) => row({ key: 'r-' + canon(s.x), cls: 'sbxrl', lead: '<ha-icon icon="mdi:ruler"></ha-icon>', title: esc(this._ruleSays(s.x)) + (added(s) ? ' ' + tag(T('sbx_ex_rule_added'), 'green') : ''), sub: esc(P('sbx_ex_rule_n', s.n, { of: s.of }) + (s.open ? ' ' + P('sbx_ex_rule_open', s.open) : '')),
          actions: added(s) ? [] : acts(btn({ kind: 'text', act: 'sbx-ex-rule', icon: 'mdi:plus', text: T('sbx_ex_rule_add'), data: { i: String(i) }, label: T('sbx_ex_rule_add_a', { rule: this._ruleSays(s.x) }) }),
            btn({ kind: 'text', act: 'rules-edit-from', icon: 'mdi:pencil-outline', text: T('sbx_ex_rule_edit'), data: { x: JSON.stringify(s.x) }, label: T('sbx_ex_rule_edit_a', { rule: this._ruleSays(s.x) }) })) })).join('') + '</div>' : '';
      // the shake
      const sh = x.shake, two = (a, b) => this._sbxExTwo(r.all.get(a.key), r.all.get(b.key), r.inert), day = r.idle && r.idle.did.length ? fold({ key: 'sh-day', title: T('sbx_sh_nothing_set'), body: this._sbxExDidHtml(r.idle.did, r.idle.at) }) : '';
      const ended = (o) => { const s = r.all.get(o.key); return s.idle ? this._sbxExDiffHtml(s, x.real) || T('sbx_sh_same') : this._sbxExDidHtml(s.did, s.at); };
      // (they are told by one of them; the others end the same way, and may have taken longer or shorter over it)
      const wide = (o) => {
        const w = o.wide;
        if (!w) return '';
        const name = w.attr ? `<b title="${esc(w.id)}">${esc(this._subjName(w.id, w.attr))}</b>` : this._sbxExNames([w.id]), v = esc(w.attr ? this._valLow(this._subjVal(w.id, w.attr, w.state)) : this._stLow(w.id, w.state)), same = this._cmpFor(w.lo) === this._cmpFor(w.hi), [lo, hi] = [w.lo, w.hi].map((ms) => this._cmpFor(ms, same)), at = w.state !== '' && isFinite(Number(w.state));
        const t = at ? T('sbx_sh_wide_n', { name, v, lo, hi }) : T('sbx_sh_wide', { name, v, lo, hi });
        return `<span class="sbxol sbxwide">${w.n === o.n ? T('sbx_sh_wide_all', { n: o.n }) : T('sbx_sh_wide_some', { n: w.n })} ${t}</span>`;
      };
      const shake = !sh ? '' : sh.none ? `<div class="sbxsec" data-key="shake"><h4 class="sbexh">${T('sbx_sh_h')}</h4><p class="muted">${T('sbx_sh_none')}</p></div>`
        : `<div class="sbxsec" data-key="shake"><h4 class="sbexh">${T('sbx_sh_h')}</h4><p>${esc(P('sbx_sh_tried', sh.cover.seqs, { inputs: P('sbx_sh_inputs', sh.vars.length) }))}${sh.cover.seqs < sh.of ? ' ' + T('sbx_sh_short', { of: sh.of }) : ''}</p>`
          + (sh.read ? '' : `<p class="muted">${T('sbx_sh_nohist')}</p>`) + fold({ key: 'sh-what', title: T('sbx_sh_what_h'), body: this._sbxShWhat(sh) })
          + (r.inert.length ? `<p class="sbxinert">${T('sbx_sh_inert', { list: r.inert.map((k) => this._sbxShName(k)).join(', ') })}</p>` : '')
          // the same things set, ending two ways: the order, or the time between, decides. (0.39.0b12) Before how they all ended: it is what there is to find out
          + (r.orders.length ? `<h4 class="sbexh">${esc(P('sbx_sh_order_h', r.orders.length))}</h4><p class="muted">${T('sbx_sh_order_lead')}</p>${r.ordersIn ? `<p class="muted">${esc(P('sbx_sh_order_in', r.ordersIn))}</p>` : ''}` + r.orders.slice(0, 5).map(([a, b], i) => row({ key: 'ord-' + i, cls: 'sbxf k-fight sbxord', lead: '<ha-icon icon="mdi:swap-vertical-bold"></ha-icon>',
            title: `${two(a, b)[0]}<span class="sbxvs">${this._sbxExDiffHtml(r.all.get(a.key), x.real, r.all.get(b.key))}</span>`,
            sub: `<span class="sbxbut">${T('sbx_sh_but')}</span> ${two(a, b)[1]}<span class="sbxvs">${this._sbxExDiffHtml(r.all.get(b.key), x.real, r.all.get(a.key))}</span>`,
            actions: acts(btn({ kind: 'text', act: 'sbx-ex-show', icon: 'mdi:play-outline', text: T('sbx_sh_show_a'), data: { k: a.key } }), btn({ kind: 'text', act: 'sbx-ex-show', icon: 'mdi:play-outline', text: T('sbx_sh_show_b'), data: { k: b.key } })) })).join('') : `<p class="muted">${T('sbx_sh_order_none')}</p>`)
          + `<p class="muted sbxended">${esc(P('sbx_sh_out_h', r.outcomes.length))} ${T('sbx_sh_beside')}</p>${day}` + r.outcomes.slice(0, 8).map((o, i) => row({ key: 'o-' + i, cls: 'sbxout', lead: `<span class="fbn">${o.n}</span>`, title: ended(o), sub: `${T('sbx_sh_eg')} ${this._sbxExStepsHtml(r.all.get(o.key).steps, r.inert)}${wide(o)}`, actions: acts(show(o.key), o.wide && o.wide.far !== o.key ? btn({ kind: 'text', act: 'sbx-ex-show', icon: 'mdi:play-outline', text: o.wide.more ? T('sbx_sh_show_long') : T('sbx_sh_show_short'), data: { k: o.wide.far } }) : null) })).join('')
          + (r.outcomes.length > 8 ? `<p class="muted">${esc(P('sbx_sh_out_more', r.outcomes.length - 8))}</p>` : '')
          + '</div>';
      // what it couldn't tell
      const ins = x.ins || { says: [], zwave: [] }, slots = ins.says.filter((s) => /\{/.test(s.v)).length, cant = [];
      r.unknown.forEach((u) => cant.push(row({ key: 'u-' + u.svc, lead: '<ha-icon icon="mdi:help-circle-outline"></ha-icon>', title: esc(T('sbx_ex_unknown', { svc: u.svc, name: this._boxName(u.by) })), actions: acts(show(u.key)) })));
      if (r.asked) cant.push(`<p>${esc(P('sbx_ex_asked', r.asked))}</p>`);
      if (x.off.length) cant.push(`<p>${T('sbx_ex_off', { list: x.off.map(nm).join(', ') })}</p>`);
      if (none.length) cant.push(`<p>${P('sbx_ex_none', none.length, { list: none.map((p) => nm(p.id)).join(', ') })}</p>${none.map((p) => this._sbxExLims(x, p.id, false)).join('')}`);
      if (slots || ins.zwave.length) cant.push(`<p>${esc(T('sbx_ex_not_tried', { what: [slots ? P('sbx_ex_nt_say', slots) : '', ins.zwave.length ? P('sbx_ex_nt_zw', ins.zwave.length) : ''].filter(Boolean).join(', ') }))}</p>`);
      const cantHtml = cant.length ? fold({ key: 'ex-cant', title: T('sbx_ex_cant_h'), body: cant.join('') }) : '';
      const asideHtml = aside.length ? fold({ key: 'ex-meant', title: P('cfl_meant_n', aside.length), body: aside.join('') }) : '';
      this._put(box, `<div class="pad sbxres">${head}${rested}${from}${more}${x.last === 'shake' ? shake : ''}${lookHtml}${heldHtml}${sinceHtml}${scs}${byPiece}${sug}${x.last === 'shake' ? '' : shake}${asideHtml}${cantHtml}</div>`);
    },
};
