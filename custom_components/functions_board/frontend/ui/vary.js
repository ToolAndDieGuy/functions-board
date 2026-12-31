import { btn, canon, checkVariations, cmpPut, dialog, dialogFoot, errText, esc, fold, P, row, isRule, sbxWaitsIn, shrinkCheck, shrinkVariation, T, tag, uid, unhtml, VARY_ORDER, varyKept, varyOutcome } from '../lib/index.js';

// how many more runs shortening may take, over every variation that breaks
const SHRINK_RUNS = 60;

export const varyPart = {
    /* ======================================================================================================
       part: vary: variations of a saved check (0.39.0b4). A check shows what a function does in one scenario; this tries the
       same scenario with one thing changed each time (lib/sandbox/vary.js: something it starts from, a value a step sets, how
       long a wait is, a step left out) and says which of them come out differently, by the check's own expectations and the
       function's rules. Each is the same run and the same rows as a comparison (lib/sandbox/compare.js, _cmpRowHtml), with
       "as it is" and "with this change" as the two sides. (0.39.0b11) One that breaks a rule is a fault, and is shortened to the
       steps it needs; one where what the check expects comes out otherwise is what the check hangs on. Either can be shown in
       the sandbox, or kept as a check of its own that expects what came of it. The check it starts from is never changed, and nothing is sent
       to the home. Owns _vary (PARTS):
         _vary  { label, id, name, sig: what it was worked out for, phase: run | done | err, i, n, list: [{ key, what, check, one,
                  outcome, short }], left, short: the check itself shortened when it fails as it is, ids: the check each was kept as, err }
       ====================================================================================================== */
    plug() {
      return {
        state: () => { this._vary = null; },
        actions: {
          'chk-vary': (el) => { this._ha.soft(this._varyOpen(el.dataset.id), 'the variations of a saved check', null); },
          'vary-show': (el) => { this._ha.quiet(this._varyShow(el.dataset.k), 'the sandbox says what it couldn\'t do', null); },
          'vary-keep': (el) => this._varyKeep(el.dataset.k),
        },
        // (what they came to is kept, so it is there again at once)
        places: { variations: { mode: 'checks', open: async (at) => { await this._placeOf('checks').open({}); await this._varyOpen(at.item); } } },
      };
    },
    _varySig(label, c) { return canon([label, this._judge.held(label, c), this._judge.mark(label)]); },
    // (0.39.0b9) the check, a rule or a piece is another now, while what came of its variations shows: tried again; deleted: closed
    _varyMoved() {
      const v = this._varyOn() ? this._vary : null, c = v && this._checksOf(v.label).find((x) => x.id === v.id);
      if (v && !c) this._closeModal(); else if (c && this._varySig(v.label, c) !== v.sig) this._ha.soft(this._varyOpen(v.id), 'the variations of a saved check, again', null);
    },
    _varyOn() { const m = this._$.modal; return !!this._vary && !m.hidden && !!m.querySelector('.varydlg'); },
    async _varyOpen(id) {
      const label = this._data.ui.current, c0 = this._checksOf(label).find((x) => x.id === id);
      if (!c0 || this._ver) return;
      const held = this._judge.held(label, c0), sig = this._varySig(label, c0);
      // (asked again for what it was worked out for already, as after a look in the sandbox: it is there)
      const had = this._vary && this._vary.sig === sig && this._vary.phase === 'done' ? this._vary : null;
      const v = this._vary = had || { label, id, name: c0.name, sig, phase: 'run', i: 0, n: 0, list: [], left: 0, short: null, ids: new Map(), err: '', own: c0, held };
      this._varyDraw(!this._varyOn());
      if (had) return;
      const mine = () => this._vary === v && this._varyOn();
      try {
        const run = await this._judge.open(label, [c0]), items = run.items[0];
        const go = (c) => run.side(0, {}, c), sides = [T('vary_as_is'), T('vary_changed')];
        const base = await go(held);
        if (!mine()) return;
        v.base = base;
        const made = checkVariations(held, base.eng ? base.eng.inputs() : null, sbxWaitsIn(items.map((x) => x.cfg)));
        v.n = made.list.length; v.left = made.left;
        let drawn = Date.now(), budget = SHRINK_RUNS;
        // (the check fails as it is: the steps that failure needs)
        // (a rule broken at some moment: what is expected at the end has no such moment, and less of the scenario says less of it)
        const firstBad = (r) => r.res.findIndex((x, i) => isRule(held.expect[i]) && x.says === 'broken' && x.at != null);
        if (firstBad(base) >= 0) { const s = await shrinkCheck(held, firstBad(base), go, 20, base); budget -= s.runs; if (s.cut) { s.res = (await go(s.check)).res; v.short = s; } if (!mine()) return; }
        for (const x of made.list) {
          const r = await go(x.check);
          if (!mine()) return;
          const one = Object.assign(cmpPut(held, base, r), { sides });
          const item = Object.assign({}, x, { one, outcome: varyOutcome(one), short: null, res: r.res });
          // (what breaks a rule is shortened to the steps that needs, while there are runs left for it)
          const bad = one.rows.find((q) => q.outcome === 'broken' && isRule(q.x));
          if (bad && budget > 1 && held.steps.length > 1) { const s = await shrinkVariation(held, x, bad.i, go, Math.min(budget, 20), r); budget -= s.runs; if (s.cut) { item.short = s; item.res = (await go(s.check)).res; } if (!mine()) return; }
          v.list.push(item);
          v.i++;
          if (Date.now() - drawn > 150) { this._varyDraw(); await this._clock.sleep(0); drawn = Date.now(); }
        }
        v.phase = 'done';
      } catch (e) { if (!mine()) return; v.phase = 'err'; v.err = errText(e); }
      this._varyDraw();
    },
    // what was changed, in words
    _varyWhat(w) {
      const nm = (id) => `<b title="${esc(id)}">${esc(this._boxName(id))}</b>`, st = (id, s) => esc(String(this._fmtState(id, s)).toLowerCase());
      if (w.kind === 'start') return T('vary_w_start', { name: nm(w.id), to: st(w.id, w.to), from: st(w.id, w.from) });
      if (w.kind === 'set') return T('vary_w_set', { n: w.i + 1, name: nm(w.id), to: st(w.id, w.to), from: st(w.id, w.from) });
      // (a wait of under ten seconds to its tenth: half of one second isn't one second)
      const dur = (ms) => (ms < 10000 && ms % 1000 ? `${Math.round(ms / 100) / 10} s` : this._cmpFor(ms, true));
      if (w.kind === 'wait') return T('vary_w_wait', { n: w.i + 1, to: esc(dur(w.to)), from: esc(dur(w.from)) });
      return T('vary_w_drop', { n: w.i + 1, step: this._chkStepText(w.step) });
    },
    _varySteps(c) { return `<span class="cksteps1">${esc(c.steps.map((x) => unhtml(this._chkStepText(x))).join(' → '))}</span>`; },
    _varyDraw(first) {
      const v = this._vary, m = this._$.modal;
      if (!v) return;
      if (first) {
        m.hidden = false;
        m.innerHTML = dialog({ help: 'testing#variations', cls: 'varydlg', wide: true, icon: 'mdi:vector-difference', title: T('vary_title', { name: esc(v.name) }), lead: T('vary_lead'),
          body: '<div class="varybody cmp"></div>', foot: dialogFoot({ cancel: 'close' }) });
      }
      const box = m.querySelector('.varybody');
      if (box) this._put(box, this._varyHtml(v));
    },
    _varyHtml(v) {
      if (v.phase === 'err') return `<p role="status" class="varysay" data-phase="err">${esc(T('vary_err', { e: v.err }))}</p>`;
      if (v.phase === 'run') return `<p role="status" class="varysay" data-phase="run">${esc(v.n ? T('vary_run_n', { i: v.i, n: v.n }) : T('vary_run'))}</p><progress ${v.n ? `max="${v.n}" value="${v.i}"` : ''} aria-label="${esc(T('vary_run'))}"></progress>`;
      const acts = (key, kept) => [btn({ kind: 'text', act: 'vary-show', icon: 'mdi:play-outline', text: T('sbx_ex_show'), data: { k: key } }),
        kept ? btn({ kind: 'text', icon: 'mdi:check', text: T('sbx_ex_kept'), disabled: true }) : btn({ kind: 'text', act: 'vary-keep', icon: 'mdi:clipboard-check-outline', text: T('sbx_ex_keep'), data: { k: key } })];
      const enough = (s, of) => `<span class="varyshort">${esc(P('vary_enough', s.check.steps.length, { of }))} ${this._varySteps(s.check)}</span>`;
      const told = v.list.filter((x) => x.outcome !== 'same' && x.outcome !== 'idle').sort((a, b) => VARY_ORDER.indexOf(a.outcome) - VARY_ORDER.indexOf(b.outcome)), calm = v.list.filter((x) => !told.includes(x));
      const nOf = (o) => v.list.filter((x) => x.outcome === o).length;
      const parts = [nOf('rule') ? P('vary_n_rule', nOf('rule')) : '', nOf('hangs') ? P('vary_n_hangs', nOf('hangs')) : '', calm.length ? P('vary_n_same', calm.length) : '', nOf('fixed') ? P('vary_n_fixed', nOf('fixed')) : '', nOf('cant') ? P('vary_n_cant', nOf('cant')) : '', nOf('already') ? P('vary_n_already', nOf('already')) : ''].filter(Boolean);
      const worst = VARY_ORDER.find((o) => nOf(o));
      const say = !v.list.length ? T('vary_none') : `${P('vary_tried', v.list.length)} ${parts.join(', ')}.${v.left ? ' ' + P('vary_left', v.left) : ''}`;
      // the check itself, when it fails as it is: the steps the failure needs
      const own = v.base && v.base.says === 'fail' ? `<section class="fbsec varyown" data-key="own"><h4>${T('vary_own_h')}</h4>${v.short ? row({ key: 'vary-short', cls: 'varyr', title: enough(v.short, v.held.steps.length), actions: acts('short', this._varyKept('short')) }) : ''}<p class="muted">${T('vary_own_l')}</p></section>` : '';
      const rows = told.map((x) => row({ key: 'vary-' + x.key, cls: `varyr varyr-${x.outcome}`, title: `${x.outcome === 'rule' ? tag(T('vary_t_rule'), 'red') : x.outcome === 'hangs' ? tag(T('vary_t_hangs'), 'neutral') : this._cmpOutTag(x.outcome)} <span class="varyw">${this._varyWhat(x.what)}</span>`,
        sub: `<div class="cmprows">${x.one.rows.filter((r) => r.outcome !== 'same' && r.outcome !== 'idle').map((r) => this._cmpRowHtml(x.one, r, r.outcome === 'broken' && !isRule(r.x))).join('')}</div>${x.short ? enough(x.short, x.check.steps.length) : ''}`, actions: acts(x.key, this._varyKept(x.key)) })).join('');
      const same = calm.length ? fold({ key: 'vary-same', title: esc(P('vary_same_h', calm.length)), body: `<ul class="varysame">${calm.map((x) => `<li>${this._varyWhat(x.what)}</li>`).join('')}</ul>` }) : '';
      return `<p role="status" class="varysay" data-phase="done" data-out="${esc(worst || '')}">${esc(say)}</p>${own}${told.length ? `<section class="fbsec varydiff" data-key="diff"><h4>${T('vary_diff_h')}</h4>${rows}</section>` : ''}${same}`;
    },
    // is it one of the function's checks (asked of the function: one undone, or deleted since, can be kept again)
    _varyKept(key) { const v = this._vary, id = v.ids.get(key); return !!id && this._checksOf(v.label).some((c) => c.id === id); },
    // the scenario a key stands for: a variation (shortened where it was), or the check itself shortened
    _varyCheck(key) {
      const v = this._vary;
      if (!v) return null;
      if (key === 'short') return v.short ? { check: v.short.check, res: v.short.res, was: v.base.res, name: T('vary_name_short', { name: v.name }) } : null;
      const x = v.list.find((y) => y.key === key);
      return x ? { check: (x.short || x).check, res: x.res, name: `${v.name}: ${unhtml(this._varyWhat(x.what))}` } : null;
    },
    // played in the sandbox, step by step (the dialog is asked for again from the check's menu: what it found is kept)
    async _varyShow(key) {
      const s = this._varyCheck(key);
      if (!s) return;
      this._closeModal();
      await this._checkPlay(Object.assign({}, s.check, { name: s.name }), 0, { word: T('go_back_vary'), at: { fn: this._vary.label, panel: 'variations', item: this._vary.id } });
    },
    // kept as a check of its own, with what the check it came from expects, as it came out here (0.39.0b11: kept with the other's
    // words, a check of a day with Away on failed from the first). (The function's rules are held to every check anyway)
    async _varyKeep(key) {
      const v = this._vary, s = this._varyCheck(key);
      if (!v || !s || this._ver) return;
      const { expect, broke } = varyKept(v.own.expect, s.res, s.was), id = v.ids.get(key) || uid(), name = s.name.slice(0, 160);
      v.ids.set(key, id);
      const c = this._checkMade(Object.assign({}, s.check, { id, name, expect, start: this._checkCapture(v.label, { states: this._hass.states, at: s.check.at, had: s.check.start, expect, items: s.check.items }).start }), (x) => this._toast(x));
      if (!c) return;
      const heard = await this._checkHeard(v.label, c, new Set(broke.map(canon)));
      if (heard.cant || heard.other) { this._toast(T('chk_not_kept', { name, why: heard.cant || heard.other })); return; }
      const r = await this._boardChange([{ op: 'check', label: v.label, id, on: null, to: c }], { label: v.label, text: T('chk_u_save', { name }) });
      if (!r.ok) { this._toast(r.said); return; }
      this._toast(P('sbx_ex_kept_n', 1), [{ text: T('undo'), fn: this._undoLast() }]);
      this._varyDraw();
    },
};
