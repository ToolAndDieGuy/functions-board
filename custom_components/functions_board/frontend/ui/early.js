import { activityBars, activityCounted, activityOf, activityTrend, analyze, btn, earlyDead, earlyIn, earlyKey, earlyMeant, sharedCauses, errText, esc, fmtDiffDur, fold, P, QUIET_DAYS, row, seg, slowRun, stopAt, stopCond, T, dateText, dayKey, dayText } from '../lib/index.js';

const KEEP_MS = 600000;

export const earlyPart = {
    /* ======================================================================================================
       part: early: trouble seen early (0.39.0): automations that nothing gets through any more, that stopped running in the rhythm
       they had, or whose last run took far longer than their own do (lib/early.js says when). Shown in Home health's Runs and in
       the Problems of the function each is in. What is not as usual is judged by the integration (early.py, from the runs it
       keeps and Home Assistant's traces: functions_board/early), so a function's entity says it with no board open; this part
       reads that answer, says it, and counts it with the function's problems. It reads only; a person can say one is intended
       (lib/boardsync.js: aside). Owns _early, _earlyBusy (PARTS):
         _early { at, missed: it couldn't be read, found: [{ f: the finding (sig: what a word about it is about), cond: the condition in words }], failed: Map(id → { edited }), runs: Map(id → its runs) }
       ====================================================================================================== */
    plug() {
      const of = (el) => ((this._early && this._early.found) || []).find((x) => earlyKey(x.f) === el.dataset.k);
      return {
        state: () => { this._early = null; this._earlyBusy = false; this._act = null; this._actBusy = false; },
        actions: {
          'early-meant': (el) => { const x = of(el); if (x) this._ha.quiet(this._earlySay(x, true), 'it says so if it can\'t', null); },
          'early-back': (el) => { const x = of(el); if (x) this._ha.quiet(this._earlySay(x, false), 'it says so if it can\'t', null); },
        },
      };
    },
    // ids: the automations it is about (the integration judges every one). cfgOf(id): its config, asked only for one a condition
    // stops, to say which condition
    async _earlyRead(ids, cfgOf) {
      const mine = new Set(ids.filter((id) => id.startsWith('automation.') && this._hass.states[id])), now = Date.now();
      const got = this._storeMode === 'shared' ? await this._ws({ type: 'functions_board/early' }, { optional: 'without it nothing is said to be not as usual', fallback: null }) : null;
      const e = earlyIn(got, now), found = [];
      for (const f of e.found.filter((x) => mine.has(x.id))) {
        // (0.39.0b4) its config for each: which condition stops it, and what it goes by that isn't there (lib/early.js)
        const cfg = await this._ha.quiet(Promise.resolve(cfgOf(f.id)), 'without its config, which condition it is and what it goes by aren\'t said', null);
        found.push({ f, cond: cfg && f.kind === 'blocked' ? this._earlyCond(cfg, f.step) : '', dead: cfg ? earlyDead(analyze(cfg, false, (x) => this._known(x)).refs, (id) => this._hass.states[id]) : [] });
      }
      return (this._early = { at: now, found, failed: e.failed, runs: e.runs, missed: this._storeMode === 'shared' && !got });
    },
    // the condition that stopped it, in words: the very one, inside an "and" or an "or" too (lib/stopped.js)
    _earlyCond(cfg, step) {
      const x = stopAt(cfg, step);
      return x ? stopCond(x, ...this._condWords()) : '';
    },
    // one run of History's, against that automation's own: { usual } or null
    // (0.39.0b11) a day far busier than its own, held up to the days it was watched: one nobody counted isn't one it didn't run on
    _earlyDaySays(f, name) {
      const day = this._earlyDay(f.day), part = f.of > f.days;
      if (f.most) return part ? P('early_busier_of', f.most, { name, runs: f.n, day, days: f.days, of: f.of }) : P('early_busier', f.most, { name, runs: f.n, day, days: f.days });
      return part ? T('early_busier_0_of', { name, runs: f.n, day, days: f.days, of: f.of }) : T('early_busier_0', { name, runs: f.n, day, days: f.days });
    },
    _earlySlow(id, t, secs) { return this._early && this._early.runs ? slowRun(this._early.runs.get(id), t, secs) : null; },
    // every automation's runs as the integration keeps them (Map id → [{ t, secs, how }]), once read
    _earlyRuns() { return (this._early && this._early.runs) || null; },
    // said to be intended: on every board (aside), or, for a quiet one, dismissed in a function's layout before there was that
    _earlyIs(x) { return earlyMeant(x.f, this._sync.aside) || (x.f.kind === 'quiet' && this._earlyOld(x.f.id).length ? { old: true } : null); },
    _earlyOld(id) { return this._fnsOfKey(id).filter((l) => ((this._data.layouts[l] || {}).dismissed || []).some((d) => d && d.k === 'q|' + id)); },
    // a quiet one counts once it has been as long as this person asks (30 days unless they chose longer; 0: only never run)
    _earlyShown(x) {
      if (x.f.kind !== 'quiet') return true;
      const days = this._quietDays();
      return days ? Date.now() - (x.f.since != null ? x.f.since : x.f.made) >= days * 864e5 : x.f.since == null;
    },
    _earlyList(label, meant) { return ((this._early && this._early.found) || []).filter((x) => this._earlyShown(x) && !!this._earlyIs(x) === !!meant && (!label || this._fnsOfKey(x.f.id).includes(label))); },
    // read for a function's Problems, in the background
    _earlyPrime() {
      if (this._earlyBusy || (this._early && Date.now() - this._early.at < KEEP_MS)) return;
      this._earlyBusy = true;
      const job = async () => {
        try {
          const ids = this._logicIds().filter((id) => id.startsWith('automation.'));
          if (this._storeMode === 'shared' && !this._sync.aside) await this._sync.asideRead();
          const was = this._early ? this._early.found.length : 0;
          await this._earlyRead(ids, (id) => this._liveConfig(id));
          if (was || this._early.found.length) { this._renderList(); this._renderHeader(); if (this._page) this._pageRefresh(); }
        } finally { this._earlyBusy = false; }
        this._dbgSlow();
        if (this._dw.state && this._dw.state.mode === 'problems' && !this._page) this._openProblems(!!this._dw.state.dismissed);
      };
      this._ha.quiet(job(), 'whatever is not read leaves the part out of Problems', null);
    },
    async _earlySay(x, on) {
      const name = this._nameOf(x.f.id), old = !on ? this._earlyOld(x.f.id) : [];
      // (one dismissed in a layout, before this was the home's: taken back there)
      if (old.length) { old.forEach((l) => { const L = this._data.layouts[l]; L.dismissed = L.dismissed.filter((d) => !(d && d.k === 'q|' + x.f.id)); }); this._save(); this._asideHeard(); this._toast(T('cfl_back_done', { name })); return; }
      try { await this._sync.asidePut(earlyKey(x.f), on ? { level: 'meant', sig: x.f.sig } : null); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return; }
      this._asideHeard();
      this._toast(on ? T('cfl_meant_done', { name }) : T('cfl_back_done', { name }), [{ text: T('undo'), fn: () => { this._ha.quiet(this._earlySay(x, !on), 'it says so if it can\'t', null); } }]);
    },
    /* ---------- in words */
    _earlyWhen(t) {
      const days = Math.round((Date.now() - t) / 864e5);
      return days < 2 ? esc(dateText(t)) : esc(T('early_day_ago', { day: dayText(t), ago: P('early_days', days) }));
    },
    // a day of the home's own calendar ("2026-12-26", as the integration counts them) as a date, or "today" while it is that there
    _earlyDay(day) {
      return day === dayKey(Date.now(), { tz: this._hass.config && this._hass.config.time_zone }) ? T('early_today') : esc(dayText(Date.parse(day + 'T12:00:00Z'), { tz: 'UTC', weekday: true }));
    },
    _earlyFor(ms) { const h = Math.round(ms / 36e5); return h >= 48 ? P('early_days', Math.round(h / 24)) : fmtDiffDur(ms >= 36e5 ? Math.round(ms / 6e4) * 60 : Math.max(1, Math.round(ms / 1000))); },
    _earlyText(x) {
      const f = x.f, name = `<b title="${esc(f.id)}">${esc(this._nameOf(f.id))}</b>`, cond = x.cond ? `<i>${esc(x.cond)}</i>` : '';
      const main = f.kind === 'blocked' ? (cond ? (f.since ? T('early_blocked', { name, t: this._earlyWhen(f.since), cond }) : T('early_blocked_never', { name, cond })) : f.since ? T('early_blocked_some', { name, t: this._earlyWhen(f.since) }) : T('early_blocked_some_never', { name }))
        : f.kind === 'quiet' ? (f.since != null ? T('early_quiet', { name, t: this._earlyWhen(f.since) }) : T('early_quiet_never', { name, t: this._earlyWhen(f.made) }))
        : f.kind === 'stopped' ? T('early_stopped', { name, t: this._earlyWhen(f.since), every: esc(this._earlyFor(f.every)) })
        // (0.39.0b4) a day far busier than its own: how often, on which day, and the most it ran on a day before
        : f.kind === 'busier' ? this._earlyDaySays(f, name)
          : f.going ? T('early_going', { name, d: esc(this._earlyFor(f.secs * 1000)), usual: esc(this._earlyFor(f.usual * 1000)) }) : T('early_slower', { name, t: this._earlyWhen(f.t), d: esc(this._earlyFor(f.secs * 1000)), usual: esc(this._earlyFor(f.usual * 1000)) });
      // (what it goes by that isn't there: under one such thing with others, the group says it once)
      const d = !x.grouped && x.dead && x.dead[0], nm = d ? `<b title="${esc(d.ent)}">${esc(this._nameOf(d.ent))}</b>` : '';
      const dead = d ? ` <span class="warn earlydead">${d.gone ? (d.how === 'starts' ? T('early_gone_starts', { name: nm }) : T('early_gone_asks', { name: nm })) : d.how === 'starts' ? T('early_dead_starts', { name: nm }) : T('early_dead_asks', { name: nm })}</span>` : '';
      return main + (f.edited ? ` <span class="warn">${T('early_edited', { t: this._earlyWhen(f.edited) })}</span>` : '') + dead;
    },
    // several under one thing they all go by that isn't there: said once, above them
    _earlyGroup(g, where) {
      const nm = `<b title="${esc(g.ent)}">${esc(this._nameOf(g.ent))}</b>`, since = g.since ? T('early_cause_since', { t: this._earlyWhen(g.since) }) : '';
      const head = g.gone ? P('early_cause_gone', g.of.length, { name: nm }) : P('early_cause', g.of.length, { name: nm, since });
      return `<div class="earlyg" data-key="cause-${esc(g.ent)}" data-ent="${esc(g.ent)}"><p class="earlygh"><ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon><span>${head}</span></p>${g.of.map((x) => this._earlyRow(Object.assign({}, x, { grouped: true }), where)).join('')}</div>`;
    },
    _earlyRow(x, where, meant) {
      const id = x.f.id, k = earlyKey(x.f), name = this._nameOf(id), can = this._storeMode === 'shared';
      return row({ key: 'early-' + k, cls: 'hhrow earlyr', lead: `<ha-icon icon="${{ blocked: 'mdi:gate-alert', stopped: 'mdi:sleep', busier: 'mdi:run-fast', slower: 'mdi:timer-alert-outline', quiet: 'mdi:sleep' }[x.f.kind]}"></ha-icon>`, title: this._earlyText(x), sub: where ? esc(this._hhWhere(id)) : '',
        actions: [x.f.kind === 'quiet' && !meant ? btn({ kind: 'text', act: 'pquiet-off', icon: 'mdi:pause-circle-outline', text: T('pq_off_btn'), data: { key: id }, label: T('pq_off_a', { name }) }) : x.f.kind === 'stopped' || x.f.kind === 'quiet' ? btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('edit_2'), data: { key: id }, label: T('prob_edit', { name }) }) : btn({ kind: 'text', act: 'hh-traces', icon: 'mdi:timeline-clock-outline', text: T('hh_traces'), data: { key: id } }),
          ...(!can ? [] : meant ? [btn({ kind: 'text', act: 'early-back', icon: 'mdi:undo-variant', text: T('cfl_back'), data: { k }, label: T('cfl_back_a', { what: name }) })] : [btn({ kind: 'text', act: 'early-meant', icon: 'mdi:check-decagram-outline', text: T('cfl_meant'), data: { k }, title: T('early_meant_t'), label: T('cfl_meant_a', { what: name }) })])] });
    },
    // Home health's part of Runs, and a function's Problems (label)
    _earlyHtml(label) {
      const list = this._earlyList(label), meant = this._earlyList(label, true);
      // (how long counts as quiet is this person's to say, wherever a quiet one could be listed)
      const quiet = ((this._early && this._early.found) || []).some((x) => x.f.kind === 'quiet' && (!label || this._fnsOfKey(x.f.id).includes(label)));
      const days = quiet ? `<div class="earlyq"><span class="muted">${T('early_quiet_after')}</span>${seg({ act: 'pquiet-days', value: String(this._quietDays()), label: T('early_quiet_after'), options: QUIET_DAYS.map((d) => [String(d), esc(d ? (d === 365 ? T('pq_d365') : P('early_days', d)) : T('pq_never_opt'))]), cls: 'pqtabs' })}</div>` : '';
      if (!list.length && !meant.length && !quiet) return '';
      const sh = sharedCauses(list);
      const rows = sh.groups.map((g) => this._earlyGroup(g, !label)).join('') + sh.rest.map((x) => this._earlyRow(x, !label)).join('') || (quiet ? `<p class="muted pad">${T('early_none_now')}</p>` : '');
      const kept = meant.length ? fold({ key: 'early-meant', title: P('cfl_meant_n', meant.length), body: meant.map((x) => this._earlyRow(x, !label, true)).join('') }) : '';
      if (label) return `<div class="pquiet pearly"><div class="pqhead"><b><ha-icon icon="mdi:pulse"></ha-icon>${T('early_title')}</b></div>${rows}${days}${kept}</div>`;
      return `<div class="pearly" data-key="early"><h5>${T('early_title')}</h5>${rows}${days}${kept}</div>`;
    },
    /* ---------- (0.39.0) what automations did, day by day (the integration keeps a row a day for each: days.py) */
    // read in the background for whoever shows it; then: what to draw again
    _actPrime(then) {
      if (this._storeMode !== 'shared' || this._actBusy || (this._act && Date.now() - this._act.at < KEEP_MS)) return;
      this._actBusy = true;
      const job = async () => {
        try {
          const got = await this._ws({ type: 'functions_board/activity' }, { optional: 'without it no trend is drawn', fallback: null });
          this._act = { at: Date.now(), days: got && got.days ? got.days : null, today: got ? got.today : '', counted: got ? activityCounted(got.days, got.today) : 0 };
          if (then) then();
        } finally { this._actBusy = false; }
      };
      this._ha.quiet(job(), 'whatever is not read leaves the trend out', null);
    },
    // a function's automations over the n days ending today (null: not read, or the integration is older)
    _actOf(label, n = 14) {
      if (!this._act || !this._act.days) return null;
      const ids = label ? this._ents.filter((e) => (e.labels || []).includes(label) && e.entity_id.startsWith('automation.')).map((e) => e.entity_id) : Object.keys(this._act.days);
      return activityOf(this._act.days, ids, this._act.today, n);
    },
    // for a card's figures (0.39.0b7): null, nothing keeps any; { wait }, not read yet; { a, days: how many of the 14 were counted }
    _actCard(label) {
      if (this._storeMode !== 'shared' || (this._act && !this._act.days)) return null;
      const a = this._actOf(label);
      return a ? { a, days: this._act.counted, trend: activityTrend(a) } : { wait: true };
    },
    // the days as small bars, with what they say in words for whoever can't see them. Nothing when nothing was kept yet
    _actWords(a, days = a.rows.length) {
      const head = days === 1 ? (a.ran ? P('act_ran_today', a.ran) : T('act_none_today')) : a.ran ? P('act_ran', a.ran, { d: days }) : T('act_none', { d: days });
      return [head, a.failed ? P('act_failed', a.failed) : '', a.stopped ? (a.more ? P('act_stopped_more', a.stopped) : P('act_stopped', a.stopped)) : ''].filter(Boolean).join(' ');
    },
    // (fill: as wide as its place, the days before any were counted left empty, the trend left to the figures; for a card)
    _actSpark(label, n = 14, w = 84, h = 18, fill = 0) {
      const a = this._actOf(label, n);
      if (!a || (!a.since && !fill)) return '';
      const bars = activityBars(a.rows, w, h, 1, fill ? 4 : 1), trend = fill ? null : activityTrend(a);
      return `<span class="actsp${fill ? ' wide' : ''}" role="img" aria-label="${esc(this._actWords(a, fill || n))}" title="${esc(this._actWords(a, fill || n))}"><svg viewBox="0 0 ${w} ${h}" ${fill ? 'preserveAspectRatio="none"' : `width="${w}" height="${h}"`} aria-hidden="true">`
        + bars.map((b, i) => (fill && i < n - fill ? '' : b.h ? `<rect class="ab" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"></rect>${b.failed ? `<rect class="af" x="${b.x}" y="${h - b.failed}" width="${b.w}" height="${b.failed}"></rect>` : ''}` : `<rect class="a0" x="${b.x}" y="${h - 1}" width="${b.w}" height="1"></rect>`)).join('')
        + `</svg>${trend && trend !== 'same' ? `<ha-icon class="at-${trend}" icon="${trend === 'up' ? 'mdi:trending-up' : 'mdi:trending-down'}" aria-hidden="true"></ha-icon>` : ''}</span>`;
    },
    // since when an automation's runs have been failing, when that is since it was changed ('' when it isn't)
    _earlyFailed(id) { const x = this._early && this._early.failed.get(id); return x ? T('early_failed', { t: this._earlyWhen(x.edited) }) : ''; },
};
