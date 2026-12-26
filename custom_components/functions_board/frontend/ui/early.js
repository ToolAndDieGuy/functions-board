import { btn, condText, earlyKey, earlyMeant, earlyOf, earlyRuns, earlySig, errText, esc, failedSince, fmtDiffDur, fold, P, row, slowRun, T, tplSig, canon } from '../lib/index.js';

const DAYS = 10, KEEP_MS = 600000;

export const earlyPart = {
    /* ======================================================================================================
       part: early: trouble seen early (0.39.0): automations that nothing gets through any more, that stopped running in the rhythm
       they had, or whose last run took far longer than their own do (lib/early.js says when). Shown in Home health's Runs and in
       the Problems of the function each is in. It goes by the traces Home Assistant keeps, what the recorder has of when each
       ran, and what the integration has kept by listening (tplwatch.py: functions_board/rhythm). It reads only; a person can say
       one is meant to be like that (lib/boardsync.js: aside). Owns _early, _earlyBusy (PARTS):
         _early { at, found: [{ f, cfg: its configuration's mark, cond: the condition in words }], failed: Map(id → { edited }), runs: Map(id → its runs) }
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
    // logic: [{ id, cfg }]; traces: trace/list's, or null when it couldn't be read; light: the recorder isn't asked (Home's
    // own look)
    async _earlyRead(logic, traces, light) {
      const autos = logic.filter((x) => x.id.startsWith('automation.') && this._hass.states[x.id]), now = Date.now(), from = now - DAYS * 864e5;
      const shared = this._storeMode === 'shared', ids = autos.map((x) => x.id);
      const none = { optional: 'without it, what is said goes by what else there is', fallback: null };
      const [kept, rec] = await Promise.all([shared ? this._ws({ type: 'functions_board/rhythm' }, none) : null,
        shared && !light ? this._ws({ type: 'functions_board/past_events', start: from / 1000, end: now / 1000, event_types: [], automations: ids.slice(0, 500) }, none) : null]);
      const skew = kept && kept.now ? now - kept.now * 1000 : 0, ms = (t) => t * 1000 + skew, by = (list) => { const m = new Map(); (list || []).forEach(([id, r]) => { if (!m.has(id)) m.set(id, []); m.get(id).push(r); }); return m; };
      const starts = by(((rec && rec.starts) || []).map((s) => [s.id, { t: s.t * 1000, secs: null }]));
      const itemOf = new Map(ids.map((id) => [String((this._hass.states[id].attributes || {}).id), id])), tr = by((traces || []).filter((t) => t && t.timestamp && itemOf.has(String(t.item_id))).map((t) => [itemOf.get(String(t.item_id)), t]));
      const gaps = ((kept && kept.gaps) || []).map(([a, b]) => [ms(a), ms(b)]), found = [], failed = new Map(), runsOf = new Map();
      autos.forEach(({ id, cfg }) => {
        const st = this._hass.states[id], a = st.attributes || {}, k = (kept && kept.autos && kept.autos[id]) || {}, ent = this._entMap.get(id), made = ent && ent.created_at ? ent.created_at * 1000 : null;
        const list = (tr.get(id) || []).map((t) => ({ start: Date.parse(t.timestamp.start), end: Date.parse(t.timestamp.finish), exec: t.script_execution, step: t.last_step, error: t.error })).sort((x, y) => y.start - x.start);
        // (a trace has when a run ended; one a condition stopped is no run)
        const runs = earlyRuns((k.runs || []).map(([t, s]) => ({ t: ms(t), secs: s })), starts.get(id) || [], list.filter((t) => !['failed_conditions', 'failed_single', 'failed_max_runs'].includes(t.exec)).map((t) => ({ t: t.start, secs: Number.isFinite(t.end) ? (t.end - t.start) / 1000 : null })));
        runsOf.set(id, runs);
        const x = { id, on: st.state === 'on', runs, going: +a.current > 0, last: a.last_triggered ? Date.parse(a.last_triggered) : null, made, edited: k.edited ? ms(k.edited) : null,
          blind: gaps.concat((k.offs || []).map(([p, q]) => [ms(p), ms(q)])), traces: list };
        const f = earlyOf(x, now), bad = failedSince(x);
        if (bad) failed.set(id, bad);
        if (f) found.push({ f, cfg: cfg ? tplSig(canon(cfg)) : '', cond: f.kind === 'blocked' && cfg ? this._earlyCond(cfg, f.step) : '' });
      });
      const rank = { blocked: 0, stopped: 1, slower: 2 };
      found.sort((x, y) => rank[x.f.kind] - rank[y.f.kind] || (x.f.id < y.f.id ? -1 : 1));
      return (this._early = { at: now, found, failed, runs: runsOf });
    },
    // the condition that stopped it, in words ("condition/1" is its second)
    _earlyCond(cfg, step) {
      const m = /^condition\/(\d+)/.exec(step || ''), list = [].concat(cfg.conditions || cfg.condition || []);
      return m && list[+m[1]] ? condText(list[+m[1]], (k) => this._nameOf(k)) : '';
    },
    // one run of History's, against that automation's own: { usual } or null
    _earlySlow(id, t, secs) { return this._early && this._early.runs ? slowRun(this._early.runs.get(id), t, secs) : null; },
    _earlyIs(x) { return earlyMeant(x.f, x.cfg, this._sync.aside); },
    _earlyList(label, meant) { return ((this._early && this._early.found) || []).filter((x) => !!this._earlyIs(x) === !!meant && (!label || this._fnsOfKey(x.f.id).includes(label))); },
    // read for a function's Problems, in the background
    // light: for the counts, as soon as a function is open (the recorder isn't asked; Problems asks it when opened)
    _earlyPrime(light) {
      if (this._earlyBusy || (this._early && Date.now() - this._early.at < KEEP_MS && (light || !this._early.light))) return;
      this._earlyBusy = true;
      const job = async () => {
        try {
          const ids = this._logicIds().filter((id) => id.startsWith('automation.'));
          const [cfgs, traces] = await Promise.all([Promise.all(ids.map((id) => this._ha.quiet(this._liveConfig(id), 'an automation whose config can\'t be read isn\'t judged by it', null))),
            this._ws({ type: 'trace/list', domain: 'automation' }, { optional: 'without the traces, only its rhythm is gone by', fallback: null })]);
          if (this._storeMode === 'shared' && !this._sync.aside) await this._sync.asideRead();
          const was = this._early ? this._early.found.length : 0;
          (await this._earlyRead(ids.map((id, i) => ({ id, cfg: cfgs[i] })), traces, light)).light = !!light;
          if (was || this._early.found.length) { this._renderList(); this._renderHeader(); if (this._page) this._pageRefresh(); }
        } finally { this._earlyBusy = false; }
        this._dbgSlow();
        if (this._dw.state && this._dw.state.mode === 'problems' && !this._page) this._openProblems(!!this._dw.state.dismissed);
      };
      this._ha.quiet(job(), 'whatever is not read leaves the part out of Problems', null);
    },
    async _earlySay(x, on) {
      const name = this._nameOf(x.f.id);
      try { await this._sync.asidePut(earlyKey(x.f), on ? { level: 'meant', sig: earlySig(x.f, x.cfg) } : null); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return; }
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
