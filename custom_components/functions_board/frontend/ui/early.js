import { btn, condText, earlyIn, earlyKey, earlyMeant, errText, esc, fmtDiffDur, fold, P, row, slowRun, T } from '../lib/index.js';

const KEEP_MS = 600000;

export const earlyPart = {
    /* ======================================================================================================
       part: early: trouble seen early (0.39.0): automations that nothing gets through any more, that stopped running in the rhythm
       they had, or whose last run took far longer than their own do (lib/early.js says when). Shown in Home health's Runs and in
       the Problems of the function each is in. What is not as usual is judged by the integration (early.py, from the runs it
       keeps and Home Assistant's traces: functions_board/early), so a function's entity says it with no board open; this part
       reads that answer, says it, and counts it with the function's problems. It reads only; a person can say one is intended
       (lib/boardsync.js: aside). Owns _early, _earlyBusy (PARTS):
         _early { at, found: [{ f: the finding (sig: what a word about it is about), cond: the condition in words }], failed: Map(id → { edited }), runs: Map(id → its runs) }
       ====================================================================================================== */
    plug() {
      const of = (el) => ((this._early && this._early.found) || []).find((x) => earlyKey(x.f) === el.dataset.k);
      return {
        state: () => { this._early = null; this._earlyBusy = false; },
        actions: {
          'early-meant': (el) => { const x = of(el); if (x) this._ha.quiet(this._earlySay(x, true), 'it says so if it can\'t', null); },
          'early-back': (el) => { const x = of(el); if (x) this._ha.quiet(this._earlySay(x, false), 'it says so if it can\'t', null); },
        },
      };
    },
    // logic: [{ id, cfg }]: the automations it is about (the integration judges every one; a condition is said from the config)
    async _earlyRead(logic) {
      const cfgOf = new Map(logic.filter((x) => x.id.startsWith('automation.') && this._hass.states[x.id]).map((x) => [x.id, x.cfg])), now = Date.now();
      const got = this._storeMode === 'shared' ? await this._ws({ type: 'functions_board/early' }, { optional: 'without it nothing is said to be not as usual', fallback: null }) : null;
      const e = earlyIn(got, now);
      const found = e.found.filter((f) => cfgOf.has(f.id)).map((f) => ({ f, cond: f.kind === 'blocked' && cfgOf.get(f.id) ? this._earlyCond(cfgOf.get(f.id), f.step) : '' }));
      return (this._early = { at: now, found, failed: e.failed, runs: e.runs });
    },
    // the condition that stopped it, in words ("condition/1" is its second)
    _earlyCond(cfg, step) {
      const m = /^condition\/(\d+)/.exec(step || ''), list = [].concat(cfg.conditions || cfg.condition || []);
      return m && list[+m[1]] ? condText(list[+m[1]], (k) => this._nameOf(k)) : '';
    },
    // one run of History's, against that automation's own: { usual } or null
    _earlySlow(id, t, secs) { return this._early && this._early.runs ? slowRun(this._early.runs.get(id), t, secs) : null; },
    // every automation's runs as the integration keeps them (Map id → [{ t, secs, how }]), once read
    _earlyRuns() { return (this._early && this._early.runs) || null; },
    _earlyIs(x) { return earlyMeant(x.f, this._sync.aside); },
    _earlyList(label, meant) { return ((this._early && this._early.found) || []).filter((x) => !!this._earlyIs(x) === !!meant && (!label || this._fnsOfKey(x.f.id).includes(label))); },
    // read for a function's Problems, in the background
    _earlyPrime() {
      if (this._earlyBusy || (this._early && Date.now() - this._early.at < KEEP_MS)) return;
      this._earlyBusy = true;
      const job = async () => {
        try {
          const ids = this._logicIds().filter((id) => id.startsWith('automation.'));
          const cfgs = await Promise.all(ids.map((id) => this._ha.quiet(this._liveConfig(id), 'without its config, which condition it is isn\'t said', null)));
          if (this._storeMode === 'shared' && !this._sync.aside) await this._sync.asideRead();
          const was = this._early ? this._early.found.length : 0;
          await this._earlyRead(ids.map((id, i) => ({ id, cfg: cfgs[i] })));
          if (was || this._early.found.length) { this._renderList(); this._renderHeader(); if (this._page) this._pageRefresh(); }
        } finally { this._earlyBusy = false; }
        this._dbgSlow();
        if (this._dw.state && this._dw.state.mode === 'problems' && !this._page) this._openProblems(!!this._dw.state.dismissed);
      };
      this._ha.quiet(job(), 'whatever is not read leaves the part out of Problems', null);
    },
    async _earlySay(x, on) {
      const name = this._nameOf(x.f.id);
      try { await this._sync.asidePut(earlyKey(x.f), on ? { level: 'meant', sig: x.f.sig } : null); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return; }
      this._asideHeard();
      this._toast(on ? T('cfl_meant_done', { name }) : T('cfl_back_done', { name }), [{ text: T('undo'), fn: () => { this._ha.quiet(this._earlySay(x, !on), 'it says so if it can\'t', null); } }]);
    },
    /* ---------- in words */
    _earlyWhen(t) {
      const lang = this._hass.language || undefined, days = Math.round((Date.now() - t) / 864e5);
      return days < 2 ? esc(new Date(t).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' })) : esc(T('early_day_ago', { day: new Date(t).toLocaleDateString(lang, { month: 'short', day: 'numeric' }), ago: P('early_days', days) }));
    },
    _earlyFor(ms) { const h = Math.round(ms / 36e5); return h >= 48 ? P('early_days', Math.round(h / 24)) : fmtDiffDur(ms >= 36e5 ? Math.round(ms / 6e4) * 60 : Math.max(1, Math.round(ms / 1000))); },
    _earlyText(x) {
      const f = x.f, name = `<b title="${esc(f.id)}">${esc(this._nameOf(f.id))}</b>`, cond = x.cond ? `<i>${esc(x.cond)}</i>` : '';
      const main = f.kind === 'blocked' ? (cond ? (f.since ? T('early_blocked', { name, t: this._earlyWhen(f.since), cond }) : T('early_blocked_never', { name, cond })) : f.since ? T('early_blocked_some', { name, t: this._earlyWhen(f.since) }) : T('early_blocked_some_never', { name }))
        : f.kind === 'stopped' ? T('early_stopped', { name, t: this._earlyWhen(f.since), every: esc(this._earlyFor(f.every)) })
          : f.going ? T('early_going', { name, d: esc(this._earlyFor(f.secs * 1000)), usual: esc(this._earlyFor(f.usual * 1000)) }) : T('early_slower', { name, t: this._earlyWhen(f.t), d: esc(this._earlyFor(f.secs * 1000)), usual: esc(this._earlyFor(f.usual * 1000)) });
      return main + (f.edited ? ` <span class="warn">${T('early_edited', { t: this._earlyWhen(f.edited) })}</span>` : '');
    },
    _earlyRow(x, where, meant) {
      const id = x.f.id, k = earlyKey(x.f), name = this._nameOf(id), can = this._storeMode === 'shared';
      return row({ key: 'early-' + k, cls: 'hhrow earlyr', lead: `<ha-icon icon="${{ blocked: 'mdi:gate-alert', stopped: 'mdi:sleep', slower: 'mdi:timer-alert-outline' }[x.f.kind]}"></ha-icon>`, title: this._earlyText(x), sub: where ? esc(this._hhWhere(id)) : '',
        actions: [x.f.kind === 'stopped' ? btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('edit_2'), data: { key: id }, label: T('prob_edit', { name }) }) : btn({ kind: 'text', act: 'hh-traces', icon: 'mdi:timeline-clock-outline', text: T('hh_traces'), data: { key: id } }),
          ...(!can ? [] : meant ? [btn({ kind: 'text', act: 'early-back', icon: 'mdi:undo-variant', text: T('cfl_back'), data: { k }, label: T('cfl_back_a', { what: name }) })] : [btn({ kind: 'text', act: 'early-meant', icon: 'mdi:check-decagram-outline', text: T('cfl_meant'), data: { k }, title: T('early_meant_t'), label: T('cfl_meant_a', { what: name }) })])] });
    },
    // Home health's part of Runs, and a function's Problems (label)
    _earlyHtml(label) {
      const list = this._earlyList(label), meant = label ? [] : this._earlyList(null, true);
      if (!list.length && !meant.length) return '';
      const rows = list.map((x) => this._earlyRow(x, !label)).join('');
      if (label) return `<div class="pquiet pearly"><div class="pqhead"><b><ha-icon icon="mdi:pulse"></ha-icon>${T('early_title')}</b></div>${rows}</div>`;
      return `<div class="pearly" data-key="early"><h5>${T('early_title')}</h5>${rows}${meant.length ? fold({ key: 'early-meant', title: P('cfl_meant_n', meant.length), body: meant.map((x) => this._earlyRow(x, true, true)).join('') }) : ''}</div>`;
    },
    // since when an automation's runs have been failing, when that is since it was changed ('' when it isn't)
    _earlyFailed(id) { const x = this._early && this._early.failed.get(id); return x ? T('early_failed', { t: this._earlyWhen(x.edited) }) : ''; },
};
